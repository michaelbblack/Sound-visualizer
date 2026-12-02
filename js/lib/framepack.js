/**
 * FramePack: an HD meme as a pack of individually compressed frames.
 *
 * A GIF is 256 colours and, for these memes, 200-500 px wide — fine on a
 * phone, mush on a television. The HD packs (assets/memes/hd/*.pack, built
 * by tools/hd-memes) hold the same loops AI-upscaled to ~1280 px as lossy
 * WebP frames. Decoded, one meme is 200-400 MB of pixels, so frames are
 * NOT all decoded up front the way the GIFs are: the compressed pack stays
 * in memory (about 1 MB) and frames are decoded just in time, a short
 * window ahead of the playhead, and closed again once it has passed.
 *
 * Pack layout (little-endian):
 *   'MPK1' | u32 count | u32 width | u32 height |
 *   count x (u32 offset, u32 length, u32 delayMs) | WebP blobs
 */
const AHEAD = 8;    // frames decoded ahead of the playhead
const BEHIND = 2;   // frames kept behind it (re-basing can step back)
const MAX_INFLIGHT = 4;

function decode(blob) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('frame decode failed')); };
    img.src = url;
  });
}

export class FramePack {
  static async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const buf = await res.arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, false) !== 0x4d504b31) throw new Error(`${url}: not a frame pack`); // 'MPK1'
    const count = dv.getUint32(4, true);
    const pack = new FramePack();
    pack.w = dv.getUint32(8, true);
    pack.h = dv.getUint32(12, true);
    pack.blobs = [];
    pack.startFrac = [];
    let total = 0;
    const delays = [];
    for (let i = 0; i < count; i++) {
      const off = dv.getUint32(16 + i * 12, true);
      const len = dv.getUint32(20 + i * 12, true);
      const delay = dv.getUint32(24 + i * 12, true) || 100;
      pack.blobs.push(new Blob([new Uint8Array(buf, off, len)], { type: 'image/webp' }));
      delays.push(delay);
      total += delay;
    }
    let acc = 0;
    for (const d of delays) {
      pack.startFrac.push(acc / total);
      acc += d;
    }
    pack.count = count;
    pack.duration = total / 1000;
    pack.cache = new Map(); // index -> ImageBitmap | 'pending'
    pack.inflight = 0;
    pack.last = null;
    // decode one frame now, both to prove the browser can read the format
    // and so the first draw has something to show
    await pack._decode(0);
    if (!pack.cache.get(0) || pack.cache.get(0) === 'pending') throw new Error(`${url}: cannot decode frames`);
    return pack;
  }

  indexAt(frac) {
    const f = ((frac % 1) + 1) % 1;
    const s = this.startFrac;
    for (let i = s.length - 1; i >= 0; i--) if (s[i] <= f) return i;
    return 0;
  }

  async _decode(i) {
    if (this.cache.has(i)) return;
    this.cache.set(i, 'pending');
    this.inflight++;
    try {
      const bmp = await decode(this.blobs[i]);
      // the window may have moved on (or the meme been released) meanwhile
      if (this.cache.get(i) === 'pending') this.cache.set(i, bmp);
      else if (bmp.close) bmp.close();
    } catch {
      this.cache.delete(i);
    } finally {
      this.inflight--;
    }
  }

  /** Queue decodes for the window starting at frame i (wrapping). */
  prime(i, n = AHEAD) {
    for (let k = 0; k <= n && this.inflight < MAX_INFLIGHT; k++) {
      const j = (i + k) % this.count;
      if (!this.cache.has(j)) this._decode(j);
    }
  }

  /**
   * The drawable for frame i, decoding ahead and evicting behind. If i is
   * not ready yet, the nearest earlier ready frame (so a slow decode shows
   * as a held frame, never a hole).
   */
  frame(i) {
    this.prime(i);
    for (const [j, bmp] of this.cache) {
      const ahead = (j - i + this.count) % this.count;
      const behind = (i - j + this.count) % this.count;
      if (ahead > AHEAD + 2 && behind > BEHIND && bmp !== 'pending') {
        if (bmp.close) bmp.close();
        this.cache.delete(j);
      }
    }
    for (let k = 0; k <= BEHIND + 2; k++) {
      const bmp = this.cache.get((i - k + this.count) % this.count);
      if (bmp && bmp !== 'pending') {
        this.last = bmp;
        return bmp;
      }
    }
    // `last` may have been evicted and closed; only reuse it if still cached
    for (const bmp of this.cache.values()) if (bmp === this.last) return bmp;
    return null;
  }

  /** Free every decoded frame (the compressed pack stays). */
  release() {
    for (const [j, bmp] of this.cache) {
      if (bmp !== 'pending' && bmp.close) bmp.close();
      this.cache.delete(j);
    }
    this.last = null;
  }
}
