// Sound. Starts on the first tap or key press (browsers require a gesture), then each
// frame describes where the listener is to the synthesiser in audio-engine.js.
//   ctx.audio = { start(), setVolume(0..1), volume, running }   ctx.emit('chime', 'arrive'|'depart'|'door')
import { createEngine } from './audio-engine.js';
import { zone, portalAt, smooth } from './climate-model.js';
import { RAIL_Y } from '../config.js';

export function create(ctx) {
  let actx = null, engine = null, volume = .8, since = 0, phase = 0;
  let lastX = null, lastY = 0, lastZ = 0, speed = 0, vspeed = 0;
  const state = { shuttle: { near: 0, speed: 0 } };

  function start() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      actx = new AC({ latencyHint: 'interactive' }); engine = createEngine(actx); engine.setVolume(volume);
    }
    if (actx.state === 'suspended') actx.resume();
  }
  const gesture = () => start();
  addEventListener('pointerdown', gesture); addEventListener('keydown', gesture);
  document.addEventListener('visibilitychange', () => { if (actx) document.hidden ? actx.suspend() : actx.resume(); });
  ctx.on('chime', kind => { if (actx?.state === 'running') engine.chime(typeof kind === 'string' ? kind : kind?.kind); });

  /** Nearest shuttle: the shuttle system may offer nearest(p) -> {d,speed} or a list of {X,y,z,speed}. */
  function shuttle(p) {
    const sys = ctx.systems.shuttles, out = state.shuttle; out.near = 0; out.speed = 0;
    if (!sys) return;
    if (p.mode === 'ride' && /shuttle/i.test(p.vehicle?.name || '')) { out.near = 1; out.speed = speed; return; }
    const near = sys.nearest?.(p);
    if (near) { out.near = smooth(60, 4, near.d); out.speed = near.speed || 0; return; }
    const list = sys.vehicles || sys.cars;
    if (Array.isArray(list)) for (const v of list) {
      const n = smooth(60, 4, Math.hypot(v.X - p.X, v.y - p.y, v.z - p.z));
      if (n > out.near) { out.near = n; out.speed = Math.abs(v.speed ?? v.v ?? 0); }
    }
  }

  function update(dt) {
    const p = ctx.player;
    // speeds from the change in position; teleports are ignored
    if (lastX !== null && dt > 0) {
      const v = Math.hypot(p.X - lastX, p.y - lastY, p.z - lastZ) / dt, k = 1 - Math.exp(-dt * 4);
      if (v < 260) { speed += (v - speed) * k; vspeed += (Math.hypot(p.y - lastY, p.z - lastZ) / dt - vspeed) * k; }
    }
    lastX = p.X; lastY = p.y; lastZ = p.z;
    const ph = Math.floor(p.bob * 4.2 / Math.PI), stepped = ph !== phase; phase = ph;
    if (!actx || actx.state !== 'running') return;
    if (stepped && p.mode === 'walk' && p.speed > .4) engine.footstep(p.speed > 3 ? 1.25 : 1);
    since += dt; if (since < .05) return; since = 0;        // parameters at 20 Hz

    const where = zone(p.X, p.y, p.z), name = p.vehicle?.name || '';
    const train = p.mode === 'train' || /train|rail/i.test(name);
    const inLift = p.mode === 'ride' && /lift|elevator/i.test(name);
    const canyon = where === 'canyon', roof = where === 'roof';
    const atMarina = smooth(1400, 1100, p.X) * smooth(-900, -300, p.X) * smooth(60, 5, p.y);
    const floorWater = canyon ? smooth(25, 4, p.y) * smooth(70, 10, Math.abs(p.z)) : 0;
    state.canyon = canyon; state.roof = roof; state.outside = where === 'outside';
    state.tunnel = where === 'tunnel' || p.y < RAIL_Y + 30;
    state.y = p.y; state.night = ctx.env.night; state.hour = ctx.env.hour;
    state.wind = ctx.climate ? ctx.climate.local(p.X, p.y + p.eye, p.z, state.windOut ??= {}).speed : 2;
    state.dust = ctx.climate?.dust || 0;
    state.moan = portalAt(p.X, p.y, p.z) ? 1 : canyon ? Math.max(smooth(600, 100, p.X), .2) : 0;
    state.planted = canyon || roof ? 1 - .5 * smooth(150, 450, p.y) : 0;
    state.marina = atMarina; state.stream = floorWater;
    state.people = canyon ? (p.y % 100 < 20 ? 1 : .35) : roof ? .3 : state.tunnel && !train ? .5 : 0;
    state.liftSpeed = inLift ? vspeed : 0;
    state.train = train ? speed : null;
    state.cabin = train || p.mode === 'ride';
    shuttle(p);
    engine.update(state);
  }

  const api = { start, resume: start, update, setVolume(v) { volume = Math.max(0, Math.min(1, v)); engine?.setVolume(volume); },
    get volume() { return volume; }, get running() { return actx?.state === 'running'; } };
  ctx.audio = api;
  return api;
}
