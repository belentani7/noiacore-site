/**
 * Spatial Audio Lab · consola de trabajo.
 *
 * Contrato de privacidad que la interfaz cumple y declara: el archivo se lee con
 * FileReader desde memoria, se decodifica en el AudioContext local y nunca se
 * envía. No hay `fetch` hacia fuera en este módulo. La exportación WAV se genera
 * en el equipo con OfflineAudioContext.
 */

import { boot, announce } from './boot.js';
import { SpatialLab, PRESETS as SPATIAL_PRESETS } from '../core/audio.js';
import { AcousticEngine } from '../core/analysis.js';
import { slider, toast, formatTime, formatBytes, formatDb } from '../core/ui.js';

const lab = new SpatialLab();
const acoustic = new AcousticEngine();
const state = { loaded: null, raf: null, ab: false };

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

function renderMeta(translator) {
  const meta = q('meta');
  if (!meta || !state.loaded) return;
  meta.innerHTML = `
    <dt>${translator.t('spatial.file')}</dt><dd>${state.loaded.name}</dd>
    <dt>${translator.t('spatial.duration')}</dt><dd>${formatTime(state.loaded.duration)}</dd>
    <dt>${translator.t('spatial.channels')}</dt><dd>${state.loaded.channels}</dd>
    <dt>${translator.t('spatial.sampleRate')}</dt><dd>${state.loaded.sampleRate} Hz</dd>
    <dt>${translator.t('spatial.size')}</dt><dd>${formatBytes(state.loaded.size)}</dd>`;
  meta.hidden = false;
}

function wireFile(translator) {
  const input = q('file');
  const drop = q('drop');
  if (!input) return;

  const handle = async (file) => {
    if (!file) return;
    try {
      announce(translator.t('spatial.loading'));
      state.loaded = await lab.load(file);
      acoustic.attach(lab.analysers(), lab.context.sampleRate);
      renderMeta(translator);
      q('transport').hidden = false;
      toast(`${translator.t('spatial.ready')}: ${file.name}`);
      drawLoop();
    } catch (error) {
      console.error(error);
      toast(`${translator.t('spatial.error')}: ${error.message}`, 'error');
    }
  };

  input.addEventListener('change', () => handle(input.files?.[0]));

  for (const type of ['dragenter', 'dragover']) {
    drop?.addEventListener(type, (event) => {
      event.preventDefault();
      drop.dataset.drag = 'true';
    });
  }
  for (const type of ['dragleave', 'drop']) {
    drop?.addEventListener(type, (event) => {
      event.preventDefault();
      drop.dataset.drag = 'false';
    });
  }
  drop?.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) handle(file);
  });
}

function wireTransport(translator) {
  const play = q('play');
  const stop = q('stop');
  const time = q('time');
  const seek = q('seek');

  play?.addEventListener('click', () => {
    try {
      if (lab.playing) {
        lab.pause();
        play.textContent = translator.t('spatial.play');
        play.setAttribute('aria-pressed', 'false');
      } else {
        lab.play();
        play.textContent = translator.t('spatial.pause');
        play.setAttribute('aria-pressed', 'true');
        acoustic.attach(lab.analysers(), lab.context.sampleRate);
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  stop?.addEventListener('click', () => {
    lab.pause();
    lab.seek(0);
    play.textContent = translator.t('spatial.play');
    play.setAttribute('aria-pressed', 'false');
    if (time) time.textContent = '0:00';
  });

  seek?.addEventListener('input', () => {
    const value = Number(seek.value);
    lab.seek(value);
    if (time) time.textContent = formatTime(value);
  });

  const exportButton = q('export');
  exportButton?.addEventListener('click', async () => {
    exportButton.disabled = true;
    exportButton.dataset.busy = 'true';
    try {
      const blob = await lab.exportWav();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `noiacore-spatial-${Date.now()}.wav`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      toast(translator.t('spatial.exported'));
    } catch (error) {
      toast(`${translator.t('spatial.error')}: ${error.message}`, 'error');
    } finally {
      exportButton.disabled = false;
      exportButton.dataset.busy = 'false';
    }
  });
}

function wireControls(translator) {
  const host = q('controls');
  if (!host) return;

  const definitions = [
    { key: 'width', label: translator.t('spatial.width'), min: 0, max: 1.6, step: 0.01, value: lab.params.width,
      format: (v) => `${Math.round(v * 100)} %` },
    { key: 'depth', label: translator.t('spatial.depth'), min: 0, max: 1, step: 0.01, value: lab.params.depth,
      format: (v) => `${Math.round(v * 100)} %` },
    { key: 'azimuth', label: translator.t('spatial.azimuth'), min: -180, max: 180, step: 1, value: lab.params.azimuth,
      format: (v) => `${Math.round(v)}°` },
    { key: 'reverb', label: translator.t('spatial.reverb'), min: 0, max: 1, step: 0.01, value: lab.params.reverb,
      format: (v) => `${Math.round(v * 100)} %` },
    { key: 'bilateral', label: translator.t('spatial.bilateral'), min: 0, max: 2, step: 0.01, value: lab.params.bilateral,
      format: (v) => `${v.toFixed(2)} ms` },
    { key: 'volume', label: translator.t('spatial.volume'), min: 0, max: 1, step: 0.01, value: lab.params.volume,
      format: (v) => `${Math.round(v * 100)} %` },
  ];

  for (const definition of definitions) {
    host.append(slider({
      id: `spatial-${definition.key}`,
      label: definition.label,
      min: definition.min,
      max: definition.max,
      step: definition.step,
      value: definition.value,
      format: definition.format,
      onInput: (value) => {
        if (definition.key === 'azimuth') lab.set({ azimuth: value });
        else lab.set({ [definition.key]: value });
      },
    }));
  }

  const presetHost = q('presets');
  if (presetHost) {
    presetHost.innerHTML = '';
    for (const [name, values] of Object.entries(SPATIAL_PRESETS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = name.toUpperCase();
      button.addEventListener('click', () => {
        lab.set(values);
        toast(`${translator.t('spatial.preset')}: ${name}`);
        for (const input of host.querySelectorAll('input[type="range"]')) {
          const key = input.id.replace('spatial-', '');
          if (key in values) {
            input.value = String(values[key]);
            input.dispatchEvent(new Event('input'));
          }
        }
      });
      presetHost.append(button);
    }
  }

  const bypass = q('bypass');
  bypass?.addEventListener('click', () => {
    const next = !lab.params.bypass;
    lab.set({ bypass: next });
    bypass.setAttribute('aria-pressed', String(next));
    bypass.dataset.active = String(next);
  });

  // A/B: compara el procesado con la señal seca sin perder la posición
  const ab = q('ab');
  ab?.addEventListener('click', () => {
    state.ab = !state.ab;
    lab.set({ bypass: state.ab });
    ab.setAttribute('aria-pressed', String(state.ab));
    ab.dataset.active = String(state.ab);
    toast(`${state.ab ? 'B · bypass' : 'A · procesado'}`);
  });
}

function sizeCanvas(canvas) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(2, Math.floor(rect.width * dpr));
  canvas.height = Math.max(2, Math.floor(rect.height * dpr));
}

function drawLoop() {
  const spectrumCanvas = q('spectrum');
  const waveCanvas = q('wave');
  // los lienzos nacen a 300×150: se miden antes de dibujar y al cambiar el tamaño
  sizeCanvas(spectrumCanvas);
  sizeCanvas(waveCanvas);
  window.addEventListener('resize', () => {
    sizeCanvas(spectrumCanvas);
    sizeCanvas(waveCanvas);
  });
  const level = q('level');
  const peak = q('peak');
  const crest = q('crest');
  const correlation = q('correlation');

  const tick = () => {
    state.raf = requestAnimationFrame(tick);
    const frame = acoustic.frame();
    if (!frame) return;

    if (spectrumCanvas) {
      const ctx = spectrumCanvas.getContext('2d');
      const width = spectrumCanvas.width;
      const height = spectrumCanvas.height;
      ctx.clearRect(0, 0, width, height);
      const bars = 96;
      const bins = acoustic.freqL.length;
      for (let i = 0; i < bars; i += 1) {
        const index = Math.floor(Math.pow(i / bars, 1.8) * bins);
        const db = acoustic.freqL[index];
        const norm = Math.max(0, Math.min(1, (db + 90) / 90));
        const barHeight = norm * height;
        ctx.fillStyle = `rgba(${200 + norm * 45}, ${206 + norm * 42}, ${216 + norm * 39}, ${0.25 + norm * 0.7})`;
        ctx.fillRect((i / bars) * width, height - barHeight, width / bars - 2, barHeight);
      }
    }

    if (waveCanvas) {
      const ctx = waveCanvas.getContext('2d');
      const { width, height } = waveCanvas;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(245, 248, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const samples = acoustic.timeL;
      const step = Math.max(1, Math.floor(samples.length / width));
      for (let i = 0, x = 0; i < samples.length; i += step, x += 1) {
        const y = height / 2 - samples[i] * height * 0.46;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (level) level.textContent = formatDb(frame.rmsDb);
    if (peak) peak.textContent = formatDb(frame.peakDb);
    if (crest) crest.textContent = `${frame.crest.toFixed(1)} dB`;
    if (correlation) {
      const known = Number.isFinite(frame.correlation);
      correlation.textContent = known ? frame.correlation.toFixed(2) : '—';
      correlation.dataset.warn = String(known && frame.correlation < -0.2);
    }

    const playhead = q('seek');
    const time = q('time');
    if (playhead && lab.duration) {
      playhead.max = String(Math.floor(lab.duration));
      if (lab.playing) playhead.value = String(Math.floor(lab.time()));
      if (time) time.textContent = `${formatTime(lab.time())} / ${formatTime(lab.duration)}`;
    }
  };
  tick();
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/spatial' });
  wireFile(translator);
  wireTransport(translator);
  wireControls(translator);

  const policy = document.querySelector('[data-policy]');
  if (policy) policy.textContent = translator.t('spatial.policy');

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && lab.playing) {
      lab.pause();
      const play = q('play');
      if (play) {
        play.textContent = translator.t('spatial.play');
        play.setAttribute('aria-pressed', 'false');
      }
    }
  });
}

main();
