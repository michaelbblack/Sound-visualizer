// The Lantern: a lighthouse hung upside down. One tower of thirty storeys, round and gently three-lobed in plan,
// swells from a narrow neck and closes to a lamp room 270 m above the water. Honey-coloured glass in a
// diagonal steel net, wound by three pale blades. It hangs from three ribs of the nave and is a pendulum you can ride.
import * as THREE from 'three';
import { M } from '../materials.js';
import { patch, shaderMaterial } from '../core/shared.js';
import { Batch, addMeshes, ROOM_GLSL } from './marina-kit.js';
import { half } from './marina-gate.js';

export const CH = { X: 30, root: 400, tip: 270, z: 0, pivot: 404 };
const S = 4;                                         // storey height
const PROFILE = [[404, 9.2], [396, 10.2], [380, 16.0], [362, 20.4], [344, 22.8], [326, 21.6], [308, 17.0], [292, 12.0], [280, 8.4], [272, 5.6], [268, 5.2]];
/** Mean radius at height y. */
const radius = y => { for (let i = 1; i < PROFILE.length; i++) if (y >= PROFILE[i][0]) { const [y1, r1] = PROFILE[i], [y0, r0] = PROFILE[i - 1], t = Math.min(1, (y - y1) / (y0 - y1)), u = t * t * (3 - 2 * t); return r1 + (r0 - r1) * (t * .6 + u * .4); } return 5.2; };
const turn = y => (404 - y) / 134 * 2.3;             // the lobes wind through 130 degrees on the way down
const rad = (y, a) => radius(y) * (1 + .075 * Math.min(1, Math.max(0, (y - 276) / 40)) * Math.cos(3 * (a - turn(y))));

/* The glass takes two order-independent passes: panes multiply what is behind them, then add reflections and glow. */
const VP = /* glsl */`varying vec3 vWP, vN, vL; varying vec2 vQ; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vL=position; vQ=uv; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
// One pane, the same for both passes. vQ.x runs round the tower in metres. k: depth of colour, h: a shade, ml, ledge: mullions and floor edges
const PANE = /* glsl */`varying vec2 vQ;
  struct Pane { float k, h, ml, ledge, low; };
  Pane pane(vec3 L){ vec2 q=vec2(vQ.x,L.y), cs=vec2(1.5,4.), id=floor(q/cs); Pane p; float a=lnHash(id), b=lnHash(floor(q/vec2(6.,12.))+11.); p.h=lnHash(id+5.)*.4+b*.6; p.low=smoothstep(-6.,-125.,L.y);
    p.k=.50+.75*p.low+.7*(b-.5); if(a<.14) p.k*=.25; else if(a>.93) p.k*=1.9;
    vec2 px=vec2(fwidth(q.x),fwidth(q.y))+1e-4, d=vec2(abs(fract(q.x/cs.x+.5)-.5)*cs.x,abs(fract(q.y/4.+.5)-.5)*4.);
    p.ml=smoothstep(.03+px.x,.03,d.x)*min(1.,.07/px.x); p.ledge=smoothstep(.20+px.y,.20,d.y)*min(1.,.42/px.y);
    // every third storey is a garden floor: a deep dark band, the one line of the plan that still counts from far out at sea
    float d3=abs(fract(q.y/12.+.5)-.5)*12.; p.ledge=max(p.ledge,.92*smoothstep(.62+px.y,.62,d3)*min(1.,1.5/px.y)); return p; }`;
const tintMat = shaderMaterial({ vertexShader: VP, fragmentShader: PANE + /* glsl */`varying vec3 vWP,vN,vL; varying vec2 vQ;
  void main(){ float d=distance(cameraPosition,vWP); vec3 V=(vWP-cameraPosition)/d; float c=clamp(abs(dot(V,normalize(vN))),0.,1.), path=1./max(sqrt(1.-(1.-c*c)*.43),.3);
    Pane p=pane(vL); vec3 g=mix(vec3(.80,.74,.72),vec3(.93,.66,.36),smoothstep(0.,.55,p.low)); g=mix(g,vec3(.90,.50,.30),p.h*p.low*.8);     // smoke at the neck, honey and then ember towards the lamp
    vec3 t=pow(g,vec3(path*p.k*mix(1.15,.32,smoothstep(160.,620.,d)))); t*=1.-.9*pow(max(1.-c,0.),5.); t*=1.-.70*max(p.ml,p.ledge*.85);
    float hz=1.-exp(-d*mix(1./26000.,1./2600.,uInside)); gl_FragColor=vec4(mix(t,vec3(1.),hz),1.); }`.replace('varying vec2 vQ;', ''),
  side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
const glowMat = shaderMaterial({ vertexShader: VP, fragmentShader: PANE + /* glsl */`varying vec3 vWP,vN,vL;
  void main(){ float d=distance(cameraPosition,vWP); vec3 V=(vWP-cameraPosition)/d, N=normalize(vN); if(dot(N,V)>0.) N=-N; float c=clamp(-dot(V,N),0.,1.); Pane p=pane(vL);
    N=normalize(N+(vec3(p.h,fract(p.h*7.3),fract(p.h*17.7))-.5)*.035);
    vec3 R=reflect(V,N), e=lnCanyonEnv(vWP,R,lineSky(R)); float F=.045+.955*pow(max(1.-c,0.),5.), sp=pow(max(dot(R,uSunDir),0.),1500.)*60.;
    // sun scattered in the glass, and the rooms behind it
    float fwd=pow(max(dot(V,uSunDir),0.),3.); vec3 hue=mix(vec3(.50,.40,.36),vec3(1.,.46,.13),smoothstep(.1,.8,p.low));
    vec3 g=hue*(.20+.8*p.h*p.h)*min(p.k,1.2)*(uSkyAmb*.022+uSunColor*(.0006+.008*fwd+.026*(1.-fwd)*max(-uSunDir.x,0.)*(.3+abs(dot(N,uSunDir)))));
    vec2 rm=floor(vec2(vQ.x/3.,vL.y/4.)); float on=step(lnHash(rm+3.),.34+.30*uNight), f=fract(vL.y/4.); g+=vec3(1.,.62,.28)*on*(.35+.65*f)*(.035+1.0*uNight)*(.5+lnHash(rm+9.));
    { float fr=smoothstep(160.,620.,d)*(1.-uNight); vec3 sunl=uSunColor*smoothstep(-.02,.12,uSunDir.y); float rim=pow(1.-c,3.);      // light held in the thickness of the glass runs round its edge
      g=mix(g,g*.35+mix(vec3(1.,.74,.46),vec3(1.,.60,.26),p.low)*sunl*(.020+.020*p.low)*(.25+1.5*p.h*p.h)+vec3(1.,.84,.60)*sunl*.17*rim,fr); }
    g+=vec3(1.,.58,.22)*exp(-max(vL.y+127.,0.)/7.)*(.28+3.*uNight);                              // the lamp room
    float bar=max(p.ml,p.ledge*.85); vec3 col=e*F*(1.-.6*bar)+uSunColor*sp*F*.4+g*(1.-.85*bar); float hz=1.-exp(-d*mix(1./26000.,1./2600.,uInside)); gl_FragColor=vec4(col*(1.-hz),1.); }`,
  side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
// Floors: pale slabs with a dark edge, a ring of light on every ceiling
const slabMat = patch(new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: .7 }), 'marina-chslab', {
  vPars: 'varying vec3 vOL, vON;', vertex: 'vOL=position; vON=normal;', fPars: 'varying vec3 vOL, vON;',
  color: 'if(vON.y>.5) diffuseColor.rgb=mix(vec3(.30,.20,.12),vec3(.38,.26,.16),lnHash(floor(vOL.xz*vec2(4.,.4)))); else if(vON.y>-.5) diffuseColor.rgb=vec3(.05,.042,.036); else diffuseColor.rgb*=.5;',
  emissive: 'if(vON.y<-.5){ float q=length(vOL.xz), w=fwidth(q)+1e-3; float s=smoothstep(.10+w,.08,abs(fract(q/3.6)-.5)*3.6)*min(1.,.2/w); totalEmissiveRadiance+=vec3(1.,.70,.38)*(.06+s*1.5)*(.45+1.3*uNight); } totalEmissiveRadiance+=vec3(1.,.56,.22)*dot(uSunColor,vec3(.33))*.035*(1.-uNight)*smoothstep(160.,620.,distance(cameraPosition,vWP))*.5;',
});
const coreMat = patch(new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: .5, metalness: .4 }), 'marina-chcore', {
  vPars: 'varying vec3 vOL, vON;', vertex: 'vOL=position; vON=normal;', fPars: `varying vec3 vOL, vON; ${ROOM_GLSL}`,
  emissive: `{ vec2 q=vec2(abs(vON.x)>.5?vOL.z:vOL.x,vOL.y); vec2 cs=vec2(3.,4.), id=floor(q/cs), f=q-id*cs; float h=lnHash(id+floor(vOL.z*.07)); mrW=fwidth(q.x)+fwidth(q.y); if(abs(vON.y)<.5&&h>.3&&f.y>.4&&f.y<3.2){ vec3 V=normalize(vWP-cameraPosition), T=abs(vON.x)>.5?vec3(0,0,1):vec3(1,0,0); totalEmissiveRadiance+=mrRoom(vec2(f.x,f.y-.4),vec2(3.,2.8),4.,vec3(dot(V,T),V.y,max(-dot(V,vON),.05)),h)*(.5+1.1*uNight); } }`,
});
const bladeMat = patch(new THREE.MeshStandardMaterial({ color: 0xe9e2d6, roughness: .34, metalness: .35, side: THREE.DoubleSide }), 'marina-chblade', {
  vPars: 'varying vec3 vOL; varying vec2 vQ;', vertex: 'vOL=position; vQ=uv;', fPars: 'varying vec3 vOL; varying vec2 vQ;',
  color: '{ float w=fwidth(vOL.y)+1e-4, f=abs(fract(vOL.y/2.)-.5)*2.; diffuseColor.rgb*=1.-.45*smoothstep(.05+w,.03,f)*min(1.,.08/w); }',
  emissive: 'totalEmissiveRadiance+=vec3(1.,.62,.30)*smoothstep(.90,.97,vQ.x)*(.10+2.6*uNight+.3*lnArt(vWP))+diffuseColor.rgb*uSkyAmb*.10;' });

// The net: champagne metal, dark enough to read as a cage of fine lines against the lit air
const netMat = patch(new THREE.MeshStandardMaterial({ color: 0x3b2817, roughness: .40, metalness: .55 }), 'marina-chnet', { emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.12);' });
/** A flat ring-shaped floor following the outline at height y, with a square hole for the lift. */
function plate(y, R, th, hole, seg = 30) {
  const sh = new THREE.Shape(); for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, q = R(a); i ? sh.lineTo(Math.cos(a) * q, -Math.sin(a) * q) : sh.moveTo(q, 0); } sh.closePath();
  if (hole) { const [x, z, h] = hole, p = new THREE.Path(); p.moveTo(x - h, -z - h); p.lineTo(x - h, -z + h); p.lineTo(x + h, -z + h); p.lineTo(x + h, -z - h); p.closePath(); sh.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, y - th, 0); return g;
}

export function createChandelier(ctx, walk) {
  const pivot = new THREE.Group(), g = new THREE.Group(); pivot.add(g); ctx.scene.add(pivot);
  const b = new Batch(), Y = y => y - CH.pivot, mass = [], LX = 1.6, LZ = CH.z, P = 1.55, hole = [LX, LZ, P + .1], pt = (y, a, k = 1, d = 0) => { const q = rad(y, a) * k + d; return [Math.cos(a) * q, Y(y), Math.sin(a) * q]; };
  // floors
  for (let y = 396; y > 274; y -= S) { b.geo(slabMat, plate(Y(y), a => rad(y, a) - .25, .34, hole)); const R = radius(y); mass.push([Math.PI * R * R * S, CH.pivot - y]); }
  // the net: rings of nodes every two storeys, each turned half a step, so the glass falls into tall triangles
  const N = 20, rows = []; for (let y = 398; y > 270; y -= 8) rows.push(y); rows.push(270.2);
  const gp = [], gu = [], node = (i, j) => { const y = rows[j], a = (i + (j & 1) * .5) / N * Math.PI * 2; return { p: pt(y, a), u: a * 14 }; };
  const tri = (A, B, C) => { gp.push(...A.p, ...B.p, ...C.p); gu.push(A.u, 0, B.u, 0, C.u, 0); };
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < N; i++) { const A = node(i, j), B = node(i + 1, j), C = node(j & 1 ? i + 1 : i, j + 1), D = node((j & 1 ? i + 1 : i) + 1, j + 1); tri(A, C, B); tri(B, C, D); const r = .23 - .07 * j / rows.length; b.bar(netMat, A.p, C.p, r, 5); b.bar(netMat, B.p, C.p, r, 5); if (j % 2 === 0) b.bar(netMat, A.p, B.p, r * .8, 4); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gm.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gm.computeVertexNormals();
  // three blades wound round the tower, widest at its belly
  for (let k = 0; k < 3; k++) { const Pb = [], Ub = [], Ib = [], n = 44; for (let i = 0; i <= n; i++) { const t = i / n, y = 402 - t * 129, a = turn(y) + k * 2.0944, w = .35 + 3.7 * Math.pow(Math.max(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0), .8); for (const e of [0, 1]) { Pb.push(...pt(y, a + e * .06, 1, .15 + e * w)); Ub.push(e, t); } if (i < n) { const o = i * 2; Ib.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(Pb, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(Ub, 2)); q.setIndex(Ib); q.computeVertexNormals(); b.geo(bladeMat, q); }
  // service core beside the lift
  b.box(coreMat, -6.4, -2.2, Y(300), Y(408), -3.2, 3.2); b.box(coreMat, -4.4, -2.2, Y(284), Y(300), -2, 2);
  // sky lobby at the root, open to the nave, under a shallow roof
  const ring = R => () => R; b.geo(slabMat, plate(Y(400), ring(12.9), .6, hole, 40)); b.geo(M.paving, plate(Y(400) + .03, ring(12.7), .03, hole, 40)); b.geo(slabMat, plate(Y(408), ring(11), .5, null, 40)); b.geo(M.metalLight, plate(Y(408.2), ring(11.6), .2, null, 40));
  for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, c = (i + 1) / 32 * Math.PI * 2; if (Math.abs(Math.sin((a + c) / 2)) < .32 && Math.cos(a) > 0) continue; const A = [Math.cos(a) * 12.5, 0, Math.sin(a) * 12.5], B = [Math.cos(c) * 12.5, 0, Math.sin(c) * 12.5], at = (q, h) => [q[0], Y(400) + h, q[2]]; b.bar(M.metalLight, at(A, 1.15), at(B, 1.15), .035, 5); b.bar(M.metalDark, at(A, .06), at(B, .06), .04, 4); const gl = new THREE.PlaneGeometry(2 * 12.5 * Math.sin(Math.PI / 32), 1.05); gl.rotateY(-(a + c) / 2 + Math.PI / 2); gl.translate((A[0] + B[0]) / 2, Y(400) + .6, (A[2] + B[2]) / 2); b.geo(M.glassRail, gl); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + .35; b.bar(M.metalLight, [Math.cos(a) * 9.4, Y(400), Math.sin(a) * 9.4], [Math.cos(a) * 9.4, Y(408), Math.sin(a) * 9.4], .16, 8); }
  for (const [x, z] of [[4, 7], [4, -7], [-8.6, 5.4], [-8.6, -5.4]]) { b.box(M.timber, x - 1.2, x + 1.2, Y(400) + .32, Y(400) + .42, z - .3, z + .3); b.box(M.metalDark, x - 1, x + 1, Y(400), Y(400) + .32, z - .2, z + .2); }
  // hung from three ribs: a mast to the middle one, raking stays to its neighbours
  b.bar(M.metalLight, [0, Y(408), 0], [0, Y(446), 0], 1.1, 10); for (const s of [-1, 1]) for (const e of [-1, 1]) { b.bar(M.metalLight, [s * 8.5, Y(408), e * 4], [s * 23.5, Y(450), e * 2.4], .34, 7); b.bar(M.metalLight, [s * 3, Y(408), e * 9.6], [s * .8, Y(448), e * 5], .30, 7); }
  // lift shaft: four fine posts and a hoop on every floor
  for (const x of [LX - P, LX + P]) for (const z of [LZ - P, LZ + P]) b.box(M.metalLight, x - .06, x + .06, Y(274), Y(404), z - .06, z + .06);
  for (let y = 276; y < 404; y += 4) for (const q of [-P, P]) { b.box(M.metalLight, LX - P, LX + P, Y(y) - .05, Y(y) + .05, LZ + q - .04, LZ + q + .04); b.box(M.metalLight, LX + q - .04, LX + q + .04, Y(y) - .05, Y(y) + .05, LZ - P, LZ + P); }
  // lamp room: a glass floor on a spider of steel, a brass ring and a ring of light
  b.geo(M.glassClear, plate(Y(CH.tip) + .07, ring(5), .05, null, 32)); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; b.bar(M.metalLight, [Math.cos(a) * .5, Y(CH.tip) - .05, Math.sin(a) * .5], [Math.cos(a) * 5.1, Y(CH.tip) - .05, Math.sin(a) * 5.1], .05, 4); }
  for (const [R, y, t, m] of [[5.15, 270, .16, M.bronze], [2.6, 269.95, .05, M.metalLight], [4.75, 271.15, .035, M.metalLight], [5.3, 275.2, .10, M.lamp], [5.05, 269.8, .06, M.lamp]]) { const q = new THREE.TorusGeometry(R, t, 6, 40); q.rotateX(Math.PI / 2); q.translate(0, Y(y), 0); b.geo(m, q); }
  addMeshes(g, b.meshes().map(m => ({ ...m, cast: m.material === slabMat || m.material === bladeMat })));
  for (const [m, o] of [[tintMat, 5], [glowMat, 6]]) { const q = new THREE.Mesh(gm, m); q.renderOrder = o; q.castShadow = q.receiveShadow = false; q.raycast = () => {}; g.add(q); }
  // cabin
  const cb = new Batch(); cb.box(M.glassClear, -1.35, 1.35, 0, .06, -1.35, 1.35); cb.box(M.metalDark, -1.4, 1.4, 2.5, 2.62, -1.4, 1.4); cb.box(M.lamp, -.8, .8, 2.47, 2.5, -.05, .05); for (const x of [-1.38, 1.38]) for (const z of [-1.38, 1.38]) cb.box(M.metalDark, x - .04, x + .04, -.08, 2.5, z - .04, z + .04);
  for (const q of [-1.38, 1.38]) { cb.box(M.metalDark, -1.4, 1.4, -.08, 0, q - .04, q + .04); cb.box(M.metalDark, q - .04, q + .04, -.08, 0, -1.4, 1.4); cb.box(M.metalLight, -1.4, 1.4, 1.02, 1.07, q - .03, q + .03); cb.box(M.metalLight, q - .03, q + .03, 1.02, 1.07, -1.4, 1.4); }
  const cabin = addMeshes(new THREE.Group(), cb.meshes()); cabin.position.set(LX, Y(400), LZ); g.add(cabin);

  // walking at the root (it hardly moves there)
  const X = CH.X; walk.floor(X - 11.6, X + 14, -4.6, 4.6, 400); walk.floor(X - 8.4, X + 8.4, -9.2, 9.2, 400);
  walk.wall(X - 6.4, X - 2.2, 400, 408, -3.2, 3.2); walk.wall(X + LX - 1.6, X + LX + 1.6, 400, 403, LZ - 1.6, LZ + 1.6); walk.wall(X - 13, X - 11.6, 400, 402, -10, 10);
  for (const s of [-1, 1]) { walk.wall(X - 13, X + 13, 400, 402, s * 9.2, s * 11); for (const e of [-1, 1]) walk.wall(X + e * 8.4, X + e * 13, 400, 402, s * 4.8, s * 11); }

  // Physical pendulum: T = 2 pi sqrt(I / (m g d)) with the real distribution of volume below the pivot
  let m = 0, md = 0, I = 0; for (const [V, d] of mass) { m += V; md += V * d; I += V * (d * d + 24); } const omega = Math.sqrt(9.81 * md / I), period = 2 * Math.PI / omega, L = CH.pivot - CH.tip;
  const st = { period, amp: .03, phase: 0, tipX: 0, tipZ: 0, cab: 400, goal: 400, v: 0, riding: false };
  const api = {
    group: pivot, cabin, state: st, period,
    /** Sway of a point y metres up, in metres from rest. */
    offset: y => ({ x: st.tipX * (CH.pivot - y) / L, z: st.tipZ * (CH.pivot - y) / L }),
    update(dt) {
      const w = ctx.climate?.gust ?? ctx.climate?.wind ?? 4, wind = typeof w === 'number' ? w : 4;
      const target = .02 + 1.7 * Math.pow(Math.min(wind, 45) / 32, 2.2); st.amp += (target - st.amp) * (1 - Math.exp(-dt / 25)); st.phase += omega * dt;   // resonant build-up takes about a minute
      const lean = .35 * st.amp; st.tipZ = st.amp * Math.sin(st.phase); st.tipX = lean + .55 * st.amp * Math.sin(st.phase * 1.017 + 1.1);
      pivot.position.set(ctx.rx(CH.X), CH.pivot, 0); pivot.rotation.set(-st.tipZ / L, 0, st.tipX / L);
      const d = st.goal - st.cab; if (Math.abs(d) > .002) { const vmax = 5, want = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * 1.1 * Math.abs(d))); st.v += Math.max(-1.4 * dt, Math.min(1.4 * dt, want - st.v)); if (Math.abs(want) < Math.abs(st.v)) st.v = want; st.cab += st.v * dt; if (Math.abs(st.goal - st.cab) < .01) { st.cab = st.goal; st.v = 0; } } else st.v = 0;
      cabin.position.y = Y(st.cab);
    },
  };
  const P0 = { x: X + LX, z: LZ };
  const small = { dx0: -1.1, dx1: 1.1, dz0: -1.1, dz1: 1.1 }, wide = { dx0: -LX - 3.4, dx1: 3.4 - LX, dz0: -3.4, dz1: 3.4 };
  const vehicle = { name: 'chandelier lift', walk: small, pose() { const o = api.offset(st.cab); return { X: P0.x + o.x, y: st.cab + (st.cab < CH.tip + .2 ? .08 : .06), z: P0.z + o.z }; },
    step(dt, p) { const down = st.cab <= CH.tip + .02; this.walk = down ? wide : small; const at = Math.round(st.cab);
      if (st.goal === CH.root && st.cab >= CH.root - .02) { p.dismount(X + LX, 400, LZ - 2.6); ctx.ui.trip?.(null); st.riding = false; return; }
      const cm = Math.hypot(st.tipX, st.tipZ) * 100; this.t = (this.t || 0) + dt; if (this.t > .25) { this.t = 0; ctx.ui.trip?.({ title: down ? 'Lamp room, 270 m above the water' : 'Lantern lift', detail: `${at} m up. Swinging ${cm < 10 ? cm.toFixed(0) : Math.round(cm)} cm, one swing every ${period.toFixed(0)} s`, progress: (CH.root - st.cab) / L * (CH.pivot - CH.tip) / (CH.root - CH.tip), actions: down ? [{ label: 'Go back up', act: () => go(CH.root) }] : st.goal === CH.tip ? [{ label: 'Go back up', act: () => go(CH.root) }] : [] }); } },
    eject() { st.riding = false; st.goal = CH.root; st.cab = CH.root; ctx.ui.trip?.(null); } };
  const go = y => { st.goal = y; const p = ctx.player, q = vehicle.pose(); if (p.off) { p.off.x = Math.max(-1.1, Math.min(1.1, p.off.x)); p.off.z = Math.max(-1.1, Math.min(1.1, p.off.z)); } };
  /** Board the lift; pod = true starts at the tip. */
  api.ride = (pod = false) => { st.riding = true; if (pod) st.cab = CH.tip; st.goal = CH.tip; const p = ctx.player, q = vehicle.pose(); p.X = q.X; p.y = q.y; p.z = q.z; vehicle.walk = small; vehicle.t = 1; p.mount(vehicle); };
  api.interactables = p => st.riding ? (st.cab <= CH.tip + .02 ? [{ X: p.X, y: p.y, z: p.z, r: 5, label: 'Take the glass lift back up', act: () => go(CH.root) }] : []) : [{ X: P0.x, y: 400, z: LZ - 2.2, r: 3.4, label: 'Ride the glass lift down to the viewing pod', act: () => api.ride() }];
  return api;
}

/** Skybridge from level 4 of bay 3 to the sky lobby (static): a slim blade hung from the ribs it passes. */
export function buildSkybridge(walk) {
  const list = [new Batch(), new Batch(), new Batch()], y = 400, x0 = CH.X + 12.6, x1 = 350, bays = [[x0, 70], [70, 210], [210, 336]];
  bays.forEach(([a, c], i) => { const b = list[i], o = i * 140, A = a - o, C = c - o;
    b.box(M.paving, A, C, y - .2, y, -3.4, 3.4); b.box(M.timber, A, C, y - .34, y - .2, -3.4, 3.4); b.box(M.metalDark, A, C, y - 1.9, y - .34, -.5, .5);
    for (const s of [-1, 1]) { b.box(M.stone, A, C, y - .7, y + .12, s * 3.4, s * 3.75); b.rail(M, A, C, s * 3.3, s * 3.3, y, 1.25); b.box(M.lamp, A, C, y + .02, y + .05, s * 3.18, s * 3.23); }
    for (let x = Math.ceil(a / 4) * 4; x < c; x += 4) { const q = x - o; for (const s of [-1, 1]) b.bar(M.metalLight, [q, y - .5, s * 3.5], [q, y - 1.8, s * .4], .07, 4); } });
  // two stays from every rib, fanning out along the deck
  for (let X = 54; X < 340; X += 24) for (const s of [-1, 1]) { let yt = 470; while (yt > 412 && half(X, yt) < 5) yt -= 2; const i = Math.min(2, Math.round(X / 140)), o = i * 140; for (const d of [-9, -3, 3, 9]) if (X + d > x0 + 1 && X + d < 334) list[i].bar(M.metalLight, [X + d - o, y, s * 3.6], [X - o, yt, s * (half(X, yt) + .6)], .055, 4); }
  // cross gallery joining both boulevards
  const b = list[2], o = 280; b.box(M.sandConcrete, 336 - o, 350 - o, y - 2.4, y - .25, -46, 46); b.box(M.paving, 336 - o, 350 - o, y - .25, y, -46, 46); b.box(M.timber, 336 - o, 350 - o, y - 2.5, y - 2.4, -46, 46);
  b.rail(M, 336.2 - o, 336.2 - o, -45.2, -3.6, y); b.rail(M, 336.2 - o, 336.2 - o, 3.6, 45.2, y); b.rail(M, 349.7 - o, 349.7 - o, -26, 26, y);
  walk.floor(x0 - 1, 337, -3.1, 3.1, y); walk.floor(336.4, 349.4, -46, 46, y); walk.floor(349, 351, -46, -26.4, y); walk.floor(349, 351, 26.4, 46, y);
  return list;
}
