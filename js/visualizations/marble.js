/**
 * Perpetual Motion: a mirror-steel ball races down an endless machine that
 * throws every piece of its track into place just before the ball arrives.
 * Each piece stands on its own piston in a long engine bed.
 *
 *   kick    the piston under the ball punches up and throws it over a gap; the
 *           pieces below the arc drop out, the one that catches it swings in
 *   bass    flywheels lurch and the whole track heaves in deep waves that the
 *           ball rides: long for low notes, short for high. Shakes the picture
 *   snare   a toothed brass trap claps shut just behind the ball, with sparks
 *   hats    a row of ratchet wheels below the track snaps on by a tooth
 *   melody  tone bars swing down beside the ball and glow, long for low notes
 *   drop    the track falls away, the ball plunges through a train of turning
 *           gears and is caught by a banked spiral
 *   silence the ball circles in a marble bowl while the machine idles
 */
import { GLKit } from '../lib/glhost.js?v=16';
import { PHONE } from '../lib/stage.js?v=16';

const TAU = Math.PI * 2, BUDGET = 1.5e6;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap = (a) => a - TAU * Math.round(a / TAU);
const mod = (a, n) => ((a % n) + n) % n;
const SP = 1.3;                       // from one piece of track to the next
const R = 0.62, SEAT = 0.505;         // the ball, and its middle above the rails
const HOLE = -1.15, BACK = 12, AHEAD = 24, LOOP = 27, LOOP_R = LOOP * SP / TAU, FALL = 12;
const MESH = ['deck', 'rod', 'base', 'stub', 'ratchet', 'pawl', 'bar', 'fly', 'conrod', 'gear', 'pinion', 'jaw', 'column', 'girder', 'bowl', 'ball'];
const SPRITES = 260, LAMPS = 5, CAP = 560;
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const LD = nrm([0.50, -0.80, -0.42]), LR = nrm(cross(LD, [0, 1, 0])), LU = cross(LR, LD), BOXR = 12.5, BOXD = 34;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
precision highp samplerCube;
`;
const VERT_COMMON = `
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aL; layout(location = 3) in float aM;
layout(location = 4) in vec4 i0; layout(location = 5) in vec4 i1; layout(location = 6) in vec4 i2; layout(location = 7) in vec4 i3;
vec3 place() { return i0.xyz * aP.x + i1.xyz * aP.y + i2.xyz * aP.z + vec3(i0.w, i1.w, i2.w); }`;
const LIGHT = `uniform vec3 uLr, uLu, uLd, uOrg; uniform vec2 uGob;
vec3 toLight(vec3 p) { return vec3(dot(p, uLr) / ${BOXR.toFixed(1)}, dot(p, uLu) / ${BOXR.toFixed(1)}, dot(p, uLd) / ${BOXD.toFixed(1)}) * 0.5 + 0.5; }
// the sun comes through tall barred windows
float gobo(vec3 p) {
  vec2 q = vec2(dot(p, uLr), dot(p, uLu)) + uGob; float a = abs(fract(q.x / 8.0) - 0.5) * 8.0, b = abs(fract(q.y / 16.0) - 0.5) * 16.0;
  float w = smoothstep(3.25, 2.85, a) * smoothstep(7.6, 7.1, b);
  return w * (1.0 - 0.75 * smoothstep(0.20, 0.10, abs(a - 1.1))) * (1.0 - 0.75 * smoothstep(0.20, 0.10, abs(fract(q.y / 3.2) - 0.5) * 3.2));
}`;
// the hall: a nave of hazy windows on both sides that runs on without end
const HALL = `
vec3 haze(vec3 d) {
  float s = smoothstep(0.1, 1.0, abs(d.z));
  vec3 c = vec3(0.20, 0.33, 0.37) * smoothstep(0.55, 0.95, d.y) + mix(vec3(0.0020, 0.0085, 0.011), vec3(0.010, 0.042, 0.050), smoothstep(-0.6, 0.35, d.y));
  return c + vec3(0.020, 0.015, 0.008) * exp(-pow((d.y - 0.16) * 2.6, 2.0)) * (0.35 + 0.65 * s);
}
vec3 hall(vec3 d, float soft) {
  float wall = d.z < 0.0 ? -34.0 - uOrg.z : 30.0 - uOrg.z, t = wall / (abs(d.z) < 1e-3 ? 1e-3 * sign(d.z + 1e-6) : d.z);
  vec2 h = vec2(uOrg.x + d.x * t, uOrg.y + d.y * t); float e = 0.25 + t * 0.012 + soft * 5.0;
  float near = step(0.0, d.z), W = 9.0 + 9.0 * near; float u = abs(fract(h.x / W) - 0.5) * W / (1.0 + 0.75 * near), v = (fract(h.y / 26.0 + 0.27) - 0.5) * 26.0;
  float top = v - 4.5, w = top > 0.0 ? length(vec2(u, top)) : u, in1 = smoothstep(2.5 + e, 2.5 - e, w) * smoothstep(-9.0 - e, -9.0 + e, v);
  float bar = 1.0 - (1.0 - smoothstep(0.0, 1.0, soft * 6.0)) * (0.72 - 0.42 * near) * max(smoothstep(0.24 + e * 0.3, 0.05, abs(u - 0.9)), smoothstep(0.24 + e * 0.3, 0.05, abs(fract(v / 2.6) - 0.5) * 2.6));
  float side = smoothstep(0.02, 0.35, abs(d.z)), far = exp(-max(t - 30.0, 0.0) * 0.022) * mix(1.0, smoothstep(-0.16, 0.10, d.y) * (1.0 - 0.8 * smoothstep(0.55, 0.9, d.y)), near);
  float halo = exp(-max(w - 1.5, 0.0) * 0.55) * smoothstep(-13.0, -6.0, v) * smoothstep(13.0, 6.0, v);
  vec3 sun = d.z > 0.0 ? vec3(1.25, 0.92, 0.60) * 6.5 * (0.35 + 0.65 * smoothstep(-5.0, 9.0, v)) : vec3(1.20, 0.70, 0.32) * 0.80;
  return haze(d) + sun * in1 * bar * far * side * (0.55 + 0.45 * smoothstep(-9.0, 7.0, v)) + vec3(0.050, 0.029, 0.012) * halo * far * side;
}`;
const SHADOW_VERT = `${HEAD}${VERT_COMMON}${LIGHT}
void main() { gl_Position = vec4(toLight(place()) * 2.0 - 1.0, 1.0); }`;
const SHADOW_FRAG = `${HEAD}void main() {}`;
const VERT = `${HEAD}${VERT_COMMON}
uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan, uShift; out vec3 vP, vN, vO; out vec2 vL; flat out vec4 vI; flat out float vM;
void main() {
  vP = place(); vN = i0.xyz * aN.x + i1.xyz * aN.y + i2.xyz * aN.z; vL = aL; vM = aM; vI = i3; vO = aP;
  vec3 d = vP - uCam; float z = dot(d, uFwd);
  gl_Position = vec4(dot(d, uRight) / uTan.x, dot(d, uUp) / uTan.y, z * 1.004 - 0.3, z);
  gl_Position.xy += uShift * z;
}`;
const FRAG = (CUBE) => `${HEAD}${LIGHT}${HALL}
in vec3 vP, vN, vO; in vec2 vL; flat in vec4 vI; flat in float vM; out vec4 o;
uniform vec3 uCam, uBall; uniform sampler2D uNoise; uniform sampler2DShadow uShadow; uniform samplerCube uCube; uniform vec4 uLamp[${LAMPS}]; uniform vec3 uLampC[${LAMPS}];
uniform float uHat;
float shadowed(vec3 P, vec3 N) {
  vec3 s = toLight(P + N * 0.045); s.z -= 0.0009; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.495 || s.z > 1.0) return 1.0;
  ${CUBE ? 'return texture(uShadow, s);' : `float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, w = 0.0;
  for (int i = 0; i < ${PHONE ? 6 : 10}; i++) { float f = float(i), r = sqrt((f + 0.5) / ${PHONE ? '6.0' : '10.0'}) * 0.0036; w += texture(uShadow, s + vec3(cos(a + f * 2.4) * r, sin(a + f * 2.4) * r, 0.0)); }
  return w / ${PHONE ? '6.0' : '10.0'};`}
}
vec3 env(vec3 d, float r) {
  ${CUBE ? 'return hall(d, r);' : 'vec3 c = textureLod(uCube, d, 7.0 * sqrt(max(r - 0.015, 0.0)) * 1.15).rgb; return mix(c, hall(d, r), 0.35);'}
}
vec3 bump(vec3 N, vec2 g) {
  vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, N), r2 = cross(N, dx); vec2 a = dFdx(vL), b = dFdy(vL);
  vec3 T = r1 * a.x + r2 * b.x, B = r1 * a.y + r2 * b.y; float m = max(dot(T, T), dot(B, B)); if (m < 1e-20) return N;
  return normalize(N - (T * g.x + B * g.y) * inversesqrt(m) * sign(dot(dx, r1)));
}
void main() {
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N0 = normalize(vN); if (dot(N0, V) > 0.0) N0 = -N0;
  vec3 N = N0; int m = int(vM + 0.5); vec2 L = vL + vI.y * vec2(3.17, 1.73);
  vec4 big = texture(uNoise, L * 0.085), mid = texture(uNoise, L * 0.37 + 0.3), fine = texture(uNoise, L * 1.7);
  vec3 f0 = vec3(0.04), alb = vec3(0), add = vec3(0); float r = 0.3, metal = 1.0;
  float grime = smoothstep(0.42, 0.72, big.x * 0.6 + mid.w * 0.4);
  if (m == 0) {                               // brushed brass, browned where nobody polishes it
    float g = texture(uNoise, vec2(L.x * 0.05, L.y * 1.9)).y - 0.5; f0 = mix(vec3(0.83, 0.51, 0.215), vec3(0.30, 0.145, 0.055), grime * 0.8);
    N = bump(N0, vec2(0.02 * (fine.y - 0.5), g * 0.10)); r = 0.27 + 0.18 * grime;
  } else if (m == 6) { f0 = vec3(0.93, 0.59, 0.25) * (1.0 - 0.35 * grime); r = 0.17 + 0.14 * smoothstep(0.45, 0.75, mid.x); N = bump(N0, (mid.yz - 0.5) * 0.035); }
  else if (m == 1) { f0 = vec3(0.66, 0.67, 0.68) * (1.0 - 0.3 * grime); r = 0.17 + 0.14 * smoothstep(0.5, 0.8, mid.x); N = bump(N0, vec2(0.0, (texture(uNoise, vec2(L.x * 0.07, L.y * 1.1)).y - 0.5) * 0.045)); }
  else if (m == 9) { float g = texture(uNoise, vec2(L.x * 0.07, L.y * 2.0)).y - 0.5; f0 = vec3(0.60, 0.605, 0.61) * (1.0 - 0.4 * grime); alb = vec3(0.13); r = 0.30; N = bump(N0, vec2(0.0, g * 0.12)); }
  else if (m == 2) {                          // oiled walnut: long grain, pores, worn edges
    vec2 q = vec2(L.x * 0.16, L.y * 0.9); float w = texture(uNoise, q * 0.5).x, ringy = 0.5 + 0.5 * sin((L.y * 9.0 + w * 26.0)), pore = texture(uNoise, vec2(L.x * 0.22, L.y * 5.0)).y;
    alb = mix(vec3(0.075, 0.028, 0.011), vec3(0.245, 0.108, 0.042), 0.55 * ringy + 0.45 * texture(uNoise, vec2(L.x * 0.05, L.y * 1.1)).z);
    alb *= 0.62 + 0.55 * smoothstep(0.26, 0.55, pore); metal = 0.0; r = 0.27 + 0.20 * (1.0 - pore); N = bump(N0, vec2(0.0, (pore - 0.5) * 0.18)); alb *= 1.0 - 0.35 * grime;
  } else if (m == 3) {                        // veined marble
    vec2 q = L * 0.11, k = (texture(uNoise, q * 0.6).xw - 0.5) * 0.55; float a = abs(texture(uNoise, q + k).x - 0.5), b = abs(texture(uNoise, q * 2.3 + k * 1.7 + 0.4).w - 0.5), cl = texture(uNoise, q * 1.1 + k.yx).z;
    float v1 = exp(-a * 42.0), v2 = exp(-b * 60.0) * 0.55;
    alb = mix(vec3(0.66, 0.64, 0.59), vec3(0.47, 0.475, 0.46), smoothstep(0.35, 0.65, cl)); alb = mix(alb, vec3(0.115, 0.135, 0.14), clamp(v1 * 0.95 + v2 * 0.7, 0.0, 0.92)); alb = mix(alb, vec3(0.42, 0.25, 0.10), v1 * v1 * 0.45 * smoothstep(0.4, 0.6, big.w));
    metal = 0.0; r = 0.13 + 0.10 * mid.x; alb *= 1.0 - 0.25 * grime;
  } else if (m == 4) {                        // cast iron, rough from the sand, rust in the hollows
    alb = mix(vec3(0.030, 0.033, 0.035), vec3(0.085, 0.038, 0.017), smoothstep(0.52, 0.72, mid.x * 0.5 + big.w * 0.5)); metal = 0.0; f0 = vec3(0.09); r = 0.46; N = bump(N0, (fine.yz - 0.5) * 0.30);
  } else if (m == 5) {                        // bottle-green enamel over iron, chipped
    float chip = smoothstep(0.66, 0.69, mid.x * 0.55 + fine.x * 0.45 + 0.05 * big.x); alb = mix(vec3(0.006, 0.030, 0.027), vec3(0.010, 0.048, 0.040), mid.w); alb = mix(alb, vec3(0.10, 0.055, 0.03), chip); alb *= 1.0 - 0.4 * grime;
    metal = 0.0; f0 = vec3(0.05); r = mix(0.13, 0.5, chip) + 0.08 * grime; N = bump(N0, (texture(uNoise, L * 0.6).yz - 0.5) * 0.04);
  } else if (m == 7) { f0 = mix(vec3(0.05, 0.10, 0.24), vec3(0.12, 0.10, 0.17), mid.x); r = 0.16; }
  else if (m == 8) {                          // tone bars: bronze that glows when struck
    float g = texture(uNoise, vec2(L.x * 3.1, L.y * 0.09)).y - 0.5; f0 = mix(vec3(0.95, 0.60, 0.30), vec3(0.5, 0.27, 0.12), grime * 0.5); r = 0.2; N = bump(N0, vec2(g * 0.18, 0.0));
    float h = vI.x, mid1 = exp(-pow((vO.y + 0.55) * 1.7, 2.0)); add = mix(vec3(1.0, 0.12, 0.012), vec3(1.0, 0.27, 0.035), clamp(h * mid1 * 0.9, 0.0, 1.0)) * h * (0.5 + 1.2 * mid1) * (0.85 + 0.5 * g);
  } else if (m == 10) {                       // the ball: a mirror, a little scratched, with two inlaid brass rings
    vec3 b = normalize(vO); float scr = texture(uNoise, b.xy * 1.3 + b.z).y, e = min(abs(b.z - 0.0), abs(b.x)); float in1 = smoothstep(0.050, 0.042, e), groove = smoothstep(0.014, 0.004, abs(e - 0.054));
    f0 = mix(vec3(0.90, 0.91, 0.92), vec3(1.0, 0.64, 0.24), in1) * (1.0 - 0.85 * groove); r = 0.015 + 0.10 * in1 + 0.05 * smoothstep(0.60, 0.85, mid.x) + 0.05 * smoothstep(0.74, 0.86, scr);
  }
  float face = max(dot(N, -V), 0.0), F = pow(1.0 - face, 5.0); vec3 Rf = reflect(V, N); if (dot(Rf, N0) < 0.0) Rf = normalize(Rf - 1.9 * dot(Rf, N0) * N0);
  ${CUBE ? '' : `if (m == 10 && Rf.y < 0.0) { float t = (uBall.y - ${SEAT.toFixed(3)} - 0.05 - vP.y) / Rf.y; Rf = normalize(vP + Rf * clamp(t, 0.02, 30.0) - uBall); }`}
  float sh = shadowed(vP, N0) * (0.16 + 0.84 * gobo(vP)), nl = max(dot(N, -uLd), 0.0); vec3 sun = vec3(3.9, 2.95, 1.90);
  vec3 H = normalize(-uLd - V); float nh = max(dot(N, H), 0.0), a2 = max(r * r, 0.004); a2 *= a2; float dd = nh * nh * (a2 - 1.0) + 1.0, spec = min(a2 / (3.1416 * dd * dd), 60.0) * 0.25;
  float occ = smoothstep(-6.5, -0.5, vP.y - uBall.y + 1.0) * 0.72 + 0.28;
  vec3 amb = (mix(vec3(0.020, 0.040, 0.044), vec3(0.085, 0.120, 0.120), N.y * 0.5 + 0.5) + vec3(0.24, 0.175, 0.105) * max(N.z, 0.0)) * 1.6;
  vec3 ff = metal > 0.5 ? f0 + (1.0 - f0) * F : f0 + (1.0 - f0) * F * (1.0 - r) * 0.8;
  vec3 c = env(Rf, r) * ff * mix(0.62, 1.0, sh) * occ + sun * sh * nl * spec * ff;
  c += ff * metal * (m == 0 ? 0.3 + 0.5 * mid.x : 1.0) * max(N.z, 0.0) * vec3(0.085, 0.062, 0.036) * smoothstep(0.05, 0.3, r) * (0.5 + 0.5 * sh);
  c += alb * (amb * occ + sun * sh * nl * 0.62);
  for (int i = 0; i < ${LAMPS}; i++) { vec3 q = uLamp[i].xyz - vP; float d = dot(q, q); q *= inversesqrt(d); float a = (m == 8 ? 0.15 : 1.0) / (0.5 + d); c += uLampC[i] * uLamp[i].w * a * ((alb + 0.10 * f0 * metal) * max(dot(N, q) + 0.15, 0.0) * 1.6 + ff * pow(max(dot(Rf, q), 0.0), mix(160.0, 8.0, min(1.0, r * 2.4))) * 2.4); }
  if (vI.z > 0.0) c += f0 * uHat * (2.4 * pow(max(dot(Rf, normalize(vec3(-0.2, 0.55, 0.8))), 0.0), 3.0) + 0.30);
  if (m == 8) c *= 1.0 - 0.75 * clamp(vI.x, 0.0, 1.0);
  c += add;
  float fog = 1.0 - exp(-max(dist - 7.0, 0.0) * 0.026 - max(-vP.y + uBall.y - 3.0, 0.0) * 0.085);
  c = mix(c, haze(V) * 1.25, clamp(fog, 0.0, 1.0));
  o = vec4(min(c, vec3(m == 10 ? 9.0 : 3.5)), dist);
}`;
const SKY_FRAG = `${HEAD}${LIGHT}${HALL}
in vec2 vUv; out vec4 o; uniform vec3 uRight, uUp, uFwd; uniform vec2 uTan, uShift;
void main() { vec2 p = vUv * 2.0 - 1.0 - uShift; o = vec4(hall(normalize(uFwd + uRight * p.x * uTan.x + uUp * p.y * uTan.y), 0.0), 60.0); }`;
const SPR_VERT = `${HEAD}
layout(location = 0) in vec4 aA; layout(location = 1) in vec4 aB; layout(location = 2) in vec4 aC; uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan, uShift; out vec2 vQ; out vec4 vC; out float vK;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vQ = q; vC = aC; vK = aB.w;
  vec3 d = aA.xyz - uCam; vec2 v = vec2(dot(aB.xyz, uRight), dot(aB.xyz, uUp)); float l = length(v); vec2 a = l > 1e-4 ? v / l : vec2(1, 0);
  vec2 off = a * q.x * (aA.w + l) + vec2(-a.y, a.x) * q.y * aA.w; float z = dot(d, uFwd);
  gl_Position = z < 0.6 ? vec4(2, 2, 2, 1) : vec4((dot(d, uRight) + off.x) / uTan.x, (dot(d, uUp) + off.y) / uTan.y, z * 1.004 - 0.3, z); gl_Position.xy += uShift * z;
}`;
const SPR_FRAG = `${HEAD}in vec2 vQ; in vec4 vC; in float vK; out vec4 o; uniform sampler2D uNoise;
void main() { float d = dot(vQ, vQ); if (d > 1.0) discard; float a = vK > 0.5 ? (1.0 - d) * (1.0 - d) * smoothstep(0.25, 0.7, texture(uNoise, vQ * 0.16 + vC.a).x + 0.25 * (1.0 - d)) : exp(-d * 3.5) * (1.0 - d); o = vec4(vC.rgb * a, 0.0); }`;
const QUAD_IN = `${HEAD}in vec2 vUv; out vec4 o; uniform sampler2D uTex, uAo, uBlur, uVol; uniform vec2 uRes, uTan, uShift; uniform float uFocus, uAper; float ign() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;
const AO_FRAG = `${QUAD_IN}
void main() {
  float d = texture(uTex, vUv).a, a = ign() * 6.283, s = 0.0;
  for (int i = 0; i < 10; i++) {
    float f = float(i), r = (f + 0.6) / 10.0; vec2 q = vec2(cos(a + f * 2.4), sin(a + f * 2.4)) * r * 0.42 / (d * uTan);
    float x = d - texture(uTex, vUv + q).a, y = d - texture(uTex, vUv - q).a, h = (x + y) * 0.5 / (0.38 * r + 0.04);
    s += clamp(h, 0.0, 1.0) * (1.0 - smoothstep(0.6, 2.2, max(x, y)));
  }
  o = vec4(1.0 - 0.85 * clamp(s / 10.0 * 1.8, 0.0, 1.0));
}`;
// light shafts: how much of the way to what is seen lies in the sun
const VOL_FRAG = `${QUAD_IN}${LIGHT}
uniform vec3 uCam, uRight, uUp, uFwd; uniform sampler2DShadow uShadow; uniform sampler2D uNoise;
void main() {
  vec2 p = vUv * 2.0 - 1.0 - uShift; vec3 d = normalize(uFwd + uRight * p.x * uTan.x + uUp * p.y * uTan.y); float far = min(texture(uTex, vUv).a, 30.0), j = ign(), s = 0.0; const int N = ${PHONE ? 9 : 18};
  for (int i = 0; i < N; i++) {
    float t = far * (float(i) + j) / float(N); vec3 P = uCam + d * t, q = toLight(P); float l = gobo(P);
    if (l > 0.01 && max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.495 && q.z < 1.0) l *= texture(uShadow, q);
    s += l * (0.55 + 0.9 * texture(uNoise, P.xy * 0.045 + P.z * 0.021 + uGob * 0.01).x);
  }
  s = s / float(N); o = vec4(s * s * 1.35 * far * 0.0125 * (0.5 + 0.9 * pow(max(dot(d, -uLd), 0.0), 3.0)));
}`;
const COC = `float coc(float d) { return clamp((1.0 / uFocus - 1.0 / d) * uAper * uFocus, -1.0, 1.0); }`;
const SOFT = `vec4 soft(sampler2D t) { vec2 p = 1.0 / vec2(textureSize(t, 0)); vec4 a = vec4(0); for (int i = 0; i < 9; i++) a += texture(t, vUv + (vec2(i % 3, i / 3) - 1.0) * p); return a / 9.0; }
vec4 wide(sampler2D t) { vec2 p = 1.0 / vec2(textureSize(t, 0)); vec4 a = vec4(0); for (int i = 0; i < 16; i++) a += texture(t, vUv + (vec2(i % 4, i / 4) - 1.5) * 1.75 * p); return a / 16.0; }`;
const PRE_FRAG = `${QUAD_IN}${COC}${SOFT}
void main() { vec4 t = texture(uTex, vUv); o = vec4(min(t.rgb, 3.5) * soft(uAo).r, coc(t.a)); }`;
const BLUR_FRAG = `${QUAD_IN}
void main() {
  vec4 c = texture(uTex, vUv); vec3 s = c.rgb; float w = 1.0, big = abs(c.a);
  for (int i = 1; i < ${PHONE ? 20 : 36}; i++) {
    float f = float(i), r = sqrt(f / ${PHONE ? '20.0' : '36.0'}), a = f * 2.39996; vec2 q = vec2(cos(a) * uRes.y / uRes.x, sin(a)) * r * 0.0125;
    vec4 t = texture(uTex, vUv + q); float k = abs(t.a); if (t.a > c.a) k = min(k, abs(c.a));
    float m = smoothstep(r - 0.15, r + 0.10, k); s += t.rgb * m; w += m; if (t.a < 0.0) big = max(big, k * m);
  }
  o = vec4(s / w, big);
}`;
const POST_FRAG = `${QUAD_IN}${COC}${SOFT}
uniform float uFlash;
void main() {
  vec4 t = texture(uTex, vUv), b = texture(uBlur, vUv);
  b.rgb = soft(uBlur).rgb; vec3 c = mix(t.rgb * soft(uAo).r, b.rgb, smoothstep(0.10, 0.40, max(abs(coc(t.a)), b.a)));
  c += vec3(1.0, 0.68, 0.36) * wide(uVol).r;
  vec2 v = vUv - 0.5; c *= (1.0 - 1.0 * dot(v, v)) * (1.0 + uFlash);
  c *= 1.12; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.40);
  float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(c, c * vec3(0.70, 1.03, 1.12), 0.8 * (1.0 - smoothstep(0.05, 0.60, l)));
  c += (ign() - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
const NOISE_FRAG = `${HEAD}in vec2 vUv; out vec4 o;
float h(ivec2 p, int per, int s) { p = ((p % per) + per) % per; uint x = uint(p.x + p.y * 733 + s * 9176) * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return float((x >> 22u) ^ x) / 4294967295.0; }
float n(vec2 p, int per, int s) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i, per, s), h(i + ivec2(1, 0), per, s), f.x), mix(h(i + ivec2(0, 1), per, s), h(i + ivec2(1, 1), per, s), f.x), f.y); }
float fb(vec2 u, int per, int s) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(u * float(per), per, s + i); per *= 2; a *= 0.5; } return v; }
void main() { o = vec4(fb(vUv, 6, 1), n(vUv * 256.0, 256, 9) * 0.6 + n(vUv * 128.0, 128, 5) * 0.4, fb(vUv, 20, 20), fb(vUv, 9, 33)); }`;

const ring = (r, n, f = null) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = f ? f(a) : r; return [q * Math.cos(a), q * Math.sin(a)]; });

/** Builds the meshes: quads with a finish and a place on the surface. */
class Solid {
  constructor() { this.v = []; this.i = []; this.n = 0; this.r = {}; this.at(); }
  /** Where the next shapes go: the axes their x, y, z lie along, and the origin. */
  at(o = [0, 0, 0], X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]) { this.m = [X, Y, Z, o]; return this; }
  mesh(name, f) { this.lo = name.endsWith('L'); const i = this.i.length; this.at(); f(); let r = 0; for (let q = i; q < this.i.length; q++) { const p = this.i[q] * 9; r = Math.max(r, Math.hypot(this.v[p], this.v[p + 1], this.v[p + 2])); } this.r[name] = { off: i, n: this.i.length - i, rad: r, verts: this.n }; }
  quad(p, n, l, mat) {
    const [X, Y, Z, o] = this.m;
    for (let k = 0; k < 4; k++) {
      const a = p[k], b = n[k];
      this.v.push(X[0] * a[0] + Y[0] * a[1] + Z[0] * a[2] + o[0], X[1] * a[0] + Y[1] * a[1] + Z[1] * a[2] + o[1], X[2] * a[0] + Y[2] * a[1] + Z[2] * a[2] + o[2],
        X[0] * b[0] + Y[0] * b[1] + Z[0] * b[2], X[1] * b[0] + Y[1] * b[1] + Z[1] * b[2], X[2] * b[0] + Y[2] * b[1] + Z[2] * b[2], l[k][0], l[k][1], mat);
    }
    this.i.push(this.n, this.n + 1, this.n + 2, this.n, this.n + 2, this.n + 3); this.n += 4;
  }
  /** A block with chamfered edges; the grain runs along x. */
  box(c, h, bev, mat, edge = mat) {
    if (this.lo && Math.min(...h) < 0.1) bev = 0;
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const s of [-1, 1]) {
        const P = (su, sv, full) => { const p = [0, 0, 0]; p[a] = c[a] + s * h[a]; p[u] = c[u] + su * (h[u] - bev); p[v] = c[v] + sv * (h[v] - bev); return p; }, n = [0, 0, 0]; n[a] = s;
        const L = (p) => (a === 0 ? [p[1], p[2]] : a === 1 ? [p[0], p[2] + 3.1] : [p[0], p[1] + 5.7]), f = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)]; this.quad(f, [n, n, n, n], f.map(L), mat);
        if (!bev) continue;
        for (const t of [-1, 1]) {  // the chamfer between this face and the next one round
          const E = (w, side) => { const p = [0, 0, 0]; p[v] = c[v] + w * (h[v] - bev); p[a] = c[a] + s * (h[a] - (side ? bev : 0)); p[u] = c[u] + t * (h[u] - (side ? 0 : bev)); return p; };
          const q = [E(-1, 0), E(1, 0), E(1, 1), E(-1, 1)], m = [0, 0, 0], k = [0, 0, 0]; m[a] = s * 0.92; m[u] = t * 0.38; k[a] = s * 0.38; k[u] = t * 0.92; this.quad(q, [m, m, k, k], q.map(L), edge);
        }
      }
    }
  }
  /** Turned round the y axis; profile: [radius, height] in order. */
  lathe(prof, { seg = 24, mat = 1, a0 = 0 } = {}) {
    if (PHONE || this.lo) seg = Math.max(6, Math.round(seg * 0.6)); let run = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, z0] = prof[j], [r1, z1] = prof[j + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z0 - z1) / l, nz = (r1 - r0) / l, rm = Math.max(0.05, (r0 + r1) / 2);
      for (let i = 0; i < seg; i++) {
        const a = a0 + (i / seg) * TAU, b = a0 + ((i + 1) / seg) * TAU, c = [[r0, z0, a, run], [r1, z1, a, run + l], [r1, z1, b, run + l], [r0, z0, b, run]];
        this.quad(c.map(([r, h, t]) => [r * Math.cos(t), h, r * Math.sin(t)]), c.map(([, , t]) => [nr * Math.cos(t), nz, nr * Math.sin(t)]), c.map(([, , t, d]) => [t * rm, d]), Array.isArray(mat) ? mat[j] : mat);
      }
      run += l;
    }
  }
  ball(r, seg, mat) { for (let j = 0; j < seg; j++) for (let i = 0; i < seg * 2; i++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => { const a = (x / seg) * Math.PI, b = (y / seg) * Math.PI; return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; }); this.quad(q.map((p) => p.map((x) => x * r)), q, q.map((p) => [p[0] + p[2] * 0.5, p[1] + p[2] * 0.4]), mat); } }
  /** What lies between two lines in the x-y plane, from z0 to z1, bevelled on both faces. */
  band(A, B, { closed = true, z0 = -0.1, z1 = 0.1, bev = 0.03, mat = 0, edge = 6, side = mat, sharp = false, a = true, b = true, two = true }) {
    const n = A.length, m = closed ? n : n - 1, at = (P, i) => P[(i + n) % n], rm = Math.hypot(...A[0]) || 1;
    const seg = (P, i) => { const p = at(P, i), q = at(P, i + 1), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1e-6; return [dy / l, -dx / l]; };
    const nor = (P, i) => { const s = !closed && i === 0 ? seg(P, 0) : seg(P, i - 1), t = !closed && i >= n - 1 ? s : seg(P, i), x = s[0] + t[0], y = s[1] + t[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const inn = (P, i, s) => { const p = at(P, i), q = nor(P, i); return [p[0] - q[0] * s * bev, p[1] - q[1] * s * bev]; };
    const L = closed ? (p) => { const q = Math.hypot(p[0], p[1]); return [Math.atan2(p[1], p[0]) * rm, q]; } : (p) => [p[0], p[1]];
    for (let i = 0; i < m; i++) {
      const A0 = a ? inn(A, i, -1) : at(A, i), A1 = a ? inn(A, i + 1, -1) : at(A, i + 1), B0 = b ? inn(B, i, 1) : at(B, i), B1 = b ? inn(B, i + 1, 1) : at(B, i + 1);
      for (const s of two ? [1, -1] : [1]) {
        const z = s > 0 ? z1 : z0, up = [0, 0, s], f = [A0, B0, B1, A1], l = f.map(L); if (closed) for (const q of l) { if (q[0] - l[0][0] > rm * 3) q[0] -= TAU * rm; if (q[0] - l[0][0] < -rm * 3) q[0] += TAU * rm; }
        this.quad(f.map((p) => [...p, z]), [up, up, up, up], l, mat);
        for (const [P, g, use, I0, I1] of [[B, 1, b, B0, B1], [A, -1, a, A0, A1]]) {
          if (!use) continue; const p = at(P, i), q = at(P, i + 1), e = seg(P, i), n0 = sharp && g > 0 ? e : nor(P, i), n1 = sharp && g > 0 ? e : nor(P, i + 1), k = Math.SQRT1_2, zb = z - s * bev;
          const s0 = [n0[0] * g, n0[1] * g, 0], s1 = [n1[0] * g, n1[1] * g, 0], e0 = [s0[0] * k, s0[1] * k, k * s], e1 = [s1[0] * k, s1[1] * k, k * s], u0 = i * 0.2, u1 = u0 + 0.2;
          this.quad([[...I0, z], [...p, zb], [...q, zb], [...I1, z]], [e0, e0, e1, e1], [[u0, z], [u0, zb], [u1, zb], [u1, z]], edge);
          if (s > 0) { const zc = two ? z0 + bev : z0; this.quad([[...p, zb], [...p, zc], [...q, zc], [...q, zb]], [s0, s0, s1, s1], [[u0, zb], [u0, zc], [u1, zc], [u1, zb]], side); }
        }
      }
    }
  }
}

export class PerpetualMotion {
  constructor() {
    this.name = 'Perpetual Motion'; this.fx = { bloom: 0.26, threshold: 0.66, knee: 0.25, vignette: 0.12, grain: 0, sharpen: 0 };
    this.verts = 0; this._clear();
  }
  warm() {
    this.k ||= new GLKit(); const k = this.k; if (!k.ok) return;
    this.pMain ||= k.program(FRAG(false), VERT); this.pCube ||= k.program(FRAG(true), VERT); this.pShadow ||= k.program(SHADOW_FRAG, SHADOW_VERT); this.pSky ||= k.program(SKY_FRAG);
    this.pSpr ||= k.program(SPR_FRAG, SPR_VERT); this.pNoise ||= k.program(NOISE_FRAG); this.pAo ||= k.program(AO_FRAG); this.pVol ||= k.program(VOL_FRAG);
    this.pPre ||= k.program(PRE_FRAG); this.pBlur ||= k.program(BLUR_FRAG); this.pPost ||= k.program(POST_FRAG);
  }

  // ---------------------------------------------------------------- the run
  _clear() {
    this.seed = 7; this.time = 0; this.quiet = 99; this.bowl = null; this.spiral = false; this.old = []; this.oldT = 9; this.gears = []; this.gearT = 9; this.sites = []; this.n0 = 0; this.loop = 0; this.wait = 0; this.loopC = null;
    this.round = 0; this.loopEnd = -1e9; this.ball = { s: 0, v: 4, y: 0, vy: 0, g: 50, air: false, land: 0 }; this.spin = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.pos = [0, 0, 0]; this.vel = [0, 0, 0];
    this.gap = 0.5; this.lastKick = -9; this.waves = []; this.B = 0; this.Bv = 0; this.ph = 0; this.phGoal = 0; this.wl = 7; this.bass = 0; this.bavg = 0; this.bp = 0.3; this.noteT = -9;
    this.flyA = 0; this.flyV = 0.4; this.gearA = 0; this.gearV = 0.5; this.tick = 0; this.tickGoal = 0; this.pawl = 9; this.hat = 0; this.jaws = []; this.parts = []; this.low = 1;
    this.lamps = Array.from({ length: LAMPS }, () => ({ p: [0, -99, 0], i: 0, c: [1, 0.5, 0.2], k: 3 })); this.sh = [0, 0, 0, 0]; this.sv = [0, 0, 0, 0]; this.flash = 0; this.climb = 0;
    this.shot = 0; this.shotT = 0; this.held = false; this.camS = 0; this.cam = { p: [0, 0, 0], th: 0 }; this.plunge = 99; this.motes = null;
    this._toBowl([0, 0, 0]);
  }
  _rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  _toBowl(c) { this.bowl = { c, a: 0, r: 3.1, t: 0 }; this.sites = []; this.old = []; this.gears = []; this.jaws = []; this.shotT = 0; this.loopC = null; this.loop = 0; this.wait = 0; this.loopEnd = -1e9; this.round = 0; this.plunge = 99; this.ball.air = false; this.camSnap = true; this.bowlEnd = 0; }

  /** Lays the next piece of track behind the last one. */
  _lay() {
    const S = this.sites, a = S[S.length - 1]; let th, y = a.y, bank = 0, kind = 0;
    if (this.wait > 0) { this.wait--; th = a.th; if (!this.wait) { this.loop = LOOP; this.loopTh = a.th; this.loopC = [a.x + Math.sin(a.th) * LOOP_R, a.y, a.z - Math.cos(a.th) * LOOP_R]; } kind = 1; }
    else if (this.loop > 0) { this.loop--; th = a.th - TAU / LOOP; const u = 1 - this.loop / LOOP; y -= 0.27; bank = 0.36 * sstep(0, 0.12, u) * sstep(1, 0.88, u); kind = 1; if (!this.loop) { this.round -= TAU; this.curve = 0; this.loopEnd = (a.i + 1) * SP; } }
    else { const want = this.round + 0.27 * Math.sin(this.curve = (this.curve || 0) + SP * 0.085); th = a.th + clamp(want - a.th, -0.05, 0.05); y += SP * (0.045 * Math.sin(this.curve * 2.3) + 0.14 * this.climb); bank = -(th - a.th) * 2.5; }
    const t = (a.th + th) / 2; S.push(this._site(a.i + 1, a.x + Math.cos(t) * SP, y, a.z + Math.sin(t) * SP, th, bank, kind));
  }
  _site(i, x, y, z, th, bank, kind) { return { i, x, y, z, th, bank, kind, d: HOLE, dv: 0, yaw: 1, yv: 0, punch: 0, hole: 9, need: false, chime: 0, cv: 0, glow: 0, near: 0, tip: (this._rnd() - 0.5) * 0.2 }; }
  _start(x, y, z, th, i = 0, kind = 0) { this.sites = [this._site(i, x, y, z, th, 0, kind)]; }

  /** A point on the line of the track, its heading and lean. */
  _path(s, out = {}) {
    const S = this.sites, f = clamp(s / SP - S[0].i, 0, S.length - 1.001), i = Math.floor(f), u = f - i, a = S[i], b = S[i + 1], p = S[Math.max(0, i - 1)], q = S[Math.min(S.length - 1, i + 2)];
    const cr = (A, B, C, D) => 0.5 * (2 * B + (C - A) * u + (2 * A - 5 * B + 4 * C - D) * u * u + (3 * B - A - 3 * C + D) * u * u * u);
    out.x = cr(p.x, a.x, b.x, q.x); out.y = cr(p.y, a.y, b.y, q.y); out.z = cr(p.z, a.z, b.z, q.z); out.th = mix(a.th, b.th, u); out.bank = mix(a.bank, b.bank, u); out.d = mix(a.d, b.d, u * u * (3 - 2 * u)); out.a = a; out.b = b; out.u = u; return out;
  }

  _spark(p, v, life, size, c, kind = 0, g = 9) { if (this.parts.length > 200) this.parts.shift(); this.parts.push({ p, v, t: 0, life, size, c, kind, g, k: this._rnd() }); }
  _puff(p, n, sp, c, size, up = 0) { for (let i = 0; i < n; i++) { const a = this._rnd() * TAU, r = sp * (0.5 + this._rnd()); this._spark([p[0] + Math.cos(a) * 0.25, p[1], p[2] + Math.sin(a) * 0.25], [Math.cos(a) * r, up * (0.4 + this._rnd()), Math.sin(a) * r], 0.5 + 0.5 * this._rnd(), size * (0.7 + 0.6 * this._rnd()), c, 1, 0); } }
  _lamp(p, i, c, k) { let b = this.lamps[0]; for (const l of this.lamps) if (l.i < b.i) b = l; b.p = p; b.i = i; b.c = c; b.k = k; }
  _shove(k, a) { this.sv[0] += k * 0.8 * Math.cos(a); this.sv[1] += k * (1.1 + 0.4 * Math.sin(a)); this.sv[2] += k * 0.30 * Math.sin(a * 1.7); this.sv[3] += k * 1.1; }

  /** From the bowl on to the track: thrown over the rim. */
  _leave() {
    const c = this.bowl.c, b = this.ball, p = this.pos, x0 = c[0] - 5.2; this.curve = 0;
    this._start(x0, c[1] - 0.2, c[2] + 0, 0, Math.round(-p[0] / SP)); while (this.sites.length < 30) this._lay();
    this.from = [...p]; b.s = (this.sites[0].i + (p[0] - x0) / SP) * SP; b.y = p[1] - SEAT - (c[1] - 0.2); const T = 0.85, far = c[0] + 7.4 - p[0]; b.v = far / T; b.g = 26; b.vy = (b.g * T * T / 2 - b.y) / T; b.air = true; b.off = p[2] - c[2]; b.land = b.s + far; b.slow = T;
    this.bowlOld = { c, t: 0 }; this.bowlEnd = b.s + (c[0] + 5.6 - p[0]); this.bowl = null; this.camS = b.s; this.shotT = 0; this.camSnap = true;
  }

  _drop() {
    const b = this.ball, p = this._path(b.s), yw = p.y + b.y; this.old = this.sites.filter((q) => Math.abs(q.i * SP - b.s) < 24); for (const q of this.old) { q.fv = 0; q.fy = 0; q.fr = 0; q.fw = (this._rnd() - 0.5) * 5; q.wait = Math.max(0, Math.abs(q.i * SP - b.s) * 0.028); }
    this.oldT = 0; this.jaws = []; const i0 = Math.floor(b.s / SP) - 2, th = clamp(wrap(p.th), -0.3, 0.3), back = b.s - i0 * SP;
    this._start(p.x - Math.cos(th) * back, p.y - FALL, p.z - Math.sin(th) * back, th, i0, 1); this.loop = 0; this.wait = 8; this.loopEnd = 1e9; this.round = 0; this.curve = 0; this.climb = 0; while (this.sites.length < 44) this._lay();
    b.y = yw - (p.y - FALL); b.air = true; b.vy = 3.2; b.g = 17; b.v = 2.4; b.off = 0; b.slow = 0; this.plunge = 0; this.gearT = 0;
    const c = Math.cos(th), s = Math.sin(th); this.gears = [[-3.45, -4.2, 0.1, 1, 0], [3.45, -4.9, 0.1, -1, 0.5], [0.4, -7.2, -2.4, 1, 0], [-3.6, -9.4, 0.1, -1, 0.2], [5.4, -8.6, -2.4, -1, 0], [-7.6, -6.8, -1.6, 1, 0], [8.4, -4.6, -2.2, 1, 0.4], [-0.6, -1.6, -3.0, -1, 0.3]].map(([dx, dy, dz, dir, ph]) => {
      const x = dx + 2.4 * Math.sqrt(2 * Math.max(0, -dy) / 17) + 0.3; return { x: p.x + c * x - s * dz, y: p.y + dy, z: p.z + s * x + c * dz, th, dir, ph, big: true }; });
    this._shove(2.4, 1); this.flash = 0.35; this.shotT = 0;
  }

  _kick(k) {
    const b = this.ball, since = this.time - this.lastKick; this.lastKick = this.time; if (since < 1.3) this.gap = mix(this.gap, since, 0.6); else this.gap = mix(this.gap, 0.5, 0.5);
    this.flyV += 1.2 * k; this._shove(1.15 * (0.6 + 0.4 * k), this.time * 9); this.waves.unshift({ t: 0, s: k, at: b.s }); this.waves.length = Math.min(4, this.waves.length); const P = [...this.pos];
    if (this.plunge < 9 && b.air && b.y > 2.5) {   // on the way down the teeth strike it
      this.gearV += 7 * k; b.vy *= 0.88; this._lamp([P[0], P[1], P[2] + 0.9], 5, [1, 0.72, 0.4], 6); for (let i = 0; i < 26; i++) { const a = this._rnd() * TAU; this._spark([P[0] + Math.cos(a) * 0.6, P[1], P[2] + 0.3], [Math.cos(a) * 8, 3 + 7 * this._rnd(), 2 + 3 * this._rnd()], 0.4 + 0.3 * this._rnd(), 0.018, [6, 3.4, 1.2]); } return;
    }
    const at = this._path(b.s), q = at.u < 0.5 ? at.a : at.b, T = clamp(this.gap * 0.80, 0.17, 0.52), H = (0.50 + 2.5 * T) * (0.72 + 0.28 * k);
    b.g = 8 * H / (T * T); b.vy = Math.sqrt(2 * b.g * Math.max(H - b.y, 0.4 * H * clamp(1.5 - b.y / H, 0.1, 1))); b.air = true; b.off = b.off || 0; b.slow = 0; b.v = 7.9 * mix(1, 0.85, sstep(0.3, 0.18, T)); const T2 = b.vy / b.g + Math.sqrt(2 * (b.y + b.vy * b.vy / (2 * b.g)) / b.g); b.land = b.s + b.v * T2;
    q.punch = 0.13; q.top = clamp(b.y + 0.95, 0.95, 1.9); q.need = true; q.hole = 9;
    for (const o of this.sites) { const ds = o.i * SP; if (o !== q && ds > b.s && ds < b.land - SP * 0.72) { o.hole = 0; o.need = false; } else if (o !== q && ds > b.s) o.hole = 9; }
    const f = q; this._lamp([P[0], f.y - 1.0, P[2] + 1.1], 3.6 * k, [1, 0.62, 0.3], 9); this._puff([f.x, f.y - 1.55, f.z], 9, 3.4, [0.15, 0.125, 0.095], 0.42, 0.7);
    for (let i = 0; i < 8; i++) this._spark([P[0], P[1] - 0.5, P[2] + 0.3], [(this._rnd() - 0.7) * 6, 2 + 5 * this._rnd(), 4 * (this._rnd() - 0.2)], 0.25 + 0.2 * this._rnd(), 0.012, [4, 2.2, 0.8]);
  }

  step(audio, dt) {
    const h = audio.hear, on = audio.musicActive ? 1 : 0, b = this.ball; dt = clamp(dt || 0.016, 0.001, 0.1); this.time += dt; this.shotT += dt; this.plunge += dt; this.gearT += dt; this.oldT += dt;
    this.quiet = on ? 0 : this.quiet + dt; const kick = h.kick || (h.drop ? 1 : 0), any = kick || h.snare || h.hat || h.note || (on && h.bass > 0.3);
    if (this.bowl && on && any && this.bowl.t > 0.25) { this._leave(); this._shove(1.2 * kick, 1); } else if (!this.bowl && this.quiet > 2.5) { const p = this.pos; this._toBowl([p[0] + 20, p[1], 0]); }
    const held = on * h.bass; this.bass += (held - this.bass) * (1 - Math.exp(-dt * 10)); this.low += ((h.low ?? 1) * on - this.low) * (1 - Math.exp(-dt * 1.5)); this.climb = on ? sstep(0.45, 0.2, this.low) : 0;
    const fresh = on && h.bass > 0.25 && (Math.abs(h.bassPitch - this.bp) > 0.07 || h.bass - this.bavg > 0.10); this.bavg += (h.bass - this.bavg) * (1 - Math.exp(-dt * 7)); this.bp += (h.bassPitch - this.bp) * (1 - Math.exp(-dt * 12));
    if (fresh && this.time - this.noteT > 0.17) { this.noteT = this.time; const k = Math.min(1, 0.35 + held); this.phGoal += 2.5; this.Bv += 9 * k; this.flyV += 4.2 * k; this.gearV += 1.6 * k; this._shove(0.85 * k, this.time * 5); }
    this.wl += (mix(9.5, 5.5, h.bassPitch * on) - this.wl) * (1 - Math.exp(-dt * 3));
    this.flash *= Math.exp(-dt * 5); this.hat = Math.max(on * h.hat, this.hat * Math.exp(-dt * 13)); this.pawl += dt;
    if (on && h.hat) { this.tickGoal += TAU / 14; this.pawl = 0; }
    if (!this.bowl) {
      if (h.drop) this._drop(); else if (kick) this._kick(kick);
      if (h.snare) this._snap(h.snare); if (h.note) this._note(h.note, h.pitch); if (h.hat) this._hatGlint(h.hat);
    }
    const n = Math.ceil(dt / 0.006), e = dt / n; for (let i = 0; i < n; i++) this._sub(e, on);
    for (const p of this.parts) { p.t += dt; p.v[1] -= p.g * dt; const q = Math.exp(-dt * (p.kind ? 3.4 : 1.2)); for (let i = 0; i < 3; i++) { p.v[i] *= q; p.p[i] += p.v[i] * dt; } } this.parts = this.parts.filter((p) => p.t < p.life);
    for (const l of this.lamps) l.i *= Math.exp(-dt * l.k); for (const j of this.jaws) j.t += dt; this.jaws = this.jaws.filter((j) => j.t < 0.75);
    // the camera's own pace
    if (!this.bowl) {
      const S = this.sites, want = b.s + 0.25; this.camS = this.camSnap ? want : this.camS + (want - this.camS) * (1 - Math.exp(-dt * 4.5)); this.camS = clamp(this.camS, b.s - 2.2, b.s + 1.5); const c = this._path(this.camS); c.th = wrap(c.th);
      const p = this.cam, k = this.camSnap ? 1 : 1 - Math.exp(-dt * 9), falling = b.y > 3 || this.plunge < 1.6, y = c.y + (falling ? b.y : 0.40 * clamp(b.y, -1, 3)); p.p = [c.x, this.camSnap ? y : p.p[1] + (y - p.p[1]) * (1 - Math.exp(-dt * (falling ? 9 : 4))), mix(c.z, this.pos[2], 0.5)]; if (falling) p.p[1] = clamp(p.p[1], this.pos[1] - 1.6, this.pos[1] + 1.6);
      p.th += (clamp(c.th, -0.5, 0.5) - p.th) * k * 0.4; this.camSnap = false;
      while (S[S.length - 1].i * SP < b.s + AHEAD + 8) this._lay(); while (S.length > 4 && S[0].i * SP < b.s - BACK - 6) S.shift();
    } else { this.cam.p = [...this.bowl.c]; this.cam.th = 0; }
    const sp = !this.bowl && b.s < this.loopEnd && this.loopEnd !== -1e9; if (this.spiral && !sp) { this.camSnap = true; this.shotT = 0; this.shot++; } this.spiral = sp;
    if (!sp && this.shotT > (this.bowl ? 12 : 9) && !this.held) { this.shotT = 0; this.shot++; }
  }

  _snap(k) {
    const s = this.ball.s - 1.0, p = this._path(s); if (!this.ball.slow) this.jaws.push({ t: 0, s, k, x: p.x, y: p.y + Math.min(0, p.d) * 0.6, z: p.z, th: p.th }); if (this.jaws.length > 3) this.jaws.shift();
    const q = [p.x, p.y + 1.55, p.z]; this._lamp([q[0], q[1] + 0.3, q[2] + 0.7], 5.5 * k, [0.85, 0.92, 1.0], 10); this._shove(0.25, this.time * 7);
    for (let i = 0; i < 38; i++) { const a = this._rnd() * TAU, u = this._rnd(), v = 3.5 + 8 * this._rnd(); this._spark([q[0], q[1], q[2] + (this._rnd() - 0.5) * 1.2], [Math.cos(a) * v, 1 + 5.5 * u, Math.sin(a) * v * 0.8], 0.28 + 0.45 * this._rnd(), 0.016 + 0.012 * this._rnd(), [7, 4.6, 2.2], 0, 17); }
  }
  _note(k, pitch) {
    const c = 5 - Math.min(5, Math.floor(clamp(pitch) * 6)), i0 = Math.round(this.ball.s / SP) - 1, S = this.sites, i = i0 + mod(c - i0, 6), q = S[i - S[0].i]; if (!q || q.noBar) return;
    q.cOn = 0.55; q.glow = 0.75 + 0.5 * k; q.cv += 5; const z = -1.75; this._lamp([q.x - Math.sin(q.th) * z, q.y + 1.9, q.z + Math.cos(q.th) * z + 0.55], 3.4 + 2 * k, [1, 0.42, 0.12], 2.6);
  }
  _hatGlint(k) { const S = this.sites, i = Math.round(this.ball.s / SP) - S[0].i; for (let j = -2; j <= 4; j++) { const q = S[i + j]; if (q) this._spark([q.x + Math.cos(q.th) * 0.65 - Math.sin(q.th) * 0.95, q.y - 1.28, q.z + Math.cos(q.th) * 0.95 + Math.sin(q.th) * 0.65], [0, 0, 0], 0.09, 0.05 + 0.10 * k, [2.2, 2.3, 2.5], 0, 0); } }

  /** The line the track should lie on: waves that the bass drives through it. */
  _wave(s) { const u = (s - this.ball.s) / this.wl; return this.B * (Math.cos(this.ph + u * TAU) - 0.35) * Math.exp(-u * u * 0.22); }

  _sub(e, on) {
    const b = this.ball;
    this.flyV += (0.35 + 0.9 * this.bass - this.flyV) * (1 - Math.exp(-e * 3.2)); this.flyA += this.flyV * e; this.gearV += (0.5 + 0.4 * this.bass - this.gearV) * (1 - Math.exp(-e * 4)); this.gearA += this.gearV * e;
    this.tick += (this.tickGoal - this.tick) * (1 - Math.exp(-e * 45)); this.Bv += ((0.34 * this.bass + 0.05 - this.B) * 130 - this.Bv * 9) * e; this.B = clamp(this.B + this.Bv * e, -0.2, 0.78); this.ph += (this.phGoal + 0.35 * this.time - this.ph) * (1 - Math.exp(-e * 11));
    for (let j = 0; j < 4; j++) { this.sv[j] += (-this.sh[j] * 1500 - this.sv[j] * 17) * e; this.sh[j] += this.sv[j] * e; }
    if (this.bowl) {
      const q = this.bowl, c = q.c; q.t += e; const r = 3.0 + 0.55 * Math.sin(q.t * 0.47), w = 3.9 / r; q.a += w * e; q.r = r; const sl = Math.atan(2 * 2.5 * r / 21.2), y = 2.5 * r * r / 21.2 - 2.5; const ca = Math.cos(q.a), sa = Math.sin(q.a), p = [c[0] + ca * (r - R * Math.sin(sl)), c[1] + y + R * Math.cos(sl), c[2] + sa * (r - R * Math.sin(sl))];
      this._roll([-ca * Math.cos(sl), -Math.sin(sl), -sa * Math.cos(sl)], 3.9 * e / R); this.pos = p; b.v = 4; return;
    }
    for (const w of this.waves) w.t += e;
    // the ball
    b.s += b.v * e; if (b.off) b.off *= Math.exp(-e * 5); const p = this._path(b.s, this._p ||= {}); const near = p.u < 0.5 ? p.a : p.b, other = near === p.a ? p.b : p.a; let floor = other.yaw < 0.4 && other.punch <= 0 && near.punch <= 0 ? mix(p.a.d, p.b.d, p.u) : near.d;
    if (b.air) {
      b.vy -= b.g * e; b.y += b.vy * e;
      if (b.y <= floor) { const v = b.vy; b.y = floor; if (v < 0) { b.air = false; b.vy = 0; b.slow = 0; near.dv += clamp(v * 0.30, -7, 0); if (this.plunge < 3 && v < -12) { this._shove(1.8, 2); this._puff([p.x, p.y + floor, p.z], 16, 6, [0.20, 0.16, 0.11], 0.7, 1.2); } else if (v < -4) this._puff([p.x, p.y + floor - 0.15, p.z], 4, 2.2, [0.07, 0.06, 0.045], 0.28, 0.4); } }
    } else { b.y = Math.max(floor, b.y - 7 * e); b.v += (mix(3.6, 5.4, on) - b.v) * (1 - Math.exp(-e * 7)); }
    const px = this.pos, up = b.y + SEAT, nx = Math.sin(p.th) * Math.sin(p.bank), nz = -Math.cos(p.th) * Math.sin(p.bank); const P = [p.x + nx * SEAT - Math.sin(p.th) * (b.off || 0), p.y + b.y + SEAT * Math.cos(p.bank), p.z + nz * SEAT + Math.cos(p.th) * (b.off || 0)];
    this.vel = [(P[0] - px[0]) / e, (P[1] - px[1]) / e, (P[2] - px[2]) / e]; this.pos = P; this._roll([-Math.sin(p.th), 0, Math.cos(p.th)], -b.v * e / R);
    // the time left in the air decides when the catch is thrown in
    const left = b.air ? (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * b.g * Math.max(0, b.y)))) / b.g : 0; this.left = left;
    for (const q of this.sites) {
      const s = q.i * SP, ahead = s - b.s; q.hole += e;
      const lands = b.s + b.v * left; let need = ahead < 5.0; if (b.air) { if (this.plunge < 9 && b.y > 2.5 && left > 0.34) need = false; else if (b.slow) need = s > this.bowlEnd && ahead < 9.5; else if (ahead > 0) need = Math.abs(s - lands) < SP * 1.35 || s > lands ? s < lands + 2.6 : q.hole > 0.6; }
      if (this.bowlEnd && s < this.bowlEnd) { need = false; q.skip = true; }
      const swell = this._wave(s); let goal = need ? swell : HOLE, k = 700, c = 32;
      if (q.punch > 0) { q.punch -= e; goal = q.top; k = 9000; c = 130; }
      for (const w of this.waves) { const t = Math.abs(s - w.at) / 34; if (w.t >= t && w.t - e < t && need && Math.abs(s - b.s) > 0.9) q.dv += w.s * 5.5 * Math.exp(-t * 4); }
      q.dv += ((goal - q.d) * k - q.dv * c) * e; q.d = clamp(q.d + q.dv * e, HOLE - 0.1, 2); const yw = need || q.punch > 0 ? 0 : 1; q.yv += ((yw - q.yaw) * 420 - q.yv * 30) * e; q.yaw += q.yv * e;
      if (q.cOn > 0) q.cOn -= e; const down = q.cOn > 0 ? 1 : 0; q.cv += ((down - q.chime) * (down ? 620 : 60) - q.cv * (down ? 24 : 13)) * e; q.chime = clamp(q.chime + q.cv * e, -0.05, 1.16); q.glow *= Math.exp(-e * 2.3);
    }
    { const q = near; if (!q.skip && Math.abs(q.i * SP - b.s) < 0.66 && q.d > b.y && (q.punch > 0 || other.yaw > 0.4)) { P[1] += q.d - b.y; b.y = q.d; } }
    for (const q of this.sites) if (q.kind && q.i * SP < b.s - 5.5) { q.gone = true; q.fw ??= (this._rnd() - 0.5) * 3; q.fv = (q.fv || 0) - 20 * e; q.fy = (q.fy || 0) + q.fv * e; q.fr = (q.fr || 0) + q.fw * e; }
    for (const q of this.old) if (this.oldT > q.wait) { q.fv -= 26 * e; q.fy += q.fv * e; q.fr += q.fw * e; }
  }
  _roll(ax, a) {
    const m = this.spin, c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = ax, r = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c], o = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) o.push(r[i] * m[j * 3] + r[3 + i] * m[j * 3 + 1] + r[6 + i] * m[j * 3 + 2]);
    const X = nrm(o.slice(0, 3)), Z = nrm(cross(X, o.slice(3, 6))), Y = cross(Z, X); this.spin = [...X, ...Y, ...Z];
  }
  cut(i) { this.shot = i; this.shotT = 3; this.held = true; }

  // ---------------------------------------------------------------- meshes
  _geometry() {
    const S = new Solid(), I = [1, 0, 0], J = [0, 1, 0], K = [0, 0, 1], lite = PHONE ? 0.5 : 1;
    const axX = (o) => S.at(o, J, I, [0, 0, -1]), axZ = (o) => S.at(o, I, K, [0, -1, 0]);   // lathes laid along x, or facing the viewer
    const bolt = (o, r, ax = 'y', mat = 9) => { if (S.lo) return; ax === 'z' ? axZ(o) : S.at(o); S.lathe([[0, r * 0.75], [r * 0.8, r * 0.75], [r, r * 0.5], [r, 0]], { seg: 6, mat }); if (r > 0.04) S.lathe([[r * 1.0, 0.012], [r * 1.45, 0.012], [r * 1.5, 0]], { seg: 12, mat: 1 }); S.at(); };
    const screw = (o, r) => { if (S.lo) return; axZ(o); S.lathe([[0, 0.02], [r * 0.14, 0.02]], { seg: 6, mat: 4 }); S.lathe([[r * 0.14, 0.03], [r * 0.85, 0.03], [r, 0]], { seg: 14, mat: 7 }); S.at(); };
    for (const nm of ['deck', 'deckL']) S.mesh(nm, () => {
      for (const z of [-0.36, 0.36]) {
        axX([0, -0.075, z]); S.lathe([[0, 0.635], [0.05, 0.635], [0.075, 0.61], [0.075, -0.61], [0.05, -0.635], [0, -0.635]], { seg: S.lo ? 11 : 16, mat: 1 }); S.at();
        for (const x of [-0.42, 0.42]) { S.box([x, -0.155, z], [0.085, 0.075, 0.075], 0.018, 6); }
      }
      S.box([0, -0.345, 0], [0.625, 0.125, 0.53], 0.035, 2);
      S.box([0, -0.222, 0], [0.50, 0.018, 0.20], 0.012, 3); for (const z of [-0.215, 0.215]) S.box([0, -0.218, z], [0.515, 0.016, 0.013], 0.004, 6);
      for (const s of [-1, 1]) { S.box([0, -0.345, s * 0.548], [0.60, 0.075, 0.020], 0.012, 0, 6); for (const x of [-0.48, 0, 0.48]) { if (s > 0) screw([x, -0.345, 0.568], 0.036); } S.box([s * 0.63, -0.345, 0], [0.014, 0.10, 0.44], 0.006, 0, 6); }
      S.lathe([[0.40, -0.47], [0.42, -0.49], [0.42, -0.55], [0.38, -0.58], [0.25, -0.62], [0.25, -0.72], [0.0, -0.74]], { seg: 28, mat: [6, 0, 6, 0, 6, 6] });
      if (!S.lo) for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; S.at([0.34 * Math.cos(a), -0.58, 0.34 * Math.sin(a)], I, [0, -1, 0], [0, 0, -1]); S.lathe([[0, 0.05], [0.04, 0.05], [0.045, 0]], { seg: 6, mat: 9 }); S.at(); }
    });
    S.mesh('rod', () => { S.lathe([[0, 0.20], [0.10, 0.17], [0.185, 0.07], [0.20, 0], [0.185, -0.07], [0.165, -0.10], [0.165, -4.2]], { seg: 16, mat: 1 }); });
    const barrel = (deep) => {
      S.lathe([[0.17, -1.80], [0.24, -1.80], [0.27, -1.83], [0.27, -1.94]], { seg: 6, mat: 6 }); S.lathe([[0.20, -1.93], [0.47, -1.93], [0.50, -1.96], [0.50, -2.06], [0.47, -2.09], [0.40, -2.09]], { seg: 34, mat: [0, 6, 9, 6, 9] });
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; bolt([0.39 * Math.cos(a), -1.93, 0.39 * Math.sin(a)], 0.042); }
      const P = [[0.38, -2.09]], M = []; let y = -2.16; for (let i = 0; i < (S.lo ? 3 : deep ? 8 : 4); i++) { P.push([0.38, y], [0.465, y - 0.03], [0.465, y - 0.08], [0.38, y - 0.11]); M.push(0, 6, 6, 6); y -= deep && S.lo ? 0.53 : 0.20; } P.push([0.38, y - 0.1]); M.push(0); S.lathe(P, { seg: 24, mat: M });
      S.lathe([[0.38, y - 0.08], [0.54, y - 0.1], [0.56, y - 0.13], [0.56, y - 0.28], [0.5, y - 0.34], [0, y - 0.36]], { seg: 30, mat: [6, 6, 0, 6, 6] }); return y;
    };
    const rail = (y) => { for (const z of [-0.66, 0.66]) { S.box([0, y, z], [SP / 2 + 0.01, 0.15, 0.035], 0.012, 5, 5); for (const q of [-1, 1]) S.box([0, y + q * 0.15, z], [SP / 2 + 0.01, 0.024, 0.085], 0.01, 5, 6); if (z > 0 && !S.lo) for (const x of [-0.5, -0.17, 0.17, 0.5]) { axZ([x, y, z + 0.035]); S.lathe([[0, 0.03], [0.025, 0.025], [0.036, 0]], { seg: 7, mat: 6 }); S.at(); } } };
    for (const nm of ['base', 'baseL']) S.mesh(nm, () => { const y = barrel(true); rail(-2.34); S.box([0, y - 0.95, 0], [0.56, 0.60, 0.74], 0.05, 3); S.box([0, y - 1.75, 0], [0.66, 0.22, 0.9], 0.04, 4); S.box([SP / 2, -2.34, 0], [0.05, 0.08, 0.64], 0.02, 4); });
    for (const nm of ['stub', 'stubL']) S.mesh(nm, () => { barrel(false); rail(-2.34); S.box([SP / 2, -2.34, 0], [0.05, 0.08, 0.64], 0.02, 4); S.box([0, -2.5, -1.3], [0.10, 0.16, 0.75], 0.03, 5, 6); });
    for (const nm of ['ratchet', 'ratchetL']) S.mesh(nm, () => {
      const n = 14, T = [], A = []; for (let j = 0; j < n; j++) for (const [q, r] of S.lo ? [[0, 0.30], [0.2, 0.385]] : [[0, 0.30], [0.16, 0.385], [0.24, 0.385], [0.98, 0.30]]) { const a = -((j + q) / n) * TAU; T.push([r * Math.cos(a), r * Math.sin(a)]); A.push([0.2 * Math.cos(a), 0.2 * Math.sin(a)]); }
      S.band(A.reverse(), T.reverse(), { z0: -0.045, z1: 0.045, bev: 0.016, mat: 9, edge: 1, sharp: true, a: false }); S.band(ring(0.05, 20), ring(0.2, 20), { z0: -0.02, z1: 0.02, mat: 0, edge: 6, bev: 0.008, two: false, a: false, b: false }); axZ([0, 0, 0]); S.lathe([[0, 0.14], [0.05, 0.13], [0.065, 0.11], [0.065, 0.06], [0.11, 0.05], [0.12, 0.02]], { seg: 18, mat: 6 }); S.at(); axZ([0, 0, -0.34]); S.lathe([[0.04, 0.32], [0.04, 0]], { seg: 10, mat: 9 }); S.at();
    });
    S.mesh('pawl', () => { S.band([[-0.08, -0.05], [0.10, -0.045], [0.30, -0.03], [0.40, -0.07]], [[-0.08, 0.05], [0.10, 0.05], [0.28, 0.03], [0.40, -0.05]], { closed: false, z0: -0.035, z1: 0.035, bev: 0.012, mat: 6 }); axZ([0, 0, 0]); S.lathe([[0, 0.08], [0.05, 0.07], [0.06, 0.03]], { seg: 14, mat: 7 }); S.at(); });
    for (const nm of ['bar', 'barL']) S.mesh(nm, () => {   // y runs from the hinge (0) down to -1; scaled to the note
      const A = [], B = [], n = PHONE || S.lo ? 4 : 8, pt = (y, e) => { A.push([-e, y]); B.push([e, y]); }; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; pt(-0.02 - 0.075 * (1 - Math.cos(a)), 0.02 + 0.28 * Math.sin(a)); } for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; pt(-0.905 - 0.075 * Math.sin(a), 0.02 + 0.28 * Math.cos(a)); }
      S.band(A, B, { closed: false, z0: -0.05, z1: 0.05, bev: 0.02, mat: 8, edge: 8, side: 8 });
      for (const y of S.lo ? [] : [-0.16, -0.84]) { axZ([0, y, 0.05]); S.lathe([[0, 0.03], [0.03, 0.035], [0.045, 0.02], [0.075, 0.015], [0.08, 0]], { seg: 16, mat: 1 }); S.at(); }
    });
    const wheel = (r, n, w, mat, spokes) => {
      const T = [], A = [], tip = r + 0.13, root = r - 0.17, st = TAU / n; for (let i = 0; i < n; i++) for (const [q, v] of S.lo ? [[-0.27, root], [-0.11, tip], [0.11, tip], [0.27, root]] : [[-0.29, root], [-0.19, r], [-0.09, tip], [0.09, tip], [0.19, r], [0.29, root]]) { const a = (i + q) * st; T.push([v * Math.cos(a), v * Math.sin(a)]); A.push([(root - 0.08) * Math.cos(a), (root - 0.08) * Math.sin(a)]); }
      S.band(A, T, { z0: -w, z1: w, bev: 0.035, mat, edge: 6, sharp: true, a: false }); const g = Math.round((S.lo ? 36 : 64) * lite), rim = r - 0.17 - r * 0.13; S.band(ring(rim, g), ring(root - 0.07, g), { z0: -w, z1: w, bev: 0.05, mat, edge: 6, b: false });
      const hub = r * 0.22; S.band(ring(0.12, 30), ring(hub, 30), { z0: -w * 1.5, z1: w * 1.5, bev: 0.04, mat, edge: 6, a: false }); arms(spokes, hub, rim, r * 0.085, w * 0.75, mat, 0.35); axZ([0, 0, 0]); S.lathe([[0, w * 2.6], [0.12, w * 2.5], [0.16, w * 2.2], [0.16, w * 1.4]], { seg: 20, mat: 1 }); S.at(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; bolt([hub * 0.72 * Math.cos(a), hub * 0.72 * Math.sin(a), w * 1.5], 0.045, 'z'); }
    };
    const arms = (k, r0, r1, w, d, mat, bend) => { for (let j = 0; j < k; j++) { const A = [], B = [], k6 = S.lo || PHONE ? 6 : 10; for (let i = 0; i <= k6; i++) { const u = i / k6, q = mix(r0 - 0.06, r1 + 0.06, u), a = j / k * TAU + bend * u * (1 - u) * 1.5, f = w * (0.8 + 0.5 * (1 - u) + 1.1 * Math.pow(Math.abs(2 * u - 1), 6)), x = Math.cos(a), y = Math.sin(a); A.push([q * x + f * y, q * y - f * x]); B.push([q * x - f * y, q * y + f * x]); } S.band(B, A, { closed: false, z0: -d, z1: d, bev: 0.05, mat, edge: mat === 5 ? 5 : 6 }); } };
    for (const nm of ['fly', 'flyL']) S.mesh(nm, () => {
      const g = Math.round((S.lo ? 48 : 80) * lite); S.band(ring(2.72, g), ring(3.3, g), { z0: -0.30, z1: 0.30, bev: 0.07, mat: 5, edge: 5, side: 9 }); for (const z of [0.3, -0.3]) S.band(ring(2.86, g), ring(2.94, g), { z0: z - 0.03, z1: z + 0.03, bev: 0.015, mat: 6, two: false });
      S.band(ring(3.08, g), ring(3.13, g), { z0: 0.28, z1: 0.325, bev: 0.012, mat: 6, two: false }); S.band(ring(0.2, 40), ring(0.72, 40), { z0: -0.42, z1: 0.42, bev: 0.08, mat: 5, edge: 6, a: false }); arms(6, 0.72, 2.72, 0.19, 0.17, 5, 0.5);
      axZ([0, 0, 0]); S.lathe([[0, 0.85], [0.16, 0.83], [0.24, 0.75], [0.24, 0.55], [0.44, 0.52], [0.47, 0.42]], { seg: 30, mat: [1, 1, 1, 6, 6] }); S.at(); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; bolt([0.6 * Math.cos(a), 0.6 * Math.sin(a), 0.42], 0.055, 'z'); } for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; bolt([3.01 * Math.cos(a), 3.01 * Math.sin(a), 0.3], 0.035, 'z', 6); }
      axZ([1.45, 0.0, 0.1]); S.lathe([[0, 0.72], [0.14, 0.70], [0.17, 0.66], [0.17, 0.3], [0.30, 0.28], [0.32, 0]], { seg: 22, mat: [1, 1, 1, 6, 0] }); S.at();
      axZ([0, 0, -0.4]); S.lathe([[0.2, 0], [0.2, -3]], { seg: 16, mat: 9 }); S.at();
    });
    S.mesh('conrod', () => { for (const x of [0, 1]) { S.at([x * 4.6, 0, 0]); S.band(ring(0.17, 26), ring(0.36 - 0.06 * x, 26), { z0: -0.09, z1: 0.09, bev: 0.025, mat: 9, edge: 1, a: false }); S.band(ring(0.155, 24), ring(0.215, 24), { z0: -0.11, z1: 0.11, bev: 0.015, mat: 6, a: false }); S.at(); } S.box([2.3, 0, 0], [2.02, 0.13, 0.055], 0.03, 9, 1); S.box([2.3, 0, 0.062], [1.8, 0.06, 0.02], 0.01, 0, 6); });
    for (const q of ['', 'L']) { S.mesh('gear' + q, () => wheel(2.5, 40, 0.19, 0, 6)); S.mesh('pinion' + q, () => wheel(1.25, 20, 0.16, 9, 5)); }
    S.mesh('jaw', () => {   // half a trap: a toothed hoop standing on the x = 0 plane, hinged at the foot
      const n = 22, A = [], B = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, t = i % 2 ? 0.10 : 0, c = Math.cos(a), s = Math.sin(a), q = Math.pow(s, 0.6); A.push([c * (0.86 - t * 0.6), q * (1.55 - t)]); B.push([c * 1.06, q * 1.82 - 0.02]); }
      S.at([0, 0, 0], [0, 0, 1], J, I); S.band(B, A, { closed: false, z0: 0.0, z1: 0.17, bev: 0.03, mat: 6, edge: 6, side: 6, sharp: true }); S.at(); for (const s of [-1, 1]) { S.box([0.09, 0.05, s * 0.97], [0.14, 0.17, 0.13], 0.03, 0, 6); axZ([0, 0, s * 0.97]); S.lathe([[0, 0.24], [0.08, 0.23], [0.1, 0.2], [0.1, -0.2], [0, -0.22]], { seg: 14, mat: 1 }); S.at(); }
    });
    for (const nm of ['column', 'columnL']) S.mesh(nm, () => {
      const n = PHONE || S.lo ? 40 : 80, P = ring(0, n, (a) => 0.95 - 0.085 * Math.pow(Math.abs(Math.sin(a * 10)), 0.7)); for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), m = [dy / l, 0, -dx / l]; S.quad([[p[0], 0, p[1]], [p[0], 13, p[1]], [q[0], 13, q[1]], [q[0], 0, q[1]]], [m, m, m, m], [[i * 0.05, 0], [i * 0.05, 13], [i * 0.05 + 0.05, 13], [i * 0.05 + 0.05, 0]], 3); }
      S.lathe([[0.92, 0.95], [1.08, 0.9], [1.14, 0.78], [1.08, 0.66], [1.08, 0.42], [1.2, 0.34], [1.34, 0.18], [1.34, -0.18], [1.2, -0.34], [1.08, -0.42], [1.08, -0.66], [1.14, -0.78], [1.08, -0.9], [0.92, -0.95]], { seg: S.lo ? 32 : 40, mat: [6, 6, 6, 0, 6, 6, 0, 6, 6, 0, 6, 6, 6] });
    });
    S.mesh('girder', () => { for (const y of [-0.62, 0.62]) S.box([4.5, y, 0], [4.5, 0.10, 0.24], 0.03, 5, 5); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const d = nrm([1, s * 1.14, 0]); S.at([i + 0.5, 0, s * 0.06], d, [-d[1], d[0], 0], K); S.box([0, 0, 0], [0.74, 0.065, 0.04], 0.015, 5, 5); } S.at(); for (let i = 0; i < 10; i++) for (const y of [-0.62, 0.62]) { axZ([i, y, 0.24]); S.lathe([[0, 0.05], [0.07, 0]], { seg: 8, mat: 6 }); S.at(); } });
    S.mesh('bowl', () => {
      const P = [], m = PHONE ? 16 : 24, prof = (r) => 2.5 * r * r / 21.2 - 2.5; for (let i = 0; i <= m; i++) { const r = 4.6 * i / m; P.push([r, prof(r)]); } const sg = Math.round(96 * lite);
      for (let j = 0; j < m; j++) for (let i = 0; i < sg; i++) { const c = [[P[j], i], [P[j + 1], i], [P[j + 1], i + 1], [P[j], i + 1]].map(([p, q]) => { const a = q / sg * TAU, sl = 2 * 2.5 * p[0] / 21.2, l = Math.hypot(1, sl); return { p: [p[0] * Math.cos(a), p[1], p[0] * Math.sin(a)], n: [-Math.cos(a) * sl / l, 1 / l, -Math.sin(a) * sl / l] }; }); S.quad(c.map((x) => x.p), c.map((x) => x.n), c.map((x) => [x.p[0], x.p[2]]), 3); }
      S.lathe([[4.56, prof(4.56)], [4.60, 0.07], [4.68, 0.11], [4.84, 0.11], [4.92, 0.05], [4.92, -0.07], [4.84, -0.12]], { seg: sg, mat: 6 }); S.lathe([[4.84, -0.12], [4.7, -0.5], [4.2, -1.2], [3.2, -2.1], [2.0, -2.7], [1.2, -2.95]], { seg: sg, mat: 3 }); S.lathe([[1.2, -2.9], [1.5, -3.0], [1.5, -3.2], [1.0, -3.35], [0.9, -3.6], [0.9, -8]], { seg: 40, mat: [6, 6, 6, 6, 3] });
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, c = Math.cos(a), s = Math.sin(a), y = nrm([-c * 0.9, -1, -s * 0.9]), z = [-s, 0, c], x = cross(y, z); S.at([c * 4.55, -0.35, s * 4.55], x, y, z); S.box([-0.06, 1.55, 0], [0.09, 1.55, 0.10], 0.03, 0, 6); S.at(); }
    });
    S.mesh('ball', () => S.ball(R, PHONE ? 26 : 38, 10));

    const gl = this.k.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), inst = gl.createBuffer(), sv = gl.createVertexArray(), sb = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(S.i), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24], [1, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); });
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, CAP * 64 * 4, gl.DYNAMIC_DRAW); for (let i = 4; i < 8; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, (i - 4) * 16); }
    gl.bindVertexArray(sv); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, SPRITES * 48, gl.DYNAMIC_DRAW); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); }
    gl.bindVertexArray(this.k.h.vao); this.geo = { vao, inst, sv, sb, bufs: [vb, ib, inst, sb], r: S.r }; this.data = new Float32Array(CAP * 16 * 4); this.sdata = new Float32Array(SPRITES * 12);
  }

  // ---------------------------------------------------------------- the picture
  /** Everything that stands in the world just now: mesh -> list of 16 numbers. */
  _stage() {
    const org = this.org = [...this.pos], L = this.list ||= Object.fromEntries(MESH.map((m) => [m, []])); for (const m of MESH) L[m].length = 0;
    const put = (m, X, Y, Z, x, y, z, glow = 0, seed = 0, tag = 0) => L[m].push([X[0], X[1], X[2], x - org[0], Y[0], Y[1], Y[2], y - org[1], Z[0], Z[1], Z[2], z - org[2], glow, seed, tag, 0]);
    const turn = (A, B, a) => { const c = Math.cos(a), s = Math.sin(a); return [[A[0] * c + B[0] * s, A[1] * c + B[1] * s, A[2] * c + B[2] * s], [B[0] * c - A[0] * s, B[1] * c - A[1] * s, B[2] * c - A[2] * s]]; };
    const UP = [0, 1, 0], sites = this.sites, all = this.old.length && this.oldT < 3 ? [...sites, ...this.old] : sites, kickA = this.pawl < 0.12 ? 0.5 * Math.sin(Math.min(1, this.pawl / 0.10) * Math.PI) : 0;
    for (const q of all) {
      const old = q.fv !== undefined && (q.gone || this.old.includes(q)), i = q.i - sites[0].i, F = [Math.cos(q.th), 0, Math.sin(q.th)], S = [-F[2], 0, F[0]], seed = mod(q.i * 0.377, 1) * 9, at = (f, u, s) => [q.x + F[0] * f + S[0] * s, q.y + u, q.z + F[2] * f + S[2] * s]; if (q.skip && !old) continue;
      if (Math.hypot(q.x - org[0], (q.y + (q.fy || 0) - org[1]) * 0.6, q.z - org[2]) > 29) continue;
      const nb = (k) => { const o = old ? null : sites[i + k]; return o && o.yaw < 0.4 && o.punch <= 0 ? o : q; }, a = nb(-1), c = nb(1), base = ((old ? 0 : (sites[i + 1] || q).y - (sites[i - 1] || q).y)) / (2 * SP);
      const sl = q.punch > 0 || q.yaw > 0.4 ? base : base + clamp(((c.d - a.d) / ((c === q ? 0 : 1) + (a === q ? 0 : 1) || 1)) / SP, -0.55, 0.55), roll = q.yaw * 0.5 * (q.i % 2 ? 1 : -1) * 0.25;
      let X = nrm([F[0], sl, F[2]]), Z = S, Y = cross(Z, X); [Y, Z] = turn(Y, Z, q.bank + roll + (old ? q.fr : 0)); if (Math.abs(q.yaw) > 0.002) [X, Z] = turn(X, Z, q.yaw * Math.PI / 2 * (q.i % 2 ? 1 : -1)); const fy = old ? q.fy : 0;
      put('deck', X, Y, Z, q.x, q.y + q.d + fy, q.z, 0, seed); const lean = [0, 1, 0]; put('rod', F, lean, S, q.x, q.y + q.d - 0.74 + fy, q.z, 0, seed);
      if (old) { const [x, y] = turn(F, UP, q.fr * 0.35); put('base', x, y, S, q.x, q.y + fy * 0.9, q.z, 0, seed); continue; } put(q.kind ? 'stub' : 'base', F, UP, S, q.x, q.y, q.z, 0, seed);
      const rt = at(SP / 2, -1.5, 0.92), [rx, ry] = turn(F, UP, -this.tick * 1); put('ratchet', rx, ry, S, ...rt, 0, seed, 1); const pp = at(SP / 2 - 0.47, -1.17, 0.92), [qx, qy] = turn(F, UP, -0.12 + kickA); put('pawl', qx, qy, S, ...pp, 0, seed, 1);
      const cl = mod(q.i, 6), len = mix(2.65, 1.25, (5 - cl) / 5) * (q.kind ? 0.62 : 1); q.noBar = old || (q.kind && (this.loopC && q.i * SP < 0)); if (!old) {
        const hinge = at(0, 3.55, -1.85), ang = (1 - q.chime) * Math.PI * 0.5, Yb = [-S[0] * -Math.sin(ang), Math.cos(ang), -S[2] * -Math.sin(ang)].map((v) => v), Zb = cross(F, Yb); put('bar', F, Yb.map((v) => v * len), Zb, ...hinge, q.glow * sstep(0.2, 0.8, q.chime), seed);
      }
      if (!old && !q.kind) {
        const k = mod(q.i, 9); if (k === 2) { const p = at(0, -1.5, -4.9), [x, y] = turn(F, UP, -this.flyA - q.i); put('fly', x, y, S, ...p, 0, seed); const pin = [p[0] + x[0] * 1.45, p[1] + x[1] * 1.45, p[2] + x[2] * 1.45], dx = (pin[0] - p[0]) * F[0] + (pin[2] - p[2]) * F[2], dy = pin[1] - p[1] - 0.2, far = dx + Math.sqrt(4.6 * 4.6 - dy * dy), dir = nrm([F[0] * (far - dx), -dy, F[2] * (far - dx)]); put('conrod', dir, cross(S, dir), S, pin[0] + S[0] * 0.64, pin[1], pin[2] + S[2] * 0.64, 0, seed); }
        if (k === 6) { const p = at(0, 0.6, -6.6), [x, y] = turn(F, UP, this.gearA + q.i); put('gear', x, y, S, ...p, 0, seed); const a = 0.7, z = at(3.75 * Math.cos(a), 0.6 + 3.75 * Math.sin(a), -6.6), [u, v] = turn(F, UP, -2 * (this.gearA + q.i) + 3 * a + Math.PI + Math.PI / 20); put('pinion', u, v, S, ...z, 0, seed + 2); }
      }
    }
    for (const g of this.gears) { const F = [Math.cos(g.th), 0, Math.sin(g.th)], S = [-F[2], 0, F[0]], [x, y] = turn(F, UP, g.dir * this.gearA * 1.6 + g.ph), out = sstep(1.7, 3.0, this.gearT), z = -11 * (1 - sstep(0, 0.34, this.gearT)) - 9 * out, lift = 16 * out * out; if (out < 1 && Math.abs(g.y - org[1]) < 20) put('gear', x, y, S, g.x + S[0] * z, g.y + lift, g.z + S[2] * z, 0, g.ph * 5 + g.dir); }
    for (const j of this.jaws) {
      const shut = 0.045, a = j.t < shut ? mix(1.25, 0, Math.pow(j.t / shut, 1.5)) : j.t < 0.42 ? 0.10 * Math.abs(Math.sin((j.t - shut) * 42)) * Math.exp(-(j.t - shut) * 16) : 1.6 * sstep(0.42, 0.53, j.t), F = [Math.cos(j.th), 0, Math.sin(j.th)], S = [-F[2], 0, F[0]], sink = -1.3 * sstep(0.48, 0.66, j.t);
      for (const s of [1, -1]) { const f = [F[0] * s, 0, F[2] * s], [x, y] = turn(f, UP, -a), z = cross(x, y); put('jaw', x, y, z, j.x, j.y - 0.25 + sink, j.z, 0, 1); }
    }
    const bw = this.bowl || (this.bowlOld && Math.hypot(this.bowlOld.c[0] - org[0], this.bowlOld.c[1] - org[1]) < 40 ? this.bowlOld : null); if (bw) put('bowl', [1, 0, 0], UP, [0, 0, 1], ...bw.c, 0, 0);
    if (this.bowl) for (const [x, y, z, s] of [[-6, -1, -8, 1], [7.5, 0.5, -9, 1]]) { const c = this.bowl.c, [X, Y] = turn([1, 0, 0], UP, -this.flyA * s + x); put('fly', X, Y, [0, 0, 1], c[0] + x, c[1] + y, c[2] + z, 0, x); }
    if (this.bowl) { const c = this.bowl.c; for (const [x, y, z, a, m] of [[1.0, 2.2, -10.5, 1, 'gear'], [-2.55, 1.0, -10.5, -2, 'pinion']]) { const [X, Y] = turn([1, 0, 0], UP, this.gearA * a + 0.3 * a); put(m, X, Y, [0, 0, 1], c[0] + x, c[1] + y, c[2] + z, 0, x); } }
    // the hall's marble columns and iron ties, on both sides
    const lc = this.loopC && Math.hypot(this.loopC[0] - org[0], this.loopC[2] - org[2]) < 40 && Math.abs(this.loopC[1] - org[1]) < 26 ? this.loopC : null; const x0 = Math.round(org[0] / 9), y0 = Math.floor(org[1] / 13);
    for (let i = -3; i <= 4; i++) for (const [z, half] of [[-13, 0], [-23, 0.5], [17, 0.25]]) {
      const x = (x0 + i + half) * 9; if (lc && Math.hypot(x - lc[0], z - lc[2]) < LOOP_R + 2.4) continue;
      for (let j = -1; j <= 1; j++) { const y = (y0 + j) * 13; put('column', [1, 0, 0], UP, [0, 0, 1], x, y, z, 0, mod(x0 + i, 7) + z); if (z < 0) put('girder', [1, 0, 0], UP, [0, 0, 1], x, y + 5.2, z, 0, 1); }
    }
    if (lc) { for (let j = -2; j <= 1; j++) put('column', [1, 0, 0], UP, [0, 0, 1], lc[0], (y0 + j) * 13, lc[2], 0, 3); for (const [dy, d] of [[-1.5, 1], [-6.5, -1]]) { const [x, z] = turn([1, 0, 0], [0, 0, 1], this.gearA * d); put(dy < -2 ? 'gear' : 'pinion', x, z, UP, lc[0], lc[1] + dy, lc[2], 0, 2); } }
    const m = this.spin; put('ball', [m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]], ...this.pos);
    return L;
  }

  _view(asp) {
    const u = this.shotT / 9, tall = asp < 1, c = this.cam, org = this.org, D2 = Math.PI / 180; let S;
    if (this.bowl) S = [{ az: 62 + 26 * u, el: 0.42, d: 12.5 - 1.3 * u, up: -0.6, lead: 0, foc: 0.5 }, { az: 122 - 26 * u, el: 0.66, d: 9.4, up: -1.0, lead: 0, foc: 0.7 }][this.shot % 2];
    else S = [
      { az: 92 - 14 * u, el: 0.17, d: 8.8 - 0.6 * u, up: 0.35, lead: 0.9 },                // side on, for the leaps
      { az: 40 + 12 * u, el: 0.20, d: 7.2, up: 0.35, lead: 0.7 },                          // ahead of it, looking back
      { az: 66 + 30 * u, el: 0.34, d: 14.0 - 1.5 * u, up: 0.3, lead: 1.4, foc: 0.55 },      // the machine
      { az: 146 - 12 * u, el: 0.34, d: 7.6, up: 0.5, lead: 1.7 },                          // after it
      { az: 110 - 16 * u, el: 0.13, d: 6.9, up: 0.4, lead: 0.35, foc: 1.0 },              // close
    ][mod(this.shot, 5)];
    const fall = this.spiral && !this.held; let at = [c.p[0] + Math.cos(c.th) * S.lead, c.p[1] + S.up, c.p[2] + Math.sin(c.th) * S.lead], th = c.th;
    if (fall) {
      const q = this.plunge, v = sstep(1.7, 2.6, q); S = { az: 82 + 3 * q + 16 * v, el: mix(0.06, 0.40, v), d: mix(10.2, 17.5, v), foc: 0.5 }; at = [c.p[0] + 0.2, c.p[1] + mix(-0.9, 0, v), c.p[2]]; if (this.loopC) { const l = this.loopC, y = this.pos[1] - 0.2, k = (tall ? 0.35 : 0.8) * v; at = [mix(at[0], l[0], k), mix(at[1], y, v), mix(at[2], l[2] + 1.5, k)]; } th = 0;
    }
    // stand further off on a tall screen
    const D = S.d * (tall ? (fall ? 1.05 : S.d > 11 ? 1.5 : 1.35) : 1), az = th + (tall ? mix(S.az, S.az < 90 ? 50 : 130, 0.55) : S.az) * D2, ce = Math.cos(S.el), fwd = [-Math.cos(az) * ce, -Math.sin(S.el), -Math.sin(az) * ce], a = at.map((v, i) => v - org[i]), cam = a.map((v, i) => v - fwd[i] * D);
    const right = nrm(cross(fwd, [0, 1, 0])), up = cross(right, fwd), y = this.time, B = this.bass, rum = this.bowl ? 0 : 0.013 * B * B + 0.004 * B, sh = this.sh, lean = sh[2] + 0.35 * rum * Math.sin(y * 49 + 4), t = 0.37 * (1 - sh[3]);
    for (let i = 0; i < 3; i++) { const p = right[i], q = up[i]; right[i] = p + q * lean; up[i] = q - p * lean; }
    return { uCam: cam, uFwd: fwd, uRight: right, uUp: up, uTan: [t * asp, t], uShift: [(sh[0] + rum * Math.sin(y * 57) + 0.5 * rum * Math.sin(y * 83 + 1)) / Math.max(asp, 0.7), sh[1] + rum * Math.sin(y * 64 + 2) + 0.5 * rum * Math.sin(y * 97)], uFocus: Math.hypot(...cam), uAper: S.foc || 0.85 };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) { const t = this.noise = k.target(512, 512, { wrap: 'repeat', format: 'rgba8' }); k.pass(this.pNoise, {}, t); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    if (!this.geo) this._geometry();
    if (!this.sm) {
      const N = detail === 0 || PHONE ? 1024 : detail > 2 ? 3072 : 2048, tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, N, N);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.sm = { tex, fbo, W: N, H: N };
    }
    if (!this.cube) {
      const N = detail === 0 || PHONE ? 128 : 256, tex = gl.createTexture(), half = k.halfRT; gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(N) + 1, half ? gl.RGBA16F : gl.RGBA8, N, N);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N);
      const f = Array.from({ length: 6 }, (_, i) => { const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); return { fbo, W: N, H: N }; }); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.cube = { tex, rb, f, next: 0, full: false };
    }
    if (this.rt?.W === W && this.rt.H === H) return;
    this._freeSized();
    const scene = k.target(W, H), fmt = scene.format === 'rgba8' ? gl.RGBA8 : gl.RGBA16F, can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES), samples = Math.min(detail === 0 || PHONE ? 2 : 4, can?.[0] || 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; }, ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const h = [Math.ceil(W / 2), Math.ceil(H / 2)]; this.rt = { W, H, scene, ms, ao: k.target(...h, { format: 'rgba8' }), vol: k.target(...h), pre: k.target(...h), blur: k.target(...h) };
  }
  _freeSized() {
    if (!this.rt) return; const k = this.k, gl = k.gl, r = this.rt; for (const t of [r.scene, r.ao, r.vol, r.pre, r.blur]) k.free(t); gl.deleteFramebuffer(r.ms.fbo); gl.deleteRenderbuffer(r.ms.c); gl.deleteRenderbuffer(r.ms.d); this.rt = null;
  }
  release() {
    const gl = this.k?.gl; if (gl) {
      this._freeSized(); if (this.geo) { gl.deleteVertexArray(this.geo.vao); gl.deleteVertexArray(this.geo.sv); this.geo.bufs.forEach((b) => gl.deleteBuffer(b)); this.geo = null; }
      if (this.sm) { gl.deleteTexture(this.sm.tex); gl.deleteFramebuffer(this.sm.fbo); this.sm = null; } if (this.cube) { gl.deleteTexture(this.cube.tex); gl.deleteRenderbuffer(this.cube.rb); this.cube.f.forEach((f) => gl.deleteFramebuffer(f.fbo)); this.cube = null; } this.k.free(this.noise); this.noise = null;
    }
    this._clear();
  }

  /** Sorts what each view can see into one buffer; a view is a list of planes. */
  _gather(views) {
    const d = this.data, r = this.geo.r; let n = 0; this.verts = 0;
    for (const v of views) {
      v.runs = []; const c = v.at || [0, 0, 0];
      for (const m of MESH) {
        if (v.skip?.includes(m)) continue; const rad = r[m].rad, plain = r[m + 'L']; for (const lo of plain ? [0, 1] : [0]) { const from = n, name = lo ? m + 'L' : m;
        for (const q of this.list[m]) {
          if (plain) { const far = !v.count || Math.hypot(q[3] - c[0], q[7] - c[1], q[11] - c[2]) > (PHONE ? (this.spiral ? 4 : 6) : this.spiral ? 6.5 : 9.5); if (far !== !!lo) continue; }
          const big = m === 'bar' ? 3 : rad, x = q[3] - c[0], y = q[7] - c[1], z = q[11] - c[2]; let out = false; for (const p of v.planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -big) { out = true; break; }
          if (out || n >= CAP * 4) continue; d.set(q, n * 16); n++;
        }
        if (n > from) { v.runs.push([name, from, n - from]); if (v.count) this.verts += (n - from) * r[name].n / 1.5; } }
      }
    }
    const gl = this.k.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.geo.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 16);
  }
  _drawRuns(v) {
    const gl = this.k.gl; gl.bindVertexArray(this.geo.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.geo.inst);
    for (const [m, from, n] of v.runs) { for (let i = 0; i < 4; i++) gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 64, from * 64 + i * 16); gl.drawElementsInstanced(gl.TRIANGLES, this.geo.r[m].n, gl.UNSIGNED_INT, this.geo.r[m].off * 4, n); }
  }
  _sprites(U) {
    const d = this.sdata, o = this.org; let n = 0; const add = (p, s, v, k, c, a) => { if (n >= SPRITES) return; d.set([p[0] - o[0], p[1] - o[1], p[2] - o[2], s, v[0], v[1], v[2], k, c[0], c[1], c[2], a], n * 12); n++; };
    for (const p of this.parts) { const u = p.t / p.life, f = p.kind ? (1 - u) * Math.min(1, u * 12) : (1 - u) * (1 - u), s = p.kind ? p.size * (0.6 + 1.5 * u) : p.size; add(p.p, s, p.kind || !p.g ? [0, 0, 0] : p.v.map((v) => v * 0.016), p.kind, p.c.map((v) => v * f), p.k); }
    for (let i = 0; i < (PHONE ? 30 : 60); i++) { const h = (k) => mod(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453, 1), t = this.time, w = (v, c, L) => mod(v - c + L / 2, L) + c - L / 2; const p = [w(h(1) * 14 + t * 0.10 + 0.3 * Math.sin(t * 0.3 + i), o[0], 14), w(h(2) * 8 - t * 0.07, o[1] + 1, 8), w(h(3) * 9 + 0.3 * Math.sin(t * 0.21 + i * 2), o[2], 9)], b = 0.10 + 0.16 * h(4); add(p, 0.010 + 0.014 * h(5), [0, 0, 0], 0, [b, b * 0.8, b * 0.55], 0); }
    const gl = this.k.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.geo.sb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 12); return n;
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm(); const k = this.k; this.step(audio, dt);
    if (!k.ok || !k.ready(this.pMain, this.pCube, this.pShadow, this.pSky, this.pSpr, this.pNoise, this.pAo, this.pVol, this.pPre, this.pBlur, this.pPost)) { ctx.fillStyle = '#0a0d0d'; ctx.fillRect(0, 0, w, h); return; }
    const gl = k.gl; k.begin(w, h, BUDGET); this._targets(); this._stage(); const V = this._view(w / h), { rt, sm, cube, org } = this, lamp = new Float32Array(LAMPS * 4), lc = new Float32Array(LAMPS * 3);
    this.lamps.forEach((l, i) => { lamp.set([l.p[0] - org[0], l.p[1] - org[1], l.p[2] - org[2], l.i], i * 4); lc.set(l.c, i * 3); });
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], U = { ...V, uLr: LR, uLu: LU, uLd: LD, uOrg: [mod(org[0], 90), mod(org[1], 260), org[2]], uGob: [mod(dot(org, LR), 8), mod(dot(org, LU), 16)], uBall: [0, 0, 0], uNoise: this.noise, uLamp: lamp, uLampC: lc, uHat: this.hat, uFlash: this.flash };
    const F6 = [[[1, 0, 0], [0, -1, 0], [0, 0, -1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [1, 0, 0]], [[0, 0, -1], [0, -1, 0], [-1, 0, 0]]], o6 = [3, 4, 0, 2, 5, 1], n6 = !cube.full || k.detail > 1 ? 6 : PHONE ? 2 : 3, faces = o6.filter((_, i) => Math.floor(i / n6) === cube.next % (6 / n6)); cube.next++; cube.full = true;
    const frus = (f, u, r, tx, ty) => { const P = []; for (const [a, t] of [[r, tx], [u, ty]]) for (const s of [1, -1]) { const q = nrm([f[0] * t + a[0] * s, f[1] * t + a[1] * s, f[2] * t + a[2] * s]); P.push([...q, 0]); } P.push([...f, 0]); return P; };
    const main = { planes: frus(V.uFwd, V.uUp, V.uRight, V.uTan[0] * 1.06, V.uTan[1] * 1.06), at: V.uCam, count: true }, shade = { planes: [[...LR, BOXR], [...LR.map((v) => -v), BOXR], [...LU, BOXR], [...LU.map((v) => -v), BOXR]] }, cubes = faces.map((i) => ({ i, planes: [...frus(F6[i][0], F6[i][1], F6[i][2], 1, 1), [...F6[i][0].map((v) => -v), 26]], skip: ['ball', 'ratchet', 'pawl', 'conrod'] }));
    this._gather([main, shade, ...cubes]);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); k.use(this.pShadow, U, sm); gl.clear(gl.DEPTH_BUFFER_BIT); this._drawRuns(shade);
    for (const c of cubes) { const f = F6[c.i], C = { ...U, uCam: [0, 0, 0], uFwd: f[0], uUp: f[1], uRight: f[2], uTan: [1, 1], uShift: [0, 0], uShadow: sm }; gl.disable(gl.DEPTH_TEST); k.pass(this.pSky, C, cube.f[c.i]); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); k.use(this.pCube, C, cube.f[c.i]); this._drawRuns(c); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube.tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.disable(gl.DEPTH_TEST); k.pass(this.pSky, U, rt.ms); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    // the cube map takes the last unit by hand: the kit only binds flat ones
    k.use(this.pMain, { ...U, uShadow: sm }, rt.ms); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube.tex); gl.uniform1i(this.pMain.u.uCube.loc, 7); gl.activeTexture(gl.TEXTURE0); this._drawRuns(main);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); gl.activeTexture(gl.TEXTURE0);
    const ns = this._sprites(U); k.use(this.pSpr, U, rt.ms); gl.bindVertexArray(this.geo.sv); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.colorMask(true, true, true, false); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ns); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(k.h.vao); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo); gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pAo, { ...U, uTex: rt.scene }, rt.ao); k.pass(this.pVol, { ...U, uTex: rt.scene, uShadow: sm }, rt.vol); k.pass(this.pPre, { ...U, uTex: rt.scene, uAo: rt.ao }, rt.pre); k.pass(this.pBlur, { ...U, uTex: rt.pre }, rt.blur); k.pass(this.pPost, { ...U, uTex: rt.scene, uAo: rt.ao, uBlur: rt.blur, uVol: rt.vol }, null);
    k.blit(ctx, w, h);
  }
}
