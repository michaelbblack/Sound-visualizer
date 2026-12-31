// One underground station, reused at all 49 stops. Local axes: x along the line,
// y = 0 at the platforms (48 m below the canyon floor), z across. The hall is
// point-symmetric, so only the half z > 0 is modelled and drawn twice.
//
//   z  0 - 5.45   express track (centre 3.6)      5.45 - 19.55  island platform
//     19.55 - 23.25 local track (centre 21.4)     23.25 - 44    lift concourse
//     44 - 48     shafts of the lift hub in a light well; core tower at |x| < 9
import * as THREE from 'three';
import { mat, setReversed } from './rail-materials.js';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { Mesher, C } from './rail-geometry.js';
import { regionUV } from './rail-signs.js';
import { crowd } from './rail-people.js';
import { M } from '../materials.js';
import { rng } from '../core/rng.js';

export const HALL = 124, TOP = 21, DEPTH = 48;
export const TRACKS = [-21.4, -3.6, 3.6, 21.4];          // platforms 1-4; trains on z > 0 run inland
export const COLS = [-98, -70, -42, -14, 14, 42, 70, 98], COL_Z = 12.5;
export const BRIDGE_X = 28, BRIDGE_W = 4.5, BRIDGE_Y = 6.6, BRIDGE_Z = 33;
const TAN = .57735, STAIR_L = BRIDGE_Y / TAN;
const LANES = [[14.2, 17.2], [27.6, 30.6]];
export const DOORS = Array.from({ length: 8 }, (_, k) => -87.5 + 25 * k).flatMap(x => [x - 8.2, x + 8.2]);
const PSD = [5.75, 19.25, 23.55], PSD_TRACK = [2, 3, 3];
export const LIFT_X = Array.from({ length: 11 }, (_, k) => 16 + 4.4 * k).flatMap(x => [-x, x]);
// the long escalators: x 112 at the platform to x 29 at the canyon floor
export const ESC = { x0: 112, x1: 29, z0: 34, z1: 42, lanes: [35.2, 37, 39, 40.8], slope: DEPTH / 83 };
export const escY = x => Math.min(DEPTH, Math.max(0, (ESC.x0 - x) * ESC.slope));

const rot = new THREE.Matrix4().makeRotationY(Math.PI), HALVES = [new THREE.Matrix4(), rot];
const flare = y => { const u = Math.min(1, Math.max(0, (y - 7) / 14)); return .95 + 11.55 * (1 - Math.sqrt(1 - u * u)); };

function column() {
  const m = new Mesher(), prof = [[1.25, 0], [1.25, .35], [1.0, .42], [.95, .8]];
  for (let i = 0; i <= 26; i++) { const y = i < 3 ? .8 + i * 2.07 : 7 + 14 * Math.sin((i - 3) / 23 * Math.PI / 2); if (i) prof.push([flare(y), y]); }
  m.lathe('metal', 0, 0, prof.slice(0, 4), 40, C.bronze); m.lathe('vault', 0, 0, prof.slice(3), 56, C.white);
  // palm ribs under the flare
  for (let k = 0; k < 28; k++) {
    const a = (k + .5) / 28 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), w = .045, P = [];
    for (let i = 0; i <= 13; i++) { const y = 3.2 + (i < 3 ? i * 1.6 : 0) + (i >= 3 ? 3.8 + 13.97 * Math.sin((i - 3) / 10 * Math.PI / 2) : 0); P.push([flare(y), y]); }
    for (let i = 0; i < P.length - 1; i++) {
      const at = (j, off, side) => { const p = P[j], q = P[Math.min(j + 1, 13)], o = P[Math.max(j - 1, 0)], dr = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dr, dy), d = off * (.07 + .26 * j / 13), r = p[0] + dy / l * d, y = p[1] - dr / l * d; return [c * r - s * w * side, y, s * r + c * w * side]; };
      m.quad('metal', at(i, 0, 1), at(i, 1, 1), at(i + 1, 1, 1), at(i + 1, 0, 1), C.bronze); m.quad('metal', at(i, 1, -1), at(i, 0, -1), at(i + 1, 0, -1), at(i + 1, 1, -1), C.bronze);
      m.quad('metal', at(i, 1, 1), at(i, 1, -1), at(i + 1, 1, -1), at(i + 1, 1, 1), C.bronze);
    }
  }
  return m;
}
const AISLE = [[25, 21.03], [30, 20.95], [34, 20.6], [37.5, 19.95], [40.5, 19], [42.4, 18.15], [43.6, 17.4]];

function halfHall(coreBuilt) {
  const m = new Mesher(), H = HALL;
  // platforms, edges and track beds
  for (const [a, b] of [[5.45, 19.55], [23.25, 40]]) m.alongX('floor', [[b, 0], [a, 0]], -H, H, C.white, 31);
  for (const [a, b] of coreBuilt ? [[-H, -9], [9, H]] : [[-H, H]]) m.alongX('floor', [[48, 0], [40, 0]], a, b, C.white, 31);
  for (const [z, d] of [[5.45, -1], [19.55, 1], [23.25, -1]]) m.alongX('matte', d < 0 ? [[z, 0], [z, -1.25]] : [[z, -1.25], [z, 0]], -H, H, C.concrete);
  m.alongX('matte', [[5.45, -1.25], [0, -1.25]], -H, H, C.bed); m.alongX('matte', [[23.25, -1.25], [19.55, -1.25]], -H, H, C.bed);
  for (const zc of [3.6, 21.4]) for (const s of [-1, 1]) { m.box('matte', -H, H, -1.25, -.62, zc + s * 1.05 - .2, zc + s * 1.05 + .2, C.concrete, 'b'); m.box('metal', -H, H, -.62, -.58, zc + s * 1.05 - .16, zc + s * 1.05 + .16, C.steel, 'b'); }
  // centre line between the express tracks: a low light blade
  m.box('metal', -H, H, -1.25, .35, 0, .12, C.bronzeDark, 'bn'); m.box('glow', -H, H, .35, .42, 0, .06, [3, 2.3, 1.4], 'bn');
  // vault
  m.alongX('vault', [[0, 21.03], [25, 21.03]], -H, H, C.white, 40); m.alongX('vault', AISLE, -H, 75, C.white, 40, true); m.alongX('vault', AISLE, 90, H, C.white, 40, true);
  m.alongX('vault', AISLE.slice(0, 2).concat([[33.5, 20.65]]), 75, 90, C.white); m.alongX('vault', [[42.5, 18.1], [43.6, 17.4]], 75, 90, C.white);
  m.alongX('metal', [[43.55, 17.35], [43.62, 17.35], [43.62, 34]], -H, H, C.bronze); m.alongX('metal', [[43.5, 17.75], [43.5, 17.35], [43.6, 17.35]], -H, H, C.bronze);
  for (let k = -35; k <= 35; k++) { const x = k * 3.5, cut = x > 74 && x < 91, L = cut ? AISLE.slice(0, 2).concat([[33.5, 20.65]]) : AISLE, w = .06;
    for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1], d = .42;
      m.quad('metal', [x - w, a[1] - d, a[0]], [x - w, a[1], a[0]], [x - w, b[1], b[0]], [x - w, b[1] - d, b[0]], C.bronze); m.quad('metal', [x + w, a[1], a[0]], [x + w, a[1] - d, a[0]], [x + w, b[1] - d, b[0]], [x + w, b[1], b[0]], C.bronze); m.quad('metal', [x - w, a[1] - d, a[0]], [x - w, b[1] - d, b[0]], [x + w, b[1] - d, b[0]], [x + w, a[1] - d, a[0]], C.bronze); } }
  m.box('metal', -H, H, 20.45, 21.03, 24.9, 25.1, C.bronze, 't');
  // outer wall of the light well, core tower, end walls with tunnel mouths
  m.alongX('stone', [[48, 34], [48, 0]], -H, H, C.stone, 31); m.alongX('glow', [[43.6, 34], [48, 34]], -H, H, [1.9, 1.95, 1.95]);
  if (!coreBuilt) m.box('stone', -9, 9, 0, 34, 44.15, 48, C.stone, 'bt');      // lifts.js builds the core's own lift front
  m.box('stone', -13.4, -9, 0, 17.4, 44.0, 48, C.stone, 'bt'); m.box('stone', 9, 13.4, 0, 17.4, 44.0, 48, C.stone, 'bt'); for (const s of [-1, 1]) m.box('stone', s > 0 ? 62.6 : -H, s > 0 ? H : -62.6, 0, 17.4, 44.0, 48, C.stone, 'bt');
  const ends = [[0, 6.95, 4.9], [6.95, 18.05, 0], [18.05, 24.75, 4.9], [24.75, 48, 0]];
  for (const s of [-1, 1]) for (const [z0, z1, y0] of ends) { const a = [s * H, y0 || -1.25, z0], b = [s * H, y0 || -1.25, z1], c = [s * H, 34, z1], d = [s * H, 34, z0]; s > 0 ? m.quad('stone', a, b, c, d, C.stone) : m.quad('stone', b, a, d, c, C.stone); }
  for (const s of [-1, 1]) for (const [z0, z1] of [[0, 6.95], [18.05, 24.75]]) { const x0 = Math.min(s * H, s * (H - .5)), x1 = x0 + .5; m.box('metal', x0, x1, 4.6, 5.0, z0, z1 + .3, C.bronze); m.box('metal', x0, x1, -1.25, 4.6, z1, z1 + .3, C.bronze); if (z0) m.box('metal', x0, x1, -1.25, 5, z0 - .3, z0, C.bronze); m.box('glow', x0 + .2, x1 - .2, 4.56, 4.6, z0 + .3, z1 - .3, [2.4, 1.9, 1.2]); }
  // the tunnels are horseshoes, the mouths are square: fill the corners between them
  for (const s of [-1, 1]) for (const c of [3.6, 21.4]) for (let i = 0; i < 24; i++) { const z = k => c - 3.36 + 6.72 * k / 24, arch = v => { const u = (v - c) / 3.28; return Math.abs(u) >= 1 ? (c < 9 && v < c ? 3.1 : -1.25) : 2.2 + 3.5 * Math.sqrt(1 - u * u); }, za = z(i), zb = z(i + 1), ya = Math.min(4.95, arch(za)), yb = Math.min(4.95, arch(zb)), x = s * (H + .02); if (ya > 4.94 && yb > 4.94) continue;
    s > 0 ? m.quad('matte', [x, ya, za], [x, yb, zb], [x, 4.95, zb], [x, 4.95, za], C.concrete) : m.quad('matte', [x, yb, zb], [x, ya, za], [x, 4.95, za], [x, 4.95, zb], C.concrete); }
  // the station's name across the end walls
  for (const s of [-1, 1]) { const x = s * (H - .12), y = 8.2, h = 2.4, w = h * 8, zs = [3.5, 3.5 + w]; m.box('metal', s > 0 ? x : -H, s > 0 ? H : x, y - .15, y + h + .15, zs[0] - .15, zs[1] + .15, C.bronzeDark); const q = x - s * .01; s > 0 ? m.quad('sign', [q, y, zs[0]], [q, y, zs[1]], [q, y + h, zs[1]], [q, y + h, zs[0]], C.white, regionUV('name')) : m.quad('sign', [q, y, zs[1]], [q, y, zs[0]], [q, y + h, zs[0]], [q, y + h, zs[1]], C.white, regionUV('name')); }
  // platform screen doors
  PSD.forEach((z, r) => {
    const uvRow = (PSD_TRACK[r]), v1 = 1 - uvRow / 4 - .004, v0 = 1 - (uvRow + 1) / 4 + .004, face = r === 1 ? -1 : 1;   // side the passengers stand on
    m.box('metal', -122, 122, 2.28, 2.36, z - .16, z + .16, C.bronzeDark); m.box('metal', -122, 122, 2.36, 2.92, z - .13, z + .13, C.dark, 'b'); m.box('metal', -122, 122, 2.92, 2.97, z - .16, z + .16, C.bronze);
    m.box('glow', -122, 122, 2.265, 2.285, z + face * .15 - .02, z + face * .15 + .02, [2.6, 2.1, 1.5]);
    for (let k = 0; k < 8; k++) { const x = -100 + 25 * k, a = x + 4, b = x + 21, zz = z + face * .135, y0 = 2.38, y1 = 2.9; face > 0 ? m.quad('strip', [a, y0, zz], [b, y0, zz], [b, y1, zz], [a, y1, zz], C.white, [0, v0, 1, v0, 1, v1, 0, v1]) : m.quad('strip', [b, y0, zz], [a, y0, zz], [a, y1, zz], [b, y1, zz], C.white, [0, v0, 1, v0, 1, v1, 0, v1]); }
    const edges = [-122, ...DOORS.slice().sort((a, b) => a - b).flatMap(d => [d - .78, d + .78]), 122];
    for (let i = 0; i < edges.length; i += 2) { const a = edges[i], b = edges[i + 1], n = Math.max(1, Math.round((b - a) / 2.6));
      m.quad('glass', [a, .16, z], [b, .16, z], [b, 2.28, z], [a, 2.28, z], [.05, .02, 0]); m.box('metal', a, b, 0, .16, z - .05, z + .05, C.bronzeDark, 'b');
      for (let j = 0; j <= n; j++) { const x = a + (b - a) * j / n, w = j === 0 || j === n ? .06 : .025; m.box('metal', x - w, x + w, .16, 2.28, z - .06, z + .06, j === 0 || j === n ? C.bronze : C.bronze, 'tb'); } }
    // each doorway: a lit lintel, and a frosted band across the fixed panes between them
    for (const d of DOORS) m.box('glow', d - .7, d + .7, 2.20, 2.245, z + face * .10 - .012, z + face * .10 + .012, [3.4, 3.2, 2.8]);
    for (let i = 0; i < edges.length; i += 2) for (const [y0, y1] of [[.92, 1.06], [1.12, 1.15]]) m.quad('glass', [edges[i], y0, z + .012], [edges[i + 1], y0, z + .012], [edges[i + 1], y1, z + .012], [edges[i], y1, z + .012], [.42, .55, 0]);
  });
  // two bridges over the tracks, with stairs to the island and to the concourse
  for (const bx of [-BRIDGE_X, BRIDGE_X]) {
    const a = bx - BRIDGE_W, b = bx + BRIDGE_W, Z = BRIDGE_Z;
    m.alongX('floor', [[Z, BRIDGE_Y], [0, BRIDGE_Y]], a, b, C.white); m.quad('timber', [a, 5.85, 0], [b, 5.85, 0], [b, 5.85, Z], [a, 5.85, Z], C.white);
    m.box('metal', a - .12, a, 5.75, 6.72, 0, Z, C.bronze); m.box('metal', b, b + .12, 5.75, 6.72, 0, Z, C.bronze); m.box('metal', a - .12, b + .12, 5.75, 6.72, Z, Z + .12, C.bronze);
    for (let k = -1; k <= 1; k++) m.quad('glow', [bx + k * 3 - .06, 5.84, .3], [bx + k * 3 + .06, 5.84, .3], [bx + k * 3 + .06, 5.84, Z - .3], [bx + k * 3 - .06, 5.84, Z - .3], [2.6, 1.9, 1.1]);
    const rail = (x, z0, z1) => { m.quad('glass', [x, 6.72, z0], [x, 6.72, z1], [x, 7.68, z1], [x, 7.68, z0], [.03, .03, 0]); m.box('metal', x - .03, x + .03, 7.68, 7.74, z0, z1, C.bronze); };
    for (const x of [a - .06, b + .06]) { rail(x, 0, LANES[0][0]); rail(x, LANES[0][1], LANES[1][0]); rail(x, LANES[1][1], Z); }
    m.quad('glass', [a, 6.72, Z + .06], [b, 6.72, Z + .06], [b, 7.68, Z + .06], [a, 7.68, Z + .06], [.03, .03, 0]); m.box('metal', a, b, 7.68, 7.74, Z + .03, Z + .09, C.bronze);
    for (const s of [-1, 1]) for (const [z0, z1] of LANES) {
      const X = t => bx + s * (BRIDGE_W + t), n = 40, dy = BRIDGE_Y / n, dx = STAIR_L / n;
      for (let i = 0; i < n; i++) { const xa = X(i * dx), xb = X((i + 1) * dx), y = BRIDGE_Y - (i + 1) * dy, l = Math.min(xa, xb), r = Math.max(xa, xb);
        m.quad('floor', [l, y + dy * .5, z1], [r, y + dy * .5, z1], [r, y + dy * .5, z0], [l, y + dy * .5, z0], C.white); s > 0 ? m.quad('matte', [xb, y - dy * .5, z1], [xb, y - dy * .5, z0], [xb, y + dy * .5, z0], [xb, y + dy * .5, z1], C.cream) : m.quad('matte', [xb, y - dy * .5, z0], [xb, y - dy * .5, z1], [xb, y + dy * .5, z1], [xb, y + dy * .5, z0], C.cream); }
      const p = (t, off, z) => [X(t), Math.max(0, BRIDGE_Y - t * TAN + off), z], side = (mt, z, o0, o1, col, w = .06) => { for (const e of [-1, 1]) { const zz = z + e * w, A = p(0, o0, zz), B = p(STAIR_L, o0, zz), Q = p(STAIR_L, o1, zz), D = p(0, o1, zz); (e * s > 0) ? m.quad(mt, A, B, Q, D, col) : m.quad(mt, B, A, D, Q, col); } const A = p(0, o1, z - w), B = p(STAIR_L, o1, z - w), Q = p(STAIR_L, o1, z + w), D = p(0, o1, z + w); s > 0 ? m.quad(mt, D, Q, B, A, col) : m.quad(mt, A, B, Q, D, col); };
      for (const z of [z0 - .06, z1 + .06]) { side('metal', z, -.55, .28, C.bronze); const A = p(0, .28, z), B = p(STAIR_L, .28, z), Q = p(STAIR_L, 1.05, z), D = p(0, 1.05, z); m.quad('glass', A, B, Q, D, [.03, .03, 0]); side('metal', z, 1.05, 1.11, C.bronze, .03); }
      { const A = p(0, -.55, z0), B = p(STAIR_L, -.55, z0), Q = p(STAIR_L, -.55, z1), D = p(0, -.55, z1); s > 0 ? m.quad('timber', A, B, Q, D, C.white) : m.quad('timber', D, Q, B, A, C.white); }
    }
  }
  // benches of timber on bronze feet, on the island and against the lift hall
  const bench = (x, z, l) => { m.box('timber', x - l / 2, x + l / 2, .40, .47, z - .26, z + .26, C.white); m.box('timber', x - l / 2, x + l / 2, .47, .53, z - .03, z + .03, C.white, 'b'); for (const k of [-.36, .36]) m.box('metal', x + k * l - .04, x + k * l + .04, 0, .40, z - .2, z + .2, C.bronzeDark, 'tb'); };
  for (const x of BENCH_X) { bench(x - 1.9, COL_Z, 3.2); bench(x + 1.9, COL_Z, 3.2); }
  for (const x of [-98, -84, -70, 98]) bench(x, 42.6, 3.2);
  // displays standing against the inner columns, and on the concourse wall
  const board = (r, x, z, w, y, face) => { const h = w * 1152 / 1024, x1 = x + face * .02; m.box('metal', Math.min(x - face * .3, x), Math.max(x - face * .3, x), 0, y + h + .12, z - w / 2 - .1, z + w / 2 + .1, C.bronzeDark, 'b'); face > 0 ? m.quad('sign', [x1, y, z + w / 2], [x1, y, z - w / 2], [x1, y + h, z - w / 2], [x1, y + h, z + w / 2], C.white, regionUV(r)) : m.quad('sign', [x1, y, z - w / 2], [x1, y, z + w / 2], [x1, y + h, z + w / 2], [x1, y + h, z - w / 2], C.white, regionUV(r)); };
  board('numbers', 12.4, COL_Z, 2.5, .55, -1); board('map', -12.4, COL_Z, 2.5, .55, 1); board('map', 71.6, COL_Z, 2.5, .55, 1); board('numbers', -71.6, COL_Z, 2.5, .55, -1);
  const wall = (r, x, w, y, z = 43.98) => { const h = w * 1152 / 1024; m.box('metal', x - w / 2 - .12, x + w / 2 + .12, y - .12, y + h + .12, z - .03, z + .06, C.bronzeDark); m.quad('sign', [x + w / 2, y, z - .04], [x - w / 2, y, z - .04], [x - w / 2, y + h, z - .04], [x + w / 2, y + h, z - .04], C.white, regionUV(r)); };
  wall('numbers', -68, 4.4, 1.0); wall('map', -74, 4.4, 1.0); wall('numbers', 68, 4.4, 1.0);
  // hanging signs across the platforms, lettered on both sides
  const hang = (r, x, z0, z1, y, h) => { for (const f of [-1, 1]) { const xx = x + f * .07; f > 0 ? m.quad('sign', [xx, y, z1], [xx, y, z0], [xx, y + h, z0], [xx, y + h, z1], C.white, regionUV(r)) : m.quad('sign', [xx, y, z0], [xx, y, z1], [xx, y + h, z1], [xx, y + h, z0], C.white, regionUV(r)); } m.box('metal', x - .06, x + .06, y - .05, y + h + .05, z0 - .05, z1 + .05, C.bronzeDark); for (const z of [z0 + .6, z1 - .6]) m.box('metal', x - .015, x + .015, y + h, 20.9, z - .015, z + .015, C.bronze, 'tb'); };
  hang('name', 56, 8.3, 16.7, 4.3, 1.05); hang('name', -56, 8.3, 16.7, 4.3, 1.05); hang('name', 0, 27, 35.4, 4.6, 1.05);
  hang('express', 49, 6.4, 11.2, 3.35, .6); hang('local', 49, 13.6, 18.4, 3.35, .6); hang('express', -49, 6.4, 11.2, 3.35, .6); hang('local', -49, 13.6, 18.4, 3.35, .6); hang('p3', 6.5, 6.5, 7.4, 3.2, .9); hang('p4', 6.5, 17.6, 18.5, 3.2, .9); hang('p3', -6.5, 6.5, 7.4, 3.2, .9); hang('p4', -6.5, 17.6, 18.5, 3.2, .9);
  hang('escalator', 100, 24.6, 33.4, 4.4, 1.1); hang('lifts', 72, 30, 38, 4.4, 1.0);
  // lift hub: glazed shafts in the light well
  const L = LIFT_X.slice().sort((a, b) => a - b);
  for (const x of L) {
    for (const e of [-1.75, 1.75]) { m.box('metal', x + e - .07, x + e + .07, 0, 34, 44.3, 44.45, C.bronze, 'tb'); m.box('metal', x + e - .05, x + e + .05, 0, 34, 47.4, 47.5, C.bronzeDark, 'tb'); m.quad('glass', [x + e, 0, 44.4], [x + e, 0, 47.4], [x + e, 34, 47.4], [x + e, 34, 44.4], [.03, .02, 0]); }
    for (let y = 3.4; y < 34; y += 3.4) { m.box('metal', x - 1.7, x + 1.7, y - .05, y + .05, 44.32, 44.42, C.bronze); m.box('metal', x - 1.7, x + 1.7, y - .04, y + .04, 47.4, 47.48, C.bronzeDark); }
    m.quad('glass', [x + 1.7, 2.6, 44.36], [x - 1.7, 2.6, 44.36], [x - 1.7, 34, 44.36], [x + 1.7, 34, 44.36], [.03, .02, 0]);
    // landing portal: bronze reveal, glass leaves, light over the door
    m.box('metal', x - 1.7, x - .85, 0, 2.6, 44.2, 44.4, C.bronze, 'b'); m.box('metal', x + .85, x + 1.7, 0, 2.6, 44.2, 44.4, C.bronze, 'b'); m.box('metal', x - 1.7, x + 1.7, 2.6, 3.0, 44.12, 44.42, C.bronzeDark); m.quad('glow', [x + .8, 2.68, 44.11], [x - .8, 2.68, 44.11], [x - .8, 2.74, 44.11], [x + .8, 2.74, 44.11], [4, 3, 1.8]);
    m.quad('glass', [x + .85, 0, 44.3], [x - .85, 0, 44.3], [x - .85, 2.6, 44.3], [x + .85, 2.6, 44.3], [.06, .04, 0]); m.box('metal', x - .02, x + .02, 0, 2.6, 44.27, 44.33, C.bronze, 'b');
    m.quad('metal', [x + 1.7, 0, 47.5], [x - 1.7, 0, 47.5], [x - 1.7, .3, 47.5], [x + 1.7, .3, 47.5], C.dark);
  }
  for (const s of [-1, 1]) { const w = 16.8, y = 3.45, x0 = s > 0 ? 29.6 : -46.4, x1 = x0 + w; m.quad('sign', [x1, y, 44.0], [x0, y, 44.0], [x0, y + 1.05, 44.0], [x1, y + 1.05, 44.0], C.white, regionUV('hub')); m.box('metal', x0 - .05, x1 + .05, y - .05, y + 1.1, 44.02, 44.2, C.bronzeDark); }
  return m;
}
export const BENCH_X = [-84, -56, 0, 56, 84];
/** Where people wait, for one half of the hall: { x, z, yaw, sit }. */
export function waitingSpots(density) {
  const r = rng(61, 9), out = [], put = (x, z, yaw, sit) => out.push({ x, y: sit ? .06 : 0, z, yaw, sit });
  for (const x of BENCH_X) for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) if (r.chance(.42 * density)) { const t = r.chance(.5) ? 1 : -1; put(x + s * 1.9 + k * .95, COL_Z + t * .10, t * Math.PI / 2, true); }
  // loose groups near the platform doors, facing the track or each other
  for (const [z, face] of [[7.3, -1], [17.7, 1], [25.3, -1]]) for (const d of DOORS) if (r.chance(1.1 * density)) { const n = r.int(2, 4); for (let i = 0; i < n; i++) put(d + r.range(-2.4, 2.4), z - face * r.range(-.2, 1.3) , face * Math.PI / 2 + r.range(-.9, .9)); }
  // people standing or crossing between the columns
  for (let i = 0; i < 34 * density; i++) { const x = r.range(-112, 112), z = r.range(9.6, 15.6), a = r.range(0, 6.28); if (Math.abs(z - COL_Z) < .7) continue; put(x, z, a); if (r.chance(.5)) put(x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05, a + Math.PI + r.range(-.4, .4)); }
  // queues for the lifts
  for (const x of LIFT_X) if (r.chance(.6 * density)) { const n = r.int(1, 4); for (let i = 0; i < n; i++) put(x + r.range(-1.2, 1.2), 43.2 - r.range(.2, 3.2), Math.PI / 2 + r.range(-.8, .8)); }
  for (let i = 0; i < 10 * density; i++) { const x = r.range(-60, 60), z = r.range(32, 38); if (Math.abs(x) < 12) continue; const a = r.range(0, 6.28); put(x, z, a); put(x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1, a + Math.PI + r.range(-.4, .4)); }
  // nobody inside a wall, nor in the face of someone starting from the named place (x -6, z 8.6)
  return out.filter(p => p.sit || !stationSolid(p.x, 0, p.z, .3, 1.7) && Math.hypot(p.x + 6, p.z - 8.6) > 3.4);
}

/** Lower end of the long escalators as seen from the hall (drawn at every station). */
function escalatorShaft(m) {
  const { x0, x1, z0, z1, lanes } = ESC, y = escY;
  const slab = (mt, xa, xb, za, zb, oy, up, col) => { const A = [xa, y(xa) + oy, za], B = [xb, y(xb) + oy, za], Cc = [xb, y(xb) + oy, zb], D = [xa, y(xa) + oy, zb]; up ? m.quad(mt, D, Cc, B, A, col) : m.quad(mt, A, B, Cc, D, col); };  // xa < xb
  const wall = (mt, xa, xb, z, o0, o1, dir, col) => { const n = Math.ceil((xb - xa) / 3.5); for (let i = 0; i < n; i++) { const p = xa + (xb - xa) * i / n, q = xa + (xb - xa) * (i + 1) / n, A = [p, y(p) + o0, z], B = [q, y(q) + o0, z], E = [q, y(q) + o1, z], F = [p, y(p) + o1, z]; dir > 0 ? m.quad(mt, A, B, E, F, col) : m.quad(mt, B, A, F, E, col); } };
  const beam = (mt, xa, xb, z, w, o0, o1, col) => { wall(mt, xa, xb, z - w, o0, o1, -1, col); wall(mt, xa, xb, z + w, o0, o1, 1, col); slab(mt, xa, xb, z - w, z + w, o1, true, col); };
  // in the hall
  slab('timber', 75, x0 - 2, z0 - .1, z1 + .1, -1.1, false, C.white); wall('metal', 75, x0, z0 - .1, -1.1, .3, -1, C.bronze); wall('metal', 75, x0, z1 + .1, -1.1, .3, 1, C.bronze);
  wall('metal', 75, 90, 33.4, -1.1, 8.3, -1, C.bronze); wall('metal', 75, 90, 42.6, -1.1, 8.3, 1, C.bronze);
  m.box('metal', 89.7, 90, y(90) + 4.5, 21, 33.4, 42.6, C.bronze);
  // inside: walls of stone panels with light rings, balustrades, belts
  const S = 's:'; const top = 39.5;
  wall(S + 'stone', x1, 90, 33.5, -.2, 1.0, 1, C.stone); wall(S + 'stone', x1, 90, 42.5, -.2, 1.0, -1, C.stone);
  const wallTo = (xa, xb, z, dir) => { const n = Math.ceil((xb - xa) / 3.5); for (let i = 0; i < n; i++) { const p = xa + (xb - xa) * i / n, q = xa + (xb - xa) * (i + 1) / n, c = x => xb <= top ? DEPTH : Math.min(DEPTH - 1.2, y(x) + 4.6), A = [p, y(p) + 1, z], B = [q, y(q) + 1, z], E = [q, Math.max(y(q) + 1, c(q)), z], F = [p, Math.max(y(p) + 1, c(p)), z]; dir > 0 ? m.quad(S + 'stone', A, B, E, F, C.stone) : m.quad(S + 'stone', B, A, F, E, C.stone); } };
  for (const [z, d] of [[33.5, 1], [42.5, -1]]) { wallTo(x1, top, z, d); wallTo(top, 90, z, d); }
  { const n = 14; for (let i = 0; i < n; i++) { const p = top + (90 - top) * i / n, q = top + (90 - top) * (i + 1) / n, c = x => Math.min(DEPTH - 1.2, y(x) + 4.6); m.quad(S + 'metal', [p, c(p), 33.5], [q, c(q), 33.5], [q, c(q), 42.5], [p, c(p), 42.5], C.bronze); } m.quad(S + 'metal', [top, DEPTH - 1.2, 33.5], [top, DEPTH - 1.2, 42.5], [top, DEPTH, 42.5], [top, DEPTH, 33.5], C.bronze); m.quad(S + 'metal', [x1, DEPTH - .4, 42.5], [x1, DEPTH - .4, 33.5], [x1, DEPTH, 33.5], [x1, DEPTH, 42.5], C.bronze); }
  for (let k = 12; k <= 25; k++) { const x = k * 3.5, c = Math.min(DEPTH - 1.2, y(x) + 4.6), g = [5, 3.9, 2.5]; m.box(S + 'glow', x - .05, x + .05, y(x) + 1, c, 33.5, 33.54, g); m.box(S + 'glow', x - .05, x + .05, y(x) + 1, c, 42.46, 42.5, g); m.box(S + 'glow', x - .05, x + .05, c - .05, c, 33.5, 42.5, g); }
  const both = (fn) => { fn('', 90, x0 - .4); fn(S, x1, 90); };
  both((s, a, b) => {
    for (const z of [z0 + .1, 36.1, 37.9, 38.1, 39.9, z1 - .1]) { beam(s + 'metal', a, b, z, .1, -.15, .12, C.bronzeDark); const A = [a, y(a) + .12, z], B = [b, y(b) + .12, z], E = [b, y(b) + .88, z], F = [a, y(a) + .88, z]; m.quad(s + 'glass', A, B, E, F, [.04, .03, 0]); beam(s + 'metal', a, b, z, .045, .88, .95, C.dark); }
    slab(s + 'matte', a, b, z0, z1, -.22, true, C.dark); slab(s + 'glow', a, b, z0 - .3, z0 - .24, .05, true, [2, 1.5, 1]);
    slab(s + 'metal', a, b, 33.5, z0, 0, true, C.steel); slab(s + 'metal', a, b, z1, 42.5, 0, true, C.steel); slab(s + 'metal', a, b, 37.9, 38.1, .1, true, C.steel);
  });
  for (const z of lanes) m.box('metal', x0 - .5, x0 + .9, .005, .02, z - .55, z + .55, C.steel);
}
/** Steps of two lanes (up or down), drawn moving by shifting the mesh within one step. */
export const STEP = .4;
function belt(zs) {
  const m = new Mesher(), n = Math.floor((ESC.x0 - ESC.x1) / STEP) - 1, dy = STEP * ESC.slope;
  for (const z of zs) for (let i = 1; i < n; i++) { const xa = ESC.x0 - i * STEP, y = i * dy, k = xa > 90 ? 'metal' : 's:metal'; m.quad(k, [xa - STEP, y, z + .5], [xa, y, z + .5], [xa, y, z - .5], [xa - STEP, y, z - .5], C.steel); m.quad(k, [xa, y - dy, z + .5], [xa, y - dy, z - .5], [xa, y, z - .5], [xa, y, z + .5], C.dark); }
  return m;
}
/** The head-house on the canyon floor: an alabaster lantern with bronze fins, open at the landing end. */
const HOUSE = { x0: 21, x1: 41.5, z0: 33.2, z1: 42.8, h: 4.3 };
function pavilion() {
  const m = new Mesher(), y = DEPTH, { x0: a, x1: b, z0, z1, h } = HOUSE;
  m.box('m:bronze', a - 2.2, b + .7, y + h, y + h + .3, z0 - .7, z1 + .7, C.white); m.box('m:timber', a - 2.1, a, y + h - .03, y + h, z0 - .6, z1 + .6, C.white, 't');
  // walls of thin stone, glowing from inside
  m.quad('lantern', [b, y, z0], [a, y, z0], [a, y + h, z0], [b, y + h, z0], C.white); m.quad('lantern', [a, y, z1], [b, y, z1], [b, y + h, z1], [a, y + h, z1], C.white); m.quad('lantern', [b, y, z1], [b, y, z0], [b, y + h, z0], [b, y + h, z1], C.white);
  for (let k = 0; k <= 14; k++) { const x = a + (b - a) * k / 14; for (const z of [z0, z1]) m.box('m:bronze', x - .03, x + .03, y, y + h, z - .16, z + .16, C.white, 'tb'); }
  for (let k = 0; k <= 6; k++) { const z = z0 + (z1 - z0) * k / 6; m.box('m:bronze', b - .1, b + .16, y, y + h, z - .03, z + .03, C.white, 'tb'); }
  for (const z of [z0, z1]) m.box('m:metalDark', a, b, y, y + .22, z - .05, z + .05, C.white, 'b');
  // doorway: bronze reveal, sign above
  m.box('m:bronze', a - .25, a, y, y + h, z0 - .1, 34, C.white, 'tb'); m.box('m:bronze', a - .25, a, y, y + h, 42, z1 + .1, C.white, 'tb'); m.box('m:metalDark', a - .25, a, y + 3.5, y + h, 34, 42, C.white);
  m.quad('sign', [a - .26, y + 3.44 + .06, 35], [a - .26, y + 3.5, 41], [a - .26, y + 4.25, 41], [a - .26, y + 4.25, 35], C.white, regionUV('exit')); m.box('m:lamp', a - 1.9, a - 1.8, y + h - .06, y + h - .03, 34, 42, C.white);
  for (const [z, f] of [[z0 - .18, -1], [z1 + .18, 1]]) { const q = f < 0 ? [[36, 28]] : [[28, 36]]; for (const [xa, xb] of q) m.quad('sign', [xa, y + 3.1, z], [xb, y + 3.1, z], [xb, y + 4.1, z], [xa, y + 4.1, z], C.white, regionUV('exit')); }
  return m;
}
/** What is seen inside the head-house; drawn by the shaft's doorway-aware materials. */
function houseInside(m) {
  const y = DEPTH, { x0: a, x1: b, h } = HOUSE, z0 = 33.5, z1 = 42.5;
  m.alongX('s:floor', [[z1, y], [z0, y]], a, ESC.x1 + .35, C.white); m.alongX('s:floor', [[z1, y], [z0, y]], 39.5, b - .1, C.white); m.box('s:metal', ESC.x1 + .3, ESC.x1 + .36, y - .3, y + .004, z0, z1, C.bronze);
  m.quad('s:lantern', [a, y, z0], [b - .1, y, z0], [b - .1, y + h, z0], [a, y + h, z0], C.stone); m.quad('s:lantern', [b - .1, y, z1], [a, y, z1], [a, y + h, z1], [b - .1, y + h, z1], C.stone); m.quad('s:lantern', [b - .1, y, z0], [b - .1, y, z1], [b - .1, y + h, z1], [b - .1, y + h, z0], C.stone);
  m.alongX('s:timber', [[z0, y + h - .02], [z1, y + h - .02]], a, b, C.white); for (let x = a + 1.75; x < b; x += 3.5) m.box('s:glow', x - .05, x + .05, y + h - .06, y + h - .02, z0, z1, [5, 3.9, 2.5], 't');
  for (let k = 0; k <= 14; k++) { const x = a + (b - a) * k / 14; m.box('s:metal', x - .03, x + .03, y, y + h, z0, z0 + .05, C.bronzeDark, 'tb'); m.box('s:metal', x - .03, x + .03, y, y + h, z1 - .05, z1, C.bronzeDark, 'tb'); }
  m.quad('s:glass', [39.5, y, z0], [39.5, y, z1], [39.5, y + 1.05, z1], [39.5, y + 1.05, z0], [.05, .04, 0]); m.box('s:metal', 39.47, 39.53, y + 1.05, y + 1.1, z0, z1, C.bronze);
}
const lantern = () => patch(new THREE.MeshStandardMaterial({ map: tex('textures/travertine_cream_albedo.webp', { srgb: true }), roughness: .3 }), 'rail-lantern', {
  vPars: 'varying vec2 vPan;', vertex: 'vPan = uv;', fPars: 'varying vec2 vPan;',
  color: 'diffuseColor.rgb = texture2D(map, vPan / 3.1).rgb * .8;', emissive: 'totalEmissiveRadiance = vec3(1., .66, .36) * dot(diffuseColor.rgb, vec3(.5)) * (.22 + .62 * lnArt(vWP));' });
function liftCab() {
  const m = new Mesher(), w = 1.5, h = 2.7, a = 44.7, b = 47.2;
  m.box('metal', -w, w, -.25, 0, a, b, C.bronzeDark); m.box('metal', -w, w, h, h + .22, a, b, C.bronzeDark); m.quad('glow', [-w + .1, h - .01, a + .1], [w - .1, h - .01, a + .1], [w - .1, h - .01, b - .1], [-w + .1, h - .01, b - .1], [3.4, 3.0, 2.3]);
  for (const x of [-w, w]) for (const z of [a, b]) m.box('metal', x - .05, x + .05, 0, h, z - .05, z + .05, C.bronze, 'tb');
  m.box('timber', -w, w, 0, h, b - .05, b, C.white, 'tbews'); m.box('metal', -w + .1, w - .1, .95, 1.0, b - .16, b - .1, C.bronze); m.quad('timber', [-w, .01, b], [w, .01, b], [w, .01, a], [-w, .01, a], C.white);
  m.quad('glass', [w, 0, a], [-w, 0, a], [-w, h, a], [w, h, a], [.05, .05, 0]);
  return m;
}
function doorLeaf() { const m = new Mesher(); m.quad('glass', [-.38, .16, 0], [.38, .16, 0], [.38, 2.26, 0], [-.38, 2.26, 0], [.05, .02, 0]); for (const x of [-.36, .36]) m.box('metal', x - .025, x + .025, 0, 2.27, -.03, .03, C.bronze, 'tb'); m.box('metal', -.38, .38, 0, .16, -.03, .03, C.bronze, 'b'); m.box('metal', -.34, .34, .98, 1.02, -.04, .04, C.bronze); return m; }

export function buildStation(ctx, signs, people) {
  setReversed(ctx.renderer.capabilities.reversedDepthBuffer === true); const table = { lantern: lantern() };
  for (const k of ['floor', 'stone', 'vault', 'metal', 'matte', 'timber', 'glow', 'glass']) table[k] = mat(k);
  for (const k of ['stone', 'metal', 'matte', 'glow', 'glass', 'floor', 'timber', 'lantern']) table['s:' + k] = mat(k, 2);
  for (const k of ['bronze', 'timber', 'glassClear', 'glassRail', 'metalDark', 'lamp']) table['m:' + k] = M[k];
  table.sign = mat('sign', 0, signs.atlas); table.strip = mat('sign', 0, signs.strips);
  const hall = new THREE.Group(), shaft = new THREE.Group(), T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  hall.add(halfHall(!!ctx.systems.lifts?.stationLobby).build(table, HALVES)); hall.add(column().build(table, COLS.flatMap(x => [T(x, 0, COL_Z), T(x, 0, -COL_Z)])));
  const spots = waitingSpots(.45 + .55 * ctx.q.density), waiting = people && crowd(people, spots, 0, 11, HALVES); if (waiting) hall.add(waiting);
  // cases standing beside every third or so of them
  if (waiting) { const bags = new Mesher(), r = rng(29, 4); for (const p of spots) if (!p.sit && r.chance(.36)) { const s = r.chance(.5) ? 1 : -1, x = p.x - Math.sin(p.yaw) * .48 * s, z = p.z + Math.cos(p.yaw) * .48 * s, h = r.range(.5, .72), c = r.pick([C.navy, C.leather, C.sand, C.steel, C.dark]); if (stationSolid(x, 0, z, .2, 1)) continue; bags.box('matte', x - .21, x + .21, .05, h, z - .13, z + .13, c, 'b'); bags.box('metal', x - .11, x + .11, h + .32, h + .345, z - .012, z + .012, C.steel); for (const e of [-.1, .1]) bags.box('metal', x + e - .008, x + e + .008, h, h + .33, z - .008, z + .008, C.steel, 'tb'); } hall.add(bags.build(table, HALVES)); }
  const lid = new Mesher(); lid.alongX('vault', [[33.5, 20.65], [37.5, 19.95], [42.5, 18.1]], 75, 90, C.white); const lidMesh = lid.build(table, HALVES); hall.add(lidMesh);
  const e = new Mesher(); escalatorShaft(e); houseInside(e); shaft.add(e.build(table, HALVES));
  const up = belt([ESC.lanes[0], ESC.lanes[1]]).build(table, HALVES), down = belt([ESC.lanes[2], ESC.lanes[3]]).build(table, HALVES); shaft.add(up, down);
  const pav = pavilion().build(table, HALVES); shaft.add(pav);
  const dyn = (mesher, n) => { const g = mesher.build(table, Array.from({ length: n }, () => new THREE.Matrix4())); for (const o of g.children) o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return g; };
  const cabs = dyn(liftCab(), LIFT_X.length * 2 * 2), leaves = dyn(doorLeaf(), DOORS.length * 2 * PSD.length * 2); hall.add(cabs, leaves);

  const mt = new THREE.Matrix4(), cabState = [];
  for (let h = 0; h < 2; h++) for (const x of LIFT_X) cabState.push({ h, x, ph: ((x * 7.31 + h * 13.7) % 34 + 34) % 34 });
  const set = (g, i) => { for (const o of g.children) o.setMatrixAt(i, mt); };
  const open = [-1, -1, -1, -1];
  return { hall, shaft, lidMesh, pav, crowd: waiting,
    /** t: seconds; doors: how far each track's platform doors are open, 0..1. */
    update(t, doors) {
      const P = 34, H = 48; let i = 0;
      for (const c of cabState) for (let k = 0; k < 2; k++) {        // each shaft carries two cabins, alternately standing at the platform and rising
        let u = (t + c.ph + k * P / 2) % P, y; const T0 = 9;
        if (u < T0) y = 0; else { u -= T0; const T1 = P - T0, w = Math.min(1, Math.min(u, T1 - u) / 9); y = H * w * w * (3 - 2 * w); }
        mt.makeTranslation(c.x, Math.min(y, 40), 0); if (c.h) mt.premultiply(rot); set(cabs, i++);
      }
      for (const o of cabs.children) o.instanceMatrix.needsUpdate = true;
      if (doors.some((d, k) => d !== open[k])) { let j = 0;
        for (let h = 0; h < 2; h++) PSD.forEach((z, r) => { const tr = h ? 3 - PSD_TRACK[r] : PSD_TRACK[r], d = doors[tr]; for (const x of DOORS) for (const s of [-1, 1]) { mt.makeTranslation(x + s * (.39 + d * .74), 0, z + (r === 1 ? .09 : -.09)); if (h) mt.premultiply(rot); set(leaves, j++); } });
        for (const o of leaves.children) o.instanceMatrix.needsUpdate = true; doors.forEach((d, k) => { open[k] = d; }); }
      const s = (t * .75 * Math.cos(Math.PI / 6)) % STEP; up.position.set(0, 0, 0); shiftBelt(up, s); shiftBelt(down, -s);
    } };
}
/** Slide a belt along its slope; both halves are instances, so shift each in its own direction. */
function shiftBelt(g, s) { for (const o of g.children) { const A = o.instanceMatrix.array, dx = -s, dy = s * ESC.slope; A[12] = dx; A[13] = dy; A[28] = -dx; A[29] = dy; o.instanceMatrix.needsUpdate = true; } }

/* ---------- walking ---------- */
const stairAt = (x, z) => { const ax = Math.abs(Math.abs(x) - BRIDGE_X); if (ax < BRIDGE_W || ax > BRIDGE_W + STAIR_L) return null; for (const [a, b] of LANES) if (z > a && z < b) return BRIDGE_Y - (ax - BRIDGE_W) * TAN; return null; };
/** Floor height (platform = 0) at a station-local point, not above ymax. */
export function stationGround(x, z, ymax) {
  if (z < 0) { x = -x; z = -z; }
  let best = null; const put = h => { if (h <= ymax && (best === null || h > best)) best = h; };
  if (Math.abs(x) < 122.5 && (z > 5.5 && z < 19.5 || z > 23.3 && z < 44.1 || Math.abs(x) < 9 && z < 46 && z > 23)) put(0);
  if (Math.abs(Math.abs(x) - BRIDGE_X) < BRIDGE_W && z < BRIDGE_Z) put(BRIDGE_Y);
  const s = stairAt(x, z); if (s !== null) put(s);
  return best;
}
export function stationSolid(x, y, z, r, h) {
  if (z < 0) { x = -x; z = -z; }
  if (y < 2.9) for (const p of PSD) if (Math.abs(z - p) < .1 + r) return true;
  if (y < 6.3 && z > 5 && z < 20) { const q = x - (Math.round((x - 14) / 28) * 28 + 14); if (Math.hypot(q, z - COL_Z) < 1.0 + r) return true;
    if (y < 1 && Math.abs(z - COL_Z) < .3 + r) for (const b of BENCH_X) if (Math.abs(x - b) < 3.5 + r) return true;
    if (Math.abs(z - COL_Z) < 1.35 + r) for (const b of [12.7, -12.7, 71.9, -71.9]) if (Math.abs(x - b) < .5 + r) return true; }
  const s = stairAt(x, z); if (s !== null && y + h > s - .55 && y + .56 < s) return true;
  if (Math.abs(Math.abs(x) - BRIDGE_X) < BRIDGE_W + .1 && z < BRIDGE_Z + .1 && y + h > 5.8 && y + .56 < BRIDGE_Y) return true;
  if (z > 44.1 - r && Math.abs(x) > 9) return true;
  if (z > 33.4 - r && z < 42.6 + r && x > 60 && x < ESC.x0 && y < 3) { const e = escY(x); if (y + h > e - 1.1 && y + .56 < e) return true; }
  return y < 1 && z > 42 && [-98, -84, -70, 98].some(b => Math.abs(x - b) < 1.6 + r);
}
