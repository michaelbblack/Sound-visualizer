// Everything outside the canyon: the mirrored walls, the desert, the Red Sea.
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

  return {
    name: 'exterior', buildVariant: wall.buildVariant, landHeight, shoreDistance, seaY: SEA_Y,
    update(dt) {
      const p = ctx.player; root.visible = p.y > -20 || ctx.forceWorld === true; if (!root.visible) return;
      maps.update(p.X, p.z); land.update(p.X, p.y, p.z); wall.update(dt);
    },
  };
}
