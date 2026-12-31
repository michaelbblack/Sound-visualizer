// A small mesh writer: quads, boxes, extrusions and lathes gathered per material.
import * as THREE from 'three';

export const C = {                                       // linear colours
  bronze: [.42, .235, .12], bronzeDark: [.115, .07, .042], steel: [.56, .58, .61], dark: [.055, .055, .06], white: [.80, .79, .77],
  concrete: [.34, .32, .29], bed: [.11, .105, .10], stone: [1, .97, .92], sand: [.62, .50, .37], clay: [.235, .115, .062], leather: [.47, .31, .19], navy: [.085, .08, .078], cream: [.72, .67, .59],
};
export class Mesher {
  constructor() { this.parts = new Map(); }
  part(m) { let p = this.parts.get(m); if (!p) this.parts.set(m, p = { pos: [], nor: [], uv: [], col: [], idx: [] }); return p; }
  /** Corners counter-clockwise seen from the visible side. uv in metres unless given. */
  quad(m, a, b, c, d, col = C.white, uv = null, nor = null) {
    const p = this.part(m), k = p.pos.length / 3;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    p.pos.push(...a, ...b, ...c, ...d); if (nor) p.nor.push(...nor[0], ...nor[1], ...nor[2], ...nor[3]); else p.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (uv) p.uv.push(...uv);
    else for (const q of [a, b, c, d]) { if (Math.abs(ny) > .7) p.uv.push(q[0], q[2]); else if (Math.abs(nx) > .7) p.uv.push(q[2], q[1]); else p.uv.push(q[0], q[1]); }
    p.col.push(...col, ...col, ...col, ...col); p.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  box(m, x0, x1, y0, y1, z0, z1, col, skip = '') {
    const q = (n, ...a) => { if (!skip.includes(n)) this.quad(m, ...a, col); };
    q('t', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); q('b', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    q('e', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q('w', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    q('s', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q('n', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  }
  /** Extrude a polyline [[z, y], ...] along x. The visible side has the normal (dy, -dz): walk +z for a ceiling, -z for a floor. */
  alongX(m, line, x0, x1, col, step = 1e9, smooth = false) {
    const n = Math.max(1, Math.ceil((x1 - x0) / step - 1e-6)); let s = 0;
    const N = line.slice(1).map((b, i) => { const a = line[i], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [0, -dz / l, dy / l]; });
    const at = i => { const p = N[Math.max(0, i - 1)], q = N[Math.min(N.length - 1, i)], v = [0, p[1] + q[1], p[2] + q[2]], l = Math.hypot(v[1], v[2]) || 1; return [0, v[1] / l, v[2] / l]; };
    line.slice(1).forEach((b, i) => {
      const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), c = Array.isArray(col[0]) ? col[i] : col;
      for (let k = 0; k < n && c; k++) { const xa = x0 + (x1 - x0) * k / n, xb = x0 + (x1 - x0) * (k + 1) / n, na = smooth ? at(i) : N[i], nb = smooth ? at(i + 1) : N[i];
        this.quad(m, [xa, a[1], a[0]], [xb, a[1], a[0]], [xb, b[1], b[0]], [xa, b[1], b[0]], c, [xa, s, xb, s, xb, s + len, xa, s + len], [na, na, nb, nb]); }
      s += len;
    });
  }
  /** Closed profile [[x, y], ...] (counter-clockwise seen from +z) extruded from z0 to z1, with caps (convex fan). */
  alongZ(m, prof, z0, z1, col) {
    const n = prof.length; let s = 0;
    for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); this.quad(m, [a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], col, [s, z1, s, z0, s + l, z0, s + l, z1]); s += l; }
    for (let i = 1; i < n - 1; i += 2) { const o = prof[0], a = prof[i], b = prof[i + 1], c = prof[Math.min(i + 2, n - 1)];
      this.quad(m, [...o, z1], [...a, z1], [...b, z1], [...c, z1], col); this.quad(m, [...o, z0], [...c, z0], [...b, z0], [...a, z0], col); }
  }
  /** Surface of revolution about a vertical axis; prof [[r, y], ...] rising; outward facing, flip for the underside of a flare. */
  lathe(m, cx, cz, prof, seg, col) {
    let s = 0;
    prof.slice(1).forEach((b, i) => { const a = prof[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), nr = (b[1] - a[1]) / (len || 1), ny = -(b[0] - a[0]) / (len || 1);
      const c = prof[i + 2], len2 = c ? Math.hypot(c[0] - b[0], c[1] - b[1]) : 1, mr = c ? (c[1] - b[1]) / len2 : nr, my = c ? -(c[0] - b[0]) / len2 : ny, z = prof[i - 1], len0 = z ? Math.hypot(a[0] - z[0], a[1] - z[1]) : 1, kr = z ? (a[1] - z[1]) / len0 : nr, ky = z ? -(a[0] - z[0]) / len0 : ny;
      for (let j = 0; j < seg; j++) { const t0 = j / seg * 2 * Math.PI, t1 = (j + 1) / seg * 2 * Math.PI, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
        const N = (c, s, r, y) => { const l = Math.hypot(r, y) || 1; return [c * r / l, y / l, s * r / l]; };
        this.quad(m, [cx + c1 * a[0], a[1], cz + s1 * a[0]], [cx + c0 * a[0], a[1], cz + s0 * a[0]], [cx + c0 * b[0], b[1], cz + s0 * b[0]], [cx + c1 * b[0], b[1], cz + s1 * b[0]], col,
          [t1 * 2, s, t0 * 2, s, t0 * 2, s + len, t1 * 2, s + len], [N(c1, s1, nr + kr, ny + ky), N(c0, s0, nr + kr, ny + ky), N(c0, s0, nr + mr, ny + my), N(c1, s1, nr + mr, ny + my)]); }
      s += len; });
  }
  geometry(m) {
    const p = this.parts.get(m), g = new THREE.BufferGeometry(); if (!p) return null;
    const A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    A('position', p.pos, 3); A('normal', p.nor, 3); A('uv', p.uv, 2); A('color', p.col, 3);
    g.setIndex(new THREE.BufferAttribute(p.pos.length / 3 > 65535 ? new Uint32Array(p.idx) : new Uint16Array(p.idx), 1)); return g;
  }
  /** One mesh per material name, looked up in table; matrices makes them instanced. */
  build(table, matrices = null) {
    const group = new THREE.Group();
    for (const name of this.parts.keys()) {
      const g = this.geometry(name), m = table[name]; if (!m) throw new Error('rail: no material ' + name);
      let o; if (matrices) { o = new THREE.InstancedMesh(g, m, matrices.length); matrices.forEach((x, i) => o.setMatrixAt(i, x)); } else o = new THREE.Mesh(g, m);
      o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; o.name = name; if (m.transparent) o.renderOrder = 20; group.add(o);
    }
    return group;
  }
}
