// Underground railway. 49 stations 48 m below the canyon floor, express and local
// tracks in separate tunnels, trains that obey 1 m/s2 and 0.5 m/s3, and long
// escalators up to the canyon. One station and four trains are drawn, wherever
// the traveller is; positions along the line are kept as absolute X.
import * as THREE from 'three';
import { RAIL_Y, HARBOUR_BAYS } from '../config.js';
import { RU } from './rail-materials.js';
import { buildStation, stationGround, stationSolid, TRACKS, ESC, escY, HALL, DOORS, DEPTH } from './rail-station.js';
import { makeTrain } from './rail-train.js';
import { buildTunnels } from './rail-tunnel.js';
import { loadPeople } from './rail-people.js';
import { stationSigns, stationName, cabinDisplay } from './rail-signs.js';
import { STATIONS, journey, clockText, kmh, CRUISE, PROMISE } from './rail-journey.js';

const LAST = STATIONS.length - 1, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = x => x * x * (3 - 2 * x);
const EXPOSURE = .60;
const PERIOD = [140, 170, 170, 140], STAND = 45;          // ambient service: seconds between trains, seconds at the platform

export async function create(ctx) {
  const P = ctx.player, scene = ctx.scene, signs = stationSigns(), screen = cabinDisplay(), people = await loadPeople().catch(() => null);
  const station = buildStation(ctx, signs, people), tunnels = buildTunnels(), trains = TRACKS.map(() => makeTrain(screen.texture, people));
  const root = new THREE.Group(); root.position.y = RAIL_Y; root.add(tunnels.group, ...trains); scene.add(root);
  const place = new THREE.Group(); place.position.y = RAIL_Y; place.add(station.hall, station.shaft); scene.add(place);

  const clock = [35, -40, 6, -12];                       // per track: seconds since the train stopped here (negative: approaching)
  const hold = [false, false, false, false], gap = [0, 0, 0, 0], pos = [1e6, 1e6, 1e6, 1e6];
  let sn = 0, ride = null, steps = null, time = 0, bias = 1, signClock = 0, wasDown = false;

  const nearestStation = X => clamp(Math.round((X - STATIONS[0].X) / 3500), 0, LAST);
  const heading = (n, k) => n === 0 ? 1 : n === LAST ? -1 : k >= 2 ? 1 : -1;
  const isExpressTrack = k => k === 1 || k === 2;
  const stopsHere = (n, k) => !isExpressTrack(k) || STATIONS[n].express;
  const harbour = n => STATIONS[n].bay < HARBOUR_BAYS;
  /** Station-local coordinates folded onto the modelled half (z > 0). */
  const fold = (X, z) => { const n = nearestStation(X), s = z < 0 ? -1 : 1; return { n, s, x: (X - STATIONS[n].X) * s, z: z * s }; };

  /* ---------- walking ---------- */
  ctx.chunks.extraGround.push((X, z, ymax) => {
    if (z > 48 || z < -48) return null; const f = fold(X, z); if (Math.abs(f.x) > HALL) return null;
    if (ymax < -1) { const h = stationGround(f.x, f.z, ymax - RAIL_Y); return h === null ? null : h + RAIL_Y; }
    return !harbour(f.n) && f.x > 19 && f.x < 23.5 && f.z > 33.3 && f.z < 42.7 ? 0 : null;
  });
  ctx.chunks.extraSolid.push((X, y, z, r, h) => {
    if (y > 4 || z > 60 || z < -60) return false; const f = fold(X, z); if (Math.abs(f.x) > HALL) return false;
    if (y < -20) return stationSolid(f.x, y - RAIL_Y, f.z, r, h);
    if (harbour(f.n) || y < -1) return false;
    // the head-house is solid except for its doorway
    return f.x > 20.8 - r && f.x < 41.7 + r && f.z > 33 - r && f.z < 43 + r && !(f.x < 23 && f.z > 34 + r && f.z < 42 - r);
  });

  /* ---------- the long escalators ---------- */
  function takeStairs(up, f) {
    const lanes = up ? [35.2, 37] : [39, 40.8], lane = Math.abs(f.z - lanes[0]) < Math.abs(f.z - lanes[1]) ? lanes[0] : lanes[1];
    steps = { up, n: f.n, s: f.s, x: up ? ESC.x0 + .3 : f.x, z: f.z, lane, rate: 4, t: 0, panel: 0 };
    const S = steps, yaw0 = P.yaw, face = (up === (S.s > 0)) ? Math.PI : 0; let turn = Math.atan2(Math.sin(face - yaw0), Math.cos(face - yaw0));
    S.actions = [1, 4].map(r => ({ label: `×${r}`, act() { S.rate = r; S.panel = 0; } }));
    P.mount({ name: 'escalator', eject() { steps = null; ctx.ui.trip(null); },
      step(dt) {
        const walk = Math.max(0, P.input.f) * .6, v = (.75 + walk) * S.rate * Math.cos(Math.atan(ESC.slope)); S.t += dt;
        if (turn) { const d = turn * Math.min(1, dt * 3); P.yaw += d; turn -= d; if (Math.abs(turn) < .02) turn = 0; }
        const flat = S.x < ESC.x1, out = S.up && flat; S.x += (S.up ? -1 : 1) * (flat ? 1.8 : v) * dt; S.z += ((out ? 35.6 : S.lane) - S.z) * Math.min(1, dt * (out ? 1.1 : 2.2));   // the landing is walked
        P.X = STATIONS[S.n].X + S.x * S.s; P.z = S.z * S.s; P.y = RAIL_Y + escY(S.x); P.speed = 0;
        if ((S.panel -= dt) < 0) { S.panel = .25; const left = Math.abs(S.x - (S.up ? ESC.x1 : ESC.x0)) / Math.cos(Math.atan(ESC.slope)); ctx.ui.trip({ title: S.up ? 'Escalator to the canyon floor' : 'Escalator to the trains', detail: `48 m of climb at 0.75 m/s: ${clockText(left / .75)} left, shown at ×${S.rate}. The lifts exist for a reason.`, progress: clamp(1 - left / 96, 0, 1), actions: S.actions }); }
        if (S.up ? S.x < 19.2 : S.x > ESC.x0 + 1.4) { steps = null; ctx.ui.trip(null); P.dismount(P.X, S.up ? 0 : RAIL_Y, P.z); }
      } }, 'ride');
  }

  /* ---------- riding ---------- */
  const SERVICE = { direct: 'Express, no stops', express: 'Express, 9 stations', local: 'Local' };
  async function board(k) {
    const n = sn, dir = heading(n, k), ex = isExpressTrack(k); hold[k] = true;
    const options = ['direct', 'express', 'local'].map(s => {
      const here = STATIONS[n].express && s !== 'local' ? journey(s, n, dir) : s === 'local' ? journey(s, n, dir) : null, wrong = (s === 'local') === ex;
      if (!here) return { label: SERVICE[s], value: s, disabled: true, sub: 'Does not stop at this station' };
      const c = here.stops.length - 1, sub = `${clockText(here.total)} for ${(here.distance / 1000).toFixed(1)} km. Top speed ${kmh(here.top)} km/h, average ${kmh(here.average)} km/h` + (s === 'local' ? `: ${c} ${c === 1 ? 'stop' : 'stops'}, 3.5 km apart` : s === 'express' ? `, ${c} ${c === 1 ? 'stop' : 'stops'}` : '');
      return { label: SERVICE[s], value: s, disabled: wrong, sub: wrong ? `${sub}. Leaves from platform ${s === 'local' ? (k < 2 ? 1 : 4) : (k < 2 ? 2 : 3)}` : sub };
    });
    const service = await ctx.ui.choose({ title: `Trains to ${stationName(dir > 0 ? LAST : 0).en}`, options });
    hold[k] = false; if (!service || ride || P.mode === 'train' || Math.abs(P.y - RAIL_Y) > 1) return;
    start(service, k, n, dir);
  }
  function start(service, k, n, dir) {
    const j = journey(service, n, dir); if (!j) return null;
    const X0 = STATIONS[n].X, dx = P.X - X0, door = DOORS.reduce((a, b) => Math.abs(b - dx) < Math.abs(a - dx) ? b : a);
    ride = { j, k, dir, n0: n, t: -9, rate: 1, want: 1, X: X0, s: null, x: dx, z: P.z - TRACKS[k], path: [[door, (P.z > TRACKS[k] ? 1 : -1) * 2.6], [door, 0]], out: false, off: false, panel: 0, shown: 0, vf: 0, vs: 0, pass: 12, passX: 1e6, open: 1 };
    const R = ride, act = (label, f) => ({ label, act() { f(); R.panel = 0; } });
    R.speeds = [1, 4, 15].map(r => act(`×${r}`, () => { R.want = r; }));
    R.leave = service === 'direct' ? null : act('Get off at next stop', () => { R.off = !R.off; });
    R.skip = act('Skip to the approach', () => { const s = R.j.at(Math.max(0, R.t)); if (s.phase === 'run' && s.wait > 40) { R.t += s.wait - 40; R.jump = true; } });
    R.exit = act('Step out', () => alight());
    P.mount({ name: 'train', walk: true /* the train moves the rider itself; this tells the touch controls to stay */, step: rideStep, eject() { ride = null; ctx.ui.trip(null); } }, 'train');
    return R;
  }
  /** Seconds since the doors' station stop began, and until it ends; Infinity when held. */
  function standing(R, s) {
    if (R.t <= 0) return [99, -R.t]; if (s.phase === 'end') return [R.t - R.j.total, 1e9];
    if (s.phase === 'dwell') return [60 - s.wait, R.off ? 1e9 : s.wait]; return null;
  }
  const free = (x, z) => { if (Math.abs(x) > 99.4) return false; const c = ((x + 100) % 25 + 25) % 25 - 12.5, a = Math.abs(z); return a < .27 || (a < 1.12 && Math.abs(Math.abs(c) - 8.2) < .62); };
  function rideStep(dt) {
    const R = ride; if (!R) return; const s0 = R.s;
    R.rate += (R.want - R.rate) * Math.min(1, dt * 2.5); if (Math.abs(R.want - R.rate) < .02) R.rate = R.want;
    const boarding = R.path && !R.out, stand = s0 && standing(R, s0), held = stand && R.t > 0 && stand[0] > 6 && (s0.phase === 'end' || (R.off && s0.phase === 'dwell')) || R.out;
    if (!held) { let step = dt * (R.t < 0 || s0?.phase === 'end' ? 1 : R.rate); if (boarding) step = Math.min(step, Math.max(0, -5.5 - R.t)); R.t += step; }
    const s = R.s = R.j.at(Math.max(0, R.t)); R.X = s.X;
    const st = standing(R, s); R.open = st ? Math.min(clamp((st[0] - 1.5) / 2.2, 0, 1), clamp((st[1] - 1.5) / 2.2, 0, 1)) : 0; R.held = !!held;
    // walking about the train
    if (R.path) { const [tx, tz] = R.path[0], ddx = tx - R.x, ddz = tz - R.z, d = Math.hypot(ddx, ddz), m = Math.min(d, (d > 6 ? 6 : 2.1) * dt); if (d < .04) R.path.shift(); else { R.x += ddx / d * m; R.z += ddz / d * m; } P.speed = 1.6; P.bob += m; if (!R.path.length) { R.path = null; if (R.out) return leaveTrain(); } }
    else { const I = P.input, d = P.dir(), n = Math.max(1, Math.hypot(I.f, I.s)), k = 1 - Math.exp(-dt * 9); R.vf += (I.f / n * 1.5 - R.vf) * k; R.vs += (I.s / n * 1.5 - R.vs) * k;
      const mx = (d.x * R.vf - d.z * R.vs) * dt, mz = (d.z * R.vf + d.x * R.vs) * dt; if (free(R.x + mx, R.z + mz)) { R.x += mx; R.z += mz; } else if (free(R.x + mx, R.z)) R.x += mx; else if (free(R.x, R.z + mz)) R.z += mz; else if (free(R.x + mx, R.z * .9)) { R.x += mx; R.z *= .9; }
      P.speed = Math.hypot(R.vf, R.vs); P.bob += P.speed * dt; }
    P.X = R.X + R.x; P.z = TRACKS[R.k] + R.z; P.y = RAIL_Y;
  }
  function alight() {
    const R = ride; if (!R || R.out || !(R.open > .8)) return; const side = R.k === 3 ? 1 : R.k === 0 ? -1 : R.k === 2 ? 1 : -1;
    const door = DOORS.reduce((a, b) => Math.abs(b - R.x) < Math.abs(a - R.x) ? b : a); R.out = true; R.path = [[door, 0], [door, side * (R.k === 0 || R.k === 3 ? 3.3 : 3.4)]];
  }
  function leaveTrain() { const R = ride, k = R.k; ride = null; ctx.ui.trip(null); sn = nearestStation(P.X); clock[k] = 8; P.dismount(P.X, RAIL_Y, P.z); ctx.ui.toast(stationName(sn).en); }

  function panel(R, dt) {
    if ((R.panel -= dt) > 0) return; R.panel = .25; const s = R.s, j = R.j, t = clamp(R.t, 0, j.total), v = kmh(s.v), end = s.phase === 'end';
    const done = Math.abs(R.X - STATIONS[j.stops[0]].X), next = stationName(s.next.n), here = s.here && s.phase !== 'run' ? stationName(s.here.n) : null, last = STATIONS[j.stops.at(-1)];
    const lead = R.t < 0 ? 'Doors closing' : end ? `Arrived in ${clockText(j.total)}` : here ? `At ${here.en}` : `${v} km/h`;
    const promise = `Whole run ${clockText(j.total)}; promised 20:00`;
    const title = `${SERVICE[j.service]} to ${stationName(last.n).en}`;
    const detail = `${lead}. ${end ? '' : `${next.en} in ${clockText(R.t < 0 ? j.legs[0].h.T - R.t : s.phase === 'run' ? s.wait : s.wait + j.legs[s.leg + 1].h.T)}. `}${(done / 1000).toFixed(1)} of ${(j.distance / 1000).toFixed(1)} km. ${promise}.`;
    const actions = []; if (R.open > .8 && R.t > 0) actions.push(R.exit); if (!end) { actions.push(...R.speeds); if (R.leave) actions.push(R.off ? (R.stay ??= { label: 'Stay on board', act: R.leave.act }) : R.leave); actions.push(R.skip); }
    ctx.ui.trip({ title, detail, progress: done / j.distance, speed: v, elapsed: t, rate: R.want, actions });
    const title2 = end ? stationName(last.n) : here && R.t > 0 ? here : next;
    screen.draw({ speed: v, elapsed: clockText(t), late: t > PROMISE, title: title2.en, ar: title2.ar, sub: end ? 'Final stop' : here && R.t > 0 ? 'This stop' : j.service === 'direct' ? 'Express, no stops, to' : 'Next stop', left: end ? `${(done / 1000).toFixed(1)} km travelled` : `${(Math.abs(s.next.X - R.X) / 1000).toFixed(1)} km to go`, next: s.next.n, pos: (R.X - STATIONS[0].X) / (STATIONS[LAST].X - STATIONS[0].X) });
  }

  /* ---------- trains that others ride ---------- */
  function ambient(dt, X) {
    const n = sn, near = Math.abs(X - STATIONS[n].X) < 900;
    for (let k = 0; k < 4; k++) {
      const g = trains[k]; gap[k] = 0; if (ride?.k === k) continue;
      if (!hold[k] || clock[k] < 0 || clock[k] > STAND - 8) clock[k] += dt; if (hold[k]) clock[k] = Math.min(clock[k], STAND - 8);
      const d = heading(n, k), t = clock[k], halts = stopsHere(n, k); if (t > (halts ? STAND + 36 : 12)) clock[k] -= PERIOD[k];
      const x = halts ? (t < 0 ? -d * t * t / 2 : t < STAND ? 0 : d * (t - STAND) ** 2 / 2) : d * (t + 6) * CRUISE.direct;
      pos[k] = STATIONS[n].X + x; g.visible = near && Math.abs(x) < 640; g.dir = d; if (halts && t > 0) gap[k] = Math.min(clamp((t - 1.5) / 2.2, 0, 1), clamp((STAND - 2 - t) / 2.2, 0, 1));
    }
    // the train coming the other way on the express pair, met in the open tunnel
    if (ride && isExpressTrack(ride.k)) { const o = 3 - ride.k, v = ride.s?.v || 0; if (ride.passX < 5e5 || Math.abs(ride.X - STATIONS[n].X) > 900 && v > 30) {
      if (ride.passX > 5e5) { if ((ride.pass -= dt) < 0) { ride.passX = 1400; } } else { ride.passX -= (v + CRUISE.direct) * ride.rate * dt; if (ride.passX < -1400) { ride.passX = 1e6; ride.pass = 14 + 11 * ((ride.t * .37) % 1); } }
      pos[o] = ride.X + ride.dir * ride.passX; trains[o].visible = Math.abs(ride.passX) < 1200; } }
  }

  const all = [0, 1, 2, 3], pair = [1, 2], single = [0];
  function update(dt) {
    const X = P.X, down = P.y < -20 || !!ride, inShaft = !!steps, local = X - STATIONS[nearestStation(X)].X; time += dt; RU.uTime.value = time;
    if (P.mode === 'train' && !ride) P.dismount();
    if (down && P.pitch === 0) P.pitch = 1e-3;           // software renderers misclip long floors seen dead level
    sn = nearestStation(X); const S = STATIONS[sn], nearEntrance = Math.abs(local) < 420 && P.y < 140;
    root.visible = down || inShaft; place.visible = (down || inShaft || nearEntrance) && Math.abs(local) < 900;
    if (!root.visible && !place.visible) { release(dt, false); wasDown = false; return; }
    if (down && !wasDown && !ride) { clock[0] = 35; clock[1] = -40; clock[2] = 6; clock[3] = -12; } wasDown = down || inShaft;
    place.position.x = ctx.rx(S.X); RU.uStn.value = place.position.x;
    station.hall.visible = down || (inShaft && P.y < -14); station.shaft.visible = !harbour(sn) && (nearEntrance || inShaft || down); station.lidMesh.visible = harbour(sn);
    station.pav.visible = !down || inShaft; RU.uMode.value = inShaft && P.y > -21 ? 2 : P.y > -20 ? 1 : 0;
    if (!steps && P.mode === 'walk' && !harbour(sn)) { const f = fold(P.X, P.z); if (f.z > 34 && f.z < 42) { if (P.y < -47 && f.x > 109 && f.x < 111.7) takeStairs(true, f); else if (Math.abs(P.y) < .6 && f.x > 20.6 && f.x < 23) takeStairs(false, f); } }
    const lum = ctx.U.uSkyAmb.value, sun = ctx.U.uSunColor.value; RU.uDay.value.setRGB(lum.r * .11 + sun.r * .012 + .17, lum.g * .11 + sun.g * .012 + .135, lum.b * .11 + sun.b * .012 + .10);
    if (root.visible) {
      ambient(dt, X);
      if (ride) { pos[ride.k] = ride.X; gap[ride.k] = ride.open; trains[ride.k].visible = true; }
      for (let k = 0; k < 4; k++) { const g = trains[k], mine = ride?.k === k; g.position.set(ctx.rx(pos[k]), 0, TRACKS[k]); if (!g.visible) continue; const o = gap[k]; g.doors(k === 2 ? 0 : o, k === 1 ? 0 : o); g.riders?.focus(X - pos[k], P.z - TRACKS[k]); g.detail(mine || ctx.q.name !== 'low' && down && !ride && Math.abs(TRACKS[k] - P.z) < 14 && Math.abs(pos[k] - X) < 130 ? 2 : Math.abs(pos[k] - X) < 260 && Math.abs(TRACKS[k] - P.z) < 26 ? 1 : 0); }
      const u = RU.uTrk.value; u.set(pos[0] - S.X, pos[1] - S.X, pos[2] - S.X, pos[3] - S.X); all.forEach(k => { if (!trains[k].visible) u.setComponent(k, 1e6); });
      const v = ride ? ride.s?.v || 0 : 0; RU.uBlur.value = v * (ride ? ride.rate : 0) / 60; const inHall = ride ? 1 - ease(clamp((Math.abs(local) - HALL + 6) / 12, 0, 1)) : 0; RU.uHall.value = inHall * .55;
      const cars = station.hall.visible && Math.abs(local) < 420; if (ride && !cars) { single[0] = ride.k; tunnels.update(ctx.rx(X), isExpressTrack(ride.k) ? pair : single, 3, place.position.x); } else if (ride) { tunnels.update(ctx.rx(X), all, 4, place.position.x); } else tunnels.update(place.position.x, all, 4, place.position.x);
      if (ride) panel(ride, dt);
    }
    if (station.hall.visible || station.shaft.visible) {
      station.update(time, gap); station.crowd?.focus(local, P.z); const slow = !ride || (ride.s?.v || 0) < 60 || ride.s.next === S; if (slow && Math.abs(local) < 900) signs.draw(sn);
      if (slow && (signClock -= dt) < 0) { signClock = 5; signs.departures(sn, all.map(k => { const d = heading(sn, k), ex = isExpressTrack(k), to = stationName(d > 0 ? LAST : 0), t = clock[k], stop = stopsHere(sn, k), w = t < 0 ? -t : t < STAND ? 0 : PERIOD[k] - t; return { label: `${k + 1}  ${ex ? 'Express' : 'Local'}: ${to.en}`, ar: to.ar, due: !stop ? 'does not stop' : w < 1 ? 'now' : w < 60 ? 'under 1 min' : `${Math.round(w / 60)} min` }; })); }
    }
    release(dt, down || inShaft);
  }
  /** Fixed exposure below ground, easing back to the shared eye adaptation above it. */
  function release(dt, below) {
    const now = ctx.pipeline.exposure / (ctx.exposureBias || 1), w = below ? ease(clamp((-2 - P.y) / 16, 0, 1)) : 0;
    bias = Math.pow(EXPOSURE / Math.max(now, 1e-3), w); if (below || ctx.exposureBias) ctx.exposureBias = w ? bias : 1;
  }

  function interactables(p) {
    if (steps) return []; const out = [];
    if (ride) { if (ride.open > .8 && ride.t > 0 && !ride.out) out.push({ X: p.X, y: p.y, z: p.z, r: 2, label: `Step out at ${stationName(sn).en}`, act: alight }); return out; }
    if (p.mode !== 'walk') return out; const n = nearestStation(p.X), S = STATIONS[n];
    if (Math.abs(p.y - RAIL_Y) < 1 && Math.abs(p.X - S.X) < 102) for (let k = 0; k < 4; k++) {
      const d = Math.abs(p.z - TRACKS[k]); if (d > 5.4 || (isExpressTrack(k) && Math.sign(p.z) !== Math.sign(TRACKS[k]))) continue;
      const to = stationName(heading(n, k) > 0 ? LAST : 0).en, kind = isExpressTrack(k) ? 'express' : 'local train', at = { X: p.X, y: p.y, z: p.z + (TRACKS[k] - p.z) * .3, r: 3 };
      if (!stopsHere(n, k)) out.push({ ...at, label: 'Expresses do not stop here', act() { ctx.ui.toast('Only 9 of the 49 stations are express stations. Take the local from the other side of the platform.'); } });
      else if (gap[k] > .5) out.push({ ...at, label: `Board the ${kind} to ${to}`, act: () => board(k) });
      else out.push({ ...at, label: `Skip the wait for the ${kind} to ${to}`, act() { if (clock[k] < -7 || clock[k] >= STAND) clock[k] = -7; } });
    }
    return out;
  }
  ctx.on('teleport', () => { ctx.ui.trip(null); });
  signs.draw(0); screen.draw({ speed: 0, elapsed: '0:00', title: 'Hidden Marina', ar: '', sub: 'This stop', left: '', next: 0, pos: 0 });

  return { update, interactables,
    /** For other modules: stations, naming, profiles, and what the traveller hears. */
    stations: STATIONS, stationName, journey, clockText,
    state: () => ({ underground: P.y < -20, riding: !!ride, escalator: !!steps, speed: ride?.s?.v || 0, rate: ride?.rate || 1, tunnel: !!ride && Math.abs(P.X - STATIONS[sn].X) > HALL, doors: ride ? ride.open : Math.max(...gap), service: ride?.j.service || null, time: ride?.t ?? 0 }),
    /** Start a run from the nearest station without the chooser: 'direct' | 'express' | 'local', dir 1 inland, -1 to the sea. */
    depart(service = 'direct', dir = 1) { sn = nearestStation(P.X); const k = service === 'local' ? (dir > 0 ? 3 : 0) : dir > 0 ? 2 : 1; if (Math.abs(P.y - RAIL_Y) > 1) P.teleport(STATIONS[sn].X, RAIL_Y, TRACKS[k] + (dir > 0 ? 3.4 : -3.4), 0); return !!start(service, k, sn, dir); },
    get ride() { return ride; }, setClock(k, t) { clock[k] = t; }, station, trains, tunnels,
  };
}
