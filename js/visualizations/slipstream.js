/**
 * Slipstream: a jet flat out down a drowned basalt canyon at last light, and
 * the music throws the canyon up in its way.
 *
 * What is heard becomes something in the path one beat ahead, so it bursts up
 * on one beat and is missed by a couple of metres on the next (see
 * lib/hearing.js):
 *   kick    a stand of hexagonal columns erupts from the river, joints still
 *           glowing, exactly where the jet was heading; it breaks left or right
 *   snare   a lance of pale crystal is thrust across from one bank; the jet
 *           ducks under it or hops over it
 *   melody  a humming filament is strung between the banks, as high as the
 *           note and in its colour; the jet slips past it
 *   hats    bright splinters stream by on every side
 *   bass    the banks themselves heave in long swells, short ones for a higher
 *           note, with molten light between the feet of the columns
 *   drop    a surge of speed and a full roll
 * Without music the jet weaves quietly down an open river.
 *
 * It never hits anything by construction, not by reaction. The path is a list
 * of points to be at (`wx` across, `wy` up), each met exactly. An obstacle is
 * placed after its point is chosen, at least a wing away from it.
 *
 * Per frame: a mirrored half-size view for the water -> the view itself with
 * MSAA, its alpha holding distance -> sunbeams -> motion blur from that
 * distance, and tone mapping. The world is straight; the river's bends are put
 * in by the vertex shaders, so near the jet nothing moves sideways.
 */
import { GLKit } from '../lib/glhost.js?v=14';

const BUDGET = 1.9e6;
const R = 4.4, DX = R * Math.sqrt(3), DZ = R * 1.5; // the lattice of the banks
const ROWS = 112, COLS = 14, BACK = 7, WRAP = 1024;
const SHORE = 25;            // from the middle of the river to the first column
const LOOP = WRAP * DZ;      // the banks and water repeat after this far
const SPAN = 5.2;            // half the wingspan
const REACH = 12;            // how far off centre the jet will go
const LOW = 7, HIGH = 24;    // and how low and high
const MAX_OBS = 220, MAX_SPR = 900, LINE_V = 2600;
const TRAIL = 40;

const PALETTES = [ // zenith, upper, horizon, by the sun, sunlight, haze
  [[0.012, 0.022, 0.085], [0.085, 0.050, 0.140], [0.42, 0.135, 0.085], [0.95, 0.40, 0.12], [4.6, 2.1, 0.75], [0.27, 0.115, 0.095]],
  [[0.006, 0.030, 0.070], [0.022, 0.095, 0.150], [0.30, 0.215, 0.150], [0.90, 0.50, 0.22], [4.3, 2.6, 1.20], [0.135, 0.150, 0.165]],
  [[0.020, 0.010, 0.060], [0.130, 0.030, 0.105], [0.48, 0.085, 0.085], [1.00, 0.27, 0.11], [4.8, 1.6, 0.65], [0.25, 0.070, 0.095]],
];

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const COMMON = `
uniform vec3 uCam, uRight, uUp, uFwd, uSun;
uniform vec2 uTan;
uniform vec3 uPal[6];
uniform float uMir, uBend, uS;
uniform sampler2D uNoise;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float bend(float z) { z = max(z, 0.0); return uBend * z * z; }
vec4 project(vec3 p) {
  p.x += bend(p.z);
  if (uMir > 0.5) p.y = -p.y;
  p -= uCam;
  float w = dot(p, uFwd);
  return vec4(dot(p, uRight) / uTan.x, dot(p, uUp) / uTan.y, w * 1.0006 - 1.6, w);
}
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uPal[2], uPal[1], smoothstep(0.0, 0.26, h));
  c = mix(c, uPal[0], smoothstep(0.12, 0.75, h));
  c += uPal[3] * (0.55 * pow(s, 9.0) * exp(-h * 4.0) + 0.5 * pow(s, 70.0));
  return c * mix(0.5, 1.0, sat(0.55 + 0.6 * d.z));
}
vec3 hazed(vec3 c, vec3 p, float d) {
  vec3 v = normalize(p - uCam);
  float s = max(dot(v, uSun), 0.0);
  float f = 1.0 - exp(-max(d - 40.0, 0.0) * 0.0030 * (0.55 + 0.75 * exp(-max(p.y, 0.0) * 0.03)));
  return mix(c, uPal[5] * 0.75 + uPal[3] * (0.20 * pow(s, 5.0) + 0.45 * pow(s, 40.0)), f);
}
`;

const NOISE_FRAG = `${HEAD}
in vec2 vUv;
out vec4 o;
uint h2(uvec2 p) { p = p * uvec2(1597334677u, 3812015801u); uint h = (p.x ^ p.y) * 1597334677u; h ^= h >> 15; return h * 2246822519u; }
float g(vec2 p, int per, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1), q = (i + c + per) % per;
    float a = float(h2(uvec2(q) + uvec2(s * 131, s * 57)) >> 8) * 3.7450704e-7;
    r[k] = dot(vec2(cos(a), sin(a)), f - vec2(c));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float fbm(vec2 p, int per, int s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * g(p * float(per), per, s + i); per *= 2; a *= 0.52; }
  return v;
}
void main() {
  float r = 1.0 - 2.2 * abs(fbm(vUv, 6, 21));
  o = vec4(0.5 + 0.95 * fbm(vUv, 4, 1), 0.5 + 0.95 * fbm(vUv, 14, 9), clamp(r, 0.0, 1.0), 0.5 + 0.95 * fbm(vUv, 8, 33));
}`;

// ---- rock: banks, kick stands and snare lances share a mesh and a shader

const ROCK_COMMON = `
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p, float per) {
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, per), b = mod(i.x + 1.0, per);
  return mix(mix(h12(vec2(a, i.y)), h12(vec2(b, i.y)), f.x), mix(h12(vec2(a, i.y + 1.0)), h12(vec2(b, i.y + 1.0)), f.x), f.y);
}
float bank(float x, float row) { // without the music
  float e = abs(x) - ${SHORE.toFixed(1)}, s = x < 0.0 ? 40.0 : 90.0;
  float n = vn(vec2(row / 8.0, s + e * 0.022), 128.0), m = vn(vec2(row / 4.0, s + 20.0 + e * 0.08), 256.0);
  return 2.0 + e * 0.26 + n * n * 46.0 * smoothstep(-2.0, 24.0, e) + (m - 0.4) * 11.0 * smoothstep(0.0, 11.0, e);
}
float shadeLine(vec3 p, float row) { // below this the far bank hides the sun
  float t = uSun.y / max(-uSun.x, 0.05), k = uSun.z / max(-uSun.x, 0.05) / ${DZ.toFixed(3)}, l = -20.0;
  for (int i = 0; i < 2; i++) {
    float xo = i == 0 ? -36.0 : -58.0, d = p.x - xo;
    if (d > 6.0) l = max(l, bank(xo, mod(row + d * k, ${WRAP}.0)) + 1.5 - d * t);
  }
  return l;
}
`;

const ROCK_VERT = (bank) => `${HEAD}${COMMON}${ROCK_COMMON}
layout(location = 0) in vec4 aV;     // hexagon x, z; ring scale; level: 0 foot, 1 shoulder, 2 rim, 3 centre
${bank ? 'layout(location = 1) in vec2 aCell;' : `
layout(location = 1) in vec4 aA;     // foot, radius
layout(location = 2) in vec4 aB;     // axis, length
layout(location = 3) in vec4 aC;     // age, strength, kind, seed`}
uniform float uRow, uOff, uBass, uBassK, uBassP, uSurge;
uniform vec3 uKick[4];               // z, age, strength
out vec3 vP;
out vec2 vLoc;
flat out vec4 vI;                    // seed, kind, age, strength
flat out vec2 vTop;                  // height, shade line
void main() {
  vec2 hx = aV.xy * aV.z;
  ${bank ? `
  float row = mod(uRow + aCell.y, ${WRAP}.0), sd = aCell.x < 0.0 ? -1.0 : 1.0;
  float x = sd * (${SHORE.toFixed(1)} + (abs(aCell.x) - 1.0 + 0.5 * mod(row, 2.0)) * ${DX.toFixed(4)}), z = aCell.y * ${DZ.toFixed(3)} + uOff;
  float seed = h12(vec2(aCell.x + 50.0, row)), e = abs(x) - ${SHORE.toFixed(1)};
  float h = bank(x, row) + (seed - 0.5) * 4.5;
  float swell = 0.5 + 0.5 * sin(z * uBassK - uBassP + sd * 0.6 + e * 0.03);
  h += uBass * (2.5 + 17.0 * swell * swell) * (0.45 + 0.55 * smoothstep(0.0, 18.0, e)) * (0.75 + 0.5 * seed);
  for (int i = 0; i < 4; i++) {
    float q = (z - uKick[i].x) / 20.0;
    h += uKick[i].z * 8.0 * exp(-q * q - e * 0.03) * exp(-uKick[i].y * 6.0) * (0.5 + seed);
  }
  h = max(h + uSurge * 7.0 * seed, 0.7);
  float top = aV.w > 0.5 ? (aV.w < 1.5 ? h - 0.34 : h + (seed - 0.5) * aV.x * 0.5 * step(aV.w, 2.5)) : 0.0;
  vec3 p = vec3(x + hx.x * ${(R * 0.985).toFixed(3)}, max(top, 0.0), z + hx.y * ${(R * 0.985).toFixed(3)});
  vI = vec4(seed, 0.0, 9.0, 0.0);
  vTop = vec2(h, shadeLine(vec3(x, h, z), row));
  ` : `
  bool lance = aC.z > 0.5;
  vec3 ax = aB.xyz, e1 = lance ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), e2 = lance ? cross(ax, e1) : vec3(0.0, 0.0, 1.0);
  float l = aV.w < 0.5 ? 0.0 : lance ? (aV.w < 1.5 ? aB.w - 5.0 * aA.w : aV.w < 2.5 ? aB.w - 2.2 * aA.w : aB.w) : (aV.w < 1.5 ? aB.w - 0.34 : aB.w + (aC.w - 0.5) * aV.x * 1.2 * step(aV.w, 2.5));
  if (lance) hx *= aV.w < 0.5 ? 1.25 : aV.w > 2.5 ? 0.0 : aV.w > 1.5 ? 0.62 : 1.0;
  vec3 p = aA.xyz + ax * l + (e1 * hx.x + e2 * hx.y) * aA.w;
  p.y = max(p.y, 0.0);
  vI = vec4(aC.w, aC.z, aC.x, aC.y);
  vTop = vec2(lance ? 99.0 : aA.y + aB.w, shadeLine(aA.xyz + ax * aB.w * 0.6, mod(uRow + (aA.z - uOff) / ${DZ.toFixed(3)}, ${WRAP}.0)));
  `}
  vLoc = vec2(atan(aV.y, aV.x), ${bank ? 'p.y' : 'lance ? l : p.y'});
  vP = p;
  gl_Position = project(p);
}`;

const ROCK_FRAG = `${HEAD}${COMMON}
in vec3 vP;
in vec2 vLoc;
flat in vec4 vI;
flat in vec2 vTop;
uniform float uBass, uFine;
uniform vec3 uJet, uBurn;
out vec4 o;
void main() {
  vec3 p = vP, V = p - uCam;
  float d = dot(V + vec3(bend(p.z), 0.0, 0.0), uFwd);
  // whatever reaches the lens thins out instead of being cut open
  if (vI.w > 0.0 && d < 9.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > (d - 3.0) / 6.0) discard;
  V = normalize(V);
  vec3 N = normalize(cross(dFdx(p), dFdy(p)));
  if (dot(N, V) > 0.0) N = -N;
  bool lance = vI.y > 0.5;
  float seed = vI.x, top = smoothstep(0.55, 0.85, N.y);
  vec3 T = normalize(abs(N.y) > 0.8 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, T);
  vec2 uv = (lance ? vec2(dot(p, B), vLoc.y) : vec2(dot(p, T), mix(vLoc.y, p.z + uS, top))) + seed * vec2(37.0, 91.0);
  if (lance) { vec3 t = T; T = B; B = t; }
  vec4 n = texture(uNoise, uv * vec2(0.055, 0.021)), m = texture(uNoise, uv * vec2(0.157, 0.101));
  // cooling joints: cracks across each column, none level with its neighbour's,
  // that cut it into blocks, each weathered and set a little differently
  float pitch = 3.0 + 2.6 * seed, jy = (vLoc.y + (n.x - 0.5) * 1.1 + (m.x - 0.5) * 0.35) / pitch + seed * 7.0, jf = abs(fract(jy) - 0.5);
  float fw = max(fwidth(jy), 1e-4), near = sat(0.25 / fw), block = lance ? 0.5 : fract(sin(floor(jy + 0.5) * 78.233 + seed * 311.7) * 43758.5);
  float joint = (1.0 - smoothstep(0.014, 0.045 + fw, jf)) * (1.0 - top) * near;
  // where the sides of a hexagon meet, broken away here and there
  float six = abs(fract(vLoc.x / 1.0471976) - 0.5), side = six + (m.x - 0.5) * 0.10 * near;
  float edge = smoothstep(0.40, 0.5, six) * (1.0 - top), chip = smoothstep(0.41, 0.47, side) * (1.0 - top);
  // relief: broad dents, pits and grain, lit as real slopes
  vec2 e = vec2(0.006, 0.0), ua = uv * vec2(0.083, 0.052), ub = uv * vec2(0.247, 0.171);
  float ha = texture(uNoise, ua).x, hb = texture(uNoise, ub).z, grain = texture(uNoise, uv * 0.139).y;
  vec2 g = vec2(texture(uNoise, ua + e.xy).x, texture(uNoise, ua + e.yx).x) - ha;
  g = g * 11.0 + (vec2(texture(uNoise, ub + e.xy).z, texture(uNoise, ub + e.yx).z) - hb) * (1.6 + 0.8 * uFine);
  float flute = sin(uv.x * 7.0 + n.w * 9.0) * (1.0 - top) * smoothstep(0.45, 0.7, n.w) * near; // drawn-down ribs
  g.x += flute * 0.22;
  g += (vec2(block, fract(block * 17.0)) - 0.5) * 0.34 * (1.0 - top);
  g.x += (fract(vLoc.x / 1.0471976) - 0.5) * 2.4 * chip;       // the broken corners are rounded
  g.y += sign(fract(jy) - 0.5) * (1.0 - smoothstep(0.03, 0.13, jf)) * 0.5 * (1.0 - top) * near;
  N = normalize(N - (T * g.x + B * g.y) * (lance ? 0.35 : 1.0));
  vec3 alb = mix(vec3(0.040, 0.038, 0.044), vec3(0.170, 0.142, 0.122), sat(n.x * 1.3 - 0.25 + (block - 0.5) * 0.75 + (seed - 0.5) * 0.3));
  alb = mix(alb, vec3(0.20, 0.105, 0.055), 0.45 * smoothstep(0.52, 0.85, n.w + 0.18 * (ha - 0.5)));   // rust
  alb = mix(alb, vec3(0.21, 0.175, 0.115), top * sat(m.x * 1.5 - 0.1));
  alb *= 0.35 + 1.0 * ha * ha * 1.5 + 0.55 * hb;
  alb *= 1.0 - 0.45 * smoothstep(0.58, 0.80, grain) * near;                                          // pits
  alb = mix(alb, vec3(0.30, 0.29, 0.20), 0.75 * smoothstep(0.60, 0.72, m.w + 0.25 * (hb - 0.5)) * smoothstep(3.0, 9.0, p.y)); // lichen
  alb = mix(alb, alb * 1.7 + 0.02, chip * (1.0 - joint));                                            // fresh stone at the corners
  alb *= mix(1.0, 0.45 + 0.55 * texture(uNoise, vec2(uv.x * 0.30, uv.y * 0.012)).w * 1.6, 1.0 - top);  // streaks where water runs
  alb *= 1.0 - 0.80 * joint;
  float wet = exp(-max(p.y, 0.0) * 0.22) * 0.8 + 0.12;
  if (lance) { alb = mix(vec3(0.02, 0.05, 0.075), vec3(0.13, 0.19, 0.24), n.x * n.x * 1.6) * (0.4 + 1.0 * m.y); joint = 0.0; chip = 0.0; wet = 0.9; }
  alb *= mix(1.0, 0.45, wet * (lance ? 0.0 : 1.0));
  float ao = lance ? 1.0 : mix(0.16, 1.0, sat(1.0 - (vTop.x - p.y) / 17.0)) * mix(1.0, 0.8, edge) * (0.55 + 0.45 * sat(ha * 1.6));
  float lit = smoothstep(-1.5, 2.5, p.y - vTop.y);
  float nl = max(dot(N, uSun), 0.0);
  vec3 sunC = uPal[4];
  vec3 c = alb * (sunC * nl * lit + ao * (mix(uPal[2] * 0.30, uPal[1] * 0.9 + uPal[0], 0.5 + 0.5 * N.y) * 1.35 + uPal[3] * 0.16 * max(0.0, N.z * 0.5 + 0.5)));
  vec3 rf = reflect(V, N);
  float fr = pow(1.0 - sat(-dot(V, N)), 5.0);
  rf.y = abs(rf.y);
  c += skyBase(rf) * (0.03 + 0.55 * fr) * wet * ao * mix(0.35, 1.0, lit) * (0.4 + 0.9 * hb);
  c += sunC * pow(max(dot(rf, uSun), 0.0), 60.0) * 0.5 * wet * lit;
  if (lance) {
    float flash = exp(-vI.z * 5.0) * vI.w, thick = pow(sat(-dot(V, N)), 1.5), vein = texture(uNoise, uv * vec2(0.34, 0.028)).z;
    c += vec3(0.50, 0.80, 1.15) * (0.05 + 1.7 * flash) * (0.06 + 1.3 * pow(vein, 3.0) + 0.45 * thick * n.w + 0.9 * fr);
    c += sunC * 0.05 * sat(dot(V, uSun)) * (0.15 + pow(vein, 4.0) + fr);   // light from behind comes through
  }
  // molten light: between the feet of the banks with the bass, in the joints of a new stand
  vec3 hot = vec3(1.0, 0.26, 0.045);
  float seam = 0.05 + edge * edge + 0.12 * joint;
  c += hot * uBass * 3.4 * exp(-p.y * 0.24) * seam * (0.06 + 1.5 * smoothstep(0.55, 0.92, n.z * 0.4 + m.z * 0.6)) * (lance ? 0.1 : 1.0);
  if (!lance && vI.w > 0.0) {
    float heat = vI.w * exp(-vI.z * 3.2), up = exp(-p.y * 0.035);
    c += mix(hot, vec3(1.0, 0.62, 0.25), heat * 0.6) * heat * up * (3.2 * joint * smoothstep(0.66, 0.92, fract(block * 7.3) * 0.6 + 0.5 * m.z) + 3.0 * edge * edge * smoothstep(0.62, 0.92, m.z * 0.6 + n.z * 0.4) + 0.30 * smoothstep(0.72, 0.95, hb));
  }
  // the jet's burners as it passes
  vec3 q = uJet - p; float q2 = dot(q, q);
  c += alb * uBurn * (40.0 / (14.0 + q2)) * max(dot(N, q) / sqrt(q2 + 0.01), 0.0);
  o = vec4(hazed(c, p, d), d);
}`;

// ---- the jet

const JET_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP;
layout(location = 1) in vec4 aN;     // normal, material
uniform vec3 uJet;
uniform mat3 uJM;
out vec3 vP, vN, vO;
flat out float vM;
void main() {
  vO = aP;
  vP = uJet + uJM * aP;
  vN = uJM * aN.xyz;
  vM = aN.w;
  gl_Position = project(vP);
}`;

const JET_FRAG = `${HEAD}${COMMON}
in vec3 vP, vN, vO;
flat in float vM;
uniform float uBass, uThrust, uLit;
uniform vec3 uFlash;
out vec4 o;
float line(float x, float w) { float f = abs(fract(x) - 0.5), a = fwidth(x); return (1.0 - smoothstep(w, w + a * 1.2, 0.5 - f)) * sat(0.14 / max(a, 1e-4)); }
void main() {
  vec3 V = normalize(vP - uCam), N = normalize(vN);
  if (dot(N, V) > 0.0) N = -N;
  vec4 n = texture(uNoise, vO.xz * 0.11 + vO.y * 0.07);
  if (vM > 2.5) { o = vec4(mix(vec3(1.0, 0.40, 0.12), vec3(0.75, 0.85, 1.25), uThrust) * (0.9 + 2.6 * uThrust), 0.0); return; }
  bool glass = vM > 0.5 && vM < 1.5, metal = vM > 1.5;
  vec3 alb = mix(vec3(0.050, 0.057, 0.072), vec3(0.072, 0.080, 0.096), n.x);
  // panel seams, and a warm stripe on the outer wings and fins
  float ax = abs(vO.x), seam = max(line(vO.z * 0.62 + 0.13 * ax, 0.012), line(ax * 0.55 + 0.1, 0.010) * step(0.9, ax));
  float stripe = smoothstep(0.02, 0.0, abs(ax - 4.35) - 0.20) * step(vO.y, 0.5) + smoothstep(0.02, 0.0, abs(vO.y - 2.25) - 0.13) * step(1.2, ax);
  alb = mix(alb * (1.0 - 0.6 * seam), vec3(0.85, 0.20, 0.035), stripe);
  float f0 = 0.10, gloss = 0.65;
  if (glass) { alb = vec3(0.012); f0 = 0.16; gloss = 1.0; }
  if (metal) { alb = vec3(0.055, 0.05, 0.05); f0 = 0.35; gloss = 0.5; }
  if (!glass) N = normalize(N + (n.wyz - 0.5) * 0.10);
  vec3 rf = reflect(V, N);
  float fr = f0 + (1.0 - f0) * pow(1.0 - sat(-dot(V, N)), 5.0), down = sat(-rf.y * 2.0);
  rf.y = abs(rf.y);
  vec3 env = skyBase(normalize(rf)) * mix(1.0, 0.5, down);
  vec3 c = alb * (uPal[4] * max(dot(N, uSun), 0.0) * uLit * 0.5 + 2.0 * mix(uPal[2] * 0.4, uPal[1] + uPal[0] * 1.3, 0.5 + 0.5 * N.y));
  c += env * fr * gloss * 1.0 + uPal[4] * pow(max(dot(rf, uSun), 0.0), glass ? 300.0 : 70.0) * 0.22 * uLit;
  c += (alb + 0.02) * (vec3(1.0, 0.30, 0.06) * uBass * 2.2 * sat(-N.y + 0.25) + uFlash * (0.4 + 0.6 * sat(N.z)));
  if (metal) c += vec3(1.0, 0.24, 0.05) * uThrust * 0.5 * smoothstep(-5.9, -7.3, vO.z);
  // wingtip lamps
  float lamp = exp(-40.0 * (pow(ax - 5.15, 2.0) + pow(vO.z + 3.2, 2.0)));
  c += (vO.x < 0.0 ? vec3(3.0, 0.15, 0.1) : vec3(0.1, 2.6, 0.6)) * lamp;
  o = vec4(c, 0.0);   // no distance: left sharp by the motion blur
}`;

// ---- river and sky

const WATER_VERT = `${HEAD}${COMMON}
out vec3 vP;
void main() {
  float t = float(gl_VertexID >> 1) / 96.0, z = -30.0 + 1500.0 * t * t;
  vP = vec3((gl_VertexID & 1) == 0 ? -420.0 : 420.0, 0.0, z);
  gl_Position = project(vP);
}`;

const WATER_FRAG = `${HEAD}${COMMON}
in vec3 vP;
uniform sampler2D uMirror;
uniform vec2 uRes;
uniform vec3 uJet, uKick[4], uKickX, uBurn;
uniform vec4 uKX;
uniform float uBass, uFlow;
out vec4 o;
void main() {
  vec3 p = vP, V = p - uCam;
  float d = dot(V + vec3(bend(p.z), 0.0, 0.0), uFwd);
  V = normalize(V);
  vec2 w = vec2(p.x, p.z + uS) * ${(1 / LOOP).toFixed(9)};
  vec2 a = texture(uNoise, w * 190.0 + vec2(uFlow, uFlow * 2.0)).xw - 0.5;
  vec2 b = texture(uNoise, w * vec2(610.0, 470.0) - vec2(uFlow * 3.0, uFlow)).yw - 0.5;
  vec2 s = a * 0.16 + b * 0.13;
  // rings thrown out by each stand, and the jet's own downwash
  for (int i = 0; i < 4; i++) {
    vec2 q = vec2(p.x - uKX[i], p.z - uKick[i].x); float r = length(q), t = uKick[i].y, f = r - 9.0 - 62.0 * t;
    s += q / (r + 1.0) * sin(f * 0.75) * exp(-f * f * 0.012 - t * 2.4) * 0.34 * uKick[i].z;
  }
  vec2 j = vec2(p.x - uJet.x, p.z + 5.0); float jl = exp(-dot(j * vec2(0.16, 0.06), j * vec2(0.16, 0.06))) * exp(-uJet.y * 0.09);
  s += j * 0.10 * jl * b.x * 4.0;
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
  float fr = 0.025 + 0.975 * pow(1.0 - sat(dot(-V, N)), 5.0);
  vec2 uv = gl_FragCoord.xy / uRes + vec2(s.x * 0.34, abs(s.y) * 0.55 + s.y * 0.2) * vec2(1.0, 1.0) / (0.55 + d * 0.011);
  vec3 refl = texture(uMirror, clamp(uv, 0.002, 0.998)).rgb;
  vec3 rf = reflect(V, N); rf.y = abs(rf.y);
  vec3 c = mix(vec3(0.004, 0.014, 0.020) + uPal[1] * 0.035, refl, sat(fr * 1.25 + 0.05));
  c += uPal[4] * pow(max(dot(rf, uSun), 0.0), 220.0) * 1.1;
  float shore = smoothstep(${(SHORE - 15).toFixed(1)}, ${(SHORE - 2).toFixed(1)}, abs(p.x));
  c += vec3(1.0, 0.25, 0.04) * uBass * 0.5 * shore * shore * (0.35 + 1.3 * sat(a.x + 0.5));
  c += (uPal[5] + 0.1) * smoothstep(0.55, 0.9, a.y + b.x + 0.62 * shore * shore + jl * 0.7) * 0.22;
  vec3 q = uJet - p; c += uBurn * 0.9 / (24.0 + dot(q, q)) * (0.5 + 2.0 * abs(b.y));
  o = vec4(hazed(c, p, d), d);
}`;

const SKY_FRAG = `${HEAD}${COMMON}
in vec2 vUv;
uniform float uHeading, uDrift;
out vec4 o;
float ridge(float a, float f, float s) {
  float n = texture(uNoise, vec2(a * f, s)).x * 0.7 + texture(uNoise, vec2(a * f * 3.7, s + 0.3)).w * 0.3;
  return smoothstep(0.36, 0.60, n) * 0.75 + n * 0.45;   // flat-topped
}
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * uTan;
  vec3 d = normalize(uFwd + uRight * q.x + uUp * q.y);
  if (uMir > 0.5) d.y = -d.y;
  float az = atan(d.x, d.z) + uHeading, y = d.y;
  vec3 c = skyBase(d);
  float s = max(dot(d, uSun), 0.0);
  if (y > 0.0) {
    vec2 dw = vec2(sin(az), cos(az)) * length(d.xz), cp = dw / (y + 0.13) * vec2(0.055, 0.085) + uDrift;
    float cl = texture(uNoise, cp).x * 0.62 + texture(uNoise, cp * 2.7 + 0.4).w * 0.38;
    float th = texture(uNoise, cp + uSun.xz * 0.02 + vec2(0.0, 0.010)).x;
    float k = smoothstep(0.50, 0.74, cl) * smoothstep(0.02, 0.14, y) * (1.0 - 0.7 * smoothstep(0.4, 0.9, y));
    vec3 lit = uPal[3] * (0.32 + 0.9 * pow(s, 6.0)) + uPal[2] * 0.35;
    c = mix(c, mix(uPal[1] * 0.55 + uPal[5] * 0.12, lit, sat(0.55 + (cl - th) * 5.0)), k * 0.82);
  }
  c += uPal[4] * 5.0 * smoothstep(0.99925, 0.99955, s) * step(0.0, y);
  vec3 air = uPal[5] * 0.75 + uPal[3] * (0.20 * pow(s, 5.0) + 0.45 * pow(s, 40.0));
  for (int i = 0; i < 3; i++) {     // tablelands, one behind the other
    float f = float(i), h = (0.085 - 0.022 * f) * ridge(az, 0.42 + 0.24 * f, 0.17 + 0.29 * f) + 0.012;
    vec3 m = mix(uPal[1] * 0.25, air, 0.50 + 0.16 * (2.0 - f) * 0.9 + 0.25 * sat(1.0 - y / h));
    if (i == 0) c = mix(c, m, smoothstep(0.0012, -0.0012, y - h * 1.25));
    else c = mix(c, mix(m, uPal[1] * 0.3, 0.10 * f), smoothstep(0.0012, -0.0012, y - h));
  }
  o = vec4(c, 20000.0);
}`;

// ---- light and vapour: soft sprites, drawn out along the path, and ribbons

const SPRITE_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec4 aP;     // place, size
layout(location = 1) in vec4 aC;     // light, cover
layout(location = 2) in vec3 aE;     // length along the path, kind, seed
uniform float uPx;
out vec2 vQ;
out vec4 vC;
flat out vec2 vK;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 a = project(aP.xyz), b = project(aP.xyz + vec3(0.0, 0.0, aE.x));
  if (a.w < 1.5 || b.w < 1.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 asp = vec2(uTan.x / uTan.y, 1.0), sa = a.xy / a.w * asp, sb = b.xy / b.w * asp, t = sb - sa;
  float l = length(t), ra = aP.w / (a.w * uTan.y), r = max(ra, uPx);
  t = l > 1e-5 ? t / l : vec2(0.0, 1.0);
  vec2 c = (q.y < 0.0 ? sa - t * r : sb + t * r) + vec2(-t.y, t.x) * q.x * r;
  vQ = q;
  vC = aC * (ra / r) * smoothstep(3.0, aE.y > 0.5 ? 16.0 : 12.0, a.w);
  vK = aE.yz;
  gl_Position = vec4(c / asp * a.w, a.z, a.w);
}`;

const SPRITE_FRAG = `${HEAD}${COMMON}
in vec2 vQ;
in vec4 vC;
flat in vec2 vK;
out vec4 o;
void main() {
  float r2 = dot(vQ, vQ), g = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, r2);
  if (vK.x > 0.5) {
    float n = texture(uNoise, vQ * 0.16 + vK.y * vec2(7.3, 3.1)).x + 0.5 * texture(uNoise, vQ * 0.45 + vK.y * 5.0).w;
    g = smoothstep(0.0, 0.85, (1.0 - sqrt(r2)) * 1.25 + (n - 0.78) * 1.9) * smoothstep(1.0, 0.45, r2);
  }
  o = vC * g;
}`;

const LINE_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aQ;     // the next point along
layout(location = 2) in vec2 aW;     // side, half width
layout(location = 3) in vec4 aC;
uniform float uPx;
out float vS;
out vec4 vC;
void main() {
  vec4 a = project(aP), b = project(aQ);
  vec2 asp = vec2(uTan.x / uTan.y, 1.0);
  vec2 t = b.xy / max(b.w, 0.5) * asp - a.xy / max(a.w, 0.5) * asp;
  float l = length(t), ra = aW.y / (max(a.w, 0.5) * uTan.y), r = max(ra, uPx * 2.0);
  t = l > 1e-6 ? t / l : vec2(1.0, 0.0);
  vS = aW.x;
  vC = aC * (ra / r);
  gl_Position = a + vec4(vec2(-t.y, t.x) * aW.x * r / asp * a.w, 0.0, 0.0);
}`;

const LINE_FRAG = `${HEAD}
in float vS;
in vec4 vC;
out vec4 o;
void main() {
  float s = vS * vS;
  o = vec4(vC.rgb * (exp(-s * 90.0) * 1.0 + 0.16 * exp(-s * 7.0) * (1.0 - s)), 0.0) * (1.0 - vC.a)
    + vec4(vC.rgb * exp(-s * 4.0) * (1.0 - s), 0.0) * vC.a;
}`;

// ---- finishing

const RAYS_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSunUv;
uniform float uN;
out vec4 o;
void main() {
  vec2 st = (uSunUv - vUv) / uN; vec3 c = vec3(0.0);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), w = 0.0;
  for (float i = 0.0; i < uN; i++) {
    vec2 p = vUv + st * (i + 0.3 + 0.4 * j); float f = exp(-1.6 * i / uN);
    vec4 t = texture(uTex, clamp(p, 0.001, 0.999));
    c += min(t.rgb, 4.0) * smoothstep(3000.0, 15000.0, t.a) * f; w += f;
  }
  o = vec4(c / w, 1.0);
}`;

const POST_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex, uRays;
uniform vec2 uFoe, uSunUv, uTan;
uniform float uMove, uN, uRay;
uniform vec3 uTint;
out vec4 o;
void main() {
  vec4 t = texture(uTex, vUv);
  vec3 c = t.rgb;
  if (t.a > 0.5) {
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 v = vUv - uFoe; v *= min(uMove / max(t.a, 6.0), 0.036 / (length(v) + 0.01));
    float w = 1.0;
    for (float i = 0.0; i < uN; i++) {
      vec4 s = texture(uTex, vUv + v * ((i + j) / uN - 0.5));
      float k = smoothstep(0.3, 4.0, s.a);           // never smear the jet
      c += s.rgb * k; w += k;
    }
    c /= w;
  }
  vec2 q = (vUv - uSunUv) * uTan;
  vec2 rp = 1.9 / vec2(textureSize(uRays, 0));
  vec3 ray = (texture(uRays, vUv + rp).rgb + texture(uRays, vUv - rp).rgb + texture(uRays, vUv + rp * vec2(1, -1)).rgb + texture(uRays, vUv - rp * vec2(1, -1)).rgb) * 0.25;
  c += ray * uTint * uRay * exp(-dot(q, q) * 1.6);
  c *= 1.12;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545));
  c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.10);
  o = vec4(c, 1.0);
}`;

// ---- helpers

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rise = (t) => (t <= 0 ? 0 : 1 - Math.exp(-t * 13) * Math.cos(t * 15)); // overshoots a little

/** Piecewise linear through [t, value] pairs, rounded. */
const curve = (pts) => (t) => {
  let i = 0;
  while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
  const [a, p] = pts[i], [b, q] = pts[i + 1], f = clamp((t - a) / (b - a));
  return p + (q - p) * f;
};

function hexMesh() {
  const V = [], I = [];
  for (const [scale, level] of [[1, 0], [1, 1], [0.93, 2]]) {
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; V.push(Math.cos(a), Math.sin(a), scale, level); }
  }
  V.push(0, 0, 0, 3);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    for (const r of [0, 6]) I.push(r + i, r + j, r + 6 + i, r + j, r + 6 + j, r + 6 + i);
    I.push(12 + i, 12 + j, 18);
  }
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

/** An original twin-engined delta, lofted from a few curves. Nose at +z. */
function jetMesh() {
  const V = [], I = [];
  const sheet = (f, nu, nv, mat, flip = false) => {
    for (const m of flip ? [1, -1] : [1]) {
      const at = V.length / 7, P = [];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = f(i / nu, j / nv); P.push([p[0] * m, p[1], p[2]]); }
      const g = (i, j) => P[clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)];
      const sub = (a, b) => a.map((x, k) => x - b[k]);
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const n = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1))));
        V.push(...g(i, j), ...n, mat);
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = at + i * (nv + 1) + j, b = a + nv + 1;
        I.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  };
  const W = curve([[0, 0.02], [0.08, 0.26], [0.25, 0.62], [0.42, 1.0], [0.6, 1.55], [0.85, 1.6], [1, 1.25]]);
  const U = curve([[0, 0.02], [0.08, 0.17], [0.25, 0.42], [0.4, 0.66], [0.55, 0.78], [0.8, 0.62], [1, 0.34]]);
  const D = curve([[0, 0.02], [0.1, 0.2], [0.3, 0.42], [0.5, 0.6], [0.8, 0.6], [1, 0.36]]);
  // round off the joints of the curves
  const soft = (f) => (t) => (f(clamp(t - 0.05)) + 2 * f(t) + f(clamp(t + 0.05))) / 4;
  const w = soft(W), up = soft(U), dn = soft(D);
  const body = (top) => (t, v) => {
    const a = v * Math.PI, c = Math.cos(a), s = Math.sin(a), k = t < 0.03 ? t / 0.03 : 1;
    return [c * w(t) * k, top * Math.pow(s, 1.35) * (top > 0 ? up(t) : dn(t)) * k, 8.8 - 15 * t];
  };
  sheet(body(1), 44, 20, 0);
  sheet(body(-1), 44, 20, 0);
  sheet((u, v) => { // canopy
    const a = u * Math.PI, b = v * Math.PI, s = Math.sin(a);
    return [0.50 * s * Math.cos(b), 0.34 + 0.66 * s * Math.sin(b), 3.9 + 2.1 * Math.cos(a) * (Math.cos(a) < 0 ? 1.5 : 1)];
  }, 20, 12, 1);
  // flying surfaces: an aerofoil from root to tip, upper side then lower
  const foil = (root, tip, lead, trail, thick) => (top) => (s, c) => {
    const zl = lead(s), zt = trail(s), h = thick * (1 - 0.85 * s) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(c, 0.7))), 0.8);
    const p = root.map((r, i) => mix(r, tip[i], s)), n = norm([-(tip[1] - root[1]), tip[0] - root[0], 0]);
    return [p[0] + n[0] * h * top, p[1] + n[1] * h * top, mix(zl, zt, c)];
  };
  const both = (f, ns) => { sheet(f(1), ns, 12, 0, true); sheet(f(-1), ns, 12, 0, true); };
  both(foil([0.5, 0.02], [5.2, -0.12], curve([[0, 5.0], [0.2, 2.3], [1, -2.9]]), curve([[0, -5.0], [0.45, -5.5], [1, -4.5]]), 0.26), 20);
  both(foil([1.25, 0.25], [2.35, 2.75], curve([[0, -2.6], [1, -5.2]]), curve([[0, -5.9], [1, -6.7]]), 0.12), 8);
  both(foil([1.2, 0.0], [3.3, -0.1], curve([[0, -4.9], [1, -6.9]]), curve([[0, -7.4], [1, -7.7]]), 0.10), 6);
  const tube = (r0, r1, z0, z1, mat, n = 4) => sheet((u, v) => {
    const a = v * 2 * Math.PI, r = mix(r0, r1, u);
    return [0.74 + r * Math.cos(a), 0.0 + r * 0.92 * Math.sin(a), mix(z0, z1, u)];
  }, n, 24, mat, true);
  tube(0.70, 0.68, -3.6, -6.1, 0);
  tube(0.68, 0.54, -6.1, -7.5, 2);
  tube(0.54, 0.47, -7.5, -6.7, 2);
  tube(0.47, 0.01, -6.7, -6.6, 3, 2);
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

export class Slipstream {
  constructor() {
    this.name = 'Slipstream';
    this.fx = { bloom: 0.55, threshold: 0.62, knee: 0.3, vignette: 0.22, grain: 0, sharpen: 0 };
    this.S = 0;
    this.v = 110;
    this.seed = Math.floor(Math.random() * 1e6) + 1;
    this.pal = Math.floor(Math.random() * PALETTES.length);
    this.phase = { bass: 0, flow: 0, drift: 0, weave: 0 };
    this._clear();
  }

  preset(i) { this.pal = i % PALETTES.length; }

  _clear() {
    this.x = 0; this.vx = 0; this.y = 14; this.vy = 0;
    this.roll = 0; this.pitch = 0; this.yaw = 0; this.spin = 0; this.owed = 0;
    this.wx = []; this.wy = [];          // points ahead to be met: { s, p }
    this.obs = [];                       // columns and lances
    this.fil = [];                       // filaments
    this.kicks = [];
    this.bits = [];                      // spray, splinters
    this.past = [];                      // where the jet has been
    this.cam = null;
    this.bass = 0; this.bassK = 0.03; this.thrust = 0.4; this.surge = 0; this.flash = 0; this.shake = 0;
    this.since = 0; this.side = 1; this.bank = 1; this.time = 0;
  }

  _r() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  warm() {
    this.k ||= new GLKit();
    const k = this.k;
    if (!k.ok) return;
    this.pNoise ||= k.program(NOISE_FRAG);
    this.pBank ||= k.program(ROCK_FRAG, ROCK_VERT(true));
    this.pRock ||= k.program(ROCK_FRAG, ROCK_VERT(false));
    this.pJet ||= k.program(JET_FRAG, JET_VERT);
    this.pWater ||= k.program(WATER_FRAG, WATER_VERT);
    this.pSky ||= k.program(SKY_FRAG);
    this.pSprite ||= k.program(SPRITE_FRAG, SPRITE_VERT);
    this.pLine ||= k.program(LINE_FRAG, LINE_VERT);
    this.pRays ||= k.program(RAYS_FRAG);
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
    k.free(this.noise);
    this.noise = null;
    this.q = undefined;
    this._clear();
    this.pal = (this.pal + 1) % PALETTES.length;
  }

  _freeSized() {
    const k = this.k, gl = k.gl, t = this.rt;
    if (!t) return;
    for (const n of ['scene', 'mirror', 'rays']) k.free(t[n]);
    if (t.ms) { gl.deleteFramebuffer(t.ms.fbo); gl.deleteRenderbuffer(t.ms.c); gl.deleteRenderbuffer(t.ms.d); }
    this.rt = null;
  }

  _geometry() {
    const gl = this.k.gl, vaos = [], bufs = [];
    const buf = (data, type = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(type, b); gl.bufferData(type, data, use); return b; };
    const attr = (i, n, stride, at, div = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, div); };
    const vao = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    const hex = hexMesh(), jet = jetMesh();

    // the banks, near rows first
    const cells = [];
    for (let r = 0; r < ROWS; r++) for (let c = 1; c <= COLS; c++) cells.push(c, r - BACK, -c, r - BACK);
    const bank = vao();
    const hv = buf(hex.V); attr(0, 4, 4, 0);
    const hi = buf(hex.I, gl.ELEMENT_ARRAY_BUFFER);
    buf(new Float32Array(cells)); attr(1, 2, 2, 0, 1);

    const rock = vao();
    gl.bindBuffer(gl.ARRAY_BUFFER, hv); attr(0, 4, 4, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hi);
    this.obsData = new Float32Array(MAX_OBS * 12);
    const obsBuf = buf(this.obsData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) attr(1 + i, 4, 12, i * 4, 1);

    const plane = vao();
    buf(jet.V); attr(0, 3, 7, 0); attr(1, 4, 7, 3);
    buf(jet.I, gl.ELEMENT_ARRAY_BUFFER);

    const sprite = vao();
    this.sprData = new Float32Array(MAX_SPR * 11);
    const sprBuf = buf(this.sprData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attr(0, 4, 11, 0, 1); attr(1, 4, 11, 4, 1); attr(2, 3, 11, 8, 1);

    const line = vao();
    this.lineData = new Float32Array(LINE_V * 12);
    const lineBuf = buf(this.lineData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    attr(0, 3, 12, 0); attr(1, 3, 12, 3); attr(2, 2, 12, 6); attr(3, 4, 12, 8);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.geo = { vaos, bufs, bank, rock, plane, sprite, line, obsBuf, sprBuf, lineBuf, hexN: hex.I.length, jetN: jet.I.length };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) {
      this.noise = k.target(512, 512, { wrap: 'repeat' }); // half floats: slopes are taken from it
      k.pass(this.pNoise, {}, this.noise);
      gl.bindTexture(gl.TEXTURE_2D, this.noise.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
    if (!this.geo) this._geometry();
    const want = detail === 0 ? 2 : 4;
    if (this.rt && this.rt.W === W && this.rt.H === H && this.rt.want === want) return;
    this._freeSized();
    const part = (n) => [Math.max(2, Math.round(W / n)), Math.max(2, Math.round(H / n))];
    const scene = k.target(W, H);
    const fmt = { rgba8: gl.RGBA8, rgba16f: gl.RGBA16F }[scene.format];
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
    const samples = Math.min(want, can && can.length ? can[0] : 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; };
    const ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.rt = { W, H, want, scene, ms, mirror: k.target(...part(2), { depth: true }), rays: k.target(...part(5)) };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.ready(this.pNoise, this.pBank, this.pRock, this.pJet, this.pWater, this.pSky, this.pSprite, this.pLine, this.pRays, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0d0f26'); g.addColorStop(0.55, '#7a3a34'); g.addColorStop(1, '#0a0b12');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = clamp(dt || 0.016, 0.001, 0.1);
    k.begin(w, h, BUDGET);
    this._targets();
    this._hear(audio, dt);
    this._fly(dt);
    const U = this._view(dt, w / h);
    const D = k.detail, fine = Math.max(0, D - 1) / 2;
    this.q = this.q === undefined ? fine : this.q + clamp(fine - this.q, -dt, dt);
    U.uFine = this.q;

    const { geo, rt } = this;
    const put = (b, data, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n); gl.bindBuffer(gl.ARRAY_BUFFER, null); };
    const nObs = this._columns(), nSpr = this._sprites(), nLine = this._lines();
    put(geo.obsBuf, this.obsData, nObs * 12);
    put(geo.sprBuf, this.sprData, nSpr * 11);
    put(geo.lineBuf, this.lineData, nLine * 12);

    const world = (T, mir) => {
      const M = { ...U, uMir: mir };
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      k.use(this.pJet, M, T);
      gl.bindVertexArray(geo.plane);
      gl.drawElements(gl.TRIANGLES, geo.jetN, gl.UNSIGNED_SHORT, 0);
      if (nObs) {
        k.use(this.pRock, M, T);
        gl.bindVertexArray(geo.rock);
        gl.drawElementsInstanced(gl.TRIANGLES, geo.hexN, gl.UNSIGNED_SHORT, 0, nObs);
      }
      k.use(this.pBank, M, T);
      gl.bindVertexArray(geo.bank);
      gl.drawElementsInstanced(gl.TRIANGLES, geo.hexN, gl.UNSIGNED_SHORT, 0, ROWS * COLS * 2);
      gl.bindVertexArray(k.h.vao);
      if (!mir) {
        k.use(this.pWater, { ...M, uMirror: rt.mirror }, T);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 194);
      }
      gl.depthRange(1, 1);
      k.pass(this.pSky, M, T);
      gl.depthRange(0, 1);
      // light adds to the picture but leaves the distance in alpha alone
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      const px = { ...M, uPx: 1.1 / T.H };
      if (nLine) { k.use(this.pLine, px, T); gl.bindVertexArray(geo.line); gl.drawArrays(gl.TRIANGLE_STRIP, 0, nLine); }
      if (nSpr) { k.use(this.pSprite, px, T); gl.bindVertexArray(geo.sprite); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSpr); }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.bindVertexArray(k.h.vao);
    };
    world(rt.mirror, 1);
    world(rt.ms, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pRays, { uTex: rt.scene, uSunUv: U.uSunUv, uN: [14, 22, 30, 40][D] }, rt.rays);
    k.pass(this.pPost, { ...U, uTex: rt.scene, uRays: rt.rays, uMove: this.v * 0.0075, uN: [9, 15, 18, 22][D], uRay: 0.26, uTint: PALETTES[this.pal][3].map((c) => 0.35 + 0.35 * c) }, null);
    k.blit(ctx, w, h);
  }

  // ---- what is heard goes in the way

  _hear(audio, dt) {
    const h = audio.hear, P = this.phase;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    if (h.kickEnv < 0.35) this.bass = ease(this.bass, clamp(h.bass * 1.3 - 0.12), 11, 5);
    this.bassK = ease(this.bassK, 0.022 + 0.075 * h.bassPitch, 5, 5);
    P.bass = (P.bass + dt * (2.0 + 2.5 * this.bass)) % (2 * Math.PI);
    this.since += dt;
    const on = audio.musicActive ? 1 : 0;
    this.v = ease(this.v, 105 + 42 * on + 16 * h.low * on + 45 * this.surge, 2.2, 1.2);
    this.thrust = ease(this.thrust, clamp(0.30 + 0.25 * on + 0.55 * h.kickEnv + 0.6 * this.surge), 22, 5);
    this.surge *= Math.exp(-dt * 1.1);
    this.flash *= Math.exp(-dt * 8);
    this.shake *= Math.exp(-dt * 7);

    // one beat from eruption to near miss, at any tempo
    let T = audio.tempoLocked ? audio.beatInterval : 0.52;
    while (T < 0.42) T *= 2;
    while (T > 0.84) T /= 2;
    const s = this.S + this.v * T;
    if (h.drop) { this.surge = 1; this.owed = 1; }
    let kick = h.kick || (h.drop ? 0.9 : 0);
    if (!kick && audio.beat && audio.musicActive && this.since > 3) kick = 0.3; // no drum: still in time
    if (kick) this._stand(s, kick);
    if (h.snare) this._lance(s, h.snare);
    if (h.note) this._string(s, h.pitch, h.note);
    if (h.hat) this._splinters(h.hat);
  }

  /** Choose where to be at `s`, unless a point that close is already fixed. */
  _point(list, s, near, pick) {
    const last = list[list.length - 1];
    if (last && s - last.s < near) return last;
    const from = last ? last.p : list === this.wx ? this.x : this.y;
    const pt = { s, p: pick(from), from, left: false, right: false };
    list.push(pt);
    return pt;
  }

  _stand(s, k) {
    this.since = 0;
    const pt = this._point(this.wx, s, this.v * 0.3, (from) => {
      const m = 8.2 + 2.6 * k * this._r() + 1.2 * k;
      this.side = this._r() < 0.8 ? -this.side : this.side;
      if (Math.abs(from + this.side * m) > REACH) this.side = -this.side;
      return clamp(from + this.side * m, -REACH, REACH);
    });
    s = pt.s;
    // on the line the jet was holding; a second one at the same point makes a gate
    let sd = pt.from >= pt.p ? 1 : -1, out = 0;
    if (pt[sd > 0 ? 'right' : 'left']) sd = -sd;
    if (pt[sd > 0 ? 'right' : 'left']) out = 13;
    pt[sd > 0 ? 'right' : 'left'] = true;
    const r = 2.5 + 0.9 * k, u = r * 0.866, edge = pt.p + sd * (SPAN + 1.5 + out), tall = 24 + 24 * k;
    for (const [a, b, hh] of [[0, 0, 1], [2, 0, 0.78], [1, 1, 0.66], [1, -1, 0.5], [3, 1, 0.42], [3, -1, 0.58], [4, 0, 0.36], [2, 2, 0.3], [2, -2, 0.24]]) {
      this.obs.push({ kind: 0, x: edge + sd * (u + a * u), y: 0, s: s + b * r * 1.5, r: r * 0.985, ax: [0, 1, 0],
        len: tall * hh * (0.85 + 0.3 * this._r()), age: 0, wait: (a + Math.abs(b)) * 0.022 * (0.6 + this._r()), k, seed: this._r() });
    }
    const cx = edge + sd * 2.5 * u;
    this.kicks.unshift({ s, x: cx, age: 0, k });
    this.kicks.length = Math.min(4, this.kicks.length);
    this.shake = Math.max(this.shake, k);
    for (let i = 0; i < 20; i++) { // water thrown up around its feet
      const a = this._r() * 6.283, q = this._r(), sp = 5 + 15 * this._r();
      this.bits.push({ t: 0, life: 0.55 + 0.6 * this._r(), puff: 1, x: cx + Math.cos(a) * 2.6 * u, y: 0.5, s: s + Math.sin(a) * 2.2 * u - 2,
        vx: Math.cos(a) * sp * 0.6, vy: (12 + 30 * q) * (0.6 + 0.5 * k), vs: Math.sin(a) * sp * 0.6, r: 1.1 + 1.7 * this._r(), e: 0.55 * k + 0.2, seed: this._r() });
    }
  }

  _lance(s, k) {
    const r = 1.35 + 0.35 * k, need = (this.spin ? SPAN + 1 : 2.9) + r * 1.15 + 1.5;
    const pt = this._point(this.wy, s, this.v * 0.26, (from) => {
      const m = 5.5 + 3 * k * this._r(), up = from < 12 ? 1 : from > 18 ? -1 : this._r() < 0.5 ? 1 : -1;
      return clamp(from + up * m, LOW, HIGH);
    });
    s = pt.s;
    let over = pt.from > pt.p;                // it ducks: the lance goes above
    if (!over && pt.p - need < 1.5) over = true;
    const y = pt.p + (over ? need : -need), q = this.bank = -this.bank, tilt = (this._r() - 0.5) * 0.14;
    const x0 = q * 47, near = this.wx.length ? this.wx[this.wx.length - 1].p : this.x;
    const ax = norm([-q, tilt, 0]), len = (Math.abs(x0 - near) + 10 + 8 * this._r());
    this.obs.push({ kind: 1, full: 0, x: x0, y: y - tilt * Math.abs(x0 - near), s, r, ax, len, age: 0, wait: 0, k, seed: this._r() });
    // smaller ones beside it, further from the line of flight
    for (let i = 0; i < 2; i++) {
      const o = (over ? 1 : -1) * (2.2 + 2.6 * i), yy = y + o;
      if (yy < 1) continue;
      this.obs.push({ kind: 1, full: 0, x: x0, y: yy - tilt * Math.abs(x0 - near), s: s + (i ? -3 : 3), r: r * (0.62 - 0.14 * i), ax, len: len * (0.84 - 0.2 * i - 0.1 * this._r()), age: 0, wait: 0.03 + 0.03 * i, k, seed: this._r() });
    }
    for (const o of this.obs) if (o.kind && !o.full) o.full = o.len;
    this.flash = Math.max(this.flash, k);
    for (let i = 0; i < 12; i++) {
      this.bits.push({ t: 0, life: 0.3 + 0.35 * this._r(), puff: 0, x: q * (SHORE + 3) - q * 8 * this._r(), y: y + 3 * (this._r() - 0.5), s: s + 5 * (this._r() - 0.5),
        vx: -q * (10 + 45 * this._r()), vy: 16 * (this._r() - 0.3), vs: 20 * (this._r() - 0.5), r: 0.16, c: [1.6, 2.6, 3.8], seed: this._r() });
    }
  }

  _string(s, pitch, k) {
    let y = 5 + 23 * clamp(pitch);
    const need = 3.6;
    const pt = this._point(this.wy, s, this.v * 0.24, (from) => (Math.abs(y - from) > need ? from : clamp(y + (from >= y ? need : -need), LOW, HIGH)));
    // the point may be held by something else: then the string gives way
    if (Math.abs(y - pt.p) < need) y = pt.p + (y >= pt.p ? need : -need);
    const t = clamp(pitch);
    const c = t < 0.5 ? [mix(1.0, 0.9, t * 2), mix(0.16, 0.30, t * 2), mix(0.50, 1.0, t * 2)] : [mix(0.9, 0.10, t * 2 - 1), mix(0.30, 0.95, t * 2 - 1), 1.0];
    this.fil.push({ s: pt.s, y, age: 0, k, c, q: this._r() });
    if (this.fil.length > 12) this.fil.shift();
  }

  _splinters(k) {
    for (let i = 0; i < 16 + 12 * k; i++) {
      const a = this._r() * 6.283, r = 8 + 20 * this._r() ** 1.3;
      this.bits.push({ t: -0.05 * this._r(), life: 1.0, puff: 0, hat: 1, a, rad: r, x: this.x + Math.cos(a) * r, y: Math.max(1.5, this.y + Math.sin(a) * r * 0.75), s: this.S + 26 + 95 * this._r(),
        vx: 0, vy: 0, vs: -25, r: 0.10 + 0.08 * this._r(), c: [5.2 * k, 4.3 * k, 3.1 * k], seed: this._r() });
    }
  }

  // ---- flight

  /** Move [p, v] along the cubics that meet every point in `list` at rest. */
  _meet(list, p, v, dt, rest) {
    let left = dt * this.v, at = this.S;
    while (list.length && left > 0) {
      const w = list[0], d = w.s - at;
      if (d <= left) { p = w.p; v = 0; left -= Math.max(0, d); at = Math.max(at, w.s); this.lastPt = w; list.shift(); continue; }
      const T = d / this.v, u = left / d, D = w.p - p;
      const c2 = 3 * D - 2 * v * T, c3 = -2 * D + v * T;
      const q = p + v * T * u + c2 * u * u + c3 * u * u * u;
      v = (v * T + 2 * c2 * u + 3 * c3 * u * u) / T;
      return [q, v];
    }
    if (left > 0) { // nothing ahead: drift back to a lazy weave
      const t = left / this.v, k = 1.5;
      const a = k * k * (rest - p) - 2 * k * v;
      v += a * t;
      p += v * t;
    }
    return [p, v];
  }

  _fly(dt) {
    this.time += dt;
    const P = this.phase, vx0 = this.vx;
    P.weave += dt;
    P.flow = (P.flow + dt * 0.008) % 1;
    P.drift = (P.drift + dt * 0.0012) % 1;
    [this.x, this.vx] = this._meet(this.wx, this.x, this.vx, dt, 7 * Math.sin(P.weave * 0.55));
    [this.y, this.vy] = this._meet(this.wy, this.y, this.vy, dt, 13.5 + 3.5 * Math.sin(P.weave * 0.37 + 1));
    this.S += this.v * dt;

    // lean into the turn, but lie level with a lance while slipping past it
    const ax = (this.vx - vx0) / dt;
    let want = clamp(ax / 130, -1.15, 1.15) * 0.8 + clamp(this.vx / 60, -0.6, 0.6);
    let flat = 0;
    for (const o of this.obs) if (o.kind) { const z = Math.abs(o.s - this.S - this.v * 0.03); flat = Math.max(flat, 1 - sstep(14, 34, z)); }
    want *= 1 - 0.85 * flat;
    const e = 1 - Math.exp(-dt * (flat > 0.3 ? 26 : 13));
    this.roll += (want - this.roll) * e;
    const most = mix(1.6, 0.3, flat);
    this.roll = clamp(this.roll, -most, most);
    this.pitch += (clamp(this.vy / 90, -0.5, 0.5) - this.pitch) * e;
    this.yaw += (clamp(this.vx / 170, -0.35, 0.35) - this.yaw) * e;
    const open = !this.obs.some((o) => o.kind && o.s > this.S - 12 && o.s < this.S + this.v * 0.9);
    if (this.owed > 0 && !this.spin) { if (open) { this.spin = 1e-4; this.owed = 0; } else this.owed -= dt / 4; }
    if (this.spin) { this.spin += dt / 0.75; if (this.spin >= 1) this.spin = 0; }

    for (const l of [this.obs, this.fil, this.kicks]) for (const o of l) o.age += dt;
    // once missed, a lance snaps back into its bank, out of the camera's way
    for (const o of this.obs) if (o.kind && o.s < this.S - 7) o.len = Math.max(1, Math.min(o.len, o.full * (1 - (this.S - 7 - o.s) / 13)));
    for (const b of this.bits) {
      b.t += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.s += b.vs * dt;
      if (b.puff) { b.vy -= 44 * dt; const q = Math.exp(-dt * 1.6); b.vx *= q; b.vs *= q; b.r += dt * 5; }
    }
    this.obs = this.obs.filter((o) => o.s > this.S - 50).slice(-MAX_OBS);
    this.fil = this.fil.filter((o) => o.s > this.S - 30);
    this.bits = this.bits.filter((b) => b.t < b.life && b.s > this.S - 40 && b.y > -2).slice(-620);
    this.past.unshift({ s: this.S, x: this.x, y: this.y, m: this._matrix(), g: clamp(Math.abs(ax) / 190 + Math.abs(this.roll) * 0.3 - 0.1) });
    while (this.past.length > 2 && this.past[this.past.length - 2].s < this.S - 45) this.past.pop();
  }

  /** Columns of the jet's rotation: its right, up and forward. */
  _matrix() {
    const r = -(this.roll + this.side * 2 * Math.PI * sstep(0, 1, this.spin)), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const f = [sy * cp, sp, cy * cp], r0 = [cy, 0, -sy], u0 = cross(f, r0);
    const c = Math.cos(r), s = Math.sin(r);
    return [...r0.map((v, i) => v * c + u0[i] * s), ...u0.map((v, i) => v * c - r0[i] * s), ...f];
  }

  /** The path already flown, `back` metres ago: clear of everything by definition. */
  _was(back) {
    const L = this.past, s = this.S - back;
    for (let i = 0; i < L.length - 1; i++) if (L[i + 1].s <= s) { const f = clamp((L[i].s - s) / Math.max(1e-3, L[i].s - L[i + 1].s)); return [mix(L[i].x, L[i + 1].x, f), mix(L[i].y, L[i + 1].y, f)]; }
    const l = L[L.length - 1];
    return [l.x, l.y];
  }

  _view(dt, aspect) {
    const tall = sstep(1.3, 0.6, aspect), dist = mix(23, 29, tall) + 3 * this.surge;
    const [hx, hy] = this._was(dist * 0.85), e = 1 - Math.exp(-dt * 16);
    const to = [hx * 0.9, mix(hy, 14, 0.25) + mix(5.2, 7.0, tall), mix(this.x, hx, 0.45), mix(this.y, 14, 0.2)];
    this.cam = this.cam ? this.cam.map((v, i) => v + (to[i] - v) * e) : to;
    const t = this.time, sh = 0.16 * this.shake + 0.02;
    const cam = [this.cam[0] + sh * Math.sin(t * 61), Math.max(3, this.cam[1] + sh * Math.sin(t * 53 + 1)), -dist];
    const fwd = norm([(this.cam[2] - cam[0]) * 0.55, this.cam[3] + 1.5 - cam[1], dist + 32]);
    const r0 = norm(cross([0, 1, 0], fwd)), u0 = cross(fwd, r0), rl = -0.20 * this.roll;
    const c = Math.cos(rl), s = Math.sin(rl);
    const right = r0.map((v, i) => v * c + u0[i] * s), up = u0.map((v, i) => v * c - r0[i] * s);
    const ty = mix(0.56, 0.86, tall) * (1 + 0.14 * this.surge), tan = [ty * aspect, ty];
    // the river winds: curvature, and the heading it adds up to
    const A = 0.00016, l = 760, bend = A * Math.sin(this.S / l), heading = -2 * A * l * Math.cos(this.S / l);
    const az = -0.33 - heading * 0.5, el = 0.125, sun = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
    const uvOf = (d) => { const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2], q = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return [0.5 + 0.5 * q(right) / z / tan[0], 0.5 + 0.5 * q(up) / z / tan[1]]; };
    const row = Math.floor(this.S / DZ), kicks = [0, 1, 2, 3].map((i) => this.kicks[i] || { s: -1e4, x: 0, age: 9, k: 0 });
    const burn = [1.5, 0.8, 0.45].map((v) => v * (0.3 + 1.6 * this.thrust));
    return {
      uCam: cam, uRight: right, uUp: up, uFwd: fwd, uTan: tan, uSun: sun, uPal: new Float32Array(PALETTES[this.pal].flat()), uNoise: this.noise,
      uBend: bend, uS: this.S % LOOP, uRow: row % WRAP, uOff: row * DZ - this.S, uBass: this.bass, uBassK: this.bassK, uBassP: this.phase.bass, uSurge: this.surge,
      uKick: new Float32Array(kicks.flatMap((q) => [q.s - this.S, q.age, q.k])), uKX: kicks.map((q) => q.x),
      uJet: [this.x, this.y, 0], uJM: new Float32Array(this._matrix()), uBurn: burn, uThrust: this.thrust, uLit: sstep(6, 15, this.y) * 0.7 + 0.3,
      uFlash: [0.5, 0.8, 1.2].map((v) => v * this.flash * 1.2), uFlow: this.phase.flow, uDrift: this.phase.drift, uHeading: heading * 0.5,
      uSunUv: uvOf(sun), uFoe: uvOf([0, 0, 1]),
    };
  }

  // ---- buffers for the frame

  _columns() {
    const D = this.obsData;
    let n = 0;
    for (const o of this.obs) {
      const g = o.kind ? clamp(1 - Math.exp(-(o.age - o.wait) * 15)) * (o.age > o.wait) : rise(o.age - o.wait);
      if (g <= 0) continue;
      D.set([o.x, o.y, o.s - this.S, o.r, ...o.ax, Math.max(0.5, o.len * g), o.age, o.k, o.kind, o.seed], n++ * 12);
      if (n === MAX_OBS) break;
    }
    return n;
  }

  _sprites() {
    const D = this.sprData, pal = PALETTES[this.pal];
    let n = 0;
    const add = (x, y, z, r, c, a, len = 0, kind = 0, seed = 0) => { if (n < MAX_SPR) D.set([x, y, z, r, c[0], c[1], c[2], a, len, kind, seed], n++ * 11); };
    for (const b of this.bits) {
      const z = b.s - this.S;
      if (b.t < 0) continue;
      if (b.puff) {
        const u = b.t / b.life, a = sstep(0, 0.12, u) * (1 - u) ** 1.4 * b.e;
        add(b.x, Math.max(b.y, 0.2), z, b.r, [0, 1, 2].map((i) => a * (pal[5][i] * 0.55 + pal[3][i] * 0.16 + 0.05)), a * 0.75, 0, 1, b.seed);
      } else {
        let { x, y } = b;
        const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy), l = Math.abs(z) < 30 ? 7.5 : 0;
        if (d < l) { x = this.x + dx / d * l; y = this.y + dy / d * l; } // never through the jet
        const tw = b.hat ? (0.45 + 0.55 * Math.sin(b.t * 38 + b.seed * 40)) * Math.exp(-b.t * 1.5) * sstep(0, 0.03, b.t) * 1.15 : 1 - b.t / b.life;
        add(x, y, z, b.r, b.c.map((v) => v * Math.max(0.1, tw)), 0, this.v * (b.hat ? 0.016 : 0.006));
      }
    }
    // fine spray hanging in the air, always there to rush past
    for (let i = 0; i < 90; i++) {
      const f = (i * 0.61803) % 1, g = (i * 0.75488) % 1, L = 190, z = ((i * 37.7 - this.S) % L + L) % L - 20;
      const x = (f - 0.5) * 62, y = 1.5 + 30 * g * g;
      if (Math.hypot(x - this.x, y - this.y) < 7 && z < 25) continue;
      const e = 0.5 * sstep(170, 90, z) * sstep(-18, 0, z);
      add(x, y, z, 0.055, pal[3].map((v) => v * e), 0, this.v * 0.014);
    }
    // burners: a tapering column of light with shock diamonds in it
    const m = this._matrix(), T = this.thrust, N = 22, L = 3.5 + 8.5 * T;
    for (const sd of [-0.74, 0.74]) for (let i = 0; i < N; i++) {
      const u = i / N, zz = -7.1 - L * u, r = mix(0.60, 0.20, u) * (0.9 + 0.15 * T), dia = 0.5 + 0.5 * Math.cos(u * L * 2.9), e = (1 - u) ** 1.7 * (0.22 + 0.5 * T) * (0.35 + 0.9 * dia * dia);
      const c = [mix(0.75, 1.0, u) * e, mix(0.62, 0.30, u) * e, mix(1.0, 0.16, u) * e];
      add(this.x + m[0] * sd + m[6] * zz, this.y + m[1] * sd + m[7] * zz, m[2] * sd + m[8] * zz, r, c, 0);
    }
    for (const sd of [-0.74, 0.74]) add(this.x + m[0] * sd - m[6] * 7.4, this.y + m[1] * sd - m[7] * 7.4, m[2] * sd - m[8] * 7.4, 2.3, [0.34 * T, 0.17 * T, 0.09 * T], 0);
    return n;
  }

  _lines() {
    const D = this.lineData;
    let n = 0;
    // strips joined by repeating their first and last points
    const strip = (pts) => {
      const put = (i, sd) => {
        if (n >= LINE_V) return;
        const a = pts[i], last = i === pts.length - 1, b = last ? a : pts[i + 1], o = last ? pts[i - 1] : null;
        D.set([a.p[0], a.p[1], a.p[2], ...(last ? a.p.map((v, j) => 2 * v - o.p[j]) : b.p), sd, a.w, a.c[0], a.c[1], a.c[2], a.soft], n++ * 12);
      };
      put(0, -1);
      for (let i = 0; i < pts.length; i++) { put(i, -1); put(i, 1); }
      put(pts.length - 1, 1);
    };
    const S = 40;
    for (const f of this.fil) {
      const z = f.s - this.S, on = sstep(0, 0.05, f.age) * (1.1 + 2.6 * Math.exp(-f.age * 5)) * (0.4 + 0.6 * f.k) * 2.2, pts = [];
      for (let i = 0; i <= S; i++) {
        const u = i / S * 2 - 1, x = u * (SHORE + 16), sag = 0.0016 * (x - this.x) ** 2;
        const hum = 0.55 * Math.exp(-f.age * 3) * Math.sin((i / S) * Math.PI * (5 + Math.floor(f.q * 4))) * Math.sin(f.age * 62);
        // bright where the jet will pass, fading towards the banks
        const e = on * (0.35 + 0.65 * Math.exp(-((x - this.x) ** 2) / 500)) * Math.min(1, (1 - Math.abs(u)) * 7);
        pts.push({ p: [x, f.y + Math.sign(f.y - this.y || 1) * Math.min(sag, 3) + hum, z], w: 1.5, c: f.c.map((v) => v * e), soft: 0 });
      }
      strip(pts);
    }
    // vapour off the wingtips in a hard turn
    const L = this.past.slice(0, TRAIL);
    if (L.length > 3) for (const sd of [-1, 1]) {
      const pts = [];
      for (const q of L) {
        const z = q.s - this.S, age = -z / 45, e = (0.008 + 0.13 * q.g) * (1 - age) * sstep(0, 0.05, age + 0.03);
        if (z < -21) break;
        pts.push({ p: [q.x + q.m[0] * SPAN * sd - q.m[6] * 4, q.y + q.m[1] * SPAN * sd - q.m[7] * 4, z + q.m[2] * SPAN * sd - q.m[8] * 4], w: 0.07 + 0.28 * age, c: [e, e * 0.94, e * 0.92], soft: 1 });
      }
      if (pts.length > 2) strip(pts);
    }
    return n;
  }
}
