/**
 * Cinematic Studio · dirección de escena y captura.
 *
 * Reproducibilidad: la escena es determinista salvo por el tiempo. Una semilla
 * fija la fase de la cámara y de los armónicos del agua, de modo que la misma
 * semilla y el mismo progreso dan el mismo fotograma. Eso es lo que permite
 * trabajar como en un plató: cambiar una luz y volver exactamente al plano.
 *
 * Honestidad de exportación: el PNG es la resolución real del canvas; el vídeo
 * depende de MediaRecorder y de lo que el equipo pueda codificar en tiempo real.
 * No hay render 4K nativo si la GPU no lo da: el botón lo dice antes de pulsarlo.
 */

import { boot, webgl2Available, mountFallbackStage, prefersReducedMotion } from './boot.js';
import { CinematicEngine, PRESETS } from '../core/engine.js';
import { slider, toast, openDialog, mountStatusBar, formatBytes } from '../core/ui.js';

const ASPECTS = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '21:9': 21 / 9,
};

const state = { engine: null, aspect: '16:9', seed: 2027, recorder: null, chunks: [] };

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

/** Generador determinista (mulberry32): la misma semilla da el mismo plano. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyAspect(engine, aspect) {
  const stage = document.querySelector('[data-stage]');
  if (!stage) return;
  const ratio = ASPECTS[aspect];
  stage.style.setProperty('--stage-ratio', String(ratio));
  stage.dataset.aspect = aspect;
  if (engine) {
    engine.params.letterbox = aspect === '21:9' || aspect === '16:9' ? 0 : 0;
    engine.resize();
  }
}

function applySeed(engine, seed) {
  const random = seeded(seed);
  engine.setParams({
    fog: 0.7 + random() * 0.8,
    rings: 0.7 + random() * 0.9,
    gravity: 0.15 + random() * 0.9,
    water: 0.8 + random() * 0.7,
  });
  engine.progress = 0.35 + random() * 0.5;
  state.seed = seed;
  const readout = q('seed-readout');
  if (readout) readout.textContent = String(seed);
}

function wireControls(engine, translator) {
  const camera = q('camera-controls');
  const light = q('light-controls');
  const atmosphere = q('atmosphere-controls');
  if (!camera || !light || !atmosphere) return;

  const def = [
    [camera, 'fov', translator.t('studio.focal'), 18, 85, 1, 46,
      (v) => engine.setParams({ fov: v }), (v) => `${Math.round(v)}°`],
    [camera, 'exposure', translator.t('studio.exposure'), 0.4, 2, 0.01, 1.06,
      (v) => engine.setParams({ exposure: v }), (v) => v.toFixed(2)],
    [light, 'core', translator.t('studio.coreLight'), 0, 2.4, 0.01, 1,
      (v) => engine.setParams({ core: v }), (v) => v.toFixed(2)],
    [light, 'rings', translator.t('studio.rings'), 0, 2.4, 0.01, 1,
      (v) => engine.setParams({ rings: v }), (v) => v.toFixed(2)],
    [light, 'bloom', translator.t('studio.bloom'), 0, 1.6, 0.01, 0.62,
      (v) => engine.setParams({ bloom: v }), (v) => v.toFixed(2)],
    [atmosphere, 'fog', translator.t('studio.fog'), 0, 2.4, 0.01, 1,
      (v) => engine.setParams({ fog: v }), (v) => v.toFixed(2)],
    [atmosphere, 'water', translator.t('studio.water'), 0, 2.4, 0.01, 1,
      (v) => engine.setParams({ water: v }), (v) => v.toFixed(2)],
    [atmosphere, 'gravity', translator.t('studio.gravity'), 0, 1.6, 0.01, 0.35,
      (v) => engine.setParams({ gravity: v }), (v) => v.toFixed(2)],
  ];

  for (const [host, id, label, min, max, step, value, apply, format] of def) {
    host.append(slider({ id: `studio-${id}`, label, min, max, step, value, format, onInput: apply }));
  }

  const presetHost = q('presets');
  if (presetHost) {
    presetHost.innerHTML = '';
    for (const preset of PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = preset.replace(/-/g, ' ').toUpperCase();
      button.addEventListener('click', () => {
        engine.setPreset(preset);
        toast(preset.replace(/-/g, ' ').toUpperCase());
      });
      presetHost.append(button);
    }
  }

  const paletteHost = q('palettes');
  if (paletteHost) {
    const palettes = {
      'black water': [[0.52, 0.62, 0.78], [0.78, 0.81, 0.85]],
      platinum: [[0.72, 0.76, 0.82], [0.96, 0.97, 1.0]],
      'deep blue': [[0.30, 0.44, 0.72], [0.74, 0.79, 0.88]],
      ember: [[0.72, 0.46, 0.34], [0.92, 0.86, 0.78]],
      void: [[0.36, 0.36, 0.44], [0.62, 0.64, 0.70]],
    };
    for (const [name, [accent, platinum]] of Object.entries(palettes)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.setAttribute('aria-label', name);
      button.style.setProperty('--swatch', `rgb(${accent.map((v) => Math.round(v * 255)).join(' ')})`);
      button.addEventListener('click', () => {
        engine.setParams({ accent, platinum });
        toast(name);
      });
      paletteHost.append(button);
    }
  }

  const aspectHost = q('aspects');
  if (aspectHost) {
    for (const aspect of Object.keys(ASPECTS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = aspect;
      button.setAttribute('aria-pressed', String(aspect === state.aspect));
      button.addEventListener('click', () => {
        state.aspect = aspect;
        applyAspect(engine, aspect);
        for (const other of aspectHost.children) other.setAttribute('aria-pressed', String(other === button));
      });
      aspectHost.append(button);
    }
  }

  const seedButton = q('seed');
  seedButton?.addEventListener('click', () => {
    applySeed(engine, Math.floor(Math.random() * 99999));
  });

  const captureButton = q('capture');
  captureButton?.addEventListener('click', () => {
    const data = engine.capture('image/png');
    if (!data) {
      toast(translator.t('studio.captureFail'), 'error');
      return;
    }
    const link = document.createElement('a');
    link.href = data;
    link.download = `noiacore-${state.seed}-${Date.now()}.png`;
    link.click();
    const size = Math.round((data.length * 3) / 4);
    toast(`${translator.t('studio.captured')} · ${engine.canvas.width}×${engine.canvas.height} · ${formatBytes(size)}`);
  });

  const videoButton = q('record');
  videoButton?.addEventListener('click', () => {
    if (state.recorder) {
      state.recorder.stop();
      state.recorder = null;
      videoButton.setAttribute('aria-pressed', 'false');
      videoButton.textContent = translator.t('studio.record');
      return;
    }
    if (typeof MediaRecorder === 'undefined' || !engine.canvas.captureStream) {
      openDialog({
        title: translator.t('studio.videoUnavailable'),
        body: `<p>${translator.t('studio.videoWhy')}</p>`,
        actions: [],
      });
      return;
    }
    const stream = engine.canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    state.recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
    state.chunks = [];
    state.recorder.ondataavailable = (event) => {
      if (event.data.size) state.chunks.push(event.data);
    };
    state.recorder.onstop = () => {
      const blob = new Blob(state.chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `noiacore-${state.seed}-${Date.now()}.webm`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      toast(`${translator.t('studio.videoSaved')} · ${formatBytes(blob.size)}`);
    };
    state.recorder.start(250);
    videoButton.setAttribute('aria-pressed', 'true');
    videoButton.textContent = translator.t('studio.recording');
    toast(translator.t('studio.recordStart'));
  });

  const fourK = q('4k');
  if (fourK) {
    // el 4K se mide, no se promete: se habilita si el equipo ya dibuja a buen ritmo
    const update = () => {
      const stats = engine.stats();
      const capable = stats.fps >= 50 && window.devicePixelRatio >= 2;
      fourK.disabled = !capable;
      fourK.setAttribute('aria-disabled', String(!capable));
      fourK.title = capable ? translator.t('studio.4kReady') : translator.t('studio.4kBlocked');
    };
    engine.on('stats', update);
    update();
    fourK.addEventListener('click', () => {
      engine.dpr = 4;
      engine.resize();
      toast(`${engine.canvas.width}×${engine.canvas.height}`);
    });
  }
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/studio' });
  const canvas = q('canvas');
  const stage = document.querySelector('[data-stage]');
  if (!canvas || !webgl2Available()) {
    if (stage) mountFallbackStage(stage, translator);
    return;
  }
  let engine;
  try {
    engine = new CinematicEngine(canvas, { preset: 'black-water', introDuration: 999 });
    await engine.init();
    engine.setProfile(prefersReducedMotion() ? 'eco' : 'cinema');
    engine.start();
    engine.skipIntro();
    state.engine = engine;
    mountStatusBar(engine, translator);
    applyAspect(engine, state.aspect);
    applySeed(engine, state.seed);
    wireControls(engine, translator);
    new ResizeObserver(() => engine.resize()).observe(canvas);

    const send = q('send-to-lab');
    send?.addEventListener('click', () => {
      const payload = { seed: state.seed, params: engine.params, preset: engine.preset, at: Date.now() };
      try {
        localStorage.setItem('noiacore.studio.scene', JSON.stringify(payload));
        toast(translator.t('studio.sent'));
      } catch {
        toast(translator.t('studio.sendFail'), 'error');
      }
    });
  } catch (error) {
    console.error(error);
    if (stage) mountFallbackStage(stage, translator);
  }
}

main();
