// First-person movement: walking, riding (a vehicle drives the position) and a free drone.
import { X_WEST, X_EAST } from '../config.js';

export const EYE = 1.68;
export function createPlayer(ctx) {
  const p = { X: 0, y: 0, z: 34, yaw: 0, pitch: 0, mode: 'walk', vehicle: null, vy: 0, speed: 0, bob: 0, eye: EYE,
    input: { f: 0, s: 0, u: 0, run: false } };     // forward, strafe, up: -1..1, set by the UI layer
  let vf = 0, vs = 0, vu = 0;
  // yaw 0 looks along +x (inland); positive yaw turns right, towards +z
  p.dir = () => ({ x: Math.cos(p.yaw), z: Math.sin(p.yaw) });
  /**
   * Hand control to a vehicle: { name, step(dt, player) } sets player.X/y/z each frame (y = floor).
   * An optional walk region lets the rider stroll: { dx0,dx1,dz0,dz1 } around the vehicle origin
   * given by vehicle.pose() -> { X, y, z }; then step() need not set the position.
   */
  p.mount = (v, mode = 'ride') => { p.vehicle = v; p.mode = mode; p.vy = 0; p.off = { x: p.X - (v.pose?.().X ?? p.X), z: p.z - (v.pose?.().z ?? p.z) }; ctx.emit('mode', mode, v.name); };
  p.dismount = (X = p.X, y = p.y, z = p.z) => { p.vehicle = null; p.mode = 'walk'; p.X = X; p.y = y; p.z = z; p.vy = 0; ctx.emit('mode', 'walk'); };
  p.teleport = (X, y, z, yaw, pitch = 0) => { p.vehicle?.eject?.(); p.vehicle = null; if (p.mode !== 'drone') p.mode = 'walk'; p.X = X; p.y = y; p.z = z; p.vy = 0; if (yaw != null) p.yaw = yaw; p.pitch = pitch; ctx.emit('teleport'); };
  p.toggleDrone = () => { if (p.vehicle) return; if (p.mode === 'drone') { const g = ctx.chunks.groundAt(p.X, p.z, p.y); if (g == null) return ctx.ui.toast('No floor below to land on'); p.mode = 'walk'; } else { p.mode = 'drone'; } ctx.emit('mode', p.mode); };
  /** Something narrow (a post, a bollard) is dead ahead: drift round it instead of standing still. A wall or railing has no way round, so it still stops you. */
  function sidestep(x, z, step, dt) {
    const free = (X, Z) => { const g = !ctx.chunks.blocked(X, p.y, Z) && ctx.chunks.groundAt(X, Z, p.y); return g !== false && g != null && g > p.y - 1.2; };
    for (const o of [.35, .7, 1.05]) for (const s of [1, -1]) { const a = -z * s, b = x * s; if (free(p.X + a * o, p.z + b * o) && [.2, .5, .8].every(d => free(p.X + a * o + x * d, p.z + b * o + z * d))) { const u = a * 1.5 * dt, w = b * 1.5 * dt; step(u, w) || step(0, w) || step(u, 0); return; } }
  }
  p.update = dt => {
    const I = p.input, k = 1 - Math.exp(-dt * 9), fast = I.run;
    const d = p.dir(), len = Math.hypot(I.f, I.s) || 1, n = Math.max(1, len);
    if (p.vehicle && p.mode !== 'drone') {
      p.vehicle.step?.(dt, p);
      const w = p.vehicle?.walk, o = p.vehicle?.pose?.();
      if (w && o) { const sp = 1.4; vf += (I.f / n * sp - vf) * k; vs += (I.s / n * sp - vs) * k;
        p.off.x = Math.min(w.dx1, Math.max(w.dx0, p.off.x + (d.x * vf - d.z * vs) * dt)); p.off.z = Math.min(w.dz1, Math.max(w.dz0, p.off.z + (d.z * vf + d.x * vs) * dt));
        p.X = o.X + p.off.x; p.y = o.y; p.z = o.z + p.off.z; }
      return;
    }
    const sp = p.mode === 'drone' ? (fast ? 160 : 28) : fast ? 5.2 : 1.9;
    vf += (I.f / n * sp - vf) * (p.mode === 'drone' ? 1 - Math.exp(-dt * 3) : k); vs += (I.s / n * sp - vs) * (p.mode === 'drone' ? 1 - Math.exp(-dt * 3) : k); vu += (I.u * sp * .7 - vu) * k;
    if (p.mode === 'drone') {
      const c = Math.cos(p.pitch); p.X += (d.x * c * vf - d.z * vs) * dt; p.z += (d.z * c * vf + d.x * vs) * dt; p.y = Math.max(-1, p.y + (Math.sin(p.pitch) * vf + vu) * dt);
      p.X = Math.min(X_EAST + 9000, Math.max(X_WEST - 9000, p.X)); p.z = Math.min(6000, Math.max(-6000, p.z)); p.y = Math.min(3000, p.y); p.speed = Math.hypot(vf, vs, vu); return;
    }
    const step = (dx, dz) => { const nx = p.X + dx, nz = p.z + dz; if (ctx.chunks.blocked(nx, p.y, nz)) return false; const g = ctx.chunks.groundAt(nx, nz, p.y); if (g == null || g < p.y - 1.2) return false; p.X = nx; p.z = nz; return true; };
    const dx = (d.x * vf - d.z * vs) * dt, dz = (d.z * vf + d.x * vs) * dt;
    if (dx || dz) { if (!step(dx, dz)) { const X0 = p.X, z0 = p.z; step(dx, 0) || (vf *= .8); step(0, dz) || (vs *= .8); const m = Math.hypot(dx, dz); if ((p.X - X0) * dx + (p.z - z0) * dz < m * m * .2) sidestep(dx / m, dz / m, step, dt); } }
    const g = ctx.chunks.groundAt(p.X, p.z, p.y);
    if (g != null) { if (p.y > g + .02) { p.vy -= 9.8 * dt; p.y = Math.max(g, p.y + p.vy * dt); } else { p.y += (g - p.y) * Math.min(1, dt * 14); p.vy = 0; } }
    p.speed = Math.hypot(vf, vs); p.bob += p.speed * dt;
  };
  return p;
}
