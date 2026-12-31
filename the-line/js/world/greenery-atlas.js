// The leaf atlas (4x4 cells, row 0 at v = 0) and the ivy tile, both composed at load
// from the CC0 leaf sheets. Leaves are drawn at true size: a cell stands for a card of
// 1.2 to 1.6 m and carries hundreds of 5-9 cm leaves on twigs, with gaps between them.
// Mips are built by hand so that alpha-tested foliage keeps its coverage in the
// distance instead of thinning away.
import * as THREE from 'three';
import { rng } from '../core/rng.js';

export const CELL = { ficus: 0, round: 1, olive: 2, acacia: 3, blob: 4, magenta: 5, white: 6, vine: 7,
  frond: 8, grass: 9, reed: 10, amber: 11, cover: 12, bark: 13, umbrella: 14, glossy: 15 };

// leaf rectangles [x, y, w, h] in the 1024 px sheets, stalk at the bottom
const BROAD = [[18, 24, 130, 384], [168, 22, 176, 380], [370, 32, 124, 340], [530, 50, 138, 320], [712, 22, 124, 404], [18, 644, 168, 352], [222, 596, 144, 420], [434, 620, 142, 400]];
const SMALL = [[56, 76, 136, 140], [230, 76, 108, 96], [286, 140, 166, 106], [516, 50, 82, 152], [30, 212, 142, 186], [188, 240, 144, 160], [372, 236, 138, 152]];
// four tones per foliage kind, sRGB: deep shade, inner, outer, sunlit tip
const PALETTE = {
  leaf: [[28, 37, 23], [58, 75, 42], [96, 116, 59], [138, 152, 78]],
  dark: [[22, 33, 24], [44, 63, 42], [72, 94, 58], [106, 124, 74]],
  olive: [[36, 42, 32], [66, 76, 54], [100, 110, 78], [132, 138, 98]],
  autumn: [[66, 30, 16], [126, 54, 26], [176, 88, 36], [206, 136, 60]],
};
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Cut leaves out of a sheet and repaint them in the palette's tones, keeping veins and blotches. */
function leaves(img, rects, tones, keep = .3) {
  return rects.map(([x, y, w, h]) => tones.map(rgb => {
    const s = 72 / Math.max(w, h), c = canvas(Math.ceil(w * s), Math.ceil(h * s)), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let m = [0, 0, 0], n = 1;
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { for (let k = 0; k < 3; k++) m[k] += p[i + k]; n++; }
    m = m.map(q => q / n); const L = m[0] * .3 + m[1] * .6 + m[2] * .1;
    for (let i = 0; i < p.length; i += 4) {
      const l = (p[i] * .3 + p[i + 1] * .6 + p[i + 2] * .1) / L;
      for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, rgb[k] * (l * (1 - keep) + p[i + k] / Math.max(m[k], 8) * keep));
    }
    g.putImageData(d, 0, 0); return c;
  }));
}

export function makeAtlas(src, size) {
  const C = size / 4, atlas = canvas(size, size), g = atlas.getContext('2d', { willReadFrequently: true }), r = rng(9, 31);
  const broad = leaves(src.broad, BROAD, PALETTE.leaf), dark = leaves(src.broad, BROAD, PALETTE.dark), small = leaves(src.small, SMALL, PALETTE.leaf);
  const olive = leaves(src.small, SMALL, PALETTE.olive), autumn = leaves(src.broad, BROAD, PALETTE.autumn);

  const inCell = (i, fn) => {
    const x = (i % 4) * C, y = Math.floor(i / 4) * C;
    g.save(); g.beginPath(); g.rect(x, y, C, C); g.clip(); g.translate(x, y); g.scale(C / 512, C / 512); fn(); g.restore();
  };
  const stamp = (img, x, y, len, ang, wide = 1) => { g.save(); g.translate(x, y); g.rotate(ang); const w = len * img.width / img.height * wide; g.drawImage(img, -w / 2, -len, w, len); g.restore(); };
  const line = (x0, y0, x1, y1, w, c = '#3b3126') => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };

  /**
   * A spray: twigs fan out from the middle, twiglets leave them, leaves sit along the twiglets.
   * Back layers are drawn first and darker. About 45% of the cell stays empty.
   */
  function spray(set, o = {}) {
    const len = o.len ?? 27, twigs = o.twigs ?? 15, pitch = o.pitch ?? 10; g.lineCap = 'round';
    for (let t = 0; t < twigs; t++) {
      const f = t / twigs, a = t * 2.39996 + r.range(-.3, .3), R = r.range(120, 226) * (o.R ?? 1), bend = r.range(-.5, .5);
      let x = 256 + r.range(-18, 18), y = 262 + r.range(-18, 18), px, py; const steps = Math.round(R / 30);
      for (let s = 1; s <= steps; s++) {
        const d = a + bend * s / steps; px = x; py = y; x += Math.cos(d) * R / steps; y += Math.sin(d) * R / steps;
        line(px, py, x, y, 3.4 * (1 - s / steps) + 1.2);
        for (const side of [-1, 1]) {
          if (r.chance(.16)) continue;
          const L = r.range(34, 78) * (1.05 - .4 * s / steps), q = d + side * r.range(.5, 1.15), tx = Math.cos(q), ty = Math.sin(q); line(x, y, x + tx * L, y + ty * L, 1.3);
          for (let u = 8; u < L + 8; u += pitch) {
            const lx = x + tx * u, ly = y + ty * u, light = f * 2.1 + (1 - ly / 512) * 1.3 + r.range(-.5, .6);
            const tone = Math.max(0, Math.min(3, Math.floor(light))), sg = (u / pitch | 0) % 2 ? 1 : -1;
            stamp(set[r.int(0, set.length - 1)][tone], lx, ly, len * r.range(.7, 1.2), q + 1.571 + sg * r.range(.35, 1.1), r.range(.6, 1.05));
          }
        }
      }
    }
  }
  inCell(CELL.ficus, () => spray(broad, { len: 31, twigs: 17 }));
  inCell(CELL.round, () => spray(small, { len: 21, twigs: 18, pitch: 8 }));
  inCell(CELL.olive, () => spray(olive, { len: 19, twigs: 17, pitch: 7.5 }));
  inCell(CELL.glossy, () => spray(dark, { len: 29, twigs: 19, pitch: 9 }));
  inCell(CELL.amber, () => spray(autumn, { len: 27, twigs: 17 }));
  inCell(CELL.umbrella, () => spray(broad, { len: 20, twigs: 24, pitch: 6.5 }));
  inCell(CELL.acacia, () => {          // fine pinnate leaves in flat sprays
    for (let i = 0; i < 9; i++) { const a = i * .7 + r(); line(256, 262, 256 + Math.cos(a) * 190, 262 + Math.sin(a) * 160, 2.6); }
    for (let i = 0; i < 250; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 210, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d * .85, t = r() * 6.283, L = r.range(24, 44);
      const k = .5 + .5 * i / 250 + r.range(-.12, .16) + (y < 256 ? .08 : -.08);
      line(x, y, x + Math.cos(t) * L, y + Math.sin(t) * L, 1.6, `rgb(${84 * k},${92 * k},${58 * k})`);
      g.fillStyle = `rgb(${102 * k},${116 * k},${66 * k})`;
      for (let j = 1; j < 9; j++) for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + Math.cos(t) * L * j / 9 - Math.sin(t) * s * 5, y + Math.sin(t) * L * j / 9 + Math.cos(t) * s * 5, 5.5, 1.9, t + s * 1.1, 0, 6.283); g.fill(); }
    }
  });
  const blooms = (n, rgb, size, R) => {
    for (let i = 0; i < n; i++) {
      const c = i % 26 ? null : [r() * 6.283, Math.sqrt(r()) * R]; if (c) blooms.c = c;
      const [ca, cd] = blooms.c, x = 256 + Math.cos(ca) * cd + r.range(-1, 1) * 40 * r(), y = 256 + Math.sin(ca) * cd + r.range(-1, 1) * 40 * r(), k = r.range(.55, 1.15);
      g.fillStyle = `rgb(${Math.min(255, rgb[0] * k)},${Math.min(255, rgb[1] * k)},${Math.min(255, rgb[2] * k)})`;
      const t = r() * 6.283, s = size * r.range(.7, 1.3);
      for (let j = 0; j < 3; j++) { const u = t + j * 2.09; g.beginPath(); g.ellipse(x + Math.cos(u) * s * .55, y + Math.sin(u) * s * .55, s * .62, s * .42, u, 0, 6.283); g.fill(); }
    }
  };
  inCell(CELL.magenta, () => { spray(small, { len: 22, twigs: 14 }); blooms(620, [186, 44, 104], 8, 190); });
  inCell(CELL.white, () => { spray(small, { len: 22, twigs: 16 }); blooms(260, [214, 212, 196], 7, 190); });
  // trailing strands of very different lengths, leaves 4-8 cm, sky between them
  inCell(CELL.vine, () => {
    for (let i = 0; i < 26; i++) {
      let x = 20 + (i * 5 % 26) / 25 * 472 + r.range(-8, 8), y = 0; const L = 512 * Math.pow(r.range(.35, 1), 1.25), f = i / 26, sw = r() * 6;
      while (y < L) {
        const nx = x + Math.sin(y * .02 + sw) * 1.6, ny = y + 8; line(x, y, nx, ny, 1.5); x = nx; y = ny;
        const w = 1 - .55 * y / L; for (const s of [-1, 1]) { if (r.chance(.25)) continue; const tone = Math.max(0, Math.min(3, Math.floor(f * 2.4 + r.range(-.4, .9)))); stamp(small[r.int(0, 6)][tone], x + s * r.range(0, 7) * w, y, r.range(15, 25) * (.6 + .4 * w), Math.PI + s * r.range(.25, 1.1)); }
      }
    }
  });
  inCell(CELL.frond, () => { g.filter = 'saturate(.6)'; g.drawImage(src.frond, 0, 128, 512, 256); g.filter = 'none'; });
  const blades = (n, len, spread, w, rgb, heads) => {
    for (let i = 0; i < n; i++) {
      const x = 256 + r.range(-spread, spread) * .6, tip = x + r.range(-spread, spread), h = r.range(.4, 1) * len, k = (.45 + .65 * i / n) * r.range(.8, 1.15);
      for (let s = 0; s < 3; s++) { const q = k * (.6 + .25 * s); g.strokeStyle = `rgb(${rgb[0] * q},${rgb[1] * q},${rgb[2] * q})`; g.lineWidth = w * (1 - s * .3); g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + (tip - x) * .25, 512 - h * .8, x + (tip - x) * (1 - s * .12), 512 - h * (1 - s * .07)); g.stroke(); }
      if (heads && r.chance(.22)) { g.fillStyle = `rgb(${140 * k},${112 * k},${78 * k})`; g.beginPath(); g.ellipse(x + (tip - x) * .72, 512 - h * .92, 6, 22, (tip - x) * .003, 0, 6.283); g.fill(); }
    }
  };
  inCell(CELL.grass, () => blades(230, 440, 230, 5, [122, 132, 72]));
  inCell(CELL.reed, () => blades(90, 505, 150, 8, [126, 136, 82], true));
  // low sprays growing up from the bottom edge
  inCell(CELL.cover, () => {
    for (let i = 0; i < 46; i++) {
      const f = i / 46, x0 = r.range(40, 472), h = r.range(150, 440) * (1.1 - .4 * f), lean = r.range(-.35, .35); let x = x0, y = 512;
      for (let u = 0; u < h; u += 13) {
        const nx = x + Math.sin(lean * (1 + u / h)) * 13, ny = y - 12; line(x, y, nx, ny, 2); x = nx; y = ny;
        for (const s of [-1, 1]) if (!r.chance(.2)) stamp(small[r.int(0, 6)][Math.max(0, Math.min(3, Math.floor(f * 1.8 + u / h * 1.5 + r.range(-.4, .5))))], x, y, r.range(26, 44) * (1.1 - .5 * u / h), lean + s * r.range(.7, 1.5));
      }
    }
  });
  inCell(CELL.bark, () => {            // fine vertical furrows, low contrast
    g.fillStyle = '#4c4740'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      const k = r.range(.6, 1.35), x = r() * 512, y = r() * 512, len = r.range(20, 110);
      g.strokeStyle = `rgba(${82 * k},${77 * k},${69 * k},.75)`; g.lineWidth = r.range(1.5, 5);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r.range(-9, 9), y + len / 2, x + r.range(-6, 6), y + len); g.stroke();
    }
  });
  // a whole crown, seen from far off, in clumps with dark gaps
  inCell(CELL.blob, () => {
    const pick = [CELL.ficus, CELL.round, CELL.glossy];
    for (let l = 0; l < 26; l++) {
      const a = l * 2.4, d = Math.sqrt((l + .5) / 26) * 172, lx = 256 + Math.cos(a) * d, ly = 256 + Math.sin(a) * d;
      for (let i = 0; i < 9; i++) {
        const c = pick[r.int(0, 2)], s = r.range(58, 92), k = i / 9; g.save(); g.translate(lx + r.range(-26, 26), ly + r.range(-24, 24) - 6 + k * -8); g.rotate(r() * 6.283);
        g.filter = `brightness(${(.45 + .75 * k) * (1.15 - .5 * ly / 512)})`; g.drawImage(atlas, (c % 4) * C, Math.floor(c / 4) * C, C, C, -s / 2, -s / 2, s, s); g.restore();
      }
    }
    g.filter = 'none';
  });
  return coverageTexture(g.getImageData(0, 0, size, size).data, size, 4);
}

/**
 * Ivy, tileable, standing for 4 x 4 m. rgb: leaves in overlapping layers, clumped;
 * a: how proud each leaf stands (0 deep .. 1 top), which lets the shader thin a mat leaf by leaf.
 */
export function makeIvy(src, size) {
  const c = canvas(size, size), h = canvas(size, size), g = c.getContext('2d', { willReadFrequently: true }), k = h.getContext('2d', { willReadFrequently: true }), r = rng(41, 7);
  const tones = [[18, 25, 17], [36, 49, 30], [60, 78, 45], [84, 104, 59], [112, 128, 73], [142, 152, 92]];
  const set = leaves(src.small, SMALL.slice(0, 7), tones, .25);
  const levels = 12, masks = set.map(l => Array.from({ length: levels }, (_, i) => { const m = canvas(l[0].width, l[0].height), q = m.getContext('2d'); q.drawImage(l[0], 0, 0); q.globalCompositeOperation = 'source-in'; const v = Math.round(20 + 235 * (i + 1) / levels); q.fillStyle = `rgb(${v},${v},${v})`; q.fillRect(0, 0, m.width, m.height); return m; }));
  g.fillStyle = '#0e130c'; g.fillRect(0, 0, size, size); k.fillStyle = '#000'; k.fillRect(0, 0, size, size);
  const S = size / 1024, clumps = Array.from({ length: 70 }, () => [r() * size, r() * size, r.range(50, 120) * S, r.range(.4, 1)]);
  const wrap = d => d - size * Math.round(d / size), N = 12500;
  for (let i = 0; i < N; i++) {
    const f = i / N, x = r() * size, y = r() * size; let lump = 0;
    for (const [cx, cy, R, w] of clumps) { const d = Math.hypot(wrap(x - cx), wrap(y - cy) * .8) / R; if (d < 1) lump = Math.max(lump, (1 - d * d) * w); }
    if (f > .4 && lump < (f - .4) * 1.1) continue;                 // upper layers only on the clumps, hollows stay dark
    const up = f * .55 + lump * .45, len = r.range(15, 26) * S * (.85 + .3 * f), a = Math.PI + r.range(-1.1, 1.1), leaf = r.int(0, 6);
    const tone = Math.max(0, Math.min(5, Math.floor(up * 5.6 + r.range(-.8, .9)))), lv = Math.max(0, Math.min(levels - 1, Math.floor(up * levels + r.range(-.8, .8))));
    for (const ox of x < 30 ? [0, size] : x > size - 30 ? [0, -size] : [0]) for (const oy of y < 30 ? [0, size] : y > size - 30 ? [0, -size] : [0])
      for (const [q, im] of [[g, set[leaf][tone]], [k, masks[leaf][lv]]]) { const w = len * im.width / im.height; q.save(); q.translate(x + ox, y + oy); q.rotate(a); q.drawImage(im, -w / 2, -len / 2, w, len); q.restore(); }
  }
  const p = g.getImageData(0, 0, size, size), a = k.getImageData(0, 0, size, size).data;
  for (let i = 0; i < a.length; i += 4) p.data[i + 3] = a[i];
  const t = new THREE.DataTexture(new Uint8Array(p.data.buffer), size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** RGBA texture of grid x grid cells: colour bled into the gaps, and mips that keep each cell's coverage. */
export function coverageTexture(base, size, grid, srgb = true) {
  const C = size / grid, cells = grid * grid, data = new Uint8Array(base.buffer.slice(base.byteOffset, base.byteOffset + base.byteLength)), cov = [];
  for (let cell = 0; cell < cells; cell++) {
    const ox = (cell % grid) * C, oy = Math.floor(cell / grid) * C; let n = 0, s0 = 0, s1 = 0, s2 = 0, m = 0;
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
    const out = next.slice(), c = w / grid;
    if (c >= 4) for (let cell = 0; cell < cells; cell++) {
      const ox = (cell % grid) * c, oy = Math.floor(cell / grid) * c, hist = new Uint32Array(256);
      for (let y = oy; y < oy + c; y++) for (let x = ox; x < ox + c; x++) hist[next[(y * w + x) * 4 + 3]]++;
      // the alpha value that the wanted fraction of texels exceeds becomes the cutoff
      let want = cov[cell] * c * c, t = 255; for (let acc = 0; t > 8; t--) { acc += hist[t]; if (acc >= want) break; }
      const k = 118 / t;
      if (k > 1) for (let y = oy; y < oy + c; y++) for (let x = ox; x < ox + c; x++) { const i = (y * w + x) * 4 + 3; out[i] = Math.min(255, next[i] * k); }
    }
    mips.push({ data: out, width: w, height: w });
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.mipmaps = mips; t.generateMipmaps = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
