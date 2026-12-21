// Cinderdeep backdrop: chunky, posterized, domain-warped molten-smoke shader.
// createBackground(canvas, options) -> { start, stop, resize, setMood, setParams, pulse, setQuality, isWebGL }

const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixh = (a, b, t) => mixc(hex(a), hex(b), t);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (t) => t * t * (3 - 2 * t);

// Each mood: 6 ramp colours (dark -> light), ribbon + accent colours, scalars.
const MOODS = {
  title: {
    pal: [hex('#140b1f'), hex('#2a1245'), hex('#4a1f6b'), mixh('#4a1f6b', '#ff7a2f', 0.3), mixh('#4a1f6b', '#e2334d', 0.55), mixh('#4a1f6b', '#ffb23f', 0.5)],
    ribbon: mixh('#1fb5a8', '#140b1f', 0.15), accent: hex('#ff7a2f'),
    speed: 0.9, swirl: 1.0, scale: 1.0, bright: 1.0, ribbonAmt: 1.0, accentAmt: 0.9, contrast: 1.0,
  },
  calm: {
    pal: [hex('#140b1f'), mixh('#140b1f', '#2a1245', 0.6), hex('#2a1245'), mixh('#2a1245', '#4a1f6b', 0.55), hex('#4a1f6b'), mixh('#4a1f6b', '#9a8fa8', 0.18)],
    ribbon: mixh('#1fb5a8', '#140b1f', 0.58), accent: mixh('#ff7a2f', '#140b1f', 0.4),
    speed: 0.55, swirl: 0.8, scale: 1.0, bright: 0.92, ribbonAmt: 0.7, accentAmt: 0.25, contrast: 0.85,
  },
  danger: {
    pal: [hex('#140b1f'), mixh('#140b1f', '#e2334d', 0.16), mixh('#140b1f', '#e2334d', 0.38), mixh('#e2334d', '#140b1f', 0.3), hex('#e2334d'), mixh('#e2334d', '#ff7a2f', 0.55)],
    ribbon: mixh('#ff7a2f', '#140b1f', 0.25), accent: hex('#ffb23f'),
    speed: 1.7, swirl: 1.7, scale: 1.45, bright: 0.95, ribbonAmt: 0.8, accentAmt: 0.5, contrast: 1.0,
  },
  win: {
    pal: [mixh('#4a1f6b', '#140b1f', 0.3), mixh('#4a1f6b', '#e2334d', 0.45), mixh('#e2334d', '#ff7a2f', 0.6), hex('#ff7a2f'), hex('#ffb23f'), hex('#ffd34a')],
    ribbon: hex('#1fb5a8'), accent: hex('#6ff0c8'),
    speed: 1.1, swirl: 0.9, scale: 0.85, bright: 0.88, ribbonAmt: 1.0, accentAmt: 0.7, contrast: 0.62,
  },
  lose: {
    pal: [hex('#140b1f'), mixh('#140b1f', '#9a8fa8', 0.1), mixh('#140b1f', '#9a8fa8', 0.2), mixh('#140b1f', '#9a8fa8', 0.32), mixh('#140b1f', '#9a8fa8', 0.45), mixh('#140b1f', '#9a8fa8', 0.58)],
    ribbon: mixh('#140b1f', '#9a8fa8', 0.27), accent: mixh('#140b1f', '#1fb5a8', 0.3),
    speed: 0.12, swirl: 0.35, scale: 0.8, bright: 0.95, ribbonAmt: 0.3, accentAmt: 0.1, contrast: 0.95,
  },
};

const NUM_KEYS = ['speed', 'swirl', 'scale', 'bright', 'ribbonAmt', 'accentAmt', 'contrast'];
function cloneMood(m) {
  const o = { pal: m.pal.map((c) => c.slice()), ribbon: m.ribbon.slice(), accent: m.accent.slice() };
  for (const k of NUM_KEYS) o[k] = m[k];
  return o;
}
function lerpMood(a, b, t) {
  const o = { pal: a.pal.map((c, i) => mixc(c, b.pal[i], t)), ribbon: mixc(a.ribbon, b.ribbon, t), accent: mixc(a.accent, b.accent, t) };
  for (const k of NUM_KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}

const VERT = `
attribute vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uSwirl;
uniform float uScale;
uniform float uBright;
uniform float uContrast;
uniform float uRibbonAmt;
uniform float uAccentAmt;
uniform float uDanger;
uniform float uEnergy;
uniform vec4 uKick;     // rgb = summed pulse colour*amount, a = total amount
uniform vec2 uRip;      // x = ripple radius (0..1+), y = ripple amount
uniform vec3 uCol[8];   // 0..5 ramp, 6 ribbon, 7 accent

float hash(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++){
    v += a * vnoise(p);
    p = m * p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  float r = length(p);

  // pulse zoom ripple
  float ring = exp(-pow((r - uRip.x * 0.9) * 5.0, 2.0)) * uRip.y;
  p *= 1.0 - (uKick.a * 0.05 + ring * 0.07);

  // swirl: rotation strongest near the centre, drifting over time
  float rr = length(p);
  float ang = uSwirl * (1.6 / (0.45 + rr * 2.2)) + uTime * 0.07 * uSwirl;
  float cs = cos(ang), sn = sin(ang);
  p = mat2(cs, -sn, sn, cs) * p;

  vec2 q = p * 1.75 * uScale;
  float t = uTime;
  float wob = 1.0 + uEnergy * 0.22;
  vec2 w1 = vec2(fbm(q + vec2(0.0, t * 0.30)), fbm(q + vec2(5.2, 1.3 - t * 0.26)));
  vec2 w2 = vec2(fbm(q * 1.1 + 3.6 * wob * w1 + vec2(1.7 + t * 0.18, 9.2)),
                 fbm(q * 1.1 + 3.6 * wob * w1 + vec2(8.3, 2.8 - t * 0.22)));
  float v = fbm(q * 0.9 + 3.2 * w2 + t * 0.05);

  // ribbons: thin bands following a warped field
  float rf = fbm(q * 0.7 + 2.6 * w2 + vec2(t * 0.1, 3.0));
  float rib = 1.0 - smoothstep(0.0, 0.055, abs(rf - 0.5));
  float acc = smoothstep(0.80, 0.88, fbm(q * 1.3 + 4.0 * w1 + vec2(7.0, t * 0.12)));

  // value shaping: compress toward the middle, breathe with energy
  v = 0.5 + (v - 0.5) * uContrast * 1.35;
  v += uEnergy * 0.05 + ring * 0.12 + uKick.a * 0.04;
  v = clamp(v, 0.0, 0.999);

  // posterize with a light ordered dither between bands
  float bayer = mod(floor(frag.x) + 2.0 * floor(frag.y), 4.0) * 0.25 + mod(floor(frag.x), 2.0) * 0.0625;
  float lv = floor(v * 6.0 + (bayer - 0.45) * 0.55);
  lv = clamp(lv, 0.0, 5.0);

  vec3 col = uCol[0];
  col = mix(col, uCol[1], step(1.0, lv));
  col = mix(col, uCol[2], step(2.0, lv));
  col = mix(col, uCol[3], step(3.0, lv));
  col = mix(col, uCol[4], step(4.0, lv));
  col = mix(col, uCol[5], step(5.0, lv));

  float ribOn = step(0.5, rib * uRibbonAmt + (bayer - 0.5) * 0.25 * rib);
  col = mix(col, uCol[6], ribOn * step(1.0, lv));
  float accOn = step(0.5, acc * uAccentAmt);
  col = mix(col, uCol[7], accOn * step(2.0, lv));

  // danger: push luminance toward blood red
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  vec3 red = vec3(0.14, 0.04, 0.12) + vec3(0.95, 0.16, 0.26) * lum * 1.7;
  col = mix(col, red, uDanger * 0.75);

  col *= uBright * (1.0 + uEnergy * 0.12);
  col *= mix(1.0, 0.82, smoothstep(0.55, 0.0, r));

  // pulse flash tint
  col += uKick.rgb * (0.22 + ring * 0.5) * (0.35 + 0.65 * smoothstep(0.9, 0.0, r));
  col += uCol[6] * 0.0;

  // vignette toward ink, quantized to a few steps so it stays chunky
  float vg = smoothstep(0.30, 0.95, r);
  vg = floor(vg * 7.0 + (bayer - 0.4) * 0.6) / 7.0;
  col = mix(col, uCol[0] * 0.55, clamp(vg * 0.9, 0.0, 0.92));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createBackground(canvas, options) {
  options = options || {};
  const win = typeof window !== 'undefined' ? window : null;
  const doc = typeof document !== 'undefined' ? document : null;

  const reduced = !!(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- shared state (drives both GL and CSS fallback) ----------
  let targetMood = 'calm';
  let from = cloneMood(MOODS.calm);
  let cur = cloneMood(MOODS.calm);
  let fadeT = 1;
  const params = { speed: 0.5, swirl: 0.5, danger: 0, energy: 0 }; // user targets
  const sm = { speed: 0.5, swirl: 0.5, danger: 0, energy: 0 }; // smoothed
  let pulses = [];
  let quality = 'high';
  let running = false;
  let rafId = 0;
  let lastNow = 0;
  let lastDraw = 0;
  let animT = 0;
  let destroyed = false;
  let motionMul = reduced ? 0.3 : 1;

  // ---------- GL setup ----------
  let gl = null;
  let prog = null;
  let U = {};
  let buf = null;
  let contextLost = false;
  let isWebGL = false;
  const parent = canvas && canvas.parentElement;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('bg shader compile: ' + log);
    }
    return s;
  }
  function buildProgram() {
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('bg shader link: ' + gl.getProgramInfoLog(p));
    prog = p;
    U = {};
    for (const n of ['uRes', 'uTime', 'uSwirl', 'uScale', 'uBright', 'uContrast', 'uRibbonAmt', 'uAccentAmt', 'uDanger', 'uEnergy', 'uKick', 'uRip', 'uCol']) {
      U[n] = gl.getUniformLocation(p, n === 'uCol' ? 'uCol[0]' : n);
    }
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  function initGL() {
    if (options.forceFallback || !canvas || !canvas.getContext) return false;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: true }) ||
        canvas.getContext('experimental-webgl');
      if (!gl) return false;
      buildProgram();
      return true;
    } catch (e) {
      gl = null;
      return false;
    }
  }

  isWebGL = initGL();

  if (canvas && canvas.style) {
    canvas.style.imageRendering = 'pixelated';
    if (!canvas.style.width) canvas.style.width = '100%';
    if (!canvas.style.height) canvas.style.height = '100%';
  }

  if (isWebGL) {
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        buildProgram();
        contextLost = false;
        resize();
        draw(true);
      } catch (e) { /* stay lost */ }
    });
  }

  // ---------- sizing ----------
  function texelPx() { return quality === 'low' ? 6 : 3.5; }
  function resize() {
    if (!canvas || !isWebGL) return;
    const cw = canvas.clientWidth || (win ? win.innerWidth : 640);
    const ch = canvas.clientHeight || (win ? win.innerHeight : 360);
    const tp = texelPx();
    const w = Math.max(16, Math.round(cw / tp));
    const h = Math.max(16, Math.round(ch / tp));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (gl && !contextLost) gl.viewport(0, 0, w, h);
    if (!running || quality === 'off') draw(true);
  }
  let rzTimer = 0;
  function onWinResize() {
    clearTimeout(rzTimer);
    rzTimer = setTimeout(resize, 120);
  }
  if (win) win.addEventListener('resize', onWinResize);

  // ---------- public-ish helpers ----------
  const rgbOf = (c) => {
    if (Array.isArray(c)) return c;
    if (typeof c === 'string') {
      let s = c.trim();
      if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      if (/^#[0-9a-f]{6}$/i.test(s)) return hex(s);
    }
    return hex('#ff7a2f');
  };

  const PULSE_LIFE = 0.55;
  function pulseState() {
    let r = 0, g = 0, b = 0, a = 0, latest = null, latestAge = 9;
    for (const p of pulses) {
      const k = clamp(1 - p.age / PULSE_LIFE, 0, 1);
      const amt = p.s * k * k;
      r += p.c[0] * amt; g += p.c[1] * amt; b += p.c[2] * amt; a += amt;
      if (p.age < latestAge) { latestAge = p.age; latest = p; }
    }
    const f = a > 1.2 ? 1.2 / a : 1;
    a *= f; r *= f; g *= f; b *= f;
    let rip = [0, 0];
    if (latest) {
      const k = clamp(1 - latest.age / PULSE_LIFE, 0, 1);
      rip = [clamp(latest.age / PULSE_LIFE, 0, 1.2), clamp(latest.s * k, 0, 1)];
    }
    return { rgb: [Math.min(r, 1.4), Math.min(g, 1.4), Math.min(b, 1.4)], a: Math.min(a, 1.2), rip };
  }

  function step(dt) {
    // dt seconds, already clamped
    if (fadeT < 1) {
      fadeT = Math.min(1, fadeT + dt / 1.5);
      cur = lerpMood(from, MOODS[targetMood], ease(fadeT));
    }
    const k = 1 - Math.exp(-dt * 2.5);
    sm.speed += (params.speed - sm.speed) * k;
    sm.swirl += (params.swirl - sm.swirl) * k;
    sm.danger += (params.danger - sm.danger) * k;
    sm.energy += (params.energy - sm.energy) * (1 - Math.exp(-dt * 10));
    for (const p of pulses) p.age += dt;
    pulses = pulses.filter((p) => p.age < PULSE_LIFE);
    // speed param 0.5 = neutral
    const sp = cur.speed * (0.4 + sm.speed * 1.2) * motionMul;
    animT += dt * sp;
  }

  function colArray() {
    const a = new Float32Array(24);
    const all = cur.pal.concat([cur.ribbon, cur.accent]);
    for (let i = 0; i < 8; i++) { a[i * 3] = all[i][0]; a[i * 3 + 1] = all[i][1]; a[i * 3 + 2] = all[i][2]; }
    return a;
  }

  // ---------- CSS fallback ----------
  const toCss = (c, m = 1) => `rgb(${Math.round(clamp(c[0] * m, 0, 1) * 255)},${Math.round(clamp(c[1] * m, 0, 1) * 255)},${Math.round(clamp(c[2] * m, 0, 1) * 255)})`;
  function drawCss() {
    if (!parent) return;
    const ps = pulseState();
    const pal = cur.pal;
    const d = sm.danger * 0.7;
    const tint = (c) => mixc(c, [Math.min(1, c[0] * 1.2 + 0.2), c[1] * 0.2, c[2] * 0.3], d);
    const a = (animT * 14) % 360;
    const x = 50 + Math.sin(animT * 0.6) * 18, y = 50 + Math.cos(animT * 0.5) * 14;
    const flash = ps.a * 0.35;
    const f = (c) => mixc(tint(c), ps.rgb, flash);
    parent.style.background =
      `radial-gradient(ellipse at ${x}% ${y}%, ${toCss(f(pal[3]), cur.bright)} 0%, transparent 55%),` +
      `conic-gradient(from ${a}deg at 50% 50%, ${toCss(f(pal[2]))}, ${toCss(f(cur.ribbon), 0.8)}, ${toCss(f(pal[1]))}, ${toCss(f(pal[4]), 0.8)}, ${toCss(f(pal[2]))}),` +
      `${toCss(pal[0])}`;
    parent.style.boxShadow = 'inset 0 0 20vmax 6vmax rgba(10,4,16,0.75)';
  }

  // ---------- draw ----------
  function draw(force) {
    if (destroyed) return;
    if (!isWebGL) { drawCss(); return; }
    if (contextLost || !gl) return;
    const ps = pulseState();
    gl.useProgram(prog);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, animT);
    gl.uniform1f(U.uSwirl, cur.swirl * (0.3 + sm.swirl * 1.4));
    gl.uniform1f(U.uScale, cur.scale);
    gl.uniform1f(U.uBright, cur.bright);
    gl.uniform1f(U.uContrast, cur.contrast);
    gl.uniform1f(U.uRibbonAmt, cur.ribbonAmt);
    gl.uniform1f(U.uAccentAmt, cur.accentAmt);
    gl.uniform1f(U.uDanger, sm.danger);
    gl.uniform1f(U.uEnergy, sm.energy);
    gl.uniform4f(U.uKick, ps.rgb[0], ps.rgb[1], ps.rgb[2], ps.a);
    gl.uniform2f(U.uRip, ps.rip[0], ps.rip[1]);
    gl.uniform3fv(U.uCol, colArray());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------- loop ----------
  function frame(now) {
    rafId = 0;
    if (!running || destroyed) return;
    rafId = requestAnimationFrame(frame);
    if (doc && doc.hidden) { lastNow = 0; return; }
    if (!lastNow) lastNow = now;
    const minGap = quality === 'low' ? 1000 / 30 - 2 : 0;
    if (now - lastDraw < minGap) return;
    const dt = clamp((now - lastNow) / 1000, 0, 0.1);
    lastNow = now;
    lastDraw = now;
    step(dt);
    if (!isWebGL && now - (frame._css || 0) < 66) return;
    frame._css = now;
    draw();
  }

  function start() {
    if (running || destroyed) return;
    running = true;
    lastNow = 0;
    if (quality === 'off') { draw(true); return; }
    if (!rafId) rafId = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (doc) {
    doc.addEventListener('visibilitychange', () => { lastNow = 0; });
  }

  function setMood(name) {
    if (!MOODS[name]) return;
    from = cloneMood(cur);
    targetMood = name;
    if (quality === 'off') {
      cur = cloneMood(MOODS[name]);
      fadeT = 1;
      draw(true);
    } else {
      fadeT = 0;
    }
  }
  function setParams(o) {
    if (!o) return;
    for (const k of ['speed', 'swirl', 'danger', 'energy']) {
      if (typeof o[k] === 'number' && isFinite(o[k])) params[k] = clamp(o[k], 0, 1);
    }
    if (quality === 'off') {
      sm.speed = params.speed; sm.swirl = params.swirl; sm.danger = params.danger; sm.energy = params.energy;
      draw(true);
    }
  }
  function pulse(strength, color) {
    if (quality === 'off') return;
    const s = clamp(typeof strength === 'number' && isFinite(strength) ? strength : 1, 0, 2);
    pulses.push({ age: 0, s, c: rgbOf(color) });
    if (pulses.length > 8) pulses.shift();
  }
  function setQuality(q) {
    if (q !== 'high' && q !== 'low' && q !== 'off') return;
    quality = q;
    if (q === 'off') {
      pulses = [];
      cur = cloneMood(MOODS[targetMood]);
      fadeT = 1;
      sm.speed = params.speed; sm.swirl = params.swirl; sm.danger = params.danger; sm.energy = params.energy;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    } else if (running && !rafId) {
      lastNow = 0;
      rafId = requestAnimationFrame(frame);
    }
    resize();
    if (q === 'off' || !running) draw(true);
  }

  resize();
  draw(true);

  return {
    start, stop, resize, setMood, setParams, pulse, setQuality,
    isWebGL,
  };
}
