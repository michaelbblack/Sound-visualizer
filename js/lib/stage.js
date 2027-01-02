import { Finisher } from './finisher.js?v=16';

/**
 * Stage: owns resolution.
 *
 * The visible canvas is always backed at the display's real pixel size
 * (CSS size x devicePixelRatio), capped at 4K worth of pixels. Before this
 * the canvas was sized in CSS pixels, so a HiDPI laptop driving a TV drew
 * at a half or a third of the panel's resolution and the browser blew it up.
 *
 * Visualizations draw into a separate "scene" canvas, which the Finisher
 * resamples to the display. How much work goes into it is decided by a
 * QUALITY GOVERNOR that holds a steady 60 frames a second and spends whatever
 * the computer has left on fidelity. Its ladder runs from less than half
 * resolution, through each scene's standard budget, up to the display's own
 * resolution, supersampling and extra scene detail (see glhost.js). It climbs
 * while frames arrive on time, steps down as soon as they do not, and
 * remembers per visualization (and between visits) what this computer held on
 * this display, so the search happens once. Each step down is checked: if it
 * bought no frame time (a TV on a 30 Hz link, a CPU-bound scene) it is undone.
 *
 * `u` is the scene's unit scale: 1 at 1080p, 2 at 4K. Anything a
 * visualization sizes in pixels (stroke widths, particle radii) is
 * multiplied by it so the picture is the same at every resolution.
 *
 * URL overrides for testing: ?quality=1 (lowest) to 13 (highest) pins the
 * level, ?scale=0.5 pins the render scale, ?dpr=1 pins the pixel ratio,
 * ?fx=0 bypasses the Finisher.
 */

const MAX_PIXELS = 3840 * 2160;
// scale: of the scene canvas; boost: pixels beyond the scene's standard budget
const LEVELS = [
  ...[0.4, 0.5, 0.6, 0.72, 0.85].map((scale) => ({ scale, boost: 1, detail: 0 })),
  ...[1, 1.35, 1.8, 2.4, 3.2, 4.2, 5.6, 7.5].map((boost) => (
    { scale: 1, boost, detail: boost < 1.8 ? 1 : boost < 4 ? 2 : 3 })),
];
const STANDARD = 5;
const RATIO = 1.35;            // work between neighbouring levels, about
const STORE = 'quality-v1';
// a phone would only turn the extra work into heat
export const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const TOP = PHONE ? STANDARD : LEVELS.length - 1;
// and its browser closes a page that asks for too much memory: every canvas
// and render target follows from this
const PHONE_PIXELS = 1.2e6;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const q = new URLSearchParams(window.location.search);
    this.forceScale = q.has('scale') ? Math.max(0.2, Math.min(1, Number(q.get('scale')) || 1)) : 0;
    const lv = Math.round(Number(q.get('quality')));
    this.forceLevel = lv >= 1 ? Math.min(LEVELS.length, lv) - 1 : -1;
    this.forceDpr = q.has('dpr') ? Math.max(0.5, Number(q.get('dpr')) || 1) : 0;

    this.finisher = q.get('fx') === '0' ? { ok: false } : new Finisher(canvas);
    if (this.finisher.ok) {
      this.scene = document.createElement('canvas');
      this.ctx = this.scene.getContext('2d', { alpha: false });
    } else {
      // no WebGL2: visualizations draw straight to the visible canvas
      this.scene = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
    }

    this.fences = [];       // frames the GPU has yet to finish (phones)
    this.key = '';          // which visualization the governor is tuning
    this.known = {};        // level each visualization is known to hold
    this.ceil = {};         // {level, until, fails}: what it failed to hold
    this.limits = {};       // {dt, until}: frame time accepted where less work does not help
    this.level = STANDARD;
    this.base = 1 / 60;     // the frame interval aimed for
    this.steady = 0;        // interval of a display slower than that, once found
    this.check = null;      // pending did-that-step-help measurement
    this.fps = 60;
    this.avgDt = 1 / 60;
    this.slowT = 0;
    this.fastT = 0;
    this.probeT = 0;
    this.settle = 0;
    this.maxed = true;
    this.w = this.h = 2;
    this.u = 1;

    this.resize();
    this._recall();
    window.addEventListener('resize', () => this.resize());
    // devicePixelRatio changes when the window moves to another display
    const watchDpr = () => {
      window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', () => { this.resize(); watchDpr(); }, { once: true });
    };
    watchDpr();
  }

  get renderScale() {
    return this.forceScale || LEVELS[this.level].scale;
  }

  /** The settings for glhost.setQuality(). */
  get quality() {
    const l = LEVELS[this.level];
    return this.forceScale ? { scale: this.forceScale, boost: 1, detail: 1 } : l;
  }

  // What was learned holds for one GPU driving one size of display.
  _recall() {
    this.storeKey = `${this.finisher.ok ? this.finisher.gpu : ''}|${this.displayW}x${this.displayH}`;
    this.known = {};
    this.ceil = {};
    this.limits = {};
    this.steady = 0;
    this.check = null;
    try {
      const all = JSON.parse(localStorage.getItem(STORE)) || {};
      for (const [k, l] of Object.entries(all[this.storeKey] || {})) {
        if (Number.isInteger(l) && l >= 0 && l <= TOP) this.known[k] = l;
      }
    } catch { /* private mode, or nothing stored */ }
  }

  _remember() {
    this.known[this.key] = this.level;
    try {
      const all = JSON.parse(localStorage.getItem(STORE)) || {};
      delete all[this.storeKey];
      all[this.storeKey] = this.known; // most recent last
      for (const k of Object.keys(all).slice(0, -6)) delete all[k];
      localStorage.setItem(STORE, JSON.stringify(all));
    } catch { /* private mode */ }
  }

  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    let dpr = this.forceDpr || window.devicePixelRatio || 1;
    const px = cssW * cssH * dpr * dpr;
    const most = PHONE && !this.forceDpr ? PHONE_PIXELS : MAX_PIXELS;
    if (px > most) dpr *= Math.sqrt(most / px);
    const dw = Math.max(2, Math.round(cssW * dpr));
    const dh = Math.max(2, Math.round(cssH * dpr));
    const moved = this.displayW && (this.displayW !== dw || this.displayH !== dh);
    this.displayW = dw;
    this.displayH = dh;
    if (this.finisher.ok) {
      if (this.canvas.width !== dw || this.canvas.height !== dh) {
        this.canvas.width = dw;
        this.canvas.height = dh;
      }
    }
    if (moved) {
      this._recall();
      this.setLevel(this._opening());
    }
    this._sizeScene();
  }

  _sizeScene() {
    const s = this.finisher.ok ? this.renderScale : Math.min(1, this.renderScale);
    const w = Math.max(2, Math.round(this.displayW * s));
    const h = Math.max(2, Math.round(this.displayH * s));
    if (this.scene.width !== w || this.scene.height !== h) {
      this.scene.width = w;
      this.scene.height = h;
      this.ctx.fillStyle = '#000';
      this.ctx.fillRect(0, 0, w, h);
    }
    this.w = w;
    this.h = h;
    // landscape: height-relative; portrait: don't let a tall phone inflate it
    this.u = Math.min(h, (w * 9) / 16 * 1.6) / 1080;
  }

  /** Switch which visualization the governor is tuning. `cap`: the highest
   *  level it may use, when it has brought the browser down before. */
  setKey(key, cap) {
    this.key = key;
    this.cap = cap;
    this.probeT = 0;
    this.maxed = true;
    this.setLevel(this._opening());
    this.settle = 1.5; // ignore the opening: shaders compile, assets decode
    this._sizeScene();
    this.clear();
  }

  /** Level to open a visualization at: what it held before, or for a new one
   *  a cautious guess from how the others fared. */
  _opening() {
    return Math.min(this.cap ?? TOP, this._guess());
  }

  _guess() {
    if (this.forceLevel >= 0) return this.forceLevel;
    if (this.key in this.known) return this.known[this.key];
    const others = Object.values(this.known).sort((a, b) => a - b);
    if (others.length < 2) return Math.min(STANDARD, TOP);
    return Math.max(0, others[(others.length - 1) >> 1] - 1);
  }

  setLevel(l) {
    this.level = l;
    this.slowT = this.fastT = 0;
    this.check = null;
    this.settle = Math.max(this.settle, 0.5);
    this._sizeScene();
  }

  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.w, this.h);
  }

  /**
   * Feed the governor one frame interval (seconds). `base` is the interval
   * the display allows at best; `maxed`: a higher level would change nothing.
   */
  tick(dt, base = 1 / 60, maxed = false) {
    if (dt > 0.4) { // the tab was away, not slow
      this.settle = 1;
      return;
    }
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * Math.min(1, dt * 3);
    this.avgDt += (dt - this.avgDt) * Math.min(1, dt * 4);
    this.base = Math.max(base, this.steady);
    this.maxed = maxed;
    if (this.forceScale || this.forceLevel >= 0 || document.hidden) return;
    if (this.settle > 0) {
      this.settle -= dt;
      this.avgDt = Math.min(dt, this.base * 4); // start the average afresh
      return;
    }
    // a scene beating the "display's own rate" proves it was not that
    if (this.steady && this.avgDt < this.steady * 0.85) this.steady = 0;
    const now = performance.now();
    const l = this.limits[this.key];
    const limit = Math.max(this.base * 1.12, l && now < l.until ? l.dt : 0);

    // Efficacy check: did the last step down actually buy frame time? If
    // not, resolution is not the bottleneck: take it back and accept this
    // frame time as normal, for a while.
    if (this.check) {
      const c = this.check;
      c.t -= dt;
      if (c.last) {
        c.n++;
        if (Math.abs(dt - c.last) > c.last * 0.12) c.odd++;
      }
      c.last = dt;
      if (c.t > 0) return;
      this.check = null;
      this.slowT = this.fastT = 0;
      if (this.avgDt > c.before * 0.92 && this.avgDt > limit) {
        this.limits[this.key] = { dt: this.avgDt * 1.2, until: now + 300000 };
        // the same even interval at two workloads is the display's own rate
        const even = c.n > 10 && c.odd / c.n < 0.05;
        if (even && this.avgDt < 0.045) this.steady = this.avgDt;
        this.setLevel(c.from);
      } else this._remember();
      return;
    }

    // count lateness, not averages: one long frame in ten is visible
    const late = dt > limit * 1.25;
    if (this.probeT > 0) this.probeT -= dt;
    this.slowT = Math.max(0, this.slowT + (late || this.avgDt > limit ? dt : -dt * 0.35));
    this.fastT = late ? Math.max(0, this.fastT - 1) : this.fastT + dt;

    if (this.slowT > (this.probeT > 0 ? 0.35 : 0.8) && this.level > 0) {
      const from = this.level;
      let n = 1;
      if (this.probeT > 0) {
        // the level just tried is out of reach; ask again later, each
        // time after a longer wait
        const fails = (this.ceil[this.key]?.fails || 0) + 1;
        this.ceil[this.key] = { level: from, until: now + 300000 * 2 ** Math.min(5, fails - 1), fails };
      } else {
        n = Math.max(1, Math.ceil(Math.log(this.avgDt / this.base) / Math.log(RATIO)));
      }
      const before = this.avgDt;
      const probing = this.probeT > 0;
      this.probeT = 0;
      this.setLevel(Math.max(0, from - n));
      // going back to a level that held a moment ago needs no proof
      if (probing) this._remember();
      else this.check = { from, before, t: 1.2, n: 0, odd: 0, last: 0 };
      return;
    }

    // on time for a while: spend the headroom
    const c = this.ceil[this.key];
    const roof = Math.min(this.cap ?? TOP, c && now < c.until ? c.level - 1 : TOP);
    if (this.fastT > 1.1 && this.probeT <= 0 && !this.maxed && this.level < roof) {
      this._remember();
      this.setLevel(this.level + 1);
      this.probeT = 1.4;
    } else if (this.fastT > 4 && this.known[this.key] !== this.level) this._remember();
  }

  /** Present the scene. fx: the visualization's Finisher settings. */
  present(fx, time) {
    if (!this.finisher.ok) return;
    this.finisher.render(this.scene, fx, time);
    if (!PHONE) return;
    const gl = this.finisher.gl, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (sync) this.fences.push({ sync, at: performance.now() });
  }

  /** On a phone: is the GPU still two frames behind? Then the next one should
   *  wait, or unfinished frames pile up in memory until the page is closed. */
  behind() {
    const gl = this.finisher.gl, q = this.fences;
    while (q.length) {
      // give up on a fence after a while: a lost context never signals
      if (gl.getSyncParameter(q[0].sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - q[0].at < 1000) break;
      gl.deleteSync(q.shift().sync);
    }
    return q.length >= 2;
  }

  info() {
    return {
      display: `${this.displayW}x${this.displayH}`,
      scene: `${this.w}x${this.h}`,
      scale: this.renderScale,
      level: this.level + 1,
      levels: LEVELS.length,
      fps: Math.round(this.fps),
      finisher: !!this.finisher.ok,
    };
  }
}
