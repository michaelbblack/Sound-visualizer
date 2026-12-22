import { loadGif } from '../lib/gif.js?v=4';
import { FramePack } from '../lib/framepack.js?v=4';

/**
 * Meme Cycle: one visualizer that rotates through a playlist of memes
 * (assets/memes/playlist.json), keeping everything locked to the beat.
 *
 * - Each meme is a set of independent frames SCRUBBED to the beat grid:
 *   each loop is pinned to an even number of beats k (matched to the loop's
 *   natural speed and the live tempo estimate), each detected beat advances
 *   the loop by exactly 1/k, and when beat events lapse but the tempo lock
 *   holds, playback free-runs at the estimated tempo instead of stuttering.
 *   When the music stops, the meme freezes until it returns.
 * - After a meme has held the floor for its `beats` count, the next beat
 *   hard-cuts to the next meme in the playlist with a flash — so cuts land
 *   on the rhythm too.
 *
 * TWO SOURCES PER MEME, chosen by screen size:
 *   - the original GIF (200-500 px wide) on phones and small windows;
 *   - an HD frame pack (`hd` in playlist.json: the same loop AI-upscaled to
 *     ~1280 px, see tools/hd-memes) on anything large. A GIF magnified to a
 *     television shows every dither dot; the pack does not.
 *
 * The picture sits on a soft, full-screen wash of its own colours (the
 * current frame, shrunk to a thumbnail and stretched back), so a 4:3 meme on
 * a 16:9 screen has no dead black bars and the room lights up with it.
 *
 * Add your own: drop an animated GIF into assets/memes/ and list it in
 * playlist.json; run tools/hd-memes to give it an HD pack.
 */

/** A decoded GIF behind the same interface as a FramePack. */
class GifMeme {
  constructor(gif) {
    this.w = gif.width;
    this.h = gif.height;
    const durationMs = gif.frames.reduce((a, f) => a + f.delay, 0);
    this.duration = durationMs / 1000;
    this.count = gif.frames.length;
    this.startFrac = [];
    let acc = 0;
    this.canvases = gif.frames.map((f) => {
      const canvas = document.createElement('canvas');
      canvas.width = gif.width;
      canvas.height = gif.height;
      canvas.getContext('2d').putImageData(new ImageData(f.rgba, gif.width, gif.height), 0, 0);
      this.startFrac.push(acc / durationMs);
      acc += f.delay;
      return canvas;
    });
  }

  indexAt(frac) {
    const f = ((frac % 1) + 1) % 1;
    for (let i = this.startFrac.length - 1; i >= 0; i--) if (this.startFrac[i] <= f) return i;
    return 0;
  }

  frame(i) { return this.canvases[i]; }
  prime() {}
  release() {}
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class MemeCycle {
  constructor() {
    this.name = 'Meme Cycle';
    this.memes = [];
    this.loading = null;  // set once the first draw decides SD vs HD
    this.error = null;
    this.idx = 0;
    this.next = -1;       // chosen a few beats early so its frames are ready
    this.beatPos = 0;     // beats elapsed within the current meme's dance
    this.k = 4;           // beats per loop for the current meme
    this.lastFrac = 0;
    this.sinceBeat = 999;
    this.beatsOnMeme = 0;
    this.switchFlash = 0;
    this.lastDrawable = null;
    // wash buffers: a thumbnail of the frame, and a mid-size copy of that
    this.tiny = document.createElement('canvas');
    this.mid = document.createElement('canvas');
    // mild bloom (only real highlights and the frame's edge light glow) and
    // a touch of unsharp mask, since the picture is always being enlarged
    this.fx = { bloom: 0.4, threshold: 0.5, knee: 0.3, vignette: 0.12, sharpen: 0.22 };
  }

  async _load(hd) {
    try {
      let entries;
      try {
        const res = await fetch('assets/memes/playlist.json');
        if (!res.ok) throw new Error(String(res.status));
        entries = await res.json();
      } catch {
        entries = [{ file: 'two-step.gif', beats: 32 }]; // playlist missing: signature meme only
      }
      const one = async (e) => {
        let meme = null;
        if (hd && e.hd) {
          try {
            meme = await FramePack.load('assets/memes/' + e.hd);
          } catch (err) {
            console.warn(`HD pack for ${e.file} unavailable, using the GIF:`, err.message);
          }
        }
        if (!meme) {
          const gif = await loadGif('assets/memes/' + e.file);
          if (gif.frames.length < 2) throw new Error(`${e.file} has no animation (single frame) — skipped`);
          meme = new GifMeme(gif);
        }
        meme.beats = e.beats || 32;
        this.memes.push(meme); // playable as soon as it lands
      };
      // HD packs load one after another (the show starts on the first);
      // GIFs are small and decode fully, so they go in parallel
      if (hd) {
        for (const e of entries) await one(e).catch((err) => console.warn('meme failed to load:', err.message));
      } else {
        const results = await Promise.allSettled(entries.map(one));
        const failed = results.filter((r) => r.status === 'rejected');
        if (failed.length) console.warn('some memes failed to load:', failed.map((f) => f.reason?.message));
      }
      if (!this.memes.length) throw new Error('no memes could be loaded');
    } catch (e) {
      this.error = e.message || String(e);
    }
  }

  /** Even number of beats per loop that best matches its natural speed. */
  _beatsPerLoop(meme, beatInterval) {
    let best = 2;
    let bestErr = Infinity;
    for (const k of [2, 4, 6, 8, 10, 12, 16, 20, 24, 32]) {
      const err = Math.abs(meme.duration - k * beatInterval);
      if (err < bestErr) {
        bestErr = err;
        best = k;
      }
    }
    return best;
  }

  _pickNext() {
    if (this.memes.length < 2) return -1;
    // random order, never the same meme twice in a row
    let next = this.idx;
    while (next === this.idx) next = Math.floor(Math.random() * this.memes.length);
    return next;
  }

  /** Start loading; the first call decides SD vs HD from the scene size. */
  warm(w, h) {
    if (!this.loading) {
      const q = new URLSearchParams(window.location.search).get('memes');
      // packs are ~1 MB each and decoded a few frames at a time, so anything
      // bigger than a small window gets them
      const hd = q ? q === 'hd' : Math.max(w, h) >= 1100;
      this.loading = this._load(hd);
    }
  }

  draw({ ctx, audio, w, h, u, dt, t }) {
    this.warm(w, h);

    const meme = this.memes[this.idx];
    if (!meme) {
      ctx.fillStyle = '#020108';
      ctx.fillRect(0, 0, w, h);
      this._drawSpectrumSkyline(ctx, audio, w, h, t, u);
      ctx.textAlign = 'center';
      ctx.font = `${Math.round(18 * u)}px system-ui`;
      if (this.error) {
        ctx.fillStyle = '#ff5c7a';
        ctx.fillText(`Could not load memes: ${this.error}`, w / 2, h / 2);
      } else {
        ctx.fillStyle = '#889';
        ctx.fillText('Loading the crew…', w / 2, h / 2);
      }
      return;
    }

    // ---- beat bookkeeping: advance the dance, count toward the next cut ----
    if (audio.beat) {
      if (this.sinceBeat > 1.2) {
        // resuming after a gap: re-base so the dance continues from the
        // exact frame it free-ran/froze at (a beat means phase ~ 0)
        this.beatPos = this.lastFrac * this.k;
      } else {
        this.beatPos++;
      }
      this.sinceBeat = 0;
      this.beatsOnMeme++;
      // choose the next meme a bar early and start decoding its opening
      // frames, so the cut lands on a ready picture
      if (this.next < 0 && this.beatsOnMeme >= meme.beats - 4) {
        this.next = this._pickNext();
        if (this.next >= 0) this.memes[this.next].prime(0, 8);
      }
      if (this.beatsOnMeme >= meme.beats && this.next >= 0) {
        meme.release();
        this.idx = this.next;
        this.next = -1;
        this.beatsOnMeme = 0;
        this.beatPos = 0;
        this.lastFrac = 0;
        this.switchFlash = 1;
      }
    }
    this.sinceBeat += dt;

    const cur = this.memes[this.idx];
    const phase = Math.min(1, audio.beatPhase);

    // ---- playback position; three states, never stutters ----
    const k = this._beatsPerLoop(cur, audio.beatInterval);
    if (k !== this.k) {
      // tempo shifted enough to change beats-per-loop: re-base the beat
      // position so the visible frame doesn't jump
      this.beatPos = this.lastFrac * k - phase;
      this.k = k;
    }
    if (this.sinceBeat < 1.2) {
      this.lastFrac = (((((this.beatPos % k) + k) % k) + phase) / k) % 1;
    } else if (audio.musicActive && audio.tempoLocked) {
      // no beat event lately but the tempo lock is holding: keep dancing
      this.lastFrac = (this.lastFrac + dt / (k * audio.beatInterval)) % 1;
    }
    // else: silence — lastFrac stays put, paused mid-step
    const frame = cur.frame(cur.indexAt(this.lastFrac)) || null;

    // ---- backdrop: the frame's own colours, washed across the screen ----
    this._drawWash(ctx, frame, cur, audio, w, h, t);
    this._drawSpectrumSkyline(ctx, audio, w, h, t, u);

    if (frame) {
      // ---- layout: as large as the screen allows, with beat squash & bounce ----
      const fit = Math.min((w * 0.9) / cur.w, (h * 0.84) / cur.h);
      const bounce = Math.abs(Math.sin(phase * Math.PI));
      const dw = cur.w * fit * (1 - audio.beatPulse * 0.03);
      const dh = cur.h * fit * (1 + audio.beatPulse * 0.05);
      const shake = (Math.random() - 0.5) * audio.beatPulse * w * 0.006;
      const cx = w / 2 + shake;
      const cy = h / 2 - bounce * h * 0.012 + h * 0.012;
      const radius = Math.min(dw, dh) * 0.022;
      const hue = (t * 40) % 360;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // soft drop shadow (nested translucent outlines: a canvas shadowBlur
      // this large is very slow at 4K), so the picture sits above the wash
      ctx.fillStyle = 'rgba(0, 0, 0, 0.075)';
      for (let i = 1; i <= 7; i++) {
        const g = i * 5 * u;
        roundRectPath(ctx, -dw / 2 - g, -dh / 2 - g + 6 * u, dw + g * 2, dh + g * 2, radius + g);
        ctx.fill();
      }

      // Ghost echoes flanking the image on beats — cheap RGB-split feel
      if (audio.beatPulse > 0.05) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = audio.beatPulse * 0.3;
        const split = audio.beatPulse * w * 0.012;
        ctx.drawImage(frame, -dw / 2 - split, -dh / 2, dw, dh);
        ctx.drawImage(frame, -dw / 2 + split, -dh / 2, dw, dh);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }

      // the picture, corners rounded
      ctx.save();
      roundRectPath(ctx, -dw / 2, -dh / 2, dw, dh, radius);
      ctx.clip();
      ctx.drawImage(frame, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // edge light that pumps with the bass; the Finisher's bloom turns
      // this bright line into the glow around the frame
      roundRectPath(ctx, -dw / 2, -dh / 2, dw, dh, radius);
      ctx.strokeStyle = `hsla(${hue}, 100%, ${62 + audio.beatPulse * 20}%, ${0.55 + audio.bass * 0.45})`;
      ctx.lineWidth = (2.5 + audio.beatPulse * 5) * u;
      ctx.stroke();
      ctx.restore();
    }

    // Meme-switch flash: the cut lands on a beat and announces itself
    if (this.switchFlash > 0.01) {
      ctx.fillStyle = `hsla(${(t * 90) % 360}, 100%, 80%, ${this.switchFlash * 0.3})`;
      ctx.fillRect(0, 0, w, h);
      this.switchFlash = Math.max(0, this.switchFlash - dt * 3);
    }
  }

  /**
   * Full-screen ambient wash. The current frame is drawn into a 32 px
   * thumbnail (cover-fit), enlarged once to a mid-size buffer and again to
   * the screen: two rounds of bilinear filtering are a smooth, cheap blur.
   */
  _drawWash(ctx, frame, meme, audio, w, h, t) {
    if (!frame) {
      ctx.fillStyle = '#020108';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const tw = 32;
    const th = Math.max(8, Math.round((tw * h) / w));
    if (this.tiny.width !== tw || this.tiny.height !== th) {
      this.tiny.width = tw;
      this.tiny.height = th;
      this.mid.width = tw * 8;
      this.mid.height = th * 8;
    }
    const tg = this.tiny.getContext('2d');
    // cover-fit, and ease toward the new frame so hard cuts in the meme
    // don't strobe the whole room
    const s = Math.max(tw / meme.w, th / meme.h);
    tg.globalAlpha = 0.35;
    tg.imageSmoothingEnabled = true;
    tg.drawImage(frame, (tw - meme.w * s) / 2, (th - meme.h * s) / 2, meme.w * s, meme.h * s);
    const mg = this.mid.getContext('2d');
    mg.imageSmoothingEnabled = true;
    mg.imageSmoothingQuality = 'high';
    mg.drawImage(this.tiny, 0, 0, this.mid.width, this.mid.height);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.5 + audio.beatPulse * 0.22;
    // slightly overscanned and breathing with the beat
    const z = 1.12 + audio.beatPulse * 0.04;
    ctx.drawImage(this.mid, (w - w * z) / 2, (h - h * z) / 2, w * z, h * z);
    ctx.restore();
    // darken toward the edges so the picture stays the brightest thing
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  _drawSpectrumSkyline(ctx, audio, w, h, t, u) {
    const bars = Math.round(Math.min(96, Math.max(48, w / 30)));
    const usable = Math.floor(audio.freq.length * 0.6);
    const barW = w / bars;
    const gap = Math.max(1, 2 * u);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bars; i++) {
      const bin = Math.floor(Math.pow(i / bars, 1.5) * usable);
      const v = Math.min(1, audio.freq[bin] / 255);
      const bh = v * h * 0.3;
      const g = ctx.createLinearGradient(0, h - bh, 0, h);
      g.addColorStop(0, `hsla(${(i * (384 / bars) + t * 30) % 360}, 85%, 55%, 0.05)`);
      g.addColorStop(1, `hsla(${(i * (384 / bars) + t * 30) % 360}, 85%, 50%, 0.3)`);
      ctx.fillStyle = g;
      ctx.fillRect(i * barW + gap / 2, h - bh, barW - gap, bh);
    }
    ctx.restore();
  }
}
