// Water district, ground plan: contour terraces, half-moon plaza, basins, water parasols,
// falls, trees and visitors. s = X - 5740, the public ground is at y = 316 (16 m above the
// level 3 boulevard, so shuttles and lift lobbies stay clear underneath).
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
 * Everything in plan is a function of s, so floors, walls, planting and walking all ask the same questions:
 * edgeAt  canyon edge of the promenade        lipZ     outer edge of the half-moon plaza over the void
 * poolOut, poolIn  the two banks of the pool  contour  front edge of terrace k (0..11), each RISE higher
 * gallery front edge of storey n of the inhabited wall that closes the hall
 */
const EDGE_PTS = [[-210, 26], [-64, 26], [-60, 22], [124, 22], [128, 26], [210, 26]];
export function edgeAt(s) { for (let i = 1; i < EDGE_PTS.length; i++) if (s <= EDGE_PTS[i][0]) { const [a, b] = EDGE_PTS[i - 1], [c, d] = EDGE_PTS[i]; return mix(b, d, (s - a) / (c - a)); } return 26; }
export const MOON = [-60, 124], POOL = [-22, 102], CANAL = [66, 82];
export const lipZ = s => 22 - 36 * Math.sin(Math.PI * clamp((s + 60) / 184, 0, 1) ** 2.08) ** .75;
export const WATER = T - .45;                             // pool surface
export const WEIRS = [[65.5, 73], [74.2, 80.6], [81.8, 84.6]]; // where the pool runs over the lip
const poolEnd = s => Math.min(1, 1.45 * Math.sqrt(Math.max(0, 1 - ((s - 40) / 62) ** 2))), bank = s => .35 + 4.6 * (1 - smooth(52, 64, s) * (1 - smooth(85.5, 96, s)));
const poolMid = s => (lipZ(s) + bank(s) + 18) / 2;
export const poolOut = s => mix(poolMid(s), lipZ(s) + bank(s), poolEnd(s)), poolIn = s => mix(poolMid(s), 18, poolEnd(s));
export const STAIR = { s0: 158, s1: 206, z0: 46, z1: 54 };          // hole for the grand stair from level 3
export const SLAB = { s0: 65.4, s1: 82.6, z0: 25, z1: 30.4 };       // stone slab across the canal

export const TIERS = 12, RISE = .5, PATH = 5, WET = 9;
const CUM = [1.3, .7, 1.5, .7, 1.0, 1.7, .6, 1.4, .7, 1.4, .6].reduce((a, w) => (a.push(a[a.length - 1] + w / 11.6), a), [0]);
/** Front edge of terrace k + 1. The lines bend back round the falls and round the stair court, like contours round a spring. */
export function contour(k, s) {
  const front = 35.5 + 1.6 * Math.sin(s * .05) + 9 * Math.exp(-(((s - 75) / 17) ** 2)) + 6 * Math.exp(-(((s + 96) / 26) ** 2)) + 21 * smooth(142, 160, s), back = 72.5 + 2 * Math.sin(s * .033 + 1);
  return front + (back - front) * (CUM[k] + .028 * Math.sin(s * .045 + k * 1.1) * Math.sin(Math.PI * k / 11)); }
export const tierAt = (s, z) => { let k = 0; while (k < TIERS && contour(k, s) < z) k++; return k; };
/** Basin of terrace k: the run of s where it holds water */
export const basin = k => [75 + .5 * k - (8.5 + 1.75 * k), 75 + .5 * k + 8.5 + 1.75 * k];
export const AISLES = [-178, -62, 22, 124]; const THEATRE = 150;
/** What terrace k is at s: water, paved or planted */
export const kindAt = (k, s) => k >= 1 && k <= WET && s > basin(k)[0] && s < basin(k)[1] ? 'water' : k === 0 || k === PATH || k === TIERS || s > THEATRE || AISLES.some(a => Math.abs(s - a) < 1.6) ? 'paved' : 'plant';

export const STOREY = 4.4, STOREYS = 14, SLOTS = [[-118, -98], [-40, -24], [26, 42], [106, 122], [186, 200]];   // tall gaps where daylight comes through the outer wall
export function gallery(n, s) {
  let z = 86 - .95 * n + 4.5 * Math.sin(s * .034 + n * .17) + 2.6 * Math.sin(s * .081 - n * .11), d = 99; for (const [a, b] of SLOTS) d = Math.min(d, s < a ? a - s : s > b ? s - b : 0);
  if (d < 8) z = mix(z, 98.5, 1 - Math.sqrt(1 - ((8 - d) / 8) ** 2)); return Math.max(z, 63.5); }

/**
 * Water parasols: [s, z, rim height, radius, kind]. 'water' is a dish that fills and pours, 'garden' carries
 * soil and trees, 'rib' is an open frame that only makes shade. They stand clear of the lift fronts at s = -140, 0, 140.
 */
export const DISHES = [[98, 50, 370, 15, 'water'], [74, 33, 358, 19, 'water'], [44, 12, 346, 19, 'water'], [31, 47, 365, 13, 'garden'], [108, 21, 334, 13, 'rib'], [-31, 27, 343, 16, 'rib'], [-60, 47, 362, 15, 'garden'], [-97, 30, 352, 17, 'rib'], [-170, 24, 341, 17, 'rib'], [-186, 52, 364, 14, 'garden'], [171, 33, 348, 15, 'rib'], [193, 54, 366, 13, 'garden']];
const [DA, DB, DC] = DISHES, toward = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** Pours: [dish, direction, half angle, level it lands on, land s, land z]. */
const pour = (d, a, w, y) => ({ d, a, w, y, s: d[0] + Math.cos(a) * (d[3] + 2.2), z: d[1] + Math.sin(a) * (d[3] + 2.2) });
export const POURS = [pour(DA, toward(DA, DB), .30, DB[2] - .3), pour(DB, toward(DB, DC), .22, DC[2] - .3), pour(DB, 1.30, .23, T + 1.5), pour(DB, 1.72, .07, T + 1.5), pour(DB, .86, .05, T + 1), pour(DC, -.30, .20, WATER), pour(DC, .06, .06, WATER), pour(DC, -.62, .045, WATER)];
/** Runs of s along the pool's outer bank with a planted trough and a bench */
export const BANKS = [[-15, -3], [2, 14], [20, 30], [35, 45], [89, 97]];
export const splash = (s, z) => { let f = 0; for (const p of POURS) if (p.y < 330) f = Math.max(f, 1.15 * Math.exp(-(((s - p.s) ** 2 + (z - p.z) ** 2) / (6 + 170 * p.w * p.w * 4)))); return f; };

/** Height of the walking surface at (s, z), or null where there is none */
export function floorAt(s, z) {
  if (s < -210 || s > 210 || z > 96.6) return null;
  if (z < edgeAt(s)) { if (s < MOON[0] || s > MOON[1] || z < lipZ(s)) return null; return s > POOL[0] && s < POOL[1] && z > poolOut(s) && z < poolIn(s) || s > CANAL[0] && s < CANAL[1] && z > 17 ? WATER - .09 : T; }
  if (s > STAIR.s0 && s < STAIR.s1 && z > STAIR.z0 && z < STAIR.z1) return null; const k = tierAt(s, z);
  if (!k && s > CANAL[0] && s < CANAL[1]) return WATER - .09; return T + RISE * k - (kindAt(k, s) === 'water' ? .13 : 0);
}
export const ground = (s, z) => floorAt(s, z) ?? T;

/** Half-metre map for shaders that plant or wet things by position: height, open to grass, wet, dryness. */
/** Metres behind the front edge of a planted step (99 elsewhere), on the same grid as fieldTexture */
export function edgeTexture() {
  const { s0, z0, w, h } = FIELD, d = new Float32Array(w * h).fill(99), c = new Float32Array(TIERS);
  for (let i = 0; i < w; i++) { const s = s0 + i / 2, x = Math.abs(s - Math.round(s / 140) * 140); for (let k = 0; k < TIERS; k++) c[k] = contour(k, s);
    for (let j = 0; j < h; j++) { const z = z0 + j / 2; let k = 0; while (k < TIERS && c[k] < z) k++; if (k && k < TIERS && kindAt(k, s) === 'plant' && !(x < 11 && z > 42 && z < 65)) d[j * w + i] = z - c[k - 1]; } }
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
export const FIELD = { s0: -210, z0: 14, w: 841, h: 168, k: 2 };
export function fieldTexture() {
  const { s0, z0, w, h } = FIELD, d = new Float32Array(w * h * 4), c = new Float32Array(TIERS);
  for (let i = 0; i < w; i++) { const s = s0 + i / 2, x = Math.abs(s - Math.round(s / 140) * 140); for (let k = 0; k < TIERS; k++) c[k] = contour(k, s);
    for (let j = 0; j < h; j++) { const z = z0 + j / 2, q = (j * w + i) * 4; let k = 0; while (k < TIERS && c[k] < z) k++; const kind = kindAt(k, s), a = k ? z - c[k - 1] : 9, b = k < TIERS ? c[k] - z : 9;
      let near = 99; if (k <= WET && k) { const [p, r] = basin(k); near = Math.max(p - s, s - r, 0); }
      d[q] = T + RISE * k; d[q + 1] = kind === 'plant' && a > .35 && b > .05 && !(x < 11 && z > 42 && z < 65) ? 1 : 0; d[q + 2] = k ? smooth(3, .3, near) : 0; d[q + 3] = .30 + .035 * k + .55 * (noise(s * .05 + 3, z * .09) - .3) - .4 * smooth(9, 0, near); } }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}

/** One low mound of leaves, unit size, for the shader that spreads it round the visitor. uv = tone, height; tones above .8 are flowers */
export function moundGeometry(seed, leaves) {
  const r = rng(seed, 23), P = [], N = [], U = [], I = [], V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < leaves; i++) { const a = i * 2.39996 + r.range(-.4, .4), h = Math.sqrt((i + .4) / leaves), q = Math.sqrt(1 - h * h * .92), k = r.range(.72, 1.06), out = V(Math.cos(a) * q, h * .8 + .1, Math.sin(a) * q).normalize(), p = V(Math.cos(a) * q * .56 * k, .06 + h * .62 * k, Math.sin(a) * q * .56 * k);
    const flower = r() < .3 && h > .35, s = flower ? r.range(.035, .055) : r.range(.07, .115), nn = out.clone().add(V(r.range(-.6, .6), r.range(-.1, .6), r.range(-.6, .6))).normalize(), t = V(r.range(-1, 1), r.range(.2, 1), r.range(-1, 1)).cross(nn).normalize(), b = nn.clone().cross(t), base = P.length / 3, tone = flower ? r.range(.84, 1) : r.range(0, .76); if (flower) p.addScaledVector(out, .05);
    for (const [e, f] of [[0, -1], [.42, .1], [0, 1.15], [-.42, .1]]) { const w = flower ? 1.8 : 1, v = p.clone().addScaledVector(t, e * s * w).addScaledVector(b, f * s); P.push(v.x, Math.max(0, v.y), v.z); N.push(out.x, out.y, out.z); U.push(tone, Math.min(1, v.y / .72)); } I.push(base, base + 1, base + 2, base, base + 2, base + 3); }
  return { P, N, U, I };
}

export const floorPath = s => -9 * Math.sin(s * .031 + .6) - 3.5 * Math.sin(s * .083);
export const FLOOR_POOL = { s: 75, z: -17, rs: 17, rz: 9 };
const RISER = { c: 0xb7a78f, p: 0, a: 1 }, COPE = { c: 0xe2d5bf, p: 0, a: 1 }, BOARD = { c: 0x8d6647, p: 2 }, WALL = { c: 0x9c9080, p: 0, a: 1 };
/** Terraces, plaza, basins and pool. Land style: m 'land', fx = paved, wet, bare, dryness; water: still, foam, ripple, depth */
export function landMeshes(K, lod) {
  const st = [2, 5, 12, 35][lod], land = fx => ({ m: 'land', fx }), PAVED = land([1, 0, 0, .5]), up = [0, 1, 0], flat = (f, g, y, n = 1) => s => Array.from({ length: n + 1 }, (_, j) => [y, mix(f(s), g(s), j / n)]), ground2 = (s, y, z) => [s, z], c = k => s => contour(k, s);
  const floor = (a, b, f, g, y, style, step = st) => K.sweep(a, b, step, flat(f, g, y), style, { uv: ground2, hint: up });
  const wall = (a, b, f, y0, y1, style, dz, step = st) => K.sweep(a, b, step, s => [[y0, f(s)], [y1, f(s)]], style, { hint: [0, 0, dz] });
  const lip = lipZ, e = edgeAt, front = c(0), [p0, p1] = POOL, [c0, c1] = CANAL;
  /* promenade and half-moon plaza at T */
  floor(-210, -60, e, front, T, PAVED); floor(-60, p0, lip, front, T, PAVED); floor(p0, c0, poolIn, front, T, PAVED, Math.min(st, 5)); floor(c1, p1, poolIn, front, T, PAVED, Math.min(st, 5)); floor(p1, 124, lip, front, T, PAVED);
  floor(p0, p1, lip, poolOut, T, PAVED, Math.min(st, 5)); floor(124, STAIR.s0, e, front, T, PAVED); floor(STAIR.s0, STAIR.s1, e, () => STAIR.z0, T, PAVED); floor(STAIR.s0, STAIR.s1, () => STAIR.z1, front, T, PAVED); floor(STAIR.s1, 210, e, front, T, PAVED);
  /* the pool, its banks, and the canal that feeds it */
  const still = (s, y, z) => [1, splash(s, z), .3, .8], ps = [1.6, 3, 7, 20][lod];
  K.sweep(p0, p1, ps, flat(poolOut, poolIn, WATER, lod > 1 ? 1 : 9), { m: 'pool' }, { uv: ground2, hint: up, fx: still }); K.sweep(c0, c1, 4, flat(poolIn, front, WATER, lod > 1 ? 1 : 6), { m: 'pool' }, { uv: ground2, hint: up, fx: still });
  if (lod < 3) { wall(p0, p1, poolOut, WATER - .1, T, WALL, 1, ps); wall(p0, c0, poolIn, WATER - .1, T, WALL, -1, ps); wall(c1, p1, poolIn, WATER - .1, T, WALL, -1, ps); for (const [a, b, f, g] of [[p0, p1, s => poolOut(s) - .42, s => poolOut(s) + .03], [p0, c0, s => poolIn(s) - .03, s => poolIn(s) + .42], [c1, p1, s => poolIn(s) - .03, s => poolIn(s) + .42]]) K.sweep(a, b, ps, flat(f, g, T + .012), COPE, { hint: up });
    for (const [s, d] of [[c0, 1], [c1, -1]]) K.in(s).surf([[[s, WATER - .1, 17], [s, T, 17]], [[s, WATER - .1, contour(0, s)], [s, T, contour(0, s)]]], WALL, { hint: [d, 0, 0] }).in(null); }
  /* terraces: tread, riser and a pale coping that draws the contour; or a basin that spills over its whole front */
  if (lod === 3) { K.sweep(-210, 210, st, s => [[T, contour(0, s)], [T + 6, contour(11, s)], [T + 6, 97]], land([.2, 0, .3, .5]), { uv: ground2, hint: up }); }
  else for (let k = 1; k <= TIERS; k++) {
    const y = T + RISE * k, f = c(k - 1), g = k < TIERS ? c(k) : s => Math.min(97.2, gallery(0, s) + 4), cuts = new Set([-210, 210, THEATRE]); for (const a of AISLES) { cuts.add(a - 1.6); cuts.add(a + 1.6); } const B = k <= WET ? basin(k) : null; if (B) for (const b of B) { cuts.add(b); for (const q of [...cuts]) if (q > B[0] && q < B[1]) cuts.delete(q); }
    const L = [...cuts].sort((a, b) => a - b);
    for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], kind = kindAt(k, (a + b) / 2);
      if (kind === 'water') { const w = lod ? 3 : 1.3; K.sweep(a, b, w, flat(f, g, y - .05, lod ? 1 : 3), { m: 'water' }, { uv: ground2, hint: up, fx: (s, yy, z) => [1, Math.max(splash(s, z), .22 * smooth(.5, .1, g(s) - z)), .45, .34] });
        // the thin sheet over the front: uv = metres along, seconds travelled
        const y1 = (k > 1 ? y - RISE : WATER) - .05, d = y - .05 - y1; K.sweep(a, b, w, s => [[y - .05, f(s) + .10], [y - .08, f(s)], [y - .05 - d * .4, f(s) - .06], [y1, f(s) - .10]], { m: 'water' }, { uv: (s, yy) => [s, .25 + .5 * Math.sqrt(Math.max(0, y - .05 - yy))], hint: [0, .4, -1], fx: (s, yy) => [0, .20 + .24 * smooth(y - .1, y1, yy) + .4 * splash(s, f(s)), .8, .25] });
        if (!lod) for (const s of [a, b]) { const L = z => [[s - .16, y - .5, z], [s - .16, y + .1, z], [s + .16, y + .1, z], [s + .16, y - .5, z]]; K.in(s).loft(L(f(s) - .16), L(g(s)), COPE, COPE, COPE).in(null); }
        if (k === PATH && lod < 2) for (let s = a + 1; s < b - 1; s += 1.5) { const m = (f(s) + g(s)) / 2; K.in(s).box(s - .5, s + .5, y - .4, y + .03, m - .55, m + .55, { side: WALL, top: COPE }).in(null); }
        continue; }
      floor(a, b, f, g, y, kind === 'paved' ? land([1, 0, 0, .6]) : land([0, 0, .16 + .3 * hash2(k, i), .42 + .03 * k]), kind === 'paved' && b - a < 9 ? 4 : st); wall(a, b, f, y - RISE - .02, y + .03, RISER, -1); if (lod < 2) K.sweep(a, b, st, s => [[y + .03, f(s) - .05], [y + .035, f(s) + .30]], a >= THEATRE && k % 2 ? BOARD : COPE, { hint: up });
    }
  }
  // forest floor: earth and grass between the paved sides
  const FP = FLOOR_POOL;
  { const q = [4, 8, 20, 70][lod], nv = Math.max(2, Math.round(66 / q)); K.sweep(-210, 210, q, () => Array.from({ length: nv + 1 }, (_, j) => [0, -33 + 66 * j / nv]), { m: 'land' }, { uv: ground2, hint: up,
      y: (s, z) => { const e = Math.abs(z) > 32.5 ? 0 : 1, w = 1 - smooth(.9, 1.25, Math.hypot((s - FP.s) / FP.rs, (z - FP.z) / FP.rz)), p = (1 - smooth(1.6, 4.4, Math.abs(z - floorPath(s)))) * (1 - w); return .02 + e * .25 * (1 - p) * (1 - w) * noise(s * .2 + 90, z * .2 + 90) - w * .02; },
      fx: (s, y, z) => { const w = 1 - smooth(.9, 1.25, Math.hypot((s - FP.s) / FP.rs, (z - FP.z) / FP.rz)), p = (1 - smooth(1.6, 4.4, Math.abs(z - floorPath(s)))) * (1 - w); return [p, w * .9, .35 * noise(s * .1 + 60, z * .1 + 60) + .1, -.15]; } });
    if (lod < 3) K.in(FP.s).surf(Array.from({ length: 4 }, (_, q) => Array.from({ length: 25 }, (_, i) => { const a = i / 24 * 6.2832, k = q / 3 + 1e-3; return [FP.s + Math.cos(a) * FP.rs * k, .2, FP.z + Math.sin(a) * FP.rz * k]; })), { m: 'water' }, { hint: up, fx: (s, y, z) => [1, .75 * Math.exp(-(((z + 14.5) / 3) ** 2)) * (s < 87 && s > 64 ? 1 : 0), .5, .7] }).in(null); }
}
const hash2 = (a, b) => h2(a * 7 + 3, b * 13 + 5);

/** One falling sheet. at(q) for q in -.5...5 gives [s, z, outward s, outward z]; w = its width. Attributes: uv = across, metres fallen */
function sheet(out, bay, at, y, drop, w, v, seed, density, seg, soft = 1, n = w > 5 ? 8 : 3) {
  const c = (bay - BAY0) * 140, p = [], u = [], f = [], idx = [];
  for (let j = 0; j <= seg; j++) { const d = drop * (j / seg) ** 1.5, off = v * Math.min(Math.sqrt(d / 4.9), 1.8);
    for (let i = 0; i <= n; i++) { const [s, z, ox, oz] = at(i / n - .5), o = off + .25 * (noise(i * .9 + seed, seed) - .5) * Math.min(w, 9) * .2; p.push(s - c + ox * o, y - d, z + oz * o); u.push(i / n, d); f.push(w, seed, density, drop * soft); } }
  for (let j = 0; j < seg; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; idx.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); }
  (out[bay] ??= []).push({ p, u, f, idx });
}
export function fallMeshes(lod, layers = 1) {
  const by = {}, L = lod ? 1 : layers;
  POURS.forEach(({ d: [s, z, y, R], a, w, y: to }, i) => { for (let k = 0; k < L; k++) sheet(by, bayOf(s), q => { const t = a + q * 2 * w, r = R + .04; return [s + Math.cos(t) * r, z + Math.sin(t) * r, Math.cos(t), Math.sin(t)]; }, y - .12, y - .12 - to, 2 * w * R, 1.25 + k * .5, i * 7 + k * 3 + 1, [.95, .6][k], lod ? 9 : 16); });
  { const [s, z, y] = DA; sheet(by, 42, q => [s + Math.cos(q * 6.2832) * 2.5, z + Math.sin(q * 6.2832) * 2.5, Math.cos(q * 6.2832), Math.sin(q * 6.2832)], 384, 384 - y + .3, 15.7, .15, 91, .85, 8, 1, 14); }   // the source: a ring of water from the oculus
  // over the weir and three hundred metres down, thinning to rain
  WEIRS.forEach(([a, b], i) => { for (let k = 0; k < L; k++) sheet(by, bayOf(a), q => [mix(a, b, q + .5), lipZ(mix(a, b, q + .5)) - .1, 0, -1], WATER + .03, WATER - 1, b - a, .9 + k * .7, i * 5 + k * 3 + 40, [.95, .6][k], 26); });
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
