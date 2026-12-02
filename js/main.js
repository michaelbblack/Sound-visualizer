// The ?v= queries bust stale module caches (iOS Safari keeps module URLs
// aggressively). Bump the number on every import, here and in the files
// under js/, whenever any of them changes.
import { AudioEngine } from './audio.js?v=3';
import { Stage } from './lib/stage.js?v=3';
import { SpectrumBars } from './visualizations/bars.js?v=3';
import { Oscilloscope } from './visualizations/oscilloscope.js?v=3';
import { RadialBurst } from './visualizations/radial.js?v=3';
import { PsychedelicFeedback } from './visualizations/plasma.js?v=3';
import { BeatParticles } from './visualizations/particles.js?v=3';
import { StarfieldWarp } from './visualizations/tunnel.js?v=3';
import { MemeCycle } from './visualizations/gifdance.js?v=3';
import { PulseRings } from './visualizations/pulserings.js?v=3';
import { SpectreBloom } from './visualizations/spectre.js?v=3';

const canvas = document.getElementById('viz-canvas');
// The Stage owns resolution: native-pixel output, a scene canvas the
// visualizations draw into, and the bloom/dither Finisher between them.
const stage = new Stage(canvas);
const audio = new AudioEngine();

const visualizations = [
  new SpectrumBars(),
  new Oscilloscope(),
  new RadialBurst(),
  new PsychedelicFeedback(),
  new BeatParticles(),
  new StarfieldWarp(),
  new PulseRings(),
  new MemeCycle(),
  new SpectreBloom(),
];
let current = 0;

// ---------- UI elements ----------
const startOverlay = document.getElementById('start-overlay');
const startError = document.getElementById('start-error');
const controls = document.getElementById('controls');
const vizSelect = document.getElementById('viz-select');
const vizTitle = document.getElementById('viz-title');
const sensitivity = document.getElementById('sensitivity');
const levelFill = document.getElementById('level-fill');
const bpmDisplay = document.getElementById('bpm-display');
const bpmValue = document.getElementById('bpm-value');

// Render-info readout (I): what resolution the picture is actually drawn at
const infoDisplay = document.getElementById('info-display');
let infoVisible = false;
function toggleInfo() {
  infoVisible = !infoVisible;
  infoDisplay.classList.toggle('hidden', !infoVisible);
}

let bpmVisible = false;
function toggleBpm() {
  bpmVisible = !bpmVisible;
  bpmDisplay.classList.toggle('hidden', !bpmVisible);
}

visualizations.forEach((v, i) => {
  const opt = document.createElement('option');
  opt.value = i;
  opt.textContent = v.name;
  vizSelect.appendChild(opt);
});

// ---- shuffle mode: hop to a random visualization every 16 bars ----
let shuffle = false;
let shuffleBeats = 0;
let shuffleClock = 0;
function toggleShuffle() {
  shuffle = !shuffle;
  document.getElementById('shuffle-btn').classList.toggle('active', shuffle);
  shuffleBeats = 0;
  shuffleClock = 0;
}
function shuffleTick(dt) {
  if (!shuffle) return;
  if (audio.beat) shuffleBeats++;
  shuffleClock += dt;
  // 64 beats = 16 bars (~30s at 128 BPM); clock is the no-beats fallback
  if (shuffleBeats >= 64 || shuffleClock > 40) {
    let next = current;
    while (next === current && visualizations.length > 1) {
      next = Math.floor(Math.random() * visualizations.length);
    }
    setVisualization(next);
  }
}

let titleTimer = null;
function setVisualization(i) {
  shuffleBeats = 0;
  shuffleClock = 0;
  current = (i + visualizations.length) % visualizations.length;
  vizSelect.value = current;
  // Clear any residual frame state when switching, and hand the quality
  // governor this visualization's remembered render scale
  stage.setKey(current);
  vizTitle.textContent = visualizations[current].name;
  vizTitle.classList.remove('hidden');
  vizTitle.classList.add('show');
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => vizTitle.classList.remove('show'), 1800);
}

vizSelect.addEventListener('change', () => setVisualization(Number(vizSelect.value)));
document.getElementById('prev-viz').addEventListener('click', () => setVisualization(current - 1));
document.getElementById('next-viz').addEventListener('click', () => setVisualization(current + 1));
sensitivity.addEventListener('input', () => (audio.sensitivity = Number(sensitivity.value)));

// ---------- fullscreen ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
document.getElementById('fullscreen-btn').addEventListener('click', toggleFullscreen);
document.getElementById('bpm-btn').addEventListener('click', toggleBpm);
document.getElementById('shuffle-btn').addEventListener('click', toggleShuffle);
canvas.addEventListener('dblclick', toggleFullscreen);

// ---------- keyboard ----------
let controlsHidden = false;
document.addEventListener('keydown', (e) => {
  if (startOverlay && !startOverlay.classList.contains('hidden')) return;
  switch (e.key) {
    case 'ArrowRight': setVisualization(current + 1); break;
    case 'ArrowLeft': setVisualization(current - 1); break;
    case 'f': case 'F': toggleFullscreen(); break;
    case 'b': case 'B': toggleBpm(); break;
    case 's': case 'S': toggleShuffle(); break;
    case 'i': case 'I': toggleInfo(); break;
    case 'h': case 'H':
      controlsHidden = !controlsHidden;
      controls.classList.toggle('hidden', controlsHidden);
      break;
    default: {
      // Number keys jump straight to a visualization
      const n = Number(e.key);
      if (n >= 1 && n <= visualizations.length) setVisualization(n - 1);
    }
  }
});

// ---------- auto-hide controls & cursor when idle ----------
let idleTimer = null;
function wake() {
  controls.classList.remove('faded');
  canvas.style.cursor = 'default';
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    controls.classList.add('faded');
    canvas.style.cursor = 'none';
  }, 3000);
}
['mousemove', 'touchstart', 'click'].forEach((ev) => document.addEventListener(ev, wake));

// iOS Safari suspends the AudioContext when the tab is backgrounded and won't
// always resume it on its own — kick it on any interaction / return to tab.
['touchend', 'click'].forEach((ev) => document.addEventListener(ev, () => audio.resume()));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) audio.resume();
});

// ---------- start flow ----------
async function start(mode) {
  startError.classList.add('hidden');
  try {
    if (mode === 'mic') await audio.initMic();
    else audio.initDemo();
  } catch (err) {
    startError.textContent =
      'Could not access the microphone: ' + (err.message || err.name) +
      '. Check browser permissions, or try Demo Mode.';
    startError.classList.remove('hidden');
    return;
  }
  startOverlay.classList.add('hidden');
  controls.classList.remove('hidden');
  wake();
  setVisualization(0);
}
document.getElementById('start-mic').addEventListener('click', () => start('mic'));
document.getElementById('start-demo').addEventListener('click', () => start('demo'));

// ---------- render loop ----------
let lastT = performance.now() / 1000;
function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, now - lastT);
  lastT = now;

  if (audio.analyser) {
    audio.update(now);
    shuffleTick(dt);
    levelFill.style.height = `${Math.min(100, audio.rms * 320)}%`;
    if (bpmVisible) {
      bpmValue.textContent =
        audio.bpm > 0 && audio.bpmConfidence > 0.15 ? String(Math.round(audio.bpm)) : '--';
      // subtle pulse on the beat so you can eyeball the lock
      bpmDisplay.style.transform = `scale(${1 + audio.beatPulse * 0.12})`;
      bpmDisplay.style.opacity = String(0.55 + Math.min(0.45, audio.bpmConfidence));
    }
    stage.tick(dt);
    const viz = visualizations[current];
    const ctx = stage.ctx;
    ctx.save();
    viz.draw({
      ctx,
      audio,
      w: stage.w,
      h: stage.h,
      u: stage.u, // unit scale: 1 at 1080p, 2 at 4K — multiply pixel sizes by it
      dt,
      t: now,
    });
    ctx.restore();
    stage.present(viz.fx, now);
    if (infoVisible) {
      const i = stage.info();
      infoDisplay.textContent = `${i.display} · render ${Math.round(i.scale * 100)}% · ${i.fps} fps`;
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle (e.g. check __viz.audio.autoGain / .rms from the console)
window.__viz = { audio, visualizations, stage };
