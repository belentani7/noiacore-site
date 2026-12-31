/**
 * Laboratorio: divisiones y módulos desde /api/manifest.
 * La tabla no decora: repite lo que el servidor declara y no añade nada.
 */

import { boot } from './boot.js';

function q(name) {
  return document.querySelector(`[data-el="${name}"]`);
}

async function main() {
  const translator = await boot({ active: '/lab' });
  try {
    const response = await fetch('/api/manifest', { credentials: 'same-origin' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();

    const divisions = document.querySelector('[data-divisions]');
    if (divisions) {
      divisions.innerHTML = '';
      for (const division of data.release.divisions) {
        const article = document.createElement('article');
        article.className = 'card';
        article.innerHTML = `
          <header>
            <p class="eyebrow">${division.status}</p>
            <h3><a href="${division.route}">${division.name}</a></h3>
          </header>
          <p class="card-copy">${division.summary}</p>
          <p class="card-tagline">${division.tagline}</p>`;
        divisions.append(article);
      }
    }

    const table = document.querySelector('[data-module-table]');
    if (table) {
      table.innerHTML = '';
      for (const module of data.release.modules) {
        const row = document.createElement('tr');
        row.innerHTML = `
          <th scope="row"><a href="${module.route}">${module.name}</a></th>
          <td>${module.summary}</td>
          <td class="small">${module.measured}</td>
          <td><span class="module-status">${module.status}</span></td>`;
        table.append(row);
      }
    }

    const claimNote = q('claim-note');
    if (claimNote) claimNote.textContent = data.identity.claim_note;
  } catch (error) {
    console.error(error);
    const host = document.querySelector('[data-divisions]');
    if (host) host.innerHTML = `<p class="small">${translator.t('error.manifest')}</p>`;
  }
}

main();
