// Public realm: structural decks, boulevards, bridges, galleries, the canyon
// floor and the roof terraces. Layout data is in public-plan.js, surfaces in
// public-materials.js, deck edges and bridges in public-edges.js, shapes in
// public-kit.js, furniture in public-furniture.js,
// signs in public-signs.js.
import { plan, variantOf } from '../layout.js';
import { BAY, bayAt, kindOf, EDGE, FACE, X_WEST, X_EAST } from '../config.js';
import { rng, hash } from '../core/rng.js';
import { Kit } from './public-kit.js';
import { MATS, FAR, LITE, NEAR } from './public-materials.js';
import { decks, rail, bridge } from './public-edges.js';
import * as P from './public-plan.js';
import * as F from './public-furniture.js';
import { buildSigns, totem } from './public-signs.js';
import { loadFigures, Crowd } from './hero-park-people.js';

export * from './public-plan.js';

const L = -70, R = 70, WATER = -.3;
let figures = null;                                 // posed people for the galleries
const kerbMat = (v, k) => ['sand', 'white', 'bronze', 'concrete'][hash(v, k, 5) % 4];

/** Ranges of [-70,70] left after removing holes [[a,b],...] */
function gapsOut(holes, a = L, b = R) {
  const out = []; let x = a;
  for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) { if (h0 > x) out.push([x, Math.min(h0, b)]); x = Math.max(x, h1); }
  if (x < b) out.push([x, b]); return out.filter(([p, q]) => q - p > .05);
}

/* ---------------------------------------------------- railings and beds */
/** Kerbed bed with soil; seat: side of z (+1/-1/0) that carries a timber bench edge */
function bed(K, solid, b, y, h, mat, seat, lod) {
  const { x0, x1, z0, z1 } = b, t = .16;
  if (lod > 1) { K.box('soil', x0, x1, y, y + h, z0, z1, 'y'); return; }
  K.box(mat, x0, x1, y, y + h, z0, z1, 'yY' + (lod ? 'xX' : '')); K.flat(mat, x0, x1, z0, z0 + t, y + h); K.flat(mat, x0, x1, z1 - t, z1, y + h); K.flat('soil', x0, x1, z0 + t, z1 - t, y + h - .012);
  if (solid) solid.push({ x0, x1, z0, z1, y0: y, y1: y + h });
  if (seat && !lod) K.near(Math.round(y / 100), () => {
    const zi = seat > 0 ? z1 : z0, len = x1 - x0 - 1.6, n = Math.max(1, Math.floor(len / 3.6));
    for (let i = 0; i < n; i++) { const a = x0 + .8 + i * len / n + .25, c = x0 + .8 + (i + 1) * len / n - .25; F.slats(K, a, c, zi - seat * .1, zi + seat * .44, y + .44); K.box('dark', a + .3, a + .36, y, y + .4, zi, zi + seat * .4); K.box('dark', c - .36, c - .3, y, y + .4, zi, zi + seat * .4); K.box('lamp', a, c, y + .36, y + .39, zi, zi + seat * .05); }
    if (solid) solid.push({ x0: x0 + .8, x1: x1 - .8, z0: Math.min(zi, zi + seat * .42), z1: Math.max(zi, zi + seat * .42), y0: y, y1: y + .5 });
  });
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

/* ----------------------------------------------------------- boulevards */
const SLOTS = [-66.4, -56, -42, -28, -14, 14, 28, 42, 56, 66.4];
/** The furniture strip in front of the shops (|z| 38.6-43.2) and along the railing; also used on the canyon floor */
function boulevard(K, v, k, lod, solid) {
  const p = plan(v), y = k * 100;
  for (const s of [-1, 1]) {
    const r = rng(v, k, s, 31), bag = [], next = () => { if (!bag.length) bag.push(...['cafe', 'cafe', 'market', 'lounge', 'kiosk', 'play', 'bikes', 'lounge', 'air', 'cafe'].map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(e => e[1])); return bag.pop(); };
    const portal = p.portals.filter(q => q.level === k && q.side === s), list = [];
    for (const cx of SLOTS) {
      const end = Math.abs(cx) > 60, half = end ? 3 : Math.abs(cx) < 20 ? 5.2 : 6, x = Math.abs(cx) < 20 ? cx + Math.sign(cx) * .9 : cx;
      if (!portal.some(q => x + half > q.x0 && x - half < q.x1)) list.push([end ? r.pick(['bikes', 'lounge', 'air']) : next(), x, half, r() * 1e6]);
    }
    const slots = lo => { for (const [t, x, half, seed] of list) F.slot(K, lo ? null : solid, rng(seed), t, x, y, s * 41, half, s > 0 ? Math.PI : 0, lo); };
    if (lod) slots(1); else { K.near(k, () => slots(0)); K.away(k, () => slots(1)); }
    for (let i = -5; i < 5; i++) { const x = i * 14 + 7; if (Math.abs(x) > 12) F.lamp(K, lod ? null : solid, x, y, s * 38.4, false, lod + 1); }
    if (k && !lod) K.near(k, () => {
      for (let i = -4; i <= 4; i++) { const x = i * 14; if (i && !p.bridges.some(b => b.level === k && Math.abs(b.x - x) < b.w / 2 + .8)) K.box('lamp', x - .5, x + .5, y + .16, y + .21, s * 26.17, s * 26.22, 'xXy'); }
      for (let i = -4; i <= 4; i++) { if (!i) continue; const x = i * 14; if (p.bridges.some(b => b.level === k && Math.abs(b.x - x) < b.w / 2 + 2.4)) continue;
        if (r.chance(.6)) F.bench(K, solid, x, y, s * 27.25, s > 0 ? Math.PI : 0, 2.4); else if (r.chance(.6)) F.scope(K, solid, x, y, s * 26.75, s); }
      // water rill beside the planting
      if (hash(v, k, s, 9) % 3 === 0) for (const [a, b] of gapsOut([[-12, 12], ...p.bridges.filter(q => q.level === k).map(q => [q.x - q.w / 2 - 1, q.x + q.w / 2 + 1])])) { if (b - a < 6) continue;
        K.box('dark', a, b, y, y + .025, s * 31.05, s * 31.6, 'y'); K.flat('water', a + .08, b - .08, s * 31.13, s * 31.52, y + .03); }
    });
  }
}
/** A lowered timber soffit over the last metres before the glass, hung on rods, with warm light along its edge */
function lookout(K, q, y, z, lod) {
  const a = q.x0 + .4, b = q.x1 - .4, h = y + 5.3; K.box('bronze', a, b, h, h + .5, z(90.2), z(90.32)); K.box('bronze', a, b, h + .12, h + .3, z(90.32), z(97), lod ? '' : 'xX'); K.box('bronze', a, b, h, h + .5, z(96.9), z(97), 'xX');
  K.box('lamp', a + .2, b - .2, h + .06, h + .1, z(90.34), z(90.42)); if (lod) return;
  const n = Math.round((b - a) / .42), p = (b - a) / n; K.tint(0xa58e70); for (let i = 0; i < n; i++) K.box('paint', a + (i + .12) * p, a + (i + .88) * p, h + .02, h + .12, z(90.5), z(96.8), 'YzZ');
  for (let i = 0; i <= 4; i++) { const x = a + .6 + (b - a - 1.2) * i / 4; for (const d of [91, 96]) K.box('dark', x - .015, x + .015, h + .3, y + q.h, z(d) - .015, z(d) + .015, 'yY'); }
}
/** Visitors at the glass, standing still: [pose, x from the middle, |z|, turn from facing out] */
const LOOKERS = [['stand', -4.9, 95.5, .25], ['stand', -4.1, 95.6, -.5], ['stand', 3.9, 95.5, .1], ['walk', 8.2, 94.1, 1.4], ['stand', 6.3, 88.3, .5]];
function lookers(v, k) {
  const crowd = new Crowd(figures); crowd.pick = v * 5 + k; for (const q of plan(v).portals) if (q.level === k) { const w = q.x1 - q.x0, c = (q.x0 + q.x1) / 2; for (const [pose, x, d, turn] of LOOKERS) if (Math.abs(x) < w / 2 - 1.5) crowd.add(pose, c + x, k * 100, q.side * d, (q.side > 0 ? 0 : Math.PI) + turn); }
  const m = crowd.mesh(0); if (!m) return null; const s = m.geometry.userData.split.near; m.geometry.setDrawRange(0, s.all); return { ...m, y0: k * 100, y1: k * 100, reach: 14 };
}
function galleries(K, v, lod, walk, solid) {
  for (const q of plan(v).portals) {
    const y = q.level * 100, s = q.side, w = q.x1 - q.x0, cx = (q.x0 + q.x1) / 2, z = a => s * a, r = rng(v, q.level, s, 61);
    if (walk) walk.push({ x0: q.x0 + .05, x1: q.x1 - .05, z0: Math.min(z(FACE - .5), z(96.9)), z1: Math.max(z(FACE - .5), z(96.9)), y });
    if (lod > 1) continue;
    // along the glass a leaning ledge in place of a railing: oak top, bronze front on a lit shadow gap
    K.box('white', q.x0, q.x1, y + .14, y + .74, z(96.45), z(97.4), 'xXyY'); K.box('timber', q.x0, q.x1, y + .74, y + .80, z(96.28), z(97.46), 'xX'); K.box('dark', q.x0, q.x1, y, y + .14, z(96.62), z(97.4), 'xXyY'); K.box('lamp', q.x0 + .1, q.x1 - .1, y + .10, y + .13, z(96.58), z(96.62), 'xXy');
    if (solid) solid.push({ x0: q.x0, x1: q.x1, z0: Math.min(z(96.3), z(97.5)), z1: Math.max(z(96.3), z(97.5)), y0: y, y1: y + 1.1 });
    lookout(K, q, y, z, lod);
    for (const x of [q.x0 + .25, q.x1 - .25]) for (let a = 48; a < 96; a += 8) K.box('lamp', x - .05, x + .05, y, y + .05, z(a), z(a + 1.6), 'y');
    K.box('dark', q.x0, q.x1, y, y + .02, z(43.85), z(44.15), 'y');
    if (lod) continue;
    K.near(q.level, () => {
    for (const e of [-.3, .3]) { F.slab(K, solid, cx + e * w, y, z(92.8), Math.min(7.4, w * .33)); F.bench(K, solid, cx + e * w, y, z(60), Math.PI / 2, 3); F.bench(K, solid, cx + e * w, y, z(72), Math.PI / 2, 3); }
    F.scope(K, solid, cx + 1.7, y, z(95.5), -s); F.scope(K, solid, cx - 1.7, y, z(95.5), -s);
    for (const [a, b, d] of [[cx - 8.6, cx - 5.5, 95.3], [cx + 5.5, cx + 8.6, 95.3], [cx - w * .3 - 2.6, cx - w * .3 + 2.6, 90.6], [cx + w * .3 - 2.6, cx + w * .3 + 2.6, 90.6]]) F.trough(K, solid, r, a, b, Math.min(z(d), z(d + .9)), Math.max(z(d), z(d + .9)), y, .42, 'bronze', .85, .34);
    F.pot(K, solid, cx - w * .3, y, z(66), 1.1); F.pot(K, solid, cx + w * .3, y, z(66), 1.1); F.pot(K, solid, cx - w * .3, y, z(52), .9); F.pot(K, solid, cx + w * .3, y, z(52), .9);
    // a shallow rill down the middle, planters and long tables either side of it
    for (const e of [-1, 1]) K.box('dark', cx + e * .55, cx + e * .75, y, y + .05, z(47), z(82), 'y'); K.box('dark', cx - .75, cx + .75, y, y + .05, z(46.8), z(47), 'y'); K.box('dark', cx - .75, cx + .75, y, y + .05, z(82), z(82.2), 'y'); K.flat('water', cx - .55, cx + .55, z(47), z(82), y + .035);
    for (const e of [-1, 1]) for (const a of [50, 57, 64, 71, 78]) F.planter(K, solid, cx + e * 2.1, y, z(a), .55, 1.6);
    for (const e of [-1, 1]) for (const a of [54, 66]) F.longTable(K, solid, cx + e * w * .22, y, z(a));
    if (w > 24) F.cafe(K, solid, r, cx, y + .03, z(88), 15, 5, 0);
    });
  }
}
function deckBeds(K, v, lod, solid) {
  for (const b of plan(v).beds) {
    if (b.level === 0) continue; const y = b.level * 100;
    if (b.level === 5 && Math.abs(b.z0) > 60) { if (lod) lawnBed(K, v, b, lod); else { K.near(5, () => lawnBed(K, v, b, 0)); K.away(5, () => lawnBed(K, v, b, 1)); } continue; }
    bed(K, solid, b, y, b.level === 5 ? P.ROOF_KERB_H + .02 : P.KERB_H, kerbMat(v, b.level), b.level < 5 ? b.side : 0, lod);
  }
  for (const b of P.bridgeBeds(v)) bed(K, solid, b, b.level * 100, b.y - b.level * 100 + .06, b.bridge === 'garden' ? 'bronze' : 'white', 0, lod);
}
function lawnBed(K, v, b, lod) {
  const h = P.ROOF_KERB_H, y = 500, st = lod < 1 ? 2.2 : 6; if (lod > 1) return K.box('lawn', b.x0, b.x1, y, y + .7, b.z0, b.z1, 'y');
  for (const [x0, x1, z0, z1] of [[b.x0, b.x1, b.z0, b.z0 + .2], [b.x0, b.x1, b.z1 - .2, b.z1], [b.x0, b.x0 + .2, b.z0, b.z1], [b.x1 - .2, b.x1, b.z0, b.z1]]) K.box('sand', x0, x1, y, y + h, z0, z1, 'y');
  const nu = Math.ceil((b.x1 - b.x0) / st), nv = Math.ceil((b.z1 - b.z0) / st);
  K.grid('ground', nu, nv, (i, j) => { const x = b.x0 + .2 + (b.x1 - b.x0 - .4) * i / nu, z = b.z0 + .2 + (b.z1 - b.z0 - .4) * j / nv, e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); return [x, P.bedY(v, b, x, z), z, [-9, -9, -9, -1.6 + 1.3 * P.noise(x * .2, z * .2)]]; });
  if (!lod) { const r = rng(v, b.x0 * 7 | 0, 12); for (let i = 0; i < 3; i++) { const x = r.range(b.x0 + 3, b.x1 - 3), z = r.range(b.z0 + 3, b.z1 - 3), q = r.range(.5, 1.5); K.rock('rock', x, P.bedY(v, b, x, z), z, q * 1.3, q * .8, q, i + v); } }
}

/* --------------------------------------------------------- canyon floor */
const Z_FINE = (() => { const o = []; for (let z = -44; z < -7; z += (z < -32 || z >= -26) && z !== -44 ? 1 : 2) o.push(z); for (let z = -7; z <= 7; z += .5) o.push(z); return [...new Set([...o, ...o.map(z => -z), -45, 45, -32, 32])].sort((a, b) => a - b); })();
const Z_MID = [-45, -32, -28, -25, -23, -20.5, -18, -16, -12, -7, -5, -3.5, -2, 0, 2, 3.5, 5, 7, 12, 16, 18, 20.5, 23, 25, 28, 32, 45];
function floor(K, v, lod, walk, solid) {
  if (lod) return floorLayer(K, v, lod); K.near(0, () => floorLayer(K, v, 0, walk, solid)); K.away(0, () => floorLayer(K, v, 1));
}
function floorLayer(K, v, lod, walk, solid) {
  if (lod >= 2) { K.flat('ground', L, R, -32, 32, 0); K.flat('pave', L, R, -45, -32, .01); K.flat('pave', L, R, 32, 45, .01); if (lod === 2) K.flat('water', L, R, -1.7, 1.7, .05); return; }
  const Z = lod ? Z_MID : Z_FINE, nu = lod ? 28 : 70;
  K.grid('ground', nu, Z.length - 1, (i, j) => { const x = L + 140 * i / nu, z = Z[j], f = P.floorField(v, x, z); return [x, f.y, z, [f.path, f.pave, f.water, f.bed]]; });
  const span = x => { const s = P.streamAt(v, x); let a = s.z - s.hw - .9, b = s.z + s.hw + .9; for (const q of P.floorPools(v)) { const t = 1 - ((x - q.x) / (q.rx + 1.4)) ** 2; if (t > 0) { const h = (q.rz + .9) * Math.sqrt(t); a = Math.min(a, q.z - h); b = Math.max(b, q.z + h); } } return [a, b]; };
  K.grid('water', nu, 3, (i, j) => { const x = L + 140 * i / nu, [a, b] = span(x); return [x, WATER, a + (b - a) * j / 3]; });
  if (walk) { for (const s of [-1, 1]) walk.push({ x0: L, x1: R, z0: s > 0 ? 32 : -44.4, z1: s > 0 ? 44.4 : -32, y: 0 }); }
  const r = rng(v, 401), pl = plan(v), pools = P.floorPools(v), nearFb = (x, d) => pl.footbridges.some(f => Math.abs(f.x - x) < d);
  for (const f of pl.footbridges) footbridge(K, f, lod, walk, solid);
  if (lod < 1) {
    for (const s of [-1, 1]) for (let x = -69.5; x < 70; x += r.range(1.2, 3)) {   // stone edges, heavier round the pools
      if (nearFb(x, 2.6)) continue; const [a, b] = span(x), z = (s > 0 ? b - .35 : a + .35), big = pools.some(q => Math.abs(q.x - x) < 11), q = r.range(.25, .6) * (big ? 1.7 : 1); K.rock('rock', x, -.12, z + r.range(-.2, .2), q * r.range(1, 1.7), q * r.range(.6, 1.1), q, r() * 99, q > .7 ? 2 : q > .35 ? 1 : 0); }
    for (const q of pools) { for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r.range(.2, .75), g = r.range(.5, 1.5); K.rock('rock', q.x + Math.cos(a) * d * q.rx, -.45, q.z + Math.sin(a) * d * q.rz, g * 1.3, g * .95, g, i * 7 + v, 2); } }
    for (let n = 0, m = 0; n < 40 && m < 2; n++) {   // stepping stones
      const x = (m ? 1 : -1) * r.range(14, 66); if (nearFb(x, 6) || pools.some(q => Math.abs(q.x - x) < 13)) continue; const t = P.streamAt(v, x), a = t.z - t.hw - 1, b = t.z + t.hw + 1, c = Math.ceil((b - a) / .82); m++;
      for (let i = 0; i < c; i++) K.lathe('rock', x + r.range(-.12, .12), a + (i + .5) * (b - a) / c, [[.36, -.7], [.42, -.12], [.4, -.03], [0, -.01]], 6, r.range(1, 1.4), 1);
      walk?.push({ x0: x - .55, x1: x + .55, z0: a, z1: b, y: -.02 });
    }
    const beds = pl.beds.filter(b => !b.level);
    for (const b of beds) for (let i = 0, n = b.z1 - b.z0 > 8 ? 5 : 2; i < n; i++) { const x = r.range(b.x0 + 1, b.x1 - 1), z = r.range(b.z0 + .8, b.z1 - .8), q = r.range(.35, 1.25); K.rock('rock', x, P.floorY(v, x, z) - .05, z, q * r.range(1, 1.6), q * r.range(.7, 1.1), q, r() * 99, 2); if (q > .7) solid?.push({ x0: x - q * .8, x1: x + q * .8, z0: z - q * .7, z1: z + q * .7, y0: -1, y1: P.floorY(v, x, z) + q * .7 }); }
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
function roof(K, v, lod, solid) {
  const y = 500, r = rng(v, 555), kinds = ['court', 'pool', 'solar', 'shade', 'pergola', 'solar', 'shade', 'court'].map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
  if (lod > 1) return;
  const beds = plan(v).beds.filter(b => b.level === 5), heads = plan(v).bridges.filter(b => b.level === 5);
  for (const s of [-1, 1]) {
    K.box('sand', L, R, y, y + .42, s * 95.8, s * 96.2, 'xXy'); K.box('bronze', L, R, y + 1.24, y + 1.29, s * 95.95, s * 96.05, 'xX'); if (lod) continue;
    K.quad('glass', [[L, y + .42, s * 96], [R, y + .42, s * 96], [R, y + 1.24, s * 96], [L, y + 1.24, s * 96]]);
    solid?.push({ x0: L, x1: R, z0: s > 0 ? 95.8 : -96.2, z1: s > 0 ? 96.2 : -95.8, y0: y, y1: y + 1.3 });
    // low posts along both walks every 14 m, bollards between them and beside the beds (POOLS in public-materials.js puts light under each)
    for (let i = -5; i < 5; i++) { const x = i * 14 + 7; if (Math.abs(x) > 12) F.lamp(K, solid, x, y, s * P.ROOF_POSTS[0], true, 1); F.lamp(K, solid, x, y, s * P.ROOF_POSTS[1], true, 1); }
    K.near(5, () => {
      for (let i = -4; i <= 4; i++) F.bench(K, solid, i * 14 + (i % 2 ? 4 : 2), y, s * 95.35, s > 0 ? 0 : Math.PI, 2.6);
      for (let i = -10; i < 10; i++) { const x = i * 7 + 3.5; if (Math.abs(x) < 12) continue; for (const a of P.ROOF_BOLLARDS) if (!beds.some(b => x > b.x0 - .2 && x < b.x1 + .2 && s * a > b.z0 - .2 && s * a < b.z1 + .2) && a > 34) F.bollard(K, x, y, s * a); }
    });
  }
  // the promenade: a planted strip between the walk and the beds, screens for shade, benches looking into the canyon
  for (const s of [-1, 1]) {
    const free = gapsOut([[-13.4, 13.4], ...heads.map(b => [b.x - b.w / 2 - 2, b.x + b.w / 2 + 2])]), g = rng(v, s, 557), at = [];
    for (const [a, b] of free) for (let x = a + 7; x + 7 < b; x += 27) at.push(x);
    const shades = lo => { for (const x of at) F.shade(K, lo ? null : solid, x, y, s, 11, lo); };
    if (lod) { shades(1); continue; } K.away(5, () => shades(1));
    K.near(5, () => { shades(0);
      const Z = (a, b) => s > 0 ? [a, b] : [-b, -a]; for (const x of at) { F.slab(K, solid, x, y, s * 33.3, 5.2); }
      for (const [a, b] of gapsOut([[-13.4, 13.4], ...heads.map(q => [q.x - q.w / 2 - 2, q.x + q.w / 2 + 2]), ...at.map(x => [x - 5.7, x + 5.7])])) if (b - a > 1.5) F.trough(K, solid, g, a, b, ...Z(32.15, 32.98), y, .4, 'sand', .95, .55);
      for (let i = -4; i <= 4; i++) { const x = i * 14; if (!i || heads.some(q => Math.abs(q.x - x) < q.w / 2 + 2.6)) continue; F.bench(K, solid, x, y, s * 27.2, s > 0 ? Math.PI : 0, 2.4); }
    });
  }
  const draw = lo => { let n = 0; for (const s of [-1, 1]) for (const cx of [-55, -28, 28, 55]) F.roofFeature(K, lo ? null : solid, rng(v, n, 556), kinds[n++], cx, y, s * 55, lo); };
  if (lod) draw(1); else { K.near(5, () => draw(0)); K.away(5, () => draw(1)); }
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
  Kit.NEAR = NEAR; const K = new Kit(MATS, lod > 1 ? FAR : lod ? LITE : null), near = lod === 0, walk = near ? [] : null, solid = near ? [] : null, land = kind !== 'harbour';
  K.casts = lod < 2; K.quiet = lod ? 'paint' : null;
  decks(K, v, lod); for (const b of plan(v).bridges) bridge(K, v, b, lod, walk, solid);
  if (land) floor(K, v, lod, walk, solid);
  if (lod < 3) { waterfalls(K, v, kind, lod); deckBeds(K, v, lod, solid); roof(K, v, lod, solid); }
  if (lod < 2) {
    deckRails(K, v, lod, solid); galleries(K, v, lod, walk, solid);
    for (let k = land ? 0 : 1; k < 5; k++) boulevard(K, v, k, lod, solid);
    if (!lod) for (let k = land ? 0 : 1; k <= 5; k++) K.near(k, () => { for (const s of [-1, 1]) for (const x of [-12.2, 12.2]) totem(K, solid, x, k * 100, s * 38.9); });
  }
  if (near) walks(walk);
  const meshes = K.meshes(); if (near && figures) for (let k = 1; k < 5; k++) { const m = lookers(v, k); if (m) meshes.push(m); }
  return { meshes, walk, solid };
}

export const views = [
  { id: 'roof', name: 'Open roof', note: 'Full sun, full wind, and the drop beside you', X: 3042, y: 500, z: 26.6, yaw: -36, pitch: -16, hour: 16.9 },
  { id: 'gallery', name: 'Gallery facing the desert', note: 'Cut through the building to the glass', X: 3127.2, y: 300, z: 91.9, yaw: 53, pitch: -5, hour: 16.8 },
];
/** Floors that are not flat: canyon floor and roof lawns, for chunks.extraGround */
export function groundAt(X, z, ymax) {
  if (X < X_WEST || X > X_EAST) return null;
  const i = bayAt(X); return P.groundHeight(variantOf(i), kindOf(i), Math.max(-70, Math.min(70, X - i * BAY)), z, ymax);
}
export async function create(ctx) {
  Kit.lite = (ctx.q?.density ?? 1) < .8 ? 1 : 0; if (ctx.q?.name !== 'low') figures = await loadFigures(ctx).catch(() => null);
  ctx.chunks?.extraGround.push(groundAt);
  // figures in the galleries: full models within 45 m, the light ones beyond and in the shadow maps
  const seen = new WeakSet(), hook = () => { for (const [i, c] of ctx.chunks.live) { if (seen.has(c.group)) continue; seen.add(c.group); for (const o of c.group.children) { const g = o.geometry, s = o.userData.mod === 'public' && g.userData.split; if (!s) continue;
    const mid = g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere), set = q => g.setDrawRange(q.start, q.all); o.onBeforeRender = () => set(Math.hypot(i * BAY + mid.center.x - ctx.player.X, mid.center.z - ctx.player.z) < mid.radius + 30 ? s.near : s.far || s.near); o.onBeforeShadow = () => set(s.far || s.near); } } };
  return { name: 'public', views, update: hook, buildVariant, buildBay: (i, lod) => lod === 0 && kindOf(i) !== 'gate' ? buildSigns(i) : null,
    bridgeBeds: P.bridgeBeds, bedY: P.bedY, falls: P.falls, streamAt: P.streamAt, floorY: P.floorY, groundAt };
}
