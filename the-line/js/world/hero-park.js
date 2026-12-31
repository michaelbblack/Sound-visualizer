// The park district, bays 34 to 36 (X 4690 to 5110): a rolling lawn terrace 300 m up on the
// south side, under a hanging mass of steel cuboids, running out to the glass and the desert.
import { HEROES, planOf } from '../layout.js';
import { BAY } from '../config.js';
import { U } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { Site, deck, storey, boulevard, panes } from './hero-park-site.js';
import { terrace, parkGround, setReflections, rocks } from './hero-park-terrace.js';
import { floorBay, roofBay, bridgesOf, floorHeight } from './hero-park-city.js';
import { pix, air } from './hero-park-mat.js';
import { warm } from './hero-park-plants.js';
import { loadFigures, Crowd } from './hero-park-people.js';

export const X0 = 34 * BAY;
const BAYS3 = HEROES.find(h => h.id === 'park').bays;
export const views = [
  // `day` is the day of the year: the published view has a low sun to the right of a camera that looks
  // inland, which this latitude and bearing only give in winter (about 15 degrees up at 08:20 solar time)
  { id: 'park', name: 'Terrace park', X: X0 + 14, y: 306.3, z: 66, yaw: .6, pitch: 3.2, hour: 8.25, day: 355, fov: 40.1 },
  { id: 'pool', name: 'Pool garden', X: X0 + 296, y: 302, z: 86, yaw: 222, pitch: 9, hour: 9.4, day: 355, fov: 44 },
];

export async function create(ctx) {
  if (ctx.params?.has('day')) ctx.env.day = +ctx.params.get('day');       // lets a test shot pick the season
  air.uniforms.uFake = { value: ctx.params?.has('parkdesert') ? 1 : 0 };
  const open = ctx.params?.has('parkopen');
  warm(); rocks();
  const figures = await loadFigures(ctx).catch(e => { ctx.problem?.('hero-park people', e); return null; });
  ctx.chunks.extraGround.push((X, z, ymax) => { const a = X - X0; if (a < -70 || a > 350) return null; if (ymax > 280 && ymax < 330 && z > 40) return parkGround(a, z); if (ymax < 40 && Math.abs(z) < 44) return floorHeight(a, z); return null; });
  function buildBay(i, lod) {
    const j = BAYS3.indexOf(i); if (j < 0) return null;
    const core = j * BAY, S = new Site(core, lod), bridges = planOf(i).bridges; S.crowd = new Crowd(figures);
    for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) deck(S, k, s, core - 70, core + 70, k === 3 && s > 0 ? { topTo: 44 } : {});
    for (const s of [-1, 1]) for (let k = 0; k <= 4; k++) {
      if (k === 3 && s > 0) terrace(S, j, core, figures); else storey(S, k, s, core, 311 + i * 13);
      if (k) boulevard(S, k, s, core, 97 + i, bridges);
    }
    floorBay(S, core, i); roofBay(S, core, i); bridgesOf(S, core, bridges, i); if (lod < 2) panes(S, core);
    return S.part();
  }
  return { name: 'hero-park', heroes: ['park'], buildBay, update() {
    setReflections(X0 - U.uOriginX.value); air.uniforms.uClear.value = ctx.systems.exterior ? 1 : 0;
    // test hook (&parkopen=1): the mullions and braces of the outer wall left out, as proposed to its owner
    if (open) for (let i = 30; i < 44; i++) for (const o of ctx.chunks.live.get(i)?.group.children || []) if (o.geometry.boundingBox === null && o.geometry.userData.shared && !o.isInstancedMesh && o.geometry.index?.count > 500) o.visible = false;
  } };
}
export { pix, rng };
