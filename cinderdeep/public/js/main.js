// Cinderdeep — UI bootstrap: wires engine, audio, backdrop and the table together.
import * as engine from './engine.js';
import { audio } from './audio.js';
import { createBackground } from './bg.js';
import { cfg } from './ui/anim.js';
import { createTable } from './ui/table.js';
import { initInput } from './ui/input.js';
import { createScreens } from './ui/screens.js';
import { initParticles, clearParticles } from './ui/particles.js';
import { svgFromRows } from './ui/sprites.js';
import { loadSettings, saveSettings, loadRun, clearRun, loadStats, recordRun, loadHall, addToHall } from './ui/store.js';
import { buildStory } from './story.js';

const params = new URLSearchParams(location.search);
const FAST = params.get('fast') === '1';
const MUTE_PARAM = params.get('mute') === '1';
const SEED_PARAM = params.get('seed');

const body = document.body;
const root = document.documentElement;
cfg.speed = FAST ? 0.1 : 1;
root.style.setProperty('--speed', String(cfg.speed));

let settings = loadSettings();
let resolveReady;
const ready = new Promise((r) => { resolveReady = r; });
let inRun = false;

/* ------------------------------------------------------------------ layout */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function layout() {
  const w = innerWidth, h = innerHeight;
  const portrait = w / h < 0.85;
  body.classList.toggle('portrait', portrait);
  body.classList.toggle('landscape', !portrait);
  let u, cw, hcw, gap;
  if (portrait) {
    u = clamp(Math.min(w / 46, h / 82), 6, 10);
    hcw = clamp(Math.min(w * 0.16, h * 0.095), 44, 96);
    gap = u * 1.4;
    const topH = u * 6.4, inspect = u * 3.4;
    const hudH = u * 7.4 + u * 1.1 + hcw * 1.4 + u * 1.6 + u * 1.2;
    const availH = h - topH - inspect - hudH - u * 5.5;
    cw = Math.min((w - u * 2.4 - gap) / 2, (availH - gap) / 2 / 1.4, 230);
  } else {
    u = clamp(Math.min(w / 150, h / 95), 5, 10);
    gap = clamp(w * 0.022, u * 1.5, u * 4);
    const topH = u * 6.8, inspect = u * 4.4, actions = u * 8.5, hudX = u * 9;
    cw = Math.min((w - u * 4 - gap * 3) / 4, 210, (h - topH - inspect - actions - hudX - u * 4) / (1.4 + 1.4 * 0.6));
    hcw = cw * 0.6;
  }
  cw = Math.max(60, Math.floor(cw));
  root.style.setProperty('--u', `${u.toFixed(2)}px`);
  root.style.setProperty('--cw', `${cw}px`);
  root.style.setProperty('--hcw', `${Math.floor(hcw)}px`);
  root.style.setProperty('--gap', `${gap.toFixed(1)}px`);
  document.querySelectorAll('#room .slot').forEach((s, i) => { s.dataset.rot = portrait ? 0 : [-3.5, -1.1, 1.1, 3.5][i]; });
}
layout();

/* ------------------------------------------------------------------- icons */
const ICON = {
  sound: ['...W....', '..WW.W..', 'WWWW..W.', 'WWWW.W.W', 'WWWW.W.W', 'WWWW..W.', '..WW.W..', '...W....'],
  muted: ['...W....', '..WW....', 'WWWW.W.W', 'WWWW..W.', 'WWWW..W.', 'WWWW.W.W', '..WW....', '...W....'],
  gear: ['...WW...', '.W.WW.W.', '..WWWW..', 'WWW..WWW', 'WWW..WWW', '..WWWW..', '.W.WW.W.', '...WW...'],
};
const muteBtn = document.getElementById('btn-mute');
const settingsBtn = document.getElementById('btn-settings');
settingsBtn.innerHTML = svgFromRows(ICON.gear);
function renderMute() {
  const m = audio.isMuted();
  muteBtn.innerHTML = svgFromRows(m ? ICON.muted : ICON.sound);
  muteBtn.setAttribute('aria-pressed', String(m));
  muteBtn.setAttribute('aria-label', m ? 'Unmute (M)' : 'Mute (M)');
}
// lethal skull glyph for action buttons (CSS var)
root.style.setProperty('--skull', `url("data:image/svg+xml,${encodeURIComponent(svgFromRows(['.kkkkk.', 'kwwwwwk', 'wkkwkkw', 'wkkwkkw', 'kwwkwwk', '.kwwwk.', '.wkwkw.'], { w: '#f3e9d2', k: '#140b1f' }).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}")`);

/* ---------------------------------------------------------------- backdrop */
let bg = null;
try {
  bg = createBackground(document.getElementById('bg'), {});
  bg.start();
  bg.setMood('title');
} catch (e) {
  console.warn('[cinderdeep] backdrop unavailable', e);
  bg = null;
}
const bgSafe = bg && {
  setMood: (m) => { try { bg.setMood(m); } catch { /* */ } },
  pulse: (s, c) => { try { if (!cfg.reduced || s > 0.6) bg.pulse(cfg.reduced ? s * 0.5 : s, c); } catch { /* */ } },
  setParams: (p) => { try { bg.setParams(p); } catch { /* */ } },
  setQuality: (q) => { try { bg.setQuality(q); } catch { /* */ } },
};

/* ----------------------------------------------------------------- settings */
function applySettings() {
  cfg.reduced = !!settings.reducedMotion;
  cfg.shake = !!settings.shake;
  body.classList.toggle('no-crt', !settings.crt);
  body.classList.toggle('reduced-motion', cfg.reduced);
  audio.setVolume('music', settings.music);
  audio.setVolume('sfx', settings.sfx);
  audio.setMuted(MUTE_PARAM ? true : !!settings.muted);
  bgSafe?.setQuality(settings.quality);
  bgSafe?.setParams({ speed: cfg.reduced ? 0.15 : 0.5 });
  renderMute();
  if (table?.state) table.reconcile();
}
function changeSettings(patch) {
  settings = { ...settings, ...patch };
  saveSettings(settings);
  applySettings();
}

/* -------------------------------------------------------------------- audio */
let audioReady = false; // audio.init() has been called at least once
let audioDebugBox = null; // ?audiodebug=1 readout: taps on it are not game input
function unlockAudio(e) {
  if (audioDebugBox && e && audioDebugBox.contains(e.target)) return;
  if (audioReady) {
    // The browser can stop audio behind our back (iOS Safari does when the app
    // or tab is backgrounded); any later input is a chance to bring it back.
    if (!audio.isRunning()) audio.wake();
    return;
  }
  audioReady = true;
  audio.init().then(() => {
    applySettings();
    if (inRun) audio.startMusic();
    table?.updateMood();
  }).catch(() => {});
}
// pointerdown starts audio at once for a mouse; a touch only counts as user
// activation when it ends, hence pointerup/touchend/click as well.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  addEventListener(type, unlockAudio, { capture: true, passive: true });
}

function toggleMute() {
  const m = !audio.isMuted();
  audio.setMuted(m);
  if (!MUTE_PARAM) { settings.muted = m; saveSettings(settings); }
  renderMute();
  if (!m) {
    // Turning sound back on is the player telling us they hear nothing, or
    // soon will: if the phone left the audio output dead, this restarts it.
    if (audioReady) audio.repair('sound button');
    audio.sfx('button');
  }
}
muteBtn.addEventListener('click', () => toggleMute());

// ?audiodebug=1: a small live readout of the audio stack, for a screenshot.
if (params.get('audiodebug') === '1') {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:4px;bottom:calc(4px + env(safe-area-inset-bottom));z-index:99999;max-width:min(78vw,330px);' +
    'background:rgba(0,0,0,.78);color:#cfe;font:10px/1.3 ui-monospace,Menlo,monospace;padding:4px 6px;border-radius:4px;white-space:pre-wrap;pointer-events:none';
  const txt = document.createElement('div');
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:6px;margin-top:3px;pointer-events:auto';
  let small = true;
  for (const [label, fn] of [['cycle', () => audio.debugAct('cycle')], ['new ctx', () => audio.debugAct('rebuild')], ['more/less', () => { small = !small; show(); }]]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:inherit;padding:3px 7px;background:#234;color:#cfe;border:1px solid #567;border-radius:3px';
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    bar.append(b);
  }
  box.append(txt, bar);
  document.body.append(box);
  audioDebugBox = box;
  const f = (v, d = 2) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '-');
  const ms = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) + 'ms' : '-');
  const show = () => {
    if (!audioReady) { txt.textContent = 'audio: not started (tap once)'; return; }
    const d = audio.debug(), n = d.n;
    const lines = [
      `ctx ${d.state}  clock ${f(d.rate)}x  out ${f(d.orate)}x  t ${f(d.ct, 1)}`,
      `session ${d.session ? `${d.session.type}/${d.session.state}${d.sessOk ? '' : '(never active)'}` : 'n/a'}  sound ${d.muted ? 'OFF' : 'on'}  music ${d.music ? 'on' : 'off'}`,
      `resume ${n.resume}/${n.resumeOk} cycle ${n.cycle} new ${n.rebuild} stall ${n.stall}  suspect ${d.suspect || '-'}${d.cycling ? '*' : ''}`,
      `last ${d.last ? `${d.last.what}: ${d.last.why}, ${f(d.last.ago / 1000, 0)}s ago` : '-'}`];
    if (!small) {
      lines.push(`sr ${d.sr} lat ${ms(d.base)}/${ms(d.out)} outAge ${d.otAge == null ? '-' : Math.round(d.otAge) + 'ms'} signal ${f(d.raw, 3)} fails ${d.fails}${d.hidden ? ' HIDDEN' : ''}${d.parked ? ' parked' : ''}`,
        ...d.log.slice(-6).map((e) => ` ${f(e.at / 1000, 1).padStart(6)} ${e.what}${e.why ? ' ' + e.why : ''}`));
    }
    txt.textContent = lines.join('\n');
  };
  show();
  setInterval(show, 500);
}
settingsBtn.addEventListener('click', () => { audio.sfx('button'); screens.openSettings(); });

/* -------------------------------------------------------------------- table */
const table = createTable({
  audio,
  bg: bgSafe,
  onEnd: async (ev, state) => {
    clearRun();
    const { stats, newBest } = recordRun(ev);
    const left = [...state.deck, ...state.room.filter(Boolean)].filter((c) => c.type === 'monster').sort((a, b) => b.rank - a.rank);
    let story = null;
    let escapeNo = stats.wins;
    try { escapeNo = Math.max(stats.wins, (Number(loadHall()[0]?.no) || 0) + 1); } catch { /* */ }
    if (ev.result === 'won') {
      try { story = buildStory(state, { score: ev.finalScore }); } catch (e) { console.warn('[cinderdeep] story failed', e); }
      try {
        if (story) addToHall({ no: escapeNo, date: new Date().toISOString(), seed: state.seed, score: ev.finalScore, classic: ev.classicScore, hp: state.hp, story });
      } catch (e) { console.warn('[cinderdeep] hall save failed', e); }
    }
    await new Promise((r) => setTimeout(r, Math.max(30, 650 * cfg.speed)));
    if (table.state !== state) return; // a new run started meanwhile
    inRun = false;
    screens.showEnd(ev, state, { newBest, stats, leftMonsters: left, story, escapeNo });
  },
});

initParticles(document.getElementById('particles'));

function restoreTable() { // undo the victory sequence's table drop
  try { document.getElementById('stage')?.getAnimations().forEach((a) => a.cancel()); } catch { /* */ }
}

const screens = createScreens({
  audio,
  bg: bgSafe,
  getHall: loadHall,
  hasSave: () => !!loadRun(),
  getStats: loadStats,
  getSettings: () => settings,
  isInRun: () => inRun && !!table.state && table.state.status === 'playing',
  onSettingsChange: changeSettings,
  onPlay: () => startRun(),
  onContinue: () => continueRun(),
  onNewRun: () => startRun(),
  onRetry: (seed) => startRun(seed),
  onAbandon: () => { restoreTable(); clearRun(); inRun = false; table.clear(); audio.stopMusic(); bgSafe?.setMood('title'); screens.showTitle(); },
});

initInput({
  table,
  audio,
  onMute: toggleMute,
  onFlee: () => fleeClick(),
  isTableActive: () => inRun && !screens.isShowing() && !screens.isModalOpen(),
});

const fleeBtn = document.getElementById('btn-flee');
function fleeClick() {
  if (!inRun || table.busy || !table.state) return;
  if (!engine.canFlee(table.state)) {
    audio.sfx('error');
    table.wobble(fleeBtn);
    return;
  }
  audio.sfx('button');
  table.request({ type: 'flee' }).catch(() => {});
}
fleeBtn.addEventListener('click', fleeClick);

/* --------------------------------------------------------------------- runs */
function startRun(seed) {
  restoreTable();
  screens.closeModal(true);
  screens.hide();
  clearParticles();
  inRun = true;
  const res = engine.newGame(seed || undefined);
  if (audioReady) audio.startMusic();
  bgSafe?.setMood('calm');
  const p = table.beginRun(res);
  updateUrlSeed(res.state.seed);
  return p.then(() => table.state);
}

function continueRun() {
  const s = loadRun();
  if (!s) { startRun(); return; }
  restoreTable();
  screens.closeModal(true);
  screens.hide();
  inRun = true;
  table.load(s);
  if (audioReady) audio.startMusic();
}

function updateUrlSeed(seed) {
  // keep ?seed in the URL only when the page was opened with one (so a reload replays it)
  if (!SEED_PARAM) return;
  try {
    const u = new URL(location.href);
    u.searchParams.set('seed', seed);
    history.replaceState(null, '', u);
  } catch { /* */ }
}

/* ---------------------------------------------------------------- frame loop */
let ptx = 0, pty = 0, px = 0, py = 0;
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  ptx = (e.clientX / innerWidth - 0.5) * 2;
  pty = (e.clientY / innerHeight - 0.5) * 2;
}, { passive: true });
const roomEl = document.getElementById('room');
const hudEl = document.getElementById('hud');
const bgEl = document.getElementById('bg');
let lastParams = 0;
function frame(now) {
  const tx = cfg.reduced ? 0 : ptx, ty = cfg.reduced ? 0 : pty;
  const nx = px + (tx - px) * 0.06, ny = py + (ty - py) * 0.06;
  if (Math.abs(nx - px) > 0.0005 || Math.abs(ny - py) > 0.0005) {
    px = nx; py = ny;
    roomEl.style.transform = `translate(${(px * 7).toFixed(2)}px, ${(py * 5).toFixed(2)}px)`;
    hudEl.style.transform = `translate(${(px * 3).toFixed(2)}px, ${(py * 2).toFixed(2)}px)`;
    bgEl.style.transform = `translate(${(px * -10).toFixed(2)}px, ${(py * -8).toFixed(2)}px)`;
  }
  if (bgSafe && now - lastParams > 50) {
    lastParams = now;
    bgSafe.setParams({ danger: inRun ? table.danger : 0, energy: audio.getLevel() });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

let resizeT = 0;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { layout(); table.refreshLayout(); }, 60);
});

/* ----------------------------------------------------------------- errors */
addEventListener('error', (e) => { console.warn('[cinderdeep] recovered from error:', e.message); try { if (table.state && !table.busy) table.reconcile(); } catch { /* */ } });
addEventListener('unhandledrejection', (e) => { console.warn('[cinderdeep] unhandled rejection:', e.reason?.message || e.reason); e.preventDefault(); });

/* --------------------------------------------------------------- test hooks */
window.__cinder = {
  getState: () => (table.state ? structuredClone(table.state) : null),
  act: (action) => {
    if (!inRun || !table.state) return Promise.reject(new Error('No run in progress'));
    return table.request(action).then(() => structuredClone(table.state));
  },
  newGame: (seed) => startRun(seed).then(() => structuredClone(table.state)),
  ready,
};

/* -------------------------------------------------------------------- boot */
applySettings();
async function boot() {
  try { await document.fonts?.load?.('20px "Jersey 15"'); } catch { /* */ }
  body.classList.remove('booting');
  if (SEED_PARAM) await startRun(SEED_PARAM);
  else screens.showTitle();
  resolveReady(true);
}
boot();
