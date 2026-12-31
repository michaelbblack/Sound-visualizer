// The Chandelier: two emerald glass towers hanging from the gateway head, a pendulum you can ride.
import * as THREE from 'three';
import { M } from '../materials.js';
import { patch, shaderMaterial } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { Batch, addMeshes, ROOM_GLSL } from './marina-kit.js';

export const CH = { X: 30, root: 400, tip: 270, z: 19, pivot: 404 };
const S = 4;                                         // storey height
// Width of a tower at height y: nearly full for most of its length, then two small tip blocks
const width = y => y > 300 ? 24 : y > 287 ? 21.5 : y > 278 ? 12.5 : 8;

/* Emerald glass takes two order-independent passes: panes multiply what is behind them, then add reflections and glow. */
const VP = /* glsl */`varying vec3 vWP, vN, vL; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vL=position; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
// One pane, the same for both passes: k 0 clear .. 1 emerald .. 2 nearly opaque, h a shade, ml mullions 1 m apart
const PANE = /* glsl */`
  struct Pane { float k, h, ml, ledge; };
  Pane pane(vec3 L, vec3 n){ vec2 q=vec2(abs(n.x)>.5?L.z:L.x,L.y); float f=floor(L.z*.07)*3.+floor(L.x*.07); Pane p; vec2 id=floor(q/vec2(2.,4.)), big=floor(q/vec2(6.,12.));
    float a=lnHash(id+f), b=lnHash(big+f+11.); p.h=lnHash(id+f+5.)*.35+b*.65; p.k=1.+.45*(b-.5); if(a<.07||b<.06) p.k=.12; else if(a>.90) p.k=1.9;
    vec2 px=vec2(fwidth(q.x),fwidth(q.y))+1e-4, d=vec2(abs(fract(q.x+.5)-.5),abs(fract(q.y/4.+.5)-.5)*4.);
    p.ml=smoothstep(.03+px.x,.03,d.x)*min(1.,.07/px.x); p.ledge=smoothstep(.16+px.y,.16,d.y)*min(1.,.36/px.y); return p; }`;
const tintMat = shaderMaterial({ vertexShader: VP, fragmentShader: PANE + /* glsl */`varying vec3 vWP,vN,vL;
  void main(){ float d=distance(cameraPosition,vWP); vec3 V=(vWP-cameraPosition)/d; float c=abs(dot(V,normalize(vN))); float path=1./max(sqrt(1.-(1.-c*c)*.43),.3);
    Pane p=pane(vL,vN); float low=smoothstep(-20.,-125.,vL.y);                     // deeper towards the root, yellower towards the low sun
    vec3 g=mix(vec3(.15,.67,.48),vec3(.38,.87,.69),p.h*.75+.25*low); g=mix(g,vec3(.31,.86,.52),low*.5*smoothstep(.55,.05,uSunDir.y));
    vec3 t=pow(g,vec3(path*p.k)); t*=1.-.9*pow(1.-c,5.); t*=1.-.72*max(p.ml,p.ledge*.8);
    float hz=1.-exp(-d*mix(1./26000.,1./2600.,uInside)); gl_FragColor=vec4(mix(t,vec3(1.),hz),1.); }`,
  side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
const glowMat = shaderMaterial({ vertexShader: VP, fragmentShader: PANE + /* glsl */`varying vec3 vWP,vN,vL;
  void main(){ float d=distance(cameraPosition,vWP); vec3 V=(vWP-cameraPosition)/d, N=normalize(vN); if(dot(N,V)>0.) N=-N; float c=-dot(V,N); Pane p=pane(vL,vN);
    N=normalize(N+(vec3(p.h,fract(p.h*7.3),fract(p.h*17.7))-.5)*.03);
    vec3 R=reflect(V,N), e=lnCanyonEnv(vWP,R,lineSky(R)); float F=.045+.955*pow(1.-c,5.);
    float sp=pow(max(dot(R,uSunDir),0.),1800.)*60.;
    // light scattered in the glass: backlit panes shine and turn yellow-green, sunlit fronts glow emerald
    float fwd=pow(max(dot(V,uSunDir),0.),3.); vec3 hue=mix(vec3(.028,.58,.35),vec3(.10,.60,.22),fwd*.8);
    vec3 g=hue*(.14+.85*p.h*p.h)*min(p.k*1.6,1.)*(p.k>1.6?.3:1.)*(uSkyAmb*.020+uSunColor*(.0012+.018*fwd+.055*max(-uSunDir.x,0.)*(.35+abs(dot(N,uSunDir)))*(1.-fwd))+uSkyAmb*.03+vec3(.004)+uNight*vec3(.11));
    float bar=max(p.ml,p.ledge*.8); vec3 col=e*F*(1.-.6*bar)+uSunColor*sp*F*.4+g*(1.-.85*bar); float hz=1.-exp(-d*mix(1./26000.,1./2600.,uInside)); gl_FragColor=vec4(col*(1.-hz),1.); }`,
  side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
// Floors: slabs with near-black edges, warm light strips on the ceilings
const slabMat = patch(new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: .7 }), 'marina-chslab', {
  vPars: 'varying vec3 vOL, vON;', vertex: 'vOL=position; vON=normal;', fPars: 'varying vec3 vOL, vON;',
  color: 'if(vON.y>.5) diffuseColor.rgb=mix(vec3(.22,.15,.09),vec3(.28,.19,.12),lnHash(floor(vOL.xz*vec2(4.,.4)))); else if(vON.y>-.5) diffuseColor.rgb=vec3(.018,.024,.022); else diffuseColor.rgb*=.35;',
  emissive: 'if(vON.y<-.5){ float w=fwidth(vOL.x)+1e-3; float s=smoothstep(.09+w,.07,abs(fract(vOL.x/3.)-.5)*3.)*min(1.,.18/w); totalEmissiveRadiance+=vec3(1.,.74,.42)*(.03+s*1.3)*(.35+1.4*uNight); } ',
});
const coreMat = patch(new THREE.MeshStandardMaterial({ color: 0x161a19, roughness: .5, metalness: .4 }), 'marina-chcore', {
  vPars: 'varying vec3 vOL, vON;', vertex: 'vOL=position; vON=normal;', fPars: `varying vec3 vOL, vON; ${ROOM_GLSL}`,
  emissive: `{ vec2 q=vec2(abs(vON.x)>.5?vOL.z:vOL.x,vOL.y); vec2 cs=vec2(3.,4.), id=floor(q/cs), f=q-id*cs; float h=lnHash(id+floor(vOL.z*.07)); mrW=fwidth(q.x)+fwidth(q.y); if(abs(vON.y)<.5&&h>.3&&f.y>.4&&f.y<3.2){ vec3 V=normalize(vWP-cameraPosition), T=abs(vON.x)>.5?vec3(0,0,1):vec3(1,0,0); totalEmissiveRadiance+=mrRoom(vec2(f.x,f.y-.4),vec2(3.,2.8),4.,vec3(dot(V,T),V.y,max(-dot(V,vON),.05)),h)*(.5+1.1*uNight); } }`,
});

export function createChandelier(ctx, walk) {
  const pivot = new THREE.Group(), g = new THREE.Group(); pivot.add(g); ctx.scene.add(pivot);
  const r = rng(301, 9), b = new Batch(), glass = new Batch(), Y = y => y - CH.pivot, frame = M.metalDark, mass = [];
  // floors leave a hole for the glass lift in the south tower
  const LX = 1.6, LZ = CH.z, P = 1.55, q0 = P + .1;
  const slab = (x0, x1, y, z0, z1) => { const put = (a, c, d, e) => { if (c > a && e > d) b.box(slabMat, a, c, Y(y) - .32, Y(y), d, e); };
    if (y > 405 || x1 < LX - q0 || x0 > LX + q0 || z1 < LZ - q0 || z0 > LZ + q0) return put(x0, x1, z0, z1);
    put(x0, LX - q0, z0, z1); put(LX + q0, x1, z0, z1); put(LX - q0, LX + q0, z0, LZ - q0); put(LX - q0, LX + q0, LZ + q0, z1); };
  // A glass box with a dark frame and its floors, all in pivot coordinates
  const cell = (x0, x1, y0, y1, z0, z1, floors = true) => {
    const e = .012; const bx = new THREE.BoxGeometry(x1 - x0 - e, y1 - y0 - e, z1 - z0 - e); bx.translate((x0 + x1) / 2, Y((y0 + y1) / 2), (z0 + z1) / 2); if (y0 <= CH.tip) bx.setIndex([...bx.index.array].filter((_, i) => i < 12 || i >= 24));   // the pod floor is clear glass
    glass.geo('g', bx);
    const t = .13; for (const x of [x0, x1]) for (const z of [z0, z1]) b.box(frame, x - t, x + t, Y(y0), Y(y1), z - t, z + t);
    for (const y of [y0, y1]) { for (const z of [z0, z1]) b.box(frame, x0, x1, Y(y) - t, Y(y) + t, z - t, z + t); for (const x of [x0, x1]) b.box(frame, x - t, x + t, Y(y) - t, Y(y) + t, z0, z1); }
    for (let y = Math.ceil(y0 / S) * S; y < y1 - .1; y += S) { if (floors && y > CH.tip && !(y === 404 && x1 - x0 > 12)) slab(x0 + .25, x1 - .25, y, z0 + .25, z1 - .25);
    }   // floor lines and mullions are drawn on the glass
    const V = (x1 - x0) * (y1 - y0) * (z1 - z0); mass.push([V, CH.pivot - (y0 + y1) / 2]);
  };
  for (const s of [-1, 1]) {
    let y = 412, n = s > 0 ? 1 : 0; const zc = s * CH.z, shift = [0, 1.7, -.9, 1.2, -1.8, .6, 1.9, -1.4];
    // groups of three to five floors, each pushed a little to one side: a ragged outline, not a cone
    while (y > CH.tip + 1) {
      const left = y - CH.tip; let h = y > 284 ? r.pick([12, 16, 16, 20]) : 8; if (y === 412) h = 16; if (y > 286 && y - h < 286) h = Math.max(8, y - 286); if (left - h < 6) h = left; h = Math.max(S, Math.round(h / S) * S); const y0 = Math.max(CH.tip, y - h), tip = y0 < 284;
      const hw = width((y + y0) / 2) / 2, za = Math.min(12, hw), ox = tip ? 0 : shift[n++ % 8], out = tip ? 0 : r.range(0, 2.4);
      cell(ox - hw, ox + hw, y0, y, Math.min(zc - s * za, zc + s * (za + out)), Math.max(zc - s * za, zc + s * (za + out)));
      // smaller boxes riding on the outline
      if (!tip) for (const [dx, dz] of [[1, 0], [-1, 0], [0, s], [1, s], [-1, s]]) if (r.chance(.66)) {
        const bw = r.range(5, 11), d = r.range(1.4, 3), hh = r.pick([4, 8, 8, 12]), yb = y0 + r.pick([-4, 0, 4, 8]); if (yb < 288) continue;
        const cx = dx ? dx * (hw + d / 2 - .3) : r.range(-hw + bw / 2, hw - bw / 2), cz = dz ? s * (za + out + d / 2 - .3) : s * r.range(-za + bw / 2, za - bw / 2), lx = dx ? d : bw, lz = dz ? d : bw;
        cell(ox + cx - lx / 2, ox + cx + lx / 2, yb, Math.min(yb + hh, 412), zc + cz - lz / 2, zc + cz + lz / 2, false);
      }
      y = y0;
    }
    // service core inside, tapering with the tower; the south tower has the glass lift shaft instead beside it
    b.box(coreMat, -4, -.5 - 1.6, Y(290), Y(412), zc - 3.5, zc + 3.5); b.box(coreMat, -3, -2.1, Y(280), Y(290), zc - 2, zc + 2);
    // hangers up into the head
    for (const x of [-9, 0, 9]) for (const z of [-8, 8]) b.box(frame, x - .5, x + .5, Y(404), Y(440), zc + z - .5, zc + z + .5);
    for (let y = 412; y < 430; y += 6) b.box(frame, -10, 10, Y(y), Y(y) + .8, zc - 9, zc + 9);
  }
  // sky lobby and link floors between the towers
  b.box(slabMat, -12, 12, Y(400) - .5, Y(400), -8, 8); b.box(M.paving, -11.8, 13, Y(400), Y(400) + .03, -7.5, 7.5); b.box(slabMat, -12, 12, Y(407.6), Y(408), -8, 8);
  for (const s of [-1, 1]) b.box(M.paving, -10.4, 10.4, Y(400), Y(400) + .03, s * 8.2, s * 29);
  for (const [y, a, c, h] of [[380, -8, 8, 12], [360, -9, 6, 4], [348, -5, 7, 4]]) { cell(a, c, y, y + h, -7.6, 7.6); b.box(slabMat, a + .2, c - .2, Y(y) - .3, Y(y), -7.6, 7.6); }
  // lobby furniture: benches, planters, a reception desk, lamps
  for (const z of [-22, -15, 15.5, 23]) for (const x of [6, -7.5]) { b.box(M.timber, x - 1.2, x + 1.2, Y(400) + .32, Y(400) + .42, z - .3, z + .3); b.box(M.metalDark, x - 1, x + 1, Y(400), Y(400) + .32, z - .2, z + .2); }
  b.box(M.bronze, -11, -9.8, Y(400), Y(401.05), -3, 3); for (const x of [-8, 0, 8]) b.box(M.lamp, x - .06, x + .06, Y(407.4), Y(407.55), -7, 7);
  // glass lift shaft in the south tower, from the lobby to the viewing pod
  for (const x of [LX - P, LX + P]) for (const z of [LZ - P, LZ + P]) b.box(M.metalLight, x - .06, x + .06, Y(274), Y(404), z - .06, z + .06);
  for (let y = 276; y < 404; y += 4) for (const q of [-P, P]) { b.box(M.metalLight, LX - P, LX + P, Y(y) - .05, Y(y) + .05, LZ + q - .04, LZ + q + .04); b.box(M.metalLight, LX + q - .04, LX + q + .04, Y(y) - .05, Y(y) + .05, LZ - P, LZ + P); }
  // pod: a glass floor on a fine frame, with a bench and a ring of light
  b.box(M.glassClear, -3.9, 3.9, Y(CH.tip) + .02, Y(CH.tip) + .07, LZ - 3.9, LZ + 3.9); for (let q = -3.9; q <= 3.91; q += 1.95) { b.box(M.metalLight, q - .035, q + .035, Y(CH.tip) - .08, Y(CH.tip) + .02, LZ - 3.9, LZ + 3.9); b.box(M.metalLight, -3.9, 3.9, Y(CH.tip) - .08, Y(CH.tip) + .02, LZ + q - .035, LZ + q + .035); }
  b.rail(M, -3.7, 3.7, LZ - 3.7, LZ - 3.7, Y(CH.tip) + .07); b.rail(M, -3.7, 3.7, LZ + 3.7, LZ + 3.7, Y(CH.tip) + .07); b.rail(M, -3.7, -3.7, LZ - 3.7, LZ + 3.7, Y(CH.tip) + .07); b.rail(M, 3.7, 3.7, LZ - 3.7, LZ + 3.7, Y(CH.tip) + .07);
  addMeshes(g, b.meshes());
  const gm = glass.meshes()[0].geometry; for (const [m, o] of [[tintMat, 5], [glowMat, 6]]) { const q = new THREE.Mesh(gm, m); q.renderOrder = o; q.castShadow = q.receiveShadow = false; q.raycast = () => {}; g.add(q); }
  // cabin
  const cb = new Batch(); cb.box(M.glassClear, -1.35, 1.35, 0, .06, -1.35, 1.35); cb.box(M.metalDark, -1.4, 1.4, 2.5, 2.62, -1.4, 1.4); cb.box(M.lamp, -.8, .8, 2.47, 2.5, -.05, .05); for (const x of [-1.38, 1.38]) for (const z of [-1.38, 1.38]) cb.box(M.metalDark, x - .04, x + .04, -.08, 2.5, z - .04, z + .04);
  for (const q of [-1.38, 1.38]) { cb.box(M.metalDark, -1.4, 1.4, -.08, 0, q - .04, q + .04); cb.box(M.metalDark, q - .04, q + .04, -.08, 0, -1.4, 1.4); cb.box(M.metalLight, -1.4, 1.4, 1.02, 1.07, q - .03, q + .03); cb.box(M.metalLight, q - .03, q + .03, 1.02, 1.07, -1.4, 1.4); }
  const cabin = addMeshes(new THREE.Group(), cb.meshes()); cabin.position.set(LX, Y(400), LZ); g.add(cabin);

  // walking at the root (it hardly moves there)
  const X = CH.X; walk.floor(X - 12, X + 14, -7.6, 7.6, 400); walk.floor(X - 10.4, X + 10.4, -29, -7, 400); walk.floor(X - 10.4, X + 10.4, 7, 29, 400);
  for (const s of [-1, 1]) { walk.wall(X - 4, X - 2.1, 400, 412, s * 19 - 3.5, s * 19 + 3.5); walk.wall(X - 13, X + 13, 400, 402, s * 28.6, s * 31); walk.wall(X - 13, X - 10.4, 400, 402, s * 8, s * 31); walk.wall(X + 10.6, X + 13, 400, 402, s * 8, s * 31); }
  walk.wall(X - 13, X - 11.7, 400, 402, -8, 8); walk.wall(X + LX - 1.6, X + LX + 1.6, 400, 403, LZ - 1.6, LZ + 1.6);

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
      const cm = Math.hypot(st.tipX, st.tipZ) * 100; this.t = (this.t || 0) + dt; if (this.t > .25) { this.t = 0; ctx.ui.trip?.({ title: down ? 'Viewing pod, 270 m above the water' : 'Chandelier lift', detail: `${at} m up. Swinging ${cm < 10 ? cm.toFixed(0) : Math.round(cm)} cm, one swing every ${period.toFixed(0)} s`, progress: (CH.root - st.cab) / L * (CH.pivot - CH.tip) / (CH.root - CH.tip), actions: down ? [{ label: 'Go back up', act: () => go(CH.root) }] : st.goal === CH.tip ? [{ label: 'Go back up', act: () => go(CH.root) }] : [] }); } },
    eject() { st.riding = false; st.goal = CH.root; st.cab = CH.root; ctx.ui.trip?.(null); } };
  const go = y => { st.goal = y; const p = ctx.player, q = vehicle.pose(); if (p.off) { p.off.x = Math.max(-1.1, Math.min(1.1, p.off.x)); p.off.z = Math.max(-1.1, Math.min(1.1, p.off.z)); } };
  /** Board the lift; pod = true starts at the tip. */
  api.ride = (pod = false) => { st.riding = true; if (pod) st.cab = CH.tip; st.goal = CH.tip; const p = ctx.player, q = vehicle.pose(); p.X = q.X; p.y = q.y; p.z = q.z; vehicle.walk = small; vehicle.t = 1; p.mount(vehicle); };
  api.interactables = p => st.riding ? (st.cab <= CH.tip + .02 ? [{ X: p.X, y: p.y, z: p.z, r: 5, label: 'Take the glass lift back up', act: () => go(CH.root) }] : []) : [{ X: P0.x, y: 400, z: LZ - 2.2, r: 3.4, label: 'Ride the glass lift down to the viewing pod', act: () => api.ride() }];
  return api;
}

/** Skybridge from level 4 of bay 3 to the sky lobby (static). */
export function buildSkybridge(walk) {
  const list = [new Batch(), new Batch(), new Batch()], y = 400, x0 = CH.X + 13, x1 = 350, bays = [[x0, 70], [70, 210], [210, 336]];
  bays.forEach(([a, c], i) => { const b = list[i], o = i * 140, A = a - o, C = c - o;
    b.box(M.paving, A, C, y - .25, y, -3.6, 3.6); b.box(M.timber, A, C, y - .32, y - .25, -3.6, 3.6);
    for (const s of [-1, 1]) { b.box(M.metalLight, A, C, y - .5, y + .1, s * 3.6, s * 3.85); b.rail(M, A, C, s * 3.55, s * 3.55, y, 1.25); b.box(M.lamp, A, C, y + .02, y + .05, s * 3.42, s * 3.47); b.box(M.metalDark, A, C, y - 4.2, y - 3.8, s * 1.9, s * 2.3); }
    for (let x = Math.ceil(a / 7) * 7; x < c; x += 7) { const q = x - o; for (const s of [-1, 1]) { b.bar(M.metalLight, [q, y - .4, s * 3.5], [q + 3.5, y - 4, s * 2.1], .11, 5); if (x + 7 <= c) b.bar(M.metalLight, [q + 7, y - .4, s * 3.5], [q + 3.5, y - 4, s * 2.1], .11, 5); } b.box(M.metalDark, q - .1, q + .1, y - .7, y - .3, -3.6, 3.6); b.box(M.metalDark, q + 3.4, q + 3.6, y - 4.1, y - 3.9, -2, 2); }
  });
  // stays: rods from the head, then a fan from its inland edge
  for (let x = 56; x < 126; x += 14) for (const s of [-1, 1]) { const i = x < 70 ? 0 : 1; list[i].bar(M.metalLight, [x - i * 140, y, s * 3.75], [x - i * 140, y + 14, s * 3.75], .07, 5); }
  for (let k = 0; k < 8; k++) for (const s of [-1, 1]) { const X = 152 + k * 24, yt = 452 + k * 5; list[1].bar(M.metalLight, [X - 140, y, s * 3.75], [128 - 140, yt, s * (5 + k * .5)], .09, 5); }
  // cross gallery joining both boulevards
  const b = list[2], o = 280; b.box(M.sandConcrete, 336 - o, 350 - o, y - 2.4, y - .25, -46, 46); b.box(M.paving, 336 - o, 350 - o, y - .25, y, -46, 46); b.box(M.timber, 336 - o, 350 - o, y - 2.5, y - 2.4, -46, 46);
  b.rail(M, 336.2 - o, 336.2 - o, -45.2, -3.6, y); b.rail(M, 336.2 - o, 336.2 - o, 3.6, 45.2, y); b.rail(M, 349.7 - o, 349.7 - o, -26, 26, y);
  walk.floor(x0 - 1, 337, -3.3, 3.3, y); walk.floor(336.4, 349.4, -46, 46, y); walk.floor(349, 351, -46, -26.4, y); walk.floor(349, 351, 26.4, 46, y);
  return list;
}
