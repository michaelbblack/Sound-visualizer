// Turns the massing into geometry, in two layers. W.mass holds the cuboids themselves, their
// openings and rooms: always drawn, and all that casts a shadow far away. W.fine holds what is
// only worth drawing near the visitor's own height: the second relief of small cuboids
// standing off every clad face and hanging under every overhang (buildings-relief.js), slabs,
// frames and balconies. At lod 2, and at other heights, the shader draws that relief instead.
import { rng, hash } from '../core/rng.js';
import { GLASS_IN } from '../config.js';
import { ID, ROOM, FRONT, UPOS, UNEG, TOP, BOTTOM, BACK, SIDES, SHELL, writers as W, faceCanyon, faceDesert, faceAlong, faceFlat, clip, solidBox, cross, unit, dot } from './buildings-geo.js';
import { USE, isTerrace, PARAPET } from './buildings-layout.js';
import { SIGNS } from './buildings-material.js';
import { cuboids, openings, upright } from './buildings-relief.js';

// room width, storey height, recess, room depth, room kind, chance of a pier at each room line
const SPEC = {
  [USE.HOME]: [4.9, 3.5, 1.4, 6, ROOM.HOME, .5], [USE.OFFICE]: [5.4, 3.5, .7, 9, ROOM.OFFICE, 0], [USE.STUDIO]: [6, 7, 1.1, 8, ROOM.STUDIO, 1],
  [USE.HALL]: [9, 8.4, 2.6, 13, ROOM.HALL, 0], [USE.LIBRARY]: [4.2, 9, 1.2, 5, ROOM.LIBRARY, 1], [USE.CLASS]: [7.6, 3.5, .5, 7.5, ROOM.CLASS, 0],
  [USE.SPORT]: [26, 18, 1.6, 22, ROOM.SPORT, 0], [USE.GLASS]: [4.4, 3.5, .25, 7, ROOM.OFFICE, 0], [USE.SHOP]: [7, 7, 2.2, 9, ROOM.SHOP, 0],
};
const near = (n, lo = 1) => Math.max(lo, Math.round(n));

function ring(w, F, W0, H0, mu, mb, mt) {
  w.front(F, 0, W0, 0, mb, 0); w.front(F, 0, W0, H0 - mt, H0, 0); w.front(F, 0, mu, mb, H0 - mt, 0); w.front(F, W0 - mu, W0, mb, H0 - mt, 0);
}
/** The four inner faces of an opening. */
function reveal(w, F, u0, u1, v0, v1, rec, c, soffit = ID.TIMBER, slots = 0) {
  w.set(c.pal, c.sd); w.sideU(F, u0, 1, v0, v1, -rec, 0, .95, .5); w.sideU(F, u1, -1, v0, v1, -rec, 0, .95, .5);
  w.set(ID.PAVE, c.sd); w.sideV(F, v0, 1, u0, u1, -rec, 0, 1, .6); w.set(soffit, c.sd, slots); w.sideV(F, v1, -1, u0, u1, -rec, 0, .85, .45);
}
function glass(w, F, u0, u1, v0, v1, o, nx, ny, depth, kind, sd, aoB = .8, aoT = .55, paint = 0) {
  w.set(ID.GLASS, sd, paint).rooms((u1 - u0) / nx, (v1 - v0) / ny, depth, kind); w.front(F, u0, u1, v0, v1, o, aoB, aoT, nx, ny);
}
/** A whole facade as one shaded quad: mostly blank sheet, with clusters of large windows. */
export function painted(w, F, W0, H0, c, aoB = 1, aoT = 1, use = c.use) {
  const s = SPEC[use] || SPEC[USE.OFFICE], tall = s[1] > 6 || c.sd % 3 > 0, nx = near(W0 / (tall ? 7.5 : 5.2)), ny = near(H0 / (tall ? 7 : 3.5));
  glass(w, F, 0, W0, 0, H0, 0, nx, ny, s[3], tall ? [ROOM.HALL, ROOM.STUDIO, ROOM.STUDIO, ROOM.CAFE][c.sd & 3] : s[4], c.sd, aoB, aoT, c.pal + 1);
}

function balcony(F, kind, u0, u1, v, p, c, r) {
  const m = W.fine, f = W.fine, g = W.rail; m.set(kind === 3 || c.pal < 3 ? c.pal : ID.STONE, c.sd);
  if (kind === 1) {                                       // triangular prow
    const uc = u0 + (u1 - u0) * (c.sd & 1 ? .32 : .68), P = (u, v, o) => [0, 1, 2].map(i => F.O[i] + F.U[i] * u + F.V[i] * v + F.N[i] * o), q = p * 1.35;
    m.poly([P(u0, v, 0), P(uc, v, q), P(u1, v, 0)], F.V, F.U); m.set(ID.TIMBER, c.sd); m.poly([P(u1, v - .24, 0), P(uc, v - .24, q), P(u0, v - .24, 0)], F.nV, F.U); m.set(c.pal, c.sd);
    for (const [a, oa, b, ob] of [[u0, 0, uc, q], [uc, q, u1, 0]]) {
      const l = Math.hypot(b - a, ob - oa), U = [0, 1, 2].map(i => (F.U[i] * (b - a) + F.N[i] * (ob - oa)) / l), n = cross(U, F.V), G = { ...F, O: P(a, v, oa), U, N: n, nU: U.map(x => -x), nN: n.map(x => -x) };
      m.front(G, 0, l, -.24, .1, 0); g.front(G, 0, l, .1, 1.02, 0); f.set(ID.DARK); f.box(G, 0, l, 1.02, 1.08, -.05, .02, FRONT | TOP);
    }
    return;
  }
  if (kind === 2) {                                       // curved lip in white
    const N = 5, w0 = u1 - u0; let a = u0, oa = 0; m.set(ID.STONE, c.sd);
    for (let i = 1; i <= N; i++) {
      const t = i / N, b = u0 + w0 * (1 - Math.cos(t * Math.PI)) / 2, ob = p * Math.pow(Math.sin(t * Math.PI), .55) + (i === N ? 0 : 0), l = Math.hypot(b - a, ob - oa) || 1;
      const U = [0, 1, 2].map(j => (F.U[j] * (b - a) + F.N[j] * (ob - oa)) / l), n = cross(U, F.V), O = [0, 1, 2].map(j => F.O[j] + F.U[j] * a + F.V[j] * v + F.N[j] * oa), G = { ...F, O, U, N: n, nU: U.map(x => -x), nN: n.map(x => -x) };
      m.front(G, 0, l, -.3, .62, 0); f.set(ID.STONE, c.sd); f.front({ ...G, O: [0, 1, 2].map(j => O[j] + U[j] * l), U: G.nU, N: G.nN, nU: U, nN: n }, 0, l, 0, .62, .12, .7, .8); f.sideV(G, .62, 1, 0, l, -.12, 0);
      const P = (u, vv, o) => [0, 1, 2].map(j => F.O[j] + F.U[j] * u + F.V[j] * vv + F.N[j] * o); m.set(ID.STONE, c.sd); m.poly([P(a, v, 0), P(a, v, oa), P(b, v, ob), P(b, v, 0)], F.V, F.U); m.poly([P(b, v - .3, 0), P(b, v - .3, ob), P(a, v - .3, oa), P(a, v - .3, 0)], F.nV, F.U);
      a = b; oa = ob;
    }
    return;
  }
  const t = .24; m.front(F, u0, u1, v - t, v + (kind === 3 ? .82 : .06), p); m.sideV(F, v, 1, u0, u1, 0, p, 1, .7); m.set(ID.TIMBER, c.sd); m.sideV(F, v - t, -1, u0, u1, 0, p, .9, .5);
  m.set(c.pal < 3 || kind === 3 ? c.pal : ID.STONE, c.sd); m.sideU(F, u0, -1, v - t, v + (kind === 3 ? .82 : .06), 0, p, 1, .7); m.sideU(F, u1, 1, v - t, v + (kind === 3 ? .82 : .06), 0, p, 1, .7);
  if (kind === 3) {                                       // planted box
    f.set(ID.HEDGE, r.int(0, 255)); let u = u0 + .1; while (u < u1 - .3) { const l = Math.min(u1 - .1 - u, r.range(.5, 1.5)), a = r.range(.12, .55); f.box(F, u, u + l, v + .75, v + .82 + a, p - r.range(.5, .75), p + r.range(-.04, .16), FRONT | TOP | SIDES | BACK, 1); if (r.chance(.4)) f.box(F, u + .05, u + l * .8, v + r.range(-.5, .3), v + .8, p, p + .1, FRONT | SIDES | BOTTOM); u += l; }
  } else { g.front(F, u0, u1, v + .06, v + 1.04, p - .03); g.sideU(F, u0 + .03, -1, v + .06, v + 1.04, 0, p); g.sideU(F, u1 - .03, 1, v + .06, v + 1.04, 0, p); f.set(ID.DARK); f.box(F, u0, u1, v + 1.04, v + 1.09, p - .07, p, FRONT | TOP); }
}

/** Real facade on one face. H0 x W0 metres; blank = no projections (portal walls, flanks). */
export function facade(F, W0, H0, c, lod, aoT = 1, flat = false) {
  const m = W.mass, f = W.fine, r = rng(c.r, 7), use = c.use, s = SPEC[use];
  if (!s || W0 < 2.6 || H0 < 2.9) { m.set(c.pal, c.sd, upright(c)); m.front(F, 0, W0, 0, H0, 0, 1, aoT); return; }
  const [rw, fh, rec0, depth, kind, pier] = s;
  const mu = use === USE.GLASS ? .12 : .35, mb = use === USE.GLASS ? .15 : .3, mt = .4, rec = flat ? Math.min(rec0, .6) : rec0;
  const w = W0 - 2 * mu, h = H0 - mb - mt, nx = near(w / rw), ny = near(h / fh), dw = w / nx, dh = h / ny;
  m.set(c.pal, c.sd); ring(m, F, W0, H0, mu, mb, mt); reveal(m, F, mu, W0 - mu, mb, H0 - mt, rec, c);
  glass(m, F, mu, W0 - mu, mb, H0 - mt, -rec, nx, ny, depth, kind, c.sd, .85, .6);
  // slabs and piers
  const slab = use === USE.GLASS ? .1 : use === USE.CLASS ? .55 : use === USE.OFFICE ? .3 : .17, so = use === USE.HOME || use === USE.STUDIO ? 0 : -.08;
  for (let i = 1; i < ny; i++) { f.set(use === USE.GLASS ? ID.DARK : c.pal, c.sd); const v = mb + i * dh; f.box(F, mu, W0 - mu, v - slab, v + slab, -rec, so, FRONT | TOP | (lod ? 0 : BOTTOM), 1, .55); if (lod) { f.set(ID.TIMBER, c.sd); f.sideV(F, v - slab, -1, mu, W0 - mu, -rec, so, .85, .45); } }
  if (pier) for (let i = 1; i < nx; i++) if (r.chance(pier)) { const u = mu + i * dw; f.set(c.pal, c.sd); f.box(F, u - .14, u + .14, mb, H0 - mt, -rec, so - .02, FRONT | SIDES, 1, .55); }
  if (lod > 1 || flat) return;
  if (use === USE.OFFICE) {                               // vertical fins, spacing differs by building
    const p = [1.35, 1.8, 2.7][c.sd % 3], k = near(w / p) >> (lod ? 1 : 0), out = r.range(.05, .55); f.set(c.sd & 8 ? ID.BRONZE : c.pal < 2 ? ID.STONE : c.pal, c.sd);
    for (let i = 1; i < k; i++) { const u = mu + i * w / k; f.box(F, u - .05, u + .05, mb, H0 - mt, -rec + .05, out, lod ? FRONT | SIDES : FRONT | SIDES | BOTTOM); }
  } else if (use === USE.CLASS && !lod) {                 // sunshades in warm timber
    f.set(ID.TERRA, c.sd); for (let i = 0; i < ny; i++) { const v = mb + (i + 1) * dh - slab; f.box(F, mu, W0 - mu, v - .1, v - .03, -rec, .7, FRONT | TOP | BOTTOM); f.box(F, mu, W0 - mu, v - .5, v - .43, .1, .7, FRONT | TOP | BOTTOM); }
  } else if (use === USE.STUDIO && !lod) {
    f.set(ID.DARK); for (let i = 0; i < nx; i++) { const u = mu + (i + .5) * dw; f.box(F, u - .07, u + .07, mb, H0 - mt, -rec, -rec + .2, FRONT | SIDES); }
    for (let i = 0; i < ny; i++) if (r.chance(.6)) { const j = r.int(0, nx - 1), u = mu + j * dw; balcony(F, r.chance(.5) ? 0 : 3, u + .3, u + dw - .3, mb + i * dh + .02, r.range(1, 1.8), c, r); }
  } else if (use === USE.HOME) {
    const type = [0, 1, 0, 2, 3, 3, 0][c.sd % 7], through = c.style === 'H' || c.style === 'T' ? r.chance(.6) : false, p = r.range(1.1, 2.1);
    for (let i = 0; i < ny; i++) {
      const v = mb + i * dh + slab;
      if (lod) { if (r.chance(.8)) { const a = through ? 0 : r.int(0, nx - 1), b = through ? nx : Math.min(nx, a + r.int(1, 2)), u0 = mu + a * dw + .15, u1 = mu + b * dw - .15, up = type > 1 ? .8 : .1; f.set(c.pal, c.sd); f.box(F, u0, u1, v - .24, v + up, 0, p, FRONT | TOP | (c.r >> i & 1 ? UPOS : UNEG)); f.set(ID.TIMBER, c.sd); f.sideV(F, v - .24, -1, u0, u1, 0, p, .9, .5); } continue; }
      if (through) { if (r.chance(.85)) balcony(F, type === 3 ? 3 : 0, mu + r.pick([0, dw]) * (nx > 2 ? 1 : 0) + .1, W0 - mu - .1, v, p, c, r); continue; }
      for (let j = 0; j < nx; j++) if (r.chance(.74)) balcony(F, type, mu + j * dw + .2, mu + (j + 1) * dw - .2, v, p * r.range(.8, 1.15), c, r);
    }
  }
}
/**
 * A clad face: metal or stone sheet with at most a few large openings, and the second relief of
 * small cuboids over it. amp: how far they may stand proud; hang: how far they may drop below the face.
 */
export function wall(F, W0, H0, c, lod, { aoT = 1, amp = 2.4, hang = 0, deep = true, open = c.use !== USE.CLAD } = {}) {
  const m = W.mass, f = W.fine, vert = upright(c), { panels, holes } = openings(W0, H0, c, open);
  m.set(c.pal, c.sd, vert); for (const [u0, u1, v0, v1] of panels) m.front(F, u0, u1, v0, v1, 0, 1, aoT);
  for (const h of holes) {
    const w = h.u1 - h.u0, t = h.v1 - h.v0, rec = deep ? h.rec : .5, nx = near(w / h.room), ny = near(t / 10), warm = c.r >> 5 & 1;
    if (lod > 1) { glass(m, F, h.u0, h.u1, h.v0, h.v1, 0, nx, ny, h.depth, h.kind, h.sd, .8, .6); continue; }
    m.set(warm ? ID.TERRA : c.pal, h.sd); m.sideU(F, h.u0, 1, h.v0, h.v1, -rec, 0, .95, .6); m.sideU(F, h.u1, -1, h.v0, h.v1, -rec, 0, .95, .6);
    m.set(ID.PAVE, c.sd); m.sideV(F, h.v0, 1, h.u0, h.u1, -rec, 0, 1, .6); m.set(ID.TIMBER, c.sd, 1); m.sideV(F, h.v1, -1, h.u0, h.u1, -rec, 0, .9, .6);
    glass(m, F, h.u0, h.u1, h.v0, h.v1, -rec, nx, ny, h.depth, h.kind, h.sd, .95, .75);
    if (lod) continue;
    f.set(ID.DARK); const k = near(w / 3.1); for (let i = 0; i <= k; i++) { const u = h.u0 + i * w / k; f.box(F, u - .05, u + .05, h.v0, h.v1, -rec, -rec + .16, FRONT | SIDES); }
    if (h.loft) { f.set(c.pal, c.sd); f.box(F, h.u0, h.u0 + w * h.loft, h.v0 + t * .48, h.v0 + t * .48 + .34, -rec, -.25, FRONT | UPOS | UNEG | TOP | BOTTOM, 1, .6); W.rail.front(F, h.u0, h.u0 + w * h.loft, h.v0 + t * .48 + .34, h.v0 + t * .48 + 1.4, -.3); }
    f.set(ID.LAMP); f.box(F, h.u0 + .4, h.u1 - .4, h.v1 - .06, h.v1, -rec + .3, -rec + .4, BOTTOM | FRONT);
    if (rec > .8) { W.rail.front(F, h.u0, h.u1, h.v0, h.v0 + 1.05, -.12); f.set(ID.DARK); f.box(F, h.u0, h.u1, h.v0 + 1.05, h.v0 + 1.1, -.16, -.08, FRONT | TOP); }
  }
  if (lod < 2 && amp > 0) cuboids(f, F, panels, c, lod, amp, hang, 1, lod > 0 || !deep);
}

/** Boulevard frontage, 14 m high: arcaded shops below, two storeys or a tall hall above. */
function shopfront(F, W0, H0, c, lod, flat, solid) {
  if (lod > 1) {                                          // two flat quads
    const t = c.sd % 5 < 2 ? 9.8 : 5.6; glass(W.mass, F, 0, W0, 0, t, 0, near(W0 / 7), 1, 9, c.sd % 3 ? ROOM.SHOP : ROOM.HALL, c.sd, .8, .5); W.mass.set(c.pal, c.sd, upright(c)); W.mass.front(F, 0, W0, t, H0, 0, .9, .7); return;
  }
  const r = rng(c.r, 17), m = W.mass, f = W.fine, kind = r(), tall = kind < .24, full = kind > .86, H1 = full ? 12.6 : tall ? 9.8 : 5.6, rec = flat ? .5 : full ? 1.2 : r.pick([1.6, 2.2, 2.8]), pw = .55;
  const type = full ? ROOM.HALL : tall ? r.pick([ROOM.HALL, ROOM.CAFE, ROOM.SPORT, ROOM.CAFE]) : r.pick([ROOM.SHOP, ROOM.CAFE, ROOM.SHOP, ROOM.CLASS, ROOM.CAFE, ROOM.HALL, ROOM.LIBRARY]);
  const w = W0 - 2 * pw, nx = near(w / (type === ROOM.SPORT ? 14 : 6.5));
  m.set(c.pal, c.sd); m.front(F, 0, pw, 0, H0, 0); m.front(F, W0 - pw, W0, 0, H0, 0); m.front(F, pw, W0 - pw, H1, H1 + .9, 0); m.front(F, pw, W0 - pw, H0 - .5, H0, 0, 1, .7);
  reveal(m, F, pw, W0 - pw, 0, H1, rec, c, ID.TIMBER, 1);
  glass(m, F, pw, W0 - pw, 0, H1, -rec, nx, 1, tall || full ? 12 : 9, type, c.sd, .9, .65);
  if (lod < 2) {
    f.set(ID.DARK); const k = near(w / 1.9); if (!lod) for (let i = 0; i <= k; i++) f.box(F, pw + i * w / k - .035, pw + i * w / k + .035, 0, H1, -rec, -rec + .13, FRONT | SIDES);
    f.box(F, pw, W0 - pw, 2.62, 2.72, -rec, -rec + .15, FRONT | TOP | BOTTOM); 
    if (!lod) {
      const u = pw + (r.int(0, k - 1) + .5) * w / k, a = w / k * .5; f.box(F, u - a, u + a, 2.72, 2.84, -rec, -rec + 1.1, SHELL); f.box(F, u - .05, u - .02, .9, 1.7, -rec + .13, -rec + .2, SHELL); f.box(F, u + .02, u + .05, .9, 1.7, -rec + .13, -rec + .2, SHELL);   // entrance canopy and pulls
      f.set(ID.LAMP); f.box(F, pw + .3, W0 - pw - .3, H1 - .05, H1, -rec + .28, -rec + .36, BOTTOM | FRONT);
      if (!full) { const n = c.r % SIGNS, sw = 3.4, su = pw + r.range(.4, Math.max(.5, w - sw - .4)), s = W.sign, k0 = s.n; s.front(F, su, su + sw, H1 + .22, H1 + .22 + sw / 8, .03); const uv = s.uv, t = 1 - (n + 1) / 16; [0, 0, 1, 0, 1, 1, 0, 1].forEach((q, i) => { uv[k0 * 2 + i] = i & 1 ? t + q / 16 : q; }); }
      if (!flat && w > 9) { f.set(c.pal, c.sd); f.box(F, W0 / 2 - .3, W0 / 2 + .3, 0, H1, -.6, 0, FRONT | SIDES | BACK); }
    }
  }
  const v0 = H1 + .9, h = H0 - .5 - v0;
  if (h > 1.5 && c.r % 5 < 3) {                             // most frontages are blank metal above the shops, with small cuboids
    m.set(c.pal, c.sd, upright(c)); m.front(F, pw, W0 - pw, v0, v0 + h, 0); cuboids(f, F, [[0, W0, v0 - .3, H0 - .1]], c, lod, flat ? .5 : .9, 0);
  } else if (h > 1.5) {
    const ny = near(h / 3.4), n2 = near(w / 4.6), rk = c.sd % 3 ? ROOM.OFFICE : ROOM.CLASS, rc = flat ? .3 : .55; reveal(m, F, pw, W0 - pw, v0, v0 + h, rc, c, ID.TIMBER); glass(m, F, pw, W0 - pw, v0, v0 + h, -rc, n2, ny, 7, rk, c.sd + 40, .9, .7);
    for (let i = 1; i < ny; i++) { f.set(c.pal, c.sd); f.box(F, pw, W0 - pw, v0 + i * h / ny - .2, v0 + i * h / ny + .2, -rc, -.02, FRONT | TOP | BOTTOM); }
    if (!lod && c.sd % 4) { f.set(c.sd & 1 ? ID.TERRA : ID.BRONZE, c.sd); const k = near(w / (.55 + c.sd % 5 * .32)); for (let i = 1; i < k; i++) f.box(F, pw + i * w / k - .045, pw + i * w / k + .045, v0, v0 + h, -rc + .04, -.03, FRONT | SIDES); }
  }
  if (solid && !flat) solid(rec);
}

function bars(L, lod) {
  const s = L.side, y = L.k * 100, m = W.mass;
  for (const b of L.solids) {
    const ct = Math.cos(b.tilt), a = unit([ct * Math.cos(b.yaw), Math.sin(b.tilt), s * ct * Math.sin(b.yaw)]), n = unit(cross(a, [0, 1, 0])); let up = cross(n, a); if (up[1] < 0) up = up.map(q => -q);
    const c = [b.c[0], y + b.c[1], s * b.c[2]], wedge = b.kind === 'wedge', half = wedge ? b.size : [b.len / 2, b.S / 2, b.S / 2];
    const cutAll = S => { let q = S; for (const [nn, d] of [[[1, 0, 0], b.x1], [[-1, 0, 0], -b.x0], [[0, 1, 0], y + 83.9], [[0, -1, 0], -(y + 14.4)], [[0, 0, s], GLASS_IN - .05], [[0, 0, -s], -15]]) q = clip(q, nn, d); return q; };
    let S = solidBox(c, a, up, n, ...half);
    if (wedge) for (const [q0, q1, q2, q3] of b.cuts) { const d = unit([q0, q1, s * q2]); S = clip(S, d, dot(d, c) + q3 * (Math.abs(dot(d, a)) * half[0] + Math.abs(dot(d, up)) * half[1] + Math.abs(dot(d, n)) * half[2])); }
    S = cutAll(S); const nf = near(b.S / 3.9 || half[1] / 1.95), fh = half[1] * 2 / nf, lowY = y + b.c[1] - 40;
    if (!wedge) garden(b, c, a, n, ct, cutAll, lod);
    S.forEach((f, i) => {
      const flank = Math.abs(dot(f.n, n)) > .99, down = f.n[1] < -.6, sky = f.n[1] > .6;
      const t = flank ? cross(up, f.n) : unit(Math.abs(f.n[1]) < .95 ? cross([0, 1, 0], f.n) : a), org = flank ? [0, 1, 2].map(q => c[q] + f.n[q] * half[2] - t[q] * half[0] - up[q] * half[1]) : f.pts[0];
      const tm = Math.abs(f.n[1]) > .6 ? a : t;                                 // grain runs along the bar on tops and soffits
      const ao = p => f.n[2] * s > .3 ? .6 : Math.min(1, .62 + (p[1] - lowY) / 90);
      if (flank && (!wedge || i % 2)) { m.set(ID.GLASS, b.sd + 3, b.pal + 1).rooms(5.5, fh, 8, ROOM.OFFICE); m.poly(f.pts, f.n, t, 1 / 5.5, 1 / fh, ao, org); }
      else if (f.cut && !down && !sky) { m.set(ID.GLASS, b.sd, b.pal + 1).rooms(5, 3.7, 9, wedge ? ROOM.HALL : ROOM.OFFICE); m.poly(f.pts, f.n, t, 1 / 5, 1 / 3.7, ao); }
      else { m.set(down ? (b.pal === ID.TERRA ? ID.TERRA : ID.TIMBER) : sky && f.n[1] > .8 ? ID.LAWN : b.pal, b.sd + i * 9, down ? 1 : 0); m.poly(f.pts, f.n, tm, 1, 1, ao); }
    });
    if (lod < 2 && !wedge) for (const e of [-1, 1]) for (let i = 0; i <= nf; i++) {       // ledges at every storey
      const edge = i === 0 || i === nf, ho = edge ? .55 : .28, q = [0, 1, 2].map(j => c[j] + n[j] * e * (half[2] + ho) + up[j] * (i * fh - half[1] + (i === 0 ? .3 : i === nf ? -.3 : 0)));
      for (const f of cutAll(solidBox(q, a, up, n, half[0], edge ? .5 : .16, ho))) { m.set(b.pal, b.sd + 1); m.poly(f.pts, f.n, Math.abs(dot(f.n, a)) > .9 ? unit(cross(up, f.n)) : a); }
    }
  }
}
/** The back of an oblique bar, stepped into level roof gardens: lawns, paved courts with skylights, a hedge at each riser. */
function garden(b, c, a, n, ct, cutAll, lod) {
  const m = W.mass, Y = [0, 1, 0], ah = unit([a[0], 0, a[2]]), rise = Math.abs(a[1] / ct), up = Math.sign(a[1]) || 1, H = b.len * ct, N = Math.round(H / (lod > 1 ? 11 : 5.6)), L = H / N, r = rng(b.sd, 415), hw = b.S / 2;
  const box = (x, y, z, hx, hy, hz, id, sd, topId = id) => {
    const o = [c[0] + ah[0] * x + n[0] * z, y - hy, c[2] + ah[2] * x + n[2] * z];
    for (const f of cutAll(solidBox(o, ah, Y, n, hx, hy, hz))) { if (f.n[1] < -.9) continue; const top = f.n[1] > .9; m.set(top ? topId : id, sd & 255); m.poly(f.pts, f.n, top ? ah : cross(Y, f.n), 1, 1, () => top ? .9 : .7); }
  };
  const back = c[1] + b.S / 2 / ct;                          // the sloping back above the middle of the bar
  for (let i = 0; i < N; i++) {
    const x = (i + .5) * L - H / 2, y = back + (x * up + L / 2) * rise + .3, kind = r(), sd = b.sd + i * 23, court = kind > .62;
    box(x, y, 0, L / 2, rise * L / 2 + .7, hw - .45, i % 3 ? b.pal : ID.BLUE, sd, court ? ID.PAVE : ID.LAWN); if (lod > 1) continue;
    const lip = x - up * (L / 2 - .35);
    box(lip, y + r.range(.5, 1.1), r.range(-1.5, 1.5), .4, .6, hw - r.range(1.2, 3), ID.HEDGE, sd);
    if (court) for (const e of [-1, 1]) { const w = r.range(1.2, 2.2), z = e * hw * .45; box(x + up * .4, y + .42, z, L * .28, .3, w, ID.DARK, sd); m.set(ID.GLASS, sd).rooms(2.4, 2, 4, ROOM.STUDIO); const P = (u, v) => [c[0] + ah[0] * (x + up * .4 + u) + n[0] * (z + v), y + .43, c[2] + ah[2] * (x + up * .4 + u) + n[2] * (z + v)], q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => P(u * (L * .28 - .15), v * (w - .15))); if (cross(ah, n)[1] < 0) q.reverse(); let inside = true; for (const p of q) if (p[0] < b.x0 || p[0] > b.x1) inside = false; if (inside) m.poly(q, Y, ah, 1 / 2.4, 1 / 2); }
    else if (r.chance(.6)) box(x, y + r.range(.7, 1.5), r.range(-.5, .5) * hw, r.range(.6, 1.3), .9, r.range(.7, 1.6), ID.HEDGE, sd + 9);
  }
}
function pods(L, lod) {
  const nu = [44, 28, 14][lod], nv = [22, 14, 8][lod], m = W.mass, s = L.side, y = L.k * 100, sp = (t, e) => Math.sign(t) * Math.pow(Math.abs(t), 2 / e);
  for (const b of L.pods) {
    const ph0 = b.sd * .37, cu = near(2 * Math.PI * (b.rx + b.rz) / 2 / 4.2), cv = near(Math.PI * b.ry / 3.9), k = m.n; m.set(ID.GLASS, b.sd, b.pal + 1).rooms(4.2, 3.7, 6, ROOM.HOME);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const th = i / nu * Math.PI * 2, ph = (j / nv - .5) * Math.PI, cp = Math.cos(ph), x = sp(Math.cos(th), b.e) * sp(cp, b.e), yy = sp(Math.sin(ph), b.e), z = sp(Math.sin(th), b.e) * sp(cp, b.e);
      const q = unit([Math.sign(x) * Math.pow(Math.abs(x), b.e - 1) / b.rx, Math.sign(yy) * Math.pow(Math.abs(yy), b.e - 1) / b.ry, Math.sign(z) * Math.pow(Math.abs(z), b.e - 1) / b.rz]), t = unit(Math.abs(q[1]) > .98 ? [1, 0, 0] : cross([0, 1, 0], q));
      const k2 = 1 + .13 * Math.sin(2 * th + ph0) * cp + .07 * Math.sin(3 * th + ph0 * 2 + yy * 2);           // pebble, not ball
      m.vert(b.x + x * b.rx * k2 + yy * 4 * Math.sin(ph0), y + b.y + yy * b.ry * (1 + .12 * Math.cos(th + ph0)), s * Math.max(b.d + z * b.rz * k2, 13), -i / nu * cu, j / nv * cv, ...q, ...t, .72 + .28 * yy);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i, c = a + nu + 1; m.idx.set([a, c, a + 1, a + 1, c, c + 1], m.i); m.i += 6; }
  }
}

// uses faced with sheet metal or stone rather than storeys of windows
const SOLID = new Set([USE.CLAD, USE.METAL, USE.HALL, USE.SPORT, USE.LIBRARY]);

export function buildLevel(L, lod, solids) {
  const s = L.side, y = L.k * 100, m = W.mass, f = W.fine;
  const hangs = new Map(); for (const q of L.soffits) if (q.d1 - q.d0 > 1.5 && q.o?.use !== USE.PORTAL) hangs.set(q.c, Math.min(hangs.get(q.c) ?? 9, y + q.y - (y + 14)));
  for (const c of L.cells) {
    const w = c.x1 - c.x0, h = c.y1 - c.y0, F = faceCanyon(s, c.x0, c.x1, y + c.y0, c.d), aoT = c.y1 > 80 ? .62 : c.d > 50 ? .6 : .92;
    if (c.use !== USE.PORTAL && c.use !== USE.VOID) {
      if (c.use === USE.SHOP) shopfront(F, w, h, c, lod, false, solids && (rec => { const p = (x0, x1, d0) => solids.push({ x0, x1, y0: y, y1: y + 14, z0: s > 0 ? d0 : -98, z1: s > 0 ? 98 : -d0 }); p(c.x0, c.x1, c.d + rec); p(c.x0, c.x0 + .55, c.d); p(c.x1 - .55, c.x1, c.d); }));
      else if (c.use === USE.BLIND) { m.set(c.pal, c.sd); m.front(F, 0, w, 0, h, 0, 1, aoT); }
      else if (SOLID.has(c.use)) wall(F, w, h, c, lod, { aoT, amp: c.fixed ? .9 : Math.min(3, c.d - 12), hang: Math.min(5, hangs.get(c) || 0) });
      else if (lod < 2) facade(F, w, h, c, lod, aoT); else painted(m, F, w, h, c, 1, aoT);
      const D = faceDesert(s, c.x0, c.x1, y + c.y0, GLASS_IN); painted(m, D, w, h, c, 1, 1, SOLID.has(c.use) || c.use === USE.BLIND ? USE.OFFICE : c.use);
    }
  }
  if (solids) for (const c of L.cells) if (c.fixed && (c.use === USE.CLAD || c.use === USE.BLIND)) solids.push({ x0: c.x0, x1: c.x1, y0: y, y1: y + 14, z0: s > 0 ? c.d : -98, z1: s > 0 ? 98 : -c.d });
  for (const q of L.sides) {
    const c = q.c, w = q.d1 - q.d0, h = q.y1 - q.y0, F = faceAlong(s, q.nx, q.x, y + q.y0, q.d0, q.d1), outerRight = q.nx * s < 0;      // is the canyon end at high u?
    const quad = (id, pa) => { m.set(id, c.sd, pa); const a0 = outerRight ? .5 : 1, a1 = outerRight ? 1 : .5, deep = w > 14 ? .75 : 1; m.quad(F, 0, 0, 0, w, 0, 0, 0, h, 0, w, h, F.N, F.U, a0 * deep, a1, a1, a0 * deep); };
    if (!q.blank && w > 5 && h > 3.4) {
      const portal = q.o?.use === USE.PORTAL || q.o?.use === USE.VOID;
      if (c.use === USE.SHOP) { const n = near(w / 11), dw = w / n; for (let i = 0; i < n; i++) { const G = { ...F, O: [0, 1, 2].map(j => F.O[j] + F.U[j] * i * dw) }, cc = { ...c, r: c.r + i * 977 >>> 0, sd: c.sd + i * 37 & 255 }; if (lod < 2) shopfront(G, dw, h, cc, lod, true); else painted(m, G, dw, h, cc, .8, .7); } continue; }
      // flanks are what you see looking along the canyon: clad and in relief too, with the odd opening
      const core = Math.abs(Math.abs(q.x) - 11) < .02, cc = { ...c, r: hash(c.r, q.nx + 3, Math.round(q.y0 * 10)), sd: c.sd + 23 & 255 };
      if (!portal && c.r % 7 < 6) wall(F, w, h, { ...cc, use: USE.METAL, style: 'V', pal: core && c.pal > 2 ? c.r >> 7 & 1 ? ID.BRONZE : ID.BLUE : c.pal }, lod, { aoT: .85, amp: core ? 0 : .9, deep: false, open: cc.r % 3 === 0 });
      else if (lod < 2) facade(F, w, h, SOLID.has(c.use) || c.use === USE.BLIND ? { ...cc, use: c.r % 2 ? USE.OFFICE : USE.HOME } : cc, 1, .85, true); else painted(m, F, w, h, { ...cc, use: USE.HOME }, .85, .75);
      continue;
    }
    if (q.blank && w > 5 && h > 6 && c.r % 3 === 0) { const n = near(h / 14), G = i => ({ ...F, O: [F.O[0], F.O[1] + i * h / n, F.O[2]] });      // party walls between bays: the next bay rarely covers them
      for (let i = 0; i < n; i++) painted(m, G(i), w, h / n, { use: [USE.OFFICE, USE.HOME, USE.CLASS, USE.STUDIO][(c.r >> 4) + i & 3], sd: c.sd + i * 53 & 255, pal: i % 3 ? c.pal : c.r >> 6 & 3 }, .85, .75); continue; }
    quad(c.pal, w > 2 ? 1 : 0);
  }
  for (const q of L.soffits) {
    const F = faceFlat(s, -1, q.x0, y + q.y, q.d0, q.d1), w = q.x1 - q.x0, d = q.d1 - q.d0, inner = s > 0, room = Math.min(3.2, q.y - (q.d0 < 44 ? 14.3 : 1)), h = hash(q.c.r, Math.round(q.d1 * 10), Math.round(q.x0 * 10));
    // most overhangs are ragged: cuboids of the same metal hang from them at many heights. The rest are lined in timber, with light slots.
    const ragged = d > 1.6 && w > 1.6 && room > .8 && h % 10 < 7;
    m.set(ragged || d <= 2.2 ? q.c.pal : q.c.sd % 5 === 0 ? ID.TERRA : ID.TIMBER, q.c.sd, ragged ? 1 + (h >> 6 & 1) : d > 5 && q.c.sd % 5 ? 1 : 0);
    const ai = d > 12 ? .55 : .42, a0 = inner ? .9 : ai, a1 = inner ? ai : .9; m.quad(F, 0, 0, 0, w, 0, 0, 0, d, 0, w, d, F.N, F.U, a0, a0, a1, a1);
    if (ragged && lod < 2) cuboids(f, F, [[0, w, 0, d]], { ...q.c, r: h, sd: q.c.sd + 91 & 255 }, lod, room, 0, .72, true);
    else if (!lod && d > 7 && w > 6) { f.set(ID.TIMBER, q.c.sd); for (let u = 3.2; u < w - 1; u += 6.4) f.box(F, u - .13, u + .13, .2, d - .2, 0, .42, SHELL, .8, .5); }   // beams on the coffer lines of the shader
  }
  for (const q of L.tops) {
    if (q.c.use === USE.PORTAL) continue;
    const F = faceFlat(s, 1, q.x0, y + q.y, q.d0, q.d1), w = q.x1 - q.x0, d = q.d1 - q.d0, t = isTerrace(q), front = s > 0; m.set(t ? ID.LAWN : q.c.pal, q.c.sd); m.quad(F, 0, 0, 0, w, 0, 0, 0, d, 0, w, d, F.N, F.U, front ? .7 : 1, front ? .7 : 1, front ? 1 : .7, front ? 1 : .7);
    if (t && lod < 3) { const G = faceCanyon(s, q.x0, q.x1, y + q.y, q.d0); m.set(q.c.pal, q.c.sd); m.box(G, 0, w, 0, PARAPET, -.35, 0, lod < 1 ? FRONT | TOP | BACK | SIDES : FRONT | TOP); if (lod < 2 && d > 4) { m.set(ID.PAVE, q.c.sd); m.sideV(G, .03, 1, .35, w - .35, -2, -.35); } }
  }
  bars(L, lod); pods(L, lod);
}

/**
 * The lift head on the roof, dressed as a pavilion: a planted slab floating on a shadow gap with eaves over three
 * metres deep and a lit timber soffit, and glazed rooms down both flanks and across the back.
 */
export function roofHouse(lod) {
  const m = W.mass, y = 500, X = 12.6, d0 = 41.4, d1 = 65.4, e0 = 505.45, e1 = 505.8;
  for (const s of [-1, 1]) {
    const U = faceFlat(s, 1, -X, e1, d0, d1), D = faceFlat(s, -1, -X, e0, d0, d1), w = 2 * X, d = d1 - d0;
    m.set(ID.LAWN, 60); m.front(U, .5, w - .5, .5, d - .5, -.1); m.set(ID.BRONZE, 8);
    for (const [a, b, c, e] of [[0, w, 0, .5], [0, w, d - .5, d], [0, .5, .5, d - .5], [w - .5, w, .5, d - .5]]) m.front(U, a, b, c, e, 0);
    m.set(ID.TIMBER, 31, 1); m.front(D, 0, w, 0, d, 0, .95, .95); m.set(ID.BRONZE, 8);
    m.front(faceCanyon(s, -X, X, e0, d0), 0, w, 0, e1 - e0, 0); m.front(faceDesert(s, -X, X, e0, d1), 0, w, 0, e1 - e0, 0);
    for (const nx of [-1, 1]) m.front(faceAlong(s, nx, nx * X, e0, d0, d1), 0, d, 0, e1 - e0, 0);
    if (lod > 1) continue;
    m.set(ID.DARK); m.front(faceDesert(s, -8.4, 8.4, 505, 61.4), 0, 16.8, 0, e0 - 505, 0); m.front(faceCanyon(s, -8.4, 8.4, 505, 44.6), 0, 16.8, 0, e0 - 505, 0); for (const nx of [-1, 1]) m.front(faceAlong(s, nx, nx * 8.4, 505, 44.6, 61.4), 0, 16.8, 0, e0 - 505, 0);
    const room = (F, w, n, kind, sd) => {                    // a glazed front, .35 m proud of the concrete, in a bronze frame
      glass(m, F, .3, w - .3, .35, 4.2, .02, n, 1, 7, kind, sd, 1, .85); m.set(ID.BRONZE, 8); m.box(F, 0, w, 0, .35, 0, .35, FRONT | TOP | SIDES); m.box(F, 0, w, 4.2, 5, 0, .35, FRONT | BOTTOM | SIDES); for (const [a, b] of [[0, .3], [w - .3, w]]) m.box(F, a, b, .35, 4.2, 0, .35, FRONT | SIDES);
      if (!lod) for (let i = 1; i < n * 3; i++) { const u = .3 + (w - .6) * i / (n * 3); m.set(i % 3 ? ID.DARK : ID.BRONZE, 8); m.box(F, u - .04, u + .04, .35, 4.2, .02, i % 3 ? .12 : .35, FRONT | SIDES); } };
    for (const nx of [-1, 1]) room(faceAlong(s, nx, nx * 9.02, y, 48, 61), 13, 2, ROOM.CAFE, 70 + nx * 9 + s); room(faceDesert(s, -8, 8, y, 62.02), 16, 3, ROOM.LIBRARY, 91 + s);
  }
}

/** lod 3: two storeys of blocks per half level, everything else is texture. */
export function buildFar(L) {
  const s = L.side, y = L.k * 100, m = W.mass;
  m.set(ID.SAND, 40); m.front(faceCanyon(s, -11, 11, y, 60), 0, 22, 0, 84, 0, .6, .5);
  for (const [x0, x1] of [[-70, -11], [11, 70]]) {
    const mean = (a, b) => { let t = 0, n = 0; for (const c of L.cells) if (!c.fixed && c.x0 >= x0 && c.x1 <= x1) { const h = Math.min(b, c.y1) - Math.max(a, c.y0); if (h > 0) { const k = h * (c.x1 - c.x0); t += Math.min(c.d, 62) * k; n += k; } } return n ? t / n : 40; };
    const d1 = mean(14, 48), d2 = mean(48, 84), w = x1 - x0, sd = L.cells[3].sd ^ (x0 > 0 ? 90 : 0); m.set(ID.FAR, sd);
    m.front(faceCanyon(s, x0, x1, y, 44), 0, w, 0, 14, 0, .8, .6); m.front(faceCanyon(s, x0, x1, y + 14, d1), 0, w, 0, 34, 0, .9, .9); m.front(faceCanyon(s, x0, x1, y + 48, d2), 0, w, 0, 36, 0, .9, .7);
    const flat = (yy, a, b) => { const up = a < b ? 1 : -1, lo = Math.min(a, b), d = Math.abs(a - b), F = faceFlat(s, up, x0, y + yy, lo, lo + d); m.set(up > 0 ? ID.LAWN : ID.TIMBER, sd); m.quad(F, 0, 0, 0, w, 0, 0, 0, d, 0, w, d, F.N, F.U, .7, .7, .7, .7); }; flat(14, 44, d1); flat(48, d1, d2);
    m.set(ID.FAR, sd); for (const nx of [-1, 1]) { const x = nx > 0 ? x1 : x0; for (const [a, h, d] of [[14, 34, d1], [48, 36, d2]]) { const F = faceAlong(s, nx, x, y + a, d, 60); m.front(F, 0, 60 - d, 0, h, 0, .6, .6); } }
  }
  const D = faceDesert(s, -70, 70, y, GLASS_IN); painted(m, D, 140, 84, { use: USE.OFFICE, sd: L.cells[2].sd, pal: ID.STONE });
}
