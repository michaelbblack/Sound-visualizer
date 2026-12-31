// Park district, the shore: fourteen seat-high steps of rammed earth that follow wandering contour
// lines from the boulevard down to a long pool at the glass. Where the lines spread there is lawn,
// where they close up there are stone seats, in between there are beds of desert flowers.
import * as THREE from 'three';
import { K, ALL, YP, boulder, noise3, room } from './hero-park-geo.js';
import { Y, AXIS, vault, endWall } from './hero-park-vault.js';
import * as MT from './hero-park-mat.js';
import { fallAt } from './hero-park-water.js';
import { rng } from '../core/rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const N = 14, DH = .46, LOW = -N * DH, WATER = LOW - .34, QUAY = 3.6, A0 = -65, A1 = 345;
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CORES = [0, 140, 280], FLIGHTS = [-34, 24, 107, 168, 238, 322], WET = [196, 201.25], PIERS = [[-52, -41], [128, 138], [252, 266]];
/** Lines of the steps at a: z of each riser, top first, then the edge of the quay's upper side and of the pool. */
const memo = new Map();
export function contours(a) {
  const key = Math.round(a * 8); let c = memo.get(key); if (c) return c; a = key / 8;
  let top = 51.6 + 2.2 * Math.sin(a * .05 + .6); for (const k of CORES) top += (66.2 - top) * sm(30, 12.5, Math.abs(a - k));
  const foot = 81.2 + 2.6 * Math.sin(a * .038 + 2) + 1.2 * Math.sin(a * .09), w = []; let sum = 0;
  for (let k = 0; k < N - 1; k++) { const v = Math.exp(1.55 * Math.sin(k * 2.15 + a * .024) + 1.15 * Math.sin(k * .95 - a * .041 + 1)); w.push(v); sum += v; }
  const min = .72, free = Math.max(0, foot - top - min * (N - 1)); c = [top]; for (const v of w) c.push(c.at(-1) + min + free * v / sum); c.push(foot + QUAY); memo.set(key, c); if (memo.size > 6000) memo.clear(); return c;
}
const steps = (c, z) => { let n = 0; while (n < N && z > c[n]) n++; return n; };
const flight = a => { let d = 1e9; for (const f of FLIGHTS) d = Math.min(d, Math.abs(a - f)); return d; };
/** What grows on tread k (0 is the upper ground): bed share, stone share. */
function cover(a, k, w) {
  const f = sm(2.6, 2.1, flight(a)), wet = sm(3.4, 2.9, Math.abs(a - (WET[0] + WET[1]) / 2)), narrow = sm(1.75, 1.3, w), n = noise3(a * .045 + k * 3.7, k * 1.9, 4.2);
  const bed = sm(.42, .48, n) * sm(9, 6, w) * (1 - Math.max(f, narrow)); return [Math.max(bed, wet * .9), Math.max(f, narrow) * (1 - wet)];
}
const ringOut = f => 42.7 + 5.2 * sm(.42, .16, Math.abs(f - Math.PI / 2)), RING = { a: 70, z: 47, in: 39.3 };
const onRing = (a, z) => { const x = a - RING.a, y = z - RING.z, r = Math.hypot(x, y); return z > 47.2 && r > RING.in && r < ringOut(Math.atan2(y, x)); };
const inCore = (a, z, m = 0) => CORES.some(c => Math.abs(a - c) < 9.7 + m && z < AXIS + 9.7 + m);
const ground = (a, z) => { const c = contours(a); return -DH * steps(c, z); };
/** Floor under absolute height ymax, or null. */
export function parkGround(a, z, ymax) {
  if (a < A0 || a > A1 || z > 96.4 || inCore(a, z)) return null;
  if (ymax >= Y && onRing(a, z)) return Y + .06;
  const c = contours(a); if (z > c[N]) { const p = PIERS.find(q => a > q[0] && a < q[1]); return p && z < 93 ? Y + LOW + .05 : null; }
  if (flight(a) < 2) { const n = steps(c, z); if (n < N && c[n] - z < .4) return Y - DH * n - .0; if (n && z - c[n - 1] < .36) return Y - DH * n + DH / 2; }
  return Y - DH * steps(c, z);
}
export const bladeHeight = (a, z) => Y + ground(a, z);
export function bladeCover(a, z) {
  if (a < A0 || a > A1 || inCore(a, z, .6)) return 0; const c = contours(a), k = steps(c, z); if (k >= N) return 0;
  const up = k ? z - c[k - 1] : z - 49, dn = c[k] - z; if (up < .7 || dn < .55) return 0; const [b, s] = cover(a, k, k ? c[k] - c[k - 1] : 7); return Math.max(0, 1 - 1.2 * b - s) * (.72 + .28 * Math.sin(a * .7 + z * .9));
}

/** Everything of one bay on the south side of level 3. */
export function terrace(S, core) {
  vault(S, core); const r = rng(core + 70, 88);
  if (core === 0) endWall(S, -1, room, r); if (core === 280) endWall(S, 1, room, r);
  const lod = S.lod, W = S.W, a0 = Math.max(core - 70, A0), a1 = Math.min(core + 70, A1), da = lod > 2 ? 17.5 : lod > 1 ? 7 : lod ? 3.5 : 1.75;
  const P = [], E = [], I = [], pool = { P: [], E: [], I: [] }, A = []; for (let a = core - 70; a <= core + 70.01; a += da) A.push(Math.max(a0, Math.min(a1, a)));
  const row = (c, k) => k ? [c[k - 1], c[k]] : [44, c[0]], put = (B, x, y, z, e) => { B.P.push(x, y, z); B.E.push(...e); return B.P.length / 3 - 1; }, G = { P, E, I };
  for (let i = 0; i + 1 < A.length; i++) {
    const p = A[i], q = A[i + 1], cp = contours(p), cq = contours(q), m = (p + q) / 2; if (q - p < .1) continue;
    if (lod > 1) { const v = [[p, 0, 44], [q, 0, 44], [q, 0, cq[0]], [p, 0, cp[0]], [q, LOW, cq[N - 1]], [p, LOW, cp[N - 1]], [q, LOW, cq[N]], [p, LOW, cp[N]]].map(t => put(G, t[0], Y + t[1], t[2], [0, .35, t[1] ? .3 : 0, 0])); for (const [x, y, z, w] of [[0, 1, 2, 3], [3, 2, 4, 5], [5, 4, 6, 7]]) I.push(v[x], v[w], v[z], v[x], v[z], v[y]); }
    else for (let k = 0; k <= N; k++) {
      const y = Y - DH * k, [z0p, z1p] = row(cp, k), [z0q, z1q] = row(cq, k), n = k ? 1 : 7, quay = k === N;
      if (!quay) { let old = null; const wp = k ? z1p - z0p : 7, wq = k ? z1q - z0q : 7, ep = cover(p, k, wp), eq = cover(q, k, wq);
        for (let j = 0; j <= n; j++) { const t = j / n, zp = z0p + (z1p - z0p) * t, zq = z0q + (z1q - z0q) * t, pv = k ? 0 : sm(48.6, 47.4, (zp + zq) / 2); const e = (c, z, z0, z1) => [k ? z0 - z : -9, Math.max(c[0] * (1 - pv), 0), Math.max(c[1], pv), 1 + z1 - z], L = [put(G, p, y, zp, e(ep, zp, z0p, z1p)), put(G, q, y, zq, e(eq, zq, z0q, z1q))];
          if (old && !inCore(m, (P[old[0] * 3 + 2] + zp) / 2)) I.push(old[0], L[0], L[1], old[0], L[1], old[1]); old = L; } }
      else W.quad(K.PAVE, [[p, y, z1p], [q, y, z1q], [q, y, z0q], [p, y, z0p]], 3);
      const wet = m > WET[0] && m < WET[1];
      if (!quay) { // riser below this tread, its coping and the light under the lip
        W.quad(K.EARTH, [[p, y - DH, z1p], [q, y - DH, z1q], [q, y - .09, z1q], [p, y - .09, z1p]], 11, 1);
        W.quad(K.STONE, [[p, y - .09, z1p + .05], [q, y - .09, z1q + .05], [q, y + .012, z1q + .05], [p, y + .012, z1p + .05]], i * 7 & 255); if (!wet) W.quad(K.STONE, [[p, y + .012, z1p + .05], [q, y + .012, z1q + .05], [q, y + .012, z1q - .34], [p, y + .012, z1p - .34]], i * 7 & 255);
        if (flight(m) < 1.8 && lod < 1) W.box(K.STONE, p, q, y - DH, y - DH / 2, Math.min(z1p, z1q) - .1, (z1p + z1q) / 2 + .36, ALL & ~32, 9); }
      else { const sd = i * 5 & 255; W.quad(K.STONE, [[p, y + .03, z1p + .06], [q, y + .03, z1q + .06], [q, y + .03, z1q - .36], [p, y + .03, z1p - .36]], sd); W.quad(K.STONE, [[p, y - .6, z1p + .06], [q, y - .6, z1q + .06], [q, y + .03, z1q + .06], [p, y + .03, z1p + .06]], sd); W.quad(K.STONE, [[q, y, z1q - .36], [p, y, z1p - .36], [p, y + .03, z1p - .36], [q, y + .03, z1q - .36]], sd); }
    }
    // the pool: a beach of shallow water that deepens towards the glass and runs up to it without a rim
    const zs = lod > 1 ? [0, 1] : [0, .12, .4, 1], idx = zs.map(t => [[p, cp], [q, cq]].map(([a, c]) => put(pool, a, Y + WATER, c[N] + (96.9 - c[N]) * t, [.35 + 1.25 * sm(0, .55, t), .35 * sm(.05, 0, t), 0, 0]))); for (let j = 0; j + 1 < idx.length; j++) pool.I.push(idx[j][0], idx[j + 1][0], idx[j + 1][1], idx[j][0], idx[j + 1][1], idx[j][1]);
  }
  const make = (B, mat, o) => { const g = new THREE.BufferGeometry(), n = B.P.length / 3, nn = new Float32Array(n * 3); for (let i = 0; i < n; i++) nn[i * 3 + 1] = 1; g.setAttribute('position', new THREE.Float32BufferAttribute(B.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aEx', new THREE.Float32BufferAttribute(B.E, 4)); g.setIndex(B.I); S.mesh(g, mat, o); };
  make(G, MT.ground, { cast: false }); make(pool, MT.pool, { cast: false });
  W.box(K.EARTH, a0, a1, Y - 15, Y + WATER - .02, 96.9, 97.3, 16 | 32, 5); if (lod > 1) { trees(S, core, r); return; }
  W.quad(K.PAVE, [[core - 9.8, Y - .02, AXIS + 9.8], [core + 9.8, Y - .02, AXIS + 9.8], [core + 9.8, Y - .02, 44], [core - 9.8, Y - .02, 44]], 3);      // the lawn stops at the trunk: close the gaps between its ribs
  S.wall(core - 9.5, core + 9.5, Y, Y + 84, 47.4, AXIS + 9.6); for (const s of [-1, 1]) S.wall(core + s * 9.3 - .3, core + s * 9.3 + .3, Y, Y + 84, 44.2, 47.6);
  if (S.crowd) S.crowd.skip = (x, z) => KEEP.some(k => Math.hypot(x + core - k[0], z - k[1]) < 9);      // nobody right in front of the saved views
  if (core === 140) water(S); ring(S, core, r); piers(S, core, r); trees(S, core, r); beds(S, core, r); kiosks(S, core, r); people(S, core, r);
}
/** A runnel that falls down every step. */
function water(S) {
  for (let a = WET[0]; a < WET[1] - .1; a += 1.75) { const cp = contours(a), cq = contours(a + 1.75); for (let k = 1; k < N; k++) S.W.quad(K.WET, [[a, Y - DH * k + .02, cp[k] + .05], [a + 1.75, Y - DH * k + .02, cq[k] + .05], [a + 1.75, Y - DH * k + .02, cq[k - 1]], [a, Y - DH * k + .02, cp[k - 1]]], 4); }
  const own = S.extra; S.extra = [];
  const m = (WET[0] + WET[1]) / 2, c = contours(m); for (let k = 1; k < N; k++) { const lip = Math.max(contours(WET[0])[k], contours(WET[1])[k], c[k]) + .07; fallAt(S, WET[0] + .3, WET[1] - .3, Y - DH * k + .04, lip, DH + .04, 1, .45, 30 + k); }
  const falls = S.extra, g = mergeGeometries(falls.map(f => f.geometry)); S.extra = own; g.computeBoundingSphere(); S.extra.push({ ...falls[0], geometry: g });      // one draw for all of them
}
/** The ring: a level walk that leaves the upper ground, crosses the falling steps and hangs over the pool. */
function ring(S, core, r) {
  const n = 64, W = S.W, F = S.F, at = (f, q) => [RING.a + Math.cos(f) * q, RING.z + Math.sin(f) * q], y = Y + .06, inner = [], outer = [];
  for (let i = 0; i <= n; i++) { const f = .02 + (Math.PI - .04) * i / n; inner.push(at(f, RING.in)); outer.push(at(f, ringOut(f))); }
  const mine = i => { const a = (inner[i][0] + inner[i + 1][0]) / 2; return a > core - 70 && a <= core + 70; };
  for (let i = 0; i < n; i++) if (mine(i)) {
    const [p, q, s, t] = [inner[i], inner[i + 1], outer[i + 1], outer[i]], v = (h, k) => [k[0], h, k[1]], d = .55; W.quad(K.BOARD, [v(y, p), v(y, q), v(y, s), v(y, t)], 4);
    W.quad(K.STONE, [v(y - d, q), v(y - d, p), v(y + .04, p), v(y + .04, q)], 4); W.quad(K.STONE, [v(y - d, t), v(y - d, s), v(y + .04, s), v(y + .04, t)], 4); W.quad(K.TIMBER, [v(y - d, p), v(y - d, t), v(y - d, s), v(y - d, q)], 4);
    F.bar(K.GLOW, v(y - d - .03, t), v(y - d - .03, s), .05); F.bar(K.GLOW, v(y - d - .03, p), v(y - d - .03, q), .05);
    if (i % 5 === 2) { const f = .02 + (Math.PI - .04) * i / n, m = at(f, (RING.in + ringOut(f)) / 2), foot = m[1] > contours(m[0])[N] ? Y + WATER - 1 : Y + ground(m[0], m[1]); if (y - d - foot > .8) for (const e of [-1, 1]) { const tp = at(f, 41 + e * 1.3), b = at(f + e * .012, 41); W.bar(K.DARK, [b[0], foot, b[1]], [tp[0], y - d, tp[1]], .2); } } }
  const run = L => { let part = []; L.forEach((p, i) => { if (i < n && mine(i) || i && mine(i - 1)) part.push(p); }); if (part.length > 1) S.balustrade(part.filter((p, i) => i % 2 === 0 || i === part.length - 1), y, false); }; run(inner); run(outer);
  if (core === 0) for (let i = 0; i < 9; i++) { const f = Math.PI * (.52 + .4 * r()), q = at(f, r.range(40.2, 42)); S.person(r.pick(['walk', 'walk2', 'stand']), q[0], y, q[1], r.chance(.5) ? -f : -f + Math.PI); }
  else if (core === 140) for (let i = 0; i < 6; i++) { const f = Math.PI * (.12 + .38 * r()), q = at(f, r.range(40.2, 42)); S.person(r.pick(['walk', 'stand']), q[0], y, q[1], r.chance(.5) ? -f : -f + Math.PI); }
  if (core === 0) for (const [f, q, w] of [[1.60, 46.9, 0], [1.63, 46.9, .3], [1.72, 46.5, -.2]]) { const p = at(f, q); S.person('stand', p[0], y, p[1], w); }
}
/** Timber decks out over the water, with loungers. */
function piers(S, core, r) {
  for (const [p, q] of PIERS) { const m = (p + q) / 2; if (Math.abs(m - core) > 70) continue; const z0 = contours(m)[N] - .2, y = Y + LOW + .05, W = S.W;
    W.quad(K.BOARD, [[p, y, 93], [q, y, 93], [q, y, z0], [p, y, z0]], 4); W.box(K.TIMBER, p, q, y - .3, y - .005, z0, 93, ALL & ~YP, 4); S.F.box(K.GLOW, p + .1, q - .1, y - .34, y - .3, 92.86, 92.95, ALL);
    for (let a = p + 1.4; a < q - 1; a += 2.5) { const z = r.range(z0 + 2.4, 90); S.F.box(K.PLAIN, a - .34, a + .34, y + .26, y + .36, z - .9, z + 1, ALL, 3); S.F.box(K.PLAIN, a - .3, a - .2, y, y + .26, z - .8, z + .9, ALL, 1); S.F.box(K.PLAIN, a + .2, a + .3, y, y + .26, z - .8, z + .9, ALL, 1); S.F.quad(K.PLAIN, [[a - .34, y + .36, z - .55], [a + .34, y + .36, z - .55], [a + .34, y + .86, z - 1.15], [a - .34, y + .86, z - 1.15]], 3); if (r.chance(.6)) S.person(S.figures?.few ? 'chair' : 'lounge', a, y + (S.figures?.few ? .02 : .36), z - .1, 0); }
    S.person('stand', q - .8, y, 92, -.4); }
  // swimmers
  for (let i = 0; i < 5; i++) { const a = r.range(core - 58, core + 58), c = contours(a)[N], z = r.range(c + 3, 94); if (!PIERS.some(p => a > p[0] - 1 && a < p[1] + 1)) S.person('stand', a, Y + WATER - 1.22, z, r() * 6.3); }
}
const KEEP = [[186, 86], [180, 86], [104, 72], [98, 74], [267, 63.5], [261, 65], [205, 59], [203, 66]];
const free = (a, z, m) => flight(a) > 2 + m && !inCore(a, z, m + 1) && Math.abs(a - (WET[0] + WET[1]) / 2) > 3 + m && a > A0 + 2 && a < A1 - 2;
function trees(S, core, r) {
  const at = (k, a, z, s, y = ground(a, z)) => S.plant(k, a, Y + y - .08, z, s, r() * 6.28);
  // palms: loose lines on the quay and round the foot of each fan
  for (let a = core - 66 + r() * 4; a < core + 66; a += r.range(6, 15)) { const c = contours(a), z = c[N - 1] + .9; if (free(a, z, .3) && !PIERS.some(p => a > p[0] - 1 && a < p[1] + 1) && !(onRing(a, z + 2) || onRing(a, z - 2))) at('palm', a, z, r.range(.78, 1.2)); }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = core + s * r.range(12, 20), z = r.range(52, 64), h = r.range(1.0, 1.4); if (Math.hypot(a - 265, z - 64) > 8) at('palm', a, z, h); }
  // flat-topped acacias on the lawns, olives and birches on the upper ground
  const got = []; for (let n = 0, tries = 0; n < 17 && tries < 260; tries++) { const a = r.range(core - 66, core + 66), c = contours(a), k = r.int(0, N - 1), w = k ? c[k] - c[k - 1] : c[0] - 49; if (w < 1.7) continue; const z = k ? c[k - 1] + w * r.range(.35, .65) : r.range(49.5, c[0] - .8);
    if (!free(a, z, 1) || onRing(a, z + 3) || onRing(a, z - 3) || onRing(a, z) || Math.hypot(a - 262, z - 66) < 13 || got.some(g => Math.hypot(g[0] - a, g[1] - z) < 7.5)) continue; got.push([a, z]); n++; at(k < 3 ? r.pick(['olive', 'olive', 'acacia']) : r.pick(['acacia', 'acacia', 'olive']), a, z, r.range(.75, 1.15)); }
}
function beds(S, core, r) {
  for (let a = core - 69; a < core + 69; a += .92) { const c = contours(a); for (let k = 0; k < N; k++) { const z0 = k ? c[k - 1] : 48.8, w = c[k] - z0; if (k && w < 1.3) continue; const [b] = cover(a, k, k ? w : 7), n = b > .5 ? Math.min(3, Math.ceil(w / 1.5)) : 0;
    const drift = noise3(a * .11 + 9, k * 1.3, 8.5), set = drift < .36 ? ['heath', 'heath', 'agave'] : drift < .47 ? ['bloom', 'bloom', 'low'] : drift < .56 ? ['grass', 'grass', 'reed'] : drift < .66 ? ['red', 'red', 'herb'] : ['white', 'herb', 'heath'];
    for (let i = 0; i < n; i++) { const x = a + r.range(-.5, .5), z = z0 + .35 + r() * Math.max(.1, w - .9); if (free(x, z, .4) && !inCore(x, z, .8)) S.plant(r.pick(set), x, Y - DH * k - .04, z, r.range(.6, 1.25) * (w > 2.4 ? 1.1 : .85), r() * 6.28); } } }
  // a loose fringe where each lawn meets the wall behind it
  for (let k = 1; k < N; k++) for (let a = core - 68; a < core + 68; a += r.range(.7, 2.6)) { const c = contours(a), w = c[k] - c[k - 1], q = cover(a, k, w); if (w < 1.6 || q[0] > .5 || q[1] > .3 || noise3(a * .16, k * 2.3, 3.3) < .45 || !free(a, c[k - 1], .3)) continue; S.plant(r.pick(['grass', 'grass', 'heath', 'bloom', 'herb', 'low']), a, Y - DH * k - .04, c[k - 1] + r.range(.3, .55), r.range(.55, 1), r() * 6.28); }
  // lawns are not mown flat: drifts of longer grass, thicker away from the paths
  for (let i = 0, n = 0; i < 1500 && n < 520; i++) { const a = r.range(core - 66, core + 66), c = contours(a), k = r.int(0, N - 1), z0 = k ? c[k - 1] : 49, w = c[k] - z0, q = cover(a, k, k ? w : 7); if (w < 1.7 || q[0] > .5 || q[1] > .2) continue; const z = z0 + .4 + r() * (w - .9); if (noise3(a * .23, z * .30, 12) < .50 || !free(a, z, .2)) continue; n++; S.plant(r.chance(.07) ? 'bloom' : r.chance(.1) ? 'grass' : 'sedge', a, Y - DH * k - .03, z, r.range(.6, 1.25), r() * 6.28); }
  // stones left in the runnel's banks, green spilling from the copings and climbing the fans
  for (let i = 0; i < 9; i++) { const a = core === 140 ? (WET[0] + WET[1]) / 2 + r.pick([-1, 1]) * r.range(3, 4.6) : r.range(core - 60, core + 60), c = contours(a), k = r.int(1, N - 1), z = (c[k] + c[k - 1]) / 2, s = r.range(.35, 1.1); if (flight(a) > 3 && !inCore(a, z, 1)) S.rock('p' + i % 3, STONES[i % 3](), a, Y - DH * k + s * .15, z, s * 1.3, s * .75, s, r() * 6); }
  for (let i = 0; i < 26; i++) { const s = r.pick([0, 1, 2]), h = 6 + 26 * r() ** 1.6, o = r.range(-8.4, 8.4); if (s < 2) S.plant(r.pick(['ivy9', 'ivy9']), core + (s ? 9.9 : -9.9), Y + h, AXIS + Math.max(-6, o), r.range(.6, 1), s ? Math.PI / 2 : -Math.PI / 2); else S.plant(r.pick(['ivy9', 'ivy9', 'ivy9']), core + o, Y + h, AXIS + 9.9, r.range(.6, 1), 0); }
}
const STONES = [21, 22, 24].map(n => { let g; return () => g ??= boulder(n, 4); });
/** Small lit pavilions along the boulevard: two earth walls, a deep timber roof, shelves glowing inside. */
function kiosks(S, core, r) {
  for (const c of [-44, 40]) { const a = core + c; if (flight(a) < 7 || a < -58 || a > 338) continue; const W = S.W, y = Y, z0 = 45, z1 = 49;
    for (const s of [-1, 1]) S.box(K.EARTH, a + s * 4.6 - .3, a + s * 4.6 + .3, y, y + 3.6, z0, z1, { seed: 8, solid: true }); S.box({ s: K.TIMBER, b: K.TIMBER, t: K.BOARD }, a - 6.2, a + 6.2, y + 3.6, y + 3.95, z0 - 1, z1 + 2.6, { seed: 4 });
    const o = W.open; W.open = 0; W.box(K.BOOKS, a - 4.3, a + 4.3, y + .3, y + 3.6, z0 + .3, z0 + .5, 16, 12); W.box(K.TIMBER, a - 4.3, a + 4.3, y, y + 1.02, z0 + 2.4, z0 + 3, ALL, 3); W.open = o; S.wall(a - 4.3, a + 4.3, y, y + 3, z0, z0 + 3); W.box(K.STONE, a - 4.5, a + 4.5, y + 1.02, y + 1.1, z0 + 2.2, z0 + 3.1, ALL, 3); W.box(K.EARTH, a - 4.3, a + 4.3, y, y + .9, z0, z0 + .3, 32, 6); W.open = 0; W.box(K.BOOKS, a - 4.3, a + 4.3, y + .9, y + 3.6, z0 + .1, z0 + .3, 32, 12); W.open = o;
    S.F.box(K.GLOW, a - 4, a + 4, y + 3.5, y + 3.56, z0 + 2.6, z0 + 2.75, ALL); S.person('stand', a + .6, y, z0 + 1.5, 0); S.person('stand', a - 1.4, y, z0 + 3.7, Math.PI); S.person('stand', a - 2.3, y, z0 + 4, 2.4); }
}
function people(S, core, r) {
  // sitting on the edges of the steps, looking out
  for (let i = 0, n = 0; i < 90 && n < 19; i++) { const a = r.range(core - 60, core + 60), k = r.int(1, N - 1), c = contours(a), z = c[k]; if (!free(a, z, 0) || cover(a, k, c[k] - c[k - 1])[0] > .4) continue; n++; S.person('chair', a, Y - DH * k - .35, z + .16, r.range(-.35, .35)); if (r.chance(.6)) S.person('chair', a + .72, Y - DH * k - .35, contours(a + .72)[k] + .16, r.range(-.5, .2)); }
  for (let i = 0; i < 9; i++) { const a = r.range(core - 62, core + 62), c = contours(a); S.person(r.pick(['walk', 'walk2', 'stand', 'walk']), a, Y + LOW, c[N - 1] + r.range(1.9, 3), r.chance(.5) ? 1.57 : -1.57); }
  for (let i = 0; i < 22; i++) { const a = r.range(core - 60, core + 60), k = r.int(1, N - 2), c = contours(a), w = c[k] - c[k - 1]; if (w > 2.2 && free(a, c[k], 0)) S.person(r.pick(['sit', 'lounge', 'sit']), a, Y - DH * k, c[k] - w * .5, r.range(-.7, .7)); }
  for (const f of FLIGHTS) if (Math.abs(f - core) < 70) { const c = contours(f), k = r.int(3, 10); S.person('walk', f + r.range(-1, 1), Y - DH * k, (c[k - 1] + c[k]) / 2, r.chance(.5) ? 0 : Math.PI); }
}
