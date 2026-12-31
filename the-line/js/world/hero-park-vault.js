// Park district, the fan vaults. Each core is the trunk of one fan: pale stone ribs rise up its
// four sides, lean out, fork once and run to the edges of the bay, so two neighbouring fans meet
// in a pointed arch 140 m wide and 78 m high, open to the canyon on one side and to the desert on
// the other. Rings of timber laths close the surface between the ribs. The height of the surface
// is one formula, in hero-park-shape.js.
import * as THREE from 'three';
import { K } from './hero-park-geo.js';
import { patch } from '../core/shared.js';
import { OPEN, TX } from './hero-park-mat.js';
import { glassFins } from './hero-park-window.js';
import { Y, AXIS, REACH, SPRING, HALF, Z_CANYON, Z_GLASS, SLOT, root, vaultHeight } from './hero-park-shape.js';
export { Y, AXIS };

/** Laths. aV: metres along the curve, course width, seed, height of the fan's floor. */
const lath = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62, side: THREE.DoubleSide }), 'park-lath', {
  uniforms: TX, vPars: 'attribute vec3 aV; varying vec3 vV; varying vec3 vNw;', vertex: 'vV=aV; vNw=normal;',
  fPars: OPEN + 'varying vec3 vV; varying vec3 vNw; uniform sampler2D tWood; float pkGap;',
  color: /* glsl */`{ float p=.62, q=vV.x/p, i=floor(q), f=fract(q), a=max(fwidth(q),1e-4), near=clamp(1.4-a*2.2,0.,1.);
    // share of the pixel that is lath: 46 cm boards with 16 cm of dark between them
    float d=abs(f-.5), cov=clamp((.37-d)/a+.5,0.,1.); cov=mix(.70,cov,near);
    float bay=floor(vV.z), h=lnHash(vec2(i,bay)), h2=lnHash(vec2(floor(q/7.),bay*.37+3.));
    vec3 w=texture2D(tWood,vec2(vV.x*.9+h*7.,vV.y*.21+h*3.)).rgb/vec3(.096,.0626,.0378); w=mix(vec3(dot(w,vec3(.33))),w,.6);
    vec3 c=mix(vec3(.33,.195,.105),vec3(.52,.335,.195),mix(.5,h,near)*.6+.4*h2)*mix(vec3(1.),w,.65*near);
    c*=mix(1.,.72+.42*f,near);                              // boards tilt, so one edge is always darker
    float miss=step(.93,h)*near; cov*=1.-miss*.85;          // a board left out here and there
    pkGap=1.-cov; diffuseColor.rgb=mix(vec3(.006,.006,.007),c,cov); }`,
  rough: 'roughnessFactor=mix(.6,.95,pkGap);',
  normal: 'normal=normalize((viewMatrix*vec4(vNw,0.)).xyz);',
  emissive: /* glsl */`{ vec3 n=normalize(vNw), P=vec3(vWP.x+uOriginX,vWP.yz); float h=P.y-${Y.toFixed(1)}, day=max(uSunDir.y,0.);
    vec3 e=pkWindow(vWP,n,1.)*mix(.22,.56,smoothstep(32.,92.,P.z));
    // light thrown up by the sunlit terraces, strongest over the open middle of each bay and near the glass
    float mid=.35+.65*smoothstep(8.,46.,abs(mod(P.x+70.,140.)-70.)), out1=smoothstep(30.,88.,P.z);
    e+=uSunColor*vec3(1.,.80,.56)*(.30+day)*max(-n.y*.8+.35,0.)*mid*(.35+.65*out1)*.050*step(.001,day);
    // and by the pool: slow bright nets on the outer part of the vault
    vec2 q=P.xz/5.+.7*vec2(lnNoise(P.xz/6.+uTime*.10),lnNoise(P.zx/6.-uTime*.09)); float net=pow(1.-abs(2.*lnNoise(q+uTime*.05)-1.),7.);
    e+=uSunColor*vec3(1.,.90,.70)*net*day*smoothstep(58.,90.,P.z)*smoothstep(78.,20.,h)*.10;
    // after dark, lamps at the foot of the fan wash up the boards
    float dusk=max(uNight,.10); e+=vec3(1.,.58,.27)*dusk*(.95*exp(-h/9.)+.13*exp(-h/34.));
    totalEmissiveRadiance+=diffuseColor.rgb*e*lnInside(vWP); }`,
});

/** One fan about the core at a = core. */
export function vault(S, core) {
  const lod = S.lod, W = S.W, N = lod > 2 ? 16 : lod > 1 ? 28 : lod ? 48 : 60, rows = lod > 2 ? 4 : lod > 1 ? 7 : lod ? 12 : 18, step = 2 * Math.PI / N;
  const inSlot = (x, z) => Math.abs(x) < SLOT - .05 && z < 44.2 - AXIS;
  const limit = (c, s) => Math.min(c ? 70 / Math.abs(c) : 1e9, s > 0 ? (Z_GLASS - AXIS) / s : s < 0 ? (AXIS - Z_CANYON) / -s : 1e9);
  const at = (th, t) => { const c = Math.cos(th), s = Math.sin(th), r0 = root(c, s), r = r0 + (limit(c, s) - r0) * Math.pow(t, 1.75), x = c * r, z = s * r; return [x, vaultHeight(x, z), z, r]; };
  const world = (p, d = 0) => [core + p[0], Y + p[1] - d, AXIS + p[2]];

  // the lath surface, one strip of its own per half rib bay so boards change from strip to strip
  const cols = [], corner = [[70, Z_GLASS - AXIS], [-70, Z_GLASS - AXIS], [70, Z_CANYON - AXIS], [-70, Z_CANYON - AXIS]].map(([x, z]) => (Math.atan2(z, x) + 2 * Math.PI) % (2 * Math.PI));
  for (let i = 0; i < N * (lod ? 1 : 2); i++) cols.push(i * step / (lod ? 1 : 2)); cols.push(...corner); cols.sort((a, b) => a - b); cols.push(cols[0] + 2 * Math.PI);
  const P = [], Nn = [], A = [], I = [];
  for (let c = 0; c + 1 < cols.length; c++) {
    if (cols[c + 1] - cols[c] < 1e-4) continue; let run = [0, 0], old = null; const base = P.length / 3;
    for (let j = 0; j <= rows; j++) { const L = [cols[c], cols[c + 1]].map(th => at(th, j / rows));
      L.forEach((p, k) => { if (old) run[k] += Math.hypot(p[0] - old[k][0], p[1] - old[k][1], p[2] - old[k][2]); const e = .3, gx = (vaultHeight(p[0] + e, p[2]) - vaultHeight(p[0] - e, p[2])) / (2 * e), gz = (vaultHeight(p[0], p[2] + e) - vaultHeight(p[0], p[2] - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
        P.push(core + p[0], Y + p[1], AXIS + p[2]); Nn.push(gx / l, -1 / l, gz / l); A.push(j * 1.0 && (run[0] + run[1]) / 2, k ? p[3] * step * .5 : 0, c + .5); });
      if (j && !L.concat(old).some(p => inSlot(p[0], p[2]))) { const k = base + (j - 1) * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); } old = L; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aV', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I);
  S.mesh(g, lath, { cast: false });

  // edges of the fan: the two great arches, the ridge between fans, and fins that fill in above the arch on the canyon side
  const seg = lod > 1 ? 14 : 44, arch = (z, t, id) => { for (let i = 0; i < seg; i++) { const x0 = -70 + 140 * i / seg, x1 = -70 + 140 * (i + 1) / seg; if (z < 44 && Math.min(Math.abs(x0), Math.abs(x1)) < SLOT - 1.6) continue; const y = x => vaultHeight(x, z - AXIS) - .4; W.bar(id, [core + x0, Y + y(x0), z], [core + x1, Y + y(x1), z], t); } };
  arch(Z_CANYON, 1.5, K.STONE); arch(Z_GLASS, 1.5, K.STONE);
  if (core < 210) for (let i = 0, n = lod > 1 ? 5 : 14; i < n; i++) { const z = k => Z_CANYON + (Z_GLASS - Z_CANYON) * k / n; W.bar(K.STONE, [core + 70, Y + vaultHeight(70, z(i) - AXIS) - .5, z(i)], [core + 70, Y + vaultHeight(70, z(i + 1) - AXIS) - .5, z(i + 1)], 1.2); }
  const fins = lod > 1 ? 14 : 56; for (let i = 0; i < fins; i++) { const x0 = -70 + 140 * i / fins, x1 = x0 + 140 / fins, m = (x0 + x1) / 2; if (Math.abs(m) < SLOT + .6) continue; const y = vaultHeight(m, Z_CANYON - AXIS);
    { const h = x => Y + vaultHeight(x, 27.6 - AXIS) - .3; W.quad(K.DECK, [[core + x1, h(x1), 27.6], [core + x0, h(x0), 27.6], [core + x0, Y + 84, 27.6], [core + x1, Y + 84, 27.6]], 9); } if (lod < 2) W.box(K.STONE, core + m - .24, core + m + .24, Y + y + .2, Y + 84, 26.3, 27.6, 1 | 2 | 8 | 32, i & 7); }
  // the slot in front of the lift doors has cheeks of dark metal
  for (const s of [-1, 1]) for (let z = 26.6; z < 43.9; z += 2.9) { const z1 = Math.min(44.1, z + 2.9), h = q => Y + vaultHeight(SLOT, q - AXIS) - 1.7, x = core + s * SLOT, p = [[x, h(z), z], [x, h(z1), z1], [x, Y + 84, z1], [x, Y + 84, z]]; W.quad(K.EARTH, p, 5); W.quad(K.EARTH, [...p].reverse(), 5); W.bar(K.STONE, [x, h(z) + .3, z], [x, h(z1) + .3, z1], .9); }
  // the core itself, dark between the ribs
  W.box(K.EARTH, core - HALF + .1, core + HALF - .1, Y, Y + 84, 47.5, AXIS + HALF - .1, 1 | 2 | 16, 5); for (const s of [-1, 1]) W.box(K.EARTH, core + s * 9.15 - .15, core + s * 9.15 + .15, Y, Y + 84, 44.15, 47.6, 63, 5);
  glassFins(S, core); if (lod > 1) return;

  // ribs: up the core as pilasters, then out along the surface, forking once
  const face = (pts, want) => { const u = [0, 1, 2].map(k => pts[1][k] - pts[0][k]), v = [0, 1, 2].map(k => pts[3][k] - pts[0][k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; W.quad(K.RIB, n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0 ? [pts[0], pts[3], pts[2], pts[1]] : pts, 40); };
  const rib = (dir, t0, t1, n, w0, w1, d0, d1) => { let old = null;
    for (let j = 0; j <= n; j++) { const t = t0 + (t1 - t0) * j / n, th = dir(t), p = at(th, t), b = at(dir(Math.max(0, t - .01)), Math.max(0, t - .01)), f = at(dir(Math.min(1, t + .01)), Math.min(1, t + .01)), k = j / n, w = (w0 + (w1 - w0) * k) / 2, d = d0 + (d1 - d0) * k;
      const c = Math.cos(th), s = Math.sin(th), dr = f[3] - b[3], dy = f[1] - b[1], l = Math.hypot(dr, dy) || 1, nx = c * dy / l, ny = -dr / l, nz = s * dy / l, q = world(p), L = [];
      for (const [e, o] of [[-w, .1], [-w, -d], [w, -d], [w, .1]]) L.push([q[0] - s * e - nx * o, q[1] - ny * o, q[2] + c * e - nz * o]);
      if (old && !inSlot(p[0], p[2]) && !inSlot(old.p[0], old.p[2])) { face([old.L[1], old.L[2], L[2], L[1]], [nx, ny, nz]); face([old.L[0], old.L[1], L[1], L[0]], [s, 0, -c]); face([old.L[3], old.L[2], L[2], L[3]], [-s, 0, c]); }
      old = { L, p }; } };
  const M = 56, a1 = 2 * Math.PI / M, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < M; i++) {
    const th = (i + .5) * a1, c = Math.cos(th), s = Math.sin(th), r0 = root(c, s), x = c * (r0 + .1), z = s * (r0 + .1);
    if (!inSlot(x * 1.01, z * 1.03)) { const ax = Math.abs(c) > Math.abs(s), w = .26; W.box(K.RIB, core + x - (ax ? .55 : w), core + x + (ax ? .55 : w), Y, Y + SPRING + .8, AXIS + z - (ax ? w : .55), AXIS + z + (ax ? w : .55), 63 & ~4, 40); }
    rib(() => th, 0, .52, lod ? 6 : 9, .52, .40, .9, 1.7);
    for (const e of [-1, 1]) rib(t => th + e * a1 * .25 * sm(.50, .74, t), .52, 1, lod ? 5 : 8, .30, .22, 1.7, .9);
  }
  // rings of dark tube and small lamps where they cross the ribs
  const F = S.F; for (const t of [.2, .34, .48, .62, .76, .9]) for (let i = 0, n = M * (t > .5 ? 2 : 1); i < n; i++) { const p = at((i + .5) * 2 * Math.PI / n, t), q = at((i + 1.5) * 2 * Math.PI / n, t); if (inSlot(p[0], p[2]) || inSlot(q[0], q[2])) continue;
    F.bar(K.DARK, world(p, .55), world(q, .55), .2); if (!lod && i % 2 === 0) { const l = world(p, 1.75 - .5 * t); F.box(K.GLOW, l[0] - .13, l[0] + .13, l[1] - .16, l[1] + .1, l[2] - .13, l[2] + .13, 63, 0); } }
}
const ALLSIDES = 63;
/** The walls that close the district at either end: rammed earth cut by big lit rooms, under the last half arch. */
export function endWall(S, side, room, r) {
  const a = side < 0 ? -70 : 350, x0 = side < 0 ? a : a - 5, x1 = x0 + 5, W = S.W, core = side < 0 ? 0 : 280, top = z => Y + vaultHeight(70, z - AXIS) + 1, face = { ax: 'x', dir: -side, at: side < 0 ? x1 : x0 };
  const holes = S.lod > 1 ? [] : [[47, 60, 0, 9], [64, 79, 6, 17], [83, 92, -4, 6], [46, 56, 15, 23], [60, 68, 23, 34], [73, 90, 24, 33], [48, 57, 31, 40], [64, 82, 41, 50], [50, 59, 47, 58]];
  for (let z = 44.3; z < 97; z += 5.25) { const z1 = Math.min(97, z + 5.25), cut = holes.filter(h => h[0] < z1 - .01 && h[1] > z + .01), zs = [...new Set([z, z1, ...cut.flatMap(h => [h[0], h[1]]).filter(v => v > z && v < z1)])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < zs.length; i++) { const m = (zs[i] + zs[i + 1]) / 2, hs = holes.filter(h => h[0] < m && h[1] > m).sort((p, q) => p[2] - q[2]); let y = Y - 8; for (const h of [...hs, null]) { const y1 = h ? Y + h[2] : top(m); if (y1 > y) W.box(K.EARTH, x0, x1, y, y1, zs[i], zs[i + 1], side < 0 ? 1 : 2, 6); if (h) y = Y + h[3]; } } }
  holes.forEach((h, i) => { room(W, face, h[0], h[1], Y + h[2], Y + h[3], 4.6, 900 + i + (side > 0 ? 40 : 0), i % 3 === 1 ? { backWall: K.BOOKS } : {});
    // each room pushes out into the park as a loggia with cheeks, a hood and a planted floor, two to four metres deep
    const D = [2.4, 4.2, 2.6, 3.4, 2.2, 3.8, 2.8, 4, 2.4][i], X = q => side < 0 ? [x1, x1 + q] : [x0 - q, x0], bx = (id, q, y0, y1, z0, z1) => { const [p0, p1] = X(q); W.box(id, p0, p1, Y + y0, Y + y1, z0, z1, ALLSIDES, 2); }, own = i % 3 ? K.STONE : K.RIB;
    bx({ t: K.DECK, b: K.TIMBER, s: own }, D + .4, h[3], h[3] + .7, h[0] - .7, h[1] + .7); for (const z of [h[0] - .7, h[1] + .2]) bx({ s: own }, D, h[2] - .5, h[3], z, z + .5);
    if (h[2] > 3) { bx({ t: K.DECK, b: K.TIMBER, s: own }, D + .4, h[2] - 1.1, h[2], h[0] - .7, h[1] + .7); const face1 = side < 0 ? x1 + D : x0 - D, yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      for (let z = h[0] + .6; z < h[1]; z += 1.7) { S.plant(r.pick(['ivy4~', 'ivy4~', 'ivy9~', 'magenta~']), face1 - side * .3, Y + h[2] - .05, z + r() * .8, r.range(.6, 1.1), yaw); if (r.chance(.6)) S.plant('shrub', face1 + side * .7, Y + h[2] - .05, z + r() * .8, r.range(.6, 1.1), r() * 6); }
      if (h[1] - h[0] > 10) S.plant('olive', side < 0 ? x1 + D * .5 : x0 - D * .5, Y + h[2] - .1, h[0] + 3 + r() * 6, .5, r() * 6); }
    for (let z = h[0]; z < h[1]; z += 3.4) if (r.chance(.6)) S.plant('ivy4~', side < 0 ? x1 + D + .4 : x0 - D - .4, Y + h[3] + .7, z + r() * 2, r.range(.5, .9), side < 0 ? Math.PI / 2 : -Math.PI / 2); });
  // ribs like those of the fans run up between the loggias and take the edge of the last arch
  for (let z = 45; z < 97; z += 2.6) { if (holes.some(h => z > h[0] - 1.3 && z < h[1] + 1.3 && h[2] < 40)) { const cut = holes.filter(h => z > h[0] - 1.3 && z < h[1] + 1.3).map(h => h[3] + .7), lo = Math.max(...cut); const q = side < 0 ? [x1, x1 + .8] : [x0 - .8, x0]; if (Y + lo < top(z) - 3) W.box(K.RIB, q[0], q[1], Y + lo, top(z), z - .2, z + .2, ALLSIDES, 40); } else { const q = side < 0 ? [x1, x1 + .8] : [x0 - .8, x0]; W.box(K.RIB, q[0], q[1], Y - 7, top(z), z - .2, z + .2, ALLSIDES, 40); } }
  S.wall(x0, x1, Y - 8, Y + 60, 44.3, 97.4);
}
