// Park district, planting: a painted leaf atlas, airy trees grown branch by branch, shrubs,
// grass, trailing green. Every plant is instanced; leaves let the low sun through.
import * as THREE from 'three';
import { patch, U } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { OPEN } from './hero-park-mat.js';
import { fold } from './hero-park-fold.js';

export const CELL = { airy: 0, broad: 1, grass: 2, white: 3, ivy: 4, needle: 5, herb: 6, bark: 7, amber: 8, magenta: 9, bloom: 10, olive: 11, frond: 12, feather: 13, red: 14, agave: 15 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function atlas() {
  const C = 512, cv = document.createElement('canvas'); cv.width = cv.height = 2048; const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(411, 7);
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4) * C, (i >> 2) * C); f(); g.restore(); };
  const leaf = (x, y, l, w, a, c, k) => { g.save(); g.translate(x, y); g.rotate(a); const q = s => `rgb(${c.map(v => Math.min(255, v * k * s) | 0)})`;
    g.fillStyle = q(.82); g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(-w, -l * .05, 0, l / 2); g.fill(); g.fillStyle = q(1.12); g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(w, -l * .05, 0, l / 2); g.fill(); g.restore(); };
  // twigs fan up from the bottom centre; leaves sit along them
  const sprig = (n, len, w, cols, spread, step, top = 470) => { for (let i = 0; i < n; i++) {
    let x = 256, y = 500, a = -Math.PI / 2 + r.range(-spread, spread), L = r.range(.55, 1) * top; g.strokeStyle = '#4b3d2b'; const pts = [];
    for (let d = 0; d < L; d += 9) { a += r.range(-.09, .09) + (a + Math.PI / 2) * -.012; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y, a]); }
    g.lineWidth = 3.2; g.beginPath(); g.moveTo(256, 500); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke();
    for (let j = 5; j < pts.length; j += step) { const [px, py, pa] = pts[j], f = j / pts.length; for (const s of [-1, 1]) { const q = pa + s * r.range(.5, 1.2), l = len * r.range(.7, 1.2), k = r.range(.62, 1.15) * (.75 + .35 * f), c = cols[r.int(0, cols.length - 1)]; leaf(px + Math.cos(q) * l * .55 + r.range(-6, 6), py + Math.sin(q) * l * .55, l, w * l, q + Math.PI / 2, c, k); if (r.chance(.4)) leaf(px + r.range(-26, 26), py + r.range(-26, 26), l * .9, w * l, r() * 6.3, c, k * .85); } } } };
  cell(CELL.airy, () => sprig(7, 24, .44, [[84, 98, 48], [72, 90, 43], [99, 108, 58], [66, 82, 42]], 1.05, 4));
  cell(CELL.broad, () => sprig(8, 33, .5, [[66, 90, 36], [84, 106, 44], [55, 78, 33], [96, 110, 50]], 1.15, 4));
  cell(CELL.olive, () => sprig(8, 27, .26, [[112, 120, 88], [94, 104, 74], [128, 132, 104], [78, 88, 60]], 1.1, 3));
  cell(CELL.grass, () => { for (let i = 0; i < 120; i++) { const x = 256 + r.range(-60, 60) + r.range(-60, 60), t = x + r.range(-190, 190), h = r.range(.45, 1) * 480, k = r.range(.6, 1.2), c = r.chance(.22) ? [132, 124, 80] : [86, 100, 48]; g.fillStyle = `rgb(${c.map(v => v * k | 0)})`; g.beginPath(); g.moveTo(x - 4, 512); g.quadraticCurveTo(x + (t - x) * .2, 512 - h * .75, t, 512 - h); g.quadraticCurveTo(x + (t - x) * .2 + 5, 512 - h * .72, x + 4, 512); g.fill(); if (r.chance(.12)) { g.fillStyle = `rgb(${186 * k | 0},${164 * k | 0},${118 * k | 0})`; g.beginPath(); g.ellipse(t, 512 - h + 16, 4, 20, (t - x) / h * .8, 0, 6.3); g.fill(); } } });
  // a shrub's shoot: leafy stems, some carrying flat heads of small white flowers
  const heads = (n, y0, y1, spread, dab) => { for (let i = 0; i < n; i++) { const x = 256 + r.range(-spread, spread), y = r.range(y0, y1) + Math.abs(x - 256) * .3; for (let j = 0; j < 26; j++) dab(x + r.range(-24, 24), y + r.range(-11, 11), r.range(.74, 1)); } };
  cell(CELL.white, () => { sprig(14, 30, .42, [[70, 86, 42], [84, 98, 52], [58, 74, 38]], 1.0, 3, 430); heads(15, 40, 230, 175, (x, y, k) => { g.fillStyle = `rgb(${238 * k | 0},${234 * k | 0},${220 * k | 0})`; g.beginPath(); g.ellipse(x, y, 5, 3.8, r() * 3, 0, 6.3); g.fill(); }); });
  cell(CELL.herb, () => sprig(15, 32, .4, [[70, 90, 40], [86, 104, 48], [56, 76, 36], [104, 112, 58]], 1.1, 3, 460));
  cell(CELL.bloom, () => { sprig(12, 24, .26, [[92, 104, 62], [78, 92, 54]], .55, 4, 330); for (let i = 0; i < 17; i++) { let x = 256 + r.range(-50, 50), y = 505; const tx = 256 + r.range(-190, 190), ty = r.range(20, 170), c = [[126, 108, 150], [150, 126, 160], [188, 152, 80], [160, 104, 84]][r.int(0, 3)]; g.strokeStyle = '#6a7044'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, (y + ty) / 2, tx, ty); g.stroke(); for (let j = 0; j < 34; j++) { const q = j / 34, k = r.range(.65, 1.15); g.fillStyle = `rgb(${c.map(v => Math.min(255, v * k) | 0)})`; g.beginPath(); g.ellipse(tx + (x - tx) * q * .16 + r.range(-7, 7) * (.4 + q), ty + q * 95, 4.5, 4, 0, 0, 6.3); g.fill(); } } });
  // climbers: a loose cluster of leaves, dense in the middle, ragged at the rim, tips down
  const cluster = (n, l, w, cols) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.pow(r(), .62) * 226 * (.72 + .28 * Math.sin(a * 5 + 1.7) * Math.sin(a * 3)), x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, f = i / n; leaf(x, y, l * r.range(.65, 1.2), w * l, r.range(-.9, .9) + Math.PI, cols[r.int(0, cols.length - 1)], (.38 + .66 * f) * r.range(.8, 1.15) * (y < 230 ? 1.1 : .9)); } };
  cell(CELL.ivy, () => cluster(330, 40, .52, [[50, 70, 32], [62, 82, 37], [42, 60, 31], [80, 94, 45], [58, 72, 40]]));
  // a dead palm leaf, half of it like the living one: curled, thinned out, straw and grey
  cell(CELL.amber, () => { g.fillStyle = '#7d6a4c'; g.fillRect(0, 496, 512, 16); for (let i = 0; i < 40; i++) { const t = i / 40, x = 6 + t * 486, l = 430 * Math.pow(Math.sin(Math.PI * Math.min(1, .12 + t * .84)), .6) * r.range(.5, 1.05), dx = l * r.range(.10, .38), k = r.range(.55, 1.15), w = 2.6; g.fillStyle = `rgb(${142 * k | 0},${116 * k | 0},${80 * k | 0})`; g.beginPath(); g.moveTo(x - w, 508); g.quadraticCurveTo(x + dx * .1 - w, 508 - l * .6, x + dx, 508 - l); g.quadraticCurveTo(x + dx * .1 + w, 508 - l * .5, x + w, 508); g.fill(); } });
  cell(CELL.magenta, () => cluster(320, 34, .6, [[150, 44, 92], [172, 62, 112], [122, 34, 74], [70, 84, 40], [186, 88, 130]]));
  cell(CELL.needle, () => { for (let i = 0; i < 30; i++) { const x = 256 + r.range(-200, 200), y = 270 + r.range(-190, 190), R = r.range(34, 66); for (let j = 0; j < 40; j++) { const a = r() * 6.3, k = r.range(.5, 1.12); g.strokeStyle = `rgb(${66 * k | 0},${84 * k | 0},${46 * k | 0})`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R * .8 - 8); g.stroke(); } } });
  // half of a date palm leaf, foot at the left edge, midrib along the bottom: stiff blades leaning to the tip
  cell(CELL.frond, () => { g.fillStyle = '#6d6a42'; g.fillRect(0, 498, 512, 14); for (let i = 0; i < 62; i++) { const t = i / 62, x = 6 + t * 486, l = 500 * Math.pow(Math.sin(Math.PI * Math.min(1, .10 + t * .86)), .6) * r.range(.80, 1.02), dx = l * r.range(.07, .15), k = r.range(.55, 1.2), w = 2.3; g.fillStyle = `rgb(${96 * k | 0},${106 * k | 0},${64 * k | 0})`; g.beginPath(); g.moveTo(x - w, 508); g.quadraticCurveTo(x + dx * .3 - w * .6, 508 - l * .6, x + dx, 508 - l); g.quadraticCurveTo(x + dx * .3 + w * .8, 508 - l * .55, x + w, 508); g.fill(); } });
  // thorn acacia: many tiny leaflets on fine zigzag twigs
  cell(CELL.feather, () => sprig(13, 13, .5, [[88, 104, 52], [104, 116, 62], [74, 92, 44], [118, 122, 70]], 1.25, 2, 480));
  cell(CELL.red, () => { sprig(11, 22, .3, [[78, 94, 50], [92, 104, 60]], .8, 4, 400); for (let i = 0; i < 60; i++) { const x = 256 + r.range(-200, 200), y = 40 + r() * 260 + Math.abs(x - 256) * .4, c = [[186, 62, 34], [208, 92, 44], [158, 44, 36]][r.int(0, 2)]; for (let j = 0; j < 9; j++) { const k = r.range(.7, 1.15); g.fillStyle = `rgb(${c.map(v => Math.min(255, v * k) | 0)})`; g.beginPath(); g.ellipse(x + r.range(-11, 11), y + r.range(-11, 11), 7, 4.5, r() * 3, 0, 6.3); g.fill(); } } });
  cell(CELL.agave, () => { for (let i = 0; i < 30; i++) { const a = -Math.PI / 2 + r.range(-1.35, 1.35), l = r.range(260, 480), k = r.range(.55, 1.1), x = 256 + Math.cos(a) * l * .56, y = 508 + Math.sin(a) * l, w = 17; g.fillStyle = `rgb(${112 * k | 0},${128 * k | 0},${112 * k | 0})`; g.beginPath(); g.moveTo(256 - w, 510); g.quadraticCurveTo((256 + x) / 2 - w, (508 + y) / 2, x, y); g.quadraticCurveTo((256 + x) / 2 + w, (508 + y) / 2, 256 + w, 510); g.fill(); g.strokeStyle = `rgba(190,196,160,.55)`; g.lineWidth = 2; g.stroke(); } });
  cell(CELL.bark, () => { g.fillStyle = '#5f5446'; g.fillRect(0, 0, C, C); for (let i = 0; i < 5200; i++) { const k = r.range(.4, 1.45), x = r() * C, y = r() * C, h = r.range(8, 46); g.strokeStyle = `rgba(${94 * k | 0},${83 * k | 0},${71 * k | 0},.5)`; g.lineWidth = r.range(1, 3.6); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + r.range(-7, 7), y + h / 2, x + r.range(-4, 4), y + h); g.stroke(); } });
  // spread leaf colour under the transparent texels so mips do not darken
  const im = g.getImageData(0, 0, 2048, 2048), d = im.data;
  for (let c = 0; c < 16; c++) { let s = [0, 0, 0], n = 0; const ox = (c % 4) * C, oy = (c >> 2) * C; for (let y = 0; y < C; y += 3) for (let x = 0; x < C; x += 3) { const i = ((oy + y) * 2048 + ox + x) * 4; if (d[i + 3] > 200) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; } } s = s.map(v => v / Math.max(1, n) * .9);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const i = ((oy + y) * 2048 + ox + x) * 4; if (d[i + 3] < 200) { const k = d[i + 3] / 200; for (let j = 0; j < 3; j++) d[i + j] = d[i + j] * k + s[j] * (1 - k); } } }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), 2048, 2048, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const VP = 'attribute vec3 aW; varying float vLf; varying float vTone; uniform float uTime,uOriginX; uniform vec3 uWind;';
const SWAY = /* glsl */`{
  #ifdef USE_INSTANCING
   mat4 gm=modelMatrix*instanceMatrix;
  #else
   mat4 gm=modelMatrix; gm[3].xz+=position.xz;      // folded plants: gusts cross the bed as a wave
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
    color: `diffuseColor.rgb*=vTone*1.12; diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),diffuseColor.rgb,.74)*1.06; { vec2 d=2048.*vec2(max(fwidth(vMapUv.x),fwidth(vMapUv.y))); float l=clamp(log2(max(max(d.x,d.y),1.)),0.,7.); diffuseColor.a*=1.+.14*l;
      // far off the painted leaves blur into a disc: break the card up again at the size of a few pixels
      if(vLf>.5&&l>1.){ float f0=exp2(7.4-floor(l)), n=mix(lnNoise(vMapUv*vec2(4.,3.)*f0),lnNoise(vMapUv*vec2(4.,3.)*f0*.5),fract(l)); float k=smoothstep(1.,3.,l); vec2 cu=vMapUv*4.; if(cu.x<1.&&cu.y>2.){ // palm leaves: fewer, wider blades instead of a solid paddle
        float bl=31.*exp2(-floor(max(l-1.2,0.))); n=.10+.95*abs(fract(cu.x*bl+fract(cu.y)*.12*bl)-.5)*2.; }
        diffuseColor.a*=mix(1.,.30+1.35*n,k); diffuseColor.rgb*=mix(1.,.62+.76*n,k); } }`,
    normal: 'normal=mix(normal,normalize(vNormal),vLf);',
    emissive: '{ vec3 nw=inverseTransformDirection(normal,viewMatrix); float sg=vWP.z<0.?-1.:1.; totalEmissiveRadiance+=diffuseColor.rgb*(pkWindow(vWP,nw,1.)+vLf*.22*pkWindow(vWP,vec3(0.,0.,sg),1.))*lnInside(vWP); }',
    final: /* glsl */`{ vec3 pV=normalize(vWP-cameraPosition); float back=smoothstep(.15,.95,dot(pV,uSunDir)); gl_FragColor.rgb+=vLf*diffuseColor.rgb*vec3(1.35,1.42,.62)*directLight.color*(.03+.72*back)*.3183; }`,
  });
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42, side: THREE.DoubleSide });
  dm.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY); };
  dm.customProgramCacheKey = () => 'ln:park-leaf-depth';
  return MAT = { material: m, depthMaterial: dm };
}

function mesh() {
  const P = [], N = [], T = [], W = [], I = [], uv = (c, u, v) => T.push(((c % 4) + .006 + u * .988) / 4, ((c >> 2) + .006 + v * .988) / 4);
  const add = (p, n, c, u, v, s, f, k) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); uv(c, u, v); W.push(s, f, k); return P.length / 3 - 1; };
  return {
    /** a: half width vector, b: vector from foot to tip; the twig's foot is at p */
    card(cell, p, a, b, nf, tone, sway) { const k = [[-1, 0, 0, 1], [1, 0, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]].map(([s, t, u, v]) => { const q = p.clone().addScaledVector(a, s).addScaledVector(b, t); return add(q, nf(q), cell, u, v, sway, 1, tone); }); I.push(k[0], k[1], k[2], k[0], k[2], k[3]); },
    /** one length of a long leaf: edge p to q is its midrib, d points across it */
    strip(cell, p, q, d, u0, u1, n, tone, sway) { const k = [[p, 0, u0], [q, 0, u1], [q, 1, u1], [p, 1, u0]].map(([o, s, u]) => add(o.clone().addScaledVector(d, s), n, cell, u, 1 - s, sway, 1, tone)); I.push(k[0], k[1], k[2], k[0], k[2], k[3]); },
    limb(p, q, r0, r1, sides, s0, s1) { const d = q.clone().sub(p).normalize(), a = V(.3, .1, 1).cross(d).normalize(), b = d.clone().cross(a), L = p.distanceTo(q); const ring = (c, r, v, s) => Array.from({ length: sides + 1 }, (_, i) => { const t = i / sides * 6.2832, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); return add(c.clone().addScaledVector(n, r), n, CELL.bark, i / sides, v, s, 0, 1); }); const x = ring(p, r0, 0, s0), y = ring(q, r1, Math.min(1, L / 3), s1); for (let i = 0; i < sides; i++) I.push(x[i], x[i + 1], y[i + 1], x[i], y[i + 1], y[i]); },
    tube(P, rad, sides, sway) { let v = 0, last = null; const u = V(1, 0, .3).normalize(); P.forEach((c, k) => { const d = P[Math.min(P.length - 1, k + 1)].clone().sub(P[Math.max(0, k - 1)]).normalize(), a = u.clone().addScaledVector(d, -u.dot(d)).normalize(), w = d.clone().cross(a); if (k) v += c.distanceTo(P[k - 1]) / 2.2; const ring = Array.from({ length: sides + 1 }, (_, i) => { const t = i / sides * 6.2832, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)); return add(c.clone().addScaledVector(n, rad[k]), n, CELL.bark, i / sides, v % 2 > 1 ? 2 - v % 2 : v % 2, sway(c.y), 0, 1); }); if (last) for (let i = 0; i < sides; i++) I.push(last[i], last[i + 1], ring[i + 1], last[i], ring[i + 1], ring[i]); last = ring; }); },
    build() { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['aW', W, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(I); g.computeBoundingSphere(); g.userData.shared = true; return g; },
    get tris() { return I.length / 3; } };
}
/**
 * A tree, 1 unit = 1 m. Limbs leave the stem in a spiral; each ends in a lobe of foliage, lit from
 * above and dark inside, so the crown reads as masses with sky between them. h height, crown from
 * c0*h up, rad crown radius, n limbs, m leaf cards per lobe, stems (more than one for multi-stemmed trees).
 */
function tree(seed, o, lod) {
  const r = rng(seed, 61), b = mesh(), { h, rad, c0 = .3, cell, size, n = 18, m = 22, trunk = .12, up = .45, stems = 1, top = .7, lobe = .36, dense = 0 } = o, near = lod === 0, DN = Math.max(DENSE, dense), cy = h * (.35 + .65 * c0);
  const nb = Math.ceil(n * (near ? 1 : lod < 1 ? .7 : .6)), mc = near ? Math.ceil(m * 1.35 * DN) : lod < 1 ? Math.ceil(m * .38) : Math.ceil(m * .25), cs = size * (near ? .86 / Math.sqrt(DN) : lod < 1 ? 1.55 : 2.0);
  const sw = y => .3 * (Math.max(y, 0) / h) ** 2 * Math.min(1.4, h / 8), paths = [];
  for (let q = 0; q < stems; q++) { const a = q * 2.4 + r(), out = stems > 1 ? rad * .34 : r.range(0, .05) * h, K = near ? 9 : 4, P = [V(Math.cos(a) * .12 * (stems - 1), -.3, Math.sin(a) * .12 * (stems - 1))], tr = trunk / Math.sqrt(stems) * 1.15, w1 = r() * 6, w2 = r() * 6;
    for (let i = 1; i <= K; i++) { const t = i / K, e = .016 * h * t * 1.6; P.push(V(Math.cos(a) * out * Math.pow(t, .8) + Math.sin(t * 5 + w1) * e, h * .9 * t, Math.sin(a) * out * Math.pow(t, .8) + Math.sin(t * 4.3 + w2) * e)); } b.tube(P, P.map((_, i) => tr * (i ? 1.02 - i / K : 1.45) + .012), near ? 7 : 4, sw); paths.push(P); }
  const at = (P, y) => { const t = Math.max(0, Math.min(P.length - 1.001, y / (h * .9) * (P.length - 1))), i = Math.floor(t); return P[i].clone().lerp(P[i + 1], t - i); };
  const foliage = (c, R, flat) => { for (let k = 0; k < mc; k++) {
    const u = r.range(-.75, 1), t = r() * 6.283, w = Math.sqrt(1 - Math.min(1, u * u)), dir = V(Math.cos(t) * w, u, Math.sin(t) * w), q = c.clone().add(V(dir.x * R, dir.y * R * flat, dir.z * R).multiplyScalar(r.range(.35, 1)));
    const d = dir.clone().multiplyScalar(.7).add(V(r.range(-.7, .7), r.range(-.35, .45), r.range(-.7, .7))).normalize(), a = V(r.range(-1, 1), r.range(-.6, .6), r.range(-1, 1)).cross(d).normalize(), s = cs * r.range(.75, 1.2);
    const crown = V(q.x / rad, (q.y - cy) / (h * .45), q.z / rad), dep = Math.min(1, crown.length()), nn = dir.clone().multiplyScalar(.75).add(crown.multiplyScalar(.6)).add(V(0, .25, 0)).normalize();
    b.card(cell, q.clone().addScaledVector(d, -s * .5), a.multiplyScalar(s * .52), d.multiplyScalar(s), () => nn, (.26 + .52 * dep * dep + .46 * (dir.y * .5 + .5)) * r.range(.86, 1.14), sw(q.y)); } };
  for (let i = 0; i < nb; i++) {
    const t = (i + .6) / nb, P = paths[i % stems], y0 = h * (c0 + (.9 - c0) * t) - rad * up * .5 * (1 - t), o0 = at(P, y0), a = i * 2.4 + r.range(-.45, .45), prof = Math.pow(Math.sin(Math.PI * Math.min(1, .2 + t * top)), .75) * rad * r.range(.62, 1), R = rad * lobe * r.range(.75, 1.2) * (1.1 - .35 * t);
    const tip = o0.clone().add(V(Math.cos(a) * prof * .82, prof * up * r.range(.7, 1.35), Math.sin(a) * prof * .82)); tip.y = Math.min(tip.y, h - R * .5); const mid = o0.clone().lerp(tip, .5).add(V(0, -prof * .07, 0)), br = trunk * .44 * (1.12 - t * .7) / Math.sqrt(stems);
    b.limb(o0, mid, br, br * .7, near ? 5 : 3, sw(o0.y), sw(mid.y)); b.limb(mid, tip, br * .7, br * .25, near ? 4 : 3, sw(mid.y), sw(tip.y));
    if (near) for (let j = 0; j < (DENSE < 1 ? 2 : 4); j++) { const s = mid.clone().lerp(tip, r.range(.1, 1)), e = tip.clone().add(V(r.range(-1, 1), r.range(-.5, .9), r.range(-1, 1)).multiplyScalar(R * .8)); b.limb(s, e, br * .24, .006, 3, sw(s.y), sw(e.y)); }
    foliage(tip, R, o.flat ?? .72);
  }
  for (const P of paths) foliage(P.at(-1), rad * lobe * .7, .9);
  return b.build();
}
/** Date palm: a ringed stem with a slight lean and a full round head of arching leaves, the oldest hanging. */
function palm(seed, h, lod) {
  const r = rng(seed, 21), b = mesh(), near = lod === 0, K = near ? 30 : 4, lean = V(r.range(-.5, .5), 0, r.range(-.5, .5)), stem = Array.from({ length: K + 1 }, (_, i) => { const t = i / K; return V(lean.x * t * t, -.3 + (h + .3) * t, lean.z * t * t); }), sw = y => .22 * (Math.max(y, 0) / h) ** 2;
  b.tube(stem, stem.map((_, i) => .19 + .13 * Math.exp(-i / K * 9) + (near ? (i & 1 ? .032 : -.012) : 0) + .11 * Math.max(0, i / K - .86) / .14), near ? 9 : 5, sw); const top = stem.at(-1), n = near ? 46 : 20;      // leaf scars ring the stem
  for (let i = 0; i < n; i++) { const age = i / n, a = i * 2.39996 + r.range(-.2, .2), L = r.range(3.0, 3.9) * (1.05 - .25 * Math.abs(age - .45)), up = 1.25 - 2.0 * age, out = V(Math.cos(a), 0, Math.sin(a)), side = V(-Math.sin(a), 0, Math.cos(a)), m = near ? 4 : 3, wide = L * .155 * (near ? 1 : 1.25); let p = top.clone().add(V(0, r.range(-.15, .2), 0)), an = up, pts = [p.clone()];
    for (let j = 1; j <= m; j++) { an -= (.52 + .35 * age) * 3.4 / m * (j / m) + .06; p = p.clone().addScaledVector(out, Math.cos(an) * L / m).add(V(0, Math.sin(an) * L / m, 0)); pts.push(p); }
    for (const s of [-1, 1]) for (let j = 0; j < m; j++) { const t0 = j / m, t1 = (j + 1) / m, d = side.clone().multiplyScalar(s * wide).add(V(0, wide * (.55 - .9 * age), 0)); b.strip(CELL.frond, pts[j], pts[j + 1], d, t0, t1, V(out.x * .35, .85, out.z * .35).normalize(), (.98 - .42 * age) * r.range(.9, 1.1), sw(h) + t1 * .12); } }
  // the skirt: last year's leaves, dry, folded down against the stem
  for (let i = 0, q = near ? 22 : 7; i < q; i++) { const a = i * 2.39996 + r.range(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-Math.sin(a), 0, Math.cos(a)), L = r.range(1.3, 2.5), wd = L * (near ? .17 : .30), p0 = top.clone().add(V(0, -.15 - .5 * i / q, 0)).addScaledVector(out, .2), p1 = p0.clone().addScaledVector(out, .55 + .2 * r()).add(V(0, -L * .35, 0)), p2 = p1.clone().addScaledVector(out, -.18).add(V(0, -L * .6, 0));
    for (const s of [-1, 1]) { const d = side.clone().multiplyScalar(s * wd).addScaledVector(out, -.12); b.strip(CELL.amber, p0, p1, d, 0, .5, V(out.x * .7, .5, out.z * .7).normalize(), .75, sw(h)); b.strip(CELL.amber, p1, p2, d, .5, 1, V(out.x * .9, .2, out.z * .9).normalize(), .62, sw(h) + .04); } }
  return b.build();
}
/** Shoots from one root, longer in the middle; dark short ones inside give it depth. */
function bush(seed, cells, n, h, w) { const r = rng(seed, 3), b = mesh(); for (let i = 0; i < n; i++) {
  const inner = i < n * .3, a = i * 2.4 + r.range(-.3, .3), out = inner ? .25 : r.range(.35, 1), L = h * (inner ? .62 : r.range(.72, 1.12) * (1.05 - .28 * out)), d = V(Math.cos(a) * out * w / h, 1 - .35 * out, Math.sin(a) * out * w / h).normalize(), p = V(Math.cos(a) * w * .22 * r(), -.05, Math.sin(a) * w * .22 * r()), side = V(-Math.sin(a) + r.range(-.5, .5), 0, Math.cos(a) + r.range(-.5, .5)).normalize();
  b.card(cells[r.int(0, cells.length - 1)], p, side.multiplyScalar(L * .5), d.clone().multiplyScalar(L), q => V(q.x * 1.1, .55 + q.y, q.z * 1.1).normalize(), inner ? r.range(.38, .52) : r.range(.72, 1.1), .05 * h); } return b.build(); }
function tuft(seed, w, h, n, cell = CELL.grass) { const r = rng(seed, 9), b = mesh(); for (let i = 0; i < n; i++) { const a = i * 1.1 + r(); b.card(cell, V(r.range(-.1, .1), -.04, r.range(-.1, .1)), V(Math.cos(a) * w, 0, Math.sin(a) * w), V(r.range(-.14, .14), h * r.range(.8, 1.1), r.range(-.14, .14)), () => V(0, 1, 0), r.range(.55, .85), h * .1); } return b.build(); }
/**
 * Hanging growth, 3 m wide, rooted at y = 0 and facing +z: bare stems bow out from the edge and
 * drop to very different lengths, with leaf clusters strung unevenly along them.
 */
function trail(seed, len, o, lod) {
  const r = rng(seed, 13), b = mesh(), { cells, stems = 9, depth = .7, gap = .2, size = .46 } = o, N = lod ? Math.ceil(stems * .55) : stems, step = size * (lod ? 1.15 : .62), sz = lod ? size * 1.75 : size, ph = r() * 9;
  for (let i = 0; i < N; i++) {
    const x0 = ((i + r.range(.15, .85)) / N - .5) * 3, env = .28 + .72 * Math.pow(.5 + .5 * Math.sin(x0 * 2.1 + ph), 1.4), L = len * env * r.range(.6, 1), bow = depth * r.range(.35, 1), cell = cells[r.int(0, cells.length - 1)], skip = r() * 9, lean = r.range(-.25, .25);
    const at = d => { const t = d / Math.max(L, .1); return V(x0 + lean * d * .4 + .09 * Math.sin(d * 1.9 + ph + i), .12 - d + .25 * Math.exp(-d * 3), .05 + bow * (1 - Math.exp(-d * 2.2)) * (1 - .45 * t)); };
    if (!lod) for (let d = 0; d < L - .2; d += .7) { const p = at(d), q = at(Math.min(L, d + .7)); b.card(CELL.bark, p, V(.011, 0, 0), q.sub(p), () => V(0, .3, 1).normalize(), .55, .02 * d); }
    for (let d = 0; d < L; d += step * r.range(.7, 1.35)) {
      const t = d / L; if (Math.sin(d * 2.3 + skip) * Math.sin(d * .9 + skip * 2) > 1 - gap * 2.2 || r() < gap * .5 + t * .25) continue;
      const p = at(d).add(V(r.range(-.24, .24), 0, r.range(-.16, .16))), s = sz * r.range(.7, 1.25) * (1.12 - .5 * t), a = r.range(-.9, .9), tilt = r.range(-.35, .55), deep = r.chance(.3);
      if (deep) p.z -= .22; const u = V(Math.cos(a), r.range(-.3, .3), Math.sin(a)).multiplyScalar(s * .62), v = V(r.range(-.3, .3), 1, -tilt).normalize().multiplyScalar(s * 1.2);
      b.card(cell, p.addScaledVector(v, -.55), u, v, () => V(Math.sin(a) * -.5, .45, .85).normalize(), (deep ? .42 : r.range(.72, 1.12)) * (1 - .15 * t), .03 + .05 * d / 4); }
  }
  // the matted growth where it spills over the edge
  for (let i = 0, n = lod ? 5 : 12; i < n; i++) { const x = ((i + r()) / n - .5) * 3, s = sz * r.range(.8, 1.3); b.card(cells[r.int(0, cells.length - 1)], V(x, -.25 - r() * .2, r.range(-.1, .35)), V(s * .6, r.range(-.12, .12), r.range(-.2, .2)), V(r.range(-.2, .2), s * .95, r.range(0, .35)), () => V(0, .8, .6).normalize(), r.range(.55, 1), .02); }
  return b.build();
}

const cache = new Map();
const KIND = {
  birch: l => tree(5, { h: 11, rad: 2.3, c0: .26, cell: CELL.airy, size: .74, n: 24, m: 17, trunk: .11, up: .7, lobe: .34 }, l),
  ash: l => tree(8, { h: 10.5, rad: 3.7, c0: .28, cell: CELL.airy, size: .80, n: 22, m: 27, trunk: .2, up: .55, lobe: .38 }, l),
  lime: l => tree(12, { h: 9, rad: 3.0, c0: .32, cell: CELL.broad, size: .78, n: 18, m: 28, trunk: .17, up: .5, lobe: .42 }, l),
  olive: l => tree(41, { h: 7, rad: 3.1, c0: .34, cell: CELL.olive, size: .58, n: 19, m: 32, trunk: .3, up: .6, stems: 3, lobe: .36, dense: .78 }, l),
  tall: l => tree(17, { h: 16, rad: 3.6, c0: .22, cell: CELL.airy, size: .92, n: 34, m: 22, trunk: .24, up: .6, lobe: .34 }, l),
  pine: l => tree(23, { h: 14.5, rad: 4.1, c0: .60, cell: CELL.needle, size: .95, n: 19, m: 34, trunk: .3, up: .22, top: .55, lobe: .38, flat: .42 }, l),
  forest: l => tree(29, { h: 14, rad: 5, c0: .3, cell: CELL.broad, size: 1.5, n: 18, m: 18, trunk: .28, lobe: .40 }, l),
  sapling: l => tree(31, { h: 4.4, rad: 1.5, c0: .3, cell: CELL.airy, size: .6, n: 10, m: 12, trunk: .05, up: .7, lobe: .42 }, l),
  shrub: () => bush(6, [CELL.herb, CELL.olive, CELL.olive], 9, 1.5, 1.6),
  palm: l => palm(51, 9.6, l),
  acacia: l => tree(47, { h: 7.4, rad: 4.6, c0: .70, cell: CELL.feather, size: .54, n: 24, m: 34, trunk: .20, up: .42, stems: 2, top: .35, lobe: .30, flat: .38, dense: .78 }, l),
  red: l => bush(5, [CELL.red, CELL.red, CELL.herb], l ? 5 : 12, .75, .7), agave: l => bush(9, [CELL.agave], l ? 3 : 8, .8, .95),
  herb: l => bush(1, [CELL.herb], l ? 5 : 15, .95, .8), white: l => bush(2, [CELL.white, CELL.white, CELL.herb], l ? 5 : 15, .95, .85), low: l => bush(3, [CELL.airy, CELL.herb], l ? 5 : 13, .7, .9), heath: l => bush(7, [CELL.olive], l ? 4 : 12, .55, .75),
  sedge: l => tuft(14, .24, .30, l ? 2 : 3), bloom: l => tuft(8, .3, .62, l ? 2 : 5, CELL.bloom), grass: l => tuft(4, .42, .62, l ? 2 : 4), reed: l => tuft(6, .5, 1.3, l ? 2 : 5),
  ivy4: l => trail(1, 3.6, { cells: [CELL.ivy, CELL.ivy, CELL.ivy, CELL.herb], stems: 8, depth: .75, size: .52 }, l), ivy9: l => trail(2, 9, { cells: [CELL.ivy, CELL.ivy, CELL.airy], stems: 7, depth: 1, size: .58 }, l),
  amber: l => trail(3, 6, { cells: [CELL.amber, CELL.amber, CELL.ivy], stems: 8, depth: .6, gap: .3 }, l), magenta: l => trail(4, 4.5, { cells: [CELL.magenta, CELL.magenta, CELL.ivy], stems: 9, depth: .85, gap: .25 }, l),
};
const SHADOW = new Set(['birch', 'ash', 'lime', 'olive', 'tall', 'pine', 'forest', 'sapling', 'palm', 'acacia', 'red', 'herb', 'ivy4', 'ivy9', 'amber', 'magenta']);
const SMALL = new Set(['grass', 'sedge', 'reed', 'herb', 'low', 'white', 'bloom', 'heath', 'red', 'agave']);
export const kinds = Object.keys(KIND);
/** kind may end in '~': a lighter version for planting that is only seen from other levels. */
export function proto(kind, lod) { const m = kind.endsWith('~'), k = kind + (lod ? 1 : 0); let g = cache.get(k); if (!g) { cache.set(k, g = KIND[m ? kind.slice(0, -1) : kind](lod ? 1 : m ? .5 : 0)); if (m || lod) g.userData.light = true; if (!lod) g.userData.far = proto(m ? kind.slice(0, -1) : kind, 1); } return g; }
let DENSE = 1;                                             // cards per crown: fewer and larger below 'high'
export const warm = (dense = 1) => { DENSE = dense; leafMaterial(); for (const k of kinds) { proto(k, 0); proto(k, 1); } for (const k of ['forest', 'ash', 'birch', 'lime', 'pine', 'olive', 'ivy4', 'ivy9', 'magenta', 'sapling']) proto(k + '~', 0); };

/** Collects instances and turns them into Part meshes. */
export class Plants {
  constructor() { this.m = new Map(); }
  add(kind, x, y, z, s = 1, yaw = 0, sy = s) { let a = this.m.get(kind); if (!a) this.m.set(kind, a = []); const c = Math.cos(yaw), n = Math.sin(yaw); a.push(c * s, 0, -n * s, 0, 0, sy, 0, 0, n * s, 0, c * s, 0, x, y, z, 1); }
  /** All of them as one mesh, or null. Light and dense models of a plant sit in one index: see hero-park-fold.js. */
  geometry(lod) {
    const items = []; for (const [k, a] of this.m) { const name = k.replace('~', ''); if (lod > 1 && SMALL.has(name)) continue; const near = proto(k, lod);
      items.push({ near, far: near.userData.far, matrices: a, cast: lod > 1 || !SHADOW.has(name) || k.endsWith('~') && /^(ivy|mag)/.test(k) ? 0 : k.endsWith('~') || SMALL.has(name) || /^(ivy|mag)/.test(k) ? 1 : 2 }); }
    return items.length ? fold(items, [['uv', 2, 'unorm16'], ['aW', 3, 'f32']]) : null; }
}
