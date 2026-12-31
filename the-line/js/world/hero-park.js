// The park district, bays 34 to 36 (X 4690 to 5110): a rolling lawn terrace 300 m up on the
// south side, under a hanging mass of steel cuboids, running out to the glass and the desert.
import { HEROES, planOf } from '../layout.js';
import { BAY } from '../config.js';
import { U } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { Site, deck, storey, boulevard, panes } from './hero-park-site.js';
import { terrace, parkGround, setReflections, rocks, bladeHeight, bladeCover } from './hero-park-terrace.js';
import { floorBay, roofBay, bridgesOf, floorHeight } from './hero-park-city.js';
import { pix, air } from './hero-park-mat.js';
import { warm } from './hero-park-plants.js';
import { loadFigures } from './hero-park-people.js';
import { createBlades } from './hero-park-blades.js';

export const X0 = 34 * BAY;
const BAYS3 = HEROES.find(h => h.id === 'park').bays;
export const views = [
  // `day` is the day of the year: low winter sun, in front of a camera that looks towards the sea
  { id: 'park', name: 'Terrace park', X: X0 + 266, y: 305.6, z: 80, yaw: 183, pitch: 3.5, hour: 15.5, day: 355, fov: 42 },
  { id: 'pool', name: 'Long pool', X: X0 + 257, y: 303.2, z: 61.7, yaw: 188, pitch: 6, hour: 14.3, day: 355, fov: 46 },
];

export async function create(ctx) {
  if (ctx.params?.has('day')) ctx.env.day = +ctx.params.get('day');       // lets a test shot pick the season
  air.uniforms.uFake = { value: ctx.params?.has('parkdesert') ? 1 : 0 };
  warm(); rocks();
  const figures = await loadFigures(ctx).catch(e => { ctx.problem?.('hero-park people', e); return null; });
  ctx.chunks.extraGround.push((X, z, ymax) => { const a = X - X0; if (a < -70 || a > 350) return null; if (ymax > 280 && ymax < 330 && z > 40) return parkGround(a, z); if (ymax < 40 && Math.abs(z) < 44) return floorHeight(a, z); return null; });
  const blades = createBlades(ctx, X0, bladeHeight, bladeCover);
  // Shadows of small things matter only in the sharp map round the visitor, trees not in the widest one.
  const hold = max => ({ before(r, o, c, sc) { this.userData.drawn = this.isInstancedMesh ? this.count : 0; if (sc.right > max && this.isInstancedMesh) this.count = 0; }, after() { if (this.isInstancedMesh) this.count = this.userData.drawn; } });
  const small = hold(60), wide = hold(400), seen = new WeakSet();
  function trimShadows() {
    for (const i of BAYS3) { const c = ctx.chunks.live.get(i); if (!c || seen.has(c.group)) continue; seen.add(c.group);
      for (const o of c.group.children) if (o.isInstancedMesh && o.castShadow) { const h = o.userData.reach !== undefined ? small : wide; o.onBeforeShadow = h.before; o.onAfterShadow = h.after; } }
  }
  function buildBay(i, lod) {
    const j = BAYS3.indexOf(i); if (j < 0) return null;
    const core = j * BAY, S = new Site(core, lod, figures), bridges = planOf(i).bridges;
    for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) deck(S.level(k), k, s, core - 70, core + 70, k === 3 && s > 0 ? { topTo: 44 } : {});
    for (const s of [-1, 1]) for (let k = 0; k <= 4; k++) {
      S.level(k); if (k === 3 && s > 0) terrace(S, j, core, figures); else storey(S, k, s, core, 311 + i * 13);
      if (k) boulevard(S, k, s, core, 97 + i, bridges);
    }
    floorBay(S, core, i); roofBay(S, core, i); bridgesOf(S, core, bridges, i); if (lod < 2) panes(S, core);
    return S.part();
  }
  return { name: 'hero-park', heroes: ['park'], buildBay, update() {
    blades.update(); trimShadows();
    setReflections(X0 - U.uOriginX.value); air.uniforms.uClear.value = ctx.systems.exterior ? 1 : 0;
  } };
}
export { pix, rng };
