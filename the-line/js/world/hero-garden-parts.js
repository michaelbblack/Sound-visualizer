// Building blocks of the garden district: ivy walls, hedges and trailing growth on
// straight and curved edges, rails, bridges and stairs. Positions are absolute X; s = +1 or -1 is the side.
import { F, Writer, vec, inset, normalOf } from './hero-garden-kit.js';
import { Planting } from './hero-garden-plants.js';
import { Sheets } from './hero-garden-fx.js';
import { rng, hash } from '../core/rng.js';
import { BAY, EDGE, FACE } from '../config.js';
const { sub, add, dot, cross, unit, mix } = vec;

export const TINT = {
  ivy: [.100, .135, .078], ivyDark: [.056, .080, .050], red: [.22, .066, .044], crimson: [.16, .044, .036], amber: [.27, .125, .036], gold: [.150, .128, .056],
  lime: [.098, .124, .060], leaf: [.112, .140, .068], deep: [.066, .088, .046], teal: [.110, .155, .125], blossom: [.46, .15, .22], turf: [.085, .108, .046], olive: [.134, .144, .080], pale: [.27, .28, .22], sage: [.135, .158, .110],
};
const h2 = (x, y) => { let a = x * .1031, b = y * .1031, c = x * .1031; a -= Math.floor(a); b -= Math.floor(b); c -= Math.floor(c); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; const v = (a + b) * c; return v - Math.floor(v); };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; }
// The same three functions exist in the solid material (hgIvy...), so sprays and painted mat agree.
const ivyMask = (u, v, s) => noise(u * .13 + s * 1.7, v * .032 + s) * .62 + noise(u * .41 + s, v * .13 + 7) * .38, ivyEdge = c => .50 + (.5 - c) * .62, ivyHue = (u, v, s) => noise(u * .055 + s * 3.1, v * .045 + 40);
const jitter = (c, r, k = .18) => { const m = r.range(1 - k, 1 + k), w = r.range(-.08, .08); return [c[0] * m * (1 + w), c[1] * m, c[2] * m * (1 - w)]; };

export class Site {
  constructor(i, lod, kit) {
    Object.assign(this, { i, lod, X0: i * BAY - 70, X1: i * BAY + 70, core: i * BAY });
    this.sets = new Map(); this.at(0, 0, 500); this.p = new Planting(kit, i * BAY, lod); this.r = rng(i, 505);
    this.fall = new Sheets(i * BAY); this.mist = new Sheets(i * BAY); this.veil = new Sheets(i * BAY);
    this.walk = []; this.solid = []; this.folk = []; this.basins = []; this.pools = [];
  }
  /** Geometry is kept per level, so that levels out of sight are not drawn. f takes parts too fine to see from other levels. */
  at(key, y0, y1) { let e = this.sets.get(key); if (!e) this.sets.set(key, e = { y0, y1, w: new Writer(this.core ?? this.i * BAY), f: new Writer(this.i * BAY) }); this.w = e.w; this.f = e.f; return this; }
  has(X) { return X >= this.X0 && X < this.X1; }
  floor(x0, x1, z0, z1, y, y1, axis) { if (z0 > z1) [z0, z1] = [z1, z0]; const o = this.core; this.walk.push({ x0: x0 - o, x1: x1 - o, z0, z1, y, ...(y1 !== undefined ? { y1, axis } : {}) }); }
  block(x0, x1, y0, y1, z0, z1) { if (z0 > z1) [z0, z1] = [z1, z0]; const o = this.core; this.solid.push({ x0: x0 - o, x1: x1 - o, y0, y1, z0, z1 }); }
  plant(k, x, y, z, s, tint, o = {}) { if (this.lod === 1) return; if (s > 1.5 && !this.lod && k === 'bush') k = 'bushL'; const c = jitter(Array.isArray(tint) ? tint : TINT[tint], this.r, o.vary); this.p.put(k, x, y, z, o.yaw ?? this.r() * 6.283, s * (o.w ?? 1), s * (o.h ?? 1), s * (o.w ?? 1), c, o.tilt ? this.r.range(-o.tilt, o.tilt) : 0, o.tilt ? this.r.range(-o.tilt, o.tilt) : 0); }

  /**
   * Ivy on a wall: the wall is concrete, and the solid material grows a mat of leaves over
   * the share `cover` of it, in vertical drifts. Standing sprays are added where the mat is.
   */
  ivy(poly, o = {}) {
    if (Math.abs(normalOf(poly)[2]) > .25 && normalOf(poly)[2] * poly[0][2] > 0) poly = [...poly].reverse();      // leaves grow towards the canyon
    const { w, p, r, lod } = this, n = normalOf(poly), cover = Math.min(.98, o.cover ?? .8), seed = Math.floor(o.seed ?? (hash(Math.round(poly[0][0]), Math.round(poly[0][1]), Math.round(poly[0][2])) % 50));
    w.poly(poly, F.IVY, { seed: seed + cover });
    if (lod) return;
    const step = 1.9; let U = cross([0, 1, 0], n); if (dot(U, U) < .02) U = [1, 0, 0]; U = unit(U); const T = cross(n, U), k = poly.length;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const q of poly) { const d = sub(q, poly[0]), a = dot(d, U), b = dot(d, T); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const E = poly.map((q, i) => [q, cross(n, unit(sub(poly[(i + 1) % k], q)))]);
    for (let a = a0 + step * .4; a < a1; a += step) for (let b = b0 + step * .4; b < b1; b += step) {
      const q = add(add(poly[0], U, a + r.range(-.4, .4) * step), T, b + r.range(-.4, .4) * step); if (E.some(([v, m]) => dot(sub(q, v), m) < .3)) continue;
      const c = [q[0] - 3500, q[1], q[2]], u = dot(c, U), v = dot(c, T); if (ivyMask(u, v, seed) < ivyEdge(cover) + .02) continue;
      const g = noise(u * .3 + 9, v * .3), h = ivyHue(u, v, seed), t = h > .80 - (o.red ?? 0) ? r.pick(['red', 'ivy', 'crimson', 'ivy', 'ivyDark']) : h < .13 + (o.amber ?? 0) ? r.pick(['amber', 'gold', 'olive']) : g > .60 ? 'teal' : g > .34 ? 'ivy' : 'ivyDark';
      p.face(r.chance(.5) ? 'ivy' : 'ivyB', add(q, n, .02), n, [r.range(-.3, .3), 1, 0], r.range(.75, 1.15), jitter(TINT[t], r, .25));
    }
  }
  tint(t, k) { return jitter(TINT[t], this.r, k); }
  /** round sheet of water */
  water(X, y, z, R, n) { this.pools.push([X, y, z, R, n]); }
  /** a clipped hedge body under the sprays, along points P with outward normals N; keeps edges green at any distance */
  body(P, N, w, h, seed, o = {}) {
    const { lod } = this; if (lod > 2) return; const prof = lod ? [[-.5, 0], [-.3, 1], [.5, .75], [.62, -.1]] : [[-.5, 0], [-.42, .72], [-.05, 1], [.38, .85], [.62, .25], [.58, -.35 * (o.over ?? 1)]]; let L = 0; const q0 = P[0], q1 = P[Math.min(1, P.length - 1)], flip = (q1[2] - q0[2]) * N[0][0] - (q1[0] - q0[0]) * N[0][2] < 0, along = P.map((p, i) => i ? L += Math.hypot(p[0] - P[i - 1][0], p[2] - P[i - 1][2]) : 0);
    this.w.grid(P.length - 1, prof.length - 1, (i, j) => { const p = P[i], n = N[i], g = noise(along[i] * .55 + seed, j * .7 + p[1]), m = noise(along[i] * .16 + seed * 3, p[1] * .3), end = o.closed ? 1 : Math.min(1, .35 + Math.min(i, P.length - 1 - i) * .65), k = (.5 + .6 * g) * (.55 + .8 * m) * end * (o.mask ? o.mask(i) : 1), a = prof[j][0] * w * (.75 + .5 * g), y = prof[j][1] > 0 ? prof[j][1] * h * k : prof[j][1] * k; return [p[0] + n[0] * a, p[1] + y, p[2] + n[2] * a, along[i], prof[j][0] * w + prof[j][1] * h]; }, F.HEDGE, { seed: seed % 19, flip });
  }
  /** hedge and hanging growth along points P with outward normals N */
  edge(P, N, o = {}) { if (this.lod) return; for (let i = 0; i + 1 < P.length; i++) { if (o.mask && o.mask(i) * o.mask(i + 1) < .5) continue; if (o.hedge) this.hedge(P[i], P[i + 1], o.w ?? .9, o.hedge, o); if (o.trail !== false) { const a = add(P[i], N[i], o.lip ?? .5), b = add(P[i + 1], N[i + 1], o.lip ?? .5), y = o.dy ?? 0; a[1] += y; b[1] += y; this.trail(a, b, unit(add(N[i], N[i + 1])), { gap: .3, long: true, ...o.trail }); } } }
  /** plants along a line; kind: 'lime' | 'mixed' | 'dark' | 'fire'. Colours change in drifts, not plant by plant. */
  hedge(a, b, width, kind = 'mixed', o = {}) {
    const { r, lod } = this; if (lod) return; const d = sub(b, a), L = Math.hypot(...d), step = o.step ?? .9, n = Math.max(1, Math.round(L / step)), side = unit(cross([0, 1, 0], d));
    const TR = { lime: ['leaf', 'lime', 'lime', 'gold'], mixed: ['deep', 'sage', 'leaf', 'olive', 'leaf', 'lime', 'olive', 'red'], dark: ['deep', 'ivyDark', 'deep', 'teal', 'olive'], fire: ['olive', 'gold', 'amber', 'red', 'crimson'], pale: ['sage', 'blossom', 'olive', 'pale'] }[kind], bare = o.bare ?? .1;
    for (let i = 0; i < n; i++) for (let j = 0, m = Math.max(1, Math.round(width / (step * 1.1))); j < m; j++) {
      const q = add(add(a, d, (i + r.range(.1, .9)) / n), side, ((j + r.range(.2, .8)) / m - .5) * width), f = noise(q[0] * .10 + q[2] * .06, q[1] * .13 + 3), t = TR[Math.floor(Math.min(.999, Math.max(0, (f - .18) * 1.5 + r.range(-.13, .13))) * TR.length)], big = noise(q[0] * .35 + 5, q[2] * .3 + q[1]); if (big < bare) continue;
      const s = (o.s ?? 1) * (.55 + big * .95) * r.range(.85, 1.2), k = r(); this.plant(k < .40 ? 'bush' : k < .72 ? 'bush2' : k < .82 ? 'feather' : k < .90 ? 'bloom' : 'strap', q[0], q[1] - .10, q[2], s, k >= .82 && k < .9 ? 'pale' : t, { h: r.range(.85, 1.25) * (o.h ?? 1) });
    }
  }
  /** trailing growth over an edge from a to b, facing n. Whole curtains are left out where it is thin. */
  trail(a, b, n, o = {}) {
    const { r, lod, p } = this; if (lod) return; const d = sub(b, a), L = Math.hypot(...d), step = 1.75;
    for (let t = step * .5; t < L; t += step) { const q = add(a, d, t / L), g = noise(q[0] * .10 + q[2] * .11 + 3, q[1] * .2) * .8 + noise(q[0] * .4, q[2] * .4 + q[1]) * .2; if (g < (o.gap ?? .3)) continue; const h = noise(q[0] * .06 + 31, q[2] * .07 + q[1] * .1), c = h > .82 ? r.pick(['red', 'crimson', 'olive']) : h < .16 ? r.pick(['amber', 'olive']) : r.pick(['ivy', 'teal', 'ivy', 'ivyDark', 'olive']);
      p.face(o.long && g > .56 ? 'drapeLong' : g > .44 ? 'drape' : 'drapeB', add(q, n, .02), n, [0, 1, 0], (o.s ?? 1) * r.range(.85, 1.2), jitter(TINT[c], r, .22)); }
  }

  rail(a, b, pitch = 2.4, h = 1.08) {
    const w = this.f, d = sub(b, a), L = Math.hypot(...d), n = Math.max(1, Math.round(L / pitch)), up = (p, y) => [p[0], p[1] + y, p[2]];
    w.beam(up(a, h), up(b, h), .07, .05, F.STEEL, { open: true }); for (const y of h > .7 ? [.25, .5, .75].map(t => t * h) : [h * .5]) w.beam(up(a, y), up(b, y), .02, .02, F.STEEL, { open: true });
    for (let i = 0; i <= n; i++) { const q = add(a, d, i / n); w.beam(q, up(q, h), .05, .05, F.STEEL, { open: true }); }
  }

  /** footbridge along a polyline [[X,y,z]...]: concrete trough, planted edges, stair treads where steep */
  bridge(pts, width, o = {}) {
    const { w, lod } = this, hw = width / 2, dirs = [];
    const right = i => { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)], u = unit([b[0] - a[0], 0, b[2] - a[2]]), v = unit([c[0] - b[0], 0, c[2] - b[2]]), m0 = i ? [-u[2], 0, u[0]] : [-v[2], 0, v[0]], m1 = i < pts.length - 1 ? [-v[2], 0, v[0]] : m0, k = Math.max(.45, 1 + dot(m0, m1)); return [(m0[0] + m1[0]) / k, 0, (m0[2] + m1[2]) / k]; };
    const R = pts.map((_, i) => right(i)), at = (i, off, y) => add([pts[i][0], pts[i][1] + y, pts[i][2]], R[i], off), fin = o.finish ?? F.CONCRETE, pb = o.planter ?? 1.1, D = o.depth ?? 1.9;
    for (let i = 0; i + 1 < pts.length; i++) {
      const j = i + 1, q = (a, ya, b, yb, f, up) => w.quad(at(i, a, ya), at(j, a, ya), at(j, b, yb), at(i, b, yb), f, { u: sub(pts[j], pts[i]), seed: .1 }), slope = Math.abs(pts[j][1] - pts[i][1]) / Math.hypot(pts[j][0] - pts[i][0], pts[j][2] - pts[i][2]);
      q(-hw, 0, hw, 0, F.PAVE); q(-hw - pb, -D, hw + pb, -D, F.GILL);
      for (const e of [-1, 1]) { const a = e * hw, b = e * (hw + pb), m = [R[i][0] * e, 0, R[i][2] * e]; q(b, -D, b, .75, fin); q(a, 0, a, .75, lod ? fin : F.GLAZE); q(a, .7, b, .7, F.SOIL); if (!lod) q(a - e * .03, .765, a + e * .16, .765, F.TIMBER);
        const A = at(i, (a + b) / 2 + e * .16, .7), B = at(j, (a + b) / 2 + e * .16, .7); this.hedge(A, B, pb * .8, o.kind || 'mixed', { s: o.long ? 1.1 : .92, step: .7, bare: .16 }); this.trail(at(i, b, .7), at(j, b, .7), unit(m), { gap: .12, long: o.long, s: .8 }); if (lod === 0) this.rail(at(i, a * .985, .5), at(j, a * .985, .5), 2.4, .62); }
      if (slope > .2 && lod === 0) { const L = Math.abs(pts[j][1] - pts[i][1]), n = Math.round(L / .17), e = sub(pts[j], pts[i]); for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, y = pts[i][1] + e[1] * (e[1] > 0 ? t1 : t0) + .02, p0 = add(at(i, 0, 0), e, t0), p1 = add(at(i, 0, 0), e, t1), rr = unit(cross([0, 1, 0], [e[0], 0, e[2]])); const c = (p, z) => [p[0] + rr[0] * z, y, p[2] + rr[2] * z]; this.f.quad(c(p0, -hw + .05), c(p1, -hw + .05), c(p1, hw - .05), c(p0, hw - .05), F.PAVE); const pr = e[1] > 0 ? p0 : p1; this.f.quad([pr[0] + rr[0] * (-hw + .05), y - .19, pr[2] + rr[2] * (-hw + .05)], [pr[0] + rr[0] * (hw - .05), y - .19, pr[2] + rr[2] * (hw - .05)], c(pr, hw - .05), c(pr, -hw + .05), F.CONCRETE); } }
    }
    if (lod < 2) for (const e of [-1, 1]) this.body(pts.map((_, i) => at(i, e * (hw + pb * .55), .62)), R.map(q => unit([q[0] * e, 0, q[2] * e])), pb * .95, .62, 7 + e);
    return pts;
  }
  /** straight stair along x between two floors, walkable */
  stair(x0, y0, x1, y1, z0, z1) {
    const { w, lod } = this, n = Math.max(2, Math.round(Math.abs(y1 - y0) / .17) >> (lod ? 2 : 0));
    for (let k = 0; k < n; k++) { const a = x0 + (x1 - x0) * k / n, b = x0 + (x1 - x0) * (k + 1) / n, y = y0 + (y1 - y0) * (k + 1) / n; w.box(a, b, y - .5, y, z0, z1, F.CONCRETE, { top: F.PAVE }); }
    if (lod === 0) for (const z of [z0 + .1, z1 - .1]) this.rail([x0, y0, z], [x1, y1, z], 2.4);
    if (x0 < x1) this.floor(x0, x1, z0, z1, y0, y1, 'x'); else this.floor(x1, x0, z0, z1, y1, y0, 'x');
  }
  /**
   * One mesh per level. With `coarse` (the same bay at the next grade) both versions share one buffer: the
   * index holds full detail first, then the plain version, and userData.pick shows one of them by distance.
   */
  * meshes(mats, shade, coarse) {
    const out = []; for (const [key, { w, f, y0, y1 }] of this.sets) { if (!w.n) continue; yield; w.append(f); const full = w.I.length, c = coarse?.sets.get(key); if (c) { c.w.append(c.f); w.append(c.w); }
      const geometry = w.geometry(shade); if (c) { geometry.userData.pick = { X: this.core, y0, y1, full, all: w.I.length, near: null }; geometry.setDrawRange(full, w.I.length - full); } out.push({ geometry, material: mats.solid, cast: this.lod < 2 && key > 3 }); }      // the sun itself only reaches the upper levels
    out.push(...this.p.meshes()); for (const [k, o] of [['fall', 3], ['mist', 4], ['veil', 5]]) { const m = this[k].mesh(mats[k], o); if (m) out.push(m); } return out;
  }
}
export { F, vec, inset, normalOf, EDGE, FACE };
