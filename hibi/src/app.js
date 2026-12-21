(() => {
'use strict';

// ---------------------------------------------------------------- helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
// Markup passed here is built only from this file's own constants and numbers.
// Anything a person typed is always set with textContent.
function svg(markup, cls) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const el = t.content.firstChild;
  if (cls) el.setAttribute('class', cls);
  return el;
}

// A "day" runs from 3am to 3am, so an evening ritual done after midnight
// still belongs to that evening.
const DAY_START_H = 3;
const pad = (n) => String(n).padStart(2, '0');
const fmtDay = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const toDate = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12);
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return fmtDay(d); };
const todayStr = () => { const d = new Date(); if (d.getHours() < DAY_START_H) d.setDate(d.getDate() - 1); return fmtDay(d); };
const nowTod = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

const LOCALE = navigator.language || 'en-US';
const WEEK0 = (() => {
  try {
    const l = new Intl.Locale(LOCALE);
    const wi = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo;
    if (wi && wi.firstDay) return wi.firstDay % 7;
  } catch (e) {}
  return /^en$|-(US|CA|MX|JP|BR|AU|PH|IL|IN|KR|TW|HK|ZA)\b/i.test(LOCALE) ? 0 : 1;
})();
const weekStart = (s) => addDays(s, -((toDate(s).getDay() - WEEK0 + 7) % 7));
const fmt = (o) => new Intl.DateTimeFormat(LOCALE, o);
const F = {
  dow: fmt({ weekday: 'long' }), dowN: fmt({ weekday: 'narrow' }), dowS: fmt({ weekday: 'short' }),
  dm: fmt({ day: 'numeric', month: 'long' }), dmS: fmt({ weekday: 'short', day: 'numeric', month: 'short' }),
  dmo: fmt({ day: 'numeric', month: 'short' }), my: fmt({ month: 'long', year: 'numeric' }), mon: fmt({ month: 'short' }),
  time: fmt({ hour: 'numeric', minute: '2-digit' }),
};
const fmtTod = (t) => F.time.format(new Date(2020, 0, 1, Math.floor(t / 60), t % 60)).replace(/\s?([AP])M/i, (m, a) => ' ' + a.toLowerCase() + 'm');

// ---------------------------------------------------------------- state
const KEY = (location.pathname.match(/^\/k\/([A-Za-z0-9]+)/) || [])[1] || 'local';
const LS = 'hibi:' + KEY + ':';
const load = (k, d) => { try { const v = localStorage.getItem(LS + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) {} };
try { if (KEY !== 'local') localStorage.setItem('hibi:last', KEY); } catch (e) {}

const blank = () => ({ habits: [], checks: {}, settings: {}, notes: [], lastNoteDay: '' });
let S = load('state', null);
let haveState = !!S;
if (!S) S = blank();
const L = Object.assign({ shown: {}, gift: 0, poems: [], hintOff: false, recap: '' }, load('local', {}));
let outbox = load('outbox', []);
const saveS = () => save('state', S);
const saveL = () => save('local', L);

let today = todayStr();
let selDay = today;
let view = 'today';

const active = () => S.habits.filter((x) => !x.archived).sort((a, b) => a.pos - b.pos);
const dailies = () => active().filter((x) => x.perWeek === 7);
const byId = (id) => S.habits.find((x) => x.id === id);
const isDone = (id, day) => !!S.checks[id] && S.checks[id][day] !== undefined;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const habitOp = (x) => ({ t: 'habit', id: x.id, name: x.name, color: x.color, perWeek: x.perWeek, pos: x.pos, createdDay: x.createdDay, archived: x.archived });
const cvar = (i) => 'var(--h' + i + ')';
const cssColor = (i) => getComputedStyle(document.documentElement).getPropertyValue('--h' + i).trim() || '#B8674A';

// ---------------------------------------------------------------- sync
// Every change is applied here first, then queued. The queue survives a
// closed app or a dead connection and is replayed until the server has it.
let flushing = false, retry = 0, retryT = 0, lastPull = 0, gen = 0, loadFailed = false, renderDue = false;
function send(op) {
  gen++;
  outbox.push(op);
  save('outbox', outbox);
  clearTimeout(retryT);
  retryT = setTimeout(flush, 250);
}
async function flush() {
  if (flushing || !outbox.length || KEY === 'local') return !outbox.length;
  flushing = true;
  const batch = outbox.slice(0, 200);
  try {
    const r = await fetch('api/ops', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ops: batch }), keepalive: batch.length < 40 });
    // a server hiccup is retried; a flat refusal is not, or one bad batch would block everything behind it
    if (!r.ok && (r.status >= 500 || r.status === 408 || r.status === 429)) throw new Error('http ' + r.status);
    outbox.splice(0, batch.length);
    save('outbox', outbox);
    retry = 0;
    offline(false);
  } catch (e) {
    retry = Math.min(retry + 1, 6);
    offline(true);
    clearTimeout(retryT);
    retryT = setTimeout(flush, 1500 * Math.pow(2, retry));
  }
  flushing = false;
  if (outbox.length && !retry) return flush();
  return !outbox.length;
}
async function pull() {
  if (KEY === 'local') { haveState = true; return; }
  lastPull = Date.now();
  await flush();
  if (outbox.length) { if (!haveState) { haveState = true; renderAll(); } return; }
  const asked = gen;
  try {
    const r = await fetch('api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    const data = await r.json();
    // Anything done while we were asking makes this answer out of date, even
    // if it has already been sent: it may have been read before that arrived.
    if (outbox.length || asked !== gen) { setTimeout(pull, 2500); return; }
    const next = Object.assign(blank(), data);
    const changed = !haveState || canon(next) !== canon(S);
    S = next;
    haveState = true;
    loadFailed = false;
    saveS();
    offline(false);
    if (changed) { if (typing()) renderDue = true; else renderAll(); }
    recap();
  } catch (e) {
    if (!haveState) { loadFailed = true; renderToday(); setTimeout(() => { if (!haveState) pull(); }, 5000); }
  }
}
// The same state can arrive in a different order; compare what it means, not how it is written.
function canon(st) {
  const keys = (o) => Object.keys(o || {}).sort();
  return JSON.stringify([
    keys(st.settings).map((k) => [k, st.settings[k]]),
    [...st.habits].sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => [x.id, x.name, x.color, x.perWeek, x.pos, x.createdDay, x.archived]),
    keys(st.checks).filter((k) => keys(st.checks[k]).length).map((k) => [k, keys(st.checks[k]).map((d) => [d, st.checks[k][d]])]),
    st.notes, st.lastNoteDay,
  ]);
}
const typing = () => { const a = document.activeElement; return !!a && a.tagName === 'INPUT' && a.type === 'text' && !!a.closest('#v-today'); };
function offline(on) { $('#offline').classList.toggle('on', on && outbox.length > 0); }

// ---------------------------------------------------------------- numbers
const total = (id) => Object.keys(S.checks[id] || {}).length;
function streakDays(id) {
  const c = S.checks[id] || {};
  let d = c[today] !== undefined ? today : addDays(today, -1), n = 0;
  while (c[d] !== undefined) { n++; d = addDays(d, -1); }
  return n;
}
function bestDays(id) {
  let best = 0, run = 0, prev = '';
  for (const d of Object.keys(S.checks[id] || {}).sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}
function weekCount(id, ws) {
  const c = S.checks[id] || {};
  let n = 0;
  for (let i = 0; i < 7; i++) if (c[addDays(ws, i)] !== undefined) n++;
  return n;
}
function streakWeeks(id, target) {
  let ws = weekStart(today), n = 0;
  if (weekCount(id, ws) < target) ws = addDays(ws, -7);
  while (n < 520 && weekCount(id, ws) >= target) { n++; ws = addDays(ws, -7); }
  return n;
}
function bestWeeks(id, target) {
  const days = Object.keys(S.checks[id] || {}).sort();
  if (!days.length) return 0;
  let best = 0, run = 0;
  for (let ws = weekStart(days[0]); ws <= today; ws = addDays(ws, 7)) {
    run = weekCount(id, ws) >= target ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}
const countFrom = (id, from) => Object.keys(S.checks[id] || {}).filter((d) => d >= from && d <= today).length;
const monthCount = (id) => countFrom(id, today.slice(0, 8) + '01');
// How complete a day was: the share of everyday rituals that were done.
function dayFrac(day) {
  const ds = dailies().filter((x) => x.createdDay <= day || isDone(x.id, day));
  if (ds.length) return ds.filter((x) => isDone(x.id, day)).length / ds.length;
  return active().some((x) => isDone(x.id, day)) ? 1 : 0;
}
const dayAny = (day) => S.habits.some((x) => isDone(x.id, day));

// ---------------------------------------------------------------- drawings
const ICON = {
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 8h8M18 8h2M4 16h2M12 16h8"/><circle cx="15" cy="8" r="2.4"/><circle cx="9" cy="16" r="2.4"/></svg>',
  mark: '<svg viewBox="0 0 34 34" aria-hidden="true"><circle class="ring" cx="17" cy="17" r="13.25"/><circle class="fill" cx="17" cy="17" r="14"/><path class="tick" pathLength="20" d="M10.8 17.6l4.4 4.4 8.2-9.6"/></svg>',
  plus: '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="17" cy="17" r="13.25" stroke-dasharray="2.4 4.5" opacity=".8"/><path d="M17 12.4v9.2M12.4 17h9.2"/></svg>',
  chev: '<svg viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 9 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1L1 8l7 7"/></svg>',
  fwd: '<svg viewBox="0 0 9 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l7 7-7 7"/></svg>',
  up: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8l4-4 4 4"/></svg>',
  down: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4"/></svg>',
  share: '<svg viewBox="0 0 16 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1v11M4.6 4.2L8 1l3.4 3.2M4 8H2.5A1.5 1.5 0 0 0 1 9.5v8A1.5 1.5 0 0 0 2.5 19h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 13.5 8H12"/></svg>',
  ck: '<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17"/><path d="M10.4 17.7l4.6 4.6 8.6-10"/></svg>',
  envelope: '<svg viewBox="0 0 160 120" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><rect x="30" y="26" width="100" height="70" rx="7"/><path class="draw" pathLength="100" d="M32 31l48 37 48-37"/><circle class="seal" cx="80" cy="71" r="7.5" fill="var(--accent)" stroke="none"/></svg>',
  crane: '<svg viewBox="0 0 120 80" fill="currentColor" aria-hidden="true"><g transform="translate(120 0) scale(-1 1)"><polygon opacity=".38" points="58,48 96,4 84,50"/><polygon opacity=".8" points="44,50 10,22 36,58"/><polygon opacity=".95" points="10,22 1,34 15,27"/><polygon opacity=".8" points="78,50 116,24 84,58"/><polygon opacity=".58" points="36,58 60,46 84,58 60,72"/><polygon opacity=".95" points="42,51 66,0 78,52"/></g></svg>',
};
function ensoSVG(seal) {
  return '<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><g filter="url(#rough)">' +
    '<path class="draw" pathLength="100" stroke-width="12" d="M104 22A78 78 0 1 1 60 33"/>' +
    '<path class="draw d2" pathLength="100" stroke-width="4" opacity=".5" d="M108 31A69 69 0 1 1 67 39"/></g>' +
    (seal ? '<rect class="seal" x="140" y="142" width="25" height="25" rx="5" fill="var(--accent)" stroke="none"/>' : '') + '</svg>';
}
// A plant that is a little taller, leafier and, eventually, in flower with each tier.
function plantSVG(t) {
  const H = 34 + t * 12, base = 158, sway = 6 + t, n = Math.min(2 + t, 9);
  const f1 = (v) => v.toFixed(1);
  let s = '<svg viewBox="0 ' + (132 - H) + ' 160 ' + (H + 40) + '" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M50 ' + base + 'h60" stroke-width="1.2" opacity=".35"/>' +
    '<path class="draw" pathLength="100" stroke-width="2" d="M80 ' + base + 'C' + (80 - sway) + ' ' + f1(base - H * 0.35) + ' ' + (80 + sway) + ' ' + f1(base - H * 0.65) + ' 80 ' + (base - H) + '"/>';
  for (let i = 0; i < n; i++) {
    const u = 0.16 + 0.74 * ((i + 1) / (n + 1));
    const x = 80 + 3 * sway * u * (1 - u) * (2 * u - 1);
    const y = base - H * (3 * (1 - u) * (1 - u) * u * 0.35 + 3 * (1 - u) * u * u * 0.65 + u * u * u);
    const right = i % 2 === 0;
    const len = 12 + (1 - u) * 13 + t * 0.5;
    const ang = right ? -24 - u * 18 : 204 + u * 18;
    s += '<g transform="translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + f1(ang) + ')"><path class="sprout" style="animation-delay:' + f1(0.55 + i * 0.12) + 's" fill="var(--h1)" stroke="none" d="M0 0Q' + f1(len * 0.5) + ' ' + f1(-len * 0.44) + ' ' + f1(len) + ' 0Q' + f1(len * 0.5) + ' ' + f1(len * 0.44) + ' 0 0Z"/></g>';
  }
  const top = base - H, delay = f1(0.7 + n * 0.12);
  if (t >= 4) {
    const r = 7 + Math.min(t - 4, 5);
    s += '<g class="bloom" style="animation-delay:' + delay + 's" stroke="none">';
    for (let k = 0; k < 5; k++) {
      const a = (k * 72 - 90) * Math.PI / 180;
      s += '<circle cx="' + f1(80 + Math.cos(a) * r * 0.85) + '" cy="' + f1(top + Math.sin(a) * r * 0.85) + '" r="' + f1(r * 0.62) + '" fill="var(--h3)"/>';
    }
    s += '<circle cx="80" cy="' + top + '" r="' + f1(r * 0.36) + '" fill="var(--h4)"/></g>';
  } else {
    s += '<circle class="bloom" style="animation-delay:' + delay + 's" cx="80" cy="' + top + '" r="3" fill="var(--h1)" stroke="none"/>';
  }
  return [s + '</svg>', Math.round((H + 40) * 1.35)];
}
// A cairn: one more stone with each tier; the newest takes the ritual's colour.
function cairnSVG(t, color) {
  const n = Math.min(t + 2, 8), off = [0, 3, -2, 2, -3, 1, -1, 0];
  let y = 158, w = 80, s = '';
  for (let i = 0; i < n; i++) {
    const hh = Math.max(9.5, w * 0.3);
    y -= hh / 2;
    const top = i === n - 1;
    s += '<ellipse class="stone" style="animation-delay:' + (0.15 + i * 0.15).toFixed(2) + 's" cx="' + (80 + off[i]) + '" cy="' + y.toFixed(1) + '" rx="' + (w / 2).toFixed(1) + '" ry="' + (hh / 2).toFixed(1) + '" fill="' + (top ? color : 'currentColor') + '" fill-opacity="' + (top ? 1 : (0.8 - i * 0.07).toFixed(2)) + '"/>';
    y -= hh / 2 - 1;
    w *= 0.8;
  }
  const y0 = Math.floor(y - 14), hgt = 172 - y0;
  return ['<svg viewBox="0 ' + y0 + ' 160 ' + hgt + '" aria-hidden="true"><path d="M34 160h92" stroke="currentColor" stroke-width="1.2" opacity=".35" fill="none" stroke-linecap="round"/>' + s + '</svg>', Math.round(hgt * 1.15)];
}

// ---------------------------------------------------------------- sound
// A soft plucked note. Each ritual done in a day plays the next step of the scale.
const Snd = (() => {
  let ctx = null, out = null;
  const SCALE = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99, 880, 987.77];
  function ready() {
    if (S.settings.sound === false) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        out = ctx.createGain();
        out.gain.value = 0.55;
        out.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function pluck(f, at, vol, dur) {
    const c = ready();
    if (!c) return;
    const t = c.currentTime + (at || 0) + 0.01;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    [[f, 'sine', 1], [f * 2.005, 'triangle', 0.2], [f * 3.01, 'sine', 0.05]].forEach(([freq, type, amt]) => {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.value = freq; og.gain.value = amt;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }
  return {
    prime: ready,
    note: (i) => pluck(SCALE[Math.max(0, Math.min(i, SCALE.length - 1))], 0, 0.17, 1.2),
    off: () => pluck(196, 0, 0.05, 0.3),
    soft: () => { pluck(SCALE[3], 0, 0.09, 1.5); pluck(SCALE[5], 0.15, 0.08, 1.7); },
    chord: () => [0, 2, 3, 5, 7].forEach((n, k) => pluck(SCALE[n], k * 0.12, 0.11, 2)),
  };
})();

// ---------------------------------------------------------------- particles
const FX = (() => {
  const cv = $('#fx'), ctx = cv.getContext('2d');
  let W = 0, H = 0, ps = [], raf = 0, last = 0;
  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', size);
  size();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function season() {
    const m = new Date().getMonth();
    if (m === 11 || m <= 1) return { shape: 'snow', colors: dark() ? ['#F4F6F8', '#D9E0E6'] : ['#B4C0CB', '#CBD4DC', '#9FAEBC'], line: 'A little snow, just for you.' };
    if (m <= 4) return { shape: 'petal', colors: ['#E3B5AF', '#D79F99', '#ECCFCA'], line: 'Petals, just because.' };
    if (m <= 7) return { shape: 'leaf', colors: ['#8FA37C', '#A9B894', '#7D8F6B'], line: 'A breeze through the leaves.' };
    return { shape: 'leaf', colors: ['#C0714F', '#C99B4A', '#A85B3E'], line: 'Leaves, drifting by.' };
  }
  function add(p) {
    if (still) return;
    ps.push(Object.assign({ age: 0, rot: rnd(0, 6.28), vr: rnd(-2.5, 2.5), ph: rnd(0, 6.28), wa: 0, wf: 1, g: 0, drag: 0, a: 1, flip: rnd(1.5, 4) }, p));
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function tick(t) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    ctx.clearRect(0, 0, W, H);
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age > p.life || p.y > H + 40 || p.y < -60) { ps.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt;
      p.x += (p.vx + Math.sin(p.age * p.wf + p.ph) * p.wa) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const fade = Math.min(1, p.age / 0.12) * Math.min(1, (p.life - p.age) / (p.life * 0.4));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, fade * p.a);
      ctx.fillStyle = p.color;
      const s = p.size;
      ctx.beginPath();
      if (p.shape === 'petal') {
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(p.age * p.flip + p.ph)));
        ctx.moveTo(0, -s); ctx.bezierCurveTo(s * 0.95, -s * 0.55, s * 0.7, s * 0.85, 0, s); ctx.bezierCurveTo(-s * 0.7, s * 0.85, -s * 0.95, -s * 0.55, 0, -s);
      } else if (p.shape === 'leaf') {
        ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.cos(p.age * p.flip + p.ph)));
        ctx.moveTo(-s * 1.3, 0); ctx.quadraticCurveTo(0, -s * 0.9, s * 1.3, 0); ctx.quadraticCurveTo(0, s * 0.9, -s * 1.3, 0);
      } else if (p.shape === 'glow') {
        ctx.shadowColor = p.color; ctx.shadowBlur = s * 4;
        ctx.arc(0, 0, s * 0.6, 0, 6.283);
      } else {
        ctx.arc(0, 0, s * 0.6, 0, 6.283);
      }
      ctx.fill();
      ctx.restore();
    }
    if (ps.length) raf = requestAnimationFrame(tick);
    else { raf = 0; ctx.clearRect(0, 0, W, H); }
  }
  return {
    season,
    // a small burst of petals from where the finger landed
    burst(x, y, color) {
      for (let i = 0; i < 11; i++) {
        const a = rnd(-Math.PI, 0) + rnd(-0.5, 0.5), v = rnd(70, 210);
        add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, g: 330, drag: 1.6, life: rnd(0.8, 1.35), size: rnd(2.6, 5.2), color, shape: 'petal', a: rnd(0.5, 0.95) });
      }
    },
    // something seasonal drifting down the whole screen
    fall(n, spread) {
      const se = season();
      for (let i = 0; i < n; i++) {
        add({ age: -rnd(0, spread), x: rnd(-20, W + 20), y: -20, vx: rnd(-12, 12), vy: rnd(48, 105), wa: rnd(14, 44), wf: rnd(0.8, 2.2), life: rnd(5, 8), size: se.shape === 'snow' ? rnd(3, 7.5) : rnd(4, 7.5), color: pick(se.colors), shape: se.shape, a: rnd(0.6, 1), vr: rnd(-1.4, 1.4) });
      }
    },
    // fireflies rising
    rise(n) {
      const col = dark() ? '#E8C46E' : '#C99B4A';
      for (let i = 0; i < n; i++) {
        add({ age: -rnd(0, 1.6), x: rnd(10, W - 10), y: H - rnd(30, 140), vx: rnd(-8, 8), vy: -rnd(26, 64), wa: rnd(10, 30), wf: rnd(1, 2.6), life: rnd(3, 4.6), size: rnd(2.4, 4.4), color: col, shape: 'glow', a: rnd(0.55, 0.95) });
      }
    },
    crane() {
      if (still) return;
      const el = h('div', { class: 'crane' }, svg(ICON.crane));
      el.style.top = rnd(18, 42) + '%';
      document.body.append(el);
      setTimeout(() => el.remove(), 5600);
    },
  };
})();

// ---------------------------------------------------------------- words
const WHISPERS = ['Done. Quietly, beautifully.', 'That’s one for you.', 'Small things, kept.', 'You showed up.', 'A little care goes a long way.', 'Future you says thank you.', 'Steady as moss.', 'Noted, with a bow.', 'One more stone in the garden.', 'Consistency looks good on you.', 'Softly, softly.', 'Well tended.', 'Lovely.', 'Just like that.', 'Another quiet win.', 'Kept.'];
const POEMS = [
  'Morning light\non a clean, quiet face —\nthe day can begin.',
  'Small stones,\none upon another:\nlook, a path.',
  'Rain keeps no ledger,\nyet the moss\nremembers every drop.',
  'Nothing dramatic.\nJust you, again,\nshowing up.',
  'The kettle hums.\nWhat you tend\ntends you back.',
  'Slow river,\npatient river —\nit reaches the sea.',
  'One breath,\none small ritual,\na whole day made softer.',
  'The bamboo grows\nwhile no one watches.\nSo do you.',
  'Evening settles.\nEverything you meant to do,\ndone.',
  'Not perfect —\npresent.\nThat is the practice.',
  'A swept floor,\na folded cloth:\norder, gently.',
  'Petal by petal\nthe branch decides\nto be spring.',
  'Even the moon\ntakes a month\nto become full.',
  'Tea cools slowly.\nNo one here\nis in a hurry.',
  'The garden rests\nunder its quiet weather,\nand still it grows.',
  'You kept a promise\nto yourself today.\nQuietly. Completely.',
  'A lantern lit\nis a small thing,\nand the whole room knows.',
  'Tomorrow will ask again.\nTonight,\nyou have answered.',
  'Water finds its level.\nCare finds\nits rhythm.',
  'The crane does not hurry\nthe folding of its wings.\nNeither should you.',
];
const STREAKS = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365];
const STREAK_COPY = {
  3: ['Three days in a row', 'Something is taking root.'],
  7: ['A full week', 'Seven days. This is becoming yours.'],
  14: ['Two weeks', 'The ritual is finding its shape.'],
  21: ['Twenty-one days', 'They say this is where a habit settles in.'],
  30: ['A month', 'Thirty days of showing up. In bloom.'],
  50: ['Fifty days', 'Quietly remarkable.'],
  75: ['Seventy-five days', 'Most people never get here.'],
  100: ['One hundred days', 'A hundred small promises, kept.'],
  150: ['150 days', 'By now, this is simply who you are.'],
  200: ['200 days', 'Deep roots.'],
  250: ['250 days', 'Steady as the seasons.'],
  300: ['300 days', 'Nearly a full turn of the year.'],
  365: ['A whole year', 'Every single day. Extraordinary.'],
};
const WSTREAKS = [4, 8, 12, 26, 52, 78, 104];
const TOTALS = [10, 25, 50, 100, 150, 200, 300, 365, 500, 750, 1000];
const TOTAL_COPY = { 10: 'Ten times. A small cairn is forming.', 25: 'Twenty-five. Stone upon stone.', 50: 'Fifty times you chose this.', 100: 'One hundred. It stands on its own now.', 365: 'A year’s worth of days.', 500: 'Five hundred. Remarkable.', 1000: 'One thousand. A mountain, made of pebbles.' };

let wT = 0;
function whisper(text) {
  const el = $('#whisper');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(wT);
  wT = setTimeout(() => el.classList.remove('on'), 2700);
}
function nextPoem() {
  if (!L.poems || !L.poems.length) {
    L.poems = POEMS.map((_, i) => i);
    for (let i = L.poems.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L.poems[i], L.poems[j]] = [L.poems[j], L.poems[i]]; }
  }
  const i = L.poems.pop();
  saveL();
  return POEMS[i] || POEMS[0];
}

// ---------------------------------------------------------------- moments
// Full-screen pauses for the things worth pausing for. They queue, so two
// that land on the same tap follow one another.
const Moments = (() => {
  const q = [];
  let busy = false;
  function spec(m) {
    const hb = m.hb;
    switch (m.kind) {
      case 'first':
        return { art: plantSVG(0), kicker: 'A beginning', title: hb.name, body: 'The first of many.\nFrom here on, it’s a single tap.', auto: 6500, sound: Snd.soft };
      case 'streak': {
        const c = STREAK_COPY[m.n] || [m.n + ' days', 'Still going. Still yours.'];
        return { art: plantSVG(Math.min(9, STREAKS.indexOf(m.n) < 0 ? 9 : STREAKS.indexOf(m.n) + 1)), kicker: hb.name, title: c[0], body: c[1], auto: 7000, sound: Snd.chord, fall: 26 };
      }
      case 'weeks':
        return { art: plantSVG(Math.min(9, WSTREAKS.indexOf(m.n) + 3)), kicker: hb.name, title: m.n + ' weeks running', body: 'Week after week, you came back.', auto: 7000, sound: Snd.chord, fall: 26 };
      case 'total':
        return { art: cairnSVG(TOTALS.indexOf(m.n), cssColor(hb.color)), kicker: hb.name, title: m.n + ' times', body: TOTAL_COPY[m.n] || 'Stone upon stone.', auto: 6500, sound: Snd.soft };
      case 'all':
        return { art: ensoSVG(true), kicker: F.dow.format(toDate(today)), title: dailies().length > 1 ? 'All done for today.' : 'Done for today.', body: nextPoem(), cls: 'poem', auto: 11000, sound: Snd.chord, fall: 44 };
      case 'note':
        return { art: [ICON.envelope, 112], kicker: 'A note for you', body: m.note.body, cls: 'note', sound: Snd.soft,
          shown() {
            noteQueued = false;
            S.notes = S.notes.filter((n) => n.id !== m.note.id);
            S.lastNoteDay = today;
            saveS();
            send({ t: 'seen', id: m.note.id, day: today });
          } };
      case 'recap':
        return { art: [ensoSVG(false), 104], kicker: 'Last week', title: plural(m.n, 'check-in'), body: m.lines.join('\n') };
    }
  }
  function next() {
    if (busy || !q.length) return;
    busy = true;
    const sp = spec(q.shift());
    if (!sp) { busy = false; return next(); }
    const [markup, artH] = Array.isArray(sp.art) ? sp.art : [sp.art, 150];
    const art = h('div', { class: 'm-art', style: '--ah:' + artH + 'px' }, svg(markup));
    const card = h('div', { class: 'm-card' }, art,
      h('div', { class: 'm-kicker', text: sp.kicker }),
      sp.title ? h('h2', { class: 'm-title', text: sp.title }) : null,
      h('p', { class: 'm-body' + (sp.cls ? ' ' + sp.cls : ''), text: sp.body }),
      h('div', { class: 'm-ok', text: 'Tap to continue' }));
    const el = h('div', { class: 'moment', role: 'dialog', 'aria-modal': 'true' }, card);
    document.body.append(el);
    const born = Date.now();
    let timer = 0, closed = false;
    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      el.classList.remove('on');
      setTimeout(() => { el.remove(); busy = false; next(); }, 480);
    }
    el.addEventListener('click', () => { if (Date.now() - born > 700) close(); });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.classList.add('on');
      $('#whisper').classList.remove('on');
      if (sp.sound) sp.sound();
      if (sp.fall) FX.fall(sp.fall, 2.6);
      if (sp.shown) sp.shown();
    }));
    if (sp.auto) timer = setTimeout(close, sp.auto);
  }
  return {
    push(m, delay) { q.push(m); setTimeout(next, delay == null ? 750 : delay); },
    get busy() { return busy || q.length > 0; },
  };
})();

// What a tick sets in motion beyond the tick itself.
let noteQueued = false;
function milestones(hb, typed) {
  const out = [];
  const once = (k) => (L.shown[k] ? false : (L.shown[k] = 1));
  const n = total(hb.id);
  let line = '';
  if (n === 1) {
    if (once('first:' + hb.id)) {
      if (S.habits.length === 1) out.push({ kind: 'first', hb });
      else line = 'A new ritual begins.';
    }
  } else if (TOTALS.includes(n) && once('tot:' + hb.id + ':' + n)) out.push({ kind: 'total', hb, n });
  if (hb.perWeek === 7) {
    const s = streakDays(hb.id);
    if ((STREAKS.includes(s) || (s > 365 && s % 100 === 0)) && once('st:' + hb.id + ':' + s + ':' + addDays(today, 1 - s))) {
      if (out.length && out[0].kind === 'total') out.pop();
      out.push({ kind: 'streak', hb, n: s });
    } else if (s >= 2 && Math.random() < 0.35) line = line || s + ' days running.';
  } else if (hb.perWeek > 0) {
    const ws = weekStart(today);
    if (weekCount(hb.id, ws) === hb.perWeek) {
      const w = streakWeeks(hb.id, hb.perWeek);
      if (WSTREAKS.includes(w) && once('ws:' + hb.id + ':' + w + ':' + ws)) out.push({ kind: 'weeks', hb, n: w });
      else line = line || (hb.perWeek === 1 ? 'That’s this week’s, done.' : hb.perWeek + ' of ' + hb.perWeek + ' this week. Done.');
    }
  }
  const ds = dailies();
  if (!typed && ds.length && ds.every((x) => isDone(x.id, today)) && once('all:' + today)) out.push({ kind: 'all' });
  else if (!line && ds.length > 2 && ds.filter((x) => !isDone(x.id, today)).length === 1 && hb.perWeek === 7) line = 'One to go.';
  if (!noteQueued && S.notes.length && S.lastNoteDay !== today) { noteQueued = true; out.push({ kind: 'note', note: S.notes[0] }); }
  for (const k in L.shown) if (k.startsWith('all:') && k < 'all:' + addDays(today, -14)) delete L.shown[k];
  saveL();
  return { out, line };
}
// Now and then, for no reason at all, something nice drifts by.
function gift() {
  L.gift = (L.gift || 0) + 1;
  const due = L.gift >= 7 || (L.gift >= 3 && Math.random() < 0.27);
  if (!due) { saveL(); return false; }
  L.gift = 0;
  const kinds = ['fall', 'crane', 'rise'].filter((k) => k !== L.lastGift);
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  L.lastGift = kind;
  saveL();
  if (kind === 'fall') { FX.fall(34, 2.2); whisper(FX.season().line); }
  else if (kind === 'crane') { FX.crane(); whisper('A paper crane, for luck.'); }
  else { FX.rise(16); whisper('Fireflies came to see.'); }
  return true;
}

// ---------------------------------------------------------------- today
function greeting() {
  const hr = new Date().getHours();
  const part = hr >= 3 && hr < 12 ? 'Good morning' : hr >= 12 && hr < 18 ? 'Good afternoon' : 'Good evening';
  const name = (S.settings.name || '').trim();
  return part + (name ? ', ' + name : '') + '.';
}
function subText(hb) {
  const t = S.checks[hb.id] ? S.checks[hb.id][selDay] : undefined;
  return t === undefined ? '' : t >= 0 ? fmtTod(t) : 'Filled in afterwards';
}
function metaText(hb) {
  if (hb.perWeek === 7) { const s = streakDays(hb.id); return s >= 2 ? s + ' days' : ''; }
  if (hb.perWeek > 0) return weekCount(hb.id, weekStart(today)) + ' of ' + hb.perWeek + ' this week';
  const m = monthCount(hb.id);
  return m ? m + ' this month' : '';
}
function rowEl(hb) {
  const done = isDone(hb.id, selDay);
  const input = h('input', { type: 'checkbox', class: 'vh', switch: true, 'aria-label': hb.name });
  input.checked = done;
  return h('label', { class: 'row' + (done ? ' done' : ''), 'data-id': hb.id, style: '--c:' + cvar(hb.color) },
    input,
    h('span', { class: 'mark' }, svg(ICON.mark), h('span', { class: 'ripple' })),
    h('span', { class: 'txt' }, h('span', { class: 'name', text: hb.name }), h('span', { class: 'sub', text: subText(hb) })),
    h('span', { class: 'meta', text: metaText(hb) }));
}
const rowFor = (id) => $$('#rows .row').find((r) => r.dataset.id === id);

function addForm(placeholder) {
  const input = h('input', { type: 'text', placeholder, maxlength: 60, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', spellcheck: 'false', 'aria-label': 'Add a ritual' });
  const plus = h('button', { type: 'button', class: 'plus', 'aria-label': 'Add' }, svg(ICON.plus));
  const form = h('form', { class: 'add' }, plus, input);
  let added = 0;
  const commit = () => {
    const name = input.value.replace(/\s+/g, ' ').trim();
    if (!name) return false;
    input.value = '';
    form.classList.remove('ready');
    added = Date.now();
    if (document.activeElement === input) input.blur();
    Snd.prime();
    addHabit(name);
    return true;
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!commit()) input.blur(); });
  plus.addEventListener('click', () => { if (!commit() && Date.now() - added > 800) input.focus(); });
  input.addEventListener('input', () => form.classList.toggle('ready', !!input.value.trim()));
  // iOS puts a grey tick of its own above the keyboard, and all it does is close the keyboard.
  // So however the box is left, what was typed is added. Switching to another app leaves the
  // box focused, and then it waits.
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input && !document.hidden) commit(); }, 0));
  plus.addEventListener('mousedown', (e) => e.preventDefault());
  return form;
}

function renderToday() {
  const v = $('#v-today');
  const d = toDate(selDay), list = active();
  v.textContent = '';
  v.append(h('header', { class: 'top' },
    h('div', null, h('div', { class: 'label', text: F.dow.format(d) }), h('h1', { text: F.dm.format(d) })),
    h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: openSettings }, svg(ICON.settings))));
  if (!haveState) {
    if (loadFailed) v.append(h('div', { class: 'empty' },
      h('h2', { text: 'Can’t reach Hibi just now.' }),
      h('p', { text: 'Your rituals are safe. They’ll appear as soon as there’s a connection.' }),
      h('button', { class: 'back', text: 'Try again', onclick: () => pull() })));
    return;
  }
  if (!list.length) {
    v.append(h('div', { class: 'empty' }, svg(ensoSVG(false), 'enso'),
      h('h2', { text: 'Begin with one small thing.' }),
      h('p', { text: 'Type something you did today. After that, it’s a single tap.' }),
      addForm('Evening skincare…')));
    return;
  }
  const greet = h('p', { class: 'greet' });
  if (selDay === today) greet.textContent = greeting();
  else greet.append('Looking back.', h('button', { class: 'back', text: 'Back to today', onclick: () => { selDay = today; renderToday(); } }));
  const week = h('div', { class: 'week', id: 'week' });
  for (let i = 6; i >= 0; i--) {
    const day = addDays(today, -i);
    week.append(h('button', { class: 'day', 'data-day': day }, h('span', { text: F.dowN.format(toDate(day)) }), h('span', { class: 'cks' })));
  }
  week.addEventListener('click', (e) => {
    const b = e.target.closest('.day');
    if (b && b.dataset.day !== selDay) { selDay = b.dataset.day; renderToday(); }
  });
  const rows = h('div', { id: 'rows' }, list.map(rowEl));
  rows.addEventListener('change', (e) => {
    const row = e.target.closest('.row');
    if (row) toggle(row.dataset.id, e.target.checked, row);
  });
  // press and hold a ritual to open its page
  let lp = 0, held = false, sx = 0, sy = 0;
  rows.addEventListener('touchstart', (e) => {
    const row = e.target.closest('.row');
    if (!row) return;
    held = false; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    clearTimeout(lp);
    lp = setTimeout(() => { held = true; openDetail(row.dataset.id); }, 560);
  }, { passive: true });
  rows.addEventListener('touchmove', (e) => { if (Math.abs(e.touches[0].clientX - sx) + Math.abs(e.touches[0].clientY - sy) > 12) clearTimeout(lp); }, { passive: true });
  rows.addEventListener('touchend', () => clearTimeout(lp), { passive: true });
  rows.addEventListener('touchcancel', () => clearTimeout(lp), { passive: true });
  rows.addEventListener('click', (e) => { if (held) { e.preventDefault(); held = false; } }, true);

  v.append(greet, week,
    h('div', { class: 'list-head' }, h('span', { class: 'label', text: 'Rituals' }), h('span', { class: 'count', id: 'count' })),
    rows, addForm('Something new…'));
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (ios && !installed && !L.hintOff) {
    const hint = h('div', { class: 'hint' },
      h('div', null, h('b', { text: 'Keep Hibi one tap away. ' }), 'Press ', svg(ICON.share), ' Share, then “Add to Home Screen”.'),
      h('button', { text: 'Later', onclick: () => { L.hintOff = true; saveL(); hint.remove(); } }));
    v.append(hint);
  }
  updateStrip();
  updateCount();
}
const STRIP_MAX = 9;
// Each day gets one small coloured tick per ritual done. The room for them is kept free
// ahead of time, so the list below does not move when one is added.
function updateStrip(animate) {
  const list = active(), week = $('#week');
  if (!week) return;
  const slots = Math.min(list.length, STRIP_MAX), per = slots <= 4 ? 2 : 3;
  week.style.cssText = '--per:' + per + ';--sz:' + (per === 2 ? 17 : 13) + 'px;--rows:' + Math.ceil(slots / per);
  for (const b of $$('#week .day')) {
    const day = b.dataset.day, box = b.querySelector('.cks');
    b.classList.toggle('sel', day === selDay);
    b.classList.toggle('is-today', day === today);
    const done = list.filter((x) => isDone(x.id, day));
    const sig = done.map((x) => x.id + '.' + x.color).join(' ');
    if (box.dataset.sig === sig) continue;
    box.dataset.sig = sig;
    const dd = toDate(day);
    b.setAttribute('aria-label', F.dow.format(dd) + ' ' + F.dm.format(dd) + ', ' + (done.length ? done.length + ' done' : 'nothing yet'));
    const old = {};
    for (const el of $$('.ck[data-id]', box)) old[el.dataset.id] = el;
    const kids = (done.length > STRIP_MAX ? done.slice(0, STRIP_MAX - 1) : done).map((x) => {
      const el = old[x.id] || h('span', { class: animate ? 'ck in' : 'ck', 'data-id': x.id }, svg(ICON.ck));
      if (old[x.id]) el.classList.remove('in');
      el.style.cssText = '--c:' + cvar(x.color);
      return el;
    });
    if (done.length > STRIP_MAX) kids.push(h('span', { class: 'ck more', text: '+' + (done.length - STRIP_MAX + 1) }));
    if (!done.length) kids.push(h('span', { class: 'ck blank' }));
    box.replaceChildren(...kids);
  }
}
function updateCount() {
  const el = $('#count');
  if (!el) return;
  const list = active();
  el.textContent = list.filter((x) => isDone(x.id, selDay)).length + ' of ' + list.length;
}

function setCheck(hb, day, on) {
  const c = S.checks[hb.id] || (S.checks[hb.id] = {});
  if (on === (c[day] !== undefined)) return false;
  if (on) {
    const live = day === today;
    c[day] = live ? nowTod() : -1;
    if (day < hb.createdDay) { hb.createdDay = day; send(habitOp(hb)); }
    send(live ? { t: 'check', h: hb.id, d: day, on: true, tod: c[day] } : { t: 'check', h: hb.id, d: day, on: true });
  } else {
    delete c[day];
    send({ t: 'check', h: hb.id, d: day, on: false });
  }
  saveS();
  return true;
}
function toggle(id, on, row, typed) {
  const hb = byId(id);
  if (!hb || !setCheck(hb, selDay, on)) return;
  row.classList.toggle('done', on);
  if (on) row.querySelector('.sub').textContent = subText(hb);
  const meta = row.querySelector('.meta'), text = metaText(hb);
  if (meta.textContent !== text) {
    meta.textContent = text;
    meta.classList.remove('tickup');
    if (on && text) { void meta.offsetWidth; meta.classList.add('tickup'); }
  }
  updateStrip(true);
  updateCount();
  if (!on) { Snd.off(); return; }

  row.classList.remove('pop');
  void row.offsetWidth;
  row.classList.add('pop');
  const r = row.querySelector('.mark').getBoundingClientRect();
  FX.burst(r.left + r.width / 2, r.top + r.height / 2, cssColor(hb.color));
  Snd.note(active().filter((x) => isDone(x.id, selDay)).length - 1);
  if (selDay !== today) { whisper('Noted for ' + F.dow.format(toDate(selDay)) + '.'); return; }
  const { out, line } = milestones(hb, typed);
  if (out.length) out.forEach((m) => Moments.push(m));
  else if (line) whisper(line);
  else if (!gift()) whisper(WHISPERS[Math.floor(Math.random() * WHISPERS.length)]);
}
function addHabit(name) {
  let hb = S.habits.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (hb) {
    if (hb.archived) { hb.archived = false; send(habitOp(hb)); }
  } else {
    const used = S.habits.map((x) => x.color);
    let color = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.includes(i));
    if (color === undefined) color = S.habits.length % 8;
    hb = { id: uid(), name, color, perWeek: 7, pos: S.habits.reduce((m, x) => Math.max(m, x.pos), 0) + 1, createdDay: selDay, archived: false };
    S.habits.push(hb);
    send(habitOp(hb));
  }
  saveS();
  let row = rowFor(hb.id);
  if (!$('#rows')) { renderToday(); row = rowFor(hb.id); }
  else if (!row) { row = rowEl(hb); $('#rows').append(row); updateCount(); updateStrip(); }
  row.classList.add('arrive');
  row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (!isDone(hb.id, selDay)) setTimeout(() => {
    const live = rowFor(hb.id);
    if (!live) return;
    live.querySelector('input').checked = true;
    toggle(hb.id, true, live, true);
  }, 480);
}

// ---------------------------------------------------------------- journal
function statLine(hb) {
  const parts = [];
  if (hb.archived) parts.push('Resting', total(hb.id) + ' in all');
  else if (hb.perWeek === 7) { const s = streakDays(hb.id); if (s >= 2) parts.push(s + '-day streak'); parts.push(monthCount(hb.id) + ' this month'); }
  else if (hb.perWeek > 0) { const w = streakWeeks(hb.id, hb.perWeek); parts.push(weekCount(hb.id, weekStart(today)) + ' of ' + hb.perWeek + ' this week'); if (w >= 2) parts.push(w + '-week streak'); }
  else parts.push(monthCount(hb.id) + ' this month', total(hb.id) + ' in all');
  return parts.join(' · ');
}
function renderJournal() {
  const v = $('#v-journal');
  v.textContent = '';
  v.append(h('header', { class: 'top' }, h('div', null, h('div', { class: 'label', text: 'Journal' }), h('h1', { text: 'Your days' }))));
  if (!S.habits.length) { v.append(h('p', { class: 'none', text: 'Your days will gather here once you begin.' })); return; }

  // the last half year, one dot a day
  const weeks = 26, cell = 13, r = 4, top = 17;
  const start = addDays(weekStart(today), -(weeks - 1) * 7);
  let s = '<svg viewBox="0 0 ' + (weeks * cell - 5) + ' ' + (top + 7 * cell - 5) + '" role="img" aria-label="The last six months, one dot a day">';
  let lastM = -1, lastLabel = -9;
  for (let w = 0; w < weeks; w++) {
    const m = toDate(addDays(start, w * 7)).getMonth();
    if (m !== lastM) {
      if (lastM !== -1 && w - lastLabel > 2) { s += '<text x="' + (w * cell) + '" y="8">' + F.mon.format(toDate(addDays(start, w * 7))) + '</text>'; lastLabel = w; }
      lastM = m;
    }
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      if (day > today) continue;
      const cx = w * cell + r, cy = top + d * cell + r, f = dayFrac(day);
      const lvl = f > 0 ? 0.24 + 0.76 * f : dayAny(day) ? 0.24 : 0;
      s += lvl ? '<circle class="d1" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill-opacity="' + lvl.toFixed(2) + '"/>' : '<circle class="d0" cx="' + cx + '" cy="' + cy + '" r="' + (r - 0.5) + '"/>';
      if (day === today) s += '<circle class="dnow" cx="' + cx + '" cy="' + cy + '" r="' + (r + 2.3) + '"/>';
    }
  }
  const sum = (from) => S.habits.reduce((n, x) => n + countFrom(x.id, from), 0);
  const all = S.habits.reduce((n, x) => n + total(x.id), 0);
  const stat = (n, label) => h('div', { class: 'stat' }, h('b', { text: n }), h('span', { text: label }));
  v.append(h('div', { class: 'field' }, svg(s + '</svg>')),
    h('div', { class: 'trio' }, stat(sum(weekStart(today)), 'This week'), stat(sum(today.slice(0, 8) + '01'), 'This month'), stat(all, 'In all')));

  const row = (hb) => {
    const dots = h('span', { class: 'jdots' });
    for (let i = 13; i >= 0; i--) dots.append(h('i', { class: isDone(hb.id, addDays(today, -i)) ? 'on' : '' }));
    return h('button', { class: 'jrow' + (hb.archived ? ' arch' : ''), 'data-id': hb.id, style: '--c:' + cvar(hb.color), onclick: () => openDetail(hb.id) },
      h('span', { class: 'jname' }, h('i'), h('span', { text: hb.name })), dots, svg(ICON.chev, 'chev'),
      h('span', { class: 'jstat', text: statLine(hb) }));
  };
  const resting = S.habits.filter((x) => x.archived);
  v.append(h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Rituals' }), active().map(row)));
  if (resting.length) v.append(h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Resting' }), resting.map(row)));
}

// ---------------------------------------------------------------- sheets
function openSheet(title, onClose) {
  const scrim = h('div', { class: 'scrim' });
  const body = h('div', { class: 'sh-body' });
  const head = h('div', { class: 'sh-head' }, h('span', { class: 'label', text: title }), h('button', { class: 'sh-done', text: 'Done' }));
  const grab = h('div', { class: 'grab' });
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, grab, head, body);
  document.body.append(scrim, sheet);
  requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add('on'); sheet.classList.add('on'); }));
  let closed = false;
  const born = Date.now();
  function close() {
    if (closed) return;
    closed = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    sheet.classList.remove('drag');
    sheet.style.transform = '';
    scrim.classList.remove('on');
    sheet.classList.remove('on');
    setTimeout(() => { scrim.remove(); sheet.remove(); }, 540);
    if (onClose) onClose();
  }
  scrim.addEventListener('click', () => { if (Date.now() - born > 450) close(); });
  head.querySelector('.sh-done').addEventListener('click', close);
  let y0 = null, dy = 0;
  for (const el of [grab, head]) {
    el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; dy = 0; sheet.classList.add('drag'); }, { passive: true });
    el.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
    const end = () => { if (y0 == null) return; y0 = null; sheet.classList.remove('drag'); if (dy > 110) close(); else sheet.style.transform = ''; };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }
  return { body, close };
}
const formRow = (label, control, small) => h('div', { class: 'form-row' }, h('span', null, label, small ? h('small', { text: small }) : null), control);

function openDetail(id) {
  if (!byId(id)) return;
  let ym = today.slice(0, 7), armed = 0;
  const sheet = openSheet('Ritual', () => { renderJournal(); renderToday(); });
  const body = sheet.body;

  function paint(popDay) {
    const hb = byId(id);
    if (!hb) return sheet.close();
    const keep = body.scrollTop;
    body.textContent = '';
    body.style.setProperty('--c', cvar(hb.color));
    const n = total(id), days = Object.keys(S.checks[id] || {}).sort();
    const stat = (v, label) => h('div', { class: 'stat' }, h('b', { text: v }), h('span', { text: label }));
    let trio;
    if (hb.perWeek === 7) trio = [stat(streakDays(id), 'Day streak'), stat(bestDays(id), 'Longest'), stat(n, 'In all')];
    else if (hb.perWeek > 0) trio = [stat(streakWeeks(id, hb.perWeek), 'Week streak'), stat(bestWeeks(id, hb.perWeek), 'Longest'), stat(n, 'In all')];
    else trio = [stat(monthCount(id), 'This month'), stat(countFrom(id, today.slice(0, 4) + '-01-01'), 'This year'), stat(n, 'In all')];
    let sub = n ? 'Since ' + F.dmo.format(toDate(days[0])) : 'Not yet begun';
    if (n && hb.perWeek === 7) {
      const span = Math.min(30, Math.round((toDate(today) - toDate(days[0])) / 864e5) + 1);
      if (span >= 7) sub += ' · ' + Math.round(100 * countFrom(id, addDays(today, 1 - span)) / span) + '% of the last ' + span + ' days';
    }
    body.append(h('h2', { class: 'sh-title', text: hb.name }), h('p', { class: 'sh-sub', text: sub }), h('div', { class: 'trio' }, trio));

    // the month: tap any day up to today to fill it in or clear it
    const d0 = toDate(ym + '-01');
    const lead = (d0.getDay() - WEEK0 + 7) % 7, dim = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
    const grid = h('div', { class: 'cal-grid' });
    for (let i = 0; i < lead; i++) grid.append(h('span'));
    for (let k = 1; k <= dim; k++) {
      const day = ym + '-' + pad(k), fut = day > today, on = isDone(id, day);
      grid.append(h('button', { class: 'cd' + (on ? ' on' : '') + (day === today ? ' now' : '') + (fut ? ' future' : '') + (day === popDay ? ' pop' : ''), 'data-day': day, disabled: fut, 'aria-pressed': on ? 'true' : 'false', 'aria-label': F.dm.format(toDate(day)) }, h('span', { text: k })));
    }
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('.cd');
      if (!b || b.disabled) return;
      const day = b.dataset.day, on = !isDone(id, day);
      setCheck(byId(id), day, on);
      if (on) Snd.note(2); else Snd.off();
      paint(on ? day : '');
    });
    const dow = h('div', { class: 'cal-dow' });
    for (let i = 0; i < 7; i++) dow.append(h('span', { text: F.dowN.format(new Date(2024, 0, 7 + WEEK0 + i, 12)) }));
    const shift = (n) => { const d = new Date(d0.getFullYear(), d0.getMonth() + n, 1, 12); ym = fmtDay(d).slice(0, 7); paint(); };
    body.append(h('section', { class: 'sect' }, h('span', { class: 'label', text: 'When' }),
      h('div', { class: 'cal-head' },
        h('button', { class: 'cal-nav', 'aria-label': 'Earlier month', onclick: () => shift(-1) }, svg(ICON.back)),
        h('div', { class: 'cal-title', text: F.my.format(d0) }),
        h('button', { class: 'cal-nav', 'aria-label': 'Later month', disabled: ym >= today.slice(0, 7), onclick: () => shift(1) }, svg(ICON.fwd))),
      dow, grid, h('p', { class: 'cal-note', text: 'Tap a day to fill it in or clear it.' })));

    if (n) {
      // which days of the week, and what time of day
      const counts = [0, 0, 0, 0, 0, 0, 0];
      for (const d of days) counts[(toDate(d).getDay() - WEEK0 + 7) % 7]++;
      const max = Math.max(...counts, 1);
      const bars = h('div', { class: 'bars' });
      counts.forEach((c, i) => bars.append(h('div', null, h('i', { style: 'height:' + Math.round(100 * c / max) + '%;animation-delay:' + (i * 0.05) + 's' + (c ? '' : ';opacity:.25') }), h('span', { text: F.dowN.format(new Date(2024, 0, 7 + WEEK0 + i, 12)) }))));
      const rhythm = h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Rhythm' }), bars);
      const tods = days.map((d) => S.checks[id][d]).filter((t) => t >= 0);
      if (tods.length) {
        const shiftT = (t) => (t - DAY_START_H * 60 + 1440) % 1440;
        const W = 300;
        let c = '<svg viewBox="0 0 ' + W + ' 40" role="img" aria-label="Times of day"><line x1="0" y1="14" x2="' + W + '" y2="14"/>';
        for (const t of tods.slice(-90)) c += '<circle cx="' + (shiftT(t) / 1440 * W).toFixed(1) + '" cy="14" r="5"/>';
        [[6, '6 am'], [12, 'noon'], [18, '6 pm'], [24, 'midnight']].forEach(([hr, label]) => {
          const x = ((hr - DAY_START_H) / 24) * W;
          c += '<line x1="' + x + '" y1="22" x2="' + x + '" y2="26"/><text x="' + x + '" y="38" text-anchor="middle">' + label.toUpperCase() + '</text>';
        });
        rhythm.append(h('div', { class: 'clock' }, svg(c + '</svg>')));
        if (tods.length >= 3) {
          const sorted = tods.map(shiftT).sort((a, b) => a - b);
          const med = (Math.round(sorted[Math.floor(sorted.length / 2)] / 5) * 5 + DAY_START_H * 60) % 1440;
          rhythm.append(h('p', { class: 'cap', text: 'Usually around ' + fmtTod(med) + '.' }));
        }
      }
      body.append(rhythm);
      const recent = h('ul', { class: 'recent' });
      for (const d of days.slice(-6).reverse()) {
        const t = S.checks[id][d];
        recent.append(h('li', null, h('span', { text: F.dmS.format(toDate(d)) }), h('span', { text: t >= 0 ? fmtTod(t) : '—' })));
      }
      body.append(h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Lately' }), recent));
    }

    // editing
    const change = (fn) => { const x = byId(id); if (!x) return; fn(x); send(habitOp(x)); saveS(); paint(); };
    const name = h('input', { type: 'text', value: hb.name, maxlength: 60, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Name' });
    name.addEventListener('change', () => {
      const v = name.value.replace(/\s+/g, ' ').trim();
      if (!v || S.habits.some((x) => x.id !== id && x.name.toLowerCase() === v.toLowerCase())) { name.value = hb.name; return; }
      change((x) => { x.name = v; });
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    const sw = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
    for (let i = 0; i < 8; i++) sw.append(h('button', { class: 'sw', role: 'radio', 'aria-checked': hb.color === i ? 'true' : 'false', 'aria-label': 'Colour ' + (i + 1), style: '--c:' + cvar(i), onclick: () => change((x) => { x.color = i; }) }));
    const mode = hb.perWeek === 7 ? 'daily' : hb.perWeek > 0 ? 'weekly' : 'free';
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'How often' });
    [['daily', 'Every day', 7], ['weekly', 'Weekly', 2], ['free', 'Whenever', 0]].forEach(([k, label, val]) => {
      seg.append(h('button', { role: 'radio', 'aria-checked': mode === k ? 'true' : 'false', text: label, onclick: () => { if (mode !== k) change((x) => { x.perWeek = val; }); } }));
    });
    const edit = h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Details' }),
      formRow('Name', name), formRow('Colour', sw), formRow('How often', seg));
    if (mode === 'weekly') {
      edit.append(formRow('Each week', h('div', { class: 'step' },
        h('button', { text: '−', 'aria-label': 'Fewer', onclick: () => change((x) => { x.perWeek = Math.max(1, x.perWeek - 1); }) }),
        h('b', { text: hb.perWeek === 1 ? 'once' : hb.perWeek === 2 ? 'twice' : hb.perWeek + ' times' }),
        h('button', { text: '+', 'aria-label': 'More', onclick: () => change((x) => { x.perWeek = Math.min(6, x.perWeek + 1); }) }))));
    }
    edit.append(
      h('div', { class: 'form-row' }, h('button', { class: 'linkish', text: hb.archived ? 'Bring it back' : 'Let it rest for now', onclick: () => change((x) => { x.archived = !x.archived; }) })),
      h('div', { class: 'form-row' }, h('button', { class: 'linkish danger', text: armed ? 'Tap again to delete it and its history' : 'Delete', onclick: () => {
        if (!armed) { armed = 1; paint(); setTimeout(() => { if (armed) { armed = 0; if (byId(id)) paint(); } }, 4000); return; }
        armed = 0;
        S.habits = S.habits.filter((x) => x.id !== id);
        delete S.checks[id];
        send({ t: 'del', id });
        saveS();
        sheet.close();
      } })));
    body.append(edit);
    body.scrollTop = keep;
  }
  paint();
}

function openSettings() {
  const sheet = openSheet('Settings', () => { renderToday(); renderJournal(); });
  const body = sheet.body;
  function paint() {
    body.textContent = '';
    const name = h('input', { type: 'text', value: S.settings.name || '', placeholder: 'Optional', maxlength: 40, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done', 'aria-label': 'Your name' });
    name.addEventListener('change', () => { S.settings.name = name.value.trim(); saveS(); send({ t: 'set', k: 'name', v: S.settings.name }); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    const soundOn = S.settings.sound !== false;
    const sound = h('button', { class: 'toggle', role: 'switch', 'aria-checked': soundOn ? 'true' : 'false', 'aria-label': 'Sounds', onclick: () => {
      S.settings.sound = !soundOn; saveS(); send({ t: 'set', k: 'sound', v: S.settings.sound });
      if (S.settings.sound) Snd.soft();
      paint();
    } });
    body.append(h('h2', { class: 'sh-title', text: 'Settings' }),
      h('section', { class: 'sect' }, h('span', { class: 'label', text: 'You' }),
        formRow('Your name', name), formRow('Sounds', sound, 'Soft notes when you tick something off')));
    const list = active();
    if (list.length > 1) {
      const order = h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Order' }));
      const move = (i, by) => {
        const a = list[i] && byId(list[i].id), b = list[i + by] && byId(list[i + by].id);
        if (!a || !b) return;
        [a.pos, b.pos] = [b.pos, a.pos];
        if (a.pos === b.pos) b.pos -= by * 0.5;
        send(habitOp(a)); send(habitOp(b)); saveS(); paint();
      };
      list.forEach((hb, i) => order.append(h('div', { class: 'form-row' }, h('span', { class: 'name', style: 'flex:1;min-width:0', text: hb.name }),
        h('div', { class: 'order' },
          h('button', { 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, svg(ICON.up)),
          h('button', { 'aria-label': 'Move down', disabled: i === list.length - 1, onclick: () => move(i, 1) }, svg(ICON.down))))));
      body.append(order);
    }
    body.append(h('section', { class: 'sect' }, h('span', { class: 'label', text: 'Your data' }),
      h('div', { class: 'form-row' }, h('a', { class: 'linkish', href: 'api/export.csv', target: '_blank', rel: 'noopener', style: 'text-decoration:none', text: 'Download everything (CSV)' })),
      h('p', { class: 'fine', text: (outbox.length ? plural(outbox.length, 'change') + ' waiting to sync. ' : 'Everything is saved. ') + 'A day here runs from 3 am to 3 am, so a late evening still counts. Press and hold a ritual to open its page.' })));
  }
  paint();
}

// ---------------------------------------------------------------- week in review
function recap() {
  const ws = weekStart(today);
  if (L.recap === ws) return;
  L.recap = ws;
  saveL();
  const from = addDays(ws, -7), to = addDays(ws, -1);
  let n = 0, best = null, bestN = 0, full = 0;
  for (const hb of S.habits) {
    const c = Object.keys(S.checks[hb.id] || {}).filter((d) => d >= from && d <= to).length;
    n += c;
    if (c > bestN) { bestN = c; best = hb; }
  }
  if (!n) return;
  for (let i = 0; i < 7; i++) if (dailies().length && dayFrac(addDays(from, i)) >= 1) full++;
  const lines = [];
  if (full) lines.push(plural(full, 'day') + ' with everything done.');
  if (best) lines.push('Most kept: ' + best.name + '.');
  lines.push('A new week, wide open.');
  Moments.push({ kind: 'recap', n, lines }, 900);
}

// ---------------------------------------------------------------- shell
function renderAll() {
  renderToday();
  if (view === 'journal') renderJournal();
}
function show(tab) {
  view = tab;
  for (const b of $$('.tab')) b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
  const t = $('#v-today'), j = $('#v-journal');
  t.hidden = tab !== 'today';
  j.hidden = tab !== 'journal';
  if (tab === 'journal') renderJournal(); else { selDay = today; renderToday(); }
  const el = tab === 'journal' ? j : t;
  el.scrollTop = 0;
  el.classList.remove('enter');
  void el.offsetWidth;
  el.classList.add('enter');
}
$('.tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b && b.dataset.tab !== view) show(b.dataset.tab); });

function wake() {
  const t = todayStr();
  if (t !== today) {
    if (selDay === today) selDay = t;
    today = t;
    renderAll();
  }
  if (document.visibilityState === 'visible' && Date.now() - lastPull > 60000) pull();
}
document.addEventListener('focusout', () => requestAnimationFrame(() => {
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  if (renderDue && !typing()) { renderDue = false; renderAll(); }
}));
document.addEventListener('visibilitychange', wake);
addEventListener('online', () => { retry = 0; pull(); });
addEventListener('pageshow', wake);
setInterval(wake, 60000);

renderAll();
pull();
if ('serviceWorker' in navigator && KEY !== 'local') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
