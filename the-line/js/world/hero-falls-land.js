// Waterfall terraces: the landscape on the hanging terrace at y = 316 (16 m above
// the level 3 boulevard, so shuttles and lift lobbies stay clear underneath),
// its stream, rocks, falls, mist, trees and visitors. s = X - 5740.
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { BAY0, bayOf } from './hero-falls-kit.js';

export const T = 316;                                    // promenade level
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return mix(mix(h2(i, j), h2(i + 1, j), f), mix(h2(i, j + 1), h2(i + 1, j + 1), f), g); }
const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 5, y * 2.1 + 9) * .3 + noise(x * 4.3 + 1, y * 4.3) * .15;

/** Canyon edge of the terrace: it swings out over the void near the falls. */
const EDGE_PTS = [[-210, 26], [-62, 26], [-60, 20], [94, 16], [96, 15.5], [136, 24.6], [150, 26], [210, 26]];
export function edgeAt(s) { for (let i = 1; i < EDGE_PTS.length; i++) if (s <= EDGE_PTS[i][0]) { const [a, b] = EDGE_PTS[i - 1], [c, d] = EDGE_PTS[i]; return mix(b, d, (s - a) / (c - a)); } return 26; }
export const STAIR = { s0: 158, s1: 206, z0: 66, z1: 74 };          // hole for the grand stair from level 3
export const PLAZA = { s0: -58, s1: 96, z0: -15, pool: { s0: -40, s1: 89, z0: -11.5, z1: 11 } };

// The stream: [s, z, water level, half width]
export const FALL = { s: 90, z: 58, top: 379, w: 5.6 };
const STREAM = [[88, 60.5, 324.4, 5.2], [91, 56.5, 324.3, 5.4], [92.6, 54.3, 324.1, 6], [93.2, 53.2, 321.0, 6], [95.4, 50.4, 320.8, 5.4], [96.2, 49.2, 320.6, 6], [96.9, 48.1, 317.1, 6.2], [100, 44, 316.7, 5], [105, 37, 316.35, 4.4], [111, 29, 316.2, 5.4], [116, 20.4, 316.12, 6.2]];
export const LIP = { s: 116, w: 12 };
const samples = []; for (let i = 1; i < STREAM.length; i++) { const a = STREAM[i - 1], b = STREAM[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .8)); for (let k = i > 1 ? 1 : 0; k <= n; k++) samples.push(a.map((v, q) => mix(v, b[q], k / n))); }
function streamNear(s, z) { if (s < 72 || s > 132) return null; let best = null, bd = 1e9; for (const p of samples) { const d = (p[0] - s) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } } return { d: Math.sqrt(bd), p: best }; }

/** Ground height, plus surface weights when out is given */
export function ground(s, z, out) {
  const e = edgeAt(s), a = z - e, inner = 9.5 + 2.5 * smooth(120, 90, s) * smooth(-40, 60, s), up = smooth(inner, inner + 24, a);
  const n = fbm(s * .035 + 3, z * .045), n2 = fbm(s * .16, z * .16 + 7);
  let h = T + up * (1.6 + 5.2 * n) + Math.exp(-(((s - 74) / 17) ** 2) - ((z - 66) / 12) ** 2) * 7 + Math.exp(-(((s - 38) / 22) ** 2) - ((z - 76) / 13) ** 2) * 5 + Math.exp(-(((s - 104) / 9) ** 2) - ((z - 70) / 12) ** 2) * 2.2;
  h += up * (n2 - .5) * .7 + 7.5 * smooth(50, 96, z) * (.6 + .8 * noise(s * .021 + 4, 2.5));
  const st = streamNear(s, z); let wet = 0, rocky = 0;
  if (st && st.d < 16) { const [, , L, w] = st.p, bank = smooth(w + 1.5, w + 9, st.d);
    if (L > T + .5) { h = mix(Math.max(L + .35 + .5 * n2, Math.min(h, L + 1.4)), h, bank); } else h = mix(Math.min(h, L + .12), h, smooth(w, w + 7, st.d));
    h = mix(L - .5, h, smooth(w - 1.2, w + .5, st.d)); wet = 1 - smooth(w, w + 3, st.d); rocky = (1 - smooth(w + 1, w + 7, st.d)) * smooth(316.4, 317, L); }
  // the lift cores rise through the terrace: keep the ground beside them level
  for (const c of [-140, 0, 140]) { const d = Math.max(Math.abs(s - c) - 11, 36 - z, z - 64, 0); if (d < 8) h = mix(Math.min(h, T + .6), h, smooth(0, 8, d)); }
  { const S = STAIR, d = Math.max(S.s0 - s, s - S.s1, S.z0 - z, z - S.z1); if (d < 6) h = mix(T, h, smooth(1, 6, d)); }
  if (out) {
    const path = Math.abs(z - (e + inner + 16 + 7 * Math.sin(s * .04) + 3 * Math.sin(s * .11 + 1)));
    out[0] = Math.max(1 - smooth(inner - 1, inner + .6, a), 0) * (1 - smooth(.2, .8, wet) * .4); out[1] = wet; out[2] = Math.max(rocky, .75 * (1 - smooth(1, 2.2, path))) + .12; out[3] = .35 + .6 * smooth(48, 74, z) - .5 * smooth(110, 150, s) * smooth(60, 40, z);
  }
  return h;
}

export const floorPath = s => -9 * Math.sin(s * .031 + .6) - 3.5 * Math.sin(s * .083);
/** Terrain, plaza lawn and water as meshes in the kit's 'land' and 'water' buffers */
export function landMeshes(K, lod) {
  const step = [1.25, 2.5, 7, 14][lod], fx = [0, 0, 0, 0];
  for (const bay of [40, 41, 42]) {
    const c = (bay - BAY0) * 140, nu = Math.round(140 / step), nv = Math.round(74 / step), B = K.buf('land', bay), P = [], k0 = B.p.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = c - 70 + 140 * i / nu, e = edgeAt(s), z = e + (97.2 - e) * j / nv, h = ground(s, z, fx); P.push([s, h, z]); B.p.push(s - c, h, z); B.c.push(1, 1, 1); B.u.push(s, z); B.f.push(...fx); }
    const W = nv + 1, at = (i, j) => P[clamp(i, 0, nu) * W + clamp(j, 0, nv)];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = P[i * W + j][0], z = P[i * W + j][2], q = .6, nx = ground(s - q, z) - ground(s + q, z), nz = ground(s, Math.max(z - q, edgeAt(s))) - ground(s, z + q), l = Math.hypot(nx, 2 * q, nz); B.n.push(nx / l, 2 * q / l, nz / l); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j + 1), ms = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2; if (ms > STAIR.s0 && ms < STAIR.s1 && mz > STAIR.z0 && mz < STAIR.z1) continue; const k = k0 + i * W + j; B.i.push(k, k + 1, k + W + 1, k, k + W + 1, k + W); }
  }
  // forest floor: earth and grass between the paved sides
  { const st = [4, 8, 20, 70][lod], f = [0, 0, 0, 0]; for (const bay of [40, 41, 42]) { const c = (bay - BAY0) * 140, B = K.buf('land', bay), k0 = B.p.length / 3, nu = Math.round(140 / st), nv = Math.max(2, Math.round(66 / st));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = c - 70 + 140 * i / nu, z = -33 + 66 * j / nv, e = Math.abs(z) > 32.5 ? 0 : 1, w = 1 - smooth(9, 13, Math.hypot(s - 118, z - 9)), p = 1 - smooth(1.6, 4.4, Math.abs(z - floorPath(s))); f[0] = p; f[1] = w * .9; f[2] = .35 * noise(s * .1 + 60, z * .1 + 60) + .1; f[3] = -.15; B.p.push(s - c, .02 + e * .25 * (1 - p) * (1 - w) * noise(s * .2 + 90, z * .2 + 90) - w * .02, z); B.n.push(0, 1, 0); B.c.push(1, 1, 1); B.u.push(s, z); B.f.push(...f); }
    const W = nv + 1; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = k0 + i * W + j; B.i.push(k, k + 1, k + W + 1, k, k + W + 1, k + W); } }
    const B = K.buf('water', 42), k0 = B.p.length / 3; if (lod < 3) { for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; B.p.push(118 - 140 + Math.cos(a) * 10, .2, 9 + Math.sin(a) * 9.4); B.n.push(0, 1, 0); B.c.push(1, 1, 1); B.u.push(0, 0); B.f.push(.1, .1, .3, .7); } for (let i = 1; i < 23; i++) B.i.push(k0, k0 + i + 1, k0 + i); } }
  if (lod > 2) return;
  // stream ribbon, foaming where it drops
  const B = K.buf('water', 41 + 1), c = 140, k0 = B.p.length / 3, N = 8;
  samples.forEach((p, i) => { const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, drop = (a[2] - b[2]) / l, v = 1.1 + drop * 2;
    for (let j = 0; j <= N; j++) { const q = (j / N * 2 - 1) * (p[3] + .4); B.p.push(p[0] - tz / l * q - c, p[2] + .02 * Math.sin(j * 9 + i), p[1] + tx / l * q); B.n.push(tx / l * Math.min(drop, 1) * .6, 1, tz / l * Math.min(drop, 1) * .6); B.u.push(0, 0); B.c.push(1, 1, 1); B.f.push(tx / l * v, tz / l * v, clamp(.62 + drop * 1.4 + (i < 6 ? .3 : 0), 0, 1), .15); } });
  for (let i = 0; i < samples.length - 1; i++) for (let j = 0; j < N; j++) { const k = k0 + i * (N + 1) + j; B.i.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
}

/** One falling sheet: points along the drop, width w across direction (ax, az) */
function sheet(out, bay, s, y, z, drop, w, ax, az, throwOut, seed, density, seg) {
  const c = (bay - BAY0) * 140, p = [], u = [], f = [], idx = [], nx = -az, nz = ax;
  for (let j = 0; j <= seg; j++) { const t = j / seg, d = drop * t * t * .4 + drop * t * .6, off = throwOut * Math.sqrt(d) * .32;
    for (let i = 0; i <= 2; i++) { const q = (i / 2 - .5) * w * (1 + d * .004); p.push(s - c + ax * q + nx * off, y - d, z + az * q + nz * off); u.push(i / 2, d); f.push(w, seed, density, drop); } }
  for (let j = 0; j < seg; j++) for (let i = 0; i < 2; i++) { const k = j * 3 + i; idx.push(k, k + 1, k + 4, k, k + 4, k + 3); }
  (out[bay] ??= []).push({ p, u, f, idx });
}
export function fallMeshes(lod) {
  const by = {}, L = lod > 1 ? 1 : lod ? 2 : 3;
  // the tall fall out of the slot, into the rocky pool
  for (let k = 0; k < L; k++) sheet(by, 42, FALL.s + .2 * k, FALL.top, FALL.z - .2 * k, FALL.top - 324.2, FALL.w - k * .9, .73, .68, -.2 - k * .25, k * 3 + 1, [1, .75, .5][k], 16);
  // cascades down the rocks: main steps and side strands
  if (lod < 3) {
    const r = rng(6, 60), strand = (s, y, z, d, w, seed) => sheet(by, 42, s, y, z, d, w, .80 + r.range(-.18, .18), .60 + r.range(-.2, .2), r.range(.9, 2.1), seed, r.range(.75, 1), 6), n = lod ? 7 : 20;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 - 1; strand(92.9 + t * 4.6, 324.35 + r.range(-.25, .15), 53.6 - Math.abs(t) * 1.6 + r.range(-.4, .4), r.range(3, 3.7), r.range(.8, 2.4) * (lod ? 2 : 1), i + 20); strand(96.6 + t * 5.4, 320.95 + r.range(-.3, .15), 48.6 + t * 2.4 + r.range(-.4, .4), r.range(3.2, 4.1), r.range(.8, 2.6) * (lod ? 2 : 1), i + 45); }
    const st = [[86.4, 323.8, 49.2, 5, 1.5], [87.6, 323.4, 48.6, 4.6, .9], [104, 322.4, 51.6, 4.4, 1.3], [105.3, 321.8, 51, 4, .8]];
    st.forEach(([s, y, z, d, w], i) => { for (let k = 0; k < (lod ? 1 : 2); k++) sheet(by, 42, s + k * .12, y + .05, z - k * .15, d, w, .82, .57, 1.3 + k * .6, i * 5 + k + 20, 1, 6); });
  }
  // over the ribbed edge, down to the hanging basin and on to the canyon floor
  const e = edgeAt(LIP.s), dir = Math.hypot(40, 9.1), ax = 40 / dir, az = 9.1 / dir;
  for (let k = 0; k < L; k++) sheet(by, 42, LIP.s, T + .15, e - 1.1 - .15 * k, T - 262.4, LIP.w - k * 1.2, ax, az, -(-.55 - k * .35) * -1, k * 3 + 40, [1, .8, .55][k], 18);
  for (let k = 0; k < Math.min(L, 2); k++) sheet(by, 42, 118, 262.3, 9.8 - k * .4, 262, 6.5 - k, 1, 0, -.5 - k * .4, k * 3 + 60, [.9, .6][k], 26);
  const out = {}; for (const b in by) { const g = new THREE.BufferGeometry(), P = [], U = [], F = [], I = []; for (const q of by[b]) { const k = P.length / 3; P.push(...q.p); U.push(...q.u); F.push(...q.f); for (const i of q.idx) I.push(i + k); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); out[b] = g; }
  return out;
}

/* ---------- things that stand on it ---------- */
export function rockGeometry(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3(), r = rng(seed, 61), cut = Array.from({ length: 11 }, () => new THREE.Vector3(r.range(-1, 1), r.range(-.6, 1), r.range(-1, 1)).normalize()), lim = cut.map(() => r.range(.5, .8));
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const d = v.clone(); let m = 1; cut.forEach((c, k) => { const q = d.dot(c); if (q > lim[k]) m = Math.min(m, lim[k] / q); }); m *= .9 + .22 * fbm(d.x * 2.2 + seed * 9 + 20, d.y * 3 + d.z * 2.2 + 20) + .10 * noise(d.x * 5 + 40, d.y * 17 + d.z * 5 + 40) + .05 * noise(d.x * 15 + 40, d.y * 21 + d.z * 13 + 40); v.copy(d).multiplyScalar(m); p.setXYZ(i, v.x, v.y, v.z); }
  // the icosahedron is not indexed: smooth normals by averaging equal corners
  const map = new Map(), key = i => Math.round(p.getX(i) * 400) + ',' + Math.round(p.getY(i) * 400) + ',' + Math.round(p.getZ(i) * 400); g.computeVertexNormals(); const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = map.get(k) || map.set(k, [0, 0, 0]).get(k); a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { const a = map.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  g.deleteAttribute('uv'); g.userData.shared = true; return g;
}

/** Airy dry-country tree: forked trunk, sprays bunched at the branch ends so that sky shows between them. */
export function savannaTree(plants, CELL, seed, H, o = {}) {
  const r = rng(seed, 733), b = plants.builder(), V = (x, y, z) => new THREE.Vector3(x, y, z), flat = o.flat ?? .5, spread = o.spread ?? .42, cells = o.cells || ['olive', 'olive', 'acacia'], C = V(0, H * .72, 0);
  const sway = y => .35 * (Math.max(0, y) / H) ** 2, tips = [];
  const grow = (p, d, L, rad, depth) => {
    const q = p.clone().addScaledVector(d, L); const mid = p.clone().lerp(q, .5).add(V(r.range(-1, 1), r.range(-.3, .3), r.range(-1, 1)).multiplyScalar(L * .09));
    b.limb(p, mid, rad, rad * .86, o.lod ? 3 : depth > 2 ? 7 : 4, sway(p.y), sway(mid.y)); b.limb(mid, q, rad * .86, rad * .68, o.lod ? 3 : depth > 2 ? 7 : 4, sway(mid.y), sway(q.y));
    if (depth === 0) { tips.push(q); return; }
    const n = depth > 2 ? r.int(2, 3) : r.int(2, 3), a0 = r() * 6.283;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + r.range(-.5, .5), out = r.range(.45, .95) * (depth > 2 ? .8 : 1); const e = d.clone().multiplyScalar(.75).add(V(Math.cos(a) * out, r.range(.05, .5) * (1.25 - flat), Math.sin(a) * out)).normalize(); grow(q, e, L * r.range(.58, .84), rad * r.range(.52, .7), depth - 1); }
    if (depth === 1) tips.push(q);
  };
  grow(V(0, -.3, 0), V(r.range(-.16, .16), 1, r.range(-.16, .16)).normalize(), H * (o.fork ?? .26), H * .019, o.depth ?? (o.lod ? 3 : 4));
  let top = 0, wide = 0; for (const t of tips) { top = Math.max(top, t.y); wide = Math.max(wide, Math.hypot(t.x, t.z)); }
  for (const t of tips) {
    const n = o.lod ? 3 : (o.cards ?? 7) * 2, size = H * (o.leaf ?? .042) * (o.lod ? 1.25 : .62), fan = H * (o.leaf ?? .042) * 1.35;
    for (let i = 0; i < n; i++) {
      const p = t.clone().add(V(r.range(-1, 1), r.range(-.5, .8), r.range(-1, 1)).multiplyScalar(fan)), nn = V(p.x - C.x, (p.y - C.y) * 1.2 + H * .16, p.z - C.z).normalize().add(V(r.range(-.6, .6), r.range(-.2, .6), r.range(-.6, .6))).normalize();
      const a = V(r.range(-1, 1), r.range(-.4, .4), r.range(-1, 1)).cross(nn).normalize(), u = nn.clone().cross(a), hh = clamp((p.y / top - .45) * 1.8, 0, 1), k = (.5 + .55 * hh) * r.range(.75, 1.2), s = size * r.range(.6, 1.1);
      b.card(CELL[cells[i % cells.length]], p, a.multiplyScalar(s), u.multiplyScalar(s * .85), q => V(q.x - C.x, (q.y - C.y) + H * .2, q.z - C.z).normalize(), [k, k, k * .95], sway(p.y), 1);
    }
  }
  return b.build();
}

/** Small standing or walking figures for the middle distance; the crowd system supplies people close by. */
export function figure(kind) {
  const P = [], N = [], C = [], I = [], skin = [.30, .17, .10], hair = [.02, .015, .012];
  const limb = (a, b, r0, r1, col, n = 6, sq = 1) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize(), u = new THREE.Vector3(1, 0, 0).addScaledVector(d, -d.x).normalize(), w = d.clone().cross(u), k = P.length / 3; for (let i = 0; i <= n; i++) { const t = i / n * 6.2832, c = Math.cos(t), s = Math.sin(t); for (const [e, r] of [[a, r0], [b, r1]]) { P.push(e[0] + (u.x * c + w.x * s * sq) * r, e[1] + (u.y * c + w.y * s * sq) * r, e[2] + (u.z * c + w.z * s * sq) * r); N.push(u.x * c + w.x * s, u.y * c + w.y * s, u.z * c + w.z * s); C.push(...col); } } for (let i = 0; i < n; i++) { const q = k + i * 2; I.push(q, q + 1, q + 3, q, q + 3, q + 2); } };
  const ball = (x, y, z, r, col, sy = 1) => { const g = new THREE.SphereGeometry(r, 7, 5), k = P.length / 3, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i) + x, p.getY(i) * sy + y, p.getZ(i) + z); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...col); } for (const i of g.index.array) I.push(i + k); };
  const looks = [ // top, trousers, robe?, stride
    [[.62, .62, .60], [.62, .62, .60], 1, 0], [[.02, .02, .025], [.02, .02, .025], 1, 0], [[.03, .17, .17], [.03, .035, .05], 0, .16], [[.35, .33, .30], [.05, .05, .07], 0, 0], [[.07, .08, .11], [.12, .10, .08], 0, .2], [[.26, .06, .07], [.03, .03, .04], 0, 0], [[.10, .22, .30], [.20, .18, .15], 0, .12]];
  const [top, low, robe, st] = looks[kind % looks.length], female = kind % 2;
  if (robe) { limb([0, .04, 0], [0, 1.05, 0], .24, .17, low, 8, .8); limb([0, 1.05, 0], [0, 1.45, 0], .17, .19, top, 8, .65); ball(0, 1.45, 0, .19, top, .4); ball(0, 1.62, -.015, .125, kind ? [.02, .02, .025] : [.6, .58, .55], 1.15); ball(0, 1.62, .035, .1, skin, 1.1); }
  else { limb([.09, .02, st], [.08, .9, 0], .055, .085, low); limb([-.09, .02, -st], [-.08, .9, 0], .055, .085, low); limb([0, .86, 0], [0, 1.42, 0], .15, female ? .15 : .19, top, 8, .6); ball(0, 1.42, 0, female ? .15 : .19, top, .4); ball(0, 1.62, .01, .1, skin, 1.2); ball(0, 1.66, -.02, .108, hair, 1.05); if (female) limb([0, 1.62, -.06], [0, 1.4, -.09], .08, .06, hair, 5); }
  for (const e of [-1, 1]) limb([e * .2, 1.4, 0], [e * .25, .9, (kind % 3 - 1) * .1 * e], .05, .035, top, 5);
  for (const e of [-1, 1]) ball(e * .25, .87, (kind % 3 - 1) * .1 * e, .04, skin);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.userData.shared = true; return g;
}
export { bayOf };
