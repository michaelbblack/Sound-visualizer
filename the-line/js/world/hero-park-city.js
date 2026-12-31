// Park district, the parts away from the terrace: canyon floor, roof garden and bridges.
import { K, boulder, sheet } from './hero-park-geo.js';
import * as MT from './hero-park-mat.js';
import { rng } from '../core/rng.js';

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const stream = a => 3.2 * Math.sin(a * .045) + 1.8 * Math.sin(a * .11 + 1), path = (a, s) => s * (17.5 + 2.6 * Math.sin(a * .06 + s)), edge = a => sm(0, 12, a + 70) * sm(0, 12, 350 - a);
/** Canyon floor relief; flat paving beyond |z| = 32 and at the ends of the district. */
export function floorHeight(a, z) { const d = Math.abs(z - stream(a)), w = Math.abs(z); return edge(a) * (-.9 * sm(3.6, 1.6, d) + (.55 + .5 * Math.sin(a * .13 + z * .2)) * sm(4, 9, d) * sm(31, 25, w) * sm(1.6, 4, Math.min(Math.abs(z - path(a, 1)), Math.abs(z - path(a, -1)))) ) + .02; }
const rocks = [1, 2, 3].map(n => { let g = null; return () => g ??= boulder(n, 3); });
export function floorBay(S, core, i) {
  S.level(0);
  const a0 = core - 70, a1 = core + 70, r = rng(i, 71), lod = S.lod;
  if (lod > 2) { S.box(K.DECK, a0, a1, -.6, 0, -44, 44, { mask: 4 }); return; }
  S.floor(a0, a1, 31, 50, 0); S.floor(a0, a1, -50, -31, 0); S.box({ t: K.PAVE, s: K.STONE }, a0, a1, -1, .03, 31.5, 97, { mask: 4 }); S.box({ t: K.PAVE, s: K.STONE }, a0, a1, -1, .03, -97, -31.5, { mask: 4 });
  S.mesh(sheet(a0, a1, -31.6, 31.6, lod > 1 ? 7 : lod ? 3.5 : 2, floorHeight, (a, z) => [Math.max(sm(1.9, 1.2, Math.abs(z - path(a, 1))), sm(1.9, 1.2, Math.abs(z - path(a, -1)))), .8 * sm(2.5, 6, Math.abs(Math.abs(z) - 17.5)), 0, 0]), MT.ground, { cast: false });
  S.mesh(sheet(a0, a1, -10, 10, 5, () => -.33, () => [0, 0, 0, 0], (a, z) => Math.abs(z - stream(a)) > 6), MT.water, { cast: false });
  const clear = (a, z) => Math.abs(z - stream(a)) > 3 && Math.min(Math.abs(z - path(a, 1)), Math.abs(z - path(a, -1))) > 2 && !(Math.abs(a - core) < 12 && Math.abs(z) > 30);
  for (let n = 0; n < 34; n++) { const a = r.range(a0, a1), z = r.range(-29, 29); if (clear(a, z)) S.plant(r.pick(['forest~', 'forest~', 'birch~', 'pine~']), a, floorHeight(a, z) - .1, z, r.range(.75, 1.25), r() * 6); }
  if (lod > 1) return;
  for (let n = 0; n < 420; n++) { const a = r.range(a0, a1), z = r.range(-30, 30); if (clear(a, z)) S.plant(r.pick(['herb', 'low', 'herb', 'white', 'grass', 'reed']), a, floorHeight(a, z) - .05, z, r.range(.8, 1.9), r() * 6); }
  for (let n = 0; n < 26; n++) { const a = r.range(a0, a1), z = stream(a) + r.range(-1, 1) * 5; const s = r.range(.4, 1.5), q = r.int(0, 2); S.rock('s' + q, rocks[q](), a, floorHeight(a, z), z, s * 1.2, s * .8, s, r() * 6); }
}
export function roofBay(S, core, i) {
  S.level(5);
  const a0 = core - 70, a1 = core + 70, r = rng(i, 72), y = 500, lod = S.lod;
  if (lod < 3) for (const s of [-1, 1]) {
    const H = (a, z) => { const w = Math.abs(z); return y + .06 + (.5 + 1.1 * Math.sin(a * .06 + s) ** 2) * sm(47, 56, w) * sm(93, 82, w) * sm(a0, a0 + 10, a) * sm(a1, a1 - 10, a) * sm(9, 16, Math.abs(a - core)); };
    if (lod < 2) { S.mesh(sheet(a0, a1, s > 0 ? 46 : -93, s > 0 ? 93 : -46, 3, H, (a, z) => [sm(1.6, .9, Math.abs(Math.abs(z) - 70 - 7 * Math.sin(a * .05))), .5, 0, 0], a => Math.abs(a - core) < 10), MT.ground, { cast: false }); 
      for (let q = a0; q < a1; q += 4) for (const [z0, z1] of [[46, 58], [58, 82], [82, 93]]) S.floor(q, q + 4, s * z0, s * z1, H(q + 2, s * (z0 + z1) / 2)); S.balustrade([[a0, s * 96.8], [a1, s * 96.8]], y); S.balustrade([[a0, s * 26.2], [a1, s * 26.2]], y); }
    S.floor(a0, a1, s * 26, s * 97, y);
    for (let n = 0; n < (lod > 1 ? 8 : 15); n++) { const a = r.range(a0 + 4, a1 - 4), z = s * r.range(49, 91); if (Math.abs(a - core) > 13) S.plant(r.pick(['birch~', 'birch~', 'pine~']), a, H(a, z) - .1, z, r.range(.7, 1.05), r() * 6); }
    if (lod < 2) for (let n = 0; n < 130; n++) { const a = r.range(a0 + 2, a1 - 2), z = s * r.range(47, 92); if (Math.abs(a - core) > 12) S.plant(r.pick(['herb', 'low', 'white', 'grass', 'grass']), a, H(a, z) - .05, z, r.range(.7, 1.4), r() * 6); }
    S.box({ s: K.PALE, t: K.STONE }, core - 10, core + 10, y, y + .5, s * 62.5, s * 72, {});
  }
}
export function bridgesOf(S, core, bridges, i) {
  const r = rng(i, 73); for (const b of bridges) {
    S.level(b.level);
    const y = 100 * b.level, a0 = core + b.x - b.w / 2, a1 = a0 + b.w; S.floor(a0, a1, -26.5, 26.5, y);
    S.box({ t: K.PAVE, b: K.SOFFIT, s: K.PALE }, a0, a1, y - 1.1, y, -26, 26); if (S.lod > 2) continue;
    // two shallow arches of cast stone carry the deck, with a timber keel hung between them
    const n = S.lod > 1 ? 6 : 14, rise = z => 1.4 + 3.6 * (z / 26) ** 2; for (let q = 0; q < n; q++) { const z0 = -26 + 52 * q / n, z1 = z0 + 52 / n, h = [y - rise(z0), y - rise(z1)];
      for (const x of [a0 + .1, a1 - .8]) { S.W.quad(K.RIB, [[x + .7, h[0], z0], [x + .7, h[1], z1], [x, h[1], z1], [x, h[0], z0]].reverse(), 40); for (const e of [0, 1]) { const p = [[x + e * .7, h[0], z0], [x + e * .7, h[1], z1], [x + e * .7, y - 1, z1], [x + e * .7, y - 1, z0]]; S.W.quad(K.RIB, e ? p.reverse() : p, 40); } }
      S.W.quad(K.TIMBER, [[a1 - .8, h[0] + .7, z0], [a1 - .8, h[1] + .7, z1], [a0 + .8, h[1] + .7, z1], [a0 + .8, h[0] + .7, z0]].reverse(), 40); }
    if (S.lod > 1) continue; S.balustrade([[a0 + .1, -26], [a0 + .1, 26]], y); S.balustrade([[a1 - .1, -26], [a1 - .1, 26]], y);
    if (b.w > 12) for (const side of [0, 1]) for (let z = -22; z < 20; z += 11) { const x0 = side ? a1 - 3.6 : a0 + .8; S.box({ s: K.STONE, t: K.EARTH }, x0, x0 + 2.8, y, y + .5, z, z + 8, { solid: true }); S.plant('sapling~', x0 + 1.4, y + .4, z + 4, 1.2, r() * 6); for (let n = 0; n < 14; n++) S.plant(r.pick(['herb', 'low', 'white', 'grass']), x0 + .3 + r() * 2.2, y + .45, z + .5 + r() * 7, r.range(.6, 1.1), r() * 6); }
    for (let z = -24; z < 24; z += 5) if (r.chance(.6)) { S.plant('ivy4~', a0 - .05, y - .1, z, .9, -Math.PI / 2); S.plant('ivy4~', a1 + .05, y - .1, z + 2, .9, Math.PI / 2); }
  }
}
