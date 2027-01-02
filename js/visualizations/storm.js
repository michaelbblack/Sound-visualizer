/**
 * Heavy Weather: a rusty trawler, lamps burning, nobody in sight, butting into
 * a mountainous sea at night, and the music is the sea.
 *
 * What is heard does this (see lib/hearing.js):
 *   kick    the bow slams down at once and throws a sheet of lamp-lit spray to
 *           both sides, while a new wall of water heaves up ahead; the wall
 *           reaches the boat a beat (or, when the music is fast, two) later.
 *           Kicks that come while a wall is still on its way make it taller
 *   bass    the long swell underneath: its weight sets the height, its pitch
 *           the length
 *   snare   lightning inside the clouds, which shines through the crest in
 *           front of it, and a cross-sea that slaps one side and rolls the boat
 *   hats    gusts: spindrift and rain whipped through the lamplight
 *   melody  a lighthouse far off swings its beam to a bearing set by the pitch
 *           and lights the crests there
 *   drop    one colossal wave; the boat climbs it and bursts through the top
 * Without music: a slow heavy swell, drizzle, the moon behind the cloud.
 *
 * The sea is one function of place and time, written twice: `waves` in the
 * shaders and `_sea` here. The hull floats on the second, so it sits in the
 * first; what little it lags is taken up by the water, which is pressed to the
 * hull's own waterline where the two meet.
 *
 * Per frame: a foam map fixed to the water (crests, hull and wake leave foam
 * in it, which thins to lace and fades) -> the view with MSAA: boat, sea, sky,
 * spray -> tone mapping. The boat stays at the middle of the coordinates, +z
 * is ahead, and the water streams past it.
 */
import { GLKit } from '../lib/glhost.js?v=16';
import { PHONE } from '../lib/stage.js?v=16';

const BUDGET = 1.5e6;
const LOOP = 768, FOAM = 192;  // metres after which textures and the foam map repeat
const SW = 7, KW = 5, SHEETS = 8;
const MAX_SPR = 1100, SPR = 12;
const G = 9.81, TAU = Math.PI * 2;
// the standing sea: wavelength, heading off the bow, height from trough to crest
const SWELL = [[104, 0.10, 4.6], [71, -0.34, 3.0], [46, 0.48, 1.9], [27, -0.16, 1.05], [16.5, 0.72, 0.62], [10.3, -0.62, 0.38], [6.4, 0.28, 0.22]];
const LAMPS = [[0, 6.45, 5.1], [0, 6.45, 1.55]];
// what casts shadows from the lamps: centre, half size
const BLOCKS = [[0, 2.5, 2.8, 1.62, 1.1, 2.05], [0, 4.8, 3.35, 1.42, 1.15, 1.42], [0, 0.1, -0.6, 2.55, 1.2, 8.0], [0, 1.2, 7.0, 1.7, 1.45, 1.5], [0, 2.55, -5.2, 1.2, 0.6, 0.6]];
const MOODS = [ // zenith, horizon, by the moon, moonlight, lamps, deep water
  [[0.0060, 0.0095, 0.0125], [0.027, 0.039, 0.042], [0.125, 0.165, 0.155], [0.46, 0.60, 0.56], [1.00, 0.58, 0.25], [0.0016, 0.0085, 0.0068]],
  [[0.0055, 0.0080, 0.0135], [0.025, 0.035, 0.046], [0.110, 0.145, 0.180], [0.42, 0.54, 0.64], [1.00, 0.64, 0.32], [0.0014, 0.0072, 0.0078]],
  [[0.0080, 0.0098, 0.0100], [0.034, 0.040, 0.036], [0.155, 0.168, 0.125], [0.56, 0.60, 0.48], [1.00, 0.53, 0.21], [0.0022, 0.0090, 0.0056]],
];

const f3 = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const COMMON = `
uniform vec3 uCam, uRight, uUp, uFwd, uMoon, uBoat;
uniform vec2 uTan;
uniform vec3 uPal[6];
uniform mat3 uBM;
uniform vec4 uFl;          // lightning: direction, strength
uniform float uS, uRage, uLampK;
uniform sampler2D uNoise, uRip;
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec4 project(vec3 p) {
  p -= uCam;
  float w = dot(p, uFwd);
  return vec4(dot(p, uRight) / uTan.x, dot(p, uUp) / uTan.y, w * 1.0004 - 1.0, w);
}
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, uMoon), 0.0);
  vec3 c = mix(uPal[1], uPal[0], smoothstep(-0.02, 0.62, h)) * (0.55 + 0.45 * s);
  c += uPal[2] * (0.30 * pow(s, 5.0) * exp(-h * 2.2) + 0.50 * pow(s, 28.0));
  float f = max(dot(d, uFl.xyz), 0.0);
  return c + vec3(0.50, 0.62, 0.80) * uFl.w * (0.012 + 0.10 * pow(f, 14.0) + 0.04 * pow(f, 3.0));
}
vec3 hazed(vec3 c, vec3 p, float d) {
  vec3 v = normalize(p - uCam);
  float f = 1.0 - exp(-max(d - 16.0, 0.0) * (0.0062 + 0.0026 * uRage) * (0.55 + 0.75 * exp(-max(p.y, 0.0) * 0.06)));
  v.y = max(v.y, 0.03);
  return mix(c, skyBase(normalize(v)) * 0.92, f);
}
vec3 toBoat(vec3 p) { return (p - uBoat) * uBM; }
// the two floodlights in the boat's own space, without shadows; w: how squarely lit
vec3 lampDir(int i, vec3 q, out float e) {
  vec3 l = (i == 0 ? ${f3(LAMPS[0])} : ${f3(LAMPS[1])}) - q;
  float d2 = dot(l, l); l /= sqrt(d2);
  float c = dot(-l, i == 0 ? vec3(0.0, -0.3162, 0.9487) : vec3(0.0, -0.5547, -0.8321));
  e = uLampK * (i == 0 ? 115.0 : 62.0) / (5.0 + d2) * (smoothstep(0.50, 0.92, c) + 0.035 * smoothstep(-0.4, 0.5, c));
  return l;
}
// light reaching a bit of spray, from everything
vec3 sprayLight(vec3 p) {
  vec3 q = toBoat(p), v = normalize(p - uCam);
  float a, b; lampDir(0, q, a); lampDir(1, q, b);
  float m = max(dot(v, uMoon), 0.0), f = max(dot(v, uFl.xyz), 0.0);
  return uPal[1] * 1.15 + uPal[0] + uPal[3] * (0.045 + 0.16 * pow(m, 6.0)) + mix(uPal[4], vec3(0.72), 0.38) * (a + b) / (1.0 + 0.95 * (a + b)) * 0.66
    + vec3(0.55, 0.68, 0.86) * uFl.w * (0.10 + 0.5 * pow(f, 5.0));
}
`;

const SEA = `
uniform vec4 uW[${SW}];    // wave vector, phase, height
uniform vec4 uK[${KW}];    // walls: where, height, width, seed
uniform vec3 uPlane;       // the hull's waterline: height, slope across, slope along
// the sea: height; g its slopes; c how much of a breaking crest this is
float waves(vec2 p, out vec2 g, out float c) {
  float h = 0.0; g = vec2(0.0); c = 0.0;
  for (int i = 0; i < ${SW}; i++) {
    vec4 w = uW[i];
    float a = dot(w.xy, p) + w.z, b = a + 0.38 * sin(a), e = exp(1.3 * (sin(b) - 1.0));
    h += w.w * (e - 0.4);
    g += w.xy * (w.w * 1.3 * cos(b) * (1.0 + 0.38 * cos(a)) * e);
    c += w.w * e * e * e;
  }
  c = smoothstep(0.50, 0.95, c / max(0.66 * (uW[0].w + uW[1].w + uW[2].w + uW[3].w), 0.1)) * 0.75;
  for (int i = 0; i < ${KW}; i++) {
    vec4 k = uK[i];
    float m = p.x * 0.085 + k.w, n = p.x * 0.17 + k.w * 3.0;
    float u = (p.y - k.x - p.x * p.x * 0.0045 - 2.2 * sin(m)) / k.z, r = sqrt(u * u + 0.05), v = u + 1.9;
    float a = 1.35 * exp(-1.25 * (1.12 * r - 0.3 * u)), b = 0.30 * exp(-0.9 * v * v);
    float l = exp(-p.x * p.x * 0.0007), q = 1.0 + 0.18 * sin(n), du = a * -1.25 * (1.12 * u / r - 0.3) + b * 1.8 * v;
    h += k.y * l * q * (a - b);
    g += k.y * vec2(l * (a - b) * (0.0306 * cos(n) - 0.0014 * p.x * q) - l * q * du * (0.009 * p.x + 0.187 * cos(m)) / k.z, l * q * du / k.z);
    c = max(c, smoothstep(0.62, 1.05, a * l * q) * smoothstep(0.8, 4.0, k.y));
  }
  return h;
}
float hullPress(vec2 p) { vec2 d = max(abs(p) - vec2(2.9, 9.0), 0.0) * vec2(0.58, 1.0); return 0.95 * exp(-dot(d, d) * 0.085); }
float sea(vec2 p, out vec2 g, out float c) {
  float h = waves(p, g, c), w = hullPress(p);
  g = mix(g, uPlane.yz, w);
  return mix(h, uPlane.x + 0.90 + 0.25 * smoothstep(-6.0, -9.0, p.y) + dot(uPlane.yz, p), w);   // shouldered up the side a little
}
float hullAt(float z) { // half the beam at the waterline
  float f = sat((z + 1.0) / 9.8), a = sat((-z - 3.0) / 6.0);
  return 2.8 * (1.0 - f * f) * (1.0 - 0.10 * a * a);
}
`;

const NOISE = `
uint h2(uvec2 p) { p = p * uvec2(1597334677u, 3812015801u); uint h = (p.x ^ p.y) * 1597334677u; h ^= h >> 15; return h * 2246822519u; }
float g(vec2 p, ivec2 per, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1), q = (i + c + per) % per;
    float a = float(h2(uvec2(q) + uvec2(s * 131, s * 57)) >> 8) * 3.7450704e-7;
    r[k] = dot(vec2(cos(a), sin(a)), f - vec2(c));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float fbm(vec2 p, ivec2 per, int s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * g(p * vec2(per), per, s + i); per *= 2; a *= 0.52; }
  return v;
}
`;

const NOISE_FRAG = `${HEAD}${NOISE}
in vec2 vUv;
out vec4 o;
void main() {
  float r = 1.0 - 2.2 * abs(fbm(vUv, ivec2(6), 21));
  o = vec4(0.5 + 0.95 * fbm(vUv, ivec2(4), 1), 0.5 + 0.95 * fbm(vUv, ivec2(14), 9), clamp(r, 0.0, 1.0), 0.5 + 0.95 * fbm(vUv, ivec2(8), 33));
}`;

// small waves: their slopes, their height, and the lace that old foam breaks into
const RIP_FRAG = `${HEAD}${NOISE}
in vec2 vUv;
out vec4 o;
float rip(vec2 p) {
  p += 0.02 * vec2(fbm(p, ivec2(3), 71), fbm(p, ivec2(3), 77));
  float v = 0.0, a = 0.5; ivec2 per = ivec2(5, 11);
  for (int i = 0; i < 5; i++) { float n = g(p * vec2(per), per, 50 + i); v += a * (0.5 - sqrt(n * n + 0.003) * 1.6); per *= 2; a *= 0.47; }
  return v;
}
float cells(vec2 p, int per, int s) {
  p *= float(per); vec2 i = floor(p), f = p - i; float a = 9.0, b = 9.0;
  for (int k = 0; k < 9; k++) {
    vec2 c = vec2(k % 3, k / 3) - 1.0; uint h = h2(uvec2((ivec2(i + c) + per) % per) + uint(s * 97));
    vec2 q = c + vec2(h & 1023u, (h >> 10) & 1023u) / 1023.0 - f; float d = dot(q, q);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return sqrt(b) - sqrt(a);
}
void main() {
  float e = 1.0 / 512.0, h = rip(vUv);
  vec2 w = vUv + 0.035 * vec2(fbm(vUv, ivec2(7), 3), fbm(vUv, ivec2(7), 13));
  float l = min(cells(w, 9, 1) * 1.15, min(cells(w + 0.012 * fbm(w, ivec2(20), 8), 23, 2) * 1.5 + 0.06, cells(w, 51, 3) * 1.8 + 0.16));
  o = vec4((rip(vUv + vec2(e, 0.0)) - h) / e, (rip(vUv + vec2(0.0, e)) - h) / e, h, 1.0 - clamp(l * 1.5, 0.0, 1.0));
}`;

// ---- foam that stays where it was made: fresh foam, then the lace it leaves

const FOAM_FRAG = `${HEAD}${COMMON}${SEA}
in vec2 vUv;
uniform sampler2D uOld;
uniform float uDt, uSlam, uWay;
uniform vec3 uSlap;         // side, strength
out vec4 o;
void main() {
  vec2 p = vUv * ${FOAM}.0 - vec2(0.0, uS);
  p = mod(p + ${FOAM / 2}.0, ${FOAM}.0) - ${FOAM / 2}.0;
  vec2 f = texture(uOld, vUv).xy, g; float c, h = waves(p, g, c);
  float n = texture(uNoise, vUv * 11.0).x, m = texture(uNoise, vUv * vec2(37.0, 23.0)).w;
  f.x *= exp(-uDt * 1.15); f.y *= exp(-uDt * (0.16 + 0.26 * m));
  float mk = smoothstep(0.38, 0.72, n * 0.65 + m * 0.35 + 0.30 * c - 0.10) * c;
  // the hull shoulders water aside, and the screw leaves a road behind
  float b = hullAt(p.y), e = abs(p.x) - b, in_ = smoothstep(9.6, 8.6, p.y) * smoothstep(-9.6, -8.0, p.y);
  float side = exp(-max(e, 0.0) * mix(1.5, 0.75, smoothstep(6.0, -6.0, p.y))) * in_ * step(-0.6, e);
  mk = max(mk, side * (0.45 + 0.55 * uWay) * smoothstep(0.30, 0.62, m + 0.35 * uSlam * smoothstep(-2.0, 7.0, p.y)));
  float bow = length((p - vec2(0.0, 7.0)) * vec2(0.55, 0.8));
  mk = max(mk, uSlam * smoothstep(5.5, 2.0, bow + 3.0 * (n - 0.5)));
  mk = max(mk, uSlap.y * smoothstep(3.0, 0.5, length((p - vec2(uSlap.x * 4.2, -1.0)) * vec2(1.0, 0.42)) + 2.0 * (m - 0.5)));
  mk = max(mk, smoothstep(-8.0, -9.5, p.y) * smoothstep(-15.0, -10.0, p.y) * smoothstep(3.4, 1.2, abs(p.x) + 1.6 * (n - 0.5)) * 0.95 * uWay);
  f.x = max(f.x, mk);
  f.y = max(f.y, min(f.x * 0.78, 1.0));
  vec2 q = abs(p) / ${FOAM / 2}.0; f *= smoothstep(1.0, 0.93, max(q.x, q.y));
  o = vec4(f, 0.0, 1.0);
}`;

// ---- the sea

const WATER_VERT = `${HEAD}${COMMON}${SEA}
uniform float uN, uFlow, uSlam;
out vec3 vP;
out vec3 vG;
void main() {
  // a grid that is fine around the boat and coarse far off
  int n = int(uN), i = gl_VertexID / (2 * n + 4), j = clamp(gl_VertexID % (2 * n + 4) - 1, 0, 2 * n + 1);   // ends doubled: rows do not join
  vec2 u = vec2(float(j >> 1), float(i + (j & 1))) / uN * 2.0 - 1.0;
  u = clamp(u, -1.0, 1.0);
  vec2 p = u * 62.0 + u * u * u * 300.0, g; float c, h = sea(p, g, c);
  // broken water on top, which the hull pushes flat: nothing floats on it
  float k = (1.0 - hullPress(p)) * (0.55 + 0.45 * uRage), m = exp(-dot(p, p) * 0.00006);
  vec2 w = vec2(p.x, p.y + uS) * ${(1 / LOOP).toFixed(9)};
  vec4 a = textureLod(uRip, w * vec2(24.0, 20.0) + vec2(0.0, uFlow * 2.0), 2.6), b = textureLod(uRip, w.yx * vec2(-61.0, 53.0) + vec2(uFlow * 3.0, 0.0), 3.0);
  // and slaps up the plates where it meets them
  float e = abs(p.x) - hullAt(p.y), lap = exp(-max(e, 0.0) * 1.1) * smoothstep(10.5, 8.0, abs(p.y));
  h += lap * ((b.z - 0.20) * 1.9 + 0.35 * uSlam * smoothstep(-2.0, 7.0, p.y));
  h += k * ((a.z - 0.24) * 2.0 + m * (b.z - 0.24) * 0.9);
  g += k * (a.xy * vec2(24.0, 20.0) * ${(2 / LOOP).toFixed(7)} + m * b.yx * vec2(53.0, -61.0) * ${(0.9 / LOOP).toFixed(7)});
  vP = vec3(p.x, h, p.y); vG = vec3(g, c);
  gl_Position = project(vP);
}`;

const BLOCK = `
float lampShade(int i, vec3 q, float soft) { // 1 in the light
  vec3 l = (i == 0 ? ${f3(LAMPS[0])} : ${f3(LAMPS[1])}) - q; float s = 1.0, len = length(l);
  vec3 k = 1.0 / (l + vec3(1e-4));
  for (int j = 0; j < ${BLOCKS.length}; j++) {
    vec3 a = (uBox[2 * j] - q) * k, r = abs(k) * uBox[2 * j + 1];
    vec3 t0 = a - r, t1 = a + r;
    float n = max(max(t0.x, t0.y), max(t0.z, 0.02 / len)), f = min(min(t1.x, t1.y), min(t1.z, 0.97));
    s = min(s, 1.0 - smoothstep(0.0, soft, (f - n) * len));
  }
  return s;
}
`;

const WATER_FRAG = `${HEAD}${COMMON}${SEA}
uniform vec3 uBox[${BLOCKS.length * 2}];
${BLOCK}
in vec3 vP;
in vec3 vG;
uniform sampler2D uFoam;
uniform vec4 uBeam;          // lighthouse: where, bearing, strength
uniform float uFlow, uFine;
out vec4 o;
vec2 turn(vec2 w, float a, float b) { return vec2(a * w.x - b * w.y, b * w.x + a * w.y) * ${(1 / LOOP).toFixed(9)}; }
void main() {
  vec3 p = vP, q = toBoat(p), V = p - uCam;
  float d = length(V); V /= d;
  float e = abs(p.x) - hullAt(q.z);
  if (q.z < 9.0 && q.z > -8.9 && abs(q.x) < hullAt(q.z) && q.y > 1.15) discard;   // none inside the boat
  vec2 w = vec2(p.x, p.z + uS);
  // small waves over the large ones, in three sizes, none of them square to another
  vec4 r0 = texture(uRip, turn(w, 23.0, 6.0) + vec2(0.0, uFlow * 2.0));
  vec4 r1 = texture(uRip, turn(w, 71.0, -25.0) + vec2(-uFlow * 2.0, uFlow * 5.0));
  vec4 r2 = texture(uRip, turn(w, 236.0, 61.0) + vec2(uFlow * 7.0, uFlow * 13.0));
  float gust = texture(uNoise, turn(w, 9.0, 4.0) + vec2(0.0, uFlow * 3.0)).x;
  float ruf = smoothstep(0.30, 0.72, gust);
  // each texture is turned, so its slopes are turned back
  vec2 s = vec2(0.97 * r0.x + 0.25 * r0.y, 0.97 * r0.y - 0.25 * r0.x) * 0.105
         + vec2(0.94 * r1.x - 0.33 * r1.y, 0.94 * r1.y + 0.33 * r1.x) * 0.090 * (0.6 + 0.7 * ruf)
         + vec2(0.97 * r2.x + 0.25 * r2.y, 0.97 * r2.y - 0.25 * r2.x) * 0.060 * (0.3 + 1.1 * ruf);
  vec2 G = vG.xy + s;
  vec3 N = normalize(vec3(-G.x, 1.0, -G.y)), N0 = normalize(vec3(-vG.x, 1.0, -vG.y));
  float nv = sat(-dot(N, V));
  float hug = exp(-max(e, 0.0) * 0.9) * smoothstep(10.5, 8.5, abs(q.z));   // the water in the lee of the plates
  // foam: fresh, lace, and long streaks combed out by the wind
  vec2 fuv = w * ${(1 / FOAM).toFixed(9)}, aw = abs(p.xz) / ${FOAM / 2}.0;
  vec2 fm = texture(uFoam, fuv + s * 0.0012).xy; float in_ = smoothstep(0.95, 0.85, max(aw.x, aw.y));
  fm = mix(vec2(vG.z * 0.7, vG.z * 0.8 + 0.18), fm, in_);
  float lace = texture(uRip, turn(w, 88.0, 31.0) + s * 0.012).w, lace2 = texture(uRip, turn(w, 207.0, -74.0) + s * 0.02).w;
  float comb = texture(uNoise, vec2(w.x + 0.24 * w.y, w.y) * vec2(96.0, 11.0) * ${(1 / LOOP).toFixed(9)} + s * 0.01).w;
  float old = fm.y * (0.55 + 0.75 * lace2 * 0.5);
  float net = lace * 0.62 + lace2 * 0.38;
  float foam = smoothstep(1.07 - old * 0.56, 1.27 - old * 0.48, net + 0.22 * comb);
  float fresh = smoothstep(0.33, 0.95, fm.x + 0.42 * (r1.z + net - 0.62));
  float wind = smoothstep(0.57, 0.80, comb + 0.16 * (lace2 - 0.5)) * (0.20 + 0.45 * ruf) * (0.5 + 0.5 * uRage) * (0.4 + 0.6 * lace);
  foam = max(max(foam * 0.72, fresh), wind * 0.55);
  foam = max(foam, smoothstep(1.9, 0.1, e + 2.6 * (r1.z - 0.25)) * 0.9 * step(abs(p.z), 9.3) * (0.45 + 0.55 * lace));
  foam = max(foam, smoothstep(-8.2, -9.6, p.z + r1.z) * smoothstep(-15.0, -9.5, p.z + 3.0 * r1.z) * smoothstep(5.0, 1.0, abs(p.x) + 2.5 * r1.z + 1.5 * r0.z) * (0.25 + 0.75 * lace));
  foam *= mix(1.0, 0.55, sat(d * 0.008));
  // thin water at the top of a wave lets the light behind it through
  float high = sat(vG.z * 0.75 + 0.10 * (p.y - 1.0)), thin = high * (0.35 + 0.65 * sat(dot(N0, -V) + 0.25));
  vec3 Lh = normalize(vec3(uMoon.x, 0.10, uMoon.z)), Fh = normalize(vec3(uFl.x, 0.10, uFl.z));
  float back = pow(sat(dot(V, Lh)), 3.0), fback = pow(sat(dot(V, Fh)), 7.0);
  vec3 c = uPal[5] * (0.65 + 0.7 * sat(N.y));
  vec3 through = vec3(0.016, 0.076, 0.056) * (0.55 + 0.9 * r0.z + 0.5 * r1.z);
  c += through * uPal[3] * back * (0.10 + 1.25 * thin * thin);
  c += vec3(0.04, 0.29, 0.21) * uFl.w * (fback * (0.03 + 1.7 * thin * thin) * (0.5 + 1.1 * r0.z) + 0.03);
  // sky in the faces that catch it; far off a facet is many facets, so less of a mirror
  vec3 R = reflect(V, N); R.y = abs(R.y) + 0.02; R = normalize(R);
  float rough = mix(0.10, 0.30, ruf) + sat(d * 0.006) * 0.35 + 0.3 * foam;
  float fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 3.0 * rough);
  vec3 sky = skyBase(R) * (0.62 + 0.75 * texture(uNoise, R.xz / (R.y + 0.4) * 0.21 + 0.3).x);
  c = mix(c, sky, fr * 0.85);
  vec3 Hm = normalize(uMoon - V); float nh = sat(dot(N, Hm)), sp = 2.0 / (rough * rough + 0.004);
  c += uPal[3] * pow(nh, sp) * sp * 0.0022 * (1.0 - 0.8 * foam) * (0.3 + 0.7 * sat(gust * 1.5));
  Hm = normalize(uFl.xyz - V); c += vec3(0.6, 0.72, 0.9) * uFl.w * pow(sat(dot(N, Hm)), 40.0) * 0.25;
  // foam is rough and white, and lit like anything else
  vec3 Nf = normalize(vec3(-G.x * 1.3, 1.0, -G.y * 1.3) + vec3((lace - lace2) * 0.5, 0.0, (lace2 - 0.5) * 0.5));
  vec3 alb = vec3(0.60, 0.66, 0.64) * (0.20 + 0.75 * net * net + 0.6 * fresh * r1.z + 0.25 * fresh);
  vec3 L = uPal[1] * (0.95 + 0.5 * Nf.y) + uPal[3] * (0.30 * sat(dot(Nf, uMoon)) + 0.10 * back * high) + vec3(0.6, 0.72, 0.9) * uFl.w * (0.06 + 0.45 * sat(dot(Nf, uFl.xyz)) * fback + 0.35 * fback * high);
  // the boat's lamps on the water, with the boat's own shadow
  vec3 warm = vec3(0.0), Nb = N * uBM, Nq = Nf * uBM, Vb = V * uBM;
  if (d < 110.0) for (int i = 0; i < 2; i++) {
    float li; vec3 l = lampDir(i, q, li); li = min(li, 1.5) * lampShade(i, q, 3.4);
    warm += mix(uPal[4], vec3(0.62), 0.30) * li * (foam * alb * (0.15 + sat(dot(Nq, l))) * 0.85 + (1.0 - foam) * (vec3(0.006, 0.015, 0.012) * sat(dot(Nb, l) + 0.3) * (1.0 + 2.0 * thin)
      + 0.55 * pow(sat(dot(Nb, normalize(l - Vb))), 60.0) * (0.04 + fr)));
  }
  c = mix(c * (1.0 - 0.65 * hug), alb * L * (1.0 - 0.45 * hug), foam * 0.92) + warm;
  // glow of the windows and side lights beside the hull
  float nr = exp(-max(e, 0.0) * 0.45) * exp(-q.z * q.z * 0.02);
  c += uPal[4] * nr * (0.012 + 0.10 * foam) * (0.3 + sat(-N.x * sign(p.x) + 0.3));
  c += (p.x < 0.0 ? vec3(0.9, 0.05, 0.03) : vec3(0.04, 0.7, 0.2)) * 0.10 * (0.2 + foam) / (1.0 + dot(p.xz - vec2(sign(p.x) * 3.5, 3.5), p.xz - vec2(sign(p.x) * 3.5, 3.5)) * 0.25);
  // the lighthouse beam where it strikes the crests
  vec2 bq = p.xz - uBeam.xy; float bl = length(bq), da = atan(bq.x, bq.y) - uBeam.z;
  da = abs(mod(da + 3.14159265, 6.2831853) - 3.14159265);
  vec3 bd = normalize(vec3(-bq.x, 14.0 - p.y, -bq.y));
  c += vec3(1.0, 0.93, 0.74) * uBeam.w * exp(-da * da * 420.0) / (0.5 + bl * 0.007) * ((0.05 + foam) * 0.55 * sat(dot(N, bd) * 1.5 + 0.15) + 0.9 * pow(sat(dot(N, normalize(bd - V))), 24.0) * (0.10 + fr) + through * thin);
  o = vec4(hazed(c, p, d), 1.0);
}`;

// ---- the boat

const BOAT_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP;
layout(location = 1) in vec4 aN;     // normal, material
layout(location = 2) in float aO;    // open to the sky
uniform float uPx;
out vec3 vP, vN, vO;
out float vA;
flat out float vM;
void main() {
  vec3 q = aP;
  vO = q; vM = aN.w; vA = aO;
  vP = uBoat + uBM * q; vN = uBM * aN.xyz;
  // a wire never gets thinner than the picture can show
  if (aN.w > 8.5) vP += vN * max(0.0, dot(vP - uCam, uFwd) * uTan.y * uPx * 0.75 - 0.02);
  gl_Position = project(vP);
}`;

const BOAT_FRAG = `${HEAD}${COMMON}
uniform vec3 uBox[${BLOCKS.length * 2}];
${BLOCK}
in vec3 vP, vN, vO;
in float vA;
flat in float vM;
uniform float uWet, uTime;
out vec4 o;
float seam(float x, float w) { float f = abs(fract(x) - 0.5), a = fwidth(x); return (1.0 - smoothstep(w, w + a * 1.2, 0.5 - f)) * sat(0.3 / max(a, 1e-4)); }
void main() {
  vec3 V = vP - uCam, q = vO; float d = length(V); V /= d;
  vec3 N = normalize(vN);
  if (dot(N, V) > 0.0) N = -N;
  vec3 n0 = N * uBM, an = abs(n0);
  int m = int(vM + 0.5);
  bool flat_ = an.y > 0.75;
  vec2 uv = flat_ ? q.xz : an.x > an.z ? q.zy : q.xy;
  vec4 a = texture(uNoise, uv * 0.13 + vM * 0.31), b = texture(uNoise, uv * 0.47 + vM * 0.17), c4 = texture(uNoise, uv * 1.7);
  float drip = texture(uNoise, vec2(uv.x * 0.9, uv.y * 0.055 + 0.3)).y, drip2 = texture(uNoise, vec2(uv.x * 0.31 + 0.2, uv.y * 0.03)).w;
  vec3 alb = vec3(0.05), glow = vec3(0.0), T = flat_ ? vec3(1.0, 0.0, 0.0) : an.x > an.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), B = flat_ ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  float gloss = 0.55, rust = 0.0, line = 0.0, bump = 0.10;
  vec3 oxide = mix(vec3(0.145, 0.050, 0.018), vec3(0.30, 0.125, 0.040), b.x);
  vec2 dent = vec2(0.0);
  if (m == 0) {                 // plated hull: dark blue over red lead
    float y = q.y - 0.16 * max(q.z, 0.0);
    alb = mix(vec3(0.022, 0.050, 0.062), vec3(0.040, 0.078, 0.088), a.x);
    line = max(seam(q.z * 0.42 + 0.1, 0.012), seam(y * 0.85 + 0.35 + 0.02 * sin(q.z), 0.014));
    dent = vec2(sin(q.z * 5.3), cos(q.y * 5.0)) * 0.035 * smoothstep(0.35, 0.7, a.w);   // plates sprung between the frames
    float top = 1.35 + 1.5 * pow(sat(q.z * 0.1), 2.0);
    alb = mix(alb, vec3(0.34, 0.33, 0.29), smoothstep(0.02, 0.05, q.y - top + 0.02) * 0.85);              // pale bulwark
    alb = mix(alb, vec3(0.135, 0.030, 0.020), smoothstep(1.12, 1.06, q.y));
    alb = mix(alb, vec3(0.26, 0.27, 0.25), smoothstep(0.035, 0.015, abs(q.y - 1.14)) * 0.8);
    alb = mix(alb, vec3(0.03, 0.05, 0.025), smoothstep(1.1, 0.4, q.y + 0.5 * (b.x - 0.5)) * 0.7);      // weed
    rust = smoothstep(0.52, 0.74, drip * 0.62 + drip2 * 0.48 + 0.10 * (b.x - 0.5)) + line * smoothstep(0.42, 0.62, a.w) * 0.8 + smoothstep(0.66, 0.78, b.w * 0.6 + a.x * 0.4);
  } else if (m == 1) {          // old white paint
    alb = mix(vec3(0.40, 0.39, 0.34), vec3(0.56, 0.55, 0.49), a.x) * (0.72 + 0.4 * b.x);
    line = seam((flat_ ? uv.x : uv.x) * 0.62 + 0.25, 0.010);
    rust = smoothstep(0.56, 0.78, drip * 0.66 + drip2 * 0.42) * 0.85 + smoothstep(0.68, 0.80, b.w * 0.55 + a.w * 0.45) + line * 0.35 * a.w;
    alb *= 1.0 - 0.35 * smoothstep(0.45, 0.7, drip2);
  } else if (m == 2) {          // deck: wet planks
    float pl = q.x * 5.0; alb = mix(vec3(0.060, 0.050, 0.040), vec3(0.125, 0.100, 0.072), fract(sin(floor(pl) * 12.99) * 437.5) * 0.6 + 0.4 * texture(uNoise, vec2(q.x * 1.3, q.z * 0.11)).y);
    line = seam(pl + 0.5, 0.05); gloss = 1.25; bump = 0.05 + 0.16 * smoothstep(0.35, 0.6, a.x);
    alb *= 0.6 + 0.6 * b.x;
  } else if (m == 3) {          // lit windows, a little different in each pane
    float pane = fract(sin(floor(q.x * 1.45 + 0.5) * 7.1 + floor(q.z * 1.05) * 3.7) * 43.7), lo = smoothstep(4.55, 5.05, q.y + 0.25 * (pane - 0.5)) ;
    glow = mix(vec3(0.30, 0.13, 0.04), vec3(1.55, 0.86, 0.38), q.y > 4.0 ? lo : 0.75) * (0.55 + 0.55 * pane) * (0.6 + 0.5 * a.x) * (1.0 - 0.35 * smoothstep(0.50, 0.62, drip));
    alb = vec3(0.02); gloss = 1.6; bump = 0.02;
  } else if (m == 4) {          // dark galvanised steel
    alb = mix(vec3(0.040, 0.043, 0.042), vec3(0.105, 0.106, 0.100), b.x); rust = smoothstep(0.50, 0.72, a.w * 0.5 + b.w * 0.5); gloss = 0.8;
  } else if (m == 5) {          // nets
    vec2 k = abs(fract(vec2(q.x + q.z + q.y, q.x - q.z + q.y * 0.7) * 3.2 + b.xw * 0.9) - 0.5);
    float kn = smoothstep(0.10, 0.02, min(k.x, k.y));
    alb = mix(vec3(0.010, 0.014, 0.013), mix(vec3(0.03, 0.16, 0.12), vec3(0.24, 0.13, 0.04), step(0.55, a.x)), kn); gloss = 0.3; bump = 0.5;
  } else if (m == 6) { alb = vec3(0.014) + 0.016 * b.x; gloss = 0.45; bump = 0.15; }   // tyres
  else if (m == 7) { glow = vec3(4.2, 2.9, 1.6) * uLampK; }
  else if (m == 8) { alb = mix(vec3(0.42, 0.095, 0.018), vec3(0.24, 0.06, 0.02), b.x); rust = 0.35 * smoothstep(0.55, 0.7, a.w); } // orange gear
  else { alb = vec3(0.028); gloss = 0.5; bump = 0.0; }
  rust = sat(rust);
  float froth = m == 0 ? smoothstep(0.30, -0.15, q.y - 0.95 - 1.1 * (b.y - 0.35) - 1.5 * uWet * smoothstep(-1.0, 8.0, q.z) * c4.x) * smoothstep(0.30, 0.62, c4.w * 0.5 + b.w * 0.5) : 0.0;
  alb = mix(alb, oxide * (0.55 + 0.6 * c4.x), rust) * (1.0 - 0.62 * line);
  gloss *= 1.0 - 0.55 * rust;
  alb = mix(alb, vec3(0.50, 0.55, 0.53), froth * 0.85);      // foam running back down the plates
  alb *= 0.72 + 0.5 * c4.w;
  N = normalize(N + uBM * (T * (dent.x + (b.x + 0.6 * c4.x - 0.8) * bump) + B * (dent.y + (b.y + 0.6 * c4.y - 0.8) * bump)));
  vec3 Nb = N * uBM, Vb = V * uBM;
  float ao = vA * vA * 0.85 + 0.15;
  float nv = sat(-dot(N, V)), fr = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
  vec3 R = reflect(V, N); float dn = step(0.0, -R.y); R.y = abs(R.y);
  float film = 0.6 + 0.8 * texture(uNoise, uv * vec2(0.5, 0.11) + vec2(0.0, uTime * (flat_ ? 0.01 : 0.10))).x;   // water running off
  vec3 c = alb * ao * (mix(uPal[5] * 5.0 + uPal[1] * 0.7, uPal[1] * 2.6 + uPal[0] * 2.0, 0.5 + 0.5 * N.y) + uPal[3] * 0.55 * sat(dot(N, uMoon)) + vec3(0.6, 0.72, 0.9) * uFl.w * (0.10 + 0.8 * sat(dot(N, uFl.xyz))));
  c += skyBase(R) * mix(1.0, 0.35, dn) * fr * gloss * ao * film * 1.25;
  c += uPal[3] * pow(sat(dot(R, uMoon)), 24.0) * 0.20 * gloss * ao * film;
  for (int i = 0; i < 2; i++) {
    float li; vec3 l = lampDir(i, q, li); li *= lampShade(i, q + n0 * 0.06, 0.35);
    c += uPal[4] * li * (alb * sat(dot(Nb, l)) * 0.62 + 0.20 * gloss * film * pow(sat(dot(Nb, normalize(l - Vb))), 50.0));
  }
  // light spilt from the wheelhouse, and the side lamps
  vec3 sl = vec3(0.0, 5.0, 3.4) - q; float s2 = dot(sl, sl);
  c += alb * uPal[4] * 2.2 * (0.35 + 0.65 * sat(dot(Nb, normalize(sl)))) / (3.0 + s2) * ao * step(1.5, length(q.xz - vec2(0.0, 3.4)));
  vec3 nl = vec3(sign(q.x) * 1.95, 5.6, 3.4) - q;
  c += alb * (q.x < 0.0 ? vec3(1.5, 0.08, 0.04) : vec3(0.05, 1.0, 0.26)) * sat(dot(Nb, normalize(nl)) + 0.2) / (1.0 + 2.5 * dot(nl, nl));
  c += glow;
  o = vec4(hazed(c, vP, d), 1.0);
}`;

// ---- the sky

const SKY_FRAG = `${HEAD}${COMMON}
in vec2 vUv;
uniform vec2 uDrift;
uniform vec4 uLight;      // the lighthouse: azimuth, lamp, its brightness
out vec4 o;
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * uTan;
  vec3 d = normalize(uFwd + uRight * q.x + uUp * q.y);
  float y = d.y;
  vec3 c = skyBase(d);
  vec2 cp = d.xz / (max(y, 0.0) + 0.16);
  vec2 wp = texture(uNoise, cp * 0.050 + uDrift * 0.5).xw - 0.5;
  float n1 = texture(uNoise, cp * 0.085 + uDrift + wp * 0.10).x, n2 = texture(uNoise, cp * vec2(0.24, 0.21) + uDrift * 1.7 + wp * 0.22).w, n3 = texture(uNoise, cp * 0.71 + uDrift * 2.6).y;
  float cl = n1 * 0.60 + n2 * 0.29 + n3 * 0.11;
  float dens = smoothstep(0.34, 0.66, cl);
  float n1b = texture(uNoise, cp * 0.085 + uDrift + wp * 0.10 + uMoon.xz * 0.022).x, edge = (n1 - n1b) * 4.0 + (n2 - 0.5) * 0.9;
  float s = max(dot(d, uMoon), 0.0), up = smoothstep(0.02, 0.22, y);
  // slabs of cloud, darker where thick, their undersides picked out from the moon's side
  vec3 k = c * mix(1.45, 0.42, dens) * (1.0 + 0.9 * edge);
  k += uPal[2] * (1.0 - dens) * (0.9 * pow(s, 60.0) + 0.20 * pow(s, 10.0));
  k += uPal[3] * (0.7 * smoothstep(0.9990, 0.99955, s) + 0.5 * pow(s, 700.0)) * pow(1.0 - dens, 2.0);
  // lightning burns inside: brightest in the thin parts, the thick ones stay dark against it
  float f = max(dot(d, uFl.xyz), 0.0);
  float core = pow(f, 160.0) * 0.55 + pow(f, 26.0) * 0.24;
  k += vec3(0.62, 0.74, 0.95) * uFl.w * core * (0.03 + 2.1 * pow(1.0 - dens, 2.4) + 1.3 * sat(edge)) * (0.5 + n2);
  c = mix(c, k, up);
  // squalls hang from the cloud to the sea
  float az = atan(d.x, d.z);
  float sh = texture(uNoise, vec2(az * 0.9 + y * 0.55 + uDrift.x * 3.0, y * 0.10 + 0.2)).x;
  c *= 1.0 - 0.45 * smoothstep(0.42, 0.68, sh) * smoothstep(0.34, 0.04, y);
  // the lighthouse on its rock, all but lost in the rain
  float lx = (mod(az - uLight.x + 3.14159265, 6.2831853) - 3.14159265) * 290.0, ly = (y - uCam.y * -0.0034) * 290.0;
  float rock = 9.0 * exp(-lx * lx * 0.0013) + 7.0 * (texture(uNoise, vec2(lx * 0.012, 0.4)).w - 0.5) * exp(-lx * lx * 0.001) - 1.0;
  float tower = (1.0 - smoothstep(-0.25, 0.25, abs(lx) - mix(2.2, 1.3, sat((ly - 6.0) / 20.0)))) * step(ly, 27.0);
  tower = max(tower, (1.0 - smoothstep(-0.2, 0.2, abs(lx) - 1.9)) * step(abs(ly - 25.2), 0.45));
  c = mix(c, skyBase(vec3(d.x, 0.03, d.z)) * 0.42, 0.72 * max(tower, 1.0 - smoothstep(-0.3, 0.3, ly - rock)));
  vec2 ll = vec2(lx, ly - 28.4); float l2 = dot(ll, ll);
  c += vec3(1.0, 0.90, 0.68) * (uLight.z * (1.1 * exp(-l2 * 0.35) + 0.20 / (1.0 + l2 * 0.05)));
  o = vec4(c, 1.0);
}`;

// ---- spray

const SPRITE_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec4 aP;     // place, size
layout(location = 1) in vec4 aV;     // drawn out along this, kind: 0 mist, 1 drops, 2 lamp
layout(location = 2) in vec4 aC;     // cover, seed; for a lamp its colour
uniform float uPx;
out vec2 vQ;
out vec4 vC;
flat out vec2 vK;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 a = project(aP.xyz), b = project(aP.xyz + aV.xyz);
  if (a.w < 1.2 || b.w < 1.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 asp = vec2(uTan.x / uTan.y, 1.0), sa = a.xy / a.w * asp, sb = b.xy / b.w * asp, t = sb - sa;
  float l = length(t), ra = aP.w / (a.w * uTan.y), r = max(ra, uPx);
  t = l > 1e-5 ? t / l : vec2(0.0, 1.0);
  vec2 c = (q.y < 0.0 ? sa - t * r : sb + t * r) + vec2(-t.y, t.x) * q.x * r;
  vQ = q; vK = vec2(aV.w, aC.y);
  if (aV.w > 1.5) { vC = vec4(aC.xyz, 0.0); }
  else {
    float d = a.w, k = aC.x * (ra / r) * smoothstep(aV.w < 0.5 ? 2.0 : 7.0, aV.w < 0.5 ? 9.0 : 22.0, d) * exp(-d * 0.006);
    vec3 L = sprayLight(aP.xyz + aV.xyz * 0.5) * (0.50 + 0.75 * fract(aC.y * 17.0)) * (aV.w < 0.5 ? 1.0 : 1.9);
    vC = vec4(L * k, k * (aV.w < 0.5 ? 0.85 : 0.5));
  }
  gl_Position = vec4(c / asp * a.w, a.z, a.w);
}`;

const SPRITE_FRAG = `${HEAD}
uniform sampler2D uNoise;
in vec2 vQ;
in vec4 vC;
flat in vec2 vK;
out vec4 o;
void main() {
  float r2 = dot(vQ, vQ), g = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, r2);
  if (vK.x < 0.5) {
    vec2 u = vQ * vec2(0.15, 0.07) + vK.y * vec2(7.3, 3.1);
    float n = texture(uNoise, u).x * 0.55 + 0.45 * texture(uNoise, u * 3.1).w, f = texture(uNoise, u * 8.0).y;
    g = smoothstep(0.0, 0.9, (1.0 - sqrt(r2)) * 1.1 + (n - 0.62) * 2.3) * (0.45 + 1.1 * f * f) * smoothstep(1.0, 0.4, r2);
  } else if (vK.x > 1.5) g = 0.55 * exp(-r2 * 26.0) + 0.10 * exp(-r2 * 5.0) * (1.0 - r2);
  o = vC * g;
}`;

// water thrown off the hull: a sheet, torn to lace as it thins
const SHEET_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aQ;     // along the hull, from root to rim, side
layout(location = 1) in vec4 aA;     // age, strength, which side (0 both), seed
layout(location = 2) in vec4 aB;     // the boat as it was: height, slopes; how far astern since
uniform vec3 uPlane;
out vec3 vS;
out vec3 vP;
flat out vec3 vI;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float n1(float x) { float i = floor(x), f = x - i; return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float s = aQ.x, q = aQ.y, sd = aQ.z, k = aA.y, slap = abs(aA.z);
  vI = vec3(aA.x, aA.w, slap); vS = vec3(s, q, sd);
  if (slap > 0.5 && sd * aA.z < 0.0 || aA.x > 1.9) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec3(0.0); return; }
  float z = slap > 0.5 ? mix(5.0, -6.5, s) : mix(8.9, 0.5, s), f = sat((z + 1.0) / 9.8);
  vec2 r = vec2(sd * (2.8 * (1.0 - f * f) + 0.10), z);
  float jag = 0.62 + 0.5 * n1(s * 7.0 + aA.w * 31.0 + sd * 3.0) + 0.28 * n1(s * 23.0 + aA.w * 57.0);
  float str = slap > 0.5 ? sin(3.14159 * sat(s)) * 0.80 : 1.0 - 0.75 * smoothstep(0.30, 1.0, s);
  float t = max(aA.x - (1.0 - q) * 0.12, 0.0), c = 3.9, e = (1.0 - exp(-c * t)) / c, v = k * str * jag * (0.25 + 0.75 * q);
  vec3 u = vec3(sd * mix(36.0, 34.0, s) * (0.5 + 0.5 * q), 54.0 * (0.35 + 0.65 * q), slap > 0.5 ? -3.0 : mix(13.0, 1.0, s)) * v;
  r.x += sd * 0.35;
  vec3 p = vec3(r.x, mix(uPlane.x + dot(uPlane.yz, r), aB.x + dot(aB.yz, r), q) + 0.9, r.y - aB.w);
  p += u * e + vec3(2.0, 0.0, -7.0) * (t - e);       // slowed by the air and carried off by the wind
  p.y += -${G} / c * (t - e);
  vP = p;
  gl_Position = project(p);
}`;

const SHEET_FRAG = `${HEAD}${COMMON}
in vec3 vS;
in vec3 vP;
flat in vec3 vI;
out vec4 o;
void main() {
  float t = vI.x, q = vS.y;
  vec2 u = vec2(vS.x * 1.9, q * 1.25 - t * 0.12) + vI.y * vec2(5.1, 2.7) + vS.z * 0.37;
  float a = texture(uNoise, u).x, b = texture(uNoise, u * vec2(3.1, 2.3)).y, c = texture(uNoise, u * vec2(8.3, 4.1)).w, l = texture(uRip, u * vec2(1.7, 1.3)).w;
  float n = a * 0.34 + b * 0.30 + c * 0.18 + l * 0.30;
  float th = 0.30 + 0.34 * t + 0.12 * q;
  float cov = max(smoothstep(th, th + 0.24, n), 0.42 * smoothstep(th - 0.20, th + 0.25, a * 0.6 + b * 0.4)) * smoothstep(0.0, 0.06, vS.x) * smoothstep(1.0, 0.72, vS.x) * smoothstep(1.0, 0.80, q + 0.25 * (b - 0.5)) * exp(-t * 0.9) * smoothstep(1.9, 1.2, t);
  cov *= mix(1.0, smoothstep(0.10, 0.55, q), sat(t * 3.5));      // its foot falls away first
  vec3 N = normalize(cross(dFdx(vP), dFdy(vP)) + vec3(0.0, 1e-6, 0.0));
  float d = distance(vP, uCam), face = 0.72 + 0.5 * abs(N.y) * c;
  vec3 L = sprayLight(vP) * face * (0.60 + 1.0 * b * b + 0.5 * l);
  cov *= 0.84 * smoothstep(2.0, 17.0, d);
  o = vec4(hazed(L, vP, d) * cov, cov * 0.92);
}`;

const RAIN_VERT = `${HEAD}${COMMON}
uniform vec3 uFall, uFallV;
uniform float uPx, uCount, uGust;
out float vX;
out vec3 vC;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float i = float(gl_InstanceID);
  vec3 L = vec3(56.0, 30.0, 56.0), h = vec3(h1(i + 0.3), h1(i * 1.31 + 7.7), h1(i * 1.73 + 3.1));
  vec3 p = mod(h * L + uFall - uCam, L) - 0.5 * L + uCam, e = p + uFallV * (0.026 + 0.020 * h.x) * (1.0 + 0.5 * uGust);
  vec4 a = project(p), b = project(e);
  if (a.w < 1.5 || b.w < 1.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 asp = vec2(uTan.x / uTan.y, 1.0), sa = a.xy / a.w * asp, sb = b.xy / b.w * asp, t = normalize(sb - sa + vec2(1e-5));
  float ra = 0.011 / (a.w * uTan.y), r = max(ra, uPx * 0.9), q = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 c = ((gl_VertexID >> 1) == 0 ? sa : sb) + vec2(-t.y, t.x) * q * r;
  vX = q;
  vC = sprayLight(p) * (0.34 + 0.9 * uGust * step(0.5, h.y)) * (ra / r) * smoothstep(4.0, 15.0, a.w) * 0.8;
  gl_Position = vec4(c / asp * a.w, a.z, a.w);
}`;
const RAIN_FRAG = `${HEAD}
in float vX;
in vec3 vC;
out vec4 o;
void main() { o = vec4(vC * (1.0 - vX * vX), 0.0); }`;

const BEAM_VERT = `${HEAD}${COMMON}
uniform vec4 uBeam;
out vec3 vP;
out vec2 vB;
void main() {
  float u = float(gl_VertexID >> 1) / 40.0, l = 430.0 * u * u, q = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec3 d = vec3(sin(uBeam.z), -0.030, cos(uBeam.z)), p = vec3(uBeam.x, 28.4, uBeam.y) + d * l;
  vec3 s = normalize(cross(d, uCam - p));
  vP = p + s * q * (0.8 + l * 0.030); vB = vec2(q, l);
  gl_Position = project(vP);
}`;
const BEAM_FRAG = `${HEAD}${COMMON}
in vec3 vP;
in vec2 vB;
uniform vec4 uBeam;
uniform float uFlow;
out vec4 o;
void main() {
  float d = distance(vP, uCam), a = exp(-vB.x * vB.x * 4.5) * (1.0 - vB.x * vB.x);
  float n = textureLod(uNoise, vec2(vB.y * 0.0016 - uFlow * 3.0, vB.x * 0.06 + 0.3), 2.0).x;
  float along = abs(dot(normalize(vP - uCam), vec3(sin(uBeam.z), -0.030, cos(uBeam.z))));   // end on it would be a cone
  o = vec4(vec3(1.0, 0.92, 0.72) * uBeam.w * a * (0.55 + 0.5 * n) * 0.58 * exp(-vB.y * 0.0052) * mix(1.0, 0.16, smoothstep(0.66, 0.97, along)) * exp(-d * 0.0022) * smoothstep(3.0, 26.0, d), 0.0);
}`;

const POST_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 1.55;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545));
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(l), c, 1.04);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

// ---- helpers

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => a.map((x, i) => x - b[i]);

// the lines of the hull; z runs from the transom at -9 to the stem
const hullW = (z) => 2.8 * (1 - clamp((z + 1) / 9.8) ** 2) * (1 - 0.1 * clamp((-z - 3) / 6) ** 2);  // as hullAt
const hullD = (z) => 3.0 * (1 - clamp((z - 1) / 8.4) ** 3.0) * (1 - 0.12 * clamp((-z - 3) / 6) ** 2);
const deckY = (z) => 1.35 + 1.5 * clamp(z / 10) ** 2 + 0.3 * clamp(-z / 9) ** 2;
const railY = (z) => deckY(z) + 0.85 + 0.35 * sstep(4, 7, z);

/** The trawler, all from code. Vertex: place, normal, material. */
function boatMesh() {
  const V = [], I = [];
  const sheet = (f, nu, nv, mat, mirror = false) => {
    for (const m of mirror ? [1, -1] : [1]) {
      const at = V.length / 7, P = [];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = f(i / nu, j / nv); P.push([p[0] * m, p[1], p[2]]); }
      const g = (i, j) => P[clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) V.push(...g(i, j), ...norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)))), mat);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at + i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  };
  // a box with its edges planed off; `lean` shifts the top along z
  const box = (c, s, mat, bev = 0.04, lean = 0) => {
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, nu = Math.max(1, Math.round(s[u] * 2 / 0.7)), nv = Math.max(1, Math.round(s[v] * 2 / 0.7));
      const at = V.length / 7, pt = (a, b, out) => { const p = [0, 0, 0]; p[ax] = sg * (s[ax] - (out ? bev : 0)); p[u] = a * (s[u] - (out ? 0 : bev)); p[v] = b * (s[v] - (out ? 0 : bev)); p[2] += lean * (p[1] / s[1]); return p.map((x, i) => x + c[i]); };
      const n = [0, 0, 0]; n[ax] = sg;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) V.push(...pt(i / nu * 2 - 1, j / nv * 2 - 1, false), ...n, mat);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at + i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
      // the planed edge towards +u and -u
      for (const e of [-1, 1]) {
        const k = V.length / 7, nn = [0, 0, 0]; nn[ax] = sg * 0.7071; nn[u] = e * 0.7071;
        const p2 = (b, far) => { const p = [0, 0, 0]; p[ax] = sg * (s[ax] - (far ? bev : 0)); p[u] = e * (s[u] - (far ? 0 : bev)); p[v] = b * (s[v] - bev); p[2] += lean * (p[1] / s[1]); return p.map((x, i) => x + c[i]); };
        for (const [b, far] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) V.push(...p2(b, far), ...nn, mat);
        I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  };
  const rod = (a, b, r0, r1, mat, n = 8) => {
    const d = norm(sub(b, a)), e = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), f = cross(d, e), at = V.length / 7;
    for (const [p, r] of [[a, r0], [b, r1]]) for (let i = 0; i < n; i++) { const t = i / n * TAU, q = e.map((x, k) => x * Math.cos(t) + f[k] * Math.sin(t)); V.push(...p.map((x, k) => x + q[k] * r), ...q, mat); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(at + i, at + j, at + n + i, at + j, at + n + j, at + n + i); }
  };
  const disc = (c, ax, r, mat, n = 14) => sheet((u, v) => { const t = v * TAU, e = norm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), f = cross(ax, e); return c.map((x, k) => x + (e[k] * Math.cos(t) + f[k] * Math.sin(t)) * r * Math.max(u, 0.01)); }, 1, n, mat);
  const ring = (c, ax, R, r, mat, n = 18) => { const e = norm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), f = cross(ax, e); sheet((u, v) => { const t = u * TAU, p = v * TAU, q = R + r * Math.cos(p); return c.map((x, k) => x + (e[k] * Math.cos(t) + f[k] * Math.sin(t)) * q + ax[k] * r * Math.sin(p)); }, n, 8, mat); };
  // a wire that hangs a little
  const wire = (a, b, sag = 0.25, n = 5) => { let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = a.map((x, k) => mix(x, b[k], t)); q[1] -= sag * 4 * t * (1 - t); rod(p, q, 0.02, 0.02, 9, 5); p = q; } };

  // hull: keel to bulwark, flared and raked forward
  const zOf = (u) => -9 + 18 * (1 - (1 - u) ** 1.35) ** 0.92, rake = (z, y) => 1.5 * clamp((z - 3) / 6) ** 2 * (y / 3.2);
  const side = (u, v) => {
    const z = zOf(u), top = railY(z), y = mix(-1.75, top, v), w = hullW(z), dk = hullD(z);
    const x = y < 0 ? w * Math.max(0, 1 - Math.abs(y / 1.78) ** 2.6) ** 0.6 : mix(w, dk, clamp(y / (top - 0.3)) ** mix(0.8, 1.7, clamp(z / 8)));
    return [Math.max(x, 0.05), y, z + rake(z, y)];
  };
  sheet(side, 54, 22, 0, true);
  sheet((u, v) => { const p = side(0, v); return [p[0] * (u * 2 - 1), p[1], -9 - 0.25 * (1 - (u * 2 - 1) ** 2)]; }, 10, 14, 0);          // transom
  sheet((u, v) => { const p = side(u, 1), y = mix(p[1], deckY(zOf(u)) - 0.02, v); return [Math.max(0.02, p[0] - 0.13), y, p[2]]; }, 54, 3, 1, true); // inside of the bulwark
  sheet((u, v) => { const p = side(u, 1); const a = v * TAU; return [p[0] - 0.06 + 0.13 * Math.cos(a), p[1] + 0.02 + 0.07 * Math.sin(a), p[2]]; }, 54, 8, 4, true); // cap rail
  for (const k of [0.62, 0.36]) sheet((u, v) => { const t = mix(0.0, 0.97, u), p = side(t, k + (k > 0.5 ? 0.06 * t : 0.30 * t * t)); const a = v * Math.PI - Math.PI / 2; return [p[0] + 0.13 * Math.cos(a) - 0.02, p[1] + 0.09 * Math.sin(a), p[2]]; }, 54, 5, 4, true); // rubbing strakes
  sheet((u, v) => { const z = mix(-9, 6.2, u), x = (hullD(z) - 0.08) * (v * 2 - 1); return [x, deckY(z) + 0.05 * (1 - (v * 2 - 1) ** 2), z]; }, 30, 12, 2);
  // raised foredeck with its bulkhead
  sheet((u, v) => { const t = mix(0.74, 1, u), p = side(t, 1); return [(p[0] - 0.05) * (v * 2 - 1), p[1] - 0.16 + 0.10 * (1 - (v * 2 - 1) ** 2), p[2]]; }, 14, 12, 2);
  { const p = side(0.74, 1); box([0, mix(deckY(p[2]), p[1], 0.5) - 0.1, p[2]], [p[0] - 0.1, (p[1] - deckY(p[2])) / 2 + 0.05, 0.05], 1); }
  const fore = (t, h) => { const p = side(t, 1); return [p[0] - 0.12, p[1] + h, p[2]]; };
  for (const sd of [-1, 1]) { // railing round it
    let last = null;
    for (let i = 0; i <= 7; i++) { const t = mix(0.745, 0.985, i / 7), a = fore(t, 0), b = fore(t, 0.85), m = fore(t, 0.45); for (const p of [a, b, m]) p[0] *= sd; rod(a, b, 0.03, 0.03, 4, 5); if (last) { rod(last[0], b, 0.028, 0.028, 4, 5); rod(last[1], m, 0.02, 0.02, 4, 4); } last = [b, m]; }
  }
  box([0, 3.35, 7.5], [0.55, 0.28, 0.35], 4, 0.06); rod([-0.75, 3.5, 7.5], [0.75, 3.5, 7.5], 0.22, 0.22, 4, 10);  // windlass
  rod([0.9, 3.0, 8.2], [0.9, 3.5, 8.2], 0.11, 0.13, 4); rod([-0.9, 3.0, 8.2], [-0.9, 3.5, 8.2], 0.11, 0.13, 4);
  box([2.05, 2.15, 7.7], [0.12, 0.40, 0.10], 4, 0.03); box([-2.05, 2.15, 7.7], [0.12, 0.40, 0.10], 4, 0.03);

  // deckhouse and wheelhouse
  box([0, 2.45, 2.8], [1.75, 1.25, 2.2], 1, 0.08);
  box([0, 3.74, 2.75], [1.98, 0.06, 2.45], 4, 0.03);
  box([0, 4.85, 3.35], [1.55, 1.10, 1.55], 1, 0.10, 0.16);
  box([0, 6.03, 3.45], [1.80, 0.08, 1.90], 1, 0.04);
  const pane = (c, s, lean = 0) => { box([c[0], c[1], c[2]], s.map((x) => x + 0.055), 4, 0.03, lean); const k = s.indexOf(Math.min(...s)), sg = Math.sign(k === 2 ? c[2] - 3.35 : c[0]); const t = [...c]; t[k] += sg * 0.035; box(t, s.map((x, i) => (i === k ? x + 0.025 : x)), 3, 0.01, lean); };
  for (let i = 0; i < 5; i++) pane([(i - 2) * 0.58, 5.18, 4.96], [0.225, 0.36, 0.02], 0.05);
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) pane([sd * 1.56, 5.18, 2.45 + i * 0.88], [0.02, 0.36, 0.33], 0.05);
  for (const x of [-0.95, 0.95]) pane([x, 5.18, 1.80], [0.34, 0.33, 0.02], 0.05);
  for (const sd of [-1, 1]) for (const z of [1.5, 2.6, 3.9]) { ring([sd * 1.77, 2.75, z], [sd, 0, 0], 0.21, 0.045, 4, 14); disc([sd * 1.78, 2.75, z], [sd, 0, 0], 0.20, 3); }
  for (const [x, z, y, n] of [[0.0, 1.76, 4.72, 2], [-0.75, 0.56, 2.35, 2]]) { box([x, y, z], [0.37, 0.90, 0.045], 4, 0.03); rod([x + 0.24, y - 0.1, z - 0.08], [x + 0.24, y + 0.08, z - 0.08], 0.025, 0.025, 1, 5); if (n && y < 3) disc([x, y + 0.45, z - 0.06], [0, 0, -1], 0.15, 3); }
  // railings on the deckhouse and the roof
  const railing = (pts, y, h, step = 0.8) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j <= n; j++) { const x = mix(a[0], b[0], j / n), z = mix(a[1], b[1], j / n); rod([x, y, z], [x, y + h, z], 0.024, 0.024, 4, 4); } for (const f of [1, 0.52]) rod([a[0], y + h * f, a[1]], [b[0], y + h * f, b[1]], 0.026, 0.026, 4, 5); } };
  railing([[-1.9, 1.7], [-1.9, 0.4], [1.9, 0.4], [1.9, 1.7]], 3.78, 0.95);
  railing([[-1.7, 5.0], [-1.7, 1.7], [1.7, 1.7], [1.7, 5.0]], 6.1, 0.55, 1.1);
  // funnel, raft, vents, lifebuoys
  sheet((u, v) => { const a = v * TAU, r = mix(0.46, 0.36, u); return [1.15 + r * Math.cos(a), mix(3.7, 5.9, u), 1.0 + r * 1.2 * Math.sin(a) - 0.25 * u]; }, 5, 16, 8);
  ring([1.15, 5.9, 0.75], [0, 1, 0], 0.37, 0.05, 4, 16); rod([1.15, 5.6, 0.75], [1.15, 6.5, 0.62], 0.13, 0.13, 4, 8);
  rod([-1.45, 4.10, 0.95], [-0.25, 4.10, 0.95], 0.30, 0.30, 1, 14); disc([-1.45, 4.1, 0.95], [-1, 0, 0], 0.3, 1); disc([-0.25, 4.1, 0.95], [1, 0, 0], 0.3, 1);
  for (const sd of [-1, 1]) ring([sd * 1.95, 4.35, 1.05], [sd, 0, 0], 0.29, 0.075, 8, 18);
  for (const x of [-1.3, 1.3]) { rod([x, 1.4, 5.4], [x, 2.9, 5.4], 0.13, 0.13, 1); ring([x, 3.0, 5.5], [0, 0.35, 0.94], 0.17, 0.05, 1, 12); }

  // mast, yards, scanner, derrick
  rod([0, 6.0, 3.0], [0, 11.2, 2.75], 0.13, 0.06, 4, 8);
  rod([-1.2, 9.2, 2.86], [1.2, 9.2, 2.86], 0.045, 0.045, 4, 6);
  rod([0, 8.2, 2.9], [0, 8.2, 3.7], 0.05, 0.05, 4, 6); box([0, 8.32, 3.7], [0.24, 0.10, 0.20], 1, 0.03); box([0, 8.50, 3.7], [0.95, 0.06, 0.07], 1, 0.02);
  for (const [x, h] of [[-1.15, 1.6], [0.6, 1.1], [1.15, 1.9]]) rod([x, 9.2, 2.86], [x, 9.2 + h, 2.86], 0.018, 0.012, 9, 4);
  rod([0, 3.9, 0.3], [0.0, 7.6, -5.2], 0.11, 0.07, 4, 8);
  // lamps in their housings
  for (const [x, y, z, s] of [[-0.55, 6.42, 5.12, 1], [0.55, 6.42, 5.12, 1], [-0.8, 6.42, 1.58, -1], [0.8, 6.42, 1.58, -1]]) { box([x, y, z], [0.19, 0.14, 0.11], 4, 0.03); box([x, y - 0.02, z + s * 0.10], [0.15, 0.10, 0.025], 7, 0.01); rod([x, 6.1, z], [x, 6.3, z], 0.03, 0.03, 4, 5); }

  // working deck: gantry, drum, winch, hatch, boxes, nets, doors
  for (const sd of [-1, 1]) {
    rod([sd * 2.35, 1.4, -7.5], [sd * 1.95, 6.6, -7.3], 0.16, 0.13, 8, 10);
    rod([sd * 2.35, 1.5, -5.2], [sd * 2.02, 5.6, -7.25], 0.09, 0.08, 8, 8);
    for (let i = 0; i < 7; i++) rod([sd * mix(2.3, 2.0, i / 7), 2.0 + i * 0.6, -7.68], [sd * mix(1.95, 1.65, i / 7), 2.0 + i * 0.6, -7.68], 0.02, 0.02, 4, 4);
    box([sd * 2.55, 2.75, -8.35], [0.07, 1.0, 0.62], 4, 0.05); rod([sd * 2.55, 3.7, -8.35], [sd * 2.0, 6.5, -7.6], 0.03, 0.03, 9, 4);
    rod([sd * 1.1, 6.45, -7.3], [sd * 1.1, 5.9, -7.4], 0.03, 0.03, 4, 4); rod([sd * 1.1 - 0.08, 5.75, -7.4], [sd * 1.1 + 0.08, 5.75, -7.4], 0.2, 0.2, 4, 12);
    wire([sd * 1.1, 5.6, -7.4], [sd * 0.55, 2.5, -1.3], 0.35);
    ring([sd * 1.45, 2.55, -5.2], [1, 0, 0], 1.0, 0.06, 4, 22); disc([sd * 1.47, 2.55, -5.2], [1, 0, 0], 0.98, 4, 22); box([sd * 1.75, 1.9, -5.2], [0.12, 0.65, 0.3], 4);
  }
  rod([-2.15, 6.6, -7.3], [2.15, 6.6, -7.3], 0.17, 0.17, 8, 10); rod([-2.0, 5.5, -7.35], [2.0, 5.5, -7.35], 0.07, 0.07, 8, 8);
  const lump = (x, y) => Math.sin(x * 7.1 + y * 3.3) * 0.5 + Math.sin(x * 13.7 - y * 9.1) * 0.3 + Math.sin(y * 17.3 + x * 4.0) * 0.2;
  sheet((u, v) => { const a = v * TAU, x = (u * 2 - 1) * 1.42, r = 0.74 + 0.09 * lump(x * 1.3, Math.cos(a) * 2); return [x, 2.55 + r * Math.sin(a), -5.2 + r * Math.cos(a)]; }, 20, 24, 5);
  rod([-1.0, 2.05, -1.1], [1.0, 2.05, -1.1], 0.36, 0.36, 9, 14); for (const x of [-1.05, 0, 1.05]) { ring([x, 2.05, -1.1], [1, 0, 0], 0.50, 0.05, 4, 16); disc([x, 2.05, -1.1], [1, 0, 0], 0.5, 4, 16); } box([0, 1.55, -1.1], [1.3, 0.16, 0.5], 4);
  box([0, 1.62, -2.9], [0.85, 0.24, 0.75], 4, 0.06); box([0, 1.90, -2.9], [0.92, 0.05, 0.82], 8, 0.03);
  for (const [x, y, z, m] of [[-1.95, 1.62, -2.5, 8], [-1.95, 1.62, -3.3, 1], [-1.97, 2.06, -2.6, 1], [-1.95, 1.62, -1.7, 8], [-1.92, 2.06, -1.75, 8]]) box([x, y, z], [0.30, 0.20, 0.36], m, 0.03);
  for (const [x, z, rx, rz, h] of [[1.75, -2.7, 0.75, 1.3, 0.75], [1.2, -7.0, 0.9, 0.7, 0.6], [-1.3, -7.1, 0.8, 0.65, 0.5]]) sheet((u, v) => { const a = v * TAU, r = Math.sin(u * Math.PI / 2), k = 1 + 0.16 * lump(a, u * 2); return [x + rx * r * k * Math.cos(a), deckY(z) + h * Math.cos(u * Math.PI / 2) * (1 + 0.22 * lump(a * 0.7 + 2, u * 3)), z + rz * r * k * Math.sin(a)]; }, 12, 26, 5);
  for (const [x, y, z] of [[1.9, 2.2, -2.0], [1.5, 2.25, -3.3], [1.95, 2.05, -3.6], [-1.1, 2.2, -7.3]]) sheet((u, v) => { const a = u * Math.PI, b = v * TAU; return [x + 0.17 * Math.sin(a) * Math.cos(b), y + 0.17 * Math.cos(a), z + 0.17 * Math.sin(a) * Math.sin(b)]; }, 8, 10, 8);
  // tyres on chains along the sides
  for (const sd of [-1, 1]) for (const u of [0.13, 0.27, 0.41, 0.56]) { const p = side(u, 0.70), q = side(u, 0.99), x = p[0] + 0.17; ring([sd * x, p[1] - 0.15, p[2]], [1, 0, 0], 0.34, 0.145, 6, 20); rod([sd * x, p[1] + 0.15, p[2]], [sd * (q[0] + 0.02), q[1], q[2]], 0.03, 0.03, 4, 5); }
  // rigging
  const top = [0, 10.9, 2.77], bow = side(0.995, 1);
  wire(top, [0, bow[1] + 0.7, bow[2] - 0.1], 0.5, 8); wire(top, [1.95, 6.7, -7.3], 0.5, 8); wire(top, [-1.95, 6.7, -7.3], 0.5, 8);
  for (const sd of [-1, 1]) { wire([0, 9.9, 2.8], [sd * 2.75, railY(0.2), 0.2], 0.05, 3); wire([0, 9.9, 2.8], [sd * 2.75, railY(1.2), 1.2], 0.05, 3); wire([sd * 1.2, 9.2, 2.86], [sd * 1.7, 6.6, 1.7], 0.05, 2); }
  wire([0, 10.2, 2.8], [0, 7.5, -5.1], 0.15, 5); wire([0, 7.5, -5.2], [0.0, 3.4, -5.0], 0, 2);
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}

/** How open to the sky each vertex is: a few rays against the big shapes. */
function openness(V) {
  const n = V.length / 7, O = new Float32Array(n), R = [];
  for (let i = 0; i < 14; i++) { const y = (i + 0.5) / 14, a = i * 2.39996, r = Math.sqrt(1 - y * y); R.push([r * Math.cos(a), y, r * Math.sin(a)]); }
  const B = [...BLOCKS, [2.85, 1.4, -2.5, 0.1, 0.8, 6.5], [-2.85, 1.4, -2.5, 0.1, 0.8, 6.5], [0, 3.74, 2.75, 1.95, 0.05, 2.4], [0, 6.03, 3.45, 1.78, 0.06, 1.85]];
  for (let v = 0; v < n; v++) {
    let s = 0, w = 0;
    const o = [0, 1, 2].map((k) => V[v * 7 + k] + V[v * 7 + 3 + k] * 0.10);
    for (const d of R) {
      const c = Math.max(0.15, d[0] * V[v * 7 + 3] + d[1] * V[v * 7 + 4] + d[2] * V[v * 7 + 5]);
      let hit = 0;
      for (const b of B) {
        let t0 = 0, t1 = 5;
        for (let k = 0; k < 3; k++) { const i = 1 / (d[k] || 1e-6), a = (b[k] - o[k]) * i, r = Math.abs(i) * b[k + 3]; t0 = Math.max(t0, a - r); t1 = Math.min(t1, a + r); }
        if (t1 > t0 + 0.02) { hit = 1; break; }
      }
      w += c; s += c * (1 - hit);
    }
    O[v] = 0.12 + 0.88 * s / w;
  }
  return O;
}

// where the camera stands: round from ahead, off, up; how it drifts; how wide; the lighthouse off the middle of the view
const SHOTS = [
  { az: 3.72, r: 21.5, h: 4.6, turn: -0.030, wide: 0.50, house: -0.42 },
  { az: 2.05, r: 19.5, h: 3.2, turn: 0.034, wide: 0.52, house: 0.50 },
  { az: 3.36, r: 23.0, h: 8.6, turn: 0.022, wide: 0.54, house: 0.40 },
  { az: 0.92, r: 20.0, h: 3.0, turn: 0.036, wide: 0.50, house: -0.50 },
  { az: 2.72, r: 17.5, h: 3.4, turn: 0.030, wide: 0.52, house: 0.46 },
  { az: 4.32, r: 20.5, h: 5.2, turn: -0.034, wide: 0.50, house: -0.48 },
];

export class HeavyWeather {
  constructor() {
    this.name = 'Heavy Weather';
    this.fx = { bloom: 0.5, threshold: 0.66, knee: 0.3, vignette: 0.26, grain: 0, sharpen: 0 };
    this.seed = Math.floor(Math.random() * 1e6) + 1;
    this.mood = Math.floor(Math.random() * MOODS.length);
    this._clear();
  }

  preset(i) { this.mood = i % MOODS.length; }

  _clear() {
    this.S = 0; this.time = 0; this.age = 0;
    this.y = this.yb = 0; this.vy = 0; this.pitch = this.pb = 0; this.dip = this.dipTo = 0; this.vp = 0; this.roll = 0; this.vr = 0; this.fresh = true;
    this.ph = SWELL.map((_, i) => (i * 2.4) % TAU);
    this.walls = [];                     // { z, a, goal, w, c, seed, t, hit }
    this.sheets = [];
    this.bits = [];
    this.bass = 0; this.len = 1; this.rage = 0.35; this.speed = 5;
    this.slam = 0; this.slap = 0; this.slapSide = 1; this.gust = 0;
    this.fl = { t: 9, k: 0, d: [0, 0.3, 1] };
    this.beam = { a: 0, to: 0, k: 0.25 };
    this.flow = 0; this.drift = [0, 0]; this.fall = [0, 0, 0]; this.due = 0;
    this.since = this.quiet = 0; this.shot = 0; this.shotT = 0; this.cam = null; this.look = null;
  }

  _r() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  warm() {
    this.k ||= new GLKit();
    const k = this.k;
    if (!k.ok) return;
    this.pNoise ||= k.program(NOISE_FRAG);
    this.pRip ||= k.program(RIP_FRAG);
    this.pFoam ||= k.program(FOAM_FRAG);
    this.pWater ||= k.program(WATER_FRAG, WATER_VERT);
    this.pBoat ||= k.program(BOAT_FRAG, BOAT_VERT);
    this.pSky ||= k.program(SKY_FRAG);
    this.pSprite ||= k.program(SPRITE_FRAG, SPRITE_VERT);
    this.pSheet ||= k.program(SHEET_FRAG, SHEET_VERT);
    this.pRain ||= k.program(RAIN_FRAG, RAIN_VERT);
    this.pBeam ||= k.program(BEAM_FRAG, BEAM_VERT);
    this.pPost ||= k.program(POST_FRAG);
  }

  release() {
    const k = this.k, gl = k?.gl;
    if (!k?.ok) return;
    this._freeSized();
    if (this.geo) {
      for (const v of this.geo.vaos) gl.deleteVertexArray(v);
      for (const b of this.geo.bufs) gl.deleteBuffer(b);
      this.geo = null;
    }
    for (const n of ['noise', 'rip', 'foamA', 'foamB']) { k.free(this[n]); this[n] = null; }
    this.q = undefined;
    this._clear();
    this.mood = (this.mood + 1) % MOODS.length;
  }

  _freeSized() {
    const k = this.k, gl = k.gl, t = this.rt;
    if (!t) return;
    k.free(t.scene);
    gl.deleteFramebuffer(t.ms.fbo); gl.deleteRenderbuffer(t.ms.c); gl.deleteRenderbuffer(t.ms.d);
    this.rt = null;
  }

  _geometry() {
    const gl = this.k.gl, vaos = [], bufs = [];
    const buf = (data, type = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(type, b); gl.bufferData(type, data, use); return b; };
    const attr = (i, n, stride, at, div = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, div); };
    const vao = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    const mesh = boatMesh();
    const boat = vao();
    buf(mesh.V); attr(0, 3, 7, 0); attr(1, 4, 7, 3);
    buf(openness(mesh.V)); attr(2, 1, 1, 0);
    buf(mesh.I, gl.ELEMENT_ARRAY_BUFFER);

    const sprite = vao();
    this.sprData = new Float32Array(MAX_SPR * SPR);
    const sprBuf = buf(this.sprData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) attr(i, 4, SPR, i * 4, 1);

    const sheet = vao(), V = [], I = [], NU = 44, NV = 18;
    for (const sd of [-1, 1]) {
      const at = V.length / 3;
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) V.push(i / NU, j / NV, sd);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = at + i * (NV + 1) + j, b = a + NV + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    buf(new Float32Array(V)); attr(0, 3, 3, 0);
    buf(new Uint16Array(I), gl.ELEMENT_ARRAY_BUFFER);
    this.sheetData = new Float32Array(SHEETS * 8);
    const sheetBuf = buf(this.sheetData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.geo = { vaos, bufs, boat, sprite, sheet, sprBuf, sheetBuf, boatN: mesh.I.length, sheetN: I.length };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      for (const [n, p] of [['noise', this.pNoise], ['rip', this.pRip]]) {
        this[n] = k.target(512, 512, { wrap: 'repeat' });
        k.pass(p, {}, this[n]);
        gl.bindTexture(gl.TEXTURE_2D, this[n].tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      }
      this.foamA = k.target(512, 512, { wrap: 'repeat' });
      this.foamB = k.target(512, 512, { wrap: 'repeat' });
    }
    if (!this.geo) this._geometry();
    const want = detail === 0 || PHONE ? 2 : 4;
    if (this.rt && this.rt.W === W && this.rt.H === H && this.rt.want === want) return;
    this._freeSized();
    const scene = k.target(W, H);
    let fmt = { rgba8: gl.RGBA8, rgba16f: gl.RGBA16F }[scene.format];
    if (k.floatRT) { // no alpha is needed, and this is half the memory
      fmt = gl.R11F_G11F_B10F;
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, W, H, 0, gl.RGB, gl.HALF_FLOAT, null);
    }
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
    const samples = Math.min(want, can && can.length ? can[0] : 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; };
    const ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.rt = { W, H, want, scene, ms };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.ready(this.pNoise, this.pRip, this.pFoam, this.pWater, this.pBoat, this.pSky, this.pSprite, this.pSheet, this.pRain, this.pBeam, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0b1014'); g.addColorStop(0.5, '#27343a'); g.addColorStop(1, '#050b0a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = clamp(dt || 0.016, 0.001, 0.1);
    k.begin(w, h, BUDGET);
    this._targets();
    this._step(audio, dt);
    const U = this._view(dt, w / h), D = k.detail, fine = Math.max(0, D - 1) / 2;
    this.q = this.q === undefined ? fine : this.q + clamp(fine - this.q, -dt, dt);
    U.uFine = this.q;

    const { geo, rt } = this;
    const put = (b, data, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n); gl.bindBuffer(gl.ARRAY_BUFFER, null); };
    const nSpr = this._sprites(), nSheet = this._sheetData();
    put(geo.sprBuf, this.sprData, nSpr * SPR);
    put(geo.sheetBuf, this.sheetData, nSheet * 8);

    k.pass(this.pFoam, { ...U, uOld: this.foamA, uDt: dt, uSlam: this.slam, uSlap: [this.slapSide, this.slap, 0], uWay: clamp(this.speed / 8) }, this.foamB);
    [this.foamA, this.foamB] = [this.foamB, this.foamA];
    U.uFoam = this.foamA;

    const T = rt.ms;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    U.uPx = 1.1 / T.H;
    k.use(this.pBoat, U, T);
    gl.bindVertexArray(geo.boat);
    gl.drawElements(gl.TRIANGLES, geo.boatN, gl.UNSIGNED_INT, 0);
    const N = [190, 330, 400, 460][D];
    k.use(this.pWater, { ...U, uN: N }, T);
    gl.bindVertexArray(k.h.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, N * (2 * N + 4));
    gl.depthRange(1, 1);
    k.pass(this.pSky, U, T);
    gl.depthRange(0, 1);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    k.use(this.pBeam, U, T);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 82);
    if (nSheet) { k.use(this.pSheet, U, T); gl.bindVertexArray(geo.sheet); gl.drawElementsInstanced(gl.TRIANGLES, geo.sheetN, gl.UNSIGNED_SHORT, 0, nSheet); }
    if (nSpr) { k.use(this.pSprite, U, T); gl.bindVertexArray(geo.sprite); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSpr); }
    gl.bindVertexArray(k.h.vao);
    k.use(this.pRain, U, T);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round([700, 1300, 2000, 2600][D] * (0.35 + 0.65 * this.rage)));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pPost, { uTex: rt.scene }, null);
    k.blit(ctx, w, h);
  }

  // ---- the sea, as the shaders have it

  _sea(x, z, ahead = 0) {
    let h = 0;
    for (let i = 0; i < SW; i++) {
      const w = this.W[i], a = w[0] * x + w[1] * z + w[2] + ahead * w[4];
      h += w[3] * (Math.exp(1.3 * (Math.sin(a + 0.38 * Math.sin(a)) - 1)) - 0.4);
    }
    for (const k of this.walls) {
      const u = (z - (k.z - k.c * ahead) - x * x * 0.0045 - 2.2 * Math.sin(x * 0.085 + k.seed)) / k.w, r = Math.sqrt(u * u + 0.05), v = u + 1.9;
      h += this._tall(k, k.z) * Math.exp(-x * x * 0.0007) * (1 + 0.18 * Math.sin(x * 0.17 + k.seed * 3)) * (1.35 * Math.exp(-1.25 * (1.12 * r - 0.3 * u)) - 0.3 * Math.exp(-0.9 * v * v));
    }
    return h;
  }

  /** The same as it is drawn, pressed flat against the hull. */
  _drawn(x, z, ahead) {
    const a = 0.58 * Math.max(0, Math.abs(x) - 2.9), b = Math.max(0, Math.abs(z) - 9), w = 0.95 * Math.exp(-0.085 * (a * a + b * b)), l = this._line();
    return mix(this._sea(x, z, ahead), l[0] + 0.9 + l[1] * x + l[2] * z, w);
  }

  /** A wall rises where it is born and is spent once it has gone by. */
  _tall(k, z) { return k.a * sstep(-23, 2, z); }

  _swell() { // wave vector, phase, height, and how fast the phase runs past the boat
    const up = 0.62 + 0.38 * this.rage;
    this.W = SWELL.map(([l, a, h], i) => {
      const big = i < 3, L = l * (big ? this.len : 1), k = TAU / L, kz = k * Math.cos(a), om = Math.sqrt(G * k);
      return [k * Math.sin(a), kz, this.ph[i], h * up * (i < 2 ? 0.95 + 0.45 * this.bass : 1), om + kz * this.speed];
    });
  }

  // ---- what is heard

  _step(audio, dt) {
    const h = audio.hear, on = audio.musicActive ? 1 : 0;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    if (h.kickEnv < 0.35) this.bass = ease(this.bass, clamp(h.bass * 1.3 - 0.12), 5, 1.6);
    this.len = ease(this.len, 1.22 - 0.5 * clamp(h.bassPitch), 0.7, 0.7);
    this.age += on ? dt : -dt * 0.5; this.age = clamp(this.age, 0, 40);
    this.rage = ease(this.rage, on ? 0.55 + 0.45 * sstep(0, 26, this.age) : 0.30, 0.5, 0.35);
    this.speed = ease(this.speed, 4.5 + 3 * on, 0.8, 0.5);
    for (const n of ['slam', 'slap']) this[n] *= Math.exp(-dt * 5);
    this.gust *= Math.exp(-dt * 7);
    this.beam.k = ease(this.beam.k, 0.16, 1, 1.9);
    this.time += dt; this.since += dt; this.shotT += dt;

    let kick = h.kick || (h.drop ? 1 : 0);
    const soft = !kick && audio.beat && on && this.quiet > 3;      // no drum: still in time, but gently
    this.quiet = kick ? 0 : this.quiet + dt;
    if (soft) kick = 0.3;
    let T = audio.tempoLocked ? audio.beatInterval : 0.52;
    while (T < 0.62) T *= 2;
    while (T > 1.24) T /= 2;
    if (kick) this._kick(kick, T, h.drop, soft ? 0.5 : 1);
    if (h.snare) this._snare(h.snare);
    if (h.hat) this._gust(h.hat);
    if (h.note) { const b = clamp(h.pitch * 1.25 - 0.12) - 0.5; this.beam.to = (b < 0 ? -0.42 : 0.42) + 1.1 * b;   // low notes one way, high ones the other, never down the lens
      this.beam.k = Math.max(this.beam.k, 0.55 + 0.75 * h.note); }

    // the sea moves on, in small equal steps however long the frame was
    const n = Math.ceil(dt / 0.0085), s = dt / n;
    for (let i = 0; i < n; i++) this._float(s);
    this.S = (this.S + this.speed * dt) % LOOP;
    this.flow = (this.flow + dt * 0.0022) % 1;
    this.drift = this.drift.map((v, i) => (v - dt * [0.0011, 0.0034][i] * (0.6 + this.rage) + 1) % 1);
    const fall = this._fallV(), L = [56, 30, 56];
    this.fall = this.fall.map((v, i) => (((v + fall[i] * dt) % L[i]) + L[i]) % L[i]);
    this.beam.a += (this.beam.to - this.beam.a) * (1 - Math.exp(-dt * 7));
    this.fl.t += dt;
    this._spray(dt);
  }

  _fallV() { return [5 + 4 * this.gust, -15, -13 - 12 * this.gust - this.speed]; }

  _kick(k, T, drop, part) {
    this.since = 0;
    this.slam = Math.max(this.slam, (0.55 + 0.45 * k) * part);
    this.dipTo = Math.max(this.dipTo, (0.12 + 0.10 * k) * part);         // the bow goes down now, whatever the sea is doing
    this._sheet(0, (0.78 + 0.40 * k) * (0.3 + 0.7 * part));
    if (part === 1) this._burst(k);
    const tall = (drop ? 13 : 3.6 + 4.6 * k) * (0.7 + 0.3 * this.rage) * part, last = this.walls[this.walls.length - 1];
    // one wall at a time: a kick while it is on its way heaves it higher
    if (last && !drop && last.t < T * 0.8 && last.z > 11) { last.goal = Math.min(last.goal + 1.5 * k * part, 9.5); this._crest(last, k); return; }
    const from = drop ? 46 : 33, t = drop ? Math.max(T, 1.15) : T;
    const w = { z: from, a: 0, goal: tall, w: drop ? 15 : 9.6, c: (from - 8) / (t + 0.12), seed: this._r() * 6, t: 0, big: !!drop };
    this.walls.push(w);
    if (this.walls.length > KW) this.walls.shift();
    this._crest(w, k);
  }

  _sheet(side, k) {
    const [p, a, b] = this._plane();
    this.sheets.push({ t: 0, k, side, seed: this._r(), y: p, a, b, z: 0 });
    if (this.sheets.length > SHEETS) this.sheets.shift();
  }

  _snare(k) {
    const sd = this.slapSide = -this.slapSide, v = this.viewAz ?? 0;
    const a = v + (this._r() - 0.5) * 0.9, e = 0.16 + 0.16 * this._r();
    if (this.fl.t > 0.28) this.fl = { t: 0, k: 0.55 + 0.45 * k, d: norm([Math.sin(a), e, Math.cos(a)]) };
    this.slap = Math.max(this.slap, k);
    this.vr = clamp(this.vr - sd * (0.55 + 0.45 * k), -1.3, 1.3);
    this._sheet(sd, 0.50 + 0.25 * k);
    for (let i = 0; i < 12; i++) {
      const z = 4 - 9 * this._r(), x = sd * 3.1;
      this._bit({ life: 0.7 + 0.5 * this._r(), x, y: this._deckAt(x, z) + 0.3, z, vx: sd * (2 + 7 * this._r()), vy: 6 + 11 * this._r(), vz: -3, r: 0.5 + 0.6 * this._r(), grow: 2.6, e: 0.34 });
    }
  }

  _gust(k) {
    this.gust = Math.max(this.gust, 0.4 + 0.6 * k);
    const fore = this._r() < 0.5;
    for (let i = 0; i < 20 + 16 * k; i++) { // spindrift across the lamps
      const z = fore ? 9 + 15 * this._r() : 2 + 5 * this._r(), x = -8 + 13 * this._r();
      this._bit({ kind: 1, life: 0.35 + 0.3 * this._r(), x, y: this.y + 2.5 + 7 * this._r(), z, vx: 9 + 8 * this._r(), vy: -1 - 4 * this._r(), vz: -20 - 14 * this._r(), r: 0.012 + 0.014 * this._r(), grow: 0, e: 0.55 * k, g: 3, long: 0.045 });
    }
    for (let i = 0; i < 4; i++) this._bit({ life: 0.5, x: -6 + 10 * this._r(), y: this.y + 2 + 5 * this._r(), z: fore ? 20 : 7, vx: 7, vy: -1, vz: -26, r: 0.9 + 0.8 * this._r(), grow: 3, e: 0.10 * k, g: 1, long: 0.10 });
  }

  /** Spray off the bow: fine drops and the mist they leave. */
  _burst(k) {
    for (let i = 0; i < 44 + 40 * k; i++) {
      const sd = i & 1 ? 1 : -1, u = this._r() ** 1.4, z = mix(8.6, 2, u), x = sd * (hullW(z) + 0.2), q = this._r(), drop = i % 3 > 0;
      const up = (7 + 17 * q) * (0.55 + 0.5 * k);
      this._bit({ kind: drop ? 1 : 0, life: (drop ? 0.7 : 0.8) + 0.7 * this._r(), x, y: this._deckAt(x, z) + 0.4, z, vx: sd * (4 + 19 * this._r()), vy: up * 1.25, vz: 4 - 6 * u + 3 * this._r(),
        r: drop ? 0.022 + 0.04 * this._r() ** 2 : 0.5 + 0.9 * this._r(), grow: drop ? 0 : 3.8, e: drop ? 1 : 0.62, drag: drop ? 0.5 : 2.2 });
    }
  }

  /** Foam torn off the top of a wall. */
  _crest(w, k) {
    for (let i = 0; i < 16; i++) this._bit({ life: 0.9 + 0.5 * this._r(), ride: w, x: (this._r() - 0.5) * 46, y: 0, z: 0, vx: 4, vy: 3 + 5 * this._r(), vz: 9 * this._r(), r: 0.7 + 0.9 * this._r(), grow: 2.8, e: 0.30 * (0.5 + 0.5 * k), wait: 0.03 + 0.25 * this._r(), long: 0.05 });
  }

  _bit(b) { b.t = 0; b.seed = this._r(); b.kind ||= 0; b.g ??= 11; b.drag ??= 1.5; this.bits.push(b); if (this.bits.length > MAX_SPR - 60) this.bits.shift(); }

  // ---- afloat

  _plane() { const u = this._matrix().slice(3, 6); return [this.y, -u[0] / u[1], -u[2] / u[1]]; }
  /** The waterline the sea is pressed to: it gives only half way to a slam, so the bow buries. */
  _line() { const [y, a, b] = this._plane(); return [y + 2.0 * this.dip, a, b + 0.45 * this.dip]; }
  _deckAt(x, z) { const [y, a, b] = this._plane(); return y + a * x + b * z; }

  _float(dt) {
    this._swell();
    for (let i = 0; i < SW; i++) this.ph[i] = (this.ph[i] + this.W[i][4] * dt) % TAU;
    this._swell();
    for (const w of this.walls) {
      w.t += dt; w.z -= w.c * dt;
      w.a += (w.goal - w.a) * (1 - Math.exp(-dt * (w.big ? 4 : 8)));
      if (!w.hit && w.z < 9) { // it reaches the bow
        w.hit = true;
        if (w.big) { this._sheet(0, 1.35); this._burst(1); this._burst(1); this.slam = 1; }
        else if (this.since > 0.14) { this._sheet(0, 0.10 * w.goal); this.slam = Math.max(this.slam, 0.6); }
      }
    }
    this.walls = this.walls.filter((w) => w.z > -24);
    const f = [-7, -2.5, 2.5, 7].map((z) => this._sea(0, z)), l = this._sea(-3, 0), r = this._sea(3, 0);
    const yy = (f[0] + f[1] + f[2] + f[3]) / 4, pp = Math.atan((7 * (f[3] - f[0]) + 2.5 * (f[2] - f[1])) / 110.5), rr = Math.atan((r - l) / 6);
    if (this.fresh) { this.fresh = false; this.yb = yy - 0.7; this.pb = pp; this.roll = rr; }
    this.vy += (34 * (yy - 0.7 - this.yb) - 7.5 * this.vy) * dt;
    this.vp += (38 * (pp - this.pb) - 6.6 * this.vp) * dt;
    this.vr += (11 * (rr - this.roll) - 2.0 * this.vr) * dt;
    this.yb += this.vy * dt; this.pb += this.vp * dt; this.roll += this.vr * dt;
    // it can lag the water a little, never leave it or go under
    const hold = (p, v, to, m) => (this[p] > to + m ? (this[p] = to + m, this[v] = Math.min(this[v], 0)) : this[p] < to - m && (this[p] = to - m, this[v] = Math.max(this[v], 0)));
    hold('yb', 'vy', yy - 0.7, 0.7); hold('pb', 'vp', pp, 0.16); hold('roll', 'vr', rr, 0.30);
    // a slam: quick down, slow up, turning about a point near the stern
    this.dipTo *= Math.exp(-dt * 4.2);
    this.dip += (this.dipTo - this.dip) * (1 - Math.exp(-dt * 34));
    this.pitch = this.pb - this.dip; this.y = this.yb - 4.5 * this.dip;
  }

  /** Columns of the boat's rotation: its right, up and forward. */
  _matrix() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), yaw = 0.05 * Math.sin(this.time * 0.4) + 0.10 * this.roll;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), f = [sy * cp, sp, cy * cp], r0 = [cy, 0, -sy], u0 = cross(f, r0), c = Math.cos(this.roll), s = Math.sin(this.roll);
    return [...r0.map((v, i) => v * c + u0[i] * s), ...u0.map((v, i) => v * c - r0[i] * s), ...f];
  }

  _spray(dt) {
    for (const s of this.sheets) { s.t += dt; s.z += this.speed * dt; }
    this.sheets = this.sheets.filter((s) => s.t < 1.9);
    for (const b of this.bits) {
      if (b.wait > 0) { b.wait -= dt; continue; }
      if (b.ride) { const w = b.ride; b.z = w.z + b.x * b.x * 0.0045 + 2.2 * Math.sin(b.x * 0.085 + w.seed) + 1; b.y = this._sea(b.x, b.z) - 0.2; b.vz -= w.c * 0.35; b.ride = null; }
      b.t += dt;
      const q = Math.exp(-dt * b.drag);
      b.vx = 4 + (b.vx - 4) * q; b.vz = -11 + (b.vz + 11) * q; b.vy = (b.vy - b.g * dt) * Math.exp(-dt * b.drag * 0.5);
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += (b.vz - (b.g > 5 ? this.speed * 0.5 : 0)) * dt; b.r += b.grow * dt;
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
    // the wind takes the tops off the waves, all the time
    this.due += dt * (16 + 34 * this.rage);
    for (let i = 0; i < 12 && this.due > 1; i++) {
      this.due -= 1;
      const a = (this.viewAz ?? 0) + (this._r() - 0.5) * 2.4, r = 14 + 60 * this._r(), x = Math.sin(a) * r, z = Math.cos(a) * r, y = this._sea(x, z);
      if (y < 1.2 || y < this._sea(x, z - 5) + 0.3) continue;
      this._bit({ life: 1.1 + 0.8 * this._r(), x, y: y - 0.1, z, vx: 4, vy: 2.0, vz: -6, r: 0.5 + 0.8 * this._r(), grow: 1.9, e: 0.13 + 0.08 * this.rage, g: 2.5, long: 0.12 });
    }
  }

  // ---- buffers for the frame

  _sheetData() {
    this.sheets.forEach((s, i) => this.sheetData.set([s.t, s.k, s.side, s.seed, s.y, s.a, s.b, s.z], i * 8));
    return this.sheets.length;
  }

  _sprites() {
    const D = this.sprData;
    let n = 0;
    const add = (x, y, z, r, vx, vy, vz, kind, a, b, c) => { if (n < MAX_SPR) { const i = n++ * SPR; D[i] = x; D[i + 1] = y; D[i + 2] = z; D[i + 3] = r; D[i + 4] = vx; D[i + 5] = vy; D[i + 6] = vz; D[i + 7] = kind; D[i + 8] = a; D[i + 9] = b; D[i + 10] = c; D[i + 11] = 0; } };
    for (const b of this.bits) {
      if (b.wait > 0 || b.ride) continue;
      const u = b.t / b.life, e = sstep(0, 0.10, u) * (1 - u) ** 1.3 * b.e, l = b.long ?? (b.kind ? 0.022 : 0.035);
      add(b.x, b.y, b.z, b.r, b.vx * l, b.vy * l, (b.vz - this.speed) * l, b.kind, e, b.seed, 0);
    }
    // the lamps themselves, and the wet air shining round them
    const m = this._matrix(), c = MOODS[this.mood][4], lk = this.lampK;
    const lamp = (x, y, z, r, k, col, face) => {
      const p = [0, 1, 2].map((i) => m[i] * x + m[3 + i] * y + m[6 + i] * z); p[1] += this.y;
      if (face && this.cam) { const d = [0, 1, 2].map((i) => this.cam[i] - p[i]), l = Math.hypot(...d); k *= 0.25 + 0.75 * clamp(0.5 + 0.9 * face * (d[0] * m[6] + d[1] * m[7] + d[2] * m[8]) / l); p.forEach((v, i) => { p[i] = v + d[i] / l * 0.35; }); }
      add(p[0], p[1], p[2], r, 0, 0, 0, 2, col[0] * k, col[1] * k, col[2] * k);
    };
    for (const x of [-0.55, 0.55]) lamp(x, 6.4, 5.3, 2.0, 0.8 * lk, c, 1);
    for (const x of [-0.8, 0.8]) lamp(x, 6.4, 1.4, 2.0, 0.8 * lk, c, -1);
    lamp(0, 11.0, 2.8, 1.3, 0.75, [1, 0.9, 0.72]);
    lamp(0, 7.0, -7.5, 1.0, 0.5, [1, 0.86, 0.66]);
    lamp(-1.95, 5.6, 3.4, 0.9, 0.9, [1, 0.07, 0.04]);
    lamp(1.95, 5.6, 3.4, 0.9, 0.8, [0.05, 1, 0.28]);
    return n;
  }

  // ---- the camera and everything the shaders are told

  _view(dt, aspect) {
    const tall = sstep(1.3, 0.6, aspect), ease = (k) => 1 - Math.exp(-dt * k);
    if (this.shotT > 7.2 && (this.since === 0 || this.shotT > 8.6)) { this.shot = (this.shot + 1) % SHOTS.length; this.shotT = 0; this.cam = null; }
    const s = SHOTS[this.shot], az = s.az + s.turn * (this.shotT - 4) * (tall > 0.5 ? 0.7 : 1), r = s.r * mix(1.06, 1.24, tall) - 0.16 * this.shotT;
    const x = Math.sin(az) * r, z = Math.cos(az) * r;
    // high enough for the water it is about to meet, and to see the boat over what lies between
    let need = -1e9;
    for (let i = 0; i < 6; i++) {
      const a = i * 0.13;
      need = Math.max(need, this._sea(x, z, a) + s.h * 0.55 + 0.4);
      for (const f of [0.25, 0.42, 0.58, 0.72]) need = Math.max(need, Math.min((this._drawn(x * (1 - f), z * (1 - f), a) + 0.5 - f * (this.y + 1.8)) / (1 - f), this.y + 13));
    }
    const want = Math.max(need, this.y * 0.5 + s.h);
    if (!this.cam) { this.cam = [x, want, z]; this.look = this.y + 3.2; }
    this.cam[0] = x; this.cam[2] = z;
    this.cam[1] += (want - this.cam[1]) * ease(want > this.cam[1] ? 9 : 1.1);
    this.cam[1] = Math.max(this.cam[1], this._sea(x, z) + 1.1);
    this.look += (this.y + 3.2 - this.look) * ease(3.2);
    this.look = clamp(this.look, this.y + 1.4, this.y + 5.2);
    const c = this.cam, at = [0, this.look - 0.2, 0];
    const fwd = norm(sub(at, c)), r0 = norm(cross([0, 1, 0], fwd)), u0 = cross(fwd, r0), rl = 0.10 * this.roll + 0.02 * Math.sin(this.time * 0.7);
    const cr = Math.cos(rl), sr = Math.sin(rl), right = r0.map((v, i) => v * cr + u0[i] * sr), up = u0.map((v, i) => v * cr - r0[i] * sr);
    const ty = mix(s.wide, 0.80, tall), va = Math.atan2(fwd[0], fwd[2]);
    if (this.shotT === 0 || this.viewAz === undefined) this.moonAz = va + (s.house > 0 ? -0.34 : 0.34) * mix(1, 0.6, tall);
    this.viewAz = va;
    if (this.shotT < 0.02 || this.houseAz === undefined) this.houseAz = va + s.house * mix(1, 0.55, tall);
    const f = this.fl, fk = 0.5 * f.k * (Math.exp(-f.t * 9) + 0.55 * Math.exp(-(((f.t - 0.13) / 0.035) ** 2)) + 0.16 * Math.exp(-f.t * 2.6)) * (f.t < 3 ? 1 : 0);
    const lk = this.lampK = 1, H = [Math.sin(this.houseAz) * 290, Math.cos(this.houseAz) * 290];
    const M = this._matrix(), [py, pa, pb] = this._line(), walls = new Float32Array(KW * 4).fill(1);
    for (let i = 0; i < KW; i++) { const w = this.walls[i]; walls.set(w ? [w.z, this._tall(w, w.z), w.w, w.seed] : [-400, 0, 7, 0], i * 4); }
    const P = MOODS[this.mood];
    return {
      uCam: c, uRight: right, uUp: up, uFwd: fwd, uTan: [ty * aspect, ty], uMoon: norm([Math.sin(this.moonAz), 0.27, Math.cos(this.moonAz)]), uPal: new Float32Array(P.flat()),
      uBoat: [0, this.y, 0], uBM: new Float32Array(M), uPlane: [py, pa, pb], uFl: [...f.d, fk], uS: this.S, uRage: this.rage, uLampK: lk, uNoise: this.noise, uRip: this.rip,
      uW: new Float32Array(this.W.flatMap((w) => [w[0], w[1], w[2], w[3]])), uK: walls, uBox: new Float32Array(BLOCKS.flat()),
      uBeam: [H[0], H[1], this.houseAz + Math.PI + this.beam.a, this.beam.k], uLight: [this.houseAz, 0, 0.25 + 0.9 * this.beam.k * (1 - Math.min(1, Math.abs(this.beam.a) * 0.9)), 0],
      uFlow: this.flow, uDrift: this.drift, uTime: this.time % 1000, uWet: this.slam, uSlam: this.slam, uFall: this.fall, uFallV: this._fallV(), uGust: this.gust,
    };
  }
}
