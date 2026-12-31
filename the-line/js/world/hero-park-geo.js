// Park district, geometry: a box and quad writer whose faces carry their own size (so the
// shader can round edges and cut joints in metres), ribbons for balconies, rooms,
// cut boulders and grid surfaces.
import * as THREE from 'three';
import { rng } from '../core/rng.js';

/** Surface kinds understood by the 'pix' material (hero-park-mat.js). */
export const K = { PALE: 0, DARK: 1, RUST: 2, STONE: 3, TIMBER: 4, GLOW: 5, BOOKS: 6, CONCRETE: 7, PAVE: 9, SOFFIT: 10, GLASS: 11, BOARD: 12, PLAIN: 13, BLUE: 14, DECK: 15, ROOM: 16, EARTH: 18, RIB: 19, WET: 20 };

const FACES = [   // normal, u axis, v axis
  { n: [1, 0, 0], u: 2, v: 1, su: -1 }, { n: [-1, 0, 0], u: 2, v: 1, su: 1 },
  { n: [0, 1, 0], u: 0, v: 2, su: 1 }, { n: [0, -1, 0], u: 0, v: 2, su: -1 },
  { n: [0, 0, 1], u: 0, v: 1, su: 1 }, { n: [0, 0, -1], u: 0, v: 1, su: -1 }];
export const XP = 1, XN = 2, YP = 4, YN = 8, ZP = 16, ZN = 32, ALL = 63;

export class Writer {
  constructor(cap = 1 << 14) { this.cap = 0; this.n = 0; this.t = 0; this.grow(cap); this.open = 255; }
  grow(c) {
    const o = this; const f = (a, T, w) => { const b = new T(c * w); if (a) b.set(a); return b; };
    o.p = f(o.p, Float32Array, 3); o.q = f(o.q, Int8Array, 4); o.f = f(o.f, Float32Array, 4); o.i = f(o.i, Uint8Array, 4); o.x = f(o.x, Uint32Array, 2); o.cap = c;
  }
  vert(x, y, z, n, u, v, w, h, id, seed, open, extra) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const k = this.n++, p = this.p, q = this.q, f = this.f, i = this.i;
    p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z; q[k * 4] = n[0] * 127; q[k * 4 + 1] = n[1] * 127; q[k * 4 + 2] = n[2] * 127;
    f[k * 4] = u; f[k * 4 + 1] = v; f[k * 4 + 2] = w; f[k * 4 + 3] = h; i[k * 4] = id; i[k * 4 + 1] = seed; i[k * 4 + 2] = open; i[k * 4 + 3] = extra; return k;
  }
  tri(a, b, c) { if (this.t + 3 > this.x.length) { const o = this.x; this.x = new Uint32Array(o.length * 2); this.x.set(o); } this.x[this.t++] = a; this.x[this.t++] = b; this.x[this.t++] = c; }
  /** Axis-aligned box. mask: faces to draw. id may be a number or { t, b, s } for top, bottom, sides. */
  box(id, x0, x1, y0, y1, z0, z1, mask = ALL, seed = 0, extra = 0) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    for (let k = 0; k < 6; k++) {
      if (!(mask >> k & 1)) continue; const F = FACES[k], ax = k >> 1, pos = !(k & 1), at = pos ? hi[ax] : lo[ax];
      const w = hi[F.u] - lo[F.u], h = hi[F.v] - lo[F.v], c = [0, 0, 0], idx = [];
      const kind = typeof id === 'number' ? id : k === 2 ? id.t ?? id.s : k === 3 ? id.b ?? id.s : id.s;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { c[ax] = at; c[F.u] = lo[F.u] + a * w; c[F.v] = lo[F.v] + b * h; idx.push(this.vert(c[0], c[1], c[2], F.n, a * w, b * h, w, h, kind, seed, this.open, extra)); }
      // winding: for x+ (u=z, v=y) z cross y = -x, so flip; likewise for the others
      const flip = k === 0 || k === 2 || k === 5;
      if (flip) { this.tri(idx[0], idx[2], idx[1]); this.tri(idx[0], idx[3], idx[2]); } else { this.tri(idx[0], idx[1], idx[2]); this.tri(idx[0], idx[2], idx[3]); }
    }
  }
  /** Any quad, corners counter-clockwise from the front. */
  quad(id, p, seed = 0, extra = 0) {
    const s = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = s(p[0], p[1]), v = s(p[0], p[3]);
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
    const w = Math.hypot(...u), h = Math.hypot(...v), k = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b], j) => this.vert(...p[j], n, a * w, b * h, w, h, id, seed, this.open, extra));
    this.tri(k[0], k[1], k[2]); this.tri(k[0], k[2], k[3]);
  }
  /** Bar between two points, square section t. */
  bar(id, a, b, t, seed = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1; for (let i = 0; i < 3; i++) d[i] /= L;
    const u = Math.abs(d[1]) > .99 ? [1, 0, 0] : (() => { const l = Math.hypot(d[0], d[2]); return [-d[2] / l, 0, d[0] / l]; })();
    const v = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]], h = t / 2;
    const P = (e, i, j) => [e[0] + (u[0] * i + v[0] * j) * h, e[1] + (u[1] * i + v[1] * j) * h, e[2] + (u[2] * i + v[2] * j) * h];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) this.quad(id, [P(a, i1, j1), P(a, i0, j0), P(b, i0, j0), P(b, i1, j1)], seed);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.q.slice(0, n * 4), 4, true));
    g.setAttribute('aF', new THREE.BufferAttribute(this.f.slice(0, n * 4), 4));
    g.setAttribute('aI', new THREE.BufferAttribute(this.i.slice(0, n * 4), 4));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.x.subarray(0, this.t)) : this.x.slice(0, this.t), 1));
    return g;
  }
}

/** Room cut into a wall: five warm inner faces, light lines, a balustrade and a few pieces of furniture. */
export function room(W, face, u0, u1, v0, v1, depth, seed, o = {}) {
  const Main = W, fo = W.fine?.open; if (W.fine) W.fine.open = 0;
  const r = rng(seed, 19), D = face.dir, isX = face.ax === 'x', n0 = face.at + D * .3, n1 = face.at - D * depth, open = W.open; W.open = 0;
  const Fine = W.fine || W, B = (id, a0, a1, y0, y1, d0, d1, mask = ALL, sd = seed & 255, ex = 0) => { const W = id === K.PLAIN ? Fine : Main; const p = face.at - D * d0, q = face.at - D * d1, lo = Math.min(p, q), hi = Math.max(p, q); if (isX) W.box(id, lo, hi, y0, y1, a0, a1, mask, sd, ex); else W.box(id, a0, a1, y0, y1, lo, hi, mask, sd, ex); };
  const wall = o.wall ?? K.TIMBER, t = .25;
  B(o.backWall ?? wall, u0, u1, v0, v1, depth, depth + t); B(wall, u0 - t, u0, v0, v1, -.3, depth); B(o.side ?? wall, u1, u1 + t, v0, v1, -.3, depth);
  B(K.ROOM, u0, u1, v0 - t, v0, -.5, depth); B(K.ROOM, u0, u1, v1, v1 + t, -.4, depth);
  const nl = Math.max(2, Math.round((u1 - u0) / 1.6)); for (let i = 0; i < nl; i++) { const c = u0 + (i + .5) / nl * (u1 - u0); B(K.GLOW, c - .09, c + .09, v1 - .1, v1, .4, depth - .4); }
  if (v1 - v0 > 6) { const m = v0 + (v1 - v0) * .48; B(K.ROOM, u0, u1, m - .22, m, depth * .55, depth); for (let i = 0; i < 2; i++) B(K.GLOW, u0 + .3, u1 - .3, m - .3 - i * .01, m - .24, depth * (.6 + i * .2), depth * (.6 + i * .2) + .1); }
  for (let i = 0, n = Math.max(1, (u1 - u0) / 2.4 | 0); i < n; i++) { const c = u0 + 1 + r() * Math.max(.1, u1 - u0 - 2), d = r.range(1, depth * .6); B(K.PLAIN, c - .7, c + .7, v0 + .68, v0 + .74, d, d + .8, ALL, 1); B(K.PLAIN, c - .08, c + .08, v0, v0 + .68, d + .3, d + .46, ALL, 0); for (const s of [-1, 1]) { B(K.PLAIN, c + s * 1.05 - .22, c + s * 1.05 + .22, v0 + .42, v0 + .47, d + .15, d + .6, ALL, 2); B(K.PLAIN, c + s * 1.27 - .03, c + s * 1.27 + .03, v0, v0 + .85, d + .15, d + .6, ALL, 2); } }
  W.open = open; if (W.fine) W.fine.open = fo;
}

/**
 * A balcony band that follows a line in plan. xs: stations along x; zf(x): distance of its outer edge from the
 * canyon axis; back: the same for its inner edge; s: side of the canyon. ids: { f, t, b } front, top and bottom.
 */
export function ribbon(W, ids, xs, zf, back, y0, y1, s, seed) {
  for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1], za = s * zf(a), zb = s * zf(b), wa = s * back(a), wb = s * back(b), sd = seed + i & 255;
    const q = (id, p) => W.quad(id, s > 0 ? p : [p[1], p[0], p[3], p[2]], sd);
    if (ids.f !== undefined) q(ids.f, [[b, y0, zb], [a, y0, za], [a, y1, za], [b, y1, zb]]);
    if (ids.t !== undefined) q(ids.t, [[a, y1, wa], [b, y1, wb], [b, y1, zb], [a, y1, za]]);
    if (ids.b !== undefined) q(ids.b, [[a, y0, za], [b, y0, zb], [b, y0, wb], [a, y0, wa]]); }
}

/** Boulder: a sphere cut by random planes, then weathered. Returns non-indexed-smooth geometry of radius about 1. */
const nz = (() => { const h = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const L = (p, q, t) => p + (q - p) * t;
    return L(L(L(h(X, Y, Z), h(X + 1, Y, Z), a), L(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), a), b), L(L(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), a), L(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), a), b), c); }; })();
export const noise3 = nz;
export function boulder(seed, detail, rough = 1) {
  const r = rng(seed, 5), src = new THREE.IcosahedronGeometry(1, detail), p = src.attributes.position, planes = [];
  for (let i = 0; i < 17; i++) { const u = r.range(-1, 1), a = r() * 6.283, s = Math.sqrt(1 - u * u); planes.push([Math.cos(a) * s, u, Math.sin(a) * s, r.range(.62, .98)]); }
  const map = new Map(), pos = [], idx = []; const o = seed * 7.3;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = `${Math.round(x * 4e3)},${Math.round(y * 4e3)},${Math.round(z * 4e3)}`;
    let k = map.get(key);
    if (k === undefined) {
      let R = 1.05; for (const q of planes) { const d = x * q[0] + y * q[1] + z * q[2]; if (d > .05) R = Math.min(R, q[3] / d); }
      const X = x * R + o, Y = y * R, Z = z * R, ridge = f => 1 - Math.abs(nz(X * f, Y * f * 1.6, Z * f) * 2 - 1);
      R *= 1 + rough * (.11 * (nz(X * 2.1, Y * 2.1, Z * 2.1) - .5) - .09 * Math.pow(ridge(3.1), 5) - .05 * Math.pow(ridge(7.3), 4) + .035 * (nz(X * 13, Y * 19, Z * 13) - .5) + .018 * (nz(X * 31, Y * 40, Z * 31) - .5));
      k = pos.length / 3; map.set(key, k); pos.push(x * R, y * R, z * R);
    }
    idx.push(k);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('aEx', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 4), 4)); g.userData.shared = true; return g;
}
/** Height-field over a rectangle. f(x,z) -> y; ex(x,z) -> [4 numbers] stored in aEx. cut(x,z): true removes the cell. */
export function sheet(x0, x1, z0, z1, step, f, ex, cut) {
  const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nq = Math.max(1, Math.ceil((z1 - z0) / step)), W = nx + 1, P = new Float32Array(W * (nq + 1) * 3), N = new Float32Array(P.length), E = new Float32Array(W * (nq + 1) * 4), I = [];
  const X = i => x0 + (x1 - x0) * i / nx, Z = j => z0 + (z1 - z0) * j / nq, e = .35;
  for (let j = 0; j <= nq; j++) for (let i = 0; i <= nx; i++) { const k = j * W + i, x = X(i), z = Z(j), y = f(x, z), a = f(x - e, z) - f(x + e, z), b = f(x, z - e) - f(x, z + e), l = Math.hypot(a, 2 * e, b);
    P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; N[k * 3] = a / l; N[k * 3 + 1] = 2 * e / l; N[k * 3 + 2] = b / l; if (ex) E.set(ex(x, z), k * 4); }
  for (let j = 0; j < nq; j++) for (let i = 0; i < nx; i++) { if (cut?.((X(i) + X(i + 1)) / 2, (Z(j) + Z(j + 1)) / 2)) continue; const a = j * W + i, b = a + 1, c = a + W, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aEx', new THREE.BufferAttribute(E, 4)); g.setIndex(I); return g;
}
