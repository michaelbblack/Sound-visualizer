// Hall of Escapes: every win's crest, newest first. Empty plinths until the first escape.
import * as SV from './storyview.js';
import { filmReason } from '../film/script.js';

const SHAPES = ['heater', 'buckler', 'tower', 'pennant', 'kite', 'heater'];

export function hallEl(hall, stats) {
  const el = document.createElement('section');
  el.className = 'screen hall';
  el.setAttribute('aria-label', 'Hall of Escapes');
  const n = hall.length;
  const wins = Math.max(stats?.wins || 0, n ? Number(hall[0].no) || n : 0);
  el.innerHTML = `
    <div class="hall-top">
      <button class="btn ghost" data-act="back" aria-label="Back to title">\u25c0 BACK</button>
      <h1 class="hall-title fringe">HALL OF ESCAPES</h1>
      <div class="hall-count">${n ? `${wins} ${wins === 1 ? 'ESCAPE' : 'ESCAPES'}` : 'NO ESCAPES YET'}</div>
    </div>
    ${n ? '<p class="hall-line">Every escape forges a crest from how you played it. Tap one to relive the run.</p>'
      : '<p class="hall-line big">The plinths are empty.<br>Make it out alive and the deep forges you a crest, shaped by every choice on the way down. Play it differently, forge a different one.</p>'}
    <div class="hall-grid"></div>`;
  const grid = el.querySelector('.hall-grid');
  hall.forEach((e, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'plinth panel';
    b.dataset.idx = i;
    b.setAttribute('aria-label', `Escape number ${e.no}: ${e.story.epithet?.title}, score ${e.score}`);
    b.innerHTML = `<div class="pl-no">No. ${SV.esc(e.no)}</div><div class="pl-crest"></div>
      <div class="pl-ep">${SV.esc(e.story.epithet?.title || '')}</div>
      <div class="pl-score"><b>${SV.esc(e.score)}</b>${filmReason(e.story, e) ? ' <span class="pl-tale" title="This escape has a tale">\u2605</span>' : ''}</div>
      <div class="pl-meta">SEED ${SV.esc(e.seed)}<br>${SV.esc(SV.fmtDate(e.date))}</div>`;
    try { b.querySelector('.pl-crest').appendChild(SV.crestEl(e.story.crest)); } catch { /* */ }
    grid.appendChild(b);
  });
  const empties = n ? (n < 6 ? 6 - n : 0) : 6;
  for (let i = 0; i < empties; i++) {
    const d = document.createElement('div');
    d.className = 'plinth panel empty';
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = `<div class="pl-no">No. ${n + i + 1}</div><div class="pl-crest"></div><div class="pl-ep">UNCLAIMED</div>`;
    d.querySelector('.pl-crest').appendChild(SV.silhouetteEl(SHAPES[(n + i) % SHAPES.length]));
    grid.appendChild(d);
  }
  return el;
}
