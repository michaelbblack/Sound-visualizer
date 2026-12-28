/**
 * Liquid Chrome: a mass of ferrofluid hanging over a wet black studio floor.
 *
 * What each sound does (audio.hear):
 *   kick    the mass drops and splats on the pool, a wave of spikes runs from
 *           its crown to its base and a ring crosses the floor
 *   bass    a magnet: low notes pull the lobes into a squat wide crown, high
 *           ones stack them into a tall slim tower, for as long as they hold
 *   snare   one side of the neon wall shears apart in panels, the droplets
 *           are flung sideways and streak; left and right take turns
 *   hats    single needles stab out of the metal and glint
 *   melody  one neon ribbon is lit, its height the pitch; each note sends a
 *           pulse of light along it and shifts the colour of the metal's film
 *   drop    everything erupts, and the lighting moves on to the next rig
 * With the low end away for a while the mass floats up and waits.
 *
 * Merging metaballs are raymarched; their skin erupts into ferrofluid spikes.
 * Each spike is a damped spring on the CPU. The spikes are baked once per frame
 * into a small octahedral map (gradient + height), so a march step costs one
 * texture fetch however many spikes there are, and normals are analytic.
 * Everything is a mirror: the ray bounces between metal, satellite droplets
 * (exact ellipsoids) and the rippling floor, and ends in a procedural studio
 * of softboxes, ring lights and a wall of neon tubes.
 *
 * kit.detail sets the spike map size, march length and precision, and the
 * number of bounces (TIERS). High and ultra also filter the map bicubically,
 * narrow the reflection blur to the real pixel, and add fine ripples; those
 * ease in with `fine`, so a change of tier never pops.
 */
import { GLKit } from '../lib/glhost.js?v=10';

const SPIKES = 72;
const BLOBS = 5;
const SATS = 16;
const RINGS = 4;
const NEEDLES = 10;
// by kit.detail. map: edge of the spike map; march: steps for camera rays and
// for reflections, hit distance, step length in reflections
const TIERS = [
  { map: 256, march: [66, 30, 0.0012, 0.66], bounces: 3, fine: 0 },
  { map: 384, march: [90, 44, 0.0008, 0.6], bounces: 4, fine: 0 },
  { map: 640, march: [116, 56, 0.0005, 0.56], bounces: 4, fine: 0.6 },
  { map: 1024, march: [150, 72, 0.0003, 0.5], bounces: 5, fine: 1 },
];
const BUDGET = 1.25e6;  // standard pixel count
const EDGE = 2;         // border texels of the map, wrapped as an octahedron

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
`;

// octahedral map of the spikes: rgb = tangential gradient / 16 + 0.5, a = height
const SPIKE_FRAG = `${HEAD}
uniform vec4 uSpike[${SPIKES}];
uniform float uWidth;
uniform vec2 uMapUv;
void main() {
  vec2 e = (vUv - uMapUv.y) / uMapUv.x * 2.0 - 1.0;
  // the border continues over the fold, so filtering leaves no seam
  if (abs(e.x) > 1.0) e = vec2((e.x > 0.0 ? 2.0 : -2.0) - e.x, -e.y);
  if (abs(e.y) > 1.0) e = vec2(-e.x, (e.y > 0.0 ? 2.0 : -2.0) - e.y);
  vec3 d = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float k = max(-d.z, 0.0);
  d.x += d.x >= 0.0 ? -k : k;
  d.y += d.y >= 0.0 ? -k : k;
  d = normalize(d);
  float h = 0.0;
  vec3 g = vec3(0.0);
  for (int i = 0; i < ${SPIKES}; i++) {
    vec4 s = uSpike[i];
    float c2 = max(0.0, 2.0 - 2.0 * dot(d, s.xyz));
    float q = sqrt(c2 + 0.0036);
    float f = s.w * exp(-(q - 0.06) / uWidth);
    h += f;
    g += s.xyz * (f / (uWidth * q));
  }
  g -= d * dot(g, d);
  o = vec4(clamp(g / 16.0 + 0.5, 0.0, 1.0), clamp(h, 0.0, 1.0));
}`;

const SCENE_FRAG = `${HEAD}
uniform vec2 uRes;
uniform sampler2D uMap;
uniform float uRib[17];
uniform vec3 uCam, uRight, uUp, uFwd;
uniform vec4 uBlob[${BLOBS}];
uniform float uAmp[${BLOBS}];   // spike scale per lobe
uniform vec4 uSat[${SATS}];
uniform vec4 uSatAx[${SATS}];
uniform vec4 uRing[${RINGS}];   // radius, strength
uniform vec3 uC0, uC1, uC2;
uniform vec4 uPh;               // wrapped phases: film, boxes, ring lights, water
uniform float uKick, uPuddle;
uniform float uSquash;         // how much the kick flattens the lobes, 1 = round
uniform vec4 uVoice;            // snare (sign = side of the picture), hat, pitch, tone
uniform vec4 uCue;              // snare seed, bearing of the view, note's age, strength
uniform vec4 uNeedle[${NEEDLES}]; // spikes the last hat struck: direction, strength
uniform vec2 uMapUv;            // scale, offset of the map inside its border
uniform vec4 uMarch;            // see TIERS
uniform int uBounces;
uniform float uFine, uFoot;     // extra detail 0..1; pixel size, 1 = standard

const float ROOM = 11.0;
const float CEIL = 8.4;
const float TAU = 6.2831853;

// the spectrum as a smooth curve, 0 (bass) .. 1 (highs)
float spec(float x) {
  x = clamp(x, 0.0, 0.9999) * 16.0;
  float f = fract(x);
  int i = int(x);
  return mix(uRib[i], uRib[i + 1], f * f * (3.0 - 2.0 * f));
}

vec2 octa(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z) + 1e-6;
  vec2 e = d.xy;
  if (d.z < 0.0) e = (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0);
  return (e * 0.5 + 0.5) * uMapUv.x + uMapUv.y;
}
float spikeH(vec3 d) { return textureLod(uMap, octa(d), 0.0).a; }
// gradient and height, for normals: bicubic in the finer tiers, because a
// mirror shows the facets of a bilinear fetch
vec4 spikes(vec3 d) {
  vec2 uv = octa(d);
  vec4 s = textureLod(uMap, uv, 0.0);
  if (uFine > 0.001) {
    vec2 N = vec2(textureSize(uMap, 0));
    vec2 p = uv * N - 0.5, f = fract(p), i = p - f;
    vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
    vec2 a = w0 + w1, b = w2 + w3;
    vec2 A = (i - 0.5 + w1 / a) / N, B = (i + 1.5 + w3 / b) / N;
    vec4 c = a.y * (a.x * textureLod(uMap, A, 0.0) + b.x * textureLod(uMap, vec2(B.x, A.y), 0.0))
           + b.y * (a.x * textureLod(uMap, vec2(A.x, B.y), 0.0) + b.x * textureLod(uMap, B, 0.0));
    s = mix(s, c, uFine);
  }
  return vec4((s.rgb - 0.5) * 16.0, s.a);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// smin carrying the gradient: xyz = gradient, w = distance
vec4 sminG(vec4 a, vec4 b, float k) {
  float h = max(k - abs(a.w - b.w), 0.0) / k;
  float m = a.w < b.w ? h * 0.5 : 1.0 - h * 0.5;
  return vec4(mix(a.xyz, b.xyz, m), min(a.w, b.w) - h * h * k * 0.25);
}

const float KB = 0.42;  // lobe to lobe blend
const float KP = 0.50;  // mass to floor puddle blend

vec4 puddle(vec3 p) {
  vec3 r = vec3(uPuddle, 0.10, uPuddle);
  vec3 q = p - vec3(uBlob[0].x, -0.02, uBlob[0].z);
  vec3 g = q / (r * r);
  float k0 = length(q / r);
  float k1 = max(length(g), 1e-4);
  return vec4(g / k1, k0 * (k0 - 1.0) / k1);
}

// every lobe is an urchin of its own, scaled to its radius; they melt together
float map(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < ${BLOBS}; i++) {
    vec3 q = p - uBlob[i].xyz;
    q.y *= uSquash;
    float R = uBlob[i].w, m = length(q) - R;
    float sc = uAmp[i];
    if (m < 0.8 * sc + 0.1 + KB) m -= spikeH(q) * sc;
    else m -= 0.8 * sc;
    d = smin(d, m, KB);
  }
  return smin(d, puddle(p).w, KP);
}

vec3 normalAt(vec3 p, out float h) {
  vec4 d = vec4(0.0, 1.0, 0.0, 1e3);
  h = 0.0;
  float hb = 0.0;
  for (int i = 0; i < ${BLOBS}; i++) {
    vec3 q = p - uBlob[i].xyz;
    q.y *= uSquash;
    float R = uBlob[i].w, l = max(length(q), 0.05);
    float sc = uAmp[i];
    vec4 s = spikes(q);
    vec4 e = vec4(q / l - s.xyz * (sc / l), l - R - s.a * sc);
    if (e.w < d.w) h = s.a;
    float m = max(KB - abs(d.w - e.w), 0.0) / KB * 0.5;
    hb = mix(hb, s.a, e.w < d.w ? 1.0 - m : m);
    d = sminG(d, e, KB);
  }
  // the height colours the film: blended, it shows no edge where lobes meet
  h = mix(h, hb, min(uFine * 1.7, 1.0));
  d.y *= uSquash;
  vec4 pd = puddle(p);
  h *= smoothstep(-0.2, 0.2, pd.w - d.w);
  d = sminG(d, pd, KP);
  return d.xyz / max(length(d.xyz), 1e-5);
}

// 1 on the needles of the last hat, 0 on every other spike however tall
float needle(vec3 p) {
  float near = 1e3, lit = 0.0;
  vec3 dir = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < ${BLOBS}; i++) {
    vec3 q = p - uBlob[i].xyz;
    q.y *= uSquash;
    float l = length(q), m = l - uBlob[i].w;
    if (m < near) { near = m; dir = q / max(l, 0.05); }
  }
  for (int i = 0; i < ${NEEDLES}; i++) lit = max(lit, uNeedle[i].w * smoothstep(0.95, 0.985, dot(dir, uNeedle[i].xyz)));
  return lit;
}

float hash1(float x) { return fract(sin(x * 127.1) * 43758.547); }

// the studio: what a ray sees once it has left the metal. soft = blur of the
// reflection, soft0 = the same at the standard size (lines keep the width that
// gives them), direct = 1 for camera rays (big lamps are dimmed for those)
vec3 studio(vec3 ro, vec3 rd, float soft, float soft0, float direct) {
  float a = max(dot(rd.xz, rd.xz), 1e-5);
  float b = dot(ro.xz, rd.xz);
  float c = dot(ro.xz, ro.xz) - ROOM * ROOM;
  float t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  vec3 col = vec3(0.0);
  float y = ro.y + rd.y * t;
  if (y > CEIL) {
    float tc = (CEIL - ro.y) / max(rd.y, 1e-3);
    vec2 p = ro.xz + rd.xz * tc;
    float fp = 0.03 + soft * tc * 2.2, fp0 = 0.03 + soft0 * tc * 2.2;
    float in_ = 0.5 * (fp0 - fp);
    float r = length(p);
    // ring lights, pulsing outwards
    for (int i = 0; i < 3; i++) {
      float R = 2.2 + 2.7 * float(i);
      float l = (1.0 - smoothstep(0.10 + in_, 0.10 + in_ + fp, abs(r - R))) / (1.0 + fp0 * 2.0);
      float run = 0.55 + 0.45 * sin(uPh.z - float(i) * 1.6);
      col += l * mix(uC1, uC0, float(i) * 0.5) * (0.8 + 3.0 * run);
    }
    // two drifting softboxes with louvres
    for (int i = 0; i < 2; i++) {
      float an = uPh.y + float(i) * 2.7;
      vec2 u = vec2(cos(an), sin(an));
      vec2 q = p - u * 4.4;
      q = vec2(dot(q, u), dot(q, vec2(-u.y, u.x)));
      vec2 e = vec2(1.0, 3.6) - abs(q);
      float m = smoothstep(in_, in_ + fp, e.x) * smoothstep(in_, in_ + fp, e.y);
      float lv = 0.72 + 0.28 * smoothstep(0.03, 0.03 + fp, abs(fract(q.y * 1.1) - 0.5) - 0.02);
      col += m * lv * mix(vec3(1.0), i == 0 ? uC0 : uC2, 0.35) * 3.0;
    }
    col += mix(uC2, uC0, 0.5) * 0.10 * exp(-r * 0.2);
    return col;
  }
  y = max(y, 0.0);
  vec2 p = ro.xz + rd.xz * t;
  float ph = atan(p.y, p.x) / TAU;             // -0.5..0.5
  vec3 hue = mix(uC0, uC1, 0.5 + 0.5 * sin(ph * TAU * 2.0 + uPh.y));
  float fold = abs(fract(ph * 4.0) * 2.0 - 1.0); // spectrum mirrored, 4 times round
  float sm = spec(fold);
  float foot = t * (0.0011 + soft0);
  float sharp = t * (0.0011 * uFoot + soft);   // the same at the drawn resolution
  // neon ribbons stacked up the wall, gently bent by the spectrum
  float gain = 0.9 + 0.3 * sm;
  float wob = 0.10 * sin(ph * TAU * 5.0 + uPh.y * 3.0) + 0.16 * sin(ph * TAU * 3.0 - uPh.y * 2.0);
  float lift = (sm * 0.25 + wob) * smoothstep(0.0, 1.2, y);
  // the weight of the kick drags them all down behind the mass
  float bow = fract(ph - uCue.y + 0.5) - 0.5;
  lift -= uKick * 1.35 * exp(-bow * bow * 50.0) * smoothstep(0.0, 3.0, y);
  float slope = (spec(fold + 0.02) - spec(fold - 0.02)) * 0.25 / 0.04 * 8.0 / (TAU * ROOM);
  float yy = (y - lift) / 0.8;
  // the snare shears one side of it, panel by panel
  float side = sin((ph - uCue.y) * TAU) * uVoice.x;
  float shear = side > 0.0 ? abs(uVoice.x) : 0.0;
  if (shear > 0.004) {
    float j = hash1(floor(ph * 36.0) + uCue.x);
    yy += shear * (j < 0.5 ? -1.0 : 1.0) * (0.30 + 0.15 * fract(j * 7.0));
    gain *= 1.0 + 0.9 * shear;
  }
  float id = floor(yy);
  float dy = abs(yy - id - 0.5) * 0.8 / sqrt(1.0 + slope * slope);
  float lw = 0.014 + 0.028 * sm;
  // a sharper edge stays centred where the soft one was, keeping the width
  float e1 = max(sharp, 0.012 * uFoot), e0 = max(e1, min(max(foot, 0.012), mix(1e3, 0.16, uFine)));
  float line = 1.0 - smoothstep(lw + 0.5 * (e0 - e1), lw + 0.5 * (e0 + e1), dy);
  line = mix(line, 2.0 * lw / 0.8, smoothstep(0.12, 0.45, sharp));
  float on = step(-0.5, id) * smoothstep(0.0, 1.0, 7.5 - id);
  // the melody lights the ribbon at its height; notes run along it, away from
  // the middle of the picture on both sides
  float dp = (id - uVoice.z * 6.5) / 0.8;
  float pulse = (abs(fract(ph - uCue.y + 0.5) - 0.5) - 0.02 - uCue.z * 0.42) / 0.05;
  pulse = exp(-pulse * pulse) * uCue.w;
  float drift = 0.5 + 0.5 * sin(uPh.z - id * 0.9);
  float run = 0.22 * drift * drift * drift + uVoice.w * exp(-dp * dp) * (0.6 + 2.2 * pulse);
  vec3 tc = mix(hue, uC2, clamp(id / 5.0, 0.0, 1.0));
  col += tc * line * on * gain * (0.16 + 1.9 * run);
  // halo round each ribbon and light on the panelled wall behind
  float halo = exp(-dy * 9.0) * on;
  col += tc * halo * gain * (0.03 + 0.20 * run);
  float rib = abs(fract(ph * 72.0) - 0.5) * TAU * ROOM / 72.0;
  float seam = smoothstep(0.012 + 0.5 * (foot - sharp), 0.03 + 0.5 * (foot + sharp), rib);
  float bevel = 0.7 + 0.6 * fract(ph * 72.0);
  col += hue * (0.026 + 0.04 * sm + 0.03 * shear) * exp(-y * 0.22) * bevel;
  col *= mix(0.45, 1.0, max(seam, smoothstep(0.1, 0.5, sharp)));
  // three tall lamps
  for (int i = 0; i < 3; i++) {
    // two key lamps flank the camera so the metal always faces a light
    float az = i == 2 ? uPh.y / TAU : atan(uCam.z, uCam.x) / TAU + (i == 0 ? -0.085 : 0.12);
    float d = fract(ph - az + 0.5) - 0.5;
    float wd = i == 0 ? 0.045 : 0.028;
    float m = smoothstep(wd + 0.002 + soft * 0.16, wd - min(soft * 0.1, wd), abs(d)) * smoothstep(0.7, 0.75 + soft * 4.0, y) * smoothstep(6.1 + soft * 4.0, 6.0, y);
    vec3 lc = i == 0 ? uC0 : (i == 1 ? uC2 : uC1);
    col += m * mix(lc, vec3(1.0), 0.35) * mix(3.4, 0.10, direct);
  }
  // a line of light where wall meets floor
  col += uC1 * (0.9 * exp(-y * 9.0) + 0.10 * exp(-y * 1.4));
  return col;
}

vec3 water(vec2 p, float t) {
  vec2 g = vec2(0.0);
  float r = max(length(p), 0.05);
  vec2 dir = p / r;
  float far = 1.0 / (1.0 + t * t * 0.02);
  for (int i = 0; i < ${RINGS}; i++) {
    float x = r - uRing[i].x;
    float e = exp(-x * x * 5.0) * uRing[i].y;
    g += dir * e * sin(x * 13.0) * far;
  }
  g += 0.011 * far * vec2(sin(p.x * 3.1 + p.y * 1.7 + uPh.w) + sin(p.y * 5.3 - uPh.w * 2.0),
                          cos(p.y * 2.7 - p.x * 2.1 + uPh.w) + sin(p.x * 4.9 + uPh.w * 2.0));
  if (uFine > 0.001) {
    // capillary ripples, gone before they get finer than the pixels
    float px = t * 0.00106 * uFoot;
    vec2 q = p + g * 0.8;
    float f1 = 1.0 - smoothstep(0.25, 1.0, px * 19.0), f2 = 1.0 - smoothstep(0.25, 1.0, px * 43.0);
    g += uFine * 0.0008 * f1 * vec2(sin(q.x * 14.3 + q.y * 9.1 - uPh.w * 3.0) + sin(q.x * 11.7 - q.y * 13.9 + uPh.w * 4.0),
                                    cos(q.y * 15.1 - q.x * 8.3 + uPh.w * 3.0) + sin(q.y * 12.1 + q.x * 12.7 - uPh.w * 4.0));
    g += uFine * 0.0005 * f2 * vec2(sin(q.x * 33.1 - q.y * 21.7 + uPh.w * 6.0), cos(q.y * 35.9 + q.x * 19.3 - uPh.w * 7.0));
  }
  return normalize(vec3(-g.x, 1.0, -g.y));
}

void main() {
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  vec3 rd = normalize(uFwd * 2.25 + uRight * uv.x + uUp * uv.y);
  vec3 ro = uCam;
  vec3 col = vec3(0.0), thr = vec3(1.0);
  float soft = 0.0, soft0 = 0.0, direct = 1.0;
  float cone = 0.00106 * uFoot, wide = 0.0;  // the pixel's own spread and width
  int from = -1;

  for (int b = 0; b < 5; b++) {
    if (b >= uBounces) break;
    float best = 1e3;
    int sat = 0;
    int hit = 0;            // 0 studio, 1 floor, 2 mass, 3 droplet
    vec3 n = vec3(0.0, 1.0, 0.0);
    if (rd.y < -1e-4) {
      float t = -ro.y / rd.y;
      if (t > 1e-3 && length((ro + rd * t).xz) < ROOM) { best = t; hit = 1; }
    }
    // droplets: exact ellipsoids
    for (int i = 0; i < ${SATS}; i++) {
      if (from == 10 + i) continue;
      vec3 oc = ro - uSat[i].xyz;
      float R = uSat[i].w;
      float bb = dot(oc, rd);
      if (dot(oc, oc) - bb * bb > R * R * max(2.6, uSatAx[i].w * uSatAx[i].w)) continue;
      vec3 ax = uSatAx[i].xyz;
      float k = 1.0 / uSatAx[i].w - 1.0;
      vec3 q = oc + ax * dot(oc, ax) * k;
      vec3 v = rd + ax * dot(rd, ax) * k;
      float A = dot(v, v), B = dot(q, v), C = dot(q, q) - R * R;
      float D = B * B - A * C;
      if (D <= 0.0) continue;
      float t = (-B - sqrt(D)) / A;
      if (t > 1e-3 && t < best) {
        best = t; hit = 3; sat = i;
        n = q + v * t;
        n = normalize(n + ax * dot(n, ax) * k);
      }
    }
    // the mass, only inside its bounding sphere
    float h = 0.0;
    if (b < 3 && from != 2) {
      vec3 oc = ro - vec3(uBlob[0].x, 1.15, uBlob[0].z);
      float bb = dot(oc, rd), D = bb * bb - dot(oc, oc) + 6.4;
      if (D > 0.0) {
        D = sqrt(D);
        float t = max(-bb - D, from == 4 ? 0.08 : 0.0);
        float end = min(-bb + D, best);
        int steps = int(b == 0 ? uMarch.x : uMarch.y);
        float k = (b == 0 ? 0.42 : uMarch.w) / uSquash;
        for (int i = 0; i < 160; i++) {
          if (i >= steps || t > end) break;
          float d = map(ro + rd * t);
          if (d < uMarch.z * (1.0 + t)) {
            best = t; hit = 2;
            break;
          }
          t += max(d * k, 0.0015);
        }
        if (hit == 2) n = normalAt(ro + rd * best, h);
      }
    }

    if (hit == 0) { col += thr * studio(ro, rd, soft, soft0, direct); break; }
    vec3 p = ro + rd * best;
    wide += cone * best;
    if (dot(n, rd) > 0.0) n = normalize(n - rd * dot(n, rd) * 1.02);

    if (hit == 1) {
      n = water(p.xz - uBlob[0].xz, best);
      float cs = clamp(-dot(n, rd), 0.0, 1.0);
      float F = 0.16 + 0.84 * pow(1.0 - cs, 5.0);
      float r = length(p.xz - uBlob[0].xz);
      float ao = mix(0.35, 1.0, smoothstep(0.6, 2.4, r));
      // light pooled on the wet floor
      col += thr * ao * mix(uC1, uC0, smoothstep(1.0, 7.0, r)) * (0.012 + 0.02 * uKick * exp(-r * 0.5));
      thr *= F * ao * 1.25;
      ro = p + vec3(0.0, 2e-3, 0.0);
      rd = reflect(rd, n);
      rd.y = max(rd.y, 1e-3);
      rd = normalize(rd);
      soft += 0.010 + 0.0008 * best;
      soft0 += 0.010 + 0.0008 * best;
      from = 1;
    } else {
      bool pool = hit == 2 && p.y < 0.13;
      if (pool) {
        n = normalize(n + water(p.xz - uBlob[0].xz, best) * 1.5 - vec3(0.0, 1.5, 0.0));
        if (dot(n, rd) > -0.02) n = normalize(n - rd * (dot(n, rd) + 0.02));
      }
      float cs = clamp(-dot(n, rd), 0.0, 1.0);
      float fr = pow(1.0 - cs, 5.0);
      // thin film: thickness drains downwards and swirls
      float th = 1.1 + 0.35 * sin(p.y * 2.3 + uPh.x) + 0.25 * sin(p.x * 2.9 - p.z * 2.1 + uPh.x * 2.0) + h * 1.6 + 0.7 * uVoice.z * uVoice.w;
      float path = th * sqrt(1.0 - (1.0 - cs * cs) * 0.5);
      vec3 film = 0.5 + 0.5 * cos(TAU * (path * vec3(1.0, 1.22, 1.5) + vec3(0.0, 0.05, 0.1)));
      vec3 F = mix(mix(vec3(0.80, 0.82, 0.88), film * 1.15, 0.38), vec3(1.0), fr);
      float occ = hit == 2 ? mix(pool ? 0.75 : 0.42, 1.0, smoothstep(0.02, 0.26, h)) : 1.0;
      thr *= F * occ;
      if (hit == 2) col += thr * mix(uC2, uC1, 0.5) * h * h * 0.35;
      // the needles of the hats catch the light
      if (hit == 2 && uVoice.y > 0.01) col += thr * vec3(1.0, 0.97, 0.92) * smoothstep(0.36, 0.62, h) * needle(p) * uVoice.y * (2.0 - 1.4 * cs);
      col += thr * (uC0 * max(n.x, 0.0) + uC2 * max(-n.x, 0.0)) * 0.03;
      ro = p + n * 0.004;
      rd = normalize(reflect(rd, n));
      // angular spread of the reflected pixel: footprint over curvature
      float rc = pool ? 1.2 : hit == 2 ? mix(0.6, 0.12, smoothstep(0.05, 0.3, h)) : uSat[sat].w;
      float gloss = hit == 2 && !pool ? 0.03 : 0.0;
      float spread = 0.0022 * (b == 0 ? best : 5.0) / (rc * (0.25 + cs));
      soft = min(soft + gloss + spread * uFoot, 0.35);
      soft0 = min(soft0 + gloss + spread, 0.35);
      // a mirror seen in a curved mirror shrinks to less than a pixel: average it
      cone = min(cone + 2.0 * wide / (rc * (0.25 + cs)), 1.0);
      if (b > 0) {
        soft = max(soft, min(cone * uFine, 0.35));
        soft0 = max(soft0, soft);
        // smaller than that, no blur of the lamps is enough: use the room's mean
        float lost = smoothstep(0.12, 0.6, wide / rc) * uFine;
        col += thr * lost * (vec3(0.10) + 0.16 * (uC0 + uC1 + uC2));
        thr *= 1.0 - lost;
      }
      from = hit == 3 ? 10 + sat : (pool ? 4 : 2);   // the metal does not mirror itself, the pool does
    }
    direct = 0.0;
    if (max(thr.r, max(thr.g, thr.b)) < 0.02) break;
    if (b == uBounces - 1) col += thr * uC1 * 0.05;
  }
  o = vec4(min(col, vec3(12.0)), 1.0);
}`;

// tone map + edge antialiasing + lens
const POST_FRAG = `${HEAD}
uniform vec2 uRes;
uniform sampler2D uTex;
uniform float uFine;
vec3 tone(vec3 c) {
  c = max(c, 0.0) * 1.05;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 1.9));
}
vec3 at(vec2 p) { return tone(textureLod(uTex, p, 0.0).rgb); }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
void main() {
  vec2 px = 1.0 / uRes;
  vec3 m = at(vUv);
  float M = lum(m);
  vec3 ca = at(vUv + px * vec2(-1, -1)), cb = at(vUv + px * vec2(1, -1));
  vec3 cc = at(vUv + px * vec2(-1, 1)), cd = at(vUv + px * vec2(1, 1));
  vec3 ce = at(vUv + px * vec2(-1, 0)), cf = at(vUv + px * vec2(1, 0));
  vec3 cg = at(vUv + px * vec2(0, -1)), ch = at(vUv + px * vec2(0, 1));
  // lone sparkles (one-pixel glints on the spikes) become their surroundings
  vec3 avg = (ca + cb + cc + cd + ce + cf + cg + ch) / 8.0;
  float dev = abs(lum(ca - avg)) + abs(lum(cb - avg)) + abs(lum(cc - avg)) + abs(lum(cd - avg))
            + abs(lum(ce - avg)) + abs(lum(cf - avg)) + abs(lum(cg - avg)) + abs(lum(ch - avg));
  bool lone = abs(M - lum(avg)) > 0.05 + dev / 8.0 * 1.7;
  float a = lum(ca), b = lum(cb), c = lum(cc), d = lum(cd);
  float lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d)));
  if (hi - lo > max(0.04, hi * 0.1)) {
    vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
    float q = 1.0 / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * 0.03, 0.008));
    g = clamp(g * q, -6.0, 6.0) * px;
    vec3 A = 0.5 * (at(vUv - g / 6.0) + at(vUv + g / 6.0));
    vec3 B = A * 0.5 + 0.25 * (at(vUv - g * 0.5) + at(vUv + g * 0.5));
    float L = lum(B);
    m = (L < lo || L > hi) ? A : B;
  }
  if (lone) m = mix(m, avg, 0.75);
  // dither the 8-bit step: dark gradients band on a big screen
  uvec2 q = uvec2(gl_FragCoord.xy) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  m += (float(n >> 8u) / 16777215.0 - 0.5) * min(uFine * 2.0, 1.0) / 255.0;
  o = vec4(m, 1.0);
}`;

// curated lighting rigs, linear rgb
const RIGS = [
  [[1.0, 0.10, 0.42], [0.10, 0.28, 1.0], [0.15, 0.95, 1.0]],   // magenta / cobalt / cyan
  [[1.0, 0.34, 0.06], [0.55, 0.06, 0.75], [1.0, 0.72, 0.30]],  // ember / violet / gold
  [[0.05, 0.85, 0.62], [0.08, 0.20, 0.95], [0.75, 0.35, 1.0]], // jade / ultramarine / lilac
  [[1.0, 0.06, 0.12], [0.95, 0.30, 0.08], [0.35, 0.55, 1.0]],  // crimson / amber / ice
  [[0.45, 0.16, 1.0], [0.02, 0.60, 0.85], [1.0, 0.25, 0.60]],  // violet / teal / rose
];
const SILENT = { bands: new Float32Array(24), kick: 0, snare: 0, hat: 0, note: 0, drop: 0, hatEnv: 0, bass: 0, high: 0, low: 0, bassPitch: 0.3, pitch: 0.4, tone: 0 };
const TAU = Math.PI * 2;
const wrap = (x) => x - TAU * Math.floor(x / TAU);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

export class LiquidChrome {
  constructor() {
    this.name = 'Liquid Chrome';
    this.fx = { bloom: 0.5, threshold: 0.55, knee: 0.25, vignette: 0.22, grain: 0, sharpen: 0.1 };
    this.dirs = [];
    for (let i = 0; i < SPIKES; i++) {
      const y = 1 - (2 * i + 1) / SPIKES;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996323;
      this.dirs.push([r * Math.cos(a), y, r * Math.sin(a)]);
    }
    this.hgt = new Float32Array(SPIKES).fill(0.12);
    this.vel = new Float32Array(SPIKES);
    this.uSpike = new Float32Array(SPIKES * 4);
    this.uBlob = new Float32Array(BLOBS * 4);
    this.uAmp = new Float32Array(BLOBS);
    this.uSat = new Float32Array(SATS * 4);
    this.uAx = new Float32Array(SATS * 4);
    this.rib = new Float32Array(17);
    this.uRing = new Float32Array(RINGS * 4);
    this.rings = Array.from({ length: RINGS }, () => ({ age: 99, s: 0 }));
    this.ringAt = 0;
    this.ph = { cam: 0.4, spin: 0, blob: 1.7, orbit: 0, film: 0, box: 0.8, water: 0, light: 0, idle: 0, rig: 0 };
    // the voices: ages in seconds, strengths and eased values
    this.kick = this.kickS = this.waveS = this.bass = this.tone = this.brk = this.had = 0;
    this.kickAge = this.shock = this.snareAge = this.noteAge = this.dropAge = 9;
    this.since = 0;            // seconds without a kick
    this.bassPitch = 0.3;
    this.pitch = 0.4;
    this.snareS = this.noteS = 0;
    this.snareSide = 1;
    this.swing = this.seed = 0;
    this.rigTo = 0;
    this.needles = [];         // offsets into uSpike
    this.uNeedle = new Float32Array(NEEDLES * 4);
    this.fine = -1;
  }

  warm() {
    this.gl ||= new GLKit();
    if (!this.gl.ok) return;
    this.pSpike ||= this.gl.program(SPIKE_FRAG);
    this.pScene ||= this.gl.program(SCENE_FRAG);
    this.pPost ||= this.gl.program(POST_FRAG);
  }

  release() {
    if (!this.gl?.ok) return;
    this.gl.free(this.map);
    this.gl.free(this.rt);
    this.map = this.rt = null;
    this.fine = -1;
  }

  draw({ ctx, audio, w, h, dt }) {
    this.warm();
    const k = this.gl;
    if (!k.ok || !k.ready(this.pSpike, this.pScene, this.pPost)) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#05060d');
      g.addColorStop(1, '#141027');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    dt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    k.begin(w, h, BUDGET);
    k.audio(audio, dt);
    const T = TIERS[k.detail] || TIERS[1];
    this.fine = this.fine < 0 ? T.fine : this.fine + (T.fine - this.fine) * (1 - Math.exp(-5 * dt));
    if (Math.abs(this.fine - T.fine) < 0.005) this.fine = T.fine;
    // how much smaller a pixel is than at the standard size
    const small = Math.min(1, Math.max(0.35, Math.sqrt(Math.min(w * h, BUDGET)) / Math.sqrt(k.W * k.H)));
    // redrawn every frame, so a new size needs no copy
    if (!this.map || this.map.W !== T.map) {
      k.free(this.map);
      this.map = k.target(T.map, T.map);
    }
    const mapUv = [1 - (2 * EDGE) / T.map, EDGE / T.map];
    if (!this.rt || this.rt.W !== k.W || this.rt.H !== k.H) {
      k.free(this.rt);
      this.rt = k.target(k.W, k.H);
    }
    const U = this._simulate(audio, dt);
    k.pass(this.pSpike, { uSpike: this.uSpike, uWidth: 0.115, uMapUv: mapUv }, this.map);
    k.pass(this.pScene, {
      ...U, uMapUv: mapUv, uMarch: T.march, uBounces: T.bounces, uFine: this.fine,
      uFoot: 1 + (small - 1) * Math.min(1, this.fine * 1.7),
    }, this.rt);
    k.pass(this.pPost, { uTex: this.rt, uFine: this.fine }, null);
    k.blit(ctx, w, h);
  }

  _simulate(audio, dt) {
    const P = this.ph;
    const H = audio.hear || SILENT;
    const ease = (a, b, up, dn = up) => a + (b - a) * (1 - Math.exp(-(b > a ? up : dn) * dt));
    const step = (a, b, x) => { x = clamp01((x - a) / (b - a)); return x * x * (3 - 2 * x); };
    for (let i = 0; i < 17; i++) {
      const x = 2 + (i / 16) * 21, n = Math.min(22, Math.floor(x));
      const v = H.bands[n] + (H.bands[n + 1] - H.bands[n]) * (x - n);
      this.rib[i] = ease(this.rib[i], v * 0.5, 9, 3);
    }

    // kick: down in a few hundredths of a second, up again with a small overshoot
    this.since = H.kick ? 0 : this.since + dt;
    const kick = H.drop ? 1 : H.kick || (audio.beat && audio.musicActive && this.since > 4 ? 0.25 : 0);
    this.kickAge += dt;
    this.shock += dt;
    if (kick) {
      this.kickS = Math.max(0.12 + 0.88 * kick ** 1.4, this.kick);
      this.kickAge = 0;
      this.shock = -0.03;
      this.waveS = this.kickS;
      const r = this.rings[this.ringAt % RINGS];
      if (r.age > 0.8 || H.drop) { // in a fast roll the ones still out go on
        this.ringAt++;
        r.age = 0;
        r.s = H.drop ? 1.7 : this.kickS;
      }
    }
    const a0 = this.kickAge;
    const body = Math.exp(-((a0 / 0.25) ** 2)) - 0.17 * Math.exp(-(((a0 - 0.5) / 0.12) ** 2));
    this.kick = ease(this.kick, this.kickS * body, 45);

    // bass line: a kick's own weight and pitch are not mistaken for it
    const hush = clamp01((this.since - 0.1) / 0.1);
    const b0 = step(0.28, 0.7, H.bass) * (1 - 0.75 * step(0.5, 0.72, H.bassPitch));
    this.bass = ease(this.bass, b0, 10 * hush, 4);
    this.bassPitch = ease(this.bassPitch, clamp01((H.bassPitch - 0.02) / 0.42), 8 * hush);

    // snare: a kick's click is only half believed
    this.snareAge += dt;
    const snare = H.snare * (H.kick > H.snare ? 0.4 : 1);
    if (snare > 0.2) {
      this.snareAge = 0;
      this.snareS = snare;
      this.snareSide = -this.snareSide;
      this.seed = (this.seed + 7) % 89;
    }
    const crack = this.snareS * Math.exp(-((this.snareAge / 0.13) ** 2));
    this.swing = ease(this.swing, 0.24 * this.snareSide * Math.exp(-((this.snareAge / 0.16) ** 2)), 22, 9);

    // melody
    this.tone = ease(this.tone, step(0.2, 0.7, H.tone), 9, 3);
    if (H.tone > 0.25) this.pitch = ease(this.pitch, clamp01((H.pitch - 0.12) / 0.7), 10);
    this.noteAge += dt;
    if (H.note && H.tone > 0.25) { this.noteAge = 0; this.noteS = H.note; }

    // the drop, and the wait before it
    if (H.low > 0.35) this.had = Math.min(8, this.had + dt);
    else this.had = Math.max(0, this.had - dt * 0.25);
    this.brk = ease(this.brk, audio.musicActive && H.low < 0.2 && this.had > 3 ? 1 : 0, 0.8, 6);
    this.dropAge += dt;
    if (H.drop) { this.dropAge = 0; this.rigTo = Math.floor(P.rig) + 1; }
    const drop = Math.min(1, this.dropAge / 0.06) * Math.exp(-((Math.max(0, this.dropAge - 0.5) / 0.75) ** 2));

    P.cam = wrap(P.cam + dt * 0.09);
    P.spin = wrap(P.spin + dt * 0.18);
    P.blob = (P.blob + dt * 0.44) % (TAU * 1e5);
    P.orbit = (P.orbit + dt * 0.16) % (TAU * 1e5);
    P.film = wrap(P.film + dt * 0.4);
    P.box = wrap(P.box + dt * 0.09);
    P.light = wrap(P.light + dt * 1.5);
    P.water = wrap(P.water + dt * 0.9);
    P.idle = (P.idle + dt * 0.8) % (TAU * 1e5);
    P.rig += dt / 24;
    if (this.rigTo > P.rig) P.rig = Math.min(this.rigTo, Math.max(P.rig, this.rigTo - 0.4) + dt * 0.8);
    else this.rigTo = 0;
    if (P.rig >= RIGS.length) { P.rig -= RIGS.length; this.rigTo = 0; }

    const dist = 5.15 + 0.35 * Math.sin(P.blob * 0.19);
    const cam = [Math.cos(P.cam) * dist, 1.55 + 0.75 * Math.sin(P.cam * 2 + 1.0), Math.sin(P.cam) * dist];

    // spikes: springs, struck by a wave from crown to base and by the hats
    const tx = 0.45 * Math.sin(P.blob * 0.23);
    const [ct, st, cs, ss] = [Math.cos(tx), Math.sin(tx), Math.cos(P.spin), Math.sin(P.spin)];
    for (let i = 0; i < SPIKES; i++) {
      const d = this.dirs[i];
      const x = d[0] * cs - d[2] * ss;
      const z0 = d[0] * ss + d[2] * cs;
      this.uSpike.set([x, d[1] * ct - z0 * st, d[1] * st + z0 * ct], i * 4);
    }
    if (H.hat) this._needles(cam, H.hat, 5 + Math.round((NEEDLES - 5) * H.high));
    this.needles.forEach((j, i) => this.uNeedle.set(this.uSpike.subarray(j, j + 3), i * 4));
    const sub = dt > 0.02 ? Math.max(3, Math.ceil(dt * 60)) : 2; // keeps the springs stable
    const hs = dt / sub;
    let top = 0;
    // the bass line raises them where its magnet is: round the waist for low
    // notes, on the crown for high ones
    const pull = 0.26 * this.bass, belt = 0.52 - 0.5 * this.bassPitch;
    for (let i = 0; i < SPIKES; i++) {
      const d = this.dirs[i];
      const lat = (1 - d[1]) / 2;                 // 0 crown .. 1 base
      const w = this.shock > 0 ? Math.exp(-(((lat - this.shock * 2.9) / 0.2) ** 2)) * Math.exp(-this.shock * 1.4) : 0;
      const idle = 0.20 + 0.05 * Math.sin(P.idle + d[0] * 2.5 + d[1] * 3.1) + 0.03 * Math.sin(P.idle * 1.7 + i * 2.4);
      const jit = 0.82 + 0.36 * ((i * 0.618034) % 1);
      const calm = (idle + 0.10 * Math.max(0, this.kick) + 0.12 * H.bands[Math.floor(lat * 23)]) * (1 - 0.6 * this.brk);
      const target = Math.min(0.78, (calm + 0.72 * this.waveS * w + pull * Math.exp(-(((lat - belt) / 0.2) ** 2))) * jit * (1 - drop) + 0.75 * drop);
      for (let j = 0; j < sub; j++) {
        this.vel[i] += ((target - this.hgt[i]) * 520 - this.vel[i] * 24) * hs;
        this.hgt[i] += this.vel[i] * hs;
      }
      this.hgt[i] = Math.max(0.01, Math.min(0.8, this.hgt[i]));
      top = Math.max(top, this.hgt[i]);
      this.uSpike[i * 4 + 3] = this.hgt[i];
    }

    // main mass and its lobes: free orbits, bent by the bass line into a crown
    // or a tower, then flattened by the kick
    const B = this.uBlob;
    const K = this.kick, b = this.bass, p = this.bassPitch;
    const mix = (u, v, m) => u + (v - u) * m;
    const cy = Math.max(1.05, 1.74 + 0.10 * Math.sin(P.blob * 0.9) + 0.25 * this.brk - 0.62 * K);
    B.set([0.12 * Math.sin(P.blob * 0.7), cy, 0.12 * Math.cos(P.blob * 0.55), 0.70 + b * mix(0.12, -0.08, p) + 0.12 * Math.max(0, K)]);
    this.uAmp[0] = 0.98;
    for (let i = 1; i < BLOBS; i++) {
      const a = P.blob * (0.55 + 0.13 * i) + i * 1.9;
      const free = 0.78 + 0.52 * Math.sin(P.blob * (0.31 + 0.07 * i) + i * 2.2);
      const out = mix(mix(free, mix(1.25, 0.35, p), b) + 0.40 * K, 1.45, drop);
      const dy = mix(0.42 * Math.sin(a * 0.8 + i * 1.3) * (0.4 + free), mix(0.05, 0.95, p) * (i - 2.5) / 1.5, b) * (1 - 0.6 * K);
      const r = 0.40 + 0.08 * Math.sin(i * 5.1) + b * mix(0.12, 0.02, p);
      let q = [Math.cos(a) * out, cy + dy - 1.15, Math.sin(a) * out];
      // a lobe still inside the mass stays smooth; its spikes rise as it leaves
      const e = clamp01((Math.hypot(q[0], dy, q[2]) - 0.35) / 0.6);
      const amp = 0.05 + (r + 0.12) * e * e * (3 - 2 * e);
      // never outside the sphere the rays are marched in, nor under the pool
      const l = Math.hypot(...q), m = Math.min(1, Math.max(0.1, 2.45 - r - top * amp) / l);
      if (m < 1) q = q.map((v) => v * m);
      B.set([B[0] + q[0], Math.max(0.3, 1.15 + q[1]), B[2] + q[2], r], i * 4);
      this.uAmp[i] = amp;
    }

    // satellites on three tilted orbits across the wide frame
    for (let i = 0; i < SATS; i++) {
      const f = (i * 0.618034) % 1;
      const R = 2.25 + 2.5 * ((i * 0.37) % 1);
      const a = P.orbit * (2.6 / R) * (i % 5 === 4 ? -1 : 1) + i * 2.39996 + this.swing * (i % 2 ? 1 : -1);
      const tilt = 0.32 * Math.sin(i * 1.7);
      // those passing the lens shrink away rather than blocking the shot
      let near = clamp01((Math.hypot(Math.cos(a) * R - cam[0], Math.sin(a) * R - cam[2]) - 1.2) / 2.6);
      near = 0.02 + 0.98 * near * near * (3 - 2 * near);
      const r = near * (0.085 + 0.22 * f * f);
      const y = 1.55 + Math.sin(a + i) * R * tilt + 0.9 * Math.sin(i * 4.3) + 0.08 * Math.sin(P.blob + i);
      this.uSat.set([Math.cos(a) * R, Math.max(r * 1.4 + 0.05, y), Math.sin(a) * R, r], i * 4);
      // stretched along the direction of travel, drawn out by the snare
      const wob = 1.10 + 0.22 * ((i * 0.77) % 1) + 0.07 * Math.sin(P.blob * 2.3 + i * 1.3) + 1.0 * crack;
      this.uAx.set([-Math.sin(a), 0, Math.cos(a), wob], i * 4);
    }

    this.rings.forEach((r, i) => {
      r.age += dt;
      this.uRing.set([0.7 + r.age * 3.4, 0.24 * r.s * Math.exp(-r.age * 1.1), 0, 0], i * 4);
    });

    // camera
    const at = [0, 1.45, 0];
    const f = norm(sub3(at, cam));
    const roll = 0.03 * Math.sin(P.blob * 0.21);
    const r0 = norm(cross(f, [Math.sin(roll) * f[2], Math.cos(roll), -Math.sin(roll) * f[0]]));
    const up = cross(r0, f);

    // lighting rig crossfade: hold, then melt
    const n = Math.floor(P.rig);
    let m = clamp01((P.rig - n - 0.6) / 0.4);
    m = m * m * (3 - 2 * m);
    const c = [0, 1, 2].map((j) => RIGS[n][j].map((v, q) => v + (RIGS[(n + 1) % RIGS.length][j][q] - v) * m));

    return {
      uMap: this.map, uCam: cam, uRight: r0, uUp: up, uFwd: f,
      uBlob: this.uBlob, uAmp: this.uAmp, uSat: this.uSat, uSatAx: this.uAx, uRing: this.uRing,
      uC0: c[0], uC1: c[1], uC2: c[2],
      uPh: [P.film, P.box, P.light, P.water],
      uRib: this.rib, uKick: Math.max(0, K), uSquash: 1 + 0.28 * Math.max(-0.2, K),
      uVoice: [crack * this.snareSide, H.hatEnv, this.pitch, this.tone],
      uCue: [this.seed, Math.atan2(f[2], f[0]) / TAU, this.noteAge, this.noteS * Math.exp(-this.noteAge * 2.2)],
      uNeedle: this.uNeedle,
      uPuddle: 0.95 + b * mix(0.4, -0.15, p) + 0.45 * K + 0.3 * drop + 0.06 * Math.sin(P.blob),
    };
  }

  /** A hat: `n` spikes far apart, on the side towards the camera, stab out. */
  _needles(cam, s, n) {
    const l = Math.hypot(...cam), S = this.uSpike, taken = [];
    for (let tries = 0; tries < 60 && taken.length < n; tries++) {
      const i = Math.floor(Math.random() * SPIKES) * 4;
      // seen from the side: one aimed at the lens would only be a white dot
      const face = (S[i] * cam[0] + S[i + 1] * cam[1] + S[i + 2] * cam[2]) / l;
      if (S[i + 1] < -0.25 || face < 0.05 || face > 0.78) continue;
      if (taken.some((j) => S[i] * S[j] + S[i + 1] * S[j + 1] + S[i + 2] * S[j + 2] > 0.86)) continue;
      taken.push(i);
      this.vel[i / 4] += 7 + 10 * s;
    }
    this.needles = taken;
    this.uNeedle.fill(0);
    for (let i = 0; i < taken.length; i++) this.uNeedle[i * 4 + 3] = 1;
  }
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
