/**
 * Starfield Warp — hyperspace over a drifting nebula.
 *
 * Stars are true 3D points flown past the camera; each draws the streak it
 * travelled this frame, so streak length IS speed: dots while cruising,
 * long lines when a beat kicks the drive. Near stars are thicker, brighter
 * and get a hot head. Behind them a nebula (painted once into a small
 * canvas from layered soft blobs, then stretched — its softness is the
 * point) turns slowly and breathes with the bass, so the field has depth
 * and colour instead of a flat tint.
 *
 * Star count scales with the frame's area and sizes with `u`, so a 4K
 * display gets a denser, finer field rather than the same few stars
 * drawn hairline-thin.
 */
export class StarfieldWarp {
  constructor() {
    this.name = 'Starfield Warp';
    this.stars = [];
    this.nebula = null;
    this.spin = 0;
    this.fx = { bloom: 0.9, threshold: 0.16, knee: 0.2, vignette: 0.25 };
  }

  _newStar(anyDepth) {
    // warm/cool stellar colours rather than a blue-only band
    const r = Math.random();
    const hue = r < 0.55 ? 205 + Math.random() * 35 : r < 0.85 ? 35 + Math.random() * 25 : 300 + Math.random() * 40;
    return {
      x: (Math.random() - 0.5) * 2.4,
      y: (Math.random() - 0.5) * 2.4,
      z: anyDepth ? 0.05 + Math.random() * 0.95 : 1,
      hue,
      mag: 0.5 + Math.random() * Math.random() * 1.6, // a few bright ones
    };
  }

  /** Paint the nebula once: soft additive blobs along a few arms. */
  _makeNebula() {
    const S = 900;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const palette = [265, 215, 320, 190, 285];
    // many small puffs strung along three spiral arms: large ones give the
    // body, small bright ones the wisps and knots
    for (let i = 0; i < 520; i++) {
      const arm = i % 3;
      const tt = rnd();
      const small = i > 120;
      const ang = arm * 2.1 + tt * 3.6 + (rnd() - 0.5) * (small ? 0.5 : 0.9);
      const rad = (0.06 + tt * 0.44) * S;
      const x = S / 2 + Math.cos(ang) * rad + (rnd() - 0.5) * S * 0.05;
      const y = S / 2 + Math.sin(ang) * rad * 0.8 + (rnd() - 0.5) * S * 0.05;
      const r = S * (small ? 0.012 + rnd() * 0.04 : 0.06 + rnd() * 0.12);
      const hue = palette[(arm + ((rnd() * 2) | 0)) % palette.length] + (rnd() - 0.5) * 24;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `hsla(${hue}, 85%, ${small ? 62 : 52}%, ${small ? 0.04 + rnd() * 0.09 : 0.04 + rnd() * 0.05})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.nebula = c;
  }

  draw({ ctx, audio, w, h, u, dt, t }) {
    if (!this.nebula) this._makeNebula();
    const want = Math.round(Math.min(2200, 520 * Math.max(1, (w * h) / (1920 * 1080)) ** 0.75));
    while (this.stars.length < want) this.stars.push(this._newStar(true));
    if (this.stars.length > want) this.stars.length = want;

    const cx = w / 2;
    const cy = h / 2;
    // Warp speed surges on each beat and eases off before the next (tempo-locked)
    const pump = Math.pow(1 - Math.min(1, audio.beatPhase), 2);
    const speed = 0.12 + audio.level * 1.2 + pump * 2.2;

    // persistence: faster flight leaves longer afterimages
    ctx.fillStyle = `rgba(0, 0, 3, ${1 - Math.pow(0.5 + Math.min(0.3, speed * 0.1), dt * 60)})`;
    ctx.fillRect(0, 0, w, h);

    // ---- nebula backdrop ----
    this.spin += dt * (0.012 + audio.mid * 0.03);
    const cover = Math.hypot(w, h) * (1.12 + audio.bass * 0.06 + pump * 0.03);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.5, 0.1 + audio.level * 0.35 + audio.bass * 0.12) * (0.25 + 0.75 * (audio.presence ?? 1));
    ctx.translate(cx, cy);
    ctx.rotate(this.spin);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.nebula, -cover / 2, -cover / 2, cover, cover);
    ctx.restore();

    // ---- stars ----
    const focal = Math.min(w, h) * 0.45;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const s of this.stars) {
      const zPrev = s.z;
      s.z -= speed * dt * 0.35;
      if (s.z <= 0.02) {
        Object.assign(s, this._newStar(false));
        continue;
      }
      const px = cx + (s.x / s.z) * focal;
      const py = cy + (s.y / s.z) * focal;
      if (px < -50 || px > w + 50 || py < -50 || py > h + 50) {
        Object.assign(s, this._newStar(false));
        continue;
      }
      const pxPrev = cx + (s.x / zPrev) * focal;
      const pyPrev = cy + (s.y / zPrev) * focal;

      const near = 1 - s.z;
      const bright = Math.min(1, near * 1.5) * Math.min(1, (1 - s.z) * 6);
      const size = Math.max(0.6, near * near * 3.2 * s.mag + 0.5) * u;

      ctx.strokeStyle = `hsla(${s.hue}, ${35 + audio.treb * 55}%, ${62 + bright * 30}%, ${bright})`;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(pxPrev, pyPrev);
      ctx.lineTo(px, py);
      ctx.stroke();

      // hot head on the near, bright ones
      if (near > 0.72 && s.mag > 1.1) {
        ctx.fillStyle = `hsla(${s.hue}, 30%, 96%, ${bright})`;
        ctx.beginPath();
        ctx.arc(px, py, size * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // Vignette pulse on beats
    if (audio.beatPulse > 0.01) {
      const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.2, cx, cy, Math.max(w, h) * 0.75);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `hsla(${200 + audio.bass * 100}, 100%, 55%, ${audio.beatPulse * 0.12})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }
}
