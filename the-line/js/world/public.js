// Public realm: structural decks, boulevards, bridges, galleries, the canyon
// floor and the roof terraces. Layout data is in public-plan.js, surfaces in
// public-materials.js, shapes in public-kit.js, furniture in public-furniture.js,
// signs in public-signs.js.
import { plan, variantOf } from '../layout.js';
import { BAY, bayAt, kindOf, EDGE, FACE, GLASS_IN, X_WEST, X_EAST } from '../config.js';
import { rng, hash } from '../core/rng.js';
import { Kit } from './public-kit.js';
import { MATS, FAR } from './public-materials.js';
import * as P from './public-plan.js';
import * as F from './public-furniture.js';
import { buildSigns, totem } from './public-signs.js';

export * from './public-plan.js';

const L = -70, R = 70, WATER = -.3;
const kerbMat = (v, k) => ['sand', 'white', 'bronze', 'concrete'][hash(v, k, 5) % 4];

/** Ranges of [-70,70] left after removing holes [[a,b],...] */
function gapsOut(holes, a = L, b = R) {
  const out = []; let x = a;
  for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) { if (h0 > x) out.push([x, Math.min(h0, b)]); x = Math.max(x, h1); }
  if (x < b) out.push([x, b]); return out.filter(([p, q]) => q - p > .05);
}

/* ---------------------------------------------------------------- decks */
function decks(K, lod) {
  for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const y = k * 100, z = a => s * a;
    K.flat('pave', L, R, z(EDGE), z(GLASS_IN), y);
    if (lod >= 3) {
      const face = (m, a, y0, y1) => s > 0 ? K.quad(m, [[R, y0, z(a)], [L, y0, z(a)], [L, y1, z(a)], [R, y1, z(a)]]) : K.quad(m, [[L, y0, z(a)], [R, y0, z(a)], [R, y1, z(a)], [L, y1, z(a)]]);
      face('white', EDGE, y - 1.4, y); face('dark', EDGE + .6, y - 14.8, y - 1.4); face('white', EDGE, y - 16, y - 14.8);
      K.flat('soffit', L, R, z(EDGE), z(60), y - 16, true); continue;
    }
    // slab edge, bottom slab, soffit and the lit recess where the sideways lifts run
    K.box('white', L, R, y - 1.25, y - .06, z(25.86), z(27.4), 'xX'); K.box('bronze', L, R, y - .06, y + .015, z(25.84), z(26.02), 'xX');
    K.box('white', L, R, y - 16, y - 14.9, z(25.86), z(32), 'xX'); K.flat('soffit', L, R, z(25.95), z(GLASS_IN), y - 16.004, true);
    if (lod < 2) K.flat('concrete', L, R, z(27.4), z(31.6), y - 1.25, true);
    K.box('concrete', L, R, y - 14.9, y - 1.25, z(31.6), z(32), 'xXyY' + (s > 0 ? 'Z' : 'z'));
    K.box('lamp', L, R, y - 1.5, y - 1.36, z(31.3), z(31.5), 'xX');
    const n = lod < 2 ? 20 : 10, p = 140 / n, zc = z(26.1);
    for (let i = 0; i < n; i++) {
      const x = L + p * (i + .5), up = i % 2 ? 1 : -1, w = lod < 2 ? .42 : .55;
      K.bar('light', [x, y - 14.9, zc], [x, y - 1.25, zc], w, .28);
      K.bar('light', [x, up > 0 ? y - 14.9 : y - 1.25, zc], [x + p, up > 0 ? y - 1.25 : y - 14.9, zc], w * .8, .24);
      if (lod < 1) {
        for (const yy of [y - 14.5, y - 1.65]) K.box('light', x - .62, x + .62, yy - .45, yy + .45, z(25.93), z(25.97), 'xXyY' + (s > 0 ? 'Z' : 'z'));
        K.box('concrete', x - .2, x + .2, y - 14.9, y - 1.25, z(31.3), z(31.6), 'yY' + (s > 0 ? 'Z' : 'z'));
        K.box('dark', x + 1.2, x + p - 1.2, y - 5.4, y - 2.5, z(31.45), z(31.6), 'xXyY' + (s > 0 ? 'Z' : 'z'));
        for (let q = 0; q < 5; q++) { const h = y - 5.3 + q * .56, A = [[x + 1.3, h, z(31.2)], [x + p - 1.3, h, z(31.2)], [x + p - 1.3, h + .36, z(31.44)], [x + 1.3, h + .36, z(31.44)]]; K.quad('light', s > 0 ? A.reverse() : A); }
      }
    }
    if (lod < 2) for (let i = 0; i < 20; i++) {   // soffit ribs, linear lights, jet fans
      const x = L + 7 * i + 3.5; K.box('sand', x - .25, x + .25, y - 16.7, y - 16, z(26.6), z(46), 'Y');
      K.box('lamp', x + 3.4, x + 3.55, y - 16.1, y - 16.0, z(27.5), z(43), 'Y');
      if (lod < 1 && i % 4 === 1 && Math.abs(x) > 12) for (const d of [-1.3, 1.3]) K.stamp('jet', x + 3.5 + d, y - 17.1, z(28.4), 0, k => jetFan(k, 0, 0, 0));
    }
  }
}
/** Ceiling-hung longitudinal jet fan, 0.6 m radius, blowing along the canyon */
function jetFan(K, x, y, z, r = .55, len = 2.6) {
  const n = 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, xx, q = r) => [xx, y + Math.cos(t) * q, z + Math.sin(t) * q];
    K.quad('light', [p(a, x - len / 2), p(b, x - len / 2), p(b, x + len / 2), p(a, x + len / 2)]); K.quad('dark', [p(b, x - len / 2 + .3), p(a, x - len / 2 + .3), p(a, x + len / 2 - .3), p(b, x + len / 2 - .3)]);
    if (i % 2) K.quad('dark', [p(a, x - .9, .1), p(b, x - .9, .1), p(b, x - .8, r), p(a, x - .7, r)]); }
  K.box('dark', x - .1, x + .1, y + r, y + 1.1, z - .1, z + .1); K.box('dark', x + .6, x + .8, y + r, y + 1.1, z - .1, z + .1);
}

/* ---------------------------------------------------- railings and beds */
/** Glass balustrade along x at depth z between xa and xb, or along z when axis is 'z' */
function rail(K, solid, axis, a, b, c, y, lod, h = 1.12) {
  if (b - a < .3) return;
  if (solid) solid.push(axis === 'x' ? { x0: a, x1: b, z0: c - .06, z1: c + .06, y0: y, y1: y + h } : { x0: c - .06, x1: c + .06, z0: a, z1: b, y0: y, y1: y + h });
  if (lod > 1) return;
  const Q = (m, p0, p1, y0, y1, w) => axis === 'x' ? K.box(m, p0, p1, y0, y1, c - w, c + w) : K.box(m, c - w, c + w, y0, y1, p0, p1);
  const G = (p0, p1) => K.quad('glass', axis === 'x' ? [[p0, y + .1, c], [p1, y + .1, c], [p1, y + h - .04, c], [p0, y + h - .04, c]] : [[c, y + .1, p0], [c, y + .1, p1], [c, y + h - .04, p1], [c, y + h - .04, p0]]);
  Q('bronze', a, b, y + h - .05, y + h, .045); Q('dark', a, b, y, y + .12, .06);
  if (lod) return G(a, b);
  const n = Math.max(1, Math.round((b - a) / 2.4)), p = (b - a) / n; for (let i = 0; i < n; i++) { G(a + i * p + .012, a + (i + 1) * p - .012); }
}
/** Kerbed bed with soil; seat: side of z (+1/-1/0) that carries a timber bench edge */
function bed(K, solid, b, y, h, mat, seat, lod) {
  const { x0, x1, z0, z1 } = b, t = .16;
  if (lod > 1) { K.box('soil', x0, x1, y, y + h, z0, z1, 'y'); return; }
  K.flat('soil', x0 + t, x1 - t, z0 + t, z1 - t, y + h - .06);
  K.box(mat, x0, x1, y, y + h, z0, z0 + t, 'y'); K.box(mat, x0, x1, y, y + h, z1 - t, z1, 'y'); K.box(mat, x0, x0 + t, y, y + h, z0 + t, z1 - t, 'yzZ'); K.box(mat, x1 - t, x1, y, y + h, z0 + t, z1 - t, 'yzZ');
  if (solid) solid.push({ x0, x1, z0, z1, y0: y, y1: y + h });
  if (seat && !lod) {
    const zi = seat > 0 ? z1 : z0, len = x1 - x0 - 1.6, n = Math.max(1, Math.floor(len / 3.6));
    for (let i = 0; i < n; i++) { const a = x0 + .8 + i * len / n + .25, c = x0 + .8 + (i + 1) * len / n - .25; F.slats(K, a, c, zi - seat * .1, zi + seat * .44, y + .44); K.box('dark', a + .3, a + .36, y, y + .4, zi, zi + seat * .4); K.box('dark', c - .36, c - .3, y, y + .4, zi, zi + seat * .4); K.box('lamp', a, c, y + .36, y + .39, zi, zi + seat * .05); }
    if (solid) solid.push({ x0: x0 + .8, x1: x1 - .8, z0: Math.min(zi, zi + seat * .42), z1: Math.max(zi, zi + seat * .42), y0: y, y1: y + .5 });
  }
}

/* -------------------------------------------------------------- bridges */
function bridge(K, v, b, lod, walk, solid) {
  const y = b.level * 100, a = b.x - b.w / 2, c = b.x + b.w / 2, E = EDGE + .04, m = (b.level + v) % 3;
  if (walk) walk.push({ x0: a, x1: c, z0: -EDGE - .5, z1: EDGE + .5, y });
  K.flat('pave', a, c, -E, E, y + .012);
  if (lod >= 3) { const d = b.kind === 'plaza' ? 5.5 : b.kind === 'garden' ? 3.4 : 1.5; return K.box('white', a, c, y - d, y, -E, E, 'YzZ'); }
  const N = lod > 1 ? 4 : lod ? 8 : 14, zi = i => -E + 2 * E * i / N;
  // a hung skin whose depth follows prof(t), t = 0 mid-span .. 1 at the abutment; ends inset by inset(t)
  const hull = (mat, mside, depth, inset, top = .06) => { for (let i = 0; i < N; i++) { const z0 = zi(i), z1 = zi(i + 1), t0 = Math.abs(z0 / E), t1 = Math.abs(z1 / E), y0 = y - depth(t0), y1 = y - depth(t1), i0 = inset(t0), i1 = inset(t1);
    K.quad(mat, [[a + i0, y0, z0], [c - i0, y0, z0], [c - i1, y1, z1], [a + i1, y1, z1]]);
    K.quad(mside, [[a, y - top, z0], [a + i0, y0, z0], [a + i1, y1, z1], [a, y - top, z1]]); K.quad(mside, [[c, y - top, z1], [c - i1, y1, z1], [c - i0, y0, z0], [c, y - top, z0]]); } };
  const edge = (mat, h) => { for (const [e, d] of [[a, 1], [c, -1]]) K.box(mat, e - d * .1, e + d * .22, y - h, y + .05, -E, E, 'zZ'); };
  const lights = (x0, x1, yy) => { if (lod < 1) for (const x of [x0, x1]) K.box('lamp', x - .03, x + .03, yy, yy + .05, -E, E, 'zZ'); };
  if (b.kind === 'slim') {
    // shallow haunched box girder, pale steel, ribs every few metres
    hull(m ? 'light' : 'white', m === 2 ? 'bronze' : m ? 'light' : 'white', t => .75 + 1.9 * t * t * t, t => b.w * (.26 - .1 * t)); edge(m ? 'light' : 'white', .5); lights(a + .28, c - .28, y + .02);
    if (lod < 1) { for (let i = 1; i < 26; i++) { const z = -E + i * 2 * E / 26, t = Math.abs(z / E); K.box('dark', a + .22, c - .22, y - .34 - t * .3, y - .06, z - .05, z + .05); }
      K.box('timber', b.x - b.w * .24, b.x + b.w * .24, y, y + .03, -E, E, 'yzZ'); }
    rail(K, solid, 'z', -E, E, a + .06, y, lod); rail(K, solid, 'z', -E, E, c - .06, y, lod);
  } else if (b.kind === 'garden') {
    // two storey-deep trusses in weathered bronze carry the planting; timber soffit between them
    const D = 3.6; for (const x of [a + .25, c - .25]) { K.box('bronze', x - .25, x + .25, y - .7, y + .1, -E, E, 'zZ'); K.box('bronze', x - .22, x + .22, y - D - .25, y - D + .25, -E, E, 'zZ');
      const n = lod > 1 ? 6 : 12, p = 2 * E / n; for (let i = 0; i < n; i++) { const z0 = -E + i * p, zm = z0 + p / 2; K.bar('bronze', [x, y - D + .2, z0], [x, y - .7, zm], .3, .3); K.bar('bronze', [x, y - .7, zm], [x, y - D + .2, z0 + p], .3, .3); } }
    K.flat('soffit', a + .4, c - .4, -E, E, y - D + .1, true); K.flat('dark', a + .4, c - .4, -E, E, y - .5, true);
    if (lod < 2) for (let i = 0; i < 9; i++) { const z = -E + (i + .5) * 2 * E / 9; K.box('lamp', b.x - .06, b.x + .06, y - D + .04, y - D + .1, z - 1.6, z + 1.6); K.box('bronze', a + .4, c - .4, y - D - .1, y - D + .1, z + 2.7, z + 3); }
    rail(K, solid, 'z', -E, E, a + .1, y, lod); rail(K, solid, 'z', -E, E, c - .1, y, lod); lights(b.x - 2.74, b.x + 2.74, y + .02);
    if (!lod) for (const e of [-1, 1]) { F.bench(K, solid, b.x + e * (b.w / 2 - 1.1), y, 0, Math.PI / 2 * -e, 3.2); }
  } else {
    // coffered plaza: deep ribs fanning from the abutments, bronze keel plates
    hull('sand', 'white', t => 2.2 + 4.2 * t * t, t => 3.2 - 1.6 * t); edge('white', 1.5);
    const nr = lod > 1 ? 3 : 7; for (let i = 0; i <= nr; i++) { const x = a + 2.6 + (b.w - 5.2) * i / nr; for (let j = 0; j < N; j++) { const z0 = zi(j), z1 = zi(j + 1), d0 = 2.2 + 4.2 * (z0 / E) ** 2, d1 = 2.2 + 4.2 * (z1 / E) ** 2; K.bar(i % 2 ? 'bronze' : 'white', [x, y - d0 - .1, z0], [x, y - d1 - .1, z1], .35, 1.1); } }
    if (lod < 2) for (let i = 0; i < nr; i++) { const x = a + 2.6 + (b.w - 5.2) * (i + .5) / nr; for (const z of [-12, -4, 4, 12]) K.box('lamp', x - 1, x + 1, y - 2.42 - 4.2 * (z / E) ** 2, y - 2.3 - 4.2 * (z / E) ** 2, z - .08, z + .08); }
    rail(K, solid, 'z', -E, E, a + .1, y, lod); rail(K, solid, 'z', -E, E, c - .1, y, lod);
    const q = P.plazaPools(v).find(p => p.level === b.level);
    if (lod < 2) {
      const h = .42; for (const [x0, x1, z0, z1] of [[q.x - q.hx, q.x + q.hx, -q.hz, -q.hz + .5], [q.x - q.hx, q.x + q.hx, q.hz - .5, q.hz], [q.x - q.hx, q.x - q.hx + .5, -q.hz + .5, q.hz - .5], [q.x + q.hx - .5, q.x + q.hx, -q.hz + .5, q.hz - .5]]) K.box('white', x0, x1, y, y + h, z0, z1, 'y');
      K.flat('water', q.x - q.hx + .5, q.x + q.hx - .5, -q.hz + .5, q.hz - .5, y + .33); if (solid) solid.push({ x0: q.x - q.hx, x1: q.x + q.hx, z0: -q.hz, z1: q.hz, y0: y, y1: y + .5 });
      if (!lod) { const r = rng(v, b.level, 71); for (let i = 0; i < 5; i++) K.rock('rock', q.x + r.range(-3, 3), y + .2, r.range(-2.4, 2.4), r.range(.4, 1), r.range(.3, .7), r.range(.4, 1), i + v);
        for (const e of [-1, 1]) for (const s of [-1, 1]) { F.bench(K, solid, q.x + e * 7.6, y, s * 2.2, e * Math.PI / 2, 3); F.lamp(K, solid, b.x + e * (b.w / 2 - 1.3), y, s * 13, false); }
        for (const [R0, R1] of [[8.6, 8.9], [12.4, 12.55]]) for (let i = 0; i < 40; i++) { const g = t => t / 40 * 6.2832, P2 = (t, R) => [q.x + Math.cos(t) * R, y + .018, Math.sin(t) * R * .92]; K.quad('dark', [P2(g(i), R0), P2(g(i + 1), R0), P2(g(i + 1), R1), P2(g(i), R1)]); }
        for (let i = 0; i < 16; i++) { const t = i / 16 * 6.2832; K.box('lamp', q.x + Math.cos(t) * 8.75 - .1, q.x + Math.cos(t) * 8.75 + .1, y, y + .03, Math.sin(t) * 8.05 - .1, Math.sin(t) * 8.05 + .1, 'y'); }
        for (const e of [-1, 1]) F.slot(K, solid, r, e > 0 ? 'market' : 'kiosk', q.x + e * (b.w / 2 - 6.6), y, 0, 5, 0, lod, true);
        for (const s of [-1, 1]) { F.cafe(K, solid, r, b.x, y, s * 23.2, Math.min(12, b.w - 22), 2.6, 0); } }
    }
  }
}
/** Rails on one deck edge, open at bridge heads */
function deckRails(K, v, lod, solid) {
  for (let k = 1; k <= 5; k++) { const holes = plan(v).bridges.filter(b => b.level === k).map(b => [b.x - b.w / 2, b.x + b.w / 2]);
    for (const s of [-1, 1]) for (const [a, b] of gapsOut(holes)) rail(K, solid, 'x', a, b, s * 26.1, k * 100, lod); }
}

/* ----------------------------------------------------------- waterfalls */
function waterfalls(K, v, kind, lod) {
  for (const f of P.falls(v)) {
    if (kind === 'harbour' && f.level === 0) continue;
    const L2 = f.level + 1, y = L2 * 100, x0 = f.x - f.dir * 1.2, H = f.yTop - f.yBot;
    if (f.from === 'aqueduct') {   // slim launder across the canyon with a weir cut in one side
      const w = 1.1, lo = y - 1.9, E = 26;
      K.box('light', x0 - w, x0 + w, lo, lo + .35, -E, E, 'zZ'); const sides = [-f.dir, f.dir];
      for (const d of sides) for (const [a, b] of d === f.dir ? [[-E, f.z - f.w / 2], [f.z + f.w / 2, E]] : [[-E, E]]) K.box('light', x0 + d * w - .1, x0 + d * w + .1, lo + .2, y - .45, a, b);
      K.flat('water', x0 - w, x0 + w, -E, E, f.yTop - .02); if (lod < 2) for (let i = -4; i <= 4; i++) K.box('dark', x0 - w - .16, x0 + w + .16, lo - .18, lo + .02, i * 5.8 - .15, i * 5.8 + .15);
    } else K.box('dark', x0 + f.dir * -.5, x0 + f.dir * 1, f.yTop - .5, f.yTop - .05, f.z - f.w / 2 - .3, f.z + f.w / 2 + .3);
    const xs = x0 + f.dir * 1.12, layers = lod < 1 ? 3 : lod < 2 ? 2 : 1, nv = lod < 1 ? 30 : lod < 2 ? 12 : 4;
    for (let l = 0; l < layers; l++) K.grid('fall', lod < 2 ? 6 : 1, nv, (i, j) => { const u = i / (lod < 2 ? 6 : 1), d = H * (j / nv) ** 1.5, w = f.w * (1 + d * .005) * (1 - l * .13);
      return [xs + f.dir * (2.4 * (1 - Math.exp(-d / 20)) + l * .3 * Math.min(1, d / 5)), f.yTop - d + (d < .01 ? .05 : 0), f.z + (u - .5) * w, [u * w, d, w, l * .37 + v * .13 + f.level * .7]]; });
    if (lod < 2) { const R = f.level ? 3.6 : 5.6, cx = f.x + f.dir * (f.level ? .9 : 1.6), y0 = f.level ? f.yBot + .012 : WATER + .015, zR = Math.min(R, f.level ? 3.9 : 4.6); K.quad('foam', [[cx - R, y0, f.z - zR], [cx - R, y0, f.z + zR], [cx + R, y0, f.z + zR], [cx + R, y0, f.z - zR]], [[-1, -1, R, v], [-1, 1, R, v], [1, 1, R, v], [1, -1, R, v]]); }
    if (lod < 2) { const n = lod ? 8 : 20, r = rng(v, f.level, 55); for (let i = 0; i < n; i++) { const high = i % 5 === 4; puff(K, f.x + f.dir * 1.8 + r.range(-3.5, 3.5), f.yBot + (high ? r.range(4, 16) : r.range(.2, 1.6)), f.z + r.range(-3.5, 3.5), high ? r.range(4, 7) : r.range(2.2, 4.5), r()); } }
  }
}
function puff(K, x, y, z, size, seed) { K.quad('mist', [[x, y, z], [x, y, z], [x, y, z], [x, y, z]], [[-1, -1, size, seed], [1, -1, size, seed], [1, 1, size, seed], [-1, 1, size, seed]]); }

/* ----------------------------------------------------------- light sails */
/** Leaf-shaped luminous membranes on cables high over the floor and the first two grounds */
function sails(K, v, kind, lod) {
  const fx = P.falls(v), r = rng(v, 77);
  for (const [lv, n, y0] of [[0, 6, 44], [1, 4, 130], [2, 2, 226]]) {
    if (kind === 'harbour' && !lv) continue;
    for (let i = 0; i < n; i++) {
      const x = -61 + 122 * (i + .5) / n + r.range(-4, 4), z = (i % 2 ? 1 : -1) * r.range(1.5, 4), y = y0 + r.range(-4, 7), len = r.range(9, 13), wid = r.range(5, 7.5); if (Math.abs(x) < 17 || fx.some(f => f.level <= lv && f.yTop > y && Math.abs(f.x - x) < 11)) continue;
      const nu = lod < 1 ? 14 : lod < 2 ? 6 : 2, nw = lod < 1 ? 6 : 2, half = u => Math.sin(Math.PI * Math.min(1, Math.max(0, .04 + u * .92))) ** .7;
      K.grid('sail', nu, nw, (a, b) => { const u = a / nu, w = b / nw * 2 - 1, h = half(u) * wid / 2; return [x + (u - .5) * len, y + 1.1 * (1 - w * w) * half(u) - .8 * Math.sin(u * 3.14), z + w * h, [u, b / nw, 1, 0]]; });
      if (lod < 2) { for (const e of [-1, 1]) for (const q of [-.3, .3]) K.bar('dark', [x + q * len, y - .5, z + e * half(.5 + q) * wid / 2], [x + q * len * .4, y + 7, e * 44], .06, .06);
        const m = 14, p = t => { const u = t < 1 ? t : 2 - t, e = t < 1 ? 1 : -1; return [x + (u - .5) * len, y - .8 * Math.sin(u * 3.14), z + e * half(u) * wid / 2]; }; for (let j = 0; j < m; j++) K.bar('light', p(j * 2 / m), p((j + 1) * 2 / m), .16, .12); }
    }
  }
}

/* ----------------------------------------------------------- boulevards */
const SLOTS = [-66.4, -56, -42, -28, -14, 14, 28, 42, 56, 66.4];
/** The furniture strip in front of the shops (|z| 38.6-43.2) and along the railing; also used on the canyon floor */
function boulevard(K, v, k, lod, solid) {
  const p = plan(v), y = k * 100;
  for (const s of [-1, 1]) {
    const r = rng(v, k, s, 31), bag = []; const next = () => { if (!bag.length) bag.push(...['cafe', 'cafe', 'market', 'lounge', 'kiosk', 'play', 'bikes', 'lounge', 'air', 'cafe'].map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(e => e[1])); return bag.pop(); };
    const portal = p.portals.filter(q => q.level === k && q.side === s);
    for (const cx of SLOTS) {
      const end = Math.abs(cx) > 60, half = end ? 3 : Math.abs(cx) < 20 ? 5.2 : 6, x = Math.abs(cx) < 20 ? cx + Math.sign(cx) * .9 : cx, rot = s > 0 ? Math.PI : 0;
      if (portal.some(q => x + half > q.x0 && x - half < q.x1)) continue;
      const t = end ? r.pick(['bikes', 'lounge', 'air']) : next(), z = s * 41;
      F.slot(K, solid, r, t, x, y, z, half, rot, lod);
    }
    for (let i = -5; i < 5; i++) { const x = i * 14 + 7; if (Math.abs(x) > 12) F.lamp(K, solid, x, y, s * 38.4, k <= 1, lod); }
    if (k && !lod) for (let i = -4; i <= 4; i++) { if (!i) continue; const x = i * 14; if (p.bridges.some(b => b.level === k && Math.abs(b.x - x) < b.w / 2 + 2.4)) continue;
      if (r.chance(.6)) F.bench(K, solid, x, y, s * 27.25, s > 0 ? Math.PI : 0, 2.4); else if (r.chance(.6)) F.scope(K, solid, x, y, s * 26.75, s); }
    // water rill beside the planting
    if (k && lod < 1 && hash(v, k, s, 9) % 3 === 0) for (const [a, b] of gapsOut([[-12, 12], ...p.bridges.filter(q => q.level === k).map(q => [q.x - q.w / 2 - 1, q.x + q.w / 2 + 1])])) { if (b - a < 6) continue;
      K.box('dark', a, b, y, y + .025, s * 31.05, s * 31.6, 'y'); K.flat('water', a + .08, b - .08, s * 31.13, s * 31.52, y + .03); }
  }
}
function galleries(K, v, lod, walk, solid) {
  for (const q of plan(v).portals) {
    const y = q.level * 100, s = q.side, w = q.x1 - q.x0, cx = (q.x0 + q.x1) / 2, z = a => s * a, r = rng(v, q.level, s, 61);
    if (walk) walk.push({ x0: q.x0 + .05, x1: q.x1 - .05, z0: Math.min(z(FACE - .5), z(96.9)), z1: Math.max(z(FACE - .5), z(96.9)), y });
    if (lod > 1) continue;
    rail(K, solid, 'x', q.x0, q.x1, z(96.6), y, lod); for (const x of [q.x0 + .25, q.x1 - .25]) K.box('lamp', x - .06, x + .06, y, y + .07, z(45), z(96));
    K.box('timber', q.x0 + 1.2, q.x1 - 1.2, y, y + .03, z(84), z(96.2), 'y');
    K.box('dark', q.x0, q.x1, y, y + .02, z(43.85), z(44.15), 'y');
    if (lod) continue;
    for (const e of [-.3, .3]) { F.bench(K, solid, cx + e * w, y + .03, z(92.8), s > 0 ? 0 : Math.PI, 3.2); F.bench(K, solid, cx + e * w, y, z(60), Math.PI / 2, 3); F.bench(K, solid, cx + e * w, y, z(72), Math.PI / 2, 3); }
    F.scope(K, solid, cx + 2, y + .03, z(95.6), -s); F.scope(K, solid, cx - 2.6, y + .03, z(95.6), -s);
    F.pot(K, solid, cx - w * .3, y, z(66), 1.1); F.pot(K, solid, cx + w * .3, y, z(66), 1.1); F.pot(K, solid, cx - w * .3, y, z(52), .9); F.pot(K, solid, cx + w * .3, y, z(52), .9);
    // a shallow rill down the middle, planters and long tables either side of it
    for (const e of [-1, 1]) K.box('dark', cx + e * .55, cx + e * .75, y, y + .05, z(47), z(82), 'y'); K.box('dark', cx - .75, cx + .75, y, y + .05, z(46.8), z(47), 'y'); K.box('dark', cx - .75, cx + .75, y, y + .05, z(82), z(82.2), 'y'); K.flat('water', cx - .55, cx + .55, z(47), z(82), y + .035);
    for (const e of [-1, 1]) for (const a of [50, 57, 64, 71, 78]) F.planter(K, solid, cx + e * 2.1, y, z(a), .55, 1.6);
    for (const e of [-1, 1]) for (const a of [54, 66]) F.longTable(K, solid, cx + e * w * .22, y, z(a)); K.box('timber', cx - w * .5 + 1.2, cx + w * .5 - 1.2, y, y + .02, z(84), z(84.3), 'y');
    if (w > 24) F.cafe(K, solid, r, cx, y + .03, z(88), 15, 5, 0);
  }
}
function deckBeds(K, v, lod, solid) {
  for (const b of plan(v).beds) {
    if (b.level === 0) continue; const y = b.level * 100;
    if (b.level === 5 && Math.abs(b.z0) > 60) { lawnBed(K, v, b, lod); continue; }
    bed(K, solid, b, y, b.level === 5 ? P.ROOF_KERB_H + .02 : P.KERB_H, kerbMat(v, b.level), b.level < 5 ? b.side : 0, lod);
  }
  for (const b of P.bridgeBeds(v)) bed(K, solid, b, b.level * 100, b.y - b.level * 100 + .06, b.bridge === 'garden' ? 'bronze' : 'white', 0, lod);
}
function lawnBed(K, v, b, lod) {
  const h = P.ROOF_KERB_H, y = 500, st = lod < 1 ? 1.6 : 5; if (lod > 1) return K.box('lawn', b.x0, b.x1, y, y + .7, b.z0, b.z1, 'y');
  for (const [x0, x1, z0, z1] of [[b.x0, b.x1, b.z0, b.z0 + .2], [b.x0, b.x1, b.z1 - .2, b.z1], [b.x0, b.x0 + .2, b.z0, b.z1], [b.x1 - .2, b.x1, b.z0, b.z1]]) K.box('sand', x0, x1, y, y + h, z0, z1, 'y');
  const nu = Math.ceil((b.x1 - b.x0) / st), nv = Math.ceil((b.z1 - b.z0) / st);
  K.grid('ground', nu, nv, (i, j) => { const x = b.x0 + .2 + (b.x1 - b.x0 - .4) * i / nu, z = b.z0 + .2 + (b.z1 - b.z0 - .4) * j / nv, e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); return [x, P.bedY(v, b, x, z), z, [-9, -9, -9, -1.6 + 1.3 * P.noise(x * .2, z * .2)]]; });
  if (!lod) { const r = rng(v, b.x0 * 7 | 0, 12); for (let i = 0; i < 3; i++) { const x = r.range(b.x0 + 3, b.x1 - 3), z = r.range(b.z0 + 3, b.z1 - 3), q = r.range(.5, 1.5); K.rock('rock', x, P.bedY(v, b, x, z), z, q * 1.3, q * .8, q, i + v); } }
}

/* --------------------------------------------------------- canyon floor */
const Z_FINE = (() => { const o = []; for (let z = -44; z < -7; z += (z < -32 || z >= -26) && z !== -44 ? 1 : 2) o.push(z); for (let z = -7; z <= 7; z += .5) o.push(z); return [...new Set([...o, ...o.map(z => -z), -45, 45, -32, 32])].sort((a, b) => a - b); })();
const Z_MID = [-45, -32, -28, -25, -23, -20.5, -18, -16, -12, -7, -5, -3.5, -2, 0, 2, 3.5, 5, 7, 12, 16, 18, 20.5, 23, 25, 28, 32, 45];
function floor(K, v, lod, walk, solid) {
  if (lod >= 2) { K.flat('ground', L, R, -32, 32, 0); K.flat('pave', L, R, -45, -32, .01); K.flat('pave', L, R, 32, 45, .01); if (lod === 2) K.flat('water', L, R, -1.7, 1.7, .05); return; }
  const Z = lod ? Z_MID : Z_FINE, nu = lod ? 40 : Kit.lite ? 70 : 100;
  K.grid('ground', nu, Z.length - 1, (i, j) => { const x = L + 140 * i / nu, z = Z[j], f = P.floorField(v, x, z); return [x, f.y, z, [f.path, f.pave, f.water, f.bed]]; });
  const span = x => { const s = P.streamAt(v, x); let a = s.z - s.hw - .9, b = s.z + s.hw + .9; for (const q of P.floorPools(v)) { const t = 1 - ((x - q.x) / (q.rx + 1.4)) ** 2; if (t > 0) { const h = (q.rz + .9) * Math.sqrt(t); a = Math.min(a, q.z - h); b = Math.max(b, q.z + h); } } return [a, b]; };
  K.grid('water', nu, 3, (i, j) => { const x = L + 140 * i / nu, [a, b] = span(x); return [x, WATER, a + (b - a) * j / 3]; });
  if (walk) { for (const s of [-1, 1]) walk.push({ x0: L, x1: R, z0: s > 0 ? 32 : -44.4, z1: s > 0 ? 44.4 : -32, y: 0 }); }
  const r = rng(v, 401), pl = plan(v), pools = P.floorPools(v), nearFb = (x, d) => pl.footbridges.some(f => Math.abs(f.x - x) < d);
  for (const f of pl.footbridges) footbridge(K, f, lod, walk, solid);
  if (lod < 1) {
    for (const s of [-1, 1]) for (let x = -69.5; x < 70; x += r.range(.9, 2.3)) {   // stone edges, heavier round the pools
      if (nearFb(x, 2.6)) continue; const [a, b] = span(x), z = (s > 0 ? b - .35 : a + .35), big = pools.some(q => Math.abs(q.x - x) < 11), q = r.range(.25, .6) * (big ? 1.7 : 1); K.rock('rock', x, -.12, z + r.range(-.2, .2), q * r.range(1, 1.7), q * r.range(.6, 1.1), q, r() * 99, q > .7 ? 2 : q > .35 ? 1 : 0); }
    for (const q of pools) { for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r.range(.2, .75), g = r.range(.5, 1.5); K.rock('rock', q.x + Math.cos(a) * d * q.rx, -.45, q.z + Math.sin(a) * d * q.rz, g * 1.3, g * .95, g, i * 7 + v, 2); } }
    for (let n = 0, m = 0; n < 40 && m < 2; n++) {   // stepping stones
      const x = (m ? 1 : -1) * r.range(14, 66); if (nearFb(x, 6) || pools.some(q => Math.abs(q.x - x) < 13)) continue; const t = P.streamAt(v, x), a = t.z - t.hw - 1, b = t.z + t.hw + 1, c = Math.ceil((b - a) / .82); m++;
      for (let i = 0; i < c; i++) K.lathe('rock', x + r.range(-.12, .12), a + (i + .5) * (b - a) / c, [[.36, -.7], [.42, -.12], [.4, -.03], [0, -.01]], 7, r.range(1, 1.4), 1);
      walk?.push({ x0: x - .55, x1: x + .55, z0: a, z1: b, y: -.02 });
    }
    const beds = pl.beds.filter(b => !b.level);
    for (const b of beds) for (let i = 0, n = b.z1 - b.z0 > 8 ? 5 : 2; i < n; i++) { const x = r.range(b.x0 + 1, b.x1 - 1), z = r.range(b.z0 + .8, b.z1 - .8), q = r.range(.35, 1.25); K.rock('rock', x, P.floorY(v, x, z) - .05, z, q * r.range(1, 1.6), q * r.range(.7, 1.1), q, r() * 99, q > .7 ? 2 : 1); if (q > .7) solid?.push({ x0: x - q * .8, x1: x + q * .8, z0: z - q * .7, z1: z + q * .7, y0: -1, y1: P.floorY(v, x, z) + q * .7 }); }
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const x = r.range(-66, 66), z = s * r.range(16.6, 24.4), f = P.floorField(v, x, z), q = r.range(.4, 1.1); if (f.path > -1.5 || f.pave > -1.5) continue; K.rock('rock', x, f.y, z, q * 1.4, q * .8, q, i + v * 3); }
  }
  for (const f of P.floorFeatures(v)) F.feature(K, solid, rng(v, f.x | 0), f, lod);
  if (lod < 1) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const x = -64 + i * 18 + r.range(-3, 3); if (Math.abs(x) < 13) continue; const z = s * (P.pathAt(v, s, x) + 1.9); if (P.floorField(v, x, z).pave > -.5 || nearFb(x, 3)) continue; F.bollard(K, x, P.floorY(v, x, z), z); if (i % 3 === 1) F.bench(K, solid, x + 2, P.floorY(v, x, z), z + s * .3, s > 0 ? Math.PI : 0, 2.2); }
  for (const s of [-1, 1]) for (const x of [-20.5, 22.5]) F.ventTower(K, solid, x, 0, s * 33.6, lod);
}
function footbridge(K, f, lod, walk, solid) {
  const a = f.x - 2, b = f.x + 2, pts = [[-6.6, 0], [-1.6, .62], [1.6, .62], [6.6, 0]];
  for (let i = 0; i < 3; i++) { const [z0, y0] = pts[i], [z1, y1] = pts[i + 1]; walk?.push({ x0: a, x1: b, z0, z1, y: y0 + .03, y1: y1 + .03, axis: 'z' });
    K.quad('timber', [[a, y0 + .03, z0], [a, y1 + .03, z1], [b, y1 + .03, z1], [b, y0 + .03, z0]]); K.quad('timber', [[a, y0 - .2, z0], [b, y0 - .2, z0], [b, y1 - .2, z1], [a, y1 - .2, z1]]);
    for (const x of [a, b]) { K.bar('bronze', [x, y0 - .12, z0], [x, y1 - .12, z1], .14, .36); K.bar('bronze', [x, y0 + 1.05, z0], [x, y1 + 1.05, z1], .06, .06);
      if (!lod) { const n = Math.round((z1 - z0) / 1.6); for (let j = 0; j <= n; j++) { const t = j / n, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t; K.box('bronze', x - .015, x + .015, y, y + 1.05, z - .025, z + .025); } for (const h of [.3, .55, .8]) K.bar('light', [x, y0 + h, z0], [x, y1 + h, z1], .012, .012); } } }
  for (const x of [a, b]) solid?.push({ x0: x - .05, x1: x + .05, z0: -6.6, z1: 6.6, y0: 0, y1: 1.6 });
}

/* ----------------------------------------------------------------- roof */
function roof(K, v, lod, walk, solid) {
  const y = 500, r = rng(v, 555);
  if (lod < 2) for (const s of [-1, 1]) { K.box('sand', L, R, y, y + .42, s * 95.8, s * 96.2, 'xXy'); K.quad('glass', [[L, y + .42, s * 96], [R, y + .42, s * 96], [R, y + 1.24, s * 96], [L, y + 1.24, s * 96]]); K.box('bronze', L, R, y + 1.24, y + 1.29, s * 95.95, s * 96.05, 'xX');
    solid?.push({ x0: L, x1: R, z0: s > 0 ? 95.8 : -96.2, z1: s > 0 ? 96.2 : -95.8, y0: y, y1: y + 1.3 });
    if (!lod) for (let i = -4; i <= 4; i++) { F.bench(K, solid, i * 14 + 7, y, s * 95.35, s > 0 ? 0 : Math.PI, 2.6); if (i % 2) F.lamp(K, solid, i * 14, y, s * 90.6, false); } }
  const kinds = ['court', 'pool', 'solar', 'shade', 'pergola', 'solar', 'shade', 'court'].map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
  let n = 0; for (const s of [-1, 1]) for (const cx of [-55, -28, 28, 55]) F.roofFeature(K, solid, r, kinds[n++], cx, y, s * 55, lod);
}

/* ------------------------------------------------------------ assembly */
function walks(walk) {
  for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const y = k * 100, Z = (a, b) => s > 0 ? { z0: a, z1: b } : { z0: -b, z1: -a };
    walk.push({ x0: L, x1: R, ...Z(EDGE, FACE), y });
    if (k === 5) walk.push({ x0: L, x1: -9, ...Z(FACE, 62), y }, { x0: 9, x1: R, ...Z(FACE, 62), y }, { x0: L, x1: R, ...Z(62, 97), y });
  }
}
export function buildVariant(v, lod, kind) {
  if (kind === 'gate') return null;
  const K = new Kit(MATS, lod >= 2 ? FAR : null), near = lod === 0, walk = near ? [] : null, solid = near ? [] : null, land = kind !== 'harbour';
  if (lod >= 2) { K.mats = MATS; }
  decks(K, lod); for (const b of plan(v).bridges) bridge(K, v, b, lod, walk, solid);
  if (land) floor(K, v, lod, walk, solid);
  if (lod < 3) { waterfalls(K, v, kind, lod); sails(K, v, kind, lod); deckBeds(K, v, lod, solid); roof(K, v, lod, walk, solid); }
  if (lod < 2) {
    deckRails(K, v, lod, solid); galleries(K, v, lod, walk, solid);
    for (let k = land ? 0 : 1; k < 5; k++) { boulevard(K, v, k, lod, solid); }
    if (!lod) for (let k = land ? 0 : 1; k <= 5; k++) for (const s of [-1, 1]) for (const x of [-12.2, 12.2]) totem(K, solid, x, k * 100, s * 38.9);
  }
  if (near) walks(walk);
  return { meshes: K.meshes(), walk, solid };
}

/** Floors that are not flat: canyon floor and roof lawns, for chunks.extraGround */
export function groundAt(X, z, ymax) {
  if (X < X_WEST || X > X_EAST) return null;
  const i = bayAt(X); return P.groundHeight(variantOf(i), kindOf(i), Math.max(-70, Math.min(70, X - i * BAY)), z, ymax);
}
export async function create(ctx) {
  Kit.lite = (ctx.q?.density ?? 1) < .8 ? 1 : 0;
  ctx.chunks?.extraGround.push(groundAt);
  return { name: 'public', buildVariant, buildBay: (i, lod) => lod === 0 && kindOf(i) !== 'gate' ? buildSigns(i) : null,
    bridgeBeds: P.bridgeBeds, bedY: P.bedY, falls: P.falls, streamAt: P.streamAt, floorY: P.floorY, groundAt };
}
