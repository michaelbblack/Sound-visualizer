// Park district, a building site: one bay's share of geometry, plants, floors and walls.
// Everything is placed with `a` = X - 4760 (metres inland of bay 34's core), so pieces may
// cross bay borders; `ox` turns that into bay-local x.
import * as THREE from 'three';
import { Writer, K, ALL, YP, YN, ribbon } from './hero-park-geo.js';
import { Plants, leafMaterial } from './hero-park-plants.js';
import { Crowd } from './hero-park-people.js';
import * as MT from './hero-park-mat.js';
import { fold, join } from './hero-park-fold.js';
import { rng } from '../core/rng.js';

const SMALL = /^(grass|sedge|reed|herb|low|white|bloom|heath|red|agave)$/;
export class Site {
  constructor(ox, lod, figures) { this.ox = ox; this.lod = lod; this.figures = figures; this.walk = []; this.solid = []; this.extra = []; this.rocks = new Map(); this.rail = []; this.crowd = null; this.bands = new Map(); this.level(3); }
  /** Work on ground k (0 floor .. 5 roof): what is built next is stored, and later hidden, with that level. */
  level(k) {
    let b = this.bands.get(k);
    if (!b) { const mk = cap => { const W = new Writer(cap), v = W.vert, ox = this.ox; W.vert = (x, ...r) => v.call(W, x - ox, ...r); return W; };
      b = { W: mk(this.lod > 1 ? 1 << 10 : 1 << 14), P: new Plants(), T: new Plants(), rail: [], rocks: new Map(), people: this.figures ? new Crowd(this.figures) : null }; if (b.people) { b.people.pick = Math.round(this.ox / 140) + k; b.people.few = this.figures.few; } b.W.skin = mk(1 << 12); if (this.lod < 2) b.W.fine = mk(1 << 13); b.W.fineTop = 100 * k + 44; this.bands.set(k, b); }
    this.W = b.W; this.F = b.W.fine || b.W; this.small = b.P; this.tall = b.T; this.rail = b.rail; this.rocks = b.rocks; this.crowd = b.people; this.k = k; return this;
  }
  plant(k, a, y, z, s, yaw, sy) { (SMALL.test(k) ? this.small : this.tall).add(k, a - this.ox, y, z, s, yaw, sy); }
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
    const meshes = [], big = this.lod > 1, L = leafMaterial();
    for (const [k, b] of this.bands) {
      const y = 100 * k, low = { y0: y - 14, y1: y + 14, reach: this.lod ? 25 : 60 }, W = b.W, parts = [W, W.skin, W.fine].map(w => w?.t ? { geometry: w.geometry() } : null);
      // one mesh for the storey's architecture; hero-park.js draws the thin and the fine part of it only when they count
      if (parts.some(Boolean)) { const n = parts.map(p => p ? p.geometry.index.count : 0), geometry = join(parts.filter(Boolean)); geometry.userData.layers = { solid: n[0], skin: n[1], fine: n[2], reach: this.lod ? 70 : 95 }; geometry.userData.mid = y + 40; meshes.push({ geometry, material: MT.pix, cast: true, receive: true }); }
      if (b.rail.length && !big) { const p = [], n = [], ix = []; for (const [a0, z0, a1, z1, y, h] of b.rail) { const k = p.length / 3, l = Math.hypot(a1 - a0, z1 - z0) || 1, N = [(z1 - z0) / l, 0, -(a1 - a0) / l]; p.push(a0, y, z0, a1, y, z1, a1, y + h, z1, a0, y + h, z0); for (let i = 0; i < 4; i++) n.push(...N); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); meshes.push({ geometry: g, material: MT.rail, cast: false, receive: false, order: 5, ...low }); }
      if (b.rocks.size) { const geometry = fold([...b.rocks.values()].map(({ geometry, m }) => ({ near: geometry, matrices: m, cast: 1 })), [['aEx', 4, 'f32']]); geometry.userData.mid = y; meshes.push({ geometry, material: MT.rock, cast: true, receive: true, ...(k === 3 ? {} : low) }); }
      // planting under 3 m and people belong to those who stand on the storey; trees and hanging green are seen from everywhere
      if (!big && b.people) { const m = b.people.mesh(this.lod); if (m) { m.geometry.userData.mid = y; meshes.push({ ...m, ...low }); } }
      for (const [plants, o] of [[b.P, low], [b.T, k === 5 ? { y0: 490, y1: 520, reach: 95 } : {}]]) { const geometry = plants.geometry(this.lod); if (!geometry) continue; geometry.userData.mid = y + (plants === b.T ? 20 : 0); meshes.push({ geometry, material: L.material, depthMaterial: L.depthMaterial, cast: this.lod < 2 && geometry.userData.split.near.shade.near > 0, receive: true, ...o }); }
    }
    // everything else, joined where it can be
    const by = new Map(); for (const e of this.extra) { const k = `${e.material.uuid}|${e.cast}|${e.order}|${Object.keys(e.geometry.attributes)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
    for (const l of by.values()) meshes.push({ ...l[0], geometry: join(l) });
    return { meshes, walk: this.walk, solid: this.solid };
  }
}

/** Structural deck k (top at 100k) on side s, from a0 to a1, with the open truss in front of the lift lane. */
export function deck(S, k, s, a0, a1, o = {}) {
  const y = 100 * k, W = S.W, d = S.lod, Z = (p, q) => s > 0 ? [p, q] : [-q, -p], B = (id, x0, x1, y0, y1, p, q, mask) => { const [z0, z1] = Z(p, q); W.box(id, x0, x1, y0, y1, z0, z1, mask ?? ALL, (x0 | 0) & 255); };
  if (d > 2) { B({ t: K.PAVE, b: K.SOFFIT, s: K.PALE }, a0, a1, y - 16, y, 26, 97.4); return; }
  const top = o.topTo ?? 97.4; B({ t: K.PAVE, b: K.DARK, s: K.PALE }, a0, a1, y - 1, y, 26, top); B({ t: K.DECK, b: K.SOFFIT, s: K.DARK }, a0, a1, y - 16, y - 14.9, 26, 97.4);
  B(K.PALE, a0, a1, y - 1.7, y + .12, 25.7, 26.15); B(K.PALE, a0, a1, y - 16.3, y - 14.7, 25.7, 26.3); B(K.DARK, a0, a1, y - 15, y - 1, 32, 32.4, s > 0 ? 32 : 16); B(K.GLASS, a0, a1, y - 15, y - 1, 97, 97.4, s > 0 ? 16 : 32);
  if (d < 2) for (let a = a0; a < a1 - 1; a += 10) { const z = s * 26.1; W.bar(K.DARK, [a, y - 15, z], [a + 5, y - 1.5, z], .34); W.bar(K.DARK, [a + 5, y - 1.5, z], [a + 10, y - 15, z], .34); B(K.PALE, a - .2, a + .2, y - 15, y - 1.5, 25.9, 26.3); }
}

/**
 * An ordinary storey of the district: a glazed ground floor, then balconies like the edges of a shell,
 * their lines swelling and falling back floor by floor, with two deep hollows full of lit rooms, planted all along.
 */
export function storey(S, k, s, core, seed) {
  const y = 100 * k, lod = S.lod, r = rng(seed, k, s + 3), W = S.W, a0 = core - 70, a1 = core + 70, zz = v => s * v;
  const top = y + 84, g0 = core + (r.chance(.5) ? 1 : -1) * r.range(28, 38) - 11, g1 = g0 + r.range(18, 24), gh = 13.6;
  const Bd = (id, x0, x1, y0, y1, p, q, mask) => W.box(id, x0, x1, y0, y1, Math.min(zz(p), zz(q)), Math.max(zz(p), zz(q)), mask ?? ALL & ~YP, seed & 255);
  // the balconies: distance of the edge from the canyon axis at x, height share v (0 bottom .. 1 top)
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bump = q => Math.exp(-q * q * 1.6);
  const hollows = [0, 1].map(i => [core + (i ? 1 : -1) * r.range(24, 52), r.range(.25, .8), r.range(13, 20)]), ph = seed * 1.7 + k + s, X = a0 + 70;
  const edge = (x, v) => { const gl = x + 0.0, w = Math.sin(gl * 2 * Math.PI / 140 * 2 + ph * 0 + v * 2.6 + s) * .6 + Math.sin(gl * 2 * Math.PI / 140 * 3 - v * 3.4 + k) * .4; let z = 41.2 - 4.2 * w - 4.5 * v * v; for (const [hx, hv, hw] of hollows) z += 9.5 * bump((x - hx) / hw) * bump((v - hv) / .2); return z + (Math.max(z, 46.2) - z) * sm(17, 12.4, Math.abs(x - X)); };
  const floors = lod > 2 ? 3 : lod > 1 ? 7 : 14, fh = 70 / floors, n = lod > 2 ? 10 : lod > 1 ? 16 : lod ? 20 : 28, xs = Array.from({ length: n + 1 }, (_, i) => a0 + 140 * i / n), slab = lod > 1 ? 1.5 : 1.0, stone = r.chance(.6) ? K.RIB : K.PALE;
  // The front is made of neighbourhoods 15 to 30 m wide and three to five floors high, each with its own way of living
  // at the edge: 0 open balconies, 1 deep loggias behind timber fins, 2 stone frames that lean out, 3 hanging gardens.
  const zones = []; for (let x = a0; x < a1 - 1;) { let q = x + r.range(15, 30); if (a1 - q < 12) q = a1; zones.push([x, q, r.int(0, 3), r.int(3, 5), r.int(0, 4)]); x = q; }
  const OFF = [0, 2.6, -2.2, .8], kindAt = (z, f) => lod > 1 ? 0 : (z[2] + Math.floor((f + z[4]) / z[3]) * 3) % 4, clear = x => sm(12.4, 20, Math.abs(x - X));
  for (let f = 0; f < floors; f++) { const v = f / floors, y0 = y + 14 + f * fh; for (const zone of zones) {
    const kind = kindAt(zone, f), [q0, q1] = zone, e = x => edge(x, v) + OFF[kind] * clear(x), g = x => e(x) + (kind === 1 ? 3.6 : 2.7), h = slab * (kind === 2 ? 1.25 : kind === 3 ? 1.35 : 1), front = [stone, K.TIMBER, K.STONE, K.EARTH][kind], st = [q0, ...xs.filter(x => x > q0 + 1 && x < q1 - 1), q1];
    ribbon(W, { f: front, t: K.DECK }, st, e, x => e(x) + (kind === 1 ? 4.4 : 3.4), y0, y0 + h, s, f * 11); ribbon(W.skin, { b: K.TIMBER }, st, e, x => e(x) + 4 + (f ? 3 + Math.max(0, edge(x, (f - 1) / floors) - edge(x, v)) : 6), y0, y0 + h, s, f * 11);
    ribbon(W.skin, { f: K.GLASS }, st, g, g, y0 + h, Math.min(top, y0 + fh), s, f * 17 + k * 5);
    if (lod > 1) continue; const wall = (w, x, t, p, q, a = y0 + h, b = y0 + fh, m = s > 0 ? 35 : 19) => w.box(t, x[0], x[1], a, b, Math.min(zz(p), zz(q)), Math.max(zz(p), zz(q)), m, f);
    // a party wall closes each neighbourhood; inside it the storey is divided in its own rhythm
    if (Math.abs(q0 - X) > 13) { const p = Math.min(e(q0), edge(q0 - .5, v) - 2.2); wall(W, [q0 - .3, q0 + .3], stone, p + .1, e(q0) + 4.4, y0, y0 + fh); }
    const step = [6.4, lod ? 3.2 : 1.6, 4.4, 9][kind]; for (let x = q0 + step; x < q1 - step * .4; x += step) { if (Math.abs(x - X) < 13) continue; const z = e(x);
      if (kind === 1) wall(W.skin, [x - .09, x + .09], K.TIMBER, z + .1, z + .75); else if (kind === 2) wall(W.skin, [x - .28, x + .28], K.STONE, z, z + 2.7); else wall(W.skin, [x - .13, x + .13], (x * 7 | 0) % 3 ? stone : K.TIMBER, z + .5, z + 2.8); }
    for (let i = 0, n = [2, 0, 1, 5][kind] * (q1 - q0) / 22 * (lod ? .6 : 1); i < n; i++) { const x = q0 + 1.5 + r() * (q1 - q0 - 3); if (Math.abs(x - X) < 14) continue; S.plant(kind === 3 && r.chance(.12) ? 'magenta~' : 'ivy4~', x, y0 + h - .05, zz(e(x) - .05), r.range(.75, kind === 3 ? 1.5 : 1.2), s > 0 ? Math.PI : 0); }
    if (!lod && kind !== 1) for (let i = 0; i < (kind === 3 ? 2 : 1); i++) { const x = q0 + 2 + r() * (q1 - q0 - 4); if (Math.abs(x - X) > 14) S.plant('shrub', x, y0 + h - .1, zz(e(x) + 1.1), r.range(.7, 1.2), r() * 6); } } }
  // the body behind, down to the outer glass; the core stands clear in front of it
  for (const [x0, x1] of g0 > core ? [[a0, core - 10.3], [core + 10.3, g0], [g1, a1]] : [[a0, g0], [g1, core - 10.3], [core + 10.3, a1]]) Bd(K.GLASS, x0, x1, y, y + 14.2, 50.5, 97);
  Bd(K.GLASS, a0, core - 10.3, y + 14.2, top, 55, 97, 1 | 2 | 16 | 32); Bd(K.GLASS, core + 10.3, a1, y + 14.2, top, 55, 97, 1 | 2 | 16 | 32); Bd(K.CONCRETE, core - 10.3, core + 10.3, y, top, 63, 97);
  if (lod > 1) return;
  for (const q of [-1, 1]) Bd(stone, core + q * 10.3 - .25, core + q * 10.3 + .25, y, top, 44.6, 63);
  // ground floor: warm glazed bays between slender earth piers
  for (let u = a0 + 3; u < a1 - 3; u += 7) { if (Math.abs(u - core) < 13 || (u > g0 - 2 && u < g1 + 2)) continue; Bd(K.EARTH, u - .35, u + .35, y, y + 14, 46.2, 50.6); if (u + 7 > g0 - 1 && u < g0 || Math.abs(u + 3.5 - core) < 13) continue; W.open = 0; Bd(r.chance(.35) ? K.BOOKS : K.TIMBER, u + .35, u + 6.65, y + .3, y + r.pick([4.5, 4.5, 9]), 50.2, 50.6); W.open = 255; }
  for (const [x0, x1] of g0 > core ? [[a0, core - 10], [core + 10, g0], [g1, a1]] : [[a0, g0], [g1, core - 10], [core + 10, a1]]) S.wall(x0, x1, y, y + 14, zz(46.4), zz(97));
  S.wall(core - 10, core + 10, y, y + 14, zz(62), zz(97));
  S.floor(g0, g1, zz(44), zz(97), y);
  Bd(K.EARTH, g0 - .3, g0, y, y + gh, 46, 97); Bd(K.EARTH, g1, g1 + .3, y, y + gh, 46, 97); Bd({ s: K.TIMBER, b: K.SOFFIT }, g0, g1, y + gh, y + gh + .3, 46, 97, YN);
  for (let z = 56; z < 92; z += 9) { S.plant('birch~', g0 + 4 + r() * 2, y + .1, zz(z), r.range(.8, 1.1), r() * 6); for (let i = 0; i < 4; i++) S.plant(r.pick(['herb', 'white', 'low']), g0 + 2 + r() * 5, y + .1, zz(z + r.range(-4, 4)), r.range(.8, 1.4), r() * 6); }
  W.box(K.STONE, g0 + 7.4, g0 + 7.8, y, y + .45, Math.min(zz(52), zz(94)), Math.max(zz(52), zz(94))); W.box(K.DECK, g0 + 1, g0 + 7.4, y, y + .1, Math.min(zz(52), zz(94)), Math.max(zz(52), zz(94)));
  S.balustrade([[g0, zz(96.6)], [g1, zz(96.6)]], y);
}
/** Boulevard furniture and planting along z 32-35, kept clear of lifts, bridges and the shuttle. */
export function boulevard(S, k, s, core, seed, bridges) {
  const y = 100 * k, r = rng(seed, k, s + 9, 4); if (S.lod < 2) {
    let gaps = bridges.filter(b => b.level === k).map(b => [core + b.x - b.w / 2, core + b.x + b.w / 2]).sort((p, q) => p[0] - q[0]), a = core - 70;
    for (const [g0, g1] of gaps) { if (g0 > a) S.balustrade([[a, s * 26.2], [g0, s * 26.2]], y); a = Math.max(a, g1); } if (a < core + 70) S.balustrade([[a, s * 26.2], [core + 70, s * 26.2]], y);
    for (const c of [-62, -46, -30, 19, 35, 51]) { const x0 = core + c, L = r.range(8, 12.5); if (gaps.some(([p, q]) => x0 < q + 1 && x0 + L > p - 1)) continue;
      S.box({ s: K.STONE, t: K.EARTH }, x0, x0 + L, y, y + .48, s * 32.6, s * 35.2, { seed: 7, solid: true });
      S.plant('sapling~', x0 + L * .5, y + .4, s * 34.6, r.range(.8, 1.15), r() * 6); for (let i = 0; i < L * 1.7; i++) S.plant(r.pick(['herb', 'herb', 'white', 'low', 'grass']), x0 + .5 + r() * (L - 1), y + .42, s * (33 + r() * 1.8), r.range(.6, 1.05), r() * 6);
      if (r.chance(.6)) { S.box(K.PLAIN, x0 + 1, x0 + 4, y + .42, y + .5, s * 36.2, s * 36.8, { seed: 1 }); S.box(K.PLAIN, x0 + 1.3, x0 + 1.4, y, y + .42, s * 36.25, s * 36.75); S.box(K.PLAIN, x0 + 3.6, x0 + 3.7, y, y + .42, s * 36.25, s * 36.75); } } 
    // trailing green over the deck edge; before the shore it falls in long curtains over the truss, a sign of the gardens behind
    if (k === 3 && s > 0) for (const m of [-50, -24, 27, 54]) for (let i = 0; i < 6; i++) { const c = core + m + (i - 2.5) * 2.1 + r.range(-.6, .6); if (!gaps.some(([p, q]) => c > p - 3 && c < q + 3)) S.plant(i % 5 ? 'ivy9~' : 'magenta~', c, y - .05, 25.6, r.range(.7, 1.35) * (1.15 - .16 * Math.abs(i - 2.5)), Math.PI); }
    for (let i = 0; i < 9; i++) { const c = core - 66 + r() * 132; if (!gaps.some(([p, q]) => c > p - 3 && c < q + 3)) S.plant('ivy4~', c, y - .1, s * 25.65, r.range(.7, 1.1), s > 0 ? Math.PI : 0); } }
  S.floor(core - 70, core + 70, s * 26, s * 44, y);
}
/** The air and tinted glass at the outer wall, one pane per bay and side. */
export function panes(S, core) { for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(140, 500); g.translate(core, 250, s * 97.45); S.mesh(g, MT.air, { cast: false, receive: false, order: 3 }); }
  const f = new THREE.PlaneGeometry(140, 91); f.translate(core, 338.5, 97.4); S.mesh(f, MT.frit, { cast: true, receive: false, depthMaterial: MT.fritDepth }); }
export { K };
