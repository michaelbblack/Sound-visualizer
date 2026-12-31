// Vessels of the Hidden Marina: a 300 m cruise ship, motor yachts, sailing boats, launches and the water taxi.
import * as THREE from 'three';
import { M } from '../materials.js';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { Batch, addMeshes, ROOM_GLSL } from './marina-kit.js';

const lerp = (a, b, t) => a + (b - a) * t, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const local = { vPars: 'varying vec3 vOL, vON; varying vec2 vOU;', vertex: 'vOL=position; vON=normal; vOU=uv;' };
// Hull: white gloss with a dark boot-top, a fine blue line and rows of portholes
const hullMat = patch(new THREE.MeshStandardMaterial({ color: 0xf1f2f0, roughness: .28 }), 'marina-hull', { ...local, fPars: 'varying vec3 vOL, vON; varying vec2 vOU;',
  color: `{ float w=fwidth(vOL.y)+1e-3; float bt=smoothstep(1.3+w,1.3-w,vOL.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.02,.045),bt); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02,.09,.20),smoothstep(.22+w,.22-w,abs(vOL.y-9.9)));
    vec2 q=vec2(vOL.x,vOL.y); float plate=smoothstep(.03+w,.0,abs(fract(q.x/9.)-.5)*9.-0.)*.06; diffuseColor.rgb*=1.-plate; diffuseColor.rgb*=.95+.05*lnNoise(q*vec2(.3,.08)); }`,
  emissive: `{ float n=abs(vON.z); if(n>.5&&vOL.y>2.6&&vOL.y<9.2&&abs(vOL.x)<118.){ vec2 cs=vec2(3.,3.1), q=vec2(vOL.x,vOL.y-2.8), id=floor(q/cs), f=(q/cs-id-.5)*cs; float w=length(fwidth(q))+1e-3; float pr=smoothstep(.55+w,.55-w,max(abs(f.x)*.9,abs(f.y))); float h=lnHash(id+sign(vON.z)*7.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.04,.05),pr); totalEmissiveRadiance+=pr*step(h,.45)*vec3(1.,.72,.42)*(.1+1.9*lnArt(vWP)+.8*uNight); } }` });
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
  color: `float yl=step(2.5,vOU.y), yg=step(1.5,vOU.y)*(1.-yl), yt=step(vOU.y,-1.5), yw=fwidth(vOL.x)+fwidth(vOL.y)+1e-5; float yp=1.-max(max(yl,yg),yt);
    float yh=yp*step(vOL.y,.13)*step(.3,abs(vON.z)); diffuseColor.rgb=mix(vec3(.86,.865,.86),diffuseColor.rgb,yh);
    // a row of dark hull windows and a waterline stripe
    float yr=yh*smoothstep(.0065+yw,.0065-yw*.3,abs(vOL.y-.056))*smoothstep(.30,.29,abs(vOL.x+.02))*step(.22,fract(vOL.x*16.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.022),max(yg,yr)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.21,.11),yt);
    diffuseColor.rgb*=mix(1.,.05,yp*smoothstep(.012+yw,.012,vOL.y)); diffuseColor.rgb*=1.-.25*yp*smoothstep(.004+yw,.004,abs(vOL.y-.022));`,
  rough: 'roughnessFactor=mix(mix(.22,.06,max(yg,yr)),.7,yt);', emissive: `{ float art=max(uNight,lnArt(vWP)); totalEmissiveRadiance+=vec3(1.,.66,.34)*((yg+yr)*(.01+.42*art*smoothstep(.45,.75,lnNoise(vWP.xz*.45+vOL.y*20.))*step(.12,fract(vOU.x*9.)))+yl*(.25+3.2*art)+yt*art*.10); }` });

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
let nameTex; const nameMat = () => { if (!nameTex) { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#14283f'; x.font = '600 46px sans-serif'; x.textAlign = 'center'; x.fillText('S A F I N A', 256, 48); nameTex = new THREE.CanvasTexture(c); nameTex.colorSpace = THREE.SRGBColorSpace; nameTex.anisotropy = 8; } return new THREE.MeshStandardMaterial({ map: nameTex, transparent: true, roughness: .4 }); };

export function cruiseShip() {
  const b = new Batch(), r = rng(88), H = 3; const h = hull(300, 38, 13, 5, { n: 66, sheer: .11, fine: .24, stern: .94, rake: .05, round: .027 }); b.geo(hullMat, h.side); b.geo(teak, h.deck);
  const bulb = new THREE.SphereGeometry(1, 16, 10); bulb.scale(9, 3.4, 2.7); bulb.translate(146, -2.6, 0); b.geo(navy, bulb);
  // name, mooring decks cut into the stern and shoulders, stern ramp
  { const nm = nameMat(); for (const s of [-1, 1]) { const q = new THREE.PlaneGeometry(22, 2.75); if (s < 0) q.rotateY(Math.PI); q.translate(58, 11.3, s * 19.12); b.geo(nm, q); } const q = new THREE.PlaneGeometry(16, 2); q.rotateY(-Math.PI / 2); q.translate(-150.06, 10.4, 0); b.geo(nm, q); }
  for (const z of [-8, -4, 0, 4, 8]) b.box(navy, -150.05, -149, 6.2, 8.4, z - 1.5, z + 1.5); b.box(M.metalLight, -150.3, -149, 1.6, 5, -4.2, 4.2); b.box(navy, -150.4, -149.4, 5.05, 5.2, -4.4, 4.4);
  // promenade and lifeboat recess
  b.geo(shipGlass, prism(outline(-136, 104, 15.2, .8, .4), 12.6, 17)); b.geo(white, prism(outline(-139, 107, 18.9, .9, .4), 16.6, 17.1));
  for (const s of [-1, 1]) { for (let x = -120; x <= 84; x += 17) { const c = new THREE.CapsuleGeometry(1.75, 9, 6, 12); c.rotateZ(Math.PI / 2); c.scale(1, .86, 1); const top = c.clone(); c.translate(x, 14.3, s * 18.2); b.geo(white, c); top.scale(.98, .62, .94); top.translate(x, 15.15, s * 18.2); b.geo(orange, top); for (const q of [-5, 5]) b.box(white, x + q - .2, x + q + .2, 12.6, 17, s * 16.4, s * 16.9); } b.box(white, -136, 100, 13.1, 13.2, s * 18.6, s * 18.75); }
  // cabin decks with projecting balconies
  let y = 17; const decks = 9; const sh = []; for (let d = 0; d < decks; d++) { const x0 = -134 + d * 2.6 + (d > 6 ? 6 : 0), x1 = 106 - d * 3.1 - (d > 6 ? 5 : 0); sh.push([x0, x1]);
    b.geo(cabinMat, prism(outline(x0, x1, 17.1, .85, .35), y, y + H, { roof: false })); b.geo(white, prism(outline(x0 - 1.4, x1 + 1.6, 18.8, .88, .38), y + H - .2, y + H + .05)); if (d === 0) b.geo(white, prism(outline(x0 - 1.4, x1 + 1.6, 18.8, .88, .38), y - .1, y + .05));
    for (const s of [-1, 1]) { b.box(M.glassRail, x0 + 4, x1 - 16, y + .05, y + 1.05, s * 18.68, s * 18.72); b.box(white, x0 + 4, x1 - 16, y + 1.04, y + 1.1, s * 18.62, s * 18.78); for (let x = Math.ceil((x0 + 4) / 6) * 6; x < x1 - 16; x += 6) b.box(white, x - .05, x + .05, y, y + H - .2, s * 17.1, s * 18.6); }
    y += H; }
  // bridge with wings and raked windows
  const by = 17 + 4 * H; b.geo(shipGlass, prism(outline(70, 100.5, 18.4, .5), by + .8, by + 2.6, { lean: -.5 })); b.box(white, 78, 86, by, by + 3, -21.5, 21.5); b.box(shipGlass, 78.2, 86.3, by + 1, by + 2.5, -21.7, 21.7);
  // lido: windows, pool deck, slides, sports court
  const ly = y; b.geo(teak, prism(outline(-112, 74, 17.6, .8), ly, ly + .12)); b.geo(shipGlass, prism(outline(26, 72, 16.6, .9), ly + .1, ly + 3.2)); b.geo(white, prism(outline(24, 74, 17.6, .9), ly + 3.2, ly + 3.6)); b.geo(shipGlass, prism(outline(38, 66, 13, .9), ly + 3.6, ly + 6.4, { lean: 1 })); b.geo(white, prism(outline(36, 67, 14, .9), ly + 6.4, ly + 6.8));
  b.geo(shipGlass, prism(outline(-84, -34, 14.5, .4, .4), ly + .1, ly + 3.4)); b.geo(white, prism(outline(-87, -32, 15.8, .4, .4), ly + 3.4, ly + 3.8)); b.geo(white, prism(outline(-112, -90, 12, .3, .3), ly + .1, ly + 2));
  const tub = (x, z, l, w, y, m = pool) => { const mv = g => g.translate(0, 0, z); b.geo(m, mv(prism(outline(x - l, x + l, w, .8, .8), y + .2, y + .4))); b.geo(white, mv(prism(outline(x - l - .8, x + l + .8, w + .8, .8, .8), y, y + .22))); };
  tub(-6, 0, 11, 5, ly + .1); tub(15, -4.6, 4.6, 3, ly + .1); tub(15, 4.6, 4.6, 3, ly + .1); tub(-24, 0, 4, 3.4, ly + .1);
  // coloured strips let into the deck, a slide in two loops, parasols
  const violet = new THREE.MeshStandardMaterial({ color: 0x6a3fd0, emissive: 0x7a3cff, emissiveIntensity: 1.1 }), coral = new THREE.MeshStandardMaterial({ color: 0xe0609a, emissive: 0xff4a86, emissiveIntensity: .5 });
  for (const s of [-1, 1]) { for (const [x, l, z, m] of [[-6, 13, 7.4, violet], [-6, 15, 11.6, M.lamp], [-24, 5, 5.4, violet], [15, 6, 9, coral]]) b.box(m, x - l, x + l, ly + .13, ly + .22, s * z - .14, s * z + .14); b.box(violet, 23.4, 23.7, ly + .2, ly + 3, s * 2, s * 15); }
  for (const x of [-20, -13.5, 8.6]) b.box(violet, x - .12, x + .12, ly + .13, ly + .22, -11, 11);
  { const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector3(-31 + 5.5 * Math.cos(t * 12.6) - 2 * t, ly + 11 - 10 * t, -7 + 5.5 * Math.sin(t * 12.6) + 8 * t)); } b.geo(coral, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, .75, 6)); for (const [x, z] of [[-26, -7], [-36, -8], [-31, -1.5]]) b.bar(white, [x, ly, z], [x, ly + 9, z], .22, 6); }
  for (let i = 0; i < 26; i++) { const g = new THREE.ConeGeometry(1.7, .7, 8, 1, true); g.translate(r.range(-28, 22), ly + 2.9, r.pick([-1, 1]) * r.range(12.6, 14.4)); b.geo(r.pick([sail, orange, white]), g); }
  // stern terraces: a pool, loungers and planters looking back over the wake
  { const ty = 13.2; b.geo(teak, prism(outline(-148.5, -136, 15.6, .2, .45), ty - .3, ty)); tub(-142.6, 0, 2.6, 5, ty, pool); for (const s of [-1, 1]) { b.box(M.lawn, -145, -137, ty, ty + .9, s * 13.4, s * 14.6); b.box(violet, -138.4, -138.2, ty, ty + .12, s * 1, s * 12); for (let x = -146; x < -138; x += 1.6) b.box(r.chance(.6) ? sail : navy, x, x + .7, ty + .25, ty + .5, s * 8.6, s * 10.6); } }
  for (const s of [-1, 1]) { b.box(M.glassRail, -110, 26, ly + .2, ly + 1.7, s * 17.45, s * 17.5); b.box(white, -110, 26, ly + 1.65, ly + 1.75, s * 17.4, s * 17.55); b.box(white, -32, 26, ly + 3.2, ly + 3.55, s * 13, s * 17.4); for (let x = -30; x < 27; x += 8) b.box(white, x - .15, x + .15, ly, ly + 3.2, s * 13.2, s * 13.5); for (const z of [9.3, 13.2]) for (let x = -30; x < 24; x += 1.5) if (r.chance(.82)) b.box(r.pick([sail, sail, navy, orange]), x, x + .7, ly + .3, ly + .55, s * z, s * (z + 1.8));
    for (let x = -104; x < -88; x += 1.7) b.box(sail, x, x + .7, ly + .3, ly + .55, s * 13, s * 15); }
  // funnel, masts and radomes
  const fy = ly + 3.8; b.geo(white, prism(outline(-72, -50, 5.6, .5, .5), fy, fy + 9.5, { lean: 4 })); b.geo(navy, prism(outline(-76.4, -54, 5.75, .5, .5), fy + 5.2, fy + 9.7, { lean: 2 })); for (const z of [-2.6, 0, 2.6]) { const c = new THREE.CylinderGeometry(.8, .8, 4, 10); c.translate(-70, fy + 11, z); b.geo(paint(0x1a1b1c), c); }
  for (const s of [-1, 1]) { const w = new THREE.BoxGeometry(15, 6, .5); w.rotateX(s * .22); w.translate(-65, fy + 3, s * 7.3); b.geo(white, w); }
  const my = ly + 6.8; b.bar(white, [50, my, 0], [46, my + 10, 0], .7, 8); b.box(white, 45, 50, my + 5, my + 5.4, -5, 5); b.box(white, 46.5, 47.2, my + 8, my + 8.3, -3.4, 3.4); for (const [x, yy, z, q] of [[56, my, -7, 1.9], [56, my, 7, 1.9], [-40, ly + 3.8, -9, 1.6], [-40, ly + 3.8, 9, 1.6], [47, my + 5.4, 3.6, .9]]) { const g = new THREE.SphereGeometry(q, 14, 10); g.translate(x, yy + q * .8, z); b.geo(white, g); }
  // foredeck: helipad ring, winches, breakwater
  const fd = h.sheerAt(122) - .2; const pad = new THREE.CylinderGeometry(7, 7, .3, 28); pad.translate(121, fd + .7, 0); b.geo(paint(0x2e5a55, .8), pad); const ring = new THREE.TorusGeometry(5.6, .16, 5, 32); ring.rotateX(Math.PI / 2); ring.translate(121, fd + .87, 0); b.geo(white, ring); for (const z of [-5, 5]) b.box(M.metalDark, 133, 136, fd + .4, fd + 1.9, z - 1.2, z + 1.2);
  // string lights fore and aft
  for (const [a, c] of [[[46, my + 10, 0], [148, h.sheerAt(148) + 1, 0]], [[46, my + 10, 0], [-62, fy + 13, 0]]]) for (let i = 1; i < 40; i++) { const t = i / 40, q = new THREE.OctahedronGeometry(.22); q.translate(lerp(a[0], c[0], t), lerp(a[1], c[1], t) - 6 * t * (1 - t), 0); b.geo(M.lamp, q); }
  const g = addMeshes(new THREE.Group(), b.meshes()); g.name = 'cruise ship'; return g;
}

/** Unit yacht geometries (length 1, bow +x), instanced at many sizes. A name ending in Far is the light version. */
export function yachtGeometry(style) {
  const far = style.endsWith('Far'), kind = far ? style.slice(0, -3) : style, b = new Batch(), K0 = 'k', flag = (g, v) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, v); return g; };
  if (kind === 'sail') {
    const h = hull(1, .27, .085, .04, { n: 14, fine: .55, stern: .7, sheer: .06, rake: .05, m: 4 }); b.geo(K0, flag(h.side, 0)); b.geo(K0, flag(h.deck, -2)); b.geo(K0, flag(prism(outline(-.18, .2, .07, 1, .2, 5), .08, .115), 2)); b.geo(K0, flag(prism(outline(-.18, .2, .075, 1, .2, 5), .115, .122), 0));
    b.bar(K0, [.06, .08, 0], [.06, 1.32, 0], .006, 5); b.bar(K0, [.06, .2, 0], [-.4, .19, 0], .006, 5); b.bar(K0, [.06, .205, 0], [-.38, .205, 0], .016, 6); for (const [x, z] of [[.5, 0], [-.48, 0], [.05, .13], [.05, -.13]]) b.bar(K0, [.06, 1.3, 0], [x, .09, z], .0012, 3); b.bar(K0, [.06, .85, -.05], [.06, .85, .05], .003, 4);
  } else {
    const big = kind === 'big', seg = far ? 2 : 4, h = hull(1, big ? .2 : .25, big ? .088 : .095, .03, { n: far ? 9 : 16, m: far ? 3 : 5, fine: .56, stern: .92, sheer: .17, rake: .10 }); b.geo(K0, flag(h.side, 0)); b.geo(K0, flag(h.deck, -2));
    // each deckhouse is one raked wedge: white sill, a dark band of glass all round, white eyebrow running aft over the open deck
    const house = (a, c, w, y0, y1, aft) => { const H = y1 - y0, O = (k, g = 0) => outline(a + g, c - k * H * 1.5 + g * .3, w * (1 - k * .10) + g * .3, 3.2 - k * .5, .12, seg);
      b.geo(K0, taper(O(0), O(.28), y0, y0 + H * .28, 0)); b.geo(K0, taper(O(.28), O(.86), y0 + H * .28, y0 + H * .86, 2)); b.geo(K0, flag(prism(outline(a - aft, c - H * 1.15, w * .98, 2.8, .1, seg), y0 + H * .86, y1, {}), 0)); b.geo(K0, flag(prism(outline(a - aft + .004, a, w * .8, .01, .1, 2), y0 + H * .845, y0 + H * .86, { roof: false }), 3)); };
    const lv = big ? [[-.34, .27, .086, .082, .138, .07], [-.27, .15, .072, .138, .19, .08], [-.17, .03, .054, .19, .226, .06]] : [[-.27, .26, .098, .088, .155, .09], [-.16, .07, .078, .155, .2, .07]];
    for (const q of lv) house(...q); const top = lv[lv.length - 1][4];
    b.geo(K0, flag(new THREE.BoxGeometry(.07, .006, big ? .16 : .19).translate(-.51, .018, 0), -2)); for (const z of [-1, 1]) b.bar(K0, [-.10, top - .004, z * .034], [-.15, top + .042, z * .026], .006, far ? 3 : 5); b.box(K0, -.175, -.12, top + .038, top + .046, -.045, .045);
    const dm = new THREE.SphereGeometry(.015, far ? 5 : 8, far ? 4 : 6); dm.translate(-.145, top + .058, 0); b.geo(K0, dm); if (!far && big) for (const z of [-1, 1]) b.bar(K0, [-.44, .125, z * .083], [-.44, .20, z * .068], .0035, 4);
    // bow rail
    if (!far) for (const z of [-1, 1]) for (let i = 0; i < 6; i++) { const at = x => [x, h.sheerAt(x) + .022, z * (big ? .1 : .125) * Math.pow(1 - Math.pow(ss(.44, 1, x + .5), 3.2), .62) * .96]; b.bar(K0, at(.16 + i * .05), at(.21 + i * .05), .0016, 3); }
  }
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
