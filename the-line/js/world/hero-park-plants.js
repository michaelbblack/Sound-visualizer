// Park district, planting: a painted leaf atlas, airy trees grown branch by branch, shrubs,
// grass, trailing green. Every plant is instanced; leaves let the low sun through.
import * as THREE from 'three';
import { patch, U } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { OPEN } from './hero-park-mat.js';

export const CELL = { airy: 0, broad: 1, grass: 2, white: 3, ivy: 4, needle: 5, herb: 6, bark: 7 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function atlas() {
  const C = 512, cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(411, 7);
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4) * C, (i >> 2) * C); f(); g.restore(); };
  const leaf = (x, y, l, w, a, c, k) => { g.save(); g.translate(x, y); g.rotate(a); const q = s => `rgb(${c.map(v => Math.min(255, v * k * s) | 0)})`;
    g.fillStyle = q(.82); g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(-w, -l * .05, 0, l / 2); g.fill(); g.fillStyle = q(1.12); g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(w, -l * .05, 0, l / 2); g.fill(); g.restore(); };
  // twigs fan up from the bottom centre; leaves sit along them
  const sprig = (n, len, w, cols, spread, step, top = 470) => { for (let i = 0; i < n; i++) {
    let x = 256, y = 500, a = -Math.PI / 2 + r.range(-spread, spread), L = r.range(.55, 1) * top; g.strokeStyle = '#4b3d2b'; const pts = [];
    for (let d = 0; d < L; d += 9) { a += r.range(-.09, .09) + (a + Math.PI / 2) * -.012; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y, a]); }
    g.lineWidth = 3.2; g.beginPath(); g.moveTo(256, 500); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke();
    for (let j = 5; j < pts.length; j += step) { const [px, py, pa] = pts[j], f = j / pts.length; for (const s of [-1, 1]) { const q = pa + s * r.range(.5, 1.2), l = len * r.range(.7, 1.2), k = r.range(.62, 1.15) * (.75 + .35 * f), c = cols[r.int(0, cols.length - 1)]; leaf(px + Math.cos(q) * l * .55 + r.range(-6, 6), py + Math.sin(q) * l * .55, l, w * l, q + Math.PI / 2, c, k); if (r.chance(.4)) leaf(px + r.range(-26, 26), py + r.range(-26, 26), l * .9, w * l, r() * 6.3, c, k * .85); } } } };
  const GREEN = [[104, 124, 56], [90, 114, 50], [122, 134, 68], [82, 104, 52]];
  cell(CELL.airy, () => sprig(10, 25, .44, GREEN, 1.0, 3));
  cell(CELL.broad, () => sprig(12, 38, .5, [[84, 122, 40], [104, 140, 48], [70, 104, 38]], 1.1, 3));
  cell(CELL.grass, () => { for (let i = 0; i < 120; i++) { const x = 256 + r.range(-60, 60) + r.range(-60, 60), t = x + r.range(-190, 190), h = r.range(.45, 1) * 480, k = r.range(.6, 1.2), c = r.chance(.25) ? [168, 152, 88] : [112, 128, 54]; g.fillStyle = `rgb(${c.map(v => v * k | 0)})`; g.beginPath(); g.moveTo(x - 5, 512); g.quadraticCurveTo(x + (t - x) * .2, 512 - h * .75, t, 512 - h); g.quadraticCurveTo(x + (t - x) * .2 + 6, 512 - h * .72, x + 5, 512); g.fill(); } });
  const mound = (n, l, w, cols) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 222, x = 256 + Math.cos(a) * d, y = 280 + Math.sin(a) * d * .94, f = i / n; leaf(x, y, l * r.range(.7, 1.2), w * l, r() * 6.3, cols[r.int(0, cols.length - 1)], (.42 + .62 * f) * r.range(.85, 1.15) * (y < 260 ? 1.12 : .92)); } };
  cell(CELL.white, () => { mound(620, 40, .42, [[72, 96, 44], [86, 108, 54]]); for (let i = 0; i < 95; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 205, x = 256 + Math.cos(a) * d, y = 250 + Math.sin(a) * d * .85; for (let j = 0; j < 8; j++) { const k = r.range(.78, 1); g.fillStyle = `rgb(${244 * k | 0},${240 * k | 0},${228 * k | 0})`; g.beginPath(); g.ellipse(x + r.range(-13, 13), y + r.range(-11, 11), 6, 4.4, r() * 3, 0, 6.3); g.fill(); } } });
  cell(CELL.ivy, () => { for (let i = 0; i < 15; i++) { let x = r.range(40, 470), y = 0; const L = r.range(.45, 1) * 505; g.strokeStyle = '#4a4024'; g.lineWidth = 2.5; for (let d = 0; d < L; d += 13) { const nx = x + r.range(-6, 6); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, y + 13); g.stroke(); x = nx; y += 13; const f = d / L, q = (1 - f * .5); for (let s = 0; s < 3; s++) leaf(x + r.range(-24, 24) * q, y + r.range(-8, 8), 30 * r.range(.7, 1.2), 17, r.range(-.9, .9) + Math.PI, r.chance(.4) ? [146, 166, 44] : [104, 138, 40], r.range(.6, 1.15)); } } });
  cell(CELL.needle, () => { for (let i = 0; i < 60; i++) { const x = 256 + r.range(-190, 190), y = 270 + r.range(-170, 170), R = r.range(40, 74); for (let j = 0; j < 46; j++) { const a = r() * 6.3, k = r.range(.55, 1.15); g.strokeStyle = `rgb(${78 * k | 0},${104 * k | 0},${50 * k | 0})`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R * .8 - 8); g.stroke(); } } });
  cell(CELL.herb, () => mound(760, 38, .44, [[80, 108, 42], [98, 124, 52], [64, 88, 40], [116, 130, 60]]));
  cell(CELL.bark, () => { g.fillStyle = '#5f5446'; g.fillRect(0, 0, C, C); for (let i = 0; i < 1500; i++) { const k = r.range(.5, 1.5); g.fillStyle = `rgba(${96 * k | 0},${84 * k | 0},${70 * k | 0},.7)`; g.fillRect(r() * C, r() * C, r.range(3, 10), r.range(20, 100)); } });
  // spread leaf colour under the transparent texels so mips do not darken
  const im = g.getImageData(0, 0, 2048, 1024), d = im.data;
  for (let c = 0; c < 8; c++) { let s = [0, 0, 0], n = 0; const ox = (c % 4) * C, oy = (c >> 2) * C; for (let y = 0; y < C; y += 3) for (let x = 0; x < C; x += 3) { const i = ((oy + y) * 2048 + ox + x) * 4; if (d[i + 3] > 200) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; } } s = s.map(v => v / Math.max(1, n) * .9);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const i = ((oy + y) * 2048 + ox + x) * 4; if (d[i + 3] < 200) { const k = d[i + 3] / 200; for (let j = 0; j < 3; j++) d[i + j] = d[i + j] * k + s[j] * (1 - k); } } }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), 2048, 1024, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const VP = 'attribute vec3 aW; varying float vLf; varying float vTone; uniform float uTime,uOriginX; uniform vec3 uWind;';
const SWAY = /* glsl */`{
  #ifdef USE_INSTANCING
   mat4 gm=modelMatrix*instanceMatrix;
  #else
   mat4 gm=modelMatrix;
  #endif
  float ph=(gm[3].x+uOriginX)*.31+gm[3].z*.53, sp=clamp(length(uWind.xz)/22.,.05,1.2)*.5; vec2 wd=normalize(uWind.xz+vec2(1e-3));
  float gs=sin(uTime*(1.+sp)+ph); vec3 wo=vec3(wd.x,0.,wd.y)*aW.x*(sp*sp*(1.+.7*gs)+.04*gs);
  float fl=aW.y*(.012+.10*sp*sp)*sin(uTime*(3.+5.*sp)+ph+dot(position,vec3(3.1,2.3,4.7))); wo+=vec3(fl*.6,fl*.8,-fl*.5);
  mat3 m3=mat3(gm); transformed+=transpose(m3)*wo/max(dot(m3[0],m3[0]),1e-4); vLf=step(.01,aW.y); vTone=aW.z; }`;
let MAT = null;
export function leafMaterial() {
  if (MAT) return MAT;
  const map = atlas(), m = patch(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .75 }), 'park-leaf', {
    vPars: VP, vertex: SWAY, fPars: OPEN + 'varying float vLf; varying float vTone;',
    color: `diffuseColor.rgb*=vTone*1.05; { vec2 d=vec2(2048.,1024.)*max(fwidth(vMapUv.x),fwidth(vMapUv.y)*.5); float l=clamp(log2(max(max(d.x,d.y),1.)),0.,7.); diffuseColor.a*=1.+.14*l;
      // far off the painted leaves blur into a disc: break the card up again at the size of a few pixels
      if(vLf>.5&&l>1.){ float f0=exp2(7.4-floor(l)), n=mix(lnNoise(vMapUv*vec2(4.,2.)*f0),lnNoise(vMapUv*vec2(4.,2.)*f0*.5),fract(l)); float k=smoothstep(1.,3.,l); diffuseColor.a*=mix(1.,.30+1.35*n,k); diffuseColor.rgb*=mix(1.,.62+.76*n,k); } }`,
    normal: 'normal=mix(normal,normalize(vNormal),vLf);',
    emissive: '{ vec3 nw=inverseTransformDirection(normal,viewMatrix); float sg=vWP.z<0.?-1.:1.; totalEmissiveRadiance+=diffuseColor.rgb*(pkWindow(vWP,nw,1.)+vLf*.45*pkWindow(vWP,vec3(0.,0.,sg),1.))*lnInside(vWP); }',
    final: /* glsl */`{ vec3 pV=normalize(vWP-cameraPosition); float back=pow(max(dot(pV,uSunDir),0.),2.5); gl_FragColor.rgb+=vLf*diffuseColor.rgb*vec3(1.35,1.45,.42)*directLight.color*(.10+.85*back)*.3183; }`,
  });
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42, side: THREE.DoubleSide });
  dm.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY); };
  dm.customProgramCacheKey = () => 'ln:park-leaf-depth';
  return MAT = { material: m, depthMaterial: dm };
}

function mesh() {
  const P = [], N = [], T = [], W = [], I = [], uv = (c, u, v) => T.push(((c % 4) + .006 + u * .988) / 4, ((c >> 2) + .006 + v * .988) / 2);
  const add = (p, n, c, u, v, s, f, k) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); uv(c, u, v); W.push(s, f, k); return P.length / 3 - 1; };
  return {
    /** a: half width vector, b: vector from foot to tip; the twig's foot is at p */
    card(cell, p, a, b, nf, tone, sway) { const k = [[-1, 0, 0, 1], [1, 0, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]].map(([s, t, u, v]) => { const q = p.clone().addScaledVector(a, s).addScaledVector(b, t); return add(q, nf(q), cell, u, v, sway, 1, tone); }); I.push(k[0], k[1], k[2], k[0], k[2], k[3]); },
    limb(p, q, r0, r1, sides, s0, s1) { const d = q.clone().sub(p).normalize(), a = V(.3, .1, 1).cross(d).normalize(), b = d.clone().cross(a), L = p.distanceTo(q); const ring = (c, r, v, s) => Array.from({ length: sides + 1 }, (_, i) => { const t = i / sides * 6.2832, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); return add(c.clone().addScaledVector(n, r), n, CELL.bark, i / sides, v, s, 0, 1); }); const x = ring(p, r0, 0, s0), y = ring(q, r1, Math.min(1, L / 3), s1); for (let i = 0; i < sides; i++) I.push(x[i], x[i + 1], y[i + 1], x[i], y[i + 1], y[i]); },
    build() { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['aW', W, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(I); g.computeBoundingSphere(); g.userData.shared = true; return g; },
    get tris() { return I.length / 3; } };
}
/** Tree 1 unit = 1 m. h height, crown from c0*h up, rad crown radius. Leaves sit at the ends of three orders of branches. */
function tree(seed, o, lod) {
  const r = rng(seed, 61), b = mesh(), { h, rad, c0 = .3, cell, size, n = 15, trunk = .12, gather = .12, tw = 5, up = .45 } = o, cy = h * (c0 + 1) / 2, bent = q => V(q.x / rad, (q.y - cy) / (h * .5) + .55, q.z / rad).normalize();
  const sw = y => .3 * (y / h) ** 2 * Math.min(1.4, h / 8); let p = V(0, -.3, 0); const spine = [], K = 7, lx = r.range(-.05, .05) * h, lz = r.range(-.05, .05) * h;
  for (let i = 1; i <= K; i++) { const t = i / K, q = V(lx * t + r.range(-.02, .02) * h, h * .93 * t, lz * t + r.range(-.02, .02) * h); b.limb(p, q, trunk * (1.12 - (i - 1) / K), trunk * (1.12 - t) + .008, lod ? 4 : 6, sw(p.y), sw(q.y)); spine.push([p.clone(), q.clone()]); p = q; }
  const at = y => { const t = Math.min(K - .001, y / (h * .93) * K), i = Math.floor(t); return spine[i][0].clone().lerp(spine[i][1], t - i); };
  const mid = lod === .5; if (mid) lod = 0; const spray = (q, dir, s) => { const c = lod || mid ? 1 : 2; if (mid) s *= 1.9; for (let j = 0; j < c; j++) { const d = dir.clone().add(V(r.range(-.6, .6), r.range(-.25, .5), r.range(-.6, .6))).normalize(), a = V(r.range(-1, 1), r.range(-.6, .6), r.range(-1, 1)).cross(d).normalize(); const e = q.clone().addScaledVector(d, s * .5), dep = Math.min(1, Math.hypot(e.x / rad, (e.y - cy) / (h * .4), e.z / rad)); b.card(cell, q, a.multiplyScalar(s * .52 * (lod ? 2.1 : 1)), d.multiplyScalar(s * (lod ? 2 : 1)), bent, (.55 + .5 * dep) * (.8 + .35 * (e.y / h)) * r.range(.85, 1.15), sw(q.y)); } };
  const nb = lod ? Math.ceil(n * .6) : n;
  for (let i = 0; i < nb; i++) {
    const t = (i + .5) / nb, y0 = h * (c0 * .8 + (.93 - c0 * .8) * t), a = i * 2.4 + r.range(-.4, .4), prof = Math.pow(Math.sin(Math.PI * Math.min(1, .18 + t * .86)), .7) * rad * r.range(.75, 1.1), o0 = at(y0);
    const tip = o0.clone().add(V(Math.cos(a) * prof, prof * up * r.range(.6, 1.3), Math.sin(a) * prof)); tip.y = Math.min(tip.y, h); const mid = o0.clone().lerp(tip, .5).add(V(0, -prof * .06, 0)); const br = trunk * .42 * (1.1 - t * .7);
    b.limb(o0, mid, br, br * .7, lod ? 3 : 5, sw(o0.y), sw(mid.y)); b.limb(mid, tip, br * .7, br * .2, lod ? 3 : 4, sw(mid.y), sw(tip.y));
    const m = lod ? 3 : mid ? 3 : tw; for (let j = 0; j < m; j++) { const f = gather + (1 - gather) * (j + .6) / m, s = f < .5 ? o0.clone().lerp(mid, f * 2) : mid.clone().lerp(tip, f * 2 - 1), d = V(Math.cos(a + r.range(-1.3, 1.3)), r.range(-.1, .8), Math.sin(a + r.range(-1.3, 1.3))).normalize(), L = prof * r.range(.22, .42), e = s.clone().addScaledVector(d, L); if (!lod && !mid) b.limb(s, e, br * .28, .006, 3, sw(s.y), sw(e.y)); spray(e, d, size); if (!lod && !mid) { spray(s.clone().lerp(e, .5), d, size * .85); if (r.chance(.5)) spray(e, V(d.x, .9, d.z).normalize(), size * .8); } }
    spray(tip, tip.clone().sub(mid).normalize(), size * 1.1);
  }
  return b.build();
}
function bush(seed, cell, n, size, flat = .62) { const r = rng(seed, 3), b = mesh(); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * .62, p = V(Math.cos(a) * d, r.range(.05, .5) * (1.1 - d), Math.sin(a) * d), nn = V(p.x * 1.3, .5, p.z * 1.3).add(V(r.range(-.4, .4), 0, r.range(-.4, .4))).normalize(), u = V(r.range(-1, 1), 0, r.range(-1, 1)).cross(nn).normalize(), v = nn.clone().cross(u); if (v.y < 0) v.negate(); v.y += .3; const h = size * r.range(.75, 1.2); b.card(cell, p.addScaledVector(v, -h * .7), u.multiplyScalar(h), v.multiplyScalar(h * 1.8 * flat / .62), q => V(q.x, .9, q.z).normalize(), r.range(.75, 1.1) * (.72 + p.y * .5), .03); } return b.build(); }
function tuft(seed, w, h, n) { const r = rng(seed, 9), b = mesh(); for (let i = 0; i < n; i++) { const a = i * 1.1 + r(); b.card(CELL.grass, V(r.range(-.1, .1), -.04, r.range(-.1, .1)), V(Math.cos(a) * w, 0, Math.sin(a) * w), V(r.range(-.1, .1), h * r.range(.8, 1.1), r.range(-.1, .1)), () => V(0, 1, 0), r.range(.5, .72), h * .1); } return b.build(); }
function trail(seed, len, w, n) { const r = rng(seed, 13), b = mesh(); for (let i = 0; i < n; i++) { const x = ((i + .5) / n - .5) * w, L = len * r.range(.4, 1), y = r.range(-.05, .35), z = r.range(-.1, .35), a = r.range(-.5, .5); b.card(CELL.ivy, V(x, y - L, z), V(Math.cos(a) * .75, 0, Math.sin(a) * .75), V(0, L, 0), () => V(0, .5, .85).normalize(), r.range(.5, 1.0), .12); }
  for (let i = 0; i < n; i++) { const x = ((i + .5) / n - .5) * w; b.card(CELL.herb, V(x + r.range(-.2, .2), -.35, r.range(0, .3)), V(.5, r.range(-.1, .1), 0), V(0, .8, .15), () => V(0, .7, .7).normalize(), r.range(.6, .95), .03); } return b.build(); }

const cache = new Map();
const KIND = {
  birch: l => tree(5, { h: 9.5, rad: 2.1, c0: .28, cell: CELL.airy, size: .74, n: 24, trunk: .11, up: .55, tw: 10 }, l),
  ash: l => tree(8, { h: 9.6, rad: 3.0, c0: .26, cell: CELL.airy, size: .84, n: 27, trunk: .17, tw: 11 }, l),
  lime: l => tree(12, { h: 8.2, rad: 2.6, c0: .34, cell: CELL.broad, size: .84, n: 22, trunk: .15, tw: 10 }, l),
  tall: l => tree(17, { h: 17, rad: 3.4, c0: .16, cell: CELL.airy, size: 1.0, n: 44, trunk: .2, tw: 8, up: .4 }, l),
  pine: l => tree(23, { h: 15, rad: 3.8, c0: .5, cell: CELL.needle, size: 1.15, n: 19, trunk: .27, tw: 8, up: .3 }, l),
  forest: l => tree(29, { h: 14, rad: 5, c0: .3, cell: CELL.broad, size: 1.9, n: 22, trunk: .28, tw: 5 }, l),
  sapling: l => tree(31, { h: 4.2, rad: 1.5, c0: .2, cell: CELL.airy, size: .8, n: 14, trunk: .05, tw: 4 }, l),
  herb: l => bush(1, CELL.herb, l ? 6 : 17, l ? .62 : .42), white: l => bush(2, CELL.white, l ? 6 : 16, l ? .6 : .42), low: l => bush(3, CELL.airy, l ? 5 : 15, l ? .8 : .55, .7),
  grass: l => tuft(4, .42, .62, l ? 2 : 4), reed: l => tuft(6, .5, 1.25, l ? 2 : 5), ivy4: l => trail(1, 4, 3, l ? 4 : 8), ivy9: l => trail(2, 9, 3, l ? 4 : 8),
};
const SHADOW = new Set(['birch', 'ash', 'lime', 'tall', 'pine', 'forest', 'sapling', 'herb', 'low', 'white', 'ivy4']);
export const kinds = Object.keys(KIND);
/** kind may end in '~': a lighter version for planting that is only seen from other levels. */
export function proto(kind, lod) { const m = kind.endsWith('~'), k = kind + (lod ? 1 : 0); let g = cache.get(k); if (!g) cache.set(k, g = KIND[m ? kind.slice(0, -1) : kind](lod ? 1 : m ? .5 : 0)); return g; }
export const warm = () => { leafMaterial(); for (const k of kinds) { proto(k, 0); proto(k, 1); } for (const k of ['forest', 'ash', 'birch', 'lime', 'pine']) proto(k + '~', 0); };

/** Collects instances and turns them into Part meshes. */
export class Plants {
  constructor() { this.m = new Map(); }
  add(kind, x, y, z, s = 1, yaw = 0, sy = s) { let a = this.m.get(kind); if (!a) this.m.set(kind, a = []); const c = Math.cos(yaw), n = Math.sin(yaw); a.push(c * s, 0, -n * s, 0, 0, sy, 0, 0, n * s, 0, c * s, 0, x, y, z, 1); }
  meshes(lod) { const L = leafMaterial(), out = []; for (const [k, a] of this.m) { if (lod > 1 && /grass|reed|herb|low|white/.test(k)) continue; out.push({ geometry: proto(k, lod), material: L.material, depthMaterial: L.depthMaterial, matrices: new Float32Array(a), cast: SHADOW.has(k.replace('~', '')) && lod < 2 && !(lod && /herb|low|white/.test(k)), receive: true }); } return out; }
}
