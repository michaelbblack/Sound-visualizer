// Everything outside the canyon: the mirrored walls, the desert, the Red Sea.
//
// Design. The idea is one straight line that knows nothing of the land, set down
// in a land that is all history. Three characters meet it on the way inland:
//   the coast    a crescent lagoon round an islet of old reef, tan marl knolls
//                with salt at the water's edge, a dark belt of mangrove by the canal;
//   the granite  brown, jointed crags that crowd a pale wadi beside the wall, cut
//                by near-black dolerite dykes, with boulders and scree at the foot;
//   the plateau  long dunes of orange sand and low dark mesas.
// Forms: everything natural is stepped, split or worn; the wall alone is flat. It
// is a sheet of coated glass a shade greyer and greener than the sky it returns,
// ruled by a floor line every 20 m and a joint every 70, with a dusty foot and a
// hard top edge, so that it reads as a made thing at any distance.
// Light: low sun, warm on the rock and the doubled ranges in the glass, against
// blue shade; after sunset, short runs of amber rooms where the mirror is dark.
// Scale: shade roofs of folded sheet on timber posts, and people walking to them.
//
//   exterior-geo.js     the height function (GLSL and JS)
//   exterior-ground.js  height maps, ground/sea/mirror shading shared by all of them
//   exterior-land.js    terrain, sea, scrub and stones
//   exterior-wall.js    glass, coping, cavity steel
import * as THREE from 'three';
import { X_WEST, X_EAST, HALF, GLASS_IN, HEIGHT } from '../config.js';
import { createMaps } from './exterior-ground.js';
import { createLand } from './exterior-land.js';
import { createWall } from './exterior-wall.js';
import { landHeight, shoreDistance, SEA_Y } from './exterior-geo.js';

export { landHeight, shoreDistance };

export const views = [
  { id: 'crags', group: 'At the edges', name: 'Wadi between rock and mirror', note: 'Granite, dark dykes, and the same range again in the glass', X: 92927, y: -.4, z: 366, yaw: -9, pitch: 2, hour: 16.8, fov: 58 },
  { id: 'range', group: 'At the edges', name: 'Evening in the granite', note: 'The wall doubling a range at kilometre 92', X: 92250, y: 98, z: 460, yaw: -22, pitch: 1, hour: 17.5, fov: 60, mode: 'drone' },
  { id: 'morning', group: 'At the edges', name: 'Edge of the shadow', note: 'Half past nine: the wall shades the wadi, not the rock', X: 93760, y: 0, z: -318, yaw: -18, pitch: 7, hour: 9.5, fov: 55 },
  { id: 'lagoon', group: 'At the edges', name: 'Lagoon at the west end', note: 'A crescent of shallow water below the northern wall', X: -1250, y: 190, z: -2050, yaw: 48, pitch: -7, hour: 16.9, fov: 58, mode: 'drone' },
  { id: 'dusk', group: 'At the edges', name: 'Shade roof at dusk', note: 'The first lamps behind 500 m of glass', X: 4718.5, y: 7.8, z: 699, yaw: -45, pitch: 9, hour: 18.0, fov: 62 },
];

// those on foot stand on the ground, so that a change to the land cannot bury them
for (const v of views) if (v.mode !== 'drone') v.y = landHeight(v.X, v.z);

export async function create(ctx) {
  const maps = createMaps(ctx), land = createLand(ctx), wall = createWall(ctx), root = new THREE.Group();
  root.name = 'exterior'; root.add(land.root, wall.root); ctx.scene.add(root);

  const inCanal = (X, z) => X > -2600 && X <= X_WEST && Math.abs(z) < 75;
  ctx.chunks.extraGround.push((X, z) => {
    if (X >= X_WEST && X <= X_EAST && Math.abs(z) < HALF || inCanal(X, z)) return null;
    const h = landHeight(X, z); return h < SEA_Y + .1 ? null : h;
  });
  // the glass is solid from both sides; the coping doubles as the roof's outer parapet
  ctx.chunks.extraSolid.push((X, y, z, r) => X > X_WEST - r && X < X_EAST + r && y < HEIGHT + .8 && Math.abs(z) > GLASS_IN - r && Math.abs(z) < HALF + r
    || y < HEIGHT + .8 && X > X_EAST - 2.5 - r && X < X_EAST + r && Math.abs(z) < HALF + r);
  ctx.chunks.extraSolid.push((X, y, z, r) => Math.abs(z) > 150 && ctx.player.mode !== 'drone' && land.solid(X, y, z, r));      // boulders

  return {
    name: 'exterior', buildVariant: wall.buildVariant, landHeight, shoreDistance, seaY: SEA_Y, maps,
    update(dt) {
      const p = ctx.player; root.visible = p.y > -20 || ctx.forceWorld === true; if (!root.visible) return;
      maps.update(p.X, p.z); land.update(p.X, p.y, p.z); wall.update(dt);
    },
  };
}
