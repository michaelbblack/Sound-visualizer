// Massing of one bay variant. The front of each level is an irregular partition of the
// elevation into cuboids, each with its own depth: a stepped relief from which every
// exposed wall, soffit and terrace follows exactly. Oblique bars, facets and pods are
// solids placed in front of (or right through) that relief.
// Distances from the centre line are called d (always positive); real z = side * d.
import { rng, hash } from '../core/rng.js';
import { plan } from '../layout.js';
import { ID, ROOM } from './buildings-geo.js';
import { FACE, GLASS_IN, EDGE, CORE_HALF_X, CORE_BACK } from '../config.js';

export const BASE = 14, TOP = 84, FLOOR = 3.5;
const CLEAR = 11;                       // lift lobby half width: nothing juts out in front of the core
export const USE = { CLAD: 0, HOME: 1, OFFICE: 2, STUDIO: 3, HALL: 4, LIBRARY: 5, CLASS: 6, SPORT: 7, GLASS: 8, BLIND: 9, SHOP: 10, PORTAL: 11, VOID: 12, METAL: 13 };
// Character of each variant: V vertical pixels, H horizontal pixels, O oblique and faceted, T terraced garden, B blobs and lattice
const CHARACTER = ['V', 'H', 'O', 'T', 'V', 'O', 'H', 'T', 'B', 'V', 'O', 'T'];
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

function noise2(seed) {
  const h = (i, j) => hash(seed, i, j) / 4294967296;
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = smooth(x - i), g = smooth(y - j); return lerp(lerp(h(i, j), h(i + 1, j), f), lerp(h(i, j + 1), h(i + 1, j + 1), f), g) * 2 - 1; };
}
// Cuboid sizes per character: [min width, max width, min floors, max floors]
const GRAIN = { V: [3.5, 10, 3, 13], H: [11, 34, 1, 3], O: [9, 22, 2, 6], T: [12, 36, 1, 2], B: [8, 20, 2, 5] };

function split(rect, st, r, out) {
  const [x0, x1, y0, y1] = rect, w = x1 - x0, h = y1 - y0, [wa, wb, fa, fb] = GRAIN[st], ha = fa * FLOOR, hb = fb * FLOOR;
  const canW = w >= wa * 2, canH = h >= ha * 2, bigW = w > wb, bigH = h > hb;
  if ((!bigW && !bigH && r.chance(.62)) || (!canW && !canH)) { out.push({ x0, x1, y0, y1, style: st }); return; }
  let alongX = bigW && bigH ? r.chance(w / wb / (w / wb + h / hb)) : bigW ? true : bigH ? false : canW && (!canH || r.chance(.5));
  if (alongX && !canW) alongX = false; if (!alongX && !canH) alongX = true;
  if (alongX && canW) { const c = Math.round(clamp(r.range(.28, .72) * w, wa, w - wa) * 2) / 2 + x0; split([x0, c, y0, y1], st, r, out); split([c, x1, y0, y1], st, r, out); }
  else { let c = Math.round(lerp(y0 + ha, y1 - ha, r()) / FLOOR) * FLOOR; if (c - y0 < 2.5 || y1 - c < 2.5) { out.push({ x0, x1, y0, y1, style: st }); return; } split([x0, x1, y0, c], st, r, out); split([x0, x1, c, y1], st, r, out); }
}

// Front distance wanted by each character at height h above the deck
function relief(st, h, k) {
  const t = (h - BASE) / (TOP - BASE), up = (k - 2) * 1.2;
  if (st === 'V') return 41 - 18 * smooth(t / .72) + up;                      // corbels out like stalactites
  if (st === 'H') return 39 - 12 * Math.sin(Math.min(1, t * 1.25) * 2.3) + up;
  if (st === 'T') return h < 21 ? 31 : 21 + 37 * t + up;                      // steps back in garden terraces
  if (st === 'O') return 47 - 5 * smooth(t);
  return 47 + 4 * t;
}
const PALETTES = {                       // weights for [steel, blue steel, bronze, stone, sand, terracotta]
  V: [44, 20, 19, 12, 3, 2], H: [40, 17, 20, 17, 4, 2], O: [37, 18, 23, 14, 4, 4], T: [34, 14, 20, 21, 8, 3], B: [34, 15, 16, 27, 5, 3],
};
const weighted = (ws, t) => { let s = ws.reduce((a, b) => a + b) * t; for (let i = 0; i < ws.length; i++) if ((s -= ws[i]) < 0) return i; return ws.length - 1; };

// What fills a cuboid. CLAD is blank metal or stone that greenery.js may drape; METAL is the same skin with a few
// large glowing openings; HALL, SPORT and LIBRARY are one great opening in a thick frame. Only a few cuboids
// keep ordinary storeys of rooms. Shares in percent: CLAD, METAL, HOME, OFFICE, GLASS, STUDIO, then CLASS.
const SHARES = { V: [38, 44, 5, 3, 5, 3], O: [36, 44, 6, 4, 6, 2], H: [20, 56, 7, 5, 5, 3], T: [14, 34, 26, 0, 6, 10], B: [18, 48, 14, 5, 5, 5] };
const FILL = [USE.CLAD, USE.METAL, USE.HOME, USE.OFFICE, USE.GLASS, USE.STUDIO, USE.CLASS];
function programme(c, r) {
  const w = c.x1 - c.x0, h = c.y1 - c.y0;
  if (w < 5) return r.chance(.86) ? USE.CLAD : USE.GLASS;
  let t = r();
  if (w >= 16 && h >= 10 && w <= 30 && h <= 18 && t < .10) return USE.SPORT;
  if (w >= 7 && w <= 26 && h >= 6.9 && h <= 15 && t < .20) return USE.HALL;
  if (w >= 5 && w <= 14 && h >= 9 && h <= 26 && t > .94) return USE.LIBRARY;
  t = t * 997 % 1 * 100; const S = SHARES[c.style];
  for (let i = 0; i < S.length; i++) if ((t -= S[i]) < 0) return FILL[i];
  return USE.CLASS;
}

/** One level on one side: { cells, tops, soffits, sides, solids, pods } */
function level(v, side, k) {
  const r = rng(v, side + 5, k, 99), n = noise2(hash(v, side, k)), cells = [];
  const main = CHARACTER[v % CHARACTER.length], other = () => r.pick(['V', 'H', 'V', 'O', 'T']);
  const portals = plan(v).portals.filter(p => p.level === k && p.side === side);
  const solids = [], pods = [];
  // behind and beside the core tower
  cells.push({ x0: -CORE_HALF_X, x1: CORE_HALF_X, y0: 0, y1: TOP, d: CORE_BACK, use: USE.BLIND, pal: ID.SAND, fixed: true, style: 'V' });
  for (const t of [-1, 1]) { const a = t * CORE_HALF_X, b = t * CLEAR; cells.push({ x0: Math.min(a, b), x1: Math.max(a, b), y0: 0, y1: TOP, d: 45.2, use: USE.CLAD, pal: ID.BLUE, fixed: true, style: 'V' }); }
  for (const t of [-1, 1]) {
    const X0 = t > 0 ? CLEAR : -70, X1 = t > 0 ? 70 : -CLEAR, st = r.chance(.62) ? main : other();
    const gates = portals.filter(p => p.x0 >= X0 && p.x1 <= X1);
    const bulge = r.range(-4, 3), up = [], mid = (X0 + X1) / 2;
    // one great outcrop and one hollow in every half: the ravine
    const out = [mid + r.range(-22, 22), r.range(34, 72), r.range(7, 13), r.range(10, 17)], hol = [mid + r.range(-24, 24), r.range(26, 74), r.range(7, 14), r.range(8, 14)], bump = ([bx, by, a, s], x, y) => a * Math.exp(-((x - bx) ** 2 + ((y - by) * 1.1) ** 2) / (2 * s * s));
    // shops and halls along the boulevard
    let x = X0; const stop = gates.length ? gates[0] : null, runs = stop ? [[X0, stop.x0], [stop.x1, X1]] : [[X0, X1]];
    for (const [a, b] of runs) { x = a; while (b - x > .01) { let w = r.range(6.5, 15); if (b - x - w < 6) w = b - x; if (w > 17) w /= 2; cells.push({ x0: x, x1: Math.min(b, x + w), y0: 0, y1: BASE, d: FACE, use: USE.SHOP, pal: weighted(PALETTES[st], r()), fixed: true, style: st }); x += w; if (b - x < .01) break; } }
    if (stop) {
      cells.push({ x0: stop.x0, x1: stop.x1, y0: 0, y1: stop.h, d: GLASS_IN, use: USE.PORTAL, pal: ID.SAND, fixed: true, style: st });
      const H = FLOOR * r.int(10, 14);
      split([X0, stop.x0, BASE, H], st, r, up); split([stop.x0, stop.x1, stop.h, H], st, r, up); if (X1 - stop.x1 > .01) split([stop.x1, X1, BASE, H], st, r, up);
      split([X0, X1, H, TOP], st, r, up);
    } else split([X0, X1, BASE, TOP], st, r, up);
    for (const c of up) {
      const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, w = c.x1 - c.x0, h = c.y1 - c.y0;
      const edge = smooth((70 - Math.abs(cx)) / 16), jit = st === 'V' ? 4.2 : st === 'H' ? 3.6 : st === 'T' ? 1.4 : 2.5;
      let d = relief(st, cy, k) + edge * (bulge + n(cx / 21, cy / 17) * 5 - bump(out, cx, cy) + bump(hol, cx, cy)) + r.range(-jit, jit);
      if (c.y0 < 21 && st !== 'T') d = Math.max(d, r.range(31, 43));                 // the lowest cuboids stay back, raggedly
      c.d = clamp(Math.round(d * 2) / 2, 14.5, 66);
      // voids: hanging gardens, some open right through to the outer glass
      if (w > 6.5 && w < 26 && h > 6.9 && h < 22 && Math.abs(c.x0) < 69.9 && Math.abs(c.x1) < 69.9 && c.y0 > BASE + 1 && r.chance(.13)) { c.d = r.chance(.5) ? GLASS_IN : r.range(52, 66); c.use = c.d === GLASS_IN ? USE.VOID : USE.GLASS; }
      else c.use = programme(c, r);
      // neighbours tend to share a material, so the pixels gather into larger masses
      const patchOf = hash(v, side, 9, Math.round((cx + r.range(-7, 7)) / 19), Math.round((cy + k * 100 + r.range(-6, 6)) / 23)); c.pal = r.chance(.8) ? weighted(PALETTES[st], patchOf / 4294967296) : weighted(PALETTES[st], r());
      cells.push(c);
    }
    // oblique bars, sheared off at the glass, and faceted wedges
    const wantBars = st === 'O' ? r.int(1, 2) : r.chance(.16) ? 1 : 0;
    for (let b = 0; b < wantBars; b++) {
      const through = b === 1 || r.chance(.35), tilt = r.range(15, 33) * Math.PI / 180 * (r.chance(.5) ? 1 : -1), yaw = through ? r.range(.6, 1) * (r.chance(.5) ? 1 : -1) : r.range(-.16, .16), S = r.range(11.5, 16.5);
      solids.push({ kind: 'bar', x0: X0 + .2, x1: X1, c: [(X0 + X1) / 2 + r.range(-8, 8), r.range(40, 58), through ? 52 : r.range(27, 36)], tilt, yaw, S, len: through ? 130 : 96, pal: weighted(PALETTES.O, r()), sd: r.int(0, 255), side });
    }
    if (st === 'O' || r.chance(.12)) solids.push({ kind: 'wedge', x0: X0 + .2, x1: X1, c: [r.range(X0 + 14, X1 - 14), r.range(30, 66), r.range(34, 42)], size: [r.range(11, 19), r.range(10, 17), r.range(9, 15)], cuts: Array.from({ length: 3 }, () => [r.range(-1, 1), r.range(-1, 1), r.range(-1, -.2), r.range(.45, .72)]), tilt: r.range(-.3, .3), yaw: r.range(-.5, .5), pal: r.pick([ID.BRONZE, ID.STEEL, ID.TERRA, ID.STONE]), sd: r.int(0, 255), side });
    if (st === 'B') for (let b = 0, m = r.int(1, 2); b < m; b++) pods.push({ x: (X0 + X1) / 2 + (b ? 1 : -1) * r.range(10, 16) * (m > 1 ? 1 : .3), y: b ? r.range(52, 66) : r.range(32, 42), d: r.range(34, 40), rx: r.range(14, 20), ry: r.range(8, 11.5), rz: r.range(11, 16), e: r.range(2.1, 2.7), pal: r.pick([ID.STONE, ID.STEEL, ID.STONE]), sd: r.int(0, 255), side });
  }
  cells.forEach((c, i) => { c.i = i; c.sd = hash(v, side, k, i, 5) & 255; c.r = hash(v, side, k, i); });
  return { ...expose(cells), cells, solids, pods, side, k };
}

// Every exposed face of the stepped relief, from the adjacency of its cuboids
function expose(cells) {
  const tops = [], soffits = [], sides = [];
  for (const a of cells) {
    if (a.y1 === TOP && a.d < EDGE - .6) tops.push({ c: a, x0: a.x0, x1: a.x1, y: TOP, d0: a.d, d1: EDGE - .1 });
    if (Math.abs(a.x0 + 70) < .01) sides.push({ c: a, nx: -1, x: -70, y0: a.y0, y1: a.y1, d0: a.d, d1: 58, blank: true });
    if (Math.abs(a.x1 - 70) < .01) sides.push({ c: a, nx: 1, x: 70, y0: a.y0, y1: a.y1, d0: a.d, d1: 58, blank: true });
    for (const b of cells) {
      if (a === b) continue;
      if (Math.abs(a.x1 - b.x0) < .01) { const y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1); if (y1 - y0 > .01 && a.d !== b.d) sides.push(a.d < b.d ? { c: a, o: b, nx: 1, x: a.x1, y0, y1, d0: a.d, d1: b.d } : { c: b, o: a, nx: -1, x: a.x1, y0, y1, d0: b.d, d1: a.d }); }
      if (Math.abs(a.y1 - b.y0) < .01) { const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1); if (x1 - x0 > .01 && a.d !== b.d) (a.d < b.d ? tops : soffits).push(a.d < b.d ? { c: a, o: b, x0, x1, y: a.y1, d0: a.d, d1: b.d } : { c: b, o: a, x0, x1, y: a.y1, d0: b.d, d1: a.d }); }
    }
  }
  return { tops, soffits, sides };
}

const cache = new Map();
/** levels: 10 entries, side -1 then 1, k 0..4 in each */
export function massing(v) {
  let m = cache.get(v); if (m) return m;
  m = { levels: [] }; for (const side of [-1, 1]) for (let k = 0; k < 5; k++) m.levels.push(level(v, side, k));
  cache.set(v, m); return m;
}
const PARAPET = .95;
export const isTerrace = t => t.c.use !== USE.PORTAL && t.d1 - t.d0 >= 2.4 && t.x1 - t.x0 >= 2.4 && t.c.y1 > 15 && t.o?.use !== USE.PORTAL;
export { PARAPET };

/** Upward planted faces: [{ x, y, z, w, d, level }], real signed z, y at the planted surface. */
export function terraces(v) {
  const out = [];
  for (const L of massing(v).levels) for (const t of L.tops) if (isTerrace(t)) {
    const d1 = Math.min(t.d1, t.d0 + 26);
    out.push({ x: (t.x0 + t.x1) / 2, y: L.k * 100 + t.y + .05, z: L.side * (t.d0 + d1) / 2, w: t.x1 - t.x0 - .8, d: d1 - t.d0 - .8, level: L.k });
  }
  return out;
}
/** Edges facing the canyon from which vines hang: [{ x0, x1, y, z, side, level }]. */
export function ledges(v) {
  const out = [];
  for (const L of massing(v).levels) for (const t of L.tops) if (isTerrace(t) || (t.d1 - t.d0 > .9 && t.x1 - t.x0 > 3 && t.c.y1 > 15 && t.c.r % 3 === 0))
    out.push({ x0: t.x0 + .2, x1: t.x1 - .2, y: L.k * 100 + t.y + (isTerrace(t) ? PARAPET : .05), z: L.side * (t.d0 - .06), side: L.side, level: L.k });
  return out;
}
