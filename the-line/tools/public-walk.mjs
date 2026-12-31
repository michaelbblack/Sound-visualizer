#!/usr/bin/env node
// Proves the public realm can be walked: flood-fills every ground of every bay variant with the
// same rules as core/player.js and core/chunks.js, then checks real neighbours along the line.
//   node tools/public-walk.mjs [--with=buildings]   (adds other builders' floors and walls)
import { register } from 'node:module'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), url = p => pathToFileURL(path.join(root, p)).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){ if(s==='three') return n('${url('vendor/three/three.module.min.js')}',c); if(s.startsWith('three/addons/')) return n('${url('vendor/three/jsm')}/'+s.slice(13),c); return n(s,c); }`), import.meta.url);
const el = () => ({ addEventListener() {}, removeEventListener() {}, getContext: () => new Proxy({}, { get: (t, k) => k in t ? t[k] : (t[k] = () => ({ width: 10, addColorStop() {}, data: [] })), set: (t, k, v) => (t[k] = v, true) }), style: {} });
globalThis.document = { createElement: el, createElementNS: el }; globalThis.window = globalThis;
const warn = console.warn; console.warn = () => {}; console.error = () => {};
const pub = await import(url('js/world/public.js')), { plan, variantOf, VARIANTS } = await import(url('js/layout.js')), { BAYS, kindOf } = await import(url('js/config.js'));
const extra = [], arg = process.argv.find(a => a.startsWith('--with='));
if (arg) for (const n of arg.slice(7).split(',')) { const m = await import(url(`js/world/${n}.js`)); extra.push(m.buildVariant ? m : await m.create({ q: { density: 1, lod: [1, 4, 14, 58] }, chunks: { extraGround: [], extraSolid: [] }, on() {}, U: {}, systems: {} })); }
console.warn = warn;

const STEP = .5, R = .35, H = 1.7, cache = new Map();
function level(v, kind, k) {                    // floors and obstacles of one ground, bucketed for speed
  const id = `${v}|${kind}`; if (!cache.has(id)) { const ps = [pub, ...extra].map(b => b.buildVariant?.(v, 0, kind)).filter(Boolean); cache.set(id, { walk: ps.flatMap(p => p.walk || []), solid: ps.flatMap(p => p.solid || []) }); }
  const e = cache.get(id), y = k * 100, near = (a, b) => b > y - 5 && a < y + 12; e[k] ??= (() => {
    const walk = e.walk.filter(w => near(Math.min(w.y, w.y1 ?? w.y), Math.max(w.y, w.y1 ?? w.y))), solid = e.solid.filter(s => near(s.y0, s.y1)), cell = new Map();
    for (const s of solid) for (let i = Math.floor((s.x0 - R) / 4); i <= Math.floor((s.x1 + R) / 4); i++) for (let j = Math.floor((s.z0 - R) / 4); j <= Math.floor((s.z1 + R) / 4); j++) { const q = i + ',' + j; (cell.get(q) || cell.set(q, []).get(q)).push(s); }
    return { walk, cell }; })(); return e[k];
}
const ground = (L, v, kind, x, z, y) => { let best = null; for (const w of L.walk) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) { const h = w.y1 === undefined ? w.y : w.y + (w.y1 - w.y) * (w.axis === 'z' ? (z - w.z0) / (w.z1 - w.z0) : (x - w.x0) / (w.x1 - w.x0)); if (h <= y + .55 && (best === null || h > best)) best = h; } const f = pub.groundHeight(v, kind, x, z, y + .55); return f != null && f <= y + .55 && (best === null || f > best) ? f : best; };
const blocked = (L, x, y, z) => { for (const s of L.cell.get(Math.floor(x / 4) + ',' + Math.floor(z / 4)) || []) if (x > s.x0 - R && x < s.x1 + R && z > s.z0 - R && z < s.z1 + R && y + H > s.y0 && y + .45 < s.y1) return true; return false; };
/** Flood over consecutive bays [{v, kind}] at ground k from (x,z) in the first; returns reached(b, x, z) */
function flood(bays, k, x0, z0) {
  const nx = 280 * bays.length, nz = 390, seen = new Float32Array(nx * nz).fill(NaN), Ls = bays.map(b => level(b.v, b.kind, k)), q = []; const X = i => i * STEP + .25, Z = j => -97.25 + j * STEP;
  const at = (i, j, y) => { const b = Math.floor(i / 280), x = X(i % 280) - 70, z = Z(j), B = bays[b]; if (blocked(Ls[b], x, y, z)) return null; const g = ground(Ls[b], B.v, B.kind, x, z, y); return g == null || g < y - 1.2 ? null : g; };
  const s = [Math.round((x0 + 70 - .25) / STEP), Math.round((z0 + 97.25) / STEP)], g0 = at(...s, k * 100 + .2); if (g0 == null) return null; seen[s[0] * nz + s[1]] = g0; q.push(s);
  while (q.length) { const [i, j] = q.pop(), y = seen[i * nz + j]; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = i + a, n = j + b; if (m < 0 || m >= nx || n < 0 || n >= nz || !Number.isNaN(seen[m * nz + n])) continue; const g = at(m, n, y); if (g != null) { seen[m * nz + n] = g; q.push([m, n]); } } }
  let area = 0; for (const h of seen) if (h === h) area++;
  return { area: area * STEP * STEP, reached: (b, x, z, r = 1) => { for (let i = Math.floor((x - r + 70) / STEP); i <= (x + r + 70) / STEP; i++) for (let j = Math.floor((z - r + 97.25) / STEP); j <= (z + r + 97.25) / STEP; j++) if (i >= 0 && i < 280 && j >= 0 && j < nz && !Number.isNaN(seen[(b * 280 + i) * nz + j])) return true; return false; } };
}
let bad = 0; const need = (ok, what) => { if (!ok) { bad++; if (bad < 40) console.log('  FAIL', what); } };
function check(bays, k, name) {
  const f = flood(bays, k, -69.5, 36.5); if (!f) return need(false, name + ' no start'), 0;
  bays.forEach(({ v, kind }, b) => { const p = plan(v);
    for (const s of [-1, 1]) { for (const x of [-69.5, -40, 0, 40, 69.5]) need(f.reached(b, x, s * 36.8), `${name} bay+${b} boulevard x=${x} side ${s}`); need(f.reached(b, 0, s * 42.5, 1.5), `${name} bay+${b} lift lobby ${s}`);
      if (k === 5) for (const x of [-69.5, 0, 69.5]) { need(f.reached(b, x, s * 93), `${name} roof edge`); need(f.reached(b, x, s * 65), `${name} roof middle`); } }
    if (k) for (const q of p.bridges) if (q.level === k) for (const z of [-24, 0, 24]) need(f.reached(b, q.x - q.w / 2 + 1, z, 1.5) || f.reached(b, q.x, z, 1.5), `${name} bridge x=${q.x.toFixed(0)} z=${z}`);
    for (const q of p.portals) if (q.level === k) need(f.reached(b, (q.x0 + q.x1) / 2, q.side * 95, 2), `${name} gallery x=${q.x0.toFixed(0)}`);
    if (!k && kind === 'std') { for (const q of p.footbridges) need(f.reached(b, q.x, 0, .4), `${name} footbridge`); for (const s of [-1, 1]) for (const x of [-60, -30, 30, 60]) need(f.reached(b, x, s * pub.pathAt(v, s, x), 1), `${name} garden path`); } });
  return f.area;
}
for (const kind of ['std', 'harbour']) for (let v = 0; v < VARIANTS; v++) { const a = []; for (let k = kind === 'harbour' ? 1 : 0; k <= 5; k++) a.push(Math.round(check([{ v, kind }], k, `${kind} v${v} L${k}`))); if (kind === 'std') console.log(`variant ${String(v).padStart(2)}: reachable m2 per ground ${a.join(' ')}`); }
let pairs = 0; const done = new Set(); for (let i = 3; i < BAYS - 1; i++) { const a = { v: variantOf(i), kind: kindOf(i) }, b = { v: variantOf(i + 1), kind: kindOf(i + 1) }, id = JSON.stringify([a, b]); if (done.has(id)) continue; done.add(id); }
for (const id of done) { const bays = JSON.parse(id); pairs++; for (let k = bays.some(b => b.kind === 'harbour') ? 1 : 0; k <= 5; k++) { if (process.argv.includes('--quick') && pairs % 9) continue; const seam = [0, 1].map(b => bays[b]); check(seam, k, `pair v${bays[0].v}-v${bays[1].v} L${k}`); } }
console.log(`${done.size} distinct neighbouring pairs along ${BAYS - 3} bays; ${bad ? bad + ' failures' : 'all grounds, bridges, galleries and seams connect'}`);
process.exit(bad ? 1 : 0);
