/**
 * Fractal Cathedral: an endless flight down the nave of an impossible church.
 *
 * The building is one signed distance field: a pointed-arch nave with ribbed
 * vaults, arcades, a gallery and side aisles, repeated bay by bay along a path
 * that slowly bends. Its stone skin is an inversion fractal, so columns and
 * vaults are carved with layered ornament that keeps morphing, with light
 * leaking out of the deepest cuts. Every bay listens to its own slice of the
 * spectrum (the stained glass fills like a meter), and each beat sends a wave
 * of light travelling down the ribs away from the viewer.
 *
 * Passes: a tiny cone-march that finds safe start distances, the raymarch
 * itself, two radial blurs for light shafts, then antialiasing and grading.
 *
 * kit.detail sets the step counts and, from 2 up, a grain in the stone, bronze
 * and marble. Inlay, leading and seams keep the width they have at the standard
 * size (uWide) while their edges sharpen with the resolution.
 */
import { GLKit } from '../lib/glhost.js?v=6';

const BAY = 4;
const LOOP = 256;                     // everything repeats after 64 bays
const A = (Math.PI * 2) / LOOP;
const WAVES = 6;

const pathX = z => 2.6 * Math.sin(z * A * 3) + 1.1 * Math.sin(z * A * 7 + 1);
const pathY = z => 0.9 * Math.sin(z * A * 4 + 2);

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform vec3 uCam;
uniform mat3 uRot;
uniform float uFov;
uniform vec4 uMorph;   // fractal scale, offsets, carving depth
const float A = ${A.toFixed(10)};
const float FLOOR = -1.7;
const float FAR = 58.0;

vec2 path(float z) {
  return vec2(2.6 * sin(z * A * 3.0) + 1.1 * sin(z * A * 7.0 + 1.0), 0.9 * sin(z * A * 4.0 + 2.0));
}
// proportions of the nave drift along the way: x half-width, y springing height
vec2 nave(float z) {
  return vec2(2.75 + 0.45 * sin(z * A * 5.0), 3.7 + 0.7 * sin(z * A * 6.0 + 1.3));
}
// pointed arch: negative inside. u >= 0 across, hw half width, v up from springing
float arch(float u, float v, float hw, float c) {
  return v > 0.0 ? length(vec2(u + c, v)) - (hw + c) : u - hw;
}
// folded sphere-inversion lattice; returns distance, writes orbit traps
float lace(vec3 p, float z, out vec3 trap) {
  float s = 1.0;
  trap = vec3(9.0);
  p = p * 1.5 + vec3(uMorph.y, uMorph.z, 0.0);
  float k0 = uMorph.x + 0.05 * sin(z * A * 9.0);
  for (int i = 0; i < 5; i++) {
    p = -1.0 + 2.0 * fract(0.5 * p + 0.5);
    float r2 = max(dot(p, p), 0.02);
    if (i < 1) trap.x = r2;
    if (i > 1) trap.y = min(trap.y, abs(p.x));
    if (i > 0 && s < 6.0) trap.z = min(trap.z, min(abs(p.x), abs(p.z)) / s);
    float k = k0 / r2;
    p *= k;
    s *= k;
  }
  // bars of constant thickness; near-exact close up, conservative further away
  float g = min(abs(p.y), min(abs(p.x), abs(p.z)) + 0.12) / (s * 1.5) - 0.052;
  return min(g * 0.85, g * 0.3 + 0.012);
}
struct Loc { vec3 q; float x, dn, qz, W, S, xo; };
Loc locate(vec3 p) {
  Loc l;
  vec2 c = path(p.z), n = nave(p.z);
  l.W = n.x; l.S = n.y;
  l.q = vec3(p.xy - c, p.z);
  l.x = abs(l.q.x);
  l.qz = abs(mod(p.z, 4.0) - 2.0);           // 0 on a column, 2 mid bay
  l.dn = arch(l.x, l.q.y - l.S, l.W, 1.5);
  l.xo = l.W + 3.4;
  return l;
}
float plain(Loc l) {
  float y = l.q.y;
  float mid = 2.0 - l.qz;                    // 0 mid bay
  float open = arch(mid, y - 0.75, 1.38, 0.9);
  float aisle = max(abs(l.x - l.W - 2.1) - 1.3, arch(abs(l.x - l.W - 2.1), y - 1.5, 1.3, 0.8));
  float hall = min(l.dn, min(max(open, l.x - l.xo + 0.2), aisle));
  // tall outer window niche, gallery niches
  hall = min(hall, max(arch(mid, y - 1.0, 1.0, 0.8), l.x - l.xo - 0.35));
  float g = abs(mod(l.qz + 0.0, 0.8) - 0.4);
  hall = min(hall, max(max(arch(g, y - l.S + 0.55, 0.24, 0.2), l.S - 1.15 - y), l.dn - 0.42));
  return -hall;
}
float bands(Loc l) {
  float y = l.q.y;
  // shafts that run up the piers and turn into vault ribs
  float r = 0.17 + 0.09 * smoothstep(0.22, 0.0, abs(abs(y - l.S + 1.0) - 0.75)) + 0.12 * smoothstep(-1.0, FLOOR, y);
  r -= 0.016 * smoothstep(0.1, 1.0, cos(l.qz * 52.0));   // fluting
  float d = length(vec2(l.dn, l.qz)) - r;
  d = min(d, length(vec2(l.dn, l.qz - 0.36)) - 0.085);
  // diagonal ribs crossing at the crown
  float h = clamp((y - l.S) / 3.6, 0.0, 1.1);
  if (y > l.S) d = min(d, 0.75 * length(vec2(l.dn, l.qz - 2.0 * h * h * (1.6 - 0.6 * h))) - 0.075);
  // string courses
  float e = min(abs(y - l.S + 1.35), abs(y - l.S - 0.02));
  if (l.dn < 0.4) d = min(d, length(vec2(l.dn, e)) - 0.075);
  // archivolts around the arcade
  float open = arch(2.0 - l.qz, y - 0.75, 1.38, 0.9);
  d = min(d, length(vec2(open + 0.02, l.x - l.W + 0.02)) - 0.085);
  d = min(d, length(vec2(open - 0.2, l.x - l.W + 0.0)) - 0.05);
  return d;
}
float mapT(vec3 p, out vec3 trap) {
  trap = vec3(1.0);
  Loc l = locate(p);
  float base = plain(l);
  float d = base, rib = bands(l);
  if (min(base, rib) < 0.12) {
    float f = lace(vec3(l.x, l.q.y, l.qz), p.z, trap);
    // lace in front, a rounded relief wall behind it, engraving on the ribs
    float relief = uMorph.w - 0.09 * smoothstep(0.8, 0.0, trap.x);
    // glazing stays smooth: outer windows and the gallery lancets
    float gy = l.q.y - l.S + 0.62;
    float pane = max(smoothstep(l.xo - 0.5, l.xo + 0.05, l.x) * smoothstep(0.22, 0.0, arch(2.0 - l.qz, l.q.y - 1.0, 1.0, 0.8)),
      smoothstep(-0.1, 0.32, l.dn) * smoothstep(0.85, 0.5, abs(gy)) * smoothstep(1.1, 0.9, l.x - l.W));
    d = min(base + relief * (1.0 - pane), max(base, f));
    rib = max(rib, min(rib + 0.013, f));
    d *= 0.88;
  }
  d = min(d, rib);
  return min(d, l.q.y - FLOOR) * 0.92;
}
float map(vec3 p) { vec3 t; return mapT(p, t); }
vec3 ray(vec2 uv) {
  vec2 s = (uv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  return normalize(uRot * vec3(s * uFov, 1.0));
}
`;

// Cone march: how far can a whole tile of pixels travel safely?
const PRE = COMMON + `
uniform float uCone;
void main() {
  vec3 rd = ray(vUv);
  float cone = 2.3 * uFov / uRes.y;
  float t = 0.05;
  for (int i = 0; i < 80; i++) {
    if (float(i) >= uCone) break;
    float d = map(uCam + rd * t);
    float r = cone * t;
    if (d < r + 0.01 || t > FAR) break;
    t += (d - r) * 0.95;
  }
  o = vec4(max(0.05, t * 0.985 - 0.03));
}`;

const SCENE = COMMON + `
uniform sampler2D uAudio, uPre;
uniform float uTime, uBass, uMid, uTreb, uLevel, uPulse;
uniform vec2 uWaves[${WAVES}];  // distance ahead of the camera, strength
uniform vec3 uColA, uColB, uColC;
uniform float uWide;   // pixel size of the standard rendering, in pixels of this one
uniform float uFine;   // 0..1: grain of the materials
uniform vec4 uSteps;   // march, reflection, air, occlusion

// 1 within a line, 0 outside: the edge ramp is w wide, centred where the
// standard rendering has it
float inside(float d, float centre, float w) { return 1.0 - smoothstep(centre - 0.5 * w, centre + 0.5 * w, d); }

uint h3(ivec3 p) {
  uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return n;
}
float h31(ivec3 p, int per) {
  p.z = p.z & (per - 1);
  return float(h3(p) & 65535u) / 32767.5 - 1.0;
}
// value noise and its gradient; repeats along z after per cells (a power of 2)
vec4 vn(vec3 x, int per) {
  vec3 fl = floor(x), f = x - fl;
  ivec3 i = ivec3(fl);
  vec3 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = h31(i, per), b = h31(i + ivec3(1,0,0), per), c = h31(i + ivec3(0,1,0), per), d = h31(i + ivec3(1,1,0), per);
  float e = h31(i + ivec3(0,0,1), per), g = h31(i + ivec3(1,0,1), per), h = h31(i + ivec3(0,1,1), per), k = h31(i + ivec3(1,1,1), per);
  float x0 = mix(a, b, u.x), x1 = mix(c, d, u.x), x2 = mix(e, g, u.x), x3 = mix(h, k, u.x);
  float y0 = mix(x0, x1, u.y), y1 = mix(x2, x3, u.y);
  return vec4(mix(y0, y1, u.z), du * vec3(
    mix(mix(b - a, d - c, u.y), mix(g - e, k - h, u.y), u.z), mix(x1 - x0, x3 - x2, u.z), y1 - y0));
}

float wave(float dz, float front) {
  float e = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    float x = dz - uWaves[i].x;
    // sharp front, soft wake towards the viewer
    e += uWaves[i].y * (x > 0.0 ? exp(-x * x * front) : exp(x * 0.42));
  }
  return min(e, 1.6);
}
// spectrum slice owned by the bay at z, blended between neighbours
float band(float z) {
  float b = mod(z / 4.0, 64.0);
  float u = abs(mod(b * 3.0, 32.0) - 16.0) / 16.0;
  return texture(uAudio, vec2(0.03 + 0.8 * u, 0.25)).r;
}
vec3 hue(float z) {
  float a = 0.5 + 0.5 * sin(z * A * 10.0 + uTime * 0.11);
  float b = 0.5 + 0.5 * sin(z * A * 23.0 - uTime * 0.07 + 2.0);
  return mix(mix(uColA, uColB, smoothstep(0.25, 0.75, a)), uColC, 0.55 * smoothstep(0.55, 1.0, b));
}
vec3 normalAt(vec3 p, float e) {
  vec2 k = vec2(1.0, -1.0);
  vec3 n = k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e)
         + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e);
  return n / max(length(n), 1e-6);
}
float march(vec3 ro, vec3 rd, float t, float px, int steps, float far) {
  for (int i = 0; i < 128; i++) {
    if (i >= steps) break;
    float d = map(ro + rd * t);
    if (d < px * t || t > far) break;
    t += d;
  }
  return t;
}
vec3 fogCol(float z) {
  return mix(uColA, uColC, 0.25 + 0.25 * sin(uTime * 0.09)) * 0.13;
}
// stained glass: u across, v up, both in metres; returns emission mask + tint
vec3 glass(float u, float v, float z, float en, float bnd, vec3 c, float px) {
  float w = px * 1.4 + 0.012, wc = px * uWide * 1.4 + 0.012;
  float r = length(vec2(u, v - 1.05));
  float an = atan(u, v - 1.05 + 1e-5);
  float ros = min(abs(r - 0.72), min(abs(r - 0.36), abs(r - 0.12)));
  ros = min(ros, r > 0.12 ? r * abs(sin(an * 6.0)) / 6.0 : 1.0);
  float lan = min(abs(mod(u + 0.2, 0.4) - 0.2), abs(mod(v, 0.34) - 0.17));
  vec2 cell = r < 0.72 ? vec2(floor(an * 1.9099 + 0.5), floor(r * 2.8) + 9.0) : floor(vec2(u + 0.2, v) / vec2(0.4, 0.34));
  float lead = 1.0 - inside(r < 0.72 ? ros : lan, wc, 1.2 * w);
  float h = fract(sin(dot(vec3(mod(cell, 32.0), mod(floor(z / 4.0), 64.0)), vec3(12.99, 78.23, 37.7))) * 4375.5);
  vec3 tint = mix(c, h < 0.33 ? uColB : (h < 0.66 ? uColC : uColA), 0.65);
  float lit = 0.3 + 1.5 * smoothstep(0.1, -0.12, (v + 1.6) / 4.4 - bnd) * bnd;
  return tint * (0.12 + lead * lit * (0.55 + 0.7 * h)) * (0.7 + 0.55 * en);
}
vec3 shade(vec3 p, vec3 rd, float t, float px, bool full) {
  vec3 trap;
  mapT(p, trap);
  Loc l = locate(p);
  float fw = px * t, fs = fw * uWide;        // footprint of a pixel, here and at standard size
  float e = max(fw * 1.2, 0.0012), es = max(fs * 1.2, 0.0012);
  vec3 n = normalAt(p, e);
  float y = l.q.y, dz = p.z - uCam.z;
  float ao = 1.0;
  if (full) {
    float a = 0.0, s = 1.0;
    // 4 taps, or 8 at half weight spread around the same distances
    bool eight = uSteps.w > 4.5;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= uSteps.w) break;
      float x = eight ? 0.75 + 0.5 * float(i) : 1.0 + float(i);
      float h = 0.035 * x * x + e;
      a += max(0.0, h - map(p + n * h)) * s / h * (eight ? 0.5 : 1.0);
      s *= eight ? 0.7874 : 0.62;
    }
    ao = clamp(1.0 - a * 0.5, 0.0, 1.0);
    ao *= ao;
  } else ao = 0.6;

  float bnd = band(p.z), wv = wave(dz, 1.6);
  float en = 0.22 + 0.9 * bnd + 1.9 * wv;
  vec3 c = hue(p.z);
  bool isFloor = y < FLOOR + 0.012 + es;
  float base = plain(l), rib = bands(l);
  bool onRib = rib < 0.012 + es * 2.0 && rib < base + 0.03 && !isFloor;

  // stone, tinted by the orbit traps, with metal inlay on the tight folds
  float t1 = clamp(sqrt(trap.x) * 1.1, 0.0, 1.0);
  vec3 alb = mix(vec3(0.17, 0.14, 0.15), vec3(0.72, 0.64, 0.56), t1);
  alb = mix(alb, uColB * 0.8 + 0.1, 0.45 * smoothstep(0.16, 0.0, trap.y));
  alb = mix(alb, uColA * 0.7 + 0.08, 0.40 * smoothstep(0.05, 0.0, trap.z));
  float gold = 0.0;
  if (onRib) { alb = vec3(0.85, 0.60, 0.33); gold = 1.0; }
  if (isFloor) {
    // inlaid marble: rings and diamonds, filtered with distance
    vec2 f = vec2(l.x, l.qz);
    float w = fw * 3.0 + 0.012, wc = fs * 3.0 + 0.012;
    float dl = min(abs(abs(f.x) + f.y - 2.0), abs(length(f - vec2(0.0, 2.0)) - 1.15));
    dl = min(dl, min(abs(length(f) - 0.8), abs(f.x - l.W + 0.55)));
    float ln = inside(dl, 0.0275 + 0.5 * wc, 0.015 + w);
    float chk = smoothstep(-w, w, sin(f.x * 6.2832) * sin(f.y * 6.2832) * 0.16);
    alb = mix(vec3(0.05, 0.05, 0.065), vec3(0.13, 0.12, 0.13), chk * smoothstep(30.0, 8.0, t));
    alb = mix(alb, vec3(0.9, 0.62, 0.32), ln * 0.7);
    gold = ln;
  }
  if (full && uFine > 0.0) {
    // grain: tooled stone, hammered bronze, veined marble; each octave fades
    // out before a pixel spans half a cell
    float g1 = uFine * (1.0 - smoothstep(0.15, 0.5, fw * 16.0)), g2 = uFine * (1.0 - smoothstep(0.15, 0.5, fw * 64.0));
    if (g1 > 0.0) {
      vec3 q = l.q;
      vec4 a = vn(q * 16.0, 4096) * g1, b = g2 > 0.0 ? vn(q * 64.0, 16384) * g2 : vec4(0.0);
      if (isFloor) {
        vec4 big = vn(q * 2.0 + vec3(0.0, 7.0, 0.0), 512);
        float vein = vn(q * 4.0 + 1.6 * big.yzw, 1024).x + 0.22 * a.x + 0.08 * b.x;
        float v = 1.0 - smoothstep(0.0, 0.16 + 8.0 * fw, abs(vein));
        alb *= 1.0 + (1.0 - gold) * (0.30 * v * uFine * (1.0 - smoothstep(0.02, 0.08, fw)) + 0.16 * a.x + 0.10 * b.x);
      } else {
        vec3 gr = (a.yzw * 0.6 + b.yzw) * (onRib ? 0.032 : 0.09);
        n = normalize(n - gr + n * dot(gr, n));
        alb *= 1.0 + (onRib ? 0.07 : 0.18) * (a.x + 0.8 * b.x);
      }
    }
  }
  // light rig: cool glass from the aisles, warm glow from the ribs, a lantern
  // that travels ahead of the viewer, and a soft headlamp
  vec3 col = vec3(0.0);
  float sx = l.q.x < 0.0 ? -1.0 : 1.0;
  float sz = mod(p.z, 4.0) < 2.0 ? 1.0 : -1.0;
  vec3 V = -rd;
  vec3 toRib = normalize(vec3(-sx * 0.55, y > l.S ? -0.7 : 0.35, sz * (0.25 + l.qz)));
  vec3 toWin = normalize(vec3(sx * 1.0, 0.45, -sz * 0.35));
  vec3 lp = uCam + vec3(0.0, 0.0, 9.0);
  lp.xy = path(lp.z) + vec2(0.0, 1.6);
  vec3 L = lp - p;
  float l2 = dot(L, L);
  L /= max(sqrt(l2), 1e-3);
  float dRib = max(dot(n, toRib), 0.0) * exp(-l.qz * 0.9);
  dRib *= 0.5;
  float inA = smoothstep(l.W - 1.6, l.W + 1.2, l.x) * smoothstep(5.0, 1.0, y);
  vec3 cool = mix(uColA, c, 0.35), warm = mix(uColB, c, 0.25);
  col += alb * warm * dRib * en * 1.5;
  col += alb * cool * (0.15 + max(dot(n, toWin), 0.0) * smoothstep(0.05, 0.45, dot(n, V))) * inA * (0.4 + en) * 0.55;
  col += alb * mix(warm, vec3(1.0, 0.85, 0.7), 0.5) * max(dot(n, L), 0.0) * (5.0 + 7.0 * uPulse) / (3.0 + l2);
  col += alb * vec3(0.9, 0.85, 1.0) * max(dot(n, V), 0.0) * 0.5 / (1.0 + t * t * 0.05);
  col += alb * mix(uColA, vec3(0.5), 0.3) * (0.5 + 0.5 * n.y) * 0.14;
  // specular from lantern and ribs
  float sh = isFloor ? 60.0 : 22.0;
  float sp = pow(max(dot(n, normalize(L + V + 1e-4)), 0.0), sh) * 9.0 / (4.0 + l2);
  sp += pow(max(dot(n, normalize(toRib + V + 1e-4)), 0.0), sh) * exp(-l.qz) * en * 0.5;
  col += mix(vec3(0.35), alb * 1.6, gold) * warm * sp * (0.5 + gold);
  // cool rim
  float fr = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 4.0);
  col += cool * fr * 0.13 * (0.5 + en);
  col *= ao;

  // emissive: light behind the lace, the neon seam on each rib, windows
  if (!isFloor && !onRib) {
    float deep = smoothstep(uMorph.w * 0.45, uMorph.w * 0.98, -base);
    col = mix(col, col * 0.35 + c * (0.02 + 0.20 * en) * (0.12 + 1.6 * smoothstep(0.45, 0.02, trap.x)), deep);
    float cut = inside(trap.z, 0.01 + fs, 0.02 + fw * 2.0) * smoothstep(34.0, 10.0, t);
    col += mix(uColC, c, 0.5) * cut * (deep * 0.8 + 0.2) * (0.10 + 0.55 * uTreb + 0.5 * bnd + 1.1 * wv);
  }
  float seam = inside(l.qz, 0.0285 + fs, 0.033 + fw * 2.0) * step(l.dn, -0.1) * step(FLOOR + 0.1, y);
  col += mix(c, vec3(1.0, 0.9, 0.8), 0.25) * seam * (0.35 + 2.6 * wv + 1.5 * bnd);
  float mid = 2.0 - l.qz;
  float wa = arch(mid, y - 1.0, 1.0, 0.8);
  if (l.x > l.xo + 0.1 && wa < 0.04) col = glass(mid * sz, y, p.z, en, bnd, c, px * t) * 1.1;
  if (l.x > l.W && l.dn > 0.3 && l.dn < 0.9 && y > l.S - 1.2 && y < l.S && l.x < l.W + 1.0) {
    // the gallery: small lancets of leaded glass, each its own spectrum bar
    float w = fw * 1.5 + 0.014, wc = fs * 1.5 + 0.014;
    vec2 g = vec2(abs(mod(l.qz, 0.4) - 0.2), y - l.S + 1.12);
    float id = floor(l.qz / 0.4);
    float sp1 = texture(uAudio, vec2(0.04 + 0.17 * id + 0.03 * mod(floor(p.z / 4.0), 4.0), 0.25)).r;
    float body = smoothstep(w, -w, arch(g.x, g.y - 0.68, 0.135, 0.12));
    float lead = 1.0 - inside(min(g.x, abs(mod(g.y, 0.16) - 0.08)), 0.9 * wc, 1.2 * w);
    float fill = 0.16 + 1.1 * smoothstep(0.06, -0.06, g.y - 0.12 - sp1 * 0.95);
    col = mix(alb * 0.10 * ao, mix(c, uColC, 0.25 + 0.5 * mod(id, 2.0)) * fill * (0.4 + 0.45 * en) * (0.25 + 0.75 * lead), body);
  }
  if (isFloor) {
    // pools of coloured light thrown between the piers
    float pool = exp(-2.2 * mid * mid) * smoothstep(0.2, l.W + 0.8, l.x);
    col += c * pool * en * (0.08 + alb * 1.4) * ao;
  }
  return col;
}
// light scattered in the air between a and b along the ray
vec3 haze(vec3 ro, vec3 rd, float t, float j) {
  vec3 sum = vec3(0.0);
  float T = min(t, 40.0), prev = 0.0;
  float N = uSteps.z;
  for (int i = 0; i < 26; i++) {
    if (float(i) >= N) break;
    float f = (float(i) + 0.42 + 0.16 * j) / N;
    float s = T * f * f;
    float ds = s - prev; prev = s;
    vec3 p = ro + rd * s;
    vec2 q = p.xy - path(p.z);
    float mid = 2.0 - abs(mod(p.z, 4.0) - 2.0);
    float x = abs(q.x);
    // beams fall inward and down through the arcade
    float beam = exp(-mid * mid * 1.6) * smoothstep(-1.0, 3.6, x + (q.y - 1.2) * 0.35) * smoothstep(4.8, 1.0, q.y);
    float e = 0.18 + 0.75 * band(p.z) + 1.7 * wave(p.z - uCam.z, 0.07);
    sum += mix(uColA, hue(p.z), 0.45) * ds * e * (0.004 + 0.019 * beam) * exp(-s * 0.035);
  }
  float cover = 1.0 - 0.5 / N;                    // how much of the ray that covered
  return sum * 0.92456 / (cover * cover);
}
void main() {
  vec3 rd = ray(vUv);
  float px = uFov / uRes.y;
  float t0 = texture(uPre, vUv).r;
  float t = march(uCam, rd, t0, px, int(uSteps.x), FAR);
  t += map(uCam + rd * t) * 0.8;                    // settle onto the surface
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 p = uCam + rd * t;
  vec3 far = (fogCol(p.z) + hue(uCam.z + 60.0) * 0.05) * (1.0 + 0.8 * uPulse + 1.2 * uBass);
  vec3 col = far;
  if (t < FAR) {
    col = shade(p, rd, t, px, true);
    vec2 c = path(p.z);
    if (p.y - c.y < FLOOR + 0.012 + px * uWide * t * 1.5 && t < 30.0) {
      // polished floor: a second, shorter march
      vec3 r = vec3(rd.x, abs(rd.y), rd.z);
      vec3 ro = p + vec3(0.0, 0.03 + px * t * 2.0, 0.0);
      float rt = march(ro, r, 0.05, px * 4.0 + 0.002 - 0.001 * uFine, int(uSteps.y), 26.0);
      vec3 rc = rt < 26.0 ? shade(ro + r * rt, r, rt + t, px * 1.5, false) : far;
      rc = mix(rc, far, 1.0 - exp(-rt * 0.05));
      float F = 0.10 + 0.75 * pow(1.0 - clamp(r.y, 0.0, 1.0), 4.0);
      col += rc * F * smoothstep(30.0, 16.0, t);
    }
    col = mix(far, col, exp(-t * t * 0.0011 - t * 0.012));
  }
  col += haze(uCam, rd, t, j);
  col = max(col, 0.0);
  float m = max(col.r, max(col.g, col.b));
  o = vec4(sqrt(col / (1.0 + m)), 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform sampler2D uTex;
vec3 dec(vec3 c) { c *= c; float m = max(c.r, max(c.g, c.b)); return c / max(1.0 - m, 0.02); }
`;

// Radial smear towards the vanishing point; run twice for long smooth shafts
const RAYS = HEAD + `
uniform vec2 uVP;
uniform float uStep, uFirst, uTaps;
void main() {
  vec3 s = vec3(0.0);
  float ws = 0.0;
  float d = 8.0 / (uTaps - 1.0);             // the same reach in 9 or more taps
  for (int i = 0; i < 17; i++) {
    if (float(i) >= uTaps) break;
    float x = float(i) * d;
    vec2 uv = mix(vUv, uVP, x * uStep);
    vec3 c = texture(uTex, uv).rgb;
    if (uFirst > 0.5) { c = min(dec(c), vec3(4.0)); c *= smoothstep(0.35, 1.6, max(c.r, max(c.g, c.b))); }
    float w = 1.0 - x * 0.085;
    s += c * w; ws += w;
  }
  s /= ws;
  o = vec4(uFirst > 0.5 ? s * 0.25 : s, 1.0);
}`;

const FINAL = HEAD + `
uniform sampler2D uRays;
uniform vec3 uColA, uColB;
uniform float uPulse, uExp;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec2 e = 1.0 / vec2(textureSize(uTex, 0));
  vec3 m = texture(uTex, vUv).rgb;
  float a = lum(texture(uTex, vUv + e * vec2(-1.0, -1.0)).rgb), b = lum(texture(uTex, vUv + e * vec2(1.0, -1.0)).rgb);
  float c = lum(texture(uTex, vUv + e * vec2(-1.0, 1.0)).rgb), d = lum(texture(uTex, vUv + e * vec2(1.0, 1.0)).rgb);
  float lm = lum(m), lo = min(lm, min(min(a, b), min(c, d))), hi = max(lm, max(max(a, b), max(c, d)));
  if (hi - lo > 0.04) {                      // FXAA along the local edge
    vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
    float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03, 0.008));
    dir = clamp(dir * k, -6.0, 6.0) * e;
    vec3 A1 = 0.5 * (texture(uTex, vUv - dir / 6.0).rgb + texture(uTex, vUv + dir / 6.0).rgb);
    vec3 B1 = 0.5 * A1 + 0.25 * (texture(uTex, vUv - dir * 0.5).rgb + texture(uTex, vUv + dir * 0.5).rgb);
    float lb = lum(B1);
    m = lb < lo || lb > hi ? A1 : B1;
  }
  vec3 col = dec(m);
  col += texture(uRays, vUv).rgb * 4.0 * (0.2 + 0.22 * uPulse);
  col = max(col - 0.02, 0.0) * uExp;
  // filmic curve, then a split tone: cool shadows, warm lights
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.75);
  float y = lum(col);
  col = mix(vec3(y), col, 1.25);
  col += (uColA * 0.035) * (1.0 - y) * (1.0 - y);
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// cool glass, warm ribs, accent
const PALETTES = [
  [[0.16, 0.42, 1.0], [1.0, 0.50, 0.16], [0.95, 0.16, 0.50]],
  [[0.05, 0.72, 0.78], [1.0, 0.36, 0.22], [1.0, 0.76, 0.26]],
  [[0.45, 0.24, 1.0], [1.0, 0.62, 0.22], [0.10, 0.80, 0.95]],
  [[0.08, 0.72, 0.42], [1.0, 0.70, 0.24], [0.28, 0.40, 1.0]],
  [[0.85, 0.12, 0.50], [1.0, 0.56, 0.20], [0.22, 0.50, 1.0]],
];

// per kit.detail: [march, reflection, air, occlusion], cone march, shaft taps, grain
const TIERS = [
  { steps: [64, 22, 9, 4], cone: 56, taps: 9, fine: 0 },
  { steps: [80, 30, 13, 4], cone: 56, taps: 9, fine: 0 },
  { steps: [104, 42, 18, 4], cone: 64, taps: 13, fine: 0.7 },
  { steps: [128, 60, 26, 8], cone: 80, taps: 17, fine: 1 },
];
const BUDGET = 1.05e6;

export class FractalCathedral {
  constructor() {
    this.name = 'Fractal Cathedral';
    this.fx = { bloom: 0.5, threshold: 0.42, knee: 0.25, vignette: 0.22, grain: 0, sharpen: 0.15 };
    this.z = Math.random() * LOOP;
    this.time = Math.random() * 300;
    this.speed = 2;
    this.kick = this.bass = this.mid = this.treb = this.level = this.roll = 0;
    this.waves = Array.from({ length: WAVES }, () => ({ d: 999, s: 0 }));
    this.next = 0;
    this.idle = 0;
    this.fine = -1;
    this.buf = new Float32Array(WAVES * 2);
  }

  warm() {
    this.k ||= new GLKit();
    if (!this.k.ok || this.progs) return;
    this.progs = [PRE, SCENE, RAYS, FINAL].map(f => this.k.program(f));
  }

  release() {
    if (!this.tg) return;
    for (const t of Object.values(this.tg)) if (t.tex) this.k.free(t);
    this.tg = null;
  }

  _targets(W, H) {
    if (this.tg && this.tg.W === W && this.tg.H === H) return this.tg;
    this.release();
    const k = this.k;
    const s = n => [Math.max(2, Math.ceil(W / n)), Math.max(2, Math.ceil(H / n))];
    this.tg = {
      W, H,
      pre: k.target(...s(8), { filter: 'nearest' }),
      scene: k.target(W, H),
      r1: k.target(...s(4)),
      r2: k.target(...s(4)),
    };
    return this.tg;
  }

  _advance(audio, dt) {
    const ease = (p, v, up, dn) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    this.bass = ease(this.bass, audio.bass || 0, 14, 5);
    this.mid = ease(this.mid, audio.mid || 0, 10, 4);
    this.treb = ease(this.treb, audio.treb || 0, 14, 6);
    this.level = ease(this.level, audio.level || 0, 5, 1.5);
    this.kick = ease(this.kick, audio.beatPulse || 0, 22, 5);
    this.time += dt * (0.8 + this.level);
    this.speed = 1.7 + 3.2 * this.level + 5.0 * this.kick * Math.min(1, 0.3 + this.bass);
    this.z = (this.z + this.speed * dt) % LOOP;

    // light waves: one per beat, or a slow procession when the room is quiet
    this.idle += dt;
    let s = 0;
    if (audio.beat && this.idle > 0.2) s = 0.65 + 0.5 * Math.min(1, this.bass * 1.4);
    else if (this.idle > 3.2) s = 0.42;
    if (s) {
      this.waves[this.next] = { d: -1, s, v: s < 0.5 ? 9 : 24 };
      this.next = (this.next + 1) % WAVES;
      this.idle = 0;
    }
    this.waves.forEach((w, i) => {
      if (w.s > 0) w.d += w.v * dt;
      if (w.d > 60) w.s = 0;
      this.buf[i * 2] = w.d;
      this.buf[i * 2 + 1] = w.s * Math.min(1, (w.d + 1) / 2) * Math.max(0, 1 - w.d / 60);
    });
  }

  _camera(dt) {
    const { z, time: t } = this;
    const px = pathX(z) + 0.55 * Math.sin(t * 0.23);
    const py = pathY(z) + 0.75 + 0.75 * Math.sin(t * 0.17 + 1);
    const a = z + 7;
    let f = [pathX(a) + 0.5 * Math.sin(t * 0.13) - px, pathY(a) + 1.75 + 0.35 * Math.sin(t * 0.19) - py, 7];
    let n = Math.hypot(...f);
    f = f.map(v => v / n);
    // bank into the bends, plus a slow drifting roll
    const curve = pathX(z + 9) - 2 * pathX(z + 4.5) + pathX(z);
    const want = -curve * 0.22 + 0.10 * Math.sin(t * 0.11);
    this.roll += (want - this.roll) * Math.min(1, dt * 1.2);
    let r = [f[2], 0, -f[0]];
    n = Math.hypot(...r);
    r = r.map(v => v / n);
    const up = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const c = Math.cos(this.roll), s = Math.sin(this.roll);
    const R = r.map((v, i) => v * c + up[i] * s);
    const U = up.map((v, i) => v * c - r[i] * s);
    // where the far end of the nave lands on screen, for the light shafts
    const g = [pathX(z + 26) - px, pathY(z + 26) + 1.4 - py, 26];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    return { pos: [px, py, z], rot: [...R, ...U, ...f], vp: [dot(g, R) / dot(g, f), dot(g, U) / dot(g, f)] };
  }

  _palette() {
    const x = (this.time / 38) % PALETTES.length;
    const i = Math.floor(x);
    let m = Math.max(0, (x - i - 0.6) / 0.4);
    m = m * m * (3 - 2 * m);
    const p = PALETTES[i], q = PALETTES[(i + 1) % PALETTES.length];
    return p.map((c, j) => c.map((v, n) => v + (q[j][n] - v) * m));
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    this._advance(audio, dt);
    if (!k.ok || !k.ready(...this.progs)) {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.6);
      g.addColorStop(0, '#1b1526');
      g.addColorStop(1, '#05050a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    k.begin(w, h, BUDGET);
    const Q = TIERS[k.detail] || TIERS[1];
    // the grain fades in and out with a change of level
    this.fine = this.fine < 0 ? Q.fine : this.fine + Math.max(-dt, Math.min(dt, Q.fine - this.fine));
    k.audio(audio, dt);
    const tg = this._targets(k.W, k.H);
    const cam = this._camera(dt);
    const [A1, B1, C1] = this._palette();
    const t = this.time;
    const fov = 0.74 + 0.05 * this.kick;
    const asp = k.W / k.H;
    const u = {
      uCam: cam.pos, uRot: cam.rot, uFov: fov,
      uMorph: [1.13 + 0.12 * Math.sin(t * 0.041), 0.35 * Math.sin(t * 0.023), 0.4 * Math.sin(t * 0.031 + 1), 0.24 + 0.05 * this.bass],
      uTime: t % (Math.PI * 200), uBass: this.bass, uMid: this.mid, uTreb: this.treb, uLevel: this.level, uPulse: this.kick,
      uWaves: this.buf, uColA: A1, uColB: B1, uColC: C1, uPre: tg.pre,
      uCone: Q.cone, uSteps: Q.steps, uFine: this.fine,
      uWide: k.H / Math.min(k.H, h, Math.sqrt(BUDGET * h / w)),
    };
    const [pre, scene, rays, final] = this.progs;
    k.pass(pre, u, tg.pre);
    k.pass(scene, u, tg.scene);
    const vp = [0.5 + 0.5 * cam.vp[0] / fov / asp, 0.5 + 0.5 * cam.vp[1] / fov];
    k.pass(rays, { uTex: tg.scene, uVP: vp, uTaps: Q.taps, uStep: 0.075, uFirst: 1 }, tg.r1);
    k.pass(rays, { uTex: tg.r1, uVP: vp, uTaps: Q.taps, uStep: 0.011, uFirst: 0 }, tg.r2);
    k.pass(final, { uTex: tg.scene, uRays: tg.r2, uColA: A1, uColB: B1, uPulse: this.kick, uExp: 0.60 / (1 + 0.9 * this.level) }, null);
    k.blit(ctx, w, h);
  }
}
