// Pointer (hover tilt, tap, drag & drop) and keyboard input for the table.
import { cfg, anim, EASE } from './anim.js';

const DRAG_THRESHOLD = 9; // px before a press becomes a drag

export function initInput({ table, audio, onFlee, onMute, isTableActive }) {
  const room = document.getElementById('room');
  const rack = document.getElementById('rack');
  const hero = document.getElementById('hero');
  let lastHover = null;

  const slotOf = (cardEl) => Number(cardEl?.closest('.slot')?.dataset.slot);
  const canUse = () => isTableActive() && !table.busy && table.state?.status === 'playing';

  /* ------------------------------------------------------------- hover */
  room.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || drag) return;
    const card = e.target.closest('.card');
    if (!card || !canUse()) { clearHover(); return; }
    if (lastHover !== card) {
      clearHover();
      lastHover = card;
      card.classList.add('hover');
      audio.sfx('hover', { pitch: slotOf(card) * 2 });
      table.inspectSlot(slotOf(card));
    }
    if (cfg.reduced) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    const tilt = card.querySelector('.card-tilt');
    tilt.style.setProperty('--rx', `${(-py * 18).toFixed(1)}deg`);
    tilt.style.setProperty('--ry', `${(px * 22).toFixed(1)}deg`);
    card.style.setProperty('--mx', `${((px + 0.5) * 100).toFixed(0)}%`);
    card.style.setProperty('--my', `${((py + 0.5) * 100).toFixed(0)}%`);
  });
  room.addEventListener('pointerleave', () => clearHover());
  function clearHover() {
    if (!lastHover) return;
    lastHover.classList.remove('hover');
    const tilt = lastHover.querySelector('.card-tilt');
    tilt?.style.removeProperty('--rx');
    tilt?.style.removeProperty('--ry');
    lastHover = null;
    table.inspectSlot(null);
  }

  /* -------------------------------------------------------- tap & drag */
  let press = null; // { card, slot, x0, y0, id }
  let drag = null;  // { card, slot, x, y, tx, ty, vx, raf, opts, over }
  let dragTag = null;

  room.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const card = e.target.closest('.card');
    if (!card || !canUse()) return;
    press = { card, slot: slotOf(card), x0: e.clientX, y0: e.clientY, id: e.pointerId };
    try { card.setPointerCapture(e.pointerId); } catch { /* */ }
  });

  room.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x0, dy = e.clientY - press.y0;
    if (!drag && Math.hypot(dx, dy) > DRAG_THRESHOLD && canUse()) startDrag(e);
    if (drag) { drag.tx = dx; drag.ty = dy; drag.px = e.clientX; drag.py = e.clientY; updateOver(e.clientX, e.clientY); }
  });

  room.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    if (drag) { endDrag(e.clientX, e.clientY); return; }
    if (!canUse()) return;
    table.tapSlot(p.slot);
  });
  room.addEventListener('pointercancel', () => { press = null; if (drag) endDrag(-1e5, -1e5, true); });
  room.addEventListener('lostpointercapture', () => { if (drag && !press) { /* handled by pointerup */ } });

  function startDrag(e) {
    const card = press.card;
    clearHover();
    if (table.selected !== press.slot) table.select(press.slot, { sound: false });
    const opts = table.dropOptions(press.slot);
    drag = { card, slot: press.slot, x: 0, y: 0, tx: 0, ty: 0, vx: 0, raf: 0, opts, over: null, px: e.clientX, py: e.clientY, h: card.offsetHeight };
    dragTag = document.createElement('div');
    dragTag.className = 'drag-tag';
    document.getElementById('fx-layer').appendChild(dragTag);
    card.classList.add('dragging');
    document.body.classList.add('dragging');
    document.getElementById('actions').classList.remove('show');
    audio.sfx('select', { pitch: 4 });
    for (const [name, elT] of [['rack', rack], ['hero', hero]]) {
      const o = opts[name];
      elT.classList.toggle('can-drop', !!o);
      elT.classList.toggle('lethal', !!o?.lethal);
      const hint = elT.querySelector('.drop-hint');
      if (hint) hint.textContent = o ? o.label + (o.lethal ? ' · DEATH' : '') : '';
    }
    const loop = () => {
      if (!drag) return;
      const k = 0.38;
      const nx = drag.x + (drag.tx - drag.x) * k;
      const ny = drag.y + (drag.ty - drag.y) * k;
      drag.vx = drag.vx * 0.7 + (nx - drag.x) * 0.3;
      drag.x = nx; drag.y = ny;
      const lean = Math.max(-20, Math.min(20, drag.vx * 1.6));
      drag.card.style.transform = `translate(${drag.x.toFixed(1)}px, ${drag.y.toFixed(1)}px) rotate(${lean.toFixed(1)}deg)`;
      if (dragTag) dragTag.style.transform = `translate(${drag.px.toFixed(0)}px, ${(drag.py - drag.h * 0.8).toFixed(0)}px) translate(-50%, -100%)`;
      drag.raf = requestAnimationFrame(loop);
    };
    drag.raf = requestAnimationFrame(loop);
  }

  function hitTarget(x, y) {
    for (const [name, elT] of [['rack', rack], ['hero', hero]]) {
      const r = elT.getBoundingClientRect();
      const pad = 14;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return name;
    }
    return null;
  }

  function updateOver(x, y) {
    const t = hitTarget(x, y);
    if (t === drag.over) return;
    drag.over = t;
    rack.classList.toggle('over', t === 'rack' && !!drag.opts.rack);
    hero.classList.toggle('over', t === 'hero' && !!drag.opts.hero);
    if (t && drag.opts[t]) audio.sfx('hover', { pitch: 7 });
    const o = t ? drag.opts[t] : null;
    if (dragTag) {
      dragTag.textContent = o ? o.label + (o.lethal ? ' · DEATH' : '') : t ? "CAN'T DROP HERE" : '';
      dragTag.className = 'drag-tag' + (t ? ' show' : '') + (o?.lethal ? ' lethal' : '') + (t && !o ? ' nope' : '');
    }
  }

  function clearTargets() {
    for (const elT of [rack, hero]) elT.classList.remove('can-drop', 'over', 'lethal');
    document.body.classList.remove('dragging');
  }

  function endDrag(x, y, cancelled = false) {
    const d = drag;
    drag = null;
    dragTag?.remove();
    dragTag = null;
    cancelAnimationFrame(d.raf);
    clearTargets();
    const t = cancelled ? null : hitTarget(x, y);
    const opt = t ? d.opts[t] : null;
    if (opt && canUse()) {
      d.card.classList.remove('dragging');
      table.request(opt.action).catch(() => {});
      return;
    }
    // illegal or empty drop: spring back with a wobble
    if (t) audio.sfx('error');
    else audio.sfx('deselect');
    const from = d.card.style.transform || 'none';
    d.card.style.transform = '';
    d.card.classList.remove('dragging');
    anim(d.card, [
      { transform: from },
      { transform: 'translate(0,0) rotate(-6deg)', offset: 0.55 },
      { transform: 'rotate(4deg)', offset: 0.75 },
      { transform: 'rotate(-2deg)', offset: 0.88 },
      { transform: 'none' },
    ], { duration: 420, easing: EASE.out });
    if (table.selected === d.slot) table.positionActions();
    document.getElementById('actions').classList.toggle('show', table.selected !== null);
    table.positionActions();
  }

  /* --------------------------------------------------- deselect on bg */
  document.addEventListener('pointerdown', (e) => {
    if (!isTableActive() || table.selected === null) return;
    if (e.target.closest('.card, #actions, #modal-root, #screens, .btn')) return;
    table.deselect();
  });

  /* ---------------------------------------------------------- keyboard */
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'm') { onMute(); e.preventDefault(); return; }
    if (!isTableActive()) return;
    if (k === 'escape') { table.deselect(); return; }
    if (!canUse()) return;
    if (['1', '2', '3', '4'].includes(k)) {
      const slot = Number(k) - 1;
      if (table.state.room[slot]) { table.select(slot); table.state && focusSlot(slot); }
      else audio.sfx('error');
      e.preventDefault();
      return;
    }
    if (k === 'f') { onFlee(); e.preventDefault(); return; }
    const sel = table.selected;
    if (k === 'e' || k === 'enter' || k === ' ') {
      if ((k === 'enter' || k === ' ') && document.activeElement?.matches?.('button, input, select, [role="dialog"] *')) return;
      // Enter/Space on a focused, unselected card selects it
      const focused = document.activeElement?.closest?.('#room .card');
      const fslot = focused ? slotOf(focused) : null;
      if (fslot !== null && fslot !== sel && (k === 'enter' || k === ' ')) { table.select(fslot); e.preventDefault(); return; }
      if (sel === null) return;
      const p = table.primaryFor(sel);
      if (p) table.request(p).catch(() => {});
      else { audio.sfx('error'); document.querySelectorAll('#actions .btn').forEach((b) => table.wobble(b)); }
      e.preventDefault();
      return;
    }
    if ((k === 'w' || k === 'b') && sel !== null) {
      const mode = k === 'w' ? 'weapon' : 'barehanded';
      const o = table.optionsFor(sel).find((x) => !x.disabled && x.action.mode === mode);
      if (o) table.request(o.action).catch(() => {});
      else audio.sfx('error');
      e.preventDefault();
    }
  });

  function focusSlot(slot) {
    const c = document.querySelector(`#room .slot[data-slot="${slot}"] .card`);
    try { c?.focus({ preventScroll: true }); } catch { /* */ }
  }

  return { isDragging: () => !!drag };
}
