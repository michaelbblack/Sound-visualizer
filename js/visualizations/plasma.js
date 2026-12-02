import { WarpEngine, hueMatrix } from '../lib/warpfx.js?v=3';

/**
 * Psychedelic Feedback — a kaleidoscopic tunnel.
 *
 * Same per-pixel feedback engine as the Oscilloscope, folded: the display
 * pass mirrors the picture into an N-fold kaleidoscope. Three waveform chords
 * and a ring of spectrum beads are drawn far out from the centre, and the
 * warp carries them INWARD, so every generation is a smaller, sharper copy
 * of the last — the pattern converges on a vanishing point instead of being
 * magnified into blur. Because the ink sits off the fold axes and drifts,
 * each small asymmetry becomes a woven star.
 *
 * (The earlier version copied a full-size 2D canvas into itself each frame —
 * soft by construction, and at TV resolutions both blurry and slow.)
 *
 * The tunnel pumps on the beat phase, mids stir the swirl, treble shears
 * it; the fold count changes every 32 beats.
 */
const FOLDS = [6, 8, 10, 12, 5];

export class PsychedelicFeedback {
  constructor() {
    this.name = 'Psychedelic Feedback';
    this.engine = null;
    this.ink = null;
    this.hue = 0;
    this.spin = 1;
    this.fold = 0;
    this.beats = 0;
    this.krot = 0;
    this.fx = { bloom: 0.5, threshold: 0.3, knee: 0.25, vignette: 0.14 };
  }

  draw({ ctx, audio, w, h, dt, t }) {
    if (!this.engine) this.engine = new WarpEngine();
    if (!this.engine.ok) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    this.engine._resize(w, h);
    const W = this.engine.canvas.width;
    const H = this.engine.canvas.height;
    if (!this.ink || this.ink.width !== W || this.ink.height !== H) {
      this.ink = document.createElement('canvas');
      this.ink.width = W;
      this.ink.height = H;
      this.inkCtx = this.ink.getContext('2d');
    }

    if (audio.beat) {
      this.beats++;
      if (this.beats % 32 === 0) this.fold = (this.fold + 1) % FOLDS.length;
      if (this.beats % 16 === 0) this.spin = -this.spin;
    }
    this.hue = (this.hue + dt * 26 + audio.beatPulse * dt * 80) % 360;
    this.krot += dt * 0.05 * this.spin;
    this._drawInk(audio, W, H, t);

    const pump = Math.pow(1 - Math.min(1, audio.beatPhase), 2);
    const out = this.engine.step(this.ink, {
      // > 1 samples farther out: the picture shrinks toward the centre
      zoom: 1.013 + pump * 0.024 + audio.bass * 0.006,
      rot: this.spin * 0.0035 * (1 + audio.mid * 2.2),
      swirl: 0.16 * (0.4 + audio.mid * 1.6),
      swirlFreq: 6,
      // kept small: a strong ripple reverses the inward flow in bands and
      // traps the trails there instead of letting them reach the centre
      ripple: 0.05 + audio.bass * 0.08,
      rippleFreq: 8,
      shear: 0.35 * (0.3 + audio.treb * 1.6),
      decay: 0.983,
      time: t,
      centerX: 0.5,
      centerY: 0.5,
      hueMat: hueMatrix(0.5 * dt * this.spin),
      kaleido: FOLDS[this.fold],
      kaleidoRot: this.krot,
      dt,
    }, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(out, 0, 0, w, h);
  }

  _drawInk(audio, W, H, t) {
    const g = this.inkCtx;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    const bright = Math.min(1, 0.4 + audio.level * 2.4) * (0.1 + 0.9 * audio.presence);
    if (bright < 0.03) return;

    const K = this.engine.k;
    const m = Math.min(W, H);
    const hue = this.hue;
    const wave = audio.wave;
    const N = 220;
    const sample = (i) => {
      const a = Math.floor((i / N) * (wave.length - 8));
      return ((wave[a] + wave[a + 2] + wave[a + 4] + wave[a + 6]) / 4 - 128) / 128;
    };
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // three waveform chords, off-centre and slowly turning: the fold weaves
    // them into a star lattice that the warp then draws down the tunnel
    // (spaced out to the corners of a 16:9 frame, not just its height)
    for (let c = 0; c < 3; c++) {
      const ang = t * (c % 2 ? -0.11 : 0.07) + c * 1.9;
      const off = m * (0.3 + c * 0.2 + 0.07 * Math.sin(t * 0.21 + c * 2.4));
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const amp = m * (0.05 + audio.level * 0.07);
      const len = Math.hypot(W, H);
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const lx = (i / N - 0.5) * len;
        const ly = off + sample(i) * amp;
        const x = W / 2 + lx * ca - ly * sa;
        const y = H / 2 + lx * sa + ly * ca;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      const hh = (hue + c * 110) % 360;
      g.strokeStyle = `hsla(${hh}, 100%, 55%, ${0.9 * bright})`;
      g.lineWidth = (3 + audio.beatPulse * 3) * K;
      g.stroke();
      g.strokeStyle = `hsla(${(hh + 30) % 360}, 100%, 82%, ${0.95 * bright})`;
      g.lineWidth = 1.1 * K;
      g.stroke();
    }

    // spectrum beads on a ring: each band a dot whose size is its level
    const P = 40;
    const usable = Math.floor(audio.freq.length * 0.5);
    const rr = m * 0.62;
    for (let i = 0; i < P; i++) {
      const bin = Math.floor(Math.pow(i / P, 1.5) * usable);
      const v = Math.min(1, (audio.freq[bin] / 255) * (1 + (i / P) * 1.3));
      if (v < 0.12) continue;
      const ang = (i / P) * Math.PI * 2 + t * 0.2;
      g.fillStyle = `hsla(${(hue + 200 + i * 5) % 360}, 100%, ${60 + v * 15}%, ${Math.min(1, v * 1.2) * bright})`;
      g.beginPath();
      g.arc(W / 2 + Math.cos(ang) * rr, H / 2 + Math.sin(ang) * rr, (1.5 + v * 5) * K, 0, Math.PI * 2);
      g.fill();
    }

    // beat droplets
    if (audio.beatPulse > 0.75) {
      for (let i = 0; i < 5; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = m * (0.15 + Math.random() * 0.7);
        g.fillStyle = `hsla(${(hue + 60 + Math.random() * 80) % 360}, 100%, 75%, ${audio.beatPulse * 0.9 * bright})`;
        g.beginPath();
        g.arc(W / 2 + Math.cos(ang) * r, H / 2 + Math.sin(ang) * r, (1.5 + Math.random() * 2.5) * K, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}
