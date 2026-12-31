/**
 * NOIACORE LAB · i18n de cuatro lenguas, sin traducción parcial.
 *
 * Los tres idiomas de trabajo (pt-BR, es, en) y el catalán. Las frases de marca
 * no se traducen: «Sound isn't the limit yet.» y «8 dimensions and rising.»
 * viajan igual en las cuatro versiones, porque son identidad, no interfaz.
 *
 * Si falta una clave en un idioma, el cargador cae al inglés y lo registra; el
 * test de paridad (tests/test_i18n.py) falla antes de que eso llegue a la calle.
 */

export const LANGUAGES = [
  { code: 'pt', label: 'Português', region: 'Brasil' },
  { code: 'es', label: 'Español', region: 'España · LatAm' },
  { code: 'en', label: 'English', region: 'International' },
  { code: 'ca', label: 'Català', region: 'Catalunya' },
];

const FALLBACK = 'en';
const STORAGE_KEY = 'noiacore.lang';
const cache = new Map();

export function detectLanguage() {
  const stored = safeRead(STORAGE_KEY);
  if (stored && LANGUAGES.some((l) => l.code === stored)) return stored;
  const languages = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
  for (const tag of languages) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (LANGUAGES.some((l) => l.code === base)) return base;
  }
  return 'en';
}

function safeRead(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* modo privado: se ignora */
  }
}

async function load(code) {
  if (cache.has(code)) return cache.get(code);
  const response = await fetch(`/i18n/${code}.json`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`i18n ${code}: ${response.status}`);
  const dict = await response.json();
  cache.set(code, dict);
  return dict;
}

export class Translator {
  constructor(dict, code) {
    this.dict = dict;
    this.code = code;
    this.missing = new Set();
  }

  /** Con interpolación de {variables}. */
  t(key, vars) {
    const raw = this.dict[key];
    if (raw === undefined) {
      this.missing.add(key);
      return key;
    }
    if (!vars) return raw;
    return String(raw).replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match);
  }

  has(key) {
    return Object.prototype.hasOwnProperty.call(this.dict, key);
  }
}

/** Aplica el diccionario al documento: texto, atributos y <title>. */
export function apply(root, translator) {
  document.documentElement.lang = translator.code === 'pt' ? 'pt-BR' : translator.code;

  for (const node of root.querySelectorAll('[data-i18n]')) {
    const key = node.getAttribute('data-i18n');
    if (!key) continue;
    node.textContent = translator.t(key);
  }
  for (const node of root.querySelectorAll('[data-i18n-attr]')) {
    const spec = node.getAttribute('data-i18n-attr') || '';
    for (const pair of spec.split(';')) {
      const [attribute, key] = pair.split('=').map((part) => part && part.trim());
      if (attribute && key) node.setAttribute(attribute, translator.t(key));
    }
  }
  const titleKey = document.body?.dataset.i18nTitle;
  if (titleKey) document.title = `${translator.t(titleKey)} · NOIACORE LAB`;
}

export async function createTranslator(code) {
  const language = LANGUAGES.some((l) => l.code === code) ? code : detectLanguage();
  const dict = await load(language);
  let fallback = {};
  if (language !== FALLBACK) {
    try {
      fallback = await load(FALLBACK);
    } catch {
      fallback = {};
    }
  }
  const merged = { ...fallback, ...dict };
  const translator = new Translator(merged, language);
  translator.missing = new Set(Object.keys(fallback).filter((key) => !(key in dict)));
  return translator;
}

/** Selector de idioma accesible: botones con rol de radio. */
export function languageSwitcher(container, current, onChange) {
  container.innerHTML = '';
  container.setAttribute('role', 'radiogroup');
  container.setAttribute('aria-label', 'Idioma / Language');
  for (const language of LANGUAGES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lang-option';
    button.textContent = language.label;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(language.code === current));
    button.tabIndex = language.code === current ? 0 : -1;
    button.addEventListener('click', () => {
      safeWrite(STORAGE_KEY, language.code);
      onChange(language.code);
    });
    container.append(button);
  }
}

export function rememberLanguage(code) {
  safeWrite(STORAGE_KEY, code);
}
