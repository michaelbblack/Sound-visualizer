/**
 * Event Horizon: flying round a supermassive black hole.
 *
 * Every pixel follows a real light path. In Schwarzschild space a ray stays in
 * one plane, so instead of marching in 3D the shader integrates the orbit
 * equation u'' = -u + 1.5 u^2 (u = 1/r, by angle) a few dozen scalar steps.
 * The angles at which that plane cuts the accretion disc are known exactly, so
 * the disc, its image bent over and under the shadow, and the thin higher
 * order images inside the photon ring all come out crisp and free of banding.
 *
 * The disc is a stack of parallax layers of streaky turbulence, sheared by
 * Keplerian rotation (two copies that reset out of phase, so it never winds
 * up), Doppler beamed and redshifted. The sky (Milky Way, dust, nebulae) is
 * baked once as densities and coloured live; stars are drawn per pixel so they
 * stay sharp however much they are lensed. Dust streaks past the lens.
 *
 * Who plays what (audio.hear, never plain loudness):
 *  - kick: gravity itself punches. The mass jumps, so the shadow swells and
 *    the bent sky lurches round it, and a push runs out through the disc;
 *  - bass line: a two-armed density wave bends the whole disc for as long as
 *    a note is held, wide open arms for a low note, tightly wound for a high
 *    one. The polar jets swell with it and reach as high as the note;
 *  - snare: a fan of the near disc flares up, left and right in turn;
 *  - hi-hats: a scatter of stars and dust motes glint;
 *  - melody: a thin ring in the jets' colour sits at the radius of the pitch
 *    (high is close in), and each note sends a hot spot into orbit there;
 *  - drop: the hole rings down like after a merger, with three pushes.
 * In silence it turns slowly with short jets. Nothing follows the beat clock.
 *
 * kit.detail sets the length of an integration step, the finest structure in
 * the disc and how much dust there is. From tier 2 on, larger sky and disc
 * maps are baked a slice per frame and take over when they are complete.
 */
import { GLKit } from '../lib/glhost.js?v=10';

const WAVES = 5;       // kick waves in the disc at once
const NOTES = 3;       // melody hot spots in orbit at once
const BUDGET = 1.9e6;  // standard pixel budget
// Maps are baked in slices, one per frame. `extra`: octaves added
const SKY = { size: 2048, strips: 16, extra: 0 };      // octahedral sky map
const SKY_HI = { size: 4096, strips: 128, extra: 1 };
const TILE = { size: 1024, strips: 1, extra: 0 };      // disc turbulence
const TILE_HI = { size: 2048, strips: 32, extra: 2 };
// by kit.detail: integration step (radians), dust motes
const TIERS = [{ step: 0.135, dust: 300 }, { step: 0.115, dust: 300 }, { step: 0.090, dust: 390 }, { step: 0.066, dust: 480 }];
const SWEEP = 8.74;    // how far round a ray is followed
const MAX_STEPS = 136;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
`;

const HASH = `
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec3 p) { return vec3(pcg(uvec3(p + 32768))) / 4294967295.0; }
`;

// tileable turbulence for the disc. x runs along the orbit, y across it.
// r = broad streaks, g = clouds, b = fine threads, a = knots
const TILE_FRAG = `${HEAD}${HASH}
uniform int uExtra;
float vn(vec2 p, ivec2 per, int seed) {
  vec2 f = fract(p);
  ivec2 i = ivec2(floor(p));
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 a = ((i % per) + per) % per, b = (a + 1) % per;
  return mix(mix(hash3(ivec3(a, seed)).x, hash3(ivec3(b.x, a.y, seed)).x, f.x),
             mix(hash3(ivec3(a.x, b.y, seed)).x, hash3(ivec3(b, seed)).x, f.x), f.y);
}
float fbm(vec2 uv, ivec2 per, int seed) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vn(uv * vec2(per), per, seed + i);
    per *= 2; a *= 0.5;
  }
  // finer still, about a mean of zero so nothing coarser changes
  for (int i = 5; i < 7; i++) {
    if (i >= 5 + uExtra) break;
    s += a * (vn(uv * vec2(per), per, seed + i) - 0.5);
    per *= 2; a *= 0.5;
  }
  return s / 0.96875;
}
void main() {
  vec2 w = vec2(fbm(vUv, ivec2(3, 4), 11), fbm(vUv, ivec2(4, 5), 23)) - 0.5;
  vec2 p = vUv + w * vec2(0.10, 0.10);
  float broad = fbm(p, ivec2(3, 22), 31);
  float cloud = fbm(vUv + w * 0.22, ivec2(5, 7), 47);
  float t = fbm(p + w.yx * 0.03, ivec2(4, 46), 59);
  float thread = pow(clamp(1.0 - abs(t * 2.0 - 1.0) * 2.6, 0.0, 1.0), 2.0);
  float knots = fbm(p, ivec2(14, 34), 71);
  o = vec4(smoothstep(0.22, 0.80, broad), smoothstep(0.24, 0.76, cloud), thread, smoothstep(0.52, 0.80, knots));
}`;

// the sky as densities: r = Milky Way glow, g = dust, b / a = two nebulae
const SKY_FRAG = `${HEAD}${HASH}
uniform int uExtra;
float vn(vec3 p) {
  vec3 f = fract(p);
  ivec3 i = ivec3(floor(p));
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  #define H(a, b, c) hash3(i + ivec3(a, b, c)).x
  return mix(mix(mix(H(0,0,0), H(1,0,0), f.x), mix(H(0,1,0), H(1,1,0), f.x), f.y),
             mix(mix(H(0,0,1), H(1,0,1), f.x), mix(H(0,1,1), H(1,1,1), f.x), f.y), f.z);
}
const mat3 R = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int n) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= n) break;
    s += a * vn(p); w += a;
    p = R * p * 2.03 + 7.1; a *= 0.63;
  }
  if (uExtra > 0 && n > 4) s += a * (vn(p) - 0.5);
  return s / w;
}
float ridged(vec3 p, int n) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= n) break;
    float v = 1.0 - abs(vn(p) * 2.0 - 1.0);
    s += a * v * v; w += a;
    p = R * p * 2.07 + 3.7; a *= 0.66;
  }
  if (uExtra > 0) {
    float v = 1.0 - abs(vn(p) * 2.0 - 1.0);
    s += a * (v * v - 0.42);
  }
  return s / w;
}
void main() {
  vec2 e = vUv * 2.0 - 1.0;
  vec3 d = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float k = max(-d.z, 0.0);
  d.x += d.x >= 0.0 ? -k : k;
  d.y += d.y >= 0.0 ? -k : k;
  d = normalize(d).xzy;
  vec3 q = d * 2.2;
  vec3 w = vec3(fbm(q + 11.0, 4), fbm(q + 37.0, 4), fbm(q + 71.0, 4)) - 0.5;
  // the galactic plane, tilted across the disc's
  float lat = dot(d, normalize(vec3(0.46, 0.80, -0.38))) + w.x * 0.30;
  float band = exp(-lat * lat * 7.0);
  float core = exp(-lat * lat * 34.0);
  float cl = fbm(d * 5.0 + w * 2.2, 7);
  float glow = band * (0.25 + 1.0 * smoothstep(0.32, 0.72, cl)) * 0.55 + core * 0.45 * cl;
  float dr = ridged(d * 3.4 + w * 2.0 + 5.0, 8);
  float dust = smoothstep(0.42, 0.80, dr + 0.22 * exp(-lat * lat * 90.0)) * (0.35 + 0.65 * band);
  float n1 = fbm(d * 1.7 + w * 2.4 + 20.0, 8);
  float f1 = ridged(d * 4.2 + w * 3.4 + 50.0, 7);
  float n2 = fbm(d * 1.9 - w * 2.4 + 90.0, 8);
  float f2 = ridged(d * 3.6 - w * 3.0 + 130.0, 7);
  float a = smoothstep(0.42, 0.74, n1) * (0.30 + 1.1 * f1 * f1);
  float b = smoothstep(0.44, 0.74, n2) * (0.30 + 1.1 * f2 * f2);
  o = sqrt(clamp(vec4(glow, dust, a, b), 0.0, 1.0));
}`;

const SCENE_FRAG = `${HEAD}${HASH}
uniform vec2 uRes;
uniform sampler2D uSky, uTile;
uniform vec3 uCam, uRight, uUp, uFwd;
uniform float uFocal, uSkyOn, uHigh, uTw;
uniform float uMass;            // of the hole, 1 at rest
uniform vec3 uArm;              // bass: strength, winding, phase
uniform vec3 uFlare;            // snare: angle, front radius, strength
uniform vec2 uHat;              // hi-hat: which stars, strength
uniform vec3 uNote[${NOTES}];   // melody: radius, angle, strength
uniform vec2 uTone;             // and the ring of the held pitch: radius, strength
uniform float uStep;            // integration step
uniform float uSkyN;            // texels of the sky map per radian
uniform float uFine;            // 0..1, extra filaments in the disc
uniform float uStdY;            // picture height at the standard tier, at most uRes.y
uniform vec4 uSpin;             // rigid turn, shear phase 0..1, cycle ids of the two layers
uniform vec2 uWave[${WAVES}];   // radius, strength
uniform vec3 uHot, uMid, uCool, uNebA, uNebB, uMilk, uJetC;
uniform vec4 uJet;              // strength, knot phase, height, width

const float TAU = 6.2831853;
const float PI = 3.14159265;
const float RIN = 2.55, ROUT = 15.5;

float erfa(float x) {
  x = clamp(x, -3.5, 3.5);
  return tanh(x * (1.1284 + 0.12 * x * x / (1.0 + 0.4 * x * x)));
}

// integral along a segment (length L) of exp(-(x/w)^2), x running a -> b
float slab(float a, float b, float w, float L) {
  float d = b - a;
  if (abs(d) < 0.02 * w) return L * exp(-a * a / (w * w));
  return L * 0.8862 * w / d * (erfa(b / w) - erfa(a / w));
}

vec3 ramp(float t) {
  vec3 c = mix(uCool * 0.30, uCool, smoothstep(0.0, 0.32, t));
  c = mix(c, uMid, smoothstep(0.22, 0.62, t));
  c = mix(c, uHot, smoothstep(0.62, 1.55, t));
  return c;
}

// one sheet of the disc: x = emission, y = density
vec2 sheet(vec2 p, vec2 gx, vec2 gy, float lift, bool fine) {
  float r = max(length(p), 0.5);
  vec2 er = p / r, et = vec2(-er.y, er.x);
  float th = atan(p.y, p.x) / TAU;
  const float N = 3.0, V = 0.19;
  float om = pow(RIN / r, 1.5) * 0.85;           // turns per shear cycle
  vec2 dx = vec2(dot(gx, et) / (r * TAU) * N, dot(gx, er) * V);
  vec2 dy = vec2(dot(gy, et) / (r * TAU) * N, dot(gy, er) * V);
  vec4 s = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float ph = fract(uSpin.y + 0.5 * float(i));
    float id = i == 0 ? uSpin.z : uSpin.w;
    float w = 1.0 - abs(ph * 2.0 - 1.0);
    vec2 q = vec2((th - uSpin.x - om * (ph - 0.5)) * N + id * 0.381 + lift * 0.7, r * V + id * 0.237 + lift);
    // shear stretches the footprint too
    float sh = om * 1.5 / r * (ph - 0.5) * N / V;
    s += w * textureGrad(uTile, q, dx + vec2(dx.y * sh, 0.0), dy + vec2(dy.y * sh, 0.0));
  }
  if (uFine > 0.0 && fine) {
    // filaments between the filaments, gone before they reach a pixel
    float ph = fract(uSpin.y), w = 1.0 - abs(ph * 2.0 - 1.0), n = 0.0;
    vec2 k = vec2(3.0, 5.0);
    float fade = uFine * (1.0 - smoothstep(0.10, 0.45, length(vec2(dx.y, dy.y)) * k.y * 22.0));
    if (fade > 0.0) {
      for (int i = 0; i < 2; i++) {
        float p2 = i == 0 ? ph : fract(ph + 0.5);
        float id = i == 0 ? uSpin.z : uSpin.w;
        float sh = om * 1.5 / r * (p2 - 0.5) * N / V;
        vec2 q = vec2((th - uSpin.x - om * (p2 - 0.5)) * N + id * 0.381 + lift * 0.7, r * V + id * 0.237 + lift);
        n += (i == 0 ? w : 1.0 - w) * (textureGrad(uTile, q * k + 0.37, (dx + vec2(dx.y * sh, 0.0)) * k, (dy + vec2(dy.y * sh, 0.0)) * k).r - 0.5);
      }
      s.r *= 1.0 + 0.55 * n * fade;
      s.b *= 1.0 + 0.90 * n * fade;
    }
  }
  float fw = min(length(vec2(dot(gx, er), dot(gy, er))), 1.6);
  float edge = smoothstep(RIN - 0.05 - fw, RIN + 0.55 + fw, r) * (1.0 - smoothstep(8.0, ROUT, r + (s.g - 0.5) * 4.0));
  float den = (0.10 + 0.95 * s.r) * (0.25 + 1.05 * s.g);
  // ragged gaps open towards the rim
  den = mix(den, den * smoothstep(0.12, 0.6, s.g * 0.6 + s.r * 0.55), smoothstep(4.0, 11.0, r));
  float em = den * (0.10 + 1.15 * s.r * s.r) + s.b * 0.75 * (0.15 + s.g) + s.a * s.g * 0.45;
  return vec2(em, den) * edge;
}

// colour (premultiplied) and opacity of the disc where a ray crosses it
vec4 disc(vec3 p, vec3 dir, vec3 gx, vec3 gy, float order) {
  float r = length(p.xz);
  if (r < RIN - 1.4 || r > ROUT + 2.2) return vec4(0.0);
  float ny = max(abs(dir.y), 0.10);
  vec2 slope = dir.xz / ny;
  float H = 0.05 + 0.022 * r;
  // the kick pushes matter outwards as its wave passes, the bass bunches it
  // into two arms: both only move the point where the turbulence is read
  float an = atan(p.z, p.x), wv = 0.0, push = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWave[i].y <= 0.0) continue;
    float x = r - uWave[i].x - 0.30 * sin(an * 2.0 - r * 0.5 + float(i) * 2.0);
    wv += uWave[i].y * exp(-x * x * (x > 0.0 ? 14.0 : 1.6));
    push += uWave[i].y * exp(-x * x * 0.7);
  }
  float aph = 2.0 * an + uArm.y * (r - 6.0) - uArm.z;
  float arm = uArm.x * smoothstep(2.8, 4.0, r) * (1.0 - smoothstep(12.0, 15.0, r));
  float off = min(0.7 * push, 0.9) + 0.55 * arm * sin(aph);
  vec2 q = p.xz * max(1.0 - off / max(r, 0.5), 0.1);
  vec2 s = sheet(q, gx.xz, gy.xz, 0.0, order < 0.5);
  if (order < 0.5) {
    vec2 a = sheet(q - slope * H, gx.xz, gy.xz, 0.31, true);
    vec2 b = sheet(q + slope * H, gx.xz, gy.xz, 0.67, false);
    s = vec2(a.x * 0.62 + s.x * 0.62 * exp(-a.y * 0.7) + b.x * 0.62 * exp(-(a.y + s.y) * 0.7), (a.y + s.y + b.y) * 0.5);
  }
  // orbital speed, beaming and redshift
  // capped below light speed: inside r = 1.5 there is no orbit, only a NaN
  float v = min(sqrt(0.5 / max(r - 1.0, 0.4)), 0.95);
  vec3 vel = vec3(-p.z, 0.0, p.x) / r * v;
  float g = sqrt(1.0 - v * v) / (1.0 + dot(vel, dir)) * sqrt(1.0 - 1.0 / r) * 1.25;
  float beam = g * g * sqrt(g);
  float crest = 1.0 + 0.8 * arm * cos(aph);
  s *= vec2(crest, 0.5 + 0.5 * crest);
  float heat = pow(RIN / r, 0.75);
  float T = heat * (0.42 + 0.62 * s.x) * mix(1.0, g, 0.85) + 0.10 * wv + 0.10 * arm * cos(aph);
  float I = s.x * beam * (0.16 + 1.05 * heat * heat) * (0.47 + 0.65 * wv);
  I *= mix(1.0, min(1.0 / ny, 3.0), 0.30);
  I = 2.5 * I / (I * 1.25 + 1.6);           // shoulder: keep the streaks inside the glare
  vec3 c = ramp(T) * I;
  float fil = min(s.x, 1.3);
  if (uFlare.z > 0.004) {
    // snare: a wedge of the disc sets its own filaments alight
    float da = abs(mod(an - uFlare.x + PI, TAU) - PI);
    float fan = (1.0 - smoothstep(0.08, 0.42, da)) * smoothstep(uFlare.y, uFlare.y - 2.0, r) * smoothstep(RIN, RIN + 0.8, r);
    c += mix(uHot, uMid, 0.35) * 2.6 * uFlare.z * fan * fil * fil * (0.10 + fil);
  }
  // melody: the ring at the pitch, and notes that go round it with a tail
  float x0 = (r - uTone.x) / 0.16, mel = uTone.y * exp(-x0 * x0);
  for (int i = 0; i < ${NOTES}; i++) {
    if (uNote[i].z <= 0.0) continue;
    float x = (r - uNote[i].x) / 0.42, back = mod(uNote[i].y - an + 0.25, TAU);
    mel += uNote[i].z * exp(-x * x) * smoothstep(0.0, 0.25, back) * (1.0 - smoothstep(0.25, 1.45, back));
  }
  mel *= smoothstep(RIN, RIN + 0.5, r);
  c = mix(c, uJetC * uJetC * (0.25 + 1.9 * fil * fil), 0.85 * min(mel, 1.0));      // recoloured, not brightened
  float al = 1.0 - exp(-s.y * 3.4 / mix(ny, 1.0, 0.45));
  return vec4(c, al);
}

vec4 skyMap(vec3 d, float foot) {
  d = d.xzy;
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 e = d.xy;
  if (d.z < 0.0) e = (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0);
  vec4 s = textureLod(uSky, e * 0.5 + 0.5, clamp(log2(foot * uSkyN), 0.0, 6.0));
  return s * s;
}

// one star per cell of a grid on the cube faces
vec3 stars(vec3 d, float N, int seed, float size, float foot, float dens, float gain) {
  vec3 a = abs(d);
  int face; vec2 q; float m;
  if (a.x >= a.y && a.x >= a.z) { m = a.x; q = d.yz; face = d.x > 0.0 ? 0 : 1; }
  else if (a.y >= a.z) { m = a.y; q = d.xz; face = d.y > 0.0 ? 2 : 3; }
  else { m = a.z; q = d.xy; face = d.z > 0.0 ? 4 : 5; }
  q = q / m * N;
  ivec2 c = ivec2(floor(q));
  vec3 h = hash3(ivec3(c, seed * 8 + face));
  vec3 h2 = hash3(ivec3(c.yx + 977, seed * 8 + face));
  if (h.z > dens) return vec3(0.0);
  float sz = max(size, foot * 0.75);
  float mg = min(max(size, foot * 0.75 * uRes.y / uStdY) * N * 2.4, 0.45);   // the same place at every resolution
  vec2 s = vec2(c) + mg + (1.0 - 2.0 * mg) * h.xy;
  vec2 dl = (q - s) / N * m;
  float x = dot(dl, dl) / (sz * sz);
  float lim = 1.0 - smoothstep(0.7, 1.0, 2.0 * max(abs(q.x - float(c.x) - 0.5), abs(q.y - float(c.y) - 0.5)));
  float mag = 0.07 + 0.93 * pow(h2.x, 9.0);
  float tw = 1.0 + (0.18 + 0.5 * uHigh) * sin(uTw * (1.0 + floor(h2.z * 4.0)) + h2.y * TAU);
  vec3 col = mix(vec3(1.0, 0.62, 0.36), vec3(0.50, 0.70, 1.0), smoothstep(0.15, 0.75, h2.y));
  col = mix(col, vec3(1.0), 0.35);
  float e = size * size / (sz * sz);
  // hi-hats: one in seven of the larger stars flares, big enough to see
  if (seed > 2 && uHat.y > 0.01 && fract(h2.y * 31.0 + uHat.x) < 0.14) {
    float big = max(2.6 * 0.75 / (uStdY * uFocal * 0.5), sz * 1.5);
    vec2 room = min(s - vec2(c), vec2(c) + 1.0 - s);       // stay round: end inside the cell
    big = min(big, 0.52 * min(room.x, room.y) / N * m);
    col = mix(col, vec3(1.0), 0.4);
    return col * uHat.y * 2.6 * (exp(-dot(dl, dl) / (big * big)) + 0.05 * lim / (1.0 + dot(dl, dl) / (big * big) * 0.5));
  }
  return col * mag * tw * gain * max(e, 0.12) * (exp(-x) + 0.05 * mag * lim / (1.0 + x * 0.25));
}

vec3 sky(vec3 d, float foot) {
  vec4 s = skyMap(d, foot);
  float ext = exp(-s.g * 2.6);
  vec3 c = mix(uNebB, uNebA, 0.5 + 0.5 * d.y) * 0.045;
  c += uMilk * s.r * (0.20 + 0.75 * s.r);
  c += uNebA * s.b * (0.22 + 0.8 * s.b) + uNebB * s.a * (0.22 + 0.8 * s.a);
  c += mix(uNebA, vec3(1.0), 0.4) * s.b * s.b * s.b * 0.8;
  c *= mix(ext, 1.0, 0.10);
  // dust lanes glow faintly where a nebula lights them
  c += mix(uCool, uNebB, 0.4) * s.g * (s.r + s.a) * 0.10;
  float dn = clamp(0.35 + 1.1 * s.r, 0.0, 1.0);
  float px = 0.75 / (uStdY * uFocal * 0.5);        // stars keep their size on a sharper picture
  float st = max(px, 0.00065);
  vec3 q = stars(d, 150.0, 1, st, foot, dn * 0.7, 0.30)
         + stars(d, 74.0, 2, st * 1.05, foot, dn * 0.55, 0.6)
         + stars(d, 31.0, 3, st * 1.25, foot, 0.6, 1.7)
         + stars(d, 9.0, 4, st * 1.9, foot, 0.7, 6.0);
  return (c + q * mix(ext, 1.0, 0.25)) * uSkyOn;
}

void main() {
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  vec3 rd = normalize(uFwd * uFocal + uRight * uv.x + uUp * uv.y);
  float rc = length(uCam);
  vec3 e1 = uCam / rc;
  float cr = dot(rd, e1);
  vec3 e2 = rd - e1 * cr;
  float sn = max(length(e2), 1e-4);
  e2 /= sn;
  float u = 1.0 / rc;
  float v = -u * cr / sn;
  float ib2 = v * v + u * u - uMass * u * u * u;   // 1 / b^2, conserved
  float f0 = atan(-e1.y, e2.y + 1e-6);
  f0 -= PI * floor(f0 / PI);                        // first cut through the disc plane

  vec3 hit0 = vec3(0.0), hit1 = vec3(0.0), hit2 = vec3(0.0);
  vec3 dir0 = vec3(0.0, 1.0, 0.0), dir1 = dir0, dir2 = dir0;
  vec3 glow0 = vec3(0.0), glow1 = glow0, glow2 = glow0;
  int cut = 0;
  bool out_ = false;
  float fEnd = 0.0, f = 0.0;
  vec3 p0 = uCam;
  float acc = -u + 1.5 * uMass * u * u;
  float DP = uStep;
  int steps = int(ceil(${SWEEP.toFixed(2)} / DP - 0.01));
  for (int i = 0; i < ${MAX_STEPS}; i++) {
    if (i >= steps) break;
    float u1 = u + v * DP + 0.5 * acc * DP * DP;
    float acc1 = -u1 + 1.5 * uMass * u1 * u1;
    float v1 = v + 0.5 * (acc + acc1) * DP;
    float fc = f0 + PI * float(cut);
    if (fc >= f && fc < f + DP && cut < 3) {
      float s = (fc - f) / DP, s2 = s * s, s3 = s2 * s;
      float uc = u * (2.0 * s3 - 3.0 * s2 + 1.0) + u1 * (3.0 * s2 - 2.0 * s3) + DP * (v * (s3 - 2.0 * s2 + s) + v1 * (s3 - s2));
      if (uc > 0.02 && uc < 0.9) {
        float vc = mix(v, v1, s);
        vec3 er = cos(fc) * e1 + sin(fc) * e2, ef = -sin(fc) * e1 + cos(fc) * e2;
        vec3 hp = er / uc, hd = normalize(ef - er * vc / uc);
        if (cut == 0) { hit0 = hp; dir0 = hd; }
        else if (cut == 1) { hit1 = hp; dir1 = hd; }
        else { hit2 = hp; dir2 = hd; }
      }
      cut++;
    }
    f += DP;
    // light scattered along the way: hazy disc atmosphere and the jets
    float ue = max(u1, 0.022);
    vec3 p1 = (cos(f) * e1 + sin(f) * e2) / ue;
    if (u1 > 0.022 || u > 0.022) {
      vec3 dl = p1 - p0;
      float L = length(dl);
      vec3 pm = 0.5 * (p0 + p1);
      float rm = length(pm.xz);
      vec3 gl = vec3(0.0);
      if (min(abs(p0.y), abs(p1.y)) < 2.5 && rm < 20.0) {
        float hz = slab(p0.y, p1.y, 0.22 + 0.05 * rm, L) * exp(-rm * 0.24) * smoothstep(1.4, 3.4, rm);
        gl += mix(uMid, uCool, smoothstep(3.0, 10.0, rm)) * hz * 0.09;
      }
      float A = dot(dl.xz, dl.xz) + 1e-5;
      float sc = -dot(p0.xz, dl.xz) / A;
      vec3 pc = p0 + dl * clamp(sc, 0.0, 1.0);
      float y = abs(pc.y);
      vec2 off = p0.xz + dl.xz * sc;
      float d2 = dot(off, off);
      float w = (0.16 + 0.085 * y) * uJet.w;
      if (d2 < w * w * 14.0 && y > 0.9 && y < uJet.z * 1.4) {
        float sa = sqrt(A);
        float body = 0.0;
        // bright spine inside a wide sheath
        for (int j = 0; j < 2; j++) {
          float ww = j == 0 ? w * 0.42 : w * 1.35;
          float I = L * 0.8862 * ww / sa * (erfa((1.0 - sc) * sa / ww) - erfa(-sc * sa / ww));
          body += I * exp(-d2 / (ww * ww)) * (j == 0 ? 0.85 : 0.13);
        }
        float kn = 0.5 + 0.5 * sin(y * 1.35 - uJet.y);
        float str = 0.30 + 1.5 * kn * kn * kn;
        // it ends in a bow shock at the height of the note
        float tip = (y - uJet.z) / (0.10 * uJet.z);
        str = str * (1.0 - smoothstep(uJet.z * 0.85, uJet.z * 1.05, y)) + 0.8 * exp(-tip * tip);
        gl += uJetC * body * str * uJet.x * smoothstep(0.9, 2.2, y) * exp(-y * 0.13) / (0.35 + w);
      }
      if (cut == 0) glow0 += gl;
      else if (cut == 1) glow1 += gl;
      else glow2 += gl;
    }
    p0 = p1;
    if (u1 <= 0.0) { fEnd = f - DP * u1 / min(u1 - u, -1e-6); out_ = true; break; }
    if (u1 > 0.66 / uMass && v1 > 0.0) break;
    u = u1; v = v1; acc = acc1;
  }

  // derivatives, taken outside all branches
  vec3 far = cos(fEnd) * e1 + sin(fEnd) * e2;
  if (!out_) far = rd;
  vec3 fx = dFdx(far), fy = dFdy(far);
  float pix = 2.0 / (uRes.y * uFocal);
  float foot = clamp(sqrt(max(max(dot(fx, fx), dot(fy, fy)), 1e-12)), pix * 0.3, 0.05);
  vec3 gx0 = clamp(dFdx(hit0), -0.7, 0.7), gy0 = clamp(dFdy(hit0), -0.7, 0.7);
  if (f0 < 1.7) {
    // the near side is hardly bent: exact footprint, no trouble at the inner rim
    float pl = pix * length(hit0 - uCam);
    vec2 al = dir0.xz / max(length(dir0.xz), 1e-3);
    gx0 = vec3(al.x, 0.0, al.y) * min(pl / max(abs(dir0.y), 0.01), 2.0);
    gy0 = vec3(-al.y, 0.0, al.x) * pl;
  }
  vec3 gx1 = clamp(dFdx(hit1), -0.5, 0.5), gy1 = clamp(dFdy(hit1), -0.5, 0.5);

  vec3 col = glow0;
  float T = 1.0, ringT = 1.0;
  vec4 d = disc(hit0, dir0, gx0, gy0, 0.0);
  col += d.rgb; T *= 1.0 - d.a;
  if (f0 < 1.7) ringT = T;
  col += glow1 * T;
  if (cut > 1) { d = disc(hit1, dir1, gx1, gy1, 1.0); col += d.rgb * T; T *= 1.0 - d.a; }
  col += glow2 * T;
  if (cut > 2) { d = disc(hit2, dir2, vec3(0.12), vec3(0.12), 2.0); col += d.rgb * T; T *= 1.0 - d.a; }
  if (out_) col += sky(normalize(far), foot) * T;

  // light piled up on the photon sphere, brighter on the approaching side
  if (cr < 0.0) {
    float b = 1.0 / sqrt(max(ib2, 1e-4));
    float x = b - 2.62 * uMass;
    float wd = max(0.016, pix * rc * 0.8);
    vec3 side = cross(vec3(0.0, 1.0, 0.0), e1);
    float ap = 0.55 - 0.45 * dot(e2, normalize(side + 1e-5));
    float rg = exp(-x * x / (wd * wd)) * 1.5 + 0.10 * exp(-abs(x) * (x > 0.0 ? 5.0 : 9.0));
    col += mix(uMid, uHot, 0.6) * rg * (0.35 + 1.3 * ap) * 1.05 * ringT;
  }

  col = max(col, 0.0) * 1.05;
  col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), 0.04);
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  o = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 1.95)), 1.0);
}`;

// dust near the lens: motion-blurred quads in a box that wraps round the camera
const DUST_VERT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes;
uniform vec3 uCam, uRight, uUp, uFwd, uVel, uDrift;
uniform float uFocal, uStdY, uDust;
uniform vec2 uHat;
out vec2 vQ;
out float vA;
${HASH}
const float BOX = 9.0;
void main() {
  int id = gl_VertexID / 6, c = gl_VertexID % 6;
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0);
  vec3 h = hash3(ivec3(id, 3, 9)), h2 = hash3(ivec3(id, 5, 2));
  vec3 p = (fract(h - uDrift / BOX) - 0.5) * BOX;
  vec3 a = p, b = p + uVel;
  vec3 A = vec3(dot(a, uRight), dot(a, uUp), dot(a, uFwd));
  vec3 B = vec3(dot(b, uRight), dot(b, uUp), dot(b, uFwd));
  vQ = vec2(q.x, q.y);
  vA = 0.0;
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  if (A.z < 0.35 || B.z < 0.35) return;
  float asp = uRes.x / uRes.y;
  vec2 sa = A.xy / A.z * uFocal, sb = B.xy / B.z * uFocal;
  vec2 d = sb - sa;
  float l = length(d);
  d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
  float wd = max((0.0010 + 0.0022 * h2.x * h2.x) / A.z * uFocal, 1.0 / uStdY);
  float hit = fract(h2.z * 31.0 + uHat.x) < 0.12 ? uHat.y : 0.0;      // glints on a hi-hat
  wd += hit * 2.2 / uStdY;
  vec2 s = mix(sa - d * wd, sb + d * wd, q.x) + vec2(-d.y, d.x) * wd * q.y;
  float edge = 1.0 - smoothstep(0.30, 0.48, max(abs(p.x), max(abs(p.y), abs(p.z))) / BOX);
  vA = edge * smoothstep(0.35, 1.2, A.z) * (0.15 + 0.85 * h2.y * h2.y) / (1.0 + l / wd * 0.03) + 0.9 * edge * hit;
  vA *= clamp(uDust - float(id), 0.0, 1.0) * (id < ${TIERS[1].dust} ? 1.0 : 0.55);   // extra motes fade in one by one
  gl_Position = vec4(s.x / asp, s.y, 0.0, 1.0);
}`;
const DUST_FRAG = `#version 300 es
precision highp float;
in vec2 vQ;
in float vA;
out vec4 o;
uniform vec3 uTint;
void main() {
  float x = 1.0 - abs(vQ.x * 2.0 - 1.0);
  float a = vA * exp(-vQ.y * vQ.y * 3.5) * smoothstep(0.0, 0.5, x);
  o = vec4(uTint * a, 1.0);
}`;

// neighbours chosen to crossfade cleanly: gold, magenta, ice, crimson
// hot, mid, cool, nebula A, nebula B, Milky Way, jet (linear rgb)
const RIGS = [
  [[1.0, 0.86, 0.62], [1.0, 0.42, 0.09], [0.62, 0.09, 0.025], [0.04, 0.22, 0.44], [0.12, 0.13, 0.42], [0.78, 0.48, 0.32], [0.35, 0.60, 1.0]],
  [[1.0, 0.82, 0.78], [1.0, 0.13, 0.42], [0.20, 0.04, 0.66], [0.03, 0.27, 0.40], [0.22, 0.08, 0.50], [0.50, 0.46, 0.72], [0.30, 0.85, 1.0]],
  [[0.88, 0.96, 1.0], [0.22, 0.58, 1.0], [0.05, 0.13, 0.62], [0.42, 0.13, 0.08], [0.13, 0.08, 0.42], [0.55, 0.52, 0.66], [0.55, 0.45, 1.0]],
  [[1.0, 0.84, 0.70], [1.0, 0.14, 0.13], [0.40, 0.03, 0.34], [0.03, 0.26, 0.34], [0.10, 0.12, 0.46], [0.60, 0.46, 0.52], [0.40, 0.70, 1.0]],
];
const TAU = Math.PI * 2;
const wrap = (x) => x - TAU * Math.floor(x / TAU);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };

export class EventHorizon {
  constructor() {
    this.name = 'Event Horizon';
    this.fx = { bloom: 0.55, threshold: 0.5, knee: 0.3, vignette: 0.2, grain: 0, sharpen: 0.1 };
    this.ph = { orbit: 0.6, inc: 0.4, dist: 2.2, look: 0, spin: 0, shear: 0, jet: 0, arm: 0, tw: 0, rig: 0 };
    this.cyc = [0, 0];
    this.waves = Array.from({ length: WAVES }, () => ({ r: 99, s: 0 }));
    this.uWave = new Float32Array(WAVES * 2);
    this.waveAt = 0;
    this.kick = this.kickT = this.bass = this.tone = this.high = this.hat = this.hatSeed = 0;
    this.pitchB = 0.3;                   // of the bass line, eased
    this.ringR = 8;
    this.flare = { a: 0, t: 9, s: 0, side: 1 };
    this.notes = Array.from({ length: NOTES }, () => ({ r: 6, a: 0, t: 9, s: 0 }));
    this.uNote = new Float32Array(NOTES * 3);
    this.noteAt = 0;
    this.dropT = 9;
    this.dropWaves = 0;
    this.drift = [0, 0, 0];
    this.cam = null;
    this.vel = [0, 0, 0];
    this.maps = {};
    this.skyOn = 0;
    this.stepNow = this.dustNow = 0;
    this.fine = 0;
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pTile ||= this.gl.program(TILE_FRAG);
    this.pSky ||= this.gl.program(SKY_FRAG);
    this.pScene ||= this.gl.program(SCENE_FRAG);
    this.pDust ||= this.gl.program(DUST_FRAG, DUST_VERT);
  }

  release() {
    if (!this.gl?.ok) return;
    for (const m of Object.values(this.maps)) this.gl.free(m.t);
    this.maps = {};
    this.skyOn = 0;
    this.stepNow = this.dustNow = this.fine = 0;
  }

  _mips(target, aniso) {
    const gl = this.gl.gl;
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
  }

  // One slice of a map. True once the map is ready to use.
  _slice(name, prog, def, wrapMode, aniso) {
    const k = this.gl;
    const gl = k.gl;
    const m = (this.maps[name] ||= { t: k.target(def.size, def.size, { format: 'rgba8', wrap: wrapMode }), at: 0, texels: def.size });
    if (m.at >= def.strips) return true;
    const n = def.size / def.strips;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, m.at * n, def.size, n);
    k.pass(prog, { uExtra: def.extra }, m.t);
    gl.disable(gl.SCISSOR_TEST);
    if (++m.at < def.strips) return false;
    this._mips(m.t, aniso);
    return true;
  }

  // The finer maps hold the same picture: swapping is only a gain in
  // sharpness. Once made they serve every tier, and the first ones are freed.
  _bake() {
    const k = this.gl;
    const M = this.maps;
    const finer = k.detail > 1 && k.gl.getParameter(k.gl.MAX_TEXTURE_SIZE) >= SKY_HI.size;
    const take = (from, to) => { k.free(M[to].t); M[to] = M[from]; M[to].final = true; delete M[from]; };
    if (!M.tile?.final) this._slice('tile', this.pTile, TILE, 'repeat', 8);
    if (!M.sky?.final && !this._slice('sky', this.pSky, SKY, 'clamp', 0)) return;
    if (!finer) return;
    if (!M.tile.final) {
      if (this._slice('tileHi', this.pTile, TILE_HI, 'repeat', 16)) take('tileHi', 'tile');
    } else if (!M.sky.final && this._slice('skyHi', this.pSky, SKY_HI, 'clamp', 0)) take('skyHi', 'sky');
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pTile, this.pSky, this.pScene, this.pDust)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#05060f');
      g.addColorStop(1, '#170d1c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    k.begin(w, h, BUDGET);
    this._bake();
    if (this.maps.sky.final || this.maps.sky.at >= SKY.strips) this.skyOn = Math.min(1, this.skyOn + dt * 1.6);
    const U = this._simulate(audio, dt);
    // tiers glide into each other: a shorter step bends light a hair less
    const q = TIERS[k.detail];
    const m = this.stepNow ? 1 - Math.exp(-3 * dt) : 1;
    this.stepNow += (q.step - this.stepNow) * m;
    this.dustNow += (q.dust - this.dustNow) * m;
    this.fine += ((k.detail > 1 ? (k.detail > 2 ? 1 : 0.6) : 0) - this.fine) * m;
    if (this.fine < 0.004) this.fine = 0;
    if (Math.abs(q.step - this.stepNow) < 1e-4) this.stepNow = q.step;
    U.uStep = this.stepNow;
    U.uDust = this.dustNow;
    U.uFine = this.fine;
    U.uSkyN = this.maps.sky.texels / 2.6;
    U.uStdY = Math.min(k.H, Math.sqrt(Math.min(w * h, BUDGET) * k.H / k.W));
    k.pass(this.pScene, U, null);
    const gl = k.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    k.use(this.pDust, U, null);
    gl.drawArrays(gl.TRIANGLES, 0, Math.ceil(this.dustNow) * 6);
    gl.blendFunc(gl.ONE, gl.ZERO);
    gl.disable(gl.BLEND);
    k.blit(ctx, w, h);
  }

  _simulate(audio, dt) {
    const P = this.ph;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    const h = audio.hear;
    // kick: mass, there within a frame or two and gone in a quarter second. Hits
    // that crowd each other only top it up, so gravity never flutters
    const wave = (v) => { this.waves[this.waveAt++ % WAVES] = { r: 2.3, s: v }; };
    if (h.kick) { const v = 0.55 + 0.45 * h.kick; this.kickT = Math.max(this.kickT, v); wave(v); }
    this.kick = ease(this.kick, this.kickT, 60, 40);
    this.kickT *= Math.exp(-dt / 0.16);
    if (h.drop) { this.dropT = 0; this.dropWaves = 3; }
    if (this.dropWaves && this.dropT >= (3 - this.dropWaves) * 0.12) { this.dropWaves--; wave(1); }
    const td = this.dropT;
    this.dropT = Math.min(9, td + dt);
    const mass = Math.max(0.85, Math.min(1.4, 1 + 0.30 * this.kick + 0.38 * Math.exp(-1.8 * td) * Math.cos(TAU * 1.6 * td)));
    this.waves.forEach((v, i) => {
      v.r = Math.min(99, v.r + dt * 14);
      if (i === this.waveAt % WAVES) v.s *= Math.exp(-10 * dt);      // next to be reused: gone by then
      this.uWave[i * 2] = v.r;
      this.uWave[i * 2 + 1] = v.s * Math.max(0, 1 - v.r / 17) * smooth((v.r - 2.2) / 0.8);
    });

    // bass line (drums stir the low end too, so only what lasts counts)
    const b0 = smooth((h.bass - 0.22) / 0.38) * (1 - 0.7 * Math.max(h.snareEnv, h.kickEnv));
    this.bass = ease(this.bass, b0, 11, 3.5);
    this.pitchB = ease(this.pitchB, h.bassPitch, 7, 7);
    P.arm = wrap(P.arm + dt * 0.9);

    // snare: the flare falls left and right of the near side in turn
    const F = this.flare;
    if (h.snare) { F.side = -F.side; F.a = P.orbit + 0.9 * F.side; F.t = 0; F.s = 0.55 + 0.45 * h.snare; }
    F.t = Math.min(9, F.t + dt);

    if (h.hat) { this.hat = 0.5 + 0.5 * h.hat; this.hatSeed = (this.hatSeed + 0.381966) % 1; }
    else this.hat *= Math.exp(-dt / 0.085);
    this.high = ease(this.high, h.high, 10, 5);

    // melody: high notes are close in, where everything turns faster
    this.tone = ease(this.tone, clamp01((h.tone - 0.22) / 0.5), 14, 5);
    const at = 10.5 - 6.7 * h.pitch;
    this.ringR = ease(this.ringR, at, 10, 10);
    if (h.note && this.tone > 0.12) this.notes[this.noteAt++ % NOTES] = { r: at, a: P.orbit - 0.7, t: 0, s: 0.5 + 0.5 * h.note };
    this.notes.forEach((v, i) => {
      v.t = Math.min(9, v.t + dt * (i === this.noteAt % NOTES ? 5 : 1));      // the oldest makes room
      v.a += dt * (0.5 + 2.6 * Math.pow(3.8 / v.r, 1.5));
      this.uNote.set([v.r, wrap(v.a), v.s * smooth(v.t / 0.05) * smooth((0.9 - v.t) / 0.7)], i * 3);
    });

    const pace = 0.8 + 0.4 * h.low;
    P.orbit = wrap(P.orbit + dt * 0.062 * pace);
    P.inc = wrap(P.inc + dt * 0.061);
    P.dist = wrap(P.dist + dt * 0.083);
    P.look = wrap(P.look + dt * 0.047);
    P.spin = (P.spin + dt * 0.013 * pace) % 1;
    P.jet = wrap(P.jet + dt * 3);
    P.tw = wrap(P.tw + dt * 1.4);
    P.rig = (P.rig + dt / 26) % RIGS.length;
    // the two shear layers take a new piece of texture whenever they reset
    const s0 = P.shear;
    P.shear = (P.shear + dt * 0.095 * pace) % 1;
    if (P.shear < s0) this.cyc[0] = (this.cyc[0] + 1) % 89;
    if (s0 < 0.5 && P.shear >= 0.5) this.cyc[1] = (this.cyc[1] + 1) % 89;

    // camera: a slow orbit, dipping in for a close pass once per distance cycle
    const near = smooth((Math.sin(P.dist) - 0.35) / 0.65);
    const dist = 16.5 - 2.2 * Math.sin(P.look * 2 + 1) - 6.6 * near;
    const inc = 0.215 + 0.17 * Math.sin(P.inc) + 0.04 * Math.sin(P.inc * 2 + 1.3) + 0.05 * near;
    const cam = [Math.cos(P.orbit) * Math.cos(inc) * dist, Math.sin(inc) * dist, Math.sin(P.orbit) * Math.cos(inc) * dist];
    // the hole drifts off centre, towards a third of the frame
    const f0 = norm(cam.map((v) => -v));
    const r0 = norm(cross(f0, [0, 1, 0]));
    const u0 = cross(r0, f0);
    const ox = (0.20 + 0.10 * near) * Math.sin(P.look);
    const oy = 0.05 * Math.sin(P.look * 3 + 0.6) - 0.03;
    const f = norm(f0.map((v, i) => v + r0[i] * ox + u0[i] * oy));
    const roll = 0.20 * Math.sin(P.look + 0.9) + 0.16 * near * Math.cos(P.dist);
    const r1 = norm(cross(f, [0, 1, 0]));
    const u1 = cross(r1, f);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const right = r1.map((v, i) => v * cr + u1[i] * sr);
    const up = cross(right, f);

    // dust: the true camera motion exaggerated, plus infall past the lens
    const c0 = this.cam || cam;
    const sp = 2.6;
    for (let i = 0; i < 3; i++) {
      const v = Math.max(-12, Math.min(12, (cam[i] - c0[i]) / dt * 1.6)) + f[i] * sp;
      this.vel[i] = ease(this.vel[i], v, 5, 5);
      this.drift[i] = (this.drift[i] + this.vel[i] * dt) % 9;
    }
    this.cam = cam;

    const n = Math.floor(P.rig);
    const m = smooth((P.rig - n - 0.55) / 0.45);
    const c = RIGS[n].map((a, j) => blend(a, RIGS[(n + 1) % RIGS.length][j], m));

    // jets stand as high as the bass note, and at full height after a drop
    const jet = this.bass, big = Math.exp(-3 * Math.max(0, td - 0.6)) * (1 - this.pitchB * jet);
    return {
      uSky: this.maps.sky.t, uTile: this.maps.tile.t, uSkyOn: smooth(this.skyOn),
      uCam: cam, uRight: right, uUp: up, uFwd: f, uFocal: 1.55, uMass: mass,
      uArm: [this.bass, 0.5 + 1.1 * this.pitchB, P.arm], uFlare: [F.a, 2.3 + 13 * Math.min(1.3, F.t / 0.09), F.s * Math.exp(-Math.max(0, F.t - 0.06) / 0.075)],
      uNote: this.uNote, uTone: [this.ringR, 0.6 * this.tone], uHat: [this.hatSeed, this.hat], uHigh: this.high, uTw: P.tw,
      uSpin: [P.spin, P.shear, this.cyc[0], this.cyc[1] + 0.5], uWave: this.uWave,
      uHot: c[0], uMid: c[1], uCool: c[2], uNebA: c[3], uNebB: c[4], uMilk: c[5], uJetC: c[6],
      uJet: [0.32 + 1.2 * jet, P.jet, (0.38 + (0.60 * this.pitchB - 0.08) * jet + 0.5 * big) * dist / 1.55, 1 + 0.9 * jet],
      uVel: this.vel.map((v) => v * 0.085), uDrift: this.drift,
      uTint: c[1].map((v, i) => 0.55 * Math.sqrt(0.5 * v + 0.5 * c[5][i])),
    };
  }
}

// colour mix that keeps its saturation instead of passing through grey
const sat = (c) => 1 - Math.min(...c) / Math.max(...c);
const blend = (a, b, m) => {
  const c = a.map((v, i) => v + (b[i] - v) * m);
  const hi = Math.max(...c);
  const k = Math.min(2.5, (sat(a) + (sat(b) - sat(a)) * m) / Math.max(0.05, sat(c)));
  return c.map((v) => Math.max(0, hi - (hi - v) * k));
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
