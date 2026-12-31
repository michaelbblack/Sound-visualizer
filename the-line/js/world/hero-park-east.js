// Park district, the inland half of the terrace (level 3 south, a = 150 to 350): the stepped
// garden that climbs the hanging mass above a market hall, the spring loggia and its broken
// waterfall, the long pool along the canyon side, and the lawn between pool and desert.
import { fallAt, sprayAt, cliff } from './hero-park-water.js';
import { K, ALL, YP, YN, XN, XP, ZP, ZN, facade, underside, room, sheet, noise3 } from './hero-park-geo.js';
import * as MT from './hero-park-mat.js';
import { MIX } from './hero-park-site.js';
import { rng } from '../core/rng.js';

export const Y = 300;
export const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const POOL = { a0: 177.6, a1: 264, z0: 46.6, z1: 60.6, y: 3.1 };
const HALL = { a0: 176, a1: 199, z0: 61.4, z1: 89.4 };       // market hall under the garden, open towards the lawn
export const HALL_LAWN = 199.5;                              // lawn begins here south of the pool
export const LOOKOUT = [268, 80];
/** Lawn height above the deck, a > 190. Level with the pool's coping along the water, falling to the glass. */
export function lawnEast(a, z) {
  const core = Math.max(sm(11.5, 19, Math.abs(a - 280)), sm(62, 72, z)), n = sm(199, 213, a) * sm(349, 336, a) * core;
  const roll = (.42 * Math.sin(a * .13 + z * .09) + .34 * Math.sin(a * .29 - z * .21) + .16 * Math.sin(a * .61 + z * .4)) * sm(61.5, 68, z) * sm(96, 88, z);
  const knoll = 3.7 * (1 - sm(2.6, 15, Math.hypot(a - LOOKOUT[0], (z - LOOKOUT[1]) * 1.15)));
  return n * (3.1 * sm(47, 58, z) * (1 - .62 * sm(74, 90, z)) * sm(97, 90, z) + roll + knoll) + .02;
}

const wall = (S, ax, dir, at, u0, u1, v0, v1, ids, seed, o = {}) => { const big = S.lod > 1; facade(S.W, { ax, dir, at }, { u0, u1, v0, v1, ids, cw: big ? [6, 12] : [2, 4.4], ch: big ? [8, 20] : [3, 11], d: [0, big ? 3 : 2], detail: big ? 0 : S.lod ? .2 : .6, ...o, holes: o.holes ?? [] }, seed); };

/** The garden terraces: [front, z0, z1, top, base], from the hall roof up. */
const TIERS = [
  [197.5, 61.6, 70.5, 10.2, 7.6], [200.4, 70.5, 80.5, 9.2, 7.2], [196, 80.5, 89.6, 11, 7.8],
  [188.5, 61.8, 68, 18.6, 10], [191.5, 68, 77.5, 17.2, 9], [187, 77.5, 90, 20, 10.8],
  [180, 62, 73.5, 26.8, 18.4], [183.2, 73.5, 81.5, 25.4, 17], [178.6, 81.5, 91, 29, 19.8],
  [174.2, 62, 69.5, 35.4, 26.6], [176.8, 69.5, 79.5, 34, 25.2], [173.2, 79.5, 90.6, 37.6, 28.8]];
const TREES = [['olive', 'lime', 'olive'], ['birch', 'ash', 'pine'], ['pine', 'olive', 'birch'], ['birch', 'lime', 'pine']];

export function stepped(S) {
  const W = S.W, lod = S.lod, y = Y, r = rng(352, 9), near = lod < 2;
  TIERS.forEach(([f, z0, z1, t, b], i) => {
    const row = i / 3 | 0, back = 169, ids = row === 0 ? MIX.steel : MIX.mass, hole = near && row > 0 && i % 2 ? [[z0 + 1.5, z1 - 1.8, y + b + 1.2, y + t - 2]] : [];
    W.box({ s: K.BLUE, b: K.SOFFIT, t: K.DECK }, back, f - (hole.length ? 5.4 : .7), y + b, y + t - .5, z0 + .05, z1 - .05, ALL, 40 + i * 9);
    wall(S, 'x', 1, f - .6, z0, z1, y + b, y + t + .35, ids, 300 + i, { holes: hole, d: [0, 1.5], back: hole.length ? 1 : .4 });
    for (const s of [-1, 1]) if (s < 0 ? i % 3 === 0 || TIERS[i - 1][0] < f : i % 3 === 2 || TIERS[i + 1][0] < f) wall(S, 'z', s, s < 0 ? z0 + .1 : z1 - .1, Math.max(back, f - 13), f - .4, y + b, y + t + .3, ids, 330 + i, { d: [0, .7], back: .2 });
    if (hole.length) room(W, { ax: 'x', dir: 1, at: f - .6 }, ...hole[0], 4.4, 350 + i);
    if (!near) { if (lod < 3 && i % 3 !== 1) S.plant(TREES[row][i % 3], f - 3.2, y + t - .5, (z0 + z1) / 2, .85, i); return; }
    // soil behind a kerb, planted as a hedge-row with a tree or two, spilling over the front
    const up = TIERS[i + 3]?.[0] ?? 170, d0 = Math.max(up + .6, f - 8), gy = y + t - .5, n = Math.round((z1 - z0) * (f - d0) * 1.15);
    for (let k = 0; k < n; k++) { const edge = r.chance(.45); S.plant(r.pick(['herb', 'white', 'low', 'herb', 'heath', 'bloom', 'grass']), edge ? f - r.range(.7, 1.7) : r.range(d0, f - 1), gy, r.range(z0 + .4, z1 - .4), r.range(.85, 1.55), r() * 6, r.range(.8, 1.6)); }
    for (let z = z0 + 1; z < z1; z += r.range(1.5, 2.7)) { const q = r(), kind = q < .5 ? 'ivy4' : q < .68 ? 'ivy9' : q < .84 ? 'amber' : 'magenta'; if (r.chance(.86)) S.plant(kind, f + .9, y + t + .3, z, r.range(.7, 1.05), Math.PI / 2, r.range(.45, 1) * (kind === 'ivy9' ? .6 : .85)); }
    const m = row === 0 ? 1 : 2; for (let k = 0; k < m; k++) S.plant(TREES[row][(i + k) % 3], f - r.range(2, 4), gy - .1, z0 + (z1 - z0) * (k + .5 + r.range(-.2, .2)) / m, r.range(.62, .9), r() * 6);
    if (row < 2) S.person(r.pick(['stand', 'walk']), f - 1.8, gy, r.range(z0 + 2, z1 - 2), 1.57 + r.range(-.8, .8));
  });
  // market hall below: timber back wall, counters, long tables, lamps
  const h = HALL; W.box({ t: K.PLAZA, s: K.STONE }, 170, HALL_LAWN, y - .9, y + .03, h.z0 - .1, 97.3, YP | XP, 11);
  W.box({ t: K.STONE, s: K.STONE }, 170, HALL_LAWN + 3, y - 1, y + .1, 96.6, 97.3, ALL, 2);
  if (!near) { W.box(K.GLASS, h.a0, h.a1 - 5, y, y + 8, h.z0, h.z1, XP | ZP, 3); return; }
  const op = W.open; W.open = 0; W.box(K.TIMBER, h.a0 - .5, h.a0, y, y + 8.4, h.z0, h.z1, XP, 14); W.box(K.TIMBER, h.a0, h.a1 - 6, y, y + 8.4, h.z0 - .2, h.z0 + .1, ZP, 15);
  W.box(K.ROOM, h.a0, h.a1 - 4, y + 7.0, y + 7.2, h.z0, h.z1, YN, 5); for (let z = h.z0 + 1.6; z < h.z1; z += 3.2) W.box(K.GLOW, h.a0 + 1, h.a1 - 5, y + 6.9, y + 7, z - .05, z + .05, YN | ZP | ZN);
  for (const z of [65, 71, 77, 83]) { W.box(K.PLAIN, h.a0 + 1, h.a0 + 1.9, y, y + 1.05, z - 2, z + 2, ALL, 4 + (z % 2)); W.box(K.GOLD, h.a0 + .05, h.a0 + .3, y + 2.2, y + 4.2, z - 1.8, z + 1.8, XP, z); for (const a of [182, 188]) { W.box(K.PLAIN, a - .45, a + .45, y + .72, y + .77, z - 2, z + 2, ALL, 1); for (const s of [-1.7, 1.7]) W.box(K.PLAIN, a - .3, a + .3, y, y + .72, z + s - .05, z + s + .05, 51, 0); for (const s of [-1, 1]) W.box(K.PLAIN, a + s * .8 - .16, a + s * .8 + .16, y + .42, y + .46, z - 2, z + 2, ALL, 2); W.box(K.GLOW, a - .16, a + .16, y + 3.4, y + 3.62, z - .16, z + .16); W.box(K.DARK, a - .012, a + .012, y + 3.6, y + 7, z - .012, z + .012, 51); } }
  W.open = op;
  for (const z of [61.9, 68.4, 75, 81.6, 89]) S.box(K.DARK, 194.6, 195.1, y, y + 7.8, z - .25, z + .25, { seed: 6, solid: true });
  for (const [a, z, s] of [[182, 64, -1], [182, 71.6, 1], [188, 70.4, -1], [188, 77.8, 1], [182, 82.4, 1], [188, 83.8, -1]]) S.person('chair', a + s * .8, y, z, -s * 1.57);
  for (const [a, z, w] of [[179.4, 65.6, -1.6], [179.6, 77.4, -1.4], [185, 68, .4], [191.6, 73.4, 1.7], [192.4, 80, -1.2], [197.4, 86.4, .6], [185.4, 92.6, 1.5], [176, 93.4, -1.5]]) S.person(r.pick(['stand', 'walk', 'walk2']), a, y + .03, z, w);
  S.wall(169, h.a0 + 1.9, y, y + 9, h.z0 - .2, h.z1); S.wall(h.a0, h.a1 - 5, y, y + 9, h.z0 - .3, h.z0 + .1);
}

/** Loggia with the spring, the rock face under it and the water coming down in three broken drops. */
export function spring(S) {
  const W = S.W, lod = S.lod, y = Y, r = rng(353, 4), z0 = 45, z1 = 61.7, wet = [49, 57.6];
  S.mesh(cliff(170.1, z0, z1, y - .5, y + 33, lod > 1 ? 2 : lod ? .9 : .36, [[y + 22.6, 2.7], [y + 12.6, 5.2]], wet, noise3, 5), MT.rock, { cast: false });
  W.box({ t: K.DECK, s: K.DARK }, 160, 171.4, y + 31.6, y + 32.8, z0, z1, ALL, 9);
  S.wall(169, 178, y - 1, y + 14, 44.6, 61.6);
  fallAt(S, 50.2, 56.2, y + 32.9, 171.7, 10.2, 1, 1.15, 3, 'x'); fallAt(S, 49.4, 52.4, y + 22.7, 174.9, 9.9, 1, .9, 8, 'x'); fallAt(S, 52.9, 57.3, y + 22.7, 174.7, 9.9, 1, 1.05, 12, 'x'); fallAt(S, 48.8, 54.6, y + 12.7, 177.3, 9.5, 1, .8, 17, 'x'); fallAt(S, 55.2, 57.8, y + 12.7, 177.1, 9.5, 1, 1, 23, 'x');
  if (lod > 1) return;
  const op = W.open; W.open = 120; W.box(K.DARK, 159.6, 160, y + 32, y + 46, z0, z1, XP, 81); W.open = op;
  sprayAt(S, r, 10, 173.4, 175.4, y + 22.6, 49.6, 57, .9); sprayAt(S, r, 12, 176, 178, y + 12.6, 48.8, 57.8, 1.1); sprayAt(S, r, 22, 177.8, 182, y + 3.2, 47.6, 59.4, 2.7);
  for (const [a, z, k, s] of [[165, 47.6, 'pine', .7], [166.4, 59.2, 'birch', .85], [163, 53.4, 'olive', .9]]) S.plant(k, a, y + 32.7, z, s, z);
  for (let i = 0; i < 46; i++) S.plant(r.pick(['reed', 'herb', 'reed', 'low', 'white']), r.range(161, 171), y + 32.7, r.chance(.5) ? r.range(z0, 49.4) : r.range(57, z1), r.range(.9, 1.6), r() * 6);
  // climbers over the rock on both sides of the water, thick and uneven, and ferns on the ledges
  for (let i = 0; i < 30; i++) { const left = r.chance(.45), z = left ? r.range(45.3, 48.6) : r.range(58.4, 61.4), t = r.pick([33, 32.6, 28, 23, 22.6, 17, 13, 12.6]), out = t > 23 ? 171.8 : t > 13 ? 174.4 : 177; S.plant(r.pick(['ivy4', 'ivy9', 'ivy4', 'amber', 'ivy4']), out + r.range(-.3, .4), y + t, z, r.range(.55, 1), Math.PI / 2 + r.range(-.3, .3), r.range(.5, 1)); }
  for (let i = 0; i < 40; i++) { const t = r.chance(.5) ? 22.7 : 12.7, z = r.chance(.5) ? r.range(45.3, 49) : r.range(57.6, 61.2); S.plant(r.pick(['herb', 'low', 'reed', 'heath']), (t > 20 ? 173 : 176) + r.range(-.5, .9), y + t, z, r.range(.7, 1.3), r() * 6); }
}

/** The pool: 86 m of water held level with the lawn, its canyon side a long overflowing wall. */
export function pool(S, a0, a1) {
  const W = S.W, lod = S.lod, y = Y, P = POOL, r = rng(354, a0 | 0), lo = Math.max(P.a0, a0), hi = Math.min(P.a1, a1), top = y + P.y;
  S.mesh(sheet(lo, hi, P.z0, P.z1, lod > 1 ? 14 : 2, () => top - .02, a => [1.5 - .9 * sm(248, 262, a), Math.exp(-Math.max(a - 178.6, 0) / 3.2), 0, 0]), MT.pool, { cast: false, receive: true });
  W.box({ t: K.PAVE, s: K.COURSE }, lo, hi, y - .5, top + .10, P.z1, P.z1 + 1.5, YP | ZN | ZP, 21);                               // broad coping on the lawn side
  if (hi === P.a1) W.box({ t: K.PAVE, s: K.COURSE }, P.a1, P.a1 + 1.6, y - .5, top + .10, P.z0 - .3, P.z1 + 1.5, ALL & ~YN, 23);
  if (lo === P.a0) W.box({ t: K.STONE, s: K.STONE }, P.a0 - 1, P.a0, y - .5, top - .3, P.z0 - .3, P.z1, YP, 22);
  W.box(K.DARK, lo, hi, y - .5, top - .05, P.z0 - .22, P.z0, YP | ZN | ZP, 24);
  for (let a = lo; a < hi - .1; a += 2.9) { const b = Math.min(hi, a + 2.86); W.quad(r.chance(.35) ? K.COURSE : K.STONE, [[a, y, P.z0 - 1.9], [b, y, P.z0 - 1.9], [b, top - .06, P.z0 - .2], [a, top - .06, P.z0 - .2]].reverse(), r.int(0, 255)); }
  fallAt(S, lo, hi, top - .02, P.z0 - .24, 3.0, -1, 1.7, 31); W.box({ t: K.DARK, s: K.STONE }, lo, hi, y - .3, y + .12, P.z0 - 2.4, P.z0 - 1.9, ALL & ~YN, 25);
  S.wall(P.a0 - 1, P.a1 + 1.4, y - 1, top + .72, P.z0 - 2.3, P.z1 + .2);
  if (lod > 1) return;
  for (let i = 0; i < (hi - lo) / 6; i++) S.plant(r.pick(['reed', 'reed', 'herb']), r.range(lo, hi), y + .05, P.z0 - 2.1, r.range(.6, .9), r() * 6);
  for (const [a, z, d, k, w] of [[196, 53, 1.36, 'stand', 1], [203, 56.4, 1.42, 'stand', -2], [204.1, 56.9, 1.38, 'stand', 1.1], [214, 50.6, 1.45, 'walk', 1.5], [226, 57.8, 1.4, 'stand', -1.2], [236.5, 52, 1.44, 'walk2', -1.6], [243.6, 57.4, 1.34, 'stand', 2.6], [244.6, 56.7, 1.4, 'stand', -.6], [252, 51, 1.15, 'stand', .4]]) if (a > lo && a < hi) S.person(k, a, top - d, z, w);
  // loungers and people on the coping
  for (let a = Math.max(lo, 206) + 1; a < hi - 6; a += 7.4) { const z = 63.6, b = top - .02; if (r.chance(.25)) continue; for (const s of [0, 1.5]) { W.box(K.PLAIN, a + s, a + s + .68, b + .30, b + .38, z, z + 1.35, ALL, 3); W.box(K.PLAIN, a + s, a + s + .68, b + .36, b + .74, z + 1.3, z + 1.42, ALL, 3); for (const t of [.12, 1.2]) W.box(K.PLAIN, a + s + .05, a + s + .63, b, b + .3, z + t, z + t + .06, 51, 1); } if (r.chance(.6)) S.person('lounge', a + .34, b + .36, z + .55, Math.PI); }
  for (const [a, w] of [[210.5, 3.1], [211.3, 2.9], [229, 3.3], [247.6, 3], [248.4, 3.4]]) if (a > lo && a < hi) S.person('chair', a, top - .36, P.z1 + .25, w);
}

/** A rug with two or three people sitting on it. */
export function picnic(S, H, a, z, n, yaw, tone) { const y = H(a, z), W = S.F; W.box(K.PLAIN, a - 1, a + 1, y + .03, y + .07, z - .8, z + .8, YP | XN | XP | ZP | ZN, tone); W.box(K.PLAIN, a + .3, a + .62, y + .07, y + .32, z - .16, z + .1, ALL & ~YN, 1); for (let i = 0; i < n; i++) { const t = yaw + i * 2.1; S.person(i % 3 === 1 ? 'lounge' : 'sit', a + Math.sin(t) * .62, y + .06, z + Math.cos(t) * .5, t + Math.PI + .3); } }

/** Pale mass over the boulevard on the canyon side: catches the afternoon sun. */
export function canyonMass(S) {
  const W = S.W, lod = S.lod, y = Y, near = lod < 2;
  [[152, 178, 24, 43.4, 23], [178, 206, 19.5, 43.7, 17.4], [206, 243, 23, 43.2, 20.5]].forEach(([p, q, z0, z1, b], i) => {
    W.box({ s: K.BLUE, b: K.DARK, t: K.DARK }, p + 1.2, q - 1.2, y + b + 1, y + 84, z0 + 1.2, z1 - (near ? 6 : 1), ALL & ~YP, 60 + i);
    const holes = near ? [[p + 6, p + 15, y + b + 5, y + b + 12], [p + 15.5, p + 22, y + b + 19, y + b + 25]] : [];
    wall(S, 'z', 1, z1, p, q, y + b - 2, y + 84, MIX.pale, 400 + i, { holes, d: [0, 2.6], ch: [4, 15], rag: a => y + b + 2 * Math.sin(a * .5 + i), back: 1.2 });
    wall(S, 'z', -1, z0, p, q, y + b - 2, y + 84, MIX.steel, 410 + i, { d: [0, 3.4], ch: [5, 17], rag: a => y + b + 3 * Math.sin(a * .4 + i) });
    wall(S, 'x', 1, q - .4, z0, z1, y + b - 1, y + 84, MIX.pale, 420 + i, { d: [0, 3], ch: [4, 15], rag: z => y + b + 2 * Math.sin(z * .6) });
    if (i === 0) wall(S, 'x', -1, p, z0, z1, y + b, y + 84, MIX.steel, 431, {});
    if (near) { for (const h of holes) room(W, { ax: 'z', dir: 1, at: z1 }, ...h, 5, 440 + i); underside(W, p, q, z0, z1, y + b + 1.6, [.2, Math.min(4, b - 14)], [K.PALE, K.BLUE, K.DARK], 450 + i, 3.4);
      const r = rng(460 + i, 2); for (let a = p + 1; a < q - 1; a += r.range(2, 3.4)) if (r.chance(.6)) S.plant(r.pick(['ivy4', 'ivy9', 'magenta']), a, y + b + 13.4 + (a > p + 15 ? 12 : 0) + r.range(-1, 1), z1 + 1.5, r.range(.6, .9), 0, r.range(.4, .8)); }
  });
}

/** Steel front of the lift core and the climbers on it. */
export function coreFront(S) {
  const W = S.W, y = Y, r = rng(355, 6); W.box(K.CONCRETE, 270, 290, y, y + 84, 63.4, 65, ALL, 3); S.wall(269.6, 290.4, y, y + 12, 62.4, 65.6);
  wall(S, 'z', 1, 65, 269.6, 290.4, y, y + 84, MIX.mass, 470, { d: [0, 2.4], ch: [4, 16] }); wall(S, 'x', -1, 270, 62.2, 65, y, y + 84, MIX.mass, 471, { d: [0, .5] }); wall(S, 'x', 1, 290, 62.2, 65, y, y + 84, MIX.mass, 472, { d: [0, .5] });
  if (S.lod > 1) return; for (let i = 0; i < 16; i++) S.plant(r.pick(['ivy9', 'amber', 'ivy4', 'ivy9']), r.range(270, 290), y + r.range(8, 40), 67.4, r.range(.7, 1.1), 0);
}
export { underside, room, XN, ZN };
