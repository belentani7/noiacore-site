/**
 * Acoustic Intelligence Engine · página del analizador.
 *
 * Tres etiquetas separan lo que se sabe de lo que se supone:
 *   MEDIDO      → sale de la señal, cuadro a cuadro
 *   APROXIMADO  → heurística declarada (tempo, pulso)
 *   AUSENTE     → no implementado en esta release (LUFS, fase por banda)
 * Lo ausente aparece como ausente. Rellenar el hueco sería más fácil y sería peor.
 */

import { boot } from './boot.js';
import { SpatialLab } from '../core/audio.js';
import { AcousticEngine, METRIC_DOCS } from '../core/analysis.js';
import { SpectrumView, SpectrogramView, Meter, toast, formatTime, formatDb } from '../core/ui.js';

const lab = new SpatialLab();
const acoustic = new AcousticEngine();
const state = { file: null, playing: false, raf: null };

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

function metric(label, value, kind, hint) {
  const row = document.createElement('div');
  row.className = 'metric';
  row.innerHTML = `
    <span class="metric-label">${label}</span>
    <span class="metric-value">${value}</span>
    <span class="metric-kind kind-${kind}">${kind}</span>
    ${hint ? `<span class="metric-hint">${hint}</span>` : ''}`;
  return row;
}

function renderMetrics(translator, frame) {
  const host = q('metrics');
  if (!host) return;
  host.innerHTML = '';
  host.append(
    metric(translator.t('meter.rms'), formatDb(frame.rmsDb), 'medido', METRIC_DOCS.rms),
    metric(translator.t('meter.peak'), formatDb(frame.peakDb), 'medido', METRIC_DOCS.peak),
    metric(translator.t('meter.crest'), `${frame.crest.toFixed(1)} dB`, 'medido', METRIC_DOCS.crest),
    metric(translator.t('meter.correlation'),
      Number.isFinite(frame.correlation) ? frame.correlation.toFixed(2) : '—',
      'medido', METRIC_DOCS.correlation),
    metric(translator.t('meter.mid'), frame.mid.toFixed(4), 'medido', METRIC_DOCS.mid),
    metric(translator.t('meter.side'), frame.side.toFixed(4), 'medido', METRIC_DOCS.side),
    metric(translator.t('meter.tempo'),
      frame.tempo ? `${frame.tempo} BPM` : '—', 'aproximado', METRIC_DOCS.tempo),
    metric(translator.t('meter.flux'), frame.flux.toFixed(3), 'medido', METRIC_DOCS.flux),
    metric(translator.t('meter.clipping'), String(frame.clipCount), 'medido',
      translator.t('meter.clippingHint')),
    metric('LUFS', translator.t('meter.absent'), 'ausente', translator.t('meter.lufsWhy')),
  );
}

function renderBands(frame) {
  const host = q('bands');
  if (!host || !host.children.length) return;
  const values = {
    sub: frame.bands.sub, low: frame.bands.low, mid: frame.bands.mid,
    high: frame.bands.high, air: frame.bands.air,
  };
  for (const [name, db] of Object.entries(values)) {
    const meter = host.querySelector(`[data-band="${name}"]`);
    if (!meter) continue;
    const bar = meter.querySelector('.band-fill');
    const norm = Math.max(0, Math.min(1, (db + 80) / 68));
    if (bar) bar.style.inlineSize = `${(norm * 100).toFixed(1)}%`;
    const readout = meter.querySelector('.band-db');
    if (readout) readout.textContent = `${db.toFixed(0)} dB`;
  }
}

function buildBandRows(translator) {
  const host = q('bands');
  if (!host) return;
  host.innerHTML = '';
  for (const [key, label] of [
    ['sub', '20–60 Hz'], ['low', '60–250 Hz'], ['mid', '250 Hz–2 kHz'],
    ['high', '2–6 kHz'], ['air', '6–16 kHz'],
  ]) {
    const row = document.createElement('div');
    row.className = 'freq-band';
    row.dataset.band = key;
    row.innerHTML = `
      <span class="band-label">${label}</span>
      <span class="band-track"><span class="band-fill"></span></span>
      <span class="band-db">— dB</span>`;
    host.append(row);
  }
  host.setAttribute('aria-label', translator.t('analyzer.bands'));
}

async function load(file, translator) {
  if (!file) return;
  try {
    const info = await lab.load(file);
    lab.params.bypass = true;
    acoustic.attach(lab.analysers(), lab.context.sampleRate);
    state.file = info;
    const summary = acoustic.analyseBuffer(lab.buffer);
    const host = q('summary');
    if (host) {
      host.hidden = false;
      host.innerHTML = `
        <p class="summary-title">${info.name}</p>
        <p class="small">${formatTime(summary.duration)} · ${summary.sampleRate} Hz · ${summary.channels} ch ·
        RMS ${summary.rmsDb.toFixed(1)} dB · ${q('summary')?.dataset.kind || ''}</p>`;
    }
    toast(info.name);
    loop(translator);
  } catch (error) {
    console.error(error);
    toast(`Error: ${error.message}`, 'error');
  }
}

function loop(translator) {
  const spectrumView = new SpectrumView(q('spectrum'));
  const spectrogram = new SpectrogramView(q('spectrogram'));
  const wave = q('wave');
  const rmsMeter = q('rms-meter') ? new Meter(q('rms-meter'), { label: 'RMS' }) : null;

  const resize = () => {
    spectrumView.resize();
    spectrogram.resize();
    if (wave) {
      const rect = wave.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      wave.width = Math.max(2, Math.floor(rect.width * dpr));
      wave.height = Math.max(2, Math.floor(rect.height * dpr));
    }
  };
  resize();
  window.addEventListener('resize', resize);

  let counter = 0;
  const tick = () => {
    state.raf = requestAnimationFrame(tick);
    const frame = acoustic.frame();
    if (!frame) return;
    counter += 1;
    if (counter % 3 === 0) {
      spectrumView.draw(acoustic.freqL, acoustic.sampleRate);
      spectrogram.push(acoustic.freqL);
      if (wave) {
        const ctx = wave.getContext('2d');
        const { width, height } = wave;
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(245, 248, 255, 0.5)';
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
      rmsMeter?.set(frame.rmsDb);
      renderBands(frame);
      renderMetrics(translator, frame);
      const time = q('time');
      if (time) time.textContent = `${formatTime(lab.time())} / ${formatTime(lab.duration)}`;
    }
  };
  tick();
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/analyzer' });
  buildBandRows(translator);

  const input = q('file');
  input?.addEventListener('change', () => load(input.files?.[0], translator));

  const play = q('play');
  play?.addEventListener('click', () => {
    try {
      if (lab.playing) {
        lab.pause();
        state.playing = false;
        play.textContent = translator.t('spatial.play');
        play.setAttribute('aria-pressed', 'false');
      } else {
        lab.play();
        state.playing = true;
        play.textContent = translator.t('spatial.pause');
        play.setAttribute('aria-pressed', 'true');
        acoustic.attach(lab.analysers(), lab.context.sampleRate);
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  // la primera pintura de métricas se hace con el traductor resuelto
  renderMetrics(translator, {
    rmsDb: -Infinity, peakDb: -Infinity, crest: 0, correlation: 0, mid: 0, side: 0,
    tempo: 0, tempoConfidence: 0, flux: 0, clipCount: 0, kind: 'medido',
  });

  // sin archivo, la página explica el método en lugar de fingir una señal
  if (!state.file) {
    const empty = q('empty-state');
    if (empty) empty.hidden = false;
  }
}

main();
