// Harbour bays 3-8 below y = 84, the quays of the gate bays, and the canal banks.
import * as THREE from 'three';
import { M } from '../materials.js';
import { rng } from '../core/rng.js';
import { BAY } from '../config.js';
import { Batch, Pix, Plants, K } from './marina-kit.js';
import { pixelWall } from './marina-gate.js';
import { prism, outline, yachtGeometry, yachtMat } from './marina-ship.js';

const canvas = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: .85, side: THREE.DoubleSide });
export const BERTH = { X: 245, z: -49 };           // where the cruise ship lies, along the north quay
const YG = {}; const yacht = k => YG[k] ??= yachtGeometry(k);
const HULLS = [[.93, .93, .92], [.93, .93, .92], [.90, .90, .88], [.05, .09, .16], [.16, .19, .22], [.55, .48, .40]];

/** Moored craft as instanced meshes. list: [{k, x, z, L, yaw}] */
export function fleet(list, seed, y = -3) {
  const out = [], r = rng(seed, 5); for (const k of ['big', 'motor', 'sail']) { const a = list.filter(b => b.k === k); if (!a.length) continue; const matrices = new Float32Array(16 * a.length), colors = new Float32Array(3 * a.length), m = new THREE.Matrix4(), q = new THREE.Quaternion();
    a.forEach((b, i) => { m.compose(new THREE.Vector3(b.x, y, b.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw), new THREE.Vector3(b.L, b.L * (k === 'motor' ? 1.08 : 1), b.L)).toArray(matrices, i * 16); colors.set(r.pick(HULLS), i * 3); }); out.push({ geometry: yacht(k), material: yachtMat, matrices, colors }); }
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
export function harbourBay(i, walk) {
  const r = rng(i, 818), b = new Batch(), far = new Batch(), pix = new Pix(), plants = new Plants(rng(i, 71)), boats = [], trees = [], X0 = i * BAY, last = i === 8, x1 = last ? 56 : 70;
  for (const s of [-1, 1]) {
    edge(far, -70, 70, s, 70, 97.4, X0, walk);
    const gap = r.chance(.5) ? 1 : -1, g0 = gap > 0 ? 34 : -58, g1 = g0 + 24;                       // a tall public window to the desert
    const F = (x, y) => y < 6 ? 91.5 : y < 20 ? 89.5 : y < 48 ? 87 - (y - 20) * .12 : 83 - (y - 48) * .28;
    for (const [a, c] of [[-70, g0], [g1, 70]]) { pixelWall(r, pix, plants, { side: s, X0: a, X1: c, y0: 0, y1: 6, F, big: [9, 6], amp: .8, dark: .2, seedN: i, plant: 0, minZ: 90.5, small: .1 }); pixelWall(r, pix, plants, { side: s, X0: a, X1: c, y0: 6, y1: 84, F, big: [15, 22], amp: 5.5, dark: .4, seedN: i * 3, plant: .7, minZ: 72 }); walk.wall(X0 + a, X0 + c, 0, 6, s * 90.2, s * 97.5); }
    far.box(M.concrete, g0 - .6, g0, 0, 84, s * 84, s * 97.3); far.box(M.concrete, g1, g1 + .6, 0, 84, s * 84, s * 97.3); walk.wall(X0 + g0, X0 + g1, 0, 6, s * 97, s * 98);
    for (let y = 12; y < 84; y += 12) far.box(M.metalDark, g0, g1, y - .25, y + .25, s * 95.6, s * 96.4); for (let x = g0 + 6; x < g1; x += 6) far.box(M.metalDark, x - .18, x + .18, 0, 84, s * 95.7, s * 96.3);
    // stalactites under the first deck
    const xs = []; for (let x = -68; x < 66;) { const w = r.range(4, 13); xs.push([x, Math.min(70, x + w)]); x += w; } for (const [a, c] of xs) for (let z = 45; z < 76;) { const d = r.range(4, 11), clash = c > -13 && a < 13 && z < 63; if (!clash && r.chance(.72)) { const h = r.range(2, 9) + (r.chance(.16) ? r.range(5, 12) : 0) * (z > 52 ? 1 : .3), k = r.pick([K.DARK, K.DARK, K.BRONZE, K.TERRA, K.STEEL, K.GLASS, K.ROOM]); pix.add(a, c, 84 - h, 84.2, s * z, s * Math.min(78, z + d), k, r(), .14); if (r.chance(.25)) plants.vine(r.range(a, c), 84 - h + .5, s * z, 2, r.range(4, 11), s > 0 ? Math.PI : 0, r.pick(['green', 'green', 'amber'])); } z += d; }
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
    const t0 = gap > 0 ? -58 : 16, t1 = t0 + 42; b.box(M.timber, t0, t1, 0, .75, s * 83, s * 90); b.box(M.stone, t0 - .3, t1 + .3, 0, .3, s * 82.2, s * 83.05); walk.floor(X0 + t0, X0 + t1, s * 83, s * 90.4, .75); walk.floor(X0 + t0, X0 + t1, s * 82.2, s * 83, .35);
    for (let x = t0 + 2.4; x < t1 - 1; x += 4.4) for (const z of [84.8, 88]) { if (r.chance(.12)) continue; table(b, x + r.range(-.3, .3), .75, s * z); if (z < 86 && r.chance(.75)) umbrella(b, x, .75, s * z); }
    b.box(M.timber, t0, t1, 4.6, 4.75, s * 87.4, s * 90.6); for (let x = t0; x <= t1; x += 7) { b.box(M.bronze, x - .08, x + .08, .75, 4.6, s * 87.5, s * 87.65); b.box(M.lamp, x + 2, x + 5, 4.54, 4.6, s * 88.4, s * 88.46); }
    for (let x = -66; x < 67; x += 11) { if (Math.abs(x) < 13) continue; b.box(M.stone, x - 2.6, x + 2.6, 0, .5, s * 77.4, s * 79.6); b.box(M.soil, x - 2.4, x + 2.4, .5, .52, s * 77.6, s * 79.4); for (let q = -2; q <= 2; q++) plants.bush(x + q, .75, s * 78.5 + r.range(-.4, .4), r.range(.55, .85), r.pick(['green', 'green', 'white', 'green'])); trees.push({ x, y: .45, z: s * 78.5, type: r.chance(.6) ? 'date_palm' : 'olive' }); bench(b, x + 5.4, 0, s * 78.5); lampPost(b, x + 5.4, 0, s * 72.6, s); walk.wall(X0 + x - 2.6, X0 + x + 2.6, 0, 1, s * 77.4, s * 79.6); }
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
  const b = new Batch(), r = rng(i, 919), X0 = i * BAY, plants = new Plants(rng(i, 72)), trees = [], boats = [];
  for (const s of [-1, 1]) {
    const split = 130 - X0;
    if (split > -70) edge(b, -70, Math.min(70, split), s, 62.4, 84, X0, walk); if (split < 70) edge(b, Math.max(-70, split), 70, s, 70, 90, X0, walk);
    if (i === 0) { b.box(M.timber, -70, 70, 8.7, 9, s * 62, s * 84); for (let x = -66; x < 70; x += 8) { b.box(M.lamp, x, x + 4, 8.62, 8.7, s * 72.4, s * 72.55); bench(b, x + 2, 0, s * 82.4); } }
    else for (let x = Math.max(-60, split + 8); x < 68; x += 12) { lampPost(b, x, 0, s * 72.6, s); b.box(M.stone, x + 3, x + 8, 0, .5, s * 79, s * 81.6); for (let q = 0; q < 4; q++) plants.bush(x + 3.8 + q * 1.1, .8, s * 80.3, r.range(.7, 1)); trees.push({ x: x + 5.5, y: .45, z: s * 80.3, type: r.chance(.7) ? 'date_palm' : 'olive' }); walk.wall(X0 + x + 3, X0 + x + 8, 0, 1, s * 79, s * 81.6); if (r.chance(.5)) for (const q of [0, 3.6]) { table(b, x + 2 + q, 0, s * 85); umbrella(b, x + 2 + q, 0, s * 85); } }
  }
  if (i === 1) {     // gangways to the ship and the taxi pontoon on the south side
    for (const X of [165, 200]) { const x = X - X0; b.box(M.metalLight, x - 1, x + 1, 3.2, 3.4, -70.5, -67); b.box(M.metalLight, x - 1, x + 1, -.02, .12, -78, -70); const g = new THREE.BoxGeometry(2, .15, 8.4); g.rotateX(Math.atan2(3.2, 7.8)); g.translate(x, 1.7, -74.2); b.geo(M.metalLight, g); for (const q of [-1, 1]) { b.bar(M.metalLight, [x + q, 1.1, -78], [x + q, 4.3, -70.4], .03, 5); b.box(M.metalLight, x + q - .05, x + q + .05, 0, 4.3, -70.5, -70.4); } }
  }
  return { b, plants, trees, boats };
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
    for (let x = x0; x < x1; x += 500) { const e = Math.min(x1, x + 500); b.box(M.stone, x, e, -8, -.02, s * 60, s * 61.4); b.box(M.stone, x, e, -8, -2.3, s * 58.6, s * 60.1); b.box(M.paving, x, e, -2, 0, s * 60.8, s * 72); b.box(M.stone, x, e, -.4, .04, s * 60, s * 60.8); b.box(M.stone, x, e, -2, .45, s * 72, s * 72.4); b.box(M.soil, x, e, -2, .38, s * 72.4, s * 76); b.box(M.lamp, x, e, -.6, -.55, s * 59.97, s * 60.02); }
    walk.floor(x0, x1, s * 60.2, s * 72, 0); walk.wall(x0, x1, 0, .9, s * 72, s * 74); b.box(M.stone, x0 - 6, x0, -8, .04, s * 56, s * 78);
    for (let x = x0 + 12; x < x1 - 4; x += 25) { b.box(M.metalDark, x - .08, x + .08, 0, 1, s * 61.6, s * 61.76); b.box(M.lamp, x - .07, x + .07, .85, .97, s * 61.55, s * 61.8); if (Math.round(x / 25) % 3 === 0) bench(b, x + 9, 0, s * 70.6); }
    for (let x = x0 + 10; x < x1 - 14; x += 10.5) spots.push({ X: x + r.range(-.6, .6), y: .3, z: s * 74.4, type: 'date_palm', yaw: r() * 6.28, s: r.range(.85, 1.2) });
    // groves behind the embankment
    for (let x = x0 + 20; x < x1 - 30; x += 5.2) for (let q = 0; q < 2; q++) { const z = 80 + Math.pow(r(), 1.3) * 190; spots.push({ X: x + r.range(-5, 5), y: -.6, z: s * z, type: z > 95 && r.chance(.3) ? 'acacia' : r.chance(.6) ? 'mangrove' : 'broad', yaw: r() * 6.28, s: r.range(.8, 1.5) }); }
    // lateral marks: green to port and red to starboard coming in from the sea
  }
  const red = new THREE.MeshStandardMaterial({ color: 0xc4302b, roughness: .5, emissive: 0x801008, emissiveIntensity: .25 }), green = new THREE.MeshStandardMaterial({ color: 0x1d8a4d, roughness: .5, emissive: 0x085020, emissiveIntensity: .25 });
  for (let x = x0 + 60; x < x1 - 80; x += 260) for (const s of [-1, 1]) { const m = s < 0 ? red : green, z = s * 54; const g = new THREE.CylinderGeometry(1.1, 1.25, 1.2, 14); g.translate(x, -2.8, z); b.geo(m, g); const c = s < 0 ? new THREE.CylinderGeometry(.42, .5, 2.4, 10) : new THREE.ConeGeometry(.62, 2.6, 12); c.translate(x, -1, z); b.geo(m, c); const l = new THREE.SphereGeometry(.2, 8, 6); l.translate(x, .5, z); b.geo(m, l); }
  return { b, spots };
}
