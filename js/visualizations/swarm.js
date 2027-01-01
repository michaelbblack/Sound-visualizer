/**
 * Strange Attractors: 300 000 particles strung into luminous silk.
 *
 * Every form is a cloud of 512 x 512 particles held in a float texture: each
 * row is one orbit through a chaotic attractor (or one fibre of a knot, a Hopf
 * fibration, a spherical harmonic), traced on the CPU a few rows per frame so a
 * new form is ready long before it is needed. The vertex shader mixes the
 * current form into the next, then moves it with the music (audio.hear):
 *   kick    a blow from inside: the body is squashed flat and wide, and a
 *           front throws the fibres outward as it passes
 *   bass    a bulge in the body, like a swallowed stone. It stays for as long
 *           as the note does, and its height is the pitch
 *   snare   the body is cut in two along a slanting line and the halves slip
 *   hats    a few dozen of the glints flare up, others every time
 *   melody  the pitch picks a bundle of fibres, which swings like a string
 *   drop    a great burst, straight into the next form. During the break
 *           before it the body condenses
 * Every 16 beats the whole swarm rethreads itself into another form.
 *
 * Fibres, glints, bokeh and dust are added up in an HDR buffer with a little
 * persistence and sub-pixel jitter (which antialiases the one-pixel lines),
 * and the summed density is mapped to colour so that cores stay saturated.
 *
 * At high detail (see TIERS) the fibres become smooth-edged ribbons as wide as
 * a standard pixel, so the silk does not thin out at 4K, and a finer fibre is
 * strung between each pair of neighbours. The extras fade in and out.
 */
import { GLKit } from '../lib/glhost.js?v=12';

const N = 512;      // particles per fibre
const ROWS = 512;   // fibres
const GLINTS = 96;  // glints travelling on each fibre
const DUST = 9000;
// by kit.detail. step: points skipped along a fibre; wide: fibres as ribbons;
// more: finer fibres in between, extra glints and dust, 0..1
const TIERS = [
  { step: 2, wide: false, more: 0, haze: [384, 216] },
  { step: 1, wide: false, more: 0, haze: [384, 216] },
  { step: 1, wide: true, more: 0, haze: [640, 360] },
  { step: 1, wide: true, more: 1, haze: [960, 540] },
];

// ---------------------------------------------------------------- forms ----

const FIELDS = {
  aizawa: { f: (x, y, z, o) => {
    o[0] = (z - 0.7) * x - 3.5 * y;
    o[1] = 3.5 * x + (z - 0.7) * y;
    o[2] = 0.6 + 0.95 * z - z * z * z / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x;
  }, dt: 0.012, s: [0.1, 0, 0] },
  thomas: { f: (x, y, z, o) => {
    o[0] = Math.sin(y) - 0.19 * x;
    o[1] = Math.sin(z) - 0.19 * y;
    o[2] = Math.sin(x) - 0.19 * z;
  }, dt: 0.06, s: [1.1, 1.1, -0.01] },
  halvorsen: { f: (x, y, z, o) => {
    o[0] = -1.45 * x - 4 * y - 4 * z - y * y;
    o[1] = -1.45 * y - 4 * z - 4 * x - z * z;
    o[2] = -1.45 * z - 4 * x - 4 * y - x * x;
  }, dt: 0.005, s: [-1.48, -1.51, 2.04] },
  lorenz: { f: (x, y, z, o) => {
    o[0] = 10 * (z - x);
    o[1] = x * z - 2.6667 * y; // y is up
    o[2] = x * (28 - y) - z;
  }, dt: 0.005, s: [1, 20, 1] },
  dadras: { f: (x, y, z, o) => {
    o[0] = y - 3 * x + 2.7 * y * z;
    o[1] = 1.7 * y - x * z + z;
    o[2] = 2 * x * y - 9 * z;
  }, dt: 0.006, s: [1.1, 2.1, -2] },
  chenlee: { f: (x, y, z, o) => {
    o[0] = 5 * x - y * z;
    o[1] = -10 * y + x * z;
    o[2] = -0.38 * z + x * y / 3;
  }, dt: 0.004, s: [5, 10, 10] },
};

const TAU = Math.PI * 2;
// curves(u along the fibre 0..1, v fibre 0..1, r random, o)
const CURVES = {
  knot: (u, v, r, o) => { // a (2,3) torus knot wound as a twisted rope
    const a = u * TAU;
    const at = (q, p) => {
      const R = 0.68 + 0.3 * Math.cos(3 * q);
      p[0] = R * Math.cos(2 * q); p[1] = R * Math.sin(2 * q); p[2] = 0.42 * Math.sin(3 * q);
    };
    const c = CURVES._c, d = CURVES._d;
    at(a, c); at(a + 0.01, d);
    const tx = d[0] - c[0], ty = d[1] - c[1], tz = d[2] - c[2];
    const tl = Math.hypot(tx, ty, tz);
    // frame from the centre line's outward direction
    let bx = ty * c[2] - tz * c[1], by = tz * c[0] - tx * c[2], bz = tx * c[1] - ty * c[0];
    const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
    const nx = (by * tz - bz * ty) / tl, ny = (bz * tx - bx * tz) / tl, nz = (bx * ty - by * tx) / tl;
    const strand = Math.floor(v * 6);
    const w = strand / 6 * TAU + a * 7;
    const w2 = ((v * 6) % 1) * TAU + a * 17;
    const q = 0.15, q2 = 0.075 + 0.01 * r;
    const e = Math.cos(w) * q + Math.cos(w2) * q2, g = Math.sin(w) * q + Math.sin(w2) * q2;
    o[0] = c[0] + nx * e + bx * g; o[1] = c[1] + ny * e + by * g; o[2] = c[2] + nz * e + bz * g;
    o[3] = 0.5 + 0.5 * Math.cos(w2);
  },
  hopf: (u, v, r, o) => { // linked circles: fibres of the Hopf map over 3 tori
    const ring = Math.floor(v * 3);
    const eta = 0.42 + ring * 0.36 + (r - 0.5) * 0.012;
    // five ribbons on each torus, with gaps to see the inner ones through
    const x = ((v * 3) % 1) * 5, rib = Math.floor(x);
    const xi = (rib + (x - rib) * 0.42) / 5 * TAU + ring * 0.5;
    const a = u * TAU;
    const w = 1 / (1.0 - Math.sin(eta) * Math.cos(a + xi) * 0.8);
    o[0] = 0.66 * w * Math.cos(eta) * Math.cos(a);
    o[2] = 0.66 * w * Math.cos(eta) * Math.sin(a);
    o[1] = 0.66 * w * Math.sin(eta) * Math.sin(a + xi);
    o[3] = 0.2 + ring * 0.3;
  },
  harmonic: (u, v, r, o) => { // two unit spheres of rings; the shader bends them
    const inner = v > 0.66;
    const q = inner ? (v - 0.66) / 0.34 : v / 0.66;
    const y = Math.sin((q - 0.5) * 3.0);
    const s = Math.sqrt(1 - y * y), a = u * TAU, k = inner ? 0.55 : 1;
    o[0] = s * Math.cos(a) * k; o[1] = y * k; o[2] = s * Math.sin(a) * k;
    o[3] = k;
  },
  _c: [0, 0, 0], _d: [0, 0, 0],
};

const PROGRAMME = ['aizawa', 'halvorsen', 'hopf', 'thomas', 'harmonic', 'lorenz', 'knot', 'dadras', 'chenlee'];

/** Traces one form a few rows at a time. */
class Tracer {
  constructor(name) {
    this.name = name;
    this.row = 0;
    this.sh = name === 'harmonic' ? 1 : 0;
    this.F = FIELDS[name];
    this.C = CURVES[name];
    this.k = [new Float64Array(3), new Float64Array(3), new Float64Array(3), new Float64Array(3)];
    if (this.F) this.pilot();
  }

  step(p, dt) {
    const f = this.F.f, [a, b, c, d] = this.k;
    f(p[0], p[1], p[2], a);
    f(p[0] + a[0] * dt / 2, p[1] + a[1] * dt / 2, p[2] + a[2] * dt / 2, b);
    f(p[0] + b[0] * dt / 2, p[1] + b[1] * dt / 2, p[2] + b[2] * dt / 2, c);
    f(p[0] + c[0] * dt, p[1] + c[1] * dt, p[2] + c[2] * dt, d);
    for (let i = 0; i < 3; i++) p[i] += (a[i] + 2 * b[i] + 2 * c[i] + d[i]) * dt / 6;
    if (!(Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) < 1e3)) p.set(this.F.s);
  }

  /** One long orbit: finds the centre, the size and seeds for the bundles. */
  pilot() {
    const p = Float64Array.from(this.F.s);
    const n = 6000, pts = new Float32Array(n * 3);
    for (let i = 0; i < 600; i++) this.step(p, this.F.dt);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      this.step(p, this.F.dt * 1.5);
      for (let j = 0; j < 3; j++) {
        pts[i * 3 + j] = p[j];
        lo[j] = Math.min(lo[j], p[j]);
        hi[j] = Math.max(hi[j], p[j]);
      }
    }
    this.mid = lo.map((v, j) => (v + hi[j]) / 2);
    this.scale = 2.15 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    let sp = 0;
    for (let i = 0; i < n; i += 20) {
      this.F.f(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], this.k[0]);
      sp += Math.hypot(...this.k[0]);
    }
    this.speed = sp / (n / 20);
    this.pts = pts;
  }

  /** Trace up to `count` rows into buf; returns how many were done. */
  rows(buf, count) {
    const end = Math.min(ROWS, this.row + count);
    const o = [0, 0, 0, 0], p = new Float64Array(3), v = this.k[0];
    let q = 0;
    for (let r = this.row; r < end; r++) {
      if (this.C) {
        const rnd = Math.random();
        for (let i = 0; i < N; i++, q += 4) {
          this.C(i / (N - 1), r / ROWS, rnd, o);
          buf[q] = o[0]; buf[q + 1] = o[1]; buf[q + 2] = o[2]; buf[q + 3] = o[3];
        }
        continue;
      }
      // sixteen fibres start side by side: a ribbon, until chaos parts them
      const b = r >> 4, m = (r & 15) / 15 - 0.5;
      const j = ((b * 1871 + 37) % 5990) * 3;
      const spread = 0.075 / this.scale;
      p[0] = this.pts[j] + m * spread * Math.cos(b * 2.4);
      p[1] = this.pts[j + 1] + m * spread * Math.sin(b * 2.4);
      p[2] = this.pts[j + 2] + m * spread * Math.sin(b * 1.7);
      for (let i = 0; i < 12; i++) this.step(p, this.F.dt * 0.5); // settle onto the attractor
      const ds = 0.0145 / this.scale; // even spacing along the orbit
      for (let i = 0; i < N; i++, q += 4) {
        buf[q] = (p[0] - this.mid[0]) * this.scale;
        buf[q + 1] = (p[1] - this.mid[1]) * this.scale;
        buf[q + 2] = (p[2] - this.mid[2]) * this.scale;
        this.F.f(p[0], p[1], p[2], v);
        const sp = Math.hypot(v[0], v[1], v[2]);
        buf[q + 3] = sp / (sp + this.speed);
        this.step(p, Math.min(this.F.dt * 2.5, ds / Math.max(1e-6, sp)));
      }
    }
    const done = end - this.row;
    this.row = end;
    return done;
  }
}

// -------------------------------------------------------------- shaders ----

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uRes;
uniform sampler2D uAudio, uA, uB;
uniform mat3 uRot;            // model + orbit
uniform float uDist, uFocal, uFocus, uMorph, uShA, uShB;
uniform float uFlow, uSway, uBurst, uMid, uGain, uCond;
uniform float uKick;            // squash, may overshoot below 0
uniform vec2 uK[3];             // fronts of the last blows: radius, strength
uniform vec3 uBass;             // bulge: strength, height, half its width
uniform vec4 uCut;              // across the cut (x, y), slip, distance from the centre
uniform vec3 uTone;             // pitch, amplitude, phase of the swinging bundle
uniform vec4 uHarm;
uniform vec2 uJit;
uniform vec3 uP0, uP1, uP2, uHot;
out vec4 vCol;

float ribbon(int row) { return float(row / 16) * 7.31 + 11.0; }
float hash(float n) { return fract(sin(mod(n, 4096.0) * 12.9898 + 4.1414) * 43758.5453); }
vec3 safeN(vec3 v) { return v / max(length(v), 1e-4); }

vec4 bend(vec4 p, float on) {  // live spherical harmonics
  if (on < 0.5) return p;
  vec3 n = safeN(p.xyz);
  float a = atan(n.z, n.x + step(abs(n.x) + abs(n.z), 1e-5));
  float s2 = max(0.0, 1.0 - n.y * n.y);
  float y1 = s2 * sqrt(s2) * cos(3.0 * a + uSway);
  float y2 = s2 * s2 * n.y * 3.4 * cos(4.0 * a - uSway);
  float y3 = (5.0 * n.y * n.y - 1.0) * n.y * 0.5 * sqrt(s2) * 2.0;
  float y4 = s2 * s2 * s2 * cos(6.0 * a + 5.0 * n.y + uSway * 2.0);
  float l = length(p.xyz);
  float e = 2.6 * dot(uHarm, vec4(y1, y2, y3, y4));
  float r = 0.74 + 0.5 * e / (1.0 + abs(e)); // bounded: never folds through the core
  return vec4(p.xyz * r * 1.2, clamp(1.15 - r * 0.95 + (1.0 - l) * 0.5, 0.0, 1.0));
}

vec4 formAt(int i, int row, float m) {
  vec4 a = vec4(0.0);
  if (m < 1.0) a = bend(texelFetch(uA, ivec2(i, row), 0), uShA);
  if (m <= 0.0) return a;
  vec4 b = bend(texelFetch(uB, ivec2(i, row), 0), uShB);
  return mix(a, b, m);
}

float bulge(float y) { float x = (y - uBass.y) / uBass.z; return exp(-x * x) * uBass.x; }
// which bundles of fibres sing: bundles are spread evenly over the pitches
float sings(int row) {
  float x = fract(float(row / 16) * 0.6180340 + 0.31);
  return smoothstep(0.13, 0.06, abs(x - uTone.x)) * uTone.y;
}
// the snare: the picture is cut along a line and the halves slip
vec3 crack(vec3 v, out float gap) {
  gap = 1.0;
  if (uCut.z < 0.002) return v;
  float d = dot(v.xy, uCut.xy) - uCut.w * (1.0 + v.z / uDist); // straight on screen
  float side = tanh(clamp(d * 90.0, -9.0, 9.0));
  v.xy += side * uCut.z * (vec2(-uCut.y, uCut.x) + 0.40 * uCut.xy);
  gap = 1.0 - min(1.0, uCut.z * 12.0) * smoothstep(0.045, 0.015, abs(d));
  return v;
}

// everything the music does to a particle, in model space
vec3 stir(vec3 p, vec3 tan_, float s, float h, float hr, float m, float sing) {
  float r = length(p);
  vec3 d = safeN(p + vec3(1e-4, 2e-4, 0.0));
  vec3 q = p * 2.3;
  vec3 w = vec3(sin(q.y * 1.7 + uSway) + sin(q.z * 3.1 - uSway * 2.0) * 0.5,
                sin(q.z * 1.6 + uSway * 2.0 + 2.0) + sin(q.x * 2.9 + uSway) * 0.5,
                sin(q.x * 1.8 - uSway + 4.0) + sin(q.y * 3.3 + uSway * 2.0) * 0.5);
  float loose = 0.2 * h * h * h + 0.8 * hr * hr * hr;
  p += w * (0.018 + 0.03 * uMid + 0.12 * uBurst * (0.5 + loose) + 0.22 * sin(3.14159 * m));
  p += d * uBurst * (0.05 + 0.55 * loose) * (0.4 + r);
  p *= uCond;
  // the bass bulge, then the fronts of the blows; together they stay in bounds
  vec3 p0 = p;
  float g = bulge(p.y), up = (p.y - uBass.y) / uBass.z;
  p.xz += (p.xz * 0.75 + d.xz * 0.22) * g;
  p.y += 0.20 * up * g;
  for (int i = 0; i < 3; i++) {
    float x = (r - uK[i].x) * 3.2;
    p += d * 0.42 * uK[i].y * exp(-x * x);
  }
  vec3 by = p - p0;
  float far = length(by) + 1e-4;
  p = p0 + by * (0.5 * tanh(far / 0.5) / far);
  p *= vec3(1.0 + 0.30 * uKick, 1.0 - 0.46 * uKick, 1.0 + 0.30 * uKick);
  // the bundle that has the melody swings between its fixed ends
  p += safeN(cross(tan_, d) + vec3(1e-4)) * 0.20 * sing * sin(s * 18.849556) * sin(uTone.z);
  return p;
}

vec4 project(vec3 v, vec2 offPx) {
  vec2 c = vec2(v.x * uFocal * uRes.y / uRes.x, v.y * uFocal);
  c += (offPx + uJit) * 2.0 / uRes * v.z;
  return vec4(c, (v.z * 1.004 - 0.1), v.z); // near plane 0.05
}
float coc(float z) { return min(abs(1.0 / max(z, 0.05) - 1.0 / uFocus) * uRes.y * 0.021, uRes.y * 0.035); }
float big() { return max(1.0, uRes.y / 1080.0); } // pixels per standard pixel
vec2 disc(float h) { float a = h * 6.28318; return vec2(cos(a), sin(a)) * sqrt(fract(h * 71.37)); }

vec3 tint(float w, float r, float h) {
  vec3 c = mix(uP0, uP1, smoothstep(0.25, 0.68, w + (h - 0.5) * 0.25));
  return mix(c, uP2, smoothstep(0.55, 1.25, r + (h - 0.5) * 0.5) * 0.85);
}
float shell(float r) {
  float x = (r - uK[0].x) * 4.5, y = (r - uK[1].x) * 4.5, z = (r - uK[2].x) * 4.5;
  return exp(-x * x) * uK[0].y + exp(-y * y) * uK[1].y + exp(-z * z) * uK[2].y;
}
`;

const LINE_VS = `${COMMON}
uniform float uVeil, uBetween;
uniform int uStep, uWide;
out float vOff;
vec4 fibre(int i, int row, float m) {
  vec4 a = formAt(i, row, m);
  return uBetween > 0.0 ? 0.5 * (a + formAt(i, row + 1, m)) : a;
}
void main() {
  int row = gl_InstanceID;
  int i = (uWide == 1 ? gl_VertexID >> 1 : gl_VertexID) * uStep;
  float s = float(i) / ${N - 1}.0;
  float id = float(row) + (uBetween > 0.0 ? 600.0 : 0.0);
  float h = hash(id + 3.0), h2 = hash(id * 1.7 + 91.0);
  float hr = hash(ribbon(row));
  if (uVeil > 0.0) row = (row * 5 + 7) % ${ROWS};
  float m = smoothstep(0.0, 1.0, uMorph * 1.7 - 0.7 * mix(h, s, 0.35));
  vec4 a = fibre(i, row, m);
  bool last = i + uStep > ${N - 1};
  int j = last ? i - uStep : i + uStep;
  vec3 aj = fibre(j, row, m).xyz;
  vec3 T = (aj - a.xyz) * (last ? -1.0 : 1.0);
  T = safeN(T + vec3(1e-6));
  float sing = sings(row), gap = 1.0;
  vec3 p = stir(a.xyz, T, s, h2, hr, m, sing);
  float r = length(p);
  vec3 v = uRot * p;
  vec3 Tv = uRot * T;
  if (uVeil > 0.0) v = v * uVeil + vec3(0.0, 0.0, 1.6);
  else v = crack(v, gap);
  v.z += uDist;

  // silk: a fibre glows where it runs square to the light
  vec3 L = normalize(vec3(-0.5, 0.75, -0.55));
  vec3 H = normalize(L + vec3(0.0, 0.0, -1.0));
  float tl = dot(Tv, L), th = dot(Tv, H);
  float dif = sqrt(max(0.0, 1.0 - tl * tl));
  float spec = pow(max(0.0, 1.0 - th * th), 22.0);

  // light running down the fibres
  float e = fract(s * 2.0 - uFlow * (1.0 + floor(h * 3.0)) + h2);
  float run = exp(-7.0 * (1.0 - e)) * smoothstep(1.0, 0.97, e);
  float band = textureLod(uAudio, vec2(clamp(r * 0.55, 0.0, 0.95), 0.25), 0.0).r;

  float I = 0.10 + 0.26 * dif + 0.75 * spec;
  I *= 0.75 + 0.35 * band + 2.0 * run + 0.6 * shell(r);
  I *= gap * (1.0 - 0.35 * uTone.y + 5.5 * sing); // the rest steps back for it
  I *= smoothstep(0.0, 0.07, s) * smoothstep(1.0, 0.93, s);
  I *= 0.28 + 0.5 * hr + 3.2 * pow(h2, 9.0); // a few fibres carry the light
  float c = coc(v.z);
  I /= 1.0 + 0.05 * c * 1080.0 / uRes.y;
  I *= smoothstep(0.08, 0.5, v.z) * mix(1.0, exp(-(v.z - uDist + 1.0) * 0.75) * 1.35, 0.8);
  if (uVeil > 0.0) { I *= 2.4; }
  I *= 1.0 + 1.1 * mix(uShA, uShB, m); // its fibres never bundle, so lift them
  vec3 col = mix(tint(a.w, r, h), uP0, 0.35 * bulge(a.y));
  col = mix(col, uHot, 0.8 * sing);
  col = mix(col, uP2, uVeil > 0.0 ? 0.6 : 0.0);
  col = mix(col, vec3(1.0, 0.93, 0.85), clamp(spec * 0.12 + run * 0.2, 0.0, 0.3));
  vec2 off = disc(h2) * c * 0.5;
  vOff = 0.0;
  if (uBetween > 0.0) {
    // only where the neighbours still run side by side
    vec3 gap = (formAt(i, row + 1, m) - formAt(i, row, m)).xyz;
    I *= uBetween * smoothstep(0.045, 0.015, length(gap));
  }
  if (uWide == 1) {
    // a ribbon across the screen direction of the stirred fibre, holding the
    // light that a one-pixel line has at the standard size
    vec3 vj = uRot * stir(aj, T, s + (last ? -1.0 : 1.0) * float(uStep) / ${N - 1}.0, h2, hr, m, sing);
    if (uVeil > 0.0) vj = vj * uVeil + vec3(0.0, 0.0, 1.6);
    else vj = crack(vj, gap);
    vj.z += uDist;
    vec2 dir = (vj.xy * v.z - v.xy * vj.z) * (last ? -1.0 : 1.0);
    dir /= max(length(dir), 1e-7);
    float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
    float half_ = max(0.7 * uRes.y / 1080.0, 1.1);
    vOff = side;
    off += vec2(-dir.y, dir.x) * side * half_;
    I *= 0.94 * uRes.y / 1080.0 / half_;
  }
  vCol = vec4(col, 1.0) * I * uGain;
  gl_Position = project(v, off);
}`;

const LINE_FS = `#version 300 es
precision highp float;
in vec4 vCol;
in float vOff;
out vec4 o;
void main() { float p = 1.0 - vOff * vOff; o = vCol * p * p; }`;

const DOT_VS = `${COMMON}
uniform int uDust, uStep;
uniform float uPanD, uMore;
uniform vec4 uHat;  // flash, seed, share of the glints that flare, brightness of the highs
out float vSoft;
void main() {
  vec3 v;
  vec3 col;
  float I, size, flare = 0.0;
  int id = gl_VertexID * uStep;
  // the extra ones at high detail are fainter
  float extra = id >= (uDust == 1 ? ${DUST} : ${GLINTS}) ? 0.4 * uMore : 1.0;
  if (uDust == 1) {
    float n = float(id);
    vec3 h = vec3(hash(n), hash(n * 1.31 + 17.0), hash(n * 1.77 + 53.0));
    float h4 = hash(n * 2.1 + 7.0);
    vec3 drift = vec3(uPanD, -uPanD, uPanD) * (h4 < 0.5 ? 1.0 : 2.0);
    v = (fract(h + drift) - 0.5) * vec3(9.0, 5.4, 6.0);
    v.xy += 0.14 * vec2(sin(uSway + h4 * 6.28), cos(uSway + h.x * 6.28));
    v.z += 3.3;
    vec3 edge = smoothstep(vec3(0.5), vec3(0.42), abs(fract(h + drift) - 0.5));
    float tw = 0.6 + 0.4 * sin(uSway * 3.0 + h4 * 40.0);
    float b = textureLod(uAudio, vec2(h.y * 0.9, 0.25), 0.0).r;
    I = edge.x * edge.y * edge.z * tw * (0.9 + 0.9 * b * b) * (0.2 + 2.0 * h4 * h4 * h4);
    col = mix(uP2, mix(uP1, uP0, h.x), h4 * 0.8);
    size = uRes.y * 0.0021;
  } else {
    int row = gl_InstanceID;
    float h = hash(float(row) + 3.0), h2 = hash(float(row) * 1.7 + 91.0);
    float hr = hash(ribbon(row));
    float k = hash(float(id) * 3.7 + float(row) * 0.37);
    float s = fract((float(id % ${GLINTS}) + k) / ${GLINTS}.0 + uFlow * (h2 < 0.5 ? 1.0 : 2.0));
    float x = s * ${N - 2}.0;
    int i = int(x);
    float m = smoothstep(0.0, 1.0, uMorph * 1.7 - 0.7 * mix(h, s, 0.35));
    vec4 a = formAt(i, row, m), b4 = formAt(i + 1, row, m);
    vec3 T = safeN(b4.xyz - a.xyz + vec3(1e-6));
    a = mix(a, b4, x - float(i));
    vec3 p = a.xyz;
    float k2 = fract(k * 53.7);
    // some have slipped off their fibre
    p += (vec3(k, k2, fract(k * 91.3)) - 0.5) * (0.02 + 0.16 * k2 * k2 * k2 * k2 + 0.5 * uBurst * k2 * k2);
    float sing = sings(row), gap;
    p = stir(p, T, s, h2, hr, m, sing);
    float r = length(p);
    v = crack(uRot * p, gap);
    v.z += uDist;
    float tw = 0.5 + 0.5 * sin(uSway * 4.0 + k * 90.0);
    I = gap * (0.6 + (0.5 + 1.4 * uHat.w) * tw + 0.6 * shell(r)) * (0.25 + 1.6 * k2 * k2) * smoothstep(0.0, 0.05, s) * smoothstep(1.0, 0.95, s);
    I *= exp(-(v.z - uDist + 1.0) * 0.6);
    col = mix(tint(a.w, r, h), vec3(1.0, 0.95, 0.9), 0.3 * tw);
    size = uRes.y * 0.0016;
    // hi-hats: every hit picks others
    flare = uHat.x * step(fract(sin(k * 791.3 + float(row) * 3.17 + uHat.y) * 43758.5453), uHat.z);
  }
  float c = coc(v.z) * 1.7 * (1.0 - flare);
  float px = max(1.0, size * (1.0 + 2.6 * step(0.02, flare)) * 2.2 / max(v.z, 0.2));
  float full = clamp(px + c, 1.0, 48.0 * big());
  // energy is conserved as a dot opens into a disc, with a cap on the area drawn
  I *= px * px / (full * full) * (1.0 + 0.5 * min(c / big(), 12.0)) * extra * (1.0 + 0.5 * float(uStep - 1));
  I = mix(I, 14.0 * flare, step(0.02, flare));
  col = mix(col, vec3(1.0, 0.97, 0.92), 0.8 * step(0.02, flare));
  I *= smoothstep(0.15, 0.6, v.z);
  vSoft = clamp(c / big() / 6.0, 0.0, 1.0);
  vCol = vec4(col, 1.0) * I * uGain * (uDust == 1 ? 1.6 : 0.9);
  gl_PointSize = full + big();
  gl_Position = project(v, vec2(0.0));
}`;

const DOT_FS = `#version 300 es
precision highp float;
in vec4 vCol;
in float vSoft;
out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float dot_ = exp(-3.0 * r * r);
  float ring = smoothstep(1.0, 0.86, r) * (0.55 + 0.45 * smoothstep(0.4, 0.9, r));
  o = vCol * mix(dot_, ring, vSoft) * step(r, 1.0);
}`;

// the haze behind: smooth, so it is drawn small and filtered up
const HAZE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform sampler2D uAudio;
uniform float uSway;
uniform vec2 uPan;
uniform vec3 uP0, uP1, uP2;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  i = mod(i, 256.0);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(mod(i + vec2(1, 0), 256.0)), f.x),
             mix(h21(mod(i + vec2(0, 1), 256.0)), h21(mod(i + 1.0, 256.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0; a *= 0.5; }
  return s;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.7 + uPan + 40.0;
  vec2 w = vec2(fbm(q), fbm(q + 31.7));
  float n = fbm(q + 1.5 * w + 0.15 * vec2(sin(uSway), cos(uSway)));
  float veins = pow(1.0 - abs(2.0 * n - 1.0), 6.0);
  float r = length(p);
  float spec = 0.0; // wide taps on a wandering radius: billows, not bars
  for (int i = 0; i < 5; i++) spec += texture(uAudio, vec2(clamp(r * 0.75 + 0.35 * (w.x - 0.5) + float(i) * 0.05, 0.0, 0.98), 0.25)).r * 0.2;
  vec3 c = uP2 * (0.075 + 0.4 * n * n * n) + uP0 * 0.42 * veins * w.x * w.x + uP1 * 0.2 * w.y * w.y * smoothstep(0.35, 0.7, n);
  c *= 1.15 + 0.5 * spec * spec;
  c += mix(uP0, uP2, 0.5) * exp(-r * r * 4.5) * 0.085;
  o = vec4(c, 1.0);
}`;

const OUT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uHdr, uHaze;
uniform float uUnit, uSmooth;
uniform vec3 uHot;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 s = texture(uHdr, vUv) * uUnit;
  vec3 haze = texture(uHaze, vUv).rgb;
  float d = max(s.a, 0.0);
  vec3 hue = s.rgb / max(d, 1e-4);
  // density to light: a long shoulder, then the hue leans to the hot colour
  float l = clamp(log2(1.0 + 2.0 * d) / 3.3, 0.0, 1.35);
  float deep = d / (d + 9.0);
  vec3 sat = pow(max(hue, 0.0), vec3(mix(1.7, 1.2, min(l, 1.0))));
  vec3 c = mix(sat, uHot, deep * 0.6) * (l + 0.35 * deep);
  c *= 0.8 + 0.35 * l;
  c += haze * (1.0 - 0.7 * min(l, 1.0));
  c = c / (1.0 + max(0.0, max(c.r, max(c.g, c.b)) - 0.85) * 0.6);
  // the haze is dark and slow: hide its 8-bit steps
  c += (hash(gl_FragCoord.xy) - 0.5) * uSmooth / 255.0;
  o = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- scene ----

// slow body, fast body, rim / haze, hot core
const PALETTES = [
  [[1.0, 0.2, 0.1], [1.0, 0.62, 0.16], [0.12, 0.38, 1.0], [1.0, 0.82, 0.5]],
  [[0.05, 0.8, 0.72], [0.35, 1.0, 0.5], [0.5, 0.16, 0.95], [0.75, 1.0, 0.82]],
  [[1.0, 0.16, 0.5], [1.0, 0.5, 0.35], [0.22, 0.2, 1.0], [1.0, 0.75, 0.72]],
  [[0.15, 0.45, 1.0], [0.3, 0.92, 1.0], [0.95, 0.3, 0.12], [0.78, 0.93, 1.0]],
  [[0.68, 0.22, 1.0], [1.0, 0.36, 0.7], [0.02, 0.6, 0.66], [1.0, 0.8, 0.95]],
];

const HEARD = ['kick', 'snare', 'hat', 'note', 'drop', 'kickEnv', 'snareEnv', 'bass', 'mid', 'high', 'low', 'tone'];

/** Stretches the bass line over 0..1: it is a few notes in a narrow range. */
class Register {
  constructor() { this.lo = 0.1; this.hi = 0.35; this.x = 0.3; }
  step(p, sounding, dt) {
    if (sounding) {
      const k = 1 - Math.exp(-dt * 6), back = 1 - Math.exp(-dt * 0.06);
      this.lo += (p - this.lo) * (p < this.lo ? k : back);
      this.hi += (p - this.hi) * (p > this.hi ? k : back);
      const span = Math.max(0.16, this.hi - this.lo), mid = (this.lo + this.hi) / 2;
      this.x = Math.min(1, Math.max(0, (p - mid) / span + 0.5));
    }
    return this.x;
  }
}

export class ParticleSwarm {
  constructor() {
    this.name = 'Strange Attractors';
    this.fx = { bloom: 0.55, threshold: 0.3, knee: 0.25, vignette: 0.18 };
    this.form = Math.floor(Math.random() * PROGRAMME.length);
    this.morph = 0;       // 0 = A, 1 = B
    this.morphing = false;
    this.beats = 0;
    this.held = 0;        // seconds in this form
    this.yaw = Math.random() * TAU;
    this.flow = this.sway = this.pan = 0;
    this.burst = this.burstGoal = 0;
    this.h = {};          // audio.hear, or nothing in a silent room
    this.mid = this.high = 0;
    this.quiet = 9;       // seconds without any music
    this.squash = this.squashV = 0;
    this.blows = [{ t: 9, s: 0 }, { t: 9, s: 0 }, { t: 9, s: 0 }];
    this.blowI = 0;
    this.register = new Register();
    this.stone = { b: 0, y: 0, w: 0.34, idle: 1 };
    this.cut = { t: 9, s: 0, a: 0.6, off: 0.15 };
    this.hat = 0;
    this.hatS = 0;
    this.hatSeed = 0;
    this.string = { x: 0.5, amp: 0, ph: 0, note: 0 };
    this.cond = 1;
    this.full = 0;        // seconds left in which a missing low end is a break
    this.morphTime = 0;
    this.harm = [0.12, 0.1, 0.1, 0.05];
    this.pal = PALETTES[this.form % PALETTES.length].map((c) => [...c]);
    this.frame = 0;
    this.more = -1;       // eased TIERS value; < 0: not started
  }

  warm() {
    if (this.k) return;
    this.k = new GLKit();
    if (!this.k.ok) return;
    this.pLine = this.k.program(LINE_FS, LINE_VS);
    this.pDot = this.k.program(DOT_FS, DOT_VS);
    this.pHaze = this.k.program(HAZE_FS);
    this.pOut = this.k.program(OUT_FS);
  }

  release() {
    if (!this.k || !this.k.ok) return;
    const gl = this.k.gl;
    this.k.free(this.hdr);
    this.k.free(this.haze);
    if (this.A) gl.deleteTexture(this.A.tex);
    if (this.B) gl.deleteTexture(this.B.tex);
    this.hdr = this.haze = this.A = this.B = this.buf = null;
    if (this.morphing) this.form = (this.form + 1) % PROGRAMME.length;
    this.morph = 0;
    this.morphing = false;
  }

  _store() {
    const gl = this.k.gl;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, N, ROWS);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    return { tex, tracer: null };
  }

  /** Continue tracing the form that goes into store s. */
  _trace(s, count) {
    const tr = s.tracer;
    if (tr.row >= ROWS) return;
    const y = tr.row;
    const n = tr.rows(this.buf, count);
    const gl = this.k.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, N, n, gl.RGBA, gl.FLOAT, this.buf.subarray(0, n * N * 4));
  }

  _advance(audio, dt) {
    const ease = (a, b, up, down) => a + (b - a) * (1 - Math.exp(-dt * (b > a ? up : down)));
    const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
    const h = this.h, on = Math.min(1, 3 * (audio.presence ?? 1)); // hiss in a silent room is no music
    for (const key of HEARD) h[key] = audio.hear[key] * on;
    this.mid = ease(this.mid, h.mid, 6, 2);
    this.high = ease(this.high, h.high, 10, 5);
    this.held += dt;
    if (audio.beat) this.beats++; // only counts towards the next form

    // Kick: squashed at once, then back like a spring with a slight overshoot.
    for (const b of this.blows) b.t += dt;
    const blow = h.drop ? 1.2 : h.kick;
    if (blow) {
      Object.assign(this.blows[this.blowI = (this.blowI + 1) % 3], { t: 0, s: 0.35 + 0.65 * blow });
      this.squash = Math.max(this.squash, 0.35 + 0.65 * blow);
      this.squashV = 7 * blow;
    }
    for (let left = dt; left > 0; left -= 0.008) {
      const q = Math.min(left, 0.008);
      this.squashV += (-150 * this.squash - 17.5 * this.squashV) * q;
      this.squash += this.squashV * q;
    }

    // Bass: a stone that sits at the height of the note. Drums shake
    // the bass bands too, so it holds still meanwhile.
    const plain = h.kickEnv < 0.28 && h.snareEnv < 0.2;
    const st = this.stone;
    this.quiet = audio.musicActive || h.kick ? 0 : this.quiet + dt;
    st.idle = ease(st.idle, this.quiet > 2 ? 1 : 0, 1, 4);
    if (plain) st.b = ease(st.b, clamp((h.bass - 0.12) * 1.5), 14, 5);
    const bp = this.register.step(audio.hear.bassPitch, h.bass > 0.2 && plain, dt);
    const y = st.idle * 0.5 * Math.sin((this.tilt || 0) * 3) + (1 - st.idle) * (-0.65 + 1.3 * bp);
    st.y += (y - st.y) * (1 - Math.exp(-dt * 11));
    st.w += (0.31 - 0.09 * bp - st.w) * (1 - Math.exp(-dt * 8));

    // Snare: cut, slip, and close again.
    this.cut.t += dt;
    if (h.snare) Object.assign(this.cut, { t: 0, s: 0.4 + 0.6 * h.snare, a: -Math.sign(this.cut.a) * (0.45 + 0.25 * Math.random()), off: 0.05 + 0.15 * Math.random() });

    // Hi-hats
    if (h.hat) { this.hatSeed = Math.random() * 100; this.hatS = h.hat; }
    this.hat = Math.max(h.hat, this.hat * Math.exp(-dt * 13));

    // Melody: the pitch picks the bundle, which swings for as long as it sounds.
    const sg = this.string, clear = h.tone > 0.2;
    if (clear) sg.x += (0.06 + 0.88 * clamp((audio.hear.pitch - 0.22) * 1.8) - sg.x) * (1 - Math.exp(-dt * 16));
    sg.note = Math.max(clear ? h.note : 0, sg.note * Math.exp(-dt / 0.45));
    sg.amp = ease(sg.amp, Math.min(1, Math.max(sg.note, 0.6 * h.tone)), 25, 6);
    sg.ph = (sg.ph + dt * 5 * TAU) % TAU;

    // A break condenses the body; the drop throws it open into the next form.
    this.full = h.low > 0.4 ? 20 : Math.max(0, this.full - dt);
    const away = audio.musicActive && this.full > 0 ? clamp(1 - 2.2 * h.low) : 0;
    this.cond = ease(this.cond, 1 - 0.28 * away, h.drop ? 60 : 2, 0.8);
    if (h.drop) this.burstGoal = 1.4;
    // the burst swells quickly, then condenses over most of a bar
    this.burstGoal *= Math.exp(-dt * 3.2);
    this.burst += (this.burstGoal - this.burst) * (1 - Math.exp(-dt * 13));

    this.flow = (this.flow + dt * (0.045 + 0.015 * this.mid)) % 1;
    this.sway = (this.sway + dt * (0.42 + 0.1 * this.mid)) % TAU;
    this.pan = (this.pan + dt * 0.022) % 512;
    this.yaw = (this.yaw + dt * 0.16) % TAU;
    this.tilt = ((this.tilt || 0) + dt * 0.083) % TAU;
    this.dolly = ((this.dolly || 0) + dt * 0.061) % TAU;

    for (let b = 0; b < 4; b++) {
      let s = 0;
      for (let i = 0; i < 6; i++) s += audio.hear.bands[b * 6 + i] * on;
      this.harm[b] = ease(this.harm[b], 0.17 + 0.09 * s / 6, 5, 3);
    }

    // every 16 beats (or, without a beat, every 20 seconds) the next form
    const due = (this.beats >= 16 && this.held > 5) || this.held > 20 || h.drop;
    if (due && !this.morphing && this.B.tracer.row >= ROWS) {
      this.morphing = true;
      this.beats = 0;
      this.held = 0;
      this.burstGoal = Math.max(this.burstGoal, 0.7);
      this.morphTime = h.drop ? 1.2 : 5 * Math.min(1, Math.max(0.3, audio.beatInterval || 0.5));
    }
    if (this.morphing) {
      this.morph += dt / this.morphTime;
      if (this.morph >= 1) {
        [this.A, this.B] = [this.B, this.A];
        this.form = (this.form + 1) % PROGRAMME.length;
        this.B.tracer = new Tracer(PROGRAMME[(this.form + 1) % PROGRAMME.length]);
        this.morph = 0;
        this.morphing = false;
      }
    }
    const goal = PALETTES[(this.form + (this.morph > 0.2 ? 1 : 0)) % PALETTES.length];
    const g = 1 - Math.exp(-dt * 1.3);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) this.pal[i][j] += (goal[i][j] - this.pal[i][j]) * g;
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.ready(this.pLine, this.pDot, this.pHaze, this.pOut)) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0a0818');
      g.addColorStop(1, '#1a0a1c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    k.begin(w, h, 2.1e6);
    k.audio(audio, dt);

    if (!this.A) {
      this.buf = new Float32Array(N * 64 * 4);
      this.A = this._store();
      this.B = this._store();
      this.A.tracer = new Tracer(PROGRAMME[this.form]);
      this.B.tracer = new Tracer(PROGRAMME[(this.form + 1) % PROGRAMME.length]);
    }
    if (this.A.tracer.row < ROWS) this._trace(this.A, 64);
    else this._trace(this.B, 8);
    this._advance(audio, dt);

    const tier = TIERS[k.detail] || TIERS[1];
    this.more = this.more < 0 ? tier.more : this.more + (tier.more - this.more) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.more - tier.more) < 0.02) this.more = tier.more;
    let fresh = false;
    if (!this.hdr || this.hdr.W !== k.W || this.hdr.H !== k.H) {
      k.free(this.hdr);
      this.hdr = k.target(k.W, k.H);
      fresh = true;
    }
    if (!this.haze || this.haze.W !== tier.haze[0]) { // holds no state
      k.free(this.haze);
      this.haze = k.target(...tier.haze);
    }

    // orbit
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const tilt = 0.42 * Math.sin(this.tilt) + 0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
    const rot = [cy, sy * st, -sy * ct, 0, ct, st, sy, -cy * st, cy * ct];
    const dist = 2.35 + 0.4 * Math.sin(this.dolly) - 0.04;
    // the shared 8-bit fallback cannot hold HDR sums: scale into its range
    const unit = this.hdr.format === 'rgba8' ? 8 : 1;
    // a new buffer has nothing to persist: this frame carries all the light
    const keep = unit > 1 || fresh ? 0 : Math.exp(-dt * 38);
    this.frame = (this.frame + 1) % 8;
    const jx = [0.5, 0.25, 0.75, 0.125, 0.625, 0.375, 0.875, 0.0625][this.frame] - 0.5;
    const jy = [0.333, 0.667, 0.111, 0.444, 0.778, 0.222, 0.556, 0.889][this.frame] - 0.5;
    const [p0, p1, p2, hot] = this.pal;
    const res = k.H / 1080;
    const U = {
      uA: this.A, uB: this.B, uShA: this.A.tracer.sh, uShB: this.B.tracer.sh, uMorph: this.morph,
      uRot: rot, uDist: dist, uFocal: 2.05, uFocus: dist - 0.35,
      uFlow: this.flow, uSway: this.sway, uBurst: this.burst, uCond: this.cond,
      uKick: this.squash, uK: this.blows.flatMap((b) => [0.25 + 4.2 * b.t, b.t > 1.2 ? 0 : b.s * Math.exp(-b.t / 0.16)]),
      uBass: [this.stone.b + 0.15 * this.stone.idle * (1 - this.stone.b), this.stone.y, this.stone.w],
      uCut: [-Math.sin(this.cut.a), Math.cos(this.cut.a), 0.12 * this.cut.s * Math.exp(-Math.pow(this.cut.t / 0.13, 1.5)), this.cut.off],
      uTone: [this.string.x, this.string.amp, this.string.ph],
      uMid: 0.25 * this.mid, uHarm: this.harm, uJit: tier.wide ? [0, 0] : [jx, jy],
      uP0: p0, uP1: p1, uP2: p2, uHot: hot,
    };

    // the haze noise does not tile, so its pan runs out and back rather than wrapping
    const pan = Math.min(this.pan, 512 - this.pan);
    k.pass(this.pHaze, { ...U, uPan: [pan, pan * 0.5] }, this.haze);

    // fade what is there, then add this frame's particles
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fbo);
    gl.enable(gl.BLEND);
    if (keep > 0) {
      gl.blendColor(keep, keep, keep, keep);
      gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
      k.pass(this.pOut, { uHdr: this.haze, uHaze: this.haze, uUnit: 0, uHot: hot }, this.hdr);
    } else {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    const gain = (1 - keep) / unit;
    const rows = this.A.tracer.row;
    // a ribbon has its width in it
    const lineGain = gain * (tier.wide ? 0.93 : res);
    const uStep = tier.step;
    const fibres = (uGain, uVeil, uBetween, n) => {
      if (n <= 0) return;
      k.use(this.pLine, { ...U, uGain, uVeil, uBetween, uStep, uWide: tier.wide ? 1 : 0 }, this.hdr);
      if (tier.wide) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * N, n);
      else gl.drawArraysInstanced(gl.LINE_STRIP, 0, N / uStep, n);
    };
    // it picks rows from all over the form, so wait until every row is traced
    if (rows >= ROWS) fibres(lineGain * 0.5, 3.1, 0, 150);
    fibres(lineGain * (1 - 0.06 * this.more), 0, 0, rows);
    if (this.more > 0) fibres(lineGain, 0, 0.45 * this.more, rows - 1);
    const count = (n) => Math.round(n * (this.more > 0 ? 1.5 : 1) / uStep);
    // about sixty glints flare, however many are drawn
    const share = (45 + 60 * this.hatS) / (count(GLINTS) * ROWS);
    const dots = { ...U, uGain: gain, uStep, uMore: this.more, uHat: [this.hat, this.hatSeed, share, this.high] };
    k.use(this.pDot, { ...dots, uDust: 0 }, this.hdr);
    gl.drawArraysInstanced(gl.POINTS, 0, count(GLINTS), rows);
    k.use(this.pDot, { ...dots, uDust: 1, uPanD: (this.pan / 4) % 1 }, this.hdr);
    gl.drawArrays(gl.POINTS, 0, count(DUST));
    gl.disable(gl.BLEND);

    k.pass(this.pOut, { uHdr: this.hdr, uHaze: this.haze, uUnit: unit, uHot: hot, uSmooth: tier.wide ? 1 : 0 }, null);
    k.blit(ctx, w, h);
  }
}
