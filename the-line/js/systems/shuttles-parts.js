// Shapes of the shuttle system: guideway per bay variant, stops, and the pod.
import * as THREE from 'three';
import { M } from '../materials.js';
import { EDGE, SHUTTLE_Z as Z, SHUTTLE_DY as RUN } from '../config.js';
import { plan } from '../layout.js';
import { Geo, F, lit, materials } from './lifts-kit.js';

export const POD = { L: 7.8, hw: 1.12, floor: .35, top: 2.78 };
export const FLOOR = RUN + POD.floor;                 // platform and pod floor above the deck
export const PLAT = { len: 11, z0: 24.5, z1: 28.66, run: 11.6, r0: 26.45, r1: 28.05 };
const WHITE = [.70, .71, .71, .42, .15, 0, 0];

/** Where a stop fits on level k of variant v: platform x0..x1 and ramp foot -> head, clear of the core and the bridges. */
const spots = new Map();
export function stopSpot(v, k) {
  const key = v * 8 + k; if (spots.has(key)) return spots.get(key);
  const holes = [[-11.6, 11.6], ...plan(v).bridges.filter(b => b.level === k).map(b => [b.x - b.w / 2 - .8, b.x + b.w / 2 + .8])].sort((a, b) => a[0] - b[0]);
  const gaps = []; let x = -69.5; for (const [a, b] of [...holes, [69.5, 70]]) { if (a > x) gaps.push([x, a]); x = Math.max(x, b); }
  // the public realm may put a bench or a telescope by the railing every 14 m: keep the foot of the ramp between two of them
  const clear = (foot, s) => { for (let q = -56; q <= 56; q += 14) { const d = (q - foot) * s; if (q && d > -2.6 && d < 4) return false; } return true; };
  const need = PLAT.run + PLAT.len + .8; let s = 1, foot = 0, score = 1e9;
  for (const [a, b] of gaps) for (const t of [1, -1]) for (let f = 1.2; f <= b - a - need + 1.2; f += .1) { const q = t > 0 ? a + f : b - f, c = Math.abs(q) + (clear(q, t) ? 0 : 100); if (c < score) { score = c; s = t; foot = q; } }
  const head = foot + s * PLAT.run, end = head + s * PLAT.len, r = { s, foot, head, end, x0: Math.min(head, end), x1: Math.max(head, end), x: (head + end) / 2 }; spots.set(key, r); return r;
}

/** lod 0 = plain beam and piers at every level + round piers, collars and ribs on the levels near the visitor. */
export function buildGuideway(v, lod, kind) {
  if (kind === 'gate' || lod > 2) return null;
  const K = new Geo(), solid = [], { kit } = materials(), detail = [];
  for (let k = 1; k <= 4; k++) { const D = new Geo(), y = k * 100 + RUN, near = plan(v).bridges.filter(b => b.level === k); for (const s of [-1, 1]) { K.side = D.side = s;
    if (lod === 2) { K.box(-70, 70, y - .9, y, Z - 1, Z + 1, F.steelPanel, 'xXy'); K.quad([-70, y - .9, Z - 1], [70, y - .9, Z - 1], [70, y - .9, Z + 1], [-70, y - .9, Z + 1], F.copper); continue; }
    // steel box beam with a weathered copper belly
    const P = (z, h) => [z, y + h], sec = [P(Z + 1.05, -.42), P(Z + .5, -.95), P(Z - .5, -.95), P(Z - 1.05, -.42)], strip = (p, q, f) => K.quad([-70, p[1], p[0]], [70, p[1], p[0]], [70, q[1], q[0]], [-70, q[1], q[0]], f);
    strip(P(Z - 1.05, -.06), P(Z - 1.05, -.42), F.steelPanel); strip(sec[3], sec[2], F.copper); strip(sec[2], sec[1], F.copper); strip(sec[1], sec[0], F.copper); strip(sec[0], P(Z + 1.05, -.06), F.steelPanel); strip(P(Z + 1.05, -.06), P(Z - 1.05, -.06), F.steel);
    for (const e of [-1, 1]) { K.box(-70, 70, y - .06, y, Z + e * .72 - .26, Z + e * .72 + .26, F.steelDark, 'xXy'); K.box(-70, 70, y - .3, y - .24, Z + e * 1.06 - .015, Z + e * 1.06 + .015, F.soft, 'xX' + (e > 0 ? 'z' : 'Z')); }
    K.box(-70, 70, y - .06, y + .05, Z - .11, Z + .11, F.bronzeDark, 'xXy');
    if (!lod) for (let x = -65; x < 70; x += 10) D.box(x - .03, x + .03, y - .97, y - .05, Z - 1.07, Z + 1.07, F.steelDark, 'yY');
    for (const x0 of [-60, -40, -20, 20, 40, 60]) {
      let x = x0; for (const b of near) { const h = b.w / 2 + 1.6; if (Math.abs(x - b.x) < h) x = b.x + (x > b.x ? h : -h); } if (Math.abs(x) < 12) continue;
      K.box(x - .16, x + .16, k * 100, y - .9, Z - .16, Z + .16, F.steel, 'yY');
      if (!lod) { D.rod('y', k * 100, y - 1.6, x, -Z, .25, F.steel, 12, false); D.rod('y', k * 100, k * 100 + .05, x, -Z, .42, F.bronzeDark, 12);
        const c = (a, b) => D.quad([a[0], y - 1.75, a[1]], [b[0], y - 1.75, b[1]], [b[2], y - .94, b[3]], [a[2], y - .94, a[3]], F.copper), q = [[x - .17, Z - .21, x - .3, Z - .52], [x - .17, Z + .21, x - .3, Z + .52], [x + .17, Z + .21, x + .3, Z + .52], [x + .17, Z - .21, x + .3, Z - .52]]; for (let n = 0; n < 4; n++) c(q[n], q[(n + 1) % 4]); }
      solid.push({ x0: x - .24, x1: x + .24, y0: k * 100, y1: y - .9, z0: s * Z - .24, z1: s * Z + .24 });
    }
  } if (!D.empty) detail.push({ geometry: D.build(), material: kit, cast: false, y0: k * 100, y1: k * 100 + 8, reach: 108 }); }
  return { meshes: [{ geometry: K.build(), material: kit, cast: lod === 0 }, ...detail], solid };
}

/** A stop beyond about 600 m: platform, canopy and stair as plain slabs. */
function farStop(v, depot) {
  const K = new Geo(); if (depot !== 'east') for (const s of [-1, 1]) { K.side = s; for (let k = 1; k <= 4; k++) { const y = k * 100 + FLOOR, p = stopSpot(v, k), { x0, x1 } = p, { z0, z1, r0, r1 } = PLAT;
    K.box(x0, x1, y - .36, y, z0, z1, F.steelDark); K.box(x0 - .3, x1 + .3, y + 3.2, y + 3.3, 24.1, 28.7, WHITE, 'y'); K.quad([x0, y + 3.2, 24.1], [x1, y + 3.2, 24.1], [x1, y + 3.2, 28.7], [x0, y + 3.2, 28.7], lit(F.timber, .5));
    const a = [p.foot, k * 100], b = [p.head, y]; for (const [z, f] of [[r0, 1], [r1, -1]]) { const q = [[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1] + .9, z], [a[0], a[1] + .9, z]]; K.quad(...((b[0] < a[0]) === (f > 0) ? q : q.reverse()), F.steel); } } }
  return { meshes: K.empty ? [] : [{ geometry: K.build(), material: materials().kit, cast: false }] };
}

/** Platforms, canopies and escalators of the stops in one bay. ends: 'west' | 'east' adds the depot at the end of the line. */
export function buildStop(v, lod, depot) {
  if (lod > 1) return farStop(v, depot);
  const K = new Geo(), G = new Geo(), T = new Geo(), S = new Geo(), { kit, sign, signs } = materials(), solid = [];
  for (const s of [-1, 1]) { for (const g of [K, G, T, S]) g.side = s;
    for (let k = 1; k <= 4; k++) {
      const D = k * 100, y = D + FLOOR;
      if (depot) { const a = depot === 'west' ? -70 : 55, b = a + 15, o = depot === 'west' ? 'X' : 'x'; K.box(a, b, D + RUN + 3.3, D + RUN + 3.5, Z - 1.9, Z + 1.9, WHITE); for (const e of [-1, 1]) K.box(a, b, D + RUN - 1, D + RUN + 3.4, Z + e * 1.85 - .06, Z + e * 1.85 + .06, WHITE); K.box(depot === 'west' ? a : b - .1, depot === 'west' ? a + .1 : b, D + RUN - 1, D + RUN + 3.4, Z - 1.9, Z + 1.9, F.steelDark, o); }
      if (depot === 'east') continue;
      const p = stopSpot(v, k), { x0, x1 } = p, { z0, z1, r0, r1 } = PLAT;
      // platform
      K.box(x0, x1, y - .14, y, z0, z1, [.40, .37, .33, .6, 0, .04, 4], 'y'); K.box(x0, x1, y - .36, y - .14, z0 + .12, z1 - .1, F.steelDark, 'Yy'); T.quad([x0, y - .36, z0 + .12], [x1, y - .36, z0 + .12], [x1, y - .36, z1 - .1], [x0, y - .36, z1 - .1]);
      K.box(x0, x1, y, y + .008, z1 - .55, z1 - .45, F.amber.map((c, i) => i === 5 ? .7 : c), 'y');
      for (const e of [.18, .82]) { const x = x0 + (x1 - x0) * e; K.rod('y', D, y - .36, x, -27.2, .14, WHITE, 10); solid.push({ x0: x - .14, x1: x + .14, y0: D, y1: y - .4, ...(s > 0 ? { z0: 27.06, z1: 27.34 } : { z0: -27.34, z1: -27.06 }) });
        K.bar([x, y - 1.6, 27.1], [x, y - .36, z0 + .3], .06, WHITE); K.box(x - .05, x + .05, y, y + 3.2, 24.72, 24.82, F.steelDark); K.box(x - .05, x + .05, y + 3.06, y + 3.2, 24.7, z1, F.steelDark); }
      // canopy with timber soffit and light lines
      K.box(x0 - .3, x1 + .3, y + 3.2, y + 3.3, 24.1, 28.7, WHITE, 'y'); T.quad([x0 - .3, y + 3.2, 24.1], [x1 + .3, y + 3.2, 24.1], [x1 + .3, y + 3.2, 28.7], [x0 - .3, y + 3.2, 28.7]); for (const z of [25.4, 28.2]) K.box(x0, x1, y + 3.15, y + 3.2, z - .03, z + .03, F.lamp, 'Y');
      // balustrade on the canyon side and at the far end, screen towards the track with a gap at the doors
      const rail = (a, b, c, d) => { G.quad([Math.max(a, c), y, Math.min(b, d)], [Math.min(a, c), y, Math.max(b, d)], [Math.min(a, c), y + 1.12, Math.max(b, d)], [Math.max(a, c), y + 1.12, Math.min(b, d)]); K.bar([a, y + 1.14, b], [c, y + 1.14, d], .028, F.bronze); };
      rail(x0, z0 + .05, x1, z0 + .05); rail(p.end, z0 + .05, p.end, z1 - .1); rail(p.head, z0 + .05, p.head, r0 - .1);
      for (const [a, b] of [[x0, p.x - .85], [p.x + .85, x1]]) { rail(a, z1 - .04, b, z1 - .04); for (const x of [a, b]) K.box(x - .035, x + .035, y, y + 1.14, z1 - .08, z1, F.steelDark); }
      if (!lod) { K.box(p.x - 3.6, p.x - 1.6, y + .4, y + .47, 25.0, 25.45, F.timber); for (const x of [p.x - 3.4, p.x - 1.8]) K.box(x - .04, x + .04, y, y + .4, 25.05, 25.4, F.steelDark); }
      // signs: over the track side, and on the canopy edge towards the boulevard
      const way = s < 0 ? ['INLAND'] : ['TO THE SEA'];
      if (lod < 2) K.box(p.x - 2.7, p.x + 2.7, y + 2.5, y + 2.95, 28.52, 28.62, F.black);
      if (lod < 2) { signs.write(S, ['SHUTTLE', ...way, 'right'], left(s, p.x), y + 2.64, 28.505, .2, F.lamp); signs.write(S, ['SHUTTLE', ...way, 'LEVEL', k * 100, 'm'], -left(s, p.x), y + 2.64, 28.635, .2, F.lamp, 0, true); }
      // escalator: truss, balustrades, hand rails, comb plates
      const { foot, head } = p, sl = FLOOR / PLAT.run, X = t => foot + (head - foot) * t, Y = t => D + FLOOR * t;
      for (const z of [r0 - .12, r1 + .12]) { const q = [[X(0), D + .16, z], [X(1), Y(1) + .16, z], [X(1), Y(1) - .75, z], [X(.11), D + .02, z], [X(0), D + .02, z]];
        for (const [a, b, c, d] of [[q[0], q[1], q[2], q[3]], [q[0], q[3], q[4], q[4]]]) { K.quad(a, b, c, d, F.steel); K.quad(d, c, b, a, F.steel); }
        G.quad([X(0), Y(0) + .16, z], [X(1), Y(1) + .16, z], [X(1), Y(1) + .98, z], [X(0), Y(0) + .98, z]); K.bar([X(-.06), Y(0) + .98, z], [X(0), Y(0) + 1.0, z], .035, F.black); K.bar([X(0), Y(0) + 1.0, z], [X(1), Y(1) + 1.0, z], .035, F.black);
        const zz = z < 27 ? [z - .06, z + .04] : [z - .04, z + .06]; for (let n = 1; n < 12; n++) solid.push({ x0: Math.min(X(n / 12), X((n + 1) / 12)), x1: Math.max(X(n / 12), X((n + 1) / 12)), y0: D, y1: Y((n + 1) / 12) + 1, z0: s > 0 ? zz[0] : -zz[1], z1: s > 0 ? zz[1] : -zz[0] }); }
      const under = (a, b, dy, f, up) => { const lo = [X(a), Y(a) + dy], hi = [X(b), Y(b) + dy], fl = (hi[0] > lo[0]) === up; const A = [lo[0], lo[1], r1 + .1], B = [hi[0], hi[1], r1 + .1], C = [hi[0], hi[1], r0 - .1], E = [lo[0], lo[1], r0 - .1]; fl ? K.quad(A, B, C, E, f) : K.quad(E, C, B, A, f); };
      under(0, 1, -.12, F.black, true); under(.11, 1, -.75, F.steelDark, false);
      K.box(Math.min(foot, foot - p.s * 1), Math.max(foot, foot - p.s * 1), D + .005, D + .02, r0, r1, F.steel, 'y');
      if (lod) under(0, 1, 0, F.steelDark, true);
    } }
  return { meshes: [[K, kit, lod < 1, 0], [T, M.timber, false, 0], [G, M.glassRail, false, 4], [S, sign, false, 3]].filter(m => !m[0].empty).map(([g, material, cast, order]) => ({ geometry: g.build(), material, cast, order })), solid };
}
const left = (s, x) => x * s;                         // signs measure x towards the reader's left

/** Average the normals of coincident vertices that meet at less than about 45 degrees. */
function soften(g) {
  const P = g.attributes.position, N = g.attributes.normal, m = new Map(), out = new Float32Array(N.array.length);
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)},${Math.round(P.getY(i) * 500)},${Math.round(P.getZ(i) * 500)}`; m.has(k) ? m.get(k).push(i) : m.set(k, [i]); }
  for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) if (N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) > .7) { x += N.getX(j); y += N.getY(j); z += N.getZ(j); } const d = Math.hypot(x, y, z) || 1; out.set([x / d, y / d, z / d], i * 3); }
  N.array.set(out); return g;
}

/** One moving step of the escalator, 1.6 m wide, going up along local +x. */
export function stepGeometry() { const K = new Geo(); K.box(-.2, .22, -.24, 0, -.79, .79, F.rubber); K.box(-.2, -.188, -.012, .002, -.79, .79, [.5, .33, .05, .6, 0, 0, 0]); return K.build(); }

/** Pod: x along the track (front at -x), doors on local -z, y = 0 at the running surface. detail 2 near, 1 middle distance, 0 far. */
export function podParts(detail = 2) {
  const K = new Geo(), G = new Geo(), leafK = new Geo(), leafG = new Geo(), H0 = .2, H1 = POD.top, yc = (H0 + H1) / 2;
  // half section [|z|, y] from keel to crown; the glazing runs from the belt line (.80) to the cant rail (2.32)
  const half = detail === 0 ? [[0, .2], [1.02, .42], [1.09, .80], [1.08, 2.32], [.86, 2.65], [0, 2.78]] : detail === 1 ? [[0, .2], [.96, .27], [1.09, .80], [1.12, 1.8], [1.08, 2.32], [.86, 2.65], [0, 2.78]] : [[0, .2], [.78, .2], [.96, .27], [1.05, .42], [1.09, .80], [1.115, 1.3], [1.12, 1.8], [1.08, 2.32], [1.0, 2.52], [.86, 2.65], [.62, 2.73], [.3, 2.775], [0, 2.78]];
  const ring = [...half, ...half.slice(1, -1).reverse().map(([z, y]) => [-z, y])], N = ring.length;
  const xs = detail === 0 ? [-3.9, -3.3, 3.3, 3.9] : detail === 1 ? [-3.9, -3.68, -3.1, -.86, -.76, .76, .86, 3.1, 3.68, 3.9] : [-3.9, -3.84, -3.68, -3.4, -2.9, -2.82, -2.2, -1.5, -.86, -.76, .76, .86, 1.5, 2.2, 2.82, 2.9, 3.4, 3.68, 3.84, 3.9];
  const sc = x => { const t = Math.max(0, (Math.abs(x) - 2.0) / 1.9); return [1 - .26 * t ** 3.2, 1 - .34 * t ** 3]; };
  const pt = (x, k) => { const [z, y] = ring[k % N], [w, h] = sc(x); return [x, yc - .28 * (1 - h) * (H1 - H0) + (y - yc) * h, z * w]; };
  const ROOF = [.80, .81, .80, .24, .1, 0, 0], LOW = [.62, .64, .66, .26, .35, 0, 0], IN = [.60, .57, .52, .9, 0, .09, 7], GL = [1, 1, 1, .05, 0, 0, 0], FRIT = [.02, .022, .025, .12, .2, 0, 0], DARK = [.03, .032, .035, .9, 0, 0, 7];
  const face = (g, q, f) => g.quad(q[0], q[1], q[2], q[3], f), DOOR = detail > 1 ? xs.indexOf(-.76) : -1;
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < N; k++) {
    const q = [pt(xs[i], k), pt(xs[i], k + 1), pt(xs[i + 1], k + 1), pt(xs[i + 1], k)], y0 = ring[k][1], y1 = ring[(k + 1) % N][1], lo = Math.min(y0, y1), hi = Math.max(y0, y1), sideZ = ring[k][0] + ring[(k + 1) % N][0];
    const door = i === DOOR && sideZ < -1.9 && lo > .4 && hi < 2.4, win = lo > .78 && hi < 2.33, slim = xs[i + 1] - xs[i] < .11 && Math.abs(xs[i]) < 3 || Math.abs(xs[i] + xs[i + 1]) > 7;
    const [a, b] = door ? [leafK, leafG] : [K, G], r = (door ? q.map(p => [p[0] / 2, p[1], p[2]]) : q).reverse();
    if (win && !slim && detail) face(b, r, GL); else { const f = win ? FRIT : lo > 1.5 ? ROOF : LOW; face(a, r, f); if (detail > 1 || detail && !win) face(a, [...r].reverse().map(p => [p[0], p[1] - (p[1] - yc) * .012, p[2] * .985]), win ? DARK : IN); }
  }
  // ends: windscreen and lamps
  for (const e of [-1, 1]) { const x = e * 3.9; for (let k = 0; k < half.length - 1; k++) { const a = pt(x, k), b = pt(x, k + 1), c = [b[0], b[1], -b[2]], d = [a[0], a[1], -a[2]], glazed = half[k][1] > .78 && half[k + 1][1] < 2.33, g = glazed && detail ? G : K, f = glazed ? detail ? GL : FRIT : half[k][1] < 1 ? FRIT : ROOF; g.quad(...(e > 0 ? [c, b, a, d] : [b, c, d, a]), f); if (g === K && detail > 1) g.quad(...(e > 0 ? [d, a, b, c] : [a, d, c, b]).map(p => [p[0] - e * .02, p[1], p[2]]), IN); }
    if (detail > 1) for (const z of [-1, 1]) K.box(Math.min(x, x + e * .015), Math.max(x, x + e * .015), .7, 2.2, z * .76 - .06, z * .76 + .06, FRIT);
    if (detail > 1) for (const z of [-1, 1]) leafK.box(-.38 + (z > 0 ? .73 : 0), -.35 + (z > 0 ? .73 : 0), .45, 2.3, -1.14, -1.09, F.black);
    K.box(Math.min(x, x + e * .02), Math.max(x, x + e * .02), .62, .67, -.66, .66, e < 0 ? [1, .95, .88, .5, 0, 7, 0] : [1, .06, .03, .5, 0, 3, 0], 'xXyY'.replace(e < 0 ? 'x' : 'X', '')); }
  if (detail < 2) {      // enough of the cabin to see through the windows
    if (detail) { const f = POD.floor; K.quad([-3.5, f, 1], [3.5, f, 1], [3.5, f, -1], [-3.5, f, -1], lit(F.stone, .2)); K.box(-2.9, 2.9, f, f + .9, .55, .98, lit(F.cushion, .15), 'yxXZ'); for (const [a, b] of [[-2.9, -1.2], [1.2, 2.9]]) K.box(a, b, f, f + .9, -.98, -.55, lit(F.cushion, .15), 'yxXz'); K.box(-3, 3, 2.5, 2.53, -.7, .7, F.soft, 'xXzZY'); K.box(-2.8, 2.8, .05, .3, -.8, .8, F.black, 'yY'); }
    return { body: soften(K.build()), glass: detail ? soften(G.build()) : null };
  }
  for (const e of [-1, 1]) for (const s of [-1, 1]) { K.box(e * 2.3 - .5, e * 2.3 + .5, .0, .3, s * .72 - .16, s * .72 + .16, F.black); }
  // interior: floor, benches, poles, light
  const fl = POD.floor; K.box(-3.5, 3.5, fl - .1, fl, -1.02, 1.02, lit(F.stone, .2)); K.box(-3, 3, 2.62, 2.65, -.09, .09, F.soft); for (const e of [-1, 1]) K.box(-2.9, 2.9, 2.5, 2.53, e * .72 - .03, e * .72 + .03, F.soft);
  const seat = (x0, x1, z0, z1, back) => { K.box(x0, x1, fl + .36, fl + .46, z0, z1, lit(F.cushion, .2)); K.box(x0 + .05, x1 - .05, fl, fl + .36, z0 + (back > 0 ? .1 : 0), z1 - (back < 0 ? .1 : 0), F.steelDark); K.box(x0, x1, fl + .46, fl + .9, back > 0 ? z1 - .08 : z0, back > 0 ? z1 : z0 + .08, lit(F.seat, .08)); };
  for (let x = -2.9; x < 2.8; x += .58) seat(x, x + .54, .5, .98, 1); for (const a of [-2.9, -2.32, -1.74, 1.2, 1.78, 2.36]) seat(a, a + .54, -.98, -.5, -1);
  for (const x of [-1.0, 1.0]) for (const z of [-.46, .46]) K.rod('y', fl, 2.55, x, -z, .017, F.bronze, 8); for (const z of [-.46, .46]) K.rod('x', -2.8, 2.8, -z, 2.2, .015, F.bronze, 6);
  K.box(-.74, .74, 2.45, 2.52, -1.13, -1.09, F.lamp); K.box(-.8, -.75, .36, 2.45, -1.13, -1.03, F.steelDark); K.box(.75, .8, .36, 2.45, -1.13, -1.03, F.steelDark);
  return { body: soften(K.build()), glass: soften(G.build()), leaf: soften(leafK.build()), leafGlass: soften(leafG.build()) };
}
