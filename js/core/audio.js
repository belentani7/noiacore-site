/**
 * NOIACORE LAB · Spatial Audio Lab.
 *
 * Cadena real de Web Audio, sin servidor:
 *
 *   buffer → split (L/R) → ancho mid/side → retardo bilateral →
 *   PannerNode (HRTF) → convolución (IR generada) → compresor → ganancia → salida
 *
 * Todo ocurre en el equipo. Ningún archivo se sube a ninguna parte: la única
 * entrada es un File del selector local y la única salida es el altavoz o un
 * WAV construido con OfflineAudioContext.
 *
 * Aviso honesto: «8 dimensions and rising» es una identidad artística. Aquí se
 * procesa estéreo con espacialización HRTF; no hay ocho dimensiones físicas.
 */

const IR_SECONDS = 2.6;

export const DEFAULT_PARAMS = {
  volume: 0.8,
  width: 1.0,        // 0 = mono, 1 = estéreo original, 1.6 = ensanchado
  depth: 0.35,       // 0 = cerca, 1 = lejos
  azimuth: 0,        // -180..180 grados
  orbit: 0,          // 0..1 velocidad de automatización
  reverb: 0.22,      // mezcla seca/mojada
  bilateral: 0.18,   // retardo intercanal en ms (efecto Haas)
  intensity: 1.0,    // multiplicador global del efecto espacial
  bypass: false,
};

/**
 * Respuesta al impulso sintética. No es una sala medida: es un decaimiento
 * exponencial con reflexiones tempranas espaciadas por números primos, lo que
 * da cola sin sonar metálico. Se declara como sintética en la interfaz.
 */
export function buildImpulse(context, seconds = IR_SECONDS, decay = 3.1) {
  const rate = context.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const impulse = context.createBuffer(2, length, rate);
  const primes = [1, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const noise = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      data[i] = noise;
    }
    // reflexiones tempranas: dan tamaño sin emborronar el ataque
    for (const prime of primes) {
      const index = Math.min(length - 1, Math.floor(rate * 0.004 * prime) + channel * 7);
      data[index] += (channel === 0 ? 0.55 : 0.48) * Math.pow(0.86, prime);
    }
  }
  return impulse;
}

export class AudioLabError extends Error {}

export class SpatialLab {
  constructor() {
    this.context = null;
    this.buffer = null;
    this.source = null;
    this.playing = false;
    this.startedAt = 0;
    this.offset = 0;
    this.duration = 0;
    this.params = { ...DEFAULT_PARAMS };
    this.graph = null;
    this.analyserL = null;
    this.analyserR = null;
    this.onEnded = null;
  }

  /** El contexto solo existe después de un gesto del usuario (política del navegador). */
  ensureContext() {
    if (!this.context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) throw new AudioLabError('Web Audio no disponible');
      this.context = new Ctor({ latencyHint: 'interactive' });
      this.context.onstatechange = () => {
        if (this.context.state === 'suspended' && this.playing) this.context.resume();
      };
    }
    if (this.context.state === 'suspended') this.context.resume();
    return this.context;
  }

  async load(file) {
    if (!file) throw new AudioLabError('sin archivo');
    if (file.size > 120 * 1024 * 1024) throw new AudioLabError('archivo demasiado grande (máx. 120 MB)');
    const context = this.ensureContext();
    const bytes = await file.arrayBuffer();
    const buffer = await context.decodeAudioData(bytes.slice(0));
    this.buffer = buffer;
    this.duration = buffer.duration;
    this.offset = 0;
    this.build();
    return {
      name: file.name,
      duration: buffer.duration,
      channels: buffer.numberOfChannels,
      sampleRate: buffer.sampleRate,
      size: file.size,
    };
  }

  /** Construye (o reconstruye) la cadena con los parámetros actuales. */
  build() {
    const context = this.context;
    if (!context || !this.buffer) return;
    this.teardown();

    const source = context.createBufferSource();
    source.buffer = this.buffer;
    source.loop = true;

    const split = context.createChannelSplitter(2);
    const merge = context.createChannelMerger(2);

    // ancho mid/side: el canal medio se atenúa al ensanchar, el lateral sube
    const midGain = context.createGain();
    const sideGain = context.createGain();
    const width = this.params.bypass ? 1 : Math.min(1.8, Math.max(0, this.params.width));
    midGain.gain.value = 1 / Math.max(0.4, width);
    sideGain.gain.value = Math.pow(width, 0.85);

    const midSum = context.createGain();
    const sideSum = context.createGain();
    const inverter = context.createGain();
    inverter.gain.value = -1;

    // bilateral: retardo corto entre canales (Haas), 0–2 ms
    const delayL = context.createDelay(0.02);
    const delayR = context.createDelay(0.02);
    const ms = (this.params.bypass ? 0 : this.params.bilateral) / 1000;
    delayL.delayTime.value = 0;
    delayR.delayTime.value = ms;

    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.2;
    panner.rolloffFactor = 1.1;
    panner.maxDistance = 24;

    const convolver = context.createConvolver();
    convolver.buffer = buildImpulse(context);

    const wet = context.createGain();
    const dry = context.createGain();
    const mix = this.params.bypass ? 0 : this.params.reverb;
    wet.gain.value = mix * 0.9;
    dry.gain.value = 1 - mix * 0.55;

    // protección contra clipping antes de la salida
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;

    const volume = context.createGain();
    volume.gain.value = this.params.volume;

    const analyserL = context.createAnalyser();
    const analyserR = context.createAnalyser();
    this.monoSource = this.buffer.numberOfChannels === 1;
    for (const analyser of [analyserL, analyserR]) {
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;
    }

    // topología
    source.connect(split);
    split.connect(midSum, 0);
    split.connect(midSum, 1);
    split.connect(sideSum, 0);
    split.connect(sideSum, 1);
    split.connect(inverter, 1);
    inverter.connect(sideSum);
    midSum.connect(midGain);
    sideSum.connect(sideGain);

    midGain.connect(delayL);
    sideGain.connect(delayR);
    delayL.connect(panner);
    delayR.connect(panner);

    panner.connect(dry);
    panner.connect(convolver);
    convolver.connect(wet);
    dry.connect(limiter);
    wet.connect(limiter);
    limiter.connect(volume);
    volume.connect(context.destination);

    // tomas de análisis por canal, *antes* del panner: se mide la señal de la
    // fuente, no la mezcla procesada. Si el archivo es mono, el mismo canal
    // alimenta las dos tomas y la correlación resultante es 1 por definición.
    split.connect(analyserL, 0);
    split.connect(analyserR, this.buffer.numberOfChannels > 1 ? 1 : 0);

    source.onended = () => {
      if (this.playing && this.onEnded) this.onEnded();
    };

    this.source = source;
    this.graph = {
      split, merge, midGain, sideGain, delayL, delayR, panner, convolver,
      wet, dry, limiter, volume, midSum, sideSum, inverter,
    };
    this.analyserL = analyserL;
    this.analyserR = analyserR;
    this.position(this.params.azimuth, this.params.depth);
  }

  teardown() {
    if (!this.graph) return;
    try {
      this.source?.stop();
    } catch {
      /* ya estaba parado */
    }
    this.source?.disconnect();
    for (const node of Object.values(this.graph)) {
      try {
        node.disconnect();
      } catch {
        /* nodo sin conexiones */
      }
    }
    this.graph = null;
    this.source = null;
  }

  play() {
    if (!this.buffer) throw new AudioLabError('carga un archivo primero');
    this.ensureContext();
    if (this.playing) return false;
    this.build();
    const when = this.context.currentTime;
    this.source.start(when, this.offset % this.duration);
    this.startedAt = when;
    this.playing = true;
    return true;
  }

  pause() {
    if (!this.playing) return false;
    this.offset = this.time();
    this.playing = false;
    this.teardown();
    return true;
  }

  seek(seconds) {
    const target = Math.min(Math.max(0, seconds), this.duration || 0);
    this.offset = target;
    if (this.playing) {
      this.playing = false;
      this.teardown();
      this.play();
    }
    return target;
  }

  time() {
    if (!this.playing || !this.context) return this.offset;
    const delta = this.context.currentTime - this.startedAt;
    return this.duration ? (this.offset + delta) % this.duration : 0;
  }

  position(azimuth, depth) {
    if (!this.graph) return;
    const panner = this.graph.panner;
    const distance = 1 + depth * 9;
    const radians = (azimuth * Math.PI) / 180;
    const x = Math.sin(radians) * distance;
    const z = Math.cos(radians) * distance;
    const y = 0.4 + depth * 0.8;
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(x, this.context.currentTime, 0.03);
      panner.positionY.setTargetAtTime(y, this.context.currentTime, 0.03);
      panner.positionZ.setTargetAtTime(z, this.context.currentTime, 0.03);
    } else {
      panner.setPosition(x, y, z);
    }
    this.params.azimuth = azimuth;
    this.params.depth = depth;
  }

  set(patch) {
    const rebuild = 'width' in patch || 'bilateral' in patch || 'reverb' in patch || 'bypass' in patch;
    this.params = { ...this.params, ...patch };
    if (rebuild) {
      const wasPlaying = this.playing;
      const offset = this.time();
      this.playing = false;
      this.teardown();
      this.offset = offset;
      if (wasPlaying) this.play();
      return;
    }
    if (!this.graph) return;
    if ('volume' in patch) this.graph.volume.gain.setTargetAtTime(patch.volume, this.context.currentTime, 0.02);
    if ('azimuth' in patch || 'depth' in patch) {
      this.position(this.params.azimuth, this.params.depth);
    }
  }

  /** Análisis por canal para el motor acústico. */
  analysers() {
    return { left: this.analyserL, right: this.analyserR };
  }

  /**
   * Exporta el resultado procesado a WAV. Reconstruye la misma cadena en un
   * OfflineAudioContext: no se captura la salida del altavoz, se procesa el
   * buffer completo con los mismos parámetros. Limitación declarada: la
   * automatización de órbita no se reproduce en el render offline.
   */
  async exportWav() {
    if (!this.buffer) throw new AudioLabError('carga un archivo primero');
    const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtor) throw new AudioLabError('OfflineAudioContext no disponible');
    const channels = 2;
    const offline = new OfflineCtor(channels, this.buffer.length, this.buffer.sampleRate);
    const source = offline.createBufferSource();
    source.buffer = this.buffer;

    const split = offline.createChannelSplitter(2);
    const midSum = offline.createGain();
    const sideSum = offline.createGain();
    const inverter = offline.createGain();
    inverter.gain.value = -1;
    const midGain = offline.createGain();
    const sideGain = offline.createGain();
    const width = this.params.bypass ? 1 : this.params.width;
    midGain.gain.value = 1 / Math.max(0.4, width);
    sideGain.gain.value = Math.pow(width, 0.85);

    const delayL = offline.createDelay(0.02);
    const delayR = offline.createDelay(0.02);
    delayR.delayTime.value = (this.params.bypass ? 0 : this.params.bilateral) / 1000;

    const panner = offline.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    const distance = 1 + this.params.depth * 9;
    const radians = (this.params.azimuth * Math.PI) / 180;
    panner.setPosition(Math.sin(radians) * distance, 0.6, Math.cos(radians) * distance);

    const convolver = offline.createConvolver();
    convolver.buffer = buildImpulse(offline);
    const wet = offline.createGain();
    const dry = offline.createGain();
    const mix = this.params.bypass ? 0 : this.params.reverb;
    wet.gain.value = mix * 0.9;
    dry.gain.value = 1 - mix * 0.55;

    const limiter = offline.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.ratio.value = 12;
    const volume = offline.createGain();
    volume.gain.value = this.params.volume;

    source.connect(split);
    split.connect(midSum, 0);
    split.connect(midSum, 1);
    split.connect(sideSum, 0);
    split.connect(sideSum, 1);
    split.connect(inverter, 1);
    inverter.connect(sideSum);
    midSum.connect(midGain);
    sideSum.connect(sideGain);
    midGain.connect(delayL);
    sideGain.connect(delayR);
    delayL.connect(panner);
    delayR.connect(panner);
    panner.connect(dry);
    panner.connect(convolver);
    convolver.connect(wet);
    dry.connect(limiter);
    wet.connect(limiter);
    limiter.connect(volume);
    volume.connect(offline.destination);

    source.start(0);
    const rendered = await offline.startRendering();
    return encodeWav(rendered);
  }
}

/** WAV PCM 16 bits entrelazado. */
export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const bytes = frames * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));

  const writeString = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, bytes, true);

  const data = [];
  for (let c = 0; c < channels; c += 1) data.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const sample = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

export const PRESETS = {
  silence: { width: 0.9, depth: 0.2, reverb: 0.12, bilateral: 0.05, intensity: 0.6 },
  room: { width: 1.1, depth: 0.35, reverb: 0.3, bilateral: 0.12, intensity: 1.0 },
  hall: { width: 1.25, depth: 0.6, reverb: 0.52, bilateral: 0.2, intensity: 1.15 },
  orbit: { width: 1.45, depth: 0.85, reverb: 0.42, bilateral: 0.4, intensity: 1.3 },
  abyss: { width: 1.6, depth: 1.0, reverb: 0.7, bilateral: 0.9, intensity: 1.45 },
};
