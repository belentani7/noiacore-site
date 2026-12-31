/**
 * Arranque común: idioma, cabecera, pie, barra de estado y avisos de entorno.
 * Cada página llama a `boot()` una vez y recibe el traductor ya resuelto.
 */

import { createTranslator, apply, rememberLanguage } from '../core/i18n.js';
import { mountShell, mountMusicNav, mountFooter, toast } from '../core/ui.js';

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function webgl2Available() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

export async function boot({ active = '/', nested = false, musicNav = null } = {}) {
  let code = null;
  try {
    code = localStorage.getItem('noiacore.lang');
  } catch {
    code = null;
  }
  let translator;
  try {
    translator = await createTranslator(code);
  } catch (error) {
    console.error('i18n', error);
    translator = await createTranslator('en');
  }

  const paint = (current) => {
    apply(document, current);
    mountShell({
      translator: current,
      active,
      nested,
      onChangeLanguage: (next) => {
        rememberLanguage(next);
        window.location.reload();
      },
    });
    if (musicNav) mountMusicNav({ translator: current, active: musicNav });
    mountFooter({ translator: current });
    document.body.dataset.ready = 'true';
  };

  paint(translator);
  return translator;
}

/** Muestra un aviso cuando el navegador no puede con WebGL2, sin drama. */
export function mountFallbackStage(host, translator) {
  host.classList.add('is-fallback');
  const note = document.createElement('div');
  note.className = 'stage-fallback';
  note.innerHTML = `
    <div class="fallback-art" aria-hidden="true">
      <svg viewBox="0 0 400 220" role="presentation" focusable="false">
        <defs>
          <linearGradient id="fb" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#0B1220"/><stop offset="1" stop-color="#020305"/>
          </linearGradient>
          <radialGradient id="fg" cx="50%" cy="42%" r="30%">
            <stop offset="0" stop-color="#F5F8FF" stop-opacity=".95"/>
            <stop offset="1" stop-color="#849EC6" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="400" height="220" fill="url(#fb)"/>
        <circle cx="200" cy="94" r="70" fill="url(#fg)" opacity=".8"/>
        <path d="M188 0h24v220h-24z" fill="#C8CED8" opacity=".12"/>
        <ellipse cx="200" cy="168" rx="150" ry="26" fill="none" stroke="#849EC6" stroke-opacity=".35"/>
        <ellipse cx="200" cy="180" rx="110" ry="18" fill="none" stroke="#C8CED8" stroke-opacity=".22"/>
      </svg>
    </div>
    <p>${translator.t('fallback.webgl')}</p>
    <p class="small">${translator.t('fallback.static')}</p>`;
  host.append(note);
}

export function announce(message) {
  toast(message);
}
