// Cinderdeep — pixel-art escape crest, built from a story's crest spec. Pure and DOM-free.
// Returns bitmap layers (rows of palette keys, '.' = empty) so the UI can fly the pieces in separately.
import { weaponRows, ICONS } from './ui/sprites.js';

export const CREST_W = 48;
export const CREST_H = 64;
const CX = 23.5, CY = 33;

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const blank = () => Array.from({ length: CREST_H }, () => Array(CREST_W).fill('.'));
const toRows = (g) => g.map((r) => r.join(''));

function put(g, rows, ox, oy) {
  rows.forEach((line, y) => [...line].forEach((c, x) => {
    const gx = ox + x, gy = oy + y;
    if (c !== '.' && gy >= 0 && gy < CREST_H && gx >= 0 && gx < CREST_W) g[gy][gx] = c;
  }));
}

function outline(rows, ch = 'k') {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const g = Array.from({ length: h + 2 }, () => Array(w + 2).fill('.'));
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') g[y + 1][x + 1] = c; }));
  const out = g.map((r) => r.slice());
  for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) {
    if (g[y][x] !== '.') continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (g[y + dy]?.[x + dx] && g[y + dy][x + dx] !== '.') out[y][x] = ch;
    }
  }
  return out.map((r) => r.join(''));
}

/* ------------------------------------------------------------- silhouettes */
const SHAPES = {
  heater(x, y) {
    if (y < 12 || y > 54) return false;
    const dx = Math.abs(x - CX);
    if (y < 31) return dx <= 19.6;
    const t = (y - 31) / 23.5;
    return dx <= 19.6 * Math.pow(Math.max(0, 1 - t * t), 0.75);
  },
  buckler(x, y) {
    const dx = x - CX, dy = y - 33;
    return dx * dx + dy * dy <= 20.6 * 20.6;
  },
  tower(x, y) {
    const dx = Math.abs(x - CX);
    if (dx > 18.6 || y > 53) return false;
    if (y < 12) return false;
    if (y < 15) return Math.floor((x - 5) / 5) % 2 === 0; // crenellations
    if (y > 49) { const r = 4, ex = dx - (18.6 - r), ey = y - 49; if (ex > 0 && ex * ex + ey * ey > r * r) return false; }
    return true;
  },
  pennant(x, y) {
    const dx = Math.abs(x - CX);
    if (y < 12 || y > 56 || dx > 18) return false;
    if (y < 44) return true;
    return dx >= (y - 44) * 1.45 + 0.4; // swallowtail
  },
  kite(x, y) {
    const dx = Math.abs(x - CX);
    if (y < 12 || y > 56) return false;
    if (y < 23) { const k = (23 - y) / 11.5; return dx <= 19 * Math.sqrt(Math.max(0, 1 - k * k)) + 0.3; }
    return dx <= 19 * (1 - (y - 23) / 33.5);
  },
};

function fieldKey(pattern, x, y) {
  switch (pattern) {
    case 'pale': return x < CX ? 'x' : 'z';
    case 'fess': return y < 27 ? 'x' : 'z';
    case 'bend': return (x - CX) - (y - CY) > 0 ? 'x' : 'z';
    case 'chevron': return y > 40 - Math.abs(x - CX) * 0.9 ? 'z' : 'x';
    case 'quarterly': return (x < CX) === (y < CY) ? 'x' : 'z';
    default: return 'x';
  }
}

const FIST = [
  '..WWW.WWW.WW..',
  '.WWWWWWWWWWWW.',
  '.WgWWgWWgWWgW.',
  '.WWWWWWWWWWWWW',
  '.WWWWWWWWWWgWW',
  'WWggggggggWWWW',
  'WWWWWWWWWWWWWg',
  'WWWWWWWWWWWWg.',
  '.WWWWWWWWWWWg.',
  '..WWWWWWWWWg..',
  '...gWWWWWWg...',
  '....WWWWWW....',
  '....gggggg....',
];
const PIP = ['..y..', '.ywy.', 'yyyyy', '.yYy.', '..Y..'];
const DRIP = ['..m..', '.mmm.', 'mmmmm', 'mwmtm', '.mtm.'];

export function crestLayers(spec) {
  const s = spec || {};
  const R = rng((s.salt || 7) ^ 0x9e3779b9);
  const inside = SHAPES[s.shape] || SHAPES.heater;
  const ins = [];
  for (let y = 0; y < CREST_H; y++) { ins.push([]); for (let x = 0; x < CREST_W; x++) ins[y].push(inside(x + 0.5, y + 0.5)); }
  const isIn = (x, y) => y >= 0 && y < CREST_H && x >= 0 && x < CREST_W && ins[y][x];
  // distance (chebyshev, capped) from the edge of the silhouette
  const dist = (x, y) => {
    for (let d = 1; d <= 3; d++) {
      for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === d && !isIn(x + dx, y + dy)) return d;
      }
    }
    return 4;
  };
  const shield = blank();
  const ring1 = [];
  let top = CREST_H, bottom = 0;
  for (let y = 0; y < CREST_H; y++) for (let x = 0; x < CREST_W; x++) {
    if (ins[y][x]) {
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      const d = dist(x, y);
      if (d === 1) { shield[y][x] = s.gilt ? 'y' : 'g'; ring1.push([x, y]); }
      else if (d === 2) shield[y][x] = s.gilt ? 'Y' : 'S';
      else if (d === 3) shield[y][x] = 'k';
      else shield[y][x] = fieldKey(s.pattern, x + 0.5, y + 0.5);
    } else {
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (isIn(x + dx, y + dy)) { near = true; break; }
      if (near) shield[y][x] = 'k';
    }
  }
  // field highlight: a soft top-left glint
  for (let y = top + 4; y < top + 7; y++) for (let x = 0; x < CREST_W; x++) {
    if (shield[y]?.[x] && shield[y][x] === 'x' && x < CX - 6 && (x + y) % 3 === 0) shield[y][x] = 'v';
  }
  // notches: one bite out of the rim per room fled
  const n = Math.max(0, Math.min(6, s.notches || 0));
  if (n && ring1.length) {
    const rim = ring1.filter(([, y]) => y < bottom - 6).sort((a, b) => Math.atan2(a[1] - CY, a[0] - CX) - Math.atan2(b[1] - CY, b[0] - CX));
    const off = R();
    for (let i = 0; i < n; i++) {
      const [nx, ny] = rim[Math.floor(((i + off) / n) * rim.length) % rim.length];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = nx + dx, y = ny + dy;
        if (!shield[y] || shield[y][x] === undefined) continue;
        const v = shield[y][x];
        if (v === 'k' && !isIn(x, y)) shield[y][x] = '.';
        else if (v === 'g' || v === 'y') shield[y][x] = '.';
        else if (v === 'S' || v === 'Y') shield[y][x] = 'k';
      }
    }
  }
  // scars: jagged cracks walking in from the rim
  const scars = blank();
  const sc = Math.max(0, Math.min(3, s.scars || 0));
  const inner = [];
  for (let y = 0; y < CREST_H; y++) for (let x = 0; x < CREST_W; x++) if (ins[y][x] && dist(x, y) === 3) inner.push([x, y]);
  for (let i = 0; i < sc && inner.length; i++) {
    let [x, y] = inner[Math.floor(((i + 0.35 + R() * 0.3) / sc) * inner.length) % inner.length];
    const len = 9 + Math.floor(R() * 6);
    for (let k = 0; k < len; k++) {
      if (!isIn(x, y) || dist(x, y) < 3) { if (k > 0) break; }
      scars[y][x] = 'k';
      if (isIn(x + 1, y) && dist(x + 1, y) >= 4 && scars[y][x + 1] === '.') scars[y][x + 1] = 'R';
      const tx = Math.sign(CX - x), ty = Math.sign(CY - y);
      if (R() < 0.55) x += tx || (R() < 0.5 ? 1 : -1); else x += R() < 0.5 ? 1 : -1;
      if (R() < 0.7) y += ty || 1;
    }
  }
  // charge: the weapon carried out, or a fist
  const charge = blank();
  const pipsY = top + (s.shape === 'tower' ? 5 : s.shape === 'buckler' ? 6 : 4);
  const pipN = Math.min(4, (s.pips || []).length);
  const chargeTop = pipN ? pipsY + 7 : top + 6;
  let crows = s.charge?.kind === 'weapon' ? weaponRows(s.charge.rank) : null;
  if (!crows) crows = outline(FIST);
  const cw = crows[0].length, ch = crows.length;
  const room = (s.shape === 'kite' ? 40 : s.shape === 'pennant' ? 44 : 50) - chargeTop;
  const cy = Math.round(chargeTop + Math.max(0, (room - ch) / 2));
  put(charge, crows, Math.round(CX - cw / 2 + 0.5), cy);
  // pips: elites slain bare-handed
  const pips = blank();
  const pip = outline(PIP);
  for (let i = 0; i < pipN; i++) put(pips, pip, Math.round(CX - (pipN * 7 - 1) / 2 + i * 7), pipsY);
  // flames: peak nerve
  const flames = blank();
  const fl = Math.max(0, Math.min(4, s.flames || 0));
  const flame = outline(ICONS.flame);
  for (let i = 0; i < fl; i++) {
    const fx = Math.round(CX - (fl * 10) / 2 + i * 10 + 0.5);
    const lift = fl > 2 && (i === 0 || i === fl - 1) ? 1 : 0;
    put(flames, flame, fx, Math.max(0, top - 11 + lift));
  }
  // drips: potions wasted
  const drips = blank();
  const dn = Math.max(0, Math.min(4, s.drips || 0));
  const drip = outline(DRIP);
  for (let i = 0; i < dn; i++) put(drips, drip, Math.round(CX - (dn * 8) / 2 + i * 8 + 0.5), Math.min(CREST_H - 7, bottom + 1 + (i % 2)));

  const layers = [
    { name: 'flames', rows: toRows(flames) },
    { name: 'shield', rows: toRows(shield) },
    { name: 'scars', rows: toRows(scars) },
    { name: 'charge', rows: toRows(charge) },
    { name: 'pips', rows: toRows(pips) },
    { name: 'drips', rows: toRows(drips) },
  ].filter((l) => l.rows.some((r) => /[^.]/.test(r)));
  return {
    w: CREST_W, h: CREST_H, layers,
    colors: { x: s.field?.c1 || '#e2334d', z: s.field?.c2 || '#4a1f6b', v: lighten(s.field?.c1 || '#e2334d', 0.3) },
  };
}

function lighten(hex, k) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0');
  return '#' + ch(n >> 16) + ch((n >> 8) & 255) + ch(n & 255);
}

// All layers flattened into one bitmap.
export function crestRows(spec) {
  const { layers, colors } = crestLayers(spec);
  const g = blank();
  for (const l of layers) put(g, l.rows, 0, 0);
  return { rows: toRows(g), colors };
}
