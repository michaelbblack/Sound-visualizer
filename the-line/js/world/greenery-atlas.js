// One leaf atlas for all planting, composed at load from the CC0 leaf sheets.
// 4x4 cells, row 0 at v = 0. Mips are built by hand so that alpha-tested
// foliage keeps its coverage in the distance instead of thinning away.
import * as THREE from 'three';
import { rng } from '../core/rng.js';

export const CELL = { ficus: 0, round: 1, olive: 2, acacia: 3, blob: 4, magenta: 5, white: 6, vine: 7,
  frond: 8, grass: 9, reed: 10, amber: 11, cover: 12, bark: 13, umbrella: 14, glossy: 15 };

// leaf rectangles [x, y, w, h] in the 1024 px sheets, stalk at the bottom
const BROAD = [[18, 24, 130, 384], [168, 22, 176, 380], [370, 32, 124, 340], [530, 50, 138, 320], [712, 22, 124, 404], [18, 644, 168, 352], [222, 596, 144, 420], [434, 620, 142, 400]];
const SMALL = [[56, 76, 136, 140], [230, 76, 108, 96], [286, 140, 166, 106], [516, 50, 82, 152], [30, 212, 142, 186], [188, 240, 144, 160], [372, 236, 138, 152]];

export function makeAtlas(src, size) {
  const C = size / 4, atlas = document.createElement('canvas'); atlas.width = atlas.height = size;
  const g = atlas.getContext('2d', { willReadFrequently: true });
  const r = rng(9, 31);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // cut a leaf out and give it a few tones: deep, mid, sunlit
  const tones = (img, rects, tint) => rects.map(([x, y, w, h]) => [.5, .72, .92, 1.12].map(k => {
    const s = 160 / Math.max(w, h), c = canvas(Math.ceil(w * s), Math.ceil(h * s)), cg = c.getContext('2d');
    cg.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    const d = cg.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { p[i] = Math.min(255, p[i] * k * tint[0]); p[i + 1] = Math.min(255, p[i + 1] * k * tint[1]); p[i + 2] = Math.min(255, p[i + 2] * k * tint[2]); }
    cg.putImageData(d, 0, 0); return c;
  }));
  const broad = tones(src.broad, BROAD, [1.02, 1.16, .9]);
  const olive = tones(src.small, SMALL, [1.25, 1.34, 1.5]);
  const glossy = tones(src.broad, BROAD, [.72, .98, .82]);
  const amber = tones(src.broad, BROAD, [2.3, 1.45, .55]);
  const small = tones(src.small, SMALL, [1.0, 1.12, .9]);

  const inCell = (i, fn) => {
    const x = (i % 4) * C, y = Math.floor(i / 4) * C;
    g.save(); g.beginPath(); g.rect(x, y, C, C); g.clip(); g.translate(x, y); g.scale(C / 512, C / 512); fn(); g.restore();
  };
  const stamp = (img, x, y, len, ang) => { g.save(); g.translate(x, y); g.rotate(ang); const w = len * img.width / img.height; g.drawImage(img, -w / 2, -len / 2, w, len); g.restore(); };
  // a rounded spray of leaves: dark ones underneath, light ones towards the upper side
  const spray = (leaves, n, len, o = {}) => {
    const R = o.R ?? 232, sq = o.squash ?? 1;
    for (let i = 0; i < n; i++) {
      const f = i / n, a = r() * 6.283, d = Math.sqrt(r()) * (R - len * .45) * (1.08 - f * .12);
      const x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d * sq;
      const tone = Math.max(0, Math.min(3, Math.floor(f * 3.2 + (y < 230 ? .7 : y > 320 ? -.5 : 0) + r() * .8 - .2)));
      stamp(leaves[r.int(0, leaves.length - 1)][tone], x, y, len * r.range(.7, 1.15), a + 1.57 + r.range(-.9, .9));
    }
  };
  const twigs = n => { g.strokeStyle = '#4a3b2a'; g.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r(); g.lineWidth = r.range(3, 7); g.beginPath(); g.moveTo(256, 300); g.quadraticCurveTo(256 + Math.cos(a) * 90, 270 + Math.sin(a) * 60, 256 + Math.cos(a) * r.range(130, 210), 256 + Math.sin(a) * r.range(120, 200)); g.stroke(); } };

  inCell(CELL.ficus, () => { twigs(7); spray(broad, 150, 92); });
  inCell(CELL.round, () => { twigs(6); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, d = i < 2 ? 40 : 135; g.save(); g.translate(256 + Math.cos(a) * d + r.range(-25, 25), 256 + Math.sin(a) * d + r.range(-25, 25)); g.rotate(r() * 6.283); const s = r.range(190, 240); g.drawImage(src.shrub, -s / 2, -s / 2, s, s); g.restore(); } });
  inCell(CELL.olive, () => { twigs(9); spray(olive, 330, 46); });
  inCell(CELL.glossy, () => { twigs(6); spray(glossy, 170, 80); });
  inCell(CELL.amber, () => { twigs(6); spray(amber, 130, 84); });
  inCell(CELL.acacia, () => {          // fine pinnate leaves in flat sprays
    twigs(10);
    for (let i = 0; i < 190; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 200, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d * .8, t = r() * 6.283, L = r.range(28, 52);
      const k = .65 + .5 * r() + (y < 256 ? .15 : -.1);
      g.strokeStyle = `rgb(${90 * k},${112 * k},${56 * k})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t) * L, y + Math.sin(t) * L); g.stroke();
      g.fillStyle = `rgb(${104 * k},${134 * k},${62 * k})`;
      for (let j = 1; j < 8; j++) for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + Math.cos(t) * L * j / 8 - Math.sin(t) * s * 6, y + Math.sin(t) * L * j / 8 + Math.cos(t) * s * 6, 7, 2.6, t + s * 1.1, 0, 6.283); g.fill(); }
    }
  });
  const blooms = (n, rgb, size, R) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * R, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, k = r.range(.7, 1.15) * (y < 240 ? 1.1 : .9);
      g.fillStyle = `rgb(${Math.min(255, rgb[0] * k)},${Math.min(255, rgb[1] * k)},${Math.min(255, rgb[2] * k)})`;
      const t = r() * 6.283, s = size * r.range(.7, 1.3);
      for (let j = 0; j < 3; j++) { const u = t + j * 2.09; g.beginPath(); g.ellipse(x + Math.cos(u) * s * .55, y + Math.sin(u) * s * .55, s * .62, s * .42, u, 0, 6.283); g.fill(); }
    }
  };
  inCell(CELL.magenta, () => { spray(small, 110, 62); blooms(120, [196, 36, 122], 17, 195); });
  inCell(CELL.white, () => { spray(small, 190, 62); blooms(65, [222, 220, 200], 13, 190); });
  inCell(CELL.vine, () => { g.drawImage(src.vine, 0, 0, 290, 512); g.drawImage(src.vine, 222, -90, 290, 512); });
  inCell(CELL.frond, () => { g.drawImage(src.frond, 0, 128, 512, 256); });
  const blades = (n, len, spread, w, rgb, heads) => {
    for (let i = 0; i < n; i++) {
      const x = 256 + r.range(-spread, spread) * .45, tip = x + r.range(-spread, spread), h = r.range(.5, 1) * len, k = r.range(.6, 1.2);
      g.strokeStyle = `rgb(${rgb[0] * k},${rgb[1] * k},${rgb[2] * k})`;
      for (let s = 0; s < 3; s++) { g.lineWidth = w * (1 - s * .33); g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + (tip - x) * .25, 512 - h * .8, x + (tip - x) * (1 - s * .12), 512 - h * (1 - s * .07)); g.stroke(); }
      if (heads && r.chance(.22)) { g.fillStyle = `rgb(${150 * k},${112 * k},${70 * k})`; g.beginPath(); g.ellipse(x + (tip - x) * .72, 512 - h * .92, 8, 26, (tip - x) * .003, 0, 6.283); g.fill(); }
    }
  };
  inCell(CELL.grass, () => blades(150, 450, 230, 8, [118, 142, 62]));
  inCell(CELL.reed, () => blades(70, 505, 150, 11, [128, 146, 74], true));
  inCell(CELL.cover, () => {
    for (let i = 0; i < 620; i++) {
      const a = r() * 6.283, d = Math.pow(r(), .45) * (215 + 25 * Math.sin(a * 5) + 12 * Math.sin(a * 11));
      const set = r.chance(.6) ? small : broad;
      stamp(set[r.int(0, set.length - 1)][r.int(1, 3)], 256 + Math.cos(a) * d, 256 + Math.sin(a) * d, r.range(34, 62), r() * 6.283);
    }
  });
  inCell(CELL.bark, () => {            // fine vertical furrows, low contrast
    g.fillStyle = '#726451'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      const k = r.range(.66, 1.3), x = r() * 512, y = r() * 512, len = r.range(20, 110);
      g.strokeStyle = `rgba(${112 * k},${99 * k},${80 * k},.75)`; g.lineWidth = r.range(1.5, 6);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r.range(-9, 9), y + len / 2, x + r.range(-6, 6), y + len); g.stroke();
    }
  });
  // whole crowns, seen from far off, assembled from the sprays above
  const crown = (sx, sy) => {
    const pick = [CELL.ficus, CELL.ficus, CELL.round, CELL.glossy];
    for (let i = 0; i < 130; i++) {
      const f = i / 130, a = r() * 6.283, d = Math.sqrt(r()) * 188 * (1.05 - .1 * f), x = 256 + Math.cos(a) * d * sx, y = 256 + Math.sin(a) * d * sy;
      const c = pick[r.int(0, 3)], s = r.range(92, 128);
      g.save(); g.translate(x, y); g.rotate(r() * 6.283);
      g.drawImage(atlas, (c % 4) * C, Math.floor(c / 4) * C, C, C, -s / 2, -s / 2, s, s); g.restore();
    }
    // darken the underside
    g.globalCompositeOperation = 'source-atop';
    const gr = g.createLinearGradient(0, 80, 0, 450); gr.addColorStop(0, 'rgba(210,235,120,0.10)'); gr.addColorStop(.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,10,5,0.5)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512); g.globalCompositeOperation = 'source-over';
  };
  inCell(CELL.blob, () => crown(1, 1));
  inCell(CELL.umbrella, () => crown(1.08, .62));

  return texture(g, size, C);
}

/** DataTexture with colour bled into the gaps and coverage-preserving mips. */
function texture(g, size, C) {
  const base = g.getImageData(0, 0, size, size).data, data = new Uint8Array(base.buffer.slice(0));
  const cov = [];
  for (let cell = 0; cell < 16; cell++) {
    const ox = (cell % 4) * C, oy = Math.floor(cell / 4) * C;
    let n = 0, s0 = 0, s1 = 0, s2 = 0, m = 0;
    for (let y = oy; y < oy + C; y++) for (let x = ox; x < ox + C; x++) { const i = (y * size + x) * 4; if (data[i + 3] > 127) n++; if (data[i + 3] > 200) { s0 += data[i]; s1 += data[i + 1]; s2 += data[i + 2]; m++; } }
    cov[cell] = n / (C * C);
    if (m) for (let y = oy; y < oy + C; y++) for (let x = ox; x < ox + C; x++) { const i = (y * size + x) * 4, a = data[i + 3] / 255; if (a < .8) { const k = a / .8; data[i] = data[i] * k + s0 / m * (1 - k); data[i + 1] = data[i + 1] * k + s1 / m * (1 - k); data[i + 2] = data[i + 2] * k + s2 / m * (1 - k); } }
  }
  const mips = [{ data, width: size, height: size }];
  for (let prev = data, w = size >> 1; w >= 1; w >>= 1) {
    const next = new Uint8Array(w * w * 4), pw = w * 2;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, a = (y * 2 * pw + x * 2) * 4, b = a + 4, c = a + pw * 4, d = c + 4;
      for (let k = 0; k < 4; k++) next[o + k] = (prev[a + k] + prev[b + k] + prev[c + k] + prev[d + k] + 2) >> 2;
    }
    prev = next;
    const out = next.slice(), c = w / 4;
    if (c >= 4) for (let cell = 0; cell < 16; cell++) {
      const ox = (cell % 4) * c, oy = Math.floor(cell / 4) * c, hist = new Uint32Array(256);
      for (let y = oy; y < oy + c; y++) for (let x = ox; x < ox + c; x++) hist[next[(y * w + x) * 4 + 3]]++;
      // the alpha value that the wanted fraction of texels exceeds becomes the cutoff
      let want = cov[cell] * c * c, t = 255; for (let acc = 0; t > 8; t--) { acc += hist[t]; if (acc >= want) break; }
      const k = 118 / t;
      if (k > 1) for (let y = oy; y < oy + c; y++) for (let x = ox; x < ox + c; x++) { const i = (y * w + x) * 4 + 3; out[i] = Math.min(255, next[i] * k); }
    }
    mips.push({ data: out, width: w, height: w });
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.mipmaps = mips; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
