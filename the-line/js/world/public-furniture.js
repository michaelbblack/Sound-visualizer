import { Kit } from './public-kit.js';
import { leafCard } from './public-edges.js';
// Public realm: street furniture, market stalls, play equipment and roof pavilions.
// Every function draws into a Kit at bay-local (x, y, z); rot turns the piece about y.
// Unrotated pieces face +z. solid collects walking obstacles (null when not needed).
const C = { terracotta: 0xb0613c, sand: 0xd9c3a0, cream: 0xefe7d8, sage: 0x7f8f6c, teal: 0x3f7f80, char: 0x2b2c2e, rust: 0x8a4a2a, ochre: 0xc79743, rose: 0xb8707a, pv: 0x0d1626 };
const CLOTH = [C.cream, C.terracotta, C.sand, C.sage, C.ochre, C.cream];

function block(solid, x, y, z, hx, hz, h, rot = 0) { if (!solid) return; const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), a = hx * c + hz * s, b = hx * s + hz * c; solid.push({ x0: x - a, x1: x + a, z0: z - b, z1: z + b, y0: y, y1: y + h }); }

/** Timber slats running along x, top at y + .06 */
export function slats(K, x0, x1, z0, z1, y) { if (z0 > z1) [z0, z1] = [z1, z0]; const n = Math.max(2, Math.round((z1 - z0) / .24)), p = (z1 - z0) / n; for (let i = 0; i < n; i++) K.box('timber', x0, x1, y, y + .05, z0 + i * p + .008, z0 + (i + 1) * p - .008, i && i < n - 1 ? 'yzZ' : 'y'); }

export function bench(K, solid, x, y, z, rot = 0, len = 2.4) {
  block(solid, x, y, z, len / 2, .34, .85, rot); K.stamp('bench' + len, x, y, z, rot, k => benchPiece(k, len));
}
function benchPiece(K, len) {
  const h = len / 2; slats(K, -h, h, -.24, .24, .4);
  for (const e of [-h + .35, h - .35]) { K.box('bronze', e - .03, e + .03, 0, .4, -.2, .2, 'y'); K.bar('bronze', [e, .4, -.24], [e, .86, -.36], .05, .03); }
  for (const [a, b] of [[.55, .66], [.7, .81]]) K.box('timber', -h, h, a, b, -.32 - (a - .5) * .25, -.285 - (a - .5) * .25);
}
export function pot(K, solid, x, y, z, s = 1) { block(solid, x, y, z, .55 * s, .55 * s, .8 * s); K.stamp('pot' + s, x, y, z, 0, k => potPiece(k, 0, 0, 0, s)); }
const GREEN = [0x4c5e33, 0x5f7040, 0x68785a, 0x7c8c48];
function potPiece(K, x, y, z, s) { K.lathe('white', x, z, [[.38 * s, y], [.56 * s, y + .3 * s], [.6 * s, y + .75 * s], [.5 * s, y + .72 * s]], 9); K.lathe('soil', x, z, [[.52 * s, y + .7 * s], [0, y + .71 * s]], 9);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, q = i % 3 ? 1 : 1.25; leafCard(K, x + Math.cos(a) * .22 * s, y + (.95 + .1 * (i % 4)) * s, z + Math.sin(a) * .22 * s, Math.cos(a), .35 + (i % 3) * .3, Math.sin(a), 1.05 * s * q, .95 * s * q, i * 1.3, GREEN[i & 3]); }
}
/** Lamp post, 4.4 m: a slender bronze mast with a shaded disc on an arm. low: a 3 m roof post with a glowing head */
export function lamp(K, solid, x, y, z, low = false, lod = 0) { const s = Math.sign(z) || 1; block(solid, x, y, z, .14, .14, 4); K.stamp('lamp' + low + s + lod, x, y, z, 0, k => lampPiece(k, s, low, lod)); }
function lampPiece(K, s, low, lod) {
  if (lod > 1) { const h = low ? 3 : 4.35, o = low ? 0 : -s * 1.05; K.box('bronze', -.06, .06, 0, h, -.06, .06, 'yY'); K.box('lamp', -.2, .2, h - .06, h + .04, o - .2, o + .2, 'Y'); return; }
  const seg = lod ? 4 : 7;
  if (low) { K.lathe('bronze', 0, 0, [[.12, 0], [.06, .25], [.05, 2.7]], seg); K.lathe('lamp', 0, 0, [[.13, 2.7], [.15, 3.02]], seg + 1); K.lathe('bronze', 0, 0, [[.3, 3.02], [.3, 3.08], [0, 3.14]], seg + 2); K.lathe('lamp', 0, 0, [[.13, 3.015], [.29, 3.018]], seg + 2); return; }
  K.lathe('bronze', 0, 0, [[.13, 0], [.06, .3], [.045, 4.4]], seg); K.box('bronze', -.03, .03, 4.33, 4.39, 0, -s * 1.1); K.lathe('bronze', 0, -s * 1.05, [[.29, 4.29], [.29, 4.36], [.05, 4.42]], seg + 2); K.lathe('lamp', 0, -s * 1.05, [[0, 4.295], [.26, 4.3]], seg + 2);
}
export function bollard(K, x, y, z) { K.stamp('bollard', x, y, z, 0, k => bollardPiece(k, 0, 0, 0)); }
function bollardPiece(K, x, y, z) { K.lathe('bronze', x, z, [[.08, y], [.08, y + .6]], 6); K.lathe('lamp', x, z, [[.075, y + .6], [.075, y + .76]], 6); K.lathe('bronze', x, z, [[.09, y + .76], [.09, y + .81], [0, y + .82]], 6); }
/** Coin-free telescope at the railing; s = direction pointing away from the canyon */
export function scope(K, solid, x, y, z, s) { block(solid, x, y, z, .2, .25, 1.5); K.stamp('scope', x, y, z, s > 0 ? Math.PI : 0, scopePiece); }
/** A mounted viewer looking towards +z, 1.35 m high: turned foot and column, a yoke, a flared twin barrel with eyecups */
function scopePiece(K) {
  K.lathe('dark', 0, 0, [[.23, 0], [.23, .03], [.10, .07], [.055, .16], [.045, .95], [.07, 1.0], [.07, 1.06], [0, 1.07]], 10);
  K.lathe('bronze', 0, 0, [[.062, .88], [.062, .95]], 10); for (const e of [-1, 1]) K.box('dark', e * .15 - .012, e * .15 + .012, 1.03, 1.34, -.045, .045); K.box('dark', -.16, .16, 1.03, 1.06, -.045, .045);
  const tube = (m, x, r0, z0, r1, z1, n = 8) => { const p = (a, r, z) => [x + Math.cos(a) * r, 1.29 + Math.sin(a) * r - z * .05, z]; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; K.quad(m, [p(a, r0, z0), p(b, r0, z0), p(b, r1, z1), p(a, r1, z1)]); } };
  for (const e of [-.066, .066]) { tube('dark', e, .038, -.30, .038, -.22); tube('light', e, .045, -.22, .055, .06); tube('light', e, .055, .06, .072, .30); tube('dark', e, .072, .30, .078, .34); tube('dark', e, .078, .34, .001, .325); tube('dark', e, .001, -.295, .038, -.30); }
  K.box('dark', -.05, .05, 1.27, 1.35, -.12, .12);
}
/** Clumps of bending grass along a strip from a to b (x) at z, w deep: tapering two-sided blades, some with pale plumes */
export function grasses(K, r, a, b, z, w, y, tall = .8, step = .5) {
  if (Kit.lite) step *= 1.5;
  const cols = [0x868b52, 0xa39c62, 0x6c7c48, 0xb8ae7a, 0x939766], n = Math.max(1, Math.round((b - a) / step));
  for (let i = 0; i < n; i++) { const cx = a + (i + r()) * (b - a) / n, cz = z + r.range(-.4, .4) * w, H = tall * r.range(.65, 1.15), col = r.pick(cols), m = Kit.lite ? 7 : 12, sp = r();
    K.stamp('grass' + col + m + (i & 3), cx, y, cz, sp * 6.28, k => { for (let j = 0; j < m; j++) { const t = j / m * 6.2832 + (i & 3), c = Math.cos(t), s = Math.sin(t), q = .5 + .5 * Math.sin(j * 7.3 + (i & 3) * 2.1), bend = .22 + .34 * q, h = .72 + .3 * (1 - q), g = .03, P = (d, h2, e) => [c * d - s * e, h2, s * d + c * e];
      k.tint(col); k.quad('paint', [P(.03, 0, -g), P(.03, 0, g), P(bend * .45, h * .66, g * .9), P(bend * .45, h * .66, -g * .9)]); if (j % 3 === 0) k.tint(0xc9b78c); k.quad('paint', [P(bend * .45, h * .66, -g * .9), P(bend * .45, h * .66, g * .9), P(bend, h, g * .25), P(bend, h, -g * .25)]); } }, H, H, H); }
}
/** Long low trough of grasses and small shrubs along x */
export function trough(K, solid, r, x0, x1, z0, z1, y, h, mat = 'bronze', tall = .8, step = .5) {
  K.box(mat, x0, x1, y, y + h, z0, z1, 'y'); K.flat('soil', x0 + .05, x1 - .05, z0 + .05, z1 - .05, y + h + .006); if (solid) solid.push({ x0, x1, z0, z1, y0: y, y1: y + h + .3 });
  const w = z1 - z0, zc = (z0 + z1) / 2; grasses(K, r, x0 + .15, x1 - .15, zc, w * .8, y + h - .02, tall, step);
  for (let x = x0 + .5; x < x1 - .4; x += r.range(.9, 2.2)) leafCard(K, x, y + h + .22, zc + r.range(-.2, .2) * w, r.range(-1, 1), .5, r.range(-1, 1), r.range(.8, 1.2), r.range(.6, .9), r() * 6, GREEN[r.int(0, 3)]);
}
/** Backless timber bench on two bronze blades with a light line under its edge; seat .46 high */
export function slab(K, solid, x, y, z, len) { block(solid, x, y, z, len / 2, .3, .5); const h = len / 2; K.box('timber', x - h, x + h, y + .38, y + .46, z - .3, z + .3); K.box('dark', x - h + .1, x + h - .1, y + .3, y + .38, z - .2, z + .2); K.box('lamp', x - h + .15, x + h - .15, y + .33, y + .36, z - .23, z + .23, 'yY'); for (const e of [-1, 0, 1]) K.box('bronze', x + e * (h - .6) - .04, x + e * (h - .6) + .04, y, y + .3, z - .24, z + .24, 'yY'); }
/** Shade over the roof promenade: a leaning timber screen carried on one row of bronze posts, reaching out over the walk. s: side of z */
export function shade(K, solid, x, y, s, len, lod) {
  const h = len / 2, zp = s * 32.6, z0 = 27.7, z1 = 33.6, Y = d => y + 3.35 + (d - z0) * .06;
  if (!lod) for (const e of [-1, 0, 1]) { const a = x + e * (h - .9); K.bar('bronze', [a, y, zp], [a, Y(32.6), zp], .1); K.bar('bronze', [a, y + 1.9, zp], [a, Y(30) - .1, s * 30], .06); K.bar('bronze', [a, Y(z0) - .06, s * z0], [a, Y(z1) - .06, s * z1], .07, .16); block(solid, a, y, zp, .08, .08, 3); }
  for (const d of [z0, 30.2, z1]) K.bar('bronze', [x - h, Y(d) + .03, s * d], [x + h, Y(d) + .03, s * d], .07, .13);
  const n = lod ? 5 : Math.round(len / .62); for (let i = 0; i <= n; i++) { const a = x - h + len * i / n, w = lod ? len / 12 : .3; K.bar('timber', [a, Y(z0) + .15, s * z0], [a, Y(z1) + .15, s * z1], w, .05); }
  if (!lod) K.bar('lamp', [x - h + .3, Y(30.2) - .06, s * 30.2], [x + h - .3, Y(30.2) - .06, s * 30.2], .05, .03);
}
function umbrella(K, x, y, z, col, lod, R = 1.55) { K.stamp('umb' + col + '|' + lod + '|' + R, x, y, z, 0, k => umbrellaPiece(k, 0, 0, 0, col, lod, R)); }
function umbrellaPiece(K, x, y, z, col, lod, R) {
  const n = lod ? 6 : 8; if (!lod) { K.tint(C.cream); K.lathe('paint', x, z, [[.028, y], [.028, y + 2.65]], 5); K.lathe('dark', x, z, [[.26, y], [.26, y + .06], [0, y + .07]], 8); }
  K.tint(col); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, r, h) => [x + Math.cos(t) * r, y + h, z + Math.sin(t) * r]; K.quad('paint', [p(a, R, 2.22), p((a + b) / 2, R * .96, 2.24), p(b, R, 2.22), p(b, .02, 2.72)]); K.quad('paint', [p(a, R, 2.06), p(b, R, 2.06), p(b, R, 2.22), p(a, R, 2.22)]); }
}
function chair(K, x, y, z, rot, col) { K.stamp('chair' + col, x, y, z, rot, k => chairPiece(k, col)); }
function chairPiece(K, col) { K.tint(col); K.box('paint', -.21, .21, .43, .46, -.21, .21); K.box('paint', -.21, .21, .62, .84, -.235, -.21); for (const [a, b] of [[-.19, -.19], [.19, -.19], [-.19, .19], [.19, .19]]) { const h = b < 0 ? .84 : .43; K.quad('dark', [[a - .014, 0, b - .014], [a + .014, 0, b + .014], [a + .014, h, b + .014], [a - .014, h, b - .014]]); K.quad('dark', [[a - .014, 0, b + .014], [a + .014, 0, b - .014], [a + .014, h, b - .014], [a - .014, h, b + .014]]); } }
/** Tables, chairs and parasols filling 2w by 2d */
export function cafe(K, solid, r, x, y, z, w, d, lod = 0) {
  const n = Math.max(1, Math.floor(w / 3.1)), m = d > 4 ? 2 : 1, col = r.pick(CLOTH), seat = r.pick([C.char, C.terracotta, C.cream, C.teal, C.sage]);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const cx = x + (i - (n - 1) / 2) * w / n + r.range(-.25, .25), cz = z + (m > 1 ? (j - .5) * 2.8 : 0) + r.range(-.3, .3);
    if (r.chance(.75)) umbrella(K, cx, y, cz, col, lod); if (lod) continue;
    const top = r.chance(.5) ? 'white' : 'timber'; K.stamp('table' + top, cx, y, cz, 0, k => { k.lathe(top, 0, 0, [[.38, .71], [.4, .74], [0, .745]], 9); k.lathe('dark', 0, 0, [[.2, 0], [.03, .04], [.03, .71]], 6); });
    const a0 = r() * 3, k = Kit.lite ? 2 : r.int(2, 4); for (let q = 0; q < k; q++) { const a = a0 + q * 6.2832 / k + r.range(-.15, .15), R = r.range(.62, .82); chair(K, cx + Math.sin(a) * R, y, cz + Math.cos(a) * R, a + Math.PI, seat); }
    if (r.chance(.6)) { K.tint(C.cream); K.lathe('paint', cx + .12, cz + .08, [[.03, y + .745], [.04, y + .83]], 6); }
    block(solid, cx, y, cz, .5, .5, .8); }
}
/** Small pavilion: timber drum with a counter, shelves and a thin oversailing roof */
function kiosk(K, solid, r, x, y, z, rot, lod) {
  const w = 1.9, d = 1.15, h = 2.75, col = r.pick([C.rust, C.sage, C.teal, C.sand]); K.at(x, y, z, rot);
  K.tint(col); K.box('timber', -w, w, 0, 1.02, -d, d, 'y'); K.box('white', -w - .12, w + .12, 1.02, 1.08, .75, d + .25); K.box('timber', -w, w, 1.02, h, -d, -d + .12); for (const e of [-1, 1]) K.box('timber', e * w - .06, e * w + .06, 1.02, h, -d, d * .35);
  K.box('white', -w - .55, w + .55, h, h + .14, -d - .3, d + 1.05); K.box('lamp', -w + .2, w - .2, h - .03, h, -.2, -.05); K.box('lamp', -w - .4, w + .4, h - .015, h, d + .8, d + .84);
  if (!lod) { for (const yy of [1.45, 1.85, 2.25]) { K.box('timber', -w + .1, w - .1, yy, yy + .03, -d + .12, -d + .42); for (let i = 0; i < 7; i++) { K.tint([C.cream, C.terracotta, C.teal, C.ochre, C.char, C.rose][r.int(0, 5)]); const a = -w + .2 + i * .5, q = r.range(.05, .09); K.box('paint', a, a + q * 4, yy + .03, yy + .03 + r.range(.12, .28), -d + .18, -d + .18 + q * 2, 'y'); } }
    K.box('light', -1.3, -.6, 1.08, 1.5, .1, .6); K.box('dark', .4, .75, 1.08, 1.4, .3, .5); for (let i = -2; i <= 2; i++) { K.box('dark', i * .72 - .02, i * .72 + .02, 0, .68, 1.85, 1.89); K.tint(C.char); K.lathe('paint', i * .72, 1.87, [[.17, .68], [.18, .73], [0, .74]], 8); } }
  K.reset(); block(solid, x, y, z, w, d + .1, h, rot);
}
function stall(K, solid, r, x, y, z, rot, lod) {
  const w = 1.35, d = .85, col = r.pick(CLOTH); K.at(x, y, z, rot);
  for (const a of [-w, w]) for (const [b, h] of [[-d, 2.75], [d, 2.35]]) K.box('timber', a - .04, a + .04, 0, h, b - .04, b + .04, 'yY');
  const n = lod ? 1 : 7; for (let i = 0; i < n; i++) { K.tint(i % 2 ? C.cream : col); const a = -w - .15 + (2 * w + .3) * i / n, b = -w - .15 + (2 * w + .3) * (i + 1) / n; K.quad('paint', [[a, 2.78, -d - .1], [a, 2.28, d + .45], [b, 2.28, d + .45], [b, 2.78, -d - .1]]); K.quad('paint', [[a, 2.28, d + .45], [a, 2.08, d + .47], [b, 2.08, d + .47], [b, 2.28, d + .45]]); }
  K.box('timber', -w, w, .78, .84, -.5, d); K.tint(C.sand); K.box('paint', -w, w, .1, .78, d - .05, d - .01); K.box('lamp', -w, w, 2.33, 2.36, .5, .53);
  if (!lod) for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { const a = -w + .06 + i * .53, b = -.42 + j * .62; K.box('timber', a, a + .48, .84, .95, b, b + .55, 'y'); const f = r.pick([0xb5452a, 0xd08a2a, 0x7d9a3c, 0xc9b13a, 0x6b2f3a, 0xd9cfae, 0x8b5a34]); for (let q = 0; q < 3; q++) { K.tint(f); K.rock('paint', a + .1 + (q % 3) * .14, .96 + r.range(0, .05), b + .13 + Math.floor(q / 3) * .22 + (q % 2) * .05, .15, .12, .22, q, 0); } }
  K.reset(); block(solid, x, y, z, w + .05, d, 1, rot);
}
function bikes(K, solid, r, x, y, z, n) {
  for (let i = 0; i < n; i++) { const a = x + (i - (n - 1) / 2) * .85; K.stamp('hoop', a, y, z, 0, k => { k.bar('dark', [0, 0, -.35], [0, .78, -.35], .04); k.bar('dark', [0, .78, -.35], [0, .78, .35], .04); k.bar('dark', [0, .78, .35], [0, 0, .35], .04); });
    if (r.chance(Kit.lite ? .45 : .78)) { const f = r.chance(.6) ? bike : scooter, col = r.pick([C.terracotta, C.cream, C.teal, C.char, C.ochre]); K.stamp(f.name + col, a + .22, y, z, r.chance(.5) ? 0 : Math.PI, k => f(k, 0, 0, 0, col, 0)); } }
  block(solid, x, y, z, n * .42, .75, 1);
}
function wheel(K, z, R) { const n = R > .2 ? 10 : 6; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, q, x) => [x, R + Math.sin(t) * q, z + Math.cos(t) * q]; K.quad('dark', [p(a, R * .88, .012), p(b, R * .88, .012), p(b, R, .012), p(a, R, .012)]); K.quad('dark', [p(a, R, -.018), p(b, R, -.018), p(b, R, .018), p(a, R, .018)]); } }
function bike(K, x, y, z, col, rot) { K.at(x, y, z, rot).tint(col); wheel(K, -.52, .33); wheel(K, .52, .33); const b = (p, q, w = .035) => K.bar('paint', [0, ...p], [0, ...q], w); b([.33, -.52], [.32, -.08]); b([.32, -.08], [.82, -.2]); b([.33, -.52], [.74, -.18]); b([.32, -.08], [.78, .36]); b([.74, -.18], [.84, .36]); b([.33, .52], [.95, .34]); K.box('dark', -.07, .07, .86, .91, -.34, -.08); K.bar('dark', [-.28, 1, .36], [.28, 1, .36], .03); K.reset(); }
function scooter(K, x, y, z, col, rot) { K.at(x, y, z, rot).tint(col); wheel(K, -.45, .11); wheel(K, .45, .11); K.box('dark', -.08, .08, .14, .19, -.42, .34); K.bar('paint', [0, .16, .42], [0, 1.1, .3], .05); K.bar('dark', [-.24, 1.1, .3], [.24, 1.1, .3], .035); K.reset(); }
/** Displacement ventilation drum: fresh air at foot level for grounds the wind does not reach */
export function airDrum(K, solid, x, y, z, lod) { const R = .62, H = 3.1; K.lathe('light', x, z, [[R + .06, y], [R + .06, y + .15], [R - .04, y + .16], [R - .04, y + H - .2], [R + .06, y + H - .18], [R + .06, y + H], [0, y + H + .02]], lod ? 7 : 12);
  if (!lod) { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; K.at(x + Math.cos(a) * R, y, z + Math.sin(a) * R, -a); K.box('light', -.02, .02, .16, H - .2, -.012, .012, 'yYx'); } K.reset(); K.lathe('lamp', x, z, [[R + .065, y + H - .3], [R + .065, y + H - .24]], 12); } block(solid, x, y, z, R, R, H); }
/** Big axial-fan tower on the canyon floor */
export function ventTower(K, solid, x, y, z, lod) {
  const s = Math.sign(z); K.box('concrete', x - 1.7, x + 1.7, y, y + 4.3, z - .55, z + .55, 'y'); K.box('white', x - 1.8, x + 1.8, y + 4.3, y + 4.45, z - .65, z + .65); const f = z - s * .56, n = lod ? 8 : 14, R = 1.42, yc = y + 2.35;
  for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, q, d) => [x + Math.cos(t) * q, yc + Math.sin(t) * q, f - s * d]; const Q = (m, a0) => K.quad(m, s > 0 ? [a0[1], a0[0], a0[3], a0[2]] : a0);
    Q('light', [p(a, R, .12), p(b, R, .12), p(b, R + .14, .12), p(a, R + .14, .12)]); Q('light', [p(a, R + .14, 0), p(b, R + .14, 0), p(b, R + .14, .12), p(a, R + .14, .12)].reverse()); K.tint(0x141517); Q('paint', [p(a, 0, .01), p(a, R, .01), p(b, R, .01), p(b, 0, .01)]);
    if (i % 2 === 0) { K.tint(0x4a4d50); K.quad('paint', [p(a, .25, .03), p(a - .1, R * .96, .02), p(a + .42, R * .96, .1), p(a + .5, .25, .07)]); } }
  if (!lod) for (const q of [.45, .8, 1.15]) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, b = (i + 1) / 12 * 6.2832, p = (t, e) => [x + Math.cos(t) * e, yc + Math.sin(t) * e, f - s * .14]; K.quad('light', [p(a, q), p(b, q), p(b, q + .03), p(a, q + .03)]); }
  K.lathe('light', x, f - s * .1, [[.001, yc - .001], [.001, yc]], 3); block(solid, x, y, z, 1.8, .7, 4.4);
}
function fountain(K, solid, x, y, z) { K.lathe('white', x, z, [[.2, y], [.14, y + .6], [.32, y + .84], [.34, y + .9], [.29, y + .9], [.24, y + .85], [0, y + .82]], 9); K.lathe('water', x, z, [[.26, y + .875], [0, y + .876]], 8); K.bar('bronze', [x + .2, y + .88, z], [x + .16, y + 1.04, z], .025); K.bar('bronze', [x + .16, y + 1.04, z], [x + .02, y + 1.02, z], .025); block(solid, x, y, z, .32, .32, .95); }
/** Play area on soft coloured ground, about 9 by 4 m */
function play(K, solid, r, x, y, z, half, lod, turf = false) {
  const w = Math.min(half, 4.8); for (const [a, c, R] of [[-w * .45, 0xb9764e, 2.1], [w * .1, 0xc9a566, 2.15], [w * .58, 0x6f8d80, 1.9]]) { K.tint(c); K.lathe('paint', x + a, z, [[R, y + .012 + R * .003], [0, y + .013 + R * .003]], 14); }
  if (lod) return;
  const t = x - w * .45; for (const [a, b] of [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]]) K.box('timber', t + a - .05, t + a + .05, y, y + 2.9, z + b - .05, z + b + .05, 'y'); K.box('timber', t - .62, t + .62, y + 1.3, y + 1.38, z - .62, z + .62);
  K.tint(C.terracotta); K.quad('paint', [[t - .85, y + 2.75, z - .85], [t - .85, y + 2.75, z + .85], [t, y + 3.5, z + .85], [t, y + 3.5, z - .85]]); K.quad('paint', [[t, y + 3.5, z - .85], [t, y + 3.5, z + .85], [t + .85, y + 2.75, z + .85], [t + .85, y + 2.75, z - .85]]);
  K.grid('light', 8, 2, (i, j) => { const u = i / 8; return [t + .6 + u * 2.5, y + 1.36 - 1.2 * (u * u * (3 - 2 * u)) + (j === 1 ? 0 : .22), z + (j - 1) * .26]; }); for (let i = 0; i < 4; i++) K.box('bronze', t - .75, t - .7, y + .3 * i + .15, y + .3 * i + .19, z - .3, z + .3); K.bar('bronze', [t - .73, y, z - .3], [t - .73, y + 2.1, z - .3], .04); K.bar('bronze', [t - .73, y, z + .3], [t - .73, y + 2.1, z + .3], .04);
  const q = x + w * .58; for (const e of [-1.2, 1.2]) { K.bar('bronze', [q + e, y, z - .7], [q + e, y + 2.2, z], .07); K.bar('bronze', [q + e, y, z + .7], [q + e, y + 2.2, z], .07); } K.bar('bronze', [q - 1.25, y + 2.2, z], [q + 1.25, y + 2.2, z], .08);
  for (const e of [-.55, .55]) { for (const o of [-.2, .2]) K.bar('dark', [q + e + o, y + 2.2, z], [q + e + o, y + .5, z + e * .3], .012); K.tint(C.char); K.box('paint', q + e - .22, q + e + .22, y + .46, y + .5, z + e * .3 - .09, z + e * .3 + .09); }
  for (let i = 0; i < 3; i++) { K.tint([C.ochre, C.teal, C.rose][i]); const a = x + w * .08 + (i - 1) * .75; K.lathe('paint', a, z + (i % 2 ? -.6 : .5), [[.3, y], [.36, y + .12], [.3, y + .32], [0, y + .4]], 10); }
  block(solid, t, y, z, .7, .7, 3); block(solid, q - 1.2, y, z, .1, .7, 2); block(solid, q + 1.2, y, z, .1, .7, 2); block(solid, t + 1.9, y, z, 1.2, .3, 1);
}
/** One 12 m slot of the boulevard's furniture strip */
export function slot(K, solid, r, type, x, y, z, half, rot, lod, small = false) {
  const s = Math.sign(z) || 1; if (small) return type === 'market' ? stall(K, solid, r, x, y, z, -Math.PI / 2, lod) : kiosk(K, solid, r, x, y, z, Math.PI / 2, lod);
  if (type === 'cafe') { cafe(K, solid, r, x, y, z - s * .1, half * 2 - .6, half > 5.5 ? 4.6 : 2.4, lod); if (!lod) for (const e of [-1, 1]) planter(K, solid, x + e * half * .98, y, z, .3, 1.5); }
  else if (type === 'market') for (let i = -1; i <= 1; i++) stall(K, solid, r, x + i * 3.55, y, z + s * .3, rot, lod);
  else if (type === 'kiosk') { kiosk(K, solid, r, x - 1, y, z + s * .3, rot, lod); if (!lod) { bench(K, solid, x + 3.6, y, z, rot, 2.2); fountain(K, solid, x + 5.3, y, z - s * .8); } }
  else if (type === 'play') play(K, solid, r, x, y, z, half, lod);
  else if (type === 'air') { airDrum(K, solid, x, y, z + s * .6, lod); if (!lod && half > 4) { bench(K, solid, x - 3, y, z, rot, 2.6); bench(K, solid, x + 3, y, z, rot, 2.6); } }
  else if (lod) return;
  else if (type === 'bikes') bikes(K, solid, r, x, y, z + s * .8, half > 4 ? 9 : 6);
  else { for (const e of half > 4 ? [-1, 1] : [0]) { bench(K, solid, x + e * 2.6, y, z + s * .8, rot, 2.8); if (e) bench(K, solid, x + e * 2.6, y, z - s * 1.2, rot + Math.PI, 2.8); } pot(K, solid, x + (half > 4 ? 0 : 2.3), y, z + s * .4, 1.1); if (half > 4) { pot(K, solid, x - 5.2, y, z + s * .5, .9); pot(K, solid, x + 5.2, y, z + s * .5, .9); } }
}
export function planter(K, solid, x, y, z, hx, hz) { K.box('bronze', x - hx, x + hx, y, y + .55, z - hz, z + hz, 'y'); K.flat('soil', x - hx + .03, x + hx - .03, z - hz + .03, z + hz - .03, y + .556); block(solid, x, y, z, hx, hz, .8);
  const n = Math.round(hz * 6); for (let i = 0; i < n; i++) { const h = Math.sin(i * 91.7 + x) * 4375, u = h - Math.floor(h), a = i * 2.39; leafCard(K, x + (u - .5) * hx, y + .75 + .2 * u, z - hz + (i + .5) / n * 2 * hz, Math.cos(a), .3 + u * .7, Math.sin(a), .9 + .4 * u, .8 + .5 * u, a, GREEN[(i * 7 + (u * 9 | 0)) & 3]); } }

/** Set pieces in the lawn of the canyon floor */
export function feature(K, solid, r, f, lod) {
  if (f.type === 'play') return play(K, solid, r, f.x, .02, f.z, 4.8, lod);
  if (f.type === 'plaza') { if (lod) return; for (let i = 0; i < 4; i++) { const a = i * 1.571 + .785; bench(K, solid, f.x + Math.cos(a) * (f.r - .7), 0, f.z + Math.sin(a) * (f.r - .7), -a - Math.PI / 2, 2); } K.lathe('rock', f.x, f.z, [[.8, 0], [.62, .34], [.5, .5], [0, .52]], 12); K.lathe('water', f.x, f.z, [[.45, .525], [0, .526]], 12); return block(solid, f.x, 0, f.z, .8, .8, .55); }
  const n = lod ? 8 : 16;   // stone steps in a half ring, open towards the building side path
  for (let k = 0; k < 3; k++) { const R0 = 2.7 + k * .62, R1 = R0 + .62, h = .42 * (k + 1), a0 = f.side > 0 ? Math.PI * 1.08 : .08 * Math.PI, sp = Math.PI * .84;
    for (let i = 0; i < n; i++) { const a = a0 + sp * i / n, b = a0 + sp * (i + 1) / n, p = (t, R, y) => [f.x + Math.cos(t) * R, y, f.z + Math.sin(t) * R]; K.quad('white', [p(a, R0, h), p(b, R0, h), p(b, R1, h), p(a, R1, h)]); K.quad('sand', [p(a, R0, h - .43), p(b, R0, h - .43), p(b, R0, h), p(a, R0, h)]); if (k === 2) K.quad('sand', [p(b, R1, -.2), p(a, R1, -.2), p(a, R1, h), p(b, R1, h)]);
      if (solid && k === 0 && i % 2 === 0) { const m = p((a + b) / 2, 3.65, 0); solid.push({ x0: m[0] - .8, x1: m[0] + .8, z0: m[2] - .8, z1: m[2] + .8, y0: 0, y1: 1.3 }); } } }
}

/* --------------------------------------------------------------- roof */
const lounger = (K, x, y, z, rot, col) => { K.at(x, y, z, rot); slats(K, -.32, .32, -.9, .3, .3); K.quad('timber', [[-.32, .34, .3], [-.32, .75, .92], [.32, .75, .92], [.32, .34, .3]]); K.tint(col); K.box('paint', -.3, .3, .35, .42, -.88, .28); K.quad('paint', [[-.3, .42, .28], [-.3, .82, .9], [.3, .82, .9], [.3, .42, .28]]); for (const a of [-.28, .28]) for (const b of [-.8, .25]) K.box('dark', a - .02, a + .02, 0, .3, b - .02, b + .02, 'yY'); K.reset(); };
/** One roof pavilion about 24 x 16 m centred at (x,z): court, pool, solar, shade or pergola */
export function roofFeature(K, solid, r, type, x, y, z, lod) {
  const s = Math.sign(z), S = lod ? null : solid;
  if (type === 'court') {
    const hx = 11.5, hz = 6.6, c = r.pick([[0x8f4c34, 0x4d6f74], [0x46706a, 0xb98a55], [0x3f6078, 0xa65f41]]), ln = (x0, x1, z0, z1) => K.box('paint', x + x0, x + x1, y + .02, y + .026, z + z0, z + z1, 'y');
    K.tint(c[0]); K.flat('paint', x - hx - 1.4, x + hx + 1.4, z - hz - 1.4, z + hz + 1.4, y + .012); K.tint(c[1]); K.flat('paint', x - hx, x + hx, z - hz, z + hz, y + .018); if (lod) return;
    K.tint(0xf2efe6); for (const e of [-1, 1]) { ln(e * hx - .04, e * hx + .04, -hz, hz); ln(-hx, hx, e * hz - .04, e * hz + .04); ln(e * hx - e * 4.6 - .03, e * hx - e * 4.6 + .03, -1.8, 1.8); for (const q of [-1.8, 1.8]) ln(Math.min(e * hx, e * (hx - 4.6)), Math.max(e * hx, e * (hx - 4.6)), q - .03, q + .03);
      const p = x + e * (hx + .9); K.bar('dark', [p, y, z], [p, y + 3.1, z], .13); K.bar('dark', [p, y + 3.1, z], [p - e * 1.3, y + 3.4, z], .09); K.tint(0xf2efe6); K.box('paint', p - e * 1.3 - .02, p - e * 1.3 + .02, y + 2.9, y + 3.95, z - .9, z + .9); K.tint(0xc8562a); K.lathe('paint', p - e * 1.62, z, [[.23, y + 3.04], [.25, y + 3.06]], 12); K.tint(0xf2efe6); block(S, p, y, z, .1, .1, 3); }
    ln(-.03, .03, -hz, hz); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, b = (i + 1) / 20 * 6.283; K.quad('paint', [[x + Math.cos(b) * 1.8, y + .024, z + Math.sin(b) * 1.8], [x + Math.cos(a) * 1.8, y + .024, z + Math.sin(a) * 1.8], [x + Math.cos(a) * 1.87, y + .024, z + Math.sin(a) * 1.87], [x + Math.cos(b) * 1.87, y + .024, z + Math.sin(b) * 1.87]].reverse()); }
  } else if (type === 'pool') {
    const hx = 9.5, hz = 3.6, zc = z - s * 1.6; for (const [a, b, c, d] of [[-hx - .6, hx + .6, -hz - .6, -hz], [-hx - .6, hx + .6, hz, hz + .6], [-hx - .6, -hx, -hz, hz], [hx, hx + .6, -hz, hz]]) K.box('white', x + a, x + b, y, y + .3, zc + c, zc + d, 'y');
    K.flat('water', x - hx, x + hx, zc - hz, zc + hz, y + .22); K.tint(0x5fb0b4); if (S) S.push({ x0: x - hx - .6, x1: x + hx + .6, z0: zc - hz - .6, z1: zc + hz + .6, y0: y, y1: y + .5 });
    const col = r.pick(CLOTH); for (let i = 0; i < 6; i++) { const a = x - 8.4 + i * 3.35; umbrella(K, a, y, z + s * 5, col, lod, 1.5); if (!lod) { lounger(K, a - .8, y, z + s * 4.7, s > 0 ? 0 : Math.PI, C.cream); lounger(K, a + .8, y, z + s * 4.7, s > 0 ? 0 : Math.PI, C.cream); block(S, a, y, z + s * 4.7, 1.15, .95, .8); } }
  } else if (type === 'solar') {
    const nx = lod ? 1 : 6, nz = lod ? 1 : 3, hx = 11, hz = 5.4, tilt = .22, Y = q => y + 4.1 - q * tilt;   // tilts to the south, +z
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = -hx + 2 * hx * i / nx + .06, b = -hx + 2 * hx * (i + 1) / nx - .06, c = -hz + 2 * hz * j / nz + .06, d = -hz + 2 * hz * (j + 1) / nz - .06; K.tint(C.pv); K.quad('paint', [[x + a, Y(c), z + c], [x + a, Y(d), z + d], [x + b, Y(d), z + d], [x + b, Y(c), z + c]]);
      if (!lod) { K.tint(0x56616e); for (let q = 1; q < 4; q++) { const e = a + (b - a) * q / 4; K.quad('paint', [[x + e - .012, Y(c) + .008, z + c], [x + e - .012, Y(d) + .008, z + d], [x + e + .012, Y(d) + .008, z + d], [x + e + .012, Y(c) + .008, z + c]]); } for (let q = 1; q < 3; q++) { const e = c + (d - c) * q / 3; K.quad('paint', [[x + a, Y(e - .01) + .008, z + e - .01], [x + a, Y(e + .01) + .008, z + e + .01], [x + b, Y(e + .01) + .008, z + e + .01], [x + b, Y(e - .01) + .008, z + e - .01]]); } } }
    for (const c of [-hz + 1, hz - 1]) { K.bar('white', [x - hx, Y(c) - .16, z + c], [x + hx, Y(c) - .16, z + c], .14, .24, true); for (const a of [-hx + 2, 0, hx - 2]) { K.bar('white', [x + a, y, z + c], [x + a, Y(c) - .2, z + c], .16); block(S, x + a, y, z + c, .12, .12, 3); } } if (lod) return;
    for (let i = 0; i <= 6; i++) K.bar('white', [x - hx + i * 2 * hx / 6, Y(-hz) - .06, z - hz], [x - hx + i * 2 * hx / 6, Y(hz) - .06, z + hz], .07, .12);
    for (const c of [-hz + 1.1, hz - 1.1]) K.box('lamp', x - hx + 1, x + hx - 1, Y(c) + y * 0 - .36, Y(c) - .3, z + c - .06, z + c + .06);
    for (const a of [-7, -2.4, 2.4, 7]) longTable(K, S, x + a, y, z);
  } else if (type === 'shade') {
    const N = 3, w = 8.2, col = [C.cream, C.terracotta, C.sand]; for (let i = 0; i < N; i++) { const cx = x + (i - 1) * 7.8, cz = z + (i % 2 ? 1 : -1) * 1.1, H = [5.4, 3.1, 5.4, 3.1].map((h, q) => i % 2 ? [3.1, 5.4][q % 2] : h), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], q) => [cx + a * w / 2, y + H[q], cz + b * w / 2]);
      for (const p of P) { K.bar('bronze', [p[0], y, p[2]], [p[0], p[1] + .25, p[2]], .12); block(S, p[0], y, p[2], .1, .1, 3); }
      const n = lod ? 2 : 6; K.tint(col[i % 3]); K.grid('paint', n, n, (a, b) => { const u = a / n, v = b / n, pin = q => q * (1 - q) * 4, sx = 1 - .12 * pin(v), sz = 1 - .12 * pin(u); const L = (e, f, t) => e + (f - e) * t; return [cx + (u - .5) * w * sx, L(L(P[0][1], P[1][1], u), L(P[3][1], P[2][1], u), v) + .1, cz + (v - .5) * w * sz]; }); }
    if (!lod) for (const a of [-7.8, 0, 7.8]) { for (const e of [-1, 1]) K.lathe('lamp', x + a + e * 1.8, z, [[.17, y + .02], [.2, y + .3], [.12, y + .46], [0, y + .48]], 7); bench(K, S, x + a, y, z - 1.4, 0, 2.6); bench(K, S, x + a, y, z + 1.4, Math.PI, 2.6); }
  } else {
    const hx = 10, hz = 3.4; for (let i = 0; i <= 4; i++) for (const e of [-1, 1]) { const a = x - hx + i * hx / 2; K.box('white', a - .11, a + .11, y, y + 3.2, z + e * hz - .11, z + e * hz + .11, 'yY'); block(S, a, y, z + e * hz, .11, .11, 3); }
    for (const e of [-1, 1]) K.box('bronze', x - hx - .5, x + hx + .5, y + 3.2, y + 3.46, z + e * hz - .09, z + e * hz + .09); const n = lod ? 8 : 30; for (let i = 0; i <= n; i++) { const a = x - hx - .3 + (2 * hx + .6) * i / n; K.box('timber', a - .04 - (lod ? .1 : 0), a + .04 + (lod ? .1 : 0), y + 3.46, y + 3.68, z - hz - .7, z + hz + .7); } if (lod) return;
    for (const e of [-1, 1]) K.box('lamp', x - hx, x + hx, y + 3.12, y + 3.19, z + e * (hz - .16) - .05, z + e * (hz - .16) + .05);
    for (const a of [-6, 0, 6]) { longTable(K, S, x + a, y, z); K.lathe('lamp', x + a, z, [[0, y + 2.1], [.24, y + 2.16], [.2, y + 2.36], [.03, y + 2.44]], 8); K.box('dark', x + a - .012, x + a + .012, y + 2.44, y + 3.5, z - .012, z + .012, 'yY'); }
  }
}
export function longTable(K, solid, x, y, z) { slats(K, x - 1.2, x + 1.2, z - .42, z + .42, y + .7); for (const e of [-1, 1]) { slats(K, x - 1.2, x + 1.2, z + e * .78 - .16, z + e * .78 + .16, y + .42); for (const a of [-.9, .9]) K.box('dark', x + a - .025, x + a + .025, y, y + .42, z + e * .78 - .1, z + e * .78 + .1, 'yY'); } for (const a of [-.9, .9]) K.box('dark', x + a - .03, x + a + .03, y, y + .7, z - .3, z + .3, 'yY'); block(solid, x, y, z, 1.25, .95, .8); }
