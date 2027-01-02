/**
 * The Deep: a humpback whale drifts through an ocean trench, among glowing
 * jellyfish, far below the last daylight.
 *
 *   kick    a pressure wave bursts through the water: a lens of bent light that
 *           shoves jellyfish, weed and plankton aside, makes the plankton flare
 *           as it passes and every bell it meets clench
 *   bass    each note is a heave of the swell: whale, weed, shoal and drifting
 *           snow surge together, the whale's back flexes, shafts of light
 *           brighten and lean, and the picture sways and rumbles
 *   snare   the shoal of silver fish turns as one and flashes
 *   hats    small bursts of golden plankton close to the lens
 *   melody  a jellyfish lights from within, its place and colour set by the
 *           height of the note, and lights the whale and the water round it
 *   drop    the whale rises out of the dark past the lens, and everything that
 *           can glow lights up in its wake
 */
import { GLKit } from '../lib/glhost.js?v=17';
import { PHONE } from '../lib/stage.js?v=17';

const TAU = Math.PI * 2, PI = Math.PI, BUDGET = 1.5e6;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const WAVES = 6, JELLIES = PHONE ? 11 : 17, LAMPS = 6, FISH = PHONE ? 170 : 340, SNOW = PHONE ? 1500 : 3800, SPARKS = 180, SHOT = 9.6;
const L = 14, CW = 34;                     // length of the whale, speed of the wave (metres, metres a second)

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
const CAMERA = `uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uTan, uShift;
vec4 project(vec3 P) { vec3 d = P - uCam; float z = dot(d, uFwd); vec4 q = vec4(dot(d, uRight) / uTan.x, dot(d, uUp) / uTan.y, z * 1.0015 - 0.3, z); q.xy += uShift * z; return q; }`;
// the pressure waves push what they pass, and the swell carries everything
const PUSH = `uniform vec4 uWv[${WAVES}]; uniform float uWs[${WAVES}]; uniform vec3 uSwell;
vec3 shove(vec3 p) {
  vec3 s = vec3(0);
  for (int i = 0; i < ${WAVES}; i++) { vec3 q = p - uWv[i].xyz; float d = length(q) + 0.05, t = uWv[i].w - max(0.0, d - 1.5) / ${CW}.0; if (t > 0.0) s += q / d * uWs[i] * (exp(-t * 3.2) - exp(-t * 28.0)) * 1.7 / (1.0 + d * 0.07); }
  return s;
}
float flare(vec3 p) { float f = 0.0; for (int i = 0; i < ${WAVES}; i++) { float d = distance(p, uWv[i].xyz), r = 1.5 + uWv[i].w * ${CW}.0, x = d - r; f += uWs[i] * exp(-x * x / (x > 0.0 ? 0.10 : 2.2)) * exp(-r * 0.055); } return f; }`;
// the water: what it gives off in each direction, and what it takes away
const WATER = `uniform float uTime, uBass, uGain; uniform sampler2D uNoise; uniform vec3 uLd;
vec3 lin(vec3 d) {
  float u = d.y; vec3 c = mix(vec3(0.0006, 0.0026, 0.0080), vec3(0.0022, 0.0165, 0.0400), smoothstep(-0.80, 0.35, u));
  float s = max(dot(d, -uLd), 0.0); c += vec3(0.008, 0.075, 0.135) * pow(max(u, 0.0), 2.0) * 0.75 + vec3(0.045, 0.24, 0.32) * pow(s, 9.0) * 0.30;
  return c * uGain;
}
vec3 murk(vec3 c, vec3 d, float t) { return c * exp(-t * vec3(0.064, 0.026, 0.023)) + lin(d) * (1.0 - exp(-t * 0.034)); }
// daylight broken up by the waves far above
float shaft(vec3 p) {
  vec2 q = p.xz - uLd.xz / uLd.y * p.y; float a = texture(uNoise, q * 0.0105 + vec2(uTime * 0.0022, 0.0)).x, b = texture(uNoise, q * 0.027 - vec2(0.0, uTime * 0.0050)).z;
  return 0.10 + 1.9 * smoothstep(0.47, 0.74, a * 0.58 + b * 0.46);
}`;
const LIGHT = `uniform vec3 uLr, uLu, uLo; uniform sampler2DShadow uShadow; uniform vec4 uLp[${LAMPS}]; uniform vec3 uLc[${LAMPS}];
vec3 toLight(vec3 p) { p -= uLo; return vec3(dot(p, uLr) / 9.5, dot(p, uLu) / 9.5, dot(p, uLd) / 60.0) * 0.5 + 0.5; }`;
const SHADE = `
float shade(vec3 P, vec3 N, float w) {
  vec3 s = toLight(P + N * 0.06); s.z -= 0.0009; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.495 || s.z > 0.999) return 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, r0 = w;
  float v = 0.0; for (int i = 0; i < 8; i++) { float f = float(i), r = sqrt((f + 0.5) / 8.0) * r0; v += texture(uShadow, s + vec3(cos(a + f * 2.4) * r, sin(a + f * 2.4) * r, 0.0)); }
  return v / 8.0;
}
vec3 lamps(vec3 P, vec3 N, vec3 V, float wet) {
  vec3 c = vec3(0); for (int i = 0; i < ${LAMPS}; i++) { vec3 q = uLp[i].xyz - P; float d = dot(q, q); q *= inversesqrt(d); c += uLc[i] * uLp[i].w * (max(dot(N, q) * 0.75 + 0.25, 0.0) + wet * pow(max(dot(N, normalize(q - V)), 0.0), 40.0)) * 7.0 / (3.0 + d); } return c;
}`;

const BODY = (rad, mouth) => `
// the whale's own numbers
const float RAD[21] = float[21](${rad.map((x) => x.toFixed(4)).join(', ')});
float girth(float s) { float q = clamp(s, 0.0, 1.0) * 20.0; int i = int(min(q, 19.0)); return mix(RAD[i], RAD[i + 1], smoothstep(0.0, 1.0, q - float(i))); }
float mouthLine(float s) { ${mouth} }`;
const WHALE_VERT = (shadow) => `${HEAD}${ROOT_GLSL}layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aL; layout(location = 3) in vec3 aM;
${shadow ? 'uniform vec3 uLd;' : ''}${shadow ? LIGHT : CAMERA}
uniform mat3 uWm, uFl[2]; uniform vec3 uWo, uArc; uniform vec4 uStroke; uniform vec2 uFlex; out vec3 vP, vN, vR; out vec2 vL; flat out vec2 vM; out float vK;
// the spine: waves of the tail, from the shoulders back. uStroke: phase, size, heave, side bend
vec3 spine(float x) { float s = clamp(0.5 - x / ${L}.0, 0.0, 1.05), q = max(s - 0.26, 0.0), a = 0.010 + 0.32 * q * q; float hd = max(0.30 - s, 0.0); return vec3(0.0, ${L}.0 * (uStroke.y * a * sin(uStroke.x - 3.0 * q) + uStroke.z * (0.30 * q * q - 0.02) + uArc.x * (s - 0.38) * (s - 0.38) + uArc.y * hd * hd), ${L}.0 * (uStroke.w * (s - 0.4) * (s - 0.4) + uArc.z * hd * hd)); }
void main() {
  vec3 p = aP, n = aN; float part = aM.x;
  if (part > 0.5 && part < 2.5) {            // flippers: they grow out of the flank, turn at the shoulder and bend towards the tip
    int k = part < 1.5 ? 0 : 1; float sd = k == 0 ? 1.0 : -1.0; vec3 o = FO * vec3(1, 1, sd), z = FZ * vec3(1, 1, sd); float t = dot(p - o, z) / 4.5, w = smoothstep(0.09, 0.32, t);
    vec3 q = o + uFl[k] * (p - o), m = uFl[k] * n; p = mix(p, q, w); n = normalize(mix(n, m, w)); t = max(t - 0.1, 0.0); p.y += uFlex.x * t * t; n = normalize(n - z * n.y * uFlex.x * t * 0.42);
  } else if (part > 2.5) {                   // flukes: pitched against the stroke, tips trailing
    float t = abs(p.z) / 2.4, a = uFlex.y * 0.55, c = cos(a), s = sin(a); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
    p.y += uFlex.y * 0.50 * t * t; n = normalize(n - vec3(0, 0, sign(p.z)) * n.y * uFlex.y * t * 0.42); p.x += ${(-L * 0.47).toFixed(3)};
  }
  { float tw = uStroke.w * 1.6 * (p.x / 7.0) * (1.0 - 0.5 * step(0.0, p.x)), c = cos(tw), s = sin(tw); p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z); n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z); }
  vR = aP; vec3 a = spine(p.x), b = spine(p.x + 0.1); vec2 g = (b.yz - a.yz) * 10.0; vec3 f = normalize(vec3(1.0, g)), u = normalize(vec3(-f.y, f.x, 0.0)), r = cross(f, u);
  p = vec3(p.x, a.yz) + u * p.y + r * p.z; n = f * n.x + u * n.y + r * n.z;
  vP = uWm * p + uWo; vN = uWm * n; vL = aL; vM = aM.xy; vK = aM.z;
  ${shadow ? 'gl_Position = vec4(toLight(vP) * 2.0 - 1.0, 1.0);' : 'gl_Position = project(vP);'}
}`;
const WHALE_FRAG = () => `${HEAD}${ROOT_GLSL}${WATER}${LIGHT}${SHADE}
in vec3 vP, vN, vR; in vec2 vL; flat in vec2 vM; in float vK; out vec4 o; uniform vec3 uCam; uniform sampler2D uSkin, uCaus; uniform mat3 uWm; uniform vec2 uSkinPx; uniform float uFill;
void main() {
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) > 0.15) N = -N; int part = int(vM.x + 0.5), m = int(vM.y + 0.5);
  vec3 dx = dFdx(vP), dy = dFdy(vP); vec2 ux = dFdx(vL), uy = dFdy(vL);
  vec3 al; float wet = 1.0, hole = 1.0; vec3 base = N;
  if (m == 1) {                              // the eye
    float r = length(vL); al = mix(vec3(0.004, 0.005, 0.006), vec3(0.020, 0.015, 0.012), smoothstep(0.30, 0.42, r)) * (1.0 - 0.7 * smoothstep(0.55, 0.75, r)); al *= 0.7 + 0.6 * texture(uNoise, vec2(atan(vL.y, vL.x) * 0.64, r * 0.3)).y; wet = 7.0;
  } else if (m == 2) {                       // barnacles: chalky, ribbed, dark in the middle
    al = mix(vec3(0.33, 0.345, 0.33), vec3(0.10, 0.10, 0.095), vL.x) * (0.45 + 0.85 * texture(uNoise, vR.xy * 2.3 + vR.z).y) * (0.7 + 0.6 * texture(uNoise, vR.xz * 0.9).x); wet = 0.10; hole = vK;
  } else {
    vec4 k; vec2 uv = vL, fq = vL; if (part == 1 || part == 2) { vec3 e = vec3(vR.xy, abs(vR.z)) - FO; fq = vec2(dot(e, FZ) + (part == 1 ? 0.0 : 11.0), 3.5 - dot(e, cross(FY, FZ))); } // a flipper carries the skin's own coordinates, so that its root matches the flank
    vec3 fine = texture(uNoise, part == 0 ? vL * vec2(21.0, 9.0) : fq * vec2(1.5, 1.4)).xyz; float j = 0.0;
    if (part == 1 || part == 2) { j = smoothstep(0.10, 0.34, vK + 0.10 * (texture(uNoise, fq * 0.31).x - 0.5)); }
    if (part == 0 || j < 1.0 && part < 3) {
      k = textureGrad(uSkin, uv, ux, uy); vec2 st = uSkinPx; float hx = textureGrad(uSkin, uv + vec2(st.x, 0), ux, uy).w - textureGrad(uSkin, uv - vec2(st.x, 0), ux, uy).w, hy = textureGrad(uSkin, uv + vec2(0, st.y), ux, uy).w - textureGrad(uSkin, uv - vec2(0, st.y), ux, uy).w;
      // surface gradient from the two texture directions
      vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1); vec3 tu = (r1 * ux.x + r2 * uy.x), tv = (r1 * ux.y + r2 * uy.y); float id = 1.0 / max(abs(det), 1e-9) * sign(det);
      N = normalize(N - (tu * hx / (2.0 * st.x) + tv * hy / (2.0 * st.y)) * id * 0.20 * (1.0 - j));
      al = k.rgb; base = al;
    }
    if (part > 0) {                                 // flippers and flukes: black above, white with dark blotches below
      vec2 q = fq; vec4 a = texture(uNoise, q * vec2(0.13, 0.11) + 0.3), b = texture(uNoise, q * vec2(0.9, 0.35)); float edge = vK;
      float yl = part > 2 ? vR.y : dot(vec3(vR.xy, abs(vR.z)) - FO, FY), under = smoothstep(-0.10, 0.35, -yl / max(0.02, abs(yl) + 0.02)), w = smoothstep(0.38, 0.56, a.x + 0.35 * (a.z - 0.5) + (part > 2 ? 0.10 - 0.55 * smoothstep(0.55, 1.0, edge) : 0.16 - 0.35 * smoothstep(0.75, 1.0, edge)));
      if (part < 3) w = max(w * under, smoothstep(0.52, 0.66, a.w + 0.1 * b.x) * 0.55 * (1.0 - under)); else w *= under;
      al = mix(vec3(0.030, 0.038, 0.046), vec3(0.30, 0.325, 0.33), w) * (0.55 + 0.9 * b.x); vec4 e = texture(uNoise, q.yx * vec2(0.31, 0.37)); al = mix(al, al * 0.35, smoothstep(0.54, 0.64, e.z) * 0.8 * w); al = mix(al, vec3(0.20), 0.5 * smoothstep(0.62, 0.68, e.z) * (1.0 - w));
      vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1), h = b.x * 0.06 + texture(uNoise, q * vec2(0.55, 0.45)).x * 0.05; N = normalize(N - (r1 * dFdx(h) + r2 * dFdy(h)) / max(abs(det), 1e-9) * sign(det) * 0.5);
    }
    if (part == 1 || part == 2) al = mix(base, al, j);
    al *= 0.82 + 0.36 * fine.x; hole = part == 0 ? vK : 1.0;
    if (part == 1 || part == 2) { float s = 0.5 - vR.x / ${L}.0, a = min(vL.y, 1.0 - vL.y) * 6.28318; hole = mix(ARMPIT, 1.0, j); }
  }
  float sh = shade(vP, normalize(vN), 0.0030), sun = shaft(vP) * sh;
  vec2 q = vP.xz - uLd.xz / uLd.y * vP.y; float ca = min(texture(uCaus, q * 0.19 + uTime * 0.013).r, texture(uCaus, q.yx * 0.16 - uTime * 0.017).r); ca = 0.45 + 3.4 * ca;
  float nl = dot(N, -uLd), up = N.y * 0.5 + 0.5, F = 0.02 + 0.98 * pow(1.0 - max(dot(N, -V), 0.0), 5.0);
  vec3 key = vec3(0.56, 0.95, 1.0) * uGain;
  vec3 c = al * key * (max(nl * 0.84 + 0.16, 0.0) * sun * ca * 1.35);
  c += al * mix(vec3(0.010, 0.050, 0.085), vec3(0.10, 0.42, 0.55), up * up) * uGain * 1.05 * hole;
  c += al * lamps(vP, N, V, 0.35 * wet) * hole;
  vec3 H = normalize(-uLd - V), R = reflect(V, N); c += key * sun * wet * (0.05 * pow(max(dot(N, H), 0.0), 18.0) + 0.08 * pow(max(dot(N, H), 0.0), 90.0)) * ca;
  F = 0.02 + 0.98 * pow(1.0 - max(dot(normalize(vN), -V), 0.0), 5.0); c += al * vec3(0.10, 0.30, 0.38) * uGain * (0.25 + 0.75 * max(dot(N, -V), 0.0)) * uFill * hole;
  c += lin(R) * F * wet * 0.6 * hole + vec3(0.06, 0.34, 0.44) * uGain * pow(1.0 - max(dot(N, -V), 0.0), 3.0) * max(N.y + 0.25, 0.0) * 0.5 * min(1.0, al.g * 16.0);
  if (m == 1) { c += vec3(0.75, 0.95, 1.0) * smoothstep(0.985, 0.996, dot(R, normalize(vec3(0.2, 0.93, 0.1) - V * 0.55))) * 1.1; }
  o = vec4(murk(c, V, dist), dist);
}`;
// skin, painted once: rgb colour, a height in metres x 20
const SKIN_FRAG = (rad, mouth, crowd) => `${HEAD}in vec2 vUv; out vec4 o;${BODY(rad, mouth)}
const vec4 CROWD[${crowd.length}] = vec4[${crowd.length}](${crowd.map((c) => `vec4(${c.slice(0, 4).map((v) => v.toFixed(4)).join(', ')})`).join(', ')});
float h1(vec3 p) { uvec3 q = uvec3(ivec3(p) + 4096); uint x = q.x * 1597334673u ^ q.y * 3812015801u ^ q.z * 2798796415u; x = (x ^ (x >> 15u)) * 2246822519u; x ^= x >> 13u; return float(x & 0xffffffu) / 16777215.0; }
float n3(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float fb(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n3(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
vec4 rnd(float i) { return vec4(h1(vec3(i, 1, 7)), h1(vec3(i, 5, 3)), h1(vec3(i, 9, 2)), h1(vec3(i, 4, 11))); }
void main() {
  float s = vUv.x, th = vUv.y * 6.28318, a = th < 3.14159 ? th : 6.28318 - th, side = th < 3.14159 ? 1.0 : -1.0, R = girth(s), x = s * ${L}.0;
  vec3 p = vec3(x, cos(th) * R, sin(th) * R); vec2 q = vec2(x, a * R);
  float big = fb(p * 0.55 + 3.0), mid = fb(p * 2.2), fin = fb(p * 9.0), tiny = fb(p * 30.0);
  float H = 0.0, belly = a + 0.16 * (big - 0.5) * 3.0;
  vec3 dark = mix(vec3(0.030, 0.038, 0.048), vec3(0.078, 0.088, 0.098), smoothstep(0.32, 0.72, mid * 0.6 + big * 0.5)), al = dark;
  // pale belly, breaking up into blotches along its edge
  float w = smoothstep(2.20, 2.62, belly + 0.9 * (mid - 0.5) + 0.25 * (fin - 0.5)) * (1.0 - 0.75 * smoothstep(0.55, 0.72, s));
  float blot = smoothstep(0.50, 0.60, fb(p * 1.15 + 11.0) * 0.75 + 0.25 * fin); al = mix(al, mix(vec3(0.40, 0.42, 0.41), vec3(0.085, 0.095, 0.10), blot * 0.85) * (0.60 + 0.70 * mid), w * 0.92);
  // throat grooves, from the chin to the navel
  float gst = mix(mouthLine(s) + 0.46, 2.06, smoothstep(0.13, 0.25, s)) + 0.10 * (n3(vec3(x * 0.8, 3, side)) - 0.5), gm = smoothstep(gst - 0.03, gst + 0.12, a) * smoothstep(0.016, 0.06, s) * (1.0 - smoothstep(0.50, 0.60, s - 0.03 * smoothstep(2.3, 3.0, a)));
  float gn = mix(7.6, 9.4, smoothstep(0.05, 0.30, s)), ga = a * 8.6 + 1.9 * (n3(vec3(a * 3.1, 5, side)) - 0.5), gw = ga + 1.5 * (fb(vec3(x * 0.30, a * 1.3, side)) - 0.5) + 0.22 * (mid - 0.5), g = abs(fract(gw) - 0.5) * 2.0, id = floor(gw + 0.5), ac = a, hr = h1(vec3(id, 3, side + 2.0)), hq = h1(vec3(id, 8, side + 5.0));
  float tp = smoothstep(gst - 0.02, gst + 0.20, ac) * smoothstep(0.0, 0.13, 0.36 + 0.20 * hr + 0.05 * smoothstep(2.2, 3.0, a) - s) * smoothstep(-0.01, 0.05, s - 0.06 * hq * hq), dp = (0.40 + 0.75 * hq) * tp; tp *= 0.75 + 0.5 * hr;
  float cut = smoothstep(1.0 - 0.34 * tp, 1.0 - 0.06 * tp, g + 0.10 * (fin - 0.5)) * step(0.02, tp);
  H += gm * (-0.055 * dp * g * g - 0.030 * dp * cut); al = mix(al, al * vec3(0.30, 0.25, 0.25), gm * cut * (0.45 + 0.55 * hq)); al *= 1.0 + gm * 0.14 * (1.0 - g) * dp;
  // folds: along the flank, tighter round the tail stock and behind the flipper
  float fold = sin(x * 9.0 + 7.0 * big + 3.0 * mid + a * 1.5), ft = smoothstep(0.60, 0.95, s) * 0.9 + 0.22 * smoothstep(0.24, 0.34, s) + 0.5 * exp(-pow((s - 0.345) / 0.03, 2.0)) * smoothstep(1.2, 1.9, a);
  H += 0.008 * fold * ft * (1.0 - gm); H += 0.045 * (mid - 0.5) + 0.006 * (fin - 0.5) + 0.0035 * (tiny - 0.5) - 0.0011 * smoothstep(0.07, 0.0, abs(fb(vec3(p.x * 9.0, p.yz * 19.0)) - 0.5));
  al *= 0.80 + 0.42 * fin; al *= 0.90 + 0.22 * tiny;
  // mouth: a dark seam between the jaws
  float ml = (a - mouthLine(s)) * R, hm = smoothstep(0.004, 0.030, s) * (1.0 - smoothstep(0.205, 0.2325, s)); float ms = (mouthLine(s + 0.002) - mouthLine(s - 0.002)) * R / (0.004 * ${L}.0); ml /= sqrt(1.0 + ms * ms); ml += 0.03 * (mid - 0.5); float mk = smoothstep(0.235, 0.15, s); hm *= 0.35 + 0.65 * mk;
  H -= 0.060 * hm * exp(-ml * ml / 0.0016); al = mix(al, vec3(0.006, 0.006, 0.008), hm * exp(-pow(ml - 0.01, 2.0) / mix(0.0004, 0.0018, mk)) * 0.95); al *= 1.0 - 0.60 * hm * mk * exp(-pow(ml - 0.07, 2.0) / 0.009);
  // the corner of the mouth runs out in soft folds
  { vec2 c = q - vec2(0.226 * ${L}.0, mouthLine(0.226) * R); float r = length(c * vec2(1.3, 0.8)), an = atan(c.y, c.x); H += 0.007 * sin(an * 5.0 + 3.0 * mid) * smoothstep(0.42, 0.08, r) * smoothstep(0.02, 0.09, r); } al = mix(al, al * 1.35, hm * exp(-pow((ml - 0.12) / 0.06, 2.0)) * 0.5);
  // folds round the eye
  vec2 eq = (q - vec2(0.2585 * ${L}.0, 1.735 * girth(0.2585))) * vec2(0.75, 1.15); float er = length(eq);
  for (int i = 0; i < 6; i++) { float f = float(i), up = i < 4 ? -1.0 : 1.0, lv = i < 4 ? f : f - 4.0, y0 = up * (0.095 + 0.050 * lv + 0.012 * lv * lv), cx = 0.04 * sin(f * 2.3), ln = 0.15 + 0.045 * lv, u = (eq.x - cx) / ln, y = eq.y - y0 * (1.0 - 0.55 * u * u) + 0.020 * (fin - 0.5); float l = exp(-y * y / 0.00010) * smoothstep(1.25, 0.3, abs(u)) * smoothstep(0.25, 0.5, mid + 0.2); H -= 0.011 * l * (1.0 - 0.13 * f); H += 0.007 * exp(-pow(y + up * 0.018, 2.0) / 0.00025) * smoothstep(1.2, 0.3, abs(u)); al *= 1.0 - 0.45 * l; }
  // blowholes
  vec2 bq = vec2(x - 0.185 * ${L}.0, a * R); float bh = length(vec2(bq.x * 0.42, bq.y - 0.09 - 0.10 * bq.x)); H += 0.05 * smoothstep(0.20, 0.10, bh) - 0.14 * smoothstep(0.060, 0.022, bh); al *= 1.0 - 0.85 * smoothstep(0.06, 0.03, bh);
  // scars: long scratches, rakes of teeth, rings left by barnacles
  vec2 f2 = vec2(x, th * R);
  for (int i = 0; i < 70; i++) {
    vec4 r = rnd(float(i) + 20.0); vec2 c = vec2(mix(0.5, 13.0, r.x), r.y * 6.28318 * R); float an = (r.z - 0.5) * 1.5, ln = mix(0.2, 1.3, r.w * r.w); vec2 d = f2 - c; d.y += 0.15 * d.x * d.x * (r.w - 0.5); vec2 e = vec2(cos(an) * d.x + sin(an) * d.y, -sin(an) * d.x + cos(an) * d.y);
    if (i % 7 == 0) { float k = clamp(floor(e.y / 0.055 + 0.5), -3.0, 3.0); e.y -= k * 0.055; }
    e.y += 0.05 * (mid - 0.5) + 0.03 * (fin - 0.5); float b = smoothstep(0.013, 0.002, abs(e.y) * (1.0 + abs(e.x) / ln)) * smoothstep(ln, ln * 0.55, abs(e.x) + 0.3 * (fin - 0.4)) * smoothstep(0.30, 0.46, tiny); al = mix(al, vec3(0.26, 0.285, 0.29), b * (0.15 + 0.55 * r.z * r.z)); H -= 0.004 * b;
  }
  for (int i = 0; i < 90; i++) {
    vec4 r = rnd(float(i) + 200.0); float sx = r.w > 0.45 ? r.x * r.x * 0.30 : r.x; vec2 c = vec2(sx * ${L}.0, r.y * 6.28318 * R); float rr = mix(0.016, 0.060, r.z * r.z * r.z), d = length(f2 - c) + 0.035 * (mid - 0.5) + 0.03 * (fin - 0.5); float ri = smoothstep(0.014, 0.002, abs(d - rr)) * smoothstep(0.36, 0.56, tiny + 0.2 * (fin - 0.5));
    al = mix(al, vec3(0.24, 0.26, 0.255), ri * 0.5 + 0.28 * smoothstep(rr, rr * 0.5, d)); H -= 0.006 * smoothstep(rr, rr * 0.7, d);
  }
  // crusts where the barnacles sit
  for (int i = 0; i < ${crowd.length}; i++) { vec4 c = CROWD[i]; float ca = c.y < 0.0 ? 6.28318 + c.y : c.y, d = length(vec2(x - c.x * ${L}.0, (th - ca) * R)) / (c.z * ${L}.0); float k = smoothstep(0.55, 0.15, d * 0.62 + 1.1 * (mid - 0.5) + 0.9 * (fin - 0.5)); al = mix(al, vec3(0.25, 0.265, 0.25) * (0.35 + 1.2 * tiny), k * 0.75); H += k * 0.030 * (tiny - 0.35); }
  al = mix(al, vec3(0.20, 0.19, 0.145), 0.5 * smoothstep(0.62, 0.78, fb(p * 1.3 + 40.0)) * smoothstep(0.35, 0.6, fin)); // a film of algae
  o = vec4(al, H * 4.0);
}`;
const CAUS_FRAG = `${HEAD}in vec2 vUv; out vec4 o;
void main() { vec2 p = mod(vUv * 6.28318, 6.28318) - 250.0, i = p; float c = 1.0; for (int n = 0; n < 5; n++) { float t = 1.7 * (1.0 - 3.5 / float(n + 1)); i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005))); } c = 1.17 - pow(c / 5.0, 1.4); o = vec4(clamp(pow(abs(c), 8.0), 0.0, 1.0)); }`;

const ROCK_VERT = `${HEAD}layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aL; layout(location = 3) in vec3 aM;
${CAMERA}${PUSH} uniform float uTime; out vec3 vP, vN; out vec2 vL; flat out float vM; out float vK;
void main() { vP = aP; vN = aN; vL = aL; vM = aM.x; vK = aM.z; float h = aM.y;
  if (h > 0.0) { float w = h * h / (h + 1.6); vec3 s = vec3(sin(uTime * 0.7 + aP.x * 0.35 + h * 0.5), 0.0, cos(uTime * 0.55 + aP.z * 0.4 + h * 0.45)) * 0.16 + uSwell * 0.32 + shove(aP) * 0.9; s *= w; vP += s; vP.y -= dot(s, s) / (2.0 * h + 0.5); }
  gl_Position = project(vP); }`;
const ROCK_FRAG = `${HEAD}${WATER}${LIGHT}${SHADE}
in vec3 vP, vN; in vec2 vL; flat in float vM; in float vK; out vec4 o; uniform vec3 uCam; uniform sampler2D uCaus;
vec4 tri(vec3 p, vec3 w) { return texture(uNoise, p.zy) * w.x + texture(uNoise, p.xz) * w.y + texture(uNoise, p.xy) * w.z; }
void main() {
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N = normalize(vN); int m = int(vM + 0.5); vec3 al; float hole = vK, thru = 0.0;
  if (m == 0) {
    vec3 w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vP; q.y *= 1.7; q.y += 0.06 * vP.x;
    vec4 a = tri(q * 0.045, w), b = tri(q * 0.16, w), c = tri(q * 0.7, w);
    float h = a.x * 2.2 + b.x * 0.75 + c.x * 0.14; vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1); N = normalize(N - (r1 * dFdx(h) + r2 * dFdy(h)) / max(abs(det), 1e-9) * sign(det) * 0.9);
    float bed = texture(uNoise, vec2(vP.y * 0.055 + a.x * 0.10, 0.37)).x; al = mix(vec3(0.050, 0.056, 0.062), vec3(0.155, 0.140, 0.120), smoothstep(0.35, 0.65, bed)) * (0.45 + 1.1 * b.x);
    float crust = smoothstep(0.52, 0.66, a.z * 0.5 + b.w * 0.55); vec3 cc = mix(vec3(0.24, 0.055, 0.075), vec3(0.30, 0.16, 0.05), smoothstep(0.4, 0.6, a.w)); cc = mix(cc, vec3(0.10, 0.17, 0.13), smoothstep(0.50, 0.62, b.y)); al = mix(al, cc * (0.5 + c.x), crust * 0.75);
    float silt = smoothstep(0.50, 0.86, vN.y + 0.35 * (b.x - 0.5)); al = mix(al, vec3(0.125, 0.13, 0.12) * (0.55 + 0.7 * b.x), silt); N = normalize(mix(N, normalize(vN), silt * 0.6)); hole *= mix(0.35 + 1.1 * smoothstep(0.30, 0.55, b.x), 1.0, silt);
  } else if (m == 1) { al = mix(vec3(0.30, 0.050, 0.110), vec3(0.42, 0.22, 0.10), vL.y) * (0.5 + 0.9 * texture(uNoise, vP.xy * 0.7).x); if (dot(N, V) > 0.0) N = -N; thru = 0.5; }
  else if (m == 2) { al = mix(vec3(0.42, 0.20, 0.06), vec3(0.30, 0.12, 0.28), vL.y) * (0.45 + 0.9 * texture(uNoise, vec2(vL.x * 3.0, vP.y * 0.25)).y); al *= 0.75 + 0.25 * cos(vL.x * 6.283 * 9.0); }
  else { al = mix(vec3(0.050, 0.075, 0.030), vec3(0.16, 0.17, 0.060), vL.y) * (0.6 + 0.7 * texture(uNoise, vec2(vL.x * 0.35, vP.y * 0.3)).x); if (dot(N, V) > 0.0) N = -N; thru = 0.9; }
  float sun = shaft(vP) * shade(vP, normalize(vN), 0.0050); vec2 q = vP.xz - uLd.xz / uLd.y * vP.y; float ca = 0.6 + 2.4 * min(texture(uCaus, q * 0.11 + uTime * 0.008).r, texture(uCaus, q.yx * 0.09 - uTime * 0.011).r);
  float nl = dot(N, -uLd), up = N.y * 0.5 + 0.5, down = exp(min(vP.y, 6.0) * 0.040);
  vec3 c = al * vec3(0.56, 0.95, 1.0) * uGain * (max(nl, 0.0) + thru * max(-nl, 0.0) * 0.8) * sun * ca * 1.5 * down;
  c += al * mix(vec3(0.010, 0.046, 0.080), vec3(0.07, 0.32, 0.44), up * up) * uGain * 0.95 * hole * down + al * lamps(vP, N, V, 0.1) * hole;
  o = vec4(murk(c, V, dist), dist);
}`;
const FISH_VERT = `${HEAD}layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 4) in vec4 iP; layout(location = 5) in vec4 iD; ${CAMERA}${PUSH} uniform float uTime; out vec3 vP, vN, vR; flat out vec2 vF;
void main() { float L = mix(0.34, 0.56, iD.w), ph = uTime * 13.0 + iD.w * 60.0; vec3 p = aP; vR = aP; p.z += 0.10 * sin(ph - p.x * 5.0) * (0.55 - p.x) * (0.55 - p.x); p *= L;
  vec3 f = normalize(iD.xyz), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f); float b = iP.w * 0.9, c = cos(b), s = sin(b); vec3 r2 = r * c + u * s, u2 = u * c - r * s;
  vP = iP.xyz + f * p.x + u2 * p.y + r2 * p.z; vec3 k = shove(iP.xyz); vP += k * 0.9; vN = f * aN.x + u2 * aN.y + r2 * aN.z; vF = vec2(iP.w, iD.w); gl_Position = project(vP); }`;
const FISH_FRAG = `${HEAD}${WATER}${LIGHT}${SHADE} in vec3 vP, vN, vR; flat in vec2 vF; out vec4 o; uniform vec3 uCam; uniform float uSnare;
void main() { vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) > 0.0) N = -N;
  float back = smoothstep(0.03, 0.11, vR.y), sc = texture(uNoise, vR.xy * vec2(1.6, 2.6) + vF.y).y; vec3 al = mix(vec3(0.34, 0.42, 0.46), vec3(0.018, 0.050, 0.070), back); al *= 0.45 + 1.1 * sc; al *= 1.0 - 0.5 * smoothstep(0.02, 0.0, abs(vR.x - 0.27)) * step(vR.y, 0.06); float eye = smoothstep(0.035, 0.022, length(vR.xy - vec2(0.40, 0.015))); al *= 1.0 - 0.95 * eye;
  vec3 R = reflect(V, N); float sun = shaft(vP), up = N.y * 0.5 + 0.5, sl = 1.0 - back;
  vec3 c = al * vec3(0.5, 0.9, 1.0) * uGain * (max(dot(N, -uLd), 0.0) * sun * 1.1 + 0.05 + 0.35 * up * up) + sl * lin(R) * 0.8 + sl * vec3(0.5, 0.85, 1.0) * uGain * (pow(max(dot(R, normalize(vec3(0.1, 0.8, 0.5))), 0.0), 10.0) * 0.5 * sun);
  float fl = abs(vF.x) ; float glint = fract(vF.y * 7.3); c += sl * vec3(0.62, 0.92, 1.0) * (1.0 - eye) * (uSnare * 1.0 + 2.0 * fl * fl) * (0.10 + 0.90 * pow(abs(dot(N, V)), 3.0)) * (0.25 + 1.3 * sc * sc) * (0.25 + 1.3 * glint * glint) * (0.55 + 0.45 * smoothstep(-0.10, 0.05, vR.y)); c += al * lamps(vP, N, V, 0.3) * 0.5 + al * vec3(0.16, 0.40, 0.48) * uGain * max(dot(N, -V), 0.0) * (0.5 + sun * 0.5);
  o = vec4(murk(c, V, dist), dist); }`;

const JELLY_VERT = `${HEAD}layout(location = 0) in vec4 aQ; ${CAMERA}${PUSH}
uniform vec4 uJp[${JELLIES}], uJq[${JELLIES}], uJt[${JELLIES}]; uniform vec3 uJc[${JELLIES}]; uniform float uTime, uPx; out vec3 vP, vN; out vec3 vQ; flat out int vI, vT; out float vA;
// aQ: kind, along, round, side. uJp: place and size. uJq: clench, glow, sort, seed. uJt: lean x, lean z, arm length, tentacle length
vec3 bell(float v, float th, int i, float q) {
  float c = uJq[i].x, a = v * (1.50 + 0.18 * c), r = sin(a) * (1.0 - 0.40 * c * v * v) * (1.0 + 0.07 * (1.0 - c) * smoothstep(0.75, 1.0, v)), lap = smoothstep(0.84, 1.0, v) * abs(sin(th * 8.0)); 
  float y = (cos(a) * mix(0.46, 1.06, uJq[i].z) * (1.0 + 0.28 * c)) + 0.07 * lap - 0.02 * sin(th * 8.0) * 0.0; r *= 1.0 + 0.030 * cos(th * 16.0) * smoothstep(0.35, 0.9, v) - 0.03 * lap; r += 0.035 * sin(th * 3.0 + uTime * 1.3 + uJq[i].w * 9.0) * v * v;
  return vec3(cos(th) * r, y, sin(th) * r) * vec3(q, mix(1.0, q * 0.86, 1.0) , q);
}
vec3 lean(vec3 p, int i) { float k = p.y; p.xz += uJt[i].xy * k * 0.6; p.y -= dot(uJt[i].xy, p.xz) * 0.5; return p; }
vec3 hang(float t, float a, float r0, float y0, float ln, float sw, int i) {
  float sd = uJq[i].w * 20.0, c = uJq[i].x; float rr = r0 * (1.0 - 0.35 * c * (1.0 - t)) * (1.0 + 0.35 * sin(t * 3.0) * (0.5 + 0.5 * sin(a * 5.0 + sd)));
  vec3 p = vec3(cos(a) * rr, y0 - t * ln * (1.0 - 0.10 * c), sin(a) * rr); float e = t * sw;
  p.x += e * (0.30 * sin(uTime * 0.62 - t * 4.2 + sd + a * 0.5) + 0.10 * sin(uTime * 1.1 - t * 9.0 + a * 2.0)); p.z += e * (0.30 * cos(uTime * 0.53 - t * 3.7 + sd * 1.7 + a * 0.5) + 0.10 * sin(uTime * 0.9 - t * 8.0 + a * 3.0));
  p.xz -= uJt[i].xy * t * ln * 0.55; return p;
}
void main() {
  int i = gl_InstanceID, k = int(aQ.x + 0.5); float S = uJp[i].w; vec3 O = uJp[i].xyz, p, n = vec3(0, 1, 0); vA = 1.0; vI = i; vT = k; vQ = aQ.yzw;
  if (k < 2) {
    float q = k == 0 ? 1.0 : 0.84, v = aQ.y, th = aQ.z, e = 0.02; vec3 a = bell(max(v, 0.012), th, i, q), b = bell(max(v, 0.012) + e, th, i, q), c = bell(max(v, 0.012), th + 0.03, i, q);
    n = normalize(cross(c - a, b - a)); p = lean(a, i); vP = O + p * S;
  } else if (k == 2) {                        // frilled arms round the mouth
    float t = aQ.y, a = aQ.z + uJq[i].w * 6.0, ln = uJt[i].z, w = aQ.w; vec3 m = hang(t, a, 0.16 + 0.10 * t, 0.34, ln, 0.9 * ln * 0.4, i), m2 = hang(t + 0.01, a, 0.16 + 0.10 * t, 0.34, ln, 0.9 * ln * 0.4, i), T = normalize(m2 - m);
    float tw = a + t * 5.0 + 0.6 * sin(uTime * 0.4 + t * 6.0); vec3 sd = normalize(cross(T, vec3(cos(tw), 0.2, sin(tw)))), nn = cross(sd, T); float wd = 0.30 * pow(1.0 - t, 0.8) * smoothstep(-0.05, 0.12, t) + 0.015;
    float ru = sin(t * 31.0 + aQ.z * 7.0 + sign(w) * 1.3 - uTime * 0.8) + 0.5 * sin(t * 52.0 + sign(w) * 2.0); p = m + sd * w * wd * (1.0 + 0.25 * ru * abs(w)) + nn * ru * w * w * wd * 0.42; n = normalize(nn + sd * ru * abs(w) * 0.8); vP = O + lean(p, i) * S;
  } else {                                    // tentacles, never thinner than a pixel, only fainter
    float t = aQ.y, a = aQ.z, ln = uJt[i].w * (0.65 + 0.35 * sin(a * 7.0 + uJq[i].w * 30.0)), c = uJq[i].x, r0 = 0.97 * (1.0 - 0.40 * c); vec3 m = hang(t, a, r0, 0.10 - 0.16 * c, ln, ln * 0.34, i), m2 = hang(t + 0.015, a, r0, 0.10 - 0.16 * c, ln, ln * 0.34, i);
    vec3 A = O + lean(m, i) * S, B = O + lean(m2, i) * S, sd = normalize(cross(B - A, A - uCam)); float w = S * mix(0.0085, 0.003, t), px = uPx * length(A - uCam) * 0.9; vA = min(1.0, w / px) * (1.0 - smoothstep(0.55, 1.0, t)) * smoothstep(0.0, 0.05, t); vP = A + sd * aQ.w * max(w, px); n = normalize(cross(sd, B - A));
  }
  vN = n; vP += shove(O) * 0.55 + shove(vP) * 0.45; gl_Position = project(vP);
}`;
const JELLY_FRAG = `${HEAD}${WATER} in vec3 vP, vN, vQ; flat in int vI, vT; in float vA; out vec4 o; uniform vec3 uCam, uJc[${JELLIES}]; uniform vec4 uJq[${JELLIES}]; uniform float uDist;
void main() {
  vec3 V = vP - uCam; float dist = length(V); V /= dist; vec3 N = normalize(vN); float nv = abs(dot(N, V)), fr = pow(1.0 - nv, 2.2), g = uJq[vI].y, kind = uJq[vI].z, sun = shaft(vP); vec3 tint = uJc[vI], c; float a;
  vec3 amb = (vec3(0.05, 0.25, 0.33) * (0.55 + 0.45 * N.y * sign(-dot(N, V))) + vec3(0.30, 0.62, 0.68) * sun * 0.34) * uGain, pale = mix(vec3(0.80, 0.90, 0.95), tint, 0.45);
  vec3 hot = mix(tint * tint * 1.25, vec3(1.0, 0.97, 0.92), 0.03);
  if (vT < 2) {
    float v = vQ.x, th = vQ.y; vec4 nz = texture(uNoise, vec2(th * 0.3183, v * 0.5) + uJq[vI].w);
    float can = smoothstep(0.86, 1.0, abs(cos(th * 8.0 + 0.5 * (nz.x - 0.5)))) * smoothstep(0.10, 0.45, v), net = smoothstep(0.50, 0.60, nz.z) * smoothstep(0.45, 0.9, v), rim = smoothstep(0.90, 0.985, v), spot = smoothstep(0.60, 0.70, nz.w);
    if (vT == 0) {
      a = 0.055 + 0.62 * fr + 0.13 * can + 0.05 * net + 0.20 * rim; c = pale * amb * (1.0 + 1.6 * fr + 0.9 * rim) + tint * tint * amb * 1.5 * can; c = mix(c, tint * amb * 0.5, spot * kind * 0.7); a += spot * kind * 0.16 * smoothstep(0.1, 0.4, v);
      c += hot * g * (0.16 + 0.95 * fr + 0.95 * can + 1.1 * rim + 0.25 * net);
    } else {                                  // the underside: organs and muscle
      float org = 0.0; for (int j = 0; j < 4; j++) { float q = float(j) * 1.5708 + 0.78; vec2 e = vec2(cos(th), sin(th)) * v - vec2(cos(q), sin(q)) * 0.25; float r = length(e), fo = 0.018 * sin(atan(e.y, e.x) * 11.0 + nz.x * 4.0); org = max(org, smoothstep(0.050, 0.010, abs(r - 0.115 + fo)) * smoothstep(-0.05, 0.05, dot(e, vec2(cos(q), sin(q))) + 0.05) * 0.8 + 0.25 * smoothstep(0.12, 0.05, r)); }
      float mus = 0.5 + 0.5 * sin(v * 70.0); a = 0.05 + 0.30 * fr + 0.50 * org + 0.05 * mus * smoothstep(0.5, 0.8, v); vec3 ot = mix(tint, vec3(1.0, 0.55, 0.62), 0.45); c = pale * amb * (0.7 + fr) ; c = mix(c, ot * amb * 1.7, org);
      c += g * (hot * (0.30 + 1.1 * exp(-v * v * 9.0) + 0.55 * fr) + ot * org * 1.7);
    }
  } else if (vT == 2) {
    float t = vQ.x, w = abs(vQ.z); vec4 nz = texture(uNoise, vec2(t * 2.6 + vQ.y * 0.3, vQ.z * 0.16 + 0.5)); a = (0.20 + 0.34 * w * smoothstep(0.35, 0.6, nz.x) + 0.35 * smoothstep(0.35, 0.0, w) * nz.z + 0.35 * fr) * smoothstep(1.0, 0.86, w + 0.35 * (nz.z - 0.3)) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.55, 1.0, t));
    c = mix(pale, tint, 0.25) * amb * (0.9 + 0.9 * nz.x + fr); c += hot * g * (0.35 + 0.9 * nz.x * w) * exp(-t * 2.4) * 1.1;
  } else { a = 0.50 * vA; c = mix(pale, tint, 0.5) * amb * 1.3 + hot * g * 1.1 * exp(-vQ.x * 2.6); }
  a = clamp(a, 0.0, 0.94) * smoothstep(0.7, 1.9, dist);
  if (uDist > 0.5) { if (a < (vT == 3 ? 0.9 : 0.05)) discard; o = vec4(0, 0, 0, dist); return; }
  vec3 T = exp(-dist * vec3(0.064, 0.026, 0.023)); o = vec4((c * T + lin(V) * (1.0 - exp(-dist * 0.040))) * a + hot * g * T * 0.04 * (vT < 2 ? 1.0 : 0.0), a);
}`;

// drifting snow, and the sparks the hats strike from it; drawn after the lens blur, each with its own
const SPRITE = `vec2 corner(int i) { return vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1))[i]; }
vec4 sprite(vec3 P, float r, out float a) { vec3 d = P - uCam; float z = dot(d, uFwd), l = length(d), coc = abs(1.0 / uFocus - 1.0 / max(z, 0.1)) * uAper * 0.020 * z * uTan.y, px = uPx * z * 0.8; float R = max(r, px) + coc; a = r * r / (R * R) ; a = pow(a, 0.82) * smoothstep(0.5, 1.3, z); vec2 c = corner(gl_VertexID) * R; return project(P + uRight * c.x + uUp * c.y); }`;
const SNOW_VERT = `${HEAD}${CAMERA}${PUSH}${WATER} uniform float uFocus, uAper, uPx, uWake; uniform vec3 uDrift, uWo; uniform mat3 uWm; out vec3 vC; out vec2 vQ; flat out float vD, vS;
${SPRITE}
vec3 h3(float n) { uint x = uint(n) * 747796405u + 2891336453u; uvec3 q = uvec3(x, x * 1664525u + 1013904223u, x * 22695477u + 11u); q ^= q >> 16u; q *= 2246822519u; q ^= q >> 13u; return vec3(q & 0xffffffu) / 16777215.0; }
void main() { float n = float(gl_InstanceID); vec3 h = h3(n * 2.0 + 1.0), g = h3(n * 2.0 + 2.0); float box = gl_InstanceID % 4 == 0 ? 12.0 : 30.0; vec3 dr = uDrift * (0.8 + 0.4 * g.x) + vec3(0.25 * sin(uTime * 0.3 + g.y * 40.0), 0, 0.25 * cos(uTime * 0.27 + g.z * 40.0));
  vec3 p = uCam + uFwd * box * 0.36 + (fract(h + (dr - uCam - uFwd * box * 0.36) / box) - 0.5) * box; vec3 s = shove(p); float f = flare(p); p += s;
  float a; float r = mix(0.005, 0.021, g.x * g.x * g.x) * (box < 20.0 ? 0.7 : 1.3) * (1.0 + 0.9 * min(f, 1.0)); vec3 e = transpose(uWm) * (p - uWo); float wk = uWake * smoothstep(8.0, 4.0, e.x) * smoothstep(-34.0, -6.0, e.x) * exp(-dot(e.yz, e.yz) * 0.030) * step(0.3, g.z); r *= 1.0 + 1.6 * wk; gl_Position = sprite(p, r, a); vQ = corner(gl_VertexID); vec3 d = p - uCam; vD = length(d); vS = g.y;
  vec3 c = vec3(0.42, 0.72, 0.78) * uGain * (0.20 + 0.95 * shaft(p)) + vec3(0.10, 0.72, 1.0) * (f * 5.5 * step(0.25, g.z) + wk * 7.0 * (0.5 + 0.5 * sin(uTime * 5.0 + g.x * 90.0))); vC = c * a * exp(-vD * vec3(0.06, 0.028, 0.024)) * smoothstep(box * 0.86, box * 0.55, vD); if (dot(d, uFwd) < 0.3) gl_Position = vec4(3, 3, 3, 1); }`;
const SPARK_VERT = `${HEAD}layout(location = 0) in vec4 iP; layout(location = 1) in vec4 iD; ${CAMERA}${PUSH} uniform float uFocus, uAper, uPx; out vec3 vC; out vec2 vQ; flat out float vD, vS;
${SPRITE}
void main() { float a, t = iD.x; vec3 p = iP.xyz + shove(iP.xyz); gl_Position = sprite(p, iP.w, a); vQ = corner(gl_VertexID); vD = distance(p, uCam); vS = -1.0; vC = mix(vec3(1.0, 0.62, 0.20), vec3(1.0, 0.90, 0.62), iD.y) * 7.0 * iD.z * smoothstep(0.0, 0.03, t) * exp(-t * 7.0) * pow(a, 0.6); if (t > 0.8 || iD.z <= 0.0) gl_Position = vec4(3, 3, 3, 1); }`;
const SPRITE_FRAG = `${HEAD} in vec3 vC; in vec2 vQ; flat in float vD, vS; out vec4 o; uniform sampler2D uTex;
void main() { float r = length(vQ); if (r > 1.0) discard; float s = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).a, k = smoothstep(-0.15, 0.15, s - vD); float f = vS < 0.0 ? exp(-r * r * 9.0) * 1.3 + 0.55 * (exp(-abs(vQ.x) * 26.0) + exp(-abs(vQ.y) * 26.0)) * (1.0 - r) * (1.0 - r) : smoothstep(1.0, 0.55, r) * (0.8 + 0.25 * r); o = vec4(vC * f * k, 0.0); }`;

const QUAD_IN = `${HEAD}in vec2 vUv; out vec4 o; uniform sampler2D uTex, uVol, uBlur; uniform vec2 uRes, uTan, uShift; uniform vec3 uCam, uRight, uUp, uFwd; uniform float uFocus, uAper; uniform sampler2D uCaus;
vec3 ray(vec2 uv) { vec2 q = (uv * 2.0 - 1.0 - uShift) * uTan; return normalize(uFwd + uRight * q.x + uUp * q.y); }`;
const BACK_FRAG = `${QUAD_IN}${WATER}
void main() { vec3 d = ray(vUv), c = lin(d);
  if (d.y > 0.12) { float t = (52.0 - uCam.y) / d.y; vec2 q = (uCam + d * t).xz; float a = texture(uNoise, q * 0.011 + uTime * 0.0030).x, b = texture(uNoise, q.yx * 0.031 - uTime * 0.0060).z, s = max(dot(d, -uLd), 0.0), r = 1.0 - abs(a + 0.5 * b - 0.76) * 5.0;
    vec2 e = q * 0.020 + (a - 0.5) * 0.35; float w = min(texture(uCaus, e + uTime * 0.004).r, texture(uCaus, e.yx * 0.83 - uTime * 0.005).r);
    c += vec3(0.07, 0.42, 0.56) * uGain * smoothstep(0.35, 0.98, d.y) * (0.16 + 0.22 * max(r, 0.0) + 1.5 * w) * (0.14 + 0.75 * pow(s, 14.0)) * exp(-(t - 45.0) * 0.022); }
  o = vec4(c, 190.0); }`;
// shafts of light with the whale's shadow in them, and the glow of the jellyfish in the water
const VOL_FRAG = `${QUAD_IN}${WATER}${LIGHT} uniform vec4 uWv[${WAVES}]; uniform float uWs[${WAVES}];
void main() {
  float D = texelFetch(uTex, ivec2(gl_FragCoord.xy / uRes * vec2(textureSize(uTex, 0))), 0).a, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 d = ray(vUv), c = vec3(0);
  float T = min(D, 46.0), up = 0.12 + 0.88 * smoothstep(-0.55, 0.6, d.y), ph = 0.55 + 1.3 * pow(max(dot(d, -uLd), 0.0), 5.0);
  const int N = ${PHONE ? 16 : 26}; float acc = 0.0, prev = 0.0;
  for (int i = 0; i < N; i++) { float u = (float(i) + j) / float(N), t = T * u * u + 0.2, w = T * 2.0 * u / float(N); vec3 p = uCam + d * t, s = toLight(p); float v = shaft(p) - 0.10; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) < 0.495 && s.z < 0.999) v *= texture(uShadow, s); acc += v * w * exp(-t * 0.052) * exp(min(p.y, 8.0) * 0.035); }
  c = vec3(0.050, 0.235, 0.290) * uGain * acc * 0.100 * ph * up * (1.0 + 0.9 * uBass);
  for (int i = 0; i < ${LAMPS}; i++) { vec3 q = uLp[i].xyz - uCam; float b = dot(q, d), h = sqrt(max(dot(q, q) - b * b, 0.0) + 0.10); float s = (atan((D - b) / h) + atan(b / h)) / h; c += uLc[i] * uLp[i].w * s * 0.040 * exp(-length(q) * 0.035) * (0.35 + 0.65 / (1.0 + h * h * 0.10)); }
  o = vec4(c, D);
}`;
const SMOOTH_FRAG = `${QUAD_IN} uniform vec2 uDir; void main() { vec2 p = uDir / vec2(textureSize(uTex, 0)); vec4 c = texture(uTex, vUv); vec3 s = vec3(0); float w = 0.0; for (int i = -4; i <= 4; i++) { float f = float(i); vec4 t = texture(uTex, vUv + p * f); float k = exp(-f * f * 0.09) * exp(-abs(t.a - c.a) / (0.3 + 0.06 * c.a)); s += t.rgb * k; w += k; } o = vec4(s / w, c.a); }`;
const COC = `float coc(float d) { return clamp((1.0 / uFocus - 1.0 / d) * uAper, -1.0, 1.0); }`;
const PRE_FRAG = `${QUAD_IN}${COC}
void main() { vec4 t = texture(uTex, vUv); vec2 p = 0.5 / vec2(textureSize(uVol, 0)); vec3 s = vec3(0); float w = 0.0; for (int i = 0; i < 4; i++) { vec4 v = texture(uVol, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * p); float k = 1e-3 + exp(-abs(v.a - t.a) / (0.25 + 0.04 * t.a)); s += v.rgb * k; w += k; } o = vec4(t.rgb + s / w, uRes.x > 0.0 ? t.a : 0.0); }`;
const BLUR_FRAG = `${QUAD_IN}${COC}
void main() { vec4 c = texture(uTex, vUv); float cc = coc(c.a); vec3 s = c.rgb; float w = 1.0, big = abs(cc);
  for (int i = 1; i < ${PHONE ? 18 : 30}; i++) { float f = float(i), r = sqrt(f / ${PHONE ? '18.0' : '30.0'}), a = f * 2.39996; vec4 t = texture(uTex, vUv + vec2(cos(a) * uRes.y / uRes.x, sin(a)) * r * 0.014); float q = coc(t.a), k = abs(q); if (t.a > c.a) k = min(k, abs(cc)); float m = smoothstep(r - 0.15, r + 0.10, k); s += min(t.rgb, 6.0) * m; w += m; if (q < 0.0) big = max(big, k * m); }
  o = vec4(s / w, big); }`;
const COMP_FRAG = `${QUAD_IN}${COC} void main() { vec4 t = texture(uTex, vUv), b = texture(uBlur, vUv); o = vec4(mix(t.rgb, b.rgb, smoothstep(0.10, 0.42, max(abs(coc(t.a)), b.a))), 1.0); }`;
const POST_FRAG = `${QUAD_IN} uniform sampler2D uSrc, uNoise; uniform vec4 uWv[${WAVES}]; uniform float uWs[${WAVES}], uHit, uTime;
void main() {
  vec3 d = ray(vUv); float S = texture(uSrc, vUv).a; vec2 off = vec2(0); float lit = 0.0, lens = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {        // each wave is a shell: light bends where one looks along its skin
    vec3 q = uWv[i].xyz - uCam; float R = 1.5 + uWv[i].w * ${CW}.0, tc = dot(q, d), l = length(q), fade = uWs[i] * exp(-R * 0.060); vec3 n = uCam + d * tc - uWv[i].xyz; float b = length(n), vis = smoothstep(-2.5, 0.5, S - tc) * smoothstep(0.0, 1.5, tc);
    vec2 s2 = vec2(dot(n, uRight), dot(n, uUp)) / max(b, 0.01); float wob = texture(uNoise, s2 * 0.22 + 0.5 + uWv[i].xy * 0.1).x - 0.5, w = 0.42 + 0.085 * R, x = (b - R - wob * 0.42 * R) / w;
    float ws = min(0.5 * w / max(tc, 2.0) / uTan.y, 0.16);   // as wide as it looks: bends the picture without folding it
    float n2 = texture(uNoise, s2 * 0.55 + uWv[i].zy * 0.13).x, top = smoothstep(-0.15, 0.85, s2.y + 0.25 * s2.x);
    off += s2 * (x * exp(-x * x * 0.8) * 0.80 * ws - 0.10 * ws * smoothstep(0.0, -4.0, x) * smoothstep(-R / w, -2.0, x)) * (0.75 + 0.9 * (n2 - 0.3)) * fade * vis; lit += exp(-pow((x + 0.5) * 1.25, 2.0)) * (0.35 + 0.65 * top) * smoothstep(0.25, 0.75, n2) * 0.60 * fade * vis; lens += x * exp(-x * x * 0.8) * (0.35 + 0.9 * smoothstep(0.25, 0.75, n2)) * fade * vis;
  }
  vec2 bd = min(vUv, 1.0 - vUv); off *= smoothstep(0.0, 0.10, min(bd.x, bd.y)); vec2 uv = 1.0 - abs(1.0 - abs(vUv + off / vec2(uTan.x / uTan.y, 1.0))); vec3 c = vec3(texture(uTex, uv + off * 0.025).r, texture(uTex, uv).g, texture(uTex, uv - off * 0.025).b);
  c *= 1.0 - 0.80 * clamp(lens, -0.8, 0.8); c += vec3(0.10, 0.30, 0.40) * lit * 0.10 + c * lit * 1.15; c *= 1.0 + 0.30 * uHit;
  vec2 v = vUv - 0.5; c *= 1.0 - 0.95 * dot(v, v);
  c *= 1.55; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); c = pow(clamp(c, 0.0, 1.0), vec3(0.4545)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; o = vec4(c, 1.0);
}`;
const NOISE_FRAG = `${HEAD}in vec2 vUv; out vec4 o;
float h(ivec2 p, int per, int s) { p = ((p % per) + per) % per; uint x = uint(p.x + p.y * 733 + s * 9176) * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return float((x >> 22u) ^ x) / 4294967295.0; }
float n(vec2 p, int per, int s) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i, per, s), h(i + ivec2(1, 0), per, s), f.x), mix(h(i + ivec2(0, 1), per, s), h(i + ivec2(1, 1), per, s), f.x), f.y); }
float fb(vec2 u, int per, int s) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n(u * float(per), per, s + i); per *= 2; a *= 0.5; } return v; }
void main() { o = vec4(fb(vUv, 6, 1), n(vUv * 256.0, 256, 9) * 0.6 + n(vUv * 128.0, 128, 5) * 0.4, fb(vUv, 20, 20), fb(vUv, 9, 33)); }`;

// ---- the whale's shape: back, belly and half-width along its length, as shares of it
const PROF = [[0, 0.001, -0.016, 0.006], [0.008, 0.011, -0.034, 0.024], [0.03, 0.019, -0.056, 0.043], [0.06, 0.024, -0.072, 0.056], [0.10, 0.031, -0.086, 0.067], [0.15, 0.042, -0.098, 0.077], [0.185, 0.053, -0.104, 0.083], [0.22, 0.056, -0.109, 0.088], [0.30, 0.066, -0.115, 0.097], [0.38, 0.073, -0.114, 0.100], [0.46, 0.076, -0.105, 0.095], [0.55, 0.075, -0.089, 0.083], [0.63, 0.071, -0.071, 0.066], [0.70, 0.060, -0.056, 0.049], [0.77, 0.048, -0.045, 0.034], [0.84, 0.036, -0.036, 0.022], [0.90, 0.026, -0.028, 0.015], [0.95, 0.018, -0.020, 0.013], [1, 0.006, -0.008, 0.008]];
const prof = (s, k) => {
  let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < s) i++;
  const a = PROF[Math.max(0, i - 1)], b = PROF[i], c = PROF[i + 1], d = PROF[Math.min(PROF.length - 1, i + 2)], h = c[0] - b[0], t = clamp((s - b[0]) / h);
  const m0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * h : (c[k] - b[k]) * 1.6, m1 = (d[k] - b[k]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m1;
};
const MOUTH = 'float k = clamp(s / 0.235, 0.0, 1.0); return 1.5708 - (0.36 - 0.10 * k + 0.08 * sin(k * 3.14) - 0.66 * k * k * k * k);';
const mouth = (s) => { const k = clamp(s / 0.235); return 1.5708 - (0.36 - 0.10 * k + 0.08 * Math.sin(k * 3.14) - 0.66 * k ** 4); };
const body = (s, th) => {
  const T = prof(s, 1), B = prof(s, 2); let W = prof(s, 3); const c = Math.cos(th), n = Math.sin(th), a = Math.abs(((th + PI) % TAU + TAU) % TAU - PI), head = sstep(0.0, 0.03, s) * (1 - sstep(0.10, 0.245, s)), d = a - mouth(s);
  const e = (v, p) => Math.sign(v) * Math.abs(v) ** p; let y = c > 0 ? T * e(c, 1 + 0.25 * head) : -B * e(c, 0.92), z = W * e(n, 0.95);
  const lip = head * sstep(-0.10, 0.10, d), k = 1 - 0.075 * head * (1 - sstep(-0.26, 0.20, d)) * sstep(0.35, 0.9, a) + 0.045 * lip * Math.exp(-((d - 0.30) ** 2) / 0.10) - 0.016 * head * (1 - sstep(0.15, 0.22, s)) * Math.exp(-(d * d) / 0.005);
  y *= mix(1, k, 0.5); z *= k; if (a < 1) y += head * 0.0045 * Math.exp(-((a / 0.13) ** 2)) + 0.012 * Math.exp(-(((s - 0.185) / 0.018) ** 2)) * Math.exp(-((a / 0.30) ** 2));
  y += 0.016 * Math.exp(-(((s - 0.615) / 0.05) ** 2)) * Math.exp(-((a / 0.35) ** 2));                              // the hump under the fin
  if (s > 0.66 && s < 0.93) y += 0.0042 * Math.max(0, Math.sin((s - 0.66) * 105)) * Math.exp(-((a / 0.28) ** 2));   // knuckles of the spine
  const q = 1;
  const ex = Math.exp(-(((s - 0.2585) / 0.018) ** 2) - (((a - 1.735) / 0.16) ** 2)); // the swelling the eye sits in
  return [L * (0.5 - s), L * y * q, L * z * (q + 0.030 * ex)];
};
const skinAt = (s, th) => { const p = body(s, th), a = sub(body(s + 0.004, th), body(Math.max(0, s - 0.004), th)); let n = nrm(cross(a, sub(body(s, th + 0.02), body(s, th - 0.02)))); if (n[1] * p[1] + n[2] * p[2] < 0) n = n.map((v) => -v); const t = nrm(cross([0, 1, 0.01], n)); return { p, n, t, b: cross(n, t) }; };
// the skin's own coordinates of a point near the flank: along, and round as body() counts it
const onSkin = (p) => { const s = clamp(0.5 - p[0] / L, 0, 1), g = Math.atan2(Math.abs(p[2]), p[1]); let a = 0, b = PI; for (let i = 0; i < 22; i++) { const m = (a + b) / 2, q = body(s, m); if (Math.atan2(Math.abs(q[2]), q[1]) < g) a = m; else b = m; } const t = (a + b) / 2 / TAU; return [s, p[2] >= 0 ? t : 1 - t]; };
// where a flipper joins: place on the flank, and the frame it stands in at rest (the other side is its mirror image)
const SHOULDER = [0.322, 2.02], flipFrame = (sweep, dn, tw) => { const z = nrm([-sweep, -dn, 1]), e = [Math.cos(tw), Math.sin(tw), 0], x = nrm(add(e, z, -dot(e, z))); return [x, cross(z, x), z]; };
const REST = flipFrame(0.52, 0.48, 0), FO = (() => { const F = skinAt(...SHOULDER); return add(F.p, REST[2], -0.42); })();
const g3 = (v) => `vec3(${v.map((x) => x.toFixed(5)).join(', ')})`;
const ROOT_GLSL = `const vec3 FO = ${g3(FO)}, FY = ${g3(REST[1])}, FZ = ${g3(REST[2])};
#define ARMPIT (1.0 - 0.50 * exp(-pow((s - 0.322) / 0.050, 2.0) - pow((a - 2.10) / 0.34, 2.0)))
`;
// patches of barnacles: place along and round the body, reach, how many
const CROWD = [[0.022, 2.80, 0.030, 90], [0.040, -2.55, 0.024, 62], [0.075, 3.05, 0.020, 34], [0.236, 2.02, 0.011, 18], [0.120, 1.92, 0.014, 26], [0.150, -2.05, 0.018, 34], [0.060, 1.05, 0.014, 26], [0.085, -0.95, 0.013, 22], [0.034, 0.10, 0.013, 24], [0.595, 0.30, 0.012, 16], [0.50, 2.75, 0.014, 20], [0.93, 0.35, 0.014, 18]];

/** Value noise for laying out rock. */
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k), g = (p, q, r) => hash(i + p, j + q, k + r); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), a), mix(g(0, 1, 0), g(1, 1, 0), a), b), mix(mix(g(0, 0, 1), g(1, 0, 1), a), mix(g(0, 1, 1), g(1, 1, 1), a), b), c); };
const fbm = (x, y, z, n = 4) => { let v = 0, a = 0.5; for (let i = 0; i < n; i++) { v += a * noise(x, y, z); x = x * 2.03 + 5; y = y * 2.03 + 9; z = z * 2.03 + 3; a *= 0.5; } return v; };
const WALL = [[-82, 12], [-58, 10], [-42, 8], [-31, 5.5], [-26, 2.5], [-23.5, -3], [-22.5, -9], [-19.5, -15], [-18.5, -21], [-14, -26], [-6, -29], [4, -30], [12, -28.5], [18, -24], [20, -17], [22.5, -10], [24, -4], [27, 2], [33, 5], [45, 8], [60, 10], [82, 12]];
const ground = (x, t) => {
  const q = clamp(t, 0, 0.9999) * (WALL.length - 1), i = Math.floor(q), f = q - i, g = (j) => WALL[clamp(j, 0, WALL.length - 1)], [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
  const cr = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
  let z = cr(0), y = cr(1); const steep = sstep(8, 2, Math.abs(y + 11) - 10), s = z < 0 ? 1 : -1;
  const but = Math.abs(fbm(x * 0.075, y * 0.02 + 7, s * 3, 3) * 2 - 0.9), mid = fbm(x * 0.20, y * 0.16, z * 0.2, 4), fine = fbm(x * 0.62 + 30, y * 0.62, z * 0.62, 3), led = Math.sin(y * 0.95 + 5 * fbm(x * 0.09, 2, s, 2));
  z += s * steep * ((0.34 - but) * 9 + (mid - 0.45) * 6 + (fine - 0.45) * 1.9 + led * 0.55) + 3.2 * Math.sin(x * 0.045 + 1); y += (1 - steep) * ((mid - 0.45) * 5 + (fine - 0.45) * 1.5) + steep * (fine - 0.45) * 1.2;
  return { p: [x + (fine - 0.45) * 0.8 * steep, y, z], ao: clamp(0.25 + 1.4 * (mid - 0.28) + 0.9 * (fine - 0.3), 0.15, 1) };
};

class Mesh {
  constructor() { this.v = []; this.i = []; this.n = 0; }
  vert(p, n, l, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], l[0], l[1], m[0], m[1], m[2]); return this.n++; }
  /** A sheet of nu x nv points; f(i, j) gives the place, g(i, j) what else the corner carries. */
  sheet(nu, nv, f, g, { wrap = false, normal = null, out = 1 } = {}) {
    const P = [], at = (i, j) => P[clamp(i, 0, nu - 1) * nv + (wrap ? (j + nv - 1) % (nv - 1) : clamp(j, 0, nv - 1))], o = this.n;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) P.push(f(i, j));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const c = normal ? normal(i, j) : nrm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)))), q = g(i, j); this.vert(P[i * nv + j], [c[0] * out, c[1] * out, c[2] * out], q[0], q[1]); }
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = o + i * nv + j; this.i.push(a, a + nv, a + nv + 1, a, a + nv + 1, a + 1); }
  }
}

// ---- where everything stands in each shot: a whale on its course, a camera, and what fills the frame
// jellyfish: [across, up, distance, size] as the lens sees them a third of the way in
const SHOTS = [
  { // it comes past, three-quarter on
    from: [-12, -5.2, -5.5], dir: [1, 0.05, 0.24], v: 1.65, roll: 0.10, bend: 0.10, cam: (u) => [5.0 + 6.0 * u, -8.2 + 0.8 * u, 8.6 + 0.4 * u], at: (u, W) => add(W.p, [2.6 - 0.9 * u, 0.1, 0]), tan: 0.42, shoal: [0.62, 0.42, 13], sun: 1,
    j: [[0.66, -0.42, 5.2, 0.80], [-0.80, 0.46, 9.5, 0.95], [0.88, 0.50, 17, 1.2], [-0.62, -0.62, 8, 0.62], [0.22, 0.74, 19, 1.2], [-0.25, -0.72, 15, 1.0], [0.40, -0.80, 11, 0.7]] },
  { // from below, against the light
    from: [-9.5, 1.0, -1.0], dir: [1, 0.02, 0.06], v: 1.75, roll: 0.16, bend: -0.10, cam: (u) => [-1.5 + 2.4 * u, -13.5, 6.0 - 1.5 * u], at: (u, W) => add(W.p, [0.6 - 0.6 * u, 0, 0.6]), tan: 0.47, shoal: [-0.58, -0.50, 12], sun: 0.66,
    j: [[-0.74, 0.40, 9, 0.9], [0.76, -0.40, 6.5, 0.8], [0.80, 0.55, 14, 1.0], [-0.48, -0.80, 15, 0.9], [0.10, -0.78, 8, 0.55], [-0.90, -0.15, 16, 1.1]] },
  { // among the jellyfish, the whale a shape behind them
    from: [13, -5.5, -11], dir: [-1, 0.03, 0.10], v: 1.9, roll: -0.08, bend: 0.06, cam: (u) => [1.2 - 1.5 * u, -7.6 + 0.9 * u, 8 - 1.2 * u], at: (u) => [0.6 - 1.4 * u, -5.9, -6], tan: 0.42, shoal: [-0.62, 0.56, 10.5], sun: 0.9, focus: 4.4,
    j: [[0.36, 0.20, 4.1, 0.98], [-0.52, -0.16, 5.6, 0.90], [0.86, -0.42, 7.5, 0.90], [-0.12, 0.60, 8.6, 0.95], [-0.90, 0.30, 9, 1.0], [0.05, -0.56, 7.8, 0.66], [0.64, 0.72, 12, 1.1], [-0.36, 0.30, 15, 1.2], [0.50, -0.70, 12, 0.8]] },
  { // over the edge of the trench
    from: [9.5, -2.6, -3.5], dir: [-1, -0.01, 0.20], v: 1.6, roll: -0.20, bend: -0.12, cam: (u) => [-7.5 + 1.6 * u, 3.4 - 0.5 * u, 12.0 - 0.6 * u], at: (u, W) => add(W.p, [-1.8 + 1.2 * u, -1.6, 0]), tan: 0.40, shoal: [-0.60, 0.40, 15], sun: 1.12,
    j: [[0.72, 0.46, 12, 1.1], [-0.80, -0.20, 10, 0.95], [0.84, -0.30, 17, 1.2], [-0.30, 0.66, 20, 1.3], [0.34, 0.68, 23, 1.3], [-0.55, 0.05, 23, 1.2]] },
  { // along its flank, past the eye
    from: [-7, -5.0, 0], dir: [1, 0.02, 0.0], v: 1.5, roll: -0.10, bend: 0.03, ride: true, cam: (u) => [5.9 - 2.5 * sstep(0, 1, u), -0.35 + 0.75 * u, 4.1 + 0.3 * u], at: (u) => [3.9 - 2.7 * sstep(0, 1, u), -0.02, 1.0], tan: 0.37, shoal: [0.70, 0.50, 10], sun: 1.3, focus: 3.3,
    j: [[0.76, 0.34, 9, 0.9], [0.66, -0.50, 11, 0.9], [0.92, 0.0, 15, 1.1], [0.42, 0.74, 14, 0.9], [0.84, 0.74, 19, 1.1], [0.36, -0.80, 13, 0.8]] },
];
// the drop: up out of the dark on a slant, past the lens. Jellyfish: the last number tells when the lens sees them so
const RISE = { from: [-0.9, -3.0, -0.4], dir: [0.72, 0.62, 0.14], tan: 0.54, shoal: [0.66, 0.52, 13], sun: 0.95, bend: 0.10, arc: 0.10,
  j: [[0.62, 0.50, 12, 1.0, 0.04], [0.80, -0.38, 8, 0.85, 0.04], [-0.72, 0.62, 15, 1.2, 0.04], [0.05, -0.74, 11, 0.6, 0.10], [0.70, 0.05, 18, 1.3, 0.14], [-0.80, -0.50, 13, 1.1, 0.30], [0.84, 0.62, 13, 0.9, 0.34], [0.50, -0.78, 15, 1.2, 0.42], [-0.62, 0.60, 17, 0.8, 0.62], [0.72, -0.52, 11, 1.0, 0.68], [-0.20, -0.72, 16, 1.25, 0.72], [0.86, 0.40, 18, 1.1, 0.85], [-0.84, -0.10, 12, 0.7, 0.90]] };
const HUES = [[1.0, 0.26, 0.42], [1.0, 0.58, 0.20], [0.12, 0.92, 0.74], [0.20, 0.55, 1.0]];
const hue = (t) => { const q = clamp(t) * 3, i = Math.min(2, Math.floor(q)), f = q - i; return HUES[i].map((v, k) => mix(v, HUES[i + 1][k], f)); };
const RISET = 8.5;

export class TheDeep {
  constructor() {
    this.name = 'The Deep'; this.fx = { bloom: 0.26, threshold: 0.66, knee: 0.3, vignette: 0.1, grain: 0, sharpen: 0 };
    this.asp = 16 / 9; this.verts = 0; this.fishData = new Float32Array(FISH * 8); this.sparkData = new Float32Array(SPARKS * 8); this._clear();
  }

  warm() {
    this.k ||= new GLKit(); const k = this.k; if (!k.ok) return;
    const rad = Array.from({ length: 21 }, (_, i) => L * (prof(i / 20, 1) - prof(i / 20, 2) + 2 * prof(i / 20, 3)) / 4);
    this.pWhale ||= k.program(WHALE_FRAG(), WHALE_VERT(false)); this.pShadow ||= k.program(`${HEAD}void main() {}`, WHALE_VERT(true)); this.pSkin ||= k.program(SKIN_FRAG(rad, MOUTH, CROWD)); this.pNoise ||= k.program(NOISE_FRAG); this.pCaus ||= k.program(CAUS_FRAG);
    this.pRock ||= k.program(ROCK_FRAG, ROCK_VERT); this.pFish ||= k.program(FISH_FRAG, FISH_VERT); this.pJelly ||= k.program(JELLY_FRAG, JELLY_VERT); this.pSnow ||= k.program(SPRITE_FRAG, SNOW_VERT); this.pSpark ||= k.program(SPRITE_FRAG, SPARK_VERT);
    this.pBack ||= k.program(BACK_FRAG); this.pVol ||= k.program(VOL_FRAG); this.pSmooth ||= k.program(SMOOTH_FRAG); this.pPre ||= k.program(PRE_FRAG); this.pBlur ||= k.program(BLUR_FRAG); this.pComp ||= k.program(COMP_FRAG); this.pPost ||= k.program(POST_FRAG);
  }

  _clear() {
    let s = 77; this.rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.time = 0; this.shot = 0; this.shotT = 0; this.riseT = 99; this.waves = Array.from({ length: WAVES }, () => ({ o: [0, 0, 0], t: 99, s: 0 }));
    this.phase = 0.6; this.bass = 0; this.bavg = 0; this.bp = 0; this.noteT = -9; this.way = 1; this.heave = [0, 0]; this.surge = [0, 0]; this.lift = [0, 0]; this.swell = [0, 0, 0]; this.swellV = [0, 0, 0]; this.sway = [0, 0, 0]; this.swayV = [0, 0, 0];
    this.sh = [0, 0, 0, 0]; this.sv = [0, 0, 0, 0]; this.drift = [0, 0, 0]; this.hit = 0; this.snare = 0; this.snareT = 9; this.wake = 0; this.glowAll = 0; this.sparkN = 0; this.sparkData.fill(0); this.flip = [0, 0]; this.noteC = 0; this.on = 0;
    this.jel = Array.from({ length: JELLIES }, (_, i) => ({ p: [0, 0, 0], y: 0, vy: 0, size: 0, c: 0, cv: 0, glow: 0, to: 0, seed: this.rnd(), kind: i % 3 === 1 ? 1 : i % 3 === 2 ? 0.15 : 0.55, slot: 0, tint: [1, 1, 1], idle: this.rnd() * 4, lean: [0, 0] }));
    this.fish = Array.from({ length: FISH }, () => { let a; do a = [this.rnd() * 2 - 1, this.rnd() * 2 - 1, this.rnd() * 2 - 1]; while (len(a) > 1); return { o: a, yaw: 0, fl: 0, seed: this.rnd(), w: 0.6 + 0.8 * this.rnd() }; });
    this.shoal = { c: [0, 0, 0], yaw: 0, to: 0, home: [0, 0, 0], tight: 1, v: 1 };
    this._stage();
  }

  /** Set the scene for the shot that begins. */
  _stage() { this.lie = 0;
    const S = this.S = this.riseT < RISET ? RISE : SHOTS[this.shot % SHOTS.length], round = Math.floor(this.shot / SHOTS.length); this.mir = S !== RISE && round % 2 ? -1 : 1; this.x0 = S === RISE ? 0 : [0, 13, -11, 6][round % 4];
    this.surge[0] = this.surge[1] = 0; this._aim(0.35); const c = this.C, rnd = this.rnd, asp = Math.max(0.52, this.asp), tx = Math.tan(Math.atan(c.tan[0])), ty = c.tan[1];
    const put = ([x, y, d]) => add(add(add(c.p, c.f, d), c.r, x * d * tx), c.u, y * d * ty);
    const head = S === SHOTS[2] || S === RISE ? [] : Array.from({ length: 7 }, (_, k) => { this._aim(k / 6); return { C: this.C, h: add(this.W.p, this.W.f, 4.6) }; });
    const hides = (p) => head.some(({ C, h }) => { const a = sub(p, C.p), b = sub(h, C.p), za = dot(a, C.f), zb = dot(b, C.f); return za > 0.5 && za < zb && Math.abs(dot(a, C.r) / za - dot(b, C.r) / zb) < 0.16 + 1.1 / za && dot(b, C.u) / zb - dot(a, C.u) / za < 3.2 / za && dot(a, C.u) / za - dot(b, C.u) / zb < 3.6 / za; });
    const views = S === RISE ? S.j.map((j) => { this._aim(j[4]); return this.C; }) : [], shown = []; // what each view already holds
    const put2 = (q, i) => { const v = views[i]; if (!v) return put(q); return add(add(add(v.p, v.f, q[2]), v.r, q[0] * q[2] * v.tan[1] * asp), v.u, q[1] * q[2] * v.tan[1]); };
    const crowds = (p, size) => shown.some((o) => { const a = sub(p, c.p), za = Math.max(1, dot(a, c.f)), g = (v, z) => [dot(v, c.r) / z, dot(v, c.u) / z], x = g(a, za), dx = x[0] - o.x[0], dy = x[1] - o.x[1]; return Math.hypot(dx, dy * (dy > 0 === za < o.z ? 0.6 : 0.8)) < 1.15 * (size / za + o.size / o.z) + 0.03; });
    const list = S.j.map((j) => [...j]); while (list.length < JELLIES) { const d = 13 + 22 * rnd(); list.push([(rnd() * 2 - 1) * 1.05, (rnd() * 2 - 1) * 0.95, d, 0.45 + 1.15 * rnd() ** 1.5]); }
    const place = list.slice(0, JELLIES).map((q, n) => {
      let p = put2(q, n), size = q[3];
      // clear of the whale's course and of the rock
      for (let t = 0; t < 5; t++) { let near = 99; for (let k = 0; k <= 8; k++) { const W = this._course(k / 8); for (let m = -3; m <= 3; m++) near = Math.min(near, len(sub(p, add(W.p, W.f, m * 2.3)))); } if (near > 3.0 + q[3] * 1.6 && !hides(p)) break; if (q[2] > 12) q[2] += 4.5; else { q[0] = Math.sign(q[0]) * (Math.abs(q[0]) + 0.16); q[2] += 1.1; } p = put2(q, n); if (t === 4) size = 0; }
      if (Math.abs(p[2] - 3 * Math.sin(p[0] * 0.045 + 1)) > 19 - Math.max(0, -p[1] - 14) * 0.5 && p[1] < 7) { p[2] = Math.sign(p[2]) * (17 - Math.max(0, -p[1] - 14) * 0.5); if (len(sub(p, c.p)) < 3.2) size = 0; }
      // and of each other, as the lens sees them
      for (let t = 0; t < 9 && crowds(p, size); t++) { if (t === 8) { size = 0; break; } const a = rnd() * TAU, e = (0.25 + 0.20 * t) * (q[2] > 12 ? 5 : 2); p = add(add(put2(q, n), c.r, Math.cos(a) * e), c.u, Math.sin(a) * e); if (hides(p)) p = put2(q, n); }
      const v = sub(p, c.p), z = Math.max(1, dot(v, c.f)); if (size) shown.push({ x: [dot(v, c.r) / z, dot(v, c.u) / z], z, size }); return { p, size };
    });
    place.sort((a, b) => dot(sub(a.p, c.p), c.u) / len(sub(a.p, c.p)) - dot(sub(b.p, c.p), c.u) / len(sub(b.p, c.p))).forEach((q, i) => {
      const J = this.jel[i], p = q.p; J.size = q.size; J.kind = rnd(); J.seed = rnd(); J.p = p; J.at = p; J.y = J.vy = 0; J.glow *= 0.3; J.to = 0; J.slot = i / (JELLIES - 1); J.tint = hue(J.slot); J.c = 0; J.cv = 0;
    });
    const F = this.shoal; F.home = put(S.shoal); F.c = [...F.home]; F.yaw = F.to = Math.atan2(c.r[2], c.r[0]) + (S.shoal[0] > 0 ? PI : 0) + 0.3; for (const f of this.fish) { f.yaw = F.yaw; f.fl = 0; }
    this._aim(0); this._swim(0);
  }

  /** The whale's place and heading, u through the shot. */
  _course(u) {
    const S = this.S, m = this.mir; let p, f, up;
    if (S === RISE) { const t = u * RISET, d = -11.5 + 1.75 * t + 2.7 * (1 - Math.exp(-t * 0.6)) / 0.6; f = nrm(add(S.dir, [0.10 * u, 0.12 * u, -0.16 * u])); p = add(S.from, nrm(S.dir), d); up = [-0.35, 0.9, -0.62 + 0.75 * sstep(0, 1, u)]; }
    else { const t = u * SHOT; f = nrm([S.dir[0], S.dir[1], S.dir[2] * m]); p = add([S.from[0] + this.x0, S.from[1], S.from[2] * m], f, S.v * t); up = [0, 1, S.roll * m + 0.05 * Math.sin(u * 5)]; }
    const z = nrm(cross(f, up)); up = cross(z, f); return { p: add(p, f, this.surge ? this.surge[0] : 0), f, u: up, z };
  }

  _aim(u) {
    const S = this.S, m = this.mir, W = this.W = this._course(u), port = this.asp < 1; W.p = add(W.p, W.u, this.lift[0]); let p, at, t = S.tan;
    if (S === RISE) { p = [0.6 - 0.8 * u, -4.6 - 0.6 * u, 7.0 + 2.2 * u]; at = add(W.p, W.f, mix(4.4, -4.6, sstep(0.05, 0.75, u))); }
    else if (S.ride) { const q = S.cam(u), a = S.at(u), N = this._course(u), base = add(N.p, N.f, -this.surge[0]), to = (v) => add(add(add(base, N.f, v[0]), N.u, v[1]), N.z, v[2] * m); p = to(q); at = to(a); }
    else { p = S.cam(u); p = [p[0] + this.x0, p[1], p[2] * m]; const w = { ...W, p: add(W.p, W.f, -0.7 * this.surge[0]) }; at = S.at.length > 1 ? S.at(u, w) : (() => { const a = S.at(u); return [a[0] + this.x0, a[1], a[2] * m]; })(); }
    if (port) { t *= 1.42; if (!S.ride && S !== RISE) { const q = S === SHOTS[2] ? 0.3 : S === SHOTS[1] ? 0.95 : 0.75, d = sub(p, at); at = at.map((v, i) => mix(v, W.p[i], q)); if (S !== SHOTS[2]) p = add(at, d, S === SHOTS[1] ? 1.2 : 0.96); } else if (S === RISE) p = add(at, sub(p, at), 1.25); }
    const y = this.time; p = add(p, [0.10 * Math.sin(y * 0.31), 0.09 * Math.sin(y * 0.43 + 1), 0.10 * Math.cos(y * 0.27)]); p = add(p, this.sway);
    const f = nrm(sub(at, p)); let r0 = nrm(cross(f, [0, 1, 0])), u0 = cross(r0, f);
    if (port && S === SHOTS[1]) { const a = dot(W.f, r0), b = dot(W.f, u0); this.lie = this.lie || (a < 0 ? -1 : 1); const g = Math.atan2(b, a) - (this.lie > 0 ? 0.95 : PI - 0.95), c = Math.cos(g), n = Math.sin(g), q = r0.map((v, i) => v * c + u0[i] * n); u0 = u0.map((v, i) => v * c - r0[i] * n); r0 = q; } // upright: the whale lies corner to corner
    const ln = 0.012 * Math.sin(y * 0.37) + this.sh[2] + this.sway[0] * 0.035, r = add(r0, u0, ln), up = add(u0, r0, -ln); const k = t * (1 - this.sh[3]);
    this.C = { p, f, r, u: up, tan: [k * this.asp, k], at, focus: S.focus || Math.min(15, len(sub(at, p))) };
  }

  cut(i) { this.riseT = i === 5 ? 1.9 : 99; this.shot = i === 5 ? 0 : i; this.shotT = SHOT * 0.35; this.wake = this.glowAll = i === 5 ? 1 : 0; this._stage(); this._aim(i === 5 ? this.riseT / RISET : 0.35); if (i === 5) for (const J of this.jel) J.glow = 0.8; }

  step(audio, dt) {
    const h = audio.hear, on = audio.musicActive ? 1 : 0, ex = (k) => 1 - Math.exp(-dt * k); this.time += dt; this.on += (on - this.on) * ex(1.5);
    const drop = h.drop && this.riseT > RISET, kick = h.kick || (h.drop ? 1 : 0), bass = on * h.bass; this.bass += (bass - this.bass) * ex(9);
    // shots, in turn; the drop cuts in with one of its own
    this.shotT += dt; this.riseT += dt; if (this.riseT < RISET + 1 && this.S === RISE && this.riseT >= RISET) { this.riseT = 99; this.shot++; this.shotT = 0; this._stage(); }
    if (drop) { this.riseT = 0; this.wake = 1; this.glowAll = 0.01; this._stage(); } else if (this.S !== RISE && this.shotT > SHOT) { this.shotT = 0; this.shot++; this._stage(); }
    const rise = this.S === RISE, u = rise ? this.riseT / RISET : this.shotT / SHOT, C = this.C;
    // a bass note heaves the water; the next one draws it back
    const fresh = on && h.bass > 0.3 && (Math.abs(h.bassPitch - this.bp) > 0.07 || h.bass - this.bavg > 0.10); this.bavg += (h.bass - this.bavg) * ex(7); this.bp += (h.bassPitch - this.bp) * ex(12);
    const shake = (k, a) => { this.sv[0] += k * Math.cos(a); this.sv[1] += k * (1 + 0.5 * Math.sin(a)); this.sv[2] += k * 0.35 * Math.sin(a * 1.7); this.sv[3] += k * 0.9; };
    if (fresh && this.time - this.noteT > 0.16) { const b = Math.min(1, bass * 1.5); this.noteT = this.time; this.way = -this.way; this.heave[1] += 9 * b; this.lift[1] -= this.way * 2.1 * b; this.surge[1] += 3.2 * b; this.flip[1] += 7 * b; const g = (1.3 - 0.5 * h.bassPitch) * b * this.way; this.swellV = add(add(this.swellV, C.r, 5.2 * g), C.u, -2.2 * g); this.swayV = add(add(this.swayV, C.r, 1.15 * g), C.u, -0.8 * g); shake(0.75 * b, this.time * 5); }
    if (kick) {
      const w = this.waves.pop(), W = this.W, side = (this.rnd() - 0.5) * 2; this.waves.unshift(w); w.t = 0.012; w.s = 0.55 + 0.45 * kick;
      w.o = rise ? add(W.p, W.f, 4) : this.S.ride ? add(add(add(C.p, C.f, 9), C.r, 3.6 * this.mir), C.u, side) : this.S === SHOTS[2] ? add(add(add(C.p, C.f, 9.5), C.r, side * 1.5), C.u, 0.4) : add(add(W.p, W.f, 2.5), C.u, side * 0.8);
      this.hit = Math.max(this.hit, kick); shake(drop ? 2.2 : 0.95 * kick, this.time * 9); this.flip[1] -= 5 * kick; this.heave[1] -= 4 * kick;
    }
    for (const w of this.waves) w.t = Math.min(99, w.t + dt);
    this.hit *= Math.exp(-dt * 9); this.snareT += dt; this.wake *= Math.exp(-dt * 0.16); if (this.riseT > RISET && !rise) this.wake *= Math.exp(-dt * 0.8);
    // springs
    const n = Math.ceil(dt / 0.006), e = dt / n, spr = (a, to, k, c) => { a[1] += ((to - a[0]) * k - a[1] * c) * e; a[0] += a[1] * e; };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) { this.sv[j] += (-this.sh[j] * 1500 - this.sv[j] * 17) * e; this.sh[j] += this.sv[j] * e; }
      spr(this.heave, 0, 46, 6.5); spr(this.lift, 0, 26, 5.5); spr(this.surge, 0, 7, 3.2); spr(this.flip, 0, 38, 6.5);
      for (let j = 0; j < 3; j++) { this.swellV[j] += (-this.swell[j] * 22 - this.swellV[j] * 5.0) * e; this.swell[j] += this.swellV[j] * e; this.swayV[j] += (-this.sway[j] * 24 - this.swayV[j] * 5.5) * e; this.sway[j] += this.swayV[j] * e; }
    }
    this.phase += dt * (0.95 + 1.5 * this.bass + (rise ? 1.1 : 0)); this.drift = add(this.drift, [0.10 * dt, -0.16 * dt, 0.05 * dt]); this._aim(Math.min(1, u));

    // jellyfish: each clenches as a wave gets to it, and now and then by itself
    for (const J of this.jel) {
      const here = [J.p[0], J.p[1] + J.y, J.p[2]]; let go = 0; for (const w of this.waves) { const t = Math.max(0, len(sub(here, w.o)) - 1.5) / CW; if (w.t >= t && w.t - dt < t) go = Math.max(go, w.s); }
      J.idle -= dt; if (J.idle < 0 && !go) { go = 0.55; J.idle = 2.6 + 2.5 * this.rnd(); } if (go) { J.to = Math.max(J.to, go); J.idle = Math.max(J.idle, 1.6); }
      J.to = Math.max(0, J.to - dt * 7); J.c += ((J.to > 0 ? 1 : 0) * 1.0 - J.c) * (J.to > 0 ? ex(20) : ex(3.4)); J.vy += ((J.to > 0 ? 3.2 : 0) - 0.05 - J.y * 0.5 - J.vy * 1.9) * dt; J.y = clamp(J.y + J.vy * dt, -2, 2);
      J.lean[0] += (clamp(-0.10 * this.swellV[0] + 0.14 * Math.sin(this.time * 0.3 + J.seed * 30), -0.6, 0.6) - J.lean[0]) * ex(3); J.lean[1] += (clamp(-0.10 * this.swellV[2] + 0.14 * Math.cos(this.time * 0.26 + J.seed * 50), -0.6, 0.6) - J.lean[1]) * ex(3);
      J.glow *= Math.exp(-dt * 1.45); J.at = [J.p[0] + this.swell[0] * 0.55, J.p[1] + J.y * 0.8 + this.swell[1] * 0.55, J.p[2] + this.swell[2] * 0.55];
    }
    if (h.note) {
      let best = null, bd = 9; for (const J of this.jel) { const a = sub(J.at, C.p), z = dot(a, C.f); if (!J.size || z < 2.2 || z > 26 || Math.abs(dot(a, C.r)) > 0.88 * z * C.tan[0] || Math.abs(dot(a, C.u) - 0.2) > 0.86 * z * C.tan[1]) continue; const d = Math.abs(J.slot - clamp(h.pitch * 1.15 - 0.05)) + 0.22 * J.glow + 0.006 * len(sub(J.p, C.p)); if (d < bd) { bd = d; best = J; } }
      if (best) { best.glow = Math.max(best.glow, 0.65 + 0.35 * h.note); best.tint = hue(h.pitch * 1.1 - 0.05); }
    }
    if (rise) { const W = this.W; for (const J of this.jel) { const a = dot(sub(J.at, W.p), W.f); if (!J.woke && (a < 5 || this.riseT > 0.1 + len(sub(J.at, W.p)) / 20)) { J.woke = 1; J.glow = 1; } if (J.woke) J.glow = Math.max(J.glow, 0.72 * Math.exp(-this.riseT * 0.06) * (0.85 + 0.15 * Math.sin(this.time * 3 + J.seed * 20))); } } else for (const J of this.jel) J.woke = 0;

    // the shoal
    const F = this.shoal; if (h.snare) { this.snareT = 0; this.snare = h.snare; F.to += (this.rnd() < 0.5 ? -1 : 1) * (1.9 + 0.7 * this.rnd()); F.tight = 0.62; F.v = 4.2; }
    this.snare *= Math.exp(-dt * 7.5); F.v += (0.9 - F.v) * ex(2.6); F.tight += (1 - F.tight) * ex(1.8); F.yaw += (F.to - F.yaw) * ex(9); F.to += dt * 0.12; const fd = [Math.cos(F.yaw), 0, Math.sin(F.yaw)];
    { const q = this.S.shoal, a = Math.max(0.52, this.asp); F.home = add(add(add(C.p, C.f, q[2]), C.r, q[0] * q[2] * C.tan[1] * a), C.u, q[1] * q[2] * C.tan[1]); } F.c = add(F.c, fd, F.v * dt); for (let j = 0; j < 3; j++) F.c[j] += (F.home[j] - F.c[j]) * ex(1.5);
    this._swim(dt);
    // sparks of plankton, near the lens
    const Z = this.sparkData; for (let i = 0; i < SPARKS; i++) Z[i * 8 + 4] += dt;
    if (h.hat) { this.noteC++; const a = this.noteC * 2.4, d = 3.0 + 1.2 * this.rnd(), c = add(add(add(C.p, C.f, d), C.r, Math.cos(a) * 0.66 * d * C.tan[0]), C.u, (Math.sin(a) * 0.45 - 0.28) * d * C.tan[1]); for (let i = 0; i < (PHONE ? 9 : 13); i++) { const q = (this.sparkN++ % SPARKS) * 8, r = () => this.rnd() + this.rnd() - 1, k = this.rnd(); Z.set([c[0] + r() * 0.55, c[1] + r() * 0.42, c[2] + r() * 0.55, 0.028 + 0.034 * k * k, 0, this.rnd(), 0.55 + 0.45 * h.hat, k], q); } }
  }

  /** Put every fish in its place in the shoal. */
  _swim(dt) {
    const F = this.shoal, D = this.fishData, swx = this.swell[0] * 0.5, swy = this.swell[1] * 0.5, swz = this.swell[2] * 0.5, rate = 1 - Math.exp(-dt * 13), cy = Math.cos(F.yaw), sy = Math.sin(F.yaw), decay = Math.exp(-dt * 5.5);
    this.fish.forEach((f, i) => {
      const o = f.o, t = this.time * 0.35 * f.w + f.seed * 40, along = (o[0] + 0.14 * Math.sin(t)) * 2.9 * (2 - F.tight), ac = (o[2] + 0.16 * Math.cos(t * 1.3)) * 1.55 * F.tight, late = 0.10 * (1 - o[0]), turned = this.snareT > late ? F.to : f.yaw, was = f.yaw;
      f.yaw += (turned - f.yaw) * rate; const sp = Math.min(1, Math.abs(f.yaw - was) / Math.max(dt, 1e-3) * 0.10); f.fl = Math.max(f.fl * decay, sp); const q = i * 8, yy = f.yaw + 0.10 * Math.sin(t * 2.1);
      D[q] = F.c[0] + cy * along - sy * ac + swx; D[q + 1] = F.c[1] + (o[1] + 0.12 * Math.sin(t * 1.7)) * 1.25 * F.tight + 0.5 * o[0] * o[0] + swy; D[q + 2] = F.c[2] + sy * along + cy * ac + swz; D[q + 3] = f.fl * (f.seed > 0.5 ? 1 : -1); D[q + 4] = Math.cos(yy); D[q + 5] = 0.10 * Math.sin(t * 1.1); D[q + 6] = Math.sin(yy); D[q + 7] = f.seed;
    });
  }

  _whale() {
    const M = new Mesh(), lite = PHONE ? 0.62 : 1, nu = Math.round(226 * lite), nv = Math.round(132 * lite) + 1, S = (i) => { const t = i / (nu - 1); return 0.62 * t * t * (1.5 - 0.5 * t) + 0.38 * t; }, TH = (j) => (j / (nv - 1)) * TAU;
    M.sheet(nu, nv, (i, j) => (i ? body(S(i), TH(j)) : [L * 0.5 + 0.02, -0.105, 0]), (i, j) => { const s = S(i), a = Math.min(TH(j), TAU - TH(j)); return [[s, j / (nv - 1)], [0, 0, 1 - 0.50 * Math.exp(-(((s - 0.322) / 0.050) ** 2) - (((a - 2.10) / 0.34) ** 2))]]; }, { wrap: true, out: 1 });
    // turn the normals outwards, whichever way the sheet was wound
    for (let i = 0; i < M.n; i++) { const q = i * 11, s = M.v[q + 4] * M.v[q + 1] + M.v[q + 5] * M.v[q + 2]; if (s < 0) { M.v[q + 3] *= -1; M.v[q + 4] *= -1; M.v[q + 5] *= -1; } }
    // blades: rows across the span, each a rounded foil from its leading to its trailing edge
    const yt = (x) => 3.1 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    const blade = (rows, n, row, part, mat, uv, ao) => { const o = M.n; M.sheet(rows, n + 1, (i, j) => { const r = row(i / (rows - 1)), a = (j / n) * TAU, x = 0.5 - 0.5 * Math.cos(a), h = yt(x) * (a < PI ? 1 : -1) * r.th; return [r.x - x * r.ch + r.n[0] * h, r.y + (r.on ? r.on(r.x - x * r.ch) : 0) + r.n[1] * h, r.z + r.n[2] * h]; }, (i, j) => { const r = row(i / (rows - 1)), a = (j / n) * TAU, x = 0.5 - 0.5 * Math.cos(a); return [uv(r, x, i / (rows - 1)), [part, mat, ao(r, x, i / (rows - 1))]]; }, { wrap: true });
      for (let i = 0; i < rows; i++) for (let j = 0; j <= n; j++) { const q = (o + i * (n + 1) + j) * 11, r = row(i / (rows - 1)), a = (j / n) * TAU, s = a < PI ? 1 : -1, sn = Math.abs(Math.sin(a)) * s * 0.6, d = M.v[q + 3] * (r.n[0] * sn + Math.cos(a) * 0.4) + M.v[q + 4] * r.n[1] * sn + M.v[q + 5] * r.n[2] * sn; if (d < 0) { M.v[q + 3] *= -1; M.v[q + 4] *= -1; M.v[q + 5] *= -1; } } };
    // a flipper: its root ring lies on the flank, and sweeps up in one curve into a tapering foil
    const foil = (t, a) => { const knob = 0.060 * Math.max(0, Math.sin(t * 9.6 * PI)) * sstep(0.14, 0.24, t) * (1 - 0.5 * t), ch = (1.00 + 0.24 * Math.sin(clamp(t * 2.0) * PI) - 0.80 * t) * Math.sqrt(Math.max(0, 1 - t ** 8)) + 0.006, x = 0.5 - 0.5 * Math.cos(a), th = 0.105 * ch + 0.42 * sstep(0.46, 0.10, t), lx = 0.50 - 0.95 * t * t + knob; return [[lx - x * (ch + knob), yt(x) * (a < PI ? 1 : -1) * th, t * 4.5], ch]; };
    const rest = (q, sd) => { const v = add(add(add(FO, REST[0], q[0]), REST[1], q[1]), REST[2], q[2]); return [v[0], v[1], v[2] * sd]; }, T0 = 0.20, nf = PHONE ? 20 : 32, rf = Math.round(70 * lite), r0 = PHONE ? 8 : 12;
    for (const [k, sd] of [[1, 1], [2, -1]]) {
      const ringAt = (a, q) => { const e = body(SHOULDER[0] - Math.cos(a) * 0.088 * q, SHOULDER[1] - Math.sin(a) * 0.46 * q + 0.03 * Math.cos(a)); return [e[0], e[1], e[2] * sd]; };
      const at = (i, j) => { const a = (j / nf) * TAU; if (i >= r0) return rest(foil(mix(T0, 1, ((i - r0) / (rf - 1 - r0))), a)[0], sd);
        const u = i / r0, P0 = ringAt(a, 1), m0 = sub(ringAt(a, 0.45), P0).map((v) => v * 2.4), P1 = rest(foil(T0, a)[0], sd), m1 = sub(P1, rest(foil(T0 - 0.02, a)[0], sd)).map((v) => v * 7), u2 = u * u, u3 = u2 * u; return [0, 1, 2].map((c) => (2 * u3 - 3 * u2 + 1) * P0[c] + (u3 - 2 * u2 + u) * m0[c] + (3 * u2 - 2 * u3) * P1[c] + (u3 - u2) * m1[c]); };
      const o = M.n, span = (i) => (i >= r0 ? mix(T0, 1, (i - r0) / (rf - 1 - r0)) : 0);
      M.sheet(rf, nf + 1, at, (i, j) => { return [onSkin(at(i, j)), [k, 0, Math.min(1, i >= r0 ? span(i) : 0.10 + 0.10 * (i / r0) ** 2)]]; }, { wrap: true });
      for (let i = 0; i < rf; i++) { let c = [0, 0, 0]; for (let j = 0; j < nf; j++) c = add(c, M.v.slice((o + i * (nf + 1) + j) * 11, (o + i * (nf + 1) + j) * 11 + 3), 1 / nf); for (let j = 0; j <= nf; j++) { const q = (o + i * (nf + 1) + j) * 11, N = [M.v[q + 3], M.v[q + 4], M.v[q + 5]]; let w;
        if (i === 0) { const a = (j / nf) * TAU, F = skinAt(SHOULDER[0] - Math.cos(a) * 0.088, SHOULDER[1] - Math.sin(a) * 0.46 + 0.03 * Math.cos(a)); w = [F.n[0], F.n[1], F.n[2] * sd]; M.v[q + 3] = w[0]; M.v[q + 4] = w[1]; M.v[q + 5] = w[2]; for (let e = 0; e < 3; e++) M.v[q + e] -= w[e] * 0.012; continue; }
        w = add(sub([M.v[q], M.v[q + 1], M.v[q + 2]], c), i < r0 ? [0, 0, sd] : [0, 0, 0], 0.15); if (dot(N, w) < 0) for (let e = 3; e < 6; e++) M.v[q + e] *= -1; } }
    }
    const fk = (t) => { const z = (t * 2 - 1), a = Math.abs(z), le = 0.72 - 2.05 * a ** 1.5, tr = mix(-0.66, -1.40, a ** 1.9) - 0.17 * Math.sin(PI * a) + 0.34 * Math.exp(-((a / 0.055) ** 2)) + 0.018 * Math.sin(a * 46) * sstep(0.1, 0.3, a); return { x: le, ch: Math.max(0.01, le - tr), y: 0, z: z * 2.35, th: (0.20 * (1 - a) ** 1.4 + 0.030) * Math.sqrt(Math.max(0, 1 - a ** 8)) + 0.003, n: [0, 1, 0], a }; };
    blade(Math.round(104 * lite), 30, fk, 3, 0, (r, x) => [r.z + 21, x * r.ch + 6], (r, x) => Math.max(x ** 3 * 0.9, r.a));
    { const s0 = 0.592, on = (x) => body(0.5 - x / L, 0)[1]; blade(26, 30, (t) => { const e = Math.sqrt(Math.max(0, 1 - t ** 3.2)), ch = (1.30 * (1 - t) ** 1.5 + 0.34) * e + 0.006; return { x: L * (0.5 - s0) - 1.05 * t ** 1.5 - 0.10 * (1 - e), ch, on, y: -0.12 + 0.44 * Math.sin(t * 1.5), z: 0, th: 0.13 * e + 0.42 * (1 - t) ** 2.2, n: [0, 0, 1], t }; }, 0, 0, (r, x) => [s0 + 0.01 + x * 0.06, 0.035 + 0.05 * r.t], (r, x, t) => 0.8 + 0.5 * t); }
    M.solid = [M.i.length, M.n];               // what casts a shadow
    // domes: knobs on the jaws
    const frame = skinAt;
    const dome = (F, r, h, rings, seg, shape, g, sheetn) => { const at = (i, j) => { const q = shape(i / (rings - 1)), a = (j / seg) * TAU, rr = q[0] * r * (1 + (q[2] || 0) * Math.cos(a * 7)); return add(add(add(F.p, F.t, Math.cos(a) * rr), F.b, Math.sin(a) * rr), F.n, q[1] * h); }; const o = M.n; M.sheet(rings, seg + 1, at, (i, j) => g(i / (rings - 1), (j / seg) * TAU), { wrap: true });
      for (let i = o; i < M.n; i++) { const q = i * 11, c = add([M.v[q], M.v[q + 1], M.v[q + 2]], F.p, -1), d = add(c, F.n, r * 0.6), w = M.v[q + 3] * d[0] + M.v[q + 4] * d[1] + M.v[q + 5] * d[2]; if (w < 0 && !sheetn) { M.v[q + 3] *= -1; M.v[q + 4] *= -1; M.v[q + 5] *= -1; } } };
    const knobs = []; for (const sd of [1, -1]) { for (let i = 0; i < 9; i++) { const s = 0.018 + 0.021 * i; knobs.push([s, sd * (mouth(s) - 0.22), 0.058]); if (i < 7) knobs.push([s + 0.012, sd * (mouth(s) - 0.54), 0.046]); if (i < 6) knobs.push([s + 0.004, sd * (mouth(s) + 0.24 + 0.05 * (i % 2)), 0.050]); } } for (let i = 0; i < 6; i++) knobs.push([0.022 + 0.022 * i, 0.0, 0.050]);
    for (const [s, th, r] of knobs) { const F = frame(s, th), u = ((th / TAU) + 1) % 1; dome(F, r * 1.5, r * 0.62, 7, 12, (t) => [t, (Math.cos(t * PI) * 0.5 + 0.5) * 1.05 - 0.05], (t, a) => [[s + Math.cos(a) * t * r * 1.5 / L * 0.5, u], [0, 0, 1]]); }
    // barnacles: low crusted cones, crowded in ragged patches and sunk into the skin
    const rnd = (() => { let q = 9; return () => (q = (q * 16807) % 2147483647) / 2147483647; })(), seg = PHONE ? 6 : 8;
    const barn = (F, r, part, id) => { const o = M.n, lean = [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5], sq = 0.75 + 0.5 * rnd(), ph = rnd() * 6, hh = 0.42 + 0.35 * rnd(), P = [[1.15, -0.22, 0], [0.72, 0.55, 0.1], [0.42, 0.95, 0.15], [0.30, 0.55, 1]]; M.sheet(4, seg + 1, (i, j) => { const a = (j / seg) * TAU + ph, rr = P[i][0] * r * (1 + 0.20 * Math.sin(a * 3 + ph) + 0.14 * Math.sin(a * 2 + 2 * ph)); return add(add(add(F.p, F.t, Math.cos(a) * rr * sq + lean[0] * P[i][1] * r), F.b, Math.sin(a) * rr + lean[1] * P[i][1] * r), F.n, P[i][1] * r * hh); }, (i) => [[P[i][2], id], [part, 2, i === 3 ? 0.3 : i === 0 ? 0.55 : 1]], { wrap: true });
      for (let i = o; i < M.n; i++) { const q = i * 11; if (M.v[q + 3] * F.n[0] + M.v[q + 4] * F.n[1] + M.v[q + 5] * F.n[2] < 0) { M.v[q + 3] *= -1; M.v[q + 4] *= -1; M.v[q + 5] *= -1; } } };
    for (const [s, th, sp, n] of CROWD) { const pts = [[0, 0]]; for (let i = 0; i < n * (PHONE ? 0.4 : 1); i++) { const c = pts[Math.floor(rnd() * pts.length)], a = rnd() * TAU, d = 0.10 + 0.16 * rnd(); let q = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]; const l = Math.hypot(...q); if (l > 1) q = [q[0] / l * rnd(), q[1] / l * rnd()]; pts.push(q); const u = clamp(s + q[0] * sp, 0.006, 0.97); barn(frame(u, th + q[1] * sp * L / Math.max(0.3, prof(u, 3) * L)), (0.010 + 0.017 * rnd() ** 2.5) * (1.15 - 0.4 * l), 0, rnd()); } }
    for (const [k, sd] of [[1, 1], [2, -1]]) for (let i = 0; i < (PHONE ? 50 : 150); i++) { const t = (Math.floor(rnd() * 8) + 1.5 + (rnd() - 0.5) * 0.55) / 9.6, a = (rnd() - 0.5) * 0.9 + (rnd() < 0.5 ? 0 : 0), A = (a + TAU) % TAU, P = rest(foil(t, A)[0], sd), Q = rest(foil(t, (A + 0.05) % TAU)[0], sd), z = [REST[2][0], REST[2][1], REST[2][2] * sd]; let n = nrm(cross(sub(Q, P), z)), out = [REST[0][0], REST[0][1], REST[0][2] * sd]; if (dot(n, out) < 0) n = n.map((v) => -v); const tt = nrm(cross(n, z)); barn({ p: P, n, t: tt, b: cross(n, tt) }, 0.009 + 0.014 * rnd() ** 2, k, rnd()); }
    // the eye: a dark ball under heavy lids
    for (const sd of [1, -1]) {
      const F = frame(0.2585, sd * 1.735), ax = nrm(add([1, 0.16, 0], F.n, -F.n[0] - 0.16 * F.n[1])); let bx = nrm(cross(F.n, ax)); if (bx[1] < 0) bx = bx.map((v) => -v); const ns = 36, R = 0.21, v0 = ((sd * 1.735 / TAU) + 1) % 1;
      // along the lids: how far out, how high off the skin; the upper lid hangs over the ball
      const lid = [[1.0, -0.020, -0.020], [0.80, 0.002, 0.000], [0.66, 0.020, 0.010], [0.55, 0.026, 0.014], [0.49, 0.018, 0.010], [0.44, 0.032, 0.016], [0.37, 0.042, 0.022], [0.315, 0.040, 0.022], [0.285, 0.026, 0.014], [0.28, -0.02, -0.02]];
      const q0 = M.n; M.sheet(lid.length, ns + 1, (i, j) => { const a = (j / ns) * TAU, l = lid[i], c = Math.cos(a), sn = Math.sin(a), up = 0.5 + 0.5 * sn, sq = mix(0.95, sn > 0 ? 0.42 : 0.50, sstep(0.95, 0.35, l[0])), pinch = 1 + 0.16 * Math.abs(c) ** 6 * sstep(0.8, 0.3, l[0]); return add(add(add(F.p, ax, c * l[0] * R * pinch), bx, sn * l[0] * R * sq + 0.006 * sstep(0.8, 0.3, l[0])), F.n, mix(l[2], l[1], up) * (1 - 0.35 * c * c)); }, (i, j) => { const a = (j / ns) * TAU, l = lid[i]; return [[0.2585 - Math.cos(a) * l[0] * R / L, v0 - sd * Math.sin(a) * l[0] * R * 0.8 / (TAU * 1.37)], [0, 0, [1, 1, 1, 0.9, 0.45, 0.9, 1, 0.8, 0.35, 0.1][i]]]; }, { wrap: true });
      for (let i = q0; i < M.n; i++) { const q = i * 11, d = M.v[q + 3] * F.n[0] + M.v[q + 4] * F.n[1] + M.v[q + 5] * F.n[2]; if (d < 0) { M.v[q + 3] *= -1; M.v[q + 4] *= -1; M.v[q + 5] *= -1; } const e = onSkin([M.v[q], M.v[q + 1], M.v[q + 2]]); M.v[q + 6] = e[0]; M.v[q + 7] = e[1]; }
      const c = add(F.p, F.n, -0.042), r = 0.068; M.sheet(12, 29, (i, j) => { const t = i / 11 * 1.45, a = (j / 28) * TAU; return add(add(add(c, ax, Math.cos(a) * Math.sin(t) * r), bx, Math.sin(a) * Math.sin(t) * r), F.n, Math.cos(t) * r); }, (i, j) => { const t = i / 11, a = (j / 28) * TAU; return [[Math.cos(a) * t, Math.sin(a) * t], [0, 1, 0.5 + 0.5 * clamp(0.9 - Math.sin(a) * t * 1.6)]]; }, { normal: (i, j) => { const t = i / 11 * 1.45, a = (j / 28) * TAU; return add(add(ax.map((v) => v * Math.cos(a) * Math.sin(t)), bx, Math.sin(a) * Math.sin(t)), F.n, Math.cos(t)); } });
    }
    return M;
  }

  _reef() {
    const M = new Mesh(), nx = PHONE ? 130 : 250, nt = PHONE ? 110 : 190, X = (i) => mix(-88, 88, i / (nx - 1)), TT = (j) => { const t = j / (nt - 1); return t; }, AO = new Map(), key = (i, j) => i * 1000 + j;
    M.sheet(nx, nt, (i, j) => { const g = ground(X(i), TT(j)); AO.set(key(i, j), g.ao); return g.p; }, (i, j) => [[0, 0], [0, 0, AO.get(key(i, j))]]);
    const V = M.v, P = (k) => [V[k * 11], V[k * 11 + 1], V[k * 11 + 2]], N = (k) => [V[k * 11 + 3], V[k * 11 + 4], V[k * 11 + 5]], land = M.n; { const k = Math.floor(nx / 2) * nt + Math.floor(nt / 2); if (N(k)[1] < 0) for (let i = 0; i < land; i++) for (let c = 3; c < 6; c++) V[i * 11 + c] *= -1; }
    let q = 5; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, spots = []; for (let i = 0; i < land; i++) { const p = P(i), n = N(i); if (Math.abs(p[0]) < 40 && Math.abs(p[2]) < 36) spots.push([p, n]); } const pick = (f) => { for (let t = 0; t < 300; t++) { const s = spots[Math.floor(rnd() * spots.length)]; if (f(s[0], s[1])) return s; } return null; };
    const strip = (pts, w, side, mat, h0, k) => { let a = -1, b = -1; pts.forEach((p, i) => { const t = i / (pts.length - 1), d = nrm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), s = nrm(cross(d, side)), n = nrm(cross(s, d)), ww = w(t), e = M.vert(add(p, s, ww), n, [0, t], [mat, h0 > 0 ? h0 * t + 0.001 : 0, k]), f = M.vert(add(p, s, -ww), n, [1, t], [mat, h0 > 0 ? h0 * t + 0.001 : 0, k]); if (a >= 0) M.i.push(a, b, f, a, f, e); a = e; b = f; }); };
    // sea fans: flat trees spread across the current
    for (let c = 0; c < (PHONE ? 30 : 64); c++) { const s = pick((p, n) => (n[1] > 0.25 && p[1] > -24 && fbm(p[0] * 0.15, p[1] * 0.1, p[2] * 0.15, 2) > 0.36)); if (!s) continue; const [o, n] = s, up = nrm(add(n, [0, 1.2, 0])), a = rnd() * TAU, ax = nrm(cross(up, [Math.cos(a), 0, Math.sin(a)])), fc = cross(ax, up), H = 0.6 + 1.3 * rnd(), ht = [0];
      const grow = (p, d, l, w, lv) => { const pts = []; let x = p, g = d; for (let i = 0; i < 4; i++) { pts.push(x); g += (rnd() - 0.5) * 0.28; x = add(add(x, up, Math.cos(g) * l / 3), ax, Math.sin(g) * l / 3); } strip(pts, (t) => w * (1 - 0.35 * t), fc, 1, 0, 0.75); if (lv < 4) for (let b = 0; b < (lv < 2 ? 3 : 2); b++) grow(pts[1 + Math.floor(rnd() * 3)], g + (b - (lv < 2 ? 1 : 0.5)) * (0.55 + 0.3 * rnd()), l * (0.66 + 0.15 * rnd()), w * 0.62, lv + 1); };
      grow(add(o, n, -0.1), (rnd() - 0.5) * 0.4, H * 0.42, 0.045 * H, 0); }
    // tube sponges
    for (let c = 0; c < (PHONE ? 26 : 62); c++) { const s = pick((p, n) => n[1] > 0.45 && p[1] > -25); if (!s) continue; const [o, n] = s, hu = rnd(); for (let k = 0; k < 3 + rnd() * 5; k++) { const a = rnd() * TAU, d = nrm(add(add(n, [0, 1.4, 0]), [Math.cos(a), 0, Math.sin(a)], 0.55 * rnd())), b = add(o, [Math.cos(a), 0, Math.sin(a)], 0.22 * rnd()), h = 0.45 + 0.9 * rnd(), r = 0.06 + 0.06 * rnd(), t = nrm(cross(d, [0.2, 0.1, 1])), e = cross(d, t), pr = [[0.75, -0.12], [0.8, 0.3], [1, 0.75], [1.12, 0.97], [1.0, 1.0], [0.72, 0.95], [0.6, 0.55]]; M.sheet(pr.length, 11, (i, j) => { const g = (j / 10) * TAU, q2 = pr[i][0] * r; return add(add(add(b, t, Math.cos(g) * q2), e, Math.sin(g) * q2), d, pr[i][1] * h); }, (i, j) => [[j / 10, hu], [2, 0, i > 4 ? 0.15 : 0.35 + 0.65 * clamp(pr[i][1])]], { wrap: true, out: -1 }); } }
    // weed: long straps in clumps that the water bends
    for (let c = 0; c < (PHONE ? 30 : 74); c++) { const s = pick((p, n) => n[1] > 0.4 && p[1] > -22 && p[1] < 7); if (!s) continue; const [o, n] = s; for (let k = 0; k < 7; k++) { const a = rnd() * TAU, b = add(o, [Math.cos(a), -0.15, Math.sin(a)], 0.4 * rnd()), h = 1.6 + 3.4 * rnd(), fc = [Math.cos(a * 3), 0, Math.sin(a * 3)], tilt = (rnd() - 0.5) * 0.5; strip(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [b[0] + Math.cos(a) * tilt * h * t * t + 0.05 * Math.sin(t * 9 + a), b[1] + h * t, b[2] + Math.sin(a) * tilt * h * t * t]; }), (t) => (0.055 + 0.03 * Math.sin(t * 40 + a)) * Math.sin(Math.min(1, t * 6 + 0.15) * 1.57) * (1 - t ** 4) + 0.004, fc, 3, h, 0.35 + 0.65 * rnd()); } }
    return M;
  }

  _upload(data, index, sizes, stride) { const gl = this.k.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW); let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n; }); return { vao, n: index.length, bufs: [vb, ib] }; }

  _geometry() {
    const gl = this.k.gl, W = this._whale(), R = this._reef(), g = this.geo = {}; g.whale = this._upload(W.v, W.i, [3, 3, 2, 3], 11); g.rock = this._upload(R.v, R.i, [3, 3, 2, 3], 11);
    // a fish: a slim body with a forked tail and a fin
    const F = new Mesh(), pr = [[0.5, 0.008, 0.006], [0.46, 0.045, 0.026], [0.36, 0.085, 0.045], [0.18, 0.115, 0.055], [-0.02, 0.105, 0.048], [-0.2, 0.066, 0.030], [-0.34, 0.030, 0.013], [-0.38, 0.026, 0.008]], fn = PHONE ? 7 : 9;
    F.sheet(pr.length, fn, (i, j) => { const a = (j / (fn - 1)) * TAU; return [pr[i][0], Math.cos(a) * pr[i][1], Math.sin(a) * pr[i][2]]; }, () => [[0, 0], [0, 0, 0]], { wrap: true }); for (let i = 0; i < F.n; i++) { const q = i * 11; if (F.v[q + 4] * F.v[q + 1] + F.v[q + 5] * F.v[q + 2] < 0) { F.v[q + 3] *= -1; F.v[q + 4] *= -1; F.v[q + 5] *= -1; } }
    const tri = (...p) => { p.forEach((x) => F.vert([...x, 0], [0, 0.2, 0.98], [0, 0], [0, 0, 0])); F.i.push(F.n - 3, F.n - 2, F.n - 1); }; tri([-0.36, 0.0], [-0.56, 0.13], [-0.45, 0.0]); tri([-0.36, 0.0], [-0.45, 0.0], [-0.56, -0.13]); tri([0.10, 0.10], [-0.08, 0.165], [-0.10, 0.09]);
    const d = []; for (let i = 0; i < F.n; i++) d.push(...F.v.slice(i * 11, i * 11 + 6)); g.fish = this._upload(d, F.i, [3, 3], 6); g.fish.inst = this._inst([4, 5], this.fishData);
    gl.bindVertexArray(g.spark = gl.createVertexArray()); g.sparkBuf = this._inst([0, 1], this.sparkData);
    // a jellyfish: sheets given by where they are on the animal
    const J = [], I = [], lay = (k, nu, nv, f) => { const o = J.length / 4; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) J.push(k, ...f(i / (nu - 1), j / (nv - 1))); for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = o + i * nv + j; I.push(a, a + nv, a + nv + 1, a, a + nv + 1, a + 1); } }, li = PHONE ? 0.6 : 1, T = PHONE ? 14 : 24;
    for (let k = 0; k < T; k++) lay(3, PHONE ? 15 : 22, 2, (u, v) => [u, ((k + 0.5) / T) * TAU, v * 2 - 1]);
    for (let k = 0; k < 4; k++) lay(2, Math.round(76 * li), 5, (u, v) => [u, (k / 4) * TAU, v * 2 - 1]);
    lay(1, Math.round(12 * li), Math.round(42 * li), (u, v) => [u * 0.94, v * TAU, 0]); const bell = [I.length, J.length / 4]; lay(0, Math.round(20 * li), PHONE ? 65 : 81, (u, v) => [u, v * TAU, 0]);
    g.jelly = this._upload(J, I, [4], 4); gl.bindVertexArray(this.k.h.vao); g.jelly.bell = bell[0]; g.whale.solid = W.solid[0]; this.verts = W.n + W.solid[1] + R.n + F.n * FISH + (J.length / 2 - bell[1]) * JELLIES + (SNOW + SPARKS) * 6;
  }
  _inst(at, data) { const gl = this.k.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); at.forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(a, 1); }); return b; }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k, mip = (t, aniso = 8) => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, aniso); };
    if (!this.noise) { this.noise = k.target(512, 512, { wrap: 'repeat', format: 'rgba8' }); k.pass(this.pNoise, {}, this.noise); mip(this.noise); this.caus = k.target(512, 512, { wrap: 'repeat', format: 'rgba8' }); k.pass(this.pCaus, {}, this.caus); mip(this.caus); const n = PHONE ? 1024 : 2048; this.skin = k.target(n, n / 2, { wrap: 'repeat' }); k.pass(this.pSkin, {}, this.skin); mip(this.skin); }
    if (!this.geo) this._geometry();
    if (!this.sm) {
      const N = PHONE || detail === 0 ? 1024 : 1536, tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, N, N);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.sm = { tex, fbo, W: N, H: N };
    }
    if (this.rt?.W === W && this.rt.H === H) return; this._freeSized();
    const scene = k.target(W, H), fmt = scene.format === 'rgba8' ? gl.RGBA8 : gl.RGBA16F, can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES), samples = Math.min(detail === 0 || PHONE ? 2 : 4, can?.[0] || 0), rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; }, ms = { W, H, fbo: gl.createFramebuffer(), c: rb(fmt), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const q = (n) => [Math.ceil(W / n), Math.ceil(H / n)]; this.rt = { W, H, scene, ms, vol: k.target(...q(3)), vol2: k.target(...q(3)), pre: k.target(W, H), blur: k.target(...q(2)) };
  }
  _freeSized() { if (!this.rt) return; const k = this.k, gl = k.gl, r = this.rt; for (const t of [r.scene, r.vol, r.vol2, r.pre, r.blur]) k.free(t); gl.deleteFramebuffer(r.ms.fbo); gl.deleteRenderbuffer(r.ms.c); gl.deleteRenderbuffer(r.ms.d); this.rt = null; }
  release() {
    const gl = this.k?.gl; if (gl) {
      this._freeSized(); const g = this.geo; if (g) { for (const m of [g.whale, g.rock, g.fish, g.jelly]) { gl.deleteVertexArray(m.vao); m.bufs.forEach((b) => gl.deleteBuffer(b)); } gl.deleteBuffer(g.fish.inst); gl.deleteBuffer(g.sparkBuf); gl.deleteVertexArray(g.spark); this.geo = null; }
      if (this.sm) { gl.deleteTexture(this.sm.tex); gl.deleteFramebuffer(this.sm.fbo); this.sm = null; } for (const t of ['noise', 'caus', 'skin']) { this.k.free(this[t]); this[t] = null; }
    } this._clear();
  }

  _uniforms() {
    const { C, W } = this, y = this.time, sw = this.swell, Ld = nrm([0.30 + 0.045 * sw[0], -0.90, -0.20 + 0.045 * sw[2]]), Lr = nrm(cross(Ld, [0, 0, 1])), Lu = cross(Lr, Ld), b = this.bass, rum = 0.013 * b * b + 0.004 * b;
    const sx = this.sh[0] + rum * Math.sin(y * 57) + 0.5 * rum * Math.sin(y * 83 + 1), sy = this.sh[1] + rum * Math.sin(y * 64 + 2) + 0.5 * rum * Math.sin(y * 97);
    const Wm = [...W.f, ...W.u, ...W.z], fl = new Float32Array(18), ph = this.phase, flap = 0.10 * Math.sin(ph * 0.5) + this.flip[0] * 0.20; [1, -1].forEach((sd, i) => { const q = Math.sin(ph * 0.5 + (i ? 0.5 : 0)), now = flipFrame(0.52 + 0.14 * Math.sin(ph * 0.5 + 1 + 0.4 * i), 0.48 - flap - 0.08 * q - (this.S === RISE ? 0.12 : 0), 0.10 + 0.16 * q); // from the pose at rest to this one
      const m = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) { let v = 0; for (let k = 0; k < 3; k++) v += now[k][r] * REST[k][c]; m.push(v * (sd < 0 && (r === 2) !== (c === 2) ? -1 : 1)); } fl.set(m, i * 9); });
    const J = this.jel.map((j) => ({ j, d: dot(sub(j.at, C.p), C.f) })).sort((a, c) => c.d - a.d), q4 = (f) => new Float32Array(J.flatMap(({ j }) => f(j)));
    const lit = [...this.jel].filter((j) => j.size).sort((a, c) => c.glow / (8 + len(sub(c.at, C.p))) - a.glow / (8 + len(sub(a.at, C.p)))).slice(0, LAMPS), Lp = new Float32Array(LAMPS * 4), Lc = new Float32Array(LAMPS * 3); lit.forEach((j, i) => { Lp.set([j.at[0], j.at[1] + 0.3 * j.size, j.at[2], j.glow * j.size], i * 4); Lc.set(j.tint, i * 3); });
    return { uCam: C.p, uRight: C.r, uUp: C.u, uFwd: C.f, uTan: C.tan, uShift: [sx / Math.max(this.asp, 0.7), sy], uTime: y, uBass: b, uGain: (this.S.sun || 1) * 1.0, uLd: Ld, uLr: Lr, uLu: Lu, uLo: W.p, uNoise: this.noise, uCaus: this.caus, uSkin: this.skin, uSkinPx: [1 / this.skin.W, 1 / this.skin.H],
      uWv: new Float32Array(this.waves.flatMap((w) => [...w.o, w.t])), uWs: new Float32Array(this.waves.map((w) => w.s * (w.t < 4 ? 1 : 0))), uSwell: sw, uWm: Wm, uWo: W.p, uFl: fl, uFill: this.S === RISE ? 1.05 : this.asp < 1 ? 1.0 : 0.85, uArc: [0.11 * Math.sin(y * 0.41 + 0.6) + (this.S.arc || 0), 0.36 * Math.sin(y * 0.33 + 2.2), 0.36 * Math.sin(y * 0.27 + 1)], uStroke: [ph, 0.85 + 0.35 * b + (this.S === RISE ? 0.3 : 0), this.heave[0] * 0.55, this.S.bend * this.mir + 0.10 * Math.sin(y * 0.29)], uFlex: [-this.flip[0] * 0.6 - 0.12 * Math.cos(ph * 0.5), -Math.cos(ph - 2.3) * 0.75 - this.heave[1] * 0.10],
      uJp: q4((j) => [...j.at, j.size]), uJq: q4((j) => [j.c, j.glow + 0.10 + 0.05 * Math.sin(y * 0.9 + j.seed * 30), j.kind, j.seed]), uJt: q4((j) => [j.lean[0], j.lean[1], mix(2.2, 3.6, j.kind), mix(3.2, 6.2, j.seed)]), uJc: new Float32Array(J.flatMap(({ j }) => j.tint)), uLp: Lp, uLc: Lc, uSnare: this.snare, uHit: this.hit, uWake: this.wake * (this.S === RISE ? 1 : 0), uDrift: add(this.drift, sw, 1), uPx: C.tan[1] / this.k.H, uFocus: C.focus, uAper: this.S.ride ? 0.9 : this.S.focus ? 1.5 : 2.0 };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm(); const k = this.k;
    if (!k.ok || !k.ready(...[this.pWhale, this.pShadow, this.pSkin, this.pNoise, this.pCaus, this.pRock, this.pFish, this.pJelly, this.pSnow, this.pSpark, this.pBack, this.pVol, this.pSmooth, this.pPre, this.pBlur, this.pComp, this.pPost])) { ctx.fillStyle = '#02080e'; ctx.fillRect(0, 0, w, h); return; }
    const gl = k.gl; dt = clamp(dt || 0.016, 0.001, 0.1); if (Math.abs(w / h - this.asp) > 0.1) { this.asp = w / h; this._stage(); } this.asp = w / h; k.begin(w, h, BUDGET); this._targets(); this.step(audio, dt); const U = this._uniforms(), { geo, rt, sm } = this, draw = (m, n) => { gl.bindVertexArray(m.vao); n ? gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, n) : gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); k.use(this.pShadow, U, sm); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(geo.whale.vao); gl.drawElements(gl.TRIANGLES, geo.whale.solid, gl.UNSIGNED_INT, 0); U.uShadow = sm;
    k.use(this.pBack, U, rt.ms); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(k.h.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    k.use(this.pWhale, U, rt.ms); draw(geo.whale); gl.bindBuffer(gl.ARRAY_BUFFER, geo.fish.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fishData); k.use(this.pFish, U, rt.ms); draw(geo.fish, FISH); k.use(this.pRock, U, rt.ms); draw(geo.rock);
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); k.use(this.pJelly, { ...U, uDist: 0 }, rt.ms); draw(geo.jelly, JELLIES);
    gl.disable(gl.BLEND); gl.colorMask(false, false, false, true); k.use(this.pJelly, { ...U, uDist: 1 }, rt.ms); gl.drawElementsInstanced(gl.TRIANGLES, geo.jelly.n - geo.jelly.bell, gl.UNSIGNED_INT, geo.jelly.bell * 4, JELLIES); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(k.h.vao);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo); gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pVol, { ...U, uTex: rt.scene }, rt.vol); k.pass(this.pSmooth, { ...U, uTex: rt.vol, uDir: [1, 0] }, rt.vol2); k.pass(this.pSmooth, { ...U, uTex: rt.vol2, uDir: [0, 1] }, rt.vol);
    k.pass(this.pPre, { ...U, uTex: rt.scene, uVol: rt.vol }, rt.pre); k.pass(this.pBlur, { ...U, uTex: rt.pre }, rt.blur); k.pass(this.pComp, { ...U, uTex: rt.pre, uBlur: rt.blur }, rt.scene);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); k.use(this.pSnow, { ...U, uTex: rt.pre }, rt.scene); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, SNOW); gl.bindVertexArray(geo.spark); gl.bindBuffer(gl.ARRAY_BUFFER, geo.sparkBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sparkData); k.use(this.pSpark, { ...U, uTex: rt.pre }, rt.scene); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, SPARKS); gl.disable(gl.BLEND); gl.bindVertexArray(k.h.vao);
    k.pass(this.pPost, { ...U, uTex: rt.scene, uSrc: rt.pre }, null); k.blit(ctx, w, h);
  }
}
