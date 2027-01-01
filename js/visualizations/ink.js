/**
 * Ink Storm: luminous inks colliding in deep water.
 *
 * A real-time Navier-Stokes solver. Velocity lives on a coarse grid (bicubic
 * semi-Lagrangian advection, vorticity confinement, pressure projection) and
 * carries a much finer dye field whose four channels are four separate inks,
 * so the palette can evolve without the pigments ever mixing to grey. The dye
 * is shaded as a lit volume: density gradients are normals, blurred density
 * gives soft shadows and subsurface glow, and every jet is a coloured lamp.
 *
 * Each instrument handles the ink in its own way (audio.hear):
 *   kick    a depth charge: the ink is flung aside, a torn cavity of clear
 *           water opens, and most of the ink falls back in
 *   bass    two broad rivers pour in from the sides and collide. They run for
 *           as long as the note does, at the height of its pitch
 *   snare   a slash: two thin blades race apart along one line, high up
 *   hats    short sparks of the accent ink, and a glitter on the motes
 *   melody  a fine pen that wanders across and writes the pitch as a line;
 *           every new note leaves a curling droplet at its tip
 *   drop    a double maelstrom, a huge charge and the next palette. During the
 *           break before it the water clears
 * In silence slow jets keep the water alive.
 *
 * The solver always advances in 1/60 s steps, whatever the frame rate.
 *
 * kit.detail sets the size of the grids (TIERS). When it changes, new buffers
 * are made over a few frames and the running fluid is resampled into them, so
 * the storm carries on; the extra shading and particles fade in and out.
 */
import { GLKit } from '../lib/glhost.js?v=12';

const TAU = Math.PI * 2;
const STEP = 1 / 60;
const NE = 16;       // emitters: 2 rivers, 2 blades, pen, droplet, 2 maelstroms, 8 sparks
const NK = 4;        // depth charges under way at once
const PSIDE = 128;   // PSIDE^2 suspended particles are simulated
// by kit.detail: dye, velocity and injection grids in cells, pressure
// iterations, particles drawn, parts in which the dye is traced, extra shading
const DYE_STD = 1.25e6;
const VEL_STD = 84e3;
const TIERS = [
  { dye: 0.9e6, vel: VEL_STD, ink: 180e3, iters: 17, parts: 4600, sub: 1, fine: 0 },
  { dye: DYE_STD, vel: VEL_STD, ink: 230e3, iters: 22, parts: 6400, sub: 1, fine: 0 },
  { dye: 2.5e6, vel: 105e3, ink: 340e3, iters: 26, parts: 10000, sub: 2, fine: 0.6 },
  { dye: 5e6, vel: 130e3, ink: 500e3, iters: 32, parts: 16384, sub: 3, fine: 1 },
];

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`;

// Sharp resampling: Catmull-Rom (corner taps dropped), clamped to the four
// nearest texels so that it never rings or goes negative.
const BICUBIC = `
vec4 sharp(sampler2D s, vec2 uv, vec2 res) {
  vec2 x = uv * res, c = floor(x - 0.5) + 0.5, f = x - c, px = 1.0 / res;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = (c - 1.0) * px, p3 = (c + 2.0) * px, p12 = (c + w2 / w12) * px;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec4 r = texture(s, vec2(p12.x, p0.y)) * a + texture(s, vec2(p0.x, p12.y)) * b +
           texture(s, p12) * m + texture(s, vec2(p3.x, p12.y)) * d + texture(s, vec2(p12.x, p3.y)) * e;
  r /= a + b + m + d + e;
  vec2 q = c * px;
  vec4 t0 = texture(s, q), t1 = texture(s, q + vec2(px.x, 0)), t2 = texture(s, q + vec2(0, px.y)), t3 = texture(s, q + px);
  return clamp(r, min(min(t0, t1), min(t2, t3)), max(max(t0, t1), max(t2, t3)));
}
`;

const EMIT = `
uniform vec4 uE[${NE}];  // x, y (in frame heights), radius, envelope
uniform vec4 uF[${NE}];  // velocity x, y, spin, dye rate
uniform vec2 uTail[${NE}]; // from the emitter back to where it was one frame ago
uniform float uAspect;
// from the path of an emitter: fast ones must draw a line, not dots
vec2 fromPath(vec2 p, int i) {
  vec2 d = p - uE[i].xy, t = uTail[i];
  float tt = dot(t, t);
  return tt > 0.0 ? d - t * clamp(dot(d, t) / tt, 0.0, 1.0) : d;
}
`;

// Depth charges: x, y, area pushed outwards in this step (negative: falling
// back), radius of the core (its sign: which way it curls). The flow solver would cancel a flow that starts
// from a point, so the ink itself is moved, by a map that keeps areas.
const CHARGE = `
uniform vec4 uK[${NK}];
uniform int uKn;
`;

// advect the velocity and apply the forces (z of the output is unused)
const VELOCITY = HEAD + BICUBIC + EMIT + `
uniform sampler2D uVel;
uniform vec4 uPh;
uniform float uCurl, uStir, uCurtain;
const float DT = ${STEP.toFixed(8)};
float curl(vec2 uv, vec2 e) {
  return 0.5 * (texture(uVel, uv + vec2(e.x, 0)).y - texture(uVel, uv - vec2(e.x, 0)).y
              - texture(uVel, uv + vec2(0, e.y)).x + texture(uVel, uv - vec2(0, e.y)).x);
}
void main() {
  vec2 e = 1.0 / uRes, asp = vec2(uAspect, 1.0), p = vUv * asp;
  vec2 v0 = texture(uVel, vUv).xy;
  vec2 mid = texture(uVel, vUv - 0.5 * DT * v0 / asp).xy;
  vec2 v = sharp(uVel, vUv - DT * mid / asp, uRes).xy;
  // vorticity confinement keeps the small eddies alive
  float c = curl(vUv, e);
  vec2 g = vec2(abs(curl(vUv + vec2(e.x, 0), e)) - abs(curl(vUv - vec2(e.x, 0), e)),
                abs(curl(vUv + vec2(0, e.y), e)) - abs(curl(vUv - vec2(0, e.y), e)));
  g /= length(g) + 1e-4;
  v += uCurl * DT * c * vec2(g.y, -g.x);
  // slow large-scale current
  vec2 s = vec2(
    -2.6 * sin(2.1 * p.x + uPh.x) * sin(2.6 * p.y + uPh.y) + 1.2 * cos(3.1 * p.x + 2.9 * p.y + uPh.z),
    -2.1 * cos(2.1 * p.x + uPh.x) * cos(2.6 * p.y + uPh.y) - 1.3 * cos(3.1 * p.x + 2.9 * p.y + uPh.z));
  v += (s * 0.075 * uStir - v) * 0.55 * DT;
  for (int i = 0; i < ${NE}; i++) {
    vec2 d = fromPath(p, i);
    float r = uE[i].z, q = dot(d, d) / (r * r);
    if (q > 7.0 || uE[i].w < 0.002) continue;
    float w = exp(-q) * min(1.0, uE[i].w);
    v += (uF[i].xy - v) * w * 0.32 * step(abs(uF[i].z), 0.001) * step(1e-4, dot(uF[i].xy, uF[i].xy));
    v += uF[i].z * vec2(-d.y, d.x) / r * w * DT;
  }
  // plumes rise from the floor and sink from the surface
  float wob = noise(vec2(p.x * 9.0, uPh.w * 3.0));
  float lo = exp(-vUv.y * 16.0), hi = exp(-(1.0 - vUv.y) * 16.0);
  float push = uCurtain * 0.5 * smoothstep(0.25, 0.8, wob);
  v.y += (lo - hi) * push * DT * 6.0;
  // walls
  vec2 wall = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy);
  v *= smoothstep(vec2(0.0), vec2(3.0), wall);
  if (any(isnan(v)) || any(isinf(v))) v = vec2(0.0); // never feed a bad value back
  float sp = length(v);
  v *= min(1.0, 2.6 / max(sp, 1e-4));
  o = vec4(v, c, 1.0);
}`;

const DIVERGENCE = HEAD + `
uniform sampler2D uVel;
void main() {
  vec2 e = 1.0 / uRes;
  o = vec4(0.5 * (texture(uVel, vUv + vec2(e.x, 0)).x - texture(uVel, vUv - vec2(e.x, 0)).x +
                  texture(uVel, vUv + vec2(0, e.y)).y - texture(uVel, vUv - vec2(0, e.y)).y));
}`;

const PRESSURE = HEAD + `
uniform sampler2D uP, uDiv;
uniform float uKeep;
void main() {
  vec2 e = 1.0 / uRes;
  float s = texture(uP, vUv + vec2(e.x, 0)).r + texture(uP, vUv - vec2(e.x, 0)).r +
            texture(uP, vUv + vec2(0, e.y)).r + texture(uP, vUv - vec2(0, e.y)).r;
  s = (s * uKeep - texture(uDiv, vUv).r) * 0.25;
  o = vec4(isnan(s) || isinf(s) ? 0.0 : s);
}`;

const PROJECT = HEAD + `
uniform sampler2D uP, uVel;
void main() {
  vec2 e = 1.0 / uRes;
  vec4 v = texture(uVel, vUv);
  v.xy -= 0.5 * vec2(texture(uP, vUv + vec2(e.x, 0)).r - texture(uP, vUv - vec2(e.x, 0)).r,
                     texture(uP, vUv + vec2(0, e.y)).r - texture(uP, vUv - vec2(0, e.y)).r);
  o = v;
}`;

// everything that adds ink, as a rate per second, at moderate resolution
const INJECT = HEAD + EMIT + `
uniform vec4 uI[${NE}];
uniform vec4 uPh;
uniform float uCurtain, uSeep;
uniform vec4 uRim[${NK}];  // x, y, radius, rate: ink thrown up around a charge
void main() {
  vec2 p = vUv * vec2(uAspect, 1.0);
  vec4 ink = vec4(0.0);
  for (int i = 0; i < ${NE}; i++) {
    vec2 d = fromPath(p, i);
    float r = uE[i].z, q = dot(d, d) / (r * r);
    if (q > 6.0 || uE[i].w < 0.002) continue;
    // striated nozzle: jets come out as bundles of threads, not blobs. The
    // threads run along the flow, or successive steps would print ribs
    bool jet = uF[i].z == 0.0;
    vec2 f = jet ? normalize(uF[i].xy + vec2(1e-4, 0.0)) : vec2(1.0, 0.0);
    float across = jet ? dot(d, vec2(-f.y, f.x)) : sqrt(dot(d, d));
    float n = noise(vec2(across / r * 5.0 + float(i) * 7.1, uPh.w * 40.0));
    float th = i < 8 && i != 4 ? smoothstep(0.30, 0.72, n) : 1.0;
    if (r > 0.15) { // the maelstroms of a drop are laid out as spiral arms
      float arm = sin(3.0 * atan(d.y, d.x) - sign(uF[i].z) * 9.0 * sqrt(q) + 2.0 * noise(d * 18.0));
      th = smoothstep(0.35, 0.95, arm) * smoothstep(0.0, 0.25, q);
    }
    ink += uI[i] * exp(-q * 1.3) * uE[i].w * uF[i].w * th;
  }
  for (int i = 0; i < ${NK}; i++) {
    if (uRim[i].w <= 0.0) continue;
    vec2 d = p - uRim[i].xy;
    float l = length(d);
    if (l > uRim[i].z * 1.5 + 0.12) continue;
    // a torn crown: its height and its place both wander around the hole
    vec2 c = d / max(l, 1e-4);
    float n = noise(c * 2.6 + uRim[i].xy * 40.0), m = noise(c * 7.0 + uRim[i].yx * 60.0 + l * 9.0);
    float x = (l - uRim[i].z * (0.8 + 0.45 * n)) / 0.030;
    ink.x += exp(-x * x) * uRim[i].w * smoothstep(0.25, 0.75, 0.6 * m + 0.4 * n);
  }
  // seep: faint veins of ink everywhere, so that the water is never empty
  vec2 dr = vec2(sin(uPh.w), cos(uPh.w)) * 1.7;
  vec2 q = p * 2.3 + dr;
  q += 1.3 * vec2(noise(q * 1.7 + 4.0), noise(q * 1.7 + 19.0));
  float a = noise(q * 1.9), b = noise(q * 1.9 + 31.0), c = noise(q * 1.6 + 67.0);
  float fine = 0.35 + 1.3 * noise(q * 9.0);
  ink += vec4(smoothstep(0.14, 0.0, abs(a - 0.5)), smoothstep(0.12, 0.0, abs(b - 0.5)),
              smoothstep(0.10, 0.0, abs(c - 0.5)), 0.0) * fine * uSeep;
  float wob = noise(vec2(p.x * 9.0, uPh.w * 3.0));
  float th = smoothstep(0.35, 0.75, noise(vec2(p.x * 38.0, uPh.w * 9.0))) * smoothstep(0.2, 0.7, wob);
  float lo = exp(-vUv.y * 26.0), hi = exp(-(1.0 - vUv.y) * 26.0);
  float amt = uCurtain * 1.4 * th;
  float side = smoothstep(0.2, 0.8, noise(vec2(p.x * 2.0, uPh.w * 2.0 + 9.0)));
  ink += lo * amt * vec4(1.0 - side, side, 0.0, 0.0) + hi * amt * vec4(0.0, 1.0 - side, side, 0.0);
  o = ink;
}`;

const DYE = HEAD + BICUBIC + CHARGE + `
uniform sampler2D uVel, uDye, uInk;
uniform float uDt, uAspect;
uniform int uSub;
void main() {
  // back along the flow. In a single stride, fast jets grow combed edges, which
  // a fine grid no longer blurs away: there the path is walked in uSub parts,
  // collecting fresh ink on the way
  vec2 k = uDt / float(uSub) / vec2(uAspect, 1.0), x = vUv;
  vec4 ink = vec4(0.0);
  float thin = 0.0;
  if (uKn > 0) {
    vec2 asp = vec2(uAspect, 1.0), p = x * asp, to = p;
    // so that no hole is a neat disc
    float wob = 0.45 + 0.85 * noise(p * 5.0) + 0.24 * noise(p * 19.0 + 7.0);
    for (int i = 0; i < ${NK}; i++) {
      if (i >= uKn) break;
      vec2 d = p - uK[i].xy;
      float q = 1.0 / (dot(d, d) * wob * wob + uK[i].w * uK[i].w);
      to += d * (inversesqrt(max(0.25, 1.0 + 2.0 * uK[i].z * q)) - 1.0);
      // it curls as it falls back, or it would close in a star of rays
      to += vec2(-d.y, d.x) * min(0.0, uK[i].z) * q * sign(uK[i].w) * 1.6;
      thin += 2.0 * uK[i].z * uK[i].w * uK[i].w * q * q;
    }
    x = to / asp;
  }
  for (int i = 0; i < 4; i++) {
    if (i >= uSub) break;
    ink += texture(uInk, x);
    vec2 v = texture(uVel, x).xy;
    x -= k * texture(uVel, x - 0.5 * k * v).xy;
  }
  vec4 c = max(sharp(uDye, x, uRes), 0.0) * min(exp(-thin), 1.15);
  c += ink * uDt / float(uSub);
  // fade, faster where ink has piled up, so it never fills to a flat sheet
  float tot = dot(c, vec4(1.0));
  c *= exp(-uDt * (vec4(0.72, 0.72, 0.72, 0.8) + 1.2 * max(0.0, tot - 0.9)));
  if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0);
  o = min(c, 6.0);
}`;

const BLUR = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uDir;
void main() {
  vec4 s = texture(uSrc, vUv) * 0.2;
  float w = 0.2;
  for (int i = 1; i <= 6; i++) {
    float x = float(i), g = 0.2 * exp(-x * x * 0.075);
    s += (texture(uSrc, vUv + uDir * x) + texture(uSrc, vUv - uDir * x)) * g;
    w += 2.0 * g;
  }
  o = s / w;
}`;

// carry a field over to a grid of another size
const COPY = HEAD + BICUBIC + `
uniform sampler2D uSrc;
uniform vec2 uSrcRes;
uniform float uMul, uSharp;
void main() { o = (uSharp > 0.5 ? sharp(uSrc, vUv, uSrcRes) : texture(uSrc, vUv)) * uMul; }`;

const SHADE = HEAD + BICUBIC + `
uniform sampler2D uDye, uSoft, uVel;
uniform vec2 uDyeRes, uLight;
uniform vec3 uPal[4];
uniform vec3 uDeep, uKey;
uniform vec4 uE[${NE}];
uniform vec4 uI[${NE}];
uniform vec4 uPh;
uniform float uAspect, uFine;
vec3 tint(vec4 c) {
  // sharpened weights: where inks meet, one wins, so mixtures stay saturated
  vec4 w = c * c * c + 1e-6;
  w /= dot(w, vec4(1.0));
  return w.x * uPal[0] + w.y * uPal[1] + w.z * uPal[2] + w.w * uPal[3];
}
float dens(vec2 uv) { return dot(texture(uDye, uv), vec4(1.0)); }
float height(float d) { return 1.0 - exp(-1.5 * d); }
void main() {
  vec2 uv = 0.5 + (vUv - 0.5) * 0.94;  // crop the basin walls
  vec2 asp = vec2(uAspect, 1.0), p = uv * asp;
  vec2 e = mix(1.6, 2.5, uFine) / uDyeRes;  // wider on a finer grid, or every wrinkle would stand out
  vec4 c = uFine > 0.0 ? mix(texture(uDye, uv), sharp(uDye, uv, uDyeRes), uFine) : texture(uDye, uv);
  vec4 s = texture(uSoft, uv);
  float d = dot(c, vec4(1.0)), sd = dot(s, vec4(1.0));

  // normals: crisp folds from the dye, broad roundness from the blurred dye
  vec2 g = vec2(height(dens(uv + vec2(e.x, 0))) - height(dens(uv - vec2(e.x, 0))),
                height(dens(uv + vec2(0, e.y))) - height(dens(uv - vec2(0, e.y))));
  float near = 0.0;
  if (uFine > 0.0) {
    // diagonal taps round off the grid in the normals
    float a0 = height(dens(uv + e * 0.8)), a1 = height(dens(uv - e * 0.8));
    float a2 = height(dens(uv + vec2(e.x, -e.y) * 0.8)), a3 = height(dens(uv + vec2(-e.x, e.y) * 0.8));
    g = mix(g, 0.5 * g + 0.3125 * vec2(a0 - a1 + a2 - a3, a0 - a1 - a2 + a3), uFine);
    // contact shadows: folds that stand between this point and the light
    for (int i = 1; i <= 4; i++) {
      float x = float(i);
      near += max(0.0, height(dens(uv + uLight / asp * x * 0.0022)) - height(d) - 0.03 * x);
    }
  }
  vec2 b = vec2(0.012) / asp;
  vec2 G = vec2(height(dot(texture(uSoft, uv + vec2(b.x, 0)), vec4(1.0))) - height(dot(texture(uSoft, uv - vec2(b.x, 0)), vec4(1.0))),
                height(dot(texture(uSoft, uv + vec2(0, b.y)), vec4(1.0))) - height(dot(texture(uSoft, uv - vec2(0, b.y)), vec4(1.0))));
  vec3 n = normalize(vec3(-g * uDyeRes.y * mix(0.0055, 0.0029, uFine) - G * 2.0, 1.0));

  // key light with a soft self-shadow marched through the blurred density
  vec3 L = normalize(vec3(uLight, 0.75));
  float sh = 0.0;
  for (int i = 1; i <= 4; i++) sh += dot(texture(uSoft, uv + uLight / asp * float(i) * 0.028), vec4(1.0));
  sh = exp(-0.42 * sh * (1.0 - 0.45 * height(d)));
  sh *= 1.0 - 0.32 * uFine * (1.0 - exp(-1.6 * near));
  float dif = max(dot(n, L), 0.0);
  vec3 H = normalize(L + vec3(0, 0, 1));
  float nh = max(dot(n, H), 0.0);
  float spec = pow(nh, 46.0) * 0.55 + pow(nh, 9.0) * 0.10;
  float rim = 1.0 - n.z;

  vec3 ink = tint(c), glow = tint(s);
  float T = 1.0 - exp(-3.0 * max(d - 0.13, 0.0));
  float core = smoothstep(0.05, 0.95, d);

  // deep water: a gradient, light shafts and an out-of-focus far layer of ink
  float vg = 1.0 - 0.5 * length((vUv - 0.5) * vec2(1.1, 0.9));
  // crossfaded into its own start, as the phase wraps but the noise does not
  vec2 sq = vec2(p.x * 3.2 + p.y * 1.3 + 2.0 * sin(uPh.w), uPh.w * 3.0);
  float shaft = mix(noise(sq), noise(sq - vec2(0.0, 18.849556)), smoothstep(5.0, 6.2831853, uPh.w));
  shaft = smoothstep(0.45, 1.0, shaft) * vUv.y;
  vec3 bg = uDeep * vg * (0.55 + 0.6 * shaft);
  vec2 fuv = (vec2(1.0) - vUv - 0.5) * 0.62 + 0.5 + 0.03 * vec2(sin(uPh.w * 2.0), cos(uPh.w * 3.0));
  vec4 far = texture(uDye, fuv);
  float fd = dot(far, vec4(1.0));
  bg += tint(far.yzxw) * height(fd * 0.8) * 0.13;
  bg *= mix(1.0, sh, 0.6);
  bg += glow * height(sd) * 0.07;     // light scattered out of the ink

  // the ink itself
  // thin ink is deep and saturated, thick ink burns brighter
  vec3 ramp = mix(ink * ink * 0.5 + ink * 0.10, ink * 1.9 + ink.gbr * 0.06, core);
  vec3 body = ramp * (0.08 + 1.35 * dif * sh);
  body += ink * ink * exp(-1.6 * sd) * 0.45 * core;               // thin parts transmit light
  body += glow * 0.055 * height(sd);      // subsurface
  body += ink * rim * rim * 0.55;
  vec3 lamp = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec3 q = vec3(uE[i].xy - p, 0.16);
    float r2 = dot(q, q);
    float f = uE[i].w * (i == 2 || i == 3 ? 0.012 : 0.030) / (0.02 + r2 * (1.0 + 2.0 * r2));
    vec3 lc = uI[i].x * uPal[0] + uI[i].y * uPal[1] + uI[i].z * uPal[2] + uI[i].w * uPal[3];
    lamp += lc * f * (0.25 + 0.75 * max(dot(n, q / sqrt(r2)), 0.0));
  }
  body += 0.07 * lamp + ramp * dot(lamp, vec3(0.7));
  body += mix(uKey, ink, 0.35) * spec * (0.25 + 0.75 * sh) * T * 0.82;
  body += uPal[3] * c.w * 0.7;            // the accent ink is luminous

  vec3 col = mix(bg + lamp * 0.05, body, T) * 0.96;
  // tone-map on the peak channel: highlights keep their hue
  float m = max(col.r, max(col.g, col.b));
  col *= (1.0 - exp(-1.25 * m)) / max(m, 1e-4);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.65) * 0.97;
  // the deep water is a dark, slow gradient: hide its 8-bit steps
  col += (hash(gl_FragCoord.xy) - 0.5) * uFine / 255.0;
  o = vec4(col, 1.0);
}`;

// suspended particles: x, y (uv), age 0..1, seed of the current life
const PART_STEP = HEAD + CHARGE + `
uniform sampler2D uPos, uVel;
uniform vec4 uE[${NE}];
uniform float uDt, uAspect, uSeed;
void main() {
  vec4 s = texelFetch(uPos, ivec2(gl_FragCoord.xy), 0);
  vec2 id = floor(gl_FragCoord.xy);
  vec2 v = texture(uVel, s.xy).xy;
  // those stuck where a current runs into still water live only briefly
  vec2 dir = v / (length(v) + 1e-4), to = dir * 0.015 / vec2(uAspect, 1.0);
  float jam = dot(texture(uVel, s.xy - to).xy - texture(uVel, s.xy + to).xy, dir);
  s.xy += v * uDt / vec2(uAspect, 1.0);
  for (int i = 0; i < ${NK}; i++) {
    if (i >= uKn) break;
    vec2 d = s.xy * vec2(uAspect, 1.0) - uK[i].xy;
    s.xy += d * (sqrt(max(0.25, 1.0 + 2.0 * uK[i].z / (dot(d, d) + uK[i].w * uK[i].w))) - 1.0) / vec2(uAspect, 1.0);
  }
  s.z += uDt * (0.16 + 0.35 * hash(id + 3.0) + 5.0 * smoothstep(0.1, 0.4, jam));
  if (s.z >= 1.0 || s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) {
    vec2 r = vec2(hash(id + uSeed), hash(id.yx + uSeed + 71.0));
    float k = hash(id + uSeed * 1.7 + 11.0);
    if (k < 0.55) {
      vec4 e = uE[int(floor(k / 0.55 * ${NE - 0.01}))];
      if (e.w > 0.05) r = (e.xy + (r - 0.5) * e.z * 2.0) / vec2(uAspect, 1.0);
    }
    s = vec4(clamp(r, 0.001, 0.999), 0.0, hash(id + uSeed * 0.3));
  }
  o = s;
}`;

const PART_VERT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPos, uVel;
uniform vec2 uRes;
uniform vec3 uPal[4];
uniform vec3 uKey;
uniform float uHigh, uHat, uHatSeed, uCount;
out vec2 vQ;
out vec3 vC;
void main() {
  int id = gl_InstanceID;
  vec4 s = texelFetch(uPos, ivec2(id % ${PSIDE}, id / ${PSIDE}), 0);
  vec2 q = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  float a = fract(float(id) * 0.6180339);
  vec2 v = textureLod(uVel, s.xy, 0.0).xy * uRes.y * 0.022;
  float len = length(v);
  vec2 d = len > 0.01 ? v / len : vec2(1.0, 0.0);
  float r = uRes.y / 1080.0 * (0.75 + 1.2 * a * a * a);
  // the ones past the standard number are finer
  float more = step(6400.0, float(id));
  r *= 1.0 - 0.3 * more;
  // a hi-hat lights a handful of them, others every time
  float flash = uHat * step(fract(sin(float(id) * 12.9898 + uHatSeed) * 43758.5453), 0.035);
  r *= 1.0 + 1.6 * flash;
  float L = r + min(len, uRes.y * 0.022);
  vec2 off = d * q.x * L + vec2(-d.y, d.x) * q.y * r;
  gl_Position = vec4((s.xy * 2.0 - 1.0) / 0.94 + off / uRes * 2.0, 0.0, 1.0);
  vQ = q;
  float life = s.z * (1.0 - s.z) * 4.0;
  float b = life * a * (0.4 + 1.3 * smoothstep(1.0, 0.4, fract(float(id) * 0.7548777) + 0.7 - uHigh)) * (0.4 + 1.1 * min(1.0, len / (uRes.y * 0.008)));
  b *= clamp((uCount - float(id)) / 600.0, 0.0, 1.0) * (1.0 - 0.4 * more);
  // motes pile up where a current runs into still water: a row of them there
  // looks like stitching, so they dim. Measured across 0.03 of the height
  vec2 to = d * 0.015 * vec2(uRes.y / uRes.x, 1.0);
  float jam = dot(textureLod(uVel, s.xy - to, 0.0).xy - textureLod(uVel, s.xy + to, 0.0).xy, d);
  float open = 1.0 - 0.95 * smoothstep(0.08, 0.35, jam);
  b *= open;
  b += 1.6 * flash * smoothstep(0.0, 0.1, life) * open;
  vC = mix(uPal[3], uKey, 0.35 * a + 0.4 * flash) * b;
}`;
const PART_FRAG = `#version 300 es
precision highp float;
in vec2 vQ;
in vec3 vC;
out vec4 o;
void main() {
  float f = max(0.0, 1.0 - vQ.x * vQ.x) * max(0.0, 1.0 - vQ.y * vQ.y);
  o = vec4(vC * f, 1.0);
}`;

// Linear-light colours: three body inks, a luminous accent, deep water, key light.
const PALETTES = [
  [[0.02, 0.16, 0.95], [0.00, 0.62, 0.66], [0.42, 0.05, 0.85], [1.00, 0.42, 0.06], [0.004, 0.016, 0.050], [0.75, 0.90, 1.00]],
  [[0.30, 0.04, 0.80], [0.95, 0.06, 0.36], [0.05, 0.12, 0.80], [1.00, 0.55, 0.12], [0.014, 0.007, 0.046], [1.00, 0.82, 0.88]],
  [[0.85, 0.03, 0.10], [1.00, 0.26, 0.02], [0.28, 0.02, 0.40], [0.10, 0.75, 0.95], [0.024, 0.006, 0.022], [1.00, 0.86, 0.66]],
  [[0.95, 0.38, 0.03], [0.75, 0.04, 0.22], [0.02, 0.25, 0.62], [0.30, 0.90, 0.80], [0.006, 0.014, 0.036], [1.00, 0.92, 0.74]],
  [[0.00, 0.50, 0.32], [0.02, 0.28, 0.80], [0.00, 0.66, 0.62], [1.00, 0.28, 0.20], [0.002, 0.022, 0.034], [0.80, 1.00, 0.93]],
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

export class InkStorm {
  constructor() {
    this.name = 'Ink Storm';
    this.fx = { bloom: 0.45, threshold: 0.42, knee: 0.25, vignette: 0.16 };
    this.E = new Float32Array(NE * 4);
    this.F = new Float32Array(NE * 4);
    this.I = new Float32Array(NE * 4);
    this.ph = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU];
    this.tail = new Float32Array(NE * 2);
    this.env = new Float32Array(NE);
    this.aim = new Float32Array(4);
    this.K = new Float32Array(NK * 4);    // see CHARGE
    this.rim = new Float32Array(NK * 4);
    this.kn = 0;
    this.charges = Array.from({ length: NK }, () => ({ t: 9, size: 0, x: 0, y: 0 }));
    this.chargeI = 0;
    this.sites = [[0.35, 0.47], [0.65, 0.29], [0.45, 0.28], [0.55, 0.49]].map(([x, y]) => ({ x, y, t: 9 }));
    this.site = -1;
    this.register = new Register();
    this.river = { b: 0, y: 0.3, held: 0, note: 0 };
    this.slash = { t: 9, s: 0, n: 0 };
    this.pen = { x: 0.5, y: 0.5, t: 0, e: 0 };
    this.spin = 1;
    this.hatSeed = 0;
    this.orbit = Math.random() * TAU;
    this.pal = new Float32Array(18);
    this.palT = Math.floor(Math.random() * PALETTES.length);
    this.pen.t = Math.random() * TAU;
    this.h = {};       // audio.hear, or nothing in a silent room
    this.acc = 0;
    this.glide = false;
    this.idle = 0;
    this.act = 0;      // how much is going on, 0..1, slow
    this.clear = 0;    // a break before a drop: the water clears
    this.full = 0;     // seconds of low end heard lately
    this.sparkI = 0;
    this.sparkAcc = 0;
    this.fine = -1;    // eased TIERS values; < 0: not started
    this.count = 0;
  }

  warm() {
    if (this.k) return;
    const k = (this.k = new GLKit());
    if (!k.ok) return;
    this.p = {
      vel: k.program(VELOCITY), div: k.program(DIVERGENCE), prs: k.program(PRESSURE), proj: k.program(PROJECT),
      inj: k.program(INJECT), dye: k.program(DYE), blur: k.program(BLUR), copy: k.program(COPY), shade: k.program(SHADE),
      pstep: k.program(PART_STEP), part: k.program(PART_FRAG, PART_VERT),
    };
    this.progs = Object.values(this.p);
  }

  release() {
    if (!this.T) return;
    for (const t of Object.values(this.T)) this.k.free(t);
    this.T = null;
  }

  _size(px) {
    const H = Math.round(Math.sqrt(px / this.aspect));
    return [Math.round(H * this.aspect), H];
  }

  /** Replace a pair of buffers, the first of which holds a state, by a larger
   *  or smaller pair with the same content. */
  _regrid(a, b, W, H, mul = 1, sharp = 1) {
    const { k, T } = this;
    const from = T[a];
    k.free(T[b]);
    T[b] = null;
    const to = k.target(W, H);
    k.pass(this.p.copy, { uSrc: from, uSrcRes: [from.W, from.H], uMul: mul, uSharp: sharp }, to);
    k.free(from);
    T[a] = to;
    T[b] = k.target(W, H);
  }

  // Grids follow the aspect ratio and kit.detail only, so live render-scale
  // changes keep them. Returns true when the fluid has to start from nothing.
  _alloc(w, h) {
    const { k } = this;
    const tier = TIERS[k.detail] || TIERS[1];
    // no more dye than pixels to show it on
    const dye = Math.min(tier.dye, Math.max(DYE_STD, k.W * k.H * 1.1));
    const asp = Math.max(0.4, Math.min(3.6, w / h));
    const turn = !this.T || Math.abs(asp / this.aspect - 1) >= 0.02;
    if (turn) this.aspect = asp;
    const want = { v0: this._size(tier.vel), ink: this._size(tier.ink), d0: this._size(dye) };
    if (!this.T) {
      const seed = new Float32Array(PSIDE * PSIDE * 4);
      for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
      const v = () => k.target(...want.v0), s = () => k.target(...this._size(36e3));
      this.T = {
        v0: v(), v1: v(), p0: v(), p1: v(), div: v(),
        ink: k.target(...want.ink), d0: k.target(...want.d0), d1: k.target(...want.d0), s0: s(), s1: s(), half: null,
        q0: k.floatRT ? k.target(PSIDE, PSIDE, { format: 'rgba32f', filter: 'nearest', data: seed }) : null,
        q1: k.floatRT ? k.target(PSIDE, PSIDE, { format: 'rgba32f', filter: 'nearest' }) : null,
      };
      return true;
    }
    // one kind of buffer per frame, unless the shape of the picture changed
    const T = this.T;
    const off = (t, [W, H]) => turn || Math.abs(t.H / H - 1) > 0.04;
    let done = false;
    if (off(T.d0, want.d0)) {
      this._regrid('d0', 'd1', ...want.d0);
      done = true;
    }
    if (off(T.v0, want.v0) && (turn || !done)) {
      const mul = want.v0[1] / T.p0.H; // pressure is in units of a cell
      this._regrid('v0', 'v1', ...want.v0);
      this._regrid('p0', 'p1', ...want.v0, mul, 0);
      k.free(T.div);
      T.div = k.target(...want.v0);
      done = true;
    }
    if (off(T.ink, want.ink) && (turn || !done)) {
      k.free(T.ink);
      T.ink = k.target(...want.ink);
    }
    if (turn) this._regrid('s0', 's1', ...this._size(36e3), 1, 0);
    return false;
  }

  /** The blurred dye. It is taken from the standard dye size, or its widely
   *  spaced taps would miss the finer threads and flicker. */
  _soften() {
    const { k, p, T } = this;
    const [W, H] = this._size(DYE_STD);
    let src = T.d0;
    if (src.H > H * 1.1) {
      if (!T.half || T.half.W !== W || T.half.H !== H) {
        k.free(T.half);
        T.half = k.target(W, H);
      }
      k.pass(p.copy, { uSrc: src, uSrcRes: [src.W, src.H], uMul: 1, uSharp: 0 }, T.half);
      src = T.half;
    } else if (T.half) {
      k.free(T.half);
      T.half = null;
    }
    k.pass(p.blur, { uSrc: src, uDir: [1.3 / T.s0.W, 0] }, T.s1);
    k.pass(p.blur, { uSrc: T.s1, uDir: [0, 1.3 / T.s0.H] }, T.s0);
  }

  _swap(a, b) {
    const t = this.T[a];
    this.T[a] = this.T[b];
    this.T[b] = t;
  }

  /** Set off a depth charge, `size` 1 for a firm kick. */
  _charge(size, at = null) {
    if (!at) {
      // where the ink is likely thickest: near the rivers, long undisturbed
      let best = -1;
      this.sites.forEach((q, i) => {
        if (i === this.site) return;
        q.v = Math.min(q.t, 2) - 1.5 * Math.abs(q.y - this.river.y);
        if (best < 0 || q.v > this.sites[best].v) best = i;
      });
      this.site = best;
      at = this.sites[best];
      at.t = 0;
    }
    const c = this.charges[this.chargeI = (this.chargeI + 1) % NK];
    Object.assign(c, { t: 0, size, x: at.x + (Math.random() - 0.5) * 0.04, y: at.y + (Math.random() - 0.5) * 0.04 });
  }

  /** The area (over TAU) a charge of age t has pushed aside: out at once, then
   *  three quarters of it fall back. */
  static _pushed(c) {
    const f = Math.min(1, Math.max(0, (c.t - 0.13) / 0.36));
    return 0.034 * c.size * (1 - Math.exp(-c.t / 0.05)) * (1 - 0.7 * f * f * (3 - 2 * f));
  }

  // Direct the emitters: called once per frame with the real dt.
  _music(audio, dt) {
    const ease = (p, v, up, dn = up) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const h = this.h, on = Math.min(1, 3 * (audio.presence ?? 1)); // hiss in a silent room is no music
    for (const key of HEARD) h[key] = audio.hear[key] * on;
    h.pitch = audio.hear.pitch;
    h.bassPitch = audio.hear.bassPitch;
    const { E, F, I, env, tail, aspect: A, river, slash, pen } = this;
    this.act = ease(this.act, audio.musicActive ? clamp(1.3 * Math.max(h.low, h.mid, 0.6 * h.high)) : 0, 1.2, 0.5);
    this.high = h.high;
    const act = this.act;

    // with nothing to play to, the jets breathe by themselves
    this.idle = h.kick || h.snare || h.bass > 0.3 ? 0 : this.idle + dt;
    if (this.idle > 2.6) {
      this.idle -= 2.6;
      this.idleN = (this.idleN || 0) ^ 1;
      for (const i of this.idleN ? [2, 3] : [0, 1]) {
        env[i] = 0.7;
        this.aim[i] = (Math.random() - 0.5) * 0.7;
      }
      env[6] = env[7] = 0.5;
      this.spin = -this.spin;
      this.big = 0;
    }

    const rate = 0.8 + 0.5 * act;
    const sp = [0.11, 0.083, 0.13, 0.031];
    // the first three also drive cos(3.9 ph) below: ten turns close that too
    for (let i = 0; i < 4; i++) this.ph[i] = (this.ph[i] + sp[i] * rate * dt) % (i < 3 ? TAU * 10 : TAU);
    this.orbit = (this.orbit + 0.2 * dt) % TAU;

    // `from`: the emitter has moved here from its last place, drawing a line
    const set = (i, x, y, r, e, vx, vy, sw, dye, ink, from = false) => {
      tail[i * 2] = from ? E[i * 4] - x * A : 0;
      tail[i * 2 + 1] = from ? E[i * 4 + 1] - y : 0;
      E.set([x * A, y, r, e], i * 4);
      F.set([vx, vy, sw, dye], i * 4);
      I.fill(0, i * 4, i * 4 + 4);
      I[i * 4 + ink] = 1;
    };
    const jet = (i, home, wide, r, ink) => {
      const a = this.ph[i >> 1] * 3 + i * 2.1;
      const x = home[0] + wide * Math.sin(a), y = home[1] + 0.06 * Math.cos(a * 1.3);
      const e = env[i] + 0.14 * (1 - act), dir = Math.atan2(0.5 - y, (0.5 - x) * A) + this.aim[i] + 0.25 * Math.sin(a * 2);
      const v = 0.5 + 1.5 * Math.min(1, e);
      set(i, x, y, r, e, Math.cos(dir) * v, Math.sin(dir) * v, 0, 13, ink);
    };
    for (let i = 0; i < 4; i++) env[i] *= Math.exp(-dt * 5);

    // Kick: depth charges.
    for (const q of this.sites) q.t += dt;
    if (h.kick) this._charge((0.45 + 0.6 * h.kick) * (this.charges[this.chargeI].t < 0.25 ? 0.6 : 1));
    if (h.drop) this._charge(1.8, { x: 0.5, y: 0.46 });
    this.kn = 0;
    this.rim.fill(0);
    this.charges.forEach((c, i) => {
      if (c.t > 0.5) return;
      const was = InkStorm._pushed(c);
      const crown = c.t < 0.1 ? 1 : 0;
      c.t += dt;
      const now = InkStorm._pushed(c);
      // a wide core on the way back: the water closes as a whole, not into a point
      const a = (now > was ? 0.06 : 0.17) * Math.sqrt(Math.max(1, c.size)) * (i & 1 ? 1 : -1);
      this.K.set([c.x * A, c.y, now - was, a], this.kn++ * 4);
      // the same amount of ink whatever the frame rate
      this.rim.set([c.x * A, c.y, Math.sqrt(2 * now + 1e-6), crown * 1.05 * Math.min(1.3, c.size) / Math.max(0.1, dt)], i * 4);
    });

    // Bass: the rivers. Drums also shake the bass bands, so they hold meanwhile.
    const plain = h.kickEnv < 0.28 && h.snareEnv < 0.2;
    const b = clamp((h.bass - 0.12) * 1.5);
    if (plain) river.b = ease(river.b, b, 14, 5);
    const bp = this.register.step(h.bassPitch, h.bass > 0.2 && plain, dt);
    river.y = ease(river.y, 0.17 + 0.62 * bp, 12);
    river.held += dt;
    if (river.b < 0.1 || Math.abs(bp - river.note) > 0.2) { river.held = 0; river.note = bp; }
    if (river.b > 0.1 || this.idle < 1) {
      // a long note runs clearer, or it would fill the basin to a flat sheet
      const dye = 9 * (0.35 + 0.65 * Math.exp(-river.held / 0.5)), v = 0.9 + 1.3 * river.b;
      for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1;
        set(i, 0.5 - s * 0.44, river.y + s * 0.04, 0.075, river.b, s * v, -s * 0.1 + 0.12 * Math.sin(this.ph[i] * 9), 0, dye, i ? 1 : 0);
      }
    } else {
      jet(0, [0.07, 0.24], 0.03, 0.055, 0);
      jet(1, [0.93, 0.76], 0.03, 0.055, 1);
    }

    // Snare: two blades race apart from one point.
    slash.t += dt;
    if (h.snare) {
      slash.n ^= 1;
      const a = (slash.n ? 1 : -1) * (0.30 + 0.14 * Math.random());
      Object.assign(slash, { t: 0, s: h.snare, x: 0.5 + (Math.random() - 0.5) * 0.12, y: 0.70 + 0.05 * Math.random(), a });
    }
    if (slash.t < 0.15 + dt) {
      const at = Math.min(slash.t, 0.15) * 3.6, c = Math.cos(slash.a), q = Math.sin(slash.a);
      const start = slash.t === 0;
      for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1;
        // per length, not per second: each place is passed over once
        set(2 + i, slash.x + s * c * at / A, slash.y + s * q * at, 0.026 * (1 - 0.45 * at / 0.54), start || slash.t > 0.15 ? 0 : 0.6 + 0.4 * slash.s,
          s * c * 2.2, s * q * 2.2, 0, 1.15 / (dt + 0.011), 2, !start);
        I[(2 + i) * 4 + 3] = 0.45;
      }
    } else if (this.idle > 1) {
      jet(2, [0.40, 0.07], 0.16, 0.042, 2);
      jet(3, [0.60, 0.93], 0.16, 0.042, 0);
    } else env[2] = env[3] = E[2 * 4 + 3] = E[3 * 4 + 3] = 0;

    // Melody: the pen, and a droplet for each new note.
    pen.t = (pen.t + dt * TAU / 11) % TAU;
    // back and forth at an even pace: where it dwelt, the line would be a blot
    const px = 0.5 + 0.30 * Math.asin(0.96 * Math.sin(pen.t)), py = 0.2 + 0.65 * clamp((h.pitch - 0.25) * 1.9);
    const was = pen.y, down = h.tone > 0.25;
    pen.y = pen.e > 0.02 ? ease(pen.y, py, 14) : py;
    pen.e = ease(pen.e, down ? 0.5 + 0.5 * h.tone : 0, 14, 8);
    // the ink is per length of line here as well
    const flat = 0.30 * 0.96 * Math.cos(pen.t) / Math.sqrt(1 - (0.96 * Math.sin(pen.t)) ** 2) * TAU / 11 * A, rise = Math.max(-1.2, Math.min(1.2, (pen.y - was) / Math.max(dt, 0.004)));
    const go = Math.hypot(flat, rise) + 1e-4;
    set(4, px, pen.y, 0.026, pen.e < 0.02 ? 0 : pen.e, flat / go * 0.15, rise / go * 0.15, 0, 1.15 / (dt + 0.052 / go),
      h.pitch > 0.5 ? 2 : 1, pen.e > 0.1);
    I[4 * 4 + 3] = 0.6;
    env[5] *= Math.exp(-dt / 0.35);
    if (h.note && down) {
      env[5] = 0.6 + 0.4 * h.note;
      // it falls off to the side, clear of the line
      this.dropS = -(this.dropS || 1);
      this.dropX = px; this.dropY = pen.y + 0.09 * this.dropS;
    }
    set(5, this.dropX || 0.5, this.dropY || 0.5, 0.044, env[5] < 0.02 ? 0 : env[5], 0, 0, 9 * (this.dropS || 1), 8, h.pitch > 0.5 ? 1 : 2);

    // Drop: a double maelstrom. In silence it turns small and slow instead.
    if (h.drop) { this.big = 1; env[6] = env[7] = 1; }
    for (let i = 6; i < 8; i++) {
      env[i] *= Math.exp(-dt / (this.big ? 0.5 : 0.35));
      const s = i === 6 ? 1 : -1;
      const x = 0.5 - s * 0.21 + 0.05 * Math.cos(this.orbit), y = 0.5 + s * 0.08 + 0.05 * Math.sin(this.orbit);
      set(i, x, y, this.big ? 0.17 : 0.11, env[i] < 0.02 ? 0 : env[i], 0, 0, (this.big ? 7 : 11) * s * this.spin, this.big ? 7 : 2.6, i === 6 ? 1 : 2);
    }
    // the low end has left: clear the water for its return
    this.full = h.low > 0.4 ? 20 : Math.max(0, this.full - dt);
    this.clear = ease(this.clear, audio.musicActive && this.full > 0 ? clamp(1 - h.low * 2.2) : 0, 1, 2);

    // Hi-hats: short thin threads of the accent ink anywhere in frame.
    if (h.hat) {
      this.sparkAcc = Math.min(6, this.sparkAcc + 1.5 + 3.5 * h.hat);
      this.hatSeed = Math.random() * 100;
    }
    this.hat = Math.max(h.hat, (this.hat || 0) * Math.exp(-dt * 11));
    this.sparkAcc += dt * (0.5 + 5 * h.high);
    for (let i = 8; i < NE; i++) {
      env[i] *= Math.exp(-dt * 7);
      const dx = F[i * 4] * dt * 0.8, dy = F[i * 4 + 1] * dt * 0.8;
      E[i * 4 + 3] = env[i] < 0.02 ? 0 : env[i];
      E[i * 4] += dx;
      E[i * 4 + 1] += dy;
      tail[i * 2] = -dx;
      tail[i * 2 + 1] = -dy;
    }
    while (this.sparkAcc > 1) { // several per frame when frames are long
      this.sparkAcc -= 1;
      const i = 8 + (this.sparkI = (this.sparkI + 1) % 8);
      const a = Math.random() * TAU;
      env[i] = 1;
      set(i, 0.06 + 0.88 * Math.random(), 0.1 + 0.8 * Math.random(), 0.006 + 0.005 * Math.random(), 1,
        Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0, 12, 3);
    }

    // palette: hold, then glide to the next
    if (h.drop) this.glide = true;
    const from = Math.floor(this.palT);
    if (this.glide) this.palT = Math.max(this.palT, from + 0.6) + dt * 0.4 / 1.5; // the glide is 0.6..1
    else this.palT += dt * 0.04;
    if (this.palT >= from + 1) { this.palT = from + 1; this.glide = false; }
    this.palT %= PALETTES.length;
    const n = Math.floor(this.palT);
    const f = Math.max(0, (this.palT - n - 0.6) / 0.4);
    const g = f * f * (3 - 2 * f);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      this.pal[i * 3 + j] = PALETTES[n][i][j] * (1 - g) + PALETTES[(n + 1) % PALETTES.length][i][j] * g;
    }
  }

  _solve() {
    const { k, p, E, F, act } = this;
    const T = this.T;
    const { iters } = TIERS[k.detail] || TIERS[1];
    // the curl is measured per cell: about the same swirl on any grid
    const cells = Math.pow(T.v0.W * T.v0.H / VEL_STD, 0.25);
    k.pass(p.vel, {
      uVel: T.v0, uE: E, uF: F, uTail: this.tail, uAspect: this.aspect, uPh: this.ph, uCurl: (4.5 + 3 * act) * cells,
      uStir: 1.0 + 0.5 * act, uCurtain: this.curtain,
    }, T.v1);
    this._swap('v0', 'v1');
    k.pass(p.div, { uVel: T.v0 }, T.div);
    for (let i = 0; i < iters; i++) {
      k.pass(p.prs, { uP: T.p0, uDiv: T.div, uKeep: i ? 1 : 0.9 }, T.p1);
      this._swap('p0', 'p1');
    }
    k.pass(p.proj, { uP: T.p0, uVel: T.v0 }, T.v1);
    this._swap('v0', 'v1');
  }

  _ink(dt) {
    const { k, p, E, F, I, ph, aspect: uAspect } = this;
    const T = this.T;
    k.pass(p.inj, { uE: E, uF: F, uI: I, uTail: this.tail, uRim: this.rim, uAspect, uPh: ph, uCurtain: this.curtain, uSeep: (0.36 - 0.10 * this.act) * (1 - 0.7 * this.clear) }, T.ink);
    k.pass(p.dye, { uVel: T.v0, uDye: T.d0, uInk: T.ink, uK: this.K, uKn: this.kn, uDt: dt, uAspect, uSub: (TIERS[k.detail] || TIERS[1]).sub }, T.d1);
    this._swap('d0', 'd1');
    if (T.q0) {
      k.pass(p.pstep, { uPos: T.q0, uVel: T.v0, uK: this.K, uKn: this.kn, uE: E, uDt: dt, uAspect, uSeed: Math.floor(Math.random() * 900) }, T.q1);
      this._swap('q0', 'q1');
    }
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.halfRT || !k.ready(...this.progs)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0a1430');
      g.addColorStop(1, '#05060f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0, dt || 0));
    k.begin(w, h, 1.9e6);
    const fresh = this._alloc(w, h);
    k.audio(audio, dt);
    this._music(audio, dt);
    this.curtain = (0.6 + 0.25 * this.h.mid) * (1 - 0.6 * this.clear);

    if (fresh) {
      // start mid-storm rather than from empty water
      for (let i = 0; i < 14; i++) {
        this._solve();
        this._ink(0.09);
      }
    }
    this.acc = Math.min(this.acc + dt, STEP * 3.5);
    const n = Math.floor(this.acc / STEP + 1e-3);
    this.acc = Math.max(0, this.acc - n * STEP);
    for (let i = 0; i < n; i++) this._solve();
    const { p } = this;
    const T = this.T;
    if (n) this._ink(n * STEP);
    if (n || fresh) this._soften();

    // extra shading and particles come and go gradually
    const tier = TIERS[k.detail] || TIERS[1];
    const g = this.fine < 0 ? 1 : 1 - Math.exp(-dt * 5);
    this.fine = Math.max(0, this.fine) + (tier.fine - Math.max(0, this.fine)) * g;
    if (Math.abs(this.fine - tier.fine) < 0.01) this.fine = tier.fine;
    this.count += (tier.parts - this.count) * g;
    if (Math.abs(this.count - tier.parts) < 20) this.count = tier.parts;

    const la = 2.1 + 0.6 * Math.sin(this.ph[3] * 2);
    const uPal = this.pal.subarray(0, 12);
    const uKey = this.pal.subarray(15, 18);
    k.pass(p.shade, {
      uDye: T.d0, uSoft: T.s0, uDyeRes: [T.d0.W, T.d0.H], uLight: [Math.cos(la), Math.sin(la)],
      uPal, uDeep: this.pal.subarray(12, 15), uKey, uE: this.E, uI: this.I, uPh: this.ph,
      uAspect: this.aspect, uFine: this.fine,
    });
    if (T.q0) {
      const gl = k.gl;
      k.use(p.part, { uPos: T.q0, uVel: T.v0, uPal, uKey, uHigh: this.high, uHat: this.hat, uHatSeed: this.hatSeed, uCount: this.count >= PSIDE * PSIDE ? 1e6 : this.count + 300 });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(PSIDE * PSIDE, Math.ceil(this.count + 300)));
      gl.disable(gl.BLEND);
    }
    k.blit(ctx, w, h);
  }
}
