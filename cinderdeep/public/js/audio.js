// Cinderdeep — audio. Everything is synthesized with WebAudio: no samples, no files.
//
// Public contract: `audio` + `SFX_NAMES` (see spec). Internally the whole graph is
// built by createEngine(ctx) against any BaseAudioContext, so it can be rendered
// with an OfflineAudioContext for testing (_renderForTest).

export const SFX_NAMES = [
  'hover', 'select', 'deselect', 'deal', 'flip', 'slide', 'shuffle', 'equip',
  'slash', 'punch', 'hurt', 'drink', 'wasted', 'flee', 'lootTick', 'nerveUp',
  'nerveLost', 'roomClear', 'button', 'error', 'win', 'lose',
];

// ---------------------------------------------------------------- helpers

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const semis = (s) => Math.pow(2, s / 12);
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);

function mulberry32(a) {
  a >>>= 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Attack / decay / sustain / release on an AudioParam using only ramps (no setTarget),
// so every event is well-ordered. Starts and ends at exactly 0. Returns the end time.
function adsr(param, t, peak, a, d, s, dur, r) {
  peak = Math.max(peak, 1e-4);
  const t1 = t + Math.max(a, 0.001);
  const tRel = Math.max(t + dur, t1 + 0.002);
  const t2 = t1 + Math.max(d, 0.005);
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t1);
  let relFrom;
  if (s >= 0.999) {
    param.setValueAtTime(peak, tRel);
    relFrom = peak;
  } else if (tRel >= t2) {
    param.exponentialRampToValueAtTime(Math.max(peak * s, 1e-4), t2);
    param.setValueAtTime(Math.max(peak * s, 1e-4), tRel);
    relFrom = peak * s;
  } else {
    const v = Math.max(peak * Math.pow(Math.max(s, 1e-4), (tRel - t1) / (t2 - t1)), 1e-4);
    param.exponentialRampToValueAtTime(v, tRel);
    relFrom = v;
  }
  const tEnd = tRel + Math.max(r, 0.005);
  param.exponentialRampToValueAtTime(Math.min(1e-4, relFrom), tEnd);
  param.linearRampToValueAtTime(0, tEnd + 0.004);
  return tEnd + 0.004;
}

// Percussive envelope: 0 -> peak (attack) -> [hold] -> exponential decay -> 0.
function perc(param, t, peak, a, d, hold = 0) {
  return adsr(param, t, peak, a, 0.005, 0.999, a + hold, d);
}

function makeNoiseBuffer(ctx, seconds, rand) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = rand() * 2 - 1;
  return buf;
}

function makeImpulse(ctx, seconds, rand) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len;
      // darker as it decays: one-pole lowpass whose coefficient grows with time
      const k = 0.55 - 0.45 * x;
      lp = lp + k * ((rand() * 2 - 1) - lp);
      const pre = i < 0.004 * ctx.sampleRate ? i / (0.004 * ctx.sampleRate) : 1;
      d[i] = lp * Math.pow(1 - x, 2.2) * Math.exp(-x * 2.5) * pre;
    }
  }
  return buf;
}

// Linear below 0.75, smooth knee above; the node is fed at half level so the curve
// covers input amplitudes up to 2.0 and never outputs more than ~0.98.
function makeSoftClipCurve() {
  const n = 4096;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) * 2 - 1) * 2;
    const m = Math.abs(a);
    const y = m < 0.75 ? m : 0.75 + 0.23 * Math.tanh((m - 0.75) / 0.23);
    c[i] = Math.sign(a) * y;
  }
  return c;
}

function makeDriveCurve(k) {
  const n = 1024;
  const c = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / norm;
  }
  return c;
}

// ---------------------------------------------------------------- music data

// Chords: b = bass midi, v = rootless voicing (midi), in D dorian-ish territory.
const CH = {
  Dm9: { b: 38, v: [53, 57, 60, 64] },
  G13: { b: 43, v: [53, 57, 59, 64] },
  Cmaj9: { b: 36, v: [52, 55, 59, 62] },
  Am9: { b: 45, v: [55, 60, 64, 71] },
  Bbmaj9: { b: 46, v: [57, 60, 62, 65] },
  Gm9: { b: 43, v: [53, 57, 58, 62] },
  C9: { b: 36, v: [52, 58, 62, 67] },
  Fmaj9: { b: 41, v: [57, 60, 64, 67] },
  Em11: { b: 40, v: [55, 59, 62, 69] },
  A9sus: { b: 45, v: [55, 59, 62, 64] },
};
const PHRASES = [
  ['Dm9', 'G13', 'Dm9', 'G13'],
  ['Dm9', 'G13', 'Cmaj9', 'Am9'],
  ['Bbmaj9', 'Am9', 'Gm9', 'A9sus'],
  ['Fmaj9', 'Em11', 'Dm9', 'A9sus'],
  ['Gm9', 'C9', 'Fmaj9', 'Bbmaj9'],
  ['Dm9', 'Bbmaj9', 'Cmaj9', 'A9sus'],
];
const NEXT_PHRASE = [[1, 5, 0, 3], [2, 3, 0], [3, 4, 0], [0, 1, 4], [5, 0, 1], [1, 2, 3, 0]];

// [step, semitones over bass, length in steps, velocity]
const BASS_PATTERNS = [
  [[0, 0, 6, 1], [7, 0, 2, 0.6], [10, 7, 3, 0.8], [14, 12, 2, 0.5]],
  [[0, 0, 8, 1], [10, -5, 2, 0.7], [12, 0, 4, 0.8]],
  [[0, 0, 3, 1], [3, 0, 2, 0.5], [6, 7, 4, 0.8], [11, 10, 2, 0.6], [14, 7, 2, 0.6]],
  [[0, 0, 11, 1], [13, 7, 3, 0.6]],
];
const BASS_DANGER = [[0, 0, 5, 1], [8, 0, 5, 0.85]];
// [step, length in steps, velocity]
const COMP_PATTERNS = [
  [[0, 7, 1], [7, 3, 0.6], [10, 5, 0.75]],
  [[0, 13, 1], [14, 2, 0.4]],
  [[0, 3, 0.9], [3, 5, 0.7], [10, 6, 0.8]],
  [[0, 6, 0.9], [6, 2, 0.5], [8, 6, 0.8], [14, 2, 0.4]],
];
const KICKS = [[0, 10], [0, 7, 10], [0, 6, 10], [0, 10, 13]];
const LEAD_SCALE = [62, 65, 67, 69, 72, 74, 77, 79]; // D minor pentatonic
const LEAD_SLOTS = [0, 3, 4, 6, 8, 10, 12, 14, 16, 19, 20, 22, 24, 26];

// ---------------------------------------------------------------- engine

export function createEngine(ctx, options = {}) {
  const rand = mulberry32(options.seed != null ? options.seed : (Math.random() * 2 ** 32) >>> 0);
  const R = (a, b) => a + (b - a) * rand();
  const pick = (arr) => arr[Math.floor(rand() * arr.length) % arr.length];
  const jit = (cents) => semis(R(-cents, cents) / 100);
  const hasPanner = typeof ctx.createStereoPanner === 'function';
  const off = options.off || {}; // test-only: silence music layers for profiling

  const vol = Object.assign({ master: 0.8, music: 0.5, sfx: 0.9 }, options.volumes || {});
  let muted = !!options.muted;
  const volGain = (v) => clamp(v, 0, 1) ** 2; // perceptual-ish taper

  const noiseBuf = makeNoiseBuffer(ctx, 2, rand);
  const driveCurve = makeDriveCurve(3);
  let created = 0; // node counter (for tests)

  // ---- master chain
  const master = ctx.createGain();
  master.gain.value = muted ? 0 : volGain(vol.master);
  if (options.rawOut) {
    master.connect(ctx.destination);
  } else {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    const pre = ctx.createGain();
    pre.gain.value = 0.5;
    const clip = ctx.createWaveShaper();
    clip.curve = makeSoftClipCurve();
    master.connect(comp);
    comp.connect(pre);
    pre.connect(clip);
    clip.connect(ctx.destination);
  }

  // ---- reverb (shared)
  const verb = ctx.createConvolver();
  verb.buffer = makeImpulse(ctx, 2.2, rand);
  const verbRet = ctx.createGain();
  verbRet.gain.value = 0.9;
  verb.connect(verbRet);
  verbRet.connect(master);

  // ---- sfx bus
  const sfxVol = ctx.createGain();
  sfxVol.gain.value = volGain(vol.sfx);
  sfxVol.connect(master);
  const sfxVolWet = ctx.createGain();
  sfxVolWet.gain.value = volGain(vol.sfx);
  sfxVolWet.connect(verb);
  const sfxDry = ctx.createGain();
  sfxDry.connect(sfxVol);
  const sfxWet = ctx.createGain();
  sfxWet.connect(sfxVolWet);

  // ---- music bus
  const musicVol = ctx.createGain();
  musicVol.gain.value = volGain(vol.music);
  musicVol.connect(master);
  const musicVolWet = ctx.createGain();
  musicVolWet.gain.value = volGain(vol.music);
  musicVolWet.connect(verb);
  const musicFade = ctx.createGain();
  musicFade.gain.value = 0;
  const musicFadeWet = ctx.createGain();
  musicFadeWet.gain.value = 0;
  musicFade.connect(musicVol);
  musicFadeWet.connect(musicVolWet);

  // musicPre -> tape wobble -> fade -> volume
  const musicPre = ctx.createGain();
  const wobble = ctx.createDelay(0.1);
  wobble.delayTime.value = 0.012;
  const wLfo = ctx.createOscillator();
  wLfo.frequency.value = 0.31;
  const wLfoG = ctx.createGain();
  wLfoG.gain.value = 0.0019;
  const fLfo = ctx.createOscillator();
  fLfo.frequency.value = 4.7;
  const fLfoG = ctx.createGain();
  fLfoG.gain.value = 0.00004;
  wLfo.connect(wLfoG);
  wLfoG.connect(wobble.delayTime);
  fLfo.connect(fLfoG);
  fLfoG.connect(wobble.delayTime);
  wLfo.start();
  fLfo.start();
  musicPre.connect(wobble);
  wobble.connect(musicFade);

  // tonal bus (keys, pads, arp) with slowly moving lowpass
  const tonal = ctx.createGain();
  const tonalF = ctx.createBiquadFilter();
  tonalF.type = 'lowpass';
  tonalF.frequency.value = 2600;
  tonalF.Q.value = 0.8;
  const tLfo = ctx.createOscillator();
  tLfo.frequency.value = 0.043;
  const tLfoG = ctx.createGain();
  tLfoG.gain.value = 550; // cents
  tLfo.connect(tLfoG);
  tLfoG.connect(tonalF.detune);
  tLfo.start();
  tonal.connect(tonalF);
  tonalF.connect(musicPre);
  const tonalSend = ctx.createGain();
  tonalSend.gain.value = 0.35;
  tonalF.connect(tonalSend);
  tonalSend.connect(musicFadeWet);

  // lead bus with dotted-eighth echo
  const lead = ctx.createGain();
  lead.connect(musicPre);
  const echo = ctx.createDelay(2);
  const echoFb = ctx.createGain();
  echoFb.gain.value = 0.32;
  const echoF = ctx.createBiquadFilter();
  echoF.type = 'lowpass';
  echoF.frequency.value = 2200;
  const echoSend = ctx.createGain();
  echoSend.gain.value = 0.35;
  lead.connect(echoSend);
  echoSend.connect(echo);
  echo.connect(echoF);
  echoF.connect(echoFb);
  echoFb.connect(echo);
  echoF.connect(musicPre);
  const leadVerb = ctx.createGain();
  leadVerb.gain.value = 0.4;
  lead.connect(leadVerb);
  leadVerb.connect(musicFadeWet);

  // drums & bass go straight in
  const drums = ctx.createGain();
  drums.connect(musicPre);
  const bassBus = ctx.createGain();
  bassBus.connect(musicPre);

  // danger drone
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0;
  const droneF = ctx.createBiquadFilter();
  droneF.type = 'lowpass';
  droneF.frequency.value = 260;
  droneF.Q.value = 2;
  droneF.connect(droneGain);
  droneGain.connect(musicPre);
  let droneOscs = null;

  // level taps (pre-volume so visuals still pulse when music volume is low)
  let anLow = null, anFull = null, anBufLow = null, anBufFull = null;
  if (options.analysers !== false && typeof ctx.createAnalyser === 'function') {
    const lowF = ctx.createBiquadFilter();
    lowF.type = 'lowpass';
    lowF.frequency.value = 160;
    anLow = ctx.createAnalyser();
    anLow.fftSize = 512;
    anFull = ctx.createAnalyser();
    anFull.fftSize = 512;
    musicFade.connect(lowF);
    lowF.connect(anLow);
    musicFade.connect(anFull);
    anBufLow = new Float32Array(anLow.fftSize);
    anBufFull = new Float32Array(anFull.fftSize);
  }

  // ------------------------------------------------------------ sfx voices

  const voices = []; // active sfx voices (pruned by end time)
  let maxVoices = 0;
  const CAP = { lootTick: 8, hover: 3, deal: 6, flip: 4, slide: 4, select: 4, deselect: 4, button: 4 };
  const GLOBAL_CAP = 32;

  function makeVoice(name, t, gainScale, pan, wet) {
    const v = { name, t, end: t + 0.05, srcs: [], nodes: [], done: 0, killed: false };
    const out = ctx.createGain();
    out.gain.value = gainScale;
    v.out = out;
    v.gainScale = gainScale;
    v.nodes.push(out);
    let head = out;
    if (pan && hasPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      out.connect(p);
      v.nodes.push(p);
      head = p;
    }
    head.connect(sfxDry);
    if (wet > 0) {
      const w = ctx.createGain();
      w.gain.value = wet;
      head.connect(w);
      w.connect(sfxWet);
      v.nodes.push(w);
    }
    created += v.nodes.length;
    v.g = (dest, value = 0) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(dest || out);
      v.nodes.push(g);
      created++;
      return g;
    };
    v.f = (type, freq, q, dest) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(dest || out);
      v.nodes.push(f);
      created++;
      return f;
    };
    v.pan = (value, dest) => {
      if (!hasPanner) return dest || out;
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(value, -1, 1);
      p.connect(dest || out);
      v.nodes.push(p);
      created++;
      return p;
    };
    v.shaper = (dest) => {
      const s = ctx.createWaveShaper();
      s.curve = driveCurve;
      s.connect(dest || out);
      v.nodes.push(s);
      created++;
      return s;
    };
    const addSrc = (src, t0, t1) => {
      src.start(t0);
      src.stop(t1);
      v.srcs.push(src);
      created++;
      if (t1 > v.end) v.end = t1;
      return src;
    };
    v.osc = (type, freq, t0, t1, dest) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.connect(dest);
      return addSrc(o, t0, t1);
    };
    v.noise = (t0, t1, dest, rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      s.loop = true;
      s.loopStart = 0;
      s.loopEnd = noiseBuf.duration;
      s.playbackRate.value = rate;
      s.connect(dest);
      src_offset(s, t0, t1);
      v.srcs.push(s);
      created++;
      if (t1 > v.end) v.end = t1;
      return s;
    };
    const src_offset = (s, t0, t1) => {
      s.start(t0, R(0, noiseBuf.duration * 0.9));
      s.stop(t1);
    };
    v.finish = () => {
      const all = v.srcs;
      const total = all.length;
      const cleanup = () => {
        if (++v.done < total) return;
        for (const s of all) { try { s.disconnect(); } catch (e) { /* */ } }
        for (const n of v.nodes) { try { n.disconnect(); } catch (e) { /* */ } }
      };
      for (const s of all) s.onended = cleanup;
    };
    v.kill = (now) => {
      if (v.killed) return;
      v.killed = true;
      const at = Math.max(now, v.t);
      try {
        out.gain.cancelScheduledValues(at);
        out.gain.setValueAtTime(v.gainScale, at);
        out.gain.linearRampToValueAtTime(0, at + 0.012);
      } catch (e) { /* */ }
      for (const s of v.srcs) { try { s.stop(at + 0.015); } catch (e) { /* */ } }
      v.end = at + 0.015;
    };
    return v;
  }

  function admit(name, now) {
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < now) voices.splice(i, 1);
    const cap = CAP[name] || 6;
    const same = voices.filter((v) => v.name === name && !v.killed);
    if (same.length >= cap) same[0].kill(now);
    const live = voices.filter((v) => !v.killed);
    if (live.length >= GLOBAL_CAP) live[0].kill(now);
  }

  const lastFire = {};

  // Each SFX: (v, t, o) where o = { P: pitch ratio, I: intensity 0..1, p: semitones }
  const SFX = {
    hover(v, t, o) {
      const g = v.g();
      perc(g.gain, t, 0.13, 0.002, 0.035);
      v.osc('sine', 2350 * o.P * jit(45), t, t + 0.06, g);
      const hp = v.f('highpass', 5200, 0.7);
      const ng = v.g(hp);
      perc(ng.gain, t, 0.035, 0.001, 0.012);
      v.noise(t, t + 0.03, ng);
    },
    select(v, t, o) {
      const f = 660 * o.P * jit(12);
      const lp = v.f('lowpass', 3800, 0.7);
      const g = v.g(lp);
      perc(g.gain, t, 0.26, 0.003, 0.16);
      const a = v.osc('triangle', f * 0.78, t, t + 0.2, g);
      a.frequency.setValueAtTime(f * 0.78, t);
      a.frequency.exponentialRampToValueAtTime(f, t + 0.035);
      const g2 = v.g();
      perc(g2.gain, t, 0.07, 0.002, 0.07);
      const b = v.osc('sine', f * 2, t, t + 0.1, g2);
      b.frequency.setValueAtTime(f * 1.56, t);
      b.frequency.exponentialRampToValueAtTime(f * 2, t + 0.035);
    },
    deselect(v, t, o) {
      const f = 560 * o.P * jit(12);
      const lp = v.f('lowpass', 2600, 0.7);
      const g = v.g(lp);
      perc(g.gain, t, 0.22, 0.003, 0.14);
      const a = v.osc('triangle', f, t, t + 0.18, g);
      a.frequency.setValueAtTime(f, t);
      a.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.06);
    },
    deal(v, t, o) {
      const c = 2700 * o.P * R(0.82, 1.2);
      const d = R(0.055, 0.085);
      const bp = v.f('bandpass', c, 0.8);
      bp.frequency.setValueAtTime(c, t);
      bp.frequency.exponentialRampToValueAtTime(c * 0.35, t + d);
      const ng = v.g(bp);
      perc(ng.gain, t, 0.9 * R(0.85, 1), 0.002, d);
      v.noise(t, t + d + 0.02, ng, R(0.9, 1.1));
      const hp = v.f('highpass', 6500, 0.7);
      const hg = v.g(hp);
      perc(hg.gain, t, 0.12, 0.001, 0.018);
      v.noise(t, t + 0.03, hg);
      const bg = v.g();
      perc(bg.gain, t + 0.004, 0.1, 0.002, 0.045);
      const b = v.osc('sine', 230 * o.P, t + 0.004, t + 0.07, bg);
      b.frequency.setValueAtTime(230 * o.P, t + 0.004);
      b.frequency.exponentialRampToValueAtTime(90 * o.P, t + 0.05);
    },
    flip(v, t, o) {
      const bp = v.f('bandpass', 1800, 1.1);
      bp.frequency.setValueAtTime(1600 * o.P, t);
      bp.frequency.exponentialRampToValueAtTime(4400 * o.P, t + 0.05);
      const g = v.g(bp);
      perc(g.gain, t, 0.7, 0.002, 0.045);
      v.noise(t, t + 0.06, g);
      const t2 = t + 0.045 + R(0, 0.008);
      const bp2 = v.f('bandpass', 3200 * o.P, 1.5);
      const g2 = v.g(bp2);
      perc(g2.gain, t2, 0.6, 0.001, 0.022);
      v.noise(t2, t2 + 0.035, g2);
      const tg = v.g();
      perc(tg.gain, t, 0.05, 0.003, 0.04);
      const s = v.osc('sine', 900 * o.P, t, t + 0.06, tg);
      s.frequency.exponentialRampToValueAtTime(1500 * o.P, t + 0.04);
    },
    slide(v, t, o) {
      const bp = v.f('bandpass', 700, 1.4);
      bp.frequency.setValueAtTime(650 * o.P, t);
      bp.frequency.exponentialRampToValueAtTime(1700 * o.P, t + 0.18);
      const lp = v.f('lowpass', 5000, 0.7, bp);
      const g = v.g(lp);
      adsr(g.gain, t, 0.75, 0.04, 0.1, 0.6, 0.12, 0.08);
      v.noise(t, t + 0.25, g, R(0.9, 1.1));
    },
    shuffle(v, t, o) {
      const n = 9;
      let tk = t;
      for (let k = 0; k < n; k++) {
        const env = 0.45 + 0.55 * Math.sin((Math.PI * (k + 0.5)) / n);
        const c = 3000 * o.P * R(0.8, 1.2);
        const d = R(0.03, 0.05);
        const pn = v.pan(k % 2 ? 0.25 : -0.25);
        const bp = v.f('bandpass', c, 0.9, pn);
        bp.frequency.setValueAtTime(c, tk);
        bp.frequency.exponentialRampToValueAtTime(c * 0.4, tk + d);
        const g = v.g(bp);
        perc(g.gain, tk, 0.75 * env, 0.0015, d);
        v.noise(tk, tk + d + 0.01, g);
        tk += R(0.03, 0.048);
      }
      const te = tk + 0.03;
      const lp = v.f('lowpass', 900, 0.7);
      const ng = v.g(lp);
      perc(ng.gain, te, 0.6, 0.002, 0.05);
      v.noise(te, te + 0.07, ng);
      const bg = v.g();
      perc(bg.gain, te, 0.16, 0.002, 0.07);
      const b = v.osc('sine', 170 * o.P, te, te + 0.09, bg);
      b.frequency.exponentialRampToValueAtTime(80 * o.P, te + 0.07);
    },
    button(v, t, o) {
      const lp = v.f('lowpass', 1500, 1);
      const g = v.g(lp);
      perc(g.gain, t, 0.2, 0.001, 0.06);
      const a = v.osc('square', 230 * o.P, t, t + 0.08, g);
      a.frequency.setValueAtTime(230 * o.P, t);
      a.frequency.exponentialRampToValueAtTime(115 * o.P, t + 0.035);
      const hp = v.f('highpass', 3200, 0.7);
      const ng = v.g(hp);
      perc(ng.gain, t, 0.3, 0.0005, 0.009);
      v.noise(t, t + 0.02, ng);
      const bg = v.g();
      perc(bg.gain, t, 0.28, 0.002, 0.07);
      const b = v.osc('sine', 125 * o.P, t, t + 0.09, bg);
      b.frequency.exponentialRampToValueAtTime(80 * o.P, t + 0.07);
    },
    error(v, t, o) {
      [0, 0.13].forEach((dt, k) => {
        const f = (k ? 98 : 110) * o.P;
        const lp = v.f('lowpass', 750, 2);
        const g = v.g(lp);
        perc(g.gain, t + dt, 0.12, 0.006, 0.06, 0.06);
        v.osc('sawtooth', f, t + dt, t + dt + 0.15, g);
        v.osc('sawtooth', f * 1.012, t + dt, t + dt + 0.15, g);
        v.osc('square', f * 0.5, t + dt, t + dt + 0.15, g);
      });
    },
    equip(v, t, o) {
      const base = 920 * o.P * jit(10);
      const ratios = [1, 1.58, 2.76, 3.93, 5.4, 6.79];
      const amps = [0.1, 0.075, 0.07, 0.05, 0.04, 0.03];
      const decs = [0.75, 0.6, 0.45, 0.35, 0.25, 0.18];
      ratios.forEach((r, i) => {
        const g = v.g();
        perc(g.gain, t + 0.01, amps[i], 0.003, decs[i]);
        const s = v.osc('sine', base * r, t + 0.01, t + 0.02 + decs[i] + 0.02, g);
        s.frequency.setValueAtTime(base * r * 0.97, t + 0.01);
        s.frequency.exponentialRampToValueAtTime(base * r, t + 0.04);
      });
      const bp = v.f('bandpass', 3000, 1.4);
      bp.frequency.setValueAtTime(2600 * o.P, t);
      bp.frequency.exponentialRampToValueAtTime(7500 * o.P, t + 0.13);
      const ng = v.g(bp);
      adsr(ng.gain, t, 0.55, 0.015, 0.06, 0.5, 0.06, 0.08);
      v.noise(t, t + 0.18, ng);
      const kg = v.g();
      perc(kg.gain, t, 0.16, 0.001, 0.045);
      const k = v.osc('triangle', 320 * o.P, t, t + 0.06, kg);
      k.frequency.exponentialRampToValueAtTime(150 * o.P, t + 0.04);
    },
    slash(v, t, o) {
      const bp = v.f('bandpass', 500, 2);
      bp.frequency.setValueAtTime(450 * o.P, t);
      bp.frequency.exponentialRampToValueAtTime(5200 * o.P, t + 0.12);
      const ng = v.g(bp);
      adsr(ng.gain, t, 1.0, 0.09, 0.02, 0.9, 0.09, 0.06);
      v.noise(t, t + 0.18, ng);
      const tb = t + 0.095;
      const hp = v.f('highpass', 700, 0.7);
      const sg = v.g(hp);
      perc(sg.gain, tb, 0.14, 0.001, 0.07);
      const s = v.osc('sawtooth', 1900 * o.P, tb, tb + 0.09, sg);
      s.frequency.setValueAtTime(1900 * o.P, tb);
      s.frequency.exponentialRampToValueAtTime(380 * o.P, tb + 0.06);
      const ch = v.f('highpass', 4200, 0.7);
      const cg = v.g(ch);
      perc(cg.gain, tb, 0.35, 0.0005, 0.03);
      v.noise(tb, tb + 0.045, cg);
    },
    punch(v, t, o) {
      const sh = v.shaper();
      const bg = v.g(sh);
      perc(bg.gain, t, 0.5, 0.002, 0.17);
      const b = v.osc('sine', 155 * o.P, t, t + 0.2, bg);
      b.frequency.setValueAtTime(155 * o.P, t);
      b.frequency.exponentialRampToValueAtTime(48 * o.P, t + 0.12);
      const mg = v.g();
      perc(mg.gain, t, 0.16, 0.001, 0.05);
      const m = v.osc('triangle', 320 * o.P, t, t + 0.07, mg);
      m.frequency.exponentialRampToValueAtTime(90 * o.P, t + 0.05);
      const lp = v.f('lowpass', 1300, 0.8);
      const ng = v.g(lp);
      perc(ng.gain, t, 0.7, 0.001, 0.04);
      v.noise(t, t + 0.06, ng);
    },
    hurt(v, t, o) {
      const I = o.I;
      const k = 0.55 + 0.55 * I;
      const f0 = 112 * o.P * (1 - 0.25 * I);
      const bd = 0.28 + 0.22 * I;
      const sh = v.shaper();
      const bg = v.g(sh);
      perc(bg.gain, t, 0.42 * k, 0.002, bd);
      const b = v.osc('sine', f0, t, t + bd + 0.03, bg);
      b.frequency.setValueAtTime(f0, t);
      b.frequency.exponentialRampToValueAtTime(f0 * 0.33, t + bd * 0.8);
      [0, 0.028].forEach((dt, i) => {
        const bp = v.f('bandpass', (i ? 1300 : 800) * o.P, 0.9);
        const cs = v.shaper(bp);
        const cg = v.g(cs);
        perc(cg.gain, t + dt, 0.55 * k, 0.001, 0.06 + 0.06 * I);
        v.noise(t + dt, t + dt + 0.15 + 0.06 * I, cg, 0.5);
      });
      const lp = v.f('lowpass', 380, 1);
      const gg = v.g(lp);
      perc(gg.gain, t, 0.13 * k, 0.003, 0.22 + 0.15 * I);
      const s = v.osc('sawtooth', 58 * o.P, t, t + 0.42 + 0.15 * I, gg);
      s.frequency.exponentialRampToValueAtTime(38 * o.P, t + 0.35);
    },
    drink(v, t, o) {
      const f = 392 * o.P;
      const steps = [0, 3, 5, 7, 10];
      let tk = t;
      steps.forEach((s, i) => {
        const fi = f * semis(s) * jit(8);
        const g = v.g();
        perc(g.gain, tk, 0.3, 0.004, 0.07);
        const b = v.osc('sine', fi, tk, tk + 0.09, g);
        b.frequency.setValueAtTime(fi * 0.62, tk);
        b.frequency.exponentialRampToValueAtTime(fi, tk + 0.045);
        tk += R(0.062, 0.078);
        if (i === 2) tk += 0.02;
      });
      const ts = tk + 0.02;
      [4, 6, 8].forEach((m, i) => {
        const g = v.g();
        perc(g.gain, ts + i * 0.035, 0.08, 0.002, 0.35 - i * 0.07);
        v.osc('sine', f * m * (i === 1 ? 1.0 : 1.0), ts + i * 0.035, ts + i * 0.035 + 0.4, g);
      });
    },
    wasted(v, t, o) {
      const f = 520 * o.P;
      const lp = v.f('lowpass', 2200, 1);
      lp.frequency.setValueAtTime(2200, t);
      lp.frequency.exponentialRampToValueAtTime(380, t + 0.42);
      const g = v.g(lp);
      adsr(g.gain, t, 0.24, 0.01, 0.15, 0.6, 0.18, 0.25);
      const a = v.osc('triangle', f, t, t + 0.48, g);
      const sq = v.g(lp);
      adsr(sq.gain, t, 0.05, 0.01, 0.15, 0.6, 0.18, 0.25);
      const b = v.osc('square', f * 0.5, t, t + 0.48, sq);
      for (const x of [a, b]) {
        const base = x === a ? f : f * 0.5;
        x.frequency.setValueAtTime(base, t);
        x.frequency.exponentialRampToValueAtTime(base * 0.27, t + 0.42);
      }
      const lg = v.g(null, 18 * o.P);
      v.osc('sine', 9, t, t + 0.48, lg);
      lg.disconnect();
      lg.connect(a.frequency);
    },
    flee(v, t, o) {
      const pn = v.pan(0);
      if (pn.pan) {
        pn.pan.setValueAtTime(0.1, t);
        pn.pan.linearRampToValueAtTime(-0.75, t + 0.32);
      }
      const bp = v.f('bandpass', 3500, 1.3, pn);
      bp.frequency.setValueAtTime(3600 * o.P, t);
      bp.frequency.exponentialRampToValueAtTime(420 * o.P, t + 0.32);
      const g = v.g(bp);
      adsr(g.gain, t, 0.9, 0.05, 0.1, 0.6, 0.18, 0.12);
      v.noise(t, t + 0.36, g);
      for (let k = 0; k < 5; k++) {
        const tk = t + 0.04 + k * R(0.04, 0.05);
        const tg = v.g(pn);
        perc(tg.gain, tk, 0.09 * (1 - k * 0.12), 0.001, 0.025);
        v.osc('triangle', 1500 * o.P * (1 - k * 0.09) * jit(20), tk, tk + 0.04, tg);
      }
    },
    lootTick(v, t, o) {
      // fold very high pitches so a long run stays musical (D5 base, ~+36 st max)
      let p = o.p;
      if (p > 24) p = 24 + (p - 24) * 0.5;
      p = clamp(p, -24, 36);
      const f = 587.33 * semis(p) * jit(5);
      const comp = f > 1200 ? Math.pow(1200 / f, 0.45) : 1;
      const a = 0.34 * comp;
      const partials = [[1, a, 0.15], [2, a * 0.32, 0.08], [3.01, a * 0.1, 0.045]];
      for (const [m, amp, d] of partials) {
        if (f * m > 16000) continue;
        const g = v.g();
        perc(g.gain, t, amp, 0.0025, d);
        v.osc('sine', f * m, t, t + d + 0.02, g);
      }
    },
    nerveUp(v, t, o) {
      const f = 293.66 * o.P;
      const lp = v.f('lowpass', 900, 2);
      lp.frequency.setValueAtTime(900, t);
      lp.frequency.exponentialRampToValueAtTime(5500, t + 0.07);
      lp.frequency.exponentialRampToValueAtTime(1800, t + 0.4);
      [0, 7, 12, 14, 19].forEach((s) => {
        const fi = f * semis(s);
        const g = v.g(lp);
        perc(g.gain, t, 0.08, 0.005, 0.4, 0.03);
        for (const dc of [-9, 9]) {
          const x = v.osc('sawtooth', fi, t, t + 0.48, g);
          x.detune.value = dc;
          x.frequency.setValueAtTime(fi * semis(-2), t);
          x.frequency.exponentialRampToValueAtTime(fi, t + 0.06);
        }
      });
      [24, 28, 31, 36].forEach((s, i) => {
        const tt = t + 0.06 + i * 0.04;
        const g = v.g();
        perc(g.gain, tt, 0.09, 0.002, 0.18);
        v.osc('sine', f * semis(s), tt, tt + 0.22, g);
      });
    },
    nerveLost(v, t, o) {
      const f = 220 * o.P;
      const lp = v.f('lowpass', 2400, 1.5);
      lp.frequency.setValueAtTime(2400, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + 0.65);
      [0, 3, 7].forEach((s) => {
        const fi = f * semis(s);
        const g = v.g(lp);
        adsr(g.gain, t, 0.07, 0.01, 0.2, 0.6, 0.35, 0.3);
        for (const dc of [-10, 10]) {
          const x = v.osc('sawtooth', fi, t, t + 0.7, g);
          x.detune.value = dc;
          x.frequency.setValueAtTime(fi, t);
          x.frequency.exponentialRampToValueAtTime(fi * 0.5, t + 0.62);
        }
      });
      const bg = v.g();
      perc(bg.gain, t, 0.22, 0.004, 0.3);
      const b = v.osc('sine', 110 * o.P, t, t + 0.36, bg);
      b.frequency.exponentialRampToValueAtTime(52 * o.P, t + 0.3);
    },
    roomClear(v, t, o) {
      const f = 587.33 * o.P;
      [[0, 0, 0.3], [7, 0.09, 0.3], [12, 0.18, 0.75]].forEach(([s, dt, d]) => {
        const fi = f * semis(s);
        const tt = t + dt;
        const g = v.g();
        perc(g.gain, tt, 0.24, 0.003, d);
        const c = v.osc('sine', fi, tt, tt + d + 0.02, g);
        const mg = v.g(null, 0);
        mg.disconnect();
        mg.connect(c.frequency);
        mg.gain.setValueAtTime(fi * 1.4, tt);
        mg.gain.exponentialRampToValueAtTime(fi * 0.05, tt + 0.15);
        v.osc('sine', fi * 2, tt, tt + d + 0.02, mg);
        const g2 = v.g();
        perc(g2.gain, tt, 0.06, 0.002, d * 0.4);
        v.osc('sine', fi * 2.76, tt, tt + d * 0.4 + 0.02, g2);
      });
    },
    win(v, t, o) {
      const P = o.P;
      const brass = (midi, t0, dur, amp) => {
        const fi = mtof(midi) * P;
        const lp = v.f('lowpass', 600, 1.2);
        lp.frequency.setValueAtTime(500, t0);
        lp.frequency.exponentialRampToValueAtTime(3400, t0 + 0.05);
        lp.frequency.exponentialRampToValueAtTime(1600, t0 + Math.min(dur, 0.5));
        const g = v.g(lp);
        const end = adsr(g.gain, t0, amp, 0.012, 0.25, 0.65, dur, 0.25);
        for (const dc of [-7, 7]) {
          const x = v.osc('sawtooth', fi, t0, end + 0.01, g);
          x.detune.value = dc;
        }
      };
      const boom = (t0, a) => {
        const g = v.g();
        perc(g.gain, t0, a, 0.003, 0.5);
        const b = v.osc('sine', 110 * P, t0, t0 + 0.55, g);
        b.frequency.setValueAtTime(110 * P, t0);
        b.frequency.exponentialRampToValueAtTime(48 * P, t0 + 0.3);
      };
      [69, 74, 78].forEach((m, i) => brass(m, t + i * 0.11, 0.09, 0.1));
      const c1 = t + 0.33;
      [62, 66, 69, 74].forEach((m) => brass(m, c1, 0.28, 0.07));
      boom(c1, 0.32);
      const c2 = t + 0.75;
      [60, 64, 67, 72].forEach((m) => brass(m, c2, 0.2, 0.065));
      boom(c2, 0.22);
      const c3 = t + 1.02;
      [62, 66, 69, 74, 78].forEach((m) => brass(m, c3, 1.25, 0.06));
      boom(c3, 0.36);
      [86, 90, 93, 98, 102, 98, 93, 98].forEach((m, i) => {
        const tt = c3 + 0.1 + i * 0.09;
        const g = v.g();
        perc(g.gain, tt, 0.045, 0.002, 0.4);
        v.osc('sine', mtof(m) * P, tt, tt + 0.42, g);
      });
    },
    lose(v, t, o) {
      const P = o.P;
      const g0 = v.g();
      perc(g0.gain, t, 0.45, 0.004, 0.9);
      const b = v.osc('sine', 82 * P, t, t + 0.95, g0);
      b.frequency.setValueAtTime(82 * P, t);
      b.frequency.exponentialRampToValueAtTime(30 * P, t + 0.8);
      const lp = v.f('lowpass', 1800, 1.5);
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(220, t + 2.4);
      const chords = [[50, 53, 57], [49, 52, 56], [48, 51, 55], [43, 46, 50]];
      const times = [0, 0.5, 1.0, 1.5];
      const durs = [0.45, 0.45, 0.45, 0.8];
      chords.forEach((ch, i) => {
        ch.forEach((m) => {
          const g = v.g(lp);
          const end = adsr(g.gain, t + times[i], 0.075, 0.03, 0.2, 0.7, durs[i], i === 3 ? 0.6 : 0.12);
          for (const dc of [-12, 12]) {
            const x = v.osc('sawtooth', mtof(m) * P, t + times[i], end + 0.01, g);
            x.detune.value = dc;
          }
        });
      });
      const lg = v.g();
      adsr(lg.gain, t + 0.1, 0.09, 0.05, 0.3, 0.7, 1.9, 0.4);
      const l = v.osc('triangle', mtof(69) * P, t + 0.1, t + 2.5, lg);
      [69, 68, 67, 62].forEach((m, i) => l.frequency.setValueAtTime(mtof(m) * P, t + 0.1 + i * 0.5));
      const vg = v.g(null, 4);
      vg.disconnect();
      vg.connect(l.frequency);
      v.osc('sine', 5, t + 0.1, t + 2.5, vg);
    },
  };

  const WET = { equip: 0.25, lootTick: 0.16, roomClear: 0.3, drink: 0.2, win: 0.3, lose: 0.35, nerveUp: 0.2, nerveLost: 0.2, select: 0.06 };
  const JITTER = { hover: 0.004, deal: 0.008, lootTick: 0.003, select: 0.003, deselect: 0.003, flip: 0.005, slide: 0.005 };
  const SCALE = { slash: true, punch: true, equip: true, deal: true, flip: true, slide: true, button: true, shuffle: true };

  function sfx(name, opts, now) {
    const def = SFX[name];
    if (!def) return false;
    opts = opts || {};
    const p = clamp(num(opts.pitch, 0), -36, 48);
    const I = clamp(num(opts.intensity, 0.5), 0, 1);
    const delay = clamp(num(opts.delay, 0), 0, 30);
    const t = now + 0.003 + delay + (JITTER[name] ? R(0, JITTER[name]) : 0);
    if (name === 'hover') {
      if (lastFire.hover != null && t - lastFire.hover < 0.03) return true;
      lastFire.hover = t;
    }
    admit(name, now);
    const gainScale = SCALE[name] ? 0.75 + 0.5 * I : 1;
    const v = makeVoice(name, t, gainScale, clamp(num(opts.pan, 0), -1, 1), WET[name] || 0);
    def(v, t, { p, P: semis(p), I });
    v.finish();
    voices.push(v);
    let live = 0;
    for (const x of voices) if (!x.killed && x.end >= now) live++;
    if (live > maxVoices) maxVoices = live;
    return true;
  }

  // ------------------------------------------------------------ music

  const BPM = 88;
  const STEP = 60 / BPM / 4;
  const M = {
    running: false, stopping: false, stopAt: 0,
    step: 0, nextTime: 0,
    phrase: 0, phraseBar: 0, phraseReps: 2, repsLeft: 2,
    plan: null, block: null, motif: null,
    lastMoodT: 0, lastParamT: -1,
  };
  const tgt = { d: 0, i: 0 };
  const cur = { d: 0, i: 0 };
  if (options.mood) setMood(options.mood);
  cur.d = tgt.d;
  cur.i = tgt.i;

  function setMood(m) {
    if (!m) return;
    if (typeof m.danger === 'number' && isFinite(m.danger)) tgt.d = clamp(m.danger, 0, 1);
    if (typeof m.intensity === 'number' && isFinite(m.intensity)) tgt.i = clamp(m.intensity, 0, 1);
  }

  // music note helper: sources + their nodes are disconnected when the last source ends
  function note(srcs, nodes, t0, t1) {
    let done = 0;
    created += srcs.length + nodes.length;
    const cleanup = () => {
      if (++done < srcs.length) return;
      for (const s of srcs) { try { s.disconnect(); } catch (e) { /* */ } }
      for (const n of nodes) { try { n.disconnect(); } catch (e) { /* */ } }
    };
    for (const s of srcs) {
      s.onended = cleanup;
      s.start(t0);
      s.stop(t1);
    }
  }
  function mOsc(type, f, dest, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    if (detune) o.detune.value = detune;
    o.connect(dest);
    return o;
  }
  function mGain(dest, v = 0) {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(dest);
    return g;
  }

  function epNote(midi, t, dur, vel) {
    const f = mtof(midi);
    const g = mGain(tonal);
    const end = adsr(g.gain, t, 0.1 * vel, 0.006, 0.9, 0.35, dur, 0.45);
    const c1 = mOsc('sine', f, g, R(-7, 7));
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * (0.9 + 0.6 * vel), t);
    mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.35);
    mg.connect(c1.frequency);
    const m = mOsc('sine', f * 1.001, mg);
    note([c1, m], [g, mg], t, end + 0.01);
  }

  function pad(notes, t, dur, amt) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700 * semis(cur.i * 14 - cur.d * 12);
    lp.Q.value = 0.5;
    lp.connect(tonal);
    const g = mGain(lp);
    const end = adsr(g.gain, t, 0.03 * amt, 0.7, 0.6, 0.85, dur, 1.1);
    const srcs = [];
    for (const m of notes) {
      srcs.push(mOsc('sawtooth', mtof(m), g, -7 + R(-2, 2)));
      srcs.push(mOsc('sawtooth', mtof(m), g, 7 + R(-2, 2)));
    }
    note(srcs, [lp, g], t, end + 0.01);
  }

  function bassNote(midi, t, dur, vel) {
    const f = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420 + 300 * cur.i;
    lp.Q.value = 0.9;
    lp.connect(bassBus);
    const g = mGain(lp);
    const end = adsr(g.gain, t, 0.2 * vel, 0.012, 0.35, 0.55, dur, 0.09);
    const a = mOsc('sine', f, g);
    const tg = mGain(g, 0.35);
    const b = mOsc('triangle', f, tg);
    note([a, b], [lp, g, tg], t, end + 0.01);
  }

  function kick(t, vel) {
    const g = mGain(drums);
    const end = perc(g.gain, t, 0.3 * vel, 0.002, 0.3);
    const o = mOsc('sine', 120, g);
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    note([o], [g], t, end + 0.01);
  }
  function heartbeat(t, vel) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    lp.connect(drums);
    const g = mGain(lp);
    const end = perc(g.gain, t, 0.3 * vel, 0.006, 0.2);
    const o = mOsc('sine', 64, g);
    o.frequency.setValueAtTime(64, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.15);
    note([o], [lp, g], t, end + 0.01);
  }
  function noiseSrc(rate = 1) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.playbackRate.value = rate;
    return s;
  }
  function noiseStart(s, t, t1) {
    s.start(t, R(0, 1.8));
    s.stop(t1);
  }
  function hat(t, vel, open) {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    hp.connect(drums);
    const g = mGain(hp);
    const end = perc(g.gain, t, 0.12 * vel, 0.001, open ? 0.22 : 0.035);
    const s = noiseSrc();
    s.connect(g);
    let done = false;
    s.onended = () => {
      if (done) return;
      done = true;
      try { s.disconnect(); hp.disconnect(); g.disconnect(); } catch (e) { /* */ }
    };
    created += 3;
    noiseStart(s, t, end + 0.01);
  }
  function rim(t, vel) {
    const g = mGain(drums);
    const end = perc(g.gain, t, 0.07 * vel, 0.001, 0.035);
    const a = mOsc('triangle', 1650, g);
    const b = mOsc('sine', 820, g);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 1.2;
    const ng = mGain(drums);
    perc(ng.gain, t, 0.3 * vel, 0.001, 0.02);
    bp.connect(ng);
    const s = noiseSrc();
    s.connect(bp);
    note([a, b], [g], t, end + 0.01);
    let done = false;
    s.onended = () => {
      if (done) return;
      done = true;
      try { s.disconnect(); bp.disconnect(); ng.disconnect(); } catch (e) { /* */ }
    };
    created += 3;
    noiseStart(s, t, t + 0.05);
  }
  function arpNote(midi, t, vel) {
    const g = mGain(tonal);
    const end = perc(g.gain, t, 0.055 * vel, 0.003, 0.2);
    const o = mOsc('triangle', mtof(midi), g);
    const sg = mGain(echoSend, 0.25);
    g.connect(sg);
    note([o], [g, sg], t, end + 0.01);
  }
  function leadNote(midi, t, dur, vel) {
    const f = mtof(midi);
    const g = mGain(lead);
    const end = adsr(g.gain, t, 0.095 * vel, 0.025, 0.4, 0.6, dur, 0.3);
    const a = mOsc('sine', f, g);
    const hg = mGain(g, 0.12);
    const b = mOsc('sine', f * 2, hg);
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(0, t + 0.18);
    vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.45);
    vg.connect(a.frequency);
    const lfo = mOsc('sine', 5.2, vg);
    note([a, b, lfo], [g, hg, vg], t, end + 0.01);
  }

  function newMotif() {
    const n = 3 + Math.floor(rand() * 4);
    const slots = LEAD_SLOTS.slice().sort(() => rand() - 0.5).slice(0, n).sort((a, b) => a - b);
    let idx = 2 + Math.floor(rand() * 3);
    const notes = slots.map((s, k) => {
      if (k) idx = clamp(idx + pick([-2, -1, -1, 0, 1, 1, 2]), 0, LEAD_SCALE.length - 1);
      const next = k + 1 < slots.length ? slots[k + 1] : 32;
      return { s, i: idx, len: Math.min(next - s, k === slots.length - 1 ? 8 : 6), v: R(0.7, 1) };
    });
    return notes;
  }
  function mutate(m) {
    const out = m.map((x) => Object.assign({}, x));
    const r = rand();
    const k = Math.floor(rand() * out.length);
    if (r < 0.45) out[k].i = clamp(out[k].i + pick([-1, 1, 2, -2]), 0, LEAD_SCALE.length - 1);
    else if (r < 0.65 && out.length > 3) out.splice(k, 1);
    else if (r < 0.85) out[out.length - 1].i = clamp(out[out.length - 1].i + pick([-1, 1]), 0, LEAD_SCALE.length - 1);
    return out;
  }

  function planBlock(bar) {
    // every 8 bars: arrangement decisions
    const prev = M.block;
    const leadOn = prev && prev.leadOn && prev.leadRuns >= 2 ? false : rand() < 0.62;
    let motif = M.motif;
    if (leadOn && (!motif || rand() < 0.4)) motif = newMotif();
    else if (leadOn) motif = mutate(motif);
    M.motif = motif;
    M.block = {
      start: bar,
      leadOn,
      leadRuns: leadOn ? (prev && prev.leadOn ? prev.leadRuns + 1 : 1) : 0,
      kick: pick(KICKS),
      breakdown: rand() < 0.22,
      leadVar: mutate(motif || newMotif()),
      answer: rand() < 0.5,
    };
  }

  function voicing(ch) {
    let notes = ch.v.slice();
    if (cur.i > 0.3 && rand() < cur.i) notes.push(notes[1] + 12);
    if (cur.d > 0.4 && rand() < cur.d) notes.pop();
    if (cur.d > 0.6 && rand() < cur.d) notes.shift();
    if (cur.d > 0.3 && rand() < cur.d * 0.9) notes.push(ch.b + 13);
    if (cur.d > 0.75 && rand() < cur.d * 0.6) notes.push(ch.b + 18);
    return notes;
  }

  function onBar(bar) {
    if (M.phraseBar >= 4) {
      M.phraseBar = 0;
      M.repsLeft--;
      if (M.repsLeft <= 0) {
        M.phrase = pick(NEXT_PHRASE[M.phrase]);
        M.repsLeft = M.phrase === 0 ? 2 : rand() < 0.5 ? 2 : 1;
      }
    }
    if (bar % 8 === 0 || !M.block) planBlock(bar);
    const ch = CH[PHRASES[M.phrase][M.phraseBar]];
    M.phraseBar++;
    const danger = cur.d;
    M.plan = {
      bar,
      inBlock: bar - M.block.start,
      ch,
      notes: voicing(ch),
      comp: pick(COMP_PATTERNS),
      bass: danger > 0.55 && rand() < danger ? BASS_DANGER : pick(BASS_PATTERNS),
      swell: 0.85 + 0.15 * Math.sin(bar * 0.2),
      arpDir: rand() < 0.5 ? 1 : -1,
    };
  }

  function scheduleStep(step, t0) {
    const s = step % 16;
    if (s === 0) onBar(Math.floor(step / 16));
    const P = M.plan;
    if (!P) return;
    const swing = s % 2 ? STEP * 0.16 : 0;
    const t = t0 + swing;
    const d = cur.d, i = cur.i;
    const breakdown = M.block.breakdown && P.inBlock === 7;

    // pad at bar start
    if (s === 0 && !off.pad) pad(P.notes.slice(0, 3), t + 0.02, 16 * STEP, (1 - 0.45 * d) * (0.8 + 0.4 * i));
    // electric piano comping (rolled)
    for (const [cs, len, vel] of P.comp) {
      if (cs !== s || off.ep) continue;
      const v = vel * P.swell * (1 - 0.35 * d);
      P.notes.forEach((m, k) => epNote(m, t + k * R(0.006, 0.014) + R(0, 0.006), len * STEP, v * (k ? 0.85 : 1)));
    }
    // bass
    for (const [bs, semi, len, vel] of P.bass) {
      if (bs !== s || off.bass) continue;
      if (vel < 0.7 && rand() < 0.2) continue;
      bassNote(P.ch.b + semi, t, len * STEP * 0.95, vel);
    }
    if (i > 0.5 && (s === 6 || s === 14) && rand() < (i - 0.5)) bassNote(P.ch.b + 12, t, STEP * 0.8, 0.45);
    // drums
    const hj = R(0, 0.004);
    if (off.drums) { /* skip */ } else if (!breakdown) {
      if (M.block.kick.includes(s)) kick(t + hj, s === 0 ? 1 : 0.75);
      if (s === 4 || s === 12) rim(t + hj + 0.008, 0.9);
      if (s === 15 && rand() < 0.25 + 0.4 * i) rim(t + hj, 0.35);
      if (s % 2 === 0 && rand() < 0.88 - 0.55 * d) hat(t + hj, s % 4 === 2 ? 1 : 0.55, false);
      if (s % 2 === 1 && rand() < i * 0.65) hat(t + hj, 0.35 + 0.2 * i, false);
      if (s === 14 && rand() < i * 0.5) hat(t + hj, 0.6, true);
    } else if (s === 12) {
      rim(t, 0.6);
    }
    if (d > 0.05 && (s === 0 || s === 8)) heartbeat(t, Math.pow(d, 1.3));
    if (d > 0.05 && (s === 3 || s === 11)) heartbeat(t, Math.pow(d, 1.3) * 0.65);
    // arpeggio layer (intensity)
    if (i > 0.12 && !off.arp && rand() < 0.35 + 0.65 * i) {
      const pool = P.notes.map((m) => m + 12);
      const idx = P.arpDir > 0 ? s % pool.length : pool.length - 1 - (s % pool.length);
      arpNote(pool[idx], t, (i - 0.1) * (s % 4 === 0 ? 1 : 0.7));
    }
    // lead
    if (M.block.leadOn && M.motif && !off.lead) {
      const ib = P.inBlock;
      let motif = null, off = 0;
      if (ib < 2) { motif = M.motif; off = ib * 16; }
      else if (ib >= 4 && ib < 6) { motif = M.block.leadVar; off = (ib - 4) * 16; }
      else if (ib >= 2 && ib < 4 && M.block.answer) { motif = M.block.leadVar; off = (ib - 2) * 16; }
      if (motif) {
        for (const n of motif) {
          if (n.s !== off + s) continue;
          if (rand() < d * 0.45) continue;
          const midi = LEAD_SCALE[n.i] - (d > 0.65 ? 12 : 0);
          leadNote(midi, t + R(0, 0.01), n.len * STEP, n.v * (1 - 0.4 * d));
        }
      }
    }
  }

  function applyContinuous(now) {
    const d = cur.d, i = cur.i;
    const cutoff = 2400 * semis(i * 16) * semis(-d * 22);
    tonalF.frequency.setTargetAtTime(clamp(cutoff, 300, 9000), now, 0.25);
    tonalF.Q.value = 0.8;
    droneGain.gain.setTargetAtTime(0.06 * Math.pow(d, 1.3), now, 0.4);
    droneF.frequency.setTargetAtTime(180 + 260 * d, now, 0.4);
    echoFb.gain.setTargetAtTime(0.3 + 0.18 * d, now, 0.4);
    tLfoG.gain.setTargetAtTime(550 * (1 - 0.5 * d), now, 0.5);
  }

  function updateMood(now) {
    const dt = clamp(now - M.lastMoodT, 0, 1);
    M.lastMoodT = now;
    const k = 1 - Math.exp(-dt / 1.6);
    cur.d += (tgt.d - cur.d) * k;
    cur.i += (tgt.i - cur.i) * k;
    if (now - M.lastParamT >= 0.15) {
      M.lastParamT = now;
      applyContinuous(now);
    }
  }

  function startDrone(t) {
    const oscs = [
      mOsc('sawtooth', mtof(38), droneF, -6),
      mOsc('sawtooth', mtof(38), droneF, 6),
      mOsc('sine', mtof(26), droneF),
      mOsc('sawtooth', mtof(45), droneF, 3),
    ];
    for (const o of oscs) o.start(t);
    droneOscs = oscs;
  }
  function stopDrone(t) {
    if (!droneOscs) return;
    for (const o of droneOscs) {
      try { o.stop(t); } catch (e) { /* */ }
      o.onended = () => { try { o.disconnect(); } catch (e) { /* */ } };
    }
    droneOscs = null;
  }

  function startMusic(now) {
    if (M.running && !M.stopping) return;
    const fadeFrom = (p) => {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.linearRampToValueAtTime(1, now + 1.5);
    };
    fadeFrom(musicFade.gain);
    fadeFrom(musicFadeWet.gain);
    if (M.stopping) {
      M.stopping = false;
      return;
    }
    M.running = true;
    cur.d = tgt.d;
    cur.i = tgt.i;
    M.lastMoodT = now;
    M.lastParamT = -1;
    applyContinuous(now);
    M.nextTime = now + 0.06;
    M.step = 0;
    M.phraseBar = 0;
    M.block = null;
    M.repsLeft = 2;
    M.phrase = rand() < 0.6 ? 0 : 1;
    startDrone(now);
  }

  function stopMusic(now) {
    if (!M.running || M.stopping) return;
    M.stopping = true;
    M.stopAt = now + 1.3;
    for (const p of [musicFade.gain, musicFadeWet.gain]) {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.linearRampToValueAtTime(0, now + 1.2);
    }
  }

  // Advance the music clock. `lookahead` seconds of notes are scheduled ahead of now.
  function tick(now, lookahead = 0.15) {
    if (!M.running) return;
    updateMood(now);
    if (M.stopping && now >= M.stopAt) {
      M.running = false;
      M.stopping = false;
      stopDrone(now + 0.05);
      return;
    }
    // fell behind (hidden tab / suspended context): resync instead of bursting notes
    if (M.nextTime < now - 0.05) {
      const missed = Math.ceil((now - M.nextTime) / STEP);
      M.nextTime = now + 0.05;
      M.resyncs = (M.resyncs || 0) + 1;
      M.missedSteps = (M.missedSteps || 0) + missed;
    }
    const horizon = now + lookahead;
    while (M.nextTime < horizon) {
      scheduleStep(M.step, M.nextTime);
      M.nextTime += STEP;
      M.step++;
    }
  }

  // ------------------------------------------------------------ volume / level

  function ramp(param, v, now) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(v, now + 0.06);
  }
  function setVolume(kind, v, now) {
    if (!(kind in vol) || typeof v !== 'number' || !isFinite(v)) return;
    vol[kind] = clamp(v, 0, 1);
    const g = volGain(vol[kind]);
    if (kind === 'master') { if (!muted) ramp(master.gain, g, now); }
    else if (kind === 'music') { ramp(musicVol.gain, g, now); ramp(musicVolWet.gain, g, now); }
    else { ramp(sfxVol.gain, g, now); ramp(sfxVolWet.gain, g, now); }
  }
  function setMuted(m, now) {
    muted = !!m;
    const p = master.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(muted ? 0 : volGain(vol.master), now + 0.12);
  }

  let level = 0, lastRaw = 0;
  function rms(an, buf) {
    if (an.getFloatTimeDomainData) an.getFloatTimeDomainData(buf);
    let s = 0;
    for (let k = 0; k < buf.length; k++) s += buf[k] * buf[k];
    return Math.sqrt(s / buf.length);
  }
  function getLevel(dt) {
    if (!anLow) return 0;
    // once the music has fully stopped the analysers can hold stale data: ignore them
    let raw = 0;
    if (M.running) {
      const lo = rms(anLow, anBufLow), full = rms(anFull, anBufFull);
      lastRaw = lo * 2.2 + full * 0.6;
      raw = 1 - Math.exp(-2.2 * lastRaw); // soft-saturating, never pins at 1
    }
    const k = raw > level ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 0.2);
    level += (raw - level) * k;
    if (!M.running && level < 0.003) level = 0;
    return clamp(level, 0, 1);
  }

  return {
    ctx, sfx, setMood, startMusic, stopMusic, tick, setVolume, setMuted, getLevel,
    isRunning: () => M.running && !M.stopping,
    musicActive: () => M.running,
    vol, isMuted: () => muted, mood: { tgt, cur },
    stats: () => ({ lastRaw, nodesCreated: created, maxVoices, activeVoices: voices.length, resyncs: M.resyncs || 0, step: M.step }),
  };
}

// ---------------------------------------------------------------- public singleton

const S = {
  ctx: null, eng: null, initP: null, timer: null, warned: new Set(),
  vol: { master: 0.8, music: 0.5, sfx: 0.9 }, muted: false, mood: { danger: 0, intensity: 0 },
  lastLevelT: 0, onVis: null,
  parked: false,   // page is hidden: output suspended, nothing is scheduled
  tries: 0,        // separate user inputs that asked a stopped context to resume
  tryAt: 0,        // time of the first of those
  lastTry: 0,      // time of the latest
  rebuilds: 0,     // contexts replaced since the last time one was running
  queued: 0,       // sfx scheduled while the context was not running
  retry: null,
  // Health watch. iOS can leave a context reporting 'running' while it renders
  // nothing (its clock stops) or while the audio session under it has been
  // interrupted; neither raises an event the page can see, so we look.
  mon: null,       // watch interval, only while the page is visible
  clk: null,       // clock baseline { wall, ct }
  slow: 0,         // consecutive watch windows in which the clock barely moved
  runSince: 0,     // when the context last became 'running'
  suspect: '',     // why a 'running' context is believed silent: '', 'clock', 'session'
  cycling: false,  // a suspend/resume cycle is in flight
  cycleAt: -1e9,   // when the last cycle started
  fails: 0,        // cycles since the context was last seen healthy
  manualAt: -1e9,  // last repair asked for by the player (sound button)
  manualN: 0,      // repairs asked for in a row
  sess: null,      // navigator.audioSession, where it exists
  sessOk: false,   // the session has been seen 'active' on this page
  n: { resume: 0, resumeOk: 0, cycle: 0, rebuild: 0, stall: 0 },
  last: null,      // { what, why, at } of the last recovery action
  log: [],         // recent audio events, for the ?audiodebug=1 readout
  t0: 0,
};

function AC() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function isHidden() {
  return typeof document !== 'undefined' && document.hidden;
}
function nowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function note(what, why) {
  S.log.push({ at: nowMs(), what, why: why || '' });
  if (S.log.length > 10) S.log.shift();
}
function act(what, why) {
  S.last = { what, why, at: nowMs() };
  note(what, why);
}

function onState() {
  if (!S.ctx) return;
  note('ctx ' + S.ctx.state);
  S.clk = null;
  S.slow = 0;
  if (S.ctx.state === 'running') {
    S.tries = 0;
    S.rebuilds = 0;
    S.queued = 0;
    S.runSince = nowMs();
  }
  runTick();
}

function onSession() {
  const st = S.sess && S.sess.state;
  note('session ' + st);
  if (st === 'active') {
    S.sessOk = true;
    if (S.suspect === 'session') { S.suspect = ''; S.fails = 0; }
  } else if (st === 'interrupted' && S.ctx && S.ctx.state === 'running' && !S.parked && !isHidden()) {
    // The context did not notice: it will sit 'running' and silent. Cycle it
    // now, and again on the next input if the session is still interrupted.
    S.suspect = 'session';
    cycle('session interrupted', 250);
  }
}

// Suspend the context and resume it: what returning from the background does,
// and what brings back a context that is 'running' but silent. `wait` ms pass
// between the two (0 when called inside a user input).
function cycle(why, wait, manual) {
  const c = S.ctx;
  if (!c || S.cycling || S.parked || isHidden() || c.state === 'closed') return;
  const t = nowMs();
  if (!manual && t - S.cycleAt < 3000) return;
  S.cycling = true;
  S.cycleAt = t;
  if (!manual) S.fails++;
  S.n.cycle++;
  act('cycle', why);
  let done = false;
  const back = () => {
    if (done) return;
    done = true;
    S.cycling = false;
    S.clk = null;
    S.slow = 0;
    if (S.ctx !== c || S.parked || isHidden()) return;
    resumeCtx();
  };
  if (!wait) {
    // Inside an input: issue both now, so resume() still counts as the
    // player's. The context goes through 'suspended' and straight back.
    try { const p = c.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ }
    back();
    return;
  }
  const later = () => setTimeout(back, wait);
  try {
    const p = c.suspend();
    if (p && p.then) p.then(later, later); else later();
  } catch (e) { later(); }
  setTimeout(back, 1500 + wait); // a suspend() that never settles
}

// Every 500 ms while visible: is a 'running' context's clock actually moving?
// Judged over windows of at least 0.9 s of wall time, so a throttled timer only
// makes the windows longer; a gap over 5 s (the page was frozen) is not judged;
// nothing is judged in the first 1.5 s after the context starts.
function watch() {
  const c = S.ctx;
  if (!c || isHidden() || S.parked || S.cycling || c.state !== 'running') { S.clk = null; S.slow = 0; return; }
  const t = nowMs();
  const ct = c.currentTime;
  if (!S.clk) { S.clk = { wall: t, ct }; return; }
  const dw = t - S.clk.wall;
  if (dw < 900) return;
  const rate = ((ct - S.clk.ct) * 1000) / dw;
  S.clk = { wall: t, ct };
  if (dw > 5000) { S.slow = 0; return; }
  // Only currentTime is acted on. getOutputTimestamp() is shown in the
  // ?audiodebug=1 readout but not trusted here: how it behaves on iOS in normal
  // play is unverified, and a wrong reading would cycle healthy audio.
  const stalled = rate < 0.25;
  if (!stalled) {
    S.slow = 0;
    if (S.suspect === 'clock') S.suspect = '';
    if (!S.suspect) S.fails = 0;
    return;
  }
  if (t - S.runSince < 1500) return;
  if (++S.slow < 2) return;
  S.slow = 0;
  if (S.suspect !== 'clock') S.n.stall++;
  S.suspect = 'clock';
  note('clock stalled', rate.toFixed(2) + 'x');
  // Two cycles that did not help: leave the next one, and a replacement, to
  // the player's next input.
  if (S.fails < 2) cycle('clock stalled', 250);
}
function startWatch() {
  if (!S.mon && S.ctx) S.mon = setInterval(watch, 500);
}
function stopWatch() {
  if (S.mon) clearInterval(S.mon);
  S.mon = null;
  S.clk = null;
  S.slow = 0;
}

// Build (or rebuild) the context and engine. Throws if WebAudio is unusable.
function build(Ctor) {
  const ctx = new Ctor({ latencyHint: 'interactive' });
  const eng = createEngine(ctx, { volumes: S.vol, muted: S.muted, mood: S.mood });
  S.ctx = ctx;
  S.eng = eng;
  S.vol = eng.vol;
  S.queued = 0;
  S.clk = null;
  S.slow = 0;
  S.cycling = false;
  S.runSince = nowMs();
  ctx.onstatechange = onState;
}

// Last resort, the in-page equivalent of a reload: the context would not resume
// from inside a user gesture, so replace it. Music restarts from the top.
function rebuild(why) {
  const Ctor = AC();
  if (!Ctor || !S.ctx) return;
  const old = S.ctx;
  const music = !!(S.eng && S.eng.isRunning());
  try {
    build(Ctor);
  } catch (e) {
    return; // keep the old context; a later gesture can try again
  }
  S.rebuilds++;
  S.n.rebuild++;
  act('new context', why);
  S.tries = 0;
  try { old.onstatechange = null; } catch (e) { /* */ }
  try { const c = old.close(); if (c && c.catch) c.catch(() => {}); } catch (e) { /* */ }
  resumeCtx();
  if (music) {
    try { S.eng.startMusic(S.ctx.currentTime); startTimer(); } catch (e) { /* */ }
  }
}

function resumeCtx() {
  S.n.resume++;
  try {
    const p = S.ctx.resume();
    if (p && p.then) p.then(() => { S.n.resumeOk++; }, () => {});
  } catch (e) { /* */ }
}

// Bring a stopped context back. Browsers stop it behind our back: iOS Safari
// leaves it 'interrupted' (a WebKit-only state) after the app or tab is
// backgrounded, and nothing but an explicit resume() revives it. `gesture` is
// true when called from a user-input event. On the second separate input a
// stopped context is suspended and resumed rather than only resumed; if it is
// still stopped on the third, resume() is not going to work and it is replaced.
// A context that is 'running' but believed silent (see watch, onSession) is
// cycled on an input, at most twice, then replaced once; after that it is left
// alone until it is seen healthy again, so a wrong guess costs at most that.
function wake(gesture) {
  if (!S.ctx || isHidden()) return;
  if (S.parked) startWatch();
  S.parked = false;
  if (S.cycling) return; // a cycle resumes the context itself, after its pause
  const st = S.ctx.state;
  if (st === 'running') {
    if (gesture && !S.cycling) {
      if (S.sessOk && S.sess && S.sess.state === 'interrupted') S.suspect = 'session';
      if (S.suspect) {
        // Budget spent (perhaps while the phone was still muted, when nothing
        // could have helped): an input 20 s after the last attempt starts anew.
        if (S.fails >= 2 && S.last && nowMs() - S.last.at > 20000) S.fails = 0;
        if (S.fails < 2) cycle(S.suspect + ', on input', 0);
        else if (S.fails === 2 && S.rebuilds < 2) { S.fails++; rebuild(S.suspect + ', cycles did not help'); }
      }
    }
    runTick();
    return;
  }
  if (gesture) {
    const t = nowMs();
    if (!S.tries) S.tryAt = t;
    // One tap fires several input events; a drag fires them far apart.
    let next = false;
    if (!S.tries || t - S.lastTry > 300) { S.tries++; S.lastTry = t; next = true; }
    const stuck = st === 'closed' || (S.tries >= 3 && t - S.tryAt > 1500);
    if (stuck && S.rebuilds < 2) { rebuild(st === 'closed' ? 'closed' : st + ' after 3 inputs'); return; }
    if (next && S.tries === 2 && st !== 'closed' && !S.cycling) {
      // resume() alone did not take: go through 'suspended' explicitly.
      S.n.cycle++;
      act('cycle', st + ', 2nd input');
      try { const p = S.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ }
    }
  }
  if (st !== 'closed') resumeCtx();
}

// Page hidden: park the output ourselves rather than leave it to the browser,
// so the context comes back from a known state.
function sleep() {
  if (!S.ctx) return;
  S.parked = true;
  S.tries = 0;
  stopWatch();
  note('hidden');
  if (S.retry) { clearTimeout(S.retry); S.retry = null; }
  if (S.ctx.state !== 'running') return;
  try {
    const p = S.ctx.suspend();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* */ }
}

function onVisibility() {
  if (isHidden()) { sleep(); return; }
  // Still 'running' although we parked it: the suspend never landed, and a
  // context in that state can come back silent. Cycle it.
  const stale = S.parked && S.ctx && S.ctx.state === 'running';
  note('visible');
  wake(false);
  if (stale) {
    S.n.cycle++;
    act('cycle', 'suspend never landed while hidden');
    try {
      const p = S.ctx.suspend();
      if (p && p.then) p.then(() => { if (!isHidden()) resumeCtx(); }, () => {});
    } catch (e) { /* */ }
  }
  // The first resume can land before the browser has given audio back.
  if (S.retry) clearTimeout(S.retry);
  S.retry = setTimeout(() => { S.retry = null; wake(false); }, 400);
}

function runTick() {
  if (!S.eng) return;
  if (S.parked || S.ctx.state !== 'running') return;
  S.eng.tick(S.ctx.currentTime);
  if (!S.eng.musicActive()) stopTimer();
}
function startTimer() {
  if (S.timer) return;
  S.timer = setInterval(runTick, 25);
}
function stopTimer() {
  if (S.timer) clearInterval(S.timer);
  S.timer = null;
}

export const audio = {
  init() {
    if (S.initP) {
      wake(true);
      return S.initP;
    }
    const Ctor = AC();
    if (!Ctor) {
      S.initP = Promise.resolve(false);
      return S.initP;
    }
    try {
      build(Ctor);
      if (typeof document !== 'undefined') {
        S.onVis = onVisibility;
        document.addEventListener('visibilitychange', S.onVis);
        S.parked = isHidden();
      }
      S.t0 = nowMs();
      note('init', S.ctx.state);
      if (!S.parked) startWatch();
      // WebKit's Audio Session API: read only, its type is left as the
      // browser chose, so the ringer/silent switch keeps silencing the game.
      try {
        const as = typeof navigator !== 'undefined' && navigator.audioSession;
        if (as && typeof as.addEventListener === 'function') {
          S.sess = as;
          as.addEventListener('statechange', onSession);
          if (as.state === 'active') S.sessOk = true;
        }
      } catch (e) { /* */ }
      if (typeof window !== 'undefined') {
        window.addEventListener('pageshow', () => wake(false));
        window.addEventListener('focus', () => wake(false));
      }
      // Not awaited: off a user gesture Safari leaves resume() pending until the
      // context actually starts, which may be never.
      if (S.ctx.state !== 'running' && !S.parked) resumeCtx();
      S.initP = Promise.resolve(true);
    } catch (e) {
      console.warn('[audio] WebAudio unavailable:', e);
      S.ctx = null;
      S.eng = null;
      S.initP = Promise.resolve(false);
    }
    return S.initP;
  },

  // Call from user-input handlers: revives a context the browser has stopped.
  wake() {
    wake(true);
  },
  // True only while sound can actually come out, as far as the page can tell.
  isRunning() {
    return !!S.ctx && S.ctx.state === 'running' && !S.parked && !S.suspect && !S.cycling &&
      !(S.sessOk && S.sess && S.sess.state === 'interrupted');
  },
  // The player asked for sound (turned the game's sound back on): if the phone
  // left the context silent, this is a cue to cycle it. Called from that input.
  // A second request within 30 s cycles with a pause; a third replaces it.
  repair(why = 'player') {
    if (!S.ctx || isHidden() || S.cycling) return;
    const t = nowMs();
    S.manualN = t - S.manualAt < 30000 ? S.manualN + 1 : 1;
    S.manualAt = t;
    if (S.manualN >= 3 && S.rebuilds < 2) { S.manualN = 0; rebuild(why + ', 3rd time'); return; }
    cycle(why, S.manualN === 1 ? 0 : 250, true);
  },
  // Snapshot for the ?audiodebug=1 readout. Measures the clock between calls.
  debug() {
    const c = S.ctx, t = nowMs();
    const d = { at: t - S.t0, state: c ? c.state : 'none', parked: S.parked, hidden: isHidden(), suspect: S.suspect, fails: S.fails,
      cycling: S.cycling, n: Object.assign({}, S.n), last: S.last && { what: S.last.what, why: S.last.why, ago: t - S.last.at },
      log: S.log.map((e) => ({ at: e.at - S.t0, what: e.what, why: e.why })), muted: S.muted,
      music: !!(S.eng && S.eng.musicActive()), raw: S.eng ? S.eng.stats().lastRaw : 0, sessOk: S.sessOk };
    if (c) {
      d.ct = c.currentTime;
      d.sr = c.sampleRate;
      d.base = c.baseLatency;
      d.out = c.outputLatency;
      try { if (c.getOutputTimestamp) { const o = c.getOutputTimestamp(); d.ot = o.contextTime; d.otAge = o.performanceTime ? t - o.performanceTime : null; } } catch (e) { /* */ }
      const p = S.dbg;
      if (p && p.c === c && t - p.t > 200) {
        d.rate = ((d.ct - p.ct) * 1000) / (t - p.t);
        if (d.ot != null && p.ot != null) d.orate = ((d.ot - p.ot) * 1000) / (t - p.t);
      } else if (p && p.c === c) { d.rate = p.rate; d.orate = p.orate; }
      if (!p || p.c !== c || t - p.t > 200) S.dbg = { c, t, ct: d.ct, ot: d.ot, rate: d.rate, orate: d.orate };
    }
    let as = null;
    try { as = typeof navigator !== 'undefined' && navigator.audioSession; } catch (e) { /* */ }
    d.session = as ? { type: as.type, state: as.state } : null;
    return d;
  },
  // Debug-readout buttons only.
  debugAct(what) {
    if (what === 'cycle') { S.cycling = false; cycle('debug button', 250, true); }
    else if (what === 'rebuild') rebuild('debug button');
  },

  sfx(name, opts) {
    try {
      if (!SFX_NAMES.includes(name)) {
        if (!S.warned.has(name)) {
          S.warned.add(name);
          console.warn('[audio] unknown sfx:', name);
        }
        return;
      }
      if (!S.eng) return;
      if (S.ctx.state !== 'running') {
        // The clock is frozen, so anything scheduled now plays the moment the
        // context comes back: allow a few (the tap that wakes it), drop the rest.
        if (isHidden() || S.ctx.state === 'closed' || S.queued >= 3) return;
        S.queued++;
        wake(false);
      }
      S.eng.sfx(name, opts, S.ctx.currentTime);
    } catch (e) {
      if (!S.warned.has('!' + name)) {
        S.warned.add('!' + name);
        console.warn('[audio] sfx failed:', name, e);
      }
    }
  },

  startMusic() {
    if (!S.eng) return;
    try {
      wake(false);
      S.eng.startMusic(S.ctx.currentTime);
      runTick();
      startTimer();
    } catch (e) { console.warn('[audio] startMusic failed', e); }
  },

  stopMusic() {
    if (!S.eng) return;
    try { S.eng.stopMusic(S.ctx.currentTime); } catch (e) { console.warn('[audio] stopMusic failed', e); }
  },

  setMood(m) {
    if (!m || typeof m !== 'object') return;
    if (typeof m.danger === 'number' && isFinite(m.danger)) S.mood.danger = clamp(m.danger, 0, 1);
    if (typeof m.intensity === 'number' && isFinite(m.intensity)) S.mood.intensity = clamp(m.intensity, 0, 1);
    if (S.eng) S.eng.setMood(m);
  },

  setVolume(kind, v) {
    if (!(kind in S.vol) || typeof v !== 'number' || !isFinite(v)) return;
    if (S.eng) S.eng.setVolume(kind, v, S.ctx.currentTime);
    else S.vol[kind] = clamp(v, 0, 1);
  },
  getVolume(kind) {
    return kind in S.vol ? S.vol[kind] : 0;
  },

  setMuted(m) {
    S.muted = !!m;
    if (S.eng) S.eng.setMuted(S.muted, S.ctx.currentTime);
  },
  isMuted() {
    return S.muted;
  },

  getLevel() {
    if (!S.eng || S.ctx.state !== 'running') return 0;
    const now = typeof performance !== 'undefined' ? performance.now() / 1000 : S.ctx.currentTime;
    const dt = clamp(now - (S.lastLevelT || now), 0.001, 5);
    S.lastLevelT = now;
    return S.eng.getLevel(dt);
  },
};

// ---------------------------------------------------------------- test helpers

// Live engine counters (node count, peak sfx voices, scheduler resyncs). Test-only.
export function _stats() {
  return S.eng ? Object.assign({ state: S.ctx.state, timer: !!S.timer }, S.eng.stats()) : null;
}

// Render through an OfflineAudioContext. Test-only; not part of the game contract.
// opts: { seconds, sampleRate, seed, music, mood, moodEvents:[{at, danger, intensity}],
//         sfx:[{name, opts, at}], volumes, rawOut (bypass compressor/clipper) }
// -> Promise<{ buffer: AudioBuffer, stats }>
export async function _renderForTest(o = {}) {
  const sr = o.sampleRate || 44100;
  const seconds = o.seconds || 2;
  const OAC = (typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext)) || null;
  if (!OAC) throw new Error('OfflineAudioContext unavailable');
  const ctx = new OAC(2, Math.ceil(sr * seconds), sr);
  const eng = createEngine(ctx, { off: o.off, seed: o.seed != null ? o.seed : 12345, volumes: o.volumes, mood: o.mood, rawOut: o.rawOut, analysers: false });
  const sfx = (o.sfx || []).slice().sort((a, b) => a.at - b.at);
  const moods = (o.moodEvents || []).slice().sort((a, b) => a.at - b.at);
  if (o.music) eng.startMusic(0);
  let si = 0, mi = 0;
  for (let t = 0; t < seconds; t += 0.025) {
    while (mi < moods.length && moods[mi].at <= t) eng.setMood(moods[mi++]);
    while (si < sfx.length && sfx[si].at <= t + 0.025) {
      const e = sfx[si++];
      eng.sfx(e.name, e.opts, e.at);
    }
    if (o.stopAt != null && t >= o.stopAt && eng.isRunning()) eng.stopMusic(t);
    eng.tick(t, 0.15);
  }
  const buffer = await ctx.startRendering();
  return { buffer, stats: eng.stats() };
}
