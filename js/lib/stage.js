import { Finisher } from './finisher.js?v=3';

/**
 * Stage: owns resolution.
 *
 * The visible canvas is always backed at the display's real pixel size
 * (CSS size x devicePixelRatio), capped at 4K worth of pixels. Before this
 * the canvas was sized in CSS pixels, so a HiDPI laptop driving a TV drew
 * at a half or a third of the panel's resolution and the browser blew it up.
 *
 * Visualizations draw into a separate "scene" canvas whose size is the
 * display size times a render scale. A QUALITY GOVERNOR moves that scale:
 * it steps down when frames run long and probes back up after a stretch of
 * clean ones, remembering per visualization what the machine could hold, so
 * a heavy scene on a weak GPU degrades in sharpness rather than in frame
 * rate. Each step down is checked: if it bought no frame time (a TV on a
 * 30 Hz HDMI link, a CPU-bound scene) it is undone, so resolution is only
 * ever traded for speed it actually delivers. The Finisher resamples the
 * scene to the display.
 *
 * `u` is the scene's unit scale: 1 at 1080p, 2 at 4K. Anything a
 * visualization sizes in pixels (stroke widths, particle radii) is
 * multiplied by it so the picture is the same at every resolution.
 *
 * URL overrides for testing: ?scale=0.5 pins the render scale, ?dpr=1 pins
 * the pixel ratio, ?fx=0 bypasses the Finisher.
 */

const MAX_PIXELS = 3840 * 2160;
const STEPS = [1, 0.85, 0.72, 0.6, 0.5, 0.4];

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const q = new URLSearchParams(window.location.search);
    this.forceScale = q.has('scale') ? Math.max(0.2, Math.min(1, Number(q.get('scale')) || 1)) : 0;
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

    this.key = 0;           // which visualization the governor is tuning
    this.stepByKey = {};    // remembered scale step per visualization
    this.ceilByKey = {};    // {step, at}: level each visualization failed to hold
    this.limitByKey = {};   // frame time each visualization is allowed before it counts as slow
    this.check = null;      // pending did-that-step-help measurement
    this.step = 0;
    this.fps = 60;
    this.avgDt = 1 / 60;
    this.slowT = 0;
    this.fastT = 0;
    this.probeT = 0;
    this.settle = 0;
    this.w = this.h = 2;
    this.u = 1;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    // devicePixelRatio changes when the window moves to another display
    const watchDpr = () => {
      window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', () => { this.resize(); watchDpr(); }, { once: true });
    };
    watchDpr();
  }

  get renderScale() {
    return this.forceScale || STEPS[this.step];
  }

  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    let dpr = this.forceDpr || window.devicePixelRatio || 1;
    const px = cssW * cssH * dpr * dpr;
    if (px > MAX_PIXELS) dpr *= Math.sqrt(MAX_PIXELS / px);
    const dw = Math.max(2, Math.round(cssW * dpr));
    const dh = Math.max(2, Math.round(cssH * dpr));
    this.displayW = dw;
    this.displayH = dh;
    if (this.finisher.ok) {
      if (this.canvas.width !== dw || this.canvas.height !== dh) {
        this.canvas.width = dw;
        this.canvas.height = dh;
      }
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

  /** Switch which visualization the governor is tuning. */
  setKey(key) {
    this.stepByKey[this.key] = this.step;
    this.key = key;
    this.step = this.stepByKey[key] ?? 0;
    this.slowT = this.fastT = 0;
    this.check = null;
    this.settle = 1.0; // ignore the first second: shaders compile, assets decode
    this._sizeScene();
    this.clear();
  }

  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.w, this.h);
  }

  /** Feed the governor one frame interval (seconds). */
  tick(dt) {
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * Math.min(1, dt * 3);
    this.avgDt += (dt - this.avgDt) * Math.min(1, dt * 4);
    if (this.forceScale || document.hidden) return;
    if (this.settle > 0) {
      this.settle -= dt;
      return;
    }
    // "slow" is relative to what this display and scene can do at all: a TV
    // on a 30 Hz link, or a scene limited by the CPU, never reaches 60 fps
    // at any resolution (see the efficacy check below)
    const limit = this.limitByKey[this.key] ?? 1 / 45;

    // Efficacy check: did the last step down actually buy frame time? If
    // not, resolution is not the bottleneck — take the step back and accept
    // this frame time as the scene's normal.
    if (this.check) {
      this.check.t -= dt;
      if (this.check.t <= 0) {
        if (this.avgDt > this.check.before * 0.9) {
          this.step = Math.max(0, this.step - 1);
          this.limitByKey[this.key] = Math.max(limit, this.avgDt * 1.35);
          this.settle = 0.5;
          this._sizeScene();
        }
        this.check = null;
        this.slowT = this.fastT = 0;
      }
      return;
    }

    // a failed level stays off-limits for three minutes, then may be retried
    const c = this.ceilByKey[this.key];
    const ceil = c && performance.now() - c.at < 180000 ? c.step : -1;
    if (dt > limit) {
      this.slowT += dt;
      this.fastT = 0;
    } else {
      this.fastT += dt;
      this.slowT = Math.max(0, this.slowT - dt * 0.5);
    }
    // sustained slow frames: drop a step
    if (this.slowT > 0.9 && this.step < STEPS.length - 1) {
      // if we only just probed up, this level is this scene's ceiling
      if (this.probeT > 0) this.ceilByKey[this.key] = { step: this.step, at: performance.now() };
      this.check = { before: this.avgDt, t: 1.2 };
      this.step++;
      this.slowT = this.fastT = 0;
      this.settle = 0.5;
      this.probeT = 0;
      this._sizeScene();
      return;
    }
    if (this.probeT > 0) this.probeT -= dt;
    // a long clean run: try one step sharper, unless it already failed there
    if (this.fastT > 6 && this.step > 0 && this.step - 1 > ceil) {
      this.step--;
      this.fastT = 0;
      this.settle = 0.5;
      this.probeT = 4;
      this._sizeScene();
    }
  }

  /** Present the scene. fx: the visualization's Finisher settings. */
  present(fx, time) {
    if (this.finisher.ok) this.finisher.render(this.scene, fx, time);
  }

  info() {
    return {
      display: `${this.displayW}x${this.displayH}`,
      scene: `${this.w}x${this.h}`,
      scale: this.renderScale,
      fps: Math.round(this.fps),
      finisher: !!this.finisher.ok,
    };
  }
}
