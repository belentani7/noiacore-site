/**
 * NOIACORE LAB · motor cinematográfico.
 *
 * Una escena, cuatro pasadas, una cámara. El motor no sabe nada de la interfaz:
 * recibe parámetros, devuelve píxeles y publica métricas reales (fps medidos,
 * resolución efectiva, perfil activo). La interfaz no sabe nada de WebGL.
 *
 * Rendimiento: el tamaño de render se ajusta a la mediana de los últimos 45
 * cuadros. Si el equipo no llega, baja resolución y luego toca el perfil; nunca
 * promete 60 fps que no puede dar.
 */

import { acquire, program, releaseProgram, setUniform, fullscreenTriangle, target, bindTexture } from './gl.js';
import { VERT, SCENE_FRAG, BRIGHT_FRAG, BLUR_FRAG, COMPOSITE_FRAG } from './shaders.js';

const PROFILES = {
  eco: { scale: 0.55, maxScale: 0.7, bloom: 0.35, grain: 0.02, stars: 0.55 },
  balanced: { scale: 0.8, maxScale: 1.0, bloom: 0.55, grain: 0.025, stars: 1.0 },
  cinema: { scale: 1.0, maxScale: 1.6, bloom: 0.75, grain: 0.03, stars: 1.25 },
};

const PRESETS = ['black-water', 'gravity', 'stellar-core', 'silver-frequencies', 'event-horizon', 'triumph-of-light'];
const PRESET_INDEX = Object.fromEntries(PRESETS.map((name, i) => [name, i]));

/** Altura fija del núcleo: la cámara se mueve, la luz no. */
const CORE_Y = 11.0;

const DEFAULTS = {
  core: 1.0,
  fog: 1.0,
  rings: 1.0,
  gravity: 0.35,
  water: 1.0,
  bloom: 0.85,
  exposure: 1.18,
  fov: 42,
  letterbox: 0,
  accent: [0.52, 0.62, 0.78],    // gravitational blue
  platinum: [0.78, 0.81, 0.85],  // platinum
};

export class CinematicEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    this.gl = null;
    this.programs = {};
    this.triangle = null;
    this.sceneTarget = null;
    this.brightTarget = null;
    this.blurA = null;
    this.blurB = null;
    this.running = false;
    this.startTime = 0;
    this.frame = 0;
    this.progress = 0;
    this.introDuration = options.introDuration ?? 26;
    this.introSkipped = false;
    this.params = { ...DEFAULTS, ...(options.params || {}) };
    this.preset = options.preset || 'black-water';
    this.profile = 'balanced';
    this.profileOverrides = PROFILES.balanced;
    this.features = { energy: 0.15, low: 0.1, mid: 0.1, high: 0.05, beat: 0 };
    this.samples = [];
    this.fps = 0;
    this.scale = this.profileOverrides.scale;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.lost = false;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.listeners = new Set();
  }

  // ------------------------------------------------------------------ ciclo
  async init() {
    const gl = acquire(this.canvas);
    if (!gl) throw new Error('WebGL2 no disponible');
    this.gl = gl;
    this.triangle = fullscreenTriangle(gl);
    this.programs.scene = program(gl, VERT, SCENE_FRAG, 'escena');
    this.programs.bright = program(gl, VERT, BRIGHT_FRAG, 'brillo');
    this.programs.blur = program(gl, VERT, BLUR_FRAG, 'desenfoque');
    this.programs.composite = program(gl, VERT, COMPOSITE_FRAG, 'composicion');
    this.allocate();
    this.bindContextEvents();
    this.resize();
    return this;
  }

  allocate() {
    const width = Math.max(2, Math.floor(this.canvas.width * 0.5));
    const height = Math.max(2, Math.floor(this.canvas.height * 0.5));
    this.sceneTarget = target(this.gl, width, height);
    this.brightTarget = target(this.gl, Math.max(2, width >> 1), Math.max(2, height >> 1));
    this.blurA = target(this.gl, Math.max(2, width >> 1), Math.max(2, height >> 1));
    this.blurB = target(this.gl, Math.max(2, width >> 1), Math.max(2, height >> 1));
  }

  bindContextEvents() {
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
      this.running = false;
      this.emit('contextlost');
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.allocate();
      this.resize();
      this.emit('contextrestored');
      if (!this.reduceMotion) this.start();
    });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(2, Math.floor(rect.width * this.dpr * this.scale));
    const height = Math.max(2, Math.floor(rect.height * this.dpr * this.scale));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.sceneTarget) {
      this.sceneTarget.resize(width, height);
      const bw = Math.max(2, width >> 1);
      const bh = Math.max(2, height >> 1);
      this.brightTarget.resize(bw, bh);
      this.blurA.resize(bw, bh);
      this.blurB.resize(bw, bh);
    }
  }

  setProfile(name) {
    if (!PROFILES[name]) return false;
    this.profile = name;
    this.profileOverrides = PROFILES[name];
    this.scale = this.profileOverrides.scale;
    this.resize();
    this.emit('profile');
    return true;
  }

  setPreset(name) {
    if (!(name in PRESET_INDEX)) return false;
    this.preset = name;
    this.emit('preset');
    return true;
  }

  setParams(patch) {
    this.params = { ...this.params, ...patch };
    this.emit('params');
  }

  setFeatures(features) {
    this.features = { ...this.features, ...features };
  }

  skipIntro() {
    this.introSkipped = true;
    this.progress = 1;
    this.emit('introend');
  }

  /** Cámara: aproximación lenta sobre el agua y después una órbita mínima. */
  camera(time) {
    const p = this.reduceMotion ? 1 : this.progress;
    const ease = p * p * (3 - 2 * p);
    const breathe = this.reduceMotion ? 0 : 1;

    // En pantallas verticales el campo horizontal se estrecha y el núcleo se
    // comería el titular: la cámara retrocede en proporción al recorte.
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const framing = aspect >= 1.35 ? 1 : 1 + (1.35 - aspect) * 0.62;

    // del plano lejano al plano del núcleo: una sola toma, sin cortes
    const distance = (44 - 27 * ease) * framing;
    const height = 6.2 + 2.4 * ease + Math.sin(time * 0.23) * 0.20 * breathe;
    const drift = Math.sin(time * 0.11) * 1.4 * breathe * (1 - ease * 0.5);
    const orbit = 0.30 * Math.sin(time * 0.05) * breathe * ease;

    const pos = [
      Math.sin(orbit) * distance + drift,
      height,
      Math.cos(orbit) * distance + 4 * (1 - ease),
    ];
    const target = [0, CORE_Y - 2.2 - 1.4 * ease + Math.sin(time * 0.4) * 0.05 * breathe, 0];
    return { pos, target };
  }

  render(now) {
    if (!this.gl || this.lost) return;
    const gl = this.gl;
    const time = this.reduceMotion ? 0.001 : (now - this.startTime) / 1000;
    if (!this.introSkipped && !this.reduceMotion) {
      this.progress = Math.min(1, time / this.introDuration);
      if (this.progress >= 1) this.emit('introend');
    }

    const { pos, target: look } = this.camera(time);
    const presetIndex = PRESET_INDEX[this.preset] ?? 0;

    // ---- pasada 1: escena
    this.sceneTarget.bind();
    gl.useProgram(this.programs.scene.handle);
    const scene = this.programs.scene;
    setUniform(gl, scene, 'uRes', [this.sceneTarget.width, this.sceneTarget.height]);
    setUniform(gl, scene, 'uTime', time);
    setUniform(gl, scene, 'uCamPos', pos);
    setUniform(gl, scene, 'uCamTarget', look);
    setUniform(gl, scene, 'uFov', this.params.fov);
    setUniform(gl, scene, 'uAccent', this.params.accent);
    setUniform(gl, scene, 'uPlatinum', this.params.platinum);
    setUniform(gl, scene, 'uCoreY', CORE_Y);
    setUniform(gl, scene, 'uCoreR', 2.0 + 0.3 * this.features.energy);
    setUniform(gl, scene, 'uCoreGain', this.params.core * (0.55 + this.features.energy * 0.9));
    setUniform(gl, scene, 'uEnergy', this.features.energy);
    setUniform(gl, scene, 'uLow', this.features.low);
    setUniform(gl, scene, 'uHigh', this.features.high);
    setUniform(gl, scene, 'uBeat', this.features.beat);
    setUniform(gl, scene, 'uFog', this.params.fog);
    setUniform(gl, scene, 'uRingGain', this.params.rings);
    setUniform(gl, scene, 'uGravity', this.params.gravity);
    setUniform(gl, scene, 'uWaterGain', this.params.water);
    setUniform(gl, scene, 'uStars', this.profileOverrides.stars);
    setUniform(gl, scene, 'uPreset', presetIndex);
    this.triangle.draw();

    // ---- pasada 2: umbral de brillo
    this.brightTarget.bind();
    gl.useProgram(this.programs.bright.handle);
    bindTexture(gl, this.sceneTarget.texture, 0, this.programs.bright.uniforms.get('uScene'));
    setUniform(gl, this.programs.bright, 'uThreshold', 0.22);
    this.triangle.draw();

    // ---- pasada 3: desenfoque separable
    const bw = this.blurA.width;
    const bh = this.blurA.height;
    this.blurA.bind();
    gl.useProgram(this.programs.blur.handle);
    bindTexture(gl, this.brightTarget.texture, 0, this.programs.blur.uniforms.get('uSource'));
    setUniform(gl, this.programs.blur, 'uDirection', [1.35 / bw, 0]);
    this.triangle.draw();

    this.blurB.bind();
    bindTexture(gl, this.blurA.texture, 0, this.programs.blur.uniforms.get('uSource'));
    setUniform(gl, this.programs.blur, 'uDirection', [0, 1.35 / bh]);
    this.triangle.draw();

    // ---- pasada 4: composición a pantalla
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.programs.composite.handle);
    bindTexture(gl, this.sceneTarget.texture, 0, this.programs.composite.uniforms.get('uScene'));
    bindTexture(gl, this.blurB.texture, 1, this.programs.composite.uniforms.get('uBloom'));
    setUniform(gl, this.programs.composite, 'uBloomGain', this.params.bloom * this.profileOverrides.bloom / 0.62);
    setUniform(gl, this.programs.composite, 'uExposure', this.params.exposure);
    setUniform(gl, this.programs.composite, 'uGrain', this.profileOverrides.grain);
    setUniform(gl, this.programs.composite, 'uTime', time);
    setUniform(gl, this.programs.composite, 'uAspect', this.canvas.width / Math.max(1, this.canvas.height));
    setUniform(gl, this.programs.composite, 'uLetterbox', this.params.letterbox);
    this.triangle.draw();

    this.frame += 1;
    this.measure(now);
  }

  /** Mediana móvil de 45 cuadros: una caída puntual no cambia la resolución. */
  measure(now) {
    if (this.frame % 15 !== 0) return;
    const delta = now - (this.lastMeasure || now);
    this.lastMeasure = now;
    if (delta <= 0) return;
    const fps = (1000 * 15) / delta;
    this.samples.push(fps);
    if (this.samples.length > 12) this.samples.shift();
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.fps = Math.round(sorted[Math.floor(sorted.length / 2)] || 0);

    if (this.samples.length >= 4) {
      if (this.fps < 34 && this.scale > 0.42) {
        this.scale = Math.max(0.42, this.scale - 0.08);
        this.resize();
        this.emit('quality');
      } else if (this.fps > 57 && this.scale < this.profileOverrides.maxScale) {
        this.scale = Math.min(this.profileOverrides.maxScale, this.scale + 0.05);
        this.resize();
        this.emit('quality');
      }
    }
    this.emit('stats');
  }

  start() {
    if (this.running || this.lost) return;
    this.running = true;
    this.startTime = performance.now() - this.progress * this.introDuration * 1000;
    const loop = (now) => {
      if (!this.running) return;
      this.render(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  stats() {
    return {
      fps: this.fps,
      profile: this.profile,
      scale: Number(this.scale.toFixed(2)),
      resolution: [this.canvas.width, this.canvas.height],
      dpr: this.dpr,
      progress: Number(this.progress.toFixed(3)),
      preset: this.preset,
    };
  }

  /** Captura el fotograma actual. El canvas se creó con preserveDrawingBuffer. */
  capture(type = 'image/png', quality = 0.92) {
    const source = document.createElement('canvas');
    source.width = this.canvas.width;
    source.height = this.canvas.height;
    const ctx = source.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(this.canvas, 0, 0);
    return source.toDataURL(type, quality);
  }

  on(event, handler) {
    this.listeners.add({ event, handler });
    return () => this.listeners.delete({ event, handler });
  }

  emit(event) {
    for (const listener of this.listeners) {
      if (listener.event === event) {
        try {
          listener.handler(this);
        } catch (error) {
          console.warn('listener', event, error);
        }
      }
    }
  }

  dispose() {
    this.stop();
    const gl = this.gl;
    if (!gl) return;
    for (const prog of Object.values(this.programs)) releaseProgram(gl, prog);
    for (const t of [this.sceneTarget, this.brightTarget, this.blurA, this.blurB]) t?.release();
    this.triangle?.release();
    this.gl = null;
  }
}

export { PROFILES, PRESETS, PRESET_INDEX, DEFAULTS };
