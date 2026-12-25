/**
 * GLHost: one WebGL2 context shared by the GPU scenes.
 *
 * Browsers cap live WebGL contexts, so scenes do not each create one. A scene
 * asks for the host, compiles its programs on it, renders into the host's
 * canvas and blits that into the 2D scene canvas it was given:
 *
 *   warm()  { this.gl ||= new GLKit(); this.prog ||= this.gl.program(FRAG); }
 *   draw({ ctx, audio, w, h, dt, t }) {
 *     this.warm();
 *     const k = this.gl;
 *     if (!k.ready(this.prog)) return;           // still compiling: skip
 *     k.begin(w, h, 1.6e6);                      // cap the pixel count
 *     k.audio(audio, dt);                        // refresh the audio texture
 *     k.pass(this.prog, { uTime: t }, null);     // null = the canvas
 *     k.blit(ctx, w, h);
 *   }
 *
 * Every program gets, when it declares them:
 *   uniform vec2 uRes;          size of the render target in pixels
 *   uniform sampler2D uAudio;   128 x 2, R channel 0..1, linear filtering:
 *                               y=0.25 smoothed log-frequency spectrum with
 *                               the highs lifted, y=0.75 waveform (0.5 = 0)
 * Fragment shaders get `in vec2 vUv` (0..1, y up) and write `out vec4 o`.
 */
const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

let shared = null;

// What the Stage's quality governor currently allows. `scale` (<= 1) is
// already in the scene size handed to begin(), and is applied to its pixel cap
// as well. `boost` (>= 1) multiplies the pixels a scene draws beyond that cap:
// up to the display's own resolution, then past it (supersampling).
// `detail` is for work that is not resolution: 0 reduced, 1 standard, 2 high,
// 3 ultra. Scenes read kit.detail each frame.
const quality = { scale: 1, boost: 1, detail: 1, full: false, W: 0, H: 0 };
const SUPERSAMPLE = 2.25;  // most pixels drawn per display pixel (1.5 x 1.5)
const MOST_PIXELS = 3840 * 2160;
export function setQuality(q) { Object.assign(quality, q, { full: true, W: 0, H: 0 }); }
/** What the last frame did: size drawn, and whether more is still possible. */
export function qualityUsed() { return quality; }

function host() {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: true, stencil: false, powerPreference: 'high-performance',
  });
  if (!gl) return (shared = { gl: null, canvas });
  // a driver reset takes every program and texture with it: start over
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => window.location.reload());
  const floatRT = !!gl.getExtension('EXT_color_buffer_float');
  const halfRT = floatRT || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const audioTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, audioTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 2, 0, gl.RED, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  shared = { gl, canvas, floatRT, halfRT, par, audioTex, vao: gl.createVertexArray(),
    spec: new Float32Array(128), bytes: new Uint8Array(256) };
  return shared;
}

export class GLKit {
  constructor() {
    this.h = host();
    this.gl = this.h.gl;
    this.canvas = this.h.canvas;
    this.ok = !!this.gl;
    this.floatRT = this.h.floatRT; // can render to RGBA32F
    this.halfRT = this.h.halfRT;   // can render to RGBA16F
    this.spec = this.h.spec;       // the smoothed 128-band spectrum, 0..1
  }

  /**
   * Start compiling a program. With only `frag` it is a full-screen pass;
   * pass `vert` for geometry. opts.varyings: names captured by transform
   * feedback (interleaved). Compilation is asynchronous: poll ready().
   */
  program(frag, vert = VERT, opts = {}) {
    const gl = this.gl;
    if (!gl) return { state: 'failed' };
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src.trim());
      gl.compileShader(s);
      return s;
    };
    const vs = mk(gl.VERTEX_SHADER, vert);
    const fs = mk(gl.FRAGMENT_SHADER, frag);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    if (opts.varyings) gl.transformFeedbackVaryings(prog, opts.varyings, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(prog);
    return { state: 'pending', prog, vs, fs, u: {} };
  }

  /** True once every given program is linked. Never blocks while compiling.
   *  Throws if one cannot be built, which takes the scene out of the show. */
  ready(...ps) {
    const gl = this.gl;
    if (gl?.isContextLost()) return false;
    let all = true;
    for (const p of ps) {
      if (p.state === 'ok') continue;
      if (p.state === 'failed') throw new Error('shader unavailable');
      if (this.h.par && !gl.getProgramParameter(p.prog, this.h.par.COMPLETION_STATUS_KHR)) { all = false; continue; }
      if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
        console.error('GLKit:', gl.getShaderInfoLog(p.vs), gl.getShaderInfoLog(p.fs), gl.getProgramInfoLog(p.prog));
        p.state = 'failed';
        throw new Error('shader failed to build');
      }
      const n = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p.prog, i);
        p.u[a.name.replace(/\[0\]$/, '')] = { loc: gl.getUniformLocation(p.prog, a.name), type: a.type, size: a.size };
      }
      p.state = 'ok';
    }
    return all;
  }

  /** 0..3: how much optional work a scene should do (see `quality`). */
  get detail() { return quality.detail; }

  /** Size the canvas for a w x h scene. maxPixels is the scene's standard
   *  budget; the governor scales it to what this computer can hold. */
  begin(w, h, maxPixels = 2.1e6) {
    const { scale, boost, detail } = quality;
    const most = Math.max(w * h, Math.min(w * h * SUPERSAMPLE, MOST_PIXELS));
    const want = Math.min(w * h, maxPixels * scale * scale) * boost;
    const k = Math.sqrt(Math.min(want, most) / (w * h));
    const W = Math.max(2, Math.round(w * k));
    const H = Math.max(2, Math.round(h * k));
    quality.full = want >= most && detail >= 3;
    quality.W = W;
    quality.H = H;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.W = W;
    this.H = H;
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.bindVertexArray(this.h.vao);
  }

  /** Refresh the shared audio texture and `spec`. Call once per frame. */
  audio(audio, dt) {
    const { spec, bytes } = this.h;
    const usable = Math.floor(audio.freq.length * 0.62);
    for (let i = 0; i < 128; i++) {
      const a = Math.floor(Math.pow(i / 128, 1.8) * usable);
      const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / 128, 1.8) * usable));
      let s = 0;
      for (let j = a; j < b; j++) s += audio.freq[j];
      const v = Math.min(1, (s / (b - a) / 255) * (1 + (i / 128) * 1.3));
      spec[i] += (v - spec[i]) * Math.min(1, (v > spec[i] ? 26 : 8) * dt);
      bytes[i] = spec[i] * 255;
      bytes[128 + i] = audio.wave[Math.floor((i / 128) * audio.wave.length)];
    }
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.h.audioTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 2, gl.RED, gl.UNSIGNED_BYTE, bytes);
  }

  /** A texture + framebuffer. format: 'rgba8' | 'rgba16f' | 'rgba32f'. */
  target(W, H, { format = 'rgba16f', filter = 'linear', wrap = 'clamp', depth = false, data = null } = {}) {
    const gl = this.gl;
    if (format === 'rgba32f' && !this.floatRT) format = 'rgba16f';
    if (format === 'rgba16f' && !this.halfRT) format = 'rgba8';
    const [I, T] = { rgba8: [gl.RGBA8, gl.UNSIGNED_BYTE], rgba16f: [gl.RGBA16F, gl.HALF_FLOAT], rgba32f: [gl.RGBA32F, gl.FLOAT] }[format];
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const f = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
    const r = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, r);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, r);
    gl.texImage2D(gl.TEXTURE_2D, 0, I, W, H, 0, gl.RGBA, T, data);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    gl.clearColor(0, 0, 0, 0);
    if (!data) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, rb, W, H, format };
  }

  /** Free a target. */
  free(t) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fbo);
    if (t.rb) this.gl.deleteRenderbuffer(t.rb);
  }

  /** Bind a target (null = canvas), a program and its uniforms. Uniform
   *  values: number, array / typed array, or a target for a sampler. */
  use(p, uniforms = {}, target = null) {
    const gl = this.gl;
    const W = target ? target.W : this.W;
    const H = target ? target.H : this.H;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p.prog);
    let unit = 0;
    const all = { uRes: [W, H], uAudio: { tex: this.h.audioTex }, ...uniforms };
    for (const name in all) {
      const u = p.u[name];
      if (!u) continue;
      const v = all[name];
      switch (u.type) {
        case gl.FLOAT: v.length === undefined ? gl.uniform1f(u.loc, v) : gl.uniform1fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
        default: // samplers
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, v.tex || v);
          gl.uniform1i(u.loc, unit++);
      }
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** A full-screen pass. */
  pass(p, uniforms, target = null) {
    this.use(p, uniforms, target);
    this.gl.bindVertexArray(this.h.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  /** Copy the host canvas onto the 2D scene canvas. */
  blit(ctx, w, h) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.canvas, 0, 0, w, h);
  }
}
