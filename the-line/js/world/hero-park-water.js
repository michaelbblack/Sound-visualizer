// Park district, falling water: thin sheets that break into strands as they drop, and soft
// spray cards that rise where they land. Everything moves in the shader.
import * as THREE from 'three';
import { shaderMaterial } from '../core/shared.js';
import { OPEN } from './hero-park-mat.js';

const LIGHT = OPEN + /* glsl */`
  vec3 wetLight(vec3 p, vec3 V){ float mu=max(dot(V,uSunDir),0.);
    return pkWindow(p,vec3(0.,0.,p.z<0.?-1.:1.),1.)*smoothstep(40.,52.,abs(p.z))+uSkyAmb*.85+uBounce.xyz*.9+uSunColor*lnSunTap(p)*lnGlassSun(p)*(.035+.35*pow(mu,6.))+uNight*vec3(.10,.085,.065); }`;

/** Sheet: aF = across 0..1, metres fallen, total drop, seed. */
export const fall = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {},
  vertexShader: `attribute vec4 aF; uniform float uTime; varying vec4 vF; varying vec3 vP;
    void main(){ vF=aF; vec4 w=modelMatrix*vec4(position,1.); w.x+=sin(aF.y*.23-uTime*2.1+aF.w)*.012*aF.y; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: LIGHT + /* glsl */`varying vec4 vF; varying vec3 vP;
  void main(){ float t=sqrt(max(vF.y,0.)/4.9+.04), q=vF.y/vF.z; vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist;
    float u=vF.x*7.+vF.w, r=(t-uTime)*3.4;                                   // fall time, so strands stretch as they speed up
    float a=lnFbm(vec2(u*3.,r*.55)), b=lnNoise(vec2(u*13.+a*2.,r*1.5)), c=lnNoise(vec2(u*34.,r*3.2));
    float edge=smoothstep(0.,.07+.12*q,vF.x+(a-.5)*.12)*smoothstep(1.,.93-.12*q,vF.x+(a-.5)*.12);
    float thin=mix(.14,.5,smoothstep(0.,.7,q)), body=smoothstep(thin-.12,thin+.38,a*.6+b*.3+c*.2);
    float al=edge*mix(.10,1.,body)*mix(.95,.62,q)*smoothstep(1.,.86,q);
    vec3 col=wetLight(vP,V)*(.32+.95*body+.35*c*c); col=mix(col*vec3(.55,.85,.88),col,smoothstep(0.,.12,q)*.6+.4*body);
    col=lnHaze(col,vP,dist); gl_FragColor=vec4(col*al,al); }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });

/** Spray: aF = corner x, corner y, size, seed. */
export const spray = shaderMaterial({ transparent: true, depthWrite: false, uniforms: {},
  vertexShader: `attribute vec4 aF; uniform float uTime; varying vec3 vP; varying vec4 vF;
    void main(){ float k=fract(uTime*.09+aF.w); vec4 w=modelMatrix*vec4(position,1.); w.y+=k*aF.z*.9; w.x+=sin(aF.w*40.+uTime*.3)*k*aF.z*.4; vP=w.xyz; vF=vec4(aF.xy,k,aF.w);
      vec4 v=viewMatrix*w; v.xy+=aF.xy*aF.z*(.45+.75*k); gl_Position=projectionMatrix*v; }`,
  fragmentShader: LIGHT + /* glsl */`varying vec3 vP; varying vec4 vF;
  void main(){ vec3 D=vP-cameraPosition; float dist=length(D), r=length(vF.xy); float n=lnFbm(vF.xy*1.7+vF.w*37.+vec2(0.,-uTime*.12));
    float a=smoothstep(1.,.1,r)*smoothstep(.25,.75,n+.25*(1.-r))*sin(vF.z*3.1416)*.34*smoothstep(1.5,7.,dist);
    vec3 c=lnHaze(wetLight(vP,D/dist)*.9,vP,dist); gl_FragColor=vec4(c*a,a); }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });

const geo = (P, F, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 12; return g; };
/** A fall from (a0..a1, y, z), leaving the lip at `v` m/s towards `dir` in z. */
export function fallAt(S, a0, a1, y, z, drop, dir, v, seed) {
  if (S.lod > 2) return; const P = [], F = [], I = [], nx = S.lod ? 3 : 8, ny = S.lod ? 8 : 24, layers = S.lod ? 1 : 2;
  for (let l = 0; l < layers; l++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const d = drop * (j / ny) ** 1.6, t = Math.sqrt(d / 4.9), u = i / nx, k = P.length / 3; P.push(a0 + (a1 - a0) * u, y - d, z + dir * (v * (1 + l * .35) * Math.min(t, 1.6) + l * .1)); F.push(u, d, drop * (l ? .85 : 1), seed + l * 5.3); if (i < nx && j < ny) I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
  S.mesh(geo(P, F, I), fall, { cast: false, receive: false, order: 6 });
}
export function sprayAt(S, r, n, a0, a1, y, z0, z1, size) {
  if (S.lod > 1) return; const P = [], F = [], I = [];
  for (let i = 0; i < n; i++) { const a = r.range(a0, a1), z = r.range(z0, z1), h = y + r() * size * .3, s = size * r.range(.6, 1.2), q = r(), k = P.length / 3; for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a, h, z); F.push(cx, cy, s, q); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  S.mesh(geo(P, F, I), spray, { cast: false, receive: false, order: 7 });
}

/** A rough stone face in the x-y plane at z, bulging towards +z: cracked ledges and overhangs. */
export function cliff(a0, a1, y0, y1, z, step, noise3) {
  const nx = Math.round((a1 - a0) / step), ny = Math.round((y1 - y0) / step), P = [], I = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, a = a0 + (a1 - a0) * u, y = y0 + (y1 - y0) * v, k = P.length / 3;
    const n = noise3(a * .22, y * .13, 3) + .5 * noise3(a * .5, y * .34, 9), led = (y * .31 + n * 1.6) % 1, crack = Math.abs(noise3(a * .33, y * .2, 21) - .5);
    const rim = Math.min(1, 6 * Math.min(u, 1 - u) + .25 * n) * Math.min(1, (1 - v) * 9 + .3), d = (.2 + 3.4 * n * (1 - .75 * Math.exp(-(((a - 275.8) / 4.6) ** 4))) * (1 - .6 * Math.min(1, Math.max(0, (a - 281) / 4))) - .95 * Math.abs(led) ** 2 - .9 * Math.max(0, .09 - crack) * 11 + .8 * noise3(a * 1.1, y * .8, 5) + .3 * noise3(a * 2.4, y * 2.4, 15) + 1.3 * (1 - v) ** 3) * Math.max(rim, 0);
    P.push(a + .5 * (noise3(a * .9, y * .9, 40) - .5), y, z + Math.max(d, -.05)); if (i < nx && j < ny) I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
