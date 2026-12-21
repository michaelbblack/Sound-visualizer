// Title screen, modals (how to play, settings, confirm) and end-of-run screens.
import { createCard } from './cards.js';
import { iconSVG } from './sprites.js';
import { anim, wait, cfg, T, EASE, countTo } from './anim.js';
import { burst } from './particles.js';
import { runVictory } from './victory.js';
import { hallEl } from './hall.js';
import { storyBlock } from './storyview.js';

const host = () => document.getElementById('screens');
const modalRoot = () => document.getElementById('modal-root');

function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function createScreens(api) {
  const { audio } = api;
  let current = null;   // current screen element
  let modal = null;     // { el, onClose, prevFocus }
  let endToken = 0;

  function btnSound() { audio.sfx('button'); }

  function swap(el) {
    const old = current;
    if (old) {
      old.classList.add('leaving');
      setTimeout(() => old.remove(), T(280));
    }
    current = el;
    if (el) {
      el.classList.add('entering');
      host().appendChild(el);
    }
    document.getElementById('app').setAttribute('aria-hidden', el ? 'true' : 'false');
    document.body.classList.toggle('on-title', !!el && (el.classList.contains('title') || el.classList.contains('hall')));
  }

  /* --------------------------------------------------------------- title */
  function showTitle() {
    const save = api.hasSave();
    const st = api.getStats();
    const word = 'CINDERDEEP';
    const letters = [...word].map((ch, i) => `<span class="logo-letter${i >= 6 ? ' deep' : ''}" style="--i:${i}">${ch}</span>`).join('');
    const el = h(`
      <section class="screen title" aria-label="Title screen">
        <h1 class="logo" aria-label="Cinderdeep">${letters}</h1>
        <div class="title-cards" aria-hidden="true"></div>
        <div class="tagline">44 cards. 20 health. One way down.</div>
        <div class="menu">
          ${save ? '<button class="btn big ember" data-act="continue">CONTINUE</button>' : ''}
          <button class="btn big ${save ? 'ghost' : 'ember'}" data-act="play">${save ? 'NEW RUN' : 'PLAY'}</button>
          <div class="row">
            <button class="btn" data-act="howto">HOW TO PLAY</button>
            <button class="btn" data-act="settings">SETTINGS</button>
          </div>
          <button class="btn hall-btn${api.getHall().length ? ' has' : ''}" data-act="hall">HALL OF ESCAPES${api.getHall().length ? ` <small>${api.getHall().length}</small>` : ''}</button>
        </div>
        <div class="lifetime">BEST <b>${st.best}</b> · RUNS <b>${st.runs}</b> · WINS <b>${st.wins}</b></div>
      </section>`);
    const tc = el.querySelector('.title-cards');
    for (const c of [
      { id: 'D10', suit: 'D', rank: 10, type: 'weapon' },
      { id: 'S14', suit: 'S', rank: 14, type: 'monster' },
      { id: 'H10', suit: 'H', rank: 10, type: 'potion' },
    ]) {
      const wrap = document.createElement('div');
      wrap.className = 'tc';
      wrap.appendChild(createCard(c, { mini: true, live: !cfg.reduced }));
      tc.appendChild(wrap);
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      btnSound();
      const a = b.dataset.act;
      if (a === 'play') {
        if (save) confirm('Start a new run? Your saved run will be lost.', 'NEW RUN', () => api.onPlay());
        else api.onPlay();
      } else if (a === 'continue') api.onContinue();
      else if (a === 'howto') openHowTo();
      else if (a === 'settings') openSettings();
      else if (a === 'hall') showHall();
    });
    swap(el);
    setTimeout(() => el.querySelector('.btn')?.focus({ preventScroll: true }), 30);
  }

  /* ---------------------------------------------------------------- hall */
  function showHall() {
    closeModal(true);
    const hall = api.getHall();
    const el = hallEl(hall, api.getStats());
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act="back"]');
      if (b) { btnSound(); showTitle(); return; }
      const p = e.target.closest('.plinth[data-idx]');
      if (p) { btnSound(); openHallEntry(hall[Number(p.dataset.idx)]); }
    });
    swap(el);
    setTimeout(() => el.querySelector('.plinth[data-idx], .btn')?.focus({ preventScroll: true }), 30);
  }

  function openHallEntry(entry) {
    if (!entry) return;
    let sb;
    try { sb = storyBlock(entry); } catch (e) { console.warn('[cinderdeep] hall entry failed', e); return; }
    const m = openModal(`ESCAPE No. ${entry.no}`, '', `<button class="btn ghost" data-close>CLOSE</button><button class="btn ember" data-replay>PLAY SEED ${String(entry.seed).replace(/[<>&"]/g, '')}</button>`, { cls: 'wide' });
    m.querySelector('.body').appendChild(sb.el);
    requestAnimationFrame(() => sb.mount());
    m.querySelector('[data-replay]').addEventListener('click', () => { btnSound(); closeModal(true); api.onRetry(entry.seed); });
  }

  function hide() { swap(null); }
  function isShowing() { return !!current; }

  /* -------------------------------------------------------------- modals */
  function openModal(title, bodyHTML, footHTML, { onClose, cls = '' } = {}) {
    closeModal(true);
    const back = h(`
      <div class="modal-back">
        <div class="modal panel ${cls}" role="dialog" aria-modal="true" aria-label="${title}">
          <h2 class="fringe">${title}</h2>
          <button class="btn icon-btn close-x" data-close aria-label="Close">✕</button>
          <div class="body">${bodyHTML}</div>
          <div class="foot">${footHTML ?? '<button class="btn ember" data-close>GOT IT</button>'}</div>
        </div>
      </div>`);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) { btnSound(); closeModal(); } });
    back.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) { btnSound(); closeModal(); } });
    modal = { el: back, onClose, prevFocus: document.activeElement };
    modalRoot().appendChild(back);
    setTimeout(() => back.querySelector('.foot .btn, .btn')?.focus({ preventScroll: true }), 20);
    return back;
  }

  function closeModal(silent = false) {
    if (!modal) return;
    const m = modal;
    modal = null;
    m.el.remove();
    if (!silent) m.onClose?.();
    try { m.prevFocus?.focus?.({ preventScroll: true }); } catch { /* */ }
  }
  const isModalOpen = () => !!modal;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal) { e.stopPropagation(); closeModal(); }
  }, true);

  function legendCard(c, label) {
    const f = document.createElement('figure');
    f.appendChild(createCard(c, { mini: true }));
    const cap = document.createElement('figcaption');
    cap.innerHTML = label;
    f.appendChild(cap);
    return f;
  }

  function openHowTo() {
    const body = `
      <div class="legend-cards"></div>
      <p>The dungeon is a deck of <b class="k-gold">44 cards</b>. You start with <b class="k-gold">20 health</b> (also the maximum).</p>
      <ul>
        <li><span class="k-mon">♣ ♠ MONSTERS</span> — value 2–10, J 11, Q 12, K 13, A 14.</li>
        <li><span class="k-wpn">♦ WEAPONS</span> — value 2–10.</li>
        <li><span class="k-pot">♥ POTIONS</span> — value 2–10.</li>
      </ul>
      <h3>ROOMS</h3>
      <p>Each room deals 4 cards face up. Take them one at a time, in any order. When only <b>one</b> card is left, the room is cleared: it stays, and the rest are refilled from the deck.</p>
      <h3>TAKING CARDS</h3>
      <ul>
        <li><span class="k-wpn">WEAPON</span>: equip it. Your old weapon and every monster on it are discarded.</li>
        <li><span class="k-pot">POTION</span>: heal its value (max 20). Only the <b>first potion in a room</b> heals — any more are wasted.</li>
        <li><span class="k-mon">MONSTER</span>, <b>bare hands</b>: take damage equal to its value.</li>
        <li><span class="k-mon">MONSTER</span>, <b>with your weapon</b>: take monster − weapon damage (never below 0). The monster stacks on the weapon, and from then on that weapon can only hit monsters <b>strictly weaker</b> than the last one it slew.</li>
      </ul>
      <h3>FLEEING</h3>
      <p>Before taking any card you may flee: all 4 cards go to the bottom of the deck and a new room is dealt. You can't flee two rooms in a row.</p>
      <h3>THE END</h3>
      <p>Reach 0 health and the deep keeps you. Empty the deck and the last room and you make it out.</p>
      <h3>LOOT &amp; NERVE</h3>
      <ul>
        <li>Weapon kill: <b class="k-gold">value × NERVE</b> loot. Bare-hand kill: <b class="k-gold">2 × value × NERVE</b>.</li>
        <li>NERVE starts at ×1 and rises by 1 for every room cleared. Fleeing resets it to ×1.</li>
        <li>Escape alive for a bonus of <b class="k-gold">health × 25</b>. Score = loot + bonus.</li>
      </ul>
      <h3>CONTROLS</h3>
      <p>Tap a card to see your options with their exact cost; tap it again for the safe default. Or drag it onto the <b>weapon rack</b> (equip / weapon fight) or your <b>heart</b> (drink / bare hands).</p>
      <p>Keys: <b>1–4</b> pick a card · <b>W</b> weapon · <b>B</b> bare hands · <b>E</b>/<b>Enter</b> default · <b>F</b> flee · <b>Esc</b> cancel · <b>M</b> mute</p>`;
    const m = openModal('HOW TO PLAY', body);
    const lc = m.querySelector('.legend-cards');
    lc.appendChild(legendCard({ id: 'C9', suit: 'C', rank: 9, type: 'monster' }, '<span class="k-mon">MONSTER</span>'));
    lc.appendChild(legendCard({ id: 'D5', suit: 'D', rank: 5, type: 'weapon' }, '<span class="k-wpn">WEAPON</span>'));
    lc.appendChild(legendCard({ id: 'H6', suit: 'H', rank: 6, type: 'potion' }, '<span class="k-pot">POTION</span>'));
  }

  function openSettings() {
    const s = api.getSettings();
    const tog = (key, on) => `<button class="btn toggle" data-tog="${key}" aria-pressed="${on}">${on ? 'ON' : 'OFF'}</button>`;
    const body = `
      <div class="set-row"><label for="set-music">MUSIC</label><input id="set-music" type="range" min="0" max="100" value="${Math.round(s.music * 100)}"></div>
      <div class="set-row"><label for="set-sfx">SOUND FX</label><input id="set-sfx" type="range" min="0" max="100" value="${Math.round(s.sfx * 100)}"></div>
      <div class="set-row"><label>CRT OVERLAY</label>${tog('crt', s.crt)}</div>
      <div class="set-row"><label>SCREEN SHAKE</label>${tog('shake', s.shake)}</div>
      <div class="set-row"><label>REDUCED MOTION</label>${tog('reducedMotion', s.reducedMotion)}</div>
      <div class="set-row"><label>BACKDROP</label><div class="seg" role="group" aria-label="Backdrop quality">
        ${['high', 'low', 'off'].map((q) => `<button class="btn" data-q="${q}" aria-pressed="${s.quality === q}">${q.toUpperCase()}</button>`).join('')}
      </div></div>`;
    const foot = `${api.isInRun() ? '<button class="btn blood" data-abandon>ABANDON RUN</button>' : ''}<button class="btn ember" data-close>DONE</button>`;
    const m = openModal('SETTINGS', body, foot);
    m.querySelector('#set-music').addEventListener('input', (e) => api.onSettingsChange({ music: e.target.value / 100 }));
    m.querySelector('#set-sfx').addEventListener('input', (e) => api.onSettingsChange({ sfx: e.target.value / 100 }));
    m.querySelector('#set-sfx').addEventListener('change', () => audio.sfx('lootTick', { pitch: 6 }));
    m.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tog]');
      if (t) {
        const key = t.dataset.tog;
        const v = !(t.getAttribute('aria-pressed') === 'true');
        t.setAttribute('aria-pressed', String(v));
        t.textContent = v ? 'ON' : 'OFF';
        btnSound();
        api.onSettingsChange({ [key]: v });
        return;
      }
      const q = e.target.closest('[data-q]');
      if (q) {
        for (const b of m.querySelectorAll('[data-q]')) b.setAttribute('aria-pressed', String(b === q));
        btnSound();
        api.onSettingsChange({ quality: q.dataset.q });
        return;
      }
      if (e.target.closest('[data-abandon]')) {
        btnSound();
        confirm('Abandon this run and return to the title? The saved run will be lost.', 'ABANDON', () => api.onAbandon());
      }
    });
  }

  function confirm(text, yesLabel, onYes) {
    const m = openModal('ARE YOU SURE?', `<p class="confirm-text">${text}</p>`,
      `<button class="btn ghost" data-close>CANCEL</button><button class="btn blood" data-yes>${yesLabel}</button>`);
    m.querySelector('[data-yes]').addEventListener('click', () => { btnSound(); closeModal(true); onYes(); });
  }

  /* ----------------------------------------------------------------- end */
  async function showEnd(ev, state, { newBest, stats, leftMonsters, story, escapeNo, plain = false }) {
    const token = ++endToken;
    const won = ev.result === 'won';
    if (won && !plain) {
      const el = h(`
        <section class="screen victory" aria-label="You made it out" role="dialog">
          <div class="v-stage" aria-live="polite"></div>
          <div class="v-final" hidden></div>
          <button class="btn ghost v-skip" aria-label="Skip to the results (Esc)">SKIP ▶▶</button>
          <div class="v-hint" aria-hidden="true"><span class="hint-l">CLICK / ENTER TO CONTINUE · ESC TO SKIP</span><span class="hint-p">TAP TO CONTINUE</span></div>
        </section>`);
      swap(el);
      try {
        runVictory(el, {
          ev, state, story, escapeNo, stats, newBest, audio, bg: api.bg,
          isCurrent: () => token === endToken && current === el,
          onNew: () => api.onNewRun(),
          onRetry: (seed) => api.onRetry(seed),
          onHall: () => showHall(),
        });
      } catch (e) {
        console.warn('[cinderdeep] victory failed to start', e);
        el.remove();
        current = null;
        return showEnd(ev, state, { newBest, stats, leftMonsters, story: null, escapeNo, plain: true });
      }
      return;
    }
    const title = won ? 'YOU MADE IT OUT' : 'THE DEEP KEEPS YOU';
    const letters = [...title].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
    const rows = won
      ? [['LOOT', ev.loot], [`HEALTH BONUS (${state.hp} × 25)`, ev.bonus], ['FINAL SCORE', ev.finalScore, 'total'], ['CLASSIC TALLY', ev.classicScore]]
      : [['LOOT', ev.loot], ['FINAL SCORE', ev.finalScore, 'total'], ['CLASSIC TALLY', ev.classicScore]];
    const el = h(`
      <section class="screen end" aria-label="${title}" role="dialog">
        <h1 class="end-title ${won ? 'won' : 'lost'} fringe">${letters}</h1>
        <div class="end-sub">ROOM ${state.roomNumber} · ${ev.stats.slain} SLAIN · SEED <b style="color:var(--bone)">${state.seed}</b></div>
        <div class="tally panel">
          ${rows.map(([k, v, cls], i) => `<div class="tally-row ${cls || ''}" data-i="${i}" data-v="${v}"><span>${k}</span><b>0</b></div>`).join('')}
        </div>
        ${!won ? '<div class="end-tease">MAKE IT OUT ALIVE AND THE DEEP FORGES YOU A CREST</div>' : ''}
        ${!won && leftMonsters.length ? `<div class="end-sub">LEFT IN THE DEEP: ${leftMonsters.length} MONSTERS · ${leftMonsters.reduce((a, c) => a + c.rank, 0)} STRENGTH</div><div class="left-cards"></div>` : ''}
        <div class="menu">
          <button class="btn big ember" data-act="new">NEW RUN</button>
          <button class="btn big" data-act="retry">RETRY SEED</button>
        </div>
        <div class="lifetime">BEST <b>${stats.best}</b> · RUNS <b>${stats.runs}</b> · WINS <b>${stats.wins}</b></div>
      </section>`);
    const lc = el.querySelector('.left-cards');
    if (lc) for (const c of leftMonsters) lc.appendChild(createCard(c, { mini: true }));
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      btnSound();
      if (b.dataset.act === 'new') api.onNewRun();
      else api.onRetry(state.seed);
    });
    swap(el);
    audio.sfx(won ? 'win' : 'lose');
    setTimeout(() => el.querySelector('[data-act="new"]')?.focus({ preventScroll: true }), 50);
    if (won) {
      for (let i = 0; i < 4; i++) setTimeout(() => {
        if (token !== endToken) return;
        burst(innerWidth * (0.15 + Math.random() * 0.7), -10, { count: 30, colors: ['#ff7a2f', '#ffb23f', '#ffd34a', '#e2334d', '#6ff0c8'], speed: 260, angle: Math.PI / 2, spread: 1.4, gravity: 420, drag: 0.8, size: 9, life: 2.4, shape: 'confetti' });
      }, T(i * 350));
    }
    // tally count-up, line by line
    await wait(350);
    for (const row of el.querySelectorAll('.tally-row')) {
      if (token !== endToken) return;
      row.classList.add('in');
      const v = Number(row.dataset.v);
      const b = row.querySelector('b');
      await countTo(b, 0, v, {
        duration: Math.min(700, 200 + Math.abs(v) * 2), steps: Math.min(14, Math.max(2, Math.abs(v))),
        onTick: (i) => audio.sfx('lootTick', { pitch: Math.min(24, i * 1.7) }),
      });
      if (row.classList.contains('total')) {
        anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.4) rotate(-4deg)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE.back });
        if (newBest) row.classList.add('best');
        if (won) burst(b.getBoundingClientRect().left + 20, b.getBoundingClientRect().top + 10, { count: 24, colors: ['#ffd34a', '#ffb23f', '#ffffff'], speed: 360, gravity: 500, size: 6, life: 0.8 });
      }
      await wait(120);
    }
  }

  return { showTitle, showHall, hide, isShowing, openHowTo, openSettings, closeModal, isModalOpen, showEnd, confirm };
}
