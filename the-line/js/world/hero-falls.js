// WATER DISTRICT, bays 40-42 (X 5530 to 5950). Our own design.
//
// Idea: a spring in the desert, drawn as contour lines. One family of curves makes everything: the ground
//   rises from the canyon edge in twelve low steps that bend round the place where the water lands, the same
//   lines climb the back of the hall as the balconies of an inhabited wall, and run on across its ceiling.
//   In the void between them stand the WATER PARASOLS: slender trunks that open like trumpets into wide dishes.
//   Water arrives through an oculus in the deck above, fills the highest dish, pours from dish to dish and
//   down to stepped mirror basins, crosses under the promenade to a half-moon pool, and leaves over the edge
//   as rain for the forest 300 m below. A city of straight blocks gets one soft, round, wet place.
// Forms: big = dishes 26 to 38 m across at different heights, the leaning wall, the half-moon plaza over the
//   void. Second order = ribs under the dishes, balcony noses, copings, blades in the tall gaps. Three kinds of
//   parasol: dishes that pour, dishes that carry gardens, and open ribs that only make striped shade.
// Materials: pale cast stone for every edge that holds water or marks a contour; oiled timber staves and ribs
//   on every underside, so what hangs overhead is warm; dark glass and lamplit rooms behind the balconies.
// Light: the sun reaches the plaza through the slot around noon and is cut into fans by the ribs. Tall gaps in
//   the wall and round light wells let in cool daylight; the depth of the hall stays dark, so water and rims
//   shine. After dark a lamp in each trunk's collar washes the staves.
//
//   hero-falls-kit.js        polygons, swept surfaces and instance lists
//   hero-falls-materials.js  finishes, ground, grass, water, mist
//   hero-falls-land.js       the plan as functions; terraces, basins, falls, trees, figures
//   hero-falls-arch.js       decks, bridges, blocks, contour wall, parasols, plaza edges
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { Scatter, X0, BAY0 } from './hero-falls-kit.js';
import { materials, leafLight, BOUNCE, HAZE } from './hero-falls-materials.js';
import { architecture } from './hero-falls-arch.js';
import { T, WATER, BANKS, poolOut, ground, floorAt, contour, tierAt, kindAt, basin, fieldTexture, landMeshes, fallMeshes, rockGeometry, savannaTree, grassClump, figure, noise, floorPath, gallery, RISE, POURS, DISHES, FLOOR_POOL } from './hero-falls-land.js';

export const views = [
  { id: 'falls', name: 'Water parasols', X: X0 + 101, y: T, z: 11, yaw: 157, pitch: 15, hour: 17.2, fov: 66 },
  { id: 'falls-morning', name: 'Water parasols, early sun', X: X0 + 5, y: T, z: 24, yaw: -14, pitch: 14, hour: 7.6, fov: 66 },
  { id: 'falls-basins', name: 'The stepped basins', X: X0 + 99, y: T + 3.5, z: 58, yaw: 201, pitch: 6, hour: 16.8, fov: 66 },
  { id: 'falls-promenade', name: 'Along the contour garden', X: X0 - 45, y: T, z: 30, yaw: 8, pitch: 7, hour: 16.6, fov: 66 },
  { id: 'falls-above', name: 'Over the dishes', X: X0 + 116, y: 369, z: 2, yaw: 158, pitch: -17, hour: 16.9, fov: 64, mode: 'drone' },
  { id: 'falls-night', name: 'Water parasols after dark', X: X0 + 101, y: T, z: 11, yaw: 157, pitch: 15, hour: 20.6, fov: 66 },
];

export async function create(ctx) {
  const field = fieldTexture(), mats = materials(field), density = ctx.q.density; mats.pane = { material: M.glassRail, cast: false, receive: false, order: 5 };
  // leaf material, atlas and plant shapes come from the greenery module; without them the district stands unplanted
  let plants = null, CELL = null, leaf = null;
  try {
    const [g, p, a] = await Promise.all([import('./greenery.js'), import('./greenery-plants.js'), import('./greenery-atlas.js')]); plants = p; CELL = a.CELL;
    leaf = () => { if (leaf.m) return leaf.m; const m = g.plantAt([{ type: 'acacia', x: 0, y: 0, z: 0 }], 0)?.meshes[0]; if (!m) return null; return leaf.m = { material: leafLight(m.material), depthMaterial: m.depthMaterial }; };
  } catch (e) { ctx.problem?.('hero-falls planting', e); }

  // figures are baked into one mesh per level; aAt = where each one stands, so that those close by give way to the living crowd
  const peopleMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 'falls-people', {
    vPars: 'attribute vec3 aAt;', vertex: 'if(distance((modelMatrix*vec4(aAt,1.)).xyz,cameraPosition)<16.) transformed*=0.;', fPars: BOUNCE,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix));', final: HAZE });

  /* ---------- shapes for the instance lists ---------- */
  const cache = new Map(), OLV = ['olive'], MIX = ['olive', 'acacia', 'olive'];
  // species: [seed, height, shape]; r and s variants of the last two are the cheap ones for roofs and boulevards
  const TREES = {
    gumA: [1, 14, { flat: .25, fork: .30, cells: OLV, cards: 5, leaf: .34 }], gumB: [2, 16, { flat: .35, fork: .16, stems: 3, cells: MIX, cards: 4, leaf: .36 }],
    umbA: [7, 9, { flat: .8, fork: .30, cells: ['acacia', 'olive'], cards: 5, leaf: .30 }], umbB: [12, 7, { flat: .75, fork: .2, stems: 3, cells: ['acacia', 'olive'], cards: 4, leaf: .27 }],
    oak: [5, 10, { flat: .45, fork: .18, stems: 3, cells: OLV, cards: 5, leaf: .33 }], weep: [9, 9, { flat: .5, fork: .3, droop: 1, cells: OLV, cards: 5, leaf: .28 }],
    dry: [8, 6, { flat: .5, fork: .2, stems: 3, depth: 4, cells: ['olive', 'olive', 'acacia'], cards: 6, leaf: .24 }], sap: [15, 4.4, { flat: .1, fork: .3, depth: 3, cells: OLV, cards: 8, leaf: .22 }],
    gumR: [3, 11, { flat: .6, fork: .24, cards: 4, leaf: .8, depth: 3 }], gumS: [2, 13, { flat: .45, fork: .3, cards: 4, leaf: .85, depth: 3 }], dryS: [8, 6, { flat: .5, fork: .26, cards: 6, leaf: .43, depth: 2 }] };
  /** one plain crown that casts the shadow of every tree. It is left out of the picture itself: its draw range opens only for the shadow maps (see hook) */
  const ghost = m => { if (ghost.m) return ghost.m; ghost.m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, fog: false }); return ghost.m; };
  function proto(key) {
    if (cache.has(key)) return cache.get(key); let v = null;
    if (key === 'shade') { if (plants && leaf()) { const L = leaf(), geometry = savannaTree(plants, CELL, 5, 10, { flat: .45, fork: .2, stems: 3, cells: OLV, lod: true, depth: 2, cards: 1, leaf: 1.9 }); geometry.setDrawRange(0, -1); geometry.userData.shared = true; v = { geometry, material: ghost(L.material), depthMaterial: L.depthMaterial, cast: true, receive: false }; } }
    else if (key.startsWith('rock')) v = { geometry: rockGeometry(+key[4], key[5] === 'c' ? 1 : 2), material: mats.rock, cast: key[5] !== 's' };
    else if (key === 'mist') v = { geometry: new THREE.PlaneGeometry(1, 1), ...mats.mist };
    else if (plants && leaf()) {
      const L = leaf(), c = (geometry, cast = false) => ({ geometry, ...L, cast }), k = key.replace(/[01F]$/, ''), lo = key.endsWith('1'), fine = key.endsWith('F');
      if (TREES[k]) { // F: finest, for trees beside the paths. Shadows are cast by the plain version of the same tree
        const [seed, H, o] = TREES[k], make = p => savannaTree(plants, CELL, seed, H, { ...o, ...p });
        v = k === 'dryS' ? c(make({ lod: true, cards: few ? 3 : 4, leaf: o.leaf * (few ? 1.45 : 1.25), depth: few && lo ? 1 : 2 })) : lo ? c(make({ lod: true, depth: 3, cards: 4, leaf: o.leaf * 2.1 })) : c(make(fine ? { cards: Math.round(o.cards * 1.7), leaf: o.leaf * .68 } : { depth: Math.max(3, (o.depth ?? 5) - 1), cards: Math.max(3, Math.round(o.cards * .5)), leaf: o.leaf * 1.8 })); }
      else if (key === 'grass') v = c(plants.tuft('grass', 1.1, .75)); else if (key === 'reed') v = c(plants.tuft('reed', 1.3, 1.9));
      else if (key === 'bush') v = c(plants.shrub('olive', 2, few ? 10 : 20, few ? .56 : .4)); else if (key === 'bushB') v = c(plants.shrub('round', 1, 18, .42)); else if (key === 'white') v = c(plants.shrub('glossy', 5, few ? 10 : 16, few ? .5 : .4));
      else if (key === 'vine') v = c(plants.vine(2, 6, 4, 5)); else if (key === 'vineFar') v = c(plants.vine(2, 6, 4, 2, 1)); else if (key === 'broad') v = c(plants.tree('broad', 0, density), true); else if (key === 'broad1') v = c(plants.tree('broad', 1, density), true); else if (key === 'blob') v = c(plants.blob('blob'));
      for (const p of [].concat(v || [])) p.geometry.userData.shared = true;
    }
    cache.set(key, v); return v;
  }

  /* ---------- placement ---------- */
  const DRY = [2.0, 1.5, .86], DUSK = [1.15, .95, .68], OL = [1.6, 1.4, 1.0], FRESH = [1.55, 1.55, .9], RUST = [1.7, 1.1, .7], jitter = (r, c, a = .16) => { const k = r.range(1 - a, 1 + a); return [c[0] * k * r.range(.94, 1.06), c[1] * k, c[2] * k]; };
  const core = s => Math.abs(s - Math.round(s / 140) * 140), SHRUB = ['bush', 'bushB', 'bushB', 'bush'];
  const few = ctx.q.name !== 'high', SAME = few ? { gumB: 'gumA', umbB: 'umbA', weep: 'oak', gumS: 'gumR', bushB: 'bush', vine: 'vineFar', rock1s: 'rock0s', rock1c: 'rock0c' } : {};   // fewer kinds, so fewer draws
  /** everything fine on one storey of the city shares a zone, and so one draw per kind */
  const storey = (I, k) => I.near(k * 100 - 10, k * 100 + 84, 20);
  function planting(I, lod) {
    const zone = y => storey(I, Math.floor(y / 100));
    return {
      /** growth along the top edge of a box face at z, spilling over it */
      ledge(a, b, y, z, sg, drop, r) { if (lod > 1) return; if (lod) I.near(); else zone(y); for (let s = a + 1.2; s < b - .8; s += lod ? 5 : 2.6) { const n = noise(s * .11 + 50, y * .06 + sg * 9 + 50); if (n < .44) continue; I.add('vineFar', s, y, z - sg * .15, { yaw: sg > 0 ? Math.PI : 0, ky: Math.min(1.5, Math.max(.25, drop * (n - .3) / 5)), c: jitter(r, n > .72 ? RUST : OL) }); if (r.chance(.7)) I.add(r.pick(SHRUB), s, y - .1, z + sg * r.range(.4, 1.6), { k: r.range(.8, 1.6), yaw: r() * 6, c: jitter(r, OL) }); if (!lod && r.chance(.08)) I.add('dryS0', s, y - .1, z + sg * 2, { k: r.range(.6, .9), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); },
      bridge(s, w, y) { const r = rng(Math.round(s), 71); lod ? I.near() : storey(I, y / 100); for (const e of [-1, 1]) for (let z = -24; z <= 24; z += lod ? 4 : 2.6) { I.add(r.pick(SHRUB), s + e * (w - .8), y, z, { k: r.range(.9, 1.5), yaw: r() * 6, c: jitter(r, OL) }); if (r.chance(.45)) I.add('vineFar', s + e * (w + .15), y - .1, z, { yaw: e * Math.PI / 2, ky: r.range(.3, 1.1), c: jitter(r, OL) }); }
        for (let i = 0; i < w * .8 + 2; i++) I.add('dryS0', s + r.pick([-1, 1]) * Math.max(.4, w - 1.2), y - .1, r.range(-23, 23), { k: r.range(.6, 1), yaw: r() * 6, c: jitter(r, OL) }); I.near(); },
      /** one trailing plant at a point p on an edge whose outward direction is n */
      spill(p, n, r, far) { if (lod > 1 || noise(p[0] * .13 + 4, p[2] * .11) < .42) return; const yaw = Math.atan2(n[0], n[1]), c = jitter(r, r.chance(.2) ? RUST : r.chance(.5) ? DRY : OL); if (r.chance(far ? .4 : .75)) I.add(r.pick(SHRUB), p[0], p[1] - .1, p[2], { k: r.range(.7, 1.7), yaw: r() * 6, c }); if (r.chance(.55)) I.add(far || lod ? 'vineFar' : 'vine', p[0] + n[0] * .7, p[1] + .3, p[2] + n[1] * .7, { yaw, ky: r.range(.15, .75), c }); if (!lod && r.chance(.06)) I.add('dryS0', p[0] - n[0] * 2.5, p[1] - .2, p[2] - n[1] * 2.5, { k: r.range(.6, 1), yaw: r() * 6, c: jitter(r, OL) }); },
      tuftRow(at, z0, z1, r) { zone(at(z0)[1]); for (let z = z0 + .8; z < z1; z += 1.5) { const p = at(z); I.add(r.pick(SHRUB), p[0], p[1] - .1, z, { k: r.range(.6, 1.2), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); },
    };
  }
  function populate(I, K, lod) {
    const r = rng(40, 4), lo = lod ? '1' : '0', tree = (t, s, z, k, c, y, fine) => { I.add(t + (fine && !lod && ctx.q.name === 'high' ? 'F' : lo), s, (y ?? ground(s, z)) - .15, z, { k, yaw: r() * 6.283, c: jitter(r, c, .1) }); I.add('shade', s, (y ?? ground(s, z)) - .15, z, { k: k * TREES[t][1] / 10, kx: 1 + .5 * (TREES[t][2].flat - .4), kz: 1 + .5 * (TREES[t][2].flat - .4), yaw: r() * 6.283 }); if (!lod && y === undefined) K.block(s - .3, s + .3, T - 1, T + 12, z - .3, z + .3); };
    const free = (s, z) => { const k = tierAt(s, z); return k > 0 && kindAt(k, s) === 'plant' && !(core(s) < 12 && z < 66) && z - contour(k - 1, s) > .5 && contour(k, s) - z > .3 && !DISHES.some(d => Math.hypot(s - d[0], z - d[1]) < 1.8); };
    /* trees: a few beside the water, groves that thicken away from it. None in front of the falls */
    for (const q of [['gumA', 107, 46, .8, DUSK], ['umbA', 104, 56, .9, OL], ['weep', 95, 44, .8, OL], ['sap', 90, 41, .9, FRESH], ['weep', 58, 43, .9, OL], ['oak', 50, 47, .85, DUSK], ['umbB', 52, 57, 1, DRY]]) { let [t, s, z, k, c] = q; for (let i = 0; i < 9 && !free(s, z); i++) z += .5; if (free(s, z)) tree(t, s, z, k, c, undefined, true); }
    for (let i = 0; i < 260; i++) { const s = r.range(-207, 150), z = r.range(37, 71); if (!free(s, z) || Math.abs(s - 77) < 27) continue; const g = noise(s * .055 + 12, z * .07 + 3); if (g < .47) continue;
      const u = r(), t = g > .66 ? (u < .35 ? 'gumA' : u < .6 ? 'gumB' : u < .85 ? 'oak' : 'sap') : (u < .3 ? 'umbA' : u < .5 ? 'umbB' : u < .72 ? 'dry' : u < .86 ? 'weep' : 'sap'); tree(t, s, z, r.range(.6, 1.05), r.pick([OL, OL, DUSK, DRY, FRESH])); }
    /* gardens in the dishes: small trees, shrubs crowding the rim, growth hanging over it */
    if (lod < 3) for (const [s, z, y, R, kind] of DISHES) if (kind === 'garden') { for (let i = 0; i < 6; i++) { const a = r() * 6.283, d = R * r.range(.15, .72); tree(r.pick(['umbB', 'dry', 'sap', 'dry']), s + Math.cos(a) * d, z + Math.sin(a) * d, r.range(.6, .95), r.pick([OL, FRESH, DRY]), y - .2); }
      if (!lod) storey(I, 3); if (lod < 2) for (let i = 0; i < R * (lod ? 2.4 : 5); i++) { const a = i / (R * (lod ? 2.4 : 5)) * 6.283, d = R - r.range(.6, 1.8), n = [Math.cos(a), Math.sin(a)]; if (noise(i * .21 + 9, R) < .3) continue; I.add(r.pick(SHRUB), s + n[0] * d, y - .3, z + n[1] * d, { k: r.range(.7, 1.6), yaw: r() * 6, c: jitter(r, r.pick([OL, FRESH])) }); if (r.chance(.6)) I.add(lod || s !== 31 ? 'vineFar' : 'vine', s + n[0] * (R + .05), y + .15, z + n[1] * (R + .05), { yaw: Math.atan2(n[0], n[1]), ky: r.range(.15, .8), c: jitter(r, r.chance(.2) ? RUST : OL) }); } I.near(); }
    /* undergrowth in drifts, rushes along the basins. Grass itself is drawn by the ground shader's partner */
    if (lod < 2) {
      const step = lod ? 4.6 : 2.2; lod ? I.near() : storey(I, 3);
      for (let s = -209; s < 209; s += step) for (let z = 36; z < 75; z += step) {
        const p = s + r.range(-.5, .5) * step, q = z + r.range(-.5, .5) * step; if (!free(p, q)) continue; const h = ground(p, q), k = tierAt(p, q), B = basin(Math.min(k, 9)), wet = k < 10 ? Math.max(B[0] - p, p - B[1]) : 99, n = noise(p * .07 + 90, q * .09 + 90), u = r();
        if (wet < 3.2 && u < .85) I.add(u < .5 ? 'reed' : r.pick(SHRUB), p, h - .06, q, { k: r.range(.5, .95), yaw: r() * 6, c: jitter(r, r.pick([OL, FRESH])) });
        else if (n > .44 && u < (n - .3) * 1.7 || u < .06) I.add(r.pick(['bush', 'bushB', 'bush', 'bushB', 'white']), p, h - .1, q, { k: r.range(.45, 1.2) * (lod ? 1.6 : 1), ky: r.range(.7, 1.2), yaw: r() * 6, c: jitter(r, r.pick([OL, DUSK, DRY, FRESH])) });
        else if (lod && u < .6) I.add('grass', p, h - .06, q, { k: r.range(.8, 1.6), ky: .7, yaw: r() * 6, c: jitter(r, DRY) });
      }
      I.near();
    }
    // cushions along the front of the steps, hanging over the coping; low planting in the troughs by the pool
    if (lod < 2) { if (!lod) storey(I, 3); for (let k = 1; k < 12; k++) { const y = T + RISE * k; for (let s = -208; s < 149; s += lod ? 5 : 2.1) { if (kindAt(k, s) !== 'plant' || noise(s * .09 + k * 5, k * 3.3) < .36) continue; const z = contour(k - 1, s) + .35; if (core(s) < 12 && z < 66 || tierAt(s, z + .3) !== k) continue; I.add(r.pick(['bush', 'bushB', 'bushB', 'white']), s, y - .12, z, { k: r.range(.45, .8) * (lod ? 1.5 : 1), ky: .8, yaw: r() * 6, c: jitter(r, r.pick([OL, FRESH, OL, DRY])) }); } }
      for (const [a, b] of BANKS) for (let s = a + .5; s < b - .3; s += lod ? 2 : .75) I.add(r.pick(['bush', 'bushB', 'white', 'reed']), s, T + .44, poolOut(s) - 1.12, { k: r.range(.45, .75), yaw: r() * 6, c: jitter(r, r.pick([OL, FRESH])) }); I.near(); }
    const rock = (s, z, k, ky, y, sink = .3) => I.add('rock' + r.int(0, 1) + (lod > 1 || k < .55 ? 'c' : 's'), s, (y ?? ground(s, z)) - k * sink, z, { k, ky, kx: r.range(.85, 1.35), yaw: r() * 6, tilt: r.range(-.14, .14), c: jitter(r, [1, 1, 1], .16) });
    // river stones where the falls land and in twos and threes among the grass
    if (lod < 3) { for (const p of POURS) if (p.y > WATER + .4 && p.y < 330) for (let i = 0; i < 6; i++) rock(p.s + r.range(-3, 3), p.z + r.range(-1.5, 2.2), r.range(.35, .9), .7, undefined, .15); if (!lod) storey(I, 3); for (let i = 0; i < 70; i++) { const s = r.range(-205, 148), z = r.range(37, 72); if (!free(s, z)) continue; const k = r.range(.25, .8); rock(s, z, k, .7); rock(s + k * 1.5, z + .2, k * .4, .7); } I.near(); }
    /* canyon floor: forest and clearings. Whole trees near the ground, plain crowns from above */
    { const P = FLOOR_POOL, step = lod > 1 ? 11 : 7.6; for (let s = -206; s < 208; s += step) for (let z = -30; z < 31; z += step) { const p = s + r.range(-.4, .4) * step, q = z + r.range(-.4, .4) * step, x = core(p); if (Math.abs(q) > 31 || Math.hypot((p - P.s) / (P.rs + 2), (q - P.z) / (P.rz + 2)) < 1 || (x < 12 && Math.abs(q) > 27) || Math.abs(q - floorPath(p)) < 4.5 || noise(p * .045 + 30, q * .06 + 30) < .33) continue; const k = r.range(.75, 1.35), c = jitter(r, r.pick([[.92, .92, .7], [1.05, .92, .58], [.8, .86, .66]]));
        if (lod < 2) { if (r.chance(.4)) { I.near(156, 9999, 0); I.add('blob', p, 8.5, q, { k: 9.5, c: [.8, .9, .6] }); } I.near(0, 26, 130); I.add('broad' + (lod || r.chance(.5) ? '1' : ''), p, -.1, q, { k, yaw: r() * 6, c }); if (!lod) { I.near(0, 8, 60); for (let i = 0; i < 17; i++) { const a = p + r.range(-4.6, 4.6), b = q + r.range(-3.8, 3.8); if (Math.abs(b - floorPath(a)) > 2.8 && Math.abs(b) < 32) I.add(r.pick(['bush', 'bushB', 'grass', 'bush', 'bushB']), a, -.04, b, { k: r.range(.4, 1.25), yaw: r() * 6, c: jitter(r, OL) }); } } I.near(200, 520, 40); I.add('blob', p, 9.6 * k, q, { k: 5.6 * k, yaw: r() * 6, c: [c[0] * .8, c[1] * .8, c[2] * .8] }); I.near(); }
        else I.add('blob', p, 8.5, q, { k: 6.6, c: [.8, .9, .6] }); }
      if (lod < 3) for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283; rock(P.s + Math.cos(a) * P.rs * .97, P.z + Math.sin(a) * P.rz * .97, r.range(.5, 1.6), .7, .1); } }
    /* hedges and small trees on the ordinary boulevards, planters in the hall, and the roof */
    if (lod < 2) for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) { const hall = k === 3 && sg > 0; if (!lod) storey(I, k); for (let s = -205; s < 205; s += lod ? 3 : hall ? .8 : 2.1) { if (core(s) < 12.5 || noise(s * .06 + k * 9, sg + 30) < (hall ? .53 : .4)) continue; I.add(r.pick(['bush', 'bushB']), s, k * 100 + (hall ? .45 : 0), sg * r.range(33, 34.5), { k: r.range(.8, 1.4), yaw: r() * 6, c: jitter(r, OL) }); if (r.chance(lod ? .2 : .1)) I.add('dryS' + lo, s, k * 100 - .1, sg * 34, { k: r.range(.6, .8), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); }
    if (lod < 3) { if (!lod) I.near(500, 512, 150); for (let i = 0; i < 60; i++) { const s = r.range(-205, 205), sg = r.pick([-1, 1]); I.add(r.pick(['gumR', 'gumS', 'gumR']) + lo, s, 500.2, sg * (core(s) < 14 ? r.range(70, 86) : r.range(52, 86)), { k: r.range(.5, .8), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); }
    /* visitors in the middle distance; every one stands on a floor that exists */
    if (lod < 2) {
      const fig = (s, z, y) => I.figure(r.pick(y > 310 && y < 330 ? [0, 1, 2, 3, 6] : [1, 2]), s, y, z, { k: r.range(.93, 1.05), yaw: r() * 6.283, c: jitter(r, [1, 1, 1], .25) });
      const group = (s, z, n, spread) => { for (let i = 0; i < n; i++) { const p = s + r.range(-1, 1) * spread, q = z + r.range(-1, 1) * spread * .7, h = floorAt(p, q); if (h !== null && h >= T && (h === T || kindAt(tierAt(p, q), p) === 'paved')) fig(p, q, h); } };
      lod ? I.near() : storey(I, 3);
      for (const [s, z, n, d] of [[114, 14, 5, 1.6], [116, 20, 4, 1.6], [98, 24, 6, 3], [88, 26, 6, 3], [72, 27.6, 5, 3], [58, 24, 6, 2.4], [44, 22, 7, 3], [30, 21, 6, 3], [12, 21, 7, 4], [-14, 22, 6, 4], [-36, 22, 9, 4], [20, 1, 5, 2.4], [4, 6, 4, 2], [50, 33, 6, 3], [30, 32, 7, 4], [-24, 32, 8, 5], [-70, 32, 9, 6], [-110, 32, 8, 7], [-170, 31, 8, 7], [150, 32, 7, 5], [172, 38, 8, 5], [196, 38, 6, 5]]) group(s, z, n, d);
      for (let i = 0; i < 60; i++) { const s = r.range(-200, 205), k = r.pick([5, 12, 5, 8, 10]), a = contour(k - 1, s), b = k < 12 ? contour(k, s) : gallery(0, s); if (k !== 5 && k !== 12 && s < 152 || kindAt(k, s) === 'water' || core(s) < 12 && a < 65 || b - a < 1) continue; for (let n = r.int(1, 3); n > 0; n--) fig(s + r.range(-1, 1), a + (b - a) * r.range(.3, .8), T + RISE * k); }
      if (!lod) for (const y of [100, 200, 400, 500]) { storey(I, y / 100); for (const sg of [-1, 1]) for (let i = 0; i < 26; i++) { const s = r.range(-208, 208); fig(s, sg * r.pick([27, 27, 29.5, 38, 40]), y); } } I.near();
    }
    /* spray and mist */
    const mist = (s, y, z, w, h, a, warm = 0, drift = .2) => I.add('mist', s, y, z, { kx: w, ky: h, c: [a, warm, drift] });
    if (lod < 3) {
      for (const p of POURS) if (p.y < 330) { const w = p.d[3] * p.w * 2; for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 4; mist(p.s - Math.sin(p.a) * u * w, p.y + r.range(.9, 1.7), p.z + Math.cos(p.a) * u * w, w * .45 + r.range(2.4, 4.5), r.range(1.9, 3.4), .17, 0, 1); } mist(p.s, p.y + 3.6, p.z, w * 1.25 + 7, 10, .24, 0, .5); } else mist(p.s, p.y + .9, p.z, p.d[3] * p.w * 2 + 2, 1.8, .16, 0, 1);
      mist(75, T, -15, 24, 2.6, .12, .1, .6);
      mist(75, 300, -17, 30, 22, .14, 0, .8); mist(75, 260, -17, 34, 60, .13, 0, .6); mist(75, 190, -16, 40, 80, .12, 0, .5); mist(75, 90, -14, 44, 90, .14, 0, .5); mist(75, 8, -14, 46, 24, .5, 0, .6); mist(75, 26, -14, 30, 50, .24, 0, .6);
      for (let i = 0; i < 7; i++) mist(r.range(-10, 60), 318.5 + r.range(0, 4), r.range(48, 90), r.range(24, 44), r.range(5, 9), r.range(.04, .08), .6, .1);
      for (let i = 0; i < 8; i++) mist(r.range(-205, -50), 322 + r.range(0, 40), r.range(-22, 40), r.range(40, 80), r.range(14, 40), r.range(.03, .07), r.range(.1, .5), .1);
      for (let i = 0; i < 12; i++) mist(r.range(-205, 205), r.range(6, 26), r.range(-24, 24), r.range(35, 70), r.range(10, 22), r.range(.1, .26), .1, .1);
    }
  }

  /* ---------- one build of the whole district per level of detail ---------- */
  const built = new Map();
  function district(lod) {
    let d = built.get(lod); if (d) return d; const I = new Scatter(density < 1 ? density * .84 : 1, SAME), K = architecture(lod, planting(I, lod)); K.quiet(); landMeshes(K, lod); K.quiet(false); populate(I, K, lod);
    d = { K, I, falls: fallMeshes(lod, ctx.q.name === 'high' ? 2 : 1), parts: {} }; built.set(lod, d); return d;
  }
  function buildBay(i, lod) {
    if (i < 40 || i > 42) return null;
    const d = district(lod); if (d.parts[i]) return d.parts[i];
    // the whole district hangs in its middle bay: one draw per finish instead of three. The outer bays carry only their floors and walls
    const meshes = []; if (i === BAY0) { meshes.push(...d.K.meshes(mats), ...d.I.meshes(proto), { geometry: d.falls, ...mats.fall }); const people = d.I.figures(figure, peopleMat); meshes.push(...people);
      if (!lod && ctx.q.name !== 'low') { const K = architecture(2, null, true); for (const m of K.meshes(mats)) { m.geometry.name = 'mirror'; meshes.push({ ...m, cast: false }); } } }   // what the pool shows: a plain copy
    // the terrain answers through extraGround, so the parts only carry flat floors
    return d.parts[i] = { meshes, walk: d.K.walk[i], solid: d.K.solid[i] };
  }

  /* ---------- walking on the hills, the plaza and through the shallow pool ---------- */
  const near = s => ctx.chunks.live.get(BAY0 + Math.round(s / 140))?.lod === 0;
  ctx.chunks.extraGround.push((X, z) => {
    const s = X - X0; return z < -16 || !near(s) ? null : floorAt(s, z); });
  ctx.on('ready', () => { for (const [a, b, z0, z1, n] of [[106, 120, 13, 21, 8], [86, 122, 22, 31, 14], [66, 82, 25.4, 30, 6], [22, 62, 20, 32, 14], [-56, 16, 24, 32, 12], [160, 204, 29, 43, 10], [152, 157, 34, 54, 4]]) ctx.systems.people?.addArea?.({ X0: X0 + a, X1: X0 + b, z0, z1, y: T, count: n }); });

  /* ---------- grass round the visitor: a fine ring and a coarse one ---------- */
  const lawns = [];
  if (ctx.q.name !== 'low') for (const [R, count, blades, seg, width, tall, seed] of [[7, 4500, 6, 2, .026, .46, 3], [22, 7000, 7, 1, .066, .50, 5]]) {
    const n = Math.round(count * density), g = new THREE.InstancedBufferGeometry(), c = grassClump(seed, blades, seg, width), r = rng(seed, 77), cell = new Float32Array(n * 4); for (let i = 0; i < cell.length; i++) cell[i] = r();
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.U, 2)); g.setIndex(c.I); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, mats.grass(R, tall)); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.raycast = () => {}; m.userData.near = R < 20 ? 35.5 - R : 5; ctx.scene.add(m); lawns.push(m); }

  /* ---------- the pool's reflection: big shapes and falls seen from below the surface, at half size ---------- */
  let glass = null, lit = false; const LAYER = 7, px = new THREE.Vector2(), vp = new THREE.Vector3(), look = new THREE.Vector3();
  function reflect() {
    const cam = ctx.camera, R = ctx.renderer, size = R.getDrawingBufferSize(px), f = ctx.q.name === 'high' ? .5 : .36, w = Math.max(2, Math.round(size.x * f)), h = Math.max(2, Math.round(size.y * f));
    if (!glass) { glass = { rt: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera() }; glass.cam.layers.set(LAYER); mats.mirror.tMir.value = glass.rt.texture; }
    if (glass.rt.width !== w || glass.rt.height !== h) glass.rt.setSize(w, h);
    const v = glass.cam; vp.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(look); v.position.set(vp.x, 2 * WATER - vp.y, vp.z); v.up.set(0, 1, 0).applyQuaternion(cam.quaternion); v.up.y *= -1; look.y *= -1; v.lookAt(look.add(v.position)); v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mats.mirror.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const old = R.getRenderTarget(), auto = R.shadowMap.autoUpdate, need = R.shadowMap.needsUpdate; mats.mirror.uMir.value = 0; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false; if (!lit) { lit = true; ctx.scene.traverse(o => { if (o.isLight) o.layers.enable(LAYER); }); }
    const ca = R.getClearAlpha(); R.setClearAlpha(0); R.setRenderTarget(glass.rt); R.clear(); R.render(ctx.scene, v); R.setClearAlpha(ca); R.setRenderTarget(old); R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = need; mats.mirror.uMir.value = 1;
  }
  /** Marks new meshes: the plain copy is seen by the pool only, the falls by both; stand-in crowns open for the shadow maps only */
  const openRange = (r, o, c, s, g) => { g.drawRange.count = Infinity; }, shut = (r, o, c, s, g) => { g.drawRange.count = -1; };
  function hook() {
    const c = ctx.chunks.live.get(BAY0); if (!c || c.hooked) return; c.hooked = true;
    for (const o of c.group.children) { if (o.geometry.name === 'mirror') o.layers.set(LAYER); else if (o.geometry.name === 'falls') o.layers.enable(LAYER); if (o.material === ghost.m) { o.onBeforeShadow = openRange; o.onAfterShadow = shut; } }
  }
  let tick = 0;
  function update() {
    hook();
    const p = ctx.player, s = p.X - X0, here = Math.abs(s) < 260 && p.y > T - 8 && p.y < 420; for (const m of lawns) m.visible = here && p.y > T - 1 && p.y < T + 16 && p.z > m.userData.near;
    mats.mirror.uMir.value = 0; if (ctx.q.name === 'low' || !here || p.y < T - 1 || s < -120 || s > 200) return; if (tick++) reflect();   // the first frame has no shadow maps yet
  }
  return { name: 'hero-falls', heroes: ['falls'], buildBay, views, update };
}
