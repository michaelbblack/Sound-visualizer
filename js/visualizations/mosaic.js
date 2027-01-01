/**
 * Spectre Mosaic: the aperiodic monotile as a monumental kinetic floor.
 *
 * The Spectre is one 14-sided shape that tiles the plane but can never do so
 * periodically. Here every tile is an extruded, bevelled slab of lacquer,
 * guilloche enamel, brushed metal, obsidian or back-lit glass, trimmed in
 * gold and floating over molten light, and the camera glides across them
 * towards a huge low sun, now and then climbing to look straight down.
 *
 * Every instrument moves the floor in its own way (see lib/hearing.js):
 *   kick    a punch from below: a block of slabs heaves up in front of the
 *           camera, unevenly, showing lit flanks, and drops back
 *   bass    the floor rolls in long ridges that stand as long as the note
 *           does, one broad billow for a low note, many for a high one, with
 *           the furnace showing in the troughs
 *   snare   a fault line runs across further out, the far side up, white-hot
 *           along the break, and slams shut
 *   hats    sparks above the gaps flare white, others each time
 *   melody  slabs light up in their glass colour, left for low notes and right
 *           for high ones, leaving a fading trail; nothing moves
 *   drop    a wall of slabs rolls in from the distance, and new colours with it
 * Without music slow swells keep it breathing. Palettes travel as a front
 * rolling outward.
 *
 * Per frame: tile heights and tilts on the CPU -> a top-down height map of
 * the slabs around the camera -> instanced meshes with 4x MSAA. The fragment
 * shader marches the height map for sun shadows and local reflections and
 * taps it for occlusion, and reads the inlay lines and engraving from a
 * distance field of the single tile, baked once.
 *
 * With frame time to spare: a finer height map and tile field, more and closer
 * march steps over the same reach, and `uFine` (0 standard, 0.5 high, 1 ultra)
 * for grain too small to resolve at the standard size. Step counts and uFine
 * are eased, so a change of quality never pops.
 */
import { GLKit, qualityUsed } from '../lib/glhost.js?v=12';
import { buildSpectrePatch, SPECTRE_POINTS } from '../lib/spectre-tiling.js?v=12';

const FAR = 104;          // tiles are lost in the haze before this distance
const CX = 120, CY = 210; // centre of the largest gap-free disc in the patch
const ORBIT = 46;         // radius of the camera's circuit around it
const FLOOR = -2.6;
const MAP = 1024;          // height map texels across, at the standard level
const BUDGET = 1.9e6;      // pixels drawn at the standard level
const MAP_HALF = 42;
const STRIDE = 12;        // floats per instance
const EMBERS = 420;
const DUST = 480;         // finer sparks added at full detail, and when a hi-hat lights them
const FAULTS = 2, KICKS = 8;
const SDF_O = -1.2, SDF_S = 5.4;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

// distance to the outline of the one tile: r = depth inside / 2, gb = inward direction
const SDF_FRAG = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform vec2 uPt[14];
uniform float uEps;
float sd(vec2 p) {
  float d = 1e9, s = 1.0;
  for (int i = 0; i < 14; i++) {
    vec2 a = uPt[i], b = uPt[(i + 13) % 14];
    vec2 e = b - a, w = p - a;
    vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(q, q));
    bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return -s * sqrt(d);
}
void main() {
  vec2 p = vUv * ${SDF_S.toFixed(1)} + (${SDF_O.toFixed(1)});
  float e = uEps;
  vec2 g = vec2(sd(p + vec2(e, 0)) - sd(p - vec2(e, 0)), sd(p + vec2(0, e)) - sd(p - vec2(0, e))) / (2.0 * e);
  o = vec4(clamp(sd(p) * 0.5, 0.0, 1.0), clamp(g * 0.5 + 0.5, 0.0, 1.0), 1.0);
}`;

const INST = `
layout(location = 0) in vec4 aPos;   // local xy, z offset from the top (or -99 = foot), kind
layout(location = 1) in vec3 aNor;
layout(location = 2) in vec4 iA;     // origin xy, cos, sin
layout(location = 3) in vec4 iB;     // height, tilt xy, material + 0.45 * furnace
layout(location = 4) in vec4 iC;     // palette mix, glow, tone, hash
uniform vec3 uPA[7], uPB[7];         // lacquer 1, lacquer 2, enamel, glass, metal, molten, obsidian tint
vec3 pal(int i) { return mix(uPA[i], uPB[i], iC.x); }
vec3 base(int m) {
  if (m == 0) return mix(pal(0), pal(1), iC.z);
  if (m == 1) return pal(2) * (0.75 + 0.5 * iC.w);
  if (m == 2) return pal(4);
  if (m == 3) return pal(6);
  return mix(pal(3), pal(5), 0.25 * iC.w);
}
`;

const MAP_VERT = `${HEAD}${INST}
uniform vec4 uMapC;
flat out vec4 vC;
void main() {
  vec2 c = iA.zw;
  vec2 l = aPos.xy + aNor.xy * 0.075 * step(0.8, length(aNor.xy)); // close the gaps
  vec2 w = iA.xy + vec2(c.x * l.x - c.y * l.y, c.y * l.x + c.x * l.y);
  int m = int(iB.w + 0.5);
  vec3 b = base(m);
  b = m == 4 ? b * (0.25 + 1.4 * iC.y) : b * 0.35;
  vC = vec4((iB.x + 3.0) / 12.0, b);
  gl_Position = vec4((w - uMapC.xy) * uMapC.z, 0.0, 1.0);
}`;
const MAP_FRAG = `${HEAD}
flat in vec4 vC;
out vec4 o;
void main() { o = vC; }`;

const SKY = `
uniform vec3 uCam, uSunDir, uZen, uHor, uSun;
uniform vec2 uAir;    // resting heat, haze phase
uniform vec4 uPh;     // strips, contour, water, idle
uniform float uFine;
float h21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vn(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
// under one 8-bit step of noise, against bands in the slow gradients
float grain() { return (h21(gl_FragCoord.xy) - 0.5) * uFine / 255.0; }
// haze the ground fades into: brightest under the sun
vec3 haze(vec3 rd) {
  vec2 a = normalize(rd.xy + vec2(1e-5, 0.0)), b = normalize(uSunDir.xy);
  float c = 0.5 + 0.5 * dot(a, b);
  float c2 = c * c, c8 = c2 * c2 * c2 * c2;
  return uHor * (0.22 + 0.42 * c2) + uSun * uSun * (0.16 + 0.05 * uAir.x) * c8 * c8;
}
vec3 sky(vec3 rd) {
  float z = max(rd.z, 0.0);
  vec3 c = mix(uZen, haze(rd), exp(-z * 5.5));
  float cs = clamp(dot(rd, uSunDir), -1.0, 1.0);
  c += uSun * uSun * (0.16 * exp(-(1.0 - cs) * 9.0) + 0.25 * exp(-(1.0 - cs) * 120.0));
  return c;
}
`;

const VERT = `${HEAD}${INST}
uniform mat4 uVP;
out vec3 vP;
out vec3 vN;
out vec2 vL;
flat out vec4 vI;      // material, glow, hash, height
flat out vec4 vR;      // cos sin tilt
flat out vec3 vBase, vMetal, vMolten, vGlass;
flat out float vHeat;
void main() {
  vec2 c = iA.zw;
  mat2 R = mat2(c.x, c.y, -c.y, c.x);
  vec2 off = R * aPos.xy;
  float foot = step(aPos.z, -50.0);
  float z = iB.x + dot(iB.yz, R * (aPos.xy - vec2(1.5, 0.9))) + aPos.z;
  z = mix(z, ${FLOOR.toFixed(1)}, foot);
  vP = vec3(iA.xy + off, z);
  vN = vec3(R * aNor.xy, aNor.z);
  vN.xy -= iB.yz * aNor.z;
  vL = aPos.xy;
  int m = int(iB.w + 0.5);
  vI = vec4(float(m), iC.y, iC.w, iB.x);
  vHeat = (iB.w - float(m)) / 0.45;
  vR = vec4(c, iB.yz);
  vBase = base(m);
  vMetal = pal(4);
  vMolten = pal(5);
  vGlass = pal(3);
  gl_Position = uVP * vec4(vP, 1.0);
}`;

// smoothstep running downhill (reversed edges are undefined in GLSL)
const FALL = `
float fall(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }`;

const TONE = `${FALL}
vec3 tone(vec3 c) {
  c = max(c, 0.0) * 0.82;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.0));
}`;

const FRAG = `${HEAD}
in vec3 vP;
in vec3 vN;
in vec2 vL;
flat in vec4 vI;
flat in vec4 vR;
flat in vec3 vBase, vMetal, vMolten, vGlass;
flat in float vHeat;
uniform vec4 uFault[${FAULTS}];   // a point on the line, its direction
uniform vec3 uFaultT[${FAULTS}];  // age, strength, side it starts from
out vec4 o;
uniform sampler2D uMap, uSdf;
uniform vec4 uMapC;
uniform vec4 uStep;   // shadow steps, their growth, reflection steps, their growth
uniform float uLod;   // extra mip levels of a finer height map
${SKY}${TONE}
vec4 mapAt(vec2 p, float lod) {
  return textureLod(uMap, (p - uMapC.xy) * uMapC.z * 0.5 + 0.5, lod);
}
float ht(vec2 p, float lod) { return mapAt(p, lod).r * 12.0 - 3.0; }

// the studio above: sky, sun, and a slow parade of overhead light panels
vec3 env(vec3 rd, float ro) {
  vec3 c = sky(rd);
  float up = smoothstep(0.10, 0.45, rd.z);
  if (up > 0.0) {
    vec2 q = rd.xy / (rd.z + 0.25);
    vec2 s = normalize(uSunDir.xy);
    q = vec2(dot(q, s), dot(q, vec2(-s.y, s.x)));
    float e = 0.05 + ro * 0.9;
    float a = abs(fract(q.x * 0.62 - uPh.x) - 0.5) * 2.0;
    float b = abs(fract(q.y * 0.42 + 0.25) - 0.5) * 2.0;
    float pn = (fall(0.17 - e, 0.17 + e, a) + 0.5 * fall(0.03 - e, 0.03 + e, abs(a - 0.42))) * fall(0.80 - e * 0.6, 0.80 + e * 0.6, b);
    c += mix(uSun, vec3(0.85, 0.92, 1.0) * dot(uSun, vec3(0.33)), 0.12) * pn * up * 1.8;
    c += uHor * up * 0.12;
  }
  return c;
}
float ggx(float nh, float a) {
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159 * d * d);
}
float line(float d, float c, float w, float fw) {
  // constant-energy antialiased line
  float hw = max(w, fw * 0.6);
  return fall(hw - fw * 0.6, hw + fw * 0.6, abs(d - c)) * min(1.0, w / hw);
}
void main() {
  vec3 v = vP - uCam;
  float dist = length(v);
  vec3 rd = v / dist;
  vec3 n = normalize(vN);
  vec3 gn = n;
  int m = int(vI.x + 0.5);
  mat2 R = mat2(vR.x, vR.y, -vR.y, vR.x);
  float px = dist * uMapC.w / max(-dot(rd, gn), 0.12);   // footprint, for filtering detail

  vec4 s = texture(uSdf, (vL - (${SDF_O.toFixed(1)})) / ${SDF_S.toFixed(1)});
  float d = s.r * 2.0;
  vec2 g = s.gb * 2.0 - 1.0;
  bool top = dot(gn, normalize(vec3(-vR.zw, 1.0))) > 0.97;   // whatever the slab's tilt
  bool wall = gn.z < 0.2;

  // surface: colour under the coat, metalness, roughness, light of its own
  vec3 alb = vMetal, emi = vec3(0.0);
  float met = 1.0, rough = 0.26, coat = 0.0, brush = 0.0;
  vec3 un = n;                       // normal of the layer under the coat
  float mask = 0.0;
  if (top) {
    float trim = fall(0.185 - px, 0.185 + px, d);
    float l2 = line(d, 0.29, 0.011, px);
    mask = max(trim, l2 * 0.9);
    vec2 cl = vL - vec2(1.5, 0.9);
    float r = length(cl);
    vec2 cr = cl / max(r, 0.02);
    if (m == 0) {                    // lacquer: deep, with metal dust in it
      float flk = h21(floor(vL * 90.0));
      float fp = px * (1.0 + 0.6 * uFine), near = 1.0 - smoothstep(0.004, 0.012, fp);
      float dust = step(0.985, flk);
      near *= mix(1.0, 0.45 + 0.55 * h21(floor(vL * 90.0) + 13.0), uFine);
      if (uFine > 0.0) {             // close up the flakes are round, with finer ones between
        vec2 fc = fract(vL * 90.0) - 0.5;
        dust *= mix(1.0, 1.7 * fall(0.42 - px * 60.0, 0.42 + px * 60.0, length(fc)), uFine);
        vec2 q = vL * 210.0;
        float f2 = h21(floor(q) + 57.0);
        dust += uFine * 0.6 * step(0.975, f2) * fall(0.15, 0.5, length(fract(q) - 0.5)) * (1.0 - smoothstep(0.0018, 0.0045, px));
      }
      alb = vBase * (1.3 + 0.9 * vn(vL * 1.7 + vI.z * 30.0));
      alb += vMetal * dust * near * 0.8;
      met = 0.15; rough = 0.42; coat = 1.0;
      float l3 = line(d, 0.38, 0.010, px);
      mask = max(mask, l3 * 0.75);
    } else if (m == 1) {             // enamel over an engine-turned ground
      float th = atan(cl.y, cl.x + 1e-5);
      float w = r * 34.0 + 2.6 * sin(th * 12.0) * smoothstep(0.0, 0.7, r);
      float amp = 1.0 - smoothstep(0.03, 0.10, px);
      un = normalize(n + vec3(R * cr, 0.0) * cos(w) * 0.34 * amp);
      if (uFine > 0.0) {             // the burin's own marks inside each cut
        float a2 = uFine * smoothstep(0.1, 0.4, r) * (1.0 - smoothstep(0.004, 0.014, px));
        un = normalize(un + vec3(R * cr, 0.0) * cos(w * 5.0) * 0.09 * a2);
      }
      alb = vBase * (0.85 + 0.25 * sin(w) * amp);
      met = 0.75; rough = 0.30; coat = 1.0;
    } else if (m == 2) {             // brushed metal, mitred along the outline
      vec2 tdir = vec2(-g.y, g.x);
      float str = vn(vec2(d * 150.0, dot(vL, tdir) * 3.0)) * 0.6 + vn(vec2(d * 60.0, dot(vL, tdir) * 1.3)) * 0.4;
      float amp = 1.0 - smoothstep(0.006, 0.03, px);
      str = mix(0.5, str, amp);
      if (uFine > 0.0) str += (vn(vec2(d * 420.0, dot(vL, tdir) * 7.0)) - 0.5) * 0.45 * uFine * (1.0 - smoothstep(0.0012, 0.0035, px));
      un = normalize(n + vec3(R * g, 0.0) * ((str - 0.5) * 0.30 + 0.07));
      n = un;
      alb = vBase * (0.75 + 0.5 * str);
      rough = 0.24;
      float step3 = fall(0.0, 0.03, abs(fract(d * 4.0) - 0.5) * 0.25 - px * 0.2);
      alb *= 1.0 - 0.35 * step3 * amp;
    } else if (m == 3) {             // obsidian: black mirror with a faint flow
      float f1 = vn(vL * 2.1 + vI.z * 17.0), f2 = vn(vL.yx * 2.3 + vI.z * 31.0);
      n = normalize(n + vec3(f1 - 0.5, f2 - 0.5, 0.0) * 0.05);
      un = n;
      alb = vBase; met = 0.0; rough = 0.5; coat = 1.4;
    } else {                         // glass lit from below, contours running with the music
      float w = d * 5.5 - uPh.y + vI.z;
      float cn = 0.5 + 0.5 * cos(6.28318 * w);
      cn = mix(0.45, cn * cn, 1.0 - smoothstep(0.05, 0.16, px));
      float cloud = 0.65 + 0.7 * vn(vL * 2.6 + vec2(vI.z * 9.0, uPh.w * 0.2));
      emi = vBase * cloud * (0.16 + 1.2 * vI.y) * (0.22 + 1.1 * cn) * smoothstep(0.1, 0.55, d + 0.15);
      alb = vBase * 0.25; met = 0.0; rough = 0.5; coat = 1.0;
    }
    float mk = clamp(mask, 0.0, 1.0);
    // the inlay sits proud: its two flanks catch the light
    vec3 ln = normalize(gn + vec3(R * g, 0.0) * 0.22 * (l2 + 0.5 * trim) * (1.0 - smoothstep(0.01, 0.05, px)));
    n = normalize(mix(n, ln, mk));
    un = normalize(mix(un, ln, mk));
    alb = mix(alb, vMetal, mk);
    met = mix(met, 1.0, mk);
    rough = mix(rough, 0.24, mk);
    coat *= 1.0 - mk;
    emi *= 1.0 - mk;
  } else if (wall) {
    alb = mix(vBase * 0.5, vMetal * 0.16, 0.4);
    met = 0.6; rough = 0.34;
    float dz = vI.w - vP.z;
    // machined grooves down the flank
    float gr = 0.5 + 0.5 * cos(dz * 18.0);
    alb *= mix(0.8, 0.45 + 0.7 * gr, 1.0 - smoothstep(0.06, 0.2, px));
    if (uFine > 0.0) alb *= 1.0 + 0.16 * uFine * cos(dz * 126.0) * (1.0 - smoothstep(0.006, 0.018, px));
  }

  // height map: occlusion, sun shadow, neighbour height
  vec2 mu = abs(vP.xy - uMapC.xy) * uMapC.z;
  float inMap = 1.0 - smoothstep(0.80, 0.96, max(mu.x, mu.y));
  float ao = 1.0, sh = 1.0, nb = 0.0;
  vec3 bounce = vec3(0.0);
  if (inMap > 0.0) {
    float occ = 0.0;
    vec2 side = normalize(gn.xy + vec2(1e-4, 0.0));
    if (wall) {
      nb = ht(vP.xy + side * 0.45, 0.0);
      ao = 0.55 + 0.45 * smoothstep(-0.2, 1.2, vP.z - nb);
    } else {
      for (int i = 0; i < 12; i++) {
        if (i == 6 && uFine <= 0.0) break;
        int j = i % 6;               // the second six fall between the first
        float w = i < 6 ? 1.0 : uFine;
        float a = float(j) * 1.0472 + (i < 6 ? 0.4 : 0.9236);
        float r = 0.45 + 0.55 * float(j & 1) + 0.6 * float(j / 4);
        vec4 q = mapAt(vP.xy + vec2(cos(a), sin(a)) * r, 2.0 + uLod);
        float up = max(q.r * 12.0 - 3.0 - vP.z - 0.04, 0.0);
        float k = up / sqrt(up * up + r * r);
        occ += k * w;
        bounce += q.gba * k * w;
      }
      occ /= 1.0 + uFine;
      bounce /= 1.0 + uFine;
      ao = 1.0 - 0.75 * occ / 6.0 * 1.4;
      ao = max(ao, 0.12);
      nb = vP.z;
    }
    float t = 0.22;
    float pen = 1.0;
    for (int i = 0; i < 22; i++) {
      if (float(i) >= uStep.x) break;
      vec3 q = vP + vec3(0, 0, 0.03) + uSunDir * t;
      float c = q.z - ht(q.xy, 0.5 + float(i) * 2.75 / uStep.x + uLod - 0.5 * uFine);
      pen = min(pen, 0.5 + 7.0 * c / t);
      if (pen <= 0.0) break;
      t *= uStep.y;
    }
    pen = clamp(pen, 0.0, 1.0);
    sh = mix(1.0, pen * pen * (3.0 - 2.0 * pen), inMap);
    ao = mix(0.85, ao, inMap);
  }

  vec3 L = uSunDir;
  float nv = clamp(-dot(n, rd), 0.03, 1.0);
  vec3 H = normalize(L - rd);
  float nl = max(dot(un, L), 0.0);
  float vh = clamp(dot(H, L), 0.0, 1.0);
  vec3 sunC = uSun * 2.6;

  // reflection, traced through the neighbouring slabs
  vec3 rr = reflect(rd, n);
  float under = smoothstep(-0.25, 0.05, rr.z);
  rr.z = abs(rr.z) + 0.01;
  rr = normalize(rr);
  vec3 refl = env(rr, coat > 0.5 ? 0.02 : rough) * mix(0.35, 1.0, under);
  if (top && inMap > 0.0 && dist < 46.0) {
    float t = 0.18;
    float hitk = 0.0;
    vec4 hc = vec4(0.0);
    float hz = 0.0, dz = 0.0;
    for (int i = 0; i < 38; i++) {
      if (float(i) >= uStep.z) break;
      vec3 q = vP + rr * t;
      vec4 c = mapAt(q.xy, 0.8 + 1.1 * log2(1.0 + t) + uLod - 0.6 * uFine);  // glossier with distance, and no teeth
      float hh = c.r * 12.0 - 3.0;
      float k = smoothstep(0.0, 0.05 + 0.14 * t, hh - q.z);  // soft, so steps never show as teeth
      if (k > hitk) { hitk = k; hc = c; hz = hh; dz = q.z; }
      if (k >= 1.0 || q.z > 5.0) break;
      t *= uStep.w;
    }
    float f = hitk * inMap * (1.0 - smoothstep(30.0, 46.0, dist));
    vec3 wc = hc.gba * 0.7 + vMolten * (0.15 + 0.8 * uAir.x) * exp(-max(dz - vP.z, 0.0) * 1.6);
    wc += vMetal * 0.18 * fall(0.02, 0.16, hz - dz);   // the trim of the slab it hits
    refl = mix(refl, wc, f);
  }

  vec3 F0 = mix(vec3(0.05), alb, met);
  float fr = pow(1.0 - nv, 5.0);
  vec3 amb = uZen * 0.7 + uHor * 0.30 * (0.5 + 0.5 * un.z) + uSun * 0.05;
  vec3 col = alb * (1.0 - met) * (sunC * nl * sh * 0.45 + amb * ao);

  // metal / under-layer
  vec3 ur = reflect(rd, un);
  ur.z = abs(ur.z) + 0.01;
  float a = rough * rough;
  vec3 spec = ggx(max(dot(un, H), 0.0), a) * 0.25 / max(vh * vh, 0.12) * nl * sunC * sh;
  spec = min(spec, vec3(3.0));
  if (coat > 0.5) col += F0 * met * (spec + env(normalize(ur), 0.35) * ao * 0.9);
  else col += (F0 + (1.0 - F0) * fr * 0.5) * (spec + refl * ao);

  // clear coat
  if (coat > 0.5) {
    float cf = (0.10 + 0.85 * fr) * coat;
    vec3 cs = min(ggx(max(dot(n, H), 0.0), 0.02) * 0.25 * max(dot(n, L), 0.0) * sunC * sh / max(vh * vh, 0.12), vec3(2.2));
    col = col * (1.0 - min(cf, 0.9)) + cf * (refl * mix(0.45, 1.0, ao) + cs);
  }
  col += bounce * alb * 0.25 + emi;

  // the furnace: full in the crevice, dying up the exposed flank
  float heat = 0.20 + 1.35 * vHeat;
  float flick = 0.7 + 0.6 * vn(vP.xy * 0.45 + vec2(uAir.y * 0.5, -uAir.y * 0.3));
  heat *= flick;
  vec3 hot = vMolten * vMolten;
  if (wall) {
    float up = vP.z - nb;
    // white-hot in the seam itself, then a quick blackbody fall
    float e = up > 0.0 ? 0.16 * exp(-up * 1.5) + 0.9 * exp(-up * 7.0) : 1.0;
    vec3 seam = mix(hot, vMolten + 0.05, exp(-max(up, 0.0) * 9.0));
    col += seam * heat * e * mix(0.35, 1.0, inMap) * 1.25;
  } else {
    col += hot * heat * (alb * met * 0.35 * exp(-max(d - 0.04, 0.0) * 12.0) + 0.5 * exp(-max(d - 0.05, 0.0) * 45.0));
  }
  // the edge torn open along a fault: white-hot, only on faces that look out of it
  if (wall) for (int i = 0; i < ${FAULTS}; i++) {
    vec3 T = uFaultT[i];
    if (T.x > 0.4) continue;
    vec2 q = vP.xy - uFault[i].xy, t = uFault[i].zw;
    float lt = T.x - (dot(q, t) * T.z + 17.0) / 260.0, d1 = dot(q, vec2(-t.y, t.x));
    float e = step(0.0, lt) * T.y * exp(-max(lt - 0.05, 0.0) * 14.0) * exp(-d1 * d1 * 0.7) * exp(-abs(dot(q, t)) * 0.03);
    float up = max(vP.z - nb, 0.0);
    col += mix(vMolten, vec3(1.0, 0.93, 0.82), exp(-up * 1.1)) * e * 1.9 * exp(-up * 0.75);
  }
  // a slab touched by the melody: its inlay and its engraving light up
  if (top) col += (vGlass * 0.75 + 0.05) * vI.y * (1.6 * mask + (0.22 + 1.1 * exp(-d * 5.0)) * (1.0 - mask)) * (1.0 - smoothstep(0.0, 0.17, 0.185 - d) * 0.6);

  // haze: distance, plus a low layer lying between the slabs
  float f = 1.0 - exp(-pow(dist / mix(47.0, 66.0, smoothstep(8.0, 18.0, uCam.z)), 2.4));
  f = max(f, smoothstep(70.0, ${(FAR - 6).toFixed(1)}, dist));
  float lowf = (1.0 - exp(-max(dist - 14.0, 0.0) * 0.012)) * (1.0 - smoothstep(9.0, 18.0, uCam.z) * 0.7) * exp(-max(vP.z + 0.6, 0.0) * 0.8);
  f = clamp(f + (1.0 - f) * lowf * (0.15 + 0.35 * vn(vP.xy * 0.07 + uAir.y * 0.1)), 0.0, 1.0);
  col = mix(col, haze(rd) + vMolten * 0.05 * uAir.x, f);
  o = vec4(tone(col) + grain(), 1.0);
}`;

const SKY_FRAG = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform vec3 uRight, uUp, uFwd;
uniform vec2 uTan;
${SKY}${TONE}
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * uTan;
  vec3 rd = normalize(uFwd + uRight * q.x + uUp * q.y);
  vec3 c = sky(rd);
  // the sun: a vast disc sunk in the haze
  vec3 r = normalize(cross(uSunDir, vec3(0, 0, 1)));
  vec3 u = cross(r, uSunDir);
  vec2 p = vec2(dot(rd, r), dot(rd, u) + 0.055) ;
  float R = 0.175;
  float d = length(p);
  float front = step(0.0, dot(rd, uSunDir));
  float disc = fall(R - 0.0015 + 0.0008 * uFine, R + 0.0015 - 0.0008 * uFine, d);
  float limb = clamp(d / R, 0.0, 1.0);
  float sink = smoothstep(-0.02, 0.15, rd.z);
  vec3 sunc = uSun * mix(vec3(1.0), uSun, 0.5) * (0.60 + 0.75 * pow(limb, 6.0)) * mix(0.55, 1.0, sink);
  c = mix(c, sunc + c * 0.35, disc * front);
  float ex = max(d - R, 0.0);
  c += uSun * front * (1.0 - disc) * (0.9 * exp(-ex / 0.021) + 0.22 * uSun * exp(-ex * 7.0));
  // strata of thin cloud, lit from behind
  float el = rd.z * 26.0;
  vec2 az = vec2(dot(rd.xy, normalize(vec2(-uSunDir.y, uSunDir.x))) * 3.5 + uAir.y * 0.05, el);
  float cl = vn(az * vec2(1.0, 1.5)) * 0.6 + vn(az * vec2(2.3, 3.6) + 7.0) * 0.4;
  if (uFine > 0.0) cl += uFine * ((vn(az * vec2(5.1, 8.3) + 19.0) - 0.5) * 0.14 + (vn(az * vec2(11.7, 18.9) + 31.0) - 0.5) * 0.07);
  cl = smoothstep(0.50, 0.80, cl) * smoothstep(0.0, 0.06, rd.z);
  c = mix(c, haze(rd) * 0.35 + uZen * 0.5, cl * 0.7);
  o = vec4(tone(c) + grain(), 1.0);
}`;

const FLOOR_VERT = `${HEAD}
uniform mat4 uVP;
uniform vec3 uCam;
out vec3 vP;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  vP = vec3(uCam.xy + q * ${FAR.toFixed(1)}, ${FLOOR.toFixed(1)});
  gl_Position = uVP * vec4(vP, 1.0);
}`;
const FLOOR_FRAG = `${HEAD}
in vec3 vP;
out vec4 o;
uniform vec3 uMolten;
${SKY}${TONE}
void main() {
  float n = vn(vP.xy * 0.8 + uAir.y * 0.3) * 0.6 + vn(vP.xy * 2.1 - uAir.y * 0.4) * 0.4;
  if (uFine > 0.0) n += (vn(vP.xy * 5.7 + uAir.y * 0.6) - 0.5) * 0.25 * uFine;
  float heat = (0.5 + 1.5 * uAir.x) * (0.5 + 1.2 * n);
  vec3 c = uMolten * heat * 1.6 + uMolten.r * vec3(0.4, 0.3, 0.15) * heat * n;
  vec3 v = vP - uCam;
  float d = length(v);
  c = mix(c, haze(v / d), smoothstep(30.0, 80.0, d));
  o = vec4(tone(c), 1.0);
}`;

// sparks lifting out of the gaps
const EMBER_VERT = `${HEAD}
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec4 uEm;     // rise, drift, brightness, pixel scale
uniform vec2 uDot;    // smallest and largest size in pixels
uniform vec3 uHat;    // flash, which sparks, how many
uniform float uFine;
out float vA;
out float vW;
float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float i = float(gl_VertexID) + 1.0;
  float sp = 0.5 + h(i * 3.7);
  float life = fract(h(i * 1.3) + uEm.x * floor(1.0 + 3.0 * h(i * 5.1)) * 0.25);
  vec2 cell = vec2(h(i), h(i * 2.1)) * 60.0;
  vec2 p = mod(cell - uCam.xy, 60.0) - 30.0 + uCam.xy;
  p += 0.7 * vec2(sin(uEm.y + i), cos(uEm.y * 2.0 + i * 1.7)) * life;
  vec3 w = vec3(p, -0.4 + life * 6.5 * sp);
  gl_Position = uVP * vec4(w, 1.0);
  float d = distance(w, uCam);
  float size = uEm.w * (0.030 + 0.045 * h(i * 7.7)) / max(d, 0.5);
  float dust = step(${EMBERS}.5, i);
  size *= 1.0 - 0.5 * dust;
  // a hi-hat: some of them flare
  float pick = step(h(i * 9.1 + uHat.y), uHat.z) * min(uHat.x * 1.4, 1.0);
  gl_PointSize = mix(clamp(size, uDot.x, uDot.y), clamp(size * 2.2, max(uDot.x * 3.2, uEm.w * 0.009), max(uDot.x * 4.0, uEm.w * 0.014)), pick);
  vA = uEm.z * smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - smoothstep(16.0, 30.0, d)) * smoothstep(1.5, 4.0, d) * min(1.0, size / uDot.x) * mix(1.0, 0.8 * uFine, dust);
  vA += pick * 4.0 * smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(24.0, 30.0, d)) * smoothstep(1.5, 4.0, d);
  vW = pick;
}`;
const EMBER_FRAG = `${HEAD}
in float vA;
in float vW;
out vec4 o;
uniform vec3 uMolten;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float a = max(0.0, 1.0 - dot(q, q));
  o = vec4(mix(uMolten + 0.25, vec3(1.0, 0.97, 0.92), vW) * a * a * vA, 0.0);
}`;

const POST_FRAG = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform float uFine;
void main() {
  // a breath of lens dispersion towards the corners
  vec2 c = vUv - 0.5;
  vec2 k = c * dot(c, c) * 0.006;
  vec3 m = vec3(texture(uTex, vUv + k).r, texture(uTex, vUv).g, texture(uTex, vUv - k).b);
  if (uFine > 0.0) {                 // drawn out into a smooth fringe
    vec2 j = k * 0.5;
    vec3 a = texture(uTex, vUv + k + j).rgb, b = texture(uTex, vUv + j).rgb;
    vec3 c2 = texture(uTex, vUv - j).rgb, d = texture(uTex, vUv - k - j).rgb;
    m = mix(m, m * 0.5 + 0.25 * vec3(a.r + b.r, b.g + c2.g, c2.b + d.b), uFine);
  }
  m = mix(m, m * m * (3.0 - 2.0 * m), 0.45);
  o = vec4(m, 1.0);
}`;

// linear rgb: lacquer 1, lacquer 2, enamel, glass, metal, molten, obsidian | zenith, horizon, sun
const PALETTES = [
  // lapis, gold and furnace amber
  [[0.010, 0.030, 0.150], [0.004, 0.090, 0.160], [0.03, 0.16, 0.62], [0.05, 0.62, 0.80], [1.0, 0.55, 0.17], [1.0, 0.36, 0.08], [0.010, 0.012, 0.022],
    [0.012, 0.022, 0.075], [0.12, 0.17, 0.44], [1.0, 0.56, 0.28]],
  // malachite and bronze over white-green light
  [[0.004, 0.070, 0.050], [0.030, 0.008, 0.030], [0.01, 0.30, 0.20], [1.0, 0.50, 0.12], [0.95, 0.56, 0.26], [0.08, 0.80, 0.62], [0.008, 0.016, 0.014],
    [0.006, 0.035, 0.045], [0.05, 0.25, 0.28], [1.0, 0.76, 0.40]],
  // oxblood, rose gold, ice beneath
  [[0.130, 0.006, 0.016], [0.045, 0.006, 0.035], [0.58, 0.03, 0.07], [0.35, 0.75, 1.0], [1.0, 0.54, 0.38], [0.16, 0.55, 1.0], [0.016, 0.008, 0.014],
    [0.040, 0.012, 0.040], [0.34, 0.11, 0.16], [1.0, 0.45, 0.30]],
  // porcelain and platinum, cobalt glaze, coral light
  [[0.36, 0.35, 0.36], [0.10, 0.13, 0.22], [0.03, 0.12, 0.60], [1.0, 0.32, 0.22], [0.86, 0.82, 0.76], [1.0, 0.22, 0.14], [0.012, 0.016, 0.030],
    [0.035, 0.050, 0.110], [0.18, 0.26, 0.50], [1.0, 0.70, 0.58]],
  // aubergine, copper and violet fire
  [[0.050, 0.010, 0.095], [0.110, 0.012, 0.070], [0.34, 0.05, 0.55], [1.0, 0.52, 0.16], [1.0, 0.48, 0.24], [0.72, 0.14, 0.85], [0.014, 0.008, 0.020],
    [0.028, 0.012, 0.070], [0.25, 0.12, 0.36], [1.0, 0.52, 0.42]],
];

const TAU = Math.PI * 2;
const wrap = (x) => x - TAU * Math.floor(x / TAU);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

// which slab a tile becomes, by its role in the substitution
const MATERIAL = { Gamma1: 2, Gamma2: 4, Delta: 1, Theta: 3, Lambda: 4, Xi: 3, Pi: 1, Sigma: 0, Phi: 0, Psi: 0 };

let field = null; // the patch, reduced to what a frame needs; built once
function buildField() {
  if (field) return field;
  // an odd number of substitutions leaves the tile mirrored: flip y to undo it
  const tiles = buildSpectrePatch(5).tiles
    .map((t) => ({ label: t.label, parents: t.parents, cx: t.cx, cy: -t.cy, x: t.points[0], y: -t.points[1], angle: -t.angle }))
    .filter((t) => Math.hypot(t.cx - CX, t.cy - CY) < ORBIT + 6 + FAR);
  const n = tiles.length;
  const F = { n, st: new Float32Array(n * STRIDE), c: new Float32Array(n * 2), band: new Uint8Array(n), h: new Float32Array(n * 2) };
  tiles.forEach((t, i) => {
    const o = i * STRIDE;
    const h1 = hash(i + 1), h2 = hash(i * 1.7 + 3);
    F.st.set([t.x, t.y, Math.cos(t.angle), Math.sin(t.angle)], o);
    F.st[o + 7] = MATERIAL[t.label] ?? 0;
    const p = t.parents;
    F.st[o + 10] = ((p[p.length - 3] ?? 0) * 0.37 + (p[p.length - 2] ?? 0) * 0.13) % 1;
    F.st[o + 11] = h1;
    F.c[i * 2] = t.cx;
    F.c[i * 2 + 1] = t.cy;
    F.h[i * 2] = h1;
    F.h[i * 2 + 1] = h2;
    F.band[i] = ((Math.round((t.angle / TAU) * 12) % 12) + 12) % 12;
  });
  return (field = F);
}

/** The slab: cap, a rounded bevel and flanks. Vertex = xy, z, kind, normal. */
function slabMesh() {
  const P = SPECTRE_POINTS;
  const n = 14;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sg = area > 0 ? 1 : -1;
  const out = P.map((a, i) => { const b = P[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(sg * (b[1] - a[1])) / l, (-sg * (b[0] - a[0])) / l]; });
  const inset = (d) => P.map((p, i) => {
    const a = out[(i + n - 1) % n], b = out[i];
    const k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k];
  });
  const gap = 0.058, bev = 0.075;
  const c45 = Math.SQRT1_2;
  const rows = [ // inset, z, outward part of the normal, up part
    [gap, -99, 1, 0], [gap, -bev, 1, 0],
    [gap, -bev, 0.95, 0.31], [gap + bev * (1 - c45), -bev * (1 - c45), c45, c45], [gap + bev, 0, 0.3, 0.954],
  ].map((r) => ({ r, pts: inset(r[0]) }));
  const V = [], I = [];
  for (let e = 0; e < n; e++) {
    const base = V.length / 7;
    for (const { r, pts } of rows) {
      for (const p of [pts[e], pts[(e + 1) % n]]) V.push(p[0], p[1], r[1], 0, out[e][0] * r[2], out[e][1] * r[2], r[3]);
    }
    for (const q of [0, 2, 3]) {
      const a = base + q * 2;
      I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  // cap: ear clipping
  const cap = rows[4].pts;
  const base = V.length / 7;
  for (const p of cap) V.push(p[0], p[1], 0, 1, 0, 0, 1);
  const cr = (a, b, c) => sg * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const idx = cap.map((_, i) => i);
  const capStart = I.length;
  while (idx.length > 3) {
    let cut = -1;
    for (let i = 0; i < idx.length && cut < 0; i++) {
      const [a, b, c] = [idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]];
      if (cr(cap[a], cap[b], cap[c]) <= 1e-6) continue;
      if (idx.some((j) => j !== a && j !== b && j !== c && cr(cap[a], cap[b], cap[j]) >= -1e-9
        && cr(cap[b], cap[c], cap[j]) >= -1e-9 && cr(cap[c], cap[a], cap[j]) >= -1e-9)) continue;
      I.push(base + a, base + b, base + c);
      cut = i;
    }
    idx.splice(cut < 0 ? 0 : cut, 1);
  }
  I.push(...idx.map((i) => base + i));
  return { V: new Float32Array(V), I: new Uint16Array(I), capStart, count: I.length };
}

export class SpectreMosaic {
  constructor() {
    this.name = 'Spectre Mosaic';
    this.fx = { bloom: 0.42, threshold: 0.55, knee: 0.25, vignette: 0.2, grain: 0, sharpen: 0 };
    this.kicks = Array.from({ length: KICKS }, () => ({ age: 99, s: 0, x: 0, y: 0, soft: false }));
    this.kickAt = 0;
    this.faults = Array.from({ length: FAULTS }, () => ({ age: 99, s: 0, x: 0, y: 0, tx: 1, ty: 0, side: 1 }));
    this.faultAt = 0;
    this.glows = Array.from({ length: 5 }, () => ({ v: 0, x: 0, y: 0, o: 0 })); // left by past notes
    this.glowAt = 0;
    this.crest = { age: 99, x: 0, y: 0, fx: 1, fy: 0 };
    this.ph = { path: 0.6, a: 0, b: 2.0, c: 4.0, strip: 0, contour: 0, haze: 0, look: 0, lift: 0.0, ember: 0, drift: 0, idle: 0, roll: 0 };
    this.bass = this.tone = this.high = 0;
    this.note = 0.3;                   // height of the bass note
    this.lead = 0.4;
    this.hatSeed = 0;
    this.lastKick = 0;                 // seconds since one was heard
    this.pal = 0;
    this.next = 1;
    this.palT = 0;
    this.front = -1;
    this.frontO = [0, 0];
    this.sinceIdle = 0;
    this.vp = new Float32Array(16);
  }

  warm() {
    this.gl ||= new GLKit();
    const k = this.gl;
    if (!k.ok) return;
    this.pSdf ||= k.program(SDF_FRAG);
    this.pMap ||= k.program(MAP_FRAG, MAP_VERT);
    this.pTile ||= k.program(FRAG, VERT);
    this.pSky ||= k.program(SKY_FRAG);
    this.pFloor ||= k.program(FLOOR_FRAG, FLOOR_VERT);
    this.pEmber ||= k.program(EMBER_FRAG, EMBER_VERT);
    this.pPost ||= k.program(POST_FRAG);
  }

  release() {
    const k = this.gl;
    if (!k?.ok) return;
    this._freeSized();
    for (const n of ['map', 'sdf', 'sdf2']) { k.free(this[n]); this[n] = null; }
    this.q = null;
    if (this.vao) {
      k.gl.deleteVertexArray(this.vao);
      for (const b of [this.vbo, this.ibo, this.inst]) k.gl.deleteBuffer(b);
      this.vao = null;
    }
  }

  _freeSized() {
    const gl = this.gl.gl;
    this.gl.free(this.rt);
    this.rt = null;
    if (this.ms) {
      gl.deleteFramebuffer(this.ms.fbo);
      gl.deleteRenderbuffer(this.ms.c);
      gl.deleteRenderbuffer(this.ms.d);
      this.ms = null;
    }
  }

  _buffers() {
    const k = this.gl;
    const gl = k.gl;
    if (!this.sdf) {
      this.sdf = k.target(512, 512);
      k.pass(this.pSdf, { uPt: new Float32Array(SPECTRE_POINTS.flat()), uEps: 0.012 }, this.sdf);
    }
    if (!this.sdf2 && k.detail > 1) {
      this.sdf2 = k.target(1024, 1024);
      k.pass(this.pSdf, { uPt: new Float32Array(SPECTRE_POINTS.flat()), uEps: 0.006 }, this.sdf2);
    }
    // redrawn every frame, so a new size needs nothing carried over
    const size = MAP * [1, 1, 1.5, 2][k.detail];
    if (this.map?.W !== size) {
      k.free(this.map);
      this.map = k.target(size, size);
      gl.bindTexture(gl.TEXTURE_2D, this.map.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (!this.vao) {
      this.F = buildField();
      this.data ||= new Float32Array(this.F.n * STRIDE);
      const m = this.mesh = slabMesh();
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, m.V, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW);
      this.inst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(2 + i);
        gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
        gl.vertexAttribDivisor(2 + i, 1);
      }
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    if (!this.rt || this.rt.W !== k.W || this.rt.H !== k.H) {
      this._freeSized();
      this.rt = k.target(k.W, k.H, { format: 'rgba8' });
      // tone mapping happens in the tile shader, so an 8-bit resolve is exact
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      const rb = (fmt) => {
        const r = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, r);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, k.W, k.H);
        return r;
      };
      const ms = this.ms = { W: k.W, H: k.H, fbo: gl.createFramebuffer(), c: rb(gl.RGBA8), d: rb(gl.DEPTH_COMPONENT24) };
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pSdf, this.pMap, this.pTile, this.pSky, this.pFloor, this.pEmber, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0b1024');
      g.addColorStop(1, '#1b0f0c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gl = k.gl;
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    k.begin(w, h, BUDGET);
    this._buffers();
    const U = this._simulate(audio, dt, w / h, k.H);
    const { scale } = qualityUsed();
    const dot = Math.max(1, k.H / Math.min(h / scale, Math.sqrt(BUDGET * h / w)));
    U.uDot = [1.5 * dot, 14 * dot];
    this._quality(U, dt);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // height map
    k.use(this.pMap, U, this.map);
    gl.clearColor(0.05, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_SHORT, 0, this.count);
    gl.bindTexture(gl.TEXTURE_2D, this.map.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    // slabs front to back, then the furnace, then the sky behind them
    k.use(this.pTile, { ...U, uMap: this.map, uSdf: k.detail > 1 ? this.sdf2 : this.sdf }, this.ms);
    gl.clearColor(0, 0, 0, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);           // hidden flanks seen edge-on let stray samples through
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.clearColor(0, 0, 0, 0);
    gl.drawElementsInstanced(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_SHORT, 0, this.count);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(k.h.vao);
    k.use(this.pFloor, U, this.ms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this._sky(k, U);
    k.use(this.pEmber, U, this.ms);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, EMBERS + (U.uFine > 0 || U.uHat[0] > 0.02 ? DUST : 0));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.rt.fbo);
    gl.blitFramebuffer(0, 0, k.W, k.H, 0, 0, k.W, k.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k.pass(this.pPost, { uTex: this.rt, uFine: U.uFine }, null);
    k.blit(ctx, w, h);
  }

  /** Fidelity beyond resolution, eased towards what the detail level asks. */
  _quality(U, dt) {
    const D = this.gl.detail;
    const want = [Math.max(0, D - 1) / 2, [0.8, 1, 1.35, 1.8][D]];
    if (!this.q) this.q = want;
    else this.q = this.q.map((v, i) => v + Math.max(-dt * 1.2, Math.min(dt * 1.2, want[i] - v)));
    const [fine, n] = this.q;
    U.uFine = fine;
    U.uLod = Math.log2(this.map.W / MAP);
    // the same reach in more, closer steps
    U.uStep = [11 * n, 1.40 ** (1 / n), 20 * n, 1.19 ** (1 / n)];
  }

  // the kit's full-screen triangle sits at mid depth: pin it to the far plane
  _sky(k, U) {
    const gl = k.gl;
    gl.depthRange(1, 1);
    k.pass(this.pSky, U, this.ms);
    gl.depthRange(0, 1);
  }

  _simulate(audio, dt, aspect, H) {
    const P = this.ph, hear = audio.hear;
    const ease = (a, b, up, dn) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    // the bass line. A kick fills the same register: hold still while it sounds
    if (hear.kickEnv < 0.3) this.bass = ease(this.bass, clamp01(hear.bass * 1.25 - 0.15), 12, 5);
    this.note = ease(this.note, hear.bassPitch, 8, 8);
    this.tone = ease(this.tone, hear.tone, 12, 4);
    this.lead = ease(this.lead, hear.pitch, 9, 9);
    this.high = ease(this.high, hear.high, 10, 4);

    // camera: a slow circuit, rising now and then to look straight down
    P.path = wrap(P.path + (dt * 4) / ORBIT);
    P.lift = wrap(P.lift + dt * TAU / 50);
    P.look = wrap(P.look + dt * 0.11);
    const lift = sstep(0.35, 0.95, 0.5 - 0.5 * Math.cos(P.lift + 0.35 * Math.sin(P.lift)));
    const head = P.path + Math.PI / 2 + 0.22 * Math.sin(P.look) + lift * 0.9 * Math.sin(P.look * 2 + 1);
    const pitch = -0.27 - 0.88 * lift - 0.03 * Math.sin(P.look * 3);
    const alt = 5.4 + 0.7 * Math.sin(P.look * 2) + 14 * lift;
    const cam = [CX + ORBIT * Math.cos(P.path), CY + ORBIT * Math.sin(P.path), alt];
    const fwd = [Math.cos(head) * Math.cos(pitch), Math.sin(head) * Math.cos(pitch), Math.sin(pitch)];
    const roll = 0.05 * Math.sin(P.look * 2 + 0.7);
    const r0 = [Math.sin(head), -Math.cos(head), 0];
    const u0 = cross(r0, fwd);
    const right = r0.map((v, i) => v * Math.cos(roll) + u0[i] * Math.sin(roll));
    const up = cross(right, fwd);
    const ty = Math.tan(0.44);
    const tx = ty * Math.max(0.6, aspect);
    this._viewProj(cam, right, up, fwd, tx, ty);

    const [hx, hy] = [Math.cos(head), Math.sin(head)];
    // a spot on the floor: metres ahead, metres to the right
    const at = (f, r) => ({ x: cam[0] + hx * f + r0[0] * r, y: cam[1] + hy * f + r0[1] * r });
    const seen = Math.min(20, alt / Math.max(0.2, Math.tan(-pitch))); // where the middle of the view lands
    const reach = Math.min(12.5, seen);

    // the kick. Without one for a while, music still nudges the floor in time
    this.lastKick = hear.kick ? 0 : this.lastKick + dt;
    this.sinceIdle += dt;
    let hit = hear.drop ? 1 : hear.kick && 0.4 + 0.6 * hear.kick;
    if (!hit && audio.beat && audio.musicActive && this.lastKick > 4) hit = 0.15;
    if (hit || (!audio.musicActive && this.sinceIdle > 5)) {
      Object.assign(this.kicks[this.kickAt++ % KICKS], at(reach, 0), { age: 0, s: hit || 0.35, soft: !hit });
      this.sinceIdle = 0;
    }

    // the snare: a fault runs in from the left or the right, beyond the kicks
    if (hear.snare) {
      const f = this.faults[this.faultAt++ % FAULTS];
      const a = head - Math.PI / 2 + (hash(this.faultAt * 3.7) - 0.5) * 0.6;
      const far = Math.min(17, reach + 5) + (hash(this.faultAt * 1.3) - 0.5) * 4;
      Object.assign(f, at(far, 0), { age: 0, s: 0.55 + 0.45 * hear.snare, tx: Math.cos(a), ty: Math.sin(a), side: this.faultAt % 2 ? 1 : -1 });
    }

    // the melody: a cursor of light on the floor, and what it leaves behind
    const cursor = { ...at(reach + 1, (this.lead * 2 - 1) * 10.5), v: this.tone, o: Math.floor(this.lead * 12) };
    for (const g of this.glows) g.v *= Math.exp(-dt / 0.35);
    if (hear.note) Object.assign(this.glows[this.glowAt++ % this.glows.length], at(reach + 1, (hear.pitch * 2 - 1) * 10.5), { v: 0.5 + 0.5 * hear.note, o: Math.floor(hear.pitch * 12) });
    if (hear.hat) this.hatSeed = (this.hatSeed + 0.381966) % 1;

    if (hear.drop) Object.assign(this.crest, at(42, 0), { age: 0, fx: hx, fy: hy });

    P.a = wrap(P.a + dt * 0.6);
    P.b = wrap(P.b + dt * 0.45);
    P.c = wrap(P.c + dt * 0.5);
    P.strip = (P.strip + dt * 0.065) % 1;
    P.contour = (P.contour + dt * 0.35) % 1;
    P.haze = (P.haze + dt * 0.75) % 4096;
    P.ember = (P.ember + dt * 0.17) % 4;
    P.drift = wrap(P.drift + dt * 0.7);
    P.roll = wrap(P.roll + dt * 0.9);

    // palette front, launched on a kick, or early on a drop
    this.palT += dt;
    if (this.front < 0 && (this.palT > 24 && (hit || this.palT > 26) || hear.drop && this.palT > 6)) {
      this.front = 0;
      this.frontO = [cam[0] + hx * reach, cam[1] + hy * reach];
      this.next = (this.pal + 1) % PALETTES.length;
    }
    if (this.front >= 0) {
      this.front += dt * 26;
      if (this.front > 190) { this.pal = this.next; this.front = -1; this.palT = 0; }
    }
    const A = PALETTES[this.pal], B = PALETTES[this.next];
    const skyMix = this.front < 0 ? 0 : sstep(10, 150, this.front);
    const mix = (i) => A[i].map((v, j) => v + (B[i][j] - v) * skyMix);

    for (const e of [...this.kicks, ...this.faults, this.crest]) e.age += dt;
    const mid = at(reach, 0);
    this._tiles(cam, fwd, right, up, tx, ty, {
      kicks: this.kicks.filter((r) => r.age < 4), faults: this.faults.filter((f) => f.age < 0.6),
      glows: [cursor, ...this.glows].filter((g) => g.v > 0.02),
      crest: this.crest.age < 1.6 ? this.crest : null,
      // the bass ridges stand across the view, not the world
      swell: { ox: mid.x, oy: mid.y, ax: r0[0] * 0.95 + hx * 0.3, ay: r0[1] * 0.95 + hy * 0.3, v: this.bass, k: TAU / (26 - 17 * this.note), h: 2.7 - 1.4 * this.note },
    });

    // sun ahead of the camera, wandering
    const sa = P.path + Math.PI / 2 + 0.30 * Math.sin(P.look + 2.2);
    const se = 0.17 + 0.35 * lift;
    const sun = [Math.cos(sa) * Math.cos(se), Math.sin(sa) * Math.cos(se), Math.sin(se)];
    // map window, snapped to its texels so it does not swim
    const tex = (2 * MAP_HALF) / MAP;
    const ahead = (1 - lift) * 27 + lift * 5;
    const mc = [0, 1].map((i) => Math.round((cam[i] + [hx, hy][i] * ahead) / tex / 8) * tex * 8);

    return {
      uVP: this.vp, uCam: cam, uRight: right, uUp: up, uFwd: fwd, uTan: [tx, ty],
      uPA: new Float32Array(A.slice(0, 7).flat()), uPB: new Float32Array(B.slice(0, 7).flat()),
      uZen: mix(7), uHor: mix(8), uSun: mix(9), uMolten: mix(5), uSunDir: sun,
      uAir: [0.45, P.haze],
      uFault: this.faults.flatMap((f) => [f.x, f.y, f.tx, f.ty]),
      uFaultT: this.faults.flatMap((f) => [f.age, f.s, f.side]),
      uHat: [hear.hatEnv, this.hatSeed, 0.2 + 0.2 * this.high],
      uPh: [P.strip, P.contour, 0, P.haze],
      uMapC: [mc[0], mc[1], 1 / MAP_HALF, (2 * ty) / H],
      uEm: [P.ember, P.drift, 0.5, H / (2 * ty)],
    };
  }

  /** Heights, tilts, glow and palette of every slab in view, nearest first. */
  _tiles(cam, fwd, right, up, tx, ty, { kicks, faults, glows, crest, swell }) {
    const F = this.F;
    const P = this.ph;
    const D = this.data;
    const kx = Math.hypot(1, tx), ky = Math.hypot(1, ty);
    const BINS = 32;
    this.binOf ||= new Uint8Array(F.n);
    const start = new Uint32Array(BINS + 1);
    // cull
    for (let i = 0; i < F.n; i++) {
      const x = F.c[i * 2] - cam[0], y = F.c[i * 2 + 1] - cam[1], z = -cam[2];
      const d2 = x * x + y * y;
      let bin = 255;
      if (d2 < FAR * FAR) {
        const f = x * fwd[0] + y * fwd[1] + z * fwd[2];
        const r = x * right[0] + y * right[1] + z * right[2];
        const u = x * up[0] + y * up[1] + z * up[2];
        const m = 7; // slab radius + height + what shadows and reflections reach
        if (f > -m && Math.abs(r) - f * tx < m * kx && u - f * ty < (m + 4) * ky && -u - f * ty < m * ky) {
          bin = Math.min(BINS - 1, Math.floor((Math.sqrt(d2) / FAR) * BINS));
          start[bin + 1]++;
        }
      }
      this.binOf[i] = bin;
    }
    for (let i = 0; i < BINS; i++) start[i + 1] += start[i];
    this.count = start[BINS];

    const high = sstep(8, 18, cam[2]);
    const boost = 1 + 0.55 * sstep(8, 20, cam[2]); // relief reads weaker from above
    const sa = P.a, sb = P.b, sc = P.c;
    for (let i = 0; i < F.n; i++) {
      const bin = this.binOf[i];
      if (bin === 255) continue;
      const o = start[bin]++ * STRIDE;
      const s = i * STRIDE;
      const x = F.c[i * 2], y = F.c[i * 2 + 1];
      const h1 = F.h[i * 2], h2 = F.h[i * 2 + 1];
      const dist = Math.hypot(x - cam[0], y - cam[1]);
      const far = sstep(26, 70, dist);
      // long swells, with their slope
      const p1 = x * 0.13 + y * 0.05 + sa, p2 = y * 0.16 - x * 0.07 + sb, p3 = (x + y) * 0.31 + sc;
      let hh = 0.42 * Math.sin(p1) + 0.36 * Math.sin(p2) + 0.12 * Math.sin(p3);
      let gx = 0.42 * 0.13 * Math.cos(p1) - 0.36 * 0.07 * Math.cos(p2);
      let gy = 0.42 * 0.05 * Math.cos(p1) + 0.36 * 0.16 * Math.cos(p2);
      hh += (h1 - 0.5) * 0.55 + 0.10 * Math.sin(sa * 2 + h2 * TAU);
      let furnace = 0.24, glow = 0, tx1 = 0, ty1 = 0;
      hh *= boost;
      // what the music lifts stays clear of the camera itself
      const near = Math.max(high, sstep(4, 11, dist));
      // bass: ridges across the view, embers in the troughs between them
      if (swell.v > 0.01 && dist < 80) {
        const a = swell.k * ((x - swell.ox) * swell.ax + (y - swell.oy) * swell.ay) + P.roll;
        const v = swell.v * near * boost, sn = Math.sin(a), sl = swell.h * v * swell.k * Math.cos(a);
        hh += swell.h * v * sn;
        tx1 = Math.max(-0.22, Math.min(0.22, sl * swell.ax * 0.5));
        ty1 = Math.max(-0.22, Math.min(0.22, sl * swell.ay * 0.5));
        furnace += 0.6 * swell.v * Math.max(0, -sn) - 0.12 * swell.v * Math.max(0, sn);
      }
      // kick: a block of the floor punched up, every slab a little differently
      let dome = 0, bx = 0, by = 0;
      for (const r of kicks) {
        const dx = x - r.x, dy = y - r.y;
        const q2 = dx * dx + dy * dy;
        if (!r.soft && r.age < 1 && q2 < 400) {
          // the highest counts, not the sum: fast kicks stay separate punches
          const wide = 40 + 45 * high;
          const e = r.s * 4.8 * Math.exp(-q2 / wide) * (1 - Math.exp(-55 * r.age)) * Math.exp(-6 * r.age) * (0.7 + 0.6 * h1);
          if (e > dome) { dome = e; bx = (-dx * e) / wide; by = (-dy * e) / wide; }
        }
        // and a low swell that runs away from it
        const q = Math.sqrt(q2), e = (q - r.age * (r.soft ? 15 : 24)) / 2.6;
        if (e > 3 || e < -3) continue;
        const a = r.s * Math.exp(-r.age * (r.soft ? 0.8 : 1.8)) * Math.exp(-e * e) * (r.soft ? 1.6 : 0.35);
        hh += a * near;
        const sl = (-2 * e * a * 0.2) / Math.max(q, 0.5);
        gx += dx * sl;
        gy += dy * sl;
      }
      dome = Math.min(3.6 + 2.2 * high, dome * (boost + 0.4 * high)) * near;
      hh += dome;
      // height hardly shows from above: there the slabs lean away as well
      tx1 += Math.max(-0.3, Math.min(0.3, bx * high));
      ty1 += Math.max(-0.3, Math.min(0.3, by * high));
      furnace += dome * (0.24 - 0.06 * high);
      // snare: the far side of the line jumps up, the near side down
      for (const f of faults) {
        const dx = x - f.x, dy = y - f.y;
        const al = dx * f.tx + dy * f.ty, d = dy * f.tx - dx * f.ty;
        const t = f.age - (al * f.side + 17) / 260;
        if (t < 0 || d > 20 || d < -20) continue;
        const e = f.s * Math.exp(-Math.max(0, t - 0.05) * 14) * Math.exp(-Math.abs(d) / 5) * near * boost;
        hh += (d > 0 ? 1.5 : -0.8) * e;
        if (d > -3 && d < 3) { tx1 += f.ty * 0.2 * e; ty1 -= f.tx * 0.2 * e; }
      }
      // melody: light only
      for (const g of glows) {
        const dx = x - g.x, dy = y - g.y, q2 = (dx * dx + dy * dy) / 25;
        if (q2 > 1) continue;
        const o = Math.abs(((F.band[i] - g.o) % 12 + 18) % 12 - 6);
        glow = Math.max(glow, g.v * (1 - q2) * (o <= 1 ? 1.2 : 0.55));
      }
      // drop: a wall rolling in
      if (crest) {
        const e = ((x - crest.x) * crest.fx + (y - crest.y) * crest.fy + crest.age * 38) / 3.4;
        const a = Math.exp(-e * e) * near;
        hh += 3.5 * boost * a * (0.8 + 0.4 * h1);
        furnace += a * 0.7;
      }
      // skyline: slabs far off stand up as towers and sink as they come near
      hh += far * (3.4 * h2 ** 4 + 3.6 * Math.max(0, Math.sin(x * 0.09 + sb) * Math.sin(y * 0.08))) * boost;
      D[o] = F.st[s];
      D[o + 1] = F.st[s + 1];
      D[o + 2] = F.st[s + 2];
      D[o + 3] = F.st[s + 3];
      D[o + 4] = Math.max(-1.6, Math.min(8.5, hh));
      D[o + 5] = Math.max(-0.12, Math.min(0.12, gx * 0.5 + (h1 - 0.5) * 0.045)) + tx1;
      D[o + 6] = Math.max(-0.12, Math.min(0.12, gy * 0.5 + (h2 - 0.5) * 0.045)) + ty1;
      D[o + 7] = F.st[s + 7] + 0.45 * clamp01(furnace);
      D[o + 8] = this.front < 0 ? 0
        : sstep(0, 5, this.front - Math.hypot(x - this.frontO[0], y - this.frontO[1]) - h2 * 9);
      D[o + 9] = Math.min(1.3, glow);
      D[o + 10] = F.st[s + 10];
      D[o + 11] = F.st[s + 11];
    }
  }

  _viewProj(e, r, u, f, tx, ty) {
    const zn = 0.6, zf = 220;
    const A = (zf + zn) / (zf - zn), B = (-2 * zf * zn) / (zf - zn);
    const dot = (a) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    const m = this.vp;
    for (let i = 0; i < 3; i++) {
      m[i * 4] = r[i] / tx;
      m[i * 4 + 1] = u[i] / ty;
      m[i * 4 + 2] = f[i] * A;
      m[i * 4 + 3] = f[i];
    }
    m[12] = -dot(r) / tx;
    m[13] = -dot(u) / ty;
    m[14] = -dot(f) * A + B;
    m[15] = -dot(f);
  }
}
