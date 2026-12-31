// Water district: geometry builder. Flat-shaded polygons and smooth swept surfaces, with metric uv and
// a style per face, one buffer per material. The whole district hangs in its middle bay, so a finish is one draw call.
//
// A style is { c: 0xhex, p: pattern, moss: 0..1, a: pattern parameter, g: glow }.
// Patterns are drawn by the 'clad' shader in hero-falls-materials.js.
import * as THREE from 'three';

export const BAY0 = 41, X0 = BAY0 * 140;          // district coordinate s = X - X0, from -210 to 210
export const bayOf = s => Math.max(40, Math.min(42, BAY0 + Math.round(s / 140)));

const lin = c => { c /= 255; return c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const colours = new Map();
export const rgb = hex => { let c = colours.get(hex); if (!c) colours.set(hex, c = [lin(hex >> 16 & 255), lin(hex >> 8 & 255), lin(hex & 255)]); return c; };

class Buf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.f = []; this.i = []; }
  geometry() {
    const g = new THREE.BufferGeometry(), A = (k, a, w) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), w));
    A('position', this.p, 3); A('normal', this.n, 3); A('aUv', this.u, 2); A('color', this.c, 3); A('aFx', this.f, 4); g.setIndex(this.i); return g;
  }
}

export class Kit {
  /** mirror: keep only what over() marks, all in one piece, for the pool's picture */
  constructor(mirror = false) { this.mirror = mirror; this.b = new Map(); this.walk = { 40: [], 41: [], 42: [] }; this.solid = { 40: [], 41: [], 42: [] }; this.zone = ''; this.mirrored = false; }
  /** What follows is seen in the pool's mirror picture (or not) */
  over(on = true) { this.mirrored = on; return this; }
  /** What follows is fine detail: drawn only while the visitor is within reach metres of heights y0..y1 (no arguments: always drawn) */
  near(y0, y1, reach) { this.zone = y0 === undefined ? '' : `${y0},${y1},${reach}`; return this; }
  /** What follows casts no shadow: it stands where the sun never reaches, or is too thin to matter */
  quiet(on = true) { this.zone = on ? 'q' : ''; return this; }
  skip(st) { return !this.mirrored || st.m && st.m !== 'glow'; }
  buf(mat) { if (mat === 'pool') mat = 'water'; const k = mat + '|' + (this.mirror || this.zone === 'q' && mat !== 'clad' ? '' : this.zone); let b = this.b.get(k); if (!b) this.b.set(k, b = new Buf()); return b; }
  /** Convex polygon, counter-clockwise from the front. u: direction of the pattern's u axis; o: uv origin */
  poly(pts, st, u = null, o = null) {
    if (this.mirror && this.skip(st)) return this;
    let nx = 0, ny = 0, nz = 0; const n = pts.length;
    for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-6) return this; nx /= l; ny /= l; nz /= l;
    if (!u) u = Math.abs(ny) > .8 ? [1, 0, 0] : Math.abs(nx) > .8 ? [0, 0, 1] : [1, 0, 0];
    const d = u[0] * nx + u[1] * ny + u[2] * nz; let ux = u[0] - d * nx, uy = u[1] - d * ny, uz = u[2] - d * nz; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    let vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; if (vy < -.05) { vx = -vx; vy = -vy; vz = -vz; }
    const B = this.buf(st.m || 'clad'), k0 = B.p.length / 3, c = rgb(st.c ?? 0xffffff), q = o || [0, 0, 0];
    for (const t of pts) {
      const x = t[0] - q[0], y = t[1] - q[1], z = t[2] - q[2];
      B.p.push(t[0], t[1], t[2]); B.n.push(nx, ny, nz); B.u.push(x * ux + y * uy + z * uz, x * vx + y * vy + z * vz); B.c.push(c[0], c[1], c[2]); B.f.push(st.p || 0, st.moss || 0, st.a || 0, st.g || 0);
    }
    for (let k = 1; k < n - 1; k++) B.i.push(k0, k0 + k, k0 + k + 1);
    return this;
  }
  /**
   * Smooth surface through a grid of points P[i][j] = [s, y, z]. o: { uv(s, y, z, i, j), fx(s, y, z) (4 numbers),
   * hint: outward direction, or a function of a point }
   */
  surf(P, st, o = {}) {
    if (this.mirror && this.skip(st)) return this;
    const n = P.length, m = P[0].length, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const a = Math.max(0, (n >> 1) - 1), b = Math.max(0, (m >> 1) - 1), f = cross(sub(P[a + 1][b], P[a][b]), sub(P[a][b + 1], P[a][b])), h = typeof o.hint === 'function' ? o.hint(P[a][b]) : o.hint || [0, 1, 0], sg = f[0] * h[0] + f[1] * h[1] + f[2] * h[2] < 0 ? -1 : 1;
    const B = this.buf(st.m || 'clad'), k0 = B.p.length / 3, c = rgb(st.c ?? 0xffffff), fx = st.fx || [st.p || 0, st.moss || 0, st.a || 0, st.g || 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = P[i][j], N = cross(sub(P[Math.min(n - 1, i + 1)][j], P[Math.max(0, i - 1)][j]), sub(P[i][Math.min(m - 1, j + 1)], P[i][Math.max(0, j - 1)])), l = (Math.hypot(...N) || 1) * sg, u = o.uv ? o.uv(p[0], p[1], p[2], i, j) : [p[0], Math.abs(h[1]) > .7 ? p[2] : p[1]], x = o.fx ? o.fx(p[0], p[1], p[2]) : fx;
      B.p.push(p[0], p[1], p[2]); B.n.push(N[0] / l, N[1] / l, N[2] / l); B.u.push(u[0], u[1]); B.c.push(c[0], c[1], c[2]); B.f.push(x[0], x[1], x[2], x[3]); }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const k = k0 + i * m + j, q = [k, k + m, k + m + 1, k, k + m + 1, k + 1]; if (sg < 0) q.reverse(); B.i.push(...q); }
    return this;
  }
  /** Section cols(s) = [[y, z], ...] drawn along s from a to b, ground and water in one piece. o as surf, plus y(s, z) for the height */
  sweep(a, b, step, cols, st, o = {}) {
    for (const [p, q] of st.m ? [[a, b]] : spans(a, b)) { const n = Math.max(1, Math.ceil((q - p) / step - 1e-6)), rows = []; for (let i = 0; i <= n; i++) { let t = i / n; if (o.ease) t = .5 - .5 * Math.cos(Math.PI * t); const s = p + (q - p) * t; rows.push(cols(s).map(([y, z]) => [s, o.y ? o.y(s, z) : y, z])); } this.surf(rows, st, o); } return this;
  }
  /**
   * Prism between two matching loops A and B. sides: one style, or one per edge (null leaves it open).
   * Loops run so that A -> B is the pattern's u axis; caps get styles capA and capB.
   */
  loft(A, B, sides, capA, capB) {
    const n = A.length, c = [0, 0, 0]; for (const L of [A, B]) for (const p of L) for (let k = 0; k < 3; k++) c[k] += p[k] / (2 * n);
    const out = (pts, st, u, o) => {                      // turn the face so that it looks away from the centre
      if (!st) return; let nx = 0, ny = 0, nz = 0, m = pts.length; const g = [0, 0, 0];
      for (let k = 0; k < m; k++) { const a = pts[k], b = pts[(k + 1) % m]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); for (let q = 0; q < 3; q++) g[q] += a[q] / m; }
      if (nx * (g[0] - c[0]) + ny * (g[1] - c[1]) + nz * (g[2] - c[2]) < 0) pts = pts.slice().reverse(); this.poly(pts, st, u, o);
    };
    for (let k = 0; k < n; k++) { const j = (k + 1) % n, st = Array.isArray(sides) ? sides[k] : sides; out([A[k], A[j], B[j], B[k]], st, [B[k][0] - A[k][0], B[k][1] - A[k][1], B[k][2] - A[k][2]], A[k]); }
    out(A.slice(), capA); out(B.slice(), capB); return this;
  }
  /**
   * Box on a slanted run: along the axis from metre u0 to u1 of run R = { p, d, n, y(u) }, offset o0..o1 along its
   * normal, height h0..h1 above y(u). st: a style, or { out, in, top, bottom, a, b } (null leaves a face out).
   */
  run(R, u0, u1, o0, o1, h0, h1, st) {
    const S = st.c !== undefined ? { out: st, in: st, top: st, bottom: st, a: st, b: st } : { a: st.out, b: st.out, in: st.out, ...st };
    const at = (u, o, h) => [R.p[0] + R.d[0] * u + R.n[0] * o, R.y(u) + h, R.p[1] + R.d[1] * u + R.n[1] * o], L = u => [at(u, o1, h0), at(u, o1, h1), at(u, o0, h1), at(u, o0, h0)];
    return this.loft(L(u0), L(u1), [S.out, S.top, S.in, S.bottom], S.a, S.b);
  }
  /** Upright prism over a footprint [[s, z], ...]; top may be another footprint (taper), y values may be arrays (sloping top) */
  up(foot, y0, y1, sides, top, bottom, foot1 = foot) {
    const Y = (y, k) => Array.isArray(y) ? y[k] : y, A = foot.map((p, k) => [p[0], Y(y0, k), p[1]]), B = foot1.map((p, k) => [p[0], Y(y1, k), p[1]]), n = foot.length;
    let ar = 0; foot.forEach((p, k) => { const q = foot[(k + 1) % n]; ar += p[0] * q[1] - q[0] * p[1]; });
    for (let k = 0; k < n; k++) { const j = (k + 1) % n, st = Array.isArray(sides) ? sides[k] : sides; if (!st) continue; const f = [A[k], A[j], B[j], B[k]]; this.poly(ar > 0 ? f.reverse() : f, st, [A[j][0] - A[k][0], 0, A[j][2] - A[k][2]]); }
    if (top) this.poly(ar > 0 ? B.slice().reverse() : B, top); if (bottom) this.poly(ar > 0 ? A : A.slice().reverse(), bottom); return this;
  }
  /** st: a style, or { side, top, bottom, x, X, z, Z } per face (null: leave out) */
  box(x0, x1, y0, y1, z0, z1, st) {
    if (z0 > z1) [z0, z1] = [z1, z0]; if (x0 > x1) [x0, x1] = [x1, x0];
    const S = k => st.p !== undefined || st.c !== undefined ? st : st[k] !== undefined ? st[k] : 'xXzZ'.includes(k) ? st.side : null;
    const q = (k, a, b, c, d) => { const s = S(k); if (s) this.poly([a, b, c, d], s); };
    q('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    q('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    q('top', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); q('bottom', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); return this;
  }
  /** A long box, cut at the bay joints so that its shading stays exact */
  long(s0, s1, y0, y1, z0, z1, st) { for (const [a, b] of spans(s0, s1)) { this.box(a, b, y0, y1, z0, z1, { ...(st.p !== undefined || st.c !== undefined ? { side: st, top: st, bottom: st } : st), ...(a > s0 ? { x: null } : {}), ...(b < s1 ? { X: null } : {}) }); } return this; }
  floor(s0, s1, z0, z1, y, y1, axis) {
    if (y1 !== undefined) { const b = bayOf((s0 + s1) / 2), d = (b - BAY0) * 140; this.walk[b].push({ x0: s0 - d, x1: s1 - d, z0, z1, y, y1, axis }); return this; }
    for (const [a, b] of spans(s0, s1)) { const i = bayOf((a + b) / 2), d = (i - BAY0) * 140; this.walk[i].push({ x0: a - d, x1: b - d, z0, z1, y }); } return this;
  }
  block(s0, s1, y0, y1, z0, z1) { if (z0 > z1) [z0, z1] = [z1, z0]; for (const [a, b] of spans(s0, s1)) { const i = bayOf((a + b) / 2), d = (i - BAY0) * 140; this.solid[i].push({ x0: a - d, x1: b - d, y0, y1, z0, z1 }); } return this; }
  meshes(mats) {
    const out = []; for (const [k, b] of this.b) { const [m, zone] = k.split('|'); if (!b.i.length) continue; const M = mats[m], geometry = b.geometry(); geometry.name = k; out.push({ geometry, material: M.material || M, cast: (M.cast ?? true) && !zone, receive: M.receive ?? true, order: M.order || 0, ...band(zone) }); }
    return out;
  }
}
const band = zone => { if (!zone || zone === 'q') return {}; const [y0, y1, reach] = zone.split(',').map(Number); return { y0, y1, reach }; };
export function spans(s0, s1) { const out = []; for (let a = -210; a < 210; a += 140) { const p = Math.max(s0, a), q = Math.min(s1, a + 140); if (q > p + 1e-6) out.push([p, q]); } return out; }

const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), k3 = new THREE.Vector3();
/** Instance lists: add(geometryKey, s, y, z, { yaw, k, ky, tilt, c }) */
export class Scatter {
  /** thin: share of the undergrowth that is kept; same: kinds drawn as another kind */
  constructor(thin = 1, same = {}) { this.b = new Map(); this.people = new Map(); this.zone = ''; this.thin = thin; this.same = same; this.n = 0; }
  near(y0, y1, reach) { this.zone = y0 === undefined ? '' : `${y0},${y1},${reach}`; return this; }
  thins() { return this.thin < 1 && (this.n = (this.n + .618034) % 1) > this.thin; }
  figure(kind, s, y, z, o) { if (this.thins()) return; let l = this.people.get(this.zone); if (!l) this.people.set(this.zone, l = []); l.push([kind, s, y, z, o]); }
  /** All standing figures of a zone as one mesh. make(kind) gives a figure; aAt is the spot it stands on */
  figures(make, material) {
    const out = [], shapes = []; for (const [zone, list] of this.people) { const P = [], N = [], C = [], A = [], I = [];
      for (const [kind, s, y, z, { k = 1, yaw = 0, c }] of list) { const g = shapes[kind] ??= make(kind), p = g.attributes.position.array, n = g.attributes.normal.array, q = g.attributes.color.array, a = Math.cos(yaw), b = Math.sin(yaw), base = P.length / 3;
        for (let i = 0; i < p.length; i += 3) { P.push(s + (a * p[i] + b * p[i + 2]) * k, y + p[i + 1] * k, z + (a * p[i + 2] - b * p[i]) * k); N.push(a * n[i] + b * n[i + 2], n[i + 1], a * n[i + 2] - b * n[i]); C.push(q[i] * c[0], q[i + 1] * c[1], q[i + 2] * c[2]); A.push(s, y, z); } for (const i of g.index.array) I.push(i + base); }
      const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C], ['aAt', A]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(I); g.name = 'figures'; out.push({ geometry: g, material, cast: false, receive: true, ...band(zone) }); }
    return out;
  }
  /** One list, and so one draw, per kind and zone */
  add(key, s, y, z, o = {}) {
    if (this.thins() && /^(bush|white|grass|reed|vineFar)/.test(key)) return; const m = /^(.*?)([01F]?)$/.exec(key); key = this.same[key] ?? (this.same[m[1]] ? this.same[m[1]] + m[2] : key);
    const id = key + '|' + this.zone; let b = this.b.get(id); if (!b) this.b.set(id, b = { m: [], c: [] });
    const k = o.k ?? 1; m4.compose(v3.set(s, y, z), q4.setFromEuler(e3.set(o.tilt || 0, o.yaw || 0, o.roll || 0, 'YXZ')), k3.set(k * (o.kx ?? 1), k * (o.ky ?? 1), k * (o.kz ?? 1)));
    for (let i = 0; i < 16; i++) b.m.push(m4.elements[i]); const c = o.c || [1, 1, 1]; b.c.push(c[0], c[1], c[2]);
  }
  meshes(protos) {
    const out = []; for (const [id, b] of this.b) { const [key, zone] = id.split('|'), P = protos(key); if (!P) continue; const matrices = new Float32Array(b.m), colors = new Float32Array(b.c);
      for (const p of [].concat(P)) { p.geometry.name ||= key; out.push({ geometry: p.geometry, material: p.material, depthMaterial: p.depthMaterial, matrices, colors, cast: p.cast ?? true, receive: p.receive ?? true, order: p.order || 0, ...band(zone) }); } }
    return out;
  }
}
