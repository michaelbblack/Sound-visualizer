// Hidden Marina gateway: the portal, its corbelled head, and the open gate atrium (X -70 to 350).
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { Batch, Pix, Plants, K, mirrorMat } from './marina-kit.js';

const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const curve = (pts, y) => { for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (y - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };
export const HEAD_X1 = 130;                       // inland edge of the gateway head
const JAMB = [[0, 57], [60, 57.5], [130, 60], [230, 63], [310, 62], [350, 57], [385, 49], [410, 42], [500, 40]];
const ATRIUM = [[0, 77], [66, 77], [84, 66], [130, 61], [220, 57], [320, 54], [420, 50], [500, 48]];
/** Mean distance of the wall face from the axis at (X, y). */
export const faceZ = (X, y) => { const a = lerp(curve(JAMB, y) + 5 * ss(10, -50, X) * ss(20, 60, y), curve(ATRIUM, y), ss(70, 175, X)); return a - 7 * ss(260, 350, X) * ss(70, 100, y); };
/** Underside of the head, arched across the opening. */
const soffit = (X, z) => { const a = Math.abs(z); return 414 - 46 * Math.pow(Math.min(a, 62) / 62, 2.6) + 10 * ss(60, 130, X) * ss(8, 20, a); };

// Split a rectangle into cuboid faces of many sizes, mostly long and thin.
export function split(r, x0, x1, y0, y1, big, out, sx = 1, sy = 2) {
  const w = x1 - x0, h = y1 - y0, small = w <= big[0] && h <= big[1];
  if (small && (r() < .42 || (w <= big[0] * .4 && h <= big[1] * .35))) return out.push([x0, x1, y0, y1]);
  const sn = (a, b, s) => Math.round(lerp(a, b, r.range(.3, .7)) / s) * s;
  if (w / big[0] > h / big[1] * r.range(.6, 1.7)) { const m = sn(x0, x1, sx); if (m <= x0 || m >= x1) return out.push([x0, x1, y0, y1]); split(r, x0, m, y0, y1, big, out, sx, sy); split(r, m, x1, y0, y1, big, out, sx, sy); }
  else { const m = sn(y0, y1, sy); if (m <= y0 || m >= y1) return out.push([x0, x1, y0, y1]); split(r, x0, x1, y0, m, big, out, sx, sy); split(r, x0, x1, m, y1, big, out, sx, sy); }
}
const noise = (r => { const t = Array.from({ length: 4096 }, () => r()); const g = (i, j) => t[((i & 63) + (j & 63) * 64)]; return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v); }; })(rng(5150));

/**
 * One wall of stepped cuboids. side: -1 | 1; F(X, y): mean face distance from the axis.
 * Records fronts on a 2 m raster so that ledges can be planted afterwards.
 */
export function pixelWall(r, pix, plants, { side, X0, X1, y0, y1, F, back = 97, big = [18, 34], amp = 5, dark = .5, seedN = 0, plant = .3, small = 1, minZ = 0 }) {
  const cells = []; split(r, X0, X1, y0, y1, big, cells);
  const nx = Math.ceil((X1 - X0) / 2), ny = Math.ceil((y1 - y0) / 2), ras = new Float32Array(nx * ny).fill(back), at = (X, y) => { const i = Math.floor((X - X0) / 2), j = Math.floor((y - y0) / 2); return i < 0 || i >= nx || j < 0 || j >= ny ? back : ras[j * nx + i]; };
  const boxes = [];
  for (const [a, b, c, d] of cells) {
    const X = (a + b) / 2, y = (c + d) / 2, n = noise(X / 23 + seedN, y / 31 + side * 7), n2 = noise(X / 60 + 9 + seedN, y / 85 + side * 3), area = (b - a) * (d - c);
    let f = F(X, y) + (n - .5) * amp * 2.2 + (r() - .5) * amp; f = Math.max(minZ, Math.round(f * 2) / 2); f = Math.min(f, back - 2);
    // neighbours share a material: broad fields of dark steel, bronze and pale metal, with few exceptions
    const u = r(), g = noise(X / 34 + seedN + 21, y / 60 + side * 5); let k;
    if (area > 60 && u < .035 && b - a > 6 && d - c > 7) { k = K.ROOM; f += 1.5; }
    else if (u < .10) k = K.GLASS; else if (g > .66 && u < .75 && y < 480) k = K.GREEN;
    else if (n2 < dark) k = u < .86 ? K.DARK : K.STEEL; else if (n2 < dark + .16) k = u < .84 ? K.BRONZE : K.DARK; else if (n2 < dark + .27) k = u < .8 ? K.STEEL : K.STONE; else k = u < .55 ? K.TERRA : u < .85 ? K.BRONZE : K.STONE;
    boxes.push([a, b, c, d, f, k]);
    for (let j = Math.floor((c - y0) / 2); j < Math.ceil((d - y0) / 2); j++) for (let i = Math.floor((a - X0) / 2); i < Math.ceil((b - X0) / 2); i++) if (j >= 0 && j < ny && i < nx) ras[j * nx + i] = f;
    pix.add(a, b, c, d, side * f, side * Math.min(back, f + 16), k, r(), k === K.STONE || k === K.TERRA ? .2 : .1);
    // second family: bars and small cuboids riding on the face
    if (k !== K.ROOM && k !== K.GREEN) { const m = r() < .75 * small ? r.int(1, 4) : 0; for (let q = 0; q < m; q++) {
      const tall = r.chance(.6), w = tall ? r.range(1, 3.4) : r.range(3, Math.max(3.2, (b - a) * .8)), h = tall ? r.range(5, Math.max(5.5, (d - c) * .8)) : r.range(1.2, 4), x = r.range(a, Math.max(a, b - w)), yy = r.range(c, Math.max(c, d - h)), t = r.range(.5, 3.6);
      const f2 = Math.max(minZ, f - t); pix.add(x, x + w, yy, yy + h, side * f2, side * (f + .5), r.chance(.82) ? k : r.pick([K.DARK, K.STEEL, K.BRONZE, K.GLASS]), r(), .1); } }
  }
  if (plants) for (const [a, b, , d, f, k] of boxes) {
    const over = Math.min(at((a + b) / 2, d + 1), at(a + 1, d + 1), at(b - 1, d + 1)) - f; if (over < 2.4 || r() > plant * 2.2) continue;
    const kind = r.pick(['green', 'green', 'green', 'amber', 'green', 'magenta']), s0 = Math.min(4.6, over * .7);
    for (let x = a + 1; x < b - .5; x += s0 * 1.05) { plants.bush(x, d + s0 * .25, side * (f + s0 * .55), s0 * r.range(.8, 1.35), kind); if (r.chance(.55)) plants.vine(x, d + .3, side * (f - .25), r.range(1.2, 2.2), r.range(1.5, 5.5), side > 0 ? Math.PI : 0, kind); }
    if (over > 5 && r.chance(.55)) plants.tree((a + b) / 2, d, side * (f + over * .5), Math.min(12, over * 1.6), kind);
  }
  return { at, boxes };
}

export function buildGate(walk) {
  const r = rng(700, 7), pix = new Pix(), pale = new Pix(), plants = new Plants(rng(7, 9)), bat = [new Batch(), new Batch(), new Batch()];
  const B = X => bat[Math.max(0, Math.min(2, Math.round(X / 140)))], bx = (m, x0, x1, ...a) => { const i = Math.max(0, Math.min(2, Math.round((x0 + x1) / 280))); bat[i].box(m, x0 - i * 140, x1 - i * 140, ...a); };
  for (const s of [-1, 1]) {
    // jambs, thickening in tiers to the water
    pixelWall(r, pix, plants, { side: s, X0: -66, X1: 130, y0: 12, y1: 412, F: faceZ, big: [9, 40], amp: 4.6, dark: .50, minZ: 51, plant: .5 });
    pixelWall(r, pix, plants, { side: s, X0: -66, X1: 130, y0: -8, y1: 12, F: () => 85, big: [12, 12], amp: 1.5, dark: .5, plant: 0, minZ: 84, small: .3 });
    // atrium walls, cut by ledges at the city's levels near the canyon
    pixelWall(r, pix, plants, { side: s, X0: 130, X1: 210, y0: 14, y1: 500, F: faceZ, big: [17, 32], amp: 6.5, dark: .42, seedN: 3, plant: .5 });
    pixelWall(r, pix, plants, { side: s, X0: 130, X1: 350, y0: 0, y1: 14, F: () => 89.5, big: [14, 14], amp: 1.2, dark: .3, seedN: 5, plant: 0, minZ: 88.5, small: .15 });
    pixelWall(r, pix, plants, { side: s, X0: 210, X1: 350, y0: 14, y1: 96, F: faceZ, big: [17, 30], amp: 6, dark: .4, seedN: 7, plant: .5 });
    for (let k = 1; k <= 4; k++) {
      const y = k * 100;
      pixelWall(r, pix, null, { side: s, X0: 210, X1: 350, y0: y, y1: y + 14, F: () => 62, big: [16, 14], amp: 1.4, dark: .35, seedN: 11 + k, small: .1, minZ: 60.5 });
      pixelWall(r, pix, plants, { side: s, X0: 210, X1: 350, y0: y + 14, y1: y + 96 + (k === 4 ? 4 : 0), F: faceZ, big: [17, 30], amp: 6, dark: .4, seedN: 13 + k, plant: .5, minZ: 34 });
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
    walk.wall(-70, 130, 0, 12, s * 83.6, s * 97); walk.wall(130, 350, 0, 14, s * 88, s * 97);
    // roof edge parkland
    for (let x = -62; x < 348; x += r.range(5, 9)) { plants.tree(x, 500, s * r.range(x < 130 ? 50 : 66, 94), r.range(6, 12), r.pick(['green', 'green', 'amber'])); plants.bush(x + 2, 500.4, s * r.range(60, 96), r.range(1, 2)); }
  }
  // the head: a hanging field of cuboids with a ragged, corbelled underside
  const plan = []; split(r, -66, HEAD_X1, -98, 98, [11, 13], plan, 1, 1);
  for (const [a, b, c, d] of plan) {
    const X = (a + b) / 2, z = (c + d) / 2, az = Math.abs(z), clear = az < 5.5 + (d - c) / 2 && X > -6;    // keep the skybridge free
    const n = noise(X / 17 + 40, z / 17 + 40); let y = soffit(X, z) - (n - .35) * 26 - r() * 9; const root = X > 8 && X < 52 && az < 36; if (clear) y = Math.max(y, 411); if (root) y = Math.max(y, 409); const vista = X >= 52 && az < 30; if (vista) y = Math.max(y, 410 + Math.round(6 * n));    // the towers stay in view from the skybridge y = Math.round(y);
    const u = r(), k = u < .40 ? K.DARK : u < .60 ? K.BRONZE : u < .70 ? K.TERRA : u < .84 ? K.STEEL : u < .93 ? K.GLASS : K.ROOM;
    pix.add(a, b, y, y + 62, c, d, k, r(), .14);
    if (!clear && !root && !vista) { const m = r.int(1, 3); for (let q = 0; q < m; q++) { const w = r.range(1.2, 4), l = r.range(1.2, 4), x = r.range(a, b - Math.min(w, b - a)), zz = r.range(c, d - Math.min(l, d - c)); pix.add(x, x + w, y - r.range(1, 9), y + 1, zz, zz + l, r.pick([K.DARK, K.DARK, K.BRONZE, K.STEEL, K.GLASS]), r(), .1); } }
    if (r.chance(.10) && az > 14) for (let q = 0; q < 3; q++) plants.vine(r.range(a, b), y + 1, r.range(c, d), 2.2, r.range(4, 12), r() * 6, r.pick(['green', 'amber']));
  }
  // solid top of the head, with the inland face stepped
  pix.add(-66, 128, 452, 499, -97, 97, K.DARK, .2, 0); bx(M.lawn, -66, 70, 499, 500, -97, 97); bx(M.lawn, 70, 130, 499, 500, -97, 97);
  { const c = []; split(r, -97, 97, 404, 500, [15, 26], c); for (const [a, b, y0, y1] of c) { const low = Math.abs((a + b) / 2) < 34 ? 413 : 0; if (y1 <= low + 2) continue; const u = r(), t = r.range(0, 7); const k = u < .3 ? K.DARK : u < .5 ? K.BRONZE : u < .7 ? K.STEEL : u < .85 ? K.GLASS : u < .92 ? K.ROOM : K.GREEN; pix.add(120, 129 + t, Math.max(y0, low, 408 - 30 * Math.pow(Math.min(1, Math.abs(a + b) / 124), 2)), y1, a, b, k, r(), .14); } }
  for (let i = 0; i < 46; i++) { const x = r.range(-58, 122), z = r.range(-88, 88); plants.tree(x, 500, z, r.range(6, 13), r.pick(['green', 'green', 'green', 'amber'])); }
  frame(pale, rng(41, 3));
  return { pix, pale, plants, bat };
}

// Outer face of the portal: pale blue-white steel cuboids layered like a picture frame.
function frame(p, r) {
  const put = (x0, y0, y1, z0, z1, k = K.PALE) => { const sd = r(); for (const s of [-1, 1]) p.add(x0, -64, y0, y1, s * z0, s * z1, k, sd, 0); }, mid = (x0, y0, y1, z, k = K.PALE) => p.add(x0, -64, y0, y1, -z, z, k, r(), 0);
  // uprights: a tall outer plate, then plates stepping in towards the opening
  put(-74, -8, 500, 88, 101.5); put(-79, 208, 498, 82, 99.5); put(-83, 330, 505, 76, 103); put(-77, 96, 236, 84, 102.5); put(-80, 12, 120, 86, 100.6); put(-76, 0, 64, 80, 90);
  put(-86, 402, 508, 70, 98); put(-88, 356, 420, 79, 93); put(-82, 262, 300, 78, 88); put(-85, 176, 214, 83, 104.5); put(-78, 40, 176, 80, 87); put(-84, 118, 128, 74, 105); put(-83, 334, 342, 70, 105.5);
  // lintel: deep plates with tabs hanging over the dark field behind
  mid(-74, 452, 500, 98); mid(-79, 470, 505, 64); put(-88, 448, 503, 42, 72); put(-84, 428, 498, 30, 47); put(-90, 456, 509, 18, 34); put(-82, 436, 470, 12, 23); mid(-86, 474, 511, 13); mid(-92, 440, 492, 4.5, K.DARK);
  put(-86, 414, 452, 56, 66); put(-81, 404, 440, 66, 80); put(-92, 462, 478, 48, 60, K.DARK); put(-91, 486, 490, 8, 86); put(-93, 432, 446, 84, 92, K.DARK);
  for (const [y0, y1, z0, z1] of [[20, 90, 76, 81], [70, 150, 74, 79], [140, 236, 76, 80], [220, 330, 74, 78], [300, 398, 70, 75]]) put(-72, y0, y1, z0, z1, K.STEEL);
  // thin slats and small plates, mirrored left and right
  for (let i = 0; i < 46; i++) { const y = r.range(0, 1) < .25 ? r.range(440, 480) : r.range(4, 420), up = y < 430, z = up ? r.range(74, 98) : r.range(6, 92), tall = r.chance(.72), w = tall ? r.range(.8, 3) : r.range(4, 12), h = tall ? r.range(10, 58) : r.range(1, 5); put(-r.range(76, 91), y, Math.min(y + h, 507), z, Math.min(z + w, 103), r.chance(.85) ? K.PALE : K.STEEL); }
}
