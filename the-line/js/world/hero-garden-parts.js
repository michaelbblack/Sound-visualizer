// Building blocks of the garden district: facets, balcony frames, ivy walls,
// planted edges, bridges and stairs. Positions are absolute X; s = +1 or -1 is the side.
import { F, Writer, vec, inset, normalOf } from './hero-garden-kit.js';
import { Planting } from './hero-garden-plants.js';
import { Sheets } from './hero-garden-fx.js';
import { rng, hash } from '../core/rng.js';
import { BAY, EDGE, FACE } from '../config.js';
const { sub, add, dot, cross, unit, mix } = vec;

export const TINT = {
  ivy: [.100, .135, .078], ivyDark: [.056, .080, .050], red: [.38, .095, .060], crimson: [.27, .052, .048], amber: [.50, .20, .035], gold: [.52, .34, .060],
  lime: [.255, .300, .092], leaf: [.150, .182, .080], deep: [.066, .088, .046], teal: [.110, .155, .125], blossom: [.46, .15, .22], turf: [.105, .125, .054], olive: [.180, .190, .100], pale: [.46, .46, .35], sage: [.165, .190, .130],
};
const h2 = (x, y) => { let a = x * .1031, b = y * .1031, c = x * .1031; a -= Math.floor(a); b -= Math.floor(b); c -= Math.floor(c); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; const v = (a + b) * c; return v - Math.floor(v); };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; }
// The same three functions exist in the solid material (hgIvy...), so sprays and painted mat agree.
const ivyMask = (u, v, s) => noise(u * .13 + s * 1.7, v * .032 + s) * .62 + noise(u * .41 + s, v * .13 + 7) * .38, ivyEdge = c => .50 + (.5 - c) * .62, ivyHue = (u, v, s) => noise(u * .055 + s * 3.1, v * .045 + 40);
const jitter = (c, r, k = .18) => { const m = r.range(1 - k, 1 + k), w = r.range(-.08, .08); return [c[0] * m * (1 + w), c[1] * m, c[2] * m * (1 - w)]; };

export class Site {
  constructor(i, lod, kit) {
    Object.assign(this, { i, lod, X0: i * BAY - 70, X1: i * BAY + 70, core: i * BAY });
    this.w = new Writer(i * BAY); this.p = new Planting(kit, i * BAY, lod); this.r = rng(i, 505);
    this.fall = new Sheets(i * BAY); this.mist = new Sheets(i * BAY); this.veil = new Sheets(i * BAY);
    this.walk = []; this.solid = []; this.folk = [];
  }
  has(X) { return X >= this.X0 && X < this.X1; }
  floor(x0, x1, z0, z1, y, y1, axis) { if (z0 > z1) [z0, z1] = [z1, z0]; const o = this.core; this.walk.push({ x0: x0 - o, x1: x1 - o, z0, z1, y, ...(y1 !== undefined ? { y1, axis } : {}) }); }
  block(x0, x1, y0, y1, z0, z1) { if (z0 > z1) [z0, z1] = [z1, z0]; const o = this.core; this.solid.push({ x0: x0 - o, x1: x1 - o, y0, y1, z0, z1 }); }
  plant(k, x, y, z, s, tint, o = {}) { if (this.lod === 1) return; if (s > 1.5 && !this.lod && k === 'bush') k = 'bushL'; const c = jitter(Array.isArray(tint) ? tint : TINT[tint], this.r, o.vary); this.p.put(k, x, y, z, o.yaw ?? this.r() * 6.283, s * (o.w ?? 1), s * (o.h ?? 1), s * (o.w ?? 1), c); }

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
    for (let t = step * .5; t < L; t += step) { const q = add(a, d, t / L), g = noise(q[0] * .10 + q[2] * .11 + 3, q[1] * .2) * .8 + noise(q[0] * .4, q[2] * .4 + q[1]) * .2; if (g < (o.gap ?? .3)) continue; const h = noise(q[0] * .06 + 31, q[2] * .07 + q[1] * .1), c = h > .74 ? r.pick(['red', 'crimson', 'red']) : h < .16 ? r.pick(['amber', 'olive']) : r.pick(['ivy', 'teal', 'ivy', 'ivyDark', 'olive']);
      p.face(o.long && g > .56 ? 'drapeLong' : g > .44 ? 'drape' : 'drapeB', add(q, n, .02), n, [0, 1, 0], (o.s ?? 1) * r.range(.85, 1.2), jitter(TINT[c], r, .22)); }
  }

  /** one faceted panel. style: bronze | pale | steel | louvre | lit | perf | ivy | concrete */
  facet(poly, style, eye, o = {}) {
    const { w, lod } = this; let n = normalOf(poly); const c = poly.reduce((a, q) => add(a, q, 1 / poly.length), [0, 0, 0]); if (dot(n, sub(eye, c)) < 0) { poly = [...poly].reverse(); n = normalOf(poly); }
    const metal = o.metal ?? F.BRONZE, seed = o.seed ?? 0;
    if (style === 'ivy') return this.ivy(poly, o); if (style === 'bronze' || style === 'pale' || style === 'steel' || style === 'concrete') return void w.poly(poly, { bronze: F.BRONZE, pale: F.PALE, steel: F.STEEL, concrete: F.CONCRETE }[style], { seed, u: o.dir });
    const area = poly.reduce((s, q, i) => s + dot(cross(sub(q, poly[0]), sub(poly[(i + 1) % poly.length], poly[0])), n), 0) / 2;
    if (area < 14) return void w.poly(poly, metal, { seed });
    const rim = o.rim ?? .7, q = lod < 2 ? w.rim(poly, rim, o.proud ?? .35, metal, { deep: .5, seed }) : poly;
    if (style === 'perf') w.poly(q, F.PERF, { seed, u: o.dir }); else {
      w.poly(q.map(v => add(v, n, -.25)), style === 'lit' ? F.SCRIM : lod > 1 ? F.STEEL : F.DARK, { seed });
      if (lod < 2) w.louvre(q, o.dir ?? sub(q[1], q[0]), (o.pitch ?? .85) * (lod ? 2.2 : 1), o.depth ?? .55, o.slat ?? metal, { lean: o.lean ?? .55, th: .12, thick: lod < 1 });
    }
  }

  /** concrete balcony frames stacked over [x0,x1] x [y0,y1]; front(row, x) gives |z| of the frame mouth */
  frames(s, x0, x1, y0, y1, front, o = {}) {
    const { w, r, lod } = this, H = o.rowH ?? 6.9, rows = Math.round((y1 - y0) / H), h = (y1 - y0) / rows, Z = z => s * z, back = o.back ?? 47, seed0 = r.int(0, 40), kind = o.kind || 'mixed';
    for (let k = 0; k < rows; k++) {
      let x = x0; const ya = y0 + k * h, yb = ya + h - .25;
      while (x < x1 - 1) {
        let L = r.range(...(o.len || [13, 36])); if (x1 - x - L < 9) L = x1 - x; const xa = x + .15, xb = x + L - .15; x += L;
        const roll = r(), zf = Math.max(12, front(k, (xa + xb) / 2) + r.range(-2.4, 2.4)), seed = seed0 + k + (r.chance(o.dapple ?? .12) ? .75 : .1), T = .62;
        if (roll < (o.void ?? .1)) { this.recess(s, xa, xb, ya, yb, 40, back, kind); continue; }
        w.box(xa, xb, ya, ya + T, Z(zf), Z(back), F.CONCRETE, { under: F.SOFFIT, seed, top: F.TIMBER }); w.box(xa, xb, yb - T, yb, Z(zf), Z(back), F.CONCRETE, { under: F.SOFFIT, seed });
        w.box(xa, xa + T, ya + T, yb - T, Z(zf), Z(back), F.CONCRETE, { skip: 'yY', seed }); w.box(xb - T, xb, ya + T, yb - T, Z(zf), Z(back), F.CONCRETE, { skip: 'yY', seed });
        if (lod < 2) { const m = Math.floor(L / 11); for (let j = 1; j < m; j++) if (r.chance(.6)) { const xm = xa + (xb - xa) * j / m; w.box(xm - .2, xm + .2, ya + T, yb - T, Z(zf + r.range(.4, 1.6)), Z(back), F.CONCRETE, { skip: 'yY', seed }); } }
        const zg = Math.min(back - .5, zf + r.range(2.6, 4.6)); w.quad([xa, ya + T, Z(zg)], [xb, ya + T, Z(zg)], [xb, yb - T, Z(zg)], [xa, yb - T, Z(zg)], F.ROOM, { seed: seed0 + k, uv: [0, ya + T, 0], u: [1, 0, 0] });
        const g = r(), a = [xa + .6, ya + T, Z(zf + .7)], b = [xb - .6, ya + T, Z(zf + .7)], N = [0, 0, -s];
        if (g < (o.green ?? .45)) { w.box(xa + T, xb - T, ya + T, ya + 1.35, Z(zf + .1), Z(zf + 1.3), F.CONCRETE, { top: F.SOIL, seed }); a[1] = b[1] = ya + 1.3; this.hedge(a, b, .9, r.chance(o.fire ?? .3) ? 'fire' : kind, { s: o.lush ?? .95 }); this.trail([a[0], ya + 1.3, Z(zf + .05)], [b[0], ya + 1.3, Z(zf + .05)], N, { gap: .35, long: r.chance(.4) }); }
        else if (lod === 0) this.rail([xa + T, ya + T, Z(zf + .25)], [xb - T, ya + T, Z(zf + .25)], 2.6);
        if (g > .86 && lod < 2) this.plant(r.chance(.5) ? 'small' : 'maple', r.range(xa + 2, xb - 2), ya + T, Z(zf + 1.8), .62, r.pick(['leaf', 'red', 'deep', 'amber']));
      }
    }
  }
  /** a deep planted void between frames */
  recess(s, xa, xb, ya, yb, zf, back, kind) {
    const { w, r } = this, Z = z => s * z; w.box(xa, xb, ya, ya + .5, Z(zf), Z(back), F.CONCRETE, { top: F.SOIL, under: F.SOFFIT });
    w.quad([xa, ya + .5, Z(back - .3)], [xb, ya + .5, Z(back - .3)], [xb, yb, Z(back - .3)], [xa, yb, Z(back - .3)], F.ROOM, { seed: r.int(0, 30), uv: [0, ya, 0], u: [1, 0, 0] });
    this.hedge([xa + 1, ya + .5, Z(zf + 1)], [xb - 1, ya + .5, Z(zf + 1)], 1.8, kind, { s: 1.3 }); this.trail([xa, ya + .4, Z(zf)], [xb, ya + .4, Z(zf)], [0, 0, -s], { long: true, gap: .2 });
  }
  rail(a, b, pitch = 2.4, h = 1.08) {
    const { w } = this, d = sub(b, a), L = Math.hypot(...d), n = Math.max(1, Math.round(L / pitch)), up = (p, y) => [p[0], p[1] + y, p[2]];
    w.beam(up(a, h), up(b, h), .07, .05, F.STEEL, { open: true }); for (const y of [.25, .5, .75]) w.beam(up(a, y), up(b, y), .02, .02, F.STEEL, { open: true });
    for (let i = 0; i <= n; i++) { const q = add(a, d, i / n); w.beam(q, up(q, h), .05, .05, F.STEEL, { open: true }); }
  }

  /** crystalline metal shell over [x0,x1] x [y0,y1]: a grid of displaced points, split into facets */
  wedges(s, x0, x1, y0, y1, o = {}) {
    const { w, r } = this, cx = Math.max(1, Math.round((x1 - x0) / (o.cell ?? 27))), cy = Math.max(1, Math.round((y1 - y0) / (o.cellY ?? 23))), Z = z => s * z, near = o.near ?? 14, far = o.far ?? 40, g = [];
    for (let j = 0; j <= cy; j++) { g.push([]); for (let i = 0; i <= cx; i++) { const e = i === 0 || i === cx, b = j === 0, hi = (i + j + (o.phase || 0)) % 2; const x = x0 + (x1 - x0) * (i + (e ? 0 : r.range(-.28, .28))) / cx, y = y0 + (y1 - y0) * (j + (b || j === cy ? 0 : r.range(-.26, .26))) / cy + (b ? r.range(0, 5) : 0);
      const lean = j / cy; g[j].push([x, y, Z(b ? far + r.range(-2, 3) : hi ? near + r.range(0, 5) + (1 - lean) * 5 : r.range(near + 10, far))]); } }
    const styles = o.styles || ['bronze', 'bronze', 'pale', 'louvre', 'louvre', 'perf', 'ivy', 'steel', 'lit'], eye = [(x0 + x1) / 2, (y0 + y1) / 2, 0];
    for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      const a = g[j][i], b = g[j][i + 1], c = g[j + 1][i + 1], d = g[j + 1][i], flip = r.chance(.5), T = flip ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
      for (const t of T) { const m = r.chance(.6) ? F.BRONZE : F.PALE; this.facet(t, r.pick(styles), [eye[0], (t[0][1] + t[1][1]) / 2 - 10, 0], { metal: m, seed: r.int(0, 30) + (r.chance(.5) ? .8 : .1), dir: r.chance(.7) ? sub(t[1], t[0]) : sub(t[2], t[1]), amber: r.chance(.3) ? .06 : 0 }); }
    }
    // close the shell: underside, top and both ends run back to the building
    const bk = Z(FACE + 2); for (let i = 0; i < cx; i++) { const a = g[0][i], b = g[0][i + 1], e = [b[0], b[1], bk], f = [a[0], a[1], bk]; w.poly([a, b, e], F.SOFFIT, { seed: .7 }); w.poly([a, e, f], F.SOFFIT, { seed: .7 }); const c = g[cy][i], d = g[cy][i + 1]; w.poly([d, c, [c[0], y1, bk], [d[0], y1, bk]], F.CONCRETE); }
    for (const i of [0, cx]) for (let j = 0; j < cy; j++) { const a = g[j][i], b = g[j + 1][i]; w.poly([a, b, [b[0], b[1], bk], [a[0], a[1], bk]], i ? F.PALE : F.BRONZE, { seed: 3 }); }
    return g;
  }

  /** footbridge along a polyline [[X,y,z]...]: concrete trough, planted edges, stair treads where steep */
  bridge(pts, width, o = {}) {
    const { w, lod } = this, hw = width / 2, dirs = [];
    const right = i => { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)], u = unit([b[0] - a[0], 0, b[2] - a[2]]), v = unit([c[0] - b[0], 0, c[2] - b[2]]), m0 = i ? [-u[2], 0, u[0]] : [-v[2], 0, v[0]], m1 = i < pts.length - 1 ? [-v[2], 0, v[0]] : m0, k = Math.max(.45, 1 + dot(m0, m1)); return [(m0[0] + m1[0]) / k, 0, (m0[2] + m1[2]) / k]; };
    const R = pts.map((_, i) => right(i)), at = (i, off, y) => add([pts[i][0], pts[i][1] + y, pts[i][2]], R[i], off), fin = o.finish ?? F.CONCRETE, pb = o.planter ?? 1.1, D = o.depth ?? 1.9;
    for (let i = 0; i + 1 < pts.length; i++) {
      const j = i + 1, q = (a, ya, b, yb, f, up) => w.quad(at(i, a, ya), at(j, a, ya), at(j, b, yb), at(i, b, yb), f, { u: sub(pts[j], pts[i]), seed: .1 }), slope = Math.abs(pts[j][1] - pts[i][1]) / Math.hypot(pts[j][0] - pts[i][0], pts[j][2] - pts[i][2]);
      q(-hw, 0, hw, 0, F.PAVE); q(-hw - pb, -D, hw + pb, -D, F.SOFFIT);
      for (const e of [-1, 1]) { const a = e * hw, b = e * (hw + pb), m = [R[i][0] * e, 0, R[i][2] * e]; q(b, -D, b, .75, fin); q(a, 0, a, .75, fin); q(a, .7, b, .7, F.SOIL);
        const A = at(i, (a + b) / 2 + e * .16, .7), B = at(j, (a + b) / 2 + e * .16, .7); this.hedge(A, B, pb * .8, o.kind || 'mixed', { s: o.long ? 1.1 : .92, step: .7, bare: .16 }); this.trail(at(i, b, .7), at(j, b, .7), unit(m), { gap: .12, long: o.long, s: .8 }); if (lod === 0) this.rail(at(i, a * .985, .5), at(j, a * .985, .5), 2.4, .62); }
      if (slope > .2 && lod === 0) { const L = Math.abs(pts[j][1] - pts[i][1]), n = Math.round(L / .17), e = sub(pts[j], pts[i]); for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, y = pts[i][1] + e[1] * (e[1] > 0 ? t1 : t0) + .02, p0 = add(at(i, 0, 0), e, t0), p1 = add(at(i, 0, 0), e, t1), rr = unit(cross([0, 1, 0], [e[0], 0, e[2]])); const c = (p, z) => [p[0] + rr[0] * z, y, p[2] + rr[2] * z]; w.quad(c(p0, -hw + .05), c(p1, -hw + .05), c(p1, hw - .05), c(p0, hw - .05), F.PAVE); const pr = e[1] > 0 ? p0 : p1; w.quad([pr[0] + rr[0] * (-hw + .05), y - .19, pr[2] + rr[2] * (-hw + .05)], [pr[0] + rr[0] * (hw - .05), y - .19, pr[2] + rr[2] * (hw - .05)], c(pr, hw - .05), c(pr, -hw + .05), F.CONCRETE); } }
    }
    return pts;
  }
  /** straight stair along x between two floors, walkable */
  stair(x0, y0, x1, y1, z0, z1) {
    const { w, lod } = this, n = Math.max(2, Math.round(Math.abs(y1 - y0) / .17) >> (lod ? 2 : 0));
    for (let k = 0; k < n; k++) { const a = x0 + (x1 - x0) * k / n, b = x0 + (x1 - x0) * (k + 1) / n, y = y0 + (y1 - y0) * (k + 1) / n; w.box(a, b, y - .5, y, z0, z1, F.CONCRETE, { top: F.PAVE }); }
    if (lod === 0) for (const z of [z0 + .1, z1 - .1]) this.rail([x0, y0, z], [x1, y1, z], 2.4);
    if (x0 < x1) this.floor(x0, x1, z0, z1, y0, y1, 'x'); else this.floor(x1, x0, z0, z1, y1, y0, 'x');
  }
  meshes(mats) {
    const out = []; if (this.w.n) out.push({ geometry: this.w.geometry(), material: mats.solid, cast: this.lod < 3 }); out.push(...this.p.meshes());
    for (const [k, o] of [['fall', 3], ['mist', 4], ['veil', 5]]) { const m = this[k].mesh(mats[k], o); if (m) out.push(m); } return out;
  }
}
export { F, vec, inset, normalOf, EDGE, FACE };
