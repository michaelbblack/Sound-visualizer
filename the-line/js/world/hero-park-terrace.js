// Park district, level 3 south: lawn, boulders, wet plaza, the hanging mass with its garden
// slot, book tower and lit rooms, terraces stepping down to the glass, and the pool garden.
import * as THREE from 'three';
import { fallAt, sprayAt, cliff } from './hero-park-water.js';
import { K, ALL, YP, YN, XN, XP, ZP, ZN, boulder, sheet, facade, underside, room, noise3 } from './hero-park-geo.js';
import * as MT from './hero-park-mat.js';
import { MIX, boulevard } from './hero-park-site.js';
import { rng } from '../core/rng.js';

const Y = 300, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const seg = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
const spline = (pts, n = 9) => { const o = []; for (let i = 0; i + 1 < pts.length; i++) { const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]]; for (let j = 0; j < n; j++) { const t = j / n; o.push([0, 1].map(k => .5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3))); } } o.push(pts.at(-1)); return o; };
const PATHS = [spline([[-14, 57], [-2, 65], [10, 70], [20, 74], [30, 70], [37, 63.5], [46, 64], [54, 69.5], [62, 69.5], [70, 65], [76, 64]]), spline([[37, 63.5], [38.5, 55], [30, 48.5], [18, 46.5], [10, 42]]), spline([[168, 58], [180, 62], [196, 67], [214, 71], [236, 76], [258, 74], [276, 78], [296, 74], [312, 62], [318, 46], [318, 40]])];
const LOOK = [14, 66];                                     // the knoll the published view is taken from
/** Lawn edge towards the plaza, and towards the drop at the glass. */
const plazaA = z => 78 - 7.5 * sm(56, 44, z) - 6 * sm(72, 84, z) + 1.6 * Math.sin(z * .4);
const brink = a => 85.5 - 3.4 * sm(30, 50, a) + 2.4 * sm(8, 22, a) * 0 + 1.2 * Math.sin(a * .21) + 12 * sm(24, 12, a);
export const pathAt = (a, z) => { let d = 1e9; for (const p of PATHS) for (let i = 0; i + 1 < p.length; i++) { const q = p[i]; if (Math.abs(q[0] - a) > 9 || Math.abs(q[1] - z) > 9) continue; d = Math.min(d, seg(a, z, q, p[i + 1])); } return d; };
const POOL = { a0: 206, a1: 268, z0: 48, z1: 60.5, y: 3.1 };
/** Lawn height above the deck. */
export function lawn(a, z) {
  if (a < 100) {
    const k = Math.hypot((a - LOOK[0]) / 1.05, (z - LOOK[1]) * .92);
    let h = -1.5 * sm(16, 34, a) * Math.max(sm(62, 46, a), sm(76, 80, z) * sm(82, 74, a)) * sm(44, 53, z) + .55 * Math.sin(a * .17 + z * .11) * sm(44.5, 52, z) * sm(64, 54, a) + .35 * Math.sin(a * .33 - z * .27) * sm(44.5, 50, z) * sm(64, 54, a) + .1 * sm(56, 63, a);
    h += 6.3 * (1 - sm(3.2, 17.5, k)) * sm(44, 50, z) + 1.5 * Math.exp(-(((a - 50) / 11) ** 2) - ((z - 79) / 6) ** 2);
    return h * sm(-66, -56, a) + .02; }
  const n = sm(164, 176, a) * sm(349, 336, a) * sm(44.5, 54, z) * sm(12, 19, Math.abs(a - 280)) ;
  return .02 + n * (2.6 * sm(56, 70, z) + .7 * Math.sin(a * .11 + z * .13) + .5 * Math.sin(a * .23 - z * .2));
}
// hard floors: [a0,a1,z0,z1,y]
const FLOORS = [[82, 113, 73.5, 95, 1.1], [80.8, 82, 73.5, 80, .7], [79.6, 80.8, 73.5, 80, .35], [40, 63, 86.5, 97.3, -4.6], [26, 40, 86.4, 97.3, -7.4], [68, 70.1, 85.6, 88.6, -2.4], [63, 79, 88.5, 97.3, -2.4], [112, 170, 90, 97.3, .02], [10, 18, 62, 70, 6.32]];
const STAIRS = [[70, 79, 85.4, 88.4, -2.4, -.6], [58, 68, 85.6, 88.6, -4.6, -2.4], [32, 40, 86.4, 88.6, -7.4, -4.6]];
export function parkGround(a, z) {
  if (z > 97.3) return null; let y = null;
  for (const f of STAIRS) if (a >= f[0] && a <= f[1] && z >= f[2] && z <= f[3]) return Y + f[4] + (f[5] - f[4]) * (a - f[0]) / (f[1] - f[0]);
  for (const f of FLOORS) if (a >= f[0] && a <= f[1] && z >= f[2] && z <= f[3]) return Y + f[4];
  if (a > POOL.a0 && a < POOL.a1 && z > POOL.z0 && z < POOL.z1) return Y + POOL.y - 1.1;
  if (a < 82 && z > brink(a)) return null;
  return Y + lawn(a, z);
}
// what the wet plaza mirrors: [min a,y,z, max a,y,z, tone 1 pale | 2 dark | 3.x glowing]
const MIRROR = [[75, 14, 24, 100, 84, 43.5, 1], [97, 10, 44, 130, 84, 89, 2], [104, 0, 72, 130, 12, 90, 2], [96.5, 17.9, 55, 97.5, 27.4, 61, 3.5], [96.5, 18, 64.2, 97.5, 31, 67.8, 3.4], [105.5, 0, 58, 107, 9, 63.5, 3.9], [118, 0, 26, 150, 13, 44, 1.6]];
export function setReflections(x0) { MIRROR.forEach((m, i) => { MT.REFLECT.uBA.value[i].set(m[0] + 4760, Y + m[1], m[2], 0); MT.REFLECT.uBB.value[i].set(m[3] + 4760, Y + m[4], m[5], m[6]); }); }

let ROCKS = null; export const rocks = () => ROCKS ??= { big: boulder(4, 34), a: boulder(7, 18), b: boulder(9, 18), c: boulder(12, 12) };

export function terrace(S, j, core, figures) { [west, middle, east][j](S, core, figures); }

// ------------------------------------------------------------------ bay 34: lawn and knoll
function west(S, core) {
  const W = S.W, lod = S.lod, r = rng(34, 8), a0 = -70, a1 = 70, y = Y;
  if (lod > 2) { S.box({ t: K.DECK, s: K.PALE }, a0, a1, y - 8, y, 44, 97); S.box(K.PALE, a0, -24, y, y + 84, 62, 97); return; }
  const lawnTo = 100;
  S.mesh(sheet(a0, 81, 44, 97.2, lod > 1 ? 5 : lod ? 2 : .8, (a, z) => Y + lawn(a, z), (a, z) => { const p = pathAt(a, z); return [sm(1.75, .95, p), bed(a, z), 0, 0]; }, (a, z) => a > plazaA(z) + .4 || z > brink(a) + .2), MT.ground, { cast: true });
  // retaining wall along the brink, coping stones, then blocks stepping down to the glass
  for (let a = 22; a < 80; a += 2.6) { const z = brink(a + 1.3), h = Y + Math.min(lawn(a, z), lawn(a + 2.6, z)); W.box(a % 3 > 1.2 ? K.PALE : K.BLUE, a, a + 2.55, y - 13, h + .14, z - .25, z + r.range(.5, 1.3), ALL & ~ZN, r.int(0, 255)); }
  S.wall(24, 69, y - 8, y + .9, 85.8, 86.4);
  const blk = (k, a, b, z0, z1, top, sd, cap) => { W.box({ s: k, t: cap ?? k }, a, b, y - 14, y + top, z0, z1, ALL & ~YN, sd); };
  // pool terrace: a still sheet of water in a steel tray, with a slot in it
  blk(K.BLUE, 40, 63, 86.4, 97.3, -4.6, 21, K.BLUE); W.box(K.PALE, 44, 61.6, y - 4.6, y - 4.05, 88.4, 97.2, ALL, 9); S.mesh(sheet(44.3, 61.3, 88.7, 96.9, 9, () => Y - 4.02, () => [0, 0, 0, 0]), MT.water, { cast: false }); W.box(K.DARK, 50, 56, y - 4.04, y - 3.93, 91.6, 92.4, ALL, 9);
  blk(K.RUST, 63, 71, 88.4, 97.3, -2.4, 33, K.BLUE); blk(K.BLUE, 71, 79, 88.4, 97.3, -2.4, 34, K.DARK); blk(K.STONE, 68, 70, 86.3, 88.5, -2.4, 40); blk(K.DARK, 26, 40, 86.4, 97.3, -7.4, 35, K.DECK); blk(K.PALE, 18, 26, 90, 97.3, -10, 36); blk(K.DARK, 60, 64.5, 93.4, 97.3, -1.1, 37, K.BLUE); blk(K.DARK, 74, 78, 94.6, 97.3, -.6, 38); blk(K.BLUE, 37.5, 42, 94, 97.35, -3.2, 39);
  for (const f of STAIRS) { const n = Math.round(Math.abs(f[5] - f[4]) / .17); for (let i = 0; i < n; i++) { const p = f[0] + (f[1] - f[0]) * i / n; W.box(K.STONE, p, f[1], y + f[4] - .4, y + f[4] + (f[5] - f[4]) * (i + 1) / n, f[2], f[3], XN | YP | ZP | ZN, 5); } }
  S.balustrade([[40.2, 97.1], [79, 97.1]], y - 2.4 - 2.2); S.balustrade([[26, 97.1], [40, 97.1]], y - 7.4); S.balustrade([[63.2, 97.1], [79, 97.1]], y - 2.4);
  for (let i = 0; i < 26; i++) S.plant(r.pick(['low', 'herb', 'grass', 'white']), r.range(27, 39), y - 7.4, r.range(89, 95), r.range(.8, 1.5), r() * 6); S.plant('birch', 32, y - 7.5, 92.5, .85, 1); S.plant('birch', 65.6, y - 4, 86.9, .95, 2); S.plant('sapling', 70, y - 2.4, 91, 1.1, 2);
  W.box({ t: K.PLAZA, s: K.STONE }, 20, 62, y - .9, y + .03, 26.3, 43.9, YP, 11);
  // boulders
  const q = rocks(), R = lod > 1 ? { big: q.c, a: q.c, b: q.c, c: q.c } : lod ? { big: q.a, a: q.c, b: q.c, c: q.c } : q, L = (a, z) => Y + lawn(a, z);
  S.rock('big' + lod, R.big, 64.5, y + .9, 80.6, 5.4, 5.3, 4.3, .5); S.wall(61, 68.5, y - 2, y + 5, 77.6, 83.6); S.rock('a' + lod, R.a, 59.5, y - 1.2, 82.6, 2.6, 2.4, 2, 1.4);
  S.rock('a' + lod, R.a, 33, L(33, 56) + 1, 56, 4.1, 3.7, 3.4, .8); S.wall(30, 36, y - 3, y + 3.4, 53.4, 58.4); S.rock('b' + lod, R.b, 36.6, L(36, 59.4) - .1, 59.4, 1.5, 1, 1.2, 2);
  for (const [a, z, s] of [[7, 74, 1.5], [21, 60, 1.1], [24.5, 79, 1.7], [9.5, 60.5, 1.2], [70, 74, 1.3], [68, 77, .8], [-20, 50, 1.6], [47, 82.5, 1.1], [22.6, 77.6, .7], [71.5, 71.5, .6]]) S.rock(s > 1 ? 'b' + lod : 'c' + lod, s > 1 ? R.b : R.c, a, L(a, z) + s * .15, z, s * 1.25, s * .8, s, a);
  // blocky stone seats
  const seats = (a, z, n, sd) => { const q2 = rng(sd, 44); for (let i = 0; i < n; i++) { const p = a + q2.range(-2.6, 2.6) + i * .25, t = z + q2.range(-1.5, 1.5), s = q2.range(.4, .85), h = q2.range(.3, 1.3), b = L(p, t); W.box(K.STONE, p, p + s * q2.range(.9, 1.5), b - .3, b + h, t, t + s, ALL & ~YN, q2.int(0, 255)); } S.wall(a - 2.4, a + 3, y - 3, y + 1, z - 1.2, z + 1.8); };
  seats(52, 57.5, 24, 1); seats(47, 51.5, 4, 2); seats(35.5, 60.6, 9, 3); seats(71, 75.8, 5, 4); seats(28, 65, 6, 5);
  // long bench walls that hold the lawn against the plaza
  for (let z = 45.5; z < 62; z += 2.3) { const a = plazaA(z + 1.1); if (r.chance(.8)) W.box(K.STONE, a - .5, a + .35, y - .3, y + .46, z, z + 2.15, ALL & ~YN, r.int(0, 255)); }
  // knoll terrace: flat stones to stand on
  for (const [p, z, w, d] of [[10.6, 63, 2.3, 1.6], [13, 62.6, 2.6, 2], [15.7, 63, 2, 1.7], [10.4, 64.7, 2.5, 2.1], [13, 64.7, 2.2, 1.9], [15.3, 64.8, 2.4, 2.3], [10.8, 66.9, 2, 1.7], [12.9, 66.7, 2.3, 2]]) W.box(K.STONE, p, p + w - .06, Y + 5.9, Y + 6.3, z, z + d - .06, ALL & ~YN, r.int(0, 255));
  plantLawn(S, r, -56, 78, 45.5, 86, (a, z) => a < plazaA(z) - 1.2 && z < brink(a) - .7 && !(Math.abs(a - 64.5) < 5 && Math.abs(z - 80.6) < 4.5));
  // trees placed for the view, then others behind it
  for (const [k, a, z, s, yw] of [['birch', 45, 47.6, .92, 0], ['birch', 70, 50.4, 1.08, 1], ['ash', 72.6, 54.6, .92, 2], ['ash', 72, 59.6, 1.04, .4], ['lime', 71.6, 66, .98, 3], ['birch', 42, 59.2, .72, 4], ['sapling', 34, 71.5, .8, 2], ['birch', 62, 83.6, .98, 5], ['sapling', 47.5, 78.5, .75, 1], ['ash', -4, 78, 1, 2], ['birch', -8, 88, 1.1, 1], ['pine', 4, 90, .85, 1], ['lime', -26, 53, .95, 2], ['ash', -44, 52, .95, 3], ['birch', 19, 87, .9, 0], ['birch', -16, 70, .9, 5]]) S.plant(k, a, L(a, z) - .1, z, s, yw);
  // people on the grass and the path
  const on = (k, a, z, yaw, who) => S.person(k, a, Y + lawn(a, z) - (pathAt(a, z) > 1.7 ? .03 : 0), z, yaw, who);
  for (const [k, a, z, w, who] of [['walk', 44.6, 63.7, -1.7, 0], ['walk2', 41.5, 63.2, -1.6], ['stand', 63.5, 70.1, 2.2, 0], ['stand', 64.3, 69.6, -.6, 1], ['walk', 57, 73.4, .6, 1], ['walk', 38.6, 56, 2.4, 2], ['walk2', 45.5, 53.4, -1.9], ['sit', 53.6, 60, -1.2], ['sit', 66.2, 57.8, -1.9, 0], ['lounge', 67.1, 58.9, -2.2], ['sit', 65.4, 60.4, -1.1, 1], ['sit', 68, 61.6, -1.8, 0], ['lounge', 66.4, 54.2, -1.4], ['sit', 65.7, 53, -.7, 1], ['sit', 67.4, 51.4, -1.9, 0], ['lounge', 63.4, 62.6, -.9], ['stand', 61.8, 51.7, -1.4, 0], ['walk', 73, 68, 1.6, 0], ['sit', 57, 77.8, -.9, 0], ['lounge', 58, 78.9, -1.2], ['walk', 31, 68.6, 1.5, 1], ['stand', 48, 58, .4, 1], ['stand', 20, 79, 1.2, 0], ['sit', -14, 66, .5, 0], ['lounge', -12.9, 66.9, .9], ['walk', -6, 61.6, 1.4, 1]]) on(k, a, z, w, who);
  S.person('stand', 55, y - 4.6, 87.6, .4, 0); S.person('stand', 49, y - 4.6, 87.4, -2, 1); S.person('stand', 31, y - 7.4, 90, .2, 0);
  // the pale end block behind the knoll throws morning sun back across the park
  body(S, -70, -24, 62, 97, 0, 84, K.DARK, [0, 11, 10, 1]); wallOf(S, 'x', 1, -24, 62, 97, y + 9, y + 84, MIX.pale, 60, { holes: [[70, 80, y + 20, y + 28], [84, 91, y + 34, y + 46]] }); wallOf(S, 'z', -1, 62, -70, -24, y + 12, y + 84, MIX.steel, 61, { holes: [[-60, -50, y + 22, y + 30]] });
  room(W, { ax: 'x', dir: 1, at: -24 }, 70, 80, y + 20, y + 28, 7, 3); room(W, { ax: 'x', dir: 1, at: -24 }, 84, 91, y + 34, y + 46, 7, 4); room(W, { ax: 'z', dir: -1, at: 62 }, -60, -50, y + 22, y + 30, 7, 5);
  if (lod < 2) { underside(W, -28, -20, 62, 97, y + 9.5, [.5, 4], [K.PALE, K.DARK], 9); room(W, { ax: 'x', dir: 1, at: -26 }, 64, 95, y, y + 9, 10, 8, { backWall: K.GOLD }); room(W, { ax: 'z', dir: -1, at: 63 }, -66, -28, y, y + 10, 9, 9); }
  S.wall(-70, -26, y, y + 12, 63, 97.4);
  ceiling(S, -70, 70, 34);
}
const bed = (a, z) => { // where shrubs grow instead of grass
  const p = pathAt(a, z), n = Math.sin(a * .31 + 1.3 * Math.sin(z * .23)) * Math.sin(z * .37 + 1.1 * Math.sin(a * .19)); return sm(1.7, 2.4, p) * Math.max(sm(.12, .5, n), sm(6, 2.8, p) * sm(-.5, .3, Math.sin(a * .43 + z * .3)) * .95); };
function plantLawn(S, r, a0, a1, z0, z1, ok) {
  if (S.lod > 1) return; const n = S.lod ? .35 : 1, area = (a1 - a0) * (z1 - z0), H = (a, z) => Y + lawn(a, z);
  for (let i = 0; i < area * .62 * n; i++) { const a = r.range(a0, a1), z = r.range(z0, z1), b = bed(a, z); if (b < .42 && r() > .03 || !ok(a, z)) continue; const w = Math.sin(a * .21 + 2) * Math.sin(z * .26) > .45; S.plant(w && r.chance(.5) ? 'white' : r.pick(['herb', 'herb', 'low', 'low', 'low', 'grass']), a, H(a, z) - .08, z, r.range(.65, 1.35) * (.7 + .35 * b), r() * 6, r.range(.5, .95)); }
  for (let i = 0; i < area * (S.lod ? .2 : 1.05); i++) { const a = r.range(a0, a1), z = r.range(z0, z1); if (!ok(a, z) || pathAt(a, z) < 1.3) continue; const c = Math.sin(a * .5 + z * .2) * Math.sin(z * .6 - a * .13); if (c < -.25 && r.chance(.75)) continue; S.plant('grass', a, H(a, z) - .03, z, r.range(.35, .8), r() * 6, r.range(.25, .7)); }
}

// ------------------------------------------------------------------ shared pieces
/** Plain inner volume behind the cuboid walls, with a lit glass side towards the desert. */
function body(S, a0, a1, z0, z1, y0, y1, id, i = [1.2, 1.2, 1.2, .8]) { S.W.box({ s: id, t: K.DARK, b: K.DARK }, a0 + i[0], a1 - i[1], Y + y0, Y + y1, z0 + i[2], z1 - i[3], ALL & ~YP, 3); }
function wallOf(S, ax, dir, at, u0, u1, v0, v1, ids, seed, o = {}) { const big = S.lod > 1; facade(S.W, { ax, dir, at }, { u0, u1, v0, v1, ids, cw: big ? [6, 12] : [2.4, 5], ch: big ? [12, 30] : [8, 27], d: [0, big ? 5 : 3.6], detail: big ? 0 : S.lod ? .3 : .7, ...o, holes: o.holes ?? [] }, seed); }
/** Clusters hanging from the deck above the park. */
function ceiling(S, a0, a1, seed) {
  if (S.lod > 2) return; const r = rng(seed, 2), top = Y + 84.4; const c = Math.sin, keep = (a, z) => c(a * .07 + seed) + c(z * .16 + a * .03) > .55;
  underside(S.W, a0, a1, 46, 96, top, [1, 17], [K.PALE, K.DARK, K.DARK, K.RUST, K.BLUE], seed, S.lod > 1 ? 9 : 4.6, keep);
}

// ------------------------------------------------------------------ bay 35: plaza and the hanging mass
function middle(S, core, figures) {
  const W = S.W, lod = S.lod, y = Y, r = rng(35, 8);
  if (lod > 2) { S.box({ t: K.DECK, s: K.PALE }, 70, 210, y - 8, y, 44, 97); S.box(K.DARK, 98, 170, y + 10, y + 84, 46, 90); S.box(K.PALE, 75, 118, y + 16, y + 84, 24, 43); return; }
  // plaza: from the boulevard to the mass and through to the far lawn
  W.box({ t: K.PLAZA, s: K.STONE }, 62, 172, y - .9, y + .03, 26.3, 73.6, YP | XN | XP, 11); W.box({ t: K.PLAZA, s: K.STONE }, 79.5, 172, y - .9, y + .03, 73.6, 97.3, YP, 11); S.floor(60, 176, 40, 97, y + .03);
  // cafe terrace on a low dark plinth, its flank dropping to the lawn
  W.box({ t: K.PLAZA, s: K.BLUE }, 82, 113, y - 12, y + 1.1, 73.5, 95, ALL & ~YN, 41); for (let i = 0; i < 7; i++) W.box(i % 2 ? K.PALE : K.DARK, 81.3 - r.range(0, .8), 82.4, y - 12, y + .9 - r.range(0, 1.8), 80.4 + i * 2.1, 82.4 + i * 2.1, ALL & ~YN, r.int(0, 255));
  W.box({ t: K.STONE, s: K.STONE }, 80.8, 82, y, y + .72, 73.5, 80, ALL & ~YN, 4); W.box(K.STONE, 79.6, 80.8, y, y + .36, 73.5, 80, ALL & ~YN, 4); W.box(K.STONE, 84, 112, y - .2, y + 1.14, 72.9, 73.5, ALL & ~YN, 6);
  S.balustrade([[82.2, 80.4], [82.2, 94.8], [112, 94.8]], y + 1.1); S.box(K.DARK, 82, 112, y - 14, y - 1, 95, 97.3);
  W.box({ t: K.STONE, s: K.PALE }, 96, 112, y - 14, y - .6, 95, 97.35, ALL, 8); W.box(K.RUST, 86, 92, y - 14, y - 1.8, 95, 97.35, ALL, 8);
  if (lod < 2) for (const [a, z] of [[85, 77], [86.5, 82.5], [85.4, 88], [90.5, 79], [91.5, 85], [90.5, 90.5], [96, 76.5], [96.8, 82], [96, 88], [101, 79.5], [101.5, 86], [88, 93]]) { table(S, a, y + 1.1, z, 0); seated(S, r, a, y + 1.1, z); }
  if (lod < 2) for (const [a, z] of [[84, 38.6], [89, 41], [88, 46], [94, 47.6], [100, 41], [104, 46], [95, 52], [100, 56]]) { table(S, a, y + .03, z, 0); seated(S, r, a, y + .03, z); }
  if (lod < 2) { for (let i = 0; i < 26; i++) { const g = i % 3, a = 81 + (i * 7.3) % 19 + r(), z = 42 + (i * 4.7) % 30; if (a > 98 && z > 58) continue; S.person(g ? 'stand' : r.pick(['walk', 'walk2']), a, y + .03, z, r() * 6.28, r.int(0, 5)); if (g === 1) S.person('stand', a + .9, y + .03, z + .5, r() * 6.28, r.int(0, 5)); }
    for (const [a, z] of [[83.4, 84.6], [87.4, 75.4], [93, 82], [99, 91.6], [83.2, 92]]) S.person('stand', a, y + 1.1, z, r() * 6.28, r.int(0, 5));
    S.person('stand', 99, y + 17.9, 57, -1.5, 0); S.person('stand', 99.4, y + 17.9, 57.8, -2, 1); S.person('chair', 100.4, y + 17.9, 59.4, -1.2); S.person('stand', 76.2, y + 23.4, 31, -1.6, 0); S.person('stand', 76.4, y + 23.4, 31.8, -1.2, 1); S.person('stand', 76.6, y + 23.4, 34, -1.6, 0); }

  // main mass, z 44-89 from a = 98
  const F = 98, IN = 44.6, OUT = 89, cH = [129.5, 150.5];
  body(S, F, 129.5, IN, OUT, 13, 84, K.DARK, [9.6, 0, 1.2, 9]); body(S, 129, 151, 63, OUT, 13, 84, K.DARK, [0, 0, 1, 9]); body(S, 150.5, 170, IN, OUT, 13, 84, K.DARK, [0, 9, 8, 9]);
  const slot = [70.4, 85.4, y + 11.4, y + 35.4], rm = [55, 61.2, y + 17.9, y + 27.3], bk = [64.2, 68, y + 17.6, y + 31.4], rm2 = [46.2, 50, y + 33, y + 39], up = [76, 90, y + 35.4, y + 50];
  const bot = z => y + (z < 52 ? 17 : z < 70 ? 11 + 2 * Math.sin(z * 1.3) : 9.4 + 1.4 * Math.sin(z * 2.1));
  wallOf(S, 'x', -1, F, IN, OUT, y + 8, y + 84, MIX.dark, 71, { holes: [slot, rm, bk, up, [44, 53.5, y + 17, y + 31]], rag: bot, d: [0, 3], detail: 1, pick: (z, v, q) => v > y + 52 && q.chance(.35) ? K.RUST : z > 85 && q.chance(.6) ? K.PALE : null });
  // the recessed blue wall that takes light from the canyon
  wallOf(S, 'x', -1, F + 5, 44.4, 53.5, y + 16, y + 31.5, [[K.BLUE, .6], [K.PALE, .4]], 72, { cw: [1.6, 3], ch: [2, 7], d: [0, .9], ex: 9 }); W.box(K.DARK, F, F + 6, y + 16, y + 31, 53.3, 53.8, ALL, 9); W.box(K.RUST, F - 1, F + 5, y + 31, y + 32, 44.4, 53.6, ALL, 9);
  if (lod < 2) { // weathered copper plates
    for (let u = 0; u < 4; u++) for (let v = 0; v < 2; v++) W.box(K.RUST, F - 3.6 - (u > 2 ? 1 : 0), F + .5, y + 35.6 + v * 7.3, y + 42.7 + v * 7.3, 76.1 + u * 3.5, 79.5 + u * 3.5, ALL & ~XP, 30 + u * 17 + v * 41);
    W.box(K.DARK, F - 3.9, F + 1, y + 34.6, y + 35.5, 75.6, 90.4, ALL, 77);
    // garden slot
    const D = 9; W.open = 150; W.box(K.DARK, F + D, F + D + .4, slot[2], slot[3], slot[0], slot[1], XN, 81); for (let i = 0; i < 9; i++) { const z = slot[0] + r() * 13, h = r.range(4, 15), v = slot[2] + r() * 9; W.box(r.pick([K.PALE, K.DARK, K.BLUE]), F + D - r.range(.4, 3.4), F + D, v, v + h, z, z + r.range(1.4, 3), ALL & ~XP, r.int(0, 255)); }
    W.box(K.DARK, F, F + D, slot[2], slot[3], slot[0] - .4, slot[0], ZP, 82); W.box(K.PALE, F, F + D, slot[2], slot[3], slot[1], slot[1] + .4, ZN, 83); W.box(K.SOFFIT, F - 3, F + D, slot[3], slot[3] + .5, slot[0], slot[1] + 3, YN, 84); W.open = 255;
    W.box({ t: K.DECK, s: K.PALE, b: K.DARK }, F - 5.6, F + D, slot[2] - 3.2, slot[2] + .9, slot[0] - .2, slot[1] + 1.6, ALL, 85); W.box(K.BLUE, F - 6.1, F - 5.6, slot[2] - 2.6, slot[2] - .2, slot[0] + 4, slot[1] + .4, ALL, 86); W.box(K.DARK, F - 5.2, F - 2, slot[2] - 5, slot[2] - 3.2, slot[0] + 2, slot[1] - 2, ALL, 87);
    const gy = slot[2] + .85; S.plant('tall', F - .6, gy, 78.6, 1.17, 1.2); S.plant('birch', F + 4.4, gy, 73, 1, 3); S.plant('sapling', F - 3, gy, 83.6, 1, 2);
    for (let i = 0; i < 60; i++) S.plant(r.pick(['low', 'herb', 'low', 'grass']), r.range(F - 5.3, F + 7), gy, r.range(slot[0], slot[1] + 1.4), r.range(1, 1.7), r() * 6, r.range(1, 1.9));
    for (let z = slot[0] + 1; z < slot[1] + 1; z += 1.7) { S.plant(r.chance(.6) ? 'ivy4' : 'ivy9', F - 5.75, gy + .1, z, r.range(.75, 1.05), -Math.PI / 2, r.range(.5, .85)); S.plant(z > 77 ? 'ivy9' : 'ivy4', F - 3.8, slot[3] + .9, z, r.range(.9, 1.2), -Math.PI / 2, r.range(.55, .95)); }
    for (let a = F - 3; a < F + 4; a += 1.6) { S.plant('ivy9', a, slot[3] + .6, slot[1] + 1.8, 1, 0, r.range(.5, 1.1)); S.plant('ivy4', a, gy, slot[1] + 1.7, 1, 0); }
    room(W, { ax: 'x', dir: -1, at: F - .4 }, rm[0], rm[1], rm[2], rm[3], 7.5, 41, { side: K.TIMBER });
    W.open = 0; W.box(K.TIMBER, F - .8, F + 7, rm[2], rm[3], rm[1] - .3, rm[1] + .1, ALL & ~ZP, 13, 1); W.open = 255; W.box(K.PALE, F - 1.4, F - .5, rm[2] - 1, rm[2] - .1, rm[0] - .4, rm[1] + .4, ALL, 88);
    // book tower: two shelf walls meeting in a lit corner
    W.open = 0; const bc = (bk[0] + bk[1]) / 2 + .2; W.quad(K.BOOKS, [[F - .6, bk[2], bk[0]], [F + 3, bk[2], bc], [F + 3, bk[3], bc], [F - .6, bk[3], bk[0]]].map(p => p), 17); W.quad(K.BOOKS, [[F + 3, bk[2], bc], [F - .6, bk[2], bk[1]], [F - .6, bk[3], bk[1]], [F + 3, bk[3], bc]], 18); W.box(K.ROOM, F - .6, F + 3, bk[2] - .2, bk[2], bk[0], bk[1], YP, 1); W.box(K.GLOW, F + 2.6, F + 2.8, bk[2], bk[3], bc - .06, bc + .06); W.open = 255;
    for (const z of [bk[0] - .3, bk[1] + .05]) W.box(K.DARK, F - 1.6, F + 1, bk[2] - .4, bk[3] + .5, z, z + .28, ALL, 90);
    underside(W, F - 1.5, 129, IN + 8, OUT, y + 13.4, [.4, 4.4], [K.DARK, K.DARK, K.PALE, K.BLUE], 6, 3); underside(W, 129, 170, 63, OUT, y + 13.4, [.4, 3.6], [K.DARK, K.PALE, K.RUST], 7, 4);
  }
  // flanks: towards the glass, the canyon and inland. The outer edge steps out as it rises.
  wallOf(S, 'z', 1, OUT, F - 1, 170, y + 10, y + 84, MIX.steel, 73, { rag: a => y + 10 + 2 * Math.sin(a), d: [0, 2.6], lean: (a, v) => Math.min(4.6, Math.max(0, (v - y - 22) * .11)), holes: [[F - 1, F + 8, y + 11, y + 35.5], [112, 124, y + 22, y + 30], [146, 154, y + 30, y + 44]] });
  wallOf(S, 'z', -1, IN, F, 129.4, y + 15, y + 84, MIX.steel, 74, { d: [0, 1.4] }); wallOf(S, 'z', -1, IN, 150.6, 170, y + 15, y + 84, MIX.steel, 75, { d: [0, 5], holes: [[155, 163, y + 20, y + 27]] }); wallOf(S, 'x', 1, 170, IN, OUT, y + 11, y + 84, MIX.pale, 76, { rag: z => y + 12 + 3 * Math.sin(z * .5), d: [0, 5], holes: [[52, 62, y + 24, y + 33], [70, 78, y + 18, y + 24]] });
  if (lod < 2) { room(W, { ax: 'z', dir: 1, at: OUT }, 112, 124, y + 22, y + 30, 8, 51); room(W, { ax: 'z', dir: 1, at: OUT }, 146, 154, y + 30, y + 44, 8, 52); room(W, { ax: 'z', dir: -1, at: IN }, 155, 163, y + 20, y + 27, 7, 53); room(W, { ax: 'x', dir: 1, at: 170 }, 52, 62, y + 24, y + 33, 8, 54); room(W, { ax: 'x', dir: 1, at: 170 }, 70, 78, y + 18, y + 24, 7, 55); }

  // ground storey under the mass: gold screen, lobby glass, dark blocks behind the cafe
  if (lod < 2) {
    W.open = 90; const ph = y + 12.6;
    wallOf(S, 'x', -1, 107, 71.5, 88, y + 1, ph, [[K.BLUE, .5], [K.DARK, .5]], 91, { cw: [2, 4.5], ch: [2, 5], d: [0, 2.4] }); W.box(K.DARK, 107, 170, y, ph, 71.5, 88, ZP | ZN | XP, 5);
    W.box(K.STONE, 101, 107, y + 5.2, y + 5.55, 72, 77.5, ALL, 3); table(S, 103.4, y + 5.55, 74.6, 1); S.balustrade([[101.2, 72.2], [101.2, 77.3]], y + 5.55, false); W.open = 0;
    W.box(K.GOLD, 108.6, 109, y, y + 9.4, 58.6, 64, XN, 12); W.box(K.GOLD, 106, 108.6, y, y + 9.4, 63.7, 64, ZN, 12); W.box(K.TIMBER, 107.8, 108.2, y, y + 11.4, 53, 58.4, XN, 25, 1); W.box(K.TIMBER, 107.8, 108.2, y, y + 11.4, 64.2, 71.4, XN, 26); W.box(K.GLOW, 100, 100.2, y + 12.3, y + 12.4, 54, 71); W.box(K.GLOW, 104, 104.2, y + 12.3, y + 12.4, 54, 71); W.open = 90;
    W.box(K.DARK, 109, 129, y, ph, 53, 71.5, ZN | ZP, 5); W.box(K.PALE, 128.7, 129.2, y, y + 15, 45, 62, XN, 44); W.open = 255;
    for (const [a, z] of [[99.6, 53.6], [99.6, 71], [116, 45.6], [116, 88.4], [160, 45.6], [160, 88.4]]) W.box(K.DARK, a - .45, a + .45, y, y + 15, z - .45, z + .45, ALL & ~YP & ~YN, 6);
    // the bright passage on the left: relief wall and hanging coloured rods
    W.open = 0; W.box(K.TIMBER, 116, 116.3, y, y + 13.6, 44.8, 52.6, XN, 6); for (let i = 0; i < 26; i++) { const z = 45.2 + i * .28, h = r.range(2, 6); W.box(K.PLAIN, 113 + r.range(-.6, .6), 113.12 + .4, y + 12.6 - h, y + 12.6, z, z + .12, ALL, r.pick([4, 1, 3, 4, 0])); } W.box(K.GLOW, 110, 112, y + 13.5, y + 13.6, 45, 52.4); W.open = 255;
    for (let i = 0; i < 6; i++) S.box(K.PLAIN, 88 + i * 1.7, 89.2 + i * 1.7, y + .03, y + .5, 50.4, 51.1, { seed: 4 });
    S.box(K.PLAIN, 101, 101.8, y + .03, y + 1.15, 48.4, 52.2, { seed: 4, solid: true });
  }
  S.wall(107, 170, y, y + 12, 71.5, 88); S.wall(106, 129, y, y + 12, 53, 71.5); S.wall(116, 116.5, y, y + 12, 44.8, 53); S.wall(128, 152, y, y + 12, 62, 71.5);
  W.box(K.CONCRETE, 130, 150, y, y + 84, 62.6, 64, ALL, 3);

  // the left mass, hung over the boulevard and the canyon edge
  const lm = [[75, 87, 27, 43.6, 17.4], [84, 100, 22, 43.8, 15.2], [98, 127.5, 25, 43.8, 18]]; const lr = [28.4, 35.2, y + 23.4, y + 27.6];
  lm.forEach(([p, q, z0, z1, b], i) => {
    body(S, p, q, z0, z1, b + 1, 84, K.DARK, [i ? 1.2 : 7.2, 1.2, 1.2, .8]); const last = i === 2;
    if (i < 2) wallOf(S, 'x', -1, p, z0, z1, y + 14.6, y + 84, MIX.pale, 101 + i, { holes: i ? [] : [lr], cw: [2, 4.2], ch: [4.5, 15], d: [0, 4.4], rag: z => y + 14.6 + 3.4 * (.5 + .5 * Math.sin(z * .9 + i)) });
    wallOf(S, 'z', -1, z0, p, q, y + 15, y + 84, MIX.steel, 111 + i, { rag: a => y + b + 3 * Math.sin(a * .7), d: [0, 4] }); if (last) wallOf(S, 'x', 1, q, z0, z1, y + 15, y + 84, MIX.steel, 121, { rag: z => y + 17 + 3 * Math.sin(z), d: [0, 1] }); if (i < 1) wallOf(S, 'z', 1, z1, p, q, y + 15, y + 84, MIX.pale, 131, { rag: a => y + 16 + 2 * Math.sin(a), d: [0, .8] });
    if (lod < 2) underside(W, p, q, z0, z1, y + b + 1.4, [.2, Math.min(4, b - 13)], [K.PALE, K.DARK, K.BLUE], 141 + i, 3);
  });
  if (lod < 2) room(W, { ax: 'x', dir: -1, at: 75 }, ...lr, 6.5, 61);
  // dark ceiling between the two masses
  body(S, 90, 130, 43.4, 53, 36, 84, K.DARK); wallOf(S, 'x', -1, 90, 43.8, 53.4, y + 32, y + 84, MIX.dark, 151, { rag: z => y + 33 + 4 * Math.abs(Math.sin(z)), d: [0, 3] }); if (lod < 2) underside(W, 89, 129, 43.4, 53.4, y + 37, [.6, 7], [K.DARK, K.DARK, K.BLUE], 152, 2.6);

  // far side of the mass: the park goes on
  S.mesh(sheet(164, 210, 44, 97.2, lod > 1 ? 5 : lod ? 2 : 1, (a, z) => Y + lawn(a, z), (a, z) => [sm(1.9, 1, pathAt(a, z)), bed(a, z), 0, 0], a => a < 172), MT.ground, { cast: false });
  eastPlants(S, 173, 209, 5); W.box({ t: K.STONE, s: K.STONE }, 170, 210, y - 1, y + .1, 96.6, 97.3); S.balustrade([[112, 97], [210, 97]], y);
  ceiling(S, 170, 210, 35); ceiling(S, 70, 97, 31);
}
function seated(S, r, a, y, z) { for (const s of [-1, 1]) for (const t of [-.5, .5]) if (r.chance(.55)) S.person('chair', a + s * .82, y, z + t, -s * Math.PI / 2, r.int(0, 1)); }
function table(S, a, y, z, yaw) {
  const W = S.W, w = .42; W.box(K.PLAIN, a - w, a + w, y + .7, y + .74, z - 1, z + 1, ALL, 1); W.box(K.PLAIN, a - .05, a + .05, y, y + .7, z - .7, z - .6, 51, 0); W.box(K.PLAIN, a - .05, a + .05, y, y + .7, z + .6, z + .7, 51, 0);
  for (const s of [-1, 1]) for (const t of [-.5, .5]) { const p = a + s * .85, q = z + t; W.box(K.PLAIN, p - .21, p + .21, y + .42, y + .46, q - .21, q + .21, ALL, 2); W.box(K.PLAIN, p + s * .19 - .015, p + s * .19 + .015, y + .42, y + .84, q - .2, q + .2, ALL, 2); for (const [i, k] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) W.box(K.PLAIN, p + i * .18 - .015, p + i * .18 + .015, y, y + .42, q + k * .18 - .015, q + k * .18 + .015, 51, 0); }
}
function eastPlants(S, a0, a1, seed) {
  const r = rng(seed, 31); plantLawn(S, r, a0, a1, 46, 95.5, (a, z) => !(a > POOL.a0 - 2 && a < POOL.a1 + 2 && z < POOL.z1 + 2) && Math.abs(a - 280) > 12);
  for (let n = 0; n < (a1 - a0) / 7.5; n++) { const a = r.range(a0 + 1, a1 - 1), z = r.range(64, 94); if (pathAt(a, z) > 2.2 && Math.abs(a - 280) > 13) S.plant(r.pick(['pine', 'pine', 'ash', 'birch', 'lime']), a, Y + lawn(a, z) - .1, z, r.range(.8, 1.1), r() * 6); }
}

// ------------------------------------------------------------------ bay 36: pool garden
function east(S, core) {
  const W = S.W, lod = S.lod, y = Y, r = rng(36, 8), P = POOL;
  if (lod > 2) { S.box({ t: K.DECK, s: K.PALE }, 210, 350, y - 8, y + 1, 44, 97); S.box(K.PALE, 296, 350, y + 24, y + 84, 40, 96); return; }
  S.mesh(sheet(210, 350, 44, 97.2, lod > 1 ? 5 : lod ? 2 : 1, (a, z) => Y + lawn(a, z), (a, z) => [sm(1.9, 1, pathAt(a, z)), bed(a, z), 0, 0], (a, z) => Math.abs(a - 280) < 11 && z < 63 || (a < P.a1 && z < P.z1)), MT.ground, { cast: false });
  W.box({ t: K.PAVE, s: K.STONE }, 200, 350, y - .5, y + .04, 40, 48, YP, 3);
  // raised pool with a sloping, overflowing canyon side
  W.box(K.STONE, P.a0 - 1, P.a1 + 1, y - 1, y + P.y + .35, P.z1, P.z1 + .8, ALL, 21); W.box(K.STONE, P.a0 - 1, P.a0, y - 1, y + P.y + .35, P.z0, P.z1, ALL, 22); W.box(K.STONE, P.a1, P.a1 + 1, y - 1, y + P.y + .35, P.z0, P.z1, ALL, 23); W.box(K.BLUE, P.a0, P.a1, y - 1, y + 1.6, P.z0, P.z1, YP, 2);
  S.mesh(sheet(P.a0, P.a1, P.z0, P.z1, 8, () => Y + P.y, () => [0, 0, 0, 0]), MT.water, { cast: false }); for (let a = P.a0; a < P.a1; a += 3.1) W.quad(r.chance(.4) ? K.DARK : K.STONE, [[Math.min(P.a1, a + 3.05), y, P.z0 - 2.4], [a, y, P.z0 - 2.4], [a, y + P.y - .03, P.z0], [Math.min(P.a1, a + 3.05), y + P.y - .03, P.z0]].reverse(), r.int(0, 255));
  S.wall(P.a0 - 1, P.a1 + 1, y, y + P.y + .5, P.z0 - 2, P.z1 + .8);
  if (lod < 2) for (let i = 0; i < 26; i++) { const t = r(), a = P.a0 + t * 62; S.plant(r.chance(.5) ? 'ivy4' : 'herb', a, y + (P.y - .1) * r.range(.3, 1), P.z0 - .5 - r() * 1.4, r.range(.7, 1.1), Math.PI, .7); }
  W.box(K.STONE, 200, 270, y + 1, y + 3.6, 62.6, 63.2, ALL, 24);
  eastPlants(S, 211, 348, 6);
  for (const [k, a, z, w, who] of [['sit', 283.5, 76.6, -2.9, 0], ['lounge', 284.8, 77.4, -2.6], ['sit', 276, 74, -2, 1], ['lounge', 274.6, 73, -1.3], ['stand', 236, 65, 2, 0], ['walk', 258, 73.8, 1.5, 0], ['walk2', 240, 75.6, -1.5], ['sit', 228, 66, 2.8, 0], ['walk', 304, 68.5, 2.4, 1], ['stand', 262, 65.6, 3, 1], ['sit', 250, 68, -2.7, 1]]) S.person(k, a, y + lawn(a, z), z, w, who); for (const [a, z, s] of [[222, 82, 2.2], [246, 88, 1.6], [262, 68, 1.4], [300, 84, 2.6], [318, 76, 1.6], [334, 58, 2]]) S.rock(s > 2 ? 'a' + lod : 'b' + lod, lod ? rocks().c : s > 2 ? rocks().a : rocks().b, a, y + lawn(a, z) + s * .1, z, s * 1.2, s * .85, s, a);
  // garden fall: down the rock face of the lift core into a basin ringed with boulders
  S.mesh(cliff(268.6, 289.6, y - .5, y + 47, 63.9, lod > 1 ? 3 : lod ? 1.2 : .55, noise3), MT.rock, { cast: false });
  for (const [a, z, q] of [[268.6, 65.6, 1.6], [270.6, 66.8, 1], [281.4, 65.8, 1.7], [279.6, 67.4, .8], [285, 66, 1.3]]) S.rock('c0', rocks().c, a, y + .2, z, q * 1.2, q * .9, q, a);
  W.box(K.STONE, 266.5, 283.5, y - 1, y + .55, 69.6, 70.2, ALL, 31); W.box(K.STONE, 266.5, 267.1, y - 1, y + .55, 64, 70.2, ALL, 32); W.box(K.STONE, 282.9, 283.5, y - 1, y + .55, 64, 70.2, ALL, 33); W.box(K.DARK, 267, 283, y - .4, y + .12, 64, 69.7, YP, 34);
  S.mesh(sheet(267.1, 282.9, 64, 69.6, 5.2, () => Y + .4, () => [0, 0, 0, 0]), MT.water, { cast: false }); S.wall(266.5, 283.5, y, y + 1.4, 64, 70.2);
  fallAt(S, 271.8, 277.6, y + 45.6, 66.6, 45.2, 1, 1.1, 3); fallAt(S, 278.4, 280, y + 45.6, 66.6, 45.2, 1, .9, 9); sprayAt(S, r, 14, 270, 281, y + .5, 65.5, 69, 2.6); S.box(K.STONE, 270.5, 281, y + 45.7, y + 46.6, 63.8, 66.7, {});
  if (lod < 2) for (let i = 0; i < 34; i++) { const e = r.chance(.4) ? r.range(268.5, 271) : r.range(280.8, 289); S.plant(r.pick(['ivy4', 'ivy9', 'herb', 'low']), e, y + r.range(3, 45), e < 272 ? 66.4 : 66.6, r.range(.8, 1.4), 0); }
  // canyon falls: the pool's overflow leaves through two slots in the deck edge and blows away as mist
  for (const [a, w] of [[211, 6], [218.6, 2.4], [233.6, 3.8]]) { S.box(K.DARK, a - .3, a + w + .3, y - 2.6, y - 1.7, 25.2, 26, {}); fallAt(S, a, a + w, y - 1.9, 25.15, 92, -1, 1.5, a); sprayAt(S, r, 5, a, a + w, y - 72, 21, 24, 9); }
  // the inland end: a second hanging mass, bronze and steel
  body(S, 298, 350, 45, 90, 25, 84, K.DARK, [9, 1, 9, 1]); wallOf(S, 'x', -1, 298, 45, 90, y + 20, y + 84, MIX.bronze, 201, { rag: z => y + 21 + 5 * Math.sin(z * .4) ** 2, d: [0, 6], holes: [[56, 66, y + 34, y + 46], [74, 80, y + 30, y + 36]] }); wallOf(S, 'z', 1, 90, 298, 350, y + 20, y + 84, MIX.steel, 202, { rag: a => y + 23 + 4 * Math.sin(a * .3), d: [0, 4] }); wallOf(S, 'z', -1, 45, 298, 350, y + 20, y + 84, MIX.bronze, 203, { rag: a => y + 22 + 4 * Math.sin(a * .24), d: [0, 9], holes: [[310, 322, y + 34, y + 42]] });
  if (lod < 2) { room(W, { ax: 'x', dir: -1, at: 298 }, 56, 66, y + 34, y + 46, 8, 71); room(W, { ax: 'x', dir: -1, at: 298 }, 74, 80, y + 30, y + 36, 8, 72); room(W, { ax: 'z', dir: -1, at: 45 }, 310, 322, y + 34, y + 42, 8, 73); underside(W, 297, 350, 45, 90, y + 25.4, [.6, 9], [K.RUST, K.DARK, K.PALE], 204, 4.4); }
  for (const [a, z] of [[312, 52], [312, 86], [338, 52], [338, 86]]) W.box(K.PALE, a - 1.1, a + 1.1, y - 1, y + 26, z - .8, z + .8, ALL, 6), S.wall(a - 1.1, a + 1.1, y, y + 20, z - .8, z + .8);
  W.box(K.CONCRETE, 270, 290, y, y + 84, 62.6, 64, ALL, 3); S.balustrade([[210, 97], [350, 97]], y); ceiling(S, 210, 298, 36);
}
export { boulevard, THREE };
