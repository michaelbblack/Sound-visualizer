// Harbour hall (bays 3-8 below y = 84), the quays of the nave, the canal banks, and the outer harbour
// with its two crescent moles.
import * as THREE from 'three';
import { M } from '../materials.js';
import { rng } from '../core/rng.js';
import { BAY } from '../config.js';
import { Batch, Pix, Plants, K } from './marina-kit.js';
import { ribGeometry, ribMat, hangingStreet, QUAY_TURN } from './marina-gate.js';
import { patch } from '../core/shared.js';
import { yachtGeometry, yachtMat } from './marina-ship.js';
import { BASIN } from './marina-water.js';

const awning = new THREE.MeshStandardMaterial({ color: 0x9c6a86, roughness: .8, side: THREE.DoubleSide });
const bell = new THREE.MeshStandardMaterial({ color: 0x3a2718, roughness: .42, metalness: .6, side: THREE.DoubleSide });      // hanging lamps of the hall
const canvas = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: .85, side: THREE.DoubleSide });
export const BERTH = { X: 232, z: -49 };           // where the cruise ship lies, along the north quay
const YG = {}; const yacht = k => YG[k] ??= yachtGeometry(k);
const HULLS = [[.80, .78, .73], [.80, .78, .73], [.74, .73, .69], [.05, .09, .16], [.16, .19, .22], [.55, .48, .40]];

/** Moored craft as instanced meshes. list: [{k, x, z, L, yaw}] */
export function fleet(list, seed, y = -3, far = false) {
  if (far) list = list.map(b => ({ ...b, k: b.k + 'Far' }));
  const out = [], r = rng(seed, 5); for (const k of ['big', 'motor', 'sail', 'bigFar', 'motorFar', 'sailFar']) { const a = list.filter(b => b.k === k); if (!a.length) continue; const matrices = new Float32Array(16 * a.length), colors = new Float32Array(3 * a.length), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    a.forEach((b, i) => { m.compose(new THREE.Vector3(b.x, y, b.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw), new THREE.Vector3(b.L, b.L * (k.startsWith('motor') ? 1.08 : 1), b.L)).toArray(matrices, i * 16); colors.set(r.pick(HULLS), i * 3); }); out.push({ geometry: yacht(k), material: yachtMat, matrices, colors, src: a }); }
  return out;
}
const umbrella = (b, x, y, z, w = 1.5) => { const g = new THREE.ConeGeometry(w * 1.35, .55, 4, 1, true); g.rotateY(Math.PI / 4); g.translate(x, y + 2.75, z); b.geo(canvas, g); b.box(M.metalLight, x - .03, x + .03, y, y + 3, z - .03, z + .03); };
const table = (b, x, y, z) => { const t = new THREE.CylinderGeometry(.42, .42, .04, 12); t.translate(x, y + .74, z); b.geo(M.timber, t); b.box(M.metalDark, x - .03, x + .03, y, y + .73, z - .03, z + .03); for (const [dx, dz] of [[.75, 0], [-.75, 0], [0, .75], [0, -.75]]) { b.box(M.timber, x + dx - .22, x + dx + .22, y + .43, y + .47, z + dz - .22, z + dz + .22); b.box(M.metalDark, x + dx - .19, x + dx + .19, y, y + .43, z + dz - .015, z + dz + .015); const e = Math.sign(dx), f = Math.sign(dz); b.box(M.timber, x + dx + e * .2 - (e ? .02 : .22), x + dx + e * .2 + (e ? .02 : .22), y + .47, y + .85, z + dz + f * .2 - (f ? .02 : .22), z + dz + f * .2 + (f ? .02 : .22)); } };
const bench = (b, x, y, z) => { b.box(M.timber, x - 1.1, x + 1.1, y + .4, y + .47, z - .24, z + .24); for (const q of [-.8, .8]) b.box(M.concrete, x + q - .12, x + q + .12, y, y + .4, z - .2, z + .2); };
const bollard = (b, x, y, z) => { const g = new THREE.CylinderGeometry(.16, .2, .5, 8); g.translate(x, y + .25, z); b.geo(M.metalDark, g); b.box(M.metalDark, x - .3, x + .3, y + .42, y + .5, z - .1, z + .1); };
const lampPost = (b, x, y, z, s) => { b.box(M.metalDark, x - .05, x + .05, y, y + 4.6, z - .05, z + .05); b.box(M.metalDark, x - .04, x + .04, y + 4.55, y + 4.63, z - s * .9, z + s * .05); b.box(M.lamp, x - .035, x + .035, y + 4.5, y + 4.55, z - s * .85, z - s * .1); };

/** Quay edge shared by every stretch: slab, stone face, coping, fenders, lights, bollards. */
function edge(b, x0, x1, s, z0, z1, X0, walk) {
  b.box(M.stone, x0, x1, -8, -.02, s * z0, s * (z0 + 1.2)); b.box(M.paving, x0, x1, -1, 0, s * (z0 + .6), s * z1); b.box(M.stone, x0, x1, -.4, .03, s * z0, s * (z0 + .7));
  for (let x = Math.ceil(x0 / 7) * 7; x < x1; x += 7) { if (x % 14 === 0) bollard(b, x + 1, 0, s * (z0 + 1.2)); b.box(M.metalDark, x - .12, x + .12, -3.4, -.3, s * z0 - .14, s * z0 + .14); }
  b.box(M.lamp, x0, x1, -.62, -.56, s * z0 - s * .03, s * z0 + s * .02); walk.floor(X0 + x0, X0 + x1, s * (z0 + .15), s * z1, 0);
}
/** Quarter arch of the hall: up from the back of the quay, over to the edge of the first deck. */
const hall = y => y < 14 ? 88.4 : 45 + 43.4 * Math.sqrt(Math.max(0, 1 - ((y - 14) / 70.4) ** 2));
const hallRib = ribGeometry(0, { h: hall, top: 84, outer: 97.3, t: 1.1, nose: .35, splay: 2.4, door: null, base: -.1, rows: 26, closed: false, roofed: false });
export function harbourBay(i, walk) {
  const r = rng(i, 818), b = new Batch(), far = new Batch(), pix = new Pix(), plants = new Plants(rng(i, 71)), boats = [], trees = [], X0 = i * BAY, last = i === 8, x1 = last ? 56 : 70;
  for (const x of [-60, -40, -20, 20, 40, 60]) far.geo(ribMat, hallRib.clone(), new THREE.Matrix4().makeTranslation(x, 0, 0));
  for (const s of [-1, 1]) {
    edge(far, -70, 70, s, 70, 97.4, X0, walk);
    const gap = r.chance(.5) ? 1 : -1, g0 = gap > 0 ? 21.1 : -58.9, g1 = g0 + 37.8;                  // two arches left open to the desert
    for (const x of [-60, -40, -20, 20, 40, 60]) walk.wall(X0 + x - 1.1, X0 + x + 1.1, 0, 14, s * 88.4, s * 97.5);
    for (const [k, a, c] of [[0, -70, -61.1], [1, -58.9, -41.1], [2, -38.9, -21.1], [3, -18.9, 18.9], [4, 21.1, 38.9], [5, 41.1, 58.9], [6, 61.1, 70]]) {
      if (a >= g0 - .1 && c <= g1 + .1) continue;
      for (let x = a; x < c - 1; x += 9) pix.add(x, Math.min(c, x + 8.6), 0, 5.6, s * 91, s * 97.3, r.chance(.6) ? K.VITRINE : K.ROOM, r()); pix.add(a, c, 5.6, 6.2, s * 88.6, s * 97.3, K.SHELL, r()); walk.wall(X0 + a, X0 + c, 0, 6, s * 90.6, s * 97.5);
      hangingStreet(r, pix, plants, { x0: a, x1: c, s, y0: 6.2, y1: 83, face: y => hall(y - 1), phase: i * 3 + k + (s > 0 ? 2 : 0), deep: .55, limit: 97, floor3: 9.6 });
    }
    // timber ceiling under the first deck, coffered, with long lights
    for (const [a, c] of [[-70, -40], [-40, -20], [-20, 20], [20, 40], [40, 70]]) for (const [z0, z1] of [[44.6, 60], [60, 74], [74, 97]]) { if (a === -20 && z0 < 62) { pix.add(a, -9.6, 83.2 - (z0 > 50 ? .6 : 0), 84.1, s * z0, s * z1, K.TIMBER, r()); pix.add(9.6, c, 83.2, 84.1, s * z0, s * z1, K.TIMBER, r()); continue; } pix.add(a, c, 83 - (z0 > 50 && z0 < 70 ? .8 : 0), 84.1, s * z0, s * z1, K.TIMBER, r()); }
    for (let x = -66; x < 68; x += 5) if (Math.abs(x) > 12) { const h = r.range(1.6, 5); if (r.chance(.6)) plants.vine(x, 83.6, s * 44.6, 2.4, h * 1.7, s > 0 ? Math.PI : 0, r.pick(['sage', 'silver', 'violet'])); }
    for (let x = -50; x <= 50; x += 20) if (x) for (const z of [54, 68]) { // pendants: a bronze bell on a rod, the light under its rim
      far.box(M.metalDark, x - .07, x + .07, 58.6, 83.2, s * z - .07, s * z + .07); const g = new THREE.CylinderGeometry(.28, 1.25, 1.9, 12, 1, true); g.translate(x, 57.8, s * z); far.geo(bell, g); const l = new THREE.CylinderGeometry(.62, .5, .22, 10); l.translate(x, 56.95, s * z); far.geo(M.lamp, l); }
    // the open arches: glass to the desert on a light frame
    for (let y = 12; y < 84; y += 12) far.box(M.metalDark, g0, g1, y - .16, y + .16, s * 95.8, s * 96.3); for (let x = g0 + 6.3; x < g1; x += 6.3) far.box(M.metalDark, x - .11, x + .11, 0, 84, s * 95.8, s * 96.2); walk.wall(X0 + g0, X0 + g1, 0, 6, s * 96, s * 98);
    // jetty to the lift core, a timber deck on piles
    b.box(M.timber, -12, 12, -.35, 0, s * 36, s * 70.3); b.box(M.metalDark, -12.05, 12.05, -.8, -.35, s * 36, s * 36.3); for (const x of [-12, 12]) { far.box(M.metalDark, x - .15, x + .15, -.8, -.3, s * 36, s * 70.3); b.rail(M, x, x, Math.min(s * 38.5, s * 69.5), Math.max(s * 38.5, s * 69.5), 0); b.box(M.lamp, x * .985 - .03, x * .985 + .03, .01, .04, s * 37, s * 69); for (let z = 38; z < 70; z += 8) { const p = new THREE.CylinderGeometry(.35, .35, 9, 10); p.translate(x * .93, -4.6, s * z); far.geo(M.concrete, p); } }
    b.rail(M, -12, -4, s * 36.1, s * 36.1, 0); b.rail(M, 4, 12, s * 36.1, s * 36.1, 0); far.box(M.concrete, -9.6, 9.6, -8, -.36, s * 43.5, s * 62.5); walk.floor(X0 - 12, X0 + 12, s * 36.2, s * 70.4, 0); far.box(M.timber, -12, 12, -.36, -.3, s * 36, s * 70.3);
    // finger pontoons with boats lying stern to the quay
    for (const x of [-54, -27, 27, 54]) { if (last && x === 54) continue; const zi = 44; far.box(M.timber, x - 1.1, x + 1.1, -2.6, -2.2, s * zi, s * 66); b.box(M.whitePanel, x - 1.0, x + 1.0, -3.3, -2.6, s * zi, s * 66); for (const z of [zi + 1, 55, 65]) { const p = new THREE.CylinderGeometry(.2, .2, 5.4, 8); p.translate(x + 1.35, -2.5, s * z); b.geo(M.metalLight, p); }
      const ramp = new THREE.BoxGeometry(1.6, .12, 6.9); ramp.rotateX(s * Math.atan2(2.2, 6.2)); ramp.translate(x, -1.18, s * 67.1); b.geo(M.timber, ramp); walk.floor(X0 + x - 1.05, X0 + x + 1.05, s * zi, s * 65, -2.2); walk.floor(X0 + x - .8, X0 + x + .8, s * 64, s * 70.2, -2.2, 0, 'z');
      for (let z = zi + 4; z < 66; z += 9) { b.box(M.metalLight, x - .9, x - .75, -2.2, -1.3, s * z - .07, s * z + .07); b.box(M.lamp, x - .9, x - .75, -1.3, -1.22, s * z - .07, s * z + .07); }
      for (const e of [-1, 1]) { if (r.chance(.1)) continue; const u = r(), k = u < .28 ? 'sail' : u < .62 ? 'motor' : 'big', L = k === 'sail' ? r.range(12, 17) : k === 'motor' ? r.range(12, 18) : r.range(20, 27), beam = L * (k === 'big' ? .2 : .26); boats.push({ k, x: x + e * (1.6 + beam / 2 + .3), z: s * (65.5 - L / 2 - 1), L, yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 }); } }
    // stepped stone seats down to the water between the pontoons
    for (const [a, c] of [[-49, -32], [32, 49]]) for (let n = 0; n < 4; n++) { far.box(n % 2 ? M.timber : M.stone, a + n * .7, c - n * .7, -8, -.5 * (n + 1), s * (69.2 - n * 1.1), s * (70.4 - n * 1.1)); walk.floor(X0 + a + n * .7, X0 + c - n * .7, s * (69.2 - n * 1.1), s * (70.4 - n * 1.1), -.5 * (n + 1)); }
    // raised cafe terrace, planters, furniture
    const t0 = gap > 0 ? -58 : 18, t1 = t0 + 38; b.box(M.timber, t0, t1, 0, .75, s * 83, s * 90); b.box(M.stone, t0 - .3, t1 + .3, 0, .3, s * 82.2, s * 83.05); walk.floor(X0 + t0, X0 + t1, s * 83, s * 90.4, .75); walk.floor(X0 + t0, X0 + t1, s * 82.2, s * 83, .35);
    for (let x = t0 + 2.4; x < t1 - 1; x += 4.4) for (const z of [84.8, 88]) { if (r.chance(.12)) continue; table(b, x + r.range(-.3, .3), .75, s * z); if (z < 86 && r.chance(.75)) umbrella(b, x, .75, s * z); }
    b.box(M.timber, t0, t1, 4.6, 4.75, s * 87.4, s * 90.6); for (let x = t0; x <= t1; x += 7) { b.box(M.bronze, x - .08, x + .08, .75, 4.6, s * 87.5, s * 87.65); b.box(M.lamp, x + 2, x + 5, 4.54, 4.6, s * 88.4, s * 88.46); }
    for (let x = -66; x < 67; x += 11) { if (Math.abs(x) < 13) continue; b.box(M.stone, x - 2.6, x + 2.6, 0, .5, s * 77.4, s * 79.6); b.box(M.soil, x - 2.4, x + 2.4, .5, .52, s * 77.6, s * 79.4); for (let q = -2; q <= 2; q++) plants.bush(x + q, .75, s * 78.5 + r.range(-.4, .4), r.range(.55, .85), r.pick(['sage', 'silver', 'white', 'violet'])); trees.push({ x, y: .45, z: s * 78.5, type: r.chance(.6) ? 'date_palm' : 'olive' }); bench(b, x + 5.4, 0, s * 78.5); lampPost(b, x + 5.4, 0, s * 72.6, s); walk.wall(X0 + x - 2.6, X0 + x + 2.6, 0, 1, s * 77.4, s * 79.6); }
    // awnings over the shop fronts, a glazed kiosk, two rows of tables
    for (let x = -66; x < 60; x += 11) { if (Math.abs(x + 4.5) < 14 ? false : x + 9 > g0 - 1 && x < g1 + 1 || x + 9 > t0 && x < t1) continue; const g = new THREE.BoxGeometry(8.6, .06, 3.4); g.rotateX(s * .22); g.translate(x + 4.5, 3.75, s * 89); b.geo(r.chance(.5) ? awning : canvas, g); table(b, x + 2.4, 0, s * 87.4); table(b, x + 6.6, 0, s * 87.2); }
    for (const x of [t0 > 0 ? -44 : 36]) { pix.add(x, x + 5, 0, 3, s * 82.4, s * 85.4, K.VITRINE, r(), 0); b.box(M.whitePanel, x - 1.4, x + 6.4, 3, 3.22, s * 80.6, s * 86.4); b.box(M.lamp, x - 1, x + 6, 2.95, 3, s * 81, s * 81.1); b.box(M.timber, x, x + 5, 0, 1.1, s * 82, s * 82.4); walk.wall(X0 + x, X0 + x + 5, 0, 3, s * 82, s * 85.4); }
    if (last) for (const [a, c] of [[56, 70]]) { far.box(M.stone, a, c, -8, 0, s * 3, s * 71); walk.floor(X0 + a + .3, X0 + 71, s * 0, s * 97, 0); b.box(M.paving, a, c, 0, .02, s * 2, s * 71); b.rail(M, a + .4, a + .4, s > 0 ? 3 : -70, s > 0 ? 70 : -3, 0); }
  }
  if (last) {   // the canyon stream falls into the harbour under a bridge slab
    far.box(M.stone, 57, 70, -.6, 0, -3, 3); for (let n = 0; n < 5; n++) far.box(M.stone, 56 - n * 1.3, 57.5, -8, -1 - n * .45, -3 - n * .5, 3 + n * .5);
    for (let k = 0; k < 14; k++) { const x = r.range(57, 68), z = (r.chance(.5) ? 1 : -1) * r.range(8, 42); b.box(M.stone, x - 1, x + 1, 0, .5, z - 1, z + 1); plants.bush(x, .9, z, r.range(.8, 1.2)); if (r.chance(.4)) trees.push({ x, y: .4, z, type: 'ficus' }); }
  }
  return { b, far, pix, plants, boats, trees };
}

/** Quays of the gate bays: a covered arcade through the portal, then open quay with the cruise berth. */
export function gateQuays(i, walk) {
  const b = new Batch(), far = new Batch(), r = rng(i, 919), X0 = i * BAY, plants = new Plants(rng(i, 72)), trees = [], boats = [];
  for (const s of [-1, 1]) {
    const split = QUAY_TURN - X0;
    if (split > -70) edge(far, -70, Math.min(70, split), s, 62.4, 84, X0, walk); if (split < 70) edge(far, Math.max(-70, split), 70, s, 70, 90, X0, walk);
    if (i === 0) { for (let x = -54; x < 70; x += 24) { bench(b, x - 4, 0, s * 81.6); bench(b, x + 4, 0, s * 81.6); b.box(M.stone, x - 2.4, x + 2.4, 0, .5, s * 78.6, s * 81.4); for (let q = 0; q < 5; q++) plants.bush(x - 1.8 + q * .9, .8, s * 80, r.range(.7, 1.1), r.pick(['sage', 'silver', 'violet'])); trees.push({ x, y: .45, z: s * 80, type: 'olive' }); walk.wall(X0 + x - 2.4, X0 + x + 2.4, 0, 1, s * 78.6, s * 81.4); lampPost(b, x - 8, 0, s * 65, s); lampPost(b, x + 8, 0, s * 65, s); } }
    else for (let x = 110 - X0; x < 70; x += 24) { if (x < -70) continue; lampPost(b, x, 0, s * 72.6, s); b.box(M.stone, x + 3, x + 8, 0, .5, s * 79, s * 81.6); for (let q = 0; q < 4; q++) plants.bush(x + 3.8 + q * 1.1, .8, s * 80.3, r.range(.7, 1)); trees.push({ x: x + 5.5, y: .45, z: s * 80.3, type: r.chance(.5) ? 'date_palm' : 'olive' }); walk.wall(X0 + x + 3, X0 + x + 8, 0, 1, s * 79, s * 81.6); if (r.chance(.5)) for (const q of [0, 3.6]) { table(b, x + 2 + q, 0, s * 85); umbrella(b, x + 2 + q, 0, s * 85); } }
  }
  if (i === 1) {     // gangways to the ship and the taxi pontoon on the south side
    for (const X of [162, 210]) { const x = X - X0; b.box(M.metalLight, x - 1, x + 1, 3.2, 3.4, -70.5, -67); b.box(M.metalLight, x - 1, x + 1, -.02, .12, -78, -70); const g = new THREE.BoxGeometry(2, .15, 8.4); g.rotateX(Math.atan2(3.2, 7.8)); g.translate(x, 1.7, -74.2); b.geo(M.metalLight, g); for (const q of [-1, 1]) { b.bar(M.metalLight, [x + q, 1.1, -78], [x + q, 4.3, -70.4], .03, 5); b.box(M.metalLight, x + q - .05, x + q + .05, 0, 4.3, -70.5, -70.4); } }
  }
  return { b, far, plants, trees, boats };
}

/** Floating pier for the water taxi at absolute X, side s, outer edge at |z| = zo, quay edge at zq. */
export function taxiPier(b, walk, X, x, s, zo, zq) {
  b.box(M.timber, x - 9, x + 9, -2.55, -2.25, s * zo, s * (zo + 4)); b.box(M.metalDark, x - 9, x + 9, -3.4, -2.55, s * (zo + .1), s * (zo + 3.9)); const L = zq - zo - 3.6, g = new THREE.BoxGeometry(2, .12, Math.hypot(L, 2.25)); g.rotateX(s * Math.atan2(2.25, L)); g.translate(x + 6, -1.18, s * (zo + 3.6 + L / 2)); b.geo(M.timber, g);
  b.box(M.metalLight, x - 6, x + 3, .35, .45, s * (zo + 1), s * (zo + 3.6)); for (const q of [-5.8, 2.8]) b.box(M.metalDark, x + q - .06, x + q + .06, -2.25, .35, s * (zo + 3.4), s * (zo + 3.5)); b.box(M.glassClear, x - 5.8, x + 2.8, -2.1, .2, s * (zo + 3.42), s * (zo + 3.46)); b.box(M.lamp, x - 5, x + 2, .31, .35, s * (zo + 2.2), s * (zo + 2.26)); b.box(M.timber, x - 5, x + 1, -1.8, -1.72, s * (zo + 2.8), s * (zo + 3.3));
  walk.floor(X - 9, X + 9, s * (zo + .1), s * (zo + 4), -2.25); walk.floor(X + 5, X + 7, s * (zo + 3.2), s * (zq + .3), -2.25, 0, 'z');
}

/** Canal banks from the sea to the gateway, in a few merged meshes. Returns planting spots in absolute X. */
export function canal(x0, x1, walk) {
  const b = new Batch(), r = rng(2525), spots = [];
  for (const s of [-1, 1]) {
    for (let x = x0; x < x1; x += 500) { const e = Math.min(x1, x + 500); b.box(quayStone, x, e, -8, -.02, s * 60, s * 61.4); b.box(quayStone, x, e, -8, -2.3, s * 58.6, s * 60.1); b.box(tideMat, x, e, -2, 0, s * 60.8, s * 72); b.box(quayStone, x, e, -.4, .04, s * 60, s * 60.8); b.box(quayStone, x, e, -2, .45, s * 72, s * 72.4); b.box(M.soil, x, e, -2, .38, s * 72.4, s * 76); b.box(M.lamp, x, e, -.6, -.55, s * 59.97, s * 60.02); }
    walk.floor(x0, x1, s * 60.2, s * 72, 0); walk.wall(x0, x1, 0, .9, s * 72, s * 74); b.box(quayStone, x0 - 6, x0, -8, .04, s * 56, s * 78);
    for (let x = x0 + 12; x < x1 - 4; x += 25) { b.box(M.metalDark, x - .08, x + .08, 0, 1, s * 61.6, s * 61.76); b.box(M.lamp, x - .07, x + .07, .85, .97, s * 61.55, s * 61.8); if (Math.round(x / 25) % 3 === 0) bench(b, x + 9, 0, s * 70.6); }
    for (let x = x0 + 10; x < x1 - 14; x += 10.5) spots.push({ X: x + r.range(-.6, .6), y: .3, z: s * 74.4, type: 'date_palm', yaw: r() * 6.28, s: r.range(.85, 1.2) });
    // single trees in front of the thickets, for whoever passes close by
    for (let x = x0 + 20; x < x1 - 20; x += 17) { const z = r.range(79, 96); spots.push({ X: x + r.range(-5, 5), y: -.6, z: s * z, type: r.chance(.3) ? 'acacia' : r.chance(.6) ? 'mangrove' : 'broad', yaw: r() * 6.28, s: r.range(.7, 1.6), near: true }); }
    // lateral marks: green to port and red to starboard coming in from the sea
  }
  const red = new THREE.MeshStandardMaterial({ color: 0xc4302b, roughness: .5, emissive: 0x801008, emissiveIntensity: .25 }), green = new THREE.MeshStandardMaterial({ color: 0x1d8a4d, roughness: .5, emissive: 0x085020, emissiveIntensity: .25 });
  for (let x = x0 + 60; x < x1 - 80; x += 260) for (const s of [-1, 1]) { const m = s < 0 ? red : green, z = s * 54; const g = new THREE.CylinderGeometry(1.1, 1.25, 1.2, 14); g.translate(x, -2.8, z); b.geo(m, g); const c = s < 0 ? new THREE.CylinderGeometry(.42, .5, 2.4, 10) : new THREE.ConeGeometry(.62, 2.6, 12); c.translate(x, -1, z); b.geo(m, c); const l = new THREE.SphereGeometry(.2, 8, 6); l.translate(x, .5, z); b.geo(m, l); }
  return { b, spots };
}

/* ---------- the outer harbour ---------- */
// A canopy is a shallow barrel of thin cast shell on two rows of posts, boards underneath
const shellTop = patch(new THREE.MeshStandardMaterial({ color: 0xf1ebe0, roughness: .5, side: THREE.DoubleSide }), 'marina-canopy', {
  // underneath: narrow boards running the length of the roof, carried by a rib every two metres
  vPars: 'varying vec2 vCU;', vertex: 'vCU=uv;', fPars: 'varying vec2 vCU;',
  color: 'if(!gl_FrontFacing){ float bx=vCU.x*64., bw=fwidth(bx)+1e-3, bf=abs(fract(bx)-.5), ry=abs(fract(vCU.y*11.+.5)-.5)*2., rw=fwidth(vCU.y*11.)*2.+1e-3; diffuseColor.rgb=vec3(.30,.175,.095)*mix(1.,.80+.4*lnHash(vec2(floor(bx),floor(vCU.y*11.*.5+lnHash(vec2(floor(bx),3.))))),smoothstep(1.2,.3,bw)); diffuseColor.rgb*=1.-.6*smoothstep(.40-bw,.46+bw,bf)*smoothstep(1.,.3,bw); float rb=smoothstep(.09+rw,.09,ry); diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.45*smoothstep(.34,.08,ry)),vec3(.36,.225,.13),rb); } else diffuseColor.rgb*=.70*(.90+.16*lnNoise(vWP.xz*.4));',
  emissive: 'if(!gl_FrontFacing) totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.16+uSunColor*max(uSunDir.y,0.)*vec3(1.,.86,.66)*.035+vec3(1.,.62,.30)*uNight*1.1);' });
function canopy(len, w, rise) { const seg = 10, g = new THREE.PlaneGeometry(1, 1, seg, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = (p.getX(i)) * 2.5, e = p.getY(i) * 2; p.setXYZ(i, e * (len / 2 + .9 * (1 - (a / 1.25) ** 2)), rise * (Math.cos(a) - Math.cos(1.25)) / (1 - Math.cos(1.25)), Math.sin(a) / Math.sin(1.25) * w / 2); } g.computeVertexNormals(); if (g.attributes.normal.getY(5) < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]]; g.computeVertexNormals(); } return g; }

/**
 * The outer harbour: two crescent moles curl out from the side quays like a pair of hands. Boats lie bow-out round
 * the outside and in the round pools within; canopies, palms and lamps follow the curve. Absolute X.
 */
/** Stone of the outer harbour: honed ashlar in courses, darker where the water has been. */
const quayStone = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .72 }), 'marina-quaystone', { vPars: 'varying vec3 vQN;', vertex: 'vQN=normal;', fPars: 'varying vec3 vQN;',
  color: `{ vec2 p=vWP.xz+vec2(uOriginX,0.); float al=abs(vQN.x)>.7?p.y:p.x, up=step(.6,abs(vQN.y)); vec2 cs=mix(vec2(2.4,.8),vec2(1.6,.9),up), q=up>.5?p:vec2(al,vWP.y); q.x+=cs.x*.5*mod(floor(q.y/cs.y),2.); vec2 id=floor(q/cs), f=abs(fract(q/cs)-.5)*cs, w=fwidth(q)+1e-4;
    float j=max(smoothstep(cs.x*.5-.02-w.x,cs.x*.5-.01,f.x)*min(1.,.03/w.x),smoothstep(cs.y*.5-.02-w.y,cs.y*.5-.01,f.y)*min(1.,.03/w.y)), big=lnFbm(p*.06+vWP.y*.1);
    diffuseColor.rgb=mix(vec3(.32,.285,.235),vec3(.42,.38,.32),lnHash(id))*(.72+.5*big)*(1.-.55*j); float wet=smoothstep(-1.6,-2.5,vWP.y+.5*lnNoise(vec2(al*.6,3.))); diffuseColor.rgb*=mix(vec3(1.),vec3(.24,.28,.21),wet)*mix(1.,.86,smoothstep(-.1,-1.,vWP.y)); }` });
/** Paving of the squares: small honey flags crossed by bands of dark basalt that run like tide lines on a beach. */
const tideMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .66 }), 'marina-tide', {
  color: `{ vec2 p=vWP.xz+vec2(uOriginX,0.); float az=abs(p.y), s=p.x+2.6*sin(az*.085)+1.1*sin(az*.21+p.x*.05), px=length(fwidth(p))+1e-3, k=fract(s/7.)*7.; vec2 cs=vec2(.6,1.2), q=vec2(p.x,p.y+.6*mod(floor(p.x/.6),2.)), id=floor(q/cs), f=abs(fract(q/cs)-.5)*cs;
    float h=lnHash(id), j=max(smoothstep(.27,.295,f.x),smoothstep(.57,.595,f.y))*smoothstep(.25,.03,px), t=max(smoothstep(.75+px,.75,k),smoothstep(.22+px,.22,abs(k-1.6))*smoothstep(.6,.1,px));
    vec3 c=mix(vec3(.40,.345,.275),vec3(.50,.44,.355),mix(.5,h,smoothstep(.8,.2,px)))*(.78+.4*lnFbm(p*.09)); c=mix(c,vec3(.115,.11,.105)*(.8+.5*h),t*.88); diffuseColor.rgb=c*(1.-.5*j); }`,
  rough: 'roughnessFactor=.58+.2*lnNoise(vWP.xz*1.3);' });
export const MOLE = { X: -322, z: 208, R: 96, w: 13 };
export function outerBasin(walk) {
  const b = new Batch(), fine = new Batch(), plants = new Plants(rng(91, 4)), r = rng(1907), boats = [], spots = [], { x0, x1, z: ZB } = BASIN, W = 14;
  const quay = (xa, xb, za, zb, s, y = 0) => { if (za > zb) [za, zb] = [zb, za]; b.box(quayStone, xa, xb, -8, y - .25, s * za, s * zb); b.box(tideMat, xa - .1, xb + .1, y - .25, y, s * (za - .1), s * (zb + .1)); walk.floor(xa, xb, s * za, s * zb, y); };
  const moor = (x, z, L, yaw) => boats.push({ k: L > 23 ? 'big' : r.chance(.22) ? 'sail' : 'motor', x, z, L, yaw });
  /** A canopy with a lit glass room or an open bar under it, turned by a (0: along x). */
  const pavilion = (x, z, a, len, w, open) => {
    { const ca = Math.cos(a), sa = Math.sin(a), hw = open ? .3 : w / 2 - 1.3, hl = open ? len * .3 : len / 2 - 1.7; for (let p = -hl; p <= hl + .01; p += hl / Math.ceil(hl / .6)) for (let q = -hw; q <= hw + .01; q += hw / Math.ceil(hw / .6)) { const X = x + ca * p - sa * q, Z = z + sa * p + ca * q; walk.wall(X - .3, X + .3, 0, 3, Z - .3, Z + .3); } }
    const m = new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z), put = (mat, g) => b.geo(mat, g, m), bxs = (mat, xa, xb, y0, y1, za, zb) => { const g = new THREE.BoxGeometry(xb - xa, y1 - y0, zb - za); g.translate((xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2); put(mat, g); };
    put(shellTop, canopy(len, w, 1.9).translate(0, 3.5, 0)); for (let q = -len / 2 + 1; q <= len / 2 - 1 + .01; q += (len - 2) / 3) for (const e of [-1, 1]) { const g = new THREE.CylinderGeometry(.09, .13, 3.7, 6); g.translate(q, 1.85, e * (w / 2 - .5)); put(M.bronze, g); }
    for (const e of [-1, 1]) bxs(M.bronze, -len / 2, len / 2, 3.46, 3.6, e * w / 2 - .05, e * w / 2 + .05);
    if (open) { bxs(M.timber, -len * .3, len * .3, 0, 1.1, -.5, .5); bxs(M.lamp, -len * .4, len * .4, 3.95, 4.02, -.05, .05); for (let q = -len * .28; q < len * .3; q += 1.5) { const g = new THREE.CylinderGeometry(.2, .2, .75, 7); g.translate(q, .38, 1.3); put(M.bronze, g); } }
    else { bxs(M.glassClear, -len / 2 + 1.5, len / 2 - 1.5, 0, 3.3, -w / 2 + 1.1, w / 2 - 1.1); bxs(M.timber, -len / 2 + 3, len / 2 - 3, 0, 2.6, -.35, .35); for (const e of [-1, 1]) bxs(M.lamp, -len / 2 + 2, len / 2 - 2, 3.24, 3.28, e * 1.2 - .03, e * 1.2 + .03); for (let q = -len / 2 + 1.5; q < len / 2 - 1; q += 2.4) for (const e of [-1, 1]) bxs(M.bronze, q - .04, q + .04, 0, 3.4, e * (w / 2 - 1.1) - .04, e * (w / 2 - 1.1) + .04); }
  };
  for (const s of [-1, 1]) {
    // quay in front of the portal: a broad stone square with groves, then steps to the water
    quay(x1, -70, 62, ZB + W, s); quay(x0 - W, x1, ZB, ZB + W, s); quay(x0 - W, x0, 60, ZB, s);
    for (let n = 0; n < 3; n++) { b.box(quayStone, x1 - 1.3 * (n + 1), x1 - 1.3 * n, -8, -.6 * (n + 1), s * 66, s * 104); walk.floor(x1 - 1.3 * (n + 1), x1 - 1.3 * n + .1, s * 66, s * 104, -.6 * (n + 1)); }
    for (let z = 122; z < ZB; z += 33) { pavilion(-86, s * z, Math.PI / 2, 21, 10, r.chance(.4)); spots.push({ X: -98, y: 0, z: s * (z + 16), type: 'date_palm', yaw: r() * 6.28, s: r.range(.9, 1.2) }, { X: -91, y: 0, z: s * (z + 17), type: 'olive', yaw: r() * 6.28, s: r.range(.8, 1.1) }); for (const q of [-5, 0, 5]) { table(fine, -99, 0, s * (z + q)); umbrella(fine, -99, 0, s * (z + q)); } }
    // the square: raised groves in two staggered rows, with seats along their edges
    const grove = (xa, xb, za, zb) => { b.box(quayStone, xa, xb, 0, .48, s * za, s * zb); b.box(M.soil, xa + .35, xb - .35, .4, .5, s * (za + .35), s * (zb - .35)); fine.box(M.timber, xa - .06, xa + .5, .48, .54, s * (za + 1), s * (zb - 1)); walk.wall(xa, xb, 0, 1, s * za, s * zb);
      const nx = Math.max(1, Math.round((xb - xa) / 1.3)), nz = Math.round((zb - za) / 1.3), kind = r.pick(['sage', 'silver', 'violet']); for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (r.chance(.82)) plants.bush(xa + .8 + (i + .5) * (xb - xa - 1.6) / nx, .8, s * (za + .8 + (k + .5) * (zb - za - 1.6) / nz), r.range(.5, .85), r.chance(.7) ? kind : r.pick(['white', 'deep', 'silver']));
      for (let z = za + 2.5; z < zb - 1; z += 5.5) spots.push({ X: (xa + xb) / 2 + r.range(-.5, .5), y: .4, z: s * z, type: r.chance(.55) ? 'olive' : 'date_palm', yaw: r() * 6.28, s: r.range(.8, 1.15) }); };
    for (const za of [70, 84]) grove(-107, -103.4, za, za + 10); for (let z = 103; z < 118; z += 40) grove(-96, -90, z, z + 13); for (let z = 131; z < ZB - 8; z += 33) { grove(-108, -104.4, z - 7, z + 7); grove(-79, -74, z + 8, z + 20); }
    for (let z = 66; z < ZB; z += 22) lampPost(b, x1 + 1.4, 0, s * z, 1);
    for (let x = x0 + 24; x < x1 - 30; x += 58) { if (Math.abs(x - MOLE.X) > 60) pavilion(x, s * (ZB + 8), 0, 24, 9, r.chance(.4)); spots.push({ X: x + 29, y: 0, z: s * (ZB + 6), type: r.chance(.7) ? 'date_palm' : 'olive', yaw: r() * 6.28, s: r.range(.85, 1.2) }); }
    quay(MOLE.X - 12, MOLE.X + 12, MOLE.z + MOLE.R + 2, ZB + 1, s);
    b.box(quayStone, x0 - W, x0 - W + 1.6, 0, .5, s * 72, s * ZB); for (let z = 76; z < ZB; z += 2.6) plants.bush(x0 - W + .8, .9, s * z, r.range(1, 1.7), r.pick(['deep', 'sage', 'silver']));
    // the mole. Angle 0 points inland, 90 degrees away from the fairway; its mouth looks towards the gateway quay
    const { X: CX, z: CZ, R, w } = MOLE, A0 = -.42, A1 = -.42 - 5.05, n = 60, at = (a, q) => [CX + Math.cos(a) * q, s * (CZ + Math.sin(a) * q)];
    const slab = (q0, q1, y0, y1, mat, a0 = A0, a1 = A1, seg = n) => { const P = [], N = [], I = []; for (let k = 0; k <= seg; k++) { const a = lerp(a0, a1, k / seg), [ax, az] = at(a, q0), [cx, cz] = at(a, q1); P.push(ax, y0, az, ax, y1, az, ax, y1, az, cx, y1, cz, cx, y1, cz, cx, y0, cz); const c = Math.cos(a), d = s * Math.sin(a); N.push(-c, 0, -d, -c, 0, -d, 0, 1, 0, 0, 1, 0, c, 0, d, c, 0, d); if (k < seg) for (const o of [0, 2, 4]) { const i = k * 6 + o, j = i + 6; s < 0 ? I.push(i, j, i + 1, i + 1, j, j + 1) : I.push(i, i + 1, j, i + 1, j + 1, j); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); b.geo(mat, g); };
    slab(R - w / 2, R + w / 2, -8, 0, quayStone); slab(R - w / 2 + 1, R + w / 2 - 1, -.1, .04, tideMat); slab(R - w / 2 + .1, R - w / 2 + .45, 0, .16, M.bronze); slab(R + w / 2 - .45, R + w / 2 - .1, 0, .16, M.bronze); slab(R - w / 2 - .06, R - w / 2 + .02, -.75, -.68, M.lamp); slab(R + w / 2 - .02, R + w / 2 + .06, -.75, -.68, M.lamp);
    // planting keeps to the inner edge and stops where a pavilion stands, so that five clear metres of promenade follow the outer one
    const RB = R - 4.2, pavs = [1, 4, 7, 10].map(k => lerp(A0, A1, k / 13)), free = a => pavs.every(p => Math.abs(p - a) > .15); let from = null;
    for (let k = 0; k < 92; k++) { const a = lerp(A0, A1, (k + .5) / 92), [x, z] = at(a, R); walk.floor(x - 5.4, x + 5.4, z - 5.4, z + 5.4, 0); }
    for (let a = A0 - .08; a > A1 + .08; a -= .011) { const ok = free(a); if (ok && from === null) from = a; if ((!ok || a - .011 <= A1 + .08) && from !== null) { const m = Math.max(3, Math.round((from - a) / .05)); slab(RB - .8, RB + .8, 0, .46, quayStone, from, a, m); slab(RB + .45, RB + .95, .46, .52, M.timber, from, a, m); from = null; }
      if (!ok) continue; const [px, pz] = at(a, RB - .15 + r.range(-.25, .25)); plants.bush(px, .72, pz, r.range(.5, .8), r.pick(['sage', 'silver', 'sage', 'violet', 'white', 'deep']), .8); const [wx, wz] = at(a, RB); walk.wall(wx - .6, wx + .6, 0, 1, wz - .6, wz + .6); }
    for (const p of pavs) pavilion(...at(p, R - 2.7), Math.atan2(s * Math.cos(p), -Math.sin(p)), 22, 7, pavs.indexOf(p) % 2 === 1);
    for (let k = 1; k < 13; k++) { const a = lerp(A0, A1, k / 13); if (k % 3 !== 1) { const [x, z] = at(a, RB); spots.push({ X: x, y: .3, z, type: 'date_palm', yaw: r() * 6.28, s: r.range(.95, 1.3) }); } const [lx, lz] = at(a + .12, R + w / 2 - .9); b.box(M.metalDark, lx - .06, lx + .06, 0, 5, lz - .06, lz + .06); const g = new THREE.SphereGeometry(.34, 8, 6); g.translate(lx, 5.2, lz); b.geo(M.lamp, g); }
    // a light at each end: a small stone cone with a lamp, answering the lantern in the gateway
    for (const a of [A0 - .03, A1 + .03]) { const [x, z] = at(a, R), g = new THREE.CylinderGeometry(1.1, 2.3, 9, 14); g.translate(x, 4.5, z); b.geo(quayStone, g); const l = new THREE.CylinderGeometry(1, 1, 1.5, 12); l.translate(x, 9.9, z); b.geo(M.lamp, l); const c = new THREE.ConeGeometry(1.6, 1.3, 14); c.translate(x, 11.3, z); b.geo(M.bronze, c); walk.wall(x - 2, x + 2, 0, 9, z - 2, z + 2); }
    // boats, stern to the mole: outside the long ones on the seaward side, small ones towards the fairway
    const land = (x, z, L) => Math.abs(z) + L * .5 > ZB - 3 || x + L * .5 > x1 - 3;
    for (let q = -.62; q > A1 + .1;) { const sea = Math.cos(q) < -.2 ? 1 : 0, near = Math.sin(q) < -.5, L = near ? r.range(12, 19) : sea ? r.range(26, 50) : r.range(16, 27), rr = R + w / 2 + L / 2 + 1.2, beam = L * (L > 23 ? .21 : .27) + 1.6, [x, z] = at(q, rr); if (!land(x, z, L) && r.chance(.93)) moor(x, z, L, Math.atan2(-s * Math.sin(q), Math.cos(q)) + r.range(-.02, .02)); q -= beam / (R + w / 2 + 2) ; }
    for (let q = -.75; q > A1 + .25;) { const L = r.range(12, 24), rr = R - w / 2 - L / 2 - 1.2, beam = (L * .27 + 1.6) / (R - w / 2 - L), [x, z] = at(q, rr); if (r.chance(.86)) moor(x, z, L, Math.atan2(s * Math.sin(q), -Math.cos(q)) + r.range(-.02, .02)); q -= beam; }
    // straight pontoons on the western side
    const finger = (xa, xb, za, zb) => { b.box(M.timber, xa, xb, -1.7, -1.3, s * za, s * zb); b.box(quayStone, xa + .3, xb - .3, -5, -1.7, s * (za + .3), s * (zb - .3)); walk.floor(xa, xb, s * za, s * zb, -1.3); for (let z = za + 5; z < zb; z += 12) { b.box(M.metalLight, xa + .1, xa + .24, -1.3, -.4, s * z - .07, s * z + .07); b.box(M.lamp, xa + .1, xa + .24, -.4, -.3, s * z - .07, s * z + .07); } };
    for (let x = x0 + 60; x < -560; x += 92) { finger(x - 1.6, x + 1.6, ZB - 64, ZB); for (const e of [-1, 1]) for (const k of [0, 1]) { if (r.chance(.15)) continue; const L = r.range(18, 30); moor(x + e * (2 + L * (L > 23 ? .11 : .15)), s * (ZB - 5 - L / 2 - k * 30), L, s * Math.PI / 2); } }
    // swinging moorings: boats lie to the wind on yellow buoys
    for (const [x, z, L] of [[-740, 176, 15], [-800, 132, 12], [-868, 188, 17], [-700, 118, 11], [-920, 140, 14], [-176, 116, 13], [-655, 214, 19]]) { const yaw = 2.75 + .3 * s + r.range(-.2, .2); moor(x, s * z, L, yaw); const g = new THREE.SphereGeometry(.55, 10, 7); g.translate(x + Math.cos(yaw) * (L * .5 + 4), -2.8, s * z - Math.sin(yaw) * (L * .5 + 4)); b.geo(buoy, g); }
  }
  return { b, fine, plants, boats, spots };
}
const buoy = new THREE.MeshStandardMaterial({ color: 0xe0a21c, roughness: .5 });
const lerp = (a, b, t) => a + (b - a) * t;
/** Is this point over the open water of the basin? */
export const overBasin = (X, z) => X > BASIN.x0 && X < BASIN.x1 && Math.abs(z) < BASIN.z || X <= BASIN.x1 + 45 && X >= BASIN.x1 && Math.abs(z) < 62;
