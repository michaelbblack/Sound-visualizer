/**
 * Monolith Run: house-sized slabs of marble, travertine and granite topple one
 * into the next across a mirror-flat salt lake at dawn, without end.
 *
 * The run is always loaded: one slab hangs at its tipping point with all the
 * wreckage behind leaning on it. The music lets it go (see lib/hearing.js):
 *   kick    the hanging slab slams into the next within about 50 ms and
 *           everything leaning on it drops with it: sheets of water are driven
 *           out on both sides, stone dust bursts from the blow, a ring races
 *           over the lake. The slab struck is shoved up to its own tipping
 *           point and hangs there. Kicks close together fell several at once
 *   bass    a slow swell passes under the run and rocks every standing slab;
 *           its pitch sets how tall the slabs coming next rise from the lake
 *   snare   a standing slab cracks across and its top shears off sideways
 *   melody  slim brass rods beside the run are struck, one for each pitch:
 *           they flash, bend and ring the water at their feet
 *   hats    chips of stone skip away over the water
 *   drop    a tower three times as tall comes down lengthwise and sets off
 *           other runs out to the horizon (also now and then on a kick)
 * Without music the slab rocks on its edge, and once in a while one goes over.
 *
 * Nothing passes through anything, by construction: only the leading slab
 * moves freely. Each one behind it is laid, every frame, at exactly the angle
 * at which it touches the one in front (`touch`), so the pile is always solid.
 *
 * Per frame: a shadow map -> a map of the lake seen from above, holding
 * ripples, foam and contact shade -> a mirrored half-size view -> the view
 * itself with MSAA, tone mapped as it is drawn -> glare and grading.
 */
import { GLKit } from '../lib/glhost.js?v=15';
import { PHONE } from '../lib/stage.js?v=15';

const BUDGET = 1.9e6;
const LOOP = 256;            // the lake's textures repeat after this far, in metres
const STEP = 8;              // from one slab to the next
const BED = 0.55;            // depth of the lake
const AHEAD = 46, BEHIND = 40;
const MAP = 150;             // metres across the map of the lake
const TAU = 0.050;           // from kick to blow
const MAX_SLAB = 420, MAX_ROD = 48, MAX_SPR = 620, MAX_SHEET = 48, MAX_MARK = 250;
const SUN = ((v) => { const l = Math.hypot(...v); return v.map((x) => x / l); })([-0.70, 0.31, -0.58]);

const PALETTES = [ // zenith, upper, horizon, by the sun, sunlight, water
  [[0.060, 0.235, 0.330], [0.27, 0.50, 0.53], [0.80, 0.60, 0.46], [1.00, 0.56, 0.28], [3.3, 2.35, 1.50], [0.030, 0.33, 0.34]],
  [[0.070, 0.190, 0.340], [0.31, 0.43, 0.54], [0.82, 0.53, 0.44], [1.05, 0.46, 0.27], [3.4, 2.15, 1.36], [0.030, 0.27, 0.35]],
  [[0.050, 0.270, 0.320], [0.25, 0.53, 0.50], [0.77, 0.67, 0.48], [0.95, 0.64, 0.32], [3.2, 2.50, 1.65], [0.040, 0.35, 0.29]],
];

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const COMMON = `
uniform vec3 uCam, uRight, uUp, uFwd, uSun;
uniform vec2 uTan;
uniform vec3 uPal[6];
uniform float uMode;                 // 0 the view, 1 its mirror image, 2 from the sun
uniform vec3 uSC, uSR, uSU;          // middle, right and up of the sun's view
uniform sampler2D uNoise;
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sunPos(vec3 p) { p -= uSC; return vec3(dot(p, uSR) / 82.0, dot(p, uSU) / 36.0, -dot(p, uSun) / 130.0); }
vec4 project(vec3 p) {
  if (uMode > 1.5) return vec4(sunPos(p), 1.0);
  if (uMode > 0.5) p.y = -p.y;
  p -= uCam;
  float w = dot(p, uFwd);
  return vec4(dot(p, uRight) / uTan.x, dot(p, uUp) / uTan.y, w * 1.0006 - 1.2, w);
}
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0), a = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz));
  vec3 low = mix(mix(uPal[1], uPal[2], 0.42) * 1.14, uPal[2] * 1.03, a * a);
  vec3 c = mix(low, uPal[1], smoothstep(0.0, 0.30, h));
  c = mix(c, uPal[0], smoothstep(0.10, 0.80, h));
  return c + uPal[3] * (0.20 * pow(s, 8.0) * exp(-h * 2.2) + 0.45 * pow(s, 70.0));
}
vec3 hazed(vec3 c, vec3 p) {
  vec3 v = p - uCam; float d = length(v); v /= d;
  float f = 1.0 - exp(-pow(max(d - 14.0, 0.0) / 235.0, 1.30));
  return mix(c, skyBase(vec3(v.x, 0.02, v.z)) * 0.97, f * mix(1.0, 0.72, sat(p.y / 60.0)));
}
`;

const TONE = `float dith() { return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }
vec3 tone(vec3 c) {                  // the mirror keeps plain light, the view is finished here
  if (uMode > 0.5) return c;
  c *= 0.80;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(0.4545)) + dith();
}
`;

const SHADE = `
uniform sampler2DShadow uShadow;
uniform float uTexel;
float shadow(vec3 p) {
  vec3 q = sunPos(p), e = abs(q);
  float out1 = smoothstep(0.90, 1.0, max(e.x, max(e.y, e.z)));
  if (out1 >= 1.0) return 1.0;
  q = q * 0.5 + 0.5;
  vec2 t = vec2(uTexel, uTexel * 2.0);
  float s = texture(uShadow, q) * 2.0
    + texture(uShadow, q + vec3(t * vec2(1.1, 0.5), 0.0)) + texture(uShadow, q + vec3(t * vec2(-1.1, -0.5), 0.0))
    + texture(uShadow, q + vec3(t * vec2(-0.5, 1.1), 0.0)) + texture(uShadow, q + vec3(t * vec2(0.5, -1.1), 0.0));
  return mix(s / 6.0, 1.0, out1);
}
`;

const HASHES = `
uint h2(uvec2 p) { p = p * uvec2(1597334677u, 3812015801u); uint h = (p.x ^ p.y) * 1597334677u; h ^= h >> 15; return h * 2246822519u; }
`;

const NOISE_FRAG = `${HEAD}${HASHES}
in vec2 vUv;
out vec4 o;
float g(vec2 p, int per, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1), q = (i + c + per) % per;
    float a = float(h2(uvec2(q) + uvec2(s * 131, s * 57)) >> 8) * 3.7450704e-7;
    r[k] = dot(vec2(cos(a), sin(a)), f - vec2(c));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float fbm(vec2 p, int per, int s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * g(p * float(per), per, s + i); per *= 2; a *= 0.52; }
  return v;
}
void main() {
  vec2 w = vUv + 0.05 * vec2(fbm(vUv, 5, 70), fbm(vUv, 5, 80));
  float r = 1.0 - 3.4 * abs(fbm(w, 5, 21));
  o = vec4(0.5 + 0.95 * fbm(vUv, 4, 1), 0.5 + 0.95 * fbm(vUv, 14, 9), clamp(r, 0.0, 1.0), 0.5 + 0.95 * fbm(vUv, 8, 33));
}`;

// the plates a drying salt lake cracks into: distance to the rim, and a number each
const SALT_FRAG = `${HEAD}${HASHES}
in vec2 vUv;
out vec4 o;
vec2 at(ivec2 c, int n, int s) { uint h = h2(uvec2((c + n * 4) % n) + uint(s)); return vec2(float(h & 65535u), float(h >> 16)) / 65535.0; }
vec2 plates(vec2 p, int n, int s) {
  p *= float(n);
  ivec2 i = ivec2(floor(p)); float a = 9.0, b = 9.0, id = 0.0; vec2 na = vec2(0.0);
  for (int k = 0; k < 9; k++) {
    ivec2 c = i + ivec2(k % 3 - 1, k / 3 - 1); vec2 r = vec2(c) + 0.15 + 0.7 * at(c, n, s) - p; float d = dot(r, r);
    if (d < a) { a = d; na = r; id = at(c, n, s + 9).x; }
  }
  for (int k = 0; k < 25; k++) {
    ivec2 c = i + ivec2(k % 5 - 2, k / 5 - 2); vec2 r = vec2(c) + 0.15 + 0.7 * at(c, n, s) - p, e = r - na;
    if (dot(e, e) > 1e-4) b = min(b, dot(0.5 * (r + na), normalize(e)));
  }
  return vec2(b, id);
}
void main() { vec2 a = plates(vUv, 9, 3), b = plates(vUv, 31, 40); o = vec4(a.x, a.y, b.x, b.y); }`;

// ---- stone: slabs, towers, sheared tops and chips share a mesh and a shader

const SLAB_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aV;     // lattice: 2 and -2 are the faces, between is the middle
layout(location = 1) in vec4 aA;     // middle of the front foot, width
layout(location = 2) in vec4 aB;     // across, height
layout(location = 3) in vec4 aC;     // up, thickness
layout(location = 4) in vec4 aD;     // crack: height, slope, side kept, age
layout(location = 5) in vec4 aE;     // stone, seed, wet, how ragged
out vec3 vP, vL, vN;
flat out vec3 vX, vY;
flat out vec4 vD, vE, vS;
out float vR;
void main() {
  vec3 h = 0.5 * vec3(aA.w, aB.w, aC.w);
  float r0 = min(0.07, h.z * 0.3);
  vec3 q = mix(aV * (h - r0), sign(aV) * h, step(1.5, abs(aV)));
  // edges worn unevenly, with pieces knocked out of them
  vec2 e = vec2(q.y + q.x * 0.61, q.z * 0.8 + q.x * 0.37 - q.y * 0.21) * 0.11 + aE.y * vec2(5.3, 9.1);
  float c = textureLod(uNoise, e, 0.0).w, f = textureLod(uNoise, e * 2.7, 0.0).y;
  float r = min(r0 * (1.0 + min(aE.w, 1.3) * (0.15 * f + 2.3 * smoothstep(0.635, 0.665, c * 0.45 + f * 0.6))), h.z * 0.6);
  vec3 in1 = clamp(q, -h + r, h - r), n = q - in1;
  float l = length(n);
  n = l > 1e-5 ? n / l : vec3(0.0, 0.0, 1.0);
  q = in1 + n * r;
  if (aE.w > 1.9) {                             // a splinter: wedge-shaped, no two sides alike
    vec3 k = fract(aE.y * vec3(17.3, 31.7, 53.1)) - 0.5; float u = q.y / h.y;
    q.x = q.x * (0.62 - 0.38 * u) + k.x * h.x * u + k.y * q.z; q.z = q.z * (0.70 + 0.55 * k.z * u + 0.5 * q.x / h.x * k.y); q.y += k.z * 1.5 * q.x * h.y / h.x;
  }
  vR = 1.0 - max(abs(n.x), max(abs(n.y), abs(n.z)));
  q += vec3(0.0, h.y, -h.z);                    // y from the foot, z back from the front face
  if (aD.z != 0.0) {                            // broken: keep what lies on one side
    float y = aD.x + aD.y * q.x;
    q.y = aD.z > 0.0 ? min(q.y, y) : max(q.y, y);
  }
  vec3 az = cross(aB.xyz, aC.xyz);
  vL = q; vN = n; vX = aB.xyz; vY = aC.xyz; vD = aD; vE = aE;
  vS = vec4(aA.w, aB.w, aC.w, aA.y);
  vP = aA.xyz + aB.xyz * q.x + aC.xyz * q.y + az * q.z;
  gl_Position = project(vP);
}`;

const DEPTH_FRAG = `${HEAD}
out vec4 o;
void main() { o = vec4(1.0); }`;

const SLAB_FRAG = `${HEAD}${COMMON}${TONE}${SHADE}
in vec3 vP, vL, vN;
in float vR;
flat in vec3 vX, vY;
flat in vec4 vD, vE, vS;
uniform float uFine, uFlow;
out vec4 o;
void main() {
  vec3 p = vP, V = p - uCam;
  if (uMode > 0.5 && p.y < 0.0) discard;
  float d = length(V); V /= d;
  vec3 X = vX, Y = vY, Z = cross(X, Y), n = normalize(vN);
  float seed = vE.y, kind = vE.x;
  bool cut = vD.z != 0.0 && abs(vL.y - vD.x - vD.y * vL.x) < 0.012;
  if (cut) n = normalize(vec3(-vD.y, 1.0, 0.0)) * vD.z;
  // the stone is solid: each face shows a slice of it
  vec3 a = abs(n); vec3 T, B; vec2 uv;
  if (a.z > a.x && a.z > a.y) { T = X; B = Y; uv = vL.xy; }
  else if (a.x > a.y) { T = Z; B = Y; uv = vec2(vL.z + 0.43 * vL.x, vL.y); }
  else { T = X; B = Z; uv = vec2(vL.x, vL.z + 0.37 * vL.y); }
  bool side = a.x > a.y && a.x > a.z; float N0 = 0.0;
  vec2 su = uv + seed * vec2(61.0, 37.0);
  if (side) su.x += 23.7;
  vec4 b = texture(uNoise, su * 0.021), m = texture(uNoise, su * 0.087), f = texture(uNoise, su * 0.41);
  vec2 e = vec2(0.0045, 0.0);
  vec2 gm = vec2(texture(uNoise, su * 0.087 + e.xy).w, texture(uNoise, su * 0.087 + e.yx).w) - m.w;
  vec2 gf = vec2(texture(uNoise, su * 0.41 + e.xy).y, texture(uNoise, su * 0.41 + e.yx).y) - f.y;
  vec3 alb; float pit = 0.0, gloss = 0.35; vec2 g = gm * 1.3 + gf * (0.5 + 0.25 * uFine);
  if (kind < 0.5) {                               // veined white marble
    vec2 w = su + (b.xw - 0.5) * 5.0, r = vec2(w.x * 0.82 + w.y * 0.57, w.y * 0.82 - w.x * 0.57);
    float v1 = texture(uNoise, r * vec2(0.016, 0.062)).z, v2 = texture(uNoise, r.yx * vec2(0.11, 0.055) + m.xy * 0.05).z;
    float big = 0.35 * smoothstep(0.45, 0.95, v1) + 0.65 * smoothstep(0.86, 0.99, v1), thin = smoothstep(0.90, 1.0, v2);
    alb = mix(vec3(0.66, 0.645, 0.62), vec3(0.50, 0.515, 0.53), smoothstep(0.35, 0.75, b.x * 0.6 + m.x * 0.4));
    alb = mix(alb, vec3(0.145, 0.155, 0.175), big * (0.45 + 0.5 * m.y));
    alb = mix(alb, vec3(0.30, 0.23, 0.15), 0.7 * thin * smoothstep(0.35, 0.65, b.w));
    gloss = 0.7;
  } else if (kind < 1.5) {                        // travertine, laid down in bands and full of holes
    float y = side || a.z > a.x ? uv.y : vL.y, warp = (b.x - 0.5) * 1.6 + (m.x - 0.5) * 0.4;
    float band = texture(uNoise, vec2(su.x * 0.004, (y + warp) * 0.060 + seed)).w, line1 = texture(uNoise, vec2(su.x * 0.018, (y + warp) * 0.47 + seed)).y;
    alb = mix(vec3(0.40, 0.335, 0.265), vec3(0.64, 0.575, 0.475), smoothstep(0.30, 0.68, band * 0.62 + line1 * 0.38));
    alb = mix(alb, vec3(0.70, 0.66, 0.58), 0.6 * smoothstep(0.56, 0.72, line1));
    vec2 pu = vec2(su.x * 0.21, (y + warp * 1.5 + (m.w - 0.5) * 1.3) * 0.62) * mix(0.6, 1.5, fract(seed * 7.7)) + seed * vec2(5.0, 3.0);
    float hole = texture(uNoise, pu).y * 0.62 + f.w * 0.38, hole2 = texture(uNoise, pu + vec2(0.0, 0.011)).y * 0.62 + f.w * 0.38;
    float lim = 0.665 - 0.06 * smoothstep(0.46, 0.66, line1) - 0.42 * (b.y * 0.5 + m.x * 0.5 - 0.47);
    pit = smoothstep(lim, lim + 0.075, hole);
    g.y += (hole2 - hole) * 6.0 * smoothstep(lim - 0.06, lim, hole);
  } else if (kind < 2.5) {                        // coarse rose granite
    float s1 = texture(uNoise, su * 1.9).y, s2 = texture(uNoise, su * 1.63 + 0.37).w;
    alb = mix(vec3(0.37, 0.27, 0.245), vec3(0.50, 0.43, 0.395), smoothstep(0.42, 0.60, s1));
    alb = mix(alb, vec3(0.060, 0.058, 0.066), 0.9 * smoothstep(0.555, 0.64, s2));
    alb = mix(alb, vec3(0.62, 0.58, 0.55), smoothstep(0.63, 0.70, s1));
    alb *= 0.72 + 0.56 * b.x;
    g *= 1.6;
  } else {                                        // green marble, shot with white
    vec2 w = su + (b.wx - 0.5) * 7.0;
    float v1 = texture(uNoise, vec2(w.x * 0.7 - w.y * 0.5, w.y * 0.6 + w.x * 0.4) * 0.055).z, v2 = texture(uNoise, (w + m.yx) * 0.16).z;
    alb = mix(vec3(0.030, 0.085, 0.080), vec3(0.095, 0.215, 0.180), smoothstep(0.34, 0.68, m.x * 0.6 + b.w * 0.5));
    alb = mix(alb, vec3(0.50, 0.55, 0.49), smoothstep(0.78, 0.99, v1) * (0.5 + 0.5 * m.y) + 0.30 * smoothstep(0.86, 1.0, v2));
    gloss = 0.8;
  }
  // the quarry's drill marks down the sides
  float near = smoothstep(95.0, 30.0, d);
  if (side) {
    float u = vL.z * 1.9, c = abs(fract(u) - 0.5) * 2.6, id = fract(sin(floor(u) * 91.7 + seed * 517.0) * 4375.5), keep = smoothstep(0.02, 0.0, abs(fract(vL.y * 0.19 + id) - 0.35) - 0.27 * id) * near;
    g.x += (fract(u) - 0.5) * 3.0 * smoothstep(0.50, 0.35, c) * keep;
    alb *= 1.0 - 0.35 * smoothstep(0.50, 0.10, c) * keep;
  }
  float rim = smoothstep(0.02, 0.22, vR);
  alb = mix(alb, alb * 1.18 + 0.03, rim * (0.4 + 0.6 * f.x));          // fresh where the edges are knocked off
  g += gf * 2.4 * rim;
  if (cut || vD.w > 0.0 && vD.w < 0.5 && false) { alb = mix(alb, vec3(0.62, 0.57, 0.51), 0.6) * (0.55 + 0.9 * f.x); g += gm * 7.0 + gf * 3.5; gloss = 0.05; pit = 0.0; }
  alb *= 0.86 + 0.28 * texture(uNoise, su * 2.3).y;
  // rain streaks, rust, soot in the hollows
  float down = 1.0 - a.y, str = texture(uNoise, vec2(su.x * 0.27, vL.y * 0.016 + seed)).w;
  alb *= 1.0 - 0.34 * smoothstep(0.58, 0.76, str) * smoothstep(0.35, 0.65, b.w) * down * (cut ? 0.0 : 1.0);
  alb = mix(alb, alb * vec3(0.95, 0.70, 0.48), 0.5 * smoothstep(0.60, 0.74, b.w * 0.8 + str * 0.22) * down);
  alb *= 0.84 + 0.34 * f.w;
  // the tide mark: dark and slimy at the foot, a crust of dried salt above it
  float tide = vL.y - ${BED.toFixed(2)} - 0.55 * (m.x - 0.3) - 0.5 * (b.w - 0.5);
  if (vS.y > 3.0 && vD.z >= 0.0) {
    alb = mix(alb, vec3(0.055, 0.062, 0.050), 0.82 * smoothstep(0.75, 0.05, tide));
    alb = mix(alb, vec3(0.72, 0.68, 0.63), 0.75 * smoothstep(0.25, 0.0, abs(tide - 0.95)) * smoothstep(0.42, 0.62, f.x * 0.6 + m.y * 0.45));
  }
  if (vE.w > 1.9) { N0 = 1.0; alb = alb * 0.7 + 0.16; }
  alb *= 1.0 - 0.58 * pit;
  // wet from the spray, and where it stands in the lake
  float wet = sat(vE.z * smoothstep(0.30, 0.62, b.x * 0.5 + m.w * 0.6 + 0.35 * vE.z - 0.02 * max(p.y, 0.0)) + smoothstep(0.9, 0.1, p.y + 0.6 * (m.x - 0.5)));
  alb *= mix(1.0, 0.46, wet);
  vec3 N = normalize(X * n.x + Y * n.y + Z * n.z), G = N;
  vec3 fl = normalize(cross(dFdx(p), dFdy(p)) + 1e-8); if (dot(fl, N) < 0.0) fl = -fl;
  N = normalize(mix(N, fl, max(rim * 0.8, N0)));                                  // breaks are faceted, not rounded
  N = normalize(N - (T * g.x + B * g.y) * 1.9 * mix(0.35, 1.0, near));
  float nl = dot(N, uSun), lit = nl > 0.0 && dot(G, uSun) > -0.15 ? shadow(p + G * 0.16 + uSun * 0.05) : 0.0;
  vec3 sunC = uPal[4];
  // light from the sky, and thrown up by the lake
  float up = N.y * 0.5 + 0.5, low = exp(-max(p.y, 0.0) * 0.16);
  float ao = mix(0.50, 1.0, sat(p.y / 5.5 + 0.25)) * mix(0.52, 1.0, smoothstep(-0.9, 0.35, G.y)) * (1.0 - 0.45 * pit);
  vec3 amb = mix(mix(uPal[5] * 0.75 + uPal[2] * 0.20, uPal[2] * 0.24 + uPal[1] * 0.46 + uPal[0] * 0.25, smoothstep(0.0, 0.5, up)), uPal[1] * 0.70 + uPal[0] * 0.55, smoothstep(0.45, 1.0, up));
  amb *= 0.58 + 0.72 * sat(dot(N.xz, uSun.xz) * 0.7 + 0.35);
  vec2 cu = vec2(p.x + p.z, p.y * 0.55 + p.x - p.z);
  float ca = texture(uNoise, cu * 0.13 + vec2(uFlow * 6.0, uFlow * 5.0)).z * texture(uNoise, cu.yx * 0.19 - uFlow * 9.0).z;
  vec3 c = alb * (sunC * max(nl, 0.0) * lit + amb * ao + mix(sunC, uPal[2], 0.4) * vec3(0.07, 0.10, 0.09) * smoothstep(0.22, 0.60, ca) * low * (0.25 + 0.75 * sat(0.7 - N.y)) * near);
  vec3 rf = reflect(V, N);
  float fr = pow(1.0 - sat(-dot(V, N)), 5.0), sh = max(wet * 0.95, gloss * 0.45 * (1.0 - pit));
  vec3 env = rf.y > 0.0 ? skyBase(rf) : mix(uPal[5] * 0.6, uPal[2] * 0.5, 0.4);
  c += env * (0.022 + 0.62 * fr) * sh * ao + sunC * pow(max(dot(rf, uSun), 0.0), mix(28.0, 160.0, wet)) * 0.55 * sh * lit;
  // the crack as it runs: sunlight and powder breaking through
  if (vD.w < 1.2 && vD.z != 0.0) {
    float q = abs(vL.y - vD.x - vD.y * vL.x - (m.x - 0.5) * 0.5 - (f.x - 0.5) * 0.22);
    c += vec3(1.9, 1.5, 1.05) * exp(-vD.w * 6.0) * smoothstep(0.16, 0.02, q);
  }
  o = vec4(tone(hazed(c, p)), 1.0);
}`;

// ---- brass rods

const ROD_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec3 aV;     // round x, z; height 0..1
layout(location = 1) in vec4 aA;     // foot, height
layout(location = 2) in vec4 aB;     // bend x, z; flash; seed
out vec3 vP, vN;
out float vY;
flat out vec2 vF;
void main() {
  float t = aV.z, r = 0.105 * (1.0 - 0.55 * t) * sqrt(max(1.0 - smoothstep(0.985, 1.0, t), 0.0));
  vec3 p = aA.xyz + vec3(aV.x * r, t * aA.w, aV.y * r);
  p.xz += aB.xy * (t * t * (1.6 - 0.6 * t));
  vP = p; vN = vec3(aV.x, 0.06, aV.y); vY = t * aA.w; vF = aB.zw;
  gl_Position = project(p);
}`;

const ROD_FRAG = `${HEAD}${COMMON}${TONE}${SHADE}
in vec3 vP, vN;
in float vY;
flat in vec2 vF;
out vec4 o;
void main() {
  if (uMode > 0.5 && vP.y < 0.0) discard;
  vec3 V = normalize(vP - uCam), N = normalize(vN);
  float a = atan(N.x, N.z), n = texture(uNoise, vec2(a * 0.3 + vF.y, vY * 0.06)).w, s = texture(uNoise, vec2(a * 0.9, vY * 0.7 + vF.y)).y;
  N = normalize(N + vec3(0.0, (s - 0.5) * 0.25, 0.0));
  float tar = smoothstep(0.56, 0.74, n) * 0.35 + 0.6 * smoothstep(1.5, 0.3, vP.y);
  vec3 f0 = mix(vec3(0.80, 0.50, 0.22), vec3(0.14, 0.11, 0.08), sat(tar));
  vec3 rf = reflect(V, N), env = mix(uPal[5] * 0.5 + uPal[2] * 0.15, skyBase(rf), smoothstep(-0.12, 0.10, rf.y));
  float lit = shadow(vP + N * 0.2);
  env *= mix(0.22, 1.25, smoothstep(-0.7, 0.9, dot(normalize(rf.xz + 1e-4), normalize(uSun.xz)) + 0.5 * (s - 0.5)));
  vec3 c = f0 * (env * 0.95 + uPal[4] * lit * (0.28 * max(dot(N, uSun), 0.0) + 2.4 * pow(max(dot(normalize(rf.xz), normalize(uSun.xz)), 0.0), 40.0)));
  float face = sat(-dot(V, N)), run = 0.55 + 0.45 * sin(vY * 1.3 - vF.x * 9.0);
  c += f0 * vec3(1.9, 1.5, 1.0) * vF.x * (0.25 + 2.6 * pow(face, 6.0)) * run * (0.3 + 0.7 * smoothstep(0.0, 9.0, vY)); // struck: light shivers up it
  o = vec4(tone(hazed(c, vP)), 1.0);
}`;

// ---- the lake from above: ripples, foam, contact shade

const MARK_VERT = `${HEAD}
layout(location = 0) in vec4 aA;     // place, kind, heading
layout(location = 1) in vec4 aB;     // ring: radius, width, slope, foam.  box: half width, half length, shade, foam
uniform vec2 uMid;
out vec2 vQ;
flat out vec4 vB;
flat out vec2 vK;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 e = aA.z < 0.5 ? vec2(aB.x + aB.y * 2.2) : aB.xy + 2.6;
  vQ = q * e; vB = aB; vK = aA.zw;
  float c = cos(aA.w), s = sin(aA.w);
  vec2 p = aA.xy + vec2(c * vQ.x + s * vQ.y, -s * vQ.x + c * vQ.y) - uMid;
  gl_Position = vec4(p * ${(2 / MAP).toFixed(6)}, 0.0, 1.0);
}`;

const MARK_FRAG = `${HEAD}
in vec2 vQ;
flat in vec4 vB;
flat in vec2 vK;
out vec4 o;
void main() {
  if (vK.x < 0.5) {
    float r = length(vQ), f = (r - vB.x) / vB.y, e = exp(-f * f * 1.6) * smoothstep(0.0, 0.6, r);
    o = vec4(vQ / (r + 0.05) * sin(f * 4.2) * e * vB.z, vB.w * exp(-f * f * 5.0), 0.0);
  } else {
    vec2 q = abs(vQ) - vB.xy; float f = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    o = vec4(0.0, 0.0, vB.w * exp(-f * f * 5.0), vB.z * smoothstep(2.4, -0.4, f));
  }
}`;

const WATER_VERT = `${HEAD}${COMMON}
out vec3 vP;
void main() {
  float t = float(gl_VertexID >> 1) / 40.0, s = (gl_VertexID & 1) == 0 ? -1.0 : 1.0, z = -40.0 + 3600.0 * t * t * t;
  vec2 f = normalize(uFwd.xz), r = vec2(f.y, -f.x);
  vec2 q = uCam.xz + f * z + r * s * (160.0 + (z + 40.0) * 2.6);
  vP = vec3(q.x, 0.0, q.y);
  gl_Position = project(vP);
}`;

const WATER_FRAG = `${HEAD}${COMMON}${TONE}${SHADE}
in vec3 vP;
uniform sampler2D uMirror, uMap, uSalt;
uniform vec2 uRes, uMid;
uniform vec4 uSwell;                 // direction times frequency, phase, height
uniform float uFlow, uFine;
out vec4 o;
void main() {
  vec3 p = vP, V = p - uCam; float d = length(V); V /= d;
  vec2 w = p.xz * ${(1 / LOOP).toFixed(9)};
  vec2 mu = (p.xz - uMid) * ${(1 / MAP).toFixed(8)}; float in1 = smoothstep(0.5, 0.44, max(abs(mu.x), abs(mu.y)));
  vec4 k = texture(uMap, mu + 0.5) * in1;
  vec4 lay = texture(uNoise, w * 3.0);
  float calm = exp(-d * 0.006); k.xyz *= 0.45 + 1.1 * texture(uNoise, w * 17.0).x;
  vec2 a = texture(uNoise, w * 23.0 + vec2(uFlow, uFlow * 2.0)).xw - 0.5, b = texture(uNoise, w * vec2(83.0, 71.0) - vec2(uFlow * 4.0, uFlow * 3.0)).yw - 0.5;
  float ph = dot(p.xz, uSwell.xy) - uSwell.z, sw = cos(ph) * uSwell.w;
  vec2 s = k.xy + (a * 0.045 + b * 0.055 * calm) * (0.45 + lay.x) + normalize(uSwell.xy + 1e-5) * sw * 0.10;
  // the floor: salt, cracked into plates, lit through the water
  float deep = 0.40 + 1.35 * (lay.w - 0.5) + 0.5 * (texture(uNoise, w * 11.0).x - 0.5) - 0.10 * sin(ph) * uSwell.w;
  vec2 fp = p.xz + V.xz / max(-V.y, 0.30) * max(deep, 0.0) * 0.6 + s * 1.2, fw = fp * ${(1 / LOOP).toFixed(9)};
  vec4 sa = texture(uSalt, fw * 11.0 + 0.012 * (a + b)), sb = texture(uSalt, fw.yx * 29.0);
  vec4 gr = texture(uNoise, fw * 47.0);
  float far = smoothstep(150.0, 25.0, d);
  float ridge = smoothstep(0.05 + 0.16 * gr.x * gr.w, 0.0, sa.x) * smoothstep(0.30, 0.62, lay.y * 0.6 + gr.x * 0.5), crack = smoothstep(0.030, 0.0, sa.z) * far * smoothstep(0.4, 0.6, lay.y + 0.3 * (gr.x - 0.5));
  float crustH = ridge * (0.35 + 0.4 * gr.w) + 0.10 * (gr.y - 0.5) + 0.06 * sa.y;
  float over = deep - crustH * 0.55;                                // below nothing it stands dry
  float dry = smoothstep(0.045, -0.03, over) * (1.0 - 0.7 * sat(k.z));
  vec3 bed = mix(vec3(0.40, 0.33, 0.27), vec3(0.66, 0.58, 0.49), sat(0.45 * sa.y + 0.75 * gr.x)) * (0.72 + 0.5 * gr.y);
  bed = mix(bed, vec3(0.74, 0.69, 0.63), ridge * 0.22) * (1.0 - 0.55 * crack);
  bed *= 0.78 + 0.44 * smoothstep(0.28, 0.72, texture(uNoise, w * 7.0 + 0.3).w);
  float lit = shadow(vec3(p.x + s.x * 1.5, 0.05, p.z + s.y * 1.5)), occ = 1.0 - 0.80 * sat(k.w);
  vec3 sunC = uPal[4];
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); vec3 rn = vec3(0.0);
  vec3 sky = (uPal[1] * 0.75 + uPal[0] * 0.55 + uPal[2] * 0.15) * occ;
  float ca = texture(uNoise, fw * 31.0 + uFlow * 3.0).z * texture(uNoise, fw.yx * 43.0 - uFlow * 4.0).z;
  vec3 under = bed * (sunC * uSun.y * 1.05 * lit * (0.88 + 0.55 * smoothstep(0.30, 0.8, ca) * far) + sky * 0.72);
  float thick = max(over, 0.0) * (1.0 + 0.8 / max(-V.y, 0.25));
  vec3 wat = under * exp(-thick * (vec3(1.05) - vec3(0.0, uPal[5].g * 2.1, uPal[5].b * 2.1)) * vec3(0.95, 1.0, 1.0))
    + (uPal[5] + 0.03) * (0.10 + 0.26 * lit) * (1.0 - exp(-thick * 0.9)) * occ;
  float fr = 0.022 + 0.978 * pow(1.0 - sat(dot(-V, N)), 5.0);
  vec2 off = vec2(dot(s, uRight.xz), dot(s, uFwd.xz)) * vec2(0.55, -0.85) / (0.5 + d * 0.018);
  vec2 uv = gl_FragCoord.xy / uRes + clamp(off, -0.16, 0.16);
  vec2 px = vec2(0.0012, 0.004) * (1.0 + 4.0 * (1.0 - calm));
  vec3 refl = (texture(uMirror, clamp(uv, 0.002, 0.998)).rgb * 2.0 + texture(uMirror, clamp(uv + px, 0.002, 0.998)).rgb + texture(uMirror, clamp(uv - px, 0.002, 0.998)).rgb) * 0.25;
  vec3 rf = reflect(V, N);
  vec3 c = mix(wat, refl, sat(fr * 1.35 + 0.05));
  c += sunC * pow(max(dot(rf, uSun), 0.0), 340.0) * 0.9 * lit;
  // salt standing dry: rough, lit as a surface, dark and wet at its edge
  vec2 sg = vec2(texture(uNoise, fw * 47.0 + vec2(0.006, 0.0)).y, texture(uNoise, fw * 47.0 + vec2(0.0, 0.006)).y) - gr.y;
  vec3 SN = normalize(vec3(-sg.x * 7.0, 1.0, -sg.y * 7.0));
  vec3 crust = mix(vec3(0.50, 0.41, 0.34), vec3(0.72, 0.66, 0.60), sat(0.25 + gr.x * 0.6 + 2.0 * (-over))) * mix(0.55, 1.0, smoothstep(-0.0, -0.08, over));
  crust *= sunC * max(dot(SN, uSun), 0.0) * lit * 1.05 + sky * 0.9;
  c = mix(c, crust, dry * mix(0.55, 1.0, far));
  // foam, torn into lace
  float lace = gr.w * 0.55 + b.x + 0.5 + 0.35 * texture(uNoise, w * 190.0 + uFlow).z * far;
  float foam = smoothstep(0.95, 0.35, lace / (0.35 + 1.5 * sat(k.z))) * smoothstep(0.02, 0.35, k.z);
  c = mix(c, vec3(0.66, 0.66, 0.63) * (sunC * (0.25 + 0.15 * lit) * (0.35 + 0.65 * lit) + sky * 0.8), sat(foam) * 0.85);
  o = vec4(tone(hazed(c, p)), 1.0);
}`;

const SKY_FRAG = `${HEAD}${COMMON}${TONE}
in vec2 vUv;
uniform float uDrift;
out vec4 o;
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * uTan;
  vec3 d = normalize(uFwd + uRight * q.x + uUp * q.y);
  if (uMode > 0.5) d.y = -d.y;
  float y = d.y, az = atan(d.x, d.z) / 6.2831853;
  vec3 c = skyBase(d);
  float s = max(dot(d, uSun), 0.0);
  if (y > 0.0) {                     // thin, high, combed-out cloud
    vec2 cp = d.xz / (y + 0.16) * vec2(0.060, 0.110) + vec2(uDrift, uDrift * 0.4);
    cp += (texture(uNoise, cp * 0.6).xw - 0.5) * 0.05;
    float cl = texture(uNoise, cp * vec2(0.7, 1.3)).x * 0.60 + texture(uNoise, cp * vec2(2.1, 3.9) + 0.4).w * 0.28 + texture(uNoise, cp * vec2(6.0, 9.0)).y * 0.12;
    float th = texture(uNoise, cp * vec2(0.7, 1.3) + uSun.xz * 0.02).x;
    float k = smoothstep(0.47, 0.70, cl) * smoothstep(0.015, 0.16, y);
    vec3 lit = uPal[2] * 1.06 + uPal[3] * (0.12 + 0.7 * pow(s, 5.0));
    c = mix(c, mix(uPal[1] * 0.72 + uPal[2] * 0.22, lit, sat(0.60 + (cl - th) * 4.0)), k * 0.78);
  }
  c += uPal[4] * (2.2 * smoothstep(0.99945, 0.99972, s) + 0.5 * pow(s, 900.0)) * step(0.0, y);
  for (int i = 0; i < 3; i++) {      // ranges far beyond the lake
    float f = float(i), u = az * (2.0 + f) + 0.31 * f;
    float n = texture(uNoise, vec2(u, 0.13 + 0.27 * f)).x * 0.74 + texture(uNoise, vec2(u * 2.0, 0.4 + 0.2 * f)).z * 0.17 + texture(uNoise, vec2(u * 5.0, 0.7)).w * 0.09;
    float h = (0.135 - 0.030 * f) * smoothstep(0.30, 0.78, n) + 0.004;
    float r1 = texture(uNoise, vec2(u * 7.0, y * (5.0 + f) + 0.2 * f)).z, r2 = texture(uNoise, vec2(u * 7.0 + 0.012, y * (5.0 + f) + 0.2 * f)).z;
    float side = sat(0.5 + (r1 - r2) * 2.6);
    vec3 rock = mix(uPal[0] * 0.95 + uPal[1] * 0.10, uPal[2] * 0.56 + uPal[3] * 0.10, side * 0.75);
    rock = mix(rock, uPal[2] * 0.95, 0.55 * smoothstep(0.58, 0.95, y / h + 0.35 * (r1 - 0.5)) * smoothstep(0.045, 0.085, h));  // old snow
    float air = mix(0.66 - 0.17 * f, 1.0, sat(1.0 - y / (0.030 + 0.3 * h)) * 0.85);
    vec3 m = mix(rock, skyBase(normalize(vec3(d.x, 0.02, d.z))) * 0.97, air);
    c = mix(c, m, smoothstep(0.0011, -0.0011, y - h));
  }
  o = vec4(tone(c), 1.0);
}`;

// ---- water in the air: torn sheets, and soft mist and dust

const SHEET_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec2 aV;     // along -1..1, foot to lip 0..1
layout(location = 1) in vec4 aA;     // middle of the line it leaves, age
layout(location = 2) in vec4 aB;     // half the line x, z; outward x, z (metres a second)
layout(location = 3) in vec4 aC;     // upward speed, life, seed, strength
out vec3 vP;
out vec3 vU;
flat out vec4 vC;
out float vE;
void main() {
  float u = aV.x, v = aV.y, t = aA.w, len = length(aB.xy);
  float n = textureLod(uNoise, vec2(u * len * 0.045 + aC.z * 7.1, aC.z * 3.3 + t * 0.05), 0.0).x, n2 = textureLod(uNoise, vec2(u * len * 0.13 + aC.z * 3.7, aC.z + v * 0.10), 0.0).w;
  float tip = sqrt(max(1.0 - u * u * u * u, 0.0)) * (0.62 + 0.62 * smoothstep(0.25, 0.72, n) + 0.3 * (n2 - 0.5));
  float k = (1.0 - exp(-t * 3.4)) / 3.4, sp = pow(v, 0.8);
  vec3 p = aA.xyz;
  p.xz += aB.xy * u * (1.0 + 0.55 * t * sp) + aB.zw * (k * (0.22 + 0.78 * sp * (0.6 + 0.4 * tip)) + 0.05);
  p.xz += normalize(aB.xy + 1e-4) * (n2 - 0.5) * 1.6 * sp * (0.2 + t);
  float y = aC.x * k * sp * tip * 1.35 - 6.5 * t * t * (0.35 + 0.65 * v);
  p.y = max(y, -0.05);
  vE = smoothstep(-0.9, 0.15, y);
  vP = p; vU = vec3(u * len, v, u); vC = vec4(t / aC.y, aC.z, aC.w, t);
  gl_Position = project(p);
}`;

const SHEET_FRAG = `${HEAD}${COMMON}${TONE}
in vec3 vP;
in vec3 vU;
in float vE;
flat in vec4 vC;
out vec4 o;
void main() {
  float u = vC.x, v = vU.y; vec2 q = vec2(vU.x * 0.060 + vC.y * 9.0, v * 0.46 - vC.w * 0.26 + vC.y * 5.0);
  vec4 a = texture(uNoise, q), b = texture(uNoise, q * 2.3 + 0.31), f = texture(uNoise, q * vec2(4.7, 4.1));
  // it holds near the foot and tears to ribbons, then lace, towards the lip
  float body = a.x * 0.50 + b.w * 0.34 + f.y * 0.24, tear = mix(0.14, 0.60, sat(v * 0.62 + u * 0.80 - 0.10));
  float cov = smoothstep(tear, tear + 0.20, body) * smoothstep(0.0, 0.05, v) * smoothstep(1.0, 0.45, u) * vE * smoothstep(1.0, 0.72, abs(vU.z) + 0.3 * (a.x - 0.5));
  // a ragged lip: broad lobes, soft where they turn to mist
  float fing = texture(uNoise, vec2(vU.x * 0.055 + vC.y * 3.1, vC.y + vC.w * 0.10)).x * 0.66 + texture(uNoise, vec2(vU.x * 0.085 + vC.y, vC.y * 2.0 + v * 0.30 - vC.w * 0.2)).w * 0.36 + (f.x - 0.5) * 0.16;
  float lip = 0.42 + 1.10 * smoothstep(0.30, 0.75, fing);
  cov *= smoothstep(lip, lip * 0.48, v) * smoothstep(0.0, 0.05, vC.w + 0.02);
  if (cov < 0.004) discard;
  vec3 N = normalize(cross(dFdx(vP), dFdy(vP)) + 1e-7), V = normalize(vP - uCam);
  if (dot(N, V) > 0.0) N = -N;
  N = normalize(N + (vec3(b.x, f.w, b.y) - 0.5) * 1.1);
  float white = sat(0.30 + 0.75 * v + 0.8 * (f.w - 0.45) + 0.5 * smoothstep(tear + 0.12, tear, body)), thru = pow(max(dot(V, uSun), 0.0), 3.0);
  float nl = dot(N, uSun);
  vec3 foam = uPal[4] * (0.20 + 0.20 * max(nl, 0.0) + 0.12 * max(-nl, 0.0) + 0.24 * thru) + uPal[1] * 0.42 + uPal[0] * 0.25;
  vec3 clear = uPal[5] * (0.55 + 1.5 * thru) + uPal[4] * 0.05;
  float fr = pow(1.0 - sat(-dot(V, N)), 4.0);
  vec3 c = mix(clear, foam * (0.62 + 0.45 * b.w + 0.42 * smoothstep(0.1, 0.8, v) * sat(0.5 + (a.x - 0.5) * 3.0)), white) + skyBase(abs(reflect(V, N))) * fr * 0.45 + uPal[4] * pow(max(dot(reflect(V, N), uSun), 0.0), 50.0) * 0.5;
  float al = cov * mix(0.72, 0.97, white) * vC.z * mix(1.0, 0.80, v);
  o = vec4(tone(hazed(c, vP)) * al, al);
}`;

const SPRITE_VERT = `${HEAD}${COMMON}
layout(location = 0) in vec4 aP;     // place, size
layout(location = 1) in vec4 aC;     // colour of what it is, cover
layout(location = 2) in vec4 aE;     // smear x, y, z (metres); kind
layout(location = 3) in float aS;
out vec2 vQ;
out vec4 vC;
out vec3 vW;
flat out vec2 vK;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 a = project(aP.xyz), b = project(aP.xyz + aE.xyz);
  if (a.w < 1.3 || b.w < 1.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 asp = vec2(uTan.x / uTan.y, 1.0), sa = a.xy / a.w * asp, sb = b.xy / b.w * asp, t = sb - sa;
  float l = length(t), r = aP.w / (a.w * uTan.y);
  t = l > 1e-5 ? t / l : vec2(0.0, 1.0);
  vec2 c = (q.y < 0.0 ? sa - t * r : sb + t * r) + vec2(-t.y, t.x) * q.x * r;
  vQ = q; vC = aC; vC.a *= smoothstep(aE.w > 0.5 ? 1.5 : 9.0, aE.w > 0.5 ? 9.0 : 20.0, a.w - aP.w * 0.5); vK = vec2(aE.w, aS); vW = aP.xyz;
  gl_Position = vec4(c / asp * a.w, a.z, a.w);
}`;

const SPRITE_FRAG = `${HEAD}${COMMON}${TONE}
in vec2 vQ;
in vec4 vC;
in vec3 vW;
flat in vec2 vK;
uniform vec2 uSunS;
out vec4 o;
void main() {
  float r2 = dot(vQ, vQ), al; vec3 c = vC.rgb;
  if (r2 >= 1.0) discard;
  if (vK.x > 0.5) {
    vec2 u = vQ * 0.15 + vK.y * vec2(7.3, 3.1);
    float n = texture(uNoise, u).x + 0.5 * texture(uNoise, vQ * 0.42 + vK.y * 5.0).w, m = texture(uNoise, u + uSunS * 0.035).x + 0.5 * texture(uNoise, vQ * 0.42 + uSunS * 0.03 + vK.y * 5.0).w;
    al = smoothstep(0.0, 1.0, (1.0 - sqrt(r2)) * 1.15 + (n - 0.78) * 1.7) * smoothstep(1.0, 0.35, r2);
    float thru = pow(max(dot(normalize(vW - uCam), uSun), 0.0), 3.0);
    c *= uPal[4] * (0.17 + 0.16 * sat(0.5 + dot(vQ, uSunS) * 0.45 + (n - m) * 3.0) + 0.16 * thru) + uPal[1] * 0.40 + uPal[0] * 0.28;
  } else {
    al = smoothstep(1.0, 0.35, r2);
    c *= uPal[4] * 0.34 + uPal[1] * 0.35;
  }
  al *= vC.a;
  o = vec4(tone(hazed(c, vW)) * al, al);
}`;

const POST_FRAG = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSunUv, uTan, uPx;
uniform float uSee;
uniform vec3 uTint;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  vec3 b = texture(uTex, vUv + uPx * vec2(1.0, 0.0)).rgb + texture(uTex, vUv - uPx * vec2(1.0, 0.0)).rgb + texture(uTex, vUv + uPx * vec2(0.0, 1.0)).rgb + texture(uTex, vUv - uPx * vec2(0.0, 1.0)).rgb;
  c += clamp((c - b * 0.25) * 0.35, -0.05, 0.05);
  vec2 q = (vUv - uSunUv) * uTan * 2.0;
  vec3 v = uTint * uSee * (0.16 * exp(-dot(q, q) * 7.0) + 0.04 * exp(-dot(q, q) * 1.2));
  c = 1.0 - (1.0 - c) * (1.0 - v);
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(l), c, 1.08);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
  o = vec4(c, 1.0);
}`;

// ---- helpers

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const frac = (x) => x - Math.floor(x);
const hash = (i, s) => frac(Math.sin(i * 127.1 + s * 311.7) * 43758.5453);
const heading = (s) => 0.32 * Math.sin(s / 85) + 0.06 * Math.sin(s / 31);

/** How far over (from upright) a slab of height H can lean before its front
 *  face or top edge meets the back of the next, `D` ahead, leaning by `a`. */
export function touch(H, D, H2, T2, a) {
  const sn = Math.sin(a), cs = Math.cos(a), x0 = D - T2 * cs, y0 = T2 * sn;
  const c = x0 * x0 + y0 * y0 - H * H;
  if (c >= 0) return Math.PI / 2;
  const b = x0 * sn + y0 * cs, u = Math.min(H2, -b + Math.sqrt(b * b - c));
  return Math.min(Math.PI / 2, Math.atan2(x0, y0), Math.atan2(x0 + u * sn, y0 + u * cs)) - 0.004;
}

function slabMesh(nx, ny, nz) {
  const line = (n) => { const r = [-2]; for (let i = 0; i < n; i++) r.push(-1 + 2 * i / (n - 1)); r.push(2); return r; };
  const L = [line(nx), line(ny), line(nz)], V = [], I = [];
  for (let ax = 0; ax < 3; ax++) for (const sd of [-2, 2]) {
    const b = (ax + 1) % 3, c = (ax + 2) % 3, at = V.length / 3, m = L[c].length;
    for (const p of L[b]) for (const q of L[c]) { const v = [0, 0, 0]; v[ax] = sd; v[b] = p; v[c] = q; V.push(...v); }
    for (let i = 0; i < L[b].length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = at + i * m + j; I.push(a, a + m, a + 1, a + m, a + m + 1, a + 1); }
  }
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

export class MonolithRun {
  constructor() {
    this.name = 'Monolith Run';
    this.fx = { bloom: 0.16, threshold: 0.90, knee: 0.1, vignette: 0.20, grain: 0, sharpen: 0 };
    this.seed = Math.floor(Math.random() * 1e6) + 1;
    this.pal = Math.floor(Math.random() * PALETTES.length);
    this._clear();
  }

  preset(i) { this.pal = i % PALETTES.length; }

  _r() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  _clear() {
    this.salt = Math.floor(this._r() * 900);   // which stretch of stone this is
    this.sl = []; this.i0 = 0;                 // the run
    this.f = BEHIND;                           // the slab at its tipping point
    this.time = 0; this.phase = { bass: 0, flow: 0, drift: 0, rock: 0 };
    this.bass = 0; this.bassK = 0.07; this.pitch = 0.35;
    this.energy = 0; this.sinceKick = 9; this.since = 0; this.hits = 0; this.soft = false;
    this.rings = []; this.sheets = []; this.puffs = []; this.drops = []; this.chips = []; this.tops = []; this.rods = []; this.towers = [];
    this.rows = [{ off: -47, D: 10, H: 12, lead: null, list: [], i0: 0 }, { off: -96, D: 16, H: 17, lead: null, list: [], i0: 0 }, { off: 84, D: 11, H: 13, lead: null, list: [], i0: 0 }];
    this.shake = 0; this.bump = 0; this.bumpV = 0; this.lastBlow = -9; this.lastTower = -4;
    this.shot = 0; this.shotAge = 0; this.shotHits = 0; this.pose = null; this.from = null; this.blend = 1; this.side = 1; this.vs = 0;
    for (let i = 0; i <= this.f + AHEAD; i++) this._add(i);
    const F = this._at(this.f);
    F.mode = 'hang'; F.a = Math.atan(F.T / F.H); F.from = F.a; F.t = 9;
    for (let i = this.f - 1; i >= 0; i--) { const s = this._at(i), n = this._at(i + 1); s.mode = 'down'; s.a = touch(s.H, STEP, n.H, n.T, n.a); s.wet = 0.3; }
    this.s = this.f * STEP;
    for (const r of this.rows) this._rowFill(r);
  }

  _at(i) { return this.sl[i - this.i0]; }

  /** A new slab at the far end. Stones come in stretches, so the run changes. */
  _add(i) {
    const p = this.sl[this.sl.length - 1], hd = heading(i * STEP), n = i + this.salt, q = hash(n, 1), era = Math.floor(n / 11) % 4;
    const main = [0, 1, 3, 2][era], pick = q < 0.62 ? main : q < 0.80 ? (main + 1) % 4 : q < 0.92 ? (main + 2) % 4 : (main + 3) % 4, kind = p && pick === p.kind ? (pick + 1 + Math.floor(3 * hash(n, 9))) % 4 : pick;
    const H = 11.2 + 2.2 * (hash(n, 2) - 0.5);
    this.sl.push({ i, x: p ? p.x + Math.sin(p.hd) * STEP : 0, z: p ? p.z + Math.cos(p.hd) * STEP : 0, hd, H, full: H, want: H, W: (i % 2 ? 6.7 : 8.0) + 0.7 * (hash(n, 3) - 0.5), T: 2.0 + 0.5 * (hash(n, 4) - 0.5),
      kind, seed: hash(n, 5), a: 0, y: 0, mode: 'up', t: 0, from: 0, reb: 0, rt: 9, wet: 0, cut: null });
    if (i % 1 === 0) {                  // a brass rod beside each gap, ten heights in turn
      const k = i % 10, sd = Math.floor(i / 10) % 2 ? -1 : 1;
      this.rods.push({ i, k, sd, h: 13.5 - 0.72 * k, amp: 0, ph: 0, flash: 0, seed: hash(n, 6), born: 0 });
    }
    if (i % 17 === 9) this.towers.push({ i, H: 33 + 5 * hash(n, 7), W: 7.5, T: 6, a: 0, v: 0, mode: 'up', kind: [3, 0, 1, 2][Math.floor(i / 17) % 4], seed: hash(n, 8), wet: 0, off: -24 });
  }

  /** A place beside the run: `s` along it, `off` to the right. */
  _place(s, off = 0) {
    const u = clamp(s / STEP, this.i0, this.i0 + this.sl.length - 1.001), i = Math.floor(u), a = this._at(i), b = this._at(i + 1), f = u - i, over = s - u * STEP;
    const hd = mix(a.hd, b.hd, f), sn = Math.sin(hd), cs = Math.cos(hd);
    return { x: mix(a.x, b.x, f) + cs * off + sn * over, z: mix(a.z, b.z, f) - sn * off + cs * over, hd, sn, cs };
  }

  _rowFill(r) {
    const a = Math.floor((this.f - BEHIND + 4) * STEP / r.D), b = Math.floor((this.f + AHEAD - 3) * STEP / r.D);
    if (!r.list.length) r.i0 = a;
    while (r.i0 + r.list.length <= b) {
      const j = r.i0 + r.list.length, p = this._place(j * r.D, r.off + 7 * Math.sin(j * 0.13 + r.off)), n = j + this.salt + Math.round(r.off);
      const prev = r.list[r.list.length - 1];
      r.list.push({ j, x: p.x, z: p.z, hd: p.hd, H: r.H * (1.18 + 0.30 * Math.sin(j * 0.31 + r.off) + 0.2 * hash(n, 1)), W: r.H * (0.46 + 0.16 * hash(n, 6)), T: r.H * (0.25 + 0.07 * hash(n, 4)), turn: 0.34 * (hash(n, 5) - 0.5), kind: Math.floor(hash(Math.floor(n / 6), 2) * 4), seed: hash(n, 3), a: 0, down: false, wet: 0 });
      if (prev) prev.hd = Math.atan2(p.x - prev.x, p.z - prev.z) + prev.turn;
    }
    while (r.i0 < a) { r.list.shift(); r.i0++; }
  }

  // ---- what is heard

  _hear(audio, dt) {
    const h = audio.hear, P = this.phase, on = audio.musicActive;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    if (h.kickEnv < 0.35) this.bass = ease(this.bass, clamp(h.bass * 1.3 - 0.12), 7, 3);
    this.pitch = ease(this.pitch, h.bassPitch, 5, 5);
    this.bassK = ease(this.bassK, 0.055 + 0.065 * h.bassPitch, 2, 2);
    P.bass = (P.bass + dt * (1.7 + 1.3 * this.bass)) % (2 * Math.PI);
    P.rock = (P.rock + dt * (1.25 + 0.9 * this.bass)) % (2 * Math.PI);
    P.flow = (P.flow + dt * 0.011) % 1;
    P.drift = (P.drift + dt * 0.0011) % 1;
    this.sinceKick += dt; this.since += dt;

    let kick = h.kick || (h.drop ? 1 : 0), soft = false;
    if (!kick && audio.beat && on && this.sinceKick > 3) { kick = 0.4; soft = true; }            // no drum: still in time
    if (!kick && this.since > (on ? 1.6 + 1.2 * (1 - this.bass) : 6.5)) { kick = 0.25; soft = true; } // one goes over by itself
    if (kick) {
      const close = this.sinceKick < 0.30;
      this.energy = Math.min(7, this.energy * 0.5 + (h.drop ? 6 : close || kick > 0.97 ? 2 : 1));
      this.power = kick; this.soft = soft; this.since = 0;
      if (!soft) { this.sinceKick = 0; this.hits++; this.shotHits++; }
      const F = this._at(this.f);
      if (F.mode !== 'fall') { F.mode = 'fall'; F.from = F.a; F.t = 0; F.tau = soft ? (on ? 0.42 : 0.9) : TAU; }
      else if (!soft) F.tau = Math.min(F.tau, F.t + 0.05);
    }
    if (h.drop || (kick && !soft && this.hits % 8 === 0 && this.time - this.lastTower > 9)) this._tower(h.drop ? 1 : 0.6);
    if (h.snare) this._shear(h.snare);
    if (h.note) this._strike(h.pitch, h.note);
    if (h.hat) this._skip(h.hat);
  }

  /** The leading slab has just hit the next one. */
  _blow(F, N, k) {
    const sn = Math.sin(F.hd), cs = Math.cos(F.hd), up = [sn * Math.sin(F.a), Math.cos(F.a), cs * Math.sin(F.a)], soft = this.soft ? 0.5 : 1;
    const dense = this.time - (this.lastBlow ?? -9) < 0.24, e = k * soft * (dense ? 0.62 : 1), H = Math.min(F.H, N.H + 1), R = () => this._r();
    this.lastBlow = this.time;
    // powder and splinters where stone met stone
    const tx = F.x + up[0] * H, ty = -BED + up[1] * H, tz = F.z + up[2] * H;
    for (let i = 0; i < 13; i++) {
      const u = (R() - 0.5) * F.W, o = (R() - 0.5) * 2;
      this.puffs.push({ x: tx + cs * u, y: ty + o, z: tz - sn * u, vx: cs * (u * 1.5 + 3 * (R() - 0.5)) - sn * 5 * (R() - 0.3), vy: 2.5 + 6 * R(), vz: -sn * (u * 1.5) - cs * 5 * (R() - 0.3),
        r: 0.7 + 1.1 * R(), grow: 3.2 + 2.5 * R(), g: 3.0, t: 0, life: 0.9 + 0.9 * R(), a: (0.30 + 0.35 * e), c: [0.86, 0.78, 0.68], seed: R() });
    }
    for (let i = 0; i < 2 + 3 * e; i++) {
      const u = (R() - 0.5) * F.W;
      this._chip(tx + cs * u, ty + 0.3, tz - sn * u, cs * u * 2 + sn * (2 + 7 * R()) + 5 * (R() - 0.5), 3 + 7 * R(), -sn * u * 2 + cs * (2 + 7 * R()) + 5 * (R() - 0.5), 0.07 + 0.17 * R() * R(), F.kind);
    }
    // the slabs that dropped behind it drive the water out on both sides
    for (let q = 0; q < 3; q++) {
      const S = this._at(F.i - q); if (!S) break;
      const s1 = Math.sin(S.hd), c1 = Math.cos(S.hd), w = e * [0.85, 1, 0.62][q];
      for (const sd of [-1, 1]) {
        const mid = 2.5 + 2.0 * q, o = S.W * 0.5 + 0.15, len = 4.6 - 0.5 * q;
        this._sheet(S.x + s1 * mid + c1 * o * sd, S.z + c1 * mid - s1 * o * sd, s1 * len, c1 * len, c1 * sd * (11 + 7 * w) + s1 * 3, -s1 * sd * (11 + 7 * w) + c1 * 3, 21 + 23 * w, 1.05 + 0.45 * w, 0.55 + 0.45 * w);
      }
      S.wet = Math.min(1, S.wet + 0.55 * w);
    }
    // the one struck digs in its heel and throws water forwards
    this._sheet(N.x + sn * 0.3, N.z + cs * 0.3, cs * N.W * 0.5, -sn * N.W * 0.5, sn * (6 + 7 * e), cs * (6 + 7 * e), 17 + 15 * e, 1.05, 0.45 + 0.55 * e);
    N.wet = Math.min(1, N.wet + 0.35 * e);
    for (let i = 0; i < (dense ? 6 : 17); i++) {          // spray hanging over it all
      const sd = R() < 0.5 ? -1 : 1, al = -9 + 20 * R(), o = (F.W * 0.5 + 1 + 3 * R()) * sd;
      this.puffs.push({ x: F.x + sn * al + cs * o, y: 0.6, z: F.z + cs * al - sn * o, vx: cs * sd * (5 + 9 * R()) + sn * 2, vy: 7 + 16 * R() * e, vz: -sn * sd * (5 + 9 * R()) + cs * 2,
        r: 1.3 + 1.2 * R(), grow: 4 + 3 * R(), g: 11, t: -0.05 * R(), life: 1.0 + 0.9 * R(), a: 0.24 + 0.26 * e, c: [0.98, 1.0, 1.0], seed: R() });
    }
    for (let i = 0; i < 26 * e; i++) {                   // and heavy drops thrown clear
      const sd = R() < 0.5 ? -1 : 1, al = -7 + 15 * R(), o = (F.W * 0.5 + 0.6) * sd, v = 9 + 13 * R();
      this.drops.push({ x: F.x + sn * al + cs * o, y: 0.3, z: F.z + cs * al - sn * o, vx: cs * sd * v * 0.8 + sn * 4 * (R() - 0.3), vy: 6 + 10 * R(), vz: -sn * sd * v * 0.8 + cs * 4 * (R() - 0.3), r: 0.035 + 0.06 * R() });
    }
    this._ring(F.x + sn * 2, F.z + cs * 2, 2, 27, 3.4, 0.34 * e, 0.75 * e, 2.6);
    this._ring(N.x, N.z, 1, 12, 1.4, 0.16 * e, 0.6 * e, 2.0);
    this.shake = Math.max(this.shake, e); this.bumpV -= 2.4 * e;
  }

  _sheet(x, z, ax, az, ox, oz, up, life, k) {
    this.sheets.push({ x, z, ax, az, ox, oz, up, life, k, t: 0, seed: this._r() });
    if (this.sheets.length > MAX_SHEET) this.sheets.shift();
  }

  _ring(x, z, r, v, w, amp, foam, life) {
    this.rings.push({ x, z, r, v, w, amp, foam, life, t: 0 });
    if (this.rings.length > 84) this.rings.shift();
  }

  _chip(x, y, z, vx, vy, vz, size, kind, skip = 0) {
    const R = () => this._r();
    this.chips.push({ x, y, z, vx, vy, vz, size, kind, skip, t: 0, sx: 0.6 + 0.8 * R(), sy: 0.22 + 0.35 * R(), sz: 0.3 + 0.5 * R(), a: R() * 6, b: R() * 6, wa: (R() - 0.5) * 16, wb: (R() - 0.5) * 16, seed: R() });
    if (this.chips.length > 90) this.chips.shift();
  }

  /** Snare: the top of a standing slab cracks off and slides away. */
  _shear(k) {
    let S = null;
    for (const q of [3, 4, 2, 5]) { const c = this._at(this.f + q); if (!c.cut && c.mode === 'up' && c.H > 9.6) { S = c; break; } }
    if (!S) return;
    const R = () => this._r(), sd = (this.side = (this.side + 1) % 3) ? -1 : 1, slope = -sd * (0.38 + 0.22 * R());
    const h = Math.max(7.6, S.H * ((sd > 0 ? 0.76 : 0.66) + 0.06 * R())), low = Math.abs(slope) * S.W * 0.5;
    const top = { ...S, cut: { h, slope, keep: -1, t: 0 }, sd, x0: 0, y0: 0, vx: 2.2 + 1.5 * k, vy: 0, roll: 0, vr: 0, t: 0, done: 0, a0: S.a, base: S.y };
    this.tops.push(top);
    if (this.tops.length > 26) this.tops.shift();
    S.cut = { h, slope, keep: 1, t: 0 }; S.H = S.want = Math.max(7.2, h - low * 0.35);
    const sn = Math.sin(S.hd), cs = Math.cos(S.hd);
    for (let i = 0; i < 16; i++) {       // powder spurts from the whole length of the crack
      const u = (i / 15 - 0.5) * S.W, f = i % 2 ? 1 : -1;
      this.puffs.push({ x: S.x + cs * u - sn * (f > 0 ? 0 : S.T), y: h + slope * u - BED, z: S.z - sn * u - cs * (f > 0 ? 0 : S.T), vx: sn * f * (2 + 5 * R()) + cs * sd * 3, vy: 1 + 2 * R(), vz: cs * f * (2 + 5 * R()) - sn * sd * 3,
        r: 0.45 + 0.5 * R(), grow: 2.4 + 2 * R(), g: 4, t: 0, life: 0.7 + 0.6 * R(), a: 0.40 + 0.35 * k, c: [0.95, 0.90, 0.83], seed: R() });
    }
  }

  /** Melody: low notes the tall rods near by, high ones the short rods further on. */
  _strike(pitch, k) {
    const want = clamp(Math.round(pitch * 9), 0, 9);
    let best = null, cost = 1e9;
    for (const r of this.rods) { const q = r.i - this.f; if (q < -2 || q > 8) continue; const c = Math.abs(q + 1 - want) + 2.5 * r.flash; if (c < cost) { cost = c; best = r; } }
    if (!best) return;
    best.amp = 0.5 + 0.9 * k; best.ph = 0; best.flash = 0.5 + 0.5 * k;
    const p = this._place((best.i + 0.5) * STEP, best.sd * 5.9);
    this._ring(p.x, p.z, 0.3, 5, 0.55, 0.20, 0.25, 1.6);
  }

  /** Hats: a flat chip sent skipping over the water. */
  _skip(k) {
    for (let i = 0; i < (k > 0.7 ? 2 : 1); i++) {
      const R = () => this._r(), sd = R() < 0.72 ? 1 : -1, p = this._place((this.f + 1 + 5 * R()) * STEP + 3, sd * (4.6 + 2 * R())), v = 17 + 12 * R(), fw = 4 * (R() - 0.3) + this.vs * 0.8;
      this._chip(p.x, 0.5, p.z, p.cs * sd * v + p.sn * fw, 2.2 + 1.2 * R(), -p.sn * sd * v + p.cs * fw, 0.15 + 0.09 * R(), 0, 6);
      this._ring(p.x, p.z, 0.2, 4, 0.5, 0.25, 0.5, 0.9);
      this.sheets.length < MAX_SHEET - 8 && this._sheet(p.x, p.z, p.cs * 0.7, -p.sn * 0.7, p.cs * sd * 4, -p.sn * sd * 4, 7, 0.5, 0.6);
    }
  }

  _tower(k) {
    let best = null, cost = 1e9;
    for (const w of this.towers) { const q = w.i - this.f; if (w.mode !== 'up' || q < 1 || q > 16) continue; const c = Math.abs(q - 7); if (c < cost) { cost = c; best = w; } }
    if (!best) return;
    this.lastTower = this.time;
    best.mode = 'fall'; best.v = 0.10 + 0.10 * k; best.k = k;
    const p = this._place(best.i * STEP, best.off);
    this._ring(p.x, p.z, 4, 16, 2, 0.35, 0.8, 2.4);
    for (const sd of [-1, 1]) this._sheet(p.x + p.cs * sd * best.W * 0.5, p.z - p.sn * sd * best.W * 0.5, p.sn * 4, p.cs * 4, p.cs * sd * 9, -p.sn * sd * 9, 15, 1.1, 0.8);
    this.shotWant = 2;
  }

  // ---- motion

  /** The leading slab, possibly through several blows in one frame. */
  _run(dt) {
    // the standing ones ride the swell
    const P = this.phase.bass, wave = this.bass;
    for (let i = this.f + 1; i < this.i0 + this.sl.length; i++) {
      const s = this._at(i), q = i - this.f, ph = i * STEP * this.bassK - P, soft = sstep(0, 2.5, q);
      if (q === 9 && !s.cut) s.want = clamp(9.6 + 7.2 * this.pitch + 1.4 * (s.seed - 0.5), 9.6, 16);
      if (!s.cut) { const d = (s.want - s.H) * (1 - Math.exp(-dt * 1.7)); s.H += d; s.full = s.H; }
      s.a = wave * 0.075 * Math.sin(ph) * soft;
      s.y = wave * 0.34 * Math.cos(ph) * soft;
      s.wet = Math.max(s.wet * Math.exp(-dt * 0.10), 0.30 * wave * soft);
    }
    let left = dt;
    for (let n = 0; n < 12 && left > 1e-6; n++) {
      const F = this._at(this.f), N = this._at(this.f + 1);
      if (F.mode !== 'fall') {
        // shoved up to the tipping point, slower and slower, then held there
        F.t += left;
        const tip = Math.atan(F.T / F.full) * 0.97, u = clamp(F.t / 0.34), rock = (0.010 + 0.016 * this.bass) * Math.sin(this.phase.rock) * sstep(0.34, 1.0, F.t);
        F.a = Math.min(mix(F.from, tip, 1 - (1 - u) ** 3) + rock, touch(F.H, STEP, N.H, N.T, N.a));
        break;
      }
      const go = Math.min(left, Math.max(0, F.tau - F.t)), to = touch(F.H, STEP, N.H, N.T, N.a);
      F.t += go; left -= go;
      const u = clamp(F.t / F.tau);
      F.a = mix(F.from, to, u ** 1.9);
      if (u < 1) break;
      const k = this.power || 0.5;
      this._blow(F, N, k);
      F.mode = 'down'; F.rt = 0; F.reb = 0.030 * k * (this.soft ? 0.5 : 1);
      for (let q = 1; q < 4; q++) { const S = this._at(this.f - q); if (S) { S.rt = 0; S.reb = 0.014 * k / q; } }
      this.f++; this.energy -= 1;
      N.from = N.a; N.t = 0;
      if (this.energy >= 1) { N.mode = 'fall'; N.tau = 0.085 + 0.02 * (this.soft ? 6 : 0); } else N.mode = 'hang';
      while (this.i0 + this.sl.length <= this.f + AHEAD) this._add(this.i0 + this.sl.length);
      while (this.i0 < this.f - BEHIND) { this.sl.shift(); this.i0++; }
    }
    // every slab behind lies against the one in front of it
    for (let i = this.f - 1; i >= Math.max(this.i0, this.f - 22); i--) {
      const s = this._at(i), n = this._at(i + 1);
      s.rt += dt;
      const t = touch(s.H, STEP, n.H, n.T, n.a), b = s.reb * Math.abs(Math.sin(s.rt * 21)) * Math.exp(-s.rt * 9);
      s.a = t - b;
    }
  }

  _rows(dt) {
    for (const r of this.rows) {
      this._rowFill(r);
      const L = r.list, get = (j) => L[j - r.i0];
      if (!r.lead) continue;
      let left = dt * 13;
      for (let n = 0; n < 8 && left > 0; n++) {
        const go = Math.min(left, 1 - r.lead.u);
        r.lead.u += go; left -= go;
        if (r.lead.u < 1 || r.lead.j >= r.lead.end) break; // the last one comes to rest against a slab that stands
        const s = get(r.lead.j);
        if (s) {
          if (n < 2) { const sn = Math.sin(s.hd), cs = Math.cos(s.hd); this._puffRow(s, sn, cs, r.H / 12); }
          r.lead.j++; r.lead.u = 0;
          if (get(r.lead.j)) get(r.lead.j).down = true;
        }
      }
      for (let j = Math.min(r.lead.j, r.i0 + L.length - 2); j >= r.i0; j--) {
        const s = get(j), q = get(j + 1);
        if (!s.down) break;
        const D = Math.hypot(q.x - s.x, q.z - s.z), t = touch(s.H, D, q.H, q.T, q.a);
        s.a = j === r.lead.j ? t * r.lead.u ** 1.6 : Math.max(s.a, t);
        if (j < r.lead.j) s.a = t;
      }
      if (r.lead.j < r.i0 || (r.lead.j >= r.lead.end && r.lead.u >= 1)) r.lead = null;
    }
  }

  _puffRow(s, sn, cs, k) {
    for (let i = 0; i < 2; i++) this.puffs.push({ x: s.x + sn * 5 * k + cs * 5 * (this._r() - 0.5), y: 1, z: s.z + cs * 5 * k, vx: 3 * (this._r() - 0.5), vy: 6 * k, vz: 2, r: 2.5 * k, grow: 5 * k, g: 6, t: 0, life: 1.5, a: 0.55, c: [0.97, 0.97, 0.95], seed: this._r() });
  }

  _pieces(dt) {
    const keep = (l, f) => { let n = 0; for (let i = 0; i < l.length; i++) if (f(l[i])) l[n++] = l[i]; l.length = n; };
    const near = (o, r) => (o.x - this.fx0) ** 2 + (o.z - this.fz0) ** 2 < r * r;
    for (const t of this.towers) if (t.mode === 'fall') {
      // a rod pivoting on its foot, as it would fall, if hurried a little
      t.v += 1.5 * 17 / t.H * Math.sin(Math.max(t.a, 0.06)) * dt; t.a += t.v * dt;
      if (t.a >= Math.PI / 2 - 0.004) {
        t.a = Math.PI / 2 - 0.004;
        if (t.v > 0.5) this._crash(t);
        t.v *= -0.09; t.wet = 1;
        if (Math.abs(t.v) < 0.03) { t.v = 0; t.mode = 'down'; }
      }
    }
    for (const t of this.tops) {
      const c = t.cut, S = Math.abs(c.slope), ang = Math.atan(S), W = t.W; c.t += dt; t.t += dt;
      if (t.done) { t.roll += (-t.sd * ang * t.done - t.roll) * (1 - Math.exp(-dt * 16)); t.y0 += (t.rest - t.y0) * (1 - Math.exp(-dt * 16)); continue; }
      t.vx += (t.x0 < W * 0.62 ? 13 : -0.3) * dt; t.x0 += t.vx * dt;
      if (t.x0 < W * 0.62) { t.vy = -t.vx * S; t.y0 = -t.x0 * S; } else { t.vy -= 15 * dt; t.y0 += t.vy * dt; t.vr += 0.9 * dt; }
      t.roll += t.sd * t.vr * dt;
      if (t.x0 > W + 1.3) t.vx *= Math.exp(-dt * 7);
      // it lies down on the face where it broke
      const rest = -(t.base + c.h) - 0.05;
      if (t.y0 <= rest + S * W * 0.5) {
        t.done = 1; t.rest = rest; t.x0 = Math.max(t.x0, W + 0.9); t.wet = 1;
        const sn = Math.sin(t.hd), cs = Math.cos(t.hd), ox = cs * t.sd, oz = -sn * t.sd, x = t.x + ox * t.x0 - sn * t.T * 0.5, z = t.z + oz * t.x0 - cs * t.T * 0.5;
        this._sheet(x + ox * W * 0.4, z + oz * W * 0.4, sn * 2, cs * 2, ox * 11, oz * 11, 15, 1.0, 0.85);
        this._sheet(x + sn, z + cs, cs * W * 0.5, -sn * W * 0.5, sn * 9, cs * 9, 16, 1.05, 0.9);
        this._sheet(x - sn, z - cs, cs * W * 0.5, -sn * W * 0.5, -sn * 9, -cs * 9, 16, 1.05, 0.9);
        this._ring(x, z, 1.5, 13, 1.5, 0.40, 0.8, 2.2);
      }
    }
    for (const s of this.sl) { if (s.cut) s.cut.t += dt; if (s.mode === 'down') s.wet *= Math.exp(-dt * 0.14); }
    for (const r of this.rods) { r.ph += dt * (15 + r.k * 1.5); r.amp *= Math.exp(-dt * 1.9); r.flash *= Math.exp(-dt * 4.2); r.born += dt; }
    for (const c of this.chips) {
      c.t += dt; c.vy -= 17 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.wa * dt; c.b += c.wb * dt;
      if (c.y < 0 && c.vy < 0 && !c.sunk) {
        const on = c.skip-- > 0;
        this._ring(c.x, c.z, 0.15, 3.5, 0.45, 0.20, 0.45, 1.1);
        if (on || c.size > 0.3) this.drops.push({ x: c.x, y: 0.1, z: c.z, vx: c.vx * 0.5, vy: 4.5, vz: c.vz * 0.5, r: 0.07 }, { x: c.x, y: 0.1, z: c.z, vx: c.vx * 0.3 + 1, vy: 3.5, vz: c.vz * 0.3 + 1, r: 0.06 });
        if (on) { this._sheet(c.x, c.z, c.vz * 0.03, -c.vx * 0.03, c.vx * 0.25, c.vz * 0.25, 5, 0.42, 0.7); c.y = 0; c.vy = Math.max(2.2, -c.vy * 0.72); c.vx *= 0.84; c.vz *= 0.84; } else c.sunk = true;
      }
    }
    for (const p of this.puffs) { p.t += dt; if (p.t > 0) { const q = Math.exp(-dt * 2.3); p.vy -= p.g * dt; p.vx *= q; p.vz *= q; p.vy *= q; p.x += p.vx * dt; p.y = Math.max(0.2, p.y + p.vy * dt); p.z += p.vz * dt; p.r += p.grow * dt * Math.exp(-p.t * 1.1); } }
    for (const p of this.drops) { p.vy -= 17 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    for (const s of this.sheets) s.t += dt;
    for (const r of this.rings) { r.t += dt; r.r += r.v * Math.exp(-r.t * 0.45) * dt; }
    keep(this.sheets, (s) => s.t < s.life);
    keep(this.rings, (r) => r.t < r.life);
    keep(this.puffs, (p) => p.t < p.life); if (this.puffs.length > 300) this.puffs.splice(0, this.puffs.length - 300);
    keep(this.drops, (p) => p.y > -0.1); if (this.drops.length > 200) this.drops.splice(0, this.drops.length - 200);
    keep(this.chips, (c) => c.y > -2.5 && c.t < 6);
    keep(this.tops, (t) => near(t, 220));
    keep(this.rods, (r) => r.i > this.f - 12);
    keep(this.towers, (t) => t.i >= this.i0 + 2);
  }

  _crash(t) {
    const p = this._place(t.i * STEP, t.off), R = () => this._r();
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {
      const al = (i + 0.5) / 4 * t.H;
      this._sheet(p.x + p.sn * al + p.cs * sd * t.W * 0.5, p.z + p.cs * al - p.sn * sd * t.W * 0.5, p.sn * t.H * 0.16, p.cs * t.H * 0.16, p.cs * sd * 19 + p.sn * 3, -p.sn * sd * 19 + p.cs * 3, 27 + 5 * R(), 1.5, 1);
    }
    this._sheet(p.x + p.sn * t.H, p.z + p.cs * t.H, p.cs * 4, -p.sn * 4, p.sn * 19, p.cs * 19, 25, 1.4, 1);
    for (let i = 0; i < 46; i++) {
      const al = R() * t.H, sd = R() < 0.5 ? -1 : 1, o = sd * (t.W * 0.5 + 2 * R());
      this.puffs.push({ x: p.x + p.sn * al + p.cs * o, y: 1, z: p.z + p.cs * al - p.sn * o, vx: p.cs * sd * (8 + 12 * R()), vy: 10 + 18 * R(), vz: -p.sn * sd * (8 + 12 * R()), r: 2 + 2 * R(), grow: 6 + 4 * R(), g: 11, t: -0.06 * R(), life: 1.8 + 1.2 * R(), a: 0.5, c: [0.98, 1, 1], seed: R() });
    }
    for (let i = 0; i < 3; i++) this._ring(p.x + p.sn * t.H * (0.2 + 0.3 * i), p.z + p.cs * t.H * (0.2 + 0.3 * i), 5, 24 - 3 * i, 2.8, 0.55, 1.1, 3);
    this.shake = 1.2; this.bumpV -= 4;
    for (const r of this.rows) { // the other runs are set off from where its top came down
      const j = Math.floor((t.i * STEP + (r.off > 0 ? 10 : t.H)) / r.D), s = r.list[j - r.i0];
      if (s && !r.lead && !(j <= r.last + 1)) { r.last = Math.min(j + 24, r.i0 + r.list.length - 3); r.lead = { j, u: 0, end: r.last }; s.down = true; }
    }
  }

  // ---- the picture

  _view(dt, aspect) {
    const tall = sstep(1.3, 0.6, aspect), F = this._at(this.f), goal = (this.f + 0.35) * STEP + 3;
    const inst = (goal - this.s) * 1.9;
    this.vs += (clamp(inst, 0, 70) - this.vs) * (1 - Math.exp(-dt * 1.3));
    this.s += clamp(this.vs * 0.55 + inst * 0.55, 0, 80) * dt;
    this.s = clamp(this.s, goal - 18, goal + 3);
    const at = this._place(this.s), t = this.time;
    this.fx0 = at.x; this.fz0 = at.z;
    // where round the front to stand: angle from behind, distance, height, aim along and up, lens
    const SHOTS = [[62, 31, 5.2, 7, 5.2, 0.46], [122, 30, 3.6, 3, 5.6, 0.48], [78, 50, 24, 10, 2, 0.46], [34, 33, 8.5, 12, 4.0, 0.50], [146, 41, 5.0, 5, 6.0, 0.42], [92, 27, 2.6, 5, 5.8, 0.52]];
    this.shotAge += dt;
    if (!this.pose) this.pose = SHOTS[0].slice();
    const due = this.shotAge > 6.5 && (this.shotHits >= 11 || this.shotAge > 10);
    if ((due || (this.shotWant !== undefined && this.shotAge > 2.5)) && this.blend >= 1) {
      this.shot = this.shotWant !== undefined ? this.shotWant : (this.shot + 1) % SHOTS.length;
      this.shotAge = 0; this.shotHits = 0; this.from = this.pose.slice(); this.blend = 0;
    }
    if (this.shotAge > 2.5 || this.blend === 0) this.shotWant = undefined;
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt / 2.6); const b = this.blend, e = b * b * b * (b * (6 * b - 15) + 10); this.pose = SHOTS[this.shot].map((v, i) => mix(this.from[i], v, e)); }
    let [az, R, hi, al, ay, lens] = this.pose;
    const drift = this.blend * 0 + Math.sin(t * 0.13) * 7;
    az = mix(az + drift, az < 90 ? 40 : 140, 0.62 * tall);
    R *= mix(1, 1.02, tall); al *= mix(1, 0.3, tall); hi = hi + 0.7 * Math.sin(t * 0.17) + 1.5 * tall; ay += tall * 0.5;
    const a = az * Math.PI / 180, out = Math.max(20, R * Math.sin(a)), back = -R * Math.cos(a) + al * 0.4;
    this.bumpV += (-this.bump * 260 - this.bumpV * 17) * dt; this.bump += this.bumpV * dt; this.bump = clamp(this.bump, -0.5, 0.5);
    this.shake *= Math.exp(-dt * 7);
    const sh = 0.10 * this.shake;
    const O = [Math.round(at.x / LOOP) * LOOP, Math.round(at.z / LOOP) * LOOP]; this.O = O;
    const px = at.x + at.cs * out + at.sn * back - O[0], pz = at.z - at.sn * out + at.cs * back - O[1];
    const cam = [px + sh * Math.sin(t * 61), Math.max(1.6, hi + this.bump + sh * Math.sin(t * 53 + 1)), pz];
    const aim = [at.x + at.sn * al - O[0], ay + this.bump * 0.4, at.z + at.cs * al - O[1]];
    const fwd = norm(aim.map((v, i) => v - cam[i])), right = norm(cross([0, 1, 0], fwd)), up = cross(fwd, right);
    const ty = mix(lens, lens * 1.56, tall), tan = [ty * aspect, ty];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], z = dot(SUN, fwd);
    const sunUv = z > 0.05 ? [0.5 + 0.5 * dot(SUN, right) / z / tan[0], 0.5 + 0.5 * dot(SUN, up) / z / tan[1]] : [9, 9];
    const ss = [dot(SUN, right), dot(SUN, up)], sl = Math.hypot(...ss) || 1;
    // the sun's own view, moved in whole texels so that shadows do not crawl
    const SR = norm(cross([0, 1, 0], SUN.map((v) => -v))), SU = cross(SUN.map((v) => -v), SR), T = this.rt ? this.rt.SH : 2048;
    const mid = [at.x + at.sn * 12 - O[0], 9, at.z + at.cs * 12 - O[1]], snap = (v, e) => Math.round(v / e) * e;
    const u = snap(dot(mid, SR), 164 / T), v = snap(dot(mid, SU), 144 / T), w = dot(mid, SUN);
    const SC = [0, 1, 2].map((i) => SR[i] * u + SU[i] * v + SUN[i] * w);
    const hd = at.hd, kk = this.bassK;
    this.cam = [cam[0] + O[0], cam[1], cam[2] + O[1]];
    return {
      uCam: cam, uRight: right, uUp: up, uFwd: fwd, uTan: tan, uSun: SUN, uPal: new Float32Array(PALETTES[this.pal].flat()), uNoise: this.noise, uSalt: this.saltT, uMode: 0,
      uSC: SC, uSR: SR, uSU: SU, uMid: [at.x - O[0], at.z - O[1]], uFlow: this.phase.flow, uDrift: this.phase.drift, uTexel: 1 / T,
      uSwell: [Math.sin(hd) * kk, Math.cos(hd) * kk, (this.phase.bass + this._swellAt(at, O, hd, kk)) % 6.2831853, this.bass],
      uSunUv: sunUv, uSee: clamp(z * 1.6), uTint: PALETTES[this.pal][3].map((c) => Math.min(1, 0.35 + 0.6 * c)), uSunS: ss.map((c) => c / sl),
    };
  }

  /** The phase that puts the lake's swell in step with the slabs riding it. */
  _swellAt(at, O, hd, kk) { const v = (at.x - O[0]) * Math.sin(hd) * kk + (at.z - O[1]) * Math.cos(hd) * kk - this.s * kk; return v - Math.floor(v / 6.2831853) * 6.2831853; }

  /** Everything made of stone, nearest first as far as it matters: returns [fine, all]. */
  _stones(most) {
    const D = this.slabData, O = this.O, C = this.cam, far = [];
    let n = 0;
    const put = (x, y, z, hd, a, W, H, T, kind, seed, wet, rag, cut, roll = 0, piv = 0) => {
      if (n >= MAX_SLAB) return;
      const sn = Math.sin(hd), cs = Math.cos(hd), sa = Math.sin(a), ca = Math.cos(a);
      let R = [cs, 0, -sn], U = [sn * sa, ca, cs * sa], p = [x, y, z];
      if (roll) { // about a point `piv` up its middle
        const c = Math.cos(roll), s = Math.sin(roll), r = R, u = U, o = p.map((v, i) => v + u[i] * piv);
        R = r.map((v, i) => v * c - u[i] * s); U = u.map((v, i) => v * c + r[i] * s); p = o.map((v, i) => v - U[i] * piv);
      }
      D.set([p[0] - O[0], p[1], p[2] - O[1], W, R[0], R[1], R[2], H, U[0], U[1], U[2], T, cut ? cut.h : 0, cut ? cut.slope : 0, cut ? cut.keep : 0, cut ? cut.t : 9, kind, seed, wet, rag], n++ * 20);
    };
    const slab = (s, rag) => put(s.x, -BED + s.y, s.z, s.hd, s.a, s.W, s.cut ? s.full : s.H, s.T, s.kind, s.seed, s.wet, rag, s.cut);
    const order = [];
    for (const s of this.sl) { const d = Math.hypot(s.x - C[0], s.z - C[2]); if (d < 82) order.push([d, s]); else far.push(s); }
    order.sort((a, b) => a[0] - b[0]);
    for (const [d, s] of order) slab(s, sstep(80, 55, d));
    for (const t of this.tops) {
      const cs = Math.cos(t.hd), sn = Math.sin(t.hd);
      put(t.x + cs * t.sd * t.x0, -BED + t.base + t.y0, t.z - sn * t.sd * t.x0, t.hd, t.a0 * (t.done ? 0 : 1), t.W, t.full, t.T, t.kind, t.seed, t.wet, 1, t.cut, t.roll, t.cut.h);
    }
    for (const t of this.towers) { const p = this._place(t.i * STEP, t.off); put(p.x, -BED, p.z, p.hd, t.a, t.W, t.H, t.T, t.kind, t.seed, t.wet, 1.3); }
    const fine = Math.min(n, most);
    for (const s of far) slab(s, 0);
    for (const r of this.rows) for (const s of r.list) put(s.x, -BED, s.z, s.hd, s.a, s.W, s.H, s.T, s.kind, s.seed, 0, 0);
    for (const c of this.chips) put(c.x, c.y, c.z, c.a, c.b, c.size * 2 * c.sx, c.size * 2 * c.sy, c.size * 2 * c.sz, c.kind, c.seed, 0.1, 2);
    return [fine, n];
  }

  _rodData() {
    const D = this.rodData, O = this.O; let n = 0;
    for (const r of this.rods) {
      if (n >= MAX_ROD || r.i - this.f > 34 || r.i >= this.i0 + this.sl.length - 1) continue;
      const p = this._place((r.i + 0.5) * STEP, r.sd * 5.9), b = r.amp * Math.sin(r.ph) * 0.9 + this.bass * 0.18 * Math.sin(r.i * STEP * this.bassK - this.phase.bass);
      D.set([p.x - O[0], -BED, p.z - O[1], r.h + BED, p.cs * b * r.sd, -p.sn * b * r.sd, r.flash, r.seed], n++ * 8);
    }
    return n;
  }

  _marks() {
    const D = this.markData, O = this.O; let n = 0;
    const put = (...v) => { if (n < MAX_MARK) D.set(v, n++ * 8); };
    for (const r of this.rings) { const u = r.t / r.life, e = (1 - u) ** 1.5; put(r.x - O[0], r.z - O[1], 0, 0, r.r, r.w * (1 + 0.6 * u), r.amp * e, r.foam * e * e); }
    for (let i = Math.max(this.i0, this.f - 11); i < this.f + 12; i++) {
      const s = this._at(i), sn = Math.sin(s.hd), cs = Math.cos(s.hd), fell = s.mode === 'down', l = fell ? s.H * Math.sin(s.a) * 0.5 : s.T * 0.5, m = fell ? l - s.T * 0.3 : -s.T * 0.5;
      put(s.x + sn * m - O[0], s.z + cs * m - O[1], 1, s.hd, s.W * 0.5, l, fell ? 0.85 : 0.75, 0.10 + 0.5 * this.bass * (fell ? 0.2 : 1) * (0.6 + 0.4 * Math.cos(i * STEP * this.bassK - this.phase.bass)));
    }
    for (const r of this.rows) for (const s of r.list) if (Math.hypot(s.x - this.fx0, s.z - this.fz0) < MAP * 0.5) { const l = s.down ? s.H * 0.46 : s.T * 0.5, m = s.down ? l * 0.8 : -l; put(s.x + Math.sin(s.hd) * m - O[0], s.z + Math.cos(s.hd) * m - O[1], 1, s.hd, s.W * 0.5, l, 0.8, 0.25); }
    for (const r of this.rods) if (r.i - this.f < 12 && r.i < this.i0 + this.sl.length - 1) { const p = this._place((r.i + 0.5) * STEP, r.sd * 5.9); put(p.x - O[0], p.z - O[1], 0, 0, 0.28 + 0.06 * Math.sin(this.time * 2 + r.i), 0.30, 0.10, 0.35); }
    for (const t of this.tops) if (t.done) { const sn = Math.sin(t.hd), cs = Math.cos(t.hd), o = t.sd * t.x0; put(t.x + cs * o - sn * t.T * 0.5 - O[0], t.z - sn * o - cs * t.T * 0.5 - O[1], 1, t.hd, t.W * 0.5, t.T * 0.5, 0.75, 0.15); }
    for (const t of this.towers) { const p = this._place(t.i * STEP, t.off), l = t.mode === 'down' ? t.H * 0.5 : t.T * 0.5, m = t.mode === 'down' ? l : -l; put(p.x + p.sn * m - O[0], p.z + p.cs * m - O[1], 1, p.hd, t.W * 0.5, l, 0.8, 0.12); }
    return n;
  }

  _sheetData() {
    const D = this.sheetData, O = this.O; let n = 0;
    for (const s of this.sheets) D.set([s.x - O[0], 0, s.z - O[1], s.t, s.ax, s.az, s.ox, s.oz, s.up, s.life, s.seed, s.k], n++ * 12);
    return n;
  }

  _sprites() {
    const D = this.sprData, O = this.O, C = this.cam; let n = 0;
    const add = (x, y, z, r, c, a, ex, ey, ez, kind, seed) => { if (n < MAX_SPR && a > 0.003) D.set([x - O[0], y, z - O[1], r, c[0], c[1], c[2], a, ex, ey, ez, kind, seed], n++ * 13); };
    // banks of mist lying on the lake, further off
    for (let i = 0; i < 16; i++) {
      const L = 420, o = (i % 2 ? -1 : 1) * (38 + 90 * frac(i * 0.618)), s = this.s - 120 + ((i * 71.3 + this.time * 1.2 - this.s) % L + L) % L;
      const p = this._place(clamp(s, this.i0 * STEP, (this.i0 + this.sl.length - 2) * STEP), o), e = sstep(0, 60, s - this.s + 120) * sstep(300, 220, s - this.s);
      add(p.x, 2.0, p.z, 9 + 5 * frac(i * 0.37), [1, 0.97, 0.92], 0.17 * e, p.sn * 16, 0, p.cs * 16, 1, frac(i * 0.37));
    }
    this.puffs.sort((a, b) => ((b.x - C[0]) ** 2 + (b.z - C[2]) ** 2) - ((a.x - C[0]) ** 2 + (a.z - C[2]) ** 2));
    for (const p of this.puffs) { if (p.t <= 0) continue; const u = p.t / p.life; add(p.x, p.y, p.z, p.r, p.c, p.a * sstep(0, 0.10, u) * (1 - u) ** 1.3, 0, 0.01, 0, 1, p.seed); }
    for (const p of this.drops) add(p.x, p.y, p.z, p.r, [1, 1, 1], 0.75, p.vx * 0.022, p.vy * 0.022, p.vz * 0.022, 0, 0);
    return n;
  }

  // ---- the GPU's side

  warm() {
    this.k ||= new GLKit();
    const k = this.k;
    if (!k.ok) return;
    this.pNoise ||= k.program(NOISE_FRAG);
    this.pSalt ||= k.program(SALT_FRAG);
    this.pSlab ||= k.program(SLAB_FRAG, SLAB_VERT);
    this.pSlabD ||= k.program(DEPTH_FRAG, SLAB_VERT);
    this.pRod ||= k.program(ROD_FRAG, ROD_VERT);
    this.pRodD ||= k.program(DEPTH_FRAG, ROD_VERT);
    this.pMark ||= k.program(MARK_FRAG, MARK_VERT);
    this.pWater ||= k.program(WATER_FRAG, WATER_VERT);
    this.pSky ||= k.program(SKY_FRAG);
    this.pSheet ||= k.program(SHEET_FRAG, SHEET_VERT);
    this.pSprite ||= k.program(SPRITE_FRAG, SPRITE_VERT);
    this.pPost ||= k.program(POST_FRAG);
  }

  release() {
    const k = this.k, gl = k?.gl;
    if (!k?.ok) return;
    this._freeSized();
    if (this.geo) {
      for (const v of this.geo.vaos) gl.deleteVertexArray(v);
      for (const b of this.geo.bufs) gl.deleteBuffer(b);
      this.geo = null;
    }
    k.free(this.noise); k.free(this.saltT);
    this.noise = this.saltT = null;
    this.q = undefined;
    this._clear();
    this.pal = (this.pal + 1) % PALETTES.length;
  }

  _freeSized() {
    const k = this.k, gl = k.gl, t = this.rt;
    if (!t) return;
    for (const n of ['scene', 'mirror', 'map']) k.free(t[n]);
    gl.deleteFramebuffer(t.ms.fbo); gl.deleteRenderbuffer(t.ms.c); gl.deleteRenderbuffer(t.ms.d);
    gl.deleteFramebuffer(t.shadow.fbo); gl.deleteTexture(t.shadow.tex);
    this.rt = null;
  }

  _geometry() {
    const gl = this.k.gl, vaos = [], bufs = [];
    const buf = (data, type = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(type, b); gl.bufferData(type, data, use); return b; };
    const attr = (i, n, stride, at, div = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4); gl.vertexAttribDivisor(i, div); };
    const vao = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    const live = (n) => { const d = new Float32Array(n); return [d, buf(d.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW)]; };
    const hi = slabMesh(9, 15, 4), lo = slabMesh(2, 2, 2);
    gl.bindVertexArray(null);
    let slabBuf, rodBuf, markBuf, sheetBuf, sprBuf;
    [this.slabData, slabBuf] = live(MAX_SLAB * 20);
    const stone = (m) => { const v = vao(); buf(m.V); attr(0, 3, 3, 0); buf(m.I, gl.ELEMENT_ARRAY_BUFFER); gl.bindBuffer(gl.ARRAY_BUFFER, slabBuf); for (let i = 0; i < 5; i++) attr(1 + i, 4, 20, i * 4, 1); return v; };
    const fine = stone(hi), plain = stone(lo);
    const RV = [], RI = [], ys = [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95, 0.975, 0.99, 1];
    ys.forEach((y, j) => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; RV.push(Math.sin(a), Math.cos(a), y); if (j) { const q = (i + 1) % 8, b = (j - 1) * 8; RI.push(b + i, b + q, b + 8 + i, b + q, b + 8 + q, b + 8 + i); } } });
    const rod = vao(); buf(new Float32Array(RV)); attr(0, 3, 3, 0); buf(new Uint16Array(RI), gl.ELEMENT_ARRAY_BUFFER);
    [this.rodData, rodBuf] = live(MAX_ROD * 8); attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1);
    const mark = vao(); [this.markData, markBuf] = live(MAX_MARK * 8); attr(0, 4, 8, 0, 1); attr(1, 4, 8, 4, 1);
    const SV = [], SI = [], A = 30, B = 9;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { SV.push(2 * i / A - 1, j / B); if (i < A && j < B) { const a = i * (B + 1) + j; SI.push(a, a + B + 1, a + 1, a + B + 1, a + B + 2, a + 1); } }
    const sheet = vao(); buf(new Float32Array(SV)); attr(0, 2, 2, 0); buf(new Uint16Array(SI), gl.ELEMENT_ARRAY_BUFFER);
    [this.sheetData, sheetBuf] = live((MAX_SHEET + 2) * 12); for (let i = 0; i < 3; i++) attr(1 + i, 4, 12, i * 4, 1);
    const sprite = vao(); [this.sprData, sprBuf] = live(MAX_SPR * 13); attr(0, 4, 13, 0, 1); attr(1, 4, 13, 4, 1); attr(2, 4, 13, 8, 1); attr(3, 1, 13, 12, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.geo = { vaos, bufs, fine, plain, rod, mark, sheet, sprite, slabBuf, rodBuf, markBuf, sheetBuf, sprBuf, fineN: hi.I.length, plainN: lo.I.length, rodN: RI.length, sheetN: SI.length };
  }

  _targets() {
    const k = this.k, gl = k.gl, { W, H, detail } = k;
    if (!this.noise) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      const bake = (p) => {
        const t = k.target(512, 512, { wrap: 'repeat' }); // half floats: slopes are taken from it
        k.pass(p, {}, t);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        return t;
      };
      this.noise = bake(this.pNoise); this.saltT = bake(this.pSalt);
    }
    if (!this.geo) this._geometry();
    const tier = Math.min(2, detail), want = tier && !PHONE ? 4 : 2;
    if (this.rt && this.rt.W === W && this.rt.H === H && this.rt.tier === tier) return;
    this._freeSized();
    const scene = k.target(W, H, { format: 'rgba8' });
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES), samples = Math.min(want, can && can.length ? can[0] : 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); return r; };
    const ms = { W, H, fbo: gl.createFramebuffer(), c: rb(gl.RGBA8), d: rb(gl.DEPTH_COMPONENT24) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const SH = [1024, 1536, 2048][tier], tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SH, SH / 2, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const shadow = { W: SH, H: SH / 2, tex, fbo: gl.createFramebuffer() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const half = (n) => Math.max(2, Math.round(n / 2)), M = [512, 640, 768][tier];
    this.rt = { W, H, tier, SH, scene, ms, shadow, mirror: k.target(half(W), half(H), { depth: true }), map: k.target(M, M) };
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.k;
    if (!k.ok || !k.ready(this.pNoise, this.pSalt, this.pSlab, this.pSlabD, this.pRod, this.pRodD, this.pMark, this.pWater, this.pSky, this.pSheet, this.pSprite, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#6fa9b4'); g.addColorStop(0.5, '#e6c3a6'); g.addColorStop(0.52, '#cfae96'); g.addColorStop(1, '#4f9097');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = clamp(dt || 0.016, 0.001, 0.1);
    k.begin(w, h, BUDGET);
    this._targets();
    const U = this.step(audio, dt, w / h);
    const D = k.detail, fine = Math.max(0, D - 1) / 2;
    this.q = this.q === undefined ? fine : this.q + clamp(fine - this.q, -dt, dt);
    U.uFine = this.q;

    const { geo, rt } = this;
    const [nFine, nAll] = this._stones(D === 0 ? 14 : 46), nRod = this._rodData(), nMark = this._marks(), nSheet = this._sheetData(), nSpr = this._sprites();
    const put = (b, data, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n); };
    put(geo.slabBuf, this.slabData, nAll * 20); put(geo.rodBuf, this.rodData, nRod * 8); put(geo.markBuf, this.markData, nMark * 8);
    put(geo.sheetBuf, this.sheetData, nSheet * 12); put(geo.sprBuf, this.sprData, nSpr * 13);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const solid = (M, T, depth, near) => {
      k.use(depth ? this.pSlabD : this.pSlab, M, T);
      if (near) { gl.bindVertexArray(geo.fine); gl.drawElementsInstanced(gl.TRIANGLES, geo.fineN, gl.UNSIGNED_SHORT, 0, near); }
      // the plain mesh takes the rest: start the instances further on
      gl.bindVertexArray(geo.plain);
      if (near) { gl.bindBuffer(gl.ARRAY_BUFFER, geo.slabBuf); for (let i = 0; i < 5; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 80, near * 80 + i * 16); }
      if (nAll > near) gl.drawElementsInstanced(gl.TRIANGLES, geo.plainN, gl.UNSIGNED_SHORT, 0, nAll - near);
      if (near) { for (let i = 0; i < 5; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 80, i * 16); gl.bindBuffer(gl.ARRAY_BUFFER, null); }
      if (nRod) { k.use(depth ? this.pRodD : this.pRod, M, T); gl.bindVertexArray(geo.rod); gl.drawElementsInstanced(gl.TRIANGLES, geo.rodN, gl.UNSIGNED_SHORT, 0, nRod); }
    };
    // from the sun
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.shadow.fbo);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    solid({ ...U, uMode: 2 }, rt.shadow, true, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.DEPTH_TEST);
    // the lake from above
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.map.fbo);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    if (nMark) { k.use(this.pMark, U, rt.map); gl.bindVertexArray(geo.mark); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nMark); }
    gl.disable(gl.BLEND);

    U.uShadow = rt.shadow.tex;
    const world = (T, mode) => {
      const M = { ...U, uMode: mode };
      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      solid(M, T, false, mode ? 0 : nFine);
      if (!mode) { k.use(this.pWater, { ...M, uMirror: rt.mirror, uMap: rt.map }, T); gl.bindVertexArray(k.h.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 82); }
      gl.depthRange(1, 1);
      k.pass(this.pSky, M, T);
      gl.depthRange(0, 1);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (nSheet) { k.use(this.pSheet, M, T); gl.bindVertexArray(geo.sheet); gl.drawElementsInstanced(gl.TRIANGLES, geo.sheetN, gl.UNSIGNED_SHORT, 0, nSheet); }
      if (nSpr) { k.use(this.pSprite, M, T); gl.bindVertexArray(geo.sprite); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSpr); }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
    };
    world(rt.mirror, 1);
    world(rt.ms, 0);
    gl.depthFunc(gl.LESS);
    gl.bindVertexArray(k.h.vao);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.scene.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pPost, { ...U, uTex: rt.scene, uPx: [1 / k.W, 1 / k.H] }, null);
    k.blit(ctx, w, h);
  }

  /** One frame of the world, without drawing it. */
  step(audio, dt, aspect) {
    this.time += dt;
    this._hear(audio, dt);
    this._run(dt);
    this._rows(dt);
    const U = this._view(dt, aspect);
    this._pieces(dt);
    return U;
  }
}
