/**
 * Drop Forge: a house-sized steam hammer beats white-hot steel into shape in a
 * dark, wet hall, one blow to every kick.
 *
 * What each sound does (see lib/hearing.js):
 *   kick    the hammer falls, lands within 50 ms and is up again 130 ms later.
 *           The steel gives way under the die for good, throws out a ring of
 *           sparks and sheds its scale; rings race through the water on the floor.
 *           The longer the hammer has hung there, the harder it lands
 *   bass    the furnace doors behind slide open with its weight and flood the
 *           hall with heat; its pitch moves the hottest zone along the steel
 *   snare   two rams clap onto the ends of the work: flat white fans of sparks
 *           and a jet of steam from each
 *   hats    single sparks skitter over the floor
 *   melody  a surge of molten metal runs down the channels in the floor, the
 *           further the higher the note
 *   drop    the piece is thrown out and a fresh white block takes the full blow
 * Blows add up: rough block -> long bar -> bent round -> great ring, about 25 s
 * with a new camera at each step; then the ring rolls off and the next block
 * slides in. In silence the hammer hangs and the steel cools to cherry red.
 *
 * The work is one tube of N sections, each with its own two half sizes, on a
 * line of curvature `bend` through the anvil: 0 is a bar, a full turn is a ring,
 * and feeding it along turns the ring. A blow changes the sections under the
 * die. The hammer is never lower than the highest of those sections, nor a ram
 * further in than the widest, so nothing passes through anything.
 *
 * Per frame: a mirrored half-size view for the wet floor -> the view with MSAA,
 * distance in alpha -> light shafts and glowing smoke at quarter size, shadowed
 * by the hammer's boxes -> heat shimmer and tone mapping.
 */
import { GLKit } from '../lib/glhost.js?v=17';
import { PHONE } from '../lib/stage.js?v=17';

const BUDGET = 1.7e6;
const N = 48;                 // sections of the work
const ANVIL = 2.2;            // height of the anvil's face
const DIE = 0.95, DIE_Z = 1.1; // half the die
const MAX_SPARK = 700, MAX_PUFF = 90, MAX_SPR = MAX_SPARK + MAX_PUFF + 60;
const LIGHTS = 7, BOXES = 5;
const FURN = [-8.2, 3.0, -13.0];
const CYCLE = 21;             // seconds of hammering from block to ring
const G = 15;                 // sparks are light: they fall a little slowly

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const COMMON = `
uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan; uniform float uMir, uTime; uniform sampler2D uNoise, uCell;
const vec3 SKY = vec3(0.4353, 0.8223, -0.3676);   // towards the skylights
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec4 project(vec3 p) {
  if (uMir > 0.5) p.y = -p.y;
  p -= uCam;
  float w = dot(p, uFwd);
  return vec4(dot(p, uRight) / uTan.x, dot(p, uUp) / uTan.y, w * 1.003 - 0.3, w);
}
// light of a body: 0 is 550 C, barely seen, 1 is 1300 C, pale yellow
vec3 hot(float x) { x = clamp(x, 0.0, 1.15); return vec3(3.7 * pow(x, 2.5), 1.95 * pow(x, 4.4), 0.50 * pow(x, 8.0)); }
// daylight through the roof, seen from p: three long lights, each with its bars
float panes(vec3 p, float fine) {
  vec2 q = p.xz + SKY.xz / SKY.y * (16.0 - p.y);
  float soft = 0.10 + (16.0 - p.y) * 0.014, bx = abs(mod(q.x - 5.6, 4.8) - 2.4), bz = abs(q.y + 4.0);
  float m = (1.0 - smoothstep(0.90 - soft, 0.90 + soft, bx)) * (1.0 - smoothstep(9.0 - soft, 9.0 + soft, bz)) * step(abs(q.x - 8.0), 7.2);
  float bar = smoothstep(0.02, 0.02 + soft, abs(fract(q.y / 1.55) - 0.5) * 1.55) * smoothstep(0.0, soft, abs(bx - 0.02));
  return m * mix(1.0, 0.35 + 0.65 * bar, fine);
}
`;

// lamps (the work itself, the strike, the furnace, whatever is rolling away)
// and the boxes that stand in their way
const LIT = `
uniform vec4 uLt[${LIGHTS}]; uniform vec3 uLc[${LIGHTS}], uBc[${BOXES}], uBh[${BOXES}];
float clear_(vec3 p, vec3 d) {
  float len = length(d), s = 1.0;
  vec3 inv = 1.0 / (d + vec3(1.3e-4, 1.7e-4, 1.1e-4));
  for (int i = 0; i < ${BOXES}; i++) {
    vec3 a = (uBc[i] - uBh[i] - p) * inv, b = (uBc[i] + uBh[i] - p) * inv, n = min(a, b), f = max(a, b);
    float c = (min(min(f.x, min(f.y, f.z)), 1.0) - max(max(n.x, max(n.y, n.z)), 0.0)) * len;
    s *= 1.0 - smoothstep(0.02, 0.9, c);
  }
  return s;
}
vec3 light(vec3 p, vec3 N, vec3 Ng, vec3 V, vec3 alb, vec3 f0, float gloss, float ao) {
  vec3 o = p + Ng * 0.12, c = vec3(0.0);
  float sA = clear_(o, uLt[1].xyz - o), sB = clear_(o, uLt[5].xyz - o), sS = clear_(o, SKY * 22.0);
  float e = mix(6.0, 140.0, gloss * gloss);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 d = uLt[i].xyz - p; float r2 = dot(d, d), r = sqrt(r2); d /= r;
    float nl = sat(dot(N, d) * 0.9 + 0.1), s = i < 5 ? mix(sA, 1.0, 0.12) : i == 5 ? sB : 1.0;
    vec3 h = normalize(d - V);
    c += uLc[i] * s / (r2 + uLt[i].w) * (alb * nl + f0 * nl * pow(sat(dot(N, h)), e) * (e + 8.0) * 0.045);
  }
  vec3 h = normalize(SKY - V);
  float pn = panes(p, 1.0) * sS;
  c += vec3(0.34, 0.60, 1.05) * pn * (alb * 1.5 * sat(dot(N, SKY)) + f0 * sat(dot(N, SKY) * 3.0) * pow(sat(dot(N, h)), e) * (e + 8.0) * 0.05);
  // what the sooty glass lets down everywhere, and its sheen on edges seen against it
  float fr = pow(1.0 - sat(-dot(V, N)), 4.0);
  c += ao * (alb * mix(vec3(0.016, 0.012, 0.011), vec3(0.040, 0.066, 0.105), N.y * 0.5 + 0.5) + (f0 + fr * 0.35) * gloss * vec3(0.05, 0.085, 0.14) * smoothstep(-0.2, 0.8, reflect(V, N).y));
  return c;
}
`;

const HASH = `
uint h2(uvec2 p) { p = p * uvec2(1597334677u, 3812015801u); uint h = (p.x ^ p.y) * 1597334677u; h ^= h >> 15; return h * 2246822519u; }
float rnd(ivec2 q, int s) { return float(h2(uvec2(q) + uvec2(s * 131, s * 57)) >> 8) * 5.9604645e-8; }
float g(vec2 p, int per, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1), q = (i + c + per) % per;
    float a = rnd(q, s) * 6.2831853;
    r[k] = dot(vec2(cos(a), sin(a)), f - vec2(c));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float fbm(vec2 p, int per, int s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * g(p * float(per), per, s + i); per *= 2; a *= 0.52; }
  return v;
}`;

const NOISE_FRAG = `${HEAD}
in vec2 vUv; out vec4 o;
${HASH}
void main() {
  float r = 1.0 - 2.2 * abs(fbm(vUv, 6, 21));
  o = vec4(0.5 + 0.95 * fbm(vUv, 4, 1), 0.5 + 0.95 * fbm(vUv, 14, 9), clamp(r, 0.0, 1.0), 0.5 + 0.95 * fbm(vUv, 8, 33));
}`;

// broken plates at two sizes: distance to the crack, and a number for each plate
const CELL_FRAG = `${HEAD}
in vec2 vUv; out vec4 o;
${HASH}
vec2 cells(vec2 p, int per, int s) {
  ivec2 c = ivec2(floor(p)); vec2 f = p - vec2(c), best = vec2(0.0); float a = 9.0, id = 0.0, e = 9.0;
  for (int k = 0; k < 9; k++) {
    ivec2 d = ivec2(k % 3 - 1, k / 3 - 1), q = (c + d + per) % per;
    vec2 v = vec2(d) + vec2(rnd(q, s), rnd(q, s + 7)) * 0.9 + 0.05 - f; float l = dot(v, v);
    if (l < a) { a = l; best = v; id = rnd(q, s + 13); }
  }
  for (int k = 0; k < 9; k++) {
    ivec2 d = ivec2(k % 3 - 1, k / 3 - 1), q = (c + d + per) % per;
    vec2 v = vec2(d) + vec2(rnd(q, s), rnd(q, s + 7)) * 0.9 + 0.05 - f, w = v - best;
    if (dot(w, w) > 1e-4) e = min(e, dot(0.5 * (v + best), normalize(w)));
  }
  return vec2(e, id);
}
void main() {
  vec2 w = vec2(fbm(vUv, 9, 3), fbm(vUv, 9, 15));
  o = vec4(cells(vUv * 9.0 + w * 1.5, 9, 41), cells(vUv * 26.0 + w * 3.4, 26, 77));
}`;

// ---- the steel

const WORK_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec2 aU;     // along 0..1, 1 on the body and less on the end faces
layout(location = 1) in vec4 aR;     // round the section: corner it belongs to, direction
uniform vec4 uSec[${N}];             // half width, half height, heat, bare
uniform float uLen, uFeed, uBend, uRoll, uCy, uRound, uRing, uRough; uniform mat3 uM; uniform vec3 uFrom, uTo; out vec3 vP, vN, vT;
out vec3 vB;                         // in the steel's own frame: along, across, up
out vec4 vH;                         // heat, bare, corner, end
vec4 sec(float u) { float f = clamp(u, 0.0, 1.0) * ${(N - 1).toFixed(1)}; int i = min(int(f), ${N - 2}); return mix(uSec[i], uSec[i + 1], f - float(i)); }
vec3 at(float u, out vec3 W, out vec3 T, out vec3 body) {
  vec4 s = sec(u);
  float c = uRound * min(s.x, s.y), e = aU.y;
  vec2 q = vec2(aR.x * (s.x - c) + c * aR.z, aR.y * (s.y - c) + c * aR.w);
  q.y *= 1.0 - 0.13 * uRing * smoothstep(0.60, 0.50, abs(aR.x)) * step(0.5, abs(aR.w));   // a turned groove
  body = vec3((u - 0.5) * uLen, q * e);
  // dents and lumps, only ever inwards
  float n = textureLod(uNoise, vec2(body.x * 0.11, body.y * 0.13 + body.z * 0.17), 2.0).x;
  float held = (u - 0.5) * uLen + uFeed;     // flat where the dies hold it, so it truly sits on the anvil
  q -= normalize(aR.zw) * n * uRough * 0.20 * (1.0 - 0.95 * exp(-held * held * held * held * 0.25));
  q *= e;
  float cr = cos(uRoll), sr = sin(uRoll); q = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr);
  float x = (u - 0.5) * uLen + uFeed + sign(u - 0.5) * (1.0 - e * e) * 0.10 * step(e, 0.999), a = uBend * x;
  T = vec3(cos(a), 0.0, sin(a)); W = vec3(-sin(a), 0.0, cos(a));
  vec3 p = abs(uBend) < 1e-3 ? vec3(x, 0.0, 0.5 * uBend * x * x) : vec3(sin(a), 0.0, 1.0 - cos(a)) / uBend;
  return p + W * q.x + vec3(0.0, uCy + q.y, 0.0);
}
void main() {
  vec3 W, T, b, W2, T2, b2;
  vec3 p = at(aU.x, W, T, b), pa = at(aU.x + 0.006, W2, T2, b2), pb = at(aU.x - 0.006, W2, T2, b2);
  float cr = cos(uRoll), sr = sin(uRoll); vec2 d = vec2(aR.z * cr - aR.w * sr, aR.z * sr + aR.w * cr);
  vec3 along = normalize(pa - pb), n = W * d.x + vec3(0.0, d.y, 0.0);
  n = normalize(n - along * dot(n, along));
  float end = 1.0 - aU.y;
  n = normalize(mix(n, T * sign(aU.x - 0.5), smoothstep(0.0, 0.12, end)));
  vP = uM * (p - uFrom) + uTo;
  vN = uM * n; vT = uM * along;
  vB = b;
  vec4 s = sec(aU.x);
  vec2 k = abs(aR.xy) * 0.75 + abs(aR.zw) * 0.25;
  vH = vec4(s.z, s.w, k.x * k.y * smoothstep(0.55, 1.0, min(abs(aR.x), abs(aR.y))), max(end, smoothstep(0.35, 0.0, (0.5 - abs(aU.x - 0.5)) * uLen)) * (1.0 - uRing));
  gl_Position = project(vP);
}`;

const WORK_FRAG = `${HEAD}${COMMON}${LIT}
in vec3 vP, vN, vT, vB; in vec4 vH; uniform float uTemp, uHotAt, uHotK, uLen, uRing; out vec4 o;
void main() {
  vec3 V = vP - uCam; float d = length(V); V /= d;
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), B = cross(N, T);
  // the two faces' textures, met at the corners
  vec3 gN = normalize(cross(dFdx(vB), dFdy(vB)));
  vec3 w = pow(abs(gN), vec3(4.0)); w /= w.x + w.y + w.z + 1e-4;
  vec2 uv = w.x > 0.5 ? vB.yz + 3.7 : w.z > w.y ? vB.xy : vB.xz + 7.3;
  vec2 gx = dFdx(vB.xy) + dFdx(vB.yz) * 0.3, gy = dFdy(vB.xy) + dFdy(vB.yz) * 0.3;
  float fw = length(gx) + length(gy);
  #define TX(t, s, ov) textureGrad(t, uv * s + ov, gx * s, gy * s)
  vec4 n = TX(uNoise, 0.13, 0.0), m = TX(uNoise, 0.52, 0.37), c1 = TX(uCell, 0.20, 0.1), c2 = TX(uCell, 0.31, 0.6), fi = TX(uNoise, 1.9, 0.7);
  float bare = vH.y, corner = vH.z, T0 = uTemp + vH.x;
  T0 += uHotK * 0.10 * exp(-pow((vB.x / uLen - uHotAt) * 3.2, 2.0));
  T0 -= 0.16 * corner * corner + 0.15 * vH.w * (0.5 + n.y) + 0.46 * (0.56 - n.x) + 0.10 * (0.5 - m.w);   // edges and ends lose heat first
  // scale: plates of dark oxide that lift, crack and fall away
  float keep = n.w * 0.62 + 0.34 * m.w + 0.22 * (fi.x - 0.5) + 0.20 * (c1.y - 0.5) + 0.14 * corner;
  float thr = mix(0.39, 0.88, sat(bare)) + 0.07 * smoothstep(0.70, 0.95, uTemp);
  float big = smoothstep(thr - 0.02, thr + 0.11, keep + 0.10 * (fi.w - 0.5));
  float small = smoothstep(-0.10, 0.22, c2.w * 0.20 + m.y * 0.62 + fi.y * 0.34 - thr - 0.06) * (1.0 - big);   // thin bloom of oxide
  float crack = (1.0 - smoothstep(0.004 + fw * 0.10, 0.018 + fw * 0.2, c1.x + (m.x - 0.5) * 0.05)) * smoothstep(0.42, 0.60, m.y * 0.6 + n.y * 0.5);
  float hair = (1.0 - smoothstep(0.01, 0.05 + fw, c2.x + (fi.x - 0.5) * 0.08)) * smoothstep(0.40, 0.65, m.w);
  float scale = sat(big * (1.0 - crack) * (1.0 - 0.35 * hair) + small * 0.45);
  float lip = big * smoothstep(0.20, 0.05, c1.x) * (1.0 - crack);
  float metal = T0 - 0.13 * (1.0 - m.z) * (0.3 + 0.7 * n.y) - 0.10 * (fi.y - 0.4);
  float crust = T0 * 0.66 - 0.16 * m.x - 0.05 * lip - 0.16 * fi.x - 0.10 * (c1.y - 0.5) + 0.06;
  float tt = mix(metal + 0.07 * crack * big, crust, scale);
  // relief
  vec2 e = vec2(0.008, 0.0), u2 = uv * 0.9;
  float h0 = texture(uNoise, u2).x; vec2 g = (vec2(texture(uNoise, u2 + e.xy).x, texture(uNoise, u2 + e.yx).x) - h0) * 9.0;
  vec2 ce = vec2(0.006, 0.0); g += (vec2(texture(uCell, uv * 0.20 + 0.1 + ce.xy).x, texture(uCell, uv * 0.20 + 0.1 + ce.yx).x) - c1.x) * 7.0 * big;
  vec3 Nb = normalize(N - (T * g.x + B * g.y) * 0.7);
  if (dot(Nb, V) > 0.0) Nb = normalize(Nb - V * dot(Nb, V) * 1.02);
  // seen edge-on a hot face is a little darker, and its dents hold light
  float face = sat(-dot(V, Nb));
  float grit = texture(uNoise, uv * 1.7).w, pit = texture(uNoise, uv * 3.1 + 0.2).y;
  tt += (0.10 * (grit - 0.5) + 0.07 * (pit - 0.5)) * mix(0.8, 1.8, scale);
  vec3 c = hot(tt) * 0.29 * (0.50 + 0.50 * face) * (0.60 + 0.8 * h0) * mix(1.0, 0.55 + 0.9 * sat(0.5 + 0.9 * dot(Nb - N, vec3(0.3, 0.9, 0.2))), 0.5 + 0.5 * scale);
  vec3 alb = mix(vec3(0.16, 0.13, 0.11), vec3(0.055, 0.050, 0.052), scale);
  vec3 sky = vec3(0.34, 0.60, 1.05) * panes(vP, 1.0);
  vec3 hh = normalize(SKY - V);
  c += sky * (alb * sat(dot(Nb, SKY)) * 1.2 + 0.25 * scale * pow(sat(dot(Nb, hh)), 30.0) * smoothstep(0.0, 0.3, dot(N, SKY)));
  c += alb * vec3(0.06, 0.09, 0.14) * (0.5 + 0.5 * Nb.y) + uLc[5] / (40.0 + dot(uLt[5].xyz - vP, uLt[5].xyz - vP)) * alb * sat(dot(Nb, normalize(uLt[5].xyz - vP)));
  o = vec4(c, d);
}`;

// ---- machinery and hall

const MACH_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aM;     // material, what it moves with
uniform vec3 uG[8]; out vec3 vP, vN, vO; flat out float vM;
void main() {
  vO = aP; vN = aN; vM = aM.x;
  vP = aP + uG[int(aM.y + 0.5)];
  gl_Position = project(vP);
}`;

// materials: 0 cast iron, 1 worked steel, 2 brick, 3 rusty iron, 4 inside the furnace, 5 window, 6 roof
const MACH_FRAG = `${HEAD}${COMMON}${LIT}
in vec3 vP, vN, vO; flat in float vM; uniform float uDoor, uTemp; uniform vec4 uSeat; out vec4 o;   // uSeat: the ring on the turntable: radius, half width, height of the seat, there or not
void main() {
  vec3 V = vP - uCam; float d = length(V); V /= d;
  vec3 Ng = normalize(vN);
  vec3 a = abs(Ng);
  vec2 uv = a.y > max(a.x, a.z) ? vO.xz : a.x > a.z ? vO.zy : vO.xy;
  vec3 T = a.y > max(a.x, a.z) ? vec3(1, 0, 0) : a.x > a.z ? vec3(0, 0, 1) : vec3(1, 0, 0), B = a.y > max(a.x, a.z) ? vec3(0, 0, 1) : vec3(0, 1, 0);
  if (vM > 3.5 && vM < 4.5) {        // the fire: lining, coals and rolling flame
    float f = texture(uNoise, vec2(vO.x * 0.13, vO.y * 0.09 - uTime * 0.16)).x, q = texture(uNoise, vec2(vO.x * 0.31 + 0.3, vO.y * 0.2 - uTime * 0.31)).z;
    float y = sat((vO.y - 0.6) / 4.6);
    o = vec4(hot(0.42 + 0.50 * f * f * 1.6 + 0.24 * q * (1.0 - y) + 0.12 * (1.0 - y)) * 0.5 * (0.35 + 0.65 * uDoor), d); return;
  }
  if (vM > 4.5 && vM < 5.5) {        // tall sooty windows in the end wall
    vec2 c = abs(fract(uv / vec2(0.78, 0.98)) - 0.5); float bar = smoothstep(0.45, 0.43, max(c.x, c.y));
    float id = fract(sin(dot(floor(uv / vec2(0.78, 0.98)), vec2(12.99, 78.23))) * 43758.5), gr = texture(uNoise, uv * 0.11).x * 0.9 + texture(uNoise, uv * vec2(0.5, 0.13)).w * 0.5;
    o = vec4(vec3(0.15, 0.30, 0.52) * bar * (0.14 + 1.0 * sat(gr * 1.5 - 0.55)) * (id < 0.10 ? 0.1 : 0.65 + 0.5 * id) * 1.05, d); return;
  }
  vec4 n = texture(uNoise, uv * 0.09), m = texture(uNoise, uv * 0.37 + 0.3), f = texture(uNoise, uv * 1.35), dr = texture(uNoise, vec2(uv.x * 0.55, uv.y * 0.045));
  vec2 e = vec2(0.006, 0.0), u1 = uv * 0.37 + 0.3, u2 = uv * 1.35;
  vec2 g = (vec2(texture(uNoise, u1 + e.xy).x, texture(uNoise, u1 + e.yx).x) - m.x) * 6.0 + (vec2(texture(uNoise, u2 + e.xy).y, texture(uNoise, u2 + e.yx).y) - f.y) * 1.3;
  float edge = a.x > 0.2 ? 1.0 - max(a.x, max(a.y, a.z)) : 1.0 - max(a.y, a.z); edge = smoothstep(0.04, 0.26, edge) * step(vM, 1.5);
  vec3 alb, f0; float gloss, k = 0.5, ao = 1.0;
  float oil = smoothstep(0.50, 0.68, dr.x * 0.65 + n.w * 0.45) * (1.0 - a.y);
  if (vM < 0.5) {
    alb = mix(vec3(0.050, 0.062, 0.058), vec3(0.105, 0.110, 0.098), n.x * 0.8 + 0.4 * (m.x - 0.5));
    alb = mix(alb, vec3(0.17, 0.082, 0.040), 0.75 * smoothstep(0.50, 0.70, n.w * 0.6 + m.y * 0.5));       // rust through the paint
    alb = mix(alb, vec3(0.018, 0.015, 0.013), 0.85 * oil);
    alb *= 1.0 - 0.45 * smoothstep(0.55, 0.75, f.y);
    gloss = mix(0.38, 0.80, oil); f0 = vec3(0.06) + 0.05 * oil;
    float wear = edge * smoothstep(0.34, 0.60, m.x + 0.3 * (f.x - 0.5));
    alb = mix(alb, vec3(0.30, 0.28, 0.26), wear); f0 = mix(f0, vec3(0.40, 0.38, 0.35), wear);
  } else if (vM < 1.5) {
    float br = texture(uNoise, vec2(uv.x * 2.6, uv.y * 0.05)).x;
    alb = vec3(0.11, 0.105, 0.10) * (0.55 + 0.9 * br); f0 = vec3(0.34, 0.32, 0.30) * (0.4 + 0.9 * br); gloss = 0.66; k = 0.20;
    float st = smoothstep(0.45, 0.72, n.x * 0.7 + m.w * 0.45); alb *= 1.0 - 0.6 * st; f0 *= 1.0 - 0.65 * st;
    alb = mix(alb, vec3(0.14, 0.07, 0.035), 0.5 * smoothstep(0.55, 0.75, m.y)); f0 += edge * 0.25;
    float gr = smoothstep(0.50, 0.66, n.w * 0.62 + m.x * 0.42); alb = mix(alb, vec3(0.020, 0.014, 0.010), 0.75 * gr); f0 = mix(f0, vec3(0.09), gr); gloss = mix(gloss, 0.86, gr);   // black grease
  } else if (vM < 2.5) {
    vec2 q = uv / vec2(0.62, 0.235); q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 j = abs(fract(q) - 0.5) * vec2(0.62, 0.235), l = vec2(0.31, 0.1175) - j; float fw = d * 0.0016;
    float mort = 1.0 - smoothstep(0.008, 0.020 + fw, min(l.x, l.y) + (m.x - 0.5) * 0.012), id = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 43758.5);
    alb = mix(vec3(0.090, 0.050, 0.038), vec3(0.20, 0.118, 0.086), id * 0.8 + 0.3 * m.x) * (0.5 + 0.9 * m.y);
    alb = mix(alb, vec3(0.10, 0.092, 0.082), mort * 0.8);
    alb *= mix(1.0, 0.30, smoothstep(0.42, 0.72, n.x * 0.95 + dr.w * 0.12)) * mix(1.0, 0.55, smoothstep(6.0, 14.0, vO.y));   // soot
    g += (fract(vec2(id * 7.0, id * 13.0)) - 0.5) * 0.35 * (1.0 - mort); g *= 1.0 + mort;
    f0 = vec3(0.045); gloss = 0.35 + 0.3 * smoothstep(0.5, 0.7, dr.x);
  } else {
    alb = mix(vec3(0.055, 0.045, 0.040), vec3(0.16, 0.075, 0.038), sat(n.x * 0.8 + 0.6 * (m.w - 0.4))) * (0.6 + 0.7 * f.y); f0 = vec3(0.07); gloss = 0.42;
  }
  float far = sat(1.4 - d * 0.045);
  ao *= 0.45 + 0.55 * smoothstep(0.0, 1.6, vP.y);
  vec3 Nn = normalize(Ng - (T * g.x + B * g.y) * k * far);
  vec3 c = light(vP, Nn, Ng, V, alb, f0, gloss, ao);
  // where the ring sits it shuts the light out, and its hot edge shines into the crack
  float seat = uSeat.w * smoothstep(0.10, 0.02, abs(vP.y - uSeat.z)) * step(0.5, Ng.y);
  if (seat > 0.0) {
    float q = max(abs(length(vP.xz - vec2(0.0, uSeat.x)) - uSeat.x) - uSeat.y, 0.0);
    c *= 1.0 - seat * 0.88 * exp(-q * 3.2);
    c += hot(uTemp) * seat * 0.05 * exp(-q * 16.0) * (0.5 + m.x);
  }
  o = vec4(c, d);
}`;

// ---- floor: iron plates under a film of water, with channels for the metal

const FLOOR_VERT = `${HEAD}${COMMON}
out vec3 vP;
void main() {
  vP = vec3((gl_VertexID & 1) == 0 ? -18.0 : 18.0, 0.0, (gl_VertexID >> 1) == 0 ? 16.0 : -14.0);
  gl_Position = project(vP);
}`;

const FLOOR_FRAG = `${HEAD}${COMMON}${LIT}
in vec3 vP; uniform sampler2D uMirror; uniform vec2 uRes;
uniform vec4 uNote[4];               // age, reach, strength, side
uniform vec2 uRip[3];                // age, strength
out vec4 o;
void main() {
  vec3 p = vP, V = p - uCam; float d = length(V); V /= d;
  vec2 uv = p.xz;
  vec4 n = texture(uNoise, uv * 0.055), m = texture(uNoise, uv * 0.31), f = texture(uNoise, uv * 1.3);
  float fw = d * 0.0016 / max(-V.y, 0.12), near = sat(0.05 / fw);
  // plates, each set a little off level
  vec2 q = uv / vec2(2.3, 1.5); q.x += 0.37 * floor(q.y); vec2 id = floor(q), j = (0.5 - abs(fract(q) - 0.5)) * vec2(2.3, 1.5);
  float s1 = min(j.x, j.y), seam = 1.0 - smoothstep(0.012, 0.030 + fw, s1), rim = smoothstep(0.10, 0.02, s1), h = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
  vec2 bolt = j - 0.13; float bo = smoothstep(0.050 + fw, 0.030, length(bolt)) * near;
  // raised tread, worn flat along the ways people walk
  vec2 t = uv * 7.0; t = vec2(t.x + t.y, t.x - t.y) * 0.7071; float ch = mod(floor(t.x) + floor(t.y), 2.0); t = fract(t) - 0.5; if (ch > 0.5) t = t.yx;
  float tread = smoothstep(0.17, 0.05, abs(t.x)) * smoothstep(0.46, 0.36, abs(t.y)) * smoothstep(0.62, 0.40, n.x) * sat(0.022 / fw);
  float pool = smoothstep(0.40, 0.56, n.w * 0.72 + 0.32 * m.x + 0.05 * (h - 0.5) + 0.10 * seam);
  vec2 e = vec2(0.008, 0.0), ua = uv * 0.31;
  vec2 g = (vec2(texture(uNoise, ua + e.xy).x, texture(uNoise, ua + e.yx).x) - m.x) * 2.6 + (vec2(h, fract(h * 17.0)) - 0.5) * 0.05;
  g += vec2(t.x, t.y * 0.2) * tread * 0.9 + (f.xy - 0.5) * 0.16;
  // water: a slow shiver, and rings from every blow
  vec2 w = (texture(uNoise, uv * 0.23 + uTime * vec2(0.012, 0.017)).xy - 0.5) * 0.030;
  float r = length(uv), jump = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = uRip[i].x, k = r - 1.6 - 10.0 * a, amp = uRip[i].y * exp(-k * k * 0.55 - a * 2.0);
    w += uv / (r + 0.1) * cos(k * 5.0) * amp * 0.20; jump += amp;
  }
  vec2 sl = mix(g * 0.75, w, pool) + w * 0.4;
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));
  // the channels: lined with firebrick, always a little metal in the bottom
  float cx = 7.75 - 3.25 * smoothstep(-1.2, 7.0, p.z), c0 = abs(abs(p.x) - cx), run = p.z + 13.0, sd = p.x < 0.0 ? -1.0 : 1.0;
  float ditch = 1.0 - smoothstep(0.33, 0.35, c0), flow = 0.0, glow = 0.0, front = 0.0;
  for (int i = 0; i < 4; i++) {
    float on = uNote[i].w * sd > -0.5 ? 1.0 : 0.0, a = uNote[i].x, head = min(44.0 * a, uNote[i].y * (1.0 - exp(-3.0 * a))) ;
    float fade = uNote[i].z * exp(-a * 0.75) * on, tip = head - run - 7.0 * c0 * c0 + (m.x - 0.5) * 0.5, body = smoothstep(0.0, 0.10, tip);   // a round-nosed tongue
    front = max(front, body * fade * exp(-max(tip, 0.0) * 1.1));
    flow = max(flow, body * fade * (0.55 + 0.45 * exp(-max(head - run, 0.0) * 0.22)));
    glow += body * fade;
  }
  // drawn-out streaks in the stream, faster in the middle, and rafts of skin carried along at its edges
  float lx = (abs(p.x) - cx) * sd, core = exp(-c0 * c0 * 42.0), mv = uTime * 0.9;
  vec4 mt = texture(uNoise, vec2(lx * 0.9 + 0.2 * sd, (run - mv * 1.6) * 0.085)), mu = texture(uNoise, vec2(lx * 2.1, (run - mv * 1.6) * 0.24) + 0.4), cr = texture(uNoise, vec2(lx * 0.75 + 0.5 * sd, (run - mv * 0.5) * 0.30));
  vec3 alb = mix(vec3(0.050, 0.047, 0.046), vec3(0.120, 0.082, 0.058), sat(n.x * 0.9 + 0.7 * (m.w - 0.45))) * (0.55 + 0.7 * f.x);
  alb = mix(alb, vec3(0.17, 0.16, 0.15), tread * 0.35 + rim * 0.14 * (1.0 - seam) + bo * 0.3);
  alb *= 1.0 - 0.85 * seam; alb *= mix(1.0, 0.45, pool);

  float gl = mix(0.52, 0.90, pool);
  vec3 f0 = mix(vec3(0.07, 0.065, 0.06) * (0.5 + f.x), vec3(0.025), pool);
  vec3 c = light(p, N, vec3(0, 1, 0), V, alb, f0, gl * 0.85, 0.7);
  float fr = pow(1.0 - sat(-dot(V, normalize(mix(vec3(0, 1, 0), N, 0.5)))), 5.0);
  vec2 su = gl_FragCoord.xy / uRes, off = vec2(sl.x, abs(sl.y) * 0.8 + sl.y * 0.4) * vec2(0.55, 0.75) / (0.5 + d * 0.08);
  vec3 rf = texture(uMirror, clamp(su + off, 0.002, 0.998)).rgb;
  // rough iron spreads a reflection out upright
  float sp = mix(0.030, 0.0, pool);
  if (pool < 0.99) rf = (rf + texture(uMirror, clamp(su + off + vec2(0.3, 1.0) * sp, 0.002, 0.998)).rgb + texture(uMirror, clamp(su + off - vec2(0.3, 1.0) * sp, 0.002, 0.998)).rgb + texture(uMirror, clamp(su + off + vec2(-0.5, 2.0) * sp, 0.002, 0.998)).rgb) * 0.25;
  c += min(rf, 4.0) * mix(0.16 + 0.40 * fr, 0.30 + 0.70 * fr, pool) * (1.0 - 0.7 * seam) * (1.0 - ditch);
  // light of the channels on what lies beside them
  float cd = max(c0 - 0.45, 0.0);
  c += (alb * (1.0 + 2.0 * sat(-sl.x * sign(p.x) * sign(abs(p.x) - cx) * 2.0)) + 0.01 + 0.10 * pool * fr) * vec3(2.3, 0.62, 0.10) * (0.10 + 1.1 * min(glow, 1.4)) / (1.0 + cd * cd * 7.0) * (1.0 - ditch);
  float skin = smoothstep(0.46, 0.60, cr.x * 0.8 + 0.25 * mu.y + 0.9 * (c0 - 0.14) - 0.35 * flow), lively = 0.5 * (mt.x - 0.5) + 0.25 * (mu.z - 0.5);
  float melt = mix(0.34 + 0.20 * core, 0.60 + 0.24 * core, sat(flow * 1.6)) + lively + 0.28 * front;
  c = mix(c, hot(mix(melt, 0.20 + 0.10 * f.x + 0.16 * flow, skin * (1.0 - front))) * 0.72 * (0.7 + 0.6 * mu.x) + 0.018 * skin * f.x, ditch);
  o = vec4(c, d);
}`;

// ---- sparks, steam, flakes: one quad from a to b

const SPRITE_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec4 aA;     // one end, half width
layout(location = 1) in vec4 aB;     // the other, kind (0 spark, 1 steam)
layout(location = 2) in vec4 aC;     // light, cover
uniform float uPx; out vec2 vQ; out vec4 vC; flat out vec2 vK;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 a = project(aA.xyz), b = project(aB.xyz);
  if (a.w < 0.4 || b.w < 0.4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 asp = vec2(uTan.x / uTan.y, 1.0), sa = a.xy / a.w * asp, sb = b.xy / b.w * asp, t = sb - sa;
  float l = length(t), ra = aA.w / (a.w * uTan.y); if (abs(aB.w) < 0.5) ra = min(ra, 0.0042 + 0.25 * max(ra - 0.0042, 0.0)); float r = max(ra, uPx);
  t = l > 1e-5 ? t / l : vec2(0.0, 1.0);
  vec2 c = (q.y < 0.0 ? sa - t * r : sb + t * r) + vec2(-t.y, t.x) * q.x * r;
  vQ = q;
  vC = aC * mix(1.0, ra / r, 0.85) * (aB.w > 0.5 ? smoothstep(1.5, 4.5, a.w) : smoothstep(0.4, 1.6, a.w));
  vK = vec2(aB.w > 0.5 ? 1.0 : 0.0, aB.w);
  gl_Position = vec4(c / asp * a.w, a.z, a.w);
}`;

const SPRITE_FRAG = `${HEAD}${COMMON}
in vec2 vQ; in vec4 vC; flat in vec2 vK; out vec4 o;
void main() {
  float r2 = dot(vQ, vQ), g;
  if (vK.x > 0.5) {
    float age = fract(vK.y), s = floor(vK.y) * 1.37, n = texture(uNoise, vQ * 0.15 + s * vec2(7.3, 3.1)).x + 0.5 * texture(uNoise, vQ * 0.42 + s * 5.0 + uTime * 0.02).w;
    g = smoothstep(0.0, 1.0, (1.0 - sqrt(r2)) * 1.1 + (n - 0.84 - 0.30 * age) * 2.6) * smoothstep(1.0, 0.35, r2);
  } else if (vK.y < -0.5) g = exp(-r2 * 3.5) * smoothstep(1.0, 0.5, r2);   // a glow
  else {                                     // bright at the head, drawn out to nothing
    float u = vQ.y * 0.5 + 0.5, w = mix(0.25, 1.0, u), x = vQ.x / w;
    g = exp(-x * x * 3.5) * smoothstep(1.0, 0.7, abs(vQ.x)) * u * u * smoothstep(1.0, 0.86, vQ.y) * 1.3;
  }
  o = vC * g;
}`;

// ---- air and finishing

const AIR_FRAG = `${HEAD}${COMMON}${LIT}
in vec2 vUv; uniform sampler2D uTex; uniform float uN; out vec4 o;
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * uTan;
  vec3 dir = normalize(uFwd + uRight * q.x + uUp * q.y), c = vec3(0.0);
  float end = min(texture(uTex, vUv).a, 27.0), st = end / uN, T = 1.0;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float ph = 0.35 + 1.1 * pow(sat(dot(dir, SKY) * 0.5 + 0.5), 3.0);
  for (float i = 0.0; i < uN; i++) {
    vec3 p = uCam + dir * st * (i + j);
    vec2 w = vec2(uTime * 0.020, -uTime * 0.011);
    float s = texture(uNoise, p.xz * 0.040 + p.y * vec2(0.031, -0.023) + w).x * 0.7 + texture(uNoise, p.xy * 0.085 + p.z * vec2(0.043, 0.051) - w * 2.0).w * 0.5;
    float den = (0.25 + 1.9 * sat(s * 1.9 - 0.62)) * (0.55 + 0.45 * smoothstep(0.0, 6.0, p.y));
    vec3 l = vec3(0.00012, 0.00022, 0.0004) + vec3(0.15, 0.31, 0.60) * panes(p, 0.0) * ph * 0.064;
    for (int k = 1; k < 6; k += 2) { vec3 v = uLt[k].xyz - p; l += uLc[k] * (k == 5 ? 0.0011 * clear_(p, v) : 0.0026) / (dot(v, v) + 1.3); }
    float a = 0.020 * den * st;
    c += T * l * den * st;
    T *= 1.0 - min(a, 0.9);
  }
  o = vec4(c, T);
}`;

const POST_FRAG = `${HEAD}
in vec2 vUv; uniform sampler2D uTex, uAir, uNoise; uniform vec2 uHeat, uTan; uniform float uTime, uTemp; out vec4 o;
void main() {
  // hot air over the work bends what is behind it
  vec2 h = (vUv - uHeat) * uTan / 0.5; float k = exp(-h.x * h.x * 5.0) * smoothstep(-0.12, 0.10, h.y) * exp(-max(h.y, 0.0) * 3.0);
  vec2 wob = (texture(uNoise, vec2(vUv.x * 1.1, vUv.y * 0.7 - uTime * 0.35)).xw - 0.5) * k * 0.007 * uTemp;
  vec2 uv = vUv + wob;
  vec4 t = texture(uTex, uv);
  // the coarse air, without letting it leak across edges
  vec2 px = 1.0 / vec2(textureSize(uAir, 0)); vec4 a = vec4(0.0); float w = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 s = uv + (vec2(i % 3, i / 3) - 1.0) * px * 1.15;
    float z = texture(uTex, s).a, q = 1.0 / (1.0 + 6.0 * abs(z - t.a) / (0.5 + 0.1 * t.a));
    a += texture(uAir, s) * q; w += q;
  }
  a /= w;
  vec3 c = (t.rgb * a.a + a.rgb) * 1.08;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.30);
  c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.08);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

// ---- helpers

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const hot = (x) => { x = clamp(x, 0, 1.15); return [3.7 * x ** 2.5, 1.95 * x ** 4.4, 0.5 * x ** 8]; };
/** Straight lines through [t, value] pairs. */
const curve = (...pts) => (t) => {
  let i = 0;
  while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
  const [a, p] = pts[i], [b, q] = pts[i + 1];
  return p + (q - p) * clamp((t - a) / (b - a));
};

// what the work should be after `p` of the way: half sizes, length, how far bent round
const WIDE = curve([0, 1.12], [0.34, 0.74], [0.56, 0.56], [0.86, 0.45], [1, 0.42]);
const HIGH = curve([0, 1.08], [0.34, 0.74], [0.56, 0.56], [0.86, 0.56], [1, 0.58]);
const LONG = curve([0, 3.1], [0.34, 6.2], [0.56, 9.0], [0.84, 12.2], [1, 12.9]);
const BENT = curve([0.56, 0], [0.84, 1]);
// where each step starts and how it is seen: bearing, height, distance, look at x y z, and for upright screens distance, bearing
const SHOTS = [
  { p: 0.00, az: 0.50, el: 0.10, d: 8.2, at: [0, 3.55, 0], tall: 1.32, ta: 0.62 },
  { p: 0.17, az: -0.62, el: 0.27, d: 8.6, at: [0, 3.3, 0], tall: 1.42, ta: -0.85 },
  { p: 0.34, az: 0.80, el: 0.16, d: 9.0, at: [0.2, 3.1, 0], tall: 1.5, ta: 1.08 },
  { p: 0.52, az: -0.30, el: 0.42, d: 10.0, at: [0, 2.9, 0.5], tall: 1.72, ta: -0.95 },
  { p: 0.68, az: 0.36, el: 0.50, d: 9.6, at: [0, 2.75, 1.7], tall: 1.58 },
  { p: 0.86, az: -0.46, el: 0.32, d: 8.8, at: [0, 2.95, 1.6], tall: 1.58 },
];

/** The work's mesh: rings of points along it, and the end faces. */
function workMesh() {
  const round = [], V = [], I = [], flat = [-1, -0.62, -0.5, 0, 0.5, 0.62];
  for (let s = 0; s < 4; s++) { // a face, then the corner after it
    const a = s * Math.PI / 2, c = Math.round(Math.cos(a)), d = Math.round(Math.sin(a));
    for (const f of flat) round.push([c ? c : -d * f, d ? d : c * f, c, d]);
    const kx = c ? c : -d, ky = d ? d : c;
    for (let i = 0; i < 5; i++) { const b = a + i / 5 * Math.PI / 2; round.push([kx, ky, Math.cos(b), Math.sin(b)]); }
  }
  const m = round.length, along = [], K = 140;
  for (const e of [0, 0.35, 0.7, 0.88, 0.96]) along.push([0, e]);
  for (let i = 0; i <= K; i++) along.push([i / K, 1]);
  for (const e of [0.96, 0.88, 0.7, 0.35, 0]) along.push([1, e]);
  along.forEach(([u, e], i) => {
    for (let j = 0; j < m; j++) {
      V.push(u, e, ...round[j]);
      if (i < along.length - 1) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, b, a + m, b, b + m, a + m); }
    }
  });
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

/** Hammer, rams, furnace and hall in one mesh. */
function hallMesh() {
  const V = [], I = [];
  let mat = 0, grp = 0;
  const vert = (p, n) => { V.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, grp); return V.length / 8 - 1; };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  // a box with rounded edges: each corner has a point on each of its three faces
  const box = (x, y, z, hx, hy, hz, bev = 0.05, rz = 0) => {
    const h = [hx, hy, hz], id = {}, c = Math.cos(rz), s = Math.sin(rz), turn = (v) => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
    bev = Math.min(bev, hx * 0.9, hy * 0.9, hz * 0.9);
    for (let k = 0; k < 8; k++) {
      const g = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
      for (let a = 0; a < 3; a++) {
        const p = turn(g.map((v, i) => v * (h[i] - (i === a ? 0 : bev)))), n = [0, 0, 0]; n[a] = g[a];
        id[k * 3 + a] = vert([p[0] + x, p[1] + y, p[2] + z], turn(n));
      }
      I.push(id[k * 3], id[k * 3 + 1], id[k * 3 + 2]);
    }
    for (let a = 0; a < 3; a++) {
      const u = 1 << ((a + 1) % 3), v = 1 << ((a + 2) % 3), w = 1 << a;
      for (const o of [0, w]) quad(id[o * 3 + a], id[(o + u) * 3 + a], id[(o + u + v) * 3 + a], id[(o + v) * 3 + a]);
      // the edge running along `a`, between the faces of the other two axes
      const b = (a + 1) % 3, d = (a + 2) % 3;
      for (const o of [0, u, v, u + v]) quad(id[o * 3 + b], id[(o + w) * 3 + b], id[(o + w) * 3 + d], id[o * 3 + d]);
    }
  };
  // turned parts: [radius, height] pairs about an axis (0 x, 1 y, 2 z) through a point
  const lathe = (at, axis, prof, n = 24) => {
    const e = [(axis + 1) % 3, (axis + 2) % 3];
    if (prof[prof.length - 1][1] < prof[0][1]) prof = [...prof].reverse(); // always upwards, so that normals point out
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1], l = Math.hypot(h1 - h0, r1 - r0) || 1, nr = (h1 - h0) / l, nh = (r0 - r1) / l, first = V.length / 8;
      for (let j = 0; j <= n; j++) {
        const a = j / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        for (const [r, h] of [[r0, h0], [r1, h1]]) { const p = [...at], q = [0, 0, 0]; p[axis] += h; p[e[0]] += r * c; p[e[1]] += r * s; q[axis] = nh; q[e[0]] = nr * c; q[e[1]] = nr * s; vert(p, q); }
        if (j < n) quad(first + j * 2, first + j * 2 + 1, first + j * 2 + 3, first + j * 2 + 2);
      }
    }
  };
  const rivet = (x, y, z, r = 0.075, axis = 2, sd = 1) => lathe([x, y, z], axis, [[r, 0], [r * 0.72, sd * r * 0.5], [0, sd * r * 0.72]], 7);
  const bolt = (x, y, z, r, axis, sd = 1) => { lathe([x, y, z], axis, [[r * 1.5, 0], [r * 1.5, sd * r * 0.3], [0, sd * r * 0.3]], 12); lathe([x, y, z], axis, [[r, 0], [r, sd * r * 1.1], [r * 0.8, sd * r * 1.3], [0, sd * r * 1.3]], 6); };
  // a plate bent along a path in the plane of the screen
  const sweep = (path, t, z0, z1) => {
    const P = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = norm([b[0] - a[0], b[1] - a[1]]), n = [-d[1], d[0]], w = typeof t === 'number' ? t : mix(t[0], t[1], i / (path.length - 1));
      return { a: [p[0] + n[0] * w, p[1] + n[1] * w], b: [p[0] - n[0] * w, p[1] - n[1] * w], n };
    });
    for (const [f, g, zf, zg, nf] of [['a', 'a', z0, z1, (q) => [q.n[0], q.n[1], 0]], ['b', 'b', z0, z1, (q) => [-q.n[0], -q.n[1], 0]], ['a', 'b', z1, z1, () => [0, 0, 1]], ['a', 'b', z0, z0, () => [0, 0, -1]]]) {
      P.forEach((q, i) => { const k = vert([...q[f], zf], nf(q)); vert([...q[g], zg], nf(q)); if (i) quad(k - 2, k - 1, k + 1, k); });
    }
    return P;
  };

  // anvil
  box(0, 0.42, 0, 2.3, 0.42, 1.95, 0.10); box(0, 1.20, 0, 1.55, 0.42, 1.45, 0.14);
  for (const x of [-1, 1]) for (const z of [-1.55, 1.68]) bolt(x * 1.85, 0.84, z, 0.13, 1);
  for (let i = -4; i <= 4; i++) rivet(i * 0.48, 0.55, 1.95, 0.075);
  mat = 1; box(0, 1.90, 0, 1.06, 0.30, 0.98, 0.05); mat = 0;
  box(1.16, 1.72, 0.3, 0.08, 0.10, 0.5, 0.02); box(-1.16, 1.72, -0.2, 0.08, 0.10, 0.5, 0.02);
  // the frame: two curved legs of riveted plate under one head
  const arc = [];
  for (let i = 0; i <= 18; i++) { const t = i / 18; arc.push([mix(5.9, 1.7, t ** 2.1), 8.9 * (1 - (1 - t) ** 1.35)]); }
  for (const s of [-1, 1]) {
    const L = arc.map(([x, y]) => [x * s, y]);
    const out = sweep(L, [0.72, 0.62], -2.85, -2.35);
    for (const k of ['a', 'b']) sweep(out.map((q) => q[k]), 0.09, -3.45, -1.75);
    out.forEach((q, i) => { if (i && i < 18) for (const k of [0.16, 0.84]) rivet(mix(q.a[0], q.b[0], k), mix(q.a[1], q.b[1], k), -2.35, 0.07); });
    out.forEach((q, i) => { if (i % 4 === 2) { const ang = Math.atan2(q.n[1], q.n[0]); box((q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, -2.2, 0.62, 0.05, 0.38, 0.02, ang); } });

    box(5.9 * s, 0.25, -2.6, 1.35, 0.25, 1.35, 0.06);
    for (const x of [-1.05, 1.05]) for (const z of [-3.6, -1.6]) bolt(5.9 * s + x, 0.5, z, 0.13, 1);
  }
  box(0, 10.1, -2.45, 3.1, 1.35, 1.25, 0.12); box(0, 8.95, -1.14, 3.2, 0.14, 0.10, 0.03); box(0, 11.2, -1.14, 3.2, 0.14, 0.10, 0.03);
  for (let i = -7; i <= 7; i++) for (const y of [8.95, 11.2]) rivet(i * 0.42, y, -1.04, 0.07);
  for (const s of [-1, 1]) { // guides for the ram
    box(1.58 * s, 8.9, -0.25, 0.34, 2.9, 0.95, 0.06);
    box(1.58 * s, 6.25, 0.1, 0.46, 0.22, 1.12, 0.05);
    for (let i = 0; i < 9; i++) for (const x of [-0.2, 0.2]) rivet(1.58 * s + x, 6.75 + i * 0.58, 0.70, 0.065);
    for (let i = 0; i < 3; i++) bolt(1.92 * s, 7.2 + i * 1.6, 0, 0.12, 0, s);
  }
  box(0, 12.1, -0.9, 2.1, 0.35, 1.9, 0.08);
  lathe([0, 12.4, 0], 1, [[1.25, 0], [1.25, 0.25], [1.0, 0.25], [1.0, 2.7], [1.22, 2.7], [1.22, 2.95], [0.8, 3.2], [0, 3.3]], 32);
  for (let i = 0; i < 10; i++) bolt(1.12 * Math.cos(i * 0.6283), 12.65, 1.12 * Math.sin(i * 0.6283), 0.07, 1);
  mat = 3; lathe([1.3, 13.6, -0.4], 0, [[0.24, 0], [0.24, 5]], 14); lathe([6.3, 0, -3.7], 1, [[0.24, 0], [0.24, 13.8]], 14);
  for (const y of [3, 6.4, 9.8]) lathe([6.3, y, -3.7], 1, [[0.24, 0], [0.36, 0], [0.36, 0.14], [0.24, 0.14]], 14);
  // the ram; its foot is at 0
  grp = 1; mat = 1;
  box(0, 0.30, 0, DIE, 0.30, DIE_Z, 0.05); lathe([0, 4.2, 0], 1, [[0.30, 0], [0.30, 8]], 18);
  box(0, 0.68, DIE_Z - 0.05, 0.55, 0.07, 0.10, 0.02);
  mat = 0; box(0, 2.45, 0, 1.17, 1.85, 0.86, 0.09); box(0, 0.86, 0, 1.05, 0.28, 1.02, 0.06);
  for (const x of [-0.95, 0.95]) for (let i = 0; i < 7; i++) rivet(x, 1.35 + i * 0.42, 0.86, 0.065);
  for (const x of [-0.5, 0.5]) box(x, 2.6, 0.90, 0.09, 1.5, 0.06, 0.03);
  for (const x of [-0.72, 0.72]) bolt(x, 0.86, 1.02, 0.11, 2);
  // the side rams; the face of each is at 0
  for (const s of [1, -1]) {
    grp = s > 0 ? 2 : 3; mat = 1;
    box(0.22 * s, 0, 0, 0.22, 0.48, 0.62, 0.05); lathe([0.5 * s, 0, 0], 0, [[0.25, 0], [0.25, 7 * s]], 18);
    mat = 0; box(0.62 * s, 0, 0, 0.20, 0.66, 0.78, 0.06);
    for (const y of [-0.45, 0.45]) for (const z of [-0.55, 0.55]) bolt(0.82 * s, y, z, 0.09, 0, s);
    grp = 6; // what they slide out of
    box(10 * s, 2.5, 0, 1.6, 1.85, 0.95, 0.12); box(10 * s, 0.35, 0, 2.1, 0.35, 1.25, 0.08);
    lathe([8.45 * s, 2.95, 0], 0, [[0.72, 0], [0.72, -0.28 * s], [0.42, -0.28 * s], [0.34, -0.42 * s], [0.25, -0.42 * s]], 22);
    for (let i = 0; i < 6; i++) { rivet((8.7 + i * 0.5) * s, 4.1, 0.95); rivet((8.7 + i * 0.5) * s, 1.0, 0.95); }
    for (let i = 0; i < 8; i++) bolt(8.17 * s, 2.95 + 0.58 * Math.cos(i * 0.785), 0.58 * Math.sin(i * 0.785), 0.05, 0, -s);
  }
  // the turntable that comes up under the ring
  grp = 7; mat = 1; lathe([0, 0, 3.95], 1, [[0, 0], [2.18, 0], [2.25, -0.05], [2.53, -0.05], [2.58, -0.10], [2.58, -0.36], [1.5, -0.50]], 64);
  mat = 0; lathe([0, 0, 3.95], 1, [[1.5, -0.50], [0.95, -0.85], [0.8, -2.6]], 28);
  for (let i = 0; i < 20; i++) { const a = i * 0.31416; rivet(2.39 * Math.cos(a), -0.05, 3.95 + 2.39 * Math.sin(a), 0.055, 1); }
  // furnace
  grp = 0; mat = 4;
  { const a = vert([-11, 0.5, -13.5], [0, 0, 1]), b = vert([-5.4, 0.5, -13.5], [0, 0, 1]), c = vert([-5.4, 5.6, -13.5], [0, 0, 1]), d = vert([-11, 5.6, -13.5], [0, 0, 1]); quad(a, b, c, d); }
  mat = 2; box(-8.2, 6.5, -12.9, 4.3, 1.1, 0.95, 0.04); box(-11.6, 2.8, -12.9, 0.95, 2.9, 0.95, 0.04); box(-4.8, 2.8, -12.9, 0.95, 2.9, 0.95, 0.04); box(-8.2, 0.35, -12.7, 4.3, 0.35, 1.3, 0.04);
  lathe([-8.2, 7.6, -12.4], 1, [[2.0, 0], [1.3, 1.6], [1.2, 9]], 20);
  mat = 0; box(-8.2, 5.55, -11.85, 4.4, 0.16, 0.12, 0.03); box(-8.2, 0.78, -11.7, 4.6, 0.08, 0.3, 0.03);
  for (const s of [-1, 1]) for (const y of [2.2, 4.4]) box(-8.2 + 3.45 * s, y, -11.92, 0.95, 0.10, 0.06, 0.02);
  for (const s of [-1, 1]) {
    grp = s < 0 ? 4 : 5; box(-8.2 + 1.24 * s, 3.15, -11.65, 1.24, 2.25, 0.12, 0.04);
    for (const y of [1.3, 2.5, 3.8, 5.0]) { box(-8.2 + 1.24 * s, y, -11.50, 1.2, 0.09, 0.07, 0.02); for (let i = 0; i < 5; i++) rivet(-8.2 + (0.24 + 0.5 * i) * s, y, -11.43, 0.05); }
  }
  // hall
  grp = 0; mat = 2;
  const wall = (a, b, c, d, n) => quad(vert(a, n), vert(b, n), vert(c, n), vert(d, n));
  wall([-17, 0, -13.6], [17, 0, -13.6], [17, 18, -13.6], [-17, 18, -13.6], [0, 0, 1]);
  wall([-17, 0, -14], [-17, 0, 18], [-17, 18, 18], [-17, 18, -14], [1, 0, 0]);
  wall([17, 0, -14], [17, 0, 18], [17, 18, 18], [17, 18, -14], [-1, 0, 0]);
  for (const x of [-15.6, -2.6, 3.1, 7.3, 11.5, 15.7]) box(x, 8, -13.3, 0.55, 8, 0.45, 0.04);
  mat = 6; wall([-17, 17, -14], [17, 17, -14], [17, 17, 18], [-17, 17, 18], [0, -1, 0]);
  mat = 5; for (const x of [0.25, 5.2, 9.4, 13.6]) wall([x - 1.35, 5.6, -13.5], [x + 1.35, 5.6, -13.5], [x + 1.35, 12.6, -13.5], [x - 1.35, 12.6, -13.5], [0, 0, 1]);
  mat = 3;
  for (const x of [0.25, 5.2, 9.4, 13.6]) { box(x, 5.5, -13.4, 1.5, 0.10, 0.2, 0.03); box(x, 12.7, -13.4, 1.5, 0.12, 0.2, 0.03); box(x, 9.1, -13.4, 1.4, 0.07, 0.1, 0.02); }
  for (const z of [-10.5, -6, 2]) { // roof trusses
    box(0, 14.2, z, 17, 0.12, 0.16, 0.02); box(0, 16.2, z, 17, 0.12, 0.16, 0.02);
    for (let i = -8; i < 8; i++) box(i * 2 + 1, 15.2, z, 1.40, 0.06, 0.09, 0.02, i % 2 ? 0.785 : -0.785);
  }
  for (const [x, z] of [[-13, -9], [12.9, -9], [-14.5, -2], [14.5, -2]]) { box(x, 7.5, z, 0.14, 7.5, 0.42, 0.03); box(x - 0.34, 7.5, z, 0.06, 7.5, 0.46, 0.02); box(x + 0.34, 7.5, z, 0.06, 7.5, 0.46, 0.02); }
  box(0, 7.0, -11.4, 17, 0.09, 0.9, 0.03); for (let i = -7; i <= 7; i++) lathe([i * 2.3, 7.05, -10.6], 1, [[0.035, 0], [0.035, 1.1]], 6); // gallery
  for (const y of [7.6, 8.15]) lathe([-17, y, -10.6], 0, [[0.035, 0], [0.035, 34]], 6);
  for (const [y, r] of [[4.7, 0.30], [3.9, 0.17]]) { lathe([-2.2, y, -12.6], 0, [[r, 0], [r, 18]], 14); for (let i = 0; i < 5; i++) lathe([i * 3.4, y, -12.6], 0, [[r, 0], [r + 0.1, 0], [r + 0.1, 0.16], [r, 0.16]], 14); }
  // chains and hooks
  for (const [x, z, y] of [[3.9, -5.6, 6.4], [-5.0, -6.3, 8.0], [9.0, -4.6, 5.2]]) {
    for (let i = 0; i * 0.26 < 15 - y; i++) box(x, y + i * 0.26, z, i % 2 ? 0.035 : 0.10, 0.17, i % 2 ? 0.10 : 0.035, 0.03);
    box(x, y - 0.3, z, 0.24, 0.30, 0.13, 0.05);
    for (let i = 0; i < 9; i++) { const a = -0.6 + i * 0.5; box(x + 0.30 * Math.sin(a), y - 0.95 + 0.30 * Math.cos(a), z, 0.10, 0.06, 0.06, 0.03, -a); }
  }
  // cast lips of the channels
  mat = 0;
  for (const sx of [-1, 1]) for (const o of [-1, 1]) {
    const prof = [[0.33, -0.02], [0.33, 0.12], [0.37, 0.16], [0.50, 0.15], [0.58, 0.0]];
    for (let q = 0; q < 4; q++) for (let i = 0; i <= 44; i++) {
      const z = -12 + i * 0.64, cx = 7.75 - 3.25 * sstep(-1.2, 7, z), [a0, b0] = prof[q], [a1, b1] = prof[q + 1], n = norm([(b1 - b0) * -o * sx, a1 - a0, 0]);
      const k = vert([sx * (cx + o * a0), b0, z], n); vert([sx * (cx + o * a1), b1, z], n); if (i) quad(k - 2, k - 1, k + 1, k);
    }
  }
  // pipes, hoses and cables
  const tube = (P, r, sub = 8, n = 9) => { // smoothly through the points
    const at = (i) => P[clamp(i, 0, P.length - 1)], L = [], first = V.length / 8;
    for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < sub || (i === P.length - 2 && j === sub); j++) { const t = j / sub, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); L.push(b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t * t * t))); }
    L.forEach((p, i) => {
      const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], t = norm(b.map((v, k) => v - a[k])), e = norm(cross(t, Math.abs(t[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1])), f = cross(t, e);
      for (let j = 0; j <= n; j++) { const q = j / n * 6.28319, m = e.map((v, k) => v * Math.cos(q) + f[k] * Math.sin(q)); vert(p.map((v, k) => v + m[k] * r), m); if (i && j < n) { const k = first + i * (n + 1) + j; quad(k - n - 1, k - n, k + 1, k); } }
    });
  };
  for (const s of [-1, 1]) {
    mat = 3;
    tube([[2.05 * s, 9.6, 0.45], [2.5 * s, 7.7, 0.7], [3.5 * s, 6.6, -0.6], [4.5 * s, 6.9, -1.7]], 0.085); // steam hose to the guides
    tube([[2.05 * s, 8.8, 0.2], [2.9 * s, 6.3, 0.5], [4.2 * s, 5.0, -0.9], [5.25 * s, 5.2, -1.7]], 0.05);
    tube([[5.25 * s, 5.2, -1.68], [5.55 * s, 3.6, -1.62], [6.0 * s, 1.6, -1.6], [6.5 * s, 0.1, -1.5]], 0.07);
    tube([[4.9 * s, 5.9, -1.68], [5.3 * s, 3.9, -1.62], [5.75 * s, 1.9, -1.6], [6.2 * s, 0.1, -1.4]], 0.05);
    tube([[-1.2 * s, 12, 1.1], [-1.9 * s, 11.2, 1.0], [-2.0 * s, 9.0, 0.95], [-1.98 * s, 7.0, 0.95], [-1.75 * s, 6.5, 1.15]], 0.06);
    mat = 1; lathe([1.58 * s, 6.47, 0.85], 1, [[0.13, 0], [0.13, 0.20], [0.16, 0.20], [0.16, 0.25], [0.05, 0.34], [0, 0.34]], 12); // oil cups
    mat = 3; const wheel = []; for (let i = 0; i <= 12; i++) wheel.push([(4.85 + 0.36 * Math.cos(i * 0.5236)) * s, 3.2 + 0.36 * Math.sin(i * 0.5236), -1.35]);
    tube(wheel, 0.04, 2, 7); lathe([4.85 * s, 3.2, -1.3], 2, [[0.05, -1], [0.05, 0]], 8);
    for (let i = 0; i < 3; i++) box(4.85 * s, 3.2, -1.35, 0.34, 0.022, 0.03, 0.01, i * 1.047);
    mat = 0; box(1.98 * s, 6.62, -0.25, 0.10, 0.62, 0.55, 0.04, -0.62 * s); box(2.25 * s, 10.6, -0.7, 0.10, 0.9, 0.4, 0.04, 0.5 * s);
    for (const x of [-1.25, 1.25]) box(x * 1.02, 0.98, 1.60 * s, 0.09, 0.34, 0.22, 0.04); // ribs of the anvil
    grp = 6; mat = 3; // what feeds the side rams
    tube([[9.1 * s, 4.3, 0.45], [9.0 * s, 4.95, 0.45], [8.5 * s, 4.95, 0.5], [8.25 * s, 4.3, 0.5], [8.28 * s, 3.55, 0.35]], 0.085); tube([[10.3 * s, 4.3, 0.3], [10.4 * s, 5.6, 0.1], [11.6 * s, 6.4, -1.0], [13.4 * s, 8.5, -2.0]], 0.10);
    lathe([9.7 * s, 4.3, -0.3], 1, [[0.36, 0], [0.36, 0.5], [0.30, 0.62], [0.12, 0.7], [0.12, 0.85], [0, 0.85]], 18);
    mat = 0; for (const x of [8.9, 9.9, 10.9]) box(x * s, 1.9, 0.98, 0.07, 1.3, 0.09, 0.03);
    grp = 0;
  }
  mat = 3; for (const [x, z] of [[-3.4, -7], [7.4, -7.5]]) tube([[x - 5, 13.9, z], [x - 2, 11.6, z + 0.3], [x + 1.5, 11.2, z], [x + 4.5, 13.9, z]], 0.05);
  // scale and offcuts trodden round the anvil, and bars left leaning on it
  mat = 3; const rnd = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < 110; i++) { // curled flakes, no two alike
    const a = rnd(i) * 6.283, r = 2.5 + 2.6 * rnd(i + 200) ** 1.6, q = 0.03 + 0.10 * rnd(i + 400) ** 2, x = r * 1.1 * Math.cos(a), z = r * 0.95 * Math.sin(a), t = rnd(i + 600) * 6.283, c = [], n = norm([rnd(i + 800) - 0.5, 1.6, rnd(i + 900) - 0.5]);
    for (let j = 0; j < 5; j++) { const b = t + j * 1.2566, s = q * (0.6 + 0.8 * rnd(i * 7 + j)); c.push(vert([x + s * Math.cos(b), 0.012 + 0.35 * q * rnd(i * 5 + j), z + s * Math.sin(b)], n)); }
    I.push(c[0], c[1], c[2], c[0], c[2], c[3], c[0], c[3], c[4]);
  }
  tube([[-2.9, 0.05, 1.2], [-2.4, 0.9, 0.9], [-1.6, 2.35, 0.45]], 0.045, 2); tube([[-3.05, 0.05, 0.7], [-2.5, 0.9, 0.55], [-1.65, 2.2, 0.25]], 0.055, 2);
  // stock waiting by the wall
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) lathe([6.2 + j * 1.24 + i * 0.62, 0.62 + i * 1.07, -11.0], 2, [[0, 2.2], [0.50, 2.2], [0.6, 2.1], [0.6, -1]], 20);
  box(12.6, 0.7, -7.2, 1.0, 0.7, 1.3, 0.04); box(12.9, 1.7, -7.4, 0.7, 0.35, 0.9, 0.04);
  // bed of rollers the blocks come in on
  mat = 0; for (const s of [-1, 1]) { box(1.55 * s, 1.55, -6.0, 0.16, 0.35, 4.3, 0.04); for (const z of [-9, -6.2, -3.6]) box(1.55 * s, 0.6, z, 0.14, 0.6, 0.2, 0.03); }
  mat = 1; for (let i = 0; i < 9; i++) lathe([-1.4, 1.92, -9.6 + i * 0.95], 0, [[0.26, 0], [0.26, 2.8]], 14);
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}

export class DropForge {
  constructor() {
    this.name = 'Drop Forge';
    this.fx = { bloom: 0.42, threshold: 0.72, knee: 0.25, vignette: 0.28, grain: 0, sharpen: 0 };
    this.seed = Math.floor(Math.random() * 1e6) + 1;
    this._clear();
  }

  preset(i) { this.flip = i % 2 ? -1 : 1; }

  _r() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  _clear() {
    this.flip ||= 1;
    this.time = 0; this.since = 9; this.door = 0.12; this.hotAt = 0; this.hotK = 0;
    this.flash = 0; this.shake = 0; this.squash = 0; this.squashV = 0; this.table = -0.06;
    this.sparks = []; this.puffs = []; this.rips = []; this.notes = []; this.side = 1;
    this.gone = null;
    this.work = this._block(0);
    this.ham = { y: 6, mode: 'hang', t: 0, from: 6, e: 0 };
    this.jaws = [1, 1].map(() => ({ x: 4, t: 9 }));
    this.jawZ = 0; this.jawY = ANVIL + 1;
    this.shot = -1; this.shotT = 0; this.wisp = 0;
    this._measure(0);
  }

  /** A fresh block, straight from the furnace. */
  _block(come) {
    const w = { p: 0, blows: 0, A: new Float32Array(N), B: new Float32Array(N), GA: new Float32Array(N), GB: new Float32Array(N), heat: new Float32Array(N), bare: new Float32Array(N),
      L: LONG(0), GL: LONG(0), bent: 0, gbent: 0, roll: 0, groll: 0, feed: 0, gfeed: 0, dir: 1, temp: 0.95, come, fast: 1, cy: 1, top: 0 };
    const f = this._r() * 6, g = this._r() * 6;
    for (let i = 0; i < N; i++) {
      w.GA[i] = w.A[i] = WIDE(0) * (1 + 0.05 * Math.sin(i * 0.21 + f) + 0.02 * Math.sin(i * 0.6 + g));
      w.GB[i] = w.B[i] = HIGH(0) * (1 + 0.05 * Math.sin(i * 0.17 + g));
      w.bare[i] = 0.75;
    }
    return w;
  }

  warm() {
    this.k ||= new GLKit();
    const k = this.k;
    if (!k.ok) return;
    this.pNoise ||= k.program(NOISE_FRAG);
    this.pCell ||= k.program(CELL_FRAG);
    this.pWork ||= k.program(WORK_FRAG, WORK_VERT);
    this.pMach ||= k.program(MACH_FRAG, MACH_VERT);
    this.pFloor ||= k.program(FLOOR_FRAG, FLOOR_VERT);
    this.pSprite ||= k.program(SPRITE_FRAG, SPRITE_VERT);
    this.pAir ||= k.program(AIR_FRAG);
    this.pPost ||= k.program(POST_FRAG);
  }

  release() {
    const k = this.k, gl = k?.gl;
    if (!k?.ok) return this._clear();
    this._freeSized();
    if (this.geo) {
      for (const v of this.geo.vaos) gl.deleteVertexArray(v);
      for (const b of this.geo.bufs) gl.deleteBuffer(b);
      this.geo = null;
    }
    k.free(this.noise); k.free(this.cell);
    this.noise = this.cell = null;
    this._clear();
    this.flip = -this.flip;
  }

  _freeSized() {
    const k = this.k, gl = k.gl, t = this.rt;
    if (!t) return;
    for (const n of ['scene', 'mirror', 'air']) k.free(t[n]);
    if (t.ms) { gl.deleteFramebuffer(t.ms.fbo); gl.deleteRenderbuffer(t.ms.c); gl.deleteRenderbuffer(t.ms.d); }
    this.rt = null;
  }

  _geometry() {
    const gl = this.k.gl, vaos = [], bufs = [];
    const buf = (data, type = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(type, b); gl.bufferData(type, data, use); return b; };
    const attr = (i, n, stride, at, div = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, div); };
    const vao = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    const wm = workMesh(), hm = hallMesh();
    const work = vao();
    buf(wm.V); attr(0, 2, 6, 0); attr(1, 4, 6, 2);
    buf(wm.I, gl.ELEMENT_ARRAY_BUFFER);
    const hall = vao();
    buf(hm.V); attr(0, 3, 8, 0); attr(1, 3, 8, 3); attr(2, 2, 8, 6);
    buf(hm.I, gl.ELEMENT_ARRAY_BUFFER);
    const sprite = vao();
    this.sprData = new Float32Array(MAX_SPR * 12);
    const sprBuf = buf(this.sprData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) attr(i, 4, 12, i * 4, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.geo = { vaos, bufs, work, hall, sprite, sprBuf, workN: wm.I.length, hallN: hm.I.length };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      const make = (p) => {
        const t = k.target(512, 512, { wrap: 'repeat' }); // half floats: slopes are taken from it
        k.pass(p, {}, t);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        return t;
      };
      this.noise = make(this.pNoise);
      this.cell = make(this.pCell);
    }
    if (!this.geo) this._geometry();
    const want = detail === 0 || PHONE ? 2 : 4;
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
    this.rt = { W, H, want, scene, ms, mirror: k.target(...part(2), { depth: true }), air: k.target(...part(4)) };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.ready(this.pNoise, this.pCell, this.pWork, this.pMach, this.pFloor, this.pSprite, this.pAir, this.pPost)) {
      const g = ctx.createRadialGradient(w / 2, h * 0.55, 0, w / 2, h * 0.55, h * 0.8);
      g.addColorStop(0, '#5a2408'); g.addColorStop(0.35, '#1a1012'); g.addColorStop(1, '#05070b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = clamp(dt || 0.016, 0.001, 0.1);
    k.begin(w, h, BUDGET);
    this._targets();
    this._step(audio, dt);
    const U = this._view(dt, w / h), D = k.detail;
    const { geo, rt } = this, nSpr = this._sprites();
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.sprBuf);
    if (nSpr) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sprData, 0, nSpr * 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const now = this._workUniforms(this.work, null), then = this.gone && this._workUniforms(this.gone.w, this.gone);

    const world = (T, mir) => {
      const M = { ...U, uMir: mir };
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const u of [now, then]) {
        if (!u) continue;
        k.use(this.pWork, { ...M, ...u }, T);
        gl.bindVertexArray(geo.work);
        gl.drawElements(gl.TRIANGLES, geo.workN, gl.UNSIGNED_SHORT, 0);
      }
      k.use(this.pMach, M, T);
      gl.bindVertexArray(geo.hall);
      gl.drawElements(gl.TRIANGLES, geo.hallN, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(k.h.vao);
      if (!mir) {
        k.use(this.pFloor, { ...M, uMirror: rt.mirror }, T);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // light adds to the picture but leaves the distance in alpha alone
      if (nSpr) {
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        k.use(this.pSprite, { ...M, uPx: 1.0 / T.H }, T);
        gl.bindVertexArray(geo.sprite);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSpr);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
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
    k.pass(this.pAir, { ...U, uTex: rt.scene, uN: [12, 18, 24, 32][D] }, rt.air);
    k.pass(this.pPost, { ...U, uTex: rt.scene, uAir: rt.air }, null);
    k.blit(ctx, w, h);
  }

  // ---- one step of the forge

  _step(audio, dt) {
    const h = audio.hear, on = audio.musicActive ? 1 : 0, w = this.work, H = this.ham;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    this.time = (this.time + dt) % 3600;
    this.since += dt; this.shotT += dt;
    // bass: the furnace, and the hot zone
    if (h.kickEnv < 0.35) this.door = ease(this.door, 0.10 + 0.03 * Math.sin(this.time * 0.7) + on * clamp(h.bass * 1.25 - 0.1), 11, 4);
    this.hotK = ease(this.hotK, on * clamp(h.bass * 1.3), 8, 3);
    this.hotAt = ease(this.hotAt, clamp(h.bassPitch) - 0.5, 7, 7);
    const warm = on ? mix(0.84, 0.72, w.p) : 0.50;
    w.temp += (warm - w.temp) * (1 - Math.exp(-dt * (w.temp > warm ? (on ? 0.14 : 0.07) : 0.9)));
    for (let i = 0; i < N; i++) { w.bare[i] *= Math.exp(-dt * 1.15); w.heat[i] *= Math.exp(-dt * 0.9); }

    if (h.drop) this._swap();
    let kick = h.kick || (h.drop ? 1 : 0);
    if (h.drop) kick = 1;
    if (!kick && audio.beat && on && this.since > 3) kick = -0.3; // no drum: still in time, softly
    if (kick) {
      const gap = Math.min(this.since, 1.2), k = Math.abs(kick);
      const e = h.drop ? 1 : k * (0.35 + 0.65 * clamp(gap / 0.6));
      if (kick > 0) this.since = 0;
      if (H.mode === 'fall') H.e = Math.max(H.e, e);
      else { H.mode = 'fall'; H.t = 0; H.from = H.y; H.e = e; H.gap = gap; }
      if (w.come < 1) w.fast = 9; // the block gets there first
    }
    if (h.snare) this._clap(h.snare);
    if (h.hat) this._skitter(h.hat);
    if (h.note) { this.side = -this.side; this.notes.unshift({ a: 0, reach: 9 + 17 * clamp(h.pitch), k: 0.5 + 0.5 * h.note, side: this.side }); this.notes.length = Math.min(4, this.notes.length); }

    if (w.come < 1) { w.come = Math.min(1, w.come + dt * w.fast / 0.36); if (w.come === 1) { this.shake = Math.max(this.shake, 0.3); for (let i = 0; i < 24; i++) this._spark([2.0 * (this._r() - 0.5), ANVIL + 0.1, 1.1], [(this._r() - 0.5) * 9, 1 + 4 * this._r(), 2 + 4 * this._r()], 0.7, 0.9, 0.8); } }
    // the work gives way, lengthens, bends, is fed along and turned
    const soft = 1 - Math.exp(-dt * 34), move = H.mode === 'fall' || (H.mode === 'down') ? 0 : 1 - Math.exp(-dt * 15);
    for (let i = 0; i < N; i++) { w.A[i] += (w.GA[i] - w.A[i]) * soft; w.B[i] += (w.GB[i] - w.B[i]) * soft; }
    w.L += (w.GL - w.L) * soft; w.bent += (w.gbent - w.bent) * (1 - Math.exp(-dt * 16));
    w.feed += (w.gfeed - w.feed) * move; w.roll += (w.groll - w.roll) * move;
    const closed = w.bent > 0.995;
    if (closed && w.feed > w.L) { w.feed -= w.L; w.gfeed -= w.L; }
    this.squashV += (-this.squash * 5200 - this.squashV * 62) * Math.min(dt, 0.008); this.squash = clamp(this.squash + this.squashV * Math.min(dt, 0.008), -0.17, 0.10);
    if (dt > 0.008) this.squash *= Math.exp(-(dt - 0.008) * 30);
    this.table = ease(this.table, closed || w.gbent > 0.55 ? ANVIL - 0.01 : -0.06, 3.2, 2.0);
    this._measure(dt);

    // the hammer: falls in 45 ms, stays 30 ms, is up again in 130 ms and then creeps higher
    const low = ANVIL + w.top, rest = ANVIL + Math.max(w.top, w.come < 1 ? 2.25 : 0) + 1.15 + 0.75 * clamp((this.since - 0.1) / 0.9);
    H.t += dt;
    if (H.mode === 'fall') {
      const u = H.t / 0.045;
      if (u >= 1) { H.y = low; H.mode = 'down'; H.t = 0; this._strike(H.e, H.gap); }
      else H.y = H.from + (low - H.from) * u * u;
    } else if (H.mode === 'down') { H.y = low; if (H.t > 0.03) { H.mode = 'hang'; H.t = 0; } }
    else H.y += (rest + 0.03 * Math.sin(this.time * 1.1) - H.y) * (1 - Math.exp(-dt * (rest > H.y ? 19 : 6)));
    H.y = Math.max(H.y, low);

    // side rams: in on the snare, otherwise waiting just clear of the work
    for (let s = 0; s < 2; s++) {
      const J = this.jaws[s], reach = this.ends[s];
      J.t += dt;
      const gap = J.t < 0.03 ? 0.9 * (1 - J.t / 0.03) : J.t < 0.08 ? 0 : 0.95 * (1 - Math.exp(-(J.t - 0.08) * 16));
      const want = reach + gap;
      J.x = J.t < 0.1 ? want : J.x + (want - J.x) * (1 - Math.exp(-dt * 14));
      J.x = Math.max(J.x, reach);
    }

    this.flash *= Math.exp(-dt * 17); this.shake *= Math.exp(-dt * 9);
    for (const r of this.rips) r[0] += dt;
    for (const n of this.notes) n.a += dt;
    while (this.notes.length && this.notes[this.notes.length - 1].a > 6) this.notes.pop();
    this._age(dt);
    if (this.gone) this._leave(dt);
  }

  /** Highest and widest points of the work, so the machine stays clear of it. */
  _measure(dt) {
    const w = this.work, c = Math.abs(Math.cos(w.roll)), s = Math.abs(Math.sin(w.roll)), k = w.bent * 2 * Math.PI / w.L, ring = sstep(0.1, 0.5, w.bent);
    let low = 0, all = 0, top = 0;
    const X = new Array(N), Z = new Array(N);
    for (let i = 0; i < N; i++) {
      const a = w.A[i], b = w.B[i], r = this._round(w) * Math.min(a, b), v = (b - r) * c + (a - r) * s + r;
      let x = (i / (N - 1) - 0.5) * w.L + w.feed;
      if (Math.abs(k) < 1e-3) { X[i] = x; Z[i] = 0; } else { X[i] = Math.sin(k * x) / k; Z[i] = (1 - Math.cos(k * x)) / k; }
      const near = Math.abs(X[i]) < 1.12 && Z[i] < 1.6 + a;
      if (near) low = Math.max(low, v);
      all = Math.max(all, v);
      if (near) top = Math.max(top, v);
    }
    w.zoff = -9 * (1 - w.come) ** 2;
    w.cy = mix(low || all, all, ring);
    w.top = Math.abs(w.zoff) < DIE_Z + 1.3 ? w.cy + top : 0;
    // the rams follow the widest part round
    const zj = k > 1e-3 ? (1 - Math.cos(Math.min(Math.PI / 2, k * w.L / 2))) / k : 0;
    this.jawZ += (zj - this.jawZ) * (1 - Math.exp(-dt * 5));
    this.jawY += (ANVIL + w.cy - this.jawY) * (1 - Math.exp(-dt * 12));
    const e = [0, 0];
    for (let i = 0; i < N; i++) {
      if (Math.abs(Z[i] + w.zoff - this.jawZ) > 0.8 + w.A[i]) continue;
      const ax = w.A[i] * Math.abs(Math.sin(k * ((i / (N - 1) - 0.5) * w.L + w.feed))) + (i < 2 || i > N - 3 ? 0.11 : 0) + 0.02;
      e[0] = Math.max(e[0], X[i] + ax); e[1] = Math.max(e[1], -X[i] + ax);
    }
    this.ends = e.map((v) => clamp(Math.max(v, 1.7), 1.7, 7.4));
    this.cx = X; this.cz = Z;
  }

  _round(w) { return mix(0.13, 0.26, sstep(0, 0.4, w.p)) * mix(1, 0.75, sstep(0.84, 1, w.p)); }

  _strike(e, gap) {
    const w = this.work, top = ANVIL + w.top;
    this.flash = Math.max(this.flash, e); this.shake = Math.max(this.shake, e);
    this.squashV = -12 * e;
    this.rips.unshift([0, e]); this.rips.length = Math.min(3, this.rips.length);
    const on = w.top > 0.1;
    if (on) {
      const p0 = w.p;
      w.p = Math.min(1, w.p + clamp(gap, 0.15, 0.9) * (0.65 + 0.35 * e) / CYCLE); w.blows++;
      if (p0 >= 1) { this._burst(e, top); this._swap(); this._cut(0); return; }
      const P = w.p, odd = Math.round(w.groll / (Math.PI / 2)) % 2 !== 0, ring = P > 0.56;
      w.GL = LONG(P); w.gbent = BENT(P);
      const gw = WIDE(P), gh = HIGH(P), closed = w.bent > 0.99, V = odd ? w.GA : w.GB, S = odd ? w.GB : w.GA, tv = odd ? gw : gh, ts = odd ? gh : gw;
      for (let i = 0; i < N; i++) {
        let s = (i / (N - 1) - 0.5) * w.L + w.feed;
        if (closed) s -= w.L * Math.round(s / w.L);
        const u = 1 - sstep(1.08, 1.55, Math.abs(s)), slow = ring ? 0.22 : 0.10 + 0.25 * sstep(1.2, 3.5, Math.abs(s));
        const q = mix(0.23, 0.06, sstep(0.3, 0.7, P)) * (0.35 + 0.65 * e), lip = Math.exp(-(((Math.abs(s) - 1.62) * 3.2) ** 2)); // what is pressed out stands up beside the die
        V[i] += (tv * (1 - q * u + 0.45 * q * lip) - V[i]) * mix(slow, 0.55 + 0.45 * e, u);
        S[i] += (ts * (1 + 0.8 * q * u) - S[i]) * mix(slow, 0.6, u);
        w.bare[i] = Math.max(w.bare[i], u * (0.55 + 0.6 * e), 0.5 * e * (1 - sstep(0.8, 2.4, Math.abs(s))));
        w.heat[i] = clamp(w.heat[i] + 0.07 * e * u, -0.1, 0.11);
      }
      w.temp = Math.min(1, w.temp + 0.012 * e);
      // fed along for the next blow, and turned on its side now and then
      if (closed) w.gfeed += 1.25;
      else {
        const lim = ring ? 0.9 : Math.min(1.9, Math.max(0, w.GL / 2 - 1.15));
        w.gfeed += w.dir * Math.min(0.95, lim + 0.2);
        if (Math.abs(w.gfeed) >= lim) { w.gfeed = clamp(w.gfeed, -lim, lim); w.dir = w.gfeed > 0 ? -1 : 1; }
      }
      const turns = Math.round(w.groll / (Math.PI / 2));
      if (P < 0.50 ? w.blows % 3 === 0 : P < 0.56 && turns % 2) w.groll = (turns + 1) * Math.PI / 2;
      let n = 0; for (let i = 0; i < SHOTS.length; i++) if (P >= SHOTS[i].p) n = i;
      if (n !== this.shot) this._cut(n);
    }
    this._burst(e, on ? top : ANVIL);
  }

  _cut(n) { this.shot = n; this.shotT = 0; }

  /** The piece is thrown out and the next comes in. */
  _swap() {
    const w = this.work;
    w.fromZ = w.zoff;
    this.gone = { w, t: 0, x: 0, y: ANVIL + w.cy, z: w.zoff, vy: 0, ring: w.bent > 0.9, turn: 0 };
    this.work = this._block(0);
    this._measure(0);
    this._cut(0);
  }

  _leave(dt) {
    const g = this.gone, w = g.w;
    g.t += dt;
    w.temp += (0.55 - w.temp) * dt * 0.1;
    for (let i = 0; i < N; i++) w.bare[i] *= Math.exp(-dt * 0.8);
    if (g.ring) { // stood on edge, dropped off the table and rolled away
      const R = w.L / (2 * Math.PI), out = R + 0.45, a = sstep(0, 0.42, g.t) * Math.PI / 2;
      g.tilt = a;
      g.x = -5.2 * Math.max(0, g.t - 0.12) ** 1.7 * this.flip;
      g.z = mix(R, 3.9, sstep(0, 0.4, g.t));
      const ground = g.t < 0.5 ? ANVIL : 0, rest = ground + out * Math.sin(a) + 0.6 * Math.cos(a);
      if (g.t < 0.5) g.y = rest; else { g.vy -= 26 * dt; g.y += g.vy * dt; if (g.y < rest) { g.y = rest; if (g.vy < -3) this._dropped(g, -g.vy / 9); g.vy *= -0.28; } }
      g.turn = -g.x / out;
      if (Math.abs(g.x) > 19 || g.t > 4) this.gone = null;
    } else { // rolled over the edge towards us, and under
      const r = Math.max(WIDE(w.p), HIGH(w.p));
      g.z = (w.fromZ || 0) + 7.5 * g.t ** 1.6;
      const rest = (g.z < 1.9 ? ANVIL : 0) + r * 1.1;
      if (g.z < 1.9) g.y = Math.max(rest, g.y); else { g.vy -= 26 * dt; g.y += g.vy * dt; if (g.y < rest) { g.y = rest; if (g.vy < -3) this._dropped(g, -g.vy / 9); g.vy *= -0.25; } }
      g.turn = g.z / r; g.tilt = 0;
      if (g.z > 15 || g.t > 4) this.gone = null;
    }
  }

  _dropped(g, e) {
    this.shake = Math.max(this.shake, Math.min(0.7, e)); this.rips.unshift([0, 0.5]); this.rips.length = Math.min(3, this.rips.length);
    for (let i = 0; i < 46; i++) { const a = this._r() * 6.283, s = 2 + 7 * this._r(); this._spark([g.x + (this._r() - 0.5), 0.1, g.z + (this._r() - 0.5) * 0.6], [Math.cos(a) * s, 1 + 5 * this._r(), Math.sin(a) * s], 0.5 + 0.5 * this._r(), 0.9, 0.8); }
  }

  // ---- sparks and steam. Places are worked out from the age, so a bounce is exact at any frame rate

  _spark(p, v, life, heat, size = 1, delay = 0) {
    if (this.sparks.length >= MAX_SPARK) this.sparks.shift();
    const y = Math.max(p[1], 0.06), tb = (v[1] + Math.sqrt(v[1] * v[1] + 2 * G * (y - 0.04))) / G;
    this.sparks.push({ p: [p[0], y, p[2]], v, tb, vb: 0.34 * (G * tb - v[1]), t: -delay, life, heat, size, seed: this._r() });
  }

  _at(s, t, out) {
    const a = Math.min(t, s.tb), b = Math.max(0, t - s.tb), keep = 0.5, d = s.vb * 2 / G, c = Math.min(b, d);
    out[0] = s.p[0] + s.v[0] * (a + keep * c); out[2] = s.p[2] + s.v[2] * (a + keep * c);
    out[1] = b > 0 ? 0.04 + s.vb * c - G * 0.5 * c * c : s.p[1] + s.v[1] * a - G * 0.5 * a * a;
    return out;
  }

  _burst(e, top) {
    const n = Math.round(70 + 190 * e), w = this.work;
    for (let i = 0; i < n; i++) { // a flat ring out from under the die, and a few thrown high
      const a = this._r() * 6.283, c = Math.cos(a), s = Math.sin(a), f = Math.min(DIE / Math.max(0.01, Math.abs(c)), Math.min(DIE_Z, w.GA[24] + 0.1) / Math.max(0.01, Math.abs(s)));
      const sp = (5 + 19 * this._r() ** 1.5) * (0.5 + 0.6 * e), up = this._r() < 0.25 ? 2 + 6 * this._r() : (this._r() - 0.25) * 3.2;
      this._spark([c * f, top - 0.06 - 0.25 * this._r(), s * f], [c * sp, up * (0.6 + 0.5 * e), s * sp], 0.45 + 0.9 * this._r(), 0.85 + 0.25 * this._r(), 0.55 + 0.9 * this._r() ** 3);
    }
    for (let i = 0; i < 10 + 26 * e; i++) { // scale: heavier, redder
      const a = this._r() * 6.283, sp = 1.5 + 5 * this._r();
      this._spark([Math.cos(a) * 1.1, top - 0.5 * this._r(), Math.sin(a) * 1.0], [Math.cos(a) * sp, 1 + 4 * this._r(), Math.sin(a) * sp], 1.0 + 0.8 * this._r(), 0.55 + 0.15 * this._r(), 1.9 + 1.2 * this._r());
    }
    for (let i = 0; i < 16 * e; i++) { // the water jumps
      const a = this._r() * 6.283, r = 2.4 + 2.8 * this._r();
      this.sparks.length < MAX_SPARK && this.sparks.push({ p: [Math.cos(a) * r, 0.05, Math.sin(a) * r], v: [Math.cos(a) * 0.7, 2.2 + 2.6 * this._r() * e, Math.sin(a) * 0.7], tb: 9, vb: 0, t: 0, life: 0.42, heat: -1, size: 1.1, seed: this._r() });
    }
    if (this.shake > 0.5) for (let i = 0; i < 3; i++) this._puff([(this._r() - 0.5) * 2.5, top + 0.1, 0.9 + 0.5 * this._r()], [(this._r() - 0.5) * 3, 1.2, 1.2 * this._r()], 0.5, 1.5, 0.10 * e, 1.1);
  }

  _clap(k) {
    for (let s = 0; s < 2; s++) {
      const J = this.jaws[s], d = s ? -1 : 1;
      J.t = 0;
      const X = (this.ends[s] + 0.1) * d;
      for (let i = 0; i < 26 + 34 * k; i++) { // one flat fan at each face
        const a = (i / (26 + 34 * k) - 0.5) * 2.9 + 0.05 * (this._r() - 0.5), sp = (5 + 8 * this._r()) * (0.6 + 0.5 * k);
        this._spark([X, this.jawY + 0.25 * Math.cos(a), this.jawZ + 0.6 * Math.sin(a) + 0.2], [d * (0.3 + 0.8 * this._r()), Math.cos(a) * sp * 0.85, Math.sin(a) * sp], 0.28 + 0.3 * this._r(), 1.25, 0.8, 0.03);
      }
      for (let i = 0; i < 9; i++) { // steam let go under pressure: a jet, thinning as it slows
        const q = (i + this._r()) / 9, v = 2 + 15 * q;
        this._puff([d * (this.ends[s] + 0.9), this.jawY + 0.55, this.jawZ + 0.4], [d * v * (0.35 + 0.12 * this._r()), v * (0.75 + 0.15 * this._r()), v * (0.22 + 0.12 * this._r())], 0.14 + 0.10 * q, 0.7 + 0.5 * this._r(), 0.30 * k, 1.5 + 1.3 * q);
      }
    }
  }

  _skitter(k) {
    for (let i = 0; i < 4 + 5 * k; i++) {
      const c = this.view || { cam: [0, 3, 8], fwd: [0, 0, -1], right: [1, 0, 0] }, d = 4.2 + 3.5 * this._r(), x = (this._r() - 0.5) * 7.5, f = norm([c.fwd[0], 0, c.fwd[2]]);
      const p = [c.cam[0] + f[0] * d + c.right[0] * x, 0.08, c.cam[2] + f[2] * d + c.right[2] * x], a = this._r() * 6.283, sp = 2 + 4 * this._r();
      this._spark(p, [Math.cos(a) * sp, 1.6 + 2.4 * this._r(), Math.sin(a) * sp], 0.5 + 0.45 * this._r(), 1.15, 1.25, 0);
    }
  }

  _puff(p, v, r, life, a, grow) {
    if (this.puffs.length >= MAX_PUFF) this.puffs.shift();
    this.puffs.push({ p, v, r, life, a, grow, t: 0, seed: this._r() });
  }

  _age(dt) {
    let n = 0;
    for (const s of this.sparks) { s.t += dt; if (s.t < s.life) this.sparks[n++] = s; }
    this.sparks.length = n;
    n = 0;
    const q = Math.exp(-dt * 2.6);
    for (const b of this.puffs) {
      b.t += dt;
      for (let i = 0; i < 3; i++) { b.p[i] += b.v[i] * dt; b.v[i] *= q; }
      b.v[1] += 0.9 * dt; b.r += b.grow * dt * Math.exp(-b.t * 1.2);
      if (b.t < b.life) this.puffs[n++] = b;
    }
    this.puffs.length = n;
    // always a little steam about, and an ember now and then
    this.wisp += dt;
    if (this.wisp > 0.55) {
      this.wisp = 0;
      const s = this._r() < 0.5 ? -1 : 1;
      this._puff([s * (1.4 + 0.5 * this._r()), 6.0, 0.9], [s * 0.3, 0.5, 0.2], 0.35, 3.4, 0.035, 0.6);
      this._puff([s * (3 + 4 * this._r()), 0.3, -1 + 4 * this._r()], [0.2, 0.35, 0], 0.7, 4.2, 0.035, 0.6);
      if (this.work.come >= 1) this._spark([(this._r() - 0.5) * 1.6, ANVIL + this.work.cy, this.work.A[24]], [(this._r() - 0.5) * 2, 1.5 + this._r(), 1.2 + this._r()], 1.0, 0.7, 0.8);
    }
  }

  /** Two ends and a half width, kind, light and cover for each. */
  _sprites() {
    const D = this.sprData, A = [0, 0, 0], B = [0, 0, 0], w = this.work, glow = hot(w.temp);
    let n = 0;
    const put = (a, b, r, kind, c0, c1, c2, cover) => { if (n >= MAX_SPR) return; const o = n++ * 12; D[o] = a[0]; D[o + 1] = a[1]; D[o + 2] = a[2]; D[o + 3] = r; D[o + 4] = b[0]; D[o + 5] = b[1]; D[o + 6] = b[2]; D[o + 7] = kind; D[o + 8] = c0; D[o + 9] = c1; D[o + 10] = c2; D[o + 11] = cover; };
    for (const b of this.puffs) {
      const u = b.t / b.life, a = b.a * sstep(0, 0.08, u) * (1 - u) ** 1.3, r2 = b.p[0] ** 2 + (b.p[1] - 3) ** 2 + (b.p[2] - 0.5) ** 2, l = 2.2 / (2.5 + r2);
      put(b.p, b.p, b.r, 1 + Math.floor(b.seed * 9) + u * 0.98, a * (0.16 + l * glow[0]), a * (0.20 + l * glow[1] * 1.2), a * (0.27 + l * glow[2] * 1.3), a * 0.75);
    }
    const f = this.flash; // steel squirted out along the edges of the die
    if (f > 0.05) for (const [x0, z0, x1, z1] of [[-0.8, 1.25, 0.8, 1.25], [1.1, -0.8, 1.1, 1.0], [-1.1, -0.8, -1.1, 1.0]]) {
      const y = ANVIL + w.top - 0.04; A[0] = x0; B[0] = x1; A[1] = B[1] = y; A[2] = z0; B[2] = z1;
      put(A, B, 0.16 + 0.30 * f, -1, 3.0 * f, 1.5 * f, 0.38 * f, 0);
    }
    for (const s of this.sparks) {
      if (s.t <= 0) continue;
      const u = s.t / s.life, long = s.heat < 0 ? 0.03 : 0.022 + 0.030 * s.seed;
      this._at(s, s.t, B); this._at(s, Math.max(0, s.t - long), A);
      if (s.t > s.tb && s.t - long < s.tb) this._at(s, s.tb, A);
      if (s.heat < 0) { const e = 0.5 * (1 - u); put(A, B, 0.020, 0, e * (0.25 + 0.3 * glow[0]), e * (0.3 + 0.3 * glow[1]), e * 0.42, 0); continue; }
      const h = s.heat * (1 - 0.55 * u), c = hot(h), e = 2.1 * (1 - u) ** 0.7 * (0.8 + 0.2 * Math.sin(s.t * 90 + s.seed * 50));
      put(A, B, 0.025 * s.size, 0, c[0] * e, c[1] * e, c[2] * e, 0);
    }
    return n;
  }

  // ---- what the shaders need

  _workUniforms(w, gone) {
    const S = gone ? (this.secB ||= new Float32Array(N * 4)) : (this.secA ||= new Float32Array(N * 4));
    const side = Math.round(w.roll / (Math.PI / 2)) & 1; // whichever half size now lies level is the one that bulges
    for (let i = 0; i < N; i++) {
      const s = (i / (N - 1) - 0.5) * w.L + w.feed, u = gone ? 0 : Math.exp(-s * s * 0.55) * this.squash;
      S[i * 4] = w.A[i] * (side ? 1 : 1 - u); S[i * 4 + 1] = w.B[i] * (side ? 1 - u : 1); S[i * 4 + 2] = w.heat[i]; S[i * 4 + 3] = w.bare[i];
    }
    const k = w.bent * 2 * Math.PI / w.L, R = k > 1e-3 ? 1 / k : 0;
    let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], from = [0, 0, 0], to = [0, ANVIL, w.zoff];
    if (gone) {
      const t = gone.ring ? gone.tilt : gone.turn, c = Math.cos(t), s = Math.sin(t), cz = Math.cos(gone.turn), sz = Math.sin(gone.turn);
      // columns: where x, y and z go
      M = gone.ring ? [cz, sz, 0, 0, c, s, sz * s, -cz * s, c] : [1, 0, 0, 0, c, s, 0, -s, c];
      if (gone.ring) { const a = [cz, 0, -sz], b = [0, 1, 0], d = [sz, 0, cz], tip = (v) => [v[0], v[1] * c + v[2] * -s, v[1] * s + v[2] * c]; M = [...tip(a), ...tip(b), ...tip(d)]; }
      from = [0, w.cy, gone.ring ? R : 0]; to = [gone.x, gone.y, gone.z];
    }
    return { uSec: S, uLen: w.L, uFeed: w.feed, uBend: k, uRoll: w.roll, uCy: w.cy, uRound: this._round(w), uRing: sstep(0.86, 0.98, w.p), uRough: mix(1, 0.25, sstep(0, 0.8, w.p)),
      uM: new Float32Array(M), uFrom: from, uTo: to, uTemp: w.temp, uHotAt: this.hotAt, uHotK: gone ? 0 : this.hotK };
  }

  _view(dt, aspect) {
    const tall = sstep(1.35, 0.62, aspect), S = SHOTS[Math.max(0, this.shot)], w = this.work, T = this.shotT, fl = this.flip;
    // a slow walk round, with a little push in, and a kick back from each blow
    const az = fl * (mix(S.az, S.ta ?? S.az * 0.8, tall) + 0.16 * Math.sin(T * 0.16) * (S.az > 0 ? -1 : 1)), el = S.el + 0.025 * Math.sin(this.time * 0.23), d = S.d * mix(1, S.tall, tall) * (1 - 0.05 * sstep(0, 7, T)) + 0.24 * this.shake;
    const sh = 0.035 * this.shake, t = this.time, at = [S.at[0] * fl, S.at[1] + sh * Math.sin(t * 71) + mix(0, 0.25, tall), S.at[2]];
    const cam = [at[0] + Math.sin(az) * Math.cos(el) * d + sh * Math.sin(t * 59 + 1), Math.max(0.7, at[1] + Math.sin(el) * d), at[2] + Math.cos(az) * Math.cos(el) * d];
    const fwd = norm([at[0] - cam[0], at[1] - cam[1], at[2] - cam[2]]), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
    const ty = mix(0.46, 0.60, tall), tan = [ty * aspect, ty];
    this.view = { cam, fwd, right, up, tan };
    const uvOf = (p) => { const v = p.map((x, i) => x - cam[i]), q = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], z = Math.max(0.5, q(fwd)); return [0.5 + 0.5 * q(right) / z / tan[0], 0.5 + 0.5 * q(up) / z / tan[1]]; };

    // the work as four lamps along its line
    const Lt = new Float32Array(LIGHTS * 4), Lc = new Float32Array(LIGHTS * 3), glow = hot(w.temp * 0.95 + 0.02), size = (w.A[24] + w.B[24]) * w.L * 0.5;
    [0.10, 0.37, 0.63, 0.90].forEach((u, i) => {
      const j = Math.round(u * (N - 1));
      Lt.set([this.cx[j], ANVIL + w.cy + 0.15, this.cz[j] + w.zoff, 0.6], i * 4);
      Lc.set(glow.map((c) => c * size * 0.55), i * 3);
    });
    const f = this.flash;
    Lt.set([0, ANVIL + w.top + 0.1, DIE_Z + 0.5, 0.7], 16); Lc.set([15 * f, 7.2 * f, 1.7 * f], 12);
    Lt.set([FURN[0], FURN[1], FURN[2] + 1.9, 2.0], 20); Lc.set([78, 25, 4.6].map((c) => c * this.door), 15);
    if (this.gone) { const g = this.gone, c = hot(g.w.temp); Lt.set([g.x, g.y, g.z, 1.5], 24); Lc.set(c.map((v) => v * 8 * sstep(4, 2.5, g.t)), 18); } else Lt.set([0, 50, 0, 1], 24);
    const open = 2.25 * this.door, tb = this.table, ry = this.ham.y;
    const notes = [0, 1, 2, 3].flatMap((i) => { const q = this.notes[i]; return q ? [q.a, q.reach, q.k, q.side] : [9, 0, 0, 0]; });
    const rips = [0, 1, 2].flatMap((i) => this.rips[i] || [9, 0]);
    return {
      uCam: cam, uRight: right, uUp: up, uFwd: fwd, uTan: tan, uTime: this.time, uNoise: this.noise, uCell: this.cell,
      uLt: Lt, uLc: Lc,
      uBc: [0, 1.05, 0, 0, ry + 2.3, 0, 4.9, 3.7, -2.6, -4.9, 3.7, -2.6, 0, tb - 0.2, 3.95], uBh: [1.55, 1.0, 1.35, 1.1, 2.2, 0.95, 0.75, 3.7, 0.6, 0.75, 3.7, 0.6, 2.3, 0.16, 2.3],
      uG: [0, 0, 0, 0, ry, 0, this.jaws[0].x, this.jawY, this.jawZ, -this.jaws[1].x, this.jawY, this.jawZ, -open, 0, 0, open, 0, 0, 0, 0, this.jawZ, 0, tb, 0],
      uDoor: this.door, uNote: notes, uRip: rips, uHeat: uvOf([0, ANVIL + w.cy, 0]), uTemp: w.temp,
      uSeat: [w.L / (2 * Math.PI), (w.A[0] + w.A[N >> 1]) / 2, tb, this.gone ? 0 : sstep(0.9, 1, w.bent) * sstep(ANVIL - 0.25, ANVIL - 0.03, tb)],
    };
  }
}
