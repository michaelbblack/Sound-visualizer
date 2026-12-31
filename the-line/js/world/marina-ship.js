// Vessels of the Hidden Marina: a 260 m liner with three wing sails, motor yachts, sailing boats, launches and the water taxi.
import * as THREE from 'three';
import { M } from '../materials.js';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { Batch, addMeshes, ROOM_GLSL } from './marina-kit.js';

const lerp = (a, b, t) => a + (b - a) * t, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const local = { vPars: 'varying vec3 vOL, vON; varying vec2 vOU;', vertex: 'vOL=position; vON=normal; vOU=uv;' };
// Hull: ink blue below a copper line that rises towards the bow, ivory above it, two rows of round ports
const hullMat = patch(new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: .26 }), 'marina-hull', { ...local, fPars: 'varying vec3 vOL, vON; varying vec2 vOU;',
  color: `{ float w=fwidth(vOL.y)+1e-3, k=8.7+2.6*smoothstep(20.,126.,vOL.x); float ink=smoothstep(k+w,k-w,vOL.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014,.030,.052),ink); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.30,.15),smoothstep(.16+w,.16-w,abs(vOL.y-k-.2)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.045,.03),smoothstep(.7+w,.7-w,vOL.y)); diffuseColor.rgb*=.95+.05*lnNoise(vOL.xy*vec2(.3,.08)); }`,
  emissive: `{ float n=abs(vON.z); if(n>.5&&vOL.y>2.6&&vOL.y<8.&&abs(vOL.x)<98.){ vec2 cs=vec2(2.6,2.7), q=vec2(vOL.x,vOL.y-2.6), id=floor(q/cs), f=(q/cs-id-.5)*cs; float w=length(fwidth(q))+1e-3; float pr=smoothstep(.42+w,.42-w,length(f))*min(1.,.5/w); float h=lnHash(id+sign(vON.z)*7.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.04,.05),pr); totalEmissiveRadiance+=pr*step(h,.5)*vec3(1.,.72,.42)*(.12+1.9*lnArt(vWP)+1.2*uNight); } }` });
// Cabin decks: uv.x is metres round the deck, uv.y metres above its floor. Balcony doors, lit cabins, dividers.
const cabinMat = patch(new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: .45 }), 'marina-cabin', { ...local, fPars: `varying vec3 vOL, vON; varying vec2 vOU; float cbG; ${ROOM_GLSL}`,
  color: `{ cbG=0.; if(abs(vON.y)<.5&&vOU.x>-1.){ vec2 cs=vec2(3.,3.), q=vOU, id=floor(vec2(q.x/3.,vOL.y/3.)), f=vec2(fract(q.x/3.)*3.,q.y); mrW=length(fwidth(q))+1e-4; vec2 o=vec2(.32,.12), sz=vec2(2.36,2.25); vec2 g=min(f-o,sz-(f-o)); cbG=smoothstep(-mrW,mrW,min(g.x,g.y)); float mu=smoothstep(.05+mrW,.05-mrW*.0,abs(f.x-1.5)); cbG*=1.-mu*min(1.,.1/mrW); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02,.03,.035),cbG); } }`,
  rough: 'roughnessFactor=mix(roughnessFactor,.07,cbG);',
  emissive: `if(cbG>.01){ vec2 id=floor(vec2(vOU.x/3.,vOL.y/3.)); float h=lnHash(id*1.31+3.); vec3 V=normalize(vWP-cameraPosition); vec3 Nw=normalize(cross(dFdx(vWP),dFdy(vWP))); if(dot(Nw,V)>0.) Nw=-Nw; vec3 T=normalize(cross(vec3(0,1,0),Nw)); float art=max(uNight,lnArt(vWP)*.8);
    totalEmissiveRadiance+=cbG*mrRoom(clamp(vec2(fract(vOU.x/3.)*3.-.32,vOU.y-.12),vec2(0.),vec2(2.36,2.25)),vec2(2.36,2.25),4.5,vec3(dot(V,T),V.y,max(-dot(V,Nw),.05)),h)*(step(h,.32+.16*uNight)*(.16+.55*art)*(.45+.8*fract(h*37.))+.02); }` });
const shipGlass = patch(new THREE.MeshStandardMaterial({ color: 0x10181d, roughness: .06, metalness: .2 }), 'marina-shipglass', { ...local, fPars: 'varying vec3 vOL, vON; varying vec2 vOU;',
  color: 'float gw=fwidth(vOU.x)+1e-4; float gm=smoothstep(.06+gw,.05,abs(fract(vOU.x/2.4)-.5)*2.4)*min(1.,.12/gw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.6),gm);', emissive: 'totalEmissiveRadiance+=vec3(1.,.70,.38)*(1.-gm)*(.03+uNight*.85)*(.4+.6*lnNoise(vec2(vOU.x*.35,vOL.y*.7)));' });
const paint = (c, r = .4, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const white = paint(0xf4f4f1, .35), teak = paint(0xa87a4d, .7), orange = paint(0xd9572a, .45), navy = paint(0x14283f, .35), pool = new THREE.MeshStandardMaterial({ color: 0x2fb5c4, roughness: .05, emissive: 0x0a4650, emissiveIntensity: .6 }), sail = paint(0xf0ece0, .8);
// Yacht parts come from uv flags: uv.y 2 raked glass band, 3 deck light, -2 teak, 0 gloss paint (the hull takes the instance colour)
const yachtMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .24 }), 'marina-yacht', { ...local, fPars: 'varying vec3 vOL, vON; varying vec2 vOU;',
  color: `float yf=step(vOU.y,-3.5), yl=step(2.5,vOU.y), yg=step(1.5,vOU.y)*(1.-yl), yt=step(vOU.y,-1.5), yw=fwidth(vOL.x)+fwidth(vOL.y)+1e-5; float yp=1.-max(max(yl,yg),yt), ym=yg*smoothstep(.0022+yw,.0022,abs(fract(vOU.x*15.)-.5)/15.)*min(1.,.004/yw);
    float yh=yp*step(vOL.y,.13)*step(.3,abs(vON.z)); diffuseColor.rgb=mix(vec3(.74,.715,.66),diffuseColor.rgb,yh);
    // a row of dark hull windows and a waterline stripe
    float yr=yh*smoothstep(.0065+yw,.0065-yw*.3,abs(vOL.y-.056))*smoothstep(.30,.29,abs(vOL.x+.02))*step(.22,fract(vOL.x*16.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.022),max(yg-ym,yr)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.185,.10)*(1.-.55*smoothstep(.0014,.0004,abs(fract(vOL.z*95.)-.5)/95.)*smoothstep(.006,.001,yw)),yt); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.020,.035,.075),yf);
    diffuseColor.rgb*=mix(1.,.05,yp*smoothstep(.012+yw,.012,vOL.y)); diffuseColor.rgb*=1.-.25*yp*smoothstep(.004+yw,.004,abs(vOL.y-.022));`,
  rough: 'roughnessFactor=mix(mix(.36,.06,max(yg-ym,yr)),.7,yt);', emissive: `{ float art=max(uNight,lnArt(vWP)); totalEmissiveRadiance+=vec3(1.,.66,.34)*((yg-ym+yr)*(.01+.42*art*smoothstep(.45,.75,lnNoise(vWP.xz*.45+vOL.y*20.))*step(.12,fract(vOU.x*9.)))+yl*(.25+3.2*art)+yt*art*.10); }` });

/** Lofted hull. L length, B beam, D deck height, T draught, sheer, flare. Bow towards +x, water at y=0. */
function hull(L, B, D, T, { n = 40, sheer = .06, fine = .3, stern = .82, rake = .06, uvy = 0, m = 7, round = 0 } = {}) {
  const P = [], U = [], I = [], ys = i => i / (m - 1);
  for (let a = 0; a <= n; a++) { const t = round ? (a < 7 ? round * (1 - Math.cos(a / 7 * Math.PI / 2)) : round + (1 - round) * (a - 7) / (n - 7)) : a / n, corner = round && t < round ? lerp(1 - round * L / (B / 2), 1, Math.sqrt(1 - (1 - t / round) ** 2)) : 1, bow = ss(1 - fine, 1, t), aft = 1 - ss(.0, .16, t); const deck = D * (1 + sheer * 3 * Math.pow(Math.max(0, t - .62) / .38, 2));
    for (let s = -1; s <= 1; s += 2) for (let k = 0; k < m; k++) { const v = ys(k), y = lerp(-T, deck, v); const wl = Math.pow(1 - Math.pow(bow, 1.8), .9), dk = Math.pow(1 - Math.pow(bow, 3.2), .62); let hb = lerp(wl, dk, Math.pow(v, 1.5)) * lerp(1, stern, aft * (1 - v * .4)); hb *= lerp(.72, 1, Math.min(1, v * 3)) * corner; const x = (t - .5) * L + rake * L * bow * (v - .35) * 1.1; P.push(x, y, s * hb * B / 2); U.push(x, uvy); } }
  const id = (a, s, k) => a * 2 * m + (s > 0 ? m : 0) + k;
  for (let a = 0; a < n; a++) for (let k = 0; k < m - 1; k++) { I.push(id(a, 1, k), id(a + 1, 1, k), id(a + 1, 1, k + 1), id(a, 1, k), id(a + 1, 1, k + 1), id(a, 1, k + 1)); I.push(id(a, -1, k), id(a + 1, -1, k + 1), id(a + 1, -1, k), id(a, -1, k), id(a, -1, k + 1), id(a + 1, -1, k + 1)); }
  for (let k = 0; k < m - 1; k++) I.push(id(0, 1, k), id(0, 1, k + 1), id(0, -1, k + 1), id(0, 1, k), id(0, -1, k + 1), id(0, -1, k));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  // deck cap, a little below the bulwark
  const dp = [], du = [], di = []; for (let a = 0; a <= n; a++) for (const s of [-1, 1]) { const o = id(a, s, m - 1) * 3; dp.push(P[o], P[o + 1] - .02 * D - .05, P[o + 2] * .985); du.push(P[o], -2); } for (let a = 0; a < n; a++) { const o = a * 2; di.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); d.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); d.setIndex(di); d.computeVertexNormals();
  return { side: g, deck: d, sheerAt: x => D * (1 + sheer * 3 * Math.pow(Math.max(0, x / L + .5 - .62) / .38, 2)) };
}
/** Plan outline with a rounded front and softly rounded stern: [x, z] anticlockwise seen from above. */
function outline(x0, x1, hb, front = 1, back = .15, seg = 9) {
  const p = [], rf = hb * front, rb = hb * back; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI / 2; p.push([x1 - rf + rf * Math.cos(Math.PI / 2 - a) , hb * (front > .01 ? Math.sin(Math.PI / 2 - a) : 1)]); }
  for (let i = 1; i <= seg; i++) { const a = i / seg * Math.PI / 2; p.push([x1 - rf + rf * Math.cos(a), -hb * Math.sin(a)]); }
  for (let i = 0; i <= 3; i++) { const a = i / 3 * Math.PI / 2; p.push([x0 + rb - rb * Math.sin(a), -hb + rb - rb * Math.cos(a)]); } for (let i = 0; i <= 3; i++) { const a = i / 3 * Math.PI / 2; p.push([x0 + rb - rb * Math.cos(a), hb - rb + rb * Math.sin(a)]); }
  return p;
}
/** Vertical walls round an outline (uv.x runs along it) plus optional roof; lean shifts the top back. */
function prism(o, y0, y1, { roof = true, lean = 0, uvy = null, capUV = 0 } = {}) {
  const P = [], N = [], U = [], I = [], n = o.length; let run = 0;
  for (let i = 0; i < n; i++) { const [ax, az] = o[i], [bx, bz] = o[(i + 1) % n], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 1e-4) continue; let nx = -dz / L, nz = dx / L; const mx = (ax + bx) / 2, mz = (az + bz) / 2, cx = o.reduce((s, q) => s + q[0], 0) / n; if (nx * (mx - cx) + nz * mz < 0) { nx = -nx; nz = -nz; }
    const k = P.length / 3; P.push(ax, y0, az, bx, y0, bz, bx - lean, y1, bz, ax - lean, y1, az); for (let q = 0; q < 4; q++) N.push(nx, 0, nz); const v0 = uvy ?? 0, v1 = uvy ?? y1 - y0; U.push(run, v0, run + L, v0, run + L, v1, run, v1); run += L;
    const c = (dz * nx - dx * nz); c > 0 ? I.push(k, k + 2, k + 1, k, k + 3, k + 2) : I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  if (roof) { const cx = o.reduce((s, q) => s + q[0], 0) / n - lean; const k = P.length / 3; P.push(cx, y1, 0); N.push(0, 1, 0); U.push(-9, capUV); for (const [x, z] of o) { P.push(x - lean, y1, z); N.push(0, 1, 0); U.push(-9, capUV); } for (let i = 0; i < n; i++) { const a = k + 1 + i, b = k + 1 + (i + 1) % n; const [ax, az] = o[i], [bx, bz] = o[(i + 1) % n]; ((ax - cx) * bz - az * (bx - cx)) < 0 ? I.push(k, a, b) : I.push(k, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}

/** Walls lofted between two outlines with the same number of points, y0 to y1, all flagged v. */
function taper(o0, o1, y0, y1, v) {
  const P = [], U = [], I = [], n = o0.length; let run = 0;
  for (let i = 0; i < n; i++) { const a = o0[i], b = o0[(i + 1) % n], c = o1[(i + 1) % n], d = o1[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-5) continue; const k = P.length / 3; P.push(a[0], y0, a[1], b[0], y0, b[1], c[0], y1, c[1], d[0], y1, d[1]); U.push(run, v, run + L, v, run + L, v, run, v); run += L; I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  // the outlines may run either way round: make the walls face outwards
  const N = g.attributes.normal, cx = o0.reduce((s, q) => s + q[0], 0) / n; let out = 0; for (let i = 0; i < N.count; i++) out += N.getX(i) * (P[i * 3] - cx) * .1 + N.getZ(i) * P[i * 3 + 2]; if (out < 0) { for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; g.setIndex(I); g.computeVertexNormals(); }
  return g;
}
let nameTex; const nameMat = () => { if (!nameTex) { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#f0e6d4'; x.font = '500 44px Georgia, serif'; x.textAlign = 'center'; x.fillText('M A R J A N', 256, 47); nameTex = new THREE.CanvasTexture(c); nameTex.colorSpace = THREE.SRGBColorSpace; nameTex.anisotropy = 8; } return new THREE.MeshStandardMaterial({ map: nameTex, transparent: true, roughness: .4 }); };
// Wing sails: stiff ribbed cloth on a mast, letting some of the sun through
const sailMat = patch(new THREE.MeshStandardMaterial({ color: 0xf2e9d8, roughness: .7, side: THREE.DoubleSide }), 'marina-sail', { ...local, fPars: 'varying vec3 vOL, vON; varying vec2 vOU;',
  color: '{ float w=fwidth(vOU.y)+1e-4, r=abs(fract(vOU.y/4.4)-.5)*4.4; diffuseColor.rgb*=1.-.38*smoothstep(.10+w,.10-w*.5,r)*min(1.,.2/w); float v=abs(vOU.x-.34), wv=fwidth(vOU.x)+1e-4; diffuseColor.rgb*=1.-.3*smoothstep(.012+wv,.012,v); }',
  emissive: '{ vec3 Vs=normalize(vWP-cameraPosition), Ns=normalize(cross(dFdx(vWP),dFdy(vWP))); totalEmissiveRadiance+=diffuseColor.rgb*(uSunColor*lnGlassSun(vWP)*vec3(1.,.86,.64)*.055*max(-dot(Ns,uSunDir)*sign(dot(Ns,-Vs)),0.)*lnSunFar(vWP)+vec3(1.,.70,.42)*uNight*.10*smoothstep(60.,0.,vOU.y)); }' });

/**
 * The liner. A long ink-blue hull, four tiers of cabins drawn back in curves at both ends like terraces, a planted
 * court cut through the middle, and three rigid wing sails instead of a funnel. Bow at +x.
 */
export function cruiseShip() {
  const b = new Batch(), r = rng(88), H = 3, h = hull(260, 35, 12.5, 5, { n: 60, sheer: .13, fine: .30, stern: .90, rake: .075, round: .03 }); b.geo(hullMat, h.side); b.geo(teak, h.deck);
  { const nm = nameMat(); for (const s of [-1, 1]) { const q = new THREE.PlaneGeometry(20, 2.5); if (s < 0) q.rotateY(Math.PI); q.translate(-88, 7.4, s * 17.35); b.geo(nm, q); } const q = new THREE.PlaneGeometry(15, 1.9); q.rotateY(-Math.PI / 2); q.translate(-130.1, 7, 0); b.geo(nm, q); }
  b.box(navy, -130.3, -129, 2, 4.8, -7, 7); b.box(M.lamp, -130.35, -130.3, 4.6, 4.7, -6.6, 6.6);
  // promenade deck: a glazed gallery behind tenders
  b.geo(shipGlass, prism(outline(-112, 84, 13.6, .9, .7), 12.2, 16.4)); b.geo(white, prism(outline(-116, 88, 17.2, 1, .7), 16.2, 16.7));
  for (const s of [-1, 1]) { for (let x = -84; x <= 64; x += 18.5) { const c = new THREE.CapsuleGeometry(1.6, 8, 5, 10); c.rotateZ(Math.PI / 2); c.scale(1, .8, 1); c.translate(x, 13.9, s * 16.1); b.geo(white, c); b.box(coral, x - 4, x + 4, 14.35, 14.5, s * 14.6, s * 17.55); for (const q of [-4.4, 4.4]) b.box(white, x + q - .15, x + q + .15, 12.4, 16.4, s * 15, s * 15.4); } b.box(white, -112, 80, 13.2, 13.28, s * 17.1, s * 17.2); }
  // cabins: four tiers of two decks, each tier shorter than the one below, split by the garden court
  let y = 16.7; const cut = [-9, 13];
  for (let d = 0; d < 9; d++) {
    const tier = d >> 1, x0 = -108 + tier * 9 + (d & 1) * 2.2 + tier * tier * .8, x1 = 82 - tier * 10 - (d & 1) * 2.4 - tier * tier * 1.3, hb = 15.7 - tier * .35;
    const parts = d < 2 ? [[x0, x1, 1, .8]] : [[x0, cut[0] - d * .5, .35, .85], [cut[1] + d * .5, x1, 1, .35]];
    for (const [a, c, f, k] of parts) { b.geo(cabinMat, prism(outline(a, c, hb - 1.7, f, k), y, y + H, { roof: false })); b.geo(white, prism(outline(a - 1.5, c + 1.5, hb + .3, f, k), y + H - .22, y + H + .05)); if (d === 0) b.geo(white, prism(outline(a - 1.5, c + 1.5, hb + .3, f, k), y - .1, y + .05));
      for (const s of [-1, 1]) { const xa = a + hb * k * .8 + 1, xb = c - hb * f * .9 - 1; b.box(M.glassRail, xa, xb, y + .05, y + 1.02, s * (hb + .18), s * (hb + .22)); b.box(M.timber, xa, xb, y + 1.02, y + 1.09, s * (hb + .1), s * (hb + .3)); for (let x = Math.ceil(xa / 6) * 6; x < xb; x += 6) b.box(white, x - .05, x + .05, y, y + H - .2, s * (hb - 1.7), s * (hb + .1)); } }
    // planting along the lips of the after terraces
    if (d & 1) for (const s of [-1, 1]) b.box(M.lawn, x0 - 1, x0 + 1.6, y + H, y + H + .9, s * 2.5, s * 9);
    y += H;
  }
  // garden court: water, trees and a glass bridge at each deck
  b.box(M.lawn, -8.4, 12.4, 22.7, 22.95, -13.6, 13.6); b.geo(pool, prism(outline(-5, 9, 3.4, .9, .9), 22.95, 23.1)); for (let i = 0; i < 16; i++) { const g = new THREE.IcosahedronGeometry(r.range(1.4, 2.5), 1); g.scale(1, .85, 1); g.translate(r.range(-7, 11), r.range(25.4, 28), r.pick([-1, 1]) * r.range(5.4, 11.6)); b.geo(leafy, g); } for (const yy of [28.7, 34.7, 40.7]) { b.box(white, -12, 16, yy - .3, yy, -1.6, 1.6); for (const s of [-1, 1]) b.box(M.glassRail, -12, 16, yy, yy + 1.1, s * 1.55, s * 1.6); }
  // bridge: a dark visor right across the ship with rounded wings
  { const by = 16.7 + 5 * H; b.geo(shipGlass, prism(outline(46, 67.4, 15.4, .75), by + .7, by + 2.7, { lean: -.8 })); b.geo(white, prism(outline(45, 69.4, 16, .75), by + 2.7, by + 3.2)); b.box(white, 47, 55, by - .1, by + .7, -20, 20); b.box(shipGlass, 47.2, 55.2, by + .7, by + 2.6, -20.1, 20.1); b.box(white, 46.8, 55.6, by + 2.6, by + 3.1, -20.4, 20.4); }
  // top deck: pool court aft, solar roof forward, parasols, loungers
  const ly = y; b.geo(teak, prism(outline(-62, -14, 13.8, .4, .8), ly, ly + .12)); b.geo(shipGlass, prism(outline(18, 38, 12, 1, .4), ly, ly + 3.2)); b.geo(solar, prism(outline(16.5, 40, 13.4, 1, .4), ly + 3.2, ly + 3.6));
  b.geo(white, prism(outline(-54, -26, 6.4, .9, .9), ly + .1, ly + .34)); b.geo(pool, prism(outline(-53, -27, 5.4, .9, .9), ly + .3, ly + .42)); for (const [x, z] of [[-20, 6], [-20, -6]]) { b.geo(white, prism(outline(x - 3, x + 3, 2.8, 1, 1).map(q => [q[0], q[1]]), ly + .1, ly + .4).translate(0, 0, z)); b.geo(pool, prism(outline(x - 2.3, x + 2.3, 2.1, 1, 1), ly + .38, ly + .5).translate(0, 0, z)); }
  for (const s of [-1, 1]) { b.box(M.glassRail, -58, -15, ly, ly + 1.4, s * 13.5, s * 13.55); b.box(M.timber, -58, -15, ly + 1.38, ly + 1.45, s * 13.4, s * 13.65); for (let x = -54; x < -26; x += 1.6) if (r.chance(.8)) b.box(r.pick([linen, linen, coral]), x, x + .7, ly + .3, ly + .52, s * 8.4, s * 10.3); for (let x = -52; x < -18; x += 5.4) { const g = new THREE.ConeGeometry(1.7, .7, 8, 1, true); g.translate(x, ly + 2.9, s * 11.6); b.geo(r.pick([linen, coral, linen]), g); } }
  // sails: a curved blade each, turned a little to the wind, on a drum of white steel
  for (const [x, yy, tall, a] of [[-66, y - 6, 54, -.24], [-12, y, 60, -.2], [44, y + 1.5, 52, -.16]]) { const n = 5, m = 13, P = [], U = [], I = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = j / m, c = 15.5 * (1 - .10 * t) * (t > .82 ? Math.sqrt(1 - ((t - .82) / .19) ** 2) : 1), q = (i / n - .34) * c, bow = 1.5 * (1 - (i / n * 2 - 1) ** 2); P.push(x + Math.cos(a) * q - Math.sin(a) * bow - 1.8 * t * t, yy + 5 + t * tall, Math.sin(a) * q + Math.cos(a) * bow); U.push(i / n, t * tall); if (i < n && j < m) { const o = j * (n + 1) + i; I.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); b.geo(sailMat, g); b.bar(white, [x, yy - 2, 1.2], [x - 1.4, yy + 5 + tall * .88, 1.2], .55, 8); const d = new THREE.CylinderGeometry(2, 2.6, 5, 16); d.translate(x, yy + 1.5, .8); b.geo(white, d); const l = new THREE.SphereGeometry(.3, 6, 5); l.translate(x - 1.5, yy + 6 + tall, 0); b.geo(M.lamp, l); }
  // radomes, foredeck, stern terrace
  for (const [x, z, q] of [[32, -6, 1.7], [32, 6, 1.7], [27, 0, 1.1]]) { const g = new THREE.SphereGeometry(q, 12, 8); g.translate(x, ly + 3.6 + q * .8, z); b.geo(white, g); }
  { const fd = h.sheerAt(104) - .2; b.box(M.timber, 88, 97, fd, fd + 1.2, -5, 5); for (const z of [-4, 4]) b.box(M.metalDark, 108, 111, fd + .3, fd + 1.7, z - 1.1, z + 1.1); b.bar(white, [118, h.sheerAt(118), 0], [119.5, h.sheerAt(118) + 9, 0], .2, 6); }
  b.geo(teak, prism(outline(-128, -112, 14, .2, .6), 12.7, 12.9)); b.geo(pool, prism(outline(-124.5, -117.5, 4, 1, 1), 12.95, 13.1)); for (const s of [-1, 1]) for (let x = -126; x < -115; x += 1.6) b.box(linen, x, x + .7, 13.1, 13.35, s * 7.6, s * 9.6);
  const g = addMeshes(new THREE.Group(), b.meshes()); g.name = 'cruise ship'; return g;
}
const coral = paint(0xc8644a, .5), linen = paint(0xefe6d6, .8), leafy = paint(0x55683c, .95), solar = paint(0x10182a, .18, .4);

/** Unit yacht geometries (length 1, bow +x), instanced at many sizes. A name ending in Far is the light version. */
export function yachtGeometry(style) {
  const far = style.endsWith('Far'), kind = far ? style.slice(0, -3) : style, b = new Batch(), K0 = 'k', flag = (g, v) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, v); return g; };
  if (kind === 'sail') {
    const h = hull(1, .27, .085, .04, { n: far ? 8 : 14, fine: .55, stern: .7, sheer: .06, rake: .05, m: 4 }); b.geo(K0, flag(h.side, 0)); b.geo(K0, flag(h.deck, -2)); b.geo(K0, flag(prism(outline(-.18, .2, .07, 1, .2, 5), .08, .115), 2)); b.geo(K0, flag(prism(outline(-.18, .2, .075, 1, .2, 5), .115, .122), 0));
    b.bar(K0, [.06, .08, 0], [.06, 1.32, 0], .006, 5); b.bar(K0, [.06, .2, 0], [-.4, .19, 0], .006, 5); b.bar(K0, [.06, .205, 0], [-.38, .205, 0], .016, 6); if (!far) for (const [x, z] of [[.5, 0], [-.48, 0], [.05, .13], [.05, -.13]]) b.bar(K0, [.06, 1.3, 0], [x, .09, z], .0012, 3); b.bar(K0, [.06, .85, -.05], [.06, .85, .05], .003, 4);
  } else {
    const big = kind === 'big', seg = far ? 2 : 4, h = hull(1, big ? .2 : .25, big ? .088 : .095, .03, { n: far ? 9 : 16, m: far ? 3 : 5, fine: .56, stern: .92, sheer: .17, rake: .10 }); b.geo(K0, flag(h.side, 0)); b.geo(K0, flag(h.deck, -2));
    // each deckhouse is one raked wedge: white sill, a dark band of glass all round, white eyebrow running aft over the open deck
    const house = (a, c, w, y0, y1, aft) => { const H = y1 - y0, O = (k, g = 0) => outline(a + g, c - k * H * 1.5 + g * .3, w * (1 - k * .10) + g * .3, 3.2 - k * .5, .12, seg);
      b.geo(K0, taper(O(0), O(.28), y0, y0 + H * .28, 0)); b.geo(K0, taper(O(.28), O(.86), y0 + H * .28, y0 + H * .86, 2)); b.geo(K0, flag(prism(outline(a - aft, c - H * 1.15, w * .98, 2.8, .1, seg), y0 + H * .86, y1, {}), 0)); b.geo(K0, flag(prism(outline(a - aft + .004, a, w * .8, .01, .1, 2), y0 + H * .845, y0 + H * .86, { roof: false }), 3)); };
    const lv = big ? [[-.34, .27, .086, .082, .138, .07], [-.27, .15, .072, .138, .19, .08], [-.17, .03, .054, .19, .226, .06]] : [[-.27, .26, .098, .088, .155, .09], [-.16, .07, .078, .155, .2, .07]];
    for (const q of lv) house(...q); const top = lv[lv.length - 1][4];
    b.geo(K0, flag(new THREE.BoxGeometry(.07, .006, big ? .16 : .19).translate(-.51, .018, 0), -2)); for (const z of [-1, 1]) b.bar(K0, [-.10, top - .004, z * .034], [-.15, top + .042, z * .026], .006, far ? 3 : 5); b.box(K0, -.175, -.12, top + .038, top + .046, -.045, .045);
    const dm = new THREE.SphereGeometry(.015, far ? 5 : 8, far ? 4 : 6); dm.translate(-.145, top + .058, 0); b.geo(K0, dm); if (!far && big) for (const z of [-1, 1]) b.bar(K0, [-.44, .125, z * .083], [-.44, .20, z * .068], .0016, 4);
    // bow rail
    if (!far) for (const z of [-1, 1]) for (let i = 0; i < 6; i++) { const at = x => [x, h.sheerAt(x) + .022, z * (big ? .1 : .125) * Math.pow(1 - Math.pow(ss(.44, 1, x + .5), 3.2), .62) * .96]; b.bar(K0, at(.16 + i * .05), at(.21 + i * .05), .0016, 3); }
  }
  if (!far) {       // what one sees from the pontoon: rails with posts, fenders, mooring lines to the quay
    const big = kind === 'big', hw = big ? .1 : kind === 'sail' ? .125 : .125, dk = big ? .088 : kind === 'sail' ? .085 : .095, wire = (p, q, w = .0011) => b.bar(K0, p, q, w, 3), edge = x => hw * .95 * (x > .06 ? Math.pow(1 - Math.pow(ss(.44, 1, x + .5), 3.2), .62) : 1), rise = x => dk * (1 + .45 * Math.pow(Math.max(0, x - .12) / .38, 2));
    for (const z of [-1, 1]) {
      if (kind !== 'sail') for (let i = 0; i < 8; i++) { const x = -.46 + i * .078, c = x + .078, y = rise(x), y2 = rise(c), rl = .034; wire([x, y, z * edge(x)], [x, y + rl, z * edge(x)]); wire([x, y + rl, z * edge(x)], [c, y2 + rl, z * edge(c)], .0014); wire([x, y + rl * .5, z * edge(x)], [c, y2 + rl * .5, z * edge(c)], .0008); }
      for (const x of [-.32, -.08, .14]) { const f = new THREE.CylinderGeometry(big ? .006 : .0095, big ? .006 : .0095, big ? .03 : .045, 8); f.translate(x, .040, z * (hw + .010)); b.geo(K0, flag(f, -4)); b.geo(K0, flag(new THREE.BoxGeometry(.0012, .035, .0012).translate(x, .078, z * (hw + .004)), -2)); }
      const rope = new Batch(); const qy = big ? .082 : .165, w = big ? .0007 : .0013; rope.bar(K0, [-.485, dk * .97, z * hw * .8], [-.53, (dk + qy) / 2 - .012, z * hw * 1.0], w, 3).bar(K0, [-.53, (dk + qy) / 2 - .012, z * hw], [-.575, qy, z * hw * 1.2], w, 3); b.geo(K0, flag(rope.meshes()[0].geometry, 0));
    } }
  const g = b.meshes()[0].geometry; g.userData.shared = true; return g;
}
export { yachtMat };

/** Glass-roofed electric catamaran, 14 m; deck at y=0.75 above the water. */
export function waterTaxi() {
  const b = new Batch(); for (const s of [-1, 1]) { const h = hull(14, 1.3, .85, .4, { n: 16, fine: .45, stern: .8, sheer: .05 }); h.side.translate(0, 0, s * 1.65); h.deck.translate(0, 0, s * 1.65); b.geo(white, h.side); b.geo(white, h.deck); b.box(navy, -6, 5, .56, .66, s * 2.31, s * 2.33); }
  b.box(teak, -6.8, 5.4, .62, .75, -2.25, 2.25);
  for (const s of [-1, 1]) { b.box(white, -4.4, 4.2, .75, 1.35, s * 2.12, s * 2.24); b.box(M.glassClear, -4.4, 4.2, 1.35, 2.75, s * 2.16, s * 2.19); for (let x = -4.4; x <= 4.3; x += 2.15) b.box(M.metalDark, x - .04, x + .04, 1.3, 2.85, s * 2.13, s * 2.21); b.box(M.timber, -3.9, 3.2, 1.12, 1.2, s * 1.35, s * 2.05); b.box(M.metalDark, -3.9, 3.2, .75, 1.12, s * 1.95, s * 2.0); }
  const roof = prism(outline(-5, 4.9, 2.4, .7, .2), 2.82, 2.96); b.geo(white, roof); b.box(teak, -4.8, 4.2, 2.76, 2.82, -2.1, 2.1); for (const q of [-1.2, 1.2]) b.box(M.lamp, -4, 3.6, 2.745, 2.76, q - .025, q + .025); b.box(navy, -4.4, 3.4, 2.965, 2.99, -1.9, 1.9);
  b.box(M.glassClear, 4.2, 4.24, 1.1, 2.8, -2.1, 2.1); b.box(navy, 3.6, 4.1, .75, 1.7, -.7, .7); b.rail(M, -6.7, -4.6, -2.2, -2.2, .75); b.rail(M, -6.7, -4.6, 2.2, 2.2, .75); b.rail(M, -6.7, -6.7, -2.2, 2.2, .75);
  return addMeshes(new THREE.Group(), b.meshes());
}
export { prism, outline, white, teak, navy, orange };
