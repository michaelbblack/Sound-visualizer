// Animation helpers: global speed, reduced motion, WAAPI wrappers that always resolve.

export const cfg = {
  speed: 1,          // duration multiplier (0.1 in ?fast=1)
  reduced: false,    // reduced-motion setting
  shake: true,       // screen shake setting
};

export const T = (ms) => Math.max(1, ms * cfg.speed);

export function wait(ms) {
  return new Promise((res) => setTimeout(res, T(ms)));
}

// WAAPI animate; resolves when finished or cancelled (never rejects). Durations scaled by cfg.speed.
export function anim(el, keyframes, opts = {}) {
  if (!el || !el.animate) return Promise.resolve();
  const o = typeof opts === 'number' ? { duration: opts } : { ...opts };
  o.duration = T(o.duration ?? 300);
  if (o.delay) o.delay = T(o.delay);
  if (!o.easing) o.easing = 'cubic-bezier(.2,.8,.3,1)';
  let a;
  try { a = el.animate(keyframes, o); } catch { return Promise.resolve(); }
  return a.finished.then(() => a, () => a);
}

export const EASE = {
  out: 'cubic-bezier(.2,.8,.3,1)',
  back: 'cubic-bezier(.3,1.6,.5,1)',
  in: 'cubic-bezier(.6,0,.9,.4)',
  inOut: 'cubic-bezier(.6,0,.3,1)',
  snap: 'cubic-bezier(.5,0,.2,1.3)',
};

export function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
}

// Screen shake on #shake, strength 0..1+
let shakeAnim = null;
export function shake(strength = 0.5) {
  if (!cfg.shake || cfg.reduced || strength <= 0) return;
  const el = document.getElementById('shake');
  if (!el) return;
  const amp = Math.min(22, 4 + strength * 18);
  const frames = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const k = 1 - i / n;
    const x = (Math.random() * 2 - 1) * amp * k;
    const y = (Math.random() * 2 - 1) * amp * 0.7 * k;
    const r = (Math.random() * 2 - 1) * strength * 1.2 * k;
    frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg)` });
  }
  frames[frames.length - 1] = { transform: 'none' };
  try { shakeAnim?.cancel(); } catch { /* */ }
  shakeAnim = el.animate(frames, { duration: T(260 + strength * 200), easing: 'linear' });
}

// Restart a CSS class-based animation on an element.
export function bumpClass(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart (single forced reflow on a tiny element)
  el.classList.add(cls);
  const done = () => el.classList.remove(cls);
  el.addEventListener('animationend', done, { once: true });
  setTimeout(done, T(900));
}

// Count a number display from `from` to `to`, calling onTick per step.
export function countTo(el, from, to, { duration = 500, steps, onTick, fmt = (v) => String(v) } = {}) {
  return new Promise((resolve) => {
    if (!el) return resolve();
    const diff = to - from;
    if (diff === 0) { el.textContent = fmt(to); return resolve(); }
    const n = Math.max(1, Math.min(steps ?? Math.abs(diff), 14));
    const dur = T(duration);
    let i = 0;
    const step = () => {
      i++;
      const v = i >= n ? to : Math.round(from + (diff * i) / n);
      el.textContent = fmt(v);
      onTick?.(i, n);
      if (i >= n) resolve();
      else setTimeout(step, dur / n);
    };
    setTimeout(step, dur / n);
  });
}
