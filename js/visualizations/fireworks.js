/**
 * Harbour Fireworks: a grand finale over a dark harbour, timed to the music.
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
 *   bass      the barges stand up one gold curtain while the note holds: low
 *             notes are broad low fans crowned in the middle, high ones tall
 *             columns crowned at the ends
 *   snare     two silver blades skim the water, inwards and outwards in turn
 *   hi-hat    white flitter crackles around the shells that are open
 *   melody    a comet writes across the sky, rising and falling with the tune,
 *             its colour with the pitch; a new note flares its head
 *   drop      a great willow, chrysanthemums and mines from every barge at once
 *
 * In silence a few gentle shells open by themselves. The bursts light the smoke
 * they leave behind, the clouds and the city, and the lot is mirrored in the
 * water: a facet per wave plus a fan of taps for the ripples too small to see.
 *
 * kit.detail reaches the shaders as uQ, eased so a change of tier fades in.
 * The number of stars in a shell is fixed when it opens.
 */
import { GLKit, qualityUsed } from '../lib/glhost.js?v=7';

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
const STARS = [0.75, 1, 1.25, 1.6];   // stars per shell, by tier
const FOUNTAIN = [0.75, 1, 1.3, 1.6]; // and in the fountains

const FRAG = `${HEAD}in vec2 vUv;
uniform float uQ;         // fidelity: 0 reduced, 1 standard, 2 high, 3 ultra; any value between
float tier(float n) { return clamp(uQ - n + 1.0, 0.0, 1.0); }   // 1 once tier n is reached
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
uniform float uBank;
float nz(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
void main() {
  vec2 p = vec2((vUv.x - 0.5) * uRes.x / uRes.y, vUv.y - HOR);
  if (p.y < -0.02) { o = vec4(0.0); return; }
  vec2 q1 = p * vec2(0.42, 0.62) + vec2(uDrift.x, 0.31);
  float warp = textureLod(uNoise, p * 0.31 + vec2(uDrift.z, uDrift.w), 0.0).g - 0.5;
  q1 += warp * 0.10;
  vec2 q2 = p * vec2(1.13, 1.41) + vec2(uDrift.y, 0.77) + warp * 0.16;
  float n1 = nz(q1), n2 = textureLod(uNoise, q2, 0.0).g;
  float n = n1 * 0.62 + n2 * 0.38, nf = n;
  if (uQ > 1.0) {                                      // wisps
    nf += tier(2.0) * 0.085 * (textureLod(uNoise, p * vec2(3.3, 3.9) + vec2(uDrift.y, 0.13) + warp * 0.5, 0.0).g - 0.5);
    nf += tier(3.0) * 0.045 * (textureLod(uNoise, p.yx * vec2(8.1, 7.3) + vec2(0.4, uDrift.y) + n * 0.4, 0.0).g - 0.5);
  }
  // a bank that builds up low over the water, thinning with height
  float bank = smoothstep(0.46, 0.78, nf) * uBank * (0.30 + 0.9 * exp(-p.y * 3.2));
  float d = bank;
  for (int i = 0; i < ${PUFFS}; i++) {
    vec4 u = uPuff[i];
    if (u.w < 0.004) continue;
    vec2 v = (p - u.xy) / u.z;
    float r2 = dot(v, v);
    if (r2 > 2.4) continue;
    float r = sqrt(r2 + 1e-4);
    // spent stars leave legs of smoke pointing away from the burst
    float leg = textureLod(uNoise, vec2(atan(v.y, v.x + 1e-5) * 0.6366198 + uPuffS[i], r * 0.10 + uPuffS[i] * 1.7), 0.0).g;
    float body = (1.0 - smoothstep(0.15, 1.5, r)) * smoothstep(0.30, 0.66, nf * 0.62 + leg * 0.42 + 0.05);
    d += u.w * body;
  }
  d *= smoothstep(-0.015, 0.05, p.y);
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
  o = vec4(L * a, a * 0.55);
}`;

// everything behind the fireworks: dusk, stars, hills, bridge, city
const SKY_FRAG = `${FRAG}
uniform vec2 uRes;
uniform sampler2D uNoise, uSmoke;
uniform vec4 uDrift;
uniform vec3 uAmb, uAmbL, uAmbR, uC0, uC1;
uniform float uPan, uTw, uHigh, uNl;
uniform float uPt;        // the size of a standard pixel: points of light keep it at any resolution
uniform float uDim;       // drawn smaller than standard they come out larger, so dimmer
float h1(float n) {
  uint x = uint(int(n) + 40000) * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return float((x >> 22u) ^ x) / 4294967295.0;
}
float h21(vec2 c) { return h1(c.x * 157.0 + mod(c.y, 997.0) * 13.0); }
float line(float d, float w, float aa) { return clamp((w - d) / aa + 0.5, 0.0, 1.0); }

// a row of towers. x = cover, yzw = light
vec4 city(vec2 p, float w, float seed, float hmax, vec3 amb, float aa, float x0, float x1) {
  float id = floor(p.x / w), fx = p.x - id * w;
  float r = h1(id + seed), r2 = h1(id + seed + 311.0), r3 = h1(id + seed + 723.0);
  float cx = (id + 0.5) * w;
  float env = smoothstep(x0, x0 + 0.35, cx) * (1.0 - smoothstep(x1 - 0.2, x1, cx));
  float cl = 0.5 + 0.5 * sin(cx * 9.0 + seed);
  float h = hmax * env * (0.22 + 0.45 * r * r + 0.42 * cl * r2);
  float in0 = w * (0.02 + 0.16 * r2), wd = w - in0 * 2.0;
  float x = fx - in0;
  float set = step(0.55, r3) * wd * 0.17;            // stepped crown
  float top = h - (min(x, wd - x) < set ? h * 0.22 : 0.0);
  float m = line(-x, 0.0, aa) * line(x - wd, 0.0, aa) * line(p.y - top, 0.0, aa);
  // aerials with a red lamp
  float spire = step(0.82, r) * env;
  float ah = h * 1.32;
  float ant = spire * line(abs(x - wd * 0.5), uPt * 0.35, aa) * line(p.y - ah, 0.0, aa) * step(h * 0.5, p.y);
  vec3 c = amb * (0.06 + 0.16 * smoothstep(0.0, hmax, p.y)) * (x < wd * 0.4 ? 1.35 : 0.8) + vec3(0.003, 0.0035, 0.010);
  // windows
  vec2 g = vec2(max(wd / max(floor(wd / 0.0042), 1.0), 1e-4), 0.0056);
  vec2 k = floor(vec2(x, p.y) / g), f = fract(vec2(x, p.y) / g);
  float lit = h21(k + vec2(id * 31.0 + seed, 0.0));
  float on = step(0.60 + 0.25 * r3, lit);
  float glass = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.72);
  if (uQ > 1.0) {
    // clean edges, and once a window is several pixels wide, a room behind it
    vec2 px = aa / g;
    vec2 e = clamp((vec2(0.30, 0.235) - abs(f - vec2(0.5, 0.485))) / px + 0.5, 0.0, 1.0);
    float see = 1.0 - smoothstep(0.10, 0.20, max(px.x, px.y));
    float hr = fract(lit * 517.3);
    float room = (0.72 + 0.62 * smoothstep(0.25, 0.72, f.y)) * (1.0 - 0.5 * step(0.5, hr) * clamp((0.03 - abs(f.x - 0.5)) / px.x + 0.5, 0.0, 1.0));
    glass = mix(glass, e.x * e.y * mix(1.0, room, see), tier(2.0));
  }
  on *= glass;
  on *= step(p.y, top - 0.004) * step(0.0, x) * step(x, wd);
  vec3 wc = mix(vec3(1.0, 0.58, 0.24), vec3(0.62, 0.78, 1.0), step(0.75, h21(k.yx + id)));
  c += wc * on * (0.14 + 0.95 * lit * lit * r2);
  // floodlit crowns
  c += mix(uC0, uC1, r2) * step(0.6, r3) * step(0.1, hmax) * exp(-max(top - p.y, 0.0) * 55.0) * 0.32;
  float cov = max(m, ant);
  c = mix(vec3(0.01, 0.01, 0.02) + amb * 0.1, c, m);
  float lamp = spire * exp(-dot(vec2(x - wd * 0.5, p.y - ah), vec2(x - wd * 0.5, p.y - ah)) / (uPt * uPt * 1.6));
  c += vec3(1.4, 0.08, 0.04) * lamp * uDim;
  return vec4(max(cov, lamp), c);
}

void main() {
  float asp = uRes.x / uRes.y, aa = 1.0 / uRes.y;
  vec2 p = vec2((vUv.x - 0.5) * asp, vUv.y - HOR);
  if (p.y < -0.001) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float y = max(p.y, 0.0);
  float side = clamp(p.x / asp + 0.5, 0.0, 1.0);
  vec3 amb = mix(uAmbL, uAmbR, side);
  // last of the dusk
  vec3 sky = mix(vec3(0.013, 0.011, 0.056), vec3(0.0022, 0.0034, 0.020), smoothstep(0.08, 0.72, y));
  float west = exp(-(p.x + 0.45) * (p.x + 0.45) * 1.3);
  sky += vec3(0.21, 0.058, 0.075) * exp(-y * 10.0) * (0.35 + 0.65 * west);
  sky += vec3(0.048, 0.016, 0.085) * exp(-y * 4.2) * (0.4 + 0.6 * west);
  // stars
  for (int i = 0; i < 3; i++) {
    float dust = i < 2 ? 1.0 : 0.5 * tier(2.0);        // a third, fainter layer
    if (dust <= 0.0) break;
    float s = i == 0 ? 46.0 : i == 1 ? 88.0 : 151.0;
    vec2 q = p * s + float(i) * 17.3, c = floor(q);
    float r = h21(c + 200.0);
    if (r > 0.90) {
      vec2 at = vec2(0.25) + 0.5 * vec2(h21(c + 31.0), h21(c + 77.0));
      float dd = length(q - c - at) / s;
      float tw = 0.72 + 0.28 * sin(uTw * (1.0 + floor(r * 40.0 - 36.0)) + r * 900.0);
      float m = (r - 0.90) * 10.0;
      sky += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), h21(c + 5.0)) * dust * uDim * exp(-dd * dd / (uPt * uPt * (0.45 + 0.5 * m * m))) * (0.03 + 0.6 * m * m * m * m) * tw * smoothstep(0.04, 0.30, y);
    }
  }
  // thin high cloud, stretched towards the horizon
  vec2 cp = vec2(p.x * 0.55, 0.16 / (y + 0.16)) ;
  float c1 = textureLod(uNoise, cp * vec2(0.55, 1.05) + vec2(uDrift.z, 0.2), 0.0).r;
  float c2 = textureLod(uNoise, cp * vec2(1.5, 3.4) + vec2(uDrift.x, 0.6), 1.0 + uNl).g;
  float cf = uQ > 1.0 ? tier(2.0) * 0.07 * (textureLod(uNoise, cp * vec2(4.3, 8.9) + vec2(uDrift.y, 0.3), 1.0 + uNl).g - 0.5) * smoothstep(0.05, 0.25, y) : 0.0;
  float cl = smoothstep(0.42, 0.78, c1 * 0.68 + c2 * 0.32 + cf) * smoothstep(0.02, 0.12, y);
  vec3 cloudC = mix(vec3(0.012, 0.011, 0.040), vec3(0.15, 0.048, 0.080), exp(-y * 5.5) * (0.4 + 0.6 * west)) + amb * 0.07;
  sky = mix(sky, cloudC, cl * 0.72);
  vec3 col = sky;

  if (y < 0.37) {     // nothing on the shore stands taller
  // hills
  float px = p.x + uPan * 0.15;
  float r1 = 0.050 + 0.105 * textureLod(uNoise, vec2(px * 0.30 + 0.12, 0.13), 0.0).r * (1.0 - smoothstep(-0.7, 1.2, px)) + 0.012 * textureLod(uNoise, vec2(px * 1.7, 0.5), 0.0).g;
  vec3 hz = mix(vec3(0.030, 0.014, 0.040), vec3(0.018, 0.012, 0.038), side) + amb * 0.05;
  col = mix(col, hz * mix(1.15, 0.55, clamp(y / max(r1, 1e-3), 0.0, 1.0)), line(y - r1, 0.0, aa));
  float px2 = p.x + uPan * 0.25;
  float rr = textureLod(uNoise, vec2(px2 * 0.42 + 0.55, 0.71), 0.0).r;
  float r2 = (0.004 + 0.13 * rr * rr) * (1.0 - smoothstep(-0.75, 0.25, px2)) + 0.004 * textureLod(uNoise, vec2(px2 * 6.0, 0.33), 0.0).g;
  float on = line(y - r2, 0.0, aa);
  vec3 h2c = vec3(0.005, 0.004, 0.012) + amb * 0.05 * (0.4 + textureLod(uNoise, p * vec2(3.0, 6.0), 0.0).g);
  // houses on the hillside
  vec2 hc = floor(vec2(px2, y) * 150.0), hf = fract(vec2(px2, y) * 150.0) - 0.5;
  float hr = h21(hc + 71.0);
  h2c += vec3(1.0, 0.60, 0.26) * step(0.90, hr) * exp(-dot(hf, hf) * 14.0) * 0.55 * smoothstep(0.0, 0.03, r2 - y);
  col = mix(col, h2c, on);

  // city, three rows deep, each hazier than the one in front
  vec3 haze = vec3(0.036, 0.017, 0.045) + amb * 0.07;
  vec4 b = city(vec2(p.x + uPan * 0.30, y), 0.036, 11.0, 0.250, amb, aa, 0.02, 1.9);
  col = mix(col, mix(b.yzw, haze, 0.42), b.x);
  b = city(vec2(p.x + uPan * 0.40 + 0.013, y), 0.046, 97.0, 0.175, amb, aa, -0.02, 2.0);
  col = mix(col, mix(b.yzw, haze, 0.18), b.x);
  b = city(vec2(p.x + uPan * 0.52, y), 0.031, 205.0, 0.075, amb, aa, -0.25, 2.4);
  col = mix(col, b.yzw, b.x);

  // suspension bridge, its hangers strung with lamps that chase along it
  float bx = p.x + uPan * 0.6 + 0.50;                // 0 = mid span
  float span = 0.30, deck = 0.036, tw = 0.205;
  float ax = abs(bx);
  float cab = ax < span ? deck + 0.008 + (tw - deck - 0.012) * (ax / span) * (ax / span)
                        : mix(tw - 0.004, deck, clamp((ax - span) / 0.24, 0.0, 1.0));
  float bridge = step(bx, 0.62);
  float slope = ax < span ? 2.0 * (tw - deck) * ax / (span * span) : 0.5;
  float dc = abs(y - cab) / sqrt(1.0 + slope * slope);
  float steel = line(dc, 0.0011, aa) * step(ax, span + 0.24);
  steel = max(steel, line(abs(y - deck), 0.0030, aa));
  steel = max(steel, line(abs(y - deck + 0.0075), 0.0007, aa));
  float tr = abs(fract(bx / 0.014) - 0.5) * 0.014;   // truss under the deck
  steel = max(steel, line(abs(abs(tr - 0.0035) - (y - deck + 0.004) * 0.4), 0.0006, aa) * step(abs(y - deck + 0.004), 0.004) * 0.7);
  float dt = abs(ax - span);
  float leg = max(line(abs(dt - 0.0062), 0.0021, aa), line(dt, 0.0075, aa) * step(0.5, line(abs(y - 0.092), 0.0024, aa) + line(abs(y - 0.148), 0.0024, aa) + line(abs(y - tw + 0.002), 0.003, aa)));
  steel = max(steel, leg * line(y - tw, 0.0, aa));
  float cells = 0.0125;
  float hid = floor(bx / cells), hx = abs(fract(bx / cells) - 0.5) * cells;
  float inSpan = step(ax, span + 0.2) * step(deck, y) * step(y, cab);
  steel = max(steel, line(hx, 0.0003, aa) * inSpan * 0.6);
  col = mix(col, vec3(0.004, 0.0035, 0.009) + amb * 0.12, steel * bridge);
  float band = clamp(abs((hid + 0.5) * cells) / (span + 0.2), 0.0, 1.0);
  // slow waves of light, more of them the brighter the sound
  float run = 0.5 + 0.5 * sin(hid * 0.42 - uTw * 1.3), run2 = 0.5 + 0.5 * sin(hid * 1.1 + uTw * 0.9);
  float lvl = 0.10 + 0.10 * run + uHigh * (0.45 * run * run + 0.25 * run2 * run);
  float fy = clamp((y - deck) / max(cab - deck, 1e-3), 0.0, 1.0);
  float bead = 0.55 + 0.45 * cos(y * 6.2831853 / 0.0055);
  float led = line(hx, 0.0011, aa * 1.3) * inSpan * (1.0 - smoothstep(lvl - 0.05, lvl + 0.05, fy)) * bead;
  col += mix(uC0, uC1, band) * led * bridge * 0.8;
  // road lamps, cable lamps, tower beacons
  float lampx = abs(fract(bx / 0.021) - 0.5) * 0.021;
  float la = lampx * lampx + (y - deck - 0.004) * (y - deck - 0.004);
  col += vec3(1.0, 0.62, 0.28) * bridge * (exp(-la / (uPt * uPt * 0.9)) * 1.2 * uDim + exp(-la * 60000.0) * 0.12);
  float cb = abs(fract(bx / 0.0125) - 0.5) * 0.0125;
  col += mix(vec3(1.0, 0.8, 0.55), uC0, 0.35) * bridge * step(ax, span + 0.24) * exp(-(cb * cb + dc * dc) / (uPt * uPt * 0.7)) * 0.8 * uDim;
  float tb = dt * dt + (y - tw - 0.003) * (y - tw - 0.003);
  col += vec3(1.6, 0.10, 0.05) * (exp(-tb / (uPt * uPt * 1.6)) * uDim + 0.25 * exp(-tb * 9000.0)) * (0.55 + 0.45 * sin(uTw * 3.0));

  // quayside lamps and the haze that glows above them
  float qx = p.x + uPan * 0.52;
  float qd = abs(fract(qx / 0.019) - 0.5) * 0.019;
  float ql = qd * qd + (y - 0.0045) * (y - 0.0045);
  float qr = h1(floor(qx / 0.019) + 900.0);
  col += mix(vec3(1.0, 0.56, 0.2), vec3(0.6, 0.85, 1.0), step(0.8, qr)) * exp(-ql / (uPt * uPt * 1.1 + 1e-7)) * uDim * (0.4 + qr);
  col += (vec3(0.13, 0.050, 0.035) * (0.5 + 0.5 * smoothstep(-0.2, 0.5, p.x)) + amb * 0.10) * exp(-y * 26.0);
  }

  vec4 s = textureLod(uSmoke, vUv, 0.0);
  col = col * (1.0 - s.a) + s.rgb;
  o = vec4(max(col, 0.0), 1.0);
}`;

/* Shell types:
   0 peony  1 chrysanthemum  2 willow  3 crossette  4 palm  5 ring + pistil
   6 crackle  7 multi-break  8 rocket  9 fountains  10 mine / comet fan
   11 flitter  12 the melody's comet  13 flash at the heart of a burst */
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
uniform vec4 uTune[${TUNE}];         // x, y, age, strength; the newest is the head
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
  float age = uAge, life = uLife * (0.80 + 0.30 * r.x), tail = uTail, wide = uW, gain = uGain;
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
    int g = gl_InstanceID / 4, b = gl_InstanceID % 4;
    float zz = 1.0 - (2.0 * float(g) + 1.0) / (n / 4.0);
    float qq = sqrt(max(1.0 - zz * zz, 0.0)), aa = float(g) * 2.39996323 + rs.x * TAU;
    vec3 m = vec3(qq * cos(aa), zz * cb - sb * qq * sin(aa), zz * sb + cb * qq * sin(aa));
    V = m * uR * uK * 0.78;
    vec3 t1 = normalize(cross(m, abs(m.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(m, t1);
    float an = float(b) * TAU / 4.0 + rnd(uint(g), 7u).x * TAU;
    V2 = (t1 * cos(an) + t2 * sin(an)) * uR * uK * 0.85;
    Ts = uEnd.x;
    life = uLife * (0.9 + 0.2 * r.x);
    col = age < Ts ? uA : mix(uB, uA, 0.3);
    gain *= age < Ts ? 0.45 : 1.0;
  } else if (uType == 4) {
    const int ARMS = 15;
    int g = gl_InstanceID % ARMS;
    vec3 m = ball(rnd(uint(g), 7u) * vec3(0.72, 1.0, 1.0) + vec3(0.28, 0.0, 0.0));
    m.x += 0.4 * cos(float(g) * TAU / float(ARMS));
    float f = r.z;
    V = m * uR * uK * (0.55 + 0.45 * sqrt(f)) + ball(r2) * uR * uK * 0.075;
    tail *= 0.6 + 0.6 * f;
    cap = f > 0.9 ? 1.6 : 0.6;
    gain *= 0.75;
  } else if (uType == 5) {
    if (gl_InstanceID % 4 == 0) {
      float an = (float(gl_InstanceID) + 1.6 * r.y) * TAU / n;
      float t = rs.z * 2.0 - 1.0;
      vec3 e1 = vec3(cos(t), sin(t), 0.0), e2 = vec3(-sin(t) * 0.36, cos(t) * 0.36, 0.93);
      V = (e1 * cos(an) + e2 * sin(an)) * uR * uK * (0.98 + 0.12 * r.z);
      col = uB;
      tail *= 1.5;
      gain *= 1.5;
    } else V *= 0.46 + 0.05 * r.z;
  } else if (uType == 6) {
    V *= 0.35 + 0.68 * r.z;
    // every star pops alone, at its own moments
    float beat = fract(age * (2.2 + 2.6 * r.x) + r.y);
    float pop = smoothstep(0.0, 0.03, beat) * exp(-beat * 13.0) * smoothstep(0.25, 0.7, age);
    col = mix(uA * 0.45, uC * 5.0, pop);
    wide *= 1.0 + 0.9 * pop;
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
    V = gl_InstanceID == 0 ? vec3(0.0) : (ball(r) * 2.2);
    life = uLife;
    tail *= gl_InstanceID == 0 ? 0.22 : 0.5 + 0.7 * r2.x;
    glit = gl_InstanceID == 0 ? 0.0 : 1.0;
    gain *= gl_InstanceID == 0 ? 1.5 : 0.7;
    cap = gl_InstanceID == 0 ? 1.5 : 0.0;
  } else if (uType == 9) {
    int g = gl_InstanceID % ${BARGES};
    life = 1.0;
    age = fract(uAge + r.x);
    base = vec3((float(g) - ${((BARGES - 1) / 2).toFixed(1)}) * uEnd.x, 0.7, uPos.z);
    // one curtain: low notes are crowned in the middle, high ones at the ends
    float out1 = abs(float(g) / ${((BARGES - 1) / 2).toFixed(1)} - 1.0);
    float crown = mix(mix(1.0, 0.48, out1 * out1), mix(0.55, 1.0, out1 * out1), uJet.y);
    float hgt = 2.5 + uJet.x * mix(15.0, 42.0, uJet.y) * crown, fan = mix(2.3, 0.55, uJet.y);
    // a jet that peaks at hgt and falls back past half way
    float an = r.y * TAU, sp = 0.04 + (g % 2 == 0 ? 0.12 : 0.30) * sqrt(r.z);
    fan *= mix(1.0, min(1.0, 14.0 / hgt), 0.6);
    V = vec3(cos(an) * sp * hgt * 1.7 * fan, hgt * (3.1 + 0.7 * r2.x), sin(an) * sp * hgt);
    V.x += (g % 2 == 0 ? 0.0 : (r2.z < 0.5 ? -0.42 : 0.42)) * hgt * fan;   // every other one is a V
    // solved here, so that the whole jet follows its height at once
    float fr = float(g) / ${(BARGES - 1).toFixed(1)};
    col = mix(uA, mix(uB, mix(uFC[0], uFC[1], abs(fr * 2.0 - 1.0)), 0.28), smoothstep(0.10, 0.60, age));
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
    wide *= 0.7 + 0.7 * r2.y * r2.y;
  } else if (uType == 12) {
    // sparks shed by the comet where it was, still moving the way it went
    int j = min(int(pow(r.x, 1.3) * ${(TUNE - 1).toFixed(1)}), ${TUNE - 2});
    bool head = gl_InstanceID < 5;
    float f = head ? 0.0 : r.y;
    if (head) j = 0;
    vec4 t0 = uTune[j], t1 = uTune[j + 1];
    if (t1.w <= 0.0) { t1 = t0; f = 0.0; }                 // never join across a gap
    vec4 tp = mix(t0, t1, f);
    vec2 dir = t0.xy - t1.xy;
    float dl = length(dir);
    dir = dl > 1e-3 ? dir / dl : vec2(1.0, 0.0);
    base = vec3(tp.xy, uPos.z);
    V = vec3(dir * (head ? 16.0 : 4.0 + 7.0 * r2.x), 0.0) + (head ? vec3(0.0) : ball(r2) * 0.9);
    age = head ? 0.02 + 0.02 * float(gl_InstanceID) : tp.z + 0.06;
    base.xy -= head ? dir * 16.0 * age : vec2(0.0);
    life = head ? 9.0 : uLife * (0.45 + 0.6 * r.z);
    tail = head ? 0.10 : 0.26;
    col = mix(uA, uB, clamp((tp.y - uPos.x) / uPos.y, 0.0, 1.0));
    col = head ? mix(col, vec3(1.0, 0.9, 0.75), 0.6) : col;
    gain *= (t0.w > 0.0 ? tp.w : 0.0) * (head ? 0.26 + 0.55 * uR : 1.0);
    wide *= head ? 1.7 + 0.9 * uR : 0.6 + 0.7 * r2.y;
    glit = head ? 0.0 : 1.0;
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
  if (uType == 2 || uType == 4) env = (1.0 - 0.75 * smoothstep(0.45, 1.0, t)) * exp(-dead * 2.2);
  if (uType == 8) env = exp(-dead * 5.0) * (gl_InstanceID == 0 ? step(dead, 0.0001) : 1.0);
  if (uType == 9) env = 1.0;
  float hot = uType >= 8 ? 0.0 : exp(-age * 9.0);
  col = mix(col, vec3(1.0, 0.86, 0.66) * 1.1, hot * 0.6);
  col = mix(col, vec3(1.0, 0.24, 0.05) * dot(col, vec3(0.3)), smoothstep(0.75, 1.0, t) * (uType == 9 ? 0.0 : 0.6));
  // stars gutter before they die
  float gut = 1.0 - smoothstep(0.55, 0.9, t) * 0.75 * step(0.5, fract(age * (7.0 + 5.0 * r2.x) + r2.y)) * (uType == 9 ? 0.0 : 1.0);
  float kn = floor(fr * uKnots + 1e-3);
  vec2 kf = min(vec2(kn, kn + 1.0) / uKnots, 1.0), along = 1.0 - kf;
  vec2 sh = glit > 0.5 ? along * (0.10 + 0.90 * along * along) : along * along;
  sh *= 1.0 + 1.8 * exp(-kf * 14.0);      // a burning head
  float shape = max(mix(sh.x, sh.y, clamp(fr * uKnots - kn, 0.0, 1.0)), 1e-4);
  if (float(gl_InstanceID) >= uExtra.x) shape *= uExtra.y;
  gain *= uType < 8 ? 0.42 + 0.58 * smoothstep(0.02, 0.60, age) : 1.0;
  vC = col * gain * env * gut * shape * (0.75 + 0.5 * r2.z);

  float px = uW > 0.0 ? wide * uCam.z / w0.z * uRes.y : uPt * uRes.y;
  float sig = max(px, 0.62 * max(uPt * uRes.y, 1.0));
  // how much of the light a thin trail keeps is settled at the standard size;
  // drawn smaller than that its strip is wider on screen, so it is dimmed
  float ps = px * uStd / uRes.y, ss = max(ps, 0.62);
  vC *= mix(1.0, ps / ss, 0.65) * pow(min(ss / uStd * uRes.y / sig, 1.0), 1.5);
  sig *= mix(1.0, 0.72, fr);
  float hw = sig * 2.6 + 0.5;
  vec2 P = p0 * uRes.y;
  float cp = row == 0 ? 1.0 : 0.0;
  if (uQ > 1.0 && uType != 9) {
    // a star flying at the camera has no visible tail: draw it as a round dot,
    // not as a strip folded over itself
    float s1 = max(s0 - tail, 0.0);
    vec3 h3 = path(s0, dead);
    vec2 hd = proj(h3) * uRes.y, ch = hd - proj(path(s1, age - s1)) * uRes.y;
    float sg = max(wide * uCam.z / h3.z * uRes.y, 0.62 * max(uPt * uRes.y, 1.0)), h0 = sg * 2.6 + 0.5;
    float cl = length(ch), dt = clamp(uQ - 1.0, 0.0, 1.0) * (1.0 - smoothstep(0.3, 1.5, cl / h0));
    if (dt > 0.0) {
      float st = min(dt * 4.0, 1.0);      // first straighten the strip, then draw it in
      vec2 to = mix(tg, cl > 1e-3 ? ch / cl : vec2(0.0, 1.0), st);
      tg = dot(to, to) > 1e-4 ? normalize(to) : tg;
      P = mix(P, hd - ch * fr * (1.0 - dt), st);
      sig = mix(sig, sg, st);
      hw = mix(hw, h0, st);
      vC *= mix(1.0, 1.1 / shape, dt);
      if (row == int(uSegs) + 1) cp = -dt;
    }
  }
  P += tg * hw * cp;
  vS = tl / 0.012 * uRes.y / 46.0 / sig;
  P += vec2(-tg.y, tg.x) * sd * hw;
  vP = vec4(sd * hw / sig, cp * hw / sig, s, lag);
  vR = vec4(r2.y * 64.0, glit, cap, 1.0 / max(life, 0.1));
  vec2 ndc = vec2(P.x / uRes.x, P.y / uRes.y + ${HOR.toFixed(3)} - 0.5) * 2.0;
  if (dead > 1.6 || env < 0.004 || w0.z < 2.0) ndc = vec2(3.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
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
  float a = exp(-r2 * 0.72);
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
  o = vec4(max(c * a, 0.0), 0.0);
}`;

// water, barges, tone
const POST_FRAG = `${FRAG}
uniform vec2 uRes;
uniform sampler2D uScene, uNoise;
uniform vec4 uWave, uWave2;
uniform vec3 uAmb, uAmbL, uAmbR, uCam;
uniform vec2 uSlam[3];    // age, strength of the last kicks
uniform float uBargeX, uLod, uNl, uTaps;   // uLod: log2 of the size drawn over the standard size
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
void main() {
  float asp = uRes.x / uRes.y, aa = 1.0 / uRes.y;
  vec3 col = textureLod(uScene, vUv, 0.0).rgb;
  float d = HOR - vUv.y;
  float x = (vUv.x - 0.5) * asp;
  if (d > 0.0) {
    float dd = d + 0.0012;
    float Z = uCam.y * uCam.z / dd;
    vec2 w = vec2(x * Z / uCam.z + uCam.x, Z);
    float lod = log2(max(Z * aa / dd * 17.4, 1.0)) - 0.4 + uNl + 0.7 * uLod;   // no finer than the eye can follow   // mip by footprint on the water
    vec2 s1 = textureLod(uNoise, w * vec2(0.021, 0.034) + uWave.xy, max(lod, 0.0)).ba - 0.5;
    vec2 s2 = textureLod(uNoise, w * vec2(0.067, 0.094) + uWave.zw, max(lod + 1.47, 0.0)).ba - 0.5;
    vec2 s3 = textureLod(uNoise, w.yx * vec2(0.171, 0.23) + uWave2.xy, max(lod + 2.5, 0.0)).ab - 0.5;
    vec2 s = s1 * 0.60 + s2 * 0.52 + s3 * 0.40;
    if (uQ > 1.0) {                                    // capillary ripples near the camera
      float near = 1.0 - smoothstep(18.0, 70.0, Z);
      if (near > 0.0) {
        s += tier(2.0) * near * 0.24 * (textureLod(uNoise, w * vec2(0.43, 0.52) + uWave2.yx, max(lod + 3.7, 0.0)).ba - 0.5);
        s += tier(3.0) * near * 0.16 * (textureLod(uNoise, w.yx * vec2(1.07, 0.93) - uWave.wz, max(lod + 4.8, 0.0)).ab - 0.5);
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
    float spread = 0.010 + 0.050 * smoothstep(0.0, 0.10, d);
    vec3 r = vec3(0.0);
    float ws = 0.0;
    for (int i = 0; i < 18; i++) {
      if (float(i) >= uTaps) break;
      float f = (float(i) + 0.5) / uTaps * 6.0 - 2.5;
      float e = abs(e0 + dy + f * spread) + 0.002;
      float wt = exp(-f * f * 0.16);
      vec2 u = vec2(vUv.x + dx * (1.0 + 0.25 * f) / asp, HOR + min(e, 0.725));
      u.x = u.x < 0.0 ? -u.x : (u.x > 1.0 ? 2.0 - u.x : u.x);
      r += min(textureLod(uScene, u, 1.2 + uLod).rgb, vec3(9.0)) * wt;
      ws += wt;
    }
    r /= ws;
    float cs = clamp(d * 1.5 + s.y * 0.5, 0.0, 1.0);
    float F = 0.10 + 0.90 * pow(1.0 - cs, 4.0);
    vec3 amb = mix(uAmbL, uAmbR, vUv.x);
    vec3 body = vec3(0.004, 0.009, 0.022) + amb * vec3(0.030, 0.045, 0.06) * (1.0 + 2.5 * s.x + 2.0 * s.y);
    vec3 wat = max(body, 0.0) + r * F * 1.15;
    // the far shore's dark edge
    wat *= 1.0 - 0.55 * exp(-d * 700.0);
    // barges
    float yb = uCam.y * uCam.z / ${BARGE_Z.toFixed(1)};
    float bx = (x * ${BARGE_Z.toFixed(1)} / uCam.z + uCam.x) / uBargeX;
    float id = clamp(floor(bx + 0.5), ${(-(BARGES - 1) / 2).toFixed(1)}, ${((BARGES - 1) / 2).toFixed(1)});
    vec2 b = vec2((bx - id) * uBargeX, (yb - d) * ${BARGE_Z.toFixed(1)} / uCam.z);
    float ba = aa * ${BARGE_Z.toFixed(1)} / uCam.z;
    float bp = uPt * ${BARGE_Z.toFixed(1)} / uCam.z;
    float hull = clamp((3.6 + b.y * 0.5 - abs(b.x)) / ba + 0.5, 0.0, 1.0) * clamp((0.62 - b.y) / ba + 0.5, 0.0, 1.0) * clamp(b.y / ba + 0.5, 0.0, 1.0);
    float rack = clamp((0.30 - abs(abs(b.x) - 1.6)) / ba + 0.5, 0.0, 1.0) * clamp((1.05 - b.y) / ba + 0.5, 0.0, 1.0) * step(0.0, b.y);
    float shade = exp(-max(-b.y, 0.0) * 0.8) * clamp((3.6 - abs(b.x)) / 1.0, 0.0, 1.0) * step(b.y, 0.0);
    wat *= 1.0 - 0.6 * shade;
    wat = mix(wat, vec3(0.006, 0.006, 0.012) + amb * 0.10 * smoothstep(0.2, 0.7, b.y), max(hull, rack));
    vec2 l = vec2(abs(b.x) - 3.3, b.y - 0.85);
    wat += vec3(1.0, 0.55, 0.22) * exp(-dot(l, l) / (bp * bp * 0.8)) * uDim * 0.9;
    col = wat + col;
  }
  // wide halation around the brightest breaks
  vec3 g = textureLod(uScene, vUv, 4.0 + uLod).rgb;
  if (uQ > 1.0 && d <= 0.0) {
    // so coarse a mip shows its texels as boxes: a ring of taps rounds them off
    vec2 e = exp2(3.5 + uLod) / uRes;
    vec3 b = textureLod(uScene, vUv, 3.5 + uLod).rgb * 2.0;
    for (int i = 0; i < 8; i++) {
      float an = float(i) * 0.7853982 + 0.39;
      b += textureLod(uScene, vUv + e * (i % 2 == 0 ? 0.75 : 1.4) * vec2(cos(an), sin(an)), 3.5 + uLod).rgb;
    }
    g = mix(g, b * 0.1, tier(2.0));
  }
  col += (d > 0.0 ? 0.0 : 1.0) * max(g - 0.10, 0.0) * 0.05;
  // the night is all slow gradients: dither away the 8-bit steps
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(tone(col) + n * tier(2.0) / 255.0, 1.0);
}`;

// Colour programmes: [stars, second colour, pistil], linear. Real chemistry:
// strontium, barium, copper, sodium, charcoal gold, titanium silver.
const GOLD = [1.0, 0.37, 0.065];
const SILVER = [0.85, 0.92, 1.0];
const SHOWS = [
  [GOLD, [0.36, 0.16, 1.0], [1.0, 0.30, 0.55]],               // gold, violet, rose
  [[1.0, 0.07, 0.10], GOLD, SILVER],                          // strontium, gold, silver
  [[0.08, 0.36, 1.0], [0.10, 0.90, 0.85], SILVER],            // copper blue, aqua
  [[1.0, 0.13, 0.50], [0.22, 0.30, 1.0], GOLD],               // magenta, cobalt
  [[0.12, 0.95, 0.34], GOLD, [0.65, 0.35, 1.0]],              // barium, gold, lilac
  [[1.0, 0.30, 0.05], [0.10, 0.75, 1.0], [1.0, 0.85, 0.55]],  // amber, cyan
];

// k drag, g gravity, life, tail, width, stars, segments, glitter, sink, gain
const KIND = [
  { k: 1.9, g: 3.4, life: 2.3, tail: 0.27, w: 0.115, n: 900, seg: 5, glit: 0, sink: 0, gain: 3.4 },
  { k: 1.5, g: 3.6, life: 2.7, tail: 1.25, w: 0.080, n: 560, seg: 10, glit: 1, sink: 1.3, gain: 2.5 },
  { k: 1.25, g: 5.2, life: 4.0, tail: 1.9, w: 0.090, n: 640, seg: 14, glit: 1, sink: 1.5, gain: 3.2 },
  { k: 1.7, g: 3.0, life: 1.7, tail: 0.42, w: 0.125, n: 176, seg: 8, glit: 0, sink: 0, gain: 4.6 },
  { k: 1.4, g: 5.0, life: 2.4, tail: 1.25, w: 0.075, n: 520, seg: 11, glit: 1, sink: 1.4, gain: 2.6 },
  { k: 1.9, g: 3.0, life: 1.9, tail: 0.20, w: 0.125, n: 600, seg: 5, glit: 0, sink: 0, gain: 3.8 },
  { k: 1.8, g: 3.2, life: 2.5, tail: 0.10, w: 0.125, n: 900, seg: 3, glit: 0, sink: 0, gain: 2.6 },
  { k: 1.8, g: 3.2, life: 2.1, tail: 0.20, w: 0.100, n: 1300, seg: 5, glit: 0, sink: 0, gain: 3.4 },
  { k: 1, g: 0, life: 1, tail: 0.85, w: 0.085, n: 34, seg: 10, glit: 1, sink: 1.6, gain: 3.2 },
  { k: 1, g: 0, life: 1, tail: 0.10, w: 0.062, n: BARGES * 380, seg: 4, glit: 0, sink: 0, gain: 1.35 },
  { k: 1.3, g: 9.0, life: 1.3, tail: 0.40, w: 0.140, n: 70, seg: 7, glit: 1, sink: 1.2, gain: 3.4 },
  { k: 3, g: 1.0, life: 0.16, tail: 0.03, w: 0.30, n: 80, seg: 2, glit: 0, sink: 0, gain: 12 },
  { k: 1.1, g: 3.2, life: 1.9, tail: 0.26, w: 0.21, n: 384, seg: 5, glit: 1, sink: 0.8, gain: 7.5 },
  { k: 1, g: 0, life: 0.05, tail: 0.01, w: 1.6, n: 1, seg: 2, glit: 0, sink: 0, gain: 2.2 },
];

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
    this.high = 0;
    this.pen = { x: 0.1, y: 0.4, on: 0, flare: 0, t: 0, down: false };
    this.tune = new Float32Array(TUNE * 4);
    this.show = 0;
    this.serial = 1;
    this.qx = 0.37;
    this.bank = 0.55;
    this.act = 0;
    this.asp = 16 / 9;
    this.primed = false;
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pNoise ||= this.gl.program(NOISE_FRAG);
    this.pSmoke ||= this.gl.program(SMOKE_FRAG);
    this.pSky ||= this.gl.program(SKY_FRAG);
    this.pStar ||= this.gl.program(STAR_FRAG, STAR_VERT);
    this.pPost ||= this.gl.program(POST_FRAG);
  }

  release() {
    if (!this.gl?.ok) return;
    this.q = undefined;
    this.strip = 0;
    for (const n of ['noise', 'bake', 'smoke', 'scene']) {
      this.gl.free(this[n]);
      this[n] = null;
    }
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pNoise, this.pSmoke, this.pSky, this.pStar, this.pPost)) {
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

    k.pass(this.pSmoke, U, this.smoke);
    U.uSmoke = this.smoke;
    k.pass(this.pSky, U, this.scene);
    this._stars(k, gl, U);
    this._mip(this.scene);
    U.uScene = this.scene;
    k.pass(this.pPost, U, null);
    k.blit(ctx, w, h);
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
    k.use(p, { uCam: U.uCam, uJet: this.jet, uTune: this.tune, uFC: U.uFC, uWind: 0.55, uPt: U.uPt, uStd: U.uStd, uQ: this.q }, this.scene);
    gl.bindVertexArray(k.h.vao);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    const u = p.u;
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
    one({ type: 9, seed: 5, pos: [0, 0, BARGE_Z], end: [this.bargeX, 0, 0], a: [1.0, 0.52, 0.18], b: GOLD, c: GOLD, age: this.ph.fountain, life: 1 });
    for (const s of this.live) one(s);
    if (this.trail) {
      one({ type: 12, seed: 9, pos: [CAM_Y + 0.22 * PEN_Z, 0.18 * PEN_Z, PEN_Z], a: this.pal[0], b: this.pal[1], c: SILVER,
        age: 0, life: KIND[12].life, R: this.pen.flare, gain: this.trail });
    }
    gl.disable(gl.BLEND);
  }

  // ---- choreography -------------------------------------------------------

  /** Send up a rocket with a shell; a kick opens it, or its own fuse after T if `fuse`. */
  _launch({ type, x, y, R, Z = 120, T = 1.6, gain = 1, fuse = false }) {
    if (this.live.length >= MAX_SHELLS) return;
    const s = this._colours();
    const wx = x * this.asp * 0.5 * Z;
    const wy = CAM_Y + y * Z;
    const bx = Math.max(-5, Math.min(5, Math.round((x * this.asp * 0.5 * BARGE_Z * 0.8) / this.bargeX)));
    const hot = type === 2 || type === 4 ? GOLD : s[0];
    this.live.push({
      type: 8, seed: this.serial++, pos: [bx * this.bargeX, 0.8, BARGE_Z], end: [wx, wy, Z],
      a: [hot[0] * 0.5 + 0.5, hot[1] * 0.4 + 0.36, hot[2] * 0.4 + 0.14], b: GOLD, c: GOLD,
      age: 0, life: T, fuse, next: { type, R: R * Z, s, gain },
    });
  }

  _colours() {
    const o = [0, 0, 0, 1, 1, 2][Math.floor(Math.random() * 6)];
    return [0, 1, 2].map((i) => this.pal[(i + o) % 3]);
  }

  /** A rocket ready to burst for the next kick. */
  _supply() {
    const n = ++this.kicks, r = Math.random;
    const type = n % 8 === 0 ? this._pick([2, 7]) : this._pick([0, 1, 1, 3, 4, 5, 6, 0]);
    const Z = 112 + r() * 34;
    this._launch({ type, x: this._spot() * 0.92, y: 0.40 + r() * 0.13, R: 0.25, Z, T: this.climb });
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
      const Z = BARGE_Z, i = Math.round(this._spot() * 4);
      this._open({ end: [i * this.bargeX, CAM_Y + 0.17 * Z, Z], next: { type: 0, R: 0.16 * (0.7 + 0.3 * strength) * size * Z, s: this._colours(), gain: 1.1 } }, 0.6);
      return;
    }
    const q = best.age / best.life, Z = mix(best.pos[2], best.end[2], q);
    best.end = [mix(best.pos[0], best.end[0], q), Math.max(CAM_Y + 0.24 * Z, mix(best.pos[1], best.end[1], 1 - (1 - q) ** 2)), Z];
    best.next.R = (0.21 + 0.16 * strength) * small * Z;
    best.life = best.age;                    // the trail stops here and burns out
    best.gone = true;
    this._open(best);
  }

  _open(r, stars = 1) {
    const { type, R, s, gain } = r.next;
    const K = KIND[type];
    const gold = type === 2 || type === 4;
    const size = Math.sqrt(R / 24);
    const more = type === 3 ? 1 : STARS[this.gl.detail];   // a crossette is a counted pattern
    const shell = {
      type, seed: this.serial++, pos: r.end, R, age: 0.06, gain: gain / Math.sqrt(more),
      life: K.life * mix(0.9, 1.12, Math.random()) * mix(0.85, 1.1, clamp01(size - 0.4)),
      n: Math.round(K.n * Math.min(1.7, Math.max(0.6, size * size)) * more * stars / 4) * 4,
      w: K.w * mix(1, size, 0.6) * r.end[2] / 120,
      a: gold ? [1.0, 0.34, 0.055] : type === 1 ? mix3(s[0], GOLD, 0.35) : s[0], b: s[1], c: s[2],
      end: [type === 7 ? 0.45 : 0.62, 0, 0],
    };
    this.live.push(shell);
    const Z = r.end[2];
    this.live.push({ type: 13, seed: 1, pos: r.end, a: [1.0, 0.85, 0.65], b: GOLD, c: GOLD, age: 0, life: KIND[13].life, w: KIND[13].w * mix(1, size, 0.6) });
    this.puffs.unshift({ x: r.end[0] / Z, y: (r.end[1] - CAM_Y) / Z, r: R / Z, age: 0, s: Math.random(), q: gold ? 1 : 0.8 });
    if (this.puffs.length > PUFFS) this.puffs.pop();
  }

  _mine(i, R, spread, lean, n, col, col2, life = KIND[10].life, w = 0) {
    if (this.live.length >= MAX_SHELLS + 14) return;
    this.live.push({
      type: 10, seed: this.serial++, pos: [(i - (BARGES - 1) / 2) * this.bargeX, 0.9, BARGE_Z], end: [spread, lean, 0],
      a: col, b: col2, c: GOLD, age: 0, life, R, n, w,
    });
  }

  /** A hi-hat: sparks around the shells that are open, or low over the barges. */
  _flitter(strength) {
    const open = this.live.filter((s) => s.type < 8 && s.age > 0.12 && s.age < s.life * 0.8).slice(-3);
    const s = open.length ? open[this.serial % open.length] : null;
    const n = Math.round((60 + 110 * this.high) * (0.6 + 0.4 * strength));
    const at = { type: 11, seed: this.serial++, a: [1, 0.96, 0.88], b: SILVER, c: SILVER, age: 0, life: KIND[11].life, n };
    if (s) {
      const r = s.R * (1 - Math.exp(-KIND[s.type].k * s.age)) * 1.05 + 2;
      this.live.push({ ...at, pos: [s.pos[0], s.pos[1] - 1.2 * s.age * s.age, s.pos[2]], end: [r, r, r] });
    } else {
      this.live.push({ ...at, pos: [0, CAM_Y + 0.14 * BARGE_Z, BARGE_Z], end: [this.bargeX * 5.6, 0.10 * BARGE_Z, 6] });
    }
  }

  /** The melody's comet: a head that flies across and back, and where it has been. */
  _write(H, on, dt) {
    const p = this.pen, T = this.tune;
    p.x = fract(p.x + dt / 14);                         // seven seconds each way
    const tri = 1 - Math.abs(p.x * 2 - 1), x = tri * 2 - 1;
    // while the pitch leaps the pen is lifted: strokes are never joined
    const leap = Math.abs(H.pitch - (p.was ?? H.pitch)) / dt;
    p.was = H.pitch;
    const down = on && H.tone > (p.down ? 0.25 : 0.4) && leap < 3.2;
    if (down && !p.down) p.y = H.pitch;
    p.y += (H.pitch - p.y) * (1 - Math.exp(-16 * dt));
    p.on += ((down ? 1 : 0) - p.on) * (1 - Math.exp(-(down ? 20 : 30) * dt));
    p.flare = Math.max(H.note * on, p.flare * Math.exp(-5 * dt));
    const wx = x * 0.43 * this.asp * PEN_Z, wy = CAM_Y + (0.07 + 0.46 * p.y + 0.035 * (1 - x * x)) * PEN_Z;
    for (let i = 0; i < TUNE; i++) T[i * 4 + 2] += dt;
    p.t += dt;
    if (p.t > 0.06 || down !== p.down) {
      T.copyWithin(4, 0, (TUNE - 1) * 4);
      p.t = 0;
    }
    p.down = down;
    // the head is always the newest point; a gap is a point without strength
    T.set([wx, wy, 0, down ? 0.35 + 0.65 * p.on : 0], 0);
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
    this.bargeX = Math.min(24, (this.asp * BARGE_Z * 0.94) / BARGES);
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
      const at = (type, x, y, R, Z) => this._open({ end: [x * this.asp * 0.5 * Z, CAM_Y + y * Z, Z], next: { type, R: R * Z, s: this._colours(), gain: 1 } });
      at(2, 0, 0.47, 0.38, 105);
      at(1, -0.62, 0.40, 0.27, 130);
      at(1, 0.62, 0.40, 0.27, 130);
      for (let i = 0; i < BARGES; i++) this._mine(i, 42, 0.45, (i / (BARGES - 1) - 0.5) * 0.9, 48, this.pal[i % 2], GOLD);
    }
    if (H.snare) {
      // blades of silver, low over the water, by turns inwards and outwards
      this.blade = 1 - this.blade;
      const R = (120 + 45 * H.snare) * Math.min(1, this.asp / 1.6);
      for (const s of [-1, 1]) {
        const i = this.blade ? (BARGES - 1) / 2 + s * 5 : (BARGES - 1) / 2 + s;
        this._mine(i, R, 0.20, (this.blade ? -s : s) * 1.27, 64, SILVER, SILVER, 0.42, 0.18);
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
    this.live = this.live.filter((s) => s.age < s.life * 1.1 + (s.type === 8 ? 0.7 : s.type === 10 ? 0.8 : s.type > 10 ? 0.12 : 1.5));

    // --- slow phases, all wrapped where the noise tile wraps
    P.fountain = fract(P.fountain + dt * 0.72);
    P.tw = (P.tw + dt) % (TAU * 1000);
    P.pan = (P.pan + dt * 0.05) % TAU;
    [0.0042, 0.0085, 0.0021, 0.0011].forEach((v, i) => { P.d[i] = fract(P.d[i] + v * dt); });
    [0.010, 0.016, -0.021, 0.027, 0.045, -0.052].forEach((v, i) => { P.w[i] = fract(P.w[i] + v * dt); });
    const camX = 4 * Math.sin(P.pan);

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
      const c = mix3(s.a, s.b, s.type === 2 || s.type === 4 || s.type === 6 ? 0 : clamp01((t - 0.3) * 4));
      const y = (s.pos[1] - CAM_Y - 1.2 * s.age * s.age) / Z;
      lit.push([(s.pos[0] - camX) / Z, s.type === 10 ? 0.03 : y, s.type === 10 ? 0.10 : (0.35 + 0.75 * (1 - Math.exp(-s.age * 2))) * s.R / Z + 0.05,
        c.map((v) => (v + 0.03 + 0.3 * Math.exp(-s.age * 9)) * e)]);
    }
    lit.sort((a, b) => sum3(b[3]) - sum3(a[3]));
    this.uLit.fill(0);
    this.uLitC.fill(0);
    const L = [0.004, 0.004, 0.012, 0.004, 0.004, 0.012];
    lit.forEach(([x, y, r, c], i) => {
      if (i < LIGHTS) {
        this.uLit.set([x, y, r, 1], i * 4);
        this.uLitC.set(c.map((v) => v * 0.56), i * 3);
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
    this.puffs.forEach((p, i) => {
      p.age += dt;
      const g = 1 - Math.exp(-p.age * 1.1);
      this.uPuff.set([p.x + 0.010 * p.age - camX / 130, p.y - 0.012 * g - 0.002 * p.age, p.r * (0.55 + 0.55 * g) + 0.006 * p.age,
        p.q * 0.62 * clamp01(p.age * 1.4) * Math.exp(-((p.age / 6.5) ** 2))], i * 4);
      this.uPuffS[i] = p.s;
    });

    const c0 = mix3(this.pal[0], nx[0], m);
    const c1 = mix3(this.pal[1], nx[1], m);
    return {
      uNoise: this.noise, uLit: this.uLit, uLitC: this.uLitC, uPuff: this.uPuff, uPuffS: this.uPuffS,
      uDrift: P.d, uBank: this.bank,
      uAmb: [(A[0] + A[3]) * 0.5 * 0.07 + 0.006, (A[1] + A[4]) * 0.5 * 0.07 + 0.006, (A[2] + A[5]) * 0.5 * 0.07 + 0.018],
      uAmbL: A.slice(0, 3), uAmbR: A.slice(3, 6),
      uC0: c0, uC1: c1, uFC: [...c0, ...c1],
      uPan: camX / 130, uTw: P.tw, uHigh: this.high, uSlam: this.slam,
      uCam: [camX, CAM_Y, 1],
      uWave: P.w.slice(0, 4), uWave2: [P.w[4], P.w[5], 0, 0],
      uBargeX: this.bargeX,
    };
  }
}

const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sum3 = (a) => a[0] + a[1] + a[2];
