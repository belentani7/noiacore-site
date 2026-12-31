/**
 * NOIACORE LAB · GLSL ES 3.00.
 *
 * Una sola escena analítica: no hay mallas ni texturas de imagen. El agua, el
 * núcleo, las órbitas y el haz se resuelven por intersección de rayo, lo que
 * permite una imagen cinematográfica con cero geometría que cargar y con coste
 * predecible en GPUs integradas.
 *
 * Pasadas: escena → umbral de brillo → desenfoque H → desenfoque V → composición.
 */

export const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

/** Escena: agua negra, núcleo óptico, órbitas, haz vertical, niebla y estrellas. */
export const SCENE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uRes;
uniform float uTime;
uniform vec3  uCamPos;
uniform vec3  uCamTarget;
uniform float uFov;
uniform vec3  uAccent;
uniform vec3  uPlatinum;
uniform float uCoreY;
uniform float uCoreR;
uniform float uCoreGain;
uniform float uEnergy;
uniform float uLow;
uniform float uHigh;
uniform float uBeat;
uniform float uFog;
uniform float uRingGain;
uniform float uGravity;
uniform float uWaterGain;
uniform float uStars;
uniform float uPreset;

const float PI = 3.14159265359;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

/** Altura del agua: cuatro senos con números de onda primos entre sí. */
float wave(vec2 p, float t, float gain) {
  float h = 0.0;
  h += sin(p.x * 0.42 + t * 0.55) * 0.075;
  h += sin(p.y * 0.61 - t * 0.41) * 0.055;
  h += sin((p.x + p.y) * 0.29 + t * 0.27) * 0.042;
  h += sin((p.x - p.y) * 0.77 - t * 0.63) * 0.022;
  h *= gain;
  h += (noise(p * 0.9 + t * 0.12) - 0.5) * 0.02 * gain;
  return h;
}

vec3 waterNormal(vec2 p, float t, float gain, float eps) {
  float hx = wave(p + vec2(eps, 0.0), t, gain) - wave(p - vec2(eps, 0.0), t, gain);
  float hz = wave(p + vec2(0.0, eps), t, gain) - wave(p - vec2(0.0, eps), t, gain);
  return normalize(vec3(-hx / (2.0 * eps), 1.0, -hz / (2.0 * eps)));
}

/** Distancia mínima entre un rayo y una recta vertical: el haz de luz. */
float rayToVertical(vec3 ro, vec3 rd, vec2 xz, float maxT) {
  vec2 o = ro.xz - xz;
  vec2 d = rd.xz;
  float dd = max(dot(d, d), 1e-5);
  float t = clamp(-dot(o, d) / dd, 0.0, maxT);
  return length(o + d * t);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0;
  float aspect = uRes.x / uRes.y;

  // base de cámara correcta: derecha = forward × arriba_mundo
  vec3 ro = uCamPos;
  vec3 forward = normalize(uCamTarget - ro);
  vec3 right = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, forward);
  float tanHalf = tan(radians(uFov) * 0.5);
  vec3 rd = normalize(forward + uv.x * tanHalf * aspect * right + uv.y * tanHalf * up);

  vec3 coreCenter = vec3(0.0, uCoreY, uCamTarget.z);
  vec3 accent = uAccent;
  vec3 platinum = uPlatinum;

  // cielo: degradado profundo con banda de horizonte
  float horizon = smoothstep(-0.05, 0.65, uv.y);
  vec3 color = mix(vec3(0.020, 0.030, 0.048), vec3(0.004, 0.008, 0.016), horizon);

  // estrellas discretas, apagadas por la niebla baja
  vec2 starUv = uv * 170.0;
  float star = smoothstep(0.9955, 1.0, hash21(floor(starUv)));
  float twinkle = 0.55 + 0.45 * sin(uTime * 0.7 + hash21(floor(starUv)) * 40.0);
  color += vec3(star) * twinkle * uStars * 0.85 * vec3(0.72, 0.78, 0.90);

  // ---- agua negra
  float waterMask = 0.0;
  float waterT = 1e6;
  if (rd.y < -0.0015) {
    float t = (0.0 - ro.y) / rd.y;
    if (t > 0.0 && t < 900.0) {
      waterT = t;
      vec3 hit = ro + rd * t;
      vec3 n = waterNormal(hit.xz, uTime, uWaterGain, 0.32);
      vec3 view = -rd;
      vec3 refl = reflect(rd, n);
      float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 5.0);

      // el haz vertical se refleja en la superficie: es lo que hace legible el agua
      float beam = exp(-rayToVertical(hit, refl, coreCenter.xz, 400.0) * 1.05);
      float coreGlow = exp(-length(hit.xz - coreCenter.xz) * 0.16) * (0.5 + 0.5 * uCoreGain);

      vec3 sky = mix(vec3(0.015, 0.022, 0.036), accent * 0.10, fres);
      vec3 reflected = platinum * (beam * 0.55 + coreGlow * 0.45) * (0.55 + 0.7 * uEnergy);
      color = sky + reflected * (0.22 + fres);
      // especular del haz sobre el agua: la columna de luz se ve en la superficie
      color += platinum * pow(clamp(beam, 0.0, 1.0), 3.0) * (0.55 + 0.5 * fres);
      color += accent * pow(max(0.0, 1.0 - abs(hit.z) * 0.012), 3.0) * 0.06 * uWaterGain;

      // niebla por distancia: el mar se come la luz
      float fog = 1.0 - exp(-t * 0.011 * uFog);
      color = mix(color, vec3(0.006, 0.010, 0.017), clamp(fog, 0.0, 1.0));
      waterMask = 1.0;
    }
  }

  // ---- núcleo óptico
  float radius = max(0.6, uCoreR) * (1.0 + 0.06 * uBeat * uEnergy);
  vec3 oc = ro - coreCenter;
  float b = dot(oc, rd);
  float cc = dot(oc, oc) - radius * radius;
  float disc = b * b - cc;
  if (disc > 0.0) {
    float t0 = -b - sqrt(disc);
    if (t0 > 0.0 && t0 < waterT) {
      vec3 hit = ro + rd * t0;
      vec3 n = normalize(hit - coreCenter);
      float ndv = clamp(dot(n, -rd), 0.0, 1.0);

      // sombreado esférico: una luz principal desde arriba y borde incandescente
      vec3 keyDir = normalize(vec3(0.25, 1.0, 0.35));
      float key = clamp(dot(n, keyDir), 0.0, 1.0);
      float terminator = smoothstep(0.0, 0.55, key);
      float rim = pow(1.0 - ndv, 3.2);

      vec3 body = platinum * (0.10 + 0.42 * terminator) + accent * 0.05;
      vec3 edge = mix(platinum, vec3(1.0, 0.99, 0.97), 0.75) * rim * 1.9;
      vec3 hot = vec3(1.0, 0.995, 0.98) * pow(clamp(key, 0.0, 1.0), 24.0) * 0.9;

      vec3 core = body + edge + hot;
      core *= (0.85 + 1.15 * uEnergy) * (0.6 + 0.6 * uCoreGain);
      color = mix(color, core, 0.96);
    }
  }

  // halo: la razón de que se lea como fuente de luz
  float tClosest = max(dot(coreCenter - ro, rd), 0.0);
  float dCore = length(ro + rd * tClosest - coreCenter);
  float halo = exp(-dCore * (1.9 - uGravity * 0.7)) * uCoreGain;
  color += platinum * halo * (0.26 + 0.5 * uEnergy);
  color += accent * pow(halo, 2.0) * 0.3;

  // ---- órbitas paramétricas: anillos finos en planos horizontales
  float rings = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float planeY = coreCenter.y - 1.4 + fi * (1.5 + uGravity * 0.55);
    if (abs(rd.y) > 1e-4) {
      float t = (planeY - ro.y) / rd.y;
      if (t > 1.0 && t < waterT && t < 260.0) {
        vec3 hit = ro + rd * t;
        float r = 5.0 + fi * 3.2 + uGravity * 1.6;
        float width = 0.055 + fi * 0.012;
        float line = 1.0 - smoothstep(0.0, width, abs(length(hit.xz - coreCenter.xz) - r));
        float occl = 1.0 - clamp(length(hit.xz - coreCenter.xz) / 42.0, 0.0, 1.0);
        float spin = 0.45 + 0.55 * pow(abs(sin(atan(hit.z, hit.x) * 1.5 + uTime * (0.22 + fi * 0.14))), 1.5);
        rings += line * occl * spin;
      }
    }
  }
  color += mix(platinum, accent, 0.4) * clamp(rings, 0.0, 3.0) * uRingGain * (0.5 + 0.8 * uEnergy);

  // ---- haz vertical
  float beamDist = rayToVertical(ro, rd, coreCenter.xz, 600.0);
  float beamGlow = exp(-beamDist * 4.2) * 0.55 + exp(-beamDist * 15.0) * 0.95;
  color += platinum * beamGlow * (0.20 + 0.55 * uCoreGain) * smoothstep(-0.85, 0.55, uv.y);

  // ---- niebla volumétrica económica: dos capas de ruido desplazado
  float fogNoise = noise(uv * 3.0 + vec2(uTime * 0.03, uTime * 0.017)) * 0.6
                 + noise(uv * 7.0 - vec2(uTime * 0.05, 0.0)) * 0.4;
  color += accent * fogNoise * uFog * 0.06 * (1.0 - waterMask * 0.6);

  // ---- presets
  if (uPreset > 0.5 && uPreset < 1.5) {
    color *= 0.86 + 0.42 * exp(-length(uv) * 1.6);
  } else if (uPreset > 1.5 && uPreset < 2.5) {
    color = color * 0.82 + platinum * halo * 0.75;
  } else if (uPreset > 2.5 && uPreset < 3.5) {
    vec2 grid = abs(fract(uv * vec2(22.0, 12.0)) - 0.5);
    float lines = 1.0 - smoothstep(0.0, 0.03, min(grid.x, grid.y));
    color += platinum * lines * 0.07 * (0.4 + uHigh);
  } else if (uPreset > 3.5 && uPreset < 4.5) {
    float r = length(uv);
    color *= smoothstep(0.0, 0.62, r);
    color += accent * exp(-r * 4.0) * 0.45 * (0.5 + uLow);
  } else if (uPreset > 4.5) {
    color *= 0.72 + 0.95 * smoothstep(0.0, 0.7, uEnergy);
    color += platinum * pow(max(0.0, 1.0 - length(uv) * 0.85), 3.0) * 0.3 * uEnergy;
  }

  // viñeta: cierra la composición sin oscurecer el centro
  float vig = smoothstep(1.45, 0.30, length(uv * vec2(0.92, 1.0)));
  color *= mix(0.45, 1.0, vig);

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}`;

export const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene;
uniform float uThreshold;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float keep = smoothstep(uThreshold, uThreshold + 0.22, l);
  fragColor = vec4(c * keep, 1.0);
}`;

/** Desenfoque separable de 9 tomas. Dos pasadas dan un halo limpio. */
export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSource;
uniform vec2 uDirection;
void main() {
  vec3 sum = texture(uSource, vUv).rgb * 0.227027;
  vec2 step1 = uDirection * 1.3846;
  vec2 step2 = uDirection * 3.2308;
  sum += (texture(uSource, vUv + step1).rgb + texture(uSource, vUv - step1).rgb) * 0.316216;
  sum += (texture(uSource, vUv + step2).rgb + texture(uSource, vUv - step2).rgb) * 0.070270;
  fragColor = vec4(sum, 1.0);
}`;

/** Composición final: bloom, tonemap, grano fino y letterbox opcional. */
export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomGain;
uniform float uExposure;
uniform float uGrain;
uniform float uTime;
uniform float uAspect;
uniform float uLetterbox;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 c = scene + bloom * uBloomGain;
  c *= uExposure;
  // tonemap Reinhard suave: no quema los blancos del platino
  c = c / (c + vec3(0.85));
  // grano de película, muy bajo: evita el degradado plano del negro
  float grain = (hash(vUv * uAspect + fract(uTime) * 91.7) - 0.5) * uGrain;
  c += grain;
  if (uLetterbox > 0.5) {
    float bar = smoothstep(0.0, 0.055, vUv.y) * smoothstep(1.0, 0.945, vUv.y);
    c *= bar;
  }
  fragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;
