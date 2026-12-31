// The concrete lift cores, the sideways lanes in the deck zone and the crossover
// beams, as static geometry per bay variant.
import { M } from '../materials.js';
import { LANE_DY, LANE_Z, EDGE } from '../config.js';
import { Geo, F, lit, materials } from './lifts-kit.js';

export const SHAFTS = [-5.85, -2.75, 2.75, 5.85];     // shaft centres, bay-local x
export const CALL = 1;                                // the shaft kept free for passengers who call a cabin
export const CAR_Z = 45.5;                            // cabin centre |z| in the shaft
export const CABIN = { hx: 1.3, hz: 1.2, h: 2.7 };
export const LANE_FLOOR = LANE_DY - CABIN.h / 2;      // cabin floor in the lane, relative to the deck top
export const TOP = 505, HALL = 4.3;
const Y0 = LANE_DY - 1.75, Y1 = LANE_DY + 1.85;       // slot through the deck, relative to deck top
/** Level (1..5) at which this variant has a beam across the canyon at the core, or 0. */
export const crossLevel = v => [3, 1, 4, 2, 5, 3, 1, 5, 2, 4, 3, 1][v % 12];

/** lod 0 = a plain tower seen at every height + detail per level that is drawn only near the visitor's own height. */
export function buildCore(v, lod, kind, density = 1) {
  if (kind === 'gate' || lod > 2) return null;
  const C = new Geo(), K = new Geo(), G = new Geo(), B = new Geo(), { kit, concrete, sign, signs } = materials(), meshes = [], solid = [];
  const put = (g, material, cast, order, band) => { if (!g.empty) meshes.push({ geometry: g.build(), material, cast, order, ...band }); };
  C.fin = [.74, .70, .63, .85, 0, 0, 0];
  for (const s of [-1, 1]) {
    for (const g of [C, K, G]) g.side = s;
    if (lod === 2) { farCore(C, K); continue; }
    tower(C, K, G); for (let k = 1; k <= 5; k++) lane(k, K); if (lod) for (let k = 0; k <= 5; k++) farLobby(k, K);
    const Z = (a, b) => s > 0 ? { z0: a, z1: b } : { z0: -b, z1: -a };
    solid.push({ x0: -9, x1: 9, y0: -3, y1: TOP, ...Z(47.1, 62) });
    for (const x of [-1, 1]) solid.push({ x0: Math.min(x * 7.6, x * 9), x1: Math.max(x * 7.6, x * 9), y0: -3, y1: TOP, ...Z(44, 47.1) });
  }
  const L = crossLevel(v); if (L) beam(B, L * 100, lod);
  put(C, concrete, lod < 2); put(K, kit, false); put(B, kit, lod < 1); put(G, M.glassClear, false, 4);
  if (lod === 0) for (let k = 0; k <= 5; k++) {
    const D = new Geo(), E = new Geo(), T = new Geo(), S = new Geo(), y = k * 100, near = { y0: k ? y - 16 : 0, y1: Math.min(TOP, y + 84), reach: density > .8 ? 40 : 14 }, room = { y0: y, y1: y + 5, reach: 115 };
    for (const s of [-1, 1]) { for (const g of [D, E, T, S]) g.side = s; if (k < 5) shaftDetail(k, D); if (k) laneDetail(k, D); lobby(k, E, D, T, S, signs, kind); }
    put(D, kit, false, 0, near); put(T, M.timber, false, 0, near); put(S, sign, false, 3, near); put(E, kit, false, 0, room);
  }
  return { meshes, solid };
}

/** 600 m and beyond: a concrete slab with four dark glazed strips. */
function farCore(C, K) {
  C.box(-9, 9, 0, TOP, 44.4, 62, C.fin, 'y'); const glass = [.10, .14, .16, .25, .3, 0, 0];
  for (let k = 0; k < 5; k++) for (const x of SHAFTS) K.quad([x + 1.5, k * 100 + 9, 44.2], [x - 1.5, k * 100 + 9, 44.2], [x - 1.5, k * 100 + 84, 44.2], [x + 1.5, k * 100 + 84, 44.2], glass);
  for (let k = 0; k < 6; k++) K.quad([8.6, k * 100, 44.1], [-8.6, k * 100, 44.1], [-8.6, k * 100 + HALL, 44.1], [8.6, k * 100 + HALL, 44.1], F.soft);
}

/** Tower body, shaft walls, glazing and the parts of the lift shafts that read from far away. */
function tower(C, K, G) {
  const top = TOP - 1.2, face = (x0, x1, y0, y1, z, f) => K.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], f);   // a plate facing the canyon
  C.box(-9, 9, -3, top, 47.25, 62, C.fin, 'yY');
  for (const x of [-1, 1]) {
    const a = Math.min(x * 7.55, x * 9), b = Math.max(x * 7.55, x * 9), n0 = Math.min(x * 7.85, x * 8.7), n1 = Math.max(x * 7.85, x * 8.7);
    // end wall with a service niche: inner cheek, outer pier, back of niche
    C.box(a, n0, -3, top, 44, 47.3, C.fin, 'yYZ'); C.box(n1, b, -3, top, 44, 47.3, C.fin, 'yYZ'); C.box(n0, n1, -3, top, 44.55, 44.6, C.fin, 'xXyYZ');
    for (let k = 0; k < 5; k++) face(x * 8.05 - .08, x * 8.05 + .08, k * 100 + 8.7, k * 100 + 84, 44.42, F.bronze);
  }
  C.box(-9, 9, top, TOP, 43.4, 62.3); K.box(-9.06, 9.06, TOP, TOP + .1, 43.34, 62.36, F.bronze, 'y');
  for (const x of [-4.3, 4.3]) C.box(x - .1, x + .1, -3, top, 44.15, 47.3, C.fin, 'yYZ');
  for (const x of [-1, 1]) C.box(Math.min(x * .95, x * 1.2), Math.max(x * .95, x * 1.2), -3, top, 44, 47.3, C.fin, 'yYZ');   // stair jambs
  for (const x of SHAFTS) {
    face(x - .42, x + .42, -3, TOP - 2, 47.02, F.steelDark);
    for (let k = 0; k < 5; k++) { const a = k * 100 + HALL + 4.4, b = k * 100 + 84; face(x + 1.44, x + 1.48, a, b, 46.6, F.soft);
      for (const e of [-1, 1]) face(x + e * 1.5 - .035, x + e * 1.5 + .035, a, b, 44.02, F.steelDark); G.quad([x + 1.5, a, 44.08], [x - 1.5, a, 44.08], [x - 1.5, b, 44.08], [x + 1.5, b, 44.08]); }
  }
  for (let k = 0; k <= 5; k++) { const y = k * 100;
    if (k) { C.box(-7.55, 7.55, y + Y1, y, 44, 44.12, C.fin, 'xXyY'); C.box(-7.55, 7.55, y - 16, y + Y0, 44, 44.12, C.fin, 'xXyY'); }   // concrete front through the deck, open only at the transfer slot
    if (k < 5) C.box(-7.86, 7.86, y + HALL, y + HALL + 4.4, 43.9, 44.16, C.fin, 'xX'); else C.box(-7.86, 7.86, y + HALL - .4, top, 43.9, 44.16, C.fin, 'Y');   // header that carries the level number
    const h = canopyY(k); K.box(-9, 9, y + h + .08, y + h + .3, 40.62, 43.95, F.steelDark, 'Zyz'); K.box(-9.05, 9.05, y + h - .02, y + h + .32, 40.52, 40.62, F.bronze, 'Z'); K.quad([-9, y + h + .08, 40.62], [9, y + h + .08, 40.62], [9, y + h + .08, 43.95], [-9, y + h + .08, 43.95], F.timber);
  }
}
const canopyY = k => k === 5 ? 3.55 : HALL - .32;

/** Second ring of bays: a dark door wall with a warm line of light over it. */
function farLobby(k, K) {
  const y = k * 100, h = canopyY(k), wall = (x0, x1, y0, y1, z, f) => K.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], f); wall(-7.55, 7.55, y, y + h, 44.1, F.steelDark);
  for (const x of SHAFTS) wall(x - .8, x + .8, y + .05, y + 2.3, 44.06, lit(F.bronze, .5)); wall(-8.4, 8.4, y + h - .1, y + h, 43.9, F.lamp);
}

/** Pipes, rungs, stairs, stator coils and transoms of one storey of 100 m. */
function shaftDetail(k, K) {
  const Y = k * 100;
  for (const x of [-1, 1]) { const n0 = Math.min(x * 7.85, x * 8.7), n1 = Math.max(x * 7.85, x * 8.7);
    for (const [px, r, f] of [[8.05, .1, F.bronze], [8.3, .085, F.steel], [8.52, .065, F.white]]) K.rod('y', Y + 8.7, Y + 84, x * px, -44.33, r, f, 7, false);
    for (let y = 12; y < 84; y += 4) K.box(n0, n1, Y + y, Y + y + .09, 44.26, 44.5, F.steelDark, 'xXZ');
    for (let y = 24; y < 80; y += 28) K.box(n0 + .04, n1 - .04, Y + y, Y + y + 1.6, 44.1, 44.3, F.steelDark, 'Z');   // valve cabinets
  }
  for (let y = 8, n = 0; y <= 80; y += 4, n++) {      // stair behind the centre pier: flights and a lit landing every 4 m
    const r = n % 2 ? 1 : -1, a = Y + y;
    K.quad([r * -.95, a, 44.9], [r * .95, a + 2, 44.9], [r * .95, a + 2.22, 44.9], [r * -.95, a + .22, 44.9], F.concrete); K.quad([r * .95, a + 2, 44.9], [r * -.95, a, 44.9], [r * -.95, a + .22, 44.9], [r * .95, a + 2.22, 44.9], F.concrete);
    K.quad([r * -.95, a + 1.13, 44.75], [r * .95, a + 3.13, 44.75], [r * .95, a + 3.18, 44.75], [r * -.95, a + 1.18, 44.75], F.bronze); K.quad([r * .95, a + 3.13, 44.75], [r * -.95, a + 1.13, 44.75], [r * -.95, a + 1.18, 44.75], [r * .95, a + 3.18, 44.75], F.bronze);
    K.quad([r * .95, a + 2, 46], [r * -.95, a + 4, 46], [r * -.95, a + 4.22, 46], [r * .95, a + 2.22, 46], F.concrete); K.quad([r * -.95, a + 4, 46], [r * .95, a + 2, 46], [r * .95, a + 2.22, 46], [r * -.95, a + 4.22, 46], F.concrete);
    K.box(-.95, .95, a + 3.7, a + 3.76, 46.9, 47.2, F.soft, 'xXZY'); K.box(-.95, .95, a - .1, a + .1, 44.3, 44.5, F.steelDark, 'xXZ');
  }
  for (const x of SHAFTS) {
    for (const e of [-1, 1]) { K.box(x + e * .28 - .09, x + e * .28 + .09, Y - (k ? 0 : 3), Y + 100, 46.97, 47.02, F.coilY, 'yYZ'); K.box(x + e * 1.5 - .035, x + e * 1.5 + .035, Y + HALL + 4.4, Y + 84, 44.03, 44.16, F.steelDark, 'yYzZ'); }
    for (let y = 12; y < 84; y += 4) K.box(x - 1.5, x + 1.5, Y + y - .04, Y + y + .04, 43.98, 44.12, F.steelDark, 'xXZ');
  }
}

/** Lift lobby: K shows from a level away, D (fittings) and the lettering only on the visitor's own level. */
function lobby(k, K, D, T, S, signs, kind) {
  const y = k * 100, h = canopyY(k);
  T.quad([-9, y + h + .06, 40.6], [9, y + h + .06, 40.6], [9, y + h + .06, 43.95], [-9, y + h + .06, 43.95]);
  for (const z of [41.5, 43.3]) K.box(-8.4, 8.4, y + h, y + h + .05, z - .04, z + .04, F.lamp, 'YxX');
  // door wall: bronze jambs, dark head, glass sidelights
  for (const x of SHAFTS) {
    for (const e of [-1, 1]) { K.box(x + e * .9 - .1, x + e * .9 + .1, y, y + h, 43.92, 44.2, F.bronze, 'yY'); K.box(x + e * 1.27 - .28, x + e * 1.27 + .28, y, y + h, 44.02, 44.16, F.steelDark, 'yYxX'); }
    K.box(x - .8, x + .8, y + 2.3, y + h, 43.96, 44.2, F.steelDark, 'YxX'); D.box(x - .55, x + .55, y + 2.52, y + 2.86, 43.93, 43.97, F.black, 'Z');
    D.box(x - 1.0, x + 1.0, y, y + .012, 43.7, 44.3, F.steel, 'yZ');                                             // threshold
    signs.write(S, [k], x + .28, y + 2.6, 43.915, .17, F.lamp); D.box(x - .5, x + .5, y + 2.92, y + 2.95, 43.94, 43.97, F.soft, 'Z');
  }
  K.box(-1.2, 1.2, y, y + h, 43.96, 44.2, F.bronzeDark, 'yYZ');
  // call post and grounds directory between the doors
  D.box(-.34, .34, y + .75, y + 2.05, 43.90, 43.97, F.black, 'Z'); D.box(-.30, .30, y + .72, y + .74, 43.88, 43.97, F.lamp, 'Z');
  for (let n = 0; n < 6; n++) { const f = n === k ? F.lamp : [.8, .8, .78, .5, 0, .5, 0]; signs.write(S, n ? [n * 100, 'm'] : ['GROUND'], .22, y + .88 + n * .19, 43.895, .08, f, -1); if (n === k) D.box(-.30, -.26, y + .86 + n * .19, y + .98 + n * .19, 43.885, 43.9, F.green, 'Z'); }
  D.box(-8.6, 8.6, y + .004, y + .014, 40.8, 40.86, F.lamp, 'y');
  const ink = [.05, .045, .04, .6, 0, 0, 0];
  if (k < 5) { signs.write(S, [k], 6.9, y + HALL + .95, 43.87, 2.5, ink, -1); signs.write(S, k ? ['LEVEL', k * 100, 'm'] : kind === 'harbour' ? ['MARINA', 'QUAY'] : ['CANYON', 'GROUND'], 4.7, y + HALL + 2.75, 43.87, .7, ink, -1); signs.write(S, ['CORE', 'bay'], 4.7, y + HALL + 1.6, 43.87, .7, ink, -1); signs.write(S, ['مصاعد'], -6.9, y + HALL + 1.75, 43.87, .8, ink, 1); }
  else signs.write(S, ['ROOF', 500, 'm', 'CORE', 'bay'], 0, y + 3.95, 43.87, .4, ink);
}

/** Sideways guideway through the deck: grating floor, ceiling, steel back wall, one light line. */
function lane(k, K) {
  const z0 = EDGE + .3, z1 = LANE_Z + 1.72, y = k * 100, a = y + Y0, b = y + Y1;
  K.box(-70, 70, a - .14, a, z0, z1, F.steelDark, 'xXZ'); K.box(-70, 70, b, b + .14, z0, z1, F.steelDark, 'xXZY');
  for (const [x0, x1] of [[-70, -8], [8, 70]]) K.quad([x1, a, z1 + .3], [x0, a, z1 + .3], [x0, b, z1 + .3], [x1, b, z1 + .3], F.steel);
  K.quad([70, y + LANE_DY - 1.31, z1], [-70, y + LANE_DY - 1.31, z1], [-70, y + LANE_DY - .44, z1], [70, y + LANE_DY - .44, z1], F.bronzeDark);
  K.box(-70, 70, b - .05, b, z1 - .25, z1 - .18, F.lamp, 'xXYZ');
  K.box(-8, 8, a - .14, a, z1, 44.2, F.steelDark, 'xXzZ'); K.quad([-8, b, z1], [8, b, z1], [8, b, 44.2], [-8, b, 44.2], F.steelDark);   // slot from the lane back to the shafts
}
function laneDetail(k, K) {
  const z0 = EDGE + .3, z1 = LANE_Z + 1.72, y = k * 100, a = y + Y0, b = y + Y1;
  for (const [x0, x1] of [[-70, -8], [8, 70]]) for (let x = x0 + 2; x < x1; x += 4) K.box(x - .06, x + .06, a, b, z1 + .1, z1 + .3, F.steelDark, 'yYZ');
  for (const dy of [-1.2, -.55]) { K.box(-70, 70, y + LANE_DY + dy - .11, y + LANE_DY + dy + .11, z1 - .02, z1 + .1, F.steelDark, 'xXZ'); K.box(-70, 70, y + LANE_DY + dy - .07, y + LANE_DY + dy + .07, z1 - .06, z1 - .02, F.coilX, 'xXZ'); }
  for (const e of [-1, 1]) K.box(Math.min(e * 8, e * 8.25), Math.max(e * 8, e * 8.25), a, b, z1, 44.2, F.concrete, 'yYZ');
  for (const x of SHAFTS) { K.box(x - .3, x + .3, b - .16, b, z0, 47, F.steelDark, 'zZY'); K.box(x - .1, x + .1, b - .2, b - .16, z0, 47, F.bronzeDark, 'zZY'); K.box(x + 1.5, x + 1.55, b - .05, b, z1 + .3, 44, F.lamp, 'zZY'); }
}

/** A slim box girder over the canyon; cabins hang under it. */
function beam(K, y, lod) {
  const x = SHAFTS[CALL], b = y + Y1, h = EDGE + .6;
  K.prism([[-.55, .02], [.55, .02], [.95, .8], [.95, 1.5], [-.95, 1.5], [-.95, .8]].map(([u, w]) => [x + u, b + w]), 'z', -h, h, F.steel); K.box(x - .3, x + .3, b - .16, b + .02, -h, h, F.steelDark, 'zZY');
  for (const e of [-1, 1]) K.box(x + e * .97 - .02, x + e * .97 + .02, b + .95, b + 1.0, -h, h, F.lamp, 'zZ');
  if (!lod) { K.box(x - .1, x + .1, b - .2, b - .16, -h, h, F.bronzeDark, 'zZY'); for (let z = -24; z <= 24; z += 6) K.box(x - 1.0, x + 1.0, b + .74, b + 1.56, z - .06, z + .06, F.steelDark); }
}
