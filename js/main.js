// The ?v= queries bust stale module caches (iOS Safari keeps module URLs
// aggressively). Bump the number on every import, here and in the files
// under js/, whenever any of them changes.
import { AudioEngine } from './audio.js?v=4';
import { Autopilot } from './lib/autopilot.js?v=4';
import { Stage } from './lib/stage.js?v=4';
import { GLKit, setRenderScale } from './lib/glhost.js?v=4';
import { SpectrumBars } from './visualizations/bars.js?v=4';
import { Oscilloscope } from './visualizations/oscilloscope.js?v=4';
import { RadialBurst } from './visualizations/radial.js?v=4';
import { PsychedelicFeedback } from './visualizations/plasma.js?v=4';
import { BeatParticles } from './visualizations/particles.js?v=4';
import { StarfieldWarp } from './visualizations/tunnel.js?v=4';
import { MemeCycle } from './visualizations/gifdance.js?v=4';
import { PulseRings } from './visualizations/pulserings.js?v=4';
import { SpectreBloom } from './visualizations/spectre.js?v=4';
import { LiquidChrome } from './visualizations/chrome.js?v=4';
import { AuroraFjord } from './visualizations/aurora.js?v=4';
import { ParticleSwarm } from './visualizations/swarm.js?v=4';
import { InkStorm } from './visualizations/ink.js?v=4';
import { FractalCathedral } from './visualizations/cathedral.js?v=4';

/**
 * The app has no start screen and no modes. It opens straight into a random
 * scene, asks for the microphone, and moves to another scene every 16 bars
 * for as long as it is open. Skipping back and forth is the only decision
 * left to the viewer, and it never stops the cycle.
 */
const $ = (id) => document.getElementById(id);
const canvas = $('viz-canvas');
// The Stage owns resolution: native-pixel output, a scene canvas the
// visualizations draw into, and the bloom/dither Finisher between them.
const stage = new Stage(canvas);

const visualizations = [
  SpectrumBars, Oscilloscope, RadialBurst, PsychedelicFeedback, BeatParticles,
  StarfieldWarp, PulseRings, MemeCycle, SpectreBloom,
  LiquidChrome, AuroraFjord, ParticleSwarm, InkStorm, FractalCathedral,
].map((V) => new V());

// ---------- microphone ----------
// Until the browser lets sound through, the Autopilot drives the scenes, so
// the screen is never waiting on anyone.
const autopilot = new Autopilot();
let mic = null;          // connected AudioEngine, or null
let connecting = false;
let retryAt = 0;         // clock time of the next automatic attempt
let problem = '';        // why there is no microphone, in words
let gain = 1;            // sensitivity, remembered between visits
try { gain = Math.min(3, Math.max(0.3, Number(localStorage.getItem('sensitivity')) || 1)); } catch { /* private mode */ }

async function connect() {
  if (connecting || (mic && !mic.lost)) return;
  connecting = true;
  problem = 'Allow the microphone to sync the visuals to your music';
  if (mic) mic.close();
  mic = null;
  const engine = new AudioEngine();
  engine.sensitivity = gain;
  try {
    if (!navigator.mediaDevices) throw new DOMException('', 'SecurityError');
    await engine.initMic();
    mic = engine;
    mic.resume();
  } catch (err) {
    engine.close();
    console.warn('microphone:', err.name, err.message);
    if (err.name === 'NotAllowedError') {
      // asking again by itself would nag; a click, a key or a change in the
      // site's permission (watched below) tries again
      problem = 'Microphone blocked. Allow it in the browser’s site settings';
      retryAt = Infinity;
    } else if (err.name === 'SecurityError') {
      problem = 'The microphone needs a secure (https) address';
      retryAt = Infinity;
    } else {
      problem = 'No microphone found. Connect one and it will be picked up';
      retryAt = performance.now() / 1000 + 5;
    }
  }
  connecting = false;
}
connect();
navigator.permissions?.query({ name: 'microphone' })
  .then((p) => { p.onchange = () => { if (p.state === 'granted') connect(); }; })
  .catch(() => {}); // not every browser can query the microphone
navigator.mediaDevices?.addEventListener?.('devicechange', connect);

/** Any touch, click or key: enough for a browser to let audio run. */
function unlock() {
  if (mic && !mic.lost) mic.resume();
  else connect();
  keepAwake();
}

const hint = $('hint');
let hintDelay = 0;
function updateHint(live, dt) {
  // a moment's grace, so a page that is already allowed never flashes it
  hintDelay = live ? 0 : hintDelay + dt;
  const text = live || hintDelay < 1.2 ? ''
    : mic && !mic.lost ? 'Click, tap or press any key to start listening' : problem;
  if (hint.textContent !== text) hint.textContent = text;
  hint.classList.toggle('hidden', !text);
}

// ---------- keep the display on ----------
let lock = null;
async function keepAwake() {
  if (lock || document.hidden || !navigator.wakeLock) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch { lock = null; }
}
keepAwake();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (mic) mic.resume();
  keepAwake();
});

// ---------- the running order ----------
// A shuffled bag: every scene is seen once before any repeats. `history`
// lets Left walk back through what was shown and Right return.
const BEATS_PER_SCENE = 64;    // 16 bars, about 30 s of house
const SECONDS_PER_SCENE = 50;  // when no beat is found
const failed = new Set();
// scenes this GPU cannot draw never enter the rotation
const { ok, halfRT } = new GLKit();
visualizations.forEach((v, i) => {
  const gpu = [LiquidChrome, AuroraFjord, ParticleSwarm, InkStorm, FractalCathedral].some((V) => v instanceof V);
  if ((gpu && !ok) || (v instanceof InkStorm && !halfRT)) failed.add(i);
});
let bag = [];
const history = [];
let pos = -1;

function deal() {
  if (!bag.length) {
    bag = visualizations.map((_, i) => i).filter((i) => !failed.has(i));
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    // the seam between two bags must not show the same scene twice running
    if (bag.length > 1 && bag[bag.length - 1] === history[history.length - 1]) bag.unshift(bag.pop());
  }
  return bag.pop();
}

let current = -1;
let beats = 0;
let clock = 0;
let warmed = false;
let fadeTimer = 0;
let titleTimer = 0;

function show(i) {
  const old = visualizations[current];
  if (i !== current) old?.release?.();
  current = i;
  beats = clock = 0;
  warmed = false;
  // clears residual frame state and hands the quality governor this
  // visualization's remembered render scale
  stage.setKey(i);
  $('viz-title').textContent = visualizations[i].name;
  $('viz-title').classList.add('show');
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => $('viz-title').classList.remove('show'), 2200);
}

/** Dip through black to wherever `pos` points; repeated skips coalesce. */
function transition() {
  beats = clock = 0;
  if (fadeTimer) return;
  canvas.classList.add('out');
  fadeTimer = setTimeout(() => {
    fadeTimer = 0;
    if (history[pos] !== current) show(history[pos]);
    canvas.classList.remove('out');
  }, 190);
}

/** Make sure there is an entry after the current one. */
function lineUp() {
  if (pos + 1 < history.length) return;
  history.push(deal());
  if (history.length > 60) {
    history.shift();
    pos--;
  }
}

function next() {
  lineUp();
  pos++;
  transition();
}

function previous() {
  if (pos <= 0) return;
  pos--;
  transition();
}

lineUp();
pos = 0;
show(history[0]);

// ---------- on-screen extras ----------
let bpmVisible = false;
function toggleBpm() {
  bpmVisible = !bpmVisible;
  $('bpm-display').classList.toggle('hidden', !bpmVisible);
}
// Render-info readout (I): what resolution the picture is actually drawn at
let infoVisible = false;
function toggleInfo() {
  infoVisible = !infoVisible;
  $('info-display').classList.toggle('hidden', !infoVisible);
}

function setGain(v) {
  gain = Math.min(3, Math.max(0.3, v));
  $('sensitivity').value = gain;
  if (mic) mic.sensitivity = gain;
  try { localStorage.setItem('sensitivity', String(gain)); } catch { /* private mode */ }
}
setGain(gain);
$('sensitivity').addEventListener('input', (e) => setGain(Number(e.target.value)));

const root = document.documentElement;
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else root.requestFullscreen?.().catch(() => {});
}
if (!root.requestFullscreen) $('fullscreen-btn').classList.add('hidden'); // iPhone

let idleTimer = 0;
function wake() {
  $('controls').classList.remove('faded');
  canvas.style.cursor = 'default';
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    $('controls').classList.add('faded');
    canvas.style.cursor = 'none';
  }, 2500);
}

// ---------- input ----------
$('prev-viz').addEventListener('click', previous);
$('next-viz').addEventListener('click', next);
$('fullscreen-btn').addEventListener('click', toggleFullscreen);
// buttons keep no focus, so Space and Enter always mean "next"
$('controls').addEventListener('click', (e) => e.target.closest('button')?.blur());
$('sensitivity').addEventListener('change', (e) => e.target.blur());

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  unlock();
  switch (e.key) {
    case 'ArrowRight': case 'PageDown': case ' ': case 'Enter':
      if (!e.repeat) next();
      break;
    case 'ArrowLeft': case 'PageUp': case 'Backspace':
      if (!e.repeat) previous();
      break;
    case 'ArrowUp': setGain(gain + 0.1); wake(); break;
    case 'ArrowDown': setGain(gain - 0.1); wake(); break;
    case 'f': case 'F': toggleFullscreen(); break;
    case 'b': case 'B': toggleBpm(); break;
    case 'i': case 'I': toggleInfo(); break;
    default: return;
  }
  e.preventDefault();
});

// Click or tap the picture for the next scene, swipe for either direction.
// The first one, if the browser is still holding sound back, only unlocks it.
let down = null;
canvas.addEventListener('pointerdown', (e) => {
  down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, unlocks: connecting || (!!mic && !mic.live) } : null;
});
canvas.addEventListener('pointercancel', () => { down = null; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || !e.isPrimary) return;
  const dx = e.clientX - down.x;
  const dy = e.clientY - down.y;
  const { unlocks } = down;
  down = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) dx > 0 ? previous() : next();
  else if (Math.hypot(dx, dy) < 12 && !unlocks) next();
});
document.addEventListener('click', unlock);
document.addEventListener('touchend', unlock);
for (const ev of ['mousemove', 'touchstart']) document.addEventListener(ev, wake, { passive: true });
wake();

// ---------- render loop ----------
let lastT = performance.now() / 1000;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, Math.max(0.001, now - lastT));
  lastT = now;

  if (mic?.lost && !connecting && retryAt < now) {
    retryAt = now + 5;
    connect();
  } else if (!mic && !connecting && retryAt < now) connect();
  const live = !!mic?.live;
  const audio = live ? mic : autopilot;
  audio.update(now);
  updateHint(live, dt);

  // ---- move on every 16 bars; get the next scene's shaders and files
  // ready beforehand so it appears instantly ----
  clock += dt;
  if (audio.beat) beats++;
  if (!warmed && clock > 3) {
    warmed = true;
    lineUp();
    try {
      visualizations[history[pos + 1]].warm?.(stage.w, stage.h);
    } catch (err) { console.warn(err); } // draw() will report it
  }
  if (beats >= BEATS_PER_SCENE || clock > SECONDS_PER_SCENE) next();

  $('level-fill').style.height = `${Math.min(100, (live ? audio.rms : 0) * 320)}%`;
  if (bpmVisible) {
    $('bpm-value').textContent =
      live && audio.bpm > 0 && audio.bpmConfidence > 0.15 ? String(Math.round(audio.bpm)) : '--';
    // subtle pulse on the beat so you can eyeball the lock
    $('bpm-display').style.transform = `scale(${1 + audio.beatPulse * 0.12})`;
    $('bpm-display').style.opacity = String(0.55 + Math.min(0.45, audio.bpmConfidence));
  }

  stage.tick(dt);
  setRenderScale(stage.renderScale);
  const viz = visualizations[current];
  const ctx = stage.ctx;
  ctx.save();
  try {
    viz.draw({
      ctx,
      audio,
      w: stage.w,
      h: stage.h,
      u: stage.u, // unit scale: 1 at 1080p, 2 at 4K — multiply pixel sizes by it
      dt,
      t: now,
    });
  } catch (err) {
    // nobody is watching the console at a party: drop the scene, carry on
    console.error(`${viz.name} failed and was taken out of the rotation:`, err);
    if (failed.size < visualizations.length - 2 && !failed.has(current)) {
      failed.add(current);
      bag = bag.filter((i) => !failed.has(i));
      for (let i = history.length - 1; i >= 0; i--) {
        if (failed.has(history[i])) {
          history.splice(i, 1);
          if (i <= pos) pos--;
        }
      }
      next();
    }
  }
  ctx.restore();
  stage.present(viz.fx, now);
  if (infoVisible) {
    const i = stage.info();
    $('info-display').textContent = `${i.display} · render ${Math.round(i.scale * 100)}% · ${i.fps} fps`;
  }
}
requestAnimationFrame(frame);

// Debug handle (e.g. check __viz.audio.autoGain / .rms from the console)
window.__viz = {
  visualizations, stage, history,
  get audio() { return mic || autopilot; },
  get live() { return !!mic?.live; },
  get current() { return visualizations[current].name; },
};
