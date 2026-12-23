// THE TALE — full-screen player for a run's film, with live sound from the game's own audio.
import { buildFilm } from '../film/script.js';
import { createFilmRenderer } from '../film/render.js';
import { cfg } from './anim.js';

let playing = null;

export function playFilm(story, meta, { audio } = {}) {
  if (playing) return playing;
  playing = new Promise((resolve) => {
    const film = buildFilm(story, meta);
    const root = document.createElement('section');
    root.className = 'film';
    root.tabIndex = -1;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', `The Tale of ${film.epithet}, a film of escape number ${film.no}`);
    root.innerHTML = `<canvas></canvas><div class="film-pause" hidden>PAUSED<small>TAP TO CARRY ON</small></div>
      <button class="btn film-close" data-f="close">CLOSE \u2715</button>
      <div class="film-end" hidden><button class="btn" data-f="again">\u25b6 AGAIN</button><button class="btn ember" data-f="close">DONE</button></div>
      <div class="film-bar"><i></i></div>`;
    document.body.appendChild(root);
    const $ = (q) => root.querySelector(q);
    const canvas = $('canvas'), bar = $('.film-bar'), fill = $('.film-bar i'), pauseEl = $('.film-pause'), endEl = $('.film-end');
    const calm = !!cfg.reduced, prev = document.activeElement;
    const r = createFilmRenderer(film, canvas, { shake: !calm, flash: !calm });
    const HOLD = film.dur - 0.9; // the end card stays up until dismissed
    let t = 0, last = 0, raf = 0, paused = false, over = false, dead = false, si = 0, mi = 0;

    function size() {
      const w = innerWidth, h = innerHeight, k = Math.min(devicePixelRatio || 1, 1400 / Math.max(w, h), 3);
      canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
      r.resize(); r.draw(t);
    }
    const seekCues = () => { si = film.sfx.findIndex((e) => e.at >= t); if (si < 0) si = film.sfx.length; mi = 0; while (mi < film.moods.length && film.moods[mi].at <= t) mi++; if (mi) audio?.setMood(film.moods[mi - 1]); };
    function setPaused(p) { if (over || dead) return; paused = p; pauseEl.hidden = !p; }
    function seek(to) { t = Math.max(0, Math.min(HOLD, to)); over = false; endEl.hidden = true; seekCues(); r.draw(t); }
    function frame(now) {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
      if (paused || over) return;
      t += dt;
      while (mi < film.moods.length && film.moods[mi].at <= t) audio?.setMood(film.moods[mi++]);
      while (si < film.sfx.length && film.sfx[si].at <= t) { const e = film.sfx[si++]; if (t - e.at < 0.25) audio?.sfx(e.name, e.opts); }
      if (t >= HOLD) { t = HOLD; over = true; endEl.hidden = false; endEl.querySelector('.ember').focus({ preventScroll: true }); }
      try { r.draw(t); } catch (e) { console.warn('[cinderdeep] film stopped:', e); close(); return; }
      fill.style.transform = `scaleX(${t / HOLD})`;
    }
    function close() {
      if (dead) return; dead = true; cancelAnimationFrame(raf);
      removeEventListener('resize', size); removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', vis);
      root.remove(); playing = null; audio?.setMood({ danger: 0, intensity: 0.2 });
      // swallow the second half of a double-tap so it can't land on a button underneath
      const block = (e) => { e.preventDefault(); e.stopPropagation(); }, types = ['keydown', 'click', 'pointerdown'];
      for (const q of types) addEventListener(q, block, true);
      setTimeout(() => { for (const q of types) removeEventListener(q, block, true); }, 400);
      try { prev?.focus?.({ preventScroll: true }); } catch { /* */ }
      resolve();
    }
    const again = () => { seek(0); last = performance.now(); root.focus({ preventScroll: true }); };
    function key(e) {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowRight') { e.preventDefault(); seek(t + 5); } else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(t - 5); } else if (e.key === 'Tab') {
        e.preventDefault(); const f = [...root.querySelectorAll('button')].filter((b) => b.offsetParent); f[(f.indexOf(document.activeElement) + (e.shiftKey ? f.length - 1 : 1)) % f.length]?.focus();
      } else if ((e.key === ' ' || e.key === 'Enter') && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) setPaused(!paused); }
    }
    const vis = () => { if (document.hidden) setPaused(true); };
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-f]');
      if (b) { audio?.sfx('button'); if (b.dataset.f === 'close') close(); else again(); return; }
      if (bar.contains(e.target)) { const q = bar.getBoundingClientRect(); seek(((e.clientX - q.left) / q.width) * HOLD); return; }
      setPaused(!paused);
    });
    addEventListener('resize', size); addEventListener('keydown', key, true); document.addEventListener('visibilitychange', vis);
    root.focus({ preventScroll: true });
    const go = () => { if (dead) return; try { size(); } catch (e) { console.warn('[cinderdeep] film failed:', e); close(); return; } audio?.startMusic(); seekCues(); last = performance.now(); raf = requestAnimationFrame(frame); };
    Promise.race([document.fonts?.load('20px "Jersey 15"') ?? null, new Promise((q) => setTimeout(q, 800))]).then(go, go);
  });
  return playing;
}
