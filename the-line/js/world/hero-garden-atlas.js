// Leaf textures of the garden district, painted once on a canvas at start-up:
//  atlas()    4 x 4 cells of neutral sprays, curtains and impostors, tinted per plant
//  leafTile() a repeating mat of climbing leaves for walls: r light, g height, b leaf lottery
import * as THREE from 'three';
import { rng } from '../core/rng.js';

export const CELL = { broad: 0, fine: 1, maple: 2, ivy: 3, curtain: 4, strands: 5, grass: 6, fern: 7, bark: 8, mass: 9, crown: 10, strap: 11, twig: 12, dome: 13, litter: 14, flower: 15 };
export const COLS = 4, ROWS = 4, TAU = 6.2831853;

/** One simple leaf from (x, y), length L, half width W, pointing up when a = 0; k is its brightness, w its warmth. */
function leaf(g, x, y, L, W, a, k, w = 0) {
  const c = Math.cos(a), s = Math.sin(a), t = 255 * Math.min(1, k), P = (px, py) => [x + px * c - py * s, y + px * s + py * c];
  const [x1, y1] = P(W, -L * .3), [x2, y2] = P(W * .7, -L * .75), [x3, y3] = P(0, -L), [x4, y4] = P(-W * .7, -L * .75), [x5, y5] = P(-W, -L * .3);
  g.fillStyle = `rgb(${t * (.90 + w * .10)},${t * (.98 - w * .05)},${t * (.74 - w * .16)})`; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x1, y1, x2, y2, x3, y3); g.bezierCurveTo(x4, y4, x5, y5, x, y); g.fill();
  g.fillStyle = `rgba(0,0,0,.16)`; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x1, y1, x2, y2, x3, y3); g.fill();      // one half turned away from the light
}
const lobed = (g, x, y, L, a, k, w) => { for (const [b, s] of [[1.45, .5], [-1.45, .5], [.75, .8], [-.75, .8], [0, 1]]) leaf(g, x, y, L * s, L * .17, a + b, k, w); };
const ivyLeaf = (g, x, y, L, a, k, w) => { for (const [b, s] of [[1.1, .62], [-1.1, .62], [0, 1]]) leaf(g, x, y, L * s, L * .30, a + b, k, w); };

export function atlas(size) {
  const C = size / COLS, cv = document.createElement('canvas'); cv.width = size; cv.height = C * ROWS; const g = cv.getContext('2d'), r = rng(31, 7);
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % COLS) * C, Math.floor(i / COLS) * C, C, C); g.clip(); g.translate((i % COLS) * C, Math.floor(i / COLS) * C); g.scale(C / 512, C / 512); f(); g.restore(); };
  const stem = (pts, w, col = '#4b4133') => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.stroke(); };
  /** twigs that fork outwards from the middle and carry leaves all along: no loose leaf anywhere */
  const spray = (arms, per, fn, R = 236, off = 13) => {
    const all = []; for (let i = 0; i < arms; i++) { const a = i / arms * TAU + r.range(-.25, .25), len = R * r.range(.68, 1), bend = r.range(-.5, .5), q = []; for (let j = 0; j <= 8; j++) { const t = j / 8, b = a + bend * t; q.push([256 + Math.cos(b) * len * t, 256 + Math.sin(b) * len * t, b]); } all.push(q); }
    for (const q of all) stem(q.map(p => [p[0], p[1]]), 2.4);
    const put = []; for (const q of all) for (let j = 0; j < per; j++) { const t = Math.pow(r(), .75), i = Math.min(7, Math.floor(t * 8)), f = t * 8 - i, x = q[i][0] + (q[i + 1][0] - q[i][0]) * f, y = q[i][1] + (q[i + 1][1] - q[i][1]) * f; put.push([x + r.range(-off, off), y + r.range(-off, off), q[i][2], t]); }
    put.forEach(([x, y, a, t], i) => fn(x, y, a + 1.57 + (r.chance(.5) ? 1 : -1) * r.range(.2, 1.25), (.34 + .42 * i / put.length + .20 * t - .12 * y / 512) * r.range(.72, 1.2), r()));
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  cell(CELL.broad, () => spray(19, 32, (x, y, a, k, w) => leaf(g, x, y, r.range(16, 27), r.range(5, 8), a, k, w), 226, 40));
  cell(CELL.fine, () => spray(23, 42, (x, y, a, k, w) => leaf(g, x, y, r.range(12, 21), r.range(3.6, 5.8), a, k, w), 232, 32));
  cell(CELL.maple, () => spray(17, 62, (x, y, a, k, w) => lobed(g, x, y, r.range(10, 16), a, k, w), 226));
  cell(CELL.ivy, () => { const put = []; for (let i = 0; i < 620; i++) { const a = r() * TAU, d = Math.pow(r(), .6) * (205 + 34 * Math.sin(a * 5 + 1) * Math.sin(a * 3)); put.push([256 + Math.cos(a) * d, 256 + Math.sin(a) * d]); } put.forEach(([x, y], i) => ivyLeaf(g, x, y, r.range(15, 27), Math.PI + r.range(-.8, .8), (.26 + .62 * i / 620) * r.range(.72, 1.18), r())); });
  // curtains: every strand is one stem from the top edge with leaves along it; lengths differ, so the hem is ragged
  const curtain = (n, l0, l1, L, dens) => { const S = shuffle(Array.from({ length: n }, (_, i) => i)); S.forEach((i, o) => { const x0 = 10 + (i + .5) / n * 492 + r.range(-6, 6), len = 512 * r.range(l0, l1) * (.72 + .28 * Math.sin(i * .9) * Math.sin(i * .37 + 1)), q = []; let x = x0; for (let y = -8; y < len; y += 16) { q.push([x, y]); x += r.range(-2.4, 2.4); } if (q.length < 2) return; stem(q, 2, '#3c3a26'); const lit = .34 + .5 * o / n;
    for (const [px, py] of q) for (let j = 0; j < dens; j++) { const t = py / len, s = 1 - .45 * t; ivyLeaf(g, px + r.range(-7, 7) * s, py + r.range(0, 16), r.range(L * .62, L) * s, Math.PI + r.range(-.95, .95), lit * r.range(.7, 1.22) * (1.06 - .18 * t), r()); } }); };
  cell(CELL.curtain, () => { const put = []; for (let i = 0; i < 420; i++) put.push(i); for (const i of put) ivyLeaf(g, r() * 512, r.range(-6, 120) * r.range(.5, 1), r.range(14, 23), Math.PI + r.range(-.9, .9), (.24 + .4 * i / 420) * r.range(.75, 1.2), r()); curtain(40, .42, 1, 21, 2); });
  cell(CELL.strands, () => curtain(21, .3, .98, 20, 2));
  cell(CELL.grass, () => { for (let i = 0; i < 150; i++) { const x = 256 + r.range(-190, 190), lean = r.range(-90, 90), h = r.range(150, 490), k = r.range(.4, 1) * 255, w = r.range(4, 7), wm = r.chance(.16) ? 1.25 : .95; g.fillStyle = `rgb(${Math.min(255, k * wm)},${k},${k * .62})`; g.beginPath(); g.moveTo(x - w, 512); g.quadraticCurveTo(x - w * .7 + lean * .2, 512 - h * .7, x + lean, 512 - h); g.quadraticCurveTo(x + w * .7 + lean * .2, 512 - h * .7, x + w, 512); g.fill(); } });
  cell(CELL.fern, () => { for (let f = 0; f < 11; f++) { const a = -1.57 + (f - 5) * .30 + r.range(-.08, .08), len = r.range(330, 440), dr = (f - 5) * .06; let x = 256, y = 506, b = a; const k = r.range(.5, .95); for (let j = 0; j < 30; j++) { const t = j / 30, nx = x + Math.cos(b) * len / 30, ny = y + Math.sin(b) * len / 30; stem([[x, y], [nx, ny]], 2.4 * (1 - t) + .8, '#5a5b34'); const L = 62 * Math.sin(Math.PI * Math.min(1, .18 + t * .82)) + 5; for (const e of [-1, 1]) leaf(g, nx, ny, L * r.range(.85, 1), 5.2, b + 1.57 + e * 1.12, k * (.8 + .3 * t) * r.range(.85, 1.1)); x = nx; y = ny; b += dr * .09 + .012 * Math.sign(f - 5 || 1); } } });
  cell(CELL.bark, () => { g.fillStyle = '#8c7e6c'; g.fillRect(0, 0, 512, 512);                                  // broken plates, short fissures between them, pale lichen
    for (let i = 0; i < 1500; i++) { const k = r.range(.72, 1.22), x = r() * 512, y = r() * 512; g.fillStyle = `rgba(${150 * k},${136 * k},${116 * k},.55)`; g.beginPath(); g.ellipse(x, y, r.range(7, 20), r.range(10, 34), r.range(-.25, .25), 0, TAU); g.fill(); }
    for (let i = 0; i < 620; i++) { let x = r() * 512, y = r() * 512; const q = [[x, y]]; for (let j = 0; j < 4; j++) { x += r.range(-7, 7); y += r.range(5, 14); q.push([x, y]); } stem(q, r.range(1.2, 3.6), `rgba(62,52,42,${r.range(.25, .7)})`); }
    for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(178,180,152,${r.range(.12, .4)})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, r.range(5, 24), r.range(5, 20), r(), 0, TAU); g.fill(); } });
  cell(CELL.mass, () => { g.fillStyle = '#14160e'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 2600; i++) leaf(g, r() * 512, r() * 512, r.range(14, 25), r.range(4.5, 7.5), r() * TAU, (.10 + .62 * i / 2600) * r.range(.65, 1.2), r()); });
  // impostors: overlapping leaf clouds, each lit from above and dark below
  const clouds = (list, n, L) => { for (const [cx, cy, R] of list) { g.fillStyle = 'rgba(22,24,15,1)'; g.beginPath(); g.ellipse(cx, cy + R * .1, R * .8, R * .66, 0, 0, TAU); g.fill(); for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * r.range(.9, 1.08), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * .82, h = .5 - (y - cy) / (2 * R); leaf(g, x, y, r.range(L * .6, L), L * .27, r() * TAU, (.13 + .70 * Math.max(0, h) ** 1.15) * (.6 + .5 * i / n) * r.range(.75, 1.2), r()); } } };
  cell(CELL.crown, () => { stem([[250, 512], [256, 300]], 15); stem([[256, 380], [150, 240]], 8); stem([[256, 370], [370, 230]], 8); clouds([[150, 300, 92], [372, 290, 98], [262, 318, 96], [104, 214, 86], [410, 208, 86], [200, 196, 104], [322, 190, 104], [258, 112, 104], [160, 122, 74], [356, 116, 70]], 420, 16); });
  cell(CELL.dome, () => clouds([[110, 400, 108], [400, 404, 106], [256, 420, 120], [180, 300, 116], [340, 296, 116], [256, 200, 112], [130, 250, 60], [396, 236, 58]], 430, 19));
  cell(CELL.strap, () => { for (let i = 0; i < 5; i++) { const x = 52 + i * 102, k = r.range(.6, .95) * 255; g.fillStyle = `rgb(${k * .86},${k},${k * .66})`; g.beginPath(); g.moveTo(x - 15, 512); g.quadraticCurveTo(x - 30, 230, x, 4); g.quadraticCurveTo(x + 30, 230, x + 15, 512); g.fill(); g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + 1, 230, x, 4); g.quadraticCurveTo(x + 30, 230, x + 15, 512); g.fill(); } });
  cell(CELL.twig, () => { for (let b = 0; b < 7; b++) { const a = -1.57 + (b - 3) * .21 + r.range(-.08, .08), len = r.range(330, 500), q = []; let x = 256, y = 512, h = a; for (let j = 0; j <= 20; j++) { q.push([x, y]); x += Math.cos(h) * len / 20; y += Math.sin(h) * len / 20; h += r.range(-.06, .06); } stem(q, 3); q.forEach(([px, py], j) => { if (j > 2) for (let m = 0; m < 6; m++) leaf(g, px + r.range(-9, 9), py + r.range(-9, 9), r.range(20, 34), r.range(6, 9.5), a + 1.57 + (m % 2 ? 1 : -1) * r.range(.35, 1.2), r.range(.45, 1) * (.6 + .4 * j / 20), r()); }); } });
  cell(CELL.litter, () => { for (let i = 0; i < 90; i++) lobed(g, r.range(30, 482), r.range(30, 482), r.range(12, 24), r() * TAU, r.range(.4, .95), r()); });
  cell(CELL.flower, () => { spray(15, 40, (x, y, a, k, w) => leaf(g, x, y, r.range(15, 26), r.range(5, 8), a, k * .62, w), 220); for (let i = 0; i < 150; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 214, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d; for (let j = 0; j < 5; j++) leaf(g, x, y, 11, 5, j * 1.257, 1.25, 0); } });
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}

export function leafTile(size = 512) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'), r = rng(77, 3), n = 2300; g.fillStyle = '#0c0400'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) { const x = r() * size, y = r() * size, L = size / 512 * r.range(17, 31), a = Math.PI + r.range(-.95, .95), h = i / n, lum = (.16 + .66 * h) * r.range(.68, 1.2), b = Math.floor(r() * 255);
    for (const ox of x < L * 1.2 ? [0, size] : x > size - L * 1.2 ? [0, -size] : [0]) for (const oy of y < L * 1.2 ? [0, size] : y > size - L * 1.2 ? [0, -size] : [0]) for (const [d, s] of [[1.1, .62], [-1.1, .62], [0, 1]]) {
      const px = x + ox, py = y + oy, c = a + d, l = L * s, w = L * .30, X = Math.cos(c), Y = Math.sin(c), P = (u, v) => [px + u * X - v * Y, py + u * Y + v * X];
      for (const [e, k] of [[1, 1.08], [-1, .84]]) { g.fillStyle = `rgb(${Math.min(255, 255 * lum * k)},${255 * (.12 + .85 * h)},${b})`; g.beginPath(); g.moveTo(px, py); const q = [...P(e * w, -l * .3), ...P(e * w * .7, -l * .75), ...P(0, -l)]; g.bezierCurveTo(...q); g.fill(); } } }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
