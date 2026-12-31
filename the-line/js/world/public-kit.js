// Public realm: a small mesh builder. Shapes are appended straight into growing typed
// arrays, one buffer per material, so a whole bay merges in a few milliseconds.
import * as THREE from 'three';

class Buf {
  constructor(ex, cap = 2048) { this.n = 0; this.t = 0; this.cap = cap; this.icap = cap * 2; this.ex = !!ex; this.p = new Float32Array(cap * 3); this.nn = new Int8Array(cap * 4); this.c = new Uint32Array(cap); this.a = ex ? new Float32Array(cap * 4) : null; this.i = new Uint32Array(this.icap); }
  room(v, k) {
    if (this.n + v > this.cap) { this.cap = Math.max(this.cap * 3, this.n + v); for (const [f, w] of [['p', 3], ['nn', 4], ['c', 1], ['a', 4]]) { const o = this[f]; if (o) { this[f] = new o.constructor(this.cap * w); this[f].set(o); } } }
    if (this.t + k > this.icap) { this.icap = Math.max(this.icap * 3, this.t + k); const o = this.i; this.i = new Uint32Array(this.icap); this.i.set(o); }
  }
  geometry({ color, extra }) {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nn.slice(0, n * 4), 4, true));
    if (color) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c.slice(0, n).buffer), 4, true));
    if (extra) g.setAttribute('aEx', new THREE.BufferAttribute(this.a.slice(0, n * 4), 4));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.i.subarray(0, this.t)) : this.i.slice(0, this.t), 1));
    return g;
  }
}
const BOX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(n => {
  const u = n[1] ? [1, 0, 0] : [0, 1, 0], w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return { n, c: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => n.map((q, i) => q + a * u[i] + b * w[i])) };
});

const SI = [1, 1, -1, -1], SJ = [1, -1, -1, 1];   // section corners of a bar
const FACES = 'XxYyZz', BC = BOX.flatMap(f => f.c.flat()), BN = BOX.flatMap(f => f.n), protos = new Map(), icos = [];
function ico(d) {
  if (icos[d]) return icos[d]; const t = 1.618034, n = q => { const l = Math.hypot(...q); return q.map(e => e / l); };
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(n);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let k = 0; k < d; k++) { const mid = new Map(), g = []; const M = (a, b) => { const key = a < b ? a + '_' + b : b + '_' + a; if (!mid.has(key)) { mid.set(key, v.length); v.push(n([0, 1, 2].map(i => v[a][i] + v[b][i]))); } return mid.get(key); };
    for (const [a, b, c] of f) { const x = M(a, b), y = M(b, c), z = M(c, a); g.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } f = g; }
  return icos[d] = { v, f };
}

/**
 * mats: { name: { material, cast, receive, order, color, extra } }; far: optional { name: packed colour }.
 * With far, everything goes to the single vertex-coloured material 'far' (names missing from far are dropped).
 * Vertex colour is linear; its alpha is glow. A transform (tx,ty,tz,rot about y,scale) can be set with at().
 */
export class Kit {
  static REACH = 62; static NEAR = null; casts = true;
  static JOIN = {};                               // metals, stone and timber that share one material: { name: { to, col } }
  static lite = 0;                                // 1 on phones and medium quality: fewer facets and small parts
  constructor(mats, far = null) { this.mats = mats; this.far = far; this.b = new Map(); this.layers = new Map(); this.reset(); this.col = this.tc = 0x00ffffff; this.ex = [0, 0, 0, 0]; }
  at(x, y, z, rot = 0, s = 1) { this.x = x; this.y = y; this.z = z; this.rot = rot; this.cs = Math.cos(rot); this.sn = Math.sin(rot); this.s = s; return this; }
  reset() { return this.at(0, 0, 0); }
  /** colour for following shapes (sRGB hex), glow 0..1 */
  tint(hex, glow = 0) { const f = c => { c /= 255; return Math.round(255 * (c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); }; this.tc = (f(hex >> 16) | f(hex >> 8 & 255) << 8 | f(hex & 255) << 16 | Math.round(glow * 255) << 24) >>> 0; return this; }
  /** Draw into a layer shown only while the visitor is within REACH of ground k (near), or only while not (away) */
  near(k, fn) { return this.layer('n' + k, fn); }
  away(k, fn) { return this.layer('a' + k, fn); }
  layer(id, fn) { if (this.id === id) return fn(); const b = this.b, far = this.far, was = this.id; let l = this.layers.get(id); if (!l) this.layers.set(id, l = new Map()); this.b = l; this.far = Kit.NEAR; this.id = id; try { fn(); } finally { this.b = b; this.far = far; this.id = was; } }
  buf(m) { this.solid = false; if (this.far && this.far[m] !== 'keep') { const f = this.far[m]; if (f === undefined) return null; this.solid = m !== 'paint'; this.col = this.solid ? f : this.tc; m = this.far.to || 'far'; }
    else { const j = this.raw ? null : Kit.JOIN[m]; if (j) { this.solid = true; this.col = j.col; m = j.to; } else this.col = this.tc; } let b = this.b.get(m); if (!b) this.b.set(m, b = new Buf(this.mats[m]?.extra)); return b; }
  vert(b, x, y, z, nx, ny, nz) {
    const k = b.n++, s = this.s, cs = this.cs, sn = this.sn, p = b.p, nn = b.nn, i = k * 3, j = k * 4;
    p[i] = (x * cs + z * sn) * s + this.x; p[i + 1] = y * s + this.y; p[i + 2] = (-x * sn + z * cs) * s + this.z;
    nn[j] = (nx * cs + nz * sn) * 127; nn[j + 1] = ny * 127; nn[j + 2] = (-nx * sn + nz * cs) * 127;
    b.c[k] = this.col; if (b.ex) { const a = b.a, e = this.ex; a[j] = e[0]; a[j + 1] = e[1]; a[j + 2] = e[2]; a[j + 3] = e[3]; } return k;
  }
  /** Append a cached piece: make(K) draws it once at the origin, key must name every option it depends on */
  stamp(key, x, y, z, rot, make, sx = 1, sy = 1, sz = 1) {
    let q = protos.get(key); if (!q) { const k = new Kit(this.mats); k.raw = true; make(k); q = [...k.b].map(([m, b]) => ({ m, n: b.n, t: b.t, p: b.p.slice(0, b.n * 3), nn: b.nn.slice(0, b.n * 4), c: b.c.slice(0, b.n), a: b.a && b.a.slice(0, b.n * 4), i: b.i.slice(0, b.t) })); protos.set(key, q); }
    { const X = x * this.cs + z * this.sn; z = -x * this.sn + z * this.cs + this.z; x = X + this.x; y += this.y; rot += this.rot; }
    const cs = Math.cos(rot), sn = Math.sin(rot), scaled = sx !== 1 || sy !== 1 || sz !== 1;
    for (const o of q) { const b = this.buf(o.m); if (!b) continue; b.room(o.n, o.t); const k0 = b.n, P = b.p, N = b.nn, op = o.p, on = o.nn;
      for (let v = 0, i = 0, j = 0, I = k0 * 3, J = k0 * 4; v < o.n; v++, i += 3, j += 4, I += 3, J += 4) { const px = op[i] * sx, pz = op[i + 2] * sz; let nx = on[j], ny = on[j + 1], nz = on[j + 2]; if (scaled) { nx /= sx; ny /= sy; nz /= sz; const l = 127 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= l; ny *= l; nz *= l; } P[I] = px * cs + pz * sn + x; P[I + 1] = op[i + 1] * sy + y; P[I + 2] = -px * sn + pz * cs + z; N[J] = nx * cs + nz * sn; N[J + 1] = ny; N[J + 2] = -nx * sn + nz * cs; }
      if (this.solid) b.c.fill(this.col, k0, k0 + o.n); else b.c.set(o.c, k0); if (b.ex) b.a.set(o.a, k0 * 4);
      for (let t = 0, T = b.t; t < o.t; t++) b.i[T + t] = o.i[t] + k0; b.n += o.n; b.t += o.t; }
  }
  /** skip: string of faces to leave out, from 'xXyYzZ' (capital = positive side) */
  box(m, x0, x1, y0, y1, z0, z1, skip = '') {
    const b = this.buf(m); if (!b) return; let q; if (z0 > z1) { q = z0; z0 = z1; z1 = q; } if (x0 > x1) { q = x0; x0 = x1; x1 = q; }
    b.room(24, 36); const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2, I = b.i;
    for (let f = 0; f < 6; f++) { if (skip && skip.includes(FACES[f])) continue; const k = b.n; for (let e = f * 12, c = 0; c < 4; c++, e += 3) this.vert(b, cx + BC[e] * hx, cy + BC[e + 1] * hy, cz + BC[e + 2] * hz, BN[f * 3], BN[f * 3 + 1], BN[f * 3 + 2]);
      const t = b.t; I[t] = k; I[t + 1] = k + 1; I[t + 2] = k + 2; I[t + 3] = k; I[t + 4] = k + 2; I[t + 5] = k + 3; b.t += 6; }
  }
  /** Four corners counter-clockwise seen from the front; ex: optional 4 arrays for the aEx attribute */
  quad(m, p, ex = null) {
    const b = this.buf(m); if (!b) return; b.room(4, 6); const [A, B, , D] = p, u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); const k = b.n;
    p.forEach((q, i) => { if (ex) this.ex = ex[i]; this.vert(b, ...q, ...n); }); b.i.set([k, k + 1, k + 2, k, k + 2, k + 3], b.t); b.t += 6;
  }
  /** Four corners with their own aEx values and one shared normal */
  card(m, p, ex, n) {
    const b = this.buf(m); if (!b) return; b.room(4, 6); const l = Math.hypot(n[0], n[1], n[2]) || 1, k = b.n;
    for (let i = 0; i < 4; i++) { this.ex = ex[i]; this.vert(b, p[i][0], p[i][1], p[i][2], n[0] / l, n[1] / l, n[2] / l); } b.i.set([k, k + 1, k + 2, k, k + 2, k + 3], b.t); b.t += 6;
  }
  /** Horizontal rectangle facing up (or down) */
  flat(m, x0, x1, z0, z1, y, down = false) { if (z0 > z1) [z0, z1] = [z1, z0]; this.quad(m, down ? [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]] : [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]]); }
  /** Square-section bar from a to b, w wide (horizontal-ish), h deep */
  bar(m, a, b2, w, h = w, caps = false) {
    const b = this.buf(m); if (!b) return; b.room(24, 36); let dx = b2[0] - a[0], dy = b2[1] - a[1], dz = b2[2] - a[2]; const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= L; dy /= L; dz /= L;
    let ux = -dz, uz = dx; if (Math.abs(dy) > .99) { ux = 1; uz = 0; } const ul = Math.sqrt(ux * ux + uz * uz); ux /= ul; uz /= ul;   // u is horizontal, v = u x d
    const vx = -uz * dy, vy = uz * dx - ux * dz, vz = ux * dy, W = w / 2, H = h / 2;
    for (let f = 0; f < (caps ? 6 : 4); f++) {
      const k = b.n;
      if (f < 4) { const i0 = SI[f], j0 = SJ[f], i1 = SI[(f + 1) & 3], j1 = SJ[(f + 1) & 3], nx = f === 0 ? ux : f === 2 ? -ux : f === 1 ? -vx : vx, ny = f === 1 ? -vy : f === 3 ? vy : 0, nz = f === 0 ? uz : f === 2 ? -uz : f === 1 ? -vz : vz;
        for (let c = 0; c < 4; c++) { const e = c < 2 ? a : b2, i = (c === 0 || c === 3 ? i0 : i1) * W, j = (c === 0 || c === 3 ? j0 : j1) * H; this.vert(b, e[0] + ux * i + vx * j, e[1] + vy * j, e[2] + uz * i + vz * j, nx, ny, nz); } }
      else { const e = f === 4 ? a : b2, d = f === 4 ? -1 : 1; for (let c = 0; c < 4; c++) { const q = f === 4 ? 3 - c : c, i = SI[q] * W, j = SJ[q] * H; this.vert(b, e[0] + ux * i + vx * j, e[1] + vy * j, e[2] + uz * i + vz * j, dx * d, dy * d, dz * d); } }
      const t = b.t, I = b.i; I[t] = k; I[t + 1] = k + 1; I[t + 2] = k + 2; I[t + 3] = k; I[t + 4] = k + 2; I[t + 5] = k + 3; b.t += 6;
    }
  }
  /** Surface of revolution about y at (x,z): prof = [[radius, y], ...] from bottom to top */
  lathe(m, x, z, prof, seg = 10, sx = 1, sz = 1) {
    const b = this.buf(m); if (!b) return; b.room((seg + 1) * prof.length * 2, seg * prof.length * 6);
    for (let j = 0; j + 1 < prof.length; j++) { const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l, k = b.n;
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.vert(b, x + c * r0 * sx, y0, z + s * r0 * sz, c * nr, ny, s * nr); this.vert(b, x + c * r1 * sx, y1, z + s * r1 * sz, c * nr, ny, s * nr); }
      for (let i = 0; i < seg; i++) { const q = k + i * 2; b.i.set([q, q + 1, q + 3, q, q + 3, q + 2], b.t); b.t += 6; } }
  }
  tube(m, x, z, r, y0, y1, seg = 8) { this.lathe(m, x, z, [[r, y0], [r, y1], [0, y1]], seg); }
  /** Grid surface: f(i,j) -> [x,y,z, ex?]; smooth normals; two-sided winding set by flip */
  grid(m, nu, nv, f, flip = false) {
    const b = this.buf(m); if (!b) return; b.room((nu + 1) * (nv + 1), nu * nv * 6); const P = [], W = nu + 1, k0 = b.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i, j));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = P[j * W + Math.max(0, i - 1)], c = P[j * W + Math.min(nu, i + 1)], d = P[Math.max(0, j - 1) * W + i], e = P[Math.min(nv, j + 1) * W + i];
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [e[0] - d[0], e[1] - d[1], e[2] - d[2]]; let n = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]; const l = (Math.hypot(...n) || 1) * (flip ? -1 : 1);
      const q = P[j * W + i]; if (q[3]) this.ex = q[3]; this.vert(b, q[0], q[1], q[2], n[0] / l, n[1] / l, n[2] / l); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k0 + j * W + i, B = a + 1, c = a + W, d = c + 1; b.i.set(flip ? [a, B, d, a, d, c] : [a, d, B, a, c, d], b.t); b.t += 6; }
  }
  /** Boulder: a displaced icosphere, wider than tall */
  rock(m, x, y, z, sx, sy, sz, seed, detail = 1) { detail = detail > 1 ? 2 - Kit.lite : 0; const s = Math.abs(seed * 7 | 0) % 9, tc = m === 'paint' ? this.tc : 0; this.stamp('rock' + m + tc + '|' + s + '|' + detail, x, y, z, seed * 2.4, k => { k.tc = tc || k.tc; k.rockPiece(m, 0, 0, 0, 1, 1, 1, s, detail); }, sx, sy, sz); }
  rockPiece(m, x, y, z, sx, sy, sz, seed, detail) {
    const b = this.buf(m); if (!b) return; const I = ico(detail), P = I.v.map((q, i) => { const h = (a, b2, c) => { const s = Math.sin(a * 12.9898 + b2 * 78.233 + c * 37.7 + seed * 4.1) * 43758.5453; return s - Math.floor(s); };
      const S = (f, a) => { const g = [q[0] * f + seed, q[1] * f + 9, q[2] * f + seed * 3], c = g.map(Math.floor), t = g.map((e, i2) => { const u = e - c[i2]; return u * u * (3 - 2 * u); }); let o = 0; for (let e = 0; e < 8; e++) { const X = e & 1, Y = e >> 1 & 1, Z = e >> 2; o += h(c[0] + X, c[1] + Y, c[2] + Z) * (X ? t[0] : 1 - t[0]) * (Y ? t[1] : 1 - t[1]) * (Z ? t[2] : 1 - t[2]); } return o * a; };
      const w = .58 + S(1.4, .62) + S(3.6, .24) + (detail > 1 ? S(8, .09) : 0); return [x + q[0] * w * sx, y + Math.max(q[1] * w, -.55) * sy, z + q[2] * w * sz]; });
    const FL = [.6, .5, .42][detail]; b.room(I.f.length * 3, I.f.length * 3);
    for (const t of I.f) { const [A, B, C] = t.map(i => P[i]), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, k = b.n;
      t.forEach((i, j) => { const q = I.v[i], N = [0, 1, 2].map(e => n[e] / l * FL + q[e] * (1 - FL)), L = Math.hypot(...N); this.vert(b, ...[A, B, C][j], N[0] / L, N[1] / L, N[2] / L); }); b.i.set([k, k + 1, k + 2], b.t); b.t += 3; }
  }
  meshes() {
    const out = [], add = (map, bands, cast) => { for (const [k, b] of map) { if (!b.t) continue; const m = this.mats[k]; if (!m) throw new Error('public: no material ' + k);
      const g = b.geometry(m); for (const h of bands) out.push({ geometry: g, material: m.material, cast: cast && k !== this.quiet && (m.cast ?? true), receive: m.receive ?? true, order: m.order || 0, ...h }); } };
    add(this.b, [{}], this.casts);
    for (const [id, l] of this.layers) { const k = +id.slice(1), lo = k * 100 - Kit.REACH, hi = k * 100 + Kit.REACH + (k ? 0 : 30);
      if (id[0] === 'n') add(l, [{ y0: lo, y1: hi, reach: 0 }], k > 3); else add(l, [{ y0: -1e4, y1: lo, reach: .001 }, { y0: hi, y1: 1e4, reach: .001 }], false); }
    return out;
  }
}
