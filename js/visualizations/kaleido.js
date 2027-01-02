/**
 * Jewel Kaleidoscope: a mirrored tube looking onto a tray of cut stones.
 *
 * It is built the way the toy is. One triangular object chamber is ray traced
 * in full: faceted gems (convex plane sets) with internal reflection, colour
 * absorption and dispersion, glass shards, beads half full of liquid and gold
 * shot, tumbling over a guilloche enamel plate with gold scrollwork, caustics
 * and shadows. The pieces are bodies on the CPU, held loosely in a turning drum.
 * The mirrors then fold the whole screen into that triangle: first an N-fold
 * rosette, then the endless three-mirror tiling. The chamber is supersampled
 * and mip-mapped, so the picture stays crisp for the price of a small image.
 * Facet normals travel with the colour, so lamps sweep over the unfolded
 * window as one relief. A new mirror order arrives as a ring of light opening
 * from the middle.
 *
 * Every instrument has a part of the toy to itself (see lib/hearing.js):
 *   kick    a fist under the tray: the stones are thrown up and outwards, swell
 *           and the heart of the mosaic bulges towards the eye
 *   bass    a fat lens swells in the glass and stays while the note is held;
 *           low notes make it broad and wide, high ones tight round the heart
 *   snare   the mirrors slip: neighbouring wedges jump apart along the spokes,
 *           the joints flash, and it all snaps shut
 *   hats    pinpoint glints on the stones, in other places each time
 *   melody  each pitch belongs to one stone, which lights up from inside and
 *           twirls; the mirrors make a constellation of it
 *   drop    a new mirror order bursts open, after the glass has crept close
 *           during the break
 *
 * With frame time to spare the chamber and its plate grow with the screen, and
 * `uFine` (0 standard, 0.5 high, 1 ultra; eased, so a change never pops) adds
 * a smooth spectrum in place of three-colour dispersion, polished facet joints
 * seen through the stones and a finer engraving under the enamel.
 */
import { GLKit, qualityUsed } from '../lib/glhost.js?v=15';

const N_GEM = 11, N_SHARD = 3, N_BEAD = 4, N_SHOT = 6;
const PIECES = N_GEM + N_SHARD + N_BEAD + N_SHOT;
const PLANES = 25;
const CUTS = 4;
const BUDGET = 2.6e6;       // pixels drawn at the standard level
const TAU = Math.PI * 2;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
const float TAU = 6.2831853;
const float RI = 0.57735027;      // inradius of the chamber triangle, side 2
// smoothstep running downhill: reversed edges are undefined in GLSL
float fallstep(float hi, float lo, float x) { float t = clamp((hi - x) / max(hi - lo, 1e-7), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
`;

// ---- the plate behind the stones: enamel, gold scrolls, caustics, shadows
const PLATE_FRAG = `${HEAD}
out vec4 o;
uniform vec4 uPos[${PIECES}];
uniform vec4 uMat[${PIECES}];
uniform vec3 uGem[3];
uniform vec3 uEnA, uEnB, uL0, uL1;
uniform vec4 uPh;                 // plate spin, caustic, lamp, scroll
uniform float uFine, uEdge;   // uEdge: 1, less on a finer plate

vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }

// distance to the centre line of the scrollwork, minus the wire's half width
float scroll(vec2 p) {
  float r = max(length(p), 1e-4);
  float d = min(abs(r - 0.30), min(abs(r - 0.80), abs(r - 1.36))) - 0.013;
  d = min(d, abs(r - 0.345) - 0.005);
  d = min(d, abs(r - 0.755) - 0.005);
  for (int i = 0; i < 2; i++) {
    float n = i == 0 ? 8.0 : 14.0;
    float rc = i == 0 ? 0.55 : 1.08, R = i == 0 ? 0.185 : 0.215;
    float a = atan(p.y, p.x) + (i == 0 ? uPh.w : -uPh.w);
    float s = TAU / n;
    a = a - s * floor(a / s + 0.5);
    vec2 q = r * vec2(cos(a), sin(a)) - vec2(rc, 0.0);
    q.y = abs(q.y);
    float l = max(length(q), 1e-4), th = atan(q.y, q.x);
    // twin volutes: a spiral mirrored about the spoke
    float k = 0.075;
    float sp = abs(fract(l / k - th / TAU) - 0.5) * k;
    sp = max(sp - 0.0085 - 0.02 * l, l - R);
    d = min(d, max(sp, 0.028 - l));
    d = min(d, l - 0.034);
    d = min(d, abs(l - R) - 0.011);
    // leaves between the scrolls
    vec2 e = r * vec2(cos(abs(a) - s * 0.5), sin(abs(a) - s * 0.5)) - vec2(rc + R * 0.72, 0.0);
    e.y = abs(e.y) + 0.07;
    d = min(d, length(e) - 0.105);
  }
  return d;
}

float caustic(vec2 p, float t) {
  vec2 q = p * 4.2 - 250.0, i = q;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / max(length(q * 0.005 / vec2(abs(sin(i.x + tt)) + 1e-4, abs(cos(i.y + tt)) + 1e-4)), 1e-3);
  }
  return pow(clamp(1.17 - pow(c / 5.0, 1.4), 0.0, 1.0), 8.0);
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * 1.7;
  vec2 q = rot(p, uPh.x);
  float r = max(length(q), 1e-3), a = atan(q.y, q.x);

  // engine-turned enamel: engraved waves seen through coloured glass
  float w1 = r * 46.0 + 2.2 * sin(a * 24.0);
  float w2 = r * 46.0 - 2.2 * sin(a * 24.0);
  vec2 lamp = vec2(cos(uPh.z), sin(uPh.z)) * 0.7;
  vec2 dir = q / r;
  vec2 g = dir * (cos(w1) + cos(w2)) * 0.45 + vec2(-dir.y, dir.x) * (cos(w1) - cos(w2)) * 0.35;
  // a second, much finer cut along the same waves
  if (uFine > 0.0) {
    float cut = uFine * smoothstep(0.08, 0.25, r) * 0.30;
    g += dir * (cos(w1 * 4.0) + cos(w2 * 4.0)) * cut * 0.5;
  }
  vec3 n = normalize(vec3(g, 1.6));
  vec3 L = normalize(vec3(lamp - p, 0.8));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float sun = pow(max(dot(n, H), 0.0), 26.0);
  float zone = smoothstep(0.30, 0.31, r) - smoothstep(0.80, 0.81, r) + smoothstep(1.36, 1.37, r);
  vec3 en = mix(uEnA, uEnB, zone);
  vec3 col = en * (0.55 + 1.1 * max(dot(n, L), 0.0) + 3.6 * sun);

  float ca = caustic(p, uPh.y);
  col += (en * 6.0 + uL0 * 0.03) * ca * 1.05;

  // gold wire laid on top, with its own small shadow
  float d = scroll(q);
  float h = 0.004 * uEdge;
  vec2 e = vec2(h, 0.0);
  vec2 gd = vec2(scroll(q + e.xy) - scroll(q - e.xy), scroll(q + e.yx) - scroll(q - e.yx)) / (2.0 * h);
  col *= mix(0.30, 1.0, smoothstep(-0.005, 0.045, scroll(q - rot(vec2(0.012, -0.014), uPh.x))));
  float cov = fallstep(0.0025 * uEdge, -0.0025 * uEdge, d);
  float hgt = clamp(-d / 0.013, 0.0, 1.0);
  vec3 gn = normalize(vec3(rot(gd, -uPh.x) * (1.0 - hgt) * 1.5, 0.55 + hgt));
  vec3 rl = reflect(vec3(0.0, 0.0, -1.0), gn);
  float sky = 0.10 + 0.8 * pow(max(dot(rl, L), 0.0), 4.0) + 1.8 * pow(max(dot(rl, L), 0.0), 26.0)
            + 0.45 * smoothstep(0.35, 0.8, rl.x * 0.5 - rl.y * 0.6);
  vec3 gold = vec3(1.0, 0.60, 0.20) * sky * mix(vec3(1.0), uL0, 0.4) * 1.25;
  col = mix(col, gold, cov);

  // every piece throws a shadow, and focuses its colour into the middle of it
  for (int i = 0; i < ${PIECES}; i++) {
    vec4 s = uPos[i];
    float kind = uMat[i].x;
    vec2 v = p - s.xy - vec2(0.05, -0.07) * (1.0 + s.z);
    float l = length(v) / s.w;
    if (l > 1.7) continue;
    float sh = fallstep(1.45, 0.55, l);
    col *= 1.0 - sh * (kind == 3.0 ? 0.25 : 0.62);
    if (kind < 5.0) {
      vec3 c = uGem[int(uMat[i].y)];
      float arc = exp(-abs(l - 0.62 - 0.12 * sin(atan(v.y, v.x + 1e-5) * 3.0 + uMat[i].z * TAU)) * 13.0);
      col += c * (0.55 * arc + 0.5 * exp(-l * l * 6.0)) * (0.35 + 0.8 * uMat[i].w);
    }
  }
  o = vec4(min(col, vec3(8.0)), 1.0);
}`;

// ---- the object chamber. Two outputs: colour, and normal + gem mask + facet
const CHAMBER_FRAG = `${HEAD}
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oNrm;
uniform sampler2D uPlate;
uniform vec4 uPlane[${CUTS * PLANES}];
uniform vec4 uPos[${PIECES}];     // centre, radius
uniform vec4 uRot[${PIECES}];     // quaternion
uniform vec4 uMat[${PIECES}];     // kind, colour, seed, glow
uniform vec3 uGem[3];
uniform vec3 uL0, uL1, uEnA;
uniform vec4 uPh;
uniform vec2 uSlosh;
uniform float uPx, uFine;

const float ZB = -0.62;           // where the plate lies

vec3 qr(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 qi(vec4 q, vec3 v) { return v + 2.0 * cross(-q.xyz, cross(-q.xyz, v) + q.w * v); }

// the lamps on the viewer's side, seen only in reflections
vec3 lamps(vec3 d) {
  vec2 s = d.xy / (1.0 + max(d.z, -0.5));
  float c = cos(uPh.z), n = sin(uPh.z);
  s = vec2(c * s.x - n * s.y, n * s.x + c * s.y);
  float l = length(s);
  vec3 col = mix(uEnA * 1.2, uL1 * 0.16, smoothstep(-0.6, 0.8, s.y));
  col += uL0 * 3.6 * fallstep(0.10, 0.06, abs(s.x - 0.34)) * fallstep(0.62, 0.55, abs(s.y));
  col += uL1 * 3.0 * fallstep(0.09, 0.05, abs(s.y + 0.42)) * fallstep(0.5, 0.44, abs(s.x + 0.15));
  col += uL0 * 1.8 * fallstep(0.05, 0.02, abs(l - 0.80));
  col += vec3(5.0) * fallstep(0.10, 0.06, length(s - vec2(-0.38, 0.30)));
  return col;
}

vec3 behind(vec3 p, vec3 d, float lod) {
  if (d.z > -0.08) return lamps(d);
  vec2 q = p.xy + d.xy * ((ZB - p.z) / d.z);
  // the back light: a bright window under the plate for steep rays
  float far = smoothstep(1.2, 2.6, length(q));
  vec3 c = textureLod(uPlate, clamp(q / 3.4 + 0.5, 0.0, 1.0), lod).rgb;
  return mix(c, lamps(vec3(d.xy, -d.z)) * 0.7, far);
}

float hash(float x) { return fract(sin(x * 12.9898) * 43758.547); }

// gold rails along the mirrors and a jewelled boss where they meet.
// returns coverage; n = normal, m = 1 where it is stone, not metal
float mount(vec2 p, out vec3 n, out float m, out float ao) {
  m = 0.0;
  n = vec3(0.0, 0.0, 1.0);
  vec2 e0 = vec2(0.0, -1.0), e1 = vec2(0.8660254, 0.5), e2 = vec2(-0.8660254, 0.5);
  vec3 d = RI - vec3(dot(p, e0), dot(p, e1), dot(p, e2));
  vec2 en = d.x < d.y ? (d.x < d.z ? e0 : e2) : (d.y < d.z ? e1 : e2);
  float e = min(d.x, min(d.y, d.z));
  float along = dot(p, vec2(-en.y, en.x));
  vec2 v0 = vec2(0.0, 2.0 * RI), v1 = vec2(1.0, -RI), v2 = vec2(-1.0, -RI);
  vec2 a = p - v0, b = p - v1, c = p - v2;
  vec2 v = dot(a, a) < dot(b, b) ? a : b;
  v = dot(v, v) < dot(c, c) ? v : c;
  float l = max(length(v), 1e-4);
  vec2 vd = v / l;
  float cov = 0.0;
  float aa = uPx;
  ao = min(smoothstep(-0.01, 0.10, e), smoothstep(0.20, 0.30, l));
  // rail
  float x = e / 0.030;
  if (x < 1.0 + aa * 60.0) {
    cov = fallstep(0.030 + aa, 0.030 - aa, e);
    float s = clamp(x, 0.0, 1.0);
    n = vec3(-en * s, sqrt(max(1.0 - s * s, 0.02)));
  }
  // milgrain: a string of tiny gold beads beside it
  float cell = 0.03333333;
  vec2 g = vec2(e - 0.045, (fract(along / cell) - 0.5) * cell);
  float gl = length(g);
  if (gl < 0.0135 + aa) {
    vec2 k = g / 0.0135;
    cov = max(cov, fallstep(0.0135 + aa, 0.0135 - aa, gl));
    n = vec3(-en * k.x + vec2(-en.y, en.x) * k.y, sqrt(max(1.0 - dot(k, k), 0.02)));
  }
  // boss: collar, petals of set stones, centre cabochon
  if (l < 0.235) {
    float an = atan(vd.y, vd.x) + TAU / 24.0;
    float sg = TAU / 12.0;
    float aa2 = an - sg * floor(an / sg + 0.5);
    float base = an - aa2 - TAU / 24.0;
    vec2 lp = l * vec2(cos(aa2), sin(aa2));
    vec2 sc = lp - vec2(0.155, 0.0);
    float edge = 0.205 + 0.018 * cos(aa2 * 12.0);
    float cb = fallstep(edge + aa, edge - aa, l);
    if (cb > 0.0) {
      cov = max(cov, cb);
      float rim = clamp((l - edge + 0.03) / 0.03, 0.0, 1.0);
      n = normalize(vec3(vd * rim * 1.3, 1.0));
      float cr = clamp((abs(l - 0.105) - 0.012) / -0.012, 0.0, 1.0);
      if (cr > 0.0) n = normalize(vec3(vd * sign(l - 0.105) * (1.0 - cr) * 1.6, 1.0));
      float sl = length(sc / vec2(1.25, 1.0));
      if (sl < 0.030) {
        vec2 k = sc / 0.032;
        vec2 kk = vec2(cos(base) * k.x - sin(base) * k.y, sin(base) * k.x + cos(base) * k.y);
        n = normalize(vec3(kk, 0.75));
        m = fallstep(0.030, 0.030 - 2.0 * aa, sl);
      } else {
        n = normalize(mix(vec3(vd * -0.7, 1.0), n, smoothstep(0.030, 0.040, sl)));
      }
      if (l < 0.090) {
        n = normalize(vec3(v / 0.09 * 0.95, sqrt(max(1.0 - l * l / 0.0081 * 0.9, 0.05))));
        m = fallstep(0.090, 0.090 - 2.0 * aa, l) * 2.0;
      }
    }
  }
  return cov;
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(1.06, 0.92) + vec2(0.0, 0.28867513);
  float e = max(-p.y, max(0.8660254 * abs(p.x) + 0.5 * p.y, 0.0));
  if (e > RI + 0.05) { oCol = vec4(0.0); oNrm = vec4(0.5, 0.5, 0.0, 0.0); return; }

  vec3 mn; float mm, ao;
  float cov = mount(p, mn, mm, ao);

  vec3 ro = vec3(p * 0.775, 4.5);     // slight perspective, true at the stones
  vec3 rd = normalize(vec3(p * 0.05, -1.0));
  vec3 col = vec3(0.0), thr = vec3(1.0), disp = vec3(0.0);
  vec3 nrm = vec3(0.0, 0.0, 1.0);
  float gem = 0.0, facet = 0.0, lod = 0.0;
  int from = -1;
  bool open = true;

  if (cov < 0.999) for (int seg = 0; seg < 3; seg++) {
    float best = 1e3;
    int id = -1, fc = 0;
    vec3 bn = vec3(0.0), bo = vec3(0.0), bd = vec3(0.0);
    float be = 1.0;
    for (int i = 0; i < ${PIECES}; i++) {
      if (i == from) continue;
      vec3 oc = ro - uPos[i].xyz;
      float R = uPos[i].w, b = dot(oc, rd), D = b * b - dot(oc, oc) + R * R;
      if (D <= 0.0) continue;
      D = sqrt(D);
      if (-b - D > best || -b + D < 0.0) continue;
      float kind = uMat[i].x;
      vec3 lo = qi(uRot[i], oc) / R, ld = qi(uRot[i], rd);
      if (kind > 3.5) {
        float t = -b - D;
        if (t < 1e-3) continue;
        best = t; id = i; bo = lo; bd = ld; bn = lo + ld * (t / R); fc = 0; be = 1.0;
      } else {
        int base = int(kind) * ${PLANES};
        float tn = -1e3, t2 = -1e3, tf = 1e3;
        int f = 0;
        for (int j = 0; j < ${PLANES}; j++) {
          vec4 pl = uPlane[base + j];
          float dn = dot(pl.xyz, ld), s = pl.w - dot(pl.xyz, lo);
          if (abs(dn) < 1e-5) { if (s < 0.0) tn = 1e4; continue; }
          float t = s / dn;
          if (dn < 0.0) { if (t > tn) { t2 = tn; tn = t; f = j; } else t2 = max(t2, t); }
          else tf = min(tf, t);
        }
        if (tn >= tf || tn * R < 1e-3 || tn * R > best) continue;
        best = tn * R; id = i; bo = lo; bd = ld; bn = uPlane[base + f].xyz; fc = f; be = tn - t2;
      }
    }
    if (id < 0) break;

    vec4 mt = uMat[id];
    vec4 qt = uRot[id];
    float R = uPos[id].w;
    vec3 wn = qr(qt, bn);
    vec3 hp = ro + rd * best;
    float cs = clamp(-dot(wn, rd), 0.0, 1.0);
    vec3 tint = uGem[int(mt.y)];
    if (seg == 0) {
      gem = mt.x < 3.5 ? 1.0 : 0.55;
      facet = hash(float(fc) + mt.z * 91.0);
    }
    // facets are polished by hand: a trace of curvature gives each a gradient
    vec3 cn = normalize(wn + (hp - uPos[id].xyz) / R * (mt.x < 3.5 ? 0.16 : 0.0));
    if (seg == 0) nrm = cn;
    vec3 rf = lamps(reflect(rd, cn));

    if (mt.x > 4.5) {             // gold shot
      col += thr * vec3(1.0, 0.62, 0.24) * (rf * 0.85 + 0.05);
      if (seg == 0) gem = 0.0;
      open = false;
      break;
    }
    float ior = mt.x < 2.5 ? 1.78 : 1.48;
    float f0 = (ior - 1.0) / (ior + 1.0);
    float F = f0 * f0 + (1.0 - f0 * f0) * pow(1.0 - cs, 5.0);
    col += thr * rf * mix(tint, vec3(1.0), 0.45) * min(F, 1.0);
    // polished arrises catch the light
    if (mt.x < 3.5) col += thr * (tint * 0.5 + 0.12) * fallstep(0.035, 0.0, be) * (0.25 + 0.75 * max(dot(wn, normalize(vec3(-0.5, 0.6, 0.6))), 0.0));
    if (mt.x < 3.5) col += thr * (rf * 0.10 + tint * 0.25) * fallstep(0.013, 0.0, be) * uFine;  // and a hairline of polish
    thr *= 1.0 - F;

    vec3 lp = bo + bd * (best / R);
    vec3 d = refract(bd, bn, 1.0 / ior);
    float len = 0.0;
    vec3 xn = bn;
    if (mt.x > 3.5) {             // bead: glass ball, part full of liquid
      float t = max(-2.0 * dot(lp, d), 1e-3);
      vec3 up = qi(qt, normalize(vec3(uSlosh * (0.6 + mt.z), 0.35)));
      up = normalize(up);
      float lv = 0.12, h0 = dot(lp, up) - lv, hd = dot(d, up);
      float h1 = h0 + hd * t;
      float wet = h0 < 0.0 && h1 < 0.0 ? 1.0 : (h0 > 0.0 && h1 > 0.0 ? 0.0 : abs(min(h0, h1)) / max(abs(h1 - h0), 1e-4));
      len = t * (0.10 + 1.15 * wet);
      // the meniscus
      float men = abs(h0 * h1) < 0.02 ? 1.0 : 0.0;
      col += thr * tint * (0.10 + 0.55 * wet * (0.3 + mt.w)) * (0.4 + 0.6 * t * 0.5);
      float line = fallstep(0.05, 0.0, abs(h0)) ;
      col += thr * mix(tint, vec3(1.0), 0.5) * line * 0.55;
      lp += d * t;
      xn = normalize(lp);
      vec3 x = refract(d, -xn, ior);
      d = dot(x, x) < 0.5 ? reflect(d, -xn) : x;
    } else {
      int base = int(mt.x) * ${PLANES};
      vec3 od = d;
      for (int k = 0; k < 5; k++) {
        float t = 1e3, t2 = 1e3;
        int f = 0;
        for (int j = 0; j < ${PLANES}; j++) {
          vec4 pl = uPlane[base + j];
          float dn = dot(pl.xyz, d);
          if (dn < 1e-4) continue;
          float s = max(pl.w - dot(pl.xyz, lp), 0.0) / dn;
          if (s < t) { t2 = t; t = s; f = j; } else t2 = min(t2, s);
        }
        if (k == 0 && uFine > 0.0) {   // the joints of the back facets, seen through the stone
          float jn = fallstep(0.030, 0.0, t2 - t) * uFine;
          col += thr * tint * jn * (0.05 + 0.16 * mt.w);
          thr *= 1.0 - 0.30 * jn;
        }
        t = min(t, 3.0);
        lp += d * t;
        len += t;
        xn = uPlane[base + f].xyz;
        vec3 x = refract(d, -xn, ior);
        if (dot(x, x) > 0.5) {
          vec3 xr = refract(d, -xn, ior * 0.965), xb = refract(d, -xn, ior * 1.04);
          if (dot(xr, xr) > 0.5 && dot(xb, xb) > 0.5) disp += qr(qt, xb - xr) * 0.5;
          d = x;
          break;
        }
        if (k == 4) break;
        d = reflect(d, xn);
      }
      // light bouncing about inside the stone
      col += thr * tint * (0.03 + 0.12 * mt.w + 0.6 * max(mt.w - 0.12, 0.0)) * (0.5 + hash(float(fc) * 3.1 + mt.z)) * (mt.x > 2.5 ? 0.05 : 0.7);
    }
    float dens = mt.x > 3.5 ? 0.9 : (mt.x > 2.5 ? 0.5 : 0.75);
    thr *= pow(max(tint, vec3(0.012)), vec3(min(len, 5.0) * dens)) * (mt.x < 2.5 ? 1.7 : 1.0);
    ro = uPos[id].xyz + qr(qt, lp) * R;
    rd = normalize(qr(qt, d));
    from = id;
    if (mt.x < 2.5) thr *= 0.38 + 1.05 * hash(float(fc) * 1.7 + mt.z * 13.0);
    lod += 0.7;
  }
  if (open && cov < 0.999) {
    vec3 c = behind(ro, rd, lod);
    if (dot(disp, disp) > 1e-7) {
      if (uFine <= 0.0) {
        c.r = behind(ro, normalize(rd - disp), lod).r;
        c.b = behind(ro, normalize(rd + disp), lod).b;
      } else {                       // red and blue drawn out about the same centres
        float w = 0.3 * uFine;
        vec3 a0 = behind(ro, normalize(rd - disp * (1.0 + w)), lod), a1 = behind(ro, normalize(rd - disp), lod);
        vec3 a2 = behind(ro, normalize(rd - disp * (1.0 - w)), lod), b0 = behind(ro, normalize(rd + disp * (1.0 - w)), lod);
        vec3 b1 = behind(ro, normalize(rd + disp), lod), b2 = behind(ro, normalize(rd + disp * (1.0 + w)), lod);
        c = vec3(a1.r * 0.5 + (a0.r + a2.r) * 0.25,
                 c.g,
                 b1.b * 0.5 + (b0.b + b2.b) * 0.25);
      }
    }
    col += thr * c;
  }
  col *= mix(0.25, 1.0, ao);

  if (cov > 0.0) {
    vec3 rl = reflect(vec3(0.0, 0.0, -1.0), mn);
    vec3 lit = lamps(rl);
    vec3 gold = vec3(1.0, 0.56, 0.17) * (lit * 0.95 + 0.55 * smoothstep(0.35, 1.0, rl.z) + 0.03);
    vec3 st = uGem[mm > 1.0 ? 0 : 1];
    float fres = 0.05 + 0.6 * pow(1.0 - max(mn.z, 0.0), 3.0);
    vec3 stone = st * (0.10 + 0.55 * fallstep(0.7, -0.6, mn.y + mn.x * 0.4) + 0.18) + lit * fres * 1.5;
    col = mix(col, mix(gold, stone, min(mm, 1.0)), cov);
    nrm = normalize(mix(nrm, mn, cov));
    gem = mix(gem, min(mm, 1.0) * 0.5, cov);
    facet = mix(facet, 0.3, cov);
  }
  col = max(col, 0.0);
  oCol = vec4(sqrt(col / (1.0 + col)), 1.0);     // compressed: glints filter cleanly
  oNrm = vec4(nrm.xy * 0.5 + 0.5, gem, facet);
}`;

// ---- the mirrors
const MIRROR_FRAG = `${HEAD}
out vec4 o;
uniform vec2 uRes;
uniform sampler2D uCol, uNrm;
uniform vec4 uView;               // cos, sin of the roll, zoom, log2 texels per unit
uniform vec2 uOff;
uniform vec3 uFold;               // outer order, inner order, front radius
uniform vec3 uLens;               // the bass: weight, radius of its crest, tightness
uniform vec2 uSnap;               // the snare: slip (signed), flash
uniform vec3 uGlint;              // the hats: flash, which facets, how much air
uniform vec3 uL0, uL1, uEnA;
uniform vec4 uPh;
uniform float uLive, uKick;
uniform float uLine;              // height in pixels at which the joint is a pixel wide

vec3 tone(vec3 c) {
  c = max(c, 0.0);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.1));
}

void main() {
  vec2 s = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  float r = max(length(s), 1e-4);
  vec2 dir = s / r;
  // a circular swell in the glass. Its slope never reaches zero, so the
  // picture is magnified under the crest but never folds
  float x = r - uLens.y;
  float swell = uLens.x * exp(-x * x * uLens.z) * smoothstep(0.0, 0.25, r);
  float push = -0.58 * swell * x;
  // the kick: the fist bulges the heart of the picture out towards the eye
  float fist = 0.5 * uKick * exp(-r * r * 1.5);
  push -= fist * r;
  float fx = r - uFold.z;
  float front = exp(-abs(fx) * 26.0);
  push += 0.05 * exp(-fx * fx * 60.0) * sign(fx);
  float dome = 1.0 + 0.055 * r * r;
  vec2 p = (s + dir * push) * dome;
  p = vec2(uView.x * p.x - uView.y * p.y, uView.y * p.x + uView.x * p.y) * uView.z;

  // the rosette: N mirrors through the centre
  float N = fx < 0.0 ? uFold.y : uFold.x;
  float sec = TAU / N;
  float ki = floor(atan(p.y, p.x + 1e-6) / sec + 0.5), k = ki * sec;
  float c = cos(k), n = sin(k);
  p = vec2(c * p.x + n * p.y, c * p.y - n * p.x);
  vec2 mx = vec2(c, -n), my = vec2(n, c);        // images of the screen axes
  float sg = p.y < 0.0 ? -1.0 : 1.0;
  p.y *= sg; mx.y *= sg; my.y *= sg;
  float hs = sec * 0.5;
  float seam = min(p.y, abs(p.x * sin(hs) - p.y * cos(hs)));

  // the mirrors slip: every other wedge out, its neighbours in (an odd number
  // of them cannot alternate, so those go by an irregular pattern)
  float par = mod(N, 2.0) < 0.5 ? mod(ki, 2.0) * 2.0 - 1.0 : (sin(ki * 2.4 + 0.1) < 0.0 ? -1.0 : 1.0);
  p.x += uSnap.x * par * smoothstep(0.30, 0.60, r);

  // the tiling: three mirrors, as many bounces as it takes
  p += uOff;
  float bounce = 0.0;
  for (int i = 0; i < 18; i++) {
    float was = bounce;
    float d = -p.y - RI;
    if (d > 0.0) { p.y += 2.0 * d; mx.y = -mx.y; my.y = -my.y; bounce += 1.0; }
    vec2 e = vec2(0.8660254, 0.5);
    d = dot(p, e) - RI;
    if (d > 0.0) { p -= 2.0 * d * e; mx -= 2.0 * dot(mx, e) * e; my -= 2.0 * dot(my, e) * e; bounce += 1.0; }
    e.x = -e.x;
    d = dot(p, e) - RI;
    if (d > 0.0) { p -= 2.0 * d * e; mx -= 2.0 * dot(mx, e) * e; my -= 2.0 * dot(my, e) * e; bounce += 1.0; }
    if (bounce == was) break;
  }

  vec2 uv = (p - vec2(0.0, 0.28867513)) / vec2(2.12, 1.84) + 0.5;
  float lod = max(uView.w + log2(dome * max(1.0 - 0.58 * swell - fist, 0.3)) - 0.35, 0.0);
  vec4 A = textureLod(uCol, uv, lod);
  vec4 B = textureLod(uNrm, uv, lod);
  vec3 col = A.rgb * A.rgb;
  col = col / max(1.0 - col, 0.04);

  // the relief, unfolded back to the screen, under two wandering lamps
  vec2 ln = B.xy * 2.0 - 1.0;
  vec3 nn = vec3(dot(ln, mx), dot(ln, my), 0.0);
  nn.z = sqrt(max(1.0 - dot(nn.xy, nn.xy), 0.0));
  nn = normalize(nn + vec3(dir * (1.6 * r * fist - 2.2 * x * swell), 0.0));     // lamps slide over both
  float gem = B.z;
  float lum = dot(col, vec3(0.3, 0.59, 0.11));

  vec2 l0p = vec2(1.25, 0.62) * vec2(cos(uPh.x), sin(uPh.x * 2.0));
  vec2 l1p = vec2(-1.35, 0.70) * vec2(cos(uPh.y), sin(uPh.y));
  vec3 l0 = normalize(vec3(l0p - s, 0.75));
  vec3 l1 = normalize(vec3(l1p - s, 0.75));
  vec3 V = normalize(vec3(-s * 0.25, 1.0));
  float g0 = pow(max(dot(nn, normalize(l0 + V)), 0.0), 160.0);
  float g1 = pow(max(dot(nn, normalize(l1 + V)), 0.0), 160.0);
  vec3 metal = mix(vec3(1.0, 0.66, 0.28), vec3(1.0), min(gem * 1.6, 1.0));
  float relief = 0.30 + 0.62 * max(dot(nn, l0), 0.0) + 0.25 * max(dot(nn, l1), 0.0);
  // the lamps are near the glass: they pool light and leave the rest in shade
  vec2 q0 = l0p - s, q1 = l1p - s;
  float pool = 0.42 + 1.15 / (1.0 + 2.6 * dot(q0, q0)) + 0.75 / (1.0 + 3.2 * dot(q1, q1));
  vec3 body = col * relief * pool;

  // a slow twinkle, livelier with air in the sound
  float sp = 0.10 + 0.25 * uGlint.z;
  float tw = 0.5 + 0.5 * cos(TAU * (B.w + bounce * 0.137) + uPh.z);
  float tw2 = tw * tw * tw * tw;
  body *= 1.0 + gem * (0.35 * sp + 2.4 * sp * tw2);
  body += gem * tw2 * (0.03 + 0.20 * sp) * mix(uL1, uL0, tw) * (0.05 + lum);
  body += metal * (uL0 * g0 + uL1 * g1) * (0.30 + 0.6 * sp) * mix(1.5, 0.12 + 0.7 * lum, min(gem * 2.0, 1.0));

  // warm light gathers under the swell, with a thin glint along its crest
  body *= 1.0 + 0.8 * swell * (0.6 + 0.4 * uL0);
  body += uL0 * swell * exp(-x * x * 900.0) * 0.10 * (0.3 + lum);
  // the hats: pinpoints on the stones, others each time, flash like sparks
  if (uGlint.x > 0.01) {
    vec2 g = p * 13.0, id = floor(g);
    vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
    g = (g - id - 0.25 - 0.5 * h.xy) * 0.0769;
    float spark = exp(-dot(g, g) * 5500.0) * 9.0 + exp(-dot(g, g) * 700.0) * 0.5;
    body += (uL0 + 0.35) * step(fract(h.z + uGlint.y), 0.10) * (0.12 + 1.1 * h.x * h.x * h.x) * smoothstep(0.3, 0.5, gem) * smoothstep(0.15, 0.3, r) * uGlint.x * spark;
  }

  // each bounce costs a little light and leans the colour towards the glass
  body *= pow(vec3(0.945, 0.955, 0.965), vec3(bounce));
  // the same share of the picture at every resolution, only its edge gets crisper
  float mid = 2.8 / uLine * uView.z, soft = max(1.6 / uRes.y, 0.6 / uLine) * uView.z;
  float hair = 1.0 - smoothstep(mid - soft, mid + soft, seam);
  body *= 1.0 - 0.45 * hair;
  // the joints: a thread of light under a clear tone, a flash when they slip
  body += uL1 * (hair * 0.9 + 0.22 * exp(-seam * 22.0)) * uLive;
  body += (uL1 + 0.15) * (hair * 0.38 + 0.10 * exp(-seam * 30.0)) * uSnap.y * smoothstep(0.3, 0.7, r) * (0.45 + 0.8 * min(lum, 1.0));

  body += (uL0 + vec3(0.1)) * front * front * 0.30 * smoothstep(0.05, 0.5, uFold.z) + col * front * 1.6;
  body *= 1.12 - 0.13 * r;
  // a little more chroma and a firm toe keep the stones deep
  body = max(mix(vec3(dot(body, vec3(0.3, 0.59, 0.11))), body, 1.04), 0.0);
  float mx1 = max(body.r, max(body.g, body.b));
  body *= 1.12 / (1.0 + 0.42 * mx1);           // a shoulder that keeps the hue
  body = mix(body, vec3(mx1), 0.05 * mx1 / (mx1 + 1.2));
  vec3 t = tone(body * 0.76);
  o = vec4(mix(t, t * t * (3.0 - 2.0 * t), 0.45), 1.0);
}`;

// ---- palettes, linear rgb: three stones, two enamels, two lamps
const PALETTES = [
  { gem: [[0.90, 0.015, 0.05], [1.0, 0.42, 0.05], [0.95, 0.80, 0.68]], en: [[0.012, 0.030, 0.095], [0.16, 0.006, 0.022]], l: [[1.0, 0.80, 0.52], [1.0, 0.30, 0.26]] },
  { gem: [[0.03, 0.12, 0.95], [0.01, 0.72, 0.62], [0.36, 0.70, 1.0]], en: [[0.004, 0.070, 0.085], [0.010, 0.022, 0.150]], l: [[0.80, 0.90, 1.0], [0.10, 0.72, 0.95]] },
  { gem: [[0.45, 0.05, 0.92], [0.98, 0.14, 0.42], [1.0, 0.46, 0.66]], en: [[0.105, 0.008, 0.060], [0.045, 0.012, 0.135]], l: [[1.0, 0.78, 0.86], [0.62, 0.34, 1.0]] },
  { gem: [[0.01, 0.66, 0.24], [1.0, 0.44, 0.03], [0.62, 0.90, 0.30]], en: [[0.055, 0.022, 0.004], [0.003, 0.070, 0.048]], l: [[1.0, 0.86, 0.58], [0.20, 0.95, 0.58]] },
];
const ORDERS = [6, 8, 5, 12, 4, 10, 3, 7];

/** The cuts, as planes n.x <= d of a stone of radius 1, table towards +z. */
function cuts() {
  const all = [];
  const cut = (list) => {
    const R = list.map(([x, y, z, d]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d / l]; });
    while (R.length < PLANES) R.push([0, 0, 1, 2]);
    all.push(...R.slice(0, PLANES).flat());
  };
  // tilt from the axis in degrees, azimuth, plane passing (rad, z)
  const f = (deg, az, rad, z) => {
    const s = Math.sin(deg * Math.PI / 180), c = Math.cos(deg * Math.PI / 180);
    return [s * Math.cos(az), s * Math.sin(az), c, s * rad + c * z];
  };
  // round brilliant
  let L = [[0, 0, 1, 0.34]];
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    L.push(f(35, a, 0.93, 0.04), f(48, a + TAU / 16, 0.95, 0.04), f(180 - 42, a + TAU / 16, 0.93, -0.02));
  }
  cut(L);
  // emerald step cut
  L = [[0, 0, 1, 0.36]];
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    const rad = i % 4 === 0 ? 0.90 : i % 2 === 0 ? 0.62 : 0.86;
    L.push(f(62, a, rad, 0.05), f(33, a, rad - 0.10, 0.22), f(180 - 47, a, rad, -0.04));
  }
  cut(L);
  // trillion
  L = [[0, 0, 1, 0.30]];
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + 0.5;
    L.push(f(52, a, 0.60, 0.05), f(30, a, 0.52, 0.14), f(180 - 44, a, 0.60, -0.03));
    for (const s of [-1, 1]) L.push(f(50, a + s * 0.52, 0.68, 0.05), f(180 - 47, a + s * 0.42, 0.65, -0.03));
    L.push(f(58, a + TAU / 6, 0.86, 0.05));
  }
  cut(L);
  // shard: a bevelled splinter of plate glass
  L = [[0, 0, 1, 0.09], [0, 0, -1, 0.09]];
  [[0.2, 0.42], [1.5, 0.80], [2.7, 0.50], [3.9, 0.62], [5.2, 0.74]].forEach(([a, d]) => {
    L.push(f(90, a, d, 0), f(55, a, d - 0.02, 0.04), f(125, a, d - 0.02, -0.04));
  });
  cut(L);
  return new Float32Array(all);
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const wrap = (x) => x - TAU * Math.floor(x / TAU);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
// a repeatable scatter, so the show does not depend on Math.random
const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export class JewelKaleidoscope {
  constructor() {
    this.name = 'Jewel Kaleidoscope';
    this.fx = { bloom: 0.42, threshold: 0.6, knee: 0.25, vignette: 0.18, grain: 0, sharpen: 0.12 };
    this.planes = cuts();
    this.uPos = new Float32Array(PIECES * 4);
    this.uRot = new Float32Array(PIECES * 4);
    this.uMat = new Float32Array(PIECES * 4);
    this.seed = 1;
    this.p = [];
    for (let i = 0; i < PIECES; i++) {
      const g = i < N_GEM, s = !g && i < N_GEM + N_SHARD, b = !g && !s && i < N_GEM + N_SHARD + N_BEAD;
      const kind = g ? i % 3 : s ? 3 : b ? 4 : 5;
      const q = [rnd(i) - 0.5, rnd(i + 40) - 0.5, rnd(i + 80) * 0.6, 1];
      const l = Math.hypot(...q);
      const r = g ? 0.27 + 0.13 * rnd(i + 7) : s ? 0.40 + 0.08 * rnd(i) : b ? 0.13 + 0.05 * rnd(i) : 0.045 + 0.03 * rnd(i);
      const a = i * 2.39996, d = 1.16 * Math.sqrt((i + 0.5) / PIECES);
      const z = g ? 0 : s ? 0.36 : b ? 0.12 : -0.2;
      this.p.push({ kind, r, z0: z, a, d, x: Math.cos(a) * d, y: Math.sin(a) * d, z, vx: 0, vy: 0, vz: 0,
        q: q.map((v) => v / l), w: [0, 0, 0], glow: 0.12,
        seed: rnd(i + 200), note: g ? ((i * 4) % N_GEM) / (N_GEM - 1) : -9,
        colour: s ? (i % 2) : i % 5 === 4 ? 2 : (i % 5) % 2 });
    }
    this.ph = { drum: 0, plate: 0, caustic: 0, lamp: 0.6, scroll: 0, sweep: 0.3, sweep2: 1.1, tw: 0, roll: 0.2, off: 0.9, zoom: 0, pal: 0 };
    this.kick = this.kickT = 0;
    this.bass = 0; this.lens = 1;      // the swell: weight, radius
    this.slip = { age: 9, s: 0, side: 1 };
    this.high = this.tone = 0;
    this.hatSeed = 0;
    this.lastKick = 0;                 // seconds since one was heard
    this.lows = this.creep = 0;        // seconds of low end so far, creeping in during a break
    this.burst = 0;
    this.order = 0;
    this.front = 9;                    // the present order fills the screen
    this.hold = 0;
    this.fine = -1;                    // eased extra detail; < 0: not set yet
    this.beats = 0;
    this.slosh = [0.3, -0.8, 0, 0];
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pPlate ||= this.gl.program(PLATE_FRAG);
    this.pChamber ||= this.gl.program(CHAMBER_FRAG);
    this.pMirror ||= this.gl.program(MIRROR_FRAG);
  }

  release() {
    if (!this.gl?.ok) return;
    for (const n of ['plate', 'col', 'nrm']) { this.gl.free(this[n]); this[n] = null; }
    this.fine = -1;
  }

  _targets(k, line) {
    const gl = k.gl;
    // about two chamber texels per screen pixel each way
    const cap = 1152 * Math.max(1, k.H / line);
    const std = Math.max(256, Math.min(cap, Math.round(k.H / 64) * 64 + 64));
    const W = Math.min(2560, Math.round(std * [0.84, 1, 1.06, 1.15][k.detail] / 32) * 32);
    if (this.col && this.col.W === W) return;
    for (const n of ['plate', 'col', 'nrm']) k.free(this[n]);
    const mip = (t) => {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      return t;
    };
    const H = Math.round(W * 0.92 / 1.06);
    const P = W <= 1152 ? Math.min(1024, W) : Math.min(2048, Math.round(W / 36) * 32);
    this.plate = mip(k.target(P, P));
    this.col = mip(k.target(W, H));
    this.nrm = mip(k.target(W, H, { format: 'rgba8' }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.col.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.nrm.tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pPlate, this.pChamber, this.pMirror)) {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.6);
      g.addColorStop(0, '#2a0a18');
      g.addColorStop(1, '#070612');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    k.begin(w, h, BUDGET);
    // height drawn at the standard level on this display
    const { scale } = qualityUsed();
    const line = Math.min(h / scale, Math.sqrt(BUDGET * h / w));
    this._targets(k, line);
    const want = Math.max(0, k.detail - 1) / 2;
    this.fine = this.fine >= 0 ? this.fine + Math.max(-dt * 1.2, Math.min(dt * 1.2, want - this.fine)) : want;
    const U = this._simulate(audio, dt);
    U.uFine = this.fine;
    U.uLine = line;
    U.uEdge = Math.min(1, 1024 / this.plate.W);
    const gl = k.gl;
    const mips = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); };
    k.pass(this.pPlate, U, this.plate);
    mips(this.plate);
    k.pass(this.pChamber, { ...U, uPlate: this.plate, uPlane: this.planes, uPx: 1.06 / this.col.W }, this.col);
    mips(this.col);
    mips(this.nrm);
    const P = this.ph;
    // chamber texels per screen pixel, for the mip level
    const lod = Math.log2(Math.max(1e-3, (this.col.W / 2.12) * U.zoom * 2 / k.H));
    k.pass(this.pMirror, {
      ...U, uCol: this.col, uNrm: this.nrm,
      uView: [Math.cos(P.roll), Math.sin(P.roll), U.zoom, lod],
      uPh: [P.sweep, P.sweep2, P.tw, 0],
    }, null);
    k.blit(ctx, w, h);
  }

  _simulate(audio, dt) {
    const P = this.ph, h = audio.hear;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));

    // the kick. Without one for a while, music still nudges the tray in time
    this.lastKick = h.kick ? 0 : this.lastKick + dt;
    let hit = h.kick && 0.4 + 0.6 * h.kick;
    if (hit) this.beats++;
    const nudge = audio.beat && audio.musicActive && this.lastKick > 4 ? 0.2 : 0;
    this.kickT = Math.max(this.kickT * Math.exp(-dt / 0.13), hit, nudge);
    this.kick = ease(this.kick, this.kickT, 45, 22);
    const K = this.kick;

    // the bass line. A kick fills the same register: hold still while it sounds
    if (h.kickEnv < 0.3) this.bass = ease(this.bass, Math.max(0, h.bass * 1.25 - 0.15), 14, 5);
    this.lens = ease(this.lens, 1.12 - 0.8 * h.bassPitch, 10, 10);
    const idle = 0.12 * (0.7 + 0.3 * Math.sin(P.zoom * 2));

    // the snare: slipped at once, held for a moment, then shut
    const sl = this.slip;
    sl.age += dt;
    if (h.snare) { sl.age = 0; sl.s = 0.5 + 0.5 * h.snare; sl.side = -sl.side; }
    const slip = sl.s * Math.exp(-Math.max(0, sl.age - 0.05) / 0.08);

    if (h.hat) this.hatSeed = (this.hatSeed + 0.381966) % 1;
    this.high = ease(this.high, h.high, 10, 4);
    this.tone = ease(this.tone, h.tone, 10, 4);

    // the low end goes missing: creep closer, until it drops back in
    if (h.low > 0.3) this.lows = Math.min(20, this.lows + dt);
    const gone = this.lows > 4 && h.low < 0.22 && audio.musicActive;
    if (!audio.musicActive) this.lows = Math.max(0, this.lows - dt);
    this.creep = ease(this.creep, gone ? 1 : 0, 0.5, 3.5);
    if (h.drop) { this.creep = 1; this.burst = 1; hit = 1; }
    this.burst *= Math.exp(-1.2 * dt);

    P.drum = wrap(P.drum + dt * 0.085 * (1 - 0.7 * this.creep));
    P.plate = wrap(P.plate - dt * 0.05);
    P.scroll = wrap(P.scroll + dt * 0.03);
    P.caustic = (P.caustic + dt) % (TAU * 24);
    P.lamp = wrap(P.lamp + dt * 0.26);
    P.sweep = wrap(P.sweep + dt * 0.36);
    P.sweep2 = wrap(P.sweep2 - dt * 0.28);
    P.tw = wrap(P.tw + dt * 1.5);
    P.roll = wrap(P.roll + dt * 0.06);
    P.off = wrap(P.off + dt * 0.07);
    P.zoom = wrap(P.zoom + dt * 0.09);
    P.pal = (P.pal + dt / 22) % PALETTES.length;

    // a new mirror order: on a drop, on a kick, or in its own time when it is quiet
    this.hold += dt;
    this.front += dt * (0.55 + 0.9 * this.front) * (1 + 1.2 * this.burst);
    if ((h.drop && this.hold > 4)
      || (this.hold > 11 && this.front > 2.6 && (h.kick ? this.beats % 4 === 0 : this.hold > 17))) {
      this.hold = 0;
      this.front = 0;
      this.order = (this.order + 1) % ORDERS.length;
    }

    // liquid in the beads leans against the motion
    const S = this.slosh;
    const gx = Math.sin(P.drum * 3) * 0.9, gy = -Math.cos(P.drum * 2) * 0.9;
    if (hit) { S[2] += (rnd(this.seed++) - 0.5) * 9 * hit; S[3] += (rnd(this.seed++) - 0.5) * 9 * hit; }
    const sub = Math.max(1, Math.ceil(dt / 0.012)), hs = dt / sub;
    for (let j = 0; j < sub; j++) {
      S[2] += ((gx - S[0]) * 40 - S[2] * 3) * hs;
      S[3] += ((gy - S[1]) * 40 - S[3] * 3) * hs;
      S[0] += S[2] * hs;
      S[1] += S[3] * hs;
    }

    // a fist under the tray: the stones fly up and away from the middle
    if (hit) for (const b of this.p) {
      const t = Math.atan2(b.y, b.x) + (rnd(this.seed++) - 0.5) * 1.6;
      // those still on their way out are pushed less, or fast kicks would sweep
      // the tray empty
      const ha = b.a + P.drum, out = Math.hypot(b.x - Math.cos(ha) * b.d, b.y - Math.sin(ha) * b.d);
      const v = hit * (h.drop ? 2 : Math.max(0, 1 - out / 0.4)) * (1.1 + 1.2 * rnd(this.seed++));
      b.vx += Math.cos(t) * v;
      b.vy += Math.sin(t) * v;
      b.vz += 2.2 * hit * (0.6 + 0.4 * rnd(this.seed++));
      const l = Math.hypot(b.vx, b.vy) / 3.4;
      if (l > 1) { b.vx /= l; b.vy /= l; }
      for (let j = 0; j < 3; j++) b.w[j] += (rnd(this.seed++) - 0.5) * hit * (j === 2 ? 4 : 8);
    }
    // the melody: the stone of that pitch lights up, or the next best one if
    // that has turned out of the mirrors' sight
    if (h.note) {
      const miss = (b) => Math.abs(b.note - h.pitch)
        + 2.5 * Math.max(0, Math.max(-b.y, 0.5 * b.y + 0.866 * Math.abs(b.x)) - 0.18);
      let near = this.p[0];
      for (const b of this.p) if (miss(b) < miss(near)) near = b;
      near.lit = 0.7 + 0.5 * h.note;
      near.w[2] += 7;
      near.vz += 0.8;
    }
    for (const b of this.p) b.lit = (b.lit || 0) * Math.exp(-dt / 0.45);
    // in small steps, so that crowded stones stay calm at a low frame rate
    const steps = Math.ceil(dt / 0.034), ds = dt / steps;
    for (let n = 0; n < steps; n++) this._pieces(ds, h.pitch, K);

    // palette: hold, then melt
    const n = Math.floor(P.pal), m = smooth((P.pal - n - 0.65) / 0.35);
    const A = PALETTES[n], B = PALETTES[(n + 1) % PALETTES.length];
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * m);
    const cnt = ORDERS.length;
    return {
      uPos: this.uPos, uRot: this.uRot, uMat: this.uMat,
      uGem: [0, 1, 2].flatMap((i) => mix(A.gem[i], B.gem[i])),
      uEnA: mix(A.en[0], B.en[0]), uEnB: mix(A.en[1], B.en[1]),
      uL0: mix(A.l[0], B.l[0]), uL1: mix(A.l[1], B.l[1]),
      uPh: [P.plate, P.caustic, P.lamp, P.scroll],
      uSlosh: [S[0], S[1]],
      uOff: [0.42 * Math.cos(P.off), 0.42 * Math.sin(P.off * 2)],
      uFold: [ORDERS[(this.order + cnt - 1) % cnt], ORDERS[this.order], Math.min(this.front, 9)],
      uLens: [Math.min(1, idle + this.bass), this.lens, 3.5 + 9 * (1.12 - this.lens)],
      uSnap: [0.24 * slip * sl.side * (this.front < 2.2 ? 0.5 : 1), slip],
      uGlint: [h.hatEnv, this.hatSeed, this.high],
      uKick: K, uLive: 0.16 * this.tone,
      zoom: 1.75 + 0.28 * Math.sin(P.zoom) - 0.2 * K - 0.3 * smooth(this.creep),
    };
  }

  /** One step of the stones: springs, collisions, spin. */
  _pieces(dt, pitch, K) {
    const P = this.ph;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    for (const b of this.p) {
      const a = b.a + P.drum;
      b.fx = (Math.cos(a) * b.d - b.x) * 36;
      b.fy = (Math.sin(a) * b.d - b.y) * 36;
    }
    for (let i = 0; i < PIECES; i++) {
      for (let j = i + 1; j < PIECES; j++) {
        const A = this.p[i], B = this.p[j];
        if (Math.abs(A.z0 - B.z0) > 0.25) continue;
        const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) + 1e-4;
        const o = (A.r + B.r) * 0.86 - l;
        if (o > 0) {
          const f = o * 60 / l;
          A.fx -= dx * f; A.fy -= dy * f; B.fx += dx * f; B.fy += dy * f;
        }
      }
    }
    const damp = Math.exp(-3.2 * dt), wd = Math.exp(-2.0 * dt);
    this.p.forEach((b, i) => {
      b.vx = (b.vx + b.fx * dt) * damp;
      b.vy = (b.vy + b.fy * dt) * damp;
      b.vz = (b.vz + (b.z0 - b.z) * 40 * dt) * damp;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z = Math.max(-0.3, Math.min(0.9, b.z + b.vz * dt));
      // stones settle with the table towards the eye, rocking gently
      const [x, y, z, w] = b.q;
      const ax = 2 * (x * z + w * y), ay = 2 * (y * z - w * x);
      const tx = 0.34 * Math.sin(P.sweep + i * 1.9), ty = 0.34 * Math.cos(P.sweep2 + i * 2.7);
      b.w[0] = b.w[0] * wd + (ay - ty) * 6 * dt;
      b.w[1] = b.w[1] * wd - (ax - tx) * 6 * dt;
      b.w[2] = b.w[2] * wd + (i % 2 ? 0.3 : -0.3) * dt;
      const [p, q, r] = b.w.map((v) => v * dt * 0.5);
      const n = [x + p * w + q * z - r * y, y + q * w + r * x - p * z, z + r * w + p * y - q * x, w - p * x - q * y - r * z];
      const l = Math.hypot(...n);
      b.q = n.map((v) => v / l);
      const near = (b.note - pitch) / 0.08;
      b.glow = Math.max(b.lit, ease(b.glow, 0.12 + 0.6 * this.tone * Math.exp(-near * near), 16, 5));
      // the swelling is only for show: collisions use the true size
      this.uPos.set([b.x, b.y, b.z, b.r * (1 + (b.kind < 5 ? 0.3 * K : 0))], i * 4);
      this.uRot.set(b.q, i * 4);
      this.uMat.set([b.kind, b.colour, b.seed, b.glow], i * 4);
    });
  }
}
