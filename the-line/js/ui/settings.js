// Player preferences, kept in this browser when it allows storage.
import { store } from './dom.js';
const KEY = 'line-settings';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const settings = { sens: 1, invert: false, fov: 68, still: calm, volume: .7 };
try { Object.assign(settings, JSON.parse(store.get(KEY) || '{}')); } catch {}
export const save = () => store.set(KEY, JSON.stringify(settings));

/** Remember the spot across a reload (used when quality changes). */
export function park(ctx) {
  const p = ctx.player, r = v => Math.round(v * 1000) / 1000;
  const o = { X: r(p.X), y: r(p.y), z: r(p.z), yaw: r(p.yaw), pitch: r(p.pitch), mode: p.mode === 'drone' ? 'drone' : 'walk', hour: r(ctx.env.hour), day: ctx.env.day };
  try { sessionStorage.setItem('line-resume', JSON.stringify(o)); } catch {}
}
export function unpark() {
  try { const o = JSON.parse(sessionStorage.getItem('line-resume')); sessionStorage.removeItem('line-resume'); return o && Number.isFinite(o.X) && Number.isFinite(o.y) ? o : null; } catch { return null; }
}
/** Quality is read once at start-up, so changing it reloads the page. */
export function setQuality(ctx, name) {
  park(ctx); const kept = store.set('line-quality', name), u = new URL(location.href);
  if (kept) u.searchParams.delete('q'); else u.searchParams.set('q', name);   // the address wins over storage
  u.searchParams.delete('cam'); u.searchParams.delete('at');
  if (u.href === location.href) location.reload(); else location.replace(u.href);
}
