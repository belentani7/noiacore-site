/**
 * Visual Engine · seis presets alimentados por el analizador.
 *
 * Los presets no son filtros de color: cada uno decide qué métrica manda en la
 * escena (energía, graves, agudos, dinámica) y con qué autoridad. Si no hay
 * archivo cargado se usa una señal de prueba generada en el navegador, declarada
 * como tal en la interfaz, para que la escena no esté muerta ni mienta.
 */

import { boot, webgl2Available, mountFallbackStage, prefersReducedMotion } from './boot.js';
import { CinematicEngine } from '../core/engine.js';
import { SpatialLab } from '../core/audio.js';
import { AcousticEngine } from '../core/analysis.js';
import { slider, toast, mountStatusBar } from '../core/ui.js';

const lab = new SpatialLab();
const acoustic = new AcousticEngine();
const state = { engine: null, test: null, mode: 'test' };

const PRESETS = {
  'black-water': { label: 'BLACK WATER', params: { water: 1.35, fog: 1.2, rings: 0.5, core: 0.75, gravity: 0.2, bloom: 0.6 } },
  gravity: { label: 'GRAVITY', params: { gravity: 0.95, rings: 1.15, core: 1.0, fog: 0.9, water: 0.8, bloom: 0.7 } },
  'stellar-core': { label: 'STELLAR CORE', params: { core: 1.7, gravity: 0.5, rings: 0.8, fog: 1.0, water: 0.9, bloom: 0.95 } },
  'silver-frequencies': { label: 'SILVER FREQUENCIES', params: { rings: 1.7, core: 0.7, water: 1.1, fog: 1.4, gravity: 0.35, bloom: 0.55 } },
  'event-horizon': { label: 'EVENT HORIZON', params: { gravity: 1.35, core: 1.2, fog: 1.6, water: 1.25, rings: 1.3, bloom: 0.5 } },
  'triumph-of-light': { label: 'THE TRIUMPH OF LIGHT', params: { core: 1.9, bloom: 1.15, exposure: 1.22, gravity: 0.25, rings: 1.0, water: 0.95 } },
};

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

/** Señal de prueba: dos osciladores y un LFO. Se anuncia como sintética. */
function startTestSignal() {
  const context = lab.ensureContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.7;

  const master = context.createGain();
  master.gain.value = 0.22;
  master.connect(analyser);
  // se escucha muy bajo: es una referencia de análisis, no una canción
  const monitor = context.createGain();
  monitor.gain.value = 0.0;
  analyser.connect(monitor);
  monitor.connect(context.destination);

  const bass = context.createOscillator();
  bass.type = 'sine';
  bass.frequency.value = 55;

  const mid = context.createOscillator();
  mid.type = 'triangle';
  mid.frequency.value = 220;

  const air = context.createOscillator();
  air.type = 'sawtooth';
  air.frequency.value = 1760;
  const airGain = context.createGain();
  airGain.gain.value = 0.05;

  const lfo = context.createOscillator();
  lfo.frequency.value = 0.23;
  const lfoGain = context.createGain();
  lfoGain.gain.value = 0.18;
  lfo.connect(lfoGain);
  lfoGain.connect(master.gain);

  bass.connect(master);
  mid.connect(master);
  air.connect(airGain);
  airGain.connect(master);

  for (const node of [bass, mid, air, lfo]) node.start();
  state.test = { analyser, nodes: [bass, mid, air, lfo], master, monitor };
  acoustic.attach({ left: analyser, right: analyser }, context.sampleRate);
  return true;
}

async function initEngine(translator) {
  const canvas = q('canvas');
  const stage = document.querySelector('[data-stage]');
  if (!canvas || !webgl2Available()) {
    if (stage) mountFallbackStage(stage, translator);
    return null;
  }
  const engine = new CinematicEngine(canvas, { preset: 'black-water' });
  await engine.init();
  engine.setProfile(prefersReducedMotion() ? 'eco' : 'balanced');
  engine.start();
  mountStatusBar(engine, translator);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) engine.stop();
    else if (!prefersReducedMotion()) engine.start();
  });
  new ResizeObserver(() => engine.resize()).observe(canvas);
  return engine;
}

function wirePresets(engine, translator) {
  const host = q('presets');
  if (!host) return;
  host.innerHTML = '';
  for (const [key, preset] of Object.entries(PRESETS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'preset-card';
    button.textContent = preset.label;
    button.setAttribute('aria-pressed', String(key === engine.preset));
    button.addEventListener('click', () => {
      engine.setPreset(key);
      engine.setParams(preset.params);
      for (const other of host.children) other.setAttribute('aria-pressed', String(other === button));
      const label = q('preset-name');
      if (label) label.textContent = preset.label;
      toast(`${translator.t('visualizer.preset')}: ${preset.label}`);
    });
    host.append(button);
  }
}

function wireControls(engine, translator) {
  const host = q('controls');
  if (!host) return;
  const definitions = [
    ['intensity', translator.t('visualizer.intensity'), 0.2, 2, 0.01, 1,
      (v) => { engine.setParams({ core: 0.6 * v, bloom: 0.45 * v, exposure: 0.85 + 0.2 * v }); }],
    ['sensitivity', translator.t('visualizer.sensitivity'), 0.1, 3, 0.01, 1.15,
      (v) => { state.sensitivity = v; }],
    ['speed', translator.t('visualizer.speed'), 0.1, 3, 0.01, 1,
      (v) => { engine.introDuration = 26 / v; }],
    ['depth', translator.t('visualizer.depth'), 0, 1, 0.01, 0.4,
      (v) => { engine.setParams({ fog: 0.6 + v * 1.6, gravity: v }); }],
    ['hue', translator.t('visualizer.color'), 0, 1, 0.01, 0.62,
      (v) => {
        const accent = [0.30 + v * 0.5, 0.42 + v * 0.28, 0.72 + v * 0.18];
        engine.setParams({ accent });
      }],
  ];
  for (const [id, label, min, max, step, value, apply] of definitions) {
    host.append(slider({
      id: `visualizer-${id}`,
      label,
      min, max, step, value,
      format: (v) => v.toFixed(2),
      onInput: apply,
    }));
  }
}

function feed(engine) {
  const tick = () => {
    requestAnimationFrame(tick);
    const frame = acoustic.frame();
    if (!frame) return;
    const sensitivity = state.sensitivity || 1.15;
    engine.setFeatures({
      energy: Math.min(1, frame.energy * sensitivity),
      low: Math.min(1, frame.low * sensitivity),
      mid: Math.min(1, frame.midBand * sensitivity),
      high: Math.min(1, frame.high * sensitivity),
      beat: frame.beat,
    });
    const readout = q('energy');
    if (readout) {
      readout.style.setProperty('--energy', String(Math.min(1, frame.energy * sensitivity)));
      readout.textContent = `${Math.round(frame.energy * 100)} %`;
    }
  };
  tick();
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/visualizer' });
  const engine = await initEngine(translator);
  if (!engine) return;
  state.engine = engine;
  wirePresets(engine, translator);
  wireControls(engine, translator);

  const input = q('file');
  input?.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const info = await lab.load(file);
      lab.params.bypass = false;
      lab.play();
      acoustic.attach(lab.analysers(), lab.context.sampleRate);
      state.mode = 'file';
      const source = q('source');
      if (source) source.textContent = info.name;
      toast(info.name);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const testButton = q('test-signal');
  testButton?.addEventListener('click', () => {
    if (state.test) {
      for (const node of state.test.nodes) {
        try { node.stop(); } catch { /* ya parado */ }
      }
      state.test = null;
      testButton.setAttribute('aria-pressed', 'false');
      return;
    }
    startTestSignal();
    testButton.setAttribute('aria-pressed', 'true');
    const source = q('source');
    if (source) source.textContent = translator.t('visualizer.testSignal');
    toast(translator.t('visualizer.testSignalOn'));
  });

  const source = q('source');
  if (source) source.textContent = translator.t('visualizer.noSignal');
  feed(engine);
}

main();
