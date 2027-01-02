import { Hearing } from './lib/hearing.js?v=14';

/**
 * AudioEngine: captures the microphone (or another sound source), runs an
 * AnalyserNode, and derives per-frame features the visualizations consume:
 *
 *   freq          Uint8Array   frequency bins (0-255)
 *   wave          Uint8Array   time-domain waveform (0-255, 128 = silence)
 *   bass/mid/treb number 0..1  smoothed band energies
 *   level         number 0..1  smoothed overall loudness
 *   beat          boolean      true on the frame a beat fires
 *   beatPulse     number 0..1  spikes to 1 on a beat, decays quickly
 *   beatPhase     number 0..1  position within the current beat interval
 *   beatInterval  number sec   estimated time between beats (tempo)
 *   bpm           number       tempo estimate (0 until confident)
 *   bpmConfidence number 0..1  strength of the tempo estimate
 *   musicActive   boolean      false when the sound has stopped
 *   hear          Hearing      kick, snare, hi-hat, bass line and melody, told
 *                              apart (see lib/hearing.js): what scenes should
 *                              react to. `beat` is a PREDICTED grid, good for
 *                              timing cuts and loops; `hear` is what was played.
 *
 * Tempo strategy: rather than relying on catching individual beat events
 * (fragile with real microphones, where room acoustics smear transients),
 * a continuous ONSET-STRENGTH ENVELOPE (spectral flux per frame) is recorded
 * and periodically AUTOCORRELATED to find the dominant periodicity — the
 * tempo emerges from all 8 seconds of evidence at once. Once locked, a
 * phase-aligned metronome predicts beats on that grid (re-aligned against
 * the envelope every 2s), so visuals get perfectly regular beats even when
 * individual kicks are barely detectable. Before lock (or if lock is lost),
 * a discrete spectral-flux detector provides beats directly.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.input = null; // gain stage in front of the analyser (AGC lives here)
    this.freq = new Uint8Array(1024);
    this.wave = new Uint8Array(2048);
    this.hear = new Hearing();
    this.ears = null; // second analyser: unsmoothed, ahead of the AGC
    this._db = null;
    this.sensitivity = 1;
    this.autoGain = 1;
    this.rms = 0;
    this.noiseFloor = 0.003;
    this.presence = 0;
    this._fluxAvg = 0;
    this._fluxDev = 0;
    this._noiseLikeT = 0;
    this._startT = 0;

    this.bass = 0;
    this.mid = 0;
    this.treb = 0;
    this.level = 0;

    this.beat = false;
    this.beatPulse = 0;
    this.beatPhase = 0;
    this.beatInterval = 0.5; // 120 BPM default until measured
    this.bpm = 0;
    this.bpmConfidence = 0;
    this.tempoLocked = false;
    this.musicActive = false;

    this._lastBeatTime = 0;
    this._nextBeat = 0;
    this._lastTempoRun = 0;
    this._lastAudible = 0;
    this._badWindows = 0;
    this._prevSpec = null;
    this._fluxHistory = [];
    this._envT = []; // onset-strength envelope: times…
    this._envV = []; // …and values, spanning the last ~8s
    this._lastFrameTime = 0;

    this.track = null; // the live audio track
    this.stream = null;
    this.hold = null;  // delay between the source and both analysers
    this._delay = 0;
  }

  /**
   * Start listening. kind 'input' is a microphone or anything that looks like
   * one (a mixer, a virtual cable such as BlackHole): `id` picks it, '' is the
   * system's choice. kind 'system' is the computer's own sound, through the
   * browser's screen sharing; that one must be called straight from a click.
   */
  async init({ kind = 'input', id = '' } = {}) {
    const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream;
    if (kind === 'system') {
      stream = await navigator.mediaDevices.getDisplayMedia({
        // a picture has to be asked for; it is never looked at, so a tiny one
        video: { displaySurface: 'monitor', width: { max: 320 }, height: { max: 180 }, frameRate: { max: 1 } },
        audio: { ...clean, suppressLocalAudioPlayback: false },
        systemAudio: 'include',
        windowAudio: 'system',
        monitorTypeSurfaces: 'include',
      });
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: id ? { ...clean, deviceId: { exact: id }, channelCount: { ideal: 2 } } : clean,
      });
    }
    this.stream = stream;
    this.track = stream.getAudioTracks()[0] || null;
    if (!this.track) {
      this.close();
      throw new DOMException('nothing but a picture was shared', 'NoSoundError');
    }
    this._createContext();
    const source = this.ctx.createMediaStreamSource(new MediaStream([this.track]));
    source.connect(this.hold);
    this._source = source; // keep a reference: some browsers collect it
  }

  /** Hold the visuals back by this much, for speakers that lag behind. */
  set delay(ms) {
    this._delay = Math.min(1000, Math.max(0, ms));
    if (this.hold) this.hold.delayTime.value = this._delay / 1000;
  }

  /** True while samples are actually arriving. */
  get live() {
    return !!this.track && this.track.readyState === 'live' && this.ctx.state === 'running';
  }

  /** True if the source went away (unplugged, permission revoked, sharing stopped). */
  get lost() {
    return !!this.track && this.track.readyState === 'ended';
  }

  /** Release the source and the audio context. */
  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.ctx) this.ctx.close().catch(() => {});
  }

  _createContext() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.65; // low enough that attacks stay sharp
    this.input = this.ctx.createGain();
    this.input.connect(this.analyser);
    // The AGC's moving gain would look like rising and falling sounds
    this.ears = this.ctx.createAnalyser();
    this.ears.fftSize = 2048;
    this.ears.smoothingTimeConstant = 0;
    this.hold = this.ctx.createDelay(1);
    this.hold.delayTime.value = this._delay / 1000;
    this.hold.connect(this.input);
    this.hold.connect(this.ears);
    this._db = new Float32Array(this.ears.frequencyBinCount);
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.wave = new Uint8Array(this.analyser.fftSize);
  }

  /** iOS suspends the context when the tab loses focus; call on user gestures. */
  resume() {
    // not just 'suspended': iOS also reports 'interrupted'
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {});
  }

  /** Call once per animation frame. */
  update(now) {
    if (!this.analyser) return;
    const dt = this._lastFrameTime ? Math.min(0.1, now - this._lastFrameTime) : 0.016;
    this._lastFrameTime = now;

    this.analyser.getByteFrequencyData(this.freq);
    this.analyser.getByteTimeDomainData(this.wave);

    // Flux is measured on RAW data (before the noise gate) so returning
    // music can always reopen the gate
    const flux = this._spectralFlux();
    this._fluxAvg += (flux.full - this._fluxAvg) * Math.min(1, 2 * dt);
    this._fluxDev += (Math.abs(flux.full - this._fluxAvg) - this._fluxDev) * Math.min(1, 2 * dt);
    this._autoGain(dt, now);

    this.ears.getFloatFrequencyData(this._db);
    this.hear.update(this._db, this.ctx.sampleRate, dt, this.presence, Math.sqrt(this.sensitivity));

    // Noise gate: near the learned noise floor the output is squelched, so
    // an amplified quiet room renders as the near-silence it actually is
    const g = this.presence * this.presence;
    if (g < 0.995) {
      for (let i = 0; i < this.freq.length; i++) this.freq[i] = this.freq[i] * g;
      for (let i = 0; i < this.wave.length; i++) this.wave[i] = 128 + (this.wave[i] - 128) * g;
    }

    this.bass = this._smooth(this.bass, this._bandLevel(0, 0.04), dt);
    this.mid = this._smooth(this.mid, this._bandLevel(0.04, 0.25), dt);
    this.treb = this._smooth(this.treb, this._bandLevel(0.25, 0.8), dt);
    this.level = this._smooth(this.level, this._bandLevel(0, 0.8), dt);

    // Onset-strength envelope sample for this frame
    this._envT.push(now);
    this._envV.push(flux.full);
    while (this._envT.length && now - this._envT[0] > 8) {
      this._envT.shift();
      this._envV.shift();
    }
    this._updateMusicActive(now);

    if (this.tempoLocked && this.musicActive) {
      this._metronome(now, dt);
    } else {
      this._detectBeat(now, dt, flux.low);
    }

    if (now - this._lastTempoRun > 2) {
      this._lastTempoRun = now;
      this._analyzeTempo(now);
    }
  }

  /**
   * Automatic gain control with an adaptive noise gate.
   *
   * Real microphones deliver far quieter signal than line level, so we
   * amplify BEFORE the analyser — but a naive AGC will happily amplify a
   * quiet room's noise up to music level. The fix: track the input's noise
   * floor in PRE-GAIN terms (gain-invariant), and only treat the input as
   * signal when it rises meaningfully above that floor. The floor learns
   * downward instantly and upward only while the input looks noise-like,
   * so long loud sets can't corrupt it. `presence` (0..1) gates the
   * rendered output (never the AGC ramp — see below).
   *
   * Noise vs music is decided by flux BURSTINESS, not flux amount: steady
   * hiss (fan, white noise) actually carries MORE spectral flux than music,
   * but it is statistically flat, while music's flux arrives in beat-shaped
   * bursts. The deviation/mean ratio is scale-free, so the test holds at
   * any AGC gain: measured ~0.13-0.28 for noise, ~0.95-1.5 for music.
   */
  _autoGain(dt, now) {
    const wave = this.wave;
    let sum = 0;
    for (let i = 0; i < wave.length; i += 4) {
      const d = (wave[i] - 128) / 128;
      sum += d * d;
    }
    this.rms = Math.sqrt(sum / (wave.length / 4));

    // ---- adaptive noise floor (pre-gain, so AGC state doesn't skew it) ----
    if (!this._startT) this._startT = now;
    const pre = this.rms / Math.max(0.25, this.autoGain);
    const cv = this._fluxDev / (this._fluxAvg + 1e-5);
    const noiseLike = this._fluxAvg < 2e-4 || cv < 0.55;
    // Music's cv dips below the threshold for sub-second moments (between
    // beats); real noise sits there continuously. Only sustained noiseLike
    // may raise the floor, so those dips can't ratchet it up mid-song.
    this._noiseLikeT = noiseLike ? this._noiseLikeT + dt : 0;
    let rate;
    if (pre < this.noiseFloor) rate = 3; // downward: learn fast
    else if (this._noiseLikeT > 1.5) rate = now - this._startT < 8 ? 1.2 : 0.08; // steady non-music: creep up
    else rate = 0.002; // music playing: hold
    this.noiseFloor += (pre - this.noiseFloor) * Math.min(1, rate * dt);
    // Bursty flux is positive evidence of signal: the floor must sit well
    // below it, or a floor guessed without ever sampling silence (app
    // started mid-song on a quiet mic) squelches real music forever.
    if (!noiseLike && this.noiseFloor > pre / 8) {
      this.noiseFloor += (pre / 8 - this.noiseFloor) * Math.min(1, 0.7 * dt);
    }
    this.noiseFloor = Math.min(0.2, Math.max(2e-5, this.noiseFloor));

    // presence: 0 at <2.2x floor, 1 at >4.7x floor
    const targetP = Math.max(0, Math.min(1, (pre / this.noiseFloor - 2.2) / 2.5));
    const pRate = targetP > this.presence ? 5 : 1.2;
    this.presence += (targetP - this.presence) * Math.min(1, pRate * dt);

    const target = 0.2 * this.sensitivity;
    // Engage relative to the learned floor, not an absolute level: a phone
    // mic hearing music from across the room sits far below any fixed
    // threshold that still rejects silence. Amplifying is always safe -
    // the gate, not the AGC, decides what renders.
    if (pre > Math.max(1e-4, this.noiseFloor * 1.5)) {
      const desired = Math.min(128, Math.max(0.25, this.autoGain * (target / Math.max(this.rms, 1e-3))));
      // Ramp freely — amplifying is what makes flux readable, and the gate
      // (not the AGC) decides what renders. Gating the ramp on presence
      // deadlocked quiet mics: no gain -> no flux -> looks like noise ->
      // no presence -> no gain.
      const rate2 = desired > this.autoGain ? 0.5 : 4.0;
      this.autoGain += (desired - this.autoGain) * Math.min(1, rate2 * dt);
      this.input.gain.setTargetAtTime(this.autoGain, this.ctx.currentTime, 0.1);
    }
  }

  _bandLevel(fromFrac, toFrac) {
    const n = this.freq.length;
    const from = Math.floor(n * fromFrac);
    const to = Math.max(from + 1, Math.floor(n * toFrac));
    let sum = 0;
    for (let i = from; i < to; i++) sum += this.freq[i];
    return Math.min(1, sum / (to - from) / 255);
  }

  _smooth(prev, target, dt) {
    // Fast attack, slower release — feels punchy without flickering
    const rate = target > prev ? 18 : 6;
    return prev + (target - prev) * Math.min(1, rate * dt);
  }

  /**
   * Spectral flux = per-bin frame-to-frame INCREASE in energy. Sustained
   * tones contribute nothing; attacks spike it. `low` covers the kick range
   * (for the discrete detector); `full` covers 0-6kHz (for the envelope, so
   * beats carried by snares/hats through small speakers still count).
   */
  _spectralFlux() {
    const n = Math.floor(this.freq.length * 0.25);
    const lowN = Math.floor(this.freq.length * 0.1);
    let full = 0;
    let low = 0;
    if (this._prevSpec) {
      for (let i = 0; i < n; i++) {
        const d = this.freq[i] - this._prevSpec[i];
        if (d > 0) {
          full += d;
          if (i < lowN) low += d;
        }
      }
      full /= n * 255;
      low /= lowN * 255;
    } else {
      this._prevSpec = new Uint8Array(n);
    }
    this._prevSpec.set(this.freq.subarray(0, n));
    return { full, low };
  }

  /**
   * Music is "active" when the recent envelope shows real onsets AND level.
   * Sticky with ~1.8s of hysteresis: a borderline frame or a quiet bar must
   * not flap this flag (a flap halts the metronome and pauses the dancers) —
   * only sustained silence deactivates it.
   */
  _updateMusicActive(now) {
    let sum = 0;
    let count = 0;
    for (let i = this._envT.length - 1; i >= 0 && now - this._envT[i] < 0.8; i--) {
      sum += this._envV[i];
      count++;
    }
    const recent = count ? sum / count : 0;
    if (recent > 0.002 && this.rms > 0.02 && this.presence > 0.2) this._lastAudible = now;
    this.musicActive = now - this._lastAudible < 1.2;
  }

  /**
   * Discrete beat detection (used before tempo lock): fires when low-band
   * flux exceeds its rolling average, with a refractory period.
   */
  _detectBeat(now, dt, flux) {
    this._fluxHistory.push(flux);
    if (this._fluxHistory.length > 43) this._fluxHistory.shift(); // ~0.7s at 60fps

    const avg = this._fluxHistory.reduce((a, b) => a + b, 0) / this._fluxHistory.length;
    const minGap = Math.max(0.22, this.beatInterval * 0.45);

    this.beat = false;
    if (
      flux > 0.008 &&
      flux > avg * 1.5 + 0.004 &&
      now - this._lastBeatTime > minGap
    ) {
      this.beat = true;
      this.beatPulse = 1;
      // Rough tempo from beat gaps until the autocorrelation lock takes over
      const gap = now - this._lastBeatTime;
      if (!this.tempoLocked && gap > 0.3 && gap < 1.5) {
        this.beatInterval = this.beatInterval * 0.7 + gap * 0.3;
      }
      this._lastBeatTime = now;
    }

    this.beatPulse = Math.max(0, this.beatPulse - dt * 3.5);
    this.beatPhase = Math.min(1, (now - this._lastBeatTime) / this.beatInterval);
  }

  /**
   * Phase-locked metronome (used once tempo is locked): beats fire on the
   * predicted grid, giving visuals a rock-steady pulse even when individual
   * kicks are inaudible. _analyzeTempo re-aligns the grid every 2s.
   */
  _metronome(now, dt) {
    this.beat = false;
    if (now >= this._nextBeat) {
      this.beat = true;
      this.beatPulse = 1;
      this._lastBeatTime = now;
      this._nextBeat += this.beatInterval;
      // catch up after tab sleep / long frame gaps
      while (this._nextBeat <= now) this._nextBeat += this.beatInterval;
    }
    this.beatPulse = Math.max(0, this.beatPulse - dt * 3.5);
    this.beatPhase = Math.min(1, Math.max(0, 1 - (this._nextBeat - now) / this.beatInterval));
  }

  /**
   * Tempo induction by autocorrelating the onset-strength envelope.
   * The envelope is resampled onto a uniform 50Hz grid; autocorrelation over
   * lags spanning 70-180 BPM (scored with a 2x-lag harmonic bonus to resolve
   * octave errors, refined by parabolic interpolation) yields the period.
   * Beat PHASE comes from comb-matching a pulse train at that period against
   * the recent envelope. No discrete beat needs to be detected for this to
   * work — the tempo emerges from all ~8s of evidence at once.
   */
  _analyzeTempo(now) {
    const RATE = 50;
    const span = this._envT.length ? now - this._envT[0] : 0;
    if (this._envT.length < 100 || span < 4 || !this.musicActive) {
      this._degradeLock();
      return;
    }

    const N = Math.min(Math.floor(span * RATE), 8 * RATE);
    const tStart = now - N / RATE;
    const e = new Float32Array(N);
    for (let i = 0; i < this._envT.length; i++) {
      const idx = Math.floor((this._envT[i] - tStart) * RATE);
      if (idx >= 0 && idx < N && this._envV[i] > e[idx]) e[idx] = this._envV[i];
    }
    let mean = 0;
    for (let i = 0; i < N; i++) mean += e[i];
    mean /= N;
    for (let i = 0; i < N; i++) e[i] -= mean;

    let energy = 0;
    for (let i = 0; i < N; i++) energy += e[i] * e[i];
    energy /= N;
    if (energy < 1e-8) {
      this._degradeLock();
      return;
    }

    const minLag = Math.round((RATE * 60) / 180);
    const maxLag = Math.round((RATE * 60) / 70);
    const acMax = Math.min(2 * maxLag + 1, N - 1);
    const ac = new Float32Array(acMax + 1);
    for (let lag = minLag; lag <= acMax; lag++) {
      let s = 0;
      for (let i = lag; i < N; i++) s += e[i] * e[i - lag];
      ac[lag] = s / (N - lag) / energy; // normalized: 1 = perfectly periodic
    }

    const score = (lag) => {
      if (lag < minLag || lag > maxLag) return -1;
      const harmonic = 2 * lag <= acMax ? ac[2 * lag] : 0;
      return ac[lag] + 0.5 * harmonic;
    };
    let bestLag = 0;
    let bestScore = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const s = score(lag);
      if (s > bestScore) {
        bestScore = s;
        bestLag = lag;
      }
    }

    const conf = Math.min(1, Math.max(0, bestScore * 0.8));
    if (conf < 0.2) {
      // One noisy window (a fill, a breakdown) must not drop an established
      // lock while music is playing — require consecutive failures.
      this._badWindows++;
      if (!this.musicActive || this._badWindows >= 2 || !this.tempoLocked) this._degradeLock();
      return;
    }
    this._badWindows = 0;

    // Parabolic refinement for sub-sample (sub-BPM) precision
    const s1 = score(bestLag - 1);
    const s2 = bestScore;
    const s3 = score(bestLag + 1);
    let delta = 0;
    const denom = s1 - 2 * s2 + s3;
    if (s1 >= 0 && s3 >= 0 && Math.abs(denom) > 1e-9) {
      delta = Math.max(-0.5, Math.min(0.5, (0.5 * (s1 - s3)) / denom));
    }
    const period = (bestLag + delta) / RATE;

    // Tempo continuity: small drift blends smoothly, a real change snaps
    if (Math.abs(period - this.beatInterval) / this.beatInterval < 0.08) {
      this.beatInterval = this.beatInterval * 0.6 + period * 0.4;
    } else {
      this.beatInterval = period;
    }
    this.bpm = 60 / this.beatInterval;
    this.bpmConfidence = conf;

    // ---- phase: comb-match a pulse train at the found period ----
    const periodSamples = this.beatInterval * RATE;
    const combSpan = Math.min(N, 4 * RATE);
    const nPulses = Math.max(1, Math.floor(combSpan / periodSamples) - 1);
    const steps = Math.max(1, Math.round(periodSamples));
    let bestOff = 0;
    let bestSum = -Infinity;
    for (let o = 0; o < steps; o++) {
      let sum = 0;
      for (let k = 0; k <= nPulses; k++) {
        const idx = N - 1 - o - Math.round(k * periodSamples);
        if (idx >= 0) sum += e[idx];
      }
      if (sum > bestSum) {
        bestSum = sum;
        bestOff = o;
      }
    }
    let aligned = now - bestOff / RATE; // most recent beat location
    while (aligned + this.beatInterval < now) aligned += this.beatInterval;
    const predicted = aligned + this.beatInterval; // first beat after `now`

    if (this.tempoLocked) {
      // nudge rather than jump, so visuals don't stutter
      let diff = predicted - this._nextBeat;
      const T = this.beatInterval;
      diff = ((diff % T) + 1.5 * T) % T - 0.5 * T; // center into [-T/2, T/2)
      this._nextBeat += Math.max(-0.2 * T, Math.min(0.2 * T, diff));
      while (this._nextBeat <= now) this._nextBeat += T;
    } else {
      this._nextBeat = predicted;
      this.tempoLocked = true;
    }
  }

  _degradeLock() {
    this.bpmConfidence *= 0.6;
    if (this.bpmConfidence < 0.12) {
      this.tempoLocked = false;
      if (this.bpmConfidence < 0.03) {
        this.bpmConfidence = 0;
        this.bpm = 0;
      }
    }
  }
}
