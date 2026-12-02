/**
 * Pulse Rings (BPM): a tempo-centric visualization. Every detected beat emits
 * an expanding ring whose travel speed is scaled so it crosses the screen in
 * exactly one 4-beat bar; downbeats (every 4th) fire heavier accent rings.
 * The core breathes with the beat phase like a metronome and shows the live
 * BPM estimate from the tempo tracker; a dial around it sweeps once per beat
 * with a tick per sixteenth of the bar.
 *
 * Stroke widths are in `u` (1 at 1080p) and the glow comes from the
 * Finisher's bloom rather than canvas shadows, so the rings stay the same
 * weight on a 4K display instead of thinning to hairlines.
 */
export class PulseRings {
  constructor() {
    this.name = 'Pulse Rings (BPM)';
    this.rings = [];
    this.beatCount = 0;
    this.fx = { bloom: 1.0, threshold: 0.14, knee: 0.2, vignette: 0.22 };
  }

  draw({ ctx, audio, w, h, u, dt, t }) {
    ctx.fillStyle = `rgba(2, 2, 10, ${1 - Math.pow(0.75, dt * 60)})`;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.hypot(w, h) / 2;

    if (audio.beat) {
      this.beatCount++;
      const major = this.beatCount % 4 === 1; // downbeat accent
      this.rings.push({
        r: 0,
        major,
        hue: (this.beatCount * 24 + t * 10) % 360,
        gain: 0.6 + Math.min(1, audio.level * 2.5) * 0.8, // louder beats draw heavier rings
      });
    }

    // Rings cross the screen in one 4-beat bar, so spacing reads as tempo
    const speed = maxR / (4 * audio.beatInterval);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.r += speed * dt;
      if (ring.r > maxR) {
        this.rings.splice(i, 1);
        continue;
      }
      const fade = 1 - ring.r / maxR;
      // source-over, so the persistent frame doesn't stack them to white
      ctx.strokeStyle = `hsl(${ring.hue}, 95%, ${(ring.major ? 62 : 46) * Math.pow(fade, 0.7)}%)`;
      ctx.lineWidth = (ring.major ? 4 + fade * 5 : 1.8 + fade * 2.4) * ring.gain * u;
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      if (ring.major) {
        // a hot core line on the downbeat rings
        ctx.strokeStyle = `hsl(${ring.hue}, 70%, ${88 * fade}%)`;
        ctx.lineWidth = 1.4 * u;
        ctx.stroke();
      }
    }

    // Metronome core: swells at the instant of the beat, relaxes toward the next
    const phase = Math.min(1, audio.beatPhase);
    const swell = Math.pow(1 - phase, 2);
    const coreR = Math.min(w, h) * (0.11 + swell * 0.035 + audio.bass * 0.02);
    const hue = (t * 25) % 360;
    const g = ctx.createRadialGradient(cx, cy, coreR * 0.2, cx, cy, coreR);
    g.addColorStop(0, `hsla(${hue}, 80%, ${25 + swell * 25}%, 0.95)`);
    g.addColorStop(1, `hsla(${hue}, 90%, 12%, 0.9)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 90%, ${60 + swell * 30}%, 0.9)`;
    ctx.lineWidth = (2 + swell * 3) * u;
    ctx.stroke();

    // Beat dial: sixteen ticks (one bar of sixteenths) and an arc that
    // sweeps once per beat, so the tempo reads even with the sound off
    const dialR = coreR * 1.16;
    const beatInBar = this.beatCount > 0 ? (this.beatCount - 1) % 4 : 0;
    for (let i = 0; i < 16; i++) {
      const ang = -Math.PI / 2 + (i / 16) * Math.PI * 2;
      const on = i <= beatInBar * 4 + phase * 4;
      const len = (i % 4 === 0 ? 0.07 : 0.035) * coreR;
      ctx.strokeStyle = on ? `hsl(${hue}, 90%, ${55 + swell * 25}%)` : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = (i % 4 === 0 ? 2.4 : 1.4) * u;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * dialR, cy + Math.sin(ang) * dialR);
      ctx.lineTo(cx + Math.cos(ang) * (dialR + len), cy + Math.sin(ang) * (dialR + len));
      ctx.stroke();
    }
    ctx.strokeStyle = `hsl(${(hue + 40) % 360}, 95%, 68%)`;
    ctx.lineWidth = 2.2 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 1.08, -Math.PI / 2, -Math.PI / 2 + phase * Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // Live BPM readout
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (audio.bpm > 0 && audio.bpmConfidence > 0.15) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.75 + swell * 0.25})`;
      ctx.font = `bold ${Math.round(coreR * 0.55)}px system-ui`;
      ctx.fillText(String(Math.round(audio.bpm)), cx, cy - coreR * 0.08);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = `${Math.round(coreR * 0.18)}px system-ui`;
      ctx.fillText('BPM', cx, cy + coreR * 0.34);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `${Math.round(coreR * 0.2)}px system-ui`;
      ctx.fillText('listening…', cx, cy);
    }

    // Bar-position dots (1-2-3-4) under the core
    // laid out from the core's resting size, so they hold still while it swells
    const restR = Math.min(w, h) * 0.11;
    const dotY = cy + restR * 1.62;
    for (let i = 0; i < 4; i++) {
      const isCurrent = (this.beatCount - 1) % 4 === i && this.beatCount > 0;
      ctx.fillStyle = isCurrent
        ? `hsla(${hue}, 90%, 70%, ${0.5 + swell * 0.5})`
        : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(cx + (i - 1.5) * restR * 0.45, dotY, restR * (isCurrent ? 0.09 : 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
