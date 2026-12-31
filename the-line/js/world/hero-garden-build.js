// Builds the garden district from its plan: stems and basins, terraced walls, streets,
// roof, forest, water and air. Every function writes into a Site (hero-garden-parts.js).
import { F, vec, noise, EDGE, FACE } from './hero-garden-parts.js';
import { BASINS, STEMS, BRIDGES, ROOF_BRIDGES, SPILLS, POOLS, LAND, RIM, ROW0, ROWS, ROWH, TAU, basinH, stemR, streamZ, wallZ, clamp, lerp, smooth } from './hero-garden-plan.js';
import { rng, hash } from '../core/rng.js';
const { sub, add } = vec;

const level = (S, y) => { const k = y >= 484 ? 5 : Math.max(0, Math.min(4, Math.floor((y + 16) / 100))); return S.at(k, k * 100 - 16, k * 100 + 84); };
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/* ---------- basins ---------- */
function basin(S, b) {
  level(S, b.y); const { w, f, lod } = S, r = rng(b.n, 909), y = b.y, big = b.R > 13, A0 = [Math.round(clamp(b.R * 3.4, 36, 60)), 30, 16, 10][lod], sp = lod < 2 ? b.spill : null,
    // the ring has extra corners at the notch where the water leaves
    L0 = Array.from({ length: A0 }, (_, i) => i / A0 * TAU).filter(a => !sp || turn(a, sp[0]) > sp[1] + .05).concat(sp ? [-1.22, -.98, 0, .98, 1.22].map(k => (sp[0] + k * sp[1] + TAU) % TAU) : []).sort((p, q) => p - q), N = L0.length, ang = i => i >= N ? L0[i - N] + TAU : L0[i], seed = b.n % 17, D = b.depth, rt = stemR(500) + .15;
  const gap = a => { let g = sp ? smooth(sp[1] * 1.0, sp[1] * 1.2, turn(a, sp[0])) : 1; for (const [c, h] of b.gaps) g = Math.min(g, smooth(h - .02, h + .07, turn(a, c))); return g; };
  // underside: a trumpet from the stem to the rim, off centre where the basin is
  const low = -1.2, under = (a, t, drop = 0) => { const c = Math.cos(a), s = Math.sin(a), e = Math.pow(1 - t, 2.4); return [lerp(b.tx + c * rt, b.X + c * b.R, t), y + low - D * e - drop, lerp(b.tz + s * rt, b.z + s * b.R, t)]; };
  const T = lod > 1 ? [0, .3, 1] : [0, .07, .17, .32, .52, .76, 1], warm = t => .22 + .78 * Math.exp(-t * 2.6);
  w.grid(N, T.length - 1, (i, j) => { const p = under(ang(i), T[j]); return [...p, ang(i) * b.R * .75, T[j] * b.R, warm(T[j])]; }, F.GILL, { closed: true, flip: true, seed });
  if (lod < 2) {                                                                      // gills: deep radial blades, their lower edge a flat curve
    const m = Math.round(b.R * (lod ? 1.3 : 2.5)), Q = lod ? [.10, .45, .985] : [.09, .24, .42, .62, .82, .985];
    for (let g = 0; g < m; g++) { const a = (g + .5) / m * TAU, cx = -Math.sin(a), cz = Math.cos(a), th = .07; for (let q = 0; q + 1 < Q.length; q++) { const t0 = Q[q], t1 = Q[q + 1], dp = t => .30 + b.R * .085 * Math.sin(Math.PI * Math.min(1, t * .86 + .08)), A = under(a, t0), B = under(a, t1), A2 = under(a, t0, dp(t0)), B2 = under(a, t1, dp(t1)), sh = (p, k) => [p[0] + cx * k, p[1], p[2] + cz * k]; w.glow = warm((t0 + t1) / 2) * .85;
      w.quad(sh(A, th), sh(B, th), sh(B2, th), sh(A2, th), F.GILL, { seed, u: [0, 1, 0] }); w.quad(sh(B, -th), sh(A, -th), sh(A2, -th), sh(B2, -th), F.GILL, { seed: seed + 1, u: [0, 1, 0] }); if (!lod) w.quad(sh(A2, th), sh(B2, th), sh(B2, -th), sh(A2, -th), F.BRONZE, { seed }); } }
    w.glow = 0; const lamp = [.115, .15]; w.grid(N, 1, (i, j) => { const p = under(ang(i), lamp[j], .12); return [...p, i, j]; }, F.LAMP, { closed: true, flip: true });
  }
  // glazed rim, planted trough, inner upstand
  const H = a => .74 * gap(a) - .12, rimP = lod > 1 ? [[0, low], [.3, -.3], [.2, 1], [-RIM, 1]] : [[0, low], [.24, -.95], [.38, -.3], [.27, 1], [-.12, 1]];
  w.grid(N, rimP.length - 1, (i, j) => { const a = ang(i), [o, h] = rimP[j], R = b.R + o; return [b.X + Math.cos(a) * R, y + (h === 1 ? H(a) : h), b.z + Math.sin(a) * R, a * b.R, h === 1 ? .6 : h, 0]; }, F.GLAZE, { closed: true, flip: true, seed: 40 + seed });
  if (lod < 2) { const ring = (r0, y0, r1, y1, fin, o) => w.grid(N, 1, (i, j) => { const a = ang(i), R = j ? r1 : r0, h = j ? y1 : y0; return [b.X + Math.cos(a) * R, y + (h < 0 ? H(a) + h : h === 9 ? H(a) : h), b.z + Math.sin(a) * R, a * b.R, h === 9 ? H(a) - R : h < 0 ? h - R : h - R]; }, fin, { closed: true, flip: true, seed, ...o });
    ring(b.R - .12, -.08, b.R - RIM + .14, -.08, F.SOIL); ring(b.R - RIM + .14, 9, b.R - RIM, 9, b.open ? F.TIMBER : F.CONCRETE); if (b.open) ring(b.R - RIM, 9, b.R - RIM, 0, F.GLAZE);
    const foot = stemR(500) * 1.085 + .10, top = b.kind === 'pool' ? 1.3 : 1.5; w.grid(18, 2, (i, j) => { const a = i / 18 * TAU, R = foot + (j === 2 ? -.12 : 0); return [b.tx + Math.cos(a) * R, y + (j ? top : -.2), b.tz + Math.sin(a) * R, a * 2.2, y + j * 1.2]; }, F.GLAZE, { closed: true, flip: true, seed });      // glazed foot of the stem
    if (sp) { const e = .55, q = (k, R, h) => { const a = sp[0] + k * sp[1]; return [b.X + Math.cos(a) * R, y + h, b.z + Math.sin(a) * R]; };      // spout: a stone tray with cheeks, carried through the rim
      for (const [k0, k1] of [[-1, 0], [0, 1]]) { w.quad(q(k0, b.R - RIM, -.02), q(k1, b.R - RIM, -.02), q(k1, b.R + e, -.06), q(k0, b.R + e, -.06), F.ROCK, { seed: 60 }); w.quad(q(k0, b.R + e, -.24), q(k1, b.R + e, -.24), q(k1, b.R + e, -.06), q(k0, b.R + e, -.06), F.ROCK, { seed: 61 }); w.quad(q(k0, b.R, -.24), q(k1, b.R, -.24), q(k1, b.R + e, -.24), q(k0, b.R + e, -.24), F.ROCK, { seed: 61 }); }
      for (const k of [-1.06, 1.06]) w.beam(q(k, b.R - RIM, .12), q(k, b.R + e + .05, .10), .16, .62, F.GLAZE, { seed: 3 }); } }
  // floor inside
  const disc = (R0, R1, rows, fin, hf) => w.grid(N, rows, (i, j) => { const a = ang(i), R = lerp(R0, R1, j / rows), x = b.X + Math.cos(a) * R, z = b.z + Math.sin(a) * R; return [x, y + hf(R), z, x - 3500, z]; }, fin, { closed: true, seed, flip: true });
  const R1 = b.R - RIM, R2 = b.inner; if (b.open) disc(R1, R2, 1, F.PAVE, () => 0);
  if (b.kind === 'pool') { const kerb = [[R2, 0], [R2, .42], [R2 - .5, .42], [R2 - .5, .1]]; w.grid(N, 3, (i, j) => { const a = ang(i), [R, h] = kerb[j]; return [b.X + Math.cos(a) * R, y + h, b.z + Math.sin(a) * R, a * R2, h + R]; }, F.CONCRETE, { closed: true, flip: true, seed }); S.water(b.X, y + .3, b.z, R2 - .48, N); }
  else disc(R2, 0, lod ? 2 : 5, b.kind === 'lawn' ? F.LAWN : F.SOIL, R => basinH(b, R));
  if (b.open) S.basins.push(b); if (lod > 2) return;
  // green rim: a clipped body first, sprays and trails over it near by
  const P = [], Nn = []; for (let i = 0; i <= N; i++) { const a = ang(i), c = Math.cos(a), s = Math.sin(a), R = b.R - .72; P.push([b.X + c * R, y + H(a) - .1, b.z + s * R]); Nn.push([c, 0, s]); }
  const mask = i => gap(ang(i)) > .9 ? 1 : 0; for (const [i0, i1] of runs(N, mask)) S.body(P.slice(i0, i1 + 1), Nn.slice(i0, i1 + 1), 1.4, .6, seed + i0);
  if (lod < 2) S.edge(P, Nn, { mask, hedge: b.n % 5 === 2 ? 'fire' : b.n % 3 ? 'mixed' : 'dark', w: .9, s: .85, h: 1.1, step: .74, bare: .14, lip: 1.02, dy: .1, trail: { gap: b.kind === 'grove' ? .22 : .30, s: 1.05 } });
  if (!lod && b.open) for (let i = 0; i < N; i++) if (mask(i) && mask(i + 1)) { const p = i => [b.X + Math.cos(ang(i)) * (R1 + .06), y, b.z + Math.sin(ang(i)) * (R1 + .06)]; const A = p(i), B = p(i + 1); f.beam([A[0], y + 1.02, A[2]], [B[0], y + 1.02, B[2]], .09, .05, F.TIMBER, { open: true }); f.beam([A[0], y + .78, A[2]], [B[0], y + .78, B[2]], .025, .025, F.STEEL, { open: true }); if (i % 2) f.beam([A[0], y + .5, A[2]], [A[0], y + 1.02, A[2]], .05, .05, F.STEEL, { open: true }); }
  if (lod > 1) return;
  // planting
  const free = (a, m = .5) => (!b.spill || turn(a, b.spill[0]) > b.spill[1] + .12) && b.gaps.every(([c, h]) => turn(a, c) > h + m), at = (a, R) => [b.X + Math.cos(a) * R, b.z + Math.sin(a) * R], clear = (x, z, m) => Math.hypot(x - b.tx, z - b.tz) > m, G = b.n % 7 === 3 ? ['red', 'amber', 'olive'] : b.n % 7 === 5 ? ['gold', 'lime', 'leaf'] : ['leaf', 'olive', 'deep', 'sage'];
  const falls = SPILLS.filter(q => Math.abs(q[3] - y) < 3 && BASINS[q[0]].stem === b.stem && BASINS[q[0]].y > y + 5).map(q => { const u = BASINS[q[0]], a = (q[1] + q[2]) / 2; return [u.X + Math.cos(a) * (u.R + 1.6), u.z + Math.sin(a) * (u.R + 1.6)]; }), dry = (x, z) => falls.every(f => Math.hypot(x - f[0], z - f[1]) > 2.6);
  const tree = (kinds, R, a, s, t) => { const [x, z] = at(a, R); if (clear(x, z, b.open ? 5.2 : 3) && dry(x, z)) S.plant(r.pick(kinds), x, y + basinH(b, R) - .1, z, s, t ?? r.pick(G), { vary: .12, tilt: .06, w: r.range(.88, 1.15) }); };
  if (b.kind === 'lawn') { const n = big ? 5 : 3, a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + r.range(-.3, .3); tree(i % 2 ? ['small', 'small2'] : ['oak2', 'oak'], R2 * r.range(.52, .82), a, i % 2 ? r.range(.8, 1.1) : r.range(.55, .72), i === 1 ? 'red' : undefined); }
    // borders: five beds, each led by one plant with a second at its edge
    for (let i = 0; i < 84; i++) { const c = i % 5, a = a0 + .5 + c * 1.31 + r.range(-.30, .30) * Math.sqrt(r()) * 1.3, R = R2 * clamp(.66 + r.range(-.20, .20), .2, .95), [x, z] = at(a, R); if (clear(x, z, 3.2) && dry(x, z)) S.plant(['bush', 'fern', 'bush2', 'strap', 'feather'][r.chance(.7) ? c : (c + 1) % 5], x, y + basinH(b, R) - .15, z, r.range(.55, 1.25), G[r.chance(.75) ? c % G.length : 0]); }
    // rough grass left standing in drifts: round the stem, along the beds and in a few islands
    if (!lod) for (let i = 0; i < 2600; i++) { const a = r() * TAU, R = R2 * Math.sqrt(r()) * .98, [x, z] = at(a, R), g = noise(x * .42 + b.n, z * .42) * .7 + noise(x * 1.5, z * 1.5) * .3 + .22 * smooth(4.4, 2.4, Math.hypot(x - b.tx, z - b.tz)); if (g < .60 || !clear(x, z, 2.2)) continue; S.plant('grass', x, y + basinH(b, R) - .02, z, .55 + 2.6 * (g - .60) + r.range(0, .35), g > .74 ? 'olive' : 'turf', { h: r.range(.7, 1.15), vary: .22 }); } }
  else if (b.kind === 'grove') { const n = Math.round(b.R * .55), a0 = r() * TAU; for (let i = 0; i < n; i++) tree(i % 3 ? ['small', 'small2', 'maple'] : ['oak2', 'small2'], R1 * r.range(.38, .8), a0 + i / n * TAU + r.range(-.25, .25), i % 3 ? r.range(.75, 1.15) : r.range(.6, .8));
    for (let i = 0, m = Math.round(b.R * 5); i < m; i++) { const R = R1 * Math.sqrt(r.range(.06, 1)), [x, z] = at(r() * TAU, R); if (clear(x, z, 2) && dry(x, z)) S.plant(r.pick(['bush', 'bush', 'bush2', 'feather', 'fern']), x, y + basinH(b, R) - .2, z, r.range(.9, 1.7), r.pick(G)); } }
  else { for (let i = 0; i < 26; i++) { const c = r.int(0, 3), a = c * 1.57 + b.n + r.range(-.42, .42), R = R2 - r.range(.8, 1.7), [x, z] = at(a, R); S.plant(i % 3 ? 'strap' : 'fern', x, y + .2, z, r.range(1, 1.6), r.pick(['leaf', 'sage', 'lime'])); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + r.range(-.3, .3); rock(S, b.tx + Math.cos(a) * 2.6, y + .1, b.tz + Math.sin(a) * 2.6, r.range(.5, .95), 60); S.plant('fern', b.tx + Math.cos(a + .3) * 2.9, y + .35, b.tz + Math.sin(a + .3) * 2.9, r.range(.8, 1.3), 'leaf'); } }
  if (!b.open) return;
  // curved benches facing inwards, low lights in the kerb, people
  for (let k = 0, a = 1 + b.n; k < 3; k++, a += 2.1) { if (!free(a, .45)) continue; const R = R1 - .62, m = 5; for (let i = 0; i < m; i++) { const a0 = a + (i / m - .5) * 5 / b.R, a1 = a + ((i + 1) / m - .5) * 5 / b.R, [x0, z0] = at(a0, R), [x1, z1] = at(a1, R); w.beam([x0, y + .43, z0], [x1, y + .43, z1], .5, .06, F.TIMBER, { seed: i }); w.beam([x0, y + .2, z0], [x1, y + .2, z1], .34, .4, F.CONCRETE, { open: true }); } S.folk.push([...((q) => [q[0], y, q[1]])(at(a + .04, R - .75)), 2.2 - a]); }
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; if (!free(a, .06)) continue; const [x, z] = at(a, R1 - .02), [x2, z2] = at(a + .5 / b.R, R1 - .02); w.quad([x, y + .12, z], [x2, y + .12, z2], [x2, y + .2, z2], [x, y + .2, z], F.LAMP, {}); }
  for (let i = 0, a = r() * TAU, m = big ? 5 : 3; i < m; i++) { a += r.range(.6, 1.5); const [x, z] = at(a, R1 - r.range(1, 2.2)); group(S, x, y, z, r.int(1, 3)); }
}
/** one to three people who stand together: they half face each other, at uneven distances */
function group(S, x, y, z, n) { const { r } = S, t = r() * TAU; for (let i = 0; i < n; i++) { const a = t + i / n * TAU + r.range(-.5, .5), d = n > 1 ? r.range(.38, .62) : 0, f = n > 1 ? a + Math.PI : t; S.folk.push([x + Math.cos(a) * d, y, z + Math.sin(a) * d, Math.PI / 2 - f + r.range(-.4, .4)]); } }
/** where strand i of the climbers on a stem runs at height y: [angle, half width]; the same sums as hgStrand() in the kit */
const climber = (i, y, sd) => { const s = .5 + .5 * Math.sin(y * .045 + i * 1.9 + sd * 2); return [((i + .5) * .9873 + .36 * Math.sin(y * .23 + i * 2.4 + sd) + .17 * Math.sin(y * .61 + i * 4.1)) / 2.2, .30 * smooth(.30, .85, s) * (.75 + .25 * Math.sin(y * .9 + i)) + .55 * Math.exp(-Math.max(y, 0) / 7)]; };
/** index ranges [i0, i1] of a closed ring of n steps where the mask is set */
function runs(n, mask) { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const m = mask(i); if (m && s < 0) s = i; if ((!m || i === n) && s >= 0) { const e = m ? i : i - 1; if (e - s > 0) out.push([s, e]); s = -1; } } return out; }

/** the six fluted stems, from forest pool to mirror wheel */
function stems(S) {
  const { lod, r } = S, N = [36, 18, 9, 6][lod];
  for (const id in STEMS) { const t = STEMS[id]; if (!S.has(t.X)) continue;
    for (let k = 0; k < 5; k++) { level(S, k * 100 + 1); const y0 = k ? k * 100 - 16 : -.5, y1 = k === 4 ? 506 : k * 100 + 84, ys = k ? [] : lod ? [-.5, 6] : [-.5, 1.2, 3, 5.5, 9]; for (let y = k ? y0 : ys.pop(), st = lod > 1 ? 50 : 12.5; ; y += st) { ys.push(Math.min(y, y1)); if (y >= y1) break; }
      S.w.grid(N, ys.length - 1, (i, j) => { const a = i / N * TAU, R = stemR(Math.max(0, ys[j])) * (1 + (lod < 2 ? .085 * Math.cos(a * 9) : 0) + (k ? 0 : .30 * Math.exp(-Math.max(0, ys[j]) / 3.5) * Math.cos(a * 9))); return [t.X + Math.cos(a) * R, ys[j], t.z + Math.sin(a) * R, a * 2.2, ys[j], 0]; }, F.STEM, { closed: true, flip: true, seed: 3 + t.X % 5 });
      if (!lod) for (let i = 0; i < 14; i++) for (let y = Math.max(.2, y0) + r(); y < y1; y += r.range(.75, 1.25)) { const [a, wd] = climber(i, y, 3 + t.X % 5); if (wd < .10 || r.chance(y < 9 ? .1 : .15)) continue; const n = [Math.cos(a), 0, Math.sin(a)], R = stemR(y) * (1 + .085 * Math.cos(a * 9)); S.p.face(r.chance(.5) ? 'ivy' : 'ivyB', [t.X + n[0] * R * .985, y, t.z + n[2] * R * .985], n, [r.range(-.2, .2), 1, 0], .16 + wd * r.range(.45, .7), S.tint(r.pick(['ivyDark', 'ivyDark', 'ivy', 'deep']), .2)); }
    }
    if (lod < 2) { level(S, 1); S.w.grid(N, 2, (i, j) => { const a = i / N * TAU, h = [-.2, 1.5, 1.6][j], R = stemR(Math.max(0, h)) * (1 + .085 * Math.cos(a * 9) + .30 * Math.exp(-Math.max(0, h) / 3.5) * Math.cos(a * 9)) + (j < 2 ? .10 : 0); return [t.X + Math.cos(a) * R, h, t.z + Math.sin(a) * R, a * 3.6, h]; }, F.GLAZE, { closed: true, flip: true, seed: 5 }); }
    // mirror wheel above the roof: a dozen petals that track the sun and send it down the stem
    level(S, 500); const { w } = S; w.grid(12, 1, (i, j) => { const a = i / 12 * TAU, R = 2.6; return [t.X + Math.cos(a) * R, 506 - j * 1.1, t.z + Math.sin(a) * R, i, j]; }, F.BRONZE, { closed: true, flip: false });
    if (lod < 3) for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, q = (R, e, y) => [t.X + Math.cos(a + e) * R, 505.6 + y, t.z + Math.sin(a + e) * R], tw = .7; w.poly([q(2.7, -.16, -.2), q(8.4, -.185, .5 - tw), q(8.9, 0, .75), q(8.4, .185, .5 + tw), q(2.7, .16, .2)], F.PALE, { seed: i }); w.beam(q(2.6, 0, -.3), q(8.2, 0, .2), .12, .2, F.STEEL, { open: true }); }
  }
}

/* ---------- walls: curved terraces that draw back round every stem ---------- */
function terraces(S, k, s) {
  const { X0, X1, core, lod } = S, y0 = k * 100, Z = z => s * z; level(S, y0);
  const { w } = S, high = ROWS, step = [3.1, 6.5, 40, 80][lod], niche = (x, y) => k === 0 && s > 0 && y < 36 && x > 3558 && x < 3616;
  for (const [a, b] of [[X0, core - 11.2], [core + 11.2, X1]]) {
    const cr = rng(S.i * 10 + k, s + 5), cuts = [a]; while (cuts[cuts.length - 1] < b - .1) { let n = cuts[cuts.length - 1] + cr.range(7.5, 14); if (b - n < 6) n = b; cuts.push(n); }
    for (let c = 0; c + 1 < cuts.length; c++) { const xa = cuts[c], xb = cuts[c + 1], xm = (xa + xb) / 2, r = rng(Math.round(xa * 4), k * 7 + s); let openBelow = false; if (lod > 2 && c % 2) continue;
      const xe = lod > 2 ? cuts[Math.min(cuts.length - 1, c + 2)] : xb, m = Math.max(1, Math.ceil((xe - xa) / step)), X = Array.from({ length: m + 1 }, (_, i) => lerp(xa, xe, i / m));
      for (let j = 0; j < high; j++) {
        const y = y0 + ROW0 + j * ROWH, top = y + ROWH - .42, green = noise(xm * .034 + s * 5 + k * 3, y * .024) * .75 + noise(xm * .12, y * .06 + s) * .25, u = r();
        const near = niche(xm, y), Zf = X.map(x => near ? Math.max(43.4, wallZ(x, s, k, j, high)) : wallZ(x, s, k, j, high)), bay = Math.min(...Object.values(STEMS).map(t => Math.abs(xm - t.X))) < 15, type = near ? 'ivy' : bay && (j + k) % 5 < 4 && green < .74 ? ((j + (k & 1)) % 3 === 2 ? 'loggia' : 'tall') : green > .60 ? (u < .55 ? 'ivy' : 'garden') : u < .34 ? 'garden' : u < .60 ? 'loggia' : u < .76 ? 'slat' : 'tall', skip = openBelow; openBelow = type === 'tall' && j < high - 1 && (bay ? (j + (k & 1)) % 3 === 0 : r.chance(.75));
        const sd = (k * 5 + j * 3 + c) % 23, tall = openBelow ? ROWH : 0, zg = Zf.map(z => Math.min(45.8, z + (type === 'tall' ? bay ? 3.4 : 1.3 : type === 'loggia' ? bay ? 5 : 3.6 : 2.7))), open = type === 'loggia' || type === 'tall', lip = type === 'loggia' ? .35 : type === 'tall' ? .12 : .82, glaze = j === 0;
        const strip = (pa, pb, fin, o = {}) => w.grid(m, 1, (i, q) => { const [z, h] = (q ? pb : pa)(i); return [X[i], h, Z(z), X[i] - 3500, o.v ? z : h]; }, fin, { seed: sd, flip: (s > 0) === !o.f, ...o });
        if (!skip) {
          w.glow = j ? .12 : .62; strip(i => [46, y - .42], i => [Zf[i] + .05, y - .42], j % 3 === 1 ? F.SOFFIT : F.TIMBER, { v: 1 }); w.glow = 0;
          const pr = lod > 1 ? [[.05, -.42], [0, lip]] : lod ? [[.05, -.42], [0, -.2], [0, lip], [.26, lip]] : [[.05, -.42], [-.06, -.30], [0, -.12], [0, lip - .1], [.05, lip], [.26, lip]];
          w.grid(m, pr.length - 1, (i, q) => [X[i], y + pr[q][1], Z(Zf[i] + pr[q][0]), X[i] - 3500, y + pr[q][1]], glaze ? F.GLAZE : F.CONCRETE, { seed: sd, flip: s > 0 });
          if (lod < 2) { if (!lod) strip(i => [Zf[i] + .26, y + lip], i => [Zf[i] + .26, y + .1], F.CONCRETE); strip(i => [Zf[i] + .26, y + .1], i => [Math.min(46, zg[i] + .1), y + .1], open ? F.TIMBER : F.PAVE, { v: 1 }); }
        }
        if (skip && type !== 'tall') { /* the tall room below runs up behind this row */ }
        for (let i = 0; i < m; i++) {
          if (type === 'slat' && lod < 3) { w.quad([X[i], y + .1, Z(Zf[i] + .5)], [X[i + 1], y + .1, Z(Zf[i + 1] + .5)], [X[i + 1], top, Z(Zf[i + 1] + .5)], [X[i], top, Z(Zf[i] + .5)], F.SLAT, { seed: sd, u: [1, 0, 0] }); continue; }
          if (type === 'ivy' && lod > 0) { w.quad([X[i], y + .1, Z(Zf[i] + .45)], [X[i + 1], y + .1, Z(Zf[i + 1] + .45)], [X[i + 1], top + .1, Z(Zf[i + 1] + .45)], [X[i], top + .1, Z(Zf[i] + .45)], F.IVY, { seed: k * 2 + s + 1.86 + 1 }); continue; }
          if (type !== 'ivy') w.quad([X[i], y + .1, Z(zg[i])], [X[i + 1], y + .1, Z(zg[i + 1])], [X[i + 1], top + tall, Z(zg[i + 1])], [X[i], top + tall, Z(zg[i])], F.ROOM, { seed: sd + j, uv: [0, y, 0], u: [1, 0, 0] });
        }
        if (lod > 1) continue;
        if (lod) w.quad([xa, y - .4, Z(Zf[0] + .12)], [xa, y - .4, Z(46)], [xa, top, Z(46)], [xa, top, Z(Zf[0] + .12)], F.CONCRETE, { seed: sd }); else w.box(xa - .16, xa + .16, y - .4, top + .02, Z(Zf[0] + .12), Z(46), F.CONCRETE, { skip: s > 0 ? 'yYZ' : 'yYz', seed: sd });
        if (type === 'ivy' && !lod) { const Q = [[xa, y + .1, Z(Zf[0] + .5)], [xb, y + .1, Z(Zf[m] + .5)], [xb, top + .3, Z(Zf[m] + .5)], [xa, top + .3, Z(Zf[0] + .5)]]; S.ivy(Q, { cover: .72 + green * .28, seed: k * 2 + s + 2 }); }
        const P = X.map((x, i) => [x, y + lip - .12, Z(Zf[i] + .75)]), N = X.map((x, i) => { const a = Zf[Math.max(0, i - 1)], b2 = Zf[Math.min(m, i + 1)], dx = X[Math.min(m, i + 1)] - X[Math.max(0, i - 1)], g = (b2 - a) / dx, l = Math.hypot(1, g); return [g / l, 0, -s / l]; });
        if (!skip && (type === 'garden' || (type === 'ivy' && u < .3))) { S.body(P, N, 1.05, .85, sd); S.edge(P, N, { hedge: green < .26 ? 'fire' : green > .62 ? 'dark' : 'mixed', w: .8, s: .95, bare: .3, lip: .8, trail: { gap: .32, s: 1.1 } }); if (!lod && r.chance(.28)) S.plant(r.pick(['small', 'small2', 'maple']), xm, y + .1, Z(wallZ(xm, s, k, j, high) + 1.6), .66, green < .28 ? 'red' : r.pick(['leaf', 'olive', 'sage'])); }
        else if (!skip && green > .47) S.edge(P, N, { lip: .8, trail: { gap: .36 } });
        if (open && !skip && !lod) { for (let i = 0; i < m; i++) { const p = (i, h) => [X[i], y + h, Z(Zf[i] + .13)]; S.f.beam(p(i, 1.12), p(i + 1, 1.12), .07, .05, F.STEEL, { open: true }); S.f.quad(p(i, lip), p(i + 1, lip), p(i + 1, 1.1), p(i, 1.1), F.SLAT, { u: [1, 0, 0], seed: 4 }); } if (type === 'loggia' && r.chance(.5)) S.folk.push([lerp(xa, xb, r.range(.2, .8)), y + .1, Z(wallZ(xm, s, k, j, high) + 1.3), s > 0 ? Math.PI : 0]); }
        if ((type === 'garden' && (c + j) % 3 || type === 'tall' && !bay) && !lod) for (let i = 1; i < m; i++) w.box(X[i] - .07, X[i] + .07, y + .1, top + tall, Z(Zf[i] + .34), Z(Zf[i] + .86), F.CONCRETE, { skip: 'yY', seed: sd });
      }
      if (openBelow) openBelow = false;
    }
  }
}

/* ---------- decks and streets ---------- */
function decks(S) {
  const { lod, X0, X1, core, r } = S;
  for (const s of [-1, 1]) for (let k = 1; k <= 5; k++) {
    const y = k * 100, Z = z => s * z; level(S, k === 5 ? 500 : y); const { w } = S; const gaps = k < 5 ? BRIDGES.filter(b => b.deck === s && b.level === y).map(b => [b.x, b.w / 2 + 1.1]) : ROOF_BRIDGES.map(b => [b.X, b.w + .3]);
    const nx = lod ? 4 : 28, top = (z0, z1, nz) => w.grid(nx, nz, (i, j) => { const x = lerp(X0, X1, i / nx), z = lerp(z0, z1, j / nz); return [x, y, Z(z), x - 3500, Z(z)]; }, F.PAVE, { seed: 90, flip: s > 0 });
    top(EDGE, 46, lod ? 1 : 4); top(46, 97.5, 1); w.quad([X0, y - 1.2, Z(EDGE)], [X1, y - 1.2, Z(EDGE)], [X1, y - 1.2, Z(97)], [X0, y - 1.2, Z(97)], F.SOFFIT, {});
    w.box(X0, X1, y - 16, y - 14.7, Z(EDGE + .4), Z(97.5), F.CONCRETE, { under: F.SOFFIT, skip: 'xX', seed: 1 });
    w.quad([X0, y - 14.7, Z(31)], [X1, y - 14.7, Z(31)], [X1, y - 1.2, Z(31)], [X0, y - 1.2, Z(31)], F.ROOM, { seed: k * 3 + s, uv: [0, y - 14.7, 0], u: [1, 0, 0] });
    S.floor(X0, X1, Z(EDGE + .35), Z(FACE + 2), y); if (lod > 2) continue;
    // the lift lane shows between tall timber blades that echo the gills of the basins
    const st = lod ? 7 : 2.8; for (let x = X0 + st / 2; x < X1; x += st) { const d = .55 + .35 * Math.sin((x - 3500) * .09 + k); w.box(x - .1, x + .1, y - 15, y - 2.6, Z(EDGE - .1), Z(EDGE + d), F.TIMBER, { skip: 'yY', seed: x & 7 }); }
    w.box(X0, X1, y - 2.9, y - .02, Z(EDGE - .35), Z(EDGE + .05), F.CONCRETE, { skip: 'xX', seed: 3 }); w.box(X0, X1, y - 15.9, y - 14.6, Z(EDGE - .2), Z(EDGE + .5), F.BRONZE, { skip: 'xX' });
    if (lod < 2) { let a = X0; const seg = (p, q) => { if (q - p < 1) return; if (!lod) S.rail([p, y, Z(EDGE + .15)], [q, y, Z(EDGE + .15)]); const m = Math.max(1, Math.round((q - p) / 2.6)), P = [], N = []; for (let i = 0; i <= m; i++) { P.push([lerp(p, q, i / m), y - .5, Z(EDGE - .75)]); N.push([0, 0, -s]); } w.box(p, q, y - 1.1, y - .35, Z(EDGE - 1.25), Z(EDGE - .35), F.CONCRETE, { top: F.SOIL, seed: 2 }); S.body(P, N, .95, .6, k * 3 + s + 5); S.edge(P, N, { hedge: 'mixed', w: .6, s: .62, bare: .42, lip: .52, trail: { gap: .34 } }); }; for (const [c, h] of gaps.filter(g => g[0] > X0 - 9 && g[0] < X1 + 9).sort((p, q) => p[0] - q[0])) { seg(a, Math.min(X1, c - h)); a = Math.max(a, c + h); } seg(a, X1); }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
    const y = k * 100, Z = z => s * z; level(S, y); const { w } = S;
    const mass = (a, b, d0, d1) => { w.box(a, b, y, y + 84, Z(d0), Z(d1), F.CONCRETE, { front: F.ROOM, seed: 7 + k, u: [1, 0, 0], skip: 'yY' }); S.block(a, b, y, y + 84, Z(d0), Z(d1)); };
    for (const [a, b] of [[X0, core - 9.3], [core + 9.3, X1]]) mass(a, b, FACE + 2, 90); mass(core - 9.3, core + 9.3, 62.5, 90); if (lod > 1) continue;
    for (const [a, b] of [[X0, core - 11], [core + 11, X1]]) {
      // shop canopies with a lit edge, paired columns with a glazed foot, planters under small trees
      w.glow = .55; w.box(a, b, y + 4.4, y + 4.7, Z(FACE - 1.2), Z(FACE + 2), F.TIMBER, { skip: 'xX' }); w.glow = 0; w.box(a, b, y + 4.7, y + 4.95, Z(FACE - 1.3), Z(FACE + 2), F.BRONZE, { skip: 'xXy' }); w.box(a + .5, b - .5, y + 4.34, y + 4.41, Z(FACE - .9), Z(FACE - .55), F.LAMP, { skip: 'xXzZY' });
      for (let x = a + 3; x < b - 1; x += 9.2) for (const e of lod ? [.9] : [0, 1.8]) { w.box(x + e, x + e + .6, y, y + 14.9, Z(FACE - .1), Z(FACE + 1.3), F.CONCRETE, { skip: 'yY', seed: x | 0 }); w.box(x + e - .04, x + e + .64, y, y + 1.3, Z(FACE - .14), Z(FACE + 1.3), F.GLAZE, { skip: 'y', seed: 2 }); }
      w.box(a, b, y + 14.02, y + 14.12, Z(FACE - 4.2), Z(FACE - 3.9), F.LAMP, { skip: 'xXY' }); w.box(a, b, y + 14.12, y + 14.5, Z(FACE - 4.5), Z(FACE - 3.6), F.BRONZE, { skip: 'xXY' });
      if (k) for (let x = a + r.range(4, 8); x < b - 6; x += r.range(13, 20)) { const L = r.range(4, 8); if (BRIDGES.some(q => q.deck === s && q.level === y && Math.abs(x + L / 2 - q.x) < L / 2 + 4.5)) continue; const zc = 34.2, m = 14, oval = R => Array.from({ length: m + 1 }, (_, i) => { const t = i / m * TAU; return [x + L / 2 + Math.cos(t) * (L / 2) * R, Math.sin(t) * 1.15 * R + zc]; }), O = oval(1), I = oval(.86);
        w.grid(m, 2, (i, j) => [(j < 2 ? O : I)[i][0], y + (j ? .52 : 0), Z((j < 2 ? O : I)[i][1]), i * .8, j * .5], F.GLAZE, { closed: true, flip: s > 0, seed: 4 }); w.poly(I.slice(0, m).map(p => [p[0], y + .46, Z(p[1])]), F.SOIL, { n: [0, 1, 0] }); S.block(x, x + L, y, y + .55, Z(33), Z(35.4)); if (!lod) { S.hedge([x + .8, y + .45, Z(zc)], [x + L - .8, y + .45, Z(zc)], 1.5, 'mixed', { s: .9 }); S.plant(r.pick(['small', 'maple', 'small2']), x + L / 2, y + .5, Z(35), .70, r.pick(['leaf', 'red', 'olive', 'deep'])); } }
    }
    if (!lod) for (let i = 0, x = X0; i < (k ? 14 : 9); i++) { x += r.range(4, 15); if (x > X1 - 2) break; if (Math.abs(x - core) < 4) continue; group(S, x, y + .02, Z(r.chance(.5) ? r.range(40, 42.4) : r.range(35.6, 38)), r.pick([1, 2, 2, 3])); }
  }
}

function bridges(S) {
  for (const b of BRIDGES) if (b.bay === S.i) { level(S, b.level + 8); S.bridge(b.pts, b.w, { kind: b.kind, finish: F.CONCRETE, depth: b.w > 4.5 ? 1.7 : 1.3, planter: .95 }); if (S.lod < 2) for (let i = 1; i < b.pts.length - 1; i += 3) { const p = b.pts[i]; S.folk.push([p[0] + (i % 2 ? .6 : -.7), p[1], p[2], i % 2 ? .4 : 3.5]); } }
  // stair up the south wall to the canopy basin
  if (S.i === 26) { level(S, 1); const { w } = S, a = 3567, b = 3606.8; S.stair(b, 0, a, 14.4, 36.2, 39.2); w.box(a - 3, a, 13.8, 14.4, 36.2, 43, F.CONCRETE, { top: F.PAVE }); S.floor(a - 3, a, 36.2, 43, 14.4); S.stair(a, 14.4, b, 28, 40, 43); w.box(b, b + 3.4, 27.4, 28, LAND.z - .3, 43, F.CONCRETE, { top: F.PAVE, under: F.TIMBER }); S.floor(b, b + 3.4, LAND.z - .3, 43, 28); if (!S.lod) { S.rail([b + 3.3, 28, LAND.z], [b + 3.3, 28, 43]); S.rail([a - 2.9, 14.4, 36.3], [a - 2.9, 14.4, 43]); S.rail([a - 2.9, 14.4, 36.3], [a, 14.4, 36.3]); } }
}

function roof(S) {
  level(S, 500); const { w, r, lod, X0, X1, core } = S;
  for (const s of [-1, 1]) { const Z = z => s * z; w.box(X0, X1, 500, 501.1, Z(96.4), Z(97.5), F.CONCRETE, { skip: 'xX' });
    for (const [a, b] of [[X0 + 2, core - 12], [core + 12, X1 - 2]]) { w.box(a, b, 500, 500.5, Z(48), Z(92), F.CONCRETE, { top: F.LAWN }); S.floor(a, b, Z(48), Z(92), 500.5); if (lod < 3) { S.hedge([a + 1, 500.5, Z(49.4)], [b - 1, 500.5, Z(49.4)], 2, 'mixed', { s: 1 }); for (let i = 0; i < 22; i++) S.plant(r.pick(['oak', 'oak2', 'small', 'maple']), r.range(a + 5, b - 5), 500.4, Z(r.range(54, 88)), r.range(.7, 1), r.pick(['leaf', 'olive', 'deep', 'red'])); } }
    S.floor(X0, X1, Z(44), Z(96), 500); }
  for (const b of ROOF_BRIDGES) if (S.has(b.X)) { const h = b.w; w.box(b.X - h, b.X + h, 496.4, 500, -EDGE - .2, EDGE + .2, F.CONCRETE, { top: F.PAVE, under: F.TIMBER }); S.floor(b.X - h + .3, b.X + h - .3, -EDGE - .6, EDGE + .6, 500); for (const e of [-1, 1]) { if (lod < 2) S.rail([b.X + e * (h - .15), 500, -EDGE], [b.X + e * (h - .15), 500, EDGE]); S.hedge([b.X + e * (h - .9), 500.1, -EDGE], [b.X + e * (h - .9), 500.1, EDGE], .9, 'mixed', { s: .8 }); S.trail([b.X + e * h, 500, -EDGE], [b.X + e * h, 500, EDGE], [e, 0, 0], { gap: .3 }); } }
}

/* ---------- canyon floor: a dense, misty forest with a pool round every stem ---------- */
function forest(S) {
  level(S, 0); const { w, r, lod, X0, X1, core } = S, nx = lod > 1 ? 4 : 28, nz = lod > 1 ? 2 : 14; w.grid(nx, nz, (i, j) => { const x = lerp(X0, X1, i / nx), z = lerp(-44, 44, j / nz); return [x, -.02, z, x - 3500, z]; }, F.SOIL, { flip: true }); S.floor(X0, X1, -46, 46, 0);
  for (const s of [-1, 1]) { w.box(X0, X1, -.3, .02, s * 34.5, s * 46, F.PAVE, { skip: 'xXy' }); w.quad([X0, .03, s * 24], [X1, .03, s * 24], [X1, .03, s * 21], [X0, .03, s * 21], F.PAVE); }
  const pool = (x, z) => Math.min(...POOLS.map(p => Math.hypot(x - p.X, z - p.z) - p.r)), wet = (x, z) => Math.min(Math.abs(z - streamZ(x)) - 2.6, pool(x, z)), clear = (x, z) => Math.min(Math.hypot(x - 3563, z - 14) - 8, Math.hypot(x - 3426, z + 13) - 9), foot = (x, z) => x > 3560 && x < 3612 && z > 32;
  const tint = (x, z) => { const t = noise(x * .035, z * .05 + 9); return t > .80 ? r.pick(['amber', 'red', 'gold']) : t > .58 ? r.pick(['leaf', 'sage', 'leaf']) : t > .40 ? r.pick(['leaf', 'olive', 'sage']) : r.pick(['deep', 'teal', 'olive']); };
  const step = 6.1; for (let x = X0 + 1; x < X1 - 1; x += step) for (let z = -33; z < 33; z += step) { const px = x + r.range(0, step * .9), pz = z + r.range(0, step * .9), a = Math.abs(pz); if (wet(px, pz) < 1.2 || clear(px, pz) < 0 || foot(px, pz) || (a > 20.5 && a < 24.5) || a > 33.5 || (Math.abs(px - core) < 13 && a > 28)) continue;
    const u = r(), t = tint(px, pz), g = noise(px * .06 + 3, pz * .07); if (lod > 1 && u < .45 || g < .26) continue;       // groves and gaps
    const old = u < .16, kind = u < .38 ? 'wood' : u < .66 ? 'wood2' : 'wood3'; S.plant(kind, px, -.05, pz, old ? r.range(1.12, 1.3) : r.range(.72, 1.08), t, { tilt: .075, w: old ? 1.15 : r.range(.72, 1.12) });
    if (lod < 2 && g > .55 && r.chance(.45)) S.plant('wood3', px + r.range(-2.4, 2.4), -.05, pz + r.range(-1.6, 1.6), r.range(.45, .72), t, { tilt: .12, w: .85 }); }
  for (const p of POOLS) if (S.has(p.X)) S.water(p.X, .1, p.z, p.r, lod ? 14 : 30);
  if (lod > 2) return;
  // middle layer: shrubs of 1.5 to 4 m in thickets, ferns in sheets, straps where it is damp; open ground is left between them
  const walk = z => { const a = Math.abs(z); return a > 20.2 && a < 24.8 || a > 33.8; };
  if (lod < 2) for (let i = 0; i < 3400; i++) { const x = r.range(X0, X1), z = r.range(-33.5, 33.5), w = wet(x, z); if (w < .5 || walk(z) || foot(x, z)) continue; const g = noise(x * .11 + 7, z * .12) * .72 + noise(x * .37, z * .37) * .28, h = noise(x * .07 + 40, z * .08), c = clear(x, z);
    if (w < 3.4 && r.chance(.5)) S.plant(h > .5 ? 'fern' : 'strap', x, -.1, z, r.range(.8, 1.5), r.pick(['leaf', 'sage', 'deep']));
    else if (g > .60 && c > 0 && r.chance(.55)) { const big = r.chance(.34); S.plant(h > .55 ? 'bush2' : h > .35 ? 'bush' : 'feather', x, -.25, z, big ? r.range(2.0, 3.1) : r.range(1.0, 1.8), h > .74 && r.chance(.6) ? 'gold' : h > .5 ? r.pick(['leaf', 'olive', 'sage']) : r.pick(['deep', 'teal', 'deep', 'olive']), { h: r.range(.85, 1.3), tilt: .1 }); }
    else if (g > .34 && g < .62 && h > .30) S.plant('fern', x, -.12, z, r.range(.7, 1.35), h > .6 ? r.pick(['leaf', 'sage']) : r.pick(['deep', 'olive', 'leaf']), { tilt: .1 }); }
  if (!lod) for (let i = 0; i < 700; i++) { const x = r.range(X0, X1), z = r.range(-33, 33); if (wet(x, z) < 1 || walk(z)) continue; S.plant('litter', x, -.03, z, r.range(.6, 1.1), r.pick(['olive', 'gold', 'amber', 'olive'])); }
  // margins: the ground darkens and turns to wet gravel towards every pool and the stream; stones lie half sunk in groups
  for (const p of POOLS) if (S.has(p.X)) { const m = lod ? 16 : 40; w.grid(m, 3, (i, j) => { const a = i / m * TAU, e = noise(Math.cos(a) * 2 + p.X, Math.sin(a) * 2) * 1.6, R = p.r + [-.55, .05, 1.1 + e, 2.6 + e * 1.6][j]; return [p.X + Math.cos(a) * R, [-.02, .15, .05, -.015][j], p.z + Math.sin(a) * R, p.X + Math.cos(a) * R - 3500, p.z + Math.sin(a) * R, 0, [1, .95, .6, 0][j]]; }, F.SOIL, { closed: true, flip: true });
    for (let g = 0; g < 6; g++) { const a = g * 1.05 + r.range(-.3, .3); for (let i = 0; i < 4; i++) { const b = a + r.range(-.2, .2), d = p.r + r.range(-.5, 1.1); rock(S, p.X + Math.cos(b) * d, -.05, p.z + Math.sin(b) * d, i ? r.range(.25, .6) : r.range(.8, 1.5), 60); } }
    if (!lod) for (let i = 0; i < 74; i++) { const a = r() * TAU, d = p.r + r.range(.3, 1.9); if (noise(a * 1.6 + p.X, 3) < .36) continue; S.plant(i % 3 ? 'fern' : 'strap', p.X + Math.cos(a) * d, -.05, p.z + Math.sin(a) * d, r.range(.7, 1.4), r.pick(['leaf', 'deep', 'sage'])); } }
  for (const e of [-1, 1]) w.grid(lod ? 10 : 40, 2, (i, j) => { const x = lerp(X0, X1, i / (lod ? 10 : 40)), z = streamZ(x) + e * [2.1, 2.9, 4.6][j]; return [x, [-.02, .12, -.015][j], z, x - 3500, z, 0, [1, .85, 0][j]]; }, F.SOIL, { flip: e > 0 });
  for (let i = 0; i < 9; i++) { const x = r.range(X0, X1), e = r.chance(.5) ? 1 : -1; if (pool(x, streamZ(x)) < 1) continue; for (let k = 0; k < 3; k++) rock(S, x + r.range(-1.4, 1.4), -.05, streamZ(x) + e * r.range(2.5, 3.4), k ? r.range(.22, .5) : r.range(.6, 1.1), 60); }
}
/** a water-worn stone, smooth and low, about a third of it under ground */
function rock(S, x, y, z, s, wet = 0) {
  const { w, r, lod } = S, n = lod ? 5 : 9, m = lod ? 2 : 4, t = r() * TAU, q = r.range(.62, .95), h = r.range(.48, .72), o = r() * 50; w.grid(n, m, (i, j) => { const a = i / n * TAU, e = lerp(-.25, 1, j / m) * Math.PI / 2, c = Math.cos(e), g = j === m ? 1 : .82 + .36 * noise(Math.cos(a) * 1.3 + o, Math.sin(a) * 1.3 + j * .5), X = Math.cos(a) * c * s * g, Z = Math.sin(a) * c * s * g * q; return [x + X * Math.cos(t) - Z * Math.sin(t), y + Math.sin(e) * h * s, z + X * Math.sin(t) + Z * Math.cos(t), a * s, e * s]; }, F.ROCK, { closed: true, flip: true, seed: wet + r.int(0, 20) });
}

/* ---------- falling water and mist ---------- */
function air(S) {
  for (const [n, a0, a1, y] of SPILLS) { const b = BASINS[n]; if (!S.has(b.X)) continue; const R = b.R + .55, m = S.lod ? 2 : 4, W = R * (a1 - a0) * .97, h = b.y - .05 - y, thick = Math.min(1, .8 + h / 200), c = (a0 + a1) / 2, dc = Math.cos(c), ds = Math.sin(c);
    // the sheets keep their width to the bottom; the strands in them drift apart
    const path = (q, g = 0) => Array.from({ length: m + 1 }, (_, i) => { const a = lerp(a0, a1, .015 + .97 * i / m); return [b.X + Math.cos(a) * (R + q) - ds * g * (i / m - .5), b.z + Math.sin(a) * (R + q) + dc * g * (i / m - .5), dc, ds]; });
    if (S.lod < 2) S.fall.arc(path(0), b.y - .03, 0, [n + 1, 0, W, .9], RIM + .5);
    S.fall.arc(path(0), y, h, [n + 1, h, W, thick], .75); S.fall.arc(path(.05, .5), y, h, [n + 31, h, W + .5, .75 * thick], 1.45);
    // where it lands: foam with running rings, wet stones, a puff of spray
    const x = b.X + dc * (R + 1.1), z = b.z + ds * (R + 1.1), f = W * .5 + 1.7; S.fall.add([x - f, y + (y > 1 ? .12 : .16), z - f], [0, 0, f * 2], [f * 2, 0, 0], [-n - 1, 0, f * 2, .85]);
    if (y > 1 && S.lod < 2) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + n, d = W * .5 + .9 + (i * 37 % 5) * .12; rock(S, x + Math.cos(a) * d, y - .12, z + Math.sin(a) * d, .32 + (i * 53 % 7) * .07, 60); }
    if (S.lod < 2) for (const e of [.7, 2.3]) { const w2 = W * .6 + 3.2, t = [Math.cos(c + e), Math.sin(c + e)], up = clamp(h * .11, 2.6, 5.5); S.mist.add([x - t[0] * w2, y - up * .42, z - t[1] * w2], [t[0] * w2 * 2, 0, t[1] * w2 * 2], [0, up * 1.5, 0], [n * .7 + e, w2 * 2, up, .30]); } }
  for (let x = S.X0 + 8; x < S.X1; x += 19) { const a = S.r.range(-12, 12), h = S.r.range(8, 13); S.mist.add([x, .5, 24 + a], [S.r.range(-6, 6), 0, -48], [0, h, 0], [x * .13, 48, h, .15]); }
  for (const [X, y0, k] of [[3476, 60, .09], [3426, 80, .10], [3344, 60, .11], [3660, 70, .09]]) if (S.has(X)) S.veil.add([X, y0, 30], [0, 0, -60], [0, 325, 0], [X * .37 % 17, 60, 325, k]);
}

/** Everything in one bay, in slices: each yield is a point where the work may rest until the next frame. */
export function* fill(S) {
  decks(S); yield; for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { terraces(S, k, s); yield; }
  stems(S); yield; for (const b of BASINS) if (S.has(b.X)) { basin(S, b); if (b.n % 2) yield; } bridges(S); yield; roof(S); yield; forest(S); yield; if (S.lod < 3) air(S);
}
