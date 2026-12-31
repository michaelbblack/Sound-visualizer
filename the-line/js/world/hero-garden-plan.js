// Layout of the garden district, bays 24-26, in absolute X. The set piece is the
// terrace park at y = 416 in bays 25-26: a lawn under one long folded bronze hull on the
// south side, balcony frames on the north, a belvedere facing the hull, a cranked
// planted bridge between them, and the 500 m waterfall off to one side of the canyon.
import { F, vec, noise, EDGE, FACE } from './hero-garden-parts.js';
import { BAY } from '../config.js';
const { sub, add } = vec;

export const FALL = { X: 3478, z: -7, w: 9 };
const PARK_Y = 416, lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- the park ---------- */
// northern lip of the lawn, west to east; the lawn runs from it to z = 62
const LIP = [[3530, 27], [3541, 20], [3553, 9.5], [3568, 12.5], [3583, 2.5], [3601, 5.5], [3614, -7], [3628.5, -7]];
const PARK = [...LIP, [3628.5, 62], [3530, 62]];
const MOUND = [[3558, 35], [3558, 62], [3534, 62], [3534, 42]];
const KNOLLS = [[3617, 38, 2.6, 150], [3567, 25, 1.3, 60], [3592, 47, 1.6, 110]];
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export const PATHS = [[[3628, 14], [3616, 17.5], [3604, 17], [3592, 12.5], [3583, 9], [3576, 9.6]], [[3604, 17], [3598, 27], [3586, 31.5], [3573, 29], [3562, 19.5], [3551, 21], [3541, 28], [3533, 36]]];
const segD1 = (P, x, z) => { let d = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; };
const segD = (x, z) => Math.min(segD1(PATHS[0], x, z), segD1(PATHS[1], x, z));
export function parkY(x, z) {
  let k = 0; for (const [a, b, h, q] of KNOLLS) k += h * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / q);
  const roll = (noise(x * .07 + 3, z * .07) - .5) * 1.5 * clamp((segD(x, z) - 1.5) / 6, 0, 1) * clamp((62 - z) / 10, 0, 1);
  return PARK_Y + k + roll + .1;
}
const inPark = (x, z) => inside(PARK, x, z) && !inside(MOUND, x, z);

/* ---------- bridges: polylines walked by extraGround ---------- */
export const BRIDGES = [
  { bay: 25, w: 5, pts: [[3576, 416.15, 9.5], [3567, 418.7, -5], [3553, 420.6, -12.5], [3549, 420.6, -28]], kind: 'mixed', finish: F.CONCRETE },
  { bay: 25, w: 4, pts: [[3446, 400, 26], [3438, 400, 8], [3452, 400, -8], [3444, 400, -26]], kind: 'fire' },
  { bay: 24, w: 6, pts: [[3322, 400, 26], [3334, 400, 4], [3326, 400, -26]], kind: 'mixed' },
  { bay: 26, w: 5, pts: [[3664, 400, 26], [3672, 400, 6], [3660, 400, -10], [3668, 400, -26]], kind: 'mixed' },
  { bay: 26, w: 6, pts: [[3600, 300, 26], [3588, 300, 6], [3598, 300, -8], [3584, 300, -26]], kind: 'mixed' },
  { bay: 25, w: 5, pts: [[3528, 300, 26], [3520, 300, 0], [3530, 300, -26]], kind: 'fire' },
  { bay: 24, w: 7, pts: [[3390, 300, 26], [3400, 300, 2], [3388, 300, -26]], kind: 'mixed' },
  { bay: 26, w: 5, pts: [[3672, 200, 26], [3662, 200, 0], [3674, 200, -26]], kind: 'mixed' },
  { bay: 25, w: 6, pts: [[3540, 200, 26], [3552, 200, 4], [3538, 200, -26]], kind: 'mixed' },
  { bay: 24, w: 5, pts: [[3410, 200, 26], [3402, 200, 4], [3414, 200, -10], [3406, 200, -26]], kind: 'fire' },
  { bay: 26, w: 6, pts: [[3682, 100, 26], [3676, 100, -26]], kind: 'mixed' },
  { bay: 25, w: 7, pts: [[3528, 100, 26], [3522, 100, 0], [3530, 100, -26]], kind: 'mixed', long: true },
  { bay: 25, w: 5, pts: [[3438, 100, 26], [3446, 100, 0], [3440, 100, -26]], kind: 'fire', long: true },
  { bay: 24, w: 7, pts: [[3330, 100, 26], [3322, 100, 2], [3332, 100, -26]], kind: 'mixed', long: true },
  // planted links between the lower galleries, over the forest
  { bay: 25, w: 5, pts: [[3520, 62, 30], [3516, 62, -30]], kind: 'mixed', long: true, link: true },
  { bay: 24, w: 5, pts: [[3420, 74, 30], [3414, 74, -30]], kind: 'mixed', long: true, link: true },
  { bay: 24, w: 4, pts: [[3318, 58, 30], [3322, 58, -30]], kind: 'fire', long: true, link: true },
];
const ROOF_BRIDGES = [{ X: FALL.X, w: 5 }, { X: 3680, w: 4 }, { X: 3318, w: 4 }];

/** floor heights that are not rectangles; same contract as chunks.extraGround */
export function ground(X, z, ymax) {
  if (X < 3288 || X > 3712 || z < -64 || z > 64) return null; let best = null; const take = h => { if (h <= ymax && (best === null || h > best)) best = h; };
  if (ymax > 414 && ymax < 433 && inPark(X, z)) take(parkY(X, z));
  for (const b of BRIDGES) { const P = b.pts; if (ymax < Math.min(P[0][1], P[P.length - 1][1]) - .1) continue;
    for (let i = 0; i + 1 < P.length; i++) { const [ax, ay, az] = P[i], [bx, by, bz] = P[i + 1], ux = bx - ax, uz = bz - az, L = ux * ux + uz * uz, t0 = ((X - ax) * ux + (z - az) * uz) / L, l = Math.sqrt(L); if (t0 < -1.2 / l || t0 > 1 + 1.2 / l) continue; const t = clamp(t0, 0, 1); if (Math.hypot(X - ax - ux * t, z - az - uz * t) < b.w / 2 - .15) take(ay + (by - ay) * t); } }
  return best;
}
export function solidAt(X, y, z, r, h) { return y + h > 416 && y < 424 && X > 3533 && X < 3559 && inside(MOUND, X, z); }

/* ---------- decks, streets and backing masses shared by every level ---------- */
function decks(S) {
  const { w, r, lod, X0, X1, core } = S;
  for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const y = k * 100, Z = z => s * z, gaps = k < 5 ? BRIDGES.filter(b => !b.link && b.pts[0][1] === y).map(b => [s > 0 ? b.pts[0][0] : b.pts[b.pts.length - 1][0], b.w / 2 + 1.4]) : ROOF_BRIDGES.map(b => [b.X, b.w / 2 + .3]);
    w.box(X0, X1, y - 1.2, y, Z(EDGE), Z(97.5), F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, skip: 'xX' }); w.box(X0, X1, y - 16, y - 14.7, Z(EDGE + .4), Z(97.5), F.CONCRETE, { under: k === 5 ? F.SOFFIT : F.SOFFIT, skip: 'xX' });
    w.quad([X0, y - 14.7, Z(31)], [X1, y - 14.7, Z(31)], [X1, y - 1.2, Z(31)], [X0, y - 1.2, Z(31)], F.ROOM, { seed: k * 3 + s, uv: [0, y - 14.7, 0], u: [1, 0, 0] });
    S.floor(X0, X1, Z(EDGE + .35), Z(FACE + 2), y);
    if (lod > 2) continue;
    // open truss: the sideways-lift lane shows between the chords
    for (let x = X0; x < X1 - 1; x += 10) { const a = [x, y - 14.9, Z(EDGE + .5)], b = [x + 5, y - 2.4, Z(EDGE + .3)], c = [x + 10, y - 14.9, Z(EDGE + .5)]; w.beam(a, b, .5, .7, F.BRONZE, { open: true }); w.beam(b, c, .5, .7, F.BRONZE, { open: true }); }
    w.box(X0, X1, y - 2.9, y + .15, Z(EDGE - .35), Z(EDGE + .05), F.CONCRETE, { skip: 'xX', seed: 3 }); w.box(X0, X1, y - 15.9, y - 14.4, Z(EDGE), Z(EDGE + .5), F.BRONZE, { skip: 'xX' });
    if (lod < 2) { let a = X0; const seg = (p, q) => { if (q - p < 1) return; if (!lod) S.rail([p, y, Z(EDGE + .15)], [q, y, Z(EDGE + .15)]); S.trail([p, y, Z(EDGE - .35)], [q, y, Z(EDGE - .35)], [0, 0, -s], { long: true, gap: .44, s: 1.1 }); }; for (const [c, h] of gaps.filter(g => g[0] > X0 - 9 && g[0] < X1 + 9).sort((p, q) => p[0] - q[0])) { seg(a, Math.min(X1, c - h)); a = Math.max(a, c + h); } seg(a, X1); }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
    const y = k * 100, Z = z => s * z, hall = k === 4;
    const mass = (a, b, d0, d1, y0 = y, y1 = y + 84) => { w.box(a, b, y0, y1, Z(d0), Z(d1), F.CONCRETE, { front: F.ROOM, seed: 7 + k, u: [1, 0, 0], skip: 'yY' }); if (y0 < y + 2) S.block(a, b, y0, y1, Z(d0), Z(d1)); };
    for (const [a, b] of [[X0, core - 9.3], [core + 9.3, X1]]) if (!(hall && a < 3629 && b > 3511)) mass(a, b, FACE + 2, 90);
    mass(core - 9.3, core + 9.3, 62.5, 90);
    // shopfront canopies, lamps and piers along the street
    if (lod < 2) for (const [a, b] of [[X0, core - 11], [core + 11, X1]]) if (!(hall && a < 3629 && b > 3511)) {
      w.box(a, b, y + 4.4, y + 4.9, Z(FACE), Z(FACE + 2), F.BRONZE, { skip: 'xX' }); w.box(a + .5, b - .5, y + 4.32, y + 4.39, Z(FACE + .3), Z(FACE + .6), F.LAMP, { skip: 'xXzZY' });
      for (let x = a + 3; x < b; x += 9.5) w.box(x, x + 1.1, y, y + 14.2, Z(FACE + .2), Z(FACE + 2), F.CONCRETE, { skip: 'yY', seed: x | 0 }), w.box(x - .12, x + 1.22, y, y + .55, Z(FACE + .06), Z(FACE + 1), F.ROCK, { seed: 3 }), w.box(x - .05, x + 1.15, y + 4.95, y + 5.15, Z(FACE + .1), Z(FACE + 1), F.BRONZE, {});
      S.trail([a, y + 4.9, Z(FACE)], [b, y + 4.9, Z(FACE)], [0, 0, -s], { gap: .4 });
      if (k) { for (let x = a + r.range(4, 9); x < b - 6; x += r.range(14, 22)) { const L = r.range(4, 8), clear = BRIDGES.every(q => q.pts[0][1] !== y || Math.abs(x + L / 2 - (s > 0 ? q.pts[0][0] : q.pts[q.pts.length - 1][0])) > L / 2 + 4.5) && !(k === 4 && s > 0 && x > 3515 && x < 3629); if (!clear) continue; w.box(x, x + L, y, y + .55, Z(33), Z(35.4), F.CONCRETE, { top: F.SOIL }); S.block(x, x + L, y, y + .55, Z(33), Z(35.4)); S.hedge([x + .5, y + .5, Z(34.3)], [x + L - .5, y + .5, Z(34.3)], 1.7, 'mixed', { s: 1 }); S.plant(r.pick(['small', 'maple', 'small2']), x + L / 2, y + .5, Z(35), .72, r.pick(['leaf', 'red', 'amber', 'deep'])); } }
    }
    if (lod > 1) continue;
  }
}

/** generic upper façades for one side of one level, clear of the core */
function facades(S, k, s, kind, skip = []) {
  const { X0, X1, core, r } = S, y = k * 100, y0 = y + 14.6, y1 = y + 84;
  for (const [a, b] of [[X0 + .2, core - 11.2], [core + 11.2, X1 - .2]]) {
    if (skip.some(([p, q]) => a < q - 1 && b > p + 1)) continue; const t = kind === 'mix' ? r.pick(['frames', 'wedges', 'ivy']) : kind;
    if (t === 'wedges') S.wedges(s, a, b, y0, y1, { phase: r.int(0, 1), near: r.range(14, 19), ...(k === 4 ? { cell: 19, cellY: 17, near: 13, styles: ['pale', 'pale', 'louvre', 'lit', 'perf', 'pale', 'bronze', 'ivy'] } : {}) });
    else if (t === 'frames') { const base = r.range(33, 38), ph = r() * 9; S.frames(s, a, b, y0, y1, (j, x) => base - j * .9 - 9 * noise(x * .035 + ph, j * .28), { kind: r.pick(['mixed', 'dark', 'fire']), void: .14, ...(k < 2 ? { green: .8, lush: 1.4 } : {}) }); }
    else cliff(S, k, s, a, b, y0, y1);
  }
}

/**
 * Planted cliff: rows of concrete ledges that step in and out, broken into short lengths.
 * Each length is an ivied wall, a deep dark recess with a garden in it, a lit loggia or
 * bare board-marked concrete, so the leaves lie in drifts with the building showing between.
 */
function cliff(S, k, s, a, b, y0, y1) {
  const { w, r, lod } = S, Z = z => s * z, N = [0, 0, -s], up = lod > 1;
  for (let h = y0, row = 0; h < y1 - 4; row++) {
    const H = y1 - h < 17 ? y1 - h : r.range(7.5, 12.5), t = h + H;
    for (let x = a; x < b - 2;) {
      let L = r.range(9, 23); if (b - x - L < 7) L = b - x; const xa = x, xb = x + L; x += L;
      const z = clamp(32 + 13 * (noise(xa * .045 + s * 9, h * .06) - .5) + r.range(-2.6, 2.6), 23.5, 38.5), type = r(), seed = r.int(0, 40), f = h + 1.1, planted = noise(xa * .03 + 7, h * .035 + s) > .27;
      w.box(xa, xb, h, f, Z(z - 1.5), Z(47), F.CONCRETE, { top: type < .5 ? F.SOIL : F.TIMBER, under: F.SOFFIT, seed }); for (const e of [xa, xb]) w.quad([e, f, Z(z)], [e, f, Z(47)], [e, t, Z(47)], [e, t, Z(z)], F.CONCRETE, { seed: seed + .1 });
      if (type < .52) {                                                             // wall with drifts of ivy
        const lean = r.range(-1.6, 1.2); S.ivy([[xa, f, Z(z)], [xb, f, Z(z)], [xb, t, Z(z + lean)], [xa, t, Z(z + lean)]], { cover: planted ? r.range(.72, .97) : r.range(.35, .65), seed: 3 + s });
        if (planted) S.hedge([xa + .8, f, Z(z - .7)], [xb - .8, f, Z(z - .7)], 1.1, r.chance(.12) ? 'fire' : r.chance(.6) ? 'dark' : 'mixed', { s: 1.25, bare: .3 });
      } else if (type < .80) {                                                      // deep recess with a garden in front of a room
        const d = r.range(5, 8); w.quad([xa, f, Z(Math.min(46, z + d))], [xb, f, Z(Math.min(46, z + d))], [xb, t, Z(Math.min(46, z + d))], [xa, t, Z(Math.min(46, z + d))], F.ROOM, { seed, uv: [0, f, 0], u: [1, 0, 0] });
        w.box(xa, xb, f, f + .75, Z(z - 1.5), Z(z - 1.3), F.CONCRETE, { seed }); if (!up) for (let q = xa + r.range(3, 6); q < xb - 2; q += r.range(5, 8)) w.box(q, q + .5, f, t, Z(z + .4), Z(z + 1.1), F.CONCRETE, { skip: 'yY', seed });
        S.hedge([xa + .8, f, Z(z - .3)], [xb - .8, f, Z(z - .3)], 1.5, r.chance(.15) ? 'pale' : 'dark', { s: 1.35, bare: .25 }); if (r.chance(.6)) S.plant(r.pick(['small', 'small2', 'maple']), lerp(xa, xb, r.range(.25, .75)), f, Z(z + 1), Math.min(1.1, H / 8) * r.range(.75, 1), noise(xa * .03, h * .03 + 5) > .62 ? 'red' : r.pick(['leaf', 'olive', 'deep', 'sage']));
      } else if (type < .93) {                                                       // loggia: a concrete frame pushed out, room lit behind
        const o = r.range(1.5, 4); w.box(xa + .4, xb - .4, f, f + .45, Z(z - o), Z(47), F.CONCRETE, { under: F.SOFFIT, top: F.TIMBER, seed }); w.box(xa + .4, xb - .4, t - .8, t - .3, Z(z - o), Z(47), F.CONCRETE, { under: F.TIMBER, seed }); for (const e of [xa + .4, xb - .95]) w.box(e, e + .55, f + .45, t - .8, Z(z - o), Z(47), F.CONCRETE, { skip: 'yY', seed });
        w.quad([xa + .9, f + .45, Z(z + 2.6)], [xb - .9, f + .45, Z(z + 2.6)], [xb - .9, t - .8, Z(z + 2.6)], [xa + .9, t - .8, Z(z + 2.6)], F.ROOM, { seed, uv: [0, f, 0], u: [1, 0, 0] }); if (!lod) S.rail([xa + 1, f + .45, Z(z - o + .2)], [xb - 1, f + .45, Z(z - o + .2)], 2.6); if (r.chance(.5)) S.trail([xa + .5, f + .45, Z(z - o)], [xb - .5, f + .45, Z(z - o)], N, { gap: .45, long: true });
      } else {                                                                      // bare wall with fins and a tall slot of light
        w.quad([xa, f, Z(z)], [xb, f, Z(z)], [xb, t, Z(z)], [xa, t, Z(z)], F.CONCRETE, { seed: seed + .1 }); for (let q = xa + 1.2; q < xb - 1; q += 2.4) w.box(q, q + .35, f, t, Z(z - .9), Z(z), F.CONCRETE, { skip: 'yY', seed });
      }
      if (planted && r.chance(.85)) S.trail([xa + .3, f, Z(z - 1.5)], [xb - .3, f, Z(z - 1.5)], N, { long: true, gap: .22, s: 1.2 });
    }
    h += H;
  }
}

/* ---------- south side over the park: one folded hull with a zigzag keel ---------- */
const KEEL = [[3512, 428, 32], [3531, 434, 17.5], [3551, 428.5, 28], [3573, 439, 14.5], [3597, 431, 29], [3628, 444, 17]];
const RIDGE = [[3512, 474, 24], [3528, 462, 14], [3553, 472, 25], [3578, 460, 13.2], [3602, 473, 24], [3628, 465, 14.5]];
const HEEL = [[3512, 441, 62], [3531, 447, 62], [3551, 452, 62], [3573, 447, 62], [3597, 446, 62], [3628, 455, 62]];
function hull(S) {
  const { w } = S, B = F.BRONZE, below = [3570, 380, 20], front = [3570, 430, -60], face = (a, b, c, style, o = {}) => S.facet([a, b, c], style, front, o), soffit = (a, b, c, style, o = {}) => S.facet([a, b, c], style, below, o);
  // canyon face: two triangles to a bay, folded in and out by up to 14 m
  const UP = [['bronze', 'pale'], ['louvre', 'bronze'], ['bronze', 'ivy'], ['pale', 'perf'], ['bronze', 'louvre']], DOWN = [['perf', 'bronze'], ['lit', 'perf'], ['perf', 'louvre'], ['louvre', 'lit'], ['perf', 'bronze']];
  for (let i = 0; i < 5; i++) {
    const k0 = KEEL[i], k1 = KEEL[i + 1], t0 = RIDGE[i], t1 = RIDGE[i + 1], h0 = HEEL[i], h1 = HEEL[i + 1], pale = i === 1 || i === 4 ? F.PALE : B, o = j => ({ seed: i * 3 + j + (j ? .8 : .1), metal: j ? B : pale, rim: 1, proud: .5, dir: sub(t1, k0), pitch: 1.05, depth: .7, cover: .72 });
    if (i % 2) { face(k0, k1, t1, UP[i][0], o(0)); face(k0, t1, t0, UP[i][1], o(1)); } else { face(k0, k1, t0, UP[i][0], o(0)); face(k1, t1, t0, UP[i][1], o(1)); }
    if (i % 2) { soffit(k0, k1, h0, DOWN[i][0], { ...o(1), dir: sub(k1, k0), rim: 1.2 }); soffit(k1, h1, h0, DOWN[i][1], { ...o(0), dir: sub(h1, h0), pitch: 1.5 }); } else { soffit(k0, k1, h1, DOWN[i][0], { ...o(1), dir: sub(k1, k0), rim: 1.2 }); soffit(k0, h1, h0, DOWN[i][1], { ...o(0), dir: sub(h1, h0), pitch: 1.5 }); }
    const u0 = [t0[0], 484, 21 + (i % 2) * 5], u1 = [t1[0], 484, 21 + ((i + 1) % 2) * 5]; face(t0, t1, u1, i % 2 ? 'louvre' : 'pale', { seed: 20 + i, metal: F.PALE, dir: [1, 0, 0], pitch: 1.1 }); face(t0, u1, u0, i % 2 ? 'steel' : 'louvre', { seed: 25 + i, metal: B, dir: [1, 0, 0], pitch: 1.1 });
    w.beam(k0, k1, 1.5, 1.1, F.GLEAM, { seed: 2 + i, up: [0, .5, -1] }); w.beam(t0, t1, .7, .6, F.GLEAM, { seed: 7 + i, up: [0, .4, -1] }); if (i) w.beam(k0, t0, .8, .6, F.GLEAM, { seed: 5 + i, up: [0, .3, -1] });
  }
  for (const [K, T, H] of [[KEEL[0], RIDGE[0], HEEL[0]], [KEEL[5], RIDGE[5], HEEL[5]]]) { w.poly([K, T, [T[0], 484, 24], [T[0], 484, 62], H], F.BRONZE, { seed: 5.8 }); }
  // daylight wall towards the desert, with deep slats
  const X0 = 3511.5, X1 = 3628.5; w.quad([X0, 414.4, 92], [X1, 414.4, 92], [X1, 484, 92], [X0, 484, 92], F.SCRIM, { seed: 2 });
  if (S.lod < 2) for (let y = 418; y < 460; y += 2.1) w.box(X0, X1, y, y + .35, 88, 90.5, F.BRONZE, { skip: 'xX', seed: 1 });
  for (let x = X0 + 6; x < X1; x += 22) w.beam([x, 416, 66], [x + 5, 452, 72], 1.4, 2.2, F.CONCRETE, { seed: x | 0 });
  w.quad([X0, 416, 62], [X1, 416, 62], [X1, 416, 92], [X0, 416, 92], F.PAVE); w.box(X0, X0 + .8, 400, 484, 46, 97, F.CONCRETE); w.box(X1 - .1, X1 + .8, 400, 484, 46, 97, F.CONCRETE);
  // street level below the park
  w.box(X0, X1, 400, 414.4, 58, 60, F.CONCRETE, { front: F.ROOM, seed: 9, u: [1, 0, 0] }); S.block(X0, X1, 400, 414, 58, 60); S.floor(X0, X1, 44, 58, 400); S.floor(X0, X1, 62, 88, 416.1);
}

function park(S) {
  const { w, r, lod } = S; for (let i = 0; i + 1 < LIP.length; i++) { const [a, c] = LIP[i], [b, d] = LIP[i + 1]; w.quad([a, 414.4, c], [b, 414.4, d], [b, 414.4, 62], [a, 414.4, 62], F.SOFFIT, { seed: 6 }); w.quad([a, 414.4, c], [b, 414.4, d], [b, 417, d], [a, 417, c], F.CONCRETE, { seed: i, u: [b - a, 0, d - c] }); }
  // lawn as a height field
  const st = lod ? 4 : 1.25, cells = []; for (let x = 3529; x < 3629; x += st) for (let z = -9; z < 62; z += st) { const mx = x + st / 2, mz = z + st / 2; if (inPark(mx, mz)) cells.push([x, z]); }
  const nrm = (x, z) => vec.unit([parkY(x - .5, z) - parkY(x + .5, z), 1, parkY(x, z - .5) - parkY(x, z + .5)]);
  for (const [x, z] of cells) { const c = [[x, z + st], [x + st, z + st], [x + st, z], [x, z]], b = w.n; for (const [a, d] of c) { const q = nrm(a, d); w.P.push(a - w.ox, parkY(a, d), d); w.N.push(...q); w.D.push(a - 3500, d, 9, 9, 9, 9, F.LAWN, 0); w.n++; } w.I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  // path: pale slabs set in the grass
  const hw = 1.6; for (const PATH of PATHS) for (let i = 0; i + 1 < PATH.length; i++) { const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1], L = Math.hypot(bx - ax, bz - az), m = Math.ceil(L / 2.2), dir = j => { const a = PATH[Math.max(0, j - 1)], b = PATH[Math.min(PATH.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l * hw, (b[0] - a[0]) / l * hw]; }, n0 = dir(i), n1 = dir(i + 1);
    for (let k = 0; k < m; k++) { const f = t => { const x = lerp(ax, bx, t), z = lerp(az, bz, t), nx = lerp(n0[0], n1[0], t), nz = lerp(n0[1], n1[1], t); return [[x - nx, z - nz], [x + nx, z + nz]].map(([a, b]) => [a, parkY(a, b) + .055, b]); }, [p, q] = f(k / m), [u, v] = f((k + .965) / m); w.quad(p, q, v, u, F.PAVE, { seed: 4 + i }); } }
  // hedge terrace: stone block draped in ivy, dark trees on top
  const M = MOUND.map(([x, z]) => [x, 0, z]), at = (i, y, t = 0) => [M[i][0], y, M[i][2]]; const top2 = 424.2;
  w.poly(M.map(p => [p[0], top2, p[2]]), F.LAWN, {}); for (const [i, j, c] of [[1, 0, .95], [0, 3, .85], [3, 2, .7]]) S.ivy([at(i, 415.8), at(j, 415.8), at(j, top2), at(i, top2)], { cover: c, red: .04, seed: 3 + i });
  if (lod < 2) {
    S.hedge([3556.6, 424.1, 36.5], [3556.6, 424.1, 60], 2.4, 'dark', { s: 1.5, h: 1.1 }); S.hedge([3555, 424.1, 37.5], [3536, 424.1, 43], 2.4, 'mixed', { s: 1.4 }); S.trail([3558, 424.2, 36], [3558, 424.2, 60], [1, 0, 0], { gap: .2, s: 1.2 }); S.trail([3557, 424.2, 35.3], [3535, 424.2, 41.7], [-.28, 0, -.96], { gap: .2, s: 1.2 });
    for (const [x, z, k, s, t] of [[3553, 41, 'maple', .75, 'red'], [3548, 45, 'maple', .65, 'amber'], [3542, 48, 'small', .9, 'deep'], [3549, 53, 'small2', 1, 'deep']]) S.plant(k, x, 424.1, z, s, t);
    // specimen trees of the lawn, kept under the hull
    for (const [x, z, k, s, t] of [[3611, 27, 'oak', .72, 'leaf'], [3621, 32, 'oak2', .70, 'olive'], [3595, 36, 'oak2', .86, 'leaf'], [3580, 20, 'maple', 1.3, 'red'], [3585, 41, 'oak', .78, 'deep'], [3567, 39, 'small', 1.35, 'olive'], [3559, 26, 'oak', .70, 'leaf'], [3575, 35, 'oak2', .74, 'olive'], [3549, 31, 'small2', 1.1, 'leaf'], [3601, 13, 'small', .95, 'lime'], [3593, 7, 'maple', .8, 'amber'], [3553, 16, 'small2', .85, 'lime'], [3541, 24, 'maple', .8, 'red'], [3588, 26, 'small', 1.1, 'sage'], [3604, 47, 'oak', .8, 'deep'], [3617, 52, 'oak2', .85, 'deep'], [3572, 50, 'oak2', .8, 'deep'], [3545, 31.5, 'small2', .8, 'lime'], [3622, 5, 'small', 1.0, 'leaf'], [3612, 1, 'maple', .8, 'amber'], [3590, 25, 'small2', .9, 'lime'], [3536, 31, 'small', .7, 'olive'], [3563, 14.6, 'small', .62, 'lime']]) S.plant(k, x, parkY(x, z), z, s, t, { vary: .08 });
    const clump = (x, z, m, rad, kinds, s) => { for (let i = 0; i < m; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * .8; if (!inPark(px, pz) || segD(px, pz) < 2.4) continue; S.plant(r.pick(['bush', 'bush', 'bush2', 'feather', 'strap']), px, parkY(px, pz) - .2, pz, s * r.range(.55, 1.3), r.pick(kinds), { h: r.range(.85, 1.3) }); } };
    for (const [x, z, m, rad, kinds, s] of [[3597, 8, 13, 4, ['deep', 'leaf', 'sage'], 1.3], [3611, 3, 14, 5, ['sage', 'olive', 'leaf'], 1.3], [3588, 5.5, 10, 3, ['lime', 'leaf', 'olive'], 1.2], [3569, 16, 12, 3.6, ['leaf', 'lime', 'sage'], 1.2], [3556, 14, 12, 4, ['olive', 'sage', 'deep'], 1.3], [3595, 21, 9, 3, ['deep', 'olive'], 1.3], [3580, 36, 15, 5, ['deep', 'ivyDark'], 1.5], [3606, 24, 9, 3, ['sage', 'leaf'], 1.1], [3562, 43, 16, 5, ['deep', 'ivyDark'], 1.5], [3614, 44, 18, 8, ['deep', 'olive'], 1.5], [3543, 25, 9, 3, ['lime', 'leaf'], 1.2], [3591, 52, 14, 6, ['deep'], 1.6]]) clump(x, z, m, rad, kinds, s);
    // planted lip of the terrace, open where the bridge leaves it
    for (let i = 0; i + 1 < LIP.length; i++) { const [ax, az] = LIP[i], [bx, bz] = LIP[i + 1], l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = -(bx - ax) / l, at = t => [lerp(ax, bx, t), lerp(az, bz, t)], open = Math.abs((ax + bx) / 2 - 3575.5) < 1; for (const [p, q] of open ? [[0, .22], [.86, 1]] : [[0, 1]]) { const [x0, z0] = at(p), [x1, z1] = at(q); S.hedge([x0 - nx, 416.1, z0 - nz], [x1 - nx, 416.1, z1 - nz], 1.1, i % 3 ? 'mixed' : 'pale', { s: .8, bare: .2 }); S.trail([x0, 417, z0], [x1, 417, z1], [nx, 0, nz], { gap: .12, long: true }); } }
    if (!lod) for (const [x, z] of cells) { const d = segD(x + .6, z + .6); if (d < 1.9) continue; for (let i = 0; i < 2; i++) { const px = x + r() * st, pz = z + r() * st; if (r.chance(.85)) S.plant('grass', px, parkY(px, pz) - .02, pz, r.range(.42, .8), r.pick(['turf', 'turf', 'turf', 'olive']), { h: r.range(.18, .42), vary: .3 }); } if (r.chance(.05)) S.plant('litter', x, parkY(x, z), z, r.range(.25, .5), r.pick(['amber', 'red', 'gold'])); }
  }
  // benches and low path lights
  if (lod < 2) for (const [x, z] of [[3608, 14], [3590, 34], [3568, 26.5]]) { const y = parkY(x, z); w.box(x - 1.1, x + 1.1, y + .36, y + .46, z - .24, z + .24, F.CONCRETE); w.box(x - .9, x + .9, y - .1, y + .36, z - .14, z + .14, F.CONCRETE); }
  S.stair(3625, 400, 3593, 416.1, 47, 51); for (const [x, z, a] of [[3613, 17.4, 3], [3588.4, 11, 3.5], [3587.6, 11.7, 3.5], [3596, 28, 2.5], [3581, 30.6, .2], [3566, 22.5, .8], [3565.2, 23, 4], [3566.2, 23.6, 5.4], [3549, 21.8, 2.6]]) S.folk.push([x, parkY(x, z) + .05, z, a]);
  for (const [x, z, a] of [[3601, 9.5, 1], [3602, 10.3, 4], [3576, 24, 2], [3577.1, 24.6, 5]]) S.folk.push([x, parkY(x, z), z, a]);
}

/* ---------- north side: frames, planted ledge, the hall below ---------- */
const LEDGE = 420.6, LE = 3592, GAP = [3544.6, 3553.4];
export const BELVEDERE = { x0: 3591.5, x1: 3605, z0: -27.6, z1: -15.5, y: LEDGE };
function framesAndHall(S) {
  const { w, r, lod } = S, x0 = 3511.4, x1 = 3628.6;
  // the great beam that carries the frames
  w.box(x0, x1, 431, 434.6, -23.6, -46, F.CONCRETE, { under: F.SOFFIT, seed: 2.1, u: [1, 0, 0], skip: 'Y' }); w.box(x0, x1, 431, 432, -46, -90, F.CONCRETE, { under: F.SOFFIT, seed: 3 }); w.box(x0, x1, 434.6, 484, -47, -90, F.CONCRETE, { front: F.ROOM, seed: 3, u: [1, 0, 0], skip: 'yY' });
  S.frames(-1, 3533, x1, 434.8, 484, (k, x) => 25.5 - k * 1.25 - 5 * noise(x * .06 + k * 1.7, k * .9), { len: [15, 34], kind: 'mixed', fire: .3, green: .62, lush: 1.35, void: .07, rowH: 7 });
  S.frames(-1, x0, 3532.6, 434.8, 484, (k, x) => 21 - k * .5 - 3 * noise(x * .2, k), { len: [8, 21], kind: 'fire', green: .95, fire: .8, lush: 1.4, void: .1, rowH: 5 });
  // planted ledge over the hall
  w.box(3525, LE, LEDGE - 1.7, LEDGE, -23.2, -31.5, F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, seed: 1 }); for (const [a, b] of [[3525, GAP[0]], [GAP[1], LE]]) w.box(a, b, LEDGE, LEDGE + .9, -23, -26.6, F.CONCRETE, { top: F.SOIL }); S.floor(3525, LE, -26.6, -31.3, LEDGE); S.floor(GAP[0], GAP[1], -23, -27, LEDGE);
  belvedere(S);
  w.box(3512, 3525, 416, 424.6, -23.4, -33, F.CONCRETE, { top: F.PAVE, seed: 3 }); S.floor(3512, 3525, -23, -33, 424.6); S.stair(3525, 424.6, 3533, LEDGE, -28.6, -31.3); S.stair(LE, LEDGE, 3615, 409, -28.4, -31.2);
  w.box(3615, 3618, 408.4, 409, -28, -50, F.CONCRETE, { top: F.PAVE }); S.floor(3615, 3618, -28, -50, 409); S.stair(3615, 409, 3598, 400, -47, -50);
  for (let x = 3530; x < 3608; x += 19) w.beam([x, 400, -45.5], [x + 1.5, 431, -44.6], .9, .9, F.CONCRETE);
  for (let x = 3530; x < LE; x += 19) w.beam([x + .5, 416, -45.3], [x + .5, 419.4, -30], .6, .9, F.CONCRETE);
  if (lod < 2) {
    const G = LEDGE + .8; for (const [a, b] of [[3526, GAP[0] - .3], [GAP[1] + .3, LE - .3]]) {
      S.hedge([a, G, -24.8], [b, G, -24.8], 2.8, 'lime', { s: 1.35, h: 1.1 }); S.ivy([[b, LEDGE - 1.7, -22.9], [a, LEDGE - 1.7, -22.9], [a, LEDGE + .9, -22.9], [b, LEDGE + .9, -22.9]], { cover: .95, seed: 21 }); S.trail([a, G + .1, -22.95], [b, G + .1, -22.95], [0, 0, 1], { gap: .1, long: true }); }
    for (const [x, s, t] of [[3529, 1.0, 'amber'], [3538, .8, 'olive'], [3560, .9, 'leaf'], [3571, .75, 'amber'], [3586, .95, 'red'], [3579, .8, 'deep']]) S.plant('small', x, G - .1, -25.4, s, t);
    S.ivy([[3525.2, 405, -23.2], [3511.8, 407, -23.2], [3511.8, 424.8, -23.2], [3525.2, 424.8, -23.2]], { cover: .8, seed: 25 }); S.hedge([3512.5, 424.6, -26.5], [3512.5, 424.6, -32], 1.4, 'fire', { s: 1.1 }); S.hedge([3514, 424.6, -32.4], [3524, 424.6, -32.4], 1, 'fire', { s: 1.1 });
    S.trail([3560, 434.7, -23.6], [3628, 434.7, -23.6], [0, 0, 1], { gap: .42, long: true });
    // garden strip along the street edge
    for (const [a, b] of [[3514, 3546], [3552, 3585], [3590, 3626]]) { w.box(a, b, 400, 400.25, -26.6, -38.4, F.CONCRETE, { top: F.LAWN }); S.floor(a, b, -26.4, -38.4, 400.25); S.hedge([a + 1, 400.2, -27.2], [b - 1, 400.2, -27.2], 1, 'lime', { s: .7 }); S.trail([a, 400.3, -25.6], [b, 400.3, -25.6], [0, 0, 1], { gap: 0, long: true, s: 1.2 }); }
    for (let i = 0; i < 9; i++) S.plant(r.pick(['small', 'maple', 'small2']), r.range(3516, 3625), 400.2, -r.range(29.5, 33), r.range(.55, .85), r.pick(['lime', 'red', 'amber', 'leaf']));
  }
  // hall: timber wall, pleated screen, sunken seating, ribbon ramp
  w.quad([x0, 400, -88], [x1, 400, -88], [x1, 431, -88], [x0, 431, -88], F.TIMBER, { seed: 3 }); w.quad([x0 + 1.4, 400, -68], [x0 + .4, 400, -88], [x0 + .4, 431, -88], [x0 + 1.4, 431, -68], F.TIMBER, { seed: 3, u: [0, 0, 1] });
  // folded pale screen that closes the west end of the hall
  for (let j = 0; j < 9; j++) for (let k = 0; k < 6; k++) { const z = -46.5 - j * 2.5, y = 401.5 + k * 4.9, a = [x0 + .5, y, z], b2 = [x0 + .5, y, z - 2.5], c = [x0 + .5, y + 4.9, z - 2.5], d = [x0 + .5, y + 4.9, z], m = [x0 + 2.1, y + (j + k) % 2 * 4.9, z - 1.25]; if ((j + k) % 2) { w.poly([a, m, d], F.PLEAT, { seed: 1 }); w.poly([m, b2, c], F.PLEAT, { seed: 2 }); w.poly([a, b2, m], F.PLEAT, { seed: 3 }); } else { w.poly([a, m, d], F.PLEAT, { seed: 1 }); w.poly([m, b2, c], F.PLEAT, { seed: 2 }); w.poly([d, m, c], F.PLEAT, { seed: 3 }); } }
  w.box(x0 - .8, x0, 400, 484, -47, -90, F.CONCRETE); w.box(x1, x1 + .8, 400, 484, -47, -90, F.CONCRETE); S.floor(x0, x1, -44, -87.5, 400); S.block(x0, x1, 400, 431, -87.6, -90);
  w.box(3514, 3626, 430.4, 430.6, -60, -61, F.LAMP, { skip: 'xXzZY' }); w.box(3514, 3626, 430.4, 430.6, -74, -75, F.LAMP, { skip: 'xXzZY' });
  if (lod < 2) { const R = [], m = 26; for (let i = 0; i <= m; i++) { const a = -2.4 + i / m * 5.6; R.push([3527 + Math.cos(a) * 9, 400 + i / m * 15, -72 + Math.sin(a) * 9]); } for (let i = 0; i < m; i++) { w.beam(R[i], R[i + 1], 3, .35, F.STEEL, { open: true }); for (const e of [-1, 1]) { const d = vec.unit([R[i + 1][0] - R[i][0], 0, R[i + 1][2] - R[i][2]]), o = [-d[2] * 1.5 * e, .6, d[0] * 1.5 * e]; w.beam(add(R[i], o), add(R[i + 1], o), .08, 1.2, F.STEEL, { open: true }); } }
    for (let j = 0; j < 5; j++) { const y = 400 + j * .42; w.box(3540, 3574, y, y + .42, -(74 + j * 2.2), -(76.4 + j * 2.2), F.CONCRETE, { top: F.TIMBER }); S.block(3540, 3574, y, y + .42, -(74 + j * 2.2), -(76.4 + j * 2.2)); for (let x = 3541; x < 3573; x += r.range(.9, 3)) S.folk.push([x, y + .1, -(74.8 + j * 2.2), 1.5]); }
    for (let i = 0; i < 26; i++) { const x = r.range(3524, 3622), z = -r.range(47, 71); w.box(x - .42, x + .42, 400.7, 400.75, z - .42, z + .42, F.TIMBER); w.beam([x, 400, z], [x, 400.7, z], .08, .08, F.STEEL, { open: true }); for (const a of [0, 1.6, 3.1]) { const cx = x + Math.cos(a) * .85, cz = z + Math.sin(a) * .85; w.box(cx - .22, cx + .22, 400.42, 400.47, cz - .22, cz + .22, F.STEEL); w.box(cx - .22, cx + .22, 400, 400.42, cz - .03, cz + .03, F.STEEL); if (r.chance(.55)) S.folk.push([cx, 399.75, cz, a + 3.1]); } }
  }
  for (let i = 0; i < 150; i++) S.folk.push([r.range(3513, r.chance(.7) ? 3560 : 3626), 400.1, -(r.chance(.45) ? r.range(31, 43) : r.range(44, 73)), r() * 6.28]);
  for (const [t, o] of [[.2, .8], [.26, -.3], [.6, .5], [.85, -.8]]) S.folk.push([lerp(3576, 3567, t) + o, lerp(416.15, 418.7, t), lerp(9.5, -5, t), 4.2]); for (const [t, o] of [[.3, .7], [.35, -.4], [.7, .2]]) S.folk.push([lerp(3567, 3553, t), lerp(418.7, 420.6, t), lerp(-5, -12.5, t) + o, t < .5 ? 3.6 : .5]);
  for (let i = 0; i < 9; i++) S.folk.push([r.range(3535, 3590), LEDGE, -r.range(27.6, 30.8), r.chance(.5) ? 0 : 3.1]);
}

/** a small square terrace pushed out over the canyon from the east end of the ledge */
function belvedere(S) {
  const { w } = S, { x0, x1, z0, z1, y } = BELVEDERE; w.box(x0, x1, y - 1.5, y, z0, z1, F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, seed: 4 }); S.floor(x0, x1 - .3, z0, z1 - .3, y); w.poly([[x0, y - 1.5, z0], [x1, y - 1.5, z0], [x1, y - 1.5, z1], [x0, y - 1.5, z1]], F.TIMBER, { n: [0, -1, 0] });
  if (S.lod < 2) { S.rail([x0 + .1, y, -23], [x0 + .1, y, z1 - .15]); S.rail([x0 + .1, y, z1 - .15], [x1 - .15, y, z1 - .15]); S.rail([x1 - .15, y, z1 - .15], [x1 - .15, y, z0]);
    // planted trough outside the rail
    w.box(x0 - 1.2, x1, y - 1.1, y + .15, z1, z1 + 1.3, F.CONCRETE, { top: F.SOIL }); w.box(x0 - 1.2, x0, y - 1.1, y + .15, -22.6, z1, F.CONCRETE, { top: F.SOIL }); S.hedge([x0 - .8, y + .1, z1 + .75], [x1 - .4, y + .1, z1 + .75], .9, 'mixed', { s: .78, bare: .28, step: .6 }); S.hedge([x0 - .7, y + .1, -22.4], [x0 - .7, y + .1, z1], .9, 'mixed', { s: .8, step: .6 });
    S.trail([x0 - 1.2, y + .1, z1 + 1.3], [x1, y + .1, z1 + 1.3], [0, 0, 1], { gap: .15, long: true }); S.trail([x0 - 1.2, y + .1, -22.6], [x0 - 1.2, y + .1, z1 + 1.3], [-1, 0, 0], { gap: .1, long: true });
    w.box(x1 - 4.2, x1 - .6, y, y + .5, z0 + .5, z0 + 1.9, F.CONCRETE, { top: F.SOIL }); S.hedge([x1 - 4, y + .45, z0 + 1.2], [x1 - .9, y + .45, z0 + 1.2], .9, 'pale', { s: .8 }); w.box(x0 + 2, x0 + 5, y + .36, y + .46, z0 + 1, z0 + 1.55, F.TIMBER); w.box(x0 + 2.3, x0 + 4.7, y, y + .36, z0 + 1.1, z0 + 1.45, F.CONCRETE); }
  w.beam([x0 + 2, 416, -45], [x0 + 3, y - 1.5, -21], .8, 1.1, F.CONCRETE); w.beam([x1 - 2, 416, -45], [x1 - 3, y - 1.5, -21], .8, 1.1, F.CONCRETE); S.folk.push([x0 + 1.2, y, z1 - .9, 1.6], [x0 + 2.0, y, z1 - 1, 1.3]);
}

/* ---------- tower beyond the core gap, roof bridge and waterfall ---------- */
function tower(S) {
  const { w, r, lod } = S, x0 = 3430.4, x1 = 3488.4; w.box(x0 + 3, x1 - 3, 414.6, 484, 21, 46, F.CONCRETE, { front: F.ROOM, seed: 5, u: [1, 0, 0], under: F.SOFFIT }); w.box(x1 - 3, x1 - 1, 414.6, 499, 17, 46, F.CONCRETE, { seed: 2.8, u: [0, 1, 0] }); S.facet([[x1 - .9, 416, 17.4], [x1 - .9, 416, 45.6], [x1 - .9, 484, 45.6], [x1 - .9, 484, 17.4]], 'ivy', [3600, 440, 30], { cover: .62, seed: 12 });
  for (let y = 415; y < 484; y += 3.5) { let x = x0; while (x < x1 - 4) { const L = r.range(9, 24), b = Math.min(x1, x + L), z = r.range(14.2, 18.5); w.box(x, b - .6, y, y + 1.25, z, 22, F.CONCRETE, { seed: y | 0, under: F.SOFFIT }); if (r.chance(.3)) this_(S, x, b, y, z); x = b; } }
  // lower crystal under the bridge line
  S.facet([[3488, 411, 26], [3488, 411.5, 9], [3452, 409, 5], [3436, 411, 26]], 'bronze', [3490, 440, 0], { seed: 1.8 }); S.facet([[3488, 411.5, 9], [3486, 386, 20], [3452, 409, 5]], 'louvre', [3520, 400, -10], { seed: 2 }); S.facet([[3488, 411.5, 9], [3488, 411, 26], [3486, 386, 26], [3486, 386, 20]], 'bronze', [3520, 405, 15], { seed: 3.8 }); S.facet([[3452, 409, 5], [3486, 386, 20], [3440, 386, 22], [3436, 411, 26]], 'pale', [3450, 380, -20], { seed: 4 });
  S.facet([[3466, 411, -26], [3466, 408, -14], [3444, 413, -9], [3426, 408, -26]], 'bronze', [3490, 440, 0], { seed: 5.8 }); S.facet([[3466, 408, -14], [3463, 386, -24], [3444, 413, -9]], 'louvre', [3520, 400, 10], { seed: 6 }); S.facet([[3466, 411, -26], [3466, 408, -14], [3463, 386, -24], [3463, 386, -26]], 'perf', [3520, 405, 0], { seed: 7 }); S.facet([[3444, 413, -9], [3463, 386, -24], [3430, 386, -24], [3426, 408, -26]], 'bronze', [3450, 380, 20], { seed: 8.8 });
}
const this_ = (S, x, b, y, z) => { S.hedge([x + .5, y + 1.2, z + .7], [b - 1, y + 1.2, z + .7], .9, 'dark', { s: .8 }); };

function roof(S) {
  const { w, r, lod, X0, X1, core } = S;
  for (const s of [-1, 1]) { const Z = z => s * z;
    w.box(X0, X1, 500, 501.1, Z(96.4), Z(97.5), F.CONCRETE, { skip: 'xX' }); for (const [a, b] of [[X0 + 2, core - 12], [core + 12, X1 - 2]]) { w.box(a, b, 500, 500.5, Z(48), Z(92), F.CONCRETE, { top: F.LAWN }); S.floor(a, b, Z(48), Z(92), 500.5); if (lod < 3) { S.hedge([a + 1, 500.5, Z(49.4)], [b - 1, 500.5, Z(49.4)], 2, 'mixed', { s: 1 }); for (let i = 0; i < 22; i++) S.plant(r.pick(['oak', 'oak2', 'small', 'maple']), r.range(a + 5, b - 5), 500.4, Z(r.range(54, 88)), r.range(.7, 1), r.pick(['leaf', 'olive', 'deep', 'red'])); } }
    S.floor(X0, X1, Z(44), Z(96), 500);
  }
  for (const b of ROOF_BRIDGES) if (S.has(b.X)) { const h = b.w; w.box(b.X - h, b.X + h, 495.6, 500, -EDGE - .2, EDGE + .2, F.STEEL, { top: F.PAVE, under: F.BRONZE }); S.floor(b.X - h + .3, b.X + h - .3, -EDGE - .6, EDGE + .6, 500); for (const e of [-1, 1]) { if (lod < 2) S.rail([b.X + e * (h - .15), 500, -EDGE], [b.X + e * (h - .15), 500, EDGE]); S.hedge([b.X + e * (h - .9), 500.1, -EDGE], [b.X + e * (h - .9), 500.1, EDGE], .9, 'mixed', { s: .8 }); S.trail([b.X + e * h, 500, -EDGE], [b.X + e * h, 500, EDGE], [e, 0, 0], { gap: .3 }); } }
  if (S.i === 26) {      // mirror louvres over the slot: they shade the park and send the light on to the ledge and the lawn
    const y = 505.4, x0 = 3572, x1 = 3702; for (let z = 4.5; z < 43; z += 2.6) w.quad([x0, y, z + 2.2], [x1, y, z + 2.2], [x1, y + .7, z], [x0, y + .7, z], F.PALE, { seed: 1 }), w.quad([x0, y + .5, z], [x1, y + .5, z], [x1, y - .2, z + 2.2], [x0, y - .2, z + 2.2], F.PALE, { seed: 2 });
    for (let x = x0 + 1; x < x1; x += 16) { if (Math.abs(x - core) < 11) continue; w.box(x - .25, x + .25, y - 1.5, y - .1, 4, 43.4, F.STEEL); for (const z of [28, 42]) { w.box(x - .22, x + .22, 500, y - 1.4, z - .22, z + .22, F.STEEL); S.block(x - .3, x + .3, 500, y - 1.4, z - .3, z + .3); } }
  }
  if (S.has(FALL.X)) { w.beam([FALL.X, 497, -22], [FALL.X + 4, 468, -31], 3, 3, F.STEEL); w.box(FALL.X + 4.5, FALL.X + 6.2, 494, 496.4, FALL.z - 5, FALL.z + 5, F.STEEL); }
}

/* ---------- canyon floor: a dense, misty forest ---------- */
export const streamZ = X => -2 + 4.5 * Math.sin(X * .045) + 2 * Math.sin(X * .11 + 1);
export const POOL_Z = FALL.z + 3;
export const LOOK = { X0: 3566, X1: 3588, y: 38, z0: 14, z1: 40 };
function forest(S) {
  const { w, r, lod, X0, X1, core } = S; w.quad([X0, -.02, 44], [X1, -.02, 44], [X1, -.02, -44], [X0, -.02, -44], F.SOIL); S.floor(X0, X1, -46, 46, 0);
  for (const s of [-1, 1]) { w.box(X0, X1, -.3, .02, s * 34.5, s * 46, F.PAVE, { skip: 'xXy' }); w.quad([X0, .03, s * 24], [X1, .03, s * 24], [X1, .03, s * 21], [X0, .03, s * 21], F.PAVE); }
  const pool = (x, z) => Math.hypot((x - FALL.X) / 1.25, z - POOL_Z) - 11, wet = (x, z) => Math.min(Math.abs(z - streamZ(x)) - 2.6, pool(x, z)), clear = (x, z) => Math.min(Math.hypot(x - 3546, z - 14) - 9, Math.hypot(x - 3412, z + 15) - 10);
  const tint = (x, z) => { const t = noise(x * .035, z * .05 + 9); return t > .80 ? r.pick(['amber', 'red', 'gold']) : t > .58 ? r.pick(['leaf', 'lime', 'leaf']) : t > .40 ? r.pick(['leaf', 'olive', 'sage']) : r.pick(['deep', 'teal', 'olive']); };
  // three storeys of broadleaf trees whose crowns meet over the paths; only stream, pool and two clearings stay open
  const step = 5.7; for (let x = X0 + 1; x < X1 - 1; x += step) for (let z = -33; z < 33; z += step) { const px = x + r.range(0, step * .9), pz = z + r.range(0, step * .9), a = Math.abs(pz); if (wet(px, pz) < 1.2 || clear(px, pz) < 0 || (a > 20.5 && a < 24.5) || a > 33.5 || (Math.abs(px - core) < 13 && a > 28)) continue;
    const u = r(), k = r.range(.84, 1.16), t = tint(px, pz); if (lod > 1 && u < .45) continue; if (u < .34) S.plant('wood', px, 0, pz, k, t); else if (u < .68) S.plant('wood2', px, 0, pz, k, t); else S.plant('wood3', px, 0, pz, k * r.range(.85, 1.15), t); }
  if (lod > 2) return;
  if (lod < 2) for (let i = 0, n = 520; i < n; i++) { const x = r.range(X0, X1), z = r.range(-33, 33), a = Math.abs(z); if (wet(x, z) < .1 || (a > 20.7 && a < 24.3)) continue; S.plant(r.pick(['fern', 'fern', 'strap', 'bush', 'bush2', 'feather']), x, -.22, z, r.range(.8, 1.7), r.pick(['leaf', 'olive', 'deep', 'sage'])); }
  if (S.has(FALL.X)) { for (let i = 0; i < 34; i++) { const a = i / 34 * 6.28 + r() * .3, d = r.range(10.5, 13); rock(S, FALL.X + Math.cos(a) * d * 1.25, 0, POOL_Z + Math.sin(a) * d, r.range(1, 2.6), 60); } for (let i = 0; i < 15; i++) rock(S, FALL.X + r.range(-1, 11), -.3, FALL.z + r.range(-7, 7), r.range(1.2, 3.4), 60); }
  for (let i = 0; i < 14; i++) { const x = r.range(X0, X1), e = r.chance(.5) ? 1 : -1; rock(S, x, 0, streamZ(x) + e * 3.1, r.range(.5, 1.4)); }
}
function rock(S, x, y, z, s, wet = 0) { const { w, r } = S, n = 7, ring = (h, k) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + h, q = k * r.range(.75, 1.2) * s; return [x + Math.cos(a) * q, y + h * s * r.range(.85, 1.15), z + Math.sin(a) * q]; }), A = ring(-.2, 1), B = ring(.45, .95), C = ring(.85, .5), c = [x, y + s * r.range(.95, 1.1), z], sd = wet + r.int(0, 20); for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (const [P, Q] of [[A, B], [B, C]]) { w.poly([P[j], P[i], Q[i]], F.ROCK, { seed: sd }); w.poly([P[j], Q[i], Q[j]], F.ROCK, { seed: sd }); } w.poly([C[j], C[i], c], F.ROCK, { seed: sd }); } }

/* ---------- lower galleries for the forest view ---------- */
function lookout(S) {
  const { w } = S, L = LOOK; w.box(L.X0, L.X1, L.y - 1.6, L.y, L.z0, 46, F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, seed: 2 }); S.floor(L.X0, L.X1, L.z0 + .3, 46, L.y); S.rail([L.X0 + .1, L.y, L.z0], [L.X0 + .1, L.y, 40]); S.trail([L.X0, L.y - .2, L.z0], [L.X0, L.y - .2, 40], [-1, 0, 0], { gap: .1 }); S.rail([L.X0, L.y, L.z0 + .1], [L.X1, L.y, L.z0 + .1]);
  // zigzag stair up the façade, two flights either side of a landing
  const a = 3566, b = 3604; S.stair(b, 0, a, 14.4, 36.4, 39.4); w.box(a - 3, a, 13.8, 14.4, 36.4, 43, F.CONCRETE, { top: F.PAVE }); S.floor(a - 3, a, 36.4, 43, 14.4); S.stair(a, 14.4, b, 28, 40, 43); w.box(b, b + 3, 27.4, 28, 36.4, 43, F.CONCRETE, { top: F.PAVE }); S.floor(b, b + 3, 36.4, 43, 28); S.stair(b, 28, L.X1, 38, 36.4, 39.4);
}

/* ---------- air and water ---------- */
function air(S) {
  if (S.has(FALL.X)) { const { X, z, w } = FALL, throw_ = (m, p) => v => [m * (1 - Math.pow(v, p)), 0, 0];
    // four sheets of different width and speed, then loose spray to either side; k = [seed, height, width, strength]
    for (const [dx, dz, W, m, p, seed, k] of [[5.6, 0, w * 1.5, 3.2, 6, 1, 1], [5.0, .9, w, 2.4, 6, 4, .8], [6.3, -1.4, w * .8, 3.8, 5, 7, .7], [5.3, -3.6, w * .55, 2.2, 5, 11, .55]]) S.fall.add([X + dx, 0, z + dz + W / 2], [0, 0, -W], [0, 495, 0], [seed, 495, W, k], 60, throw_(m, p));
    S.fall.add([X + 7, 0, z + w * 1.6], [0, 0, -w * 3.2], [0, 470, 0], [-3, 495, w * 3.2, .5], 30, throw_(3, 5));
    // rolling mist at the foot, thinning upwards
    for (let i = 0; i < 6; i++) S.mist.add([X + 3 + i * 3, -2, z + 17 - i], [0, 0, -34], [0, 15 + i * 2.6, 0], [i, 34, 18, .62 - i * .05]);
    for (let k = 1; k < 5; k++) S.mist.add([X + 7 + k, k * 100 - 22, z + 12], [0, 0, -24], [0, 44, 0], [k + 9, 24, 44, .22]); }
  // low pockets of mist between the crowns
  for (let x = S.X0 + 8; x < S.X1; x += 17) { const a = S.r.range(-12, 12), h = S.r.range(9, 14); S.mist.add([x, 1, 24 + a], [S.r.range(-6, 6), 0, -48], [0, h, 0], [x * .13, 48, h, .42]); }
}
/** lit veils beyond the set piece; bay 24 and the west half of 25 */
function shafts(S) {
  for (const [X, k] of [[3470, .10], [3452, .10], [3425, .12], [3392, .11], [3350, .12], [3312, .13]]) if (S.has(X)) S.veil.add([X, 306, 30], [0, 0, -60], [0, 198, 0], [X * .37 % 17, 60, 198, k]);
  for (const [X, k] of [[3500.7, .06], [3445.3, .12], [3408, .22], [3372, .30], [3336, .36], [3300, .45]]) if (S.has(X)) S.veil.add([X, 14, 30], [0, 0, -60], [0, 330, 0], [20 + X % 9, 60, 330, k]);
  if (S.i === 25) S.veil.add([3462, 440, 60], [0, 0, -120], [0, 190, 0], [3.3, 120, 190, .22]);      // glare in the slot of sky
}

/** Everything in one bay, in slices: each yield is a point where the work may rest until the next frame. */
export function* fill(S) {
  const { i, lod } = S; decks(S); yield;
  const hero4 = [[3511, 3629]];
  if (i === 25) { hull(S); yield; park(S); yield; framesAndHall(S); yield; tower(S); yield; }
  for (let k = 0; k < 5; k++) { yield; const L = { 24: ['wedges', 'frames'], 25: ['mix', 'frames'], 26: ['frames', 'wedges'] }[i]; if (k === 4) { facades(S, 4, 1, 'wedges', i === 25 ? [[3430, 3570]] : hero4); yield; facades(S, 4, -1, i === 26 ? 'frames' : 'wedges', hero4); }
    else if (k === 0) { facades(S, 0, 1, 'ivy'); yield; facades(S, 0, -1, 'ivy'); } else if (k === 1) { facades(S, 1, 1, i === 24 ? 'wedges' : 'ivy'); yield; facades(S, 1, -1, i === 26 ? 'wedges' : i === 25 ? 'frames' : 'ivy'); } else { facades(S, k, 1, k === 2 ? L[1] : L[0]); yield; facades(S, k, -1, k === 2 ? L[0] : L[1]); } }
  if (lod < 3) for (const b of BRIDGES) if (b.bay === i) { yield; S.bridge(b.pts, b.w, { kind: b.kind, long: b.long, finish: b.finish, depth: b.w > 5 ? 2.2 : 1.8 }); }
  yield; roof(S); yield; forest(S); yield; if (lod < 3) air(S); if (lod < 3) shafts(S);
}

export { lookout };
