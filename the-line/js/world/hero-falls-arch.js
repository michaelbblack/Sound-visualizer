// Water district, buildings: decks and bridges on the shared street plan, stepped blocks on the ordinary
// levels, the inhabited contour wall, the water parasols, the plaza's edges, stair, lift cores and lookout.
import { rng } from '../core/rng.js';
import { planOf } from '../layout.js';
import { Kit, spans, BAY0 } from './hero-falls-kit.js';
import { T, WATER, POURS, smooth, edgeAt, lipZ, noise, contour, gallery, STAIR, SLAB, WEIRS, MOON, poolOut, SLOTS, BANKS, STOREY, STOREYS, DISHES } from './hero-falls-land.js';

/* ---------- finishes ---------- */
const S = (c, p, o = {}) => ({ c, p, ...o });
export const COP = S(0xaf7f55, 2, { g: 1.1 }), COPDARK = S(0x75523d, 2, { g: .8 }), PALE = S(0xe8ddce, 0, { g: 1.4 }),
  RIB = S(0x6a504a, 1, { a: .42, moss: .34, g: .8 }),
  PERF = S(0xe0d6cb, 3, { g: 1.5 }), STEEL = S(0xa7adb5, 4), BRONZE = S(0x7f5a41, 4), STONEWIN = S(0xd8cbb6, 4), GLASS = S(0x3b4447, 5), DARK = S(0x2b2523, 1, { a: .3 }), CONC = S(0xa79d8f, 0), PAVE = S(0xbab1a2, 10), BRASS = S(0x8a6a42, 0), SOFFIT = S(0xa37d5c, 2, { g: .6 });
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
const BRONZE_FASCIA = S(0x6a5140, 0), TREAD = S(0xb7ab98, 0, { g: .6 });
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
      if (!lod && t > 7 && r.chance(.35)) { K.near(y + 14, y + 84, 70); const w = Math.min(b - a - 1, r.range(4, 12)), p = r.range(a + .4, b - w - .4), d = r.range(1.2, 3.4), zf = Math.max(lim - 1, out - d), q = y + h + r.range(1, t - 5.5); K.box(p, p + w, q, q + 4.4, ...Z(zf, out + .2), { side: r.pick([PALE, BRONZE_FASCIA, STEEL]), bottom: COP, top: PAVE }); K.box(p + .35, p + w - .35, q + .4, q + 4, ...Z(zf - .06, zf + .02), sg > 0 ? { z: ROOM } : { Z: ROOM }); K.quiet(k < 3); }
      if (out < 60) plants?.ledge(a, b, y + h + t, sg * out, sg, Math.min(9, t + h - 15), r);
      h += t;
    }
    a = b;
  }
  K.in(null);
}

const HALL = S(0x8b6a4e, 2, { g: .3 }), VEINED = S(0x6b5341, 1, { a: .7, moss: .30, g: 1 }), CEIL = S(0x7a5f48, 2, { g: .8 });
const PALEDARK = S(0x8c7a69, 0, { a: 1 }), FIN = S(0x8a6448, 2), FINDARK = S(0x4b3a30, 2), FINPALE = S(0xc2ac90, 0), COPE = S(0xe2d5bf, 0, { a: 1 });
const STAVE = S(0xa5744c, 2, { g: 1.3, a: 1 }), RIBWOOD = S(0x7d5539, 2, { g: 1, a: 1 }), BELLY = S(0x9c7050, 2, { g: 1 }), SHELL = S(0xd9cdb9, 0, { g: 1 }), NOSE = S(0xded2be, 0, { g: 1.2 }), INNER = S(0x8f6a4b, 2, { g: 1.4 });

/**
 * Water parasol: a slender trunk that opens like a trumpet into a dish. The curve r(h) starts vertical in the
 * trunk and is nearly flat at the rim. Staves line the underside between tapering ribs; 'rib' parasols are ribs alone.
 */
function parasol(K, [s0, z0, rim, R, kind], lod, base) {
  const r0 = .5 + R * .032, H = R * .78, under = rim - .8, seg = [56, 32, 18, 10][lod], n = [9, 6, 4, 3][lod], open = kind === 'rib', at = (a, r, y) => [s0 + Math.cos(a) * r, y, z0 + Math.sin(a) * r];
  const prof = t => { const h = t * H; return [r0 + (R - .3 - r0) * t ** 3.3, under - H + h]; }, ring = (r, y) => Array.from({ length: seg + 1 }, (_, i) => at(i / seg * 6.28319, r, y));
  const out = p => [p[0] - s0, -.6 * R, p[2] - z0], around = (rows, st, hint, v = false, q = R) => K.surf(rows, st, { hint, uv: (s, y, z, i, j) => v ? [i * R / n, j / seg * 6.283 * R] : [j / seg * 6.283 * q, y] });
  K.in(s0); // trunk, a little stouter at its foot
  around([[r0 * 1.7, base], [r0 * 1.25, base + 2.5], [r0 * 1.04, base + 8], [r0, under - H]].map(([r, y]) => ring(r, y)), SHELL, p => [p[0] - s0, 0, p[2] - z0], false, r0 * 1.2);
  if (!open) {
    around(Array.from({ length: n + 1 }, (_, i) => { const [r, y] = prof((i / n) ** .8); return ring(r, y); }), STAVE, out, true); K.quiet();
    around([[R - .3, under], [R - .06, under + .12], [R, under + .34]].map(([r, y]) => ring(r, y)), NOSE, p => [p[0] - s0, -R * .4, p[2] - z0]); around([[R, under + .34], [R, rim], [R - .12, rim + .05]].map(([r, y]) => ring(r, y)), NOSE, p => [p[0] - s0, .1, p[2] - z0]);
    if (lod < 3) { around([[R - .12, rim + .05], [R - .5, rim + .03], [R - .52, rim - .4]].map(([r, y]) => ring(r, y)), NOSE, () => [0, 1, 0]);
      if (kind !== 'water') K.surf([.02, R * .5, R - .5].map(r => ring(r, rim - .25)), S(0x5a4d30, 0, { moss: .95 }), { hint: [0, 1, 0], uv: (s, yy, z) => [s, z] });
      else { // still water a hand below the rim. uv = metres from the place where water arrives, so ripples can run out from it; the last fx is the size of the foam there (negative: a ring)
        const from = POURS.find(p => Math.abs(p.y - rim) < 1), out = POURS.filter(p => p.d[0] === s0), c = from ? [from.s, from.z] : [s0, z0], size = from ? from.w * from.d[3] * .8 : -2.6;
        const draw = (s, z) => { const a = Math.atan2(z - z0, s - s0), r = Math.hypot(s - s0, z - z0) / R; let k = 0; for (const p of out) { const d = Math.abs(Math.atan2(Math.sin(a - p.a), Math.cos(a - p.a))); k = Math.max(k, smooth(p.w + .10, p.w - .02, d) * smooth(.86, .99, r)); } return k; };
        K.surf((lod ? [.02, R * .5, R - .5] : [.001, .2, .4, .6, .78, .88, .95, 1].map(t => t * (R - .52))).map(r => ring(r, rim - .24)), { m: 'water' }, { hint: [0, 1, 0], uv: (s, yy, z) => [s - c[0], z - c[1]], fx: (s, yy, z) => [2, .42 * draw(s, z), .4, size] });
        if (lod < 2) for (const p of out) { const n = lod ? 4 : 8, arc = (r, y) => Array.from({ length: n + 1 }, (_, i) => { const a = p.a + (i / n * 2 - 1) * p.w; return [s0 + Math.cos(a) * r, y, z0 + Math.sin(a) * r]; });   // the sheet that slides over the rim
          const rows = [[R - .7, rim - .22], [R - .46, rim + .09], [R - .1, rim + .10], [R + .05, rim - .02], [R + .07, rim - .16]]; K.surf(rows.map(q => arc(...q)), { m: 'water' }, { hint: [0, 1, 0], uv: (s, yy, z, i, j) => [j / n * 2 * p.w * R, i * .16], fx: () => [0, .34, .7, .1] }); } } }
    K.quiet(false);
  }
  // ribs: thin blades standing off the staves, deepest where the dish leaves the trunk
  if (lod < 2) { K.quiet(!open); const count = Math.round(R * (open ? 4.4 : 3.6) / (lod ? 2 : 1)), m = lod ? 4 : open ? 6 : 7, t0 = open ? .02 : .2, w = open ? .11 : .07, L = [[], [], []];
    for (let i = 0; i < count; i++) { const a = i / count * 6.28319, c = Math.cos(a), d = Math.sin(a), inn = [], low = [];
      for (let j = 0; j <= m; j++) { const t = t0 + (1 - t0) * (j / m), [r, y] = prof(t), dep = (open ? .85 : .62) * (1 - .55 * t) + .1, k = Math.min(1, 3.3 * H / R * .3 / Math.max(t ** 2.3, .05)); inn.push([r + (open ? 0 : .02), y]); low.push([r + dep * Math.min(.95, k * .55), y - dep * (1 - .4 * Math.min(1, k))]); }
      const pt = ([r, y], e) => [s0 + c * r - d * e * w, y, z0 + d * r + c * e * w], face = (A, B, hint) => K.surf(A.map((_, j) => [A[j], B[j]]), RIBWOOD, { hint, uv: (s, y, z, p, q) => [p * R / m, q * .19] });
      for (const e of [-1, 1]) face(inn.map(p => pt(p, e)), low.map(p => pt(p, e)), [-d * e, 0, c * e]); face(low.map(p => pt(p, -1)), low.map(p => pt(p, 1)), [c, -1, d]); if (open && !lod) face(inn.map(p => pt(p, -1)), inn.map(p => pt(p, 1)), [-c, 1, -d]); } K.quiet(false); }
  if (open) for (const t of lod > 1 ? [1] : [.66, .84, 1]) { const [r, y] = prof(t), b = t === 1 ? .3 : .12; const q = [[r - b, y - .12], [r - b, y + .16], [r + b, y + .16], [r + b, y - .12]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; around([ring(...q[i]), ring(...q[j])], t === 1 ? NOSE : RIBWOOD, p => i === 1 ? [0, 1, 0] : i === 3 ? [0, -1, 0] : [(p[0] - s0) * (i ? 1 : -1), 0, (p[2] - z0) * (i ? 1 : -1)]); } }
  // light: a glowing collar where the trunk opens, washing the staves
  K.quiet(); if (lod < 3) { const y = under - H * .93; around([ring(r0 + .28, y), ring(r0 + .42, y + .42)], LAMP, p => [p[0] - s0, 0, p[2] - z0]); if (lod < 2) { around([ring(r0 + .02, y - .08), ring(r0 + .34, y)], BRONZE_FASCIA, () => [0, -1, 0]); around([ring(r0 + .46, y + .42), ring(r0 + .02, y + .46)], BRONZE_FASCIA, () => [0, 1, 0]); } }
  K.quiet(false).in(null); if (base >= T - 1) K.block(s0 - r0 * 1.5, s0 + r0 * 1.5, T - 2, T + 14, z0 - r0 * 1.5, z0 + r0 * 1.5);
}

/** The hall's closing wall: storeys whose curved edges carry on from the terraces and lean out as they rise. */
function contourWall(K, lod, plants) {
  const cut = SLOTS.flat().concat(-210, 210).sort((a, b) => a - b), st = [2.4, 5, 12, 30][lod], r = rng(5, 31);
  const WALLS = [S(0x7a5a40, 6, { a: 7.2 }), S(0x7a5a40, 6, { a: 7.2 }), GLASS, GLASS, S(0x6b4c37, 2, { g: 1.2 }), S(0x8a7560, 8, { g: 1 }), S(0x5d4636, 1, { a: .5, g: 1 })];
  for (let q = 0; q < cut.length; q += 2) { const a = cut[q], b = cut[q + 1];
    if (lod === 3) { K.sweep(a, b, st, s => [[T + 6, gallery(0, s)], [384, gallery(13, s)]], { ...STONEWIN, a: 4.4 }, { hint: [0, 0, -1] }); continue; }
    for (let n = 0; n < STOREYS; n++) { const y = 322 + n * STOREY, f = s => gallery(n, s), o = { hint: [0, -.2, -1], ease: true }, deep = 2.4 + .5 * (n % 3);
      if (n) { K.sweep(a, b, st, s => [[y - .36, f(s) + .30], [y - .20, f(s) + .02], [y + .10, f(s)], [y + .16, f(s) + .10]], n % 4 === 2 ? S(0xb98f62, 2, { g: 1.2 }) : NOSE, o);
        if (lod < 2) K.sweep(a, b, st, s => [[y - .36, f(s) + .3], [y - .34, f(s) + deep + 3]], INNER, { hint: [0, -1, 0], ease: true, uv: (s, yy, z) => [s, z] }); K.sweep(a, b, st, s => [[y + .16, f(s) + .1], [y + .15, f(s) + deep + 1]], PAVE, { hint: [0, 1, 0], ease: true }); }
      // rooms, glass and timber behind the walk, changing every few bays
      for (let s = a; s < b - .1;) { const w = Math.min(b - s, 7.2 * r.int(1, 4)), e = b - s - w < 3 ? b : s + w, W = WALLS[r.int(0, WALLS.length - 1)], o0 = s; K.sweep(s, e, lod ? 7.2 : 2.4, q => [[y + .1, f(q) + deep], [y + STOREY - .3, f(q) + deep]], W, { hint: [0, 0, -1], uv: (q, yy) => [q - o0, yy - y - .1] });
        const kind = r(); if (lod < 2 && n) { if (kind < .34) K.sweep(s + .3, e - .3, 2.4, q => [[y + .1, f(q) + .02], [y + 1.0, f(q) - .10]], S(0x6a4c38, 1, { a: .32, moss: r.chance(.5) ? .7 : 0, g: 1 }), { hint: [0, 0, -1] }); else K.sweep(s, e, 2.4, q => [[y + 1.12, f(q) + .05], [y + 1.2, f(q) + .05]], BRASS, { hint: [0, 0, -1] }); }
        if (lod < 2 && n && r.chance(.5)) for (let q = s + 1; q < e; q += lod ? 5 : 2.6) plants?.spill([q, y + .2, f(q) + .5], [0, -1], r, true); s = e; } }
    // no way behind the ground storey
    for (let s = a; s < b; s += 4) K.block(s, Math.min(b, s + 4), T, 330, gallery(0, s + 2) + 2.2, 97.4); }
  // blades in the tall gaps, and curved ribs under the ceiling that repeat the lines of the ground
  if (lod < 3) for (const [a, b] of SLOTS) { K.block(a, b, T, 330, 95, 97.4); for (let s = a + 2; s < b; s += 2) K.in(s).box(s - .1, s + .1, T + 6, 384, 94.6, 97.2, { side: FINPALE }).in(null); for (let y = T + 14; y < 384; y += 8.8) K.in(a + 1).box(a, b, y, y + .3, 94.2, 97.2, { side: BRONZE_FASCIA, bottom: COP, top: PAVE }).in(null); }
  if (lod < 2) for (let j = 0; j < 11; j++) { const f = s => 29 + j * 5 + (contour(Math.min(11, j), s) - contour(0, s) - j * 3.2) * .5 + 3.5 * Math.sin(s * .034 + j * .22), t = lod ? 7 : 3.5; for (const e of [-1, 1]) K.sweep(-210, 210, t, s => [[382.2, f(s) + e * .14], [384, f(s) + e * .14]], INNER, { hint: [0, 0, e] }); K.sweep(-210, 210, t, s => [[382.2, f(s) - .14], [382.2, f(s) + .14]], INNER, { hint: [0, -1, 0] }); }
  // light wells above the planted dishes and the source: roof daylight brought down through the deck
  if (lod < 3) for (const [s0, z0, , R, kind] of DISHES) if (kind === 'garden' || z0 === 50) { const c = (r, y) => Array.from({ length: 33 }, (_, i) => [s0 + Math.cos(i * .19635) * r, y, z0 + Math.sin(i * .19635) * r]), w = R * .42; K.in(s0).surf([c(.02, 383.7), c(w, 383.7)], SKIN(1.5), { hint: [0, -1, 0], uv: (s, y, z) => [s, z] }); K.surf([c(w, 383.9), c(w, 381.6), c(w + .35, 381.6), c(w + .35, 383.9)], NOSE, { hint: p => [0, -1, 0] }).in(null); }
}
export function architecture(lod, plants) {
  const K = new Kit();
  /* ---- decks, ground and edges on every level ---- */
  K.long(-210, 210, -1, 0, -44, 44, { top: S(0x8d8064, 10) }); K.floor(-210, 210, -44, 44, 0);
  for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) {
    const own = sg > 0 && k === 3, moss = sg > 0 && k === 4;
    K.over(moss).quiet(k < 3); deck(K, k, sg, lod, moss ? { closed: VEINED, soffit: CEIL } : own ? { soffit: HALL } : {}); K.over(false).quiet(false);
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
    K.over(k > 2).quiet(k < 3); blocks(K, -1, k, lod, plants, (s, y) => k === 4 ? 24 + free(s, y) * .4 : k === 3 && s > 136 && y < 342 ? 45.2 : s > 60 && s < 91 && k < 3 ? 27 : free(s, y), 11); // keep the lookout stair and the curtain of water clear
    if (k === 3) continue;
    blocks(K, 1, k, lod, plants, k === 4 ? s => s > -44 && s < 112 ? 44 : 30 : free, 12);
  }
  K.quiet(false);
  K.over(false);

  /* ---- the hanging ground: slab, parapets and the open screen of the hall below ---- */
  { const cut = [...new Set([...Array.from({ length: 31 }, (_, i) => -210 + 14 * i), 128, STAIR.s0, STAIR.s1])].sort((a, b) => a - b);   // open over the grand stair, so daylight falls down the flight
    const soffit = (p, q, f, g) => K.in((p + q) / 2).poly([[p, T - 1.9, f(p)], [q, T - 1.9, f(q)], [q, T - 1.9, g], [p, T - 1.9, g]], SOFFIT);
    for (let i = 1; i < cut.length; i++) { const p = cut[i - 1], q = cut[i]; if (p >= STAIR.s0 && q <= STAIR.s1) { soffit(p, q, edgeAt, STAIR.z0); soffit(p, q, () => STAIR.z1, 97.4); } else soffit(p, q, edgeAt, 97.4); } }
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

  /* ---- half-moon plaza over the void: a boat-shaped belly, pale edge, glass outside the weirs ---- */
  { const [a, b] = MOON, st = lod > 1 ? 14 : lod ? 6 : 3, weir = s => s > WEIRS[0][0] - .3 && s < WEIRS[2][1] + .3;
    K.sweep(a, b, st, s => { const l = lipZ(s), d = Math.min(3.6, (26 - l) * .11); return [[T - 1.1, l + .02], [T - 1.5 - d * .55, l + (26 - l) * .12], [T - 1.9 - d, l + (26 - l) * .4], [T - 1.9 - d * .7, l + (26 - l) * .75], [T - 1.9, 26]]; }, BELLY, { hint: [0, -1, -.1], uv: (s, y, z) => [s, z] });
    for (const [p, q, y] of [[a, WEIRS[0][0] - .4, T + .1], [WEIRS[0][0] - .4, WEIRS[2][1] + .4, WATER - .05], [WEIRS[2][1] + .4, b, T + .1]]) K.sweep(p, q, st, s => [[T - 1.1, lipZ(s) + .02], [T - .8, lipZ(s) - .06], [y - .06, lipZ(s) - .06], [y, lipZ(s)]], NOSE, { hint: [0, 0, -1] });
    { let s = WEIRS[0][0] - .4; for (const [p, q] of [...WEIRS, [WEIRS[2][1] + .4, 0]]) { if (p > s) { K.sweep(s, p, 2, v => [[WATER - .1, lipZ(v) - .02], [WATER + .14, lipZ(v) - .02], [WATER + .14, lipZ(v) + .42]], COPE, { hint: [0, .5, -1] }); } s = q; } }
    for (const [p, q] of [[a, WEIRS[0][0] - .5], [WEIRS[2][1] + .5, b]]) { if (lod < 2) K.sweep(p, q, st, s => [[T + 1.06, lipZ(s) - .05], [T + 1.13, lipZ(s) - .05], [T + 1.13, lipZ(s) + .05]], BRASS, { hint: [0, .3, -1] }); if (!lod) K.sweep(p, q, st, s => [[T + .1, lipZ(s)], [T + 1.06, lipZ(s)]], { m: 'pane' }, { hint: [0, 0, 1] }); }
    for (let s = a; s < b; s += 2) { const p = lipZ(s), q = lipZ(s + 2); K.block(s, s + 2, T - 1.6, T + 1.1, Math.min(p, q) - .12, Math.max(p, q) + .12); }
    K.in(74).box(SLAB.s0, SLAB.s1, T - .34, T + .03, SLAB.z0, SLAB.z1, { side: COPE, top: PAVE, bottom: CONC }).in(null); K.floor(SLAB.s0, SLAB.s1, SLAB.z0, SLAB.z1, T + .03);
    // stone troughs of planting that follow the pool, each with a timber bench along its open side
    if (lod < 3) for (const [p, q] of BANKS) { const f = s => poolOut(s) - 1.7, st2 = lod ? 3 : 1.2; K.quiet(); K.sweep(p, q, st2, s => [[T, f(s)], [T + .52, f(s) - .03], [T + .55, f(s) + .10], [T + .55, f(s) + .16], [T + .48, f(s) + .18]], COPE, { hint: [0, .3, -1] }); K.sweep(p, q, st2, s => [[T + .48, f(s) + .18], [T + .48, f(s) + .95]], S(0x4a3a26, 0, { moss: .9 }), { hint: [0, 1, 0] }); K.sweep(p, q, st2, s => [[T + .48, f(s) + .95], [T + .55, f(s) + .97], [T + .55, f(s) + 1.13], [T, f(s) + 1.15]], COPE, { hint: [0, .3, 1] });
      for (const [s, d] of [[p, -1], [q, 1]]) K.in(s).box(s - .09, s + .09, T, T + .55, f(s), f(s) + 1.14, { side: COPE, top: COPE }).in(null);
      if (lod < 2) { K.sweep(p + .5, q - .5, st2, s => [[T + .40, f(s) - .52], [T + .46, f(s) - .52], [T + .46, f(s) + .0]], FIN, { hint: [0, 1, -.2] }); K.sweep(p + .5, q - .5, st2, s => [[T + .08, f(s) - .30], [T + .40, f(s) - .34]], FINDARK, { hint: [0, 0, -1] }); }
      K.quiet(false); for (let s = p; s < q; s += 2) K.block(s, Math.min(q, s + 2), T, T + .5, f(s + 1) - .52, f(s + 1) + 1.15); }
  }
  // stair up from the level 3 hall
  { const { s0, s1, z0, z1 } = STAIR, n = lod ? 10 : 88; for (let i = 0; i < n; i++) { const a = s1 - (s1 - s0) * i / n, b = s1 - (s1 - s0) * (i + 1) / n, y = 300 + 16 * (i + 1) / n; K.in(170).box(b, a, y - (lod ? 1.7 : .5), y, z0 + .4, z1 - .4, { X: CONC, top: TREAD, bottom: COP }); }
    const tread = s => 300 + 16 * (s1 - s) / (s1 - s0), slab = { side: PALE, top: COPE, bottom: COP };
    for (const [z, e] of [[z0 + .2, -1], [z1 - .2, 1]]) {   // stringer, glass and handrail climb with the flight
      const seg = (y0, y1, w, st) => K.loft(...[s1, s0].map(s => [[s, tread(s) + y0, z - w], [s, tread(s) + y1, z - w], [s, tread(s) + y1, z + w], [s, tread(s) + y0, z + w]]), st);
      seg(-1.1, .22, .2, [CONC, COPE, CONC, COP]); if (lod < 2) seg(1.0, 1.07, .04, BRASS); if (!lod) K.poly([[s1, 300.2, z], [s0, 316.2, z], [s0, 317, z], [s1, 301, z]], { m: 'pane', c: 0xffffff });
      for (let s = s0; s < s1 - 1; s += 3) K.block(s, s + 3, tread(s + 3) - .6, tread(s) + 1.1, z - .12, z + .12);
      // round the opening above: a kerb with the full depth of the floor, and a balustrade on it
      const q = z + e * .4; K.box(s0, s1 + .5, T - 1.9, T + .16, Math.min(q - .2, q + .2), Math.max(q - .2, q + .2), slab);
      if (lod < 2) { K.box(s0, s1 + .3, T + 1.16, T + 1.23, q - .04, q + .04, BRASS); for (let s = s0 + .05; s < s1 + .3; s += 4.8) K.box(s - .03, s + .03, T + .16, T + 1.16, q - .03, q + .03, BRASS); }
      if (!lod) K.poly([[s0, T + .2, q], [s1 + .3, T + .2, q], [s1 + .3, T + 1.12, q], [s0, T + 1.12, q]], { m: 'pane', c: 0xffffff }); K.block(s0, s1 + .5, T, T + 1.2, q - .2, q + .2); }
    K.box(s1 + .1, s1 + .5, T - 1.9, T + .16, z0, z1, slab); K.box(s0 - .3, s0, T - 1.9, T - .01, z0 - .4, z1 + .4, { side: PALE, bottom: COP });
    if (lod < 2) { K.box(s1 + .26, s1 + .34, T + 1.16, T + 1.23, z0 - .2, z1 + .2, BRASS); if (!lod) K.poly([[s1 + .3, T + .2, z0], [s1 + .3, T + .2, z1], [s1 + .3, T + 1.12, z1], [s1 + .3, T + 1.12, z0]], { m: 'pane', c: 0xffffff }); }
    K.block(s1 + .1, s1 + .5, T, T + 1.2, z0, z1); K.in(null); K.floor(s0, s1, z0 + .4, z1 - .4, 316, 300, 'x'); }
  // hall under the terrace: columns, warm ribs of light
  if (lod < 3) for (let s = -196; s <= 200; s += 28) for (const z of [49, 63, 80, 94]) { if (Math.abs(s - Math.round(s / 140) * 140) < 12 && z < 66) continue; if (s > STAIR.s0 - 3 && s < STAIR.s1 + 2 && z > 42 && z < 58) continue; K.in(s).up([[s - 1, z - .8], [s + 1, z - .8], [s + 1, z + .8], [s - 1, z + .8]], 300, 314.1, CONC, null, null, [[s - 2.4, z - 1.6], [s + 2.4, z - 1.6], [s + 2.4, z + 1.6], [s - 2.4, z + 1.6]]); K.block(s - 1.2, s + 1.2, 300, 304, z - 1, z + 1); }
  K.in(null); if (lod < 2) for (const z of [55, 71.5, 87]) K.long(-208, 156, 313.86, 313.96, z - .12, z + .12, { bottom: LAMP });

  // planters with a bench along one side, and lit kiosks between the columns
  if (lod < 2) { K.near(300, 314, 200); for (const [a, b] of spans(-210, 210)) for (let s = a + 1; s < b - 1; s += 2.1) { const x = Math.abs(s - Math.round(s / 140) * 140); if (x < 12.6 || noise(s * .06 + 27, 31) < .52) continue; K.in(s).box(s, s + 2.1, 300, 300.5, 32.4, 35, { Z: S(0xa79a86, 0, { a: 1 }), z: S(0xa79a86, 0, { a: 1 }), top: S(0x3d3020, 0) }); K.box(s + .04, s + 2.06, 300.4, 300.46, 35, 35.55, { side: FINDARK, top: FIN, bottom: FINDARK }); K.block(s, s + 2.1, 300, 300.5, 32.4, 35.5); } }
  if (lod < 3) { const r = rng(61, 5); for (let s = -188; s < 200; s += 28) { if (Math.abs(s - Math.round(s / 140) * 140) < 22 || (s > STAIR.s0 - 14 && s < STAIR.s1 + 6) || r.chance(.25)) continue; const w = r.range(5, 9), h = r.range(3.6, 5.2), z0 = 57 + r.range(-2, 2), z1 = z0 + r.range(5, 9), st = r.pick([PALE, FIN, STEEL, S(0xb89a78, 8)]); K.in(s).box(s - w, s + w, 300, 300 + h, z0, z1, { side: { ...st, p: st === STEEL ? 0 : st.p }, top: FINDARK }); K.box(s - w + .4, s + w - .4, 300.3, 300 + h - .7, z0 - .04, z0 + .02, { z: ROOM }); K.box(s - w - .6, s + w + .6, 300 + h - .55, 300 + h - .35, z0 - 2, z0, { side: BRASS, bottom: FIN, top: FINDARK }); K.block(s - w, s + w, 300, 300 + h, z0, z1); } }
  K.near().in(null);

  K.over();
  /* ---- translucent southern skin behind the open grounds ---- */
  for (const [y0, y1, g] of [[300, 314, .3], [T, 384, .42]]) for (const [a, b] of spans(-210, 210)) K.in((a + b) / 2).poly([[b, y0, 97.35], [a, y0, 97.35], [a, y1, 97.35], [b, y1, 97.35]], SKIN(g));
  K.in(null);

  K.quiet(); contourWall(K, lod, plants); K.quiet(false);
  for (const d of DISHES) parasol(K, d, lod, d[1] > 73 ? T : T - .5);

  /* ---- the lift cores, dressed as stacked rooms: clear of the lobbies, stepping out at the flanks ---- */
  for (const c of [-140, 0, 140]) { const r = rng(c + 300, 21); K.in(c);
    K.box(c - 9.3, c + 9.3, 315, 384, 43.1, 43.5, { side: { ...STEEL, c: 0x8f8d8b, a: 6.2 } }); K.box(c - 9.3, c + 9.3, 315, 384, 62.8, 63.2, { side: { ...STONEWIN, a: 3.1 } }); K.block(c - 9.5, c + 9.5, 316, 326, 42.6, 43.4); K.block(c - 9.5, c + 9.5, 316, 326, 62.8, 63.2);
    for (const e of [-1, 1]) { K.box(c + e * 9.3, c + e * 9.6, 315, 384, 43.1, 63, { side: CONC }); K.block(c + e * 9.5 - .35, c + e * 9.5 + .35, 316, 326, 42.9, 63);
      for (let y = T + r.range(7, 10); y < 380;) { const h = r.range(3.2, 9.5), z0 = r.range(45, 52), z1 = z0 + r.range(6, 15), o = r.range(.8, 5.2), st = r.pick([STEEL, BRONZE, STONEWIN, PALE, S(0x8a7768, 8)]);
        K.box(c + e * 9.5, c + e * (9.5 + o), y, Math.min(y + h, 384), z0, z1, { side: { ...st, g: .6 }, bottom: COP, top: TURF });
        if (lod < 2 && h > 5) { const q = e > 0 ? 'X' : 'x', x = c + e * (9.5 + o); K.box(x - .02, x + .1 * e, y + .5, y + h - .7, z0 + .6, z1 - .6, { [q]: ROOM }); K.box(x, x + e * 1.4, y - .1, y + .12, z0, z1, { side: BRONZE_FASCIA, top: PAVE, bottom: COP }); }
        if (!lod) plants?.tuftRow(x0 => [c + e * (9.5 + o * .6), y + h, x0], z0, z1, r); y += h + (r.chance(.45) ? r.range(1.2, 4) : 0); } } } K.in(null);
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

  K.over();
  K.over(false);
  /* ---- roof ---- */
  for (const sg of [-1, 1]) for (const [a, b] of [[-196, -20], [-120, -20], [20, 110], [150, 200]]) { const [z0, z1] = mirror(50, 88, sg); if (lod < 3) K.long(a, b, 500, 500.35, z0, z1, { side: PALE, top: S(0x6a6638, 0, { moss: .95 }) }); K.floor(a, b, z0, z1, 500.35); }
  return K;
}
export const LOOK = { s0: 147.4, s1: 156.6, z1: -6, y: T + 11.9 };

