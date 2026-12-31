// The train: eight cars of 25 x 3.4 m on a guideway, with real window and door
// openings so the inside is seen from the platform and the tunnel from the seats.
// Train axes: x along it (centre 0), y = 0 at the floor (level with platforms).
import * as THREE from 'three';
import { mat } from './rail-materials.js';
import { Mesher, C } from './rail-geometry.js';
import { crowd } from './rail-people.js';
import { rng } from '../core/rng.js';

export const CARS = 8, CAR = 25, DOOR_X = 8.2, DOOR_W = 1.5;
const LOW = [[1.05, -.62], [1.52, -.55], [1.66, -.25], [1.70, .2], [1.70, .85]], HIGH = [[1.665, 1.95], [1.64, 2.12], [1.50, 2.55], [1.18, 2.84], [.6, 2.98], [0, 3.02]];
const HULL = [.74, .735, .72], BAND = [.018, .018, .02], SEAT = [.27, .235, .20];
const flip = l => l.map(([z, y]) => [-z, y]).reverse();

function shell() {                                       // one car's outside, minus door leaves
  const m = new Mesher(), doors = [-DOOR_X, DOOR_X], H = CAR / 2 - .12;
  const edges = [-H, ...doors.flatMap(d => [d - DOOR_W / 2, d + DOOR_W / 2]), H];
  const up = (mt, l, a, b, col, step) => { m.alongX(mt, l, a, b, col, step, true); m.alongX(mt, flip(l), a, b, col, step, true); };
  for (let i = 0; i < 6; i += 2) { const a = edges[i], b = edges[i + 1]; up('gloss', LOW.slice(0, 4), a, b, HULL, 4); up('gloss', [[1.70, .2], [1.70, .66]], a, b, HULL, 4); up('metal', [[1.703, .66], [1.703, .76]], a, b, C.bronze, 40); up('gloss', [[1.70, .76], [1.70, .85]], a, b, BAND);
    // panel joints and the dark seal round each doorway
    for (let x = a + 2; x < b - 1; x += 2.6) up('matte', [[1.665, -.25], [1.704, .2], [1.704, .66]], x - .012, x + .012, C.dark); for (const x of [a, b]) if (Math.abs(x) < H - .1) up('matte', [[1.665, -.25], [1.706, .2], [1.706, .85]], x - .035, x + .035, C.dark);
    // window band: black posts between panes 1.9 m wide
    const n = Math.max(1, Math.round((b - a - .3) / 2.0)), w = (b - a) / n;
    for (let k = 0; k <= n; k++) { const x = a + k * w, e = k === 0 || k === n ? .22 : .10; const p = Math.max(a, x - e), q = Math.min(b, x + e); up('gloss', [[1.70, .85], [1.665, 1.95]], p, q, BAND); }
  }
  for (const d of doors) { up('metal', LOW.slice(0, 4).map(([z, y]) => [z, Math.min(y, 0)]).slice(0, 3).concat([[1.68, 0]]), d - DOOR_W / 2, d + DOOR_W / 2, C.dark); }
  const top = HIGH.slice(0, 2); for (let i = 0; i < 5; i++) up('gloss', top, edges[i], edges[i + 1], i % 2 ? BAND : HULL); up('gloss', HIGH.slice(1), -H, H, HULL, 6);
  // gangway between cars, underframe
  for (const s of [-1, 1]) { const x0 = s > 0 ? H : -CAR / 2, x1 = s > 0 ? CAR / 2 : -H; up('matte', [[1.5, -.5], [1.58, .2], [1.55, 1.95], [1.4, 2.5], [.5, 2.86], [0, 2.9]], x0, x1, C.dark); }
  m.box('matte', -H, H, -.9, -.6, -1.3, 1.3, C.dark); return m;
}
function noseMesh() {
  const m = new Mesher(), N = 26, L = 11.5, ring = [[0, -.62], [1.05, -.62], [1.52, -.5], [1.68, -.1], [1.70, .5], [1.70, .95], [1.665, 1.6], [1.6, 2.1], [1.45, 2.55], [1.15, 2.84], [.6, 2.98], [0, 3.02]];
  const pt = (i, j) => { const t = i / N, k = Math.pow(1 - Math.pow(t, 2.1), .62), w = Math.pow(1 - Math.pow(t, 2.6), .5), [z, y] = ring[j], yy = y > -.3 ? -.3 + (y + .3) * (.10 + .90 * k) : y; return [L * t, yy, z * (.12 + .88 * w)]; };
  const nor = (i, j) => { const a = pt(Math.min(N, i + 1), j), b = pt(Math.max(0, i - 1), j), c = pt(i, Math.min(11, j + 1)), d = pt(i, Math.max(0, j - 1)), u = a.map((v, q) => v - b[q]), v = c.map((w, q) => w - d[q]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); if (j === 0 && n[1] > 0 || j > 0 && n[2] < 0 && n[1] < 0) n = n.map(q => -q); return n; };
  for (let i = 0; i < N; i++) for (let j = 0; j < 11; j++) {
    const visor = i >= 9 && i < 19 && j >= 7, band = j === 5 || j === 6, col = visor ? BAND : j === 4 && i < 21 ? C.bronze : band && i < 15 ? BAND : HULL;
    const P = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)], Q = [nor(i, j), nor(i + 1, j), nor(i + 1, j + 1), nor(i, j + 1)], M = v => [v[0], v[1], -v[2]];
    const mt = j === 4 && i < 21 ? 'metal' : 'gloss', uv = [0, 0, 1, 0, 1, 1, 0, 1];
    // orientation: outward is +z / up on this side
    m.quad(mt, P[1], P[0], P[3], P[2], col, uv, [Q[1], Q[0], Q[3], Q[2]]); m.quad(mt, M(P[0]), M(P[1]), M(P[2]), M(P[3]), col, uv, [M(Q[0]), M(Q[1]), M(Q[2]), M(Q[3])]);
  }
  for (const s of [-1, 1]) m.box('glow', 8.3, 8.36, .28, .34, s * .95 - .22, s * .95 + .22, [9, 8.6, 8]);
  return m;
}
function leaf() {                                        // half a door, x from 0 to .75, facing +z
  const m = new Mesher(), a = 0, b = DOOR_W / 2, z = 1.69;
  m.box('gloss', a, b, -.02, .85, z - .05, z, HULL); m.box('gloss', a, a + .09, .85, 1.95, z - .05, z - .01, BAND); m.box('gloss', b - .09, b, .85, 1.95, z - .05, z - .01, BAND); m.box('gloss', a, b, 1.95, 2.08, z - .06, z - .01, BAND);
  m.quad('glass', [a + .09, .85, z - .02], [b - .09, .85, z - .02], [b - .09, 1.95, z - .02], [a + .09, 1.95, z - .02], [.10, .02, 0]); m.box('metal', a, b, .66, .76, z, z + .008, C.bronze); m.box('matte', a, a + .014, 0, .85, z, z + .01, C.dark); m.box('metal', a + .11, a + .14, .95, 1.55, z, z + .03, C.steel); return m;
}
function leafIn() { const m = new Mesher(), b = DOOR_W / 2, z = 1.632; m.quad('matte', [b, .0, z], [0, .0, z], [0, .85, z], [b, .85, z], C.cream); for (const [x0, x1, y0, y1] of [[0, .09, .85, 1.95], [b - .09, b, .85, 1.95], [0, b, 1.95, 2.08]]) m.quad('matte', [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], C.cream); m.box('metal', b - .16, b - .13, .7, 1.7, z - .05, z - .02, C.bronze); return m; }
const ROWS = [...Array.from({ length: 13 }, (_, i) => -6.0 + i), 10.0, 10.95, 11.85, -10.0, -10.95, -11.85];
export const SEATS = ROWS.flatMap(x => [.70, 1.21].flatMap(z => [[x, z], [x, -z]]));   // seat centres in a car
function seat(m, x, z, dir, fine) {
  const f = p => (dir > 0 ? p : p.slice().reverse()).map(([a, b]) => [x + a * dir, b]);
  const w = .232, back = f([[-.36, .30], [-.24, .30], [-.20, .46], [-.27, .80], [-.31, 1.02], [-.33, 1.20], [-.39, 1.21], [-.43, 1.02], [-.42, .7]]);
  const cush = f([[-.24, .30], [.20, .31], [.24, .36], [.22, .43], [-.02, .455], [-.22, .43]]), head = f([[-.31, 1.0], [-.265, 1.03], [-.275, 1.17], [-.33, 1.215]]);
  m.alongZ('fabric', back, z - w, z + w, SEAT); m.alongZ('fabric', cush, z - w, z + w, SEAT);
  if (!fine) return; m.alongZ('fabric', head, z - .15, z + .15, C.cream); m.alongZ('fabric', f([[-.44, .55], [-.43, .55], [-.45, 1.1], [-.46, 1.1]]), z - .2, z + .2, C.navy);
}
function interior(fine) {
  const m = new Mesher(), H = CAR / 2;
  m.alongX('floor', [[1.6, 0], [.33, 0]], -H, H, C.white); m.alongX('floor', [[-.33, 0], [-1.6, 0]], -H, H, C.white); m.alongX('carpet', [[.33, .004], [-.33, .004]], -H, H, [.16, .12, .085], 5);
  const both = (mt, l, a, b, col) => { m.alongX(mt, l, a, b, col, 1e9, true); m.alongX(mt, flip(l), a, b, col, 1e9, true); };   // seen from inside: down the wall on +z
  const edges = [-H, -DOOR_X - .75, -DOOR_X + .75, DOOR_X - .75, DOOR_X + .75, H];
  const inside = l => l.slice().reverse();
  for (let i = 0; i < 6; i += 2) { const a = edges[i], b = edges[i + 1];
    both('matte', inside([[1.52, 0], [1.54, .80], [1.60, .86]]), a, b, C.cream); both('timber', inside([[1.50, .76], [1.50, .84], [1.62, .84]]), a, b, C.white);
    const n = Math.max(1, Math.round((b - a - .3) / 2.0)), w = (b - a) / n;
    for (let k = 0; k <= n; k++) { const x = a + k * w, e = k === 0 || k === n ? .24 : .12, p = Math.max(a, x - e), q = Math.min(b, x + e); both('matte', inside([[1.58, .85], [1.55, 1.94]]), p, q, C.white); for (const s of [-1, 1]) for (const [xx, d] of [[p, -1], [q, 1]]) if (xx > a && xx < b) { const A = [xx, .85, s * 1.58], B = [xx, .85, s * 1.68], E = [xx, 1.95, s * 1.65], F = [xx, 1.95, s * 1.55]; (d * s < 0) ? m.quad('matte', A, B, E, F, C.cream) : m.quad('matte', B, A, F, E, C.cream); } }
    // window glass
    m.quad('glass', [a, .85, 1.675], [b, .85, 1.675], [b, 1.95, 1.655], [a, 1.95, 1.655], [.03, 0, 0]); m.quad('glass', [b, .85, -1.675], [a, .85, -1.675], [a, 1.95, -1.655], [b, 1.95, -1.655], [.03, 0, 0]);
    // luggage shelf with a bronze lip and a line of light beneath
    for (const s of [-1, 1]) { const z = s * 1.12; m.box('glass', a + .1, b - .1, 1.985, 1.995, Math.min(z, s * 1.5), Math.max(z, s * 1.5), [.25, .10, 0]); m.box('metal', a + .1, b - .1, 1.97, 2.01, z - .02, z + .02, C.bronze); }
  }
  // side walls above the windows and vaulted ceiling with two light coves
  both('matte', inside([[1.55, 1.94], [1.53, 2.14], [1.40, 2.30], [.95, 2.36]]), -H, H, C.white); both('glow', inside([[.95, 2.355], [.77, 2.355]]), -H, H, [5.2, 4.9, 4.4]); both('matte', inside([[.77, 2.36], [.74, 2.40], [0, 2.44]]), -H, H, C.white); m.alongX('timber', [[-.42, 2.425], [0, 2.432], [.42, 2.425]], -H, H, C.white);
  // bulkheads with an open gangway, displays above it
  for (const s of [-1, 1]) { const x = s * (H - .28), X = Math.min(x, x + s * .28), Y = Math.max(x, x + s * .28);
    for (const e of [-1, 1]) m.box('timber', X, Y, 0, 2.44, Math.min(e * .52, e * 1.6), Math.max(e * .52, e * 1.6), C.white, 'tb'); m.box('timber', X, Y, 2.02, 2.44, -.52, .52, C.white, 't'); for (const e of [-1, 1]) m.box('metal', X - .01, Y + .01, 0, 2.02, e * .52 - .02, e * .52 + .02, C.bronze);
    m.box('metal', x - s * .05 - .03, x - s * .05 + .03, 2.03, 2.355, -.82, .82, C.dark); const f = -s, xx = x + f * .085, A = [xx, 2.045, f * .80], B = [xx, 2.045, -f * .80], E = [xx, 2.34, -f * .80], F = [xx, 2.34, f * .80]; m.quad('screen', A, B, E, F, C.white, [0, 0, 1, 0, 1, 1, 0, 1]); }
  for (const x of [-3.5, 3.5]) { m.box('metal', x - .05, x + .05, 2.02, 2.38, -.84, .84, C.dark); for (const f of [-1, 1]) { const xx = x + f * .055; m.quad('screen', [xx, 2.04, f * .81], [xx, 2.04, -f * .81], [xx, 2.364, -f * .81], [xx, 2.364, f * .81], C.white, [0, 0, 1, 0, 1, 1, 0, 1]); } }
  // door bays: grab poles, header light
  for (const d of [-DOOR_X, DOOR_X]) for (const s of [-1, 1]) { m.box('glow', d - .7, d + .7, 2.07, 2.09, s * 1.50 - .02, s * 1.50 + .02, [4, 3.2, 2]); for (const e of [-.92, .92]) m.box('metal', d + e - .018, d + e + .018, 0, 2.3, s * .95 - .018, s * .95 + .018, C.bronze); }
  for (const [x, z] of SEATS) seat(m, x, z, 1, fine);
  if (fine) for (const x of ROWS) for (const s of [-1, 1]) { for (const zz of [.44, .955, 1.47]) m.box('metal', x - .22, x + .12, .56, .60, s * zz - .02, s * zz + .02, C.bronzeDark); m.box('metal', x - .1, x + .05, 0, .3, s * .955 - .05, s * .955 + .05, C.dark); }
  return m;
}

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), rot = new THREE.Matrix4().makeRotationY(Math.PI);
export const CAR_X = Array.from({ length: CARS }, (_, k) => (k - (CARS - 1) / 2) * CAR);
let shared = null;
/** Geometry and tables are shared by all trains; each train is a Group with .doors(open) and .detail(level). */
export function makeTrain(display, people = null) {
  if (!shared) {
    const out = {}, inn = {}; for (const k of ['gloss', 'metal', 'matte', 'glow', 'glass']) out[k] = mat(k);
    for (const k of ['floor', 'matte', 'timber', 'glow', 'glass', 'metal', 'fabric']) inn[k] = mat(k, 1); inn.screen = mat('sign', 1, display); inn.carpet = mat('fabric', 1);
    shared = { out, inn, shell: shell(), nose: noseMesh(), leaf: leaf(), leafIn: leafIn(), fine: interior(true), plain: interior(false) };
  }
  const g = new THREE.Group(), S = shared, cars = CAR_X.map(x => T(x, 0, 0));
  const hull = S.shell.build(S.out, cars), noses = S.nose.build(S.out, [T(100, 0, 0), T(-100, 0, 0).multiply(rot)]), leaves = new THREE.Group(), n = CARS * 8, id = () => Array.from({ length: n }, () => new THREE.Matrix4());
  leaves.add(...S.leaf.build(S.out, id()).children, ...S.leafIn.build(S.inn, id()).children);
  const fine = S.fine.build(S.inn, cars), plain = S.plain.build(S.inn, cars); g.add(hull, noses, leaves, fine, plain);
  if (people) { const r = rng(17, 3), seats = []; for (const x of CAR_X) for (const [sx, sz] of SEATS) if (r.chance(.30)) seats.push({ x: x + sx + .02, y: .0, z: sz, yaw: 0, sit: true }); g.riders = crowd(people, seats, 1, 23); g.add(g.riders); }
  const m = new THREE.Matrix4(); let was = [-1, -1];
  g.doors = (left, right) => {                           // fraction open on the -z and +z sides
    if (was[0] === left && was[1] === right) return; was = [left, right]; let i = 0;
    for (const x of CAR_X) for (const d of [-DOOR_X, DOOR_X]) for (const side of [-1, 1]) for (const e of [-1, 1]) { const o = side < 0 ? left : right, off = o * .70, pop = o > 0 ? .045 : 0;
      // a leaf is .75 m wide from its origin; the far side is the same leaf turned round
      if (side > 0) m.makeTranslation(x + d + e * off - (e < 0 ? .75 : 0), 0, pop); else m.makeTranslation(x + d + e * off + (e > 0 ? .75 : 0), 0, -pop).multiply(rot);
      for (const q of leaves.children) q.setMatrixAt(i, m); i++; }
    for (const q of leaves.children) q.instanceMatrix.needsUpdate = true;
  };
  g.detail = lvl => { fine.visible = lvl === 2; plain.visible = lvl === 1; if (g.riders) g.riders.visible = lvl === 2; };
  g.doors(0, 0); g.detail(1); g.visible = false; return g;
}
