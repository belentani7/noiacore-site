/**
 * NOIACORE DESIGN SYSTEM · capa de comportamiento.
 *
 * Los componentes son los que la interfaz necesita de verdad: navegación
 * orbital, paneles instrumentales, medidores, deslizadores con valor accesible,
 * consola, diálogo con foco atrapado y avisos. Nada de esto mueve la escena:
 * la escena se mueve porque el motor recibe datos.
 */

const NAV = [
  { href: '/', key: 'nav.home' },
  { href: '/lab', key: 'nav.lab' },
  { href: '/music', key: 'nav.music' },
  { href: '/research', key: 'nav.research' },
  { href: '/engineering', key: 'nav.engineering' },
  { href: '/about', key: 'nav.about' },
];

const MUSIC_NAV = [
  { href: '/music', key: 'music.overview' },
  { href: '/music/studio', key: 'music.studio' },
  { href: '/music/spatial', key: 'music.spatial' },
  { href: '/music/analyzer', key: 'music.analyzer' },
  { href: '/music/visualizer', key: 'music.visualizer' },
  { href: '/music/archive', key: 'music.archive' },
  { href: '/music/cinema', key: 'music.cinema' },
];

/** Cabecera común: marca, navegación, idioma. Se construye una vez por página. */
export function mountShell({ translator, active = '/', onChangeLanguage, nested = false }) {
  const header = document.querySelector('[data-shell="header"]');
  if (!header) return;
  header.innerHTML = '';

  const brand = document.createElement('a');
  brand.className = 'brand';
  brand.href = '/';
  brand.setAttribute('aria-label', 'NOIACORE LAB · inicio');
  brand.innerHTML = `
    <svg class="brand-mark" viewBox="0 0 32 32" role="img" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width=".9"/>
      <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width=".9"/>
      <circle cx="16" cy="16" r="1.9" fill="currentColor"/>
      <path d="M16 1v30" stroke="currentColor" stroke-opacity=".22" stroke-width=".7"/>
    </svg>
    <span class="brand-text">
      <span class="brand-name">NOIACORE<span class="brand-dot">.COM</span></span>
      <span class="brand-unit">LAB</span>
    </span>`;

  const nav = document.createElement('nav');
  nav.className = 'nav-orbital';
  nav.setAttribute('aria-label', translator.t('nav.primary'));
  const list = document.createElement('ul');
  for (const item of NAV) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = item.href;
    link.textContent = translator.t(item.key);
    if (item.href === active) link.setAttribute('aria-current', 'page');
    li.append(link);
    list.append(li);
  }
  nav.append(list);

  const right = document.createElement('div');
  right.className = 'shell-right';

  if (nested) {
    const back = document.createElement('a');
    back.className = 'shell-back';
    back.href = '/music';
    back.textContent = translator.t('music.backToDivision');
    right.append(back);
  }

  const langBox = document.createElement('div');
  langBox.className = 'lang';
  const langButton = document.createElement('button');
  langButton.type = 'button';
  langButton.className = 'lang-button';
  langButton.setAttribute('aria-haspopup', 'true');
  langButton.setAttribute('aria-expanded', 'false');
  langButton.innerHTML = `<span aria-hidden="true">⌘</span> <span class="lang-code">${translator.code.toUpperCase()}</span>`;
  langButton.setAttribute('aria-label', translator.t('a11y.language'));
  const langMenu = document.createElement('div');
  langMenu.className = 'lang-menu';
  langMenu.hidden = true;
  langMenu.setAttribute('role', 'menu');
  for (const code of ['pt', 'es', 'en', 'ca']) {
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'menuitemradio');
    option.setAttribute('aria-checked', String(code === translator.code));
    option.textContent = { pt: 'Português (BR)', es: 'Español', en: 'English', ca: 'Català' }[code];
    option.addEventListener('click', () => onChangeLanguage?.(code));
    langMenu.append(option);
  }
  langButton.addEventListener('click', () => {
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langButton.setAttribute('aria-expanded', String(open));
    if (open) langMenu.querySelector('button')?.focus();
  });
  langBox.append(langButton, langMenu);

  const menuButton = document.createElement('button');
  menuButton.type = 'button';
  menuButton.className = 'menu-toggle';
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-controls', 'primary-nav');
  menuButton.textContent = translator.t('nav.menu');
  menuButton.addEventListener('click', () => {
    const open = header.dataset.open !== 'true';
    header.dataset.open = String(open);
    menuButton.setAttribute('aria-expanded', String(open));
  });
  nav.id = 'primary-nav';

  right.append(langBox, menuButton);
  header.append(brand, nav, right);

  // cierre del menú de idioma al perder el foco o con Escape
  document.addEventListener('click', (event) => {
    if (!langBox.contains(event.target)) {
      langMenu.hidden = true;
      langButton.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !langMenu.hidden) {
      langMenu.hidden = true;
      langButton.setAttribute('aria-expanded', 'false');
      langButton.focus();
    }
  });
}

/** Subnavegación de la división musical. */
export function mountMusicNav({ translator, active }) {
  const host = document.querySelector('[data-shell="music-nav"]');
  if (!host) return;
  host.innerHTML = '';
  host.setAttribute('aria-label', translator.t('music.nav'));
  for (const item of MUSIC_NAV) {
    const link = document.createElement('a');
    link.href = item.href;
    link.textContent = translator.t(item.key);
    if (item.href === active) link.setAttribute('aria-current', 'page');
    host.append(link);
  }
}

export function mountFooter({ translator }) {
  const footer = document.querySelector('[data-shell="footer"]');
  if (!footer) return;
  footer.innerHTML = `
    <div class="footer-grid">
      <div>
        <p class="footer-brand">NOIACORE.COM · LAB</p>
        <p class="footer-line">${translator.t('brand.claim')}</p>
      </div>
      <nav aria-label="${translator.t('footer.legalNav')}" class="footer-links">
        <a href="/privacy">${translator.t('nav.privacy')}</a>
        <a href="/legal">${translator.t('nav.legal')}</a>
        <a href="/about">${translator.t('nav.about')}</a>
      </nav>
      <p class="footer-meta">${translator.t('footer.rights')}</p>
    </div>`;
}

/**
 * Deslizador del sistema: rango nativo (accesible de serie) más lectura del
 * valor en unidades reales. El atributo aria-valuetext dice lo mismo que se ve.
 */
export function slider({ id, label, min = 0, max = 1, step = 0.01, value = 0.5, unit = '', format, onInput }) {
  const wrap = document.createElement('div');
  wrap.className = 'nc-slider';

  const labelEl = document.createElement('label');
  labelEl.htmlFor = id;
  labelEl.className = 'nc-slider-label';
  labelEl.textContent = label;

  const readout = document.createElement('output');
  readout.className = 'nc-slider-value';
  readout.htmlFor = id;

  const input = document.createElement('input');
  input.type = 'range';
  input.id = id;
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);

  const show = (raw) => (format ? format(raw) : `${Number(raw).toFixed(2)}${unit}`);
  readout.textContent = show(value);
  input.setAttribute('aria-valuetext', show(value));

  input.addEventListener('input', () => {
    const raw = Number(input.value);
    const text = show(raw);
    readout.textContent = text;
    input.setAttribute('aria-valuetext', text);
    onInput?.(raw);
  });

  const head = document.createElement('div');
  head.className = 'nc-slider-head';
  head.append(labelEl, readout);
  wrap.append(head, input);
  return wrap;
}

/** Medidor horizontal con retención de pico: se lee de un vistazo. */
export class Meter {
  constructor(host, { label, min = -60, max = 0, unit = 'dB' } = {}) {
    this.min = min;
    this.max = max;
    this.unit = unit;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'nc-meter-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', label || 'medidor');
    this.width = 220;
    this.height = 12;
    this.canvas.width = this.width * 2;
    this.canvas.height = this.height * 2;
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.value = min;
    this.hold = max;
  }

  set(db) {
    this.value = Math.max(this.min, Math.min(this.max, db));
    this.hold = Math.max(this.value, this.hold - 0.6);
    this.draw();
    this.canvas.setAttribute('aria-label', `${this.canvas.getAttribute('aria-label')}: ${db.toFixed(1)} ${this.unit}`);
    return this;
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(200, 206, 216, 0.10)';
    ctx.fillRect(0, 0, width, height);

    const ratio = (this.value - this.min) / (this.max - this.min);
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, 'rgba(132, 158, 198, 0.75)');
    gradient.addColorStop(0.72, 'rgba(200, 206, 216, 0.9)');
    gradient.addColorStop(0.9, 'rgba(245, 248, 255, 0.95)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width * ratio, height);

    const holdRatio = (this.hold - this.min) / (this.max - this.min);
    ctx.fillStyle = 'rgba(245, 248, 255, 0.85)';
    ctx.fillRect(Math.max(0, width * holdRatio - 2), 0, 2, height);
  }
}

/** Espectro logarítmico: 20 Hz a 20 kHz, con caída suave y suelo de −90 dB. */
export class SpectrumView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.smooth = new Float32Array(160).fill(-90);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(2, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(2, Math.floor(rect.height * dpr));
  }

  draw(spectrum, sampleRate = 48000) {
    const ctx = this.ctx;
    if (!ctx || !spectrum) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    // retícula
    ctx.strokeStyle = 'rgba(200, 206, 216, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i += 1) {
      const y = (height / 6) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const bins = spectrum.length;
    const points = this.smooth.length;
    const nyquist = sampleRate / 2;
    for (let i = 0; i < points; i += 1) {
      const hz = 20 * Math.pow(1000, i / (points - 1));       // 20 Hz → 20 kHz
      const bin = Math.min(bins - 1, Math.max(0, Math.round((hz / nyquist) * bins)));
      const db = spectrum[bin];
      this.smooth[i] = this.smooth[i] * 0.62 + db * 0.38;
    }

    ctx.beginPath();
    for (let i = 0; i < points; i += 1) {
      const x = (i / (points - 1)) * width;
      const norm = Math.max(0, Math.min(1, (this.smooth[i] + 90) / 90));
      const y = height - norm * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, 0, 0, height);
    fill.addColorStop(0, 'rgba(200, 206, 216, 0.42)');
    fill.addColorStop(1, 'rgba(132, 158, 198, 0.04)');
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < points; i += 1) {
      const x = (i / (points - 1)) * width;
      const norm = Math.max(0, Math.min(1, (this.smooth[i] + 90) / 90));
      const y = height - norm * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(245, 248, 255, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

/** Espectrograma: historia en columnas, intensidad en luminancia. */
export class SpectrogramView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rows = 96;
    this.image = null;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(2, Math.floor(rect.width));
    this.canvas.height = Math.max(2, Math.floor(rect.height));
    this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
  }

  push(spectrum) {
    const ctx = this.ctx;
    if (!ctx || !this.image || !spectrum) return;
    const { width, height } = this.canvas;
    ctx.drawImage(this.canvas, -1, 0);
    const image = this.image;
    const bins = spectrum.length;
    for (let y = 0; y < height; y += 1) {
      const t = 1 - y / height;
      const bin = Math.min(bins - 1, Math.floor(Math.pow(t, 1.9) * bins));
      const db = spectrum[bin];
      const norm = Math.max(0, Math.min(1, (db + 92) / 88));
      const index = (y * width + (width - 1)) * 4;
      image.data[index] = 20 + norm * 225;
      image.data[index + 1] = 26 + norm * 222;
      image.data[index + 2] = 36 + norm * 219;
      image.data[index + 3] = 255;
    }
    // solo la última columna: el resto se desplaza con drawImage
    const column = ctx.createImageData(1, height);
    for (let y = 0; y < height; y += 1) {
      const src = (y * width + (width - 1)) * 4;
      column.data[y * 4] = image.data[src];
      column.data[y * 4 + 1] = image.data[src + 1];
      column.data[y * 4 + 2] = image.data[src + 2];
      column.data[y * 4 + 3] = 255;
    }
    ctx.putImageData(column, width - 1, 0);
  }
}

/** Forma de onda con relleno simétrico. */
export function drawWaveform(canvas, samples) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !samples) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(245, 248, 255, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const step = Math.max(1, Math.floor(samples.length / width));
  for (let i = 0, x = 0; i < samples.length; i += step, x += 1) {
    const y = height / 2 - samples[i] * (height / 2) * 0.92;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

let toastTimer = null;
export function toast(message, kind = 'info') {
  let host = document.querySelector('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  host.textContent = message;
  host.dataset.kind = kind;
  host.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => host.classList.remove('is-visible'), 4200);
}

/** Diálogo modal accesible: foco atrapado, Escape cierra, devuelve el foco. */
export function openDialog({ title, body, actions = [] }) {
  const previous = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'nc-dialog-backdrop';
  const dialog = document.createElement('div');
  dialog.className = 'nc-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'dialog-title');

  const heading = document.createElement('h2');
  heading.id = 'dialog-title';
  heading.textContent = title;
  const content = document.createElement('div');
  content.className = 'nc-dialog-body';
  content.innerHTML = body;

  const footer = document.createElement('div');
  footer.className = 'nc-dialog-actions';
  const close = () => {
    backdrop.remove();
    previous?.focus?.();
  };
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = action.primary ? 'btn btn-primary' : 'btn';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      action.onClick?.();
      if (action.close !== false) close();
    });
    footer.append(button);
  }
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'btn btn-ghost';
  dismiss.textContent = 'Cerrar';
  dismiss.addEventListener('click', close);
  footer.append(dismiss);

  dialog.append(heading, content, footer);
  backdrop.append(dialog);
  document.body.append(backdrop);
  dialog.querySelector('button')?.focus();

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      document.removeEventListener('keydown', onKey);
    }
    if (event.key === 'Tab') {
      const focusable = [...dialog.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])')]
        .filter((node) => !node.disabled && node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  document.addEventListener('keydown', onKey);
  return { close, element: dialog };
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function formatDb(value) {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(1)} dB`;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Estado del motor en la barra inferior: sin promesas, solo lo medido. */
export function mountStatusBar(engine, translator) {
  const host = document.querySelector('[data-shell="status"]');
  if (!host) return;
  host.innerHTML = `
    <span class="status-item"><span class="status-dot" aria-hidden="true"></span><span data-status="profile">${translator.t('perf.balanced')}</span></span>
    <span class="status-item" data-status="fps">— fps</span>
    <span class="status-item" data-status="resolution">—</span>
    <span class="status-item status-spacer"></span>
    <span class="status-item" data-status="preset">—</span>`;
  const fps = host.querySelector('[data-status="fps"]');
  const profile = host.querySelector('[data-status="profile"]');
  const resolution = host.querySelector('[data-status="resolution"]');
  const preset = host.querySelector('[data-status="preset"]');
  const updateStatus = () => {
    const stats = engine.stats();
    fps.textContent = `${stats.fps} fps`;
    resolution.textContent = `${stats.resolution[0]}×${stats.resolution[1]}`;
    preset.textContent = stats.preset.replace(/-/g, ' ').toUpperCase();
    profile.textContent = translator.t(`perf.${stats.profile}`);
  };
  updateStatus();
  engine.on('profile', updateStatus);
  engine.on('stats', updateStatus);
}
