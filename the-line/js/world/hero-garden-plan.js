// Layout of the garden district, bays 24-26, in absolute X. The set piece is the
// terrace park at y = 416 in bays 25-26: lawn, bronze wedges overhead on the south
// side, balcony frames on the north, a zigzag bridge and the 500 m waterfall.
import { F, vec, noise, EDGE, FACE } from './hero-garden-parts.js';
import { BAY } from '../config.js';
const { sub, add } = vec;

export const CAM_X = 3616, FALL = { X: 3478, z: 9, w: 8 };
const PARK_Y = 416, lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- the park ---------- */
const PARK = [[3628.5, -8], [3612, -8], [3600, -2.5], [3566, 13], [3536, 21.5], [3530, 24], [3530, 62], [3628.5, 62]];
const MOUND = [[3556, 22.5], [3556, 62], [3536, 62], [3536, 30]];
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
export const PATH = [[3628, 6], [3614, 9.5], [3602, 12], [3590, 16.5], [3576, 24.5], [3566, 28], [3560, 26], [3557, 21], [3550, 20.8], [3541, 23.5], [3533, 27]];
const segD = (P, x, z) => { let d = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; };
export function parkY(x, z) {
  const k = 3.52 * Math.exp(-((x - CAM_X) ** 2 + (z - 1) ** 2) / 62), roll = (noise(x * .07 + 3, z * .07) - .5) * 1.5 * clamp((segD(PATH, x, z) - 1.5) / 6, 0, 1) * clamp((62 - z) / 10, 0, 1);
  return PARK_Y + k + roll + .1;
}
const inPark = (x, z) => inside(PARK, x, z) && !inside(MOUND, x, z);

/* ---------- bridges: polylines walked by extraGround ---------- */
export const BRIDGES = [
  { bay: 25, w: 5, pts: [[3533, 416.1, 28], [3521, 424.6, 14.5], [3518, 425, 9], [3517, 424.6, -23.5]], kind: 'mixed', finish: F.CONCRETE },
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
  if (ymax > 414 && ymax < 431 && inPark(X, z)) take(parkY(X, z));
  for (const b of BRIDGES) { const P = b.pts; if (ymax < Math.min(P[0][1], P[P.length - 1][1]) - .1) continue;
    for (let i = 0; i + 1 < P.length; i++) { const [ax, ay, az] = P[i], [bx, by, bz] = P[i + 1], ux = bx - ax, uz = bz - az, L = ux * ux + uz * uz, t0 = ((X - ax) * ux + (z - az) * uz) / L, l = Math.sqrt(L); if (t0 < -1.2 / l || t0 > 1 + 1.2 / l) continue; const t = clamp(t0, 0, 1); if (Math.hypot(X - ax - ux * t, z - az - uz * t) < b.w / 2 - .15) take(ay + (by - ay) * t); } }
  return best;
}
export function solidAt(X, y, z, r, h) { return y + h > 416 && y < 424 && X > 3535 && X < 3557 && inside(MOUND, X, z); }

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
      for (let x = a + 3; x < b; x += 9.5) w.box(x, x + 1.1, y, y + 14.2, Z(FACE + .2), Z(FACE + 2), F.CONCRETE, { skip: 'yY', seed: x | 0 });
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
    else { // planted cliff: ivy sheets between deep ledges
      let h = y0; while (h < y1 - 3) { const H = Math.min(y1 - h, r.range(9, 17)), z0 = r.range(26, 38), z1 = z0 + r.range(-4, 3); S.w.box(a, b, h, h + 1.3, s * (z0 - 1.6), s * 47, F.CONCRETE, { top: F.SOIL, under: F.SOFFIT, seed: h | 0 }); S.hedge([a + 1, h + 1.2, s * (z0 - .8)], [b - 1, h + 1.2, s * (z0 - .8)], 1.4, r.pick(['mixed', 'dark', 'dark']), { s: 1.25 }); S.trail([a, h + 1.2, s * (z0 - 1.6)], [b, h + 1.2, s * (z0 - 1.6)], [0, 0, -s], { long: true, gap: 0, s: 1.4 });
        const m = lerp(a, b, r.range(.6, .86)); for (let x = a + 4; x < b - 3; x += r.range(8, 15)) S.plant(r.pick(['small', 'small2', 'maple']), x, h + 1.2, s * (z0 - .6), r.range(.7, 1), r.pick(['leaf', 'lime', 'deep', 'leaf', 'olive', k ? 'amber' : 'blossom', 'blossom'])); S.ivy([[a, h + 1.3, s * z0], [m, h + 1.3, s * z0], [m, h + H, s * z1], [a, h + H, s * z1]], { red: -.17, amber: -.18, dense: .85 });
        S.w.quad([m, h + 1.3, s * (z0 + 5)], [b, h + 1.3, s * (z0 + 5)], [b, h + H, s * (z0 + 5)], [m, h + H, s * (z0 + 5)], F.ROOM, { seed: h | 0, uv: [0, h + 1.3, 0], u: [1, 0, 0] }); S.w.quad([m, h + 1.3, s * z0], [m, h + 1.3, s * 47], [m, h + H, s * 47], [m, h + H, s * z1], F.CONCRETE, { seed: 4 }); for (const e of [a, b]) S.w.quad([e, h + 1.3, s * z0], [e, h + 1.3, s * 47], [e, h + H, s * 47], [e, h + H, s * z1], F.CONCRETE, { seed: 5 }); h += H; }
    }
  }
}

/* ---------- south side over the park: bronze wedges ---------- */
function wedgesOverPark(S) {
  const { w } = S, P = (d, y, z) => [CAM_X - d, y, z], eye = P(0, 421, 1), B = F.BRONZE, up = [CAM_X - 40, 400, 0];
  const c1 = P(70, 453, 48), c2 = P(68, 450, 21), c3 = P(71, 440.5, 15), c4 = P(72, 431.5, 43), b3 = P(33, 474, 14), b4 = P(28, 470, 52);
  const d1 = P(74, 424.5, 12.4), d2 = P(103, 424, 24), e2 = P(100, 470, 22), t1 = P(74, 484, 21), t2 = P(104, 484, 24), g1 = P(82, 424, 46);
  // screen that catches the slatted light
  S.facet([c4, c3, c2, c1], 'perf', eye, { metal: B, rim: 1.1, proud: .8, seed: 5, dir: sub(c3, c4) });
  // folded soffit in front of it, louvred, daylight above
  S.facet([c1, c2, b3], 'lit', up, { metal: B, seed: 2, dir: sub(c2, b3), pitch: 1.25, depth: .9, lean: .9 }); S.facet([c1, b3, b4], 'louvre', up, { metal: B, seed: 4.8, dir: sub(b3, b4), pitch: 1.2, depth: .8 });
  // canyon face
  const cy = P(60, 460, -20); S.facet([b3, c2, t1], 'louvre', cy, { metal: F.PALE, seed: 6, dir: [1, 0, 0], pitch: 1 }); S.facet([c2, c3, e2, t1], 'pale', cy, { seed: 7.8 }); S.facet([t1, e2, t2], 'louvre', cy, { metal: F.PALE, seed: 8 });
  S.facet([c3, d1, d2, e2], 'pale', cy, { seed: 9.8 });
  // lower wedge standing behind the hedge terrace
  S.facet([c4, c3, d1], 'bronze', eye, { seed: 3.8, dir: sub(d1, c4) }); S.facet([c4, d1, g1], 'louvre', eye, { metal: B, seed: 11, dir: sub(d1, g1), pitch: 1.1, rim: 1.2 });
  S.facet([c1, c4, P(74, 431, 64), P(72, 456, 64)], 'lit', eye, { metal: F.PALE, seed: 2, dir: [0, 0, 1], pitch: 1.5, depth: .5, lean: .2 });
  S.facet([c4, g1, P(84, 424, 64), P(74, 431, 64)], 'steel', eye, { seed: 3 });
  // folded edges, the brightest lines in the composition
  for (const [a, b, k] of [[c4, c3, 1.5], [c3, d1, 1.4], [c1, c2, 1.1], [c2, c3, 1], [d1, d2, .9], [b3, c2, .8]]) w.beam(a, b, k, k * .8, F.GLEAM, { seed: 2, up: [0, .4, -1] });
  // dark mass nearer the viewer with its planted face
  const A = [P(46, 444, 15), P(30, 438, 15.5), P(16, 447, 22), P(12, 484, 24), P(44, 484, 14.5)], K = z => q => [q[0], q[1] + 5, z], up2 = A.map(K(58));
  S.facet([A[0], A[1], A[4]], 'bronze', cy, { seed: 12.8 }); S.ivy([A[2], A[1], A[4]], { red: .05, seed: 11 }); S.ivy([A[2], A[4], A[3]], { red: .05, seed: 11 }); w.poly([A[0], A[1], up2[1], up2[0]], F.SOFFIT, { seed: 13.8 }); w.poly([A[1], A[2], up2[2], up2[1]], F.SOFFIT, { seed: 14.8 }); w.poly([A[2], A[3], up2[3], up2[2]], F.BRONZE, { seed: 4 }); w.poly([A[0], A[4], up2[4], up2[0]], F.BRONZE, { seed: 5.8 });
  // daylight wall towards the desert, with deep slats
  const X0 = 3511.5, X1 = 3628.5; w.quad([X0, 414.4, 92], [X1, 414.4, 92], [X1, 484, 92], [X0, 484, 92], F.SCRIM, { seed: 2 });
  if (S.lod < 2) for (let y = 418; y < 484; y += 2.1) w.box(X0, X1, y, y + .35, 88, 90.5, F.BRONZE, { skip: 'xX', seed: 1 });
  for (let x = X0 + 6; x < X1; x += 22) w.beam([x, 416, 64], [x + 5, 484, 78], 1.6, 2.4, F.CONCRETE, { seed: x | 0 });
  w.quad([X0, 416, 62], [X1, 416, 62], [X1, 416, 92], [X0, 416, 92], F.PAVE); w.box(X0, X0 + .8, 400, 484, 46, 97, F.CONCRETE); w.box(X1 - .1, X1 + .8, 400, 484, 46, 97, F.CONCRETE);
  // street level below the park
  w.box(X0, X1, 400, 414.4, 58, 60, F.CONCRETE, { front: F.ROOM, seed: 9, u: [1, 0, 0] }); S.block(X0, X1, 400, 414, 58, 60); S.floor(X0, X1, 44, 58, 400); S.floor(X0, X1, 62, 88, 416.1);
}

function park(S) {
  const { w, r, lod } = S; const top = PARK.map(([x, z]) => [x, PARK_Y - .05, z]), n = PARK.length;
  w.poly([...top].map(p => [p[0], 414.4, p[2]]), F.SOFFIT, { seed: 6 }); for (let i = 0; i < n; i++) { const a = top[i], b = top[(i + 1) % n]; w.quad([a[0], 414.4, a[2]], [b[0], 414.4, b[2]], [b[0], 417.0, b[2]], [a[0], 417.0, a[2]], F.CONCRETE, { seed: i }); }
  // lawn as a height field
  const st = lod ? 4 : 1.25, cells = []; for (let x = 3529; x < 3629; x += st) for (let z = -9; z < 62; z += st) { const mx = x + st / 2, mz = z + st / 2; if (inPark(mx, mz)) cells.push([x, z]); }
  const nrm = (x, z) => vec.unit([parkY(x - .5, z) - parkY(x + .5, z), 1, parkY(x, z - .5) - parkY(x, z + .5)]);
  for (const [x, z] of cells) { const c = [[x, z + st], [x + st, z + st], [x + st, z], [x, z]], b = w.n; for (const [a, d] of c) { const q = nrm(a, d); w.P.push(a - w.ox, parkY(a, d), d); w.N.push(...q); w.D.push(a - 3500, d, 9, 9, 9, 9, F.LAWN, 0); w.n++; } w.I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  // path: pale slabs set in the grass
  const hw = 1.75; for (let i = 0; i + 1 < PATH.length; i++) { const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1], L = Math.hypot(bx - ax, bz - az), m = Math.ceil(L / 2.2), dir = j => { const a = PATH[Math.max(0, j - 1)], b = PATH[Math.min(PATH.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l * hw, (b[0] - a[0]) / l * hw]; }, n0 = dir(i), n1 = dir(i + 1);
    for (let k = 0; k < m; k++) { const f = t => { const x = lerp(ax, bx, t), z = lerp(az, bz, t), nx = lerp(n0[0], n1[0], t), nz = lerp(n0[1], n1[1], t); return [[x - nx, z - nz], [x + nx, z + nz]].map(([a, b]) => [a, parkY(a, b) + .055, b]); }, [p, q] = f(k / m), [u, v] = f((k + .965) / m); w.quad(p, q, v, u, F.PAVE, { seed: 4 + i }); } }
  // hedge terrace: stone block draped in ivy, dark trees on top
  const M = MOUND.map(([x, z]) => [x, 0, z]), at = (i, y, t = 0) => [M[i][0], y, M[i][2]]; const top2 = 424.2;
  w.poly(M.map(p => [p[0], top2, p[2]]), F.LAWN, {}); S.ivy([at(1, 415.8), at(0, 415.8), at(0, top2), at(1, top2)], { red: .10, amber: .03, dense: 1.25, seed: 3 }); S.ivy([at(0, 415.8), at(3, 415.8), at(3, top2), at(0, top2)], { red: .12, amber: .06, dense: 1.25, seed: 9 }); S.ivy([at(3, 415.8), at(2, 415.8), at(2, top2), at(3, top2)], { seed: 4 });
  if (lod < 2) {
    S.hedge([3555, 424.1, 23.5], [3555, 424.1, 60], 3, 'dark', { s: 1.7, h: 1.2 }); S.hedge([3553, 424.1, 24.5], [3538, 424.1, 30], 3, 'mixed', { s: 1.6 }); S.trail([3556.1, 424.3, 23], [3556.1, 424.3, 60], [1, 0, 0], { gap: .1, s: 1.2 });
    for (const [x, z, k, s, t] of [[3551, 29, 'maple', .8, 'red'], [3547, 33, 'maple', .7, 'amber'], [3548, 42, 'small', 1.1, 'deep'], [3545, 50, 'small2', 1.2, 'deep']]) S.plant(k, x, 424.1, z, s, t);
    // specimen trees of the lawn
    for (const [x, z, k, s, t] of [[3591, 23.5, 'oak2', 1.22, 'deep'], [3580, 28.5, 'maple', 1.7, 'red'], [3573, 35.5, 'oak', .72, 'deep'], [3564, 40, 'small', 1.3, 'ivy'], [3569, 47, 'oak2', .8, 'deep'], [3585, 44, 'oak', .9, 'deep'], [3563, 33, 'small2', .8, 'lime'], [3600, 38, 'oak', .95, 'deep'], [3612, 28, 'oak2', 1, 'deep'], [3606, 50, 'oak', .8, 'deep'], [3622, 44, 'small', 1.3, 'red'], [3533, 58, 'small', .62, 'olive']]) S.plant(k, x, parkY(x, z), z, s, t, { vary: .08 });
    const clump = (x, z, m, rad, kinds, s) => { for (let i = 0; i < (lod ? m >> 1 : m); i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * .8; if (!inPark(px, pz) || segD(PATH, px, pz) < 2.7) continue; S.plant(r.pick(['bush', 'bush', 'bush2']), px, parkY(px, pz) - .15, pz, s * r.range(.7, 1.3) * (lod ? 1.3 : 1), r.pick(kinds), { h: r.range(.9, 1.25) }); } };
    clump(3595, 19.5, 9, 3, ['deep', 'ivy', 'olive'], 1.7); clump(3600, 22, 10, 4, ['deep', 'ivy'], 1.7); clump(3586, 11, 8, 2.6, ['deep', 'leaf', 'olive'], 1.8); clump(3594, 3.8, 9, 3, ['deep', 'olive', 'leaf'], 1.8); clump(3565, 19, 9, 2.8, ['lime', 'leaf', 'lime'], 1.7); clump(3580, 11, 9, 2.6, ['leaf', 'lime', 'olive'], 1.3); clump(3583, 22, 5, 1.6, ['ivy', 'leaf'], 1.2); clump(3606, -4, 10, 3, ['deep', 'leaf'], 1.4); clump(3590, 34, 14, 7, ['deep', 'ivy'], 1.6); clump(3575, 45, 14, 8, ['deep', 'ivy'], 1.7); clump(3612, 40, 14, 9, ['deep', 'olive'], 1.5);
    // planted lip of the terrace
    for (let i = 0; i < 5; i++) { const a = PARK[i], b = PARK[i + 1], q = [(b[1] - a[1]), 0, -(b[0] - a[0])], l = Math.hypot(q[0], q[2]), N = [q[0] / l, 0, q[2] / l]; const A = [a[0] - N[0] * .9, 416.1, a[1] - N[2] * .9], B = [b[0] - N[0] * .9, 416.1, b[1] - N[2] * .9]; S.hedge(A, B, i < 2 ? 1.7 : .7, 'mixed', { s: i < 2 ? 1.05 : .5 }); S.trail([a[0], 417, a[1]], [b[0], 417, b[1]], N, { gap: .05, long: true }); }
    if (!lod) for (const [x, z] of cells) if (x > 3552 && r.chance(.9)) { const d = segD(PATH, x, z); if (d > 2.3) S.plant('grass', x + r() * st, parkY(x, z) - .05, z + r() * st, r.range(.22, .42), r.pick(['turf', 'turf', 'deep']), { w: .8, vary: .3 }); }
  }
  // benches and low path lights
  if (lod < 2) for (const [x, z] of [[3585.5, 23.6], [3604, 15.6], [3571, 21.5]]) { const y = parkY(x, z); w.box(x - 1.1, x + 1.1, y + .36, y + .46, z - .24, z + .24, F.CONCRETE); w.box(x - .9, x + .9, y - .1, y + .36, z - .14, z + .14, F.CONCRETE); }
  S.stair(3625, 400, 3593, 416.1, 47, 51); S.folk.push([3591, 416.1, 15.2, 2.9], [3589.8, 416.1, 15.9, 2.9], [3569, 416.1, 21.5, .4], [3568.4, 416.1, 22.3, .4], [3568.9, 416.1, 22.9, .3], [3567, 416.2, 30.6, 3], [3566.4, 416.2, 31.2, 3], [3600, 416.1, 12.7, 3.1]);
}

/* ---------- north side: frames, planted ledge, the hall below ---------- */
const LEDGE = 420.6, LE = 3592;
function framesAndHall(S) {
  const { w, r, lod } = S, x0 = 3511.4, x1 = 3628.6;
  // the great beam that carries the frames
  w.box(x0, x1, 431, 434.6, -23.6, -46, F.CONCRETE, { under: F.SOFFIT, seed: 2.1, u: [1, 0, 0], skip: 'Y' }); w.box(x0, x1, 431, 432, -46, -90, F.CONCRETE, { under: F.SOFFIT, seed: 3 }); w.box(x0, x1, 434.6, 484, -47, -90, F.CONCRETE, { front: F.ROOM, seed: 3, u: [1, 0, 0], skip: 'yY' });
  S.frames(-1, 3533, x1, 434.8, 484, (k, x) => 25.5 - k * 1.25 - 5 * noise(x * .06 + k * 1.7, k * .9), { len: [15, 34], kind: 'mixed', fire: .3, green: .62, lush: 1.35, void: .07, rowH: 7 });
  S.frames(-1, x0, 3532.6, 434.8, 484, (k, x) => 21 - k * .5 - 3 * noise(x * .2, k), { len: [8, 21], kind: 'fire', green: .95, fire: .8, lush: 1.4, void: .1, rowH: 5 });
  // planted ledge over the hall
  w.box(3525, LE, LEDGE - 1.7, LEDGE, -23.2, -31.5, F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, seed: 1 }); w.box(3525, LE, LEDGE, LEDGE + .9, -23, -26.6, F.CONCRETE, { top: F.SOIL }); S.floor(3525, LE, -27, -31.3, LEDGE);
  w.box(3512, 3525, 416, 424.6, -23.4, -33, F.CONCRETE, { top: F.PAVE, seed: 3 }); S.floor(3512, 3525, -23, -33, 424.6); S.stair(3525, 424.6, 3533, LEDGE, -28.6, -31.3); S.stair(LE, LEDGE, 3615, 409, -28.4, -31.2);
  w.box(3615, 3618, 408.4, 409, -28, -50, F.CONCRETE, { top: F.PAVE }); S.floor(3615, 3618, -28, -50, 409); S.stair(3615, 409, 3598, 400, -47, -50);
  for (let x = 3530; x < 3608; x += 19) w.beam([x, 400, -45.5], [x + 1.5, 431, -44.6], .9, .9, F.CONCRETE);
  for (let x = 3530; x < LE; x += 19) w.beam([x + .5, 416, -45.3], [x + .5, 419.4, -30], .6, .9, F.CONCRETE);
  if (lod < 2) {
    const G = LEDGE + .8; S.hedge([3526, G, -24.8], [LE, G, -24.8], 3.1, 'lime', { s: 1.7, h: 1.15 }); S.hedge([3556, G, -25.6], [LE, G, -25.6], 1, 'lime', { s: 2.1, h: 1.2 });
    S.ivy([[LE, LEDGE - 2.6, -22.9], [3525, LEDGE - 2.8, -22.9], [3525, LEDGE + .9, -22.9], [LE, LEDGE + .9, -22.9]], { red: .16, amber: .02, dense: 1.5, seed: 21 }); S.trail([3525, LEDGE - 2.2, -22.9], [LE, LEDGE - 2.2, -22.9], [0, 0, 1], { gap: .05, s: .8 }); S.trail([3525, G + .2, -22.9], [LE, G + .2, -22.9], [0, 0, 1], { gap: .15, s: .8 });
    for (const [x, s, t] of [[3529, 1.1, 'amber'], [3546, .9, 'amber'], [3571, .9, 'leaf'], [3587, 1.1, 'red'], [3579, .8, 'deep']]) S.plant('small', x, G - .1, -26, s, t);
    S.ivy([[3525.2, 405, -23.2], [3511.8, 407, -23.2], [3511.8, 424.8, -23.2], [3525.2, 424.8, -23.2]], { red: .06, amber: .03, dense: 1.3, seed: 25 }); S.hedge([3512.5, 424.6, -26.5], [3512.5, 424.6, -32], 1.4, 'fire', { s: 1.3 }); S.hedge([3514, 424.6, -32.4], [3524, 424.6, -32.4], 1, 'fire', { s: 1.3 });
    S.ivy([[3620, 431, -23.4], [3596, 431, -23.4], [3596, 439, -23.4], [3620, 439, -23.4]], { red: .16, seed: 33, bare: true }); S.trail([3580, 434.7, -23.5], [3628, 434.7, -23.5], [0, 0, 1], { gap: .3 });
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
  for (const [t, z] of [[.15, 1], [.2, -.6], [.42, .4], [.47, -.7], [.8, .8]]) S.folk.push([lerp(3533, 3521, t), lerp(416.1, 424.6, t), lerp(28, 14.5, t) + z, 3.6]); for (const z of [4, 1, -9, -9.8, -17]) S.folk.push([3518 + (z % 2) * .6, 425, z, z > 0 ? 3 : 0]);
  for (let i = 0; i < 9; i++) S.folk.push([r.range(3535, 3590), LEDGE, -r.range(27.6, 30.8), r.chance(.5) ? 0 : 3.1]);
}

/* ---------- tower beyond the core gap, roof bridge and waterfall ---------- */
function tower(S) {
  const { w, r, lod } = S, x0 = 3430.4, x1 = 3488.4; w.box(x0 + 3, x1 - 3, 414.6, 484, 21, 46, F.CONCRETE, { front: F.ROOM, seed: 5, u: [1, 0, 0], under: F.SOFFIT }); w.box(x1 - 3, x1 - 1, 414.6, 499, 17, 46, F.CONCRETE, { seed: 2.8, u: [0, 1, 0] });
  for (let y = 415; y < 484; y += 3.5) { let x = x0; while (x < x1 - 4) { const L = r.range(9, 24), b = Math.min(x1, x + L), z = r.range(14.2, 18.5); w.box(x, b - .6, y, y + 1.25, z, 22, F.CONCRETE, { seed: y | 0, under: F.SOFFIT }); if (r.chance(.3)) this_(S, x, b, y, z); x = b; } }
  // lower crystal under the bridge line
  S.facet([[3488, 411, 26], [3488, 411.5, 9], [3452, 409, 5], [3436, 411, 26]], 'bronze', [3490, 440, 0], { seed: 1.8 }); S.facet([[3488, 411.5, 9], [3486, 386, 20], [3452, 409, 5]], 'louvre', [3520, 400, -10], { seed: 2 }); S.facet([[3488, 411.5, 9], [3488, 411, 26], [3486, 386, 26], [3486, 386, 20]], 'bronze', [3520, 405, 15], { seed: 3.8 }); S.facet([[3452, 409, 5], [3486, 386, 20], [3440, 386, 22], [3436, 411, 26]], 'pale', [3450, 380, -20], { seed: 4 });
  S.facet([[3488, 411, -26], [3488, 408, -14], [3458, 413, -9], [3436, 408, -26]], 'bronze', [3490, 440, 0], { seed: 5.8 }); S.facet([[3488, 408, -14], [3484, 386, -24], [3458, 413, -9]], 'louvre', [3520, 400, 10], { seed: 6 }); S.facet([[3488, 411, -26], [3488, 408, -14], [3484, 386, -24], [3484, 386, -26]], 'perf', [3520, 405, 0], { seed: 7 }); S.facet([[3458, 413, -9], [3484, 386, -24], [3440, 386, -24], [3436, 408, -26]], 'bronze', [3450, 380, 20], { seed: 8.8 });
}
const this_ = (S, x, b, y, z) => { S.hedge([x + .5, y + 1.2, z + .7], [b - 1, y + 1.2, z + .7], .9, 'dark', { s: .8 }); };

function roof(S) {
  const { w, r, lod, X0, X1, core } = S;
  for (const s of [-1, 1]) { const Z = z => s * z;
    w.box(X0, X1, 500, 501.1, Z(96.4), Z(97.5), F.CONCRETE, { skip: 'xX' }); for (const [a, b] of [[X0 + 2, core - 12], [core + 12, X1 - 2]]) { w.box(a, b, 500, 500.5, Z(48), Z(92), F.CONCRETE, { top: F.LAWN }); S.floor(a, b, Z(48), Z(92), 500.5); if (lod < 3) { S.hedge([a + 1, 500.5, Z(49.4)], [b - 1, 500.5, Z(49.4)], 2, 'mixed', { s: 1 }); for (let i = 0; i < 22; i++) S.plant(lod > 1 ? 'crown' : r.pick(['oak', 'oak2', 'small', 'maple']), r.range(a + 5, b - 5), 500.4 + (lod > 1 ? 6 : 0), Z(r.range(54, 88)), lod > 1 ? 4 : r.range(.7, 1), r.pick(['leaf', 'olive', 'deep', 'red'])); } }
    S.floor(X0, X1, Z(44), Z(96), 500);
  }
  for (const b of ROOF_BRIDGES) if (S.has(b.X)) { const h = b.w; w.box(b.X - h, b.X + h, 495.6, 500, -EDGE - .2, EDGE + .2, F.STEEL, { top: F.PAVE, under: F.BRONZE }); S.floor(b.X - h + .3, b.X + h - .3, -EDGE - .6, EDGE + .6, 500); for (const e of [-1, 1]) { if (lod < 2) S.rail([b.X + e * (h - .15), 500, -EDGE], [b.X + e * (h - .15), 500, EDGE]); S.hedge([b.X + e * (h - .9), 500.1, -EDGE], [b.X + e * (h - .9), 500.1, EDGE], .9, 'mixed', { s: .8 }); S.trail([b.X + e * h, 500, -EDGE], [b.X + e * h, 500, EDGE], [e, 0, 0], { gap: .3 }); } }
  if (S.has(FALL.X)) { w.beam([FALL.X, 497, -22], [FALL.X + 4, 468, -31], 3, 3, F.STEEL); w.box(FALL.X + 4.5, FALL.X + 6.2, 494, 496.4, FALL.z - 5, FALL.z + 5, F.STEEL); }
}

/* ---------- canyon floor: a dense, misty forest ---------- */
export const streamZ = X => -2 + 4.5 * Math.sin(X * .045) + 2 * Math.sin(X * .11 + 1);
export const LOOK = { X0: 3566, X1: 3588, y: 38, z0: 14, z1: 40 };
function forest(S) {
  const { w, r, lod, X0, X1, core } = S; w.quad([X0, -.02, 44], [X1, -.02, 44], [X1, -.02, -44], [X0, -.02, -44], F.SOIL); S.floor(X0, X1, -46, 46, 0);
  for (const s of [-1, 1]) { w.box(X0, X1, -.3, .02, s * 34.5, s * 46, F.PAVE, { skip: 'xXy' }); w.quad([X0, .03, s * 24], [X1, .03, s * 24], [X1, .03, s * 21], [X0, .03, s * 21], F.PAVE); }
  const pool = (x, z) => Math.hypot((x - FALL.X) / 1.25, z - 6) - 11, wet = (x, z) => Math.min(Math.abs(z - streamZ(x)) - 2.6, pool(x, z));
  if (lod > 2) { for (let i = 0; i < 26; i++) S.plant('crown', r.range(X0, X1), 8, r.range(-30, 30), 7, r.pick(['leaf', 'deep', 'olive'])); return; }
  const step = lod > 1 ? 11 : 6.1; for (let x = X0 + 1; x < X1 - 1; x += step) for (let z = -33; z < 33; z += step) { const px = x + r.range(0, step * .9), pz = z + r.range(0, step * .9), a = Math.abs(pz); if (wet(px, pz) < 1.6 || (a > 20 && a < 25) || a > 33.5 || (Math.abs(px - core) < 13 && a > 30)) continue; const t = noise(px * .05, pz * .05 + 9), c = t > .74 && r.chance(.4) ? r.pick(['amber', 'red']) : r.pick(['leaf', 'leaf', 'olive', 'deep', 'lime']), k = r.range(.75, 1.2);
    if (lod > 1) S.plant('crown', px, 9.5 * k, pz, 7 * k, c); else S.plant(r.chance(.5) ? 'wood' : 'wood2', px, 0, pz, k, c); }
  if (lod < 2) for (let i = 0, n = lod ? 200 : 900; i < n; i++) { const x = r.range(X0, X1), z = r.range(-33, 33), a = Math.abs(z); if (wet(x, z) < .1 || (a > 20.7 && a < 24.3)) continue; S.plant(r.pick(['fern', 'fern', 'grass', 'bush', 'bush2']), x, 0, z, r.range(.8, 1.9), r.pick(['leaf', 'olive', 'deep', 'lime'])); }
  if (S.has(FALL.X)) for (let i = 0; i < 34; i++) { const a = i / 34 * 6.28 + r() * .3, d = r.range(10.5, 13), x = FALL.X + Math.cos(a) * d * 1.25, z = 6 + Math.sin(a) * d, s = r.range(1, 2.6); rock(S, x, 0, z, s); }
  for (let i = 0; i < 14; i++) { const x = r.range(X0, X1), e = r.chance(.5) ? 1 : -1; rock(S, x, 0, streamZ(x) + e * 3.1, r.range(.5, 1.4)); }
}
function rock(S, x, y, z, s) { const { w, r } = S, n = 7, ring = (h, k) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + h, q = k * r.range(.75, 1.2) * s; return [x + Math.cos(a) * q, y + h * s * r.range(.85, 1.15), z + Math.sin(a) * q]; }), A = ring(-.2, 1), B = ring(.45, .95), C = ring(.85, .5), c = [x, y + s * r.range(.95, 1.1), z], sd = r.int(0, 20); for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (const [P, Q] of [[A, B], [B, C]]) { w.poly([P[j], P[i], Q[i]], F.ROCK, { seed: sd }); w.poly([P[j], Q[i], Q[j]], F.ROCK, { seed: sd }); } w.poly([C[j], C[i], c], F.ROCK, { seed: sd }); } }

/* ---------- lower galleries for the forest view ---------- */
function lookout(S) {
  const { w } = S, L = LOOK; w.box(L.X0, L.X1, L.y - 1.6, L.y, L.z0, 46, F.CONCRETE, { top: F.PAVE, under: F.SOFFIT, seed: 2 }); S.floor(L.X0, L.X1, L.z0 + .3, 46, L.y); S.rail([L.X0 + .1, L.y, L.z0], [L.X0 + .1, L.y, 40]); S.trail([L.X0, L.y - .2, L.z0], [L.X0, L.y - .2, 40], [-1, 0, 0], { gap: .1 }); S.rail([L.X0, L.y, L.z0 + .1], [L.X1, L.y, L.z0 + .1]);
  // zigzag stair up the façade, two flights either side of a landing
  const a = 3566, b = 3604; S.stair(b, 0, a, 14.4, 36.4, 39.4); w.box(a - 3, a, 13.8, 14.4, 36.4, 43, F.CONCRETE, { top: F.PAVE }); S.floor(a - 3, a, 36.4, 43, 14.4); S.stair(a, 14.4, b, 28, 40, 43); w.box(b, b + 3, 27.4, 28, 36.4, 43, F.CONCRETE, { top: F.PAVE }); S.floor(b, b + 3, 36.4, 43, 28); S.stair(b, 28, L.X1, 38, 36.4, 39.4);
}

/* ---------- air and water ---------- */
function air(S) {
  if (S.has(FALL.X)) { const { X, z, w } = FALL; S.fall.add([X + 5.6, 0, z + w / 2], [0, 0, -w], [0, 495, 0], [1, 495, w, 1], 60, v => [3.2 * (1 - Math.pow(v, 6)), 0, 0]); S.fall.add([X + 5.1, 0, z + w / 2 + .8], [0, 0, -w * .8], [0, 495, 0], [4, 495, w, .75], 60, v => [2.4 * (1 - Math.pow(v, 6)), 0, 0]); S.fall.add([X + 5.4, 0, z - w / 2 - 1.2], [0, 0, -1.7], [0, 495, 0], [7, 495, 1.7, .8], 60, v => [2 * (1 - Math.pow(v, 5)), 0, 0]);
    for (let i = 0; i < 6; i++) S.mist.add([X + 4 + i * 2.6, -3, z + 22 - i], [0, 0, -44], [0, 26 + i * 3, 0], [i, 44, 30, .55]);
    for (let k = 1; k < 5; k++) S.mist.add([X + 7 + k, k * 100 - 22, z + 14], [0, 0, -28], [0, 44, 0], [k + 9, 28, 44, .4]); for (let j = 0; j < 4; j++) S.mist.add([X + 9 + j * 3, 374 + j * 4, 24], [0, 0, -46], [0, 48, 0], [j + 14, 46, 48, .8]); }
  // floor mist, in slow banks between the crowns
  for (let x = S.X0 + 8; x < S.X1; x += 15) { const a = S.r.range(-8, 8), h = S.r.range(12, 20); S.mist.add([x, 2, 30 + a], [S.r.range(-6, 6), 0, -60], [0, h, 0], [x * .13, 60, h, .5]); }
  for (let i = 0; i < 4; i++) S.mist.add([S.X0 + i * 35, 11 + i % 2 * 3, 32], [46, 0, 0], [0, 0, -64], [i + 20, 46, 64, .30]);
}
/** lit veils beyond the set piece; bay 24 and the west half of 25 */
function shafts(S) {
  for (const [X, k] of [[3470, .15], [3452, .15], [3425, .17], [3392, .14], [3350, .14], [3312, .15]]) if (S.has(X)) S.veil.add([X, 306, 30], [0, 0, -60], [0, 198, 0], [X * .37 % 17, 60, 198, k]);
  for (const [X, k] of [[3408, .22], [3372, .30], [3336, .36], [3300, .45]]) if (S.has(X)) S.veil.add([X, 14, 30], [0, 0, -60], [0, 330, 0], [20 + X % 9, 60, 330, k]);
  if (S.i === 25) S.veil.add([3462, 440, 60], [0, 0, -120], [0, 190, 0], [3.3, 120, 190, 1]);      // glare in the slot of sky
}

export function fill(S) {
  const { i, lod } = S; decks(S);
  const hero4 = [[3511, 3629]];
  if (i === 25) { wedgesOverPark(S); park(S); framesAndHall(S); tower(S); }
  for (let k = 0; k < 5; k++) { const L = { 24: ['wedges', 'frames'], 25: ['mix', 'frames'], 26: ['frames', 'wedges'] }[i]; if (k === 4) { facades(S, 4, 1, 'wedges', i === 25 ? [[3430, 3570]] : hero4); facades(S, 4, -1, i === 26 ? 'frames' : 'wedges', hero4); }
    else if (k === 0) { facades(S, 0, 1, 'ivy'); facades(S, 0, -1, 'ivy'); } else if (k === 1) { facades(S, 1, 1, i === 24 ? 'wedges' : 'ivy'); facades(S, 1, -1, i === 26 ? 'wedges' : i === 25 ? 'frames' : 'ivy'); } else { facades(S, k, 1, k === 2 ? L[1] : L[0]); facades(S, k, -1, k === 2 ? L[0] : L[1]); } }
  if (lod < 3) for (const b of BRIDGES) if (b.bay === i) S.bridge(b.pts, b.w, { kind: b.kind, long: b.long, finish: b.finish, depth: b.w > 5 ? 2.2 : 1.8 });
  roof(S); forest(S); if (lod < 3) air(S); if (lod < 3) shafts(S);
}

export { lookout };
