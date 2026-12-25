// node tools/hearing/test.mjs   Scores js/lib/hearing.js against drums whose timing is known.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const lib = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../js/lib');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hear-'));
for (const f of ['hearing', 'fft', 'autopilot']) fs.writeFileSync(`${dir}/${f}.mjs`, fs.readFileSync(`${lib}/${f}.js`, 'utf8').replace(/\.js\?v=\d+/g, '.mjs'));
const { Autopilot } = await import(pathToFileURL(`${dir}/autopilot.mjs`));
const { Hearing } = await import(pathToFileURL(`${dir}/hearing.mjs`));
const { Spectrum } = await import(pathToFileURL(`${dir}/fft.mjs`));
const R = 48000, N = 2048;

function run(name, { stems = null, fps = 60, secs = 24, hp = 0, lp = 0, noise = 0, gain = 1, echo = 0, squash = 0 }) {
  const src = new Autopilot(stems), spec = new Spectrum(N), h = new Hearing(), ring = new Float32Array(N);
  const got = [], sum = {}; let n = 0, y = 0, x1 = 0, z = 0, y2 = 0, x2 = 0, frames = 0, drops = 0;
  const line = new Float32Array(Math.round(0.043 * R)), line2 = new Float32Array(Math.round(0.071 * R));
  const a = hp ? Math.exp((-2 * Math.PI * hp) / R) : 0, b = lp ? 1 - Math.exp((-2 * Math.PI * lp) / R) : 1;
  for (let f = 0; f < secs * fps; f++) {
    for (let i = Math.round(((f + 1) * R) / fps) - n; i > 0; i--) {
      let v = src._sample();
      if (squash) v = Math.tanh(v * squash) / squash * 1.4;
      if (hp) { const o = a * (y + v - x1); x1 = v; y = o; const o2 = a * (y2 + o - x2); x2 = o; y2 = o2; v = o2; } // small speaker or mic: 12 dB/oct
      if (lp) { z += (v - z) * b; v = z; }
      if (echo) { const p = n % line.length, q = n % line2.length; const e = line[p] + line2[q]; line[p] = (v + line2[q] * echo) * echo; line2[q] = (v + line[p] * echo) * echo; v += e; }
      ring[n % N] = v * gain + (Math.random() - 0.5) * 2 * noise; n++;
    }
    const db = spec.run((i) => ring[(n + i) % N]);
    h.update(db, R, 1 / fps);
    const t = n / R;
    if (t > 4) { for (const k of ['kick', 'snare', 'hat', 'note']) if (h[k]) got.push({ t, what: k }); for (const k of ['bass', 'mid', 'high', 'tone']) sum[k] = (sum[k] || 0) + h[k]; frames++; }
    if (h.drop) drops++;
  }
  const out = [];
  for (const k of ['kick', 'snare', 'hat']) {
    const real = src.hits.filter((x) => x.what === k && x.t > 4.1 && x.t < secs - 0.15), mine = got.filter((x) => x.what === k);
    const lag = []; const used = new Set();
    for (const r of real) { const m = mine.find((x) => !used.has(x) && x.t > r.t - 0.01 && x.t < r.t + 0.09); if (m) { used.add(m); lag.push(m.t - r.t); } }
    out.push(`${k} ${lag.length}/${real.length} false ${mine.length - used.size}` + (lag.length ? ` ${Math.round((lag.reduce((p, c) => p + c) / lag.length) * 1000)}ms` : ''));
  }
  console.log(name.padEnd(22), out.map((s) => s.padEnd(27)).join(''), 'notes', String(got.filter((x) => x.what === 'note').length).padEnd(4),
    Object.entries(sum).map(([k, v]) => k + ' ' + (v / frames).toFixed(2)).join('  '), drops ? 'drops ' + drops : '');
}
run('clean', {});
run('30 fps', { fps: 30 });
run('laptop mic (hp 180)', { hp: 180, noise: 0.002 });
run('far, noisy', { hp: 120, lp: 7000, gain: 0.03, noise: 0.002 });
run('echoing room', { echo: 0.45, noise: 0.001 });
run('compressed master', { squash: 4 });
run('all of it', { squash: 3, echo: 0.35, hp: 120, noise: 0.004, gain: 0.2 });
for (const s of ['kick', 'snare', 'hat', 'bass', 'lead']) run('only ' + s, { stems: [s], noise: 0.0005 });
run('hiss only', { stems: [], noise: 0.05 });
run('with a break', { secs: 40 });
fs.rmSync(dir, { recursive: true });
