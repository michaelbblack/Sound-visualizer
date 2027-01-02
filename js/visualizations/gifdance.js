import { loadGif } from '../lib/gif.js?v=15';
import { FramePack } from '../lib/framepack.js?v=15';
import { GLKit, qualityUsed } from '../lib/glhost.js?v=15';

/**
 * Meme Cycle: one meme per visit from a playlist (assets/memes/playlist.json),
 * locked to the beat.
 *
 * - Each meme is a set of independent frames SCRUBBED to the beat grid:
 *   each loop is pinned to an even number of beats k (matched to the loop's
 *   natural speed and the live tempo estimate), each detected beat advances
 *   the loop by exactly 1/k, and when beat events lapse but the tempo lock
 *   holds, playback free-runs at the estimated tempo instead of stuttering.
 *   When the music stops, the meme freezes until it returns.
 * - A visit shows a single meme and is over when that meme is: `turn()` tells
 *   the running order how long, in whole loops, up to its `beats` count. The
 *   next visit brings another meme, and none repeats until all were seen.
 *
 * TWO SOURCES PER MEME, chosen by screen size:
 *   - the original GIF (200-500 px wide) on phones and small windows;
 *   - an HD frame pack (`hd` in playlist.json: the same loop AI-upscaled to
 *     ~1280 px, see tools/hd-memes) on anything large. A GIF magnified to a
 *     television shows every dither dot; the pack does not.
 *
 * THE VENUES. The clip is the light source of a real-time set, and the set
 * changes with the clip:
 *   - a festival main stage: a curved LED wall between truss, line arrays,
 *     moving heads, lasers, sparks and CO2, with portrait relay screens whose
 *     red, green and blue diodes are visible;
 *   - a wall of vintage televisions around one giant set. The small ones run
 *     late, tinted, zoomed or mirrored, or show scope traces and snow;
 *   - a rainy arcade street with the clip as the billboard at its end.
 * Each set is a list of instanced boxes laid out around the clip's own shape,
 * lit by a blurred copy of the current frame. It is drawn twice, once
 * mirrored below the floor, which is what the wet floor then reflects. The
 * lens is solved every frame so the whole picture is always in view, and the
 * camera cuts to a new angle every eight beats.
 *
 * FIDELITY follows the Stage's governor (kit.detail). `uFine` eases from one
 * tier to the next so nothing pops: above 1 it brings in finer smoke, brick,
 * wood and asphalt grain, more rain, sparks and dust, and bicubic sampling of
 * the clip; below 1 it thins them. The lagging televisions' frames, the
 * antialiasing of the floor reflection and its blur samples follow the tier.
 * Anything measured in pixels or mip levels is corrected by `uPx`, the size
 * drawn relative to the standard one, so it covers the same part of the screen.
 *
 * THE VOICES. The clip belongs to the beat grid; the room around it plays the
 * instruments (audio.hear), each in its own way, never as one brightness:
 *            LED stage                TV wall                  neon street
 *   kick     the lit part of every    the small sets lunge     a pressure front runs
 *            tube shoots up from the  out of the wall, those   down the wet street and
 *            floor, bursting from     round the big set first  knocks the signs back
 *            behind the screen; the
 *            speakers are thrown out
 *   bass     floor beams hold a fan:  a row of sets at the     a band of lit storeys
 *            flat for low notes,      note's height goes live  on both sides, at the
 *            upright for high ones                             height of the note
 *   snare    lasers scissor open at   sets on one side cut to  signs on one side strike
 *            the screen's corners     snow, then to a new cue  and change characters
 *   hi-hat   lenses sparkle           blips on the tubes       raindrops flash
 *   melody   heads tilt with pitch,   scopes draw the note,    a bead climbs the
 *            a cursor on the riser    a needle on the dial     billboard's side tubes
 *   drop     sparks and CO2           the whole wall in sync   shops relight in a row
 * Nothing covers, bends or brightens the clip itself. The beat counter only
 * cuts the camera, and stands in, faintly, when no kick is heard for a while.
 *
 * Without WebGL2 the picture sits on a soft, full-screen wash of its own
 * colours instead.
 *
 * Add your own: drop an animated GIF into assets/memes/ and list it in
 * playlist.json; run tools/hd-memes to give it an HD pack.
 */

/** A decoded GIF behind the same interface as a FramePack. */
class GifMeme {
  constructor(gif) {
    this.w = gif.width;
    this.h = gif.height;
    const durationMs = gif.frames.reduce((a, f) => a + f.delay, 0);
    this.duration = durationMs / 1000;
    this.count = gif.frames.length;
    this.startFrac = [];
    let acc = 0;
    this.canvases = gif.frames.map((f) => {
      const canvas = document.createElement('canvas');
      canvas.width = gif.width;
      canvas.height = gif.height;
      canvas.getContext('2d').putImageData(new ImageData(f.rgba, gif.width, gif.height), 0, 0);
      this.startFrac.push(acc / durationMs);
      acc += f.delay;
      return canvas;
    });
  }

  indexAt(frac) {
    const f = ((frac % 1) + 1) % 1;
    for (let i = this.startFrac.length - 1; i >= 0; i--) if (this.startFrac[i] <= f) return i;
    return 0;
  }

  frame(i) { return this.canvases[i]; }
  prime() {}
  release() {}
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Shaders. World units are metres-ish; the picture hangs in the plane z = 0,
// facing +z, and the floor is y = 0. Light is linear; sqrt() encodes it.
// ---------------------------------------------------------------------------
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
// smoothstep running downhill: reversed edges are undefined in GLSL
float fallstep(float hi, float lo, float x) { float t = clamp((hi - x) / max(hi - lo, 1e-7), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec2 fallstep(vec2 hi, vec2 lo, vec2 x) { return vec2(fallstep(hi.x, lo.x, x.x), fallstep(hi.y, lo.y, x.y)); }
`;

const UNI = `
uniform mat4 uVP;
uniform vec3 uEye;          // mirrored below the floor in the reflection pass
uniform float uFlip;        // -1 while drawing the reflection
uniform vec4 uPic;          // picture centre xy, half size
uniform float uCurve;       // z = uCurve * x^2
uniform float uTime, uStyle;  // seconds; venue
uniform vec2 uKicks[6];     // the last kicks, newest first: age, strength
uniform vec2 uBass;         // weight of the bass line, height of its note
uniform vec4 uLead;         // melody: pitch, pitch a moment ago, clearness, energy of the last note
uniform float uNote;        // pitch at which that note began
uniform vec4 uSnare;        // age, strength, side (-1 or 1), 0
uniform vec2 uSnareN;       // snares so far on the left, on the right
uniform vec2 uHat;          // energy, count
uniform float uHigh;        // how much there is up there
uniform float uDrop;        // seconds since the low end came back
uniform vec3 uColA, uColB, uColC;
uniform float uFine;        // detail tier, eased: 0 reduced .. 3 ultra
uniform float uPx;          // pixels per standard pixel
uniform float uSuper;       // pixels per display pixel, at least 1: fine grids fade by what the display can show
uniform sampler2D uTex, uGlow;
float hash(float n) { return fract(sin(mod(n, 971.0) * 12.9898) * 43758.547); }
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// a light colour picked out of the current frame; grey clips use the palette
vec3 accent(float k) {
  vec3 g = textureLod(uGlow, vec2(0.1 + 0.8 * fract(k * 0.618), 0.2 + 0.6 * fract(k * 0.371)), 0.0).rgb;
  float m = max(g.r, max(g.g, g.b)), n = min(g.r, min(g.g, g.b));
  float s = (m - n) / (m + 0.02);
  vec3 h = max(g - n * 0.75, 0.0);
  h /= max(max(h.r, max(h.g, h.b)), 1e-3);
  h *= mix(h, vec3(1.0), 0.4);
  float p = fract(k * 0.381 + 0.07);
  vec3 b = p < 0.42 ? uColA : (p < 0.80 ? uColB : uColC);
  return mix(b, h, 0.72 * smoothstep(0.3, 0.75, s));
}
// the kick, lag seconds after it was struck: there at once, gone in body seconds
float kickAt(float lag, float body) {
  float s = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = uKicks[i].x - lag;
    if (a >= 0.0) s = max(s, uKicks[i].y * pow(max(1.0 - a / body, 0.0), 1.4));
  }
  return s;
}
// how hard the street is lifted at z by the fronts now rolling from the billboard to the camera
float front(float z) {
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = uKicks[i].x, d = z - 1.0 - a * 60.0;
    if (a < 0.45) s += uKicks[i].y * exp(-d * d * 0.07) * fallstep(0.45, 0.30, a);
  }
  return min(s, 1.2);
}
vec3 pitchCol(float p) { return p < 0.5 ? mix(uColC, uColB, p * 2.0) : mix(uColB, uColA, p * 2.0 - 1.0); }
// one light at the melody's pitch, x 0..1, its short tail, and what the last note left behind
float cursor(float x, float w) {
  float d = abs(x - uLead.x), t = clamp((x - uLead.y) / (abs(uLead.x - uLead.y) < 1e-3 ? 1e-3 : uLead.x - uLead.y), 0.0, 1.0);
  float in_ = step(min(uLead.x, uLead.y), x) * step(x, max(uLead.x, uLead.y));
  return (fallstep(w * 1.4, w * 0.6, d) + 0.22 * exp(-d / (w * 2.0)) + 0.35 * t * t * in_) * uLead.z + 0.30 * fallstep(w * 1.4, w * 0.6, abs(x - uNote)) * uLead.w;
}
`;

const NOISE = `
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = i.xy + i.z * vec2(37.0, 17.0), b = a + vec2(37.0, 17.0);
  vec2 e = vec2(1.0, 0.0);
  float x = mix(mix(hash2(a), hash2(a + e), f.x), mix(hash2(a + e.yx), hash2(a + e.xx), f.x), f.y);
  float y = mix(mix(hash2(b), hash2(b + e), f.x), mix(hash2(b + e.yx), hash2(b + e.xx), f.x), f.y);
  return mix(x, y, f.z);
}
float fbm(vec3 p) { return 0.55 * vnoise(p) + 0.28 * vnoise(p * 2.1 + 7.3) + 0.17 * vnoise(p * 4.3 + 3.1); }
// fbm with octaves that come and go with the tier. fw: size of a pixel in p
float fbmD(vec3 p, float fw) {
  float s = 0.55 * vnoise(p) + 0.28 * vnoise(p * 2.1 + 7.3), k = min(uFine, 1.0);
  s += 0.17 * (k > 0.01 ? mix(0.5, vnoise(p * 4.3 + 3.1), k) : 0.5);
  k = clamp(uFine - 1.0, 0.0, 1.0) * fallstep(0.5, 0.15, fw * 8.9);
  if (k > 0.01) s += k * 0.11 * (vnoise(p * 8.9 + 1.7) - 0.5);
  k = clamp(uFine - 2.0, 0.0, 1.0) * fallstep(0.5, 0.15, fw * 18.3);
  if (k > 0.01) s += k * 0.07 * (vnoise(p * 18.3 + 5.1) - 0.5);
  return s;
}
// surface grain for the high tiers, +-0.5, gone before it can alias
float grain(vec2 p, float fw) {
  float k = clamp(uFine - 1.0, 0.0, 1.0) * fallstep(0.45, 0.15, fw);
  return k > 0.01 ? k * (vnoise(vec3(p, 3.7)) - 0.5) : 0.0;
}
`;

// Boxes, one instance each: centre + material, three half-axes + parameters
const BOX_VS = HEAD + UNI + `
layout(location = 0) in vec4 iC;
layout(location = 1) in vec4 iX;
layout(location = 2) in vec4 iY;
layout(location = 3) in vec4 iZ;
out vec3 vW, vL;
flat out vec3 vHalf, vNx, vNy, vNz;
flat out vec4 vP;           // material, parameters
flat out int vFace;
flat out float vKick;       // the kick as it reaches this box
flat out vec2 vCtr;
void main() {
  int f = gl_VertexID / 6, c = gl_VertexID % 6;
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0);
  float s = (f & 1) == 0 ? 1.0 : -1.0;
  int ax = f / 2;           // 0: front/back, 1: sides, 2: top/bottom
  vec3 l = ax == 0 ? vec3(q, s) : (ax == 1 ? vec3(s, q.y, q.x) : vec3(q.x, s, q.y));
  // rods never get thinner than a pixel, so distant steel does not crawl
  float mn = iC.w > 0.5 && (iC.w < 1.5 || (iC.w > 7.5 && iC.w < 8.5)) ? 0.0006 * length(uEye - iC.xyz) : 0.0;
  float gx = max(1.0, mn / max(length(iX.xyz), 1e-4)), gz = max(1.0, mn / max(length(iZ.xyz), 1e-4));
  vW = iC.xyz + iX.xyz * l.x * gx + iY.xyz * l.y + iZ.xyz * l.z * gz;
  vCtr = iC.xy;
  vKick = 0.0;
  int m = int(iC.w + 0.5);
  if (uStyle < 0.5) {
    // it bursts from behind the screen outwards
    if (m == 2) vKick = kickAt(max(abs(iC.x) - uPic.z, 0.0) * 0.03, 0.35);
    if (m == 2) vW += iX.xyz * l.x * vKick;
    // the speakers and the relay screens are thrown at the crowd
    if (m == 4) vW += normalize(iZ.xyz) * 0.45 * kickAt(0.0, 0.30);
    if (m == 5) vW += vec3(sign(iC.x) * 0.10, 0.0, 0.8) * kickAt(0.03, 0.35);
  } else if (uStyle < 1.5) {
    // a small set's fraction of the material number is how far it may travel
    if (m == 20 && fract(iC.w) > 0.01) vW += normalize(iZ.xyz) * 3.0 * fract(iC.w) * kickAt(0.012 * max(length(iC.xy - uPic.xy) - uPic.z, 0.0), 0.35);
  } else if ((m == 6 || m == 8) && abs(iC.x) > uPic.z + 0.6) {
    vW.y += 0.90 * front(vW.z);           // awnings and their tubes ride along
  } else if (m == 9 && length(iX.xyz) > 0.15) {
    // signs swing back as the front passes; machines on the pavement hop
    for (int i = 0; i < 6; i++) {
      float a = uKicks[i].x - max(iC.z, 0.0) / 60.0;
      if (a < 0.0 || a > 0.6) continue;
      float sw = uKicks[i].y * exp(-6.0 * a) * (0.5 - 0.5 * cos(34.0 * a)), k = 0.5 - 0.5 * l.y;
      if (iC.y < 1.5) vW.y += 0.40 * sw;
      else vW += vec3(sign(iC.x) * 1.05, 0.0, 0.60) * sw * k;
    }
  }
  vL = l;
  vHalf = max(vec3(length(iX.xyz), length(iY.xyz), length(iZ.xyz)), 1e-4);
  vNx = iX.xyz / vHalf.x; vNy = iY.xyz / vHalf.y; vNz = iZ.xyz / vHalf.z;
  vP = vec4(iC.w, iX.w, iY.w, iZ.w);
  vFace = f;
  gl_Position = uVP * vec4(vW.x, vW.y * uFlip, vW.z, 1.0);
  if (uFlip < 0.0 && iC.w < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // the floor does not reflect itself
}`;

const LIGHT = NOISE + `
// diffuse light thrown into the room by the picture: six coloured patches
vec3 picLight(vec3 p, vec3 n) {
  vec3 s = vec3(0.0);
  float A = uPic.z * uPic.w * 0.667;
  for (int i = 0; i < 6; i++) {
    vec2 g = vec2(float(i % 3) - 1.0, float(i / 3) - 0.5) * vec2(0.667, 1.0);
    vec3 L = vec3(uPic.xy + g * uPic.zw, 0.0) - p;
    float d2 = dot(L, L);
    L /= sqrt(d2 + 1e-3);
    float c = max(dot(n, L), 0.0) * (0.12 + 0.88 * max(-L.z, 0.0));
    s += textureLod(uGlow, g * 0.5 + 0.5, 0.0).rgb * c * A / (d2 + A);
  }
  return s * 1.5;
}
// the picture seen in a surface: one blurred lookup where the ray lands
vec3 picSpec(vec3 p, vec3 r, float lod) {
  if (r.z > -0.02) return vec3(0.0);
  vec2 q = (p.xy - r.xy * p.z / r.z - uPic.xy) / uPic.zw;
  float w = 0.04 + lod * 0.06;
  vec2 m = fallstep(vec2(1.0 + w), vec2(1.0 - w), abs(q));
  vec3 c = textureLod(uTex, q * 0.5 + 0.5, lod).rgb;
  return c * c * m.x * m.y;
}
float box2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 d = b - a, q = p - a;
  return length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-5), 0.0, 1.0));
}
`;

const BOX_FS = LIGHT + `
in vec3 vW, vL;
flat in vec3 vHalf, vNx, vNy, vNz;
flat in vec4 vP;
flat in int vFace;
flat in float vKick;
flat in vec2 vCtr;
uniform vec2 uRes;
uniform sampler2D uRefl, uHist;
uniform float uHistNow, uHistRow;   // newest frame; height of one frame in texels
uniform float uWet, uBias;          // reflection blur: samples each side, mip correction
out vec4 o;

// tubing: a box shaded as the cylinder it stands for
vec3 steel(vec3 V, vec3 tint, float rough) {
  vec3 n = normalize(vNx * vL.x + vNz * vL.z + 1e-4);
  vec3 r = reflect(-V, n);
  // a tube a few pixels wide mirrors half the room in each: blur to match, or it glitters
  rough = mix(rough, max(rough, min(log2(length(fwidth(n)) * 600.0 + 1.0), 9.0)), clamp(uFine - 1.0, 0.0, 1.0));
  vec3 c = tint * picLight(vW, n) * 1.6;
  c += (0.3 + 0.7 * tint) * picSpec(vW, r, rough) * 0.8;
  float up = 0.5 + 0.5 * n.y;
  c += tint * (accent(floor(vW.x * 0.15) + 2.0) * 0.18 * up + uColA * 0.05);
  c += tint * pow(max(r.y, 0.0), 6.0) * mix(uColB, vec3(1.0), 0.4) * 0.35;
  return c;
}
// a column of LEDs lit from the floor up to lv: the top moves, the light does not pulse
vec3 meter(float v, float lv, vec3 col, float cells, float across) {
  float w = fwidth(v * cells);
  float c = abs(fract(v * cells) - 0.5);
  float dash = mix(fallstep(0.46, 0.46 - max(w, 0.02), c), 0.8, smoothstep(0.3, 0.9, w));
  float cell = (floor(v * cells) + 0.5) / cells;
  float on = fallstep(lv + 0.03, lv - 0.03, cell);
  float tip = fallstep(0.09, 0.0, abs(cell - lv));
  return (col * (0.05 + 0.80 * on) + mix(col, vec3(1.0), 0.35) * tip * 0.9) * dash * across;
}
// a riser face: dark but for its foot and the melody's cursor, mirrored about the middle
vec3 fascia(float hx, float per) {
  float x = abs(vL.x), n = floor(hx * per), f = abs(fract(x * n) - 0.5), wx = fwidth(x * n);
  float ac = mix(fallstep(0.42, 0.42 - max(wx, 0.05), f), 0.75, smoothstep(0.4, 1.0, wx));
  float v = vL.y * 0.5 + 0.5, w = fwidth(v * 4.0), c = abs(fract(v * 4.0) - 0.5);
  float dash = mix(fallstep(0.46, 0.46 - max(w, 0.02), c), 0.8, smoothstep(0.3, 0.9, w));
  vec3 col = mix(accent(vP.y), accent(vP.y + 1.0), x);
  float k = cursor((floor(x * n) + 0.5) / n, max(0.03, 0.6 / n));
  return (col * (0.06 + 0.30 * fallstep(0.26, 0.24, v)) + mix(pitchCol(uLead.x), vec3(1.0), 0.25) * 2.4 * k) * dash * ac;
}
// wet floor: ripples bend a planar reflection that softens with roughness
vec3 wet(vec3 V, vec3 base, float puddle, vec2 rip, float dist) {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 g = rip * mix(1.0, 0.35, puddle) / (1.0 + dist * 0.045);
  uv += g * vec2(0.035, 0.09);
  float rough = mix(1.0, 0.16, puddle);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec3 s = vec3(0.0);
  float ws = 0.0, lod = 2.6 * rough + uBias * mix(1.0, 0.35, puddle);
  for (int i = 0; i < 15; i++) {
    if (float(i) > 2.0 * uWet + 0.5) break;
    float f = (float(i) - uWet + j) / uWet;
    float w = exp(-f * f * 1.6);
    s += textureLod(uRefl, uv + vec2(f * f * f * 0.012, f * 0.085) * rough, lod).rgb * w;
    ws += w;
  }
  s /= ws;
  float F = 0.10 + 0.90 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
  return base * picLight(vW, vec3(0.0, 1.0, 0.0)) * 1.6 + s * mix(0.55, 1.0, puddle) * (0.30 + 0.8 * F);
}
`;

// ---- venue 1: festival main stage -----------------------------------------
const SKY_FEST = `
vec3 sky(vec3 rd) {
  float y = max(rd.y, 0.0);
  float n = fbmD(vec3(rd.x * 5.0 + uTime * 0.03, y * 7.0 - uTime * 0.02, uTime * 0.04), 0.0);
  float az = smoothstep(-0.7, 0.7, rd.x);
  vec3 c = mix(uColA, uColB, az) * (0.05 + 0.46 * n * n) * exp(-y * 1.1);
  c += vec3(0.010, 0.014, 0.035);
  c += textureLod(uGlow, vec2(az, 0.75), 0.0).rgb * 0.30 * exp(-y * 2.2) * (0.4 + n);
  return c;
}`;
const MAT_FEST = `
vec3 leds(vec2 uv, vec2 cells) {           // uv 0..1 over the panel
  vec2 g = uv * cells, id = floor(g);
  float w = max(fwidth(g.x), fwidth(g.y)) * uSuper;
  vec2 pc = (id + 0.5) / cells;
  float asp = uPic.z / uPic.w, pa = vHalf.x / vHalf.y;
  // a portrait crop that slides across the picture, mirrored on the far side
  float cw = min(1.0, pa / asp);
  float cx = 0.5 + (0.5 - cw * 0.5) * 0.8 * sin(uTime * 0.35 + vP.y * 1.9);
  vec2 q = vec2(cx + (pc.x - 0.5) * cw * (vP.y > 0.5 ? -1.0 : 1.0), pc.y);
  vec3 c = textureLod(uTex, q, 1.5).rgb;
  c *= c;
  // soft-edged dots, faded out before the grid can beat with the display
  vec3 lx = 1.0 + 0.95 * cos(6.2832 * (g.x - vec3(0.22, 0.5, 0.78)));
  float ly = 1.0 + 0.85 * cos(6.2832 * (g.y - 0.5));
  vec3 m = mix(lx * ly, vec3(1.0), smoothstep(0.17, 0.33, w));
  return c * m;
}
vec3 material(vec3 V) {
  int m = int(vP.x + 0.5);
  vec3 N = vFace < 2 ? vNz * (vFace == 0 ? 1.0 : -1.0) : (vFace < 4 ? vNx * (vFace == 2 ? 1.0 : -1.0) : vNy * (vFace == 4 ? 1.0 : -1.0));
  float dist = length(uEye - vW);
  if (m == 0) {
    vec2 p = vW.xz;
    // stage deck: panels, a little standing water, ripples from the subs
    vec2 pn = abs(fract(p / vec2(2.4, 1.2)) - 0.5);
    float w = fwidth(p.x) + fwidth(p.y);
    float seam = fallstep(0.012 + w, 0.0, min((0.5 - pn.x) * 2.4, (0.5 - pn.y) * 1.2));
    float pud = smoothstep(0.42, 0.60, fbmD(vec3(p * 0.42, 3.0), w * 0.42));
    vec2 e = vec2(0.05, 0.0);
    float h = vnoise(vec3(p * 2.6, uTime * 0.9));
    vec2 rip = vec2(vnoise(vec3((p + e.xy) * 2.6, uTime * 0.9)) - h, vnoise(vec3((p + e.yx) * 2.6, uTime * 0.9)) - h) * 1.6;
    // and the subs send rings through the water on the deck
    for (int i = 0; i < 4; i++) {
      float a = uKicks[i].x;
      if (a > 0.45) continue;
      vec2 c = vec2(abs(p.x) - uPic.z - 2.0, p.y - 4.0);
      float l = length(c), d = l - 0.5 - a * 24.0;
      rip += vec2(sign(p.x) * c.x, c.y) / max(l, 0.1) * sin(d * 2.4) * exp(-d * d * 0.35) * uKicks[i].y * fallstep(0.45, 0.2, a) * 2.6;
    }
    float scuff = 1.0 + 0.9 * grain(p * vec2(6.0, 48.0), w * 48.0) + 0.7 * grain(p * 27.0 + 5.0, w * 27.0);
    rip *= scuff;
    // the bass beams wash the deck: far out for low notes, close in for high ones
    vec2 q = (vec2(abs(p.x), p.y) - vec2(uPic.z + mix(5.0, 0.5, uBass.y), 6.0)) / vec2(2.6, 4.5);
    vec3 pool = mix(accent(1.5), vec3(1.0), 0.15) * exp(-dot(q, q)) * uBass.x * 0.42 * (0.55 + 0.6 * vnoise(vec3(p * 2.0 + rip * 0.4, uTime * 0.4)));
    vec3 c = pool + wet(V, vec3(0.055) * (0.7 + 0.6 * hash2(floor(p / vec2(2.4, 1.2)))) * scuff, pud, rip, dist);
    return c * (1.0 - 0.6 * seam);
  }
  if (m == 1) return steel(V, vec3(0.42, 0.44, 0.50), 4.0);
  if (m == 2) {                            // light tube: the kick's height
    float a = vFace < 4 ? 1.0 : 0.3;
    return meter(vL.y * 0.5 + 0.5, 0.15 + 0.88 * vKick, accent(vP.z), floor(vHalf.y * 5.0), a) * vP.w;
  }
  if (m == 4) {                            // line array cabinet
    vec2 q = vFace < 2 ? vL.xy * vHalf.xy : vL.zy * vHalf.zy;
    bool sub = vHalf.y > 0.3;
    vec2 hx = q * 16.0;
    float gw = max(fwidth(hx.x), fwidth(hx.y));
    float gr = mix(fallstep(0.42, 0.25, length(fract(hx + vec2(0.5 * mod(floor(hx.y), 2.0), 0.0)) - 0.5)), 0.4, smoothstep(0.25, 0.7, gw));
    vec3 al = vec3(0.13, 0.13, 0.15) * (1.15 - 0.8 * gr);
    vec3 nn = N;
    if (vFace == 0) {
      // drivers behind the grille
      vec2 cq = sub ? q : vec2(abs(q.x) - 0.36, q.y);
      float R = sub ? 0.40 : 0.15, l = length(cq);
      float in_ = fallstep(R + 0.02, R - 0.02, l);
      nn = normalize(N + vec3(-cq / R * in_ * 0.8 * (l > R * 0.35 ? 1.0 : -1.0), 0.0));
      al = mix(al, vec3(0.20) * (0.5 + 0.7 * smoothstep(0.3, 0.9, l / R)), in_ * 0.8);
      al += 0.30 * fallstep(0.03, 0.01, abs(l - R));
    }
    vec3 c = al * picLight(vW, nn) * 2.6 + picSpec(vW, reflect(-V, nn), 4.0) * 0.10;
    c += al * (uColB * max(nn.x, 0.0) + uColA * max(-nn.x, 0.0) + accent(1.0) * max(nn.y, 0.0)) * 0.75;
    c += accent(1.0) * 0.035 * (0.5 + 0.5 * N.y);
    float edge = smoothstep(0.90, 0.97, abs(vL.y));
    return c * (1.0 - 0.7 * edge) + uColA * 0.012;
  }
  if (m == 5) {                            // portrait relay screen
    if (vFace != 0) return vec3(0.02) + 0.2 * picLight(vW, N);
    vec2 q = vL.xy * vHalf.xy;
    float d = box2(q, vHalf.xy - 0.10);
    float e = fallstep(0.03, 0.0, abs(d - 0.05));
    float rows = 76.0;
    vec3 c = leds(q / (2.0 * (vHalf.xy - 0.10)) + 0.5, vec2(floor(rows * vHalf.x / vHalf.y), rows)) * 1.15;
    return mix(c, accent(vP.y) * e * 0.8, step(0.0, d));
  }
  if (m == 7) {
    if (vFace != 0) return vec3(0.05) * picLight(vW, N) * 3.0 + picSpec(vW, reflect(-V, N), 4.0) * 0.12;
    return fascia(vHalf.x, 5.0);
  }
  // black cabinet with a hint of the picture on its lacquer
  vec3 c = vec3(0.07) * picLight(vW, N) * 2.0 + picSpec(vW, reflect(-V, N), 4.0) * 0.10;
  return c + uColA * 0.01;
}`;

// ---- venue 2: the television wall -----------------------------------------
const SKY_CRT = `
vec3 sky(vec3 rd) {
  float n = fbm(rd * 6.0);
  return mix(uColA, uColB, smoothstep(-0.5, 0.5, rd.x)) * (0.015 + 0.03 * n) + vec3(0.006, 0.005, 0.009);
}`;
const MAT_CRT = `
float gPx = 0.0;             // one pixel, as a fraction of the small screen's height
vec3 hist(vec2 uv, float delay, float zoom) {
  float t = mod(uHistNow - delay + 32.0, 16.0);
  vec2 cell = vec2(mod(t, 4.0), floor(t / 4.0));
  float lod = clamp(log2(max(gPx * zoom * uHistRow, 1.0)) - 0.3, 0.0, 3.0);   // the big sheet has mips
  vec3 c = textureLod(uHist, (cell + clamp(uv, 0.007, 0.993)) / 4.0, lod).rgb;
  return c * c;
}
// what one of the small sets is showing
vec3 program(vec2 uv, float seed, float mode, float tint, float asp) {
  float pa = uPic.z / uPic.w;
  // the bulge reaches past the edge of the signal: hold it, or the vertical
  // roll below would wrap in a sliver of the opposite edge
  vec2 q = vec2(uv.x, clamp(uv.y, 0.002, 0.998)) - 0.5;
  // snare: a third of the sets on one side drop to snow and come back on another cue
  float nth = vCtr.x < 0.0 ? uSnareN.x : uSnareN.y;
  float cue = step(0.5, nth) * step(hash(seed * 1.7 + nth * 3.3), 0.42);
  if (cue > 0.5 && uSnare.x < 0.10 && uSnare.z * vCtr.x > 0.0) mode = 9.0;
  // bass: the sets at the height of the note show the clip live; after a drop, all of them
  float row = fallstep(1.9, 1.4, abs(vCtr.y - mix(1.0, 12.0, uBass.y))) * smoothstep(0.15, 0.45, uBass.x);
  bool live = (row > 0.5 || uDrop < 1.2) && (mode < 6.0 || mode >= 7.0) && mode < 8.5;
  if (live) { mode = 0.0; tint = 0.0; }
  float gain = mix(1.0, 1.25, row) * mix(0.75, 1.0, max(row, fallstep(0.45, 0.15, uBass.x)));
  vec3 c;
  if (mode < 6.0) {
    vec2 s = asp > pa ? vec2(1.0, pa / asp) : vec2(asp / pa, 1.0);   // cover
    if (mode >= 3.0 && mode < 4.0) s *= 0.55;                        // zoom
    if (mode >= 2.0 && mode < 3.0) q.x = -q.x;
    vec2 off = mode >= 3.0 && mode < 4.0 ? vec2(0.18 * sin(uTime * 0.3 + seed), 0.12) : vec2(0.0);
    c = hist(q * s + 0.5 + off * (1.0 - s), live ? 0.0 : 1.0 + floor(hash(seed + 3.0 + cue * nth) * 13.0), s.y);
    float y = dot(c, vec3(0.3, 0.59, 0.11));
    if (tint > 0.5) {
      vec3 k = tint < 1.5 ? vec3(0.25, 1.0, 0.45) : (tint < 2.5 ? vec3(1.0, 0.55, 0.14) : (tint < 3.5 ? vec3(0.35, 0.62, 1.0) : vec3(1.0, 0.25, 0.55)));
      c = k * pow(y, 0.8) * 1.5 + k * 0.02;
    }
  } else if (mode < 7.0) {                 // oscilloscope
    // the melody: higher notes, more cycles; clearer notes, taller ones
    float ph = q.x * 6.2832 * (1.5 + 9.0 * uLead.x) + uTime * 5.0;
    float v = 0.36 * uLead.z * sin(ph) * (1.0 - 1.2 * q.x * q.x) + 0.012 * sin(q.x * 30.0 + uTime * 7.0);
    float d = abs(q.y - v) / sqrt(1.0 + pow(0.36 * uLead.z * cos(ph) * 6.2832 * (1.5 + 9.0 * uLead.x), 2.0) * 0.5);
    vec3 k = tint < 2.0 ? vec3(0.3, 1.0, 0.5) : vec3(1.0, 0.6, 0.2);
    vec2 g = abs(fract(uv * vec2(8.0, 6.0)) - 0.5);
    c = k * (0.03 + 0.05 * smoothstep(0.46, 0.5, max(g.x, g.y)) + 1.6 * fallstep(0.035, 0.0, d) + 0.25 * exp(-d * 14.0));
  } else if (mode < 8.5) {                 // tuner: one column at the note
    float n = 14.0, id = floor(uv.x * n);
    float b = 0.06 + 0.85 * min(1.0, cursor((id + 0.5) / n, 0.05));
    float on = step(uv.y, 0.06 + 0.9 * b) * fallstep(0.5, 0.36, abs(fract(uv.x * n) - 0.5)) * fallstep(0.5, 0.34, abs(fract(uv.y * 16.0) - 0.5));
    c = mix(uColA, uColB, uv.y) * (0.04 + 1.5 * on);
  } else {                                 // between stations
    float s = hash2(floor(uv * vec2(110.0, 90.0)) + floor(uTime * 24.0) * 7.0);
    float k = clamp(uFine - 1.0, 0.0, 1.0) * fallstep(0.7, 0.4, gPx * 180.0);
    if (k > 0.01) s = mix(s, hash2(floor(uv * vec2(260.0, 180.0)) + floor(uTime * 24.0) * 5.0), k * 0.6);
    // no brighter or darker than the clip it interrupts
    vec3 m = textureLod(uTex, vec2(0.5), 12.0).rgb;
    c = vec3(0.85, 0.95, 1.1) * s * s * 3.6 * dot(m * m, vec3(0.3, 0.59, 0.11)) * (1.0 + 0.4 * sin(uv.y * 9.0 - uTime * 4.0));
  }
  c *= gain;
  // hi-hat: a pinprick of light on every sixth set
  if (uHat.x > 0.02 && hash(seed * 2.3 + uHat.y * 1.7) < 0.28) {
    vec2 at = (uv - 0.2 - 0.6 * vec2(hash(seed + uHat.y), hash(seed + uHat.y + 5.0))) * vec2(asp, 1.0);
    c += vec3(0.9, 0.95, 1.0) * uHat.x * (4.0 * fallstep(0.095, 0.04, length(at)) + 0.8 * exp(-length(at) * 9.0));
  }
  return c;
}
vec3 wood(vec2 p, float s, float fw) {
  float g = fbm(vec3(p.x * 1.4 + s * 9.0, p.y * 16.0, s)) + 0.35 * sin(p.y * 28.0 + 7.0 * vnoise(vec3(p * vec2(0.9, 2.5), s * 5.0)));
  g += 0.9 * grain(vec2(p.x * 5.0 + s * 31.0, p.y * 80.0), fw * 80.0);
  return mix(vec3(0.12, 0.045, 0.018), vec3(0.42, 0.19, 0.075), clamp(0.5 + 0.45 * (g - 0.4), 0.0, 1.0));
}
vec3 material(vec3 V) {
  int m = int(vP.x + 0.5);
  float dist = length(uEye - vW);
  vec3 N = vFace < 2 ? vNz * (vFace == 0 ? 1.0 : -1.0) : (vFace < 4 ? vNx * (vFace == 2 ? 1.0 : -1.0) : vNy * (vFace == 4 ? 1.0 : -1.0));
  if (m == 0) {
    vec2 p = vW.xz;
    vec2 t = abs(fract(p / 1.6) - 0.5);
    float w = (fwidth(p.x) + fwidth(p.y)) / 1.6;
    float seam = smoothstep(0.492 - w, 0.5, max(t.x, t.y));
    float n = fbm(vec3(p * 0.7, 1.0));
    vec2 rip = vec2(vnoise(vec3(p * 5.0, 2.0)) - 0.5, vnoise(vec3(p * 5.0, 9.0)) - 0.5) * 0.10;
    vec3 c = wet(V, vec3(0.10, 0.09, 0.085) * (0.6 + 0.6 * n), smoothstep(0.35, 0.7, n) * 0.6 + 0.35, rip, dist);
    return c * (1.0 - 0.5 * seam);
  }
  if (m == 1) return steel(V, vec3(0.55, 0.52, 0.48), 3.0);
  float s = vP.y;
  vec3 spill = accent(s * 7.0) * 0.03;
  if (m == 3) {                            // shelving between the sets
    vec3 c = vec3(0.05, 0.045, 0.05) * picLight(vW, N) * 2.0;
    return c + spill * 0.2;
  }
  // a television: case style from the seed
  float style = floor(hash(s + 11.0) * 4.0);
  bool hero = vP.z > 90.0;
  if (hero) style = 0.0;
  vec2 fp = vFace < 2 ? vL.xy * vHalf.xy : (vFace < 4 ? vL.zy * vHalf.zy : vL.xz * vHalf.xz);
  float fw = fwidth(fp.x) + fwidth(fp.y);
  vec3 alb = style < 0.5 ? wood(fp, hash(s), fw) : (style < 1.5 ? vec3(0.055, 0.055, 0.065) : (style < 2.5 ? vec3(0.36, 0.35, 0.34) : mix(vec3(0.55, 0.10, 0.06), vec3(0.08, 0.33, 0.36), step(0.5, hash(s + 2.0)))));
  if (style > 0.5) alb *= 0.9 + 0.2 * vnoise(vec3(fp * 50.0, 0.0));
  float gloss = style < 0.5 ? 0.10 : 0.16;
  if (vFace != 0) {
    // vents down the sides
    float v = vFace < 4 ? smoothstep(0.3, 0.5, abs(fract(fp.y * 9.0) - 0.5)) * step(abs(vL.z), 0.6) * step(abs(vL.y), 0.6) : 0.0;
    vec3 c = alb * (picLight(vW, N) * 2.2 + uColA * 0.02) * (1.0 - 0.7 * v);
    return c + picSpec(vW, reflect(-V, N), 4.0) * gloss + spill * alb;
  }
  vec2 h = vHalf.xy;
  float mn = min(h.x, h.y);
  if (hero) {
    // the big set's face: the picture tube is drawn over it separately
    vec2 a = uPic.zw;
    vec2 q = vW.xy - uPic.xy;
    float d = box2(q, a - 0.25) - 0.25;
    float bev = fallstep(0.62, 0.0, d);
    vec2 g = normalize(q / a * vec2(pow(min(abs(q.x / a.x), 1.2), 6.0), pow(min(abs(q.y / a.y), 1.2), 6.0)) + 1e-4);
    vec3 n = normalize(vec3(-g * bev * 0.9, 1.0));
    vec2 eu = clamp(q / a * 0.5 + 0.5, 0.02, 0.98);
    vec3 own = textureLod(uGlow, eu, 0.0).rgb;
    vec3 inner = mix(vec3(0.03), alb, smoothstep(0.30, 0.34, d));
    vec3 c = inner * (own * 1.6 * exp(-max(d, 0.0) * 1.6) + spill * 3.0 + vec3(0.10, 0.08, 0.07) + uColB * 0.10 * max(n.y, 0.0));
    c += own * 0.35 * fallstep(0.32, 0.0, d);
    // brass trim
    float tr = fallstep(0.035, 0.012, abs(d - 0.36)) + fallstep(0.035, 0.012, abs(box2(vL.xy * h, h - 0.12) + 0.05));
    c = mix(c, vec3(1.0, 0.72, 0.36) * (0.10 + own * 0.9 + 0.05), clamp(tr, 0.0, 1.0));
    // lower fascia: speaker cloth, a tuning dial and knobs
    float fy = vW.y - (uPic.y - a.y) + 0.36;
    if (fy < 0.0) {
      vec2 k = vec2(vL.x * h.x, fy + 0.52);
      float cl = box2(k, vec2(h.x * 0.56, 0.26)) - 0.04;
      if (cl < 0.0) {
        // the dial: a scale, and a needle at the melody's pitch
        float x = k.x / (h.x * 0.56), n2 = 24.0, tk = abs(fract((x * 0.5 + 0.5) * n2) - 0.5) * h.x * 1.12 / n2;
        float scale = fallstep(0.022, 0.008, 0.5 * h.x * 1.12 / n2 - tk) * fallstep(0.02, 0.0, abs(k.y + 0.17) - 0.05);
        float nd = cursor(x * 0.5 + 0.5, 0.018) * fallstep(0.24, 0.20, abs(k.y));
        c = vec3(0.045, 0.030, 0.020) + vec3(1.0, 0.50, 0.14) * (0.35 * scale + 0.04 * exp(-k.y * k.y * 30.0)) + mix(vec3(1.0, 0.50, 0.14), vec3(1.0), 0.3) * nd * 2.0;
      }
      for (int i = 0; i < 4; i++) {
        float sx = i < 2 ? -1.0 : 1.0;
        vec2 r = k - vec2(sx * h.x * (0.70 + 0.16 * float(i % 2)), 0.0);
        float l = length(r), R = 0.23;
        if (l < R) {
          float an = 0.7 * float(i) + 2.4 * (i % 2 == 0 ? uBass.y : uLead.x);
          vec2 dr = vec2(sin(an), cos(an));
          float mark = fallstep(0.03, 0.01, abs(dot(r, vec2(dr.y, -dr.x)))) * step(0.05, dot(r, dr));
          float rim = smoothstep(R - 0.05, R - 0.01, l);
          vec3 nn = normalize(vec3(r / R * (0.3 + rim), 1.0));
          c = vec3(0.75, 0.60, 0.40) * (0.05 + 0.5 * pow(max(nn.y * 0.8 + 0.25, 0.0), 2.0) + own * (0.25 + 0.5 * rim)) + mark * vec3(1.0, 0.5, 0.2);
        }
      }
    }
    return c;
  }
  bool side = style < 2.0 && h.x > h.y * 1.12;
  float bz = mn * 0.15;
  vec2 sc = side ? vec2(-h.x * 0.15, 0.0) : vec2(0.0, mn * 0.09);
  vec2 sh = side ? vec2(h.x * 0.85 - bz, h.y - bz) : vec2(h.x - bz, h.y - bz - mn * 0.09);
  vec2 q = fp - sc;
  float R = mn * 0.17;
  float d = box2(q, sh - R) - R;
  vec2 g = q / sh;
  float px = fwidth(fp.y);
  gPx = px / (2.0 * sh.y);
  if (d < 0.0) {
    vec2 b = g * (1.0 + 0.055 * dot(g.yx, g.yx));
    vec2 uv = b * 0.5 + 0.5;
    vec3 c = program(uv, s, vP.z, vP.w, sh.x / sh.y);
    // scanlines and the shadow mask, fading out before they can alias
    float ln = 90.0 * uv.y, wl = fwidth(ln) * uSuper;
    c *= 1.0 + 0.55 * cos(ln * 6.2832) * fallstep(0.45, 0.15, wl);
    vec3 msk = 1.0 + 0.6 * cos(6.2832 * (uv.x * 100.0 + vec3(0.0, 0.333, 0.667)));
    c *= mix(vec3(1.0), msk, fallstep(0.45, 0.2, fwidth(uv.x * 100.0) * uSuper));
    c *= fallstep(1.35, 0.55, length(g * vec2(0.9, 0.9))) * 1.5;
    c *= fallstep(0.0, -0.05 * mn, d);
    // bulging glass: a window glint, and the big picture reflected
    vec3 n = normalize(vNx * g.x * 0.30 + vNy * g.y * 0.30 + vNz);
    vec3 r = reflect(-V, n);
    float gl = fallstep(0.05, 0.0, box2((g - vec2(-0.55, 0.62)) * mat2(1.0, 0.25, -0.25, 1.0), vec2(0.16, 0.10)));
    c += vec3(0.7, 0.8, 1.0) * gl * 0.05 + 0.02 * uColA * (1.0 + r.y);
    return c * 1.25;
  }
  vec2 cl = clamp(q, -sh * 0.9, sh * 0.9);
  vec3 own = program(cl / sh * 0.5 + 0.5, s, vP.z, vP.w, sh.x / sh.y);
  float lip = fallstep(bz * 0.5, 0.0, d);
  vec3 c = alb * (picLight(vW, vNz) * 1.4 + own * 0.9 * exp(-d * 5.0 / mn) + vec3(0.05, 0.045, 0.05) + spill * 2.0);
  c = mix(c, vec3(0.015) + own * 0.35 * (0.5 + 0.5 * g.y * -1.0), lip);
  // light catching the upper edge of the case
  float ed = box2(fp, h - 0.05);
  c += alb * smoothstep(-0.035, 0.02, ed) * (0.12 + 0.3 * uColB) * (0.5 + 0.5 * vL.y);
  vec2 kc = side ? vec2(h.x * 0.80, 0.0) : vec2(h.x * 0.6, -h.y + bz * 0.75);
  vec2 kp = fp - kc;
  if (side) {
    // two knobs over a speaker grille
    kp.y = abs(kp.y - h.y * 0.38) - h.y * 0.20;
    float gy = fp.y + h.y * 0.42;
    float gm = step(box2(vec2(kp.x, gy), vec2(h.x * 0.11, h.y * 0.32)), 0.0);
    c *= 1.0 - gm * 0.75 * smoothstep(0.2, 0.4, abs(fract(gy * 14.0) - 0.5));
  }
  float kr = side ? h.x * 0.085 : bz * 0.34;
  float kd = length(kp) - kr;
  vec3 kn = vec3(0.65, 0.6, 0.55) * (0.08 + 0.35 * smoothstep(-kr, kr, kp.y + kp.x * 0.4) + own * 0.4);
  c = mix(c, kn, fallstep(px, -px, kd));
  float lamp = length(fp - vec2(side ? h.x * 0.80 : -h.x * 0.72, -h.y + bz * 0.6)) - 0.03;
  return c + vec3(1.0, 0.12, 0.05) * (fallstep(0.02, 0.0, lamp) * 2.0);
}`;

// ---- venue 3: neon arcade street ------------------------------------------
const SKY_CITY = `
vec3 sky(vec3 rd) {
  float y = max(rd.y, 0.0);
  float n = fbmD(vec3(rd.x * 3.0 + uTime * 0.012, y * 6.0, uTime * 0.02), 0.0);
  vec3 c = mix(uColB, uColA, smoothstep(0.0, 0.6, y)) * (0.07 + 0.20 * n) * exp(-y * 1.3);
  c += vec3(0.012, 0.014, 0.03);
  c += textureLod(uGlow, vec2(0.5 + rd.x, 0.8), 0.0).rgb * 0.22 * exp(-abs(rd.x) * 2.0) * n;
  return c;
}`;
const MAT_CITY = `
// made-up characters: strokes between points of a 3 x 4 lattice
float glyph(vec2 p, float id) {
  float d = 9.0;
  for (int i = 0; i < 5; i++) {
    float k = id * 7.0 + float(i) * 3.1;
    vec2 a = vec2(floor(hash(k) * 3.0) - 1.0, floor(hash(k + 1.0) * 4.0) - 1.5) * vec2(0.30, 0.24);
    vec2 b = a;
    if (hash(k + 2.0) < 0.55) b.x = a.x > 0.1 ? -0.30 : 0.30; else b.y = a.y > 0.0 ? -0.36 : 0.36;
    d = min(d, seg(p, a, b));
  }
  if (hash(id + 4.4) > 0.6) d = min(d, abs(length(p - vec2(0.0, 0.1)) - 0.19));
  return d;
}
vec3 neon(float d, vec3 c, float w) {      // white-hot core, coloured halo
  float px = min(fwidth(d), 0.05);
  return mix(c, vec3(1.0), 0.30) * fallstep(w + px, w * 0.4, d) * 1.7 + c * 0.45 * exp(-d / (w * 2.6)) + c * 0.12 * exp(-d / (w * 9.0));
}
vec3 facade(vec2 p, vec3 V, vec3 N, vec3 T, float s) {
  p.y -= 0.90 * front(vW.z);            // the kick lifts the walls as it passes
  p.y = max(p.y, 0.03);
  float shop = step(p.y, 3.3);
  vec2 cs = shop > 0.5 ? vec2(3.0, 3.3) : (hash(s + 5.0) < 0.5 ? vec2(1.25, 1.7) : vec2(2.0, 1.55));
  vec2 g = p / cs, id = floor(g), f = fract(g) - 0.5;
  vec2 half_ = shop > 0.5 ? vec2(0.43, 0.36) : (hash(s + 6.0) < 0.5 ? vec2(0.34, 0.33) : vec2(0.42, 0.28));
  vec2 pw = fwidth(p) / cs;
  float aa = max(pw.x, pw.y);
  float d = max(abs(f.x) - half_.x, abs(f.y) - half_.y);
  float win = fallstep(aa, -aa, d);
  float r = hash2(id + s * 13.0), r2 = hash2(id * 1.7 + s * 5.0 + 3.0);
  // wall: panels, sills and streaks, wet and lit by the billboard
  float streak = vnoise(vec3(p.x * 5.0, p.y * 0.35, s));
  float pil = fallstep(0.5, 0.42, abs(f.x)) ;
  vec3 alb = mix(vec3(0.17, 0.13, 0.15), vec3(0.09, 0.11, 0.15), hash(s + 1.0)) * (0.55 + 0.6 * streak) * (0.75 + 0.35 * pil);
  if (uFine > 1.01) {                      // brick on some walls, render on the rest
    vec2 pm = pw * cs, bs = vec2(0.27, 0.09);
    if (shop < 0.5 && hash(s + 21.0) < 0.6) {
      vec2 bq = p / bs, bw = pm / bs;
      bq.x += 0.5 * mod(floor(bq.y), 2.0);
      vec2 jn = smoothstep(vec2(0.44, 0.38) - bw, vec2(0.5, 0.5), abs(fract(bq) - 0.5));
      alb *= 1.0 + min(uFine - 1.0, 1.0) * fallstep(0.5, 0.2, max(bw.x, bw.y)) * (0.5 * (hash2(floor(bq) + s) - 0.5) - 0.40 * max(jn.x, jn.y));
    }
    alb *= 1.0 + 0.6 * grain(p * 31.0, max(pm.x, pm.y) * 31.0);
  }
  alb *= 0.8 + 0.4 * smoothstep(0.02, 0.05, abs(fract(p.y / cs.y + 0.02) - 0.03));
  vec3 bn = normalize(N + T * (streak - 0.5) * 0.5 + vec3(0.0, 0.2, 0.0));
  vec3 c = alb * (picLight(vW, bn) * 3.0 + accent(s) * 0.55 * exp(-abs(p.y - 4.5) * 0.28) + uColA * 0.05);
  c += picSpec(vW, reflect(-V, bn), 5.0) * 0.16 * streak;
  // rooms behind the glass, traced as little boxes
  vec3 rd = vec3(dot(-V, T), -V.y, max(dot(V, N), 0.05));
  vec3 ro = vec3(f * cs, 0.0);
  vec3 bx = vec3(cs * 0.5, 1.6);
  vec3 iv = 1.0 / (abs(rd) + 1e-3);
  vec3 tt = vec3((bx.xy - ro.xy * sign(rd.xy)) * iv.xy, bx.z * iv.z);
  float t = min(tt.x, min(tt.y, tt.z));
  vec3 hp = ro + rd * t;
  float fl = 0.35 + 0.65 * smoothstep(-cs.y * 0.5, cs.y * 0.5, hp.y);
  float back = tt.z <= min(tt.x, tt.y) ? 1.0 : 0.6;
  float item = 1.0;
  if (back > 0.9 && shop < 0.5) item = 0.55 + 0.45 * smoothstep(0.1, 0.25, abs(hp.x + (r2 - 0.5) * 0.8) + 0.3 * step(0.1, hp.y));
  vec3 lamp = r2 < 0.45 ? vec3(1.0, 0.58, 0.24) : (r2 < 0.75 ? vec3(0.55, 0.80, 1.0) : accent(id.x + s));
  float lit = shop > 0.5 ? 1.0 : step(0.52, r) * (0.55 + 0.45 * r2) + 0.03;
  // the bass line lights a band of storeys at the height of its note
  float held = smoothstep(0.1, 0.5, uBass.x);
  float storey = shop > 0.5 ? 0.0 : held * fallstep(2.0, 1.2, abs((id.y + 0.5) * cs.y - (3.0 + 12.0 * uBass.y)) / cs.y);
  lit = mix(lit, 1.0 + 0.6 * r2, storey);
  lamp = mix(lamp, vec3(1.0, 0.60, 0.22), 0.75 * storey);
  float eq = shop > 0.5 ? 1.0 : mix(0.75 - 0.35 * held, 2.1, storey);
  vec3 room = (shop > 0.5 ? mix(lamp, accent(id.x * 1.3 + s), 0.6) * 1.1 : lamp) * lit * fl * back * item * eq * 0.75;
  if (shop > 0.5) {
    // goods on shelves, a counter, or a rolled-down shutter
    vec2 sp = vec2(tt.z <= min(tt.x, tt.y) ? hp.x : hp.z * 0.8 + 3.0, hp.y + 1.65);
    vec2 sg = sp / vec2(0.26, 0.52), si = floor(sg), sf = fract(sg);
    float ih = hash2(si + id * 7.0 + s), iw = fwidth(sg.x) + fwidth(sg.y);
    float good = fallstep(0.46 + iw, 0.46 - iw, abs(sf.x - 0.5) * (1.0 + 0.5 * ih)) * fallstep(0.3 + 0.5 * ih + iw, 0.3 + 0.5 * ih - iw, sf.y);
    vec3 gc = mix(lamp, accent(floor(ih * 7.0) * 0.7), 0.7) * (0.25 + 0.9 * fract(ih * 9.0));
    vec3 key = mix(lamp, accent(id.x * 1.3 + s), 0.45);
    float down = smoothstep(-1.65, 1.2, hp.y);
    room = key * (0.05 + 0.30 * down * down) + gc * good * step(0.52, sp.y) * (0.15 + 0.5 * down);
    room += key * 1.2 * fallstep(0.10, 0.03, abs(hp.y - 1.35)) * step(0.3, fract(hp.x * 0.5 + 0.25));
    if (r > 0.66) {
      float sl = abs(fract(p.y * 7.0) - 0.5);
      room = vec3(0.10, 0.11, 0.13) * (0.4 + 1.2 * sl) * (picLight(vW, bn) * 2.5 + accent(s + 1.0) * 0.5 * exp(-(3.3 - p.y) * 1.1));
      room += neon(glyph(f * cs * vec2(0.7, 0.62), id.x + s * 3.0), accent(id.x + s), 0.03) * 0.8;
    }
    room *= 0.38 + 0.42 * smoothstep(0.02, 0.04, abs(abs(f.x) - 0.14));
  }
  vec3 gl = picSpec(vW, reflect(-V, N), 3.0) * 0.5 + uColA * 0.015;
  c = mix(c, room + gl, win);
  c = mix(c, c * 0.35, fallstep(aa * 1.5 * max(uPx, 1.0), 0.0, min(abs(f.x), 1.0)) * win);
  // after a drop the shops come back one by one, towards the viewer
  float open_ = 0.12 + 0.88 * smoothstep(0.0, 0.07, uDrop - (floor(vW.z / 3.0) * 3.0 + 9.0) * 0.027);
  if (shop > 0.5) c = mix(c, c * open_, win);
  if (shop > 0.5) {                        // neon outline over each shop
    float e = abs(box2((f - vec2(0.0, 0.43)) * cs, vec2(cs.x * 0.42, 0.02)));
    c += neon(e, accent(id.x * 0.7 + s + 1.0), 0.03) * 0.85 * open_;
  }
  return c;
}
vec3 material(vec3 V) {
  int m = int(vP.x + 0.5);
  float dist = length(uEye - vW);
  vec3 N = vFace < 2 ? vNz * (vFace == 0 ? 1.0 : -1.0) : (vFace < 4 ? vNx * (vFace == 2 ? 1.0 : -1.0) : vNy * (vFace == 4 ? 1.0 : -1.0));
  if (m == 0) {
    vec2 p = vW.xz;
    float fp = fwidth(p.x) + fwidth(p.y);
    float ash = vnoise(vec3(p * 22.0, 0.0));
    float pud = smoothstep(0.40, 0.56, fbmD(vec3(p * vec2(0.55, 0.30), 5.0), fp * 0.5));
    // rain rings
    vec2 rip = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      vec2 g = p * (1.5 + float(i) * 0.8) + float(i) * 3.7, id = floor(g), f = fract(g) - 0.5;
      float r = hash2(id), ph = fract(uTime * 0.9 + r), l = length(f);
      float w = sin(clamp((l - ph * 0.45) * 40.0, -3.1416, 3.1416)) * (1.0 - ph) * fallstep(0.5, 0.3, l);
      rip += f / max(l, 0.02) * w * 0.30;
    }
    rip *= fallstep(26.0, 6.0, dist);
    rip += (vec2(ash, vnoise(vec3(p * 22.0, 4.0))) - 0.5) * (1.0 - pud) * 0.7;
    rip += (vec2(vnoise(vec3(p * 1.3, uTime * 0.5)), vnoise(vec3(p * 1.3, uTime * 0.5 + 9.0))) - 0.5) * 0.35;
    // kick: a pressure front rolls from the billboard to the camera
    float crest = 0.0;
    for (int i = 0; i < 4; i++) {
      float a = uKicks[i].x;
      if (a > 0.42) continue;
      float d = p.y - 1.0 - a * 60.0, e = uKicks[i].y * exp(-d * d * 0.16) * fallstep(0.42, 0.25, a);
      rip += vec2(0.35 * sin(p.x * 1.7), 1.0) * sin(d * 1.8) * e * 8.0;
      crest += exp(-d * d * 0.5) * e;
    }
    // worn markings: centre line and a crossing in front of the arcade
    float w = fwidth(p.x) + 0.02;
    float ln = fallstep(0.12 + w, 0.12, abs(p.x)) * step(0.45, fract(p.y * 0.22)) * step(6.5, p.y);
    float zb = fallstep(0.3 + w, 0.3, abs(fract(p.x / 1.3) - 0.5) * 1.3) * step(3.2, p.y) * step(p.y, 5.6);
    float mark = max(ln, zb) * smoothstep(0.25, 0.6, ash + 0.25);
    ash += 0.9 * grain(p * 58.0, fp * 58.0);   // aggregate
    vec3 b = mix(vec3(0.05, 0.05, 0.06) * (0.5 + ash), vec3(0.5), mark * 0.7);
    return wet(V, b, pud, rip, dist) * (1.0 + 0.7 * min(crest, 1.0));
  }
  if (m == 1) return steel(V, vec3(0.30, 0.30, 0.34), 4.0);
  if (m == 2) {                            // tubes: a bead at the height of the melody
    float a = vFace < 4 ? 1.0 : 0.3, y = vW.y, lo = uPic.y - uPic.w, hi = uPic.y + uPic.w;
    float at = mix(lo, hi, uLead.x), was = mix(lo, hi, uLead.y), dir = at - was;
    float bead = fallstep(0.50, 0.32, abs(y - at));
    float t = clamp((y - was) / (abs(dir) < 1e-3 ? 1e-3 : dir), 0.0, 1.0) * step(min(at, was), y) * step(y, max(at, was));
    vec3 idle = meter(vL.y * 0.5 + 0.5, 0.15, accent(vP.z), floor(vHalf.y * 4.0), a);
    vec3 pc = pitchCol(uLead.x);
    return (idle + (mix(pc, vec3(1.0), 0.45) * 2.6 * bead + pc * 1.1 * t * t) * uLead.z * a) * vP.w;
  }
  if (m == 7) return vFace != 0 ? vec3(0.08) * picLight(vW, N) * 2.0 : fascia(vHalf.x, 4.0);
  if (m == 8) {                            // neon tube
    vec3 c = accent(vP.y);
    float ch = 0.65 + 0.35 * sin(uTime * 2.0 + vP.z);
    return mix(c, vec3(1.0), 0.18) * (0.8 + 0.25 * ch);
  }
  if (m == 9) {                            // sign box with glyphs
    vec2 q = vFace < 2 ? vL.xy : vL.zy;
    vec2 h = vFace < 2 ? vHalf.xy : vHalf.zy;
    if (vFace > 3 || h.x < 0.2) return vec3(0.05) * picLight(vW, N) * 2.0 + accent(vP.y) * 0.05;
    vec2 p = q * h;
    bool tall = h.y > h.x;
    float n = max(1.0, floor((tall ? h.y / h.x : h.x / h.y) + 0.1));
    float along = (tall ? q.y : q.x) * 0.5 + 0.5;
    float id = min(floor(along * n), n - 1.0), sz = min(h.x, h.y) * 2.0;
    vec2 g = tall ? vec2(p.x / sz, (along * n - id - 0.5) * h.y * 2.0 / n / sz) : vec2((along * n - id - 0.5) * h.x * 2.0 / n / sz, p.y / sz);
    vec3 c1 = accent(vP.y), c2 = accent(vP.y + 1.0);
    // snare: the signs on one side strike and come back with other characters
    float nth = vCtr.x < 0.0 ? uSnareN.x : uSnareN.y;
    float strike = uSnare.z * vCtr.x > 0.0 ? fallstep(0.16, 0.10, uSnare.x) : 0.0;
    bool solid = hash(vP.y + 8.0) > 0.55;  // some are lightboxes, some bare tubes
    float gd = glyph(g * 1.12, vP.y * 3.0 + id + nth * 1.9);
    vec3 c;
    float fl = 0.9 + 0.3 * hash(vP.y + id);
    if (solid) c = mix(c1 * (0.55 + 0.25 * vnoise(vec3(p * 1.5, 0.0))), vec3(1.0, 0.97, 0.9) * 1.5, fallstep(0.065, 0.045, gd)) * fl;
    else c = vec3(0.012, 0.012, 0.02) + neon(gd, c2, 0.035) * fl;
    // struck: figure and ground change places
    c = mix(c, mix(mix(c2, vec3(1.0), 0.15) * 0.95, vec3(0.01), fallstep(0.09, 0.06, gd)), strike);
    c += neon(abs(box2(p, h - 0.09)), c1, 0.028) * 0.9;
    return c;
  }
  if (m == 10) {                           // building
    if (vFace > 3) return vec3(0.03);
    vec3 T = vFace < 2 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
    return facade(vec2(dot(vW, T), vW.y), V, N, T, vP.y);
  }
  vec3 c = vec3(0.10, 0.10, 0.12) * (picLight(vW, N) * 2.2 + uColB * 0.03) + picSpec(vW, reflect(-V, N), 4.0) * 0.08;
  return c;
}`;

const BOX_MAIN = `
uniform float uFog;
void main() {
  vec3 d = uEye - vW;
  float t = length(d);
  vec3 V = d / max(t, 1e-3);
  vec3 c = material(V);
  float fog = 1.0 - exp(-t * t * uFog);
  if (fog > 0.002) c = mix(c, sky(-V), fog);
  o = vec4(clamp(c, 0.0, 8.0), 0.0);
}`;

const BG_VS = HEAD + `
out vec2 vN;
void main() {
  vN = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(vN, 0.99999, 1.0);
}`;
const BG_MAIN = `
in vec2 vN;
out vec4 o;
uniform mat3 uRot;
uniform vec4 uLens;         // tan x, tan y, shift x, shift y
void main() {
  vec3 rd = uRot * vec3((vN + uLens.zw) * uLens.xy, 1.0);
  rd.y *= uFlip;
  o = vec4(sky(normalize(rd)), 0.0);
}`;

// ---- the picture itself ----------------------------------------------------
const PIC_VS = HEAD + UNI + `
out vec2 vQ;
void main() {
  int c = gl_VertexID % 6, i = gl_VertexID / 6;
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  q.x = (q.x + float(i)) / 32.0;
  vQ = q;
  vec2 p = q * 2.0 - 1.0;
  vec3 w = vec3(uPic.xy + p * uPic.zw, 0.0);
  w.z = uCurve * w.x * w.x;
  gl_Position = uVP * vec4(w.x, w.y * uFlip, w.z, 1.0);
}`;
const PIC_FS = HEAD + UNI + LIGHT + `
in vec2 vQ;
out vec4 o;
uniform float uCubic;
// what bicubic (Catmull-Rom) filtering adds over bilinear, where the clip is
// enlarged: smoother diagonals and no soft diamond pattern at 4K
vec3 finer(vec2 uv, vec2 fw) {
  vec2 z = vec2(textureSize(uTex, 0));
  float k = uCubic * fallstep(1.0, 0.75, max(fw.x * z.x, fw.y * z.y));
  if (k < 0.01) return vec3(0.0);
  vec2 p = uv * z, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / z, t3 = (c + 2.0) / z, t12 = (c + w2 / w12) / z;
  vec3 s = textureLod(uTex, t12, 0.0).rgb * w12.x * w12.y;
  s += textureLod(uTex, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y + textureLod(uTex, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  s += textureLod(uTex, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y + textureLod(uTex, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  s /= w12.x * w12.y + (w0.x + w3.x) * w12.y + w12.x * (w0.y + w3.y);
  return (clamp(s, 0.0, 1.0) - textureLod(uTex, uv, 0.0).rgb) * k;
}
void main() {
  vec2 q = vQ * 2.0 - 1.0, uv = vQ;
  float asp = uPic.z / uPic.w;
  vec2 hs = uPic.zw;
  float a = 1.0;
  vec3 c;
  if (uStyle > 0.5 && uStyle < 1.5) {
    // tube: the picture sits a hair inside the glass, so nothing is cropped
    float d = box2(q * hs, hs - 0.32) - 0.32;
    if (d > 0.0) discard;
    q *= 1.022 + 0.010 * dot(q.yx, q.yx);
    uv = q * 0.5 + 0.5;
    vec2 e = vec2(0.0009, 0.0);
    c = vec3(texture(uTex, uv + e).r, texture(uTex, uv).g, texture(uTex, uv - e).b);
    c = clamp(c + finer(uv, fwidth(uv)), 0.0, 1.0);
    c *= c;
    float rows = 200.0, wl = fwidth(uv.y * rows) * uSuper;
    c *= 1.0 + 0.30 * cos(uv.y * rows * 6.2832) * fallstep(0.5, 0.22, wl);
    vec3 msk = 1.0 + 0.22 * cos(6.2832 * (uv.x * rows * asp + vec3(0.0, 0.333, 0.667)));
    c *= mix(vec3(1.0), msk, fallstep(0.5, 0.25, fwidth(uv.x * rows * asp) * uSuper));
    float band_ = fract(uv.y * 0.5 + uTime * 0.07);
    c *= 1.0 + 0.05 * fallstep(0.1, 0.0, abs(band_ - 0.5));
    vec2 in_ = fallstep(vec2(1.004), vec2(0.996), abs(q));
    c *= in_.x * in_.y * (1.0 - 0.22 * dot(q * q, q * q));
    // glass: soft highlight along the upper edge
    float gl = smoothstep(0.55, 1.0, q.y) * fallstep(1.0, 0.2, abs(q.x + 0.25)) * fallstep(0.0, -0.2, d);
    c += vec3(0.55, 0.65, 0.8) * gl * 0.035;
    c *= fallstep(0.0, -0.06, d);
    c *= 1.12;
  } else {
    c = clamp(texture(uTex, uv).rgb + finer(uv, fwidth(uv)), 0.0, 1.0);
    c *= c;
    // LED lattice: red, green and blue sit a third of a pixel apart. The
    // picture is not quantised to it, only modulated, and it fades out
    // before it can beat against the display's own pixels
    float rows = uStyle < 0.5 ? 180.0 : 150.0;
    vec2 g = uv * vec2(rows * asp, rows);
    vec2 w = fwidth(g) * uSuper;
    vec3 lx = 1.0 + 0.34 * cos(6.2832 * (g.x + vec3(0.167, 0.5, 0.833)));
    float ly = 1.0 + 0.32 * cos(6.2832 * (g.y + 0.5));
    c *= mix(vec3(1.0), lx, fallstep(0.42, 0.24, w.x)) * mix(1.0, ly, fallstep(0.42, 0.24, w.y));
    // cabinet seams
    vec2 cb = uv * vec2(floor(asp * 5.0 + 0.5), 5.0);
    vec2 s = abs(fract(cb - 0.5) - 0.5) / max(fwidth(cb), vec2(1e-5));
    c *= 1.0 - 0.10 * fallstep(1.0, 0.0, min(s.x, s.y) / max(uPx, 1.0));
    c *= 1.04;
  }
  o = vec4(max(c, 0.0), a);
}`;

// ---- light in the air ------------------------------------------------------
// kinds: 0 beam, 1 laser, 2 CO2 plume, 3 lens flare, 4 lamp cone
const BEAM_VS = HEAD + UNI + `
layout(location = 0) in vec4 iO;  // origin, start radius
layout(location = 1) in vec4 iD;  // direction * length, end radius
layout(location = 2) in vec4 iK;  // colour, gain, kind, seed
out vec3 vU;
out vec3 vW;
flat out vec4 vK;
flat out vec3 vC;
flat out float vLen;
void main() {
  int c = gl_VertexID;
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  vec3 a = iO.xyz + iD.xyz * q.y;
  vec3 e = uEye - a;
  vec3 s;
  if (iK.z > 2.5 && iK.z < 3.5) {
    vec3 f = normalize(e + vec3(0.0, 1e-3, 0.0));
    vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f) + vec3(1e-4, 0.0, 0.0));
    a = iO.xyz + cross(f, r) * (q.y * 2.0 - 1.0) * iO.w + f * 0.55;
    s = r * iO.w;
  } else {
    s = cross(iD.xyz, e);
    s = s / max(length(s), 1e-3) * mix(iO.w, iD.w, q.y);
  }
  vW = a + s * q.x;
  vU = vec3(q, 0.0);
  vK = iK;
  vLen = length(iD.xyz);
  vC = accent(iK.x);
  gl_Position = uVP * vec4(vW.x, vW.y * uFlip, vW.z, 1.0);
}`;
const BEAM_FS = HEAD + UNI + NOISE + `
in vec3 vU;
in vec3 vW;
flat in vec4 vK;
flat in vec3 vC;
flat in float vLen;
out vec4 o;
uniform vec4 uRect;         // the picture on screen: keep it clear
uniform vec2 uRes;
void main() {
  float x = clamp(vU.x, -1.0, 1.0), y = clamp(vU.y, 0.0, 1.0), a;   // see PART_FS
  vec3 c = vC;
  if (vK.z < 0.5) {
    float n = 0.45 + 0.9 * fbmD(vec3(vW.xy * 0.45 + uTime * vec2(0.10, -0.16), vW.z * 0.4 + uTime * 0.12), 0.0);
    a = (exp(-x * x * 7.0) * 0.65 + exp(-x * x * 60.0) * 0.5) * (1.0 - x * x) * pow(max(1.0 - y, 0.0), 1.5) * n;
    c = mix(c, vec3(1.0), 0.25 * exp(-y * 9.0));
  } else if (vK.z < 1.5) {
    a = exp(-x * x * 9.0) * (1.0 - x * x) * (1.0 - y) * (0.5 + 0.8 * vnoise(vW * 0.9 + uTime * 0.3));
  } else if (vK.z < 2.5) {
    float age = vK.w;
    float n = fbmD(vec3(vW.x * 1.5, vW.y * 1.0 - age * 9.0, vW.z + vK.x), 0.0);
    float top = smoothstep(0.0, 0.25, min(age * 3.0, 1.0) - y + 0.25 * n);
    a = smoothstep(0.35, 0.95, n + 0.75 * (1.0 - x * x) - 0.38 - 0.35 * y) * top * (1.0 - y) * fallstep(1.3, 0.2, age);
    a *= smoothstep(0.0, 0.04, y);
    c = mix(vec3(0.75, 0.85, 1.0), vC, 0.45);
  } else if (vK.z < 3.5) {
    vec2 q = vec2(x, y * 2.0 - 1.0);
    float r = length(q);
    a = exp(-r * r * 26.0) * 2.2 + 0.10 * exp(-r * 4.0) + 0.5 * exp(-abs(q.y) * 34.0) * exp(-abs(q.x) * 4.5);
    a *= fallstep(1.0, 0.6, r);
    c = mix(c, vec3(1.0), exp(-r * r * 60.0) * 0.8);
  } else {
    a = (1.0 - x * x) * (1.0 - x * x) * pow(max(1.0 - y, 0.0), 2.0) * (0.6 + 0.5 * vnoise(vW * 1.2 + uTime * 0.2));
  }
  vec2 s = gl_FragCoord.xy / uRes;
  vec2 k = smoothstep(vec2(-0.03), vec2(0.06), min(s - uRect.xy, uRect.zw - s));
  a *= 1.0 - 0.90 * k.x * k.y;
  o = vec4(c * a * vK.y, 0.0);
}`;

// ---- sparks (0), rain (1), drifting dust (2), confetti (3) ------------------
const PART_VS = HEAD + UNI + `
uniform vec4 uJets[6];      // position, age since fired
uniform float uKind, uCount;
uniform vec3 uBox;
out vec2 vQ;
out vec3 vC;
void main() {
  int c = gl_VertexID;
  float id = float(gl_InstanceID);
  vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  float r1 = hash2(vec2(id, 1.0)), r2 = hash2(vec2(id, 2.0)), r3 = hash2(vec2(id, 3.0)), r4 = hash2(vec2(id, 4.0));
  vec3 a = vec3(0.0), b = a;
  float w = 0.012;
  vC = vec3(0.0);
  vQ = q;
  if (uKind < 0.5) {
    vec4 J = uJets[int(mod(id, 6.0))];
    float age = J.w - r1 * 0.55, life = 0.55 + 0.8 * r2;
    if (age > 0.0 && age < life) {
      float an = r3 * 6.2832, sp = 0.35 + 1.5 * r4 * r4;
      vec3 v = vec3(cos(an) * sp, 7.0 + 4.5 * r2, sin(an) * sp);
      float ag = max(age - 0.045, 0.0);
      a = J.xyz + v * age - vec3(0.0, 5.5 * age * age, 0.0);
      b = J.xyz + v * ag - vec3(0.0, 5.5 * ag * ag, 0.0);
      float k = 1.0 - age / life;
      vC = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.85, 0.55), k) * k * 3.2;
      w = 0.018;
    }
  } else if (uKind < 1.5) {
    vec3 p = vec3((r1 - 0.5) * uBox.x, 0.0, r3 * uBox.z);
    float sp = 9.0 + 4.0 * r4;
    p.y = mod(r2 * uBox.y - uTime * sp, uBox.y);
    a = p;
    b = p + vec3(0.02, 0.34 + 0.2 * r4, 0.0);
    w = 0.006;
    vec3 l = textureLod(uGlow, vec2(0.5 + p.x / uBox.x, clamp(p.y / uBox.y, 0.1, 0.9)), 0.0).rgb;
    vC = (l * 0.55 + accent(floor(r4 * 5.0)) * 0.10) * smoothstep(3.0, 7.0, length(uEye - p));
    // hi-hat: a few drops catch the light
    float hit = step(hash2(vec2(id, uHat.y)), 0.05 + 0.05 * uHigh) * uHat.x * smoothstep(3.0, 7.0, length(uEye - p));
    vC += vec3(0.85, 0.93, 1.0) * 4.0 * hit;
    w += 0.030 * hit;
  } else if (uKind < 2.5) {
    vec3 p = vec3(r1, r2, r3) + vec3(sin(uTime * 0.11 + r4 * 6.0) * 0.03, uTime * (0.004 + 0.006 * r4), sin(uTime * 0.07 + r1 * 9.0) * 0.03);
    p = fract(p);
    a = (p - vec3(0.5, 0.0, 0.0)) * uBox;
    w = 0.012 + 0.022 * r4 * r4;
    b = a - vec3(0.0, w * 2.0, 0.0);
    vC = (textureLod(uGlow, p.xy, 0.0).rgb * 0.5 + accent(r4 * 3.0) * 0.12) * smoothstep(0.0, 0.1, p.y) * fallstep(1.0, 0.9, p.y);
  }
  // the last third leaves with the reduced tier; past uCount come the extra,
  // finer ones of the high tiers
  bool more = id >= uCount;
  if (more) vC *= 0.6 * clamp(uFine - 1.0, 0.0, 1.0);
  else if (id >= uCount * 0.66) vC *= min(uFine, 1.0);
  vec3 mid = mix(b, a, q.y), e = uEye - mid;
  vec3 s = cross(a - b + vec3(0.0, 1e-4, 0.0), e);
  w = max(w, 0.0009 * length(e)) * (more ? 0.75 : 1.0);
  mid += s / max(length(s), 1e-5) * w * q.x;
  gl_Position = uVP * vec4(mid.x, mid.y * uFlip, mid.z, 1.0);
}`;
const PART_FS = HEAD + `
in vec2 vQ;
in vec3 vC;
out vec4 o;
uniform vec4 uRect;
uniform vec2 uRes;
uniform float uKind;
void main() {
  // multisampling extrapolates past the edge of a sliver: clamp, or the light
  // turns negative and punches black holes in the picture
  vec2 q = vec2(clamp(vQ.x, -1.0, 1.0), clamp(vQ.y, 0.0, 1.0));
  float a = 1.0 - q.x * q.x;
  a *= uKind > 1.5 ? 1.0 - (q.y * 2.0 - 1.0) * (q.y * 2.0 - 1.0) : (uKind < 0.5 ? q.y : 0.5);
  vec2 s = gl_FragCoord.xy / uRes;
  vec2 k = smoothstep(vec2(-0.03), vec2(0.06), min(s - uRect.xy, uRect.zw - s));
  o = vec4(max(vC, 0.0) * a * (1.0 - 0.8 * k.x * k.y), 0.0);
}`;

// ---- picture preparation -----------------------------------------------------
const PASS = HEAD + `
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform sampler2D uSrc;
`;
// Clean the clip: smooth compression noise in flat areas, sharpen what is
// already an edge (clamped to its neighbourhood, so no halos), even out the
// exposure from clip to clip.
const CLEAN = PASS + `
uniform vec2 uSize;
vec3 cubic(vec2 uv) {        // Catmull-Rom, nine bilinear taps
  vec2 p = uv * uSize, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / uSize, t3 = (c + 2.0) / uSize, t12 = (c + w2 / w12) / uSize;
  vec3 s = textureLod(uSrc, vec2(t12.x, t12.y), 0.0).rgb * w12.x * w12.y;
  s += textureLod(uSrc, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y + textureLod(uSrc, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  s += textureLod(uSrc, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y + textureLod(uSrc, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  float w = w12.x * w12.y + (w0.x + w3.x) * w12.y + w12.x * (w0.y + w3.y);
  return clamp(s / w, 0.0, 1.0);
}
void main() {
  vec2 uv = mix(vec2(0.006), vec2(0.994), vec2(vUv.x, 1.0 - vUv.y));
  vec3 m = cubic(uv);
  vec3 flat_ = m, lo = m, hi = m, wide = vec3(0.0);
  float ws = 1.0;
  for (int i = 0; i < 8; i++) {
    float a = 0.7854 * float(i);
    vec2 d = vec2(cos(a), sin(a)) / uSize;
    vec3 s = textureLod(uSrc, uv + d * 1.5, 0.0).rgb;
    vec3 q = s - m;
    float w = exp(-dot(q, q) * 420.0);
    flat_ += s * w; ws += w;
    lo = min(lo, s); hi = max(hi, s);
    wide += textureLod(uSrc, uv + d * 3.2, 0.0).rgb;
  }
  flat_ /= ws;
  wide *= 0.125;
  float edge = smoothstep(0.05, 0.22, dot(hi - lo, vec3(0.333)));
  vec3 c = mix(flat_, m, edge);
  c = clamp(c + (c - wide) * mix(0.35, 0.75, edge), lo - 0.02, hi + 0.02);
  float mean = dot(textureLod(uSrc, vec2(0.5), 12.0).rgb, vec3(0.299, 0.587, 0.114));
  float g = clamp(pow(0.42 / max(mean, 0.05), 0.42), 0.80, 1.6);
  c = 1.0 - pow(clamp(1.0 - c, 0.0, 1.0), vec3(g));   // lifts without clipping
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.30);
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(y), c, 1.16);
  c *= 1.0 - 0.12 * smoothstep(0.5, 0.85, mean);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
// A tiny blurred copy that eases over time: the colour of the light, without
// the clip's hard cuts strobing the room.
const GLOW = PASS + `
uniform sampler2D uPrev;
uniform float uEase, uLod;
void main() {
  vec3 s = vec3(0.0);
  float ws = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    float w = exp(-float(x * x + y * y) * 0.28);
    vec3 c = textureLod(uSrc, clamp(vUv + vec2(float(x), float(y)) * 0.065, 0.02, 0.98), uLod).rgb;
    s += c * c * w; ws += w;
  }
  // the room is exposed for the clip: a white one must not wash it out, nor a
  // dark one leave it unlit
  vec3 m = textureLod(uSrc, vec2(0.5), 12.0).rgb;
  float g = clamp(pow(0.16 / max(dot(m * m, vec3(0.299, 0.587, 0.114)), 0.01), 0.65), 0.28, 2.4);
  o = vec4(mix(texture(uPrev, vUv).rgb, s / ws * g, uEase), 1.0);
}`;
const COPY = PASS + `uniform float uLod; void main() { o = vec4(textureLod(uSrc, vUv, uLod).rgb, 1.0); }`;
const RAYS = PASS + `
uniform vec2 uVP;
uniform float uStep, uTaps;
void main() {
  vec3 s = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < 17; i++) {
    float f = float(i) * 8.0 / (uTaps - 1.0);
    if (f > 8.01) break;
    float w = 1.0 - f * 0.09;
    vec3 c = texture(uSrc, mix(vUv, uVP, f * uStep)).rgb;
    s += min(c, vec3(1.5)) * w; ws += w;
  }
  o = vec4(s / ws, 1.0);
}`;
const FINAL = PASS + `
uniform sampler2D uRays;
uniform vec3 uColA;
uniform float uHaze, uFade;
void main() {
  vec4 s = texture(uSrc, vUv);
  float a = clamp(s.a, 0.0, 1.0);
  vec3 c = s.rgb + texture(uRays, vUv).rgb * uHaze * (1.0 - a);
  c *= 0.86;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = sqrt(clamp(c, 0.0, 1.0));
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(y), c, 1.22) + uColA * 0.03 * (1.0 - y) * (1.0 - y);
  c = mix(c, sqrt(clamp(s.rgb, 0.0, 1.0)), a);
  // half a step of dither: the canvas is 8 bits, and haze would band on a TV
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(clamp(c + n / 255.0, 0.0, 1.0) * uFade, 1.0);
}`;

// ---------------------------------------------------------------------------
// Sets. Each venue is a list of boxes (16 floats per instance), laid out
// around the picture: `e` is the picture's edge as a fraction of the frame, so
// a wide clip gets a tighter set and a tall one gets more scenery.
// ---------------------------------------------------------------------------
const VIEW_H = 7;                 // half the frame height at the picture plane
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

class Boxes {
  constructor() { this.a = []; }
  // centre, half sizes, material, params; optional yaw
  box(x, y, z, hx, hy, hz, m, p = 0, q = 0, r = 0, yaw = 0, roll = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), k = Math.cos(roll), l = Math.sin(roll);
    this.a.push(x, y, z, m, c * k * hx, l * hx, -s * k * hx, p, -c * l * hy, k * hy, s * l * hy, q, s * hz, 0, c * hz, r);
  }
  // a rod from a to b
  rod(a, b, w, m = 1, p = 0, q = 0, r = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...d) || 1e-3;
    const u = d.map(v => v / n), t = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]];
    const xl = Math.hypot(...x);
    x = x.map(v => v / xl);
    const z = [x[1] * u[2] - x[2] * u[1], x[2] * u[0] - x[0] * u[2], x[0] * u[1] - x[1] * u[0]];
    this.a.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, m, x[0] * w, x[1] * w, x[2] * w, p,
      d[0] / 2, d[1] / 2, d[2] / 2, q, z[0] * w, z[1] * w, z[2] * w, r);
  }
  // a square lattice truss, side s, from a to b
  truss(a, b, s, w = 0.055) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...d), u = d.map(v => v / n);
    const x = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const z = [x[1] * u[2] - x[2] * u[1], x[2] * u[0] - x[0] * u[2], x[0] * u[1] - x[1] * u[0]];
    const h = s / 2, C = [[-h, -h], [h, -h], [h, h], [-h, h]];
    const at = (t, c) => [0, 1, 2].map(i => a[i] + u[i] * t + x[i] * c[0] + z[i] * c[1]);
    for (const c of C) this.rod(at(0, c), at(n, c), w);
    const bays = Math.max(1, Math.round(n / s)), st = n / bays;
    for (let i = 0; i < bays; i++) for (let f = 0; f < 4; f++) {
      const c = C[f], e = C[(f + 1) % 4];
      this.rod(at(i * st, c), at((i + 1) * st, e), w * 0.55);
      if (i) this.rod(at(i * st, c), at(i * st, e), w * 0.55);
    }
  }
}

const FLOOR = 0, STEEL = 1, TUBE = 2, SHELF = 3, SPEAKER = 4, SIDE = 5, BLACK = 6, FASCIA = 7, NEON = 8, SIGN = 9, HOUSE = 10, TV = 20;

function festival(P) {
  const b = new Boxes(), { cy, hw, hh, D, W } = P;
  const e = hw / W, at = (s, z) => (e + (1 - e) * s) * W * (D - z) / D; // s: 0 picture edge .. 1 frame edge
  const curve = P.curve;
  const beams = [], flares = [], jets = [], clear = [];
  b.box(0, -0.05, 6, 60, 0.05, 40, FLOOR);
  const top = cy + hh, bot = cy - hh;
  // LED wall: cabinet behind, lit edge, riser with the spectrum on its face
  const N = 12;
  for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N * 2 - 1) * (hw + 0.18), z = curve * x * x;
    const yaw = -Math.atan(2 * curve * x);
    b.box(x, cy, z - 0.32, (hw + 0.22) / N, hh + 0.18, 0.2, BLACK, 0, 0, 0, yaw);
    b.box(x, top + 0.24, z - 0.05, (hw + 0.22) / N, 0.035, 0.05, NEON, 1, i, 0, yaw);
  }
  for (const s of [-1, 1]) {
    const x = s * (hw + 0.24), z = curve * x * x;
    b.box(x, cy, z - 0.05, 0.035, hh + 0.24, 0.05, TUBE, 0.06, 1, 1.3);
  }
  b.box(0, bot * 0.5 - 0.06, 0.9 + curve * hw * hw * 0.5, hw * 0.98, bot * 0.5 - 0.10, 0.5, FASCIA, 1, 0);
  b.box(0, 0.14, 2.6, hw * 1.06, 0.14, 0.9, FASCIA, 2, 0);
  // light-tube forest behind everything
  const n = 26, span = W * (D + 7) / D * 1.05;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const x = s * (i + 0.5) / n * span, z = -7 + 0.012 * x * x;
    const H = 4.5 + 6.5 * (i / n) + 1.2 * Math.sin(i * 1.7);
    if (Math.abs(x) * D / (D - z) < hw * 0.9 && H < top) continue;
    b.box(x, H * 0.5 + 0.3, z, 0.075, H * 0.5, 0.075, TUBE, 0.04 + 0.8 * i / n, (i % 5) * 0.5, 0.85);
  }
  // portals of truss, nearer ones larger, with a tube up each leg
  for (const [z, s, sz, k] of [[-3, 0.10, 0.8, 0], [3.4, 0.70, 0.8, 1], [9.5, 0.93, 0.7, 2]]) {
    if (z > 0) clear.push([z, at(s, z) - sz * 0.75]);
    const x = at(s, z), y = Math.max(top + 1.1, cy + 0.98 * VIEW_H * (D - z) / D * (k ? 1.0 : 0.94)) + (k === 2 ? 0.6 : 0);
    for (const q of [-1, 1]) {
      b.truss([q * x, 0, z], [q * x, y + sz, z], sz);
      b.box(q * x, 0.12, z, sz * 0.8, 0.12, sz * 0.8, BLACK);
      b.box(q * (x - sz * 0.62), y * 0.5, z + sz * 0.2, 0.05, y * 0.5 - 0.3, 0.05, TUBE, 0.08 + 0.2 * k, k * 0.5 + 1, 1.0);
    }
    b.truss([-x, y, z], [x, y, z], sz);
    // moving heads along the header, lenses facing the house
    const heads = k === 2 ? 4 : 8;
    for (let i = 0; i < heads; i++) {
      const hx = ((i + 0.5) / heads * 2 - 1) * x * 0.96, hy = y - sz * 0.5 - 0.45;
      b.box(hx, hy + 0.32, z, 0.20, 0.08, 0.20, BLACK);
      b.box(hx, hy, z, 0.17, 0.22, 0.17, BLACK);
      if (k !== 2) beams.push({ o: [hx, hy, z + 0.1], k: i % 2 ? 1 : 2, i, side: hx < 0 ? -1 : 1, up: false, row: k });
    }
  }
  for (const q of [-1, 1]) {
    // rails running from the back of the stage out over the house
    b.truss([q * at(0.70, 3.4), cy + VIEW_H * 0.83, 3.4], [q * at(0.93, 9.5), cy + VIEW_H * 0.62, 9.5], 0.6);
    // portrait relay screen, turned in towards the middle
    const w = Math.min(2.3, Math.max(1.25, (1 - e) * W * 0.30)), sx = at(0.33, 0.6), sh = Math.min(hh * 0.92, w * 2.3);
    b.box(q * sx, bot + 0.3 + sh, 0.6, w, sh, 0.16, SIDE, q > 0 ? 1 : 0, 0, 0, -q * 0.30);
    b.box(q * sx, (bot + 0.2) * 0.5, 0.45, w * 0.9, (bot + 0.2) * 0.5, 0.4, BLACK);
    // line arrays: a gentle J of cabinets
    let ax = at(0.74, 5), ay = cy + VIEW_H * 0.66, az = 5, tilt = 0;
    for (let i = 0; i < 11; i++) {
      b.box(q * ax, ay, az, 0.58, 0.19, 0.42, SPEAKER, 0, 0, 0, -q * 0.12);
      tilt += 0.022;
      ay -= 0.42; az -= tilt * 0.4;
    }
    b.rod([q * ax, ay + 4.9, 5], [q * ax, ay + 11, 5], 0.03);
    // subs and floor fixtures
    for (let i = 0; i < 3; i++) for (let j = 0; j < (i ? 2 : 1); j++) b.box(q * (at(0.60, 5) + i * 1.3), 0.52 + j * 1.04, 4.6, 0.62, 0.50, 0.5, SPEAKER);
    for (let i = 0; i < 4; i++) {
      const fx = q * (at(0.12 + i * 0.14, 2.2)), fz = 2.2;
      b.box(fx, 0.22, fz, 0.2, 0.2, 0.2, BLACK);
      beams.push({ o: [fx, 0.45, fz], k: 1 + (i % 3) * 0.5, i, side: q, up: true, row: 3 });
    }
    jets.push([q * at(0.18, 3.2), 0.3, 3.2], [q * at(0.42, 3.6), 0.3, 3.6], [q * at(0.80, 7.5), 0.3, 7.5]);
  }
  for (const j of jets) b.box(j[0], 0.14, j[2], 0.16, 0.14, 0.16, BLACK);
  for (const q of [-1, 1]) flares.push([q * at(0.70, 3.4), cy + VIEW_H * 0.55, 3.9]);
  return { boxes: b.a, beams, flares, jets, clear, sky: 0 };
}

/** How far a small set may jump towards the room without crossing the picture from any camera. */
function lunge(P, x, y, z, sx, sy) {
  const far = Math.abs(x) > P.W * 0.72 ? 0.8 : 1.2, m = 0.4, wide = Math.min(1, (1 - P.hw / P.W) * 1.9);
  for (const s of SHOTS) for (const ease of [0, 1]) {
    const ex = s.x * wide * (1 - 0.35 * ease), ey = s.y + 0.5 * ease, ez = P.D + s.d - 1.8 * ease;
    const k = ez / (ez - z - far), px = ex + (x - ex) * k, py = ey + (y - ey) * k;
    if (Math.abs(px) - sx * k < P.hw + m && Math.abs(py - P.cy) - sy * k < P.hh + m) return 0;
  }
  return far;
}

function televisions(P) {
  const b = new Boxes(), { cy, hw, hh, W } = P, r = seeded(4711 + Math.round(hw * 100));
  b.box(0, -0.05, 8, 60, 0.05, 40, FLOOR);
  const X = Math.ceil(W * 1.12), Y = Math.ceil(cy + VIEW_H + 1.2), u = 0.5; // half-unit grid
  const nx = X * 2 * 2, ny = Y * 2, used = new Uint8Array(nx * ny);
  const hx0 = -hw - 0.66, hx1 = hw + 0.66, hy0 = 0, hy1 = cy + hh + 0.58;
  const cellX = i => -X + i * u;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (cellX(i) + u > hx0 - 0.05 && cellX(i) < hx1 + 0.05 && j * u < hy1 + 0.02) used[j * nx + i] = 1;
  }
  const free = (i, j, w, h) => {
    if (i + w > nx || j + h > ny) return false;
    for (let y = j; y < j + h; y++) for (let x = i; x < i + w; x++) if (used[y * nx + x]) return false;
    return true;
  };
  const sizes = [[7, 6], [6, 5], [5, 5], [5, 4], [4, 4], [4, 3], [3, 3], [3, 2], [2, 2]];
  const warp = x => 0.028 * Math.max(0, Math.abs(x) - hw * 0.8) ** 2;
  let id = 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (used[j * nx + i]) continue;
    const start = Math.floor(r() * r() * 6 + (r() < 0.3 ? 2 : 0));
    let s = null;
    for (let k = start; k < sizes.length && !s; k++) if (free(i, j, ...sizes[k])) s = sizes[k];
    if (!s) {
      const x = cellX(i) + u / 2;
      b.box(x, j * u + u / 2, warp(x) - 0.9, u / 2, u / 2, 0.3, SHELF);
      used[j * nx + i] = 1;
      continue;
    }
    const [w, h] = s;
    for (let y = j; y < j + h; y++) for (let x = i; x < i + w; x++) used[y * nx + x] = 1;
    const x = cellX(i) + w * u / 2, y = (j + h / 2) * u, R = r();
    // mostly the clip, sometimes test gear or snow
    const mode = R < 0.34 ? 0 : R < 0.50 ? 2 : R < 0.70 ? 3 : R < 0.80 ? 6 : R < 0.90 ? 7 : R < 0.95 ? 8 : 0;
    const tint = mode === 6 ? (r() < 0.5 ? 1 : 3) : r() < 0.42 ? 1 + Math.floor(r() * 4) : 0;
    const z = warp(x) - 0.3 + r() * 0.55, sx = w * u / 2 - 0.035, sy = h * u / 2 - 0.03;
    b.box(x, y, z, sx, sy, 0.7, TV + lunge(P, x, y, z + 0.7, sx, sy) / 3, id * 1.37 + 0.2, mode, tint,
      -Math.sign(x) * Math.min(0.5, Math.max(0, Math.abs(x) - hw * 0.8) * 0.055) + (r() - 0.5) * 0.07, (r() - 0.5) * 0.012);
    id++;
  }
  // the big set, standing on the floor in front
  b.box(0, hy1 / 2, -0.55, hw + 0.64, hy1 / 2, 0.42, TV, 0.5, 99, 0);
  // strays on the floor to the sides, with rabbit ears
  for (const q of [-1, 1]) {
    const e = hw / W;
    const xs = [[0.30, 3.2, 0.95, 0.75, 2], [0.72, 4.6, 1.25, 0.98, 3]];
    for (const [s, z, w, h, mode] of xs) {
      const x = q * (e + (1 - e) * s) * W * (P.D - z) / P.D, k = Math.min(1, (1 - e) * 2.1);
      b.box(x, h * k, z, w * k, h * k, 0.6, TV, q * 3 + s * 9 + 20, mode, s > 0.5 ? (q > 0 ? 2 : 3) : 0, -q * (0.25 + s * 0.35));
      for (const p of [-1, 1]) b.rod([x, 2 * h * k, z], [x + p * 0.55 * k, 2 * h * k + 0.95 * k, z - 0.1], 0.014);
    }
  }
  const at0 = (0.70 * hw / W + 0.30) * W * (P.D - 3.2) / P.D - 1.1;
  return { boxes: b.a, beams: [], flares: [], jets: [], clear: [[3.2, at0]], sky: 1 };
}

function street(P) {
  const b = new Boxes(), { cy, hw, hh, D, W } = P, r = seeded(977 + Math.round(hw * 100));
  b.box(0, -0.05, 6, 80, 0.05, 60, FLOOR);
  const top = cy + hh, bot = cy - hh, beams = [], flares = [], jets = [];
  // the arcade carrying the billboard
  b.box(0, (top + 0.8) / 2, -3.2, hw + 1.1, (top + 0.8) / 2, 2.4, HOUSE, 3);
  b.box(0, cy, -0.38, hw + 0.22, hh + 0.22, 0.30, BLACK);
  for (let i = -3; i <= 3; i++) for (const y of [top + 0.35, bot - 0.35]) b.rod([i / 3 * hw, y, -0.9], [i / 3 * hw, y, 0.35], 0.04);
  for (const q of [-1, 1]) {
    b.box(q * (hw + 0.34), cy, -0.1, 0.05, hh + 0.34, 0.05, TUBE, 0.07, 1, 1.4);
    b.rod([-hw - 0.3, cy + q * (hh + 0.34), -0.05], [hw + 0.3, cy + q * (hh + 0.34), -0.05], 0.045, NEON, 1, q);
  }
  // marquee under it: spectrum and entrance lights
  b.box(0, bot - 0.66, 0.2, hw * 0.94, 0.22, 0.6, FASCIA, 1, 0);
  b.rod([-hw * 0.95, bot - 0.94, 0.82], [hw * 0.95, bot - 0.94, 0.82], 0.03, NEON, 2, 0);
  // taller blocks behind
  for (let i = 0; i < 13; i++) {
    const x = (i - 6) * 5.2 + (r() - 0.5) * 2, h = top + 1.5 + r() * 9 - Math.abs(i - 6) * 0.3, z = -14 - r() * 16;
    b.box(x, h / 2, z, 1.9 + r() * 1.4, h / 2, 2.5, HOUSE, 10 + i);
    if (r() < 0.6) b.rod([x, h, z], [x, h + 2.5, z], 0.06, NEON, i, i);
  }
  // both sides of the street
  for (const q of [-1, 1]) {
    let z = -9, i = 0;
    while (z < D + 2) {
      const len = 3.2 + r() * 2.2, x0 = hw + 1.5 + r() * 0.8, h = 8 + r() * 12, zc = z + len / 2, id = 30 + i + (q > 0 ? 20 : 0);
      b.box(q * (x0 + 4), h / 2, zc, 4, h / 2, len / 2 - 0.06, HOUSE, id);
      b.box(q * (x0 - 0.02), 3.45, zc, 0.55, 0.07, len / 2 - 0.15, BLACK);
      b.rod([q * (x0 - 0.58), 3.42, z + 0.2], [q * (x0 - 0.58), 3.42, z + len - 0.2], 0.03, NEON, id * 0.5, i);
      // blade signs hang over the pavement, facing down the street
      const room = x0 - hw - 0.35, w = Math.min(0.62, room * 0.45);
      for (let k = 0; k < 2; k++) {
        const sh = 0.9 + r() * 1.5, sy = 4.4 + sh + k * 4.3 + r() * 0.8;
        if (sy + sh > h + 1) continue;
        const sz = z + (k ? 0.7 : len - 0.7), sx = x0 - w - 0.12;
        b.box(q * sx, sy, sz, w, sh, 0.11, SIGN, id + k * 3.3);
        b.rod([q * x0, sy + sh * 0.8, sz], [q * (sx - w), sy + sh * 0.8, sz], 0.025);
      }
      // signs flat on the wall, meters up the corner, clutter
      if (r() < 0.8) b.box(q * (x0 - 0.1), 4.6 + r() * 5, zc, 0.10, 0.55 + r() * 0.5, len * 0.32, SIGN, id + 7.7);
      b.box(q * (x0 - 0.05), h * 0.5 + 1.8, z + 0.12, 0.05, h * 0.5 - 1.9, 0.05, TUBE, 0.05 + 0.75 * r(), id * 0.5, 0.8);
      for (let k = 0; k < 4; k++) b.box(q * (x0 - 0.18), 5 + r() * (h - 5), z + r() * len, 0.2, 0.22, 0.32, BLACK);
      b.rod([q * (x0 - 0.1), 3.6, z + len * 0.4], [q * (x0 - 0.1), h, z + len * 0.4], 0.045);
      // glowing machines on the pavement
      if (r() < 0.75) b.box(q * (x0 - 0.45), 0.95, z + len * r(), 0.35, 0.95, 0.42, SIGN, id + 2.2);
      z += len + (r() < 0.25 ? 0.9 : 0.05); i++;
    }
    // street lamps and their cones; cables slung along the pavement
    for (const lz of [4, 11]) {
      const lx = q * (hw + 1.0);
      b.rod([lx, 0, lz], [lx, 6.4, lz], 0.055);
      b.rod([lx, 6.4, lz], [lx - q * 0.45, 6.55, lz], 0.045);
      b.box(lx - q * 0.45, 6.5, lz, 0.24, 0.05, 0.12, NEON, 0.4, lz);
      beams.push({ cone: true, o: [lx - q * 0.45, 6.45, lz], d: [0, -6.3, 0], k: 0.4, r: 1.5 });
      flares.push([lx - q * 0.45, 6.4, lz]);
    }
    for (let k = 0; k < 4; k++) {
      const x = q * (hw + 1.7 + k * 0.12), pts = 10;
      for (let i = 0; i < pts * 3; i++) {
        const f = t => { const m = (t / pts) % 1; return [x, 7.6 + k * 0.5 - 1.3 * 4 * m * (1 - m), -4 + t / pts * 8]; };
        b.rod(f(i), i % pts === pts - 1 ? [x, 7.6 + k * 0.5, -4 + (i + 1) / pts * 8] : f(i + 1), 0.018);
      }
    }
    beams.push({ sweep: true, o: [q * (hw + 4), top + 2, -12], k: q > 0 ? 1 : 2, i: q });
    beams.push({ sweep: true, o: [q * (hw * 0.4), top + 3, -16], k: 0.5, i: q * 2 });
  }
  return { boxes: b.a, beams, flares, jets, clear: [[D, hw + 0.3]], sky: 2 };
}

const SETS = [festival, televisions, street];
// three-colour light rigs, blended slowly from one to the next
const RIGS = [
  [[0.10, 0.34, 1.0], [1.0, 0.16, 0.52], [1.0, 0.62, 0.18]],
  [[0.06, 0.72, 0.85], [0.58, 0.16, 1.0], [1.0, 0.36, 0.30]],
  [[0.36, 0.18, 1.0], [1.0, 0.42, 0.12], [0.10, 0.80, 0.90]],
  [[0.05, 0.62, 0.95], [1.0, 0.24, 0.24], [1.0, 0.72, 0.30]],
];
// camera placements: x and y offset, distance, lens position of the picture
const SHOTS = [
  { x: 0, y: 2.6, d: 0, f: 1 },
  { x: -6.5, y: 1.3, d: -1.5, f: 0.97 },
  { x: 5.0, y: 4.2, d: 1.5, f: 0.95 },
  { x: 0.8, y: 1.0, d: -3.5, f: 1.03 },
  { x: 6.8, y: 1.6, d: -1, f: 0.97 },
  { x: -4.2, y: 3.4, d: 2.5, f: 0.94 },
];

const BUDGET = 2.1e6;             // pixels drawn at the standard level

/** Everything on the GPU: uploads the frame, builds the sets, draws them. */
class Venue {
  constructor() {
    this.k = new GLKit();
    this.ok = this.k.ok;
    this.set = Math.floor(Math.random() * SETS.length);
    this.shot = 0;
    this.shotAge = 0;
    this.time = 20 + Math.random() * 100;
    this.beats = 0;
    // what is being played, see _music
    this.kicks = new Float32Array(12).fill(9);
    this.kickN = 0;
    this.sinceKick = 9;       // since a real one was heard
    this.bass = 0;
    this.bassPitch = 0.4;
    this.fan = 0.9;           // elevation of the floor beams
    this.pitch = this.pitchWas = this.notePitch = 0.4;
    this.tone = this.note = 0;
    this.snare = [9, 0, 1, 0];
    this.snareN = [0, 0];
    this.hat = this.high = 0;
    this.hatN = 0;
    this.glints = [];         // sparkling lenses: which one, energy
    this.drop = 99;
    this.jet = [9, 9, 9, 9, 9, 9];
    this.co2 = [9, 9];
    this.sweep = 0;
    this.snap = true;
    this.histT = 0;
    this.histN = 0;
    this.beamData = new Float32Array(96 * 12);
    this.jetData = new Float32Array(24);
  }

  compile() {
    const k = this.k;
    if (!k.ok || this.p) return;
    const world = (sky, mat) => ({
      box: k.program(HEAD + UNI + BOX_FS + sky + mat + BOX_MAIN, BOX_VS),
      bg: k.program(HEAD + UNI + NOISE + sky + BG_MAIN, BG_VS),
    });
    this.p = {
      clean: k.program(CLEAN), glow: k.program(GLOW), copy: k.program(COPY), rays: k.program(RAYS), final: k.program(FINAL),
      pic: k.program(PIC_FS, PIC_VS), beam: k.program(BEAM_FS, BEAM_VS), part: k.program(PART_FS, PART_VS),
    };
    this.sets = [world(SKY_FEST, MAT_FEST), world(SKY_CRT, MAT_CRT), world(SKY_CITY, MAT_CITY)];
  }

  ready() {
    return this.k.ready(...Object.values(this.p), ...this.sets.flatMap(s => [s.box, s.bg]));
  }

  /** Free everything of any size; frame() rebuilds it. */
  release() {
    const { k } = this, gl = k.gl;
    if (!gl) return;
    for (const t of Object.values(this.tg || {})) if (t?.tex) k.free(t);
    for (const t of [this.pic, this.glowA, this.glowB, this.hist]) k.free(t);
    this._freeMulti();
    if (this.raw) gl.deleteTexture(this.raw);
    if (this.boxBuf) {
      gl.deleteBuffer(this.boxBuf); gl.deleteBuffer(this.beamBuf);
      gl.deleteVertexArray(this.boxVao); gl.deleteVertexArray(this.beamVao);
    }
    this.tg = this.pic = this.glowA = this.glowB = this.hist = this.ms = this.raw = this.boxBuf = null;
    this.lastFrame = this.fine = null;
    this.builtKey = '';
    this.snap = true;
  }

  _mips(t, aniso) {
    const gl = this.k.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) {
      this.aniso ??= gl.getExtension('EXT_texture_filter_anisotropic') || false;
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Bring a new clip frame in: upload, clean, mip. */
  _upload(frame) {
    const { k } = this, gl = k.gl, w = frame.width, h = frame.height;
    gl.activeTexture(gl.TEXTURE0);
    if (!this.raw) {
      this.raw = gl.createTexture();
      this.rawKey = '';
    }
    gl.bindTexture(gl.TEXTURE_2D, this.raw);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const key = `${w}x${h}`;
    if (key !== this.rawKey) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.rawKey = key;
      // small GIFs are reconstructed at a higher resolution
      const s = Math.max(1, Math.min(4, Math.round(960 / Math.max(w, h))));
      k.free(this.pic);
      this.pic = k.target(w * s, h * s, { format: 'rgba8' });
      gl.bindTexture(gl.TEXTURE_2D, this.raw);
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    gl.generateMipmap(gl.TEXTURE_2D);
    k.pass(this.p.clean, { uSrc: this.raw, uSize: [w, h] }, this.pic);
    this._mips(this.pic, true);
    this.lastFrame = frame;
  }

  _freeMulti() {
    const gl = this.k.gl;
    for (const m of [this.ms, this.msRefl]) if (m) {
      gl.deleteFramebuffer(m.fbo);
      gl.deleteRenderbuffer(m.c);
      gl.deleteRenderbuffer(m.d);
    }
    this.ms = this.msRefl = null;
  }

  /** A multisampled twin for target t with up to n samples, or null. */
  _multi(t, n) {
    const gl = this.k.gl, { W, H } = t;
    const fmt = t.format === 'rgba16f' ? gl.RGBA16F : gl.RGBA8;
    const can = [...(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || [])];
    n = can.find(v => v <= n) || can.pop() || 0;   // listed from most to fewest
    if (n < 2) return null;
    const m = { fbo: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), W, H };
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, m.c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, m.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, m.d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, m.d);
    const good = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (good) return m;
    gl.deleteFramebuffer(m.fbo); gl.deleteRenderbuffer(m.c); gl.deleteRenderbuffer(m.d);
    return null;
  }

  /** Average a multisampled twin into its target. */
  _resolve(m, t) {
    const gl = this.k.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, m.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo);
    gl.blitFramebuffer(0, 0, t.W, t.H, 0, 0, t.W, t.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Buffers the size of the frame. All are redrawn from nothing every frame,
   *  so replacing them loses no state. */
  _targets() {
    const { k } = this, W = k.W, H = k.H, tier = k.detail;
    // the reflection: coarser when reduced, antialiased from "high" up
    const div = tier < 1 ? 3 : 2, aa = tier < 1 ? 2 : 4, soft = tier > 1;
    const old = this.tg;
    if (old && old.W === W && old.H === H && old.div === div && old.aa === aa && old.soft === soft) return old;
    for (const t of Object.values(old || {})) if (t?.tex) k.free(t);
    this._freeMulti();
    const part = (n) => [Math.max(2, Math.ceil(W / n)), Math.max(2, Math.ceil(H / n))];
    const tg = this.tg = { W, H, div, aa, soft, scene: k.target(W, H, { depth: true }), refl: k.target(...part(div), { depth: true }), r1: k.target(...part(5)), r2: k.target(...part(5)) };
    // four samples per pixel for the thin steelwork, where the GPU can
    this.ms = this._multi(tg.scene, aa);
    if (soft) this.msRefl = this._multi(tg.refl, 4);
    return tg;
  }

  /** The sheet of recent frames for the small televisions. It grows with the
   *  tier, carrying over what it holds, and stays large until released. */
  _sheet() {
    const { k } = this, gl = k.gl, old = this.hist;
    const n = [256, 256, 512, 640][k.detail], W = n * 4, H = n * 3;
    if (old && old.W >= W) return;
    const t = this.hist = k.target(W, H, { format: 'rgba8' });
    if (n > 256) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3);   // a further one would mix neighbouring frames
    }
    if (old) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo);
      gl.blitFramebuffer(0, 0, old.W, old.H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      k.free(old);
    }
    if (n > 256) this._mips(t);
  }

  _build(aspect, view) {
    const key = `${this.set}|${aspect.toFixed(3)}|${view.toFixed(2)}`;
    if (key === this.builtKey) return;
    this.builtKey = key;
    const va = Math.max(1.25, Math.min(2.4, view));
    // as tall as the frame allows, unless a wide clip would crowd the scenery
    const f = Math.min([0.655, 0.655, 0.625][this.set], 0.635 * va / aspect);
    const hh = VIEW_H * f, hw = hh * aspect;
    const lift = [0.85, 1.55, 1.75][this.set];
    const P = { hh, hw, cy: lift + hh, D: [20, 19, 21][this.set], W: VIEW_H * va, f, curve: this.set === 0 ? 0.0085 : 0 };
    this.P = P;
    this.scn = SETS[this.set](P);
    // nearest first (the camera always looks down -z) so that hidden walls
    // are rejected before they are shaded; the floor goes last
    const all = [], src = this.scn.boxes;
    for (let i = 0; i < src.length; i += 16) all.push(src.slice(i, i + 16));
    const depth = b => (b[3] === FLOOR ? -1e3 : b[2] + Math.abs(b[14]));
    this.scn.boxes = all.sort((a, b) => depth(b) - depth(a)).flat();
    const { k } = this, gl = k.gl;
    if (!this.boxBuf) {
      const mk = (count) => {
        const buf = gl.createBuffer(), vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        for (let i = 0; i < count; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 4, gl.FLOAT, false, count * 16, i * 16);
          gl.vertexAttribDivisor(i, 1);
        }
        return [buf, vao];
      };
      [this.boxBuf, this.boxVao] = mk(4);
      [this.beamBuf, this.beamVao] = mk(3);
      gl.bufferData(gl.ARRAY_BUFFER, this.beamData.byteLength, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(k.h.vao);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.scn.boxes), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.nBox = this.scn.boxes.length / 16;
  }

  /** Aim at the picture and choose the lens so that all of it is in frame. */
  _camera(view) {
    const { P } = this, s = SHOTS[this.shot], a = this.shotAge, t = this.time;
    const wide = Math.min(1, (1 - P.hw / P.W) * 1.9);
    const ease = 1 - Math.exp(-a * 0.12);
    const eye = [
      (s.x * (this.set === 2 ? 0.42 : 1) * wide) * (1 - 0.35 * ease) + 0.35 * Math.sin(t * 0.21),
      s.y + (this.set === 2 ? 0.5 : 0) + 0.5 * ease + 0.12 * Math.sin(t * 0.17),
      P.D + s.d - 1.8 * ease,
    ];
    // stay where no scenery in front can cross the picture
    for (const [z, x] of this.scn.clear) {
      const zp = P.curve * P.hw * P.hw, g = (z - zp) / (eye[2] - zp), m = Math.max(0, (x - P.hw * (1 - g)) / g - 0.9);
      eye[0] = Math.max(-m, Math.min(m, eye[0]));
    }
    const look = [eye[0] * 0.25, P.cy * 0.72 + eye[1] * 0.1, 0];
    let f = look.map((v, i) => v - eye[i]);
    let n = Math.hypot(...f);
    f = f.map(v => v / n);
    n = Math.hypot(f[2], f[0]);
    const r = [-f[2] / n, 0, f[0] / n];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const x = i * P.hw, d = [x - eye[0], P.cy + j * P.hh - eye[1], P.curve * x * x - eye[2]], z = dot(d, f);
      x0 = Math.min(x0, dot(d, r) / z); x1 = Math.max(x1, dot(d, r) / z);
      y0 = Math.min(y0, dot(d, u) / z); y1 = Math.max(y1, dot(d, u) / z);
    }
    const size = P.f * s.f * (0.965 + 0.075 * ease);
    const ty = Math.max((y1 - y0) / 2 / size, (x1 - x0) / 2 / 0.70 / view);
    const tx = ty * view;
    const ox = 0, oy = [0.17, 0.12, 0.25][this.set] * Math.min(1, 1.1 - size + 0.42);
    const sx = (x0 + x1) / 2 / tx - ox, sy = (y0 + y1) / 2 / ty - oy;
    const N = 0.5, F = 140, A = (F + N) / (F - N), B = -2 * F * N / (F - N);
    const row = (v, k) => [v[0] * k, v[1] * k, v[2] * k, -dot(v, eye) * k];
    const X = row(r, 1 / tx), Y = row(u, 1 / ty), Z = row(f, 1), m = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      m[i * 4] = X[i] - sx * Z[i];
      m[i * 4 + 1] = Y[i] - sy * Z[i];
      m[i * 4 + 2] = Z[i] * A + (i === 3 ? B : 0);
      m[i * 4 + 3] = Z[i];
    }
    const px = v => v / 2 + 0.5;
    return {
      eye, vp: m, rot: [...r, ...u, ...f], lens: [tx, ty, sx, sy],
      rect: [px(x0 / tx - sx), px(y0 / ty - sy), px(x1 / tx - sx), px(y1 / ty - sy)],
    };
  }

  /** Sort what is heard into voices, eased where they hold. */
  _music(audio, dt) {
    const h = audio.hear || {};
    const ease = (p, v, up, dn = up) => p + (v - p) * (1 - Math.exp(-(v > p ? up : dn) * dt));
    const clamp = (v) => Math.max(0, Math.min(1, v || 0));
    this.time = (this.time + dt) % 3600;
    this.sweep = (this.sweep + dt * 0.55) % (Math.PI * 200);
    this.shotAge += dt;
    for (let i = 0; i < 6; i++) this.jet[i] = Math.min(9, this.jet[i] + dt);
    for (let i = 0; i < 2; i++) this.co2[i] = Math.min(9, this.co2[i] + dt);
    if (audio.beat) {         // the counter only cuts between cameras
      this.beats = (this.beats + 1) % 960;
      if (this.beats % 8 === 0) { this.shot = (this.shot + 1) % SHOTS.length; this.shotAge = 0; }
    }

    // kick: the last six, so that fast ones overlap
    const ks = this.kicks;
    for (let i = 0; i < 12; i += 2) ks[i] = Math.min(9, ks[i] + dt);
    this.sinceKick += dt;
    let hit = 0;
    if (h.kick) { hit = 0.35 + 0.65 * h.kick; this.sinceKick = 0; }
    else if (audio.beat && audio.musicActive && this.sinceKick > 4) hit = 0.25;   // none heard: keep time, faintly
    if (hit) {
      ks.copyWithin(2, 0, 10);
      ks[0] = 0; ks[1] = hit;
    }
    if (h.kick) this.kickN++;
    this.drop = Math.min(99, this.drop + dt);
    if (h.drop) this.drop = 0;
    if (h.drop || (h.kick && this.kickN % 16 === 0)) {
      this.jet = [0, -0.12, -0.24, 0, -0.12, -0.24];
      this.co2 = [0, -0.1];
    }

    // bass: what is left when the drums' own weight is taken away
    const drum = Math.max(0.6 * Math.exp(-6 * ks[0]) * (this.sinceKick < 4 ? 1 : 0), Math.exp(-6 * this.snare[0]));
    this.bass = ease(this.bass, clamp((clamp(h.bass) * (1 - drum) - 0.17) * 1.9), 9, 4);
    this.bassPitch = ease(this.bassPitch, clamp(h.bassPitch ?? 0.3) ** 0.7, 12);
    // a flat, wide fan for low notes, upright for high ones; idle, it drifts
    const goal = this.bass > 0.08 ? 0.56 + 0.86 * clamp(this.bassPitch * 1.4 - 0.15) : 1.0 + 0.25 * Math.sin(this.sweep * 0.6);
    this.fan = ease(this.fan, goal, this.bass > 0.08 ? 12 : 1.2);

    // melody
    const p = clamp((h.pitch ?? 0.4) * 1.5 - 0.25);
    this.tone = ease(this.tone, clamp((clamp(h.tone) - 0.15) * 1.4), 10, 4);
    this.pitch = ease(this.pitch, p, 14);
    this.pitchWas = ease(this.pitchWas, this.pitch, 4);
    this.note *= Math.exp(-dt * 3);
    if (h.note && this.tone > 0.25) { this.note = Math.max(this.note, h.note * 0.9); this.notePitch = this.pitch; }

    // snare: the sides take turns, at most four a second
    this.snare[0] = Math.min(9, this.snare[0] + dt);
    if (h.snare && this.snare[0] > 0.24) {
      const side = -this.snare[2];
      this.snare = [0, 0.5 + 0.5 * h.snare, side, 0];
      this.snareN[side < 0 ? 0 : 1] = this.snareN[side < 0 ? 0 : 1] % 900 + 1;
    }

    // hi-hat
    this.high = clamp(h.high);
    this.hat *= Math.exp(-dt * 12);
    for (const g of this.glints) g.e *= Math.exp(-dt * 11);
    this.glints = this.glints.filter((g) => g.e > 0.03);
    if (h.hat) {
      this.hat = Math.max(this.hat, 0.5 + 0.5 * h.hat);
      this.hatN = (this.hatN + 1) % 900;
      for (let i = 2 + Math.round(3 * this.high); i > 0 && this.glints.length < 14; i--) this.glints.push({ i: Math.random(), e: 0.55 + 0.45 * h.hat });
    }
  }

  /** Called when the clip changes: a new clip gets a new venue. */
  cut() {
    this.set = (this.set + 1) % SETS.length;
    this.shot = 0;
    this.shotAge = 0;
    this.snap = true;
  }

  _beams() {
    const d = this.beamData, { scn, P } = this, t = this.sweep;
    let n = 0;
    const add = (o, r0, v, r1, k, gain, kind, seed) => {
      if (n >= 96) return;
      d.set([o[0], o[1], o[2], r0, v[0], v[1], v[2], r1, k, gain, kind, seed], n++ * 12);
    };
    const bass = this.bass, tilt = (this.pitch - 0.45) * this.tone, lenses = [];
    for (const b of scn.beams) {
      if (b.cone) { add(b.o, 0.12, b.d, b.r, b.k, 0.18, 4, 0); continue; }
      if (b.sweep) {
        const a = 0.5 * Math.sin(t * 0.4 + b.i * 1.9);
        add(b.o, 0.35, [Math.sin(a) * 30, 26, 6], 2.2, b.k, 0.21, 0, 0);
        continue;
      }
      const ph = t * 0.55 + b.row * 1.3;
      if (b.up) {
        // the bass line's fan: elevation is the note, width and light its weight
        const a = Math.min(1.5, this.fan + (b.i - 1.5) * (0.05 + 0.13 * bass)), l = 12 + 14 * bass;
        add(b.o, 0.10 + 0.14 * bass, [b.side * Math.cos(a) * l, Math.sin(a) * l, 0.45 * l], 0.7 + 4.0 * bass, b.k, 0.35 + 7.0 * bass, 0, 0);
        add(b.o, 0.7, [0, 0, 0], 0, b.k, 0.35 + 0.4 * bass, 3, 0);
        lenses.push(b.o);
        continue;
      }
      // the header's heads nod as one with the melody
      let v = [b.side * (0.45 + 0.22 * Math.sin(ph + b.i * 0.45)), -0.70 + 1.5 * tilt, 0.75];
      // the back row stands behind the wall: it lights the sky, not the wall
      if (b.row === 0) v = [v[0] * 1.3, 0.46 + 1.3 * tilt, 0.15];
      const l = 13 / Math.hypot(...v), g = 0.45 + 0.20 * this.tone;
      add(b.o, 0.10, v.map(q => q * l), 0.85, b.k, g * 1.5, 0, 0);
      add(b.o, 0.85, [0, 0, 0], 0, b.k, 0.55, 3, 0);
      lenses.push(b.o);
    }
    for (const f of scn.flares) add(f, 1.3, [0, 0, 0], 0, 0.4, 0.5, 3, 0);
    // hi-hat: single lenses catch the eye
    if (scn.sky === 0) for (const g of this.glints) add(lenses[Math.floor(g.i * lenses.length)], 0.9, [0, 0, 0], 0, 0.4, 6 * g.e, 3, 0);
    // the melody's bead glows on the billboard's side tubes
    if (scn.sky === 2 && this.tone > 0.02) for (const q of [-1, 1]) {
      add([q * (P.hw + 0.40), P.cy + (this.pitch * 2 - 1) * P.hh, 0.1], 1.1, [0, 0, 0], 0, 0.4, 0.9 * this.tone, 3, 0);
    }
    if (scn.sky === 0) {
      // snare: lasers at the top corners of the wall scissor open over the house
      const [age, str] = this.snare, open = 1 - 0.7 * (1 - Math.min(1, age / 0.15)) ** 2;
      const gain = 0.05 + 6 * str * Math.exp(-age * 6);
      if (gain > 0.1) for (const q of [-1, 1]) add([q * (P.hw + 0.3), P.cy + P.hh + 0.35, 2.2], 1.7, [0, 0, 0], 0, q > 0 ? 1.0 : 0.5, 0.8 * gain, 3, 0);
      for (const q of [-1, 1]) for (let i = 0; i < 9; i++) {
        const a = -0.85 + (i - 4) * 0.16 * open;
        add([q * (P.hw + 0.3), P.cy + P.hh + 0.35, 2.2], 0.05, [q * Math.cos(a) * 20, Math.sin(a) * 20, 14], 0.36, q > 0 ? 1.0 : 0.5, gain, 1, 0);
      }
      scn.jets.forEach((j, i) => {
        const age = this.co2[i % 3 === 1 ? 1 : 0];
        if (i % 3 !== 0 && age > 0 && age < 1.3) add(j, 0.12, [0, 6.5, 0], 1.25, i, 0.55, 2, age);
      });
    }
    return n;
  }

  frame({ ctx, w, h, dt }, frame, aspect) {
    const { k } = this, gl = k.gl, p = this.p;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    k.begin(w, h, BUDGET);
    // ease between tiers; a cut to another venue hides the step
    const tier = k.detail;
    if (this.fine == null || this.snap) this.fine = tier;
    else this.fine += Math.max(-dt * 1.6, Math.min(dt * 1.6, tier - this.fine));
    const fine = this.fine;
    // size drawn relative to what the standard level draws on this display
    const { scale } = qualityUsed();
    const px = Math.sqrt(k.W * k.H / Math.min(w * h / (scale * scale), BUDGET));
    if (frame && frame !== this.lastFrame) this._upload(frame);
    if (!this.pic) return false;
    // the light the clip gives off
    if (!this.glowA) {
      this.glowA = k.target(32, 18);
      this.glowB = k.target(32, 18);
    }
    this._sheet();
    const cw = this.hist.W / 4, ch = this.hist.H / 4;
    k.pass(p.glow, { uSrc: this.pic, uPrev: this.glowA, uEase: this.snap ? 1 : 1 - Math.exp(-dt * 7), uLod: Math.max(0, Math.log2(this.pic.W / 32) + 0.5) }, this.glowB);
    [this.glowA, this.glowB] = [this.glowB, this.glowA];
    // recent frames, sixteen to a sheet, for the sets that lag behind
    this.histT += dt;
    let writes = this.snap ? 16 : 0;
    if (this.histT > 0.085) { this.histT %= 0.085; writes ||= 1; }
    for (let i = 0; i < writes; i++) {
      this.histN = (this.histN + 1) % 16;
      k.use(p.copy, { uSrc: this.pic, uLod: Math.max(0, Math.min(1.5, Math.log2(this.pic.W / cw) + 0.2)) }, this.hist);
      gl.viewport((this.histN % 4) * cw, Math.floor(this.histN / 4) * ch, cw, ch);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (writes && cw > 256) this._mips(this.hist);
    this.snap = false;

    const tg = this._targets(), view = w / h;
    this._build(aspect, view);
    const { P, scn } = this, cam = this._camera(view), prog = this.sets[scn.sky];
    const x = (this.time / 45) % RIGS.length, i = Math.floor(x), m = Math.max(0, (x - i - 0.6) / 0.4), q = m * m * (3 - 2 * m);
    const [A, B, C] = [0, 1, 2].map(c => RIGS[i][c].map((v, j) => v + (RIGS[(i + 1) % RIGS.length][c][j] - v) * q));
    const u = {
      uVP: cam.vp, uRot: cam.rot, uLens: cam.lens, uPic: [0, P.cy, P.hw, P.hh], uCurve: P.curve, uTime: this.time,
      uKicks: this.kicks, uBass: [this.bass, this.bassPitch], uLead: [this.pitch, this.pitchWas, this.tone, this.note], uNote: this.notePitch,
      uSnare: this.snare, uSnareN: this.snareN, uHat: [this.hat, this.hatN], uHigh: this.high, uDrop: this.drop,
      uColA: A, uColB: B, uColC: C, uTex: this.pic, uGlow: this.glowA, uHist: this.hist, uHistNow: this.histN,
      uFog: [0.00022, 0.0, 0.00055][scn.sky], uStyle: scn.sky, uRect: cam.rect,
      uPx: px, uSuper: Math.max(1, k.W * scale / w), uHistRow: ch, uWet: [2, 3, 5, 7][tier], uBias: Math.log2(px * 2 / tg.div),
    };
    const nBeam = this._beams();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.beamBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamData);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    scn.jets.forEach((j, n) => this.jetData.set([j[0], j[1] + 0.05, j[2], this.jet[n]], n * 4));

    const world = (target, flip) => {
      const e = { ...u, uFlip: flip, uEye: [cam.eye[0], cam.eye[1] * flip, cam.eye[2]], uRefl: flip > 0 ? tg.refl : this.glowA,
        uFine: flip > 0 ? fine : Math.min(1, fine), uCubic: flip > 0 ? Math.max(0, Math.min(1, fine - 1)) : 0,
        uRect: flip > 0 ? cam.rect : [-1, -1, -1, -1] };
      k.pass(prog.bg, e, target);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      k.use(prog.box, e, target);
      gl.bindVertexArray(this.boxVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.nBox);
      gl.bindVertexArray(k.h.vao);
      k.use(p.pic, e, target);
      gl.drawArrays(gl.TRIANGLES, 0, 192);
      // light in the air adds up
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      if (nBeam) {
        k.use(p.beam, e, target);
        gl.bindVertexArray(this.beamVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nBeam);
        gl.bindVertexArray(k.h.vao);
      }
      const parts = (kind, n, box) => {
        k.use(p.part, { ...e, uKind: kind, uBox: box, uJets: this.jetData, uCount: n }, target);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.ceil(n * (fine > 1.01 && flip > 0 ? 1.7 : fine > 0.01 ? 1 : 0.66)));
      };
      if (scn.sky === 0) parts(0, 1500, [1, 1, 1]);
      if (scn.sky === 2) parts(1, 2600, [P.W * 2, 13, P.D - 2]);
      else if (flip > 0) parts(2, 260, [P.W * 2, 13, P.D - 5]);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
    };
    world(this.msRefl || tg.refl, -1);
    if (this.msRefl) this._resolve(this.msRefl, tg.refl);
    this._mips(tg.refl);
    world(this.ms || tg.scene, 1);
    if (this.ms) this._resolve(this.ms, tg.scene);
    // haze: the picture's light smeared outwards from its centre
    const vp = [(cam.rect[0] + cam.rect[2]) / 2, (cam.rect[1] + cam.rect[3]) / 2];
    const taps = [7, 9, 13, 17][tier];
    k.pass(p.rays, { uSrc: tg.scene, uVP: vp, uStep: 0.07, uTaps: taps }, tg.r1);
    k.pass(p.rays, { uSrc: tg.r1, uVP: vp, uStep: 0.010, uTaps: taps }, tg.r2);
    k.pass(p.final, { uSrc: tg.scene, uRays: tg.r2, uColA: A, uHaze: [0.09, 0.03, 0.07][scn.sky] * 1.12, uFade: 1 }, null);
    k.blit(ctx, w, h);
    return true;
  }
}

export class MemeCycle {
  constructor() {
    this.name = 'Meme Cycle';
    this.memes = [];
    this.loading = null;  // set once the first draw decides SD vs HD
    this.error = null;
    this.idx = 0;
    this.unseen = [];     // memes still to come before any repeats
    this.beatPos = 0;     // beats elapsed within the current meme's dance
    this.k = 4;           // beats per loop for the current meme
    this.lastFrac = 0;
    this.sinceBeat = 999;
    this.newClip = false;
    this.lastDrawable = null;
    // wash buffers: a thumbnail of the frame, and a mid-size copy of that
    this.tiny = document.createElement('canvas');
    this.mid = document.createElement('canvas');
    this.venue = null;
    this.aspect = 4 / 3;
    // mild bloom (only real highlights and the frame's edge light glow) and
    // a touch of unsharp mask, since the picture is always being enlarged
    this.fx = this.flatFx = { bloom: 0.4, threshold: 0.5, knee: 0.3, vignette: 0.12, sharpen: 0.22 };
    this.venueFx = { bloom: 0.38, threshold: 0.72, knee: 0.25, vignette: 0.16, sharpen: 0.12 };
  }

  async _load(hd) {
    try {
      let entries;
      try {
        const res = await fetch('assets/memes/playlist.json');
        if (!res.ok) throw new Error(String(res.status));
        entries = await res.json();
      } catch {
        entries = [{ file: 'two-step.gif', beats: 32 }]; // playlist missing: signature meme only
      }
      // the first to arrive opens the show: let that be a different one each time
      for (let i = entries.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [entries[i], entries[j]] = [entries[j], entries[i]];
      }
      const one = async (e) => {
        let meme = null;
        if (hd && e.hd) {
          try {
            meme = await FramePack.load('assets/memes/' + e.hd);
          } catch (err) {
            console.warn(`HD pack for ${e.file} unavailable, using the GIF:`, err.message);
          }
        }
        if (!meme) {
          const gif = await loadGif('assets/memes/' + e.file);
          if (gif.frames.length < 2) throw new Error(`${e.file} has no animation (single frame) — skipped`);
          meme = new GifMeme(gif);
        }
        meme.beats = e.beats || 32;
        this.memes.push(meme); // playable as soon as it lands
        if (this.memes.length > 1) this.unseen.push(meme);
      };
      // HD packs load one after another (the show starts on the first);
      // GIFs are small and decode fully, so they go in parallel
      if (hd) {
        for (const e of entries) await one(e).catch((err) => console.warn('meme failed to load:', err.message));
      } else {
        const results = await Promise.allSettled(entries.map(one));
        const failed = results.filter((r) => r.status === 'rejected');
        if (failed.length) console.warn('some memes failed to load:', failed.map((f) => f.reason?.message));
      }
      if (!this.memes.length) throw new Error('no memes could be loaded');
    } catch (e) {
      this.error = e.message || String(e);
    }
  }

  /** Even number of beats per loop that best matches its natural speed. */
  _beatsPerLoop(meme, beatInterval) {
    let best = 2;
    let bestErr = Infinity;
    for (const k of [2, 4, 6, 8, 10, 12, 16, 20, 24, 32]) {
      const err = Math.abs(meme.duration - k * beatInterval);
      if (err < bestErr) {
        bestErr = err;
        best = k;
      }
    }
    return best;
  }

  /** Move on to a meme not seen yet; when all have been, start over. */
  _pickNext() {
    const old = this.memes[this.idx];
    if (!this.unseen.length) this.unseen = this.memes.filter((m) => m !== old);
    if (!this.unseen.length) return;
    const [m] = this.unseen.splice(Math.floor(Math.random() * this.unseen.length), 1);
    this.idx = this.memes.indexOf(m);
    this.beatPos = this.lastFrac = 0;
    this.sinceBeat = 999;
    this.newClip = true;
  }

  /** How long this visit lasts: about half of what other scenes get. */
  turn(audio) {
    const meme = this.memes[this.idx];
    if (!meme) return { beats: 16, seconds: 12 };
    const k = this._beatsPerLoop(meme, audio.beatInterval);
    const beats = Math.max(k, Math.floor(meme.beats / k) * k);
    // the clock only decides when no beat is found
    return { beats, seconds: audio.tempoLocked ? beats * audio.beatInterval + 3 : 16 };
  }

  /** Start loading; the first call decides SD vs HD from the scene size. */
  warm(w, h) {
    if (!this.loading) {
      const q = new URLSearchParams(window.location.search).get('memes');
      // packs are ~1 MB each and decoded a few frames at a time, so anything
      // bigger than a small window gets them. Judged by the display, not by
      // what the governor happens to render at when the show starts
      const hd = q ? q === 'hd' : Math.max(w, h) / qualityUsed().scale >= 1100;
      this.loading = this._load(hd);
    }
    if (this.venue === null) {
      const v = new Venue();
      this.venue = v.ok ? v : false;
      if (v.ok) {
        v.compile();
        this.fx = this.venueFx;
      }
    }
    if (this.cold) {
      this.cold = false;
      this.memes[this.idx]?.prime(0, 8);
    }
  }

  /** Off screen: drop decoded frames and everything big on the GPU. */
  release() {
    if (this.venue) this.venue.release();
    this.memes[this.idx]?.release();
    this._pickNext(); // warm() readies it before the next visit
    this.cold = true;
  }

  /** The WebGL presentation. False: no GPU, use the 2D card instead. */
  _drawVenue(args, frame, cur) {
    const { ctx, w, h } = args, v = this.venue;
    if (!v) return false;
    let shown = false;
    try {
      if (frame) {
        // the venue changes with the first frame of the new clip, not before
        if (this.newClip) v.cut();
        this.newClip = false;
        this.aspect = cur.w / cur.h;
      }
      shown = v.ready() && v.frame(args, frame, this.aspect);
    } catch (err) {
      console.warn('Meme Cycle: venue unavailable, using the flat layout:', err.message);
      v.release();
      this.venue = false;
      this.fx = this.flatFx;
      return false;
    }
    if (!shown) {
      const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.6);
      g.addColorStop(0, '#1a1430');
      g.addColorStop(1, '#05040c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    return true;
  }

  draw(args) {
    const { ctx, audio, w, h, u, dt, t } = args;
    this.warm(w, h);

    const meme = this.memes[this.idx];
    if (!meme) {
      ctx.fillStyle = '#020108';
      ctx.fillRect(0, 0, w, h);
      this._drawSpectrumSkyline(ctx, audio, w, h, t, u);
      ctx.textAlign = 'center';
      ctx.font = `${Math.round(18 * u)}px system-ui`;
      if (this.error) {
        ctx.fillStyle = '#ff5c7a';
        ctx.fillText(`Could not load memes: ${this.error}`, w / 2, h / 2);
      } else {
        ctx.fillStyle = '#889';
        ctx.fillText('Loading the crew…', w / 2, h / 2);
      }
      return;
    }

    // ---- beat bookkeeping: advance the dance ----
    if (audio.beat) {
      if (this.sinceBeat > 1.2) {
        // resuming after a gap: re-base so the dance continues from the
        // exact frame it free-ran/froze at (a beat means phase ~ 0)
        this.beatPos = this.lastFrac * this.k;
      } else {
        this.beatPos++;
      }
      this.sinceBeat = 0;
    }
    this.sinceBeat += dt;

    const cur = this.memes[this.idx];
    const phase = Math.min(1, audio.beatPhase);

    // ---- playback position; three states, never stutters ----
    const k = this._beatsPerLoop(cur, audio.beatInterval);
    if (k !== this.k) {
      // tempo shifted enough to change beats-per-loop: re-base the beat
      // position so the visible frame doesn't jump
      this.beatPos = this.lastFrac * k - phase;
      this.k = k;
    }
    if (this.sinceBeat < 1.2) {
      this.lastFrac = (((((this.beatPos % k) + k) % k) + phase) / k) % 1;
    } else if (audio.musicActive && audio.tempoLocked) {
      // no beat event lately but the tempo lock is holding: keep dancing
      this.lastFrac = (this.lastFrac + dt / (k * audio.beatInterval)) % 1;
    }
    // else: silence — lastFrac stays put, paused mid-step
    const frame = cur.frame(cur.indexAt(this.lastFrac)) || null;

    if (this.venue) this.venue._music(audio, dt);
    if (this._drawVenue(args, frame, cur)) return;

    // ---- no WebGL2: the flat layout ----
    // ---- backdrop: the frame's own colours, washed across the screen ----
    this._drawWash(ctx, frame, cur, w, h);
    this._drawSpectrumSkyline(ctx, audio, w, h, t, u);

    if (frame) {
      // ---- layout: as large as the screen allows, still, so that it can be seen ----
      const fit = Math.min((w * 0.9) / cur.w, (h * 0.84) / cur.h);
      const hear = audio.hear || {};
      const dw = cur.w * fit, dh = cur.h * fit;
      const cx = w / 2, cy = h / 2;
      const radius = Math.min(dw, dh) * 0.022;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // soft drop shadow (nested translucent outlines: a canvas shadowBlur
      // this large is very slow at 4K), so the picture sits above the wash
      ctx.fillStyle = 'rgba(0, 0, 0, 0.075)';
      for (let i = 1; i <= 7; i++) {
        const g = i * 5 * u;
        roundRectPath(ctx, -dw / 2 - g, -dh / 2 - g + 6 * u, dw + g * 2, dh + g * 2, radius + g);
        ctx.fill();
      }

      // the picture, corners rounded
      ctx.save();
      roundRectPath(ctx, -dw / 2, -dh / 2, dw, dh, radius);
      ctx.clip();
      ctx.drawImage(frame, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // edge light: a kick widens it, the melody's pitch colours it; the
      // Finisher's bloom turns this bright line into the glow around the frame
      const g = (1.2 + 5 * (hear.kickEnv || 0)) * u;
      roundRectPath(ctx, -dw / 2 - g, -dh / 2 - g, dw + g * 2, dh + g * 2, radius + g);
      ctx.strokeStyle = `hsl(${20 + 260 * (hear.pitch ?? 0.4)}, 90%, 62%)`;
      ctx.lineWidth = g * 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Full-screen ambient wash. The current frame is drawn into a 32 px
   * thumbnail (cover-fit), enlarged once to a mid-size buffer and again to
   * the screen: two rounds of bilinear filtering are a smooth, cheap blur.
   */
  _drawWash(ctx, frame, meme, w, h) {
    if (!frame) {
      ctx.fillStyle = '#020108';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const tw = 32;
    const th = Math.max(8, Math.round((tw * h) / w));
    if (this.tiny.width !== tw || this.tiny.height !== th) {
      this.tiny.width = tw;
      this.tiny.height = th;
      this.mid.width = tw * 8;
      this.mid.height = th * 8;
    }
    const tg = this.tiny.getContext('2d');
    // cover-fit, and ease toward the new frame so hard cuts in the meme
    // don't strobe the whole room
    const s = Math.max(tw / meme.w, th / meme.h);
    tg.globalAlpha = 0.35;
    tg.imageSmoothingEnabled = true;
    tg.drawImage(frame, (tw - meme.w * s) / 2, (th - meme.h * s) / 2, meme.w * s, meme.h * s);
    const mg = this.mid.getContext('2d');
    mg.imageSmoothingEnabled = true;
    mg.imageSmoothingQuality = 'high';
    mg.drawImage(this.tiny, 0, 0, this.mid.width, this.mid.height);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.6;
    const z = 1.12; // slightly overscanned
    ctx.drawImage(this.mid, (w - w * z) / 2, (h - h * z) / 2, w * z, h * z);
    ctx.restore();
    // darken toward the edges so the picture stays the brightest thing
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  _drawSpectrumSkyline(ctx, audio, w, h, t, u) {
    const bars = Math.round(Math.min(96, Math.max(48, w / 30)));
    const usable = Math.floor(audio.freq.length * 0.6);
    const barW = w / bars;
    const gap = Math.max(1, 2 * u);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bars; i++) {
      const bin = Math.floor(Math.pow(i / bars, 1.5) * usable);
      const v = Math.min(1, audio.freq[bin] / 255);
      const bh = v * h * 0.3;
      const g = ctx.createLinearGradient(0, h - bh, 0, h);
      g.addColorStop(0, `hsla(${(i * (384 / bars) + t * 30) % 360}, 85%, 55%, 0.05)`);
      g.addColorStop(1, `hsla(${(i * (384 / bars) + t * 30) % 360}, 85%, 50%, 0.3)`);
      ctx.fillStyle = g;
      ctx.fillRect(i * barW + gap / 2, h - bh, barW - gap, bh);
    }
    ctx.restore();
  }
}
