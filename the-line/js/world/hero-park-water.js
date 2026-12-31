// Park district, falling water: thin sheets that break into strands as they drop, and soft
// spray cards that rise where they land. Everything moves in the shader.
import * as THREE from 'three';
import { shaderMaterial } from '../core/shared.js';
import { OPEN } from './hero-park-mat.js';
import { rng } from '../core/rng.js';

const LIGHT = OPEN + /* glsl */`
  vec3 wetLight(vec3 p, vec3 V){ float mu=max(dot(V,uSunDir),0.);
    return pkWindow(p,vec3(0.,0.,p.z<0.?-1.:1.),1.)*smoothstep(40.,52.,abs(p.z))+uSkyAmb*.85+uBounce.xyz*.9+uSunColor*lnSunTap(p)*lnGlassSun(p)*(.035+.35*pow(mu,6.))+uNight*vec3(.10,.085,.065); }`;

/** Sheet: aF = across 0..1, metres fallen, total drop, seed (whole part) + width / 100 (fraction). */
export const fall = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {},
  vertexShader: `attribute vec4 aF; uniform float uTime; varying vec4 vF; varying vec3 vP;
    void main(){ vF=aF; vec4 w=modelMatrix*vec4(position,1.); w.x+=sin(aF.y*.23-uTime*2.1+aF.w)*.006*aF.y; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: LIGHT + /* glsl */`varying vec4 vF; varying vec3 vP;
  void main(){ float q=vF.y/vF.z, W=fract(vF.w)*100., sd=floor(vF.w), t=sqrt(max(vF.y,0.)/4.9+.05); vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist;
    float m=vF.x*W+sd*7.3, r=(t-uTime)*2.6;                                   // fall time, so folds stretch as they speed up
    // a curtain: wide folds, narrower ripples on them, a little fine grain that dies with distance
    float wob=(lnNoise(vec2(m*.5,r*.35))-.5)*.5, a=lnFbm(vec2(m*.85+wob,r*.42)), b=lnNoise(vec2(m*2.9+wob*2.,r*1.0)), c=lnNoise(vec2(m*9.+a*2.,r*2.2)), g=lnNoise(vec2(m*24.,r*5.))*smoothstep(60.,15.,dist);
    float body=a*.52+b*.30+c*.18+g*.10, dens=smoothstep(.26+.10*q,.70,body);
    float ed=min(vF.x,1.-vF.x)*W, rag=(.15+.55*lnFbm(vec2(vF.y*.45-uTime*1.6,sd+step(.5,vF.x)*9.)))*(.35+1.1*q)*min(W*.25,1.2); float edge=smoothstep(rag*.35,rag+.35,ed);
    float lip=smoothstep(.10,0.,q), al=edge*mix(.34,.96,dens)*mix(1.,.80,q); al*=1.-.55*lip*(1.-dens);
    vec3 L=wetLight(vP,V); vec3 col=L*mix(vec3(.42,.60,.62),vec3(1.10),dens)*(.62+.46*c); col+=L*.5*smoothstep(.62,.80,body);
    col=mix(col,L*1.25,smoothstep(.88,1.,q)*.6);
    if(vF.z<2.){ float br=smoothstep(.40,.66,lnFbm(vec2(vF.x*W*3.1,vF.y*2.-uTime*3.)+sd)); al*=.16+.50*br; col*=.38+.30*br; }      // over a knee-high step the sheet is thin and clear, torn into strands
    col=lnHaze(col,vP,dist); gl_FragColor=vec4(col*al,al); }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });

/** Spray: aF = corner x, corner y, size, seed. */
export const spray = shaderMaterial({ transparent: true, depthWrite: false, uniforms: {},
  vertexShader: `attribute vec4 aF; uniform float uTime; varying vec3 vP; varying vec4 vF;
    void main(){ float k=fract(uTime*.09+aF.w); vec4 w=modelMatrix*vec4(position,1.); w.y+=k*aF.z*.9; w.x+=sin(aF.w*40.+uTime*.3)*k*aF.z*.4; vP=w.xyz; vF=vec4(aF.xy,k,aF.w);
      vec4 v=viewMatrix*w; v.xy+=aF.xy*aF.z*(.45+.75*k); gl_Position=projectionMatrix*v; }`,
  fragmentShader: LIGHT + /* glsl */`varying vec3 vP; varying vec4 vF;
  void main(){ vec3 D=vP-cameraPosition; float dist=length(D), r=length(vF.xy); float n=lnFbm(vF.xy*1.7+vF.w*37.+vec2(0.,-uTime*.12));
    float a=smoothstep(1.,.1,r)*smoothstep(.25,.75,n+.25*(1.-r))*sin(vF.z*3.1416)*.38*smoothstep(1.5,7.,dist);
    vec3 c=lnHaze(wetLight(vP,D/dist)*1.05,vP,dist); gl_FragColor=vec4(c*a,a); }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });

const geo = (P, F, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 12; return g; };
/**
 * A fall from the lip (a0..a1, y, z), leaving at v m/s towards `dir` in z. With axis 'x' the lip runs
 * from z = a0 to a1 at a = z, and the water leaves towards `dir` in x.
 */
export function fallAt(S, a0, a1, y, z, drop, dir, v, seed, axis = 'z') {
  if (S.lod > 2) return; const P = [], F = [], I = [], low = drop < 2, nx = S.lod ? 3 : low ? 6 : 8, ny = low ? 3 : S.lod ? 6 : 18, layers = S.lod || low ? 1 : 2, w = Math.min(.99, Math.abs(a1 - a0) / 100);
  for (let l = 0; l < layers; l++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const d = drop * (j / ny) ** 1.5, t = Math.sqrt(d / 4.9), u = i / nx, k = P.length / 3, c = a0 + (a1 - a0) * u, o = z + dir * (v * (1 + l * .35) * Math.min(t, 1.6) + l * .12 + .14 * Math.sin(u * 9 + seed) * Math.min(1, t)); if (axis === 'x') P.push(o, y - d, c); else P.push(c, y - d, o); F.push(u, d, drop * (l ? .93 : 1), Math.floor(seed) + l * 5 + w); if (i < nx && j < ny) I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
  S.mesh(geo(P, F, I), fall, { cast: false, receive: false, order: 6 });
}
export function sprayAt(S, r, n, a0, a1, y, z0, z1, size) {
  if (S.lod > 1) return; const P = [], F = [], I = [];
  for (let i = 0; i < n; i++) { const a = r.range(a0, a1), z = r.range(z0, z1), h = y + r() * size * .3, s = size * r.range(.6, 1.2), q = r(), k = P.length / 3; for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a, h, z); F.push(cx, cy, s, q); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  S.mesh(geo(P, F, I), spray, { cast: false, receive: false, order: 7 });
}
