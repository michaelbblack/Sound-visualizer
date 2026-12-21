// The table: reconciles the DOM from engine state and animates engine events.
import * as engine from '../engine.js';
import { createCard, createBack, cardLabel } from './cards.js';
import { flavourName, rankLabel, iconSVG } from './sprites.js';
import { cfg, T, wait, anim, EASE, shake, bumpClass, countTo, rectOf } from './anim.js';
import {
  cloneAt, fly, cardGeom, targetOf, popNumber, lootCalc, slash, impact, ring, flashEl, stamp, banner, clearFx, posTransform,
} from './fx.js';
import { burst } from './particles.js';
import { saveRun } from './store.js';

const $ = (id) => document.getElementById(id);
const CANCEL = Symbol('cancel');
const LOW_HP = 6;

export function createTable({ audio, bg, onEnd, onAfterAction }) {
  const el = {
    slots: [...document.querySelectorAll('#room .slot')],
    room: $('room'), rack: $('rack'), rackSlot: $('rack-slot'), fan: $('slain-fan'), rackTag: $('rack-tag'),
    hero: $('hero'), heart: $('hero-heart'), hpNum: $('hp-num'), hpFill: $('hp-fill'), hpGhost: $('hp-ghost'),
    deck: $('deck-pile'), deckStack: $('deck-stack'), deckCount: $('deck-count'),
    discard: $('discard-pile'), discardStack: $('discard-stack'), discardCount: $('discard-count'),
    flee: $('btn-flee'), fleeWhy: $('flee-why'), roomNum: $('room-num'), cardsLeft: $('cards-left'),
    progFill: $('prog-fill'), loot: $('loot-num'), lootBox: document.querySelector('.loot'),
    nerve: $('nerve'), nerveNum: $('nerve-num'), inspect: $('inspect'), actions: $('actions'),
  };
  el.slots.forEach((s, i) => { s.dataset.rot = document.body.classList.contains('landscape') ? [-3.5, -1.1, 1.1, 3.5][i] : 0; });
  el.heart.innerHTML = iconSVG('heart', {}, 'heart-svg');
  const flames = el.nerve.querySelector('.nerve-flames');
  for (let i = 0; i < 7; i++) {
    const f = document.createElement('i');
    f.style.left = `${8 + i * 13}%`;
    f.style.animationDelay = `${-(i * 0.37) % 1.1}s`;
    f.style.setProperty('--dx', `${(i % 3 - 1) * 6}px`);
    flames.appendChild(f);
  }

  let state = null;
  let selected = null;
  let busy = false;
  let chain = Promise.resolve();
  let run = null;          // current animation run token
  let shown = { hp: null, loot: null, nerve: null, rackKey: '', deckLayers: -1, discardKey: '' };

  /* ============================================================ reconcile */

  function setState(s) { state = s; }

  function reconcile() {
    if (!state) return;
    clearFx();
    // room
    el.slots.forEach((slotEl, i) => {
      const c = state.room[i];
      let cardEl = slotEl.querySelector(':scope > .card');
      if (cardEl && (!c || cardEl.dataset.id !== c.id)) { cardEl.remove(); cardEl = null; }
      if (c && !cardEl) { cardEl = createCard(c, { live: true }); slotEl.appendChild(cardEl); }
      if (cardEl) {
        cardEl.style.transform = ''; cardEl.style.visibility = ''; cardEl.style.opacity = '';
        cardEl.classList.remove('down', 'dragging', 'hover');
        cardEl.classList.toggle('live', !cfg.reduced);
        cardEl.classList.toggle('selected', selected === i);
        cardEl.querySelector('.card-tilt')?.style.removeProperty('--rx');
        cardEl.querySelector('.card-tilt')?.style.removeProperty('--ry');
      }
      slotEl.classList.toggle('empty', !c);
      slotEl.classList.toggle('has-sel', selected === i);
    });
    syncRack(state.weapon, state.slain);
    syncDeck(state.deck.length);
    syncDiscard(state.discard);
    setHP(state.hp, { instant: true });
    setLoot(state.loot);
    setNerve(state.nerve);
    syncMeta();
    if (selected !== null && !state.room[selected]) selected = null;
    if (selected !== null) showActions(); else hideActions();
    updateInspect();
  }

  function syncMeta() {
    const sum = engine.summary(state);
    el.roomNum.textContent = state.roomNumber;
    el.cardsLeft.textContent = sum.cardsLeft;
    el.progFill.style.width = `${(sum.progress * 100).toFixed(1)}%`;
    // flee
    let why = '';
    if (state.status !== 'playing') why = 'RUN OVER';
    else if (!state.deck.length) why = 'DECK EMPTY';
    else if (state.takenThisRoom > 0) why = 'ALREADY TOOK A CARD';
    else if (state.fledLastRoom) why = "CAN'T FLEE TWICE";
    else if (!engine.canFlee(state)) why = 'ROOM NOT FULL';
    el.flee.setAttribute('aria-disabled', why ? 'true' : 'false');
    el.flee.classList.toggle('risky', !why && state.nerve > 1);
    el.fleeWhy.textContent = why || (state.nerve > 1 ? `RESETS NERVE ×${state.nerve}` : '');
    el.flee.setAttribute('aria-label', why ? `Flee unavailable: ${why.toLowerCase()}` : 'Flee the room (F)');
    const low = state.status === 'playing' && state.hp <= LOW_HP;
    el.hero.classList.toggle('beat', low && !cfg.reduced);
    document.body.classList.toggle('low-hp', low);
  }

  function rackTagFor(weapon, slain) {
    if (!weapon) return ['dull', 'BARE HANDS ONLY', 'NO WEAPON'];
    if (!slain.length) return ['fresh', 'FRESH — HITS ANYTHING', 'FRESH'];
    const last = slain[slain.length - 1].rank;
    if (last <= 2) return ['dull', 'SPENT — HITS NOTHING', 'SPENT'];
    return ['limit', `HITS BELOW ${rankLabel(last)}`, `HITS < ${rankLabel(last)}`];
  }

  function syncRack(weapon, slain, { hide = null, force = false } = {}) {
    const key = (weapon ? weapon.id : '-') + ':' + slain.map((c) => c.id).join(',');
    if (key !== shown.rackKey || force) {
      shown.rackKey = key;
      el.rackSlot.innerHTML = '';
      if (weapon) el.rackSlot.appendChild(createCard(weapon, { mini: true }));
      else el.rackSlot.innerHTML = '<div class="rack-empty">BARE<br>HANDS</div>';
      el.fan.innerHTML = '';
      const hcw = el.rackSlot.offsetWidth || 100;
      const avail = Math.max(hcw * 1.2, (el.fan.offsetWidth || hcw * 2.6) - hcw);
      const n = slain.length;
      // Start the fan just under the weapon's right edge so every slain card's
      // corner index stays visible instead of hiding behind the weapon.
      const start = hcw * 0.95;
      const step = n > 1 ? Math.max(hcw * 0.08, Math.min(hcw * 0.3, (avail - start) / (n - 1))) : 0;
      slain.forEach((c, i) => {
        const m = createCard(c, { mini: true });
        m.style.left = `${start + i * step}px`;
        m.style.zIndex = String(i + 1);
        m.style.transform = `rotate(${((i % 3) - 1) * 2.5}deg)`;
        m.style.width = `${hcw}px`;
        el.fan.appendChild(m);
      });
      const [cls, long, short] = rackTagFor(weapon, slain);
      el.rackTag.className = 'rack-tag ' + cls;
      el.rackTag.textContent = document.body.classList.contains('portrait') ? short : long;
      el.rack.setAttribute('aria-label', weapon ? `Weapon rack: ${flavourName(weapon)} ${weapon.rank}, ${long.toLowerCase()}` : 'Weapon rack: no weapon');
    }
    for (const c of el.rack.querySelectorAll('.card')) c.style.visibility = hide && c.dataset.id === hide ? 'hidden' : '';
  }

  function syncDeck(n) {
    el.deckCount.textContent = n;
    const layers = n > 0 ? 1 + Math.min(6, Math.ceil(n / 7)) : 0;
    if (layers === shown.deckLayers) return;
    shown.deckLayers = layers;
    el.deckStack.innerHTML = layers ? '' : '<div class="pile-empty"></div>';
    for (let i = 0; i < layers; i++) {
      const b = createBack();
      const off = (layers - 1 - i);
      b.style.transform = `translate(${off * -1.2}px, ${off * 2}px)`;
      el.deckStack.appendChild(b);
    }
    el.deck.setAttribute('aria-label', `Deck: ${n} cards`);
  }

  function hashRot(id) { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((h % 9) + 9) % 9 - 4; }

  function syncDiscard(list, { hide = null } = {}) {
    el.discardCount.textContent = list.length;
    const top = list.slice(-3);
    const key = top.map((c) => c.id).join(',') + '|' + (hide || '');
    if (key === shown.discardKey) return;
    shown.discardKey = key;
    el.discardStack.innerHTML = top.length ? '' : '<div class="pile-empty"></div>';
    top.forEach((c) => {
      const m = createCard(c, { mini: true });
      m.style.transform = `rotate(${hashRot(c.id) * 1.6}deg)`;
      if (c.id === hide) m.style.visibility = 'hidden';
      el.discardStack.appendChild(m);
    });
  }

  function setHP(hp, { instant = false } = {}) {
    const prev = shown.hp;
    shown.hp = hp;
    el.hpNum.textContent = hp;
    const k = Math.max(0, Math.min(1, hp / 20));
    el.hero.setAttribute('aria-label', `Health ${hp} of 20`);
    if (instant || prev === null) {
      el.hpFill.style.transform = `scaleX(${k})`;
      if (prev === null || hp >= prev) el.hpGhost.style.transform = `scaleX(${k})`;
      else el.hpGhost.style.transform = `scaleX(${k})`;
      el.hpFill.classList.remove('heal');
      return;
    }
    if (hp < prev) {
      el.hpFill.classList.remove('heal');
      el.hpFill.style.transform = `scaleX(${k})`;
      el.hpGhost.style.transform = `scaleX(${k})`; // CSS transition delay makes it trail
      bumpClass(el.hpNum, 'hp-hit');
    } else if (hp > prev) {
      el.hpGhost.style.transition = 'none';
      el.hpGhost.style.transform = `scaleX(${k})`;
      void el.hpGhost.offsetWidth;
      el.hpGhost.style.transition = '';
      el.hpFill.classList.add('heal');
      el.hpFill.style.transform = `scaleX(${k})`;
      setTimeout(() => el.hpFill.classList.remove('heal'), T(600));
      bumpClass(el.hpNum, 'hp-heal');
    }
  }

  function setLoot(v) { shown.loot = v; el.loot.textContent = v; }

  function setNerve(n) {
    shown.nerve = n;
    el.nerveNum.textContent = `×${n}`;
    el.nerve.classList.toggle('n1', n <= 1);
    el.nerve.classList.toggle('hot', n >= 5 && !cfg.reduced);
    el.nerve.setAttribute('aria-label', `Nerve multiplier ${n}`);
  }

  /* ============================================================ actions */

  function legalFor(slot) { return engine.getActions(state).filter((a) => a.slot === slot); }

  function optionsFor(slot) {
    const card = state?.room[slot];
    if (!card || state.status !== 'playing') return [];
    const legal = legalFor(slot);
    const opts = [];
    const mk = (a, label, key, cls) => {
      const d = engine.describe(state, a);
      return { action: a, label, key, cls, d, lethal: d.lethal };
    };
    if (card.type === 'weapon') {
      const o = mk(legal[0], 'EQUIP', 'E', 'gold');
      if (o.d.dropsWeapon) o.note = `drops ${state.weapon.rank}${state.slain.length ? ` + ${state.slain.length} slain` : ''}`;
      opts.push(o);
    } else if (card.type === 'potion') {
      const a = legal[0];
      const d = engine.describe(state, a);
      opts.push({ action: a, d, key: 'E', cls: d.wasted ? 'ghost' : 'mint', label: d.wasted ? 'DRINK — WASTED' : `DRINK +${d.hpDelta}` });
    } else {
      const wa = legal.find((a) => a.mode === 'weapon');
      if (wa) {
        const o = mk(wa, `WEAPON −${-engine.describe(state, wa).hpDelta}`, 'W', 'teal');
        opts.push(o);
      } else if (state.weapon) {
        const last = state.slain[state.slain.length - 1];
        opts.push({ disabled: true, label: `WEAPON ✕ ${last ? `NEEDS < ${rankLabel(last.rank)}` : ''}`, key: 'W', cls: 'ghost' });
      }
      const ba = legal.find((a) => a.mode === 'barehanded');
      if (ba) opts.push(mk(ba, `BARE HANDS −${-engine.describe(state, ba).hpDelta}`, 'B', 'blood'));
    }
    return opts;
  }

  function primaryFor(slot) {
    const card = state?.room[slot];
    if (!card) return null;
    const opts = optionsFor(slot).filter((o) => !o.disabled);
    if (card.type !== 'monster') return opts[0] && !opts[0].lethal ? opts[0].action : null;
    const w = opts.find((o) => o.action.mode === 'weapon');
    if (w) return w.lethal ? null : w.action;
    // no legal weapon hit: bare hands only if it is the sole option and not lethal
    const b = opts.find((o) => o.action.mode === 'barehanded');
    return b && !b.lethal && opts.length === 1 ? b.action : null;
  }

  function showActions() {
    const slot = selected;
    const opts = optionsFor(slot);
    const box = el.actions;
    box.innerHTML = '';
    for (const o of opts) {
      const b = document.createElement('button');
      b.className = `btn ${o.cls || ''}${o.lethal ? ' lethal' : ''}`;
      if (o.disabled) { b.setAttribute('aria-disabled', 'true'); b.disabled = false; }
      let html = o.label;
      if (o.lethal) html += ' · DEATH';
      else if (o.d && o.d.lootGain) html += ` <small style="color:var(--gold);font-size:.7em">+${o.d.lootGain}</small>`;
      if (o.note) html += ` <small style="font-size:.62em;opacity:.8">(${o.note})</small>`;
      html += `<span class="key">${o.key}</span>`;
      b.innerHTML = html;
      b.setAttribute('aria-label', `${o.label}${o.lethal ? ' — this will kill you' : ''} (${o.key})`);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (o.disabled) { audio.sfx('error'); wobble(b); return; }
        audio.sfx('button');
        request(o.action).catch(() => {});
      });
      box.appendChild(b);
    }
    box.classList.toggle('portrait', document.body.classList.contains('portrait'));
    box.classList.add('show');
    positionActions();
  }

  function positionActions() {
    if (selected === null || !el.actions.classList.contains('show')) return;
    const slotEl = el.slots[selected];
    const r = slotEl.getBoundingClientRect();
    const box = el.actions;
    const bw = box.offsetWidth, bh = box.offsetHeight;
    let x = r.left + r.width / 2 - bw / 2;
    x = Math.max(8, Math.min(innerWidth - bw - 8, x));
    let y = document.body.classList.contains('portrait') ? r.bottom - bh - r.height * 0.04 : r.bottom + Math.min(18, r.height * 0.08);
    if (y + bh > innerHeight - 8) y = innerHeight - bh - 8;
    box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function hideActions() { el.actions.classList.remove('show'); el.actions.innerHTML = ''; }

  function select(slot, { sound = true } = {}) {
    if (busy || !state || state.status !== 'playing' || !state.room[slot]) return;
    if (selected === slot) return;
    selected = slot;
    if (sound) audio.sfx('select', { pitch: slot });
    el.slots.forEach((s, i) => {
      s.classList.toggle('has-sel', i === slot);
      s.querySelector('.card')?.classList.toggle('selected', i === slot);
    });
    showActions();
    updateInspect();
  }

  function deselect({ sound = true } = {}) {
    if (selected === null) return;
    selected = null;
    if (sound) audio.sfx('deselect');
    el.slots.forEach((s) => { s.classList.remove('has-sel'); s.querySelector('.card')?.classList.remove('selected'); });
    hideActions();
    updateInspect();
  }

  function tapSlot(slot) {
    if (busy || !state || !state.room[slot]) return;
    if (selected !== slot) { select(slot); return; }
    const p = primaryFor(slot);
    if (p) request(p).catch(() => {});
    else { audio.sfx('error'); for (const b of el.actions.querySelectorAll('.btn')) wobble(b); }
  }

  function wobble(target) {
    anim(target, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-7px) rotate(-2deg)' }, { transform: 'translateX(6px) rotate(2deg)' },
      { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' },
    ], { duration: 280, easing: 'linear', composite: 'add' });
  }

  /* ============================================================ inspect */

  let hoverSlot = null;
  function inspectSlot(slot) { hoverSlot = slot; updateInspect(); }

  function updateInspect() {
    if (!state) return;
    const slot = hoverSlot ?? selected;
    const card = slot !== null && slot !== undefined ? state.room[slot] : null;
    let html;
    if (card) {
      const cls = { monster: 'k-mon', weapon: 'k-wpn', potion: 'k-pot' }[card.type];
      let hint = '';
      if (state.status === 'playing') {
        if (card.type === 'monster') {
          // On a phone the line is too narrow for the costs; the action buttons show them anyway.
          const o = document.body.classList.contains('portrait') ? [] : optionsFor(slot).filter((x) => !x.disabled).map((x) => x.label.replace('BARE HANDS', 'BARE'));
          hint = o.join(' / ');
        } else if (card.type === 'weapon') hint = state.weapon ? `REPLACES YOUR ${state.weapon.rank}` : 'EQUIP TO FIGHT';
        else hint = state.potionUsedThisRoom ? 'WASTED — ONE POTION PER ROOM' : `HEALS UP TO ${card.rank}`;
      }
      html = `<span class="${cls}">${flavourName(card).toUpperCase()}</span>&nbsp;·&nbsp;${card.type.toUpperCase()} ${card.rank}${hint ? `&nbsp;·&nbsp;<em>${hint}</em>` : ''}`;
    } else if (state.status === 'playing') {
      const n = state.room.filter(Boolean).length;
      if (n === 4 && state.takenThisRoom === 0 && engine.canFlee(state)) html = 'TAKE 3 OF 4 CARDS TO GO DEEPER — <em>OR FLEE</em>';
      else if (state.deck.length) html = `TAKE <em>${n - 1}</em> MORE TO GO DEEPER`;
      else html = `LAST ROOM — TAKE <em>ALL ${n}</em> TO ESCAPE`;
    } else html = '';
    el.inspect.innerHTML = html ? `<span>${html}</span>` : '';
  }

  /* ============================================================ mood */

  function updateMood() {
    if (!state) return;
    const danger = Math.max(0, Math.min(1, (10 - state.hp) / 9));
    const intensity = Math.min(1, (state.nerve - 1) / 8);
    audio.setMood({ danger: state.status === 'playing' ? danger : 0, intensity });
    let mood = 'calm';
    if (state.status === 'won') mood = 'win';
    else if (state.status === 'lost') mood = 'lose';
    else if (state.hp <= LOW_HP) mood = 'danger';
    bg?.setMood(mood);
    moodDanger = state.status === 'playing' ? danger : 0;
  }
  let moodDanger = 0;

  /* ============================================================ request */

  function request(action) {
    const p = chain.then(() => perform(action));
    chain = p.catch(() => {});
    return p;
  }

  async function perform(action) {
    if (!state || state.status !== 'playing') throw new Error('No run in progress');
    let res;
    try {
      res = engine.act(state, action);
    } catch (err) {
      audio.sfx('error');
      throw err;
    }
    const prev = state;
    state = res.state;
    saveRun(state);
    return runEvents(prev, res);
  }

  // Start a fresh run: show an empty table, then animate the opening deal.
  async function beginRun(res) {
    const dealt = res.events.find((e) => e.type === 'deal');
    const prev = structuredClone(res.state);
    prev.room = [null, null, null, null];
    prev.deck = [...(dealt ? dealt.cards.map((c) => c.card) : []), ...res.state.deck];
    chain = chain.then(async () => {
      state = prev;
      selected = null;
      resetShownState();
      reconcile();
      state = res.state;
      saveRun(state);
      updateMood();
      await runEvents(prev, res);
    }).catch(() => {});
    return chain;
  }

  function resetShownState() { shown = { hp: null, loot: null, nerve: null, rackKey: '', deckLayers: -1, discardKey: '' }; }

  async function runEvents(prev, res) {
    const wasSel = selected;
    selected = null;
    hideActions();
    hoverSlot = null;
    busy = true;
    document.body.classList.add('busy');
    const token = { dead: false };
    run = token;
    const limit = Math.max(1500, 3500 + res.events.length * 900) * Math.max(0.25, cfg.speed);
    let timer;
    try {
      await Promise.race([
        playEvents(res.events, prev, token, wasSel),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('animation watchdog timeout')), limit); }),
      ]);
    } catch (err) {
      if (err !== CANCEL) console.warn('[cinderdeep] animation skipped:', err && err.message);
    } finally {
      clearTimeout(timer);
      token.dead = true;
      busy = false;
      document.body.classList.remove('busy');
      try { reconcile(); } catch (e) { console.warn('[cinderdeep] reconcile failed', e); }
      updateMood();
    }
    const end = res.events.find((e) => e.type === 'end');
    onAfterAction?.(state, res.events);
    if (end) await onEnd?.(end, state);
    return state;
  }

  /* ============================================================ events */

  async function playEvents(events, prev, token, wasSel) {
    const ck = () => { if (token.dead) throw CANCEL; };
    const ctx = {
      weapon: prev.weapon, slain: [...prev.slain], discard: [...prev.discard], deck: prev.deck.length,
      pos: null, pending: [], loot: prev.loot,
    };
    const tl = (window.__cinderTiming = []);
    let tPrev = performance.now();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      ck();
      if (i) { const t = performance.now(); tl.push(events[i - 1].type + ':' + Math.round(t - tPrev)); tPrev = t; }
      switch (ev.type) {
        case 'deal': await evDeal(ev, ctx, ck); break;
        case 'fight': await evFight(ev, ctx, ck); break;
        case 'loot': await evLoot(ev, ctx, ck); break;
        case 'drink': await evDrink(ev, ctx, ck); break;
        case 'equip': await evEquip(ev, ctx, ck); break;
        case 'flee': await evFlee(ev, ctx, ck); break;
        case 'roomCleared': {
          const nv = events.slice(i).find((e) => e.type === 'nerve');
          audio.sfx('roomClear');
          banner(`ROOM ${ev.roomNumber} CLEARED · NERVE <em>×${nv ? nv.to : state.nerve}</em>`);
          bg?.pulse(0.6, '#ffb23f');
          await wait(60);
          break;
        }
        case 'nerve': await evNerve(ev, ctx, ck); break;
        case 'end': await evEnd(ev, ctx, ck); break;
        default: break;
      }
    }
    { const t = performance.now(); tl.push(events[events.length - 1].type + ':' + Math.round(t - tPrev)); tPrev = t; }
    await Promise.all(ctx.pending);
    tl.push('pending:' + Math.round(performance.now() - tPrev));
  }

  function slotCardEl(slot) { return el.slots[slot].querySelector(':scope > .card'); }

  // Lift an on-table card into an fx-layer clone at the same pose.
  function liftCard(slot, card) {
    const real = slotCardEl(slot);
    let g;
    if (real) { g = cardGeom(real); real.remove(); }
    else {
      const r = el.slots[slot].getBoundingClientRect();
      g = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.slots[slot].offsetWidth, scale: 1, rot: Number(el.slots[slot].dataset.rot || 0) };
    }
    const c = cloneAt(card, g.cx, g.cy, g.w, { rot: g.rot, scale: g.scale });
    return { c, g };
  }

  async function evDeal(ev, ctx, ck) {
    const deckR = rectOf(el.deck);
    let n = ev.deckCount + ev.cards.length;
    syncDeck(n);
    const jobs = ev.cards.map(({ slot, card }, i) => (async () => {
      await wait(i * 55);
      ck();
      const slotEl = el.slots[slot];
      slotEl.querySelector(':scope > .card')?.remove();
      const real = createCard(card, { live: true });
      real.classList.toggle('live', !cfg.reduced);
      real.style.visibility = 'hidden';
      slotEl.appendChild(real);
      slotEl.classList.remove('empty');
      const g = cardGeom(real);
      const c = cloneAt(card, deckR.cx, deckR.cy, g.w, { down: true, rot: -10, scale: deckR.w / g.w });
      audio.sfx('deal', { pitch: i * 2, pan: (slot - 1.5) * 0.3 });
      syncDeck(--n);
      await fly(c, { cx: g.cx, cy: g.cy, rot: g.rot, scale: 1 }, { duration: 220, arc: -50, spin: 6, easing: EASE.out });
      ck();
      c.classList.remove('down');
      audio.sfx('flip', { pitch: i, delay: 0 });
      await anim(c, [
        { transform: posTransform(c, g.cx, g.cy, g.rot, 1, 'scale(1.16, .84)') },
        { transform: posTransform(c, g.cx, g.cy, g.rot, 1, 'scale(.92, 1.1)'), offset: 0.45 },
        { transform: posTransform(c, g.cx, g.cy, g.rot, 1) },
      ], { duration: 170, easing: EASE.out });
      ck();
      real.style.visibility = '';
      c.remove();
    })());
    await Promise.all(jobs);
    syncDeck(ev.deckCount);
    ctx.deck = ev.deckCount;
  }

  async function evFight(ev, ctx, ck) {
    const { c, g } = liftCard(ev.slot, ev.card);
    const h = g.w * 1.4;
    ctx.pos = { x: g.cx, y: g.cy - h * 0.15 };
    const dmg = ev.damage;
    const k = Math.min(1, dmg / 14);
    const heroR = rectOf(el.hero);
    if (ev.mode === 'weapon') {
      // weapon lunges from the rack
      const wEl = el.rackSlot.querySelector('.card');
      if (wEl) anim(wEl, [{ transform: 'none' }, { transform: 'translateY(-18%) rotate(-14deg) scale(1.08)' }, { transform: 'none' }], { duration: 260, easing: EASE.back });
      audio.sfx('slash', { intensity: 0.4 + k * 0.6 });
      slash(g.cx, g.cy, g.w, h);
      await wait(70);
      ck();
      flashEl(c);
      burst(g.cx, g.cy, { count: 10, colors: ['#ffffff', '#dfe6f2', '#ffd34a'], speed: 380, gravity: 300, size: 5, life: 0.4, shape: 'spark' });
      anim(c, [0, 1, 2, 3, 4, 5].map((i) => ({ transform: posTransform(c, g.cx + (i % 2 ? 1 : -1) * (6 - i) * 1.4, g.cy, g.rot + (i % 2 ? 2 : -2), g.scale) })), { duration: 220, easing: 'linear' });
    } else {
      audio.sfx('punch', { intensity: 0.4 + k * 0.6 });
      impact(g.cx, g.cy, '#fff', 0.8 + k * 0.7);
      ring(g.cx, g.cy, '#ffffff', 1);
      flashEl(c);
      anim(c, [
        { transform: posTransform(c, g.cx, g.cy, g.rot, g.scale) },
        { transform: posTransform(c, g.cx, g.cy - 6, g.rot - 6, g.scale * 0.86) },
        { transform: posTransform(c, g.cx, g.cy, g.rot + 3, g.scale * 1.06) },
        { transform: posTransform(c, g.cx, g.cy, g.rot, g.scale) },
      ], { duration: 260, easing: EASE.out });
      await wait(60);
      ck();
    }
    if (dmg > 0) {
      popNumber(g.cx, g.cy - h * 0.1, `−${dmg}`, 'dmg', { rise: 60 + k * 40 });
      shake(0.25 + k);
      audio.sfx('hurt', { intensity: k, delay: 0.03 });
      bg?.pulse(0.4 + k * 0.8, '#e2334d');
      setHP(ev.hp);
      flashEl(el.hero) ;
      anim(el.heart, [{ transform: 'scale(1)' }, { transform: 'scale(.78) rotate(-8deg)' }, { transform: 'scale(1)' }], { duration: 240, easing: EASE.back });
      burst(heroR.x + heroR.w * 0.2, heroR.cy, { count: 6 + Math.round(k * 14), colors: ['#e2334d', '#9c1834', '#ff9aae'], speed: 260, gravity: 700, size: 6, life: 0.7 });
    } else {
      popNumber(g.cx, g.cy - h * 0.1, 'CLEAN!', 'zero', { rise: 50 });
      ring(g.cx, g.cy, '#6ff0c8', 0.9);
      bg?.pulse(0.25, '#6ff0c8');
      setHP(ev.hp);
    }
    await wait(dmg > 0 ? 110 : 70);
    ck();
    // tuck away
    if (ev.hp <= 0) {
      ctx.pending.push((async () => {
        await anim(c, [{ transform: posTransform(c, g.cx, g.cy, g.rot, g.scale) }, { transform: posTransform(c, g.cx, g.cy - 10, g.rot, g.scale * 1.25) }], { duration: 380, easing: EASE.out, fill: 'forwards' });
      })());
      return;
    }
    if (ev.mode === 'weapon') {
      ctx.slain = [...ctx.slain, ev.card];
      syncRack(ctx.weapon, ctx.slain, { hide: ev.card.id });
      const dst = el.fan.querySelector(`.card[data-id="${ev.card.id}"]`);
      const t = dst ? targetOf(dst, g.w) : targetOf(el.rack, g.w);
      ctx.pending.push((async () => {
        await fly(c, { cx: t.cx, cy: t.cy, rot: 0, scale: t.scale }, { duration: 300, arc: -40, spin: -4 });
        if (token_ok(ck)) { if (dst) dst.style.visibility = ''; c.remove(); audio.sfx('slide', { pitch: -3 }); }
      })());
    } else {
      ctx.discard = [...ctx.discard, ev.card];
      const t = targetOf(el.discard, g.w);
      ctx.pending.push((async () => {
        await fly(c, { cx: t.cx, cy: t.cy, rot: hashRot(ev.card.id) * 1.6, scale: t.scale }, { duration: 320, arc: -70, spin: 10 });
        if (token_ok(ck)) { syncDiscard(ctx.discard); c.remove(); }
      })());
    }
  }

  function token_ok(ck) { try { ck(); return true; } catch { return false; } }

  async function evLoot(ev, ctx, ck) {
    const pos = ctx.pos || { x: innerWidth / 2, y: innerHeight / 2 };
    const box = lootCalc(pos.x, pos.y - 20, ev.base, ev.nerve, ev.gain);
    const [b, m] = box.children;
    anim(b, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.4)', opacity: 1, offset: 0.5 }, { transform: 'scale(1)', opacity: 1 }], { duration: 180, easing: EASE.back });
    m.style.opacity = '0';
    await wait(90);
    ck();
    m.style.opacity = '';
    audio.sfx('nerveUp', { pitch: Math.min(12, ev.nerve - 1), intensity: 0.3 });
    await anim(m, [{ transform: 'scale(3) rotate(-20deg)', opacity: 0 }, { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-3deg)', opacity: 1 }], { duration: 130, easing: EASE.out });
    ck();
    // the product flies to the counter while the next events play
    const from = shown.loot ?? ctx.loot;
    shown.loot = ev.loot;
    ctx.pending.push((async () => {
      box.innerHTML = `<span class="pop-num gold">+${ev.gain}</span>`;
      await anim(box, [{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-50%) scale(1.3)' }], { duration: 60, fill: 'forwards' });
      const lr = rectOf(el.loot);
      const dx = lr.cx - pos.x, dy = lr.cy - (pos.y - 20);
      const counting = wait(110).then(() => token_ok(ck) && countTo(el.loot, from, ev.loot, {
        duration: Math.min(220, 80 + (ev.loot - from) * 3),
        steps: Math.min(9, Math.max(3, Math.ceil(ev.gain / 4))),
        onTick: (i) => { if (token_ok(ck)) { audio.sfx('lootTick', { pitch: Math.min(24, i * 2) }); bumpClass(el.lootBox, 'bump'); } },
      }));
      await anim(box, [
        { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - 40}px)) scale(1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.4)`, opacity: 0.6 },
      ], { duration: 200, easing: EASE.in, fill: 'forwards' });
      box.remove();
      if (!token_ok(ck)) return;
      bg?.pulse(0.35, '#ffd34a');
      burst(lr.cx, lr.cy, { count: 12, colors: ['#ffd34a', '#ffb23f', '#ffffff'], speed: 300, gravity: 500, size: 5, life: 0.6 });
      await counting;
    })());
  }

  async function evDrink(ev, ctx, ck) {
    const { c, g } = liftCard(ev.slot, ev.card);
    const heroR = rectOf(el.hero);
    const heartR = rectOf(el.heart);
    if (ev.wasted) {
      audio.sfx('wasted');
      c.style.filter = 'grayscale(1) brightness(.8)';
      popNumber(g.cx, g.cy - g.w * 0.3, 'WASTED', 'wasted', { rise: 40 });
      burst(g.cx, g.cy, { count: 14, colors: ['#9a8fa8', '#6b6178', '#cfc6db'], speed: 120, gravity: -120, size: 5, life: 0.8, shape: 'bubble', jitter: g.w * 0.3 });
      await anim(c, [
        { transform: posTransform(c, g.cx, g.cy, g.rot, g.scale), opacity: 1 },
        { transform: posTransform(c, g.cx - 4, g.cy, g.rot - 3, g.scale * 0.95), opacity: 1, offset: 0.2 },
        { transform: posTransform(c, g.cx + 4, g.cy, g.rot + 3, g.scale * 0.9), opacity: 0.9, offset: 0.4 },
        { transform: posTransform(c, g.cx, g.cy + 20, g.rot, g.scale * 0.5), opacity: 0 },
      ], { duration: 420, easing: 'linear', fill: 'forwards' });
    } else {
      audio.sfx('drink');
      burst(g.cx, g.cy, {
        count: 26, colors: ['#ff9aae', '#e2334d', '#6ff0c8', '#ffffff'], speed: 140, gravity: -60, drag: 1, size: 7, life: 0.9,
        shape: 'bubble', jitter: g.w * 0.35, jitterY: g.w * 0.5, tx: heartR.cx, ty: heartR.cy, home: 1.2,
      });
      await anim(c, [
        { transform: posTransform(c, g.cx, g.cy, g.rot, g.scale), opacity: 1, filter: 'brightness(1)' },
        { transform: posTransform(c, g.cx, g.cy - 8, g.rot, g.scale * 1.08), opacity: 1, filter: 'brightness(1.6)', offset: 0.35 },
        { transform: posTransform(c, g.cx, g.cy - 30, g.rot, g.scale * 0.7), opacity: 0, filter: 'brightness(2)' },
      ], { duration: 360, easing: EASE.out, fill: 'forwards' });
      ck();
      await wait(120);
      ck();
      setHP(ev.hp);
      ring(heartR.cx, heartR.cy, '#6ff0c8', 1.1);
      anim(el.heart, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE.back });
      popNumber(heroR.cx, heroR.y, `+${ev.healed}`, 'heal', { rise: 50 });
      bg?.pulse(0.35, '#6ff0c8');
    }
    c.remove();
    ctx.discard = [...ctx.discard, ev.card];
    syncDiscard(ctx.discard);
  }

  async function evEquip(ev, ctx, ck) {
    const { c, g } = liftCard(ev.slot, ev.card);
    // old weapon + stack flung to the discard
    if (ev.dropped.weapon) {
      const dR = rectOf(el.discard);
      const olds = [...el.rack.querySelectorAll('.card')];
      const flings = olds.map((o, i) => {
        const og = o.getBoundingClientRect();
        const id = o.dataset.id;
        const card = [ev.dropped.weapon, ...ev.dropped.slain].find((x) => x.id === id);
        if (!card) return Promise.resolve();
        const cl = cloneAt(card, og.left + og.width / 2, og.top + og.height / 2, o.offsetWidth, {});
        o.style.visibility = 'hidden';
        return fly(cl, { cx: dR.cx, cy: dR.cy, rot: 0, scale: dR.w / o.offsetWidth }, { duration: 300, arc: -90, spin: 120 + i * 30, delay: i * 35 }).then(() => cl.remove());
      });
      audio.sfx('slide');
      ctx.weapon = null; ctx.slain = [];
      ctx.discard = [...ctx.discard, ev.dropped.weapon, ...ev.dropped.slain];
      const disc = [...ctx.discard];
      ctx.pending.push(Promise.all(flings).then(() => {
        if (!token_ok(ck)) return;
        syncDiscard(disc);
        burst(dR.cx, dR.cy, { count: 8, colors: ['#9a8fa8', '#dfe6f2'], speed: 200, gravity: 600, size: 5, life: 0.5 });
      }));
      await wait(110);
      ck();
    }
    ctx.weapon = ev.card; ctx.slain = [];
    syncRack(ev.card, [], { hide: ev.card.id });
    const dst = el.rackSlot.querySelector('.card');
    const t = targetOf(dst || el.rackSlot, g.w);
    await fly(c, { cx: t.cx, cy: t.cy, rot: 0, scale: t.scale }, { duration: 280, arc: -60, spin: -180, easing: EASE.inOut });
    ck();
    audio.sfx('equip');
    if (dst) dst.style.visibility = '';
    c.remove();
    bumpClass(el.rack, 'rack-clang');
    burst(t.cx, t.cy - 10, { count: 22, colors: ['#ffffff', '#ffd34a', '#ffb23f'], speed: 420, gravity: 900, size: 4, life: 0.5, shape: 'spark' });
    ring(t.cx, t.cy, '#ffd34a', 1);
    bg?.pulse(0.3, '#ffd34a');
    await wait(60);
  }

  async function evFlee(ev, ctx, ck) {
    audio.sfx('flee');
    const dR = rectOf(el.deck);
    const lifted = ev.cards.map(({ slot, card }) => ({ ...liftCard(slot, card), slot }));
    for (const { c } of lifted) c.classList.add('down');
    await wait(100);
    ck();
    let n = ctx.deck;
    await Promise.all(lifted.map(({ c }, i) => fly(c, { cx: dR.cx, cy: dR.cy, rot: 8, scale: dR.w / c._w }, { duration: 240, arc: 40, spin: -12, delay: i * 40, easing: EASE.in })
      .then(() => { c.remove(); syncDeck(++n); })));
    ck();
    ctx.deck = n;
    audio.sfx('shuffle');
    anim(el.deck, [{ transform: 'none' }, { transform: 'rotate(-6deg) scale(1.08)' }, { transform: 'rotate(4deg)' }, { transform: 'none' }], { duration: 260 });
    await wait(40);
  }

  async function evNerve(ev, ctx, ck) {
    const r = rectOf(el.nerve);
    if (ev.to > ev.from) {
      setNerve(ev.to);
      bumpClass(el.nerve, 'thump');
      audio.sfx('nerveUp', { pitch: Math.min(14, ev.to * 1.5) });
      burst(r.cx, r.cy, { count: 10 + Math.min(20, ev.to * 2), colors: ['#ff7a2f', '#ffb23f', '#ffd34a'], speed: 280, gravity: 300, size: 5, life: 0.6 });
    } else {
      setNerve(ev.to);
      bumpClass(el.nerve, 'crack');
      audio.sfx('nerveLost');
      burst(r.cx, r.cy, { count: 14, colors: ['#9a8fa8', '#5b3a78', '#140b1f'], speed: 220, gravity: 800, size: 6, life: 0.6 });
      const rr = rectOf(el.room);
      await stampAwait('NERVE LOST', rr.cx, rr.cy, '#e2334d', ck);
    }
  }

  async function stampAwait(text, x, y, color, ck) {
    const p = stamp(text, x, y, color);
    shake(0.35);
    await wait(260);
    ck();
  }

  async function evEnd(ev, ctx, ck) {
    if (ev.result === 'lost') {
      bg?.setMood('lose');
      shake(1.2);
      bg?.pulse(1.2, '#e2334d');
    } else {
      bg?.setMood('win');
      bg?.pulse(1, '#ffd34a');
    }
    await wait(250);
  }

  /* ============================================================ drag API */

  function dropOptions(slot) {
    // what each drop target would do with this card
    const card = state?.room[slot];
    const out = { rack: null, hero: null };
    if (!card || state.status !== 'playing') return out;
    for (const o of optionsFor(slot)) {
      if (o.disabled) continue;
      const m = o.action.mode;
      if (m === 'equip' || m === 'weapon') out.rack = o;
      if (m === 'drink' || m === 'barehanded') out.hero = o;
    }
    return out;
  }

  return {
    setState, reconcile, request, select, deselect, tapSlot, inspectSlot, updateMood, positionActions, dropOptions,
    primaryFor, optionsFor, wobble,
    get state() { return state; },
    get busy() { return busy; },
    get selected() { return selected; },
    get danger() { return moodDanger; },
    els: el,
    beginRun,
    load(s) { state = s; selected = null; hoverSlot = null; resetShownState(); reconcile(); updateMood(); },
    clear() { if (run) run.dead = true; state = null; selected = null; hideActions(); },
    refreshLayout() { shown.rackKey = ''; if (state && !busy) reconcile(); positionActions(); },
  };
}
