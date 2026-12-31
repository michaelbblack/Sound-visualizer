// Waterfall terraces: decks, bars, wedges, bridges and the ordinary blocks around them.
import { ShapeUtils, Vector2 } from 'three';
import { rng } from '../core/rng.js';
import { planOf } from '../layout.js';
import { Kit, spans, BAY0 } from './hero-falls-kit.js';
import { T, WATER, edgeAt, lipZ, inside, noise, STAIR, PROW, POOL, WEIRS, SLAB, VEILS } from './hero-falls-land.js';

/* ---------- finishes ---------- */
const S = (c, p, o = {}) => ({ c, p, ...o });
export const COP = S(0xaf7f55, 2, { g: 1.1 }), COPDARK = S(0x75523d, 2, { g: .8 }), GOLD = S(0xc2a06c, 2), PALE = S(0xe8ddce, 0, { g: 1.4 }), WHITE = S(0xfcfaf6, 0, { g: 26, a: 1 }), LIP_ = S(0xf8f4ee, 1, { a: .5, g: 8 }), TAN = S(0xc3a283, 8), GRID = S(0xa9a7ae, 8),
  RIB = S(0x6a504a, 1, { a: .42, moss: .34, g: .8 }), RIBDARK = S(0x4d3c3e, 1, { a: .42, moss: .22 }), RIBBLUE = S(0x67686e, 1, { a: .7, moss: .24 }), MOSS = S(0x5d4c40, 1, { a: .5, moss: .84, g: 5 }), STREAK = S(0x5c5650, 1, { a: .5, moss: .52, g: 1 }),
  PERF = S(0xe0d6cb, 3, { g: 1.5 }), STEEL = S(0xa7adb5, 4), BRONZE = S(0x7f5a41, 4), STONEWIN = S(0xd8cbb6, 4), GLASS = S(0x3b4447, 5), DARK = S(0x2b2523, 1, { a: .3 }), CONC = S(0xa79d8f, 0), PIER = S(0x6d6670, 8, { g: 1.2 }), PAVE = S(0xbab1a2, 10), BRASS = S(0x8a6a42, 0), SOFFIT = S(0xa37d5c, 2, { g: .6 });
const TURF = S(0x6d6236, 0, { moss: .95, g: 2 });
const LAMP = S(0xffc98a, 7, { g: 1, m: 'glow' }), SKIN = g => S(0xffffff, 9, { g, m: 'glow' }), ROOM = S(0x8a6a4c, 6, { a: 7 });
const side = (st, bottom = COP, top = PAVE) => ({ side: st, top, bottom });

const mirror = (z0, z1, sg) => sg > 0 ? [z0, z1] : [-z1, -z0];

/** Deck with a trussed edge; the sideways lift runs behind the diagonals */
function deck(K, k, sg, lod, o = {}) {
  const y = k * 100, Z = (a, b) => mirror(a, b, sg);
  K.long(-210, 210, y - .9, y, ...Z(26, 97.4), { top: k === 5 ? PAVE : PAVE, side: BRONZE_FASCIA, x: null, X: null, bottom: lod ? null : CONC });
  K.long(-210, 210, y - 16, y - 15.2, ...Z(26, 97.4), { bottom: o.soffit || SOFFIT, side: BRONZE_FASCIA, x: null, X: null, top: null });
  if (o.closed) K.long(-210, 210, y - 15.2, y - .9, ...Z(26.3, 27), { side: o.closed, x: null, X: null });
  else { K.long(-210, 210, y - 15.2, y - .9, ...Z(31.4, 32), { side: DARK, x: null, X: null });
    if (lod < 2) for (let s = -210, n = 0; s < 209; s += 7, n++) { const z = sg * 26.3, up = n % 2; bar(K, [s, up ? y - 15.2 : y - .9, z], [s + 7, up ? y - .9 : y - 15.2, z], .45, BRONZE_FASCIA); if (!up) K.in(s + .1).box(s - .22, s + .22, y - 15.2, y - .9, ...Z(26.08, 26.52), { side: BRONZE_FASCIA }); K.in(null); } }
}
const BRONZE_FASCIA = S(0x6a5140, 0);
function bar(K, a, b, w, st) { // flat strut in the plane of a facade
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l * w / 2, ny = dx / l * w / 2, f = (p, z) => [[p[0] + nx, p[1] + ny, p[2] - z], [p[0] - nx, p[1] - ny, p[2] - z], [p[0] - nx, p[1] - ny, p[2] + z], [p[0] + nx, p[1] + ny, p[2] + z]];
  K.in((a[0] + b[0]) / 2).loft(f(a, .2), f(b, .2), st).in(null);
}
/** Glass balustrade with a bronze rail along the canyon edge */
function rail(K, s0, s1, y, z, lod, gaps = []) {
  if (lod > 1) return; let runs = [[s0, s1]]; for (const [a, b] of gaps) runs = runs.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(r => r[1] - r[0] > .3));
  for (const [a, b] of runs) { K.long(a, b, y + 1.06, y + 1.12, z - .04, z + .04, BRASS); if (!lod) for (const [p, q] of spans(a, b)) K.in((p + q) / 2).poly([[p, y + .04, z], [q, y + .04, z], [q, y + 1.06, z], [p, y + 1.06, z]], { m: 'pane', c: 0xffffff }).in(null); K.block(a, b, y, y + 1.1, z - .05, z + .05); }
}
const FACES = [[STEEL, 26], [BRONZE, 22], [STONEWIN, 14], [S(0xd9d2c8, 0), 9], [GLASS, 10], [S(0x6e5748, 1, { a: .5, moss: .12 }), 11], [S(0xbf9c78, 8), 8]];
const ROOMWALL = S(0x6d5643, 6, { a: 8 });
const pickFace = r => { let u = r() * 100; for (const [f, w] of FACES) if ((u -= w) <= 0) return f; return STEEL; };

/** Shopfronts, then stepped cuboids that corbel out over the boulevard. jut(s, y) limits |z| of the canyon face. */
function blocks(K, sg, k, lod, plants, jut, seed, s0 = -210, s1 = 210) {
  const y = k * 100, r = rng(seed, k, sg + 5), Z = (a, b) => mirror(a, b, sg), W = lod === 3 ? [34, 48] : lod === 2 ? [18, 34] : [9, 24], H = lod === 3 ? [30, 40] : lod === 2 ? [16, 30] : [6.5, 19];
  const core = s => { const x = s - Math.round(s / 140) * 140; return Math.abs(x); };
  K.long(s0, s1, y, y + 84, ...Z(70.2, 70.8), { side: ROOMWALL, x: null, X: null });      // back wall: no sun leaks through open loggias
  for (const [a0, b0] of spans(s0, s1)) for (let a = a0; a < b0 - .01;) {
    let b = Math.min(b0, a + r.range(8, 15)); const c = Math.round((a + b) / 280) * 140; // keep the core and its lobby free
    if (a < c - 9 && b > c - 9) b = c - 9; else if (a >= c - 9.01 && a < c + 9) b = c + 9; if (b0 - b < 3 && a < c - 9 === false) b = b0;
    const isCore = a >= c - 9.01 && b <= c + 9.01, f = isCore ? 62.5 : 44 + r.pick([0, .6, 1.4]); K.in((a + b) / 2);
    if (!isCore && lod < 3) { const room = S(0x7a5a40, 6, { a: r.range(6, 9) }); K.box(a + .6, b - .6, y + .3, y + 5.2, ...Z(f + .7, f + .9), sg > 0 ? { z: room } : { Z: room }); K.box(a, a + .6, y, y + 14, ...Z(f, 60), { side: r.pick([PALE, BRONZE_FASCIA, CONC]) }); K.box(a, b, y + 5.2, y + 14, ...Z(f, 60), { side: pickFace(r), bottom: COP }); if (lod < 2) K.box(a + .6, b - .6, y + 4.9, y + 5.05, ...Z(f - 1.6, f + .8), { side: BRONZE_FASCIA, bottom: COP, top: BRONZE_FASCIA }); }
    K.block(a, b, y, y + 14, ...Z(f, 98)); a = b;
  }
  for (const [a0, b0] of spans(s0, s1)) for (let a = a0; a < b0 - .01;) {
    let b = Math.min(b0, a + r.range(...W)); const c = Math.round((a0 + b0) / 280) * 140; if (a < c - 11.2 && b > c - 11.2) b = c - 11.2; else if (a >= c - 11.21 && a < c + 11.2) b = c + 11.2; if (b0 - b < 4) b = b0;
    const isCore = a >= c - 11.21 && b <= c + 11.21, m = (a + b) / 2; K.in(m); let lean = r.range(-4, 6);
    for (let h = 14; h < 83.5;) {
      const t = Math.min(84 - h, r.range(...H)); lean += r.range(-3.2, 4.6); const lim = jut(m, y + h), out = isCore ? 62.5 : Math.max(lim, Math.min(52, 44 - lean + (r.chance(.25) ? r.range(3, 8) : 0))); if (lean > 22) lean = r.range(2, 12);
      if (r.chance(isCore || lod === 3 ? 0 : .09)) { h += t; continue; }              // open loggia
      const st = pickFace(r), moss = r.chance(.22) ? { ...st, moss: r.range(.25, .7) } : st, e = lod ? 0 : r.range(-.35, .6);
      K.box(a - e, b + e, y + h, y + h + t, ...Z(out, 70), { side: moss, bottom: r.chance(.7) ? COP : COPDARK, top: S(0x6b6040, 0, { moss: .8 }) });
      if (!lod && t > 7 && r.chance(.35)) { const w = Math.min(b - a - 1, r.range(4, 12)), p = r.range(a + .4, b - w - .4), d = r.range(1.2, 3.4), zf = Math.max(lim - 1, out - d), q = y + h + r.range(1, t - 5.5); K.box(p, p + w, q, q + 4.4, ...Z(zf, out + .2), { side: r.pick([PALE, BRONZE_FASCIA, STEEL]), bottom: COP, top: PAVE }); K.box(p + .35, p + w - .35, q + .4, q + 4, ...Z(zf - .06, zf + .02), sg > 0 ? { z: ROOM } : { Z: ROOM }); }
      if (out < 60) plants?.ledge(a, b, y + h + t, sg * out, sg, Math.min(9, t + h - 15), r);
      h += t;
    }
    a = b;
  }
  K.in(null);
}

const PALEDARK = S(0x8c7a69, 0, { a: 1 }), FIN = S(0x8a6448, 2), FINDARK = S(0x4b3a30, 2), FINPALE = S(0xc2ac90, 0);
/** Islands in the pool: [outline, top height] */
export const ISLANDS = [[[[24, -5.5], [44, -7], [48, -1.5], [36, 3.5], [25, 1.5]], T + .15], [[[88, 1], [99, -2.5], [101, 5], [93, 8.5]], T + .1], [[[-6, 2], [6, 1], [9, 7], [-3, 7.5]], T + .15]];
/** Trays of the stepped garden: [outline, bottom, top] */
export const TRAYS = [[[[-36, 7], [-34, 18], [-57, 20.5], [-58, 6]], T, T + 3], [[[-39, 5.5], [-38, 15], [-59, 19], [-60, 9]], T + 3.6, T + 6.4], [[[-44, 8.5], [-42, 16.5], [-60, 21], [-59, 12]], T + 7.2, T + 9.8]];
const LEGS = [[104, 72, 1], [36, 80, .9], [-54, 76, 1], [-98, 80, .9], [-184, 74, 1], [184, 84, .8]];

/** A slanted run in plan: from p towards q, with its underside at y0 falling to y1 */
const runOf = (p, q, y0, y1) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return { p, d, n: [-d[1], d[0]], l, y: u => y0 + (y1 - y0) * u / l }; };
export const RUN_A = runOf([112, 75.4], [-46, -30], 356, 345), RUN_B = runOf([-40, 90], [61, 15], 363, 371);

/** Two long bars cross over the meadow; the lower one carries the water, a third shelters the ground behind. */
function bars(K, lod, plants) {
  const fine = lod < 2;
  /* A: pale metal flank above a chamfered timber belly. The side with offset > 0 faces the plaza. */
  { const R = RUN_A, sg = R.n[0] > 0 ? 1 : -1, N = { ...R, n: [R.n[0] * sg, R.n[1] * sg] }, L = R.l, at = (u, o, h) => [R.p[0] + R.d[0] * u + N.n[0] * o, R.y(u) + h, R.p[1] + R.d[1] * u + N.n[1] * o];
    // two lengths with a shadow gap between, the second a little narrower
    for (const [u0, u1, k] of [[0, 104, 0], [105.2, L, .9]]) {
      const c = [[8.6 - k, 13.2], [8.1 - k, 8.1], [8.1 - k, 4.6], [3.2, 0], [-5.8 + k, -.4], [-8.2 + k, 3.4], [-8.2 + k, 13.2]], loop = (u, cut) => c.map(([o, h]) => at(u + cut * (o - 3) * .35 + cut * h * .22, o, h));
      K.in(N.p[0] + N.d[0] * (u0 + u1) / 2).loft(loop(u0, u0 ? 0 : -1), loop(u1, 0), [FLANK, { ...FLANK, c: 0x54483f, p: 0 }, CHAMFER, COP, COP, { ...BRONZE, p: 0 }, { m: 'clad', ...TURF }], k ? COPDARK : ENDCAP, COPDARK);
    }
    K.in(N.p[0] + N.d[0] * 40);
    // a dark slot runs the length of the flank; lit rooms sit in it, and the water leaves through it
    const wet = VEILS.map(([s, z, , w]) => { const u = (s - N.p[0]) * N.d[0] + (z - N.p[1]) * N.d[1]; return [u - w / 2 - .5, u + w / 2 + .5]; });
    const r = rng(12, 7); if (lod < 3) for (let u = 3; u < L - 8;) { const w = r.range(6, 19), w0 = wet.find(([a, b]) => u + w > a - .4 && u < b + .4); if (w0 && u < w0[0]) { u = w0[0]; K.run(N, w0[0], w0[1], 7.2, 9.2, 3.6, 4.4, { ...COPDARK, c: 0x3d342d }); K.run(N, w0[0], w0[1], 8.2, 9, 7.6, 8.3, COPDARK); u = w0[1] + .4; continue; }
      K.in(N.p[0] + N.d[0] * u); if (r.chance(.6)) K.run(N, u, u + w, 7.9, 8.2, 5.2, 7.7, { out: r.chance(.7) ? ROOM : GLASS }); else if (fine) K.run(N, u, u + w * .6, 8, 8 + r.range(.5, 2.2), 4.7, 8.6 + r.range(0, 2.6), { out: r.pick([PALE, STEEL, GOLDGRID]), top: PAVE, bottom: COP });
      u += w + r.range(4, 15); }
    if (fine) { for (let u = 13; u < L - 10; u += 18.3) K.in(N.p[0] + N.d[0] * u).run(N, u, u + .12, 7.8, 8.72, 4.5, 13.2, BRONZE_FASCIA);
      K.run(N, 0, 104, 8.5, 9.1, 13.1, 13.8, PALE); K.run(N, 105.2, L, 7.6, 8.2, 13.1, 13.8, PALE);
      // halftone perforation: two long tapering sheets set into the belly
      const under = (u, t) => { const p = at(u, 3.2 - 9 * t, -.4 * t - .07); return p; }; K.in(80).poly([under(16, .12), under(62, .30), under(62, .86), under(16, .86)], PERF, [N.d[0], 0, N.d[1]]); K.in(20).poly([under(110, .15), under(158, .15), under(158, .52), under(110, .82)], { ...PERF, c: 0xb9a48c }, [N.d[0], 0, N.d[1]]); }
    if (fine) for (let u = 2; u < L - 6; u += 2.3) { const p = at(u, r.range(5, 7.8), 13.1); plants?.spill(p, N.n, r); }
    K.in(null); }
  /* B: crosses above, darker, with a glazed prow over the pool */
  { const R = RUN_B, sg = R.n[0] > 0 ? 1 : -1, N = { ...R, n: [R.n[0] * sg, R.n[1] * sg] }, L = R.l; K.in(10);
    K.run(N, 0, L - 26, -7, 6.4, 0, 12.6, { out: { ...BRONZE, a: 5.6 }, in: BRONZE, bottom: COP, top: TURF }); K.run(N, L - 25.4, L, -6, 7.6, -.8, 11.4, { out: FLANK, in: { ...BRONZE, a: 4.2 }, bottom: COPLIGHT, top: TURF, a: COPDARK, b: S(0x8a5a3c, 6, { a: 6.8 }) });
    if (fine) { K.run(N, L - .1, L + 2.6, -5.4, 7, -.6, -.15, { out: BRASS, top: PAVE, bottom: COP }); K.run(N, L + 2.5, L + 2.56, -5.4, 7, .9, .98, BRASS); K.run(N, L - .2, L + 1.4, -6.3, 7.9, 10.9, 11.7, PALE); for (const o of [-6.2, -1.6, 3, 7.6]) K.run(N, L - .2, L + .5, o - .12, o + .12, -.8, 11.4, BRONZE_FASCIA);
      const r = rng(9, 8); for (let u = 8; u < L - 30; u += r.range(6, 13)) { const w = r.range(4, 9), h = r.range(3.4, 6), y = r.range(.5, 5.5), o = r.range(1, 3.6); K.in(N.p[0] + N.d[0] * u).run(N, u, u + w, 6.2, 6.4 + o, y, y + h, { out: r.pick([PALE, STEEL, STONEWIN]), top: TURF, bottom: COP }); K.run(N, u + .4, u + w - .4, 6.4 + o, 6.46 + o, y + .5, y + h - .5, { out: ROOM }); }
      for (let u = L - 24; u < L; u += 1.7) plants?.spill([R.p[0] + R.d[0] * u + N.n[0] * 7, R.y(u) + 11.4, R.p[1] + R.d[1] * u + N.n[1] * 7], N.n, r); }
    K.in(null); }
  /* C: the low roof of the meadow, in five lengths that step in height and depth */
  { const r = rng(44, 6); let i = 0; for (const [a, b, y, z] of [[14, 60, 349, 71], [60.8, 128, 345.5, 63], [151, 210, 351, 58], [-64, -13, 344, 66], [-129, -65, 350.5, 58], [-210, -152, 346, 62]]) { const m = (a + b) / 2, st = [WARM, GOLDGRID, WARM, STONEWIN, WARM, STEEL][i++]; K.in(m);
      K.loft([[b, y, z], [b, y + 11, z - 1.5], [b, 366, 92], [b, y - 1, 90]], [[a, y + 1.2, z + 2.4], [a, y + 12, z + 1], [a, 366, 92], [a, y - .2, 90]], [st, { ...TURF }, null, COP], COPDARK, COPDARK);
      if (lod < 3) for (let s = a + 1; s < b - 5;) { const w = r.range(3.5, 10), h = r.range(2.8, 7.5), o = r.range(-.4, 4.5), q = y + r.range(1.2, 7), zf = z - o; if (Math.abs(s + w / 2 - Math.round(s / 140) * 140) < 22 && zf < 45) { s += w; continue; } K.box(s, Math.min(s + w, b), q, q + h, zf, z + 5, { side: r.pick([PALE, BRONZE, STEEL, STONEWIN, S(0xa98863, 2)]), bottom: COP, top: TURF });
        if (fine) { K.box(s + .4, Math.min(s + w, b) - .4, q + .45, q + h - .5, zf - .05, zf + .02, { z: r.chance(.75) ? ROOM : GLASS }); if (r.chance(.6)) K.box(s, Math.min(s + w, b), q - .15, q + .05, zf - r.range(.9, 2), zf, { side: BRONZE_FASCIA, top: PAVE, bottom: COP }); plants?.ledge(s, s + w, q + h, zf, 1, 5, r); } s += w + r.range(-.6, 4); }
      // deep ribs under the soffit catch the light off the grass
      if (fine) for (let s = a + 4; s < b - 2; s += 9.2) K.box(s - .22, s + .22, y - 1.7, y + 1.4, z + 3, 90, { side: COPLIGHT, bottom: COPLIGHT }); } K.in(null); }
  /* hanging gardens lean out from behind the bars up to the deck above */
  for (const [a, b, ya, yb, za, zb] of [[-128, -64, 361, 358, 56, 50], [-63, -12, 357, 363, 50, 57], [13, 58, 362, 357, 60, 52], [59, 127, 356, 362, 54, 60], [152, 210, 363, 359, 52, 56]]) K.in((a + b) / 2).loft([[b, yb, zb + 8], [b, 384, 46], [b, 384, 72], [b, yb, 72]], [[a, ya, za + 8], [a, 384, 48], [a, 384, 72], [a, ya, 72]], [MOSS, null, null, STREAK], COPDARK, COPDARK);
  K.in(null);
}
const FLANK = S(0xcdbfae, 11, { g: 1.6 }), CHAMFER = S(0xd9c6a8, 2, { g: 1.6 }), COPLIGHT = S(0x9c7a5a, 2, { g: 1 }), WARM = S(0xa98a6c, 11, { g: 1.2 }), GOLDGRID = S(0xb7a07e, 8, { g: .8 }), ENDCAP = S(0xe3dacb, 11, { g: 2.2 });

export function architecture(lod, plants) {
  const K = new Kit();
  /* ---- decks, ground and edges on every level ---- */
  K.long(-210, 210, -1, 0, -44, 44, { top: S(0x8d8064, 10) }); K.floor(-210, 210, -44, 44, 0);
  for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) {
    const own = sg > 0 && k === 3, moss = sg > 0 && k === 4;
    deck(K, k, sg, lod, moss ? { closed: STREAK, soffit: STREAK } : own ? { soffit: COP } : {});
    const [z0, z1] = mirror(26.2, k === 5 || own ? 97 : 44.5, sg); K.floor(-210, 210, z0, z1, k * 100);
    if (k === 5) { const g = mirror(96.6, 97, sg); K.block(-210, 210, 500, 501.2, ...g); }
  }
  // [level, s, half width]: exactly the shared street plan, so walkers, shuttles and planting agree with them
  const BR = []; for (let i = BAY0 - 1; i <= BAY0 + 1; i++) for (const b of planOf(i).bridges) BR.push([b.level, b.x + (i - BAY0) * 140, b.w / 2]);
  const gapsAt = k => BR.filter(b => b[0] === k).map(b => [b[1] - b[2], b[1] + b[2]]);
  for (const [k, s, w] of BR) { const y = k * 100; K.in(s); K.floor(s - w + .1, s + w - .1, -26.3, 26.3, y);
    { const deep = w > 7, dep = deep ? 9 : 2.6; K.box(s - w, s + w, y - dep, y, -26, 26, { side: deep ? { ...STEEL, a: 5.2 } : PALE, top: PAVE, bottom: COP }); K.box(s - w * .5, s + w * .5, y - dep - 2.4, y - dep, -26, 26, { side: BRONZE_FASCIA, bottom: COP });
      if (lod < 2) for (let z = -25; z < 25; z += 3.2) K.box(s - w - .35, s + w + .35, y - dep - .3, y + .15, z - .12, z + .12, { side: BRONZE_FASCIA, bottom: BRONZE_FASCIA, top: BRASS }); }
    K.in(null); if (lod < 2) for (const e of [-1, 1]) { K.in(s).box(s + e * w - .04, s + e * w + .04, y + 1.06, y + 1.12, -26, 26, BRASS); if (!lod) K.poly([[s + e * w, y, -26], [s + e * w, y, 26], [s + e * w, y + 1.06, 26], [s + e * w, y + 1.06, -26]], { m: 'pane', c: 0xffffff }); K.block(s + e * w - .06, s + e * w + .06, y, y + 1.1, -26, 26).in(null); }
    if (!lod || lod === 1) plants?.bridge(s, w, y);
  }
  for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) if (!(k === 3 && sg > 0)) rail(K, -210, 210, k * 100, sg * 26.15, lod, gapsAt(k));
  rail(K, -64, 128, 300, 26.15, lod, gapsAt(3));

  /* ---- ordinary blocks ---- */
  const free = (s, y) => 17 + 9 * Math.abs(Math.sin(s * .07 + y * .031));
  for (let k = 0; k < 5; k++) {
    K.over(k > 2); blocks(K, -1, k, lod, plants, (s, y) => k === 4 ? 24 + free(s, y) * .4 : k === 3 && s > 136 && y < 342 ? 45.2 : s > 60 && s < 91 && k < 3 ? 27 : free(s, y), 11); // keep the lookout stair and the curtain of water clear
    if (k === 3) continue;
    blocks(K, 1, k, lod, plants, k === 4 ? s => s > -44 && s < 112 ? 44 : 30 : free, 12);
  }
  // a big hung cluster closes the far end of the northern side above the pool
  { const r = rng(77, 3); for (let i = 0; i < (lod > 2 ? 5 : 26); i++) { const s = r.range(-205, 10), w = r.range(5, 13), z = -r.range(13, 25), y = r.range(332, 388), h = r.range(8, 30); K.in(s).box(s - w, s + w, y, Math.min(y + h, 470), z, -44, { side: r.pick([PALE, STEEL, S(0xb7a7a4, 0), BRONZE, GRID]), bottom: COP, top: S(0x6b6040, 0, { moss: .7 }) }); } K.in(null); }


  K.over(false);

  /* ---- the hanging ground: slab, parapets and the open screen of the hall below ---- */
  for (let i = -210; i < 210; i += 14) for (const [p, q] of [[i, Math.min(i + 14, 128)], [Math.max(i, 128), i + 14]]) if (q > p) K.in((p + q) / 2).poly([[p, T - 1.9, edgeAt(p)], [q, T - 1.9, edgeAt(q)], [q, T - 1.9, 97.4], [p, T - 1.9, 97.4]], SOFFIT);
  K.in(null);
  const edges = [[-210, -64], [128, 210]];
  for (const [s0, s1] of edges) {
    K.long(s0, s1, T - 2.3, T + .25, 25.1, 26, { side: PALEDARK, top: S(0xcdbba6, 0), bottom: COP }); rail(K, s0, s1, T + .2, 25.6, lod); K.block(s0, s1, T - 2, T + 1.3, 25, 26);
    // fins of several depths hang in groups; whole bays between them stay open to the canyon
    const r = rng(Math.round(s0), 14); K.near(290, 330, 260);
    if (lod < 2) for (let s = s0 + 1; s < s1 - 3;) {
      const n = r.int(3, 9), kind = r(), gap = r.range(.8, 1.5), len = kind < .35 ? r.range(4, 8) : r.range(10, 12.2), tw = r.range(-.5, .5), st = r.pick([FIN, FIN, FINDARK, FINPALE]);
      for (let i = 0; i < n && s < s1 - 1.2; i++, s += gap) { const d = .45 + .5 * r(), y0 = 313.9 - len * (kind < .35 ? 1 - .08 * i : 1), a = tw + .12 * i, dx = Math.sin(a) * d, dz = Math.cos(a) * d, w = .07, ex = Math.cos(a) * w, ez = -Math.sin(a) * w;
        K.in(s).up([[s - dx - ex, 26.6 - dz - ez], [s - dx + ex, 26.6 - dz + ez], [s + dx + ex, 26.6 + dz + ez], [s + dx - ex, 26.6 + dz - ez]], Math.max(y0, 301.4), 314, st, null, S(0x3a2c22, 0)); }
      s += r.range(5, 15);
    }
    K.near(); if (lod < 3) for (let s = s0 + 5; s < s1; s += 14) K.in(s).up([[s - .3, 27.2], [s + .3, 27.2], [s + .3, 28], [s - .3, 28]], 300, 314.1, BRONZE_FASCIA).in(null);
    rail(K, s0, s1, 300, 26.15, lod, gapsAt(3));
  }

  /* ---- plaza over the void: a prow with a sunken pool that runs over its northern lip ---- */
  { const V2 = l => l.map(([s, z]) => new Vector2(s, z)), tri = (outer, hole) => { const all = hole ? [...outer, ...hole] : outer; return ShapeUtils.triangulateShape(V2(outer), hole ? [V2(hole)] : []).map(t => t.map(i => all[i])); };
    // the pool touches the lip between two corners, so the paving is one ring cut open there
    const face = (t, y, st, up) => { const [a, b, c] = t, ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); K.poly((ar < 0) === up ? [a, b, c].map(p => [p[0], y, p[1]]) : [c, b, a].map(p => [p[0], y, p[1]]), st); };
    const dense = l => l.flatMap((p, i) => { const q = l[(i + 1) % l.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 12); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
    const kerb = POOL.slice(0, 10), paving = [...PROW.slice(0, 4), ...[9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 10].map(i => POOL[i]), ...PROW.slice(4)];
    for (const t of tri(paving)) face(t, T, PAVE, true); for (const t of tri(dense(PROW))) face(t, T - 2.4, COP, false);
    for (const t of tri(POOL)) face(t, T - 1.6, S(0x40403a, 0), true);
    for (const t of tri(dense(POOL))) face(t, WATER, { m: 'pool', c: 0xffffff, p: 1, moss: 0, a: .3, g: .8 }, true);
    // pool walls, with two seating steps along the southern side
    const wall = (pts, y0, y1, st, flip) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]]; const f = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]]; K.poly(flip ? f.reverse() : f, st); } };
    wall(kerb, T - 1.6, T, S(0x9c9080, 0, { a: 1 }), false); wall([POOL[10], POOL[0]], T - 1.6, T, S(0x9c9080, 0, { a: 1 }), false);
    const inset = (p, d) => { const cx = 42, cz = 4, l = Math.hypot(p[0] - cx, (p[1] - cz) * 4); return [p[0] - (p[0] - cx) / l * d, p[1] - (p[1] - cz) * 4 / l * d]; };
    for (const [d, h] of [[.55, -.15], [1.1, -.32]]) { const inn = kerb.slice(4, 8).map(p => inset(p, d)), out = kerb.slice(4, 8).map(p => inset(p, d - .55)); for (let i = 1; i < inn.length; i++) { const q = [out[i - 1], out[i], inn[i], inn[i - 1]]; face([q[0], q[1], q[2]], T + h, S(0xcbbda6, 0), true); face([q[0], q[2], q[3]], T + h, S(0xcbbda6, 0), true); } wall(inn, T - 1.6, T + h, S(0xb4a68f, 0), false); }
    // outer faces: a deep bronze blade that thins towards the lip, glass balustrade outside the weirs
    for (let i = 1; i < PROW.length; i++) { const [a, b] = [PROW[i - 1], PROW[i]], m = (a[0] + b[0]) / 2; wall([a, b], T - 2.4, i === 4 ? WATER - .05 : T + .12, i === 4 ? { ...BRONZE, p: 0 } : PALEDARK, false);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 3); for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], q = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]; K.block(Math.min(p[0], q[0]) - .1, Math.max(p[0], q[0]) + .1, T - 1.6, T + 1.1, Math.min(p[1], q[1]) - .1, Math.max(p[1], q[1]) + .1);
        if (i !== 4 && !lod) { K.poly([[p[0], T + .1, p[1]], [q[0], T + .1, q[1]], [q[0], T + 1.08, q[1]], [p[0], T + 1.08, p[1]]], { m: 'pane', c: 0xffffff }); } }
      if (i !== 4 && lod < 2) { const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; K.run({ p: a, d, n: [-d[1], d[0]], y: () => T }, 0, L, -.05, .05, 1.06, 1.13, BRASS); } }
    // stone lip between the weirs
    { let s = PROW[3][0]; for (const [a, b] of [...WEIRS, [PROW[4][0], PROW[4][0]]]) { if (a > s) { K.poly([[a, WATER - 1, lipZ(a)], [s, WATER - 1, lipZ(s)], [s, WATER + .16, lipZ(s)], [a, WATER + .16, lipZ(a)]], CONC); K.poly([[s, WATER + .16, lipZ(s)], [s, WATER + .16, lipZ(s) + .5], [a, WATER + .16, lipZ(a) + .5], [a, WATER + .16, lipZ(a)]], CONC); } s = b; } }
    // planted islands, and a string of stepping stones to them
    for (const [pts, y] of ISLANDS) K.up(pts, T - 1.6, y, S(0xa79a86, 0, { a: 1 }), TURF, null, pts.map(p => p));
    for (let i = 0; i < 9; i++) { const s = 27.5 + i * .55, z = 13.6 - i * 1.32; K.in(s).up([[s - .8, z - .45], [s + .8, z - .45], [s + .8, z + .45], [s - .8, z + .45]], T - 1.5, T - .1, S(0x8f8474, 0), S(0xc7b8a0, 0)); } K.in(null);
    // a raised bed with a bench at the prow's corner, and two loose benches
    K.up([[95, -13.9], [103.5, -14.2], [104.5, -11.6], [96, -10.9]], T, T + .5, S(0xa79a86, 0, { a: 1 }), S(0x3d3020, 0)); K.block(95, 104.5, T, T + .5, -14.2, -10.9);
    for (const [a, b, z] of [[110.5, 114.5, 13.2], [113, 117, 18.4], [96.2, 103.8, -10.6]]) { K.box(a, b, T + .4, T + .47, z, z + .55, { side: FINDARK, top: FIN, bottom: FINDARK }); K.box(a + .3, a + .4, T, T + .4, z + .05, z + .5, { side: FINDARK }); K.box(b - .4, b - .3, T, T + .4, z + .05, z + .5, { side: FINDARK }); K.block(a, b, T, T + .47, z, z + .55); } K.in(null);
    // slab across the stream, on two blades
    const b = SLAB; K.box(b.s0, b.s1, T - .34, T + .02, b.z0, b.z1, { side: S(0xc7b8a0, 0, { a: 1 }), top: PAVE, bottom: CONC }); K.floor(b.s0, b.s1, b.z0, b.z1, T + .02);
    // stepped hanging garden that ends the pool: three trays, each turned a little against the last
    K.over(); for (const [f, y0, y1] of TRAYS) K.in(-46).up(f, y0, y1, [PALEDARK, S(0xb99b78, 2), S(0xc9bba8, 0), PALEDARK], TURF, COP); K.in(null).over(false); K.block(-59, -34, T, 326, 5, 21);
  }
  // stair up from the level 3 hall
  { const { s0, s1, z0, z1 } = STAIR, n = lod ? 10 : 88; for (let i = 0; i < n; i++) { const a = s1 - (s1 - s0) * i / n, b = s1 - (s1 - s0) * (i + 1) / n, y = 300 + 16 * (i + 1) / n; K.in(170).box(b, a, y - (lod ? 1.7 : .5), y, z0 + .4, z1 - .4, { X: CONC, top: PAVE, bottom: COP }); }
    for (const z of [z0 + .2, z1 - .2]) { K.loft([[s1, 299.6, z - .2], [s1, 301.1, z - .2], [s1, 301.1, z + .2], [s1, 299.6, z + .2]], [[s0, 315.2, z - .2], [s0, 317.1, z - .2], [s0, 317.1, z + .2], [s0, 315.2, z + .2]], [COP, BRASS, COP, COP]); K.block(s0 + 2, s1, T, T + 1.1, z - .2, z + .2); }
    K.box(s1 - .3, s1, T - 1.9, T + 1.1, z0, z1, { side: PALE, top: BRASS }); K.block(s1 - .4, s1, T, T + 1.1, z0, z1); K.in(null); K.floor(s0, s1, z0 + .4, z1 - .4, 316, 300, 'x'); }
  // hall under the terrace: columns, warm ribs of light
  if (lod < 3) for (let s = -196; s <= 200; s += 28) for (const z of [49, 63, 80, 94]) { if (Math.abs(s - Math.round(s / 140) * 140) < 12 && z < 66) continue; if (s > STAIR.s0 - 3 && s < STAIR.s1 + 2 && z > 60 && z < 79) continue; K.in(s).up([[s - 1, z - .8], [s + 1, z - .8], [s + 1, z + .8], [s - 1, z + .8]], 300, 314.1, CONC, null, null, [[s - 2.4, z - 1.6], [s + 2.4, z - 1.6], [s + 2.4, z + 1.6], [s - 2.4, z + 1.6]]); K.block(s - 1.2, s + 1.2, 300, 304, z - 1, z + 1); }
  K.in(null); if (lod < 2) for (const z of [55, 71.5, 87]) K.long(-208, 156, 313.86, 313.96, z - .12, z + .12, { bottom: LAMP });

  // planters with a bench along one side, and lit kiosks between the columns
  if (lod < 2) { K.near(300, 314, 200); for (const [a, b] of spans(-210, 210)) for (let s = a + 1; s < b - 1; s += 2.1) { const x = Math.abs(s - Math.round(s / 140) * 140); if (x < 12.6 || noise(s * .06 + 27, 31) < .52) continue; K.in(s).box(s, s + 2.1, 300, 300.5, 32.4, 35, { Z: S(0xa79a86, 0, { a: 1 }), z: S(0xa79a86, 0, { a: 1 }), top: S(0x3d3020, 0) }); K.box(s + .04, s + 2.06, 300.4, 300.46, 35, 35.55, { side: FINDARK, top: FIN, bottom: FINDARK }); K.block(s, s + 2.1, 300, 300.5, 32.4, 35.5); } }
  if (lod < 3) { const r = rng(61, 5); for (let s = -188; s < 200; s += 28) { if (Math.abs(s - Math.round(s / 140) * 140) < 22 || (s > STAIR.s0 - 14 && s < STAIR.s1 + 6) || r.chance(.25)) continue; const w = r.range(5, 9), h = r.range(3.6, 5.2), z0 = 57 + r.range(-2, 2), z1 = z0 + r.range(5, 9), st = r.pick([PALE, FIN, STEEL, S(0xb89a78, 8)]); K.in(s).box(s - w, s + w, 300, 300 + h, z0, z1, { side: { ...st, p: st === STEEL ? 0 : st.p }, top: FINDARK }); K.box(s - w + .4, s + w - .4, 300.3, 300 + h - .7, z0 - .04, z0 + .02, { z: ROOM }); K.box(s - w - .6, s + w + .6, 300 + h - .55, 300 + h - .35, z0 - 2, z0, { side: BRASS, bottom: FIN, top: FINDARK }); K.block(s - w, s + w, 300, 300 + h, z0, z1); } }
  K.near().in(null);

  K.over();
  /* ---- translucent southern skin behind the open grounds ---- */
  for (const [y0, y1, g] of [[300, 314, .62], [T, 384, 1]]) for (const [a, b] of spans(-210, 210)) K.in((a + b) / 2).poly([[b, y0, 97.35], [a, y0, 97.35], [a, y1, 97.35], [b, y1, 97.35]], SKIN(g));
  K.in(null);

  bars(K, lod, plants);

  /* ---- the lift cores, dressed as stacked rooms: clear of the lobbies, stepping out at the flanks ---- */
  for (const c of [-140, 0, 140]) { const r = rng(c + 300, 21); K.in(c);
    K.box(c - 9.3, c + 9.3, 315, 384, 43.1, 43.5, { side: { ...STEEL, c: 0x8f8d8b, a: 6.2 } }); K.box(c - 9.3, c + 9.3, 315, 384, 62.8, 63.2, { side: BRONZE }); K.block(c - 9.5, c + 9.5, 316, 322, 42.6, 43.4); K.block(c - 9.5, c + 9.5, 316, 322, 62.8, 63.2);
    for (const e of [-1, 1]) { K.box(c + e * 9.3, c + e * 9.6, 315, 384, 43.1, 63, { side: CONC }); K.block(c + e * 9.5 - .35, c + e * 9.5 + .35, 316, 322, 42.9, 63);
      for (let y = T + r.range(7, 10); y < 380;) { const h = r.range(3.2, 9.5), z0 = r.range(45, 52), z1 = z0 + r.range(6, 15), o = r.range(.8, 5.2), st = r.pick([STEEL, BRONZE, STONEWIN, PALE, S(0x8a7768, 8)]);
        K.box(c + e * 9.5, c + e * (9.5 + o), y, Math.min(y + h, 384), z0, z1, { side: { ...st, g: .6 }, bottom: COP, top: TURF });
        if (lod < 2 && h > 5) { const q = e > 0 ? 'X' : 'x', x = c + e * (9.5 + o); K.box(x - .02, x + .1 * e, y + .5, y + h - .7, z0 + .6, z1 - .6, { [q]: ROOM }); K.box(x, x + e * 1.4, y - .1, y + .12, z0, z1, { side: BRONZE_FASCIA, top: PAVE, bottom: COP }); }
        if (!lod) plants?.tuftRow(x0 => [c + e * (9.5 + o * .6), y + h, x0], z0, z1, r); y += h + (r.chance(.45) ? r.range(1.2, 4) : 0); } } } K.in(null);
  // splayed legs carry the roof of the meadow
  for (const [s, z, k] of LEGS) { K.in(s); for (const [dx, dz, w] of [[-5, -2, .9], [4.6, 1.5, 1.1], [.6, 4, .8]]) { const f = [[s + dx * .25 - w, z + dz * .2 - .5], [s + dx * .25 + w, z + dz * .2 - .5], [s + dx * .25 + w * .8, z + dz * .2 + .5], [s + dx * .25 - w * .8, z + dz * .2 + .5]]; K.up(f.map(([a, b]) => [a + dx * k, b + dz * k]), T - .5, 353, [CONC, S(0x8d8274, 0), CONC, CONC], null, null, f); } K.block(s - 2.4, s + 2.4, T, 330, z - 1.6, z + 2); } K.in(null);

  K.over(false);
  /* ---- belvedere: the lookout opposite, reached by a stair from the northern boulevard ---- */
  { const y = LOOK.y, z = LOOK.z1; K.in(152); K.box(LOOK.s0, LOOK.s1, y - .7, y, -50, z, { top: PAVE, side: BRASS, bottom: COP }); K.floor(LOOK.s0, LOOK.s1, -50, z - .1, y); for (const [a, b, c, d] of [[LOOK.s0, LOOK.s1, z - .1, z], [LOOK.s0, LOOK.s0 + .1, -44, z], [LOOK.s1 - .1, LOOK.s1, -38.9, z], [LOOK.s1 - .1, LOOK.s1, -44, -42.4]]) K.block(a, b, y, y + 1.1, c, d);
    if (!lod) { K.poly([[LOOK.s0, y, z], [LOOK.s1, y, z], [LOOK.s1, y + .98, z], [LOOK.s0, y + .98, z]], { m: 'pane', c: 0xffffff }); }
    const n = lod ? 8 : 130; if (lod < 3) for (let i = 0; i < n; i++) { const a = 209 - 51 * i / n, b = 209 - 51 * (i + 1) / n, h = 300 + (y - 300) * (i + 1) / n; K.box(b, a, h - (lod ? 3 : .45), h, -42.3, -39, { X: CONC, top: PAVE, bottom: COP, side: CONC }); }
    K.floor(156.4, 209, -42.3, -39, y, 300, 'x');
    for (const e of [-42.25, -39.05]) {
      K.block(203.5, 207.5, 300, 302, e - .05, e + .05); // the low end cannot be entered from the side
      if (!lod) for (const [a, b] of [[158, 175], [175, 192], [192, 209]]) { const f = q => 300 + (y - 300) * (209 - q) / 51; K.poly([[a, f(a), e], [b, f(b), e], [b, f(b) + 1, e], [a, f(a) + 1, e]], { m: 'pane', c: 0xffffff }); }
    }
    if (!lod) for (const [e, q] of [[LOOK.s0 + .04, -44], [LOOK.s1 - .04, -39]]) K.poly([[e, y, q], [e, y, z], [e, y + .98, z], [e, y + .98, q]], { m: 'pane', c: 0xffffff });
    K.in(null); }

  // planted outrigger beside the lookout
  K.in(140).box(131, LOOK.s0, 323.4, 325, -10.4, -7.7, { side: BRASS, top: S(0x5a4a30, 0, { moss: .8 }), bottom: COP }).in(null);
  K.over();
  // terraces and planted bridges stepping away down the canyon, each a clear tone paler than the last
  if (lod < 3) { const r = rng(91, 4);
    for (let i = 0; i < 40; i++) { const s = r.range(-205, -56), w = r.range(4, 11), sg = i % 2 ? 1 : -1, z = r.range(14, 27), y = r.range(326, 380), h = r.range(4, 17), st = r.pick([STONEWIN, STEEL, BRONZE, S(0xd8cdbf, 0), { ...GOLD, p: 8 }]), a = Math.max(-210, s - w), b = s + w; if (sg > 0 && y < 340) continue;
      K.in(s).box(a, b, y, Math.min(y + h, 383.9), sg * z, sg * 46, { side: st, bottom: COP, top: TURF }); if (lod < 2) plants?.ledge(a, b, Math.min(y + h, 383.9), sg * z, sg, 6, r); }
    for (const [s, y, w] of [[-70, 341, 2.4], [-92, 372, 3], [-124, 352, 4], [-150, 331, 3], [-178, 364, 4]]) { K.in(s).box(s - w, s + w, y - 3.4, y, -30, 34, { side: { ...STEEL, a: 4.4 }, bottom: COP, top: TURF }); K.box(s - w - .3, s + w + .3, y, y + .9, -30, 34, { side: S(0xcdbba6, 0), top: TURF }); if (lod < 2) plants?.bridge(s, w, y + .8); } K.in(null); }


  K.over(false);
  /* ---- roof ---- */
  for (const sg of [-1, 1]) for (const [a, b] of [[-196, -20], [-120, -20], [20, 110], [150, 200]]) { const [z0, z1] = mirror(50, 88, sg); if (lod < 3) K.long(a, b, 500, 500.35, z0, z1, { side: PALE, top: S(0x6a6638, 0, { moss: .95 }) }); K.floor(a, b, z0, z1, 500.35); }
  return K;
}
export const LOOK = { s0: 147.4, s1: 156.6, z1: -6, y: T + 11.9 };

