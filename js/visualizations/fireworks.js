/**
 * Harbour Fireworks: a grand finale over an old harbour town, timed to the music.
 *
 * The place is a set of rendered plates (see PLATES), back to front: a deck of
 * ray marched cloud, an eroded massif, the town with its fortress, campanile,
 * lighthouse and moored boats, and, tied to the edges of the frame, yachts and a
 * stone mole. Each plate holds the night as it is (moon, lamps, windows) and,
 * apart from it, how it answers light from the left, the front and the right.
 * Every open shell is weighed into those three for each pixel, so roofs, walls,
 * ridges, clouds and hulls are lit from where the shell is, in its colour, with
 * shadows. The plates load in the background and fade in; without them the
 * scene plays over plain hills.
 *
 * Every star is analytic: the vertex shader knows its shell's seed, age and
 * chemistry and solves the flight with drag and gravity for any moment, so a
 * trail is simply the same path evaluated a little earlier. Trails are curved
 * strips, one instance per star, with no simulation state anywhere. Glitter
 * tails are cut into sparks by the time they were shed; each spark then sinks
 * and drifts on its own while it burns out.
 *
 * Every voice in the music has its own kind of fire (see lib/hearing.js):
 *
 *   kick      a shell bursts. Each kick opens the rocket that has climbed longest
 *             and sends up its successor, so there is always one waiting near the
 *             top; the thump also buckles the water, from the barges to the camera
 *   bass      the barges, moored at odd distances (see BAY), stand up one gold
 *             curtain while the note holds: low notes are broad low fans crowned
 *             in the middle, high ones tall columns crowned at the ends
 *   snare     two fans of fine silver comets low over the water, inwards and
 *             outwards in turn
 *   hi-hat    white flitter crackles around the shells that are open
 *   melody    a comet crosses from left to right, its long tail the line of the
 *             tune, coloured by pitch; a new note flares its head
 *   drop      a great willow, chrysanthemums and mines from every barge at once
 *
 * Every burst is sized and placed so that all of it fits the display (see _fit).
 * In silence a few gentle shells open by themselves. The bursts light the smoke
 * they leave behind, the clouds, the mountains and the town, and the lot is
 * mirrored in the water: a facet per wave plus a fan of taps for the ripples too small to see.
 *
 * kit.detail reaches the shaders as uQ, eased so a change of tier fades in.
 * The number of stars in a shell is fixed when it opens.
 */
import { GLKit, qualityUsed } from '../lib/glhost.js?v=14';

const MAX_SHELLS = 34;
const LIGHTS = 12;
const PUFFS = 14;
const BARGES = 11;
const HOR = 0.27;     // horizon, fraction of the frame height
const CAM_Y = 3;      // eye height above the water
const BARGE_Z = 125;
const TUNE = 32;      // points the comet's trail remembers

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;
const BUDGET = 1.7e6; // pixels drawn as standard
const FINE = 1024;    // noise tile for the high tiers (512 as standard)
// Rendered plates (tools/). Pictures hold colour on a cube root curve, or grey
// tiles stacked downwards: light from the left, front, right, then cover.
const PLATES = {
  skyL: { file: 'fw-sky.webp', tiles: 5, use: [1, 2, 3, 0] },
  skyM: { file: 'fw-sky.webp', tiles: 5, use: [4, -1, -1, -1] },
  farC: { file: 'fw-far.webp' }, farL: { file: 'fw-far-l.webp', tiles: 4, use: [0, 1, 2, 3] },
  townC: { file: 'fw-town.webp' }, townL: { file: 'fw-town-l.webp', tiles: 4, use: [0, 1, 2, 3] }, townA: { file: 'fw-town-a.webp' },
  foreAC: { file: 'fw-left.webp' }, foreAL: { file: 'fw-left-l.webp', tiles: 4, use: [0, 1, 2, 3] },
  foreBC: { file: 'fw-right.webp' }, foreBL: { file: 'fw-right-l.webp', tiles: 4, use: [0, 1, 2, 3] },
};
// phones get smaller copies of the grey plates (name-s.webp) and less room
const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const SMALL = new Set(['fw-sky.webp', 'fw-far-l.webp', 'fw-town-l.webp', 'fw-left-l.webp', 'fw-right-l.webp']);
const ROOM = PHONE ? 0 : 48e6;
const LIGHTHOUSE = '-0.898, 0.093';   // where its lantern is on the town plate
const FORE_L = '-0.93, -0.33, -0.12, 0.44', FORE_R = '0.28, 0.93, -0.21, 0.20';   // the windows the foreground plates were rendered through
const WATER_L = '-0.064 + 0.0435 * (qa.x + 0.715)', WATER_R = '-0.042 - 0.2385 * (qb.x - 0.368)';
const STARS = PHONE ? [0.5, 0.65, 0.65, 0.65] : [0.75, 1, 1.25, 1.6];   // stars per shell, by tier
const FOUNTAIN = PHONE ? [0.4, 0.55, 0.55, 0.55] : [0.75, 1, 1.3, 1.6]; // and in the fountains

const FRAG = `${HEAD}in vec2 vUv;
uniform float uQ;         // fidelity: 0 reduced, 1 standard, 2 high, 3 ultra; any value between
float tier(float n) { return clamp(uQ - n + 1.0, 0.0, 1.0); }   // 1 once tier n is reached
// mip levels a plate is short of its full width: phones load smaller ones
float shy(sampler2D s, float full) { return log2(float(textureSize(s, 0).x) / full); }
out vec4 o;
const float HOR = ${HOR.toFixed(3)};
`;

// tileable: r = billowy fbm, g = finer fbm, ba = slope of a wave field
const NOISE_FRAG = `${FRAG}
vec2 h2(ivec2 c, int per, uint s) {
  c = ((c % per) + per) % per;
  uvec3 v = uvec3(uint(c.x), uint(c.y), s) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x;
  return vec2(v.xy >> 8u) / 8388607.5 - 1.0;
}
float gn(vec2 p, int per, uint s) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  return mix(mix(dot(h2(c, per, s), f), dot(h2(c + ivec2(1, 0), per, s), f - vec2(1, 0)), u.x),
             mix(dot(h2(c + ivec2(0, 1), per, s), f - vec2(0, 1)), dot(h2(c + ivec2(1, 1), per, s), f - vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, int per, uint s) {
  float a = 0.5, v = 0.0;
  for (int i = 0; i < 6; i++) { v += a * gn(p * float(per), per, s + uint(i)); per *= 2; a *= 0.52; }
  return v;
}
float wave(vec2 p) {
  float a = 0.5, v = 0.0;
  int per = 5;
  for (int i = 0; i < 5; i++) {
    float n = gn(p * float(per), per, 70u + uint(i));
    v += a * (1.0 - sqrt(n * n * 4.0 + 0.02));       // sharpened crests
    per *= 2; a *= 0.46;
  }
  return v;
}
void main() {
  vec2 p = vUv + 0.13 * vec2(gn(vUv * 4.0, 4, 40u), gn(vUv * 4.0, 4, 41u));
  float e = 1.0 / 512.0;
  float w = wave(vUv);
  vec2 g = vec2(wave(vUv + vec2(e, 0)) - w, wave(vUv + vec2(0, e)) - w) / e;
  o = clamp(vec4(0.5 + fbm(p, 4, 3u) * 0.9, 0.5 + fbm(p, 9, 21u) * 0.9, 0.5 + g / 32.0), 0.0, 1.0);
}`;

// smoke, lit from inside by the live shells. rgb = light, a = cover
const SMOKE_FRAG = `${FRAG}
uniform vec2 uRes;
uniform sampler2D uNoise;
uniform vec4 uLit[${LIGHTS}];    // x, y, radius
uniform vec3 uLitC[${LIGHTS}];
uniform vec4 uPuff[${PUFFS}];    // x, y, radius, density
uniform float uPuffS[${PUFFS}];
uniform vec4 uDrift;
uniform vec3 uAmb;
uniform float uBank, uSmk;     // uSmk: a tall screen has less sky to spare for smoke
float nz(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
void main() {
  vec2 p = vec2((vUv.x - 0.5) * uRes.x / uRes.y, vUv.y - HOR);
  if (p.y < -0.02) { o = vec4(0.0); return; }
  // everything moves one way, with the wind; the lumps are carried, not stirred
  vec2 q1 = p * vec2(0.46, 0.60) + vec2(uDrift.x, 0.31);
  vec2 q2 = p * vec2(1.21, 1.37) + vec2(uDrift.y, 0.77);
  float n1 = nz(q1), n2 = textureLod(uNoise, q2, 0.0).g;
  float n = n1 * 0.62 + n2 * 0.38;
  float fine = textureLod(uNoise, p * vec2(2.9, 3.1) + vec2(uDrift.y * 2.0, 0.13), 0.0).g - 0.5;
  float nf = n + 0.17 * fine;
  if (uQ > 2.0) nf += tier(3.0) * 0.05 * (textureLod(uNoise, p * vec2(7.3, 7.9) + vec2(uDrift.y * 3.0, 0.4), 0.0).g - 0.5);
  // a bank that builds up low over the water, thinning with height
  float bank = smoothstep(0.50, 0.80, nf) * uBank * (0.10 + 1.0 * exp(-p.y * 4.5));
  float d = bank;
  for (int i = 0; i < ${PUFFS}; i++) {
    vec4 u = uPuff[i];
    if (u.w < 0.004) continue;
    vec2 v = (p - u.xy) / u.z;
    float r2 = dot(v, v);
    if (r2 > 1.7) continue;
    // a cloud of lumps: its edge is eaten away wherever the noise runs thin
    vec2 lm = textureLod(uNoise, (p - u.xy) * 0.72 + vec2(uPuffS[i], uPuffS[i] * 1.7), 0.0).rg;
    float lump = lm.r * 0.58 + lm.g * 0.42 + 0.21 * fine;
    d += u.w * smoothstep(0.0, 0.62, (lump - 0.5) * 2.5 + 0.62 - sqrt(r2) * 0.80);
  }
  d *= smoothstep(-0.015, 0.05, p.y);
  if (d < 0.0012) { o = vec4(0.0); return; }           // clear air: nothing to light
  vec3 L = uAmb;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec4 u = uLit[i];
    if (u.w < 0.5) continue;
    float dim = i < 8 ? 1.0 : tier(1.0);               // sorted: these are the faintest
    if (dim <= 0.0) break;
    vec2 v = u.xy - p;
    float r2 = dot(v, v) / (u.z * u.z);
    float fall = 1.0 / (1.0 + 3.0 * r2 + 4.0 * r2 * r2);
    if (fall < 0.004) continue;
    // cheap self shadowing: is it thicker towards the light?
    vec2 st = v / (sqrt(dot(v, v)) + 0.03) * 0.030;
    float t = nz(q1 + st * vec2(0.42, 0.62) * 1.6) * 0.62 + textureLod(uNoise, q2 + st * vec2(1.13, 1.41), 0.0).g * 0.38;
    if (uQ > 2.0 && fall > 0.03) {                     // and thicker further in?
      vec2 s2 = st * 2.4;
      float t2 = nz(q1 + s2 * vec2(0.42, 0.62) * 1.6) * 0.62 + textureLod(uNoise, q2 + s2 * vec2(1.13, 1.41), 0.0).g * 0.38;
      t = mix(t, t * 0.65 + t2 * 0.35, tier(3.0));
    }
    L += uLitC[i] * dim * fall * clamp(1.0 + (n - t) * 14.0, 0.08, 2.8);
  }
  float a = 1.0 - exp(-d * 1.1);
  o = vec4(L * a * 0.66 * uSmk, a * 0.50);
}`;

// How the open shells light each place on screen, split by the side they come
// from. It varies slowly, so it is worked out once on a coarse grid: rows are
// left, front, right; columns a short reach and a long one.
const GRID = [96, 72];
const LIGHT_FRAG = `${FRAG}
uniform vec4 uLit[${LIGHTS}];    // x, y, radius
uniform vec3 uLitC[${LIGHTS}];
uniform float uAsp;
void main() {
  vec2 g = vUv * vec2(2.0, 3.0), c = floor(g), f = g - c;
  vec2 p = vec2((f.x - 0.5) * uAsp, f.y - HOR);
  float reach = c.x < 0.5 ? 0.9 : 0.55;
  vec3 S = vec3(0.0);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec4 u = uLit[i];
    if (u.w < 0.5) break;
    float dim = i < 8 ? 1.0 : clamp(uQ, 0.0, 1.0);     // sorted: these are the faintest
    vec2 v = u.xy - p;
    float r2 = dot(v, v), h = v.x / sqrt(r2 + 0.09);
    S += uLitC[i] * (dim / (1.0 + r2 * reach / (0.05 + u.z * u.z))) * (c.y < 0.5 ? clamp(-h * 1.25 + 0.06, 0.0, 1.0) : c.y < 1.5 ? 1.0 - 0.75 * abs(h) : clamp(h * 1.25 + 0.06, 0.0, 1.0));
  }
  o = vec4(S, 1.0);
}`;
const LIT = `
uniform sampler2D uLight;
void shells(vec2 uv, float col, out vec3 L, out vec3 C, out vec3 R) {
  vec2 h = vec2(${(0.5 / GRID[0]).toFixed(6)}, ${(0.5 / GRID[1]).toFixed(6)}), g = (clamp(uv, h, 1.0 - h) + vec2(col, 0.0)) / vec2(2.0, 3.0);
  L = textureLod(uLight, g, 0.0).rgb;
  C = textureLod(uLight, g + vec2(0.0, 1.0 / 3.0), 0.0).rgb;
  R = textureLod(uLight, g + vec2(0.0, 2.0 / 3.0), 0.0).rgb;
}
vec3 dec(vec3 e) { return e * e * e * 8.0; }           // the plates' colour curve
`;

// copies three or four grey tiles, stacked in one picture, into the channels of a texture
const PACK_FRAG = `${FRAG}
uniform sampler2D uSrc;
uniform vec4 uTile;       // which tiles; below 0 = none
uniform float uTiles;
float g(float i) { return i < 0.0 ? 0.0 : textureLod(uSrc, vec2(vUv.x, (i + 1.0 - vUv.y) / uTiles), 0.0).r; }
void main() { o = vec4(g(uTile.x), g(uTile.y), g(uTile.z), g(uTile.w)); }`;

// everything behind the fireworks: dusk, stars, clouds, mountains, the town
const SKY_FRAG = `${FRAG}${LIT}
uniform vec2 uRes;
uniform sampler2D uNoise, uSmoke, uSkyL, uSkyM, uFarC, uFarL, uTownC, uTownL, uTownA;
uniform vec4 uDrift, uHas;     // uHas: which plates have arrived: sky, mountains, town; w: how far the clouds have drifted
uniform vec3 uAmb, uAmbL, uAmbR, uGold;   // uGold: what the fountains throw on the shore
uniform vec3 uZoom;            // the shore on this shape of display: size, shift; z: size of the sky
uniform float uPan, uTw, uGlow;
uniform float uPt;        // the size of a standard pixel: points of light keep it at any resolution
uniform float uDim;       // drawn smaller than standard they come out larger, so dimmer
float h21(vec2 c) {
  uint x = uint(int(c.x * 157.0 + mod(c.y, 997.0) * 13.0) + 40000) * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return float((x >> 22u) ^ x) / 4294967295.0;
}
void main() {
  float asp = uRes.x / uRes.y, aa = 1.0 / uRes.y;
  vec2 p = vec2((vUv.x - 0.5) * asp, vUv.y - HOR);
  if (p.y < -0.001) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float y = max(p.y, 0.0);
  vec3 amb = mix(uAmbL, uAmbR, clamp(p.x / asp + 0.5, 0.0, 1.0));
  vec2 z = p / uZoom.x;
  // the plates' texels per pixel are the same everywhere, so their mips are chosen here
  float px = log2(aa / uZoom.x) - 0.2;
  vec2 tu = vec2((z.x + uZoom.y + uPan * 0.50 + 1.1) / 2.2, 1.0 - z.y / 0.43);
  float ta = 0.0;
  vec4 tl = vec4(0.0);
  if (z.y < 0.428 && uHas.z > 0.0) { tl = textureLod(uTownL, vec2(tu.x, 1.0 - tu.y), max(px + 10.45 + shy(uTownL, 3072.0), 0.0)); ta = tl.a * uHas.z; }
  bool seen = ta < 0.996;                              // what lies behind the town
  vec3 L, C, R;
  shells(vUv, 0.0, L, C, R);
  // the last of the dusk behind the mountains
  float west = exp(-(p.x + 0.30) * (p.x + 0.30) * 1.7);
  vec3 sky = mix(vec3(0.010, 0.017, 0.052), vec3(0.0022, 0.0040, 0.017), smoothstep(0.05, 0.70, y));
  sky += vec3(0.150, 0.062, 0.040) * exp(-y * 7.5) * (0.25 + 0.75 * west);
  sky += vec3(0.034, 0.024, 0.056) * exp(-y * 3.4) * (0.4 + 0.6 * west);
  vec3 col = vec3(0.0), dusk = vec3(0.030, 0.024, 0.050) + vec3(0.080, 0.034, 0.024) * west;
  if (seen) {
  // cloud: it drifts, and its shapes slowly give way
  vec2 zs = p / uZoom.z, cu = zs + vec2(uHas.w, 0.0);
  cu += (textureLod(uNoise, zs * 0.45 + uDrift.zx, 1.0).rg - 0.5) * 0.035;
  cu = vec2(cu.x / 2.4 + 0.5, cu.y / 0.80);
  float lodS = max(log2(aa / uZoom.z) + 9.54 + shy(uSkyL, 2048.0), 0.0);
  vec4 cl = textureLod(uSkyL, cu, lodS);
  float moon = textureLod(uSkyM, cu, lodS).r;
  // torn edges and small billows, finer than the plate holds
  float wisp = textureLod(uNoise, cu * vec2(4.1, 1.75) + uDrift.xy * 0.5, max(lodS - 0.6, 0.0)).g - 0.5;
  cl.a = clamp(cl.a + wisp * 2.4 * cl.a * (1.0 - cl.a), 0.0, 1.0);
  cl.rgb *= 1.0 + 0.85 * wisp; moon *= 1.0 + 1.1 * wisp;
  cl.a *= uHas.x; cl.rgb *= cl.rgb; moon *= moon;
  float open1 = 1.0 - cl.a;
  // stars
  for (int i = 0; i < 3; i++) {
    float dust = i < 2 ? 1.0 : 0.5 * tier(2.0);        // a third, fainter layer
    if (dust <= 0.0 || open1 < 0.02) break;
    float s = i == 0 ? 46.0 : i == 1 ? 88.0 : 151.0;
    vec2 q = p * s + float(i) * 17.3, c = floor(q);
    float r = h21(c + 200.0);
    if (r > 0.90) {
      vec2 at = vec2(0.25) + 0.5 * vec2(h21(c + 31.0), h21(c + 77.0));
      float dd = length(q - c - at) / s;
      float tw = 0.72 + 0.28 * sin(uTw * (1.0 + floor(r * 40.0 - 36.0)) + r * 900.0);
      float m = (r - 0.90) * 10.0;
      sky += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), h21(c + 5.0)) * open1 * open1 * dust * uDim * exp(-dd * dd / (uPt * uPt * (0.32 + 0.3 * m * m))) * (0.02 + 0.5 * m * m * m * m) * tw * smoothstep(0.10, 0.35, y);
    }
  }
  // the deck: moon from behind, dusk and town from below, shells from where they are
  vec3 cloud = vec3(0.027, 0.047, 0.078) * moon
    + vec3(0.115, 0.046, 0.034) * (cl.r * 0.7 + cl.g * 0.5) * (0.10 + 0.9 * exp(-y * 4.0)) * (0.3 + 0.7 * west)
    + vec3(0.026, 0.017, 0.016) * cl.g
    + (L * cl.r + C * cl.g + R * cl.b) * 0.16;
  col = sky * open1 + cloud * uHas.x;
  }
  float mist = 0.0, mn = 0.0;
  if (y < 0.45 * uZoom.x) {
    mn = textureLod(uNoise, z * vec2(0.55, 1.9) + vec2(uDrift.y, 0.3), 0.0).r * 0.6 + textureLod(uNoise, z * vec2(1.6, 4.6) + vec2(-uDrift.x, 0.1), 0.0).g * 0.4;
    if (seen) {
    vec2 fu = vec2((z.x + uPan * 0.10 + 1.2) / 2.4, 1.0 - z.y / 0.440);
    vec4 fl = textureLod(uFarL, vec2(fu.x, 1.0 - fu.y), max(px + 9.74 + shy(uFarL, 2048.0), 0.0));
    float ha = uHas.y * step(z.y, 0.436);
    fl.rgb *= fl.rgb;
    col = mix(col, dec(textureLod(uFarC, fu, max(px + 9.74, 0.0)).rgb) + (L * fl.r + C * fl.g + R * fl.b) * 0.55, fl.a * ha);
    // mist lies in the valleys between the massif and the town
    mist = smoothstep(0.36, 0.74, mn + 0.16) * exp(-z.y * z.y * 70.0) * 0.80;
    col = mix(col, dusk * 0.75 + (L + C + R) * 0.030 + amb * 0.05, mist);
    if (uHas.z < 1.0) {                                // plain hills until the town is here
      float r1 = 0.055 + 0.10 * textureLod(uNoise, vec2(z.x * 0.30 + 0.12, 0.13), 0.0).r + 0.012 * textureLod(uNoise, vec2(z.x * 1.7, 0.5), 0.0).g;
      col = mix(col, vec3(0.006, 0.007, 0.014) + amb * 0.05, clamp((r1 - z.y) / aa + 0.5, 0.0, 1.0) * (1.0 - uHas.z));
    }
    }
    tl.rgb *= tl.rgb;
    vec3 night = dec(textureLod(uTownC, tu, max(px + 10.86, 0.0)).rgb);
    night *= 0.82;
    // the lamps breathe with the high end; the moonlit parts keep still
    night *= 1.0 + uGlow * smoothstep(0.03, 0.4, night.r - night.b * 0.8);
    C += uGold * exp(-y * 9.0);
    vec3 alb = textureLod(uTownA, tu, max(px + 8.86, 0.0)).rgb * 2.0;
    col = mix(col, night + (L * tl.r + C * tl.g + R * tl.b) * alb * 1.15, ta);
    // smoke and sea air over the quay
    col += (dusk * 0.10 + amb * 0.075) * exp(-y * 24.0) * (0.35 + 1.3 * mn);
    // the lighthouse turns
    vec2 lh = p - (vec2(${LIGHTHOUSE}) - vec2(uZoom.y + uPan * 0.50, 0.0)) * uZoom.x;
    float turn = pow(max(0.5 + 0.5 * cos(uTw * 0.9), 0.0), 24.0) * uHas.z, l2 = dot(lh, lh);
    col += vec3(1.0, 0.82, 0.55) * turn * (exp(-l2 / (uPt * uPt * 6.0)) * 3.0 + 0.20 * exp(-l2 * 5000.0) + 0.05 * exp(-abs(lh.y) * 420.0 - abs(lh.x) * 14.0));
  }
  vec4 s = textureLod(uSmoke, vUv, 0.0);
  col = col * (1.0 - s.a) + s.rgb;
  o = vec4(max(col, 0.0), 1.0);
}`;

/* Shell types:
   0 peony  1 chrysanthemum  2 willow  3 brocade crown  4 palm  5 pistil peony
   6 crackle  7 multi-break  8 rocket  9 fountains  10 mine / comet fan
   11 flitter  12 sparks off the melody's comet  13 a round glow: the heart of a burst,
   the comet's head  14 the comet's tail */
const STAR_VERT = `${HEAD}
uniform vec2 uRes;
uniform int uType, uSegs, uCount;
uniform float uPt;                   // the size of a standard pixel
uniform float uStd;                  // height of the standard size in pixels
uniform float uKnots;                // brightness is linear between these, however many segments
uniform vec2 uExtra;                 // instances from x on are faded by y
uniform uint uSeed;
uniform vec3 uPos, uEnd, uCam;       // uCam: x, y, focal length
uniform vec3 uA, uB, uC;
uniform float uAge, uR, uK, uG, uLife, uTail, uW, uGain, uGlit, uSink, uWind;
uniform vec2 uJet;                   // the bass line: weight, pitch
uniform vec4 uBarge[${BARGES}];         // x, z, height, kind of fountain
uniform int uBn;
uniform vec4 uTune[${TUNE}];         // the comet's path: x, y, age, strength at even steps of age, the head first
uniform vec3 uFC[2];
out vec3 vC;
out vec4 vP;                         // across, cap, shed time, lag
out float vS;                        // distance between sparks over the width of the trail
flat out vec4 vR;
uniform float uQ;
const float TAU = 6.2831853;

vec3 rnd(uint i, uint s) {
  uvec3 v = uvec3(i, uSeed, s) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777215.0;
}
vec3 ball(vec3 r) {
  float z = r.x * 2.0 - 1.0, q = sqrt(max(1.0 - z * z, 0.0));
  return vec3(q * cos(r.y * TAU), z, q * sin(r.y * TAU));
}
vec3 V, V2, base;
float Ts, wob;

vec3 path(float s, float lag) {
  vec3 p;
  if (uType == 8) {
    float q = clamp(s / uLife, 0.0, 1.0), r = 1.0 - q;
    p = uPos + (uEnd - uPos) * vec3(q, 1.0 - r * r, q);
    p.x += 0.35 * sin(s * 11.0 + wob) * q;
    p += V * lag;
  } else {
    float e = (1.0 - exp(-uK * s)) / uK;
    p = base + V * e;
    p.y -= uG / uK * (s - e);
    float s2 = max(s - Ts, 0.0);
    p += V2 * (1.0 - exp(-uK * 1.5 * s2)) / (uK * 1.5);
    p.x += uWind * s * s * 0.25;
  }
  p.x += uWind * lag;
  p.y -= uSink * lag * (1.0 - 0.4 * exp(-lag * 2.0));
  return p;
}
vec2 proj(vec3 p) {
  return vec2(p.x - uCam.x, p.y - uCam.y) * uCam.z / p.z;
}

void main() {
  int row = gl_VertexID >> 1;
  float sd = float(gl_VertexID & 1) * 2.0 - 1.0;
  uint id = uint(gl_InstanceID);
  vec3 r = rnd(id, 1u), r2 = rnd(id, 2u), rs = rnd(9999u, 3u);
  float n = float(uCount);
  // an even sphere, tumbled so that no two shells show the same pole
  float z = 1.0 - (2.0 * float(gl_InstanceID) + 1.0) / n;
  float q = sqrt(max(1.0 - z * z, 0.0)), a = mod(float(gl_InstanceID) * 2.39996323, TAU);
  vec3 d = vec3(q * cos(a), z, q * sin(a));
  float ca = cos(rs.x * TAU), sa = sin(rs.x * TAU), cb = cos(rs.y * 2.4), sb = sin(rs.y * 2.4);
  d = vec3(ca * d.x - sa * d.y, sa * d.x + ca * d.y, d.z);
  d = vec3(d.x, cb * d.y - sb * d.z, sb * d.y + cb * d.z);
  d += (ball(r2) * 0.075);

  base = uPos; V = d * uR * uK; V2 = vec3(0.0); Ts = 1e3; wob = 0.0;
  float age = uAge, life = uLife * (uType < 8 ? 0.62 + 0.50 * r.x : 0.80 + 0.30 * r.x), tail = uTail * (uType < 8 ? 0.55 + 0.95 * r2.y * r2.y : 1.0), wide = uW, gain = uGain;
  float glit = uGlit, white = 0.0, cap = 1.0;
  vec3 col = uA;
  float change = smoothstep(0.34, 0.50, age / life + 0.10 * (r.y - 0.5));

  if (uType == 0) {
    bool core = gl_InstanceID % 5 == 0;
    V *= core ? 0.42 : 0.95 + 0.07 * r.z;
    col = core ? uC : mix(uA, uB, change);
  } else if (uType == 1) {
    V *= 0.90 + 0.12 * r.z;
    col = mix(uA, uB, change);
  } else if (uType == 2) {
    V *= 0.62 + 0.42 * sqrt(r.z);
    V.y += uR * uK * 0.12;
  } else if (uType == 3) {
    // long threads of glitter that hang on; their tips twinkle out one by one
    V *= 0.80 + 0.24 * sqrt(r.z);
    V.y += uR * uK * 0.08;
    float tip = smoothstep(0.50, 0.80, age / life);
    col = mix(uA, uC, 0.55 * tip);
    gain *= mix(1.0, 0.25 + 2.2 * step(0.55, fract(age * (5.0 + 4.0 * r2.x) + r.y)), tip);
  } else if (uType == 4) {
    // a dozen fronds, each one heavy comet and the sparks strung out behind it
    const int ARMS = 13;
    int g = gl_InstanceID % ARMS;
    float fg = (float(g) + 0.5) / float(ARMS);
    float zz = 1.0 - 1.55 * fg, qq = sqrt(max(1.0 - zz * zz, 0.0)), aa = float(g) * 2.39996323 + rs.x * TAU;
    vec3 m = vec3(qq * cos(aa), zz, qq * sin(aa)) + ball(rnd(uint(g), 7u)) * 0.22;
    float f = float(gl_InstanceID / ARMS) / (n / float(ARMS));
    V = m * uR * uK * (0.98 + 0.12 * rnd(uint(g), 8u).x) * (1.0 - (f < 0.02 ? 0.0 : 0.60 * r.x)) + ball(r2) * uR * uK * 0.045 * r.x;
    V.y += uR * uK * 0.30;
    tail *= 0.40 + 0.80 * r2.x;
    wide *= f < 0.02 ? 2.0 : 0.9;
    gain *= (f < 0.02 ? 1.3 : 0.70) * (1.0 - smoothstep(0.34, 0.74, age / life));   // gone before the arms fall apart into stubs
  } else if (uType == 5) {
    // three shells in one: a pale heart, a coloured eye, and the bloom around it
    int k5 = gl_InstanceID % 9;
    V *= k5 == 0 ? 0.12 + 0.14 * r.z : k5 < 4 ? 0.36 + 0.20 * r.z : 0.96 + 0.07 * r.z;
    col = k5 == 0 ? uC : k5 < 4 ? uB : mix(uA, uB, 0.35 * change);
    tail *= k5 < 4 ? 0.75 : 1.2;
  } else if (uType == 6) {
    V *= 0.35 + 0.68 * r.z;
    // every star pops alone, at its own moments
    float beat = fract(age * (2.2 + 2.6 * r.x) + r.y);
    float pop = smoothstep(0.0, 0.03, beat) * exp(-beat * 13.0) * smoothstep(0.25, 0.7, age);
    col = mix(uA * 0.45, uC * 5.0, pop);
    wide *= 1.0 + 0.35 * pop;
  } else if (uType == 7) {
    const int SUB = 13;
    int g = gl_InstanceID % SUB;
    float zz = 1.0 - (2.0 * float(g) + 1.0) / float(SUB);
    float qq = sqrt(max(1.0 - zz * zz, 0.0)), aa = float(g) * 2.39996323 + rs.x * TAU;
    vec3 m = vec3(qq * cos(aa), zz * cb - sb * qq * sin(aa), zz * sb + cb * qq * sin(aa));
    V = m * uR * uK * 0.95;
    V2 = ball(r) * uR * uK * 0.72;
    Ts = uEnd.x + 0.05 * rnd(uint(g), 8u).x;
    col = age < Ts ? uC : (g % 2 == 0 ? uA : uB);
    gain *= age < Ts ? 0.10 : 0.15 + 0.85 * smoothstep(0.02, 0.40, age - Ts);
  } else if (uType == 8) {
    wob = float(uSeed % 100u);
    V = gl_InstanceID == 0 ? vec3(0.0) : (ball(r) * 2.6);
    life = uLife;
    tail *= gl_InstanceID == 0 ? 0.12 : 0.25 + 0.9 * r2.x * r2.x;
    glit = gl_InstanceID == 0 ? 0.0 : 1.0;
    gain *= gl_InstanceID == 0 ? 1.5 : 0.7;
    cap = gl_InstanceID == 0 ? 1.5 : 0.0;
  } else if (uType == 9) {
    int g = gl_InstanceID % uBn;
    vec4 B = uBarge[g];
    life = 1.0;
    age = fract(uAge * (0.92 + 0.16 * fract(float(g) * 0.618)) + r.x);
    base = vec3(B.x, 0.9, B.y);
    // one curtain: low notes are crowned in the middle, high ones at the ends
    float out1 = min(abs(B.x) / (B.y * 0.5 * uRes.x / uRes.y), 1.0);
    float crown = mix(mix(1.0, 0.52, out1 * out1), mix(0.60, 1.0, out1 * out1), uJet.y);
    float own = fract(float(g) * 0.618 + 0.2);
    float hgt = 2.2 + uJet.x * mix(20.0, 42.0, uJet.y) * crown * B.z * (1.0 + 0.10 * sin(TAU * (uAge * (g % 2 == 0 ? 1.0 : 2.0) + own))), fan = mix(1.9, 0.55, uJet.y);
    // a jet peaks at hgt at most, few sparks get that far, and falls back past half way
    float an = r.y * TAU, sp = 0.03 + (B.w < 0.5 ? 0.09 : B.w < 1.5 ? 0.16 : 0.30) * sqrt(r.z);
    fan *= mix(1.0, min(1.0, 14.0 / hgt), 0.6);
    float up = mix(0.42, 1.0, pow(r2.x, 0.6));
    V = vec3(cos(an) * sp * hgt * 1.7 * fan, hgt * 3.8 * up, sin(an) * sp * hgt);
    V.x += (own - 0.5) * 0.55 * hgt * up * (B.w < 0.5 ? 1.0 : 0.6);                       // none stands quite straight
    if (B.w > 0.5 && B.w < 1.5) V.x += (r2.z < 0.5 ? -0.40 : 0.40) * hgt * fan * up;   // a V
    if (B.w > 2.5) V.x += (floor(r2.z * 3.0) - 1.0) * 0.62 * hgt * fan * up;           // a trident
    // solved here, so that the whole jet follows its height at once
    col = mix(uA, mix(uB, mix(uFC[0], uFC[1], out1), 0.16), smoothstep(0.10, 0.60, age));
    gain *= smoothstep(-0.05, 0.25, age) * mix(0.42, 0.95, smoothstep(2.5, 9.0, hgt)) * (1.0 - smoothstep(0.45, 1.0, age));
  } else if (uType == 11) {
    // flitter: a loose shell of sparks, each with its own instant
    vec3 b3 = ball(r);
    base = uPos + b3 * uEnd * (0.55 + 0.60 * r2.x);
    V = ball(r2.yzx) * 3.0;
    age = uAge - 0.10 * r2.z;
    life = uLife * (0.35 + 0.5 * r.z);
    if (age < 0.0) gain = 0.0;
    age = max(age, 0.0);
    wide *= 0.6 + 1.1 * r2.y * r2.y * r2.y;
  } else if (uType == 12) {
    // sparks shed by the comet: each stays where it was let go, sinks and goes out
    // (uTune is evenly spaced in time, so its place is known: searching for it with
    // a loop here locked up the GPU of an iPhone)
    float at = fract(r.y + uAge / uTail), since = at * uTail, slot = at * ${(TUNE - 1).toFixed(1)};
    int j = min(int(slot), ${TUNE - 2});
    vec4 t0 = uTune[j], t1 = uTune[j + 1], tp = mix(t0, t1, clamp(slot - float(j), 0.0, 1.0));
    base = vec3(tp.xy, uPos.z);
    V = ball(r2) * vec3(1.5, 1.5, 0.5);
    age = since + 0.03;
    life = uLife * (0.35 + 0.65 * r.z * r.z);
    tail = 0.10;
    col = mix(mix(uA, uB, clamp((tp.y - uPos.x) / uPos.y, 0.0, 1.0)), vec3(1.0, 0.85, 0.6), 0.3);
    gain *= min(t0.w, t1.w) * smoothstep(0.0, 0.10, since);
    wide *= 0.6 + 0.7 * r2.y * r2.y;
    glit = 0.0;
  } else if (uType == 13) {
    V = vec3(0.0);
  } else {
    // mine: a fan thrown up from a barge
    float an = (r.y - 0.5) * uEnd.x + uEnd.y;
    float sp = 0.62 + 0.42 * r.z;
    if (uCount < 12) { an = (float(gl_InstanceID) / max(n - 1.0, 1.0) - 0.5) * uEnd.x + uEnd.y; sp = 1.0; }
    V = vec3(sin(an), cos(an), (r2.y - 0.5) * uEnd.x) * uR * uK * sp;
    col = mix(uA, uB, r2.z > 0.5 ? 1.0 : 0.0);
  }

  float g9 = uType == 9 ? 1.0 : 0.0;
  float s0 = min(age, life), dead = max(age - life, 0.0);
  float fr = clamp(float(row - 1) / float(uSegs), 0.0, 1.0);
  tail = min(tail, s0 + 1e-3);
  float s = max(s0 - tail * fr, 0.0), lag = age - s;
  vec3 w0, w1;
  if (uType == 9) {
    // ballistic, fixed flight time, no drag: y = vt - g t^2/2
    float gr = V.y / 0.62;
    float sb1 = s + 0.012;
    w0 = base + V * s - vec3(0.0, 0.5 * gr * s * s, 0.0);
    w1 = base + V * sb1 - vec3(0.0, 0.5 * gr * sb1 * sb1, 0.0);
  } else {
    w0 = path(s, lag);
    w1 = path(s + 0.012, lag - 0.012);
  }
  vec2 p0 = proj(w0), p1 = proj(w1);
  vec2 tg = p1 - p0;
  float tl = length(tg);
  tg = tl > 1e-6 ? tg / tl : vec2(0.0, 1.0);

  // energies: white hot, then the chemistry, then an ember
  float t = s0 / life;
  float env = (1.0 - smoothstep(0.62, 1.0, t)) * exp(-dead * 3.0);
  if (uType == 2 || uType == 3) env = (1.0 - 0.75 * smoothstep(0.45, 1.0, t)) * exp(-dead * 2.2);
  if (uType == 8) env = exp(-dead * 5.0) * (gl_InstanceID == 0 ? step(dead, 0.0001) : 1.0);
  if (uType == 9) env = 1.0;
  float hot = uType >= 8 ? 0.0 : exp(-age * 12.0);
  col = mix(col, vec3(1.0, 0.86, 0.66) * 1.1, hot * 0.35);
  if (uType < 8) {
    // white hot at the break, its own colour further out, deeper as it cools; no two stars
    // burn quite alike. The pure salts (red, blue, aqua, green) would clip to flat neon at
    // the strength of gold, so they burn lower, with a white head and more between stars
    float hx = max(col.r, max(col.g, col.b)), out0 = 1.0 - exp(-uK * s);
    float salt = 1.0 - (col.r > col.g ? smoothstep(0.15, 0.29, col.g / col.r) : smoothstep(0.5, 0.9, col.r / max(col.g, 0.01)));
    col = mix(col, col * col / max(hx, 0.01), clamp((0.35 + 0.65 * salt) * fr + 0.7 * salt * r2.y, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.92, 0.80) * hx, max(0.50 * (1.0 - smoothstep(0.06, 0.42, out0)), 0.42 * salt * exp(-fr * 11.0) * (1.0 - smoothstep(0.22, 0.45, t))));
    gain *= mix(1.0, (0.20 + 0.85 * r.y * r.y) * (1.0 - 0.45 * fr), salt * (1.0 - 0.5 * smoothstep(0.3, 0.6, t)));
  }
  col = mix(col, vec3(1.0, 0.24, 0.05) * dot(col, vec3(0.3)), smoothstep(0.75, 1.0, t) * (uType == 9 ? 0.0 : 0.6));
  // stars gutter before they die
  float gut = 1.0 - smoothstep(0.55, 0.9, t) * 0.75 * step(0.5, fract(age * (7.0 + 5.0 * r2.x) + r2.y)) * (uType == 9 ? 0.0 : 1.0);
  float kn = floor(fr * uKnots + 1e-3);
  vec2 kf = min(vec2(kn, kn + 1.0) / uKnots, 1.0), along = 1.0 - kf;
  vec2 sh = glit > 0.5 ? along * (0.10 + 0.90 * along * along) : along * along;
  sh *= 1.0 + 1.8 * exp(-kf * 14.0);      // a burning head
  float shape = max(mix(sh.x, sh.y, clamp(fr * uKnots - kn, 0.0, 1.0)), 1e-4);
  if (float(gl_InstanceID) >= uExtra.x) shape *= uExtra.y;
  // while they are still crowded round the break the stars share its light, and a
  // trail burns thin where it began: a young shell is a sheaf of rays, not a disc
  if (uType < 8 || uType == 10) {
    float open1 = 1.0 - exp(-uK * s), all = 1.0 - exp(-uK * age);
    shape *= 0.05 + 0.95 * smoothstep(0.02, uType == 10 ? 0.30 : 0.62, open1);
    gain *= mix(0.30, 1.0, smoothstep(0.0, 0.7, all));
  }
  float lum = uType == 9 || uType > 10 ? 0.75 + 0.5 * r2.z : 0.20 + 2.5 * r2.z * r2.z * r2.z * r2.z + 0.42 * r2.z;
  vC = col * gain * env * gut * shape * lum;

  float px = uW > 0.0 ? wide * uCam.z / w0.z * uRes.y : uPt * uRes.y;
  float sig = max(px, 0.55 * max(uPt * uRes.y, 1.0));
  // how much of the light a thin trail keeps is settled at the standard size;
  // drawn smaller than that its strip is wider on screen, so it is dimmed
  float ps = px * uStd / uRes.y, ss = max(ps, 0.55);
  vC *= mix(1.0, ps / ss, 0.65) * pow(min(ss / uStd * uRes.y / sig, 1.0), 1.5);
  float thin = sig * mix(1.0, 0.25, pow(fr, 0.8));   // it tapers to a hair
  sig = max(thin, 0.42 * max(uPt * uRes.y, 1.0));
  vC *= mix(1.0, thin / sig, 0.8);
  float hw = sig * 2.6 + 0.5;
  vec2 P = p0 * uRes.y;
  float cp = row == 0 ? 1.0 : 0.0;
  if (uType != 9) {
    // a star flying at the camera, or one that hardly moves, has no visible tail:
    // draw it as a round dot, not as a strip folded over itself
    float s1 = max(s0 - tail, 0.0);
    vec3 h3 = path(s0, dead);
    vec2 hd = proj(h3) * uRes.y, ch = hd - proj(path(s1, age - s1)) * uRes.y;
    float sg = max(wide * uCam.z / h3.z * uRes.y * 0.8, 0.55 * max(uPt * uRes.y, 1.0)), h0 = sg * 2.6 + 0.5;
    float cl = length(ch), dt = 1.0 - smoothstep(0.3, 1.5, cl / h0);
    if (uType == 11) dt = 1.0;                 // flitter is always a point
    if (dt > 0.0) {
      float st = min(dt * 4.0, 1.0);      // first straighten the strip, then draw it in
      vec2 to = mix(tg, cl > 1e-3 ? ch / cl : vec2(0.0, 1.0), st);
      tg = dot(to, to) > 1e-4 ? normalize(to) : tg;
      P = mix(P, hd - ch * fr * (1.0 - dt), st);
      sig = mix(sig, sg, st);
      hw = mix(hw, h0, st);
      vC *= mix(1.0, 0.75 / shape, dt);
      if (row == int(uSegs) + 1) cp = -dt;
    }
  }
  P += tg * hw * cp;
  vS = tl / 0.012 * uRes.y / 46.0 / sig;
  P += vec2(-tg.y, tg.x) * sd * hw;
  vP = vec4(sd * hw / sig, cp * hw / sig, s, lag);
  vR = vec4(r2.y * 64.0, glit, uType == 9 || uType == 2 || uType == 4 ? 0.06 : 0.24, 1.0 / max(life, 0.1));
  vec2 ndc = vec2(P.x / uRes.x, P.y / uRes.y + ${HOR.toFixed(3)} - 0.5) * 2.0;
  if (dead > 1.6 || env < 0.004 || w0.z < 2.0) ndc = vec2(3.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

// the comet's tail: a ribbon worked out in _ribbon()
const TAIL_VERT = `${HEAD}
layout(location = 0) in vec4 aPlace;    // position, place across the ribbon
layout(location = 1) in vec3 aLight;
out vec3 vC;
out vec4 vP;
out float vS;
flat out vec4 vR;
void main() {
  vC = aLight;
  vP = vec4(aPlace.zw, 0.0, 0.0);
  vS = 1.0;
  vR = vec4(0.0, 0.0, 0.35, 0.0);
  gl_Position = vec4(aPlace.xy, 0.0, 1.0);
}`;

const STAR_FRAG = `${HEAD}
in vec3 vC;
in vec4 vP;
in float vS;
flat in vec4 vR;
uniform float uQ;
out vec4 o;
float h1(uint x) {
  x = x * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return float((x >> 22u) ^ x) / 4294967295.0;
}
// one round spark per slot, off the centre line; R = slot length in trail widths
float spark(float rate, float R) {
  float u = max(vP.z, 0.0) * rate + vR.x, k = floor(u);
  float h = h1(uint(k) + uint(vR.x * 1000.0) * 64u), h2 = fract(h * 57.31), h3 = fract(h * 913.7);
  float tw = 0.45 + 0.55 * sin(vP.w * (22.0 + 26.0 * h) + h2 * 40.0);
  vec2 d = vec2(vP.x - (h3 - 0.5) * 1.7, (u - k - 0.5) * R / max(0.9, 0.22 * R));
  float edge = (1.0 - smoothstep(0.36, 0.5, abs(u - k - 0.5)));
  return 6.5 * h * h * h * max(tw, 0.0) * exp(-d.x * d.x * 1.5 - d.y * d.y * 1.2) * edge;
}
void main() {
  float r2 = vP.x * vP.x + vP.y * vP.y;
  float a = exp(-r2 * 0.72) * smoothstep(0.0, 0.55, 1.0 - r2 / 6.76);   // nothing left at the edge of the strip
  vec3 c = vC;
  if (vR.y > 0.5) {
    // sparks: one per slot of shedding time, each with its own burn
    float u = max(vP.z, 0.0) * 46.0 + vR.x;
    float k = floor(u), f = u - k;
    float h = h1(uint(k) + uint(vR.x * 1000.0) * 64u);
    float h2 = fract(h * 57.31);
    float burn = exp(-vP.w * (0.7 + 3.2 * h2));
    float tw = 0.45 + 0.55 * sin(vP.w * (22.0 + 26.0 * h) + h2 * 40.0);
    float dotp = smoothstep(0.0, 0.25, f) * (1.0 - smoothstep(0.55, 1.0, f));
    float lone = 0.25 + 0.75 * smoothstep(0.02, 0.30, vP.w);
    float sp = 2.7 * h * h * h * dotp * max(tw, 0.0) * 1.7;
    if (uQ > 1.0) {
      // where the star was slow its sparks crowd into bars: use fewer slots
      float R = vS;
      float g = R > 2.4 ? 0.0 : spark(46.0 / 3.0, R * 3.0);
      if (R < 0.8) g = mix(spark(46.0 / 9.0, R * 9.0), g, smoothstep(0.3, 0.8, R));
      if (R > 0.9) g = mix(g, spark(46.0, R), smoothstep(0.9, 2.4, R));
      sp = mix(sp, g * exp(-vP.y * vP.y * 0.72) / max(a, 0.02), min(uQ - 1.0, 1.0));
    }
    c *= mix(1.0, sp, lone) * burn;
    c = mix(c, c * vec3(1.05, 0.52, 0.26), min(vP.w * 1.7, 0.85));
  }
  // the hottest part of a trail burns out towards white on the film
  o = vec4(max(mix(c, vec3(dot(c, vec3(0.35, 0.5, 0.15))) * vec3(1.05, 1.0, 0.92), vR.z * a * a * a) * a, 0.0), 0.0);
}`;

// water, barges, tone
const POST_FRAG = `${FRAG}${LIT}
uniform vec2 uRes;
uniform sampler2D uScene, uNoise;
uniform vec4 uWave, uWave2;
uniform vec3 uAmb, uAmbL, uAmbR, uCam;
uniform vec2 uSlam[3];    // age, strength of the last kicks
uniform sampler2D uForeAC, uForeAL, uForeBC, uForeBL;   // left and right foreground: night, response
uniform vec2 uHasF;
uniform vec3 uGold;
uniform vec2 uSide;        // how far in from the edges they stand
uniform float uFore, uPan;   // size of the foreground on this shape of display
uniform vec4 uBarge[${BARGES}];
uniform int uBn;
uniform vec2 uJet;
uniform float uLod, uNl, uTaps;   // uLod: log2 of the size drawn over the standard size
uniform float uPt;        // the size of a standard pixel: points of light keep it at any resolution
uniform float uDim;       // drawn smaller than standard they come out larger, so dimmer
vec3 tone(vec3 c) {
  c = max(c, 0.0) * 1.7;
  float m = max(c.r, max(c.g, c.b));
  c *= m / (m + 0.075);                       // a toe: night stays night
  m = max(c.r, max(c.g, c.b));
  // hue-preserving shoulder, bleeding to white only when really hot
  vec3 k = c / (1.0 + m) * 1.12;
  vec3 q = 1.0 - exp(-c);
  c = mix(k, q, 0.20);
  float l = dot(c, vec3(0.25, 0.60, 0.15));
  c = max(mix(vec3(l), c, 1.16), 0.0);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.15));
  return mix(c, c * c * (3.0 - 2.0 * c), 0.42);
}
// the plates at the edges of the frame; b = their window on the scene
const vec4 BL = vec4(${FORE_L}), BR = vec4(${FORE_R});
vec3 fL, fC, fR;
bool weighed = false;
vec4 plate(sampler2D c, sampler2D l, float wide, vec4 b, vec2 q) {
  float lod0 = log2(1870.0 / (uRes.y * uFore)) - 0.4, lod = max(lod0, 0.0);   // 1870 texels to the frame height
  vec2 u = (q - b.xz) / (b.yw - b.xz);
  if (u.x <= 0.0 || u.x >= 1.0 || u.y <= 0.0 || u.y >= 1.0) return vec4(0.0);
  vec4 r = textureLod(l, u, max(lod0 + shy(l, wide), 0.0));
  if (r.a < 0.004) return vec4(0.0);
  if (!weighed) {                             // the lights, only where something stands
    shells(vUv, 1.0, fL, fC, fR);
    fC += uGold * 0.5;
    weighed = true;
  }
  r.rgb *= r.rgb;
  return vec4(dec(textureLod(c, vec2(u.x, 1.0 - u.y), lod).rgb) + (fL * r.r + fC * r.g + fR * r.b) * 1.35, r.a);
}
void main() {
  float asp = uRes.x / uRes.y, aa = 1.0 / uRes.y;
  vec3 col = textureLod(uScene, vUv, 0.0).rgb;
  // where this pixel falls on the two foreground plates, and their waterlines
  vec2 qa = vec2(((vUv.x - 0.5) * asp + asp * 0.5) / uFore - uSide.x + uPan * 1.28, (vUv.y - HOR) / uFore);
  vec2 qb = vec2(((vUv.x - 0.5) * asp - asp * 0.5) / uFore + uSide.y + uPan * 1.28, qa.y);
  float wa = ${WATER_L}, wb = ${WATER_R};
  bool inA = uHasF.x > 0.0 && qa.x < BL.y, inB = uHasF.y > 0.0 && qb.x > BR.x;
  float d = HOR - vUv.y;
  float x = (vUv.x - 0.5) * asp;
  if (d > 0.0) {
    float dd = d + 0.0012;
    float Z = uCam.y * uCam.z / dd;
    vec2 w = vec2(x * Z / uCam.z + uCam.x, Z);
    // no wave finer than two or three pixels: what is lost there goes into the fan of taps
    float lod = log2(max(Z * aa / dd * 17.4, 1.0)) + 0.9 - 0.5 * tier(2.0) + uNl + 0.7 * uLod;
    // gusts: ruffled patches and oily calm ones, drawn out across the view
    vec4 swell = textureLod(uNoise, w * vec2(0.0062, 0.0140) + uWave.xy * 0.5, max(lod - 1.4, 0.0));
    float gust = smoothstep(0.34, 0.64, swell.r), rough = mix(0.55, 1.15, gust);
    vec2 s0 = swell.ba - 0.5;
    vec2 s1 = textureLod(uNoise, w * vec2(0.017, 0.038) + uWave.xy, max(lod, 0.0)).ba - 0.5;
    vec2 s2 = textureLod(uNoise, w * vec2(0.052, 0.101) + uWave.zw, max(lod + 1.7, 0.0)).ba - 0.5;
    vec2 s3 = textureLod(uNoise, w.yx * vec2(0.245, 0.140) + uWave2.xy, max(lod + 3.1, 0.0)).ab - 0.5;
    vec2 s = s0 * 0.42 + (s1 * 0.70 + s2 * 0.46 + s3 * 0.26) * rough;
    if (uQ > 1.0) {                                    // capillary ripples near the camera
      float near = (1.0 - smoothstep(18.0, 70.0, Z)) * rough;
      if (near > 0.0) {
        s += tier(2.0) * near * 0.34 * (textureLod(uNoise, w * vec2(0.36, 0.52) + uWave2.yx, max(lod + 3.9, 0.0)).ba - 0.5);
        s += tier(3.0) * near * 0.30 * (textureLod(uNoise, w.yx * vec2(1.07, 0.80) - uWave.wz, max(lod + 4.9, 0.0)).ab - 0.5);
      }
    }
    // a wave only shows its near face at a grazing angle
    float far = smoothstep(14.0, 120.0, Z);
    float dy = s.y * mix(0.62, 0.34, far);
    // a kick buckles the whole reflection, from the barges to the camera
    for (int i = 0; i < 3; i++) {
      if (uSlam[i].y <= 0.0) continue;
      float front = 125.0 - 190.0 * uSlam[i].x, u = (Z - front) / (5.0 + 0.10 * max(front, 0.0));
      dy += uSlam[i].y * 0.10 * exp(-u * u) * exp(-3.0 * uSlam[i].x);
    }
    float dx = s.x * (0.10 + 0.55 * d);
    float e0 = d * (1.0 + 2.1 * d);
    float spread = (0.012 + 0.058 * smoothstep(0.0, 0.10, d)) * mix(0.75, 1.15, gust);
    vec3 r = vec3(0.0);
    float ws = 0.0, scat = 0.16 * smoothstep(0.03, 0.26, d);
    for (int i = 0; i < 18; i++) {
      if (float(i) >= uTaps) break;
      float f = (float(i) + 0.5) / uTaps * 6.0 - 2.5;
      float e = abs(e0 + dy + f * spread) + 0.002;
      float wt = exp(-f * f * 0.16);
      float side = fract(float(i) * 0.618 + 0.3) - 0.5;   // facets lean sideways too
      vec2 u = vec2(vUv.x + (dx * (1.0 + 0.25 * f) + side * scat) / asp, HOR + min(e, 0.725));
      u.x = u.x < 0.0 ? -u.x : (u.x > 1.0 ? 2.0 - u.x : u.x);
      r += min(textureLod(uScene, u, 1.3 + 1.9 * smoothstep(0.03, 0.22, d) + uLod).rgb, vec3(9.0)) * wt;
      ws += wt;
    }
    r /= ws;
    // what hangs high is seen by scattered facets only: a broken shimmer, never a slab
    float open1 = smoothstep(0.05, 0.20, d), hi = max(r.r, max(r.g, r.b));
    r *= mix(1.0, (0.62 + 1.75 * smoothstep(-0.10, 0.17, s.y + 0.6 * s.x)) / (1.0 + 0.20 * hi), open1);
    float cs = clamp(d * 1.5 + s.y * 0.5, 0.0, 1.0);
    float F = 0.10 + 0.90 * pow(1.0 - cs, 4.0);
    vec3 amb = mix(uAmbL, uAmbR, vUv.x);
    vec3 body = vec3(0.004, 0.009, 0.022) + amb * vec3(0.030, 0.045, 0.06) * (1.0 + 2.5 * s.x + 2.0 * s.y);
    vec3 wat = max(body, 0.0) + r * F * 1.15;
    // the far shore's dark edge
    wat *= 1.0 - 0.55 * exp(-d * 700.0);
    // the near boats and the mole stand on their own reflections
    if (inA && qa.y < wa) {
      vec4 f = plate(uForeAC, uForeAL, 1071.0, BL, vec2(qa.x + dx * 0.35, 2.0 * wa - qa.y + dy * 0.22));
      wat = mix(wat, f.rgb * 0.34 + body * 0.6, f.a * uHasF.x * 0.86);
    }
    if (inB && qb.y < wb) {
      vec4 f = plate(uForeBC, uForeBL, 1268.0, BR, vec2(qb.x + dx * 0.35, 2.0 * wb - qb.y + dy * 0.22));
      wat = mix(wat, f.rgb * 0.34 + body * 0.6, f.a * uHasF.y * 0.86);
    }
    // barges: a low hull, racks of mortars, a deckhouse, a lamp; the fountains light their decks
    if (d > 0.004 && d < 0.045) for (int i = 0; i < uBn; i++) {
      vec4 B = uBarge[i];
      float k = B.y / uCam.z, turn = i % 2 == 0 ? 1.0 : -1.0, fi = float(i);
      vec2 b = vec2((x * k + uCam.x - B.x) * turn, (uCam.y * uCam.z / B.y - d) * k);
      float hw = 2.9 + 0.9 * fract(fi * 0.618);
      if (abs(b.x) > hw + 1.5 || b.y < -2.2 || b.y > 3.2) continue;
      float ba = aa * k, bp = uPt * k;
      #define BOX(c, h) (clamp(((h).x - abs(b.x - (c).x)) / ba + 0.5, 0.0, 1.0) * clamp(((h).y - abs(b.y - (c).y)) / ba + 0.5, 0.0, 1.0))
      float hull = clamp((hw + min(b.y, 0.4) * 0.9 - abs(b.x)) / ba + 0.5, 0.0, 1.0) * clamp((0.60 + 0.12 * smoothstep(hw * 0.7, hw, abs(b.x)) - b.y) / ba + 0.5, 0.0, 1.0) * clamp((b.y + 0.05) / ba + 0.5, 0.0, 1.0);
      float tube = fract(b.x * 2.7), tall = 1.05 + 0.34 * step(0.5, fract(b.x * 0.36 + fi * 0.37));
      float rack = step(-hw * 0.80, b.x) * step(b.x, hw * 0.42) * clamp((tall - b.y) / ba + 0.5, 0.0, 1.0) * step(0.5, b.y) * mix(1.0, smoothstep(0.05, 0.25, min(tube, 1.0 - tube)), smoothstep(0.75, 0.95, b.y) * clamp(0.12 / ba, 0.0, 1.0));
      vec2 cc = vec2(hw * 0.70, 1.15);
      float cabin = BOX(cc, vec2(0.62, 0.62)), roof = BOX(cc + vec2(0.0, 0.68), vec2(0.76, 0.08)), mast = BOX(cc + vec2(0.35, 1.25), vec2(0.035 + ba * 0.3, 0.6));
      float pane = BOX(cc + vec2(-0.05, 0.16), vec2(0.36, 0.17));
      float shade = exp(-max(-b.y, 0.0) * 0.9) * clamp((hw - abs(b.x)) / 0.8, 0.0, 1.0) * step(b.y, 0.0);
      wat *= 1.0 - 0.6 * shade;
      vec3 fire = vec3(1.0, 0.44, 0.13) * uJet.x * (0.35 + 0.9 * exp(-b.x * b.x * 0.7)) + amb * 0.30;
      wat = mix(wat, vec3(0.0045, 0.0052, 0.007) + fire * (0.03 + 0.24 * smoothstep(0.40, 0.60, b.y)) + r * 0.05 * (1.0 - b.y), hull);
      wat = mix(wat, vec3(0.004) + fire * 0.20 * smoothstep(0.55, 1.25, b.y), rack);
      wat = mix(wat, vec3(0.011, 0.012, 0.015) + fire * 0.16, max(cabin, max(roof, mast)));
      wat += vec3(1.0, 0.58, 0.26) * pane * 0.55;
      vec2 l = b - cc - vec2(0.35, 1.9);
      wat += vec3(1.0, 0.62, 0.30) * exp(-dot(l, l) / (bp * bp * 0.8)) * uDim * 0.7;
    }
    col = wat + col;
  }
  // wide halation around the brightest breaks
  vec2 ge = exp2(3.5 + uLod) / uRes;                   // so coarse a mip shows its texels as boxes
  vec3 hint = d <= 0.0 ? textureLod(uScene, vUv, 5.7 + uLod).rgb : vec3(0.0);
  float lit = smoothstep(0.02, 0.05, max(hint.r, max(hint.g, hint.b)));
  if (lit > 0.0) {       // a ring of taps rounds them off; most of the sky needs none
    vec3 g = textureLod(uScene, vUv, 3.7 + uLod).rgb * 2.0;
    int n = uQ > 1.0 ? 8 : 4;                          // few taps: one square on its corner
    for (int i = 0; i < n; i++) {
      float an = float(i) * 6.2831853 / float(n) + 0.39, far1 = n == 4 ? 1.0 : i % 2 == 0 ? 0.75 : 1.4;
      g += textureLod(uScene, vUv + ge * far1 * vec2(cos(an), sin(an)), 3.7 + uLod).rgb * (8.0 / float(n));
    }
    col += max(g * 0.1 - 0.10, 0.0) * 0.05 * lit;
  }
  if (inA) { vec4 f = plate(uForeAC, uForeAL, 1071.0, BL, qa); col = mix(col, f.rgb, f.a * uHasF.x); }
  if (inB) { vec4 f = plate(uForeBC, uForeBL, 1268.0, BR, qb); col = mix(col, f.rgb, f.a * uHasF.y); }
  // the night is all slow gradients: dither away the 8-bit steps
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(tone(col) + n * tier(2.0) / 255.0, 1.0);
}`;

// Colour programmes: [stars, second colour, pistil], linear. Real chemistry:
// strontium, barium, copper, sodium, charcoal gold, titanium silver.
const GOLD = [1.0, 0.37, 0.065];
const SILVER = [0.85, 0.92, 1.0];
const SHOWS = [
  [GOLD, [0.07, 0.42, 1.0], [1.0, 0.10, 0.12]],               // gold, copper blue, strontium
  [[1.0, 0.07, 0.10], GOLD, SILVER],                          // strontium, gold, silver
  [[0.10, 0.36, 1.0], [0.20, 0.66, 0.86], SILVER],            // copper blue, aqua
  [[1.0, 0.13, 0.50], [0.22, 0.30, 1.0], GOLD],               // magenta, cobalt
  [[0.12, 0.95, 0.34], GOLD, [0.65, 0.35, 1.0]],              // barium, gold, lilac
  [[1.0, 0.30, 0.05], [0.16, 0.58, 1.0], [1.0, 0.85, 0.55]],  // amber, cyan
];

// k drag, g gravity, life, tail, width, stars, segments, glitter, sink, gain
const KIND = [
  { k: 1.9, g: 4.6, life: 2.5, tail: 0.46, w: 0.072, n: 760, seg: 6, glit: 0, sink: 0, gain: 4.6 },
  { k: 1.5, g: 4.8, life: 2.8, tail: 1.45, w: 0.063, n: 530, seg: 8, glit: 1, sink: 1.3, gain: 3.7 },
  { k: 1.25, g: 6.4, life: 4.2, tail: 2.3, w: 0.068, n: 540, seg: 11, glit: 1, sink: 1.5, gain: 4.2 },
  { k: 1.7, g: 6.6, life: 3.9, tail: 2.2, w: 0.062, n: 560, seg: 11, glit: 1, sink: 1.9, gain: 4.2 },
  { k: 1.5, g: 12.0, life: 2.9, tail: 2.2, w: 0.066, n: 546, seg: 11, glit: 1, sink: 1.4, gain: 4.2 },
  { k: 1.9, g: 4.4, life: 2.4, tail: 0.42, w: 0.074, n: 780, seg: 6, glit: 0, sink: 0, gain: 4.5 },
  { k: 1.8, g: 4.2, life: 2.8, tail: 0.10, w: 0.066, n: 800, seg: 3, glit: 0, sink: 0, gain: 4.4 },
  { k: 1.8, g: 4.0, life: 2.4, tail: 0.30, w: 0.072, n: 1000, seg: 5, glit: 0, sink: 0, gain: 4.0 },
  { k: 1, g: 0, life: 1, tail: 0.85, w: 0.050, n: 40, seg: 10, glit: 1, sink: 2.2, gain: 1.25 },
  { k: 1, g: 0, life: 1, tail: 0.13, w: 0.052, n: 3300, seg: 3, glit: 0, sink: 0, gain: 1.95 },
  { k: 1.3, g: 9.0, life: 1.3, tail: 0.40, w: 0.085, n: 70, seg: 7, glit: 1, sink: 1.2, gain: 5.0 },
  { k: 3, g: 1.0, life: 0.16, tail: 0.03, w: 0.085, n: 80, seg: 2, glit: 0, sink: 0, gain: 11 },
  { k: 1.1, g: 3.2, life: 1.7, tail: 1.86, w: 0.045, n: 170, seg: 3, glit: 0, sink: 1.8, gain: 2.6 },
  { k: 1, g: 0, life: 0.05, tail: 0.01, w: 1.1, n: 1, seg: 2, glit: 0, sink: 0, gain: 1.0 },
  { k: 1, g: 0, life: 1, tail: 1.86, w: 0.24, n: 1, seg: 90, glit: 0, sink: 0, gain: 3.8 },
];

// Where the barges lie, left to right: x over half the frame, distance, height and
// kind of their fountain: 0 column, 1 V, 2 fan, 3 trident. Moored as they came, not in rank
const BAY = [[-0.87, 172, 0.62, 0], [-0.72, 122, 0.90, 2], [-0.475, 180, 1.30, 0], [-0.385, 106, 0.92, 1], [-0.17, 158, 0.60, 0], [0.03, 100, 1.22, 3],
  [0.135, 166, 1.22, 0], [0.335, 114, 0.80, 2], [0.475, 176, 1.45, 0], [0.735, 128, 0.98, 1], [0.93, 178, 0.70, 0]];
const NARROWS = [[-0.88, 168, 0.70, 0], [-0.58, 120, 0.88, 2], [-0.20, 172, 1.35, 0], [0.03, 104, 1.12, 3], [0.36, 160, 0.62, 0], [0.60, 122, 1.00, 1], [0.91, 174, 0.90, 0]];
const PEN_Z = 118;                    // how far away the comet flies
const CEIL = 0.6;                     // the most light many bursts together throw on the scene
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);

export class HarborFireworks {
  constructor() {
    this.name = 'Harbour Fireworks';
    this.fx = { bloom: 0.42, threshold: 0.52, knee: 0.25, vignette: 0.14, grain: 0, sharpen: 0 };
    this.live = [];        // rockets, shells and mines in the air
    this.puffs = [];       // smoke left behind
    this.uLit = new Float32Array(LIGHTS * 4);
    this.uLitC = new Float32Array(LIGHTS * 3);
    this.uPuff = new Float32Array(PUFFS * 4);
    this.uPuffS = new Float32Array(PUFFS);
    this.amb = [0, 0, 0, 0, 0, 0];
    this.camX = 0;
    this.ph = { fountain: 0, tw: 0, pan: 0, d: [0.1, 0.4, 0.2, 0.7], w: [0, 0, 0, 0, 0, 0] };
    this.kicks = 0;
    this.sinceKick = 99;
    this.sinceOpen = 9;
    this.sinceDrop = 99;
    this.idle = 0.3;
    this.blade = 0;
    this.slam = new Float32Array(6);
    this.slamAt = 0;
    this.jet = [0, 0.2];
    this.uBarge = new Float32Array(BARGES * 4);
    this.high = 0;
    this.pen = { x: 0.1, y: 0.4, on: 0, flare: 0, t: 0, down: false };
    this.tune = new Float32Array(TUNE * 4);
    this.even = new Float32Array(TUNE * 4);
    this.tail = new Float32Array((KIND[14].seg + 2) * 2 * 7);
    this.show = 0;
    this.serial = 1;
    this.qx = 0.37;
    this.bank = 0.55;
    this.act = 0;
    this.asp = 16 / 9;
    this.has = {};         // plates: 0..1, faded in as they arrive
    this.plates = {};
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pNoise ||= this.gl.program(NOISE_FRAG);
    this.pSmoke ||= this.gl.program(SMOKE_FRAG);
    this.pSky ||= this.gl.program(SKY_FRAG);
    this.pStar ||= this.gl.program(STAR_FRAG, STAR_VERT);
    this.pTail ||= this.gl.program(STAR_FRAG, TAIL_VERT);
    this.pPost ||= this.gl.program(POST_FRAG);
    this.pLight ||= this.gl.program(LIGHT_FRAG);
    this.pPack ||= this.gl.program(PACK_FRAG);
    this._load();
  }

  /** Fetch the plates, then decode them off the main thread, no more than ROOM
   *  bytes waiting at a time: a phone closes a page that holds them all.
   *  draw() uploads one picture per frame. */
  async _load() {
    if (this.queue) return;
    const queue = this.queue = [];
    queue.held = 0;
    const files = [...new Set(Object.values(PLATES).map((p) => p.file))].map((file) => {
      const got = fetch(`assets/scenes/${PHONE && SMALL.has(file) ? file.replace('.', '-s.') : file}?v=14`)
        .then((r) => (r.ok ? r.blob() : null)).catch(() => null);
      return [file, got];
    });
    for (const [file, got] of files) {
      const blob = await got;
      while (this.queue === queue && queue.held > ROOM) await new Promise((r) => { queue.room = r; });
      if (this.queue !== queue) return;                       // released meanwhile
      const img = blob && await createImageBitmap(blob).catch(() => null);
      if (!img) continue;                                     // the scene plays without it
      if (this.queue !== queue) { img.close(); return; }
      queue.held += img.width * img.height * 4;
      queue.push([file, img]);
    }
  }

  /** Every plate made from the next picture, which is then let go. */
  _upload(k, gl) {
    const queue = this.queue, [file, img] = queue.shift();
    queue.held -= img.width * img.height * 4;
    for (const name in PLATES) if (PLATES[name].file === file) this._plate(k, gl, name, img);
    img.close();
    queue.room?.();
  }

  _plate(k, gl, name, img) {
    const p = PLATES[name];
    const tex = gl.createTexture(), set = (a, v) => gl.texParameteri(gl.TEXTURE_2D, a, v);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!p.tiles) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
      this.plates[name] = { tex, W: img.width, H: img.height };
      set(gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this._mip(this.plates[name]);
      return;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    set(gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    set(gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const t = this.plates[name] = k.target(img.width, img.height / p.tiles, { format: 'rgba8' });
    k.pass(this.pPack, { uSrc: tex, uTile: p.use, uTiles: p.tiles }, t);
    this._mip(t);
    gl.deleteTexture(tex);
  }

  release() {
    if (!this.gl?.ok) return;
    for (const t of Object.values(this.plates)) t.fbo ? this.gl.free(t) : this.gl.gl.deleteTexture(t.tex);
    this.plates = {};
    this.has = {};
    const queue = this.queue;
    queue?.forEach(([, img]) => img.close());
    this.queue = null;       // fetched again, from the cache, next time
    queue?.room?.();         // a loader waiting for room sees that and stops
    this.q = undefined;
    this.strip = 0;
    for (const n of ['noise', 'bake', 'smoke', 'scene', 'none', 'light']) {
      this.gl.free(this[n]);
      this[n] = null;
    }
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pNoise, this.pSmoke, this.pSky, this.pStar, this.pTail, this.pPost, this.pPack, this.pLight)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#070818');
      g.addColorStop(0.72, '#2a1636');
      g.addColorStop(0.74, '#080a16');
      g.addColorStop(1, '#05070f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    const gl = k.gl;
    k.begin(w, h, BUDGET);
    if (!this.noise) {
      this.noise = k.target(512, 512, { wrap: 'repeat' });
      k.pass(this.pNoise, {}, this.noise);
      this._mip(this.noise);
    }
    if (this.queue.length) this._upload(k, gl);
    this.none ||= k.target(2, 2, { format: 'rgba8' });
    // a new tier fades in over about a second
    const d = k.detail;
    this.q = this.q === undefined ? d : this.q + Math.max(-dt * 1.6, Math.min(dt * 1.6, d - this.q));
    if (d >= 2 && this.noise.W < FINE) this._refine(k, gl);
    if (!this.scene || this.scene.W !== k.W || this.scene.H !== k.H) {
      k.free(this.scene);
      k.free(this.smoke);
      this.scene = k.target(k.W, k.H);
      this.smoke = k.target(Math.max(2, Math.ceil(k.W / 2)), Math.max(2, Math.ceil(k.H / 2)));
      this._mip(this.scene);
    }
    this.asp = k.W / k.H;
    const U = this._simulate(audio, dt);
    // the standard size on this display; w and h shrink with the lowest tiers
    const full = h / Math.min(1, qualityUsed().scale || 1);
    const std = full * Math.sqrt(Math.min(1, BUDGET / (w / h * full * full)));
    U.uQ = this.q;
    U.uStd = std;
    U.uPt = 1 / Math.min(k.H, std);
    U.uDim = Math.min(1, k.H / std) ** 1.7;
    U.uLod = Math.max(0, Math.log2(k.H / std));
    U.uNl = Math.log2(this.noise.W / 512);
    U.uTaps = this.q < 1 ? Math.round(4 + 2 * this.q) : Math.round(6 * this.q);

    const P = this.plates;
    for (const n in PLATES) U[`u${n[0].toUpperCase()}${n.slice(1)}`] = P[n] || this.none;
    const has = (n, ...need) => (this.has[n] = need.every((x) => P[x]) ? Math.min(1, (this.has[n] || 0) + dt * 1.4) : 0);
    U.uHas = [has('sky', 'skyL', 'skyM'), has('far', 'farC', 'farL'), has('town', 'townC', 'townL', 'townA'), 0.11 * Math.sin(this.ph.tw * 0.011)];
    U.uHasF = [has('a', 'foreAC', 'foreAL'), has('b', 'foreBC', 'foreBL')];
    // a tall screen shows the town from a little further off
    const wide = clamp01((this.asp - 0.6) / 0.9);
    U.uZoom = [Math.max(mix(0.72, 1, wide), this.asp / 2), mix(-0.265, -0.055, wide), Math.max(mix(0.90, 1, wide), this.asp / 2)];
    U.uFore = mix(0.62, 1, wide);
    U.uSide = [mix(0.81, 0.889, wide), mix(0.74, 0.889, wide)];
    U.uSmk = mix(0.6, 1, wide);

    this.light ||= k.target(GRID[0] * 2, GRID[1] * 3);
    U.uAsp = this.asp;
    k.pass(this.pLight, U, this.light);
    U.uLight = this.light;
    k.pass(this.pSmoke, U, this.smoke);
    U.uSmoke = this.smoke;
    k.pass(this.pSky, U, this.scene);
    this._stars(k, gl, U);
    this._mip(this.scene);
    U.uScene = this.scene;
    k.pass(this.pPost, U, null);
    this._frame(ctx, k, w, h);
  }

  /** Show a little less than was drawn: a slow push in and back, rising and
   *  settling. It costs nothing and keeps the edges of the plates out of view. */
  _frame(ctx, k, w, h) {
    const a = this.ph.pan, zoom = 1.045 + 0.035 * (0.5 - 0.5 * Math.cos(2 * a + 0.6));
    const sw = k.W / zoom, sh = k.H / zoom;
    const x = (k.W - sw) * 0.5, y = (k.H - sh) * (0.5 - 0.42 * Math.sin(a + 1.1));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(k.canvas, x, y, sw, sh, 0, 0, w, h);
  }

  /** Bake the finer noise tile a strip per frame, then swap it in. */
  _refine(k, gl) {
    const N = 16, y = this.strip || 0;
    this.bake ||= k.target(FINE, FINE, { wrap: 'repeat' });
    if (y < N) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, (y * FINE) / N, FINE, FINE / N);
      k.pass(this.pNoise, {}, this.bake);
      gl.disable(gl.SCISSOR_TEST);
      this.strip = y + 1;
      return;
    }
    this._mip(this.bake);
    k.free(this.noise);
    this.noise = this.bake;
    this.bake = null;
    this.strip = 0;
  }

  _mip(t) {
    const gl = this.gl.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  _stars(k, gl, U) {
    const p = this.pStar;
    k.use(p, { uCam: U.uCam, uJet: U.uJet, uBarge: this.uBarge, uTune: this._even(), uFC: U.uFC, uWind: 0.55, uPt: U.uPt, uStd: U.uStd, uQ: this.q }, this.scene);
    gl.bindVertexArray(k.h.vao);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    const u = p.u;
    if (u.uBn) gl.uniform1i(u.uBn.loc, this.bay.length);
    const f = (n, v) => u[n] && gl.uniform1f(u[n].loc, v);
    const v3 = (n, v) => u[n] && gl.uniform3fv(u[n].loc, v);
    const one = (s) => {
      const K = KIND[s.type];
      let n = s.n || K.n, gain = (s.gain || 1) * K.gain, from = 1e9, fade = 1;
      if (s.type === 9) {
        // the fountains never stop, so theirs come and go gradually
        const lo = Math.max(0, Math.min(2, Math.ceil(this.q) - 1));
        from = Math.round(K.n * FOUNTAIN[lo]);
        n = Math.round(K.n * FOUNTAIN[lo + 1]);
        fade = Math.max(0, this.q - lo);
        gain /= Math.sqrt((from + (n - from) * fade) / K.n);
      }
      const seg = K.seg * (k.detail >= 3 ? 2 : 1);
      gl.uniform1i(u.uType.loc, s.type);
      gl.uniform1i(u.uSegs.loc, seg);
      f('uKnots', K.seg);
      gl.uniform2f(u.uExtra.loc, from, fade);
      gl.uniform1i(u.uCount.loc, n);
      gl.uniform1ui(u.uSeed.loc, s.seed);
      v3('uPos', s.pos); v3('uEnd', s.end || [0, 0, 0]);
      v3('uA', s.a); v3('uB', s.b); v3('uC', s.c);
      f('uAge', s.age); f('uR', s.R || 0); f('uK', K.k); f('uG', K.g);
      f('uLife', s.life); f('uTail', s.tail || K.tail); f('uW', s.w || K.w); f('uGain', gain);
      f('uGlit', s.glit ?? K.glit); f('uSink', K.sink);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (seg + 2) * 2, n);
    };
    one({ type: 9, seed: 5, pos: [0, 0, BARGE_Z], a: [1.0, 0.52, 0.18], b: GOLD, c: GOLD, age: this.ph.fountain, life: 1 });
    for (const s of this.live) one(s);
    if (this.trail) {
      const at = { pos: [CAM_Y + 0.22 * PEN_Z, 0.18 * PEN_Z, PEN_Z], a: this.pal[0], b: this.pal[1], c: SILVER, age: this.ph.tw, gain: this.trail };
      one({ ...at, type: 12, seed: 9, life: KIND[12].life });
      const T = this.tune, on = T[3] * this.trail, high = clamp01((T[1] - at.pos[0]) / at.pos[1]);
      if (on > 0.01) {
        const c = mix3(at.a, at.b, high), dot = { type: 13, seed: 1, pos: [T[0], T[1], PEN_Z], b: GOLD, c: GOLD, age: 0.01, life: 9 };
        one({ ...dot, a: mix3(c, [1, 0.93, 0.8], 0.8), w: 0.36 + 0.16 * this.pen.flare, gain: on * (3.2 + 3 * this.pen.flare) });
        one({ ...dot, a: mix3(c, [1, 0.9, 0.75], 0.3), w: 1.5 + 0.9 * this.pen.flare, gain: on * (0.10 + 0.16 * this.pen.flare) });
      }
    }
    if (this.trail) this._ribbon(k, gl, U);
    gl.disable(gl.BLEND);
  }

  /** The path resampled at even steps of age, for the sparks. */
  _even() {
    const T = this.tune, E = this.even, step = KIND[12].tail / (TUNE - 1);
    for (let i = 0, j = 0; i < TUNE; i++) {
      const z = i * step;
      while (j < TUNE - 2 && T[j * 4 + 6] < z) j++;
      const a = j * 4, f = clamp01((z - T[a + 2]) / Math.max(T[a + 6] - T[a + 2], 1e-3));
      E[i * 4] = mix(T[a], T[a + 4], f);
      E[i * 4 + 1] = mix(T[a + 1], T[a + 5], f);
      E[i * 4 + 2] = z;
      E[i * 4 + 3] = Math.min(T[a + 3], T[a + 7]);
    }
    return E;
  }

  /** The comet's tail: one ribbon through the points it passed, smooth through each of them. */
  _ribbon(k, gl, U) {
    const K = KIND[14], T = this.tune, W = this.scene.W, H = this.scene.H, D = this.tail, scale = H / PEN_Z;
    const low = CAM_Y + 0.22 * PEN_Z, span = 0.18 * PEN_Z, least = Math.max(U.uPt * H, 1), gain = this.trail * K.gain;
    const at = (u) => {
      const j = Math.min(Math.floor(u), TUNE - 3), f = u - j, g = (n, c) => T[n * 4 + c];
      const curve = (c) => {
        const q = g(j, c), r = g(j + 1, c), p = j > 0 ? g(j - 1, c) : 2 * q - r, s = g(j + 2, c);
        return 0.5 * (2 * q + f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p))));
      };
      return [curve(0), curve(1), mix(g(j, 2), g(j + 1, 2), f), mix(g(j, 3), g(j + 1, 3), f)];
    };
    const rows = K.seg + 2;
    let n = 0;
    for (let row = 0; row < rows; row++) {
      const u = clamp01((row - 1) / K.seg) * (TUNE - 2), t = at(u), a = at(Math.max(u - 0.15, 0)), b = at(u + 0.15);
      let tx = (a[0] - b[0]) * scale, ty = (a[1] - b[1]) * scale;
      const l = Math.hypot(tx, ty);
      if (l > 3e-3) { tx /= l; ty /= l; } else { tx = 1; ty = 0; }
      const left = 1 - clamp01(t[2] / K.tail), want = K.w * scale * (0.14 + 0.86 * left * Math.sqrt(left)), sig = Math.max(want, 0.5 * least);
      const hue = clamp01((t[1] - low) / span), white = 0.12 + 0.68 * Math.exp(-t[2] * 7);
      const e = gain * t[3] * left * (0.26 + 0.74 * Math.exp(-t[2] * 2.2)) * want / sig;
      const hw = sig * 2.6 + 0.5, cp = row ? 0 : 1;
      for (const sd of [-1, 1]) {
        const x = (t[0] - U.uCam[0]) * scale + tx * hw * cp - ty * sd * hw, y = (t[1] - U.uCam[1]) * scale + ty * hw * cp + tx * sd * hw;
        D[n++] = (x / W) * 2;
        D[n++] = (y / H + HOR - 0.5) * 2;
        D[n++] = sd * hw / sig;
        D[n++] = cp * hw / sig;
        for (let c = 0; c < 3; c++) D[n++] = mix(mix(this.pal[0][c], this.pal[1][c], hue), [1, 0.90, 0.74][c], white) * e;
      }
    }
    if (!this.tailVao) {
      this.tailVao = gl.createVertexArray();
      this.tailBuf = gl.createBuffer();
      gl.bindVertexArray(this.tailVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tailBuf);
      gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    }
    k.use(this.pTail, { uQ: this.q }, this.scene);
    gl.bindVertexArray(this.tailVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tailBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, rows * 2);
    gl.bindVertexArray(k.h.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // ---- choreography -------------------------------------------------------

  /** Barge i, counted from the middle. */
  _barge(i) {
    const m = (this.bay.length - 1) / 2;
    return Math.max(0, Math.min(this.bay.length - 1, Math.round(i + m))) * 4;
  }

  /** The largest a shell can be and the place nearest to x, y where all of it is seen. */
  _fit(x, y, R) {
    const half = this.asp * 0.47;
    // on a tall screen shells are smaller, and no two in a row the same size, to leave room side by side
    R = Math.min(R, half * (this.asp < 1 ? 0.52 + 0.16 * fract(this.serial * 0.618) : 0.86), 0.28);
    const m = Math.max(0, half - R * 0.98 - 0.022);
    return [Math.max(-m, Math.min(m, x)), Math.min((this.asp < 1 ? 0.69 : 0.715) - R, y), R];
  }

  /** Send up a rocket with a shell; a kick opens it, or its own fuse after T if `fuse`. */
  _launch({ type, x, y, R, Z = 120, T = 1.6, gain = 1, fuse = false }) {
    if (this.live.length >= MAX_SHELLS) return;
    const s = this._colours();
    [x, y, R] = this._fit(x * this.asp * 0.5, y, R);
    const wx = x * Z + this.camX;               // in front of where the view is now
    const wy = CAM_Y + y * Z;
    const b = this._barge((x / this.asp) * 0.8 * (this.bay.length - 1)), B = this.uBarge;
    const hot = type === 2 || type === 3 || type === 4 ? GOLD : s[0];
    this.live.push({
      type: 8, seed: this.serial++, pos: [B[b], 1.3, B[b + 1]], end: [wx, wy, Z],
      a: [hot[0] * 0.5 + 0.5, hot[1] * 0.4 + 0.36, hot[2] * 0.4 + 0.14], b: GOLD, c: GOLD,
      age: 0, life: T, fuse, next: { type, R: R * Z, s, gain },
    });
  }

  _colours() {
    const o = [0, 0, 0, 1, 1, 2][Math.floor(Math.random() * 6)];
    // now and then a colour from another programme, as in any real display
    const p = Math.random() < 0.3 ? SHOWS[Math.floor(Math.random() * SHOWS.length)] : this.pal;
    return [0, 1, 2].map((i) => p[(i + o) % 3]);
  }

  /** A rocket ready to burst for the next kick. */
  _supply() {
    const n = ++this.kicks, r = Math.random;
    const type = n % 8 === 0 ? this._pick([2, 7]) : this._pick([0, 1, 1, 3, 4, 5, 6, 0]);
    const Z = 112 + r() * 34;
    const tall = this.asp < 1;
    const x = this._spot(), up = r();
    // a tall screen fills its sky by turns: left and right, low, high and between
    if (tall) this._launch({ type, x: (n % 2 ? -1 : 1) * (0.42 + 0.3 * Math.abs(x)), y: 0.29 + 0.27 * fract(n * 0.382 + 0.1) + 0.03 * up, R: 0.25, Z, T: this.climb });
    else this._launch({ type, x: x * 0.95, y: 0.37 + up * 0.15, R: 0.25, Z, T: this.climb });
  }

  /** A kick: the rocket that has climbed longest bursts where it is, now. */
  _burst(strength, size = 1) {
    let best = null;
    for (const s of this.live) {
      if (s.type === 8 && !s.gone && !s.fuse && s.age / s.life > 0.5 && (!best || s.age / s.life > best.age / best.life)) best = s;
    }
    const small = this.sinceOpen < 0.35 ? 0.65 * size : size;
    this.sinceOpen = 0;
    if (!best) {
      // none in the air yet: a low salute over one of the barges
      const i = this._barge(this._spot() * 0.34 * this.bay.length), Z = this.uBarge[i + 1];
      this._open({ end: [this.uBarge[i], CAM_Y + 0.17 * Z, Z], next: { type: 0, R: 0.16 * (0.7 + 0.3 * strength) * size * Z, s: this._colours(), gain: 1.1 } }, 0.6);
      return;
    }
    const q = best.age / best.life, Z = mix(best.pos[2], best.end[2], q);
    best.end = [mix(best.pos[0], best.end[0], q), Math.max(CAM_Y + 0.27 * Z, mix(best.pos[1], best.end[1], 1 - (1 - q) ** 2)), Z];
    const [x, y, R] = this._fit((best.end[0] - this.camX) / Z, (best.end[1] - CAM_Y) / Z, (0.18 + 0.12 * strength) * small * mix(0.82, 1.12, Math.random()));
    best.end[0] = mix(best.end[0], x * Z + this.camX, 0.8);
    best.end[1] = CAM_Y + y * Z;
    best.next.R = R * Z;
    best.life = best.age;                    // the trail stops here and burns out
    best.gone = true;
    this._open(best);
  }

  _open(r, stars = 1) {
    const { type, R, s, gain } = r.next;
    const K = KIND[type];
    const gold = type === 2 || type === 3 || type === 4;
    const size = Math.sqrt(R / 24);
    const more = STARS[this.gl.detail];
    const shell = {
      type, seed: this.serial++, pos: r.end, R, age: 0.06, gain: gain / Math.sqrt(more),
      life: K.life * mix(0.9, 1.12, Math.random()) * mix(0.85, 1.1, clamp01(size - 0.4)),
      n: Math.round(K.n * Math.min(1.7, Math.max(0.6, size * size)) * more * stars / 4) * 4,
      w: K.w * mix(1, size, 0.6) * r.end[2] / 120,
      a: type === 3 ? [1.0, 0.46, 0.13] : gold ? [1.0, 0.34, 0.055] : type === 1 ? mix3(s[0], GOLD, 0.35) : s[0], b: s[1], c: type === 3 ? SILVER : s[2],
      end: [type === 7 ? 0.45 : 0.62, 0, 0],
    };
    this.live.push(shell);
    const Z = r.end[2];
    this.live.push({ type: 13, seed: 1, pos: r.end, a: [1.0, 0.85, 0.65], b: GOLD, c: GOLD, age: 0, life: KIND[13].life, w: KIND[13].w * mix(1, size, 0.6) });
    this.puffs.unshift({ x: r.end[0] / Z, y: (r.end[1] - CAM_Y) / Z, r: R / Z, age: 0, s: Math.random(), q: gold ? 1 : 0.8 });
    if (this.puffs.length > PUFFS) this.puffs.pop();
  }

  _mine(i, R, spread, lean, n, col, col2, life = KIND[10].life, w = 0, tail = 0) {
    const b = this._barge(i), B = this.uBarge;
    if (this.live.length >= MAX_SHELLS + 14) return;
    this.live.push({
      type: 10, seed: this.serial++, pos: [B[b], 1.4, B[b + 1]], end: [spread, lean, 0],
      a: col, b: col2, c: GOLD, age: 0, life, R, n, w, tail,
    });
  }

  /** A hi-hat: sparks around the shells that are open, or, with none, in the dark sky
   *  above the town, where they cannot be taken for its windows. */
  _flitter(strength) {
    const open = this.live.filter((s) => s.type < 8 && s.age > 0.12 && s.age < s.life * 0.8).slice(-3);
    const s = open.length ? open[this.serial % open.length] : null;
    const n = Math.round((130 + 190 * this.high) * (0.6 + 0.4 * strength));
    const at = { type: 11, seed: this.serial++, a: [1, 0.96, 0.88], b: SILVER, c: SILVER, age: 0, life: KIND[11].life, n };
    if (s) {
      const r = s.R * (1 - Math.exp(-KIND[s.type].k * s.age)) * 1.05 + 2;
      this.live.push({ ...at, pos: [s.pos[0], s.pos[1] - 1.2 * s.age * s.age, s.pos[2]], end: [r, r, r] });
    } else {
      this.live.push({ ...at, w: KIND[11].w * 1.35, pos: [0, CAM_Y + 0.40 * BARGE_Z, BARGE_Z], end: [this.asp * BARGE_Z * 0.45, 0.17 * BARGE_Z, 6] });
    }
  }

  /** The melody's comet: a head that crosses from left to right, over and over, and
   *  where it has been. It never turns back, so its tail reads like a line of music. */
  _write(H, on, dt) {
    const p = this.pen, T = this.tune;
    p.x += dt / (this.asp < 1 ? 4.6 : 6.5);
    if (p.x >= 1) p.x -= 1;
    const x = p.x * 2 - 1;
    const down = on && H.tone > (p.down ? 0.25 : 0.4);
    // it steers towards the pitch like something with weight: no corners, no overshoot
    const w = 13, e = Math.exp(-w * dt), to = down ? H.pitch : p.y, off = p.y - to, m = ((p.v || 0) + w * off) * dt;
    p.v = ((p.v || 0) - w * m) * e;
    p.y = to + (off + m) * e;
    p.on += ((down ? 1 : 0) - p.on) * (1 - Math.exp(-(down ? 14 : 6) * dt));
    // out at one side and in again at the other, unseen in between
    const ends = clamp01((p.x - 0.045) / 0.06) * clamp01((0.98 - p.x) / 0.06);
    p.flare = Math.max(H.note * on, p.flare * Math.exp(-5 * dt));
    const wx = x * 0.43 * this.asp * PEN_Z, wy = CAM_Y + (0.08 + (this.asp < 1 ? 0.34 : 0.44) * p.y + 0.035 * (1 - x * x)) * PEN_Z;
    for (let i = 0; i < TUNE; i++) T[i * 4 + 2] += dt;
    p.t += dt;
    if (p.t > 0.06) {
      T.copyWithin(4, 0, (TUNE - 1) * 4);
      p.t = 0;
    }
    p.down = down;
    // the head is always the newest point; a gap is points without strength
    T.set([wx, wy, 0, p.on > 0.01 ? p.on * ends : 0], 0);
    let any = 0;
    for (let i = 0; i < TUNE; i++) if (T[i * 4 + 2] < 2) any = Math.max(any, T[i * 4 + 3]);
    // it has to stand out from open shells
    const busy = this.live.some((s) => s.type < 8 && s.age < 1);
    this.trailGain = (this.trailGain ?? 1) + ((busy ? 1.5 : 1) - (this.trailGain ?? 1)) * (1 - Math.exp(-3 * dt));
    this.trail = any > 0 ? this.trailGain : 0;
  }

  _spot() {
    // a low-discrepancy walk: neighbours in time are far apart on screen
    this.qx = fract(this.qx + 0.618034);
    return (this.qx * 2 - 1) * 0.80;
  }

  _pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  _simulate(audio, dt) {
    const P = this.ph, H = audio.hear;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    this.bay = this.asp < 1 ? NARROWS : BAY;
    this.bay.forEach(([x, z, up, kind], i) => this.uBarge.set([x * Math.min(1.1, this.asp * 0.5) * z, z, up * (this.asp < 1 ? 0.85 : 1), kind], i * 4));
    const music = !!audio.musicActive, on = music ? 1 : 0;
    this.act = ease(this.act, on, 3, 0.8);
    this.high = ease(this.high, H.high * on, 14, 6);

    // colour programme: hold, then the next shells carry the new one
    this.show = (this.show + dt / 17) % SHOWS.length;
    this.pal = SHOWS[Math.floor(this.show)];
    const nx = SHOWS[(Math.floor(this.show) + 1) % SHOWS.length];
    const m = clamp01((fract(this.show) - 0.8) / 0.2);

    // --- what was played
    this.sinceOpen += dt;
    this.sinceDrop += dt;
    for (let i = 0; i < 6; i += 2) this.slam[i] += dt;
    for (let i = 1; i < 6; i += 2) if (this.slam[i - 1] > 0.9) this.slam[i] = 0;
    // a snare or a hat alone is sometimes taken for a kick: without any low end
    // around it, a hit opens a smaller shell
    const heavy = clamp01((H.low - 0.35) / 0.25);
    if (H.kick) {
      // a rocket is ready after half its climb; slow drums get slower ones
      const gap = Math.min(1.5, this.sinceKick);
      this.climb = mix(this.climb || 1.6, Math.min(2.4, Math.max(1.5, gap * 1.8)), 0.4);
      this.sinceKick = 0;
      const many = this.sinceOpen < 0.19;    // faster than that, hits only shake the water
      if (!many) this._burst(H.kick, 0.55 + 0.45 * heavy);
      this.slamAt = (this.slamAt + 2) % 6;
      this.slam[this.slamAt] = 0;
      this.slam[this.slamAt + 1] = (many ? 1.2 : 0.9) * (0.4 + 0.6 * H.kick) * (0.4 + 0.6 * heavy);
      const aloft = this.live.filter((s) => s.type === 8 && !s.gone).length;
      if (aloft < 6) this._supply();
    } else this.sinceKick += dt;
    if (H.drop && this.sinceDrop > 8) {
      this.sinceDrop = 0;
      const at = (type, px, py, pr, Z) => { const [x, y, R] = this._fit(px * this.asp * 0.5, py, pr); this._open({ end: [x * Z + this.camX, CAM_Y + y * Z, Z], next: { type, R: R * Z, s: this._colours(), gain: 1 } }); };
      at(2, 0, 0.47, 0.30, 105);
      at(1, -0.62, 0.38, 0.22, 130);
      at(1, 0.62, 0.38, 0.22, 130);
      for (let i = -5; i <= 5; i++) if (Math.abs(i) * 2 < this.bay.length) this._mine(i, 42, 0.45, i * 0.09, 48, this.pal[(i + 6) % 2], GOLD);
    }
    if (H.snare) {
      // fans of fine silver comets, low over the water, by turns inwards and
      // outwards, from barges that neither the yacht nor the mole hides
      this.blade = 1 - this.blade;
      const tall = this.asp < 1, R = (62 + 26 * H.snare) * (tall ? 0.62 : 1), far1 = 2;
      for (const s of [-1, 1]) {
        const i = s * (this.blade ? far1 : far1 - 1), lean = (this.blade ? -s : s) * 1.02;
        this._mine(i, R, 0.62, lean, 46, SILVER, SILVER, 0.85, 0.075, 0.26);
        this._mine(i, R * 0.60, 0.85, lean * 0.95, 40, SILVER, SILVER, 0.70, 0.055, 0.18);
      }
    }
    if (H.hat && this.live.reduce((n, s) => n + (s.type === 11), 0) < 6) this._flitter(H.hat);
    this._write(H, on, dt);

    // the bass line: most of them live below 150 Hz, which is 0.7 up the scale.
    // Noise reaches down there too, but has no lasting weight
    const weight = H.bass * on * heavy;
    this.jet[0] = ease(this.jet[0], Math.max(weight, 0.06 + 0.03 * Math.sin(P.tw)), H.kickEnv > 0.4 ? 4 : 9, 4);
    this.jet[1] = ease(this.jet[1], clamp01(H.bassPitch / 0.65), 9, 9);

    // --- nobody drumming: shells on their own fuses
    if ((!music || this.sinceKick > 4.2) && (this.idle -= dt) < 0) {
      this.idle = 1.15 + Math.random() * 0.7;
      this._launch({ type: this._pick([2, 1, 2, 0, 4]), x: this._spot() * 0.85, y: 0.36 + Math.random() * 0.14, R: 0.17 + Math.random() * 0.09, Z: 130, T: 1.5, gain: music ? 0.5 : 0.85, fuse: true });
    }

    // --- flight
    const opened = [];
    for (const s of this.live) {
      s.age += dt;
      if (s.type === 8 && !s.gone && s.age >= s.life) {
        s.gone = true;                       // unclaimed rockets simply burn out
        if (s.fuse) opened.push(s);
      }
    }
    for (const r of opened) this._open(r);
    this.live = this.live.filter((s) => s.age < s.life * 1.1 + (s.type === 8 ? 0.7 : s.type === 10 ? 0.6 : s.type > 10 ? 0.12 : s.type > 0 && s.type < 5 ? 1.1 : 0.5));

    // --- slow phases, all wrapped where the noise tile wraps
    P.fountain = fract(P.fountain + dt * 0.72);
    P.tw = (P.tw + dt) % (TAU * 1000);
    P.pan = (P.pan + dt * 0.15) % TAU;
    [0.0042, 0.0085, 0.0021, 0.0011].forEach((v, i) => { P.d[i] = fract(P.d[i] + v * dt); });
    [0.010, 0.016, -0.021, 0.027, 0.045, -0.052].forEach((v, i) => { P.w[i] = fract(P.w[i] + v * dt); });
    // the view glides from side to side, as if from a boat at anchor, so the near
    // boats slide against the town and the town against the mountains. To the right
    // it stops short of where the plate of the mole ends (see _frame)
    const camX = this.camX = this.asp < 1 ? 6.5 * Math.sin(P.pan) : 9 * Math.sin(P.pan) - 3.5;

    // --- light the bursts throw on everything else
    this.bank = ease(this.bank, 0.42 + 0.35 * this.act, 0.2, 0.1);
    const lit = [];
    for (const s of this.live) {
      if (s.type >= 8 && s.type !== 10) continue;          // rockets and sparks light nothing
      const Z = s.pos[2];
      const t = s.age / s.life;
      if (t > 1.15) continue;
      const attack = 1 - Math.exp(-s.age * 40);
      let e;
      if (s.type === 10) e = 0.10 * Math.exp(-t * 3) * attack;
      else {
        const late = s.type === 7 ? 1.1 * Math.exp(-(((s.age - s.end[0] - 0.12) / 0.3) ** 2)) : 0;
        e = attack * (0.62 * Math.exp(-s.age * 5) + (0.50 * Math.exp(-((t * 1.55) ** 2)) + late * 0.5) * clamp01((1.15 - t) * 3)) * (0.45 + s.R / 40);
      }
      const c = mix3(s.a, s.b, s.type === 2 || s.type === 3 || s.type === 4 || s.type === 6 ? 0 : clamp01((t - 0.3) * 4));
      const y = (s.pos[1] - CAM_Y - 1.2 * s.age * s.age) / Z;
      lit.push([(s.pos[0] - camX) / Z, s.type === 10 ? 0.03 : y, s.type === 10 ? 0.10 : (0.35 + 0.75 * (1 - Math.exp(-s.age * 2))) * s.R / Z + 0.05,
        c.map((v) => (v + 0.03 + 0.3 * Math.exp(-s.age * 9)) * e)]);
    }
    lit.sort((a, b) => sum3(b[3]) - sum3(a[3]));
    this.uLit.fill(0);
    this.uLitC.fill(0);
    const near = mix(0.66, 1, clamp01((this.asp - 0.6) / 0.9));   // on a tall screen the shells overlap
    const L = [0.004, 0.004, 0.012, 0.004, 0.004, 0.012];
    lit.forEach(([x, y, r, c], i) => {
      if (i < LIGHTS) {
        this.uLit.set([x, y, r, 1], i * 4);
        this.uLitC.set(c.map((v) => v * 0.56 * near), i * 3);
      }
      const rt = clamp01(x / this.asp + 0.5);
      const big = 0.5 + r * 2;
      for (let j = 0; j < 3; j++) {
        L[j] += c[j] * (1 - rt * 0.8) * big * 0.12;
        L[j + 3] += c[j] * (0.2 + rt * 0.8) * big * 0.12;
      }
    });
    for (let j = 0; j < 6; j++) this.amb[j] = ease(this.amb[j], CEIL * (1 - Math.exp(-L[j] / CEIL)), 7, 5);
    const A = this.amb;

    this.uPuff.fill(0);
    this.air = mix(0.6, 1, clamp01((this.asp - 0.6) / 0.9));
    this.puffs.forEach((p, i) => {
      p.age += dt;
      const g = 1 - Math.exp(-p.age * 1.1);
      this.uPuff.set([p.x + 0.020 * p.age - camX / 130, p.y - 0.012 * g - 0.002 * p.age, p.r * (0.55 + 0.55 * g) + 0.006 * p.age,
        p.q * 0.55 * this.air * clamp01(p.age * 1.4) * Math.exp(-((p.age / 6.5) ** 2))], i * 4);
      this.uPuffS[i] = p.s;
    });

    const c0 = mix3(this.pal[0], nx[0], m);
    const c1 = mix3(this.pal[1], nx[1], m);
    return {
      uNoise: this.noise, uLit: this.uLit, uLitC: this.uLitC, uPuff: this.uPuff, uPuffS: this.uPuffS,
      uDrift: P.d, uBank: this.bank * mix(0.6, 1, clamp01((this.asp - 0.6) / 0.9)),
      uAmb: [(A[0] + A[3]) * 0.5 * 0.07 + 0.006, (A[1] + A[4]) * 0.5 * 0.07 + 0.006, (A[2] + A[5]) * 0.5 * 0.07 + 0.018],
      uAmbL: A.slice(0, 3), uAmbR: A.slice(3, 6),
      uC0: c0, uC1: c1, uFC: [...c0, ...c1],
      uPan: camX / 130, uTw: P.tw, uGlow: 0.55 * this.high, uGold: GOLD.map((v) => v * this.jet[0] * 0.55), uSlam: this.slam,
      uCam: [camX, CAM_Y, 1],
      uWave: P.w.slice(0, 4), uWave2: [P.w[4], P.w[5], 0, 0],
      uBarge: this.uBarge, uBn: this.bay.length, uJet: this.jet,
    };
  }
}

const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sum3 = (a) => a[0] + a[1] + a[2];
