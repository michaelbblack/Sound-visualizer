/**
 * Laser Hall: a concert laser show in a vast, hazy concrete hall, where the
 * oscilloscope trace is drawn in mid-air by the lasers themselves.
 *
 * Laser light is only visible where it crosses smoke, so everything here is
 * thin geometry with analytic in-scatter instead of a raymarched volume:
 *  - a sheet is a surface swept from a projector to a standing wave. A ray
 *    crosses 1/|n.v| of it, so every fold glows along its edge. Rows closer
 *    to the projector replay slightly older waves, so a change of note
 *    travels up the light;
 *  - a beam is a camera-facing ribbon, brighter when it points at the viewer;
 *  - a flat scanning sheet also draws its crisp contour on the architecture.
 * All of it is cut by the same drifting 3D smoke. The hall (ribs, louvres,
 * trusses) is real multisampled geometry lit by where the light lands, and is
 * drawn twice: once mirrored, for the polished floor.
 *
 * Who plays what (audio.hear, never plain loudness):
 *  - kick: a heavy fold slams down the sheets towards the viewer and springs
 *    back; closed figures (tunnel, Lissajous) swell instead. See uPunch;
 *  - bass line: bends the sheets into one big standing wave for as long as a
 *    note is held, broad for a low note, several tight waves for a high one;
 *  - snare: the single beams crack over to their next position, flare and
 *    splay for a moment;
 *  - hi-hats: pinpricks of light scatter over the walls and the roof;
 *  - melody: a line across the architecture climbs and falls with the pitch,
 *    and each new note leaves the old line behind as a fading echo;
 *  - drop: a cut to the next look with every beam on one point, fanning open.
 * In silence the waves idle and the fixtures step now and then.
 *
 * Five looks (sky, tunnel, fans, crossing waves, Lissajous) change every 16
 * beats. The predicted beat is used for nothing else.
 *
 * kit.detail picks a row of TIERS: finer sheets, smoother traces, a finer
 * smoke volume, more haze steps and a denser floor reflection. All of it is
 * uniforms and draw counts, so a change of tier costs nothing.
 */
import { GLKit } from '../lib/glhost.js?v=12';

const COLS = 384;          // points along a trace, at the standard tier
const BUDGET = 1.6e6;      // standard pixel budget
// by kit.detail. cols x rows: mesh of a sheet; refl, haze: size of those
// buffers as a fraction of the picture; march: haze steps
const TIERS = [
  { cols: 288, rows: 40, refl: 3, haze: 5, march: 10 },
  { cols: COLS, rows: 40, refl: 2, haze: 4, march: 16 },
  { cols: 576, rows: 48, refl: 2, haze: 4, march: 20 },
  { cols: 960, rows: 48, refl: 2, haze: 4, march: 32 },
];
const HIST = 64;           // stored waveforms, one per 1/60 s
const WAVE_N = 256;
const MAX_BEAMS = 260;
const MAX_SPR = 640;
const PUNCH = 4;           // folds travelling at once
const GLINTS = 3;          // sets of hi-hat glints alive at once
const LIGHTS = 10;
const W = 12, H = 16, Z0 = -14, Z1 = 62;   // the inside of the hall
const TAU = Math.PI * 2;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
uniform vec2 uRes;
uniform vec3 uEye;
uniform float uTime;
uniform int uDetail;       // 0 reduced, 1 standard, 2 high, 3 ultra
// a skewed cut through the tiling noise does not show its short period
const mat3 SKEW = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
`;
const SMOKE = `
uniform sampler3D uNoise;
// rolling haze, about 0..1.6 around a mean of 0.6
float smoke(vec3 p) {
  vec3 q = p * vec3(0.045, 0.07, 0.045);
  float a = texture(uNoise, q + vec3(0.011, -0.006, -0.017) * uTime).r;
  float b = texture(uNoise, q * 2.9 + vec3(-0.021, -0.013, 0.012) * uTime + a * 0.22).g;
  float m = a * 0.58 + b * 0.42;
#ifndef COARSE
  // torn wisps, finer than the standard picture could hold
  if (uDetail > 1) m += 0.13 * (texture(uNoise, SKEW * q * 8.7 + vec3(0.017, -0.031, 0.023) * uTime + b * 0.35).r - 0.5);
  if (uDetail > 2) m += 0.07 * (texture(uNoise, SKEW * q.zxy * 21.0 + vec3(-0.043, -0.037, 0.029) * uTime + b * 0.6).g - 0.5);
#endif
  float d = smoothstep(0.26, 0.80, m);
  return 0.10 + 1.5 * d;
}
`;

// ---- the building: instanced boxes ----------------------------------------
const HALL_VS = HEAD + `
layout(location=0) in vec4 aC;   // centre, material
layout(location=1) in vec3 aX;
layout(location=2) in vec3 aY;
layout(location=3) in vec3 aZ;
uniform mat4 uVP;
out vec3 vP;
out vec3 vN;
out vec3 vQ;
flat out float vM;
void main() {
  int f = gl_VertexID / 6, c = gl_VertexID % 6;
  float s = f % 2 == 0 ? 1.0 : -1.0;
  vec2 q = vec2((c == 1 || c == 2 || c == 4) ? 1.0 : -1.0, (c == 2 || c == 4 || c == 5) ? 1.0 : -1.0);
  int ax = f / 2;
  vec3 l = ax == 0 ? vec3(s, q) : (ax == 1 ? vec3(q.y, s, q.x) : vec3(q, s));
  vec3 n = ax == 0 ? aX : (ax == 1 ? aY : aZ);
  vN = n * s / max(length(n), 1e-5);
  vP = aC.xyz + aX * l.x + aY * l.y + aZ * l.z;
  vQ = l;
  vM = aC.w;
  gl_Position = uVP * vec4(vP, 1.0);
}`;
const HALL_FS = HEAD + SMOKE + `
in vec3 vP;
in vec3 vN;
in vec3 vQ;
flat in float vM;
out vec4 o;
uniform vec4 uLPos[${LIGHTS}];
uniform vec3 uLCol[${LIGHTS}];
uniform vec4 uPlane[2];       // scanning sheets: normal, extra width of the line
uniform vec4 uPlaneO[2];      // origin, cos of the half angle
uniform vec4 uPlaneD[2];      // direction, brightness
uniform vec3 uPlaneC[2];
uniform sampler2D uRefl;
uniform float uMirror, uTick, uLw;   // uLw: pixels per standard pixel
uniform vec3 uColA, uColB;
void main() {
  vec3 n = normalize(vN);
  vec3 V = uEye - vP;
  float dist = length(V);
  V /= max(dist, 1e-3);
  int m = int(vM + 0.5);         // 0 concrete, 1 steel, 2 floor, 3 marker light, 4 speaker
  float g1 = texture(uNoise, vP * 0.21).g;
  float g2 = uDetail < 1 && uMirror > 0.5 ? 0.5 : texture(uNoise, vP * vec3(0.9, 0.35, 0.9)).g;
  float fine = 1.0 - smoothstep(10.0, 40.0, dist);
  vec3 alb = vec3(0.30, 0.31, 0.34) * (0.55 + 0.55 * g1 + 0.5 * (g2 - 0.5) * fine);
  float rough = 26.0, spec = 0.22;
  if (m == 1) { alb = vec3(0.16, 0.17, 0.20); rough = 40.0; spec = 0.9; }
  if (m == 4) {
    float gr = 0.5 + 0.5 * sin(vP.y * 60.0);
    alb = vec3(0.07) * mix(0.8, 0.4 + 1.2 * gr, fine); spec = 0.3;
  }
  if (m == 0) {
    // board-marked pours: seams and tie holes
    vec2 s = abs(n.x) > 0.6 ? vP.zy : (abs(n.y) > 0.6 ? vP.xz : vP.xy);
    vec2 c = abs(fract(s * vec2(0.5, 0.42)) - 0.5) / vec2(0.5, 0.42);
    vec2 w = fwidth(s) + 0.012;
    vec2 e = 1.0 - smoothstep(w * 0.4, w * 1.6, 0.5 / vec2(0.5, 0.42) - c);
    alb *= 1.0 - 0.6 * max(e.x, e.y) * fine;
    alb *= 1.0 - 0.6 * fine * (1.0 - smoothstep(0.03, 0.055, length(abs(c) - vec2(0.55, 0.7))));
  }
  float scuff = 1.0;
  if (uDetail > 1 && uMirror < 0.5) {
    // pores and scuffs, gone before they are smaller than a pixel
    float px = length(fwidth(vP));
    float g3 = texture(uNoise, SKEW * vP * 1.7).r - 0.5;
    scuff += 0.55 * g3 * (1.0 - smoothstep(0.02, 0.06, px));
    if (uDetail > 2) {
      float g4 = texture(uNoise, SKEW * vP.zxy * 4.3 + g3).g;
      scuff *= 1.0 - (0.32 * smoothstep(0.62, 0.9, g4) + 0.35 * (g4 - 0.5)) * (1.0 - smoothstep(0.007, 0.022, px));
    }
  }
  float wet = 0.0;
  if (m == 2) {
    vec2 c = abs(fract(vP.xz / 4.0) - 0.5) * 4.0;
    vec2 w = fwidth(vP.xz) + 0.015;
    vec2 e = 1.0 - smoothstep(w * 0.4, w * 1.5, 2.0 - c);
    wet = smoothstep(0.38, 0.62, texture(uNoise, vec3(vP.x * 0.06, 0.3, vP.z * 0.06)).r);
    alb = vec3(0.10, 0.105, 0.12) * (0.7 + 0.6 * g1) * (1.0 - 0.6 * max(e.x, e.y));
    float am = (texture(uNoise, vec3(vP.x * 0.5, uTime * 0.01, vP.z * 0.5)).g - 0.5);
    float bm = (texture(uNoise, vec3(vP.z * 0.5, 0.5, vP.x * 0.5)).g - 0.5);
    n = normalize(vec3(am * 0.10, 1.0, bm * 0.10) * vec3(0.55 - 0.45 * wet, 1.0, 0.55 - 0.45 * wet));
    rough = 60.0; spec = 0.5;
  }
  alb *= scuff;
  vec3 col = alb * mix(uColA, uColB, 0.5 + 0.5 * n.x) * 0.018;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 L = uLPos[i].xyz - vP;
    float r2 = dot(L, L);
    float r = sqrt(r2);
    L /= max(r, 1e-3);
    float at = 1.0 / (uLPos[i].w + r2);
    float df = max(dot(n, L), 0.0) * 0.85 + 0.15;
    vec3 hv = L + V;
    float sp = pow(max(dot(n, hv / max(length(hv), 1e-3)), 0.0), rough) * spec * step(0.0, dot(n, L));
    col += uLCol[i] * at * (alb * df * 1.25 + sp * 0.8);
  }
  // the contour of the scanning sheets, crawling over every rib
  for (int i = 0; i < 2; i++) {
    vec3 d = vP - uPlaneO[i].xyz;
    float a = abs(dot(d, uPlane[i].xyz));
    float w = fwidth(dot(d, uPlane[i].xyz)) * 1.1 * uLw + 0.018 + uPlane[i].w;
    float ca = dot(d, uPlaneD[i].xyz) / max(length(d), 1e-3);
    float in1 = smoothstep(uPlaneO[i].w, uPlaneO[i].w + 0.05, ca);
    col += uPlaneC[i] * uPlaneD[i].w * in1 * (1.2 * exp(-a * a / (w * w)) + 0.05 * alb * 4.0 / (0.12 + a * a * 1.6));
  }
  if (m == 3) {
    float tw = 0.5 + 0.5 * cos(vP.z * 0.35 - uTick);
    col = mix(vec3(1.0, 0.42, 0.12), uColB, 0.25) * (0.5 + 2.2 * tw * tw * tw);
  }
  if (m == 2 && uMirror < 0.5) {
    vec2 uv = gl_FragCoord.xy / uRes;
    float gl = 1.0 - max(dot(V, vec3(0.0, 1.0, 0.0)), 0.0);
    float F = 0.10 + 0.72 * gl * gl * gl;
    vec2 off = n.xz * vec2(0.3, 1.1) / (1.0 + dist * 0.06);
    float bl = (0.004 + 0.018 * (1.0 - wet));
    vec3 rf = vec3(0.0);
    // the same blur at every tier, but close taps so bright lines do not split
    int taps = uDetail > 2 ? 17 : (uDetail > 1 ? 9 : 5);
    float ws = 0.0;
    // and each tap as wide as the gap to the next (uRefl has mips from tier 2)
    float lod = uDetail > 1 ? max(log2(bl * 4.0 / float(taps - 1) * uRes.y * 0.5) - 0.6, 0.0) : 0.0;
    for (int i = 0; i < 17; i++) {
      if (i >= taps) break;
      float k = float(i) * 4.0 / float(taps - 1) - 2.0, w = 1.0 - abs(k) * 0.26;
      rf += textureLod(uRefl, clamp(uv + off + vec2(0.18 * k * bl, k * bl), 0.002, 0.998), lod).rgb * w;
      ws += w;
    }
    col += rf / ws * F * (0.55 + 0.55 * wet);
  }
  // air swallows the far end
  col *= exp(-dist * 0.020);
  o = vec4(col, dist / 64.0);     // scaled, so it survives an 8-bit target
}`;

// ---- sheets of light -------------------------------------------------------
const SHEET_VS = HEAD + `
uniform mat4 uVP;
uniform sampler2D uWave;
uniform vec3 uApex, uCen, uR, uU;
uniform vec4 uPar;      // wave amount, history depth, frequencies a, b
uniform float uPh, uHead, uFlip, uLine, uPx;
uniform int uMode;      // 0 line, 1 ring / Lissajous, 2 flat scanner
uniform float uCols, uRows;
uniform vec2 uPunch[${PUNCH}];   // kick folds: where along the light, how deep
uniform float uSwell;     // depth of a fold, or how far a closed figure swells
out vec3 vP;
out vec3 vN;
out vec2 vS;
out float vK;            // the kick's fold passing here
const float TAU = 6.2831853;
float wave(float u, float s) {
  float age = (1.0 - s) * uPar.y;
  float x = uFlip > 0.5 ? 1.0 - u : u;
  float h = (uHead - age + 0.5) / ${HIST}.0;
  x = 0.002 + 0.996 * x;
  if (uDetail < 2) return texture(uWave, vec2(x, h)).r;
  // a curve through the samples instead of straight pieces between them
  float t = x * ${WAVE_N}.0 - 0.5, i = floor(t);
  t -= i;
  float a = texture(uWave, vec2((i - 0.5) / ${WAVE_N}.0, h)).r, b = texture(uWave, vec2((i + 0.5) / ${WAVE_N}.0, h)).r;
  float c = texture(uWave, vec2((i + 1.5) / ${WAVE_N}.0, h)).r, d = texture(uWave, vec2((i + 2.5) / ${WAVE_N}.0, h)).r;
  return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
}
float fold(float s) {
  float k = 0.0;
  for (int i = 0; i < ${PUNCH}; i++) { float d = (s - uPunch[i].x) / 0.17; k += uPunch[i].y * exp(-d * d); }
  return k;
}
vec3 P(float u, float s) {
  if (uMode == 2) {
    float a = (u * 2.0 - 1.0) * uPar.x;
    return uApex + s * uPar.y * (uR * cos(a) + uU * sin(a));
  }
  float w = wave(u, s), k = fold(s);
  vec3 T;
  if (uMode == 0) {
    float x = u * 2.0 - 1.0;
    T = mix(uApex, uCen + uR * x + uU * w * uPar.x, s);
    T.y -= 8.0 * uSwell * k * (1.0 - 0.35 * x * x);
    float d = T.y - 0.35;                  // the floor stops it, softly
    T.y = 0.35 + 0.5 * (d + sqrt(d * d + 0.12));
    return T;
  } else {
    float f = TAU * u;
    T = uCen + (uR * sin(uPar.z * f + uPh) + uU * sin(uPar.w * f)) * (1.0 + uPar.x * w) * max(1.0 + uSwell * k, 0.3);
  }
  return mix(uApex, T, s);
}
void main() {
  int c = gl_VertexID / 2, e = gl_VertexID % 2;
  vK = 0.0;
  float u = float(c) / (uCols - 1.0);
  const float du = 1.0 / ${COLS - 1}.0;       // reach of a tangent, not the mesh
  if (uLine > 0.5) {
    vec3 a = P(max(u - du * 1.6, 0.0), 1.0), b = P(min(u + du * 1.6, 1.0), 1.0);
    vP = P(u, 1.0);
    vec4 A = uVP * vec4(a, 1.0), B = uVP * vec4(b, 1.0), C = uVP * vec4(vP, 1.0);
    vec2 d = (B.xy / max(B.w, 0.1) - A.xy / max(A.w, 0.1)) * uRes;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
    float side = float(e) * 2.0 - 1.0;
    float px = clamp(0.045 * uPx / max(C.w, 0.1), 1.1 * uRes.y / 720.0, 3.4 * uRes.y / 720.0);
    C.xy += vec2(-d.y, d.x) * side * px * 4.5 * 2.0 / uRes * C.w;
    vN = vec3(0.0, 1.0, 0.0);
    vS = vec2(u, side * 4.5);
    gl_Position = C;
    return;
  }
  float s0 = float(gl_InstanceID + e) / uRows;
  float s = mix(0.012, 1.0, s0);
  vP = P(u, s);
  if (uMode != 2) vK = clamp(fold(s), 0.0, 1.4);
  vec3 tu = P(min(u + du * 1.5, 1.0), s) - P(max(u - du * 1.5, 0.0), s);
  vec3 ts = P(u, min(s + 0.03, 1.0)) - P(u, max(s - 0.03, 0.006));
  vec3 n = cross(tu, ts);
  vN = n / max(length(n), 1e-7);
  vS = vec2(u, s);
  gl_Position = uVP * vec4(vP, 1.0);
}`;
const SHEET_FS = HEAD + SMOKE + `
in vec3 vP;
in vec3 vN;
in vec2 vS;
in float vK;
out vec4 o;
uniform vec3 uCol, uCol2, uApex;
uniform vec4 uPar;
uniform float uGain, uLine, uMirror, uRays, uSpin;
uniform int uMode;
void main() {
  if (vP.y < 0.0) discard;
  vec3 V = uEye - vP;
  float dist = length(V);
  V /= max(dist, 1e-3);
  float ends = uMode == 1 ? 1.0 : smoothstep(0.0, 0.03, vS.x) * smoothstep(0.0, 0.03, 1.0 - vS.x);
  vec3 c = mix(uCol, uCol2, smoothstep(0.25, 0.75, 0.5 + 0.5 * cos(vS.x * 12.566 + uSpin)));
  float fog = exp(-dist * 0.012);
  if (uLine > 0.5) {
    float x = vS.y;
    float I = 3.6 * exp(-x * x * 1.1) + 0.30 * exp(-abs(x) * 0.75) * (1.0 - smoothstep(2.0, 4.5, abs(x)));
    o = vec4((c + 0.05) * I * uGain * ends * fog, 0.0);
    return;
  }
  // thin-slab path length: folds seen edge on burn brighter
  float nv = abs(dot(vN, V)) / max(length(vN), 1e-4);
  float path = 1.0 / (nv + 0.09);
  float d = smoke(vP);
  d *= 0.35 + 1.6 * smoothstep(0.3, 0.75, texture(uNoise, vP * vec3(0.12, 0.19, 0.12) + vec3(0.03, -0.015, 0.0) * uTime).g);
  // the scanner dwells: discrete rays inside the sheet
  float r = vS.x * uRays;
  float fw = fwidth(r);
  float ray = pow(max(0.5 + 0.5 * cos(6.2831853 * r + uSpin), 0.0), 14.0);
  ray = mix(ray, 0.21, smoothstep(0.2, 0.7, fw));
  float gr = texture(uNoise, vec3(vS.x * 5.0, 0.37, uTime * 0.03)).g;
  float ra = max(length(vP - uApex), 0.4);
  vec3 dir = (vP - uApex) / ra;
  float ph = 0.45 + 1.6 * pow(max(dot(dir, V), 0.0), 5.0);
  float I = 0.0;
  if (uMode == 2) I = path * 0.5 * exp(-ra * 0.03) / (0.4 + ra * 0.10);
  else I = path * (0.20 + 0.9 / (1.0 + ra * 0.16)) * (0.7 + 0.6 * smoothstep(0.75, 1.0, vS.y));
  I *= (0.30 + 1.0 * gr) * (0.45 + 2.2 * ray) * d * ph * ends * fog * (1.0 + 1.6 * vK);
  I *= smoothstep(0.3, 2.5, dist);
  o = vec4(c * I * uGain * 0.42, 0.0);
}`;

// ---- single beams ----------------------------------------------------------
const BEAM_VS = HEAD + `
layout(location=0) in vec4 aA;   // from, brightness
layout(location=1) in vec4 aB;   // to, width
layout(location=2) in vec4 aCol;
uniform mat4 uVP;
uniform float uPx;
out vec3 vP;
out vec2 vXw;             // cross coordinate times w, and w: linear on screen
flat out vec4 vC;
flat out vec3 vD;
flat out vec3 vO;
void main() {
  vec4 a = uVP * vec4(aA.xyz, 1.0), b = uVP * vec4(aB.xyz, 1.0);
  const float N = 0.35;
  float ta = 0.0, tb = 1.0, dw = b.w - a.w;
  if (a.w < N && b.w < N) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec3(0.0); vXw = vec2(0.0, 1.0); vC = vec4(0.0); vD = vec3(0.0); vO = vec3(0.0); return; }
  if (a.w < N) ta = (N - a.w) / dw;
  if (b.w < N) tb = (N - a.w) / dw;
  vec4 A = mix(a, b, ta), B = mix(a, b, tb);
  vec2 d = (B.xy / B.w - A.xy / A.w) * uRes;
  float l = length(d);
  d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
  int e = gl_VertexID / 2;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec4 C = e == 0 ? A : B;
  float want = aB.w * uPx / C.w, lo = 0.8 * uRes.y / 720.0;
  float px = clamp(want, lo, 2.8 * uRes.y / 720.0);
  C.xy += vec2(-d.y, d.x) * side * px * 6.0 * 2.0 / uRes * C.w;
  vXw = vec2(side * 6.0, 1.0) * C.w;
  vP = mix(aA.xyz, aB.xyz, e == 0 ? ta : tb);
  vC = vec4(aCol.rgb, aA.w);
  vec3 dd = aB.xyz - aA.xyz;
  vD = dd / max(length(dd), 1e-4);
  vO = aA.xyz;
  gl_Position = C;
}`;
const BEAM_FS = HEAD + SMOKE + `
in vec3 vP;
in vec2 vXw;
flat in vec4 vC;
flat in vec3 vD;
flat in vec3 vO;
out vec4 o;
void main() {
  if (vP.y < 0.0) discard;
  float vX = vXw.x / max(vXw.y, 1e-3);
  vec3 V = uEye - vP;
  float dist = length(V);
  V /= max(dist, 1e-3);
  float c = dot(vD, V);
  float ph = 0.5 + 1.7 * pow(max(c, 0.0), 6.0);
  float path = 1.0 / sqrt(max(1.0 - c * c, 0.0) + 0.06);
  float d = 0.25 + 1.0 * smoke(vP) * (0.4 + 1.3 * smoothstep(0.3, 0.75, texture(uNoise, vP * vec3(0.11, 0.17, 0.11) + vec3(0.03, -0.015, 0.0) * uTime).g));
  float I = 1.5 * exp(-vX * vX * 1.1) + 0.12 * exp(-abs(vX) * 0.8) * (1.0 - smoothstep(3.0, 6.0, abs(vX)));
  I *= d * ph * path * exp(-dist * 0.012) * exp(-length(vP - vO) * 0.018) * smoothstep(0.3, 3.0, dist);
  o = vec4((vC.rgb + 0.03) * I * vC.a, 0.0);
}`;

// ---- lenses and the spots where beams land ---------------------------------
const SPR_VS = HEAD + `
layout(location=0) in vec4 aA;   // position, size
layout(location=1) in vec4 aB;   // colour, kind (0 lens, 1 spot)
uniform mat4 uVP;
out vec2 vX;
flat out vec4 vC;
void main() {
  vec3 to = uEye - aA.xyz;
  vec4 c = uVP * vec4(aA.xyz + to / max(length(to), 1e-3) * 0.45, 1.0);
  vec2 q = vec2(float(gl_VertexID % 2), float(gl_VertexID / 2)) * 2.0 - 1.0;
  float asp = uRes.y / uRes.x;
  if (c.w > 0.5) c.xy += q * aA.w * vec2(asp, 1.0) * 1.35;
  vX = q;
  vC = aB;
  gl_Position = c;
}`;
const SPR_FS = HEAD + `
in vec2 vX;
flat in vec4 vC;
out vec4 o;
void main() {
  float r = length(vX);
  float k = 1.0 - smoothstep(0.4, 1.0, r);
  float I = exp(-r * r * 220.0) * 9.0 + 0.05 / (0.02 + r * r * 3.0) * k * 0.55;
  if (vC.w < 0.5) {
    vec2 a = abs(vX);
    I += (exp(-a.y * 60.0) * exp(-a.x * 4.0) + 0.5 * exp(-a.x * 60.0) * exp(-a.y * 7.0)) * k * 1.2;
  } else I *= 0.55;
  o = vec4((vC.rgb + 0.06 * exp(-r * 14.0)) * I, 0.0);
}`;

const QUAD = 'in vec2 vUv;\nout vec4 o;\n';
// ---- the lit smoke filling the hall, soft enough for a quarter resolution --
const HAZE_FS = HEAD + '#define COARSE\n' + SMOKE + QUAD + `
uniform vec3 uRight, uUpV, uFwd;
uniform vec2 uFov;
uniform vec4 uLPos[${LIGHTS}];
uniform vec3 uLCol[${LIGHTS}];
uniform vec3 uColA, uColB;
uniform int uMarch;
void main() {
  vec2 s = (vUv * 2.0 - 1.0) * uFov;
  vec3 rd = normalize(uFwd + uRight * s.x + uUpV * s.y);
  vec3 a = (vec3(${W}.0, ${H}.0, ${Z1}.0) * step(0.0, rd) + vec3(-${W}.0, 0.0, ${Z0}.0) * step(rd, vec3(0.0)) - uEye) / (rd + vec3(1e-5) * (step(0.0, rd) * 2.0 - 1.0));
  float T = clamp(min(a.x, min(a.y, a.z)), 0.1, 70.0);
  vec3 sum = vec3(0.0);
  float prev = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= uMarch) break;
    float f = (float(i) + 0.7) / float(uMarch);
    float t = T * f * (0.45 + 0.55 * f), ds = t - prev;
    prev = t;
    vec3 p = uEye + rd * t;
    float low = 1.0 + 1.3 * exp(-p.y * 0.55);
    float d = smoke(p);
    d = d * d * low;
    vec3 L = mix(uColA, uColB, smoothstep(-9.0, 9.0, p.x)) * 0.0011;
    for (int j = 0; j < ${LIGHTS}; j++) {
      vec3 q = uLPos[j].xyz - p;
      L += uLCol[j] * 0.0075 / (uLPos[j].w * 2.0 + 3.0 + dot(q, q));
    }
    sum += L * d * ds * exp(-t * 0.018);
  }
  o = vec4(sum, 1.0);
}`;

const FINAL_FS = HEAD + QUAD + `
uniform sampler2D uTex, uHaze;
uniform vec3 uColA, uColB;
uniform float uExp;
void main() {
  vec4 s = texture(uTex, vUv);
  vec3 hz = texture(uHaze, vUv).rgb;
  float d = max(s.a, 0.0) * 64.0;
  vec3 c = max(s.rgb, 0.0) + hz * (1.0 - exp(-d * 0.055)) * 1.25;
  c *= uExp;
  // overdriven laser light goes white hot instead of clipping its hue
  float m = max(c.r, max(c.g, c.b));
  c += 0.10 * max(m - 1.6, 0.0) / (1.0 + 0.10 * m);
  c = 1.0 - exp(-c * 1.25);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.72);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += mix(uColB, uColA, vUv.y) * 0.030 * (1.0 - l) * (1.0 - l);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(clamp(c + n / 255.0, 0.0, 1.0), 1.0);
}`;

// Pure laser lines, two leads and an accent
const PALETTES = [
  [[0.00, 1.00, 0.22], [0.01, 0.10, 1.00], [0.00, 0.72, 0.95]],
  [[1.00, 0.02, 0.05], [0.03, 0.14, 1.00], [1.00, 0.10, 0.30]],
  [[0.00, 0.58, 1.00], [0.90, 0.01, 0.50], [0.18, 0.12, 1.00]],
  [[1.00, 0.22, 0.00], [0.00, 0.26, 1.00], [1.00, 0.50, 0.06]],
  [[0.34, 0.02, 1.00], [0.00, 0.95, 0.38], [0.80, 0.06, 0.85]],
];

const lerp = (a, b, m) => a + (b - a) * m;
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const MEET = [0, 5.4, 13];        // where the beams meet on a drop
const RING = { x: 0, y: 8.2, z: 30, r: 6 };

function buildHall() {
  const d = [];
  const box = (x, y, z, hx, hy, hz, m = 0) => d.push(x, y, z, m, hx, 0, 0, 0, hy, 0, 0, 0, hz);
  const bar = (p, q, a, b = a, m = 1) => {
    const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...v), f = norm(v);
    const s = norm(cross(Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], f)), t = cross(f, s);
    d.push((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, m,
      ...s.map(x => x * a), ...t.map(x => x * b), ...f.map(x => x * l / 2));
  };
  const zm = (Z0 + Z1) / 2, zl = (Z1 - Z0) / 2;
  // portal frames
  for (let z = -6; z < Z1; z += 7) {
    for (const s of [-1, 1]) {
      box(s * 11.5, 5.4, z, 0.8, 5.4, 0.62);
      box(s * 10.55, 5.4, z, 0.22, 5.4, 0.30);
      box(s * 11.2, 0.45, z, 1.25, 0.45, 0.95);
      box(s * 11.1, 10.75, z, 1.2, 0.28, 0.85);
      bar([s * 11.5, 10.8, z], [s * 6.2, 15.6, z], 0.62, 0.7, 0);
      bar([s * 10.7, 10.7, z], [s * 5.9, 14.9, z], 0.28, 0.2, 0);
      // louvred walls between the frames
      for (let i = 0; i < 9; i++) box(s * (W + 0.05), 6.6 + i * 0.52, z + 3.5, 0.28, 0.09, 2.8);
      box(s * (W + 0.1), 3.0, z + 3.5, 0.2, 1.5, 1.9);
      box(s * (W - 0.05), 3.0, z + 3.5, 0.15, 1.1, 0.10, 1);
      for (let i = 0; i < 4; i++) bar([s * 8.95, 5.3, z + i * 1.75], [s * 8.95, 6.35, z + i * 1.75], 0.025);
      bar([s * 11, 3.4, z], [s * 9.0, 5.1, z], 0.10, 0.10);
      box(s * 9.02, 5.02, z + 3.5, 0.05, 0.035, 0.16, 3);
    }
    box(0, 15.5, z, 6.3, 0.7, 0.62);
    box(0, 14.75, z, 6.0, 0.16, 0.30);
  }
  // catwalks and purlins
  for (const s of [-1, 1]) {
    box(s * 10.2, 5.2, zm, 1.25, 0.10, zl, 1);
    for (const y of [5.7, 6.05, 6.35]) box(s * 8.95, y, zm, 0.028, 0.028, zl, 1);
    for (const x of [1.6, 4.6]) box(s * x, 15.0, zm, 0.12, 0.22, zl, 1);
    for (const f of [0.3, 0.7]) box(s * lerp(11.5, 6.2, f), lerp(10.8, 15.6, f) + 0.2, zm, 0.12, 0.12, zl, 1);
  }
  // straight box trusses
  const truss = (x0, x1, y, z, k = 0.34) => {
    for (const a of [-k, k]) for (const b of [-k, k]) bar([x0, y + a, z + b], [x1, y + a, z + b], 0.045);
    const n = Math.round((x1 - x0) / (k * 2.2)), st = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const a = x0 + i * st, b = a + st, u = i % 2 ? 1 : -1;
      for (const c of [-k, k]) {
        bar([a, y - u * k, z + c], [b, y + u * k, z + c], 0.022);
        bar([a, y + c, z - u * k], [b, y + c, z + u * k], 0.022);
      }
    }
    for (const f of [0.12, 0.5, 0.88]) bar([lerp(x0, x1, f), y + k, z], [lerp(x0, x1, f), 15.6, z], 0.034);
  };
  truss(-8.4, 8.4, 12.4, 20);
  truss(-8.4, 8.4, 13.0, 38);
  truss(-8.4, 8.4, 13.2, 9);
  // the great ring
  const seg = 44;
  const rp = (i, r, dz) => { const a = (i / seg) * TAU; return [RING.x + Math.cos(a) * r, RING.y + Math.sin(a) * r, RING.z + dz]; };
  for (let i = 0; i < seg; i++) {
    const u = i % 2 ? 1 : -1;
    for (const dr of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) bar(rp(i, RING.r + dr, dz), rp(i + 1, RING.r + dr, dz), 0.05);
    for (const dz of [-0.3, 0.3]) bar(rp(i, RING.r - 0.3 * u, dz), rp(i + 1, RING.r + 0.3 * u, dz), 0.024);
    bar(rp(i, RING.r - 0.3, -0.3 * u), rp(i + 1, RING.r - 0.3, 0.3 * u), 0.024);
  }
  for (const s of [-1, 1]) bar([s * 3, RING.y + 5.3, RING.z], [s * 3, 15.6, RING.z], 0.03);
  // stage, loudspeaker hangs, back wall fins
  box(0, 0.55, 52, 10.2, 0.55, 8, 1);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = i * 0.045, y = 12.2 - i * 0.66, z = 41 - i * i * 0.022;
      d.push(s * 7.6, y, z, 4, 0.85, 0, 0, 0, 0.30 * Math.cos(a), 0.30 * Math.sin(a), 0, -0.5 * Math.sin(a), 0.5 * Math.cos(a));
    }
    bar([s * 7.6, 12.5, 41], [s * 7.6, 15.6, 41], 0.04);
    for (let i = 0; i < 3; i++) box(s * (6.4 + i * 1.25), 1.9, 45, 0.58, 0.8, 0.6, 4);
  }
  for (let x = -10.5; x <= 10.6; x += 1.5) box(x, H / 2, Z1 - 0.3, 0.16, H / 2, 0.5);
  // projector housings
  const heads = [];
  const head = (x, y, z) => { heads.push([x, y, z]); box(x, y, z + 0.32, 0.24, 0.17, 0.32, 1); };
  for (let i = 0; i < 7; i++) head((i - 3) * 2.6, 11.75, 20);
  for (const s of [-1, 1]) { head(s * 8.6, 1.4, 40); head(s * 8.4, 11.2, 34); bar([s * 8.4, 11.3, 34.3], [s * 8.4, 13.4, 34.3], 0.05); }
  head(0, 8.2, 40);
  bar([0, 8.4, 40.3], [0, 12.7, 38], 0.05);
  for (let i = 0; i < 24; i++) { const p = rp(i * seg / 24, RING.r, -0.42); box(...p, 0.13, 0.13, 0.12, 1); }
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) box(s * 7.9, 0.10, 9 + i * 4, 0.2, 0.10, 0.2, 1);
  // the shell goes last so the depth test can skip what is hidden, and the
  // floor very last: the mirrored view leaves it out
  box(0, H + 0.6, zm, W + 2, 0.4, zl);
  for (const s of [-1, 1]) box(s * (W + 0.6), H / 2, zm, 0.3, H / 2 + 1, zl);
  box(0, H / 2, Z1 + 0.5, W + 1, H / 2 + 1, 0.5);
  box(0, -0.5, zm, W + 2, 0.5, zl, 2);
  return new Float32Array(d);
}

// A small tiling volume of two fbm noises. The finer copy holds the same field
// with its curves resolved, and is filled a little per frame: see _fineNoise().
const NOISE = 48;
const FINE = 96;
function noiseVolume(N, grids) {
  const at = ({ f, g, ax }, x, y, z) => {
    const [x0, x1, u] = ax[x], [y0, y1, v] = ax[y], [z0, z1, w] = ax[z];
    const r = (yy, zz) => { const b = (zz * f + yy) * f; return g[b + x0] + (g[b + x1] - g[b + x0]) * u; };
    const a = r(y0, z0) + (r(y1, z0) - r(y0, z0)) * v, b = r(y0, z1) + (r(y1, z1) - r(y0, z1)) * v;
    return a + (b - a) * w;
  };
  // texel centres move with the size: keep both copies in register
  const shift = 0.5 - 0.5 * (N / NOISE);
  const oct = grids.map(({ f, g }) => ({ f, g, ax: Array.from({ length: N }, (_, i) => {
    const x = (((i + shift) / N) * f + f) % f, a = Math.floor(x), t = x - a;
    return [a, (a + 1) % f, t * t * (3 - 2 * t)];
  }) }));
  const out = new Uint8Array(N * N * N * 2);
  let row = 0;
  // fill rows for up to `ms`; true once the volume is complete
  const fill = (ms) => {
    for (const end = performance.now() + ms; row < N * N && performance.now() < end; row++) {
      const y = row % N, z = (row - y) / N;
      let k = row * N * 2;
      for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) {
        const v = at(oct[c * 3], x, y, z) * 0.54 + at(oct[c * 3 + 1], x, y, z) * 0.29 + at(oct[c * 3 + 2], x, y, z) * 0.17;
        out[k++] = Math.max(0, Math.min(255, ((v - 0.5) * 1.5 + 0.5) * 255));
      }
    }
    return row >= N * N;
  };
  return { N, out, fill };
}
function buildNoise() {
  const grids = [4, 8, 16, 6, 12, 24].map((f) => ({ f, g: Float32Array.from({ length: f * f * f }, () => Math.random()) }));
  const v = noiseVolume(NOISE, grids);
  v.fill(Infinity);
  return { ...v, grids };
}

export class LaserHall {
  constructor() {
    this.name = 'Laser Hall';
    this.fx = { bloom: 0.55, threshold: 0.42, knee: 0.3, vignette: 0.18, grain: 0, sharpen: 0.1 };
    this.time = Math.random() * 200;
    this.bass = this.tone = this.snare = this.wide = this.stage = 0;
    this.bassN = 1.6;                      // waves across a sheet
    this.slope = this.echoSlope = -0.12;   // of the melody's line
    this.pitch = 0.4;
    this.echo = this.scan = 0;
    this.punch = Array.from({ length: PUNCH }, () => ({ t: 9, a: 0 }));
    this.uPunch = new Float32Array(PUNCH * 2);
    this.punchAt = 0;
    this.glints = Array.from({ length: GLINTS }, () => ({ t: 9, a: 0, n: 0, seed: 0 }));
    this.glintAt = 0;
    this.open = this.opening = 1;          // 0: all beams on one point
    this.look = 0;
    this.pal = Math.floor(Math.random() * PALETTES.length);
    this.cols = PALETTES[this.pal].map(c => [...c]);
    this.beats = this.step = this.snap = this.figure = this.hold = 0;
    this.snapRate = 1.6;
    this.since = this.sinceLook = 0;
    this.fade = 0;
    this.spin = this.sweep = this.phase = this.roll = 0;
    this.head = 0;
    this.peak = 0.3;
    this.cur = new Float32Array(WAVE_N);
    this.beams = new Float32Array(MAX_BEAMS * 12);
    this.spr = new Float32Array(MAX_SPR * 8);
    this.lp = new Float32Array(LIGHTS * 4).fill(1);
    this.lc = new Float32Array(LIGHTS * 3);
    this.bands = new Float32Array(9);
  }

  warm() {
    this.k ||= new GLKit();
    if (!this.k.ok || this.p) return;
    const k = this.k;
    this.p = {
      hall: k.program(HALL_FS, HALL_VS), sheet: k.program(SHEET_FS, SHEET_VS),
      beam: k.program(BEAM_FS, BEAM_VS), spr: k.program(SPR_FS, SPR_VS),
      haze: k.program(HAZE_FS), final: k.program(FINAL_FS),
    };
  }

  release() {
    this._freeTargets();
    if (!this.st) return;
    const gl = this.k.gl, st = this.st;
    for (const m of [st.hall, st.beam, st.spr]) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.buf); }
    gl.deleteTexture(st.noise);
    gl.deleteTexture(st.fine);
    gl.deleteTexture(st.wave);
    this.st = null;
  }

  _freeTargets() {
    if (!this.tg) return;
    const gl = this.k.gl, t = this.tg;
    for (const x of [t.refl, t.main, t.haze]) this.k.free(x);
    if (t.ms) {
      gl.deleteFramebuffer(t.ms.fbo);
      gl.deleteRenderbuffer(t.ms.c);
      gl.deleteRenderbuffer(t.ms.d);
    }
    this.tg = null;
  }

  _static() {
    if (this.st) return;
    const gl = this.k.gl;
    const mk = (attrs, stride, size, data) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data || size, data ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW);
      let off = 0;
      attrs.forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
        gl.vertexAttribDivisor(i, 1);
        off += n * 4;
      });
      gl.bindVertexArray(this.k.h.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return { vao, buf };
    };
    const mesh = (this.mesh ||= buildHall());      // kept on the CPU for a re-entry
    const hall = mk([4, 3, 3, 3], 52, 0, mesh);
    hall.n = mesh.length / 13;
    const noise = this._volume(this.noise ||= buildNoise());
    const wave = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, wave);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, WAVE_N, HIST, 0, gl.RED, gl.FLOAT, new Float32Array(WAVE_N * HIST));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.st = {
      hall, noise, wave, fine: null,
      beam: mk([4, 4, 4], 48, this.beams.byteLength),
      spr: mk([4, 4], 32, this.spr.byteLength),
    };
  }

  _volume({ N, out }) {
    const gl = this.k.gl, tex = gl.createTexture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, N, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, out);
    for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, e, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_3D, null);
    return tex;
  }

  // The finer volume is made on the CPU, 1.5 ms per frame, once needed.
  _fineNoise() {
    if (this.st.fine) return;
    const v = (this.noiseFine ||= noiseVolume(FINE, this.noise.grids));
    if (v.fill(1.5)) this.st.fine = this._volume(v);
  }

  _targets(WW, HH, q) {
    if (this.tg && this.tg.W === WW && this.tg.H === HH && this.tg.refl.n === q.refl && this.tg.haze.n === q.haze) return this.tg;
    this._freeTargets();
    const k = this.k, gl = k.gl;
    const s = n => [Math.max(2, Math.ceil(WW / n)), Math.max(2, Math.ceil(HH / n))];
    const t = { W: WW, H: HH, refl: k.target(...s(q.refl), { depth: true }), haze: k.target(...s(q.haze)) };
    t.refl.n = q.refl;
    t.haze.n = q.haze;
    // multisampled scene, resolved into `main`; plain target if unsupported
    const main = k.target(WW, HH);
    const fmt = main.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8;
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
    const n = Math.min(4, can && can.length ? can[0] : 0);
    if (n > 1) {
      const c = gl.createRenderbuffer(), d = gl.createRenderbuffer(), fbo = gl.createFramebuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, WW, HH);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, WW, HH);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) t.ms = { fbo, c, d, W: WW, H: HH };
      else { gl.deleteFramebuffer(fbo); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    if (t.ms) t.main = main;
    else { k.free(main); t.main = k.target(WW, HH, { depth: true }); }
    return (this.tg = t);
  }

  // ---- music ---------------------------------------------------------------
  _advance(audio, dt) {
    const h = audio.hear;
    const ease = (p, v, up, dn = up) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    this.time = (this.time + dt) % 8000;
    this.spin = (this.spin + dt * 0.45) % (TAU * 60);
    this.phase = (this.phase + dt * 0.3) % (TAU * 60);
    this.sweep = (this.sweep + dt * 0.4) % (TAU * 60);
    this.roll = (this.roll + dt * 0.5) % TAU;
    this.since += dt;
    this.sinceLook += dt;
    this.hold -= dt;

    // kick: a fold runs down the light, lands at the front edge and springs back
    if (h.kick) this.punch[this.punchAt++ % PUNCH] = { t: 0, a: 0.45 + 0.65 * h.kick };
    this.punch.forEach((q, i) => {
      const run = Math.min(1, q.t / 0.085), t = Math.max(0, q.t - 0.10);
      this.uPunch[i * 2] = 0.46 + 0.52 * run;
      this.uPunch[i * 2 + 1] = q.a * Math.min(1, 0.6 + q.t * 8) * Math.exp(-9 * t) * Math.cos(13 * t);
      q.t = Math.min(9, q.t + dt);
    });
    this.stage = ease(this.stage, h.kickEnv, 14);

    // bass line: how much the sheets bend, and into how many waves
    // (drums stir the low end too, so only what lasts counts)
    const b = Math.min(1, Math.max(0, (h.bass - 0.22) / 0.38)) * (1 - 0.7 * Math.max(h.snareEnv, h.kickEnv));
    this.bass = ease(this.bass, b * b * (3 - 2 * b), 11, 3.5);
    this.bassN = ease(this.bassN, lerp(0.9, 3.6, h.bassPitch), 9);

    // snare: every fixture cracks over to its next position
    this.snare = Math.max(h.snare, this.snare * Math.exp(-9 * dt));
    this.wide = Math.max(h.snare, this.wide * Math.exp(-11 * dt));
    if (h.snare && this.since > 0.2) { this.since = 0; this.step++; this.snapRate = 22; }
    else if (this.since > 2.6) { this.since = 0; this.step++; this.snapRate = 1.6; }   // a quiet room still moves

    // hi-hats: a new handful of glints
    if (h.hat) this.glints[this.glintAt % GLINTS] = { t: 0, a: 0.5 + 0.5 * h.hat, n: Math.round(34 + 46 * h.high), seed: ++this.glintAt };
    for (const g of this.glints) g.t = Math.min(9, g.t + dt);

    // melody: the line stands where the note is; without one it drifts
    this.tone = ease(this.tone, Math.max(0, h.tone - 0.22) / 0.78, 14, 5);
    if (h.note && this.tone > 0.12) { this.echo = 0.4 + 0.6 * h.note; this.echoSlope = this.slope; this.scan = 0; }
    this.echo = this.echo > 0.02 ? this.echo * Math.exp(-4 * dt) : 0;
    this.scan = this.echo ? 0 : ease(this.scan, 1, 0.8);
    this.pitch = ease(this.pitch, h.pitch, 12);
    const lead = Math.min(1, this.tone * 3);
    this.slope = ease(this.slope, lerp(-0.12 + 0.13 * Math.sin(this.sweep), lerp(-0.26, 0.07, h.pitch), lead), 0.8 + 11.2 * lead);

    // the scenery changes with the bars, or at once when the low end returns
    if (audio.beat && ++this.beats % 8 === 0) this.figure++;
    if (h.drop || (this.hold <= 0 && ((this.beats >= 16 && this.sinceLook > 5) || this.sinceLook > 30))) {
      this.beats = 0;
      this.sinceLook = 0;
      this.look = (this.look + 1) % 5;
      this.pal = (this.pal + 1) % PALETTES.length;
      this.cols = PALETTES[this.pal].map(c => [...c]);
      this.fade = 0;
    }
    if (h.drop) {
      this.fade = 0.5;
      this.hold = 8;
      this.opening = 0;
      this.punch[this.punchAt++ % PUNCH] = { t: 0, a: 1.4 };
    }
    this.opening = Math.min(1, this.opening + dt / 0.8);
    this.open = this.opening * this.opening * (3 - 2 * this.opening);
    if (this.step > 4800) { this.step -= 4800; this.snap -= 4800; }
    this.snap += (this.step - this.snap) * (1 - Math.exp(-this.snapRate * dt));
    this.fade = Math.min(1, this.fade + dt / 0.35);
    this._wave(audio, dt);
  }

  _wave(audio, dt) {
    const src = audio.wave, L = src.length, span = Math.floor(L / 2), cur = this.cur;
    // trigger on a rising zero crossing so the trace holds still
    let tr = 0, sum = 0;
    for (let i = 0; i < L; i += 8) sum += src[i];
    const mean = sum / Math.ceil(L / 8);
    for (let i = 8; i < L - span; i++) if (src[i - 6] < mean - 1 && src[i] <= mean && src[i + 6] > mean + 1) { tr = i; break; }
    const n = span / WAVE_N;
    let peak = 0;
    for (let i = 0; i < WAVE_N; i++) {
      const a = tr + Math.floor(i * n) - 5;
      let s = 0;
      for (let j = 0; j < 11; j++) s += src[Math.max(0, Math.min(L - 1, a + j))];
      const v = (s / 11 - mean) / 128;
      peak = Math.max(peak, Math.abs(v));
      cur[i] = v;
    }
    for (let n2 = 0; n2 < 2; n2++) {                 // round off corners the scanner could not follow
      let q = cur[0];
      for (let i = 1; i < WAVE_N - 1; i++) { const c = cur[i]; cur[i] = (q + 2 * c + cur[i + 1]) / 4; q = c; }
    }
    this.peak += (Math.max(peak, 0.12) - this.peak) * (1 - Math.exp(-(peak > this.peak ? 40 : 1.2) * dt));
    const gain = 0.9 / Math.max(this.peak, 0.12);
    const t = this.time, n0 = this.bassN, ph = this.roll, bass = this.bass;
    // a closed figure needs whole waves: blend between two neighbours
    const ring = this.look === 1 || this.look === 4, m0 = Math.floor(n0 * 1.5 + 0.5), m1 = n0 * 1.5 + 0.5 - m0, mm = m1 * m1 * (3 - 2 * m1);
    for (let i = 0; i < WAVE_N; i++) {
      const x = i / (WAVE_N - 1), e = Math.min(1, Math.min(x, 1 - x) * 12), win = e * e * (3 - 2 * e);
      const idle = 0.34 * Math.sin(x * 11 + t * 0.9) * Math.sin(x * 5 - t * 0.53) + 0.12 * Math.sin(x * 27 - t * 1.3);
      const fine = 0.18 * this.tone * Math.tanh(cur[i] * gain);         // the sound itself, as a texture
      const big = ring ? 0.9 * (Math.sin(TAU * m0 * x + ph) * (1 - mm) + Math.sin(TAU * (m0 + 1) * x + ph) * mm)
        : 1.25 * win * Math.sin(TAU * n0 * (x - 0.5) + ph);
      cur[i] = bass * big + (fine + idle * (1 - 0.8 * bass)) * win;
    }
    // write every 1/60 s row passed since the last frame
    const gl = this.k.gl, st = this.st;
    const from = Math.floor(this.head) + 1;
    this.head += Math.min(dt, 0.1) * 60;
    const to = Math.floor(this.head) + 1;
    if (st) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.wave);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      for (let r = from; r <= to; r++) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r % HIST, WAVE_N, 1, gl.RED, gl.FLOAT, cur);
    }
    if (this.head >= HIST * 64) this.head -= HIST * 64;
  }

  // ---- choreography --------------------------------------------------------
  _beam(o, d, c, I, w = 0.035) {
    if (this.nb >= MAX_BEAMS || I < 0.004) return;
    if (this.open < 1) {                                   // a drop: all of them meet, then fan out
      const q = norm([MEET[0] - o[0], MEET[1] - o[1], MEET[2] - o[2]]);
      d = norm(d).map((v, i) => lerp(q[i], v, this.open));
    }
    d = norm(d);
    I *= this.beamGain;
    let t = 200, wall = 0;
    const lim = [[-W, W], [0, H - 0.6], [Z0, Z1]];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-5) continue;
      const s = (lim[a][d[a] > 0 ? 1 : 0] - o[a]) / d[a];
      if (s > 0 && s < t) { t = s; wall = a * 2 + (d[a] > 0 ? 1 : 0); }
    }
    const e = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    this.beams.set([...o, I, ...e, w * (1 + (this.look === 2 ? 0.5 : 1.8) * this.snare), ...c, 0], this.nb++ * 12);
    if (e[2] > -4) this._sprite(e, 0.055 / Math.max(1, e[2] * 0.05), c, I * 0.5, 1);
    if (wall < 4) {
      const b = this.hits[wall];
      b[3] += I;
      for (let i = 0; i < 3; i++) { b[i] += e[i] * I; b[4 + i] += c[i] * I; }
    }
  }

  _sprite(p, size, c, I, kind) {
    if (this.ns >= MAX_SPR) return;
    this.spr.set([...p, size, c[0] * I, c[1] * I, c[2] * I, kind], this.ns++ * 8);
  }

  _lens(p, c, I) { this._sprite([p[0], p[1], p[2] - 0.05], 2.6 / Math.max(8, p[2]), c, I * (0.85 + 0.3 * this.snare), 0); }

  _choreo() {
    const { snap, spin, phase, sweep } = this;
    const [A, B, C] = this.cols;
    this.nb = this.ns = 0;
    this.hits = Array.from({ length: 4 }, () => new Float32Array(7));
    this.beamGain = 0.55 + (this.look === 2 ? 0.35 : 1) * this.snare;      // that look has twice the beams
    const f = this.fade * 0.94, wide = 0.20 * this.wide, sheets = [], step = Math.round(this.step);
    const S = (o) => sheets.push({ mode: 0, amp: 1, age: 26, a: 1, b: 1, ph: 0, gain: 1, rays: 40, flip: 0, swell: 0.4, c2: o.col, line: 1, ...o });
    const main = [0, 8.2, 40];
    const swing = Math.sin(snap * Math.PI / 2 + 0.6);      // four-step pendulum, snapped by the snare
    const flip = Math.cos(snap * Math.PI);                 // changes side every step
    const sway = Math.sin(phase * 0.5);                    // the sheets never snap
    const look = this.look;

    if (look === 0) {                                      // liquid sky
      S({ apex: main, cen: [0, 4.3 + 0.3 * sway, 8.2], R: [10.8, 0.8 * sway, 0], U: [0, 2.2, 0], col: A, c2: A, gain: 1.25 * f, rays: 46 });
      S({ apex: main, cen: [0, 8.6, 10.5], R: [11.6, -1.0 * sway, 0], U: [0, 1.7, 0], col: B, c2: C, gain: 1.0 * f, rays: 38, flip: 1 });
      for (const s of [-1, 1]) {
        const o = [s * 8.6, 1.4, 39.6];
        for (let i = 0; i < 11; i++) {
          const a = (i - 5) * (0.085 + wide * 0.2) + 0.26 * flip * s;
          this._beam(o, [-s * 0.42 + a, 0.20 + 0.10 * swing + 0.022 * Math.abs(i - 5), -1], B, 0.42 * f);
        }
        // and a low rake that skims the floor towards the viewer
        for (let i = 0; i < 7; i++) this._beam(o, [-s * (0.02 + i * (0.075 + wide * 0.16)) + 0.10 * flip, -0.045 - 0.006 * i, -1], i % 2 ? C : B, 0.40 * f);
        this._lens(o, B, 0.8);
      }
      this._lens(main, A, 1.6);
    } else if (look === 1) {                               // tunnel
      const cx = 1.2 * Math.sin(phase), cy = 5.0 + 0.6 * Math.cos(phase * 0.8);
      S({ mode: 1, apex: main, cen: [cx, cy, 9], R: [5.4, 0, 0], U: [0, 4.0, 0], amp: 0.26 + 0.29 * this.bass, ph: Math.PI / 2, col: A, c2: C, gain: 1.15 * f, rays: 36 });
      S({ mode: 1, apex: main, cen: [-cx * 0.6, cy + 0.6, 15], R: [2.9, 0, 0], U: [0, 2.9, 0], amp: 0.30 + 0.25 * this.bass, ph: Math.PI / 2, col: B, c2: B, gain: 1.0 * f, rays: 24, flip: 1 });
      const tw = 0.9 + 0.55 * swing;
      for (let i = 0; i < 24; i++) {                       // hyperboloid from the ring
        const a = (i / 24) * TAU + 0.0, b = a + tw;
        const o = [RING.x + Math.cos(a) * RING.r, RING.y + Math.sin(a) * RING.r, RING.z - 0.55];
        const e = [Math.cos(b) * 9.5, 6 + Math.sin(b) * 8.0, 4];
        const c = (i + step) % 2 ? B : C;
        this._beam(o, [e[0] - o[0], e[1] - o[1], e[2] - o[2]], c, 0.34 * f);
        this._lens(o, c, 0.32);
      }
      this._lens(main, A, 1.6);
    } else if (look === 2) {                               // fan array and curtain
      S({ apex: [0, 12.0, 21], cen: [0, 5.0, 7.0], R: [10.8, 0.5 * sway, 0], U: [0, 3.0, 0], swell: 0.62, col: A, c2: A, gain: 1.9 * f, rays: 52 });
      for (let i = 0; i < 7; i++) {
        const o = [(i - 3) * 2.6, 11.75, 19.6], x = i - 3;
        const odd = (i + step) % 2, c = i % 2 ? C : B;
        const til = 0.20 + 0.20 * Math.sin(snap * Math.PI / 2 + i * 0.9), spread = 0.085 + 0.035 * swing + wide * 0.25;
        const I = 0.48 * f * (odd ? 1 : 0.72);
        for (let j = 0; j < 9; j++) {
          const a = (j - 4) * spread + x * 0.05 * flip;
          this._beam(o, [Math.sin(a), -0.30 - til, -0.95 * Math.cos(a)], c, I * 0.8);
        }
        this._lens(o, c, 0.7);
      }
      for (const s of [-1, 1]) {
        const o = [s * 8.6, 1.4, 39.6];
        for (let j = 0; j < 7; j++) this._beam(o, [-s * (0.05 + j * (0.10 + wide * 0.16)), 0.30 + 0.12 * swing * s, -0.8], A, 0.4 * f);
        this._lens(o, A, 0.7);
      }
    } else if (look === 3) {                               // crossing waves
      const l = [-8.4, 11.2, 33.6], r = [8.4, 11.2, 33.6];
      const ty = 1.5 * sway;
      S({ apex: l, cen: [1.2, 4.6 + ty * 0.4, 8.6], R: [9.4, 1.6 + ty, 0.8], U: [-0.2, 2.0, 0], col: A, c2: A, gain: 1.15 * f, rays: 42 });
      S({ apex: r, cen: [-1.2, 5.8 - ty * 0.4, 10], R: [9.8, -1.6 - ty, -0.8], U: [0.2, 2.0, 0], col: B, c2: B, gain: 1.25 * f, rays: 42, flip: 1 });
      this._lens(l, A, 1.3);
      this._lens(r, B, 1.3);
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {   // zigzag lattice low over the floor
        const z = 9 + i * 4, o = [s * 7.9, 0.24, z];
        const c = (i + step) % 2 ? C : (s > 0 ? A : B);
        this._beam(o, [-s * (0.75 + 0.3 * flip + 2 * wide), 1.0, 0.10 * swing], c, 0.62 * f);
        this._lens([o[0], o[1], z], c, 0.30);
      }
    } else {                                               // Lissajous
      const k = this.figure % 3, ab = [[2, 3], [3, 4], [1, 2]][k];
      S({ mode: 1, apex: main, cen: [0, 6.4, 11], R: [7.4, 0, 0], U: [0, 4.2, 0], amp: 0.22 + 0.2 * this.bass, swell: 0.55, a: ab[0], b: ab[1], ph: spin * 1.1, col: A, c2: B, gain: 1.0 * f, rays: 60 });
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {   // colonnade of light, one band per pair
        const z = 9 + i * 4, o = [s * 7.9, 0.24, z], b = this.bands[i];
        for (const q of [-1, 0, 1]) this._beam(o, [q * (0.05 + 0.13 * b + 0.5 * wide) - s * 0.10 * swing, 1, 0.06 * flip], q ? B : C, 0.55 * f * (q ? 0.7 : 1));
        this._lens(o, B, 0.4);
      }
      this._lens(main, A, 1.6);
    }

    // the melody's line on the building; behind it the echo of the last note,
    // or in a pause a second scanner that sweeps the walls
    const a1 = Math.sin(sweep * 0.7 + 1.9), top = [0, 11.0, 37.5], p01 = Math.min(1, this.pitch * 1.2);
    const flat = (z) => { const n = norm([0, 1, z]); return { n, o: top, d: norm([0, n[2], -n[1]]), half: 1.15 }; };
    const lead = Math.min(1, this.tone * 1.4), n1 = norm([1, 0.35 * a1, 0.55 * a1]);
    const planes = [{ ...flat(this.slope), col: C.map((v, i) => lerp(v, A[i], p01)), g: 0.22 + 1.45 * lead, w: 0.05 * lead }];
    if (this.echo) planes.push({ ...flat(this.echoSlope), col: C, g: 0.9 * this.echo, w: 0.02 });
    else {
      let d = norm(cross(n1, norm(cross([0, -0.65, -1], n1))));
      if (d[2] > 0) d = d.map(v => -v);
      planes.push({ n: n1, o: [0, 13.6, 37.5], d, half: 0.55, col: B, g: 0.5 * this.scan, w: 0 });
    }
    for (const p of planes) {
      const side = cross(p.n, p.d);
      S({ mode: 2, apex: p.o, cen: p.o, R: p.d, U: side, amp: p.half, age: 60, col: p.col, c2: p.col, gain: 0.5 * f * Math.min(1, 0.4 + p.g), rays: 30, line: 0 });
    }
    this.planes = planes;
    this.planeFade = f;

    // hi-hats: pinpricks on walls and roof, the same few pixels at any distance
    for (const g of this.glints) {
      const I = 1.9 * g.a * f * Math.min(1, Math.max(0, 1 - g.t / 0.17) * 1.6);
      if (I <= 0) continue;
      for (let i = 0; i < g.n; i++) {
        const h = (k) => { const x = Math.sin(g.seed * 12.9898 + i * 78.233 + k * 37.719) * 43758.5453; return x - Math.floor(x); };
        const z = 8 + 22 * h(1), s = h(2) < 0.5 ? -1 : 1, e = h(3);
        const p = h(4) < 0.62 ? [s * 10.4, 2 + 8.5 * e, z] : [s * 6 * e, 14.4, z];
        this._sprite(p, 0.06 * z * (0.6 + 0.7 * h(5)), C.map(v => 0.45 * v + 0.55), I, 1);
      }
    }
    return sheets;
  }

  _lights(sheets, dt) {
    const L = [];
    for (let i = 0; i < 4; i++) {
      const b = this.hits[i], n = Math.max(b[3], 1e-3), g = 5 * Math.min(1, b[3] / 4) / n;
      const p = [b[0] / n, b[1] / n, b[2] / n];
      if (i === 0) p[0] += 2.5; if (i === 1) p[0] -= 2.5;
      if (i === 2) p[1] += 1.6; if (i === 3) p[1] -= 2.5;
      L.push([p, 3, [b[4] * g, b[5] * g, b[6] * g], b[3] > 0]);
    }
    const tr = sheets.filter(s => s.line);
    for (let i = 0; i < 2; i++) {
      const s = tr[i % tr.length], g = (tr.length > 1 ? 9 : 6) * s.gain;
      for (const x of [-0.72, 0.72]) {
        const c = tr.length > 1 || i === 0 ? s.col : s.c2;
        L.push([[s.cen[0] + s.R[0] * x, s.cen[1] + s.R[1] * x + (tr.length > 1 ? 0 : i * 2 - 1), s.cen[2] + 1 + i * 5], 4, c.map(v => v * g), true]);
      }
    }
    const s0 = tr[0];
    L.push([[s0.apex[0], s0.apex[1], s0.apex[2] - 1], 2, s0.col.map(v => v * 22 * s0.gain), true]);
    const [, B, C] = this.cols;
    L.push([[0, 3.5, 57], 9, B.map((v, i) => (v * 0.75 + C[i] * 0.25) * (66 + 34 * this.stage)), true]);
    // light moves quickly but never jumps, except on a cut
    const m = this.fade < 0.1 || this.sinceLook === 0 ? 1 : 1 - Math.exp(-12 * dt);
    L.forEach(([p, r, c, live], i) => {
      for (let j = 0; j < 3; j++) {
        if (live) this.lp[i * 4 + j] += (p[j] - this.lp[i * 4 + j]) * m;
        this.lc[i * 3 + j] += (c[j] - this.lc[i * 3 + j]) * m;
      }
      this.lp[i * 4 + 3] = r;
    });
  }

  _camera(asp) {
    const t = this.time, T = Math.min(1, this.sinceLook / 16);
    const v = [
      { p: [0, 1.9, -0.6], d: [0, 0.3, 0.9], a: [0, 6.0, 30] },
      { p: [-1.2, 3.2, 1], d: [2.0, 0.6, 1.5], a: [0, 6.6, 30] },
      { p: [3.6, 1.6, -3], d: [-2.4, 0.5, 1.5], a: [-0.6, 6.0, 26] },
      { p: [-3.4, 2.6, -2], d: [2.4, 0.8, 1.0], a: [0.8, 5.8, 28] },
      { p: [0.8, 2.2, -3], d: [-1.6, 0.8, 2.0], a: [0, 6.2, 30] },
    ][this.look];
    const p = v.p.map((x, i) => x + v.d[i] * T);
    p[0] += 0.35 * Math.sin(t * 0.31);
    p[1] += 0.18 * Math.sin(t * 0.23 + 1);
    const a = [v.a[0] + 0.7 * Math.sin(t * 0.19), v.a[1] + 0.4 * Math.sin(t * 0.27), v.a[2]];
    const F = norm([a[0] - p[0], a[1] - p[1], a[2] - p[2]]);
    const roll = 0.025 * Math.sin(t * 0.17);
    let R = norm(cross([Math.sin(roll), Math.cos(roll), 0], F));
    const U = cross(F, R);
    const fy = 0.62, fx = fy * asp, n = 0.2, f = 140;
    const dot = (q) => -(q[0] * p[0] + q[1] * p[1] + q[2] * p[2]);
    // clip = projection * view, forward along +F
    const z0 = (f + n) / (f - n), z1 = -2 * f * n / (f - n);
    const row = [
      [R[0] / fx, R[1] / fx, R[2] / fx, dot(R) / fx],
      [U[0] / fy, U[1] / fy, U[2] / fy, dot(U) / fy],
      [F[0] * z0, F[1] * z0, F[2] * z0, dot(F) * z0 + z1],
      [F[0], F[1], F[2], dot(F)],
    ];
    const col = (m) => { const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = m(r, c); return o; };
    return { p, R, U, F, fov: [fx, fy], vp: col((r, c) => row[r][c]), mirror: col((r, c) => (c === 1 ? -row[r][c] : row[r][c])) };
  }

  _use(p, u, target) {
    const gl = this.k.gl;
    this.k.use(p, u, target);
    if (p.u.uNoise) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_3D, (this.k.detail > 1 && this.st.fine) || this.st.noise);
      gl.uniform1i(p.u.uNoise.loc, 7);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  _scene(target, base, sheets, cam, mirror) {
    const k = this.k, gl = k.gl, { p, st } = this;
    const eye = mirror ? [cam.p[0], -cam.p[1], cam.p[2]] : cam.p;
    const u = { ...base, uEye: eye, uVP: mirror ? cam.mirror : cam.vp, uMirror: mirror ? 1 : 0, uPx: target.H / (2 * cam.fov[1]) };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    if (mirror) delete u.uRefl;
    this._use(p.hall, u, target);
    // the reflection must not sample itself: give it the haze instead
    if (mirror && p.hall.u.uRefl) { gl.bindTexture(gl.TEXTURE_2D, st.wave); gl.uniform1i(p.hall.u.uRefl.loc, 0); }
    gl.clearColor(0, 0, 0, 60 / 64);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(st.hall.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, st.hall.n - (mirror ? 1 : 0));
    // light only ever adds
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.bindVertexArray(k.h.vao);
    const q = TIERS[k.detail], base1 = TIERS[Math.min(1, k.detail)];
    for (const s of sheets) {
      // flat or blurred: a finer mesh gains nothing there
      let { cols, rows } = mirror || s.mode === 2 ? base1 : q;
      if (!k.detail && (mirror || s.mode === 2)) rows /= 2;
      const su = {
        ...u, uMode: s.mode, uApex: s.apex, uCen: s.cen, uR: s.R, uU: s.U, uPar: [s.amp, s.age, s.a, s.b], uPh: s.ph % TAU,
        uHead: this.head % HIST, uFlip: s.flip, uCol: s.col, uCol2: s.c2, uGain: s.gain, uRays: s.rays, uSpin: this.spin % TAU, uWave: st.wave, uPunch: this.uPunch, uSwell: s.swell, uLine: 0, uCols: cols, uRows: rows,
      };
      this._use(p.sheet, su, target);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, cols * 2, rows);
      if (s.line) {
        gl.uniform1f(p.sheet.u.uLine.loc, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, cols * 2);
      }
    }
    if (this.nb) {
      this._use(p.beam, u, target);
      gl.bindVertexArray(st.beam.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nb);
    }
    if (this.ns) {
      this._use(p.spr, u, target);
      gl.bindVertexArray(st.spr.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ns);
    }
    gl.bindVertexArray(k.h.vao);
    gl.disable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ZERO);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.clearColor(0, 0, 0, 0);
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    if (!k.ok || !k.ready(...Object.values(this.p))) {
      const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.6);
      g.addColorStop(0, '#0d1a2c');
      g.addColorStop(1, '#04060c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl, p = this.p;
    k.begin(w, h, BUDGET);
    const q = TIERS[k.detail];
    this._static();
    this._advance(audio, dt);
    for (let i = 0; i < 9; i++) {
      const v = audio.hear.bands[Math.round(i * 2.8)];
      this.bands[i] += (v - this.bands[i]) * (1 - Math.exp(-14 * dt));
    }
    const st = this.st, tg = this._targets(k.W, k.H, q);
    if (k.detail > 1) this._fineNoise();
    const sheets = this._choreo();
    this._lights(sheets, dt);
    const cam = this._camera(k.W / k.H);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.beam.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beams, 0, this.nb * 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.spr.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spr, 0, this.ns * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const [A, B] = this.cols, P = this.planes;
    const u = {
      uDetail: k.detail, uMarch: q.march, uLw: Math.max(1, k.H / Math.sqrt(Math.min(w * h, BUDGET) * k.H / k.W)),
      uTime: this.time, uTick: (this.snap * TAU / 4) % TAU, uLPos: this.lp, uLCol: this.lc, uColA: A, uColB: B, uRefl: tg.refl,
      uPlane: P.flatMap(q => [...q.n, q.w]), uPlaneO: P.flatMap(q => [...q.o, Math.cos(q.half)]),
      uPlaneD: P.flatMap(q => [...q.d, q.g * this.planeFade]), uPlaneC: P.flatMap(q => q.col),
    };
    this._scene(tg.refl, u, sheets, cam, true);
    gl.bindTexture(gl.TEXTURE_2D, tg.refl.tex);
    if (k.detail > 1) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, k.detail > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    this._scene(tg.ms || tg.main, u, sheets, cam, false);
    if (tg.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg.ms.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tg.main.fbo);
      gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    this._use(p.haze, { ...u, uEye: cam.p, uRight: cam.R, uUpV: cam.U, uFwd: cam.F, uFov: cam.fov }, tg.haze);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, null);
    gl.activeTexture(gl.TEXTURE0);
    k.pass(p.final, { ...u, uTex: tg.main, uHaze: tg.haze, uExp: 0.9 }, null);
    k.blit(ctx, w, h);
  }
}
