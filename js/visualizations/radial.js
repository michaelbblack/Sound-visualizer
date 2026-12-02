/**
 * Radial Burst — a mirrored spectrum sun.
 *
 * The spectrum is wrapped around a ring and MIRRORED left/right (bass at the
 * top, treble meeting at the bottom), so the figure is symmetric and stays
 * centred instead of leaning toward whichever side the loud bins fall on.
 * Each band is a tapered wedge reaching outward, with a shorter twin
 * reaching inward and a falling peak-hold dot beyond it. The live waveform
 * rides the ring itself.
 *
 * Built for a wide screen: beats launch thin shock rings that travel to the
 * corners, and a slow field of dust streams outward past the sun, so the
 * sides of a 16:9 frame carry motion too. All sizes are in `u` (1 at 1080p).
 */
const BANDS = 96; // per half

export class RadialBurst {
  constructor() {
    this.name = 'Radial Burst';
    this.rot = 0;
    this.vals = new Float32Array(BANDS);
    this.peaks = new Float32Array(BANDS);
    this.rings = [];
    this.dust = [];
    for (let i = 0; i < 220; i++) this.dust.push(this._newDust(true));
    this.fx = { bloom: 0.6, threshold: 0.22, knee: 0.2, vignette: 0.2 };
  }

  _newDust(anywhere) {
    return {
      a: Math.random() * Math.PI * 2,
      r: anywhere ? Math.random() : 0.12 + Math.random() * 0.1, // fraction of the half-diagonal
      v: 0.03 + Math.random() * 0.07,
      s: 0.6 + Math.random() * 1.6,
      hue: Math.random() * 360,
    };
  }

  draw({ ctx, audio, w, h, u, dt, t }) {
    // dt-normalised trail fade (same persistence at 60 and 120 Hz)
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - Math.pow(0.7, dt * 60)})`;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const m = Math.min(w, h);
    const diag = Math.hypot(w, h) / 2;
    const pump = Math.pow(1 - Math.min(1, audio.beatPhase), 2);
    const baseR = m * (0.2 + audio.bass * 0.035 + audio.beatPulse * 0.015);
    const maxLen = m * 0.25;
    const hueBase = (t * 18) % 360;

    // one slow turn every 32 beats, nudged by the mids
    this.rot += dt * (audio.mid * 0.25) + dt * ((Math.PI * 2) / (32 * audio.beatInterval));

    // ---- band values: log-mapped, fast attack / slow release ----
    const usable = Math.floor(audio.freq.length * 0.6);
    for (let i = 0; i < BANDS; i++) {
      const from = Math.floor(Math.pow(i / BANDS, 1.6) * usable);
      const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / BANDS, 1.6) * usable));
      let sum = 0;
      for (let k = from; k < to; k++) sum += audio.freq[k];
      // tilt compensation: music's highs are far quieter than its lows, and
      // without it the lower half of the ring would sit empty
      const target = Math.min(1, (sum / (to - from) / 255) * (1 + (i / BANDS) * 1.5));
      const rate = target > this.vals[i] ? 30 : 9;
      this.vals[i] += (target - this.vals[i]) * Math.min(1, rate * dt);
      if (this.vals[i] > this.peaks[i]) this.peaks[i] = this.vals[i];
      else this.peaks[i] = Math.max(0, this.peaks[i] - dt * 0.35);
    }

    ctx.globalCompositeOperation = 'lighter';

    // ---- dust streaming outward: fills the wide sides of the frame ----
    const flow = 0.25 + audio.level * 1.4 + pump * 1.2;
    for (const d of this.dust) {
      d.r += d.v * flow * dt * (0.4 + d.r * 1.6);
      if (d.r > 1.05) Object.assign(d, this._newDust(false));
      const x = cx + Math.cos(d.a) * d.r * diag;
      const y = cy + Math.sin(d.a) * d.r * diag;
      const a = Math.min(1, d.r * 2.2) * (0.3 + audio.treb * 1.2);
      ctx.fillStyle = `hsla(${(d.hue + hueBase) % 360}, 90%, 72%, ${Math.min(0.9, a)})`;
      const s = d.s * u * (0.7 + d.r);
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }

    // ---- beat shock rings ----
    if (audio.beat) this.rings.push({ r: baseR + maxLen * 0.4, hue: hueBase, life: 1 });
    const ringSpeed = diag / (3 * audio.beatInterval);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.r += ringSpeed * dt;
      ring.life = 1 - (ring.r - baseR) / (diag - baseR);
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `hsla(${ring.hue}, 100%, 65%, ${ring.life * ring.life * 0.22})`;
      ctx.lineWidth = (1.5 + ring.life * 3) * u;
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ---- soft halo behind the sun ----
    const halo = ctx.createRadialGradient(cx, cy, baseR * 0.5, cx, cy, baseR + maxLen * 1.5);
    halo.addColorStop(0, `hsla(${hueBase}, 100%, 50%, ${0.012 + audio.bass * 0.03 + pump * 0.02})`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // ---- the wedges: mirrored, outward + a shorter inward twin ----
    // drawn source-over: on a persistent buffer, additive shapes would pile
    // up frame over frame and burn out to white
    ctx.globalCompositeOperation = 'source-over';
    const step = Math.PI / BANDS;         // angular pitch of one band
    const half = step * 0.34;             // half-width of a wedge
    const top = -Math.PI / 2;             // bass stays at the top
    const sway = Math.sin(this.rot) * 0.12; // the whole figure rocks gently instead of spinning off-axis
    for (let i = 0; i < BANDS; i++) {
      const v = this.vals[i];
      const len = v * maxLen;
      const hue = (hueBase + (i / BANDS) * 300) % 360;
      const light = 48 + v * 26;
      for (const side of [-1, 1]) {
        const ang = top + sway + side * (i + 0.5) * step;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const cl = Math.cos(ang - half);
        const sl = Math.sin(ang - half);
        const cr = Math.cos(ang + half);
        const sr = Math.sin(ang + half);
        const r0 = baseR + 5 * u;
        const r1 = r0 + Math.max(1.5 * u, len);
        ctx.fillStyle = `hsl(${hue}, 100%, ${light * (0.55 + v * 0.45)}%)`;
        ctx.beginPath();
        ctx.moveTo(cx + cl * r0, cy + sl * r0);
        ctx.lineTo(cx + cl * r1, cy + sl * r1);
        ctx.lineTo(cx + cr * r1, cy + sr * r1);
        ctx.lineTo(cx + cr * r0, cy + sr * r0);
        ctx.closePath();
        ctx.fill();

        // inward twin
        const q0 = baseR - 5 * u;
        const q1 = q0 - len * 0.33;
        if (len > 2 * u) {
          ctx.fillStyle = `hsl(${(hue + 30) % 360}, 100%, ${light * (0.22 + v * 0.3)}%)`;
          ctx.beginPath();
          ctx.moveTo(cx + cl * q0, cy + sl * q0);
          ctx.lineTo(cx + cl * q1, cy + sl * q1);
          ctx.lineTo(cx + cr * q1, cy + sr * q1);
          ctx.lineTo(cx + cr * q0, cy + sr * q0);
          ctx.closePath();
          ctx.fill();
        }

        // peak-hold dot
        const pr = r0 + this.peaks[i] * maxLen + 6 * u;
        if (this.peaks[i] > 0.04) {
          ctx.fillStyle = `hsl(${hue}, 60%, ${40 + this.peaks[i] * 50}%)`;
          ctx.beginPath();
          ctx.arc(cx + ca * pr, cy + sa * pr, 1.6 * u, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // ---- the ring itself carries the waveform ----
    const wl = audio.wave.length;
    const pts = 256;
    const trace = (amp) => {
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        // mirrored like the spectrum, so the seam is invisible
        const k = i <= pts / 2 ? i : pts - i;
        const idx = Math.floor((k / (pts / 2)) * (wl / 2 - 1));
        const s = (audio.wave[idx] - 128) / 128;
        const ang = top + sway + (i / pts) * Math.PI * 2;
        const r = baseR * (1 + s * amp);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    trace(0.1);
    ctx.strokeStyle = `hsl(${(hueBase + 180) % 360}, 100%, 45%)`;
    ctx.lineWidth = (5 + audio.beatPulse * 5) * u;
    ctx.stroke();
    ctx.strokeStyle = `hsl(${(hueBase + 180) % 360}, 80%, 90%)`;
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();

    // ---- core glow, breathing with the beat ----
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseR * 0.9);
    core.addColorStop(0, `hsla(${(hueBase + 180) % 360}, 100%, 60%, ${0.02 + pump * 0.07 + audio.bass * 0.03})`);
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
  }
}
