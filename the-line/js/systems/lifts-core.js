// The concrete lift cores, the sideways lanes in the deck zone and the crossover
// beams, as static geometry per bay variant.
import { M } from '../materials.js';
import { LANE_DY, LANE_Z, EDGE } from '../config.js';
import { Geo, F, materials } from './lifts-kit.js';

export const SHAFTS = [-5.85, -2.75, 2.75, 5.85];     // shaft centres, bay-local x
export const CALL = 1;                                // the shaft kept free for passengers who call a cabin
export const CAR_Z = 45.5;                            // cabin centre |z| in the shaft
export const CABIN = { hx: 1.3, hz: 1.2, h: 2.7 };
export const LANE_FLOOR = LANE_DY - CABIN.h / 2;      // cabin floor in the lane, relative to the deck top
export const TOP = 505, HALL = 4.3;
const Y0 = LANE_DY - 1.75, Y1 = LANE_DY + 1.85;       // slot through the deck, relative to deck top
/** Level (1..5) at which this variant has a beam across the canyon at the core, or 0. */
export const crossLevel = v => [3, 1, 4, 2, 5, 3, 1, 5, 2, 4, 3, 1][v % 12];

export function buildCore(v, lod, kind) {
  if (kind === 'gate' || lod > 2) return null;
  const C = new Geo(), K = new Geo(), G = new Geo(), S = new Geo(), T = new Geo(), { kit, concrete, sign, signs } = materials();
  const solid = [], TONE = [.74, .70, .63, .85, 0, 0, 0]; C.fin = TONE;
  for (const s of [-1, 1]) {
    for (const g of [C, K, G, S, T]) g.side = s;
    if (lod === 2) { farCore(C, K); continue; }
    core(lod, C, K, G, S, T, signs, kind);
    lane(lod, C, K);
    const Z = (a, b) => s > 0 ? { z0: a, z1: b } : { z0: -b, z1: -a };
    solid.push({ x0: -9, x1: 9, y0: -3, y1: TOP, ...Z(47.1, 62) });
    for (const x of [-1, 1]) solid.push({ x0: Math.min(x * 7.6, x * 9), x1: Math.max(x * 7.6, x * 9), y0: -3, y1: TOP, ...Z(44, 47.1) });
  }
  const L = crossLevel(v); for (const g of [C, K, G, S, T]) g.side = 1; if (L) beam(K, L * 100, lod);
  const meshes = [[C, concrete, lod < 2], [K, kit, lod < 1], [T, M.timber, false], [S, sign, false, 3], [G, M.glassClear, false, 4]].filter(m => !m[0].empty).map(([g, material, cast, order]) => ({ geometry: g.build(), material, cast, order }));
  return { meshes, solid };
}

/** 600 m and beyond: a concrete slab with four dark glazed strips. */
function farCore(C, K) {
  C.box(-9, 9, 0, TOP, 44.4, 62, C.fin, 'y'); const glass = [.10, .14, .16, .25, .3, 0, 0];
  for (let k = 0; k < 5; k++) for (const x of SHAFTS) K.quad([x + 1.5, k * 100 + 9, 44.2], [x - 1.5, k * 100 + 9, 44.2], [x - 1.5, k * 100 + 84, 44.2], [x + 1.5, k * 100 + 84, 44.2], glass);
  for (let k = 0; k < 6; k++) K.quad([8.6, k * 100, 44.1], [-8.6, k * 100, 44.1], [-8.6, k * 100 + HALL, 44.1], [8.6, k * 100 + HALL, 44.1], F.soft);
}

function core(lod, C, K, G, S, T, signs, kind) {
  const fine = lod === 0;
  // tower body and the walls that divide the shafts
  C.box(-9, 9, -3, TOP - 1.2, 47.25, 62, C.fin, 'yYZ'); C.box(-9, 9, -3, TOP - 1.2, 61.99, 62, C.fin, 'yYz');
  for (const x of [-1, 1]) {
    const a = Math.min(x * 7.55, x * 9), b = Math.max(x * 7.55, x * 9), n0 = Math.min(x * 7.85, x * 8.7), n1 = Math.max(x * 7.85, x * 8.7);
    // end wall with a service niche: inner cheek, outer pier, back of niche
    C.box(a, n0, -3, TOP - 1.2, 44, 47.3, C.fin, 'yYZ'); C.box(n1, b, -3, TOP - 1.2, 44, 47.3, C.fin, 'yYZ'); C.box(n0, n1, -3, TOP - 1.2, 44.55, 44.6, C.fin, 'xXyYZ');
    const pipes = [[8.05, .1, F.bronze], [8.3, .085, F.steel], [8.52, .065, F.white]];
    for (const [px, r, f] of pipes) for (let k = 0; k < 5; k++) K.rod('y', k * 100 + 8.7, k * 100 + 84, x * px, -44.33, r, f, fine ? 8 : 4);
    if (fine) for (let y = 12; y < 500; y += 4) if (y % 100 < 84) K.box(n0, n1, y, y + .09, 44.26, 44.5, F.steelDark);
    if (fine) for (let k = 0; k < 5; k++) for (let y = 24; y < 80; y += 28) K.box(n0 + .04, n1 - .04, k * 100 + y, k * 100 + y + 1.6, 44.1, 44.3, F.steelDark);   // valve cabinets
  }
  C.box(-9, 9, TOP - 1.2, TOP, 43.4, 62.3); K.box(-9.06, 9.06, TOP, TOP + .1, 43.34, 62.36, F.bronze);
  for (const x of [-4.3, 4.3]) C.box(x - .1, x + .1, -3, TOP - 1.2, 44.15, 47.3, C.fin, 'yYZ');
  // stair behind the centre pier: jambs, back wall, flights and a lit landing every 4 m
  for (const x of [-1, 1]) C.box(Math.min(x * .95, x * 1.2), Math.max(x * .95, x * 1.2), -3, TOP - 1.2, 44, 47.3, C.fin, 'yYZ');
  const y1 = 501; for (let y = 0, n = 0; y < y1; y += 4, n++) {
    if (y % 100 > 80 || y % 100 < 8) continue;      // hidden by the deck, or behind the lobby header
    const r = n % 2 ? 1 : -1; if (fine) {
      K.quad([r * -.95, y, 44.9], [r * .95, y + 2, 44.9], [r * .95, y + 2.22, 44.9], [r * -.95, y + .22, 44.9], F.concrete); K.quad([r * .95, y + 2, 44.9], [r * -.95, y, 44.9], [r * -.95, y + .22, 44.9], [r * .95, y + 2.22, 44.9], F.concrete);
      K.bar([r * -.95, y + 1.15, 44.75], [r * .95, y + 3.15, 44.75], .02, F.bronze);
      K.quad([-r * -.95, y + 2, 46], [-r * .95, y + 4, 46], [-r * .95, y + 4.22, 46], [-r * -.95, y + 2.22, 46], F.concrete); K.quad([-r * .95, y + 4, 46], [-r * -.95, y + 2, 46], [-r * -.95, y + 2.22, 46], [-r * .95, y + 4.22, 46], F.concrete);
      K.box(-.95, .95, y + 3.7, y + 3.76, 46.9, 47.2, F.soft, 'xXZ'); }
    K.box(-.95, .95, y - .1, y + .1, 44.3, 44.5, F.steelDark, 'xXZ');
  }
  // four panoramic shafts: guide rail, light line, glazing with transoms, dark sides
  for (const x of SHAFTS) for (let k = 0; k < 6; k++) {
    const a = k * 100 + HALL + 4.4, b = k < 5 ? k * 100 + 84 : 0;
    K.box(x - .42, x + .42, k * 100 - (k ? 0 : 3), Math.min(TOP - 2, k * 100 + 100), 47.02, 47.25, F.steelDark, 'yYZ');
    for (const e of [-1, 1]) K.box(x + e * .28 - .09, x + e * .28 + .09, k * 100 - (k ? 0 : 3), Math.min(TOP - 2, k * 100 + 100), 46.97, 47.03, fine ? F.coilY : F.bronzeDark, 'yYZ');
    if (k < 5) {
      for (const e of [-1, 1]) K.box(x + e * 1.5 - .035, x + e * 1.5 + .035, a, b, 44.02, 44.16, F.steelDark, 'yY');
      if (fine) K.box(x + 1.44, x + 1.48, a, b, 46.6, 46.7, F.soft, 'yY');
      G.quad([x + 1.5, a, 44.08], [x - 1.5, a, 44.08], [x - 1.5, b, 44.08], [x + 1.5, b, 44.08]);
      for (let y = 12; y < 84; y += fine ? 4 : 12) K.box(x - 1.5, x + 1.5, k * 100 + y - .04, k * 100 + y + .04, 43.98, 44.12, F.steelDark, 'xX');
    }
  }
  // lobbies on every ground
  for (let k = 0; k <= 5; k++) {
    const y = k * 100;
    if (k) {    // concrete front through the deck, open only at the transfer slot
      C.box(-7.55, 7.55, y + Y1, y, 44, 44.12, C.fin, 'xX'); C.box(-7.55, 7.55, y - 16, y + Y0, 44, 44.12, C.fin, 'xX');
    }
    const top = k === 5 ? TOP - 1.2 : y + HALL + 4.4;
    lobby(y, k, top, fine, K, C, S, T, signs, kind);
  }
}

function lobby(y, k, top, fine, K, C, S, T, signs, kind) {
  if (k < 5) C.box(-7.86, 7.86, y + HALL, top, 43.9, 44.16, C.fin, ''); // header that carries the level number
  else C.box(-7.86, 7.86, y + HALL - .4, top, 43.9, 44.16, C.fin, 'Y');
  const h = k === 5 ? 3.55 : HALL - .32;
  // canopy: thin steel edge, timber soffit, two light lines
  K.box(-9, 9, y + h + .06, y + h + .3, 40.6, 43.95, F.steelDark, 'Zy'); K.box(-9.05, 9.05, y + h - .02, y + h + .32, 40.52, 40.62, F.bronze);
  T.quad([-9, y + h + .06, 40.6], [9, y + h + .06, 40.6], [9, y + h + .06, 43.95], [-9, y + h + .06, 43.95]);
  for (const z of [41.5, 43.3]) K.box(-8.4, 8.4, y + h, y + h + .05, z - .04, z + .04, F.lamp, 'Y');
  // door wall: bronze jambs, dark head, glass sidelights
  for (const x of SHAFTS) {
    for (const e of [-1, 1]) { K.box(x + e * .9 - .1, x + e * .9 + .1, y, y + h, 43.92, 44.2, F.bronze, 'yY'); K.box(x + e * 1.27 - .28, x + e * 1.27 + .28, y, y + h, 44.02, 44.16, F.steelDark, 'yY'); }
    K.box(x - .8, x + .8, y + 2.3, y + h, 43.96, 44.2, F.steelDark, 'Y'); K.box(x - .55, x + .55, y + 2.52, y + 2.86, 43.93, 43.97, F.black, 'Z');
    K.box(x - 1.0, x + 1.0, y, y + .012, 43.7, 44.3, F.steel, 'y');                                             // threshold
    if (fine) { signs.write(S, [k], x + .28, y + 2.6, 43.915, .17, F.lamp); K.box(x - .5, x + .5, y + 2.92, y + 2.95, 43.94, 43.97, F.soft, 'Z'); }
  }
  for (const x of [-1, 1]) K.box(Math.min(x * 1.2, x * 0), Math.max(x * 1.2, x * 0), y, y + h, 43.96, 44.2, F.bronzeDark, 'yY');
  if (fine) {   // call post and grounds directory between the doors
    K.box(-.34, .34, y + .75, y + 2.05, 43.90, 43.97, F.black, 'Z'); K.box(-.30, .30, y + .72, y + .74, 43.88, 43.97, F.lamp, 'Z');
    for (let n = 0; n < 6; n++) { const f = n === k ? F.lamp : [.8, .8, .78, .5, 0, .5, 0]; signs.write(S, n ? [n * 100, 'm'] : ['GROUND'], .22, y + .88 + n * .19, 43.895, .08, f, -1); if (n === k) K.box(-.30, -.26, y + .86 + n * .19, y + .98 + n * .19, 43.885, 43.9, F.green, 'Z'); }
    K.box(-8.6, 8.6, y + .004, y + .014, 40.8, 40.86, F.lamp, 'y');
  }
  const ink = [.05, .045, .04, .6, 0, 0, 0];
  if (k < 5) { signs.write(S, [k], 6.9, y + HALL + .95, 43.87, 2.5, ink, -1); signs.write(S, k ? ['LEVEL', k * 100, 'm'] : kind === 'harbour' ? ['MARINA', 'QUAY'] : ['CANYON', 'GROUND'], 4.7, y + HALL + 2.75, 43.87, .7, ink, -1); signs.write(S, ['CORE', 'bay'], 4.7, y + HALL + 1.6, 43.87, .7, ink, -1); signs.write(S, ['مصاعد'], -6.9, y + HALL + 1.75, 43.87, .8, ink, 1); }
  else signs.write(S, ['ROOF', 500, 'm', 'CORE', 'bay'], 0, y + 3.95, 43.87, .4, ink);
}

function lane(lod, C, K) {
  const fine = lod === 0, z0 = EDGE + .3, z1 = LANE_Z + 1.72;
  for (let k = 1; k <= 5; k++) {
    const y = k * 100, a = y + Y0, b = y + Y1;
    // guideway trough: grating floor, ceiling, back wall of steel panels with two stator rails
    K.box(-70, 70, a - .14, a, z0, z1, F.steelDark, 'xX'); K.box(-70, 70, b, b + .14, z0, z1, F.steelDark, 'xX');
    for (const [x0, x1] of [[-70, -8], [8, 70]]) {
      K.quad([x1, a, z1 + .3], [x0, a, z1 + .3], [x0, b, z1 + .3], [x1, b, z1 + .3], F.steel);
      if (fine) for (let x = x0 + 2; x < x1; x += 4) K.box(x - .06, x + .06, a, b, z1 + .1, z1 + .3, F.steelDark, 'yYZ');
    }
    for (const dy of [-1.2, -.55]) { K.box(-70, 70, y + LANE_DY + dy - .11, y + LANE_DY + dy + .11, z1 - .02, z1 + .1, F.steelDark, 'xX'); K.box(-70, 70, y + LANE_DY + dy - .07, y + LANE_DY + dy + .07, z1 - .06, z1 - .02, fine ? F.coilX : F.bronzeDark, 'xXZ'); }
    K.box(-70, 70, b - .05, b, z1 - .25, z1 - .18, F.lamp, 'xXY');
    // slot from the lane back to the shafts
    K.box(-8, 8, a - .14, a, z1, 44.2, F.steelDark, 'xX'); K.box(-8, 8, b, b + .14, z1, 44.2, F.steelDark, 'xX');
    for (const e of [-1, 1]) C.box(Math.min(e * 8, e * 8.25), Math.max(e * 8, e * 8.25), a, b, z1, 44.2, C.fin, 'yY');
    for (const x of SHAFTS) { K.box(x - .3, x + .3, b - .16, b, z0, 47, F.steelDark, 'zZY'); K.box(x - .1, x + .1, b - .2, b - .16, z0, 47, F.bronzeDark, 'zZY'); if (fine) K.box(x + 1.5, x + 1.55, b - .05, b, z1 + .3, 44, F.lamp, 'zZY'); }
  }
}

/** A slim box girder over the canyon; cabins hang under it. */
function beam(K, y, lod) {
  const x = SHAFTS[CALL], b = y + Y1, h = EDGE + .6, st = F.steel, r = F.bronzeDark;
  const sec = [[-.55, .02], [.55, .02], [.95, .8], [.95, 1.5], [-.95, 1.5], [-.95, .8]];
  K.prism(sec.map(([u, w]) => [x + u, b + w]), 'z', -h, h, st); K.box(x - .3, x + .3, b - .16, b + .02, -h, h, F.steelDark, 'zZY'); K.box(x - .1, x + .1, b - .2, b - .16, -h, h, r, 'zZY');
  for (const e of [-1, 1]) K.box(x + e * .97 - .02, x + e * .97 + .02, b + .95, b + 1.0, -h, h, F.lamp, 'zZ');
  if (!lod) for (let z = -24; z <= 24; z += 6) K.box(x - 1.0, x + 1.0, b + .74, b + 1.56, z - .06, z + .06, F.steelDark);
}
