// Hidden Marina kit: geometry batches, the pixel-cuboid material and simple planting.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';

/** Collects static geometry per material and merges it into chunk meshes. */
export class Batch {
  constructor() { this.by = new Map(); this.inst = []; }
  geo(mat, g, m) {
    if (m) g.applyMatrix4(m);
    if (!g.index) { const n = g.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let a = this.by.get(mat); if (!a) this.by.set(mat, a = []); a.push(g); return this;
  }
  box(mat, x0, x1, y0, y1, z0, z1) {
    if (z0 > z1) [z0, z1] = [z1, z0]; if (x0 > x1) [x0, x1] = [x1, x0];
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.geo(mat, g);
  }
  /** Round bar between two points. */
  bar(mat, a, b, r, seg = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1); const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); m.setPosition(A.add(B).multiplyScalar(.5)); return this.geo(mat, g, m);
  }
  /** Glass balustrade along x or z with a slim metal handrail. */
  rail(M, x0, x1, z0, z1, y, h = 1.15) {
    const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0), t = .02;
    if (ax) { this.box(M.glassRail, x0, x1, y + .05, y + h - .05, z0 - t, z0 + t); this.box(M.metalLight, x0, x1, y + h - .05, y + h, z0 - .035, z0 + .035); this.box(M.metalDark, x0, x1, y, y + .07, z0 - .04, z0 + .04); }
    else { this.box(M.glassRail, x0 - t, x0 + t, y + .05, y + h - .05, z0, z1); this.box(M.metalLight, x0 - .035, x0 + .035, y + h - .05, y + h, z0, z1); this.box(M.metalDark, x0 - .04, x0 + .04, y, y + .07, z0, z1); }
    return this;
  }
  meshes(opt = {}) {
    const out = [...this.inst];
    for (const [material, list] of this.by) { const geometry = list.length > 1 ? mergeGeometries(list) : list[0]; if (list.length > 1) for (const g of list) g.dispose(); out.push({ geometry, material, cast: !material.transparent, ...opt }); }
    return out;
  }
}
/** Adds chunk-style mesh records to an ordinary group. */
export function addMeshes(group, list) {
  for (const m of list) {
    let o;
    if (m.matrices) { o = new THREE.InstancedMesh(m.geometry, m.material, m.matrices.length / 16); o.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); if (m.colors) o.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); o.computeBoundingSphere(); }
    else o = new THREE.Mesh(m.geometry, m.material);
    o.castShadow = m.cast !== false; o.receiveShadow = m.receive !== false; o.renderOrder = m.order || 0; o.raycast = () => {}; group.add(o);
  }
  return group;
}

/* ---------- pixel cuboids ---------- */
export const K = { STEEL: 0, DARK: 1, BRONZE: 2, GLASS: 3, ROOM: 4, GREEN: 5, STONE: 6, TERRA: 7, PALE: 8, RUST: 9, VITRINE: 10 };
/** List of axis-aligned cuboids drawn in one instanced call. k: kind, seed, p: share of windows. */
export class Pix {
  constructor() { this.a = []; }
  add(x0, x1, y0, y1, z0, z1, k, seed, p = .1) { if (z0 > z1) [z0, z1] = [z1, z0]; this.a.push([x0, x1, y0, y1, z0, z1, k, seed, p]); }
  mesh(dx = 0, filter = null, opt = {}) {
    const a = filter ? this.a.filter(filter) : this.a, n = a.length; if (!n) return null;
    const matrices = new Float32Array(16 * n), colors = new Float32Array(3 * n);
    a.forEach((b, i) => { const o = i * 16; matrices[o] = b[1] - b[0]; matrices[o + 5] = b[3] - b[2]; matrices[o + 10] = b[5] - b[4]; matrices[o + 12] = (b[0] + b[1]) / 2 - dx; matrices[o + 13] = (b[2] + b[3]) / 2; matrices[o + 14] = (b[4] + b[5]) / 2; matrices[o + 15] = 1; colors.set([b[6], b[7], b[8]], i * 3); });
    return { geometry: unitBox, material: pixMat, matrices, colors, ...opt };
  }
}
const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.userData.shared = true;

// One room seen through a window: a box with a warm ceiling, shelves and people.
export const ROOM_GLSL = /* glsl */`
float mrW;                               // metres per pixel, set by the caller
vec3 mrRoom(vec2 c, vec2 wh, float d, vec3 v, float h){
  float tx=(v.x>0.?wh.x-c.x:c.x)/max(abs(v.x),1e-4), ty=(v.y>0.?wh.y-c.y:c.y)/max(abs(v.y),1e-4), tz=d/max(v.z,1e-4);
  float t=min(tx,min(ty,tz)); vec3 p=vec3(c,0.)+v*t; float w=mrW;
  vec3 warm=mix(vec3(1.,.50,.19),vec3(1.,.74,.48),fract(h*7.3)), col;
  if(tz<=t){ col=warm*(.30+.5*p.y/wh.y);
    if(fract(h*13.1)<.42){ vec2 g=vec2(p.x/.32,p.y/.42); float bk=lnHash(floor(g)+h*91.); col*=mix(.7,mix(.35,1.15,bk)*step(.16,fract(g.y)),smoothstep(.5,.1,w)); }
    float ci=floor(p.x/1.5), ph=lnHash(vec2(ci,h*57.)); vec2 b=vec2(fract(p.x/1.5)-.5+.4*(ph-.5),p.y);
    if(ph<.38&&b.y<1.72){ float bw=b.y>1.45?.055:mix(.10,.16,smoothstep(0.,1.2,b.y)); col*=mix(.16,1.,smoothstep(bw-.01,bw+.03,abs(b.x))); } }
  else if(ty<=t){ if(v.y>0.){ float s=abs(fract(p.x/1.8)-.5); col=warm*.75+vec3(1.,.8,.55)*2.6*smoothstep(.07,.03,s); } else col=warm*vec3(.26,.19,.12); }
  else col=warm*(.22+.3*p.y/wh.y);
  return col*exp(-p.z*.05); }
`;
const PIX_GLSL = /* glsl */`
varying vec3 vPL, vPS, vPN;
float pxR, pxM; vec3 pxE, pxN;
${ROOM_GLSL}
float mrWall(float d,float w,float px){ return smoothstep(w+px,w-px,d)*min(1.,2.*w/max(px,1e-4)); }
// rectilinear incised maze, cell size 1
float mrMaze(vec2 p,float sd,float w,float px){ vec2 c=floor(p),f=p-c; float a=0.;
  float l=step(lnHash(c+sd),.42), r=step(lnHash(c+vec2(1,0)+sd),.42), b=step(lnHash(c+7.7+sd),.42), t=step(lnHash(c+vec2(0,1)+7.7+sd),.42);
  a=max(a,l*mrWall(f.x,w,px)); a=max(a,r*mrWall(1.-f.x,w,px)); a=max(a,b*mrWall(f.y,w,px)); a=max(a,t*mrWall(1.-f.y,w,px)); return a; }
float mrCaustic(vec2 p){ float a=0.; for(int i=0;i<2;i++){ vec2 q=p*(.42+.31*float(i))+vec2(uTime*.21,-uTime*.16)*(i==0?1.:-1.3); q+=.9*vec2(lnNoise(q*1.7+uTime*.3),lnNoise(q*1.7+9.-uTime*.25)); a+=pow(1.-abs(2.*lnNoise(q*1.6)-1.),7.); } return a; }
`;
const PIX_COLOR = /* glsl */`
{
  vec3 an=abs(vPN), T=vec3(1,0,0), B=vec3(0,1,0); vec2 q,s;
  if(an.x>.5){ q=vPL.zy; s=vPS.zy; T=vec3(0,0,1); } else if(an.z>.5){ q=vPL.xy; s=vPS.xy; } else { q=vPL.xz; s=vPS.xz; B=vec3(0,0,1); }
  q+=s*.5; float sd=vColor.y+dot(vPN,vec3(.13,.29,.41)); int kd=int(vColor.x+.5); float pp=vColor.z;
  float px=max(length(dFdx(q)),length(dFdy(q))); vec2 e2=min(q,s-q); float e=min(e2.x,e2.y);
  mrW=px; vec3 V=normalize(vWP-cameraPosition), rv=vec3(dot(V,T),dot(V,B),-dot(V,vPN));
  float art=max(lnArt(vWP),uNight*.9), li=.20+.55*art; float h1=fract(sd*17.31), h2=fract(sd*43.7);
  vec3 c; pxE=vec3(0.); pxN=vec3(0.); pxM=0.; pxR=.6;
  if(an.y>.5 && vPN.y<0.){                                     // undersides: boards and light strips
    c=mix(vec3(.30,.17,.09),vec3(.22,.21,.2),step(.62,h1))*(.75+.4*lnHash(floor(vec2(q.x/.3,sd*9.)))); if(kd==8) c=vec3(.42,.47,.53);
    float st=mrWall(abs(e-.7),.05,px); if(h2>.80&&kd!=8&&min(s.x,s.y)>3.) pxE+=vec3(1.,.60,.28)*st*(.2+2.6*art);
  } else if(an.y>.5){                                         // tops: planting or paving
    float n=lnNoise((vWP.xz+vec2(uOriginX,0.))*.9); c=h1<.72&&kd!=8?mix(vec3(.05,.085,.025),vec3(.13,.17,.05),n):vec3(.42,.4,.37)*(.8+.3*n); pxR=.92;
    c*=mix(.6,1.,smoothstep(0.,.4,e));
  } else if(kd==3){                                           // curtain wall
    vec2 cs=vec2(6.,4.), id=floor(q/cs), f=q-id*cs; float hh=lnHash(id+sd*31.);
    float on=step(hh,.36+.16*uNight); vec3 rm=mrRoom(f,cs,7.,rv,hh);
    float mul=max(mrWall(abs(fract(q.x/1.5+.5)-.5)*1.5,.045,px),mrWall(min(f.y,4.-f.y),.22,px));
    c=vec3(.02,.028,.03); pxR=.06; pxM=0.; pxE=rm*(on*li*.75+.06); pxE*=1.-mul; c=mix(c,vec3(.07,.075,.08),mul); pxR=mix(pxR,.4,mul);
    vec2 pt=vec2(lnHash(floor(q/vec2(1.5,4.))+sd),lnHash(floor(q/vec2(1.5,4.))+sd+5.))-.5; pxN=(T*pt.x+B*pt.y)*.018;
  } else if(kd==10){                                          // vitrine: a glazed box, every floor lit, pale slab edges
    vec2 cs=vec2(3.5,5.), id=floor(q/cs), f=q-id*cs; float hh=lnHash(id+sd*31.); vec3 rm=mrRoom(f,cs,8.,rv,hh);
    float mul=max(mrWall(min(f.x,3.5-f.x),.05,px),mrWall(min(f.y,5.-f.y),.26,px)); mul=max(mul,mrWall(e,.35,px));
    c=mix(vec3(.03,.035,.035),vec3(.30,.24,.20),mul); pxR=mix(.06,.45,mul); pxM=mul*.4; pxE=rm*(.14+.62*art+.4*uNight)*step(.28,hh)*(.35+.8*hh)*(1.-mul); pxE+=vec3(1.,.8,.58)*mrWall(abs(f.y-4.55),.07,px)*(.25+1.2*art);
  } else if(kd==4){                                           // one big glowing double-height room
    float fr=smoothstep(.5+px,.5-px,e); vec2 cs=vec2(s.x-1.,min(8.,s.y-1.)); vec2 f=q-.5; float fl=floor(f.y/cs.y); f.y-=fl*cs.y; f=clamp(f,vec2(0.),cs);
    vec3 rm=mrRoom(f,cs,9.,rv,fract(sd*5.7+fl*.37)); fr=max(fr,mrWall(min(f.y,cs.y-f.y),.18,px));
    pxE=rm*(.30+.55*art+.5*(1.-lnInside(vWP)))*(1.-fr); c=mix(vec3(.02),vec3(.17,.10,.06),fr); pxR=mix(.07,.4,fr); pxM=fr*.7;
  } else if(kd==5){                                           // living wall
    vec2 w=vec2(q.x,q.y*.7)+sd*50.; float n=lnFbm(w*.9), n2=lnNoise(w*.13), n3=lnNoise(w*5.); c=mix(vec3(.022,.045,.012),vec3(.13,.19,.045),n*1.2*n3+.15*n3);
    c=mix(c,vec3(.32,.17,.03)*(.35+n*n3*1.6),smoothstep(.62,.8,n2)*.8); c=mix(c,vec3(.30,.05,.13)*(.35+n*n3*1.6),smoothstep(.70,.82,lnNoise(w*.11+31.))*.85);
    c*=.55+.8*n; pxR=.95; pxN=(T*(n3-.5)+B*(lnNoise(w*5.+8.)-.5))*1.1;
  } else {
    vec3 base; float grain=lnNoise(vec2(q.x*9.,q.y*.35)+sd*70.), stain=lnFbm(vec2(q.x*.8,q.y*.12)+sd*33.);
    float mz=1.;
    if(kd==0){ base=mix(vec3(.40,.47,.54),vec3(.60,.63,.66),h1); pxM=.82; pxR=.34; }
    else if(kd==1){ base=mix(vec3(.085,.105,.13),vec3(.19,.21,.235),h1)*mix(1.,.30,smoothstep(20.,-45.,vWP.x+uOriginX)); pxM=.6; pxR=.42; }
    else if(kd==2){ base=mix(vec3(.30,.155,.075),vec3(.44,.27,.145),h1); base=mix(base,vec3(.16,.13,.11),smoothstep(.45,.75,stain)*.7); pxM=.78; pxR=.42; }
    else if(kd==6){ base=mix(vec3(.66,.61,.53),vec3(.77,.75,.70),h1); pxR=.75; mz=0.; }
    else if(kd==7){ base=mix(vec3(.36,.19,.10),vec3(.50,.31,.18),h1)*(.8+.35*lnHash(vec2(floor((s.x>s.y?q.y:q.x)/.35),sd*77.))); pxR=.62; mz=0.; }
    else if(kd==9){ base=mix(vec3(.33,.165,.088),vec3(.47,.26,.145),h1); base=mix(base,vec3(.15,.085,.055),smoothstep(.42,.72,stain)*.65); base*=.9+.22*lnNoise(q*vec2(.09,.03)+sd*9.); pxM=.35; pxR=.52; mz=0.; }
    else { base=mix(vec3(.17,.29,.43),vec3(.34,.48,.62),h1); pxM=.55; pxR=.40; mz=0.; }
    // cladding panels
    bool plate=kd==8||kd==9; vec2 ps=plate?vec2(10.,24.):vec2(2.5,4.)*(h2<.4?vec2(1.,.5):vec2(1.)); vec2 pi=floor(q/ps), pf=q-pi*ps; float ph=lnHash(pi+sd*19.);
    float jt=mrWall(min(min(pf.x,ps.x-pf.x),min(pf.y,ps.y-pf.y)),.03,px)*(plate?.7:1.);
    base*=plate?.97+.06*ph:.86+.28*ph; pxR+=(ph-.5)*(plate?.03:.16)+(grain-.5)*.08; pxN=(T*(ph-.5)+B*(lnHash(pi+3.+sd)-.5))*(plate?.006:.035)*pxM;
    float m=mz<.5?0.:mrMaze(q/1.25,floor(sd*97.),.055,px/1.25)*step(.3,e); if(kd==1&&min(s.x,s.y)>6.) m=max(m,.8*mrMaze(q/vec2(3.75,6.25),floor(sd*31.),.05,px/5.)*step(.3,e));
    float gr=max(jt,m); base*=1.-.72*gr; pxR=mix(pxR,.8,gr); base*=kd==8?.95+.08*stain:.82+.3*stain; 
    base*=mix(1.18,1.,smoothstep(.05,.16+px,e));              // worn bright arris
    c=base;
    // punched windows on the 4 m floors
    vec2 cs=vec2(3.,4.), id=floor(q/cs), f=q-id*cs; float hw=lnHash(id+sd*23.);
    float run=lnHash(vec2(floor(id.x/4.),id.y)+sd*11.); 
    if(!plate&&s.x>2.9&&s.y>3.9&&(id.x+1.)*3.<=s.x+.01&&(id.y+1.)*4.<=s.y+.01&&(run<pp||hw<pp*.35)){
      vec2 o=vec2(run<pp?.12:.6,.75), sz=vec2(3.-2.*o.x,run<pp?2.35:2.2); vec2 g=f-o; vec2 d2=min(g,sz-g); float in1=smoothstep(-px*.5,px*.5,min(d2.x,d2.y));
      float on=step(lnHash(id*1.7+sd*3.),.45+.1*uNight); vec3 rm=mrRoom(clamp(g,vec2(0.),sz),sz,5.,rv,hw)*(on*li*.8+.05);
      c=mix(c,vec3(.02,.025,.03),in1); pxR=mix(pxR,.07,in1); pxM*=1.-in1; pxE=rm*in1; pxN*=1.-in1; }
  }
  // water light thrown on to low walls beside the harbour
  if(vWP.y<26.&&vWP.x+uOriginX<1185.&&an.y<.5){ float k=smoothstep(26.,0.,vWP.y)*smoothstep(88.,66.,abs(vWP.z))*(.35+.65*an.z); if(k>0.) pxE+=c*mrCaustic(vec2(dot(vWP+vec3(uOriginX,0.,0.),T),vWP.y*1.6))*k*(uSkyAmb*.32+uSunColor*max(uSunDir.y,0.)*.055+vec3(.35,.25,.15)*art*.25)*smoothstep(2.5,.4,px); }
  diffuseColor.rgb=max(c,vec3(0.));
}`;
export const pixMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), 'marina-pix', {
  vPars: 'varying vec3 vPL, vPS, vPN;',
  vertex: 'vPS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vPL=position*vPS; vPN=normal;',
  fPars: PIX_GLSL, color: PIX_COLOR, rough: 'roughnessFactor=clamp(pxR,.05,1.); metalnessFactor=pxM;',
  normal: 'normal=normalize(normal+(viewMatrix*vec4(pxN,0.)).xyz);', emissive: 'totalEmissiveRadiance+=pxE;',
});
/** Flawless outer mirror of the gate bays, seen from the desert. */
export const mirrorMat = patch(new THREE.MeshStandardMaterial({ color: 0xc9d6df, metalness: 1, roughness: .045 }), 'marina-mirror', {
  color: 'vec2 mq=vec2(vWP.x,vWP.y); vec2 mf=abs(fract(mq/vec2(5.,10.)+.5)-.5)*vec2(5.,10.); float mw=fwidth(mq.x)+fwidth(mq.y); diffuseColor.rgb*=1.-.35*smoothstep(.04+mw,.04,min(mf.x,mf.y))*min(1.,.08/mw);',
});

/* ---------- planting ---------- */
const leaf = (path) => { const t = tex(path, { srgb: true, repeat: false }); return t; };
const shrubTex = leaf('foliage/shrub_card_rgba.webp'), vineTex = leaf('foliage/hanging_vine_rgba.webp');
const leafPatch = key => ({
  vPars: 'varying float vLY;',
  vertex: `vLY=position.y; { vec4 w=instanceMatrix*vec4(0.,0.,0.,1.); float a=uTime*1.7+w.x*.31+w.z*.27; transformed.x+=sin(a+position.y*.6)*.05*(1.+length(uWind.xz)*.05); }`,
  color: 'diffuseColor.rgb*=.55+.45*smoothstep(-1.,1.2,vLY);',
  fPars: 'varying float vLY;', normal: 'normal=normalize(vNormal);',
  // sun coming through the leaves towards the eye
  emissive: '{ vec3 V=normalize(vWP-cameraPosition); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.15,1.05,.45)*uSunColor*lnGlassSun(vWP)*lnSunShadow(vWP,vec3(0.,1.,0.))*.30*pow(max(dot(V,uSunDir),0.),2.); totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.14+lnArt(vWP)*vec3(.06,.05,.03)); }',
});
const mkLeaf = (map, key) => { const m = patch(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .85 }), key, leafPatch(key)); const old = m.onBeforeCompile; m.onBeforeCompile = sh => { old(sh); sh.vertexShader = 'uniform float uTime; uniform vec3 uWind;\n' + sh.vertexShader; }; return m; };
export const bushMat = mkLeaf(shrubTex, 'marina-bush'), vineMat = mkLeaf(vineTex, 'marina-vine');
function quads(list) {              // list of {c, u, v, n[4 normals]?}
  const P = [], N = [], UV = [], I = [];
  for (const q of list) { const b = P.length / 3; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, d], i) => { const p = q.c.clone().addScaledVector(q.u, a).addScaledVector(q.v, d); P.push(p.x, p.y, p.z); const n = q.n ? q.n : p.clone().add(new THREE.Vector3(0, .6, 0)).normalize(); N.push(n.x, n.y, n.z); UV.push(a * .5 + .5, d * .5 + .5); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.userData.shared = true; return g;
}
// a rounded clump of leaf cards, radius about 1
const mkBush = (count, k) => { const L = []; for (let i = 0; i < count; i++) { const y = 1 - (i + .5) / count * 1.7, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); const u = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), v = new THREE.Vector3().crossVectors(n, u).normalize(); u.addScaledVector(n, .5 * Math.sin(i * 5)).normalize(); L.push({ c: n.clone().multiplyScalar(.55), u: u.multiplyScalar(k), v: v.multiplyScalar(k) }); } return quads(L); }, bushGeo = mkBush(15, .62), bushFar = mkBush(7, .86);
const vineGeo = (() => { const L = []; for (let i = 0; i < 3; i++) { const x = (i - 1) * .75; L.push({ c: new THREE.Vector3(x, -1, .12 + .16 * (i & 1)), u: new THREE.Vector3(.5, 0, .1 * (i - 1)), v: new THREE.Vector3(0, 1 - .16 * (i % 2), .04), n: new THREE.Vector3(.2 * (i - 1), .45, .87).normalize() }); } return quads(L); })();
const trunkGeo = new THREE.CylinderGeometry(.6, 1, 1, 6, 1); trunkGeo.translate(0, .5, 0); trunkGeo.userData.shared = true;
export const barkMat = new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: .95 });
const TINT = { green: [[.62, .8, .4], [.5, .72, .36], [.75, .85, .42], [.42, .62, .33]], olive: [[.62, .62, .24], [.8, .7, .26], [.55, .62, .26], [.95, .72, .24]], deep: [[.34, .5, .24], [.42, .56, .26], [.30, .42, .22]], lime: [[.75, 1.1, .3], [.95, 1.2, .3], [.6, .9, .32]], amber: [[1.35, .82, .25], [1.15, .72, .22]], magenta: [[1.7, .35, .75], [1.5, .3, .5]], white: [[1.5, 1.45, 1.3]] };
/** Planting made of leaf clumps, trailing vines and small trees. */
export class Plants {
  constructor(r) { this.r = r; this.b = []; this.v = []; this.t = []; }
  tint(kind) { const r = this.r, c = r.pick(TINT[kind] || TINT.green), k = r.range(.75, 1.15); return c.map(x => x * k); }
  bush(x, y, z, s, kind = 'green', sy = .8) { this.b.push([x, y, z, s, s * sy, s, this.r() * 6.28, this.tint(kind)]); return this; }
  vine(x, y, z, w, h, yaw, kind = 'green') { this.v.push([x, y, z, w, h, w, yaw, this.tint(kind)]); return this; }
  tree(x, y, z, h, kind = 'green') {
    const r = this.r, cr = h * .30; this.t.push([x, y, z, h * .028, h * .62, h * .028, r() * 6, [1, 1, 1]]);
    const n = 5 + Math.round(h / 3); const c = this.tint(kind);
    for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), q = cr * r.range(.25, .85), s = cr * r.range(.5, .75); this.b.push([x + Math.cos(a) * q, y + h * r.range(.52, .9), z + Math.sin(a) * q, s, s * .75, s, r() * 6.28, c.map(v => v * r.range(.8, 1.15))]); }
    return this;
  }
  /** light: fewer, larger leaf cards, for plants seen from a distance. */
  meshes(dx = 0, opt = {}, light = false) {
    const pack = (a, geometry, material, o = {}) => { if (!a.length) return; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), matrices = new Float32Array(16 * a.length), colors = new Float32Array(3 * a.length);
      a.forEach((e, i) => { m.compose(p.set(e[0] - dx, e[1], e[2]), q.setFromAxisAngle(up, e[6]), s.set(e[3], e[4], e[5])).toArray(matrices, i * 16); colors.set(e[7], i * 3); }); out.push({ geometry, material, matrices, colors, ...o, ...opt }); };
    const out = []; pack(this.b, light ? bushFar : bushGeo, bushMat); pack(this.v, vineGeo, vineMat, { cast: false }); pack(this.t, trunkGeo, barkMat); return out;
  }
}
/** Rows of rectangles for the walker, in absolute X. */
export class Walk {
  constructor() { this.g = new Map(); this.s = new Map(); this.rects = []; }
  put(map, x0, x1, r) { for (let k = Math.floor(x0 / 100); k <= Math.floor(x1 / 100); k++) { let a = map.get(k); if (!a) map.set(k, a = []); a.push(r); } }
  floor(x0, x1, z0, z1, y, y1, axis = 'x') { if (z0 > z1) { [z0, z1] = [z1, z0]; if (axis === 'z' && y1 !== undefined) [y, y1] = [y1, y]; } const r = { x0, x1, z0, z1, y, y1, axis }; this.rects.push(r); this.put(this.g, x0, x1, r); }
  wall(x0, x1, y0, y1, z0, z1) { if (z0 > z1) [z0, z1] = [z1, z0]; if (x1 < x0) [x0, x1] = [x1, x0]; this.put(this.s, x0 - 2, x1 + 2, { x0, x1, y0, y1, z0, z1 }); }
  ground(X, z, ymax) { let b = null; const a = this.g.get(Math.floor(X / 100)); if (a) for (const w of a) if (X >= w.x0 && X <= w.x1 && z >= w.z0 && z <= w.z1) { const h = w.y1 === undefined ? w.y : w.y + (w.y1 - w.y) * (w.axis === 'z' ? (z - w.z0) / (w.z1 - w.z0) : (X - w.x0) / (w.x1 - w.x0)); if (h <= ymax && (b === null || h > b)) b = h; } return b; }
  hit(X, y, z, r, h) { const a = this.s.get(Math.floor(X / 100)); if (a) for (const s of a) if (X > s.x0 - r && X < s.x1 + r && z > s.z0 - r && z < s.z1 + r && y + h > s.y0 && y + .45 < s.y1) return true; return false; }
}
