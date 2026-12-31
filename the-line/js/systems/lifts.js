// Ropeless lifts: glass cabins on linear motors that run up and down the cores,
// through the deck and sideways along the canyon, and across it under a beam.
import * as THREE from 'three';
import { BAY, BAYS, GATE_BAYS, LANE_Z, RAIL_Y, bayAt, isStation, kindOf, levelY } from '../config.js';
import { variantOf } from '../layout.js';
import { hash } from '../core/rng.js';
import { M } from '../materials.js';
import { profile, smooth, Geo, F, materials, createRiders } from './lifts-kit.js';
import { buildCore, crossLevel, SHAFTS, CALL, CAR_Z, LANE_FLOOR, HALL } from './lifts-core.js';
import { createCar, createFleet, leafParts } from './lifts-cabin.js';

const FIRST = GATE_BAYS, LAST = BAYS - 1;     // cores with lifts: the gateway bays have none
const V = { y: [10, 1.2, .8], x: [8, .9, .7], z: [4, .8, .6] };         // speed, acceleration, jerk per direction
const EXCHANGE = 2.4, DOOR = 1.6;                                      // seconds: guide disc turning, doors moving
const LANDING_Z = 44.22, LOBBY_Z = 42.2, STATION_Z = 41;
const level = k => k < 0 ? RAIL_Y : levelY(k);
const has = i => i >= FIRST && i <= LAST && kindOf(i) !== 'gate';
const crossAt = i => has(i) ? crossLevel(variantOf(i)) : 0;
const nameOf = (k, i) => k < 0 ? 'Railway station' : k === 0 ? kindOf(i) === 'harbour' ? 'Marina jetty' : 'Canyon floor' : k === 5 ? 'Open roof' : `${k * 100} m`;
const yawOf = side => side > 0 ? 0 : Math.PI;

export async function create(ctx) {
  const car = createCar(ctx.scene), fleet = createFleet(ctx.scene, ctx.camera, 420, 500), hall = stationLobbies(ctx), riders = createRiders(ctx, 900);
  // the cabin that answers the player
  const cab = { i: 0, side: 1, level: 0, X: 0, y: 0, z: 0, yaw: 0, state: 'parked', open: 0, t: 0, v: 0, trip: null, aboard: false, asked: false };
  let time = 1000, readout = 0;

  /* ---------- routes ---------- */
  function plan(to) {
    const from = { i: cab.i, side: cab.side, level: cab.level }, ya = level(from.level), yb = level(to.level), segs = [];
    const X0 = cab.X; let X = X0, y = cab.y, z = cab.z; const S = (axis, target) => { const d = Math.abs(target - { X, y, z }[axis]); if (d > .01) segs.push({ axis, from: { X, y, z }[axis], to: target, p: profile(d, ...V[axis === 'X' ? 'x' : axis]) }); if (axis === 'X') X = target; else if (axis === 'y') y = target; else z = target; };
    const XE = to.i * BAY + SHAFTS[CALL], lane = L => levelY(L) + LANE_FLOOR;
    if (to.i === from.i && to.side === from.side) S('y', yb);
    else if (to.side === from.side) {
      let L = 1; for (let k = 1; k <= 5; k++) if (Math.abs(ya - lane(k)) + Math.abs(yb - lane(k)) < Math.abs(ya - lane(L)) + Math.abs(yb - lane(L)) - 1) L = k;
      S('y', lane(L)); S('z', from.side * LANE_Z); S('X', XE); S('z', to.side * CAR_Z); S('y', yb);
    } else {
      let best = null; const a = Math.min(from.i, to.i), b = Math.max(from.i, to.i);
      for (let i = Math.max(FIRST, a - 9); i <= Math.min(LAST, b + 9); i++) { const L = crossAt(i); if (!L) continue; const c = (Math.abs(i - from.i) + Math.abs(i - to.i)) * BAY / 8 + (Math.abs(ya - lane(L)) + Math.abs(yb - lane(L))) / 10; if (!best || c < best.c) best = { i, L, c }; }
      const XC = best.i * BAY + SHAFTS[CALL]; S('y', lane(best.L));
      if (best.i !== from.i) { S('z', from.side * LANE_Z); S('X', XC); }
      S('z', best.i !== to.i ? to.side * LANE_Z : to.side * CAR_Z);
      if (best.i !== to.i) { S('X', XE); S('z', to.side * CAR_Z); }
      S('y', yb);
    }
    let T = 0; for (const s of segs) { s.t0 = T; T += s.p.T; s.t1 = T; T += EXCHANGE; } T -= segs.length ? EXCHANGE : 0;
    return { to, segs, T, t: 0, D: segs.reduce((n, s) => n + s.p.d, 0), n: 0 };
  }
  function advance(dt) {                   // move the cabin along its trip; returns true on arrival
    const q = cab.trip; q.t = Math.min(q.T, q.t + dt); const yaw0 = cab.yaw; cab.v = 0;
    while (q.n < q.segs.length - 1 && q.t >= q.segs[q.n + 1].t0) { const s = q.segs[q.n++]; cab[s.axis] = s.to; }
    const s = q.segs[q.n]; if (s) { const t = q.t - s.t0; cab[s.axis] = s.from + Math.sign(s.to - s.from) * s.p.at(t); cab.v = s.p.v(t);
      // the cabin turns to face the canyon again while it hangs over the middle
      if (s.axis === 'z' && s.from * s.to < 0) cab.yaw = s.from > 0 ? Math.PI * smooth(11, -11, cab.z) : Math.PI * (1 + smooth(-11, 11, cab.z)); }
    cab.turn = cab.yaw - yaw0; cab.now = s; return q.t >= q.T;
  }

  /* ---------- the player's side ---------- */
  const at = p => { const i = bayAt(p.X), side = p.z < 0 ? -1 : 1, k = p.y < -40 ? -1 : Math.round(p.y / 100), dx = p.X - i * BAY;
    return has(i) && Math.abs(dx) < 11 && Math.abs(p.z) > 36 && Math.abs(p.z) < 47.5 && k >= -1 && k <= 5 && Math.abs(p.y - level(k)) < 1.5 && (k >= 0 || isStation(i)) ? { i, side, level: k } : null; };
  const same = (a, b) => a && b && a.i === b.i && a.side === b.side && a.level === b.level;
  function placeAt(s, dy = 0) { Object.assign(cab, { i: s.i, side: s.side, level: s.level, X: s.i * BAY + SHAFTS[CALL], y: level(s.level) + dy, z: s.side * CAR_Z, yaw: yawOf(s.side), open: 0, v: 0, trip: null, turn: 0 }); }
  /** Bring a cabin to a lobby: { X | i, side, level | y } (defaults: where the player stands). Resolves when the doors are open. */
  function call(o = {}) {
    const p = ctx.player, i = o.i ?? bayAt(o.X ?? p.X), side = o.side ?? (p.z < 0 ? -1 : 1), y = o.y ?? p.y, k = o.level ?? (y < -40 ? -1 : Math.max(0, Math.min(5, Math.round(y / 100))));
    const s = { i, side, level: k }; if (!has(i) || (k < 0 && !isStation(i)) || cab.aboard) return Promise.resolve(false);
    if (cab.state === 'open' && same(cab, s)) return Promise.resolve(true);
    if (!(same(cab, s) && cab.state === 'arriving')) {
      const near = same(cab, s) && cab.state === 'parked' ? cab.y - level(k) : 0, dy = near || (k === 5 ? -36 : k < 0 ? 30 : 36);
      placeAt(s, dy); cab.trip = { arrive: true, segs: [{ axis: 'y', from: cab.y, to: level(k), t0: 0, p: profile(Math.abs(dy), ...V.y) }], n: 0, t: 0, D: 1 }; cab.trip.T = cab.trip.segs[0].p.T; cab.state = 'arriving'; cab.asked = false; ctx.emit('lift', 'called', s);
    }
    return new Promise(r => (cab.waiting ??= []).push(r));
  }
  function options() {
    const o = [], i = cab.i, k = cab.level, here = v => ({ i, side: cab.side, level: k, ...v });
    for (let l = 5; l >= 0; l--) o.push({ label: nameOf(l, i), sub: l === k ? 'You are here' : `${Math.abs(level(l) - level(k))} m ${l > k ? 'up' : 'down'}`, value: here({ level: l }), disabled: l === k });
    if (isStation(i)) o.push({ label: nameOf(-1, i), sub: k < 0 ? 'You are here' : `${Math.abs(level(k) - RAIL_Y)} m down`, value: here({ level: -1 }), disabled: k < 0 });
    const kk = Math.max(0, k);
    if (crossingFrom(i)) o.push({ label: `Across to the ${cab.side > 0 ? 'north' : 'south'} side`, sub: 'Hanging under a beam, 52 m over the canyon', value: here({ side: -cab.side, level: kk }) });
    for (const d of [1, 2, 3, 6]) for (const s of [1, -1]) if (has(i + s * d)) o.push({ label: `${d} core${d > 1 ? 's' : ''} ${s > 0 ? 'inland' : 'towards the sea'}`, sub: `Sideways ${d * BAY} m to core ${i + s * d}`, value: here({ i: i + s * d, level: kk }) });
    return o;
  }
  const crossingFrom = i => { for (let d = 0; d <= 9; d++) if (crossAt(i + d) || crossAt(i - d)) return true; return false; };
  async function ask() {
    if (cab.busy) return; cab.busy = true; cab.asked = true;
    let v = null; try { v = await ctx.ui.choose({ title: `Lift, core ${cab.i}, ${nameOf(cab.level, cab.i)}: where to?`, options: options() }); } finally { cab.busy = false; }
    if (v && cab.state === 'open') board(v);
  }
  /** Get in and go. The cabin must be standing open. dest: { i, side, level } */
  function board(dest) {
    if (cab.state !== 'open' || !has(dest.i)) return false;
    const p = ctx.player, from = { X: p.X, z: p.z }, tx = Math.max(-.35, Math.min(.35, p.X - cab.X)), inside = Math.abs(p.z) > 44.7, w = { dx0: -1.0, dx1: 1.0, dz0: -.85, dz1: .8 };
    cab.trip = plan(dest); cab.greet = false; cab.state = 'boarding'; cab.t = 0; cab.aboard = true;
    p.mount(vehicle, 'ride'); p.off = { x: tx, z: inside ? Math.max(-.85, Math.min(.8, p.z - cab.z)) : cab.side * -.1 }; vehicle.walk = null; vehicle.w = w; vehicle.from = from; vehicle.dur = inside ? .3 : 1.9; cab.turned = false;
    ctx.emit('lift', 'boarding', dest); return true;
  }
  /** Turn towards a heading and level the eyes, then leave the view to the visitor. */
  function face(p, yaw, dt) {
    if (cab.turned) return; const d = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)), f = 1 - Math.exp(-dt * 3.2);
    if (Math.abs(d) < .02) { cab.turned = true; return; } p.yaw += Math.sign(d) * Math.max(Math.abs(d) * f, Math.min(Math.abs(d), .15 * dt)); p.pitch += (.02 - p.pitch) * f;
  }
  /** Whoever called is brought in front of the open doors, unless they start walking themselves. */
  function greet(p, dt) {
    if (p.vehicle || p.mode !== 'walk' || !same(at(p), cab) || p.input.f || p.input.s || p.input.u) { cab.greet = false; return; }
    const dx = cab.X - p.X, z = cab.side * Math.min(42.8, Math.abs(p.z)), v = 1.7 * dt, X = p.X + Math.sign(dx) * Math.min(Math.abs(dx), v, Math.abs(dx) * dt * 2.5 + .004);
    if (Math.abs(dx) > .02 && !ctx.chunks.blocked(X, p.y, z)) { p.X = X; p.z = z; } face(p, cab.side * Math.PI / 2, dt); if (Math.abs(dx) <= .02 && cab.turned) cab.greet = false;
  }
  const vehicle = {
    name: 'lift', walk: null,
    pose: () => cab,
    step(dt, p) {
      cab.t += dt; cab.turn = 0;
      if (cab.state === 'boarding') { const f = smooth(0, vehicle.dur, cab.t), a = vehicle.from; p.X = a.X + (cab.X + p.off.x - a.X) * Math.min(1, f * 1.8); p.z = a.z + (cab.z + p.off.z - a.z) * Math.max(0, (f - .3) / .7); p.y = cab.y; if (f >= .6) face(p, -cab.side * Math.PI / 2, dt); if (f >= 1) { vehicle.walk = vehicle.w; cab.state = 'closing'; cab.t = 0; } }
      else if (cab.state === 'closing') { face(p, -cab.side * Math.PI / 2, dt); cab.open = 1 - smooth(.2, .2 + DOOR, cab.t); if (cab.t > DOOR + .5) { cab.state = 'riding'; ctx.emit('lift', 'moving', cab.trip.to); } }
      else if (cab.state === 'riding') {
        const done = advance(dt);
        if (cab.turn) { const c = Math.cos(cab.turn), s = Math.sin(cab.turn), o = p.off; [o.x, o.z] = [o.x * c + o.z * s, o.z * c - o.x * s]; p.yaw -= cab.turn; }
        const q = cab.z < 0 ? -1 : 1; Object.assign(vehicle.w, q > 0 ? { dz0: -.85, dz1: .8 } : { dz0: -.8, dz1: .85 });
        if (done) { Object.assign(cab, { i: cab.trip.to.i, side: cab.trip.to.side, level: cab.trip.to.level, state: 'opening', t: 0, v: 0 }); cab.yaw = yawOf(cab.side); ctx.emit('lift', 'arrived', cab.trip.to); }
      } else if (cab.state === 'opening') { cab.open = smooth(0, DOOR, cab.t); if (cab.t > DOOR + .2) { cab.state = 'leaving'; cab.t = 0; vehicle.walk = null; vehicle.from = { X: p.X, z: p.z }; ctx.ui.trip(null); } }
      else if (cab.state === 'leaving') {
        const f = smooth(0, 1.9, cab.t), a = vehicle.from, z = cab.side * (cab.level < 0 ? STATION_Z : LOBBY_Z); p.X = a.X + (cab.X - a.X) * Math.min(1, f * 1.6); p.z = a.z + (z - a.z) * f; p.y = cab.y;
        if (f >= 1) { cab.aboard = false; cab.state = 'open'; cab.asked = true; cab.t = 0; ctx.ui.trip(null); p.dismount(cab.X, cab.y, z); ctx.ui.toast?.(nameOf(cab.level, cab.i) + ', core ' + cab.i); }
      }
      if (cab.aboard && cab.state !== 'leaving') report(dt);
    },
    eject() { cab.aboard = false; vehicle.walk = null; cab.state = 'gone'; cab.trip = null; cab.open = 0; cab.t = 0; ctx.ui.trip(null); },
  };
  const detail = () => {
    const s = cab.now, r = Math.round;
    if (cab.state !== 'riding' || !s) return cab.state === 'closing' || cab.state === 'boarding' ? 'Doors closing' : 'Doors opening';
    if (cab.trip.t > s.t1) return 'Changing guide rails';
    return s.axis === 'y' ? `${s.to > s.from ? 'Up' : 'Down'} at ${cab.v.toFixed(1)} m/s` : s.axis === 'X' ? `${s.to > s.from ? 'Inland' : 'Seaward'} at ${cab.v.toFixed(1)} m/s` : s.from * s.to < 0 ? 'Crossing the canyon' : 'Through the deck';
  };
  function report(dt) {
    readout -= dt; if (readout > 0) return; readout = .2; const q = cab.trip, to = q.to, left = Math.max(0, Math.ceil(q.T - q.t));
    const title = `To ${nameOf(to.level, to.i)}${to.i !== bayAt(cab.X) ? `, core ${to.i}` : ''}`, h = Math.round(cab.y);
    ctx.ui.trip({ title, detail: `${detail()} · ${h} m · ${left} s left`, progress: q.t / q.T, actions: cab.state === 'riding' && left > 8 ? [{ label: 'Skip to arrival', act: skip }] : [] });
    car.show({ big: String(h), unit: 'm', line1: title, line2: detail(), y: h, f: Math.round(q.t / q.T * 100) / 100 });
  }
  function skip() { if (cab.state === 'riding') { const q = cab.trip; if (q.T - q.t > 5) advance(q.T - q.t - 4); } }

  /* ---------- floors and walls ---------- */
  const docked = () => cab.state === 'open' || cab.state === 'arriving' && cab.open > .8;
  ctx.chunks.extraGround.push((X, z, ymax) => {
    if (docked() && Math.sign(z) === cab.side && ymax > cab.y) { const x = Math.abs(X - cab.X), a = Math.abs(z); if (a > 43.6 && a < 46.7 && x < (a < 44.4 ? .9 : 1.28)) return cab.y; }
    // lobby floors, there even while the bay is still streaming in
    const a = Math.abs(z); if (a < 36 || a > 44.15) return null; const i = bayAt(X), dx = Math.abs(X - i * BAY); if (!has(i) || dx > 11) return null;
    if (ymax < 0) return isStation(i) && dx < 9 && a > 40 && ymax >= RAIL_Y ? RAIL_Y : null;
    const k = Math.min(5, Math.floor(ymax / 100)); return k || a > 39.5 ? k * 100 : null;
  });
  ctx.chunks.extraSolid.push((X, y, z, r, h) => {
    const a = Math.abs(z); if (a < 43.75 - r || a > 47.2 + r || y < RAIL_Y - 2) return false; const i = bayAt(X); if (!has(i) || Math.abs(X - i * BAY) > 9 + r || (y < -4 && !isStation(i))) return false;
    if (docked() && Math.sign(z) === cab.side && Math.abs(y - cab.y) < 1) { const x = Math.abs(X - cab.X); if (a < 46.7 - r && x < (a < 44.75 ? .5 : 1.28 - r)) return false; }
    return true;
  });

  /** Up to three people in an ambient cabin. */
  function crowd(x, y, z, yaw, id) {
    const k = [0, 1, 1, 2, 2, 3][id % 6]; for (let q = 0; q < k; q++) { const h = hash(id, q), a = [-.62, .1, .7][q] + (h % 20 - 10) * .012, b = (h >> 6) % 100 / 100 - .5, c = Math.cos(yaw), s = Math.sin(yaw); riders.add(x + c * a + s * b, y, z - s * a + c * b, -Math.PI / 2 - yaw + ((h >> 13) % 9 - 4) * .3, h >>> 5); }
  }

  /* ---------- ambient traffic: positions are pure functions of time ---------- */
  const legs = { 1: profile(100, ...V.y), 2: profile(200, ...V.y) }, cross = profile(2 * 35, ...V.z), SLOT = 40, STEP = 230, count = Math.max(.4, ctx.q.density ?? 1);
  const stopAt = (n, a, b, wide) => n & 1 ? wide ? 2 : 1 : wide ? 0 : hash(n, a, b) % 2 * 2;
  const open = new Float32Array(3 * 2 * 6 * 4);
  function ambient(p) {
    const c = bayAt(p.X), R = count > .8 ? 5 : 3; open.fill(0);
    for (let i = Math.max(FIRST, c - R); i <= Math.min(LAST, c + R); i++) { const x = ctx.rx(i * BAY), nearCore = Math.abs(i - c) < 2;
      for (const side of [-1, 1]) {
        for (let h = 0; h < 4; h++) { if (h === CALL) continue;
          for (let half = 0; half < 2; half++) {
            const id = i * 16 + h * 4 + half * 2 + (side > 0 ? 1 : 0), T = time + hash(id, 5) % 4000 / 100, n = Math.floor(T / SLOT), t = T - n * SLOT, wide = h === 3;
            const a = stopAt(n, id, 1, wide), b = stopAt(n + 1, id, 1, wide), L = legs[Math.abs(a - b)], y = half * 300 + a * 100 + Math.sign(b - a) * L.at(t - 9);
            const o = t < 9 ? 1 - smooth(6.4, 8, t) : smooth(9 + L.T, 10.6 + L.T, t);
            fleet.car(x + SHAFTS[h], y, side * CAR_Z, yawOf(side)) && fleet.leaf(x + SHAFTS[h], y, side * (CAR_Z - 1.13), yawOf(side), o); crowd(x + SHAFTS[h], y, side * CAR_Z, yawOf(side), hash(id, t < 9 ? n - 1 : n));
            if (nearCore) open[((i - c + 1) * 2 + (side > 0 ? 1 : 0)) * 24 + (half * 3 + (t < 9 ? a : b)) * 4 + h] = o;
          } }
      }
      // cabins that cross the canyon
      const L = crossAt(i); if (L) { const T = time + hash(i, 9) % 5000 / 100, P = 2 * (cross.T + 14), t = T % P, back = t > P / 2, s = cross.at((t % (P / 2)) - 14), z = back ? 35 - s : s - 35, y = levelY(L) + LANE_FLOOR;
        const X = i * BAY + SHAFTS[CALL], x = ctx.rx(X), w = back ? Math.PI * smooth(11, -11, z) : Math.PI * (1 + smooth(-11, 11, z));
        if (!clash(X, y, z)) { fleet.car(x, y, z, w) && fleet.leaf(x - Math.sin(w) * 1.13, y, z - Math.cos(w) * 1.13, w); crowd(x, y, z, w, hash(i, Math.floor(T / P * 2))); } }
    }
    // cabins gliding along the lanes
    const lo = FIRST * BAY - 60, hi = LAST * BAY + 60, reach = count > .8 ? 1300 : 800;
    for (const side of [-1, 1]) for (let k = 1; k <= 5; k++) {
      const dir = k % 2 ? -side : side, off = dir * 6.5 * time + k * 57 + (side > 0 ? 101 : 0), y = levelY(k) + LANE_FLOOR;
      for (let n = Math.ceil((p.X - reach - off) / STEP); n <= (p.X + reach - off) / STEP; n++) { const X = n * STEP + off + hash(n, k, side) % 90; if (X < lo || X > hi || clash(X, y, side * LANE_Z)) continue; fleet.car(ctx.rx(X), y, side * LANE_Z, yawOf(side)) && fleet.leaf(ctx.rx(X), y, side * (LANE_Z - 1.13), yawOf(side)); crowd(ctx.rx(X), y, side * LANE_Z, yawOf(side), hash(n, k, side, 2)); }
    }
    // landing doors at the nearest cores
    for (let d = -1; d <= 1; d++) if (has(c + d)) for (const side of [-1, 1]) for (let k = 0; k < 6; k++) if (Math.abs(k * 100 - p.y) < 115) for (let h = 0; h < 4; h++) {
      const mine = h === CALL && cab.i === c + d && cab.side === side && cab.level === k && cab.state !== 'riding'; fleet.leaf(ctx.rx((c + d) * BAY) + SHAFTS[h], level(k), side * LANDING_Z, yawOf(side), mine ? cab.open : open[((d + 1) * 2 + (side > 0 ? 1 : 0)) * 24 + k * 4 + h]);
    }
  }
  const clash = (X, y, z) => cab.trip && !cab.trip.arrive && Math.abs(X - cab.X) < 190 && Math.abs(y - cab.y) < 100 && Math.sign(z || cab.z) === Math.sign(cab.z || z);

  /* ---------- per frame ---------- */
  function update(dt) {
    const p = ctx.player; time += dt;
    if (!cab.aboard) {
      cab.t += dt; const here = at(p);
      if (cab.state === 'arriving') {
        if (!cab.trip.landed) { if (advance(dt)) { cab.trip.landed = true; cab.t = 0; ctx.emit('lift', 'here', { i: cab.i, side: cab.side, level: cab.level }); } }
        else { if (cab.greet) greet(p, dt); cab.open = smooth(.2, .2 + DOOR, cab.t); if (cab.open >= 1) { cab.state = 'open'; cab.trip = null; cab.t = 0; for (const r of cab.waiting || []) r(true); cab.waiting = null; } }
      } else if (cab.state === 'open') {
        cab.open = 1; if (cab.greet) greet(p, dt); const inCar = Math.abs(p.X - cab.X) < 1.25 && Math.abs(p.y - cab.y) < .6 && Math.abs(p.z) > 44.6 && Math.sign(p.z) === cab.side && p.mode === 'walk';
        if (!inCar) cab.asked = false; else if (!cab.asked) ask();
        if (!cab.busy && !inCar && (!same(here, cab) || cab.t > 45)) { cab.state = 'gone'; cab.t = 0; }
      } else if (cab.state === 'gone') { cab.open = Math.min(cab.open, 1 - smooth(0, DOOR, cab.t)); if (cab.t > DOOR + 1) cab.state = 'parked'; }
      if (cab.state === 'parked') {      // wait above the nearest lobby
        const i = Math.max(FIRST, bayAt(p.X)), k = p.y < -40 ? -1 : Math.max(0, Math.min(5, Math.round(p.y / 100))), s = { i, side: p.z < 0 ? -1 : 1, level: k };
        if (has(i) && !same(cab, s) && cab.t > 1) { placeAt(s, k === 5 ? -36 : k < 0 ? 30 : 36); cab.t = 0; }
      }
    }
    const g = car.group; g.visible = cab.X !== 0 && (cab.y > -20 || p.y < 10); g.position.set(ctx.rx(cab.X), cab.y, cab.z); g.rotation.y = cab.yaw; car.doors(cab.open);
    if (!cab.aboard) car.show({ big: cab.level < 0 ? '-48' : String(cab.level * 100), unit: 'm', line1: nameOf(cab.level, cab.i), line2: 'Core ' + cab.i, y: level(cab.level), f: 0 });
    const on = p.y > -20 && Math.abs(p.z) < 400; fleet.begin(); riders.begin(on); if (on) ambient(p); fleet.end(); riders.end(); hall.update(p, cab);
  }
  function interactables(p) {
    const s = at(p); if (!s || cab.aboard || p.vehicle) return [];
    const X = s.i * BAY, y = level(s.level), z = s.side * 42.5;
    if (same(cab, s) && cab.state === 'open') return [{ X: cab.X, y, z: s.side * 44, r: 6, label: 'Choose a destination', act: ask }];
    if (same(cab, s) && cab.state === 'arriving') return [];
    return [{ X: X + Math.max(-7, Math.min(7, p.X - X)), y, z, r: 5, label: 'Call lift', act: () => { call(s); cab.greet = true; cab.turned = false; } }];
  }
  return {
    name: 'lifts', buildVariant: (v, lod, kind) => buildCore(v, lod, kind, ctx.q.density), update, interactables,
    call, options, skip, board,
    /** Call a cabin to where the player stands, get in and ride to { i?, side?, level? }. Resolves once the ride has begun. */
    async goTo(dest) { if (!at(ctx.player) || !await call()) return false; return board({ i: cab.i, side: cab.side, level: cab.level, ...dest }); },
    plan: (from, to) => { const k = { ...cab }; placeAt(from); const q = plan(to); Object.assign(cab, k); return { T: q.T, D: q.D, legs: q.segs.map(s => ({ axis: s.axis, from: s.from, to: s.to, T: s.p.T })) }; },
    get cabin() { return cab; }, crossAt, hasCore: has,
    /** Where passengers step out underground. Rail builds the hall; the portal wall |z| >= 43.9, |x| < 9 comes from here. */
    stationLobby: { y: RAIL_Y, z: STATION_Z, face: 43.9, halfWidth: 9, shafts: SHAFTS, doorX: SHAFTS[CALL], isStation, headroom: HALL },
  };
}

/** The lift front in the railway stations and the shaft down to it, shown only from below. */
function stationLobbies(ctx) {
  const K = new Geo(), C = new Geo(), S = new Geo(), T = new Geo(), { kit, concrete, sign, signs } = materials(), y = RAIL_Y, H = 34; C.fin = [.74, .70, .63, .85, 0, 0, 0];
  for (const s of [-1, 1]) {
    for (const g of [K, C, S, T]) g.side = s;
    C.box(-9, 9, y, 0, 47.25, 48, C.fin, 'yYZ'); for (const x of [-1, 1]) C.box(Math.min(x * 7.4, x * 9), Math.max(x * 7.4, x * 9), y, 0, 43.9, 47.3, C.fin, 'yYZ');
    C.box(-1.2, 1.2, y, 0, 43.96, 47.3, C.fin, 'yYZ'); C.box(-7.4, 7.4, y + 4, -.2, 43.92, 44.2, C.fin, 'Y'); C.box(-7.4, 7.4, y - .2, y, 43.9, 47.3, C.fin, 'yxX');
    for (const x of [-4.3, 4.3]) C.box(x - .1, x + .1, y, 0, 44.15, 47.3, C.fin, 'yY');
    K.box(-9, 9, y + 3.98, y + 4.2, 41, 43.95, F.steelDark, 'Zy'); K.box(-9.05, 9.05, y + 3.9, y + 4.22, 40.92, 41.02, F.bronze); T.quad([-9, y + 3.98, 41], [9, y + 3.98, 41], [9, y + 3.98, 43.95], [-9, y + 3.98, 43.95]); for (const z of [41.7, 43.3]) K.box(-8.6, 8.6, y + 3.92, y + 3.97, z - .05, z + .05, F.lamp);
    for (const x of SHAFTS) {
      K.box(x - .42, x + .42, y, 0, 47.02, 47.25, F.steelDark, 'yYZ');
      for (const e of [-1, 1]) { K.box(x + e * .28 - .09, x + e * .28 + .09, y, 0, 46.97, 47.03, F.coilY, 'yYZ'); K.box(x + e * .9 - .1, x + e * .9 + .1, y, y + 4, 43.86, 44.2, F.bronze); K.box(x + e * 1.27 - .28, x + e * 1.27 + .28, y, y + 4, 43.94, 44.16, F.steelDark); }
      K.box(x - .8, x + .8, y + 2.3, y + 4, 43.9, 44.2, F.steelDark); K.box(x - .5, x + .5, y + 2.92, y + 2.95, 43.87, 43.9, F.soft, 'Z'); for (let h = 6; h < 47; h += 5) K.box(x - 1.4, x + 1.4, y + h, y + h + .06, 44.2, 44.24, F.soft); signs.write(S, ['up'], x, y + 2.58, 43.88, .2, F.green); }
    signs.write(S, ['LIFTS', 'up', 100, 'm', 'up', 500, 'm'], 7.6, y + 4.9, 43.88, .7, F.soft, -1); signs.write(S, ['CORE', 'bay', 'محطة'], -7.6, y + 4.9, 43.88, .7, F.soft, 1);
  }
  const g = new THREE.Group(), add = (q, m, o) => { const h = new THREE.Mesh(q, m); h.renderOrder = o; h.frustumCulled = false; h.castShadow = false; h.receiveShadow = true; g.add(h); return h; };
  // the hall's own core wall stands in front of the shafts: clear the depth buffer there, then draw the portal
  const reversed = ctx.renderer.capabilities.reversedDepthBuffer === true, P = new Geo(); for (const s of [-1, 1]) { P.side = s; P.quad([9, y, 44.13], [-9, y, 44.13], [-9, y + H, 44.13], [9, y + H, 44.13]); }
  add(P.build(), new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `void main(){ gl_FragColor=vec4(0.,0.,0.,1.); gl_FragDepth=${reversed ? '0.' : '1.'}; }` }), 7).receiveShadow = false;
  add(K.build(), kit, 8); add(C.build(), concrete, 8); add(T.build(), M.timber, 8); add(S.build(), sign, 8);
  const L = leafParts(), leaves = [];
  for (const side of [-1, 1]) for (const x of SHAFTS) for (const e of [-1, 1]) { const a = add(L.frame, kit, 8), b = add(L.glass, M.glassClear, 9); a.position.set(x + e * .38, y, side * 44.22); b.position.copy(a.position); leaves.push({ side, x, e, a, b }); }
  g.visible = false; ctx.scene.add(g);
  return { update(p, cab) {
    const i = Math.round((bayAt(p.X) - 5) / 25) * 25 + 5; g.visible = i >= 5 && i < BAYS && p.y < 6 && Math.abs(p.X - i * BAY) < 420 && (p.y < -20 || cab.aboard); if (!g.visible) return; g.position.x = ctx.rx(i * BAY);
    const mine = cab.level < 0 && cab.i === i && cab.state !== 'riding'; for (const l of leaves) if (l.x === SHAFTS[CALL]) l.a.position.x = l.b.position.x = l.x + l.e * (.38 + (mine && l.side === cab.side ? cab.open : 0) * .48);
  } };
}
