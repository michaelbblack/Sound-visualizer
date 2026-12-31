// Lettering and displays, drawn to canvases: station names in Arabic and English,
// the line diagram, the honest arithmetic of the 20-minute promise, train displays.
import * as THREE from 'three';
import { STATIONS, journey, clockText, kmh } from './rail-journey.js';
import { LENGTH } from '../config.js';

const LATIN = '"Avenir Next","Segoe UI","Helvetica Neue",Inter,"DejaVu Sans",Arial,sans-serif';
const ARAB = '"Geeza Pro","Segoe UI","Noto Sans Arabic","DejaVu Sans",Tahoma,sans-serif';
const INK = '#0c0f12', PAPER = '#f3ede2', AMBER = '#ffb45c', SOFT = '#a99f90', GREEN = '#67d6a0';
const arabicDigits = s => String(s).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]).replace('.', '٫');

export function stationName(n) {
  if (n === 0) return { en: 'Hidden Marina', ar: 'المارينا الخفية' };
  if (n === STATIONS.length - 1) return { en: 'Eastern Terminus', ar: 'المحطة الشرقية' };
  const no = n + 1; return { en: `Station ${no}`, ar: `المحطة ${arabicDigits(no)}` };
}
const kmOf = n => (STATIONS[n].X / 1000).toFixed(1);

function surface(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return { c, g, t, w, h };
}
function text(g, s, x, y, size, { font = LATIN, color = PAPER, align = 'left', weight = 500, max } = {}) {
  g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.direction = font === ARAB ? 'rtl' : 'ltr'; g.fillText(s, x, y, max);
}
/** The whole line as a row of dots, x from x0 to x1; here and next are station numbers. */
function diagram(g, x0, x1, y, r, { here = -1, next = -1, pos = null, labels = false } = {}) {
  const X = n => x0 + (x1 - x0) * n / (STATIONS.length - 1);
  g.strokeStyle = '#6d655a'; g.lineWidth = r * .55; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  for (const s of STATIONS) { const x = X(s.n), k = s.express ? 1 : .5; g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fillStyle = s.n === here ? AMBER : s.express ? PAPER : SOFT; g.fill();
    if (s.express) { g.lineWidth = r * .3; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, r * .5, 0, 7); g.stroke(); }
    if (s.n === here || s.n === next) { g.strokeStyle = s.n === next ? GREEN : AMBER; g.lineWidth = r * .35; g.beginPath(); g.arc(x, y, r * 1.7, 0, 7); g.stroke(); }
    if (labels && s.express) text(g, kmOf(s.n), x, y + r * 4.2, r * 1.9, { align: 'center', color: SOFT }); }
  if (pos != null) { const x = x0 + (x1 - x0) * pos; g.fillStyle = GREEN; g.beginPath(); g.moveTo(x, y - r * 1.4); g.lineTo(x - r, y - r * 3.2); g.lineTo(x + r, y - r * 3.2); g.fill(); }
}

/*
 * Station atlas, 2048 x 2048. Regions in pixels (x, y, w, h) are exported for the geometry.
 */
export const REGION = {
  name: [0, 0, 2048, 256], numbers: [0, 256, 1024, 1152], map: [1024, 256, 1024, 1152],
  lifts: [0, 1408, 1024, 128], escalator: [1024, 1408, 1024, 128], express: [0, 1536, 1024, 128], local: [1024, 1536, 1024, 128],
  hub: [0, 1664, 2048, 128], p1: [0, 1792, 256, 256], p2: [256, 1792, 256, 256], p3: [512, 1792, 256, 256], p4: [768, 1792, 256, 256], exit: [1024, 1920, 1024, 128],
};
/** uv for a quad a,b,c,d counter-clockwise from its lower left corner. */
export function regionUV(name, size = 2048) { const [x, y, w, h] = REGION[name], e = 1.5, u0 = (x + e) / size, u1 = (x + w - e) / size, v1 = 1 - (y + e) / size, v0 = 1 - (y + h - e) / size; return [u0, v0, u1, v0, u1, v1, u0, v1]; }

const icon = {
  lift(g, x, y, s) { g.strokeStyle = INK; g.fillStyle = PAPER; g.fillRect(x, y, s, s); g.fillStyle = INK; for (const [d, k] of [[-1, .32], [1, .68]]) { g.beginPath(); g.moveTo(x + s * k, y + s * (.5 - .28 * -d)); g.lineTo(x + s * (k - .14), y + s * (.5 - .02 * -d)); g.lineTo(x + s * (k + .14), y + s * (.5 - .02 * -d)); g.fill(); g.fillRect(x + s * (k - .045), y + s * .28, s * .09, s * .44); } },
  up(g, x, y, s) { g.fillStyle = PAPER; g.fillRect(x, y, s, s); g.strokeStyle = INK; g.lineWidth = s * .09; g.beginPath(); g.moveTo(x + s * .15, y + s * .8); g.lineTo(x + s * .38, y + s * .8); g.lineTo(x + s * .72, y + s * .3); g.lineTo(x + s * .88, y + s * .3); g.stroke(); g.beginPath(); g.arc(x + s * .42, y + s * .3, s * .09, 0, 7); g.fillStyle = INK; g.fill(); },
};
export function stationSigns() {
  const S = surface(2048, 2048), g = S.g, D = surface(2048, 256); let shown = -1, stamp = '';
  function wayfinding(name, ic, en, ar) { const [x, y, w, h] = REGION[name]; g.fillStyle = '#14110e'; g.fillRect(x, y, w, h); if (ic) ic(g, x + 20, y + 20, h - 40); text(g, en, x + (ic ? h + 14 : 34), y + 84, 56, { weight: 600 }); text(g, ar, x + w - 34, y + 84, 56, { font: ARAB, align: 'right', color: AMBER }); }
  function numbers() {
    const [x, y, w, h] = REGION.numbers; g.fillStyle = '#10100f'; g.fillRect(x, y, w, h);
    const L = x + 56, R = x + w - 56, d = journey('direct', 0, 1), e = journey('express', 0, 1), l = journey('local', 0, 1);
    text(g, 'The promise: end to end in 20 minutes', L, y + 92, 46, { weight: 700 }); text(g, 'What 170 km in 20 minutes asks for, in km/h', L, y + 142, 30, { color: SOFT });
    const rows = [['Average needed, with no stops at all', 510, AMBER], ['Cruise needed, once you speed up and slow down', kmh(d.top), AMBER], ['L0 maglev, Japan (planned, not yet in service)', 505, SOFT], ['Fastest regular trains today', 350, PAPER], ['Haramain railway, Saudi Arabia', 300, PAPER]];
    rows.forEach(([t, v, c], i) => { const Y = y + 220 + i * 96; text(g, t, L, Y, 29, { color: PAPER, weight: 500 }); g.fillStyle = '#2b2824'; g.fillRect(L, Y + 16, R - L - 120, 26); g.fillStyle = c; g.fillRect(L, Y + 16, (R - L - 120) * v / 600, 26); text(g, String(v), R, Y + 40, 40, { align: 'right', weight: 700, color: c }); });
    const Y = y + 740; g.fillStyle = '#4a4239'; g.fillRect(L, Y - 34, R - L, 2); text(g, 'Marina to Eastern Terminus, 168 km', L, Y + 14, 32, { weight: 700 });
    [['Express, no stops', d], ['Express, 9 stations', e], ['Local, 49 stations 3.5 km apart', l]].forEach(([t, j], i) => { const q = Y + 74 + i * 58; text(g, t, L, q, 31); text(g, clockText(j.total), R - 230, q, 34, { align: 'right', weight: 700 }); text(g, `top ${kmh(j.top)}`, R, q, 30, { align: 'right', color: SOFT }); });
    text(g, 'Each express stop costs 60 s standing and about 140 s', L, Y + 268, 28, { color: SOFT }); text(g, 'of braking and speeding up again at 1 m/s².', L, Y + 304, 28, { color: SOFT });
    text(g, '9 million people / 49 stations = 184,000 each.', L, Y + 362, 28, { color: AMBER });
  }
  function map(n) {
    const [x, y, w, h] = REGION.map, L = x + 60, R = x + w - 60; g.fillStyle = '#10100f'; g.fillRect(x, y, w, h);
    text(g, 'The Line', L, y + 92, 46, { weight: 700 }); text(g, 'ذا لاين', R, y + 92, 50, { font: ARAB, align: 'right', weight: 700 }); text(g, `${Math.round(LENGTH / 1000)} km, 49 stations, 9 of them express`, L, y + 142, 30, { color: SOFT });
    // folded into seven rows of seven stations
    const X = i => L + 30 + (R - L - 60) * i / 6, Y = r => y + 236 + r * 118, P = k => { const r = Math.floor(k / 7), i = k % 7; return [X(r & 1 ? 6 - i : i), Y(r)]; };
    g.strokeStyle = '#7d7365'; g.lineWidth = 12; g.lineJoin = 'round'; g.beginPath(); for (let k = 0; k < 49; k++) { const [a, b] = P(k); k ? g.lineTo(a, b) : g.moveTo(a, b); } g.stroke();
    for (const s of STATIONS) { const [a, b] = P(s.n), me = s.n === n; g.beginPath(); g.arc(a, b, s.express ? 19 : 11, 0, 7); g.fillStyle = me ? AMBER : s.express ? PAPER : '#b9ad9c'; g.fill(); if (s.express) { g.beginPath(); g.arc(a, b, 9, 0, 7); g.fillStyle = '#10100f'; g.fill(); }
      if (me) { g.strokeStyle = AMBER; g.lineWidth = 6; g.beginPath(); g.arc(a, b, 29, 0, 7); g.stroke(); } text(g, String(s.n + 1), a, b - (me ? 38 : 28), 26, { align: 'center', weight: s.express ? 700 : 400, color: me ? AMBER : PAPER }); text(g, kmOf(s.n), a, b + 48, 19, { align: 'center', color: SOFT }); }
    const q = y + h - 56; g.fillStyle = AMBER; g.beginPath(); g.arc(L + 12, q - 10, 12, 0, 7); g.fill(); text(g, 'You are here', L + 38, q, 28); g.beginPath(); g.arc(L + 330, q - 10, 14, 0, 7); g.fillStyle = PAPER; g.fill(); text(g, 'Express and local', L + 358, q, 28); g.beginPath(); g.arc(L + 690, q - 10, 9, 0, 7); g.fillStyle = '#b9ad9c'; g.fill(); text(g, 'Local', L + 712, q, 28);
  }
  function draw(n) {
    if (n === shown) return; shown = n; const nm = stationName(n), [x, y, w, h] = REGION.name;
    g.fillStyle = '#14110e'; g.fillRect(x, y, w, h); text(g, nm.en, x + 60, y + 158, 118, { weight: 600 }); text(g, nm.ar, x + w - 60, y + 158, 124, { font: ARAB, align: 'right', weight: 600 });
    text(g, `km ${kmOf(n)}`, x + 62, y + 222, 40, { color: AMBER }); text(g, STATIONS[n].express ? 'Express and local trains' : 'Local trains', x + 230, y + 222, 40, { color: SOFT });
    wayfinding('lifts', icon.lift, 'Lifts to the city', 'مصاعد المدينة'); if (n === 0) wayfinding('escalator', icon.lift, 'Harbour above: use the lifts', ''); else wayfinding('escalator', icon.up, 'Canyon floor', 'أرض الوادي'); wayfinding('express', null, 'Express', 'السريع'); wayfinding('local', null, 'Local', 'المحلي');
    wayfinding('exit', icon.up, 'Railway station', 'محطة القطار');
    { const [x, y, w, h] = REGION.hub; g.fillStyle = '#14110e'; g.fillRect(x, y, w, h); icon.lift(g, x + 24, y + 22, 84); text(g, 'Lift transfer hub    Levels 0  100  200  300  400  500', x + 136, y + 84, 54, { weight: 600 }); text(g, 'محور المصاعد', x + w - 40, y + 86, 58, { font: ARAB, align: 'right', color: AMBER }); }
    for (let i = 1; i <= 4; i++) { const [x, y, w, h] = REGION['p' + i]; g.fillStyle = '#14110e'; g.fillRect(x, y, w, h); g.fillStyle = i === 2 || i === 3 ? AMBER : PAPER; g.beginPath(); g.arc(x + 128, y + 128, 104, 0, 7); g.fill(); text(g, String(i), x + 128, y + 186, 164, { align: 'center', weight: 700, color: INK }); }
    numbers(); map(n); S.t.needsUpdate = true;
  }
  /** Strips above the platform doors, one row per track: rows = [{ label, ar, due, here, next }]. */
  function departures(n, rows) {
    const key = n + rows.map(r => r.due).join(); if (key === stamp) return; stamp = key;
    rows.forEach((r, i) => { const y = i * 64; D.g.fillStyle = '#0c0d0e'; D.g.fillRect(0, y, 2048, 64); text(D.g, r.label, 24, y + 43, 32, { weight: 600 }); text(D.g, r.ar, 830, y + 43, 32, { font: ARAB, align: 'right' }); text(D.g, r.due, 860, y + 43, 32, { color: AMBER, weight: 600 }); diagram(D.g, 1130, 2010, y + 32, 9, { here: n }); });
    D.t.needsUpdate = true;
  }
  return { atlas: S.t, strips: D.t, draw, departures };
}

/** The display above the gangway in each car. */
export function cabinDisplay() {
  const S = surface(1280, 256), g = S.g; let last = '';
  return { texture: S.t,
    draw(i) {
      const key = [i.speed, i.elapsed, i.left, i.title, i.sub, Math.round(i.pos * 400)].join('|'); if (key === last) return; last = key;
      g.fillStyle = '#0a0d10'; g.fillRect(0, 0, 1280, 256);
      text(g, i.sub, 36, 52, 28, { color: SOFT }); text(g, i.title, 36, 112, 54, { weight: 600, max: 520 }); if (i.ar) text(g, i.ar, 36 + 480, 164, 40, { font: ARAB, align: 'right', color: AMBER });
      text(g, i.left, 36, 164, 32, { color: PAPER });
      text(g, String(i.speed), 838, 134, 124, { align: 'right', weight: 700 }); text(g, 'km/h', 852, 134, 34, { color: SOFT });
      text(g, 'Elapsed', 1000, 52, 28, { color: SOFT }); text(g, i.elapsed, 1000, 112, 56, { weight: 700, color: i.late ? AMBER : GREEN }); text(g, 'promised 20:00', 1000, 160, 30, { color: SOFT });
      diagram(g, 40, 1240, 222, 9, { next: i.next, pos: i.pos }); S.t.needsUpdate = true;
    } };
}
