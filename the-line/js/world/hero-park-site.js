// Park district, a building site: one bay's share of geometry, plants, floors and walls.
// Everything is placed with `a` = X - 4760 (metres inland of bay 34's core), so pieces may
// cross bay borders; `ox` turns that into bay-local x.
import * as THREE from 'three';
import { Writer, K, ALL, YP, YN, facade } from './hero-park-geo.js';
import { Plants } from './hero-park-plants.js';
import { Crowd } from './hero-park-people.js';
import * as MT from './hero-park-mat.js';
import { M } from '../materials.js';
import { rng } from '../core/rng.js';

const SMALL = /^(grass|reed|herb|low|white|bloom|heath)$/;
export class Site {
  constructor(ox, lod, figures) { this.ox = ox; this.lod = lod; this.figures = figures; this.P = new Plants(); this.walk = []; this.solid = []; this.extra = []; this.rocks = new Map(); this.rail = []; this.crowd = null; this.bands = new Map(); this.level(3); }
  /** Work on ground k (0 floor .. 5 roof): what is built next is stored, and later hidden, with that level. */
  level(k) {
    let b = this.bands.get(k);
    if (!b) { const mk = cap => { const W = new Writer(cap), v = W.vert, ox = this.ox; W.vert = (x, ...r) => v.call(W, x - ox, ...r); return W; };
      b = { W: mk(this.lod > 1 ? 1 << 10 : 1 << 14), P: new Plants(), rail: [], rocks: new Map(), people: this.figures ? new Crowd(this.figures) : null }; if (this.lod < 2) b.W.fine = mk(1 << 13); b.W.fineTop = 100 * k + 44; this.bands.set(k, b); }
    this.W = b.W; this.F = b.W.fine || b.W; this.small = b.P; this.rail = b.rail; this.rocks = b.rocks; this.crowd = b.people; this.k = k; return this;
  }
  plant(k, a, y, z, s, yaw, sy) { (SMALL.test(k) ? this.small : this.P).add(k, a - this.ox, y, z, s, yaw, sy); }
  floor(a0, a1, z0, z1, y, y1, axis) { const w = { x0: a0 - this.ox, x1: a1 - this.ox, z0: Math.min(z0, z1), z1: Math.max(z0, z1), y }; if (y1 !== undefined) { w.y1 = y1; w.axis = axis; } this.walk.push(w); }
  wall(a0, a1, y0, y1, z0, z1) { this.solid.push({ x0: a0 - this.ox, x1: a1 - this.ox, y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1) }); }
  person(pose, a, y, z, yaw, who) { this.crowd?.add(pose, a - this.ox, y, z, yaw, who); }
  /** box with an optional collision body */
  box(id, a0, a1, y0, y1, z0, z1, o = {}) { if (z0 > z1) [z0, z1] = [z1, z0]; this.W.box(id, a0, a1, y0, y1, z0, z1, o.mask ?? ALL, o.seed ?? 0, o.ex ?? 0); if (o.solid) this.wall(a0, a1, y0, y1, z0, z1); if (o.floor) this.floor(a0, a1, z0, z1, y1); }
  mesh(geometry, material, o = {}) { if (this.ox && !o.placed) geometry.translate(-this.ox, 0, 0); this.extra.push({ geometry, material, ...o }); }
  /** boulder instance: proto key, position, half sizes */
  rock(key, geometry, a, y, z, sx, sy, sz, yaw = 0) { let e = this.rocks.get(key); if (!e) this.rocks.set(key, e = { geometry, m: [] }); const c = Math.cos(yaw), s = Math.sin(yaw); e.m.push(c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, a - this.ox, y, z, 1); }
  /** glass balustrade along a polyline of [a,z] at height y */
  balustrade(pts, y, solid = true, h = 1.1) {
    for (let i = 0; i + 1 < pts.length; i++) { const [a0, z0] = pts[i], [a1, z1] = pts[i + 1], L = Math.hypot(a1 - a0, z1 - z0); this.rail.push([a0 - this.ox, z0, a1 - this.ox, z1, y, h]);
      this.F.bar(K.DARK, [a0, y + h, z0], [a1, y + h, z1], .055); if (this.lod < 1) for (let d = 0, n = Math.max(1, Math.round(L / 2.8)); d <= n; d++) { const t = d / n, a = a0 + (a1 - a0) * t, z = z0 + (z1 - z0) * t; this.F.box(K.DARK, a - .02, a + .02, y - .15, y + h, z - .02, z + .02); }
      if (solid) this.wall(Math.min(a0, a1) - .06, Math.max(a0, a1) + .06, y - 1, y + h, Math.min(z0, z1) - .06, Math.max(z0, z1) + .06); } }
  part() {
    const meshes = [], big = this.lod > 1;
    for (const [k, b] of this.bands) {
      const y = 100 * k, near = { y0: y - 12, y1: y + 60, reach: this.lod ? 30 : 45 }, low = { y0: y - 14, y1: y + 14, reach: this.lod ? 25 : 60 };
      if (b.W.t) meshes.push({ geometry: b.W.geometry(), material: MT.pix, cast: true, receive: true });
      if (b.W.fine?.t) meshes.push({ geometry: b.W.fine.geometry(), material: MT.pix, cast: false, receive: true, ...near });
      if (b.rail.length && !big) { const p = [], n = [], ix = []; for (const [a0, z0, a1, z1, y, h] of b.rail) { const k = p.length / 3, l = Math.hypot(a1 - a0, z1 - z0) || 1, N = [(z1 - z0) / l, 0, -(a1 - a0) / l]; p.push(a0, y, z0, a1, y, z1, a1, y + h, z1, a0, y + h, z0); for (let i = 0; i < 4; i++) n.push(...N); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); meshes.push({ geometry: g, material: M.glassRail, cast: false, receive: false, order: 5, ...low }); }
      for (const { geometry, m } of b.rocks.values()) meshes.push({ geometry, material: MT.rock, matrices: new Float32Array(m), cast: true, receive: true, ...(k === 3 ? {} : low) });
      if (!big) meshes.push(...b.P.meshes(this.lod).map(m => ({ ...m, ...low })), ...(b.people ? b.people.meshes(this.lod).map(m => ({ ...m, ...low })) : []));
    }
    meshes.push(...this.P.meshes(this.lod), ...this.extra);
    return { meshes, walk: this.walk, solid: this.solid };
  }
}

const STEEL = [[K.PALE, .34], [K.BLUE, .30], [K.DARK, .20], [K.RUST, .10], [K.STONE, .06]];
export const MIX = { steel: STEEL, mass: [[K.PALE, .16], [K.BLUE, .34], [K.DARK, .36], [K.RUST, .14]], pale: [[K.PALE, .7], [K.BLUE, .12], [K.STONE, .1], [K.DARK, .08]], dark: [[K.DARK, .52], [K.BLUE, .30], [K.PALE, .06], [K.RUST, .12]], bronze: [[K.RUST, .5], [K.DARK, .22], [K.PALE, .14], [K.GLASS, .14]], city: [[K.PALE, .27], [K.BLUE, .1], [K.DARK, .13], [K.RUST, .22], [K.STONE, .12], [K.GLASS, .16]] };

/** Structural deck k (top at 100k) on side s, from a0 to a1, with the open truss in front of the lift lane. */
export function deck(S, k, s, a0, a1, o = {}) {
  const y = 100 * k, W = S.W, d = S.lod, Z = (p, q) => s > 0 ? [p, q] : [-q, -p], B = (id, x0, x1, y0, y1, p, q, mask) => { const [z0, z1] = Z(p, q); W.box(id, x0, x1, y0, y1, z0, z1, mask ?? ALL, (x0 | 0) & 255); };
  if (d > 2) { B({ t: K.PAVE, b: K.SOFFIT, s: K.PALE }, a0, a1, y - 16, y, 26, 97.4); return; }
  const top = o.topTo ?? 97.4; B({ t: K.PAVE, b: K.DARK, s: K.PALE }, a0, a1, y - 1, y, 26, top); B({ t: K.DECK, b: K.SOFFIT, s: K.DARK }, a0, a1, y - 16, y - 14.9, 26, 97.4);
  B(K.PALE, a0, a1, y - 1.7, y + .12, 25.7, 26.15); B(K.PALE, a0, a1, y - 16.3, y - 14.7, 25.7, 26.3); B(K.DARK, a0, a1, y - 15, y - 1, 32, 32.4, s > 0 ? 32 : 16); B(K.GLASS, a0, a1, y - 15, y - 1, 97, 97.4, s > 0 ? 16 : 32);
  if (d < 2) for (let a = a0; a < a1 - 1; a += 10) { const z = s * 26.1; W.bar(K.DARK, [a, y - 15, z], [a + 5, y - 1.5, z], .34); W.bar(K.DARK, [a + 5, y - 1.5, z], [a + 10, y - 15, z], .34); B(K.PALE, a - .2, a + .2, y - 15, y - 1.5, 25.9, 26.3); }
}

/** An ordinary storey of the district: boulevard, glazed ground floor, pixelated wall above, one gallery to the outer glass. */
export function storey(S, k, s, core, seed) {
  const y = 100 * k, lod = S.lod, r = rng(seed, k, s + 3), W = S.W, a0 = core - 70, a1 = core + 70, zz = v => s * v, L = lod;
  const wallTop = y + 84, g0 = core + (r.chance(.5) ? 1 : -1) * r.range(28, 38) - 11, g1 = g0 + r.range(18, 24), gh = 22, face = { ax: 'z', dir: -s, at: s * 46 };
  const mix = r.pick([MIX.city, MIX.steel, MIX.bronze, MIX.city]);
  if (L > 2) { W.box(K.GLASS, a0, a1, y, wallTop, Math.min(zz(50), zz(97)), Math.max(zz(50), zz(97)), ALL & ~(YP | YN), seed & 255); for (let i = 0; i < 5; i++) { const w = r.range(14, 30), u = r.range(a0, a1 - w), h = r.range(18, 60), v = y + r.range(14, 84 - h), d = r.range(38, 46); W.box(r.pick([K.PALE, K.DARK, K.RUST]), u, u + w, v, v + h, Math.min(zz(d), zz(50)), Math.max(zz(d), zz(50)), ALL, i); } return; }
  const holes = [[core - 10.3, core + 10.3, y, wallTop + 1], [g0, g1, y, y + gh]];
  const rooms = []; if (L < 2) for (let i = 0; i < 4; i++) { const w = r.range(5, 11), u = r.range(a0 + 2, a1 - w - 2), v = y + r.range(18, 66), h = r.pick([4, 7, 9]); if (![...holes, ...rooms].some(q => q[0] < u + w + 1 && q[1] > u - 1 && q[2] < v + h + 1 && q[3] > v - 1)) rooms.push([u, u + w, v, v + h]); }
  const big = L > 1, slab = Math.max(0, 14);
  const env = (u, v) => 3.2 * Math.sin(u * .045 + seed) + 3.5 * Math.max(0, (v - y - 20) / 64);
  facade(W, face, { u0: a0, u1: a1, v0: y + slab, v1: wallTop, holes: [...holes, ...rooms], cw: big ? [8, 17] : [3, 7.5], ch: big ? [14, 40] : [6, 22], d: big ? [0, 7] : [0, 6], ids: mix, detail: big ? 0 : L ? 0 : .35, lean: env, rag: u => y + 14.4 + (Math.abs(u - core) < 13 ? 0 : 3 + 5 * Math.sin(u * .19 + seed)), back: 5 }, seed + k * 7 + s);
  // the body behind the cuboids, with floors and windows towards the desert
  const Bd = (id, x0, x1, y0, y1, p, q, mask) => W.box(id, x0, x1, y0, y1, Math.min(zz(p), zz(q)), Math.max(zz(p), zz(q)), mask ?? ALL & ~(YP), seed & 255);
  for (const [x0, x1] of [[a0, Math.min(g0, core - 10.3)], [Math.min(g0, core - 10.3) === g0 ? g1 : a0, core - 10.3], [core + 10.3, g0 > core ? g0 : a1], [g0 > core ? g1 : a1, a1]]) if (x1 - x0 > .5) Bd(K.GLASS, x0, x1, y, wallTop, 50.5, 97);
  Bd(K.GLASS, g0, g1, y + gh, wallTop, 50.5, 97); Bd(K.CONCRETE, core - 10.3, core + 10.3, y, wallTop, 63, 97);
  if (big) return;
  Bd(K.TIMBER, a0, core - 10.3, y + 13.7, y + 14.4, 41, 51); Bd(K.TIMBER, core + 10.3, a1, y + 13.7, y + 14.4, 41, 51);
  for (const h of rooms) { W.open = 0; }
  W.open = 255;
  // ground floor: warm glazed bays between stone fins
  for (let u = a0 + 3; u < a1 - 3; u += 7) { if (Math.abs(u - core) < 13 || (u > g0 - 2 && u < g1 + 2)) continue; Bd(K.STONE, u - .35, u + .35, y, y + 13.8, 46.5, 50.6); W.open = 0; Bd(r.chance(.75) ? K.TIMBER : K.GOLD, u + .35, u + 6.65, y + .3, y + r.pick([4.5, 9, 12.5]), 50.2, 50.6); W.open = 255; }
  S.wall(a0, core - 10, y, y + 14, zz(46.6), zz(62)); S.wall(core + 10, a1, y, y + 14, zz(46.6), zz(62));
  // leave the gallery open: two walls either side of it replace the block that would close it
  S.solid.pop(); S.solid.pop(); for (const [x0, x1] of g0 > core ? [[a0, core - 10], [core + 10, g0], [g1, a1]] : [[a0, g0], [g1, core - 10], [core + 10, a1]]) S.wall(x0, x1, y, y + 14, zz(46.6), zz(97));
  S.wall(core - 10, core + 10, y, y + 14, zz(62), zz(97));
  S.floor(g0, g1, zz(44), zz(97), y);
  Bd(K.TIMBER, g0 - .3, g0, y, y + gh, 46, 97); Bd(K.TIMBER, g1, g1 + .3, y, y + gh, 46, 97); Bd({ s: K.TIMBER, b: K.SOFFIT }, g0, g1, y + gh, y + gh + .3, 46, 97, YN);
  for (let z = 56; z < 92; z += 9) { S.plant(r.pick(['birch~', 'lime~']), g0 + 4 + r() * 2, y + .1, zz(z), r.range(.8, 1.1), r() * 6); for (let i = 0; i < 4; i++) S.plant(r.pick(['herb', 'white', 'low']), g0 + 2 + r() * 5, y + .1, zz(z + r.range(-4, 4)), r.range(.8, 1.4), r() * 6); }
  W.box(K.STONE, g0 + 7.4, g0 + 7.8, y, y + .45, Math.min(zz(52), zz(94)), Math.max(zz(52), zz(94))); W.box(K.DECK, g0 + 1, g0 + 7.4, y, y + .1, Math.min(zz(52), zz(94)), Math.max(zz(52), zz(94)));
  S.balustrade([[g0, zz(96.6)], [g1, zz(96.6)]], y);
  return { g0, g1, rooms };
}
/** Boulevard furniture and planting along z 32-35, kept clear of lifts, bridges and the shuttle. */
export function boulevard(S, k, s, core, seed, bridges) {
  const y = 100 * k, r = rng(seed, k, s + 9, 4); if (S.lod < 2) {
    let gaps = bridges.filter(b => b.level === k).map(b => [core + b.x - b.w / 2, core + b.x + b.w / 2]).sort((p, q) => p[0] - q[0]), a = core - 70;
    for (const [g0, g1] of gaps) { if (g0 > a) S.balustrade([[a, s * 26.2], [g0, s * 26.2]], y); a = Math.max(a, g1); } if (a < core + 70) S.balustrade([[a, s * 26.2], [core + 70, s * 26.2]], y);
    for (const c of [-62, -46, -30, 19, 35, 51]) { const x0 = core + c, L = r.range(8, 12.5); if (gaps.some(([p, q]) => x0 < q + 1 && x0 + L > p - 1)) continue;
      S.box({ s: K.STONE, t: K.DECK }, x0, x0 + L, y, y + .48, s * 32.6, s * 35.2, { seed: 7, solid: true });
      S.plant(r.pick(['sapling', 'sapling', 'lime~']), x0 + L * .5, y + .4, s * 34.6, r.range(.6, .72), r() * 6); for (let i = 0; i < L * 1.7; i++) S.plant(r.pick(['herb', 'herb', 'white', 'low', 'grass']), x0 + .5 + r() * (L - 1), y + .42, s * (33 + r() * 1.8), r.range(.6, 1.05), r() * 6);
      if (r.chance(.6)) { S.box(K.PLAIN, x0 + 1, x0 + 4, y + .42, y + .5, s * 36.2, s * 36.8, { seed: 1 }); S.box(K.PLAIN, x0 + 1.3, x0 + 1.4, y, y + .42, s * 36.25, s * 36.75); S.box(K.PLAIN, x0 + 3.6, x0 + 3.7, y, y + .42, s * 36.25, s * 36.75); } } 
    // trailing green over the deck edge
    for (let i = 0; i < 9; i++) { const c = core - 66 + r() * 132; if (!gaps.some(([p, q]) => c > p - 3 && c < q + 3)) S.plant(r.chance(.5) ? 'ivy4' : 'ivy9', c, y - .1, s * 25.65, r.range(.7, 1.1), s > 0 ? Math.PI : 0); } }
  S.floor(core - 70, core + 70, s * 26, s * 44, y);
}
/** The air and tinted glass at the outer wall, one pane per bay and side. */
export function panes(S, core) { for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(140, 500); g.translate(core, 250, s * 97.45); S.mesh(g, MT.air, { cast: false, receive: false, order: 3 }); }
  const f = new THREE.PlaneGeometry(140, 77); f.translate(core, 345.5, 97.4); S.mesh(f, MT.frit, { cast: true, receive: false, depthMaterial: MT.fritDepth }); }
export { K };
