// Public realm: pure layout data derived from plan(v). No three.js here, so any
// module (greenery, people, audio) and the node walk test can import it.
// All coordinates are bay-local metres; y is absolute (level k is at 100k).
import { plan } from '../layout.js';
import { rng } from '../core/rng.js';

const memo = f => { const c = new Map(); return v => { if (!c.has(v)) c.set(v, f(v)); return c.get(v); }; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) & 0xffff) / 65535; };
/** Value noise, 0..1 */
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z); let f = x - i, g = z - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g;
}
const win = x => { const c = Math.cos(Math.PI * clamp(x, -70, 70) / 140); return c * c; };   // 0 at the bay ends, so bays join

/** Kerb and soil heights above the ground they stand on (levels 1-4 and roof strip 33-42). */
export const KERB_H = .5, SOIL_H = .44, ROOF_KERB_H = .3;
/** Clear walking lanes, |z| ranges free of furniture for the whole 140 m. */
export const LANES = { floor: [32.6, 38], deck: [35.6, 38], roof: [42.6, 45.4], roofEdge: [91, 95.2], rail: [26.4, 28.6] };

/** |z| of the roof's low lamp posts (every 14 m, x = 7 mod 14) and bollards (every 7 m, x = 3.5 mod 7). */
export const ROOF_POSTS = [46, 90.6], ROOF_BOLLARDS = [32.5, 42.3, 65.5];

/** The stream on the canyon floor: centre line z and half width at x. */
const streamCoef = memo(v => { const r = rng(v, 901); return [r.range(-1.6, 1.6), r.range(-1, 1), r.range(.2, .8)]; });
export function streamAt(v, x) {
  const [a, b, c] = streamCoef(v), t = 2 * Math.PI * x / 140;
  return { z: .55 * Math.sin(t) + win(x) * (a * Math.sin(2 * t + 1) + b * Math.sin(3 * t)) * .8, hw: 1.7 + win(x) * c * Math.sin(4 * t + a) };
}
/** Winding garden path between the two planted strips of the floor, |z| of its centre. Half width 1.3. */
const pathCoef = memo(v => { const r = rng(v, 902); return { '1': [r.range(-2.4, 2.4), r.range(-1.6, 1.6)], '-1': [r.range(-2.4, 2.4), r.range(-1.6, 1.6)] }; });
export const PATH_HW = 1.3;
export function pathAt(v, side, x) {
  const [a, b] = pathCoef(v)[side], t = 2 * Math.PI * x / 140;
  return 20.5 + win(x) * (a * Math.sin(t * 1.5 + .7) + b * Math.sin(3 * t));
}
/**
 * Waterfalls: [{ x, z, w, dir, yTop, yBot, level, from:'bridge'|'aqueduct' }]. The sheet hangs in the plane x = const,
 * w metres wide in z, thrown towards dir (+1/-1 along x). level = ground it lands on. Everything stays in |z| < 7.
 */
export const falls = memo(v => {
  const p = plan(v), r = rng(v, 903), out = [];
  const clear = (lvl, a, b) => p.bridges.every(q => q.level !== lvl || b < q.x - q.w / 2 - 1 || a > q.x + q.w / 2 + 1);
  if (v % 3 !== 1) {
    const ok = x => Math.abs(x) > 17 && Math.abs(x) < 58 && p.footbridges.every(f => Math.abs(f.x - x) > 11);
    let best = null;
    for (const b of p.bridges) if (b.level === 1 && b.kind !== 'slim') for (const d of [-1, 1]) { const x = b.x + d * (b.w / 2 + 1.6); if (ok(x)) best ??= { x, dir: d, from: 'bridge', level: 0 }; }
    for (let n = 0; n < 60 && !best; n++) { const x = r.range(-57, 57); if (ok(x) && clear(1, x - 5, x + 5)) best = { x, dir: r.chance(.5) ? 1 : -1, from: 'aqueduct', level: 0 }; }
    if (best) out.push({ ...best, z: streamAt(v, best.x).z, w: r.range(4.5, 6), yTop: 99.4, yBot: -.3 });
  }
  for (const b of p.bridges) if (b.kind === 'plaza' && b.level < 4) {
    const x = b.x;
    if (clear(b.level + 1, x - 5, x + 5)) out.push({ x, dir: r.chance(.5) ? 1 : -1, z: 0, w: r.range(3.5, 5), from: 'aqueduct', level: b.level, yTop: (b.level + 1) * 100 - .6, yBot: b.level * 100 + .35 });
  }
  return out;
});
/** Pools on the canyon floor: ellipses the stream widens into. */
export const floorPools = memo(v => falls(v).filter(f => !f.level).map(f => ({ x: f.x, z: f.z * .5, rx: 9.5, rz: 5.6 })));
/** Things standing in the lawn zone (16 < |z| < 25) of the floor: {type:'play'|'amphi'|'plaza', side, x, z, r} */
export const floorFeatures = memo(v => {
  const r = rng(v, 904), out = [], kinds = ['play', 'amphi', 'plaza', 'plaza'], n = v % 4;
  for (const side of [-1, 1]) for (const t of [-1, 1]) {
    const type = kinds[(n + (side > 0 ? 2 : 0) + (t > 0 ? 1 : 0)) % 4]; if (r.chance(.12)) continue;
    let x = t * r.range(24, 54); const rr = type === 'plaza' ? 4 : 4.4;
    for (const f of plan(v).footbridges) if (Math.abs(x - f.x) < rr + 2.4) x = Math.abs(f.x) > 38 ? f.x - Math.sign(f.x) * (rr + 2.4) : f.x + Math.sign(f.x) * (rr + 2.4);
    out.push({ type, side, x, z: side * 20.6, r: type === 'plaza' ? r.range(3.2, 4) : 4.2 });
  }
  return out;
});
const seg = (d, hw) => hw - Math.abs(d);
/** Signed fields of the floor at (x,z), positive inside: { path, pave, water, bed, y } with y the ground height. */
const floorBeds = memo(v => plan(v).beds.filter(b => b.level === 0));
export function floorField(v, x, z) {
  const p = plan(v), az = Math.abs(z), s = z < 0 ? -1 : 1, st = streamAt(v, x);
  let water = seg(z - st.z, st.hw);
  for (const q of floorPools(v)) { const d = Math.hypot((x - q.x) / q.rx, (z - q.z) / q.rz); water = Math.max(water, (1 - d) * q.rz); }
  let path = Math.max(seg(az - pathAt(v, s, x), PATH_HW), seg(az - 5.9, .75));
  for (const f of p.footbridges) path = Math.max(path, Math.min(1.7 - Math.abs(x - f.x), az - 3.5, 33 - az));
  let pave = az - 32;
  pave = Math.max(pave, Math.min(11 - Math.abs(x), az - 23));
  for (const f of floorFeatures(v)) pave = Math.max(pave, f.type === 'play' ? -9 : f.r - Math.hypot(x - f.x, z - f.z));
  let bed = -9, mound = 0;
  for (const b of floorBeds(v)) { if (b.side !== s || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    const e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); bed = e; const amp = b.z1 - b.z0 > 8 ? 1.5 : .7;
    mound = amp * smooth(0, 3.4, e) * (.35 + .9 * noise(x * .13 + v * 9, z * .17 + 40)); break; }
  let y = mound;
  if (bed < 0) y += .42 * win(x) * smooth(.3, 2.2, -Math.max(path, pave)) * smooth(15.5, 18, az) * smooth(25.5, 23, az) * noise(x * .2 + 7, z * .25 + v);
  y -= .8 * smooth(-1, .35, water);
  return { path, pave, water, bed, y };
}
export const floorY = (v, x, z) => floorField(v, x, z).y;
/** Rolling roof lawns: height above 500 inside a bed of the outer strip (|z| 66-90). */
function roofMound(v, b, x, z) {
  const e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
  return ROOF_KERB_H - .04 + 1.5 * smooth(.3, 6, e) * (.25 + .9 * noise(x * .09 + v * 5, z * .11 + 90));
}
/** Absolute height of the soil or lawn surface of a bed (from plan(v).beds or bridgeBeds(v)) at a point. */
export function bedY(v, bed, x, z) {
  if (bed.y !== undefined) return bed.y;
  if (bed.level === 0) return floorY(v, x, z);
  if (bed.level === 5 && Math.abs(bed.z0) > 60) return 500 + roofMound(v, bed, x, z);
  return bed.level * 100 + (bed.level === 5 ? ROOF_KERB_H - .04 : SOIL_H);
}
/** Planted beds on the bridges, same format as plan(v).beds plus y (absolute soil height), bridge kind and dir ('x' edge it borders or 0). */
export const bridgeBeds = memo(v => {
  const out = [];
  for (const b of plan(v).bridges) {
    const y = b.level * 100 + SOIL_H + (b.kind === 'plaza' ? 0 : .1);
    const add = (x0, x1, z0, z1, edge) => out.push({ level: b.level, side: z0 + z1 >= 0 ? 1 : -1, x0, x1, z0, z1, y, trees: Math.max(1, Math.round((x1 - x0) * (z1 - z0) / (b.kind === 'plaza' ? 28 : 22))), bridge: b.kind, edge });
    if (b.kind === 'garden') {        // two hedged edges with a path between; a break in the middle to look out
      const bw = (b.w - 5.6) / 2 - .5;
      for (const e of [-1, 1]) for (const [a, c] of [[-23.5, -3], [3, 23.5]]) { const xo = b.x + e * (b.w / 2 - .5), xi = xo - e * bw; add(Math.min(xo, xi), Math.max(xo, xi), a, c, e); }
    } else if (b.kind === 'plaza') {  // four corner groves around the pool
      for (const e of [-1, 1]) for (const s of [-1, 1]) { const xo = b.x + e * (b.w / 2 - 2.4), xi = xo - e * (b.w / 2 - 11.5); add(Math.min(xo, xi), Math.max(xo, xi), s > 0 ? 8.5 : -20, s > 0 ? 20 : -8.5, 0); }
    }
  }
  return out;
});
/** Basin in the middle of each plaza bridge: { level, x, hx, hz } */
export const plazaPools = memo(v => plan(v).bridges.filter(b => b.kind === 'plaza').map(b => ({ level: b.level, x: b.x, hx: 5.5, hz: 4.5 })));
/** Rects of lawn on the roof the player may walk on; returns height or null. */
export function groundHeight(v, kind, x, z, ymax) {
  if (kind === 'gate') return null;
  const az = Math.abs(z);
  if (ymax < 60) return kind === 'std' && az <= 44.4 ? floorY(v, x, z) : null;
  if (ymax > 499 && az > 66 && az < 90) for (const b of plan(v).beds) if (b.level === 5 && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return 500 + roofMound(v, b, x, z);
  return null;
}
