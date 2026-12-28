import { Hearing } from './hearing.js?v=10';
import { Spectrum } from './fft.js?v=10';

/**
 * Autopilot: a silent stand-in for the AudioEngine.
 *
 * The app has no start screen, but a browser may hold the microphone back
 * until permission is given or the page is touched. Until then the scenes are
 * fed by this: a small band (drums, bass line, melody) computed sample by
 * sample and heard through the same analysis as the microphone, so it offers
 * every field the AudioEngine does. It makes no sound.
 *
 * `stems` limits it to some of the players, for looking at what each one does
 * to a scene: any of kick, snare, hat, bass, lead.
 */
const RATE = 48000, SIZE = 2048, BPM = 122;
export const STEMS = ['kick', 'snare', 'hat', 'bass', 'lead'];
const BASS = [41.2, 41.2, 61.7, 41.2, 49, 49, 73.4, 55];             // one note per half beat
const LEAD = [659, 0, 494, 587, 0, 784, 659, 0, 988, 0, 880, 784, 0, 587, 659, 0]; // per half beat

export class Autopilot {
  constructor(stems = null) {
    this.stems = new Set(stems || STEMS);
    this.arranged = !stems; // breaks and returns only when the whole band plays
    this.freq = new Uint8Array(SIZE / 2);
    this.wave = new Uint8Array(SIZE);
    this.hear = new Hearing();
    this.beatInterval = 60 / BPM;
    this.bpm = BPM;
    this.bpmConfidence = 0.8;
    this.tempoLocked = this.musicActive = true;
    this.presence = 1;
    this.rms = 0.2;
    this.bass = this.mid = this.treb = this.level = 0;
    this.beat = false;
    this.beatPulse = this.beatPhase = 0;
    this.hits = []; // what the drummer really played: { t, what }
    this._ring = new Float32Array(SIZE);
    this._n = 0;
    this._last = 0;
    this._spec = new Spectrum(SIZE);
    this._smooth = new Float32Array(SIZE / 2);
    this._v = { kick: 9, snare: 9, hat: 9 };
    this._ph = { bass: 0, lead: 0, lead2: 0 };
    this._noise = 1;
    this._lp1 = this._lp2 = this._lp3 = 0;
  }

  _rand() { // white noise, the same every run
    this._noise = (this._noise * 16807) % 2147483647;
    return this._noise / 1073741824 - 1;
  }

  _sample() {
    const n = this._n++, s = this._v, on = this.stems, dt = 1 / RATE;
    const step = (RATE * 60) / BPM / 4; // sixteenths
    const k = Math.floor(n / step), first = Math.floor((n - 1) / step) !== k;
    const bar = Math.floor(k / 16), beat16 = k % 16;
    // sixteen bars: the low end drops out for two of them, then returns
    const away = this.arranged && bar % 16 >= 12 && bar % 16 < 14;
    if (first) {
      const hit = (what) => { if (on.has(what)) { s[what] = 0; this.hits.push({ t: n * dt, what }); if (this.hits.length > 400) this.hits.shift(); } };
      if (!away && (beat16 % 4 === 0 || (bar % 4 === 3 && beat16 === 14))) hit('kick');
      if (beat16 === 4 || beat16 === 12) hit('snare');
      if (k % 4 === 2 || (bar % 2 && k % 2 === 1 && beat16 > 8)) hit('hat');
    }
    let v = 0;
    const w = this._rand();
    this._lp1 += (w - this._lp1) * 0.6; // hi-hats: noise with the bottom taken out, twice
    const h1 = w - this._lp1;
    this._lp2 += (h1 - this._lp2) * 0.6;
    const metal = h1 - this._lp2;
    this._lp3 += (w - this._lp3) * 0.35;
    if (s.kick < 0.5) {
      const t = s.kick;
      v += 0.75 * Math.sin(2 * Math.PI * (48 * t + 4.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11) + 0.22 * this._lp3 * Math.exp(-t * 300);
    }
    if (s.snare < 0.4) {
      const t = s.snare;
      v += 0.28 * Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 24) + 0.24 * w * Math.exp(-t * 17);
    }
    if (s.hat < 0.2) v += 0.5 * metal * Math.exp(-s.hat * 48);
    s.kick += dt; s.snare += dt; s.hat += dt;
    const h = n / step / 2, i = Math.floor(h), into = h - i;
    if (on.has('bass') && !away) {
      this._ph.bass += BASS[i % 8] * dt;
      const p = 2 * Math.PI * (this._ph.bass % 1);
      v += 0.2 * Math.min(1, into * 30, (1 - into) * 30) * Math.exp(-into * 0.8) * (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.22 * Math.sin(3 * p));
    }
    const f = LEAD[i % 16];
    if (on.has('lead')) {
      let j = i, held = into;
      if (!f) { j = i - 1; held += 1; } // notes ring on through a rest
      const g = LEAD[((j % 16) + 16) % 16] || 659;
      this._ph.lead += g * dt;
      this._ph.lead2 += g * 1.5 * dt;
      const env = Math.min(1, held * 25, LEAD[(i + 1) % 16] ? (1 - into) * 25 : 1) * Math.exp(-held * 1.6);
      v += env * (0.14 * Math.sin(2 * Math.PI * (this._ph.lead % 1)) + 0.05 * Math.sin(4 * Math.PI * (this._ph.lead % 1)) + 0.05 * Math.sin(2 * Math.PI * (this._ph.lead2 % 1)));
    }
    return v + w * 0.0004;
  }

  update(now) {
    const dt = this._last ? Math.min(0.1, Math.max(0, now - this._last)) : 0.016;
    this._last = now;
    const ring = this._ring;
    const n0 = Math.floor((this._n * BPM) / 60 / RATE);
    for (let i = Math.round(dt * RATE); i > 0; i--) { const at = this._n % SIZE; ring[at] = this._sample(); }
    const pos = (this._n * BPM) / 60 / RATE, n = Math.floor(pos);
    this.beat = n !== n0;
    this.beatPhase = pos - n;
    this.beatPulse = this.beat ? 1 : Math.max(0, this.beatPulse - dt * 3.5);

    const start = this._n;
    const at = (i) => ring[(start + i) % SIZE];
    const db = this._spec.run(at);
    this.hear.update(db, RATE, dt);

    // the byte arrays, as an AnalyserNode would fill them
    for (let i = 0; i < SIZE; i++) this.wave[i] = 128 + Math.max(-1, Math.min(0.99, at(i))) * 127;
    for (let i = 0; i < SIZE / 2; i++) {
      this._smooth[i] = this._smooth[i] * 0.65 + this._spec.mag[i] * 0.35;
      this.freq[i] = Math.max(0, Math.min(255, ((20 * Math.log10(this._smooth[i] + 1e-9) + 100) / 70) * 255));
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
