/**
 * Beat Fireworks — real shells, not a centre fountain.
 *
 * Every beat bursts a shell somewhere in the upper sky; the downbeat of
 * each bar fires a large one near the centre. A shell is a SPHERE of stars
 * thrown at one speed and projected flat, which is what gives a firework
 * its round, even bloom (a random speed per particle gives a blob). Stars
 * carry drag and gravity, so the sphere opens fast, hangs, then droops into
 * willow trails; they flicker as they die. Shell types rotate: peony,
 * two-colour ring, willow, crackle.
 *
 * Trails come from the frame's own persistence. Everything is sized in `u`
 * (1 at 1080p) and the Finisher's bloom supplies the glow, so a star is a
 * single cheap rect or arc even at 4K.
 */
const MAX_STARS = 5200;

export class BeatParticles {
  constructor() {
    this.name = 'Beat Fireworks';
    this.stars = [];
    this.beatCount = 0;
    this.fx = { bloom: 0.9, threshold: 0.2, knee: 0.2, vignette: 0.18 };
  }

  _shell(x, y, power, hue, type, u, m) {
    const n = Math.floor((type === 'ring' ? 150 : 260) * (0.6 + power * 0.7));
    const speed = m * (0.42 + power * 0.42);
    const hue2 = (hue + 150 + Math.random() * 60) % 360;
    for (let i = 0; i < n && this.stars.length < MAX_STARS; i++) {
      // uniform direction on a sphere, projected to the screen plane
      const z = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      let r = Math.sqrt(1 - z * z);
      let sp = speed * (0.94 + Math.random() * 0.12);
      if (type === 'ring') {
        r = 1;                                   // a flat ring, tilted
        sp *= 0.85;
      }
      let vx = Math.cos(phi) * r * sp;
      let vy = Math.sin(phi) * r * sp;
      if (type === 'ring') vy *= 0.42;
      const inner = type === 'peony' && Math.random() < 0.3;
      if (inner) {
        vx *= 0.5;
        vy *= 0.5;
      }
      this.stars.push({
        x, y, vx, vy,
        life: 1,
        decay: type === 'willow' ? 0.3 + Math.random() * 0.12 : 0.5 + Math.random() * 0.3,
        drag: type === 'willow' ? 1.5 : 2.3,
        grav: type === 'willow' ? 0.34 : 0.2,
        size: (type === 'crackle' ? 2.0 : 3.0) * (0.75 + Math.random() * 0.6),
        hue: inner || (type === 'ring' && i % 2) ? hue2 : hue + (Math.random() - 0.5) * 16,
        sat: type === 'willow' ? 70 : 100,
        flick: type === 'crackle' ? 1 : 0,
        seed: Math.random() * 100,
      });
    }
  }

  draw({ ctx, audio, w, h, u, dt, t }) {
    // persistence: this is where the trails come from
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - Math.pow(0.86, dt * 60)})`;
    ctx.fillRect(0, 0, w, h);
    const m = Math.min(w, h);

    if (audio.beat && audio.musicActive) {
      this.beatCount++;
      const downbeat = this.beatCount % 4 === 1;
      const power = Math.min(1, 0.35 + audio.level * 1.6 + (downbeat ? 0.35 : 0));
      const types = ['peony', 'ring', 'willow', 'crackle'];
      const type = downbeat ? (this.beatCount % 8 === 1 ? 'peony' : 'willow') : types[(Math.random() * types.length) | 0];
      const x = downbeat ? w * (0.42 + Math.random() * 0.16) : w * (0.12 + Math.random() * 0.76);
      const y = downbeat ? h * (0.3 + Math.random() * 0.1) : h * (0.16 + Math.random() * 0.36);
      this._shell(x, y, power, (t * 47 + this.beatCount * 67) % 360, type, u, m);
      // the flash of the break itself
      this.flash = { x, y, a: 0.3 + power * 0.25, r: m * (0.03 + power * 0.035), hue: (t * 47 + this.beatCount * 67) % 360 };
    }

    ctx.globalCompositeOperation = 'lighter';

    if (this.flash && this.flash.a > 0.02) {
      const f = this.flash;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, `hsla(${f.hue}, 60%, 90%, ${f.a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      f.a = f.a * Math.pow(0.001, dt) - dt * 2;
    }

    const gravity = m * 0.5;
    const stars = this.stars;
    let keep = 0;
    for (let i = 0; i < stars.length; i++) {
      const p = stars[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + gravity * p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      stars[keep++] = p;

      // fade out through the tail of its life; crackle stars strobe
      let a = Math.min(1, p.life * 2.2);
      if (p.flick) a *= Math.sin(t * 60 + p.seed) > 0.1 ? 1 : 0.15;
      else if (p.life < 0.35) a *= 0.55 + 0.45 * Math.sin(t * 45 + p.seed);
      const light = 52 + Math.min(1, p.life * 1.4) * 34;
      ctx.fillStyle = `hsla(${p.hue}, ${p.sat}%, ${light}%, ${a})`;
      const s = p.size * u * (0.6 + p.life * 0.6);
      if (s < 2.2) ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    stars.length = keep;

    ctx.globalCompositeOperation = 'source-over';
  }
}
