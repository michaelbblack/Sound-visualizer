// Water and air of the garden district: falling sheets, spray, floor mist, shafts of
// lit haze, the stream. All fade by day and night with the shared sun and sky.
import * as THREE from 'three';
import { shaderMaterial, patch } from '../core/shared.js';
import { tex } from '../core/assets.js';

const VSF = /* glsl */`attribute vec4 aK; varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vUv=uv; vK=aK; vec4 p=modelMatrix*vec4(position,1.); vWP=p.xyz; vNw=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p; }`;
// light arriving in the humid air at a point, brightest looking towards the sun
const AIR = /* glsl */`vec3 hgAir(vec3 p, vec3 v){ float mu=max(dot(v,uSunDir),0.), up=smoothstep(330.,500.,p.y); return (uSunColor*(.05+.12*mu*mu)*(.05+.95*up)+uSkyAmb*.55)*mix(.10,1.,exp(-(500.-min(p.y,500.))/150.))+lnArt(p)*vec3(.075,.066,.052); }`;

export const fallMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ float s=vK.x, H=vK.y, W=vK.z; float dn=(1.-vUv.y)*H, x=(vUv.x-.5)*W; float t=uTime;
  // water accelerates, so the pattern stretches as it drops
  float fall=sqrt(dn*2./9.8+.04)-t; float wob=.5*(lnNoise(vec2(dn*.05+s,t*.4))-.5)*min(1.,dn/30.);
  float a=lnNoise(vec2((x+wob)*1.7+s*9.,fall*5.)), b=lnNoise(vec2((x+wob)*5.+s*3.,fall*11.+3.)), c=lnNoise(vec2((x+wob)*13.,fall*24.));
  float d=a*.5+b*.32+c*.18; float edge=smoothstep(0.,.22,vUv.x)*smoothstep(1.,.78,vUv.x); float thin=mix(.16,.36,smoothstep(0.,120.,dn));
  float al=smoothstep(thin,thin+.32,d*(.55+.6*edge))*edge; al=mix(al,edge*.75,smoothstep(12.,0.,dn)*.8); al*=vK.w*(.75+.25*smoothstep(0.,3.,dn));
  vec3 v=normalize(vWP-cameraPosition); float mu=max(dot(v,uSunDir),0.);
  vec3 col=hgAir(vWP,v)*4.2*(.40+1.*d)+uSunColor*.16*smoothstep(400.,470.,vWP.y)*(.4+mu); gl_FragColor=vec4(lnHaze(col,vWP,distance(vWP,cameraPosition)),al); }` });

export const mistMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vec3 v=vWP-cameraPosition; float dist=length(v); v/=dist; vec2 p=vUv*2.-1.; float r=1.-smoothstep(.25,1.,length(p*vec2(1.,1.)));
  vec2 q=vUv*vK.yz*.055+vK.x*7.; float n=lnFbm(q+vec2(uTime*.02,-uTime*.012))*1.35-.2; float hi=smoothstep(300.,380.,vWP.y); float a=r*smoothstep(.05,.75,n)*vK.w; a*=smoothstep(4.,26.,dist)*smoothstep(.02,.35,abs(dot(v,vNw)))*smoothstep(502.,480.,cameraPosition.y);
  gl_FragColor=vec4(lnHaze(hgAir(vWP,v)*mix(4.2,3.6,hi),vWP,dist),clamp(a,0.,1.)); }` });

/** a veil of lit haze across the canyon: soft at the edges, streaked along the sun's slope */
export const veilMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vec3 v=vWP-cameraPosition; float dist=length(v); v/=dist; float ex=smoothstep(0.,.26,vUv.x)*smoothstep(1.,.74,vUv.x)*smoothstep(0.,.22,vUv.y)*smoothstep(1.,.86,vUv.y);
  float sl=uSunDir.z/max(uSunDir.y,.12); float st=lnNoise(vec2((vWP.z-vWP.y*sl)*.17+vK.x*5.,vK.x))*.6+lnNoise(vec2((vWP.z-vWP.y*sl)*.5,vK.x*3.))*.4; float n=lnFbm(vWP.zy*.035+vK.x+uTime*.01);
  float mu=max(dot(v,uSunDir),0.); float a=ex*vK.w*(.35+.55*st+.4*n)*smoothstep(12.,60.,dist)*smoothstep(.05,.6,abs(dot(v,vNw))); a*=max(step(20.,vK.x),.35+.65*smoothstep(340.,440.,vWP.y)); a*=(1.-.7*uNight)*uInside*smoothstep(502.,470.,cameraPosition.y); if(a<.002) discard;
  vec3 c=(uSunColor*(.05+.12*mu*mu)+uSkyAmb*.5)*mix(1.6,2.1,smoothstep(360.,450.,vWP.y))*(1.+.5*step(20.,vK.x))*mix(1.,3.6,smoothstep(450.,505.,vWP.y))*vec3(.92,.97,1.04); gl_FragColor=vec4(c,clamp(a,0.,.85)); }` });

export const waterMat = patch(new THREE.MeshStandardMaterial({ color: 0x1a2a22, roughness: .08 }), 'hg-water', {
  uniforms: { tWave: { value: null } }, fPars: 'uniform sampler2D tWave;',
  normal: `{ vec2 p=vWP.xz+vec2(uOriginX,0.); vec3 w=texture2D(tWave,p*.11+vec2(uTime*.05,0.)).xyz+texture2D(tWave,p*.23+vec2(-.02,.03)*uTime).xyz-1.; normal=normalize((viewMatrix*vec4(normalize(vec3(w.x*.35,1.,w.y*.35)),0.)).xyz); }`,
});
export function loadWater() { const t = tex('water/water_normal.webp'); const b = waterMat.onBeforeCompile; waterMat.onBeforeCompile = sh => { b(sh); sh.uniforms.tWave = { value: t }; }; }

/** Quads with per-card data [seed, width, height, strength]. */
export class Sheets {
  constructor(ox) { this.ox = ox; this.P = []; this.N = []; this.T = []; this.K = []; this.I = []; }
  /** corner o, edges a (u) and b (v, upwards), subdivided n times along b */
  add(o, a, b, k, n = 1, bow = null) {
    const c = new THREE.Vector3(...a).cross(new THREE.Vector3(...b)).normalize();
    for (let j = 0; j < n; j++) for (const [u, v] of [[0, j / n], [1, j / n], [1, (j + 1) / n], [0, (j + 1) / n]]) { const w = bow ? bow(v) : [0, 0, 0]; this.P.push(o[0] + a[0] * u + b[0] * v + w[0] - this.ox, o[1] + a[1] * u + b[1] * v + w[1], o[2] + a[2] * u + b[2] * v + w[2]); this.N.push(c.x, c.y, c.z); this.T.push(u, v); this.K.push(...k); }
    const s = this.P.length / 3 - n * 4; for (let j = 0; j < n; j++) this.I.push(s + j * 4, s + j * 4 + 1, s + j * 4 + 2, s + j * 4, s + j * 4 + 2, s + j * 4 + 3); return this;
  }
  mesh(material, order) { if (!this.I.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.T, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.K, 4)); g.setIndex(this.I); g.computeBoundingSphere(); return { geometry: g, material, cast: false, receive: false, order }; }
}
