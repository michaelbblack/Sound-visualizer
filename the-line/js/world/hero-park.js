// The park district, bays 34 to 36 (X 4690 to 5110), 300 m up on the south side.
//
// DESIGN: "THE SHORE"
// Idea.      The one place where the building lets go of its inner wall. Between two boulevards the city is taken out
//            for 420 m and the ground falls, step by step, from the canyon to a long sheet of water at the glass:
//            a beach facing the desert, 300 m up. You sit on the steps and look out; the canyon breathes behind you.
// Forms.     Three fan vaults, one on each concrete core. The core is the trunk; 56 stone ribs climb it, lean out, fork
//            once and carry a shell of timber laths. Neighbouring fans meet in pointed arches 140 m wide and 78 m high,
//            open to both sides. Below, fourteen seat-high steps of rammed earth follow wandering contour lines: wide
//            where people lie on grass, tight where they sit. One level ring walk leaves the upper ground, crosses the
//            falling land and hangs over the pool under the first arch. A runnel falls down every step.
// Materials. Pale cast stone ribs, warm timber laths with dark gaps, rammed earth in ochre and rust courses, silvered
//            boardwalk, still water. Desert planting: date palms, flat acacias, olives, agave, drifts of red and white.
//            The storeys around it answer with balconies whose edges swell and fall back like a shell.
// Light.     The low sun comes straight in through 78 m of glass, warms ribs and steps, and is thrown up by the pool as
//            slow nets on the timber. The laths hold true darks between them; cool sky light fills from the canyon side.
//            At night lamps wash up the trunks and small lights mark where ribs and rings cross.
//
// Files: hero-park-shape (the vault's formula), -vault (fans, end walls), -land (steps, pool, ring, planting, people),
// -site (bay writer, ordinary storeys), -city (floor, roof, bridges), -mat, -plants, -people, -blades, -water, -geo,
// -fold (few draws from many plants and people), -window (the great pane at the desert side).
import { HEROES, planOf } from '../layout.js';
import { BAY } from '../config.js';
import { Site, deck, storey, boulevard, panes } from './hero-park-site.js';
import { terrace, parkGround, bladeHeight, bladeCover } from './hero-park-land.js';
import { floorBay, roofBay, bridgesOf, floorHeight } from './hero-park-city.js';
import { air } from './hero-park-mat.js';
import { ranges } from './hero-park-fold.js';
import { openWindow } from './hero-park-window.js';
import { warm } from './hero-park-plants.js';
import { loadFigures } from './hero-park-people.js';
import { createBlades } from './hero-park-blades.js';

export const X0 = 34 * BAY;
const BAYS3 = HEROES.find(h => h.id === 'park').bays;
export const views = [
  { id: 'park', name: 'The Shore', X: X0 + 186, y: 295.3, z: 84, yaw: 186, pitch: 15, hour: 13.2, fov: 68 },
  { id: 'park-arch', name: 'The Shore, from across the canyon', X: X0 + 66, y: 301.8, z: -27.3, yaw: 88, pitch: 14, hour: 14.6, fov: 74 },
  { id: 'park-ring', name: 'Ring walk', X: X0 + 100, y: 301.75, z: 74.5, yaw: 166, pitch: 9, hour: 16.2, fov: 64 },
  { id: 'park-runnel', name: 'The runnel', X: X0 + 205.5, y: 301.0, z: 58.5, yaw: 104, pitch: -9, hour: 14.2, fov: 62 },
  { id: 'park-steps', name: 'Steps to the water', X: X0 + 267, y: 301.7, z: 63.5, yaw: 166, pitch: 3, hour: 12.8, fov: 66 },
];

export async function create(ctx) {
  if (ctx.params?.has('day')) ctx.env.day = +ctx.params.get('day');       // lets a test shot pick the season
  air.uniforms.uFake = { value: ctx.params?.has('parkdesert') ? 1 : 0 };
  warm(ctx.q.name === 'high' ? 1 : .62);
  const figures = await loadFigures(ctx).catch(e => { ctx.problem?.('hero-park people', e); return null; });
  ctx.chunks.extraGround.push((X, z, ymax) => { const a = X - X0; if (a < -70 || a > 350) return null; if (ymax > 280 && ymax < 330 && z > 44) return parkGround(a, z, ymax); if (ymax < 40 && Math.abs(z) < 44) return floorHeight(a, z); return null; });
  const blades = createBlades(ctx, X0, bladeHeight, bladeCover);
  // What is drawn of each folded mesh: light models a bay away and in the shadow maps, small things only in the sharp
  // map, and nothing in it from a storey the visitor is not on. See hero-park-fold.js.
  const seen = new WeakMap(), here = (o, reach = 90) => Math.abs(o.geometry.userData.mid - ctx.player.y) < reach;
  function hook() { for (const i of BAYS3) { const c = ctx.chunks.live.get(i); if (!c || seen.has(c.group)) continue; const own = c.group.children.filter(o => o.userData.mod === 'hero-park'); seen.set(c.group, own); const far = () => Math.abs(ctx.player.X - i * BAY) > 90; for (const o of own) ranges(o, far, here); } }
  // On the shore the ground itself hides the storeys below: the lowest thing in sight is on the line from the eye over the
  // canyon edge to the far glass. What tops out under that line is not drawn. chunks.js owns `visible`, so this uses layers. The
  // lower storeys' architecture still goes into the wide shadow map, which the haze outside the glass reads: see ranges().
  const EDGE_Z = 26, UPPER = 300, BED = 290, MARGIN = 2;      // BED: just under the pool, the lowest thing on the shore itself
  function lowest() {
    const p = ctx.player, a = p.X - X0, e = p.y + p.eye; if (a < -70 || a > 350 || p.z < EDGE_Z + 8 || p.z > 97 || e < 294 || e > 380) return -1e9;
    return Math.min(BED, e - (e - UPPER) * (p.z + 100) / (p.z - EDGE_Z) - MARGIN);
  }
  function hideBelow() { const y = lowest(); for (const i of BAYS3) { const c = ctx.chunks.live.get(i), own = c && seen.get(c.group); if (own) for (const o of own) { const below = o.userData.top < y; if (o.geometry.userData.layers) o.userData.below = below; else o.layers.mask = below ? 0 : 1; } } }
  let open = false;
  function buildBay(i, lod) {
    const j = BAYS3.indexOf(i); if (j < 0) return null;
    const core = j * BAY, S = new Site(core, lod, figures), bridges = planOf(i).bridges;
    for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) deck(S.level(k), k, s, core - 70, core + 70, k === 3 && s > 0 ? { topTo: 44 } : {});
    for (const s of [-1, 1]) for (let k = 0; k <= 4; k++) {
      S.level(k); if (k === 3 && s > 0) terrace(S, core); else storey(S, k, s, core, 311 + i * 13);
      if (k) boulevard(S, k, s, core, 97 + i, bridges);
    }
    floorBay(S, core, i); roofBay(S, core, i); bridgesOf(S, core, bridges, i); if (lod < 2) panes(S, core);
    return S.part();
  }
  return { name: 'hero-park', heroes: ['park'], buildBay, update() {
    blades.update(); hook(); hideBelow(); if (!open) open = openWindow(ctx);
    air.uniforms.uClear.value = ctx.systems.exterior ? 1 : 0;
  } };
}
