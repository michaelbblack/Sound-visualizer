/**
 * Hearing: tells the instruments apart.
 *
 * Fed once per frame with an unsmoothed spectrum (dB per FFT bin), it reports
 * what is being played rather than how loud the room is. Everything is
 * measured against that part of the spectrum's own recent range, so a bass
 * line heard through a small microphone counts as much as a bright cymbal.
 *
 * Hits. The strength 0.3..1 on the one frame a hit is heard, otherwise 0:
 *   kick    bass drum             snare   snare, clap
 *   hat     hi-hat, shaker        note    a new melodic note or chord
 * and for each an envelope that jumps to the strength and dies away:
 *   kickEnv (~0.25 s)  snareEnv (~0.2 s)  hatEnv (~0.1 s)  noteEnv (~0.5 s)
 *
 * Held sounds, 0..1, smoothed:
 *   bass       weight of the bass line, 40-250 Hz
 *   mid        voices, synths, guitars, 300-2500 Hz
 *   high       brightness and air, 5-14 kHz
 *   bassPitch  height of the bass note   (0 = 40 Hz .. 1 = 250 Hz, log scale)
 *   pitch      height of the lead sound  (0 = 250 Hz .. 1 = 2500 Hz, log scale)
 *   tone       how clearly pitched the middle is (0 = noise or nothing)
 *
 * Shape:
 *   bands   Float32Array(24), 40 Hz to 14 kHz, evenly spaced to the ear, 0..1
 *   low     0..1, how much low end there has been in the last second or two
 *   drop    1 on the frame the low end returns after a break, otherwise 0
 */
export const BANDS = 24;
const F0 = 40, F1 = 14000;
const edge = (i) => F0 * Math.pow(F1 / F0, i / BANDS);
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const LAG = 0.036; // hits are rises over this many seconds

class Onset {
  /** `share` is how strong a hit must be next to the recent strongest. */
  constructor(gap, share = 0.34) { this.gap = gap; this.share = share; this.reset(); }
  reset() { this.mean = 0.3; this.dev = 0.3; this.top = 2; this.last = -9; this.prev = 0; this.armed = true; }
  /** Strength of a hit starting now, or 0. `floor` is the least rise (dB) that counts. */
  step(v, t, dt, floor) {
    const limit = Math.max(floor, this.mean + 1.6 * this.dev, this.top * this.share);
    let hit = 0;
    if (v < limit * 0.6) this.armed = true;
    if (this.armed && v > limit && t - this.last > this.gap) {
      this.last = t;
      this.armed = false;
      hit = clamp(0.3 + 0.7 * (v - limit) / Math.max(3, this.top - limit), 0.3, 1);
    }
    if (v > this.top) this.top += (v - this.top) * 0.5;
    else this.top += (Math.max(v, floor) - this.top) * Math.min(1, 0.12 * dt);
    const k = Math.min(1, 1.2 * dt), c = Math.min(v, limit * 1.5);
    this.mean += (c - this.mean) * k;
    this.dev += (Math.abs(c - this.mean) - this.dev) * k;
    return hit;
  }
}

export class Hearing {
  constructor() {
    this.bands = new Float32Array(BANDS);
    this._db = new Float32Array(BANDS);
    this._hi = new Float32Array(BANDS);
    this._lo = new Float32Array(BANDS);
    this._avg = new Float32Array(BANDS); // level over the last few frames
    this._cut = new Float32Array(BANDS); // what counts as silence
    this._past = []; // recent band levels, for measuring rises
    this._on = { kick: new Onset(0.13, 0.4), snare: new Onset(0.14, 0.45), hat: new Onset(0.07), note: new Onset(0.12) };
    this.reset();
  }

  reset() {
    this.kick = this.snare = this.hat = this.note = this.drop = 0;
    this.kickEnv = this.snareEnv = this.hatEnv = this.noteEnv = 0;
    this.bass = this.mid = this.high = this.low = this.tone = 0;
    this.bassPitch = 0.3;
    this.pitch = 0.4;
    this.bands.fill(0);
    this._past.length = 0;
    this._t = 0;
    this._crackTop = -200;
    this._away = 0;
    this._had = 0;
    for (const o of Object.values(this._on)) o.reset();
    this._fresh = true;
  }

  _layout(bins, rate) {
    this._key = bins + ':' + rate;
    const hz = rate / 2 / bins;
    this._hz = hz;
    this._from = []; this._to = [];
    for (let i = 0; i < BANDS; i++) {
      const a = Math.max(1, Math.round(edge(i) / hz));
      this._from.push(Math.min(bins - 1, a));
      this._to.push(Math.min(bins, Math.max(a + 1, Math.round(edge(i + 1) / hz))));
    }
    this._in = (a, b) => {
      const r = [];
      for (let i = 0; i < BANDS; i++) { const c = Math.sqrt(edge(i) * edge(i + 1)); if (c >= a && c < b) r.push(i); }
      return r;
    };
    this._sub = this._in(40, 125);
    this._bass = this._in(40, 250);
    this._body = this._in(170, 480);
    this._mid = this._in(300, 2500);
    this._crack = this._in(1300, 5000);
    this._clack = this._in(1200, 3000);
    this._air = this._in(6500, 14000);
    this._high = this._in(5000, 14000);
  }

  /**
   * @param db    Float32Array, dB per bin, unsmoothed
   * @param rate  sample rate
   * @param dt    seconds since the last call
   * @param gate  0..1, 0 when the room is silent
   * @param gain  the listener's sensitivity, 1 = neutral
   */
  update(db, rate, dt, gate = 1, gain = 1) {
    if (this._key !== db.length + ':' + rate) this._layout(db.length, rate);
    dt = clamp(dt, 0.001, 0.1);
    const t = (this._t += dt);
    const cur = new Float32Array(BANDS);
    for (let i = 0; i < BANDS; i++) {
      let s = 0;
      for (let j = this._from[i]; j < this._to[i]; j++) s += Math.pow(10, clamp(db[j], -160, 20) / 10);
      cur[i] = 10 * Math.log10(s / (this._to[i] - this._from[i]) + 1e-15);
    }
    if (this._fresh) {
      this._fresh = false;
      for (let i = 0; i < BANDS; i++) { this._hi[i] = cur[i] + 6; this._lo[i] = cur[i] - 6; this._avg[i] = cur[i]; }
    }

    // Each band against its own recent range, but never deeper than the ear
    // would hear it next to the loudest one (music thins out towards the top).
    let ref = -200;
    for (let i = 0; i < BANDS; i++) ref = Math.max(ref, this._hi[i]);
    const slow = 1 - Math.exp(-dt / 0.06);
    for (let i = 0; i < BANDS; i++) {
      const v = cur[i];
      this._avg[i] += (v - this._avg[i]) * slow;
      const low = this._avg[i];
      this._hi[i] += v > this._hi[i] ? (v - this._hi[i]) * Math.min(1, 14 * dt) : -Math.min(1.1 * dt, this._hi[i] - v);
      this._lo[i] += low < this._lo[i] ? (low - this._lo[i]) * Math.min(1, 6 * dt) : Math.min(0.45 * dt, low - this._lo[i]);
      this._cut[i] = Math.max(this._lo[i] + 5, this._hi[i] - 32, ref - 36 - i * 1.0);
      const base = this._cut[i];
      const x = clamp((v - base) / Math.max(11, this._hi[i] - base)) * gate;
      const goal = clamp(x * gain);
      this.bands[i] += (goal - this.bands[i]) * Math.min(1, (goal > this.bands[i] ? 30 : 9) * dt);
      this._db[i] = v;
    }

    // rises over the last few hundredths of a second
    const past = this._past;
    while (past.length > 1 && t - past[1].t >= LAG - 1e-4) past.shift();
    const old = past.length ? past[0].v : cur;
    past.push({ t, v: cur });
    const rise = (set) => {
      let s = 0;
      for (const i of set) {
        const f = this._cut[i]; // quiet hiss flickers a lot: ignore it
        s += Math.max(0, Math.max(cur[i], f) - Math.max(old[i], f));
      }
      return s / set.length;
    };
    // too few FFT bins down there to look at bands singly: pool them
    const pool = (v) => { let e = 0; for (const i of this._sub) e += Math.pow(10, Math.max(v[i], this._cut[i]) / 10); return 10 * Math.log10(e); };
    const sub = Math.max(0, pool(cur) - pool(old)), body = rise(this._body), crack = rise(this._crack);
    const clack = rise(this._clack), air = rise(this._air), mid = rise(this._mid);

    // What each drum must look like. The very start of any sharp sound smears
    // over the whole spectrum, so a rise alone is not proof: the weight has to
    // sit where that drum has it.
    const loud = (set) => { let m = -200; for (const i of set) m = Math.max(m, cur[i]); return m; };
    const top = loud(this._crack), airy = loud(this._air), deep = loud(this._sub), belly = loud(this._body);
    // With no kick for a while (a break, a snare roll) be stricter, or a lone
    // snare's body passes for one; during a groove the lenient test is quicker.
    const alone = t - this._on.kick.last > 1.6;
    const isKick = clamp((deep - Math.max(top, airy, belly - (alone ? 4 : 9))) / 5);
    // the beater's click reaches the snare's range, but not a snare's level
    this._crackTop = Math.max(top, this._crackTop - 1.2 * dt);
    const beater = isKick * clamp(sub / 6);
    const isSnare = clamp((top - airy + 5) / 5) * (1 - beater * clamp((this._crackTop - 4 - top) / 4));

    const on = this._on;
    this.kick = this.snare = this.hat = this.note = this.drop = 0;
    if (gate > 0.15 && t > 0.3) {
      const kick = on.kick.step(isKick * sub * (0.5 + 0.5 * clamp(crack / 5)), t, dt, 4);
      const snare = on.snare.step(isSnare * Math.min(crack, clack, 2.5 * body + 1.5), t, dt, 4);
      // a snare splashes into the hi-hat's range, and a kick clicks there
      const hat = on.hat.step(Math.max(0, air - 0.5 * clack), t, dt, 2.5);
      // a drum also stirs the middle: a note must do it without one
      const drum = Math.min(t - on.snare.last, t - on.kick.last) < 0.045;
      const note = on.note.step(drum ? mid * 0.5 : mid, t, dt, 3.2);
      this.kick = kick;
      this.snare = snare;
      this.hat = t - on.snare.last < 0.05 ? 0 : hat;
      this.note = this.snare ? 0 : note;
    }
    const fall = (e, hit, r) => Math.max(hit, e * Math.exp(-r * dt));
    this.kickEnv = fall(this.kickEnv, this.kick, 9);
    this.snareEnv = fall(this.snareEnv, this.snare, 11);
    this.hatEnv = fall(this.hatEnv, this.hat, 20);
    this.noteEnv = fall(this.noteEnv, this.note, 4.5);

    // held sounds
    const ease = (p, v, up, down) => p + (v - p) * (1 - Math.exp(-(v > p ? up : down) * dt));
    const mean = (set) => { let s = 0; for (const i of set) s += this.bands[i]; return s / set.length; };
    const b = mean(this._bass);
    this.bass = ease(this.bass, b, 16, 5);
    this.mid = ease(this.mid, mean(this._mid), 12, 4);
    this.high = ease(this.high, mean(this._high), 16, 7);

    // pitches: the strongest peak, tilted so that it stands out of its own region
    const peak = (a, z) => {
      const lo = Math.max(1, Math.floor(a / this._hz)), hi = Math.min(db.length - 2, Math.ceil(z / this._hz));
      let best = lo, bv = -1e9, sum = 0;
      for (let j = lo; j <= hi; j++) {
        const v = db[j];
        sum += v;
        if (v > bv && v >= db[j - 1] && v >= db[j + 1]) { bv = v; best = j; }
      }
      const l = db[best - 1], r = db[best + 1], q = l - 2 * bv + r;
      const d = q < -1e-6 ? clamp((0.5 * (l - r)) / q, -0.5, 0.5) : 0;
      return { x: clamp(Math.log((best + d) * this._hz / a) / Math.log(z / a)), over: bv - sum / (hi - lo + 1) };
    };
    const pb = peak(40, 250), pm = peak(250, 2500);
    // while a kick sounds, its own pitch is not the bass line's
    if (this.bass > 0.15 && this.kickEnv < 0.45) this.bassPitch = ease(this.bassPitch, pb.x, 14, 14);
    const clear = clamp((pm.over - 13) / 16) * clamp(this.mid * 2.5) * gate;
    this.tone = ease(this.tone, clear, 10, 4);
    if (clear > 0.2 && this.snareEnv < 0.5) this.pitch = ease(this.pitch, pm.x, 14, 14);

    // the low end leaving and coming back
    this.low = ease(this.low, Math.min(1, 1.5 * b), 2.5, 0.9);
    // A lone snare stirs the low end for a moment and can pass for a kick. That
    // is not its return (there is no weight under it), so a break with the
    // snare still playing counts as a break.
    const drummed = t - on.snare.last < 0.35;
    if ((this.kick && b > 0.28) || b > (drummed ? 0.6 : 0.45)) {
      if (this._away > 2.5 && this._had > 4) { this.drop = 1; this._had = 0; }
      this._away = 0;
    } else if (drummed || b < 0.22) this._away += dt;
    if (this.low > 0.3) this._had += dt;
  }
}
