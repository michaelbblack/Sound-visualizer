// Planting for the garden district: neutral leaf sprays tinted per plant, so one
// material gives evergreens, lime shrubs, red maples, amber and ivy. Every plant is a
// dark leafy core with finer sprays on it, in four grades of detail by distance.
import * as THREE from 'three';
import { U, patch } from '../core/shared.js';
import { BOUNCE } from './hero-garden-kit.js';
import { CELL, COLS, ROWS, TAU, atlas } from './hero-garden-atlas.js';
import { rng } from '../core/rng.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
class Cards {
  constructor() { this.P = []; this.N = []; this.T = []; this.C = []; this.W = []; this.I = []; }
  vert(p, n, u, v, k, w, f) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.T.push(u, v); this.C.push(k, k, k); this.W.push(w, f); return this.P.length / 3 - 1; }
  uv(c, u, v) { return [((c % COLS) + .008 + u * .984) / COLS, (Math.floor(c / COLS) + .008 + v * .984) / ROWS]; }
  /** quad centred on p with half axes a, b; k is brightness, or [bottom, top] */
  card(c, p, a, b, nf, k, w = .1, f = 1) {
    const i = []; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = p.clone().addScaledVector(a, s).addScaledVector(b, t), n = nf.isVector3 ? nf : nf(q), [x, y] = this.uv(c, (s + 1) / 2, (1 - t) / 2); i.push(this.vert(q, n, x, y, Array.isArray(k) ? k[t > 0 ? 1 : 0] : k, w, f)); }
    this.I.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /** grid of (cols+1) x (rows+1) points given by at(u, v) -> [point, normal, brightness, wind], v = 0 at the top */
  sheet(c, cols, rows, at, u0 = 0, u1 = 1) {
    const s = this.P.length / 3; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const u = i / cols, v = j / rows, [p, n, k, w] = at(u, v), [x, y] = this.uv(c, u0 + (u1 - u0) * u, v); this.vert(p, n, x, y, k, w, 1); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = s + j * (cols + 1) + i, b = a + cols + 1; this.I.push(b, b + 1, a + 1, b, a + 1, a); }
  }
  /** closed lumpy mass of leaves: the dark core of a crown or shrub */
  blob(c, rx, ry, k0, k1, r, cols = 6, rows = 3, w = .05) {
    const s = this.P.length / 3, lump = Array.from({ length: (rows + 1) * cols }, () => r.range(.82, 1.1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const t = i / cols * TAU, h = Math.cos(j / rows * Math.PI), q = Math.sqrt(Math.max(0, 1 - h * h)), m = lump[j * cols + i % cols], n = V(Math.cos(t) * q, h, Math.sin(t) * q), [x, y] = this.uv(CELL.mass, Math.abs((i / 3) % 2 - 1), Math.abs((j / rows * 1.4) % 2 - 1)); this.vert(V(c.x + n.x * rx * m, c.y + h * ry * m, c.z + n.z * rx * m), n, x, y, k0 + (k1 - k0) * (h * .5 + .5), w, 1); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = s + j * (cols + 1) + i, b = a + cols + 1; if (j) this.I.push(a, a + 1, b + 1); if (j < rows - 1) this.I.push(a, b + 1, b); }
  }
  limb(p0, p1, r0, r1, n, w0 = 0, w1 = 0) {
    const d = p1.clone().sub(p0).normalize(), a = V(1, 0, .1).cross(d).normalize(), b = d.clone().cross(a), L = p1.distanceTo(p0);
    const ring = (p, R, v, w) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * TAU, m = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); const [x, y] = this.uv(CELL.bark, i / n, v); return this.vert(p.clone().addScaledVector(m, R), m, x, y, 1, w, 0); });
    const A = ring(p0, r0, 0, w0), B = ring(p1, r1, Math.min(1, L / 4), w1); for (let i = 0; i < n; i++) this.I.push(A[i], A[i + 1], B[i + 1], A[i], B[i + 1], B[i]);
  }
  /** trunk through points with radii; the first rings swell into root buttresses. lobes[i] is how deep they are cut. */
  bole(pts, rad, lobes, n, w, r) {
    const m = 3 + Math.floor(r() * 3), o = r() * TAU; let last = null, v = 0; pts.forEach((p, j) => { if (j) v += p.distanceTo(pts[j - 1]) / 3; const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], sl = (rad[Math.max(0, j - 1)] - rad[Math.min(rad.length - 1, j + 1)]) / Math.max(.1, a.distanceTo(b));
      const ring = Array.from({ length: n + 1 }, (_, i) => { const t = i / n * TAU, R = rad[j] * (1 + lobes[j] * Math.sin(t * m + o)), [x, y] = this.uv(CELL.bark, i / n, Math.abs((v % 2) - 1)); return this.vert(V(p.x + Math.cos(t) * R, p.y, p.z + Math.sin(t) * R), V(Math.cos(t), sl, Math.sin(t)).normalize(), x, y, 1, w(p.y), 0); });
      if (last) for (let i = 0; i < n; i++) this.I.push(last[i], ring[i + 1], last[i + 1], last[i], ring[i], ring[i + 1]); last = ring; });
  }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['uv', this.T, 2], ['color', this.C, 3], ['aWind', this.W, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.I); g.computeBoundingSphere(); g.userData.shared = true; return g; }
}
/** spray of leaves on a surface point p of a mass whose outward direction is d */
function sprayAt(b, r, cell, p, d, h, k, w) {
  const nn = d.clone().multiplyScalar(.75).add(V(r.range(-.5, .5), .5, r.range(-.5, .5))).normalize(), x = V(r.range(-1, 1), r.range(-.3, .3), r.range(-1, 1)).cross(nn).normalize(), y = nn.clone().cross(x);
  b.card(cell, p, x.multiplyScalar(h), y.multiplyScalar(h), d.clone().multiplyScalar(.8).add(nn.multiplyScalar(.5)).normalize(), k, w, 1);
}
/** Tree: leaf clouds on real branches. H total height, R crown radius, base where the crown starts. */
function tree(seed, cell, { H, R, base, clouds, trunk, size = 1.1, flat = .8 }, tier) {
  if (tier > 2) return impostor(CELL.crown, H, R, base);
  const r = rng(seed, 88), b = new Cards(), cy = (base + H) / 2, ry = (H - base) / 2, sw = y => .35 * (Math.max(0, y) / H) ** 2;
  const fork = V(r.range(-.3, .3), base * .8, r.range(-.3, .3)); const bow = r.range(-.28, .28), bz = r.range(-.28, .28), on = t => V(fork.x * t + bow * Math.sin(t * 3.14), fork.y * t, fork.z * t + bz * Math.sin(t * 3.14));
  if (tier < 2) { const h = [-.12, .14, .5, 1.15].map(y => y * Math.min(1, trunk * 3.4)), P = h.map(y => { const p = on(Math.max(0, y) / fork.y); p.y = y; return p; }); b.bole([...P, on(.55), fork], [trunk * 2.7, trunk * 1.9, trunk * 1.35, trunk * 1.1, trunk * .96, trunk * .8], [.30, .24, .13, .05, 0, 0], [9, 6][tier], sw, r); }
  else b.limb(V(0, -.4, 0), fork, trunk * 1.5, trunk * .85, 3, 0, sw(fork.y));
  const head = V(fork.x + r.range(-.12, .12) * R, base + (H - base) * .62, fork.z + r.range(-.12, .12) * R); if (tier < 2) b.limb(fork, head, trunk * .78, trunk * .22, tier ? 3 : 5, sw(fork.y), sw(head.y));
  const n = [clouds, Math.ceil(clouds * .72), Math.ceil(clouds * .42)][tier], per = [50, 19, 4][tier], sz = size * [.80, 1.36, 2.5][tier];
  for (let i = 0; i < n; i++) {
    const f = (i + .5) / n, a = i * 2.39996 + r.range(-.3, .3), u = 1 - 2 * f, h = Math.sqrt(1 - u * u), q = r.range(.60, .84), c = V(Math.cos(a) * h * R * q, cy + u * ry * q, Math.sin(a) * h * R * q), cr = R * r.range(.32, .48) * [1, 1.12, 1.4][tier];
    const lift = .55 + .45 * (c.y - base) / (H - base);          // lower clouds sit in the shade of upper ones
    if (tier < 2 && i % 2 === 0) { const from = fork.clone().lerp(head, Math.max(0, Math.min(.9, (c.y - base) / (H - base) * 1.25 - .32))), mid = from.clone().lerp(c, .5).add(V(0, r.range(-.12, .16) * R * .5, 0)); mid.x += r.range(-.4, .4); mid.z += r.range(-.4, .4); b.limb(from, mid, trunk * .48, trunk * .3, tier ? 3 : 5, sw(fork.y), sw(mid.y)); b.limb(mid, c, trunk * .3, trunk * .08, 3, sw(mid.y), sw(c.y)); }
    for (let j = 0; j < per; j++) {
      const t = r() * TAU, w = 1 - 1.95 * (j + r()) / per, s = Math.sqrt(1 - Math.min(1, w * w)), d = V(Math.cos(t) * s, w * flat, Math.sin(t) * s), p = c.clone().addScaledVector(d, cr * r.range(w < -.2 ? .45 : .70, 1.04));
      sprayAt(b, r, cell, p, d, sz * r.range(.72, 1.15) * .5, (.36 + .64 * (w * .5 + .5)) * lift * r.range(.78, 1.18), sw(p.y));
    }
  }
  return b.geo();
}
/** three crossed pictures and one lying flat, for plants seen as a few pixels */
function impostor(cell, H, R, y0 = 0) {
  const b = new Cards(), hy = H / 2, c = V(0, (y0 * .5 + H) / 2, 0), n = q => V(q.x / R, .35 + (q.y - c.y) / H * 1.3, q.z / R).normalize();
  for (let i = 0; i < 2; i++) { const a = i * 1.571 + .4; b.card(cell, V(0, hy, 0), V(Math.cos(a) * R * 1.12, 0, Math.sin(a) * R * 1.12), V(0, hy * 1.02, 0), n, [.62, 1], .05, .3); }
  b.card(CELL.dome, V(0, H * .72, 0), V(R, 0, 0), V(0, 0, -R), V(0, 1, 0), .95, .05, .3); return b.geo();
}
/** Shrub about 1.2 m wide and .95 m tall: a few lobes, sprays over them and twigs that break the outline */
function shrub(seed, cell, tall, tier, dense = 1) {
  if (tier > 1) return impostor(CELL.dome, .98 * tall, .66);
  const r = rng(seed, 5), b = new Cards(), L = tier ? 2 : 4;
  for (let i = 0; i < L; i++) {
    const a = i * 2.4 + r() * .6, c = V(Math.cos(a) * (i ? .27 : .05), (i ? r.range(.14, .32) : .42) * tall, Math.sin(a) * (i ? .27 : .05)), R = (i ? r.range(.26, .34) : .37) * (tier ? 1.15 : 1);
    b.blob(c, R * .60, R * .62, .16, .60, r, 5, 3, .02);
    for (let j = 0, m = Math.round((tier ? 9 : 14) * dense); j < m; j++) { const t = r() * TAU, w = 1 - 1.3 * (j + r()) / m, s = Math.sqrt(1 - Math.min(1, w * w)), d = V(Math.cos(t) * s, w, Math.sin(t) * s), p = V(c.x + d.x * R, c.y + d.y * R * tall, c.z + d.z * R); sprayAt(b, r, cell, p, d, (tier ? .27 : .20) * r.range(.75, 1.2), (.16 + .84 * Math.min(1, p.y / (.8 * tall))) * r.range(.75, 1.15), .04 * p.y); }
  }
  for (let i = 0, m = tier ? 3 : 9; i < m; i++) { const a = i * 2.4, o = r.range(.12, .34), t = r.range(.1, .55), h = r.range(.13, .22) * tall, d = V(Math.cos(a) * t, 1, Math.sin(a) * t).normalize(), p = V(Math.cos(a) * o, .52 * tall, Math.sin(a) * o).addScaledVector(d, h), x = V(-Math.sin(a), 0, Math.cos(a)); b.card(CELL.twig, p, x.multiplyScalar(h), d.multiplyScalar(h), V(Math.cos(a) * .4, .85, Math.sin(a) * .4), [.45, .95], .06, 1); }
  return b.geo();
}
/** climbing leaves about 2.3 m square standing off a wall in the plane z = 0, facing +z; the wall itself carries the mat */
function ivy(seed, tier) {
  const r = rng(seed, 15), b = new Cards(), n = [11, 4][tier];
  for (let i = 0; i < n; i++) { const z = r.range(.05, .24), nn = V(r.range(-.38, .38), r.range(.05, .60), 1).normalize(), x = V(1, r.range(-.5, .5), 0).cross(nn).cross(nn).normalize(), y = nn.clone().cross(x), h = [.52, .86][tier] * r.range(.7, 1.15); if (y.y < 0) y.negate(); b.card(CELL.ivy, V(r.range(-.95, .95), r.range(-.95, .95), z), x.multiplyScalar(h), y.multiplyScalar(h), nn, (.42 + z * 1.9) * r.range(.8, 1.2), .02, 1); }
  if (!tier) for (let i = 0; i < 3; i++) { const h = r.range(.45, .8), w = r.range(.3, .45); b.card(CELL.strands, V(r.range(-.8, .8), r.range(-.7, .5), r.range(.16, .30)), V(w, 0, 0), V(0, h, .03), V(r.range(-.3, .3), .35, 1).normalize(), r.range(.8, 1.1), .04, 1); }
  return b.geo();
}
/** Growth hanging over a lip at y = 0: strands root behind the edge, roll over it and lie close to the face below */
function drape(seed, len, tier) {
  const r = rng(seed, 25), b = new Cards(), W = 1.22, layer = (cell, L, z, k, cols, rows, u0, u1) => { const wob = Array.from({ length: cols + 1 }, () => r.range(-.035, .045)); b.sheet(cell, cols, rows, (u, v) => {
    const s = v * (L + .35), i = Math.round(u * cols); let y, d; if (s < .35) { const t = s / .35; y = .05 + .10 * Math.sin(t * 2.6); d = -.30 + t * (.30 + z); } else { y = .05 - (s - .35); d = z + wob[i] + .03 * Math.sin(s * 1.7 + i); }
    return [V((u * 2 - 1) * W, y, d), V((i % 2 ? .34 : -.34), .55 * Math.exp(-s * 1.4) + .12, 1).normalize(), k * (1.12 - .22 * v), .10 * v * v]; }, u0, u1); };
  if (tier > 1) { layer(CELL.curtain, len, .10, .85, 1, 2, 0, 1); return b.geo(); }
  if (!tier) layer(CELL.curtain, len * .86, .02, .24, 2, 4, 1, 0);                    // backing: reads as the shade under the leaves
  layer(CELL.curtain, len * .78, .07, .80, tier ? 2 : 3, tier ? 3 : 6, 0, 1); layer(CELL.strands, len, .13, 1.05, tier ? 2 : 3, tier ? 3 : 6, seed % 2, 1 - seed % 2);
  if (!tier) for (let i = 0; i < 6; i++) { const h = r.range(.22, .32); b.card(i % 2 ? CELL.ivy : CELL.twig, V(r.range(-1, 1), .12, r.range(-.1, .12)), V(h, r.range(-.1, .1), 0), V(0, h * .8, .08), V(r.range(-.3, .3), .8, .5).normalize(), r.range(.8, 1.1), .03, 1); }
  return b.geo();
}
function tuft(cell, w, h, n = 3) { const b = new Cards(); for (let i = 0; i < n; i++) { const a = i * 3.14 / n + .3; b.card(cell, V(0, h / 2 - .05, 0), V(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), V(Math.sin(a * 2.3) * .12, h / 2, Math.cos(a) * .12), V(0, 1, 0), [.24, .74], h * .1, .5); } return b.geo(); }
/** low clump of grass, about .5 m across and .3 m tall: bent blades from one crown, dark where they meet */
function grassClump() {
  const r = rng(12, 77), b = new Cards(); for (let i = 0; i < 26; i++) { const a = i * 2.39996 + r.range(-.3, .3), o = .13 * Math.sqrt(r()), L = r.range(.16, .36), out = r.range(.25, .95), wd = r.range(.004, .007), c = i % 5, dx = Math.cos(a), dz = Math.sin(a), s = b.P.length / 3;
    for (let j = 0; j <= 2; j++) { const t = j / 2, d = o + out * t * t * L, y = -.02 + L * t * (1.05 - .45 * out * t), k = wd * (j === 2 ? .3 : 1.4 - t); for (const e of [-1, 1]) { const [x, v] = b.uv(CELL.strap, (52 + c * 102 + e * 16) / 512, .75 - t * .5); b.vert(V(dx * d - dz * e * k, y, dz * d + dx * e * k), V(dx * .25, 1, dz * .25).normalize(), x, v, .34 + .72 * t, .06 * t, .5); } }
    for (let j = 0; j < 2; j++) { const q = s + j * 2; b.I.push(q, q + 1, q + 3, q, q + 3, q + 2); } }
  return b.geo();
}
/** arching tapered blades from one root, about .9 m tall */
function strap(tier) {
  const r = rng(9, 41), b = new Cards(), n = [22, 9, 5][tier], m = [4, 2, 2][tier];
  for (let i = 0; i < n; i++) { const a = i * 2.39996, L = r.range(.7, 1.1), out = r.range(.25, .85), wd = r.range(.022, .034) * [1, 1.7, 2.6][tier], c = i % 5, dx = Math.cos(a), dz = Math.sin(a), s = b.P.length / 3;
    for (let j = 0; j <= m; j++) { const t = j / m, d = out * t * L, y = L * (t * 1.05 - .62 * out * t * t); for (const e of [-1, 1]) { const [x, v] = b.uv(CELL.strap, (52 + c * 102 + e * 30) / 512, 1 - t); b.vert(V(dx * d - dz * e * wd * 2, y, dz * d + dx * e * wd * 2), V(dx * -.3 * t, 1, dz * -.3 * t).normalize(), x, v, .26 + .46 * t, .08 * t * t, .6); } }
    for (let j = 0; j < m; j++) { const q = s + j * 2; b.I.push(q, q + 1, q + 3, q, q + 3, q + 2); } }
  return b.geo();
}
const flat = cell => { const b = new Cards(); b.card(cell, V(0, .03, 0), V(1, 0, 0), V(0, .015, -1), V(0, 1, 0), .8, 0, .25); return b.geo(); };

const VP = /* glsl */`uniform float uTime, uOriginX; uniform vec3 uWind; attribute vec2 aWind; varying float vLf;`;
const SWAY = /* glsl */`{ mat4 gm=modelMatrix; 
  #ifdef USE_INSTANCING
  gm=modelMatrix*instanceMatrix;
  #endif
  vec3 o=gm[3].xyz; float ph=(o.x+uOriginX)*.37+o.z*.61, sp=clamp(length(uWind.xz)/22.,0.,1.4)*mix(.45,1.,smoothstep(300.,520.,o.y));
  float g=sin(uTime*(1.1+sp)+ph); vec3 w=vec3(uWind.x,0.,uWind.z)/max(length(uWind.xz),.1)*aWind.x*(sp*sp*(.9+.7*g)+.05*g); float f=aWind.y*(.012+.12*sp*sp)*sin(uTime*(3.+6.*sp)+ph+dot(position,vec3(3.1,2.3,4.7))); w+=vec3(f*.6,f*.8,-f*.5);
  mat3 m=mat3(gm); transformed+=transpose(m)*w/max(dot(m[0],m[0]),1e-4); vLf=min(aWind.y*4.,1.); }`;
const ALPHA = /* glsl */`{ vec2 du=dFdx(vMapUv)*uAtlas,dv=dFdy(vMapUv)*uAtlas; float mip=max(0.,.5*log2(max(dot(du,du),dot(dv,dv)))); vec4 t=texture2D(map,vMapUv); `;

export async function plants(ctx) {
  const map = atlas(ctx.q.density > .6 ? 2048 : 1024);
  const mat = patch(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, vertexColors: true, roughness: .85, alphaTest: .5, alphaToCoverage: ctx.q.msaa > 0 }), 'hg-leaf', {
    vPars: VP, vertex: SWAY, uniforms: { uAtlas: { value: map.image.width } }, fPars: 'varying float vLf; uniform float uAtlas;' + BOUNCE,
    color: ALPHA + `float a=t.a*(1.+mip*.10); vec3 c=pow(max(t.rgb/max(t.a,.02),0.),vec3(2.2)); diffuseColor.rgb=mix(c*vec3(.47,.47,.47),c*vColor,vLf); diffuseColor.a=clamp((a-.45)/max(fwidth(a),.02)+.5,0.,1.); }`,
    normal: 'normal=mix(normal,normalize(vNormal),vLf);',
    final: /* glsl */`{ vec3 v=normalize(vWP-cameraPosition); gl_FragColor.rgb-=(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*(1.-hgOcc(vWP,vec3(0.,1.,0.))); float back=pow(max(dot(v,uSunDir),0.),2.); vec3 nw=inverseTransformDirection(normal,viewMatrix);
      float thin=back*.55+max(-dot(nw,uSunDir),0.)*.30+.10; vec3 lf=diffuseColor.rgb; lf=pow(max(lf,vec3(0.)),vec3(.88))*vec3(.98,1.06,.86);
      gl_FragColor.rgb=mix(vec3(dot(gl_FragColor.rgb,vec3(.3,.6,.1))),gl_FragColor.rgb,mix(.58,.76,smoothstep(120.,300.,vWP.y))); gl_FragColor.rgb+=vLf*lf*(mix(1.9,1.15,smoothstep(330.,420.,vWP.y))*hgBounce(vWP,nw)+hgHelio(vWP,nw,.45)*.40); gl_FragColor.rgb+=vLf*lf*(directLight.color*thin*RECIPROCAL_PI+(uSkyAmb*.05*hgVis(vWP)+lnArt(vWP)*vec3(.085,.070,.042))); float L=dot(gl_FragColor.rgb,vec3(.3,.6,.1)); gl_FragColor.rgb+=(1.-vLf)*diffuseColor.rgb*(hgBounce(vWP,nw)*1.5+hgHelio(vWP,nw,.2)*.34+lnArt(vWP)*vec3(.10,.085,.06)); L=dot(gl_FragColor.rgb,vec3(.3,.6,.1)); if(L>.17) gl_FragColor.rgb*=(.17+(L-.17)/(1.+(L-.17)*3.6))/L; }`,
  });
  mat.map.premultiplyAlpha = true;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .25, side: THREE.DoubleSide });
  depth.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY); };
  depth.customProgramCacheKey = () => 'ln:hg-leaf-depth';

  const big = { H: 13, R: 5.2, base: 4.2, clouds: 20, trunk: .3 }, small = { H: 6.2, R: 2.7, base: 1.7, clouds: 13, trunk: .11, size: .86 };
  // the forest: canopy trees, spreading trees and an under-storey
  const tall = { H: 17.5, R: 5.4, base: 7.5, clouds: 18, trunk: .27, size: 1.2 }, wide = { H: 13.5, R: 6.2, base: 5.2, clouds: 20, trunk: .33, size: 1.2, flat: .7 }, under = { H: 9, R: 4.1, base: 3, clouds: 13, trunk: .13, size: 1.0 };
  const MAKE = {
    oak: t => tree(1, CELL.broad, big, t), oak2: t => tree(2, CELL.fine, big, t), maple: t => tree(3, CELL.maple, { ...small, clouds: 15, flat: .55 }, t), small: t => tree(4, CELL.fine, small, t), small2: t => tree(5, CELL.broad, small, t),
    wood: t => tree(6, CELL.broad, tall, t), wood2: t => tree(7, CELL.fine, wide, t), wood3: t => tree(8, CELL.broad, under, t),
    bush: t => shrub(1, CELL.fine, 1, t), bush2: t => shrub(2, CELL.broad, 1, t), feather: t => shrub(3, CELL.fine, 1.5, t), bloom: t => shrub(4, CELL.flower, 1, t), bushL: t => shrub(5, CELL.fine, 1.1, t, 1.7), fern: () => tuft(CELL.fern, 1.7, 1.1, 3), grass: () => grassClump(), strap: t => strap(Math.min(t, 2)), litter: () => flat(CELL.litter),
    ivy: t => ivy(1, Math.min(t, 1)), ivyB: t => ivy(2, Math.min(t, 1)), drape: t => drape(1, 2.1, t), drapeB: t => drape(2, 1.4, t), drapeLong: t => drape(3, 5.2, t),
  };
  const geos = new Map(), geo = (k, t) => { const id = k + t; let g = geos.get(id); if (!g) geos.set(id, g = MAKE[k](t)); return g; };
  return { geo, mat, depth };
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), mx = new THREE.Matrix4(), A = V(0, 0, 0), B = V(0, 0, 0), Cc = V(0, 0, 0);
const TREE = /oak|maple|small|wood/;
// Beyond close range near relatives share one mesh, which saves a draw call for each; the same shape at every range needs only one.
const KIN = { bloom: ['bush2', 1], bushL: ['bush', 1], feather: ['bush', 3], ivyB: ['ivy', 1], drapeB: ['drape', 2], oak2: ['oak', 2], small2: ['small', 2], maple: ['small', 3], wood3: ['wood', 3], wood2: ['wood', 3], fern: ['fern', 0, 0], grass: ['grass', 0, 0], litter: ['litter', 0, 0] };
/** how far each kind is drawn at all, and the distances where its detail drops */
const REACH = k => k === 'grass' || k === 'litter' ? [15, 15, 15, 26] : k === 'fern' || k === 'strap' ? [14, 40, 60, 60] : k.startsWith('ivy') ? [16, 62, 62, 62] : k.startsWith('drape') ? [20, 60, 60, 250] : TREE.test(k) ? [28, 85, 150, 560] : [13, 38, 38, 105];
/**
 * Draws the plants of the whole district round the viewer. Refilled when the viewer has
 * moved a few metres or turned, so detail is spent only where someone is looking.
 */
export class Field {
  constructor(ctx, kit) { this.ctx = ctx; this.kit = kit; this.bays = new Map(); this.group = new THREE.Group(); this.group.visible = false; ctx.scene.add(this.group); this.m = new Map(); this.at = [1e9, 0, 0]; this.dir = V(0, 0, 0); this.look = V(0, 0, 0); }
  set(i, planting) { this.bays.set(i, [...planting.map].map(([k, b]) => ({ k, far: REACH(k), tree: TREE.test(k), ids: [0, 1, 2, 3].map(t => { const q = KIN[k]; return !q || t < q[1] ? k + t : q[0] + (q[2] ?? t); }), n: b.c.length / 3, m: new Float32Array(b.m), c: new Float32Array(b.c), ox: planting.ox - 3500 }))); this.at[0] = 1e9; }
  slot(k, tier, need) {
    const id = k + tier; let o = this.m.get(id); if (o && o.cap >= need) return o; if (o) { this.group.remove(o.mesh); o.mesh.dispose(); }
    const cap = Math.ceil(need * 1.4) + 16, g = this.kit.geo(k, tier), mesh = new THREE.InstancedMesh(g, this.kit.mat, cap); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = this.kit.depth; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => {}; const tree = TREE.test(k), widest = tree && tier < 2 ? tier ? 300 : 60 : tier === 0 && /bush/.test(k) ? 60 : 0; mesh.castShadow = widest > 0;
    // small plants shade the nearest cascade only, trees the first two
    mesh.onBeforeShadow = (_r, _o, _c, cam) => { if (cam.right > widest) mesh.count = 0; }; mesh.onAfterShadow = () => { mesh.count = this.m.get(id).n; };
    this.group.add(mesh); this.m.set(id, o = { mesh, cap, n: 0 }); return o;
  }
  update(X, y, z) {
    const { ctx, look } = this, cam = ctx.camera, pl = ctx.player; this.group.position.x = ctx.rx(3500); const show = Math.abs(X - 3500) < 900 && this.bays.size > 0; this.group.visible = show; if (!show) return;
    look.set(Math.cos(pl.yaw) * Math.cos(pl.pitch), Math.sin(pl.pitch), Math.sin(pl.yaw) * Math.cos(pl.pitch));
    if (Math.hypot(X - this.at[0], y - this.at[1], z - this.at[2]) < 5 && look.dot(this.dir) > .966) return; this.at = [X, y, z]; this.dir.copy(look);
    const px = X - 3500, kinds = new Map(), k0 = ctx.q.density < .6 ? .6 : ctx.q.density < .9 ? .8 : 1, kk = k0 * k0, half = Math.atan(Math.tan(cam.fov * .00873) * Math.hypot(1, cam.aspect)) + .33, cone = Math.cos(Math.min(3.1, half)), lx = look.x, ly = look.y, lz = look.z;
    // first count, then copy
    const visit = fn => { for (const list of this.bays.values()) for (const b of list) { const F = b.far, f0 = F[0] * F[0] * kk, f1 = F[1] * F[1] * kk, f2 = F[2] * F[2] * kk, f3 = F[3] * F[3] * kk, keep = b.tree ? 1600 : 150; for (let i = 0, o = 0; i < b.n; i++, o += 16) {
      const dx = b.m[o + 12] + b.ox - px, dy = b.m[o + 13] - y, dz = b.m[o + 14] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > f3) continue; if (d2 > keep && dx * lx + dy * ly + dz * lz < Math.sqrt(d2) * cone - 6) continue;
      const t = d2 < f0 ? 0 : d2 < f1 ? 1 : d2 < f2 ? 2 : 3; if (t === 3 && !b.tree && (i * 7) % 16 > 10) continue; if (b.k[0] === 'd' && t > 0 && dy < 0 && dy * dy > d2 * .55) continue;      // trails seen from above are only edges
      fn(b, i, o, t); } } };
    visit((b, i, o, t) => { const id = b.ids[t]; kinds.set(id, (kinds.get(id) || 0) + 1); });
    for (const o of this.m.values()) o.n = 0; const get = new Map(); for (const [id, n] of kinds) get.set(id, this.slot(id.slice(0, -1), +id.slice(-1), n));
    visit((b, i, o, t) => { const s = get.get(b.ids[t]), M = s.mesh.instanceMatrix.array, C = s.mesh.instanceColor.array, q = s.n * 16, c = s.n * 3, g = t === 3 && !b.tree ? 1.15 : 1; for (let j = 0; j < 16; j++) M[q + j] = b.m[o + j] * (j < 12 ? g : 1); M[q + 12] += b.ox; C[c] = b.c[i * 3]; C[c + 1] = b.c[i * 3 + 1]; C[c + 2] = b.c[i * 3 + 2]; s.n++; });
    for (const o of this.m.values()) { o.mesh.count = o.n; o.mesh.visible = o.n > 0; o.mesh.instanceMatrix.needsUpdate = true; o.mesh.instanceColor.needsUpdate = true; }
  }
  tris() { let n = 0; for (const o of this.m.values()) n += o.n * o.mesh.geometry.index.count / 3; return n; }
}
/** Collects instances for one bay. x is absolute; ox is taken off. */
export class Planting {
  constructor(kit, ox, lod) { this.kit = kit; this.ox = ox; this.lod = lod; this.map = new Map(); }
  slot(k) { let b = this.map.get(k); if (!b) this.map.set(k, b = { m: [], c: [] }); return b; }
  /** dims each plant by the basins above it */
  shade(fn) { for (const b of this.map.values()) for (let i = 0, n = b.c.length / 3; i < n; i++) { const [a, h] = fn(b.m[i * 16 + 12] + this.ox, b.m[i * 16 + 13] + .4, b.m[i * 16 + 14]), k = .48 + .36 * a + .42 * h; for (let j = 0; j < 3; j++) b.c[i * 3 + j] *= k; } }
  put(k, x, y, z, yaw, sx, sy, sz, col, tx = 0, tz = 0) { const b = this.slot(k); m4.compose(p3.set(x - this.ox, y, z), q.setFromEuler(e.set(tx, yaw, tz)), s3.set(sx, sy, sz)); b.m.push(...m4.elements); b.c.push(...col); }
  /** instance whose +z faces along n and whose y is as upright as it can be */
  face(k, p, n, up, s, col) { Cc.set(...n); B.set(...up).addScaledVector(Cc, -Cc.dot(B.set(...up))); if (B.lengthSq() < 1e-4) B.set(1, 0, 0); B.normalize(); A.crossVectors(B, Cc); mx.makeBasis(A, B, Cc).scale(s3.set(s, s, s)).setPosition(p[0] - this.ox, p[1], p[2]); const b = this.slot(k); b.m.push(...mx.elements); b.c.push(...col); }
  meshes() { if (this.lod < 2) return []; const out = [], l = 3; for (const [k, b] of this.map) out.push({ geometry: this.kit.geo(k, l), material: this.kit.mat, depthMaterial: this.kit.depth, matrices: new Float32Array(b.m), colors: new Float32Array(b.c), cast: this.lod < 2 && !['grass', 'fern'].includes(k) }); return out; }
}
