// The victory sequence: escape -> who you were -> the descent retold -> the crest is forged -> tally,
// ending on a composed, inspectable screen. The player sets the pace: the sequence stops and waits
// (with no time limit) after the epithet, at every highlight of the descent and after the crest.
// A tap while something animates finishes it and goes to the next stop; SKIP jumps to the end.
// A watchdog over the animated stretches (never the waiting) guarantees the composed screen appears.
import { anim, cfg, T, EASE, countTo } from './anim.js';
import { burst } from './particles.js';
import { createCard } from './cards.js';
import { cardOf } from '../story.js';
import * as SV from './storyview.js';
import { filmReason } from '../film/script.js';
import { playFilm } from './filmview.js';

const SKIP = Symbol('skip');
const EMBER = ['#ff7a2f', '#ffb23f', '#ffd34a', '#e2334d', '#fff3c4'];


const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };

// Adds the SKIP button, the "waiting for you" prompt and the "still playing" hint to a sequence root.
function addChrome(root, { skipLabel = 'SKIP \u25b6\u25b6' } = {}) {
  const touch = coarse();
  root.insertAdjacentHTML('beforeend', `
    <button class="btn ghost v-skip" aria-label="Skip to the end (Esc)">${skipLabel}</button>
    <button class="btn ember v-next" hidden>${touch ? 'TAP TO CONTINUE' : 'CLICK OR PRESS ENTER'} <span class="v-arrow">\u25b8</span></button>
    <div class="v-hint" aria-hidden="true">${touch ? 'PLAYING \u00b7 TAP TO SPEED UP' : 'PLAYING \u00b7 CLICK OR ENTER TO SPEED UP \u00b7 ESC TO SKIP'}</div>`);
}

// Pacing for one sequence: timed sleeps (cut short by a tap), stops that wait for the player,
// and a watchdog that only runs while something is animating.
export function createDirector(root, { audio, bg, onStall } = {}) {
  const d = { skipped: false, hurry: false, waiting: false, waiters: new Set(), stopAt: 0, resolveStop: null, watchdog: 0, auto: 0, stops: 0, confirmedAt: -1e9 };
  const prompt = () => root.querySelector('.v-next');
  const hint = () => root.querySelector('.v-hint');

  function flush() { for (const w of d.waiters) { clearTimeout(w.t); w.res(); } d.waiters.clear(); }
  function sleep(ms) {
    return new Promise((res) => {
      if (d.skipped || d.hurry) return res();
      const w = { res };
      w.t = setTimeout(() => { d.waiters.delete(w); res(); }, T(ms));
      d.waiters.add(w);
    }).then(() => { if (d.skipped) throw SKIP; });
  }
  function armWatch() {
    clearTimeout(d.watchdog);
    if (!onStall || d.skipped) return;
    d.watchdog = setTimeout(() => { if (!d.waiting && !d.skipped) { console.warn('[cinderdeep] victory watchdog: moving on'); onStall(); } }, Math.max(4000, 30000 * cfg.speed));
  }
  // Wait for the player. No time limit (fast test mode auto-confirms after a short beat).
  function stop(label) {
    if (d.skipped) return Promise.reject(SKIP);
    clearTimeout(d.watchdog);
    d.hurry = false;
    d.waiting = true;
    d.stops++;
    d.stopAt = performance.now();
    root.dataset.waiting = '1';
    root.dataset.stop = label;
    root.dataset.stops = String(d.stops);
    const p = prompt(), h = hint();
    if (h) h.hidden = true;
    if (p) { p.hidden = false; try { p.focus({ preventScroll: true }); } catch { /* */ } }
    return new Promise((res) => {
      d.resolveStop = res;
      if (cfg.speed < 1) d.auto = setTimeout(() => confirm(true), 350);
    }).then(() => {
      d.waiting = false;
      delete root.dataset.waiting;
      const p2 = prompt(), h2 = hint();
      if (p2) p2.hidden = true;
      if (h2) h2.hidden = false;
      if (d.skipped) throw SKIP;
      armWatch();
    });
  }
  function confirm(force = false) {
    if (!d.waiting) return;
    if (!force && performance.now() - d.stopAt < 300) return; // a double-tap or held key can't blow through two stops
    clearTimeout(d.auto);
    d.confirmedAt = performance.now();
    const r = d.resolveStop; d.resolveStop = null; r?.();
  }
  function advance() {
    if (d.skipped) return;
    if (d.waiting) confirm();
    else if (performance.now() - d.confirmedAt > 350) { d.hurry = true; flush(); } // (the 2nd half of a double-tap is not a hurry) // finish what is animating, run to the next stop
  }
  function kill() {
    d.skipped = true;
    flush();
    clearTimeout(d.watchdog); clearTimeout(d.auto);
    const r = d.resolveStop; d.resolveStop = null; r?.();
  }
  const quiet = () => d.hurry || d.skipped;
  const sfx = (name, o) => { if (!quiet()) try { audio?.sfx(name, o); } catch { /* */ } };
  const pulse = (st, c) => { if (!d.skipped) try { bg?.pulse(st, c); } catch { /* */ } };
  function shakeEl(el, strength = 0.5) {
    if (!cfg.shake || cfg.reduced || quiet() || !el) return;
    const amp = 3 + strength * 14;
    const f = [];
    for (let i = 0; i <= 7; i++) {
      const k = 1 - i / 7;
      f.push({ transform: `translate(${((Math.random() * 2 - 1) * amp * k).toFixed(1)}px, ${((Math.random() * 2 - 1) * amp * 0.7 * k).toFixed(1)}px)` });
    }
    f[f.length - 1] = { transform: 'none' };
    anim(el, f, { duration: 240 + strength * 160, easing: 'linear' });
  }
  return { d, sleep, stop, advance, kill, armWatch, quiet, sfx, pulse, shakeEl };
}

// Clicks anywhere / Enter / Space / → advance; SKIP, Esc and S skip. Returns an unbind function.
function bindInput(root, dir, { onSkip, isActive }) {
  const onKey = (e) => {
    if (!isActive()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'ArrowRight') {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) dir.advance();
    } else if (k === 'Escape' || k === 's' || k === 'S') {
      e.preventDefault(); e.stopPropagation();
      onSkip();
    }
  };
  const onClick = (e) => {
    if (!isActive()) return;
    if (e.target.closest('.v-skip')) { e.stopPropagation(); onSkip(); return; }
    dir.advance();
  };
  addEventListener('keydown', onKey, true);
  root.addEventListener('click', onClick);
  return () => { removeEventListener('keydown', onKey, true); root.removeEventListener('click', onClick); };
}

const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

function fault(beat) {
  const f = globalThis.__cinderFault;
  if (f === beat) throw new Error(`forced fault in ${beat}`);
  if (f === `stall-${beat}`) return new Promise(() => {});
  return null;
}

function setStage(stage, dir, html) {
  stage.innerHTML = html;
  if (!dir.quiet()) anim(stage, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
  return stage;
}

function showCaption(cap, hl, dir) {
  cap.innerHTML = `<div class="vc"><div class="vc-cards"></div><div class="vc-text"><div class="hl-tag"><span class="hl-n">${hl.n}</span>${SV.esc(hl.tag)} <small>ROOM ${hl.room}</small></div><div class="hl-text">${SV.esc(hl.text)}</div></div></div>`;
  const cc = cap.querySelector('.vc-cards');
  hl.cards.slice(0, 4).forEach((id, i) => {
    const c = cardOf(id);
    if (!c) return;
    const w = document.createElement('div');
    w.className = 'vc-card';
    w.appendChild(createCard(c, { mini: true }));
    cc.appendChild(w);
    if (!dir.quiet()) anim(w, [{ transform: 'translateY(40px) scale(.3) rotate(-20deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: i * 90, easing: EASE.back, fill: 'backwards' });
  });
  if (!dir.quiet()) anim(cap.querySelector('.vc-text'), [{ transform: 'translateX(-24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE.out });
}

// The descent, card by card, stopping at every highlight (and at the end) until the player confirms.
const CARD_MS = 400;     // per card on the ribbon
const ROOM_MS = 560;     // first card of a new room
export async function playDescent(stage, dir, story, { outHp } = {}) {
  await fault('descent');
  if (!story?.trail?.length) return;
  setStage(stage, dir, `
    <div class="v-desc">
      <div class="v-desc-head">THE DESCENT, RETOLD</div>
      <div class="v-caption"><div class="vc-empty">${SV.esc(story.partial ? 'The record starts partway down\u2026' : 'Room 1. Twenty health. Forty-four cards.')}</div></div>
      <div class="v-hud"><span>ROOM <b class="h-room">${story.trail[0].room}</b></span><span>HEALTH <b class="h-hp">${story.hpStart}</b></span><span>NERVE <b class="h-nerve">\u00d71</b></span></div>
      <div class="v-trail-wrap"></div>
      <div class="v-desc-legend"></div>
    </div>`);
  const t = SV.trailEl(story, { big: true });
  stage.querySelector('.v-trail-wrap').appendChild(t.el);
  stage.querySelector('.v-desc-legend').appendChild(SV.glyphLegendEl());
  const track = t.el.querySelector('.trail-track');
  const scroller = t.el.querySelector('.trail-scroll');
  for (const s of t.steps) s.el.classList.add('pre');
  t.el.classList.add('playing');
  t.layoutHP();
  t.revealTo(-1);
  const pts = t.points();
  const cap = stage.querySelector('.v-caption');
  const hRoom = stage.querySelector('.h-room'), hHp = stage.querySelector('.h-hp'), hNerve = stage.querySelector('.h-nerve');
  const follow = (k) => {
    const vw = scroller.clientWidth;
    const tw = track.scrollWidth;
    const x = Math.max(0, Math.min(tw - vw, (pts[k]?.x ?? 0) - vw / 2));
    track.style.transform = `translateX(${-x}px)`;
  };
  follow(0);
  await dir.sleep(700);
  const n = t.steps.length;
  let lastRoom = null;
  for (let k = 0; k < n; k++) {
    const { el, step } = t.steps[k];
    const newRoom = lastRoom !== null && lastRoom !== step.room;
    lastRoom = step.room;
    el.classList.remove('pre');
    el.classList.add('on');
    el.closest('.trail-room')?.classList.add('on');
    t.revealTo(k);
    follow(k);
    const hpWas = hHp.textContent;
    hRoom.textContent = step.room;
    hHp.textContent = step.hp;
    hNerve.textContent = `\u00d7${step.nerve}`;
    hHp.classList.toggle('low', step.hp <= 5);
    if (String(step.hp) !== hpWas && !dir.quiet()) {
      hHp.classList.remove('dn', 'up'); void hHp.offsetWidth;
      hHp.classList.add(step.hp < Number(hpWas) ? 'dn' : 'up');
    }
    dir.sfx('lootTick', { pitch: Math.round((k / Math.max(1, n - 1)) * 22) - 4, intensity: 0.55 });
    if (step.dmg >= 10) { dir.sfx('hurt', { intensity: 0.35 }); dir.shakeEl(t.el, 0.25); }
    if (story.low && step.i === story.low.i && !dir.quiet()) { dir.pulse(0.6, '#e2334d'); anim(hHp, [{ transform: 'scale(1.8)' }, { transform: 'none' }], { duration: 400, easing: EASE.back }); }
    const hl = step.hl ? story.highlights.find((h) => h.n === step.hl) : null;
    if (hl) {
      dir.d.hurry = false; // the highlight itself always gets its moment
      showCaption(cap, hl, dir);
      el.classList.add('ping');
      dir.sfx('nerveUp', { pitch: hl.n });
      dir.pulse(0.55, '#ffd34a');
      { const { x, y } = center(el); burst(x, y, { count: 22, colors: ['#ffd34a', '#ffffff', '#ffb23f'], speed: 420, gravity: 500, size: 6, life: 0.8 }); }
      await dir.sleep(500);
      await dir.stop(`hl${hl.n}`);
      continue;
    }
    await dir.sleep(newRoom ? ROOM_MS : CARD_MS);
  }
  t.revealTo(Infinity);
  const last = t.steps[n - 1]?.step;
  if (!last?.hl) {
    const out = outHp ?? last?.hp;
    cap.innerHTML = `<div class="vc-sum">${SV.esc(`${story.trail.length} ROOMS RETOLD \u00b7 OUT ON ${out} HEALTH`)}</div>`;
    await dir.stop('end');
  }
}

export function runVictory(root, ctx) {
  const { ev, state, story, escapeNo, stats, newBest, audio, bg } = ctx;
  const stage = root.querySelector('.v-stage');
  const finalEl = root.querySelector('.v-final');
  addChrome(root);
  let done = false, armed = false, tallyHurry = null;
  const dir = createDirector(root, { audio, bg, onStall: () => finish({ count: false }) });
  const { d, sleep, sfx, pulse, shakeEl } = dir;
  const quiet = dir.quiet;

  const unbind = bindInput(root, dir, {
    onSkip: () => { if (!done) { try { audio.sfx('button'); } catch { /* */ } skip(); } },
    isActive: () => !done && ctx.isCurrent(),
  });
  root.addEventListener('click', (e) => {
    if (!done) return;
    if (!e.target.closest('button, a, .trail, .hl')) tallyHurry?.();
  });
  function skip() {
    if (done) return;
    dir.kill();
    finish({ count: false });
  }

  /* --------------------------------------------------------------- beats */
  async function beatEscape() {
    await fault('escape');
    const tbl = document.getElementById('stage');
    try {
      tbl?.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(70vh) rotate(5deg) scale(.9)', opacity: 0 }],
        { duration: T(900), easing: EASE.in, fill: 'forwards' });
    } catch { /* */ }
    try { bg?.setMood('win'); } catch { /* */ }
    pulse(1, '#ffd34a');
    sfx('win');
    const word = 'YOU MADE IT OUT';
    setStage(stage, dir, `
      <div class="v-escape">
        <h1 class="v-title fringe" aria-label="${word}">${[...word].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</h1>
        <div class="v-sub">ESCAPE No. <b>${SV.esc(escapeNo)}</b> · SEED <b>${SV.esc(state.seed)}</b></div>
      </div>`);
    const letters = [...stage.querySelectorAll('.v-title span')];
    const t = stage.querySelector('.v-title');
    letters.forEach((l, i) => {
      const rot = (i % 2 ? 1 : -1) * (8 + (i * 7) % 14);
      anim(l, [
        { transform: `translateY(-140%) scale(2.4) rotate(${rot}deg)`, opacity: 0 },
        { transform: 'translateY(6%) scale(.92) rotate(0deg)', opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ], { duration: 420, delay: i * 55, easing: EASE.out, fill: 'backwards' });
    });
    for (let i = 0; i < letters.length; i++) {
      if (!quiet() && letters[i].textContent.trim()) sfx('flip', { pitch: Math.min(14, i), intensity: 0.5 });
      await sleep(55);
    }
    await sleep(260);
    shakeEl(t, 0.9);
    pulse(1, '#ff7a2f');
    sfx('roomClear');
    if (!quiet()) {
      const { x, y } = center(t);
      burst(x, y, { count: 60, colors: EMBER, speed: 620, gravity: 380, size: 9, life: 1.3, spread: Math.PI * 2 });
      for (let i = 0; i < 5; i++) {
        setTimeout(() => {
          if (d.skipped) return;
          burst(innerWidth * (0.1 + 0.2 * i), innerHeight + 8, { count: 22, colors: EMBER, speed: 760, angle: -Math.PI / 2, spread: 0.7, gravity: 420, drag: 0.9, size: 7, life: 2 });
        }, T(i * 140));
      }
      for (let i = 0; i < 3; i++) setTimeout(() => {
        if (d.skipped) return;
        burst(innerWidth * (0.2 + Math.random() * 0.6), -10, { count: 28, colors: ['#ff7a2f', '#ffb23f', '#ffd34a', '#e2334d', '#6ff0c8'], speed: 260, angle: Math.PI / 2, spread: 1.4, gravity: 420, drag: 0.8, size: 9, life: 2.4, shape: 'confetti' });
      }, T(300 + i * 380));
    }
    await sleep(1300);
    if (!story?.epithet) await dir.stop('escape');
  }

  async function beatEpithet() {
    await fault('epithet');
    if (!story?.epithet) return;
    const wrap = document.createElement('div');
    wrap.className = 'v-who';
    wrap.innerHTML = `<div class="v-pre"></div><div class="v-epithet fringe">${SV.esc(story.epithet.title)}</div><div class="v-reason">${SV.esc(story.epithet.reason)}</div>`;
    stage.querySelector('.v-escape')?.appendChild(wrap);
    const pre = wrap.querySelector('.v-pre');
    const ep = wrap.querySelector('.v-epithet');
    const reason = wrap.querySelector('.v-reason');
    ep.style.opacity = '0'; reason.style.opacity = '0';
    const line = 'THIS TIME, YOU WERE\u2026';
    for (let i = 1; i <= line.length; i++) {
      pre.textContent = line.slice(0, i);
      if (i % 2 === 0) sfx('lootTick', { pitch: -6 + i * 0.4, intensity: 0.4 });
      await sleep(45);
    }
    pre.textContent = line;
    await sleep(800);
    ep.style.opacity = '';
    if (!quiet()) anim(ep, [
      { transform: 'scale(3.2) rotate(-6deg)', opacity: 0 },
      { transform: 'scale(.94) rotate(1deg)', opacity: 1, offset: 0.62 },
      { transform: 'none', opacity: 1 },
    ], { duration: 420, easing: EASE.in });
    await sleep(280);
    sfx('slash'); sfx('punch', { intensity: 1 });
    shakeEl(stage, 1);
    pulse(0.9, '#ffd34a');
    if (!quiet()) {
      const { r } = center(ep);
      burst(r.left + r.width * 0.15, r.top + r.height / 2, { count: 26, colors: ['#ffd34a', '#ffffff', '#ffb23f'], speed: 520, gravity: 600, size: 7, life: 0.9 });
      burst(r.right - r.width * 0.15, r.top + r.height / 2, { count: 26, colors: ['#ffd34a', '#ffffff', '#ffb23f'], speed: 520, gravity: 600, size: 7, life: 0.9 });
    }
    await sleep(700);
    reason.style.opacity = '';
    if (!quiet()) anim(reason, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 360 });
    await sleep(500);
    await dir.stop('who');
  }

  async function beatDescent() {
    await playDescent(stage, dir, story, { outHp: state.hp });
  }

  async function beatCrest() {
    await fault('crest');
    if (!story?.crest) return;
    setStage(stage, dir, `
      <div class="v-forge">
        <div class="v-forge-head">YOUR CREST IS FORGED</div>
        <div class="v-forge-crest"><div class="v-flash"></div></div>
        <div class="v-forge-cap"><span>ESCAPE No. ${SV.esc(escapeNo)}</span> ADDED TO YOUR HALL</div>
        <div class="v-forge-legend"></div>
      </div>`);
    const holder = stage.querySelector('.v-forge-crest');
    const crest = SV.crestEl(story.crest, { layered: true, cls: 'big' });
    holder.prepend(crest);
    const leg = SV.legendEl(story.crest, { short: document.body.classList.contains('portrait') });
    stage.querySelector('.v-forge-legend').appendChild(leg);
    const capEl = stage.querySelector('.v-forge-cap');
    capEl.style.opacity = '0';
    for (const li of leg.children) li.style.opacity = '0';
    const order = ['shield', 'charge', 'pips', 'scars', 'flames', 'drips'];
    const layers = [...crest.querySelectorAll('.crest-layer')].sort((a, b) => order.indexOf(a.dataset.layer) - order.indexOf(b.dataset.layer));
    layers.forEach((l) => { l.style.opacity = '0'; });
    await sleep(400);
    let i = 0;
    for (const l of layers) {
      const ang = (i * 2.4 + 0.7);
      const dx = Math.cos(ang) * 60, dy = Math.sin(ang) * 50;
      l.style.opacity = '';
      const first = l.dataset.layer === 'shield';
      if (!quiet()) anim(l, first
        ? [{ transform: 'scale(.1) rotate(-200deg)', opacity: 0 }, { transform: 'scale(1.08) rotate(6deg)', opacity: 1, offset: 0.75 }, { transform: 'none', opacity: 1 }]
        : [{ transform: `translate(${dx}vw, ${dy}vh) rotate(${(i % 2 ? 1 : -1) * 160}deg) scale(.5)`, opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.8 }, { transform: 'none', opacity: 1 }],
      { duration: first ? 600 : 520, easing: EASE.out, fill: 'backwards' });
      await sleep(first ? 560 : 460);
      sfx('equip', { pitch: i * 2 });
      shakeEl(holder, 0.35);
      if (!quiet()) { const { x, y } = center(holder); burst(x, y, { count: 10, colors: ['#ffd34a', '#ffb23f', '#ffffff'], speed: 300, gravity: 400, size: 5, life: 0.6 }); }
      i++;
    }
    await sleep(240);
    const flash = holder.querySelector('.v-flash');
    if (!quiet()) anim(flash, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    sfx('roomClear'); sfx('nerveUp', { pitch: 7 });
    pulse(1, '#ffffff');
    shakeEl(stage, 0.8);
    if (!quiet()) {
      const { x, y } = center(holder);
      burst(x, y, { count: 70, colors: ['#ffd34a', '#ffb23f', '#ffffff', '#6ff0c8'], speed: 640, gravity: 420, size: 8, life: 1.2 });
    }
    await sleep(320);
    capEl.style.opacity = '';
    if (!quiet()) anim(capEl, [{ transform: 'rotate(-8deg) scale(2.6)', opacity: 0 }, { transform: 'rotate(-3deg) scale(.95)', opacity: 1, offset: 0.7 }, { transform: 'rotate(-3deg)', opacity: 1 }], { duration: 360, easing: EASE.in, fill: 'forwards' });
    await sleep(400);
    sfx('punch', { intensity: 0.6 });
    for (const li of leg.children) li.style.opacity = '';
    for (const li of leg.children) {
      if (!quiet()) anim(li, [{ opacity: 0, transform: 'translateX(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 260, fill: 'backwards' });
      sfx('lootTick', { pitch: 4 + [...leg.children].indexOf(li) * 2, intensity: 0.4 });
      await sleep(160);
    }
    await sleep(300);
    await dir.stop('crest');
  }

  /* ------------------------------------------------------------- final */
  function buildFinal() {
    const st = story;
    const rows = [['LOOT', ev.loot], [`HEALTH BONUS (${state.hp} \u00d7 25)`, ev.bonus], ['FINAL SCORE', ev.finalScore, 'total'], ['CLASSIC TALLY', ev.classicScore]];
    finalEl.innerHTML = `
      <header class="vf-head">
        <h1 class="vf-title fringe">YOU MADE IT OUT</h1>
        ${st?.epithet ? `<div class="v-pre">THIS TIME, YOU WERE\u2026</div><div class="v-epithet fringe">${SV.esc(st.epithet.title)}</div><div class="v-reason">${SV.esc(st.epithet.reason)}</div>` : ''}
      </header>
      <div class="vf-body">
        ${st?.crest ? `<section class="vf-crest panel"><div class="vf-no">ESCAPE No. <b>${SV.esc(escapeNo)}</b></div><div class="vf-crest-row"><div class="vf-crest-pic"></div><div class="vf-legend"></div></div><div class="vf-numbers"></div></section>` : ''}
        ${st?.highlights?.length ? `<section class="vf-hl panel"><h3>HIGHLIGHTS</h3><div class="vf-hl-list"></div></section>` : ''}
        <section class="vf-tally panel">
          <div class="tally">${rows.map(([k, v, cls], i) => `<div class="tally-row ${cls || ''}" data-i="${i}" data-v="${v}"><span>${k}</span><b>0</b></div>`).join('')}</div>
          <div class="vf-seed">SEED <b>${SV.esc(state.seed)}</b> · ROOM ${state.roomNumber} · ${ev.stats.slain} SLAIN</div>
          <div class="vf-tmenu">
            <div class="row"><button class="btn ember" data-act="new">NEW RUN</button><button class="btn" data-act="retry">RETRY SEED</button></div>
            <div class="row"><button class="btn ghost" data-act="hall">HALL OF ESCAPES</button>${st ? '<button class="btn ghost" data-act="copy">COPY STORY</button>' : ''}</div>
          </div>
          <div class="lifetime">BEST <b>${stats.best}</b> · RUNS <b>${stats.runs}</b> · WINS <b>${stats.wins}</b></div>
        </section>
        ${st?.trail?.length ? `<section class="vf-trail panel"><div class="vf-trail-head"><button class="btn ghost vf-watch" data-act="watch">\u25b6 WATCH AGAIN</button>${filmReason(st, { score: ev.finalScore, hp: state.hp }) ? '<button class="btn film-ticket" data-act="film">\u2605 THE TALE</button>' : ''}<h3>THE DESCENT${st.partial ? ` <small class="dim">\u00b7 RECORD BEGINS IN ROOM ${SV.esc(st.trail[0].room)}</small>` : ''}</h3><div class="vf-gl"></div></div><div class="vf-trail-box"></div><div class="trail-info"><span class="dim">Hover or tap any card on the trail to see what happened.</span></div></section>`
          : st ? `<section class="vf-trail panel empty"><h3>THE DESCENT</h3><p class="dim">This run began before the deep kept records. Your next escape will be retold in full.</p></section>` : ''}
      </div>
      <div class="vf-menu">
        <button class="btn big ember" data-act="new">NEW RUN</button>
        <button class="btn big" data-act="retry">RETRY SEED</button>
      </div>
      <div class="vf-small-p">
        <button class="btn ghost" data-act="hall">HALL OF ESCAPES</button>
        ${st ? '<button class="btn ghost" data-act="copy">COPY STORY</button>' : ''}
      </div>
`;
    if (st?.crest) {
      finalEl.querySelector('.vf-crest-pic').appendChild(SV.crestEl(st.crest));
      finalEl.querySelector('.vf-legend').appendChild(SV.legendEl(st.crest, { short: true }));
    }
    if (st?.numbers && st?.crest) finalEl.querySelector('.vf-numbers').appendChild(SV.numbersEl(st));
    let ix = null;
    if (st?.trail?.length) {
      finalEl.querySelector('.vf-gl').appendChild(SV.glyphLegendEl());
      const t = SV.trailEl(st);
      finalEl.querySelector('.vf-trail-box').appendChild(t.el);
      ix = SV.makeInteractive(t, finalEl.querySelector('.trail-info'));
      requestAnimationFrame(() => { try { t.layoutHP(); t.revealTo(Infinity); } catch (e) { console.warn('[cinderdeep] trail layout', e); } });
    }
    if (st?.highlights?.length) {
      const list = SV.highlightsEl(st);
      finalEl.querySelector('.vf-hl-list').appendChild(list);
      list.addEventListener('click', (e) => { const li = e.target.closest('.hl'); if (li && ix) ix.focusStep(Number(li.dataset.i)); });
    }
    finalEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      e.stopPropagation();
      if (!armed) return;
      audio.sfx('button');
      const a = b.dataset.act;
      if (a === 'new') ctx.onNew();
      else if (a === 'retry') ctx.onRetry(state.seed);
      else if (a === 'hall') ctx.onHall();
      else if (a === 'copy') copyStory(b);
      else if (a === 'film') playFilm(st, { no: escapeNo, score: ev.finalScore, hp: state.hp }, { audio }).then(() => { try { b.focus({ preventScroll: true }); } catch { /* */ } });
      else if (a === 'watch') watchAgain(st, { audio, bg }).then(() => { try { b.focus({ preventScroll: true }); } catch { /* */ } });
    });
  }

  function buildFallback() {
    finalEl.innerHTML = `
      <header class="vf-head"><h1 class="vf-title fringe">YOU MADE IT OUT</h1></header>
      <div class="tally panel">${[['LOOT', ev.loot], ['FINAL SCORE', ev.finalScore, 'total'], ['CLASSIC TALLY', ev.classicScore]].map(([k, v, c]) => `<div class="tally-row in ${c || ''}" data-v="${v}"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <div class="vf-menu"><button class="btn big ember" data-act="new">NEW RUN</button><button class="btn big" data-act="retry">RETRY SEED</button></div>`;
    finalEl.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || !armed) return;
      e.stopPropagation();
      if (b.dataset.act === 'new') ctx.onNew(); else ctx.onRetry(state.seed);
    };
  }

  async function copyStory(btn) {
    const text = [`CINDERDEEP \u2014 ESCAPE No. ${escapeNo}`, ...(story?.recap || [])].join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
      } catch { /* */ }
    }
    const old = btn.textContent;
    btn.textContent = ok ? 'COPIED!' : 'COPY FAILED';
    setTimeout(() => { btn.textContent = old; }, 1400);
  }

  async function tally(count) {
    const rowsEls = [...finalEl.querySelectorAll('.vf-tally .tally-row')];
    let hurry = !count;
    tallyHurry = () => { hurry = true; };
    for (const row of rowsEls) {
      if (!ctx.isCurrent()) return;
      row.classList.add('in');
      const v = Number(row.dataset.v);
      const b = row.querySelector('b');
      if (hurry) b.textContent = String(v);
      else {
        await countTo(b, 0, v, {
          duration: Math.min(700, 200 + Math.abs(v) * 2), steps: Math.min(14, Math.max(2, Math.abs(v))),
          onTick: (i) => { if (!hurry) audio.sfx('lootTick', { pitch: Math.min(24, i * 1.7) }); },
        });
        if (hurry) b.textContent = String(v);
      }
      if (row.classList.contains('total')) {
        if (!hurry) anim(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.4) rotate(-4deg)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE.back });
        if (newBest) row.classList.add('best');
        if (!hurry && !cfg.reduced) { const r = b.getBoundingClientRect(); burst(r.left + 20, r.top + 10, { count: 24, colors: ['#ffd34a', '#ffb23f', '#ffffff'], speed: 360, gravity: 500, size: 6, life: 0.8 }); }
      }
      if (!hurry) await new Promise((r) => setTimeout(r, T(120)));
    }
    tallyHurry = null;
  }

  function finish({ count }) {
    if (done) return;
    done = true;
    dir.kill();
    unbind();
    for (const el of root.querySelectorAll('.v-skip, .v-next, .v-hint')) el.remove();
    delete root.dataset.waiting;
    root.classList.add('final');
    root.dataset.beat = 'final';
    try { stage.remove(); } catch { /* */ }
    try { document.getElementById('stage')?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' }); } catch { /* */ }
    try { buildFinal(); } catch (e) { console.warn('[cinderdeep] composed win screen failed, using fallback', e); try { buildFallback(); } catch { /* */ } }
    finalEl.hidden = false;
    anim(finalEl, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE.out });
    setTimeout(() => {
      armed = true;
      root.classList.add('armed');
      if (ctx.isCurrent()) [...finalEl.querySelectorAll('[data-act="new"]')].find((b) => b.offsetParent)?.focus({ preventScroll: true });
    }, 550);
    tally(count && !cfg.reduced).catch(() => {});
  }

  /* ----------------------------------------------------------------- run */
  if (cfg.reduced) {
    try { bg?.setMood('win'); } catch { /* */ }
    try { audio.sfx('win'); } catch { /* */ }
    finish({ count: false });
    return;
  }
  dir.armWatch();
  (async () => {
    const beats = [beatEscape, beatEpithet, beatDescent, beatCrest];
    for (const b of beats) {
      if (d.skipped || !ctx.isCurrent()) return;
      root.dataset.beat = b.name.replace('beat', '').toLowerCase();
      await b();
    }
  })().then(() => { if (ctx.isCurrent()) finish({ count: true }); }, (err) => {
    if (err !== SKIP) console.warn('[cinderdeep] victory sequence recovered:', err && err.message);
    if (ctx.isCurrent()) finish({ count: false });
  });
}

// WATCH AGAIN: replays the descent in a full-screen overlay with the same stop-and-confirm pacing.
// Touches nothing persistent (no Hall entry, no stats). Resolves when closed or finished.
let replaying = null;
export function watchAgain(story, { audio, bg } = {}) {
  if (replaying) return replaying;
  if (!story?.trail?.length) return Promise.resolve();
  replaying = new Promise((resolve) => {
    const root = document.createElement('section');
    root.className = 'screen victory v-replay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'The descent, retold');
    root.innerHTML = '<div class="v-stage" aria-live="polite"></div>';
    addChrome(root, { skipLabel: 'CLOSE \u2715' });
    document.body.appendChild(root);
    const prevFocus = document.activeElement;
    let ended = false;
    const dir = createDirector(root, { audio, bg, onStall: () => end() });
    const unbind = bindInput(root, dir, { onSkip: () => end(), isActive: () => !ended });
    function end() {
      if (ended) return;
      ended = true;
      dir.kill();
      unbind();
      root.remove();
      replaying = null;
      // swallow the second half of a double-tap so it can't hit a button that was under the overlay
      const block = (e) => { e.preventDefault(); e.stopPropagation(); };
      for (const t of ['keydown', 'click', 'pointerdown']) addEventListener(t, block, true);
      setTimeout(() => { for (const t of ['keydown', 'click', 'pointerdown']) removeEventListener(t, block, true); }, 450);
      try { prevFocus?.focus?.({ preventScroll: true }); } catch { /* */ }
      resolve();
    }
    root.dataset.beat = 'replay';
    dir.armWatch();
    const outHp = story.trail.at(-1)?.steps.at(-1)?.hp;
    playDescent(root.querySelector('.v-stage'), dir, story, { outHp }).then(end, (err) => {
      if (err !== SKIP) console.warn('[cinderdeep] replay recovered:', err && err.message);
      end();
    });
  });
  return replaying;
}
