/**
 * Portada de NOIACORE LAB.
 *
 * La intro cinematográfica no bloquea nada: el botón de salto está visible desde
 * el primer fotograma, con el foco puesto en él, y la navegación de la cabecera
 * funciona durante toda la toma. Si el sistema pide movimiento reducido, la
 * escena arranca ya en el plano final y no hay animación de cámara.
 */

import { boot, webgl2Available, prefersReducedMotion, mountFallbackStage } from './boot.js';
import { CinematicEngine } from '../core/engine.js';
import { mountStatusBar, toast } from '../core/ui.js';

const stage = document.querySelector('[data-stage]');
const overlay = document.querySelector('[data-intro]');

async function renderManifest(translator) {
  const grid = document.querySelector('[data-divisions]');
  if (!grid) return;
  try {
    const response = await fetch('/api/manifest', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();

    grid.innerHTML = '';
    for (const division of data.release.divisions) {
      const article = document.createElement('article');
      article.className = 'card division-card';
      article.innerHTML = `
        <header>
          <p class="eyebrow">${division.status === 'live' ? '● live' : division.status}</p>
          <h3><a href="${division.route}">${division.name}</a></h3>
        </header>
        <p class="card-copy">${division.summary}</p>
        <p class="card-tagline">${division.tagline}</p>`;
      grid.append(article);
    }

    const modules = document.querySelector('[data-modules]');
    if (modules) {
      modules.innerHTML = '';
      for (const module of data.release.modules) {
        const row = document.createElement('a');
        row.className = 'module-row';
        row.href = module.route;
        row.innerHTML = `
          <span class="module-name">${module.name}</span>
          <span class="module-copy">${module.summary}</span>
          <span class="module-measured">${module.measured}</span>
          <span class="module-status">${module.status}</span>`;
        modules.append(row);
      }
    }
  } catch (error) {
    console.error('manifest', error);
    grid.innerHTML = `<p class="small">${translator.t('error.manifest')}</p>`;
  }
}

function wireIntro(engine, translator) {
  if (!overlay) return;
  const skip = overlay.querySelector('[data-skip]');
  const finish = () => {
    overlay.dataset.done = 'true';
    overlay.hidden = true;
    document.body.classList.add('intro-done');
  };
  if (prefersReducedMotion()) finish();

  skip?.addEventListener('click', () => {
    engine.skipIntro();
    finish();
    document.querySelector('main')?.focus?.();
  });

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      skip?.click();
    }
  });

  // Escape salta la intro desde cualquier punto: el foco no se roba al cargar,
  // porque el primer Tab debe llevar al enlace de salto de contenido.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && overlay.dataset.done !== 'true') {
      engine.skipIntro();
      finish();
    }
  });

  engine.on('introend', () => {
    if (overlay.dataset.done !== 'true') finish();
  });
}

async function main() {
  const translator = await boot({ active: '/' });
  await renderManifest(translator);

  if (!stage) return;
  const canvas = stage.querySelector('canvas');
  if (!canvas || !webgl2Available()) {
    mountFallbackStage(stage, translator);
    document.body.classList.add('intro-done');
    return;
  }

  let engine;
  try {
    engine = new CinematicEngine(canvas, { profile: 'balanced', preset: 'black-water' });
    await engine.init();
    engine.setProfile(prefersReducedMotion() ? 'eco' : 'balanced');
    engine.start();
    mountStatusBar(engine, translator);
    wireIntro(engine, translator);

    // pausa cuando la pestaña no se ve: no se gasta batería dibujando al vacío
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) engine.stop();
      else engine.start();
    });

    const observer = new ResizeObserver(() => engine.resize());
    observer.observe(canvas);

    window.addEventListener('beforeunload', () => engine.dispose(), { once: true });

    // enlace de rescate: si algo falla, el usuario puede bajar a contenido
    document.querySelector('[data-fallback-2d]')?.addEventListener('click', () => {
      engine.stop();
      mountFallbackStage(stage, translator);
      toast(translator.t('fallback.static'));
    });
  } catch (error) {
    console.error('engine', error);
    mountFallbackStage(stage, translator);
    document.body.classList.add('intro-done');
  }
}

main();
