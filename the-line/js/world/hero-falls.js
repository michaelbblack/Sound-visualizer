// Waterfall terraces, bays 40-42 (X 5530 to 5950): two long bars cross above a hanging
// meadow; veils of water leave the lower one, step down through rock into a mirror pool
// on a prow over the void, and run off its lip to the forest 300 m below. Replaces
// buildings, public realm and planting in these bays.
//   hero-falls-kit.js        polygon builder and instance lists
//   hero-falls-materials.js  finishes, ground, grass, water, mist
//   hero-falls-land.js       meadow, water course, rocks, trees, figures
//   hero-falls-arch.js       decks, plaza, bars, bridges, ordinary blocks
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { Scatter, X0, BAY0, bayOf, spans } from './hero-falls-kit.js';
import { materials, leafLight, BOUNCE, HAZE } from './hero-falls-materials.js';
import { architecture, LOOK, ISLANDS, TRAYS, RUN_A, RUN_B } from './hero-falls-arch.js';
import { T, WATER, ground, edgeAt, inside, lipZ, fieldTexture, landMeshes, fallMeshes, rockGeometry, savannaTree, grassClump, figure, noise, smooth, floorPath, STAIR, PROW, POOL, VEILS, WEIRS, SLAB, FLOOR_POOL } from './hero-falls-land.js';

export const views = [
  { id: 'falls', name: 'The mirror pool', X: X0 + 115.6, y: T, z: -5.2, yaw: 152, pitch: 11, hour: 13, fov: 63 },
  { id: 'falls-bank', name: 'Beside the cascades', X: X0 + 95, y: T, z: 24, yaw: 139, pitch: 15, hour: 13.6, fov: 66 },
  { id: 'falls-weir', name: 'Under the weir', X: X0 + 104, y: 300, z: -29, yaw: 146, pitch: 12, hour: 12.6, fov: 66 },
];

export async function create(ctx) {
  const field = fieldTexture(), mats = materials(field), density = ctx.q.density; mats.pane = { material: M.glassRail, cast: false, receive: false, order: 5 };
  // leaf material, atlas and plant shapes come from the greenery module; without them the district stands unplanted
  let plants = null, CELL = null, leaf = null;
  try {
    const [g, p, a] = await Promise.all([import('./greenery.js'), import('./greenery-plants.js'), import('./greenery-atlas.js')]); plants = p; CELL = a.CELL;
    leaf = () => { if (leaf.m) return leaf.m; const m = g.plantAt([{ type: 'acacia', x: 0, y: 0, z: 0 }], 0)?.meshes[0]; if (!m) return null; return leaf.m = { material: leafLight(m.material), depthMaterial: m.depthMaterial }; };
  } catch (e) { ctx.problem?.('hero-falls planting', e); }

  const peopleMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 'falls-people', {
    vertex: 'if(distance((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz,cameraPosition)<16.) transformed*=0.;', fPars: BOUNCE,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix));', final: HAZE });

  /* ---------- shapes for the instance lists ---------- */
  const cache = new Map(), OLV = ['olive'], MIX = ['olive', 'acacia', 'olive'];
  // species: [seed, height, shape]; r and s variants of the last two are the cheap ones for roofs and boulevards
  const TREES = {
    gumA: [1, 14, { flat: .25, fork: .30, cells: OLV, cards: 5, leaf: .34 }], gumB: [2, 16, { flat: .35, fork: .16, stems: 3, cells: MIX, cards: 4, leaf: .36 }],
    umbA: [7, 9, { flat: .8, fork: .30, cells: ['acacia', 'olive'], cards: 5, leaf: .30 }], umbB: [12, 7, { flat: .75, fork: .2, stems: 3, cells: ['acacia', 'olive'], cards: 4, leaf: .27 }],
    oak: [5, 10, { flat: .45, fork: .18, stems: 3, cells: OLV, cards: 5, leaf: .33 }], weep: [9, 9, { flat: .5, fork: .3, droop: 1, cells: OLV, cards: 5, leaf: .28 }],
    dry: [8, 6, { flat: .5, fork: .2, stems: 3, depth: 4, cells: ['olive', 'olive', 'amber'], cards: 6, leaf: .24 }], sap: [15, 4.4, { flat: .1, fork: .3, depth: 3, cells: OLV, cards: 8, leaf: .22 }],
    gumR: [3, 11, { flat: .6, fork: .24, cards: 4, leaf: .8, depth: 3 }], gumS: [2, 13, { flat: .45, fork: .3, cards: 4, leaf: .85, depth: 3 }], dryS: [8, 6, { flat: .5, fork: .26, cards: 6, leaf: .43, depth: 2 }] };
  /** draws nothing itself, but its shadow counts */
  const ghost = m => { if (ghost.m) return ghost.m; ghost.m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, fog: false }); return ghost.m; };
  function proto(key) {
    if (cache.has(key)) return cache.get(key); let v = null;
    if (key.startsWith('rock')) v = { geometry: rockGeometry(+key[4], key[5] === 'c' ? 2 : key[5] === 's' ? 2 : 4), material: mats.rock, cast: key[5] !== 's' };
    else if (key === 'mist') v = { geometry: new THREE.PlaneGeometry(1, 1), ...mats.mist };
    else if (key.startsWith('fig')) v = { geometry: figure(+key[3]), material: peopleMat, cast: false };
    else if (plants && leaf()) {
      const L = leaf(), c = (geometry, cast = false) => ({ geometry, ...L, cast }), k = key.replace(/[01F]$/, ''), lo = key.endsWith('1'), fine = key.endsWith('F');
      if (TREES[k]) { // F: finest, for trees beside the paths. Shadows are cast by the plain version of the same tree
        const [seed, H, o] = TREES[k], make = p => savannaTree(plants, CELL, seed, H, { ...o, ...p }), plain = { lod: true, depth: 2, cards: 4, leaf: o.leaf * 3 };
        v = lo || k === 'dryS' ? c(make(lo ? { lod: true, depth: 3, cards: 4, leaf: o.leaf * 2.1 } : {}), k !== 'dryS') : [c(make(fine ? { cards: Math.round(o.cards * 2.4), leaf: o.leaf * .56 } : { cards: Math.max(2, Math.round(o.cards * .6)), leaf: o.leaf * 1.3 })), { geometry: make(plain), material: ghost(L.material), depthMaterial: L.depthMaterial, cast: true, receive: false }]; }
      else if (key === 'grass') v = c(plants.tuft('grass', 1.1, .75)); else if (key === 'reed') v = c(plants.tuft('reed', 1.3, 1.9));
      else if (key === 'bush') v = c(plants.shrub('olive', 2, 20, .4)); else if (key === 'bushB') v = c(plants.shrub('round', 1, 18, .42)); else if (key === 'gold') v = c(plants.shrub('amber', 6, 16, .38)); else if (key === 'white') v = c(plants.shrub('glossy', 5, 16, .4));
      else if (key === 'vine') v = c(plants.vine(2, 6, 4, 5)); else if (key === 'vineFar') v = c(plants.vine(2, 6, 4, 2, 1)); else if (key === 'broad') v = c(plants.tree('broad', 0, density), true); else if (key === 'broad1') v = c(plants.tree('broad', 1, density), true); else if (key === 'blob') v = c(plants.blob('blob'));
      for (const p of [].concat(v || [])) p.geometry.userData.shared = true;
    }
    cache.set(key, v); return v;
  }

  /* ---------- placement ---------- */
  const DRY = [2.0, 1.5, .86], DUSK = [1.15, .95, .68], OL = [1.6, 1.4, 1.0], FRESH = [1.55, 1.55, .9], RUST = [1.7, 1.1, .7], jitter = (r, c, a = .16) => { const k = r.range(1 - a, 1 + a); return [c[0] * k * r.range(.94, 1.06), c[1] * k, c[2] * k]; };
  const core = s => Math.abs(s - Math.round(s / 140) * 140), SHRUB = ['bush', 'bushB', 'gold', 'bush'];
  function planting(I, lod) {
    const zone = y => { const k = Math.floor(y / 100) * 100; I.near(k + 14, k + 84, 80); };
    return {
      /** growth along the top edge of a box face at z, spilling over it */
      ledge(a, b, y, z, sg, drop, r) { if (lod > 1) return; if (lod) I.near(); else zone(y); for (let s = a + 1.2; s < b - .8; s += lod ? 5 : 2.6) { const n = noise(s * .11 + 50, y * .06 + sg * 9 + 50); if (n < .44) continue; I.add(lod ? 'vineFar' : 'vine', s, y, z - sg * .15, { yaw: sg > 0 ? Math.PI : 0, ky: Math.min(1.5, Math.max(.25, drop * (n - .3) / 5)), c: jitter(r, n > .72 ? RUST : OL) }); if (r.chance(.7)) I.add(r.pick(SHRUB), s, y - .1, z + sg * r.range(.4, 1.6), { k: r.range(.8, 1.6), yaw: r() * 6, c: jitter(r, OL) }); if (!lod && r.chance(.12)) I.add('dryS0', s, y - .1, z + sg * 2, { k: r.range(.6, .9), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); },
      bridge(s, w, y) { const r = rng(Math.round(s), 71); I.near(); for (const e of [-1, 1]) for (let z = -24; z <= 24; z += lod ? 3 : 2) { I.add(r.pick(SHRUB), s + e * (w - .8), y, z, { k: r.range(.9, 1.5), yaw: r() * 6, c: jitter(r, OL) }); if (r.chance(.45)) I.add('vine', s + e * (w + .15), y - .1, z, { yaw: e * Math.PI / 2, ky: r.range(.3, 1.1), c: jitter(r, OL) }); }
        for (let i = 0; i < w * .8 + 2; i++) I.add('dryS0', s + r.pick([-1, 1]) * Math.max(.4, w - 1.2), y - .1, r.range(-23, 23), { k: r.range(.6, 1), yaw: r() * 6, c: jitter(r, OL) }); },
      /** one trailing plant at a point p on an edge whose outward direction is n */
      spill(p, n, r) { if (lod > 1 || noise(p[0] * .13 + 4, p[2] * .11) < .42) return; const yaw = Math.atan2(n[0], n[1]), c = jitter(r, r.chance(.2) ? RUST : r.chance(.5) ? DRY : OL); if (r.chance(.75)) I.add(r.pick(SHRUB), p[0], p[1] - .1, p[2], { k: r.range(.7, 1.7), yaw: r() * 6, c }); if (r.chance(.55)) I.add('vine', p[0] + n[0] * .7, p[1] + .3, p[2] + n[1] * .7, { yaw, ky: r.range(.15, .75), c }); if (!lod && r.chance(.10)) I.add('dryS0', p[0] - n[0] * 2.5, p[1] - .2, p[2] - n[1] * 2.5, { k: r.range(.6, 1), yaw: r() * 6, c: jitter(r, OL) }); },
      tuftRow(at, z0, z1, r) { zone(at(z0)[1]); for (let z = z0 + .8; z < z1; z += 1.5) { const p = at(z); I.add(r.pick(SHRUB), p[0], p[1] - .1, z, { k: r.range(.6, 1.2), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); },
    };
  }
  function populate(I, K, lod) {
    const r = rng(40, 4), lo = lod ? '1' : '0', wetAt = [0, 0, 0, 0], tree = (t, s, z, k, c, y, fine) => { I.add(t + (fine && !lod ? 'F' : lo), s, (y ?? ground(s, z)) - .15, z, { k, yaw: r() * 6.283, c: jitter(r, c, .1) }); if (!lod && y === undefined) K.block(s - .3, s + .3, T - 1, T + 12, z - .3, z + .3); };
    /* trees: a dark near group by the water, groves that thicken away from it, singles on the plaza */
    for (const q of [['gumA', 108, 36.5, .9, DUSK], ['oak', 116, 41, .95, DUSK], ['umbA', 122, 37, 1, DUSK], ['gumB', 113, 50, .95, DUSK], ['umbB', 103, 41, .95, DUSK], ['weep', 98.5, 43.5, .8, OL], ['sap', 95, 39, .9, FRESH], ['sap', 66, 37.5, 1, FRESH], ['weep', 64, 41.5, .95, OL], ['gumA', 59, 47, .85, OL], ['oak', 53, 44, .85, DUSK], ['umbA', 46, 40, .95, OL], ['gumB', 71, 58, .8, DUSK], ['umbB', 86, 61, 1, DRY], ['gumA', 99, 62, .95, DRY], ['dry', 90, 57, 1, DRY], ['oak', 36, 50, .9, OL], ['umbA', 28, 42, .85, DRY], ['weep', 20, 38, .9, OL]]) tree(...q, undefined, true);
    for (let i = 0; i < 330; i++) { const s = r.range(-206, 206), z = edgeAt(s) + 11 + 58 * r() ** 1.25, x = core(s); if (z > 94 || (x < 16 && z < 67) || (s > STAIR.s0 - 5 && s < STAIR.s1 + 4 && z > 60 && z < 80) || (s > 54 && s < 112 && z < 62)) continue; const g = noise(s * .055 + 12, z * .07 + 3); if (g < .44) continue; ground(s, z, wetAt); if (wetAt[2] > .7) continue;
      const u = r(), t = g > .66 ? (u < .35 ? 'gumA' : u < .6 ? 'gumB' : u < .85 ? 'oak' : 'sap') : (u < .3 ? 'umbA' : u < .5 ? 'umbB' : u < .72 ? 'dry' : u < .86 ? 'weep' : 'sap'); tree(t, s, z, r.range(.62, 1.12), r.pick([OL, OL, DUSK, DRY, FRESH])); }
    for (const [i, t, k, s, z] of [[1, 'umbB', .82, 95, 3], [0, 'oak', .5, 34, -3], [0, 'weep', .62, 43, -2.6], [2, 'umbA', .6, 1, 4.6], [0, 'sap', .9, 29, -1]]) tree(t, s, z, k, i === 1 ? DUSK : OL, ISLANDS[i][1], true);
    tree('umbB', 99.6, -12.6, .85, DUSK, T + .5, true); if (lod < 2) for (let k = 0; k < 26; k++) I.add(r.pick(['grass', 'bush', 'gold', 'white', 'reed']), r.range(96, 103.6), T + .42, r.range(-13.6, -11.6), { k: r.range(.4, .9), yaw: r() * 6, c: jitter(r, r.pick([OL, DRY])) });
    TRAYS.forEach(([f, , y], i) => { const cs = f.reduce((a, p) => a + p[0], 0) / 4, cz = f.reduce((a, p) => a + p[1], 0) / 4; for (let k = 0; k < 4 - i; k++) tree(r.pick(['umbB', 'dry', 'weep', 'oak']), cs + r.range(-7, 8), cz + r.range(-3.5, 3.5), r.range(.55, .85), OL, y); if (lod < 2) for (let k = 0; k < 26; k++) I.add(r.pick(SHRUB), cs + r.range(-9, 9), y - .1, cz + r.range(-4.5, 4.5), { k: r.range(.7, 1.5), yaw: r() * 6, c: jitter(r, OL) });
      if (lod < 2) for (let k = 0; k < 12; k++) { const t = k / 12; I.add('vine', f[0][0] + (f[1][0] - f[0][0]) * t + .2, y, f[0][1] + (f[1][1] - f[0][1]) * t, { yaw: Math.PI / 2, ky: r.range(.2, .5), c: jitter(r, OL) }); } });
    tree('dry', 135.2, -8.9, .9, OL, 325); tree('sap', 139, -8.9, .8, OL, 325);
    /* undergrowth: shrubs in drifts, rushes at the water, ferns under the groves. Grass itself is drawn by the ground shader's partner */
    if (lod < 2) {
      const step = lod ? 4.6 : 2.1; I.near(T - 4, T + 16, lod ? 900 : 120);
      for (let s = -209; s < 209; s += step) for (let z = 24; z < 96; z += step) {
        const p = s + r.range(-.7, .7) * step, q = z + r.range(-.7, .7) * step; if (q < edgeAt(p) + 9 || Math.abs(p) > 209.5 || q > 96) continue; const h = ground(p, q, wetAt);
        if (wetAt[0] > .25 || wetAt[1] > .35 || (core(p) < 13 && q < 66) || (p > STAIR.s0 - 1 && p < STAIR.s1 + 1 && q > STAIR.z0 - 1 && q < STAIR.z1 + 1)) continue; const n = noise(p * .07 + 90, q * .09 + 90), u = r();
        if (wetAt[1] > .02 && u < .8) I.add('reed', p, h - .1, q, { k: r.range(.4, .85), yaw: r() * 6, c: jitter(r, OL) });
        else if ((n > .46 && u < (n - .36) * 1.5 || u < .05) && wetAt[2] < .8) I.add(r.pick(['bush', 'bushB', 'gold', 'bush', 'bushB', 'white']), p, h - .12, q, { k: r.range(.45, 1.35) * (lod ? 1.6 : 1), ky: r.range(.7, 1.3), yaw: r() * 6, c: jitter(r, r.pick([OL, DUSK, DRY])) });
        else if (lod && u < .6) I.add('grass', p, h - .06, q, { k: r.range(.8, 1.6), ky: .7, yaw: r() * 6, c: jitter(r, DRY) });
      }
      for (const [f, y] of ISLANDS) { const cs = f.reduce((a, p) => a + p[0], 0) / f.length, cz = f.reduce((a, p) => a + p[1], 0) / f.length; for (let k = 0; k < (lod ? 14 : 60); k++) { const s = cs + r.range(-12, 12), z = cz + r.range(-6, 6); if (!inside(f, s, z)) continue; I.add(r.pick(['grass', 'grass', 'bush', 'bushB', 'white', 'reed']), s, y - .08, z, { k: r.range(.3, .75), yaw: r() * 6, c: jitter(r, r.pick([OL, DUSK])) }); } }
      I.near();
    }
    if (!lod) for (let s = 131.6; s < 147; s += .7) I.add(r.pick(['bush', 'bushB', 'grass']), s, 324.9, -9 + r.range(-.7, .7), { k: r.range(.5, .9), yaw: r() * 6, c: jitter(r, OL) });
    /* rocks: big fractured blocks build the steps, smaller ones and rubble lie where water would leave them */
    const rock = (s, z, k, ky, y, sink = .3) => I.add('rock' + r.int(0, 4) + (lod > 1 ? 'c' : lod || k < 1.35 ? 's' : ''), s, (y ?? ground(s, z)) - k * sink, z, { k, ky, kx: r.range(.85, 1.35), yaw: r() * 6, tilt: r.range(-.14, .14), c: jitter(r, [1, 1, 1], .16) });
    if (lod < 3) {
      const [v1, v2, v3] = VEILS;
      for (const q of [[93.5, 45.5, 3.2, .8], [97, 50, 3.4, .9], [96, 54.5, 3, 1], [89, 53.5, 2.8, .8], [82, 50.5, 3.4, .95], [77, 47.6, 3.2, .9], [72.6, 45, 3, .95], [69.4, 40.5, 2.7, .85], [69, 36.6, 2.6, .8], [88.8, 39.6, 2.6, .85], [87.6, 35.6, 2.4, .8], [91.5, 41.6, 2.8, .8], [66.5, 33.6, 2, .7], [86.6, 32.6, 1.9, .7], [94.5, 38, 1.8, .7], [63.8, 38.4, 2.2, .75], [98.5, 44.4, 2, .75]]) rock(...q);
      // stones along both lips split the water into strands
      for (const [cs, cz, y, w, n] of [[79.3, 37.7, 321.5, 8.2, 9], [77.1, 33, 318.7, 7.2, 8]]) for (let i = 0; i < n; i++) { const t = (i + r.range(.2, .8)) / n * 2 - 1; rock(cs + t * w, cz - t * w * .3 + r.range(-.2, .5), r.range(.45, 1.05), r.range(.7, 1), y, .1); }
      for (let i = 0; i < 26; i++) { const t = r() * 2 - 1, up = r.chance(.5); rock((up ? 78.4 : 76.6) + t * 7, (up ? 35.6 : 30.4) + r.range(-1.2, 1.2), r.range(.25, .7), r.range(.6, .9), up ? 319 : 315.4, .1); }
      // the front of the outcrop: courses of blocks stepping up from the promenade on both sides of the water
      for (const [a, b] of [[54, 68.5], [86.5, 108]]) for (let row = 0; row < 3; row++) for (let s = a + row * .8; s < b; s += r.range(1.5, 3.4)) { const z = 33.4 + row * 1.9 + r.range(-.5, .5), h = ground(s, z); if (h < T + .5 && row) continue; rock(s, z, r.range(.9, 2.1) * (1 - row * .1), r.range(.6, .95), h, .35); }
      I.near(T - 4, T + 16, 90);
      for (let i = 0; i < 260; i++) { const s = r.range(54, 106), z = r.range(29.5, 60); ground(s, z, wetAt); if (wetAt[2] < .18 || wetAt[1] > .7) continue; rock(s, z, r.range(.12, .3) + 1.1 * r() ** 4, r.range(.5, .9)); }
      for (let i = 0; i < 90; i++) { const s = r.range(-205, 205), z = edgeAt(s) + r.range(13, 66); if (z > 94 || core(s) < 13 || noise(s * .09, z * .09 + 60) < .5) continue; const k = r.range(.2, .5) + 1.5 * r() ** 3; rock(s, z, k, r.range(.5, .8)); for (let j = 0; j < 4; j++) rock(s + r.range(-1.6, 1.6) * k, z + r.range(-1.6, 1.6) * k, k * r.range(.1, .3), .7); }
      I.near();
    }
    /* canyon floor: forest and clearings. Whole trees near the ground, plain crowns from above */
    { const P = FLOOR_POOL, step = lod > 1 ? 11 : 7.6; for (let s = -206; s < 208; s += step) for (let z = -30; z < 31; z += step) { const p = s + r.range(-.4, .4) * step, q = z + r.range(-.4, .4) * step, x = core(p); if (Math.abs(q) > 31 || Math.hypot((p - P.s) / (P.rs + 2), (q - P.z) / (P.rz + 2)) < 1 || (x < 12 && Math.abs(q) > 27) || Math.abs(q - floorPath(p)) < 4.5 || noise(p * .045 + 30, q * .06 + 30) < .33) continue; const k = r.range(.75, 1.35), c = jitter(r, r.pick([[.92, .92, .7], [1.05, .92, .58], [.8, .86, .66]]));
        if (lod < 2) { if (r.chance(.4)) { I.near(156, 9999, 0); I.add('blob', p, 8.5, q, { k: 9.5, c: [.8, .9, .6] }); } I.near(0, 26, 130); I.add('broad' + (lod || r.chance(.5) ? '1' : ''), p, -.1, q, { k, yaw: r() * 6, c }); if (!lod) { I.near(0, 8, 60); for (let i = 0; i < 17; i++) { const a = p + r.range(-4.6, 4.6), b = q + r.range(-3.8, 3.8); if (Math.abs(b - floorPath(a)) > 2.8 && Math.abs(b) < 32) I.add(r.pick(['bush', 'bushB', 'grass', 'bush', 'bushB']), a, -.04, b, { k: r.range(.4, 1.25), yaw: r() * 6, c: jitter(r, OL) }); } } I.near(200, 520, 40); I.add('blob', p, 9.6 * k, q, { k: 5.6 * k, yaw: r() * 6, c: [c[0] * .8, c[1] * .8, c[2] * .8] }); I.near(); }
        else I.add('blob', p, 8.5, q, { k: 6.6, c: [.8, .9, .6] }); }
      if (lod < 3) for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283; rock(P.s + Math.cos(a) * P.rs * .97, P.z + Math.sin(a) * P.rz * .97, r.range(.5, 1.6), .7, .1); } }
    /* hedges and small trees on the ordinary boulevards, planters in the hall, and the roof */
    if (lod < 2) for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) { const hall = k === 3 && sg > 0; if (!lod) I.near(k * 100, k * 100 + 5, 60); for (let s = -205; s < 205; s += lod ? 3 : hall ? .8 : 2.1) { if (core(s) < 12.5 || noise(s * .06 + k * 9, sg + 30) < (hall ? .53 : .4)) continue; I.add(r.pick(['bush', 'bushB', 'white', 'gold']), s, k * 100 + (hall ? .45 : 0), sg * r.range(33, 34.5), { k: r.range(.8, 1.4), yaw: r() * 6, c: jitter(r, OL) }); if (r.chance(lod ? .2 : .1)) I.add('dryS' + lo, s, k * 100 - .1, sg * 34, { k: r.range(.6, .8), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); }
    if (lod < 3) { if (!lod) I.near(500, 512, 260); for (let i = 0; i < 60; i++) { const s = r.range(-205, 205), sg = r.pick([-1, 1]); I.add(r.pick(['gumR', 'gumS', 'gumR']) + lo, s, 500.2, sg * (core(s) < 14 ? r.range(70, 86) : r.range(52, 86)), { k: r.range(.5, .8), yaw: r() * 6, c: jitter(r, OL) }); } I.near(); }
    /* visitors in the middle distance; every one stands on a floor that exists */
    if (lod < 2) {
      const fig = (s, z, y) => I.add('fig' + (r.chance(.8) ? r.int(1, 6) : 0), s, y, z, { k: r.range(.93, 1.05), yaw: r() * 6.283, c: jitter(r, [1, 1, 1], .25) });
      const group = (s, z, n, spread) => { for (let i = 0; i < n; i++) { const p = s + r.range(-1, 1) * spread, q = z + r.range(-1, 1) * spread * .7; if (q >= edgeAt(p)) { const h = ground(p, q, wetAt); if (wetAt[1] < .2) fig(p, q, h); } else if (inside(PROW, p, q) && !inside(POOL, p, q)) fig(p, q, T); } };
      I.near(T - 4, T + 16, 90);
      for (const [s, z, n, d] of [[118, 14, 5, 1.6], [114, 19, 6, 1.6], [100, 24, 7, 3], [88, 25, 8, 3], [70, 25, 9, 3.4], [58, 24, 6, 2.4], [44, 22, 9, 3], [30, 20, 7, 3], [12, 20, 9, 4], [-14, 18, 8, 5], [-36, 25, 9, 4], [22, -8.6, 7, 2.4], [8, -6.6, 4, 1.6], [-20, 0, 7, 3], [104, 33, 7, 3], [100, 38, 5, 2], [58, 34, 6, 3], [40, 33, 9, 5], [15, 32, 8, 5], [-24, 34, 8, 5], [-70, 34, 9, 6], [-110, 33, 8, 7], [-170, 33, 8, 7], [178, 31, 6, 4]]) group(s, z, n, d);
      for (let i = 0; i < 90; i++) { const s = r.range(-60, 126), z = r.range(33, 62); if (ground(s, z, wetAt) > 321 || wetAt[1] > .02 || wetAt[2] > .6) continue; for (let k = r.int(1, 3); k > 0; k--) { const a = s + r.range(-1, 1), b = z + r.range(-1, 1); fig(a, b, ground(a, b)); } }
      for (const y of [100, 200, 400, 500]) { I.near(y, y + 2, 50); for (const sg of [-1, 1]) for (let i = 0; i < 26; i++) { const s = r.range(-208, 208); fig(s, sg * r.pick([27, 27, 29.5, 38, 40]), y); } } I.near();
      { const R = RUN_B, u = R.l + 1.6, e = R.n[0] > 0 ? 1 : -1; for (let i = 0; i < 9; i++) { const o = r.range(-4.6, 6.4) * e; fig(R.p[0] + R.d[0] * u + R.n[0] * o, R.p[1] + R.d[1] * u + R.n[1] * o, R.y(R.l) - .15); } }
    }
    /* spray and mist */
    const mist = (s, y, z, w, h, a, warm = 0, drift = .2) => I.add('mist', s, y, z, { kx: w, ky: h, c: [a, warm, drift] });
    if (lod < 3) {
      mist(83.5, 323.4, 44, 13, 5, .42, 0, 1); mist(84, 328, 45, 9, 13, .16, 0, 1); mist(76, 323, 39.4, 7, 4, .34, 0, 1); mist(91.5, 323.6, 49.4, 6, 4, .3, 0, 1); mist(78, 319.8, 36, 15, 3, .26, 0, 1); mist(76.6, 316.3, 31, 16, 2.6, .3, 0, 1); mist(75, 316.2, 22, 22, 2.2, .12, .1, .6);
      mist(75, 300, -17, 30, 22, .14, 0, .8); mist(75, 260, -17, 34, 60, .13, 0, .6); mist(75, 190, -16, 40, 80, .12, 0, .5); mist(75, 90, -14, 44, 90, .14, 0, .5); mist(75, 8, -14, 46, 24, .5, 0, .6); mist(75, 26, -14, 30, 50, .24, 0, .6);
      for (let i = 0; i < 12; i++) mist(r.range(-10, 60), 318.5 + r.range(0, 4), r.range(48, 90), r.range(24, 44), r.range(5, 9), r.range(.08, .16), .6, .1);
      for (let i = 0; i < 14; i++) mist(r.range(-205, -50), 322 + r.range(0, 40), r.range(-22, 40), r.range(40, 80), r.range(14, 40), r.range(.08, .16), r.range(.1, .5), .1);
      for (let i = 0; i < 24; i++) mist(r.range(-205, 205), r.range(6, 26), r.range(-24, 24), r.range(35, 70), r.range(10, 22), r.range(.1, .26), .1, .1);
    }
  }

  /* ---------- one build of the whole district per level of detail ---------- */
  const built = new Map();
  function district(lod) {
    let d = built.get(lod); if (d) return d; const I = new Scatter(), K = architecture(lod, planting(I, lod)); landMeshes(K, lod); populate(I, K, lod);
    // veils of lit air, crosswise, denser down the canyon
    const V = (s, a, warm, y0 = 300, y1 = 500, z0 = -40, z1 = 40) => { const b = K.buf('veil', bayOf(s)), c = (bayOf(s) - BAY0) * 140; const k = b.p.length / 3; for (const [z, y, u, v] of [[z0, y0, 0, 0], [z1, y0, 1, 0], [z1, y1, 1, 1], [z0, y1, 0, 1]]) { b.p.push(s - c, y, z); b.n.push(1, 0, 0); b.u.push(u, v); b.c.push(1, 1, 1); b.f.push(a, warm, s * .37 + 90, .3); } b.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    [[-82, .08, .1], [-112, .10, .1], [-142, .13, .08], [-172, .17, .06], [-206, .24, .05]].forEach(v => V(...v));
    d = { K, I, falls: fallMeshes(lod), parts: {} }; built.set(lod, d); return d;
  }
  function buildBay(i, lod) {
    if (i < 40 || i > 42) return null;
    const d = district(lod); if (d.parts[i]) return d.parts[i];
    const meshes = [...d.K.meshes(i, mats), ...d.I.meshes(i, proto)]; for (const m of meshes) if (m.material === mats.veil.material) m.geometry.setAttribute('uv', m.geometry.attributes.aUv);
    if (d.falls[i]) meshes.push({ geometry: d.falls[i], ...mats.fall });
    // the terrain answers through extraGround, so the parts only carry flat floors
    return d.parts[i] = { meshes, walk: d.K.walk[i], solid: d.K.solid[i] };
  }

  /* ---------- walking on the hills, the plaza and through the shallow pool ---------- */
  const near = s => ctx.chunks.live.get(BAY0 + Math.round(s / 140))?.lod === 0;
  ctx.chunks.extraGround.push((X, z) => {
    const s = X - X0; if (s < -210 || s > 210 || z > 96.6 || z < -16 || !near(s)) return null;
    if (z < edgeAt(s)) { if (!inside(PROW, s, z)) return null; if (!inside(POOL, s, z)) return T; for (const [f, y] of ISLANDS) if (inside(f, s, z)) return y; return WATER - .09; }
    if (s > STAIR.s0 && s < STAIR.s1 && z > STAIR.z0 && z < STAIR.z1) return null; return ground(s, z); });
  ctx.on('ready', () => { for (const [a, b, z0, z1, n] of [[110, 122, 15, 22, 7], [94, 122, 23, 30, 16], [62, 92, 22.8, 27.4, 9], [24, 60, 23, 30, 14], [-56, 22, 23, 30, 12], [114, 118.5, -2, 10, 3]]) ctx.systems.people?.addArea?.({ X0: X0 + a, X1: X0 + b, z0, z1, y: T, count: n }); });

  /* ---------- grass round the visitor: a fine ring and a coarse one ---------- */
  const lawns = [];
  if (ctx.q.name !== 'low') for (const [R, count, blades, seg, width, tall, seed] of [[15, 5200, 8, 2, .0062, .62, 3], [62, 9500, 6, 1, .026, .72, 5]]) {
    const n = Math.round(count * density), g = new THREE.InstancedBufferGeometry(), c = grassClump(seed, blades, seg, width), r = rng(seed, 77), cell = new Float32Array(n * 4); for (let i = 0; i < cell.length; i++) cell[i] = r();
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.U, 2)); g.setIndex(c.I); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, mats.grass(R, tall)); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.raycast = () => {}; ctx.scene.add(m); lawns.push(m); }

  /* ---------- the pool's reflection: big shapes, trees and falls seen from below the surface, at half size ---------- */
  let glass = null; const LAYER = 7, vp = new THREE.Vector3(), look = new THREE.Vector3(), MAPPED = new Set([mats['clad+'], mats['glow+'].material, mats.fall.material]);
  function reflect() {
    const cam = ctx.camera, R = ctx.renderer, size = R.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, size.x >> 1), h = Math.max(2, size.y >> 1);
    if (!glass) { glass = { rt: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera() }; glass.cam.layers.set(LAYER); mats.mirror.tMir.value = glass.rt.texture; }
    if (glass.rt.width !== w || glass.rt.height !== h) glass.rt.setSize(w, h);
    const v = glass.cam; vp.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(look); v.position.set(vp.x, 2 * WATER - vp.y, vp.z); v.up.set(0, 1, 0).applyQuaternion(cam.quaternion); v.up.y *= -1; look.y *= -1; v.lookAt(look.add(v.position)); v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mats.mirror.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    for (let i = 40; i <= 42; i++) { const c = ctx.chunks.live.get(i); if (!c || c.mirrored === c.group.children.length) continue; c.mirrored = c.group.children.length; for (const o of c.group.children) if (o.userData.reach === undefined && (MAPPED.has(o.material) || o.isInstancedMesh && leaf && o.material === leaf.m?.material && o.geometry.index?.count > 1500)) o.layers.enable(LAYER); }
    const old = R.getRenderTarget(), auto = R.shadowMap.autoUpdate, need = R.shadowMap.needsUpdate; mats.mirror.uMir.value = 0; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false; ctx.scene.traverse(o => { if (o.isLight) o.layers.enable(LAYER); });
    const ca = R.getClearAlpha(); R.setClearAlpha(0); R.setRenderTarget(glass.rt); R.clear(); R.render(ctx.scene, v); R.setClearAlpha(ca); R.setRenderTarget(old); R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = need; mats.mirror.uMir.value = 1;
  }
  let tick = 0;
  function update() {
    const p = ctx.player, s = p.X - X0, here = Math.abs(s) < 260 && p.y > T - 8 && p.y < 420; for (const m of lawns) m.visible = here && p.y < T + 45 && p.z > -40;
    mats.mirror.uMir.value = 0; if (ctx.q.name === 'low' || !here || p.y < T - 1 || s < -120 || s > 200) return; if (tick++) reflect();   // the first frame has no shadow maps yet
  }
  return { name: 'hero-falls', heroes: ['falls'], buildBay, views, update };
}
