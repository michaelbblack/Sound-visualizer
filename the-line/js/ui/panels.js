// The small panels: time, climate, places, settings. Each returns { el, open?(), update?(dt) }.
import { h, s, segmented, clock, whole, clamp } from './dom.js';
import { settings, save, setQuality } from './settings.js';
import { sunAt, sunWords } from './sun.js';
import { miniSection } from './map.js';
import { PLACES } from '../places.js';
import { HEIGHT } from '../config.js';

// ---------------------------------------------------------------- time of day
export function timePanel(ctx) {
  let playing = false, want = null, since = 9, hour = 12;
  const out = h('output', { class: 'big' }), words = h('p', { class: 'say2' }), arc = s('svg', { viewBox: '0 0 240 46', class: 'arc', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const slider = h('input', { type: 'range', min: 0, max: 24, step: .05, 'aria-label': 'Time of day', oninput: () => { stop(); want = +slider.value; show(want); } });
  const play = h('button', { type: 'button', class: 'plain', onclick: () => { playing ? stop() : start(); } }, 'Play the day');
  const start = () => { playing = true; hour = ctx.env.hour; play.textContent = 'Pause'; play.setAttribute('aria-pressed', 'true'); };
  const stop = () => { if (!playing) return; playing = false; play.textContent = 'Play the day'; play.setAttribute('aria-pressed', 'false'); };
  const season = segmented('Time of year', [[355, 'December'], [80, 'March'], [172, 'June']], ctx.env.day, v => { ctx.env.day = +v; drawArc(); want = ctx.env.hour; since = 9; });
  /** The bars show how far down the canyon direct sun reaches through the day. */
  function drawArc() {
    let bars = ''; for (let i = 0; i < 96; i++) { const a = sunAt(ctx.sky, (i + .5) / 4); if (a.depth) bars += `M${(i + .5) * 2.5} 1V${1 + a.depth / HEIGHT * 44}`; }
    arc.replaceChildren(s('rect', { class: 'well', x: 0, y: 1, width: 240, height: 44 }), s('path', { class: 'reach', d: bars }));
  }
  function show(hr) { out.textContent = clock(hr); words.textContent = sunWords(ctx.sky, hr); slider.setAttribute('aria-valuetext', clock(hr)); }
  return {
    title: 'Time of day', stop,
    el: h('div', {}, h('div', { class: 'row' }, out, play), h('div', { class: 'dayscale' }, arc, slider), words, season.el),
    open() { slider.value = ctx.env.hour; season.set(ctx.env.day); drawArc(); show(ctx.env.hour); },
    /** Each change re-bakes the sky, so apply at most about eight a second. */
    tick(dt, visible) {
      since += dt; if (playing) { hour = (hour + dt * .27) % 24; want = hour; }
      if (want == null || since < .13) return; const w = want; want = null; since = 0;
      ctx.setHour(w >= 24 ? 23.999 : w); if (visible) { show(w); if (document.activeElement !== slider || playing) slider.value = w; }
    },
    nudge(d) { stop(); want = (Math.round(((want ?? ctx.env.hour) + d) * 2) / 2 + 24) % 24; return clock(want); },
    sync() { if (document.activeElement !== slider) slider.value = ctx.env.hour; show(ctx.env.hour); },
  };
}

// ---------------------------------------------------------------- climate here
const windWord = v => v < 1.6 ? 'Barely moving' : v < 5.5 ? 'A light breeze' : v < 10.8 ? 'A fresh wind' : v < 17.2 ? 'Hard to walk against' : v < 24.5 ? 'A gale' : 'A storm: dangerous to be out in';
const luxWord = v => v < 5 ? 'Close to dark' : v < 60 ? 'Like a lit street at night' : v < 300 ? 'Like a corridor' : v < 1200 ? 'Like an office' : v < 6000 ? 'Like a dull day outside' : v < 30000 ? 'Bright, open shade' : 'Full desert sun';
const lux2 = v => v < 10 ? v.toFixed(1) : whole(v < 1000 ? Math.round(v / 10) * 10 : Math.round(v / 100) * 100);
export function climatePanel(ctx) {
  const row = name => { const v = h('b'), t = h('span'); return { el: h('div', {}, h('dt', {}, name), h('dd', {}, v, t)), set(a, b) { if (v.textContent !== a) v.textContent = a; if (t.textContent !== b) t.textContent = b; } }; };
  const air = row('Air'), light = row('Light'), sky = row('Open sky'), wind = row('Wind'), wall = row('On the outer wall'), sway = row('Structure');
  const note = h('p', { class: 'say2' }), none = h('p', {}, 'The climate model did not load, so there are no readings.');
  const weather = segmented('Weather', [['calm', 'Calm'], ['breezy', 'Breezy'], ['gale', 'Gale']], 'breezy', v => ctx.climate?.set?.(v));
  const list = h('dl', { class: 'reads' }, [air, light, sky, wind, wall, sway].map(r => r.el));
  ctx.on('climate', n => weather.set(n));
  let wait = 0;
  return {
    title: 'Climate here', el: h('div', {}, weather.el, note, list, none, h('p', { class: 'fine' }, 'A gale takes about 20 seconds to build. Estimates from a simple model, not measurements.')),
    open() { wait = 0; if (ctx.climate?.name) weather.set(ctx.climate.name); },
    update(dt) {
      if ((wait -= dt) > 0) return; wait = .5;
      const r = ctx.climate?.readout?.(); list.hidden = !r; none.hidden = !!r; if (!r) { note.textContent = ''; return; }
      const f = (v, d = 0) => Number.isFinite(v) ? v.toFixed(d) : '?', art = r.artificial || 0, y = Math.max(0, ctx.player.y);
      note.textContent = r.note || '';
      const df = r.feels - r.temp; air.set(`${f(r.temp)} \u00b0C`, `Feels like ${f(r.feels)} \u00b0C${df > 3 ? ', from the sun' : df < -3 ? ', from the wind' : ''}`);
      light.set(`${lux2(r.lux)} lux`, `${luxWord(r.lux)}. ${art > .95 ? 'All of it from lamps' : art > .05 ? `${Math.round(art * 100)}% of it from lamps` : 'All daylight'}`);
      sky.set(`${f(r.skyVisible, r.skyVisible < 10 ? 1 : 0)}%`, !(r.sunHours >= .05) ? 'of the sky dome is in view' : `of the dome. Direct sun for ${r.sunHours < 1.5 ? `${Math.max(5, Math.round(r.sunHours * 12) * 5)} minutes` : `${f(r.sunHours, 1)} hours`} a day`);
      wind.set(`${f(r.wind, 1)} m/s`, `${windWord(r.gustWind)}, now ${f(r.gustWind, 1)} m/s`);
      const q = r.wallPressure * 1000; wall.set(`${whole(Math.round(r.wallForcePerModule))} MN`, `pushing on each 800 m module, the weight of ${whole(Math.round(r.wallForcePerModule * 101.97 / 10) * 10)} tonnes. ${whole(q)} Pa at this height`);
      sway.el.hidden = !Number.isFinite(r.sway); const c = Math.abs(r.sway || 0) * 100; sway.set(c < 1 ? 'Still' : `${whole(c)} cm`, c < 1 ? 'less than 1 cm of sway at this height' : `of sway at ${whole(y)} m up`);
    },
  };
}

// ---------------------------------------------------------------- places
export function placesPanel(ctx, go) {
  const el = h('div', { class: 'places' });
  function fill() {
    const groups = [...new Set(PLACES.map(p => p.group))];
    el.replaceChildren(...groups.map(g => h('section', {}, h('h3', {}, g), h('ul', {}, PLACES.filter(p => p.group === g).map(p => {
      const m = miniSection(44); m.put(p.y, p.z);
      return h('li', {}, h('button', { type: 'button', onclick: () => go(p) }, m.el, h('span', {}, h('b', {}, p.name), p.note && h('span', {}, p.note))));
    })))));
  }
  fill(); return { title: 'Places', el, fill };
}

// ---------------------------------------------------------------- settings
const KEYS = [['W A S D', 'Walk (arrows work too)'], ['Shift', 'Run'], ['Mouse', 'Look; drag if the pointer is free'], ['Wheel', 'Zoom'], ['E', 'Use what is in front of you'], ['F', 'Fly, or land'], ['Space, C', 'Up and down while flying'], ['M', 'Section map'], ['G', 'Places'], ['T', 'Time of day'], ['[ and ]', 'Half an hour earlier or later'], ['K', 'Climate here'], ['I', 'About the numbers'], ['O', 'Settings'], ['H', 'Hide the interface'], ['P', 'Photo mode'], ['Esc', 'Free the pointer, or close']];
export function settingsPanel(ctx, apply) {
  const slide = (label, key, min, max, step, fmt) => { const out = h('output', {}, fmt(settings[key])); const i = h('input', { type: 'range', min, max, step, 'aria-label': label, oninput: () => { settings[key] = +i.value; out.textContent = fmt(settings[key]); save(); apply(key); } }); i.value = settings[key]; return h('label', { class: 'field' }, h('span', {}, label, out), i); };
  const tick = (label, key) => { const i = h('input', { type: 'checkbox', onchange: () => { settings[key] = i.checked; save(); apply(key); } }); i.checked = settings[key]; return h('label', { class: 'check' }, i, label); };
  const q = segmented('Picture quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], ctx.q.name, v => { if (v !== ctx.q.name) setQuality(ctx, v); });
  return { title: 'Settings', el: h('div', {},
    h('div', { class: 'field' }, h('span', {}, 'Picture quality'), q.el, h('p', { class: 'fine' }, 'Changing this reloads the page and brings you back to the same spot.')),
    slide('Field of view', 'fov', 50, 90, 1, v => `${v}\u00b0`), slide('Look sensitivity', 'sens', .3, 2.5, .05, v => `${v.toFixed(2)}x`), slide('Sound', 'volume', 0, 1, .02, v => `${Math.round(v * 100)}%`),
    tick('Invert vertical look', 'invert'), tick('Reduce motion (no head bob, drift or wind shake)', 'still'),
    h('div', { class: 'field' }, h('button', { type: 'button', class: 'plain', onclick: () => ctx.speedTest?.() }, 'Run the speed test'), h('p', { class: 'fine' }, 'Visits twelve places, then holds one for five minutes to see how far this computer slows as it warms. Keep this window in front. The results stay on this page.')),
    h('h3', {}, 'Controls'), h('dl', { class: 'keys' }, KEYS.map(([k, t]) => h('div', {}, h('dt', {}, k), h('dd', {}, t)))),
    h('p', { class: 'fine' }, 'On a touch screen, walk with your left thumb, look with your right, and push the stick past its ring to run. A gamepad works too: A uses, Y flies, B closes, Start opens the map.')) };
}
