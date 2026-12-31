/**
 * Notas de investigación desde /api/research. Cada nota trae su etiqueta
 * (medido · aproximado · experimental) y su referencia; la página no añade
 * entusiasmo, solo ordena.
 */

import { boot } from './boot.js';

const KIND_LABEL = {
  medido: 'research.kind.medido',
  aproximado: 'research.kind.aproximado',
  experimental: 'research.kind.experimental',
};

async function main() {
  const translator = await boot({ active: '/research' });
  const host = document.querySelector('[data-el="notes"]');
  if (!host) return;

  try {
    const response = await fetch('/api/research', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    host.innerHTML = '';
    for (const note of data.notes) {
      const article = document.createElement('article');
      article.className = 'card';
      const kindKey = KIND_LABEL[note.kind] || 'research.kind.experimental';
      article.innerHTML = `
        <header>
          <p class="eyebrow"><span class="kind-${note.kind}">${translator.t(kindKey)}</span></p>
          <h3>${note.title}</h3>
        </header>
        <p class="card-copy">${note.detail}</p>
        <p class="card-tagline">${note.reference}</p>`;
      host.append(article);
    }
  } catch (error) {
    console.error(error);
    host.innerHTML = `<p class="small">${translator.t('error.research')}</p>`;
  }
}

main();
