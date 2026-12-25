/** dB magnitude spectrum of the newest 2N samples, as an AnalyserNode computes it (Blackman window, no smoothing). */
export class Spectrum {
  constructor(size = 2048) {
    this.size = size;
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.win = Float64Array.from({ length: size }, (_, i) =>
      0.42 - 0.5 * Math.cos((2 * Math.PI * i) / size) + 0.08 * Math.cos((4 * Math.PI * i) / size));
    this.db = new Float32Array(size / 2);
    this.mag = new Float32Array(size / 2);
  }

  /** @param at reads sample i, 0 = oldest */
  run(at) {
    const n = this.size, { re, im } = this;
    for (let i = 0, j = 0; i < n; i++) {
      re[j] = at(i) * this.win[i];
      im[j] = 0;
      let m = n >> 1;
      while (m >= 1 && j & m) { j ^= m; m >>= 1; }
      j |= m;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = i, h = len >> 1; k < i + h; k++) {
          const xr = re[k + h] * cr - im[k + h] * ci, xi = re[k + h] * ci + im[k + h] * cr;
          re[k + h] = re[k] - xr; im[k + h] = im[k] - xi;
          re[k] += xr; im[k] += xi;
          const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c;
        }
      }
    }
    for (let i = 0; i < n / 2; i++) {
      this.mag[i] = Math.hypot(re[i], im[i]) / n;
      this.db[i] = 20 * Math.log10(this.mag[i] + 1e-9);
    }
    return this.db;
  }
}
