/**
 * Spectrum City: a metropolis at dusk that takes the music apart.
 *
 * A drone glides along a bay in front of an endless city. Every voice has its
 * own part of it (see lib/hearing.js):
 *
 *   kick      the city jumps. A straight front runs inland from the quay and out
 *             into the bay; whole towers slide up out of their podiums as it
 *             passes, row after row, the water swells and the boats ride it
 *   bass      a district rises behind the shore, its offices light up, and it
 *             stands while the note holds: low notes broad at the left, high
 *             ones narrow at the right
 *   snare     the searchlights scissor to the other side, flare, and stay there;
 *             where they meet cloud the cloud is lit
 *   hi-hat    windows glint, other ones each time; brightness in the sound
 *             makes the bay glitter
 *   melody    an aircraft with its landing lights on flies the tune between the
 *             highest roofs and the top of the frame, higher for higher notes. Its trail keeps the
 *             tune, coloured by pitch (amber, rose, blue), spreads and is pulled
 *             apart by the wind; the floodlit crowns below lean to its colour
 *   drop      the windows come on in a wave from the centre, the beams stand up
 *
 * The rest of the spectrum is only fine relief in the roof line, and each block
 * inland hears it a moment later. With nothing playing the skyline breathes and
 * the aircraft holds its course.
 *
 * The buildings are modelled (tools/buildings.py): nineteen types in three
 * levels of detail, with ambient occlusion baked per vertex. Every one stands
 * with its own width, depth, height, share of lit rooms and brightness. A
 * tower's vertices are measured from its roof and its shaft runs far below the
 * ground, so it rises like a lift and a storey is always 0.15 units; the podium
 * stands still. Facades come from two texture arrays (tools/textures.py): one
 * with the material (albedo, light from above, light from below, glass), one
 * with the lit rooms. The rooms are sorted into four groups by how early they
 * are switched on, one per channel, so any share of lit windows is a weighted
 * sum and the mip chain keeps it steady far away. Trees are cards
 * (tools/trees.py). Clouds, waves and haze share one noise texture, drawn once.
 *
 * Offices have dark floors, late floors and a few cold ones; walls that look
 * right lie in shade. Cars are streaks: red one way, pale the other.
 *
 * The heights are worked out per building on the CPU, which also culls. Passes:
 * the city upside down at half size for the reflection; then city, sky + water +
 * streets behind it, trees, points of light, beams, trail, and a grade.
 *
 * kit.detail arrives in the shaders as uQ, eased so a change of tier fades in:
 * more taps in the reflection, finer layers of ripples and cloud; the finest
 * models reach further inland.
 */
import { GLKit } from '../lib/glhost.js?v=16';

const K = 0.75;                       // the models are drawn at this scale: a storey is 0.15
const BLOCK = 12;                     // an avenue runs inland every so far
const BLOCKS = 12;
const P = BLOCK * BLOCKS;             // the city repeats after this distance
const ROWS = 16;
const ROWZ = 3.2 * K;
const SHORE = 2.6 * K;                // from the front row to the water's edge
const LAND = 0.16 * K;                // the quay above the water
const BANDS = 48;
const SPAN = 36;                      // width of the spectrum in the world
const WAVES = 8;                      // fronts under way at once
const BEAMS = 12;
const TUNE = 2.5;                     // seconds of melody across the span
const TRAIL = 160;                    // joints of the trail behind the aircraft
const BUDGET = 1.9e6;                 // pixels drawn as standard
const NEAR = 0.5;
const FAR = 220;
const URL = 'assets/scenes/';
const LITS = [0, 1, 2, 3, 4, 5, 6, 7, 11];     // facades with rooms behind them
const MATS = 12;

const PROJ = `v.z * ${((FAR + NEAR) / (FAR - NEAR)).toFixed(6)} - ${((2 * FAR * NEAR) / (FAR - NEAR)).toFixed(6)}`;
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DArray;
uniform vec3 uCam;       // x offset of the city, height, distance from the front row
uniform mat3 uRot;       // rows: right, up, forward
uniform vec2 uFov;       // half extents of the view at distance 1
uniform float uCx;       // where the spectrum is centred, relative to the camera
uniform float uTime, uHigh;
uniform vec3 uHill;      // the bass line: x relative to the camera, half width, amount
uniform vec2 uHat;       // glint strength, and which windows
uniform float uDrift;    // distance flown; unlike uCam.x it does not wrap with the city
uniform float uQ;        // fidelity: 0 reduced, 1 standard, 2 high, 3 ultra; any value between
uniform vec3 uGlow, uHaze, uTop, uWarm, uCool, uTuneA, uTuneB;
uniform vec3 uWaves[${WAVES}];   // distance from the quay, lift, light
uniform sampler2D uNoise;        // tiling: two clouds, and the slopes of a third
const float P = ${P.toFixed(1)}, TURN = 6.2831853 / P;       // patterns in x repeat with the city
const float LAND = ${LAND.toFixed(3)}, K = ${K.toFixed(4)};
// smoothstep running downhill: reversed edges are undefined in GLSL
float fallstep(float hi, float lo, float x) { float t = clamp((hi - x) / max(hi - lo, 1e-7), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float tier(float n) { return clamp(uQ - n + 1.0, 0.0, 1.0); }   // 1 once tier n is reached
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// all light is stored as c / (1 + max c), which keeps multisampled edges of
// very bright things smooth
vec3 enc(vec3 c) { c = max(c, 0.0); return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 dec(vec3 c) { return c / max(0.02, 1.0 - max(c.r, max(c.g, c.b))); }
vec3 tune(float p) { vec3 m = vec3(1.0, 0.68, 0.56); p = smoothstep(0.26, 0.64, p); return p < 0.5 ? mix(uTuneA, m, p * 2.0) : mix(m, uTuneB, p * 2.0 - 1.0); }
// the glow behind everything, by view direction
vec3 airglow(vec3 d) {
  float y = max(d.y, 0.0);
  float mid = exp(-pow(abs((d.x / max(d.z, 0.2)) - uCx / uCam.z) * 1.1, 2.0));
  vec3 c = mix(uTop, uHaze, exp(-y * 2.8));
  return c + uGlow * exp(-y * 6.4) * (0.27 + 0.58 * mid);
}
// haze starts at the shore, hugs the ground, and drifts in banks
vec3 haze(vec3 c, vec3 rel) {
  float d = length(rel);
  vec3 dir = rel / max(d, 1e-3);
  float inland = max(0.0, (rel.z - uCam.z + 1.0) / max(dir.z, 0.15));
  float y = max(rel.y + uCam.y, 0.0);
  float bank = textureLod(uNoise, vec2((rel.x + uDrift) * 0.012 + uTime * 0.004, y * 0.03 + rel.z * 0.017), 2.0).r;
  float f = 1.0 - exp(-inland * (0.010 + 0.034 * exp(-y * 0.30)) * (0.35 + 1.3 * bank) - d * 0.0016);
  return mix(c, airglow(dir) * 0.86, f);
}
vec4 project(vec3 rel) { vec3 v = rel * uRot; return vec4(v.xy / uFov, ${PROJ}, v.z); }
`;

// ---- the city --------------------------------------------------------------

const CITY_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec3 aN;
layout(location = 3) in vec3 aMisc;   // occlusion, material, height over the floodlights
layout(location = 4) in vec4 i0;      // x relative to the camera, z, height, ground
layout(location = 5) in vec4 i1;      // seed, facade, second facade, quarter turns
layout(location = 6) in vec4 i2;      // share of lit rooms, light of the front, crown light, tone
layout(location = 7) in vec4 i3;      // roofs of the neighbours: left, right, front, behind
layout(location = 8) in vec4 i4;      // pitch, how recent a note began, stretch of the plan
uniform float uFlip;
out vec3 vRel, vN;
out vec2 vUv;
out vec4 vS;                          // occlusion, over the floodlights, above ground, below the roof
flat out ivec3 vLay;                  // material, layer, layer of the rooms
flat out vec4 vI2, vI3;
flat out vec3 vTint, vCrown, vWa, vWb;
flat out vec4 vOff;                   // offset of the rooms, seed, note
const vec3 STONE[8] = vec3[8](vec3(0.46, 0.50, 0.54), vec3(0.62, 0.58, 0.52), vec3(0.74, 0.65, 0.53), vec3(0.56, 0.27, 0.19),
  vec3(0.62, 0.60, 0.57), vec3(0.42, 0.45, 0.50), vec3(0.72, 0.64, 0.56), vec3(0.66, 0.66, 0.64));
void main() {
  int m = int(aMisc.y + 0.5);
  bool fixedPart = m >= 128;
  if (fixedPart) m -= 128;
  vec3 p = aPos / 1024.0 * vec3(i4.z, K, i4.w), n = aN;
  bool foot = !fixedPart && aPos.y < -15000.0;
  int r = int(i1.w + 0.5);
  if (r == 1) { p.xz = vec2(-p.z, p.x); n.xz = vec2(-n.z, n.x); }
  else if (r == 2) { p.xz = -p.xz; n.xz = -n.xz; }
  else if (r == 3) { p.xz = vec2(p.z, -p.x); n.xz = vec2(n.z, -n.x); }
  float raw = i0.w + p.y + (fixedPart ? 0.0 : i0.z);
  float y = fixedPart ? raw : foot ? i0.w : max(raw, i0.w);          // the shaft ends at the ground
  vec2 uv = aUv / 256.0;
  uv.y -= (y - raw) * (5.0 / K);
  vec3 rel = vec3(i0.x + p.x, y - uCam.y, i0.y + p.z + uCam.z);
  vRel = rel; vN = n; vUv = uv;
  vS = vec4(aMisc.x / 255.0, aMisc.z / 32.0 * K, y - i0.w, i0.z + i0.w - y);
  int st = m == 1 ? int(i1.z) : int(i1.y);
  int lay = m < 2 ? st : m == 3 ? 9 : m == 4 ? 10 : m == 5 ? 11 : 8;
  vLay = ivec3(m, lay, m < 2 ? st : m == 5 ? 8 : -1);
  float s1 = h11(i1.x * 71.0 + 1.3), s2 = h11(i1.x * 137.0 + 5.1), s3 = h11(i1.x * 211.0 + 9.7), s4 = h11(i1.x * 317.0 + 2.9);
  vec3 stone = STONE[int(i1.y)] * (0.40 + 0.85 * s1 * s1);
  stone = mix(stone, stone * vec3(1.10, 0.97, 0.82), s2);
  vTint = m < 2 ? stone * 1.5 : m == 2 ? mix(stone, vec3(0.56, 0.53, 0.49) * (0.6 + 0.6 * s1), 0.65) * 1.45 : m == 3 ? vec3(0.85) : m == 4 ? vec3(0.8, 0.82, 0.86) : m == 5 ? stone
    : m == 6 ? vec3(0.42, 0.44, 0.47) : m == 9 ? vec3(0.10, 0.13, 0.15) : m == 10 ? vec3(0.25, 0.19, 0.14) : m == 11 ? vec3(0.50)
    : m == 12 ? (s3 > 0.45 ? vec3(0.22, 0.42, 0.36) : vec3(0.40, 0.24, 0.18)) : m == 13 ? vec3(0.13, 0.22, 0.09) : vec3(1.0);
  // floodlights: tungsten, a few in cooler white; the tune only leans on their colour
  vec3 fl = s4 < 0.75 ? mix(vec3(1.0, 0.64, 0.34), vec3(1.0, 0.80, 0.58), s3) : vec3(0.72, 0.85, 1.0);
  float has = step(0.62, s2);
  vCrown = mix(fl, tune(i4.x), 0.45 * i2.w) * has * (0.35 + 0.65 * s1) * (1.0 + 0.9 * i4.y * i2.w) * i2.z;
  // homes are lit by lamps, offices by tubes, and no two tenants chose the same
  bool home = lay == 3 || lay == 4 || lay == 6;
  vec3 wa = home ? mix(vec3(1.0, 0.50, 0.18), vec3(1.0, 0.64, 0.33), s3) : mix(vec3(1.0, 0.64, 0.32), vec3(0.98, 0.86, 0.66), s3 * s3);
  vec3 wb = home ? mix(vec3(1.0, 0.78, 0.50), vec3(1.0, 0.60, 0.26), s4) : mix(vec3(1.0, 0.74, 0.44), vec3(0.72, 0.88, 1.0), s4 * s4);
  vWa = mix(wa, wa * uWarm * 1.4, 0.30); vWb = mix(wb, wb * uCool * 1.3, 0.20);
  vOff = vec4(floor(s1 * 16.0) * 2.0, floor(s2 * 32.0), i1.x, i4.y);
  vI2 = i2; vI3 = i3;
  if (uFlip > 0.5) rel.y = -y - uCam.y;
  gl_Position = project(rel);
}`;

const CITY_FS = HEAD + `
in vec3 vRel, vN;
in vec2 vUv;
in vec4 vS;
flat in ivec3 vLay;
flat in vec4 vI2, vI3;
flat in vec3 vTint, vCrown, vWa, vWb;
flat in vec4 vOff;
uniform sampler2DArray uMat, uLit;
uniform float uFlip;
out vec4 o;
void main() {
  int m = vLay.x;
  vec3 N = normalize(vN);
  float y = vS.z, X = vRel.x + uCam.x;
  if (m == 7 || m == 8) {                              // lanterns and beacons (thinner than a pixel of the mirror: their halos do there)
    float bl = 0.5 + 0.5 * sin(uTime * 2.2 + vOff.z * 40.0);
    vec3 c = m == 8 ? vec3(1.0, 0.07, 0.04) * (0.5 + 5.0 * bl * bl) * (1.0 - 0.9 * uFlip) : mix(vec3(1.0, 0.70, 0.40) * (0.35 + 0.5 * vOff.z), vCrown * 1.2, 0.5 * vI2.w);
    o = vec4(enc(haze(c, vRel)), 1.0);
    return;
  }
  vec4 t = texture(uMat, vec3(vUv / 16.0, float(vLay.y)));
  vec3 alb = t.r * vTint;
  float top = t.g * 2.0, low = t.b * 2.0, glass = t.a;
  if (m == 9) glass = 0.7;
  if (m == 10 || m == 11 || m == 12 || m == 13) alb = vTint * (0.45 + t.r);
  // light: the open sky, less of it below the neighbours' roofs; a low moon from
  // the left; and the streets, which send their warm light up the walls
  float side = 1.0 - abs(N.y);
  float nb = N.x < -0.5 ? vI3.x : N.x > 0.5 ? vI3.y : N.z < 0.0 ? vI3.z : vI3.w;
  float shut = side * smoothstep(-0.6, 2.2, nb - y) * 0.75;
  float ao = pow(vS.x, 1.6);
  float key = max(dot(N, normalize(vec3(-0.75, 0.45, -0.5))), 0.0);
  vec3 sky = (uTop * 1.7 + uHaze * (0.34 + 0.30 * N.y) + uGlow * (0.045 + 0.05 * max(N.z, 0.0) + 0.03 * abs(N.x)) + vec3(0.50, 0.56, 0.70) * 0.055 * key) * top * (1.0 - shut);
  float cars = 0.70 + 0.30 * sin(X * 39.0 * TURN) * sin(X * 21.0 * TURN + 1.0);
  vec3 street = uWarm * low * (0.62 * exp(-y * 2.1) * cars + 0.050 * exp(-y * 0.55)) * (1.0 - 0.35 * max(N.y, 0.0));
  if (vRel.z - uCam.z < -1.91 && vRel.y + uCam.y < 0.4) {         // the bay lies beyond the lamps, and the quay wall looks away from them
    street *= m == 2 ? 0.16 : 0.45;
    if (m == 2 && N.z < -0.5) alb *= (0.45 + 0.5 * t.r) * (0.55 + 0.9 * texture(uNoise, vec2(X * 43.0 / P, y * 0.9)).g);
  }
  // soot and rain, larger than the facade's own pattern
  if (m < 9) alb *= 0.62 + 0.76 * texture(uNoise, vec2((X + vRel.z) * 19.0 / P + vOff.z * 3.0, vS.w * 0.045)).r;
  // walls that look right turn away from the moon and the afterglow; the foot of a wall sees little sky
  float face = 1.0 - side * (0.56 * max(N.x, 0.0) - 0.42 * max(-N.x, 0.0) + 0.06);
  sky *= face * mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.9, y), side);
  street *= (0.35 + 0.65 * face) * mix(1.0, 0.42 + 0.58 * smoothstep(0.0, 0.20, y), side);
  vec3 col = alb * ao * (sky + street + (uHaze + uWarm * 0.25) * vI2.y * 0.28);
  // floodlights stand on the ledges and lose strength up the wall
  if (vS.y < 7.9 * K) col += alb * vCrown * (vS.x * low) * (1.25 * exp(-vS.y * 3.4) + 0.22 * exp(-vS.y * 0.9)) * (0.30 + 0.70 * side) * (0.70 + 0.30 * cos((vUv.x - 0.5) * 3.14159));
  // rooms
  if (vLay.z >= 0) {
    vec2 at = vUv + (vLay.z == 8 ? vec2(0.0) : vOff.xy), px = fwidth(vUv);
    vec4 e = texture(uLit, vec3(at / 32.0, float(vLay.z)), -0.35);
    float p = vLay.z == 8 ? 0.95 : vI2.x;
    vec4 w = clamp((vec4(p) - vec4(0.0, 0.15, 0.35, 0.65)) / vec4(0.12, 0.20, 0.30, 0.35), 0.0, 1.0);
    e *= w;
    // no two rooms are alike, and whole stretches of a tower have gone home
    float big = fallstep(0.65, 0.30, max(px.x, px.y)), rm = h21(floor(vUv) + floor(vOff.z * 631.0));
    float shift = textureLod(uNoise, vec2(vOff.z * 9.0 + floor(vUv.y / 3.0) * 0.137, floor(vUv.x / 6.0) * 0.031), 1.0).r;
    vec3 lit = (vWa * (e.r + e.b) + vWb * (e.g + e.a)) * (vLay.z == 8 ? 0.5 + 0.9 * h21(vec2(floor(vUv.x / 2.0), vOff.z * 77.0)) : (0.55 + 1.15 * fract(vOff.z * 37.0)) * (1.0 + 0.5 * vI2.y) * smoothstep(0.30 - 0.3 * vI2.x, 0.62, shift) * mix(1.0, 0.45 + 1.1 * rm * rm + 0.35 * step(0.93, rm), big));
    lit *= mix(vec3(1.0), mix(vec3(1.12, 0.96, 0.78), vec3(0.94, 1.0, 1.08), fract(rm * 7.7)), 0.6 * big);
    if (vLay.z == 8) lit *= vec3(1.0, 0.80, 0.56);
    else if (vLay.z != 3 && vLay.z != 4 && vLay.z != 6) {       // offices: floors gone dark, floors cleaned or working late, a few under cold tubes
      float fh = h21(vec2(floor(at.y), floor(vOff.z * 419.0))), aw = smoothstep(0.10, 0.75, vI2.x);
      lit *= mix(1.0, mix(0.10 + 1.25 * step(0.18 + 0.36 * fract(vOff.z * 53.0), fh), 1.0, aw) + (0.7 - 0.7 * uFlip) * step(0.90, fh), fallstep(0.9, 0.4, px.y));
      lit = mix(lit, dot(lit, vec3(0.4, 0.5, 0.1)) * vec3(0.84, 0.98, 1.12), (0.8 - 0.5 * uFlip) * step(0.86, fract(fh * 17.3 + vOff.z * 5.0)) * big);
    }
    // dark glass mirrors the sky over the bay, or the glow behind the city; every
    // pane hangs a little differently, so the picture in it breaks up
    vec3 V = normalize(vRel);
    vec2 id = floor(vUv * vec2(1.0, 1.0));
    vec3 Nn = normalize(N + (vec3(h21(id + 3.0), h21(id + 9.0), h21(id + 17.0)) - 0.5) * vec3(0.10, 0.07, 0.10) * big);
    vec3 R = reflect(V, Nn);
    float f = 0.055 + 0.60 * pow(1.0 - clamp(-dot(V, N), 0.0, 1.0), 4.5);
    vec3 env = R.z < 0.0 ? mix(uTop, uHaze, exp(-abs(R.y) * 2.2)) * 1.25 + uGlow * 0.10 * exp(-abs(R.y) * 7.0) : min(airglow(R), vec3(0.40));
    env *= (0.55 + 0.9 * textureLod(uNoise, vec2(R.x * 0.5 + vOff.z * 3.0, R.y * 0.6 + y * 0.02), 2.0).r) * (1.0 - 0.75 * shut) * (0.35 + 0.65 * face);
    col = col * (1.0 - 0.6 * glass) + env * glass * f * 1.9;
    col += lit * (0.82 + 0.18 * side) * (0.95 + 1.1 * uFlip);        // the bay shows lights before walls
    // hi-hats: a few windows near the shore catch the light, others each time
    if (uHat.x > 0.01) {
      float gr = h21(floor(vUv) + vec2(floor(vOff.z * 911.0), uHat.y * 7.0)), lim = 1.0 - 0.036 * (0.6 + uHigh);
      float glint = step(lim, gr) * mix(0.25, 1.0, fract((gr - lim) * 700.0));
      vec2 fl = fract(vUv) - vec2(0.38, 0.62);               // a reflection in the pane, not a white tile
      glint *= 1.25 * exp(-dot(fl, fl) * 9.0);
      col += vec3(1.0, 0.95, 0.86) * glint * glass * uHat.x * 4.6 * fallstep(0.9, 0.35, max(px.x, px.y)) * exp(-max(vRel.z - uCam.z, 0.0) * 0.12);
    }
  } else if (m == 9) {
    col += uHaze * 0.12;
  }
  o = vec4(enc(haze(col, vRel)), 1.0);
}`;

// ---- trees: photographs on cards --------------------------------------------

const TREE_VS = HEAD + `
layout(location = 0) in vec4 a;       // x, z, height, which
uniform float uFlip;
out vec2 vUv;
out vec3 vRel;
flat out vec2 vK;
void main() {
  float x = mod(a.x - uCam.x + P * 0.5, P) - P * 0.5;
  int c = gl_VertexID % 6;
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  vec3 rel = vec3(x + (q.x - 0.5) * a.z, LAND + q.y * a.z - uCam.y, a.y + uCam.z);
  float s = h11(a.x * 3.1 + a.y), fl = s > 0.5 ? 1.0 - q.x : q.x;
  vUv = (vec2(fl, 1.0 - q.y) * 0.97 + 0.015 + vec2(mod(a.w, 2.0), floor(a.w * 0.5))) * 0.5;
  vRel = rel; vK = vec2(s, a.y);
  if (uFlip > 0.5) rel.y = -(rel.y + uCam.y) - uCam.y;
  gl_Position = project(rel);
}`;
const TREE_FS = HEAD + `
in vec2 vUv;
in vec3 vRel;
flat in vec2 vK;
uniform sampler2D uTrees;
uniform float uFlip;
out vec4 o;
void main() {
  vec4 t = texture(uTrees, vUv, -0.6);
  float a = clamp((t.b - 0.38) / max(fwidth(t.b), 0.08) + 0.5, 0.0, 1.0);
  if (a < (uFlip > 0.5 ? 0.5 : 0.04)) discard;
  t.rg /= max(t.b, 0.25);
  vec3 leaf = mix(vec3(0.10, 0.16, 0.06), vec3(0.20, 0.17, 0.06), vK.x);
  vec3 c = leaf * (0.55 + 0.8 * vK.x) * (t.r * (uHaze * 1.1 + uTop * 1.5) + uWarm * t.g * t.g * 1.5);
  o = vec4(enc(haze(c, vRel)), a);
}`;

// ---- sky, streets and the bay ------------------------------------------------

const SKY_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);       // behind everything
}`;
const SKY1 = `
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform float uFlip;
uniform sampler2D uMirror;
uniform float uLod;       // log2 of the size drawn over the standard size
uniform float uTaps;
`;
const CLOUDS = `
// broken cloud, seen from underneath: density here, a little nearer the city, and in the large
vec3 clouds(vec3 d, float y) {
  vec2 p = vec2(d.x, d.z) / (y + 0.13);
  vec2 q = p * vec2(0.045, 0.075) + vec2(uDrift * 0.0014, uTime * 0.0009);
  vec4 w = textureLod(uNoise, q * 0.6 + 0.31, 1.0);
  vec2 q1 = q * 1.25 + (w.rg - 0.5) * 0.055;
  float n = textureLod(uNoise, q1, 0.0).r * 0.56 + textureLod(uNoise, q1 * 3.7 + 0.2, 0.0).g * 0.44;
  float n2 = textureLod(uNoise, q1 + vec2(0.003, -0.013), 1.0).r * 0.56 + textureLod(uNoise, q1 * 3.7 + 0.2 + vec2(0.011, -0.048), 1.0).g * 0.44;
  if (uQ > 1.0) n += tier(2.0) * 0.10 * (textureLod(uNoise, q1 * 9.3 + 0.6, 0.0).g - 0.5);
  return vec3(n, n2, w.g);
}
`;
const SKY2 = `
vec3 sky(vec3 d) {
  vec3 c = airglow(d);
  float y = max(d.y, 0.0);
  float az = d.x / max(d.z, 0.2);
  vec3 cd = clouds(d, y);
  float n = cd.x, n2 = cd.y;
  float cov = smoothstep(0.42, 0.66, n + 0.35 * (cd.z - 0.5));
  float rel = clamp((n - n2) * 6.0 + 0.5, 0.0, 1.5);
  float hx = (az * (uCam.z + 9.0) - uHill.x) / (uHill.y * 1.7);
  float beat = 1.0 + 0.8 * uHill.z * exp(-hx * hx);   // lit by the district the bass has raised
  vec3 under = uGlow * (0.05 + 1.05 * exp(-y * 5.0)) + uHaze * 0.75;
  vec2 sp = vec2(az, d.y) * 170.0, si = floor(sp), sf = sp - si - 0.5;
  float sr = h21(si + 40.0);
  vec2 so = (vec2(h21(si + 3.0), h21(si + 11.0)) - 0.5) * 0.7;
  c += vec3(0.8, 0.9, 1.0) * step(0.965, sr) * pow(h21(si + 77.0), 4.0) * 0.8 * exp(-dot(sf - so, sf - so) * 70.0) * smoothstep(0.10, 0.4, y) * (1.0 - cov);
  vec3 cl = uTop * 1.5 + under * (0.12 + 0.70 * rel) * beat;
  c = mix(c, cl, cov * smoothstep(0.0, 0.10, y) * 0.72);
  // the rest of the metropolis: ridge behind ridge, each one more air than city
  if (d.y < 0.09) {
    vec3 air = airglow(vec3(d.x, 0.015, d.z));
    float soft = max(fwidth(d.y), 0.0006);
    float hill = 0.030 + 0.030 * textureLod(uNoise, vec2(az * 0.10 + uDrift * 0.00004, 0.13), 2.0).r;
    c = mix(c, air * 0.86 + uTop * 0.25, 0.34 * fallstep(hill + 0.004, hill - 0.012, d.y));
    for (int i = 0; i < 3; i++) {
      float k = float(i), X = az * (150.0 - 38.0 * k) + uDrift * (0.25 + 0.12 * k) + 71.0 * k;
      vec2 grp = textureLod(uNoise, vec2(X * 0.0061, 0.3 + 0.21 * k), 0.0).rg;
      float id = floor(X), r = h11(mod(id, 977.0) + 31.0 * k), r2 = h11(mod(floor(X * 0.5 + 0.3), 977.0) + 7.0);
      float top = 0.004 + 0.005 * k + (0.012 + 0.006 * k) * grp.r * (0.4 + r) + 0.030 * smoothstep(0.52, 0.72, grp.r) * (r * r2 + 0.25 * r);
      float in_ = fallstep(top + soft * 1.6, top - soft * 1.6, d.y);
      vec3 b = mix(air * (0.80 - 0.09 * k) + uTop * 0.5, air, 0.35 * fallstep(0.014, 0.0, d.y));
      vec2 lp = vec2(X * 4.0, d.y * 700.0), li = floor(lp), lf = lp - li - 0.5;
      float on = step(0.86 - 0.05 * k, h21(mod(li, 977.0) + 13.0 * k)) * exp(-dot(lf, lf) * 9.0) * fallstep(0.0045, 0.0012, soft);
      b += mix(uWarm, uCool, step(0.85, h21(mod(li, 977.0) + 5.0))) * (on * 0.16 * fallstep(0.05, 0.015, d.y) + 0.012) * (0.3 + r);
      c = mix(c, b, in_ * (0.50 + 0.15 * k));
    }
  }
  return c;
}
float lampAt(float x, float step_, float k) { float f = (fract(x / step_) - 0.5) * step_; return exp(-f * f * k); }
vec3 streets(vec3 d) {
  float t = (uCam.y - LAND) / max(-d.y, 1e-3);
  vec3 r = d * t;
  float X = (r.x + uCam.x) / K, z = (r.z - uCam.z) / K;             // measured like the models
  float foot = t * uFov.y * 2.0 / uRes.y / K, fz = foot / max(-d.y, 0.05);
  float a = (fract((r.x + uCam.x) / ${BLOCK}.0 + 0.5) - 0.5) * ${(BLOCK / K).toFixed(3)};       // across the avenue
  float zr = z - 2.6; zr -= floor(zr / 3.2 + 0.5) * 3.2;   // across the street behind each row
  float inl = step(-0.5, z);
  vec4 g = texture(uNoise, vec2(X * 25.0 * K / P, z * 0.13));
  float grit = 0.60 + 0.8 * g.g;
  float ave = fallstep(0.56, 0.54 - foot, abs(a)), blv = step(-1.80, z) * step(z, -0.62), str = fallstep(0.32, 0.30, abs(zr)) * inl;
  float road = max(ave * step(-1.8, z), max(blv, str));
  vec3 alb = mix(vec3(0.24, 0.225, 0.21) * (0.9 + 0.1 * step(0.06, fract(X * 3.0))), vec3(0.055, 0.057, 0.062), road) * grit;
  // markings
  float ln = 0.0;
  for (int i = 0; i < 3; i++) { float q = z + (i == 0 ? 1.44 : i == 1 ? 1.21 : 0.98); ln += clamp((0.012 - abs(q)) / max(fz, 0.008) + 0.5, 0.0, 1.0) * min(1.0, 0.024 / fz) * (i == 1 ? 1.0 : step(0.45, fract(X * 422.0 * K / P))) * step(0.6, abs(a)); }
  ln += clamp((0.014 - abs(a)) / max(foot, 0.008) + 0.5, 0.0, 1.0) * step(-0.5, z) * step(0.4, abs(zr)) * 0.8;
  float zebra = step(0.5, fract(a * 9.0)) * ave * step(abs(z + 0.42), 0.09);
  alb = mix(alb, vec3(0.42), min(1.0, max(ln, zebra)) * 0.6);
  // pools of lamp light
  float pools = 0.10 + 0.9 * lampAt(X, 1.5, 5.0) * exp(-(z + 1.21) * (z + 1.21) * 2.2)
    + 0.75 * lampAt(X + 0.5, 1.0, 9.0) * exp(-(z + 2.15) * (z + 2.15) * 9.0)
    + 0.65 * inl * exp(-pow(abs(a) - 0.62, 2.0) * 5.0) * (0.35 + lampAt(z, 1.6, 5.0)) + inl * 0.30 * exp(-zr * zr * 6.0)
    + 0.45 * exp(-(z + 0.22) * (z + 0.22) * 16.0);                 // shop windows
  vec3 c = alb * (uWarm * pools * 1.05 + uHaze * 0.6);
  // damp asphalt
  c += dec(textureLod(uMirror, clamp(vUv + vec2(0.0, 0.010 * (g.a - 0.5)), 0.002, 0.998), 2.0 + uLod).rgb) * (0.05 + 0.16 * road);
  return haze(c, r);
}
vec3 water(vec3 d) {
  float t = uCam.y / max(-d.y, 1e-3);
  vec3 r = d * t;
  vec2 p = vec2(r.x + uDrift, r.z);
  // four sets of ripples from one map of slopes; mipmaps calm them far away
  vec2 g = (texture(uNoise, p * vec2(0.021, 0.060) + vec2(uTime * 0.0035, -uTime * 0.0065)).ba - 0.5) * 1.25;
  g += (texture(uNoise, mat2(0.94, 0.34, -0.34, 0.94) * p * vec2(0.060, 0.150) + vec2(-uTime * 0.007, -uTime * 0.013)).ba - 0.5) * 0.95;
  if (uQ > 0.0) g += tier(1.0) * (texture(uNoise, mat2(0.97, -0.24, 0.24, 0.97) * p * vec2(0.19, 0.42) + vec2(uTime * 0.016, -uTime * 0.026)).ba - 0.5) * 0.70;
  if (uQ > 1.0) g += tier(2.0) * (texture(uNoise, p * vec2(0.55, 1.1) + vec2(uTime * 0.04, -uTime * 0.05)).ba - 0.5) * 0.55;
  // the same front comes out across the bay as a swell
  float rr = abs(r.z - uCam.z), sw = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWaves[i].y <= 0.0) continue;
    float x = rr - uWaves[i].x;
    sw += uWaves[i].y * exp(-x * x * 0.30) * sin(x * 2.0);
  }
  g.y += sw * 0.85;
  vec2 off = vec2(g.x * 0.010, g.y * 0.060) * (0.45 + 7.0 / (t + 4.0));
  vec3 c = vec3(0.0);
  float ws = 0.0;
  // light smears vertically in rough water
  float len = 0.060 + 0.070 * fallstep(26.0, 5.0, t);
  for (int i = 0; i < 31; i++) {
    if (float(i) >= uTaps) break;
    float k = ((float(i) + 0.5) / uTaps * 2.0 - 1.0) * (15.0 / 14.0);
    float wt = exp(-k * k * 1.5);
    vec2 uv = vUv + off * (0.75 + 0.25 * k) + vec2(0.0, k * len);
    c += dec(textureLod(uMirror, clamp(uv, 0.002, 0.998), 1.2 + uLod).rgb) * wt;
    ws += wt;
  }
  c /= ws;
  float cosi = clamp(-d.y + g.y * 0.34, 0.0, 1.0);
  float fr = 0.05 + 0.95 * pow(1.0 - cosi, 4.0);
  vec3 deep = uTop * 0.30 + uHaze * 0.02;
  c = deep + c * fr * 2.8;
  // facets that catch the glow over the city, and glitter as the sound gets brighter
  c += (uHaze * 0.07 + uGlow * 0.02) * smoothstep(0.15, 0.9, g.y);
  c += mix(uWarm, vec3(1.0), 0.6) * uHigh * 0.45 * smoothstep(0.80 - 0.25 * uHigh, 1.15, g.y - sw * 0.85) * fallstep(30.0, 8.0, t);
  // the foot of the quay is dark
  return c * (0.40 + 0.60 * smoothstep(0.0, 0.8, uCam.z - ${SHORE.toFixed(3)} - r.z));
}
void main() {
  vec3 d = normalize(vec3((vUv * 2.0 - 1.0) * uFov, 1.0) * transpose(uRot));
  if (uFlip > 0.5) d.y = -d.y;
  vec3 c;
  if (d.y >= -0.0005) { c = sky(d); if (uFlip > 0.5) c = mix(c, dot(c, vec3(0.3, 0.5, 0.2)) * vec3(1.0, 1.0, 1.10), 0.85) * 0.55; }   // dirty water keeps little of the blue
 
  else if (uFlip > 0.5) c = airglow(vec3(d.x, 0.0, d.z)) * 0.5;
  else c = d.z * uCam.y / -d.y < uCam.z - ${SHORE.toFixed(3)} ? water(d) : streets(d);
  o = vec4(enc(c), 1.0);
}`;

const SKY = HEAD + CLOUDS + SKY1 + SKY2;

// ---- points of light: lamps, cars, beacons, drones -----------------------------

const DOT_VS = HEAD + `
layout(location = 0) in vec4 a;       // position relative to the camera, size
layout(location = 1) in vec4 b;       // colour, how much of it is halo
uniform float uFlip;
uniform vec2 uRes;
out vec2 vP;
flat out vec4 vC;
void main() {
  int c = gl_VertexID;
  vP = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0);
  vec3 rel = a.xyz;
  if (uFlip > 0.5) rel.y = -(rel.y + uCam.y) - uCam.y;
  vec3 v = rel * uRot;
  float px = 2.0 * uFov.y * v.z / uRes.y;              // never smaller than a few pixels, but dimmer
  float s = max(a.w, 2.2 * px), dim = (a.w * a.w) / (s * s);
  float inland = max(rel.z - uCam.z, 0.0);
  vC = vec4(b.rgb * dim * exp(-inland * 0.035), b.a);
  if (b.a < 0.0) {                                      // a streak of traffic: along the shore, or up an avenue
    vec3 l = b.a > -1.0 ? vec3(-b.a, 0.0, 0.0) : vec3(0.0, 0.0, -b.a - 1.0);
    v += (l * (b.a > -1.0 ? vP.x : vP.y)) * uRot;
    vC.a = 0.35;
  }
  v.xy += vP * s;
  v.z -= 0.12;
  if (uFlip > 0.5) vC.rgb *= smoothstep(1.0, 0.86, abs(v.y) / (uFov.y * max(v.z, 0.01)));   // on the mirror's edge a light would smear down the whole bay
  gl_Position = vec4(v.xy / uFov, ${PROJ}, v.z);
}`;
const DOT_FS = `#version 300 es
precision highp float;
in vec2 vP;
flat in vec4 vC;
out vec4 o;
void main() {
  float r2 = dot(vP, vP), w = max(0.0, 1.0 - r2);
  o = vec4(vC.rgb * (exp(-r2 * 26.0) * 1.6 + vC.a * 0.16 * exp(-r2 * 4.0)) * w * w, 0.0);
}`;

// ---- searchlights ------------------------------------------------------------

const BEAM_VS = HEAD + `
uniform vec4 uBase[${BEAMS}];     // the lamp, relative to the camera; brightness
uniform vec4 uDir[${BEAMS}];      // direction, colour mix
uniform float uFlip;
out vec2 vP;                      // across; height over the lamp
flat out vec4 vC;
out vec3 vRel;
flat out vec2 vK;                 // which one, 1 for the patch on the cloud
void main() {
  int i = gl_InstanceID % ${BEAMS};
  vec4 b = uBase[i], d = uDir[i];
  float s = gl_VertexID == 0 || gl_VertexID == 1 || gl_VertexID == 3 ? 0.0 : 1.0;
  float e = gl_VertexID == 0 || gl_VertexID == 2 || gl_VertexID == 5 ? -1.0 : 1.0;
  float far = (17.0 - b.y - uCam.y) / d.y;                 // where it reaches the cloud
  vec3 p;
  if (gl_InstanceID < ${BEAMS}) {
    vec3 sd = cross(d.xyz, b.xyz);
    sd /= max(length(sd), 1e-3);
    float l = s * far * 1.7, w = 0.030 + 0.050 * l;
    p = b.xyz + d.xyz * l + sd * e * w;
    vP = vec2(e * w, l);
    vK = vec2(float(i), 0.0);
  } else {
    p = b.xyz + d.xyz * far + vec3(e * 7.0, (s * 2.0 - 1.0) * 2.4, 0.0);
    vP = vec2(e, s * 2.0 - 1.0);
    vK = vec2(float(i), 1.0);
  }
  if (uFlip > 0.5) p.y = -(p.y + uCam.y) - uCam.y;
  vRel = p;
  vC = vec4(mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.93, 0.82), d.w), b.w);
  gl_Position = project(p);
}`;
const BEAM_FS = HEAD + CLOUDS + `
in vec3 vRel;
in vec2 vP;
flat in vec4 vC;
flat in vec2 vK;
out vec4 o;
void main() {
  if (vK.y > 0.5) {                      // the cloud it falls on
    vec3 d = normalize(vRel), cd = clouds(d, max(d.y, 0.0));
    vec2 q = vP + 0.9 * vec2(cd.x - 0.5, cd.y - 0.5);       // frayed like the cloud itself, never an ellipse
    float a = max(0.0, 1.0 - dot(vP, vP)) * exp(-dot(q, q) * 2.6);
    float cov = smoothstep(0.42, 0.66, cd.x + 0.35 * (cd.z - 0.5)), thick = clamp((cd.x - cd.y) * 5.0 + 0.45, 0.1, 1.2);
    o = vec4(vC.rgb * vC.w * a * (0.02 + cov * (0.35 + 0.65 * thick) * (0.4 + 2.4 * max(cd.x - 0.4, 0.0))) * 0.15, 0.0);
    return;
  }
  float l = max(vP.y, 0.0), w = 0.030 + 0.050 * l, x = vP.x / w;       // multisampling extrapolates past the ends
  float a = pow(max(0.0, 1.0 - x * x), 2.0) * (0.45 + 0.55 * exp(-x * x * 7.0));
  a *= 0.26 / (0.20 + w) * exp(-l * 0.105) * fallstep(24.0, 5.0, l);       // the same light over an ever wider disc
  // haze drifts through it in banks and shreds
  float h1 = textureLod(uNoise, vec2(l * 0.045 + vK.x * 0.21, x * 0.03 + uTime * 0.006), 0.0).r;
  float h2 = textureLod(uNoise, vec2(l * 0.17 - uTime * 0.012, x * 0.09 + vK.x * 0.37), 0.0).g;
  a *= 0.42 + 1.1 * smoothstep(0.30, 0.74, h1 * 0.62 + h2 * 0.38);
  o = vec4(vC.rgb * vC.w * a * 0.62, 0.0);
}`;

// ---- the trail of the aircraft that flies the tune ------------------------------

const TRAIL_VS = HEAD + `
layout(location = 0) in vec4 a;       // position relative to the camera, across -1..1
layout(location = 1) in vec4 b;       // light, age 0..1
uniform float uFlip;
out vec4 vC;
out vec3 vP;                          // across, age, place in the air
void main() {
  vec3 p = a.xyz;
  vP = vec3(a.w, b.a, a.x + uTime * ${(SPAN / TUNE).toFixed(3)});
  vC = b;
  if (uFlip > 0.5) p.y = -(p.y + uCam.y) - uCam.y;
  gl_Position = project(p);
}`;
const TRAIL_FS = HEAD + `
in vec4 vC;
in vec3 vP;
out vec4 o;
void main() {
  float x = clamp(vP.x, -1.0, 1.0), age = clamp(vP.y, 0.0, 1.0);
  // two streams from the wings that roll up, spread and are pulled apart by the wind
  float n = textureLod(uNoise, vec2(vP.z * 0.019, x * 0.10 * (0.3 + age) + 0.3), 0.0).r * 0.5 + textureLod(uNoise, vec2(vP.z * 0.071, x * 0.16 * (0.3 + age) + 0.7), 0.0).g * 0.5;
  float e = max(0.0, 1.0 - x * x), wob = (n - 0.5) * 1.3 * age, side = 0.34 * smoothstep(0.03, 0.4, age);
  float w = mix(26.0, 11.0, smoothstep(0.0, 0.5, age)), p = x + wob - side, q = x + wob + side;
  float core = 0.62 * (exp(-p * p * w) + exp(-q * q * w));
  float a = (core + 0.15 * e) * e * mix(1.0, 0.12 + 1.15 * smoothstep(0.34, 0.68, n), smoothstep(0.02, 0.40, age));
  o = vec4(enc(vC.rgb * a), 0.0);
}`;

const FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform float uExp;
uniform float uQ;
vec3 dec(vec3 c) { return c / max(0.02, 1.0 - max(c.r, max(c.g, c.b))); }
void main() {
  vec3 c = dec(texture(uTex, vUv).rgb) * uExp;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float y = dot(c, vec3(0.3, 0.6, 0.1));
  c = mix(vec3(y), c, 1.08);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.30);
  // the night is all slow gradients: dither away the 8-bit steps
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(clamp(c + n / 255.0, 0.0, 1.0), 1.0);
}`;

const BAKE_NOISE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uint H(uvec3 q) { uint n = q.x * 1597334677U ^ q.y * 3812015801U ^ q.z * 2798796415U; n = (n ^ (n >> 15U)) * 2246822519U; return n ^ (n >> 13U); }
vec2 gr(vec2 i, float s) { float a = float(H(uvec3(uint(i.x), uint(i.y), uint(s))) >> 8U) / 16777215.0 * 6.28318; return vec2(cos(a), sin(a)); }
float pn(vec2 p, float per, float s) {
  vec2 i = floor(p), f = p - i, w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 j = mod(i + 1.0, per); i = mod(i, per);
  return mix(mix(dot(gr(i, s), f), dot(gr(vec2(j.x, i.y), s), f - vec2(1, 0)), w.x),
             mix(dot(gr(vec2(i.x, j.y), s), f - vec2(0, 1)), dot(gr(j, s), f - 1.0), w.x), w.y);
}
float fbm(vec2 p, float per, float s, float g) {
  float v = 0.0, a = 1.0;
  for (int i = 0; i < 7; i++) { v += a * pn(p * per, per, s + float(i)); per *= 2.0; a *= g; }
  return v;
}
float wav(vec2 p) {                              // peaked, like small waves
  float v = 0.0, a = 1.0, per = 6.0;
  for (int i = 0; i < 5; i++) { v += a * (1.0 - abs(pn(p * per, per, 60.0 + float(i))) * 2.0); per *= 2.0; a *= 0.5; }
  return v;
}
void main() {
  float a = fbm(vUv, 4.0, 1.0, 0.52), b = fbm(vUv, 5.0, 20.0, 0.55);
  float e = 1.0 / 512.0, w = wav(vUv);
  vec2 s = vec2(wav(vUv + vec2(e, 0)) - w, wav(vUv + vec2(0, e)) - w) * 9.0;
  o = vec4(a * 0.62 + 0.5, b * 0.62 + 0.5, clamp(s * 0.5 + 0.5, 0.0, 1.0));
}`;

// four quadrants of a grey picture become the four channels of a texture; until
// the picture is there (or if it never comes) plain windows stand in for it
const PACK = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform float uKind;      // 0 as it is, 1 stored as a root, 2 plain facade, 3 plain rooms
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  if (uKind < 1.5) {
    vec2 s = 0.5 / vec2(textureSize(uTex, 0)), u = clamp(vUv * 0.5, s, 0.5 - s);
    vec4 v = vec4(texture(uTex, u).r, texture(uTex, u + vec2(0.5, 0.0)).r, texture(uTex, u + vec2(0.0, 0.5)).r, texture(uTex, u + 0.5).r);
    o = uKind > 0.5 ? v * v : v;
    return;
  }
  vec2 g = vUv * (uKind < 2.5 ? 16.0 : 32.0), f = fract(g);
  float w = step(0.2, f.x) * step(f.x, 0.8) * step(0.2, f.y) * step(f.y, 0.75);
  if (uKind < 2.5) o = vec4(mix(0.45, 0.06, w), 0.5, 0.5, w);
  else { float r = h(floor(g)); o = w * 0.35 * vec4(step(r, 0.15), step(0.15, r) * step(r, 0.35), step(0.35, r) * step(r, 0.65), step(0.65, r)); }
}`;

// A photographer's nights: glow of the city on the horizon, haze, top of the sky,
// warm and cool light, and the two ends of the melody
const GRADES = [
  [[0.78, 0.30, 0.10], [0.028, 0.082, 0.215], [0.004, 0.017, 0.064], [1.0, 0.60, 0.29], [0.66, 0.84, 1.0], [1.0, 0.55, 0.16], [0.24, 0.62, 1.0]],
  [[0.68, 0.29, 0.15], [0.032, 0.056, 0.150], [0.005, 0.012, 0.048], [1.0, 0.57, 0.30], [0.70, 0.80, 1.0], [1.0, 0.50, 0.20], [0.40, 0.55, 1.0]],
  [[0.62, 0.34, 0.12], [0.018, 0.090, 0.165], [0.003, 0.019, 0.048], [1.0, 0.62, 0.30], [0.62, 0.90, 1.0], [1.0, 0.60, 0.18], [0.20, 0.78, 0.92]],
  [[0.88, 0.37, 0.10], [0.036, 0.064, 0.130], [0.005, 0.014, 0.040], [1.0, 0.62, 0.28], [0.74, 0.84, 1.0], [1.0, 0.50, 0.12], [0.36, 0.62, 1.0]],
];

// What stands in the city. up: how far it takes part in the music; rest: added to
// its resting height; a, b: facades of the tower and of its smaller parts, by the
// numbers in tools/textures.py
const TYPES = {
  deco: { up: 1.05, rest: 1.0, a: [2, 2, 6], b: [2], row: [0.8, 1.2] },
  slab: { up: 1.05, rest: 0.6, a: [0, 5, 0], b: [0], row: [0.9, 1] },
  taper: { up: 1.15, rest: 1.2, a: [0, 5], b: [0], row: [0.7, 1.2] },
  resi: { up: 0.80, rest: 0.4, a: [4], b: [3, 7], row: [1.4, 1] },
  brick: { up: 0.38, rest: 0.1, a: [3], b: [3], row: [1.7, 0.7] },
  loft: { up: 0.30, rest: 0.0, a: [3, 6], b: [3], row: [1.3, 0.5] },
  cylinder: { up: 1.0, rest: 0.7, a: [0, 1, 4], b: [0], row: [0.8, 0.8] },
  twin: { up: 1.0, rest: 0.6, a: [5, 1, 2], b: [0], row: [0.8, 1] },
  hotel: { up: 0.75, rest: 0.4, a: [6, 7], b: [6], row: [1.2, 0.8] },
  octa: { up: 1.0, rest: 0.8, a: [2, 5, 7], b: [2], row: [0.9, 1] },
  braced: { up: 1.12, rest: 1.2, a: [0, 1], b: [0], row: [0.6, 1] },
  copper: { up: 0.90, rest: 0.6, a: [2, 6], b: [2], row: [0.9, 1] },
  modern: { up: 0.90, rest: 0.4, a: [1, 7, 1], b: [1], row: [1.1, 1] },
  prewar: { up: 0.55, rest: 0.3, a: [3, 6, 2], b: [3], row: [1.4, 0.6] },
  stacked: { up: 1.0, rest: 0.5, a: [0, 7], b: [0], row: [0.8, 0.7] },
  sail: { up: 1.0, rest: 0.4, a: [0, 5], b: [0], row: [0.9, 0.8] },
  needle: { up: 1.2, rest: 1.6, a: [7, 0, 4], b: [0], row: [0.5, 0.9] },
  precast: { up: 0.95, rest: 0.6, a: [7, 1], b: [7], row: [0.9, 1] },
  wedge: { up: 1.02, rest: 0.6, a: [5, 0], b: [0], row: [0.8, 0.9] },
};
const NAMES = Object.keys(TYPES);
const LOW = ['brick', 'loft', 'prewar', 'hotel'];          // houses, not towers
const ROUND = ['cylinder', 'octa', 'deco', 'needle'];
const OFF = { braced: -0.3, cylinder: 0.1, hotel: 0.33, wedge: 0.93 };       // masts that stand beside the middle
const FLAT = ['slab', 'modern', 'stacked', 'precast', 'resi'];

function random(s) { return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** Where everything stands. `size` gives half the width and depth of each type.
 *  Worked out in the units of the models, turned into world units at the end. */
function layCity(size) {
  const rnd = random(90210), R = (a, b) => a + rnd() * (b - a), pick = (l) => l[Math.floor(rnd() * l.length)];
  const houses = [], PC = P / K, block = BLOCK / K;
  for (let r = 0; r < ROWS; r++) {
    for (let b = 0; b < BLOCKS; b++) {
      const from = b * block + 0.85, to = (b + 1) * block - 0.85, row = [];
      let x = from;
      for (let tries = 0; tries < 14;) {
        // downtowns: the height of the city comes and goes along the shore
        const u = (x / PC) * Math.PI * 2;
        const env = 0.55 + 0.30 * Math.sin(u * 3 + 0.6) + 0.22 * Math.sin(u * 7 + 2.0) + 0.14 * Math.sin(u * 13 + r * 0.7);
        const low = rnd() < (r === 0 ? 0.40 : r === 1 ? 0.34 : 0.30) - 0.15 * (env - 0.55);
        const last = row.slice(-4).map((h) => h.name);
        const w = NAMES.map((n) => (LOW.includes(n) === low ? 1 : low && n === 'modern' ? 0.3 : 0.02) * TYPES[n].row[r < 2 ? 0 : 1] * (last.includes(n) ? 0.03 : 1));
        let k = rnd() * w.reduce((a, v) => a + v), i = 0;
        while ((k -= w[i]) > 0 && i < w.length - 1) i++;
        const name = NAMES[i], round = ROUND.includes(name), t = TYPES[name];
        const sx = low ? R(0.55, 1.05) : R(0.70, 1.18), sz = round ? sx : R(0.80, 1.08);
        const turn = Math.floor(rnd() * 4), hw = size[name][0] * sx, hd = size[name][1] * sz, odd = turn % 2 && hw <= 1.15;
        const half = odd ? hd : hw, deep = odd ? hw : hd;
        const gap = row.length ? (rnd() < 0.72 ? R(0.03, 0.14) : R(0.3, 1.0)) : 0;
        if (x + gap + half * 2 > to) { tries++; continue; }
        const depth = r === 0 ? 0.62 : r === 1 ? 0.76 : r < 9 ? 1 : 0.85;
        const rest = low ? R(0.75, 1.9) : Math.max(R(2.0, 2.8), (2.2 + 3.7 * env * R(0.55, 1.35) + (rnd() > 0.88 ? R(0.8, 2.4) : 0)) * depth);
        const mob = low ? 0.26 + 0.12 * rest : 0.80 + 0.25 * t.up;
        row.push({ name, half, deep, turn: odd ? turn : turn & 2, r, seed: rnd(), rest, mob, sx, sz, a: pick(t.a), b: pick(t.b), H: rest, x: x + gap + half });
        x += gap + half * 2;
      }
      // what is left over goes between two of them, or becomes a forecourt
      const left = to - x, cut1 = Math.floor(rnd() * (row.length + 1)), cut2 = Math.floor(rnd() * (row.length + 1));
      row.forEach((h, i) => {
        h.x += (i >= cut1 ? left * 0.5 : 0) + (i >= cut2 ? left * 0.5 : 0);
        h.z = r * 3.2 - 0.12 + h.deep + (r ? rnd() * Math.max(0, 1.2 - h.deep) : 0.02 + 0.45 * rnd() ** 2);
      });
      houses.push(...row);
    }
  }
  // domes and pyramids are landmarks: near another of its kind such a tower gets a plainer roof
  const pointed = ['copper', 'octa', 'deco', 'cylinder'], plainer = ['twin', 'slab', 'braced', 'precast', 'sail', 'stacked', 'taper', 'modern'], kept = [];
  let turnOf = 0;
  for (const h of houses) {
    if (!pointed.includes(h.name)) continue;
    const close = kept.filter((o) => Math.abs(((o.x - h.x + PC * 1.5) % PC) - PC / 2) < 9 && h.r - o.r < 5);
    if (close.length < 2 && !close.some((o) => o.name === h.name)) { kept.push(h); continue; }
    for (let i = 0; i < plainer.length; i++) {
      const name = plainer[(turnOf + i) % plainer.length], sx = h.half / size[name][0], sz = h.deep / size[name][1], t = TYPES[name];
      if (sx < 0.62 || sx > 1.25 || sz < 0.62 || sz > 1.3) continue;
      Object.assign(h, { name, sx, sz, turn: h.turn & 2, a: t.a[Math.floor(h.seed * t.a.length)], b: t.b[0], mob: 0.80 + 0.25 * t.up });
      turnOf += i + 1;
      break;
    }
  }

  // who stands next to whom, for the shade between the walls
  const reach = (h, dir) => {
    let best = null, near = 9;
    for (const o of houses) {
      if (o === h) continue;
      const dx = ((o.x - h.x + PC * 1.5) % PC) - PC / 2;
      let d;
      if (dir < 2) {
        if (o.r !== h.r || Math.sign(dx) !== (dir ? 1 : -1)) continue;
        d = Math.abs(dx) - o.half - h.half;
        if (d > 1.3) continue;
      } else {
        if (o.r !== h.r + (dir === 2 ? -1 : 1)) continue;
        d = Math.abs(dx);
        if (d > o.half + h.half * 0.5) continue;
      }
      if (d < near) { near = d; best = o; }
    }
    return best;
  };
  for (const h of houses) h.by = [0, 1, 2, 3].map((d) => reach(h, d));

  // the waterfront
  const props = [];
  const put = (name, x, z, seed = rnd(), turn = 0, more = {}) => props.push({ name, x, z, seed, turn, ...more });
  for (let x = 3; x < PC; x += 6) put('quay', x, -2.6, 0.31);
  for (let x = 0; x < PC; x += 1) put('lamp', x, -2.15);
  for (let x = 0.75; x < PC; x += 1.5) put('mastarm', x, -1.21);
  // marinas here and there, two or three jetties each, not all berths taken
  for (const [at, n] of [[4, 2], [23, 1], [41, 3], [66, 1], [84, 2], [101, 1], [120, 3], [147, 2], [170, 1], [181, 2]]) {
    for (let j = 0; j < n; j++) {
      const x = at + j * 2.7 + R(-0.15, 0.15), busy = R(0.45, 0.9);
      put('pier', x, -2.6);
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
        if (rnd() > busy) continue;
        const sail = rnd() < 0.6;
        put(sail ? 'sailboat' : 'yacht', x + s * (sail ? 0.56 : 0.70) + R(-0.04, 0.04), -3.54 - i * 0.68 + R(-0.05, 0.05), rnd(), s > 0 ? 0 : 2, { afloat: 1 });
      }
    }
  }
  for (const [x, n] of [[14, 3], [55, 4], [76, 2], [112, 3], [138, 4]]) for (let i = 0; i < n; i++) put('sailboat', x + R(-2.5, 2.5), R(-5.4, -3.8), rnd(), pick([0, 2]), { afloat: 1 });   // at anchor
  put('ferry', 28, -7.6, 0.31, 0, { afloat: 1, v: 0.40 });
  put('ferry', 126, -9.4, 0.72, 2, { afloat: 1, v: -0.35 });
  put('yacht', 77, -6.9, 0.4, 0, { afloat: 1, v: 0.20 });
  put('sailboat', 168, -8.3, 0.4, 2, { afloat: 1, v: -0.10 });

  // cars on the boulevard, two lanes each way, in the knots that traffic lights make
  const cars = [];
  for (const [z, v] of [[-1.64, 0.95], [-1.40, 1.15], [-1.02, -1.15], [-0.78, -0.95]]) {
    const ph = rnd() * 9;
    for (let x = 0; x < PC; x += 0.42) if (rnd() < 0.42 + 0.60 * Math.sin((x / PC) * 2 * Math.PI * 17 + ph)) cars.push({ x: (x + rnd() * 0.12) * K, z: z * K, v, seed: rnd() });
  }

  // trees: groups on the promenade with lawns between, one row along the houses,
  // some up the avenues
  const trees = [];
  const tree = (x, z, h) => trees.push((((x % PC) + PC) % PC) * K, z * K, h * R(0.62, 1.35) * K, Math.floor(rnd() * 4));
  for (let r = ROWS - 1; r >= 0; r--) for (let b = 0; b < BLOCKS; b++) for (const s of [-0.66, 0.66]) for (let i = 0; i < (r < 7 ? 4 : 2); i++) if (rnd() > 0.25) tree(b * block + s, r * 3.2 + 0.1 + i * 0.62, 0.42);
  for (let x = 0; x < PC; x += 0.62) if (Math.abs(((x + block / 2) % block) - block / 2) > 0.9 && rnd() < 0.62) tree(x + rnd() * 0.3, -0.42, 0.46);
  for (let x = 0.3; x < PC; x += 0.42) if (rnd() < 0.62 + 0.40 * Math.sin((x / PC) * 2 * Math.PI * 23) + 0.2 * Math.sin((x / PC) * 2 * Math.PI * 61)) tree(x + rnd() * 0.25, -1.93 + R(-0.10, 0.10), 0.58);

  // searchlights stand on flat roofs, on the side of the bay
  const lamps = [];
  for (let i = 0; i < BEAMS; i++) {
    const x = (i + 0.5) * PC / BEAMS, rows = [2 + (i % 3) * 2, 3 + (i % 3) * 2];
    const cost = (h) => Math.abs(((h.x - x + PC * 1.5) % PC) - PC / 2) - 1.2 * h.rest
      + 1.5 * Math.max(0, ...houses.filter((o) => o.r < h.r && Math.abs(((o.x - h.x + PC * 1.5) % PC) - PC / 2) < o.half + 0.6).map((o) => o.rest - h.rest + 0.6));   // not behind a taller one
    lamps.push(houses.filter((h) => FLAT.includes(h.name) && rows.includes(h.r)).sort((a, b) => cost(a) - cost(b))[0] || houses[0]);
  }
  for (const h of houses) { h.x *= K; h.z *= K; h.half *= K; h.deep *= K; }
  for (const p of props) { p.x *= K; p.z *= K; }
  return { houses, props, cars, lamps, trees: new Float32Array(trees) };
}

/** If the models cannot be loaded: every type as a plain box. */
function plainModels() {
  const buf = new ArrayBuffer(24 * 16), v = new DataView(buf);
  const F = [[[-1, -1], [1, -1], [0, -1]], [[1, -1], [1, 1], [1, 0]], [[1, 1], [-1, 1], [0, 1]], [[-1, 1], [-1, -1], [-1, 0]]];
  let at = 0;
  const put = (x, y, z, u, w, n, m) => {
    [x, y, z].forEach((c, i) => v.setInt16(at + i * 2, c * 1024, true));
    v.setInt16(at + 6, u * 256, true); v.setInt16(at + 8, w * 256, true);
    n.forEach((c, i) => v.setInt8(at + 10 + i, c * 127));
    v.setUint8(at + 13, 255); v.setUint8(at + 14, m); v.setUint8(at + 15, 255);
    at += 16;
  };
  for (const [a, b, n] of F) for (const [p, y, u] of [[a, -15, 0], [b, -15, 10], [b, 0, 10], [a, 0, 0]]) put(p[0], y, p[1], u, -y * 5, [n[0], 0, n[1]], 0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(x, 0, z, x, z, [0, 1, 0], 4);
  const lod = [[0, 20, 1, 0]];
  return { head: NAMES.map((name) => ({ name, hw: 1, hd: 1, top: 0, lods: [lod, lod, lod] })), verts: new Uint8Array(buf, 0, 20 * 16) };
}

/** Unfold the storeys that are stored once, and note where each model starts. */
function unfold({ head, verts }) {
  let n = 0;
  for (const m of head) for (const l of m.lods) for (const c of l) n += c[1] * c[2];
  const out = new Uint8Array(n * 16), dv = new DataView(out.buffer), models = {};
  let at = 0;
  for (const m of head) {
    models[m.name] = { ...m, lods: m.lods.map((l) => {
      const first = at;
      for (const [from, count, times, dy] of l) {
        const src = verts.subarray(from * 16, (from + count) * 16);
        for (let k = 0; k < times; k++) {
          out.set(src, at * 16);
          if (k) for (let i = 0; i < count; i++) {
            const p = (at + i) * 16;
            dv.setInt16(p + 2, dv.getInt16(p + 2, true) - Math.round(k * dy * 1024), true);
          }
          at += count;
        }
      }
      return { first: first / 4 * 6, count: (at - first) / 4 * 6 };
    }) };
  }
  const index = new Uint32Array(n / 4 * 6);
  for (let i = 0, j = 0; i < n; i += 4) for (const k of [0, 1, 2, 0, 2, 3]) index[j++] = i + k;
  return { models, data: out, index };
}

export class SpectrumCity {
  constructor() {
    this.name = 'Spectrum City';
    this.fx = { bloom: 0.55, threshold: 0.5, knee: 0.25, vignette: 0.2, grain: 0, sharpen: 0.1 };
    this.x = Math.random() * P;
    this.drift = 0;
    this.time = Math.random() * 300;
    this.travel = 0;                  // how far the cars have come
    this.act = this.high = this.hat = 0;
    this.hill = { x: 0.3, a: 0 };
    this.lv = new Float32Array(BANDS);
    this.rows = new Float32Array(BANDS * (ROWS + 2) * 2);   // two more for the melody
    this.tune = Array.from({ length: BANDS + 1 }, () => [0.4, 0, 0]);   // pitch, tone, note; newest first
    this.pen = [0.4, 0, 0];
    this.tuneTick = 0;
    this.hist = Array.from({ length: ROWS + 2 }, () => new Float32Array(BANDS));
    this.head = 0;
    this.tick = 0;
    this.waves = Array.from({ length: WAVES }, () => ({ r: 999, s: 0, v: 20, t: 0 }));
    this.wbuf = new Float32Array(WAVES * 3);
    this.next = 0;
    this.idle = 0;
    this.sinceKick = 0;
    this.side = this.swing = 1;       // which way the searchlights lean
    this.flare = this.upright = 0;
    this.drop = { r: 0, s: 0 };
    this.base = new Float32Array(BEAMS * 4);
    this.dir = new Float32Array(BEAMS * 4);
    this.sweep = 0;
    this.files = new Map();           // what has been downloaded
    this.awake = false;               // between warm() and release()
    this.shade = 1;                   // dips when the models come late
    this.waited = 0;
  }

  warm() {
    this.k ||= new GLKit();
    if (!this.k.ok) return;
    this.awake = true;
    if (!this.sky) {
      this.sky = this.k.program(SKY, SKY_VS);
      this.city = this.k.program(CITY_FS, CITY_VS);
      this.tree = this.k.program(TREE_FS, TREE_VS);
      this.dot = this.k.program(DOT_FS, DOT_VS);
      this.beam = this.k.program(BEAM_FS, BEAM_VS);
      this.final = this.k.program(FINAL);
      this.trail = this.k.program(TRAIL_FS, TRAIL_VS);
      this.pack = this.k.program(PACK);
      this.bakeNoise = this.k.program(BAKE_NOISE);
      this._fetch();
    }
    this._pump();
  }

  // ---- loading ---------------------------------------------------------------

  _fetch() {
    const load = async (name, use) => {
      try {
        const r = await fetch(`${URL}${name}?v=16`);
        if (!r.ok) throw new Error(r.status);
        this.files.set(name, await use(r));
      } catch (e) {
        console.warn('Spectrum City goes without', name, e);
        this.files.set(name, null);
      }
      this._pump();
    };
    load('meshes.bin', async (r) => {
      const b = await r.arrayBuffer(), [n] = new Uint32Array(b, 0, 1);
      return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 16, n))), verts: new Uint8Array(b, 16 + n) };
    });
    this.pictures = ['trees', ...LITS.map((i) => `lit_${i}`), ...Array.from({ length: MATS }, (_, i) => `mat_${i}`)];
    for (const n of this.pictures) load(`${n}.webp`, (r) => r.blob());
  }

  /** Bring what has arrived onto the GPU, one picture at a time. */
  async _pump() {
    if (this.busy || this.broken || !this.awake || !this.k?.ok || !this.sky) return;
    this.busy = true;
    try {
      while (!this.k.ready(this.pack, this.bakeNoise)) await new Promise((r) => setTimeout(r, 20));
      const tx = this.awake && this._textures();         // released meanwhile: nothing to do
      let n;
      while (tx && (n = this.pictures.find((p) => !tx.done.has(p) && this.files.get(`${p}.webp`)))) {
        let bmp;
        try {
          bmp = await createImageBitmap(this.files.get(`${n}.webp`), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        } catch (e) {                                     // not a picture: do without this one
          console.warn('Spectrum City goes without', n, e);
          this.files.set(`${n}.webp`, null);
          continue;
        }
        if (this.tx !== tx) { bmp.close(); break; }
        this._picture(n, bmp);
        bmp.close();
        tx.done.add(n);
      }
    } catch (e) {
      console.warn('Spectrum City:', e);
      this.broken = true;
    }
    this.busy = false;
  }

  _textures() {
    if (this.tx) return this.tx;
    const gl = this.k.gl;
    const small = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    const af = gl.getExtension('EXT_texture_filter_anisotropic');
    const most = af ? gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
    const mk = (kind, size, layers, wrap = gl.REPEAT) => {
      const tex = gl.createTexture(), levels = Math.log2(size) + 1;
      gl.bindTexture(kind, tex);
      if (layers) gl.texStorage3D(kind, levels, gl.RGBA8, size, size, layers);
      else gl.texStorage2D(kind, levels, gl.RGBA8, size, size);
      gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrap);
      if (af) gl.texParameterf(kind, af.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(most, small ? 2 : 8));
      return { tex, size, layers, kind };
    };
    const A = gl.TEXTURE_2D_ARRAY, D = gl.TEXTURE_2D;
    this.tx = {
      mat: mk(A, small ? 256 : 512, MATS), lit: mk(A, small ? 512 : 1024, LITS.length),
      noise: mk(D, 512, 0), trees: mk(D, 512, 0, gl.CLAMP_TO_EDGE),
      fbo: gl.createFramebuffer(), done: new Set(),
    };
    // stand-ins until the pictures come
    for (let i = 0; i < MATS; i++) this._paint(this.tx.mat, i, null, 2);
    for (let i = 0; i < LITS.length; i++) this._paint(this.tx.lit, i, null, 3);
    this._paint(this.tx.noise, 0, null, 4);
    for (const t of [this.tx.mat, this.tx.lit, this.tx.noise]) { gl.bindTexture(t.kind, t.tex); gl.generateMipmap(t.kind); }
    return this.tx;
  }

  _paint(to, layer, tex, kind) {
    const { k, tx } = this, gl = k.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tx.fbo);
    if (to.layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, to.tex, 0, layer);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.tex, 0);
    if (kind === 4) k.pass(this.bakeNoise, {}, { fbo: tx.fbo, W: to.size, H: to.size });
    else k.pass(this.pack, { uTex: tex || { tex: k.h.audioTex }, uKind: kind }, { fbo: tx.fbo, W: to.size, H: to.size });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _picture(name, bmp) {
    const { k, tx } = this, gl = k.gl;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const [set, i] = name.split('_');
    const to = tx[set];
    this._paint(to, set === 'lit' ? LITS.indexOf(+i) : +i || 0, { tex }, set === 'lit' ? 1 : 0);
    gl.bindTexture(to.kind, to.tex);
    gl.generateMipmap(to.kind);
    gl.deleteTexture(tex);
  }

  /** Everything here, or known not to come? */
  _here() {
    if (this.broken) return true;
    if (!this.tx) return false;
    return this.files.has('meshes.bin') && this.pictures.every((p) => this.tx.done.has(p) || this.files.get(`${p}.webp`) === null);
  }

  release() {
    this.q = undefined;
    this.awake = false;
    this.waited = 0;
    this.shade = 1;
    const { k } = this, gl = k?.gl;
    if (this.tg) this._dropTargets();
    if (this.geo) this._dropGeometry();
    if (this.tx) {                    // the files stay; they are small
      for (const t of ['mat', 'lit', 'noise', 'trees']) gl.deleteTexture(this.tx[t].tex);
      gl.deleteFramebuffer(this.tx.fbo);
      this.tx = null;
    }
  }

  _dropGeometry() {
    const { gl } = this.k, g = this.geo;
    for (const v of [g.vao, g.treeVao, g.dotVao, g.trailVao]) gl.deleteVertexArray(v);
    for (const b of [g.vbo, g.ibo, g.inst, g.treeBuf, g.dotBuf, g.trailBuf]) gl.deleteBuffer(b);
    this.geo = null;
  }

  _dropTargets() {
    const { k } = this, gl = k.gl;
    k.free(this.tg.mirror);
    k.free(this.tg.flat);
    gl.deleteFramebuffer(this.tg.fbo);
    gl.deleteRenderbuffer(this.tg.col);
    gl.deleteRenderbuffer(this.tg.dep);
    this.tg = null;
  }

  _targets(W, H) {
    if (this.tg && this.tg.W === W && this.tg.H === H) return this.tg;
    const { k } = this, gl = k.gl;
    if (this.tg) this._dropTargets();
    const flat = k.target(W, H);
    const mirror = k.target(Math.max(2, W >> 1), Math.max(2, H >> 1), { depth: true });
    gl.bindTexture(gl.TEXTURE_2D, mirror.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // the multisampled scene
    const F = flat.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8;
    const n = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, F, gl.SAMPLES)?.[0] || 0);
    const mk = (fmt) => {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H);
      return rb;
    };
    const col = mk(F), dep = mk(gl.DEPTH_COMPONENT24);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.tg = { W, H, flat, mirror, fbo, col, dep, n };
    return this.tg;
  }

  _geometry() {
    if (this.geo) return this.geo;
    const gl = this.k.gl;
    if (!this.town) {
      const file = this.files.get('meshes.bin');
      let made;
      try { made = unfold(file || plainModels()); } catch (e) { made = unfold(plainModels()); }
      const size = {};
      for (const n of NAMES) size[n] = made.models[n] ? [made.models[n].hw, made.models[n].hd] : [1, 1];
      this.town = { ...made, ...layCity(size), plain: !file };
    }
    const T = this.town;
    const buffer = (kind, data, use = gl.STATIC_DRAW) => {
      const b = gl.createBuffer();
      gl.bindBuffer(kind, b);
      gl.bufferData(kind, data, use);
      return b;
    };
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = buffer(gl.ARRAY_BUFFER, T.data);
    [[3, gl.SHORT, false, 0], [2, gl.SHORT, false, 6], [3, gl.BYTE, true, 10], [3, gl.UNSIGNED_BYTE, false, 13]].forEach(([n, t, norm, at], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, t, norm, 16, at);
    });
    const ibo = buffer(gl.ELEMENT_ARRAY_BUFFER, T.index);
    const most = T.houses.length + T.props.length + T.cars.length;
    this.ibuf = new Float32Array(most * 20);
    const inst = buffer(gl.ARRAY_BUFFER, this.ibuf.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(4 + i); gl.vertexAttribDivisor(4 + i, 1); }
    const treeVao = gl.createVertexArray();
    gl.bindVertexArray(treeVao);
    const treeBuf = buffer(gl.ARRAY_BUFFER, T.trees);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(0, 1);
    const dotVao = gl.createVertexArray();
    gl.bindVertexArray(dotVao);
    this.dbuf = new Float32Array(6144 * 8);
    const dotBuf = buffer(gl.ARRAY_BUFFER, this.dbuf.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    const trailVao = gl.createVertexArray();
    gl.bindVertexArray(trailVao);
    this.tbuf = new Float32Array(TRAIL * 16);
    const trailBuf = buffer(gl.ARRAY_BUFFER, this.tbuf.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.geo = { vao, vbo, ibo, inst, treeVao, treeBuf, dotVao, dotBuf, trailVao, trailBuf };
    return this.geo;
  }

  _advance(audio, dt) {
    const ease = (p, v, up, dn) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    const H = audio.hear;
    this.act = ease(this.act, audio.musicActive ? 1 : 0, 2, 0.7);
    const on = audio.musicActive ? 1 : 0;      // held voices rest in a silent room
    this.high = ease(this.high, H.high * on, 14, 6);
    this.time += dt;
    this.x = (this.x + 0.8 * dt) % P;
    this.drift = (this.drift + 0.8 * dt) % 4096;
    this.sweep = (this.sweep + 0.2 * dt) % (Math.PI * 2000);

    // kick: a front leaves the quay. It starts under the second row, so that
    // the nearest buildings jump on the very frame it is heard
    this.idle += dt;
    this.sinceKick = H.kick || !audio.musicActive ? 0 : this.sinceKick + dt;
    // a snare or a hat alone is sometimes taken for a kick: without any low end
    // around it, a hit moves the city less
    const heavy = Math.max(0, Math.min(1, (H.low - 0.35) / 0.25));
    let s = H.kick ? (0.35 + 0.65 * H.kick) * (0.3 + 0.7 * heavy) : 0, v = 45;
    if (H.drop) s = 1.3;
    else if (!s && this.sinceKick > 5 && audio.beat) s = 0.25;   // music without a drum: a hint of the tempo
    else if (!s && !audio.musicActive && this.idle > 5) { s = 0.12; v = 12; }
    if (s) {
      this.waves[this.next] = { r: 1.9, s, v, t: 0 };
      this.next = (this.next + 1) % WAVES;
      this.idle = 0;
    }
    this.waves.forEach((w, i) => {
      if (w.t) w.r = Math.min(999, w.r + w.v * dt);
      w.t += dt;
      const f = w.s * Math.max(0, 1 - w.r / 60) ** 1.2;
      this.wbuf.set([w.r, f, f * Math.min(1, w.t / 0.04)], i * 3);
    });

    // bass line: most of them live below 150 Hz, which is 0.7 up the scale
    const low = Math.min(1, H.bassPitch / 0.65);
    this.hill.x = ease(this.hill.x, low, 9, 9);
    // noise reaches down there too, but has no lasting weight; a drum hit may
    // not raise the district as fast as a note does
    const weight = H.bass * on * heavy;
    this.hill.a = ease(this.hill.a, weight, H.kickEnv > 0.4 ? 4 : 12, 4);

    // snare: the searchlights change sides
    if (H.snare) this.side = -this.side;
    this.swing += (this.side - this.swing) * (1 - Math.exp(-28 * dt));
    this.flare = H.snareEnv;
    if (H.drop) { this.drop = { r: 0, s: 1 }; this.upright = 1.5; }
    this.upright = Math.max(0, this.upright - dt);
    this.stand = ease(this.stand || 0, this.upright > 0 ? 1 : 0, 7, 2);
    this.drop.r += 30 * dt;
    this.drop.s *= Math.exp(-(this.drop.r > 36 ? 1.6 : 0) * dt);

    if (H.hat) this.hat = (this.hat + 1) % 64;
    this.glint = H.hatEnv;

    // melody: a pen that writes at the right edge of a scroll
    const tone = Math.max(0, Math.min(1, (H.tone - 0.2) / 0.3)) * on;
    this.pen[0] = this.pen[1] < 0.05 ? H.pitch : ease(this.pen[0], H.pitch, 16, 16);
    this.pen[1] = ease(this.pen[1], tone, 12, 7);
    this.pen[2] = Math.max(H.note * tone, this.pen[2] * Math.exp(-5 * dt));
    this.tuneTick += (dt * BANDS) / TUNE;
    while (this.tuneTick >= 1) {
      this.tuneTick -= 1;
      this.tune.unshift(this.pen.slice());
      this.tune.pop();
    }
  }

  _bars(audio, dt) {
    const bands = audio.hear.bands, n = bands.length, t = this.time;
    for (let i = 0; i < BANDS; i++) {
      const at = ((i + 0.5) / BANDS) * n - 0.5, a = Math.max(0, Math.floor(at)), f = Math.max(0, at - a);
      const heard = bands[a] + (bands[Math.min(n - 1, a + 1)] - bands[a]) * f;
      // the skyline breathes by itself; the spectrum is only its fine relief
      const calm = 0.30 + 0.16 * Math.sin(i * 0.31 + t * 0.23) + 0.12 * Math.sin(i * 0.83 - t * 0.17) + 0.07 * Math.sin(i * 2.1 + t * 0.11);
      const v = calm * 0.75 + 0.22 * heard * this.act;
      this.lv[i] += (v - this.lv[i]) * (1 - Math.exp(-(v > this.lv[i] ? 8 : 4) * dt));
    }
    // each row inland hears it a little later: samples of the past at a fixed
    // rate, interpolated so the frame rate does not matter
    const N = this.hist.length;
    this.tick += dt / 0.045;
    while (this.tick >= 1) {
      this.tick -= 1;
      this.head = (this.head + 1) % N;
      this.hist[this.head].set(this.lv);
    }
    for (let r = 0; r < ROWS; r++) {
      const a = r < 2 ? this.lv : this.hist[(this.head - r + 2 + N) % N], b = r < 2 ? this.lv : this.hist[(this.head - r + 1 + N) % N];
      for (let i = 0; i < BANDS; i++) this.rows[(r * BANDS + i) * 2] = b[i] + (a[i] - b[i]) * this.tick;
    }
    // the tune, newest at the right, sliding between samples
    for (let i = 0; i < BANDS; i++) {
      const j = BANDS - 1 - i, a = j ? this.tune[j - 1] : this.pen, b = this.tune[j], m = this.tuneTick;
      // a rest has no pitch: do not slide towards it
      const p = a[1] < 0.05 ? b[0] : b[1] < 0.05 ? a[0] : b[0] + (a[0] - b[0]) * m;
      const at = (ROWS * BANDS + i) * 2;
      this.rows[at] = p;
      this.rows[at + 1] = (b[1] + (a[1] - b[1]) * m) * (1 - 0.35 * j / BANDS);
      this.rows[at + BANDS * 2] = (b[2] + (a[2] - b[2]) * m) * Math.exp((-j / BANDS) * TUNE * 1.6);
    }
  }

  _camera() {
    const t = this.time;
    const yaw = 0.27 * Math.sin(t * 0.071) + 0.07 * Math.sin(t * 0.163 + 1);
    const y = 4.2 + 1.9 * Math.sin(t * 0.093 + 0.6);
    const D = 21 + 2.6 * Math.sin(t * 0.057 + 2);
    const pitch = 0.045 - (y - 4.2) * 0.024;
    const roll = 0.016 * Math.sin(t * 0.13);
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u0 = [f[1] * r0[2] - f[2] * r0[1], f[2] * r0[0] - f[0] * r0[2], f[0] * r0[1] - f[1] * r0[0]];
    const c = Math.cos(roll), s = Math.sin(roll);
    const R = r0.map((v, i) => v * c + u0[i] * s), U = u0.map((v, i) => v * c - r0[i] * s);
    return { y, D, cx: Math.tan(yaw) * D, rot: [...R, ...U, ...f] };
  }

  _beams(cam, dot) {
    this.town.lamps.forEach((h, i) => {
      const a = this.sweep * (0.8 + 0.13 * (i % 4)) + i * 2.4;
      const lean = (0.30 * Math.sin(a) + (i % 2 ? -0.42 : 0.42) * this.swing) * (1 - this.stand);
      const dx = Math.tan(lean), dz = 0.04 + 0.20 * Math.abs(Math.cos(a * 0.7)), n = Math.hypot(dx, 1, dz);
      const edge = Math.max(0, Math.min(1, (P / 2 - Math.abs(h.rx)) / 10)), l = edge * (0.13 + 1.35 * this.flare + 0.35 * this.stand);
      const y = h.H + LAND + 0.12, z = h.z - h.deep * 0.5;
      this.base.set([h.rx, y - cam.y, z + cam.D, l], i * 4);
      this.dir.set([dx / n, 1 / n, dz / n, (i % 3) / 2], i * 4);
      // its glare is only there when the lamp itself is well in view, not in a slot between towers
      let v = 1;
      for (const o of this.town.houses) {
        if (o.r >= h.r || v <= 0) continue;
        const f = (o.z + cam.D) / (z + cam.D), side = Math.abs(h.rx * f - o.rx) - o.half, over = cam.y + (y - cam.y) * f - o.H - LAND;
        v = Math.min(v, Math.max(0, Math.min(1, Math.max(side / 0.5, over / 0.4 - 0.5))));
      }
      dot(h.rx, y, z, 0.07, (2.4 * l + 0.3) * v, (2.6 * l + 0.3) * v, (2.8 * l + 0.3) * v);
      dot(h.rx, y, z, 0.42, 0.34 * l * v, 0.40 * l * v, 0.46 * l * v, 1.6);
    });
  }

  _grade() {
    const x = (this.time / 45) % GRADES.length;
    const i = Math.floor(x);
    let m = Math.max(0, (x - i - 0.55) / 0.45);
    m = m * m * (3 - 2 * m);
    const p = GRADES[i], q = GRADES[(i + 1) % GRADES.length];
    return p.map((c, j) => c.map((v, n) => v + (q[j][n] - v) * m));
  }

  /** How high every building stands, which of them can be seen, and all the
   *  small lights. */
  _stand(cam, fov, tuneA, tuneB) {
    const T = this.town, { rows, wbuf, ibuf, dbuf } = this;
    const wrap = (x) => ((((x - this.x + P / 2) % P) + P) % P) - P / 2;
    const bar = (q, row, ch) => {
      const x = Math.max(0, Math.min(1, q)) * (BANDS - 1), i = Math.floor(x), j = Math.min(i + 1, BANDS - 1);
      const a = rows[(row * BANDS + i) * 2 + ch];
      return a + (rows[(row * BANDS + j) * 2 + ch] - a) * (x - i);
    };
    const front = (z) => {
      let up = 0, light = 0;
      for (let i = 0; i < WAVES; i++) {
        if (wbuf[i * 3 + 1] <= 0) continue;
        const x = Math.abs(z) - wbuf[i * 3], g = x > 0 ? Math.exp(-1.4 * x * x) : Math.exp(x / 9);
        up += wbuf[i * 3 + 1] * g;
        light += wbuf[i * 3 + 2] * g;
      }
      return [Math.min(1.3, up), Math.min(1.3, light)];
    };
    const swell = (z) => {
      let s = 0;
      for (let i = 0; i < WAVES; i++) if (wbuf[i * 3 + 1] > 0) { const x = Math.abs(z) - wbuf[i * 3]; s += wbuf[i * 3 + 1] * Math.exp(-x * x * 0.3) * Math.sin(x * 2); }
      return s;
    };
    const R = cam.rot, seen = (x, y, z, r, tall) => {      // against the sides of the view
      const f = R[6] * x + R[7] * y + R[8] * z, s = R[0] * x + R[1] * y + R[2] * z;
      return f > -r && Math.abs(s) < f * fov[0] + r * 1.3 + tall * 0.02;
    };
    const smooth = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    const cx = cam.cx, hx = cx - 15 + 26 * this.hill.x, hw = 8 - 3.5 * this.hill.x;
    const fronts = Array.from({ length: ROWS }, (_, r) => front(r * ROWZ * 0.9));
    for (const h of T.houses) {
      const x = h.rx = wrap(h.x), q0 = (x - cx) / SPAN + 0.5, q = 1 - Math.abs(1 - Math.abs(q0));
      const lvl = bar(q, h.r, 0), hd = (x - hx) / hw, hill = this.hill.a * Math.exp(-hd * hd);
      const F = fronts[h.r], deep = h.r < 1 ? 5.4 : 11 * Math.exp(-h.r * 0.10);
      let H = Math.max(0.5, h.rest * (1 - 0.13 * this.act) + h.mob * (2.6 * (lvl - 0.25) + hill * deep + F[0] * 6.4));   // the city crouches a little while music plays
      const cap = h.r < 1 ? 7.0 : h.r < 2 ? 8.0 : 9.2;                              // below the tune
      if (H > cap) H = cap + 2.4 * (1 - Math.exp((cap - H) / 2.4));
      h.H = H;
      h.lvl = lvl;
      h.hill = hill;
      h.F = F[1];
    }
    // sort what is seen by model
    const lots = T.lots ||= new Map(), lodUp = Math.max(0, Math.round(this.q) - 1);
    for (const l of lots.values()) for (const g of l) g.recs.length = 0;
    const add = (name, lod, of, ...v) => {       // each thing keeps its record from frame to frame
      let l = lots.get(name);
      if (!l) lots.set(name, l = [0, 1, 2].map((lod) => ({ name, lod, at: 0, recs: [] })));
      const rec = of.rec ||= new Float32Array(20);
      for (let i = 0; i < 20; i++) rec[i] = v[i];
      l[lod].recs.push(rec);
    };
    let nd = 0;
    const dot = (x, y, z, size, r, g, b, halo = 1) => {
      if (nd >= 6144 || !seen(x, y - cam.y, z + cam.D, 0.5, 0)) return;
      let i = nd++ * 8;
      dbuf[i++] = x; dbuf[i++] = y - cam.y; dbuf[i++] = z + cam.D; dbuf[i++] = size;
      dbuf[i++] = r; dbuf[i++] = g; dbuf[i++] = b; dbuf[i] = halo;
    };
    // the aircraft keeps its place in the frame; the tune streams away behind it
    const headX = cx + Math.min(0.42 * SPAN, 0.70 * fov[0] * (cam.D - 1.5)), soft = (p) => 0.3 * p + 0.7 * smooth(0.14, 0.74, p);
    // it keeps between the highest roofs and the top of the frame, wherever the camera is
    const away = cam.D - 1.5, tilt = Math.atan2(cam.rot[7], Math.hypot(cam.rot[6], cam.rot[8]));
    const roof = (11.9 - cam.y) / (cam.D + 3.2), ceil = Math.tan(tilt + Math.atan(fov[1])) * 0.90;
    const flight = (p) => cam.y + away * (roof + Math.max(0.10, ceil - roof) * soft(p));
    const tuneCol = (p) => {      // amber, rose white, blue
      const m = [1.0, 0.68, 0.56];
      p = smooth(0.26, 0.64, p);
      return p < 0.5 ? tuneA.map((v, i) => v + (m[i] - v) * p * 2) : m.map((v, i) => v + (tuneB[i] - v) * (p * 2 - 1));
    };
    for (const h of T.houses) {
      if (!seen(h.rx, h.H * 0.5 - cam.y, h.z + cam.D, Math.max(h.half, h.deep) + 0.3, h.H)) continue;
      const lod = h.r <= 1 + lodUp ? 0 : h.r <= 4 + lodUp * 2 ? 1 : 2;
      let tone = 0, pitch = 0.5, note = 0;
      if (h.r < 3) {
        const q = 1 + (h.rx - headX) / SPAN, on = smooth(0.2, 0.7, q) * (1 - smooth(1.0, 1.06, q));
        tone = bar(q, ROWS, 1) * on * [1, 0.8, 0.45][h.r];
        pitch = bar(q, ROWS, 0);
        note = bar(q, ROWS + 1, 0) * on;
      }
      // more rooms are lit where the city stands tall, and behind the drop
      const wake = (h.seed * 7.31) % 1;
      const lit = 0.04 + 0.62 * wake * wake * wake + 0.12 * h.lvl + 0.42 * h.hill + 0.28 * h.F
        + 0.60 * this.drop.s * smooth(0, 3, this.drop.r - Math.abs(h.rx - cx));
      const [n0, n1, n2, n3] = h.by;
      add(h.name, lod, h, h.rx, h.z, h.H, LAND, h.seed, h.a, h.b, h.turn, Math.min(1, lit), h.F + 0.6 * h.hill, 0.55 + 0.4 * h.lvl + 0.8 * h.hill + 0.5 * h.F, Math.min(1, tone), n0 ? n0.H : 0, n1 ? n1.H : 0, n2 ? n2.H : 0, n3 ? n3.H : 0, pitch, note, K * h.sx, K * h.sz);
      const top = T.models[h.name].top;
      if (h.r < 10 && top > 1.2 && h.rest > 2.6) {     // the red light on the mast
        const b = 0.5 + 0.5 * Math.sin(this.time * 2.2 + h.seed * 40), y = h.H + top * K + LAND;
        const off = (OFF[h.name] || 0) * (h.turn > 1 ? -1 : 1) * K * h.sx, t = h.turn % 2;
        dot(h.rx + (t ? 0 : off), y, h.z + (t ? off : 0), 0.11, 1.5 * b * b + 0.12, 0.09 * b * b, 0.04 * b * b);
      }
    }
    for (const p of T.props) {
      const x = wrap(p.x + (p.v ? p.v * this.travel : 0));
      const wide = T.models[p.name]?.hw || 1, D = (dx, y, dz, size, r, g, b, halo) => dot(x + dx * K, y, p.z + dz * K, size * K, r, g, b, halo);
      if (!T.models[p.name] || !seen(x, -cam.y, p.z + cam.D, wide + (p.name === 'pier' ? 3.5 : 0), 0)) continue;
      const bob = p.afloat ? 0.10 * swell(p.z) + 0.006 * Math.sin(this.time * 1.3 + p.seed * 20) : p.name === 'quay' || p.name === 'pier' ? 0 : LAND;
      const s = p.afloat && p.name !== 'ferry' ? K * (0.75 + 0.45 * p.seed) : K;
      add(p.name, 0, p, x, p.z, 0, bob, p.seed, 7, 7, p.turn, 0.5, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, s, s);
      if (p.name === 'lamp') D(0, LAND + 0.30 * K, 0, 0.11, 1.15, 0.62, 0.26);
      else if (p.name === 'mastarm') for (const e of [-0.14, 0.14]) D(0, LAND + 0.48 * K, e, 0.14, 1.25, 0.74, 0.34);
      else if (p.name === 'pier') {
        for (let i = 0; i < 5; i++) for (const e of [-0.16, 0.16]) D(e, 0.22 * K, -0.4 - i * 0.68, 0.06, 1.1, 0.72, 0.40, 0.8);
        D(0, 0.27 * K, -3.35, 0.22, 1.0, 0.65, 0.33);
      } else if (p.name === 'sailboat') { if (p.seed > 0.5) D(0.036 * (p.turn ? -1 : 1), bob + 0.86 * K, 0, 0.05, 0.8, 0.8, 0.75, 0.8); }
      else if (p.name === 'ferry') { D(0, bob + 0.76 * K, 0, 0.09, 1.2, 1.2, 1.1); D(p.turn ? -1.05 : 1.05, bob + 0.2 * K, 0, 0.05, 0.2, 1.1, 0.4); }
    }
    for (const c of T.cars) {
      const x = wrap(c.x + c.v * this.travel);
      if (!seen(x, -cam.y, c.z + cam.D, 0.3, 0)) continue;
      const s = Math.sign(c.v);
      if (T.models.car) add('car', 0, c, x, c.z, 0, LAND, c.seed, 7, 7, s > 0 ? 0 : 2, 0.5, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, K, K);
      // long exposure: tail lights draw red lines one way, headlights pale ones the other
      if (s > 0) dot(x - 0.24, LAND + 0.038, c.z - 0.02, 0.040, 1.7, 0.13, 0.05, -0.24);
      else dot(x - 0.20, LAND + 0.036, c.z - 0.02, 0.042, 1.15, 0.92, 0.62, -0.20);
    }
    // up the avenues: lamps, head and tail lights
    for (let b = 0; b < BLOCKS; b++) {
      const x = wrap(b * BLOCK);
      if (Math.abs(x) > 60) continue;
      const s = this.travel * 0.8;
      for (let i = 0; i < 27; i++) {
        const z = (0.8 + i * 1.6) * K;
        dot(x - 0.62 * K, LAND + 0.33, z, 0.12, 1.3, 0.80, 0.40);
        dot(x + 0.62 * K, LAND + 0.33, z, 0.12, 1.3, 0.80, 0.40);
      }
      for (let i = 0; i < 48; i++) {      // 48 divides the way travelled before it starts over
        const j = (n) => { const v = Math.sin((n + b * 57) * 78.233) * 43758.5453; return v - Math.floor(v); };
        for (const [off, dir] of [[0.18, 1], [0.40, 1], [-0.18, -1], [-0.40, -1]]) {
          if (j(i * 4 + off * 9) > 0.62) continue;
          const z = (((((i + j(i * 7 + off) * 0.5 + dir * s) % 48) + 48) % 48) - 0.4) * K;
          if (dir > 0) dot(x + off * K, LAND + 0.04, z, 0.044, 1.5, 0.11, 0.04, -1.42);
          else dot(x + off * K, LAND + 0.04, z, 0.050, 1.1, 0.88, 0.60, -1.42);
        }
      }
    }
    // the melody: an aircraft flies it. What it has flown hangs behind it as a
    // vapour trail that its own light and the city colour, spreading as it ages
    const reach = Math.min(SPAN, headX - cx + 2 + 1.05 * fov[0] * (cam.D + 2)) / SPAN;
    const tb = this.tbuf, step = 1 / (TRAIL - 1), at = (g) => {
      const q = 1 - g, w = 0.012;
      return flight(0.25 * bar(q - w, ROWS, 0) + 0.5 * bar(q, ROWS, 0) + 0.25 * bar(q + w, ROWS, 0));
    };
    for (let i = 0; i < TRAIL; i++) {
      const f = (i * step) ** 1.25, g = f * reach, q = 1 - g, y = at(g), x = headX - g * SPAN;
      let nx = at(Math.min(1, g + 0.006)) - at(Math.max(0, g - 0.006)), ny = 0.012 * SPAN;
      const n = Math.hypot(nx, ny), c = tuneCol(bar(q, ROWS, 0)), on = bar(q, ROWS, 1), note = bar(q, ROWS + 1, 0);
      nx /= n; ny /= n;
      const w = 0.08 + 0.80 * f ** 0.95, l = on * (0.15 + 0.80 * Math.exp(-f * 3.6)) * (1 + 0.8 * note) * smooth(1, 0.6, f) * smooth(0, 0.012, f);
      for (const e of [0, 1]) {
        const k = e * 2 - 1;
        let o = (i * 2 + e) * 8;
        const z = 4.5 * f + away;       // as it drifts back it keeps its height in the picture
        tb[o++] = x + nx * w * k; tb[o++] = (y - cam.y) * z / away + ny * w * k; tb[o++] = z; tb[o++] = k;
        tb[o++] = c[0] * l; tb[o++] = c[1] * l; tb[o++] = c[2] * l; tb[o] = f;
      }
    }
    {
      const [p, tone, note] = this.pen, c = tuneCol(p), y = flight(p), l = 0.12 + tone * (0.9 + 0.9 * note), z = -1.5, hs = 0.6 + 0.4 * smooth(0.35, 0.85, fov[0]);      // no moon on a narrow screen
      dot(headX, y, z, 0.21 * hs, 3.0 * l, 2.9 * l, 2.6 * l, 0.7);
      for (let i = 0; i < 2; i++) dot(headX, y, z, (0.55 + 0.75 * i) * hs, ...c.map((v) => (0.12 + 0.9 * v) * l * (0.24 - 0.15 * i)), 3.2);
      const blink = Math.max(0, Math.sin(this.time * 5.2)) ** 14;
      dot(headX - 0.22, y + 0.05, z, 0.07, 1.5 * blink, 1.5 * blink, 1.6 * blink);
      dot(headX - 0.14, y - 0.09, z - 0.1, 0.05, 1.3, 0.06, 0.03);
      dot(headX - 0.14, y + 0.10, z + 0.1, 0.05, 0.05, 1.0, 0.35);
    }
    this._beams(cam, dot);
    this.dots = nd;
    let n = 0;
    this.groups = [...lots.values()].flat().filter((g) => g.recs.length).sort((a, b) => a.lod - b.lod);
    for (const g of this.groups) { g.at = n; for (const r of g.recs) ibuf.set(r, n++ * 20); }
    this.instances = n;
  }

  _models(flip) {
    const { k, geo, town } = this, gl = k.gl;
    gl.bindVertexArray(geo.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.inst);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(flip ? gl.FRONT : gl.BACK);
    let verts = 0;
    for (const g of this.groups) {
      const L = town.models[g.name].lods, l = L[Math.min(L.length - 1, g.lod + (flip ? 1 : 0))];
      for (let i = 0; i < 5; i++) gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 80, g.at * 80 + i * 16);
      gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_INT, l.first * 4, g.recs.length);
      verts += l.count * g.recs.length;
    }
    gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.verts = (flip ? 0 : this.verts) + verts;
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const { k } = this;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    this._advance(audio, dt);
    this.travel = (this.travel + dt) % (P * 20);     // every speed in the city divides this evenly
    this.waited += dt;
    if (!k.ok || !k.ready(this.sky, this.city, this.tree, this.dot, this.beam, this.trail, this.final, this.pack, this.bakeNoise) || !this.tx || (!this._here() && this.waited < 6)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#04060f');
      g.addColorStop(0.6, '#1c1a2c');
      g.addColorStop(1, '#05070d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    // the models came after all: change over in a short blackout
    const late = this.town?.plain && this.files.get('meshes.bin');
    this.shade = Math.max(0, Math.min(1, this.shade + (late ? -dt : dt) / 0.4));
    if (late && this.shade === 0) {
      if (this.geo) this._dropGeometry();
      this.town = null;
    }
    k.begin(w, h, BUDGET);
    this._bars(audio, dt);
    // a new tier fades in over about a second
    const d = k.detail;
    this.q = this.q === undefined ? d : this.q + Math.max(-dt * 1.6, Math.min(dt * 1.6, d - this.q));
    const std = h * Math.sqrt(Math.min(1, BUDGET / (w * h)));
    const tg = this._targets(k.W, k.H);
    const geo = this._geometry();

    const cam = this._camera();
    const [glow, hz, top, warm, cool, nA, nB] = this._grade();
    const fov = [0.52 * k.W / k.H, 0.52];
    this._stand(cam, fov, nA, nB);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ibuf, 0, this.instances * 20);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.dotBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dbuf, 0, this.dots * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.trailBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.tbuf);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const u = {
      uCam: [this.x, cam.y, cam.D], uRot: cam.rot, uFov: fov, uCx: cam.cx,
      uTime: this.time % 7200, uHigh: this.high,
      uHill: [cam.cx - 15 + 26 * this.hill.x, 8 - 3.5 * this.hill.x, this.hill.a],
      uHat: [this.glint, this.hat],
      uGlow: glow, uHaze: hz, uTop: top, uWarm: warm, uCool: cool, uTuneA: nA, uTuneB: nB,
      uWaves: this.wbuf, uDrift: this.drift, uNoise: this.tx.noise, uTrees: this.tx.trees,
      uMirror: tg.mirror, uBase: this.base, uDir: this.dir,
      uQ: this.q, uLod: Math.max(0, Math.log2(k.H / std)),
      uTaps: this.q < 1 ? Math.round(10 + 5 * this.q) : Math.round(15 + 8 * (this.q - 1)),
    };
    const scene = (target, flip) => {
      const v = { ...u, uFlip: flip };
      if (flip) v.uMirror = this.tx.noise;       // never sample what is being drawn
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      k.use(this.city, v, target);
      for (const [unit, name, t] of [[6, 'uMat', this.tx.mat], [7, 'uLit', this.tx.lit]]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.tex);
        gl.uniform1i(this.city.u[name].loc, unit);
      }
      gl.activeTexture(gl.TEXTURE0);
      this._models(flip);
      k.pass(this.sky, v, target);
      if (this.tx.done.has('trees')) {
        k.use(this.tree, v, target);
        gl.bindVertexArray(geo.treeVao);
        if (!flip && tg.n) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.town.trees.length / 4);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      gl.depthMask(false);
      k.use(this.dot, v, target);
      gl.bindVertexArray(geo.dotVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.dots);
      gl.bindVertexArray(k.h.vao);
      k.use(this.beam, v, target);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, BEAMS * 2);
      k.use(this.trail, v, target);
      gl.bindVertexArray(geo.trailVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, TRAIL * 2);
      gl.bindVertexArray(k.h.vao);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
    };
    scene(tg.mirror, 1);
    gl.bindTexture(gl.TEXTURE_2D, tg.mirror.tex);
    gl.generateMipmap(gl.TEXTURE_2D);           // rough water wants a soft image
    scene(tg, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tg.flat.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.final, { uTex: tg.flat, uExp: 0.90 * this.shade, uQ: this.q }, null);
    k.blit(ctx, w, h);
  }
}
