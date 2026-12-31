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
// lumps: leaf masses on branch tips, of radius `lump` (metres); size: half width of a spray.
export const SPECIES = {
  big:      { cy: 12.2, rx: 6.4, ry: 5.2, lumps: 23, lump: 2.05, cells: ['ficus', 'round', 'ficus'], cards: 44, size: .74, trunk: .26, stems: 1 },
  broad:    { cy: 9.4, rx: 4.5, ry: 4.3, lumps: 19, lump: 1.5, cells: ['ficus', 'round', 'ficus'], cards: 40, size: .62, trunk: .24, stems: 1 },
  ficus:    { cy: 6.2, rx: 3.9, ry: 3.2, lumps: 17, lump: 1.3, cells: ['round', 'ficus'], cards: 38, size: .55, trunk: .2, stems: 1 },
  tall:     { cy: 10.6, rx: 2.8, ry: 6.2, lumps: 21, lump: 1.25, cells: ['glossy', 'round'], cards: 38, size: .56, trunk: .2, stems: 1 },
  olive:    { cy: 4.3, rx: 2.9, ry: 2.1, lumps: 16, lump: .95, cells: ['olive'], cards: 34, size: .46, trunk: .2, stems: 3 },
  lean:     { cy: 7.0, rx: 3.0, ry: 3.2, lumps: 15, lump: 1.1, cells: ['round', 'ficus'], cards: 36, size: .5, trunk: .14, stems: 1, lean: 2.6 },
  small:    { cy: 3.2, rx: 1.75, ry: 1.5, lumps: 12, lump: .62, cells: ['olive', 'round'], cards: 28, size: .36, trunk: .09, stems: 2 },
  acacia:   { cy: 5.7, rx: 4.5, ry: 1.1, lumps: 19, lump: 1.05, cells: ['acacia'], cards: 26, size: .62, trunk: .22, stems: 3, flat: true },
  mangrove: { cy: 2.9, rx: 3.0, ry: 2.0, lumps: 15, lump: .95, cells: ['glossy'], cards: 32, size: .46, trunk: .1, stems: 6 },
  // a shrub, or the leafy mass that sits on a ledge: about 1 m high and 2.2 m across
  bush:     { cy: .62, rx: .92, ry: .55, lumps: 7, lump: .42, cells: ['round', 'glossy', 'round'], cards: 15, size: .33, trunk: 0, stems: 0, foot: true },
  bloom:    { cy: .62, rx: .92, ry: .55, lumps: 7, lump: .42, cells: ['magenta', 'magenta', 'round'], cards: 15, size: .33, trunk: 0, stems: 0, foot: true },
  autumn:   { cy: .62, rx: .92, ry: .55, lumps: 7, lump: .42, cells: ['amber', 'amber', 'round'], cards: 15, size: .33, trunk: 0, stems: 0, foot: true },
  white:    { cy: .62, rx: .92, ry: .55, lumps: 7, lump: .42, cells: ['white', 'round'], cards: 15, size: .33, trunk: 0, stems: 0, foot: true },
  maple:    { cy: 5.2, rx: 3.4, ry: 2.7, lumps: 17, lump: 1.1, cells: ['amber'], cards: 34, size: .5, trunk: .16, stems: 2 },
};

/** Lod 0: hundreds of fine sprays gathered in lumps on real branch tips, with gaps between the lumps; lod 1: the same tree with fewer, larger sprays. */
export function tree(name, lod, density) {
  const s = SPECIES[name], r = rng(77, name.length, name.charCodeAt(0), name.charCodeAt(1)), b = builder();
  const lean = s.lean || 0, C = V(0, s.cy, lean), H = s.cy + s.ry, full = .5 + .5 * density;
  const swayAt = y => .55 * Math.pow(Math.max(0, y) / H, 2) * Math.min(1.4, H / 8);
  // lumps: an uneven golden spiral over the upper part of the crown, plus a few inside
  const lumps = [];
  for (let i = 0; i < s.lumps; i++) {
    const inner = i >= s.lumps - Math.ceil(s.lumps * .14), t = (i + .5) / s.lumps, u = s.flat ? r.range(-.5, .8) : 1 - t * 1.55, a = i * 2.39996 + r.range(-.35, .35);
    const h = Math.sqrt(Math.max(0, 1 - u * u)), k = inner ? r.range(.1, .4) : r.range(.56, .9) * (1 - .3 * s.lump / s.rx);
    const R = s.lump * r.range(.78, 1.22), rad = s.flat ? Math.sqrt(t) * .92 : h * k;
    lumps.push({ rich: r.range(-.13, .13), p: V(C.x + Math.cos(a) * rad * s.rx, C.y + (s.flat ? u * s.ry * .6 - rad * rad * .5 : (inner ? 0 : u) * k * s.ry * 1.05), C.z + Math.sin(a) * rad * s.rx), R, tint: r.range(-.16, .2), dark: r.range(.78, 1.24) });
  }
  // wood
  const stems = lod ? Math.min(2, s.stems) : s.stems, sides = lod ? 5 : 8;
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4 + 1, spread = s.stems > 1 ? 1 : 0;
    const foot = V(Math.cos(a) * s.trunk * 1.4 * spread, -.25, Math.sin(a) * s.trunk * 1.4 * spread);
    const fork = V(Math.cos(a) * s.rx * .2 * spread, (s.cy - s.ry * .75) * (s.stems > 3 ? .45 : .85), lean * .45 + Math.sin(a) * s.rx * .2 * spread);
    const rad = s.trunk / Math.sqrt(Math.max(1, s.stems * .6)), knee = foot.clone().lerp(fork, .5); knee.z -= lean * .14; knee.x += r.range(-.18, .18) * Math.min(1, s.trunk * 4);
    if (!lod) b.limb(foot, foot.clone().lerp(knee, .16), rad * 1.7, rad * 1.12, sides, 0, 0);
    b.limb(foot, knee, rad * 1.15, rad, sides, 0, swayAt(knee.y)); b.limb(knee, fork, rad, rad * .75, sides, swayAt(knee.y), swayAt(fork.y));
    // a leader carries on up through the crown; limbs leave it for the lumps
    const top = C.clone().add(V(Math.cos(a) * s.rx * .25 * spread, s.ry * (s.flat ? 0 : .45), Math.sin(a) * s.rx * .25 * spread)), leader = y => fork.clone().lerp(top, y);
    if (!s.flat) b.limb(fork, top, rad * .72, rad * .2, lod ? 4 : 6, swayAt(fork.y), swayAt(top.y));
    lumps.forEach((l, j) => {
      if (j % stems !== i || (lod && j % 2)) return;
      const from = s.flat ? fork : leader(Math.min(.8, Math.max(0, (l.p.y - fork.y - l.R) / Math.max(1, top.y - fork.y) * .7))), mid = from.clone().lerp(l.p, .55); mid.y += s.flat ? .3 : -.05 * from.distanceTo(l.p);
      const w = rad * (s.flat ? .5 : .36);
      if (lod) return b.limb(from, l.p, w, w * .3, 3, swayAt(from.y), swayAt(l.p.y));
      b.limb(from, mid, w, w * .6, 5, swayAt(from.y), swayAt(mid.y)); b.limb(mid, l.p, w * .6, w * .22, 4, swayAt(mid.y), swayAt(l.p.y));
      for (let q = 0; q < 3; q++) { const e = l.p.clone().add(V(r.range(-1, 1), r.range(-.3, 1), r.range(-1, 1)).normalize().multiplyScalar(l.R * .8)); b.limb(mid.clone().lerp(l.p, .7), e, w * .3, w * .08, 3, swayAt(l.p.y), swayAt(e.y)); }
    });
  }
  const per = lod ? Math.max(3, Math.round(s.cards * .2)) : Math.round(s.cards * full), size = lod ? s.lump * .62 : s.size / Math.sqrt(full);
  let c = 0;
  for (const l of lumps) for (let i = 0; i < per; i++, c++) {
    const y = 1 - 2 * (i + .5) / per, a = i * 2.39996 + r.range(-.5, .5), h = Math.sqrt(1 - y * y), rad = lod ? r.range(.35, .72) : i % 5 === 4 ? r.range(.15, .5) : r.range(.6, 1);
    const dir = V(Math.cos(a) * h, y * (s.flat ? .42 : .82), Math.sin(a) * h), p = l.p.clone().addScaledVector(dir, l.R * rad);
    if (s.foot && p.y < .05) p.y = r.range(.05, .3);
    const n = dir.clone().multiplyScalar(.8).add(V(r.range(-.8, .8), r.range(-.3, .9), r.range(-.8, .8))).normalize();
    if (s.flat) n.set(dir.x * .3 + r.range(-.25, .25), 1, dir.z * .3 + r.range(-.25, .25)).normalize();
    const ax = V(r.range(-1, 1), r.range(-.5, .5), r.range(-1, 1)).cross(n).normalize(), up = n.clone().cross(ax), half = size * r.range(.78, 1.2);
    // occlusion: dark between and under the lumps and deep in the crown, open on the outside and on top
    const e = V((p.x - C.x) / s.rx, (p.y - C.y) / s.ry, (p.z - C.z) / s.rx), depth = THREE.MathUtils.smoothstep(e.length(), .2, .95), sky = THREE.MathUtils.clamp(e.y * .5 + .55, 0, 1);
    const own = .22 + .9 * THREE.MathUtils.smoothstep(rad * (.5 + .5 * y), -.2, .85);
    const k = Math.max(.14, own * (.2 + .92 * depth) * (.68 + .5 * sky)) * l.dark * r.range(.84, 1.18), tip = own * depth * sky;
    const bent = q => V(q.x - l.p.x, q.y - l.p.y, q.z - l.p.z).multiplyScalar(.5 / l.R).add(V((q.x - C.x) / s.rx * .95, (q.y - C.y) / s.ry * .8 + .35, (q.z - C.z) / s.rx * .95)).normalize();
    b.card(CELL[lod && s.cells[0] !== 'acacia' && s.cells[0] !== 'olive' && s.cells[c % s.cells.length] === 'ficus' ? 'umbrella' : s.cells[c % s.cells.length]], p, ax.multiplyScalar(half), up.multiplyScalar(half), bent, [k * (1 + .28 * tip + l.tint), k * (1 + .22 * tip), k * (1 - .12 * tip - l.tint + l.rich)], swayAt(p.y), lod ? .5 : 1);
  }
  return b.build();
}

/** Unit crown: crossed cards of radius 1 about the origin (used by districts that draw their own far trees). */
export function blob(cell, horizontal = true) {
  const b = builder(), bent = q => V(q.x, q.y + .55, q.z).normalize();
  for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + .3; b.card(CELL[cell], V(0, 0, 0), V(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12), V(0, 1.12, 0), bent, [.95, .97, .9], .12, .4); }
  if (horizontal) b.card(CELL[cell], V(0, .12, 0), V(.95, 0, 0), V(0, .12, -.95), bent, [1.08, 1.1, 1], .12, .4);
  return b.build();
}

/** A soft mound of sprays about 1 m high and 1.4 m across. */
export function shrub(cell, seed, cards, size = .5) {
  const r = rng(seed, 5), b = builder(), n = Math.round(cards * 1.8), h0 = size * .74;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = i ? Math.sqrt(r()) * .6 : 0, top = (1 - d * .55), t = i % 4 === 3 ? r.range(.15, .5) : r.range(.6, 1), p = V(Math.cos(a) * d, .1 + .72 * top * t, Math.sin(a) * d);
    const nn = V(p.x * 1.4, .75, p.z * 1.4).add(V(r.range(-.6, .6), r.range(-.3, .3), r.range(-.6, .6))).normalize();
    const u = V(r.range(-1, 1), r.range(-.2, .2), r.range(-1, 1)).cross(nn).normalize(), v = nn.clone().cross(u);
    const k = r.range(.8, 1.15) * (.25 + .8 * t * (.5 + .5 * p.y)), h = h0 * r.range(.8, 1.2);
    b.card(CELL[cell], p, u.multiplyScalar(h), v.multiplyScalar(h), q => V(q.x, .7, q.z).normalize(), [k, k, k], .06 * p.y, 1);
  }
  return b.build();
}

/** Grass or reeds: crossed upright cards, height h. */
export function tuft(cell, w, h) {
  const b = builder();
  for (let i = 0; i < 3; i++) { const a = i * 1.05; b.card(CELL[cell], V(0, h / 2 - .06, 0), V(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), V(Math.sin(a * 2.3) * .08, h / 2, Math.cos(a * 1.7) * .08), V(0, 1, 0), [1, 1, 1], h * .14, .4, 0); }
  return b.build();
}

/** Ground cover close to the eye: low upright sprays .15-.4 m high over a metre and a half. */
export function sprigs(seed) {
  const r = rng(seed, 61), b = builder();
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + r(), d = Math.sqrt((i + .5) / 8) * .72, h = r.range(.09, .2), w = r.range(.13, .27), t = r() * 6.283, k = r.range(.7, 1.1);
    b.card(CELL.cover, V(Math.cos(a) * d, h - .04, Math.sin(a) * d), V(Math.cos(t) * w, 0, Math.sin(t) * w), V(r.range(-.09, .09), h, r.range(-.09, .09)), V(0, 1, 0), [k, k, k], .02, .3, 0);
  }
  return b.build();
}

/** A length of trailing growth hanging below y = 0, `len` deep, in a plane facing +z: strands of very mixed length under a leafy head. */
export function vine(seed, len, width, strands, lod = 0) {
  const r = rng(seed, 91), b = builder(), n = lod ? strands : Math.round(strands * 1.6);
  for (let i = 0; i < n; i++) {
    const x = ((i + .5) / n - .5) * width + r.range(-.4, .4), L = len * r.range(.16, 1) * (.75 + .25 * Math.sin(i * 1.7)), w = Math.min(1.1, width / n * r.range(1.2, 1.7)) * (lod ? 1.5 : 1);
    const z = r.range(-.25, .45), yaw = r.range(-.6, .6), k = r.range(.55, 1.1), tall = 4.2 * w, seg = lod ? 1 : Math.max(1, Math.ceil(L / (tall * .72)));   // short lengths, overlapped: one long card would pull its leaves into ribbons
    for (let j = 0; j < seg; j++) {
      const y0 = .25 - L * j / seg, y1 = .25 - L * (j + 1) / seg - (j < seg - 1 ? tall * .3 : 0), flip = j % 2 ? -w : w, shade = k * (.82 + .3 * ((j * 7 + i * 3) % 5) / 4), nrm = V(Math.sin(yaw) * -.6, .4, 1).normalize();
      b.card(CELL.vine, V(x + j * r.range(-.15, .15), (y0 + y1) / 2, z - j * .06), V(Math.cos(yaw) * flip, 0, Math.sin(yaw) * flip), V(0, (y0 - y1) / 2, 0), nrm, [shade * (1 + .1 * Math.sin(i * 2.3)), shade, shade * .95], .3 * Math.min(1, -y0 / 5), 1, .3 * Math.min(1, -y1 / 4));
    }
  }
  if (!lod) for (let i = 0; i < strands * 2; i++) {
    const x = (r() - .5) * width, h = r.range(.3, .5), y = r.range(-.7, .45), z = r.range(0, .6), k = .4 + .6 * THREE.MathUtils.clamp(z + y * .6 + .2, 0, 1), a = r.range(-.7, .7);
    b.card(CELL[i % 3 ? 'round' : 'glossy'], V(x, y, z), V(Math.cos(a) * h, r.range(-.2, .2), Math.sin(a) * h), V(0, h * .9, r.range(-.25, .1)), V(Math.sin(a) * -.7, .5, .8).normalize(), [k, k, k * .95], .05, 1);
  }
  return b.build();
}
