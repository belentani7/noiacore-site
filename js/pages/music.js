/**
 * Portada de la división musical. Los módulos vienen del manifiesto del servidor:
 * si un módulo deja de existir, desaparece de la lista en lugar de quedarse como
 * una tarjeta que promete algo que no hay.
 */

import { boot } from './boot.js';

const FALLBACK = [
  { name: 'Spatial Audio Lab', route: '/music/spatial', summary: '', status: 'live' },
  { name: 'Acoustic Intelligence', route: '/music/analyzer', summary: '', status: 'live' },
  { name: 'Visual Engine', route: '/music/visualizer', summary: '', status: 'live' },
  { name: 'Cinematic Studio', route: '/music/studio', summary: '', status: 'live' },
  { name: 'Music Archive', route: '/music/archive', summary: '', status: 'live' },
  { name: 'Cinema', route: '/music/cinema', summary: '', status: 'beta' },
];

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music' });
  const host = document.querySelector('[data-modules]');
  if (!host) return;

  let modules = FALLBACK;
  try {
    const response = await fetch('/api/modules', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    modules = data.modules.filter((module) =>
      ['spatial', 'analyzer', 'visualizer', 'studio', 'archive', 'cinema'].includes(module.key));
  } catch (error) {
    console.error('modules', error);
  }

  host.innerHTML = '';
  for (const module of modules) {
    const article = document.createElement('article');
    article.className = 'card';
    article.innerHTML = `
      <header>
        <p class="eyebrow">${module.status}</p>
        <h2><a href="${module.route}">${module.name}</a></h2>
      </header>
      <p class="card-copy">${module.summary || translator.t(`music.${module.route.split('/').pop()}.lead`)}</p>`;
    host.append(article);
  }
}

main();
