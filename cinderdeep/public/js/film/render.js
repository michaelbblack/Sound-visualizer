// THE TALE — draws any moment of a film (see script.js) onto a canvas. Every frame is a pure
// function of time, so it can be scrubbed, paused, or exported frame by frame.
// The scene is painted at low resolution and scaled up; text is drawn crisp on top.
import { cardOf } from '../story.js';
import { cardRows, PAL, ICONS } from '../ui/sprites.js';
import { crestRows } from '../crest.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const ss = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const back = (k) => { k = clamp(k); const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const R = Math.round, F = Math.floor, TAU = Math.PI * 2;
const hash = (n) => { let h = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
function prng(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; }
function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mix(a, b, k) { const p = hex(a), q = hex(b); return `#${p.map((v, i) => R(lerp(v, q[i], k)).toString(16).padStart(2, '0')).join('')}`; }

const INK = '#140b1f';
const BIOME = [
  { wall: '#3a2160', dark: '#1d0e33', hi: '#553285', ground: '#4b2d73', amb: [128, 104, 178], glow: '#ff9a3f', mote: '#ffb23f' },
  { wall: '#1b4f52', dark: '#0b2429', hi: '#2f7a72', ground: '#28655d', amb: [98, 152, 154], glow: '#6ff0c8', mote: '#8af0c4' },
  { wall: '#4a3f5c', dark: '#1f182b', hi: '#75678a', ground: '#6b5d7c', amb: [136, 122, 158], glow: '#ffd98a', mote: '#cfc6db' },
  { wall: '#5a2129', dark: '#250b14', hi: '#8a3830', ground: '#6e2f2c', amb: [142, 74, 74], glow: '#ff7a2f', mote: '#ff7a2f' },
  { wall: '#2c3f7c', dark: '#111a40', hi: '#4a66b0', ground: '#42589a', amb: [104, 120, 178], glow: '#a9d4ff', mote: '#dfe6f2' },
];

/* ------------------------------------------------------------------ painters */

function blob(g, cx, cy, rx, ry, col) {
  g.fillStyle = col;
  for (let y = -ry; y <= ry; y++) { const w = R(rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2))); if (w) g.fillRect(R(cx) - w, R(cy) + y, w * 2, 1); }
}
const box = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(R(x), R(y), R(w), R(h)); };

function spriteOf(rows, colors) {
  const w = rows[0].length, h = rows.length, [c, g] = mk(w, h), px = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = rows[y][x]; if (k === '.') continue;
    const col = colors[k] || PAL[k] || '#ff00ff'; g.fillStyle = col; g.fillRect(x, y, 1, 1); px.push([x, y, col]);
  }
  const tint = (col) => { const [q, gg] = mk(w, h); gg.drawImage(c, 0, 0); gg.globalCompositeOperation = 'source-in'; gg.fillStyle = col; gg.fillRect(0, 0, w, h); return q; };
  return { c, w, h, px, white: tint('#fffaf0'), dark: tint('#0c0614'), ink: tint(INK) };
}

const FARW = 384, MIDW = 640;
function paintBiome(b, H, gy) {
  const P = BIOME[b], r = prng(101 + b * 77), lights = [];
  const [far, f] = mk(FARW, gy), [mid, m] = mk(MIDW, gy), [gnd, d] = mk(256, H - gy);
  // back wall
  box(f, 0, 0, FARW, gy, P.dark);
  if (b === 1 || b === 3) {
    for (let i = 0; i < 90; i++) { const x = F(r() * FARW), y = r() * gy, q = 8 + r() * 26; for (const o of [-FARW, 0, FARW]) blob(f, x + o, y, R(q), R(q * 0.6), mix(P.dark, P.wall, 0.15 + r() * 0.35)); }
  } else {
    const bh = b === 2 ? 14 : 10, bw = b === 2 ? 32 : 24;
    for (let y = 0, k = 0; y < gy; y += bh, k++) for (let x = -bw; x < FARW + bw; x += bw) {
      const o = k % 2 ? bw / 2 : 0, q = 0.18 + hash(((x + FARW) % FARW) * 31 + k * 977 + b) * 0.3;
      box(f, x + o, y, bw - 1, bh - 1, mix(P.dark, P.wall, q));
      if (hash(x * 7 + k * 13) > 0.75) box(f, x + o, y, bw - 1, 1, mix(P.dark, P.hi, 0.4));
    }
  }
  const col = (x, w) => { box(m, x, 0, w, gy, P.dark); box(m, x + 2, 0, w - 4, gy, P.wall); box(m, x + 3, 0, 3, gy, P.hi); box(m, x + w - 7, 0, 4, gy, mix(P.wall, P.dark, 0.5)); box(m, x - 3, gy - 9, w + 6, 9, P.dark); box(m, x - 2, gy - 8, w + 4, 7, P.wall); box(m, x - 2, gy - 8, w + 4, 1, P.hi); for (let y = 14; y < gy - 14; y += 17) box(m, x + 2, y, w - 4, 1, P.dark); };
  const flame = (x, y, rad = 62, c = P.glow) => lights.push({ x, y, r: rad, c });
  if (b === 0) {
    for (let i = 0; i < 4; i++) {
      const x = i * 160 + 10; col(x, 22);
      // niche with a standing coffin
      const nx = x + 78; blob(m, nx, gy - 62, 23, 20, '#0d0618'); box(m, nx - 23, gy - 62, 46, 62, '#0d0618');
      const cc = i % 2 ? '#55301a' : '#6a4a86'; box(m, nx - 13, gy - 54, 26, 54, INK); box(m, nx - 11, gy - 52, 22, 52, cc); box(m, nx - 1, gy - 46, 3, 24, '#c98a12'); box(m, nx - 6, gy - 39, 13, 3, '#c98a12');
      box(m, x + 7, gy - 74, 8, 3, INK); box(m, x + 9, gy - 71, 4, 10, '#55301a'); flame(x + 11, gy - 78, 74, '#ff9a3f');
      for (let k = 0; k < 4; k++) { const cx = nx + 34 + k * 5, h = 4 + F(r() * 9); box(m, cx, gy - h, 3, h, '#f3e9d2'); if (k % 2) flame(cx + 1, gy - h - 3, 26, '#ffb23f'); }
    }
  } else if (b === 1) {
    for (let i = 0; i < 26; i++) { const x = r() * MIDW, w = 5 + r() * 13, h = 18 + r() * gy * 0.38; for (let y = 0; y < h; y++) { const q = w * (1 - y / h); box(m, x - q, y, q * 2, 1, P.dark); box(m, x - q + 1, y, Math.max(0, q), 1, P.wall); } }
    for (let i = 0; i < 9; i++) {
      const x = 30 + i * 70 + r() * 20, h = 22 + r() * 66, cr = R(13 + h * 0.24), c2 = i % 3 === 1 ? '#8b55c9' : '#2fae8f';
      box(m, x - 4, gy - h, 8, h, INK); box(m, x - 3, gy - h, 6, h, '#b9d8c0'); box(m, x + 1, gy - h, 2, h, '#6f9f8f');
      blob(m, x, gy - h, cr + 1, R(cr * 0.62), INK); blob(m, x, gy - h, cr, R(cr * 0.55), c2); blob(m, x - cr * 0.3, gy - h - cr * 0.2, R(cr * 0.35), 2, mix(c2, '#ffffff', 0.45)); box(m, x - cr, gy - h + 3, cr * 2, cr, P.dark); m.clearRect(R(x - cr - 1), R(gy - h + 4), R(cr - 3), cr); m.clearRect(R(x + 4), R(gy - h + 4), cr, cr);
      flame(x, gy - h + 5, 46 + cr, i % 3 === 1 ? '#c7a2f2' : '#6ff0c8');
    }
    for (let i = 0; i < 22; i++) { const x = r() * MIDW, h = 20 + r() * 70; for (let y = 0; y < h; y += 2) box(m, x + Math.sin(y * 0.12 + i) * 3, y, 2, 2, y % 8 ? '#17614f' : '#2fae8f'); }
  } else if (b === 2) {
    for (let i = 0; i < 5; i++) { // a ribcage the size of a church
      const x = i * 128 + 24; for (let y = 8; y < gy; y++) { const k = (y - 8) / (gy - 8), q = Math.sin(k * Math.PI * 0.86) * 46; const w = 9 - k * 4; box(m, x + q - 1, y, w + 2, 1, INK); box(m, x + q, y, w, 1, '#cfc0a4'); box(m, x + q, y, 2, 1, '#f3e9d2'); box(m, x + q + w - 2, y, 2, 1, '#86779a'); }
    }
    box(m, 0, 4, MIDW, 13, INK); for (let x = 0; x < MIDW; x += 20) { box(m, x + 1, 3, 17, 12, '#b7a88f'); box(m, x + 1, 3, 17, 3, '#f3e9d2'); }
    const sk = spriteOf(ICONS.skull.map((q) => q.replace(/k/g, 'k')), {}); for (let i = 0; i < 42; i++) { const p = F(r() * 5), x = p * 128 + 86 + r() * 38, s = r() > 0.8 ? 2 : 1; m.drawImage(sk.c, R(x), R(gy - 7 * s - r() * r() * 22), 7 * s, 7 * s); }
    for (let i = 0; i < 5; i++) flame(i * 128 + 105, gy - 24, 62, '#ffd98a');
    for (let i = 0; i < 8; i++) { const x = 50 + r() * MIDW * 0.9, h = 40 + r() * 60; for (let y = 16; y < h; y += 6) { box(m, x, y, 3, 5, INK); box(m, x + 1, y + 1, 1, 3, '#86779a'); } }
  } else if (b === 3) {
    for (let i = 0; i < 4; i++) {
      const x = i * 160 + 20; col(x, 30);
      const lx = x + 92; box(m, lx - 15, 0, 30, gy, INK); box(m, lx - 11, 0, 22, gy, '#9c1834'); box(m, lx - 8, 0, 16, gy, '#ff7a2f'); box(m, lx - 3, 0, 6, gy, '#ffd34a');
      for (let y = 0; y < gy; y += 60) flame(lx, y + 20, 66, '#ff7a2f');
      box(m, x + 40, gy - 78, 30, 6, INK); box(m, x + 114, gy - 104, 44, 7, INK); box(m, x + 114, gy - 103, 44, 2, P.hi);
      blob(m, x + 132, gy - 60, 21, 21, INK); blob(m, x + 132, gy - 60, 17, 17, '#7d5a3a'); blob(m, x + 132, gy - 60, 6, 6, INK); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; box(m, x + 130 + Math.cos(a) * 21, gy - 62 + Math.sin(a) * 21, 5, 5, '#7d5a3a'); }
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const x = i * 160 + 16; col(x, 24);
      const wx = x + 88; blob(m, wx, gy - 118, 21, 24, INK); box(m, wx - 21, gy - 118, 42, 62, INK); blob(m, wx, gy - 118, 17, 20, '#6b93e0'); box(m, wx - 17, gy - 118, 34, 58, '#6b93e0'); blob(m, wx + 3, gy - 114, 9, 9, '#dfe6f2'); box(m, wx - 1, gy - 140, 2, 82, INK); box(m, wx - 18, gy - 96, 36, 2, INK);
      flame(wx, gy - 96, 78, '#a9d4ff'); lights.push({ x: wx, y: gy - 100, shaft: true });
      for (let k = 0; k < 5; k++) box(m, x + 34 + k * 7, gy - 5 - k * 5, 60, 5 + k * 5, k % 2 ? mix(P.wall, P.dark, 0.5) : mix(P.wall, P.dark, 0.3));
    }
  }
  // the vault above, falling into darkness
  const vg = f.createLinearGradient(0, 0, 0, gy); vg.addColorStop(0, 'rgba(8,3,14,.92)'); vg.addColorStop(0.45, 'rgba(8,3,14,.25)'); vg.addColorStop(1, 'rgba(8,3,14,0)'); f.fillStyle = vg; f.fillRect(0, 0, FARW, gy);
  // floor
  const gh = H - gy; box(d, 0, 0, 256, gh, INK);
  for (let y = 0, k = 0; y < gh; y += 12, k++) for (let x = -32; x < 288; x += 32) { const o = k % 2 ? 16 : 0, dk = clamp(y / Math.min(gh, 84)); const c0 = mix(P.ground, P.dark, hash(((x + o + 256) % 256) * 3 + k * 71) * 0.35); box(d, x + o, y, 31, 11, mix(c0, INK, dk)); if (y === 0) box(d, x + o, 0, 31, 2, P.hi); }
  return { far, mid, gnd, lights, P };
}

function paintOutside(H, gy) {
  const r = prng(4242), W = 720;
  const make = (h, pts, colr, hi) => { const [c, g] = mk(W, gy); for (let x = 0; x < W; x++) { let y = 0; for (const [a, fq, ph] of pts) y += Math.abs(Math.sin((x / W) * Math.PI * fq + ph)) * a; y = R(gy - h - y); box(g, x, y, 1, gy - y, colr); if (hash(x * 3 + h) > 0.4) box(g, x, y, 1, 2 + F(hash(x) * 5), hi); } return c; };
  const night = [make(46, [[46, 5, 0], [16, 13, 1], [5, 41, 2]], '#2b1a4d', '#4a2f7a'), make(18, [[30, 7, 2], [10, 19, 0], [4, 55, 1]], '#1a0f30', '#33205a')];
  const dawn = [make(46, [[46, 5, 0], [16, 13, 1], [5, 41, 2]], '#a04a68', '#ffc08a'), make(18, [[30, 7, 2], [10, 19, 0], [4, 55, 1]], '#5b2552', '#c4617a')];
  // the mouth of the deep: a skull of rock (opening on its left side)
  const cw = 250, [cave, c] = mk(cw, H);
  for (let y = 0; y < gy; y++) { const k = y / gy, e = 34 + Math.sin(y * 0.09) * 6 + Math.sin(y * 0.31) * 3 + (1 - k) ** 2 * 92; box(c, e, y, cw - e, 1, INK); box(c, e + 3, y, cw - e - 3, 1, '#2f1c4e'); box(c, e + 3, y, 5 + hash(y) * 8, 1, '#553285'); }
  for (let i = 0; i < 90; i++) { const x = 90 + r() * 150, y = r() * gy; box(c, x, y, 4 + r() * 18, 2, r() > 0.5 ? '#3a2160' : '#1d0e33'); }
  blob(c, 118, gy - 34, 50, 44, INK); box(c, 68, gy - 34, 100, 34, INK); blob(c, 118, gy - 32, 45, 38, '#07030c'); box(c, 73, gy - 32, 90, 32, '#07030c');
  for (let i = 0; i < 7; i++) for (let y = 0; y < 15 - Math.abs(3 - i); y++) { const w = 5 - y / 3; box(c, 82 + i * 12 - w, gy - 71 + Math.abs(3 - i) * 4 + y, w * 2, 1, y < 12 ? '#e8dcc0' : '#fffaf0'); }
  blob(c, 92, gy - 104, 15, 12, INK); blob(c, 92, gy - 104, 12, 9, '#07030c'); blob(c, 148, gy - 104, 15, 12, INK); blob(c, 148, gy - 104, 12, 9, '#07030c');
  box(c, 34, gy, cw, H - gy, 'rgba(0,0,0,0)');
  const floor = (a, b2, t) => { const [q, g] = mk(256, H - gy); box(g, 0, 0, 256, H - gy, a); for (let x = 0; x < 256; x++) { box(g, x, 0, 1, 2 + F(hash(x * 5) * 4), t); } for (let i = 0; i < 90; i++) box(g, r() * 256, 7 + r() * r() * (H - gy), 5 + r() * 16, 2, b2); return q; };
  return { night, dawn, cave, W, cw, gN: floor('#1a0f30', '#2b1a4d', '#4a2f7a'), gD: floor('#4a1f3f', '#7a3350', '#ffb27a') };
}

const lightCache = new Map();
function lightSprite(col, rad) {
  rad = Math.max(8, R(rad / 8) * 8);
  const k = col + rad; if (lightCache.has(k)) return lightCache.get(k);
  const n = rad * 2, [c, g] = mk(n, n), im = g.createImageData(n, n), p = hex(col), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 1 - Math.hypot(x - rad + 0.5, y - rad + 0.5) / rad; if (v <= 0) continue;
    v = v * v * 0.55 + v * 0.45; const L = 7; v = Math.min(1, F(v * L + B[(y % 4) * 4 + (x % 4)] / 16) / L); // banded + dithered
    const i = (y * n + x) * 4; im.data[i] = p[0]; im.data[i + 1] = p[1]; im.data[i + 2] = p[2]; im.data[i + 3] = v * 255;
  }
  g.putImageData(im, 0, 0); lightCache.set(k, c); return c;
}

/* ------------------------------------------------------------------ renderer */

export function createFilmRenderer(film, out, { shake = true, flash = true, scan = true } = {}) {
  const o = out.getContext('2d');
  let W, H, gy, S, scene, g, lm, l, biomes, outside, scanC, portrait;
  const sprites = new Map();
  const spr = (id) => { if (!sprites.has(id)) { const c = cardRows(cardOf(id)); sprites.set(id, spriteOf(c.rows, c.colors)); } return sprites.get(id); };
  const heart = spriteOf(ICONS.heart, {}), flameS = spriteOf(ICONS.flame, {});
  const cr = crestRows(film.crest || {}), crest = spriteOf(cr.rows, cr.colors);
  const cloak = film.crest?.field?.c1 || '#e2334d';
  const cloakD = mix(cloak, INK, 0.45), cloakL = mix(cloak, '#ffffff', 0.35);
  const [hc, hg] = mk(72, 72), [hk, hkg] = mk(72, 72);
  const texts = [];
  let view = { x: 0, y: 0, z: 1 }, cam = 0;

  function resize() {
    portrait = out.height > out.width;
    const s = Math.max(1, R(Math.min(out.width / (portrait ? 270 : 480), out.height / (portrait ? 420 : 250))));
    S = s; W = Math.ceil(out.width / s); H = Math.ceil(out.height / s); gy = R(H * (portrait ? 0.6 : 0.7));
    [scene, g] = mk(W, H); [lm, l] = mk(W, H);
    biomes = []; outside = null;
    [scanC] = mk(4, Math.max(2, s)); const q = scanC.getContext('2d'); q.fillStyle = 'rgba(10,4,18,.2)'; q.fillRect(0, Math.max(1, s - Math.max(1, R(s / 3))), 4, s);
    scanC = o.createPattern(scanC, 'repeat');
  }
  const biome = (b) => biomes[b] || (biomes[b] = paintBiome(b, H, gy));
  const out2 = () => outside || (outside = paintOutside(H, gy));

  /* lookups */
  const last = (list, t) => { let r = list[0]; for (const e of list) { if (e.t > t) break; r = e; } return r; };
  const segAt = (t) => { const a = film.segs; let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].t0 <= t) lo = m; else hi = m - 1; } return a[lo]; };
  const rawX = (t) => { const s = segAt(t); const k = clamp((t - s.t0) / Math.max(0.001, s.t1 - s.t0)); return lerp(s.x0, s.x1, s.pose === 'leap' || s.pose === 'cut' ? 1 - (1 - k) ** 2 : k); };
  const wipeAt = (t) => film.wipes.find((w) => Math.abs(t - w.t) < 0.34);
  function camAt(t) { // the hero's path, smoothed, never across a cut
    let lo = -1e9, hi = 1e9; for (const w of film.wipes) { if (w.t <= t) lo = Math.max(lo, w.t); else { hi = Math.min(hi, w.t - 0.001); break; } }
    let sum = 0; const N = 13; for (let i = 0; i < N; i++) sum += rawX(clamp(t + (i / (N - 1) - 0.4) * 1.1, Math.max(lo, film.intro), hi));
    let sh = portrait ? 26 : 52; // make room for a crowd
    for (const e of film.encs) if (e.act === 'flee' && t > e.t0 && t < e.t1) sh += (portrait ? 84 : 52) * ss(e.ta - 0.3, e.ta + 0.3, t) * (1 - ss(e.th, e.th + 0.5, t));
    return sum / N + sh;
  }

  /* text: queued, drawn at output resolution */
  const T = (txt, x, y, size, col, q = {}) => { if (txt) texts.push({ txt, x, y, size, col, ...q }); };
  function flush() {
    for (const q of texts) {
      let { x, y } = q; let size = q.size * S;
      if (q.world) { x = (x - cam - view.x) * view.z; y = (y - view.y) * view.z; size *= 1 + (view.z - 1) * 0.5; if (x < -80 || x > W + 80) continue; }
      o.save(); o.translate(R(x * S), R(y * S)); if (q.rot) o.rotate(q.rot); if (q.sc) o.scale(q.sc, q.sc);
      o.globalAlpha = q.a ?? 1; o.font = `${R(size)}px "Jersey 15", monospace`; o.textAlign = q.align || 'center'; o.textBaseline = 'middle';
      if (q.ls && 'letterSpacing' in o) o.letterSpacing = `${q.ls * S}px`;
      const d = Math.max(1, R(size / 13)); o.fillStyle = INK; for (const [a, b] of [[-d, 0], [d, 0], [0, -d], [0, d], [0, d * 2.4]]) o.fillText(q.txt, a, b);
      if (q.fringe) { o.globalCompositeOperation = 'lighter'; o.fillStyle = 'rgba(31,181,168,.6)'; o.fillText(q.txt, d, 0); o.globalCompositeOperation = 'source-over'; }
      o.fillStyle = q.col; o.fillText(q.txt, 0, 0); o.restore();
    }
    texts.length = 0;
  }
  function fit(txt, size, max) { o.font = `${size}px "Jersey 15", monospace`; const w = o.measureText(txt).width; return w > max ? size * max / w : size; }
  function wrap(txt, size, max) { o.font = `${size}px "Jersey 15", monospace`; const r = []; let q = ''; for (const w of txt.split(' ')) { if (q && o.measureText(q + ' ' + w).width > max) { r.push(q); q = w; } else q = q ? q + ' ' + w : w; } if (q) r.push(q); return r; }

  /* lights */
  const lightAt = (x, y, rad, col, a = 1) => { if (x + rad < 0 || x - rad > W) return; const s = lightSprite(col, rad); l.globalAlpha = a; l.drawImage(s, R(x - s.width / 2), R(y - s.height / 2)); };
  const glow = (x, y, rad, col, a) => { const s = lightSprite(col, rad); g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.drawImage(s, R(x - s.width / 2), R(y - s.height / 2)); g.restore(); };
  function fire(x, y, t, s = 1, cols = ['#9c1834', '#ff7a2f', '#ffb23f', '#ffd34a']) {
    for (let i = 0; i < 11; i++) { const k = (t * 1.7 + hash(i * 17 + R(s * 3))) % 1; const q = Math.max(1, R((1 - k) * 4 * s)); box(g, x + (hash(i * 31) - 0.5) * 7 * s + Math.sin(t * 9 + i) * k * 2 * s - q / 2, y - k * 13 * s - q / 2, q, q, cols[Math.min(3, F((1 - k) * 4))]); }
  }

  /* the hero: hood, cloak, lantern, and whatever the run put in their hand */
  function hero(t, x, y, pose, ph, face, wid, nerve, q = {}) {
    const c = hg; c.clearRect(0, 0, 72, 72); c.save(); c.translate(30, 64);
    const P = (a, b, w, h, col) => { c.fillStyle = col; c.fillRect(R(a), R(b), w, h); };
    const run = pose === 'run' || pose === 'walk', rate = pose === 'walk' ? 7 : 15, st = t * rate;
    const kneel = pose === 'kneel', sit = pose === 'sit';
    let bob = run ? -Math.abs(Math.sin(st)) * 2 : Math.sin(t * 3) * 0.6, lean = run ? 2 : 0;
    if (kneel) { bob = 5; lean = 2; } if (sit) { bob = 6; lean = 0; } if (pose === 'land') bob = 4; if (pose === 'hurt') lean = -3; if (pose === 'guard') { bob += 1; lean = 1; } if (pose === 'swing' || pose === 'cut' || pose === 'punch') lean = 3; if (pose === 'leap') lean = 2; if (pose === 'scared') lean = -2;
    // cloak behind
    const fl = run ? 1 : pose === 'leap' || pose === 'fall' ? 1.3 : q.wind || 0.25;
    for (let i = 0; i < 13; i++) { const k = i / 12, off = -(k * k * 8 * fl) + Math.sin(t * (run ? 14 : 4) - i * 0.6) * k * (1.2 + fl); const up = (pose === 'fall' || pose === 'leap') ? -k * 5 : 0; P(-7 + off + lean * (1 - k), -15 + bob + i + up, 7 + F(k * 3), 1, i > 10 ? cloakD : i % 5 === 4 ? cloakD : cloak); }
    // legs
    if (sit) { P(-2, -5, 9, 3, '#33205a'); P(6, -4, 3, 4, '#55301a'); }
    else if (kneel) { P(-5, -4, 5, 4, '#33205a'); P(2, -6, 4, 6, '#33205a'); P(2, -1, 5, 1, '#55301a'); }
    else if (pose === 'leap' || pose === 'fall') { P(-4, -6, 3, 4, '#33205a'); P(2, -7, 3, 4, '#33205a'); P(-5, -3, 4, 2, '#55301a'); P(3, -4, 4, 2, '#55301a'); }
    else { const a = run ? Math.sin(st) * 5 : pose === 'guard' || pose === 'swing' || pose === 'cut' ? 4 : 1.5, la = run ? Math.max(0, Math.cos(st)) * 3 : 0, lb = run ? Math.max(0, -Math.cos(st)) * 3 : 0; P(-2 - a, -6 - la, 3, 5, '#33205a'); P(-2 - a, -2 - la, 4, 2, '#55301a'); P(a - 0.5, -6 - lb, 3, 5, '#33205a'); P(a - 0.5, -2 - lb, 4, 2, '#55301a'); }
    // body
    P(-4 + lean * 0.5, -14 + bob, 8, 9, '#5d4479'); P(-4 + lean * 0.5, -14 + bob, 3, 9, cloak); P(-4 + lean * 0.5, -8 + bob, 8, 2, '#8a5530'); P(1 + lean * 0.5, -8 + bob, 2, 2, '#ffd34a');
    // hood
    const hx = lean, hy = -23 + bob; P(hx - 5, hy + 1, 10, 9, cloak); P(hx - 4, hy, 8, 1, cloak); P(hx - 6, hy + 4, 2, 6, cloakD); P(hx - 4, hy + 1, 6, 1, cloakL); P(hx - 1, hy + 3, 6, 6, '#0b0512');
    const blink = (t % 3.7) < 0.12 || q.blink; const ec = q.eye || '#ffd34a'; if (!blink) { P(hx + 1, hy + 5, 1, pose === 'scared' ? 3 : 2, ec); P(hx + 4, hy + 5, 1, pose === 'scared' ? 3 : 2, ec); }
    c.restore();
    hkg.clearRect(0, 0, 72, 72); hkg.globalCompositeOperation = 'source-over'; hkg.drawImage(hc, 0, 0); hkg.globalCompositeOperation = 'source-in'; hkg.fillStyle = q.flash ? '#fffaf0' : INK; hkg.fillRect(0, 0, 72, 72);
    const sc = 2, body = () => { const dx = -30 * sc, dy = -64 * sc; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(hk, dx + a * sc, dy + b * sc, 144, 144); g.drawImage(q.flash ? hk : hc, dx, dy, 144, 144); };
    // weapon arm
    let ang = 0.5, ax = 6, ay = -9; const k = clamp(ph);
    if (run) { ang = 1.25 + Math.sin(st) * 0.1; ax = 3; ay = -8; } else if (pose === 'guard') { ang = -0.25 + Math.sin(t * 5) * 0.05; ax = 7; ay = -10; } else if (pose === 'swing' || pose === 'cut') { const s = 1 - (1 - clamp(k * 2.4)) ** 3; ang = lerp(-1.9, 1.5, s); ax = lerp(-2, 10, s); ay = lerp(-16, -8, s); } else if (pose === 'leap') { ang = -2.1; ax = -3; ay = -18; } else if (pose === 'raise') { ang = -0.78; ax = 5; ay = lerp(-10, -20, back(k * 2)); } else if (pose === 'kneel') { ang = 2.36; ax = 9; ay = -15; } else if (pose === 'cool') { ang = 1.9; ax = 6; ay = -8; } else if (pose === 'sit') { ang = 1.35; ax = 8; ay = -5; } else if (pose === 'hurt') { ang = -0.9; ax = 4; ay = -12; }
    if (q.lift) { ang = lerp(1.9, -0.78, back(q.lift)); ay = lerp(-8, -23, q.lift); }
    g.save(); g.translate(R(x), R(y)); if (face < 0) g.scale(-1, 1);
    // lantern in the back hand: burns higher the more nerve there is
    const lx = run ? -11 + Math.sin(st) * 3 : kneel || sit ? -14 : -12, ly = (kneel ? -9 : sit ? -8 : -17) + bob;
    const w = wid && !sit ? spr(wid) : null, arm = () => {
      if (pose === 'punch') { const s = Math.sin(clamp(k * 1.6) * Math.PI); box(g, 6, -22, 10 + s * 20, 6, INK); box(g, 6, -20, 8 + s * 20, 3, cloak); box(g, 12 + s * 20, -24, 9, 9, INK); box(g, 14 + s * 20, -22, 6, 6, '#f3e9d2'); return; }
      if (pose === 'drink') { box(g, 4, -30, 9, 5, INK); box(g, 5, -29, 7, 3, cloak); return; }
      box(g, Math.min(4, ax * sc) - 1, ay * sc - 2, Math.abs(ax * sc - 4) + 5, 6, INK); box(g, Math.min(4, ax * sc), ay * sc - 1, Math.abs(ax * sc - 4) + 3, 4, cloakD);
      if (w) { g.save(); g.translate(ax * sc, ay * sc); g.rotate(ang); g.drawImage(w.c, -3 * sc, -(w.h - 3) * sc, w.w * sc, w.h * sc); g.restore(); }
      box(g, ax * sc - 3, ay * sc - 3, 7, 7, INK); box(g, ax * sc - 2, ay * sc - 2, 5, 5, '#f3e9d2');
    };
    if (kneel || pose === 'raise' || pose === 'leap') arm(); body(); if (!(kneel || pose === 'raise' || pose === 'leap')) arm();
    if (!q.noLamp) { box(g, lx * sc - 1, ly - 8 + 6, 2, 4, INK); box(g, lx * sc - 5, ly + 2, 10, 12, INK); box(g, lx * sc - 3, ly + 4, 6, 8, '#c98a12'); box(g, lx * sc - 2, ly + 5, 4, 6, '#ffd34a'); }
    g.restore();
    const wx = x + face * lx * sc, wy = y + ly + 6;
    return { lx: wx, ly: wy, r: 78 + Math.min(12, nerve) * 6 };
  }
  function lamp(t, L, nerve) { // lantern flame grows with nerve
    if (nerve > 1) fire(L.lx, L.ly - 4, t, 0.4 + Math.min(12, nerve) * 0.11);
    glow(L.lx, L.ly, 20 + nerve * 2, '#ff7a2f', 0.3);
  }

  function slashArc(x, y, k, rad, face = 1, col = '#fffaf0') {
    if (k <= 0 || k >= 1) return; g.save(); g.translate(R(x), R(y)); g.scale(face, 1);
    const a0 = lerp(-2.2, 0.4, clamp(k * 1.6 - 0.3)), a1 = lerp(-2.0, 1.1, clamp(k * 2.4));
    for (let a = a0; a < a1; a += 0.035) { const q = (a - a0) / (a1 - a0 + 0.01), th = Math.sin(q * Math.PI) * rad * 0.24 * (1 - k * 0.6); for (let d = 0; d < th; d += 2) box(g, Math.cos(a) * (rad - d), Math.sin(a) * (rad - d), 3, 3, d < th * 0.4 ? col : d < th * 0.75 ? '#ffd34a' : '#ff7a2f'); }
    g.restore();
  }
  function shatter(s, x, y, sc, dt, seed, steel, big) { // the sprite, blown into its own pixels
    const life = big ? 1.7 : 0.95; if (dt < 0 || dt > life) return;
    const step = s.px.length * sc > 700 && !big ? 2 : 1;
    for (let i = 0; i < s.px.length; i += step) {
      const [px, py, col] = s.px[i], h1 = hash(seed + i * 3), h2 = hash(seed + i * 7 + 1);
      const bx = (s.w - 1 - px - s.w / 2) * sc, by = (py - s.h) * sc, v = big ? 1.7 : 1;
      const vx = (h1 * 150 + 30 + bx * 1.2) * v, vy = (-h2 * 190 - 40) * v * (steel ? 1 : 0.75);
      let nx = bx + vx * dt, ny = by + vy * dt + 330 * dt * dt; if (ny > -1) { ny = -1; nx = bx + vx * Math.min(dt, 0.75); }
      const z = Math.max(1, R(sc * clamp((life - dt) / (life * 0.5)))); box(g, x + nx, y + ny - z, z, z, dt < 0.06 ? '#fffaf0' : col);
    }
  }
  const scaleOf = (c, boss) => c.type !== 'monster' ? 2 : boss ? (c.rank >= 13 ? 7 : 6) : c.rank > 12 ? 5 : c.rank > 10 ? 4 : c.rank > 6 ? 3 : 2;

  function badge(c, x, y, a = 1) { T(String(c.rank), x, y, 12, c.type === 'monster' ? '#ff6b81' : c.type === 'weapon' ? '#ffb23f' : '#6ff0c8', { world: true, a }); }
  function monster(t, e, x, y, id, sc, { seedT = 0, rise = 1, dark = 0, white = false, sx = 1, sy = 1 } = {}) {
    const s = spr(id), b = Math.sin(t * 6 + seedT) * 0.05, w = R(s.w * sc * (sx - b)), h = R(s.h * sc * (sy + b) * rise);
    g.save(); g.translate(R(x), R(y)); g.scale(-1, 1); g.drawImage(white ? s.white : s.c, -R(w / 2), -h, w, h); if (dark) { g.globalAlpha = dark; g.drawImage(s.dark, -R(w / 2), -h, w, h); } g.restore();
  }
  function eyes(x, y, t, big, a, seed = 0) { if (((t + seed) % 2.3) < 0.1) return; const q = big ? 5 : 2; g.globalAlpha = a; box(g, x - q * 2.4, y, q * 1.6, q, '#ffd34a'); box(g, x + q, y, q * 1.6, q, '#ffd34a'); g.globalAlpha = 1; }

  function encounter(t, e, sx, hx) {
    const x = e.x - cam, y = gy;
    if (x < -260 || x > W + 260) return;
    if (e.act === 'camp') { box(g, x - 13, y - 5, 26, 5, INK); box(g, x - 11, y - 4, 22, 3, '#8a5530'); box(g, x - 6, y - 7, 14, 3, '#55301a'); if (t > e.ta - 0.1) { fire(x, y - 6, t, 1.5); glow(x, y - 12, 46, '#ff7a2f', 0.35); for (let i = 0; i < 5; i++) eyes(x + 50 + hash(i) * 150, y - 24 - hash(i + 9) * 60, t, false, ss(e.ta + 1 + i * 0.5, e.ta + 1.6 + i * 0.5, t) * (1 - ss(e.t1 - 0.6, e.t1, t)), i); } return; }
    if (e.act === 'flee') {
      const n = e.cards.length;
      e.cards.forEach((id, i) => {
        const c = cardOf(id), at = e.ta + 0.25 + i * e.reveal, sc = c.type === 'monster' ? scaleOf(c) + (e.slow ? 1 : 0) : 2;
        let px = x + i * (portrait ? 34 : 50), py = y; const k = ss(at, at + 0.22, t);
        if (t > e.th) px -= (t - e.th) * 190 * (c.type === 'monster' ? 1 : 0) - i * 6; if (c.type === 'monster' && t > e.th) py -= Math.abs(Math.sin(t * 11 + i)) * 12;
        if (c.type === 'monster') { if (k < 1 && t > e.t0) eyes(px, y - spr(id).h * sc * 0.6, t, false, 1 - k, i); if (k > 0) monster(t, e, px, py, id, sc, { seedT: i, rise: back(k), white: t < at + 0.07 }); if (k > 0.5) badge(c, px + cam, y - spr(id).h * sc - 9, 1); }
        else if (k > 0) { const s = spr(id); g.drawImage(s.c, R(px - s.w), R(py - 8 - s.h * 2), s.w * 2, s.h * 2); }
      });
      return n;
    }
    const s = spr(e.card), c = e.c, seed = c.rank * 131 + c.suit.charCodeAt(0);
    if (c.type !== 'monster') {
      const got = e.th && t >= e.th, k = got ? (t - e.th) : 0;
      box(g, x - 13, y - 10, 26, 10, INK); box(g, x - 11, y - 8, 22, 8, '#5d4479'); box(g, x - 13, y - 11, 26, 3, INK); box(g, x - 12, y - 11, 24, 2, '#8d78a6');
      if (!got) { const by = y - 17 + Math.sin(t * 3 + seed) * 2; glow(x, by - s.h, 22, c.type === 'weapon' ? '#ffb23f' : '#6ff0c8', 0.35); g.drawImage(s.c, R(x - s.w), R(by - s.h * 2), s.w * 2, s.h * 2); badge(c, e.x, by - s.h * 2 - 8); }
      else if (c.type === 'potion' && k < 1.1) { const col = e.wasted ? '#5d4479' : '#6ff0c8'; if (k < 0.42) g.drawImage(e.wasted ? s.dark : s.c, R(x - s.w + 5), R(y - 44 - s.h), s.w * 2, s.h * 2); for (let i = 0; i < 26; i++) { const a = hash(seed + i) * TAU, q = k * (30 + hash(i) * 46); const z = k < 0.6 ? 3 : 2; box(g, x + Math.cos(a) * q, y - 26 + Math.sin(a) * q * 0.7 - (e.wasted ? -k * k * 60 : k * 34), z, z, i % 3 ? col : '#fffaf0'); } if (!e.wasted) glow(x, y - 26, 40 + k * 60, '#6ff0c8', 0.5 * (1 - k / 1.1)); }
      else if (c.type === 'weapon' && k < 0.6) for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; box(g, x + Math.cos(a) * k * 90, y - 46 + Math.sin(a) * k * 90, 2, 2, i % 2 ? '#ffd34a' : '#fffaf0'); }
      return;
    }
    const sc = scaleOf(c, e.boss), dt = t - e.th, sw = s.w * sc, sh = s.h * sc;
    if (dt >= 0) {
      const steel = e.act === 'weapon', cut = e.boss && steel ? 0.55 : steel ? 0.09 : 0.03;
      if (dt < cut) { // sliced: the top half slides off before it bursts
        const k = dt / cut, cy = R(s.h * 0.5), off = steel ? k * (e.boss ? 26 : 9) : 0, im = dt < 0.06 ? s.white : s.c;
        g.save(); g.translate(R(x), y); g.scale(-1, 1); g.drawImage(im, 0, cy, s.w, s.h - cy, -R(sw / 2), -(s.h - cy) * sc, sw, (s.h - cy) * sc); g.drawImage(im, 0, 0, s.w, cy, -R(sw / 2) - R(off), -sh + R(off * 0.4), sw, cy * sc); g.restore();
        if (e.boss && steel) { box(g, x - sw, y - (s.h - cy) * sc - 2, sw * 2, 4, '#fffaf0'); glow(x, y - sh / 2, sw * 0.8, '#ffd34a', 0.6 * (1 - k)); }
      } else shatter(s, x, y, sc, dt - cut, seed, steel, e.boss);
      if (dt < 0.35) { if (steel) slashArc(hx, y - 24, dt / 0.32, e.boss ? 92 : 46 + Math.min(5, e.combo) * 3); else for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; box(g, x - 8 + Math.cos(a) * dt * 150, y - sh * 0.5 + Math.sin(a) * dt * 150, 4, 4, i % 2 ? '#ffd34a' : '#fffaf0'); } }
      const coins = e.gold ? 90 : Math.min(9, 2 + F(c.rank / 2));
      for (let i = 0; i < coins; i++) { const d = dt - 0.1 - (e.gold ? hash(i + 5) * 1.5 : 0); if (d < 0 || d > (e.gold ? 2.6 : 0.8)) continue; const a = hash(seed + i * 11), b = hash(seed + i * 5); let cx = x + (a - 0.5) * (e.gold ? 230 : 90) * Math.min(d, 1.1), cy = y - sh * 0.6 - b * (e.gold ? 190 : 90) * d + 210 * d * d; if (cy > y - 3) cy = y - 3 - Math.abs(Math.sin(d * 9)) * 5 * clamp(1.6 - d); const w = Math.abs(Math.sin(d * 12 + i)) > 0.4 ? 4 : 2; box(g, cx - w / 2 - 1, cy - 3, w + 2, 6, INK); box(g, cx - w / 2, cy - 2, w, 4, i % 3 ? '#ffd34a' : '#ffb23f'); }
      return;
    }
    if (e.boss) {
      const show = ss(e.roar - 0.5, e.roar, t), r = clamp((t - e.roar) / 0.6), roar = r > 0 && r < 1 ? Math.sin(r * Math.PI) : 0;
      const sway = Math.sin(t * 2.2) * 4, lunge = ss(e.fire - 0.1, e.fire + 0.15, t) * (1 - ss(e.leap - 0.4, e.leap, t)) * 12;
      if (t > e.eyes) { monster(t, e, x + sway - lunge, y, e.card, sc, { dark: 1 - show * 0.95, sx: 1 + roar * 0.1, sy: 1 + roar * 0.14 }); if (show < 1) eyes(x - sw * 0.14, y - sh * 0.64, t, true, ss(e.eyes, e.eyes + 0.4, t) * (1 - show)); }
      if (show > 0.8) badge(c, e.x, y - sh - 11);
      const mx = x - sw * 0.42, my = y - sh * 0.3;
      if (t > e.fire && t < e.leap) for (let i = 0; i < 70; i++) { const b = e.fire + hash(i) * 0.75, d = t - b; if (d < 0 || d > 0.62) continue; const k = d / 0.62, q = R(4 + k * 10 + hash(i + 3) * 4); const fx = lerp(mx, hx - 4, k) , fy = lerp(my, y - 16, k) + (hash(i + 8) - 0.5) * 34 * k; box(g, fx - q / 2, fy - q / 2, q, q, k < 0.25 ? '#fffaf0' : k < 0.5 ? '#ffd34a' : k < 0.78 ? '#ff7a2f' : '#9c1834'); }
      return;
    }
    if (t > e.t0 - 3) {
      const near = ss(e.ta - 0.35, e.ta, t), lunge = e.dmg && t > e.ta ? Math.sin(clamp((t - e.ta) / 0.3) * Math.PI) * 14 : 0;
      const hop = c.rank <= 5 ? Math.abs(Math.sin(t * 5 + seed)) * 5 : c.rank === 3 ? 14 : 0;
      const held = film.low && t > film.low.t0 && t < film.low.t1 && e.kind === 'low';
      monster(held ? film.low.t0 : t, e, x - lunge + (1 - near) * 0, y - (held ? 0 : hop), e.card, sc, { seedT: seed }); badge(c, e.x, y - sh - 10);
    }
  }

  function doorway(x, n) { // a wall between rooms, with the way through
    const X = R(x - cam); if (X < -60 || X > W + 60) return; const top = gy - 78;
    box(g, X - 24, 0, 48, top, INK); box(g, X - 21, 0, 42, top - 3, '#2b1747'); box(g, X - 21, 0, 4, top - 3, '#4a2f7a'); for (let y = 10; y < top - 4; y += 15) box(g, X - 21, y, 42, 2, '#1a0c29');
    box(g, X - 28, top - 14, 56, 14, INK); box(g, X - 26, top - 12, 52, 9, '#5d4479'); box(g, X - 26, top - 12, 52, 2, '#8d78a6');
    if (n) T(String(n), x, top - 7, 10, '#ffd34a', { world: true });
    for (const s of [-1, 1]) { box(g, X + s * 24 - 3, top, 6, 78, INK); box(g, X + s * 24 - 1, top, 2, 78, '#5d4479'); }
  }
  function doorTorch(x, t) { const X = R(x - cam); if (X < -60 || X > W + 60) return; for (const s of [-1, 1]) { fire(X + s * 33, gy - 70, t + s, 0.6); lightAt(X + s * 33, gy - 72, 54, '#ff9a3f', 0.8); } }

  function dungeon(t) {
    const s = segAt(t), k = (t - s.t0) / Math.max(0.001, s.t1 - s.t0), nerve = last(film.nerve, t).v, wid = film.bare.some((q) => t >= q.t0 && t < q.t1) ? null : last(film.weapon, t).id;
    cam = camAt(t) - W / 2; const wx = rawX(t);
    const bz = (b) => biome(b);
    g.fillStyle = '#07030c'; g.fillRect(0, 0, W, H);
    const vis = film.rooms.filter((r) => r.x1 > cam - 20 && r.x0 < cam + W + 20);
    const main = vis.find((r) => wx >= r.x0 && wx < r.x1) || vis[0] || film.rooms[0], amb = BIOME[main.biome].amb;
    l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.fillStyle = `rgb(${amb})`; l.fillRect(0, 0, W, H); l.globalCompositeOperation = 'lighter';
    const flames = [];
    for (const r of vis) {
      const B = bz(r.biome), a = Math.max(0, R(r.x0 - cam)), b = Math.min(W, R(r.x1 - cam)); if (b <= a) continue;
      g.save(); g.beginPath(); g.rect(a, 0, b - a, H); g.clip();
      const tile = (im, w, par, y) => { let q = -(((R(cam * par)) % w) + w) % w; for (; q < W; q += w) g.drawImage(im, q, y); };
      tile(B.far, FARW, 0.35, 0); tile(B.mid, MIDW, 0.72, 0);
      const q0 = -(((R(cam * 0.72)) % MIDW) + MIDW) % MIDW;
      for (let q = q0; q < W; q += MIDW) for (const L of B.lights) { const X = q + L.x; if (X < a - 90 || X > b + 90) continue; if (L.shaft) { g.globalAlpha = 0.13; g.fillStyle = '#a9d4ff'; g.beginPath(); g.moveTo(X - 17, L.y - 20); g.lineTo(X + 17, L.y - 20); g.lineTo(X + 92, gy); g.lineTo(X + 26, gy); g.fill(); g.globalAlpha = 1; } else { const fk = 0.85 + Math.sin(t * 7 + L.x) * 0.07 + Math.sin(t * 13 + L.x * 3) * 0.05; lightAt(X, L.y, L.r, L.c, fk); if (r.biome === 0 || r.biome === 2) flames.push([X, L.y, L.r / 80, a, b]); } }
      tile(B.gnd, 256, 1, gy); g.restore();
    }
    for (const [X, y, z, a, b] of flames) if (X > a && X < b) fire(X, y, t + X * 0, z);
    for (const r of film.rooms) if (r !== film.rooms[0]) { if (Math.abs(r.x0 - cam - W / 2) < W) doorway(r.x0, r.n); }
    // the last door
    const D = film.door; const open = ss(D.t0 + 0.3, D.t1, t), dX = R(D.x - cam);
    if (dX < W + 80) { box(g, dX - 44, 0, 260, gy, INK); box(g, dX - 40, 0, 260, gy, '#2c3f7c'); for (let y = 8; y < gy; y += 14) box(g, dX - 40, y, 260, 2, '#111a40'); blob(g, dX, gy - 78, 37, 30, INK); box(g, dX - 37, gy - 78, 74, 78, INK); const lit = mix('#c98a12', '#fffaf0', open); blob(g, dX, gy - 77, 32, 26, lit); box(g, dX - 32, gy - 77, 64, 77, lit); if (open < 1) { const u = R((1 - open) * 32); for (const q of [-1, 1]) { const px = q < 0 ? dX - 32 : dX + 32 - u; box(g, px, gy - 77, u, 77, '#8a5530'); for (let y = 0; y < 77; y += 19) box(g, px, gy - 77 + y, u, 4, '#c98a12'); } if (open < 0.05) blob(g, dX, gy - 84, R(u), R(u * 0.55), '#55301a'); } else blob(g, dX, gy - 60, 28, 40, '#fffaf0'); lightAt(dX, gy - 50, 60 + open * 180, '#ffe7b0', 0.5 + open * 0.5); }
    // cast
    const hx = wx - cam; let hy = gy; if (s.pose === 'fall') hy -= (1 - k * k) * 190; if (s.pose === 'leap') hy -= Math.sin(clamp(k) * Math.PI * 0.8) * 86; if (s.pose === 'cut') hy -= (1 - clamp(k * 1.6)) ** 1 * 50;
    const near = film.encs.filter((e) => t < e.t1 + 2.6 && Math.abs(e.x - cam - W / 2) < W + 200 && (t > e.t0 - 4));
    for (const e of near) { if (!e.boss) encounter(t, e, 0, hx); }
    for (const e of near) if (e.boss) encounter(t, e, 0, hx);
    const lk = film.low && t > film.low.t0 && t < film.low.t1 ? (t - film.low.t0) : -1;
    const hurtF = film.hpEv.some((h) => h.d < 0 && t >= h.t && t < h.t + 0.09);
    const L = hero(t, hx, hy, s.pose, k, s.face, wid, nerve, { flash: hurtF, eye: lk >= 0 ? '#ff6b81' : undefined });
    if (s.pose === 'land') for (let i = 0; i < 10; i++) box(g, hx + (i - 5) * 7 * (1 + k), gy - 3 - hash(i) * 8 * k, 3, 3, '#cfc6db');
    if (s.pose === 'run' || s.pose === 'walk') for (let i = 0; i < 3; i++) { const q = (t * 3 + i / 3) % 1; box(g, hx - s.face * (8 + q * 22), gy - 2 - q * 6, 2, 2, BIOME[main.biome].hi); }
    if (s.pose === 'scared') T('!', wx, hy - 62, 26, '#ffd34a', { world: true, sc: back((t - s.t0) * 5) });
    // light the scene, then add what burns
    lightAt(L.lx, L.ly, L.r + Math.sin(t * 9) * 3, '#ffb870', 1); lightAt(hx, hy - 24, 56, '#ffe2c0', 0.6);
    for (const e of near) { const X = e.x - cam; if (e.act === 'camp') lightAt(X, gy - 16, t > e.ta ? 150 : 40, '#ff9a3f', 1); else if (e.boss && t > e.roar - 0.4 && t < e.th + 1) lightAt(X, gy - 60, 120, '#ff7a5a', 0.75 * ss(e.roar - 0.4, e.roar, t)); else if (e.c && t < (e.th || 1e9)) lightAt(X, gy - 24, 40, e.c.type === 'weapon' ? '#ffb23f' : e.c.type === 'potion' ? '#6ff0c8' : '#ffd0c0', 0.65); else if (e.act === 'flee' && t > e.ta) lightAt(X + 50, gy - 40, 110, '#ffb0b8', 0.55); if (e.gold && t > e.th) lightAt(X, gy - 40, 180, '#ffd34a', 1 - ss(e.th, e.th + 3.2, t)); }
    for (const r of film.rooms) if (r !== film.rooms[0] && Math.abs(r.x0 - cam - W / 2) < W) doorTorch(r.x0, t);
    l.globalAlpha = 1; g.globalCompositeOperation = 'multiply'; g.drawImage(lm, 0, 0); g.globalCompositeOperation = 'source-over';
    lamp(t, L, nerve);
    for (const [X, y, z, a, b] of flames) if (X > a && X < b) { fire(X, y, t, z); glow(X, y - 3, 16, '#ff7a2f', 0.35); }
    const mc = BIOME[main.biome].mote; for (let i = 0; i < 26; i++) { const sp = main.biome === 3 ? 26 : 7; const y = H - ((hash(i) * H + t * sp * (0.5 + hash(i + 4))) % H), px = (((hash(i + 60) * W * 1.4 - cam * (0.8 + hash(i) * 0.5) + Math.sin(t + i) * 9) % (W + 20)) + W + 20) % (W + 20) - 10; if (y < gy) { g.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 1.3 + i)); box(g, px, y, i % 5 ? 1 : 2, i % 5 ? 1 : 2, mc); } } g.globalAlpha = 1;
    if (open > 0 && dX < W + 80) glow(dX, gy - 48, 60 + open * 110, '#ffd98a', open * 0.7);
    // near death: colour drains to a single pulse
    if (lk >= 0) { const a = ss(0.05, 0.4, lk) * (1 - ss(3.1, 3.6, lk)), beat = Math.exp(-(((lk - 0.8) % 0.72 + 0.72) % 0.72) * 6); g.globalAlpha = a; g.globalCompositeOperation = 'saturation'; box(g, 0, 0, W, H, '#808080'); g.globalCompositeOperation = 'multiply'; box(g, 0, 0, W, H, mix('#d8687c', '#ffa0ac', beat)); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    return wx;
  }

  function sky(t, dawn, sunK) {
    const bands = dawn ? ['#3a2a6e', '#5b3580', '#8a4488', '#c25a7e', '#ee7f68', '#ffab63', '#ffd27a', '#ffe9a8'] : ['#0a0616', '#0f0920', '#160d2c', '#1e1239', '#281848', '#331f57', '#402766', '#4d2f74'];
    const bh = gy / bands.length; bands.forEach((c, i) => { box(g, 0, F(i * bh), W, Math.ceil(bh) + 1, c); if (i) for (let x = 0; x < W; x += 2) { box(g, x, F(i * bh) - 1, 1, 1, c); box(g, x + 1, F(i * bh) - 3, x % 4 ? 0 : 1, 1, c); } });
    for (let i = 0; i < 70; i++) { const a = dawn ? 0.25 * (1 - sunK) : 0.4 + 0.6 * Math.abs(Math.sin(t * 1.2 + i * 2)); if (a <= 0) continue; g.globalAlpha = a; const y = hash(i + 200) * gy * 0.7; box(g, hash(i + 100) * W, y, i % 9 ? 1 : 2, i % 9 ? 1 : 2, '#fffaf0'); } g.globalAlpha = 1;
  }
  const strip = (im, w, off, y) => { let q = -(((R(off)) % w) + w) % w; for (; q < W; q += w) g.drawImage(im, q, y); };

  function prologue(t) {
    const O = out2(); cam = 0; sky(t, false, 0); const pan = t * 5;
    const mx = W * 0.26, my = gy * 0.3; blob(g, mx, my, 23, 23, '#f3e9d2'); blob(g, mx - 6, my - 5, 5, 4, '#cfc6db'); blob(g, mx + 8, my + 6, 7, 5, '#cfc6db'); blob(g, mx + 5, my - 11, 3, 2, '#cfc6db'); glow(mx, my, 70, '#8d78c8', 0.35);
    strip(O.night[0], O.W, pan * 0.3 + 40, 0); strip(O.night[1], O.W, pan * 0.7 + 200, 0);
    const cx = R(W - (portrait ? 178 : 232) - ss(3, 7.4, t) * 24); strip(O.gN, 256, 256 - cx, gy); g.drawImage(O.cave, cx, 0);
    // it is awake
    const ek = ss(1.6, 2.6, t); if (ek > 0) for (const ex of [92, 148]) { glow(cx + ex, gy - 104, 30, '#ff7a2f', ek * 0.7); g.globalAlpha = ek; blob(g, cx + ex, gy - 104, 4, 5, '#ffb23f'); box(g, cx + ex - 1, gy - 107, 2, 7, INK); g.globalAlpha = 1; }
    const hx = lerp(portrait ? 22 : W * 0.2, cx + 112, clamp((t - 0.4) / 2.6) * 0.42 + clamp((t - 4.4) / 2.5) * 0.58), mv = (t > 0.4 && t < 3) || (t > 4.4 && t < 6.9);
    const inside = ss(cx + 66, cx + 108, hx); g.globalAlpha = 1 - inside * 0.8; const L = hero(t, hx, gy + 3, mv ? 'walk' : 'idle', 0, 1, null, 1, { wind: 0.8 }); g.globalAlpha = 1;
    glow(L.lx, L.ly, 62, '#ff9a3f', 0.42 * (1 - inside * 0.5));
    for (let i = 0; i < 12; i++) { const q = (t * 26 + hash(i) * 400) % (W + 40); box(g, W - q, gy * 0.35 + hash(i + 3) * gy * 0.6 + Math.sin(t + i) * 6, 3, 1, '#4d2f74'); }
    const k = t - film.title.t0; if (k > 0 && t < film.title.t1 + 0.3) {
      const a = 1 - ss(film.title.t1 - 0.3, film.title.t1 + 0.1, t), sz = fit('CINDERDEEP', portrait ? 58 : 72, W * (portrait ? 0.86 : 0.64)); const y = H * (portrait ? 0.24 : 0.27), tx = portrait ? W / 2 : W * 0.345;
      T('CINDERDEEP', tx, y, sz, '#ff7a2f', { sc: k < 0.12 ? 3 - k * 16 : 1 + Math.sin(k * 30) * 0.03 * Math.exp(-k * 6), a, fringe: true });
      T(`ESCAPE No. ${film.no}`, tx, y + sz * 0.62, 20, '#ffd34a', { a: a * ss(0.4, 0.7, k) }); T(`SEED ${film.seed}`, tx, y + sz * 0.62 + 17, 12, '#9a8fa8', { a: a * ss(0.7, 1, k) });
    }
  }

  function daylight(t) {
    const O = out2(), k = t - film.out, sun = ss(0.3, 7.5, k); cam = 0; sky(t, true, sun);
    const sx = W * (portrait ? 0.62 : 0.68), sy = gy - 24 - sun * gy * 0.34;
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + t * 0.05; g.globalAlpha = 0.1 * sun; g.fillStyle = '#fff3c0'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a) * 600, sy + Math.sin(a) * 600); g.lineTo(sx + Math.cos(a + 0.18) * 600, sy + Math.sin(a + 0.18) * 600); g.fill(); } g.globalAlpha = 1;
    glow(sx, sy, 128, '#ffb23f', 0.55); blob(g, sx, sy, 31, 31, '#ffd98a'); blob(g, sx, sy, 27, 27, '#fffaf0');
    for (let i = 0; i < 9; i++) { const y = gy * (0.12 + hash(i + 40) * 0.5), x = ((hash(i) * (W + 160) - t * (2 + hash(i + 2) * 4)) % (W + 160) + W + 160) % (W + 160) - 80, w = 24 + hash(i + 6) * 40; for (let j = 0; j < 4; j++) blob(g, x + j * w * 0.3, y - (j % 2) * 4, R(w * 0.28), 5, i % 2 ? '#f59a7c' : '#ffc79a'); box(g, x - w * 0.25, y + 2, w * 1.4, 2, '#ffe9a8'); }
    strip(O.dawn[0], O.W, 40 + k * 1.5, 0); strip(O.dawn[1], O.W, 200 + k * 4, 0);
    for (let i = 0; i < 9; i++) { const x = (W * 1.1 - k * (14 + i) - i * 23), y = gy * 0.36 + Math.sin(k + i) * 6 + i * 5, f = Math.sin(t * 9 + i) > 0 ? -2 : 1; box(g, x, y, 2, 1, '#4a1f3f'); box(g, x - 3, y + f, 3, 1, '#4a1f3f'); box(g, x + 2, y + f, 3, 1, '#4a1f3f'); }
    // the valley below the cliff, full of mist
    const vb = ['#ffb27a', '#e88a72', '#c4617a', '#9a4a72', '#743a68', '#552c58', '#3d2048']; vb.forEach((c, i) => { const y = gy + F((H - gy) * i / vb.length); box(g, 0, y, W, Math.ceil((H - gy) / vb.length) + 1, c); if (i) for (let x = 0; x < W; x += 2) box(g, x, y - 1 - (x % 4 ? 1 : 0), 1, 1, c); });
    for (let i = 0; i < 7; i++) { const x = W * 0.7 + ((hash(i + 70) * W * 0.6 + k * (3 + i)) % (W * 0.6)) - 40, y = gy + 8 + i * (H - gy) / 8; for (let j = 0; j < 4; j++) blob(g, x + j * 14, y + (j % 2) * 2, 13, 3, i % 2 ? '#ffc79a' : '#f59a7c'); }
    // behind you, the mouth you walked out of; ahead, the edge of the cliff
    const off = -R(ss(0.4, 5, k) * (portrait ? 118 : 90)), edge = R(W * (portrait ? 0.8 : 0.74));
    g.save(); g.beginPath(); g.rect(0, 0, edge, H); g.clip(); strip(O.gD, 256, -off, gy); g.restore();
    for (let y = 0; y < H - gy; y += 3) { const q = 10 + Math.sin(y * 0.2) * 5 - y * 0.5; box(g, edge - 1, gy + y, Math.max(0, q), 3, '#4a1f3f'); if (q > 2) box(g, edge + q - 3, gy + y, 2, 3, '#ffb27a'); }
    const fg = g.createLinearGradient(0, gy, 0, H); fg.addColorStop(0, 'rgba(255,171,99,0)'); fg.addColorStop(1, 'rgba(74,31,63,.9)'); g.fillStyle = fg; g.fillRect(0, gy, W, H - gy);
    g.save(); g.translate(R((portrait ? 178 : 220) + off), 0); g.scale(-1, 1); g.drawImage(O.cave, 0, 0); g.restore();
    const from = (portrait ? 60 : 92) + off, hx = lerp(from, edge - 26, ss(0, 1, clamp((k - 0.5) / 3.5))), mv = k > 0.5 && k < 3.95;
    const lift = ss(4.4, 4.9, k); const wid = last(film.weapon, film.out).id;
    hero(t, hx, gy + 2, mv ? 'walk' : 'cool', 0, 1, wid, 1, { wind: 1.1, lift: wid ? lift : 0, noLamp: true, blink: k > 3.95 && k < 4.35 });
    if (lift > 0.9) { const q = (k - 4.8) / 0.8; if (q < 1) { const X = hx + 40, Y = gy - 84; for (let i = -14; i < 15; i++) { const u = (1 - Math.abs(i) / 15) * 4 * (1 - q); box(g, X + i * 2, Y - u / 2, 2, u, '#fffaf0'); box(g, X - u / 2, Y + i * 2, u, 2, '#fffaf0'); } } }
    for (let i = 0; i < 26; i++) { const q = ((hash(i) * W + k * (18 + hash(i + 1) * 20)) % W); box(g, q, gy - ((hash(i + 9) * 150 + k * 9) % 150), 2, 2, i % 2 ? '#ffd34a' : '#ff7a2f'); }
    // the end card
    const e = t - film.end; if (e > 0) {
      g.globalAlpha = ss(0, 0.8, e) * 0.5; box(g, 0, 0, W, H, '#1a0c29'); g.globalAlpha = 1;
      const y0 = H * (portrait ? 0.3 : 0.28), kk = back(clamp(e / 0.5)), z = (portrait ? 2 : 2); const cw = R(crest.w * z), ch = R(crest.h * z), cy = R(lerp(-ch, y0 - ch / 2, kk)); glow(W / 2, y0, 96, '#ffd34a', 0.35 * ss(0.3, 0.8, e)); g.drawImage(crest.c, R(W / 2 - cw / 2), cy, cw, ch);
      const y1 = y0 + ch / 2 + 20, ln = wrap(film.epithet, 34, W * 0.9), a = ss(0.7, 1, e);
      ln.forEach((q, i) => T(q, W / 2, y1 + i * 30, fit(q, 34, W * 0.9), '#ffd34a', { a, sc: e < 1.1 ? lerp(1.6, 1, ss(0.7, 1, e)) : 1, fringe: true }));
      const y2 = y1 + ln.length * 30 + 2; T(`SCORE ${film.score}  \u00b7  OUT ON ${film.hp} HEALTH`, W / 2, y2, fit(`SCORE ${film.score}  \u00b7  OUT ON ${film.hp} HEALTH`, 18, W * 0.92), '#fffaf0', { a: ss(1.5, 1.9, e) }); T(`CINDERDEEP \u2014 ESCAPE No. ${film.no}`, W / 2, y2 + 20, 13, '#f3e9d2', { a: ss(2, 2.4, e) });
    }
  }

  function rollCall(t) { // five shapes, five cuts
    const r = film.roll; if (!r || t < r.t0 || t > r.t1) return; const k = t - r.t0, a = ss(0, 0.25, k) * (1 - ss(r.t1 - r.t0 - 0.3, r.t1 - r.t0, k)), n = r.kills.length;
    if (a > 0.3) texts.length = 0;
    g.globalAlpha = a; box(g, 0, 0, W, H, '#1a0c29'); for (let i = -4; i < 24; i++) { g.fillStyle = i % 2 ? '#2a1245' : '#3a1b52'; const q = i * 46 + (t * 30) % 92 - H * 0.5; g.beginPath(); g.moveTo(q, H); g.lineTo(q + H * 0.55, 0); g.lineTo(q + H * 0.55 + 46, 0); g.lineTo(q + 46, H); g.fill(); }
    const cols = portrait && n > 3 ? 3 : n, rowsN = Math.ceil(n / cols), cw = W * 0.94 / cols, y0 = portrait ? H * 0.15 : H * 0.36;
    r.kills.forEach((id, i) => {
      const at = 0.7 + i * r.step, row = F(i / cols), inRow = Math.min(cols, n - row * cols), x = W / 2 + ((i % cols) - (inRow - 1) / 2) * cw, y = y0 + row * 104 + 42, s = spr(id), c = cardOf(id), sc = c.rank > 12 ? 5 : 4;
      const p = ss(0.15 + i * 0.07, 0.4 + i * 0.07, k); if (p <= 0) return; const d = k - at, w = s.w * sc, h = s.h * sc, cy = R(s.h * 0.5);
      const im = d < 0 ? s.dark : d < 0.07 ? s.white : s.c, off = d > 0 ? R(back(clamp(d / 0.3)) * 7) : 0; g.globalAlpha = a * p;
      g.save(); g.translate(R(x), R(y)); g.scale(-1, 1); g.drawImage(im, 0, 0, s.w, cy, R(-w / 2) - off, R(-h / 2) - R(off / 3), w, cy * sc); g.drawImage(im, 0, cy, s.w, s.h - cy, R(-w / 2) + off, R(-h / 2) + cy * sc + R(off / 3), w, (s.h - cy) * sc); g.restore();
      if (d > 0 && d < 0.3) { const q = d / 0.3; g.save(); g.translate(R(x), R(y)); g.rotate(-0.35); box(g, -70, -4 * (1 - q), 140, 8 * (1 - q), '#fffaf0'); g.restore(); }
      if (d > 0) { T(String({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[c.rank] || c.rank), x, y - h / 2 - 9, 15, '#ffd34a', { a }); if (r.fled[i] && d > 0.15) T(`ROOM ${r.fled[i]}`, x, y + 53, 11, '#c7a2f2', { a, rot: -0.08 }); }
    });
    const w = spr(r.weapon), wk = ss(0.7 + n * r.step, 1 + n * r.step, k); if (wk > 0) { const y = y0 + rowsN * 104 + (portrait ? 14 : -4), sc = 3; g.globalAlpha = a * wk; if (portrait) { glow(W / 2, y, 56, '#ffb23f', 0.4 * a * wk); g.save(); g.translate(R(W / 2), R(y)); g.rotate(Math.PI / 4); g.drawImage(w.c, R(-w.w * sc / 2), R(-w.h * sc / 2), w.w * sc, w.h * sc); g.restore(); } }
    g.globalAlpha = 1;
  }

  function hud(t) {
    if (t < film.intro + 0.2 || t > film.out - 0.3 || (film.roll && t > film.roll.t0 + 0.1 && t < film.roll.t1 - 0.1)) return;
    const h = last(film.hpEv, t), lo = last(film.loot, t), n = last(film.nerve, t), rm = last(film.roomEv, t).v, top = portrait ? 40 : 18, m = portrait ? 14 : 16;
    const pk = 1 + 0.35 * Math.exp(-(t - h.t) * 7) * (h.d ? 1 : 0), col = h.d < 0 && t - h.t < 0.35 ? '#ff6b81' : h.d > 0 && t - h.t < 0.5 ? '#6ff0c8' : '#fffaf0';
    texts.push({ icon: heart, x: m, y: top - 12 }); T(String(h.v), m + 31, top + 1, 25, col, { align: 'left', sc: pk });
    const lk = clamp((t - lo.t) / 0.4), lv = lo.d ? R(lo.v - lo.d * (1 - lk)) : lo.v; T(`$${lv}`, W - m, top + 1, 22, '#ffd34a', { align: 'right', sc: 1 + 0.2 * Math.exp(-(t - lo.t) * 7) * (lo.d ? 1 : 0) });
    T(`ROOM ${rm}`, W / 2, top - 5, 13, '#9a8fa8'); T(`NERVE \u00d7${n.v}`, W / 2, top + 9, 15, n.v >= 7 ? '#ff7a2f' : n.v > 1 ? '#ffb23f' : '#cfc6db', { sc: 1 + 0.5 * Math.exp(-(t - n.t) * 6) * (n.t ? 1 : 0) });
  }

  function captions(t) {
    const c = film.caps.find((q) => t >= q.t0 && t < q.t1); if (c) {
      const a = Math.min(ss(c.t0, c.t0 + 0.12, t), 1 - ss(c.t1 - 0.18, c.t1, t)), big = portrait ? 21 : 22, max = W * 0.92;
      const lines = c.lines.filter(Boolean).flatMap((q) => (fit(q, big, max) >= big * 0.78 ? [q] : wrap(q, big, max))), lh = big + 2; let y = gy + (H - gy) * (portrait ? 0.27 : 0.24) - (c.tag ? 0 : -4);
      if (!portrait && lines.length > 2) y -= 6;
      if (c.tag) { T(c.tag, W / 2, y, 16, '#ffd34a', { a, sc: 1 + (1 - ss(c.t0, c.t0 + 0.15, t)) * 0.8 }); y += lh * 0.95; }
      lines.forEach((q, i) => { const at = c.t0 + 0.12 + i * 0.5, n = Math.ceil(clamp((t - at) / Math.max(0.2, q.length * 0.022)) * q.length); if (n > 0) T(q.slice(0, n), W / 2, y + i * lh, fit(q, big, max), '#fffaf0', { a }); });
    }
    const p = film.places.find((q) => t >= q.t0 && t < q.t1); if (p && !c) { const a = Math.min(ss(p.t0, p.t0 + 0.3, t), 1 - ss(p.t1 - 0.4, p.t1, t)); T(p.name, W / 2, gy + (H - gy) * (portrait ? 0.27 : 0.42), portrait ? 21 : 23, '#f3e9d2', { a, ls: 2 + ss(p.t0, p.t1, t) * 2 }); }
  }

  function wipe(t) { // the deck turns over: a wall of card backs
    const w = wipeAt(t); if (!w) return; const k = (t - w.t) / 0.34, cw = 30, ch = 42, cols = Math.ceil(W / cw) + 1;
    for (let j = 0; j < Math.ceil(H / ch); j++) for (let i = 0; i < cols; i++) { const d = (i / cols) * 0.5, u = k < 0 ? clamp((k + 1 - d) * 2.2) : 1 - clamp((k - d + 0.1) * 2.2); if (u <= 0) continue; const q = R(cw * u); const x = i * cw + (cw - q) / 2, y = j * ch; box(g, x, y, q, ch, INK); if (q > 6) { box(g, x + 2, y + 2, q - 4, ch - 4, '#4a1f6b'); box(g, x + 4, y + 4, Math.max(0, q - 8), ch - 8, '#6d2f86'); if (q > 18) { box(g, x + q / 2 - 3, y + ch / 2 - 5, 6, 10, '#ffd34a'); box(g, x + q / 2 - 5, y + ch / 2 - 3, 10, 6, '#ffd34a'); } } }
  }

  function draw(t) {
    t = clamp(t, 0, film.dur - 0.001); if (!scene) resize();
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; texts.length = 0; view = { x: 0, y: 0, z: 1 };
    const inD = t >= film.intro && t < film.out;
    if (t < film.intro) prologue(t); else if (inD) dungeon(t); else daylight(t);
    if (inD) {
      let z = 1, zx = 0; for (const q of film.zooms) { const k = ss(q.t0, q.t0 + 0.45, t) * (1 - ss(q.t1 - 0.05, q.t1 + 0.4, t)); if (k > 0 && 1 + (q.z - 1) * k > z) { z = 1 + (q.z - 1) * k; zx = q.x - cam; } }
      if (portrait) z = 1 + (z - 1) * 0.7;
      const vw = W / z, vh = H / z; view = { z, x: clamp(zx - vw / 2, 0, W - vw), y: clamp(gy - 40 - vh * ((gy - 40) / H), 0, H - vh) }; if (z === 1) view.x = view.y = 0;
      for (const p of film.pops) { const k = t - p.t; if (k > 0 && k < 1.05) T(p.txt, p.x, gy + p.dy - 26 * (1 - (1 - Math.min(1, k)) ** 3), p.size, p.col, { world: true, a: 1 - ss(0.75, 1.05, k), sc: back(k * 7) }); }
      rollCall(t); if (film.roll && t > film.roll.t0 && t < film.roll.t1) view = { x: 0, y: 0, z: 1 };
      wipe(t);
    }
    let qx = 0, qy = 0; if (shake) for (const s of film.shakes) { const k = t - s.t; if (k >= 0 && k < 0.5) { const a = s.a * Math.exp(-k * 9); qx += Math.sin(k * 90 + s.t) * a; qy += Math.cos(k * 77 + s.t * 3) * a; } }
    if (flash) for (const f of film.flashes) { const k = (t - f.t) / f.d; if (k >= 0 && k < 1) { g.globalAlpha = f.a * (1 - k); box(g, 0, 0, W, H, f.col); g.globalAlpha = 1; } }
    if (Math.abs(t - film.out) < 1.3) { const k = t < film.out ? ss(film.out - 0.75, film.out - 0.05, t) : 1 - ss(film.out + 0.1, film.out + 1.3, t); g.globalAlpha = k; box(g, 0, 0, W, H, '#fffaf0'); g.globalAlpha = 1; }
    const fade = Math.max(1 - ss(0, 0.8, t), ss(film.intro - 0.4, film.intro - 0.02, t) * (t < film.intro ? 1 : 0), t >= film.intro ? 1 - ss(film.intro, film.intro + 0.35, t) : 0, ss(film.dur - 0.7, film.dur - 0.05, t));
    hud(t); captions(t);
    o.imageSmoothingEnabled = false; o.fillStyle = '#07030c'; o.fillRect(0, 0, out.width, out.height);
    const vw = W / view.z, vh = H / view.z; o.drawImage(scene, view.x, view.y, vw, vh, R(qx * S), R(qy * S), W * S, H * S);
    const vg = o.createRadialGradient(out.width / 2, out.height * 0.48, Math.min(out.width, out.height) * 0.42, out.width / 2, out.height / 2, Math.hypot(out.width, out.height) * 0.56); vg.addColorStop(0, 'rgba(7,3,12,0)'); vg.addColorStop(1, t > film.out ? 'rgba(7,3,12,.35)' : 'rgba(7,3,12,.72)'); o.fillStyle = vg; o.fillRect(0, 0, out.width, out.height);
    if (inD) { const lb = film.caps.some((c) => c.tag && t >= c.t0 - 0.2 && t < c.t1) ? 1 : 0; if (!portrait && lb) { /* letterbox lives in the floor: captions already sit there */ } }
    for (const q of texts) if (q.icon) { o.drawImage(q.icon.c, R(q.x * S), R(q.y * S), q.icon.w * 2 * S, q.icon.h * 2 * S); }
    for (let i = texts.length - 1; i >= 0; i--) if (texts[i].icon) texts.splice(i, 1);
    flush();
    if (fade > 0) { o.globalAlpha = fade; o.fillStyle = '#07030c'; o.fillRect(0, 0, out.width, out.height); o.globalAlpha = 1; }
    if (scan && scanC) { o.fillStyle = scanC; o.fillRect(0, 0, out.width, out.height); }
  }
  return { draw, resize, dur: film.dur };
}
