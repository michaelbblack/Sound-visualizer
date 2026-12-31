// Waterfall terraces, bays 40-42 (X 5530 to 5950): copper-lined bars thrust over a
// hanging landscape where a tall fall breaks into cascades and drops off a dark
// ribbed edge. Replaces buildings, public realm and planting in these bays.
//   hero-falls-kit.js        polygon builder and instance lists
//   hero-falls-materials.js  finishes, ground, water, mist
//   hero-falls-land.js       terrace landscape, falls, rocks, trees, figures
//   hero-falls-arch.js       decks, bars, bridges, ordinary blocks
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { Scatter, X0, BAY0, bayOf, spans } from './hero-falls-kit.js';
import { materials, leafLight, BOUNCE, HAZE } from './hero-falls-materials.js';
import { architecture, LOOK } from './hero-falls-arch.js';
import { T, ground, edgeAt, landMeshes, fallMeshes, rockGeometry, savannaTree, figure, noise, smooth, floorPath, STAIR, PLAZA } from './hero-falls-land.js';

export const views = [
  { id: 'falls', name: 'Waterfall terraces', X: X0 + 150, y: LOOK.y, z: -6.6, yaw: 150, pitch: 7.5, hour: 15.6, fov: 63 },
  { id: 'falls-bank', name: 'Beside the cascades', X: X0 + 121, y: T, z: 31, yaw: 141, pitch: 13, hour: 16.6, fov: 68 },
];

export async function create(ctx) {
  const mats = materials(), density = ctx.q.density; mats.pane = { material: M.glassRail, cast: false, receive: false, order: 5 };
  // leaf material, atlas and plant shapes come from the greenery module; without them the district stands unplanted
  let plants = null, CELL = null, leaf = null;
  try {
    const [g, p, a] = await Promise.all([import('./greenery.js'), import('./greenery-plants.js'), import('./greenery-atlas.js')]); plants = p; CELL = a.CELL;
    leaf = () => { if (leaf.m) return leaf.m; const m = g.plantAt([{ type: 'acacia', x: 0, y: 0, z: 0 }], 0)?.meshes[0]; if (!m) return null; return leaf.m = { material: leafLight(m.material), depthMaterial: m.depthMaterial }; };
  } catch (e) { ctx.problem?.('hero-falls planting', e); }

  const peopleMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 'falls-people', {
    vertex: 'if(distance((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz,cameraPosition)<9.) transformed*=0.;', fPars: BOUNCE,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix));', final: HAZE });

  /* ---------- shapes for the instance lists ---------- */
  const cache = new Map(), TREES = { gumA: [1, 14, { flat: .55, cards: 22, leaf: .034 }], gumB: [2, 17, { flat: .35, fork: .34, cells: ['olive', 'acacia', 'olive'], cards: 22, leaf: .034 }], gumC: [3, 11, { flat: .7, fork: .24, cards: 20, leaf: .035 }], gumD: [5, 12, { flat: .4, cells: ['ficus', 'olive', 'olive'], cards: 22, leaf: .034 }], dryS: [8, 6, { flat: .5, fork: .26, cards: 5, leaf: .075, depth: 2 }], dry: [8, 6, { flat: .5, fork: .26, cards: 16, leaf: .045 }] };
  function proto(key) {
    if (cache.has(key)) return cache.get(key); let v = null;
    if (key.startsWith('rock')) v = { geometry: rockGeometry(+key[4], key[5] === 'c' ? 2 : 5), material: mats.rock };
    else if (key === 'mist') v = { geometry: new THREE.PlaneGeometry(1, 1), ...mats.mist };
    else if (key.startsWith('fig')) v = { geometry: figure(+key[3]), material: peopleMat, cast: true };
    else if (plants && leaf()) {
      const L = leaf(), c = (geometry, cast = false) => ({ geometry, ...L, cast }), k = key.replace(/[01]$/, ''), lo = key.endsWith('1');
      if (TREES[k]) v = c(savannaTree(plants, CELL, TREES[k][0], TREES[k][1], { ...TREES[k][2], lod: lo }), true);
      else if (key === 'grass') v = c(plants.tuft('grass', 1.1, .75)); else if (key === 'reed') v = c(plants.tuft('reed', 1.3, 1.9));
      else if (key === 'bush') v = c(plants.shrub(CELL.olive, 2, 20, .4)); else if (key === 'bushB') v = c(plants.shrub(CELL.round, 1, 18, .42)); else if (key === 'gold') v = c(plants.shrub(CELL.amber, 6, 16, .38)); else if (key === 'white') v = c(plants.shrub(CELL.white, 5, 16, .4));
      else if (key === 'vine') v = c(plants.vine(2, 6, 4, 5), true); else if (key === 'vineFar') v = c(plants.vine(2, 6, 4, 2, 1)); else if (key === 'broad') v = c(plants.tree('broad', 0, density), true); else if (key === 'broad1') v = c(plants.tree('broad', 1, density), true); else if (key === 'blob') v = c(plants.blob('blob'));
      if (v) v.geometry.userData.shared = true;
    }
    cache.set(key, v); return v;
  }

  /* ---------- placement ---------- */
  const DRY = [1.55, 1.15, .52], DUSK = [1.0, .68, .46], OL = [1.35, 1.0, .66], jitter = (r, c, a = .16) => { const k = r.range(1 - a, 1 + a); return [c[0] * k * r.range(.94, 1.06), c[1] * k, c[2] * k]; };
  function planting(I, lod) {
    return {
      ledge(a, b, y, z, sg, drop, r) { if (lod > 1) return; for (let s = a + 1.6; s < b - 1; s += lod ? 5 : 3.4) { const n = noise(s * .11 + 50, y * .06 + sg * 9 + 50); if (n < .52) continue; I.add(lod ? 'vineFar' : 'vine', s, y, z - sg * .15, { yaw: sg > 0 ? Math.PI : 0, ky: Math.min(1.5, Math.max(.25, drop * (n - .3) / 5)), c: jitter(r, n > .72 ? [1.6, 1.15, .5] : OL) }); if (r.chance(.6)) I.add(r.pick(['bush', 'bushB', 'gold']), s, y - .1, z + sg * r.range(.4, 1.6), { k: r.range(.8, 1.6), yaw: r() * 6, c: jitter(r, OL) }); } },
      bridge(s, w, y) { const r = rng(s, 71); for (const e of [-1, 1]) for (let z = -24; z <= 24; z += lod ? 3 : 1.5) { I.add(r.pick(['bush', 'bushB', 'gold', 'bushB']), s + e * (w - .8), y, z, { k: r.range(.9, 1.5), yaw: r() * 6, c: jitter(r, [1.1, 1.05, .6]) }); if (r.chance(.4)) I.add('vine', s + e * (w + .15), y - .1, z, { yaw: e * Math.PI / 2, ky: r.range(.3, 1), c: jitter(r, OL) }); }
        for (let i = 0; i < w * 1.2; i++) I.add('dryS0', s + r.pick([-1, 1]) * (w - 1.2), y - .1, r.range(-23, 23), { k: r.range(.6, .95), yaw: r() * 6, c: jitter(r, [1.1, 1.05, .6]) }); },
    };
  }
  function populate(I, K, lod) {
    const r = rng(40, 4), lo = lod ? '1' : '0', tree = (t, s, z, k, c, y) => { I.add(t + lo, s, (y ?? ground(s, z)) - .15, z, { k, yaw: r() * 6.283, c: jitter(r, c, .1) }); if (!lod) K.block(s - .3, s + .3, T - 1, T + 12, z - .3, z + .3); };
    // trees that make the picture, then a scatter
    for (const q of [['gumA', 126, 39.5, 1.12, DUSK], ['gumB', 117, 66, 1.75, DUSK], ['gumB', 127, 72, 1.6, DUSK], ['gumD', 122, 57, 1.1, DUSK], ['gumD', 99.5, 86, 1.05, [1.15, 1, .55]], ['gumA', 92, 82, .85, [1.25, 1.02, .5]], ['gumC', 83.5, 74, .8, DUSK], ['gumC', 84, 51.8, 1.02, [.8, .74, .45]], ['gumB', 60, 60, .82, DUSK], ['gumB', 52, 55, .9, DUSK], ['gumA', 45, 62, .72, DUSK], ['gumD', 34, 53, .82, DUSK], ['dry', 82, 37, .85, [1.5, 1.05, .45]], ['gumD', 4, 34, .95, OL], ['gumB', -5, 30, .72, OL], ['gumC', -14, 28, .85, OL], ['gumA', -30, 40, .8, OL], ['gumD', 14, 60, .8, OL], ['gumC', 70, 70, .8, DRY]]) tree(...q);
    for (let i = 0; i < 46; i++) { const s = r.range(-205, 205), z = edgeAt(s) + r.range(16, 66), x = Math.abs(s - Math.round(s / 140) * 140); if (z > 95 || (x < 17 && z < 68) || (s > 56 && s < 140) || (s > STAIR.s0 - 5 && s < STAIR.s1 + 4 && z > 60 && z < 80)) continue; tree(r.pick(['gumA', 'gumB', 'gumC', 'gumD', 'dry']), s, z, r.range(.6, .95), r.pick([OL, DUSK, DRY])); }
    for (let s = -36; s < 84; s += r.range(9, 15)) tree('dryS', s, -13.6, r.range(.6, .9), OL, T);
    for (const [s, z, k] of [[93, -2.4, .7], [92.2, 4, 1.05], [92.6, 9.5, .7], [93, -9, .85], [40, -9, 1.1], [30, -8.5, .9], [-10, 8, 1.2], [-4, 8.6, .9], [80, -10, .8]]) tree('dry', s, z, k, [1.35, 1.02, .55], T - .1);
    for (const [s, k, c] of [[135.2, .95, DUSK], [138.4, .8, DUSK]]) tree('dry', s, -8.9, k, c, 325);
    tree('dry', 147.9, -9.2, 1.0, DUSK, LOOK.y); tree('dry', 148.3, -13, .8, DUSK, LOOK.y);
    // undergrowth
    if (lod < 2) {
      const step = lod ? 4.2 : 1.55, fx = [0, 0, 0, 0];
      for (let s = -209; s < 209; s += step) for (let z = 24; z < 96; z += step) {
        const p = s + r.range(-.7, .7) * step, q = z + r.range(-.7, .7) * step; if (q < edgeAt(p) + 8 || Math.abs(p) > 209.5 || q > 96) continue; const h = ground(p, q, fx), x = Math.abs(p - Math.round(p / 140) * 140);
        if (fx[0] > .25 || fx[1] > .3 || (x < 13 && q < 66) || (p > STAIR.s0 - 1 && p < STAIR.s1 + 1 && q > STAIR.z0 - 1 && q < STAIR.z1 + 1)) continue; const n = noise(p * .07 + 90, q * .09 + 90), u = r(), crowd = p > 100 && p < 124 && q > 34 && q < 50;
        const gold = smooth(.35, .7, fx[3] + (n - .5)), c = [.9 + 1.3 * gold, .85 + .55 * gold, .42 + .08 * gold];
        if (u < .16 + n * .3 && n > .44 && !crowd) I.add(r.pick(['bush', 'bushB', 'gold', 'bush', 'white']), p, h - .1, q, { k: r.range(.7, 1.6) * (lod ? 1.5 : 1), yaw: r() * 6, c: jitter(r, c) });
        else if (fx[2] < .6 && u < .93) I.add('grass', p, h - .06, q, { k: r.range(.35, .8) * (crowd ? .6 : 1) * (lod ? 1.8 : 1), ky: r.range(.7, 1.2), yaw: r() * 6, c: jitter(r, c) });
      }
      for (let s = PLAZA.s0 + 2; s < 90; s += lod ? 2.6 : 1.1) { I.add(r.pick(['bush', 'bushB', 'gold', 'white']), s, T - .1, PLAZA.z0 + r.range(.6, 2), { k: r.range(.7, 1.3), yaw: r() * 6, c: jitter(r, OL) }); }
      for (let z = -14; z < 15.5; z += lod ? 1.6 : .7) { I.add(r.pick(['bush', 'gold', 'grass', 'bushB']), 92.5 + r.range(-1.8, 1.4), T - .1, z, { k: r.range(.7, 1.4), yaw: r() * 6, c: jitter(r, [1.4, 1.1, .5]) }); if (r.chance(.5)) I.add('vine', 96.1, T - 1, z, { yaw: Math.PI / 2, ky: r.range(.12, .4), c: jitter(r, [1.3, 1.05, .5]) }); }
      // moss and hanging growth on the leaning wall and bar tops
      if (0) for (let s = 96; s < 158; s += lod ? 5 : 2.4) for (let t = .1; t < 1; t += lod ? .3 : .16) { const n = noise(s * .09 + 7, t * 3 + 3); if (n < .42) continue; I.add('vine', s + r.range(-1, 1), 354 + 29 * t, 64 - 20 * t, { yaw: Math.PI, ky: r.range(.3, .7), kx: 1.1, c: jitter(r, [1.75, 1.15, .36]) }); }
      for (let s = -28; s < 88; s += lod ? 5 : 2.2) { const t = (92 - s) / 122; I.add(r.pick(['bush', 'gold', 'bush']), s, 379.2 - 20.5 * t, 46.5 - 16 * t, { k: r.range(.6, 1.3), yaw: r() * 6, c: jitter(r, [1.4, 1.1, .45]) }); }
    }
    if (!lod) for (let s = 131.6; s < 147; s += .7) I.add(r.pick(['bush', 'bushB', 'grass']), s, 324.9, -9 + r.range(-.7, .7), { k: r.range(.5, .9), yaw: r() * 6, c: jitter(r, OL) });
    // rocks round the cascade and boulders in the meadow
    const RK = lod > 1 ? 'c' : '', rock = (s, z, k, ky, y) => I.add('rock' + r.int(0, 3) + RK, s, (y ?? ground(s, z)) - k * .22, z, { k, ky, kx: r.range(.85, 1.4), yaw: r() * 6, tilt: r.range(-.2, .2), c: jitter(r, [1, 1, 1], .2) });
    if (lod < 3) {
      for (const q of [[86.5, 55, 3.2, .8], [83, 57.5, 3.8, .85], [80.5, 53, 3, .8], [87.2, 48.2, 2.2, .7], [98.8, 57.4, 2.8, .75], [101, 52.5, 2.4, .7], [97.6, 61.5, 2.6, .9], [103.8, 47.6, 1.7, .6], [89.4, 46.4, 1.7, .6], [84.4, 45.6, 1.9, .55], [78, 47.4, 2.4, .6], [95.4, 65.4, 3, .9], [86, 65.6, 3.4, .95], [81, 62.6, 3, .9], [90.5, 67.5, 3, .8], [74, 57, 2.6, .6], [104, 58, 2.1, .7]]) rock(...q);
      for (const [s, z, y] of [[90.2, 52.9, 320.4], [93.4, 53.8, 320.6], [96.2, 54.6, 320.5], [92.3, 48.7, 318.1], [95.7, 48.3, 318.0], [99.4, 49.8, 318.2], [88.8, 51.5, 319.6]]) rock(s, z, r.range(1, 1.5), .8, y);
      for (let i = 0; i < 70; i++) { const t = r(), s = 97 + 18 * t + r.pick([-1, 1]) * r.range(4.2, 7.5), z = 46 - 17 * t + r.range(-1, 1); if (z < edgeAt(s) + 11) continue; rock(s, z, r.range(.25, 1.0), r.range(.45, .8)); }
      for (let i = 0; i < 80; i++) { const s = r.range(-205, 205), z = edgeAt(s) + r.range(14, 66); if (z > 94 || Math.abs(s - Math.round(s / 140) * 140) < 13) continue; rock(s, z, r.range(.3, 1.3), r.range(.5, .8)); }
      for (let i = 0; i < 14; i++) rock(r.range(104, 133), r.range(6, 24), r.range(.5, 1.4), .6, 262.4);
    }
    // canyon floor: forest and clearings
    { const step = lod > 1 ? 11 : 7.6; for (let s = -206; s < 208; s += step) for (let z = -30; z < 31; z += step) { const p = s + r.range(-.4, .4) * step, q = z + r.range(-.4, .4) * step, x = Math.abs(p - Math.round(p / 140) * 140); if (Math.abs(q) > 31 || Math.hypot(p - 118, q - 9) < 11 || (x < 12 && Math.abs(q) > 27) || Math.abs(q - floorPath(p)) < 4.5 || noise(p * .045 + 30, q * .06 + 30) < .33) continue; if (lod < 2) { I.add('broad' + (lod ? '1' : ''), p, -.1, q, { k: r.range(.75, 1.35), yaw: r() * 6, c: jitter(r, [1.15, 1.2, .85]) }); if (!lod) for (let i = 0; i < 9; i++) I.add(r.pick(['bush', 'bushB', 'grass', 'grass', 'gold']), p + r.range(-4, 4), -.02, q + r.range(-3, 3), { k: r.range(.9, 2), yaw: r() * 6, c: jitter(r, OL) }); } else if (lod === 2) I.add('blob', p, 8.5, q, { k: 6.6, c: [.8, .9, .6] }); }
      if (lod < 3) for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; rock(118 + Math.cos(a) * 9.6, 9 + Math.sin(a) * 9, r.range(.7, 1.7), .7, .1); } }
    // hedges and small trees on the ordinary boulevards and the roof
    if (lod < 2) for (let k = 1; k <= 5; k++) for (const sg of [-1, 1]) { if (k === 3 && sg > 0) continue; for (let s = -205; s < 205; s += lod ? 3 : 1.5) { const x = Math.abs(s - Math.round(s / 140) * 140); if (x < 12.5 || noise(s * .06 + k * 9, sg + 30) < .4) continue; I.add(r.pick(['bush', 'bushB', 'white', 'gold']), s, k * 100, sg * r.range(33, 34.5), { k: r.range(.8, 1.4), yaw: r() * 6, c: jitter(r, OL) }); if (r.chance(lod ? .2 : .1)) I.add('dryS' + lo, s, k * 100 - .1, sg * 34, { k: r.range(.6, .8), yaw: r() * 6, c: jitter(r, OL) }); } }
    if (lod < 3) for (let i = 0; i < 60; i++) { const s = r.range(-205, 205), sg = r.pick([-1, 1]); I.add(r.pick(['gumA', 'gumC', 'gumD']) + lo, s, 500.2, sg * (Math.abs(s - Math.round(s / 140) * 140) < 14 ? r.range(70, 86) : r.range(52, 86)), { k: r.range(.5, .8), yaw: r() * 6, c: jitter(r, OL) }); }
    // visitors
    if (lod < 2) {
      const fig = (s, z, y) => I.add('fig' + (r.chance(.8) ? r.int(1, 6) : 0), s, y, z, { k: r.range(.93, 1.05), yaw: r() * 6.283, c: jitter(r, [1, 1, 1], .25) });
      const group = (s, z, n, spread, y) => { for (let i = 0; i < n; i++) { const p = s + r.range(-1, 1) * spread, q = z + r.range(-1, 1) * spread * .7; fig(p, q, y ?? ground(p, q)); } };
      for (const [s, z, n, d] of [[136, 30.5, 5, 1.1], [129, 28.8, 4, .9], [126.8, 28, 6, 2], [122.4, 30.8, 2, .5], [106, 24.6, 3, .8], [103.5, 24, 2, .5], [100, 22, 14, 2.6], [95, 20, 16, 3], [91, 24, 5, 1.2], [84, 24, 6, 2], [70, 22, 8, 3], [55, 20, 7, 3], [40, 22, 9, 4], [20, 21, 8, 4], [0, 23, 7, 5], [-25, 25, 8, 5], [-90, 33, 8, 6], [-150, 33, 8, 7], [178, 31, 6, 4]]) group(s, z, n, d);
      for (let i = 0; i < 170; i++) { const s = 113 + r.range(-1, 1) * 13, z = 48 + (r() + r() - 1) * 11 + (s - 113) * -.2; if (Math.abs(s - 140) < 13 || ground(s, z) > 319.5) continue; const q = [0, 0, 0, 0]; ground(s, z, q); if (q[1] > .1) continue; fig(s, z, ground(s, z)); }
      for (let i = 0; i < 46; i++) { const s = r.range(20, 78), z = r.range(38, 60); fig(s, z, ground(s, z)); }
      group(47, 20, 3, 1, 358.6); group(43, 17.6, 4, .8, 358.6); group(37, 19.5, 3, 1, 358.6); group(50, 29, 2, 1, 358.6);
      for (let i = 0; i < 22; i++) fig(-31 + r.range(-.4, .2), r.range(-6, 14) * (i % 3 ? .5 : 1) + 4, 400);
      for (const y of [100, 200, 400, 500]) for (const sg of [-1, 1]) for (let i = 0; i < 26; i++) { const s = r.range(-208, 208); fig(s, sg * r.pick([27, 27, 29.5, 38, 40]), y); }
    }
    // spray and mist
    const mist = (s, y, z, w, h, a, warm = 0, drift = .2) => I.add('mist', s, y, z, { kx: w, ky: h, c: [a, warm, drift] });
    if (lod < 3) {
      mist(90, 325, 57, 15, 9, .5, 0, 1); mist(91, 331, 57, 11, 16, .22, 0, 1); mist(94, 321, 52, 14, 5, .34, .1, 1); mist(100, 318, 45, 16, 5, .22, .2, .6); mist(117, 264, 17, 26, 14, .5, 0, 1); mist(118, 277, 18, 16, 30, .22, 0, 1); mist(118, 6, 9, 46, 22, .55, 0, .6); mist(118, 30, 9, 26, 60, .22, 0, .6);
      for (let i = 0; i < 10; i++) mist(r.range(20, 84), 319 + r.range(0, 5), r.range(40, 90), r.range(24, 44), r.range(6, 11), r.range(.10, .2), .75, .1);
      for (let i = 0; i < 16; i++) mist(r.range(-200, 0), 320 + r.range(0, 30), r.range(-20, 60), r.range(40, 80), r.range(18, 44), r.range(.10, .2), r.range(.1, .5), .1);
      for (let i = 0; i < 24; i++) mist(r.range(-205, 205), r.range(6, 26), r.range(-24, 24), r.range(35, 70), r.range(10, 22), r.range(.1, .26), .1, .1);
    }
  }

  /* ---------- one build of the whole district per level of detail ---------- */
  const built = new Map();
  function district(lod) {
    let d = built.get(lod); if (d) return d; const I = new Scatter(), K = architecture(lod, planting(I, lod)); landMeshes(K, lod); populate(I, K, lod);
    // veils of lit air, crosswise, denser down the canyon
    const V = (s, a, warm, y0 = 285, y1 = 545, z0 = -60, z1 = 97) => { const b = K.buf('veil', bayOf(s)), c = (bayOf(s) - BAY0) * 140; const k = b.p.length / 3; for (const [z, y, u, v] of [[z0, y0, 0, 0], [z1, y0, 1, 0], [z1, y1, 1, 1], [z0, y1, 0, 1]]) { b.p.push(s - c, y, z); b.n.push(1, 0, 0); b.u.push(u, v); b.c.push(1, 1, 1); b.f.push(a, warm, s * .37 + 90, s < -40 ? 3.2 : .55); } b.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    [[-52, .11, .05], [-74, .12, .05], [-108, .26, .05], [-150, .36, .05], [-200, .46, .05]].forEach(v => V(...v));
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

  // walking on the hills (kept off the stair opening and the water)
  ctx.chunks.extraGround.push((X, z) => { const s = X - X0; if (s < -210 || s > 210 || z < edgeAt(s) - .2 || z > 96.6 || ctx.chunks.live.get(BAY0 + Math.round(s / 140))?.lod !== 0) return null; if (s > STAIR.s0 && s < STAIR.s1 && z > STAIR.z0 && z < STAIR.z1) return null; return ground(s, z); });
  ctx.on('ready', () => { for (const [a, b, z0, z1, n] of [[121, 134, 27.5, 32, 12], [30, 88, 20, 25, 14], [-50, 28, 21, 25, 10]]) ctx.systems.people?.addArea?.({ X0: X0 + a, X1: X0 + b, z0, z1, y: T, count: n }); });
  return { name: 'hero-falls', heroes: ['falls'], buildBay, views };
}
