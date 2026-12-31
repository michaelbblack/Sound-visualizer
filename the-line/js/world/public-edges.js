// Public realm: everything heavy about the decks and bridges. Stepped fascias with
// planting troughs, folded copper soffits, the three kinds of bridge, and the trailing
// growth that spills over their edges.
import { plan } from '../layout.js';
import { EDGE, GLASS_IN } from '../config.js';
import { rng } from '../core/rng.js';
import * as P from './public-plan.js';
import * as F from './public-furniture.js';

const L = -70, R = 70, INNER = 25.86;

/* -------------------------------------------------------------- foliage */
// leaf colours: ivy, olive, sage, sunlit, amber, red, magenta
const IVY = [0x4c5e33, 0x6a7340, 0x68785a, 0x8c9a4a], ACCENT = [0x8a7c4e, 0x7e5a44, 0x6e4442, 0x74525e];
const W01 = (a, b, c) => { const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return h - Math.floor(h); };

/** A bushy card: centre, facing direction n, size, roll about n */
export function leafCard(K, x, y, z, nx, ny, nz, w, h, roll, col) {
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  let ux = nz, uz = -nx, q = Math.hypot(ux, uz); if (q < .05) { ux = 1; uz = 0; q = 1; } ux /= q; uz /= q;
  const vx = ny * uz, vy = nz * ux - nx * uz, vz = -ny * ux, c = Math.cos(roll) / 2, s = Math.sin(roll) / 2;
  const p = (a, b) => { const e = (a * c - b * s) * w, f = (a * s + b * c) * h; return [x + ux * e + vx * f, y + vy * f, z + uz * e + vz * f]; };
  K.tint(col); K.card('leaf', [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [[0, 0, 1, .55], [1, 0, 1, .55], [1, 1, 1, 1], [0, 1, 1, 1]], [nx * .7, ny * .7 + .55, nz * .7]);
}
/**
 * Growth along an edge: mounds on the trough and curtains hanging off it.
 * axis 'x' or 'z' is the running direction from a to b, c the coordinate of the outer face, dir the outward sign.
 */
export function spill(K, axis, a, b, c, dir, y, lod, seed, o = {}) {
  const { lo = 1.2, hi = 6, mound = 1, gate = .3 } = o, at = (s, d, h) => axis === 'x' ? [s, h, c + dir * d] : [c + dir * d, h, s];
  if (lod > 1) { const w = (p, d0, d1, h0, h1) => axis === 'x' ? K.box('leaf', a, b, h0, h1, c + dir * d0, c + dir * d1, 'xXy') : K.box('leaf', c + dir * d0, c + dir * d1, h0, h1, a, b, 'zZy'); return w(0, -.8, .35, y - lo - (hi - lo) * .3, y + .5 * mound); }
  const patch = s => P.noise(s * .11 + seed * 7.3, seed * 3.1), tone = (s, i) => { const u = W01(s, i, seed), n = P.noise(s * .09 + seed * 5.7 + 40, seed + 9); return n > .73 ? ACCENT[Math.floor(seed * 3 + n * 40 + (u > .8 ? 1 : 0)) & 3] : IVY[Math.min(3, Math.floor(u * u * 4.2))]; };
  const st = lod ? 1.9 : .36, big = lod ? 1.75 : .44, green = (s, i) => { const u = W01(s, i, seed); return IVY[Math.min(3, Math.floor(u * u * 4.2))]; };
  if (mound) for (let s = a + st * .3, i = 0; s < b; s += st, i++) { const u = W01(s, 1, seed), t = W01(s, 2, seed), q = (.85 + .75 * u) * big * mound; const [x, h, z] = at(s + (t - .5) * .5, -.12 + .36 * t, y + .12 + .3 * q * u), e = .25 + 1.1 * W01(s, 3, seed); leafCard(K, x, h, z, axis === 'x' ? (t - .5) * .8 : dir, e, axis === 'x' ? dir : (t - .5) * .8, q * 1.25, q, u * 6.28, green(s, 0)); }
  const sc = lod ? 2.2 : 1.15, wc = lod ? 3 : 2;
  for (let s = a + sc * .4, i = 0; s < b - .2; s += sc, i++) {
    const n = patch(s), u = W01(s, 4, seed); if (n < gate) continue; const H = lo + (hi - lo) * Math.min(1, (n - gate) / .5) * (.45 + .75 * u), w = Math.min(wc, .8 + H * .45), out = .05 + .22 * W01(s, 5, seed), T = 1.3 + .5 * u, u0 = W01(s, 6, seed), u1 = u0 + w / T, vt = H / (2 * T), k = tone(s, 1);
    const v = (d, h, t) => { const e = at(s + (t - .5) * w, d, h); return e; }, N = axis === 'x' ? [0, .45, dir] : [dir, .45, 0]; K.tint(k);
    if (!lod) K.card('leaf', [v(-.45, y + .16, 0), v(-.45, y + .16, 1), v(out, y + .02, 1), v(out, y + .02, 0)], [[u0, vt + .2, 0, 1], [u1, vt + .2, 0, 1], [u1, vt, 0, 1], [u0, vt, 0, 1]], [N[0] * .5, 1, N[2] * .5]);
    K.card('leaf', [v(out, y + .03, 0), v(out, y + .03, 1), v(out + .12, y - H, 1), v(out + .12, y - H, 0)], [[u0, vt, 0, 1], [u1, vt, 0, 1], [u1, 0, 0, .5], [u0, 0, 0, .5]], N);
  }
}

/* ---------------------------------------------------------------- decks */
/** Partition of [a,b] into random steps */
function steps(r, a, b, lo, hi) { const o = []; for (let x = a; x < b - .01;) { let e = x + r.range(lo, hi); if (b - e < lo) e = b; o.push([x, e]); x = e; } return o; }

/** Folded copper soffit: boxes of many depths hung under the slab, deeper towards the canyon */
function coffers(K, v, k, s, lod) {
  const y = k * 100 - 16, r = rng(v, k, s, 812), rows = lod ? [[26.1, 34, 1], [34, 47, .8]] : [[26.1, 31.5, 1], [31.5, 38, .9], [38, 47, .7]];
  for (const [z0, z1, deep] of rows) for (const [a, b] of steps(r, L, R, lod ? 9 : 4, lod ? 18 : 12)) {
    const u = r(), core = a < 11 && b > -11, d = core ? .25 : Math.round(u * 6.4 * deep) * .5 + .1; if (d < .2) continue;
    K.box('soffit', a + .12, b - .12, y - d, y, s * (z0 + .1), s * (z1 - .1), 'Y');
    if (!lod && d > .6 && b - a > 6 && r.chance(.6)) { const t = r.range(.2, .5), c = a + (b - a) * t; K.box('soffit', r.chance(.5) ? c : a + 1, r.chance(.5) ? b - .6 : c + 2, y - d - r.range(.4, .9), y - d, s * (z0 + 1), s * (z1 - r.range(1, 2)), 'Y'); }
  }
}
const MATS4 = ['concrete', 'bronze', 'concrete', 'sand', 'steel'];
/** Stretches of deck edge: { x0, x1, h, p, m, green } clear of cores; bridge heads get no trough */
export function edgeSteps(v, k, s) {
  const r = rng(v, k, s, 640), out = [], heads = plan(v).bridges.filter(b => b.level === k), main = MATS4[(v * 3 + k * 2) % 5];
  for (const [a, b] of [...steps(r, L, -12, 5, 15), ...steps(r, 12, R, 5, 15)]) {
    const head = heads.some(q => b > q.x - q.w / 2 - 1.8 && a < q.x + q.w / 2 + 1.8), n = P.noise(a * .06 + v * 11 + k * 5.3, s * 4 + k);
    out.push({ x0: a, x1: b, h: r.range(1.8, 4.6), p: head ? .12 : r.range(.35, 1.15), m: r.chance(.7) ? main : MATS4[r.int(0, 4)], green: !head && n > .33, n });
  }
  return out;
}
export function decks(K, v, lod) {
  for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const y = k * 100, z = a => s * a, inn = s > 0 ? 'Z' : 'z';
    K.flat('pave', L, R, z(EDGE), z(GLASS_IN), y);
    if (lod >= 3) {
      const face = (m, a, y0, y1) => s > 0 ? K.quad(m, [[R, y0, z(a)], [L, y0, z(a)], [L, y1, z(a)], [R, y1, z(a)]]) : K.quad(m, [[L, y0, z(a)], [R, y0, z(a)], [R, y1, z(a)], [L, y1, z(a)]]);
      face('concrete', EDGE, y - 2.6, y); face('dark', EDGE + .6, y - 14, y - 2.6); face('concrete', EDGE, y - 16.8, y - 14); K.flat('soffit', L, R, z(EDGE), z(60), y - 16, true); continue;
    }
    // slab edge, bottom slab, soffit and the recess where the sideways lifts run
    K.box('concrete', L, R, y - 1.7, y - .05, z(INNER), z(27.4), 'xX'); K.box('bronze', L, R, y - .05, y + .02, z(INNER - .06), z(26.02), 'xX');
    K.box('concrete', L, R, y - 16, y - 14.6, z(INNER), z(32), 'xXY'); K.flat('soffit', L, R, z(26), z(GLASS_IN), y - 16.004, true);
    K.box('dark', L, R, y - 14.9, y - 1.25, z(31.6), z(32), 'xXyY' + inn);
    if (lod > 1) { K.box('bronze', L, R, y - 9.2, y - 8.6, z(26), z(26.4), 'xX' + inn); for (const g of edgeSteps(v, k, s)) if (g.green && g.x1 - g.x0 > 8) spill(K, 'x', g.x0, g.x1, z(25.4), -s, y, 2, k); continue; }
    K.flat('dark', L, R, z(27.4), z(31.6), y - 1.7, true); coffers(K, v, k, s, lod);
    for (const g of edgeSteps(v, k, s)) {
      const o = INNER - g.p, up = g.green ? .32 : .03; K.box(g.m, g.x0 + .06, g.x1 - .06, y - g.h, y + up, z(o), z(INNER + .08), inn);
      if (g.green) { K.flat('soil', g.x0 + .2, g.x1 - .2, z(o + .12), z(INNER), y + up + .01); spill(K, 'x', g.x0 + .2, g.x1 - .2, z(o), -s, y + up, lod, v * 1.7 + k + s * .3, { lo: 1.8, hi: 5 + 18 * Math.max(0, g.n - .36), gate: .2 }); }
    }
    // lower edge: a broken line of blocks, some hanging well below the slab
    const r = rng(v, k, s, 655); for (const [a, b] of [...steps(r, L, -12, lod ? 9 : 5, 18), ...steps(r, 12, R, lod ? 9 : 5, 18)]) { const u = r(); if (u < .25) continue; K.box(u > .75 ? 'bronze' : 'concrete', a + .1, b - .1, y - 16 - (u > .6 ? r.range(.4, 2.4) : .1), y - 14.6 + r.range(0, 1.6), z(INNER - r.range(.2, 1)), z(26.6), inn); }
    const n = lod ? 10 : 20, p = 140 / n, zc = z(26.35), m = 'bronze';
    for (let i = 0; i < n; i++) { const x = L + p * (i + .5), up = i % 2; K.bar(m, [x, y - 14.6, zc], [x, y - 1.7, zc], .5, .34); K.bar(m, [x, up ? y - 14.6 : y - 1.7, zc], [x + p, up ? y - 1.7 : y - 14.6, zc], .4, .3); }
    if (lod) continue;
    for (let i = 0; i < 10; i++) { const x = L + 14 * i + 7; if (Math.abs(x) > 12 && i % 2) for (const d of [-1.3, 1.3]) K.stamp('jet', x + 3.5 + d, y - 17.3, z(29.2), 0, jetFan); K.box('concrete', x - .2, x + .2, y - 14.9, y - 1.7, z(31.2), z(31.6), 'yY' + inn); K.box('lamp', x + 3, x + 4.2, y - 3.1, y - 3, z(31.4), z(31.6), 'xXY' + inn); }
  }
}
/** Ceiling-hung longitudinal jet fan, 1.1 m across, blowing along the canyon */
function jetFan(K) {
  const n = 7, r = .55, len = 2.6; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, x, q = r) => [x, Math.cos(t) * q, Math.sin(t) * q];
    K.quad('light', [p(a, -len / 2), p(b, -len / 2), p(b, len / 2), p(a, len / 2)]); for (const e of [-1, 1]) K.quad('dark', e < 0 ? [p(b, e * 1.1), p(a, e * 1.1), p(a, e * 1.1, .02), p(b, e * 1.1, .02)] : [p(a, 1.1), p(b, 1.1), p(b, 1.1, .02), p(a, 1.1, .02)]); }
  for (const x of [-.7, .7]) K.box('dark', x - .08, x + .08, r, 1.2, -.08, .08, 'yY');
}

/* ------------------------------------------------------------- railings */
/** Glass balustrade along x at depth c between a and b, or along z when axis is 'z'; posts belong to the near layer */
export function rail(K, solid, axis, a, b, c, y, lod, h = 1.12) {
  if (b - a < .3) return;
  if (solid) solid.push(axis === 'x' ? { x0: a, x1: b, z0: c - .06, z1: c + .06, y0: y, y1: y + h } : { x0: c - .06, x1: c + .06, z0: a, z1: b, y0: y, y1: y + h });
  if (lod > 1) return;
  const Q = (m, p0, p1, y0, y1, w, skip = '') => axis === 'x' ? K.box(m, p0, p1, y0, y1, c - w, c + w, skip) : K.box(m, c - w, c + w, y0, y1, p0, p1, skip);
  Q('bronze', a, b, y + h - .06, y + h, .05, 'xXzZ'.replace(axis === 'x' ? 'zZ' : 'xX', '')); if (lod) return;
  Q('bronze', a, b, y, y + .14, .06, 'y'); K.quad('glass', axis === 'x' ? [[a, y + .1, c], [b, y + .1, c], [b, y + h - .04, c], [a, y + h - .04, c]] : [[c, y + .1, a], [c, y + .1, b], [c, y + h - .04, b], [c, y + h - .04, a]]);
  K.near(Math.round(y / 100), () => { const n = Math.max(1, Math.round((b - a) / 2.4)), p = (b - a) / n; for (let i = 0; i <= n; i++) Q('bronze', a + i * p - .012, a + i * p + .012, y + .1, y + h - .05, .035, 'yY'); });
}

/* -------------------------------------------------------------- bridges */
/** Solid stepped upstands outside both railings, carrying hedges and trailing growth */
function bridgeEdges(K, v, b, lod, deep) {
  const y = b.level * 100, fx = P.falls(v), base = (v + b.level) % 3 === 1 ? 'bronze' : 'concrete';
  for (const e of [-1, 1]) {
    const c = b.x + e * b.w / 2, r = rng(v, b.level, b.w * 10 | 0, e, 31);
    if (lod > 1) { K.box(base, c - e * .1, c + e * .9, y - deep, y + .3, -25.6, 25.6, 'zZ'); spill(K, 'z', -25, 25, c + e * .9, e, y + .4, 2, b.level, { hi: 5 }); continue; }
    const open = fx.filter(f => f.from === 'bridge' && f.level + 1 === b.level && Math.abs(f.x - c) < 4).map(f => [f.z - f.w / 2 - .8, f.z + f.w / 2 + .8]);
    let list = steps(r, -25.6, 25.6, lod ? 7 : 4, lod ? 14 : 9); for (const [g0, g1] of open) list = list.flatMap(([p, q]) => [[p, Math.min(q, g0)], [Math.max(p, g1), q]].filter(([m, n]) => n - m > .4));
    for (const [z0, z1] of list) {
      const p = r.range(.75, 1.7), h = deep + r.range(-.6, 1.1), up = r.range(.25, .6), bare = r.chance(.12), m = r.chance(.78) ? base : r.pick(['bronze', 'sand', 'steel']);
      K.box(m, c - e * .02, c + e * p, y - h, y + (bare ? .05 : up), z0 + .04, z1 - .04, e > 0 ? 'x' : 'X'); if (bare) continue;
      K.flat('soil', c + e * .08, c + e * (p - .12), z0 + .15, z1 - .15, y + up + .01);
      spill(K, 'z', z0 + .1, z1 - .1, c + e * p, e, y + up, lod, v * 2.3 + b.level * 1.9 + e * .7 + b.x, { lo: 1.6, hi: 7.5, mound: 1.15, gate: .2 });
    }
  }
}
export function bridge(K, v, b, lod, walk, solid) {
  const y = b.level * 100, a = b.x - b.w / 2, c = b.x + b.w / 2, E = EDGE + .04;
  if (walk) walk.push({ x0: a, x1: c, z0: -EDGE - .5, z1: EDGE + .5, y });
  K.flat('pave', a, c, -E, E, y + .012);
  if (lod >= 3) { const d = b.kind === 'plaza' ? 5.5 : 4; K.box('leaf', a - .9, c + .9, y - .8, y + .7, -E, E, 'YyzZ'); return K.box('concrete', a - .8, c + .8, y - d, y - .8, -E, E, 'YzZ'); }
  const N = lod > 1 ? 2 : lod ? 6 : 10, zi = i => -E + 2 * E * i / N;
  // folded keel: facets run from a deep spine out to the edges, deeper at the abutments
  const hull = (spine, rim) => { for (let i = 0; i < N; i++) { const z0 = zi(i), z1 = zi(i + 1), f = (t, j) => spine(Math.abs(t / E)) * (lod > 1 ? 1 : j % 2 ? 1.12 : .9), d0 = y - f(z0, i), d1 = y - f(z1, i + 1), q = y - rim, k = b.x;
    K.quad('soffit', [[a, q, z0], [k - .6, d0, z0], [k - .6, d1, z1], [a, q, z1]]); K.quad('soffit', [[k - .6, d0, z0], [k + .6, d0, z0], [k + .6, d1, z1], [k - .6, d1, z1]]); K.quad('soffit', [[k + .6, d0, z0], [c, q, z0], [c, q, z1], [k + .6, d1, z1]]); } };
  rail(K, solid, 'z', -E, E, a + .1, y, lod); rail(K, solid, 'z', -E, E, c - .1, y, lod);
  if (b.kind === 'slim') {
    hull(t => 2.7 + 1.9 * t * t, 1.7); bridgeEdges(K, v, b, lod, 2.1);
    if (lod < 1) K.box('timber', b.x - b.w * .26, b.x + b.w * .26, y, y + .03, -E, E, 'yzZ');
  } else if (b.kind === 'garden') {
    // storey-deep bronze trusses with a second line of planting on the bottom chord
    const D = 4.6; bridgeEdges(K, v, b, lod, 1.3);
    for (const e of [-1, 1]) { const x = b.x + e * (b.w / 2 + .2); K.box('bronze', x - .4, x + .4, y - D - .5, y - D + .5, -E, E, 'zZ'); const n = lod > 1 ? 4 : lod ? 6 : 9, p = 2 * E / n; for (let i = 0; i < n; i++) { const z0 = -E + i * p, zm = z0 + p / 2; K.bar('bronze', [x, y - D + .4, z0], [x, y - 1, zm], .42, .5); K.bar('bronze', [x, y - 1, zm], [x, y - D + .4, z0 + p], .42, .5); }
      if (lod < 2) for (const [z0, z1] of [[-24, -8], [-3, 11], [15, 25]]) spill(K, 'z', z0, z1, x + e * .4, e, y - D + .5, lod, v + b.level * 3.3 + e, { lo: 1, hi: 5.5, mound: .8, gate: .34 }); }
    K.flat('soffit', a, c, -E, E, y - D + .1, true); K.flat('dark', a, c, -E, E, y - .5, true);
    if (lod < 2) { const n = lod ? 5 : 8; for (let i = 0; i < n; i++) { const z = -E + (i + .5) * 2 * E / n, h = i % 2 ? .5 : 1.1; K.box('soffit', a + 1, c - 1, y - D - h, y - D + .1, z - 1.7, z + 1.7, 'Y'); } }
    if (!lod) K.near(b.level, () => { for (const e of [-1, 1]) F.bench(K, solid, b.x + e * (b.w / 2 - 1.1), y, 0, Math.PI / 2 * -e, 3.2); });
  } else {
    // plaza: a broad folded copper hull between planted concrete flanks
    hull(t => 4.4 + 3.4 * t * t, 2.4); bridgeEdges(K, v, b, lod, 3); if (lod > 1) return;
    const nr = lod ? 3 : 5; for (let i = 0; i < nr; i++) for (const e of [-1, 1]) { const u = (i + .7) / nr, x = b.x + e * (.6 + (b.w / 2 - .6) * u), h = t => 2.4 + (2 + 3.4 * t * t) * (1 - u) + .35; for (let j = 0; j < 4; j++) { const z0 = -E + j * E / 2, z1 = z0 + E / 2; K.bar('bronze', [x, y - h(Math.abs(z0 / E)), z0], [x, y - h(Math.abs(z1 / E)), z1], .3, .8); } }
    const q = P.plazaPools(v).find(p => p.level === b.level), h = .42;
    for (const [x0, x1, z0, z1] of [[q.x - q.hx, q.x + q.hx, -q.hz, -q.hz + .5], [q.x - q.hx, q.x + q.hx, q.hz - .5, q.hz], [q.x - q.hx, q.x - q.hx + .5, -q.hz + .5, q.hz - .5], [q.x + q.hx - .5, q.x + q.hx, -q.hz + .5, q.hz - .5]]) K.box('sand', x0, x1, y, y + h, z0, z1, 'y');
    K.flat('water', q.x - q.hx + .5, q.x + q.hx - .5, -q.hz + .5, q.hz - .5, y + .33); if (solid) solid.push({ x0: q.x - q.hx, x1: q.x + q.hx, z0: -q.hz, z1: q.hz, y0: y, y1: y + .5 });
    if (lod) return;
    K.near(b.level, () => {
      const r = rng(v, b.level, 71); for (let i = 0; i < 5; i++) K.rock('rock', q.x + r.range(-3, 3), y + .2, r.range(-2.4, 2.4), r.range(.4, 1), r.range(.3, .7), r.range(.4, 1), i + v);
      for (const e of [-1, 1]) for (const s of [-1, 1]) { F.bench(K, solid, q.x + e * 7.6, y, s * 2.2, e * Math.PI / 2, 3); F.lamp(K, solid, b.x + e * (b.w / 2 - 1.3), y, s * 13); }
      for (let i = 0; i < 32; i++) { const g = t => t / 32 * 6.2832, P2 = (t, d) => [q.x + Math.cos(t) * d, y + .018, Math.sin(t) * d * .92]; K.quad('bronze', [P2(g(i), 8.6), P2(g(i + 1), 8.6), P2(g(i + 1), 8.9), P2(g(i), 8.9)].reverse()); }
      for (const e of [-1, 1]) F.slot(K, solid, r, e > 0 ? 'market' : 'kiosk', q.x + e * (b.w / 2 - 6.6), y, 0, 5, 0, 0, true);
      for (const s of [-1, 1]) F.cafe(K, solid, r, b.x, y, s * 23.2, Math.min(12, b.w - 22), 2.6, 0);
    });
  }
}
