// HIDDEN MARINA: gateway, hanging tower, harbour, canal, ships and the water taxi.
//
// DESIGN. The gateway is a nave: a harbour mouth shaped the way the tide shapes a shell, by thin ribs growing one
// behind another. Nineteen ribs of pale cast stone stand 24 m apart. The first seven form tall arches over the
// water; after the tower the arches part at the crown and lean back until they meet the line of the canyon.
//   Light. The gaps between the ribs are open to the sky. Day falls through them in tall bright slots, so the mouth
//   is a rhythm of lit edges and shaded wells all the way in, never a tunnel. Low sun from the sea warms the splays.
//   Forms. One big curve, repeated and slowly changed. Behind the ribs, homes and terraces stand in drums of three
//   storeys; a slow wave of balconies climbs diagonally from rib to rib and carries the planting.
//   Materials. Stone with crushed shell outside; honey and rose glazed tiles on the splayed reveals; timber soffits,
//   dark bronze, warm rooms. Cool sky light on the broad faces, amber within.
//   The Lantern. The thirty-storey tower is a lighthouse hung upside down from three ribs: a round, softly lobed
//   bud of honey glass in a diagonal steel net, wound by three pale blades, ending in a glass-floored lamp room.
//   The harbour. Two crescent moles curl out into open water like hands, with canopies, palms and moored boats. Inside,
//   the ribs return as quarter arches over the quays. The liner is ink blue and ivory and carries three wing sails.
//
// Static geometry of bays 0-8 streams through the chunk system; everything that moves,
// and the canal outside the building, lives in groups placed from absolute X each frame.
import * as THREE from 'three';
import { BAY, WATER_Y } from '../config.js';
import { rng } from '../core/rng.js';
import { Walk, Plants, addMeshes, vista, vineMat, NOCAST } from './marina-kit.js';
import { buildGate, ribMat } from './marina-gate.js';
import { harbourBay, gateQuays, taxiPier, canal, fleet, outerBasin, overBasin, BERTH } from './marina-harbour.js';
import { createChandelier, buildSkybridge } from './marina-chandelier.js';
import { cruiseShip, waterTaxi, yachtGeometry, yachtMat } from './marina-ship.js';
import { M } from '../materials.js';
import { createWater, openBasin, wake, BASIN } from './marina-water.js';
import { plantAt } from './greenery.js';
import { landHeight } from './exterior-geo.js';

/** Places to stand. y is the floor; for drones it is the height of the feet. */
export const views = [
  { id: 'gateway', group: 'Hidden Marina', name: 'Gateway from the sea', note: 'A nave of stone ribs, tall enough for a liner', X: -610, y: 12, z: 40, yaw: -3, pitch: 19, hour: 16.6, mode: 'drone', fov: 64 },
  { id: 'chandelier', group: 'Hidden Marina', name: 'The Lantern', note: 'Thirty storeys hung upside down over the water', X: 176, y: 300, z: 26, yaw: 188, pitch: 6, hour: 17.0, mode: 'drone', fov: 62 },
  { id: 'nave-quay', group: 'Hidden Marina', name: 'Quay in the nave', note: 'Walk through the feet of the ribs', X: -30, y: 0, z: 66, yaw: -14, pitch: 24, hour: 16.4, fov: 72 },
  { id: 'crescents', group: 'Hidden Marina', name: 'Crescent moles from the air', note: 'Boats, palms and canopies on two curved piers', X: -690, y: 190, z: 250, yaw: -26, pitch: -14, hour: 17.3, mode: 'drone', fov: 60 },
  { id: 'nave-out', group: 'Hidden Marina', name: 'Out to sea', note: 'The arches opening towards the evening', X: 250, y: 150, z: 14, yaw: 181, pitch: 8, hour: 17.6, mode: 'drone', fov: 66 },
];

export const CANAL_WEST = -2520;
/** Water taxi piers: berth position, side of the lane and where a passenger stands. */
export const TAXI_STOPS = [
  { id: 'mouth', name: 'Canal mouth, Red Sea', X: -2440, z: 50.6, foot: 55, y: -2.25, sub: 'Look back at the gateway from the coast' },
  { id: 'gate', name: 'Gateway quay', X: 236, z: 59.6, foot: 64, y: -2.25, sub: 'Beside the Lantern, opposite the liner' },
  { id: 'harbour', name: 'Harbour, lift core 5', X: 700, z: 32.9, foot: 37.6, y: 0, sub: 'Lifts and the express station' },
  { id: 'inner', name: 'Inner basin, lift core 8', X: 1120, z: 32.9, foot: 37.6, y: 0, sub: 'Canyon floor and gardens' },
];
const PALM_CACHE = [];
/** Palms asked of the greenery module inside the building (absolute X). Trees on the quays are placed here directly. */
export const palmSpots = () => PALM_CACHE;

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function create(ctx) {
  for (const m of [M.lamp, M.paving, M.lawn, M.water, M.soil]) NOCAST.add(m);
  const walk = new Walk(), gate = buildGate(walk), bridge = buildSkybridge(walk), harbour = new Map(), cache = new Map();
  // Everything walkable is known from the start, whatever is streamed in
  for (let i = 0; i <= 2; i++) harbour.set(i, gateQuays(i, walk)); for (let i = 3; i <= 8; i++) harbour.set(i, harbourBay(i, walk));
  { const g = TAXI_STOPS[1]; taxiPier(harbour.get(2).b, walk, g.X, g.X - 2 * BAY, 1, 62.2, 70); }
  ctx.chunks.extraGround.push((X, z, y) => X < CANAL_WEST - 5 || X > 1200 ? null : walk.ground(X, z, y));
  // open water is not a floor: the land under the basin has been dug away
  ctx.chunks.extraSolid.push((X, y, z, r, h) => X < CANAL_WEST - 5 || X > 1200 ? false : walk.hit(X, y, z, r, h) || y < 2 && y > -2 && overBasin(X, z) && walk.ground(X, z, y + .6) === null);

  const THIN = new Set([M.metalDark, M.metalLight, M.glassRail, M.bronze, M.concrete, M.glassClear]), BULK = new Set([ribMat, M.stone, M.sandConcrete]), SLIM = new Set([M.bronze, M.metalLight, M.concrete, M.timber, M.glassClear]);
  // of a vessel only the few largest parts throw a shadow
  const calm = (g, n) => { const l = []; g.traverse(o => { if (o.isMesh && o.castShadow) l.push(o); }); const size = o => (o.geometry.index?.count ?? 0); l.sort((a, b) => size(b) - size(a)).forEach((o, i) => { if (i >= n) o.castShadow = false; }); return g; };
  const trees = (list, lod) => { const p = list.length ? plantAt?.(list, lod) : null; return p ? p.meshes : []; };
  function buildBay(i, lod) {
    if (i > 8) return null; const meshes = [], X0 = i * BAY, q = harbour.get(i), key = i + '|static', far = lod >= 2;
    const add = m => { if (m) meshes.push(m); }, st = cache.get(key) || (() => { if (i <= 2) q.far.take(gate.bat[i]).take(bridge[i]); const s = { all: q.b.take(q.far.copy()).meshes(), far: q.far.meshes() }; for (const m of s.all) if (m.material === M.metalLight || m.material === M.bronze || m.material === M.concrete) m.cast = false; for (const m of s.all) if (THIN.has(m.material) || m.material === M.lamp) m.geometry.userData.small = true; if (i <= 2) s.gp = pick(gate.plants, X0); cache.set(key, s); for (const m of [...s.all, ...s.far]) m.geometry.userData.shared = true; return s; })();
    // further off, posts, rails and joists are thinner than a pixel, and only the big masses throw a shadow worth drawing
    if (!lod) meshes.push(...st.all); else for (const m of st.far) if (lod === 1 && m.material !== M.glassRail && m.material !== M.water || !THIN.has(m.material) && (i <= 2 || m.material !== M.paving && m.material !== M.timber)) meshes.push(BULK.has(m.material) && lod < 2 ? m : { ...m, cast: false });
    const mirror = i <= 2;
    const area = b => (b[1] - b[0]) * (b[3] - b[2]), front = lod === 0 ? 9 : lod === 1 ? 14 : lod === 2 ? 40 : 90, P = mirror ? gate.pix : q.pix, dx = mirror ? X0 : 0, here = b => !mirror || (b[0] + b[1]) / 2 >= X0 - 70 && (b[0] + b[1]) / 2 < X0 + 70;
    add(P.mesh(dx, b => here(b) && area(b) > front, { cast: lod < 2 })); if (!lod) add(P.mesh(dx, b => here(b) && area(b) <= front, { cast: false, small: true }));
    if (mirror) meshes.push(...(lod < 3 ? st.gp.meshes(X0, { cast: lod === 0 }, true) : st.gp.meshes(X0, { cast: false }, true).slice(0, 1)));
    if (lod < 3) { meshes.push(...q.plants.meshes(0, { cast: lod === 0 }, lod > 0).slice(0, lod < 2 ? 9 : 1)); if (lod < 2 && q.boats.length) meshes.push(...fleet(q.boats, i, -3, lod > 0).map(m => ({ ...m, cast: lod === 0 }))); if (lod < 2) meshes.push(...trees(q.trees, lod)); }
    for (let k = 0; k < meshes.length; k++) if (meshes[k].material === vineMat && meshes[k].cast) meshes[k] = { ...meshes[k], cast: false };
    return { meshes, walk: [], solid: [] };
  }
  /** The plants of one gate bay. */
  function pick(p, X0) { const q = new Plants(rng(3)); for (const k of ['b', 'v', 't']) q[k] = p[k].filter(e => e[0] >= X0 - 70 && e[0] < X0 + 70); return q; }

  // ---------------------------------------------------------------- canal and moving things
  const outside = new THREE.Group(); ctx.scene.add(outside);
  const cn = canal(CANAL_WEST, BASIN.x0, walk), bs = outerBasin(walk); { const m = TAXI_STOPS[0]; taxiPier(cn.b, walk, m.X, m.X, 1, 53.2, 60); } addMeshes(outside, [...cn.b.take(bs.b).meshes().map(m => ({ ...m, cast: m.cast && !SLIM.has(m.material) })), ...bs.plants.meshes(0, { cast: false }, true)]);
  const fine = addMeshes(new THREE.Group(), bs.fine.meshes().map(m => ({ ...m, cast: false }))); outside.add(fine);
  outside.add(vista([[349.4, -1], [620, 38], [1010, 33], [1560, 35], [2300, 31], [3500, 33], [5600, 30]]));
  const fleets = new THREE.Group(); outside.add(fleets); { const l = fleet(bs.boats, 31, WATER_Y, true); addMeshes(fleets, l.map(m => ({ ...m, cast: false }))); l.forEach((m, k) => m.src.forEach((b, i) => { const s = bs.boats.find(q => q.x === b.x && q.z === b.z); s.o = fleets.children[k]; s.i = i; s.m = m.matrices.slice(i * 16, i * 16 + 16); s.c = m.colors.slice(i * 3, i * 3 + 3); })); }
  // boats within a stone's throw are swapped for their full version: rails, fenders, lines, seams in the deck
  const CLOSE = 70, SLOTS = 26, none = new THREE.Matrix4().makeScale(0, 0, 0), mt = new THREE.Matrix4(), tint = new THREE.Color(), detail = {}; let cX = 1e9, cZ = 1e9;
  for (const k of ['big', 'motor', 'sail']) { const o = detail[k] = new THREE.InstancedMesh(yachtGeometry(k), yachtMat, SLOTS); o.count = 0; o.setColorAt(0, tint); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.raycast = () => {}; o.visible = false; fleets.add(o); }
  function berths(p) {
    if (Math.hypot(p.X - cX, p.z - cZ) < 6) return; cX = p.X; cZ = p.z; const touched = new Set(); for (const k in detail) detail[k].count = 0;
    for (const s of bs.boats) { const o = detail[s.k], near = p.y < 60 && Math.hypot(s.x - cX, s.z - cZ) < CLOSE && o.count < SLOTS; if (near) { o.setMatrixAt(o.count, mt.fromArray(s.m)); o.setColorAt(o.count++, tint.fromArray(s.c)); } if (near !== !!s.near) { s.near = near; s.o.setMatrixAt(s.i, near ? none : mt.fromArray(s.m)); touched.add(s.o); } }
    for (const o of touched) o.instanceMatrix.needsUpdate = true; for (const k in detail) { const o = detail[k]; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; }
  }
  openBasin(ctx);
  const SEG = 350, segs = []; for (let x = CANAL_WEST; x < -70; x += SEG) segs.push({ x, list: [...cn.spots, ...bs.spots].filter(p => p.X >= x && p.X < x + SEG).map(p => ({ ...p, x: p.X, y: p.y < 0 ? landHeight(p.X, p.z) - .1 : p.y })), lod: -1, g: null });
  function groves() {
    const hid = ctx.player.X > 300 && ctx.player.y < 100;          // from deep in the hall the bank trees are specks behind the haze
    for (const s of segs) { if (s.g) s.g.visible = !hid; if (hid) continue; const d = Math.max(0, Math.abs(ctx.player.X - s.x - SEG / 2) - SEG / 2) + Math.max(0, ctx.player.y - 60), lod = d < 25 ? 0 : d < 220 ? 1 : d < 1800 ? 2 : 3; if (s.lod === lod) continue; if (!ctx.shot && s.g && Math.abs((s.at ?? 1e9) - ctx.player.X) < 40) continue;
      const g = new THREE.Group(); addMeshes(g, trees(lod < 2 ? s.list : s.list.filter(p => !p.near), lod).map(m => ({ ...m, cast: lod < 2 && m.cast !== false, matrices: m.matrices && (m.count ? m.matrices.slice(0, m.count * 16) : m.matrices) }))); if (s.g) outside.remove(s.g); outside.add(g); s.g = g; s.lod = lod; s.at = ctx.player.X; if (!ctx.shot) return; }
  }
  const keep = [], water = createWater(ctx, [[CANAL_WEST, BASIN.x0, 60], [BASIN.x0, -70, BASIN.z + 1], [-70, 1178, 72]], keep);
  const chand = createChandelier(ctx, walk);

  // The day starts with the ship on its way out, bow to the sea. yaw 0 points inland, pi out to sea.
  const ship = { g: calm(cruiseShip(), 5), X: -250, z: 0, v: -2.6, t: 0, yaw: Math.PI, phase: 'sea', wake: wake(380, 56, 17.5) }; ctx.scene.add(ship.g); water.wakes.add(ship.wake);
  // one call every half hour or so: glide in, slide sideways to the berth, rest, back out into the basin, swing round, leave bow first
  const TURN = -560;
  function sail(dt) {
    const s = ship, lim = 3.1; let go = 0, tz = 0;
    if (s.phase === 'in') { const d = BERTH.X - s.X; go = Math.min(lim, Math.sqrt(2 * .02 * Math.max(d, 0)) + .05); if (d < .3) { s.phase = 'side'; go = 0; } }
    else if (s.phase === 'side') { tz = BERTH.z; if (Math.abs(s.z - tz) < .05) { s.phase = 'rest'; s.t = 0; } }
    else if (s.phase === 'rest') { tz = BERTH.z; if ((s.t += dt) > 420) s.phase = 'off'; }
    else if (s.phase === 'off') { if (Math.abs(s.z) < .3) s.phase = 'back'; }
    else if (s.phase === 'back') { const d = s.X - TURN; go = -Math.min(lim, Math.sqrt(2 * .02 * Math.max(d, 0)) + .05); if (d < .3) { s.phase = 'turn'; s.t = 0; go = 0; } }
    else if (s.phase === 'turn') { s.t += dt; s.yaw = Math.PI * ss(0, 240, s.t); if (s.t > 240) s.phase = 'sea'; }
    else { go = -lim; s.yaw = Math.PI; if (s.X < -3400) { s.phase = 'in'; s.yaw = 0; } }
    s.v += Math.max(-.03 * dt, Math.min(.03 * dt, go - s.v)); if (s.phase === 'side' || s.phase === 'rest' || s.phase === 'turn') s.v = 0; s.X += s.v * dt; const dz = tz - s.z; s.z += Math.sign(dz) * Math.min(Math.abs(dz), .35 * dt * Math.min(1, .15 + Math.abs(dz) / 6));
    const T = ctx.U.uTime.value, ahead = s.v * Math.cos(s.yaw) > 0; s.g.position.set(ctx.rx(s.X), WATER_Y, s.z); s.g.rotation.set(Math.sin(T * .31) * .002, s.yaw, Math.sin(T * .23) * .0008);
    s.wake.position.set(ctx.rx(s.X + 126 * Math.cos(s.yaw)), .03, s.z); s.wake.rotation.y = s.yaw; s.wake.material.uniforms.uS.value = ahead ? Math.abs(s.v) / lim : 0;
  }

  // launches and a yacht or two, each on a long narrow loop beside the fairway
  const craft = [];
  { const r = rng(64), kinds = [['motor', 13, 5.2], ['big', 24, 4.1], ['motor', 11, 6.5], ['sail', 15, 2.6], ['motor', 15, 4.8], ['motor', 10, 5.5]];
    kinds.forEach(([k, L, v], n) => { const g = new THREE.InstancedMesh(yachtGeometry(k), yachtMat, 1); g.setMatrixAt(0, new THREE.Matrix4()); g.setColorAt(0, new THREE.Color(...r.pick([[.80, .78, .73], [.05, .09, .16], [.74, .73, .69]]))); g.scale.setScalar(L); g.frustumCulled = false; g.castShadow = false; g.raycast = () => {}; const w = wake(L * 6, L * 1.2, L * .12); ctx.scene.add(g); keep.push(g); water.wakes.add(w);
      const s = n % 2 ? 1 : -1; craft.push({ g, w, L, v, s: r() * 4000, x0: n < 4 ? -2350 : 60, x1: n < 4 ? 40 : 1090, zc: n < 4 ? s * 40 : s * 6, rad: n < 4 ? 5 : 5.5, n }); }); }
  function cruise(dt) {
    const T = ctx.U.uTime.value;
    for (const c of craft) { const len = c.x1 - c.x0, C = 2 * len + 2 * Math.PI * c.rad; c.s = (c.s + c.v * dt) % C; let q = c.s, X, z, a;
      if (q < len) { X = c.x0 + q; z = c.zc + c.rad; a = 0; } else if ((q -= len) < Math.PI * c.rad) { a = q / c.rad; X = c.x1 + Math.sin(a) * c.rad; z = c.zc + Math.cos(a) * c.rad; } else if ((q -= Math.PI * c.rad) < len) { X = c.x1 - q; z = c.zc - c.rad; a = Math.PI; } else { q -= len; a = Math.PI + q / c.rad; X = c.x0 + Math.sin(a) * c.rad; z = c.zc + Math.cos(a) * c.rad; }
      const near = Math.hypot(X - taxi.X, z - taxi.z) < 26 ? .25 : 1; if (near < 1) c.s -= c.v * dt * .75;
      c.g.position.set(ctx.rx(X), WATER_Y + .03 * Math.sin(T * 1.3 + c.n), z); c.g.rotation.set(.02 * Math.sin(T * 1.1 + c.n * 2), a, .012 * c.v * .5 + .008 * Math.sin(T * .9 + c.n)); c.w.position.set(ctx.rx(X) + Math.cos(a) * c.L * .4, .03, z - Math.sin(a) * c.L * .4); c.w.rotation.y = a; c.w.material.uniforms.uS.value = Math.min(1, c.v / 5); }
  }

  // ---------------------------------------------------------------- water taxi
  const taxi = { g: calm(waterTaxi(), 2), X: 700, z: 32.9, a: 0, dir: 1, v: 0, at: 2, trip: null, aboard: false, wake: wake(70, 12, 2.4) }; ctx.scene.add(taxi.g); water.wakes.add(taxi.wake);
  const LANE = 27.5, zAt = (d0, d1, za, zb) => LANE + (za - LANE) * (1 - ss(6, 70, d0)) + (zb - LANE) * (1 - ss(6, 70, d1));
  function depart(to, from = null) { const a = from || { X: taxi.X, z: taxi.z }, b = TAXI_STOPS[to]; taxi.trip = { a, b, to, D: Math.abs(b.X - a.X), s: 0, open: !!from }; taxi.dir = Math.sign(b.X - a.X) || 1; }
  function ferry(dt, p) {
    const t = taxi, q = t.trip, T = ctx.U.uTime.value;
    if (q) { const left = q.D - q.s, want = Math.min(15.5, Math.sqrt(2 * .8 * Math.max(left, 0)) + .12); t.v += Math.max(-3 * dt, Math.min(.9 * dt, want - t.v)); t.v = Math.max(.12, Math.min(t.v, want)); q.s = Math.min(q.D, q.s + t.v * dt); const z0 = t.z; t.X = q.a.X + t.dir * q.s; t.z = zAt(q.open ? 1e3 : q.s, q.D - q.s, q.a.z, q.b.z); const adv = Math.max(t.v * dt, 1e-3), goal = Math.atan2(-(t.z - z0) , t.dir * adv);
      let d = goal - t.a; d = Math.atan2(Math.sin(d), Math.cos(d)); t.a += d * (1 - Math.exp(-dt * 1.8)) ; if (q.D - q.s < 8) { let e = (t.dir > 0 ? 0 : Math.PI) - t.a; e = Math.atan2(Math.sin(e), Math.cos(e)); t.a += e * (1 - Math.exp(-dt * 2)); }
      if (q.s >= q.D - .02) { t.v = 0; t.at = q.to; t.trip = null; t.X = q.b.X; t.z = q.b.z; if (t.aboard) land(p); } }
    const lift = ss(5, 12, t.v) * .35, bob = .035 * Math.sin(T * 1.2) * (1 - lift * 2); t.y = WATER_Y + .75 + lift + bob; t.g.position.set(ctx.rx(t.X), WATER_Y + lift + bob, t.z); t.g.rotation.set(.01 * Math.sin(T * .9), t.a, .012 * ss(1, 8, t.v)); t.wake.position.set(ctx.rx(t.X) + Math.cos(t.a) * 5, .03, t.z - Math.sin(t.a) * 5); t.wake.rotation.y = t.a; t.wake.material.uniforms.uS.value = Math.min(1, t.v / 9);
  }
  const land = p => { const s = TAXI_STOPS[taxi.at]; taxi.aboard = false; p.dismount(s.X, s.y, s.foot); ctx.ui.trip?.(null); ctx.ui.toast?.(s.name); };
  // the rider may stroll between the benches
  const vehicle = { name: 'water taxi', walk: { dx0: -3.2, dx1: 3.2, dz0: -1.1, dz1: 1.1 }, clock: 0, pose: () => ({ X: taxi.X, y: taxi.y ?? WATER_Y + .75, z: taxi.z }),
    step(dt, p) { this.clock += dt; if (this.clock > .3 && taxi.trip) { this.clock = 0; const q = taxi.trip, left = q.D - q.s; ctx.ui.trip?.({ title: 'Water taxi to ' + q.b.name, detail: `${Math.round(taxi.v * 3.6)} km/h, ${left > 950 ? (left / 1000).toFixed(1) + ' km' : Math.round(left / 10) * 10 + ' m'} to go`, progress: q.s / q.D, actions: [{ label: 'Skip to the pier', act: () => { if (taxi.trip) { taxi.trip.s = Math.max(taxi.trip.s, taxi.trip.D - 24); taxi.v = 3; } } }] }); } },
    eject() { taxi.aboard = false; ctx.ui.trip?.(null); } };
  async function board(stop) {
    const to = await ctx.ui.choose({ title: 'Water taxi', options: TAXI_STOPS.map((s, n) => ({ label: s.name, sub: s.sub, value: n, disabled: n === stop })) }); if (to == null || to === stop || taxi.trip) return; api.ride(to);
  }
  const interactables = p => {
    const out = chand.interactables(p); if (p.y > 60 || p.X > 1300 || p.vehicle) return out;
    TAXI_STOPS.forEach((s, n) => { const here = !taxi.trip && taxi.at === n; out.push({ X: s.X, y: s.y, z: s.foot, r: 7, label: here ? 'Board the water taxi' : taxi.trip?.to === n ? 'Water taxi arriving' : 'Call the water taxi', act: () => { if (here) return board(n); if (taxi.trip?.to === n) return; const d = s.X > 0 && s.X < 900 ? 1 : -1, from = { X: s.X + (n === 0 ? 130 : -d * 130), z: LANE }; taxi.X = from.X; taxi.z = LANE; taxi.v = 8; taxi.a = s.X > from.X ? 0 : Math.PI; depart(n, from); } }); });
    return out;
  };

  // people on the quays: the start point of the harbour above all
  ctx.on('ready', () => { const add = ctx.systems.people?.addArea; if (!add) return; const A = (X0, X1, z0, z1, y, count) => add({ X0, X1, z0, z1, y, count });
    A(-64, 90, 64, 76, 0, 16); A(-64, 90, -76, -64, 0, 14); A(110, 340, 71.6, 77, 0, 14); A(644, 688, 71.6, 76.6, 0, 9); A(712, 768, 71.6, 76.6, 0, 11); A(646, 760, 80.2, 82, 0, 12); A(640, 770, -76.6, -71.6, 0, 14); A(692, 708, 44, 68, 0, 5); for (const X of [-60, 420, 840, 980]) for (const s of [-1, 1]) A(X, X + 110, s > 0 ? 71.6 : -76.6, s > 0 ? 76.6 : -71.6, 0, 8);
    for (const s of [-1, 1]) { A(BASIN.x1 + 1, -96, s > 0 ? 70 : -310, s > 0 ? 310 : -70, 0, 20); A(-60, 340, s > 0 ? 90.4 : -96, s > 0 ? 96 : -90.4, 500.1, 12); } });

  const api = {
    name: 'marina', buildBay, interactables, water, chandelier: chand, ship, taxi, walk, stops: TAXI_STOPS,
    /** Board the taxi at once (used by the pier prompt, tours and tests). */
    ride(to) { const p = ctx.player; taxi.aboard = true; depart(to); p.X = taxi.X - 1.5; p.y = taxi.y; p.z = taxi.z; vehicle.clock = 1; p.mount(vehicle); },
    update(dt) {
      const p = ctx.player, near = p.X < 9500, seen = near && (p.X < 3300 || Math.abs(p.z) > 98 || p.y > 480); if (outside.visible !== near) for (const o of [outside, water.group, water.wakes, ship.g, taxi.g, chand.group, ...craft.map(c => c.g)]) o.visible = near;
      chand.update(dt); sail(dt); ferry(dt, p); cruise(dt); if (!near) return;
      const show = ctx.chunks.root.visible || p.y > -20; for (const o of [outside, water.group, water.wakes, ship.g, taxi.g, chand.group]) o.visible = show && (seen || o === water.group); // deep in the canyon the harbour is behind two kilometres of haze
      fleets.visible = p.X < 430 || p.y > 150; fine.visible = p.X < 120 && p.X > -1100 && p.y < 120; if (fleets.visible) berths(p); outside.position.set(ctx.rx(0), 0, 0); water.wakes.position.set(0, WATER_Y, 0); groves();
      const far = p.X > 1190 ? p.X - 1190 : p.X < CANAL_WEST ? CANAL_WEST - p.X : 0; water.update(far < 220 && p.y < 330 && p.y > -4);
    },
  };
  return api;
}
