/**
 * Music Archive.
 *
 * Regla que gobierna esta página: **no se inventa nada**. Ni fechas de lanzamiento,
 * ni premios, ni certificaciones, ni créditos. Cada pieza viene del corpus real
 * del autor con el documento del que procede, y su estado de producción es el que
 * es. El archivo no reproduce audio porque no hay masters públicos que reproducir:
 * dice eso en lugar de enseñar un reproductor vacío.
 */

import { boot } from './boot.js';
import { toast } from '../core/ui.js';

const state = { tracks: [], filter: '', era: 'todas' };

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

function renderList(translator) {
  const host = q('tracks');
  if (!host) return;
  const term = state.filter.trim().toLowerCase();
  const visible = state.tracks.filter((track) => {
    const matchesEra = state.era === 'todas' || track.era === state.era;
    const matchesTerm = !term
      || track.title.toLowerCase().includes(term)
      || track.era.toLowerCase().includes(term)
      || track.source_document.toLowerCase().includes(term);
    return matchesEra && matchesTerm;
  });

  host.innerHTML = '';
  if (!visible.length) {
    host.innerHTML = `<p class="small">${translator.t('archive.empty')}</p>`;
  }
  for (const track of visible) {
    const article = document.createElement('article');
    article.className = 'track';
    article.innerHTML = `
      <div class="track-head">
        <h3>${track.title}</h3>
        <span class="track-status" data-status="${track.status.replace(/\s+/g, '-')}">${track.status}</span>
      </div>
      <dl class="track-meta">
        <dt>${translator.t('archive.era')}</dt><dd>${track.era}</dd>
        <dt>${translator.t('archive.credits')}</dt><dd>${track.credits}</dd>
        <dt>${translator.t('archive.technical')}</dt><dd>${track.technical}</dd>
        <dt>${translator.t('archive.source')}</dt><dd><code>${track.source_document}</code></dd>
      </dl>
      <p class="track-note">${translator.t('archive.noAudio')}</p>`;
    host.append(article);
  }
  const count = q('count');
  if (count) count.textContent = String(visible.length);
}

function renderEras(translator) {
  const host = q('eras');
  if (!host) return;
  const eras = ['todas', ...new Set(state.tracks.map((track) => track.era))];
  host.innerHTML = '';
  for (const era of eras) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.textContent = era;
    button.setAttribute('aria-pressed', String(era === state.era));
    button.addEventListener('click', () => {
      state.era = era;
      for (const other of host.children) other.setAttribute('aria-pressed', String(other === button));
      renderList(translator);
    });
    host.append(button);
  }
}

async function main() {
  const translator = await boot({ active: '/music', nested: true, musicNav: '/music/archive' });
  try {
    const response = await fetch('/api/archive', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    state.tracks = data.tracks;
    renderEras(translator);
    renderList(translator);

    const search = q('search');
    search?.addEventListener('input', () => {
      state.filter = search.value;
      renderList(translator);
    });

    const policy = q('policy');
    if (policy) policy.textContent = translator.t('archive.policy');
  } catch (error) {
    console.error(error);
    toast(translator.t('error.archive'), 'error');
  }
}

main();
