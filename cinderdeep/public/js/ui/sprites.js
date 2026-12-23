// Pixel-art sprites, drawn in code from small bitmaps and rendered to crisp SVG.
// Bitmap legend: '.' = transparent, any other char = palette key.

export const PAL = {
  k: '#140b1f', // ink outline
  w: '#fffaf0', // highlight white
  W: '#f3e9d2', // bone
  g: '#cfc6db', // pale ash
  G: '#bfeef0', // glass
  A: '#e8fbff', // glass air
  r: '#e2334d', // blood
  R: '#9c1834', // dark blood
  P: '#ff9aae', // pink highlight
  o: '#ff7a2f', // ember
  f: '#ffb23f', // flame
  y: '#ffd34a', // gold
  Y: '#c98a12', // dark gold
  s: '#dfe6f2', // steel light
  S: '#7d88a3', // steel dark
  n: '#8a5530', // wood
  N: '#55301a', // dark wood
  m: '#6ff0c8', // mint
  t: '#1fb5a8', // teal
};

// Monster body tints by suit (b = body, d = dark, l = light)
export const SUIT_TINT = {
  C: { b: '#2fae8f', d: '#17614f', l: '#8af0c4' }, // clubs: moss / teal
  S: { b: '#8b55c9', d: '#4a1f6b', l: '#c7a2f2' }, // spades: violet / plum
};

/* ---------------------------------------------------------------- helpers */

function norm(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(w, '.'));
}

// Add a 1px ink outline around every filled pixel (8-neighbour), growing the canvas by 1 on each side.
function outline(rows, ch = 'k') {
  rows = norm(rows);
  const h = rows.length, w = rows[0].length;
  const out = [];
  for (let y = -1; y <= h; y++) {
    let line = '';
    for (let x = -1; x <= w; x++) {
      const c = rows[y]?.[x];
      if (c && c !== '.') { line += c; continue; }
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const n = rows[y + dy]?.[x + dx];
          if (n && n !== '.' && n !== ch) { near = true; break; }
        }
      line += near ? ch : '.';
    }
    out.push(line);
  }
  return out;
}

function grid(w, h) {
  return Array.from({ length: h }, () => Array(w).fill('.'));
}
const toRows = (g) => g.map((r) => r.join(''));

/* ------------------------------------------------------------- monsters */
// Drawn with outlines already in place.

const MONSTERS = {
  2: [ // Gnawling — rat
    '..........kk..',
    '.........kllk.',
    '....kkkkkbbbk.',
    '...kbbbbbbbrbk',
    '..kbbbbbbbbbbk',
    '.kdbbbbbbbbkk.',
    'k.kddddddddk..',
    'k..kWk..kWk...',
    '.kk.k....k....',
  ],
  3: [ // Soot Bat
    'k..............k',
    'kk....k..k....kk',
    'kbk...kkkk...kbk',
    'kbbk.kbbbbk.kbbk',
    'kbbbkbrbbrbkbbbk',
    '.kbbbbbbbbbbbbk.',
    '..kdbkbWWbkbdk..',
    '...kk.kbbk.kk...',
    '.......kk.......',
  ],
  4: [ // Ash Crawler — spider
    '....k......k....',
    '...k..kkkk..k...',
    '..k..kbbbbk..k..',
    '.k..kbllbbbk..k.',
    'k.kkbbbbbbbbkk.k',
    '.k..kbrbbrbk..k.',
    'k..kkbbbbbbkk..k',
    '.kk.kdbWWbdk.kk.',
    'k...kkddddkk...k',
    '..kk..kkkk..kk..',
    '.k............k.',
  ],
  5: [ // Bog Ooze — slime
    '......kk......',
    '.....kllk.....',
    '....kbllbk....',
    '...kbbbbbbk...',
    '..kbbWkbWkbk..',
    '.kbbbkkbkkbbk.',
    '.kbbbbbbbbbbk.',
    'kbbbbkkkkbbbbk',
    'kdbbbbbbbbbbdk',
    'kddbdbbbbdbddk',
    '.kkkkkkkkkkkk.',
  ],
  6: [ // Rattlebones — skull
    '....kkkkkk....',
    '..kkllllllkk..',
    '.kllllllllllk.',
    'kllllllllllllk',
    'kllkkkllkkkllk',
    'klkkrkklkkrklk',
    'kllkkkllkkkllk',
    '.kllllkkllllk.',
    '..kdllkklldk..',
    '..kkllllllkk..',
    '..kWkWkWkWkk..',
    '..kddddddddk..',
    '...kkkkkkkk...',
  ],
  7: [ // Cinder Imp
    '.k..........k.',
    'kok........kok',
    'kobk.kkkk.kbok',
    '.kbbkbbbbkbbk.',
    '..kbbbbbbbbk..',
    '..kbyybbyybk..',
    '..kbkybbkybk..',
    '...kbWkkWbk...',
    '..kkbbkkbbkk..',
    '.kbkbbbbbbkbk.',
    'kbk.kbbbbk.kbk',
    'kk..kbdbdk..kk',
    '....kbkkbk....',
    '...kkk..kkk...',
  ],
  8: [ // Grief Wisp — wraith
    '.....kkkk.....',
    '...kkllllkk...',
    '..kllbbbbllk..',
    '.klbbbbbbbblk.',
    '.kbbkkbbkkbbk.',
    'kbbkrrkbkrrkbk',
    'kbbbkkbbbkkbbk',
    'kbbbbbbbbbbbbk',
    'kbbbbbkkkbbbbk',
    'kbbbbkkkkkbbbk',
    'kbbbbbkkkbbbbk',
    'kdbbbbbbbbbbdk',
    'kddbdbbdbbdbdk',
    'kdkddkdddkddkk',
    'k.kk.kk.kk.k..',
  ],
  9: [ // Hooded Asp
    '.....kkkkkk.....',
    '...kkbbbbbbkk...',
    '..kbbbllllbbbk..',
    '.kbbblbbbblbbbk.',
    'kbbbbbbbbbbbbbbk',
    'kbbbyykbbkyybbbk',
    'kbbbykkbbkkybbbk',
    '.kbbbbbbbbbbbbk.',
    '..kbbbbkkbbbbk..',
    '...kbbkWWkbbk...',
    '....kbkWWkbk....',
    '....kbbkkbbk....',
    '...kdbbrrbbdk...',
    '..kddbbrrbbddk..',
    '.kddddbbbbddddk.',
    '.kkkkkkkkkkkkkk.',
  ],
  10: [ // Slag Brute — ogre
    '....kkkkkkkk....',
    '...kbbbbbbbbk...',
    '..kbbbbbbbbbbk..',
    '..kbkkbbbbkkbk..',
    '..kbkokbbkokbk..',
    '..kbbbbddbbbbk..',
    '..kbbkWkkWkbbk..',
    '...kbbkkkkbbk...',
    '.kkkbbbbbbbbkkk.',
    'kbbbkbbbbbbkbbbk',
    'kbbkbbbddbbbkbbk',
    'kbbkbbddddbbkbbk',
    'kddkbbbbbbbbkddk',
    '.kk.kbbkkbbk.kk.',
    '....kbbkkbbk....',
    '...kkkkk.kkkkk..',
  ],
  11: [ // Ash Squire — helmed knight
    '.......kk.......',
    '......krrk......',
    '.....krrrrk.....',
    '....kkkkkkkk....',
    '...kssssssssk...',
    '..kssssssssssk..',
    '..kssSkkkkSssk..',
    '..kskrrkkrrksk..',
    '..kssSkkkkSssk..',
    '..kssssksssssk..',
    '..kSsskkksssSk..',
    '...kSssssssSk...',
    '.kkkkSSSSSSkkkk.',
    'kbbbbkkkkkkbbbbk',
    'kbbbbbbyybbbbbbk',
    'kdbbbbbyybbbbbdk',
    'kkkkkkkkkkkkkkkk',
  ],
  12: [ // Pale Witch
    '.......kk.......',
    '......kbbk......',
    '.....kbbbk......',
    '.....kbbbbk.....',
    '....kbbbbbk.....',
    '....kbbbbbbk....',
    '.kkkkyyyyyykkkk.',
    'kbbbbbbbbbbbbbbk',
    '.kkkkggggggkkkk.',
    '..kdkggggggkdk..',
    '..kdkkrggrkkdk..',
    '..kdkggggggkdk..',
    '..kddkgkkgkddk..',
    '..kdddkggkdddk..',
    '.kddbbbkkbbbddk.',
    'kddbbbbyybbbbddk',
    'kkkkkkkkkkkkkkkk',
  ],
  13: [ // Ember King — crowned lich
    '...k...kk...k...',
    '..kyk.kyyk.kyk..',
    '..kyykyyyykyyk..',
    '..kyyyyryyyyyk..',
    '..kkkkkkkkkkkk..',
    '..kggggggggggk..',
    '..kgkkkggkkkgk..',
    '..kgkokggkokgk..',
    '..kgkkkggkkkgk..',
    '..kggggkkggggk..',
    '...kgkWkWkWgk...',
    '..kbkggggggkbk..',
    '.kbbbkkkkkkbbbk.',
    'kbbbbbbyybbbbbbk',
    'kdbbbbbyybbbbbdk',
    'kddbbbbyybbbbddk',
    'kkkkkkkkkkkkkkkk',
  ],
  14: [ // Deep Wyrm — dragon
    'kk..........kk...',
    'kbk........kbk...',
    '.kbk......kbk....',
    '..kbkkkkkkbk.....',
    '..kbbbbbbbbbk....',
    '.kbbllbbbbbbbk...',
    '.kbbyykbbbbbbbk..',
    '.kbbykkbbbbbbbbk.',
    '..kbbbbbbbbbbbbbk',
    '...kbbbbbbkkkkkkk',
    '...kbbbbbkWkWkWk.',
    '...kbbbbbbkkkkkkk',
    '...kdbbbbbbbbbbbk',
    '..kddbbbbbbbbbkko',
    '.kdddddkkkkkkkofo',
    'kkkkkkk.....kofyf',
    '.............kof.',
  ],
};

/* -------------------------------------------------------------- weapons */
// Built along the diagonal from bottom-left (pommel) to top-right (tip):
// each segment fills a band of perpendicular offsets [u0..u1] for t in [t0..t1].

function diag(size, segs) {
  const g = grid(size, size);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < size && y < size) g[y][x] = c; };
  for (const s of segs) {
    for (let t = s.t0; t <= s.t1; t++) {
      for (let u = s.u0; u <= s.u1; u++) {
        const x = t + u, y = size - 1 - t + u;
        const edge = (u === s.u0 && s.e0) || (u === s.u1 && s.e1);
        const c = edge || s.c;
        put(x, y, c);
        if (s.thick !== false) put(x + 1, y, s.c2 || c);
      }
    }
  }
  // tip / extra stamps
  return toRows(g);
}

function stamp(rows, bmp, ox, oy) {
  const g = norm(rows).map((r) => r.split(''));
  bmp.forEach((line, y) => [...line].forEach((c, x) => {
    if (c !== '.' && g[oy + y] && x + ox < g[0].length) g[oy + y][ox + x] = c;
  }));
  return toRows(g);
}

const WEAPON_DEF = {
  2: () => diag(10, [ // Bent Shiv
    { t0: 0, t1: 2, u0: 0, u1: 0, c: 'N', c2: 'n' },
    { t0: 3, t1: 3, u0: -1, u1: 1, c: 'S', thick: false },
    { t0: 4, t1: 8, u0: 0, u1: 0, c: 's', c2: 'S' },
  ]),
  3: () => diag(12, [ // Rusty Dirk
    { t0: 0, t1: 0, u0: 0, u1: 0, c: 'y' },
    { t0: 1, t1: 3, u0: 0, u1: 0, c: 'N', c2: 'n' },
    { t0: 4, t1: 4, u0: -2, u1: 2, c: 'Y', c2: 'y' },
    { t0: 5, t1: 10, u0: 0, u1: 0, c: 's', c2: 'S' },
  ]),
  4: () => stamp(diag(14, [ // Camp Hatchet
    { t0: 0, t1: 11, u0: 0, u1: 0, c: 'N', c2: 'n' },
  ]), [
    '..sss.',
    '.ssssS',
    'sssssS',
    'ssssS.',
    '.sSS..',
  ], 7, 0),
  5: () => diag(15, [ // Short Blade
    { t0: 0, t1: 0, u0: 0, u1: 0, c: 'y' },
    { t0: 1, t1: 3, u0: 0, u1: 0, c: 'N', c2: 'n' },
    { t0: 4, t1: 4, u0: -3, u1: 3, c: 'Y', c2: 'y' },
    { t0: 5, t1: 13, u0: 0, u1: 0, c: 'w', c2: 's' },
    { t0: 5, t1: 12, u0: 1, u1: 1, c: 'S', thick: false },
  ]),
  6: () => stamp(diag(15, [ // Iron Mace
    { t0: 0, t1: 0, u0: 0, u1: 0, c: 'S' },
    { t0: 1, t1: 10, u0: 0, u1: 0, c: 'N', c2: 'n' },
  ]), [
    '..s.s..',
    '.sssss.',
    'ssSsSss',
    '.sssSs.',
    'ssSsSss',
    '.sssss.',
    '..s.s..',
  ], 8, 0),
  7: () => diag(16, [ // Broadsword
    { t0: 0, t1: 0, u0: 0, u1: 0, c: 'y' },
    { t0: 1, t1: 3, u0: 0, u1: 0, c: 'N', c2: 'n' },
    { t0: 4, t1: 4, u0: -3, u1: 3, c: 'Y', c2: 'y' },
    { t0: 5, t1: 14, u0: -1, u1: 0, c: 's', c2: 'w' },
    { t0: 5, t1: 13, u0: 1, u1: 1, c: 'S', thick: false },
  ]),
  8: () => stamp(diag(17, [ // War Axe
    { t0: 0, t1: 0, u0: 0, u1: 0, c: 'Y' },
    { t0: 1, t1: 13, u0: 0, u1: 0, c: 'N', c2: 'n' },
  ]), [
    '...sss...',
    '..sssss..',
    '.sssSsss.',
    'sssS.Ssss',
    'ssS...Sss',
    'sS.....Ss',
    's.......s',
  ], 7, 0),
  9: () => diag(17, [ // Knight's Longsword
    { t0: 0, t1: 0, u0: -1, u1: 0, c: 'y' },
    { t0: 1, t1: 4, u0: 0, u1: 0, c: 'r', c2: 'R' },
    { t0: 5, t1: 5, u0: -4, u1: 4, c: 'Y', c2: 'y' },
    { t0: 6, t1: 15, u0: -1, u1: 0, c: 's', c2: 'w' },
    { t0: 6, t1: 14, u0: 1, u1: 1, c: 'S', thick: false },
  ]),
  10: () => diag(19, [ // Cinder Greatsword
    { t0: 0, t1: 0, u0: -1, u1: 1, c: 'o' },
    { t0: 1, t1: 4, u0: 0, u1: 0, c: 'N', c2: 'n' },
    { t0: 5, t1: 5, u0: -5, u1: 5, c: 'Y', c2: 'y' },
    { t0: 6, t1: 6, u0: -2, u1: 2, c: 'o', c2: 'f' },
    { t0: 7, t1: 17, u0: -1, u1: 1, c: 's', c2: 'w' },
    { t0: 7, t1: 16, u0: 2, u1: 2, c: 'S', thick: false },
    { t0: 8, t1: 15, u0: 0, u1: 0, c: 'f', thick: false },
  ]),
};

/* -------------------------------------------------------------- potions */

function potion({ neckW, neckH, bodyW, bodyH, round, fill = 0.7 }) {
  const W = Math.max(bodyW, neckW + 2) + 2;
  const H = 1 + neckH + bodyH;
  const g = grid(W, H);
  const cx = (W - 1) / 2;
  // cork
  for (let x = 0; x < neckW; x++) g[0][Math.round(cx - (neckW - 1) / 2) + x] = x === 0 ? 'N' : 'n';
  // neck
  for (let y = 1; y <= neckH; y++)
    for (let x = 0; x < neckW; x++) g[y][Math.round(cx - (neckW - 1) / 2) + x] = 'G';
  // body
  const y0 = 1 + neckH;
  const ry = bodyH / 2, rx = bodyW / 2;
  const liquidTop = y0 + Math.round(bodyH * (1 - fill));
  for (let j = 0; j < bodyH; j++) {
    const y = y0 + j;
    const dy = (j + 0.5 - ry) / ry;
    let half = round ? rx * Math.sqrt(Math.max(0, 1 - dy * dy)) : rx - (j === 0 || j === bodyH - 1 ? 1 : 0);
    half = Math.max(half, neckW / 2);
    const xa = Math.round(cx - half + 0.5), xb = Math.round(cx + half - 0.5);
    for (let x = xa; x <= xb; x++) {
      const edge = x === xa || x === xb || j === bodyH - 1;
      let c;
      if (edge) c = 'G';
      else if (y < liquidTop) c = 'A';
      else if (j === bodyH - 2) c = 'R';
      else if (x === xa + 1 && y > liquidTop) c = 'P';
      else c = 'r';
      g[y][x] = c;
    }
  }
  // glint
  const gy = y0 + 1;
  if (g[gy] && g[gy][Math.round(cx + rx / 2)] === 'A') g[gy][Math.round(cx + rx / 2)] = 'w';
  return outline(toRows(g));
}

const POTION_DEF = {
  2: () => potion({ neckW: 2, neckH: 1, bodyW: 4, bodyH: 5, round: false, fill: 0.5 }),
  3: () => potion({ neckW: 2, neckH: 2, bodyW: 4, bodyH: 6, round: false, fill: 0.7 }),
  4: () => potion({ neckW: 2, neckH: 2, bodyW: 6, bodyH: 6, round: true, fill: 0.6 }),
  5: () => potion({ neckW: 2, neckH: 2, bodyW: 7, bodyH: 7, round: true, fill: 0.7 }),
  6: () => potion({ neckW: 3, neckH: 2, bodyW: 8, bodyH: 8, round: true, fill: 0.65 }),
  7: () => potion({ neckW: 3, neckH: 3, bodyW: 9, bodyH: 8, round: false, fill: 0.75 }),
  8: () => potion({ neckW: 3, neckH: 3, bodyW: 10, bodyH: 10, round: true, fill: 0.7 }),
  9: () => potion({ neckW: 4, neckH: 3, bodyW: 11, bodyH: 10, round: true, fill: 0.8 }),
  10: () => potion({ neckW: 4, neckH: 3, bodyW: 13, bodyH: 12, round: true, fill: 0.85 }),
};

/* ---------------------------------------------------------- small icons */

export const ICONS = {
  heartPip: ['.rr.rr.', 'rPrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  diamondPip: ['...o...', '..oyo..', '.ooyoo.', 'ooooooo', '.ooooo.', '..ooo..', '...o...'],
  spadePip: ['...b...', '..bbb..', '.bbbbb.', 'bbbbbbb', 'bbbbbbb', '.b.b.b.', '...b...', '..bbb..'],
  clubPip: ['..bbb..', '..bbb..', 'bb.b.bb', 'bbbbbbb', 'bb.b.bb', '...b...', '..bbb..'],
  heart: [
    '..kkk...kkk..',
    '.krrrk.krrrk.',
    'krPPrrkrrrrrk',
    'krPrrrrrrrrrk',
    'krrrrrrrrrrrk',
    'krrrrrrrrrrRk',
    '.krrrrrrrrRk.',
    '..krrrrrrRk..',
    '...krrrrRk...',
    '....krrRk....',
    '.....krk.....',
    '......k......',
  ],
  skull: ['.kkkkk.', 'kwwwwwk', 'wkkwkkw', 'wkkwkkw', 'kwwkwwk', '.kwwwk.', '.wkwkw.'],
  sword: ['.....kk', '....kwk', '...kwk.', 'k.kwk..', '.kkk...', '.kk....', 'k.k....'],
  drop: ['...k...', '..kwk..', '.kwmmk.', '.kmmmk.', 'kmmmmmk', 'kmmmmmk', '.kkkkk.'],
  fang: ['k.....k', 'kk...kk', 'kwk.kwk', 'kwwkwwk', '.kwkwk.', '..kwk..', '...k...'],
  flame: ['...o....', '..of....', '..ofo.o.', '.offo.oo', '.ofyfoo.', 'ofyyyfo.', 'ofyyyfo.', '.offfo..'],
  bubble: ['.kk.', 'kwmk', 'kmmk', '.kk.'],
};

/* --------------------------------------------------------- SVG renderer */

const cache = new Map();

export function svgFromRows(rows, colors = {}, cls = '') {
  rows = norm(rows);
  const h = rows.length, w = rows[0].length;
  const byColor = new Map();
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      const c = rows[y][x];
      if (c === '.') { x++; continue; }
      let x2 = x + 1;
      while (x2 < w && rows[y][x2] === c) x2++;
      const col = colors[c] || PAL[c] || '#ff00ff';
      if (!byColor.has(col)) byColor.set(col, []);
      byColor.get(col).push(`M${x} ${y}h${x2 - x}v1h${x - x2}z`);
      x = x2;
    }
  }
  let paths = '';
  for (const [col, d] of byColor) paths += `<path fill="${col}" d="${d.join('')}"/>`;
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges" aria-hidden="true" data-w="${w}" data-h="${h}">${paths}</svg>`;
}

export function cardArtSVG(card) {
  const key = card.suit + card.rank;
  if (cache.has(key)) return cache.get(key);
  let rows, colors = {};
  if (card.type === 'monster') {
    rows = MONSTERS[card.rank];
    colors = SUIT_TINT[card.suit];
  } else if (card.type === 'weapon') {
    rows = outline(WEAPON_DEF[card.rank]());
  } else {
    rows = POTION_DEF[card.rank]();
  }
  const svg = svgFromRows(rows, colors, 'art-svg');
  cache.set(key, svg);
  return svg;
}

// Raw pixel rows + suit colours of a card's art, for canvas drawing (used by the film).
export function cardRows(card) {
  const rows = card.type === 'monster' ? MONSTERS[card.rank] : card.type === 'weapon' ? outline(WEAPON_DEF[card.rank]()) : POTION_DEF[card.rank]();
  return { rows: norm(rows), colors: card.type === 'monster' ? SUIT_TINT[card.suit] : {} };
}

// Outlined pixel rows of a weapon's art (used by the escape crest).
export function weaponRows(rank) {
  const def = WEAPON_DEF[rank];
  return def ? norm(outline(def())) : null;
}

export function pipSVG(suit) {
  const key = 'pip' + suit;
  if (cache.has(key)) return cache.get(key);
  let svg;
  if (suit === 'H') svg = svgFromRows(ICONS.heartPip, {}, 'pip');
  else if (suit === 'D') svg = svgFromRows(ICONS.diamondPip, {}, 'pip');
  else if (suit === 'S') svg = svgFromRows(ICONS.spadePip, { b: '#3b1658' }, 'pip');
  else svg = svgFromRows(ICONS.clubPip, { b: '#0f4f45' }, 'pip');
  cache.set(key, svg);
  return svg;
}

export function iconSVG(name, colors = {}, cls = 'icon') {
  return svgFromRows(ICONS[name], colors, cls);
}

/* -------------------------------------------------------------- flavour */

const MONSTER_NAMES = {
  2: 'Gnawling', 3: 'Soot Bat', 4: 'Ash Crawler', 5: 'Bog Ooze', 6: 'Rattlebones',
  7: 'Cinder Imp', 8: 'Grief Wisp', 9: 'Hooded Asp', 10: 'Slag Brute',
  11: 'Ash Squire', 12: 'Pale Witch', 13: 'Ember King', 14: 'Deep Wyrm',
};
const WEAPON_NAMES = {
  2: 'Bent Shiv', 3: 'Rusty Dirk', 4: 'Camp Hatchet', 5: 'Short Blade', 6: 'Iron Mace',
  7: 'Broadsword', 8: 'War Axe', 9: 'Knight\u2019s Longsword', 10: 'Cinder Greatsword',
};
const POTION_NAMES = {
  2: 'Drop of Tonic', 3: 'Tonic Vial', 4: 'Small Draught', 5: 'Red Draught', 6: 'Healing Flask',
  7: 'Ember Flask', 8: 'Grand Flask', 9: 'Heartwine', 10: 'Phoenix Brew',
};

export function flavourName(card) {
  if (card.type === 'monster') return (card.suit === 'S' ? 'Shade ' : 'Moss ') + MONSTER_NAMES[card.rank];
  if (card.type === 'weapon') return WEAPON_NAMES[card.rank];
  return POTION_NAMES[card.rank];
}

export function rankLabel(rank) {
  return { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[rank] || String(rank);
}

export const SUIT_NAME = { C: 'clubs', S: 'spades', D: 'diamonds', H: 'hearts' };
