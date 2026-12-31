// Fast quad writer for the buildings. Everything is a quad in a right-handed local
// frame F = { O, U, V, N } (origin, right, up, outward); local coordinates are (u, v, o).
// Scratch arrays are shared between builds, so creating a bay allocates only its result.
import * as THREE from 'three';

// Surface ids, decoded in buildings-material.js
export const ID = { STEEL: 0, BLUE: 1, BRONZE: 2, STONE: 3, SAND: 4, TERRA: 5, DARK: 6, TIMBER: 7, LAWN: 8, PAVE: 9, GLASS: 10, LAMP: 11, HEDGE: 12, FAR: 13, PLAIN: 14 };
// Rooms behind glass
export const ROOM = { HOME: 0, OFFICE: 1, STUDIO: 2, LIBRARY: 3, CLASS: 4, HALL: 5, SHOP: 6, SPORT: 7, CAFE: 8 };
export const FRONT = 1, UPOS = 2, UNEG = 4, TOP = 8, BOTTOM = 16, BACK = 32;
export const SIDES = UPOS | UNEG, SHELL = FRONT | SIDES | TOP | BOTTOM;

const MAXV = 1 << 20;
class Writer {
  constructor(maxv = MAXV) {
    this.pos = new Float32Array(maxv * 3); this.uv = new Float32Array(maxv * 2); this.nrm = new Int8Array(maxv * 4); this.tan = new Int8Array(maxv * 4);
    this.mat = new Uint8Array(maxv * 4); this.room = new Uint8Array(maxv * 4); this.idx = new Uint32Array(maxv * 1.5); this.max = maxv; this.reset();
  }
  reset() { this.n = 0; this.i = 0; this.set(0, 0, 0); this.rooms(4, 3.5, 5, 0); }
  /** Surface for the quads that follow. */
  set(id, seed = 0, param = 0) { this.id = id; this.sd = seed & 255; this.pa = param; return this; }
  /** Room size in metres and kind, used by glass. */
  rooms(w, h, d, kind) { this.r0 = Math.min(255, w * 10); this.r1 = Math.min(255, h * 10); this.r2 = Math.min(255, d * 10); this.r3 = kind; return this; }
  vert(x, y, z, u, v, nx, ny, nz, tx, ty, tz, ao) {
    const n = this.n++, a = n * 3, b = n * 2, c = n * 4;
    this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z; this.uv[b] = u; this.uv[b + 1] = v;
    this.nrm[c] = nx * 127; this.nrm[c + 1] = ny * 127; this.nrm[c + 2] = nz * 127; this.tan[c] = tx * 127; this.tan[c + 1] = ty * 127; this.tan[c + 2] = tz * 127;
    this.mat[c] = this.id; this.mat[c + 1] = this.sd; this.mat[c + 2] = this.pa; this.mat[c + 3] = ao * 255;
    this.room[c] = this.r0; this.room[c + 1] = this.r1; this.room[c + 2] = this.r2; this.room[c + 3] = this.r3;
  }
  tri6(k) { const I = this.idx; let i = this.i; I[i++] = k; I[i++] = k + 1; I[i++] = k + 2; I[i++] = k; I[i++] = k + 2; I[i++] = k + 3; this.i = i; }
  /** Quad from local corner c with edge vectors along local axes; sizes su, sv are in texture units. */
  quad(F, u, v, o, eu, ev, eo, fu, fv, fo, su, sv, n, t, a0, a1, a2, a3) {
    if (this.n + 4 > this.max) return;
    const { O, U, V, N } = F, k = this.n, n0 = n[0], n1 = n[1], n2 = n[2], t0 = t[0], t1 = t[1], t2 = t[2];
    const x = O[0] + U[0] * u + V[0] * v + N[0] * o, y = O[1] + U[1] * u + V[1] * v + N[1] * o, z = O[2] + U[2] * u + V[2] * v + N[2] * o;
    const ex = U[0] * eu + V[0] * ev + N[0] * eo, ey = U[1] * eu + V[1] * ev + N[1] * eo, ez = U[2] * eu + V[2] * ev + N[2] * eo, fx = U[0] * fu + V[0] * fv + N[0] * fo, fy = U[1] * fu + V[1] * fv + N[1] * fo, fz = U[2] * fu + V[2] * fv + N[2] * fo;
    this.vert(x, y, z, 0, 0, n0, n1, n2, t0, t1, t2, a0); this.vert(x + ex, y + ey, z + ez, su, 0, n0, n1, n2, t0, t1, t2, a1); this.vert(x + ex + fx, y + ey + fy, z + ez + fz, su, sv, n0, n1, n2, t0, t1, t2, a2); this.vert(x + fx, y + fy, z + fz, 0, sv, n0, n1, n2, t0, t1, t2, a3); this.tri6(k);
  }
  /** Outward face. ru, rv replace metre texture coordinates by room counts. */
  front(F, u0, u1, v0, v1, o, aoB = 1, aoT = 1, ru = 0, rv = 0) { this.quad(F, u0, v0, o, u1 - u0, 0, 0, 0, v1 - v0, 0, ru || u1 - u0, rv || v1 - v0, F.N, F.U, aoB, aoB, aoT, aoT); }
  sideU(F, u, sg, v0, v1, o0, o1, aoOut = 1, aoIn = 1) {
    if (sg > 0) this.quad(F, u, v0, o1, 0, 0, o0 - o1, 0, v1 - v0, 0, o1 - o0, v1 - v0, F.U, F.nN, aoOut, aoIn, aoIn, aoOut);
    else this.quad(F, u, v0, o0, 0, 0, o1 - o0, 0, v1 - v0, 0, o1 - o0, v1 - v0, F.nU, F.N, aoIn, aoOut, aoOut, aoIn);
  }
  sideV(F, v, sg, u0, u1, o0, o1, aoOut = 1, aoIn = 1) {
    if (sg > 0) this.quad(F, u0, v, o1, u1 - u0, 0, 0, 0, 0, o0 - o1, u1 - u0, o1 - o0, F.V, F.U, aoOut, aoOut, aoIn, aoIn);
    else this.quad(F, u0, v, o0, u1 - u0, 0, 0, 0, 0, o1 - o0, u1 - u0, o1 - o0, F.nV, F.U, aoIn, aoIn, aoOut, aoOut);
  }
  box(F, u0, u1, v0, v1, o0, o1, mask = SHELL, ao = 1, aoIn = ao) {
    if (mask & FRONT) this.front(F, u0, u1, v0, v1, o1, ao, ao);
    if (mask & UPOS) this.sideU(F, u1, 1, v0, v1, o0, o1, ao, aoIn);
    if (mask & UNEG) this.sideU(F, u0, -1, v0, v1, o0, o1, ao, aoIn);
    if (mask & TOP) this.sideV(F, v1, 1, u0, u1, o0, o1, ao, aoIn);
    if (mask & BOTTOM) this.sideV(F, v0, -1, u0, u1, o0, o1, ao, aoIn);
    if (mask & BACK) this.quad(F, u1, v0, o0, u0 - u1, 0, 0, 0, v1 - v0, 0, u1 - u0, v1 - v0, F.nN, F.nU, ao, ao, ao, ao);
  }
  /** Convex planar polygon in world (bay-local) points, counter-clockwise from outside. T is the texture u direction. */
  poly(pts, n, t, su = 1, sv = 1, ao = null, o = pts[0]) {
    const b = cross(n, t), k = this.n; if (k + pts.length > this.max) return;
    pts.forEach((p, i) => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; this.vert(p[0], p[1], p[2], dot(p, t) * su, dot(p, b) * sv, n[0], n[1], n[2], t[0], t[1], t[2], ao ? ao(p) : 1); });
    for (let i = 2; i < pts.length; i++) { this.idx[this.i++] = k; this.idx[this.i++] = k + i - 1; this.idx[this.i++] = k + i; }
  }
  geometry(plain = false) {
    if (!this.i) return null;
    const g = new THREE.BufferGeometry(), n = this.n, A = (a, s, norm) => new THREE.BufferAttribute(a.slice(0, n * s), s, norm);
    g.setAttribute('position', A(this.pos, 3)); g.setAttribute('normal', A(this.nrm, 4, true)); g.setAttribute('uv', A(this.uv, 2));
    if (!plain) { g.setAttribute('aTan', A(this.tan, 4, true)); g.setAttribute('aMat', A(this.mat, 4, false)); g.setAttribute('aRoom', A(this.room, 4, false)); }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx.subarray(0, this.i)) : this.idx.slice(0, this.i), 1)); return g;
  }
}
export const writers = { mass: new Writer(MAXV >> 1), fine: new Writer(MAXV >> 1), rail: new Writer(1 << 17), sign: new Writer(1 << 12) };

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const neg = a => [-a[0], -a[1], -a[2]];
export const frame = (O, U, V, N) => ({ O, U, V, N, nU: neg(U), nV: neg(V), nN: neg(N) });
const Y = [0, 1, 0];
/** Upright frame facing the canyon at distance d from the centre line on side s; u runs over the width from x0 to x1. */
export const faceCanyon = (s, x0, x1, y, d) => frame([s > 0 ? x1 : x0, y, s * d], [-s, 0, 0], Y, [0, 0, -s]);
/** Upright frame facing the desert. */
export const faceDesert = (s, x0, x1, y, d) => frame([s > 0 ? x0 : x1, y, s * d], [s, 0, 0], Y, [0, 0, s]);
/** Upright frame at x facing nx = -1 | 1; u covers depths d0 to d1. */
export const faceAlong = (s, nx, x, y, d0, d1) => frame([x, y, nx > 0 ? Math.max(s * d0, s * d1) : Math.min(s * d0, s * d1)], [0, 0, -nx], Y, [nx, 0, 0]);
/** Horizontal frame; up = 1 faces the sky, -1 faces down. u runs along +x, v covers depth. */
export const faceFlat = (s, up, x0, y, d0, d1) => { const V = [0, 0, -up], z = up > 0 ? Math.max(s * d0, s * d1) : Math.min(s * d0, s * d1); return frame([x0, y, z], [1, 0, 0], V, [0, up, 0]); };

/** Clip a convex solid (list of { pts, n }) by the half space dot(p, m) <= c, closing the cut. */
export function clip(faces, m, c) {
  const out = [], cut = [];
  for (const f of faces) {
    const r = [], P = f.pts;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], da = dot(a, m) - c, db = dot(b, m) - c;
      if (da <= 1e-6) r.push(a);
      if ((da < -1e-6 && db > 1e-6) || (da > 1e-6 && db < -1e-6)) { const t = da / (da - db), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; r.push(q); cut.push(q); }
    }
    if (r.length > 2) out.push({ ...f, pts: r });
  }
  if (cut.length > 2) {
    const o = cut.reduce((s, p) => [s[0] + p[0] / cut.length, s[1] + p[1] / cut.length, s[2] + p[2] / cut.length], [0, 0, 0]);
    const t = unit(Math.abs(m[1]) < .9 ? cross(Y, m) : [1, 0, 0]), b = cross(m, t), ang = p => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return Math.atan2(dot(d, b), dot(d, t)); };
    const q = cut.map(p => [ang(p), p]).sort((a, b) => a[0] - b[0]).filter((e, i, A) => !i || e[0] - A[i - 1][0] > 1e-4).map(e => e[1]);
    if (q.length > 2) out.push({ pts: q, n: m, cut: true });
  }
  return out;
}
/** Faces of an oriented box: centre c, unit axes a (long), b, n; half sizes. */
export function solidBox(c, a, b, n, ha, hb, hn) {
  const P = (i, j, k) => [0, 1, 2].map(q => c[q] + a[q] * ha * i + b[q] * hb * j + n[q] * hn * k);
  const f = (pts, m) => { const e = cross([0, 1, 2].map(q => pts[1][q] - pts[0][q]), [0, 1, 2].map(q => pts[2][q] - pts[1][q])); return { pts: dot(e, m) < 0 ? pts.reverse() : pts, n: m }; };
  return [f([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], n), f([P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1)], neg(n)),
    f([P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)], b), f([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], neg(b)),
    f([P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], a), f([P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1)], neg(a))];
}
