// Train running times. Everything shown to the traveller comes from these profiles:
// jerk-limited acceleration to a speed cap, a cruise, and symmetric braking.
import { STATION_BAYS, BAY, isExpress } from '../config.js';

export const ACC = 1.0, JERK = .5;                    // m/s2, m/s3
export const CRUISE = { direct: 591 / 3.6, express: 500 / 3.6, local: 350 / 3.6 };
export const DWELL = 60;                              // seconds at each intermediate stop
export const PROMISE = 1200;                          // the announced 20 minutes, in seconds
export const STATIONS = STATION_BAYS.map((bay, n) => ({ n, bay, X: bay * BAY, express: isExpress(bay) }));

/** Time to reach v from rest; the distance covered is v * time / 2 because the ramp is symmetric. */
const rampTime = v => v >= ACC * ACC / JERK ? v / ACC + ACC / JERK : 2 * Math.sqrt(v / JERK);
/** Peak speed over a hop of D metres that is too short to reach the cap. */
function peak(D) {
  const k = ACC / JERK, v = ACC / 2 * (-k + Math.sqrt(k * k + 4 * D / ACC));
  return v >= ACC * k ? v : Math.cbrt(D * D * JERK / 4);
}
/** Speed and distance t seconds into a ramp from rest to v. */
function ramp(v, t, out) {
  const T = rampTime(v), tj = v >= ACC * ACC / JERK ? ACC / JERK : T / 2, am = JERK * tj;
  t = Math.min(Math.max(t, 0), T);
  if (t < tj) { out.v = JERK * t * t / 2; out.s = JERK * t ** 3 / 6; out.a = JERK * t; }
  else if (t < T - tj) { const u = t - tj, v1 = JERK * tj * tj / 2; out.v = v1 + am * u; out.s = JERK * tj ** 3 / 6 + v1 * u + am * u * u / 2; out.a = am; }
  else { const u = T - t; out.v = v - JERK * u * u / 2; out.s = v * T / 2 - (v * u - JERK * u ** 3 / 6); out.a = JERK * u; }
  return out;
}
export function hop(D, cap) {
  const v = Math.min(cap, peak(D)), Tr = rampTime(v), dr = v * Tr / 2, Tc = Math.max(0, (D - 2 * dr) / v);
  return { D, v, Tr, dr, Tc, T: 2 * Tr + Tc };
}
const tmp = { v: 0, s: 0, a: 0 };
function along(h, t, out) {
  if (t <= h.Tr) { ramp(h.v, t, tmp); out.s = tmp.s; out.v = tmp.v; out.a = tmp.a; }
  else if (t <= h.Tr + h.Tc) { out.s = h.dr + h.v * (t - h.Tr); out.v = h.v; out.a = 0; }
  else { ramp(h.v, h.T - t, tmp); out.s = h.D - tmp.s; out.v = tmp.v; out.a = -tmp.a; }
}

/**
 * A run from station n0 in direction dir (1 inland, -1 to the sea).
 * service: 'direct' (no stops), 'express' (every express station), 'local' (every station).
 */
export function journey(service, n0, dir) {
  const stops = [n0];
  if (service === 'direct') stops.push(dir > 0 ? STATIONS.length - 1 : 0);
  else for (let n = n0 + dir; n >= 0 && n < STATIONS.length; n += dir) if (service === 'local' || STATIONS[n].express) stops.push(n);
  if (stops.length < 2 || stops[1] === n0) return null;
  const legs = []; let t = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = STATIONS[stops[i - 1]], b = STATIONS[stops[i]], h = hop(Math.abs(b.X - a.X), CRUISE[service]);
    legs.push({ from: a, to: b, h, t0: t }); t += h.T + (i < stops.length - 1 ? DWELL : 0);
  }
  const distance = Math.abs(legs.at(-1).to.X - legs[0].from.X);
  const out = { s: 0, v: 0, a: 0, X: 0, phase: 'run', leg: 0, next: null, wait: 0 };
  return {
    service, dir, stops, legs, total: t, distance, top: Math.max(...legs.map(l => l.h.v)), average: distance / t,
    /** Where the train is t seconds after leaving; the returned object is reused. */
    at(time) {
      let i = 0; while (i < legs.length - 1 && time >= legs[i + 1].t0) i++;
      const l = legs[i], u = time - l.t0; out.leg = i;
      if (u < l.h.T) { along(l.h, u, out); out.phase = 'run'; out.next = l.to; out.wait = l.h.T - u; }
      else { out.s = l.h.D; out.v = out.a = 0; out.phase = i === legs.length - 1 ? 'end' : 'dwell'; out.next = legs[i + 1]?.to || l.to; out.here = l.to; out.wait = i === legs.length - 1 ? 0 : legs[i + 1].t0 - time; }
      out.X = l.from.X + dir * out.s; return out;
    },
  };
}
export const clockText = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export const kmh = v => Math.round(v * 3.6);
