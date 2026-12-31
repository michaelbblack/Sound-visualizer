// Planting for the garden district: a neutral leaf atlas tinted per plant, so one
// material gives dark evergreens, lime shrubs, red maples, amber and ivy.
import * as THREE from 'three';
import { U, patch } from '../core/shared.js';
import { BOUNCE } from './hero-garden-kit.js';
import { rng } from '../core/rng.js';

const CELL = { broad: 0, round: 1, ivy: 2, vine: 3, maple: 4, grass: 5, fern: 6, bark: 7, fine: 8, crown: 9 };
const COLS = 4, ROWS = 3;
const image = async p => { const i = new Image(); i.src = new URL('../../assets/' + p, import.meta.url).href; await i.decode(); return i; };

async function atlas(size) {
  const [shrub, vine, frond] = await Promise.all(['foliage/shrub_card_rgba.webp', 'foliage/hanging_vine_rgba.webp', 'foliage/palm_frond_rgba.webp'].map(image));
  const C = size / COLS, cv = document.createElement('canvas'); cv.width = size; cv.height = C * ROWS; const g = cv.getContext('2d'), r = rng(31, 7);
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % COLS) * C, Math.floor(i / COLS) * C, C, C); g.clip(); g.translate((i % COLS) * C, Math.floor(i / COLS) * C); g.scale(C / 512, C / 512); f(); g.restore(); };
  const leaf = (x, y, L, W, a, k) => { g.save(); g.translate(x, y); g.rotate(a);
    const t = 255 * k; g.fillStyle = `rgb(${t * .92},${t},${t * .74})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(W, -L * .25, W * .8, -L * .75, 0, -L); g.bezierCurveTo(-W * .8, -L * .75, -W, -L * .25, 0, 0); g.fill();
    g.fillStyle = `rgba(255,255,220,${.10 * k})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(W, -L * .25, W * .8, -L * .75, 0, -L); g.fill();
    g.strokeStyle = `rgba(${t * .7},${t * .8},${t * .5},.7)`; g.lineWidth = Math.max(1, L * .03); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L * .95); g.stroke(); g.restore(); };
  const maple = (x, y, L, a, k) => { for (const [b, s] of [[0, 1], [.75, .82], [-.75, .82], [1.5, .55], [-1.5, .55]]) leaf(x, y, L * s, L * .16, a + b, k); };
  const tone = (f, y) => Math.min(1, (.26 + .52 * f + (.22 - .2 * y / 512)) * r.range(.75, 1.2));
  const spray = (n, fn, R = 236) => { g.strokeStyle = '#4a4034'; for (let i = 0; i < 8; i++) { const a = r() * 6.28; g.lineWidth = r.range(2, 5); g.beginPath(); g.moveTo(256, 256); g.quadraticCurveTo(256 + Math.cos(a) * 80, 256 + Math.sin(a) * 90, 256 + Math.cos(a) * 190, 256 + Math.sin(a) * 180); g.stroke(); }
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.pow(r(), .72) * R, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d; fn(x, y, tone(i / n, y), a, i); } };
  cell(CELL.broad, () => spray(270, (x, y, k, a) => leaf(x, y, r.range(28, 48), r.range(9, 14), a + 1.57 + r.range(-1.1, 1.1), k), 215));
  cell(CELL.fine, () => spray(560, (x, y, k, a) => leaf(x, y, r.range(17, 30), r.range(5, 8.5), a + 1.57 + r.range(-1.3, 1.3), k), 228));
  cell(CELL.maple, () => spray(215, (x, y, k, a) => maple(x, y, r.range(22, 36), a + 1.57 + r.range(-1, 1), k), 220));
  cell(CELL.round, () => { spray(230, (x, y, k, a) => leaf(x, y, r.range(24, 40), r.range(11, 16), r() * 6.28, k), 225); for (let i = 0; i < 5; i++) { const a = i * .7, s = r.range(110, 150); g.save(); g.translate(256 + Math.cos(a) * 110, 256 + Math.sin(a) * 110); g.rotate(r() * 6.28); g.filter = 'grayscale(.75) brightness(1.15)'; g.drawImage(shrub, -s / 2, -s / 2, s, s); g.restore(); } });
  cell(CELL.ivy, () => { for (let i = 0; i < 430; i++) { const a = r() * 6.283, d = Math.pow(r(), .74) * 236; const x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d; maple(x, y, r.range(20, 36), Math.PI + r.range(-.8, .8), tone(i / 640, y)); } });
  cell(CELL.vine, () => { g.filter = 'grayscale(.8) brightness(1.1)'; g.drawImage(vine, 0, 0, 300, 512); g.drawImage(vine, 214, -70, 300, 512); g.filter = 'none'; });
  cell(CELL.grass, () => { for (let i = 0; i < 190; i++) { const x = 256 + r.range(-120, 120), t = x + r.range(-200, 200), h = r.range(200, 480), k = r.range(.4, 1) * 255; g.strokeStyle = `rgb(${k * .95},${k},${k * .68})`; for (let s = 0; s < 3; s++) { g.lineWidth = 8 * (1 - s * .33); g.beginPath(); g.moveTo(x, 512); g.quadraticCurveTo(x + (t - x) * .25, 512 - h * .8, x + (t - x) * (1 - s * .14), 512 - h * (1 - s * .08)); g.stroke(); } } });
  cell(CELL.fern, () => { g.filter = 'grayscale(.7) brightness(1.5)'; for (let i = 0; i < 9; i++) { g.save(); g.translate(256, 470); g.rotate(-Math.PI / 2 + (i - 4) * .36); const s = r.range(.75, 1); g.drawImage(frond, 0, -52 * s, 440 * s, 104 * s); g.restore(); } g.filter = 'none'; });
  cell(CELL.bark, () => { g.fillStyle = '#5a4c3e'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 1100; i++) { const k = r.range(.4, 1.5); g.fillStyle = `rgb(${92 * k},${78 * k},${62 * k})`; g.fillRect(r() * 512, r() * 512, r.range(3, 10), r.range(20, 100)); } });
  cell(CELL.crown, () => { for (let i = 0; i < 900; i++) { const a = r() * 6.283, l = r.int(0, 8), cx = 256 + Math.cos(l * .7) * (l ? 120 : 0), cy = 256 + Math.sin(l * .7) * (l ? 110 : 0), d = Math.sqrt(r()) * 105, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; leaf(x, y, r.range(16, 28), r.range(6, 9), r() * 6.28, Math.min(1, tone(i / 900, y) * (1.25 - (y - cy + 105) / 260))); } });
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
class Cards {
  constructor() { this.P = []; this.N = []; this.T = []; this.C = []; this.W = []; this.I = []; }
  vert(p, n, u, v, k, w, f) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.T.push(u, v); this.C.push(k, k, k); this.W.push(w, f); return this.P.length / 3 - 1; }
  uv(c, u, v) { return [((c % COLS) + .01 + u * .98) / COLS, (Math.floor(c / COLS) + .01 + v * .98) / ROWS]; }
  card(c, p, a, b, nf, k, w = .1, f = 1, bend = 0) {
    const i = []; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = p.clone().addScaledVector(a, s).addScaledVector(b, t); if (bend) q.y -= bend * (s * s) * .5; const n = nf.isVector3 ? nf : nf(q), [U1, V1] = this.uv(c, (s + 1) / 2, (1 - t) / 2); i.push(this.vert(q, n, U1, V1, k, w, f)); }
    this.I.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  limb(p0, p1, r0, r1, n, w0 = 0, w1 = 0) {
    const d = p1.clone().sub(p0).normalize(), a = V(1, 0, .1).cross(d).normalize(), b = d.clone().cross(a), L = p1.distanceTo(p0);
    const ring = (p, R, v, w) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * 6.2832, m = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); const [U1, V1] = this.uv(CELL.bark, i / n, v); return this.vert(p.clone().addScaledVector(m, R), m, U1, V1, 1, w, 0); });
    const A = ring(p0, r0, 0, w0), B = ring(p1, r1, Math.min(1, L / 4), w1); for (let i = 0; i < n; i++) this.I.push(A[i], A[i + 1], B[i + 1], A[i], B[i + 1], B[i]);
  }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['uv', this.T, 2], ['color', this.C, 3], ['aWind', this.W, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.I); g.computeBoundingSphere(); g.userData.shared = true; return g; }
}
/** Tree built of leaf clouds on real branches. H total height, R crown radius. */
function tree(seed, cell, { H, R, base, clouds, cards, size, trunk, flat = .8 }, lod) {
  const r = rng(seed, 88), b = new Cards(), top = H, cy = (base + H) / 2, ry = (H - base) / 2, sw = y => .4 * (Math.max(0, y) / H) ** 2;
  const fork = V(r.range(-.3, .3), base * .8, r.range(-.3, .3)); b.limb(V(0, -.4, 0), fork, trunk * 1.35, trunk * .85, lod ? 4 : 7, 0, sw(fork.y));
  const n = lod ? Math.ceil(clouds * (lod > 1 ? .5 : .75)) : clouds, per = lod ? Math.ceil(cards * (lod > 1 ? .12 : .36)) : cards, sz = lod ? size * (lod > 1 ? 2.7 : 1.6) : size;
  for (let i = 0; i < n; i++) {
    const f = (i + .5) / n, a = i * 2.39996 + r.range(-.3, .3), u = 1 - 2 * f, h = Math.sqrt(1 - u * u), q = r.range(.62, .82), c = V(Math.cos(a) * h * R * q, cy + u * ry * q, Math.sin(a) * h * R * q), cr = R * r.range(.34, .5);
    if (!lod || i % 2 === 0) { const mid = fork.clone().lerp(c, .5).add(V(0, r.range(-.1, .25), 0)); b.limb(fork, mid, trunk * .55, trunk * .3, lod ? 3 : 5, sw(fork.y), sw(mid.y)); b.limb(mid, c, trunk * .3, trunk * .08, 3, sw(mid.y), sw(c.y)); }
    for (let j = 0; j < per; j++) {
      const t = r() * 6.283, w = r.range(-.75, 1), s = Math.sqrt(1 - w * w), d = V(Math.cos(t) * s, w * flat, Math.sin(t) * s), k0 = r.range(.55, 1), p = c.clone().addScaledVector(d, cr * k0);
      const out = p.clone().sub(V(0, cy - ry * .3, 0)).divide(V(R, ry, R)), nn = d.clone().multiplyScalar(.7).add(V(r.range(-.4, .4), .55, r.range(-.4, .4))).normalize();
      const x = V(r.range(-1, 1), r.range(-.3, .3), r.range(-1, 1)).cross(nn).normalize(), y = nn.clone().cross(x), hs = sz * r.range(.7, 1.15) * .5;
      const k = (.16 + .46 * (w * .5 + .5) + .50 * Math.min(1, out.length()) ** 2) * r.range(.75, 1.15), no = d.clone().multiplyScalar(.6).add(out.clone().multiplyScalar(.45)).add(nn.clone().multiplyScalar(.6)).normalize();
      b.card(cell, p, x.multiplyScalar(hs), y.multiplyScalar(hs), no, k, sw(p.y), 1);
    }
  }
  return b.geo();
}
function shrub(seed, cell, n, size, tall = 1) {
  const r = rng(seed, 5), b = new Cards();
  for (let i = 0; i < n; i++) { const a = r() * 6.283, w = r.range(-.15, 1), s = Math.sqrt(1 - w * w), q = r.range(.55, .95), d = V(Math.cos(a) * s, w, Math.sin(a) * s), p = V(d.x * .62 * q, (.36 + d.y * .5 * q) * tall, d.z * .62 * q);
    const nn = d.clone().add(V(r.range(-.4, .4), .4, r.range(-.4, .4))).normalize(), x = V(r.range(-1, 1), 0, r.range(-1, 1)).cross(nn).normalize(), y = nn.clone().cross(x), h = size * r.range(.7, 1.2) * .5;
    b.card(cell, p, x.multiplyScalar(h), y.multiplyScalar(h), d.clone().multiplyScalar(.7).add(nn.clone().multiplyScalar(.6)).normalize(), (.16 + .85 * (p.y / tall)) * (.5 + .55 * q) * r.range(.75, 1.15), .05 * p.y, 1); }
  return b.geo();
}
/** patch of climbing leaves about 2.4 m square, in the plane z = 0 facing +z */
function ivy(seed, n, size) {
  const r = rng(seed, 15), b = new Cards();
  for (let i = 0; i < n; i++) { const z = r.range(.05, .42), k = (.22 + z * 1.9) * r.range(.75, 1.2), nn = V(r.range(-.55, .55), r.range(-.05, .75), 1).normalize(), x = V(1, r.range(-.6, .6), 0).cross(nn).cross(nn).normalize(), y = nn.clone().cross(x), h = size * r.range(.65, 1.2) * .5; if (y.y < 0) y.negate();
    b.card(i % 4 ? CELL.ivy : CELL.round, V(r.range(-1.15, 1.15), r.range(-1.15, 1.15), z), x.multiplyScalar(h), y.multiplyScalar(h), nn, k, .03, 1); }
  return b.geo();
}
function drape(seed, n, len) {
  const r = rng(seed, 25), b = new Cards();
  for (let i = 0; i < n; i++) { const x = (i + .5) / n * 2.9 - 1.45 + r.range(-.2, .2), L = len * r.range(.3, 1), m = Math.max(2, Math.round(L / .7)), z0 = r.range(.05, .3);
    for (let j = 0; j < m; j++) { const t = (j + .5) / m, h = r.range(.24, .40) * (1.15 - .75 * t), k = (.55 + .5 * z0 + .25 * r()) * (1 - .25 * t), nn = V(r.range(-.6, .6), r.range(0, .7), 1).normalize(), q = V(1, r.range(-.8, .8), 0), u = nn.clone().cross(q).normalize(), a = u.clone().cross(nn);
      b.card(j % 3 ? CELL.ivy : CELL.round, V(x + r.range(-.14, .14), .1 - t * L, z0 + r.range(-.05, .12)), a.multiplyScalar(h), u.multiplyScalar(h * 1.35), nn, k, .10 * t, 1); } }
  for (let i = 0; i < n * 2; i++) { const h = r.range(.26, .42); b.card(i % 2 ? CELL.ivy : CELL.round, V(r.range(-1.45, 1.45), r.range(-.5, .3), r.range(.1, .42)), V(h, r.range(-.2, .2), 0), V(0, h * .9, -.12), V(r.range(-.4, .4), .6, .8).normalize(), r.range(.6, 1.05), .04, 1); }
  return b.geo();
}
function tuft(cell, w, h, n = 3) { const b = new Cards(); for (let i = 0; i < n; i++) { const a = i * 3.14 / n + .3; b.card(cell, V(0, h / 2 - .05, 0), V(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), V(Math.sin(a * 2.3) * .12, h / 2, Math.cos(a) * .12), V(0, 1, 0), .95, h * .1, .5); } return b.geo(); }
function crown() { const b = new Cards(); const nf = q => V(q.x, q.y + .5, q.z).normalize(); for (let i = 0; i < 3; i++) { const a = i * 1.05; b.card(CELL.crown, V(0, 0, 0), V(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15), V(0, 1.15, 0), nf, .9, .05, .3); } b.card(CELL.crown, V(0, .15, 0), V(1, 0, 0), V(0, .1, -1), nf, 1, .05, .3); return b.geo(); }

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
  const map = await atlas(ctx.q.density > .8 ? 2048 : 1024);
  const mat = patch(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, vertexColors: true, roughness: .62, alphaTest: .5, alphaToCoverage: ctx.q.msaa > 0 }), 'hg-leaf', {
    vPars: VP, vertex: SWAY, uniforms: { uAtlas: { value: map.image.width } }, fPars: 'varying float vLf; uniform float uAtlas;' + BOUNCE,
    color: ALPHA + `float a=t.a*(1.+mip*.10); vec3 c=pow(max(t.rgb/max(t.a,.02),0.),vec3(2.2)); diffuseColor.rgb=c*vColor; diffuseColor.a=clamp((a-.45)/max(fwidth(a),.02)+.5,0.,1.); }`,
    normal: 'normal=mix(normal,normalize(vNormal),vLf);',
    final: /* glsl */`{ vec3 v=normalize(vWP-cameraPosition); gl_FragColor.rgb-=(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*(1.-hgOcc(vWP,vec3(0.,1.,0.))); float back=pow(max(dot(v,uSunDir),0.),2.); vec3 nw=inverseTransformDirection(normal,viewMatrix);
      float thin=back*.55+max(-dot(nw,uSunDir),0.)*.30+.10; vec3 lf=diffuseColor.rgb; lf=pow(max(lf,vec3(0.)),vec3(.88))*vec3(1.05,1.08,.78);
      gl_FragColor.rgb=mix(vec3(dot(gl_FragColor.rgb,vec3(.3,.6,.1))),gl_FragColor.rgb,.84); gl_FragColor.rgb+=vLf*lf*(1.15*hgBounce(vWP,nw)+hgHelio(vWP,nw,.45)*.40); gl_FragColor.rgb+=vLf*lf*(directLight.color*thin*RECIPROCAL_PI+(uSkyAmb*.05*hgVis(vWP)+lnArt(vWP)*vec3(.04,.034,.02))); }`,
  });
  mat.map.premultiplyAlpha = true;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .25, side: THREE.DoubleSide });
  depth.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY); };
  depth.customProgramCacheKey = () => 'ln:hg-leaf-depth';

  const big = { H: 13, R: 5.2, base: 4.2, clouds: 18, cards: 46, size: 1.05, trunk: .3 }, small = { H: 6.2, R: 2.7, base: 1.7, clouds: 11, cards: 22, size: .82, trunk: .11 }, forest = { H: 14, R: 5, base: 5.5, clouds: 15, cards: 17, size: 1.55, trunk: .28 };
  const MAKE = {
    oak: l => tree(1, CELL.broad, big, l), oak2: l => tree(2, CELL.fine, { ...big, clouds: 20 }, l), maple: l => tree(3, CELL.maple, { ...small, clouds: 14, flat: .55 }, l), small: l => tree(4, CELL.fine, small, l), small2: l => tree(5, CELL.broad, small, l),
    wood: l => tree(6, CELL.broad, forest, l), wood2: l => tree(7, CELL.fine, { ...forest, R: 5.6, H: 12.5 }, l),
    bush: l => shrub(1, CELL.fine, [100, 14, 4][l], [.44, 1, 1.35][l]), bush2: l => shrub(2, CELL.broad, [90, 12, 4][l], [.46, 1, 1.35][l]), feather: l => shrub(3, CELL.fine, [80, 10, 4][l], [.42, .9, 1.35][l], 1.5), bushL: l => shrub(5, CELL.fine, [210, 16, 4][l], [.27, .8, 1.35][l]), bushF: l => shrub(6, CELL.fine, [190, 16, 4][l], [.28, .8, 1.35][l], 1.15), fern: () => tuft(CELL.fern, 1.7, 1.1, 4), grass: () => tuft(CELL.grass, .9, .8),
    ivy: l => ivy(1, [26, 8, 3][l], [.8, 1.45, 2.3][l]), ivyB: l => ivy(2, [26, 8, 3][l], [.8, 1.45, 2.3][l]), drape: l => l < 2 ? drape(1, [6, 3][l], 3) : ivy(3, 4, 1.6), drapeLong: l => l < 2 ? drape(2, [6, 3][l], 7) : ivy(4, 5, 2.1), crown: () => crown(),
  };
  const geos = new Map(), geo = (k, l) => { const id = k + l; let g = geos.get(id); if (!g) geos.set(id, g = MAKE[k](l)); return g; };
  return { geo, mat, depth };
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), mx = new THREE.Matrix4(), A = V(0, 0, 0), B = V(0, 0, 0), Cc = V(0, 0, 0);
/**
 * Draws the plants of the whole district round the viewer: full plants within about
 * 40 m, light ones to 130 m, and a thinned, enlarged remainder beyond. Refilled when
 * the viewer has moved a few metres, so detail is spent where someone is standing.
 */
export class Field {
  constructor(ctx, kit) { this.ctx = ctx; this.kit = kit; this.bays = new Map(); this.group = new THREE.Group(); this.group.visible = false; ctx.scene.add(this.group); this.m = new Map(); this.at = [1e9, 0, 0]; }
  set(i, planting) { this.bays.set(i, [...planting.map].map(([k, b]) => ({ k, n: b.c.length / 3, m: new Float32Array(b.m), c: new Float32Array(b.c), ox: planting.ox - 3500 }))); this.at[0] = 1e9; }
  slot(k, tier, need) {
    const id = k + tier; let o = this.m.get(id); if (o && o.cap >= need) return o; if (o) { this.group.remove(o.mesh); o.mesh.dispose(); }
    const cap = Math.ceil(need * 1.35) + 16, g = this.kit.geo(k, tier), mesh = new THREE.InstancedMesh(g, this.kit.mat, cap); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = this.kit.depth; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => {}; const tree = /oak|maple|small|wood/.test(k); mesh.castShadow = tier === 0 ? !['grass', 'fern', 'ivy', 'ivyB', 'drape', 'drapeLong'].includes(k) : tier === 1 && tree;
    this.group.add(mesh); this.m.set(id, o = { mesh, cap, n: 0 }); return o;
  }
  update(X, y, z, near = 62, mid = 190, far = 560) {
    this.group.position.x = this.ctx.rx(3500); const show = Math.abs(X - 3500) < 900 && this.bays.size > 0; this.group.visible = show; if (!show) return;
    if (Math.hypot(X - this.at[0], y - this.at[1], z - this.at[2]) < 6) return; this.at = [X, y, z];
    const px = X - 3500, kinds = new Map(), k0 = this.ctx.q.density < .6 ? .6 : 1; near *= k0; mid *= k0;
    // first count, then copy
    const visit = fn => { for (const list of this.bays.values()) for (const b of list) { const small = b.k === 'grass' || b.k === 'fern'; for (let i = 0, o = 0; i < b.n; i++, o += 16) { const dx = b.m[o + 12] + b.ox - px, dy = b.m[o + 13] - y, dz = b.m[o + 14] - z, d2 = dx * dx + dy * dy + dz * dz; const t = d2 < near * near ? 0 : d2 < mid * mid ? 1 : 2; if (small && t) { if (t > 1 || (i & 1)) continue; } if (t === 2 && (d2 > far * far || (i * 7) % 16 > 6)) continue; fn(b, i, o, t); } } };
    visit((b, i, o, t) => { const id = b.k + t; kinds.set(id, (kinds.get(id) || 0) + 1); });
    for (const o of this.m.values()) o.n = 0; const get = new Map(); for (const [id, n] of kinds) get.set(id, this.slot(id.slice(0, -1), +id.slice(-1), n));
    visit((b, i, o, t) => { const s = get.get(b.k + t), M = s.mesh.instanceMatrix.array, C = s.mesh.instanceColor.array, q = s.n * 16, c = s.n * 3, g = t === 2 ? 1.45 : 1; for (let j = 0; j < 16; j++) M[q + j] = b.m[o + j] * (j < 12 ? g : 1); M[q + 12] += b.ox; C[c] = b.c[i * 3]; C[c + 1] = b.c[i * 3 + 1]; C[c + 2] = b.c[i * 3 + 2]; s.n++; });
    for (const o of this.m.values()) { o.mesh.count = o.n; o.mesh.visible = o.n > 0; o.mesh.instanceMatrix.needsUpdate = true; o.mesh.instanceColor.needsUpdate = true; }
  }
  tris() { let n = 0; for (const o of this.m.values()) n += o.n * o.mesh.geometry.index.count / 3; return n; }
}
/** Collects instances for one bay. x is absolute; ox is taken off. */
export class Planting {
  constructor(kit, ox, lod) { this.kit = kit; this.ox = ox; this.lod = lod; this.map = new Map(); }
  slot(k) { let b = this.map.get(k); if (!b) this.map.set(k, b = { m: [], c: [] }); return b; }
  put(k, x, y, z, yaw, sx, sy, sz, col) { const b = this.slot(k); m4.compose(p3.set(x - this.ox, y, z), q.setFromEuler(e.set(0, yaw, 0)), s3.set(sx, sy, sz)); b.m.push(...m4.elements); b.c.push(...col); }
  /** instance whose +z faces along n and whose y is as upright as it can be */
  face(k, p, n, up, s, col) { Cc.set(...n); B.set(...up).addScaledVector(Cc, -Cc.dot(B.set(...up))); if (B.lengthSq() < 1e-4) B.set(1, 0, 0); B.normalize(); A.crossVectors(B, Cc); mx.makeBasis(A, B, Cc).scale(s3.set(s, s, s)).setPosition(p[0] - this.ox, p[1], p[2]); const b = this.slot(k); b.m.push(...mx.elements); b.c.push(...col); }
  meshes() { if (this.lod < 2) return []; const out = [], l = 2; for (const [k, b] of this.map) out.push({ geometry: this.kit.geo(k, l), material: this.kit.mat, depthMaterial: this.kit.depth, matrices: new Float32Array(b.m), colors: new Float32Array(b.c), cast: this.lod < 2 && !['grass', 'fern'].includes(k) }); return out; }
}
