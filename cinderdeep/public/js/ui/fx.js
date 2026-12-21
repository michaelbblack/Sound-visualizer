// FX-layer helpers: flying card clones, popping numbers, slashes, stamps, banners.
import { anim, EASE, T, cfg, rectOf, wait } from './anim.js';
import { createCard } from './cards.js';

const layer = () => document.getElementById('fx-layer');

/* ---------------------------------------------------------- card clones */

// A clone of `card` placed in the fx layer at a centre point with a given width.
export function cloneAt(card, cx, cy, w, { down = false, rot = 0, scale = 1 } = {}) {
  const el = card ? createCard(card, { mini: true, down }) : createCard({ id: 'X', suit: 'S', rank: 2, type: 'monster' }, { mini: true, down: true });
  const h = w * 1.4;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.left = '0px';
  el.style.top = '0px';
  el._w = w; el._h = h;
  setPos(el, cx, cy, rot, scale);
  layer().appendChild(el);
  return el;
}

export function posTransform(el, cx, cy, rot = 0, scale = 1, extra = '') {
  return `translate(${(cx - el._w / 2).toFixed(1)}px, ${(cy - el._h / 2).toFixed(1)}px) rotate(${rot}deg) scale(${scale}) ${extra}`;
}
export function setPos(el, cx, cy, rot = 0, scale = 1) {
  el.style.transform = posTransform(el, cx, cy, rot, scale);
  el._cx = cx; el._cy = cy; el._rot = rot; el._scale = scale;
}

// Geometry of an on-table card element: centre + untransformed width (+ visual scale).
export function cardGeom(el) {
  const r = el.getBoundingClientRect();
  const w = el.offsetWidth || r.width;
  const vis = r.width / Math.max(1, w); // includes hover/selected scale + rotation bbox growth (approx.)
  const rot = Number(el.closest('.slot')?.dataset.rot || 0);
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w, scale: Math.min(1.15, Math.max(0.9, vis)), rot };
}

// Animate a clone from its current pose to a target pose along a little arc.
export async function fly(el, to, { duration = 420, arc = -60, spin = 0, easing = EASE.inOut, delay = 0 } = {}) {
  if (cfg.reduced) { arc = 0; spin = 0; duration *= 0.6; }
  const from = { cx: el._cx, cy: el._cy, rot: el._rot, scale: el._scale };
  const mid = {
    cx: (from.cx + to.cx) / 2,
    cy: (from.cy + to.cy) / 2 + arc,
    rot: (from.rot + (to.rot ?? 0)) / 2 + spin,
    scale: ((from.scale + (to.scale ?? 1)) / 2) * 1.08,
  };
  const kf = [
    { transform: posTransform(el, from.cx, from.cy, from.rot, from.scale) },
    { transform: posTransform(el, mid.cx, mid.cy, mid.rot, mid.scale), offset: 0.5 },
    { transform: posTransform(el, to.cx, to.cy, (to.rot ?? 0) + spin * 2, to.scale ?? 1) },
  ];
  setPos(el, to.cx, to.cy, (to.rot ?? 0) + spin * 2, to.scale ?? 1);
  await anim(el, kf, { duration, easing, delay, fill: 'backwards' });
}

export function targetOf(el, w) {
  const r = el.getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, scale: w ? r.width / w : 1 };
}

/* -------------------------------------------------------------- numbers */

export function popNumber(x, y, text, cls = '', { rise = 70, hold = 380, duration = 900 } = {}) {
  const el = document.createElement('div');
  el.className = 'pop-num ' + cls;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer().appendChild(el);
  const p = anim(el, [
    { transform: 'translate(-50%, -50%) scale(0.2) rotate(-12deg)', opacity: 0 },
    { transform: 'translate(-50%, -80%) scale(1.45) rotate(4deg)', opacity: 1, offset: 0.18 },
    { transform: 'translate(-50%, -70%) scale(1) rotate(-2deg)', opacity: 1, offset: 0.32 },
    { transform: `translate(-50%, calc(-70% - ${rise * 0.4}px)) scale(1) rotate(0deg)`, opacity: 1, offset: 0.32 + (hold / duration) * 0.6 },
    { transform: `translate(-50%, calc(-70% - ${rise}px)) scale(.8)`, opacity: 0 },
  ], { duration, easing: 'linear' }).then(() => el.remove());
  return { el, done: p };
}

export function lootCalc(x, y, base, nerve, gain) {
  const wrap = document.createElement('div');
  wrap.className = 'loot-calc';
  wrap.style.left = `${x}px`;
  wrap.style.top = `${y}px`;
  wrap.innerHTML = `<span class="pop-num gold small b">${base}</span><span class="pop-num mult small m">×${nerve}</span>`;
  layer().appendChild(wrap);
  return wrap;
}

/* -------------------------------------------------------------- strikes */

export function slash(cx, cy, w, h) {
  const el = document.createElement('div');
  el.className = 'slash';
  const len = Math.hypot(w, h) * 1.15;
  el.style.width = `${len}px`;
  const ang = -Math.atan2(h, w) * 180 / Math.PI + 180 + 10;
  const sx = cx + w * 0.55, sy = cy - h * 0.5;
  el.style.left = '0px'; el.style.top = '0px';
  layer().appendChild(el);
  const base = `translate(${sx}px, ${sy}px) rotate(${ang}deg)`;
  return anim(el, [
    { transform: `${base} scaleX(0)`, opacity: 1 },
    { transform: `${base} scaleX(1)`, opacity: 1, offset: 0.45 },
    { transform: `${base} scaleX(1) scaleY(.2)`, opacity: 0 },
  ], { duration: 240, easing: EASE.out }).then(() => el.remove());
}

export function impact(cx, cy, color = '#fff', size = 1) {
  const el = document.createElement('div');
  el.className = 'impact';
  el.style.left = `${cx}px`; el.style.top = `${cy}px`;
  el.style.filter = color === '#fff' ? '' : `drop-shadow(0 0 0 ${color})`;
  layer().appendChild(el);
  return anim(el, [
    { transform: `translate(-50%, -50%) scale(${0.3 * size}) rotate(0deg)`, opacity: 1 },
    { transform: `translate(-50%, -50%) scale(${1.6 * size}) rotate(20deg)`, opacity: 0 },
  ], { duration: 300, easing: EASE.out }).then(() => el.remove());
}

export function ring(cx, cy, color = '#ffd34a', size = 1) {
  const el = document.createElement('div');
  el.className = 'ring';
  el.style.left = `${cx}px`; el.style.top = `${cy}px`;
  el.style.borderColor = color;
  layer().appendChild(el);
  return anim(el, [
    { transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 },
    { transform: `translate(-50%, -50%) scale(${2.2 * size})`, opacity: 0 },
  ], { duration: 380, easing: EASE.out }).then(() => el.remove());
}

export function flashEl(cardEl, color = '#fff') {
  const f = cardEl.querySelector('.flash');
  if (!f) return Promise.resolve();
  f.style.background = color;
  return anim(f, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
}

export function stamp(text, cx, cy, color = '#e2334d') {
  const el = document.createElement('div');
  el.className = 'stamp';
  el.textContent = text;
  el.style.left = `${cx}px`; el.style.top = `${cy}px`;
  el.style.color = color;
  layer().appendChild(el);
  return anim(el, [
    { transform: 'translate(-50%, -50%) rotate(-20deg) scale(3)', opacity: 0 },
    { transform: 'translate(-50%, -50%) rotate(-8deg) scale(.92)', opacity: 1, offset: 0.16 },
    { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1)', opacity: 1, offset: 0.22 },
    { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1)', opacity: 1, offset: 0.8 },
    { transform: 'translate(-50%, -50%) rotate(-8deg) scale(1.1)', opacity: 0 },
  ], { duration: 1000, easing: 'linear' }).then(() => el.remove());
}

let bannerTimer = 0;
export function banner(html, color) {
  const host = document.getElementById('banner');
  if (!host) return;
  host.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'bn';
  el.innerHTML = html;
  if (color) el.style.background = color;
  host.appendChild(el);
  clearTimeout(bannerTimer);
  anim(el, [
    { transform: 'translateX(-60vw) skewX(-20deg)', opacity: 0 },
    { transform: 'translateX(2vw) skewX(8deg)', opacity: 1, offset: 0.14 },
    { transform: 'translateX(0) skewX(0)', opacity: 1, offset: 0.22 },
    { transform: 'translateX(0) skewX(0)', opacity: 1, offset: 0.78 },
    { transform: 'translateX(60vw) skewX(20deg)', opacity: 0 },
  ], { duration: 1300, easing: 'linear' }).then(() => el.remove());
}

export function clearFx() {
  const l = layer();
  if (l) l.innerHTML = '';
}

export { rectOf, wait, T, cfg };
