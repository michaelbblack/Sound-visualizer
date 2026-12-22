/**
 * Autopilot: a silent stand-in for the AudioEngine.
 *
 * The app has no start screen, but a browser may hold the microphone back
 * until permission is given or the page is touched. Until then the scenes are
 * fed by this: the same fields the AudioEngine exposes, synthesised from a
 * 122-BPM pattern with a slow build/drop arc. It makes no sound.
 */
export class Autopilot {
  constructor() {
    this.freq = new Uint8Array(1024);
    this.wave = new Uint8Array(2048);
    this.beatInterval = 60 / 122;
    this.bpm = 122;
    this.bpmConfidence = 0.8;
    this.tempoLocked = this.musicActive = true;
    this.presence = 1;
    this.rms = 0.2;
    this.bass = this.mid = this.treb = this.level = 0;
    this.beat = false;
    this.beatPulse = this.beatPhase = 0;
    this._t = 0;
    this._last = 0;
  }

  update(now) {
    const dt = this._last ? Math.min(0.1, Math.max(0, now - this._last)) : 0.016;
    this._last = now;
    const bi = this.beatInterval;
    const n0 = Math.floor(this._t / bi);
    this._t += dt;
    const t = this._t;
    const n = Math.floor(t / bi);
    const ph = t / bi - n;
    this.beat = n !== n0;
    this.beatPhase = ph;
    this.beatPulse = this.beat ? 1 : Math.max(0, this.beatPulse - dt * 3.5);

    const arc = 0.72 + 0.28 * Math.sin(t * 0.13); // slow build and release
    const kick = Math.exp(-ph * 7) * arc;
    const hat = Math.exp(-((ph + 0.5) % 1) * 14) * arc;
    const mel = Math.exp(-(((n % 2) + ph) / 2) * 4);
    const note = [0, 3, 5, 2, 7, 4][n % 6];
    for (let i = 0; i < 1024; i++) {
      const f = i / 1024;
      let v = (135 * Math.exp(-f * 9) + 42 * Math.exp(-f * 2.2)) * arc;
      v += 120 * kick * Math.exp(-((f * 60) ** 2) * 0.5);
      v += 75 * mel * Math.exp(-(((f - 0.04 - 0.008 * note) * 90) ** 2));
      v += 60 * mel * Math.exp(-(((f - 0.1 - 0.012 * note) * 60) ** 2));
      if (f > 0.3) v += 80 * hat * Math.exp(-(f - 0.3) * 2.5);
      this.freq[i] = Math.min(255, v * (0.86 + 0.28 * Math.random()));
    }
    for (let i = 0; i < 2048; i++) {
      const x = i / 2048;
      const s = 0.4 * kick * Math.sin(x * 14 + t * 30) + 0.2 * arc * Math.sin(x * 40 + t * 11) +
        0.13 * mel * Math.sin(x * 130 + t * 60) + 0.1 * hat * (Math.random() - 0.5);
      this.wave[i] = 128 + Math.max(-1, Math.min(1, s)) * 120;
    }
    const band = (a, b) => {
      let s = 0;
      for (let i = a; i < b; i++) s += this.freq[i];
      return s / (b - a) / 255;
    };
    const ease = (p, v) => p + (v - p) * Math.min(1, (v > p ? 18 : 6) * dt);
    this.bass = ease(this.bass, band(0, 40));
    this.mid = ease(this.mid, band(40, 256));
    this.treb = ease(this.treb, band(256, 819));
    this.level = ease(this.level, band(0, 819));
  }
}
