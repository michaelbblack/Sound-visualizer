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

/*
 * Plan of the public ground at T. The meadow and its promenade run along z > edgeAt(s); a prow-shaped
 * plaza reaches out over the void, almost filled by a sunken pool whose northern lip is a weir.
 */
const EDGE_PTS = [[-210, 26], [-64, 26], [-60, 22], [124, 22], [128, 26], [210, 26]];
export function edgeAt(s) { for (let i = 1; i < EDGE_PTS.length; i++) if (s <= EDGE_PTS[i][0]) { const [a, b] = EDGE_PTS[i - 1], [c, d] = EDGE_PTS[i]; return mix(b, d, (s - a) / (c - a)); } return 26; }
export const STAIR = { s0: 158, s1: 206, z0: 66, z1: 74 };          // hole for the grand stair from level 3
export const PROW = [[-60, 22], [-44, 4], [-6, -8], [60, -13.2], [88, -14], [106, -15], [120, -6], [124, 22]];
export const POOL = [[101, -8.5], [112, -1], [108, 13], [90, 21.8], [62, 21.8], [20, 13.5], [-18, 10], [-31, 5], [0, -3.2], [60, -13], [88, -13.8]];
export const WATER = T - .45;                             // pool surface
export const WEIRS = [[63, 73], [75.2, 81.6], [83.2, 85.6]]; // where the pool runs over the northern lip
export const SLAB = { s0: 60, s1: 92, z0: 22.4, z1: 27.6 };   // stone slab across the stream
export const inside = (poly, s, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((b > z) !== (e > z) && s < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
export const lipZ = s => { for (let i = 1; i < PROW.length; i++) if (s <= PROW[i][0]) { const [a, b] = PROW[i - 1], [c, d] = PROW[i]; return mix(b, d, (s - a) / (c - a)); } return -6; };

// Water course: [s, z, level, half width]. Two rock steps between the plunge pool and the plaza.
const STREAM = [[93, 50.5, 322.1, 3.6], [88, 47.4, 322.06, 5.6], [83, 42.6, 322, 8.2], [80.2, 39.4, 321.95, 8.8], [79.4, 38.2, 321.8, 8.8], [79.1, 37.5, 319.3, 8.4], [78.2, 35.6, 319.2, 7.6], [77.5, 33.9, 319.1, 7.8], [77.2, 33.2, 318.95, 7.8], [77, 32.6, 315.6, 7.6], [76.4, 30, 315.36, 7.4], [75.6, 25, 315.32, 8.2], [75, 21.8, 315.3, 9.5]];
const samples = []; for (let i = 1; i < STREAM.length; i++) { const a = STREAM[i - 1], b = STREAM[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .8)); for (let k = i > 1 ? 1 : 0; k <= n; k++) samples.push(a.map((v, q) => mix(v, b[q], k / n))); }
function streamNear(s, z) { if (s < 52 || s > 112 || z > 66) return null; let best = null, bd = 1e9; for (const p of samples) { const d = (p[0] - s) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; best = p; } } return { d: Math.sqrt(bd), p: best }; }
/** Where the veils leave the long bar, and where they land. [s, z, top, width] */
export const VEILS = [[82.4, 46.0, 360.6, 8.2], [75.2, 41.2, 360.0, 3.4], [90.2, 51.3, 361.2, 2.4]];
export const VEIL_DIR = [.832, .555], VEIL_OUT = [.555, -.832];

const hill = (s, z, a, b, w, d, h) => Math.exp(-(((s - a) / w) ** 2) - ((z - b) / d) ** 2) * h;
const pathZ = s => 50 + 7 * Math.sin(s * .04) + 3 * Math.sin(s * .11 + 1);
/** Ground height, plus surface weights when out is given: paved, wet, bare, dryness */
export function ground(s, z, out) {
  const e = edgeAt(s), a = z - e, inner = 9.5 + 1.6 * Math.sin(s * .05) * smooth(130, 110, Math.abs(s)), up = smooth(inner, inner + 24, a);
  const n = fbm(s * .035 + 3, z * .045), n2 = fbm(s * .16, z * .16 + 7), n3 = noise(s * .6 + 9, z * .6 + 4);
  let h = T + up * (1.6 + 5.2 * n) + smooth(inner, inner + 6, a) * (hill(s, z, 100, 60, 15, 12, 5.4) + hill(s, z, 60, 56, 13, 13, 5) + hill(s, z, 78, 62, 20, 12, 5) + hill(s, z, 32, 76, 22, 13, 5));
  h += up * (n2 - .5) * .7 + 7.5 * smooth(50, 96, z) * (.6 + .8 * noise(s * .021 + 4, 2.5));
  const st = streamNear(s, z); let wet = 0, rocky = 0;
  if (st && st.d < 20) { const [, , L, w] = st.p, near = 1 - smooth(w + 1.5, w + 8, st.d);
    // bedrock breaks through round the water in broken ledges
    rocky = near * smooth(29.5, 33, z); const q = 1.25, t = (h + n2 * 1.6 + n3 * .5) / q, i = Math.floor(t); h = mix(h, (i + smooth(.35, .85, t - i)) * q - .5 + n3 * .35, rocky * .85);
    if (z > 29) h = mix(Math.max(L + .3 + .7 * n2, Math.min(h, L + 2.2)), h, smooth(w + .5, w + 8, st.d));
    h = mix(L - .7 - .4 * n3, h, smooth(w - 1.4, w + .4, st.d)); wet = 1 - smooth(w - .5, w + 2.6, st.d); }
  // the lift cores rise through the terrace: keep the ground beside them level
  for (const c of [-140, 0, 140]) { const d = Math.max(Math.abs(s - c) - 11, 36 - z, z - 64, 0); if (d < 8) h = mix(Math.min(h, T + .6), h, smooth(0, 8, d)); }
  { const S = STAIR, d = Math.max(S.s0 - s, s - S.s1, S.z0 - z, z - S.z1); if (d < 6) h = mix(T, h, smooth(1, 6, d)); }
  if (out) {
    const path = Math.abs(z - pathZ(s)) + (rocky > .1 ? 9 : 0);
    out[0] = (1 - smooth(inner - 1, inner + .6, a)) * (1 - wet) * (1 - smooth(T + .15, T + .5, h)); out[1] = wet; out[2] = Math.max(rocky * .8, .9 * (1 - smooth(1, 2.4, path)), .5 * (1 - smooth(inner, inner + 2, a))); out[3] = .62 + .4 * smooth(40, 66, z) + .5 * (n - .5) - .35 * smooth(16, 3, st ? Math.max(0, st.d - st.p[3]) : 99);
  }
  return h;
}

/** Heights and surface weights on a 1 m grid, for shaders that plant or wet things by position. */
export const FIELD = { s0: -210, z0: 14, w: 421, h: 85 };
export function fieldTexture() {
  const { s0, z0, w, h } = FIELD, d = new Float32Array(w * h * 4), f = [0, 0, 0, 0];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const s = s0 + i, z = z0 + j, k = (j * w + i) * 4, on = z >= edgeAt(s) && z < 97; const y = on ? ground(s, z, f) : 0; const x = Math.abs(s - Math.round(s / 140) * 140);
    const open = on && !(x < 12 && z < 65) && !(s > STAIR.s0 - 1 && s < STAIR.s1 + 1 && z > STAIR.z0 - 1 && z < STAIR.z1 + 1) ? (1 - f[0]) * (1 - f[1]) * (1 - .8 * f[2]) : 0;
    d[k] = y; d[k + 1] = open; d[k + 2] = f[1]; d[k + 3] = f[3]; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}

export const floorPath = s => -9 * Math.sin(s * .031 + .6) - 3.5 * Math.sin(s * .083);
export const FLOOR_POOL = { s: 75, z: -17, rs: 17, rz: 9 };
/** Terrain and running water as meshes in the kit's 'land' and 'water' buffers */
export function landMeshes(K, lod) {
  const step = [1.1, 2.5, 7, 14][lod], fx = [0, 0, 0, 0];
  for (const bay of [40, 41, 42]) {
    const c = (bay - BAY0) * 140, nu = Math.round(140 / step), nv = Math.round(74 / step), B = K.buf('land', bay), P = [], k0 = B.p.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = c - 70 + 140 * i / nu, e = edgeAt(s), z = e + (97.2 - e) * j / nv, h = ground(s, z, fx); P.push([s, h, z]); B.p.push(s - c, h, z); B.c.push(1, 1, 1); B.u.push(s, z); B.f.push(...fx); }
    const W = nv + 1, at = (i, j) => P[clamp(i, 0, nu) * W + clamp(j, 0, nv)];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = P[i * W + j][0], z = P[i * W + j][2], q = .5, nx = ground(s - q, z) - ground(s + q, z), nz = ground(s, Math.max(z - q, edgeAt(s))) - ground(s, z + q), l = Math.hypot(nx, 2 * q, nz); B.n.push(nx / l, 2 * q / l, nz / l); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j + 1), ms = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2; if (ms > STAIR.s0 && ms < STAIR.s1 && mz > STAIR.z0 && mz < STAIR.z1) continue; const k = k0 + i * W + j; B.i.push(k, k + 1, k + W + 1, k, k + W + 1, k + W); }
  }
  // forest floor: earth and grass between the paved sides
  const FP = FLOOR_POOL;
  { const st = [4, 8, 20, 70][lod], f = [0, 0, 0, 0]; for (const bay of [40, 41, 42]) { const c = (bay - BAY0) * 140, B = K.buf('land', bay), k0 = B.p.length / 3, nu = Math.round(140 / st), nv = Math.max(2, Math.round(66 / st));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = c - 70 + 140 * i / nu, z = -33 + 66 * j / nv, e = Math.abs(z) > 32.5 ? 0 : 1, w = 1 - smooth(.9, 1.25, Math.hypot((s - FP.s) / FP.rs, (z - FP.z) / FP.rz)), p = (1 - smooth(1.6, 4.4, Math.abs(z - floorPath(s)))) * (1 - w); f[0] = p; f[1] = w * .9; f[2] = .35 * noise(s * .1 + 60, z * .1 + 60) + .1; f[3] = -.15; B.p.push(s - c, .02 + e * .25 * (1 - p) * (1 - w) * noise(s * .2 + 90, z * .2 + 90) - w * .02, z); B.n.push(0, 1, 0); B.c.push(1, 1, 1); B.u.push(s, z); B.f.push(...f); }
    const W = nv + 1; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = k0 + i * W + j; B.i.push(k, k + 1, k + W + 1, k, k + W + 1, k + W); } }
    if (lod < 3) { const B = K.buf('water', 42), k0 = B.p.length / 3; for (let q = 0; q <= 3; q++) for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.2832, k = q / 3, s = FP.s + Math.cos(a) * FP.rs * k, z = FP.z + Math.sin(a) * FP.rz * k; B.p.push(s - 140, .2, z); B.n.push(0, 1, 0); B.c.push(1, 1, 1); B.u.push(0, 0); B.f.push(1, .75 * Math.exp(-(((z + 13.6) / 3) ** 2)) * (s < 87 && s > 64 ? 1 : 0), .5, .7); }
      for (let q = 0; q < 3; q++) for (let i = 0; i < 24; i++) { const k = k0 + q * 25 + i; B.i.push(k, k + 26, k + 25, k, k + 1, k + 26); } } }
  if (lod > 2) return;
  // The course as one sheet. aUv = metres across, seconds travelled; it bends over an uneven lip at each step.
  const B = K.buf('water', 42), c = 140, k0 = B.p.length / 3, N = lod ? 8 : 22, rows = []; let time = 0;
  for (let i = 1; i < STREAM.length; i++) { const a = STREAM[i - 1], b = STREAM[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), drop = a[2] - b[2], n = Math.max(1, Math.ceil((drop > 1 ? 7 : l / .7) / (lod ? 2 : 1))); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const t = k / n, p = a.map((v, q) => mix(v, b[q], t)); if (drop > 1) p[2] = a[2] - drop * t ** 1.7; time += (drop > 1 ? .11 : l / n / (l > 4 ? .8 : 1.7)); rows.push({ p, time, fall: drop > 1 ? .75 + .25 * t : 0 }); } }
  rows.forEach((R, i) => { const a = rows[Math.max(0, i - 2)].p, b = rows[Math.min(rows.length - 1, i + 2)].p, tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, p = R.p, slope = clamp((a[2] - b[2]) / l, 0, 2.5); let foam = R.fall; for (const k of [1, 2, 3, 4, 5]) if (rows[i - k]?.fall) foam = Math.max(foam, .8 - k * .13);
    for (let j = 0; j <= N; j++) { const q = (j / N * 2 - 1) * (p[3] + .5), lip = (noise(j * .7 + 3, Math.floor(i / 9) * 5 + 2) - .5) * 1.7 * (i > 6 && p[2] > WATER + .2 ? 1 : 0), s = p[0] - tz / l * q + tx / l * lip, z = p[1] + tx / l * q + tz / l * lip; let y = p[2]; if (p[2] < T - .5) y = WATER + (p[2] - 315.3) * .5; let f = foam; if (p[2] > 321.9) for (const v of VEILS) f = Math.max(f, 1.1 * Math.exp(-((Math.hypot(s - v[0] - 1.6, z - v[1] + 2.4) / (v[3] * .55 + 1)) ** 2)));
      B.p.push(s - c, y, z); B.n.push(tx / l * slope, 1, tz / l * slope); B.u.push(q, R.time); B.c.push(1, 1, 1); B.f.push(0, f, .35 + slope * .5, .35 + .3 * (1 - Math.abs(q) / p[3])); } });
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < N; j++) { const k = k0 + i * (N + 1) + j; B.i.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
}

/** One falling sheet from (s, y, z), width w along (ax, az), thrown towards (ox, oz). Attributes: uv = across, metres fallen */
function sheet(out, bay, s, y, z, drop, w, [ax, az], [ox, oz], v, seed, density, seg, soft = 1) {
  const c = (bay - BAY0) * 140, p = [], u = [], f = [], idx = [], n = w > 5 ? 6 : 3;
  for (let j = 0; j <= seg; j++) { const d = drop * (j / seg) ** 1.5, t = Math.sqrt(d / 4.9), off = v * Math.min(t, 1.8);
    for (let i = 0; i <= n; i++) { const q = (i / n - .5) * w * (1 + d * .003), o = off + .25 * (noise(i * .9 + seed, seed) - .5) * w * .3; p.push(s - c + ax * q + ox * o, y - d, z + az * q + oz * o); u.push(i / n, d); f.push(w, seed, density, drop * soft); } }
  for (let j = 0; j < seg; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; idx.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); }
  (out[bay] ??= []).push({ p, u, f, idx });
}
export function fallMeshes(lod) {
  const by = {}, L = lod > 1 ? 1 : lod ? 2 : 3;
  VEILS.forEach(([s, z, y, w], i) => { for (let k = 0; k < L; k++) sheet(by, 42, s, y, z, y - (i ? 321.6 : 322), w * (1 + k * .12), VEIL_DIR, VEIL_OUT, 1.1 + k * .55, i * 7 + k * 3 + 1, [.95, .62, .4][k], 18); });
  if (lod < 2) { // loose strands in front of the rock steps
    const r = rng(6, 60); for (const [cs, cz, y, d, w] of [[79.2, 37.7, 321.85, 2.7, 8], [77, 32.9, 319, 3.5, 7.4]]) for (let i = 0; i < (lod ? 5 : 11); i++) { const t = r.range(-1, 1); sheet(by, 42, cs + t * w * .95, y + r.range(-.2, .12), cz + t * w * -.32 + r.range(-.2, .5), d * r.range(.85, 1.05), r.range(1, 3.4), [.95, -.3], [-.3, -.95], r.range(.8, 1.7), i * 3 + 20 + cz, r.range(.5, .9), 6); }
  }
  // over the weir and three hundred metres down, thinning to rain
  WEIRS.forEach(([a, b], i) => { const m = (a + b) / 2, z = lipZ(m) - .1, w = b - a, dz = (lipZ(b) - lipZ(a)) / w; for (let k = 0; k < Math.min(L, 2); k++) sheet(by, 41 + (m > 70 ? 1 : 0), m, WATER + .04, z, WATER - 1, w * (1 - k * .1), [1, dz], [0, -1], .8 + k * .7, i * 5 + k * 3 + 40, [.95, .6][k], 30); });
  const out = {}; for (const b in by) { const g = new THREE.BufferGeometry(), P = [], U = [], F = [], I = []; for (const q of by[b]) { const k = P.length / 3; for (const v of q.p) P.push(v); for (const v of q.u) U.push(v); for (const v of q.f) F.push(v); for (const i of q.idx) I.push(i + k); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); out[b] = g; }
  return out;
}

/* ---------- things that stand on it ---------- */
/** Fractured block: a rough ball cut by many planes, then notched along its bedding. Facets stay crisp. */
export function rockGeometry(seed, detail) {
  const r = rng(seed, 61), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, d = new THREE.Vector3(), tiltA = r.range(-.35, .35), tiltB = r.range(-.35, .35);
  const cut = Array.from({ length: 13 }, (_, i) => i < 2 ? new THREE.Vector3(tiltA, 1, tiltB).multiplyScalar(i ? -1 : 1).normalize() : new THREE.Vector3(r.range(-1, 1), r.range(-.35, .5), r.range(-1, 1)).normalize()), lim = cut.map((_, i) => i < 2 ? r.range(.5, .68) : r.range(.62, .9));
  for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); let m = 1; cut.forEach((c, k) => { const q = d.dot(c); if (q > lim[k]) m = Math.min(m, lim[k] / q); });
    const bed = (d.y * m + tiltA * d.x + tiltB * d.z) * 4.2 + seed + .5 * noise(d.x * 3 + 9, d.z * 3 + 9), f = bed - Math.floor(bed), ledge = .09 * (noise(Math.floor(bed) * 3.1, 2.2) - .3) - .10 * Math.exp(-(((f - .5) / .16) ** 2)) * (1 - Math.abs(d.y));
    m *= 1 + ledge + .10 * (fbm(d.x * 2.6 + seed * 9 + 20, d.y * 3 + d.z * 2.6 + 20) - .5) + .035 * noise(d.x * 11 + 40, d.y * 13 + d.z * 11 + 40); p.setXYZ(i, d.x * m, d.y * m, d.z * m); }
  // normals: averaged only between faces that nearly agree, so cracks and edges read as edges
  g.computeVertexNormals(); const n = g.attributes.normal, map = new Map(), src = n.array.slice(), key = i => Math.round(p.getX(i) * 300) + ',' + Math.round(p.getY(i) * 300) + ',' + Math.round(p.getZ(i) * 300);
  for (let i = 0; i < p.count; i++) { const k = key(i); (map.get(k) || map.set(k, []).get(k)).push(i); }
  for (let i = 0; i < p.count; i++) { const a = [0, 0, 0]; for (const j of map.get(key(i))) if (src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2] > .86) for (let q = 0; q < 3; q++) a[q] += src[j * 3 + q]; const l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  g.deleteAttribute('uv'); g.userData.shared = true; return g;
}

/**
 * Airy dry-country tree: limbs fork down to twigs and each twig carries a few small sprays, so sky shows
 * through the crown. o: { flat 0..1, fork, stems, depth, cards per tip, leaf (spray half-size, m), droop, cells, lod }
 */
export function savannaTree(plants, CELL, seed, H, o = {}) {
  const r = rng(seed, 733), b = plants.builder(), V = (x, y, z) => new THREE.Vector3(x, y, z), flat = o.flat ?? .5, cells = o.cells || ['olive', 'olive', 'acacia'], tips = [], D = o.depth ?? (o.lod ? 3 : 5), droop = o.droop ?? 0;
  const sway = y => .35 * (Math.max(0, y) / H) ** 2;
  const grow = (p, d, L, rad, depth) => {
    const bend = V(r.range(-1, 1), r.range(-.4, .3), r.range(-1, 1)).multiplyScalar(L * .13), q = p.clone().addScaledVector(d, L), mid = p.clone().lerp(q, .5).add(bend), sides = o.lod ? 3 : depth > 3 ? 7 : depth > 1 ? 4 : 3;
    b.limb(p, mid, rad, rad * .84, sides, sway(p.y), sway(mid.y)); b.limb(mid, q, rad * .84, rad * .66, sides, sway(mid.y), sway(q.y));
    if (depth <= 1) { tips.push(q); if (depth === 1) tips.push(mid); } if (depth === 0) return;
    const n = depth === D && o.stems ? o.stems : r.chance(.35) ? 3 : 2, a0 = r() * 6.283;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + r.range(-.6, .6), out = r.range(.4, .95) * (depth > D - 1 ? .75 : 1);
      const e = d.clone().multiplyScalar(.8).add(V(Math.cos(a) * out, (r.range(0, .55) * (1.2 - flat) - droop * (D - depth) * .12) , Math.sin(a) * out)); if (depth < D - 1) e.y *= 1 - .55 * flat; grow(q, e.normalize(), L * r.range(.6, .86), rad * r.range(.5, .68), depth - 1); }
  };
  grow(V(0, -.3, 0), V(r.range(-.18, .18), 1, r.range(-.18, .18)).normalize(), H * (o.fork ?? .24), H * .021, D);
  let top = 0, low = 1e9; const C = V(0, 0, 0); for (const t of tips) { top = Math.max(top, t.y); low = Math.min(low, t.y); C.add(t); } C.multiplyScalar(1 / tips.length);
  const wide = Math.max(...tips.map(t => Math.hypot(t.x - C.x, t.z - C.z)));
  for (const t of tips) {
    const n = o.cards ?? (o.lod ? 2 : 5), size = o.leaf ?? .3;
    for (let i = 0; i < n; i++) {
      const p = t.clone().add(V(r.range(-1, 1), r.range(-.7, .7), r.range(-1, 1)).multiplyScalar(size * 2.1)); if (droop) p.y -= r() * droop * size * 3;
      const rel = V((p.x - C.x) / wide, (p.y - C.y) / Math.max(1, top - low) * 1.6, (p.z - C.z) / wide), nn = rel.clone().add(V(r.range(-.7, .7), r.range(.1, .9), r.range(-.7, .7))).normalize();
      const a = V(r.range(-1, 1), r.range(-.5, .5), r.range(-1, 1)).cross(nn).normalize(), u = nn.clone().cross(a), deep = clamp(rel.length(), 0, 1), k = (.30 + .42 * deep + .46 * clamp(rel.y + .35, 0, 1)) * r.range(.7, 1.25), s = size * r.range(.65, 1.2);
      b.card(CELL[cells[r.int(0, cells.length - 1)]], p, a.multiplyScalar(s), u.multiplyScalar(s * (droop ? 1.3 : .85)), q => V(q.x - C.x, (q.y - C.y) + wide * .5, q.z - C.z).normalize(), [k, k, k * .95], sway(p.y), 1);
    }
  }
  return b.build();
}

/** A clump of dry grass: thin curved blades, unit height, for the shader that spreads it round the visitor. */
export function grassClump(seed, blades, seg, width) {
  const r = rng(seed, 19), P = [], N = [], U = [], I = [];
  for (let i = 0; i < blades; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * .24, x = Math.cos(a) * d, z = Math.sin(a) * d, h = r.range(.45, 1), lean = r.range(.1, .5) * h, la = a + r.range(-.9, .9), fa = r() * 6.283, w = width * r.range(.6, 1.2), k = P.length / 3, tone = r();
    for (let j = 0; j <= seg; j++) { const t = j / seg, cx = x + Math.cos(la) * lean * t * t, cz = z + Math.sin(la) * lean * t * t, y = h * t * (1 - .15 * t), ww = w * (1 - t * .92); for (const e of [-1, 1]) { P.push(cx + Math.cos(fa) * ww * e, y, cz + Math.sin(fa) * ww * e); N.push(Math.cos(la) * .3, 1, Math.sin(la) * .3); U.push(tone, t); } }
    for (let j = 0; j < seg; j++) { const q = k + j * 2; I.push(q, q + 1, q + 3, q, q + 3, q + 2); } }
  return { P, N, U, I };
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
