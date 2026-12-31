// Public realm: bilingual wayfinding. Totem bodies belong to the variant; the
// words and numbers differ per bay and are quads into one shared glyph atlas.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { BAY, isStation, isExpress, hasShuttleStop, kindOf, moduleAt, BAYS } from '../config.js';
import { Kit } from './public-kit.js';

const LATIN = '"Avenir Next","Segoe UI","Helvetica Neue",Inter,"DejaVu Sans",Arial,sans-serif', ARABIC = '"Geeza Pro","Segoe UI","Noto Kufi Arabic","Noto Sans Arabic","DejaVu Sans",Tahoma,Arial,sans-serif';
const WORDS = {
  level: 'Level', module: 'Module', core: 'Core', park: 'Park', station: 'Station', marina: 'Marina', lifts: 'Lifts', shuttle: 'Shuttle', roof: 'Roof', floor: 'Canyon floor', express: 'Express', m: 'm', km: 'km', dot: '.', coast: 'to the coast', inland: 'inland', here: 'this level', below: 'below, take a lift',
  aLevel: 'المستوى', aModule: 'الوحدة', aCore: 'النواة', aPark: 'الحديقة', aStation: 'المحطة', aMarina: 'المرسى', aLifts: 'المصاعد', aShuttle: 'المكوك', aRoof: 'السطح', aFloor: 'أرض الوادي', up: '↑', down: '↓', left: '←', right: '→',
};
let atlas = null;
function glyphs() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), uv = {}, H = 84; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  let x = 6, y = 0; const put = (key, text, font) => { g.font = font; const w = Math.ceil(g.measureText(text).width) + 10; if (x + w > 1020) { x = 6; y += H; } g.textAlign = 'left'; g.direction = /[\u0600-\u06ff]/.test(text) ? 'rtl' : 'ltr'; g.textAlign = g.direction === 'rtl' ? 'right' : 'left'; g.fillText(text, g.direction === 'rtl' ? x + w - 5 : x + 5, y + 60); uv[key] = { u0: x / 1024, u1: (x + w) / 1024, v0: 1 - (y + H - 2) / 1024, v1: 1 - (y + 2) / 1024, w: w / (H - 4) }; x += w + 4; };
  for (let i = 0; i < 10; i++) { put('' + i, '' + i, `600 58px ${LATIN}`); put('a' + i, String.fromCharCode(0x660 + i), `600 58px ${ARABIC}`); }
  for (const k in WORDS) put(k, WORDS[k], `600 50px ${/[\u0600-\u06ff]/.test(WORDS[k]) ? ARABIC : LATIN}`);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  // reversed depth: nearer is larger, so the offset that lifts a sign off its board is positive
  const material = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6, transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }), 'pb-sign', {
    uniforms: { tGlyph: { value: t } }, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: 'varying vec4 vEx; uniform sampler2D tGlyph;',
    color: 'diffuseColor.a=smoothstep(.25,.7,texture2D(tGlyph,vEx.xy).r); if(diffuseColor.a<.01) discard;', emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vColor.a*(.25+lnArt(vWP)*1.6);' });
  return atlas = { uv, mats: { sign: { material, extra: true, color: true, cast: false, order: 3 } } };
}
/** Slim double-sided totem, faces towards -x and +x */
export function totem(K, solid, x, y, z) { K.box('dark', x - .07, x + .07, y, y + 2.55, z - .48, z + .48, 'y'); K.box('bronze', x - .09, x + .09, y, y + .16, z - .5, z + .5, 'y'); K.box('bronze', x - .075, x + .075, y + 2.55, y + 2.58, z - .485, z + .485); solid?.push({ x0: x - .1, x1: x + .1, z0: z - .5, z1: z + .5, y0: y, y1: y + 2.6 }); }

const digits = (n, pad = 0) => [...String(n).padStart(pad, '0')], ar = d => d.map(c => c === '.' ? 'dot' : 'a' + c), la = d => d.map(c => c === '.' ? 'dot' : c);
export function buildSigns(i) {
  const { uv, mats } = glyphs(), K = new Kit(mats), harbour = kindOf(i) === 'harbour';
  // a line of glyphs of height h; place(u, v) maps metres along / up to a point
  const width = (keys, h) => keys.reduce((a, k) => a + uv[k].w * h * .92, 0);
  const line = (keys, h, u, v, place, align = 0) => { let a = u - (align === 1 ? width(keys, h) : align === .5 ? width(keys, h) / 2 : 0); for (const k of keys) { const q = uv[k], b = a + q.w * h; K.quad('sign', [place(a, v), place(b, v), place(b, v + h), place(a, v + h)], [[q.u0, q.v0, 0, 0], [q.u1, q.v0, 0, 0], [q.u1, q.v1, 0, 0], [q.u0, q.v1, 0, 0]]); a += q.w * h * .92; } };
  const mod = moduleAt(i * BAY), core = i, west = Math.max(0, i - 6) * .14; let sw = i, se = i; while (sw > 5 && !isStation(sw)) sw--; while (se < BAYS - 1 && !isStation(se)) se++;
  const km = n => n < 1 ? [...la(digits(Math.round(n * 1000 / 10) * 10)), 'm'] : [...la(digits(n.toFixed(1))), 'km'];
  for (let k = harbour ? 1 : 0; k <= 5; k++) for (const s of [-1, 1]) for (const x of [-12.2, 12.2]) for (const f of [-1, 1]) {
    // f: the face normal. A reader of the -x face looks inland (+x) and has +z on the right
    const z0 = s * 38.9, P = (u, v) => [x + f * .078, k * 100 + v, z0 - f * u * 1];
    K.tint(0xf3efe6, .8); line(la(digits(k * 100)), .36, -.43, 2.06, P); line(['m'], .2, -.43 + width(la(digits(k * 100)), .36) + .02, 2.11, P); K.tint(0xd9b48a, .8); line([k === 5 ? 'aRoof' : k ? 'aLevel' : 'aFloor'], .135, .43, 1.925, P, 1); line([k === 5 ? 'roof' : k ? 'level' : 'floor'], .12, -.42, 1.935, P);
    K.tint(0xf3efe6, .55); const row = (v, l, n, a) => { line([l], .115, -.42, v, P); line(la(digits(n, 3)), .13, .0, v, P); line(ar(digits(n)), .12, .43, v - .005, P, 1); }; row(1.74, 'module', mod); row(1.58, 'core', core); K.tint(0xd9b48a, .5); 
    const inland = f < 0, go = (v, arrow, l, a, dist) => { K.tint(0xd9b48a, .8); line([arrow], .15, -.44, v, P); K.tint(0xf3efe6, .6); line([l], .125, -.28, v + .01, P); line([a], .125, .43, v + .01, P, 1); if (dist) { K.tint(0xb9b2a4, .45); line(dist, .095, -.28, v - .095, P); } };
    const coreAhead = (x < 0) === inland; go(1.26, coreAhead ? 'up' : 'down', 'lifts', 'aLifts'); go(.98, inland ? 'down' : 'up', 'marina', 'aMarina', km(west));
    const dE = (se - i) * .14, dW = (i - sw) * .14, east = !isStation(sw) || isStation(se) && dE < dW, d = Math.min(...[isStation(se) ? dE : 99, isStation(sw) ? dW : 99]); if (d < 90) go(.7, d === 0 ? 'down' : east === inland ? 'up' : 'down', 'station', 'aStation', d ? km(d) : ['below']);
    if (k > 0 && k < 5) { let n = i; while (!hasShuttleStop(n)) n++; go(.42, n === i ? 'left' : inland ? 'up' : 'down', 'shuttle', 'aShuttle', n === i ? ['here'] : km((n - i) * .14)); }
  }
  // height above the floor, set in the paving in front of the lifts, read when facing them
  for (let k = harbour ? 1 : 0; k <= 5; k++) for (const s of [-1, 1]) { const P = (u, v) => [-s * u, k * 100 + .02, s * (36.4 - v)].map((q, j) => j === 2 ? s * (36.2 + v) : q); K.tint(k % 2 ? 0x2c2925 : 0x3a2f26, 0); line(la(digits(k * 100)), 2.3, 0, .3, P, .5); }
  return { meshes: K.meshes() };
}
