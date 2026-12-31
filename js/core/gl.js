/**
 * NOIACORE LAB · capa WebGL2 mínima y explícita.
 *
 * No hay framework 3D. Todo lo que hay aquí es lo que el motor usa: compilar
 * programas, subir uniformes, crear framebuffers con textura y liberar. Cada
 * función que reserva memoria GPU tiene su pareja de liberación, porque una
 * fuga de contexto mata la pestaña en móvil.
 */

export class GLError extends Error {}

/** Devuelve el contexto WebGL2 con la configuración que el motor necesita. */
export function acquire(canvas) {
  const attrs = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true, // captura de fotogramas en el estudio
    powerPreference: 'high-performance',
    desynchronized: true,
  };
  const gl = canvas.getContext('webgl2', attrs);
  if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  return gl;
}

function compile(gl, type, source, label) {
  const shader = gl.createShader(type);
  if (!shader) throw new GLError(`no se pudo crear el shader ${label}`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'sin registro';
    gl.deleteShader(shader);
    throw new GLError(`${label}: ${log}`);
  }
  return shader;
}

/** Compila y enlaza un programa; lanza con el log real si algo falla. */
export function program(gl, vertexSource, fragmentSource, label = 'programa') {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource, `${label} · vertex`);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource, `${label} · fragment`);
  const handle = gl.createProgram();
  gl.attachShader(handle, vertex);
  gl.attachShader(handle, fragment);
  gl.linkProgram(handle);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(handle) || 'sin registro';
    gl.deleteProgram(handle);
    throw new GLError(`${label}: ${log}`);
  }
  const uniforms = new Map();
  const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const info = gl.getActiveUniform(handle, i);
    if (!info) continue;
    uniforms.set(info.name.replace(/\[0\]$/, ''), gl.getUniformLocation(handle, info.name));
  }
  return { handle, uniforms, label };
}

/** Borra un programa y sus uniformes cacheados. */
export function releaseProgram(gl, prog) {
  if (prog && prog.handle) gl.deleteProgram(prog.handle);
}

/** Sube un uniforme con el setter que corresponde a su tipo. */
export function setUniform(gl, prog, name, value) {
  const location = prog.uniforms.get(name);
  if (location === undefined || location === null) return false;
  if (typeof value === 'number') {
    gl.uniform1f(location, value);
  } else if (typeof value === 'boolean') {
    gl.uniform1f(location, value ? 1 : 0);
  } else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    if (value.length === 2) gl.uniform2f(location, value[0], value[1]);
    else if (value.length === 3) gl.uniform3f(location, value[0], value[1], value[2]);
    else if (value.length === 4) gl.uniform4f(location, value[0], value[1], value[2], value[3]);
    else if (value.length === 16) gl.uniformMatrix4fv(location, false, value);
  }
  return true;
}

/** Triángulo que cubre la pantalla: la geometría de todas las pasadas. */
export function fullscreenTriangle(gl) {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    vao,
    draw() {
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
    release() {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    },
  };
}

/** Framebuffer con su textura de color. Sin depth: la escena es analítica. */
export function target(gl, width, height) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) throw new GLError('framebuffer incompleto');

  return {
    texture,
    // getters: si se copiaran los valores, uRes quedaría desfasado tras un
    // cambio de tamaño y la escena se proyectaría con la resolución antigua.
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
    },
    resize(nextWidth, nextHeight) {
      if (nextWidth === width && nextHeight === height) return false;
      width = nextWidth;
      height = nextHeight;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    },
    release() {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(texture);
    },
  };
}

/** Une una textura a una unidad concreta. */
export function bindTexture(gl, texture, unit, uniformLocation) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (uniformLocation) gl.uniform1i(uniformLocation, unit);
}
