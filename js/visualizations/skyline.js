/**
 * Spectrum City: the classic bar spectrum rebuilt as a metropolis at night.
 *
 * A drone glides along a bay in front of an endless city. The spectrum stands
 * in the city like a standing wave: bass at the left of the frame, treble at
 * the right, and whichever towers happen to be passing through a band
 * telescope out of the ground to its level, with a slab of light floating at
 * the peak. Each block further inland hears the music a moment later, so every
 * hit rolls away from the shore, and each beat also sends a ring of light out
 * across the facades. Traffic on the bay highway and the avenues surges with
 * the kick; searchlights comb a cloud deck lit from below by the city.
 *
 * It is all instanced geometry (one chamfered, tapering prism) with procedural
 * facades, so edges can be multisampled. Passes: the city upside down at half
 * size for the reflection, then sky + water + streets, city, light beams, and
 * a grade.
 *
 * kit.detail arrives in the shaders as uQ, eased so a change of tier fades in:
 * more octaves in the clouds, haze and ripples, more taps in the reflection,
 * and rooms behind the nearer windows.
 */
import { GLKit } from '../lib/glhost.js?v=6';

const PITCH = 1.5;                    // one lot
const COLS = 96;
const P = PITCH * COLS;               // the city repeats after this distance
const ROWS = 17;
const ROWZ = 1.9;
const BANDS = 48;
const SPAN = 36;                      // width of the spectrum in the world
const WAVES = 4;
const BEAMS = 9;
const BUDGET = 1.9e6;                 // pixels drawn as standard
const NEAR = 0.5;
const FAR = 220;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec3 uCam;       // x offset of the city, height, distance from the shore
uniform mat3 uRot;       // rows: right, up, forward
uniform vec2 uFov;       // half extents of the view at distance 1
uniform float uCx;       // where the spectrum is centred, relative to the camera
uniform float uTime, uKick, uBass, uTreb, uLevel;
uniform float uDrift;    // distance flown; unlike uCam.x it does not wrap with the city
uniform float uQ;        // fidelity: 0 reduced, 1 standard, 2 high, 3 ultra; any value between
uniform vec3 uGlow, uHaze, uTop, uWarm, uCool, uNeonA, uNeonB;
uniform vec2 uWaves[${WAVES}];
const float P = ${P.toFixed(1)};
// smoothstep running downhill: reversed edges are undefined in GLSL
float fallstep(float hi, float lo, float x) { float t = clamp((hi - x) / max(hi - lo, 1e-7), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float tier(float n) { return clamp(uQ - n + 1.0, 0.0, 1.0); }   // 1 once tier n is reached
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
// all light is stored as c / (1 + max c), which keeps multisampled edges of
// very bright things smooth
vec3 enc(vec3 c) { c = max(c, 0.0); return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 dec(vec3 c) { return c / max(0.02, 1.0 - max(c.r, max(c.g, c.b))); }
// the glow behind everything, by view direction
vec3 airglow(vec3 d) {
  float y = max(d.y, 0.0);
  float mid = exp(-pow(abs((d.x / max(d.z, 0.2)) - uCx / uCam.z) * 1.3, 2.0));
  vec3 c = mix(uTop, uHaze, exp(-y * 4.2));
  return c * 0.8 + uGlow * exp(-y * 8.0) * (0.10 + 0.38 * mid) * (0.7 + 0.5 * uLevel + 0.2 * uKick);
}
// haze starts at the shore, hugs the ground, and drifts in banks
vec3 haze(vec3 c, vec3 rel) {
  float d = length(rel);
  vec3 dir = rel / max(d, 1e-3);
  float inland = max(0.0, (rel.z - uCam.z + 2.0) / max(dir.z, 0.15));
  float y = max(rel.y + uCam.y, 0.0);
  float bank = vnoise(vec2((rel.x + uDrift) * 0.10 + uTime * 0.05, y * 0.22 + rel.z * 0.13));
  if (uQ > 1.0) bank += tier(2.0) * 0.30 * (vnoise(vec2((rel.x + uDrift) * 0.31 + uTime * 0.08, y * 0.70 + rel.z * 0.37) + 5.0) - 0.5);
  float f = 1.0 - exp(-inland * (0.013 + 0.052 * exp(-y * 0.24)) * (0.55 + 0.9 * bank) - d * 0.0022);
  return mix(c, airglow(dir), f);
}
float ring(vec2 p) {
  float r = length(vec2(p.x - uCx, (p.y) * 1.2)), s = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    float x = r - uWaves[i].x;
    s += uWaves[i].y * exp(-x * x * (x > 0.0 ? 1.4 : 0.10));
  }
  return s;
}
`;

// ---- the city --------------------------------------------------------------

const CITY_VS = HEAD + `
layout(location = 0) in vec4 a0;   // x, z, half width, half depth
layout(location = 1) in vec4 a1;   // top and bottom below the roof line, taper, chamfer
layout(location = 2) in vec4 a2;   // seed, kind, row, resting height
layout(location = 3) in vec4 a3;   // offset in the lot, facade style, gain
uniform sampler2D uBars;
uniform float uFlip;
out vec3 vRel;
out vec4 vF;                       // along the face, below the roof, half length, below this top
flat out vec3 vN;
flat out vec4 vId;                 // seed, kind, style, row
flat out vec4 vBar;                // level, roof height, band 0..1, width of the tower
vec2 bar(float q, float row) {
  float x = clamp(q, 0.0, 1.0) * ${(BANDS - 1).toFixed(1)};
  int i = int(floor(x)), y = int(row);
  return mix(texelFetch(uBars, ivec2(i, y), 0).rg, texelFetch(uBars, ivec2(min(i + 1, ${BANDS - 1}), y), 0).rg, x - float(i));
}
void main() {
  float x = mod(a0.x - uCam.x + P * 0.5, P) - P * 0.5;
  float q = (x - uCx) / ${SPAN.toFixed(1)} + 0.5;
  q = 1.0 - abs(1.0 - abs(q));
  vec2 b = bar(q, a2.z);
  float H = a2.w + a3.w * b.x;
  if (a2.y == 1.0) H = a2.w + a3.w * b.y + 0.32;              // the peak hold
  float y1 = max(H - a1.x, 0.0), y0 = a1.y > 50.0 ? 0.0 : max(H - a1.y, 0.0);
  if (a2.y >= 4.0) { y1 = a1.x; y0 = a1.y; H = y1; }          // roads: fixed heights
  // eight-sided prism: 8 walls (6 verts) and a roof fan (6 tris)
  int id = gl_VertexID, face = id / 6, c = id - face * 6;
  float ch = a1.w;
  vec2 half2 = a0.zw;
  vec2 loc; float up; vec3 n; float along = 0.0, len = 1.0;
  vec2 ring8[8] = vec2[8](vec2(1, -1), vec2(1, 1), vec2(1, 1), vec2(-1, 1), vec2(-1, 1), vec2(-1, -1), vec2(-1, -1), vec2(1, -1));
  vec2 cut = vec2(ch) * min(half2.x, half2.y);
  vec2 pt[8];
  for (int i = 0; i < 8; i++) {
    vec2 s = ring8[i];
    bool xwall = (i / 2) * 2 == i ? (i == 0 || i == 4) : (i == 1 || i == 5);
    pt[i] = s * (half2 - (xwall ? vec2(0.0, cut.y) : vec2(cut.x, 0.0)));
  }
  if (face < 8) {
    vec2 A = pt[face], B = pt[(face + 1) & 7];
    bool right = c == 1 || c == 2 || c == 4;
    up = (c == 2 || c == 4 || c == 5) ? 1.0 : 0.0;
    loc = right ? B : A;
    vec2 e = B - A;
    len = max(length(e), 1e-4) * 0.5;
    along = right ? len : -len;
    n = vec3(e.y, 0.0, -e.x) / (len * 2.0);
  } else {
    int t = min((id - 48) / 3, 5), k = id - 48 - t * 3;
    loc = k == 0 ? pt[0] : pt[t + k];
    up = 1.0;
    n = vec3(0, 1, 0);
  }
  float tp = a1.z;
  vec2 shrink = up > 0.5 ? (tp < 0.0 ? vec2(1.0, 1.0 + tp) : vec2(1.0 - tp)) : vec2(1.0);
  loc *= shrink;
  if (face < 8) along *= tp < 0.0 ? 1.0 : (up > 0.5 ? 1.0 - tp : 1.0);
  float y = mix(y0, y1, up);
  vec3 rel = vec3(x + a3.x + loc.x, y - uCam.y, a0.y + a3.y + loc.y + uCam.z);
  vRel = rel;
  vF = vec4(along, H - y, len, y1 - y);
  vN = n;
  vId = vec4(a2.x, a2.y, a3.z, a2.z);
  vBar = vec4(b.x, H, clamp(q, 0.0, 1.0), a0.z);
  vec3 w = rel;
  if (uFlip > 0.5) w.y = -y - uCam.y;
  vec3 v = w * uRot;
  gl_Position = vec4(v.xy / uFov, v.z * ${((FAR + NEAR) / (FAR - NEAR)).toFixed(6)} - ${((2 * FAR * NEAR) / (FAR - NEAR)).toFixed(6)}, v.z);
  // drop walls that face away, and towers that are still underground
  vec3 toCam = -w; if (uFlip > 0.5) toCam.y = uCam.y + y;
  if ((abs(tp) < 0.01 && a2.y != 5.0 && dot(n.xz, toCam.xz) + n.y < 0.0) || y1 - y0 < 1e-3) gl_Position = vec4(2, 2, 2, 1);
}`;

const CITY_FS = HEAD + `
in vec3 vRel;
in vec4 vF;
flat in vec3 vN;
flat in vec4 vId;
flat in vec4 vBar;
uniform float uTraffic;
out vec4 o;
// a box-filtered pane of size s (0..1) centred in a cell
float pane(float x, float s, float w) {
  float f = abs(fract(x) - 0.5);
  float m = clamp((s * 0.5 - f) / max(w, 1e-4) + 0.5, 0.0, 1.0);
  return mix(m, s, smoothstep(0.45, 1.1, w));
}
float cars(float s, float ph, float seed, float dens) {
  float x = s - ph, i = mod(floor(x), 96.0), f = fract(x);
  float on = step(h11(i + seed), dens);
  return on * pow(smoothstep(0.0, 0.9, f), 2.5) * fallstep(0.96, 0.9, f);
}
void main() {
  float seed = vId.x, kind = vId.y, style = vId.z, row = vId.w;
  float y = vRel.y + uCam.y;
  float X = vRel.x + uCam.x;
  float hero = fallstep(3.5, 0.5, row);
  float lvl = vBar.x;
  vec3 neon = mix(uNeonA, uNeonB, smoothstep(0.15, 0.85, vBar.z + (h11(seed * 7.1) - 0.5) * 0.25));
  vec3 view = normalize(vRel);
  vec2 wv = vec2(vRel.x, vRel.z - uCam.z);
  float wave = ring(wv);
  vec3 col;
  if (kind == 1.0) {                                   // peak-hold light
    float core = 0.55 + 0.45 * fallstep(1.0, 0.6, abs(vF.x) / vF.z);
    col = neon * (1.25 + 1.0 * uKick) * core * mix(0.35, 1.0, hero);
  } else if (kind == 2.0) {                            // mast with a beacon
    float blink = 0.5 + 0.5 * sin(uTime * 2.0 + seed * 40.0);
    col = uHaze * 0.25 + vec3(1.0, 0.10, 0.06) * fallstep(0.16, 0.05, vF.w) * (0.6 + 3.5 * blink * blink);
  } else if (kind == 5.0) {                            // traffic on the bay highway
    float dir = style > 0.5 ? 1.0 : -1.0;
    float s = X / 1.5;
    float a = cars(s * dir, uTraffic, seed, 0.72) + 0.6 * cars(s * dir * 2.0, uTraffic * 2.0, seed + 9.0, 0.35);
    float v = 1.0 - abs(vF.w / 0.13 * 2.0 - 1.0);
    a *= clamp(v * 1.6, 0.0, 1.0);
    if (a < 0.04) discard;
    col = (style > 0.5 ? vec3(1.0, 0.12, 0.07) : vec3(1.0, 0.80, 0.52)) * a * (2.2 + 3.0 * uKick);
  } else if (kind == 4.0) {                            // road deck, pillars, quay
    float lamps = 0.0;
    float lx = fract(X / 1.5) - 0.5;
    lamps = exp(-lx * lx * 40.0);
    col = uHaze * 0.12 + uWarm * (vN.y > 0.5 ? 0.05 + 0.12 * lamps : 0.03 + 0.35 * lamps * style);
    // a light line along the parapet that carries the beat
    if (vN.y < 0.5) col += mix(uNeonA, uNeonB, clamp((vRel.x - uCx) / 36.0 + 0.5, 0.0, 1.0)) * style * fallstep(0.07, 0.03, abs(vF.w - 0.03)) * (0.35 + 1.0 * uKick + 1.6 * wave);
  } else {
    float roof = step(0.5, vN.y);
    vec3 key = normalize(vec3(-0.75, 0.25, -0.45));
    float nl = max(dot(vN, key), 0.0);
    float tint = h11(seed * 3.7);
    vec3 alb = mix(vec3(0.10, 0.12, 0.17), vec3(0.20, 0.17, 0.18), tint);
    float street = exp(-y * 0.75);
    // street light from below, moonlight from the left, city glow from behind
    vec3 lit = uWarm * street * 1.5 + uTop * 1.6 + uHaze * (0.35 + 1.5 * nl) + neon * wave * 0.8;
    // self shading: crevices between towers get dark low down
    lit *= 0.45 + 0.55 * smoothstep(0.0, 4.0, y);
    lit += uWarm * street * 0.5;
    col = alb * lit;
    if (roof > 0.5) {
      col = alb * (uHaze * 1.1 + uTop) + neon * 0.06;
    } else {
      // facade grid, whole windows per wall, hanging from the roof line so it
      // rises with the tower
      float cw0 = style == 1.0 ? 0.26 : style == 2.0 ? 0.105 : 0.145;
      float n = max(1.0, floor(vF.z * 2.0 / cw0 + 0.5));
      float ch = style == 1.0 ? 0.15 : style == 2.0 ? 0.27 : 0.18;
      vec2 g = vec2((vF.x / vF.z * 0.5 + 0.5) * n, vF.y / ch);
      vec2 w = vec2(fwidth(g.x), fwidth(g.y));
      vec2 sz = style == 1.0 ? vec2(0.96, 0.52) : style == 2.0 ? vec2(0.50, 0.90) : style == 3.0 ? vec2(0.86, 0.84) : vec2(0.60, 0.62);
      float m = pane(g.x, sz.x, w.x) * pane(g.y, sz.y, w.y);
      vec2 id = floor(g);
      float fs = dot(vN.xz, vec2(3.0, 7.0));
      float r1 = h21(id + vec2(seed * 91.0, fs * 13.0 + seed * 17.0));
      float r2 = h21(id.yx + vec2(fs + 5.0, seed * 53.0));
      float fl = h21(vec2(id.y, seed * 77.0));          // whole floors on or off
      float blk = h21(vec2(floor(id.y / 5.0), seed * 31.0 + 3.0));
      float frac = clamp(1.0 - vF.y / max(vBar.y, 0.5), 0.0, 1.0);
      // level meter: more floors come on as the band gets louder
      float p = mix(0.08, 0.32, blk) + hero * 0.50 * smoothstep(0.05, 0.9, lvl) * smoothstep(-0.1, 0.8, frac + lvl * 0.5) + (1.0 - hero) * 0.18 * lvl + 0.5 * wave;
      float rr = mix(r1, fl, style == 1.0 ? 0.75 : 0.3);
      float on = smoothstep(rr - 0.03, rr + 0.03, p);
      float mean = clamp(p, 0.0, 1.0) * 0.8;
      float far = smoothstep(0.5, 1.3, max(w.x, w.y));
      on = mix(on * (0.16 + 1.7 * r2 * r2 * r2), mean * 0.5, far);
      float side = 0.62 + 0.38 * smoothstep(-0.2, 0.6, dot(vN.xz, normalize(vec2(-0.45, -0.9))));
      vec3 wc = mix(uWarm, uCool, smoothstep(0.68, 0.76, mix(h11(seed * 13.0 + floor(id.y / 5.0) * 0.0), r2, 0.35)));
      wc = mix(wc, vec3(1.0, 0.90, 0.78), 0.16 * r1);
      // the upper floors take the colour of the band
      float hot = hero * smoothstep(0.62, 1.0, frac) * (0.25 + 0.75 * lvl);
      wc = mix(wc, neon * 1.25, hot * 0.9);
      // interiors: brighter towards the ceiling
      float inside = mix(0.65 + 0.7 * (1.0 - fract(g.y)), 1.0, far);
      // close enough to see into: frames, blinds, lamps and furniture
      float fine = tier(2.0) * fallstep(0.24, 0.09, max(w.x, w.y));
      if (fine > 0.0) {
        vec2 f = fract(g);
        float r3 = fract(r1 * 57.3 + r2 * 13.7);
        float bl = 0.15 + 0.6 * r3;                      // how far the blind is down
        float blind = step(0.55, fract(r1 * 91.7)) * clamp((bl - f.y) / w.y + 0.5, 0.0, 1.0);
        float slats = 1.0 - 0.30 * tier(3.0) * fallstep(0.10, 0.05, w.y) * (0.5 + 0.5 * cos(f.y * 62.83));
        float stuff = clamp((f.y - (0.66 + 0.16 * h21(vec2(floor(f.x * 5.0), r3 * 60.0)))) / w.y + 0.5, 0.0, 1.0);
        vec2 lp = (f - vec2(0.25 + 0.5 * r3, 0.36)) * vec2(1.0, 1.3);
        float room = (0.90 + 0.75 * exp(-dot(lp, lp) * 26.0)) * (1.0 - 0.55 * stuff);
        float mull = 1.0 - 0.60 * clamp((0.022 - abs(f.x - 0.5)) / w.x + 0.5, 0.0, 1.0) * step(style, 2.5) * step(0.5, style);
        inside *= mix(1.0, mix(room, 0.80 * slats, blind) * mull, fine);
        // joints and weathering between the panes
        float seam = clamp((0.03 - abs(f.y - 0.5 + 0.5 * sign(0.5 - f.y))) / w.y + 0.5, 0.0, 1.0);
        col *= mix(1.0, (0.78 + 0.44 * vnoise(vec2(vF.x * 9.0 + seed * 50.0, vF.y * 2.2))) * (1.0 - 0.35 * seam), fine);
      }
      // glass picks up the sky and its neighbours
      vec3 rd = reflect(view, vN);
      float fr = 0.05 + 0.6 * pow(1.0 - clamp(-dot(view, vN), 0.0, 1.0), 4.0);
      vec3 env = airglow(normalize(vec3(rd.x, abs(rd.y) + 0.05, abs(rd.z) + 0.3))) * (0.5 + 0.7 * vnoise(vec2(rd.x * 9.0 + seed * 30.0, y * 0.8)));
      col = mix(col, env * (fr * 1.6 + 0.10), m * (1.0 - on * 0.6));
      col += wc * on * m * inside * side * (0.72 + 0.3 * uLevel + hot * (0.5 + 0.6 * uKick) + 1.6 * wave);
      // light strips on the corners and round the crown
      float px = max(fwidth(vF.x), 1e-4), py = max(fwidth(vF.w), 1e-4);
      float eW = 0.022, ed = vF.z - abs(vF.x);
      float strip = clamp((eW - ed) / px + 0.5, 0.0, 1.0) * min(1.0, eW / px * 1.2);
      float has = step(0.45, h11(seed * 5.3)) * hero;
      float grow = smoothstep(0.0, 0.5, frac);
      col += neon * strip * has * grow * (0.35 + 1.9 * lvl * lvl + 1.3 * wave);
      float trim = clamp((0.05 - vF.w) / py + 0.5, 0.0, 1.0) * min(1.0, 0.05 / py);
      col += neon * trim * (hero * (0.7 + 2.0 * lvl) + 0.16 * step(0.6, tint) + 0.8 * wave);
    }
  }
  o = vec4(enc(haze(col, vRel)), 1.0);
}`;

// ---- sky, streets and the bay ------------------------------------------------

const SKY = HEAD + `
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform float uFlip, uTraffic;
uniform sampler2D uMirror;
uniform float uLod;       // log2 of the size drawn over the standard size
uniform float uTaps;
// five octaves as standard; the reduced tier drops one, the high ones add two
// where the pixels (foot: size of one) can hold them
float fbm(vec2 p, float foot) {
  float s = 0.0, a = 0.5, f = 1.0;
  for (int i = 0; i < 7; i++) {
    float k = i < 4 ? 1.0 : tier(float(i - 3));
    if (i > 4) k *= fallstep(0.9, 0.3, foot * f);
    if (i < 5) s += a * 0.5;                            // what is left out keeps its mean
    if (k > 0.0) s += a * k * (vnoise(p) - 0.5);
    else if (i > 4) break;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; f *= 2.0;
  }
  return s;
}
vec3 sky(vec3 d) {
  vec3 c = airglow(d);
  float y = max(d.y, 0.0);
  vec2 p = vec2(d.x, d.z) / (y + 0.16);
  // stars between the clouds
  vec2 sp = vec2(d.x / max(d.z, 0.2), d.y) * 150.0;
  vec2 si = floor(sp), sf = sp - si - 0.5;
  float sr = h21(si + 40.0);
  vec2 so = (vec2(h21(si + 3.0), h21(si + 11.0)) - 0.5) * 0.7;
  float star = step(0.95, sr) * pow(h21(si + 77.0), 3.0) * 1.8 * exp(-dot(sf - so, sf - so) * 60.0) * (0.4 + 0.6 * sin(uTime * (1.0 + sr) + sr * 90.0) * 0.5 + 0.3);
  vec2 q = p * vec2(0.55, 0.75) + vec2(uDrift * 0.02, uTime * 0.012);
  float foot = 2.0 * uFov.y / uRes.y / ((y + 0.16) * (y + 0.16));
  float wx = fbm(q * 0.8 + 11.0, 1e3);
  float n = fbm(q + wx * 1.4, foot);
  float n2 = fbm(q + wx * 1.4 + vec2(0.05, -0.16), foot);   // offset towards the city: relief
  float cl = smoothstep(0.36, 0.72, n);
  float rel = clamp((n - n2) * 5.0 + 0.45, 0.0, 1.4);
  float beat = 0.8 + 0.5 * uBass + 0.25 * uKick;
  float side = clamp((d.x / max(d.z, 0.2) - uCx / uCam.z) * 0.7 + 0.5, 0.0, 1.0);
  vec3 under = mix(uGlow, mix(uNeonA, uNeonB, side) * 0.35 + uHaze * 0.5, smoothstep(0.05, 0.42, y));
  c += vec3(0.8, 0.9, 1.0) * star * smoothstep(0.08, 0.3, y) * (1.0 - cl) * 0.9;
  c = mix(c, uTop * 0.7 + under * rel * beat * (0.30 + 0.75 * exp(-y * 3.0)), cl * smoothstep(0.02, 0.16, y) * 0.9);
  return c;
}
float cars(float s, float ph, float seed) {
  float x = s - ph, i = mod(floor(x), 96.0), f = fract(x);
  return step(h11(i + seed), 0.7) * smoothstep(0.0, 0.5, f) * fallstep(0.95, 0.85, f);
}
vec3 streets(vec3 d) {
  float t = uCam.y / max(-d.y, 1e-3);
  vec3 r = d * t;
  float X = r.x + uCam.x, z = r.z - uCam.z;
  vec3 c = uHaze * 0.10;
  // avenues run inland every eighth lot
  float a = (fract(X / 12.0 + 0.5 / 8.0) - 0.5 / 8.0) * 12.0;
  float w = max(t * uFov.y * 2.0 / uRes.y, 0.02);
  float road = fallstep(0.85, 0.7, abs(a));
  float l1 = (a - 0.28) / (0.09 + w), l2 = (a + 0.28) / (0.09 + w);
  float lane1 = exp(-l1 * l1), lane2 = exp(-l2 * l2);
  float av = mod(floor(X / 12.0 + 0.0625), 12.0);       // the city repeats every 12 avenues
  float s = z / 1.5;
  vec3 car = vec3(1.0, 0.13, 0.07) * lane1 * cars(s, uTraffic, av) + vec3(1.0, 0.82, 0.58) * lane2 * cars(-s, uTraffic, av + 4.0);
  c += uWarm * (0.03 + 0.10 * road);
  c += car * (1.8 + 3.0 * uKick);
  c += mix(uNeonA, uNeonB, 0.5) * ring(vec2(r.x, z)) * 0.35;
  // wet asphalt
  c += dec(textureLod(uMirror, clamp(vUv + vec2(0.0, 0.004 * (vnoise(r.xz * 3.0) - 0.5)), 0.002, 0.998), 0.0).rgb) * (0.22 + 0.3 * road);
  return haze(c, r);
}
vec3 water(vec3 d) {
  float t = uCam.y / max(-d.y, 1e-3);
  vec3 r = d * t;
  vec2 p = vec2(r.x + uDrift, r.z);
  float foot = t * uFov.y * 2.0 / uRes.y / max(-d.y, 0.05);
  // three sets of ripples, each fading out before it can alias
  vec2 g = vec2(0.0);
  float a = 1.0, f = 0.9;
  mat2 R = mat2(0.966, 0.259, -0.259, 0.966);
  vec2 q = p * vec2(0.34, 1.25);
  for (int i = 0; i < 6; i++) {
    float k = a * fallstep(1.1, 0.25, foot * f) * (i < 3 ? 1.0 : tier(float(i - 2)));
    if (k <= 0.0) break;                               // finer ones are gone as well
    vec2 s = q * f + vec2(uTime * 0.35, -uTime * 0.55) * (1.0 + float(i) * 0.4);
    float n0 = vnoise(s);
    g += k * (vec2(vnoise(s + vec2(0.12, 0.0)), vnoise(s + vec2(0.0, 0.12))) - n0) / 0.12;
    q = R * q; f *= 2.1; a *= 0.62;
  }
  // the beat arrives in the bay as a swell
  float rr = length(vec2(r.x - uCx, (r.z - uCam.z) * 1.2)), sw = 0.0;
  for (int i = 0; i < ${WAVES}; i++) { float x = rr - uWaves[i].x * 0.8; sw += uWaves[i].y * exp(-x * x * 1.2) * sin(x * 4.0); }
  g.y += sw * 0.6;
  vec2 off = vec2(g.x * 0.006, g.y * 0.034) * (0.55 + 6.0 / (t + 4.0));
  vec3 c = vec3(0.0);
  float ws = 0.0;
  // light smears vertically in rough water
  float len = 0.022 + 0.030 * fallstep(30.0, 5.0, t);
  for (int i = 0; i < 31; i++) {
    if (float(i) >= uTaps) break;
    float k = ((float(i) + 0.5) / uTaps * 2.0 - 1.0) * (15.0 / 14.0);
    float wt = exp(-k * k * 1.6);
    vec2 uv = vUv + off * (0.75 + 0.25 * k) + vec2(0.0, k * len);
    c += dec(textureLod(uMirror, clamp(uv, 0.002, 0.998), 1.4 + uLod).rgb) * wt;
    ws += wt;
  }
  c /= ws;
  float cosi = clamp(-d.y + g.y * 0.10, 0.0, 1.0);
  float fr = 0.30 + 0.70 * pow(1.0 - cosi, 3.0);
  vec3 deep = uTop * 0.35 + uHaze * 0.05;
  c = deep + c * fr * 1.25;
  // facets that catch the glow over the city
  c += (uHaze * 0.25 + uGlow * 0.10) * smoothstep(0.25, 1.3, g.y) * (0.5 + 0.5 * uLevel);
  c += mix(uNeonA, uNeonB, clamp((r.x - uCx) / 36.0 + 0.5, 0.0, 1.0)) * max(sw, 0.0) * 0.12;
  return c;
}
void main() {
  vec3 d = normalize(vec3((vUv * 2.0 - 1.0) * uFov, 1.0) * transpose(uRot));
  if (uFlip > 0.5) d.y = -d.y;
  vec3 c;
  if (d.y >= -0.0005) c = sky(d);
  else {
    float t = uCam.y / -d.y;
    if (uFlip > 0.5) c = airglow(vec3(d.x, 0.0, d.z));
    else c = d.z * t < uCam.z - 2.54 ? water(d) : streets(d);
  }
  o = vec4(enc(c), 1.0);
}`;

// ---- searchlights ------------------------------------------------------------

const BEAM_VS = HEAD + `
uniform vec4 uBase[${BEAMS}];     // position relative to the camera, brightness
uniform vec4 uDir[${BEAMS}];      // direction, colour mix
uniform float uFlip;
out vec2 vP;
flat out vec4 vC;
void main() {
  vec4 b = uBase[gl_InstanceID], d = uDir[gl_InstanceID];
  float s = gl_VertexID == 0 || gl_VertexID == 1 || gl_VertexID == 3 ? 0.0 : 1.0;
  float e = gl_VertexID == 0 || gl_VertexID == 2 || gl_VertexID == 5 ? -1.0 : 1.0;
  vec3 p = b.xyz + d.xyz * s * 46.0;
  vec3 sd = cross(d.xyz, b.xyz);
  sd /= max(length(sd), 1e-3);
  float w = 0.10 + 2.3 * s;
  p += sd * e * w;
  if (uFlip > 0.5) p.y = -(p.y + uCam.y) - uCam.y;
  vP = vec2(e * w, s);
  vC = vec4(mix(uNeonA, uNeonB, d.w) * 0.6 + uCool * 0.35, b.w);
  vec3 v = p * uRot;
  gl_Position = vec4(v.xy / uFov, v.z * ${((FAR + NEAR) / (FAR - NEAR)).toFixed(6)} - ${((2 * FAR * NEAR) / (FAR - NEAR)).toFixed(6)}, v.z);
}`;
const BEAM_FS = HEAD + `
in vec2 vP;
flat in vec4 vC;
out vec4 o;
void main() {
  float y = clamp(vP.y, 0.0, 1.0);       // multisampling extrapolates past the ends
  float w = 0.10 + 2.3 * y;
  float x = vP.x / w;
  float a = pow(max(0.0, 1.0 - x * x), 2.0) * (0.12 + 0.88 * exp(-y * 5.0)) * (1.0 - y);
  float core = exp(-x * x * 14.0);
  o = vec4(vC.rgb * vC.w * a * (0.5 + core) * (0.85 + 0.3 * vnoise(vec2(vP.y * 22.0 - uTime * 0.5, x * 1.5))), 0.0);
}`;

const FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform float uExp;
uniform vec3 uTop;
uniform float uQ;
vec3 dec(vec3 c) { return c / max(0.02, 1.0 - max(c.r, max(c.g, c.b))); }
void main() {
  vec3 c = dec(texture(uTex, vUv).rgb) * uExp;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float y = dot(c, vec3(0.3, 0.6, 0.1));
  c = mix(vec3(y), c, 1.16);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
  // the night is all slow gradients: dither away the 8-bit steps
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(clamp(c + n * clamp(uQ - 1.0, 0.0, 1.0) / 255.0, 0.0, 1.0), 1.0);
}`;

// glow at the horizon, haze, top of the sky, warm and cool windows, neon for
// the bass and the treble end
const GRADES = [
  [[0.95, 0.36, 0.16], [0.10, 0.20, 0.34], [0.008, 0.020, 0.050], [1.0, 0.58, 0.24], [0.50, 0.82, 1.0], [1.0, 0.24, 0.42], [0.08, 0.85, 0.95]],
  [[0.80, 0.16, 0.46], [0.17, 0.12, 0.36], [0.014, 0.012, 0.052], [1.0, 0.54, 0.30], [0.56, 0.72, 1.0], [1.0, 0.46, 0.12], [0.62, 0.28, 1.0]],
  [[0.12, 0.62, 0.62], [0.05, 0.20, 0.30], [0.004, 0.022, 0.044], [1.0, 0.50, 0.17], [0.45, 0.95, 1.0], [0.05, 0.90, 0.78], [1.0, 0.55, 0.14]],
  [[1.0, 0.46, 0.12], [0.24, 0.14, 0.24], [0.020, 0.014, 0.040], [1.0, 0.62, 0.26], [0.70, 0.80, 1.0], [1.0, 0.44, 0.10], [1.0, 0.16, 0.50]],
];

/** Every box in the city, front rows first so depth testing saves work. */
function buildCity() {
  let s = 90210;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  const box = (...v) => out.push(...v);
  // the bay highway and the quay wall: long pieces that tile with the city
  for (let i = 0; i < COLS; i += 4) {
    const x = (i + 2) * PITCH;
    box(x, -1.75, PITCH * 2, 0.42, 1.02, 0.86, 0, 0, 0.5, 4, 0, 0, 0, 0, 1, 0);
    box(x, -2.0, PITCH * 2, 0.02, 1.17, 1.04, 0, 0, 0.21, 5, 0, 0, 0, 0, 0, 0);
    box(x, -1.6, PITCH * 2, 0.02, 1.19, 1.06, 0, 0, 0.83, 5, 0, 0, 0, 0, 1, 0);
    box(x, -2.5, PITCH * 2, 0.08, 0.2, 0, 0, 0, 0.5, 4, 0, 0, 0, 0, 0.5, 0);
    for (const o of [-1.5, 1.5]) box(x + o, -1.75, 0.07, 0.2, 0.86, 0, 0, 0, 0.5, 4, 0, 0, 0, 0, 0, 0);
  }
  for (let r = 0; r < ROWS; r++) {
    const far = r > 6;
    for (let c = 0; c < COLS; c++) {
      if (c % 8 === 0 || (far && c % 8 > 4 && c % 2 === 0)) continue;   // avenues, thinner far away
      const x = c * PITCH, z = r * ROWZ;
      const seed = rnd();
      const hero = r < 2 ? 1 : 0;
      const kind = rnd();
      const st = Math.floor(rnd() * 4);
      const hw = (hero ? 0.47 : 0.44) + rnd() * 0.14, hd = 0.45 + rnd() * 0.25;
      let rest, gain;
      if (r === 0) { rest = 0.9 + rnd() * 0.7; gain = 8.8 + rnd() * 1.4; }
      else if (r === 1) { rest = 1.4 + rnd() * 1.2; gain = 9.2 + rnd() * 1.6; }
      else { rest = 1.6 + rnd() * 2.6 + (rnd() > 0.86 ? 3 + rnd() * 3 : 0); gain = 5.5 * Math.exp(-r * 0.09) * (0.5 + rnd()); }
      const oz = (rnd() - 0.5) * 0.3;
      const B = (w, d, a, b, tp = 0, ch = 0, k = 0, ox = 0, style = st) =>
        box(x, z, w, d, a, b, tp, ch, seed, k, r, rest, ox, oz, style, gain);
      let crown = 0;                                   // how far it sticks out above the roof line
      if (kind < 0.30) {                               // setbacks
        B(hw, hd, 1.9, 99); B(hw * 0.78, hd * 0.78, 0.7, 1.9); B(hw * 0.54, hd * 0.54, 0, 0.7);
        if (!far) B(hw * 0.3, hd * 0.3, -0.3, 0);
        crown = 0.3;
        if (rnd() > 0.35) { B(0.022, 0.022, -1.2, -0.3, 0, 0, 2); }
      } else if (kind < 0.48) {                        // slab with plant room
        B(hw, hd, 0, 99);
        if (!far) { B(hw * 0.5, hd * 0.5, -0.2, 0, 0, 0, 0, hw * 0.25); crown = 0.2; }
      } else if (kind < 0.64) {                        // tapered crown and needle
        B(hw * 0.92, hd * 0.92, 0.5, 99, 0, 0.35); B(hw * 0.92, hd * 0.92, -0.75, 0.5, 0.82, 0.35);
        B(0.03, 0.03, -1.6, -0.75, 0.6, 0, 2);
        crown = 0.75;
      } else if (kind < 0.80) {                        // octagon with a lantern
        B(hw, hw, 0.35, 99, 0, 0.55); B(hw * 0.8, hw * 0.8, 0, 0.35, 0, 0.55); B(hw * 0.95, hw * 0.95, -0.12, 0, 0, 0.55);
        crown = 0.12;
      } else if (kind < 0.91) {                        // two blades
        B(hw * 0.44, hd, 0, 99, 0, 0, 0, -hw * 0.54); B(hw * 0.44, hd * 0.9, 0.9, 99, 0, 0, 0, hw * 0.54);
        B(0.02, 0.02, -0.9, 0, 0, 0, 2, -hw * 0.54);
      } else {                                         // wedge roof
        B(hw, hd, 0.4, 99); B(hw, hd, -0.5, 0.4, -0.9); crown = 0.5;
      }
      if (r === 0) B(hw * 0.8, 0.16, -crown - 0.11, -crown, 0, 0, 1);
    }
  }
  return new Float32Array(out);
}

export class SpectrumCity {
  constructor() {
    this.name = 'Spectrum City';
    this.fx = { bloom: 0.55, threshold: 0.5, knee: 0.25, vignette: 0.2, grain: 0, sharpen: 0.1 };
    this.x = Math.random() * P;
    this.drift = 0;
    this.time = Math.random() * 300;
    this.traffic = 0;
    this.kick = this.bass = this.treb = this.level = 0;
    this.lv = new Float32Array(BANDS);
    this.pk = new Float32Array(BANDS);
    this.hold = new Float32Array(BANDS);
    this.top = new Float32Array(BANDS).fill(0.45);
    this.rows = new Float32Array(BANDS * ROWS * 2);
    this.hist = Array.from({ length: ROWS + 2 }, () => new Float32Array(BANDS * 2));
    this.head = 0;
    this.tick = 0;
    this.waves = Array.from({ length: WAVES }, () => ({ r: 999, s: 0, v: 20 }));
    this.wbuf = new Float32Array(WAVES * 2);
    this.next = 0;
    this.idle = 0;
    this.base = new Float32Array(BEAMS * 4);
    this.dir = new Float32Array(BEAMS * 4);
    this.sweep = 0;
  }

  warm() {
    this.k ||= new GLKit();
    if (!this.k.ok || this.sky) return;
    this.sky = this.k.program(SKY);
    this.city = this.k.program(CITY_FS, CITY_VS);
    this.beam = this.k.program(BEAM_FS, BEAM_VS);
    this.final = this.k.program(FINAL);
  }

  release() {
    this.q = undefined;
    if (this.tg) {
      const { k } = this, gl = k.gl;
      k.free(this.tg.mirror);
      k.free(this.tg.flat);
      gl.deleteFramebuffer(this.tg.fbo);
      gl.deleteRenderbuffer(this.tg.col);
      gl.deleteRenderbuffer(this.tg.dep);
      this.tg = null;
    }
    if (this.geo) {
      const gl = this.k.gl;
      gl.deleteVertexArray(this.geo.vao);
      gl.deleteBuffer(this.geo.buf);
      gl.deleteTexture(this.geo.bars);
      this.geo = null;
    }
  }

  _targets(W, H) {
    if (this.tg && this.tg.W === W && this.tg.H === H) return this.tg;
    const { k } = this, gl = k.gl;
    if (this.tg) {
      k.free(this.tg.mirror);
      k.free(this.tg.flat);
      gl.deleteFramebuffer(this.tg.fbo);
      gl.deleteRenderbuffer(this.tg.col);
      gl.deleteRenderbuffer(this.tg.dep);
    }
    const flat = k.target(W, H);
    const mirror = k.target(Math.max(2, W >> 1), Math.max(2, H >> 1), { depth: true });
    gl.bindTexture(gl.TEXTURE_2D, mirror.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // the multisampled scene
    const F = flat.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8;
    const n = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, F, gl.SAMPLES)?.[0] || 0);
    const mk = (fmt) => {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H);
      return rb;
    };
    const col = mk(F), dep = mk(gl.DEPTH_COMPONENT24);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.tg = { W, H, flat, mirror, fbo, col, dep };
    return this.tg;
  }

  _geometry() {
    if (this.geo) return this.geo;
    const gl = this.k.gl;
    this.data ||= buildCity();
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const bars = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, bars);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, BANDS, ROWS, 0, gl.RG, gl.FLOAT, null);
    this.geo = { vao, buf, bars, n: this.data.length / 16 };
    return this.geo;
  }

  _advance(audio, dt) {
    const ease = (p, v, up, dn) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    this.bass = ease(this.bass, audio.bass || 0, 14, 5);
    this.treb = ease(this.treb, audio.treb || 0, 14, 6);
    this.level = ease(this.level, audio.level || 0, 5, 1.5);
    this.kick = ease(this.kick, audio.beatPulse || 0, 22, 5);
    this.time += dt;
    const v = 0.55 + 1.3 * this.level;
    this.x = (this.x + v * dt) % P;
    this.drift = (this.drift + v * dt) % 4096;
    this.traffic = (this.traffic + (0.8 + 1.6 * this.level + 3.5 * this.kick * this.kick) * dt) % 96;
    this.sweep = (this.sweep + (0.16 + 0.5 * this.level + 0.5 * this.kick) * dt) % (Math.PI * 2000);

    this.idle += dt;
    let s = 0;
    if (audio.beat && this.idle > 0.2) s = 0.55 + 0.6 * Math.min(1, this.bass * 1.4);
    else if (this.idle > 4) s = 0.4;
    if (s) {
      this.waves[this.next] = { r: 0, s, v: s < 0.5 ? 8 : 24 };
      this.next = (this.next + 1) % WAVES;
      this.idle = 0;
    }
    this.waves.forEach((w, i) => {
      w.r = Math.min(999, w.r + w.v * dt);
      this.wbuf[i * 2] = w.r;
      this.wbuf[i * 2 + 1] = w.s * Math.min(1, w.r / 3) * Math.max(0, 1 - w.r / 46) ** 1.5;
    });
  }

  _bars(dt) {
    const { spec } = this.k;
    const calm = Math.max(0, 1 - this.level * 9);
    for (let i = 0; i < BANDS; i++) {
      const a = Math.floor((i / BANDS) * 116), b = Math.max(a + 1, Math.floor(((i + 1) / BANDS) * 116));
      let m = 0;
      for (let j = a; j < b; j++) m = Math.max(m, spec[j]);
      // each band is judged partly against its own recent loudness
      this.top[i] = Math.max(0.22, m, this.top[i] - (this.top[i] - 0.22) * dt * 0.12);
      let v = Math.pow(m, 1.5) * 0.62 + Math.pow(m / this.top[i], 3.0) * 0.45 * Math.min(1, m * 3);
      // with nothing playing the skyline breathes
      const t = this.time;
      v += calm * (0.30 + 0.16 * Math.sin(i * 0.31 + t * 0.23) + 0.12 * Math.sin(i * 0.83 - t * 0.17) + 0.07 * Math.sin(i * 2.1 + t * 0.11));
      v = Math.min(1, v);
      this.lv[i] += (v - this.lv[i]) * (1 - Math.exp(-(v > this.lv[i] ? 17 : 4.2) * dt));
      this.hold[i] += dt;
      if (this.lv[i] >= this.pk[i]) { this.pk[i] = this.lv[i]; this.hold[i] = 0; }
      else if (this.hold[i] > 0.45) this.pk[i] = Math.max(this.lv[i], this.pk[i] - (this.hold[i] - 0.45) * 1.1 * dt);
    }
    // each row inland hears it a little later: samples of the past at a fixed
    // rate, interpolated so the frame rate does not matter
    const N = this.hist.length;
    this.tick += dt / 0.045;
    while (this.tick >= 1) {
      this.tick -= 1;
      this.head = (this.head + 1) % N;
      this._pack(this.hist[this.head], 0);
    }
    this._pack(this.rows, 0);
    this._pack(this.rows, BANDS * 2);
    for (let r = 2; r < ROWS; r++) {
      const a = this.hist[(this.head - r + 2 + N) % N], b = this.hist[(this.head - r + 1 + N) % N];
      const at = r * BANDS * 2;
      for (let i = 0; i < BANDS * 2; i++) this.rows[at + i] = b[i] + (a[i] - b[i]) * this.tick;
    }
  }

  _pack(out, at) {
    for (let i = 0; i < BANDS; i++) {
      out[at + i * 2] = this.lv[i];
      out[at + i * 2 + 1] = this.pk[i];
    }
  }

  _camera() {
    const t = this.time;
    const yaw = 0.27 * Math.sin(t * 0.071) + 0.07 * Math.sin(t * 0.163 + 1);
    const y = 4.2 + 1.9 * Math.sin(t * 0.093 + 0.6);
    const D = 21 + 2.6 * Math.sin(t * 0.057 + 2);
    const pitch = 0.045 - (y - 4.2) * 0.024;
    const roll = 0.022 * Math.sin(t * 0.13);
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u0 = [f[1] * r0[2] - f[2] * r0[1], f[2] * r0[0] - f[0] * r0[2], f[0] * r0[1] - f[1] * r0[0]];
    const c = Math.cos(roll), s = Math.sin(roll);
    const R = r0.map((v, i) => v * c + u0[i] * s), U = u0.map((v, i) => v * c - r0[i] * s);
    return { y, D, cx: Math.tan(yaw) * D, rot: [...R, ...U, ...f] };
  }

  _beams(cam) {
    for (let i = 0; i < BEAMS; i++) {
      const wx = (i + 0.5) * (P / BEAMS);
      const x = ((((wx - this.x + P / 2) % P) + P) % P) - P / 2;
      const a = this.sweep * (0.8 + 0.13 * (i % 4)) + i * 2.4;
      const dx = 0.62 * Math.sin(a), dz = 0.30 * Math.cos(a * 0.7), n = Math.hypot(dx, 1, dz);
      const edge = Math.max(0, Math.min(1, (P / 2 - Math.abs(x)) / 10));
      this.base.set([x, -cam.y, 5 + (i % 3) * 6 + cam.D, edge * (0.16 + 0.22 * this.level + 0.30 * this.kick)], i * 4);
      this.dir.set([dx / n, 1 / n, dz / n, (i % 3) / 2], i * 4);
    }
  }

  _grade() {
    const x = (this.time / 45) % GRADES.length;
    const i = Math.floor(x);
    let m = Math.max(0, (x - i - 0.55) / 0.45);
    m = m * m * (3 - 2 * m);
    const p = GRADES[i], q = GRADES[(i + 1) % GRADES.length];
    return p.map((c, j) => c.map((v, n) => v + (q[j][n] - v) * m));
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const { k } = this;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    this._advance(audio, dt);
    if (!k.ok || !k.ready(this.sky, this.city, this.beam, this.final)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#04060f');
      g.addColorStop(0.6, '#1c1a2c');
      g.addColorStop(1, '#05070d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    k.begin(w, h, BUDGET);
    k.audio(audio, dt);
    this._bars(dt);
    // a new tier fades in over about a second
    const d = k.detail;
    this.q = this.q === undefined ? d : this.q + Math.max(-dt * 1.6, Math.min(dt * 1.6, d - this.q));
    const std = h * Math.sqrt(Math.min(1, BUDGET / (w * h)));
    const tg = this._targets(k.W, k.H);
    const geo = this._geometry();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, geo.bars);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, ROWS, gl.RG, gl.FLOAT, this.rows);

    const cam = this._camera();
    this._beams(cam);
    const [glow, hz, top, warm, cool, nA, nB] = this._grade();
    const fov = 0.52;
    const u = {
      uCam: [this.x, cam.y, cam.D], uRot: cam.rot, uFov: [fov * k.W / k.H, fov], uCx: cam.cx,
      uTime: this.time % 7200, uKick: this.kick, uBass: this.bass, uTreb: this.treb, uLevel: this.level,
      uGlow: glow, uHaze: hz, uTop: top, uWarm: warm, uCool: cool, uNeonA: nA, uNeonB: nB,
      uWaves: this.wbuf, uTraffic: this.traffic, uDrift: this.drift,
      uBars: geo.bars, uMirror: tg.mirror, uBase: this.base, uDir: this.dir,
      uQ: this.q, uLod: Math.max(0, Math.log2(k.H / std)),
      uTaps: this.q < 1 ? Math.round(10 + 5 * this.q) : Math.round(15 + 8 * (this.q - 1)),
    };
    const scene = (target, flip) => {
      const v = { ...u, uFlip: flip };
      if (flip) v.uMirror = geo.bars;           // never sample what is being drawn
      k.pass(this.sky, v, target);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      k.use(this.city, v, target);
      gl.bindVertexArray(geo.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 66, geo.n);
      gl.bindVertexArray(k.h.vao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      gl.depthMask(false);
      k.use(this.beam, v, target);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, BEAMS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
    };
    scene(tg.mirror, 1);
    gl.bindTexture(gl.TEXTURE_2D, tg.mirror.tex);
    gl.generateMipmap(gl.TEXTURE_2D);           // rough water wants a soft image
    scene(tg, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tg.flat.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.final, { uTex: tg.flat, uTop: top, uExp: 0.62, uQ: this.q }, null);
    k.blit(ctx, w, h);
  }
}
