// The ?v= queries bust stale module caches (iOS Safari keeps module URLs
// aggressively). Bump the number on every import, here and in the files
// under js/, whenever any of them changes.
import { AudioEngine } from './audio.js?v=17';
import { Autopilot } from './lib/autopilot.js?v=17';
import { Stage } from './lib/stage.js?v=17';
import { SourceMenu, inputs, tidy } from './lib/sourcemenu.js?v=17';
import { CrashGuard } from './lib/crashguard.js?v=17';
import { GLKit, setQuality, qualityUsed } from './lib/glhost.js?v=17';
import { MemeCycle } from './visualizations/gifdance.js?v=17';
import { SpectrumCity } from './visualizations/skyline.js?v=17';
import { LaserHall } from './visualizations/lasers.js?v=17';
import { SolarCorona } from './visualizations/sun.js?v=17';
import { JewelKaleidoscope } from './visualizations/kaleido.js?v=17';
import { HarborFireworks } from './visualizations/fireworks.js?v=17';
import { EventHorizon } from './visualizations/blackhole.js?v=17';
import { SpectreMosaic } from './visualizations/mosaic.js?v=17';
import { LiquidChrome } from './visualizations/chrome.js?v=17';
import { AuroraFjord } from './visualizations/aurora.js?v=17';
import { ParticleSwarm } from './visualizations/swarm.js?v=17';
import { InkStorm } from './visualizations/ink.js?v=17';
import { Slipstream } from './visualizations/slipstream.js?v=17';
import { MonolithRun } from './visualizations/monolith.js?v=17';
import { DropForge } from './visualizations/forge.js?v=17';
import { HeavyWeather } from './visualizations/storm.js?v=17';
import { Movement } from './visualizations/watch.js?v=17';
import { PerpetualMotion } from './visualizations/marble.js?v=17';
import { SpeakerCathedral } from './visualizations/speakers.js?v=17';
import { TheDeep } from './visualizations/deep.js?v=17';
import { FractalCathedral } from './visualizations/cathedral.js?v=17';

/**
 * The app has no start screen and no modes. It opens straight into a random
 * scene, asks for the microphone (or the
 * sound source chosen last time), and moves to another scene every 16 bars
 * for as long as it is open. Skipping back and forth is the only decision
 * left to the viewer, and it never stops the cycle.
 */
const $ = (id) => document.getElementById(id);
const canvas = $('viz-canvas');
// The Stage owns resolution: native-pixel output, a scene canvas the
// visualizations draw into, and the bloom/dither Finisher between them.
const stage = new Stage(canvas);

const visualizations = [
  MemeCycle, SpectrumCity, LaserHall, SolarCorona, JewelKaleidoscope,
  HarborFireworks, EventHorizon, SpectreMosaic,
  LiquidChrome, AuroraFjord, ParticleSwarm, InkStorm, FractalCathedral,
  Slipstream,
  MonolithRun,
  DropForge,
  HeavyWeather,
  Movement,
  PerpetualMotion,
  SpeakerCathedral,
  TheDeep,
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

// What to listen to. `wish` is the input chosen in the menu and is remembered;
// `using` is what is connected, which differs while the chosen one is unplugged
// or while the computer's own sound is shared (that has to be allowed afresh on
// every visit, so it is never remembered).
const MIC = { kind: 'input', id: '', label: '' };
const store = { wish: MIC, delays: {} };
try {
  const s = JSON.parse(localStorage.getItem('source')) || {};
  if (s.wish?.id) store.wish = { kind: 'input', id: String(s.wish.id), label: String(s.wish.label || '') };
  if (s.delays && typeof s.delays === 'object') store.delays = s.delays;
} catch { /* private mode, or nothing saved */ }
const remember = () => { try { localStorage.setItem('source', JSON.stringify(store)); } catch { /* private mode */ } };
let using = MIC;
let attempt = 0;
// delays belong to a source, by name: ids can change between visits
const delayKey = () => (using.kind === 'system' ? 'system' : using.label || 'default');
const delayNow = () => Number(store.delays[delayKey()]) || 0;

let notice = '';
let noticeUntil = 0;
function say(text, seconds = 6) {
  notice = text;
  noticeUntil = performance.now() / 1000 + seconds;
}

/** The chosen input under whatever id it has today, or null if it is away. */
async function locate(wish) {
  const all = await inputs();
  const d = all.find((x) => x.deviceId === wish.id) || (wish.label && all.find((x) => x.label === wish.label));
  return d ? { kind: 'input', id: d.deviceId, label: d.label } : null;
}

/**
 * Listen to `pick`, chosen in the menu, or without one to the remembered
 * input, or failing that to the ordinary microphone. What is playing now keeps
 * driving the visuals until the new source is open.
 */
async function connect(pick) {
  if (!pick && (connecting || (mic && !mic.lost))) return;
  const turn = ++attempt;
  connecting = true;
  problem = 'Allow the microphone to sync the visuals to your music';
  if (!pick && mic) {
    mic.close();
    mic = null;
  }
  const stale = (engine) => turn !== attempt && (engine.close(), true);
  const open = async (source) => {
    const engine = new AudioEngine();
    engine.sensitivity = gain;
    try {
      if (!navigator.mediaDevices) throw new DOMException('', 'SecurityError');
      await engine.init(source);
      return engine;
    } catch (err) {
      engine.close();
      throw err;
    }
  };
  const settle = (engine, source) => {
    if (mic) mic.close();
    mic = engine;
    using = source;
    retryAt = 0;
    mic.delay = delayNow();
    mic.resume();
  };
  let source = pick || store.wish;
  try {
    let engine;
    try {
      engine = await open(source);
    } catch (err) {
      // gone, or known by another id since the last visit
      if (source.kind !== 'input' || !source.id || !['OverconstrainedError', 'NotFoundError', 'NotReadableError', 'AbortError'].includes(err.name)) throw err;
      const now = await locate(source);
      if (turn !== attempt) return;
      if (now && now.id !== source.id) {
        source = now;
        engine = await open(now);
      } else if (pick) throw err;
      else {
        source = MIC;
        engine = await open(MIC);
        // names can only be read once a microphone was allowed: look again
        const back = await locate(store.wish);
        if (back && back.id !== store.wish.id) {
          try {
            const better = await open(back);
            engine.close();
            engine = better;
            source = back;
          } catch { /* the microphone it is */ }
        }
        if (!source.id && !stale(engine)) say(`${tidy(store.wish.label) || 'The chosen input'} is not available. Listening to the microphone`);
      }
    }
    if (stale(engine)) return;
    settle(engine, source);
    if (source.kind === 'input' && (pick || source.id)) {
      store.wish = source;
      remember();
    }
    // the sharing dialog ends full screen: the next click or key restores it
    if (source.kind === 'system' && !isFullscreen()) presented = false;
  } catch (err) {
    if (turn !== attempt) return;
    console.warn('sound source:', err.name, err.message);
    if (pick && mic && !mic.lost) {
      if (err.name === 'NoSoundError') say('No sound was shared. Try again and switch on audio in the sharing window', 9);
      else if (pick.kind !== 'system') say(`${tidy(pick.label) || 'The microphone'} could not be opened`);
      else if (err.name !== 'NotAllowedError') say('This computer’s sound could not be shared');
    } else if (pick?.kind === 'system') {
      problem = err.name === 'NoSoundError' ? 'No sound was shared. Try again and switch on audio in the sharing window' : 'Nothing was shared. Choose a sound source with S';
      hintShown = 0;
      retryAt = Infinity;
    } else if (err.name === 'NotAllowedError') {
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
  } finally {
    if (turn === attempt) {
      connecting = false;
      menu.refresh();
    }
  }
}

/** Something was plugged in or out: go back to the chosen input if it is here. */
async function devicesChanged() {
  menu.refresh();
  if (!mic || mic.lost) connect();
  else if (!connecting && using.kind === 'input' && store.wish.id && using.id !== store.wish.id) {
    const back = await locate(store.wish);
    if (back && !connecting && using.kind === 'input' && !using.id) connect(back);
  }
}

const menu = new SourceMenu($('source-menu'), {
  pick: connect,
  delay(ms) {
    store.delays[delayKey()] = ms;
    if (mic) mic.delay = ms;
    remember();
  },
  state: () => ({
    kind: using.kind,
    id: using.id,
    name: tidy(mic?.track?.label || ''),
    live: !!mic?.live,
    level: mic?.live ? mic.rms : 0,
    delay: delayNow(),
  }),
});

connect();
navigator.permissions?.query({ name: 'microphone' })
  .then((p) => { p.onchange = () => { if (p.state === 'granted') connect(); }; })
  .catch(() => {}); // not every browser can query the microphone
navigator.mediaDevices?.addEventListener?.('devicechange', devicesChanged);

/** Any touch, click or key: enough for a browser to let audio run. */
function unlock() {
  if (mic && !mic.lost) mic.resume();
  else connect();
  hintShown = 0;
  keepAwake();
}

const hint = $('hint');
let hintDelay = 0;
let hintShown = 0;       // seconds it has been up; it bows out after a while
function updateHint(live, dt) {
  // a moment's grace, so a page that is already allowed never flashes it
  hintDelay = live ? 0 : hintDelay + dt;
  const text = performance.now() / 1000 < noticeUntil ? notice
    : live || hintDelay < 1.2 ? ''
    : mic && !mic.lost ? 'Click, tap or press any key to start listening' : problem;
  if (hint.textContent !== text) {
    hint.textContent = text;
    hintShown = 0;
  }
  hintShown += dt;
  hint.classList.toggle('hidden', !text || hintShown > 12);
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
// A scene may ask for a different length with turn(): the memes do.
const failed = new Set();
const guard = new CrashGuard();
// scenes this GPU cannot draw never enter the rotation
const { ok, halfRT } = new GLKit();
visualizations.forEach((v, i) => {
  // the memes have a plain 2D presentation to fall back on
  if ((!ok && !(v instanceof MemeCycle)) || (v instanceof InkStorm && !halfRT)
    || guard.barred(v.constructor.name)) failed.add(i);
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

function show(i) {
  const old = visualizations[current];
  if (i !== current) old?.release?.();
  current = i;
  beats = clock = 0;
  warmed = false;
  // clears residual frame state and hands the quality governor this
  // visualization's remembered render scale
  const key = visualizations[i].constructor.name;
  stage.setKey(key, guard.cap(key));
  guard.enter(key);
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

// ---------- presentation ----------
// The first click or key takes the whole screen (browsers allow it only
// then). Leaving with Esc is respected: after that only F brings it back.
const root = document.documentElement;
let presented = false;
const isFullscreen = () => !!document.fullscreenElement
  || matchMedia('(display-mode: fullscreen)').matches;
function goFullscreen() {
  presented = true;
  root.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else goFullscreen();
}
/** True if this gesture was spent on entering the presentation. */
function present() {
  if (presented || isFullscreen() || !root.requestFullscreen) return false;
  goFullscreen();
  return true;
}
if (!root.requestFullscreen) $('fullscreen-btn').classList.add('hidden'); // iPhone

// The control bar and the cursor stay out of the picture. They appear only
// when the pointer goes to the bottom edge of the screen, or a finger touches
// it there, and leave again by themselves.
let idleTimer = 0;
function wake(e) {
  const y = e.touches ? e.touches[0].clientY : e.clientY;
  if (y < window.innerHeight - 110) {
    // on its way elsewhere: a cursor is useful in a window, never on a stage
    if (!isFullscreen()) showCursor();
    return;
  }
  $('controls').classList.remove('faded');
  showCursor();
}
function showCursor() {
  canvas.style.cursor = 'default';
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    $('controls').classList.add('faded');
    canvas.style.cursor = 'none';
  }, 2000);
}
canvas.style.cursor = 'none';

// ---------- input ----------
$('prev-viz').addEventListener('click', previous);
$('next-viz').addEventListener('click', next);
$('fullscreen-btn').addEventListener('click', toggleFullscreen);
// buttons keep no focus, so Space and Enter always mean "next"
$('controls').addEventListener('click', (e) => e.target.closest('button')?.blur());
$('sensitivity').addEventListener('change', (e) => e.target.blur());
$('source-btn').addEventListener('click', () => menu.toggle());

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  unlock();
  if (menu.open && menu.key(e)) return;
  if (!['Escape', 'f', 'F'].includes(e.key)) present();
  switch (e.key) {
    case 'ArrowRight': case 'PageDown': case ' ': case 'Enter':
      if (!e.repeat) next();
      break;
    case 'ArrowLeft': case 'PageUp': case 'Backspace':
      if (!e.repeat) previous();
      break;
    case 'ArrowUp': setGain(gain + 0.1); break;
    case 'ArrowDown': setGain(gain - 0.1); break;
    case 'f': case 'F': toggleFullscreen(); break;
    case 'b': case 'B': toggleBpm(); break;
    case 'i': case 'I': toggleInfo(); break;
    case 's': case 'S': menu.toggle(); break;
    default: return;
  }
  e.preventDefault();
});

// Click or tap the picture for the next scene, swipe for either direction.
// The first one only opens the presentation (and lets the sound in).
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
  else if (Math.hypot(dx, dy) < 12) {
    if (menu.open) { menu.toggle(false); return; }
    if (!present() && !unlocks) next();
  }
});
document.addEventListener('click', unlock);
document.addEventListener('touchend', unlock);
for (const ev of ['mousemove', 'touchstart']) document.addEventListener(ev, wake, { passive: true });

// ---------- render loop ----------
// Screens that refresh faster than about 80 times a second get every second
// (or third) refresh: an even 60 looks smoother than a wandering 60 to 120,
// and leaves twice the time per frame to spend on fidelity.
const pace = { last: 0, prev: 0, refresh: 1 / 60, seen: [], base: 1 / 60 };
const FASTEST = 1 / 80;
function paced(ts) {
  const gap = ts - pace.prev;
  pace.prev = ts;
  if (gap > 0.002 && gap < 0.1) pace.seen.push(gap);
  if (pace.seen.length >= 60) {
    // the display's interval is the shortest one commonly seen
    const r = pace.seen.sort((a, b) => a - b)[6];
    pace.seen = [];
    pace.refresh = Math.min(1 / 59, r);
    pace.base = pace.refresh * Math.max(1, Math.ceil((FASTEST / pace.refresh) - 0.05));
  }
  if (ts - pace.last < FASTEST - pace.refresh * 0.05) return false;
  pace.last = ts;
  return true;
}

let lastT = performance.now() / 1000;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!paced(ts / 1000) || stage.behind()) return;
  const now = performance.now() / 1000;
  const raw = Math.max(0.001, ts / 1000 - (frame.ts || ts / 1000 - 1 / 60));
  frame.ts = ts / 1000;
  const dt = Math.min(0.1, Math.max(0.001, now - lastT));
  lastT = now;

  if (mic?.lost && !connecting && retryAt < now) {
    retryAt = now + 5;
    if (using.kind === 'system') say(`Sharing stopped. Listening to ${tidy(store.wish.label) || 'the microphone'}`);
    connect();
  } else if (!mic && !connecting && retryAt < now) connect();
  const live = !!mic?.live;
  const audio = live ? mic : autopilot;
  audio.update(now);
  updateHint(live, dt);
  menu.tick(dt);
  if (menu.open) showCursor();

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
  const turn = visualizations[current].turn?.(audio);
  if (beats >= (turn?.beats ?? BEATS_PER_SCENE) || clock > (turn?.seconds ?? SECONDS_PER_SCENE)) next();

  $('level-fill').style.height = `${Math.min(100, (live ? audio.rms : 0) * 320)}%`;
  if (bpmVisible) {
    $('bpm-value').textContent =
      live && audio.bpm > 0 && audio.bpmConfidence > 0.15 ? String(Math.round(audio.bpm)) : '--';
    // subtle pulse on the beat so you can eyeball the lock
    $('bpm-display').style.transform = `scale(${1 + audio.beatPulse * 0.12})`;
    $('bpm-display').style.opacity = String(0.55 + Math.min(0.45, audio.bpmConfidence));
  }

  stage.tick(raw, pace.base, qualityUsed().full);
  setQuality(stage.quality);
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
    const q = qualityUsed();
    $('info-display').textContent =
      `screen ${i.display} · drawn ${q.W ? `${q.W}x${q.H}` : i.scene} · quality ${i.level}/${i.levels} · ${i.fps} fps`;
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
