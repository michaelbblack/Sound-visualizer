// Park district, level 3 south: lawn, boulders, wet plaza, the hanging mass with its garden
// slot, book tower and lit rooms, terraces stepping down to the glass, and the pool garden.
import * as THREE from 'three';
import { fallAt, sprayAt } from './hero-park-water.js';
import { POOL, HALL_LAWN, lawnEast, stepped, spring, pool, picnic, canyonMass, coreFront } from './hero-park-east.js';
import { K, ALL, YP, YN, XN, XP, ZP, ZN, boulder, sheet, facade, underside, room } from './hero-park-geo.js';
import * as MT from './hero-park-mat.js';
import { MIX, boulevard } from './hero-park-site.js';
import { rng } from '../core/rng.js';

const Y = 300, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const seg = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
const spline = (pts, n = 9) => { const o = []; for (let i = 0; i + 1 < pts.length; i++) { const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]]; for (let j = 0; j < n; j++) { const t = j / n; o.push([0, 1].map(k => .5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3))); } } o.push(pts.at(-1)); return o; };
const PATHS = [spline([[-14, 57], [-2, 65], [10, 70], [20, 74], [30, 70], [37, 63.5], [46, 64], [54, 69.5], [62, 69.5], [70, 65], [76, 64]]), spline([[37, 63.5], [38.5, 55], [30, 48.5], [18, 46.5], [10, 42]]), spline([[199, 93], [212, 88], [226, 80.5], [240, 78], [254, 81], [268, 85], [286, 82], [304, 74], [315, 60], [318, 46], [318, 40]])];
const LOOK = [14, 66];                                     // the knoll the published view is taken from
/** Lawn edge towards the plaza, and towards the drop at the glass. */
const plazaA = z => 78 - 7.5 * sm(56, 44, z) - 6 * sm(72, 84, z) + 1.6 * Math.sin(z * .4);
const brink = a => 85.5 - 3.4 * sm(30, 50, a) + 2.4 * sm(8, 22, a) * 0 + 1.2 * Math.sin(a * .21) + 12 * sm(24, 12, a);
export const pathAt = (a, z) => { let d = 1e9; for (const p of PATHS) for (let i = 0; i + 1 < p.length; i++) { const q = p[i]; if (Math.abs(q[0] - a) > 9 || Math.abs(q[1] - z) > 9) continue; d = Math.min(d, seg(a, z, q, p[i + 1])); } return d; };
/** Lawn height above the deck. */
export function lawn(a, z) {
  if (a < 100) {
    const k = Math.hypot((a - LOOK[0]) / 1.05, (z - LOOK[1]) * .92);
    let h = -1.5 * sm(16, 34, a) * Math.max(sm(62, 46, a), sm(76, 80, z) * sm(82, 74, a)) * sm(44, 53, z) + .55 * Math.sin(a * .17 + z * .11) * sm(44.5, 52, z) * sm(64, 54, a) + .35 * Math.sin(a * .33 - z * .27) * sm(44.5, 50, z) * sm(64, 54, a) + .1 * sm(56, 63, a);
    h += 6.3 * (1 - sm(3.2, 17.5, k)) * sm(44, 50, z) + 1.5 * Math.exp(-(((a - 50) / 11) ** 2) - ((z - 79) / 6) ** 2);
    return h * sm(-66, -56, a) + .02; }
  return lawnEast(a, z);
}
// hard floors: [a0,a1,z0,z1,y]
const FLOORS = [[82, 113, 73.5, 95, 1.1], [80.8, 82, 73.5, 80, .7], [79.6, 80.8, 73.5, 80, .35], [40, 63, 86.5, 97.3, -4.6], [26, 40, 86.4, 97.3, -7.4], [68, 70.1, 85.6, 88.6, -2.4], [63, 79, 88.5, 97.3, -2.4], [112, 199.5, 89, 97.3, .02], [170, 199.5, 61.4, 89, .03], [170, 266, 61, 62, 3.2], [10, 18, 62, 70, 6.32]];
const STAIRS = [[70, 79.6, 85.4, 88.4, -2.4, -.05], [58, 68, 85.6, 88.6, -4.6, -2.4], [32, 40, 86.4, 88.6, -7.4, -4.6]];
export function parkGround(a, z) {
  if (z > 97.3) return null; let y = null;
  for (const f of STAIRS) if (a >= f[0] && a <= f[1] && z >= f[2] && z <= f[3]) return Y + f[4] + (f[5] - f[4]) * (a - f[0]) / (f[1] - f[0]);
  for (const f of FLOORS) if (!(f[2] === 61 && a < HALL_LAWN) && a >= f[0] && a <= f[1] && z >= f[2] && z <= f[3]) return Y + f[4];
  if (a < 82 && z > brink(a)) return null;
  return Y + lawn(a, z);
}
/** For the blades underfoot: height of the lawn, and how thick the grass is there (0 on paths, beds and paving). */
export const bladeHeight = (a, z) => Y + lawn(a, z);
export function bladeCover(a, z) {
  if (a > 78 && a < HALL_LAWN || a < 82 && (a > plazaA(z) || z > brink(a)) || a > 199 && a < POOL.a1 + 2 && z < POOL.z1 + 1.8 || Math.abs(a - 280) < 11.5 && z < 66 || z > 96.4 || a < -24 && z > 62 || Y + lawn(a, z) < 292) return 0;
  return sm(1.0, 2.6, pathAt(a, z)) * (1 - .6 * bed(a, z)) * (.55 + .45 * Math.sin(a * .9 + z * .4) * Math.sin(z * 1.1 - a * .3));
}
// what the wet plaza mirrors: [min a,y,z, max a,y,z, tone 1 pale | 2 dark | 3.x glowing]
const MIRROR = [[150, 17, 20, 243, 84, 43.5, 1], [75, 14, 24, 100, 84, 43.5, 1], [97, 10, 44, 130, 84, 89, 2], [104, 0, 72, 130, 12, 90, 2], [96.5, 19.5, 62.5, 97.5, 31, 80, 3.4], [96.5, 17, 49, 97.5, 46, 53.5, 3.4], [118, 0, 26, 150, 13, 44, 1.6], [176, 0, 61, 177, 8, 89, 3.5]];
export function setReflections(x0) { MIRROR.forEach((m, i) => { MT.REFLECT.uBA.value[i].set(m[0] + 4760, Y + m[1], m[2], 0); MT.REFLECT.uBB.value[i].set(m[3] + 4760, Y + m[4], m[5], m[6]); }); }

let ROCKS = null; export const rocks = () => ROCKS ??= { big: boulder(4, 22), a: boulder(7, 10), b: boulder(9, 7), c: boulder(12, 4) };

export function terrace(S, j, core, figures) { [west, middle, east][j](S, core, figures); }

// ------------------------------------------------------------------ bay 34: lawn and knoll
function west(S, core) {
  const W = S.W, lod = S.lod, r = rng(34, 8), a0 = -70, a1 = 70, y = Y;
  if (lod > 2) { S.box({ t: K.DECK, s: K.PALE }, a0, a1, y - 8, y, 44, 97); S.box(K.PALE, a0, -24, y, y + 84, 62, 97); return; }
  const lawnTo = 100;
  S.mesh(sheet(a0, 81, 44, 97.2, lod > 1 ? 5 : lod ? 2.5 : 1.15, (a, z) => Y + lawn(a, z), (a, z) => { const p = pathAt(a, z); return [sm(1.75, .95, p), bed(a, z), 0, 0]; }, (a, z) => a > plazaA(z) + .4 || z > brink(a) + .2), MT.ground, { cast: true });
  // retaining wall along the brink, coping stones, then blocks stepping down to the glass
  for (let a = 22; a < 80; a += 2.6) { const z = brink(a + 1.3), h = Y + Math.min(lawn(a, z), lawn(a + 2.6, z)); W.box(a % 3 > 1.2 ? K.PALE : K.BLUE, a, a + 2.55, y - 13, h + .14, z - .25, z + r.range(.5, 1.3), ALL & ~ZN, r.int(0, 255)); }
  S.wall(24, 69, y - 8, y + .9, 85.8, 86.4);
  const blk = (k, a, b, z0, z1, top, sd, cap) => { W.box({ s: k, t: cap ?? k }, a, b, y - 14, y + top, z0, z1, ALL & ~YN, sd); };
  // pool terrace: a still sheet of water in a steel tray, with a slot in it
  blk(K.BLUE, 40, 63, 86.4, 97.3, -4.6, 21, K.BLUE); W.box({ t: K.DECK, s: K.COURSE }, 44, 61.6, y - 4.6, y - 4.05, 93.6, 96.8, ALL, 9); W.box({ t: K.TIMBER, s: K.DARK }, 41, 62.4, y - 4.6, y - 4.52, 89, 93.2, ALL, 9); for (let i = 0; i < 44; i++) S.plant(r.pick(['herb', 'bloom', 'grass', 'white', 'heath']), r.range(44.4, 61.2), y - 4.1, r.range(93.9, 96.5), r.range(.7, 1.2), r() * 6); S.plant('olive', 49, y - 4.2, 95.2, .7, 1); S.plant('olive', 57, y - 4.2, 95.2, .62, 3);
  blk(K.RUST, 63, 71, 88.4, 97.3, -2.4, 33, K.BLUE); blk(K.BLUE, 71, 79, 88.4, 97.3, -2.4, 34, K.DARK); blk(K.STONE, 68, 70, 86.3, 88.5, -2.4, 40); blk(K.DARK, 26, 40, 86.4, 97.3, -7.4, 35, K.DECK); blk(K.PALE, 18, 26, 90, 97.3, -10, 36); blk(K.DARK, 60, 64.5, 93.4, 97.3, -1.1, 37, K.BLUE); blk(K.DARK, 74, 78, 94.6, 97.3, -.6, 38); blk(K.BLUE, 37.5, 42, 94, 97.35, -3.2, 39);
  for (const f of STAIRS) { const n = Math.round(Math.abs(f[5] - f[4]) / .17); for (let i = 0; i < n; i++) { const p = f[0] + (f[1] - f[0]) * i / n; W.box(K.STONE, p, f[1], y + f[4] - .4, y + f[4] + (f[5] - f[4]) * (i + 1) / n, f[2], f[3], XN | YP | ZP | ZN, 5); } }
  S.balustrade([[40.2, 97.1], [79, 97.1]], y - 2.4 - 2.2); S.balustrade([[26, 97.1], [40, 97.1]], y - 7.4); S.balustrade([[63.2, 97.1], [79, 97.1]], y - 2.4);
  for (let i = 0; i < 26; i++) S.plant(r.pick(['low', 'herb', 'grass', 'white']), r.range(27, 39), y - 7.4, r.range(89, 95), r.range(.8, 1.5), r() * 6); S.plant('birch', 32, y - 7.5, 92.5, .85, 1); S.plant('birch', 65.6, y - 4, 86.9, .95, 2); S.plant('sapling', 70, y - 2.4, 91, 1.1, 2);
  W.box({ t: K.PLAZA, s: K.STONE }, 20, 62, y - .9, y + .03, 26.3, 43.9, YP, 11);
  // boulders
  const q = rocks(), R = lod > 1 ? { big: q.c, a: q.c, b: q.c, c: q.c } : lod ? { big: q.a, a: q.c, b: q.c, c: q.c } : q, L = (a, z) => Y + lawn(a, z);
  S.rock('big' + lod, R.big, 27, y + .6, 51.4, 4.6, 3.6, 3.6, 2.1); S.wall(23.6, 30.4, y - 2, y + 4, 48.8, 54); S.rock('a' + lod, R.a, 32.4, y - .5, 49, 2.2, 1.7, 1.9, 1.4);
  S.rock('a' + lod, R.a, 66, L(66, 78) + .3, 78, 2.5, 1.7, 2, .8); S.wall(64, 68, y - 3, y + 2, 76.4, 79.6);
  for (const [a, z, s] of [[7, 74, 1.5], [21, 60, 1.1], [24.5, 79, 1.7], [9.5, 60.5, 1.2], [70, 74, 1.3], [68, 77, .8], [-20, 50, 1.6], [47, 82.5, 1.1], [22.6, 77.6, .7], [71.5, 71.5, .6]]) S.rock(s > 1 ? 'b' + lod : 'c' + lod, s > 1 ? R.b : R.c, a, L(a, z) + s * .15, z, s * 1.25, s * .8, s, a);
  // blocky stone seats
  const seats = (a, z, n, sd) => { const q2 = rng(sd, 44); for (let i = 0; i < n; i++) { const p = a + q2.range(-2.6, 2.6) + i * .25, t = z + q2.range(-1.5, 1.5), s = q2.range(.4, .85), h = q2.range(.3, 1.3), b = L(p, t); W.box(K.STONE, p, p + s * q2.range(.9, 1.5), b - .3, b + h, t, t + s, ALL & ~YN, q2.int(0, 255)); } S.wall(a - 2.4, a + 3, y - 3, y + 1, z - 1.2, z + 1.8); };
  seats(52, 57.5, 24, 1); seats(47, 51.5, 4, 2); seats(35.5, 60.6, 9, 3); seats(71, 75.8, 5, 4); seats(28, 65, 6, 5);
  // long bench walls that hold the lawn against the plaza
  for (let z = 45.5; z < 62; z += 2.3) { const a = plazaA(z + 1.1); if (r.chance(.8)) W.box(K.STONE, a - .5, a + .35, y - .3, y + .46, z, z + 2.15, ALL & ~YN, r.int(0, 255)); }
  // knoll terrace: flat stones to stand on
  for (const [p, z, w, d] of [[10.6, 63, 2.3, 1.6], [13, 62.6, 2.6, 2], [15.7, 63, 2, 1.7], [10.4, 64.7, 2.5, 2.1], [13, 64.7, 2.2, 1.9], [15.3, 64.8, 2.4, 2.3], [10.8, 66.9, 2, 1.7], [12.9, 66.7, 2.3, 2]]) W.box(K.STONE, p, p + w - .06, Y + 5.9, Y + 6.3, z, z + d - .06, ALL & ~YN, r.int(0, 255));
  plantLawn(S, r, -56, 78, 45.5, 86, (a, z) => a < plazaA(z) - 1.2 && z < brink(a) - .7);
  // trees placed for the view, then others behind it
  for (const [k, a, z, s, yw] of [['pine', 45, 47.6, .8, 0], ['olive', 66, 48.4, 1.05, 1], ['ash', 72.6, 54.6, .92, 2], ['olive', 71, 60.4, 1, .4], ['lime', 70.6, 71, .95, 3], ['birch', 42, 59.2, .72, 4], ['sapling', 34, 71.5, .8, 2], ['olive', 60, 80.6, .98, 5], ['sapling', 47.5, 78.5, .75, 1], ['ash', -4, 78, 1, 2], ['birch', -8, 88, 1.1, 1], ['pine', 4, 90, .85, 1], ['lime', -26, 53, .95, 2], ['ash', -44, 52, .95, 3], ['birch', 19, 87, .9, 0], ['birch', -16, 70, .9, 5]]) S.plant(k, a, L(a, z) - .1, z, s, yw);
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
  if (S.lod > 1) return; const n = S.lod ? .3 : .8, area = (a1 - a0) * (z1 - z0), H = (a, z) => Y + lawn(a, z);
  for (let i = 0; i < area * 1.05 * n; i++) { const a = r.range(a0, a1), z = r.range(z0, z1), b = bed(a, z); if (b < .42 && r() > .03 || !ok(a, z)) continue; const w = Math.sin(a * .21 + 2) * Math.sin(z * .26) > .45; S.plant(w && r.chance(.5) ? 'white' : r.pick(['herb', 'herb', 'low', 'low', 'low', 'herb', 'heath', 'grass', 'bloom']), a, H(a, z) - .08, z, r.range(.65, 1.35) * (.7 + .35 * b), r() * 6, r.range(.62, 1.05)); }
  for (let i = 0; i < area * (S.lod ? .1 : .42); i++) { const a = r.range(a0, a1), z = r.range(z0, z1); if (!ok(a, z) || pathAt(a, z) < 1.3) continue; const c = Math.sin(a * .5 + z * .2) * Math.sin(z * .6 - a * .13); if (c < .15 && r.chance(.9)) continue; S.plant('grass', a, H(a, z) - .03, z, r.range(.4, .9), r() * 6, r.range(.35, .95)); }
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
  W.box({ t: K.PLAZA, s: K.STONE }, 62, 172, y - .9, y + .03, 26.3, 73.6, YP | XN | XP, 11); W.box({ t: K.PLAZA, s: K.STONE }, 79.5, 172, y - .9, y + .03, 73.6, 97.3, YP, 11); S.floor(60, 176, 40, 73.6, y + .03); S.floor(79.5, 176, 73.6, 97, y + .03);
  // cafe terrace on a low dark plinth, its flank dropping to the lawn
  W.box({ t: K.PLAZA, s: K.COURSE }, 82, 113, y - 12, y + 1.1, 73.5, 95, ALL & ~YN, 41);
  S.wall(82.2, 113, y - 1, y + 1.1, 73.4, 73.7); S.wall(112.8, 113, y - 1, y + 1.1, 73.4, 95); S.wall(81.8, 82, y - 1, y + 1.1, 80.2, 95);   // reached by the steps only
  W.box({ t: K.STONE, s: K.STONE }, 80.8, 82, y, y + .72, 73.5, 80, ALL & ~YN, 4); W.box(K.STONE, 79.6, 80.8, y, y + .36, 73.5, 80, ALL & ~YN, 4); W.box(K.STONE, 84, 112, y - .2, y + 1.14, 72.9, 73.5, ALL & ~YN, 6);
  S.balustrade([[82.2, 80.4], [82.2, 94.8], [112, 94.8]], y + 1.1); S.box(K.DARK, 82, 112, y - 14, y - 1, 95, 97.3);
  W.box({ t: K.STONE, s: K.PALE }, 96, 112, y - 14, y - .6, 95, 97.35, ALL, 8); W.box(K.RUST, 86, 92, y - 14, y - 1.8, 95, 97.35, ALL, 8);
  if (lod < 2) {
    for (const [a, z, L, D] of [[84.4, 75.4, 7, 3.6], [94.4, 75.4, 8, 3.6], [84.4, 84, 7, 4], [94.4, 84, 8, 4], [104.6, 78.6, 5.6, 9.4]]) planter(S, r, a, z, L, D, y + 1.1, ['olive', 'olive', 'lime']);
    for (const [a, z] of [[86, 92], [91, 91.6], [97, 92.2], [103.4, 91.8]]) { table(S, a, y + 1.1, z, 0); seated(S, r, a, y + 1.1, z); }
    // stone planters, steps and benches divide the plaza into rooms about 10 m across
    for (const [a, z, L, D, k] of [[80.6, 47, 3.4, 7, ['ash']], [80.6, 60.6, 3.4, 8, ['lime', 'olive']], [89, 56, 8, 3.2, ['olive']], [89.6, 66.4, 8, 3.4, ['birch', 'ash']], [90, 45.4, 7, 2.8, ['birch']]]) planter(S, r, a, z, L, D, y + .03, k);
    for (const c of [62, 74, 92, 106, 120, 156, 168, 190, 204]) S.box({ t: K.TIMBER, s: K.COURSE }, c, c + 3.2, y, y + .46, 40.6, 41.3, { solid: true, seed: 7 });
  }
  if (lod < 2) for (const [a, z] of [[85.8, 50.6], [86.4, 63.2], [93, 50.8], [98.8, 47.4], [99, 53.4], [94, 62], [101, 60.4], [102, 66.4]]) { table(S, a, y + .03, z, 0); seated(S, r, a, y + .03, z); }
  if (lod < 2) { for (let i = 0; i < 17; i++) { const g = i % 3, a = 81 + (i * 7.3) % 19 + r(), z = 41.8 + (i * 4.7) % 30; if (S.solid.some(q => a - S.ox > q.x0 - .4 && a - S.ox < q.x1 + .4 && z > q.z0 - .4 && z < q.z1 + .4 && q.y1 < y + 3)) continue; S.person(g ? 'stand' : r.pick(['walk', 'walk2']), a, y + .03, z, r() * 6.28, r.int(0, 5)); if (g === 1) S.person('stand', a + .9, y + .03, z + .5, r() * 6.28, r.int(0, 5)); }
    for (const [a, z] of [[83.4, 84.6], [87.4, 75.4], [93, 82], [99, 91.6], [83.2, 92]]) S.person('stand', a, y + 1.1, z, r() * 6.28, r.int(0, 5));
    S.person('stand', 76.2, y + 23.4, 31, -1.6, 0); S.person('stand', 76.4, y + 23.4, 31.8, -1.2, 1); S.person('stand', 76.6, y + 23.4, 34, -1.6, 0); }

  // main mass, z 44-89 from a = 98
  const F = 98, IN = 44.6, OUT = 89, cH = [129.5, 150.5];
  body(S, F, 129.5, IN, OUT, 13, 84, K.DARK, [9.6, 0, 1.2, 9]); body(S, 129, 151, 63, OUT, 13, 84, K.DARK, [0, 0, 1, 9]); body(S, 150.5, 170, IN, OUT, 13, 84, K.DARK, [0, 9, 8, 9]);
  const aud = [62.5, 80, y + 19.5, y + 30.6], stair = [49, 53.6, y + 16.4, y + 46], bal = [83, 88, y + 27, y + 33];
  const bot = z => y + (z < 58 ? 14 : z < 74 ? 12 + 2 * Math.sin(z * 1.3) : 9.8 + 1.4 * Math.sin(z * 2.1));
  wallOf(S, 'x', -1, F, IN, OUT, y + 8, y + 84, MIX.mass, 71, { holes: [aud, stair, bal], rag: bot, d: [0, 3.4], detail: 1 });
  if (lod < 2) {
    // recital room: a raked timber floor with an audience, seen from the plaza through one big opening
    const face = { ax: 'x', dir: -1, at: F - .3 }, op = W.open; room(W, face, ...aud, 13, 41, { backWall: K.TIMBER }); W.open = 0;
    for (let i = 0; i < 7; i++) W.box(K.TIMBER, F + 4.4 + i * 1.15, F + 12.6, aud[2], aud[2] + .45 * (i + 1), aud[0] + 1.4, aud[1] - 1.4, XN | YP, 60 + i, i % 2);
    for (let z = aud[0] + 1; z < aud[1]; z += 1.9) { W.box(K.PLAIN, F + 1, F + 12.6, aud[3] - 1.5 + .5 * Math.sin(z), aud[3] - 1.35 + .5 * Math.sin(z), z, z + 1.5, ALL, 1); } W.box(K.PLAIN, F + 1.6, F + 3.2, aud[2] + .7, aud[2] + 1, aud[0] + 7, aud[0] + 8.4, ALL, 0); W.open = op;
    for (let i = 0; i < 6; i++) for (let z = aud[0] + 2.4 + (i % 2) * .7; z < aud[1] - 2; z += 1.75) if (r.chance(.5)) S.person('chair', F + 5.1 + i * 1.15, aud[2] + .45 * (i + 1) - .3, z, -1.57);
    S.person('stand', F + 2.4, aud[2], aud[0] + 5.4, 1.2); S.person('stand', F + 2, aud[2], aud[0] + 10, 1.8);
    // stair hall: flights crossing back and forth in a tall lit slot
    W.open = 0; W.box(K.TIMBER, F + 4.4, F + 4.7, stair[2], stair[3], stair[0], stair[1], XN, 62); W.box(K.ROOM, F - .4, F + 4.5, stair[2] - .2, stair[2], stair[0], stair[1], YP, 1); for (const z of [stair[0] - .2, stair[1]]) W.box(K.TIMBER, F - .8, F + 4.5, stair[2], stair[3], z, z + .2, ZP | ZN, 63);
    for (let i = 0, v = stair[2]; v < stair[3] - 3.6; i++, v += 3.7) { const [p, q] = i % 2 ? [stair[1] - .7, stair[0] + .7] : [stair[0] + .7, stair[1] - .7]; W.bar(K.PLAIN, [F + 1.6, v, p], [F + 1.6, v + 3.7, q], .34, 3); W.bar(K.PLAIN, [F + 3, v, p], [F + 3, v + 3.7, q], .34, 3); W.bar(K.DARK, [F + 1.4, v + 1.1, p], [F + 1.4, v + 4.8, q], .06); W.box(K.ROOM, F + .8, F + 4.4, v + 3.6, v + 3.8, Math.min(q, q + Math.sign(q - p) * .7), Math.max(q, q + Math.sign(q - p) * .7), ALL, 2); W.box(K.GLOW, F + 4.2, F + 4.4, v + 1, v + 1.1, stair[0] + .4, stair[1] - .4); if (r.chance(.6)) S.person('stand', F + 2.2, v + 3.8, q, r() * 6); } W.open = op;
    W.box(K.PALE, F - 2.4, F - .4, stair[2] - .8, stair[2] - .1, stair[0] - .6, stair[1] + .6, ALL, 88); W.box(K.BLUE, F - 1.4, F - .3, aud[2] - 1, aud[2] - .1, aud[0] - .5, aud[1] + .5, ALL, 88);
    room(W, face, ...bal, 6, 43); S.person('stand', F + .6, bal[2], 85, -1.6);
    for (let z = 76; z < 90; z += 2.2) S.plant(r.pick(['ivy4', 'amber', 'ivy9']), F - 3.9, y + 17 + r.range(-1, 1.5), z, r.range(.6, .95), -Math.PI / 2, r.range(.4, .8));
    underside(W, F - 1.5, 129, IN + 8, OUT, y + 13.4, [.4, 4.4], [K.DARK, K.BLUE, K.PALE, K.BLUE], 6, 3); underside(W, 129, 170, 63, OUT, y + 13.4, [.4, 3.6], [K.DARK, K.BLUE, K.RUST], 7, 4);
  }
  // flanks: towards the glass, the canyon and inland. The outer edge steps out as it rises.
  wallOf(S, 'z', 1, OUT, F - 1, 170, y + 10, y + 84, MIX.mass, 73, { rag: a => y + 10 + 2 * Math.sin(a), d: [0, 2.6], lean: (a, v) => Math.min(4.6, Math.max(0, (v - y - 22) * .11)), holes: [[112, 124, y + 22, y + 30], [146, 154, y + 30, y + 44]] });
  wallOf(S, 'z', -1, IN, F, 129.4, y + 15, y + 84, MIX.steel, 74, { d: [0, 1.4] }); wallOf(S, 'z', -1, IN, 150.6, 170, y + 15, y + 84, MIX.steel, 75, { d: [0, 5], holes: [[155, 163, y + 20, y + 27]] }); wallOf(S, 'x', 1, 170, IN, 61.8, y + 45, y + 84, MIX.pale, 76, { rag: z => y + 45.4 + 2.4 * Math.sin(z * .7), d: [0, 5] }); wallOf(S, 'x', 1, 170, 61.8, OUT, y + 33, y + 84, MIX.mass, 77, { d: [0, 4.4], holes: [[66, 76, y + 41, y + 49], [80, 85, y + 47, y + 58]] });
  if (lod < 2) { room(W, { ax: 'z', dir: 1, at: OUT }, 112, 124, y + 22, y + 30, 8, 51); room(W, { ax: 'z', dir: 1, at: OUT }, 146, 154, y + 30, y + 44, 8, 52); room(W, { ax: 'z', dir: -1, at: IN }, 155, 163, y + 20, y + 27, 7, 53); room(W, { ax: 'x', dir: 1, at: 170 }, 66, 76, y + 41, y + 49, 8, 54); room(W, { ax: 'x', dir: 1, at: 170 }, 80, 85, y + 47, y + 58, 7, 55); }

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

  // far side of the mass: garden terraces, the spring, the pool, and the lawn beyond
  stepped(S); spring(S); pool(S, 150, 210); canyonMass(S);
  S.mesh(sheet(HALL_LAWN, 210, 62, 97.2, lod > 1 ? 5 : lod ? 2.5 : 1.25, (a, z) => Y + lawn(a, z), (a, z) => [sm(1.9, 1, pathAt(a, z)), bed(a, z), 0, 0]), MT.ground, { cast: false });
  eastPlants(S, 201, 209.5, 5); S.balustrade([[112, 97], [210, 97]], y);
  ceiling(S, 170, 210, 35); ceiling(S, 70, 97, 31);
}
/** Raised bed with a seat along its edge. */
function planter(S, r, a, z, L, D, y, trees) {
  S.box({ t: K.DECK, s: K.COURSE }, a, a + L, y - .1, y + .62, z, z + D, { solid: true, seed: 9 }); S.box({ t: K.TIMBER, s: K.STONE }, a + .3, a + L - .3, y + .36, y + .46, z - .5, z, { seed: 3 });
  trees.forEach((k, i) => S.plant(k, a + L * (i + .5) / trees.length, y + .5, z + D * .5, r.range(.6, .8), r() * 6));
  for (let i = 0, n = L * D * 1.5; i < n; i++) S.plant(r.pick(['herb', 'white', 'low', 'heath', 'bloom', 'grass']), a + r.range(.3, L - .3), y + .55, z + r.range(.3, D - .3), r.range(.6, 1.05), r() * 6);
}
function seated(S, r, a, y, z) { for (const s of [-1, 1]) for (const t of [-.5, .5]) if (r.chance(.55)) S.person('chair', a + s * .82, y, z + t, -s * Math.PI / 2, r.int(0, 1)); }
function table(S, a, y, z, yaw) {
  const W = S.W, w = .42; W.box(K.PLAIN, a - w, a + w, y + .7, y + .74, z - 1, z + 1, ALL, 1); W.box(K.PLAIN, a - .05, a + .05, y, y + .7, z - .7, z - .6, 51, 0); W.box(K.PLAIN, a - .05, a + .05, y, y + .7, z + .6, z + .7, 51, 0);
  for (const s of [-1, 1]) for (const t of [-.5, .5]) { const p = a + s * .85, q = z + t; W.box(K.PLAIN, p - .21, p + .21, y + .42, y + .46, q - .21, q + .21, ALL, 2); W.box(K.PLAIN, p + s * .19 - .015, p + s * .19 + .015, y + .42, y + .84, q - .2, q + .2, ALL, 2); for (const [i, k] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) W.box(K.PLAIN, p + i * .18 - .015, p + i * .18 + .015, y, y + .42, q + k * .18 - .015, q + k * .18 + .015, 51, 0); }
}
function eastPlants(S, a0, a1, seed) {
  const r = rng(seed, 31), H = (a, z) => Y + lawn(a, z); plantLawn(S, r, a0, a1, 62.6, 95.5, (a, z) => !(a < 267 && z < 65.4) && (Math.abs(a - 280) > 12 || z > 69) && Math.hypot(a - 268, z - 80) > 3.4);
  // groves on the glass side and behind the pool, with open grass between
  for (const [k, a, z, s] of [['pine', 206, 91, .95], ['birch', 213, 93.4, 1], ['olive', 219, 67.6, 1], ['ash', 222.6, 92, .95], ['pine', 229, 69.4, .92], ['birch', 231.6, 71.4, .85], ['olive', 236, 91.6, 1], ['lime', 243.6, 69, .9], ['birch', 246, 93, 1.05], ['pine', 252.6, 68, 1], ['ash', 283, 91, 1], ['birch', 292, 92, 1], ['olive', 297, 82, 1.1], ['lime', 304, 90, 1], ['pine', 322, 84, 1], ['birch', 328, 70, 1], ['ash', 338, 88, .95], ['olive', 333, 60, 1], ['birch', 300, 62, 1.05]]) if (a >= a0 && a < a1) S.plant(k, a, H(a, z) - .12, z, s, a);
}

// ------------------------------------------------------------------ bay 36: pool garden
function east(S, core) {
  const W = S.W, lod = S.lod, y = Y, r = rng(36, 8), P = POOL;
  if (lod > 2) { S.box({ t: K.DECK, s: K.PALE }, 210, 350, y - 8, y + 1, 44, 97); S.box(K.PALE, 296, 350, y + 24, y + 84, 40, 96); return; }
  S.mesh(sheet(210, 350, 44, 97.2, lod > 1 ? 5 : lod ? 2.5 : 1.25, (a, z) => Y + lawn(a, z), (a, z) => [sm(1.9, 1, pathAt(a, z)), bed(a, z), 0, 0], (a, z) => Math.abs(a - 280) < 11 && z < 63 || a < P.a1 + 1.6 && z < P.z1 + 1.4), MT.ground, { cast: false });
  W.box({ t: K.PAVE, s: K.STONE }, 200, 350, y - .5, y + .04, 40, 48, YP, 3);
  pool(S, 210, 350); coreFront(S);
  eastPlants(S, 210, 348, 6); const H = (a, z) => y + lawn(a, z);
  if (lod < 2) { picnic(S, H, 233, 82.6, 3, .4, 4); picnic(S, H, 218.4, 76, 2, 2, 3); picnic(S, H, 247.4, 74.4, 3, 1.2, 5); picnic(S, H, 226, 87.6, 2, 4, 6); picnic(S, H, 291, 74.6, 3, 0, 5); }
  for (const [k, a, z, w] of [['walk', 240.4, 78.4, -1.5], ['walk2', 252, 80.2, 1.6], ['walk', 226.6, 80.8, 1.4], ['stand', 215, 84.6, 2], ['stand', 215.8, 85.2, -1], ['walk', 304, 73, 2.4], ['stand', 236, 95.2, .1], ['stand', 208, 95.4, .3], ['stand', 209, 95.3, -.3], ['walk2', 212.6, 87.4, -1.2], ['stand', 249, 95.2, 0], ['sit', 241.6, 87.2, .4]]) S.person(k, a, y + lawn(a, z), z, w);
  for (const [a, z, s] of [[238.6, 84, 1.7], [240.6, 85.6, .8], [224.4, 72.4, 1.2], [206, 82, 1.3], [255.6, 88.4, 2.1], [258.4, 86.6, .9], [300, 84, 2.6], [318, 76, 1.6], [334, 58, 2]]) S.rock(s > 2 ? 'a' + lod : 'b' + lod, lod ? rocks().c : s > 2 ? rocks().a : rocks().b, a, y + lawn(a, z) + s * .1, z, s * 1.2, s * .85, s, a);
  // canyon falls: the pool's overflow leaves through two slots in the deck edge and blows away as mist
  for (const [a, w] of [[211, 6], [218.6, 2.4], [233.6, 3.8]]) { S.box(K.DARK, a - .3, a + w + .3, y - 2.6, y - 1.7, 25.2, 26, {}); fallAt(S, a, a + w, y - 1.9, 25.15, 92, -1, 1.5, a); sprayAt(S, r, 5, a, a + w, y - 72, 21, 24, 9); }
  // the inland end: a second hanging mass, bronze and steel
  body(S, 298, 350, 45, 90, 25, 84, K.DARK, [9, 1, 9, 1]); wallOf(S, 'x', -1, 298, 45, 90, y + 20, y + 84, MIX.bronze, 201, { rag: z => y + 21 + 5 * Math.sin(z * .4) ** 2, d: [0, 6], holes: [[56, 66, y + 34, y + 46], [74, 80, y + 30, y + 36]] }); wallOf(S, 'z', 1, 90, 298, 350, y + 20, y + 84, MIX.steel, 202, { rag: a => y + 23 + 4 * Math.sin(a * .3), d: [0, 4] }); wallOf(S, 'z', -1, 45, 298, 350, y + 20, y + 84, MIX.bronze, 203, { rag: a => y + 22 + 4 * Math.sin(a * .24), d: [0, 9], holes: [[310, 322, y + 34, y + 42]] });
  if (lod < 2) { room(W, { ax: 'x', dir: -1, at: 298 }, 56, 66, y + 34, y + 46, 8, 71); room(W, { ax: 'x', dir: -1, at: 298 }, 74, 80, y + 30, y + 36, 8, 72); room(W, { ax: 'z', dir: -1, at: 45 }, 310, 322, y + 34, y + 42, 8, 73); underside(W, 297, 350, 45, 90, y + 25.4, [.6, 9], [K.RUST, K.DARK, K.PALE], 204, 4.4); }
  for (const [a, z] of [[312, 52], [312, 86], [338, 52], [338, 86]]) W.box(K.PALE, a - 1.1, a + 1.1, y - 1, y + 26, z - .8, z + .8, ALL, 6), S.wall(a - 1.1, a + 1.1, y, y + 20, z - .8, z + .8);
  S.balustrade([[210, 97], [350, 97]], y); ceiling(S, 210, 298, 36);
}
export { boulevard, THREE };
