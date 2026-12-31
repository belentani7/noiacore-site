/**
 * NOIACORE LAB · Acoustic Intelligence.
 *
 * Lo que se muestra aquí está medido sobre la señal. Lo que es una estimación se
 * declara como tal en la interfaz (`kind: 'aproximado'`), y lo que no está
 * implementado no aparece: no hay LUFS porque no hay K-weighting implementado,
 * y poner un número aproximado bajo la etiqueta LUFS sería una mentira con
 * formato de medidor.
 */

const FFT_SIZE = 2048;
const HISTORY = 240;         // cuadros de historia de energía (~8 s a 30 fps)
const SPECTROGRAM_COLUMNS = 320;

export const bandEdges = {
  sub: [20, 60],
  low: [60, 250],
  mid: [250, 2000],
  high: [2000, 6000],
  air: [6000, 16000],
};

export class AcousticEngine {
  constructor(options = {}) {
    this.fftSize = options.fftSize || FFT_SIZE;
    this.sampleRate = options.sampleRate || 48000;
    this.left = null;
    this.right = null;
    this.buffer = null;
    this.freqL = new Float32Array(this.fftSize / 2);
    this.freqR = new Float32Array(this.fftSize / 2);
    this.timeL = new Float32Array(this.fftSize);
    this.timeR = new Float32Array(this.fftSize);
    this.history = [];
    this.spectrogram = [];
    this.previousSpectrum = null;
    this.fluxHistory = [];
    this.tempo = 0;
    this.tempoConfidence = 0;
    this.peakHold = 0;
    this.clipCount = 0;
    this.weights = this.buildWeights();
    this.sampleRate = options.sampleRate || 48000;
  }

  /** Índice de bin para una frecuencia. */
  binFor(hz) {
    const nyquist = this.sampleRate / 2;
    return Math.max(0, Math.min(this.freqL.length - 1, Math.round((hz / nyquist) * this.freqL.length)));
  }

  buildWeights() {
    // tabla de bins por banda, recalculada al conocer la frecuencia de muestreo
    const table = {};
    for (const [name, [low, high]] of Object.entries(bandEdges)) {
      table[name] = [this.binFor(low), Math.max(this.binFor(low) + 1, this.binFor(high))];
    }
    return table;
  }

  attach(analysers, sampleRate) {
    if (!analysers || !analysers.left) return false;
    this.left = analysers.left;
    this.right = analysers.right || analysers.left;
    this.fftSize = this.left.fftSize;
    this.sampleRate = sampleRate || this.sampleRate;
    this.freqL = new Float32Array(this.left.frequencyBinCount);
    this.freqR = new Float32Array(this.right.frequencyBinCount);
    this.timeL = new Float32Array(this.left.fftSize);
    this.timeR = new Float32Array(this.right.fftSize);
    this.weights = this.buildWeights();
    return true;
  }

  attachBuffer(audioBuffer) {
    if (!audioBuffer) return false;
    this.buffer = audioBuffer;
    this.sampleRate = audioBuffer.sampleRate;
    this.weights = this.buildWeights();
    return true;
  }

  /** Energía de una banda en dB (aproximación de banda ancha, no ponderada A). */
  bandEnergy(spectrum, name) {
    const [from, to] = this.weights[name];
    let sum = 0;
    for (let i = from; i < to; i += 1) sum += Math.pow(10, spectrum[i] / 10);
    return 10 * Math.log10(Math.max(sum, 1e-12));
  }

  /**
   * Un cuadro de análisis. Devuelve métricas medidas y las bandas normalizadas
   * que consume el motor visual.
   */
  frame() {
    if (!this.left) return null;
    this.left.getFloatFrequencyData(this.freqL);
    this.right.getFloatFrequencyData(this.freqR);
    this.left.getFloatTimeDomainData(this.timeL);
    this.right.getFloatTimeDomainData(this.timeR);

    let sum = 0;
    let peak = 0;
    let clipped = 0;
    for (let i = 0; i < this.timeL.length; i += 1) {
      const left = this.timeL[i];
      const right = this.timeR[i] || left;
      const mono = (left + right) * 0.5;
      sum += mono * mono;
      const magnitude = Math.max(Math.abs(left), Math.abs(right));
      if (magnitude > peak) peak = magnitude;
      if (magnitude > 0.997) clipped += 1;
    }
    const rms = Math.sqrt(sum / Math.max(1, this.timeL.length));
    const rmsDb = 20 * Math.log10(Math.max(rms, 1e-7));
    const peakDb = 20 * Math.log10(Math.max(peak, 1e-7));
    const crest = peakDb - rmsDb;

    // correlación estéreo y componentes mid/side
    let dot = 0;
    let leftEnergy = 0;
    let rightEnergy = 0;
    for (let i = 0; i < this.timeL.length; i += 1) {
      const left = this.timeL[i];
      const right = this.timeR[i] || 0;
      dot += left * right;
      leftEnergy += left * left;
      rightEnergy += right * right;
    }
    // Con la señal por debajo de −60 dBFS la correlación no significa nada: el
    // cociente lo decide el ruido de coma flotante. Se devuelve NaN y la
    // interfaz muestra «—» en lugar de un número inventado.
    const silent = rmsDb < -60;
    const correlation = silent
      ? NaN
      : dot / Math.max(1e-9, Math.sqrt(leftEnergy * rightEnergy));
    const mid = Math.sqrt(Math.max(0, (leftEnergy + rightEnergy + 2 * dot) / (2 * this.timeL.length)));
    const side = Math.sqrt(Math.max(0, (leftEnergy + rightEnergy - 2 * dot) / (2 * this.timeL.length)));

    this.peakHold = Math.max(peak, this.peakHold * 0.94);
    if (clipped > 0) this.clipCount += clipped;

    const bands = {
      sub: this.bandEnergy(this.freqL, 'sub'),
      low: this.bandEnergy(this.freqL, 'low'),
      mid: this.bandEnergy(this.freqL, 'mid'),
      high: this.bandEnergy(this.freqL, 'high'),
      air: this.bandEnergy(this.freqL, 'air'),
    };
    const normalise = (db, floor = -78, ceiling = -12) =>
      Math.min(1, Math.max(0, (db - floor) / (ceiling - floor)));
    const energy = normalise(rmsDb);
    const flux = this.spectralFlux(this.freqL);
    const beat = this.detectBeat(flux, energy);

    const row = {
      rms, rmsDb, peak, peakDb, peakHold: this.peakHold, crest,
      correlation: Number.isFinite(correlation) ? correlation : NaN,
      mid, side,
      bands,
      energy,
      low: normalise(bands.low),
      midBand: normalise(bands.mid),
      high: normalise(bands.high),
      beat,
      flux,
      clipping: clipped > 0,
      clipCount: this.clipCount,
      tempo: this.tempo,
      tempoConfidence: this.tempoConfidence,
      kind: 'medido',
    };
    this.freqL.forEach((value, index) => {
      if (row.bands) row.bands.spectrum = this.freqL;
      void value; void index;
    });

    this.history.push({ rms, rmsDb, energy, peak, low: row.low, mid: row.midBand, high: row.high });
    if (this.history.length > HISTORY) this.history.shift();
    this.pushSpectrogram(this.freqL);
    return row;
  }

  /** Espectro en dB, del bin más grave al más agudo, sin copiar de más. */
  spectrum() {
    return this.freqL;
  }

  pushSpectrogram(spectrum) {
    this.spectrogram.push(Float32Array.from(spectrum));
    if (this.spectrogram.length > SPECTROGRAM_COLUMNS) this.spectrogram.shift();
  }

  /** Flujo espectral: suma de diferencias positivas entre cuadros. */
  spectralFlux(spectrum) {
    if (!this.previousSpectrum) {
      this.previousSpectrum = Float32Array.from(spectrum);
      return 0;
    }
    let flux = 0;
    for (let i = 1; i < spectrum.length; i += 1) {
      const delta = spectrum[i] - this.previousSpectrum[i];
      if (delta > 0) flux += delta;
    }
    this.previousSpectrum = Float32Array.from(spectrum);
    const normalised = Math.min(1, flux / (spectrum.length * 6));
    this.fluxHistory.push({ at: performance.now(), flux: normalised });
    if (this.fluxHistory.length > 480) this.fluxHistory.shift();
    return normalised;
  }

  /**
   * Detector de pulso simple: flujo por encima de su media móvil y refractory
   * de 180 ms. Es una aproximación en tiempo real, no un detector validado.
   */
  detectBeat(flux, energy) {
    const recent = this.fluxHistory.slice(-24);
    const mean = recent.reduce((acc, item) => acc + item.flux, 0) / Math.max(1, recent.length);
    const now = performance.now();
    // sin pulso previo el primero es válido: el refractario solo cuenta entre pulsos
    const sinceLast = this.lastBeat ? now - this.lastBeat : Number.POSITIVE_INFINITY;
    if (flux > mean * 1.35 && flux > 0.05 && energy > 0.05 && sinceLast > 180) {
      const last = this.lastBeat;
      this.lastBeat = now;
      if (last) {
        const interval = now - last;
        const bpm = Math.round(60000 / interval);
        if (bpm > 55 && bpm < 190) {
          this.tempo = this.tempo ? Math.round(this.tempo * 0.72 + bpm * 0.28) : bpm;
          this.tempoConfidence = Math.min(1, this.tempoConfidence + 0.12);
        }
      }
      this.beatEnvelope = 1;
      return 1;
    }
    this.beatEnvelope = Math.max(0, (this.beatEnvelope || 0) * 0.90);
    this.tempoConfidence = Math.max(0, this.tempoConfidence - 0.004);
    return this.beatEnvelope;
  }

  /**
   * Análisis estático de un buffer completo: RMS global, pico, crest, correlación
   * media y duración. Se usa en el archivo y en el analizador sin reproducción.
   */
  analyseBuffer(audioBuffer) {
    const channels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const left = audioBuffer.getChannelData(0);
    const right = channels > 1 ? audioBuffer.getChannelData(1) : left;
    let sum = 0;
    let peak = 0;
    let dot = 0;
    let lEnergy = 0;
    let rEnergy = 0;
    let clipped = 0;
    for (let i = 0; i < length; i += 1) {
      const l = left[i];
      const r = right[i];
      const mono = (l + r) * 0.5;
      sum += mono * mono;
      const mag = Math.max(Math.abs(l), Math.abs(r));
      if (mag > peak) peak = mag;
      if (mag > 0.997) clipped += 1;
      dot += l * r;
      lEnergy += l * l;
      rEnergy += r * r;
    }
    const rms = Math.sqrt(sum / length);
    const rmsDb = 20 * Math.log10(Math.max(rms, 1e-9));
    const peakDb = 20 * Math.log10(Math.max(peak, 1e-9));
    return {
      duration: audioBuffer.duration,
      sampleRate: audioBuffer.sampleRate,
      channels,
      frames: length,
      rms, rmsDb, peak, peakDb,
      crest: peakDb - rmsDb,
      correlation: dot / Math.max(1e-9, Math.sqrt(lEnergy * rEnergy)),
      clippedSamples: clipped,
      kind: 'medido',
    };
  }
}

export const METRIC_DOCS = {
  rms: 'Raíz del valor cuadrático medio: nivel efectivo de la señal.',
  peak: 'Máximo absoluto de la muestra. Por encima de 0 dBFS hay clipping.',
  crest: 'Diferencia entre pico y RMS: cuánta dinámica conserva la señal.',
  correlation: '1 = mono perfecto, 0 = independiente, −1 = fuera de fase.',
  mid: 'Componente mono (L+R)/2: lo que suena igual en ambos oídos.',
  side: 'Componente lateral (L−R)/2: lo que da anchura.',
  tempo: 'Estimación por flujo espectral. Aproximación, no beat tracking validado.',
  flux: 'Cambio positivo de energía espectral entre cuadros consecutivos.',
};
