// The plan of the garden district in numbers: stems, basins, bridges, the curve of the walls,
// and where a visitor can stand. Absolute X, y up, z across. Nothing here makes geometry.
import { noise, vec } from './hero-garden-parts.js';
import { BAY, EDGE } from '../config.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const BAYS = [24, 25, 26];

/* ---------- stems and basins ---------- */
// Six stems stand clear of the lift cores (3360, 3500, 3640) and carry every basin.
export const STEMS = { a: { X: 3541, z: -5 }, b: { X: 3592, z: 5 }, c: { X: 3452, z: 5 }, d: { X: 3401, z: -5 }, e: { X: 3318, z: 3 }, g: { X: 3682, z: -3 } };
export const STEM_R = 1.9;
// [stem, floor height, radius, centre offset x, z, inside: pool | lawn | grove]
const LIST = [
  ['a', 400, 17.5, 3, -1, 'lawn'], ['a', 446, 10.5, -5, 5, 'grove'], ['a', 479, 8, 3, 1, 'grove'], ['a', 300, 18, -3, 0, 'pool'], ['a', 352, 12.5, 4, 3, 'grove'],
  ['a', 200, 17, 4, -2, 'lawn'], ['a', 243, 11, -4, 3, 'grove'], ['a', 100, 18, 0, 0, 'pool'], ['a', 157, 12, 5, 2, 'grove'], ['a', 45, 11.5, -4, -2, 'grove'],
  ['b', 406, 14.5, 2, 1, 'pool'], ['b', 463, 11.5, -4, -4, 'grove'], ['b', 306, 14, -2, 2, 'lawn'], ['b', 338, 9, 4, -3, 'grove'], ['b', 206, 15, 1, 0, 'pool'], ['b', 263, 12, 3, -4, 'grove'],
  ['b', 106, 14, 0, 1, 'lawn'], ['b', 141, 9, -4, -3, 'grove'], ['b', 28, 13.5, 2, 1, 'lawn'], ['b', 67, 10, -4, -3, 'grove'],
  ['c', 400, 16.5, -2, 2, 'pool'], ['c', 437, 10, 3, -3, 'grove'], ['c', 474, 12, 4, -5, 'grove'], ['c', 300, 18, 2, 0, 'lawn'], ['c', 357, 11, -5, -4, 'grove'],
  ['c', 200, 16, -3, 2, 'pool'], ['c', 252, 13, 3, -3, 'grove'], ['c', 100, 17, 1, 1, 'lawn'], ['c', 145, 10, -4, -4, 'grove'], ['c', 53, 12.5, 3, -3, 'grove'],
  ['d', 407, 13, 0, -2, 'lawn'], ['d', 456, 10, 4, 3, 'grove'], ['d', 307, 14, -1, 1, 'pool'], ['d', 344, 9, 4, 4, 'grove'], ['d', 207, 13, 1, -1, 'lawn'], ['d', 268, 11.5, -4, 3, 'grove'],
  ['d', 107, 15, 0, 1, 'pool'], ['d', 160, 10, 4, 3, 'grove'], ['d', 37, 11, -3, 3, 'grove'],
  ['e', 400, 14, 0, 2, 'lawn'], ['e', 453, 9.5, 3, -4, 'grove'], ['e', 300, 15, 1, 1, 'pool'], ['e', 351, 10, -3, -3, 'grove'], ['e', 200, 14, 0, 0, 'lawn'], ['e', 246, 10.5, 3, -4, 'grove'], ['e', 100, 15, 1, 1, 'pool'], ['e', 151, 10, -4, -3, 'grove'], ['e', 41, 10, 2, -3, 'grove'],
  ['g', 400, 15, 0, -2, 'pool'], ['g', 449, 9.5, -3, 4, 'grove'], ['g', 300, 14, -1, 0, 'lawn'], ['g', 347, 10, 3, 4, 'grove'], ['g', 200, 15, 0, -1, 'pool'], ['g', 255, 10.5, -3, 3, 'grove'], ['g', 100, 14, 0, -1, 'lawn'], ['g', 149, 10, 4, 3, 'grove'], ['g', 47, 10, -3, 3, 'grove'],
];
/** width of the planted rim, and of the ring walk inside it */
export const RIM = 1.5, WALK = 2.9;
export const BASINS = LIST.map(([stem, y, R, ox, oz, kind], n) => ({ n, stem, y, R, kind, X: STEMS[stem].X + ox, z: STEMS[stem].z + oz, tx: STEMS[stem].X, tz: STEMS[stem].z, depth: R * .50 + 1.2, inner: kind === 'grove' ? R - RIM : R - RIM - WALK, gaps: [], open: kind !== 'grove' }));
const basin = (stem, y) => BASINS.find(b => b.stem === stem && b.y === y);

/** height of the floor inside a basin above its rim walk, r metres from its centre */
export function basinH(b, r) { const t = clamp(1 - r / b.inner, 0, 1); return b.kind === 'lawn' ? .95 * t * t * (3 - 2 * t) : b.kind === 'grove' ? .5 + 1.1 * Math.sqrt(t) : 0; }

/* ---------- bridges: smooth arcs from the decks and from basin to basin ---------- */
const bez = (p, c, q, y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = (1 - t) ** 2, b = 2 * t * (1 - t), d = t * t; return [a * p[0] + b * c[0] + d * q[0], lerp(y0, y1, smooth(.06, .94, t)) + .03, a * p[1] + b * c[1] + d * q[1]]; });
export const BRIDGES = [];
/** joins a basin at angle `a` to a point [x, z]; the curve leaves the rim along its radius */
function span(b, a, x, z, y, w, o = {}) {
  const r = b.R - RIM - .15, p = [b.X + Math.cos(a) * r, b.z + Math.sin(a) * r], L = Math.hypot(x - p[0], z - p[1]); b.gaps.push([a, (w / 2 + 1.0) / b.R]);
  const c = o.c || [b.X + Math.cos(a) * (r + L * .55), b.z + Math.sin(a) * (r + L * .55)], n = L < 5 ? 1 : Math.max(5, Math.round(L / 3.2)); BRIDGES.push({ bay: Math.round(b.X / BAY), w, pts: bez(p, c, [x, z], b.y, y, n), deck: o.deck, x, kind: o.kind || 'mixed', level: b.y });
}
function link(b, a, d, e, w) { const r = d.R - RIM - .15, q = [d.X + Math.cos(e) * r, d.z + Math.sin(e) * r], p = [b.X + Math.cos(a) * b.R, b.z + Math.sin(a) * b.R], m = 13; d.gaps.push([e, (w / 2 + 1.0) / d.R]);
  const r0 = b.R - RIM - .15, P = [b.X + Math.cos(a) * r0, b.z + Math.sin(a) * r0], c1 = [P[0] + Math.cos(a) * m, P[1] + Math.sin(a) * m], c2 = [q[0] + Math.cos(e) * m, q[1] + Math.sin(e) * m], n = 11; b.gaps.push([a, (w / 2 + 1.0) / b.R]);
  const pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * P[0] + k[1] * c1[0] + k[2] * c2[0] + k[3] * q[0], lerp(b.y, d.y, smooth(.05, .95, t)) + .03, k[0] * P[1] + k[1] * c1[1] + k[2] * c2[1] + k[3] * q[1]]; });
  BRIDGES.push({ bay: Math.round(b.X / BAY), w, pts, kind: 'dark', level: b.y }); }
const deg = Math.PI / 180;
for (const y of [100, 200, 300, 400]) {
  const k = y / 100, sway = k % 2 ? 1 : -1;
  for (const [id, w, lean] of [['a', 5, 9], ['c', 5, -8], ['e', 4.4, 6], ['g', 4.4, -6]]) { const b = basin(id, y);
    for (const s of [-1, 1]) { const gap = EDGE + .4 - (s * b.z + b.R), x = b.X + (gap > 6 ? lean * sway : 0), a = Math.atan2(s * (b.R + gap * .4), (x - b.X) * .45); span(b, a, x, s * (EDGE + .4), y, w, { deck: s, kind: k % 2 ? 'mixed' : 'dark' }); } }
  link(basin('a', y), (k % 2 ? -14 : 12) * deg, basin('b', y + 6), (k % 2 ? 196 : 168) * deg, 3.2); link(basin('c', y), (k % 2 ? 194 : 170) * deg, basin('d', y + 7), (k % 2 ? 12 : -14) * deg, 3.2);
}
// the canopy basin over the forest is reached by a stair on the south wall
export const CANOPY = basin('b', 28), LAND = { X: 3608.5, y: 28, z: 36.4 };
span(CANOPY, 48 * deg, LAND.X, LAND.z + .4, 28, 3.4, { kind: 'dark', c: [3609, 24] });
export const ROOF_BRIDGES = [{ X: STEMS.a.X, w: 5 }, { X: STEMS.c.X, w: 5 }, { X: STEMS.e.X, w: 4 }, { X: STEMS.g.X, w: 4 }];

/* ---------- walking ---------- */
/** floor heights that are not rectangles; same contract as chunks.extraGround */
export function ground(X, z, ymax) {
  if (X < 3288 || X > 3712 || z < -40 || z > 40) return null; let best = null; const take = h => { if (h <= ymax && (best === null || h > best)) best = h; };
  for (const b of BASINS) if (b.open && ymax >= b.y - .1 && ymax < b.y + 9) { const r = Math.hypot(X - b.X, z - b.z); if (r < b.R - RIM + .05) take(b.y + basinH(b, r)); }
  for (const b of BRIDGES) { const P = b.pts; if (ymax < b.level - .5 || ymax > b.level + 14) continue;
    for (let i = 0; i + 1 < P.length; i++) { const [ax, ay, az] = P[i], [bx, by, bz] = P[i + 1], ux = bx - ax, uz = bz - az, L = ux * ux + uz * uz, t0 = ((X - ax) * ux + (z - az) * uz) / L, l = Math.sqrt(L), e0 = i ? .2 : 1, e1 = i + 2 < P.length ? .2 : 1; if (t0 < -e0 / l || t0 > 1 + e1 / l) continue; const t = clamp(t0, 0, 1); if (Math.hypot(X - ax - ux * t, z - az - uz * t) < b.w / 2 - .12 + (t0 < 0 || t0 > 1 ? 1 : 0)) take(ay + (by - ay) * t); } }
  return best;
}
export const stemR = y => STEM_R * (1 + 1.15 * Math.exp(-y / 3.6));
export function solidAt(X, y, z, r, h) {
  if (X < 3288 || X > 3712 || Math.abs(z) > 30) return false;
  for (const k in STEMS) { const t = STEMS[k]; if (Math.hypot(X - t.X, z - t.z) < stemR(y) + r + .1) return true; }
  for (const b of BASINS) if (b.kind === 'pool' && y > b.y - .6 && y < b.y + 1 && Math.hypot(X - b.X, z - b.z) < b.inner + r - .1) return true;
  return false;
}

/* ---------- walls ---------- */
/**
 * Distance |z| of the wall's front edge from the middle of the canyon, for one row of terraces.
 * Round each stem the wall draws back in a bay; between stems it swells out. s is the side, k the level, j the row.
 */
export function wallZ(X, s, k, j, rows) {
  let bay = 0; for (const id in STEMS) { const t = STEMS[id], q = (X - t.X) / 21; bay = Math.max(bay, Math.exp(-q * q * q * q * .55) * (9.5 - s * t.z * .45)); }
  const step = [0, 1.6, -.8, .6, 2.4, -.4][Math.floor(j / 2 + k * 3 + (s > 0 ? 1 : 4)) % 6], slow = (noise(X * .031 + k * 7 + s * 11, j * .22 + 3) - .5) * 7, u = Math.abs(X - Math.round(X / BAY) * BAY) - 11.2;
  const d = clamp(24.6 + bay + step + slow + 3.2 * j / rows, 23.4, 41);
  return u < 8 ? lerp(45.4, d, Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, u) / 8) ** 2))) : d;
}
export const ROW0 = 14.8, ROWS = 12, ROWH = (84 - ROW0) / ROWS;

/* ---------- light ---------- */
const BEAM = [-.30 / .90, .22 / .90];      // x and z travelled per metre of height, as in hgHelio
/** what the basins overhead leave of the sky's light and of the mirrors' beams at a point */
export function shade(x, y, z) {
  let open = 1, beam = 1; if (Math.abs(z) > 47) return [1, 0];
  for (const b of BASINS) { const h = b.y - .9 - y; if (h < -.2 || h > 90) continue; const dx = b.X - x, dz = b.z - z; if (Math.abs(dx) > 46) continue;
    const d = Math.hypot(dx, dz) - b.R; open *= 1 - .62 * (1 - smooth(-3, 5 + h * .5, d)) / (1 + (h / (b.R * 1.6)) ** 2);
    const e = Math.hypot(x - BEAM[0] * -h - b.X, z - BEAM[1] * -h - b.z) - b.R, w = 1 + h * .05; beam *= smooth(-w, w, e); }
  return [Math.max(.08, open), beam];
}

/* ---------- water and forest ---------- */
export const streamZ = X => -2 + 4.5 * Math.sin(X * .045) + 2 * Math.sin(X * .11 + 1);
export const POOLS = Object.values(STEMS).map(t => ({ X: t.X, z: t.z, r: 9.5 }));
// A visitor on the third street should see the water beside its stem, not as a film on it:
// 1 where a fall stands clear on the inland side of the stem from there, less on the other side, 0 where the two line up.
const STREET = { X: 3521, y: 300, z: 33 };
const clear = (x, z, b) => { const at = (X, Z) => Math.atan2(X - STREET.X, STREET.z - Z); const d = at(x, z) - at(b.tx, b.tz); return Math.max(smooth(.03, .09, d), .4 * smooth(.12, .3, -d)); };
/**
 * Overflow: every basin spills along part of its rim into whatever lies below that part, another
 * basin or a forest pool. [n of basin, angle from, angle to, landing height]
 */
export const SPILLS = BASINS.flatMap((b, i) => {
  const lower = BASINS.filter(q => q.stem === b.stem && q.y < b.y - 8).sort((p, q) => q.y - p.y), out = []; let best = null;
  for (let j = 0; j < 24; j++) { const a = j / 24 * TAU, w = (1.0 + (i * 37 % 5) * .3) / b.R; if (b.gaps.some(([g, h]) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < h + w + .12)) continue; const x = b.X + Math.cos(a) * (b.R + .5), z = b.z + Math.sin(a) * (b.R + .5), hit = lower.find(q => Math.hypot(x - q.X, z - q.z) < q.R - .8), pool = !hit && Math.hypot(x - b.tx, z - b.tz) < 9, over = lower.some(q => !(hit?.y === STREET.y && b.y < 360 && q.y < STREET.y) && Math.abs(Math.hypot(x - q.X, z - q.z) - q.R) < 1.2); if (over || hit?.kind === 'lawn' || (!hit && !pool && b.y > 90)) continue;
    const drop = hit ? b.y - hit.y : b.y, aside = Math.abs(x - b.tx), score = -Math.abs(drop - 46) + (Math.abs(z) < 12 ? 10 : 0) - 3 * Math.max(0, 7 - aside) + (hit?.y === STREET.y ? 30 * clear(x, z, b) : 0) + (i * 7 + j * 5) % 11; if (!best || score > best[4]) best = [i, a - w, a + w, hit ? hit.y + basinH(hit, Math.hypot(x - hit.X, z - hit.z)) + .1 : 0, score]; }
  if (best && i % 4 !== 3) { b.spill = [((best[1] + best[2]) / 2 + TAU) % TAU, (best[2] - best[1]) / 2]; out.push(best); } return out;
});
export { TAU, clamp, lerp, vec };
