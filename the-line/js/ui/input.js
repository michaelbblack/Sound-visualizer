// Keyboard, mouse (pointer lock, or drag when lock is refused), touch and gamepad.
// Everything ends up in ctx.player.input and the player's yaw and pitch.
import { h, clamp } from './dom.js';
import { settings } from './settings.js';

const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight']);

/**
 * host: { entered(), blocked(), use(), command(code) -> bool, lockChanged(on), tap(), wheel(d), toast(t) }
 */
export function createInput(ctx, root, host) {
  const { canvas, player: p } = ctx, keys = new Set(), stick = { f: 0, s: 0, run: false }, pad = { f: 0, s: 0, u: 0, run: false }, hold = { up: 0 };
  let refused = false, wanted = false, tried = false;
  const locked = () => document.pointerLockElement === canvas;

  function look(dx, dy, k = .0022) {
    const z = Math.tan(ctx.camera.fov * Math.PI / 360) / Math.tan(34 * Math.PI / 180);    // finer when zoomed in
    p.yaw += dx * k * settings.sens * z; p.pitch = clamp(p.pitch - dy * k * settings.sens * z * (settings.invert ? -1 : 1), -1.5, 1.5);
  }
  function sync() {
    const I = p.input, k = c => keys.has(c) ? 1 : 0;
    if (host.blocked()) { I.f = I.s = I.u = 0; I.run = false; return; }
    I.f = clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + stick.f + pad.f, -1, 1);
    I.s = clamp(k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') + stick.s + pad.s, -1, 1);
    I.u = clamp(k('Space') - k('KeyC') + hold.up + pad.u, -1, 1);
    I.run = !!(k('ShiftLeft') || k('ShiftRight') || stick.run || pad.run);
  }

  // ---- pointer lock. It may be refused (sandboxed frame, or too soon after Esc): dragging always works.
  function lock() {
    if (refused || touch || locked()) return; wanted = true;
    try { canvas.requestPointerLock()?.catch?.(fail); } catch { fail(); }
  }
  function fail(e) {
    wanted = false; if (e?.name === 'NotAllowedError' && tried) return;      // only the cool-down after Esc
    if (!tried) { refused = true; host.toast('Drag to look around'); }
  }
  function unlock() { wanted = false; if (locked()) document.exitPointerLock(); }
  document.addEventListener('pointerlockerror', () => fail());
  document.addEventListener('pointerlockchange', () => { if (locked() && !wanted) return document.exitPointerLock();      // a panel opened while the request was on its way
    if (locked()) tried = true; else { keys.clear(); sync(); } host.lockChanged(locked()); });
  addEventListener('mousemove', e => { if (locked() && Math.abs(e.movementX) < 300 && Math.abs(e.movementY) < 300) look(e.movementX, e.movementY); });

  // ---- pointers on the view: mouse drag, left-thumb stick, right-side look
  let touch = false; const drag = new Map(); let thumb = null;
  const ring = h('div', { id: 'stick', 'aria-hidden': 'true' }, h('i')), knob = ring.firstChild; root.append(ring);
  canvas.addEventListener('pointerdown', e => {
    if (!host.entered() || host.blocked() || locked() || e.button) return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.pointerType === 'touch') setTouch();
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (e.pointerType === 'touch' && !thumb && e.clientX < innerWidth * .42 && e.clientY > innerHeight * .3) {
      thumb = { id: e.pointerId, x: e.clientX, y: e.clientY }; ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; ring.classList.add('on'); return;
    }
    drag.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 }); canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    if (thumb?.id === e.pointerId) {
      const R = 52, dx = e.clientX - thumb.x, dy = e.clientY - thumb.y, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / R);
      const a = m < .14 ? 0 : m; stick.s = dx / d * a; stick.f = -dy / d * a; stick.run = d > R * 1.45;
      knob.style.transform = `translate(${dx / d * m * R}px,${dy / d * m * R}px)`; ring.classList.toggle('run', stick.run); sync(); return;
    }
    const q = drag.get(e.pointerId); if (!q || locked()) return;
    const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; q.moved += Math.abs(dx) + Math.abs(dy);
    look(-dx, -dy, e.pointerType === 'touch' ? .0045 : .0032);
  });
  const end = e => {
    if (thumb?.id === e.pointerId) { thumb = null; stick.f = stick.s = 0; stick.run = false; knob.style.transform = ''; ring.classList.remove('on', 'run'); ring.style.left = ring.style.top = ''; sync(); return; }
    const q = drag.get(e.pointerId); if (!q) return; drag.delete(e.pointerId); if (!drag.size) canvas.classList.remove('dragging');
    if (q.moved < 5 && e.type === 'pointerup') { if (e.pointerType === 'mouse') lock(); host.tap(); }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => { e.preventDefault(); host.wheel(Math.sign(e.deltaY)); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // ---- keyboard
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const inPanel = e.target.closest?.('.paper, #bar, #title');
    if (MOVE.has(e.code) && !host.blocked() && host.entered()) {
      if (inPanel && /Arrow|Space/.test(e.code)) return;       // sliders and buttons keep these
      e.preventDefault(); keys.add(e.code); sync(); return;
    }
    if (e.repeat) return;
    if (host.command(e.code, e)) e.preventDefault();
  });
  addEventListener('keyup', e => { if (keys.delete(e.code)) sync(); });
  addEventListener('blur', () => { keys.clear(); sync(); });

  // ---- touch buttons
  const pressHold = (label, glyph, v) => h('button', { type: 'button', class: 'vert', 'aria-label': label,
    onpointerdown: e => { hold.up = v; sync(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} }, onpointerup: () => { hold.up = 0; sync(); }, onpointercancel: () => { hold.up = 0; sync(); } }, glyph);
  const fly = h('button', { type: 'button', onclick: () => p.toggleDrone() }, 'Fly');
  const touchPad = h('div', { id: 'touch' }, pressHold('Up', 'Up', 1), pressHold('Down', 'Down', -1), fly); root.append(touchPad);
  function setTouch() { if (touch) return; touch = true; document.body.classList.add('touch'); }
  if (matchMedia('(pointer:coarse)').matches) setTouch();
  ctx.on('mode', () => { const d = p.mode === 'drone'; document.body.classList.toggle('flying', d); fly.textContent = d ? 'Land' : 'Fly'; });

  // ---- gamepad
  const was = []; const dz = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84;
  function poll(dt) {
    let g = null; try { for (const q of navigator.getGamepads?.() || []) if (q?.connected && q.axes.length > 3) { g = q; break; } } catch {}
    if (!g) { if (pad.f || pad.s || pad.u) { pad.f = pad.s = pad.u = 0; pad.run = false; sync(); } return; }
    const b = i => g.buttons[i]?.value || 0, hit = i => { const on = b(i) > .5, r = on && !was[i]; was[i] = on; return r; };
    pad.f = -dz(g.axes[1]); pad.s = dz(g.axes[0]); pad.u = b(7) - b(6); pad.run = b(5) > .5 || b(10) > .5; sync();
    if (!host.blocked()) look(dz(g.axes[2]) * dt * 1100, dz(g.axes[3]) * dt * 800);
    const go = c => host.command(c, { target: document.body, pad: true });
    if (hit(0)) go(host.blocked() ? 'Enter' : host.entered() ? 'KeyE' : 'Enter'); if (hit(1)) go('Escape'); if (hit(3)) go('KeyF');
    if (hit(9)) go('KeyM'); if (hit(8)) go('KeyG'); if (hit(12)) go('ArrowUp'); if (hit(13)) go('ArrowDown');
  }
  return { lock, unlock, locked, poll, sync, isTouch: () => touch, wants: () => wanted, clear() { keys.clear(); sync(); } };
}
