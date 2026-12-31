// Autonomous shuttles on an elevated guideway along the boulevards of levels 1-4:
// north side runs inland, south side runs towards the sea, a stop about every 840 m.
import * as THREE from 'three';
import { BAY, BAYS, SHUTTLE_EVERY, SHUTTLE_Z as Z, SHUTTLE_DY as RUN, bayAt, hasShuttleStop } from '../config.js';
import { variantOf } from '../layout.js';
import { hash } from '../core/rng.js';
import { profile, smooth, put, pool, materials, createRiders } from './lifts-kit.js';
import { buildGuideway, buildStop, stopSpot, podParts, stepGeometry, POD, FLOOR, PLAT } from './shuttles-parts.js';

const HOP = BAY * SHUTTLE_EVERY, STOPS = Math.floor((BAYS - 1 - 3) / SHUTTLE_EVERY) + 1, DWELL = 12;
const RUNP = profile(HOP, 22, 1, .7), PERIOD = RUNP.T + DWELL, PER_HOP = 3;    // 79 km/h between stops, a pod every 25 s
const FAST = 27.8, SLOW = 22, ACC = 1, JERK = .8, GAP = 260;                   // 100 km/h for longer trips
const bayOf = m => 3 + m * SHUTTLE_EVERY, dirOf = side => -side, yawOf = side => side > 0 ? 0 : Math.PI;
const WEST = 3 * BAY - 63, EAST = (BAYS - 1) * BAY + 63;                       // pods beyond these are in the depots
const spotX = new Float64Array(STOPS * 5);
for (let m = 0; m < STOPS; m++) for (let k = 1; k <= 4; k++) spotX[m * 5 + k] = bayOf(m) * BAY + stopSpot(variantOf(bayOf(m)), k).x;
/** Absolute X of stop m (0 .. STOPS-1, or one beyond either end: the depot) on level k. */
const stopX = (m, k) => m < 0 ? 3 * BAY - HOP : m >= STOPS ? bayOf(STOPS) * BAY + 400 : spotX[m * 5 + k];

export async function create(ctx) {
  const { kit, tint: glass } = materials(), parts = podParts(2), midP = podParts(1), MAX = 240, NEAR = 24, MID = 80;
  const body = pool(parts.body, kit, NEAR), pane = pool(parts.glass, glass, NEAR, { order: 5 }), bodyM = pool(midP.body, kit, MID), paneM = pool(midP.glass, glass, MID, { order: 5 }), bodyF = pool(podParts(0).body, kit, MAX), leaf = pool(parts.leaf, kit, NEAR * 4), leafG = pool(parts.leafGlass, glass, NEAR * 4, { order: 5 }), steps = pool(stepGeometry(), kit, 160);
  pane.instanceMatrix = body.instanceMatrix; paneM.instanceMatrix = bodyM.instanceMatrix; leafG.instanceMatrix = leaf.instanceMatrix; const meshes = [body, pane, bodyM, paneM, bodyF, leaf, leafG, steps]; ctx.scene.add(...meshes); const riders = createRiders(ctx, 700);
  let time = 500, n = 0, n1 = 0, n2 = 0, d = 0, readout = 0, esc = 0, escDir = 1;
  /** The pod carrying the player: a scheduled pod becomes this one when somebody steps in. */
  const pod = { on: false, side: 1, k: 1, m: 0, to: 0, X: 0, v: 0, a: 0, open: 0, state: 'none', t: 0, from: 0, cruise: SLOW, busy: false, asked: false };

  /* ---------- schedule: a pure function of time ---------- */
  const phase = (side, k) => hash(k, side, 3) % 1000 / 1000;
  function scheduled(side, k, j, m, out) {      // pod j of the hop that starts at stop m
    const u = time / PERIOD + phase(side, k) + j / PER_HOP, t = (u - Math.floor(u)) * PERIOD, a = stopX(m, k), b = stopX(m + dirOf(side), k), s = RUNP.at(t - DWELL) / HOP;
    out.X = a + (b - a) * s; out.open = m < 0 || m >= STOPS ? 0 : smooth(.6, 2.2, t) * (1 - smooth(DWELL - 2.4, DWELL - .8, t)); out.t = t; return out;
  }
  const tmp = {};
  /** Pod standing at a stop: { left: seconds until its doors close } or { next: seconds until one arrives }. */
  function docked(side, k) {
    let left = 0, next = 1e9;
    for (let j = 0; j < PER_HOP; j++) { const u = time / PERIOD + phase(side, k) + j / PER_HOP, t = (u - Math.floor(u)) * PERIOD; if (t < DWELL - 2.4) { left = t > 1.4 ? DWELL - 2.4 - t : 0; next = Math.min(next, Math.max(0, 1.4 - t)); } else next = Math.min(next, PERIOD - t + 1.4); }
    return { left, next };
  }
  // seats people sit on: along the back and at the ends (pod-local x, z and the way they face)
  const SEATS = [[-2.6, .74, -1], [-1.5, .74, -1], [-.3, .74, -1], [.85, .74, -1], [2.0, .74, -1], [2.6, .74, -1], [-2.05, -.74, 1], [1.5, -.74, 1], [2.05, -.74, 1]];
  const draw = (X, side, k, open, id = 0) => {
    if (X < WEST || X > EAST) return; const x = ctx.rx(X), y = k * 100 + RUN, w = yawOf(side), c = ctx.camera.position, q = Math.hypot(x - c.x, y - c.y, side * Z - c.z), near = q < 65 && n < NEAR;
    if (near) put(body.instanceMatrix.array, n++, x, y, side * Z, w); else if (q < 320 && n1 < MID) put(bodyM.instanceMatrix.array, n1++, x, y, side * Z, w); else if (n2 < MAX) put(bodyF.instanceMatrix.array, n2++, x, y, side * Z, w);
    if (id && q < 320) for (let q = 0; q < SEATS.length; q++) { const h = hash(id, q); if (h % 100 < 48) { const [a, b, f] = SEATS[q]; riders.add(x + (side > 0 ? a : -a), y - .1, side * Z + side * b, f * side * Math.PI / 2 + (h >> 9) % 5 * .12, h >>> 4); } }
    if (near) for (const e of [-1, 1]) if (d < NEAR * 4) put(leaf.instanceMatrix.array, d++, x + e * (.38 + open * .66), y, side * (Z - open * .07), w);
  };

  /* ---------- the player's trip ---------- */
  const near = p => {                      // which stop is the player at, on the platform or at the foot of its escalator?
    const i = bayAt(p.X); if (!hasShuttleStop(i) || p.mode !== 'walk') return null; const k = Math.floor((p.y + .5) / 100); if (k < 1 || k > 4) return null;
    const s = stopSpot(variantOf(i), k), side = p.z < 0 ? -1 : 1, a = Math.abs(p.z); return { i, m: (i - 3) / SHUTTLE_EVERY, k, side, s, x: p.X - i * BAY, up: Math.abs(p.y - k * 100 - FLOOR) < .5 && a < 31.2 };
  };
  const dist = () => Math.abs(stopX(pod.to, pod.k) - pod.X), label = m => `Stop ${m + 1}`;
  function hold(at) { Object.assign(pod, { on: true, side: at.side, k: at.k, m: at.m, to: at.m, X: stopX(at.m, at.k), v: 0, a: 0, open: 1, state: 'held', t: 0, asked: true }); }
  const choices = m => [1, 2, 3, 4, 6, 8, 12].map(c => { const t = m + c * dirOf(pod.side), ok = t >= 0 && t < STOPS, D = ok ? Math.abs(stopX(t, pod.k) - stopX(m, pod.k)) : 0, v = c > 3 ? FAST : SLOW; return { label: `${c} stop${c > 1 ? 's' : ''} ${pod.side < 0 ? 'inland' : 'towards the sea'}`, sub: ok ? `${label(t)}, core ${bayOf(t)} · ${(D / 1000).toFixed(1)} km · ${Math.round(profile(D, v, ACC, JERK).T / 60 * 10) / 10} min` : 'Beyond the end of the line', value: t, disabled: !ok }; });
  async function ask() {
    const at = near(ctx.player); if (pod.busy || !at) return;
    if (!(pod.on && pod.state === 'held')) { if (!at.up || docked(at.side, at.k).left <= 0) return; hold(at); }
    pod.busy = true; pod.asked = true; let to = null;
    try { to = await ctx.ui.choose({ title: `Shuttle at ${label(pod.m)}, ${pod.k * 100} m, ${pod.side < 0 ? 'inland' : 'towards the sea'}`, options: choices(pod.m) }); } finally { pod.busy = false; pod.t = 0; }
    if (to != null && pod.state === 'held') board(to);
  }
  function board(to) {
    if (pod.state !== 'held' || to < 0 || to >= STOPS || to === pod.m) return false; const p = ctx.player;
    pod.to = to; pod.origin = pod.X; pod.cruise = Math.abs(to - pod.m) > 3 ? FAST : SLOW; pod.state = 'boarding'; pod.t = 0; vehicle.from = { X: p.X, z: p.z }; vehicle.dur = Math.abs(p.z) > 29.2 ? .3 : 1.8;
    p.mount(vehicle, 'ride'); p.off = { x: Math.max(-2.6, Math.min(2.6, p.X - pod.X)), z: 0 }; if (vehicle.dur > 1) p.off.x = 0; vehicle.walk = null; ctx.emit('shuttle', 'boarding', to); return true;
  }
  const vehicle = {
    name: 'shuttle', walk: null, w: { dx0: -2.7, dx1: 2.7, dz0: -.36, dz1: .36 }, at: { X: 0, y: 0, z: 0 },
    pose() { const o = vehicle.at; o.X = pod.X; o.y = pod.k * 100 + FLOOR; o.z = pod.side * Z; return o; },
    step(dt, p) {
      pod.t += dt; const o = vehicle.pose(), f = vehicle.from;
      if (pod.state === 'boarding') { const s = smooth(0, vehicle.dur, pod.t), q = Math.min(1, s * 1.7); p.X = f.X + (o.X + p.off.x - f.X) * (vehicle.dur > 1 ? q : s); p.z = f.z + (o.z + p.off.z - f.z) * (vehicle.dur > 1 ? Math.max(0, (s - .3) / .7) : s); p.y = o.y; if (s >= 1) { vehicle.walk = vehicle.w; pod.state = 'closing'; pod.t = 0; } }
      else if (pod.state === 'closing') { pod.open = 1 - smooth(.3, 1.9, pod.t); if (pod.t > 2.3) { pod.state = 'moving'; ctx.emit('shuttle', 'moving', pod.to); } }
      else if (pod.state === 'moving') drive(dt) && arrive();
      else if (pod.state === 'opening') { pod.open = smooth(.2, 1.8, pod.t); if (pod.t > 2 && !pod.busy) offer(); }
      else if (pod.state === 'leaving') {
        const s = smooth(0, 2.2, pod.t), z = pod.side * 26.6; p.X = f.X + (o.X - f.X) * Math.min(1, s * 2.4); p.z = f.z + (z - f.z) * Math.max(0, (s - .3) / .7); p.y = o.y;
        if (s >= 1) { pod.state = 'released'; pod.t = 0; ctx.ui.trip(null); p.dismount(o.X, o.y, z); ctx.ui.toast?.(`${label(pod.m)}, ${pod.k * 100} m, core ${bayOf(pod.m)}`); return; }
      }
      report(dt);
    },
    eject() { vehicle.walk = null; pod.on = false; pod.state = 'none'; ctx.ui.trip(null); },
  };
  function drive(dt) {                     // speed control that never exceeds the jerk limit; returns true when stopped at pod.to
    for (let left = dt; left > 1e-6; left -= .02) {
      const h = Math.min(.02, left), D = dist(), want = Math.min(pod.cruise, D < .3 ? D * .9 + .04 : Math.sqrt(2 * ACC * .82 * Math.max(0, D - .25 - pod.v * .35)) + .12), a = Math.max(-ACC * 1.25, Math.min(ACC, (want - pod.v) * 1.6));
      pod.a += Math.max(-JERK * 1.6 * h, Math.min(JERK * h, a - pod.a)); if (D < 6) pod.a = a; pod.v = Math.max(0, pod.v + pod.a * h); const s = Math.min(D, pod.v * h); pod.X += Math.sign(stopX(pod.to, pod.k) - pod.X) * s;
      if (D - s < .03) { pod.X = stopX(pod.to, pod.k); pod.v = pod.a = 0; return true; }
    } return false;
  }
  function arrive() { pod.m = pod.to; pod.state = 'opening'; pod.t = 0; ctx.emit('shuttle', 'arrived', pod.m); }
  async function offer() {
    pod.busy = true; let v = 'off'; const more = choices(pod.m).filter(o => !o.disabled);
    try { v = await ctx.ui.choose({ title: `${label(pod.m)}, core ${bayOf(pod.m)}, ${pod.k * 100} m`, options: [{ label: 'Get off here', sub: 'Platform on the canyon side', value: 'off' }, ...more.map(o => ({ ...o, label: 'Continue ' + o.label }))] }); } finally { pod.busy = false; }
    if (pod.state !== 'opening') return;
    if (typeof v === 'number') { pod.to = v; pod.origin = pod.X; pod.cruise = Math.abs(v - pod.m) > 3 ? FAST : SLOW; pod.state = 'closing'; pod.t = 0; }
    else { pod.state = 'leaving'; pod.t = 0; vehicle.walk = null; vehicle.from = { X: ctx.player.X, z: ctx.player.z }; }
  }
  function nextStop() {                    // the first stop we can still brake for
    const dir = dirOf(pod.side), need = pod.v * pod.v / (2 * ACC * .8) + pod.v * 1.2 + 15; for (let m = pod.m + dir; m !== pod.to; m += dir) if ((stopX(m, pod.k) - pod.X) * dir > need) return m; return pod.to;
  }
  function skip() { if (pod.state !== 'moving') return; const D = dist(), s = 95; if (D > s + 20) { pod.X = stopX(pod.to, pod.k) - dirOf(pod.side) * s; pod.v = Math.min(pod.v, 11); pod.a = 0; } }
  function extend(c) { const t = pod.to + c * dirOf(pod.side); pod.to = Math.max(0, Math.min(STOPS - 1, t)); if (Math.abs(pod.to - pod.m) > 3) pod.cruise = FAST; }
  function report(dt) {
    readout -= dt; if (readout > 0 || !['moving', 'closing', 'opening', 'boarding'].includes(pod.state)) return; readout = .25;
    const all = Math.max(1, Math.abs(stopX(pod.to, pod.k) - (pod.origin ?? pod.X))), D = dist(), acts = [];
    if (pod.state === 'moving') { if (nextStop() !== pod.to) acts.push({ label: 'Get off at the next stop', act: () => { pod.to = nextStop(); } }); if (pod.side < 0 ? pod.to < STOPS - 1 : pod.to > 0) acts.push({ label: 'Go 3 stops further', act: () => extend(3) }); if (D > 200) acts.push({ label: 'Skip to arrival', act: skip }); }
    ctx.ui.trip({ title: `Shuttle to ${label(pod.to)}, ${pod.k * 100} m`, detail: pod.state === 'moving' ? `${Math.round(pod.v * 3.6)} km/h · ${D > 950 ? (D / 1000).toFixed(1) + ' km' : Math.round(D / 10) * 10 + ' m'} to go` : pod.state === 'opening' ? 'Doors opening' : 'Doors closing', progress: 1 - D / all, actions: acts });
  }

  /* ---------- floors and walls that must exist before the bay has streamed in ---------- */
  ctx.chunks.extraGround.push((X, z, ymax) => {
    const a = Math.abs(z); if (a < PLAT.z0 || a > 31 || ymax < 100 || ymax > 420) return null; const i = bayAt(X); if (!hasShuttleStop(i)) return null;
    const k = Math.floor(ymax / 100), D = k * 100, s = stopSpot(variantOf(i), k), x = X - i * BAY, top = D + FLOOR, side = z < 0 ? -1 : 1;
    if (ymax >= top) {
      if (x >= s.x0 && x <= s.x1 && a >= PLAT.z0 + .3 && a <= PLAT.z1 - .3) return top;
      if (a > PLAT.z1 - .4) { const px = pod.on && pod.side === side && pod.k === k && pod.state === 'held' ? pod.X - i * BAY : docked(side, k).left > 0 ? s.x : 1e9; if (Math.abs(x - px) < (a < 29 ? .55 : 2.8) && a < 30.4) return top; }
    }
    if (a >= PLAT.r0 && a <= PLAT.r1) { const t = (x - s.foot) / (s.head - s.foot); if (t >= 0 && t <= 1.002) { const h = D + Math.min(1, t) * FLOOR; if (h <= ymax) return h; } }
    return null;
  });

  function update(dt) {
    const p = ctx.player; time += dt; const on = p.y > -20 && Math.abs(p.z) < 700; if (!on) for (const m of meshes) m.visible = false;
    if (pod.on && !p.vehicle) {
      pod.t += dt; const at = near(p), inside = at?.up && Math.abs(p.z) > 29 && at.k === pod.k && at.side === pod.side;
      if (pod.state === 'held') { if (!inside) pod.asked = false; else if (!pod.asked && !pod.busy) ask(); if (!pod.busy && !inside && pod.t > 6) { pod.state = 'released'; pod.t = 0; } }
      else if (pod.state === 'released') { if (pod.t > 4) pod.open = 1 - smooth(4, 5.6, pod.t); if (pod.t > 6) { const dir = dirOf(pod.side); if (pod.to === pod.m) { pod.to = pod.m + dir; pod.cruise = SLOW; } if (drive(dt) || Math.abs(pod.X - p.X) > 600 || pod.X < WEST || pod.X > EAST) { pod.on = false; pod.state = 'none'; } } }
    } else if (!pod.on) { const at = near(p); if (at?.up && Math.abs(p.z) > 29 && docked(at.side, at.k).left > 0) ask(); }
    riders.begin(on); if (!on) return; n = n1 = n2 = d = 0; const c = Math.round((bayAt(p.X) - 3) / SHUTTLE_EVERY), R = ctx.q.density > .8 ? 4 : 2;
    for (const side of [-1, 1]) for (let k = 1; k <= 4; k++) for (let m = Math.max(-1, c - R); m <= Math.min(STOPS, c + R); m++) for (let j = 0; j < PER_HOP; j++) {
      const s = scheduled(side, k, j, m, tmp); if (pod.on && pod.side === side && pod.k === k && Math.abs(s.X - pod.X) < GAP) continue; draw(s.X, side, k, s.open, hash(m - dirOf(side) * Math.floor(time / PERIOD + phase(side, k) + j / PER_HOP), j, k, side) | 1); }
    if (pod.on) draw(pod.X, pod.side, pod.k, pod.open);
    riders.end(); body.count = pane.count = n; bodyM.count = paneM.count = n1; bodyF.count = n2; bodyM.instanceMatrix.needsUpdate = bodyF.instanceMatrix.needsUpdate = true; leaf.count = leafG.count = d; body.instanceMatrix.needsUpdate = leaf.instanceMatrix.needsUpdate = true; escalators(p, dt); for (const m of meshes) m.visible = m.count > 0;
  }
  /** Moving steps on the escalators of the stop the player is near; they carry whoever stands on them. */
  function escalators(p, dt) {
    let c = 0; const i = Math.round((bayAt(p.X) - 3) / SHUTTLE_EVERY) * SHUTTLE_EVERY + 3;
    if (hasShuttleStop(i) && i < BAYS && Math.abs(p.X - i * BAY) < 220) {
      const k0 = Math.max(1, Math.min(4, Math.floor((p.y + 1) / 100))), v = variantOf(i), s = stopSpot(v, k0), N = 28, a = Math.abs(p.z), t = (p.X - i * BAY - s.foot) / (s.head - s.foot), riding = p.mode === 'walk' && a > PLAT.r0 && a < PLAT.r1 && t > -.03 && t < 1.03 && p.y > k0 * 100 - .3 && p.y < k0 * 100 + FLOOR + .3;
      if (riding && p.speed > .3) escDir = Math.cos(p.yaw) * s.s * (p.input.f >= 0 ? 1 : -1) > 0 ? 1 : -1;
      const v0 = .55; esc += escDir * v0 * dt / PLAT.run; esc -= Math.floor(esc * N) / N;
      if (riding && t > .01 && t < .99) { const X = p.X + escDir * s.s * v0 * dt; if (!ctx.chunks.blocked(X, p.y, p.z)) { p.X = X; p.y = k0 * 100 + Math.max(0, Math.min(1, (X - i * BAY - s.foot) / (s.head - s.foot))) * FLOOR; } }
      for (const side of [-1, 1]) for (let e = 0; e < N; e++) { const f = e / N + esc; put(steps.instanceMatrix.array, c++, ctx.rx(i * BAY + s.foot + (s.head - s.foot) * f), k0 * 100 + FLOOR * Math.min(1, f + .012) , side * (PLAT.r0 + PLAT.r1) / 2, s.s > 0 ? 0 : Math.PI); }
    }
    steps.count = c; steps.instanceMatrix.needsUpdate = true;
  }
  function interactables(p) {
    const at = near(p); if (!at || p.vehicle) return []; const X = at.i * BAY + at.s.x, y = at.k * 100 + FLOOR;
    if (at.up) { const w = docked(at.side, at.k), held = pod.on && pod.state === 'held'; return [w.left > 0 || held ? { X, y, z: at.side * 27.6, r: 7, label: `Board the shuttle ${at.side < 0 ? 'inland' : 'towards the sea'}`, act: ask } : { X, y, z: at.side * 27.6, r: 7, label: `Next shuttle in ${Math.ceil(w.next)} s`, act() {} }]; }
    return [];
  }
  return {
    name: 'shuttles', update, interactables, board, hold, skip, extend, get pod() { return pod; }, docked, stopX, STOPS,
    buildVariant: buildGuideway,
    buildBay: (i, lod) => lod > 2 ? null : hasShuttleStop(i) ? stopPart(i, lod) : i === BAYS - 1 ? buildStop(0, lod, 'east') : null,
    /** Stop nearest to X: { m, bay, X, foot, platform:{x0,x1,y,z0,z1} } on level k. */
    stopNear(X, k) { const m = Math.max(0, Math.min(STOPS - 1, Math.round((bayAt(X) - 3) / SHUTTLE_EVERY))), i = bayOf(m), s = stopSpot(variantOf(i), k); return { m, bay: i, X: i * BAY + s.x, foot: i * BAY + s.foot, y: k * 100 + FLOOR, zPlatform: 26.6, zFoot: (PLAT.r0 + PLAT.r1) / 2 }; },
  };
}
const shared = new Map();
function stopPart(i, lod) {                 // stops of equal bay variants share their geometry
  const key = i === 3 ? 'west' + lod : variantOf(i) * 4 + lod; if (!shared.has(key)) { const p = buildStop(variantOf(i), lod, i === 3 ? 'west' : null); for (const m of p.meshes) m.geometry.userData.shared = true; shared.set(key, p); } return shared.get(key);
}
