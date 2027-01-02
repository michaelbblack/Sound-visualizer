/**
 * Speaker Cathedral: a nave built out of old loudspeakers, hundreds of them,
 * walnut and paper and brass, with banks of glowing valve amplifiers.
 *
 *   kick    every big cone punches at once, in a wave that runs out from the
 *           middle of the picture; dust flies off the paper and a pressure
 *           shell bends the haze
 *   bass    the cones pump, the note picking which sizes move most, and the
 *           whole picture shakes with them
 *   snare   stage lamps flare and rake across the wall while the horns recoil
 *   hats    bullet tweeters glint, and the needles of the meters flick
 *   melody  valves light up, low notes at one end of every bank and high ones
 *           at the other, and warm the cabinets round them
 *   drop    the stacks slide out of the walls with a furnace of light behind
 *           them, and a later kick slams them home
 */
import { GLKit } from '../lib/glhost.js?v=17';
import { PHONE } from '../lib/stage.js?v=17';

const TAU = Math.PI * 2, BUDGET = PHONE ? 0.9e6 : 1.2e6;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// the building: bays along z, the speakers' faces at x = +-FRONT, a great wheel of speakers on the end wall
const BAYS = PHONE ? [2, -6, -14] : [2, -6, -14, -22], END = PHONE ? -20 : -28, FRONT = 6.3, ROSE = 12.4, PTS = 10, SPOTS = 4;
const TEX = 1024, ROWS = 5, EMIT = 512;
const M = { WOOD: 0, TOLEX: 1, CONE: 2, SURR: 3, CHROME: 4, BRASS: 5, CLOTH: 6, ALU: 7, HORN: 8, GLASS: 9, FLOOR: 10, IRON: 11, VU: 12, RUBBER: 13, PLATE: 14, WIRE: 15, STONE: 16, WINDOW: 17, BACK: 18, TURNED: 19, LENS: 20, CAP: 21, PLEAT: 22 };

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
const PLACE = `
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aL; layout(location = 3) in vec4 aM;
uniform sampler2D uT;
void place(out vec3 P, out vec3 N, out vec4 a, out vec4 c) {
  int i = int(aM.x + 0.5); vec4 m = texelFetch(uT, ivec2(i, 0), 0); a = texelFetch(uT, ivec2(i, 1), 0); c = texelFetch(uT, ivec2(i, 2), 0);
  N = aN; P = aP + m.xyz + a.xyz * m.w * aM.z;
  if (aM.y > 2.5 && aM.y < 3.5 || aM.y > 21.5) { vec3 q = aP - c.xyz; q -= a.xyz * dot(q, a.xyz); N = normalize(N + q / max(length(q), 1e-4) * m.w / (0.17 * c.w) * dot(N, a.xyz)); }
}`;
// where daylight falls: traced back to the tall windows of the left wall
const SUN = `
uniform vec3 uLr, uLu, uLd, uLo; uniform vec2 uLs; uniform float uGob; uniform highp sampler2DShadow uShadow;
vec3 toLight(vec3 p) { p -= uLo; return vec3(dot(p, uLr) / uLs.x, dot(p, uLu) / uLs.x, dot(p, uLd) / uLs.y) * 0.5 + 0.5; }
float win(vec2 q, float s) {
  float z = abs(mod(q.x - 2.0 + 4.0, 8.0) - 4.0), d = abs(z - 1.42), top = 18.6 - 1.5 * d * d / 0.9;
  return (1.0 - smoothstep(0.98 - s, 0.98 + s, d)) * smoothstep(11.9 - s, 11.9 + s, q.y) * (1.0 - smoothstep(top - s, top + s, q.y)) * step(-29.0, q.x);
}
float gobo(vec3 p, float s) { float t = (p.x + 7.6) / max(uLd.x, 0.05); vec3 q = p - uLd * t; return mix(uGob, 1.0, win(q.zy, s + 0.008 * t)); }`;
const SHADOW_VERT = `${HEAD}${PLACE}${SUN}
void main() { vec3 P, N; vec4 a, c; place(P, N, a, c); gl_Position = vec4(toLight(P) * 2.0 - 1.0, 1.0); if (aM.y > 15.5 && aM.y < 18.5) gl_Position = vec4(3.0, 3.0, 3.0, 1.0); }`;
const SHADOW_FRAG = `${HEAD}void main() {}`;
const VERT = `${HEAD}${PLACE}
uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan, uShift; out vec3 vP, vN; out vec2 vL; out vec2 vW; flat out ivec2 vM; flat out vec4 vT; flat out vec3 vA;
void main() {
  vec4 a, c; place(vP, vN, a, c); vL = aL; vW = aM.zw; int i = int(aM.x + 0.5); vM = ivec2(aM.y + 0.5, i); vT = vec4(a.w, texelFetch(uT, ivec2(i, 3), 0).xy, c.w); vA = a.xyz;
  vec3 d = vP - uCam; float z = dot(d, uFwd);
  gl_Position = vec4(dot(d, uRight) / uTan.x, dot(d, uUp) / uTan.y, z * 1.00334 - 0.3005, z); gl_Position.xy += uShift * z;
}`;
const IGN = `float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
const FRAG = `${HEAD}${SUN}${IGN}
in vec3 vP, vN; in vec2 vL; in vec2 vW; flat in ivec2 vM; flat in vec4 vT; flat in vec3 vA; out vec4 o;
uniform vec3 uCam; uniform sampler2D uNoise, uGrad, uMir; uniform float uMirror, uSnare, uHat, uOpen, uTime, uBass, uKey; uniform vec4 uPt[${PTS}], uSp[${SPOTS}], uSd[${SPOTS}]; uniform vec2 uRes;
vec4 nz(vec2 p) { return texture(uNoise, p); }
float shade(vec3 P, vec3 N) {
  vec3 s = toLight(P + N * 0.055); s.z -= 0.030 / uLs.y; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.499) return 1.0;
  float w = 0.0, R = ${PHONE ? '0.040' : '0.050'} / uLs.x;
  for (int i = 0; i < ${PHONE ? 8 : 16}; i++) { float f = float(i), r = sqrt((f + 0.5) / ${PHONE ? '8.0' : '16.0'}) * R; w += texture(uShadow, s + vec3(cos(f * 2.39996) * r, sin(f * 2.39996) * r, 0.0)); }
  return w / ${PHONE ? '8.0' : '16.0'};
}
// what polished things mirror: the real windows in both walls, a dark vault, warm light low down
vec3 env(vec3 p, vec3 d, float r) {
  float e = abs(d.x) < 2e-3 ? 2e-3 : d.x, t = ((e < 0.0 ? -7.6 : 7.6) - p.x) / e; vec2 q = (p + d * t).zy; float s = 0.12 + r * 7.0;
  vec3 c = mix(vec3(0.030, 0.018, 0.011), vec3(0.020, 0.024, 0.032), smoothstep(-0.2, 0.7, d.y));
  c += (d.x < 0.0 ? vec3(0.86, 0.95, 1.1) * 3.2 : vec3(0.55, 0.72, 1.0) * 1.0) * win(q, s) * exp(-max(t, 0.0) * 0.018);
  if (q.y < 11.3 && q.y > 0.0) { vec2 w = floor(q * vec2(0.62, 0.55)); float h = texture(uNoise, w * 0.137).y, l = exp(-max(t, 0.0) * 0.04); c = mix(c, vec3(0.17, 0.085, 0.038) * (0.15 + 2.2 * h * h) * (d.x > 0.0 ? 1.5 : 0.7), l * (1.0 - 0.5 * r)); }
  c += vec3(1.0, 0.50, 0.18) * (0.16 + 0.5 * uOpen) * exp(-pow((d.y + 0.12) * 4.5, 2.0));
  float top = smoothstep(0.90 - r, 0.97 + r * 0.2, d.y); c += vec3(1.0, 0.86, 0.66) * 0.5 * top;
  return c;
}
float D(float nh, float a) { float a2 = a * a, k = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.1416 * k * k); }
void main() {
  int m = vM.x; if (uMirror > 0.5 && m == ${M.FLOOR}) discard;
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N0 = normalize(vN), N = N0;
  if (m == ${M.CLOTH} && dot(N, V) > 0.0) N = -N;
  float glow = vT.x, tone = vT.y, seed = vT.z, AO = vW.y; vec2 L = vL;
  vec3 dx = dFdx(vP), dy = dFdy(vP), c1 = cross(dy, N), c2 = cross(N, dx); vec2 ux = dFdx(vL), uy = dFdy(vL);
  vec3 T = c1 * ux.x + c2 * uy.x, B = c1 * ux.y + c2 * uy.y; float iv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); T *= iv; B *= iv;
  float px = length(vec2(length(ux), length(uy)));        // size of a pixel on the surface
  vec3 alb = vec3(0.3), f0 = vec3(0.04), emi = vec3(0); float r = 0.5, coat = 0.0; vec2 g = vec2(0); float R = length(L); vec2 ur = R > 1e-4 ? L / R : vec2(1, 0);
  vec4 dirt = nz(vP.zy * 0.11 + vP.x * 0.07 + seed), big = nz(L * 0.07 + seed * 3.1);
  float dust = smoothstep(0.25, 0.95, N0.y) * (0.5 + 0.7 * dirt.z);
  if (m == ${M.WOOD} || m == ${M.TURNED}) {
    vec2 q = L + seed * vec2(7.3, 3.1); if (m == ${M.TURNED}) q = vec2(L.x * 1.0, L.y * 0.9) + seed * 5.0;
    vec4 w = nz(q * vec2(0.42, 0.05)); float fig = w.x * 1.5 + 0.5 * w.w, ring = nz(vec2(q.x * 0.55 + fig * 0.45, q.y * 0.018)).z;
    float streak = nz(vec2(q.x * 2.6 + fig * 0.2, q.y * 0.07)).z, pore = smoothstep(0.60, 0.80, nz(vec2(q.x * 7.0, q.y * 0.45)).y);
    vec3 a = mix(vec3(0.034, 0.013, 0.006), vec3(0.190, 0.088, 0.038), smoothstep(0.22, 0.80, ring * 0.66 + streak * 0.34)); 
    a = mix(a, a * vec3(0.62, 0.42, 0.32) * 1.05, smoothstep(0.60, 0.95, tone)); a = mix(a, a * vec3(1.35, 1.45, 1.35), smoothstep(0.35, 0.0, tone));
    a *= (1.0 - 0.45 * pore) * (0.75 + 0.5 * dirt.w); g = texture(uGrad, vec2(q.x * 2.6, q.y * 0.07)).xy * vec2(0.20, 0.01); 
    float wear = pow(vW.x, 3.0) * smoothstep(0.30, 0.80, nz(L * 0.55 + seed).z); if (m == ${M.WOOD}) a = mix(a, vec3(0.26, 0.15, 0.075), 0.34 * wear); 
    alb = a; r = 0.30 + 0.22 * dirt.z + 0.2 * wear; f0 = vec3(0.045); coat = 0.0;
  } else if (m == ${M.TOLEX}) {
    vec2 q = L * 5.0; vec4 n = nz(q); alb = mix(tone < 0.5 ? vec3(0.020, 0.019, 0.019) : vec3(0.085, 0.032, 0.018), vec3(0.10, 0.09, 0.08), 0.25 * dirt.w); g = texture(uGrad, q).xy * 0.55; r = 0.42; f0 = vec3(0.05);
    alb = mix(alb, vec3(0.15, 0.12, 0.09), 0.5 * pow(vW.x, 4.0) * smoothstep(0.35, 0.75, nz(L * 0.8 + seed).z));
  } else if (m == ${M.CONE}) {
    float th = atan(L.y, L.x), s = R / max(vT.w, 0.01); vec4 f = textureLod(uNoise, vec2(th * 3.02394, s * 0.40 + seed), log2(max(px * 3.024 / max(R, 0.01), px * 0.4 / vT.w) * 512.0)), f2 = nz(L * 2.3 / sqrt(vT.w) + seed);
    vec3 a = tone < 0.55 ? vec3(0.060, 0.056, 0.052) : tone < 0.8 ? vec3(0.17, 0.125, 0.085) : vec3(0.125, 0.030, 0.014);
    a *= 0.72 + 0.28 * f.z + 0.20 * f.y + 0.30 * f2.y; float rib = sin(s * 64.0), vis = 1.0 - smoothstep(0.25, 0.6, px / vT.w * 20.0), zone = smoothstep(0.34, 0.40, s) * smoothstep(0.86, 0.80, s);
    g = ur * rib * 0.34 * vis * zone + texture(uGrad, L * 1.3).xy * 0.24 + texture(uGrad, L * 4.1).xy * 0.12; a *= 1.0 - 0.28 * vis * zone * (0.5 + 0.5 * cos(s * 64.0));
    a = mix(a, vec3(0.20, 0.175, 0.145), (0.10 + 0.55 * smoothstep(0.45, 0.8, dirt.z + 0.25 * f2.z)) * 0.42 * (0.5 + 0.8 * clamp(N0.y + 0.4, 0.0, 1.0)));   // dust lies where the paper leans back
    alb = a; r = 0.72; f0 = vec3(0.035);
  } else if (m == ${M.CAP}) {
    vec4 f2 = nz(L * 2.1 / vT.w + seed); vec3 a = vec3(0.050, 0.046, 0.043); a = mix(a, vec3(0.20, 0.17, 0.14), 0.45 * f2.z * smoothstep(-0.2, 0.8, N0.y)); alb = a * (0.7 + 0.6 * f2.y); r = 0.6; g = texture(uGrad, L * 3.0).xy * 0.22;
  } else if (m == ${M.SURR}) { float n = nz(L * 0.5 + seed).z; alb = mix(vec3(0.014), vec3(0.060, 0.053, 0.047), 0.35 * n + 0.45 * dust); r = 0.36 + 0.2 * n; f0 = vec3(0.05); g = texture(uGrad, L * 2.0).xy * 0.06; }
  else if (m == ${M.PLEAT}) { float n = nz(L * 1.5).z; alb = mix(vec3(0.050, 0.038, 0.026), vec3(0.16, 0.13, 0.10), 0.5 * n + 0.25 * dust); r = 0.8; }
  else if (m == ${M.CHROME}) { alb = vec3(0); f0 = vec3(0.80, 0.80, 0.79); float s = nz(L * 1.7 + seed).z; r = 0.09 + 0.16 * smoothstep(0.45, 0.8, s) + 0.12 * dust; g = texture(uGrad, L * 1.1).xy * 0.02 + ur * (texture(uNoise, vec2(R * 5.0, seed)).y - 0.5) * 0.10 * (1.0 - smoothstep(0.004, 0.012, px)); f0 *= 1.0 - 0.35 * smoothstep(0.55, 0.8, dirt.w); }
  else if (m == ${M.BRASS}) { alb = vec3(0); float s = nz(L * 0.5 + seed).z; f0 = mix(vec3(0.84, 0.57, 0.24), vec3(0.50, 0.30, 0.13), smoothstep(0.35, 0.85, s) * 0.7); r = 0.10 + 0.20 * s; g = texture(uGrad, L * 1.1).xy * 0.014; }
  else if (m == ${M.ALU}) { alb = vec3(0.02); float s = nz(vec2(L.x * 0.15, L.y * 5.0) + seed).z, sc = nz(L * vec2(0.9, 3.0) + seed).y; f0 = mix(vec3(0.62, 0.60, 0.57), vec3(0.66, 0.53, 0.36), step(0.6, tone)) * (0.7 + 0.5 * s); r = 0.28 + 0.16 * s; g = vec2(0, texture(uGrad, vec2(L.x * 0.15, L.y * 5.0)).y) * 0.16; f0 *= 1.0 - 0.4 * smoothstep(0.5, 0.75, dirt.z); }
  else if (m == ${M.HORN}) {
    vec3 paint = tone < 0.4 ? vec3(0.085, 0.120, 0.105) : tone < 0.7 ? vec3(0.17, 0.155, 0.135) : vec3(0.075, 0.070, 0.066); float n = nz(L * 2.2 + seed).z, chip = 0.0;
    alb = paint * (0.75 + 0.5 * n) + 0.05 * dust; r = 0.34 + 0.2 * n; g = texture(uGrad, L * 4.0).xy * 0.10; f0 = mix(vec3(0.05), vec3(0.52, 0.42, 0.30), chip); alb *= 1.0 - chip; 
  } else if (m == ${M.IRON}) { float n = nz(L * 2.0 + seed).z; alb = vec3(0.026, 0.025, 0.025) * (0.6 + n); r = 0.38 + 0.2 * n; f0 = vec3(0.07); g = texture(uGrad, L * 3.0).xy * 0.10; alb += 0.06 * dust; float w = vW.x * smoothstep(0.45, 0.6, nz(L + seed).z); f0 = mix(f0, vec3(0.4, 0.36, 0.32), w); }
  else if (m == ${M.CLOTH}) {                // woven: a thread over, a thread under, a gold one now and then
    vec2 q = L * 34.0, id = floor(q), f = fract(q) - 0.5; float ov = mod(id.x + id.y, 2.0), vis = 1.0 - smoothstep(0.30, 0.75, px * 34.0); vec2 h = ov > 0.5 ? vec2(f.x, f.y * 0.35) : vec2(f.x * 0.35, f.y);
    float th = ov > 0.5 ? id.x : id.y, gold = step(5.5, mod(th, 7.0)), v = 1.0 - 1.5 * dot(h, h) * 2.0; 
    vec3 a = tone < 0.33 ? vec3(0.19, 0.125, 0.065) : tone < 0.66 ? vec3(0.085, 0.058, 0.045) : vec3(0.16, 0.14, 0.11), au = vec3(0.50, 0.32, 0.12); float shot = nz(L * vec2(0.5, 9.0)).z * 0.5 + nz(L * vec2(9.0, 0.5)).z * 0.5;
    a = mix(a * (0.86 + 0.5 * (shot - 0.5)), mix(a, au, gold) * v * (0.7 + 0.6 * nz(id * 0.037).y), vis) ; a *= 0.72 + 0.56 * big.z; a *= mix(0.52, 1.0, smoothstep(0.0, 0.5, abs(vW.x - 0.5) * 2.0));
    alb = a; r = 0.75; g = (ov > 0.5 ? vec2(-f.x, 0.0) : vec2(0.0, -f.y)) * 1.1 * vis; f0 = vec3(0.04); alb += 0.04 * dust;
  } else if (m == ${M.RUBBER}) { alb = vec3(0.016) + 0.05 * dust; r = 0.45; }
  else if (m == ${M.STONE}) {
    if (vW.x > 0.5) L = vec2((vP.x + vP.z) * 0.8, vP.y); vec2 q = L * vec2(0.62, 0.90); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q), e = min(f, 1.0 - f) / vec2(0.62, 0.90); float j = smoothstep(0.012, 0.05, min(e.x, e.y)) , id = nz(floor(q) * 0.173 + 0.31).y;
    vec4 a = nz(L * 0.16), b = nz(L * 0.9); alb = vec3(0.085, 0.072, 0.060) * (0.30 + 0.9 * a.x + 0.55 * b.z) * mix(0.72, 1.12, id) * mix(0.62, 1.0, j); alb *= mix(0.55, 1.0, smoothstep(0.0, 3.0, vP.y + 2.0 * a.w)); r = 0.85; g = texture(uGrad, L * 0.9).xy * 0.35 + texture(uGrad, L * 0.22).zw * 0.25;
  } else if (m == ${M.PLATE}) { float slot = mix(0.45, pow(0.5 + 0.5 * cos(vL.x * 40.0), 2.0) * 1.7 + 0.12, 1.0 - smoothstep(0.02, 0.06, px)); if (vW.x > 0.6) slot = 0.22; float hot = clamp(1.0 - abs(N0.y), 0.0, 1.0); alb = vec3(0.050, 0.047, 0.046) * (0.8 + 0.4 * nz(L * 3.0).y); f0 = vec3(0.30, 0.28, 0.26); r = 0.36; emi = vec3(1.0, 0.17, 0.02) * slot * (0.05 + 4.0 * glow * glow) * hot * vW.y * vW.y * (0.6 + 0.8 * nz(L * 1.1 + seed).z); AO = 0.16 + 0.25 * slot; }
  else if (m == ${M.WIRE}) { alb = vec3(0.02); emi = vec3(1.0, 0.40, 0.10) * (2.6 + 26.0 * glow); }
  else if (m == ${M.LENS}) { alb = vec3(0.05); r = 0.1; emi = vec3(1.0, 0.72, 0.42) * (1.2 + 16.0 * uSnare) * (0.5 + 0.5 * cos(R * 60.0)) * (0.35 + 0.65 * smoothstep(0.3, 0.9, dot(-V, N))); }
  else if (m == ${M.BACK}) { alb = vec3(0.02, 0.014, 0.01); vec2 q = L * 1.25; q.x += 0.5 * mod(floor(q.y), 2.0); float b = length(fract(q) - 0.5), id = nz(floor(q) * 0.137).y, on = vP.z < ${(END).toFixed(1)} ? smoothstep(5.5, 5.35, length(vP.xy - vec2(0.0, ${ROSE}))) : 1.0; alb = vec3(0.05, 0.035, 0.02); emi = (vec3(1.0, 0.40, 0.095) * (0.55 + 2.2 * exp(-b * 5.5)) + vec3(1.0, 0.74, 0.42) * 7.0 * smoothstep(0.13, 0.08, b)) * uOpen * on * (0.6 + 0.6 * id); r = 0.8; }
  else if (m == ${M.VU}) {
    vec2 q = vL; float a = atan(q.x, q.y + 0.62), rr = length(q + vec2(0.0, 0.62)); float lit = 0.75 + 0.5 * uHat;
    vec3 face = mix(vec3(0.95, 0.72, 0.38), vec3(0.85, 0.50, 0.18), smoothstep(0.2, 0.9, length(q - vec2(0.0, 0.3)))); float ink = 0.0, aa = px * 1.2;
    ink = max(ink, (1.0 - smoothstep(0.010, 0.010 + aa, abs(rr - 1.02))) * step(abs(a), 0.72)); float tk = abs(fract(a * 7.0) - 0.5) / 7.0 * 1.0; ink = max(ink, (1.0 - smoothstep(0.012, 0.012 + aa, 0.0714 - tk)) * smoothstep(1.02, 1.03, rr) * smoothstep(1.15, 1.14, rr) * step(abs(a), 0.74));
    vec3 col = mix(face, vec3(0.05, 0.03, 0.02), ink * 0.9); float red = (1.0 - smoothstep(0.03, 0.03 + aa, abs(rr - 0.96))) * step(0.30, a) * step(a, 0.72); col = mix(col, vec3(0.62, 0.04, 0.02), red * 0.9);
    alb = col * 0.4; emi = col * lit * 0.85 * smoothstep(1.25, 0.2, length(q)); r = 0.08;
  } else if (m == ${M.WINDOW}) {
    vec2 q = L; float b = win(q, 0.02), lx = min(abs(fract(q.x * 1.56 + 0.13) - 0.5), 1.0), ly = abs(fract(q.y * 1.1) - 0.5); float dz = abs(abs(mod(q.x + 2.0, 8.0) - 4.0) - 1.42); 
    float lead = smoothstep(0.03, 0.06, abs(dz)) * smoothstep(0.02, 0.05, 0.5 - ly) * smoothstep(0.010, 0.03, abs(fract((q.x + q.y) * 1.1) - 0.5) / 1.5) * smoothstep(0.010, 0.03, abs(fract((q.x - q.y) * 1.1) - 0.5) / 1.5);
    vec3 pane = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.86, 0.60), smoothstep(0.55, 0.9, nz(floor(vec2(q.x + q.y, q.x - q.y) * 1.1 + 0.5) * 0.137).y)); 
    alb = vec3(0.02); emi = pane * b * lead * (0.7 + 0.5 * big.x) * (vP.x < 0.0 ? 2.1 : 0.55);
  }
  if (m == ${M.FLOOR}) {
    vec2 q = L / 1.9, id = floor(q), f = fract(q); vec2 e = min(f, 1.0 - f) * 1.9; float j = mix(smoothstep(0.008, 0.030 + px * 0.5, min(e.x, e.y)), 0.97, clamp(px / 0.03, 0.0, 1.0)), ch = 0.5 - 0.5 * (mod(id.x + id.y, 2.0) < 0.5 ? 1.0 : -1.0) * clamp(e.x / px, 0.0, 1.0) * clamp(e.y / px, 0.0, 1.0), h = nz(id * 0.171 + 0.07).y;
    vec2 l2 = L + id * 3.7; vec4 a = nz(l2 * 0.21), b = nz(l2 * 1.3); float vein = smoothstep(0.035, 0.0, abs(a.x - 0.5 + 0.10 * (b.z - 0.5))) * 0.7;
    alb = mix(vec3(0.030, 0.027, 0.026), vec3(0.135, 0.115, 0.092), ch) * (0.6 + 0.5 * a.w + 0.3 * b.z) * (0.85 + 0.3 * h); alb = mix(alb, mix(vec3(0.15, 0.12, 0.09), alb * 0.55, ch), vein * 0.6); alb *= mix(0.35, 1.0, j);
    float worn = nz(L * 0.045 + 0.4).x, film = smoothstep(0.35, 0.75, nz(L * 0.10).z * 0.6 + 0.5 * smoothstep(3.2, 6.4, abs(vP.x))); alb = mix(alb, vec3(0.13, 0.115, 0.10), 0.45 * film);
    g = texture(uGrad, l2 * 0.5).xy * 0.022 + (vec2(h, nz(id * 0.237).y) - 0.5) * 0.012; g += texture(uGrad, L * 0.10).zw * 0.02; r = 0.10 + 0.18 * film + 0.16 * worn * b.z; f0 = vec3(0.055);
    N = normalize(N - T * g.x - B * g.y); float F = f0.x + (1.0 - f0.x) * pow(1.0 - max(dot(N, -V), 0.0), 5.0); vec2 uv = gl_FragCoord.xy / uRes + vec2(N.x, N.z) * vec2(0.55, 0.9); float lod = 0.6 + 9.0 * r + 1.6 * b.z;
    vec3 mir = textureLod(uMir, uv, lod).rgb * 0.5 + (textureLod(uMir, uv + vec2(0.0, 0.012), lod + 1.0).rgb + textureLod(uMir, uv - vec2(0.0, 0.014), lod + 1.0).rgb) * 0.25;
    emi = mir * (F * 2.4 + 0.10) * (1.0 - 0.6 * film) * mix(0.4, 1.0, j); AO *= smoothstep(-0.1, 1.5, 6.9 - abs(vP.x)) * 0.75 + 0.25;
  } else if (m != ${M.WINDOW}) { N = normalize(N - T * g.x - B * g.y); }
  float nv = max(dot(N, -V), 0.0); r = clamp(r + 0.35 * length(fwidth(N0)), 0.05, 1.0); float al = r * r;
  vec3 Fv = f0 + (max(vec3(1.0 - r), f0) - f0) * pow(1.0 - nv, 5.0);
  // daylight
  vec3 c = vec3(0), H; float nl = dot(N, -uLd), n0 = dot(N0, -uLd); const vec3 DAY = vec3(0.80, 0.91, 1.06);
  if (nl > 0.0 && n0 > -0.1) { float s = gobo(vP, 0.10); if (s > 0.004) { s *= shade(vP, N0) * uKey * min(1.0, AO * 1.3 + 0.1) * smoothstep(-0.1, 0.06, n0); H = normalize(-uLd - V); c += DAY * s * nl * (alb + Fv * min(D(max(dot(N, H), 0.0), max(al, 0.03)), 14.0) * 0.25); } }
  // valves, one warm lamp to each bank
  for (int i = 0; i < ${PHONE ? 6 : PTS}; i++) { vec3 q = uPt[i].xyz - vP; float d2 = dot(q, q); if (uPt[i].w < 0.01 || d2 > 90.0) continue; q *= inversesqrt(d2); float l = max(dot(N, q) * 0.8 + 0.2, 0.0); H = normalize(q - V);
    c += vec3(1.0, 0.40, 0.115) * uPt[i].w / (0.35 + d2) * (1.0 - d2 / 90.0) * AO * (alb * l * 1.6 + Fv * max(dot(N, q), 0.0) * min(D(max(dot(N, H), 0.0), max(al, 0.05)), 8.0) * 0.30); }
  // stage lamps
  for (int i = 0; i < ${SPOTS}; i++) { vec3 q = uSp[i].xyz - vP; float d2 = dot(q, q); q *= inversesqrt(d2); float k = smoothstep(uSd[i].w, mix(uSd[i].w, 1.0, 0.45), dot(-q, uSd[i].xyz)); if (k <= 0.0) continue; float l = max(dot(N, q), 0.0); H = normalize(q - V);
    c += vec3(1.0, 0.70, 0.42) * k * uSp[i].w / (1.0 + d2 * 0.03) * l * min(1.0, AO * 1.2) * smoothstep(-0.1, 0.1, dot(N0, q)) * (alb + Fv * min(D(max(dot(N, H), 0.0), max(al, 0.03)), 12.0) * 0.25); }
  // the light that is everywhere: cool from above and the windows, warm from below and behind the stacks
  vec3 amb = mix(vec3(0.085, 0.048, 0.024), vec3(0.070, 0.082, 0.105), N.y * 0.5 + 0.5) + vec3(0.075, 0.090, 0.110) * max(-N.x, 0.0) + vec3(0.05, 0.03, 0.018) * max(N.z, 0.0);
  amb += vec3(1.0, 0.42, 0.13) * uOpen * 0.045; c += amb * alb * AO * AO * 0.85;
  float so = clamp(AO * 1.25 - 0.15, 0.0, 1.0); if (m != ${M.FLOOR} && m != ${M.STONE}) c += env(vP, reflect(V, N), r) * Fv * so;
  if (m == ${M.CHROME} || m == ${M.ALU}) c += (env(vP, reflect(V, N), r * 0.6) * 5.0 + vec3(1.0, 0.92, 0.78) * 2.2 * pow(nv, 14.0)) * f0 * glow;
  c += emi;
  if (m == ${M.GLASS}) {
    float F = 0.045 + 0.95 * pow(1.0 - nv, 4.0), get = smoothstep(0.80, 0.94, vW.x); vec3 e = env(vP, reflect(V, N), 0.03);
    c = e * mix(F * 1.6, 0.75, get) + vec3(1.0, 0.36, 0.085) * (0.03 + 1.9 * glow * glow) * (0.25 + pow(1.0 - nv, 1.5)) * smoothstep(1.0, 0.1, vW.x) + vec3(0.02, 0.02, 0.022) * get; 
    for (int i = 0; i < ${SPOTS}; i++) { vec3 q = uSp[i].xyz - vP; float d2 = dot(q, q); q *= inversesqrt(d2); H = normalize(q - V); c += vec3(1.0, 0.7, 0.45) * uSp[i].w * 0.10 * pow(max(dot(N, H), 0.0), 260.0); }
    o = vec4(min(c, 6.0), F > 0.16 || get > 0.3 ? dist : 999.0); return;
  }
  c = c * min(1.0, 9.0 / max(9.0, max(c.r, max(c.g, c.b))));
  if (uMirror > 0.5) { c = mix(vec3(0.020, 0.022, 0.027), c, exp(-dist * 0.016)); o = vec4(c, 1.0); return; }
  o = vec4(c, dist);
}`;
const QUAD_IN = `${HEAD}${IGN}in vec2 vUv; out vec4 o; uniform sampler2D uTex, uAo, uBlur, uVol; uniform vec2 uRes, uTan, uShift; uniform float uFocus, uAper, uTime; uniform vec3 uCam, uRight, uUp, uFwd; uniform vec4 uWave[3]; uniform vec3 uWo;
vec3 ray(vec2 v) { vec2 q = (v * 2.0 - 1.0 - uShift) * uTan; return normalize(uFwd + uRight * q.x + uUp * q.y); }`;
// contact shade: how much a point lies below the average of pairs around it
const AO_FRAG = `${QUAD_IN}
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) & 3; float d = texture(uTex, vUv).a, a = float(((b.x ^ b.y) & 1) * 8 + (b.y & 1) * 4 + ((b.x ^ b.y) >> 1) * 2 + (b.y >> 1)) * 0.3927, s = 0.0;
  for (int i = 0; i < 9; i++) {
    float f = float(i), r = (f + 0.6) / 9.0; vec2 q = vec2(cos(a + f * 2.4), sin(a + f * 2.4)) * r * 0.5 / (d * uTan);
    float x = d - texture(uTex, vUv + q).a, y = d - texture(uTex, vUv - q).a, h = (x + y) * 0.5 / (0.45 * r + 0.04);
    s += clamp(h, 0.0, 1.0) * (1.0 - smoothstep(0.7, 2.4, max(x, y)));
  }
  o = vec4(1.0 - 0.85 * clamp(s / 9.0 * 1.7, 0.0, 1.0));
}`;
// light in the dusty air, marched from the eye: shafts through the windows, the lamps' cones, and the pressure of a kick
const VOL_FRAG = `${HEAD}${SUN}in vec2 vUv; out vec4 o; uniform sampler2D uTex, uNoise; uniform vec2 uTan, uShift; uniform vec3 uCam, uRight, uUp, uFwd, uWo; uniform vec4 uWave[3], uSp[${SPOTS}], uSd[${SPOTS}], uPt[${PTS}]; uniform float uTime, uHaze, uOpen, uPunch;
void main() {
  vec2 v = (vUv * 2.0 - 1.0 - uShift) * uTan; vec3 rd = normalize(uFwd + uRight * v.x + uUp * v.y); float far = min(texture(uTex, vUv).a, 46.0); const int N = ${PHONE ? 14 : 26};
  ivec2 b = ivec2(gl_FragCoord.xy) & 3; int bi = ((b.x ^ b.y) & 1) * 8 + (b.y & 1) * 4 + ((b.x ^ b.y) >> 1) * 2 + (b.y >> 1); float j = (float(bi) + 0.5) / 16.0;
  vec3 s = vec3(0); float tr = 1.0, t0 = 0.0;
  for (int i = 0; i < N; i++) {
    float u = (float(i) + j) / float(N), t = far * u * (0.35 + 0.65 * u), t1 = far * (float(i) + 1.0) / float(N) * (0.35 + 0.65 * (float(i) + 1.0) / float(N)), dt = t1 - t0; t0 = t1; vec3 p = uCam + rd * t;
    float n = texture(uNoise, p.xz * 0.045 + vec2(p.y * 0.03 + uTime * 0.006, uTime * 0.004)).x * texture(uNoise, p.zy * 0.07 - uTime * 0.005).w * 4.0, den = 0.0085 * uHaze * (0.35 + 0.9 * n), wv = 0.0;
    for (int k = 0; k < 3; k++) { float q = (length(p - uWo) - uWave[k].x) / uWave[k].z; wv += uWave[k].y * exp(-q * q); } den *= 1.0 + 1.1 * wv;
    vec3 l = vec3(0.012, 0.015, 0.021) + vec3(0.016, 0.008, 0.003) * exp(-p.y * 0.35) + vec3(0.55, 0.22, 0.06) * uOpen * smoothstep(4.0, 7.5, abs(p.x)) * 0.16; l += vec3(0.085, 0.082, 0.078) * wv;
    float g = gobo(p, 0.16); if (g > 0.02) { vec3 q = toLight(p); float sh = max(abs(q.x - 0.5), abs(q.y - 0.5)) > 0.499 ? 1.0 : texture(uShadow, q - vec3(0, 0, 0.001)); l += vec3(0.80, 0.91, 1.06) * (g - uGob * 0.9) * sh * 0.62 * (1.0 + 2.3 * uPunch); }
    for (int k = 0; k < ${SPOTS}; k++) { vec3 q = p - uSp[k].xyz; float d2 = dot(q, q), c = dot(q, uSd[k].xyz) * inversesqrt(d2); l += vec3(1.0, 0.70, 0.42) * (uSp[k].w * 0.045 + max(uSp[k].w - 2.0, 0.0) * 0.10) * smoothstep(uSd[k].w, mix(uSd[k].w, 1.0, 0.6), c) / (1.0 + d2 * 0.035); }
    for (int k = 0; k < ${PHONE ? 4 : 8}; k++) { vec3 q = p - uPt[k].xyz; l += vec3(1.0, 0.40, 0.11) * uPt[k].w * 0.05 / (0.5 + dot(q, q)); }
    float e = exp(-den * dt); s += tr * l * (1.0 - e) * 1.5; tr *= e;
  }
  o = vec4(s, tr);
}`;
const VBLUR_FRAG = `${QUAD_IN}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uVol, 0) - 1; vec2 px = 1.0 / uRes; float d = texture(uTex, vUv).a, w = 0.0; vec4 s = vec4(0);
  for (int i = 0; i < 16; i++) { ivec2 q = ivec2(i & 3, i >> 2) - ivec2(2, 2); float e = texture(uTex, vUv + vec2(q) * px).a, k = 1.0 / (0.02 + abs(d - e) / d * 4.0); s += texelFetch(uVol, clamp(p + q, ivec2(0), m), 0) * k; w += k; }
  o = s / w;
}`;
const COC = `float coc(float d) { return clamp((1.0 / uFocus - 1.0 / d) * uAper * uFocus, -1.0, 1.0); }
vec3 full(vec2 v) { vec4 t = texture(uTex, v), f = texture(uVol, v); vec2 p = vec2(textureSize(uAo, 0)), c0 = floor(v * p + 0.5); float a = 0.0; for (int i = 0; i < 4; i++) a += texture(uAo, (c0 + vec2(i & 1, i >> 1) * 2.0 - 1.0) / p).r * 0.25; return t.rgb * mix(a, 1.0, smoothstep(1.0, 4.0, max(t.r, max(t.g, t.b)))) * f.a + f.rgb; }`;
const PRE_FRAG = `${QUAD_IN}${COC}
void main() { vec2 p = 0.5 / uRes; vec3 s = vec3(0); float w = 0.0; for (int i = 0; i < 4; i++) { vec3 c = full(vUv + (vec2(i & 1, i >> 1) - 0.5) * p); float k = 1.0 / (1.0 + max(c.r, max(c.g, c.b))); s += c * k; w += k; } o = vec4(min(s / w, 7.0), coc(texture(uTex, vUv).a)); }`;
const BLUR_FRAG = `${QUAD_IN}
void main() {
  vec4 c = texture(uTex, vUv); vec3 s = c.rgb; float w = 1.0, big = abs(c.a);
  for (int i = 1; i < ${PHONE ? 20 : 38}; i++) {
    float f = float(i), r = sqrt(f / ${PHONE ? '20.0' : '38.0'}), a = f * 2.39996; vec2 q = vec2(cos(a) * uRes.y / uRes.x, sin(a)) * r * 0.021;
    vec4 t = texture(uTex, vUv + q); float k = abs(t.a); if (t.a > c.a) k = min(k, abs(c.a));   // what lies behind does not spread over what is in front
    float m = smoothstep(r - 0.15, r + 0.10, k); s += t.rgb * m; w += m; if (t.a < 0.0) big = max(big, k * m);
  }
  o = vec4(s / w, big);
}`;
const POST_FRAG = `${QUAD_IN}${COC}
uniform float uExp;
void main() {
  // the shell of a kick bends what is seen through its edge
  vec3 rd = ray(vUv), w = uWo - uCam; float al = dot(w, rd); vec3 q = w - rd * al; float b = length(q); vec2 dir = vec2(dot(q, uRight), dot(q, uUp)) / max(b, 1e-3), uv = vUv; float lit = 0.0;
  for (int k = 0; k < 3; k++) { float x = (b - uWave[k].x) / (uWave[k].z * 1.7), e = exp(-x * x) * uWave[k].y * step(0.0, al); uv += dir * x * e * 0.026 * smoothstep(0.0, 0.10, min(min(vUv.x, vUv.y), min(1.0 - vUv.x, 1.0 - vUv.y))) * vec2(uRes.y / uRes.x, 1.0); lit += e; }
  vec4 t = texture(uTex, uv), bl = texture(uBlur, uv); vec3 c = mix(full(uv), bl.rgb, smoothstep(0.10, 0.40, max(abs(coc(t.a)), bl.a)));
  c += c * lit * 0.55 + vec3(0.010, 0.011, 0.013) * lit;
  vec2 v = vUv - 0.5; c *= 1.0 - 0.95 * dot(v, v);
  c *= uExp; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
  c += (ign(gl_FragCoord.xy) - 0.5) / 255.0; o = vec4(c, 1.0);
}`;
// dust thrown off the cones, motes that hang in the light, and the glint of the tweeters
const DUST_VERT = `${HEAD}${SUN}
uniform sampler2D uT; uniform vec3 uCam, uRight, uUp, uFwd, uWo; uniform vec2 uTan, uShift, uRes; uniform vec4 uBurst[4]; uniform float uTime, uKind, uSpeed, uFine, uFocus, uAper; uniform vec2 uList; uniform vec4 uSp[${SPOTS}], uSd[${SPOTS}];
out vec2 vQ; out vec4 vC; out float vD; flat out float vS;
vec4 h4(float n) { return fract(sin(vec4(n, n + 1.7, n + 3.1, n + 5.3) * vec4(12.9898, 78.233, 37.719, 94.673)) * 43758.5453); }
vec3 lit(vec3 p) { vec3 c = vec3(0.10, 0.085, 0.07); float g = gobo(p, 0.15); vec3 q = toLight(p); if (max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.499) g *= textureLod(uShadow, q - vec3(0, 0, 0.001), 0.0); c += vec3(0.80, 0.91, 1.06) * g * 1.5;
  for (int k = 0; k < ${SPOTS}; k++) { vec3 e = p - uSp[k].xyz; float d2 = dot(e, e); c += vec3(1.0, 0.7, 0.42) * uSp[k].w * 0.5 * smoothstep(uSd[k].w, 1.0, dot(e, uSd[k].xyz) * inversesqrt(d2)) / (1.0 + d2 * 0.03); } return c; }
void main() {
  vec2 q = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1) * 2.0 - 1.0; float id = float(gl_InstanceID); vec4 h = h4(id * 0.731 + 0.17), g = h4(id * 0.397 + 5.1); vec3 P = vec3(0); float sz = 0.0; vC = vec4(0); vQ = q; vS = h.x;
  if (uKind < 0.5) {
    int s = gl_InstanceID & 3; vec4 b = uBurst[s]; int e = int(texelFetch(uT, ivec2(int(h.x * uList.x), 4), 0).x + 0.5);
    vec4 m = texelFetch(uT, ivec2(e, 0), 0), a = texelFetch(uT, ivec2(e, 1), 0), c = texelFetch(uT, ivec2(e, 2), 0); float t = b.x - length(c.xyz - uWo) / uSpeed - h.w * 0.04, fine = uFine;
    if (t > 0.0 && t < 1.6 && b.y > 0.0) {
      vec3 u = normalize(abs(a.y) > 0.9 ? cross(a.xyz, vec3(1, 0, 0)) : cross(a.xyz, vec3(0, 1, 0))), v = cross(a.xyz, u); float an = h.y * 6.2832, out1 = 1.0 - exp(-t * mix(3.2, 2.0, fine)); vec3 rd = u * cos(an) + v * sin(an);
      P = c.xyz + m.xyz + rd * c.w * (0.35 + 0.55 * h.z + 0.55 * out1) + a.xyz * (0.05 + c.w * (0.6 + 1.5 * g.y) * b.y * out1) + vec3(sin(t * 3.0 + g.z * 6.0), 0.0, cos(t * 2.6 + g.w * 6.0)) * 0.10 * t; P.y += (0.10 * t - 0.30 * t * t * fine);
      sz = mix((0.10 + 0.42 * out1) * (0.5 + 0.45 * c.w), 0.003 + 0.005 * g.z * g.z, fine); float al = mix(0.20, 0.9, fine) * b.y * smoothstep(0.0, 0.04, t) * exp(-t * mix(3.0, 2.4, fine)) * smoothstep(1.6, 1.0, t);
      vC = vec4(lit(P) * vec3(0.95, 0.86, 0.74) * mix(0.75, 2.4, fine), al); vS = fine > 0.5 ? -1.0 : h.x;
    }
  } else if (uKind < 1.5) {
    vec3 w = vec3(14.0, 11.0, 14.0), c = uCam + uFwd * 6.5; P = (h.xyz - 0.5) * w + vec3(sin(uTime * 0.11 + g.x * 6.3), -uTime * 0.035 * (0.5 + g.y), cos(uTime * 0.09 + g.z * 6.3)) * vec3(0.7, 1.0, 0.7);
    P.y += 0.25 * sin(uTime * 0.2 + g.w * 6.3); P = c + mod(P - c + w * 0.5, w) - w * 0.5; vec3 d = P - uWo; float dl = length(d); for (int s = 0; s < 4; s++) { float f = uBurst[s].x * uSpeed * 0.5 - dl; P += d / max(dl, 0.3) * uBurst[s].y * 0.45 * smoothstep(0.0, 1.5, f) * exp(-uBurst[s].x * 2.5); }
    vec3 L = lit(P); sz = 0.003 + 0.006 * g.w * g.w; float z = dot(P - uCam, uFwd); vec3 e = (w * 0.5 - abs(P - c)); vC = vec4(L * 0.9, 0.34 * smoothstep(0.02, 0.9, h.w) * smoothstep(0.8, 2.6, z) * smoothstep(0.0, 1.0, min(e.x, min(e.y, e.z))) * step(0.0, P.y)); vS = -1.0;
  } else {
    int e = int(texelFetch(uT, ivec2(gl_InstanceID, 4), 0).y + 0.5); vec4 a = texelFetch(uT, ivec2(e, 1), 0), c = texelFetch(uT, ivec2(e, 2), 0), m = texelFetch(uT, ivec2(e, 0), 0); P = c.xyz + m.xyz + a.xyz * c.w * 0.45; vec3 to = uCam - P; float dl = length(to); P += to / dl * 0.12; float k = a.w * smoothstep(0.0, 0.3, dot(to / dl, a.xyz)); sz = k > 0.03 ? (0.16 + 0.030 * dl) * (0.5 + 0.7 * k) * (0.5 + 0.9 * h.x * h.x) : 0.0; vC = vec4(vec3(1.0, 0.92, 0.78) * k, 0.0); vS = -2.0;
  }
  vec3 d = P - uCam; float z = dot(d, uFwd); vD = length(d); vec2 p = vec2(dot(d, uRight), dot(d, uUp)) / uTan; if (vS < -0.5 && vS > -1.5) { float mn = 1.9 * z / uRes.y * uTan.y, bl = min(abs(1.0 / uFocus - 1.0 / vD) * uAper * uFocus, 1.0) * 0.042 * uTan.y * z * 0.8, s = sqrt(sz * sz + mn * mn + bl * bl); vC.a *= clamp(sz * sz / (s * s) * 3.0 + 0.02, 0.0, 1.0) * smoothstep(30.0, 5.0, z); vS = bl > mn * 2.0 ? -1.2 : -1.0; sz = s; }
  gl_Position = sz <= 0.0 || z < 0.2 ? vec4(3, 3, 3, 1) : vec4(p + q * sz / uTan, 0.0, z); gl_Position.xy += uShift * max(z, 0.0);
}`;
const DUST_FRAG = `${HEAD}in vec2 vQ; in vec4 vC; in float vD; flat in float vS; out vec4 o; uniform sampler2D uTex, uNoise; uniform vec2 uRes;
void main() {
  float d = texture(uTex, gl_FragCoord.xy / uRes).a, r = length(vQ); 
  if (vS < -1.5) { vec2 q = vec2(vQ.x + vQ.y, vQ.y - vQ.x) * 0.707; float k = exp(-r * r * 90.0) * 1.3 + 0.16 * exp(-r * r * 9.0) + (exp(-abs(q.x) * 38.0) * exp(-abs(q.y) * 5.0) + exp(-abs(q.y) * 38.0) * exp(-abs(q.x) * 5.0)) * 0.55; o = vec4(vC.rgb * k * smoothstep(1.0, 0.7, r) * smoothstep(-0.25, 0.05, d - vD), 0.0); return; }
  float a = vC.a; if (vS < 0.0) { a *= (vS < -1.1 ? smoothstep(1.0, 0.82, r) * (0.7 + 0.5 * r) : smoothstep(1.0, 0.1, r)) * smoothstep(-0.02, 0.1, d - vD); vec3 c = vC.rgb * a; o = vec4(pow(c / (1.0 + c), vec3(0.6)) * step(0.0005, a), 1.0); return; } else a *= smoothstep(1.0, 0.0, r) * smoothstep(0.30, 0.75, texture(uNoise, vQ * 0.13 + vS * 7.0).x + 0.25) * smoothstep(0.0, 0.45, d - vD + 0.1);
  o = vec4(vC.rgb * a, a);
}`;
const NOISE_FRAG = `${HEAD}in vec2 vUv; out vec4 o;
float h(ivec2 p, int per, int s) { p = ((p % per) + per) % per; uint x = uint(p.x + p.y * 733 + s * 9176) * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return float((x >> 22u) ^ x) / 4294967295.0; }
float n(vec2 p, int per, int s) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i, per, s), h(i + ivec2(1, 0), per, s), f.x), mix(h(i + ivec2(0, 1), per, s), h(i + ivec2(1, 1), per, s), f.x), f.y); }
float fb(vec2 u, int per, int s) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(u * float(per), per, s + i); per *= 2; a *= 0.5; } return v; }
void main() { o = vec4(fb(vUv, 6, 1), n(vUv * 256.0, 256, 9) * 0.6 + n(vUv * 128.0, 128, 5) * 0.4, fb(vUv, 20, 20), fb(vUv, 9, 33)); }`;
const GRAD_FRAG = `${HEAD}in vec2 vUv; out vec4 o; uniform sampler2D uTex;
float a(vec2 d) { vec4 t = textureLod(uTex, vUv + d, 0.0); return t.z + 0.35 * t.y; } float b(vec2 d) { return textureLod(uTex, vUv + d, 0.0).x; }
void main() { vec2 e = vec2(1.0 / 512.0, 0); o = vec4(a(e) - a(-e), a(e.yx) - a(-e.yx), (b(e) - b(-e)) * 3.0, (b(e.yx) - b(-e.yx)) * 3.0) * 5.0; }`;

/** Builds the solid in one buffer: place, normal, surface coordinates, then part, finish, how far it follows its part, and shade. */
class Solid {
  constructor(n) { this.v = new Float32Array(n * 12); this.n = 0; this.i = []; this.glass = []; this.o = [0, 0, 0]; this.x = [1, 0, 0]; this.y = [0, 1, 0]; this.z = [0, 0, 1]; this.st = []; this.part = 0; this.ao = 1; this.uo = [0, 0]; }
  push(o, x = null, y = null) {
    this.st.push([this.o, this.x, this.y, this.z]); const t = this.at(o), d = (v) => [0, 1, 2].map((i) => this.x[i] * v[0] + this.y[i] * v[1] + this.z[i] * v[2]);
    if (x) { const X = d(x), Y = d(y); this.x = X; this.y = Y; this.z = cross(X, Y); } this.o = t;
  }
  pop() { [this.o, this.x, this.y, this.z] = this.st.pop(); }
  at(p) { const { o, x, y, z } = this; return [o[0] + x[0] * p[0] + y[0] * p[1] + z[0] * p[2], o[1] + x[1] * p[0] + y[1] * p[1] + z[1] * p[2], o[2] + x[2] * p[0] + y[2] * p[1] + z[2] * p[2]]; }
  put(px, py, pz, nx, ny, nz, u, v, mat, w = 0, ao = 1) {
    if ((this.n + 1) * 12 > this.v.length) { const b = new Float32Array(Math.ceil(this.v.length * 1.5)); b.set(this.v); this.v = b; }
    const { o, x, y, z } = this, V = this.v, k = this.n * 12;
    V[k] = o[0] + x[0] * px + y[0] * py + z[0] * pz; V[k + 1] = o[1] + x[1] * px + y[1] * py + z[1] * pz; V[k + 2] = o[2] + x[2] * px + y[2] * py + z[2] * pz;
    V[k + 3] = x[0] * nx + y[0] * ny + z[0] * nz; V[k + 4] = x[1] * nx + y[1] * ny + z[1] * nz; V[k + 5] = x[2] * nx + y[2] * ny + z[2] * nz;
    V[k + 6] = u + this.uo[0]; V[k + 7] = v + this.uo[1]; V[k + 8] = this.part; V[k + 9] = mat; V[k + 10] = w; V[k + 11] = ao * this.ao; return this.n++;
  }
  tri(a, b, c, mat) { (mat === M.GLASS ? this.glass : this.i).push(a, b, c); }
  quad(p, n, l, mat, w = 0, ao = 1) { const k = p.map((q, i) => this.put(...q, ...(n[0].length ? n[i] : n), ...l[i], mat, Array.isArray(w) ? w[i] : w, Array.isArray(ao) ? ao[i] : ao)); this.tri(k[0], k[1], k[2], mat); this.tri(k[0], k[2], k[3], mat); }
  /** Normals along a profile of [out, height]: shared where it is smooth, taken from the longer face at a bevel. */
  static prof(P) {
    const n = P.length - 1, S = [], L = []; for (let j = 0; j < n; j++) { const a = P[j], b = P[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; L.push(l); S.push([(a[1] - b[1]) / l, (b[0] - a[0]) / l]); }
    return S.map((s, j) => [j - 1, j + 1].map((q) => { const t = S[q]; if (!t || s[0] * t[0] + s[1] * t[1] < 0.35) return s; if (L[j] > L[q] * 2.5) return s; if (L[q] > L[j] * 2.5) return t; const x = s[0] + t[0], y = s[1] + t[1], l = Math.hypot(x, y); return [x / l, y / l]; }));
  }
  /** Turned on a lathe round the local z axis; profile [radius, height] from the middle outwards. */
  lathe(P, { seg = 24, mat = 4, w = 0, ao = 1, x = 0, y = 0, z = 0, s0 = null }) {
    if (PHONE) seg = Math.max(8, Math.round(seg * 0.62)); const nr = Solid.prof(P), at = (q, j) => (Array.isArray(q) ? q[j] : q); let s = s0 ?? P[0][0], last = null, lk = null;
    for (let j = 0; j < P.length - 1; j++) {
      const m = at(mat, Math.min(j, Array.isArray(mat) ? mat.length - 1 : 0)), [A, B] = nr[j], l = Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]), row = (q, N, sv) => {
        const k = this.n; for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, c = Math.cos(a), d = Math.sin(a); this.put(x + P[q][0] * c, y + P[q][0] * d, z + P[q][1], N[0] * c, N[0] * d, N[1], sv * c, sv * d, m, at(w, q), at(ao, q)); } return k; };
      const same = last && last[0] === m && Math.abs(last[1][0] - A[0]) + Math.abs(last[1][1] - A[1]) < 1e-4, k0 = same ? lk : row(j, A, s), k1 = row(j + 1, B, s + l); s += l;
      for (let i = 0; i < seg; i++) { this.tri(k0 + i, k1 + i, k1 + i + 1, m); this.tri(k0 + i, k1 + i + 1, k0 + i + 1, m); } last = [m, B]; lk = k1;
    }
  }
  /** The same idea round a rectangle: a frame whose sides are mitred at the corners. */
  frame(hw, hh, P, { mat = 0, x = 0, y = 0, z = 0, w = 0, ao = 1, soft = true }) {
    const nr = Solid.prof(P), at = (q, j) => (Array.isArray(q) ? q[j] : q);
    for (let s = 0; s < 4; s++) { const c = [1, 0, -1, 0][s], d = [0, 1, 0, -1][s], a = s % 2 ? hh : hw, b = s % 2 ? hw : hh; let u = s * 3.7;
      for (let j = 0; j < P.length - 1; j++) {
        const m = at(mat, Array.isArray(mat) ? Math.min(j, mat.length - 1) : 0), q = [], n = [], l = [], W = [], A = [], du = Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]);
        for (const [k, e] of [[j, -1], [j + 1, -1], [j + 1, 1], [j, 1]]) { const [o, h] = P[k], r = a + o, t = (b + o) * e, N = nr[j][k - j]; q.push([x + c * r - d * t, y + d * r + c * t, z + h]); n.push([c * N[0], d * N[0], N[1]]); l.push([u + (k - j) * du, t]); W.push(at(w, k)); A.push(at(ao, k)); }
        this.quad(q, n, l, m, W, A); u += du;
      } }
  }
  /** A block with its edges taken off. */
  box(x0, y0, z0, x1, y1, z1, mat, b = 0.02, { ao = 1, side = mat, w = 0 } = {}) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1], id = [], faces = [[1, 2, 0], [2, 0, 1], [0, 1, 2]];
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) { const p = [0, 1, 2].map((k) => ((c >> k) & 1 ? hi[k] - (k === a ? 0 : b) : lo[k] + (k === a ? 0 : b))), n = [0, 0, 0]; n[a] = (c >> a) & 1 ? 1 : -1; const u = a === 0 ? [p[2], p[1]] : a === 1 ? [p[2], p[0]] : [p[0], p[1]]; id.push(this.put(...p, ...n, ...u, a === 2 ? mat : side, w, ao)); }
    const g = (c, a) => id[c * 3 + a];
    for (const [u, v, a] of faces) for (const s of [0, 1]) { const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => g((i << u) | (j << v) | (s << a), a)); this.tri(q[0], q[1], q[2], mat); this.tri(q[0], q[2], q[3], mat); }
    for (const [u, v, a] of faces) for (const i of [0, 1]) for (const j of [0, 1]) { const c = (i << u) | (j << v), e = c | (1 << a); this.tri(g(c, u), g(e, u), g(e, v), mat); this.tri(g(c, u), g(e, v), g(c, v), mat); }
    for (let c = 0; c < 8; c++) this.tri(g(c, 0), g(c, 1), g(c, 2), mat);
  }
  /** A board from x0,y0 to x1,y1 with a round hole. */
  holed(x0, y0, x1, y1, z, cx, cy, r, seg, mat, ao = 1) {
    if (PHONE) seg = Math.max(8, Math.round(seg * 0.62)); const as = []; for (let i = 0; i < seg; i++) as.push((i / seg) * TAU);
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) as.push((Math.atan2(y - cy, x - cx) + TAU) % TAU); as.sort((a, b) => a - b);
    const k = this.n; for (const a of [...as, as[0]]) { const c = Math.cos(a), s = Math.sin(a), t = Math.min(c > 1e-9 ? (x1 - cx) / c : c < -1e-9 ? (x0 - cx) / c : 1e9, s > 1e-9 ? (y1 - cy) / s : s < -1e-9 ? (y0 - cy) / s : 1e9); for (const q of [r, t]) this.put(cx + c * q, cy + s * q, z, 0, 0, 1, cx + c * q, cy + s * q, mat, 0, q === r ? ao * 0.55 : ao); }
    for (let i = 0; i < as.length; i++) { const a = k + i * 2; this.tri(a, a + 1, a + 3, mat); this.tri(a, a + 3, a + 2, mat); }
  }
  /** A round bar along a line of points. */
  tube(P, r, { seg = 8, mat = 13, w = 0, ao = 1, up = [0, 1, 0] } = {}) {
    let s = 0; const k = this.n, n = P.length; P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], t = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = nrm(cross(Math.abs(dot3(t, up)) > 0.95 ? [1, 0, 0] : up, t)), v = cross(t, u), R = typeof r === 'function' ? r(i / (n - 1)) : r; if (i) s += Math.hypot(...p.map((q, j) => q - P[i - 1][j]));
      for (let j = 0; j <= seg; j++) { const c = Math.cos((j / seg) * TAU), d = Math.sin((j / seg) * TAU), N = [0, 1, 2].map((q) => u[q] * c + v[q] * d); this.put(p[0] + N[0] * R, p[1] + N[1] * R, p[2] + N[2] * R, ...N, (j / seg) * TAU * R, s, mat, w, ao); } });
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = k + i * (seg + 1) + j, b = a + seg + 1; this.tri(a, b, b + 1, mat); this.tri(a, b + 1, a + 1, mat); }
  }
}

/** Everything in the nave. Needs no GL: the logic runs on the lists it leaves behind. */
function build() {
  let sd = 77; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)], lite = PHONE ? 0.6 : 1;
  const S = new Solid(PHONE ? 2e5 : 4e5), cabs = [], drv = [], valves = [], banks = [], parts = []; let far = 1;
  const part = (c = [0, 0, 0], R = 1, axis = null, tone = rnd()) => { const i = parts.length; parts.push({ c: S.at(c), R, axis: axis || S.z, tone, seed: rnd(), cab: cabs.length ? cabs[cabs.length - 1] : null }); S.part = i; return i; };
  const still = part([0, 0, 0], 1, [0, 1, 0], 0.5); parts[still].cab = null;
  const on = (kind, p, R, x = {}) => { drv.push({ p, kind, R, cab: cabs[cabs.length - 1], c: parts[p].c, e: 0, v: 0, g: 0, ...x }); return p; };
  const screw = (x, y, z, r, mat = M.IRON) => { if (far < 0.75 || (PHONE && r < 0.05)) return; S.lathe(r > 0.036 ? [[0, r * 0.35], [r * 0.45, r * 0.4], [r * 0.5, r * 0.75], [r * 0.85, r * 0.7], [r, r * 0.4], [r, -0.02]] : [[0, r * 0.75], [r * 0.8, r * 0.7], [r, r * 0.3], [r, -0.01]], { seg: 9, mat, x, y, z }); };

  // ---- the drivers ----
  /** A cone loudspeaker of outer radius R let into a board at height z. */
  const cone = (x, y, z, R, kind = R > 0.5 ? 'w' : 'm') => {
    const keep = S.part, seg = Math.round((R > 1.2 ? (PHONE ? 96 : 72) : R > 0.6 ? 40 : R > 0.3 ? 28 : 21) * far), D = R * (R > 1 ? 0.40 : 0.44), style = rnd(), pleat = R > 0.55 && rnd() < 0.42, fine = R > 0.45 && far > 0.7;
    S.push([x, y, z]); const p = part([0, 0, 0], R); on(kind, p, R); S.uo = [0, 0];
    const rn = 0.20 * R, ro = 0.71 * R, n = R > 1 ? 13 : fine ? 9 : 6, P = [], ao = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push([mix(rn * 0.85, ro, t), -D + (D - 0.02 * R) * Math.pow(t, 0.78)]); ao.push(mix(0.34, 1, Math.pow(t, 0.75))); }
    S.lathe(P, { seg, mat: M.CONE, w: 1, ao, s0: rn * 0.85 });
    const cz = -D + 0.05 * R, dome = []; const cr = (style < 0.5 ? 0.27 : 0.22) * R; for (let i = 0; i <= (fine ? 7 : 4); i++) { const a = (i / (fine ? 7 : 4)) * 1.35; dome.push([cr * Math.sin(a) / Math.sin(1.35), cz + 0.06 * R + cr * 0.62 * (Math.cos(a) - Math.cos(1.35))]); } dome.push([cr * 1.05, cz + 0.045 * R], [cr * 1.12, cz]);
    S.lathe(dome, { seg, mat: kind === 'm' && style > 0.6 ? M.ALU : style > 0.82 ? M.BRASS : M.CAP, w: 1, ao: 0.72 });
    const su = [], sw = [], m = R > 1 ? 12 : fine ? 9 : 5, s0 = 0.70 * R, s1 = 0.875 * R; for (let i = 0; i <= m; i++) { const t = i / m; su.push([mix(s0, s1, t), pleat ? 0.005 * R + 0.028 * R * (0.5 - 0.5 * Math.cos(t * TAU * 3)) : 0.082 * R * Math.pow(Math.sin(Math.PI * t), 0.8) - 0.004 * R]); sw.push(1 - t); }
    S.lathe(su, { seg, mat: pleat ? M.PLEAT : M.SURR, w: sw, ao: 0.95 });
    const met = kind === 'm' ? pick([M.CHROME, M.ALU, M.BRASS]) : pick([M.CHROME, M.IRON, M.ALU, M.BRASS, M.IRON]);
    S.lathe([[0.865 * R, 0], [0.875 * R, 0.034 * R], [0.90 * R, 0.046 * R], [0.925 * R, 0.034 * R]], { seg, mat: M.RUBBER });
    S.lathe([[0.920 * R, 0.028 * R], [0.938 * R, 0.040 * R], [0.960 * R, 0.044 * R], [0.982 * R, 0.038 * R], [R, 0.020 * R], [R, -0.02]], { seg, mat: met });
    if (fine) for (let i = 0, k = R > 1.2 ? 12 : 8; i < k; i++) { const a = ((i + 0.5) / k) * TAU; screw(0.955 * R * Math.cos(a), 0.955 * R * Math.sin(a), 0.043 * R, 0.027 * R, met === M.IRON ? M.CHROME : M.IRON); }
    S.pop(); S.part = keep; return p;
  };
  /** A bullet tweeter: a polished shell round a pointed plug. */
  const bullet = (x, y, z, R) => {
    const keep = S.part, seg = Math.round(30 * Math.max(0.7, far)); S.push([x, y, z]); const p = part([0, 0, 0], R); on('t', p, R); const met = pick([M.CHROME, M.CHROME, M.BRASS]);
    S.lathe([[0, 0.50 * R], [0.06 * R, 0.47 * R], [0.14 * R, 0.33 * R], [0.20 * R, 0.10 * R], [0.20 * R, -0.25 * R]], { seg, mat: met, w: 1, ao: [1, 1, 0.9, 0.7, 0.4] });
    S.lathe([[0.26 * R, -0.25 * R], [0.30 * R, -0.05 * R], [0.42 * R, 0.14 * R], [0.62 * R, 0.25 * R], [0.80 * R, 0.28 * R], [0.94 * R, 0.24 * R], [R, 0.14 * R], [R, -0.02]], { seg, mat: met, ao: [0.3, 0.5, 0.8, 1, 1, 1, 1, 1] }); S.pop(); S.part = keep;
  };
  /** A round horn, turned from wood or spun from brass. */
  const horn = (x, y, z, R, wood = true) => {
    const keep = S.part, seg = Math.round((R > 0.9 ? 64 : 44) * far), n = far > 0.7 ? 15 : 9, P = [], ao = []; S.push([x, y, z]); const p = part([0, 0, 0], R); on('h', p, R); const dep = 1.15 * R, mat = wood ? M.TURNED : M.BRASS;
    S.lathe([[0, 0.02 - dep], [0.06 * R, -0.03 - dep], [0.10 * R, -dep]], { seg: 16, mat: M.BRASS, w: 1, ao: 0.4 });
    for (let i = 0; i <= n; i++) { const t = i / n, q = Math.pow(t, 1.25); P.push([R * (0.09 * Math.exp(q * 2.33)) * 0.99 - 0.0 * R, -dep + dep * 1.16 * Math.pow(t, 0.86)]); ao.push(mix(0.10, 1, Math.pow(t, 0.9))); }
    S.lathe(P, { seg, mat, w: 1, ao }); const e = P[n];
    S.lathe([[e[0], e[1]], [e[0] + 0.03 * R, e[1] + 0.018 * R], [e[0] + 0.07 * R, e[1] + 0.006 * R], [e[0] + 0.085 * R, e[1] - 0.05 * R], [e[0] + 0.03 * R, e[1] - 0.16 * R], [e[0] - 0.14 * R, -0.03]], { seg, mat: wood ? [M.TURNED] : [M.BRASS], w: 1 }); S.pop(); S.part = keep;
  };
  /** A cluster of square horns fanned out from one throat. */
  const multicell = (x, y, z, w, h, cols, rows) => {
    const keep = S.part; S.push([x, y, z]); const p = part([0, 0, 0], h / 2); on('h', p, h / 2); S.uo = [rnd() * 9, rnd() * 9]; const da = 0.30, Rad = (w / 2) / Math.sin(da * cols / 2), hs = Rad * Math.sin(da / 2) * 0.985, vs = Math.min(hs * 1.15, h / rows / 2 * 0.98), db = 2 * Math.asin(vs / Rad), n = far > 0.7 ? 7 : 4, back = -Rad * Math.cos(da * (cols - 1) / 2) + 0.12;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const a = (c - (cols - 1) / 2) * da, b = (r - (rows - 1) / 2) * db, d = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], X = nrm([Math.cos(a), 0, -Math.sin(a)]), Y = cross(d, X), ring = (t, g) => { const q = Rad * mix(0.22, 1, t), k = mix(0.13, 1, Math.pow(t, 1.5)), o = [d[0] * q, d[1] * q, d[2] * q + back]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [0, 1, 2].map((m) => o[m] + X[m] * i * (hs * k + g) + Y[m] * j * (vs * k + g))); };
      for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, A = ring(t0, -0.012), B = ring(t1, -0.012), a0 = mix(0.14, 1, t0 ** 0.8), a1 = mix(0.14, 1, t1 ** 0.8);
        for (let s = 0; s < 4; s++) { const u = (s + 1) % 4, N = s % 2 ? X.map((v) => v * (s === 1 ? -1 : 1)) : Y.map((v) => v * (s === 0 ? 1 : -1)), t = N.map((v, k) => v * 0.82 + d[k] * 0.5), q = nrm(t); S.quad([A[s], A[u], B[u], B[s]], q, [[0, t0], [1, t0], [1, t1], [0, t1]].map(([i2, j2]) => [(i2 - 0.5) * hs * 2 + c, j2 * Rad + r * 1.3]), M.HORN, 1, [a0, a0, a1, a1]); } 
        const edge = [r === 0, c === cols - 1, r === rows - 1, c === 0]; if (!edge.some(Boolean)) continue; const A2 = ring(t0, 0.012), B2 = ring(t1, 0.012);
        for (let s = 0; s < 4; s++) if (edge[s]) { const u = (s + 1) % 4, N = s % 2 ? X.map((v) => v * (s === 1 ? 1 : -1)) : Y.map((v) => v * (s === 0 ? -1 : 1)); S.quad([A2[s], A2[u], B2[u], B2[s]], N, [[0, t0], [1, t0], [1, t1], [0, t1]].map(([i2, j2]) => [i2, j2 * Rad]), M.HORN, 1, [0.5, 0.5, 0.9, 0.9]); } }
      const I = ring(1, -0.012), O = ring(1, 0.014).map((q) => q.map((v, k) => v + d[k] * 0.012)); for (let s = 0; s < 4; s++) { const u = (s + 1) % 4; S.quad([I[s], O[s], O[u], I[u]], d, [[0, 0], [0.03, 0], [0.03, 1], [0, 1]], M.HORN, 1); }
    }
    S.lathe([[0, 0], [0.16, 0], [0.2, -0.05], [0.2, -0.6]], { seg: 24, mat: M.IRON, z: back + Rad * 0.22, w: 1, ao: 0.4 }); S.uo = [0, 0]; S.pop(); S.part = keep;
  };

  // ---- valves and amplifiers ----
  /** One valve standing on y; s is its height. */
  const valve = (x, y, z, s, key, hi = false, fat = 0) => {
    const keep = S.part, seg = hi ? 30 : 14; S.push([x, y, z], [0, 0, 1], [1, 0, 0]); const p = part([0, 0, s * 0.5], s, null, rnd()); S.pop(); valves.push({ p, key, c: parts[p].c, g: 0, s, cab: cabs[cabs.length - 1] });
    S.push([x, y, z], [0, 0, 1], [1, 0, 0]);   // local z now points up
    S.lathe([[0.235 * s, 0.30 * s], [0.245 * s, 0.285 * s], [0.25 * s, 0.10 * s], [0.27 * s, 0.085 * s], [0.27 * s, 0.02 * s], [0.30 * s, 0.0]].map(([r, h]) => [r * 0.86, h]), { seg, mat: [M.BRASS, M.BRASS, M.IRON, M.IRON, M.CHROME] });
    const H = 1.30 * s, pr = fat ? [[0, 1], [0.05, 0.995], [0.11, 0.97], [0.135, 0.93], [0.14, 0.86], [0.17, 0.80], [0.245, 0.72], [0.285, 0.62], [0.295, 0.52], [0.27, 0.40], [0.22, 0.30], [0.195, 0.215]] : [[0, 1], [0.06, 0.993], [0.13, 0.965], [0.185, 0.91], [0.215, 0.84], [0.222, 0.72], [0.222, 0.5], [0.222, 0.36], [0.205, 0.215]];
    S.lathe(pr.map(([r, h]) => [r * s, h * H]), { seg, mat: M.GLASS, w: pr.map((q) => q[1]) });
    const bx = fat ? 0.17 : 0.135, by = fat ? 0.085 : 0.095, z0 = 0.37 * s, z1 = (fat ? 0.84 : 0.98) * s; 
    { const m = hi ? 6 : 2, e = hi ? 36 : 12, rows = []; for (let j = 0; j <= m; j++) { const v = j / m, k0 = S.n; rows.push(k0); for (let i = 0; i <= e; i++) { const a = (i / e) * TAU, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 5 + Math.abs(d) ** 5) ** -0.2, rib = hi ? 1 + 0.045 * Math.cos(a * 12) : 1; S.put(c * q * bx * s * rib, d * q * by * s * rib, mix(z0, z1, v), ...nrm([c * Math.abs(c) ** 2.2 / bx - (hi ? 1.6 * Math.sin(a * 12) * -d : 0), d * Math.abs(d) ** 2.2 / by - (hi ? 1.6 * Math.sin(a * 12) * c : 0) * 1, 0]), a * 0.3, v * s, M.PLATE, 0.45, 0.25 + 1.5 * Math.sin(Math.PI * v) * (0.55 + 0.45 * Math.abs(d))); } } for (let j = 0; j < m; j++) for (let i = 0; i < e; i++) { const a = rows[j] + i, b2 = rows[j + 1] + i; S.tri(a, a + 1, b2 + 1, M.PLATE); S.tri(a, b2 + 1, b2, M.PLATE); } } if (hi) { for (const q of [-1, 1]) { S.box(q * bx * s - 0.012 * s, -by * 1.25 * s, z0, q * bx * s + 0.012 * s, by * 1.25 * s, z1, M.PLATE, 0.005 * s, { w: 0.7 });  } }
    S.lathe([[0, z1 + 0.05 * s], [0.18 * s, z1 + 0.05 * s], [0.18 * s, z1 + 0.035 * s]], { seg: 12, mat: M.PLATE, w: 0.9 }); S.lathe([[0, z0 - 0.02 * s], [0.18 * s, z0 - 0.02 * s], [0.18 * s, z0 - 0.035 * s]], { seg: 12, mat: M.PLATE, w: 0.9 });
    const wr = hi ? 0.0075 * s : 0.012 * s; for (const q of [-1, 1]) S.tube([[q * 0.045 * s, 0, z0 - 0.05 * s], [q * 0.05 * s, 0.0, z1], [q * 0.03 * s, 0, z1 + 0.10 * s], [0, 0, z1 + 0.13 * s]], wr, { seg: 5, mat: M.WIRE, up: [0, 1, 0] });
    if (hi) for (const q of [-1, 1]) S.tube([[q * bx * 1.0 * s, by * 1.0 * s, 0.27 * s], [q * bx * 1.05 * s, by * 1.3 * s, z1 + 0.06 * s]], 0.006 * s, { seg: 5, mat: M.CHROME }); S.tube([[0, by * 1.05 * s, z0 - 0.04 * s], [0, by * 0.9 * s, z0 + 0.0 * s]], 0.02 * s, { seg: 5, mat: M.WIRE });
    S.pop(); S.part = keep;
  };
  const knob = (x, y, z, r) => { S.lathe([[0, 0.9 * r], [0.72 * r, 0.9 * r], [0.82 * r, 0.8 * r], [0.9 * r, 0.25 * r], [1.15 * r, 0.12 * r], [1.15 * r, 0]], { seg: 18, mat: [M.ALU, M.CHROME, M.IRON, M.IRON, M.CHROME], x, y, z }); };
  /** A moving-coil meter with its own needle. */
  const meter = (x, y, z, hw) => {
    const keep = S.part, hh = hw * 0.74; S.frame(hw, hh, [[-0.10 * hw, 0.0], [-0.06 * hw, 0.10 * hw], [0.06 * hw, 0.12 * hw], [0.12 * hw, 0.06 * hw], [0.12 * hw, -0.02]], { mat: M.CHROME, x, y, z }); const k = 1 / hw * 0.92;
    S.quad([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => [x + a, y + b, z + 0.01]), [0, 0, 1], [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => [a * k * 1.0, b * k + 0.08]), M.VU);
    S.push([x, y, z]); const p = part([0, 0, 0], hw, S.x); S.pop(); on('v', p, hw); const b0 = -hh * 0.92, L = hh * 1.55, t = 0.014 * hw; S.quad([[x - t, y + b0, z + 0.03], [x + t, y + b0, z + 0.03], [x + t * 0.5, y + b0 + L, z + 0.03], [x - t * 0.5, y + b0 + L, z + 0.03]], [0, 0, 1], [[0, 0], [0, 0], [0, 0], [0, 0]], M.RUBBER, [0, 0, 1, 1]); S.part = keep;
  };
  /** An amplifier w wide, its front edge at z, with a row of n valves. */
  const amp = (x0, x1, y, z, d, n, s, { hi = false, face = true, tall = 0.42 } = {}) => {
    const w = x1 - x0, met = pick([M.ALU, M.IRON, M.ALU, M.BRASS]); S.uo = [rnd() * 9, rnd() * 9]; S.box(x0, y + 0.05, z - d, x1, y + tall, z, M.IRON, 0.025); S.uo = [0, 0];
    if (face) { S.box(x0 + 0.03, y + 0.08, z - 0.02, x1 - 0.03, y + tall - 0.03, z + 0.025, met, 0.012); const mh = (tall - 0.16) / 2, k = Math.max(1, Math.round(w / 1.3)); for (let i = 0; i < k; i++) { const c = x0 + ((i + 0.5) / k) * w; meter(c, y + 0.065 + tall / 2 - 0.04, z + 0.03, mh * 1.30); for (const q of [-1, 1]) knob(c + q * (mh * 1.3 + 0.17), y + tall / 2 + 0.025, z + 0.025, 0.055); screw(x0 + 0.08, y + 0.13, z + 0.02, 0.022, M.CHROME); screw(x1 - 0.08, y + tall - 0.08, z + 0.02, 0.022, M.CHROME); } }
    for (let i = 0; i < n; i++) valve(x0 + ((i + 0.5) / n) * w, y + tall, z - d * 0.26 - (i % 2) * s * 0.10, s, (i + 0.5) / n, hi, i % 5 === 2 || i % 5 === 3 ? 1 : 0);
    const k = Math.max(1, Math.round(w / 1.1)); for (let i = 0; i < k; i++) { const c = x0 + ((i + 0.5) / k) * w, hw = 0.30 * Math.min(1, w / k), h = s * (0.75 + 0.35 * rnd()); S.box(c - hw, y + tall, z - d * 0.92, c + hw, y + tall + h, z - d * 0.52, M.IRON, 0.05); S.box(c - hw * 0.72, y + tall + h * 0.94, z - d * 0.86, c + hw * 0.72, y + tall + h + 0.05, z - d * 0.58, M.BRASS, 0.02); }
    const a = S.at([x0, y + tall + s * 0.7, z + 0.15]), b = S.at([x1, y + tall + s * 0.7, z + 0.15]); banks.push({ a, b, k: 0.35, cab: cabs[cabs.length - 1], at: 0.5, want: 0.5, g: 0, size: w });
  };

  // ---- cabinets ----
  const T = 0.085, B = 0.022;
  const shell = (w, h, d, mat, rec = 0.12) => { S.uo = [rnd() * 9, rnd() * 9]; S.frame(w / 2, h / 2, [[-T, -rec], [-T, -B], [-T + B, 0], [-B, 0], [0, -B], [0, -d]], { mat, y: h / 2, w: [0, 0.8, 1, 1, 0.8, 0], ao: [0.55, 1, 1, 1, 1, 0.5] }); S.uo = [0, 0]; return -rec; };
  const dark = (w, h, d) => S.quad([[-w / 2, 0.02, -d], [w / 2, 0.02, -d], [w / 2, h, -d], [-w / 2, h, -d]], [0, 0, 1], [[0, 0], [w, 0], [w, h], [0, h]], M.IRON, 0, 0.25);
  /** A shelf: a cabinet with its front left open. */
  const open = (w, h, d, mat) => { shell(w, h, d, mat, d * 0.95); dark(w, h, d * 0.94); };
  const port = (x, y, z, r, wood) => { S.lathe([[r * 0.8, -0.5], [r * 0.82, -0.02], [r * 0.92, 0.02], [r * 1.1, 0.022], [r * 1.18, 0]], { seg: 26, mat: [M.IRON, M.IRON, wood ? M.TURNED : M.CHROME], x, y, z, ao: [0.05, 0.5, 1, 1, 1] }); S.lathe([[0, -0.45], [r * 0.8, -0.45]], { seg: 14, mat: M.RUBBER, x, y, z, ao: 0.1 }); };
  /** Cloth stretched over drivers that push it out. */
  const cloth = (x0, y0, x1, y1, z, cs, kind = 'c') => {
    const keep = S.part, p = part([(x0 + x1) / 2, (y0 + y1) / 2, z], Math.min(x1 - x0, y1 - y0) / 2); on(kind, p, cs[0][2]); const n = far > 0.7 ? 15 : 8, k = S.n; 
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = mix(x0, x1, i / n), y = mix(y0, y1, j / n), e = Math.min(1, 6 * Math.min(i / n, 1 - i / n, j / n, 1 - j / n)); let w = 0; for (const [cx, cy, r] of cs) { const q = Math.hypot(x - cx, y - cy) / r; w = Math.max(w, sstep(1.25, 0.45, q)); } S.put(x, y, z, 0, 0, 1, x, y, M.CLOTH, w * e, 0.55 + 0.45 * e); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = k + j * (n + 1) + i; S.tri(a, a + 1, a + n + 2, M.CLOTH); S.tri(a, a + n + 2, a + n + 1, M.CLOTH); } S.part = keep;
  };
  const wood = () => (rnd() < 0.82 ? M.WOOD : M.TOLEX);
  const KIND = {
    // S: one giant cone
    S(w, h, d) { const m = wood(), z = shell(w, h, d, m), i = T, hw = w / 2 - i, R = Math.min(hw, h / 2 - i) * 0.95; S.holed(-hw, i, hw, h - i, z, 0, h / 2, R * 0.9, 64 * far, m === M.WOOD ? M.IRON : M.TOLEX, 0.9); cone(0, h / 2, z + 0.01, R); if (R > 0.7) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { screw(a * (hw - 0.14), h / 2 + b * (h / 2 - i - 0.14), z, 0.06, M.CHROME); if (w > 2.9 && b < 0) port(a * (hw - 0.36), i + 0.36, z + 0.005, 0.19, false); } },
    // D: two cones, upright or side by side
    D(w, h, d) { const m = wood(), z = shell(w, h, d, m), i = T, hw = w / 2 - i, up = h > w, f = rnd() < 0.5 ? M.IRON : m; for (const s of [-1, 1]) { const a = up ? [-hw, s < 0 ? i : h / 2, hw, s < 0 ? h / 2 : h - i] : [s < 0 ? -hw : 0, i, s < 0 ? 0 : hw, h - i], cx = (a[0] + a[2]) / 2, cy = (a[1] + a[3]) / 2, R = Math.min(a[2] - a[0], a[3] - a[1]) * 0.475; S.holed(...a, z, cx, cy, R * 0.9, 48 * far, f, 0.9); cone(cx, cy, z + 0.01, R); } },
    // H: three ways, large to small
    H(w, h, d) {
      const m = M.WOOD, z = shell(w, h, d, m, 0.06), i = T, hw = w / 2 - i, H = h - 2 * i, R = Math.min(hw * 0.95, H * 0.29), a = i + R * 2.12, r2 = Math.min(hw * 0.62, (H - R * 2.12) * 0.30), b = a + r2 * 2.2, c = h - i, side = pick([-1, 0, 1]) * (hw - r2) * 0.45;
      S.holed(-hw, i, hw, a, z, 0, i + R * 1.05, R * 0.9, 48 * far, m, 0.95); cone(0, i + R * 1.05, z + 0.01, R, 'w'); S.holed(-hw, a, hw, b, z, side, (a + b) / 2, r2 * 0.9, 34, m, 0.95); cone(side, (a + b) / 2, z + 0.01, r2, 'm'); S.quad([[-hw, b, z], [hw, b, z], [hw, c, z], [-hw, c, z]], [0, 0, 1], [[-hw, b], [hw, b], [hw, c], [-hw, c]], m, 0, 0.95);
      const r3 = Math.min((c - b) * 0.36, hw * 0.40); bullet(-side || -hw * 0.45, (b + c) / 2, z + 0.02, r3); port(side || hw * 0.45, (b + c) / 2, z + 0.006, r3 * 0.72, true);
    },
    // G: cloth over two or four cones, with piping and metal corners
    G(w, h, d) {
      const m = M.TOLEX, z = shell(w, h, d, m, 0.10), hw = w / 2 - T, n = Math.max(1, Math.round(w / h * (h > 1.8 ? 2 : 1))), q = h > 1.8 ? 2 : 1, cs = []; for (let i = 0; i < n; i++) for (let j = 0; j < q; j++) cs.push([(i + 0.5) / n * 2 * hw - hw, T + (j + 0.5) / q * (h - 2 * T), Math.min(hw / n, (h / 2 - T) / q) * 0.9]);
      cloth(-hw + 0.03, T + 0.03, hw - 0.03, h - T - 0.03, z + 0.01, cs); S.frame(hw - 0.02, h / 2 - T - 0.02, [[-0.025, 0], [-0.018, 0.02], [0, 0.03], [0.018, 0.02], [0.02, 0]], { mat: M.BRASS, y: h / 2, z: z + 0.01 });
      for (const a of [-1, 1]) for (const b of [0, 1]) { const x = a * w / 2, y = b * h, s = b ? -1 : 1, e = 0.20; S.box(Math.min(x - a * e, x + a * 0.012), Math.min(y + s * e, y - s * 0.012), -0.16, Math.max(x - a * e, x + a * 0.012), Math.max(y + s * e, y - s * 0.012), 0.012, M.CHROME, 0.04); }
    },
    // C: many small cones in columns
    C(w, h, d) { const m = M.WOOD, z = shell(w, h, d, m, 0.07), hw = w / 2 - T, H = h - 2 * T, up = h > w, n = Math.round(up ? H / (2 * hw) : (2 * hw) / H), k = Math.max(1, n); for (let i = 0; i < k; i++) { const a = up ? [-hw, T + (i / k) * H, hw, T + ((i + 1) / k) * H] : [-hw + (i / k) * 2 * hw, T, -hw + ((i + 1) / k) * 2 * hw, h - T], cx = (a[0] + a[2]) / 2, cy = (a[1] + a[3]) / 2, R = Math.min(a[2] - a[0], a[3] - a[1]) * 0.46; S.holed(...a, z, cx, cy, R * 0.9, 30 * far, m, 0.95); cone(cx, cy, z + 0.01, R, 'm'); } },
    // T: a metal panel of tweeters
    T(w, h, d) { const z = shell(w, h, d, M.WOOD, 0.05), hw = w / 2 - T; S.uo = [rnd() * 9, rnd() * 9]; S.quad([[-hw, T, z], [hw, T, z], [hw, h - T, z], [-hw, h - T, z]], [0, 0, 1], [[-hw, 0], [hw, 0], [hw, h], [-hw, h]], M.ALU, 0, 0.95); S.uo = [0, 0]; const ny = Math.max(1, Math.round((h - 2 * T) / 0.62)), cy = (h - 2 * T) / ny, nx = Math.max(1, Math.round(2 * hw / cy)), cx = 2 * hw / nx; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) bullet(-hw + (i + 0.5) * cx, T + (j + 0.5) * cy, z + 0.01, Math.min(cx, cy) * 0.43); },
    // O: a great round wooden horn
    O(w, h, d) { const m = M.WOOD, z = shell(w, h, d, m, 0.06), hw = w / 2 - T, R = Math.min(hw, h / 2 - T) * 0.94; S.holed(-hw, T, hw, h - T, z, 0, h / 2, R * 0.9, 56 * far, m, 0.9); horn(0, h / 2, z + 0.06, R, rnd() < 0.72); },
    // X: a fan of square horns on an open shelf
    X(w, h, d) { open(w, h, d, M.WOOD); const iw = w - 2 * T - 0.1, ih = h - 2 * T - 0.1, rows = Math.max(2, Math.round(ih / 0.62)), cols = Math.max(3, Math.round(iw / (ih / rows) / 1.0)); multicell(0, h / 2, 0.10, iw, ih, Math.min(cols, 7), rows); },
    // A: an amplifier on a shelf
    A(w, h, d) { open(w, h, d, M.WOOD); const hi = far >= 1, n = Math.max(3, Math.round(w / (hi ? 0.48 : 0.60))); amp(-w / 2 + T + 0.06, w / 2 - T - 0.06, T, -0.10, d * 0.72, n, (h - 2 * T - 0.42) / 1.52, { hi: hi && !PHONE }); },
  };
  /** Rows of cabinets from the floor up; `text` gives each row's height and the kinds and widths along it. */
  const stack = (text, W, org, ax, az, bay, back) => {
    let y = 0.14 + org[1]; text.split('|').forEach((line, row) => {
      const [hs, rest] = line.split(':'), h = +hs, it = rest.trim().split(' ').map((s) => [s[0], +s.slice(1)]), sum = it.reduce((a, b) => a + b[1], 0), slide = (row % 2 ? 1.25 : 0.35) + 0.55 * rnd(); let x = -W / 2;
      it.forEach(([k, q], col) => {
        const w = (q / sum) * W, yaw = (rnd() - 0.5) * 0.07, out = (rnd() - 0.4) * 0.30 - row * 0.09, g = 0.018, cx = x + w / 2; x += w;
        cabs.push({ bay, row, col, az, ax, slide: slide + 0.25 * (col % 2), along: (cx / W) * 0.55, e: 0, v: 0, y: y + h / 2 });
        const X = [0, 1, 2].map((i) => ax[i] * Math.cos(yaw) + az[i] * Math.sin(yaw)); S.push([org[0] + ax[0] * cx + az[0] * out, y, org[2] + ax[2] * cx + az[2] * out], X, [0, 1, 0]); part([0, h / 2, 0], h / 2); cabs[cabs.length - 1].p = S.part; S.part = parts.length - 1; KIND[k](w - g, h - g, 1.25 + 0.35 * rnd()); cabs[cabs.length - 1].c = S.at([0, h / 2, 0]); S.pop();
      }); y += h;
    });
  };
  const LEFT = ['1.35:A3.2 A3.1|3.1:S3.1 D1.7 H1.6|1.7:X3.5 G2.8|2.1:H1.3 O2.1 D2.9|1.3:C3.2 T1.3 G1.8|1.5:D2.9 S1.5 H1.0 C0.9',
    '3.2:D1.9 S3.2 C0.8|1.35:A3.4 T1.3 C1.6|2.3:O2.3 H1.5 S2.3|1.5:G2.9 X3.3|1.5:H1.0 D2.8 O1.5 T0.9|1.1:C3.0 T1.2 S1.1 C1.0',
    '2.6:S2.6 D1.5 S2.3|1.35:A6.2|2.5:H1.6 O2.5 D2.0|1.6:X3.4 S1.6 T1.2|1.6:D3.1 G2.6|1.3:T1.3 C3 H0.9 C1.0',
    '3.0:S3.0 S3.0|1.35:G2.0 A4.2|2.2:D3.6 O2.2|1.6:C2.6 X3.2|1.5:S1.5 H1.0 D2.8|1.3:T2 C3 S1.2'];
  const RIGHT = ['3.3:S3.3 D1.8 H1.3|1.35:G2.7 A3.5|2.3:O2.3 H1.5 D2.1|1.6:X3.5 S1.6 C0.8|1.5:T1.5 D2.8 C1.9|1.1:C3 S1.1 T1.9',
    '2.7:H1.7 S2.7 D1.7|1.35:A4.2 C2.0|2.5:S2.5 O2.4 C0.8 |1.6:G2.9 X3.3|1.5:D2.9 H1.0 T1.3 C0.9|1.3:O1.3 C2.8 D2.2',
    '3.2:D1.8 S3.2 H1.3|1.5:X3.3 G2.8|1.35:A6.2|2.3:O2.2 D2.5 H1.4|1.5:S1.5 T1.4 C3.2|1.2:C3 O1.2 T2',
    '2.9:S2.9 O2.8|1.35:A3.2 A3.0|2.3:D2.1 H1.5 S2.3|1.6:C0.8 X3.6 D1.9|1.5:G2.7 O1.5 T2|1.4:D2.6 H0.9 C2.6'];
  BAYS.forEach((z, b) => { far = [1, 0.78, 0.5, 0.42][b] * (PHONE ? 0.88 : 1); stack(RIGHT[b], 6.45, [FRONT, 0, z], [0, 0, 1], [-1, 0, 0], b); stack(LEFT[b], 6.45, [-FRONT, 0, z], [0, 0, -1], [1, 0, 0], b + 10); });
  far = 0.62; stack('1.35:A4.2 A4.2 A4.2|2.7:D1.6 S2.7 H1.6 S2.7 D1.6 S2.7|1.55:X4.0 G2.5 T1.2 X4.2 ', 12.3, [0, 0, END + 1.6], [1, 0, 0], [0, 0, 1], 20);
  for (const s of [-1, 1]) stack('1.5:D2.4|2.0:O2.0|1.5:H1.2 C1.2|2.0:S2.0', 2.0, [s * 6.15, 5.6, END + 1.5], [1, 0, 0], [0, 0, 1], 21 + s);
  // ---- the great wheel on the end wall ----
  { far = PHONE ? 0.62 : 0.78; const zc = END + 1.9; S.push([0, ROSE, zc]); cabs.push({ bay: 30, az: [0, 0, 1], ax: [1, 0, 0], slide: 1.6, along: 0, e: 0, v: 0, y: ROSE, row: 1, col: 0, c: [0, ROSE, zc] }); S.part = part([0, 0, 0], 2); cabs[cabs.length - 1].p = S.part;
    S.lathe([[1.84, 0.02], [2.02, 0.02], [2.08, 0.16], [2.22, 0.20], [2.36, 0.12], [2.4, 0.0], [2.4, -1.0]], { seg: 90, mat: [M.TURNED, M.BRASS, M.BRASS, M.TURNED, M.TURNED, M.TURNED] }); cone(0, 0, 0.03, 2.02); S.pop();
    for (const [n, rad, R, k] of [[12, 3.25, 0.72, 'm'], [24, 4.42, 0.44, 't']]) for (let i = 0; i < n; i++) {   // petals, each on its own block
      const a = ((i + 0.5) / n) * TAU, c = Math.cos(a), s = Math.sin(a); S.push([rad * c, ROSE + rad * s, zc], [s, -c, 0], [c, s, 0]); cabs.push({ bay: 30, az: [0, 0, 1], ax: [c, s, 0], slide: k === 'm' ? 0.9 : 0.3 + 0.5 * (i % 2), along: k === 'm' ? 1.0 : 1.5, e: 0, v: 0, y: ROSE, row: 1, col: 0, c: [rad * c, ROSE + rad * s, zc] }); S.part = part([0, 0, 0], R); cabs[cabs.length - 1].p = S.part;
      const lo = rad - R * 1.13, hi = rad + R * 1.13, wl = Math.tan(Math.PI / n) * lo - 0.02, wh = Math.tan(Math.PI / n) * hi - 0.02, seg = 22; 
      // a wedge with a hole
      const as = [], poly = [[-wl, lo - rad], [wl, lo - rad], [wh, hi - rad], [-wh, hi - rad]], ray = (x, y) => { let t = 1e9; for (let q = 0; q < 4; q++) { const A = poly[q], D = poly[(q + 1) % 4], ex = D[0] - A[0], ey = D[1] - A[1], det = x * -ey + y * ex; if (Math.abs(det) < 1e-9) continue; const u = (A[0] * -ey + A[1] * ex) / det, v = (x * A[1] - y * A[0]) / det; if (u > 0 && v > -1e-6 && v < 1 + 1e-6) t = Math.min(t, u); } return t; };
      const r0 = Math.min(R, wl * 1.12) * 0.9; for (let j = 0; j < seg; j++) as.push((j / seg) * TAU); poly.forEach((q) => as.push((Math.atan2(q[1], q[0]) + TAU) % TAU)); as.sort((x, y) => x - y); S.uo = [rnd() * 9, rnd() * 9]; const k0 = S.n; for (const t of [...as, as[0]]) { const x = Math.cos(t), y = Math.sin(t), u = ray(x, y); S.put(x * r0, y * r0, 0, 0, 0, 1, x * r0, y * r0, M.WOOD, 0, 0.6); S.put(x * u, y * u, 0, 0, 0, 1, x * u, y * u, M.WOOD, 0.7, 1); } for (let j = 0; j < as.length; j++) { const q = k0 + j * 2; S.tri(q, q + 1, q + 3, 0); S.tri(q, q + 3, q + 2, 0); }
      for (let q = 0; q < 4; q++) { const A = poly[q], D = poly[(q + 1) % 4], l = Math.hypot(D[0] - A[0], D[1] - A[1]), N = [(D[1] - A[1]) / l, -(D[0] - A[0]) / l, 0]; S.quad([[...A, -0.9], [...D, -0.9], [...D, 0], [...A, 0]], N, [[0, 0], [0, l], [0.9, l], [0.9, 0]], M.WOOD, 0, [0.4, 0.4, 1, 1]); } S.uo = [0, 0];
      const Q = r0 / 0.9; if (k === 'm') cone(0, 0, 0.01, Q, 'm'); else bullet(0, 0, 0.02, Q); S.pop();
    }
  }
  const moving = cabs.length; S.part = still; S.ao = 1;
  // ---- the console in the middle of the nave ----
  { far = 1; cabs.push({ bay: 40, az: [0, 0, 1], ax: [1, 0, 0], slide: 0, along: 0, e: 0, v: 0, y: 1, row: 0, col: 0, c: [0, 1, END + 9], p: still }); const z = END + 9; S.push([0, 0, z]); S.part = still;
    for (const [y0, hw, d0, d1] of [[0, 3.3, -1.5, 1.5], [0.16, 3.1, -1.3, 1.3]]) S.box(-hw, y0, d0, hw, y0 + 0.16, d1, M.STONE, 0.03); S.uo = [3, 1]; S.box(-2.9, 0.32, -1.1, 2.9, 1.15, 0.85, M.WOOD, 0.04); S.uo = [1, 5]; S.box(-3.0, 1.15, -1.18, 3.0, 1.25, 0.95, M.WOOD, 0.03); S.uo = [0, 0];
    for (const x of [-1.9, 0, 1.9]) { S.frame(0.78, 0.30, [[-0.06, 0], [-0.03, 0.03], [0.03, 0.03], [0.06, 0]], { mat: M.BRASS, x, y: 0.73, z: 0.852 }); S.push([x, 0.73, 0.86]); S.quad([[-0.76, -0.28, 0], [0.76, -0.28, 0], [0.76, 0.28, 0], [-0.76, 0.28, 0]], [0, 0, 1], [[-0.76, 0], [0.76, 0], [0.76, 0.56], [-0.76, 0.56]], M.CLOTH, 1, 0.8); S.pop(); }
    amp(-2.75, 2.75, 1.25, 0.80, 1.7, PHONE ? 7 : 11, 0.74, { hi: true, tall: 0.44 }); S.pop(); }

  // ---- the building ----
  const SPR = 17, TOP = 25, HW = 7.6, arch = (t) => { const R = (HW * HW + (TOP - SPR) ** 2) / (2 * HW), a1 = Math.acos((R - HW) / R), a = t * a1; return [HW - R + R * Math.cos(a), SPR + R * Math.sin(a)]; };
  const Z0 = 13, Z1 = END - 0.8, seg = PHONE ? 8 : 14; cabs.length = moving + 1;
  S.quad([[-9.6, 0, Z0], [9.6, 0, Z0], [9.6, 0, Z1], [-9.6, 0, Z1]], [0, 1, 0], [[-9.6, Z0], [9.6, Z0], [9.6, Z1], [-9.6, Z1]], M.FLOOR);
  for (const s of [-1, 1]) {
    for (let i = 0; i < seg; i++) { const a = arch(i / seg), b = arch((i + 1) / seg), t0 = i / seg * 12, t1 = (i + 1) / seg * 12, N = (p) => { const R = (HW * HW + (TOP - SPR) ** 2) / (2 * HW); return [-s * (p[0] - HW + R) / R, -(p[1] - SPR) / R, 0]; }; S.quad([[s * a[0], a[1], Z0], [s * b[0], b[1], Z0], [s * b[0], b[1], Z1], [s * a[0], a[1], Z1]], [N(a), N(b), N(b), N(a)], [[Z0, t0], [Z0, t1], [Z1, t1], [Z1, t0]], M.STONE, 0, [0.85, 0.6, 0.6, 0.85]); }
    S.quad([[s * HW, 11, Z0], [s * HW, SPR, Z0], [s * HW, SPR, Z1], [s * HW, 11, Z1]], [-s, 0, 0], [[Z0, 11], [Z0, SPR], [Z1, SPR], [Z1, 11]], M.STONE, 0, [0.5, 1, 1, 0.5]);
    S.quad([[s * 9.3, 0, Z0], [s * 9.3, 11.4, Z0], [s * 9.3, 11.4, Z1], [s * 9.3, 0, Z1]], [-s, 0, 0], [[Z0, 0], [Z0, 11.4], [Z1, 11.4], [Z1, 0]], M.BACK, 0, 0.5);
    S.uo = [0, 0]; S.box(s > 0 ? 6.75 : -9.3, 11.5, Z1, s > 0 ? 9.3 : -6.75, 11.85, Z0, M.STONE, 0.06); S.box(s > 0 ? 6.9 : -9.3, 11.25, Z1, s > 0 ? 9.3 : -6.9, 11.5, Z0, M.STONE, 0.05);
    for (const z of BAYS) { S.box(s > 0 ? FRONT + 0.16 : -FRONT - 1.7, 0, z - 3.2, s > 0 ? FRONT + 1.7 : -FRONT - 0.16, 0.14, z + 3.2, M.IRON, 0.02); S.uo = [0, 0]; S.push([s * (HW - 0.03), 0, z]); S.pop(); S.quad([[s * (HW - 0.03), 11.9, z - 2.7], [s * (HW - 0.03), 18.7, z - 2.7], [s * (HW - 0.03), 18.7, z + 2.7], [s * (HW - 0.03), 11.9, z + 2.7]], [-s, 0, 0], [[z - 2.7, 11.9], [z - 2.7, 18.7], [z + 2.7, 18.7], [z + 2.7, 11.9]], M.WINDOW);
      for (const c of [-1.42, 1.42]) { const P = []; for (let i = 0; i <= 14; i++) { const u = mix(-1, 1, i / 14) * 1.02; P.push([s * (HW - 0.10), 18.6 - 1.5 * u * u / 0.9, z + c + u]); } S.tube([[s * (HW - 0.1), 11.9, z + c - 1.02], ...P, [s * (HW - 0.1), 11.9, z + c + 1.02]], 0.11, { seg: 6, mat: M.STONE, w: 1, up: [1, 0, 0] }); } }
    for (const z of [BAYS[0] + 4, ...BAYS.map((b) => b - 4)]) {      // clustered piers and the ribs they carry
      const low = PHONE ? 10 : 18; for (const [dx, dz, r] of [[0.15, 0, 0.56], [-0.42, 0, 0.20], [0.0, 0.55, 0.17], [0.0, -0.55, 0.17], [-0.28, 0.40, 0.12], [-0.28, -0.40, 0.12]]) { S.push([s * (6.75 + dx), 0, z + dz], [0, 0, 1], [1, 0, 0]); const c = r > 0.5 ? 1 : 0; S.lathe([[r, SPR], [r * 1.7, SPR], [r * 1.75, SPR - 0.16], [r * 1.3, SPR - 0.34], [r * 1.15, SPR - 0.62], [r * 1.3, SPR - 0.68], [r, SPR - 0.78], [r, 0.95], [r * 1.18, 0.86], [r * 1.12, 0.72], [r * 1.45, 0.50], [r * 1.5, 0.3]], { seg: c ? low + 8 : low - 6, mat: M.STONE, w: 1 }); S.pop(); }
      S.box(s * 6.85 - 0.95, 0, z - 0.95, s * 6.85 + 0.95, 0.34, z + 0.95, M.STONE, 0.05);
      const n = PHONE ? 10 : 18, A = Array.from({ length: n + 1 }, (_, i) => { const p = arch(i / n); return [s * Math.max(0, p[0] - 0.55 * (1 - 0.3 * i / n)), p[1] - 0.25 - 0.25 * i / n, z]; }); S.tube(A, 0.30, { seg: 8, mat: M.STONE, w: 1, up: [0, 0, 1] }); S.tube(A.map((p) => [p[0] * 1.0 - s * 0.16, p[1] - 0.25, z]), 0.13, { seg: 6, mat: M.STONE, w: 1, up: [0, 0, 1] });
      for (const q of [-4, 4]) S.tube(Array.from({ length: n + 1 }, (_, i) => { const p = arch(i / n); return [s * p[0] * 0.985, p[1] - 0.14, z + q * (1 - p[0] / HW)]; }), 0.15, { seg: 6, mat: M.STONE, w: 1, up: [0, 0, 1] });
    }
  }
  S.quad([[-HW - 2, 0, Z1 + 0.2], [HW + 2, 0, Z1 + 0.2], [HW + 2, 26, Z1 + 0.2], [-HW - 2, 26, Z1 + 0.2]], [0, 0, 1], [[-9, 0], [9, 0], [9, 26], [-9, 26]], M.STONE, 0, 0.8); S.quad([[-6, 0.4, Z1 + 0.25], [6, 0.4, Z1 + 0.25], [6, 17.8, Z1 + 0.25], [-6, 17.8, Z1 + 0.25]], [0, 0, 1], [[-6, 0], [6, 0], [6, 17.8], [-6, 17.8]], M.BACK, 0, 0.5);
  S.quad([[HW + 2, 0, Z0], [-HW - 2, 0, Z0], [-HW - 2, 26, Z0], [HW + 2, 26, Z0]], [0, 0, -1], [[-9, 0], [9, 0], [9, 26], [-9, 26]], M.STONE, 0, 0.6);
  { const P = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI; P.push([5.25 * Math.cos(a), ROSE + 5.25 * Math.sin(a), END + 1.2]); } S.tube(P, 0.22, { seg: 8, mat: M.STONE, w: 1, up: [0, 0, 1] }); }
  // stage lamps on the ledge
  const lamps = []; for (const z of [BAYS[0] - 4, BAYS[1] - 4]) for (const s of [-1, 1]) { const o = [s * 5.9, 11.9, z], to = nrm([-s * 0.75, -0.62, -0.25]); lamps.push({ o, to, s }); const y = nrm(cross(to, [0, 1, 0])), x = cross(y, to); S.push(o, x, y); S.lathe([[0, 0.20], [0.27, 0.20]], { seg: 24, mat: M.LENS }); S.lathe([[0.27, 0.18], [0.29, 0.36], [0.32, 0.38], [0.34, 0.36], [0.33, -0.3], [0.26, -0.5], [0, -0.56]], { seg: 24, mat: M.IRON }); S.pop(); S.tube([[s * 6.9, 12.0, z], [s * 6.3, 12.35, z], [s * 5.95, 12.15, z]], 0.04, { mat: M.IRON }); }
  // cables along the foot of the walls and hanging from shelf to shelf
  const hang = (a, b, sag, r = 0.028) => S.tube(Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [mix(a[0], b[0], t), Math.max(r, mix(a[1], b[1], t) - sag * 4 * t * (1 - t)), mix(a[2], b[2], t)]; }), r, { seg: 6, mat: M.RUBBER });
  for (const s of [-1, 1]) for (let i = 0; i < (PHONE ? 2 : 4); i++) { const P = [], ph = rnd() * 9, n = PHONE ? 50 : 110; for (let j = 0; j <= n; j++) { const z = mix(7, END + 3, j / n); P.push([s * (5.35 - i * 0.13 + 0.16 * Math.sin(z * 0.9 + ph) + 0.10 * Math.sin(z * 2.3 + ph * 2)), 0.035 + 0.01 * i, z]); } S.tube(P, 0.032, { seg: 6, mat: M.RUBBER }); }
  for (const s of [-1, 1]) hang([s * 2.8, 1.0, END + 9 - 1.0], [s * 5.3, 0.04, END + 6], 0.4, 0.035);
  return { S, parts, cabs, drv, valves, banks, lamps };
}

export class SpeakerCathedral {
  constructor() {
    this.name = 'Speaker Cathedral'; this.fx = { bloom: 0.26, threshold: 0.66, knee: 0.25, vignette: 0.16, grain: 0, sharpen: 0 };
    this.world = null; this.verts = 0; this._clear();
  }

  warm() {
    this.k ||= new GLKit(); const k = this.k; if (!k.ok) return;
    this.pMain ||= k.program(FRAG, VERT); this.pShadow ||= k.program(SHADOW_FRAG, SHADOW_VERT); this.pNoise ||= k.program(NOISE_FRAG); this.pGrad ||= k.program(GRAD_FRAG);
    this.pAo ||= k.program(AO_FRAG); this.pVol ||= k.program(VOL_FRAG); this.pVb ||= k.program(VBLUR_FRAG); this.pDust ||= k.program(DUST_FRAG, DUST_VERT); this.pPre ||= k.program(PRE_FRAG); this.pBlur ||= k.program(BLUR_FRAG); this.pPost ||= k.program(POST_FRAG);
  }

  _clear() {
    this.time = 0; this.shot = 0; this.shotT = 0; this.bass = 0; this.bavg = 0; this.bp = 0; this.noteT = -9; this.phase = 0; this.open = 0; this.openV = 0; this.want = 0; this.openT = 99;
    this.bursts = Array.from({ length: 4 }, () => [99, 0]); this.bn = 0; this.waves = []; this.sh = [0, 0, 0, 0]; this.sv = [0, 0, 0, 0]; this.flash = 0; this.tired = 0; this.sweep = 9; this.side = 1; this.hatN = 0; this.hat = 0; this.slam = 0; this.punch = 0;
    if (this.world) { for (const d of this.world.drv) d.e = d.v = d.g = 0; for (const c of this.world.cabs) c.e = c.v = 0; for (const v of this.world.valves) v.g = 0; for (const b of this.world.banks) { b.g = 0; b.at = b.want = 0.5; } }
  }

  _make() {
    if (this.world) return; const w = this.world = build(); this.verts = w.S.n; this.data = new Float32Array(TEX * ROWS * 4); const D = this.data;
    w.parts.forEach((p, i) => { D.set([...p.axis, 0], (TEX + i) * 4); D.set([...p.c, p.R], (TEX * 2 + i) * 4); D.set([p.tone, p.seed, 0, 0], (TEX * 3 + i) * 4); });
    w.cones = w.drv.filter((d) => d.kind === 'w' || d.kind === 'm' || d.kind === 'c'); const big = w.drv.filter((d) => d.kind === 'w'); w.tw = w.drv.filter((d) => d.kind === 't').slice(0, 400);
    // where dust comes from: every big cone, the larger the more often
    const sum = big.reduce((a, d) => a + d.R * d.R, 0); let n = 0; for (const d of big) { const k = Math.max(1, Math.round((d.R * d.R / sum) * EMIT)); for (let i = 0; i < k && n < EMIT; i++) D[(TEX * 4 + n++) * 4] = d.p; } this.emit = n; w.tw.forEach((d, i) => { D[(TEX * 4 + i) * 4 + 1] = d.p; });
    for (const d of w.drv) { d.key = clamp((1.35 - d.R) / 1.1); d.s = Math.sin(d.p * 12.9898) * 0.5 + 0.5; d.w = Math.min(0.30, 0.15 + 0.1 / (0.4 + d.R)); }
  }

  cut(i) { this.shot = i; this.shotT = 0; this.openT = 99; this.hold = true; }

  /** All the movement; no drawing. */
  step(audio, dt) {
    this._make(); dt = clamp(dt || 0.016, 0.001, 0.1);
    const h = audio.hear, W = this.world, on = audio.musicActive ? 1 : 0, n = Math.ceil(dt / 0.007), e = dt / n, drop = on * h.drop, kick = on * Math.max(h.kick, drop ? 1 : 0), bass = on * h.bass; this.time += dt;
    this.bass += (bass - this.bass) * (1 - Math.exp(-dt * 10)); this.hat = on * h.hatEnv;
    const fresh = on && bass > 0.28 && (Math.abs(h.bassPitch - this.bp) > 0.07 || bass - this.bavg > 0.10) && this.time - this.noteT > 0.16; this.bavg += (bass - this.bavg) * (1 - Math.exp(-dt * 7)); this.bp += (h.bassPitch - this.bp) * (1 - Math.exp(-dt * 12)); if (fresh) this.noteT = this.time;
    // the wall opens at the drop; once it has stood open for a while, a kick slams it shut
    this.openT += dt; if (drop) { this.want = 1; this.openT = 0; this.shotT = Math.max(this.shotT, 0); } else if (this.want && ((kick && this.openT > 3.6) || this.openT > 7 || !on)) { this.want = 0; this.slam = 1; if (kick) this._shove(1.6, 2); }
    this.shotT += dt; if (this.shotT > SHOT_T && this.openT > 6) { this.shotT = 0; this.shot++; this.hold = false; }
    const S = this._shot(), o = S.o;
    if (kick) { const b = this.bursts[this.bn++ % 4]; b[0] = 0; b[1] = drop ? 1.3 : 0.6 + 0.4 * kick; this.waves.unshift({ r: 0, s: drop ? 1.3 : 0.7 + 0.3 * kick, o, hit: 0 }); this.waves.length = Math.min(3, this.waves.length); this.punch = drop ? 1.5 : 0.75 + 0.25 * kick; }
    for (const b of this.bursts) b[0] = Math.min(99, b[0] + dt);
    if (h.snare && on) { this.flash = Math.max(this.flash, (0.5 + 0.5 * h.snare) / (1 + 0.5 * this.tired)); this.tired += 1; // a roll must not strobe the room
       this.sweep = 0; this.side = -this.side; for (const d of W.drv) { if (d.kind === 'h') d.v -= d.w * 30 * h.snare * (0.7 + 0.3 * d.s); else if (d.kind === 'm') d.v += d.R * 9 * h.snare; } }
    this.tired *= Math.exp(-dt * 2); this.sweep += dt; this.flash *= Math.exp(-dt * (this.sweep < 0.12 ? 1.5 : 7.5));
    if (h.hat && on) { const q = this.hatN++ % 3; for (let i = 0; i < W.tw.length; i++) if (i % 3 === q) W.tw[i].g = Math.max(W.tw[i].g, 0.55 + 0.45 * h.hat); for (const d of W.drv) if (d.kind === 'v') d.v += d.R * (7 + 7 * d.s) * (0.6 + 0.4 * h.hat); }
    if (h.note && on) { const at = clamp(h.pitch); for (const v of W.valves) { const q = Math.abs(v.key - at) * 9; v.g = Math.max(v.g, Math.max(0, 1 - q * 0.62) * (0.7 + 0.3 * h.note)); } for (const b of W.banks) { b.want = at; b.g = Math.max(b.g, 0.7 + 0.3 * h.note); } }
    const dv = Math.exp(-dt * 3.0), dg = Math.exp(-dt * 11); for (const v of W.valves) v.g *= dv; for (const b of W.banks) { b.g *= dv; b.at += (b.want - b.at) * (1 - Math.exp(-dt * 30)); }
    // the picture feels it too
    if (kick) this._shove((drop ? 2.2 : 1.0) * (0.65 + 0.35 * kick), this.bn * 2.4); else if (fresh) this._shove(0.9 * Math.min(1, bass * 1.5), this.time * 5); this.punch *= Math.exp(-dt * 7.5); this.slam *= Math.exp(-dt * 4);
    // each note pumps: strong as it starts, then easing off; the height of the note picks the size of cone
    const held = Math.min(1, this.bass * 1.7), pump = held * (0.28 + 0.72 * Math.exp(-(this.time - this.noteT) * 3.2)), hz = 4.6 + 4.2 * h.bassPitch, sp = 62, idle = 0.010;
    for (const w of this.waves) { w.r0 = w.r; w.r += dt * sp; } while (this.waves.length && this.waves[this.waves.length - 1].r > 75) this.waves.pop(); this.phase += dt * TAU * hz;
    for (const d of W.cones) {
      for (const w of this.waves) { const c = d.c, r = Math.hypot(c[0] - w.o[0], c[1] - w.o[1], c[2] - w.o[2]) * 0.62; if ((w.r >= r && w.r0 < r) || (w.r0 === 0 && r < w.r && w.hit === 0)) d.v += w.s * d.R * (d.kind === 'c' ? 8.5 : d.kind === 'w' ? 17 : 12); }
      const fit = 0.30 + 0.85 * Math.exp(-(((d.key - h.bassPitch * 1.15) * 1.7) ** 2)); d.t = d.kind === 'm' && d.R < 0.3 ? 0 : d.R * (0.21 * pump * fit * Math.sin(this.phase - d.key * 1.2) + 0.03 * held * fit + idle * Math.sin(this.time * 1.3 + d.p));
    }
    for (const w of this.waves) w.hit = 1;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) { this.sv[j] += (-this.sh[j] * 1500 - this.sv[j] * 17) * e; this.sh[j] += this.sv[j] * e; }
      for (const d of W.cones) { d.v += ((d.t - d.e) * 2300 - d.v * 30) * e; d.e += d.v * e; const m = d.R * 0.27; if (d.e > m) { d.e = m; d.v *= -0.2; } if (d.e < -m * 0.75) { d.e = -m * 0.75; d.v *= -0.2; } }
      for (const d of W.drv) { if (d.kind === 'h') { d.v += (-d.e * 520 - d.v * 20) * e; d.e = clamp(d.e + d.v * e, -0.2, 0.2); } else if (d.kind === 'v') { const rest = d.R * (-0.62 + 0.55 * on * (audio.level || 0) * (0.7 + 0.5 * d.s)); d.v += ((rest - d.e) * 420 - d.v * 21) * e; d.e = clamp(d.e + d.v * e, -d.R * 0.72, d.R * 0.72); } }
      this.openV += ((this.want - this.open) * (this.want ? 70 : 260) - this.openV * (this.want ? 13 : 24)) * e; this.open = clamp(this.open + this.openV * e, -0.02, 1.12);
      for (const c of W.cabs) { c.v += ((this.open + 0.0 - c.e) * 190 - c.v * 19) * e; c.e = clamp(c.e + c.v * e, -0.03, 1.2); }
    }
    for (const d of W.tw) d.g *= dg;
    if (kick && this.open > 0.3) for (const c of W.cabs) c.v += 1.3 * kick * Math.sin(c.y * 3.1 + c.bay) ** 2;
  }
  _shove(k, a) { this.sv[0] += k * 0.85 * Math.cos(a); this.sv[1] += k * (1.0 + 0.4 * Math.sin(a)); this.sv[2] += k * 0.32 * Math.sin(a * 1.7); this.sv[3] += k * 1.7; }

  /** Camera and light of the moment. */
  _shot() {
    if (this.openT < 6) { const u = this.openT / 6; return { p: [[-0.6, 2.4, 4.6], [0.4, 3.2, 0.2]], a: [[0, 7.0, -20], [0, 8.4, -22]], t: 0.50, u, f: 18, ap: 0.25, o: [0, ROSE, END + 1], ld: [0.60, -0.52, -0.60], c: [0, 7, -12], r: 20, gob: 0.10, key: 6, haze: 0.62, li: 0.5, lf: 8, exp: 1.0 }; }
    return { ...SHOTS[((this.shot % SHOTS.length) + SHOTS.length) % SHOTS.length], u: Math.min(1, this.shotT / SHOT_T) };
  }

  _pack() {
    const W = this.world, D = this.data; for (let i = 0; i < W.parts.length; i++) { const c = W.parts[i].cab, k = i * 4; if (!c) continue; const s = c.e * c.slide, a = c.e * c.along; D[k] = c.az[0] * s + c.ax[0] * a; D[k + 1] = c.az[1] * s + c.ax[1] * a; D[k + 2] = c.az[2] * s + c.ax[2] * a; }
    for (const d of W.drv) { D[d.p * 4 + 3] = d.e; D[(TEX + d.p) * 4 + 3] = d.g; } for (const v of W.valves) D[(TEX + v.p) * 4 + 3] = v.g;
  }

  _uniforms(asp) {
    const S = this._shot(), W = this.world, tall = asp < 1, y = this.time, u = S.u, P = tall && S.pp ? S.pp : S.p, A = tall && S.pa ? S.pa : S.a, cam = P[0].map((v, i) => mix(v, P[1][i], u)), at = A[0].map((v, i) => mix(v, A[1][i], u));
    const fwd = nrm(at.map((v, i) => v - cam[i])), right = nrm(cross(fwd, [0, 1, 0])), up = cross(right, fwd), rum = 0.014 * this.bass * this.bass + 0.004 * this.bass;
    const sx = this.sh[0] + rum * Math.sin(y * 57) + 0.5 * rum * Math.sin(y * 83 + 1), sy = this.sh[1] + rum * Math.sin(y * 64 + 2) + 0.5 * rum * Math.sin(y * 97), lean = this.sh[2] + 0.35 * rum * Math.sin(y * 49 + 4) + 0.006 * Math.sin(y * 0.23);
    for (let i = 0; i < 3; i++) { const a = right[i], b = up[i]; right[i] = a + b * lean; up[i] = b - a * lean; }
    const t = S.t * (tall ? S.tt || 1.55 : 1) * (1 - this.sh[3] * 0.9), Ld = nrm([S.ld[0] + 0.02 * Math.sin(y * 0.07), S.ld[1], S.ld[2] + 0.03 * Math.sin(y * 0.05)]), Lr = nrm(cross(Ld, [0, 1, 0])), Lu = cross(Lr, Ld);
    // the banks that matter most from here
    const pts = new Float32Array(PTS * 4), near = W.banks.map((b) => { const q = b.at, c = [0, 1, 2].map((i) => mix(b.a[i], b.b[i], q)), e = b.cab ? b.cab.e * b.cab.slide : 0; if (b.cab) for (let i = 0; i < 3; i++) c[i] += b.cab.az[i] * e; const v = c.map((x, i) => x - cam[i]), d = Math.hypot(...v); return { c, b, s: (dot3(v, fwd) < -2.5 ? 40 : 0) + d }; }).sort((a, b) => a.s - b.s).slice(0, PTS);
    near.forEach((q, i) => pts.set([...q.c, (0.34 + 0.05 * Math.sin(y * 1.7 + i) + 5.2 * q.b.g) * clamp(q.b.size / 3, 0.6, 1.3) * 1.0 * clamp((46 - q.s) / 8)], i * 4));
    const sp = new Float32Array(SPOTS * 4), sd = new Float32Array(SPOTS * 4), sw = clamp(this.sweep / 0.42), rake = mix(-0.62, 0.62, 1 - (1 - sw) ** 2) * this.side;
    for (let i = 0; i < SPOTS; i++) { const L = S.lamps ? { o: S.lamps[i % S.lamps.length], to: nrm(S.aim.map((v, j) => v - S.lamps[i % S.lamps.length][j])) } : W.lamps[i], k = S.lamps && i >= S.lamps.length ? 0 : 1, idle = 0.06 * Math.sin(y * 0.13 + i * 2), a = this.sweep < 0.9 ? rake * (1 - sstep(0.5, 0.9, this.sweep)) + idle : idle, c = Math.cos(a), s = Math.sin(a), d = [L.to[0] * c - L.to[2] * s, L.to[1], L.to[0] * s + L.to[2] * c]; sp.set([...L.o, k * ((S.li ?? 1.1) + (S.lf ?? 24) * this.flash)], i * 4); sd.set([...nrm(d), S.cone || 0.945], i * 4); }
    const wv = new Float32Array(12).fill(1); for (let i = 0; i < 3; i++) wv[i * 4 + 1] = 0; this.waves.forEach((w, i) => wv.set([w.r * 0.42, w.s * Math.exp(-w.r * 0.045) * sstep(0, 1.2, w.r), 0.35 + w.r * 0.022, 0], i * 4)); const wo = this.waves[0]?.o || S.o;
    return { cam, fwd, right, up, uCam: cam, uFwd: fwd, uRight: right, uUp: up, uTan: [t * asp, t], uShift: [sx / Math.max(asp, 0.7), sy], uLd: Ld, uLr: Lr, uLu: Lu, uLo: S.c, uLs: [S.r, S.r * 2], uGob: S.gob, uKey: S.key, uPt: pts, uSp: sp, uSd: sd, uWave: wv, uWo: wo, uBurst: this.bursts.flatMap((b) => [b[0], b[1], 0, 0]), uSpeed: 100, uFine: 0, uSnare: this.flash, uHat: this.hat, uOpen: clamp(this.open * 1.2) + 0.5 * this.slam * 0, uTime: y, uBass: this.bass, uFocus: S.f2 ? mix(S.f, S.f2, u) : S.f, uAper: S.ap, uExp: 1.12 * (S.exp || 1), uHaze: S.haze || 1, uMirror: 0, uPunch: this.punch };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k, lin = gl.LINEAR;
    if (!this.noise) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic'), mip = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, PHONE ? 4 : 8); };
      this.noise = k.target(512, 512, { wrap: 'repeat', format: 'rgba8' }); k.pass(this.pNoise, {}, this.noise); mip(this.noise); this.grad = k.target(512, 512, { wrap: 'repeat' }); k.pass(this.pGrad, { uTex: this.noise }, this.grad); mip(this.grad);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, TEX, ROWS); for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.NEAREST); this.tab = { tex: t };
    }
    if (!this.geo) {
      if (!this.world.S) { const keep = this.world; this.world = null; this._make(); keep.drv.forEach((d, i) => Object.assign(this.world.drv[i], { e: d.e, v: d.v, g: d.g })); }
      const S = this.world.S, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), ix = new Uint32Array(S.i.length + S.glass.length); ix.set(S.i); ix.set(S.glass, S.i.length);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, S.v.subarray(0, S.n * 12), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      [[3, 0], [3, 12], [2, 24], [4, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 48, o); }); gl.bindVertexArray(k.h.vao); this.geo = { vao, n: S.i.length, g: S.glass.length, bufs: [vb, ib] }; this.world.S = null;
    }
    if (!this.sm) {
      const N = detail === 0 || PHONE ? 1024 : 2048, tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, PHONE ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24, N, N);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, lin], [gl.TEXTURE_MAG_FILTER, lin], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.sm = { tex, fbo, W: N, H: N };
    }
    if (this.rt?.W === W && this.rt.H === H) return; this._freeSized();
    const scene = k.target(W, H), fmt = scene.format === 'rgba8' ? gl.RGBA8 : gl.RGBA16F, can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES), samples = Math.min(detail === 0 || PHONE ? 2 : 4, can?.[0] || 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; }, ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const h = [Math.ceil(W / 2), Math.ceil(H / 2)], q = PHONE ? [Math.ceil(W / 3), Math.ceil(H / 3)] : h, mir = k.target(...q, { depth: true }); gl.bindTexture(gl.TEXTURE_2D, mir.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.rt = { W, H, scene, ms, mir, ao: k.target(...h, { format: 'rgba8' }), vol: k.target(...h), pre: k.target(...h), blur: k.target(...h) };
  }
  _freeSized() {
    if (!this.rt) return; const k = this.k, gl = k.gl, r = this.rt; for (const t of [r.scene, r.mir, r.ao, r.vol, r.pre, r.blur]) k.free(t); gl.deleteFramebuffer(r.ms.fbo); gl.deleteRenderbuffer(r.ms.c); gl.deleteRenderbuffer(r.ms.d); this.rt = null;
  }
  release() {
    const gl = this.k?.gl; if (gl) {
      this._freeSized(); if (this.geo) { gl.deleteVertexArray(this.geo.vao); this.geo.bufs.forEach((b) => gl.deleteBuffer(b)); this.geo = null; }
      if (this.sm) { gl.deleteTexture(this.sm.tex); gl.deleteFramebuffer(this.sm.fbo); this.sm = null; } if (this.tab) { gl.deleteTexture(this.tab.tex); this.tab = null; } this.k.free(this.noise); this.k.free(this.grad); this.noise = this.grad = null;
    }
    this.world = null; this.data = null; this._clear();
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm(); const k = this.k;
    if (!k.ok || !k.ready(this.pMain, this.pShadow, this.pNoise, this.pGrad, this.pAo, this.pVol, this.pVb, this.pDust, this.pPre, this.pBlur, this.pPost)) { ctx.fillStyle = '#0a0705'; ctx.fillRect(0, 0, w, h); return; }
    const gl = k.gl; this._make(); this.step(audio, dt); k.begin(w, h, BUDGET); this._targets(); this._pack();
    gl.bindTexture(gl.TEXTURE_2D, this.tab.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX, ROWS, gl.RGBA, gl.FLOAT, this.data);
    const U = this._uniforms(w / h), { geo, rt, sm } = this, body = () => gl.drawElements(gl.TRIANGLES, geo.n, gl.UNSIGNED_INT, 0), glass = () => gl.drawElements(gl.TRIANGLES, geo.g, gl.UNSIGNED_INT, geo.n * 4); U.uNoise = this.noise; U.uGrad = this.grad; U.uT = this.tab; U.uShadow = sm; U.uMir = this.noise;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    k.use(this.pShadow, { ...U, uShadow: this.noise }, sm); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(geo.vao); body();
    if (this._shot().floor !== false) { // the floor mirrors what stands on it
      const m = (v) => [v[0], -v[1], v[2]]; k.use(this.pMain, { ...U, uMirror: 1, uCam: m(U.cam), uFwd: m(U.fwd), uRight: m(U.right), uUp: m(U.up) }, rt.mir); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); body(); gl.bindTexture(gl.TEXTURE_2D, rt.mir.tex); gl.generateMipmap(gl.TEXTURE_2D);
    }
    k.use(this.pMain, { ...U, uMir: rt.mir }, rt.ms); gl.clearColor(0.004, 0.004, 0.005, 60); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(geo.vao); body();
    gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquationSeparate(gl.FUNC_ADD, gl.MIN); glass(); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(k.h.vao);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo); gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pAo, { ...U, uTex: rt.scene }, rt.ao); k.pass(this.pVol, { ...U, uTex: rt.scene }, rt.pre); k.pass(this.pVb, { ...U, uTex: rt.scene, uVol: rt.pre }, rt.vol);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    for (const [kind, n] of [[0, PHONE ? 700 : 1500]]) { k.use(this.pDust, { ...U, uTex: rt.scene, uKind: kind, uList: [this.emit, this.world.tw.length] }, rt.vol); gl.bindVertexArray(k.h.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    gl.disable(gl.BLEND);
    k.pass(this.pPre, { ...U, uTex: rt.scene, uAo: rt.ao, uVol: rt.vol }, rt.pre); k.pass(this.pBlur, { ...U, uTex: rt.pre }, rt.blur); k.pass(this.pPost, { ...U, uTex: rt.scene, uAo: rt.ao, uVol: rt.vol, uBlur: rt.blur }, null);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const [kind, n] of [[0, PHONE ? 800 : 1900], [1, PHONE ? 350 : 700], [2, this.world.tw.length]]) { k.use(this.pDust, { ...U, uTex: rt.scene, uKind: kind, uFine: 1, uList: [this.emit, 0] }, null); gl.bindVertexArray(k.h.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ZERO);
    k.blit(ctx, w, h);
  }
}

const SHOT_T = 9.5;
// p: eye, from and to; a: what it looks at; t: width of view; f: focus; ap: aperture; o: where kicks start; ld: way the daylight falls; c, r: where shadows are drawn; gob: how much daylight falls outside the windows' shafts
const SHOTS = [
  { p: [[1.0, 2.7, 6.6], [0.2, 3.3, 1.6]], a: [[0, 6.3, -20], [0, 6.9, -22]], t: 0.50, f: 20, ap: 0.25, o: [0, ROSE, END + 1], ld: [0.60, -0.52, -0.60], c: [0, 7, -12], r: 20, gob: 0.10, key: 6 },
  { p: [[2.7, 1.9, 3.3], [3.1, 1.5, 2.2]], a: [[6.3, 1.75, 0.6], [6.3, 1.8, 0.5]], t: 0.40, f: 4.3, f2: 3.6, ap: 0.6, o: [5.9, 1.8, 0.5], ld: [0.36, -0.66, -0.66], c: [5, 3, 0], r: 7, gob: 1, key: 4.6, exp: 0.9, floor: true, lamps: [[0.5, 5.8, 4.5], [2.5, 6.5, -4.0]], aim: [6.3, 1.9, 0.2], li: 0.5, lf: 3.5, cone: 0.9 },
  { p: [[3.9, 2.9, 5.2], [3.9, 3.9, 1.6]], a: [[7.3, 3.7, -8], [7.0, 4.5, -12]], t: 0.44, f: 7, ap: 0.34, o: [6, 4, -3], ld: [0.60, -0.52, -0.60], c: [3, 6, -8], r: 16, gob: 0.35, key: 5.5, haze: 0.75, li: 0.6 },
  { p: [[-3.9, 2.55, END + 11.6], [-2.6, 2.5, END + 11.3]], a: [[0.6, 2.2, END + 8.8], [1.4, 2.1, END + 8.6]], t: 0.36, f: 3.2, ap: 1.0, o: [0, 3, END + 1], ld: [0.60, -0.52, -0.60], c: [0, 6, -14], r: 18, gob: 0.2, key: 5, lamps: [[4.6, 8.5, -15], [-4.6, 8.5, -17]], aim: [3.5, 2.6, -21.5], li: 0.9, lf: 6.5, cone: 0.9 },
  { p: [[-2.4, 0.6, -1.0], [-1.6, 0.8, -3.0]], a: [[4.6, 8.2, -8.6], [4.0, 9.6, -11]], t: 0.58, f: 13, ap: 0.3, o: [6, 5, -6], ld: [0.60, -0.52, -0.60], c: [2, 8, -8], r: 18, gob: 0.15, key: 6 },
];
