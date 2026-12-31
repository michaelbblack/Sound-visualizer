// The interface: title, heads-up display, section map, panels, dialogs. The render is the
// subject, so everything here is drawn straight on the view or on one plain sheet of paper.
// API used by other modules: progress, ready, toast, choose, trip, update (see BUILD.md);
// also travel(), openPlace(id), and ctx 'enter' is emitted when the visitor walks in.
import { h, clamp, whole, clock } from './dom.js';
import { settings, unpark } from './settings.js';
import { createInput } from './input.js';
import { createMap, miniSection, levelName } from './map.js';
import { timePanel, climatePanel, placesPanel, settingsPanel } from './panels.js';
import { factsSheet } from './facts.js';
import { PLACES, START } from '../places.js';
import { BAY, HARBOUR_BAYS, X_WEST, X_EAST, LENGTH, HALF, EDGE, BEARING, RAIL_Y, STATION_BAYS, bayAt, moduleAt } from '../config.js';

const D2R = Math.PI / 180;

export function createUI(ctx) {
  const p = ctx.player, $ = id => document.getElementById(id), root = $('ui'), body = document.body, title = $('title');
  if (ctx.shot && !ctx.params.has('ui')) return silent(ctx, title);
  let entered = false, isReady = false, sheet = null, relock = false, dialog = null, menu = false, leaving = null, placeWeather = false;

  // ================================================================ heads-up display
  const mini = miniSection(128), high = h('b'), lev = h('span'), far = h('span');
  const loc = h('div', { id: 'loc' }, h('button', { type: 'button', class: 'minib', 'aria-label': 'Open the section map', onclick: () => command('KeyM') }, mini.el), h('p', {}, high, lev, far));
  const PX = 3.2, card = h('div', { class: 'card' }); {
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let a = -180; a <= 540; a += 15) { const b = (a + 360) % 360, n = names[b]; card.append(h('i', { class: n ? n.length === 1 ? 'c4' : 'c8' : null, style: `left:${a * PX}px` }, n || '')); }
    for (const o of [-360, 0, 360]) card.append(h('em', { style: `left:${(BEARING + o) * PX}px` }, 'inland'), h('em', { style: `left:${(BEARING + 180 + o) * PX}px` }, 'coast'));
  }
  const compass = h('div', { id: 'compass', role: 'img', 'aria-label': 'Compass' }, card);
  const toastEl = h('p', { id: 'toast', role: 'status' });
  const cap = h('kbd', {}, 'E'), promptText = h('span'), prompt = h('button', { id: 'prompt', type: 'button', hidden: true, onclick: () => { use(); prompt.blur(); } }, cap, promptText);
  const tripTitle = h('b'), tripDetail = h('span'), tripNote = h('small'), tripBar = h('i'), tripActs = h('div', { class: 'acts' });
  const tripEl = h('div', { id: 'trip', hidden: true }, h('p', {}, tripTitle, tripDetail, tripNote), h('div', { class: 'run' }, tripBar), tripActs);
  const foot = h('div', { id: 'foot' }, prompt, tripEl);
  const dock = h('div', { id: 'dock' }), holder = h('div', { id: 'holder' }), veil = h('div', { id: 'veil', 'aria-hidden': 'true' }, h('p')), photoHint = h('p', { id: 'photohint' });
  const ITEMS = [['Map', 'KeyM', 'M'], ['Places', 'KeyG', 'G'], ['Time', 'KeyT', 'T'], ['Climate', 'KeyK', 'K'], ['Photo', 'KeyP', 'P'], ['About', 'KeyI', 'I'], ['Settings', 'KeyO', 'O']];
  const bar = h('nav', { id: 'bar', 'aria-label': 'Interface' }, h('button', { type: 'button', class: 'menu', 'aria-expanded': 'false', onclick: () => setMenu(!menu) }, 'Menu'),
    h('div', { class: 'items' }, ITEMS.map(([t, code, k]) => h('button', { type: 'button', 'data-c': code, onclick: () => { setMenu(false); command(code); } }, t, h('kbd', {}, k)))));
  root.append(h('div', { id: 'shade', 'aria-hidden': 'true' }), compass, loc, foot, toastEl, bar, dock, holder, veil, photoHint);
  const setMenu = v => { menu = v; if (v) toastEl.classList.remove('on'); bar.classList.toggle('open', v); bar.querySelector('.menu').setAttribute('aria-expanded', v); };

  // ================================================================ input
  const input = createInput(ctx, root, {
    entered: () => entered, blocked: () => !entered || !!sheet || !!dialog || !!leaving, command: (c, e) => command(c, e), toast,
    lockChanged(on) { body.classList.toggle('free', entered && !on); if (on) setMenu(false); else if (body.classList.contains('photo')) photo(false); },
    tap() { if (sheet) closeSheet(); setMenu(false); if (body.classList.contains('photo') && input.isTouch()) photo(false); },
    wheel(d) { framed = false; zoom = clamp(zoom * (d > 0 ? 1.12 : .89), .22, 1); },
  });
  const use = () => { if (entered && !sheet && !dialog) ctx.nearest()?.act(); };

  function command(c, e) {
    if (dialog) return dialog.key(c);
    if (!entered) { if (sheet) { if (c === 'Escape') { closeSheet(); return true; } return false; } if (isReady && c === 'Enter' && !e?.target?.closest?.('button,a')) { enter(); return true; } return false; }
    if (body.classList.contains('photo') && (c === 'Escape' || c === 'KeyP')) { photo(false); return true; }
    switch (c) {
      case 'KeyE': if (sheet) return false; use(); return true;
      case 'KeyF': if (!sheet) { if (p.vehicle) toast('You can fly once you get off'); else p.toggleDrone(); } return true;
      case 'KeyM': toggleSheet('map'); return true;
      case 'KeyG': toggleSheet('places'); return true;
      case 'KeyI': toggleSheet('facts'); return true;
      case 'KeyO': toggleSheet('settings'); return true;
      case 'KeyT': toggleDock('time'); return true;
      case 'KeyK': toggleDock('climate'); return true;
      case 'KeyH': body.classList.toggle('bare'); if (body.classList.contains('bare')) toast('Press H to bring the interface back'); return true;
      case 'KeyP': closeSheet(); photo(true); return true;
      case 'BracketLeft': toast(panels.time.nudge(-.5)); return true;
      case 'BracketRight': toast(panels.time.nudge(.5)); return true;
      case 'Escape': if (menu) setMenu(false); else if (sheet) closeSheet(); else if (dock.lastChild) closeDock(dock.lastChild.dataset.k); else return false; return true;
    }
    const n = /^Digit([1-9])$/.exec(c); if (n && !sheet && tripNow?.actions?.[n[1] - 1]) { tripNow.actions[n[1] - 1].act(); return true; }
    return false;
  }

  // ================================================================ panels
  const map = createMap(ctx, travel);
  const panels = {
    time: timePanel(ctx), climate: climatePanel(ctx), places: placesPanel(ctx, pl => travel({ place: pl.id })), settings: settingsPanel(ctx, apply),
    map: { title: 'Section map', el: map.el, open: map.open, update: map.update }, facts: { title: 'About the numbers', el: factsSheet() },
  };
  for (const k in panels) { const q = panels[k];
    q.close = h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => sheet === k ? closeSheet() : closeDock(k) }, 'Close');
    q.box = h('section', { class: `paper ${k}`, 'data-k': k, 'aria-label': q.title, tabindex: -1 }, h('header', {}, h('h2', {}, q.title), q.close), h('div', { class: 'in' }, q.el));
  }
  function toggleSheet(k) { sheet === k ? closeSheet() : openSheet(k); }
  function openSheet(k) {
    const had = input.locked() || relock; closeSheet(true); relock = had; sheet = k; holder.append(panels[k].box); body.classList.add('sheet'); body.dataset.sheet = k; input.clear(); input.unlock();
    panels[k].open?.(); panels[k].box.focus({ preventScroll: true }); panels[k].box.querySelector('.in').scrollTop = 0;
  }
  function closeSheet(quiet) {
    if (!sheet) return; panels[sheet].box.remove(); sheet = null; body.classList.remove('sheet'); delete body.dataset.sheet; input.clear();
    if (!quiet) { if (relock && entered) input.lock(); relock = false; if (!entered) $('aboutlink')?.focus(); }
  }
  function toggleDock(k) { panels[k].box.isConnected ? closeDock(k) : openDock(k); }
  function openDock(k) {
    if (innerWidth < 700 || innerHeight < 520) for (const o of ['time', 'climate']) if (o !== k) closeDock(o);
    if (sheet) closeSheet(); dock.append(panels[k].box); panels[k].open?.(); input.unlock();      // both have controls to click; a click on the view takes the pointer back
    body.classList.toggle('docked', true);
  }
  function closeDock(k) { if (!panels[k].box.isConnected) return; panels[k].box.remove(); body.classList.toggle('docked', !!dock.lastChild); if (k === 'time') panels.time.stop(); if (!dock.lastChild) { if (input.wants() === false && !input.isTouch() && entered && !sheet) input.lock(); } }
  holder.addEventListener('pointerdown', e => { if (e.target === holder) closeSheet(); });

  function photo(on) {
    body.classList.toggle('photo', on); zoom = on ? zoom : 1;
    if (!on) return; photoHint.textContent = input.isTouch() ? 'Tap to leave photo mode' : 'Wheel to zoom, P to leave photo mode'; photoHint.classList.remove('go'); void photoHint.offsetWidth; photoHint.classList.add('go');
  }

  // ================================================================ travel
  /** travel({ place: id }) or travel({ bay, level 0..5, side -1|1 }). Fades out, moves, waits for the bays, fades in. */
  function travel(to) {
    const pl = to.place && PLACES.find(a => a.id === to.place); if (to.place && !pl || leaving) return;
    closeSheet(); let t;
    if (pl) t = { X: pl.X, y: pl.y, z: pl.z, yaw: pl.yaw * D2R, pitch: pl.pitch * D2R, mode: pl.mode || 'walk', name: pl.name, hour: pl.hour, day: pl.day || 80, fov: pl.fov, weather: pl.weather, arrive: pl.arrive };
    else {
      const side = to.side || 1, wet = to.bay < HARBOUR_BAYS && to.level === 0;      // the lift lobby in front of a core is always clear
      t = { X: to.bay * BAY, y: to.level * 100, z: side * (wet ? 80 : 39.5), yaw: -side * 12 * D2R, pitch: .05, mode: 'walk', name: `${levelName(to.level)}, ${((to.bay * BAY - X_WEST) / 1000).toFixed(1)} km` };
    }
    leaving = { ...t, t: 0, moved: false }; input.clear(); toastEl.classList.remove('on'); veil.firstChild.textContent = t.name; veil.classList.add('on');
  }
  function arrive(l) {
    p.mode = 'walk'; p.teleport(l.X, l.y, l.z, l.yaw, l.pitch); if (l.mode === 'drone') { p.mode = 'drone'; } ctx.emit('mode', p.mode);
    zoom = l.fov ? Math.min(1, l.fov / settings.fov) : 1; framed = !!l.fov;
    if (l.hour != null) { panels.time.stop(); ctx.env.day = l.day; ctx.setHour(l.hour); panels.time.sync(); }
    if (l.weather) { ctx.climate?.set?.(l.weather, true); placeWeather = true; } else if (placeWeather) { ctx.climate?.set?.('breezy', true); placeWeather = false; }
  }
  /** Stand the walker on something; fly if this build has no floor here. */
  function settle() {
    if (p.mode !== 'walk') return;
    const ok = (z, x = p.X) => { const g = ctx.chunks.groundAt(x, z, p.y); if (g == null || g < p.y - 5 || ctx.chunks.blocked(x, g, z)) return false; p.X = x; p.z = z; p.y = g; p.vy = 0; return true; };
    if (ok(p.z)) return; const s = Math.sign(p.z) || 1, X = p.X, Z = p.z;
    if (Math.abs(Z) > HALF) { p.y += 4; if (ok(Z)) return; p.y -= 4; }      // out in the desert the ground may be a little higher than the place says
    for (let r = .5; r <= 8; r += .5) for (let a = 0; a < 12; a++) if (ok(Z + r * Math.sin(a * Math.PI / 6), X + r * Math.cos(a * Math.PI / 6))) return;      // beside the bench or bed that is in the way
    const inside = Math.abs(Z) < HALF && X > X_WEST && X < X_EAST, lobbies = () => { for (const dx of [0, 5, -5, 14, -14, 24, -24]) for (const z of [Math.abs(Z), 39.5, 37.6, 41, 30, 28, 80]) if (ok(s * z, X + dx)) return true; return false; };
    if (inside && lobbies()) return; const y = p.y, core = bayAt(X) * BAY;      // the page was reloaded in the middle of a ride: get off at the nearest deck, or the nearest station
    if (y < -20) { const S = STATION_BAYS.reduce((a, b) => Math.abs(b * BAY - X) < Math.abs(a * BAY - X) ? b : a) * BAY; p.y = RAIL_Y + .2; if (ok(7.6, S - 6)) return; }
    else if (inside && y < 600) { p.y = Math.round(Math.max(0, y) / 100) * 100 + .2; for (const z of [39.5, 80]) if (ok(s * z, core)) return; }
    p.y = y;
    p.mode = 'drone'; ctx.emit('mode', 'drone'); if (entered) toast('No floor here, so you are flying');
  }
  function stepTravel(dt) {
    const l = leaving; l.t += dt;
    if (!l.moved) { if (l.t > .38) { arrive(l); l.moved = true; l.t = 0; } return; }
    ctx.chunks.update(p.X, 40);                                  // spend the dark moment building
    const near = !ctx.chunks.root.visible || ctx.chunks.settled(p.X);
    if ((near && l.t > .35) || l.t > 6) { if (!l.arrive) settle(); leaving = null; veil.classList.remove('on'); try { l.arrive?.(ctx.systems, ctx); } catch (e) { ctx.problem?.('place', e); } }
  }

  // ================================================================ dialog, trip, toast
  /** Ask the visitor to pick: options [{ label, sub?, value, disabled? }] -> Promise(value | null) */
  function choose({ title: head, options }) {
    dialog?.done(null); const had = input.locked() || relock; relock = false; closeSheet(true); input.clear(); input.unlock();
    return new Promise(res => {
      let at = Math.max(0, options.findIndex(o => !o.disabled));
      const btns = options.map((o, i) => h('button', { type: 'button', disabled: o.disabled, onclick: () => done(o.value), onpointerenter: () => { if (!o.disabled) focus(i); } },
        h('kbd', {}, i < 9 ? i + 1 : ''), h('span', {}, h('b', {}, o.label), o.sub && h('span', {}, o.sub))));
      const box = h('section', { class: 'paper ask', role: 'dialog', 'aria-modal': 'true', 'aria-label': head }, h('header', {}, h('h2', {}, head), h('button', { type: 'button', class: 'x', onclick: () => done(null) }, 'Cancel')), h('div', { class: 'in list' }, btns));
      const focus = i => { at = i; btns[i]?.focus({ preventScroll: false }); };
      const done = v => { if (!dialog || dialog.box !== box) return; dialog = null; box.remove(); body.classList.remove('sheet'); input.clear(); if (had) input.lock(); res(v ?? null); };
      const key = c => {
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(c); if (n) { const o = options[n[1] - 1]; if (o && !o.disabled) done(o.value); return true; }
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, KeyS: 1, KeyW: -1 }[c];
        if (d) { for (let k = 0, i = at; k < options.length; k++) { i = (i + d + options.length) % options.length; if (!options[i].disabled) { focus(i); break; } } return true; }
        if (c === 'Enter' || c === 'KeyE') { const o = options[at]; if (o && !o.disabled) done(o.value); return true; }
        if (c === 'Escape') { done(null); return true; }
        return c !== 'Tab';
      };
      dialog = { box, done, key }; holder.append(box); body.classList.add('sheet'); focus(at);
    });
  }
  ctx.on('mode', () => { body.classList.toggle('riding', !!p.vehicle); body.classList.toggle('stuck', !!p.vehicle && !p.vehicle.walk); }); ctx.on('teleport', () => body.classList.remove('riding', 'stuck'));
  let tripNow = null, tripSig = '';
  /** Trip readout while riding, or null to hide: { title, detail, note?, progress 0..1, actions:[{label, act}] }.
   *  A long detail without a note is divided after its second sentence: what matters now, then the figures. */
  function trip(info) {
    tripNow = info; if (!info) { if (!tripEl.hidden) tripEl.hidden = true; tripSig = ''; return; }
    if (tripEl.hidden) tripEl.hidden = false; put(tripTitle, info.title || ''); let line = info.detail || '', note = info.note || ''; if (!note && line.length > 64) { const m = /^(.+?\. .+?\.|.+?\.) (.+)$/.exec(line); if (m) { line = m[1]; note = m[2]; } } put(tripDetail, line); put(tripNote, note); tripBar.parentNode.hidden = info.progress == null; tripBar.style.transform = `scaleX(${clamp(info.progress || 0, 0, 1)})`;
    const sig = (info.actions || []).map(a => a.label).join('|'); if (sig === tripSig) return; tripSig = sig;
    tripActs.replaceChildren(...(info.actions || []).map((a, i) => h('button', { type: 'button', onclick: e => { tripNow?.actions?.[i]?.act(); e.currentTarget.blur(); } }, h('kbd', {}, i + 1), a.label)));
  }
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  let toastLeft = 0; function toast(t, secs) { toastEl.textContent = t; toastEl.classList.add('on'); toastLeft = secs || clamp(1.8 + t.length * .05, 2.5, 9); }

  // ================================================================ start
  const about = h('button', { type: 'button', id: 'aboutlink', class: 'text', onclick: () => openSheet('facts') }, 'About the numbers'); title.querySelector('.go').append(about);
  $('enter').addEventListener('click', enter);
  ctx.on('start', () => {
    const r = unpark(), a = PLACES.find(q => q.id === START);
    if (r) { Object.assign(p, r); if (r.day) ctx.env.day = r.day; ctx.setHour(r.hour); } else { Object.assign(p, { X: a.X, y: a.y, z: a.z, yaw: a.yaw * D2R, pitch: a.pitch * D2R, mode: a.mode || 'walk' }); if (!ctx.params.has('t')) ctx.setHour(a.hour); }
  });
  let drift = 0, zoom = 1, prevDrift = 0, framed = false;      // framed: the lens a place asked for, until you move
  function enter() {
    if (!isReady || entered) return; closeSheet(); entered = true; p.yaw -= prevDrift; prevDrift = 0; body.classList.remove('opening'); body.classList.add('in', 'free'); $('enter').blur(); setTimeout(() => { title.hidden = true; }, 900);
    input.lock(); try { ctx.systems.audio?.start?.(); ctx.systems.audio?.resume?.(); } catch {} apply('volume'); ctx.emit('enter');
    if (p.mode === 'drone') ctx.emit('mode', 'drone');
    toast(input.isTouch() ? 'Left thumb walks, right thumb looks. Lifts and shuttles take you up, down and along.' : 'W A S D to walk, mouse to look, E to use lifts and shuttles, M for the map, Esc for the menu', 9);
  }
  function apply(key) { ctx.reduceMotion = settings.still; if (key === 'volume') ctx.systems.audio?.setVolume?.(settings.volume); body.classList.toggle('still', settings.still); }
  apply(); ctx.on('hour', () => { if (panels.time.box.isConnected) panels.time.sync(); });

  // While the bays are being built, draw the scene now and then so the city assembles behind the title.
  let next = 0; const v3 = new ctx.THREE.Vector3();
  function preview() {
    const t0 = performance.now(); if (ctx.shot || !ctx.canDraw || t0 < next || document.hidden) return; const cam = ctx.camera, y = p.y + p.eye;
    fov(); cam.position.set(p.X - ctx.originX, y, p.z); cam.rotation.set(p.pitch, -p.yaw - Math.PI / 2, 0); cam.updateMatrixWorld(); cam.getWorldDirection(v3);
    ctx.U.uInside.value = Math.abs(p.z) < HALF && y < 500 && p.X > X_WEST ? 1 : 0; ctx.U.uCamY.value = y;
    const a = ctx.U.uSkyAmb.value, vis = ctx.U.uInside.value ? .14 + .7 * Math.exp(-Math.max(500 - y, 0) / 170) : 1; ctx.pipeline.exposure = Math.min(9, .62 / Math.pow((a.g + ctx.U.uSunColor.value.g * .1) * vis + .03, .82));
    ctx.shadows.update(cam.position, v3, true); ctx.renderer.info.reset(); ctx.pipeline.render(0); body.classList.add('seen'); performance.mark('line preview drawn');
    const cost = performance.now() - t0; next = cost > 500 ? Infinity : performance.now() + Math.max(350, cost * 6);      // a slow machine gets on with loading instead
  }
  function fov() {
    const cam = ctx.camera, narrow = cam.aspect < 1 ? Math.min(92, 2 * Math.atan(Math.tan(settings.fov * .36 * D2R) / cam.aspect) / D2R) : settings.fov, want = narrow * zoom;
    if (Math.abs(cam.fov - want) > .02) { cam.fov += (want - cam.fov) * (settings.still || !entered ? 1 : .25); cam.updateProjectionMatrix(); }
  }

  ctx.on('ready', () => panels.places.fill());      // world modules have added their own viewpoints by now

  // ================================================================ per frame
  let slow = 0, warned = false, tick = 0, wasNight = null; const built = $('built'), hereEl = $('here');
  const RIDES = { lift: 'In a lift', shuttle: 'On the shuttle', train: 'On the train', escalator: 'On the escalator', 'chandelier lift': 'In the Lantern, the hanging tower', 'water taxi': 'On the water taxi' };
  function where() {
    const X = p.X, y = p.y, z = p.z, along = X > X_WEST && X < X_EAST, inside = along && Math.abs(z) <= HALF + 1 && y < 540, fly = p.mode === 'drone', side = z < 0 ? 'north' : 'south';
    put(high, y < -20 ? `${whole(-y)} m below ground` : `${whole(Math.max(0, y))} m up`);
    if (y < -20) put(lev, y < RAIL_Y - 6 || y > RAIL_Y + 12 ? 'In the rock under the city' : 'Railway, under the city');
    else if (inside) {
      const k = clamp(Math.floor((y + 2) / 100), 0, 5), mid = Math.abs(z) < EDGE, deck = Math.abs(y - k * 100) < 2, ride = p.vehicle?.name;
      if (ride) put(lev, RIDES[ride] || `In the ${ride}`); else if (mid && !fly && k && k < 5 && !deck) put(lev, `Terrace above level ${k}`); else
      put(lev, k === 5 ? mid && !fly ? 'Roof bridge' : y > 508 ? 'Above the roof' : `Open roof, ${side} side` : `${y - k * 100 > 3 ? `Above ${k ? 'level ' + k : 'the canyon floor'}` : k || X > (HARBOUR_BAYS - .5) * BAY ? levelName(k) : 'Quay level'}, ${mid ? fly && k ? 'mid-canyon' : k ? 'on a bridge' : 'mid-canyon' : side + ' side'}`);
    } else if (along) put(lev, y > 500 ? 'Above the roof' : `${whole(Math.abs(z) - HALF)} m ${side} of the wall`);
    else put(lev, X < 0 ? `${((X_WEST - X) / 1000).toFixed(1)} km out from the gateway` : 'Past the eastern end');
    put(far, along ? `${((X - X_WEST) / 1000).toFixed(X < 1e5 ? 2 : 1)} km from the coast, module ${moduleAt(X)}` : 'Outside The Line');
    mini.put(y, z); hereEl.style.left = `${clamp((X - X_WEST) / LENGTH, 0, 1) * 100}%`;
  }
  function update(dt) {
    input.poll(dt); if (settings.still) p.bob = 0; fov();
    if (!entered) { if (!settings.still) { drift += dt; const d = Math.sin(drift * .11) * .06; p.yaw += d - prevDrift; prevDrift = d; } panels.time.tick(dt, false); return; }
    if (leaving) stepTravel(dt); if (framed && !leaving && p.speed > .4) { zoom += (1 - zoom) * Math.min(1, dt * 1.5); if (zoom > .995) { zoom = 1; framed = false; } }
    const b = (p.yaw / D2R + BEARING) % 360, a = b < 0 ? b + 360 : b; card.style.transform = `translate3d(${(-a * PX).toFixed(1)}px,0,0)`;
    if (toastLeft > 0 && (toastLeft -= dt) <= 0) toastEl.classList.remove('on');
    panels.time.tick(dt, panels.time.box.isConnected); if (panels.climate.box.isConnected) panels.climate.update(dt); if (sheet === 'map') map.update();
    if ((tick -= dt) > 0) return; tick = .1; where(); if (p.vehicle) body.classList.toggle('stuck', !p.vehicle.walk);
    const n = sheet || dialog || leaving ? null : ctx.nearest(); if (!!n === prompt.hidden) prompt.hidden = !n; if (n) put(promptText, n.label);
    const dark = ctx.env.night > .5; if (dark !== wasNight) { wasNight = dark; body.classList.toggle('night', dark); }
  }
  // A gentle word if this machine is struggling, once.
  let frames = 0, since = performance.now(); ctx.on('ready', () => { const f = t => { requestAnimationFrame(f); frames++; if (t - since > 4000) { const fps = frames * 1000 / (t - since); frames = 0; since = t; if (!entered || document.hidden || warned || ctx.q.name === 'low') return; slow = fps < 18 ? slow + 1 : 0; if (slow > 2) { warned = true; toast('This is running slowly here. A lower picture quality in Settings (O) will help.', 9); } } }; if (!ctx.shot) requestAnimationFrame(f); });

  if (ctx.shot) { title.hidden = true; body.classList.remove('opening'); }
  window.LINE_UI = { travel, open: openSheet, dock: openDock, enter };
  return {
    progress(f, text) { put($('load'), f > 0 ? `${text} ${Math.round(f * 100)}%` : text); built.style.transform = `scaleX(${clamp(f, 0, 1)})`; if (f > .5) preview(); },
    ready() { isReady = true; settle(); fov(); $('load').hidden = true; $('enter').hidden = false; built.style.transform = 'scaleX(1)'; body.classList.add('seen', 'ready'); if (ctx.shot) enter(); },
    toast, choose, trip, update, travel, openPlace: id => travel({ place: id }), get entered() { return entered; },
  };
}

/** Stills for the build tools: no interface at all. */
function silent(ctx, title) {
  title.hidden = true; document.body.classList.remove('opening'); document.body.classList.add('photo', 'seen');
  ctx.on('start', () => { const a = PLACES.find(q => q.id === START); Object.assign(ctx.player, { X: a.X, y: a.y, z: a.z, yaw: a.yaw * D2R, pitch: a.pitch * D2R, mode: 'walk' }); });
  return { progress(f, text) { if (!f && text) console.error(text); }, ready() {}, toast() {}, async choose({ options }) { return options.find(o => !o.disabled)?.value ?? null; }, trip() {}, update() {}, travel() {} };
}
