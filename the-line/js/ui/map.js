// The section map: a true-scale cross-section with your height in it, a long elevation of all
// 170 km against the real ground, and a true-scale elevation of the few kilometres around you.
import { h, s, clamp, whole, clock } from './dom.js';
import { sunAt } from './sun.js';
import { BAY, BAYS, LENGTH, X_WEST, MODULE, HEIGHT, HALF, EDGE, FACE, GLASS_IN, CORE_BACK, DECK_T, RAIL_Y, GATE_BAYS, HARBOUR_BAYS, STATION_BAYS, isExpress, isStation, hasShuttleStop, bayAt, moduleAt } from '../config.js';

/** Ground height in metres every kilometre along the measured alignment, coast to plateau.
 *  Source: Terrain Tiles on AWS (z12), sampled along the strip seen in Copernicus Sentinel-2 imagery, 2025. */
export const GROUND = [18,43,32,21,18,41,11,17,10,12,18,18,25,24,23,25,20,26,33,26,24,23,23,23,17,19,24,21,24,26,20,22,21,27,27,26,29,24,21,7,8,8,6,33,34,40,51,64,66,81,93,98,130,131,116,97,98,85,91,105,116,130,126,117,170,166,173,179,200,169,156,175,184,219,235,211,214,216,204,204,205,211,225,231,275,255,254,311,454,455,343,359,361,316,334,345,359,406,437,419,450,470,454,413,425,440,453,470,522,509,550,537,592,618,678,727,806,987,1217,1079,1254,1300,1169,1128,1094,1116,1085,1053,1062,1094,1052,1061,1057,1067,1124,1076,1086,1097,1104,1111,1130,1145,1159,1200,1149,1132,1120,1108,1104,1102,1102,1113,1135,1157,1138,1144,1161,1174,1230,1256,1255,1240,1242,1234,1293,1186,1189,1302,1309,1198,1151];
export const levelName = k => k === 5 ? 'Roof' : k === 0 ? 'Canyon floor' : `Level ${k}`;

/** Two-blade section glyph with a dot, for the corner of the screen and the Places list. */
export function miniSection(hgt = 500) {
  const dot = s('circle', { class: 'you', r: 15 });
  const el = s('svg', { viewBox: '-112 -20 224 600', width: 224 * hgt / 600, height: hgt, 'aria-hidden': 'true', class: 'mini' },
    s('path', { class: 'blade', d: `M${-HALF} 0V500H${-FACE}V0ZM${FACE} 0V500H${HALF}V0Z` }),
    s('path', { class: 'deckline', d: [1, 2, 3, 4].map(k => `M${-HALF} ${500 - k * 100}H${-EDGE}M${EDGE} ${500 - k * 100}H${HALF}`).join('') + 'M-112 500H112' }), dot);
  return { el, put(y, z) { dot.setAttribute('cx', clamp(z, -100, 100)); dot.setAttribute('cy', clamp(500 - y - 12, -6, 562)); } };
}

export function createMap(ctx, travel) {
  const p = ctx.player, km = X => (X - X_WEST) / 1000;
  const here = () => ({ bay: bayAt(p.X), level: clamp(Math.round(p.y / 100), 0, 5), side: p.z < 0 ? -1 : 1 });

  // ---------------------------------------------------------------- cross-section
  const sunlit = s('path', { class: 'sunlit' }), you = s('g', { class: 'youmark' }, s('circle', { r: 7 }), s('path', { d: 'M0 -7V-24' }), s('text', { x: 0, y: -30, 'text-anchor': 'middle' }, 'You'));
  const Y = y => HEIGHT - y, sec = s('svg', { viewBox: '-150 -52 350 640', class: 'section', role: 'group', 'aria-label': 'Cross-section, looking inland. Choose a level to go there.' });
  {
    const d = [], cut = [];
    for (const g of [-1, 1]) {
      for (let k = 1; k <= 5; k++) { const a = g * EDGE, b = g * GLASS_IN; cut.push(`M${a} ${Y(k * 100)}H${b}V${Y(k * 100 - DECK_T)}H${a}Z`); }
      for (let y = 4.2; y < 500; y += 4.2) { const m = y % 100; if (m > 100 - DECK_T || m < 3) continue; d.push(`M${g * FACE} ${Y(y)}H${g * GLASS_IN}`); }
    }
    const cores = [-1, 1].map(g => s('rect', { class: 'core', x: Math.min(g * FACE, g * CORE_BACK), y: 0, width: CORE_BACK - FACE, height: 500 }));
    sec.append(sunlit, s('path', { class: 'floors', d: d.join('') }), ...cores, s('path', { class: 'cut', d: cut.join('') }),
      s('path', { class: 'glass', d: `M-100 0V500M100 0V500` }), s('path', { class: 'groundline', d: 'M-150 500H-100M100 500H150M-26 500H26' }),
      s('path', { class: 'floorline', d: 'M-100 500H100' }),
      s('g', { class: 'tunnel' }, ...[-15, 0, 15].map(z => s('circle', { cx: z, cy: Y(RAIL_Y + 3), r: 5.5 }))),
      s('text', { x: 28, y: Y(RAIL_Y) }, 'Railway'),
      s('text', { x: -100, y: -12 }, 'North'), s('text', { x: 100, y: -12, 'text-anchor': 'end' }, 'South'));
    for (let k = 0; k <= 5; k++) {
      sec.append(s('text', { class: 'lev', x: 112, y: Y(k * 100) + (k ? 5 : -5) }, k ? `${k * 100} m` : '0 m'));
      for (const g of [-1, 1]) { const go = () => { const w = here(); travel({ bay: w.bay, level: k, side: g }); };
        sec.append(s('rect', { class: 'hit', x: g < 0 ? -110 : 0, width: 110, y: Y(k * 100 + 66), height: k ? 82 : 66, tabindex: 0, role: 'button', 'aria-label': `${levelName(k)}, ${g < 0 ? 'north' : 'south'} side, ${k * 100} metres`, onclick: go, onkeydown: e => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); go(); } } })); }
    }
    sec.append(you);
  }
  function drawSun() {
    const a = sunAt(ctx.sky, ctx.env.hour); if (a.depth == null) return sunlit.setAttribute('d', '');
    // the shadow edge starts at the roof lip nearest the sun and crosses the open slot
    const g = a.from, slope = a.y / Math.max(1e-4, Math.abs(a.z)), full = 2 * EDGE * slope;
    sunlit.setAttribute('d', full <= 500 ? `M${g * EDGE} 0H${-g * EDGE}V${full}Z` : `M${g * EDGE} 0H${-g * EDGE}V500H${g * EDGE - g * 500 / slope}Z`);
  }

  // ---------------------------------------------------------------- all 170 km
  const all = h('div', { class: 'draw all' }), near = h('div', { class: 'draw near' }), tip = h('p', { class: 'tip', role: 'status' });
  const range = h('input', { type: 'range', min: 0, max: 170, step: .1, 'aria-label': 'Distance from the coast in kilometres' });
  const setTip = X => { const k = km(X); tip.textContent = `${k.toFixed(1)} km from the coast, module ${moduleAt(X)}. Real ground here: ${whole(groundAt(k))} m above the sea.`; };
  const groundAt = k => { const i = clamp(Math.floor(k), 0, 169), f = clamp(k - i, 0, 1); return GROUND[i] * (1 - f) + GROUND[i + 1] * f; };
  range.addEventListener('input', () => { setTip(+range.value * 1000 + X_WEST); ghost(+range.value); });
  range.addEventListener('keydown', e => { if (e.code === 'Enter') { e.stopPropagation(); go(+range.value); } });
  const go = k => { const w = here(); let bay = bayAt(k * 1000 + X_WEST); if (bay < HARBOUR_BAYS) bay = HARBOUR_BAYS; travel({ bay, level: w.level, side: w.side }); };
  let ghost = () => {}, youAll = null, youNear = null, nearMid = 0, nearPx = 1, allW = 1;

  function drawAll() {
    const W = Math.max(280, all.clientWidth), H = 176, x = k => k / 170.1 * W, yv = m => 128 - m * .083;     // 0.083 px per metre
    allW = W; const exag = Math.round(.083 / (W / 170100)), narrow = W < 560;
    const line = GROUND.map((m, i) => `${x(i).toFixed(1)} ${yv(m).toFixed(1)}`).join('L');
    const g = s('path', { class: 'ghost', d: '' }); ghost = k => g.setAttribute('d', `M${x(k)} 4V136`);
    youAll = s('path', { class: 'youline', d: 'M0 4V136' });
    const svg = s('svg', { width: W, height: H, 'aria-hidden': 'true' },
      s('path', { class: 'bldg', d: `M0 ${yv(0)}V${yv(500)}H${W}V${yv(0)}Z` }),
      s('path', { class: 'terrain', d: `M0 136L${line}L${W} 136Z` }), s('path', { class: 'terrainline', d: `M${line}` }),
      s('path', { class: 'datum', d: `M0 ${yv(0)}H${W}M0 ${yv(500)}H${W}` }),
      ...STATION_BAYS.map(b => s('path', { class: isExpress(b) ? 'stop big' : 'stop', d: `M${x(b * .14)} 140v${isExpress(b) ? 12 : 6}` })),
      ...[0, 50, 100, 150, 170].filter(k => !narrow || k !== 150).map(k => s('text', { x: clamp(x(k), 0, W), y: 171, 'text-anchor': k === 0 ? 'start' : k === 170 ? 'end' : 'middle' }, k === 0 ? 'Red Sea' : `${k} km`)),
      s('text', { x: x(22), y: yv(500) - 7 }, 'Roof, 500 m'), s('text', { x: x(narrow ? 100 : 128), y: yv(1330) - 5, 'text-anchor': 'middle' }, 'Real ground, up to 1,309 m'),
      g, youAll);
    all.replaceChildren(svg, range);
    note.textContent = `Heights drawn ${exag} times too tall. This reconstruction keeps the building on one level, as the drawings do; the real ground climbs through it and ends about 1.2 km above the marina. Long ticks are express stations, short ticks local ones.`;
    svg.addEventListener('pointermove', e => { const k = clamp((e.clientX - svg.getBoundingClientRect().left) / W * 170.1, 0, 170); ghost(k); setTip(k * 1000 + X_WEST); });
    svg.addEventListener('pointerleave', () => { g.setAttribute('d', ''); setTip(p.X); });
    svg.addEventListener('click', e => go(clamp((e.clientX - svg.getBoundingClientRect().left) / W * 170.1, 0, 170)));
  }

  // ---------------------------------------------------------------- the few kilometres around you, true scale
  function drawNear() {
    const W = Math.max(280, near.clientWidth), px = W < 560 ? .2 : .235, H = Math.round(500 * px + 58), top = 20, base = top + 500 * px;
    nearPx = px; const span = W / px, mid = clamp(p.X, X_WEST - 200 + span / 2, X_WEST + LENGTH + 200 - span / 2); nearMid = mid;
    const x = X => (X - mid) * px + W / 2, b0 = Math.max(0, bayAt(mid - span / 2)), b1 = bayAt(mid + span / 2), kids = [];
    const xa = Math.max(0, x(X_WEST)), xb = Math.min(W, x(X_WEST + LENGTH));
    kids.push(s('rect', { class: 'bldg', x: xa, y: top, width: Math.max(0, xb - xa), height: 500 * px }));
    let cores = '', mods = '', decks = '', shut = '';
    for (let i = b0; i <= b1; i++) { if (i >= GATE_BAYS) cores += `M${x(i * BAY)} ${top}V${base}`; if (hasShuttleStop(i)) shut += `M${x(i * BAY) - 3} ${base - 200 * px - 3}h6`; }
    for (let k = 1; k <= 4; k++) decks += `M${Math.max(xa, x(X_WEST + 3 * BAY))} ${base - k * 100 * px}H${xb}`;
    for (let m = Math.ceil((mid - span / 2 - X_WEST) / MODULE); m * MODULE + X_WEST < mid + span / 2; m++) { if (m < 0) continue; const X = m * MODULE + X_WEST; if (X > X_WEST + LENGTH) break; mods += `M${x(X)} ${top - 8}V${base + 8}`; if (X + MODULE / 2 < mid + span / 2) kids.push(s('text', { class: 'modn', x: x(X + MODULE / 2), y: top - 7, 'text-anchor': 'middle' }, W < 560 ? `${m + 1}` : `Module ${m + 1}`)); }
    kids.push(s('path', { class: 'cores', d: cores }), s('path', { class: 'decks', d: decks }), s('path', { class: 'mods', d: mods }), s('path', { class: 'shut', d: shut }), s('path', { class: 'groundline', d: `M0 ${base}H${W}` }));
    if (b0 < HARBOUR_BAYS) { const a = x(X_WEST), c = x(X_WEST + HARBOUR_BAYS * BAY), g = x(X_WEST + GATE_BAYS * BAY);
      kids.push(s('path', { class: 'gate', d: `M${a} ${base}V${base - 400 * px}H${g}V${base}Z` }), s('path', { class: 'water', d: `M${Math.min(0, a)} ${base + 1.5}H${c}` }), s('text', { x: Math.max(4, a), y: base + 32 }, 'Hidden Marina')); }
    for (let i = b0; i <= b1; i++) if (isStation(i)) kids.push(s('path', { class: 'stop big', d: `M${x(i * BAY)} ${base}v14` }), s('text', { x: x(i * BAY) + 5, y: base + 16 }, isExpress(i) ? 'Express station' : 'Station'));
    youNear = s('circle', { class: 'you', r: 5 }); kids.push(youNear);
    const svg = s('svg', { width: W, height: H, 'aria-hidden': 'true' }, ...kids);
    svg.addEventListener('click', e => { const r = svg.getBoundingClientRect(), X = (e.clientX - r.left - W / 2) / px + mid; let bay = bayAt(X); const level = clamp(Math.round((base - (e.clientY - r.top)) / px / 100 - .3), 0, 5); if (bay < GATE_BAYS) return travel({ place: 'gateway' }); travel({ bay, level, side: p.z < 0 ? -1 : 1 }); });
    near.replaceChildren(svg);
  }
  const note = h('p', { class: 'fine' }), when = h('p', { class: 'fine' }), spanNote = h('p', { class: 'fine' }, 'True scale. Click any core and level to go there.');
  const el = h('div', { class: 'mapgrid' },
    h('figure', {}, sec, h('figcaption', {}, when)),
    h('div', { class: 'long' },
      h('h3', {}, 'All 170 km'), all, tip, note,
      h('h3', {}, 'Around you'), near, spanNote));

  let shownHour = -1, day = -1;
  function update(force) {
    const X = p.X, y = p.y;
    you.setAttribute('transform', `translate(${clamp(p.z, -140, 140)} ${clamp(Y(y) - 7, -8, 575)})`);
    youAll?.setAttribute('transform', `translate(${clamp((X - X_WEST) / LENGTH, 0, 1) * allW} 0)`);
    if (Math.abs(X - nearMid) > 900 && !(X < nearMid && nearMid * nearPx < near.clientWidth)) drawNear();
    youNear?.setAttribute('cx', (X - nearMid) * nearPx + Math.max(280, near.clientWidth) / 2); youNear?.setAttribute('cy', 20 + (500 - clamp(y, -60, 560)) * nearPx - 4);
    if (force || Math.abs(ctx.env.hour - shownHour) > .05 || day !== ctx.env.day) { shownHour = ctx.env.hour; day = ctx.env.day; drawSun(); const a = sunAt(ctx.sky, shownHour); when.textContent = a.depth == null ? `${clock(shownHour)}. The sun is down.` : `Yellow is the direct sun at ${clock(shownHour)}, before bridges take their share.`; }
  }
  addEventListener('resize', () => { if (el.isConnected) { drawAll(); drawNear(); update(true); } });
  function open() { drawAll(); drawNear(); range.value = km(p.X); setTip(p.X); update(true); }
  return { el, open, update };
}
