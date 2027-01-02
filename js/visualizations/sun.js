/**
 * Solar Corona: a colossal living star, filmed like an extreme-UV telescope.
 *
 * What each sound does (audio.hear):
 *   kick    the whole star thumps outwards, and a shock front shoves the
 *           plasma of the disc aside
 *   bass    a tide in the forest of loops: a hill of them stands on the limb
 *           while the note holds, broad and low down one side for low notes,
 *           narrow and further round for high ones
 *   snare   an arcade ignites on the disc: the filaments along two parting
 *           fronts catch fire and go out
 *   hats    nanoflares: a sprinkle of pinpricks on the disc and over the limb
 *   melody  each note throws a flux rope off the limb beyond the tide; higher
 *           notes stand further round, taller and hotter, and lean the streamers
 *   drop    an eruption all round the limb, and the star turns the next colour
 *
 * The photosphere is a ray-traced sphere textured from a small tiling 3D noise
 * volume (baked once on the GPU), so twice domain-warped convection, magnetic
 * network and granulation cost a handful of fetches per pixel. Bipolar active
 * regions carry sunspots on the surface and thousands of real 3D magnetic
 * loops above it: each is one instanced ribbon between two footpoints, placed
 * entirely in the vertex shader. A forest of them stands round the limb with
 * its height faintly following the spectrum.
 *
 * Everything is accumulated as HDR emission. The colour of the star is a
 * make-believe black body of three hues, so faint plasma is deep and saturated,
 * hot plasma pale, and the star can cool from gold to violet, blue
 * and emerald without ever clipping to flat white.
 *
 * kit.detail (TIERS) sets how finely the loops are divided and how much
 * `fine` structure is drawn: further octaves in the convection, granules,
 * rays and spicules, and strands within each loop, all eased in and faded by
 * pixel footprint. High and ultra also bake the same volume at twice the
 * resolution, a few slices a frame, and fade over to it once it is complete.
 */
import { GLKit, qualityUsed } from '../lib/glhost.js?v=16';

const TAU = Math.PI * 2;
const VOL = 96;        // noise volume edge
const VOL_HI = VOL * 2; // the same noise, sampled finer
const HI_SLICES = 4;   // baked per frame
const BUDGET = 1.6e6;  // standard pixel count
const REGIONS = 9;     // bipolar active regions
const POLES = REGIONS * 2;
const FLARES = 5;
const R_THREADS = 130; // loops per region
const ARCADES = 110;   // loop groups round the limb
const A_THREADS = 30;
const F_THREADS = 110;
const LOOPS = REGIONS * R_THREADS + ARCADES * A_THREADS + FLARES * F_THREADS;
// by kit.detail. segs: per loop; base: weight of the finest standard octave
const TIERS = [
  { segs: 30, base: 0, fine: 0 },
  { segs: 40, base: 1, fine: 0 },
  { segs: 60, base: 1, fine: 0.6 },
  { segs: 84, base: 1, fine: 1 },
];
const DIST = 4;        // camera distance in star radii
const LIMB = DIST / Math.sqrt(DIST * DIST - 1); // silhouette radius at z = 0

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
#define DIST ${DIST.toFixed(1)}
#define LIMB ${LIMB.toFixed(6)}
`;

const FRAG = `${HEAD}
in vec2 vUv;
out vec4 o;
`;

// One slice of the tiling volume. r, a: billowy fbm; g: ridged filaments;
// b: cell interiors with dark lanes between them (granulation).
const BAKE_FRAG = `${FRAG}
uniform float uZ;
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 h3(ivec3 c, int per, int seed) {
  c = ((c % per) + per) % per;
  return vec3(pcg(uvec3(c + ivec3(seed * 37 + 11, seed * 17 + 5, seed * 71 + 3))) >> 8u) / 16777215.0;
}
float gr(ivec3 c, vec3 f, int per, int seed) { return dot(h3(c, per, seed) * 2.0 - 1.0, f); }
float noise(vec3 p, int per, int seed) {
  p *= float(per);
  ivec3 i = ivec3(floor(p));
  vec3 f = p - floor(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(x, y, z) gr(i + ivec3(x, y, z), f - vec3(x, y, z), per, seed)
  return mix(
    mix(mix(G(0,0,0), G(1,0,0), u.x), mix(G(0,1,0), G(1,1,0), u.x), u.y),
    mix(mix(G(0,0,1), G(1,0,1), u.x), mix(G(0,1,1), G(1,1,1), u.x), u.y), u.z);
}
float cells(vec3 p, int per) {
  p *= float(per);
  ivec3 i = ivec3(floor(p));
  vec3 f = p - floor(p);
  float a = 9.0, b = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 g = ivec3(x, y, z);
    vec3 d = vec3(g) + h3(i + g, per, 9) - f;
    float q = dot(d, d);
    if (q < a) { b = a; a = q; } else if (q < b) b = q;
  }
  return sqrt(b) - sqrt(a);
}
void main() {
  vec3 p = vec3(vUv, uZ);
  float r = noise(p, 6, 1) + 0.5 * noise(p, 12, 2) + 0.25 * noise(p, 24, 3);
  float a = noise(p, 6, 4) + 0.5 * noise(p, 12, 5) + 0.25 * noise(p, 24, 6);
  float g = (1.0 - abs(noise(p, 6, 7)) * 2.6) * 0.5 + (1.0 - abs(noise(p, 12, 8)) * 2.6) * 0.32
          + (1.0 - abs(noise(p, 24, 10)) * 2.6) * 0.18;
  o = clamp(vec4(0.5 + r * 0.62, g, cells(p, 11), 0.5 + a * 0.62), 0.0, 1.0);
}`;

const COMMON = `
uniform vec3 uC0, uC1, uC2; // the star's faint, middling and hottest plasma
vec3 ramp(float i) {
  i = max(i, 1e-4);
  vec3 c = mix(mix(uC0, uC1, smoothstep(0.04, 0.42, i)), uC2, smoothstep(0.42, 0.98, i));
  return c * 2.8 * pow(i, 1.35);
}
`;

const SCENE_FRAG = `${FRAG}
uniform vec2 uRes;
uniform sampler3D uNoise, uNoiseHi;
uniform vec3 uFrame;            // star centre, radius (half-heights)
uniform mat3 uRot;
uniform vec4 uPole[${POLES}];   // camera space, strength
uniform vec4 uShock[${FLARES}]; // origin, age
uniform vec2 uShockS[${FLARES}];
uniform vec4 uSnap[2];          // ignited arcades: origin, strength
uniform vec4 uSnapAx[2];        // axis along the ribbons, age
uniform vec4 uHat;              // seed, strength, share of cells lit, 1 / size
uniform vec3 uTide;             // limb angle, width, height
uniform float uBand[18];
uniform float uLean;
uniform vec4 uPh;               // wrapped 0..1 volume offsets
uniform vec2 uSpecMap;          // limb angle facing the frame, visible half range
uniform vec3 uPlanet;           // q position, radius
uniform vec3 uBgA, uBgB;
uniform float uTwinkle;
uniform float uHi, uStarPx, uStarDim, uBase, uFine;
${COMMON}
float gLod;
// the standard volume: for whatever bends the picture, so that every tier
// draws the same one
vec4 N1(vec3 p, float s) { return textureLod(uNoise, p * s, max(0.0, gLod + log2(s))); }
// for what is seen directly: the fine volume, faded in once it is baked
vec4 N(vec3 p, float s) {
  if (uHi <= 0.0) return N1(p, s);
  vec4 h = textureLod(uNoiseHi, p * s, max(0.0, gLod + log2(s) + 1.0));
  return uHi >= 1.0 ? h : mix(N1(p, s), h, uHi);
}

float band(float x) {
  x = clamp(x, 0.0, 0.999) * 17.0;
  int i = int(x);
  return mix(uBand[i], uBand[i + 1], fract(x));
}
vec3 hash3(vec3 p) {
  uvec3 v = uvec3(ivec3(p) + 4096) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777215.0;
}
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15u; n *= 2246822519u; n ^= n >> 13u;
  return float(n >> 8u) / 16777215.0;
}
vec3 stars(vec2 p, float px) {
  vec3 c = vec3(0.0);
  for (int l = 0; l < 2; l++) {
    float s = l == 0 ? 26.0 : 11.0;
    vec2 g = p * s + float(l) * 17.3 + 200.0, id = floor(g), f = g - id;
    float h = hash(id), h2 = hash(id + 71.0);
    vec2 d = (f - 0.2 - 0.6 * vec2(hash(id + 13.0), hash(id + 37.0))) / (s * px);
    float m = l == 0 ? step(0.62, h) * 0.55 : step(0.86, h) * 1.6;
    float tw = 0.75 + 0.25 * sin(uTwinkle * (1.0 + floor(h2 * 3.0)) + h2 * 40.0);
    float r2 = dot(d, d);
    float glow = exp(-r2 * 0.9) + (l == 1 ? 0.05 / (1.0 + r2 * 0.25) * (1.0 - smoothstep(0.0, 400.0, r2)) : 0.0);
    c += m * tw * glow * mix(vec3(1.0, 0.75, 0.55), vec3(0.6, 0.78, 1.0), h2) * (0.3 + h2);
  }
  return c;
}

void surface(vec3 hit, float mu, float px, out float heat) {
  gLod = log2(${VOL}.0 * px / sqrt(max(mu, 0.06)));
  // shock fronts push the plasma aside as they pass
  vec3 push = vec3(0.0);
  for (int i = 0; i < ${FLARES}; i++) {
    float s = uShockS[i].x;
    if (s < 0.004) continue;
    vec3 d = hit - uShock[i].xyz;
    float a = length(d), r = uShock[i].w, wd = 0.03 + 0.11 * r, x = (a - r) / wd;
    float e = exp(-x * x) * s;
    float e2 = exp(-(x + 2.6) * (x + 2.6) * 0.8) * s;
    push += d / max(a, 0.05) * (e - 0.6 * e2) * min(0.13, 0.9 * wd); // more would fold it over
  }
  // spots: penumbral fibres are noise stretched along the radius
  float plage = 0.0, umbra = 0.0, pen = 0.0;
  vec3 rad = vec3(0.0);
  for (int i = 0; i < ${POLES}; i++) {
    vec3 d = hit - uPole[i].xyz;
    float q = dot(d, d), s = uPole[i].w;
    if (q > 0.35) continue;
    plage += s * exp(-q * 30.0);
    float e = exp(-q * q * 90000.0 / (s * s * s * s));
    umbra += e;
    float f = exp(-q * 190.0 / (s * s));
    pen += f * (1.0 - e);
    rad += d / sqrt(q + 1e-5) * f;
  }
  pen = min(pen, 1.0);
  vec3 n0 = uRot * hit, n = uRot * (hit - push);
  vec4 w1 = N1(n + vec3(uPh.x, 0.0, 0.0) * 3.0, 0.3333333);
  // what is seen of the fronts: a ragged dark wake behind a faint edge
  float front = 0.0, wake = 0.0;
  for (int i = 0; i < ${FLARES}; i++) {
    float s = uShockS[i].x;
    if (s < 0.004) continue;
    float r = uShock[i].w * (1.0 + 0.9 * (w1.r - 0.5)), x = (length(hit - uShock[i].xyz) - r) / (0.022 + 0.05 * r);
    front += (exp(-x * x) + 0.45 * exp(-(x + 2.6) * (x + 2.6) * 0.8)) * s;
    wake += s * (1.0 - smoothstep(-5.0, 0.0, x)) * smoothstep(-14.0, -4.0, x);
  }
  vec3 p = n + (w1.rag - 0.5) * 0.62;
  vec4 w2 = N1(p + vec3(0.0, uPh.y, 0.0), 1.0);
  p += (w2.arg - 0.5) * 0.17;
  vec3 r = uRot * rad;
  vec3 fp = mix(p, r * 0.55 + n * 0.10, pen * 0.85);
  float big = N(p + vec3(uPh.z) * 2.0, 0.5).r;
  float f1 = N(p + vec3(0.0, 0.0, uPh.w), 1.0).g;
  vec4 f2 = N(fp + vec3(uPh.y, 0.0, 0.0) * 0.5, 2.0);
  vec4 f3 = N(fp + vec3(0.0, uPh.x, 0.0) * 0.2, 5.0);
  float f4 = 0.447; // its mean effect when left out
  vec3 fq = fp + (f3.rga - 0.5) * 0.02;
  if (uBase > 0.01) f4 = mix(f4, N(fq, 13.0).g, uBase);
  vec3 gp = n + (w2.rag - 0.5) * 0.06 + (f3.rga - 0.5) * 0.035 + vec3(0.0, 0.0, uPh.z) / 9.0 * 2.0;
  float gran = N(gp, 9.0).b;
  // finer still, where the pixels can hold it
  float f5 = 0.0, g5 = 0.0;
  float texels = ${VOL}.0 * px / sqrt(max(mu, 0.06));
  float w5 = uFine * (1.0 - smoothstep(0.7, 2.2, texels * 29.0));
  if (w5 > 0.01) {
    float g = N(fq + (f3.arg - 0.5) * 0.012, 29.0).g;
    f5 = w5 * (g * g - 0.2);
    g5 = w5 * (smoothstep(0.0, 0.40, N(gp, 21.0).b) - 0.6);
  }

  float act = smoothstep(0.40, 0.72, big) + 0.95 * plage;
  float net = f1 * f1 * 1.15;
  float fib = f2.g * f2.g * 1.25 + 0.95 * (f3.g * f3.g - 0.2) + 0.55 * (f4 * f4 - 0.2) + 0.50 * f5;
  float h = 0.13 + 0.27 * net + 0.34 * fib * (0.45 + net);
  h *= 0.35 + 1.05 * act;
  h *= 0.84 + 0.26 * smoothstep(0.0, 0.40, gran) + 0.16 * g5;
  h += 0.05 * smoothstep(0.02, 0.34, gran) * (0.35 + act);
  h += 0.85 * plage * f2.g * f3.g;
  h += 0.9 * pow(max(f1 * f2.g, 0.0), 4.0) * (0.3 + act); // bright knots where lanes meet
  // dark filament channels snaking between the bright regions
  float chan = smoothstep(0.80, 0.92, w1.g + 0.10 * (f3.r - 0.5)) * (1.0 - min(plage, 1.0));
  h *= 1.0 - 0.72 * chan;
  h *= mix(1.0, 0.45 + 0.9 * f2.g * f3.g, pen);
  h *= 1.0 - 0.93 * min(umbra, 1.0);
  h *= (1.0 + front * 0.5) * (1.0 - 0.72 * min(wake, 1.0));
  // the snare: filaments along two parting fronts catch fire
  for (int i = 0; i < 2; i++) {
    float s = uSnap[i].w;
    if (s < 0.004) continue;
    vec3 d = hit - uSnap[i].xyz, ax = uSnapAx[i].xyz;
    float k = clamp(1.5 / uFrame.z, 0.7, 1.9);
    float y = dot(d, ax) / k, x = dot(d, cross(uSnap[i].xyz, ax)) / k;
    if (abs(y) > 0.34 || abs(x) > 0.34) continue;
    float off = 0.02 + 0.60 * uSnapAx[i].w;
    float e = abs(x + (f2.r - 0.5) * 0.09 + (w2.g - 0.5) * 0.10) - off;
    float ends = smoothstep(0.32, 0.14, abs(y) + (f1 - 0.4) * 0.12);
    float lines = exp(-e * e * (e < 0.0 ? 800.0 : 2600.0)) * ends;
    h += s * lines * (2.1 * smoothstep(0.30, 0.72, f2.g) + 1.0 * smoothstep(0.3, 0.7, f3.g)) * (0.35 + f2.g);
  }
  // the corona above the edge is seen through a longer path
  h *= 0.78 + 0.55 * pow(1.0 - mu, 2.5);
  h += 0.30 * pow(1.0 - mu, 7.0);
  h = max(h, 0.0);
  // the hats: pinpricks, a new sprinkle each time
  if (uHat.y > 0.01) {
    const float F = 15.0;
    vec3 g = floor(n0 * F), j = hash3(g + uHat.x * 31.0);
    if (j.x < uHat.z) {
      vec3 c = normalize((g + 0.25 + 0.5 * j.yzx) / F), w = fract(c * F);
      float in_ = floor(c * F) == g ? smoothstep(0.0, 0.2, min(min(min(w.x, w.y), w.z), 1.0 - max(max(w.x, w.y), w.z))) : 0.0;
      float q = length(n0 - c) * uHat.w * (0.75 + 0.6 * fract(j.x * 977.0));
      h += uHat.y * in_ * (4.0 * exp(-q * q) + 0.35 * exp(-q * 0.8));
    }
  }
  heat = h / (1.0 + 0.52 * h);            // keep the hottest plasma coloured
}

void main() {
  float asp = uRes.x / uRes.y;
  vec2 s = (vUv * 2.0 - 1.0) * vec2(asp, 1.0);
  float R = uFrame.z;
  vec2 q = (s - uFrame.xy) / R;
  float px = 2.0 / (uRes.y * R);
  float rr = length(q);
  vec2 dir = q / max(rr, 1e-3);
  float edge = LIMB - rr;
  vec3 col = vec3(0.0);

  // ---- space, corona ------------------------------------------------------
  float cover = smoothstep(-0.8 * px, 0.8 * px, edge);
  if (cover < 1.0) {
    float h = max(rr / LIMB - 1.0, 0.0);
    float hs = h * pow(R, 0.55);               // close-ups keep a wide corona
    float ang = atan(dir.y, dir.x) - uSpecMap.x;
    ang = abs(ang - 6.2831853 * floor(ang / 6.2831853 + 0.5));
    float tide = atan(dir.y, dir.x) - uTide.x;
    tide = (tide - 6.2831853 * floor(tide / 6.2831853 + 0.5)) / uTide.y;
    tide = exp(-tide * tide) * uTide.z;
    float sp = 0.45 * band(ang / uSpecMap.y) + 1.1 * tide;

    gLod = 0.0;
    vec4 a = N1(vec3(dir * 0.42, uPh.x + 0.10 * hs), 1.0);
    vec2 bend = (a.ra - 0.5) * (0.05 + 0.20 * hs);
    bend.x -= uLean * hs / (0.4 + hs);
    vec2 dd = dir + vec2(-dir.y, dir.x) * bend.x;
    float str = N(vec3(dd * 0.55, uPh.y - 0.05 * hs), 1.0).r;              // helmet streamers
    float ray = N(vec3(dd * 1.3, uPh.z + 0.03 * hs), 1.0).g;
    float fine = N(vec3(dd * 4.0, uPh.w + 0.05 * hs), 1.0).g;
    if (uFine > 0.01) {
      float f = 1.0 - smoothstep(0.7, 2.2, ${VOL}.0 * 11.0 * px);
      fine = clamp(fine + uFine * f * 0.45 * (N(vec3(dd * 11.0, uPh.w * 2.0 + 0.08 * hs), 1.0).g - 0.45), 0.0, 1.0);
    }
    float wisp = (uBase > 0.01 ? mix(0.45, N(vec3(q * 0.5 + bend, uPh.x), 1.0).g, uBase) : 0.45) * (0.4 + 0.8 * fine);
    float st = smoothstep(0.34, 0.72, str);
    float rays = ray * ray * (0.45 + 0.9 * fine * fine);
    float inner = exp(-hs * 9.0);
    float outer = exp(-hs * 1.75) / (1.0 + 1.2 * hs);
    float I = inner * (0.30 + 0.55 * rays + 0.35 * sp)
            + outer * (0.05 + (0.16 + 0.85 * st) * rays * (0.75 + 0.9 * sp) + 0.10 * wisp * wisp * (0.3 + st));
    // spicules: a burning-prairie fringe right on the limb
    float hp = h / (0.010 + 0.026 * fine + 0.030 * sp);
    float grass = N(vec3(dd * 9.0 + bend * h * 6.0, uPh.y * 2.0 + h * 1.5), 1.0).g;
    if (uFine > 0.01 && hp < 2.5) {
      float f = 1.0 - smoothstep(0.7, 2.2, ${VOL}.0 * 23.0 * px);
      grass = clamp(grass + uFine * f * 0.5 * (N(vec3(dd * 23.0 + bend * h * 9.0, uPh.y * 3.0 + h * 3.0), 1.0).g - 0.45), 0.0, 1.0);
    }
    I += exp(-hp * hp) * (0.16 + 0.80 * grass * grass);
    I = I / (1.0 + 0.5 * I);
    I *= 0.95;
    if (uHat.y > 0.01 && h < 0.2) {
      float c = (atan(dir.y, dir.x) + 4.0) * 60.0, id = floor(c), j = hash(vec2(id, uHat.x * 31.0));
      if (j < uHat.z * 3.0) {
        vec2 e = vec2((c - id - 0.5) / 60.0, h - 0.012 - 0.07 * fract(j * 613.0)) * uHat.w;
        I += uHat.y * 1.6 * exp(-dot(e, e));
      }
    }

    // nebula and stars behind
    vec2 np = s * 0.13 + uFrame.xy * 0.018;
    vec4 n1 = N1(vec3(np, 0.37 + uPh.w * 0.0), 1.0);
    vec4 n2 = N(vec3(np * 2.3 + (n1.ra - 0.5) * 0.35, 0.71), 1.0);
    float neb = smoothstep(0.30, 0.85, n1.r * 0.6 + n2.r * 0.5);
    float lane = 0.6 * n2.g + 0.5 * (uBase > 0.01 ? mix(0.45, N(vec3(np * 5.5 + (n2.ra - 0.5) * 0.4, 0.13), 1.0).g, uBase) : 0.45);
    vec3 bg = mix(uBgA, uBgB, smoothstep(0.3, 0.7, n1.a)) * (0.55 + 4.6 * neb * (0.25 + lane * lane));
    bg += stars(s * 0.5 + uFrame.xy * 0.05, uStarPx) * uStarDim * (1.0 - smoothstep(0.05, 0.5, I));
    col = bg + ramp(I * 1.05);
  }

  // ---- photosphere --------------------------------------------------------
  if (cover > 0.0) {
    vec3 rd = normalize(vec3(q, -DIST));
    float b = DIST * rd.z;                     // ro = (0, 0, DIST)
    float disc = b * b - (DIST * DIST - 1.0);
    float t = -b - sqrt(max(disc, 0.0));
    vec3 hit = normalize(vec3(0.0, 0.0, DIST) + rd * t);
    float mu = clamp(-dot(hit, rd), 0.0, 1.0);
    float heat;
    surface(hit, mu, px, heat);
    col = mix(col, ramp(heat), cover);
  }

  // ---- a dark world in transit --------------------------------------------
  vec2 pd = (q - uPlanet.xy) / uPlanet.z;
  float pr = length(pd), pp = px / uPlanet.z;
  if (pr < 1.6) {
    gLod = 0.0;
    float mask = 1.0 - smoothstep(1.0 - pp, 1.0 + pp, pr);
    vec2 toStar = -uPlanet.xy / max(length(uPlanet.xy), 0.3);
    float lit = 0.55 + 0.45 * dot(pd / max(pr, 0.05), toStar);
    float pz = sqrt(max(1.0 - pr * pr, 0.0));
    float band = N(vec3(pd * vec2(0.12, 0.45) + pz * 0.1, 0.3 + uPh.x), 1.0).r;
    vec3 body = (uBgB * 0.8 + ramp(0.55) * 0.12) * (0.3 + 1.4 * band * band) * (0.8 + 5.0 * pow(1.0 - pz, 1.6) * lit);
    float air = exp(-abs(pr - 1.0) * (pr < 1.0 ? 16.0 : 9.0)) * (1.0 - smoothstep(1.3, 1.6, pr)) * lit;
    col = mix(col, body, mask) + (uBgB * 5.0 + ramp(0.75) * 0.6) * air;
  }
  o = vec4(col, 1.0);
}`;

const LOOP_VERT = `${HEAD}
uniform vec2 uRes;
uniform vec3 uFrame;
uniform vec4 uPole[${POLES}];
uniform vec4 uFlare[${FLARES}];  // limb angle, age, strength, seed
uniform float uFlareP[${FLARES}]; // pitch
uniform vec2 uSpecMap;
uniform vec4 uLoopPh;            // sway, flow, life, -
uniform vec3 uTide;
uniform float uBand[18];
uniform float uDrop, uCalm, uRopeH, uSegs, uSkirt, uRefH;
out vec4 vA;                     // q.xy, z, across
out vec4 vB;                     // brightness, temperature, along, seed
flat out float vHalf;

uvec4 pcg4(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
vec4 rnd(int a, int b, int c) { return vec4(pcg4(uvec4(ivec4(a, b, c, 77))) >> 8u) / 16777215.0; }

float specAt(float ang) {
  float d = ang - uSpecMap.x;
  d = abs(d - 6.2831853 * floor(d / 6.2831853 + 0.5));
  d = clamp(d / uSpecMap.y, 0.0, 0.999) * 17.0;
  int i = int(d);
  return 0.6 * mix(uBand[i], uBand[i + 1], fract(d));
}

vec3 A, B, Side;
float H, Bulge, Twist, TwR, TwP, Lean, Sway;
vec3 curve(float s) {
  float a = 3.14159265 * s, sn = max(sin(a), 0.0);
  float x = 0.5 - 0.5 * cos(a) * (1.0 + Bulge * sn);
  vec3 up = normalize(mix(A, B, x));
  float y = pow(sn, 0.85);
  vec3 p = up * (1.0 + H * y - 0.004);
  p += Side * (Lean * y + Sway * sn * sin(uLoopPh.x + s * 5.0 + TwP));
  float tw = Twist * s * 6.2831853 + TwP;
  p += (Side * cos(tw) + up * sin(tw)) * TwR * sn;
  return p;
}
vec2 proj(vec3 p) { return p.xy * (DIST / (DIST - p.z)); }

void main() {
  int id = gl_InstanceID;
  float s = float(gl_VertexID >> 1) / uSegs;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float bright = 0.0, temp = 0.5, wid = 1.0;
  Twist = 0.0; TwR = 0.0; TwP = 0.0; Lean = 0.0; Sway = 0.0; Bulge = 0.0;
  vec4 r = vec4(0.0);

  if (id < ${REGIONS * R_THREADS}) {
    // field lines of a bipolar region: the further out a foot, the taller
    int g = id / ${R_THREADS};
    r = rnd(id, 1, 0);
    vec4 r2 = rnd(id, 2, 0);
    vec4 a = uPole[g * 2], b = uPole[g * 2 + 1];
    vec3 e1 = normalize(b.xyz - a.xyz), e2 = normalize(cross(a.xyz, e1));
    float rho = 0.012 + 0.15 * r.x * r.x * a.w, phi = 6.2831853 * floor(r.y * 23.0 + r2.y * 0.4) / 23.0;
    float c = cos(phi), q = sin(phi);
    A = normalize(a.xyz + rho * (c * e1 + q * e2));
    B = normalize(b.xyz + rho * (-c * e1 + q * e2) * (0.8 + 0.4 * r2.x));
    Side = e2;
    float len = length(A - B);
    H = len * (0.42 + 0.25 * r.z) * (1.0 + 0.25 * r2.z);
    Lean = q * rho * 0.9; Sway = 0.006; Bulge = 0.22; TwP = r.w * 6.28;
    bright = (0.16 + 0.55 * r2.w * r2.w) * a.w * 0.85;
    temp = 0.34 + 0.40 * r.z * r2.w;
    wid = 0.8 + 0.5 * r2.w;
  } else if (id < ${REGIONS * R_THREADS + ARCADES * A_THREADS}) {
    // the spectrum forest round the limb
    int k = id - ${REGIONS * R_THREADS}, g = k / ${A_THREADS};
    vec4 g0 = rnd(g, 11, 0);
    float life = uLoopPh.z * (0.55 + 0.05 * floor(g0.x * 10.0)) + g0.y * 64.0;
    int gen = int(floor(life)) % 64;
    float f = fract(life);
    vec4 g1 = rnd(g, 12, gen), g2 = rnd(g, 13, gen);
    r = rnd(id, 3, gen);
    vec4 r2 = rnd(id, 4, gen);
    float th = 6.2831853 * (float(g) + g1.x) / ${ARCADES}.0 + 0.02 * (r.x - 0.5);
    float sp = specAt(th);
    float env = smoothstep(0.0, 0.16, f) * (1.0 - smoothstep(0.74, 1.0, f));
    float z = 0.25 + 0.34 * (g1.y - 0.5) + 0.05 * (r.y - 0.5);
    vec3 c = vec3(vec2(cos(th), sin(th)) * sqrt(1.0 - z * z), z);
    vec3 e1 = vec3(-sin(th), cos(th), 0.0), e2 = normalize(cross(c, e1));
    float ori = (g1.z - 0.5) * 2.0;
    vec3 e = e1 * cos(ori) + e2 * sin(ori);
    float nest = 0.35 + 0.75 * r.z;
    float half_ = (0.022 + 0.085 * g1.w * g1.w) * nest;
    A = normalize(c + e * half_ + e2 * 0.012 * (r2.x - 0.5));
    B = normalize(c - e * half_ * (0.8 + 0.4 * r2.y) + e2 * 0.012 * (r2.z - 0.5));
    Side = normalize(cross(c, e));
    H = (half_ * 1.1 + (0.018 + 0.40 * sp * sp + 0.09 * sp) * (0.35 + 0.65 * g2.x) * nest) * (0.35 + 0.65 * env);
    // the bass line: a hill of loops where its note stands
    float T = th - uTide.x;
    T = (T - 6.2831853 * floor(T / 6.2831853 + 0.5)) / uTide.y;
    T = exp(-T * T);
    H += uTide.z * T * (0.45 + 0.55 * g2.x) * nest * (0.35 + 0.65 * env);
    H *= uCalm * (1.0 + 1.8 * uDrop);
    H += uDrop * 0.12 * g2.x * nest;
    Lean = (g2.y - 0.5) * 0.5 * H; Sway = 0.004 + 0.05 * H * (1.0 + T * uTide.z); Bulge = 0.45 * g2.z;
    Twist = 1.0 + floor(3.0 * g2.w); TwR = 0.10 * H * r2.x; TwP = r2.w * 6.28;
    bright = env * (0.10 + 0.55 * r2.w * r2.w) * (0.50 + 0.5 * sp + 1.6 * T * uTide.z) * (1.0 - 0.4 * uDrop);
    temp = 0.22 + 0.48 * r.w * r.w + 0.10 * sp + 0.25 * T * uTide.z;
    wid = 0.8 + 0.7 * r2.z * r2.z;
  } else {
    // flares: a twisted rope torn off the limb, cooling as it flies
    int k = id - ${REGIONS * R_THREADS + ARCADES * A_THREADS}, g = k / ${F_THREADS};
    vec4 F = uFlare[g];
    r = rnd(k, 5, int(F.w));
    vec4 r2 = rnd(k, 6, int(F.w)), g0 = rnd(g, 14, int(F.w));
    float age = F.y, grow = 1.0 - exp(-age * 1.15);
    float th = F.x, z = 0.25 + 0.2 * (g0.x - 0.3);
    vec3 c = vec3(vec2(cos(th), sin(th)) * sqrt(1.0 - z * z), z);
    vec3 e1 = vec3(-sin(th), cos(th), 0.0), e2 = normalize(cross(c, e1));
    float ori = (g0.y - 0.5) * 1.3;
    vec3 e = e1 * cos(ori) + e2 * sin(ori);
    float half_ = 0.045 + 0.07 * g0.z + 0.05 * grow;
    A = normalize(c + e * half_ + (e1 * (r.x - 0.5) + e2 * (r.y - 0.5)) * 0.022);
    B = normalize(c - e * half_ + (e1 * (r.z - 0.5) + e2 * (r.w - 0.5)) * 0.022);
    Side = normalize(cross(c, e));
    float tall = uFlareP[g];
    H = (0.03 + mix(0.20, 0.66, tall) * uRopeH * grow) * (0.80 + 0.25 * r2.x * r2.x);
    Lean = (g0.w - 0.5) * 0.7 * H; Sway = 0.025 * grow; Bulge = 0.75;
    Twist = 2.0 + floor(g0.x * 2.0); TwR = (0.012 + 0.085 * grow) * sqrt(r2.y); TwP = r2.z * 6.28 + age * 0.8;
    bright = F.z * (0.18 + 0.9 * r2.w * r2.w) * smoothstep(0.0, 0.12, age) * exp(-age * 0.62) * (1.0 - smoothstep(3.0, 4.0, age)) * 1.3 * (0.35 + 0.65 * grow) * (1.0 - 0.4 * uDrop);
    temp = 0.14 + 0.24 * tall + (0.30 + 0.30 * tall) * exp(-age * 0.8) * (0.4 + 0.6 * r2.x);
    wid = 1.0 + 0.8 * r2.w;
  }

  vec3 p = curve(s);
  vec2 q0 = proj(p), q1 = proj(curve(s + 0.012));
  float asp = uRes.x / uRes.y;
  vec2 d = q1 - q0;
  d = dot(d, d) > 1e-12 ? normalize(d) : vec2(1.0, 0.0);
  float thick = wid * 0.62 / 720.0 * (0.75 + 0.35 * sqrt(uFrame.z));
  float hw = max(0.55, thick * uRes.y) + 0.8 * uSkirt; // pixels, with a soft skirt
  // at a reduced size the skirt widens the line: dim it to give the same light
  if (uRefH > uRes.y) bright *= (max(0.55, thick * uRefH) + 0.8) / uRefH * uRes.y / hw;
  vec2 ndc = (uFrame.xy + uFrame.z * q0 + vec2(-d.y, d.x) * side * hw * 2.0 / uRes.y) / vec2(asp, 1.0);
  vA = vec4(q0, p.z, side * hw);
  vB = vec4(bright, temp, s, r.w * 6.2831853);
  vHalf = hw;
  gl_Position = bright < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(ndc, 0.0, 1.0);
}`;

const LOOP_FRAG = `${HEAD}
in vec4 vA;
in vec4 vB;
flat in float vHalf;
out vec4 o;
uniform vec4 uLoopPh;
uniform vec3 uPlanet;
uniform float uFine;
${COMMON}
void main() {
  float x = vA.w / (vHalf * 0.62);
  float line = exp(-x * x * 1.6) * (1.0 - smoothstep(0.8, 1.0, abs(vA.w) / vHalf));
  float along = clamp(vB.z, 0.0, 1.0);
  // up close a loop is a braid of finer strands
  float strands = uFine * smoothstep(1.9, 3.2, vHalf);
  line *= 1.0 + strands * (0.09 + 0.42 * cos(x * 6.5 + sin(along * 9.0 + vB.w * 5.0) * 2.4 + vB.w * 3.0));
  float rr = length(vA.xy);
  // hidden once behind the body of the star
  float vis = max(smoothstep(-0.004, 0.004, rr - LIMB), smoothstep(0.20, 0.27, vA.z));
  float s = vB.z, y = sin(3.14159265 * along);
  // plasma draining along the field in knots
  float k = 0.5 + 0.5 * sin(s * 17.0 + vB.w * 3.0 - uLoopPh.y * (vB.w > 3.14 ? 1.0 : -1.0));
  float k2 = 0.5 + 0.5 * sin(s * 41.0 + vB.w * 7.0 + uLoopPh.y * 2.0);
  float b = vB.x * (0.40 + 0.75 * k * k + 0.35 * k2 * k) * (0.62 + 0.18 * y) * smoothstep(0.0, 0.10, y);
  float pd = length(vA.xy - uPlanet.xy) / uPlanet.z;
  vis *= smoothstep(0.97, 1.03, pd);
  o = vec4(ramp(vB.y + 0.18 * k * k) * b * line * vis * 1.9, 0.0);
}`;

const POST_FRAG = `${FRAG}
uniform sampler2D uTex;
uniform float uExposure, uFine;
void main() {
  vec3 c = max(texture(uTex, vUv).rgb, 0.0) * uExposure;
  // a filmic shoulder on luminance keeps the hue, a little per-channel
  // response lets the very hottest threads go pale
  float l = max(max(c.r, c.g), c.b);
  vec3 hue = c * ((1.0 - exp(-l)) / max(l, 1e-4));
  vec3 ch = 1.0 - exp(-c);
  c = mix(hue, ch, 0.55);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
  c = pow(max(c, 0.0), vec3(0.80));
  // dither the 8-bit step: dark gradients band on a big screen
  uvec2 q = uvec2(gl_FragCoord.xy) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  o = vec4(c + (float(n >> 8u) / 16777215.0 - 0.5) * min(uFine * 2.0, 1.0) / 255.0, 1.0);
}`;

// plasma from faint to hottest, then the two nebula tints behind
const STARS = [
  { c0: [0.95, 0.07, 0.03], c1: [1.0, 0.36, 0.05], c2: [1.0, 0.80, 0.42], a: [0.008, 0.024, 0.066], b: [0.050, 0.014, 0.056] }, // gold
  { c0: [0.22, 0.05, 0.95], c1: [0.86, 0.15, 0.90], c2: [1.0, 0.64, 0.72], a: [0.006, 0.030, 0.064], b: [0.045, 0.010, 0.040] }, // violet
  { c0: [0.20, 0.08, 0.95], c1: [0.08, 0.46, 1.0], c2: [0.58, 0.86, 1.0], a: [0.050, 0.010, 0.055], b: [0.006, 0.034, 0.060] },  // blue
  { c0: [0.02, 0.24, 0.72], c1: [0.04, 0.90, 0.46], c2: [0.98, 0.96, 0.52], a: [0.008, 0.024, 0.066], b: [0.036, 0.012, 0.060] }, // emerald
  { c0: [0.50, 0.03, 0.50], c1: [1.0, 0.13, 0.13], c2: [1.0, 0.70, 0.40], a: [0.020, 0.010, 0.056], b: [0.006, 0.034, 0.050] },  // crimson
];

// framings: star centre and radius in half-heights (x is scaled to the aspect)
const SHOTS = [
  [-0.62, -0.42, 1.02],
  [0.34, -2.02, 2.12],
  [1.02, 0.16, 1.12],
  [-1.75, -1.42, 2.05],
  [0.30, 0.10, 0.70],
  [1.72, -1.50, 2.00],
];

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const mix = (a, b, m) => a + (b - a) * m;
const SILENT = { bands: new Float32Array(24), kick: 0, snare: 0, hat: 0, note: 0, drop: 0, hatEnv: 0, bass: 0, high: 0, low: 0, bassPitch: 0.3, pitch: 0.4, tone: 0 };
const angDiff = (a) => a - TAU * Math.round(a / TAU);

export class SolarCorona {
  constructor() {
    this.name = 'Solar Corona';
    this.fx = { bloom: 0.42, threshold: 0.5, knee: 0.3, vignette: 0.16, grain: 0, sharpen: 0.12 };
    this.ph = { a: 0.1, b: 0.4, c: 0.7, d: 0.2, sway: 0, flow: 0, life: 0, rot: 0.6, shot: 0, star: 0, drift: 0, planet: 0.30, tw: 0 };
    // the voices: ages in seconds, strengths and eased values
    this.kick = this.kickS = this.bass = this.tone = this.brk = this.had = 0;
    this.kickAge = this.dropAge = 9;
    this.since = 0;            // seconds without a kick
    this.quiet = 4;            // seconds without a rope
    this.bassPitch = 0.3;
    this.pitch = 0.4;
    this.hatSeed = 1;
    this.starTo = 0;
    this.band = new Float32Array(18);
    this.shocks = Array.from({ length: FLARES }, () => ({ age: 99, s: 0, o: [0, 0, 1] }));
    this.ropes = Array.from({ length: FLARES }, () => ({ th: 0, age: 99, s: 0, seed: 0, pitch: 0, rate: 1 }));
    this.snaps = Array.from({ length: 2 }, () => ({ age: 99, s: 0, o: [0, 0, 1], ax: [1, 0, 0] }));
    this.shockAt = this.snapAt = 0;
    this.seed = 1;
    this.specMap = [1, 1.5];
    this.fine = this.base = -1; // eased towards the tier
    this.hi = null;             // the fine volume: { tex, z, mix, idle }
    this.poles = [];
    for (let i = 0; i < REGIONS; i++) {
      // spread over the sphere, each pair roughly along its latitude
      const y = 0.86 - (1.72 * (i + 0.5)) / REGIONS;
      const lon = i * 2.39996 + 0.5;
      const sep = 0.13 + 0.09 * ((i * 0.618) % 1);
      const s = 0.72 + 0.42 * ((i * 0.377 + 0.3) % 1);
      const tilt = 0.10 * Math.sin(i * 2.7);
      for (const sg of [-1, 1]) {
        const yy = Math.max(-0.95, Math.min(0.95, y + sg * tilt));
        const r = Math.sqrt(1 - yy * yy);
        const l = lon + (sg * sep) / r;
        this.poles.push([r * Math.cos(l), yy, r * Math.sin(l), s * (sg > 0 ? 0.88 : 1)]);
      }
    }
    this.uPole = new Float32Array(POLES * 4);
    this.uFlare = new Float32Array(FLARES * 4);
    this.uShock = new Float32Array(FLARES * 4);
    this.uShockS = new Float32Array(FLARES * 2);
    this.uFlareP = new Float32Array(FLARES);
    this.uSnap = new Float32Array(8);
    this.uSnapAx = new Float32Array(8);
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pBake ||= this.gl.program(BAKE_FRAG);
    this.pScene ||= this.gl.program(SCENE_FRAG);
    this.pLoop ||= this.gl.program(LOOP_FRAG, LOOP_VERT);
    this.pPost ||= this.gl.program(POST_FRAG);
  }

  release() {
    if (!this.gl?.ok) return;
    this.gl.free(this.rt);
    if (this.vol) this.gl.gl.deleteTexture(this.vol);
    this.rt = this.vol = null;
    this._dropHi();
    this.fine = this.base = -1;
  }

  _dropHi() {
    if (this.hi) this.gl.gl.deleteTexture(this.hi.tex);
    this.hi = null;
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pBake, this.pScene, this.pLoop, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#05060f');
      g.addColorStop(1, '#2a0d08');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    k.begin(w, h, BUDGET);
    k.audio(audio, dt);
    const T = TIERS[k.detail] || TIERS[1];
    const go = (a, b) => (a < 0 || Math.abs(b - a) < 0.005 ? b : a + (b - a) * (1 - Math.exp(-5 * dt)));
    this.fine = go(this.fine, T.fine);
    this.base = go(this.base, T.base);
    if (!this.vol) {
      this.vol = this._volume(VOL);
      this._bake(this.vol, VOL, 0, VOL);
    }
    this._refine(k.detail >= 2, dt);
    // drawn pixels per pixel of the standard size
    const over = Math.max(1, Math.sqrt((k.W * k.H) / Math.min(w * h, BUDGET)));
    if (!this.rt || this.rt.W !== k.W || this.rt.H !== k.H) {
      k.free(this.rt);
      this.rt = k.target(k.W, k.H);
    }
    // the height of the standard picture, to match when drawing a smaller one
    // (w and h shrink with the scale, so undo that first)
    const full = h / Math.min(1, qualityUsed().scale || 1);
    const refH = k.detail > 0 ? 0 : Math.min(full, Math.sqrt(BUDGET * h / w));
    const U = Object.assign(this._simulate(audio, dt, k.W / k.H), {
      uHi: this.hi ? this.hi.mix : 0, uFine: this.fine, uBase: this.base,
      uStarPx: over / k.H, uSkirt: over, uSegs: T.segs,
      uRefH: refH, uStarDim: refH > k.H ? (k.H / refH) ** 1.5 : 1,
    });
    const gl = k.gl;

    k.use(this.pScene, U, this.rt);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, this.vol);
    gl.uniform1i(this.pScene.u.uNoise.loc, 7);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_3D, this.hi?.mix > 0 ? this.hi.tex : this.vol);
    gl.uniform1i(this.pScene.u.uNoiseHi.loc, 6);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_3D, null);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, null);
    gl.activeTexture(gl.TEXTURE0);

    k.use(this.pLoop, U, this.rt);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (T.segs + 1) * 2, LOOPS);
    gl.disable(gl.BLEND);

    k.pass(this.pPost, { uTex: this.rt, uExposure: 1.0, uFine: this.fine }, null);
    k.blit(ctx, w, h);
  }

  /** Bring the fine volume along while it is wanted: a few slices a frame,
   *  then its mipmaps, then a crossfade from the standard one. */
  _refine(wanted, dt) {
    const gl = this.gl.gl;
    if (!wanted) {
      // give the memory back once the tier has settled lower
      if (this.hi) {
        this.hi.mix = Math.max(0, this.hi.mix - dt * 3);
        if ((this.hi.idle += dt) > 10) this._dropHi();
      }
      return;
    }
    if (!this.hi) {
      this.hi = { tex: this._volume(VOL_HI), z: 0, mix: 0, idle: 0 };
      return;
    }
    const v = this.hi;
    v.idle = 0;
    if (v.z < VOL_HI) {
      const end = Math.min(VOL_HI, v.z + HI_SLICES);
      this._bake(v.tex, VOL_HI, v.z, end, false);
      v.z = end;
    } else if (v.z === VOL_HI) {
      this._mips(v.tex);
      v.z++; // ready
    } else v.mix = Math.min(1, v.mix + dt * 2);
  }

  _volume(n) {
    const k = this.gl;
    const gl = k.gl;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texStorage3D(gl.TEXTURE_3D, 1 + Math.floor(Math.log2(n)), k.floatRT ? gl.RGBA16F : gl.RGBA8, n, n, n);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, a, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_3D, null);
    return tex;
  }

  /** Render slices from..to of the tiling noise volume. */
  _bake(tex, n, from, to, mips = true) {
    const k = this.gl;
    const gl = k.gl;
    const fbo = gl.createFramebuffer();
    for (let z = from; z < to; z++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
      k.pass(this.pBake, { uZ: (z + 0.5) / n }, { fbo, W: n, H: n });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    if (mips) this._mips(tex);
  }

  _mips(tex) {
    const gl = this.gl.gl;
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.bindTexture(gl.TEXTURE_3D, null);
  }

  _simulate(audio, dt, asp) {
    const P = this.ph;
    const H = audio.hear || SILENT;
    const ease = (a, b, up, dn = up) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    const step = (a, b, x) => smooth((x - a) / (b - a));
    // the low end has the tide to itself: the forest hears the rest
    for (let i = 0; i < 18; i++) this.band[i] = ease(this.band[i], H.bands[i + 6], 7, 3);

    // framing: hold with a slow drift, then glide on
    P.shot = (P.shot + dt / 26) % SHOTS.length;
    P.drift = (P.drift + dt * 0.11) % (TAU * 100);
    const n = Math.floor(P.shot);
    const m = smooth((P.shot - n - 0.55) / 0.45);
    const wide = Math.min(1, asp / 1.6);
    const [s0, s1] = [SHOTS[n], SHOTS[(n + 1) % SHOTS.length]];
    const R = Math.exp(mix(Math.log(s0[2]), Math.log(s1[2]), m)) * (1 + 0.035 * Math.sin(P.drift * 1.3));
    const cx = (mix(s0[0], s1[0], m) + 0.06 * Math.sin(P.drift)) * wide;
    const cy = mix(s0[1], s1[1], m) + 0.04 * Math.sin(P.drift * 0.7 + 1);

    // the stretch of limb in shot carries the spectrum, bass in its middle
    const th0 = Math.atan2(-cy, -cx);
    let half = 0.35;
    for (let i = 1; i <= 48; i++) {
      const a = (i / 48) * Math.PI;
      for (const sg of [-1, 1]) {
        const x = cx + R * LIMB * Math.cos(th0 + sg * a);
        const y = cy + R * LIMB * Math.sin(th0 + sg * a);
        if (Math.abs(x) < asp && Math.abs(y) < 1) half = a;
      }
    }
    const S = this.specMap;
    if (!this.framed) { S[0] = th0; S[1] = half; this.framed = true; }
    S[0] += angDiff(th0 - S[0]) * Math.min(1, dt * 1.2);
    S[0] = angDiff(S[0]);
    S[1] += (half - S[1]) * Math.min(1, dt * 0.8);

    // the drop, and the wait before it
    if (H.low > 0.35) this.had = Math.min(8, this.had + dt);
    else this.had = Math.max(0, this.had - dt * 0.25);
    this.brk = ease(this.brk, audio.musicActive && H.low < 0.2 && this.had > 3 ? 1 : 0, 0.8, 6);
    this.dropAge += dt;
    if (H.drop) { this.dropAge = 0; this.starTo = Math.floor(P.star) + 1; }
    const drop = smooth(this.dropAge / 0.18) * (1 - smooth((this.dropAge - 0.7) / 1.1));

    // kick: the star swells in a few hundredths of a second and sinks back,
    // a little too far. Close to, the limb never jumps out of the picture.
    this.since = H.kick ? 0 : this.since + dt;
    const kick = H.drop ? 1 : H.kick || (audio.beat && audio.musicActive && this.since > 4 ? 0.25 : 0);
    this.kickAge += dt;
    if (kick) {
      this.kickS = Math.max(0.12 + 0.88 * kick ** 1.4, this.kick);
      this.kickAge = 0;
      const f = this.shocks[this.shockAt++ % FLARES];
      f.age = 0;
      f.s = H.drop ? 1.5 : this.kickS;
      f.o = this._onDisc(cx, cy, R, asp, S[0] + S[1] * 0.3 * (2 * Math.random() - 1), 0.75);
    }
    const a0 = this.kickAge;
    const body = Math.exp(-((a0 / 0.22) ** 2)) - 0.15 * Math.exp(-(((a0 - 0.45) / 0.12) ** 2));
    this.kick = ease(this.kick, this.kickS * body, 45);
    const Rk = R * (1 + Math.min(0.11, 0.14 / R) * this.kick) * (1 - 0.03 * this.brk);

    // bass line: a kick's own weight and pitch are not mistaken for it
    const hush = clamp01((this.since - 0.1) / 0.1);
    const b0 = step(0.28, 0.7, H.bass) * (1 - 0.75 * step(0.5, 0.72, H.bassPitch));
    this.bass = ease(this.bass, b0, 9 * hush, 3);
    this.bassPitch = ease(this.bassPitch, clamp01((H.bassPitch - 0.02) / 0.42), 7 * hush);
    const close = Math.min(1, (1.25 / R) ** 0.8), span = Math.min(1, Math.max(0.45, S[1] / 1.3));
    const reach = Math.min(S[1], 1.5);
    const tide = [S[0] + reach * 0.62 * (1 - 2 * this.bassPitch), mix(0.46, 0.19, this.bassPitch) * span, 0.62 * this.bass * close];

    // snare: an arcade on the disc ignites
    const snare = H.snare * (H.kick > H.snare ? 0.4 : 1);
    if (snare > 0.2) {
      const f = this.snaps[this.snapAt++ % 2];
      const o = this._onDisc(cx, cy, R, asp, S[0] + (this.snapAt % 2 ? 0.7 : -0.7) * reach * (0.5 + 0.5 * Math.random()), 0.95);
      const w = Math.random() * TAU;
      let ax = [Math.cos(w), Math.sin(w), 0];
      const d = ax[0] * o[0] + ax[1] * o[1];
      ax = ax.map((v, i) => v - o[i] * d);
      const l = Math.hypot(...ax) || 1;
      Object.assign(f, { age: 0, s: 0.35 + 0.65 * snare, o, ax: ax.map((v) => v / l) });
    }
    this.snaps.forEach((f, i) => {
      f.age = Math.min(99, f.age + dt);
      this.uSnap.set([...f.o, f.s * Math.exp(-((f.age / 0.17) ** 2))], i * 4);
      this.uSnapAx.set([...f.ax, f.age], i * 4);
    });

    if (H.hat) this.hatSeed = (this.hatSeed % 97) + 1;
    const seen = Math.min(1, 0.55 / (R * R));  // how much of the disc is in shot

    // melody: every note throws a rope, walking outwards from the tide as the
    // tune rises; a rare quiet one when nothing plays
    this.tone = ease(this.tone, step(0.2, 0.7, H.tone), 9, 3);
    if (H.tone > 0.25) this.pitch = ease(this.pitch, clamp01((H.pitch - 0.12) / 0.7), 10);
    this.quiet += dt;
    const note = H.note && H.tone > 0.25;
    const throwRope = (at, pitch, str, rate) => {
      const old = this.ropes.reduce((a, b) => (a.age * a.rate > b.age * b.rate ? a : b));
      if (old.age < 0.45 && old.rate > 1) return;
      this.seed = (this.seed % 997) + 1;
      this.quiet = 0;
      Object.assign(old, { th: at, pitch, s: str, rate, age: 0, seed: this.seed });
    };
    if (H.drop) for (let i = 0; i < FLARES; i++) this.ropes[i].age = 99;
    if (H.drop) for (let i = 0; i < FLARES; i++) throwRope(S[0] + reach * 0.42 * (i - 2), 1, 1, 1.9);
    else if (note) {
      const p = clamp01((H.pitch - 0.12) / 0.7), side = this.bassPitch < 0.5 ? -1 : 1;
      const from = this.bass > 0.1 ? tide[0] + side * tide[1] * 1.5 : S[0] - side * reach * 0.3;
      const to = S[0] + side * reach * 0.85;
      throwRope(from + (to - from) * p, p, 0.55 + 0.45 * H.note, 3.4);
    } else if (this.quiet > 5.5) {
      this.seed++;
      throwRope(S[0] + (((this.seed * 0.618034) % 1) * 2 - 1) * S[1] * 0.62, 0.45, 0.45, 1);
    }
    this.ropes.forEach((f, i) => {
      f.age = Math.min(99, f.age + dt);
      this.uFlare.set([f.th, f.age * f.rate, f.s, f.seed], i * 4);
      this.uFlareP[i] = f.pitch;
    });
    this.shocks.forEach((f, i) => {
      f.age = Math.min(99, f.age + dt);
      this.uShock.set([...f.o, 0.03 + 1.5 * (1 - Math.exp(-2.2 * f.age))], i * 4);
      this.uShockS.set([f.s * Math.exp(-f.age * 2.8) * (1 - smooth((f.age - 0.3) / 0.3)), 0], i * 2);
    });

    const adv = (key, v, mod = 1) => { P[key] = (P[key] + v * dt) % mod; };
    // integer multiples of 0..1 offsets land on the volume's period
    adv('a', 0.006);
    adv('b', 0.014);
    adv('c', 0.009);
    adv('d', 0.013);
    adv('sway', 1.1, TAU);
    adv('flow', 2.4, TAU);
    adv('life', 0.17, 64 * 20);
    adv('rot', 0.028, TAU);
    adv('planet', 1 / 75);
    adv('star', 1 / 48, STARS.length * 100);
    // a drop hurries on to the next colour
    if (this.starTo > P.star) P.star = Math.min(this.starTo, Math.max(P.star, this.starTo - 0.4) + dt * 0.67);
    else this.starTo = 0;
    adv('tw', 1.1, TAU);

    // the star turns on a tilted axis
    const [c, s, ct, st] = [Math.cos(P.rot), Math.sin(P.rot), Math.cos(0.38), Math.sin(0.38)];
    const toCam = (v) => {
      const x = v[0] * c - v[2] * s;
      const z = v[0] * s + v[2] * c;
      return [x * ct - v[1] * st, x * st + v[1] * ct, z];
    };
    this.poles.forEach((p, i) => this.uPole.set([...toCam(p), p[3]], i * 4));
    const [ex, ey, ez] = [toCam([1, 0, 0]), toCam([0, 1, 0]), toCam([0, 0, 1])];
    const rot = [ex[0], ey[0], ez[0], ex[1], ey[1], ez[1], ex[2], ey[2], ez[2]];

    // colour: hold a star, then evolve into the next
    const q = Math.floor(P.star);
    const e = smooth((P.star - q - 0.6) / 0.4);
    const [a, b] = [STARS[q % STARS.length], STARS[(q + 1) % STARS.length]];
    const mx = (key) => a[key].map((v, i) => mix(v, b[key][i], e));

    // the planet crosses the part of the disc that is in shot
    const u = P.planet * 2 - 1;
    const px = (u * 1.5 * asp - cx) / Rk;
    const py = (0.10 + 0.30 * u + 0.18 * Math.sin(P.drift * 0.6) - cy) / Rk;

    return {
      uFrame: [cx, cy, Rk], uRot: rot, uPole: this.uPole, uShock: this.uShock, uShockS: this.uShockS,
      uFlare: this.uFlare, uPh: [P.a, P.b, P.c, P.d], uLoopPh: [P.sway, P.flow, P.life, 0],
      uSpecMap: S, uPlanet: [px, py, 0.064 / Rk], uBgA: mx('a'), uBgB: mx('b'),
      uC0: mx('c0'), uC1: mx('c1'), uC2: mx('c2'),
      uSnap: this.uSnap, uSnapAx: this.uSnapAx, uTide: tide, uBand: this.band, uFlareP: this.uFlareP,
      uHat: [this.hatSeed, H.hatEnv, (0.09 + 0.09 * H.high) / Math.max(0.35, Math.sqrt(seen)), 125 * R],
      uLean: 0.24 * (this.pitch - 0.45) * this.tone,
      uDrop: drop, uCalm: 1 - 0.5 * this.brk, uRopeH: close, uTwinkle: P.tw,
    };
  }

  /** A point of the disc towards limb angle `th`, up to `deep` of the way from
   *  the limb to the middle, but inside the picture. */
  _onDisc(cx, cy, R, asp, th, deep) {
    let best = null;
    for (let i = 0; i <= 12; i++) {
      const z = 0.45 + 0.5 * deep * (i / 12), c = Math.sqrt(1 - z * z), k = DIST / (DIST - z);
      const o = [Math.cos(th) * c, Math.sin(th) * c, z];
      const x = cx + R * k * o[0], y = cy + R * k * o[1];
      if (!best || (Math.abs(x) < asp * 0.85 && Math.abs(y) < 0.8)) best = o;
    }
    return best;
  }
}
