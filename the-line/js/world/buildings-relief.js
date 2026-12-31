// The second scale of the pixel facade. Every clad face is cut into upright or lying cuboids of
// many sizes (1.2 to 16 m), each standing off by its own depth, so the wall is relief all the
// way down to the size of a person. Only what can be seen is built: fronts, and the steps between
// neighbours. lod 1 builds the larger cuboids, lod 0 splits each of those again, so the two agree.
import { rng } from '../core/rng.js';
import { ID, ROOM, FRONT, SIDES, BOTTOM } from './buildings-geo.js';
import { USE } from './buildings-layout.js';

/** Grain of a cell's cuboids, also read by the shader: 1 upright, 2 lying. */
export const upright = c => c.style === 'V' || (c.style !== 'H' && c.style !== 'T' && c.r >> 3 & 1) ? 1 : 2;
const clampLen = (x, a, b) => Math.min(b, Math.max(a, x));

function cut(q, wa, wb, ha, hb, r, out) {
  const w = q[1] - q[0], h = q[3] - q[2], canW = w >= wa * 2, canH = h >= ha * 2;
  if ((!canW && !canH) || (w <= wb && h <= hb && r.chance(.55))) { out.push(q); return; }
  const x = canW && (!canH || r.chance(w / wb / (w / wb + h / hb))), t = r.range(.26, .74);
  if (x) { const c = q[0] + clampLen(Math.round(w * t * 5) / 5, wa, w - wa); cut([q[0], c, q[2], q[3]], wa, wb, ha, hb, r, out); cut([c, q[1], q[2], q[3]], wa, wb, ha, hb, r, out); }
  else { const c = q[2] + clampLen(Math.round(h * t * 5) / 5, ha, h - ha); cut([q[0], q[1], q[2], c], wa, wb, ha, hb, r, out); cut([q[0], q[1], c, q[3]], wa, wb, ha, hb, r, out); }
}

/** Walls of cuboid a along one of its edges, down to each lower neighbour, or to the sheet behind where there is none. */
function steps(list, a, side, emit) {
  const [u0, u1, v0, v1] = a, x = side < 2, lo = x ? v0 : u0, hi = x ? v1 : u1, at = [u0, u1, v0, v1][side], opp = side ^ 1, gaps = [[lo, hi]];
  for (const b of list) {
    if (b === a || Math.abs(b[opp] - at) > .01) continue;
    const p = Math.max(lo, x ? b[2] : b[0]), q = Math.min(hi, x ? b[3] : b[1]); if (q - p < .01) continue;
    if (a.o - b.o > .02) emit(p, q, b.o);
    for (let i = gaps.length; i--;) { const [g0, g1] = gaps[i]; if (q <= g0 || p >= g1) continue; gaps.splice(i, 1); if (p - g0 > .01) gaps.push([g0, p]); if (g1 - q > .01) gaps.push([q, g1]); }
  }
  for (const [p, q] of gaps) emit(p, q, 0);
}

/** Set before anything is built: the low quality tier stops at the larger cuboids. */
export const detail = { fine: true };

/** Cover the rectangles in panels ([u0, u1, v0, v1] on frame F) with cuboids up to amp proud. */
export function cuboids(w, F, panels, c, lod, amp, hang = 0, light = 1, coarseOnly = lod > 0) {
  const r = rng(c.r, 31), up = upright(c) === 1, coarse = [], list = [];
  const P = up ? [2.2, 7, 6, 22] : [6, 24, 1.8, 6], tall = [.9, 3.4, 3, 11], wide = [3, 11, .8, 2.8];
  for (const p of panels) if (p[1] - p[0] > .3 && p[3] - p[2] > .3) cut(p, ...P, r, coarse);
  coarse.forEach((q, i) => {
    const s = rng(c.r, i, 77), pw = q[1] - q[0], ph = q[3] - q[2]; q.o = Math.round((.2 + (amp - .2) * Math.pow(s(), 1.15)) * 20) / 20;
    q.pal = s.chance(.8) ? c.pal : s.pick([ID.BLUE, ID.BRONZE, ID.STEEL, ID.BRONZE]); q.sd = c.sd + i * 37 & 255; q.i = i;
    q.lit = amp > .8 && light === 1 && pw > 2.4 && pw < 17 && ph > 2.7 && ph < 21 && s.chance(.3);
    // the lowest cuboids drop below the edge of the mass, each to its own length
    q.drop = hang > .8 && q[2] < .01 && s.chance(.7) ? Math.min(hang, s.range(.4, 1) * Math.min(hang, up ? 5 : 2)) : 0;
    if (coarseOnly || q.lit || !detail.fine) { list.push(q); return; }
    const kids = []; cut([q[0], q[1], q[2], q[3]], ...(up !== s.chance(.2) ? tall : wide), s, kids);   // one in five is cut across the grain
    kids.forEach((k, j) => { k.o = Math.round(Math.min(amp + .2, Math.max(.1, q.o + (kids.length > 1 ? s.range(-.7, .6) : 0))) * 20) / 20; k.pal = s.chance(.9) ? q.pal : ID.BLUE; k.sd = q.sd + j * 7 & 255; k.drop = q.drop && k[2] < .01 ? q.drop * s.range(.55, 1) : 0; list.push(k); });
  });
  for (const a of list) {
    const [u0, u1, v0, v1] = a, dk = .2 * light, set = () => w.set(a.pal, a.sd);
    if (a.lit) { const nx = Math.max(1, Math.round((u1 - u0) / 5)), ny = Math.max(1, Math.round((v1 - v0) / 6)); w.set(ID.GLASS, a.sd).rooms((u1 - u0) / nx, (v1 - v0) / ny, 6, [ROOM.STUDIO, ROOM.HALL, ROOM.HOME, ROOM.LIBRARY][a.i & 3]); w.front(F, u0, u1, v0, v1, a.o, 1, 1, nx, ny); }
    else { const deep = light * (.5 + .5 * Math.min(1, a.o / Math.min(1.1, amp * .5))); set(); w.front(F, u0, u1, v0, v1, a.o, deep, deep); }   // fronts lying deep between their neighbours are dimmer
    set();
    steps(list, a, 0, (p, q, o) => w.sideU(F, u0, -1, p, q, o, a.o, .62 * light, dk));
    steps(list, a, 1, (p, q, o) => w.sideU(F, u1, 1, p, q, o, a.o, .62 * light, dk));
    if (a.drop) w.box(F, u0, u1, -a.drop, 0, Math.min(-.6, a.o - 1.8), a.o, FRONT | SIDES | BOTTOM, .92, .5);
    else steps(list, a, 2, (p, q, o) => w.sideV(F, v0, -1, p, q, o, a.o, .5 * light, dk));
    steps(list, a, 3, (p, q, o) => w.sideV(F, v1, 1, p, q, o, a.o, light, .6 * light));
  }
}

const HOLE = { [USE.HALL]: ROOM.HALL, [USE.SPORT]: ROOM.SPORT, [USE.LIBRARY]: ROOM.LIBRARY };
/** Sparse, large, irregular openings in a clad face: { panels: what is left of it, holes }. */
export function openings(W0, H0, c, open) {
  const r = rng(c.r, 3), panels = [], holes = [], one = HOLE[c.use], hole = (u0, u1, v0, v1, kind) => holes.push({ u0, u1, v0, v1, kind, rec: r.range(1.2, 3.2), depth: kind === ROOM.SPORT ? 22 : kind === ROOM.LIBRARY ? 5 : 11, room: kind === ROOM.SPORT ? 25 : 13, sd: c.sd + holes.length * 71 & 255, loft: v1 - v0 > 7.5 && r.chance(.45) ? r.pick([.4, .6, 1]) : 0 });
  const around = (v0, v1) => { const h = holes[holes.length - 1]; if (h.v0 - v0 > .01) panels.push([0, W0, v0, h.v0]); if (v1 - h.v1 > .01) panels.push([0, W0, h.v1, v1]); if (h.u0 > .01) panels.push([0, h.u0, h.v0, h.v1]); if (W0 - h.u1 > .01) panels.push([h.u1, W0, h.v0, h.v1]); };
  if (one !== undefined) { hole(r.range(.8, W0 * .16 + .8), W0 - r.range(.8, W0 * .16 + .8), r.range(.6, H0 * .14 + .6), H0 - r.range(.8, H0 * .16 + .8), one); around(0, H0); return { panels, holes }; }
  if (!open || W0 < 4.6 || H0 < 5.5) return { panels: [[0, W0, 0, H0]], holes };
  // one candidate band every 22 m or so of height; about two in three stay blank
  const n = Math.max(1, Math.round(H0 / 22)), H = H0 / n;
  for (let i = 0; i < n; i++) {
    const v = i * H, w = Math.min(W0 - 1.4, r.range(5.5, 14)), h = Math.min(H - 1.4, r.range(6.5, 10));
    if (w < 3 || h < 3.4 || !r.chance(.74)) { panels.push([0, W0, v, v + H]); continue; }
    const u = r.range(.7, W0 - w - .7), y = v + r.range(.7, H - h - .7);
    hole(u, u + w, y, y + h, r.pick([ROOM.HALL, ROOM.HALL, ROOM.LIBRARY, ROOM.CAFE, ROOM.STUDIO, ROOM.HALL])); around(v, v + H);
  }
  return { panels, holes };
}
