// Hidden Marina gateway: the portal, its corbelled head, and the open gate atrium (X -70 to 350).
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { Batch, Pix, Plants, K, mirrorMat } from './marina-kit.js';

const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tier = (tab, y) => { for (const [top, z] of tab) if (y < top) return z; return tab[tab.length - 1][1]; };
export const HEAD_X1 = 130;                       // inland edge of the gateway head
// Wall faces in distinct tiers, stepping towards the water as they come down: [top of tier, |z|]
export const TIERS = [12, 60, 150, 270, 350, 412];
const JAMB = [[60, 53], [150, 56.5], [270, 60.5], [350, 64], [1e9, 62]];
const ATRIUM = [[66, 77], [84, 70], [130, 66], [220, 64], [320, 62], [420, 59], [1e9, 55]];
/** Mean distance of the wall face from the axis at (X, y). */
export const faceZ = (X, y) => { const q = Math.floor(X / 28) * 28 + 14, a = lerp(tier(JAMB, y), tier(ATRIUM, y), ss(80, 175, q)); return a - 7 * ss(260, 350, q) * ss(70, 100, y); };
/** Underside of the head: flat across the middle, then five treads down to the jambs. */
const TREADS = [[40, 412], [45, 406], [50, 399], [55, 391], [60, 382], [1e9, 372]];
const soffit = (X, z) => { const y = tier(TREADS, Math.abs(z)); return y + (412 - y) * .5 * ss(70, 130, X); };

// Split a rectangle into cuboid faces of many sizes, mostly long and thin.
export function split(r, x0, x1, y0, y1, big, out, sx = 1, sy = 2) {
  const w = x1 - x0, h = y1 - y0, small = w <= big[0] && h <= big[1];
  if (small && (r() < .42 || (w <= big[0] * .4 && h <= big[1] * .35))) return out.push([x0, x1, y0, y1]);
  const sn = (a, b, s) => Math.round(lerp(a, b, r.range(.3, .7)) / s) * s;
  if (w / big[0] > h / big[1] * r.range(.6, 1.7)) { const m = sn(x0, x1, sx); if (m <= x0 || m >= x1) return out.push([x0, x1, y0, y1]); split(r, x0, m, y0, y1, big, out, sx, sy); split(r, m, x1, y0, y1, big, out, sx, sy); }
  else { const m = sn(y0, y1, sy); if (m <= y0 || m >= y1) return out.push([x0, x1, y0, y1]); split(r, x0, x1, y0, m, big, out, sx, sy); split(r, x0, x1, m, y1, big, out, sx, sy); }
}
const noise = (r => { const t = Array.from({ length: 4096 }, () => r()); const g = (i, j) => t[((i & 63) + (j & 63) * 64)]; return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v); }; })(rng(5150));

const inside = (list, x, y, g = 0) => list && list.find(m => x > m[0] - g && x < m[1] + g && y > m[2] - g && y < m[3] + g);
/**
 * One wall of stepped cuboids. side: -1 | 1; F(X, y): mean face distance from the axis.
 * The wall is laid out in large masses first; each keeps one material and is either calm (one
 * plate) or finely split. keep: rectangles [x0, x1, y0, y1] left to the big slabs in front.
 */
export function pixelWall(r, pix, plants, { side, X0, X1, y0, y1, F, back = 97, big = [18, 34], mass = [30, 76], amp = 5, dark = .5, seedN = 0, plant = .3, small = 1, minZ = 0, keep = null, calm = .25, front = false }) {
  const masses = [], cells = []; split(r, X0, X1, y0, y1, mass, masses);
  for (const [a, b, c, d] of masses) {
    const X = (a + b) / 2, y = (c + d) / 2, n = noise(X / 60 + 9 + seedN, y / 85 + side * 3), u = r(), off = (r() - .5) * amp * 1.5;
    const k = u < .13 && y < 480 && X > 40 ? K.GREEN : n < dark ? K.DARK : n < dark + .17 ? K.BRONZE : n < dark + .28 ? K.STEEL : u < .75 || X < 150 ? K.TERRA : K.STONE;
    const one = r() < calm && b - a < 22, sub = one ? [[a, b, c, d]] : []; if (!one) split(r, a, b, c, d, big, sub);
    for (const q of sub) cells.push([...q, k, off, one]);
  }
  const nx = Math.ceil((X1 - X0) / 2), ny = Math.ceil((y1 - y0) / 2), ras = new Float32Array(nx * ny).fill(back), at = (X, y) => { const i = Math.floor((X - X0) / 2), j = Math.floor((y - y0) / 2); return i < 0 || i >= nx || j < 0 || j >= ny ? back : ras[j * nx + i]; };
  const boxes = [];
  for (const [a, b, c, d, mk, off, one] of cells) {
    const X = (a + b) / 2, y = (c + d) / 2, area = (b - a) * (d - c), held = inside(keep, X, y, 1);
    if (held && inside(keep, a + .5, c + .5) === held && inside(keep, b - .5, d - .5) === held) continue;
    let f = F(X, y) + off + (r() - .5) * amp * .9; if (held) f += 3; f = Math.min(Math.max(minZ, Math.round(f * 2) / 2), back - 2);
    const u = r(), sea = X < -30 || X < 0 && r() < .6; let k = mk;
    if (sea) k = u < .80 ? K.DARK : u < .92 ? K.GLASS : K.STEEL;                     // blue-black where it meets the pale frame
    else if (area > 60 && u < .03 && b - a > 6 && d - c > 7) { k = K.ROOM; f = Math.min(f + 1.5, back - 2); }
    else if (u < .09) k = K.GLASS; else if (u < .15) k = K.DARK;
    if (front && b - a > 3) k = u < .62 ? K.ROOM : u < .8 ? K.VITRINE : k;                 // shops and cafes along the quay
    boxes.push([a, b, c, d, f, k]);
    for (let j = Math.floor((c - y0) / 2); j < Math.ceil((d - y0) / 2); j++) for (let i = Math.floor((a - X0) / 2); i < Math.ceil((b - X0) / 2); i++) if (j >= 0 && j < ny && i < nx) ras[j * nx + i] = f;
    pix.add(a, b, c, d, side * f, side * Math.min(back, f + 16), k, r(), k === K.STONE || k === K.TERRA ? .2 : one ? .04 : .1);
    // second family: a few bars and small cuboids riding on the face
    if (!held && !one && k !== K.ROOM && k !== K.GREEN && r() < .36 * small) for (let q = r.int(1, 3); q > 0; q--) {
      const tall = r.chance(.7), w = tall ? r.range(1, 3) : r.range(3, Math.max(3.2, (b - a) * .8)), h = tall ? r.range(7, Math.max(7.5, (d - c) * .9)) : r.range(1.2, 4), x = r.range(a, Math.max(a, b - w)), yy = r.range(c, Math.max(c, d - h)), t = r.range(.6, 3.2);
      pix.add(x, x + w, yy, yy + h, side * Math.max(minZ, f - t), side * (f + .5), k, r(), .08); }
  }
  if (plants) for (const [a, b, , d, f] of boxes) {
    const over = Math.min(at((a + b) / 2, d + 1), at(a + 1, d + 1), at(b - 1, d + 1)) - f; if (over < 2.6 || r() > plant) continue;
    const kind = r.pick(['olive', 'olive', 'green', 'amber', 'olive', 'magenta']), s0 = Math.min(4.6, over * .7);
    for (let x = a + 1; x < b - .5; x += s0 * 1.3) { plants.bush(x, d + s0 * .25, side * (f + s0 * .55), s0 * r.range(.8, 1.35), kind); if (r.chance(.5)) plants.vine(x, d + .3, side * (f - .25), r.range(1.2, 2.2), r.range(1.5, 5.5), side > 0 ? Math.PI : 0, kind); }
  }
  return { at, boxes };
}

// Tall smooth slabs of rusted metal standing proud of the walls, [x0, x1, y0, y1, metres proud], north then south
const SLABS = [
  [[24, 38, 150, 266, 5], [52, 68, 16, 96, 6], [72, 86, 176, 318, 7], [98, 116, 60, 148, 6], [122, 138, 216, 372, 8], [152, 170, 30, 142, 7], [182, 198, 150, 292, 6], [222, 238, 118, 196, 6], [252, 270, 316, 394, 6], [296, 310, 216, 294, 5], [318, 334, 118, 192, 5]],
  [[18, 34, 60, 150, 5], [46, 60, 172, 300, 7], [78, 94, 24, 132, 6], [100, 114, 188, 300, 7], [128, 146, 90, 206, 8], [160, 174, 236, 384, 7], [186, 204, 40, 150, 6], [232, 250, 216, 296, 6], [276, 290, 116, 196, 6], [304, 322, 318, 396, 5]],
];
// Glazed boxes with every floor lit, cantilevered from the walls at mid height
const VITRINES = [[[204, 218, 314, 344, 9], [276, 292, 142, 170, 9], [104, 116, 158, 186, 8]], [[208, 222, 232, 262, 9], [262, 278, 330, 358, 9], [146, 160, 26, 58, 8]]];
// Planted ledges, [x, length, y, depth]
const LEDGES = [
  [[64, 14, 101, 7], [90, 12, 322, 7], [104, 18, 30, 8], [140, 12, 150, 7], [142, 14, 376, 7], [176, 14, 298, 8], [202, 18, 146, 7], [224, 16, 200, 7], [244, 18, 270, 8], [262, 18, 86, 7], [288, 18, 366, 7], [304, 16, 172, 7], [320, 14, 250, 6]],
  [[44, 14, 308, 7], [62, 14, 154, 7], [82, 16, 138, 8], [114, 14, 306, 7], [124, 16, 60, 7], [150, 10, 212, 7], [172, 16, 180, 8], [178, 10, 390, 6], [206, 16, 84, 7], [234, 18, 156, 8], [252, 14, 284, 7], [288, 16, 240, 7], [318, 16, 170, 7], [296, 12, 380, 6]],
];

export function buildGate(walk) {
  const r = rng(700, 7), pix = new Pix(), pale = new Pix(), plants = new Plants(rng(7, 9)), bat = [new Batch(), new Batch(), new Batch()];
  const B = X => bat[Math.max(0, Math.min(2, Math.round(X / 140)))], bx = (m, x0, x1, ...a) => { const i = Math.max(0, Math.min(2, Math.round((x0 + x1) / 280))); bat[i].box(m, x0 - i * 140, x1 - i * 140, ...a); };
  for (const s of [-1, 1]) {
    const m = s < 0 ? 0 : 1, keep = [...SLABS[m], ...VITRINES[m]], W = o => pixelWall(r, pix, plants, { side: s, F: faceZ, keep, plant: .4, ...o });
    // jambs, tier by tier, thickening towards the water
    for (let t = 1; t < TIERS.length; t++) W({ X0: -66, X1: 130, y0: TIERS[t - 1], y1: TIERS[t], big: [8, 34], amp: 4.4, dark: .56, minZ: 53, seedN: t * .7 });
    pixelWall(r, pix, plants, { side: s, X0: -66, X1: 130, y0: -8, y1: 12, F: () => 85, big: [12, 12], amp: 1.5, dark: .5, plant: 0, minZ: 84, small: .3 });
    // atrium walls, cut by ledges at the city's levels near the canyon
    W({ X0: 130, X1: 210, y0: 14, y1: 500, big: [13, 34], amp: 6, dark: .46, seedN: 3 });
    pixelWall(r, pix, plants, { side: s, X0: 130, X1: 350, y0: 0, y1: 14, F: () => 89.5, big: [14, 14], amp: 1.2, dark: .3, seedN: 5, plant: 0, minZ: 88.5, small: .15 });
    W({ X0: 210, X1: 350, y0: 14, y1: 96, big: [14, 32], amp: 5.5, dark: .44, seedN: 7 });
    for (const [a, b, c, d, out] of SLABS[m]) { const f = faceZ((a + b) / 2, (c + d) / 2) - out; pix.add(a, b, c, d, s * f, s * (f + 26), K.RUST, r(), 0); if (r.chance(.6)) pix.add(a + 2, a + 3.2, c - r.range(6, 14), d - r.range(4, 30), s * (f - .9), s * (f + 1), K.RUST, r(), 0); }
    for (const [a, b, c, d, out] of VITRINES[m]) { const f = faceZ((a + b) / 2, (c + d) / 2) - out; pix.add(a, b, c, d, s * f, s * (f + 22), K.VITRINE, r(), 0); pix.add(a - 1.5, b + 1.5, c - 1.6, c, s * (f - 1.2), s * (f + 22), K.DARK, r(), 0); pix.add(a - .8, b + .8, d, d + .9, s * (f - .8), s * (f + 22), K.STEEL, r(), 0); }
    for (const [x, len, y, dep] of LEDGES[m]) {
      const f = faceZ(x + len / 2, y) - dep - 3; pix.add(x, x + len, y - 2.6, y, s * f, s * (f + dep + 14), K.DARK, r(), 0); pix.add(x, x + len, y, y + .9, s * f, s * (f + .5), K.BRONZE, r(), 0);
      const n = Math.round(len / 3); for (let q = 0; q < n; q++) { const kind = r.pick(['olive', 'olive', 'amber', 'olive', 'green']), tx = x + (q + .5) * len / n + r.range(-.6, .6); plants.tree(tx, y - .4, s * (f + r.range(1.4, dep - .6)), r.range(8, 14), kind); plants.bush(tx, y + .7, s * (f + .9), r.range(1.4, 2.4), kind); if (r.chance(.75)) plants.vine(tx, y + .4, s * (f - .2), r.range(2, 3.4), r.range(3, 10), s > 0 ? Math.PI : 0, kind); }
    }
    for (let k = 1; k <= 4; k++) {
      const y = k * 100;
      pixelWall(r, pix, null, { side: s, X0: 210, X1: 350, y0: y, y1: y + 14, F: () => 62, big: [16, 14], amp: 1.4, dark: .35, seedN: 11 + k, small: .1, minZ: 60.5 });
      W({ X0: 210, X1: 350, y0: y + 14, y1: y + 96 + (k === 4 ? 4 : 0), big: [14, 30], amp: 5.5, dark: .44, seedN: 13 + k, minZ: 34 });
      // walkable ledge: slab, timber soffit, planted edge, rail
      bx(M.sandConcrete, 208, 350, y - 3.4, y, s * 45, s * 66); bx(M.paving, 208, 350, y, y + .04, s * 45.4, s * 62); bx(M.timber, 208, 350, y - 3.46, y - 3.4, s * 45, s * 66);
      B(279).rail(M, 208 - 280, 334 - 280, s * 45.3, s * 45.3, y); bx(M.sandConcrete, 349.4, 350, y - 16, y, s * 26, s * 45);
      walk.floor(208, 350, s * 45.6, s * 61, y); walk.wall(208, 350, y - 1, y + 14, s * 60.3, s * 97); walk.wall(207, 208.3, y, y + 2, s * 44, s * 66); bx(M.bronze, 207.9, 208.1, y, y + 1.2, s * 45.3, s * 62);
      if (k < 4) { walk.floor(336, 351, s * 26, s * 47, y); bx(M.sandConcrete, 336, 350, y - 2.4, y, s * 26.2, s * 46); bx(M.paving, 336, 350, y, y + .04, s * 26.2, s * 46); const b = B(340); b.rail(M, 336.2 - 280, 336.2 - 280, s > 0 ? 26.2 : -45.3, s > 0 ? 45.3 : -26.2, y); b.rail(M, 336.2 - 280, 350 - 280, s * 26.3, s * 26.3, y); }
      for (let x = 214; x < 330; x += r.range(7, 13)) { bx(M.sandConcrete, x, x + 5, y, y + .5, s * 46, s * 48.2); for (let q = 0; q < 4; q++) plants.bush(x + .7 + q * 1.2, y + .75, s * 47.1, r.range(.8, 1.2), r.pick(['green', 'green', 'white', 'amber'])); if (r.chance(.6)) plants.tree(x + 2.5, y + .4, s * 47.4, r.range(5, 8.5)); if (r.chance(.7)) for (let q = 0; q < 3; q++) plants.vine(x + 1 + q * 1.6, y + .4, s * 45.1, 1.6, r.range(3, 9), s > 0 ? Math.PI : 0); }
    }
    // backing mass and the outer mirror
    for (let y = -8; y < 500; y += 127) for (const [a, b] of [[-66, 70], [70, 210], [210, 350]]) pix.add(a, b, y, y + 127, s * 89, s * 97.4, K.DARK, .31, .05);
    for (const [a, b] of [[-66, 70], [70, 210], [210, 350]]) bx(mirrorMat, a, b, 0, 500, s * 97.4, s * 100);
    // arcade: piers standing in the water, quay floor and beams behind them
    for (let x = -64; x < 128; x += 16) { pix.add(x, x + 4, -8, 13, s * 58, s * 62, r.pick([K.DARK, K.STEEL, K.DARK]), r(), 0); pix.add(x + 1, x + 6, 9, 13, s * 58, s * 84, K.BRONZE, r(), 0); }
    walk.wall(-94, -60, 0, 9, s * 74, s * 100); walk.wall(-70, 130, 0, 12, s * 83.6, s * 97); walk.wall(130, 350, 0, 14, s * 88, s * 97);
  }
  // the head: a hanging field of cuboids under a flat ceiling with stepped corners
  const plan = []; split(r, -66, HEAD_X1, -98, 98, [11, 13], plan, 1, 1);
  for (const [a, b, c, d] of plan) {
    const X = (a + b) / 2, z = (c + d) / 2, az = Math.abs(z), clear = az < 5.5 + (d - c) / 2 && X > -6;    // keep the skybridge free
    const n = noise(X / 17 + 40, z / 17 + 40); let y = soffit(X, z) - (n - .3) * 11 - r() * 5; const root = X > 8 && X < 52 && az < 36, vista = X >= 52 && az < 30;
    if (clear) y = Math.max(y, 411); if (root) y = Math.max(y, 409); if (vista) y = Math.max(y, 410 + Math.round(6 * n)); y = Math.round(y * 2) / 2;    // the towers stay in view from the skybridge
    const u = r(), k = X < -30 ? (u < .8 ? K.DARK : u < .92 ? K.GLASS : K.STEEL) : u < .46 ? K.DARK : u < .66 ? K.BRONZE : u < .74 ? K.RUST : u < .86 ? K.STEEL : u < .94 ? K.GLASS : K.ROOM;
    pix.add(a, b, y, y + 62, c, d, k, r(), .12);
    if (!clear && !root && !vista) for (let q = r.int(0, 2); q > 0; q--) { const w = r.range(1.6, 5), l = r.range(1.6, 5), x = r.range(a, b - Math.min(w, b - a)), zz = r.range(c, d - Math.min(l, d - c)); pix.add(x, x + w, y - r.range(2, 9), y + 1, zz, zz + l, r.chance(.8) ? K.DARK : k, r(), .1); }
  }
  // greenery along the inland lip of the ceiling
  for (const s of [-1, 1]) for (let z = 33; z < 64; z += 3.1) { const y = soffit(126, z) - 3, kind = r.pick(['olive', 'olive', 'amber', 'green']); plants.bush(131, y + r.range(0, 5), s * z, r.range(2.6, 4.4), kind); plants.bush(128.5, y - r.range(0, 2.5), s * (z + 1.4), r.range(2, 3.4), kind); plants.vine(132, y + 1, s * z, r.range(2.4, 3.6), r.range(5, 13), Math.PI / 2, kind); }
  // solid top of the head, with the inland face stepped
  pix.add(-66, 128, 452, 499, -97, 97, K.DARK, .2, 0);
  { const c = []; split(r, -97, 97, 404, 500, [15, 26], c); for (const [a, b, y0, y1] of c) { const mid = Math.abs((a + b) / 2), low = mid < 34 ? 413 : soffit(126, mid) - 4; if (y1 <= low + 2) continue; const u = r(), t = r.range(0, 7), k = u < .42 ? K.DARK : u < .60 ? K.BRONZE : u < .72 ? K.STEEL : u < .84 ? K.GLASS : u < .92 ? K.RUST : K.ROOM; pix.add(120, 129 + t, Math.max(y0, low), y1, a, b, k, r(), .14); } }
  roof(r, bx, plants, pix, walk);
  frame(pale, rng(41, 3));
  return { pix, pale, plants, bat };
}

/** Roof of the head and of both atrium walls: a promenade along the edge, long beds, two pavilions, a sunken garden. */
function roof(r, bx, plants, pix, walk) {
  const Y = 500; bx(M.lawn, -66, 130, 499, Y, -80, 80);
  // sunken garden between crossing paths, with a long pool
  for (const [a, b] of [[-66, 4], [4, 70], [70, 130]]) { bx(M.paving, a, b, Y, Y + .1, -3, 3); for (const s of [-1, 1]) bx(M.paving, a, b, Y, Y + .1, s * 38, s * 43); }
  for (const x of [-62, 0, 62, 122]) for (const s of [-1, 1]) bx(M.paving, x, x + 6, Y, Y + .1, s * 3, s * 82);
  for (const [a, b] of [[8, 60]]) for (const s of [-1, 1]) { bx(M.stone, a, b, Y, Y + .35, s * 7, s * 34); bx(M.water, a + 1, b - 1, Y + .35, Y + .38, s * 8, s * 33); }
  for (const [x0, x1, z0, z1, n] of [[-54, -2, 5, 36, 34], [-54, -2, 45, 78, 34], [8, 60, 45, 78, 34], [70, 120, 5, 36, 30], [70, 120, 45, 78, 30]]) for (const s of [-1, 1]) for (let i = 0; i < n * 1.7; i++) { const x = r.range(x0, x1), z = s * r.range(z0, z1), kind = r.pick(['deep', 'deep', 'olive', 'deep', 'amber']); i % 3 ? plants.bush(x, Y + .8, z, r.range(2, 4.2), kind, .6) : plants.tree(x, Y, z, r.range(6, 12), kind); }
  for (const s of [-1, 1]) {
    for (const [a, b] of [[-66, 70], [70, 210], [210, 350]]) {
      bx(M.paving, a, b, Y, Y + .12, s * 80, s * 97.3); bx(M.metalDark, a, b, Y, Y + 1.25, s * 96.9, s * 97.5); bx(M.metalLight, a, b, Y + 1.25, Y + 1.33, s * 96.7, s * 97.6); bx(M.lamp, a, b, Y + .16, Y + .2, s * 96.82, s * 96.9);
      if (a >= 70) { const x = Math.max(a, 132); bx(M.paving, x, b, Y, Y + .1, s * 66, s * 80); }
    }
    for (let x = -58; x < 340; x += 34) { const L = 26; bx(M.stone, x, x + L, Y, Y + .6, s * 85.4, s * 89.6); bx(M.soil, x + .3, x + L - .3, Y + .6, Y + .64, s * 85.7, s * 89.3); for (let q = 0; q < 11; q++) { const px = x + 1.4 + q * 2.3; plants.bush(px, Y + 1.2, s * r.range(86.6, 88.4), r.range(1.1, 1.9), r.pick(['deep', 'olive', 'white', 'deep', 'magenta'])); if (q % 3 === 1) plants.tree(px, Y + .6, s * 87.5, r.range(5, 9), r.pick(['olive', 'deep', 'green'])); } }
    for (const x of [-34, 176]) { bx(M.glassDark, x, x + 30, Y + .1, Y + 4.6, s * 68, s * 79); bx(M.whitePanel, x - 2, x + 32, Y + 4.6, Y + 5.2, s * 65.5, s * 82); bx(M.timber, x - 1.8, x + 31.8, Y + 4.54, Y + 4.6, s * 66, s * 81.6); bx(M.lamp, x, x + 30, Y + 4.5, Y + 4.54, s * 80.4, s * 80.5); walk.wall(x, x + 30, Y, Y + 5, s * 68, s * 79); }
    walk.floor(-62, 131, s * 0, s * 96.6, Y + .1); walk.floor(131, 352, s * 67, s * 96.6, Y + .1); walk.wall(-66, 352, Y, Y + 1.3, s * 96.7, s * 98); walk.wall(130, 350, Y, Y + 1.2, s * 66, s * 66.8);
    for (const [a, b] of [[132, 210], [210, 350]]) bx(M.glassRail, a, b, Y + .1, Y + 1.2, s * 66.6, s * 66.64);
  }
  bx(M.glassRail, 129.6, 129.64, Y, Y + 1.2, -66, 66); walk.wall(129.4, 130.4, Y, Y + 1.2, -66, 66); walk.wall(-67, -62.5, Y, Y + 1.2, -97, 97);
}

// Outer face of the portal: some thirty large pale steel plates in deep steps, with dark slots between them.
function frame(p, r) {
  const put = (out, y0, y1, z0, z1, k = K.PALE) => { const sd = r(); for (const s of [-1, 1]) p.add(-64 - out, -64, y0, y1, s * z0, s * z1, k, sd, 0); }, mid = (out, y0, y1, z, k = K.PALE) => p.add(-64 - out, -64, y0, y1, -z, z, k, r(), 0);
  // shadow behind the slots, and one straight return at the corner, full height
  put(3, -8, 500, 74, 97.4, K.DARK); mid(3, 440, 500, 97, K.DARK); put(13, -8, 503, 97.4, 100.05);
  // legs: slender columns standing on the quay, dark between them
  put(10, -8, 149, 92.6, 97.2); put(5, -8, 149, 87, 90.6); put(15, -8, 131, 79.6, 84.6); put(8, 6, 127, 74.8, 77.4); put(4, 26, 112, 69.6, 72.4);
  // middle: broad plates overlapping in depth
  put(14, 151, 338, 82.6, 97.2); put(20, 130, 264, 72.8, 81.6); put(9, 246, 372, 68.6, 78.4); put(23, 204, 302, 88, 94); put(28, 300, 396, 79.4, 83.4);
  // shoulders, stepping in to the ceiling
  put(22, 341, 439, 84.4, 97.2); put(13, 374, 446, 64.4, 78.4); put(17, 400, 444, 58, 66);
  // lintel: three great plates a side, with boxes standing out of them and tabs over the dark field
  put(12, 442, 505, 63, 97.2); put(20, 434, 506, 31, 62); put(8, 448, 503, 14.6, 30.2); put(24, 452, 509, 5.4, 14); mid(16, 474, 511, 5); mid(27, 436, 470, 3, K.DARK);
  put(18, 464, 498, 69, 91); put(29, 424, 466, 37, 51); put(14, 420, 447, 19, 25);
  put(26, 439.6, 442, 60, 97.4); put(12.4, 480, 492, 93, 95.4, K.DARK); put(20.4, 482, 494, 53, 58, K.DARK); put(8.4, 470, 486, 20, 23, K.DARK);
  // vertical reveals, three fine dark lines to a group
  for (const [out, y0, y1, z, w] of [[14.4, 158, 330, 84.4, .55], [20.4, 140, 236, 75.6, .6], [22.4, 350, 432, 91, .55], [12.4, 450, 500, 64.4, .6]]) for (let q = 0; q < 3; q++) put(out, y0 + q * 9, y1, z + q * w * 2.3, z + q * w * 2.3 + w, K.DARK);
}
