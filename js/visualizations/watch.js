/**
 * Movement: inside a mechanical watch with its face taken off. Four
 * decks of meshing wheels hang one under another in a deep case.
 *
 *   kick    the train jumps on a tooth, and a shock runs out from the balance
 *           that throws each wheel up its shaft
 *   bass    wheels climb their shafts and the decks draw apart; the note picks
 *           which wheels climb most (low: the big ones). It shakes the picture
 *           too: a low rumble while it is held, a shove on each note and kick
 *   snare   two hammers strike the gong and a glint runs over every bevel
 *   hats    small star wheels tick, fine sparkle in the brushed steel
 *   melody  a shaft of rubies lights up through all the decks, its place round
 *           the watch set by the height of the note, and tints the metal by it
 *   drop    the whole movement flies apart, and the next kick slams it shut
 */
import { GLKit } from '../lib/glhost.js?v=16';
import { PHONE } from '../lib/stage.js?v=16';

const TAU = Math.PI * 2, BUDGET = 1.5e6;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PARTS = 90, MATS = 8, JEWELS = 32;
const DECK = [0, -2.7, -5.4, -8.2], FLOOR = -12.5, RIM = 10.4;
const GYRO = [3.1, -3.4], GR = 3.25;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
const VERT_COMMON = `
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aL; layout(location = 3) in vec3 aM;
uniform vec4 uT[${PARTS}]; uniform mat3 uR[${MATS}]; uniform vec3 uO[${MATS}]; uniform float uSwing;
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
void place(out vec3 P, out vec3 N) {
  int i = int(aM.x + 0.5); vec3 p = aP; N = aN;
  if (aM.y > 7.5 && aM.y < 8.5) { float a = -uSwing * smoothstep(0.25, 1.55, length(p.xy)); p.xy = rot(p.xy, a); N.xy = rot(N.xy, a); }
  if (i >= ${PARTS}) { i -= ${PARTS}; P = uR[i] * p + uO[i]; N = uR[i] * N; }
  else { vec4 t = uT[i]; P = vec3(rot(p.xy, t.w), p.z) + t.xyz; N.xy = rot(N.xy, t.w); }
}`;
const LIGHT = `uniform vec3 uLr, uLu, uLd; vec3 toLight(vec3 p) { return vec3(dot(p, uLr) / 13.5, dot(p, uLu) / 13.5, dot(p, uLd) / 18.0) * 0.5 + 0.5; }`;
const SHADOW_VERT = `${HEAD}${VERT_COMMON}${LIGHT}
void main() { vec3 P, N; place(P, N); gl_Position = vec4(toLight(P) * 2.0 - 1.0, 1.0); }`;
const SHADOW_FRAG = `${HEAD}void main() {}`;
const VERT = `${HEAD}${VERT_COMMON}
uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan, uShift; out vec3 vP, vN; out vec2 vL; flat out vec3 vM; flat out mat3 vB;
void main() {
  vec3 N; place(vP, N); vN = N; vL = aL; vM = aM;
  int i = int(aM.x + 0.5);
  if (i >= ${PARTS}) { vB = uR[i - ${PARTS}]; } else { float a = uT[i].w, c = cos(a), s = sin(a); vB = mat3(c, s, 0, -s, c, 0, 0, 0, 1); }
  vec3 d = vP - uCam; float z = dot(d, uFwd);
  gl_Position = vec4(dot(d, uRight) / uTan.x, dot(d, uUp) / uTan.y, z * 1.0067 - 0.6, z);
  gl_Position.xy += uShift * z;
}`;
const FRAG = `${HEAD}${LIGHT}
in vec3 vP, vN; in vec2 vL; flat in vec3 vM; flat in mat3 vB; out vec4 o;
uniform vec3 uCam; uniform sampler2D uNoise; uniform sampler2DShadow uShadow; uniform float uEnv, uSnare, uHat, uTime, uBass; uniform float uJ[${JEWELS}]; uniform vec4 uLamp[4];
float box(vec3 d, vec3 c, vec3 u, vec2 s, float r) {
  float k = dot(d, c); if (k < 0.04) return 0.0;
  vec3 v = cross(c, u); vec2 p = abs(vec2(dot(d, u), dot(d, v)) / k), e = 1.0 - smoothstep(s - r - 0.02, s + r + 0.02, p);
  return e.x * e.y * s.x * s.y / ((s.x + r * 0.6) * (s.y + r * 0.6));
}
// a dark studio with a few softboxes, all turning slowly
vec3 env(vec3 d, float r) {
  float c0 = cos(uEnv), s0 = sin(uEnv); vec3 q = vec3(d.x * c0 - d.y * s0, d.x * s0 + d.y * c0, d.z);
  vec3 c = mix(vec3(0.030, 0.022, 0.018), vec3(0.075, 0.090, 0.125), smoothstep(-0.1, 1.0, q.z));
  c += vec3(0.82, 0.93, 1.12) * 2.9 * box(q, normalize(vec3(-0.55, 0.35, 0.95)), normalize(vec3(0.5, 0.86, 0.0)), vec2(0.60, 0.26), r);
  c += vec3(1.20, 0.86, 0.56) * 3.0 * box(q, normalize(vec3(0.95, -0.25, 0.55)), normalize(vec3(0.25, 0.97, 0.0)), vec2(0.90, 0.13), r);
  c += vec3(1.05, 1.00, 0.95) * (2.4 + 9.0 * uSnare) * box(q, normalize(vec3(0.05, 0.95, 0.55)), vec3(1, 0, 0), vec2(1.10, 0.05 + 0.05 * uSnare), r);
  c += vec3(0.70, 0.80, 1.00) * 1.5 * box(q, normalize(vec3(-0.35, -0.95, 0.42)), normalize(vec3(0.95, -0.35, 0.0)), vec2(0.60, 0.08), r);
  // level with the wheels one sees other brass, in shade
  return mix(vec3(0.085, 0.047, 0.020) * (0.6 + 0.8 * r), c, smoothstep(-0.08, 0.30, q.z));
}
float shade(vec3 P, vec3 N) {
  vec3 s = toLight(P + N * 0.05); s.z -= 0.0012; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.5) return 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, w = 0.0;
  for (int i = 0; i < 8; i++) { float f = float(i), r = sqrt((f + 0.5) / 8.0) * 0.0062; w += texture(uShadow, s + vec3(cos(a + f * 2.4) * r, sin(a + f * 2.4) * r, 0.0)); }
  return w / 8.0;
}
void main() {
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N = normalize(vN); int m = int(vM.y + 0.5);
  vec3 f0 = vec3(0.80, 0.78, 0.74), T = vec3(0), add = vec3(0); float r = 0.06, sp = 0.0, dim = 1.0; vec2 L = vL; float R = length(L);
  const vec3 GOLD = vec3(1.00, 0.70, 0.33), ROSE = vec3(0.98, 0.58, 0.40), STEEL = vec3(0.52, 0.54, 0.58), NICKEL = vec3(0.60, 0.58, 0.55);
  vec3 rad = R > 1e-3 ? normalize(vB * vec3(L / R, 0.0)) : vec3(1, 0, 0);
  vec4 wear = texture(uNoise, L * 0.13 + vM.x * 0.37);
  if (m == 0 || m == 1 || m == 9) {         // turned wheels: grain in circles
    f0 = m == 0 ? GOLD : m == 1 ? STEEL : ROSE;
    float g = texture(uNoise, vec2(R * 2.3, 0.13 + vM.x * 0.11)).y + 0.6 * texture(uNoise, vec2(R * 7.1, atan(L.y, L.x) * 0.16)).x - 0.8;
    T = rad; sp = 0.115; r = 0.10; N = normalize(N + rad * g * 0.10); f0 *= 0.86 + 0.28 * g;
  } else if (m == 2) {                      // bridges: Geneva stripes
    float w = 0.62, x = L.x / w, b = fract(x) - 0.5; T = vB * vec3(1, 0, 0); f0 = NICKEL;
    float g = texture(uNoise, vec2(L.x * 3.1, L.y * 0.16 + b * b * 0.5)).y - 0.5;
    N = normalize(N + T * (b * 0.46 + g * 0.09)); sp = 0.05; r = 0.12; dim = 1.0 - 0.35 * smoothstep(0.44, 0.5, abs(b));
  } else if (m == 3) { f0 = STEEL * 1.12; r = 0.03; }
  else if (m == 7) { f0 = GOLD * 1.05; r = 0.03; }
  else if (m == 4) {                        // ruby
    float F = 0.05 + 0.95 * pow(1.0 - max(dot(N, -V), 0.0), 5.0), j = uJ[int(vM.z + 0.5)];
    vec3 inside = vec3(0.34, 0.006, 0.022) * (0.35 + 1.6 * smoothstep(0.02, 0.30, R) * (0.4 + 0.6 * max(dot(N, uLd) * -1.0, 0.0)));
    vec3 c = inside * (0.4 + 0.8 * shade(vP, N)) + env(reflect(V, N), 0.02) * F + vec3(3.4, 0.035, 0.06) * j * (0.5 + 1.1 * exp(-R * 6.0));
    o = vec4(c, dist); return;
  } else if (m == 5) {                      // heat-blued screws with a slot
    f0 = mix(vec3(0.05, 0.13, 0.52), vec3(0.16, 0.10, 0.45), wear.x); r = 0.05; T = rad; sp = 0.04;
    dim = mix(0.05, 1.0, smoothstep(0.030, 0.045, abs(L.x))) ;
  } else if (m == 8) { f0 = vec3(0.10, 0.20, 0.62); r = 0.08; }
  else if (m == 6) {                        // the floor: overlapping polished spots
    vec2 q = L / 0.62; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = fract(q) - 0.5; float d = length(c);
    T = d > 1e-3 ? vec3(c / d, 0.0) : vec3(1, 0, 0); sp = 0.16; r = 0.14; f0 = NICKEL * 0.55; N = normalize(N + T * 0.07 * sin(d * 60.0)); dim = 0.5 + 0.5 * smoothstep(0.56, 0.42, d);
  } else if (m == 10) { f0 = vec3(0.13, 0.135, 0.15); r = 0.09; }
  r += 0.05 * smoothstep(0.55, 0.8, wear.w); f0 *= 1.0 - 0.18 * smoothstep(0.50, 0.75, wear.y);
  float sh = shade(vP, normalize(vN));
  vec3 c = vec3(0); float w = 0.0;
  for (int i = -2; i <= 2; i++) {           // brushed metal smears what it mirrors across the grain
    if (sp == 0.0 && i != 0) continue;
    float k = float(i) / 2.0, q = exp(-k * k * 1.6); c += env(reflect(V, normalize(N + T * k * sp * 1.6)), r + sp * 0.5) * q; w += q;
  }
  c /= w;
  vec3 H = normalize(-uLd - V); float nh = max(dot(N, H), 0.0), th = dot(T, H);
  float a2 = r + 0.10, key = exp(-(1.0 - nh) / (a2 * a2)) * (sp > 0.0 ? exp(-max(th * th - sp * sp * 2.0, 0.0) * 8.0) : 1.0);
  float nl = max(dot(N, -uLd), 0.0), F = pow(1.0 - max(dot(N, -V), 0.0), 5.0);
  c = c * mix(0.42, 1.0, sh) + vec3(1.25, 1.10, 0.92) * sh * nl * (0.09 + 1.5 * key);
  c *= mix(f0 * f0 * 0.35 + f0 * 0.65, vec3(1.0), F * 0.7) * dim;
  // fine sparkle in the grain, on the hats
  if (uHat > 0.02 && sp > 0.0) { float g = texture(uNoise, L * 1.9 + floor(uTime * 24.0) * 0.137).y; c += f0 * uHat * 9.0 * smoothstep(0.90, 1.0, g) * sh; }
  for (int i = 0; i < 4; i++) { vec3 q = uLamp[i].xyz - vP; float d = dot(q, q); q *= inversesqrt(d); c += f0 * vec3(1.0, 0.09, 0.12) * uLamp[i].w * (0.25 + max(dot(N, q), 0.0) + 1.5 * pow(max(dot(reflect(V, N), q), 0.0), 12.0)) * 9.0 / (0.6 + d); }
  // the deep end of the case is darker, and warm when the bass opens it
  float deep = smoothstep(0.5, ${FLOOR.toFixed(1)}, vP.z);
  c *= mix(vec3(1.0), vec3(0.30, 0.25, 0.24), deep);
  c += f0 * vec3(1.0, 0.42, 0.13) * uBass * 0.55 * smoothstep(0.02, 0.45, deep) * (1.0 - 0.75 * N.z);
  o = vec4(c, dist);
}`;
const QUAD_IN = `${HEAD}in vec2 vUv; out vec4 o; uniform sampler2D uTex, uAo, uBlur; uniform vec2 uRes, uTan; uniform float uFocus, uAper, uTime;`;
// contact shade: how much a point lies below the average of pairs around it
const AO_FRAG = `${QUAD_IN}
void main() {
  float d = texture(uTex, vUv).a, a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, s = 0.0;
  for (int i = 0; i < 9; i++) {
    float f = float(i), r = (f + 0.6) / 9.0; vec2 q = vec2(cos(a + f * 2.4), sin(a + f * 2.4)) * r * 0.55 / (d * uTan);
    float x = d - texture(uTex, vUv + q).a, y = d - texture(uTex, vUv - q).a, h = (x + y) * 0.5 / (0.5 * r + 0.05);
    s += clamp(h, 0.0, 1.0) * (1.0 - smoothstep(0.8, 3.0, max(x, y)));
  }
  o = vec4(1.0 - 0.85 * clamp(s / 9.0 * 1.7, 0.0, 1.0));
}`;
const COC = `float coc(float d) { return clamp((1.0 / uFocus - 1.0 / d) * uAper * uFocus, -1.0, 1.0); }`;
const PRE_FRAG = `${QUAD_IN}${COC}
void main() { vec4 t = texture(uTex, vUv); vec2 p = 1.0 / vec2(textureSize(uAo, 0)); float a = 0.0; for (int i = 0; i < 4; i++) a += texture(uAo, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * p).r * 0.25; o = vec4(min(t.rgb, 14.0) * a, coc(t.a)); }`;
const BLUR_FRAG = `${QUAD_IN}
void main() {
  vec4 c = texture(uTex, vUv); vec3 s = c.rgb; float w = 1.0, big = abs(c.a);
  for (int i = 1; i < ${PHONE ? 20 : 34}; i++) {
    float f = float(i), r = sqrt(f / ${PHONE ? '20.0' : '34.0'}), a = f * 2.39996; vec2 q = vec2(cos(a) * uRes.y / uRes.x, sin(a)) * r * 0.017;
    vec4 t = texture(uTex, vUv + q); float k = abs(t.a); if (t.a > c.a) k = min(k, abs(c.a));   // what lies behind does not spread over what is in front
    float m = smoothstep(r - 0.15, r + 0.10, k); s += t.rgb * m; w += m; if (t.a < 0.0) big = max(big, k * m);
  }
  o = vec4(s / w, big);
}`;
const POST_FRAG = `${QUAD_IN}${COC}
void main() {
  vec4 t = texture(uTex, vUv), b = texture(uBlur, vUv); vec2 p = 1.0 / vec2(textureSize(uAo, 0)); float a = 0.0;
  for (int i = 0; i < 4; i++) a += texture(uAo, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * p).r * 0.25;
  vec3 c = mix(t.rgb * a, b.rgb, smoothstep(0.10, 0.40, max(abs(coc(t.a)), b.a)));
  vec2 v = vUv - 0.5; c *= 1.0 - 0.9 * dot(v, v);
  c *= 1.15; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
const NOISE_FRAG = `${HEAD}in vec2 vUv; out vec4 o;
float h(ivec2 p, int per, int s) { p = ((p % per) + per) % per; uint x = uint(p.x + p.y * 733 + s * 9176) * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return float((x >> 22u) ^ x) / 4294967295.0; }
float n(vec2 p, int per, int s) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i, per, s), h(i + ivec2(1, 0), per, s), f.x), mix(h(i + ivec2(0, 1), per, s), h(i + ivec2(1, 1), per, s), f.x), f.y); }
float fb(vec2 u, int per, int s) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(u * float(per), per, s + i); per *= 2; a *= 0.5; } return v; }
void main() { o = vec4(fb(vUv, 6, 1), n(vUv * 256.0, 256, 9) * 0.6 + n(vUv * 128.0, 128, 5) * 0.4, fb(vUv, 20, 20), fb(vUv, 9, 33)); }`;

/** Builds the solid: quads with a part, a finish and a place on the surface. */
class Solid {
  constructor() { this.v = []; this.i = []; this.n = 0; }
  quad(p, n, l, part, mat, id = 0) {
    for (let k = 0; k < 4; k++) this.v.push(...p[k], ...n[k], ...l[k], part, mat, id);
    this.i.push(this.n, this.n + 1, this.n + 2, this.n, this.n + 2, this.n + 3); this.n += 4;
  }
  /** What lies between two lines, standing from z0 to z1, its edges bevelled. */
  band(A, B, { closed = true, z0 = 0, z1 = 0.28, bev = 0.05, part = 0, mat = 0, edge = 7, side = mat, sharp = false, a = true, b = true, under = false, o = [0, 0] }) {
    const n = A.length, m = closed ? n : n - 1, at = (P, i) => P[(i + n) % n];
    const seg = (P, i) => { const p = at(P, i), q = at(P, i + 1), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1e-6; return [dy / l, -dx / l]; };
    const nor = (P, i) => { const s = !closed && i === 0 ? seg(P, 0) : seg(P, i - 1), t = !closed && i >= n - 1 ? s : seg(P, i), x = s[0] + t[0], y = s[1] + t[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const inn = (P, i, s, d) => { const p = at(P, i), q = nor(P, i); return [p[0] - q[0] * s * d, p[1] - q[1] * s * d]; };
    const L = (p) => [p[0] - o[0], p[1] - o[1]], up = [0, 0, 1];
    for (let i = 0; i < m; i++) {
      const A0 = a ? inn(A, i, -1, bev) : at(A, i), A1 = a ? inn(A, i + 1, -1, bev) : at(A, i + 1), B0 = b ? inn(B, i, 1, bev) : at(B, i), B1 = b ? inn(B, i + 1, 1, bev) : at(B, i + 1);
      const f = [A0, B0, B1, A1]; this.quad(f.map((p) => [...p, z1]), [up, up, up, up], f.map(L), part, mat);
      if (under) { const g = [at(A, i), at(B, i), at(B, i + 1), at(A, i + 1)]; this.quad(g.map((p) => [...p, z0]), g.map(() => [0, 0, -1]), g.map(L), part, mat); }
      for (const [P, s, use, I0, I1] of [[B, 1, b, B0, B1], [A, -1, a, A0, A1]]) {
        if (!use) continue;
        const p = at(P, i), q = at(P, i + 1), g = seg(P, i), n0 = sharp && s > 0 ? g : nor(P, i), n1 = sharp && s > 0 ? g : nor(P, i + 1), k = Math.SQRT1_2;
        const s0 = [n0[0] * s, n0[1] * s, 0], s1 = [n1[0] * s, n1[1] * s, 0], e0 = [s0[0] * k, s0[1] * k, k], e1 = [s1[0] * k, s1[1] * k, k], zb = z1 - bev;
        this.quad([[...I0, z1], [...p, zb], [...q, zb], [...I1, z1]], [e0, e0, e1, e1], [I0, p, q, I1].map(L), part, edge);
        this.quad([[...p, zb], [...p, z0], [...q, z0], [...q, zb]], [s0, s0, s1, s1], [p, p, q, q].map(L), part, side);
      }
    }
  }
  /** Turned on a lathe; profile: [radius, height] from the middle outwards. */
  lathe(x, y, prof, { seg = 24, part = 0, mat = 3, id = 0, turn = 0, z = 0 }) {
    if (PHONE) seg = Math.max(10, Math.round(seg * 0.6));
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, z0] = prof[j], [r1, z1] = prof[j + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z0 - z1) / l, nz = (r1 - r0) / l;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU, c = [[r0, z0, a], [r1, z1, a], [r1, z1, b], [r0, z0, b]];
        this.quad(c.map(([r, h, t]) => [x + r * Math.cos(t), y + r * Math.sin(t), z + h]), c.map(([, , t]) => [nr * Math.cos(t), nr * Math.sin(t), nz]), c.map(([r, , t]) => [r * Math.cos(t + turn), r * Math.sin(t + turn)]), part, Array.isArray(mat) ? mat[j] : mat, id);
      }
    }
  }
}
const ring = (r, n, f = null) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = f ? f(a) : r; return [q * Math.cos(a), q * Math.sin(a)]; });

export class Movement {
  constructor() {
    this.name = 'Movement'; this.fx = { bloom: 0.24, threshold: 0.62, knee: 0.25, vignette: 0.18, grain: 0, sharpen: 0 };
    this.stones = []; this._layout(); this._clear();
  }

  warm() {
    this.k ||= new GLKit(); const k = this.k; if (!k.ok) return;
    this.pMain ||= k.program(FRAG, VERT); this.pShadow ||= k.program(SHADOW_FRAG, SHADOW_VERT); this.pNoise ||= k.program(NOISE_FRAG);
    this.pAo ||= k.program(AO_FRAG); this.pPre ||= k.program(PRE_FRAG); this.pBlur ||= k.program(BLUR_FRAG); this.pPost ||= k.program(POST_FRAG);
  }

  _clear() {
    this.time = 0; this.wound = 0; this.turnV = 0; this.goal = 0; this.spread = 1; this.spreadV = 0; this.apart = 0;
    this.a = [0.5, 0.8, 0]; this.gz = 0; this.gv = 0; this.swingT = 0; this.swingA = 1.2; this.hit = [9, 9]; this.side = 0; this.tick = 0; this.tickGoal = 0;
    this.waves = []; this.jl = new Float32Array(JEWELS); this.env = 0.4; this.shotT = 0; this.shot = 0; this.bass = 0; this.bp = 0; this.noteT = -9; this.bavg = 0; this.turnOf = 0; this.sh = [0, 0, 0, 0]; this.sv = [0, 0, 0, 0]; this.lamp = new Float32Array(16); this.lampN = 0; this.lamps = []; this.apartT = 99;
    for (const g of this.gears) { g.z = 0; g.v = 0; }
  }

  /** Fill each deck with wheels that truly mesh: every one is driven by another. */
  _layout() {
    let s = 20; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; this.rnd = rnd;
    const G = this.gears = [];
    DECK.forEach((_, d) => {
      const block = d < 2 ? [[...GYRO, GR + 0.25]] : [];
      const mine = [], fits = (x, y, r, skip) => Math.hypot(x, y) + r < RIM - 0.9 && block.every((b) => Math.hypot(x - b[0], y - b[1]) > r + b[2]) && mine.every((g) => g === skip || Math.hypot(x - g.x, y - g.y) > r + g.r + 0.28);
      const add = (x, y, n, from, phi) => {
        const q = from ? from.n / n : 0;
        mine.push({ d, x, y, n, r: n * 0.05, rate: from ? -from.rate * q : 0.5, phase: from ? phi * (1 + q) + Math.PI - Math.PI / n - from.phase * q : 0, mat: [0, 0, 9, 1][Math.floor(rnd() * 4)], style: Math.floor(rnd() * 3), from });
      };
      const at = [[-4.6, 2.6], [3.2, 2.8], [-1.5, -2.2], [1.0, 1.4]][d]; add(at[0], at[1], [76, 70, 84, 90][d]);
      for (let tries = 0; tries < 5000 && mine.length < 13; tries++) {
        const g = mine[Math.floor(rnd() * mine.length)], n = Math.round(tries < 900 ? mix(38, 66, rnd()) : mix(16, 36, rnd())), phi = rnd() * TAU, D = (g.n + n) * 0.05;
        const x = g.x + D * Math.cos(phi), y = g.y + D * Math.sin(phi);
        if (fits(x, y, n * 0.05, g)) add(x, y, n, g, phi);
      }
      G.push(...mine);
    });
    DECK.forEach((_, d) => G.filter((g) => g.d === d).forEach((g, i) => { g.cap = d < 3 && g.r > 1.55 && i % 3 === 1; g.top = g.cap ? 0.78 : d ? 1.45 : 1.9; }));
    G.forEach((g, i) => { g.part = 1 + DECK.length + i; g.key = clamp((g.r - 0.8) / 3); g.dist = Math.hypot(g.x - GYRO[0], g.y - GYRO[1], DECK[g.d] * 0.6); });
    this.free = 1 + DECK.length + G.length;
    // three wheels stand upright on the rims of the largest top wheels
    this.stand = G.filter((g) => g.d === 0 && !g.cap).sort((a, b) => b.r - a.r).slice(0, 3).map((g, i) => { const t = Math.atan2(g.y, g.x) + [0.5, -0.7, 0.9][i]; return { g, t, n: [30, 24, 26][i] }; });
  }

  _geometry() {
    const S = new Solid(), rnd = this.rnd, lite = PHONE ? 0.5 : 1;
    const gear = (part, n, { z = 0, h = 0.28, mat = 0, style = 0, edge = mat === 1 ? 3 : 7 }) => {
      const r = n * 0.05, tip = r + 0.088, root = r - 0.115, T = [], I = [], st = TAU / n, rim = r - Math.max(0.28, r * 0.15), sg = Math.max(20, Math.round(r * 18 * lite));
      for (let i = 0; i < n; i++) for (const [q, R] of PHONE ? [[-0.29, root], [-0.1, tip], [0.1, tip], [0.29, root]] : [[-0.29, root], [-0.19, r + 0.01], [-0.085, tip], [0.085, tip], [0.19, r + 0.01], [0.29, root]]) { const a = (i + q) * st; T.push([R * Math.cos(a), R * Math.sin(a)]); I.push([(root - 0.05) * Math.cos(a), (root - 0.05) * Math.sin(a)]); }
      S.band(I, T, { z0: z, z1: z + h, bev: 0.028, part, mat, edge, sharp: true, a: false });
      if (r < 1.0) { S.band(ring(0.1, 24), ring(root - 0.05, 24), { z0: z, z1: z + h, part, mat, edge, b: false, a: false }); return; }
      S.band(ring(rim, sg), ring(root - 0.05, sg), { z0: z, z1: z + h, bev: 0.055, part, mat, edge, b: false });
      const hub = Math.max(0.32, r * 0.2), arms = [5, 4, 6][style], bend = [0, 0.75, 0.0][style];
      S.band(ring(0.1, 28), ring(hub, 28), { z0: z, z1: z + h + 0.06, bev: 0.05, part, mat, edge, a: false });
      for (let j = 0; j < arms; j++) {
        const A = [], B = [], w = r * (style === 2 ? 0.045 : 0.07) + 0.03;
        const cut = PHONE ? 6 : 10;
        for (let i = 0; i <= cut; i++) {
          const u = i / cut, R = mix(hub - 0.06, rim + 0.06, u), a = (j / arms) * TAU + bend * u * u, f = w * (1 + 1.3 * Math.pow(Math.abs(2 * u - 1), 4)), x = Math.cos(a), y = Math.sin(a);
          A.push([R * x - f * y * -1, R * y - f * x]); B.push([R * x - f * y, R * y + f * x]);
        }
        S.band(B, A, { closed: false, z0: z + 0.02, z1: z + h - 0.02, bev: 0.045, part, mat, edge });
      }
    };
    const screw = (x, y, z, r, part) => { const t = rnd() * 6; S.lathe(x, y, [[0, 0.1], [r * 0.82, 0.1], [r, 0.04], [r, -0.1]], { seg: 20, part, mat: 5, turn: t, z }); S.lathe(x, y, [[r, 0], [r * 1.25, 0.0], [r * 1.4, 0.03]], { seg: 20, part, mat: 3, z }); };
    const sector = (x, y) => Math.min(JEWELS - 1, Math.floor(((Math.atan2(y, x) / TAU + 1) % 1) * JEWELS)); this.stones = []; this.lamps = [];
    const jewel = (x, y, z, r, part) => {
      r *= 1.3; if (part < 3) this.stones.push({ x, y, z, d: part - 1, id: sector(x, y) });
      S.lathe(x, y, [[0, 0.02], [r * 0.25, 0.0], [r * 0.35, 0.05], [r * 0.85, 0.06], [r, 0.0]], { seg: 22, part, mat: 4, id: sector(x, y), z });
      S.lathe(x, y, [[r, 0.02], [r * 1.12, 0.08], [r * 1.42, 0.08], [r * 1.55, 0.0]], { seg: 26, part, mat: 7, z });
    };
    /** A bridge along a line of points, as wide as `w` says. */
    const bridge = (P, w, o) => {
      const A = [], B = [], n = P.length;
      P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, f = w(i / (n - 1)); A.push([p[0] - (dy / l) * f, p[1] + (dx / l) * f]); B.push([p[0] + (dy / l) * f, p[1] - (dx / l) * f]); });
      S.band(A, B, { closed: false, mat: 2, edge: 3, side: 1, ...o });
    };
    // case and floor
    S.lathe(0, 0, [[0, FLOOR], [RIM, FLOOR]], { seg: 64, mat: 6 });
    S.lathe(0, 0, [[RIM, FLOOR], [RIM + 0.001, 1.0]].reverse().map(([r, z]) => [r, z]), { seg: 128, mat: 10 });
    S.lathe(0, 0, [[RIM, 1.0], [RIM + 0.15, 1.15], [RIM + 0.9, 1.15], [RIM + 1.15, 0.9], [RIM + 1.7, 0.3], [RIM + 1.9, -3]], { seg: 160, mat: [7, 10, 7, 10, 10] });
    // decks: a ring, arms to every shaft underneath, a few bridges above
    DECK.forEach((_, d) => {
      const part = 1 + d, mine = this.gears.filter((g) => g.d === d);
      S.band(ring(RIM - 0.62, 140), ring(RIM - 0.04, 140), { z0: -0.72, z1: -0.45, bev: 0.05, part, mat: 2, edge: 3, side: 1 });
      for (let i = 0; i < 12; i++) { const a = (i + 0.37 * d) / 12 * TAU; screw((RIM - 0.33) * Math.cos(a), (RIM - 0.33) * Math.sin(a), -0.44, 0.15, part); }
      const line = (x, y, bend, n = 22) => { const t = Math.atan2(y, x) + bend, a = [(RIM - 0.35) * Math.cos(t), (RIM - 0.35) * Math.sin(t)], m = [mix(a[0], x, 0.5) - (y - a[1]) * 0.18, mix(a[1], y, 0.5) + (x - a[0]) * 0.18], over = 0.42 / Math.max(1, Math.hypot(x - a[0], y - a[1])); return { a, P: Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * (1 + over), v = 1 - u; return [v * v * a[0] + 2 * u * v * m[0] + u * u * x, v * v * a[1] + 2 * u * v * m[1] + u * u * y]; }) }; };
      mine.forEach((g) => {
        const cap = g.cap, { P } = line(g.x, g.y, 0.25);
        const w = (u) => (0.20 + 0.22 * sstep(0.72, 0.9, u) + 0.16 * sstep(0.25, 0, u)) * Math.sqrt(clamp((1 - u) * 11)) + 0.004;
        bridge(P, w, { z0: -0.78, z1: -0.50, bev: 0.045, part, o: [g.x, g.y] });
        S.lathe(g.x, g.y, (g.cap || d ? [[0, 2.05], [0.05, 2.02], [0.075, 1.75], [0.12, 1.65], [0.12, -0.7]] : [[0, 3.05], [0.05, 3.02], [0.075, 2.8], [0.12, 2.7], [0.12, -0.7]]), { seg: 14, part, mat: 3 });
        if (!cap) { jewel(g.x, g.y, -0.49, 0.21, part); return; }
        const top = line(g.x, g.y, -0.42), e = top.a, k = top.P;
        bridge(k, (u) => (0.36 + 0.10 * sstep(0.7, 0.88, u) + 0.36 * sstep(0.35, 0.0, u)) * Math.sqrt(clamp((1 - u) * 12)) * Math.sqrt(clamp(u * 30 + 0.02)) + 0.004, { z0: 1.82, z1: 2.12, bev: 0.07, part, o: [g.x, g.y] });
        jewel(g.x, g.y, 2.13, 0.24, part);
        for (const [q, s] of [[1, 0.28], [2, -0.28]]) screw(k[q + 1][0] + s * 0.6 * (e[1] / RIM), k[q + 1][1] - s * 0.6 * (e[0] / RIM), 2.13, 0.17, part);
        S.lathe(k[2][0], k[2][1], [[0.36, 1.82], [0.36, -0.5]], { seg: 20, part, mat: 1 });
      });
    });
    // wheels, each with the small pinion on its shaft
    for (const g of this.gears) {
      gear(g.part, g.n, { mat: g.mat, style: g.style });
      if (g.r > 1.2 && !(PHONE && g.d > 1)) gear(g.part, 12, { z: 0.30, h: 0.55, mat: 1 });
      S.lathe(0, 0, [[0.12, 0.98], [0.2, 0.95], [0.24, 0.8], [0.24, 0.3]], { seg: 16, part: g.part, mat: 3 });
    }
    // the balance, hung in two rings that tumble
    const M = (i) => PARTS + i, [gx, gy] = [0, 0];
    const hoop = (part, r, w, h, mat, edge) => S.band(ring(r - w, 110 * lite), ring(r, 110 * lite), { z0: -h, z1: h, bev: 0.06, part, mat, edge, under: true });
    hoop(M(0), GR - 0.05, 0.26, 0.30, 1, 3); hoop(M(1), GR - 0.52, 0.22, 0.26, 9, 7); hoop(M(2), GR - 0.95, 0.24, 0.20, 0, 7);
    const stub = (part, r0, r1, ax) => { const n = 12; for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, c = [[r0, a], [r1, a], [r1, b], [r0, b]].map(([q, t]) => { const u = 0.09 * Math.cos(t), v = 0.09 * Math.sin(t); return { p: ax ? [u, s * q, v] : [s * q, u, v], n: ax ? [Math.cos(t), 0, Math.sin(t)] : [0, Math.cos(t), Math.sin(t)] }; }); S.quad(c.map((x) => x.p), c.map((x) => x.n), c.map((x) => [x.p[0], x.p[1]]), part, 3); } };
    stub(M(0), GR - 0.06, GR + 0.35, 0); stub(M(1), GR - 0.54, GR - 0.28, 1); stub(M(2), GR - 0.96, GR - 0.72, 0);
    for (let i = 0; i < 14; i++) { const a = ((i + 0.5) / 14) * TAU; S.lathe((GR - 1.07) * Math.cos(a), (GR - 1.07) * Math.sin(a), [[0, 0.16], [0.09, 0.16], [0.12, 0.10], [0.12, 0]], { seg: 14, part: M(2), mat: 7, z: 0.19 }); }
    for (const s of [0, Math.PI / 2]) { const c = Math.cos(s), q = Math.sin(s); bridge(Array.from({ length: 24 }, (_, i) => { const u = mix(-1, 1, i / 23) * (GR - 1.1); return [u * c, u * q]; }), (u) => 0.10 + 0.20 * Math.exp(-((u - 0.5) ** 2) * 90), { z0: -0.07, z1: 0.07, bev: 0.03, part: M(2), mat: 0, edge: 7, side: 7, under: true }); }
    { const P = Array.from({ length: 300 * lite }, (_, i) => { const u = i / (300 * lite - 1), a = u * TAU * 5.5, r = mix(0.22, 1.5, u); return [r * Math.cos(a), r * Math.sin(a)]; }); bridge(P, () => 0.016, { z0: 0.16, z1: 0.34, bev: 0.006, part: M(2), mat: 8, edge: 8, side: 8 }); }
    S.lathe(gx, gy, [[0, 0.75], [0.07, 0.72], [0.10, 0.5], [0.16, 0.42], [0.16, -0.42], [0.10, -0.5], [0.07, -0.72], [0, -0.75]], { seg: 16, part: M(2), mat: 3 });
    S.lathe(0, 0, [[0, 0.50], [0.12, 0.50], [0.2, 0.44], [0.2, 0.36]], { seg: 20, part: M(2), mat: 4, id: 0 });
    for (const q of [-1, 1]) {
      const x = q * (GR + 0.46);
      S.lathe(GYRO[0] + x, GYRO[1], [[0, 4.6], [0.10, 4.55], [0.17, 4.4], [0.17, -0.3], [0.42, -0.34], [0.42, -0.6]], { seg: 22, part: 1, mat: [3, 3, 3, 7, 7] });
      S.lathe(x, 0, [[0.17, 0.36], [0.30, 0.36], [0.36, 0.28], [0.36, -0.28], [0.30, -0.36], [0.17, -0.36]], { seg: 26, part: M(6), mat: 7 });
    }
    this.stand.forEach((t, i) => { gear(M(3 + i), t.n, { mat: [1, 0, 9][i], style: 0, h: 0.3, z: -0.15 }); S.lathe(0, 0, [[0, 1.5], [0.12, 1.45], [0.14, 1.3], [0.14, 0.2], [0.3, 0.2], [0.3, 0.1]], { seg: 16, part: M(3 + i), mat: [3, 3, 3, 3, 3] }); });
    // gong and hammers
    const gong = ring(0, 10).map((_, i) => { const a = (i / 9) * TAU; return [RIM - 0.95 - 0.10 * Math.cos(a), 2.75 + 0.10 * Math.sin(a)]; }); S.lathe(0, 0, gong, { seg: 180 * lite, part: 1, mat: 7 });
    this.ham = [0, 1].map((i) => { const a = [2.55, 3.35][i], part = this.free + i, R = RIM - 2.6; bridge(Array.from({ length: 16 }, (_, j) => [j / 15 * 1.5, 0.25 * Math.sin(j / 15 * 3)]), (u) => 0.14 + 0.34 * sstep(0.6, 0.85, u) * Math.sqrt(clamp((1 - u) * 9)) + 0.1 * sstep(0.2, 0, u), { z0: 2.55, z1: 2.95, bev: 0.07, part, mat: 3, edge: 3, side: 3 }); screw(0, 0, 2.96, 0.17, part); S.lathe(0, 0, [[0.2, 2.55], [0.2, -0.5]], { seg: 16, part, mat: 1 }); return { x: R * Math.cos(a), y: R * Math.sin(a), a, part }; });
    // star wheels that the hats move
    this.star = [[-0.6, 1.2, 0], [0.9, -0.2, 1], [-1.6, -1.5, 2]].map(([x, y], i) => { const part = this.free + 2 + i, n = 12; const T = [], I = []; for (let j = 0; j < n; j++) for (const [q, r] of [[-0.5, 0.34], [0, 0.72], [0.12, 0.66]]) { const a = ((j + q) / n) * TAU; T.push([r * Math.cos(a), r * Math.sin(a)]); I.push([0.1 * Math.cos(a), 0.1 * Math.sin(a)]); } S.band(I, T, { z0: 0, z1: 0.14, bev: 0.03, part, mat: 1, edge: 3, sharp: true, a: false }); S.lathe(0, 0, [[0, 0.3], [0.12, 0.28], [0.15, 0.14], [0.09, 0.0], [0.09, -5]], { seg: 14, part, mat: 3 }); return { x, y, part }; });

    const gl = this.k.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(S.i), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24], [3, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, o); });
    gl.bindVertexArray(this.k.h.vao);
    this.geo = { vao, n: S.i.length, bufs: [vb, ib], verts: S.n };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) { const t = this.noise = k.target(512, 512, { wrap: 'repeat', format: 'rgba8' }); k.pass(this.pNoise, {}, t); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    if (!this.geo) this._geometry();
    if (!this.sm) {
      const N = detail === 0 || PHONE ? 1024 : detail > 2 ? 3072 : 2048, tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, N, N);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.sm = { tex, fbo, W: N, H: N };
    }
    if (this.rt?.W === W && this.rt.H === H) return;
    this._freeSized();
    const scene = k.target(W, H), fmt = scene.format === 'rgba8' ? gl.RGBA8 : gl.RGBA16F, can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES), samples = Math.min(detail === 0 || PHONE ? 2 : 4, can?.[0] || 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; };
    const ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const h = [Math.ceil(W / 2), Math.ceil(H / 2)];
    this.rt = { W, H, scene, ms, ao: k.target(...h, { format: 'rgba8' }), pre: k.target(...h), blur: k.target(...h) };
  }
  _freeSized() {
    if (!this.rt) return; const k = this.k, gl = k.gl, r = this.rt;
    for (const t of [r.scene, r.ao, r.pre, r.blur]) k.free(t); gl.deleteFramebuffer(r.ms.fbo); gl.deleteRenderbuffer(r.ms.c); gl.deleteRenderbuffer(r.ms.d); this.rt = null;
  }
  release() {
    const gl = this.k?.gl; if (!gl) return;
    this._freeSized(); if (this.geo) { gl.deleteVertexArray(this.geo.vao); this.geo.bufs.forEach((b) => gl.deleteBuffer(b)); this.geo = null; }
    if (this.sm) { gl.deleteTexture(this.sm.tex); gl.deleteFramebuffer(this.sm.fbo); this.sm = null; } this.k.free(this.noise); this.noise = null; this._clear();
  }

  _step(audio, dt) {
    const h = audio.hear, on = audio.musicActive ? 1 : 0, n = Math.ceil(dt / 0.006), e = dt / n; this.time += dt;
    const kick = h.kick || (h.drop ? 1 : 0), bass = on * h.bass; this.bass += (bass - this.bass) * (1 - Math.exp(-dt * 9));
    const drop = h.drop;
    if (drop) { this.waves.unshift({ t: 0, s: 1.3 }); this.apartT = 0; } this.apartT += dt;
    // a new bass note throws the wheels that answer to it
    const fresh = on && h.bass > 0.3 && (Math.abs(h.bassPitch - this.bp) > 0.07 || h.bass - this.bavg > 0.10); this.bavg += (h.bass - this.bavg) * (1 - Math.exp(-dt * 7)); this.bp += (h.bassPitch - this.bp) * (1 - Math.exp(-dt * 12));
    if (fresh && this.time - this.noteT > 0.16) { this.noteT = this.time; this.turnOf ^= 1; this.gv += 5 * bass; }
    // each note lifts half the wheels while the other half drop back, so neighbours pass each other
    const held = Math.min(1, bass * 1.9) * (0.25 + 0.75 * Math.exp(-(this.time - this.noteT) * 2.2));
    if (drop) this.apart = 1; else if (kick && this.apart > 0 && this.apart < 0.75) this.apart = 0;
    if (this.apart) this.apart = Math.max(0, this.apart - dt * 0.16);
    if (kick) { this.goal += 0.085 + 0.05 * kick; this.waves.unshift({ t: 0, s: kick }); this.waves.length = Math.min(4, this.waves.length); this.gv += 7.5 * kick; this.swingA = Math.min(3.4, this.swingA + 1.1 * kick); }
    this.goal += dt * (0.05 + 0.10 * bass + 0.05 * on * (audio.level || 0));
    if (h.snare) { this.side ^= 1; this.hit[this.side] = 0; }
    if (h.hat) this.tickGoal += TAU / 12;
if (h.note) {
      const at = clamp(h.pitch) * 0.94 * JEWELS, q = this.stones;
      for (let i = 0; i < JEWELS; i++) { const d = Math.abs(i + 0.5 - at); this.jl[i] = Math.max(this.jl[i], (d < 1 ? 1 : d < 2 ? 0.35 : 0) * (0.6 + 0.4 * h.note)); }
      // the stone nearest to that place, on one of the two upper decks, lights what is round it
      let best = null, bd = 1e9; for (const g of q) { const d = Math.abs(g.id + 0.5 - at) + (this.lamps?.includes(g) ? 1.5 : 0); if (d < bd) { bd = d; best = g; } }
      if (best) { const i = this.lampN++ % 4; (this.lamps ||= [])[i] = best; this.lamp[i * 4 + 3] = 0.6 + 0.4 * h.note; }
    }
    for (let i = 0; i < 4; i++) this.lamp[i * 4 + 3] *= Math.exp(-dt * 2.6);
    for (let q = 0; q < JEWELS; q++) this.jl[q] *= Math.exp(-dt * 2.6);
    this.hit = this.hit.map((t) => t + dt); this.tick += (this.tickGoal - this.tick) * (1 - Math.exp(-dt * 40));
    this.swingA += (1.3 - this.swingA) * (1 - Math.exp(-dt * 1.2)); this.swingT += dt * 9; this.env += dt * 0.05;
    this.a[0] += dt * (0.45 + 1.5 * this.bass); this.a[1] += dt * (0.62 + 1.1 * this.bass);
    const wide = 1 + 0.60 * this.bass + 1.15 * sstep(0, 0.35, this.apart);
    const shove = (k, a) => { this.sv[0] += k * 1.0 * Math.cos(a); this.sv[1] += k * (1.0 + 0.5 * Math.sin(a)); this.sv[2] += k * 0.35 * Math.sin(a * 1.7); this.sv[3] += k * 1.1; };
    if (drop) shove(2.2, 1); else if (kick) shove(0.95 * kick, this.goal * 9); else if (fresh && this.noteT === this.time) shove(1.0 * Math.min(1, bass * 1.5), this.time * 5);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) { this.sv[j] += (-this.sh[j] * 1500 - this.sv[j] * 17) * e; this.sh[j] += this.sv[j] * e; }
      this.turnV += ((this.goal - this.wound) * 900 - this.turnV * 34) * e; this.wound += this.turnV * e;
      this.spreadV += ((wide - this.spread) * 90 - this.spreadV * 13) * e; this.spread += this.spreadV * e;
      this.gv += ((1.3 * this.bass - this.gz) * 120 - this.gv * 9) * e; this.gz += this.gv * e;
      for (const w of this.waves) w.t += e;
      for (const g of this.gears) {
        for (const w of this.waves) { const t = g.dist / 62; if (w.t >= t && w.t - e < t) g.v += w.s * (17 - 7 * g.key) * (0.55 + 0.45 * Math.sin(g.part * 2.4) ** 2); }
        const pick = Math.exp(-((((1 - g.key) - h.bassPitch) * 1.5) ** 2)), want = held * g.top * (0.15 + 0.95 * pick) * (g.part % 2 === this.turnOf ? 1 : 0.06);
        g.v += ((want - g.z) * 170 - g.v * 15) * e; g.z += g.v * e; if (g.z < -0.12) { g.z = -0.12; g.v *= -0.25; } if (g.z > g.top) { g.z = g.top; g.v *= -0.2; }
      }
    }
  }

  _uniforms(dt, asp) {
    const T = new Float32Array(PARTS * 4), R = new Float32Array(MATS * 9), O = new Float32Array(MATS * 3), set = (i, ...v) => T.set(v, i * 4);
    const dz = (d) => DECK[d] * this.spread + (this.spread - 1) * 3.0; DECK.forEach((_, d) => set(1 + d, 0, 0, dz(d), 0));
    for (const g of this.gears) set(g.part, g.x, g.y, dz(g.d) + Math.max(g.z, -0.12), (g.rate * this.wound * 1.9 + g.phase) % TAU);
    this.ham.forEach((q, i) => { const t = this.hit[i], a = t < 0.035 ? 1 - t / 0.035 : 1 - Math.exp(-(t - 0.035) * 9) ; set(q.part, q.x, q.y, dz(0), q.a - 0.62 * a * (i ? -1 : 1)); });
    this.star.forEach((q, i) => set(q.part, q.x, q.y, dz(0) + 3.0 + 0.05 * i, this.tick * (i % 2 ? -1 : 1)));
    this.lamps?.forEach((g, i) => { this.lamp[i * 4] = g.x; this.lamp[i * 4 + 1] = g.y; this.lamp[i * 4 + 2] = dz(g.d) + g.z + 0.35; });
    const mul = (A, B) => { const C = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) C.push(A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2]); return C; };
    const rx = (a) => [1, 0, 0, 0, Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a)], ry = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)], rz = (a) => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1];
    const swing = this.swingA * Math.sin(this.swingT), m0 = rx(this.a[0]), m1 = mul(m0, ry(this.a[1])), m2 = mul(mul(m1, rx(this.a[0] * 0.7 + 1)), rz(swing)), gp = [...GYRO, dz(0) + 1.5 + this.gz];
    [m0, m1, m2].forEach((m, i) => { R.set(m, i * 9); O.set(gp, i * 3); });
    R.set([1, 0, 0, 0, 1, 0, 0, 0, 1], 54); O.set(gp, 18);
    this.stand.forEach((t, i) => {   // standing on the rim of its wheel, shaft pointing outwards
      const g = t.g, r = g.r - 0.16, c = Math.cos(t.t), s = Math.sin(t.t), th = g.rate * this.wound * 1.9 + g.phase;
      R.set(mul([0, 0, 1, -s, c, 0, -c, -s, 0].map((v) => v), rz((th * g.n) / t.n)), (3 + i) * 9); O.set([g.x + r * c, g.y + r * s, dz(0) + g.z + 0.30 + t.n * 0.05], (3 + i) * 3);
    });
    // the bass is felt as well as seen: the whole picture shakes with it
    const y = this.time, rum = 0.016 * this.bass * this.bass + 0.005 * this.bass, sx = this.sh[0] + rum * Math.sin(y * 57) + 0.5 * rum * Math.sin(y * 83 + 1), sy = this.sh[1] + rum * Math.sin(y * 64 + 2) + 0.5 * rum * Math.sin(y * 97), lean = this.sh[2] + 0.35 * rum * Math.sin(y * 49 + 4), punch = this.sh[3];
    // shots, in turn
    this.shotT += dt; if (this.shotT > 11) { this.shotT = 0; this.shot++; }
    const u = this.shotT / 11, tall = asp < 1, S = [
      { at: [0.2, -0.2, -1.2], az: -1.9 + 0.4 * u, el: 0.72 - 0.08 * u, d: 21 - 2.5 * u },
      { at: [GYRO[0] - 0.9, GYRO[1] + 0.9, 0.9], az: -1.25 + 0.5 * u, el: 0.60, d: 11.5 - 1.2 * u },
      { at: [-0.6, 0.9, -0.9], az: 1.95 - 0.5 * u, el: 0.62 + 0.05 * u, d: 9.6 },
      { at: [0.4, 0.8, -3.5], az: 0.6 + 0.5 * u, el: 1.24, d: 18.5 - 2.5 * u },
    ][this.shot % 4];
    if (this.apartT < 6) { const q = this.apartT / 6; S.at = [0.2, 0.2, -1.5]; S.az = -2.2 + 0.7 * q; S.el = 0.50; S.d = 31 - 7 * q; }
    if (tall) S.el = Math.min(1.3, S.el + 0.16);
    const D = S.d * (tall ? (S.d > 15 ? 1.95 : 1.45) : 1), ce = Math.cos(S.el), fwd = [-Math.cos(S.az) * ce, -Math.sin(S.az) * ce, -Math.sin(S.el)], at = [S.at[0], S.at[1], S.at[2] + (this.spread - 1) * 1.5], cam = at.map((v, i) => v - fwd[i] * D);
    const right = [-Math.sin(S.az), Math.cos(S.az), 0], up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]], t = 0.37 * (1 - punch);
    for (let i = 0; i < 3; i++) { const a = right[i], b = up[i]; right[i] = a + b * lean; up[i] = b - a * lean; }
    const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, Ld = nrm([0.42, -0.34, -0.84]), Lr = nrm([0.34, 0.42, 0]), Lu = [Lr[1] * Ld[2] - Lr[2] * Ld[1], Lr[2] * Ld[0] - Lr[0] * Ld[2], Lr[0] * Ld[1] - Lr[1] * Ld[0]];
    return { uT: T, uR: R, uO: O, uSwing: swing * 0.8, uCam: cam, uFwd: fwd, uRight: right, uUp: up, uTan: [t * asp, t], uShift: [sx / Math.max(asp, 0.7), sy], uLd: Ld, uLr: Lr, uLu: Lu, uEnv: this.env, uSnare: Math.exp(-Math.min(...this.hit) * 7), uHat: this.hatEnv, uTime: this.time, uBass: this.bass, uJ: this.jl, uLamp: this.lamp, uFocus: D, uAper: S.d > 20 ? 0.5 : S.d > 15 ? 0.9 : 1.05 };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm(); const k = this.k;
    if (!k.ok || !k.ready(this.pMain, this.pShadow, this.pNoise, this.pAo, this.pPre, this.pBlur, this.pPost)) { ctx.fillStyle = '#0b0806'; ctx.fillRect(0, 0, w, h); return; }
    const gl = k.gl; dt = clamp(dt || 0.016, 0.001, 0.1); k.begin(w, h, BUDGET); this._targets(); this._step(audio, dt); this.hatEnv = audio.musicActive ? audio.hear.hatEnv : 0;
    const U = this._uniforms(dt, w / h), { geo, rt, sm } = this; U.uNoise = this.noise;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    k.use(this.pShadow, U, sm); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(geo.vao); gl.drawElements(gl.TRIANGLES, geo.n, gl.UNSIGNED_INT, 0);
    k.use(this.pMain, { ...U, uShadow: sm }, rt.ms); gl.clearColor(0.006, 0.005, 0.006, 60); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.drawElements(gl.TRIANGLES, geo.n, gl.UNSIGNED_INT, 0);
    gl.clearColor(0, 0, 0, 0); gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(k.h.vao);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo); gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pAo, { ...U, uTex: rt.scene }, rt.ao); k.pass(this.pPre, { ...U, uTex: rt.scene, uAo: rt.ao }, rt.pre); k.pass(this.pBlur, { ...U, uTex: rt.pre }, rt.blur); k.pass(this.pPost, { ...U, uTex: rt.scene, uAo: rt.ao, uBlur: rt.blur }, null);
    k.blit(ctx, w, h);
  }
}
