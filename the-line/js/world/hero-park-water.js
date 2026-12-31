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
  if (S.lod > 2) return; const P = [], F = [], I = [], nx = S.lod ? 3 : 8, ny = S.lod ? 6 : 18, layers = S.lod ? 1 : 2, w = Math.min(.99, Math.abs(a1 - a0) / 100);
  for (let l = 0; l < layers; l++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const d = drop * (j / ny) ** 1.5, t = Math.sqrt(d / 4.9), u = i / nx, k = P.length / 3, c = a0 + (a1 - a0) * u, o = z + dir * (v * (1 + l * .35) * Math.min(t, 1.6) + l * .12 + .14 * Math.sin(u * 9 + seed) * Math.min(1, t)); if (axis === 'x') P.push(o, y - d, c); else P.push(c, y - d, o); F.push(u, d, drop * (l ? .93 : 1), Math.floor(seed) + l * 5 + w); if (i < nx && j < ny) I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
  S.mesh(geo(P, F, I), fall, { cast: false, receive: false, order: 6 });
}
export function sprayAt(S, r, n, a0, a1, y, z0, z1, size) {
  if (S.lod > 1) return; const P = [], F = [], I = [];
  for (let i = 0; i < n; i++) { const a = r.range(a0, a1), z = r.range(z0, z1), h = y + r() * size * .3, s = size * r.range(.6, 1.2), q = r(), k = P.length / 3; for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a, h, z); F.push(cx, cy, s, q); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  S.mesh(geo(P, F, I), spray, { cast: false, receive: false, order: 7 });
}

/**
 * A stone face looking along +x: beds of different height, broken into blocks that stand out by
 * different amounts, with ledges. ledges: [[y, x]...] from the top down, x = how far that tier stands
 * out; wet: [z0, z1] is the band the water runs down. aEx: x wet, y moss.
 */
export function cliff(x, z0, z1, y0, y1, step, ledges, wet, noise3, seed) {
  const nz = Math.round((z1 - z0) / step), ny = Math.round((y1 - y0) / step), P = [], E = [], I = [], r = rng(seed, 12), beds = [];
  for (let y = y0; y < y1;) { const h = r.range(.7, 3.1), cuts = []; for (let z = z0 - 2; z < z1 + 2;) { const w = r.range(1.1, 4.4); cuts.push([z, z + w, r.range(-1, 1) * (r.chance(.25) ? 1.25 : .6), r.range(-.12, .12)]); z += w; } beds.push([y, y + h, r.range(-.45, .45), cuts]); y += h; }
  const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const tier = (y, z, inWet) => { let o = 0; for (let i = 0; i < ledges.length; i++) { const wander = (noise3(z * .22, i * 5, 7) - .5) * 5 * (1 - inWet); if (y < ledges[i][0] + wander) o = ledges[i][1] + (1 - inWet) * (noise3(z * .3, i * 3, 2) - .5) * 1.8; } return o; };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nz; i++) {
    const z = z0 + (z1 - z0) * i / nz, y = y0 + (y1 - y0) * j / ny, k = P.length / 3, wz = sm(wet[0] - 1.2, wet[0], z) * sm(wet[1] + 1.2, wet[1], z);
    const zz = z + (noise3(y * .5, z * .3, 4) - .5) * .7, yy = y + (noise3(z * .35, y * .2, 8) - .5) * .8, B = beds.find(b => yy >= b[0] && yy < b[1]) || beds.at(yy < y0 + 1 ? 0 : -1), C = B[3].find(c => zz >= c[0] && zz < c[1]) || B[3][0];
    const edge = Math.min(yy - B[0], B[1] - yy, zz - C[0], C[1] - zz), chip = .28 * Math.max(0, 1 - Math.max(edge, 0) / .22);
    const rim = sm(z0, z0 + .8, z) * sm(z1, z1 - .8, z), rough = (noise3(z * 1.3, y * 1.6, 5) - .5) * .55 + (noise3(z * 3.4, y * 4.2, 15) - .5) * .24;
    const d = (1.3 + tier(y, z, wz) + (B[2] + C[2] + C[3] * (yy - B[0])) * (1 - .55 * wz) - chip + rough) * (.25 + .75 * rim);
    P.push(x + Math.max(d, .02), y, z); const side = Math.exp(-(((z - (wet[0] + wet[1]) / 2) / ((wet[1] - wet[0]) * .75)) ** 4)); E.push(Math.min(1, side * 1.1), .75 * sm(.40, .62, noise3(z * .28, y * .16, 30)) + .35 * side, 0, 0);
    if (i < nz && j < ny) I.push(k, k + nz + 2, k + 1, k, k + nz + 1, k + nz + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEx', new THREE.Float32BufferAttribute(E, 4)); g.setIndex(I); g.computeVertexNormals(); return g;
}
