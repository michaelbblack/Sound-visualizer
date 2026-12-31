// Park district, grass underfoot: one patch of separate blades and clover that follows the
// visitor. Each blade keeps its place on the lawn; the patch only decides which ones exist.
// Height and thinning come from a small map of the lawn made once from the same functions
// the floor uses.
import * as THREE from 'three';
import { patch, U } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { OPEN } from './hero-park-mat.js';

const A0 = -70, A1 = 350, Z0 = 44, Z1 = 98, STEP = .5;
export function createBlades(ctx, X0, height, cover) {
  if (ctx.q.name === 'low') return { update() {} };
  const nx = (A1 - A0) / STEP, nz = (Z1 - Z0) / STEP, d = new Float32Array(nx * nz * 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = A0 + (i + .5) * STEP, z = Z0 + (j + .5) * STEP, k = (j * nx + i) * 2; d[k] = height(a, z); d[k + 1] = cover(a, z); }
  const map = new THREE.DataTexture(d, nx, nz, THREE.RGFormat, THREE.FloatType); map.minFilter = map.magFilter = THREE.NearestFilter; map.needsUpdate = true;
  const R = ctx.q.name === 'high' ? 11 : 8, n = ctx.q.name === 'high' ? 64000 : 24000, r = rng(77, 5);
  // position: x offset across the blade (-1, 1) or tip, height share; aO: home x, z in a tile 2R wide, turn, kind
  const V = [], H = [], I = []; for (let i = 0; i < n; i++) { const hx = r() * 2 * R, hz = r() * 2 * R, turn = r(), kind = r(), k = V.length / 3; for (const [s, h] of [[-1, 0], [1, 0], [.35, 1]]) { V.push(s, h, 0); H.push(hx, hz, turn, kind); } I.push(k, k + 1, k + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(V.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aO', new THREE.Float32BufferAttribute(H, 4)); g.setIndex(I);
  const uAt = { value: new THREE.Vector3() };
  const m = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7, side: THREE.DoubleSide }), 'park-blades', {
    uniforms: { tLawn: { value: map }, uAt },
    vPars: 'attribute vec4 aO; uniform sampler2D tLawn; uniform vec3 uAt,uWind; uniform float uOriginX,uTime; varying vec4 vB;',
    vertex: /* glsl */`{ float R=${R.toFixed(1)}; vec2 c=vec2(uAt.x+uOriginX-${X0.toFixed(1)},uAt.z), h=c+mod(aO.xy-c+R,2.*R)-R; vec2 uv=(h-vec2(${A0.toFixed(1)},${Z0.toFixed(1)}))/vec2(${(A1 - A0).toFixed(1)},${(Z1 - Z0).toFixed(1)});
      vec2 q=uv*vec2(${nx.toFixed(1)},${nz.toFixed(1)})-.5, f=fract(q); ivec2 i=ivec2(floor(q)); vec2 t0=texelFetch(tLawn,i,0).rg,t1=texelFetch(tLawn,i+ivec2(1,0),0).rg,t2=texelFetch(tLawn,i+ivec2(0,1),0).rg,t3=texelFetch(tLawn,i+ivec2(1,1),0).rg; vec2 t=mix(mix(t0,t1,f.x),mix(t2,t3,f.x),f.y);
      float on=step(aO.w*.96+.02,t.y)*smoothstep(R,R*.72,distance(h,c))*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
      float k=fract(aO.w*57.31), tall=mix(.05,.15,k*k)*(.6+.7*t.y), wide=mix(.0045,.0085,fract(aO.z*31.7)); if(k<.10){ tall*=.55; wide*=3.6; } // clover
      wide*=1.+.22*distance(h,c); float an=aO.z*6.2832; vec2 dr=vec2(cos(an),sin(an)), le=vec2(cos(an*3.7),sin(an*3.7));
      float s=clamp(length(uWind.xz)/22.,.03,1.); vec2 bend=le*tall*(.25+.5*fract(aO.z*9.1))+normalize(uWind.xz+1e-3)*tall*s*(.5+.5*sin(uTime*2.6+h.x*1.1+h.y*.7));
      float up=position.y; vec2 p=h+dr*position.x*wide*(1.-up*.8)+bend*up*up;
      transformed=vec3(p.x+${X0.toFixed(1)}-uOriginX,t.x-.012+tall*up,p.y); if(on<.5) transformed=vec3(0.,-900.,0.); vB=vec4(up,k,fract(aO.z*17.3),t.y); }`,
    fPars: OPEN + 'varying vec4 vB;',
    color: /* glsl */`{ vec3 c=mix(vec3(.070,.105,.028),vec3(.165,.195,.062),vB.z); c=mix(c,vec3(.33,.27,.12),step(.86,vB.y)); if(vB.y<.10) c=vec3(.050,.115,.030)*(.8+.7*vB.z); c*=.45+.75*vB.x; diffuseColor.rgb=c; }`,
    normal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);',
    emissive: '{ totalEmissiveRadiance+=diffuseColor.rgb*pkWindow(vWP,vec3(0.,1.,0.),1.)*lnInside(vWP); }',
    final: '{ vec3 pV=normalize(vWP-cameraPosition); gl_FragColor.rgb+=diffuseColor.rgb*vec3(1.5,1.5,.6)*directLight.color*vB.x*smoothstep(.1,.95,dot(pV,uSunDir))*.45; }',
  });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = false; o.receiveShadow = true; o.visible = false; ctx.scene.add(o);
  return { update() { const p = ctx.player, a = p.X - X0; o.visible = a > A0 - R && a < A1 + R && p.y > 285 && p.y < 325 && p.z > 24; if (o.visible) uAt.value.set(p.X - U.uOriginX.value, p.y, p.z); } };
}
