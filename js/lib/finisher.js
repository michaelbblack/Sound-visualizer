/**
 * Finisher: the shared output stage every visualization passes through.
 *
 * Visualizations draw into an offscreen 2D "scene" canvas; the Finisher
 * (WebGL2, owning the visible canvas) presents it with the things a large
 * display makes obvious when they are missing:
 *
 *   - BLOOM: a bright-pass feeds a dual-filter mip chain (downsample to
 *     1/64, then tent-upsample back, accumulating every scale), so neon
 *     strokes get a wide, physically plausible glow instead of the hard
 *     edge a 2D canvas gives them. Summed in approximately linear light.
 *   - DITHER: triangular noise at the 8-bit quantization step. Dark
 *     gradients band badly on TVs and projectors; this removes it.
 *   - RESAMPLING: the scene may be rendered below display resolution (the
 *     quality governor in stage.js lowers it when frames run long); it is
 *     resampled here, so the canvas itself is always native.
 *   - optional vignette and highlight shoulder.
 *
 * Bloom strength, threshold and vignette come from each visualization's
 * `fx` object, so a photo-like scene (memes) and a neon scene (rings) can
 * ask for very different treatment.
 */

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// Bright-pass + first 2x downsample. Works in gamma-2 "linear" light.
const PREFILTER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;      // 1 / source size
uniform float uThreshold; // linear-light knee start
uniform float uKnee;
vec3 lin(vec3 c) { return c * c; }
void main() {
  vec3 c = lin(texture(uTex, vUv + uTexel * vec2(-0.5, -0.5)).rgb)
         + lin(texture(uTex, vUv + uTexel * vec2( 0.5, -0.5)).rgb)
         + lin(texture(uTex, vUv + uTexel * vec2(-0.5,  0.5)).rgb)
         + lin(texture(uTex, vUv + uTexel * vec2( 0.5,  0.5)).rgb);
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  // soft knee: quadratic ramp below the threshold, linear above it
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-5);
  float w = max(soft, br - uThreshold) / max(br, 1e-5);
  o = vec4(c * w, 1.0);
}`;

// Dual-filter downsample (Bjorge 2015): centre + 4 diagonals.
const DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 4.0;
  c += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  o = vec4(c * 0.125, 1.0);
}`;

// Dual-filter upsample: 8-tap tent, blended additively onto the level above.
const UP = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uGain;
void main() {
  vec3 c = texture(uTex, vUv + uTexel * vec2(-2.0,  0.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 2.0,  0.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 0.0, -2.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 0.0,  2.0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb * 2.0;
  c += texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb * 2.0;
  c += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 2.0;
  c += texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb * 2.0;
  o = vec4(c * (uGain / 12.0), 1.0);
}`;

const COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uSceneTexel;
uniform float uBloomAmt;
uniform float uVignette;
uniform float uGrain;
uniform float uSharpen;
uniform float uTime;
uniform vec2 uAspect;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 s = texture(uScene, vUv).rgb;
  if (uSharpen > 0.0) {
    // unsharp mask against the 4-neighbour mean: restores edge contrast
    // lost when the scene is resampled up to the display
    vec3 n = texture(uScene, vUv + vec2(uSceneTexel.x, 0.0)).rgb
           + texture(uScene, vUv - vec2(uSceneTexel.x, 0.0)).rgb
           + texture(uScene, vUv + vec2(0.0, uSceneTexel.y)).rgb
           + texture(uScene, vUv - vec2(0.0, uSceneTexel.y)).rgb;
    s = clamp(s + (s - n * 0.25) * uSharpen, 0.0, 1.0);
  }
  vec3 c = s * s + texture(uBloom, vUv).rgb * uBloomAmt;

  // highlight shoulder: roll off instead of clipping to flat white
  const float a = 0.72;
  vec3 over = max(c - a, 0.0);
  c = min(c, a) + over / (1.0 + over / (1.0 - a));

  vec2 d = (vUv - 0.5) * uAspect;
  c *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(d) * 1.25);

  c = sqrt(max(c, 0.0));

  // triangular-PDF dither at the 8-bit step (+ optional film grain)
  vec2 px = gl_FragCoord.xy;
  float n1 = hash(px + fract(uTime) * 91.7);
  float n2 = hash(px + 37.0 + fract(uTime * 1.31) * 53.3);
  c += (n1 + n2 - 1.0) * (1.0 / 255.0 + uGrain);
  o = vec4(c, 1.0);
}`;

const DEFAULT_FX = { bloom: 0.6, threshold: 0.25, knee: 0.2, vignette: 0.12, grain: 0, sharpen: 0 };

export class Finisher {
  constructor(canvas) {
    this.ok = false;
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;
    this.gl = gl;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // half-float bloom buffers when the GPU can render to them (smooth,
    // unclipped highlights); 8-bit otherwise
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');

    const progs = {};
    for (const [name, src] of [['pre', PREFILTER], ['down', DOWN], ['up', UP], ['comp', COMPOSITE]]) {
      const p = this._link(src);
      if (!p) return;
      progs[name] = p;
    }
    this.p = progs;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.sceneTex = this._tex();
    this.levels = [];
    this.levelKey = '';
    this.ok = true;

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => window.location.reload());
  }

  _link(fragSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('Finisher shader error:', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Finisher link error:', gl.getProgramInfoLog(prog));
      return null;
    }
    const u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  _tex() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** (Re)build the bloom mip chain for a scene of sw x sh. */
  _levels(sw, sh) {
    const key = `${sw}x${sh}`;
    if (key === this.levelKey) return;
    this.levelKey = key;
    const gl = this.gl;
    for (const l of this.levels) {
      gl.deleteTexture(l.tex);
      gl.deleteFramebuffer(l.fbo);
    }
    this.levels = [];
    let w = sw;
    let h = sh;
    for (let i = 0; i < 7; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      const tex = this._tex();
      if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.levels.push({ tex, fbo, w, h });
      if (Math.min(w, h) <= 12) break;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Present `scene` (a 2D canvas) on the visible canvas. */
  render(scene, fx, time) {
    if (!this.ok || this.lost) return;
    const gl = this.gl;
    const f = { ...DEFAULT_FX, ...(fx || {}) };
    const sw = scene.width;
    const sh = scene.height;
    const dw = this.canvas.width;
    const dh = this.canvas.height;

    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);

    const bloomOn = f.bloom > 0.001;
    if (bloomOn) {
      this._levels(sw, sh);
      const L = this.levels;

      // bright-pass into level 0
      let p = this.p.pre;
      gl.useProgram(p.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, L[0].fbo);
      gl.viewport(0, 0, L[0].w, L[0].h);
      gl.uniform1i(p.u.uTex, 0);
      gl.uniform2f(p.u.uTexel, 1 / sw, 1 / sh);
      gl.uniform1f(p.u.uThreshold, f.threshold);
      gl.uniform1f(p.u.uKnee, f.knee);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // down the chain
      p = this.p.down;
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uTex, 0);
      for (let i = 1; i < L.length; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, L[i].fbo);
        gl.viewport(0, 0, L[i].w, L[i].h);
        gl.bindTexture(gl.TEXTURE_2D, L[i - 1].tex);
        gl.uniform2f(p.u.uTexel, 1 / L[i - 1].w, 1 / L[i - 1].h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      // and back up, adding each wider level onto the sharper one
      p = this.p.up;
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uTex, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = L.length - 1; i >= 1; i--) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, L[i - 1].fbo);
        gl.viewport(0, 0, L[i - 1].w, L[i - 1].h);
        gl.bindTexture(gl.TEXTURE_2D, L[i].tex);
        gl.uniform2f(p.u.uTexel, 0.5 / L[i].w, 0.5 / L[i].h);
        gl.uniform1f(p.u.uGain, 1.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }

    const p = this.p.comp;
    gl.useProgram(p.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, dw, dh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(p.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomOn ? this.levels[0].tex : this.sceneTex);
    gl.uniform1i(p.u.uBloom, 1);
    gl.uniform2f(p.u.uSceneTexel, 1 / sw, 1 / sh);
    // the chain sums ~levels copies of the bright-pass; normalise so `bloom`
    // means the same thing at every resolution
    gl.uniform1f(p.u.uBloomAmt, bloomOn ? f.bloom / Math.max(1, this.levels.length * 0.5) : 0);
    gl.uniform1f(p.u.uVignette, f.vignette);
    gl.uniform1f(p.u.uGrain, f.grain);
    // sharpen only when actually upscaling, or when a scene asks for it
    const up = dw / sw;
    gl.uniform1f(p.u.uSharpen, Math.max(f.sharpen, up > 1.05 ? Math.min(0.5, (up - 1) * 0.6) : 0));
    gl.uniform1f(p.u.uTime, time % 1000);
    gl.uniform2f(p.u.uAspect, Math.max(1, dw / dh), Math.max(1, dh / dw));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }
}
