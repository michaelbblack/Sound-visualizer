// Water and air of the garden district: curtains spilling from basin to basin, mist, shafts of
// lit haze, pools and the stream. All fade by day and night with the shared sun and sky.
import * as THREE from 'three';
import { shaderMaterial, patch } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { BOUNCE } from './hero-garden-kit.js';

const VSF = /* glsl */`attribute vec4 aK; varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vUv=uv; vK=aK; vec4 p=modelMatrix*vec4(position,1.); vWP=p.xyz; vNw=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p; }`;
// light arriving in the humid air at a point, brightest looking towards the sun
const AIR = BOUNCE + /* glsl */`vec3 hgAir(vec3 p, vec3 v){ float mu=max(dot(v,uSunDir),0.), up=smoothstep(330.,500.,p.y); return (uSunColor*(.05+.12*mu*mu)*(.05+.95*up)+uSkyAmb*.55)*mix(.10,1.,exp(-(500.-min(p.y,500.))/150.))+lnArt(p)*vec3(.075,.066,.052); }`;

/**
 * Falling water, in strands. vK = [seed, drop, width, strength]. dn is metres below the lip; a negative dn is the film
 * running to it. Under the lip the strands touch; further down each one narrows, tears into drops and drifts off.
 * A negative seed is the patch of foam and rings where it lands (uv from the middle).
 */
export const fallMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
// one layer of strands, k to the metre: density of water at x
float strands(float x, float dn, float id, float k, float s, float loose, float px){
  float u=x*k+s*3.1+(lnNoise(vec2(x*.7+s,dn*.11-uTime*.6))-.5)*(.25+1.5*loose), c=floor(u), f=fract(u)-.5, h=lnHash(vec2(c,s)), h2=lnHash(vec2(c+7.,s*2.));
  float r=mix(.62,.10+.20*h,loose)*mix(1.,.75,h2), blur=px*k, d=abs(f+(h-.5)*.45*loose);
  float body=smoothstep(r+blur+.10,max(r*.25-blur,-.05),d)*mix(1.,r*2./max(r*2.,blur),.6);
  float drop=lnNoise(vec2(c*7.3+f*2.,id*mix(5.,13.,h)))*.65+lnNoise(vec2(c*3.+f*5.,id*29.))*.35; body*=mix(1.,smoothstep(.32+.26*loose*h2,.62,drop+.08),smoothstep(.05,.7,loose));
  return body*(.55+.45*h)*(.35+.65*smoothstep(1.35,.75,dn/(40.+90.*h2))); }
void main(){ float s=abs(vK.x), t=uTime; vec3 v=normalize(vWP-cameraPosition); float dist=distance(vWP,cameraPosition), al, body;
  if(vK.x<0.){                                             // foam: a boiling middle, rings that run outwards and die
    vec2 q=(vUv-.5)*2.; float r=length(q*vec2(1.,1.15)), m=r*vK.z*.5, n=lnNoise(vec2(atan(q.y,q.x)*2.5+s,m*1.4-t*1.3))*.6+lnNoise(vWP.xz*3.1+vec2(t*.7,-t*.5))*.4;
    float ring=pow(.5+.5*sin(m*5.2-t*5.+n*2.6),4.)*smoothstep(1.,.35,r); al=max(smoothstep(.62,.12,r+(n-.5)*.7),ring*.42)*(1.-smoothstep(.75,1.,r)); body=.35+.5*n; }
  else { float dn=(1.-vUv.y)*vK.y, x=(vUv.x-.5)*vK.z, px=max(fwidth(x),1e-4), hw=vK.z*.5, film=step(vK.y,.0);
    float age=sqrt(max(dn,0.)*.204+.02), id=age-t*(.92+.05*fract(s*.37)), loose=smoothstep(1.,30.,dn);       // features stay with the water, so they stretch as it speeds up
    x+=(lnNoise(vec2(dn*.03+s,t*.22))-.5)*min(1.6,dn*.03);
    x+=(lnNoise(vec2(x*1.7+s,id*7.))-.5)*.42*loose+(lnNoise(vec2(x*.8,id*2.6+s))-.5)*.5*loose;
    float a1=strands(x,dn,id,1.5,s,loose,px), a2=strands(x,dn,id,3.9,s+5.,loose,px), a3=strands(x,dn,id,9.,s+11.,loose,px)*smoothstep(.10,.03,px);
    // ragged sides: the outline follows noise that falls with the water, and pulls in at first
    float rag=(lnNoise(vec2(id*3.1+s*5.,sign(x)*3.+s))-.5)*.55+(lnNoise(vec2(id*11.+s,sign(x)*9.))-.5)*.30, e=abs(x)/hw+rag*(.25+.9*loose), edge=1.-smoothstep(mix(.80,.30,loose),mix(.93,1.0,loose),e+.16*smoothstep(0.,9.,dn));
    float lane=smoothstep(.34,.56,lnNoise(vec2(x*1.9+s*3.7,dn*.035-t*.10))*.7+lnNoise(vec2(x*4.6+s,id*1.3))*.3);        // the curtain parts into ropes of water with clear air between them
    body=(a1*.66+a2*.44+a3*.16)*mix(1.,.10+1.1*lane,smoothstep(.5,9.,dn)); al=(mix(.20+.55*body,body*1.25,smoothstep(0.,.22,loose))+.02*loose)*edge*smoothstep(0.,.02,vUv.y+.004); 
    if(film>.5){ al=.55*(1.-smoothstep(.86,1.,abs(x)/hw)); body=.25+.5*lnNoise(vec2(x*5.,vUv.y*3.-t*1.5)); } }
  al*=vK.w; float mu=max(dot(v,uSunDir),0.);
  vec3 col=hgAir(vWP,v)*(.50+3.3*body*body)*mix(1.45,1.,smoothstep(330.,460.,vWP.y)); col=mix(vec3(dot(col,vec3(.33))),col,.18)*vec3(.98,1.,.98)+hgHelio(vWP,vec3(0.,1.,0.),.9)*.07*body; col+=lnArt(vWP)*vec3(.20,.165,.12)*body*body; gl_FragColor=vec4(lnHaze(col,vWP,dist),clamp(al,0.,.92)); }` });

export const mistMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vec3 v=vWP-cameraPosition; float dist=length(v); v/=dist; vec2 p=vUv*2.-1.; float r=1.-smoothstep(.25,1.,length(p*vec2(1.,1.)));
  vec2 q=vUv*vK.yz*.055+vK.x*7.; float n=lnFbm(q+vec2(uTime*.02,-uTime*.012))*1.35-.2; float hi=smoothstep(300.,380.,vWP.y); float a=r*smoothstep(.05,.75,n)*vK.w; a*=smoothstep(4.,26.,dist)*(1.-.8*smoothstep(26.,60.,vWP.y)*step(30.,vK.z))*smoothstep(.02,.35,abs(dot(v,vNw)))*smoothstep(502.,480.,cameraPosition.y);
  vec3 air=hgAir(vWP,v); air=mix(vec3(dot(air,vec3(.33))),air,.4); gl_FragColor=vec4(lnHaze(air*mix(2.5,2.3,hi),vWP,dist),clamp(a,0.,1.)); }` });

/** a veil of lit haze across the canyon: soft at the edges, streaked along the sun's slope */
export const veilMat = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VSF, fragmentShader: /* glsl */`${AIR}
varying vec2 vUv; varying vec3 vWP; varying vec4 vK; varying vec3 vNw;
void main(){ vec3 v=vWP-cameraPosition; float dist=length(v); v/=dist; float ex=smoothstep(0.,.26,vUv.x)*smoothstep(1.,.74,vUv.x)*smoothstep(0.,.22,vUv.y)*smoothstep(1.,.86,vUv.y);
  float sl=uSunDir.z/max(uSunDir.y,.12); float st=lnNoise(vec2((vWP.z-vWP.y*sl)*.17+vK.x*5.,vK.x))*.6+lnNoise(vec2((vWP.z-vWP.y*sl)*.5,vK.x*3.))*.4; float n=lnFbm(vWP.zy*.035+vK.x+uTime*.01);
  float mu=max(dot(v,uSunDir),0.); float a=ex*vK.w*.45*(.35+.55*st+.4*n)*smoothstep(12.,60.,dist)*smoothstep(.05,.6,abs(dot(v,vNw))); a*=max(step(20.,vK.x),.35+.65*smoothstep(340.,440.,vWP.y)); a*=(1.-.7*uNight)*uInside*smoothstep(502.,470.,cameraPosition.y)*mix(1.,smoothstep(330.,190.,dist),smoothstep(425.,470.,vWP.y)); if(a<.002) discard;
  vec3 c=(uSunColor*(.05+.12*mu*mu)+uSkyAmb*.5)*mix(1.1,1.25,smoothstep(360.,450.,vWP.y))*(1.+.5*step(20.,vK.x))*mix(1.,1.9,smoothstep(450.,505.,vWP.y))*vec3(1.02,.99,.95)*.62; gl_FragColor=vec4(c,clamp(a,0.,.85)); }` });

export const waterMat = patch(new THREE.MeshStandardMaterial({ color: 0x14231c, roughness: .17 }), 'hg-water', {
  uniforms: { tWave: { value: null } }, fPars: 'uniform sampler2D tWave;', final: '{ float L=dot(gl_FragColor.rgb,vec3(.3,.6,.1)); gl_FragColor.rgb=gl_FragColor.rgb*vec3(.45,.50,.44)*(.35+1.25*smoothstep(.08,.95,L))+vec3(.005,.009,.006); }',   // planted basins keep the water darker than the sky it mirrors
  normal: `{ vec2 p=vWP.xz+vec2(uOriginX,0.); float wf=1.-.88*smoothstep(.015,.10,max(fwidth(p.x),fwidth(p.y))); vec3 w=texture2D(tWave,p*.11+vec2(uTime*.05,0.)).xyz+texture2D(tWave,p*.23+vec2(-.02,.03)*uTime).xyz-1.; normal=normalize((viewMatrix*vec4(normalize(vec3(w.x*.30*wf,1.,w.y*.30*wf)),0.)).xyz); }`,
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
  /** a film of water `out` metres long up to the lip when h is 0; else a curtain that leaves the lip along path [[x, z, nx, nz]...] and falls h metres to y0, thrown outwards by `out` */
  arc(path, y0, h, k, out) {
    const m = path.length - 1, n = Math.max(3, Math.round(h / 9)), s = this.P.length / 3; if (h < .2) { for (const v of [0, 1]) for (let i = 0; i <= m; i++) { const [x, z, a, b] = path[i], o = -out * (1 - v); this.P.push(x + a * o - this.ox, y0, z + b * o); this.N.push(0, 1, 0); this.T.push(i / m, 1 - v); this.K.push(...k); } for (let i = 0; i < m; i++) this.I.push(s + i, s + i + 1, s + i + m + 2, s + i, s + i + m + 2, s + i + m + 1); return this; } for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) { const v = j / n, d = 1 - (1 - v) ** 2, [x, z, a, b] = path[i], o = out * Math.sqrt(d); this.P.push(x + a * o - this.ox, y0 + h * (1 - d), z + b * o); this.N.push(a, 0, b); this.T.push(i / m, 1 - d); this.K.push(...k); }
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const a = s + j * (m + 1) + i, c = a + m + 1; this.I.push(a, a + 1, c + 1, a, c + 1, c); } return this;
  }
  mesh(material, order) { if (!this.I.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.T, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.K, 4)); g.setIndex(this.I); g.computeBoundingSphere(); return { geometry: g, material, cast: false, receive: false, order }; }
}
