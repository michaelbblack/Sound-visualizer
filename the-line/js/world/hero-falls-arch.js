// Waterfall terraces: decks, bars, wedges, bridges and the ordinary blocks around them.
import { rng } from '../core/rng.js';
import { planOf } from '../layout.js';
import { Kit, spans, BAY0 } from './hero-falls-kit.js';
import { T, edgeAt, STAIR, PLAZA, LIP, FALL } from './hero-falls-land.js';

/* ---------- finishes ---------- */
const S = (c, p, o = {}) => ({ c, p, ...o });
export const COP = S(0xaf7f55, 2, { g: 1.1 }), COPDARK = S(0x75523d, 2, { g: .8 }), GOLD = S(0xc2a06c, 2), PALE = S(0xe8ddce, 0, { g: 1.4 }), WHITE = S(0xfcfaf6, 0, { g: 26, a: 1 }), LIP_ = S(0xf8f4ee, 1, { a: .5, g: 8 }), TAN = S(0xc3a283, 8), GRID = S(0xa9a7ae, 8),
  RIB = S(0x6a504a, 1, { a: .42, moss: .34, g: .8 }), RIBDARK = S(0x4d3c3e, 1, { a: .42, moss: .22 }), RIBBLUE = S(0x67686e, 1, { a: .7, moss: .24 }), MOSS = S(0x5d4c40, 1, { a: .5, moss: .84, g: 5 }), STREAK = S(0x5c5650, 1, { a: .5, moss: .52, g: 1 }),
  PERF = S(0xe0d6cb, 3, { g: 1.5 }), STEEL = S(0xa7adb5, 4), BRONZE = S(0x7f5a41, 4), STONEWIN = S(0xd8cbb6, 4), GLASS = S(0x3b4447, 5), DARK = S(0x2b2523, 1, { a: .3 }), CONC = S(0xa79d8f, 0), PIER = S(0x6d6670, 8, { g: 1.2 }), PAVE = S(0xb8a78e, 10), BRASS = S(0x8a6a42, 0), SOFFIT = S(0xa37d5c, 2, { g: .6 });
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
  // [level, s, half width]. Positions follow the shared street plan, so walkers, shuttles and planting agree
  // with them; the deep bridge at -38 (level 4) and the wide deck at 72 (level 3) belong to the picture
  const BR = [[4, -38, 8], [3, 72, 24]];
  for (let i = BAY0 - 1; i <= BAY0 + 1; i++) for (const b of planOf(i).bridges) { const s = b.x + (i - BAY0) * 140;
    if ((b.level === 4 && Math.abs(s) < 60) || (b.level === 3 && s > 40 && s < 100)) continue; BR.push([b.level, s, b.w / 2]); }
  const gapsAt = k => BR.filter(b => b[0] === k).map(b => [b[1] - b[2], b[1] + b[2]]);
  for (const [k, s, w] of BR) { const y = k * 100; K.in(s); K.floor(s - w + .1, s + w - .1, -26.3, 26.3, y);
    if (s === -38) { K.box(s - w, s + w, y - 24, y, -26, 26, { side: RIBBLUE, top: PAVE }); K.box(s - w + .4, s + w - .4, y - 35, y - 24, -26, 26, { side: { ...RIBDARK, c: 0x7a5341 }, bottom: COP }); if (lod < 2) { const r = rng(5, 9); for (let i = 0; i < 46; i++) { const z = r.range(-25, 23), h = y - r.range(2, 33); K.box(s + w - .1, s + w + .04, h, h + .28, z, z + r.range(.6, 2.6), { X: LAMP }); } } }
    else { K.box(s - w, s + w, y - 2.6, y, -26, 26, { side: PALE, top: PAVE, bottom: COP }); K.box(s - w * .5, s + w * .5, y - 5, y - 2.6, -26, 26, { side: BRONZE_FASCIA, bottom: COP }); }
    K.in(null); if (lod < 2) for (const e of [-1, 1]) { K.in(s).box(s + e * w - .04, s + e * w + .04, y + 1.06, y + 1.12, -26, 26, BRASS); if (!lod) K.poly([[s + e * w, y, -26], [s + e * w, y, 26], [s + e * w, y + 1.06, 26], [s + e * w, y + 1.06, -26]], { m: 'pane', c: 0xffffff }); K.block(s + e * w - .06, s + e * w + .06, y, y + 1.1, -26, 26).in(null); }
    if (!lod || lod === 1) plants?.bridge(s, w, y);
  }
  for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) if (!(k === 3 && sg > 0)) rail(K, -210, 210, k * 100, sg * 26.15, lod, gapsAt(k));

  /* ---- ordinary blocks ---- */
  const free = (s, y) => 17 + 9 * Math.abs(Math.sin(s * .07 + y * .031));
  for (let k = 0; k < 5; k++) {
    blocks(K, -1, k, lod, plants, (s, y) => k === 4 ? 24 + free(s, y) * .4 : k === 3 && s > 136 && y < 342 ? 45.2 : free(s, y), 11); // keep the lookout stair clear
    if (k === 3) continue;
    blocks(K, 1, k, lod, plants, k === 4 ? s => s > -44 && s < 112 ? 44 : 30 : free, 12);
  }
  // a big hung cluster closes the far end of the northern side above the pool
  { const r = rng(77, 3); for (let i = 0; i < (lod > 2 ? 5 : 26); i++) { const s = r.range(-205, 10), w = r.range(5, 13), z = -r.range(13, 25), y = r.range(332, 388), h = r.range(8, 30); K.in(s).box(s - w, s + w, y, Math.min(y + h, 470), z, -44, { side: r.pick([PALE, STEEL, S(0xb7a7a4, 0), BRONZE, GRID]), bottom: COP, top: S(0x6b6040, 0, { moss: .7 }) }); } K.in(null); }

  /* ---- the hanging terrace, y = 316 ---- */
  const e = s => edgeAt(s);
  for (let i = -210; i < 210; i += 14) { const a = i, b = i + 14; for (const [p, q] of [[a, Math.min(b, 96)], [Math.max(a, 96), b]]) if (q > p) K.in((p + q) / 2).poly([[p, T - 1.9, e(p)], [q, T - 1.9, e(q)], [q, T - 1.9, 97.4], [p, T - 1.9, 97.4]].map(v => v), lodSoffit(p, q)); }
  K.in(null);
  // ribbed dark edge: real horizontal blades you can see out through, from the parapet down over the level 3 deck
  const eb = [[-210, -62], [96, 137], [137, 210]], blade = lod === 0 ? .62 : lod === 1 ? 1.24 : 0;
  const strip = (s0, s1, z0, z1, y0, y1, st) => { for (const [a, b] of spans(s0, s1)) { const za = z0 + (z1 - z0) * (a - s0) / (s1 - s0), zb = z0 + (z1 - z0) * (b - s0) / (s1 - s0); K.in((a + b) / 2).loft([[a, y0, za], [a, y1, za], [a, y1, za + .5], [a, y0, za + .5]], [[b, y0, zb], [b, y1, zb], [b, y1, zb + .5], [b, y0, zb + .5]], [st, st, st, st]).in(null); } };
  for (const [s0, s1] of eb) {
    const z0 = e(s0 + .01) - .75, z1 = e(s1 - .01) - .75;
    strip(s0, s1, z0, z1, T - 2.2, T + 1.05, RIB); strip(s0, s1, z0 - .12, z1 - .12, T + 1.05, T + 1.2, S(0xcdb5ad, 0));      // pale mauve coping
    if (blade) for (let y = T - 2.6; y > 285.6; y -= blade) strip(s0, s1, z0 + .05, z1 + .05, y - blade * .55, y, RIBPLAIN); else strip(s0, s1, z0, z1, 285.5, T - 2.2, RIB);
    if (lod < 2) for (let s = s0 + 5; s < s1; s += 12) K.in(s).box(s - .25, s + .25, 285.5, T - 1.9, e(s) - .3, e(s) + .5, { side: DARK }).in(null);
    for (const [a, b] of spans(s0, s1)) for (let s = a; s < b - .1; s += 6) K.block(s, Math.min(b, s + 6), T - 2, T + 1.2, Math.min(e(s), e(s + 6)) - .9, Math.max(e(s), e(s + 6)) - .3);
  }
  // pale facets and sunlit timber glimpsed under the plaza
  K.in(80).up([[104, 19], [90, 6], [88, 20]], 300, 303, [S(0xf2ede6, 0, { g: 3 }), PALE, PALE], WHITE, null, [[100, 19], [89, 17], [88, 20]]); K.box(58, 87, 300, 300.12, -24, 25, { top: S(0xe0bd8c, 2, { g: 9 }) }).in(null);
  /* plaza over the void with its long pool */
  { const P = PLAZA, q = P.pool, L = (a, b, z0, z1, y0, y1, st) => K.long(a, b, y0, y1, z0, z1, st), front = P.s1;
    L(P.s0, front, P.z0, 21, T - 6, T - 5.4, { bottom: COP, side: RIB, x: null, X: null });
    K.in(90).box(front - .5, front, T - 9.6, T - 1.2, P.z0, 16, { X: RIB, x: DARK, bottom: COP }); K.box(front - .5, front + 2.4, T - 1.2, T - .8, P.z0, 15.6, { side: S(0xcdb5ad, 0), top: BRASS, bottom: COP });
    K.box(front - 5, front - .5, T - 9.7, T - 9.5, P.z0, 16, { bottom: COP }); K.in(null);
    for (const [a, b] of spans(P.s0, front)) { K.in((a + b) / 2); K.box(a, b, T - 6, T + .9, P.z0 - .5, P.z0, { side: RIB, top: S(0xcdb5ad, 0) }); }
    K.in(null); L(P.s0, q.s0, P.z0, 21, T - .5, T, { top: PAVE }); L(q.s1, front, P.z0, 16.4, T - .6, T - .02, { top: S(0x5a4a30, 0, { moss: .8 }) }); L(q.s0, q.s1, P.z0, q.z0, T - .5, T, { top: PAVE, Z: CONC }); L(q.s0, q.s1, q.z1, 21, T - .5, T, { top: PAVE, z: CONC });
    // paved prows and lawn islands break the basin's straight sides
    for (const [pts, st] of [[[[89, 11], [89, 3], [58, 11]], PAVE], [[[60, -11.5], [22, -11.5], [30, -5], [50, -6.5]], TURF], [[[8, 11], [-24, 11], [-16, 3], [0, 5]], TURF], [[[-40, 11], [-40, -11.5], [-30, -11.5], [-34, 2], [-26, 11]], PAVE], [[[89, -11.5], [89, -5], [76, -11.5]], TURF]]) K.in(pts[0][0] - 1).up(pts, T - .5, T + (st === TURF ? .12 : 0), S(0xb8ab99, 0), st).in(null);
    for (const [a, b] of spans(q.s0, q.s1)) { K.in((a + b) / 2); const B = [[a, T - .22, q.z1], [b, T - .22, q.z1], [b, T - .22, q.z0], [a, T - .22, q.z0]]; K.poly(B, { m: 'water', c: 0xffffff, p: .05, moss: .02, a: 0, g: .8 }); }
    K.in(null); K.floor(P.s0, front - .6, P.z0 + .2, 26, T); K.block(P.s0, front, T, T + 1, P.z0 - .5, P.z0); K.block(front - .6, front, T, T + 1, P.z0, 15.5); K.block(P.s0 - .4, P.s0, T, T + 1, P.z0, 20); K.block(q.s0, q.s1, T, T + .8, q.z0, q.z1);
    K.in(-57).box(P.s0 - .4, P.s0, T - 6, T + 1, P.z0, 20, { side: RIB, top: PALE }).in(null);
  }
  // stair up from the level 3 hall
  { const { s0, s1, z0, z1 } = STAIR, n = lod ? 10 : 88; for (let i = 0; i < n; i++) { const a = s1 - (s1 - s0) * i / n, b = s1 - (s1 - s0) * (i + 1) / n, y = 300 + 16 * (i + 1) / n; K.in(170).box(b, a, y - (lod ? 1.7 : .5), y, z0 + .4, z1 - .4, { X: CONC, top: PAVE, bottom: COP }); }
    for (const z of [z0 + .2, z1 - .2]) { K.loft([[s1, 299.6, z - .2], [s1, 301.1, z - .2], [s1, 301.1, z + .2], [s1, 299.6, z + .2]], [[s0, 315.2, z - .2], [s0, 317.1, z - .2], [s0, 317.1, z + .2], [s0, 315.2, z + .2]], [COP, BRASS, COP, COP]); K.block(s0 + 2, s1, T, T + 1.1, z - .2, z + .2); }
    K.box(s1 - .3, s1, T - 1.9, T + 1.1, z0, z1, { side: PALE, top: BRASS }); K.block(s1 - .4, s1, T, T + 1.1, z0, z1); K.in(null); K.floor(s0, s1, z0 + .4, z1 - .4, 316, 300, 'x'); }
  // hall under the terrace: columns, warm ribs of light
  if (lod < 3) for (let s = -196; s <= 200; s += 28) for (const z of [49, 63, 80, 94]) { if (Math.abs(s - Math.round(s / 140) * 140) < 12 && z < 66) continue; if (s > STAIR.s0 - 3 && s < STAIR.s1 + 2 && z > 60 && z < 79) continue; K.in(s).up([[s - 1, z - .8], [s + 1, z - .8], [s + 1, z + .8], [s - 1, z + .8]], 300, 314.1, CONC, null, null, [[s - 2.4, z - 1.6], [s + 2.4, z - 1.6], [s + 2.4, z + 1.6], [s - 2.4, z + 1.6]]); K.block(s - 1.2, s + 1.2, 300, 304, z - 1, z + 1); }
  K.in(null); if (lod < 2) for (const z of [55, 71.5, 87]) K.long(-208, 156, 313.86, 313.96, z - .12, z + .12, { bottom: LAMP });

  /* ---- translucent southern skin behind the open grounds ---- */
  for (const [y0, y1, g] of [[300, 314, .62], [T, 384, 1]]) for (const [a, b] of spans(-210, 210)) K.in((a + b) / 2).poly([[b, y0, 97.35], [a, y0, 97.35], [a, y1, 97.35], [b, y1, 97.35]], SKIN(g));
  K.in(null);

  /* ---- overhead: copper bars, mossy walls, faceted pieces ---- */
  // main bar, thrust along the canyon and slightly down towards it
  { const A = [[92.5, 379.5, 44.6], [92, 365, 43.2], [90.6, 360, 47], [87.6, 347, 61], [88.6, 379.5, 59]], B = [[-30, 359, 28.5], [-30, 349, 27.4], [-29, 346, 31], [-26, 337, 48], [-26, 359, 48]];
    K.in(60).loft(A, B, [{ ...TAN, g: 6 }, LIP_, { ...COP, c: 0xb98256, g: 1.3 }, COP, S(0x6b4a38, 1, { a: .5, moss: .75 })], WHITE, PALE);
    if (lod < 2) { // perforated sheet let into the soffit
      const at = (t, w) => { const p = i => A[i].map((v, q) => v + (B[i][q] - v) * t), a = p(2), b = p(3); return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w - .1, a[2] + (b[2] - a[2]) * w]; };
      K.poly([at(.035, .80), at(.30, .80), at(.30, .16), at(.035, .16)], PERF, [-1, -.05, -.13]); K.poly([at(.31, .55), at(.42, .55), at(.42, .2), at(.31, .2)], { ...PERF, c: 0xa4633c }, [-1, -.05, -.13]); }
    // spout box beside it, open at the front, where the water leaves
    const f = FALL, C = COPDARK; K.box(88.2, 93.6, 356.5, 382, f.z + 2.6, f.z + 4.4, C); K.box(88.2, 89.2, 356.5, 382, f.z - 3.6, f.z + 2.6, C); K.up([[89.2, f.z - 4.6], [93.2, f.z - 4.6], [93.2, f.z - 3.5], [89.2, f.z - 3.5]], 354.5, 382, S(0xa06a48, 2), C, COP); K.box(88.2, 91.5, 380.5, 382, f.z - 3.6, f.z + 2.6, C); K.in(null); }
  // deep western-facing slab over the meadow and the ceilings behind the bar
  { const front = S(0x9a6545, 2, { g: 2 });
    K.in(120).loft([[210, 367, 61], [210, 352.2, 58.5], [210, 351, 85], [210, 367, 86]], [[96.5, 362, 63.2], [96.5, 350, 61.6], [96.5, 348.6, 85], [96.5, 362, 86]], [front, COP, null, null], null, front);
    K.loft([[96.5, 356, 65], [96.5, 343, 67], [96.5, 341.5, 83], [96.5, 356, 84]], [[40, 356, 58], [40, 344.6, 60], [40, 342, 83], [40, 356, 84]], [COPDARK, COP, null, null], COPDARK, front);
    K.in(-40).loft([[40, 361, 52], [40, 350, 50], [40, 348, 84], [40, 361, 84]], [[-120, 359, 47], [-120, 350, 45], [-120, 348, 84], [-120, 359, 84]], [TAN, COP, null, null], front, front);
    // mossy wall leaning out to meet the deck above
    K.in(120).loft([[210, 366, 63], [210, 384, 45], [210, 384, 70], [210, 366, 70]], [[96, 361, 65], [96, 384, 44.5], [96, 384, 70], [96, 361, 70]], [MOSS, null, null, null]);
    K.in(60).loft([[96, 361, 65], [96, 384, 44.5], [96, 384, 70], [96, 361, 70]], [[-34, 350, 50], [-34, 384, 40], [-34, 384, 70], [-34, 350, 70]], [MOSS, null, null, null], MOSS, PALE);
    K.in(-90).loft([[-34, 349, 48], [-34, 384, 45], [-34, 384, 70], [-34, 349, 70]], [[-120, 349, 45], [-120, 384, 45], [-120, 384, 70], [-120, 349, 70]], [S(0xcfbfae, 8), null, null, null]); K.in(null); }
  // piers
  for (const [s, z, w, d, st] of [[100, 77, 6.5, 5, PIER], [30, 69, 5, 5, S(0x7a6a5e, 0)], [-62, 76, 6, 5, PIER], [176, 86, 5, 4, PIER], [-172, 74, 6, 5, CONC]]) { K.in(s).up([[s - w, z - d], [s + w * .7, z - d], [s + w, z + d], [s - w * .8, z + d]], T - .5, 354, [st, { ...st, c: 0x8a7f7a }, st, st], null, null, [[s - w * 1.1, z - d * .8], [s + w * 1.25, z - d], [s + w * .8, z + d], [s - w, z + d]]); K.block(s - w, s + w, T, 344, z - d, z + d); } K.in(null);
  // the lift cores are bare shafts: above the terrace they get a fluted stone sleeve, clear of the lobbies
  for (const c of [-140, 0, 140]) { K.in(c); for (const e of [-1, 1]) { K.box(c + e * 9.5 - .35, c + e * 9.5 + .35, 315, 384, 42.9, 63, side(PIER, COP)); K.block(c + e * 9.5 - .35, c + e * 9.5 + .35, 316, 322, 42.9, 63); }
    K.box(c - 9.5, c + 9.5, 315, 384, 42.6, 43, side(PIER, COP)); K.box(c - 9.5, c + 9.5, 315, 384, 62.8, 63.2, side(PIER, COP)); K.block(c - 9.5, c + 9.5, 316, 322, 42.6, 43); K.block(c - 9.5, c + 9.5, 316, 322, 62.8, 63.2); } K.in(null);
  // blocks that hang below the level 4 deck for the rest of the terrace
  { const r = rng(31, 8); for (let s = -210; s < -122; s += r.range(11, 19)) { const w = r.range(12, 20), h = r.range(343, 362), z = r.range(20, 40); K.in(Math.min(s + w / 2, 205)).box(s, Math.min(s + w, -119), h, 384, z, 97, side(pickFace(r), COP)); } K.in(null); }
  // cantilevered balcony box: pale ribbed flank, golden moss flank, copper underneath
  { const f = [[55, 33], [44, 13.5], [27, 18.5], [30, 42], [50, 44]], g = [[52, 33], [42.5, 16.5], [29, 21], [30, 42], [50, 44]];
    K.in(40).up(g, 347.8, 358.6, [S(0xf0e6d6, 1, { a: .42, moss: .22, g: 5 }), S(0x9a7a44, 1, { a: .5, moss: .88 }), S(0x9a7a44, 1, { a: .5, moss: .8 }), COP, COP], S(0xc8b698, 10), COP, f); K.up([[46, 34], [39.5, 20], [31, 23], [33, 40]], 344.4, 347.8, COPDARK, null, COP);
    // faceted block with an open double-height room and a grey glazed facet
    const body = S(0xe0cdb2, 2, { g: 5 }), a = [[33, 35], [22, 15.5], [2, 14], [2, 43], [30, 43]], b = [[31, 38], [21, 19], [4, 13.2], [2, 43], [30, 43]];
    K.in(20).up(a, 362, 383.9, [COPDARK, body, S(0xf0e8dc, 0), body, body], null, COP, b); K.up([[31, 34.4], [23.6, 18.8], [23, 19.6], [29, 35]], 358.6, 371, [S(0x8f94a4, 8), PALE, null, null], null, null); K.up([[27, 30], [22.5, 21], [6, 14.6], [4, 26]], 349, 362, [S(0x8e8a90, 8), S(0xb59a7c, 0), WHITE, null], null, COP, [[31, 36], [22, 15.6], [2, 14.1], [2, 40]]);
    const c0 = [32.2, 366, 36.4], c1 = [27.4, 366, 27.6]; K.loft([[c0[0] + .5, 365.4, c0[2] - .25], [c0[0] + .2, 380, c0[2] + 1.2], [c0[0] - 1, 380, c0[2] + 2], [c0[0] - 1, 365.4, c0[2] + 1]], [[c1[0] + .6, 365.4, c1[2] - .35], [c1[0] + .3, 380, c1[2] + 1], [c1[0] - 1, 380, c1[2] + 2], [c1[0] - 1, 365.4, c1[2] + 1]], [S(0x8a5a3c, 6, { a: 9 }), null, null, null]);
    // wedge between the bar and the wall
    K.loft([[64, 364, 46], [58, 383.9, 42], [55, 364, 52]], [[34, 353, 34], [36, 364, 36], [32, 353, 42]], [S(0xc3a78c, 8, { g: 1.5 }), S(0xe8e0d8, 0, { g: 2 }), COP], S(0x77787c, 8), PALE); K.in(null); }
  // pale tower and the dark slab across the canyon
  K.in(-24).up([[-10, 12.6], [-13, 25.2], [-32, 25.4], [-33, 12.4]], 331, 478, [S(0xf4efe8, 0, { g: 5 }), S(0xe8e2da, 0, { g: 3 }), PALE, S(0xf2ede6, 0, { g: 5 })], PALE, COP, [[-14, 13.4], [-15, 25.2], [-32, 25.4], [-32, 12.6]]);
  K.up([[-6, 15], [-8, 25.2], [-13.5, 25.2], [-13, 14]], 368, 452, [S(0xddd5cc, 8), PALE, PALE, S(0xe8e2d8, 0)], PALE, COP);
  K.in(45).up([[56, -17.5], [56, -25.6], [34, -25.6], [36, -16.5]], 384, 478, [RIBDARK, RIBDARK, RIBDARK, RIBDARK], CONC, COP, [[53, -16], [56, -25.6], [34, -25.6], [37, -16]]).in(null);
  // golden wedge at the end of the pool
  K.in(-50).up([[-46, 2], [-46, 10], [-60, 14], [-60, -8], [-48, -8]], T, 353, [S(0xf6eedf, 0, { g: 9 }), S(0xe9dcc4, 0, { g: 3 }), PALE, GOLD, S(0xe0a95a, 2, { g: 7 })], GOLD, null, [[-49, 3], [-49, 7], [-58, 9], [-58, -3], [-51, -3]]); K.block(-60, -46, T, 330, -8, 13); K.in(null);
  // mass above the deck, dark and overgrown
  K.in(60).loft([[92, 414.2, 27], [92, 424, 17.5], [92, 484, 20], [92, 484, 46], [92, 414.2, 46]], [[4, 414.2, 27], [4, 430, 19], [4, 484, 24], [4, 484, 46], [4, 414.2, 46]], [COPDARK, STREAK, null, null, null], STREAK, S(0xcfc8c0, 8)).in(null);

  /* ---- basin that catches the fall below the edge ---- */
  K.in(118).up([[106, 26], [104, 8], [131, 5], [133, 26]], 256, 262.6, [RIBDARK, RIBDARK, RIBDARK, RIBDARK], null, COP, [[104, 26], [102, 6], [133, 3], [135, 26]]); K.poly([[104.5, 262.3, 25.6], [134.5, 262.3, 25.6], [132.6, 262.3, 3.5], [102.6, 262.3, 6.5]], { m: 'water', c: 0xffffff, p: .1, moss: -.4, a: .75, g: .5 }); K.in(null);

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
  // pale blocks and bridges stepping away down the canyon
  { const r = rng(91, 4); if (lod < 3) for (let i = 0; i < 34; i++) { const s = r.range(-205, -62), w = r.range(4, 12), z = r.range(13, 27), y = r.range(334, 380), h = r.range(6, 26), hi = z < 25.4 ? 440 : 383.9; K.in(s).box(Math.max(-210, s - w), s + w, y, Math.min(y + h * (r.chance(.3) ? 2.4 : 1), hi), z, hi > 400 ? 25.5 : 46, { side: r.pick([PALE, S(0xefe7da, 0, { g: 4 }), S(0xcdbba4, 8, { g: 2 }), { ...STEEL, g: 1.5 }, { ...BRONZE, g: 1 }, { ...GOLD, g: 1.5 }]), bottom: COP, top: TURF }); }
    for (const [s, y, w] of [[-92, 372, 3], [-128, 356, 4], [-150, 388, 3], [-178, 340, 5]]) K.in(s).box(s - w, s + w, y, y + 5, -30, 30, { side: S(0xd8cdbf, 0, { g: 2.5 }), bottom: COP, top: TURF }); K.in(null); }

  /* ---- roof ---- */
  for (const sg of [-1, 1]) for (const [a, b] of [[-196, -20], [-120, -20], [20, 110], [150, 200]]) { const [z0, z1] = mirror(50, 88, sg); if (lod < 3) K.long(a, b, 500, 500.35, z0, z1, { side: PALE, top: S(0x6a6638, 0, { moss: .95 }) }); K.floor(a, b, z0, z1, 500.35); }
  return K;
}
const RIBPLAIN = S(0x7a5a4e, 0, { moss: .30, g: 1 });
const lodSoffit = () => ({ ...SOFFIT, moss: 0 });
export const LOOK = { s0: 147.4, s1: 156.6, z1: -6, y: T + 11.9 };
export { LIP };
