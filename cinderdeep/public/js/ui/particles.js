// Lightweight pixel particle system on a single full-viewport canvas. Runs rAF only while alive.
import { cfg } from './anim.js';

let canvas, ctx, dpr = 1, W = 0, H = 0;
const parts = [];
let raf = 0, last = 0;
const MAX = 600;

export function initParticles(el) {
  canvas = el;
  ctx = canvas.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

function resize() {
  if (!canvas) return;
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
}

export function burst(x, y, o = {}) {
  if (!ctx) return;
  let count = o.count ?? 16;
  if (cfg.reduced) count = Math.ceil(count / 3);
  const colors = o.colors || ['#ffd34a', '#ff7a2f', '#ffb23f'];
  for (let i = 0; i < count && parts.length < MAX; i++) {
    const ang = (o.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2);
    const sp = (o.speed ?? 320) * (0.35 + Math.random() * 0.75);
    const life = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6);
    parts.push({
      x: x + (Math.random() - 0.5) * (o.jitter ?? 0) * 2,
      y: y + (Math.random() - 0.5) * (o.jitterY ?? o.jitter ?? 0) * 2,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      g: o.gravity ?? 600, drag: o.drag ?? 1.6,
      life, max: life,
      size: (o.size ?? 7) * (0.6 + Math.random() * 0.7),
      color: colors[(Math.random() * colors.length) | 0],
      shape: o.shape || 'sq',
      spin: (Math.random() - 0.5) * 10, rot: Math.random() * 6,
      tx: o.tx, ty: o.ty, home: o.home ?? 0,
      wob: Math.random() * 6,
    });
  }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000) / Math.max(0.1, cfg.speed);
  last = now;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    const k = Math.exp(-p.drag * dt);
    p.vx *= k; p.vy *= k;
    p.vy += p.g * dt;
    if (p.home && p.tx !== undefined) {
      const t = 1 - p.life / p.max;
      p.vx += (p.tx - p.x) * p.home * t * dt * 10;
      p.vy += (p.ty - p.y) * p.home * t * dt * 10;
    }
    if (p.shape === 'bubble') p.x += Math.sin((p.wob += dt * 8)) * 0.6;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.spin * dt;
    const a = Math.min(1, p.life / p.max * 2.2);
    const s = Math.max(1, Math.round(p.size * (p.shape === 'spark' ? a : 1)));
    ctx.globalAlpha = a;
    const x = Math.round(p.x), y = Math.round(p.y);
    if (p.shape === 'bubble') {
      ctx.fillStyle = '#140b1f';
      ctx.fillRect(x - s / 2 - 2, y - s / 2 - 2, s + 4, s + 4);
      ctx.fillStyle = p.color;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - s / 2 + 1, y - s / 2 + 1, Math.max(2, s / 3), Math.max(2, s / 3));
    } else if (p.shape === 'confetti') {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(p.rot);
      ctx.fillStyle = '#140b1f'; ctx.fillRect(-s / 2 - 2, -s / 4 - 2, s + 4, s / 2 + 4);
      ctx.fillStyle = p.color; ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      ctx.restore();
    } else {
      if (p.shape !== 'spark') { ctx.fillStyle = '#140b1f'; ctx.fillRect(x - s / 2 - 2, y - s / 2 - 2, s + 4, s + 4); }
      ctx.fillStyle = p.color;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
  }
  ctx.globalAlpha = 1;
  if (parts.length) raf = requestAnimationFrame(tick);
  else { raf = 0; ctx.clearRect(0, 0, W, H); }
}

export function clearParticles() { parts.length = 0; }
