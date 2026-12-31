// The synthesiser. No files: looped noise, a few oscillators and short scheduled events.
// Works on any BaseAudioContext, so it can be rendered and measured offline.
// createEngine(actx) -> { update(state), footstep(k), chime(kind), setVolume(v), stopAll() }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function createEngine(actx, { seed = 1 } = {}) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const rate = actx.sampleRate;

  // ---- sources -------------------------------------------------------------
  function noiseBuffer(colour) {
    const n = rate * 4, fade = rate >> 2, raw = new Float32Array(n + fade);
    let b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = rnd() * 2 - 1;
      if (colour === 'pink') { b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0527; raw[i] = (b0 + b1 + b2 + w * .1848) * .17; }
      else if (colour === 'brown') { br = (br + .02 * w) / 1.02; raw[i] = br * 3.2; }
      else raw[i] = w * .5;
    }
    const buf = actx.createBuffer(1, n, rate), d = buf.getChannelData(0);
    d.set(raw.subarray(0, n));
    for (let i = 0; i < fade; i++) { const t = i / fade; d[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t); }   // seamless loop
    return buf;
  }
  const noise = { white: noiseBuffer('white'), pink: noiseBuffer('pink'), brown: noiseBuffer('brown') };
  function impulse(seconds, bright, pre) {
    const n = Math.floor(rate * seconds), buf = actx.createBuffer(2, n, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, k = bright * (1 - .8 * t);                    // highs die first
        lp += k * ((rnd() * 2 - 1) - lp);
        d[i] = i < rate * pre ? 0 : lp * Math.pow(1 - t, 3.2);
      }
      for (let e = 0; e < 7; e++) { const i = Math.floor(rate * (pre + .01 + rnd() * .12)); if (i < n) d[i] += (rnd() - .5) * .8; }   // early echoes off the far wall
    }
    return buf;
  }

  // ---- graph ---------------------------------------------------------------
  const node = (type, props = {}) => {
    const x = actx['create' + type]();
    for (const k in props) { if (x[k] instanceof AudioParam) x[k].value = props[k]; else x[k] = props[k]; }
    return x;
  };
  const chain = (...a) => { for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]); return a[0]; };
  const gain = v => node('Gain', { gain: v });
  const master = gain(0), limiter = node('DynamicsCompressor', { threshold: -14, knee: 8, ratio: 12, attack: .004, release: .25 });
  chain(master, limiter, actx.destination);
  const dry = gain(1); dry.connect(master);
  const canyon = gain(1), cabin = gain(0);                              // reverb sends
  chain(canyon, node('Convolver', { buffer: impulse(4.2, .45, .045) }), gain(.34), master);
  chain(cabin, node('Convolver', { buffer: impulse(.35, .8, .003) }), gain(.5), master);
  const bus = (send = .3, short = 0) => { const g = gain(0); g.connect(dry); if (send) { const w = gain(send); chain(g, w, canyon); } if (short) { const w = gain(short); chain(g, w, cabin); } return g; };
  const loop = (buf, rateMul = 1) => { const src = node('BufferSource', { buffer: buf, loop: true, playbackRate: rateMul }); src.start(actx.currentTime, rnd() * 3.5); return src; };
  const filt = (type, f, q = .7) => node('BiquadFilter', { type, frequency: f, Q: q });
  const osc = (type, f) => { const o = node('Oscillator', { type, frequency: f }); o.start(); return o; };
  const set = (param, v, tc = .4) => param.setTargetAtTime(v, actx.currentTime, tc);

  // wind: a broad rush, two narrow howls, and a low moan for galleries and the gateway
  const rush = bus(.15), rushF = filt('lowpass', 400); chain(loop(noise.pink), filt('highpass', 60), rushF, rush);
  const howl = bus(.35), howlF = [filt('bandpass', 420, 14), filt('bandpass', 690, 18)];
  for (const f of howlF) chain(loop(noise.pink, f === howlF[0] ? .91 : 1.13), f, howl);
  const moan = bus(.5), moanF = filt('bandpass', 170, 22); chain(loop(noise.brown, .87), moanF, moan);
  const hiss = bus(.05); chain(loop(noise.white), filt('highpass', 3500), hiss);          // blown sand
  // ventilation: mains hum and duct air
  const vent = bus(.2), ventO = gain(.16);
  for (const [f, a] of [[49.6, 1], [99.5, .5], [148.8, .18]]) chain(osc('sine', f), gain(a), ventO);
  ventO.connect(vent); chain(loop(noise.brown), filt('lowpass', 240), gain(.6), vent);
  // water: a stream's chatter and, at the marina, slow lapping
  const stream = bus(.25), streamF = filt('bandpass', 1500, .8); chain(loop(noise.pink, 1.2), streamF, stream);
  const lap = bus(.3), lapG = gain(.2); chain(loop(noise.pink, .8), filt('lowpass', 700), lapG, lap);
  const lapLfo = osc('sine', .23), lapLfo2 = osc('sine', .37);
  for (const l of [lapLfo, lapLfo2]) chain(l, gain(.09), lapG.gain);
  // distant crowd bed under the individual syllables
  const crowd = bus(.6); chain(loop(noise.pink, .7), filt('bandpass', 420, 1.1), gain(.35), crowd);
  const voices = bus(.9), birds = bus(.7), crickets = bus(.25), steps = bus(.22), chimes = bus(.6, .2);
  for (const b of [voices, birds, crickets, steps, chimes]) b.gain.value = 1;
  // lift, shuttle, train
  const lift = bus(0, .5), liftA = osc('sine', 70), liftB = osc('triangle', 141), liftN = filt('bandpass', 500, .6);
  chain(liftA, gain(.5), lift); chain(liftB, gain(.12), lift); chain(loop(noise.pink), liftN, gain(.5), lift);
  const shut = bus(.35), shutO = osc('sawtooth', 190), shutF = filt('lowpass', 700);
  chain(shutO, gain(.1), shutF, shut); chain(loop(noise.pink, 1.4), filt('bandpass', 900, 1), gain(.6), shut);
  const rumble = bus(0, .25), rumbleF = filt('lowpass', 90); chain(loop(noise.brown, .9), rumbleF, rumble);
  const roar = bus(0, .3), roarF = filt('bandpass', 500, .5); chain(loop(noise.pink), roarF, roar);

  // ---- events --------------------------------------------------------------
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + attack, decay / 4);
  }
  function burst(out, t, buf, type, f, q, peak, attack, decay) {
    const src = node('BufferSource', { buffer: buf }), F = filt(type, f, q), g = gain(0);
    env(g, t, peak, attack, decay); chain(src, F, g, out); src.start(t, rnd() * 3); src.stop(t + attack + decay * 1.6);
  }
  function tone(out, t, type, f0, f1, peak, attack, decay) {
    const o = node('Oscillator', { type, frequency: f0 }), g = gain(0);
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    env(g, t, peak, attack, decay); chain(o, g, out); o.start(t); o.stop(t + attack + decay * 1.8);
  }
  // somebody far off saying a few syllables
  function speak(t, level) {
    const pitch = 100 + rnd() * 130, n = 2 + Math.floor(rnd() * 6), pan = node('StereoPanner', { pan: rnd() * 1.6 - .8 });
    pan.connect(voices);
    for (let i = 0; i < n; i++, t += .13 + rnd() * .1) {
      const o = node('Oscillator', { type: 'sawtooth', frequency: pitch * (1 + rnd() * .25) }), F = filt('bandpass', 350 + rnd() * 650, 5), g = gain(0);
      env(g, t, level * (.5 + rnd() * .5), .035, .11 + rnd() * .09); chain(o, F, g, pan); o.start(t); o.stop(t + .4);
    }
  }
  function chirp(t, level) {
    const base = 2300 + rnd() * 2200, n = 2 + Math.floor(rnd() * 5), pan = node('StereoPanner', { pan: rnd() * 1.8 - .9 }), up = rnd() < .5 ? 1.35 : .75;
    pan.connect(birds);
    for (let i = 0; i < n; i++, t += .09 + rnd() * .08) tone(pan, t, 'sine', base * (1 + rnd() * .1), base * up, level, .012, .06);
  }
  function cricket(t, level) {
    const f = 4200 + rnd() * 600, pan = node('StereoPanner', { pan: rnd() * 1.8 - .9 }); pan.connect(crickets);
    for (let i = 0; i < 4; i++) tone(pan, t + i * .034, 'sine', f, f * .99, level, .006, .018);
  }
  function footstep(k = 1) {
    const t = actx.currentTime + .005;
    burst(steps, t, noise.brown, 'lowpass', 260 + rnd() * 90, .7, .2 * k, .006, .07);              // heel
    burst(steps, t + .012, noise.white, 'bandpass', 1900 + rnd() * 900, 1.3, .045 * k, .004, .045);   // grit on stone
  }
  function chime(kind = 'arrive') {
    const t = actx.currentTime + .02, notes = kind === 'door' ? [659.3, 523.3] : kind === 'depart' ? [523.3, 659.3] : [587.3, 740, 880];
    notes.forEach((f, i) => { tone(chimes, t + i * .22, 'sine', f, f, .075, .02, .9); tone(chimes, t + i * .22, 'sine', f * 2.01, f * 2.01, .014, .02, .5); });
  }

  let nextVoice = 0, nextBird = 0, nextCricket = 0, volume = .8, live = false;
  function setVolume(v) { volume = clamp(v, 0, 1); if (live) set(master.gain, volume, .15); }
  /**
   * state: { outside, roof, canyon (0|1), y, night 0..1, hour, wind (m/s here), moan 0..1,
   *          dust, planted 0..1, marina 0..1, stream 0..1, people 0..1, tunnel,
   *          liftSpeed, shuttle { near 0..1, speed }, train (null or m/s), cabin }
   */
  function update(st) {
    const now = actx.currentTime;
    if (!live) { live = true; master.gain.setValueAtTime(0, now); master.gain.linearRampToValueAtTime(volume, now + 3); }
    const closed = st.cabin ? 1 : 0, open = 1 - closed * .9, air = st.tunnel ? 0 : open;
    const w = clamp(st.wind, 0, 40), w1 = smooth(1.5, 30, w), shelter = st.canyon ? .6 : 1;
    set(rush.gain, air * shelter * (.02 + .5 * w1), .25); set(rushF.frequency, 180 + 46 * w, .2);
    set(howl.gain, air * shelter * .9 * smooth(9, 30, w), .3);
    set(howlF[0].frequency, 250 + 13 * w, .35); set(howlF[1].frequency, 430 + 19 * w, .5);
    set(moan.gain, air * st.moan * 1.6 * smooth(4, 22, w), .6); set(moanF.frequency, 120 + 4 * w, .8);
    set(hiss.gain, air * st.dust * .09 * smooth(10, 30, w), .5);
    const inCity = st.canyon ? 1 : 0, low = smooth(360, 0, st.y);
    set(vent.gain, inCity * (.05 + .2 * low) * open + (st.tunnel ? .15 : 0), .8);
    set(stream.gain, air * st.stream * .1, .8); set(streamF.frequency, 1200 + 900 * rnd(), .12);
    set(lap.gain, air * st.marina * .5, 1);
    const awake = st.hour > 7 && st.hour < 23 ? 1 : .3, crowdAmt = st.people * awake * open * (1 - .7 * smooth(8, 25, w));
    set(crowd.gain, crowdAmt * .07, 1);
    set(canyon.gain, st.canyon ? 1 : st.tunnel ? .6 : .15, .8); set(cabin.gain, closed || st.tunnel ? 1 : 0, .5);
    if (now >= nextVoice) { if (crowdAmt > .05) speak(now + .05, .05 * crowdAmt); nextVoice = now + .25 + rnd() * 1.1 / Math.max(crowdAmt, .2); }
    if (now >= nextBird) { const b = st.planted * (1 - st.night) * air * (1 - smooth(8, 20, w)); if (b > .05) chirp(now + .05, .02 * b); nextBird = now + .5 + rnd() * 3; }
    if (now >= nextCricket) { const c = (st.roof ? 1 : 0) * st.night * (1 - smooth(6, 14, w)); if (c > .05) cricket(now + .05, .012 * c); nextCricket = now + .25 + rnd() * .5; }
    const lv = Math.abs(st.liftSpeed || 0), on = smooth(.1, 1.5, lv);
    set(lift.gain, on * .16, .25); set(liftA.frequency, 55 + lv * 9, .2); set(liftB.frequency, 110 + lv * 19, .2); set(liftN.frequency, 300 + lv * 110, .3);
    const sh = st.shuttle || { near: 0, speed: 0 };
    set(shut.gain, sh.near * .2 * (.35 + .65 * smooth(0, 15, sh.speed)), .2);
    set(shutO.frequency, 150 + sh.speed * 14, .15); set(shutF.frequency, 500 + sh.speed * 70, .2);
    const tr = st.train == null ? null : Math.abs(st.train), tk = tr == null ? 0 : clamp(tr / 165, 0, 1);
    set(rumble.gain, tr == null ? 0 : .08 + .4 * Math.sqrt(tk), .5); set(rumbleF.frequency, 70 + 150 * tk, .4);
    set(roar.gain, tk * tk * .3 + tk * .05, .5); set(roarF.frequency, 250 + 900 * tk, .4);
  }
  return { update, footstep, chime, setVolume, master };
}
