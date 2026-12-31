// Hidden Marina kit: geometry batches, the box material of the inhabited walls, simple planting and walk data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, shaderMaterial } from '../core/shared.js';
import { tex } from '../core/assets.js';

/** Materials whose meshes never need to throw a shadow. */
export const NOCAST = new Set();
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
  /** Takes over everything another batch holds, so that both end up in the same few meshes. */
  take(o) { for (const [m, l] of o.by) this.by.has(m) ? this.by.get(m).push(...l) : this.by.set(m, l); o.by = new Map(); return this; }
  /** A copy that shares nothing, for a merge of its own. */
  copy() { const c = new Batch(); for (const [m, l] of this.by) c.by.set(m, l.map(g => g.clone())); return c; }
  meshes(opt = {}) {
    const out = [...this.inst];
    for (const [material, list] of this.by) { const geometry = list.length > 1 ? mergeGeometries(list) : list[0]; if (list.length > 1) for (const g of list) g.dispose(); out.push({ geometry, material, cast: !material.transparent && material.name !== 'lamp' && !NOCAST.has(material), ...opt }); }
    return out;
  }
}
/** Adds chunk-style mesh records to an ordinary group. */
export function addMeshes(group, list) {
  for (const m of list) {
    let o;
    if (m.matrices) { o = new THREE.InstancedMesh(m.geometry, m.material, m.matrices.length / 16); o.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); if (m.colors) o.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); o.computeBoundingSphere(); }
    else o = new THREE.Mesh(m.geometry, m.material);
    o.castShadow = m.cast !== false; o.receiveShadow = m.receive !== false; o.renderOrder = m.order ?? (m.material.alphaTest > 0 ? 1 : 0); o.raycast = () => {}; group.add(o);
  }
  return group;
}

/* ---------- boxes ---------- */
/** SHELL pale cast stone, DARK bronze-black metal, GLASS storeys of rooms behind glass, LOGGIA open rooms with a timber
 *  back wall, ROOM one tall lit hall, GREEN hanging garden, STONE quay stone, TIMBER slats, VITRINE lit shop. */
export const K = { SHELL: 0, DARK: 1, GLASS: 3, ROOM: 4, GREEN: 5, STONE: 6, TIMBER: 7, LOGGIA: 8, VITRINE: 10 };
/** List of axis-aligned boxes drawn in one instanced call. k: kind, seed, p: share of windows. */
export class Pix {
  constructor() { this.a = []; }
  add(x0, x1, y0, y1, z0, z1, k, seed, p = .1) { if (z0 > z1) [z0, z1] = [z1, z0]; this.a.push([x0, x1, y0, y1, z0, z1, k, seed, p]); return this; }
  mesh(dx = 0, filter = null, opt = {}) {
    const a = filter ? this.a.filter(filter) : this.a, n = a.length; if (!n) return null;
    const matrices = new Float32Array(16 * n), colors = new Float32Array(3 * n);
    a.forEach((b, i) => { const o = i * 16; matrices[o] = b[1] - b[0]; matrices[o + 5] = b[3] - b[2]; matrices[o + 10] = b[5] - b[4]; matrices[o + 12] = (b[0] + b[1]) / 2 - dx; matrices[o + 13] = (b[2] + b[3]) / 2; matrices[o + 14] = (b[4] + b[5]) / 2; matrices[o + 15] = 1; colors.set([b[6], b[7], b[8]], i * 3); });
    const { small, ...o2 } = opt; return { geometry: small ? smallBox : unitBox, material: pixMat, matrices, colors, ...o2 };
  }
}
const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.userData.shared = true;
const smallBox = unitBox.clone(); smallBox.userData = { shared: true, small: true };      // left out of the water's reflection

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
/** Light that comes down the open wells between the ribs, for anything that stands in them. n: face normal. */
export const WELL_GLSL = /* glsl */`
vec3 mrWell(vec3 p, vec3 n){ float X=p.x+uOriginX, up=max(500.-p.y,0.), in1=smoothstep(-100.,-80.,X)*smoothstep(352.,300.,X)*step(abs(p.z),99.);
  // sky falls between the ribs and fades with depth; the sunlit heads of the ribs throw a warmer light after it
  vec3 l=uSkyAmb*(.46*exp(-up/150.)+.075)+uSunColor*max(uSunDir.y,0.)*vec3(1.,.90,.74)*(.016*exp(-up/110.)+.003);
  // low sun and bright water come in at the mouth and wash the faces that look out to sea
  float sea=exp(-max(X+60.,0.)/190.)*smoothstep(.2,-.9,n.x); l+=(uSkyAmb*.16+uSunColor*max(-uSunDir.x,0.)*vec3(1.,.84,.66)*.009)*sea;
  l+=(uSkyAmb*.05+uSunColor*max(uSunDir.y,0.)*.006)*max(.35-n.y,0.)*exp(-max(p.y,0.)/70.);   // off the water
  // the sunlit wall of the nave throws its light across on to the one in shade
  float low=max(-uSunDir.x,0.)*smoothstep(0.,.12,uSunDir.y), face=max(-n.z*sign(p.z),0.)*step(0.,uSunDir.z*p.z); l+=uSunColor*vec3(1.,.83,.60)*low*(.014+.075*face)*exp(-max(X,0.)/420.)*smoothstep(0.,60.,p.y);
  l*=1.-.72*smoothstep(20.5,17.,p.y)*smoothstep(59.,66.,abs(p.z));                                  // under the arcade there is no sky
  return l*in1*.80*(1.-uNight*.6); }
`;
/** Thinner air for the stone and the water of the nave and the harbour, so that near and far keep their own values. Last in fPars. */
const SEA_AIR = /* glsl */`
  // the lit air of the canyon as it is met from the sea: sky above, sun-warmed towards the water
  vec3 mrSeaAir(float y){ float s=max(-uSunDir.x,0.)*smoothstep(0.,.12,uSunDir.y); vec3 a=uSkyAmb*(.56+.60*smoothstep(40.,480.,y))+uSunColor*vec3(1.,.86,.66)*(.030+.100*s)*(.75+.6*smoothstep(0.,420.,y)); return mix(a,vec3(.009,.012,.020)+vec3(.030,.017,.007)*smoothstep(300.,0.,y),uNight); }
`;
export const HALL_HAZE = SEA_AIR + /* glsl */`
  vec3 mgHaze(vec3 col,vec3 wp,float dist){ float X=wp.x+uOriginX, out1=smoothstep(-70.,-220.,cameraPosition.x+uOriginX); vec3 h=lnHaze(col,wp,dist); h=mix(h,mix(col,h,.38),smoothstep(1260.,1080.,X)*(1.-uDust));
    return mix(h,mrSeaAir(wp.y),out1*(1.-uDust)*step(abs(wp.z),97.)*(1.-exp(-max(X,0.)/820.))); }
  #define lnHaze mgHaze
`;
const PIX_GLSL = /* glsl */`
varying vec3 vPL, vPS, vPN;
float pxR, pxM; vec3 pxE, pxN;
${ROOM_GLSL}
${WELL_GLSL}
float mrWall(float d,float w,float px){ return smoothstep(w+px,w-px,d)*min(1.,2.*w/max(px,1e-4)); }
float mrCaustic(vec2 p){ float a=0.; for(int i=0;i<2;i++){ vec2 q=p*(.42+.31*float(i))+vec2(uTime*.21,-uTime*.16)*(i==0?1.:-1.3); q+=.9*vec2(lnNoise(q*1.7+uTime*.3),lnNoise(q*1.7+9.-uTime*.25)); a+=pow(abs(1.-abs(2.*lnNoise(q*1.6)-1.)),7.); } return a; }
`;
const PIX_COLOR = /* glsl */`
{
  vec3 an=abs(vPN), T=vec3(1,0,0), B=vec3(0,1,0); vec2 q,s;
  if(an.x>.5){ q=vPL.zy; s=vPS.zy; T=vec3(0,0,1); } else if(an.z>.5){ q=vPL.xy; s=vPS.xy; } else { q=vPL.xz; s=vPS.xz; B=vec3(0,0,1); }
  q+=s*.5; float sd=vColor.y+dot(vPN,vec3(.13,.29,.41)); int kd=int(vColor.x+.5);
  float px=max(length(dFdx(q)),length(dFdy(q))); vec2 e2=min(q,s-q); float e=min(e2.x,e2.y);
  mrW=px; vec3 V=normalize(vWP-cameraPosition), rv=vec3(dot(V,T),dot(V,B),max(-dot(V,vPN),.02));
  float art=max(lnArt(vWP),uNight*.9), li=.16+.50*art; float h1=fract(sd*17.31), h2=fract(sd*43.7);
  vec3 c; pxE=vec3(0.); pxN=vec3(0.); pxM=0.; pxR=.6;
  if(an.y>.5 && vPN.y<0.){                                     // undersides: warm boards with recessed light lines
    float bd=lnHash(floor(vec2(q.y/.3,sd*9.))); c=mix(vec3(.27,.165,.10),vec3(.36,.24,.155),bd); if(kd==1) c=vec3(.10,.085,.075); if(kd==0) c=vec3(.52,.50,.47);
    c*=1.-.5*mrWall(abs(fract(q.y/.3)-.5)*.3,.012,px); float st=mrWall(abs(e-.9),.05,px); if(min(s.x,s.y)>2.4&&kd!=1) pxE+=vec3(1.,.64,.32)*st*(.25+2.6*art);
    pxE+=c*vec3(1.,.72,.45)*art*.09;
  } else if(an.y>.5){                                         // tops: stone, a planted strip towards the water side
    float n=lnNoise((vWP.xz+vec2(uOriginX,0.))*.9); c=vec3(.56,.52,.45)*(.85+.25*n); pxR=.85; if(kd==5) c=mix(vec3(.05,.075,.03),vec3(.12,.15,.06),n);
  } else if(kd==3||kd==8){                                    // storeys 4 m high, bays 3.5 m wide
    vec2 cs=vec2(3.5,4.), id=floor(q/cs), f=q-id*cs; float hh=lnHash(id+sd*31.), run=lnHash(vec2(floor(id.x/2.),id.y)+sd*13.);
    float slab=mrWall(min(f.y,4.-f.y),.20,px), mul=mrWall(min(f.x,3.5-f.x),.05,px); vec3 slc=vec3(.50,.48,.45);
    if(kd==8){                                                 // loggia: a deep open room, timber back wall, a rail across it
      vec3 rm=mrRoom(f,cs,3.4,rv,hh); c=mix(vec3(.20,.115,.065),slc,max(slab,mrWall(min(f.x,3.5-f.x),.14,px))); float in1=1.-max(slab,mrWall(min(f.x,3.5-f.x),.14,px));
      pxE=rm*in1*(.03+.10*art+.55*step(.66,hh)*li); pxE+=c*in1*uSkyAmb*.05; float rl=mrWall(abs(f.y-1.25),.035,px)*in1; c=mix(c,vec3(.5,.42,.32),rl); pxE*=1.-.7*rl; pxR=.7;
    } else { float on=step(run,.27+.24*uNight), sash=mrWall(abs(f.y-2.9),.03,px); vec3 rm=mrRoom(f,cs,6.,rv,hh);
      c=vec3(.022,.028,.032); pxR=.055; pxE=rm*(on*li*(.45+.8*hh)+.05); float blind=step(.70,lnHash(id+sd*7.))*step(f.y,4.-.2)*step(4.-.3-2.6*lnHash(id+5.),f.y); c=mix(c,vec3(.55,.50,.42),blind*.8); pxE*=1.-.8*blind; pxR=mix(pxR,.7,blind);
      float br=max(mul,sash); c=mix(c,vec3(.17,.12,.085),br); pxE*=1.-br; pxR=mix(pxR,.4,br); pxM=br*.6; c=mix(c,slc,slab); pxE*=1.-slab; pxR=mix(pxR,.7,slab); pxM*=1.-slab;
      vec2 pt=vec2(lnHash(id+sd),lnHash(id+sd+5.))-.5; pxN=(T*pt.x+B*pt.y)*.016*(1.-slab); }
  } else if(kd==10){                                          // shop: a glazed box, every floor lit
    vec2 cs=vec2(3.5,5.), id=floor(q/cs), f=q-id*cs; float hh=lnHash(id+sd*31.); vec3 rm=mrRoom(f,cs,8.,rv,hh);
    float mul=max(mrWall(min(f.x,3.5-f.x),.05,px),mrWall(min(f.y,5.-f.y),.22,px)); mul=max(mul,mrWall(e,.3,px));
    c=mix(vec3(.03,.035,.035),vec3(.34,.25,.17),mul); pxR=mix(.06,.45,mul); pxM=mul*.3; pxE=rm*(.18+.62*art+.4*uNight)*step(.18,hh)*(.45+.8*hh)*(1.-mul); pxE+=vec3(1.,.74,.44)*mrWall(abs(f.y-4.5),.06,px)*(.25+1.2*art);
  } else if(kd==4){                                           // one tall lit hall behind bronze mullions
    float fr=mrWall(e,.35,px); vec2 cs=vec2(s.x,min(9.,s.y)); vec2 f=q; float fl=floor(f.y/cs.y); f.y-=fl*cs.y; f=clamp(f,vec2(0.),cs);
    vec3 rm=mrRoom(f,cs,9.,rv,fract(sd*5.7+fl*.37)); fr=max(fr,mrWall(min(f.y,cs.y-f.y),.18,px)); fr=max(fr,mrWall(abs(fract(q.x/2.33)-.5)*2.33-1.165,.05,px)*0.); fr=max(fr,mrWall(min(fract(q.x/2.33),1.-fract(q.x/2.33))*2.33,.05,px));
    pxE=rm*(.34+.60*art+.4*(1.-lnInside(vWP)))*(1.-fr); c=mix(vec3(.02),vec3(.30,.20,.12),fr); pxR=mix(.07,.4,fr); pxM=fr*.6;
  } else if(kd==5){                                           // hanging garden: silver-green, sage and a little violet
    vec2 w=vec2(q.x,q.y*.6)+sd*50.; float n=lnFbm(w*.9), n2=lnNoise(w*.13), n3=lnNoise(w*5.); c=mix(vec3(.022,.040,.018),vec3(.15,.19,.095),n*1.2*n3+.18*n3);
    c=mix(c,vec3(.26,.27,.20)*(.35+n*n3*1.6),smoothstep(.55,.8,n2)*.8); c=mix(c,vec3(.24,.11,.32)*(.35+n*n3*1.8),smoothstep(.70,.80,lnNoise(w*.11+31.))*.7);
    c*=.55+.8*n; pxR=.95; pxN=(T*(n3-.5)+B*(lnNoise(w*5.+8.)-.5))*1.1;
  } else {
    float grain=lnNoise(vec2(q.x*7.,q.y*.35)+sd*70.), stain=lnFbm(vec2(q.x*.8,q.y*.12)+sd*33.);
    if(kd==1){ c=mix(vec3(.060,.052,.046),vec3(.13,.105,.085),h1)*(.8+.4*stain); pxM=.7; pxR=.40+.1*grain; }
    else if(kd==7){ float sl=fract(q.x/.42), id=floor(q.x/.42); c=mix(vec3(.30,.165,.085),vec3(.47,.29,.165),lnHash(vec2(id,sd*77.))); c*=1.-.75*mrWall(min(sl,1.-sl)*.42,.05,px); pxR=.62; }
    else { c=kd==6?mix(vec3(.55,.49,.40),vec3(.66,.61,.53),h1):vec3(.60,.585,.555); vec2 ps=vec2(3.,4.), pi=floor(q/ps), pf=q-pi*ps; float ph=lnHash(pi+sd*19.);
      c*=(.93+.12*ph)*(.86+.24*stain)*(1.-.45*mrWall(min(min(pf.x,3.-pf.x),min(pf.y,4.-pf.y)),.02,px)); pxR=.62+.1*grain; }
    c*=mix(1.12,1.,smoothstep(.05,.16+px,e));
  }
  // water light thrown on to low walls beside the harbour
  if(vWP.y<9.&&vWP.x+uOriginX<1185.&&an.y<.5){ float k=.7*smoothstep(9.,1.,vWP.y)*smoothstep(95.,66.,abs(vWP.z))*(.35+.65*an.z); if(k>0.) pxE+=c*mrCaustic(vec2(dot(vWP+vec3(uOriginX,0.,0.),T),vWP.y*1.6))*k*(uSkyAmb*.14+uSunColor*max(uSunDir.y,0.)*.026+vec3(.35,.25,.15)*art*.08)*smoothstep(2.5,.4,px); }
  pxE+=max(c,vec3(0.))*mrWell(vWP,vPN);
  diffuseColor.rgb=max(c,vec3(0.));
}`;
export const pixMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), 'marina-pix', {
  vPars: 'varying vec3 vPL, vPS, vPN;',
  vertex: 'vPS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vPL=position*vPS; vPN=normal;',
  fPars: PIX_GLSL + HALL_HAZE, color: PIX_COLOR, rough: 'roughnessFactor=clamp(pxR,.05,1.); metalnessFactor=pxM;',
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
  color: 'diffuseColor.rgb*=(.62+.45*smoothstep(-1.,1.2,vLY))*mix(1.45,1.,lnInside(vWP));',
  fPars: 'varying float vLY;' + WELL_GLSL + HALL_HAZE, normal: 'normal=normalize(vNormal);',
  // sun coming through the leaves towards the eye
  emissive: '{ vec3 V=normalize(vWP-cameraPosition); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.15,1.05,.45)*uSunColor*lnGlassSun(vWP)*lnSunShadow(vWP,vec3(0.,1.,0.))*.30*pow(max(dot(V,uSunDir),0.),2.); totalEmissiveRadiance+=diffuseColor.rgb*(mrWell(vWP,vec3(0.,1.,0.))*1.6+uSkyAmb*(.14+.50*(1.-lnInside(vWP)))+uSunColor*vec3(1.,1.,.55)*max(uSunDir.y,0.)*.05*(1.-lnInside(vWP))+lnArt(vWP)*vec3(.06,.05,.03)); }',
});
const mkLeaf = (map, key) => { const m = patch(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .85 }), key, leafPatch(key)); const old = m.onBeforeCompile; m.onBeforeCompile = sh => { old(sh); sh.vertexShader = 'uniform float uTime; uniform vec3 uWind;\n' + sh.vertexShader; }; return m; };
/**
 * The canyon as the sea sees it: beyond the harbour the haze of the real bays closes up, so a few silhouettes stand at true
 * depths behind the nave, far ones first: stepped terraces on both sides, bridges with trees, rows of lit rooms. Every
 * sheet has its own share of haze. They fade out as the visitor comes in through the portal. list: [X, half opening]
 */
export function vista(list) {
  const P = [], U = [], I = []; [...list].sort((a, b) => b[0] - a[0]).forEach(([X, w], n) => { const b = P.length / 3; for (const [y, z] of [[-3, -72], [-3, 72], [512, 72], [512, -72]]) { P.push(X, y, z); U.push(w, n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = shaderMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide, vertexShader: 'varying vec2 vQ; varying vec3 vWP; void main(){ vQ=uv; vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: SEA_AIR + /* glsl */`varying vec2 vQ; varying vec3 vWP;
    void main(){ float cx=cameraPosition.x+uOriginX, show=smoothstep(-60.,-230.,cx); if(show<.01) discard;
      if(vQ.x<0.){ // a sheet of lit air closes the nave, so that the arches and the Lantern stand against light
        vec3 V=normalize(vWP-cameraPosition); float sh=lnFbm(vec2(vWP.z*.05+vWP.y*.018,vQ.y)); gl_FragColor=vec4(lnAirOut(mrSeaAir(vWP.y),cameraPosition,V,max(-70.-cx,0.)),show*(1.-uDust)*(.12+.40*sh)*smoothstep(-3.,30.,vWP.y)*smoothstep(505.,400.,vWP.y)*(1.-.6*uNight)); return; }
      float X=vWP.x+uOriginX, y=vWP.y, z=vWP.z, az=abs(z), sd=vQ.y*17.3+(z<0.?5.:0.), px=fwidth(y)+1e-3;
      // terraces: blocks of three storeys, pushed out and drawn back, broad deck fronts every 100 m
      float blk=floor(y/12.), hb=lnHash(vec2(blk,sd)), hc=lnHash(vec2(floor(y/36.),sd+3.)), dk=mod(y+16.,100.);
      float w=vQ.x+13.*hb*hc+7.*lnNoise(vec2(y*.021,sd))-(dk<16.?7.:0.), top=500.+9.*lnNoise(vec2(z*.22,sd))*step(w+2.,az);
      if(y<78.&&X<1185.) w=62.;                                                       // the harbour hall stays open
      float side=smoothstep(-px,px,az-w)*smoothstep(px,-px,y-top);
      // two or three bridges to a sheet, flat on top and arched below, with a hedge and trees along them
      float br=0., hedge=0., deckY=0.; for(int i=0;i<3;i++){ float k=float(i), Y=130.+k*118.+62.*lnHash(vec2(k,vQ.y+2.)), t=clamp(az/max(w,1.),0.,1.), on=step(.28,lnHash(vec2(k,vQ.y+7.)));
        float lo=Y-4.-15.*t*t*t; br=max(br,on*smoothstep(-px,px,y-lo)*smoothstep(px,-px,y-Y)); float hg=Y+1.5+7.*lnNoise(vec2(z*.28+k*9.,vQ.y*3.)); hedge=max(hedge,on*smoothstep(-px,px,y-Y)*smoothstep(px,-px,y-hg)); if(on>.5&&y>lo&&y<hg) deckY=Y; }
      float a=max(side,max(br,hedge)); if(a<.3) discard; float rec=1.-.55*smoothstep(0.,16.,az-w)*side*(1.-br);
      float fl=fract(y/4.), slab=mix(.5,smoothstep(.22,.30,fl),smoothstep(3.,1.2,px)), cell=lnHash(vec2(floor(z/9.),floor(y/8.)+vQ.y*31.)), lit=step(.56,cell)*step(.35,hb+.3*hc);
      float green=max(hedge,side*(1.-br)*smoothstep(.52,.68,lnNoise(vec2(z*.10+sd*3.,y*.033)))*.85);
      vec3 al=mix(mix(vec3(.50,.43,.35),vec3(.27,.19,.13),hc),vec3(.60,.56,.50),1.-slab); al=mix(al,vec3(.105,.15,.055),green);
      float sea=max(-uSunDir.x,0.), sun=lnSunFar(vec3(vWP.x-2.,y,min(az,43.)*sign(z)));
      vec3 c=al*(uSkyAmb*(.58+.70*exp(-(500.-y)/170.))+uSunColor*(vec3(1.,.88,.70)*sea*(.16+.28*sun)+.016*max(uSunDir.y,0.)));
      c+=vec3(1.,.60,.27)*lit*slab*(1.-green)*(side>.5||br>.5?1.:0.)*(1.15+1.1*smoothstep(300.,20.,y))*mix(1.,.55,uNight)*(.4+.9*fract(cell*37.));
      c*=rec;                                                                         // walls step back into their own shade behind the front edge
      // haze by depth and by height: thin and warm near the water, bright under the sky
      float L=X+70., h=1.-exp(-L/2100.); vec3 air=mrSeaAir(y);
      c=mix(c,air,h); gl_FragColor=vec4(lnAirOut(c,cameraPosition,(vWP-cameraPosition)/distance(vWP,cameraPosition),max(-70.-cx,0.)),a*show); }` });
  const o = new THREE.Mesh(g, m); o.renderOrder = 4; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; return o;
}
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
const TINT = { green: [[.50, .66, .40], [.42, .58, .36], [.60, .70, .44]], sage: [[.62, .72, .56], [.72, .80, .64], [.52, .62, .48]], silver: [[.88, .94, .84], [.78, .86, .78]], deep: [[.30, .42, .24], [.36, .48, .28], [.26, .38, .22]], lime: [[.62, .82, .36], [.72, .90, .40]], violet: [[.80, .40, 1.15], [.62, .34, .95], [.95, .50, 1.2]], coral: [[1.5, .62, .42], [1.35, .50, .45]], white: [[1.45, 1.42, 1.3]] };
/** Planting made of leaf clumps, trailing vines and small trees. */
export class Plants {
  constructor(r) { this.r = r; this.b = []; this.v = []; this.t = []; }
  tint(kind) { const r = this.r, c = r.pick(TINT[kind] || TINT.sage), k = r.range(.75, 1.15); return c.map(x => x * k); }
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
    const out = []; if (light) pack(this.b, bushFar, bushMat); else { pack(this.b.filter(e => e[1] < 5), bushGeo, bushMat); pack(this.b.filter(e => e[1] >= 5), bushFar, bushMat, { cast: false }); } pack(this.v, vineGeo, vineMat, { cast: false }); pack(this.t, trunkGeo, barkMat); return out;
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
