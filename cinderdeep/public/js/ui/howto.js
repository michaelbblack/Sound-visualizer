// How to Play: a short, hands-on walkthrough. Five live beats on throwaway engine
// states (never the real run, save, stats or settings), then a compact rules reference.
import * as engine from '../engine.js';
import { createCard } from './cards.js';
import { iconSVG, rankLabel } from './sprites.js';
import { anim, wait, cfg, T, EASE } from './anim.js';

const TYPE = { C: 'monster', S: 'monster', D: 'weapon', H: 'potion' };
const C = (id) => ({ id, suit: id[0], rank: Number(id.slice(1)), type: TYPE[id[0]] });

function mkState({ hp = 20, room = [], deck = [], nerve = 1 }) {
  const s = engine.newGame('HOWTO').state; // fresh object; only used as a template for field shape
  s.seed = 'HOWTO';
  s.hp = hp;
  s.room = [0, 1, 2, 3].map((i) => (room[i] ? C(room[i]) : null));
  s.deck = deck.map(C);
  s.discard = [];
  s.nerve = nerve;
  s.log = [];
  return s;
}

const SUMMARY = 'A solo dungeon crawl through a 44-card deck: <span class="k-mon">monsters</span> hurt, <span class="k-wpn">weapons</span> blunt them, <span class="k-pot">potions</span> heal. Get through every card alive.';

const BEATS = [
  {
    tab: 'FIGHT', title: 'MONSTERS HURT',
    setup: { hp: 20, room: [null, 'S9', 'C3', null] }, slots: [1, 2],
    prompt: () => 'Drag a monster onto your <b>heart</b>, or tap it.',
    done: (s) => s.stats.barehanded >= 1,
    outcome: 'Bare-handed costs its full value. J&nbsp;11 · Q&nbsp;12 · K&nbsp;13 · A&nbsp;14.',
  },
  {
    tab: 'WEAPON', title: 'WEAPONS BLUNT THEM', rack: true,
    setup: { hp: 20, room: ['D5', 'S9', 'C4', 'C11'] },
    prompt: (s) => {
      if (!s.weapon) return 'Equip the <span class="k-wpn">weapon</span>: drag it to the <b>rack</b>, or tap it.';
      if (!s.slain.length) return `Now hit the 9 with it. You take only 9 − ${s.weapon.rank}.`;
      return `It now only hits monsters <b>below ${rankLabel(s.slain[s.slain.length - 1].rank)}</b>. Try both.`;
    },
    done: (s) => s.slain.length >= 2,
    outcome: 'A weapon takes its value off each hit, but after a kill it only hits weaker monsters.',
  },
  {
    tab: 'POTION', title: 'POTIONS HEAL',
    setup: { hp: 8, room: ['H6', 'C5', 'H4', null] }, slots: [0, 1, 2],
    prompt: (s) => (s.potionUsedThisRoom ? 'Now drink the other one.' : 'Drink a <span class="k-pot">potion</span>: drag it to your <b>heart</b>, or tap it.'),
    done: (s) => s.stats.potionsWasted >= 1 || !s.room.some((c) => c && c.type === 'potion'),
    outcome: 'Only the <b>first</b> potion in a room heals. Any more are wasted.',
  },
  {
    tab: 'FLEE', title: 'FLEE BAD ROOMS', deck: true, flee: true,
    setup: { hp: 20, room: ['C14', 'S13', 'C12', 'S11'], deck: ['D7', 'H6', 'C3', 'S5'] },
    prompt: (s) => (s.takenThisRoom ? 'You took a card, so fleeing is off. Replay ↺ to try again.' : 'Four horrors. Press <b>FLEE</b> (or F).'),
    done: (s) => s.fledLastRoom,
    outcome: 'The room goes under the deck. Flee before taking a card, never twice running.',
  },
  {
    tab: 'NERVE', title: 'NERVE PAYS', deck: true, loot: true,
    setup: { hp: 20, room: ['S5', 'C3', null, null], deck: ['S4', 'C2', 'H3'] },
    prompt: (s) => (s.nerve < 2 ? 'Take a monster. When one card is left, the room is cleared.' : `NERVE is ×${s.nerve}. Take another monster.`),
    done: (s, flags) => flags.nerveKill,
    outcome: 'Loot = kill × NERVE (bare hands pay double); fleeing resets it. Empty the deck alive to win: +25 per health left.',
  },
];

const RULES = `
  <ul class="ht-rules">
    <li><b>Deck</b> 44 cards. <span class="k-mon">♣♠ monsters</span> 2–10, J&nbsp;11, Q&nbsp;12, K&nbsp;13, A&nbsp;14. <span class="k-wpn">♦ weapons</span> 2–10. <span class="k-pot">♥ potions</span> 2–10. You have 20 health (max 20).</li>
    <li><b>Rooms</b> 4 cards, taken one at a time in any order. At 1 card left the room is cleared; that card stays and the rest refill.</li>
    <li><b>Bare hands</b> lose health equal to the monster.</li>
    <li><b>Weapon</b> equip it; your old weapon and its kills are discarded. A weapon hit costs monster − weapon (never below 0). After a kill it only hits monsters <b>strictly weaker</b> than its last kill.</li>
    <li><b>Potion</b> heals its value, up to 20. Only the <b>first</b> potion in each room heals.</li>
    <li><b>Flee</b> only before taking a card: the room goes to the bottom of the deck. Not two rooms in a row.</li>
    <li><b>Loot</b> weapon kill = value × NERVE, bare-hand kill = 2 × value × NERVE. NERVE +1 per cleared room, back to ×1 when you flee.</li>
    <li><b>End</b> 0 health and the deep keeps you. Empty deck and room to escape. Score = loot + health × 25.</li>
    <li><b>Controls</b> tap a card for its options, tap again for the safe one; drag to the <b>rack</b> (equip / weapon) or your <b>heart</b> (drink / bare hands). Keys: 1–4 pick · W weapon · B bare hands · E/Enter default · F flee · Esc cancel · M mute.</li>
  </ul>`;

/* ============================================================== mount */

export function mountHowTo(modal, { audio, close }) {
  const sfx = (n, o) => { try { audio?.sfx(n, o); } catch { /* */ } };
  const body = modal.querySelector('.body');
  modal.classList.add('howto');
  body.innerHTML = `
    <p class="ht-summary">${SUMMARY}</p>
    <div class="ht-tabs" role="tablist" aria-label="Walkthrough steps">
      ${BEATS.map((b, i) => `<button class="ht-tab" role="tab" data-go="${i}" aria-label="Step ${i + 1}: ${b.title.toLowerCase()}"><i>${i + 1}</i><span>${b.tab}</span></button>`).join('')}
      <button class="ht-tab rules" role="tab" data-go="${BEATS.length}" aria-label="All rules"><span>ALL </span>RULES</button>
    </div>
    <div class="ht-main">
      <div class="ht-beat">
        <div class="ht-head"><b class="ht-title"></b><button class="btn ht-replay" data-replay aria-label="Replay this step (R)">↺</button></div>
        <p class="ht-prompt" aria-live="polite"></p>
        <div class="ht-stage">
          <div class="ht-top">
            <div class="ht-loot"><small>LOOT</small><b>0</b></div>
            <div class="ht-nerve"><small>NERVE</small><b>×1</b></div>
          </div>
          <div class="ht-room">${[0, 1, 2, 3].map((i) => `<div class="ht-slot" data-slot="${i}"><span>${i + 1}</span></div>`).join('')}</div>
          <div class="ht-hud">
            <div class="ht-rack ht-target" data-target="rack"><div class="ht-rack-w"></div><div class="ht-fan"></div><small class="ht-tag"></small></div>
            <div class="ht-hero ht-target" data-target="hero"><div class="ht-heart">${iconSVG('heart', {}, 'heart-svg')}</div><div class="ht-hp"><b>20</b><small>/20</small><div class="ht-bar"><i></i></div></div></div>
            <div class="ht-deck"><div class="ht-pile"></div><b class="ht-count">0</b></div>
            <button class="btn ht-flee" data-flee aria-label="Flee (F)">FLEE<small></small></button>
          </div>
          <div class="ht-fx" aria-hidden="true"></div>
        </div>
      </div>
      <div class="ht-ref">${RULES}</div>
    </div>
    <div class="ht-nav">
      <button class="btn ghost" data-prev>◀ BACK</button>
      <span class="ht-keys">tap or drag · keys 1–4 · ←/→</span>
      <button class="btn ember" data-next>NEXT ▶</button>
    </div>`;

  const q = (s) => body.querySelector(s);
  const el = {
    stage: q('.ht-stage'), slots: [...body.querySelectorAll('.ht-slot')], fx: q('.ht-fx'),
    title: q('.ht-title'), prompt: q('.ht-prompt'),
    rack: q('.ht-rack'), rackW: q('.ht-rack-w'), fan: q('.ht-fan'), tag: q('.ht-tag'),
    hero: q('.ht-hero'), heart: q('.ht-heart'), hp: q('.ht-hp b'), bar: q('.ht-bar i'),
    deck: q('.ht-deck'), pile: q('.ht-pile'), count: q('.ht-count'), flee: q('.ht-flee'),
    loot: q('.ht-loot b'), nerve: q('.ht-nerve'), nerveB: q('.ht-nerve b'),
    next: q('[data-next]'), prev: q('[data-prev]'),
  };
  el.pile.appendChild(createCard(C('S2'), { mini: true, down: true }));

  let beat = 0, s = null, flags = {}, busy = false, token = 0, wasDone = false;
  const alive = () => modal.isConnected;

  /* ------------------------------------------------------------ layout */
  // Card size: as large as fits both the stage width and the viewport height (measured, two passes).
  function size() {
    if (!alive()) { removeEventListener('resize', size); return; }
    const byW = ((el.stage.clientWidth || 300) - 16 - 3 * 10) / 4;
    let cw = Math.max(46, Math.min(124, byW));
    for (let pass = 0; pass < 2; pass++) {
      body.style.setProperty('--hcw', `${Math.floor(cw)}px`);
      const over = modal.scrollHeight - innerHeight * 0.94;
      if (over <= 0 && pass) break;
      cw = Math.max(46, Math.min(124, byW, cw - over / 2.3));
    }
    body.style.setProperty('--hcw', `${Math.floor(cw)}px`);
  }
  addEventListener('resize', size);

  /* ------------------------------------------------------------ render */
  function render() {
    const b = BEATS[beat];
    el.slots.forEach((slot, i) => {
      const c = s.room[i];
      slot.hidden = !!b.slots && !b.slots.includes(i);
      let cardEl = slot.querySelector('.card');
      if (cardEl && (!c || cardEl.dataset.id !== c.id)) { cardEl.remove(); cardEl = null; }
      if (c && !cardEl) {
        cardEl = createCard(c, { live: !cfg.reduced });
        cardEl.setAttribute('aria-label', `${cardEl.getAttribute('aria-label')}. Key ${i + 1}`);
        slot.appendChild(cardEl);
      }
      if (cardEl) { cardEl.style.transform = ''; cardEl.style.visibility = ''; cardEl.classList.remove('dragging', 'down'); }
    });
    renderRack(s.weapon, s.slain);
    setHP(s.hp);
    el.loot.textContent = s.loot;
    el.nerveB.textContent = `×${s.nerve}`;
    el.nerve.classList.toggle('n1', s.nerve <= 1);
    el.count.textContent = s.deck.length;
    el.pile.style.visibility = s.deck.length ? '' : 'hidden';
    let why = '';
    if (s.takenThisRoom > 0) why = 'TOOK A CARD';
    else if (s.fledLastRoom) why = "CAN'T FLEE TWICE";
    else if (!engine.canFlee(s)) why = 'NOT NOW';
    el.flee.setAttribute('aria-disabled', why ? 'true' : 'false');
    el.flee.querySelector('small').textContent = why;
    updateText();
  }

  function renderRack(weapon, slain) {
    el.rackW.innerHTML = '';
    el.fan.innerHTML = '';
    if (weapon) el.rackW.appendChild(createCard(weapon, { mini: true }));
    else el.rackW.innerHTML = '<span class="ht-empty">NO<br>WEAPON</span>';
    slain.forEach((c, i) => {
      const m = createCard(c, { mini: true });
      m.style.left = `${i * 26}%`;
      el.fan.appendChild(m);
    });
    const last = slain[slain.length - 1];
    el.tag.textContent = !weapon ? 'DROP WEAPON HERE' : last ? `HITS BELOW ${rankLabel(last.rank)}` : 'FRESH: HITS ANYTHING';
    el.tag.className = 'ht-tag' + (!weapon ? '' : last ? ' limit' : ' fresh');
  }

  function setHP(hp) {
    el.hp.textContent = hp;
    el.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, hp / 20))})`;
  }

  function updateText() {
    const b = BEATS[beat];
    const done = b.done(s, flags);
    el.prompt.innerHTML = done ? `✓ ${b.outcome}` : b.prompt(s);
    el.prompt.classList.toggle('done', done);
    if (done && !wasDone) anim(el.prompt, [{ transform: 'scale(.9)', opacity: 0.3 }, { transform: 'scale(1.04)', opacity: 1 }, { transform: 'none' }], { duration: 300, easing: EASE.back });
    el.next.classList.toggle('ready', done);
    if (done && !wasDone) { wasDone = true; sfx('roomClear'); }
  }

  function hint(html) {
    el.prompt.innerHTML = `<span class="ht-warn">${html}</span>`;
    sfx('error');
  }

  /* ------------------------------------------------------------- beats */
  function go(i, { sound = true } = {}) {
    i = Math.max(0, Math.min(BEATS.length, i));
    token++;
    busy = false;
    el.fx.innerHTML = '';
    beat = i;
    if (sound) sfx('button');
    body.querySelectorAll('.ht-tab').forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i));
      t.classList.toggle('on', k === i);
    });
    const ref = i === BEATS.length;
    modal.classList.toggle('show-ref', ref);
    el.prev.disabled = i === 0;
    el.next.textContent = ref ? 'DONE' : i === BEATS.length - 1 ? 'ALL RULES ▶' : 'NEXT ▶';
    if (ref) { el.next.classList.add('ready'); return; }
    const b = BEATS[i];
    s = mkState(b.setup);
    flags = {};
    wasDone = false;
    el.title.innerHTML = `<i>${i + 1}/${BEATS.length}</i> ${b.title}`;
    el.stage.dataset.beat = String(i);
    el.rack.hidden = !b.rack;
    el.deck.hidden = !b.deck;
    el.flee.hidden = !b.flee;
    q('.ht-top').hidden = !b.loot;
    for (const slot of el.slots) slot.querySelector('.card')?.remove();
    size();
    render();
    dealIn(token);
  }

  // Opening flourish: the beat's cards drop in from above.
  async function dealIn(tk) {
    const cards = el.slots.map((sl) => sl.querySelector('.card')).filter(Boolean);
    await Promise.all(cards.map((c, k) => anim(c, [
      { transform: 'translateY(-40%) rotate(-8deg) scale(.6)', opacity: 0 },
      { transform: 'none', opacity: 1 },
    ], { duration: 260, delay: k * 50, easing: EASE.back, fill: 'backwards' }).then(() => { if (tk === token) sfx('deal', { pitch: k * 2 }); })));
  }

  /* ----------------------------------------------------------- actions */
  function legal(a) {
    try { engine.describe(s, a); return true; } catch { return false; }
  }

  function primary(slot) {
    const c = s.room[slot];
    if (!c || s.status !== 'playing') return null;
    if (c.type === 'weapon') return { type: 'take', slot, mode: 'equip' };
    if (c.type === 'potion') return { type: 'take', slot, mode: 'drink' };
    const wa = { type: 'take', slot, mode: 'weapon' };
    if (s.weapon && engine.getActions(s).some((x) => x.slot === slot && x.mode === 'weapon')) return wa;
    if (s.weapon) {
      const last = s.slain[s.slain.length - 1];
      hint(`Too strong for your weapon: it only hits below ${rankLabel(last.rank)}. Drag it to your heart to fight bare-handed.`);
      return false;
    }
    if (BEATS[beat].rack && s.room.some((x) => x && x.type === 'weapon')) {
      hint('Equip the weapon first, or drag the monster to your heart to fight bare-handed.');
      return false;
    }
    return { type: 'take', slot, mode: 'barehanded' };
  }

  function dropAction(slot, target) {
    const c = s.room[slot];
    if (!c) return null;
    if (target === 'hero') {
      if (c.type === 'monster') return { type: 'take', slot, mode: 'barehanded' };
      if (c.type === 'potion') return { type: 'take', slot, mode: 'drink' };
      return null;
    }
    if (target === 'rack') {
      if (c.type === 'weapon') return { type: 'take', slot, mode: 'equip' };
      if (c.type === 'monster') {
        const a = { type: 'take', slot, mode: 'weapon' };
        return engine.getActions(s).some((x) => x.slot === slot && x.mode === 'weapon') ? a : null;
      }
    }
    return null;
  }

  async function perform(a) {
    if (busy || !a || !legal(a)) return false;
    const prev = s;
    const res = engine.act(s, a);
    s = res.state;
    busy = true;
    const tk = token;
    let timer;
    try {
      await Promise.race([
        play(res.events, prev, tk),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), Math.max(800, 4000 * cfg.speed)); }),
      ]);
    } catch { /* snap to state below */ }
    clearTimeout(timer);
    if (tk !== token || !alive()) return true;
    busy = false;
    el.fx.innerHTML = '';
    const hadFocus = modal.contains(document.activeElement) && document.activeElement !== document.body;
    render();
    if (!hadFocus) (BEATS[beat].done(s, flags) ? el.next : body.querySelector('.ht-slot:not([hidden]) .card') || el.next).focus({ preventScroll: true });
    return true;
  }

  /* ------------------------------------------------------------ motion */
  const R = (node) => {
    const a = node.getBoundingClientRect(), o = el.stage.getBoundingClientRect();
    return { x: a.left - o.left, y: a.top - o.top, w: a.width, h: a.height, cx: a.left - o.left + a.width / 2, cy: a.top - o.top + a.height / 2 };
  };
  function ghost(card, r, { down = false } = {}) {
    const g = createCard(card, { mini: true, down });
    Object.assign(g.style, { position: 'absolute', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.w * 1.4}px` });
    el.fx.appendChild(g);
    return g;
  }
  function flyTo(g, from, to, { dur = 300, spin = 0, fade = false, arc = -30 } = {}) {
    if (cfg.reduced) { arc = 0; spin = 0; }
    const dx = to.cx - from.cx, dy = to.cy - from.cy, k = to.w / from.w;
    return anim(g, [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx / 2}px, ${dy / 2 + arc}px) rotate(${spin / 2}deg) scale(${(1 + k) / 2 * 1.05})`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(${k})`, opacity: fade ? 0 : 1 },
    ], { duration: dur, easing: EASE.inOut, fill: 'forwards' });
  }
  function pop(text, x, y, cls = '') {
    const p = document.createElement('div');
    p.className = `ht-pop ${cls}`;
    p.textContent = text;
    Object.assign(p.style, { left: `${x}px`, top: `${y}px` });
    el.fx.appendChild(p);
    return anim(p, [
      { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
      { transform: 'translate(-50%,-80%) scale(1.35)', opacity: 1, offset: 0.2 },
      { transform: 'translate(-50%,-75%) scale(1)', opacity: 1, offset: 0.35 },
      { transform: 'translate(-50%,-140%) scale(.9)', opacity: 0 },
    ], { duration: 850, easing: 'linear' });
  }
  function burst(x, y, color = '#fff', n = 8) {
    if (cfg.reduced) n = 3;
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i');
      d.className = 'ht-spark';
      d.style.background = color;
      Object.assign(d.style, { left: `${x}px`, top: `${y}px` });
      el.fx.appendChild(d);
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5, dist = 28 + Math.random() * 30;
      anim(d, [{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist}px)) scale(.3)`, opacity: 0 }], { duration: 420, easing: EASE.out });
    }
  }
  function stamp(text, cls = '') {
    const st = document.createElement('div');
    st.className = `ht-stamp ${cls}`;
    st.textContent = text;
    el.fx.appendChild(st);
    return anim(st, [
      { transform: 'translate(-50%,-50%) rotate(-14deg) scale(2.4)', opacity: 0 },
      { transform: 'translate(-50%,-50%) rotate(-6deg) scale(1)', opacity: 1, offset: 0.2 },
      { transform: 'translate(-50%,-50%) rotate(-6deg) scale(1)', opacity: 1, offset: 0.8 },
      { transform: 'translate(-50%,-50%) rotate(-6deg) scale(1.08)', opacity: 0 },
    ], { duration: 900, easing: 'linear' });
  }
  const jiggle = (node, k = 1) => anim(node, [0, 1, 2, 3, 4].map((i) => ({ transform: `translateX(${(i % 2 ? 1 : -1) * (5 - i) * 1.6 * k}px)` })).concat([{ transform: 'none' }]), { duration: 240, easing: 'linear' });

  function lift(slot, card) {
    const real = el.slots[slot].querySelector('.card');
    const r = R(real || el.slots[slot]);
    real?.remove();
    return { g: ghost(card, r), r };
  }

  async function play(events, prev, tk) {
    const ck = () => { if (tk !== token || !alive()) throw new Error('cancel'); };
    let lastPos = null;
    let slain = [...prev.slain];
    for (const ev of events) {
      ck();
      if (ev.type === 'fight') {
        const { g, r } = lift(ev.slot, ev.card);
        lastPos = r;
        const heart = R(el.heart);
        if (ev.mode === 'weapon') {
          const w = el.rackW.querySelector('.card');
          if (w) anim(w, [{ transform: 'none' }, { transform: 'translateY(-20%) rotate(-14deg) scale(1.1)' }, { transform: 'none' }], { duration: 240, easing: EASE.back });
          sfx('slash');
          const sl = document.createElement('div');
          sl.className = 'ht-slash';
          Object.assign(sl.style, { left: `${r.x - r.w * 0.1}px`, top: `${r.cy}px`, width: `${r.w * 1.2}px` });
          el.fx.appendChild(sl);
          anim(sl, [{ transform: 'rotate(-35deg) scaleX(0)', opacity: 1 }, { transform: 'rotate(-35deg) scaleX(1)', opacity: 1, offset: 0.5 }, { transform: 'rotate(-35deg) scaleX(1) scaleY(.2)', opacity: 0 }], { duration: 240 });
          await wait(80); ck();
        } else {
          sfx('punch');
          anim(g, [{ transform: 'none' }, { transform: 'scale(.85) rotate(-5deg)' }, { transform: 'scale(1.05) rotate(2deg)' }, { transform: 'none' }], { duration: 240, easing: EASE.out });
        }
        burst(r.cx, r.cy, '#fff', 8);
        const f = g.querySelector('.flash');
        if (f) anim(f, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 220 });
        jiggle(g);
        if (ev.damage > 0) {
          sfx('hurt', { intensity: Math.min(1, ev.damage / 14) });
          pop(`−${ev.damage}`, heart.cx, heart.y, 'dmg');
          setHP(ev.hp);
          if (!cfg.reduced && cfg.shake) jiggle(el.stage, 0.6 + Math.min(1.4, ev.damage / 8));
          anim(el.heart, [{ transform: 'scale(1)' }, { transform: 'scale(.75) rotate(-8deg)' }, { transform: 'none' }], { duration: 240, easing: EASE.back });
        } else {
          pop('CLEAN!', r.cx, r.y + r.h * 0.3, 'zero');
        }
        await wait(240); ck();
        if (ev.mode === 'weapon') {
          slain = [...slain, ev.card];
          await flyTo(g, r, R(el.fan.lastElementChild || el.rack), { dur: 280, spin: -6 });
          ck();
          renderRack(ev.weapon, slain);
          sfx('slide');
        } else {
          await flyTo(g, r, R(el.heart), { dur: 280, spin: 30, fade: true });
        }
        g.remove();
      } else if (ev.type === 'loot') {
        if (!BEATS[beat].loot) continue;
        const p = lastPos || R(el.stage);
        sfx('nerveUp', { pitch: Math.min(12, ev.nerve - 1), intensity: 0.3 });
        pop(`${ev.base} × ${ev.nerve} = +${ev.gain}`, p.cx, p.cy, 'gold');
        await wait(300); ck();
        if (ev.nerve >= 2) flags.nerveKill = true;
        const from = Number(el.loot.textContent) || 0;
        for (let i = 1; i <= 5; i++) {
          el.loot.textContent = Math.round(from + ((ev.loot - from) * i) / 5);
          sfx('lootTick', { pitch: i * 3 });
          await wait(30); ck();
        }
      } else if (ev.type === 'drink') {
        const { g, r } = lift(ev.slot, ev.card);
        const heart = R(el.heart);
        if (ev.wasted) {
          sfx('wasted');
          g.style.filter = 'grayscale(1) brightness(.8)';
          pop('WASTED', r.cx, r.y + r.h * 0.3, 'wasted');
          await anim(g, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-4px) rotate(-3deg)', offset: 0.25 }, { transform: 'translateX(4px) rotate(3deg)', offset: 0.5 }, { transform: 'translateY(20px) scale(.6)', opacity: 0 }], { duration: 520, fill: 'forwards' });
        } else {
          sfx('drink');
          await flyTo(g, r, heart, { dur: 360, fade: true, arc: -40 });
          ck();
          burst(heart.cx, heart.cy, '#6ff0c8', 10);
          pop(`+${ev.healed}`, heart.cx, heart.y, 'heal');
          setHP(ev.hp);
          anim(el.heart, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 300, easing: EASE.back });
          await wait(200);
        }
        g.remove();
      } else if (ev.type === 'equip') {
        const { g, r } = lift(ev.slot, ev.card);
        const dst = R(el.rackW);
        await flyTo(g, r, dst, { dur: 320, spin: -360 });
        ck();
        sfx('equip');
        renderRack(ev.card, []);
        slain = [];
        burst(dst.cx, dst.cy, '#ffd34a', 12);
        g.remove();
        await wait(120);
      } else if (ev.type === 'flee') {
        sfx('flee');
        const deck = R(el.pile);
        const gs = ev.cards.map(({ slot, card }) => lift(slot, card));
        gs.forEach(({ g }) => g.classList.add('down'));
        await wait(160); ck();
        await Promise.all(gs.map(({ g, r }, k) => flyTo(g, r, deck, { dur: 300 + k * 50, arc: 30 })));
        gs.forEach(({ g }) => g.remove());
        el.count.textContent = s.deck.length + 4;
        sfx('shuffle');
        stamp('FLED', 'cool');
        await wait(220);
      } else if (ev.type === 'roomCleared') {
        sfx('roomClear');
        stamp('ROOM CLEARED', 'gold');
        await wait(180);
      } else if (ev.type === 'nerve') {
        el.nerveB.textContent = `×${ev.to}`;
        el.nerve.classList.toggle('n1', ev.to <= 1);
        if (BEATS[beat].loot) {
          sfx(ev.to > ev.from ? 'nerveUp' : 'nerveLost', { pitch: ev.to * 2 });
          anim(el.nerve, [{ transform: 'rotate(-4deg) scale(1)' }, { transform: 'rotate(6deg) scale(1.5)' }, { transform: 'rotate(-4deg) scale(1)' }], { duration: 380, easing: EASE.back });
          burst(R(el.nerve).cx, R(el.nerve).cy, '#ff7a2f', 10);
          await wait(160);
        }
      } else if (ev.type === 'deal') {
        const deck = R(el.pile);
        let n = ev.deckCount + ev.cards.length;
        await Promise.all(ev.cards.map(async ({ slot, card }, k) => {
          await wait(k * 70); ck();
          const real = createCard(card, { live: !cfg.reduced });
          real.style.visibility = 'hidden';
          el.slots[slot].querySelector('.card')?.remove();
          el.slots[slot].appendChild(real);
          const dst = R(real);
          const g = ghost(card, { ...deck, w: deck.w }, { down: true });
          el.count.textContent = --n;
          sfx('deal', { pitch: k * 2 });
          await flyTo(g, deck, dst, { dur: 260, arc: -40 });
          ck();
          g.classList.remove('down');
          sfx('flip', { pitch: k });
          await anim(g, [{ transform: `translate(${dst.cx - deck.cx}px, ${dst.cy - deck.cy}px) scale(${dst.w / deck.w}) scale(1.15,.85)` }, { transform: `translate(${dst.cx - deck.cx}px, ${dst.cy - deck.cy}px) scale(${dst.w / deck.w})` }], { duration: 160, fill: 'forwards' });
          real.style.visibility = '';
          g.remove();
        }));
      }
    }
  }

  /* ------------------------------------------------------------- input */
  let press = null, drag = null;
  const targets = () => [el.rack, el.hero].filter((t) => !t.hidden);

  body.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const card = e.target.closest('.ht-slot .card');
    if (!card || busy || modal.classList.contains('show-ref')) return;
    press = { card, slot: Number(card.closest('.ht-slot').dataset.slot), x: e.clientX, y: e.clientY, id: e.pointerId };
    try { card.setPointerCapture(e.pointerId); } catch { /* */ }
  });
  body.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!drag && Math.hypot(dx, dy) > 8) {
      drag = { ...press };
      press.card.classList.add('dragging');
      sfx('select', { pitch: 4 });
      for (const t of targets()) t.classList.toggle('can', !!dropAction(drag.slot, t.dataset.target));
    }
    if (drag) {
      press.card.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-12, Math.min(12, dx / 12))}deg) scale(1.08)`;
      const over = hit(e.clientX, e.clientY);
      for (const t of targets()) t.classList.toggle('over', t === over);
    }
  });
  const hit = (x, y) => targets().find((t) => { const r = t.getBoundingClientRect(); return x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12; }) || null;
  function release(e, cancel) {
    if (!press || e.pointerId !== press.id) return;
    const p = press, d = drag;
    press = null; drag = null;
    for (const t of targets()) t.classList.remove('can', 'over');
    if (!d) { if (!cancel) tap(p.slot); return; }
    const t = cancel ? null : hit(e.clientX, e.clientY);
    const a = t ? dropAction(p.slot, t.dataset.target) : null;
    p.card.classList.remove('dragging');
    if (a) { p.card.style.visibility = 'hidden'; p.card.style.transform = ''; perform(a); return; }
    if (t) {
      const c = s.room[p.slot];
      hint(t.dataset.target === 'rack'
        ? (c.type === 'potion' ? 'Potions go to your heart.' : 'Your weapon can’t hit that one: too strong.')
        : 'Weapons go on the rack.');
    }
    const from = p.card.style.transform;
    p.card.style.transform = '';
    anim(p.card, [{ transform: from }, { transform: 'rotate(-5deg)', offset: 0.6 }, { transform: 'none' }], { duration: 360, easing: EASE.out });
  }
  body.addEventListener('pointerup', (e) => release(e, false));
  body.addEventListener('pointercancel', (e) => release(e, true));

  function tap(slot) {
    if (busy) return;
    const a = primary(slot);
    if (a === null) return;
    if (a === false) { const c = el.slots[slot].querySelector('.card'); if (c) jiggle(c); return; }
    sfx('select', { pitch: slot });
    perform(a);
  }

  function flee() {
    if (busy || el.flee.hidden) return;
    if (!engine.canFlee(s)) { hint(s.fledLastRoom ? 'You can’t flee two rooms in a row.' : 'Flee only before taking a card.'); jiggle(el.flee); return; }
    perform({ type: 'flee' });
  }

  body.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (g) { go(Number(g.dataset.go)); return; }
    if (e.target.closest('[data-replay]')) { go(beat); return; }
    if (e.target.closest('[data-flee]')) { flee(); return; }
    if (e.target.closest('[data-prev]')) { go(beat - 1); return; }
    if (e.target.closest('[data-next]')) { if (beat >= BEATS.length) close(); else go(beat + 1); }
  });

  // Keys: the table ignores keys while any modal is open (isTableActive), so nothing leaks through.
  const onKey = (e) => {
    if (!alive()) { document.removeEventListener('keydown', onKey); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const k = e.key;
    if (k === 'Tab') {
      const f = [...modal.querySelectorAll('button:not([disabled]), [tabindex="0"]')].filter((n) => n.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      const n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === -1 || i === f.length - 1 ? 0 : i + 1);
      f[n].focus(); e.preventDefault(); return;
    }
    if (k === 'ArrowRight') { if (beat < BEATS.length) go(beat + 1); e.preventDefault(); return; }
    if (k === 'ArrowLeft') { go(beat - 1); e.preventDefault(); return; }
    if (beat >= BEATS.length) return;
    if (k === 'r' || k === 'R') { go(beat); e.preventDefault(); return; }
    if (k === 'f' || k === 'F') { flee(); e.preventDefault(); return; }
    if (['1', '2', '3', '4'].includes(k)) {
      const slot = Number(k) - 1;
      if (!el.slots[slot].hidden && s.room[slot]) tap(slot); else sfx('error');
      e.preventDefault(); return;
    }
    if ((k === 'Enter' || k === ' ') && document.activeElement?.closest?.('.ht-slot .card')) {
      tap(Number(document.activeElement.closest('.ht-slot').dataset.slot));
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);

  go(0, { sound: false });
  setTimeout(() => body.querySelector('.ht-slot:not([hidden]) .card')?.focus({ preventScroll: true }), 40);
  return { go, get beat() { return beat; } };
}
