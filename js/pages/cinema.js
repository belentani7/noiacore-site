/**
 * Cinema · una sola toma larga.
 *
 * El recorrido se divide en capítulos que describen lo que la cámara hace de
 * verdad (aproximación, órbita, núcleo, retirada). No son «capítulos narrativos»
 * con contenido inventado: son planos de la escena y cada uno está atado a un
 * tramo del progreso de cámara.
 */

import { boot, webgl2Available, mountFallbackStage, prefersReducedMotion } from './boot.js';
import { CinematicEngine } from '../core/engine.js';
import { mountStatusBar, toast } from '../core/ui.js';

const CHAPTERS = [
  { at: 0.0, translation: 'cinema.chapter1' },
  { at: 0.28, translation: 'cinema.chapter2' },
  { at: 0.56, translation: 'cinema.chapter3' },
  { at: 0.8, translation: 'cinema.chapter4' },
];

const state = { engine: null, paused: false };

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

function chapterFor(progress) {
  let current = CHAPTERS[0];
  for (const chapter of CHAPTERS) if (progress >= chapter.at) current = chapter;
  return current;
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/cinema' });
  const canvas = q('canvas');
  const stage = document.querySelector('[data-stage]');
  if (!canvas || !webgl2Available()) {
    if (stage) mountFallbackStage(stage, translator);
    return;
  }

  let engine;
  try {
    engine = new CinematicEngine(canvas, { preset: 'event-horizon', introDuration: 72 });
    await engine.init();
    engine.setProfile(prefersReducedMotion() ? 'eco' : 'cinema');
    engine.start();
    state.engine = engine;
    mountStatusBar(engine, translator);

    const caption = q('caption');
    const timeline = q('timeline');
    const clock = q('clock');

    engine.on('stats', () => {
      const stats = engine.stats();
      const chapter = chapterFor(stats.progress);
      if (caption) {
        const text = translator.t(chapter.translation);
        if (caption.textContent !== text) {
          caption.textContent = text;
          caption.dataset.pulse = 'true';
          setTimeout(() => { caption.dataset.pulse = 'false'; }, 600);
        }
      }
      if (timeline) timeline.value = String(Math.round(stats.progress * 1000));
      if (clock) {
        const seconds = Math.round(stats.progress * engine.introDuration);
        clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
      }
    });

    timeline?.addEventListener('input', () => {
      engine.progress = Number(timeline.value) / 1000;
      engine.introSkipped = true;
    });

    const toggle = q('toggle');
    toggle?.addEventListener('click', () => {
      state.paused = !state.paused;
      if (state.paused) engine.stop();
      else engine.start();
      toggle.setAttribute('aria-pressed', String(state.paused));
      toggle.textContent = state.paused ? translator.t('cinema.resume') : translator.t('cinema.pause');
    });

    document.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === ' ') {
        event.preventDefault();
        toggle?.click();
      }
      if (event.key === 'ArrowRight' && engine) engine.progress = Math.min(1, engine.progress + 0.05);
      if (event.key === 'ArrowLeft' && engine) engine.progress = Math.max(0, engine.progress - 0.05);
    });

    const quality = q('quality');
    if (quality) quality.value = engine.profile;
    quality?.addEventListener('change', () => {
      engine.setProfile(quality.value);
      toast(`${translator.t('perf.profile')}: ${quality.value}`);
    });

    new ResizeObserver(() => engine.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) engine.stop();
      else if (!state.paused) engine.start();
    });
  } catch (error) {
    console.error(error);
    if (stage) mountFallbackStage(stage, translator);
  }
}

main();
