// The inhabited masses of The Line: levels 0 to 4 on both sides, from the canyon to the
// inside of the outer glass. Massing in buildings-layout.js, geometry in buildings-facade.js,
// buildings-relief.js and buildings-geo.js, surfaces and rooms in buildings-material.js.
//
// For other modules (all bay-local, all per variant):
//   terraces(v) -> [{ x, y, z, w, d, level }]        planted upward faces; z is signed
//   ledges(v)   -> [{ x0, x1, y, z, side, level }]   edges facing the canyon where vines hang
// In harbour bays ignore entries with level 0; gate bays have none.
import { M } from '../materials.js';
import { plan } from '../layout.js';
import { FACE, GLASS_IN } from '../config.js';
import { massing } from './buildings-layout.js';
import { buildLevel, buildFar, roofHouse } from './buildings-facade.js';
import { detail } from './buildings-relief.js';
import { writers as W } from './buildings-geo.js';
import { facadeMaterial, signMaterial } from './buildings-material.js';
export { terraces, ledges } from './buildings-layout.js';

export function create(ctx) {
  const tier = ctx?.q?.name || 'high', low = tier === 'low'; detail.fine = !low;
  const facade = facadeMaterial(), sign = signMaterial();
  return { name: 'buildings', buildVariant(v, lod, kind) {
    if (kind === 'gate') return null;
    for (const w of Object.values(W)) w.reset();
    const solid = [], walk = [], meshes = [], levels = massing(v).levels;
    const add = (w, material, o) => { const geometry = w.geometry(material !== facade); if (geometry) meshes.push({ geometry, material, ...o }); w.reset(); };
    for (let k = 0; k < 5; k++) {
      if (kind === 'harbour' && !k) continue;
      for (const L of levels) if (L.k === k) lod > 2 ? buildFar(L) : buildLevel(L, low ? Math.min(2, lod + 1) : lod, lod ? null : solid);   // the low tier is one step coarser throughout
      // the fine relief, frames and railings of this level: only while the visitor is near its height
      const band = { y0: k * 100, y1: k * 100 + 84, reach: low ? 40 : !lod ? 100 : tier === 'high' ? 130 : 60 };
      add(W.fine, facade, { cast: false, ...band }); add(W.rail, M.glassRail, { cast: false, receive: false, order: 4, ...band });
    }
    if (lod < 3) roofHouse(lod);
    add(W.mass, facade, { cast: lod < (low ? 1 : 3) }); add(W.sign, sign, { cast: false });
    if (!lod) for (const p of plan(v).portals) walk.push({ x0: p.x0, x1: p.x1, z0: p.side > 0 ? FACE - .1 : -GLASS_IN, z1: p.side > 0 ? GLASS_IN : .1 - FACE, y: p.level * 100 });
    if (!lod) for (const L of massing(v).levels) if (L.k || kind === 'std') { const s = L.side; walk.push({ x0: -70, x1: 70, z0: s > 0 ? FACE - .1 : -FACE - 3, z1: s > 0 ? FACE + 3 : .1 - FACE, y: L.k * 100 }); }
    return { meshes, walk, solid };
  } };
}
