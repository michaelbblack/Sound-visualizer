/**
 * Ink Storm: luminous inks colliding in deep water.
 *
 * A real-time Navier-Stokes solver. Velocity lives on a coarse grid (bicubic
 * semi-Lagrangian advection, vorticity confinement, pressure projection) and
 * carries a much finer dye field whose four channels are four separate inks,
 * so the palette can evolve without the pigments ever mixing to grey. Pairs of
 * jets across the frame fire at each other on the beat, a pair of large
 * vortices leans on the bass, a curtain of plumes along the top and bottom
 * follows the spectrum, and treble throws out fine sparks. The dye is shaded
 * as a lit volume: density gradients are normals, blurred density gives soft
 * shadows and subsurface glow, and every jet is a coloured lamp.
 *
 * The solver always advances in 1/60 s steps, whatever the frame rate.
 */
import { GLKit } from '../lib/glhost.js?v=5';

const TAU = Math.PI * 2;
const STEP = 1 / 60;
const NE = 16;       // emitters: 6 jets, 2 vortices, 8 sparks
const PSIDE = 80;    // PSIDE^2 suspended particles
const PRESSURE_ITERS = 22;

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
uniform float uAspect;
uniform sampler2D uAudio;
// spectrum curtain: bass in the middle, highs toward the sides
float band(float x) { return texture(uAudio, vec2(0.015 + 0.8 * abs(x - 0.5) * 2.0, 0.25)).r; }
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
    vec2 d = p - uE[i].xy;
    float r = uE[i].z, q = dot(d, d) / (r * r);
    if (q > 7.0 || uE[i].w < 0.002) continue;
    float w = exp(-q) * min(1.0, uE[i].w);
    v += (uF[i].xy - v) * w * 0.32 * step(abs(uF[i].z), 0.001);
    v += uF[i].z * vec2(-d.y, d.x) / r * w * DT;
  }
  // plumes rise from the floor and sink from the surface with the spectrum
  float b = band(vUv.x), wob = noise(vec2(p.x * 9.0, uPh.w * 3.0));
  float lo = exp(-vUv.y * 16.0), hi = exp(-(1.0 - vUv.y) * 16.0);
  float push = uCurtain * (0.12 + 1.5 * b * b) * smoothstep(0.25, 0.8, wob);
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
void main() {
  vec2 p = vUv * vec2(uAspect, 1.0);
  vec4 ink = vec4(0.0);
  for (int i = 0; i < ${NE}; i++) {
    vec2 d = p - uE[i].xy;
    float r = uE[i].z, q = dot(d, d) / (r * r);
    if (q > 6.0 || uE[i].w < 0.002) continue;
    // striated nozzle: jets come out as bundles of threads, not blobs. The
    // threads run along the flow, or successive steps would print ribs
    vec2 f = i < 6 ? normalize(uF[i].xy + vec2(1e-4, 0.0)) : vec2(1.0, 0.0);
    float across = i < 6 ? dot(d, vec2(-f.y, f.x)) : sqrt(dot(d, d));
    float n = noise(vec2(across / r * 5.0 + float(i) * 7.1, uPh.w * 40.0));
    float th = i < 8 ? smoothstep(0.30, 0.72, n) : 1.0;
    ink += uI[i] * exp(-q * 1.3) * uE[i].w * uF[i].w * th;
  }
  // seep: faint veins of ink everywhere, so that the water is never empty
  vec2 dr = vec2(sin(uPh.w), cos(uPh.w)) * 1.7;
  vec2 q = p * 2.3 + dr;
  q += 1.3 * vec2(noise(q * 1.7 + 4.0), noise(q * 1.7 + 19.0));
  float a = noise(q * 1.9), b = noise(q * 1.9 + 31.0), c = noise(q * 1.6 + 67.0);
  float fine = 0.35 + 1.3 * noise(q * 9.0);
  ink += vec4(smoothstep(0.14, 0.0, abs(a - 0.5)), smoothstep(0.12, 0.0, abs(b - 0.5)),
              smoothstep(0.10, 0.0, abs(c - 0.5)), 0.0) * fine * uSeep;
  float s = band(vUv.x), wob = noise(vec2(p.x * 9.0, uPh.w * 3.0));
  float th = smoothstep(0.35, 0.75, noise(vec2(p.x * 38.0, uPh.w * 9.0))) * smoothstep(0.2, 0.7, wob);
  float lo = exp(-vUv.y * 26.0), hi = exp(-(1.0 - vUv.y) * 26.0);
  float amt = uCurtain * (0.25 + 7.0 * s * s) * th;
  float side = smoothstep(0.2, 0.8, noise(vec2(p.x * 2.0, uPh.w * 2.0 + 9.0)));
  ink += lo * amt * vec4(1.0 - side, side, 0.0, 0.0) + hi * amt * vec4(0.0, 1.0 - side, side, 0.0);
  o = ink;
}`;

const DYE = HEAD + BICUBIC + `
uniform sampler2D uVel, uDye, uInk;
uniform float uDt, uAspect;
void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 v = texture(uVel, vUv).xy;
  v = texture(uVel, vUv - 0.5 * uDt * v / asp).xy;
  vec4 c = max(sharp(uDye, vUv - uDt * v / asp, uRes), 0.0);
  c += texture(uInk, vUv) * uDt;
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

const SHADE = HEAD + `
uniform sampler2D uDye, uSoft, uVel;
uniform vec2 uDyeRes, uLight;
uniform vec3 uPal[4];
uniform vec3 uDeep, uKey;
uniform vec4 uE[${NE}];
uniform vec4 uI[${NE}];
uniform vec4 uPh;
uniform float uAspect, uPulse, uLevel;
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
  vec2 e = 1.6 / uDyeRes;
  vec4 c = texture(uDye, uv);
  vec4 s = texture(uSoft, uv);
  float d = dot(c, vec4(1.0)), sd = dot(s, vec4(1.0));

  // normals: crisp folds from the dye, broad roundness from the blurred dye
  vec2 g = vec2(height(dens(uv + vec2(e.x, 0))) - height(dens(uv - vec2(e.x, 0))),
                height(dens(uv + vec2(0, e.y))) - height(dens(uv - vec2(0, e.y))));
  vec2 b = vec2(0.012) / asp;
  vec2 G = vec2(height(dot(texture(uSoft, uv + vec2(b.x, 0)), vec4(1.0))) - height(dot(texture(uSoft, uv - vec2(b.x, 0)), vec4(1.0))),
                height(dot(texture(uSoft, uv + vec2(0, b.y)), vec4(1.0))) - height(dot(texture(uSoft, uv - vec2(0, b.y)), vec4(1.0))));
  vec3 n = normalize(vec3(-g * uDyeRes.y * 0.0055 - G * 2.0, 1.0));

  // key light with a soft self-shadow marched through the blurred density
  vec3 L = normalize(vec3(uLight, 0.75));
  float sh = 0.0;
  for (int i = 1; i <= 4; i++) sh += dot(texture(uSoft, uv + uLight / asp * float(i) * 0.028), vec4(1.0));
  sh = exp(-0.42 * sh * (1.0 - 0.45 * height(d)));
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
  bg += glow * height(sd) * (0.055 + 0.06 * uPulse);     // light scattered out of the ink

  // the ink itself
  // thin ink is deep and saturated, thick ink burns brighter
  vec3 ramp = mix(ink * ink * 0.5 + ink * 0.10, ink * 1.9 + ink.gbr * 0.06, core);
  vec3 body = ramp * (0.08 + 1.35 * dif * sh);
  body += ink * ink * exp(-1.6 * sd) * 0.45 * core;               // thin parts transmit light
  body += glow * (0.03 + 0.10 * uPulse) * height(sd);      // subsurface
  body += ink * rim * rim * 0.55;
  vec3 lamp = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec3 q = vec3(uE[i].xy - p, 0.16);
    float r2 = dot(q, q);
    float f = uE[i].w * 0.030 / (0.02 + r2 * (1.0 + 2.0 * r2));
    vec3 lc = uI[i].x * uPal[0] + uI[i].y * uPal[1] + uI[i].z * uPal[2] + uI[i].w * uPal[3];
    lamp += lc * f * (0.25 + 0.75 * max(dot(n, q / sqrt(r2)), 0.0));
  }
  body += 0.07 * lamp + ramp * dot(lamp, vec3(0.7));
  body += mix(uKey, ink, 0.35) * spec * (0.25 + 0.75 * sh) * T * (0.7 + 0.5 * uPulse);
  body += uPal[3] * c.w * (0.5 + 0.8 * uPulse);            // the accent ink is luminous

  vec3 col = mix(bg + lamp * 0.05, body, T) * (0.92 + 0.22 * uPulse + 0.2 * uLevel);
  // tone-map on the peak channel: highlights keep their hue
  float m = max(col.r, max(col.g, col.b));
  col *= (1.0 - exp(-1.25 * m)) / max(m, 1e-4);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.65) * 0.97;
  o = vec4(col, 1.0);
}`;

// suspended particles: x, y (uv), age 0..1, seed of the current life
const PART_STEP = HEAD + `
uniform sampler2D uPos, uVel;
uniform vec4 uE[${NE}];
uniform float uDt, uAspect, uSeed;
void main() {
  vec4 s = texelFetch(uPos, ivec2(gl_FragCoord.xy), 0);
  vec2 id = floor(gl_FragCoord.xy);
  s.xy += texture(uVel, s.xy).xy * uDt / vec2(uAspect, 1.0);
  s.z += uDt * (0.16 + 0.35 * hash(id + 3.0));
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
uniform sampler2D uPos, uVel, uAudio;
uniform vec2 uRes;
uniform vec3 uPal[4];
uniform vec3 uKey;
uniform float uTreb, uPulse;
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
  float L = r + min(len, uRes.y * 0.022);
  vec2 off = d * q.x * L + vec2(-d.y, d.x) * q.y * r;
  gl_Position = vec4((s.xy * 2.0 - 1.0) / 0.94 + off / uRes * 2.0, 0.0, 1.0);
  vQ = q;
  float e = textureLod(uAudio, vec2(0.35 + 0.6 * a, 0.25), 0.0).r;
  float life = s.z * (1.0 - s.z) * 4.0;
  float b = life * a * (0.22 + 2.6 * e * e + 0.8 * uTreb) * (0.4 + 1.1 * min(1.0, len / (uRes.y * 0.008)));
  vC = mix(uPal[3], uKey, 0.35 * a) * b;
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

export class InkStorm {
  constructor() {
    this.name = 'Ink Storm';
    this.fx = { bloom: 0.45, threshold: 0.42, knee: 0.25, vignette: 0.16 };
    this.E = new Float32Array(NE * 4);
    this.F = new Float32Array(NE * 4);
    this.I = new Float32Array(NE * 4);
    this.ph = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU];
    this.env = new Float32Array(NE);
    this.aim = new Float32Array(6);
    this.orbit = Math.random() * TAU;
    this.pal = new Float32Array(18);
    this.palT = Math.floor(Math.random() * PALETTES.length);
    this.acc = 0;
    this.beats = 0;
    this.idle = 0;
    this.pulse = this.bass = this.mid = this.treb = this.level = 0;
    this.sparkI = 0;
    this.sparkAcc = 0;
  }

  warm() {
    if (this.k) return;
    const k = (this.k = new GLKit());
    if (!k.ok) return;
    this.p = {
      vel: k.program(VELOCITY), div: k.program(DIVERGENCE), prs: k.program(PRESSURE), proj: k.program(PROJECT),
      inj: k.program(INJECT), dye: k.program(DYE), blur: k.program(BLUR), shade: k.program(SHADE),
      pstep: k.program(PART_STEP), part: k.program(PART_FRAG, PART_VERT),
    };
    this.progs = Object.values(this.p);
  }

  release() {
    if (!this.T) return;
    for (const t of Object.values(this.T)) this.k.free(t);
    this.T = null;
  }

  // Grids follow the aspect ratio only, so live render-scale changes keep the fluid.
  _alloc(w, h) {
    const asp = Math.max(0.4, Math.min(3.6, w / h));
    if (this.T && Math.abs(asp / this.aspect - 1) < 0.02) return false;
    this.release();
    this.aspect = asp;
    const k = this.k;
    const size = (px) => {
      const H = Math.round(Math.sqrt(px / asp));
      return [Math.round(H * asp), H];
    };
    const [vw, vh] = size(84e3);
    const [iw, ih] = size(230e3);
    const [dw, dh] = size(1.25e6);
    const [sw, sh] = size(36e3);
    const seed = new Float32Array(PSIDE * PSIDE * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    this.T = {
      v0: k.target(vw, vh), v1: k.target(vw, vh), p0: k.target(vw, vh), p1: k.target(vw, vh), div: k.target(vw, vh),
      ink: k.target(iw, ih), d0: k.target(dw, dh), d1: k.target(dw, dh), s0: k.target(sw, sh), s1: k.target(sw, sh),
      q0: k.floatRT ? k.target(PSIDE, PSIDE, { format: 'rgba32f', filter: 'nearest', data: seed }) : null,
      q1: k.floatRT ? k.target(PSIDE, PSIDE, { format: 'rgba32f', filter: 'nearest' }) : null,
    };
    return true;
  }

  _swap(a, b) {
    const t = this.T[a];
    this.T[a] = this.T[b];
    this.T[b] = t;
  }

  _fire(pair, power) {
    this.env[pair * 2] = Math.max(this.env[pair * 2], power);
    this.env[pair * 2 + 1] = Math.max(this.env[pair * 2 + 1], power);
    this.aim[pair * 2] = (Math.random() - 0.5) * 0.7;
    this.aim[pair * 2 + 1] = (Math.random() - 0.5) * 0.7;
  }

  // Direct the emitters: called once per frame with the real dt.
  _music(audio, dt) {
    const ease = (p, v, up, dn) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    this.bass = ease(this.bass, audio.bass || 0, 20, 5);
    this.mid = ease(this.mid, audio.mid || 0, 16, 4);
    this.treb = ease(this.treb, audio.treb || 0, 20, 6);
    this.level = ease(this.level, audio.level || 0, 8, 2);
    this.pulse = ease(this.pulse, audio.beatPulse || 0, 30, 7);
    const live = Math.min(1, this.level * 5);

    if (audio.beat) {
      this.beats++;
      this.idle = 0;
      this._fire(this.beats % 3, 0.75 + 0.5 * Math.min(1, this.bass * 1.4));
      if (this.beats % 8 === 0) this._fire((this.beats + 1) % 3, 1);
      this.env[6] = this.env[7] = 1;
    }
    // without a beat the jets breathe by themselves
    this.idle += dt;
    if (this.idle > 2.6) {
      this.idle = 0;
      this.idleN = ((this.idleN || 0) + 1) % 3;
      this._fire(this.idleN, 0.7);
      this.env[6] = this.env[7] = 0.5;
    }

    const rate = 0.6 + 0.9 * live;
    const sp = [0.11, 0.083, 0.13, 0.031];
    // the first three also drive cos(3.9 ph) below: ten turns close that too
    for (let i = 0; i < 4; i++) this.ph[i] = (this.ph[i] + sp[i] * rate * dt) % (i < 3 ? TAU * 10 : TAU);
    this.orbit = (this.orbit + (0.10 + 0.5 * this.bass) * dt) % TAU;

    const { E, F, I, env, aspect: A } = this;
    const bi = Math.min(1, Math.max(0.3, audio.beatInterval || 0.5));
    const set = (i, x, y, r, e, vx, vy, sw, dye, ink) => {
      E.set([x * A, y, r, e], i * 4);
      F.set([vx, vy, sw, dye], i * 4);
      I.fill(0, i * 4, i * 4 + 4);
      I[i * 4 + ink] = 1;
    };
    // three pairs of jets facing each other: bass, low mids, high mids
    const home = [[0.07, 0.24], [0.93, 0.76], [0.08, 0.80], [0.92, 0.20], [0.40, 0.07], [0.60, 0.93]];
    const bands = [this.bass, this.mid * 1.3, this.treb * 1.8];
    for (let i = 0; i < 6; i++) {
      const pr = i >> 1;
      env[i] *= Math.exp(-dt * (2.6 / bi));
      const a = this.ph[pr] * 3 + i * 2.1;
      const wide = pr === 2 ? 0.16 : 0.03;
      const x = home[i][0] + wide * Math.sin(a);
      const y = home[i][1] + (pr === 2 ? 0.02 : 0.10) * Math.cos(a * 1.3);
      const b = Math.min(1, bands[pr]);
      const e = Math.min(1.25, env[i] + 0.25 * b + 0.14 * (1 - live));
      const dir = Math.atan2(0.5 - y, (0.5 - x) * A) + this.aim[i] + 0.25 * Math.sin(a * 2);
      const v = 0.5 + 1.5 * Math.min(1, e);
      set(i, x, y, [0.052, 0.040, 0.036][pr] * (0.8 + 0.5 * b), e, Math.cos(dir) * v, Math.sin(dir) * v, 0,
        [13, 14, 14][pr], [0, 1, 2, 0, 1, 2][i]);
    }
    // the bass vortices: a counter-rotating pair that lands somewhere new on
    // every beat, so that none of them winds the ink into a flat disc
    const spot = [[0.30, 0.62], [0.24, 0.36], [0.40, 0.44], [0.16, 0.60], [0.34, 0.30]][this.beats % 5];
    for (let i = 6; i < 8; i++) {
      env[i] *= Math.exp(-dt * (2.4 / bi));
      const s = i === 6 ? 1 : -1;
      const x = 0.5 - s * (0.5 - spot[0]) + 0.05 * Math.cos(this.orbit);
      const y = 0.5 + s * (spot[1] - 0.5) + 0.05 * Math.sin(this.orbit);
      const e = Math.min(1, env[i] * (0.4 + 0.9 * this.bass));
      set(i, x, y, 0.10, e, 0, 0, 15 * (this.beats & 1 ? s : -s), 2.6, (this.beats + i) % 3);
    }
    // treble sparks: short thin threads of the accent ink anywhere in frame
    this.sparkAcc += dt * (0.5 + 26 * this.treb);
    while (this.sparkAcc > 1) { // several per frame when frames are long
      this.sparkAcc -= 1;
      const i = 8 + (this.sparkI = (this.sparkI + 1) % 8);
      const a = Math.random() * TAU;
      env[i] = 1;
      set(i, 0.06 + 0.88 * Math.random(), 0.1 + 0.8 * Math.random(), 0.006 + 0.005 * Math.random(), 1,
        Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0, 10, 3);
    }
    for (let i = 8; i < NE; i++) {
      env[i] *= Math.exp(-dt * 7);
      E[i * 4 + 3] = env[i] < 0.02 ? 0 : env[i];
      E[i * 4] += F[i * 4] * dt * 0.8;
      E[i * 4 + 1] += F[i * 4 + 1] * dt * 0.8;
    }

    // palette: hold, then glide to the next
    this.palT = (this.palT + dt * 0.04) % PALETTES.length;
    const n = Math.floor(this.palT);
    const f = Math.max(0, (this.palT - n - 0.6) / 0.4);
    const g = f * f * (3 - 2 * f);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      this.pal[i * 3 + j] = PALETTES[n][i][j] * (1 - g) + PALETTES[(n + 1) % PALETTES.length][i][j] * g;
    }
  }

  _solve(live) {
    const { k, p, E, F } = this;
    const T = this.T;
    k.pass(p.vel, {
      uVel: T.v0, uE: E, uF: F, uAspect: this.aspect, uPh: this.ph, uCurl: 2 + 7 * live,
      uStir: 0.9 + 0.8 * live, uCurtain: 0.35 + live,
    }, T.v1);
    this._swap('v0', 'v1');
    k.pass(p.div, { uVel: T.v0 }, T.div);
    for (let i = 0; i < PRESSURE_ITERS; i++) {
      k.pass(p.prs, { uP: T.p0, uDiv: T.div, uKeep: i ? 1 : 0.9 }, T.p1);
      this._swap('p0', 'p1');
    }
    k.pass(p.proj, { uP: T.p0, uVel: T.v0 }, T.v1);
    this._swap('v0', 'v1');
  }

  _ink(dt, live) {
    const { k, p, E, F, I, ph, aspect: uAspect } = this;
    const T = this.T;
    k.pass(p.inj, { uE: E, uF: F, uI: I, uAspect, uPh: ph, uCurtain: 0.35 + live, uSeep: 0.42 - 0.26 * live }, T.ink);
    k.pass(p.dye, { uVel: T.v0, uDye: T.d0, uInk: T.ink, uDt: dt, uAspect }, T.d1);
    this._swap('d0', 'd1');
    if (T.q0) {
      k.pass(p.pstep, { uPos: T.q0, uVel: T.v0, uE: E, uDt: dt, uAspect, uSeed: Math.floor(Math.random() * 900) }, T.q1);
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
    const live = Math.min(1, this.level * 4);

    if (fresh) {
      // start mid-storm rather than from empty water
      for (let i = 0; i < 14; i++) {
        this._solve(live);
        this._ink(0.09, live);
      }
    }
    this.acc = Math.min(this.acc + dt, STEP * 3.5);
    const n = Math.floor(this.acc / STEP + 1e-3);
    this.acc = Math.max(0, this.acc - n * STEP);
    for (let i = 0; i < n; i++) this._solve(live);
    const { p } = this;
    const T = this.T;
    if (n) this._ink(n * STEP, live);
    if (n || fresh) {
      k.pass(p.blur, { uSrc: T.d0, uDir: [1.3 / T.s0.W, 0] }, T.s1);
      k.pass(p.blur, { uSrc: T.s1, uDir: [0, 1.3 / T.s0.H] }, T.s0);
    }

    const la = 2.1 + 0.6 * Math.sin(this.ph[3] * 2);
    const uPal = this.pal.subarray(0, 12);
    const uKey = this.pal.subarray(15, 18);
    k.pass(p.shade, {
      uDye: T.d0, uSoft: T.s0, uDyeRes: [T.d0.W, T.d0.H], uLight: [Math.cos(la), Math.sin(la)],
      uPal, uDeep: this.pal.subarray(12, 15), uKey, uE: this.E, uI: this.I, uPh: this.ph,
      uAspect: this.aspect, uPulse: this.pulse, uLevel: this.level,
    });
    if (T.q0) {
      const gl = k.gl;
      k.use(p.part, { uPos: T.q0, uVel: T.v0, uPal, uKey, uTreb: this.treb, uPulse: this.pulse });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PSIDE * PSIDE);
      gl.disable(gl.BLEND);
    }
    k.blit(ctx, w, h);
  }
}
