// Plant prototypes: trunks and leaf-cluster cards merged into one geometry per
// species and level of detail, all drawn with the leaf atlas.
// Attributes: position, normal (bent out from the crown), uv, color, aWind
// (x = sway in metres in a gale, y = leaf flutter, 0 for wood).
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { CELL } from './greenery-atlas.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

export function builder() {
  const P = [], N = [], T = [], C = [], W = [], I = [];
  const vert = (p, n, u, v, c, sway, flut) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); T.push(u, v); C.push(c[0], c[1], c[2]); W.push(sway, flut); return P.length / 3 - 1; };
  const uvOf = (cell, u, v) => [((cell % 4) + .004 + u * .992) / 4, (Math.floor(cell / 4) + .004 + v * .992) / 4];
  /** card centred at c with half-axes a (right) and b (up) */
  function card(cell, c, a, b, normal, col, sway = 0, flut = 1, swayBottom = sway) {
    const k = [];
    for (const [s, t, u, v] of [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]]) {
      const p = c.clone().addScaledVector(a, s).addScaledVector(b, t), [U, Vv] = uvOf(cell, u, v);
      k.push(vert(p, typeof normal === 'function' ? normal(p) : normal, U, Vv, col, t < 0 ? swayBottom : sway, flut));
    }
    I.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  /** tapered limb */
  function limb(p0, p1, r0, r1, sides, sway0 = 0, sway1 = 0) {
    const d = p1.clone().sub(p0).normalize(), a = V(1, 0, 0).cross(d); if (a.lengthSq() < .01) a.set(0, 0, 1).cross(d); a.normalize(); const b = d.clone().cross(a);
    const ring = (p, rad, v, sway) => { const out = []; for (let i = 0; i <= sides; i++) { const t = i / sides * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); const [U, Vv] = uvOf(CELL.bark, i / sides, v); out.push(vert(p.clone().addScaledVector(n, rad), n, U, Vv, [1, 1, 1], sway, 0)); } return out; };
    const q = ring(p0, r0, 1, sway0), s = ring(p1, r1, 0, sway1);
    for (let i = 0; i < sides; i++) I.push(q[i], q[i + 1], s[i + 1], q[i], s[i + 1], s[i]);
  }
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(W, 2)); g.setIndex(I); g.computeBoundingSphere(); g.userData.shared = true;
    return g;
  }
  return { card, limb, build };
}

// Crown: centre height cy, radii rx (across) and ry; lean moves it towards +z.
export const SPECIES = {
  ficus:    { cy: 6.2, rx: 4.2, ry: 3.4, cells: ['ficus', 'ficus', 'round'], cards: 170, size: 1.24, trunk: .2, stems: 1 },
  broad:    { cy: 9.6, rx: 4.6, ry: 4.6, cells: ['ficus', 'round', 'ficus'], cards: 200, size: 1.4, trunk: .25, stems: 1 },
  tall:     { cy: 10.4, rx: 2.7, ry: 6.4, cells: ['glossy', 'ficus'], cards: 175, size: 1.2, trunk: .2, stems: 1 },
  olive:    { cy: 4.3, rx: 2.9, ry: 2.1, cells: ['olive'], cards: 170, size: .82, trunk: .22, stems: 3 },
  lean:     { cy: 7.0, rx: 3.1, ry: 3.4, cells: ['ficus', 'round'], cards: 150, size: 1.04, trunk: .14, stems: 1, lean: 2.6 },
  small:    { cy: 3.2, rx: 1.75, ry: 1.55, cells: ['olive', 'round'], cards: 100, size: .62, trunk: .1, stems: 2 },
  acacia:   { cy: 5.7, rx: 4.5, ry: 1.15, cells: ['acacia'], cards: 170, size: 1.1, trunk: .24, stems: 3, flat: true },
  mangrove: { cy: 2.9, rx: 3.0, ry: 2.1, cells: ['glossy'], cards: 160, size: .85, trunk: .12, stems: 6 },
};

function crownPoint(r, s, out) {
  const a = r() * Math.PI * 2, u = r.range(-1, 1), rad = out ? r.range(.7, .96) : r.range(.3, .75), h = Math.sqrt(1 - u * u);
  return V(Math.cos(a) * h * s.rx * rad, u * s.ry * rad, Math.sin(a) * h * s.rx * rad);
}
/** lod 0: many small sprays and branches; lod 1: fewer, larger sprays and a trunk. */
export function tree(name, lod, density) {
  const s = SPECIES[name], r = rng(77, name.length, name.charCodeAt(0), name.charCodeAt(1)), b = builder();
  const lean = s.lean || 0, C = V(0, s.cy, lean), H = s.cy + s.ry;
  const swayAt = y => .55 * Math.pow(Math.max(0, y) / H, 2) * Math.min(1.4, H / 8);
  const n = Math.round(s.cards * (lod ? .26 : .55 + .45 * density)), size = s.size * (lod ? 1.9 : Math.sqrt(1 / (.55 + .45 * density)));
  // wood
  const stems = lod ? Math.min(2, s.stems) : s.stems, sides = lod ? 4 : 6;
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4 + 1, spread = s.stems > 1 ? 1 : 0;
    const foot = V(Math.cos(a) * s.trunk * 1.4 * spread, -.25, Math.sin(a) * s.trunk * 1.4 * spread);
    const fork = V(Math.cos(a) * s.rx * .2 * spread, (s.cy - s.ry * .7) * (s.stems > 3 ? .45 : .85), lean * .45 + Math.sin(a) * s.rx * .2 * spread);
    const rad = s.trunk / Math.sqrt(Math.max(1, s.stems * .6));
    const knee = foot.clone().lerp(fork, .5); knee.z -= lean * .14; knee.x += r.range(-.15, .15);
    b.limb(foot, knee, rad * 1.25, rad, sides, 0, swayAt(knee.y)); b.limb(knee, fork, rad, rad * .75, sides, swayAt(knee.y), swayAt(fork.y));
    const limbs = lod ? 2 : Math.ceil(6 / stems);
    for (let j = 0; j < limbs; j++) { const tip = C.clone().add(crownPoint(r, s, false)); b.limb(fork, tip, rad * .6, rad * .12, lod ? 3 : 4, swayAt(fork.y), swayAt(tip.y)); }
  }
  // leaves: sprays over the crown shell and some inside, lumpy rather than a smooth ball
  const lumps = Array.from({ length: 9 }, () => crownPoint(r, s, true));
  for (let i = 0; i < n; i++) {
    const rel = i % 4 === 3 ? crownPoint(r, s, false) : crownPoint(r, s, true);
    if (i % 3 === 0) { const l = lumps[r.int(0, 8)]; rel.lerp(l, .55).multiplyScalar(1.1); }
    const p = C.clone().add(rel);
    const out = V(rel.x / s.rx, rel.y / s.ry, rel.z / s.rx);
    const nn = out.clone().normalize().addScaledVector(UP, .45).add(V(r.range(-.5, .5), r.range(-.3, .5), r.range(-.5, .5))).normalize();
    const a = V(r.range(-1, 1), r.range(-.25, .25), r.range(-1, 1)).cross(nn).normalize(), u = nn.clone().cross(a);
    if (s.flat) { nn.set(rel.x / s.rx * .35, 1, rel.z / s.rx * .35).normalize(); a.set(r.range(-1, 1), 0, r.range(-1, 1)).normalize(); u.crossVectors(a, nn).add(V(0, r.range(-.35, .35), 0)); }
    const depth = Math.min(1, out.length()), h = THREE.MathUtils.clamp(out.y * .5 + .5, 0, 1);
    const k = (.5 + .5 * h) * (.55 + .5 * depth) * r.range(.85, 1.15);
    const half = size * r.range(.75, 1.2) * .72;
    const bent = q => V((q.x - C.x) / s.rx, (q.y - C.y) / s.ry + .35, (q.z - C.z) / s.rx).normalize();
    b.card(CELL[s.cells[i % s.cells.length]], p, a.multiplyScalar(half), u.multiplyScalar(half), bent, [k * 1.02, k * 1.05, k * .95], swayAt(p.y), lod ? .5 : 1);
  }
  return b.build();
}

/** Unit crown for the far levels: crossed cards of radius 1 about the origin. */
export function blob(cell, horizontal = true) {
  const b = builder(), bent = q => V(q.x, q.y + .55, q.z).normalize();
  for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + .3; b.card(CELL[cell], V(0, 0, 0), V(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12), V(0, 1.12, 0), bent, [.95, .97, .9], .12, .4); }
  if (horizontal) b.card(CELL[cell], V(0, .12, 0), V(.95, 0, 0), V(0, .12, -.95), bent, [1.08, 1.1, 1], .12, .4);
  return b.build();
}

/** A soft mound of sprays about 1 m high and 1.4 m across. */
export function shrub(cell, seed, cards, size = .5) {
  const r = rng(seed, 5), b = builder();
  for (let i = 0; i < cards; i++) {
    const a = r() * 6.283, d = i ? Math.sqrt(r()) * .55 : 0, p = V(Math.cos(a) * d, r.range(.2, .75) * (1 - d * .5), Math.sin(a) * d);
    const n = V(p.x * 1.4, .75, p.z * 1.4).add(V(r.range(-.4, .4), 0, r.range(-.4, .4))).normalize();
    const u = V(r.range(-1, 1), r.range(-.2, .2), r.range(-1, 1)).cross(n).normalize(), v = n.clone().cross(u);
    const k = r.range(.75, 1.1) * (.7 + p.y * .45), h = size * r.range(.8, 1.2);
    b.card(CELL[cell], p, u.multiplyScalar(h), v.multiplyScalar(h), q => V(q.x, .9, q.z).normalize(), [k, k, k], .06 * p.y, 1);
  }
  return b.build();
}

/** Grass or reeds: crossed upright cards, height h. */
export function tuft(cell, w, h) {
  const b = builder();
  for (let i = 0; i < 3; i++) { const a = i * 1.05; b.card(CELL[cell], V(0, h / 2 - .06, 0), V(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), V(Math.sin(a * 2.3) * .08, h / 2, Math.cos(a * 1.7) * .08), V(0, 1, 0), [1, 1, 1], h * .14, .4, 0); }
  return b.build();
}

/** Ground cover: two low, slightly tilted mats, about 2.2 m across. */
export function mat(cell) {
  const b = builder(), n = V(0, 1, 0);
  b.card(CELL[cell], V(0, .1, 0), V(1.15, .14, 0), V(0, -.08, -1.15), n, [1, 1, 1], 0, .12);
  b.card(CELL[cell], V(.35, .24, -.25), V(.5, -.16, .5), V(.5, .2, -.5), n, [1.12, 1.15, 1], 0, .2);
  return b.build();
}

/** A length of trailing growth hanging below y = 0, `len` deep, in a plane facing +z. */
export function vine(seed, len, width, strands, lod = 0) {
  const r = rng(seed, 91), b = builder();
  for (let i = 0; i < strands; i++) {
    const x = ((i + .5) / strands - .5) * width + r.range(-.35, .35), L = len * r.range(.45, 1), w = width / strands * r.range(.75, 1.15) * (lod ? 1.2 : 1);
    const z = r.range(-.18, .3), yaw = r.range(-.45, .45), k = r.range(.75, 1.15);
    const seg = lod ? 1 : L > 4 ? 2 : 1;
    for (let j = 0; j < seg; j++) {
      const y0 = .25 - L * j / seg, y1 = .25 - L * (j + 1) / seg;
      b.card(CELL.vine, V(x + j * .2, (y0 + y1) / 2, z - j * .06), V(Math.cos(yaw) * w, 0, Math.sin(yaw) * w), V(0, (y0 - y1) / 2 + .1, 0), V(0, .45, 1).normalize(), [k, k, k * .9], .3 * Math.min(1, -y0 / 5), 1.2, .3 * Math.min(1, -y1 / 4));
    }
  }
  // a leafy head where it spills over the edge
  if (!lod) for (let i = 0; i < strands; i++) { const x = ((i + .5) / strands - .5) * width, h = r.range(.45, .75); b.card(CELL.round, V(x, r.range(-.2, .3), .22), V(h, r.range(-.2, .2), 0), V(0, h * .8, -.15), V(0, .6, .8), [1, 1.05, .9], .05, 1); }
  return b.build();
}

/** Living wall: a ragged 4 x 4 m mat of sprays on a face looking +z, centred on the origin. */
export function wallPatch(seed, lod = 0) {
  const r = rng(seed, 23), b = builder(), n = lod ? 2 : 4;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = V(((i + r.range(.1, .9)) / n - .5) * 4, ((j + r.range(.1, .9)) / n - .5) * 4, r.range(.08, .5));
    const h = 2.9 / n * r.range(.8, 1.15), a = r.range(-.5, .5), k = r.range(.7, 1.15) * (1 + p.y * .08);
    b.card(CELL[r() < .6 ? 'ficus' : r() < .5 ? 'round' : 'olive'], p, V(Math.cos(a) * h, Math.sin(a) * h, r.range(-.2, .2)), V(-Math.sin(a) * h, Math.cos(a) * h, r.range(-.35, .05)), V(r.range(-.3, .3), r.range(.1, .7), 1).normalize(), [k, k, k * .9], .05, 1);
  }
  if (!lod) for (let i = 0; i < 3; i++) b.card(CELL.vine, V(r.range(-1.6, 1.6), r.range(-2.6, -1.2), r.range(.2, .45)), V(r.range(.5, .8), 0, 0), V(0, r.range(1.2, 1.8), 0), V(0, .4, 1).normalize(), [1, 1.05, .9], .12, 1.2, .25);
  return b.build();
}

/** Trimmed-but-loose hedge, 3 m long, .9 m high. */
export function hedge(seed) {
  const r = rng(seed, 17), b = builder();
  for (let i = 0; i < 30; i++) {
    const p = V(r.range(-1.45, 1.45), r.range(.2, .7), r.range(-.22, .22)), a = r.range(-.6, .6), h = r.range(.3, .5), k = .65 + p.y * .6;
    b.card(CELL[i % 5 ? 'round' : 'glossy'], p, V(Math.cos(a) * h, r.range(-.1, .1), Math.sin(a) * h), V(0, h * .85, r.range(-.3, .3)), q => V(0, .8, q.z * 3).normalize(), [k, k, k], .03, 1);
  }
  return b.build();
}
