// The plan every builder shares. Geometry is generated once per VARIANT and
// reused along the 170 km, so anything here depends on the variant, never on
// the bay index. x is bay-local, from -70 to 70, with the core at 0.
import { BAYS, kindOf } from './config.js';
import { hash, rng } from './core/rng.js';

export const VARIANTS = 12;             // variants 0..11 are ordinary bays

const seq = [];
for (let i = 0; i < BAYS; i++) {        // no variant repeats within four bays
  let v = hash(i, 77) % VARIANTS;
  while (seq.slice(-4).includes(v)) v = (v + 1) % VARIANTS;
  seq.push(v);
}
export const variantOf = i => seq[i];

const cache = new Map();
/**
 * bridges: [{level 1..5, x, w, kind}] each spans the canyon |z| <= EDGE at deck level.
 *          kind 'slim' (w 6-9), 'garden' (w 14-20), 'plaza' (w 34-44).
 * portals: [{level 1..4, side -1|1, x0, x1, h}] full-depth public galleries cut through
 *          the building from FACE to the outer glass, floor at deck level, clear height h.
 * footbridges: [{x, w}] small bridges over the stream on the canyon floor (level 0).
 */
export function plan(v) {
  if (cache.has(v)) return cache.get(v);
  const r = rng(v, 4242);
  const bridges = [], portals = [];
  for (let level = 1; level <= 5; level++) {
    const s = r.chance(.5) ? 1 : -1;
    const roll = r();
    const kind = level === 5 ? 'slim' : roll < .24 ? 'plaza' : roll < .6 ? 'garden' : 'slim';
    const w = kind === 'plaza' ? r.range(34, 44) : kind === 'garden' ? r.range(14, 20) : r.range(6, 9);
    bridges.push({ level, x: s * r.range(16 + w / 2, 66 - w / 2), w, kind });
    if (kind !== 'plaza' && r.chance(.55)) { const w2 = r.range(6, 9); bridges.push({ level, x: -s * r.range(20, 62), w: w2, kind: 'slim' }); }
    if (level < 5) for (const side of [-1, 1]) if (r.chance(.42)) {
      const t = r.chance(.5) ? 1 : -1, pw = r.range(22, 34), c = t * r.range(14 + pw / 2, 68 - pw / 2);
      portals.push({ level, side, x0: c - pw / 2, x1: c + pw / 2, h: r.pick([16, 20, 28]) });
    }
  }
  const footbridges = [{ x: r.range(-55, -15), w: 5 }, { x: r.range(15, 55), w: 5 }];
  const p = { v, bridges, portals, footbridges, beds: beds(v, bridges, footbridges, r) };
  cache.set(v, p);
  return p;
}
/**
 * Planting beds: [{ level 0..5, side -1|1, x0, x1, z0, z1, trees }] with z0 < z1 in real (signed) z.
 * 'public' builds the kerbs and soil; 'greenery' fills them. trees: suggested count.
 * They already keep clear of the lift lobbies, bridge heads and footbridges.
 */
function beds(v, bridges, footbridges, r) {
  const out = [];
  const strip = (level, side, za, zb, gaps, pitch, lmin, lmax) => {
    let x = -70 + r.range(1, 4);
    while (x < 66) {
      const len = r.range(lmin, lmax); let a = x, b = Math.min(69, x + len);
      for (const [g0, g1] of gaps) { if (a >= g0 && a < g1) a = g1; if (b > g0 && a < g0) b = g0; }
      if (b - a > 3.5) out.push({ level, side, x0: a, x1: b, z0: side > 0 ? za : -zb, z1: side > 0 ? zb : -za, trees: Math.max(1, Math.round((b - a) * (zb - za) / pitch)) });
      x = Math.max(b, x + 4) + r.range(3, 5.5);
    }
  };
  const core = [-11, 11];
  for (const side of [-1, 1]) {
    for (let k = 1; k <= 4; k++) strip(k, side, 32, 35, [core, ...bridges.filter(b => b.level === k).map(b => [b.x - b.w / 2 - 1.5, b.x + b.w / 2 + 1.5])], 26, 8, 20);
    const fb = footbridges.map(b => [b.x - 4, b.x + 4]);
    strip(0, side, 7, 16, fb, 48, 14, 34); strip(0, side, 25, 32, [core], 44, 10, 26);
    const rb = [core, ...bridges.filter(b => b.level === 5).map(b => [b.x - b.w / 2 - 2, b.x + b.w / 2 + 2])];
    strip(5, side, 33, 42, rb, 60, 12, 30); strip(5, side, 66, 90, [core], 130, 16, 38);
  }
  return out.sort((a, b) => a.x0 - b.x0);
}
export const planOf = i => plan(variantOf(i));
export { kindOf };

// Hand-designed districts modelled on the published interior views. In these bays
// world/hero-*.js replaces the builders named in HERO_REPLACES; lifts, shuttles and the outer wall stay.
export const HEROES = [
  { id: 'garden', bays: [24, 25, 26] },      // faceted bronze wedges, planted bridges, tall waterfall
  { id: 'park', bays: [34, 35, 36] },        // terrace parkland under a pixelated steel facade, open to the desert
  { id: 'falls', bays: [40, 41, 42] },       // cascading terraces and huge timber-lined cantilevers
];
export const HERO_REPLACES = ['buildings', 'public', 'greenery'];
export const heroOf = i => HEROES.find(h => h.bays.includes(i))?.id ?? null;
