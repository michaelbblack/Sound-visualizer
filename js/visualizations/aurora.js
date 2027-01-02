import { GLKit } from '../lib/glhost.js?v=15';

/**
 * Aurora Fjord: a night flight low over black water, between snowy ridges,
 * under an aurora that is played by the music.
 *
 * The aurora is a set of folded curtains standing on curves in the sky. Its
 * footprint (screen column x depth) is evaluated first, in a small texture;
 * a second pass stands the field lines up on it and integrates along each
 * view ray, into a sky map with mip levels. The sky, the water and the light
 * on the snow all read that one map, so everything answers the same music.
 *
 * Who plays what (audio.hear, not loudness):
 *   kick    the sky falls: every curtain plunges towards the horizon at once
 *           and springs back, and a swell runs out over the water that buckles
 *           the reflections as it passes
 *   bass    the two near curtains are pleated like an accordion for as long as
 *           the note holds: low notes make one huge bend, high ones tight
 *           folds; they also stand taller, and the water carries the same swell
 *   snare   a leaning tear rips open in the curtains, left and right in turn,
 *           with burning edges, and heals at once
 *   hats    moonlit glitter on the water, new points for every hit, and a few
 *           stars that flare
 *   melody  a line of light drawn across the curtains at the height of the
 *           note; each new note spreads from a point, the last one lingers
 *   drop    a corona: all curtains shoot up while their hems sink, four swells
 *           race out and the palette moves on. In a break only the far arc glows
 * The spectrum above the bass only textures the height of the rays. With no
 * music the curtains breathe and fold by themselves.
 *
 * The mountains are a ray-marched height field, built once from ridged noise
 * into a tile and read at several scales whose periods do not line up.
 *
 * kit.detail sets the size of the sky map and its depth slices, the step
 * counts, and how finely the relief and the ripples are read. The first time
 * it reaches 2 the noise tiles are baked again at twice the size, a strip per
 * frame, and replace the small ones for good: same landscape, finer texels.
 */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
`;

// ---- tiles, rendered once ------------------------------------------------
const NOISE = `
uint hs(ivec2 p, int s) {
  uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y ^ (uint(s) * 2654435769u)) * 1597334673u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return n;
}
vec2 gr(ivec2 p, int per, int s) {
  p = ivec2(p.x & (per - 1), p.y & (per - 1));
  float a = float(hs(p, s) & 65535u) / 65564.0 * 6.2831853;
  return vec2(cos(a), sin(a));
}
// periodic gradient noise (period a power of two): value, d/dx, d/dy
vec3 gn(vec2 x, int per, int s) {
  vec2 fl = floor(x), f = x - fl;
  ivec2 i = ivec2(fl);
  vec2 u = f*f*f*(f*(f*6.0 - 15.0) + 10.0), du = 30.0*f*f*(f*(f - 2.0) + 1.0);
  vec2 ga = gr(i, per, s), gb = gr(i + ivec2(1,0), per, s), gc = gr(i + ivec2(0,1), per, s), gd = gr(i + ivec2(1,1), per, s);
  float a = dot(ga, f), b = dot(gb, f - vec2(1,0)), c = dot(gc, f - vec2(0,1)), d = dot(gd, f - vec2(1,1));
  return vec3(a + u.x*(b-a) + u.y*(c-a) + u.x*u.y*(a-b-c+d),
    ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(a-b-c+d) + vec2(b,c) - a));
}`;

const TERRAIN = HEAD + NOISE + `
uniform float uSplit;
// ridged multifractal; slopes damp the finer octaves so gullies run down
// from sharp crests and the valley floors stay smooth
float height(vec2 uv) {
  vec2 p = uv * 8.0;
  p += 0.45 * vec2(gn(p, 8, 91).x, gn(p, 8, 92).x) + 0.12 * vec2(gn(p * 4.0, 32, 93).x, gn(p * 4.0, 32, 94).x);
  float a = 0.5, sum = 0.0, prev = 1.0, fr = 1.0;
  int per = 8;
  vec2 d = vec2(0.0);
  for (int i = 0; i < 7; i++) {
    vec3 n = gn(p * fr, per, i);
    float s = sqrt(n.x * n.x + 0.004);
    float r = 1.0 - 1.55 * s;
    d += -1.55 * n.yz * n.x / s * a;
    sum += a * r * r * prev / (1.0 + 0.16 * dot(d, d));
    prev = clamp(r * r * 1.25, 0.0, 1.0);
    a *= 0.5; fr *= 2.0; per *= 2;
  }
  return sum;
}
void main() {
  // half floats are too coarse for slopes between the texels of the big tile:
  // it carries the rounding error of the height in blue
  float h = height(vUv), q = uSplit > 0.5 ? floor(h * 512.0) / 512.0 : h;
  o = vec4(q, 0.5 + 0.7 * gn(vUv * 16.0, 16, 40).x, h - q, 1.0);
}`;

const WAVES = HEAD + NOISE + `
void main() {
  vec3 s = vec3(0.0), q = vec3(0.0);
  float a = 0.5, f = 16.0;
  int per = 16;
  for (int i = 0; i < 4; i++) {
    vec3 n = gn(vUv * f, per, 60 + i);
    s += vec3(n.x, n.yz) * a;
    n = gn(vUv * f, per, 70 + i);
    q += n * a;
    a *= 0.5; f *= 2.0; per *= 2;
  }
  o = vec4(s.yz, 0.5 + 0.75 * s.x, 0.5 + 0.75 * q.x); // slope, two fields
}`;

// ---- aurora --------------------------------------------------------------
const MAX_ROWS = 112;
const SPAN = 1.7;   // half-width of the sky map, in x/z
const VMAX = 1.15;  // its height, in y/z
const SKY = `
#define MAX_ROWS ${MAX_ROWS}
#define SPAN ${SPAN.toFixed(2)}
#define VMAX ${VMAX.toFixed(2)}
#define Z0 1.7
#define ZR 7.6
`;

const FOOT = HEAD + SKY + `
uniform sampler2D uNoi;
uniform vec4 uPh;      // curtain phases
uniform vec4 uDr;      // noise drifts, 0..1
uniform float uBands[32];
uniform float uRows;
uniform vec3 uPleat;   // depth, wave number, phase
uniform vec4 uRip[2];  // place, half-width, strength, lean
uniform vec4 uShow;    // extra height from the bass and the corona, near curtains, bass
float S(float g, float w) { g /= w; return g / sqrt(1.0 + g * g); }
vec2 warp(vec2 p) {
  vec2 q = p + (textureLod(uNoi, p * 0.021 + uDr.xy, 0.0).ba - 0.5) * 6.0;
  return q + (textureLod(uNoi, p * 0.075 + uDr.yx, 0.0).ab - 0.5) * 1.65;
}
float curve(vec2 q, float ph, float still) {
  return q.y + still * (0.75 * sin(q.x * 0.62 + ph) + 0.3 * sin(q.x * 1.63 - ph * 1.0 + 1.3));
}
// the accordion hinges on the middle of the picture and never folds past the viewer
float pleat(float x, float room, float amp) {
  float d = amp * sin(x * uPleat.y + uPleat.z);
  float h = clamp(0.5 + (room - d) / 1.2, 0.0, 1.0);
  return mix(room, d, h) - 0.6 * h * (1.0 - h);
}
float band(float x) {
  x = clamp(x, 0.0, 1.0) * 30.99;
  int i = int(x);
  float f = x - float(i);
  return mix(uBands[i], uBands[i + 1], f * f * (3.0 - 2.0 * f));
}
void main() {
  float s = (vUv.x * 2.0 - 1.0) * SPAN;
  float j = floor(gl_FragCoord.y);
  float za = Z0 * pow(ZR, j / uRows), zb = Z0 * pow(ZR, (j + 1.0) / uRows);
  vec2 qa = warp(vec2(s * za, za)), qb = warp(vec2(s * zb, zb));
  float zm = 0.5 * (za + zb);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float zi = i == 0 ? 2.9 : i == 1 ? 4.5 : i == 2 ? 6.7 : 9.8;
    float ph = uPh[i];
    float still = i < 2 ? 1.0 - 0.65 * uShow.w : 1.0;
    float ga = curve(qa, ph, still) - zi, gb = curve(qb, ph, still) - zi;
    if (i < 2) {
      float amp = uPleat.x * (i == 0 ? 0.8 : 1.0);
      ga += pleat(qa.x, zi - 1.9 - (ga + zi - qa.y), amp);
      gb += pleat(qb.x, zi - 1.9 - (gb + zi - qb.y), amp);
    }
    float w = 0.05 + 0.012 * zi;
    float dg = gb - ga;
    dg = abs(dg) < 1e-3 ? 1e-3 : dg;
    // the sheet integrated exactly across this depth slice
    float d = max(0.0, (S(ga + dg, w) - S(ga, w)) / dg) * (zb - za);
    if (d < 0.128 / uRows) continue;
    d = min(d, 140.8 / uRows);
    float a = mix(qa.x, qb.x, 0.5) + 0.25 * zm;
    // vertical rays: coarse bundles, fine filaments, a quick shimmer
    float r1 = textureLod(uNoi, vec2(a * 0.13 / (0.6 + 0.1 * zi) + uDr.z, 0.17 + 0.29 * fi), 0.0).b;
    float r2 = textureLod(uNoi, vec2(a * 0.42 / (0.6 + 0.1 * zi) - uDr.w, 0.41 + 0.23 * fi + uDr.z), 0.0).a;
    float rays = smoothstep(0.28, 0.72, r1) * (0.35 + 1.5 * smoothstep(0.34, 0.8, r2));
    rays = 0.10 + rays * 1.2;
    float patchy = smoothstep(0.22, 0.62, textureLod(uNoi, vec2(a * 0.013 + uDr.y, 0.6 + 0.21 * fi), 0.0).b);
    // which band this stretch of curtain plays
    float u = 0.5 + 0.5 * s / 1.15;
    if (i == 1 || i == 3) u = 1.0 - u;
    float e = band(u);
    float H = (0.26 + 0.16 * r1 + 0.25 * e * (0.55 + 0.9 * r2) + 0.18 * r2) * (0.8 + 0.07 * zi);
    H = (H + (i < 2 ? uShow.x * (0.5 + r2) : 0.0)) * uShow.y;
    if (i < 2) patchy = mix(patchy, 1.0, 0.75 * uShow.w);
    d *= rays * (0.3 + 0.7 * patchy) * (1.0 + 0.35 * e) * (i < 2 ? uShow.z : 1.0);
    float burn = 0.0;
    if (i < 3) for (int n = 0; n < 2; n++) {
      if (uRip[n].z < 0.01) continue;
      // ragged along the rays, soft over a couple of texels
      float x = abs(s - uRip[n].x - uRip[n].w * (zm - 4.0) + (r2 - 0.5) * 0.10 + (r1 - 0.5) * 0.06), hw = uRip[n].y;
      d *= 1.0 - 0.94 * uRip[n].z * smoothstep(hw + 0.006, hw * 0.6, x);
      float g = (x - hw) / 0.022;
      burn += uRip[n].z * exp(-g * g);
    }
    d *= 1.0 + 1.2 * burn;
    d *= i == 0 ? 0.75 : i == 1 ? 1.0 : i == 2 ? 0.9 : 0.75;
    acc += d * vec4(1.0, H, 0.35 * (r1 - 0.5) + 0.1 * fi, 0.25 + 0.4 * e + (i < 2 ? 1.7 * uShow.w : 0.0) + 1.5 * burn);
  }
  o = acc;
}`;

const CURTAIN = HEAD + SKY + `
uniform sampler2D uFoot;
uniform float uRows;
uniform vec3 uC0, uC1, uC2, uC3;
uniform vec2 uFall;    // kick, corona
uniform vec4 uNote[2]; // start, reach, strength, height
void main() {
  float v = vUv.y * VMAX;
  vec3 col = vec3(0.0);
  float k = pow(ZR, 1.0 / uRows), z = Z0 * sqrt(k);
  for (int j = 0; j < MAX_ROWS; j++) {
    if (float(j) >= uRows) break;
    vec4 f = textureLod(uFoot, vec2(vUv.x, (float(j) + 0.5) / uRows), 0.0);
    if (f.x > 0.001) {
      vec3 m = f.yzw / f.x;
      // a kick pulls the hems down, the near ones furthest; the tops stay
      float h = v * z - 1.4 - m.y + 0.75 * uFall.x * mix(1.0, 0.45, (z - Z0) / 8.0) + 0.3 * uFall.y;
      float H = max(m.x, 0.05) * (1.0 + 0.55 * uFall.x);
      float x = max(h, 0.0) / H;
      float e = smoothstep(-0.05, 0.10, h) * exp(-x * 1.25) + 0.07 * smoothstep(-0.05, 0.25, h) * exp(-x * 0.5);
      vec3 c = mix(uC1, uC2, smoothstep(0.25, 1.35, x));
      c = mix(c, uC3, smoothstep(1.2, 3.2, x));
      c = mix(uC0, c, smoothstep(-0.02, 0.11, h));
      // the bright hem of the curtain
      e += 0.55 * exp(-pow(abs(h - 0.06) / 0.07, 2.0)) * (0.35 + m.z);
      col += c * e * f.x * exp(-z * 0.035);
    }
    z *= k;
  }
  // the melody: a line drawn where there are rays to carry it
  float s = (vUv.x * 2.0 - 1.0) * SPAN, l = dot(col, vec3(0.33));
  float lit = 0.05 + 1.0 * smoothstep(0.02, 0.5, l);
  for (int n = 0; n < 2; n++) {
    if (uNote[n].z < 0.01) continue;
    float y = v - uNote[n].w - 0.050 * sin(s * 2.3 + uNote[n].x * 5.0) - 0.022 * sin(s * 5.3 - uNote[n].x * 9.0);
    float on = smoothstep(uNote[n].y, uNote[n].y - 0.35, abs(s - uNote[n].x));
    float g = y / 0.013, e = y > 0.0 ? 0.5 * exp(-y / 0.018) + 0.5 * exp(-y / 0.11) : exp(-g * g);
    vec3 c = mix(uC2, uC0, smoothstep(0.25, 0.8, uNote[n].w));
    c = mix(c / max(c.r, max(c.g, c.b)), vec3(1.0), 0.30);
    col += c * lit * on * uNote[n].z * 1.5 * e;
  }
  // fade towards the map's borders so clamped lookups stay quiet
  col *= smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x) * smoothstep(1.0, 0.85, vUv.y);
  o = vec4(col * 0.27, 1.0);
}`;

// ---- landscape -----------------------------------------------------------
const SCENE = HEAD + SKY + `
uniform vec2 uRes;
uniform sampler2D uTer, uNoi, uSky;
uniform vec3 uCam;     // x, height, pitch
uniform vec2 uTurn;    // yaw, roll
uniform vec3 uOff;     // scroll of the 64, 131 and 8 unit tiles, 0..1
uniform vec4 uPath;    // phases of the fjord's bends
uniform vec4 uWave;    // distance of the running light bands
uniform vec4 uWaveA;   // and their strengths
uniform vec2 uFlow;
uniform float uTw, uLod;
uniform vec3 uSwell;   // bass on the water: height, wave number, phase
uniform vec4 uHat;     // glitter: strength, how rare, where
uniform vec3 uBig;     // log2 of the size of the terrain, noise and sky maps over their standard
uniform float uFine;   // 0..1: extra fine relief, ripples and reflection taps
uniform float uStar;   // size of a star, fixed on screen
uniform vec3 uSteps;   // reflection march, shadow, skyline refinement
uniform float uStride; // step length of the main march
uniform vec3 uGlow;    // colour of the running bands
const vec3 MOON = vec3(-0.7494, 0.4397, -0.4950);

float path(float z) {
  return 5.2 * sin(z * 0.071 + uPath.x) + 2.3 * sin(z * 0.163 + uPath.y);
}
float ter(vec2 uv, float lod) {
  vec4 s = textureLod(uTer, uv, lod);
  return s.r + s.b;
}
float ground(vec2 p, float lod) {
  float m = ter(p / 64.0 + vec2(0.0, uOff.x), lod);
  float b = ter(p / 131.0 + vec2(0.37, uOff.y), 3.0 + uBig.x);
  float d = abs(p.x - path(p.y)) + (m - 0.45) * 2.6 - 2.0;
  float e = smoothstep(-1.0, 12.0, d);
  return -0.10 + 0.16 * smoothstep(0.0, 0.7, d) + e * m * (3.4 + 7.6 * b);
}
vec3 aurora(vec3 d, float lod) {
  float z = max(d.z, 0.15);
  vec2 q = d.xy / z;
  q.x *= 1.0 + 0.13 * max(q.y, 0.0);
  vec2 uv = vec2(q.x / SPAN * 0.5 + 0.5, max(q.y, 0.0) / VMAX);
  return textureLod(uSky, uv, max(0.0, lod + uBig.z)).rgb;
}
float h12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 stars(vec2 q, float cells, float px, float amt) {
  vec2 g = q * cells, i = floor(g), f = g - i;
  float r = h12(i + cells);
  if (r > amt) return vec3(0.0);
  float a = h12(i + 17.3), b = h12(i + 51.7), c = h12(i + 93.1);
  vec2 d = (f - 0.2 - 0.6 * vec2(a, b)) / (cells * px);
  float m = c * c * c * c;
  float tw = 0.75 + 0.25 * sin(uTw * (1.0 + floor(3.0 * a)) + b * 6.28);
  float s = exp(-dot(d, d) * (2.6 - 1.7 * m)) * (0.18 + 1.6 * m) * tw;
  if (uHat.x > 0.01 && fract(c * 7.0 + a + uHat.z) < 0.15) s *= 1.0 + 3.0 * uHat.x;
  return s * mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.86, 0.7), a * a);
}
vec3 skyBase(float v) {
  return mix(vec3(0.020, 0.050, 0.085), vec3(0.0035, 0.008, 0.024), smoothstep(0.0, 0.75, v));
}
vec3 sky(vec3 d, float px) {
  vec2 q = d.xy / max(d.z, 0.15);
  vec3 c = skyBase(q.y);
  // Milky Way: a tilted band of dust and unresolved stars
  vec2 m = mat2(0.80, 0.60, -0.60, 0.80) * (q - vec2(0.18, 0.55));
  float n = textureLod(uNoi, m * vec2(0.10, 0.17) + 0.31, 0.0).b, n2 = textureLod(uNoi, m * 0.31 + 0.7, 0.0).a;
  float band = exp(-pow(abs(m.x + (n - 0.5) * 0.35) / 0.2, 2.0));
  float dust = smoothstep(0.38, 0.62, n2 * 0.6 + n * 0.4 + 0.12 * (1.0 - band));
  c += band * (0.25 + 0.75 * dust) * mix(vec3(0.028, 0.034, 0.062), vec3(0.046, 0.042, 0.060), n2) * smoothstep(0.02, 0.4, q.y);
  float ext = smoothstep(0.08, 0.45, q.y);
  c += (stars(q, 34.0, px, 0.10) * 1.5 + stars(q, 80.0, px, 0.07 + 0.35 * band) * 0.7) * ext;
  return c;
}
vec3 haze(vec3 d) {
  vec3 a = aurora(vec3(d.x, 0.16 * max(d.z, 0.15), d.z), 6.0);
  return vec3(0.016, 0.036, 0.062) + a * 0.22;
}
// snow, rock and light on the ground at p
vec3 shade(vec3 p, float t, vec3 rd, bool full) {
  float raw = log2(t * uLod * 16.0) + 0.2, lod0 = max(0.0, raw), lod = max(0.0, raw + uBig.x);
  float e = max(0.045, t * uLod * 1.5);
  float h = ground(p.xz, lod);
  vec2 g = vec2(ground(p.xz + vec2(e, 0.0), lod) - h, ground(p.xz + vec2(0.0, e), lod) - h) / e;
  float dt = 0.5;
  if (full) {
    // close-up relief: the same tile read seven times finer
    vec2 uv = (p.xz / 64.0 + vec2(0.0, uOff.x)) * 7.0;
    // (the standard reading is soft close up; uFine sharpens it to the pixel)
    float l2 = lod0 + 2.807, l1 = max(mix(l2, max(raw + 2.807, l2 - 1.6), uFine) + uBig.x, 0.0), k = 1.2 / 1024.0 * exp2(l1 - uBig.x);
    float a = ter(uv, l1);
    vec2 gd = vec2(ter(uv + vec2(k, 0.0), l1) - a, ter(uv + vec2(0.0, k), l1) - a) / k * 7.0 / 64.0;
    float fade = 1.0 - smoothstep(2.0, 5.5, l2);
    g += gd * (0.62 - 0.26 * uFine) * fade;
    dt = mix(0.5, a, fade);
    // and grain: wind crust on the snow, joints in the rock
    float l3 = log2(t * uLod * 192.0);
    vec2 w = textureLod(uNoi, vec2(p.x, p.z) * 0.375 + vec2(0.0, uOff.z * 3.0), max(l3 + uBig.y, 0.0)).rg;
    float f3 = 1.0 - smoothstep(1.0, 5.0, l3);
    float f4 = 1.0 - smoothstep(0.5, 4.0, l3 + 2.0);
    vec2 w2 = textureLod(uNoi, vec2(p.x, p.z) * 1.5 + vec2(0.0, uOff.z * 12.0), max(l3 + 2.0 + uBig.y, 0.0)).rg;
    float st = textureLod(uNoi, vec2(p.y * 0.7 + 0.12 * p.x, p.x * 0.1 + p.z / 8.0 + uOff.z), max(l3 + 0.8 + uBig.y, 0.0)).r;
    g += w * 0.17 * f3 + w2 * 0.11 * f4;
    dt += (w.x + w.y) * 0.08 * f3 + (w2.x - w2.y) * 0.07 * f4 + st * 0.07 * f3;
  }
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  float grit = 1.0;
  if (full && uFine > 0.0) { // beds and cracks in the rock, finer than the strata
    float l4 = log2(t * uLod * 192.0) + 2.6;
    vec2 c = textureLod(uNoi, vec2(p.y * 1.7 + 0.5 * p.x, p.x * 0.8 + (p.z / 8.0 + uOff.z) * 4.0), max(l4 + uBig.y, 0.0)).rg;
    grit += uFine * (1.0 - smoothstep(1.0, 4.5, l4)) * (0.35 * c.x + 0.30 * c.y);
  }
  float snow = smoothstep(0.52, 0.64, n.y + (dt - 0.45) * 0.5 + 0.02 * p.y);
  snow *= smoothstep(0.015, 0.09, p.y + 0.05 * (dt - 0.5));
  vec3 alb = mix(vec3(0.125, 0.128, 0.145) * max(0.1, 0.1 + 2.0 * dt) * grit, vec3(0.78, 0.85, 0.96), snow);
  float dif = max(dot(n, MOON), 0.0);
  float sh = 1.0;
  if (full && dif > 0.0) {
    // the same reach whatever the number of steps
    float s = 0.12 + t * 0.006, grow = pow(33.3, 1.0 / (uSteps.y - 1.0));
    for (int i = 0; i < 16; i++) {
      if (float(i) >= uSteps.y) break;
      vec3 q = p + MOON * s;
      sh = min(sh, 0.5 + 5.0 * (q.y - ground(q.xz, lod0 + 0.5 + uBig.x)) / s);
      if (sh < 0.0) break;
      s *= grow;
    }
    sh = clamp(sh, 0.0, 1.0);
  }
  float ao = 0.45 + 0.55 * smoothstep(0.1, 0.65, ter(p.xz / 64.0 + vec2(0.0, uOff.x), 4.0 + uBig.x) + 0.25 * (n.y - 0.5));
  vec3 al = aurora(normalize(vec3(n.x * 0.9, 0.55, 0.75)), 6.5) + aurora(vec3(0.0, 0.5, 1.0), 8.0) * 0.8;
  vec3 c = alb * (vec3(0.42, 0.55, 0.80) * dif * sh * 0.62
    + vec3(0.016, 0.028, 0.055) * (0.4 + 0.6 * n.y) * ao
    + al * ao * (0.30 + 0.30 * n.y));
  return c;
}
// distance to the ground along a ray, or -1; near = closest miss
float march(vec3 ro, vec3 rd, float t0, float tmax, float eps, int steps, float stride, out vec2 near) {
  float t = t0, pt = t0;
  near = vec2(1e3, t0);
  for (int i = 0; i < 160; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    if (rd.y > 0.0 && p.y > 10.5) { t = tmax; break; }
    float h = p.y - ground(p.xz, max(0.0, log2(t * uLod * 16.0) + uBig.x));
    if (h < eps * t) {
      if (h < 0.0) {
        float a = pt, b = t;
        for (int j = 0; j < 5; j++) {
          t = 0.5 * (a + b);
          p = ro + rd * t;
          if (p.y < ground(p.xz, max(0.0, log2(t * uLod * 16.0) + uBig.x))) b = t; else a = t;
        }
        t = 0.5 * (a + b);
      }
      return t;
    }
    if (h / t < near.x) near = vec2(h / t, t);
    pt = t;
    t += stride * max(h * mix(0.36, 0.26, smoothstep(0.45, 1.1, p.y)) + t * mix(0.011 + 0.0005 * min(t, 40.0), 0.003, smoothstep(0.45, 1.1, p.y)), 0.01);
    if (t > tmax) break;
  }
  // out of steps while skimming a crest: it is the crest we are looking at
  if (t < tmax && near.x < 6.0 * eps + 0.002 && near.y > 0.8 * t) return near.y;
  return -1.0;
}
// The march can step over the last few pixels of a crest, which leaves a comb
// along the skyline: find the true closest approach near a miss.
float crest(vec3 ro, vec3 rd, float tmax, float eps, inout vec2 near) {
  float r = near.x * near.y * 0.4 + near.y * 0.03 + 0.01;
  float a = max(near.y - r, 0.5), b = min(near.y + r, tmax);
  for (int i = 0; i < 12; i++) {
    if (float(i) >= uSteps.z) break;
    float t = mix(a, b, 0.382), u = mix(a, b, 0.618);
    vec3 p = ro + rd * t, q = ro + rd * u;
    float f = (p.y - ground(p.xz, max(0.0, log2(t * uLod * 16.0) + uBig.x))) / t;
    float g = (q.y - ground(q.xz, max(0.0, log2(u * uLod * 16.0) + uBig.x))) / u;
    if (f < near.x) near = vec2(f, t);
    if (g < near.x) near = vec2(g, u);
    if (near.x < eps) return near.y;
    if (f < g) b = u; else a = t;
  }
  return -1.0;
}
vec3 fog(vec3 c, vec3 p, float t, vec3 rd) {
  float f = 1.0 - exp(-t * 0.015 - t * 0.026 * exp(-max(p.y, 0.0) * 0.8));
  f = mix(f, 1.0, smoothstep(26.0, 62.0, t)); // the last ridges dissolve before the march gives out
  return mix(c, haze(rd), f);
}
void main() {
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  float cr = cos(uTurn.y), sr = sin(uTurn.y), cp = cos(uCam.z), sp = sin(uCam.z), cy = cos(uTurn.x), sy = sin(uTurn.x);
  uv = mat2(cr, sr, -sr, cr) * uv * 0.60;
  vec3 rd = vec3(uv.x, uv.y * cp + sp, cp - uv.y * sp);
  rd = normalize(vec3(rd.x * cy + rd.z * sy, rd.y, rd.z * cy - rd.x * sy));
  vec3 ro = vec3(uCam.x, uCam.y, 0.0);
  float px = 1.2 / uRes.y;
  float tw = rd.y < -1e-4 ? -ro.y / rd.y : 1e4;
  float tmax = min(tw, 80.0);
  vec2 near;
  float t = march(ro, rd, 0.9, tmax, px * 0.35, uStride < 0.95 ? 160 : 128, uStride, near);
  if (t < 0.0 && uSteps.z > 0.0 && near.x < 0.02 && near.y < 79.0) t = crest(ro, rd, tmax, px * 0.35, near);
  vec3 col;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    col = shade(p, t, rd, true);
    // running light catches the shore
    vec4 q = (vec4(t) - uWave) / (0.3 + 0.08 * uWave);
    col += uGlow * dot(exp(-q * q), uWaveA) * 0.10 * exp(-max(p.y, 0.0) * 3.0);
    col = fog(col, p, t, rd);
  } else if (rd.y < -1e-4 && tw < 400.0) {
    // water
    vec3 p = ro + rd * tw;
    float foot = tw * px / sqrt(max(-rd.y, 0.004)); // mean pixel footprint
    float l = log2(foot * 64.0);
    vec2 b = p.xz / 8.0 + vec2(0.0, uOff.z);
    vec2 g = textureLod(uNoi, b + uFlow, max(0.0, l + uBig.y)).rg * 0.30
      + textureLod(uNoi, b * 3.0 + vec2(-uFlow.y, uFlow.x) * 2.0, max(0.0, l + 1.58 + uBig.y)).rg * 0.34
      + textureLod(uNoi, b.yx * 7.0 + vec2(uFlow.x, -uFlow.y) * 5.0, max(0.0, l + 2.8 + uBig.y)).gr * 0.42;
    float calm = 0.45 + 0.9 * smoothstep(0.35, 0.65, textureLod(uNoi, b * 0.25 + uFlow * 0.25, uBig.y).b); // cat's paws
    float wob = textureLod(uNoi, b * vec2(1.0, 1.0) - uFlow, 2.0 + uBig.y).a - 0.5;
    vec4 q = (vec4(tw * (1.0 + 0.45 * wob)) - uWave) / (0.14 + 0.07 * uWave);
    float run = dot(exp(-q * q), uWaveA);
    vec2 sl = g * calm * (0.125 + 0.40 * run) / (1.0 + tw * 0.03);
    // the passing front tilts the surface as well as roughening it
    sl.y += 0.09 * dot(q * exp(-q * q), uWaveA) / (1.0 + tw * 0.03);
    sl.y += uSwell.x * sin(p.z * uSwell.y - uSwell.z + 0.35 * p.x) / (1.0 + tw * 0.03);
    // capillary ripples, gone where a pixel would cover them
    if (uFine > 0.0) sl += uFine * 0.018 * calm * (1.0 - smoothstep(1.0, 4.5, l + 4.1))
      * textureLod(uNoi, b * 17.0 + vec2(uFlow.y, -uFlow.x) * 9.0, max(0.0, l + 4.1 + uBig.y)).rg;
    vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
    vec3 r = reflect(rd, n);
    r.y = abs(r.y) + 0.004;
    float c = clamp(dot(-rd, n), 0.0, 1.0);
    float fr = 0.10 + 0.90 * pow(1.0 - c, 4.0);
    float lod = min(3.0, 0.4 + tw * 0.12);
    vec3 a = aurora(r, lod);
    // rough water smears light vertically
    vec3 a1 = aurora(r + vec3(0.0, 0.05, 0.0), lod + 1.0), a2 = aurora(r + vec3(0.0, 0.13, 0.0), lod + 1.5);
    vec3 am = 0.4 * a + 0.3 * a1 + 0.3 * a2;
    if (uFine > 0.0) { // fill the gaps between the three images
      vec3 af = 0.28 * a + 0.2 * (a1 + a2) + 0.18 * aurora(r + vec3(0.0, 0.025, 0.0), lod + 0.6) + 0.14 * aurora(r + vec3(0.0, 0.09, 0.0), lod + 1.2);
      am = mix(am, af, uFine);
    }
    a = am;
    vec3 ref = skyBase(r.y / max(r.z, 0.15)) + a * 1.05;
    vec2 nn;
    float tr = march(p, r, 0.12 + tw * 0.02, 45.0, 0.003, int(uSteps.x), 1.0, nn);
    if (tr > 0.0) {
      vec3 pr = p + r * tr;
      ref = fog(shade(pr, tr + tw, r, false) * 0.75, pr, tr + tw, r);
    }
    col = vec3(0.0025, 0.009, 0.015) + aurora(vec3(0.0, 0.5, 1.0), 8.0) * 0.012;
    col = mix(col, ref, fr);
    float crest = smoothstep(0.1, 1.1, g.y * 1.4 + 0.45);
    col += uGlow * run * (0.10 + 1.6 * crest * crest) * 0.10 * exp(-tw * 0.025);
    if (uHat.x > 0.01) {
      // pinpricks of moonlight, the same size on screen near and far
      vec2 g = vUv * vec2(uRes.x / uRes.y, 1.0) * 64.0, i = floor(g);
      float r = h12(i + uHat.zw * 97.0), m = h12(i + uHat.wz * 53.0 + 7.0), wd = max(0.105, uStar * 38.0);
      vec2 d = (g - i - 0.22 - 0.56 * vec2(m, fract(m * 57.0))) / wd;
      float s = exp(-dot(d, d)) + 0.45 * exp(-d.y * d.y * 5.0 - abs(d.x) * 0.9);
      col += vec3(0.80, 0.92, 1.0) * uHat.x * step(uHat.y, r) * smoothstep(0.35, 0.9, crest) * (0.7 + 3.0 * m * m * m) * s * smoothstep(60.0, 25.0, tw);
    }
    col = fog(col, p, tw, rd);
  } else {
    col = sky(rd, uStar);
    vec3 a = aurora(rd, 0.0);
    col = col / (1.0 + 2.5 * dot(a, vec3(0.33))) + a + aurora(rd, 5.0) * 0.16;
    float v = rd.y / max(rd.z, 0.15);
    col = mix(col, haze(rd), 0.75 * exp(-max(v, 0.0) * 13.0));
    // antialias the skyline
    float k = 1.0 - smoothstep(0.0, 1.3, near.x / px);
    if (k > 0.0 && near.y < 80.0) {
      vec3 p = ro + rd * near.y;
      col = mix(col, fog(shade(p, near.y, rd, false), p, near.y, rd), k * 0.8);
    }
  }
  // filmic curve, with a trace of blue left in the shadows
  col *= 1.25;
  // compress by luminance first, so bright curtains keep their colour
  col /= 1.0 + 0.55 * max(col.r, max(col.g, col.b));
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.05));
  o = vec4(mix(col, col * vec3(0.95, 1.0, 1.06), 0.6), 1.0);
}`;

const TAU = Math.PI * 2;
// per kit.detail: sky map width, depth slices, [reflection, shadow, skyline]
// steps, stride of the main march, fine relief
const TIERS = [
  { sky: 1152, rows: 48, steps: [28, 7, 0], stride: 1.15, fine: 0 },
  { sky: 1536, rows: 64, steps: [34, 9, 0], stride: 1, fine: 0 },
  { sky: 2048, rows: 96, steps: [38, 12, 9], stride: 1, fine: 0.7 },
  { sky: 2560, rows: MAX_ROWS, steps: [44, 16, 12], stride: 0.85, fine: 1 },
];
const BUDGET = 1.25e6;
const STRIPS = 16; // the big terrain tile is baked in this many frames
// hem, body, upper, crown of the curtain (linear light)
const PALETTES = [
  [[0.95, 0.10, 0.45], [0.06, 1.00, 0.42], [0.62, 0.16, 0.95], [0.34, 0.08, 0.85]], // classic
  [[0.55, 0.20, 1.00], [0.04, 0.85, 0.80], [0.95, 0.10, 0.62], [0.50, 0.05, 0.70]], // teal to rose
  [[1.00, 0.28, 0.20], [0.22, 1.00, 0.30], [1.00, 0.14, 0.42], [0.55, 0.08, 0.85]], // solar storm
  [[0.10, 0.75, 1.00], [0.24, 0.32, 1.00], [1.00, 0.12, 0.70], [0.25, 0.12, 0.90]], // deep violet
];
const WAVE_END = 1e4; // light bands stop here: they accelerate, and would overflow to NaN
const wrap = (x, m) => x - Math.floor(x / m) * m;

export class AuroraFjord {
  constructor() {
    this.name = 'Aurora Fjord';
    this.fx = { bloom: 0.5, threshold: 0.42, knee: 0.25, vignette: 0.2, grain: 0, sharpen: 0.12 };
    this.z = Math.random() * 5000;
    this.speed = 1.4;
    this.ph = [0.4, 2.1, 4.4, 1.2];
    this.dr = [0.13, 0.57, 0.31, 0.77];
    this.fl = [0, 0];
    this.tw = 0;
    this.pal = Math.random() * PALETTES.length;
    this.bands = new Float32Array(32);
    this.peak = new Float32Array(32).fill(0.35);
    this.wave = [WAVE_END, WAVE_END, WAVE_END, WAVE_END];
    this.waveA = [0, 0, 0, 0];
    this.next = 0;
    this.energy = 0;     // slow, for the pace of the flight
    this.idle = 1;
    this.since = 9;      // seconds since the last kick
    this.quiet = 0;      // seconds of music without a kick
    this.kick = this.kickGoal = 0;
    this.bass = 0.2; this.wn = 1; this.pleat = 0;
    this.rip = [{ t: 9 }, { t: 9 }]; this.side = 1; this.ripBuf = new Float32Array(8);
    this.hat = 0; this.rare = 0.85; this.hatAt = [0, 0];
    this.pitch = 0.4; this.tone = 0;
    this.notes = [{ x: 0, t: 9, s: 0, y: 0.5 }, { x: 0, t: 9, s: 0, y: 0.5 }]; this.noteBuf = new Float32Array(8);
    this.corona = 9; this.queue = []; this.had = this.hush = 0; this.palGo = 0;
    this.yaw = null;
    this.fine = -1;
  }

  warm() {
    const k = (this.gl ||= new GLKit());
    if (!k.ok || this.progs) return;
    this.progs = {
      terrain: k.program(TERRAIN), waves: k.program(WAVES), foot: k.program(FOOT),
      curtain: k.program(CURTAIN), scene: k.program(SCENE),
    };
  }

  release() {
    if (!this.tex) return;
    for (const n in this.tex) this.gl.free(this.tex[n]);
    for (const n in this.big) this.gl.free(this.big[n]);
    this.tex = this.big = null;
    this.fine = -1;
  }

  _mips(t) {
    const gl = this.gl.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  _build() {
    const k = this.gl;
    this.tex = {
      ter: k.target(1024, 1024, { wrap: 'repeat' }),
      noi: k.target(512, 512, { wrap: 'repeat' }),
    };
    this.baked = 0;
    k.pass(this.progs.terrain, { uSplit: 0 }, this.tex.ter);
    this._mips(this.tex.ter);
    k.pass(this.progs.waves, {}, this.tex.noi);
    this._mips(this.tex.noi);
  }

  /** The sky map is redrawn every frame, so a new size needs no copying. */
  _sizeSky(T) {
    const { tex, gl: k } = this;
    if (tex.sky?.W === T.sky && tex.foot.H === T.rows) return;
    k.free(tex.sky);
    k.free(tex.foot);
    tex.foot = k.target(T.sky, T.rows);
    tex.sky = k.target(T.sky, T.sky / 4);
  }

  /** One slice of the bake of the double-size tiles; the last swaps them in. */
  _enlarge() {
    const k = this.gl, gl = k.gl, i = this.baked++;
    if (i === 0) this.big = { noi: k.target(1024, 1024, { wrap: 'repeat' }) };
    else if (i === 1) k.pass(this.progs.waves, {}, this.big.noi);
    else if (i === 2) this._mips(this.big.noi);
    else if (i === 3) this.big.ter = k.target(2048, 2048, { wrap: 'repeat' });
    else if (i < 4 + STRIPS) {
      const n = 2048 / STRIPS;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, (i - 4) * n, 2048, n);
      k.pass(this.progs.terrain, { uSplit: 1 }, this.big.ter);
      gl.disable(gl.SCISSOR_TEST);
    } else if (i === 4 + STRIPS) this._mips(this.big.ter);
    else {
      k.free(this.tex.ter);
      k.free(this.tex.noi);
      Object.assign(this.tex, this.big);
      this.big = null;
    }
  }

  _swell(strength) {
    this.wave[this.next] = 0.4;
    this.waveA[this.next] = strength;
    this.next = (this.next + 1) % 4;
  }

  _listen(audio, dt) {
    const ease = (p, v, up, dn = up) => p + (v - p) * (1 - Math.exp(-dt * (v > p ? up : dn)));
    const H = audio.hear, music = !!audio.musicActive;
    this.energy = ease(this.energy, audio.level || 0, 0.25);
    this.idle = ease(this.idle, music ? 0 : 1, 1.5, 3);

    // kick: down in a couple of frames, back in a third of a second
    // in a full mix a kick scores 0.3 to 0.5; a lone snare sets one off too, but
    // with no low end around it and its pitch far up
    const thump = H.low < 0.35 && H.bassPitch > 0.5 ? 0.25 : 1;
    let kick = H.kick && thump * (0.35 + 0.65 * Math.min(1, H.kick * 1.5));
    this.since = kick ? 0 : this.since + dt;
    this.quiet = kick || !music ? 0 : this.quiet + dt;
    if (audio.beat && this.quiet > 4) kick = 0.25; // it may just be out of the microphone's reach
    this.kickGoal = Math.max(kick, this.since > 0.07 ? this.kickGoal * Math.exp(-dt * 8) : this.kickGoal);
    this.kick = ease(this.kick, this.kickGoal, 60);
    if (kick) this._swell(kick);

    // bass: a kick's own boom is not a note, so hold back while it sounds
    const t = this.ph[0] * 3;
    const held = this.since < 0.14 ? this.bass : Math.min(1, Math.max(0, (H.bass - 0.2) * 2.2));
    this.bass = ease(this.bass, Math.max(held, 0.2 * this.idle), 8, 3);
    const low = Math.min(1, Math.max(0, (H.bassPitch - 0.05) * 3.2));
    this.wn = ease(this.wn, music ? 0.45 + 1.45 * low : 0.9 + 0.35 * Math.sin(t), music ? 6 : 0.5);
    this.pleat = wrap(this.pleat + 0.25 * dt, TAU);

    // snare: left and right in turn
    if (H.snare > 0.95 * H.kick) { // or it is the click of a kick
      this.side = -this.side;
      this.rip.unshift(this.rip.pop());
      this.rip[0] = { t: 0, s: 0.6 + 0.4 * H.snare, x: this.side * (0.25 + 0.5 * Math.random()) };
    }
    this.rip.forEach((r, i) => {
      const out = Math.min(1, r.t / 0.09), heal = Math.min(1, Math.max(0, (r.t - 0.12) / 0.2));
      this.ripBuf.set([r.x || 0, 0.02 + 0.14 * out * (2 - out) * (1 - heal * heal), r.t < 0.32 ? r.s * (1 - heal * heal) : 0, -0.04 * Math.sign(r.x || 1)], i * 4);
      r.t += dt;
    });

    // hats: other points every time
    if (H.hat) this.hatAt = [Math.random(), Math.random()];
    if (H.snare) this.hat = 0; // the splash of a snare is not a hat
    else this.hat = Math.max(H.hat && 0.4 + 0.6 * H.hat, this.hat * Math.exp(-dt * 11));
    this.rare = ease(this.rare, 0.80 - 0.14 * H.high, 6);

    // melody: the newest line follows the pitch, the one before it stays put
    this.pitch = ease(this.pitch, Math.min(1, Math.max(0, (H.pitch - 0.2) / 0.55)), 10);
    this.tone = ease(this.tone, H.tone, 10, 4);
    if (H.note && H.tone > 0.25) { // a hi-hat has no pitch
      this.notes.unshift(this.notes.pop());
      this.notes[0] = { x: 1.6 * Math.random() - 0.8, t: 0, s: 0.5 + 0.5 * H.note, y: 0.5 };
    }
    this.notes[0].y = 0.28 + 0.48 * this.pitch;
    this.notes.forEach((n, i) => {
      const life = Math.max(0, 1 - n.t / 0.8);
      const s = this.tone * (i ? 0 : 0.45) * Math.min(1, n.t / 0.1) + 0.9 * n.s * life * life * Math.min(1, this.tone * 2.5);
      this.noteBuf.set([n.x, 0.1 + 3 * Math.min(1, n.t / 0.35), s, n.y], i * 4);
      n.t = Math.min(9, n.t + dt);
    });

    // drop: a corona; break: the near curtains step back
    if (H.drop) {
      this.corona = 0;
      this.queue = [0, 0.12, 0.24, 0.36];
      this.palGo = 1;
    }
    this.corona = Math.min(9, this.corona + dt);
    this.queue = this.queue.map(q => q - dt).filter(q => q > 0 || (this._swell(1), false));
    this.had = !music ? 0 : H.low > 0.3 ? Math.min(20, this.had + dt) : this.had; // it takes some low end to miss it
    this.hush = ease(this.hush, music && H.low < 0.2 && this.had > 4 ? 1 : 0, 0.8, 5);
    const glide = Math.min(this.palGo, dt / 0.6);
    this.palGo -= glide;
    this.pal = wrap(this.pal + dt / 45 + glide, PALETTES.length);

    for (let i = 0; i < 32; i++) {
      // everything above the bass, spread over the curtains
      const x = 6 + i / 31 * 16.99, j = Math.floor(x);
      const v = Math.max(H.bands[j] + (H.bands[j + 1] - H.bands[j]) * (x - j),
        this.idle * (0.15 + 0.1 * Math.sin(i * 0.55 + t) + 0.05 * Math.sin(i * 0.9 - this.ph[2] * 5)));
      this.bands[i] = ease(this.bands[i], v, 20, 4.5);
    }
    for (let i = 0; i < 4; i++) {
      this.wave[i] = Math.min(WAVE_END, this.wave[i] + dt * (9 + this.wave[i] * 2.2));
      this.waveA[i] *= Math.exp(-dt * 3.2);
    }
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(...Object.values(this.progs))) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#03060f');
      g.addColorStop(0.62, '#0b2230');
      g.addColorStop(1, '#02070c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0, dt || 0));
    k.begin(w, h, BUDGET);
    k.audio(audio, dt);
    this._listen(audio, dt);
    if (!this.tex) this._build();
    const Q = TIERS[k.detail] || TIERS[1];
    this._sizeSky(Q);
    if (k.detail > 1 && k.halfRT && this.tex.ter.W < 2048) this._enlarge();
    // the fine relief fades in and out, and needs the big tiles
    const fine = this.tex.ter.W < 2048 ? 0 : Q.fine;
    this.fine = this.fine < 0 ? fine : this.fine + Math.max(-dt, Math.min(dt, fine - this.fine));

    // everything that moves is integrated, and wrapped to its own period
    this.speed += (1.6 + 0.4 * this.energy - this.speed) * Math.min(1, dt * 1.5);
    this.z += dt * this.speed;
    const z = this.z;
    const sp = 1.5;
    [0.11, -0.083, 0.062, -0.05].forEach((v, i) => { this.ph[i] = wrap(this.ph[i] + v * sp * dt, TAU); });
    [0.0016, 0.0023, 0.0035, 0.009].forEach((v, i) => { this.dr[i] = wrap(this.dr[i] + v * (i === 3 ? 2 : sp) * dt, 1); });
    this.fl[0] = wrap(this.fl[0] + 0.012 * dt, 4);
    this.fl[1] = wrap(this.fl[1] + 0.021 * dt, 4);
    this.tw = wrap(this.tw + dt * 2.2, TAU);

    const a = PALETTES[Math.floor(this.pal)];
    const b = PALETTES[(Math.floor(this.pal) + 1) % PALETTES.length];
    let f = this.pal % 1;
    f = f * f * (3 - 2 * f);
    const C = a.map((c, i) => c.map((v, j) => v + (b[i][j] - v) * f));

    const p1 = wrap(z * 0.071, TAU), p2 = wrap(z * 0.163, TAU);
    const path = (d) => 5.2 * Math.sin(d * 0.071 + p1) + 2.3 * Math.sin(d * 0.163 + p2);
    const x = path(0);
    const aim = Math.atan2(path(9) - x, 9) * 0.55;
    const yaw0 = this.yaw ?? aim;
    this.yaw = yaw0 + (aim - yaw0) * Math.min(1, dt * 1.2);
    const roll = (aim - this.yaw) * 0.5 + 0.012 * Math.sin(z * 0.21);
    const T = this.tex;
    // up in a tenth of a second, down over the rest of 1.8
    const c1 = Math.max(0, 1 - this.corona / 1.8), corona = Math.min(1, this.corona / 0.1) * c1 * (2 - c1);

    k.pass(this.progs.foot, {
      uNoi: T.noi, uPh: this.ph, uDr: this.dr, uBands: this.bands, uRows: Q.rows,
      uPleat: [this.bass * Math.min(1.45, 1.8 / this.wn), this.wn, this.pleat], uRip: this.ripBuf,
      uShow: [0.45 * this.bass, 1 + 1.3 * corona, 1 - 0.4 * this.hush, this.bass],
    }, T.foot);
    k.pass(this.progs.curtain, {
      uFoot: T.foot, uRows: Q.rows, uFall: [this.kick, corona], uNote: this.noteBuf, uC0: C[0], uC1: C[1], uC2: C[2], uC3: C[3],
    }, T.sky);
    this._mips(T.sky);
    k.pass(this.progs.scene, {
      uTer: T.ter, uNoi: T.noi, uSky: T.sky,
      uCam: [x, 0.42 + 0.03 * Math.sin(z * 0.37), 0.185],
      uTurn: [this.yaw, roll],
      uOff: [wrap(z / 64, 1), wrap(z / 131, 1), wrap(z / 8, 4)],
      uPath: [p1, p2, 0, 0], uWave: this.wave, uWaveA: this.waveA, uFlow: this.fl,
      uTw: this.tw, uSwell: [0.05 * this.bass, this.wn * 1.4, wrap(this.pleat * 4, TAU)],
      uHat: [this.hat, this.rare, ...this.hatAt], uLod: 1.2 / k.H,
      uBig: [Math.log2(T.ter.W / 1024), Math.log2(T.noi.W / 512), Math.log2(T.sky.W / 1536)],
      uStar: 1.2 / Math.min(k.H, h, Math.sqrt(BUDGET * h / w)),
      uFine: this.fine, uSteps: Q.steps, uStride: Q.stride,
      uGlow: C[1].map((v, i) => 0.7 * v + 0.3 * C[2][i]),
    });
    k.blit(ctx, w, h);
  }
}
