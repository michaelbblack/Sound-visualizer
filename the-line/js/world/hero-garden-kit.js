// Geometry writer and the one solid material of the garden district.
// Everything hard (concrete, bronze, pale metal, perforated screens, rooms, paving,
// lawn) is a single draw call per bay: a finish number travels with each vertex.
// aU = position on the face in metres, aE = distance to up to four edges, aM = [finish, seed].
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { leafTile } from './hero-garden-atlas.js';

export const F = { CONCRETE: 0, BRONZE: 1, PALE: 2, PERF: 3, TIMBER: 4, ROOM: 5, PAVE: 6, LAWN: 7, DARK: 8, IVY: 9, SCRIM: 10, LAMP: 11, PLEAT: 12, SOFFIT: 13, GLASS: 14, STEEL: 15, ROCK: 16, SOIL: 17, SKIN: 18, GLEAM: 19 };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const vec = { sub, add, dot, cross, unit, mix };
const FAR = 1e3;

/** Newell normal of a polygon. */
export function normalOf(p) {
  const n = [0, 0, 0];
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  return unit(n);
}
/** Polygon offset inwards by w in its own plane (convex). */
export function inset(p, w) {
  const n = normalOf(p), k = p.length, out = [];
  for (let i = 0; i < k; i++) {
    const a = p[(i + k - 1) % k], b = p[i], c = p[(i + 1) % k], e0 = unit(sub(b, a)), e1 = unit(sub(c, b)), m0 = cross(n, e0), m1 = cross(n, e1);
    const s = Math.max(.35, 1 + dot(m0, m1)); out.push(add(b, [m0[0] + m1[0], m0[1] + m1[1], m0[2] + m1[2]], w / s));
  }
  return out;
}

export class Writer {
  constructor(ox = 0) { this.ox = ox; this.P = []; this.N = []; this.D = []; this.I = []; this.n = 0; }
  get tris() { return this.I.length / 3; }
  /** convex planar polygon; o: { u: direction of the texture's long axis, seed, n: normal, uv: origin } */
  poly(p, finish, o = {}) {
    const n = o.n || normalOf(p), k = p.length;
    let U = o.u; if (!U) { U = cross([0, 1, 0], n); if (dot(U, U) < .02) U = [1, 0, 0]; } U = add(U, n, -dot(U, n)); if (dot(U, U) < 1e-4) U = Math.abs(n[1]) > .9 ? [1, 0, 0] : cross([0, 1, 0], n); U = unit(U);
    const V = cross(n, U), org = o.uv || [0, 0, 0], e = [], seed = o.seed ?? 0;
    for (let i = 0; i < Math.min(4, k); i++) { const a = p[i], d = unit(sub(p[(i + 1) % k], a)); e.push([a, cross(n, d)]); }
    const b = this.n;
    for (const q of p) {
      this.P.push(q[0] - this.ox, q[1], q[2]); this.N.push(n[0], n[1], n[2]); const r = [q[0] - org[0] - 3500, q[1] - org[1], q[2] - org[2]];
      this.D.push(dot(r, U), dot(r, V)); for (let i = 0; i < 4; i++) this.D.push(e[i] ? Math.max(0, dot(sub(q, e[i][0]), e[i][1])) : FAR);
      this.D.push(finish, seed); this.n++;
    }
    for (let i = 2; i < k; i++) this.I.push(b, b + i - 1, b + i);
    return this;
  }
  quad(a, b, c, d, finish, o) { return this.poly([a, b, c, d], finish, o); }
  /** axis-aligned box. skip: string of faces to leave out, from "xXyYzZ" (lower case = low side) */
  box(x0, x1, y0, y1, z0, z1, finish, o = {}) {
    if (z0 > z1) [z0, z1] = [z1, z0]; if (x0 > x1) [x0, x1] = [x1, x0];
    const s = o.skip || '', t = o.top ?? finish, u = o.under ?? finish, seed = o.seed ?? 0, q = { seed, u: o.u };
    if (!s.includes('x')) this.poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], finish, q);
    if (!s.includes('X')) this.poly([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], finish, q);
    if (!s.includes('z')) this.poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], o.front && z0 > 0 ? o.front : finish, q);
    if (!s.includes('Z')) this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], o.front && z1 < 0 ? o.front : finish, q);
    if (!s.includes('Y')) this.poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], t, q);
    if (!s.includes('y')) this.poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], u, q);
    return this;
  }
  /** beam from a to b, w across, h along `up` (centred); */
  beam(a, b, w, h, finish, o = {}) {
    const d = unit(sub(b, a)); let up = o.up || [0, 1, 0]; if (Math.abs(dot(up, d)) > .97) up = [1, 0, 0];
    const r = unit(cross(d, up)), t = cross(r, d), c = (p, i, j) => add(add(p, r, i * w / 2), t, j * h / 2), A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.poly([A[i], A[j], B[j], B[i]], i === 2 && o.top != null ? o.top : finish, { u: d, seed: o.seed }); }
    if (!o.open) { this.poly([A[3], A[2], A[1], A[0]], finish, o); this.poly(B, finish, o); }
    return this;
  }
  /** polygon given thickness t behind its face */
  slab(p, t, finish, o = {}) {
    const n = normalOf(p), q = p.map(v => add(v, n, -t)); this.poly(p, finish, o);
    if (!o.noBack) this.poly([...q].reverse(), o.back ?? finish, o);
    for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; this.poly([q[i], q[j], p[j], p[i]], o.side ?? finish, { seed: o.seed }); }
    return this;
  }
  /** raised border round a polygon: w wide, standing `out` proud of the face */
  rim(p, w, out, finish, o = {}) {
    const n = normalOf(p), a = p.map(v => add(v, n, out)), b = inset(a, w), c = inset(p, w).map(v => add(v, n, -(o.deep ?? 0))), k = p.length;
    for (let i = 0; i < k; i++) { const j = (i + 1) % k, u = sub(p[j], p[i]); this.poly([a[i], a[j], b[j], b[i]], finish, { u, seed: o.seed }); this.poly([b[i], b[j], c[j], c[i]], finish, { u, seed: o.seed }); this.poly([p[i], p[j], a[j], a[i]], finish, { u, seed: o.seed }); }
    return c;
  }
  /** slats laid across a convex polygon */
  louvre(p, dir, pitch, depth, finish, o = {}) {
    const n = normalOf(p), d = unit(add(dir, n, -dot(dir, n))), m = cross(n, d), k = p.length; let lo = 1e9, hi = -1e9;
    for (const q of p) { const s = dot(sub(q, p[0]), m); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    const cut = s => { const r = []; for (let i = 0; i < k; i++) { const a = p[i], b = p[(i + 1) % k], sa = dot(sub(a, p[0]), m) - s, sb = dot(sub(b, p[0]), m) - s; if ((sa < 0) !== (sb < 0)) r.push(mix(a, b, sa / (sa - sb))); } return r; };
    const lean = o.lean ?? .5, th = o.th ?? .1;
    for (let s = lo + pitch * .5; s < hi; s += pitch) {
      const c = cut(s); if (c.length < 2) continue; let [a, b] = c; if (dot(sub(b, a), d) < 0) [a, b] = [b, a]; if (dot(sub(b, a), sub(b, a)) < .25) continue;
      const off = add([n[0] * depth, n[1] * depth, n[2] * depth], m, lean * depth), a2 = add(a, off), b2 = add(b, off), t = [m[0] * th, m[1] * th, m[2] * th];
      this.poly([a, b, b2, a2], finish, { u: d, seed: s }); this.poly([a2, b2, add(b2, t), add(a2, t)], finish, { u: d, seed: s }); if (o.thick !== false) this.poly([add(a2, t), add(b2, t), add(b, t), add(a, t)], finish, { u: d, seed: s });
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(this.D), 8);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.N, v => Math.round(v * 127)), 3, true));
    g.setAttribute('aU', new THREE.InterleavedBufferAttribute(ib, 2, 0)); g.setAttribute('aE', new THREE.InterleavedBufferAttribute(ib, 4, 2)); g.setAttribute('aM', new THREE.InterleavedBufferAttribute(ib, 2, 6));
    g.setIndex(this.I); g.computeBoundingSphere(); return g;
  }
}

/* ------------------------------------------------------------------ material */
// light handed on by the sunlit upper walls and the haze between them: the slot at
// the top of the canyon is a bright, warm source for everything within about 100 m
export const BOUNCE = /* glsl */`
float hgVis(vec3 p){ return mix(1.,.10+.90*exp(-max(500.-p.y,0.)/150.),lnInside(p)); }
// how much of the ambient light reaches into recesses and under ledges, |z| being depth from the canyon
float hgOcc(vec3 p, vec3 n){ float d=abs(p.z), park=smoothstep(410.,416.,p.y)*step(0.,p.z)*step(p.y,484.); return mix(1.,mix(1.-.42*smoothstep(380.,430.,p.y)*step(p.y,496.),mix(.36,.58,park),smoothstep(20.,40.,d))*(.30+.70*smoothstep(-.9,.1,n.y)),lnInside(p)*smoothstep(96.,80.,d)); }
// Light sent down by the mirror trusses on the roof edge (heliostats): the sun cannot reach
// these places by itself. One soft beam rakes the north side and the lawn, a second falls
// in patches on the forest. Slabs in the way are tested analytically, there is no shadow map for it.
vec3 hgHelio(vec3 p, vec3 n, float wrap){
  float X=p.x+uOriginX, day=1.-uNight; if(X<3288.||X>3712.||day<.01) return vec3(0.);
  vec3 L=normalize(vec3(-.42,.60,.68)), c=vec3(0.); float gob=smoothstep(.30,.62,lnNoise(vec2(X*.075-p.y*.05,p.z*.09+p.y*.06)+2.)*.7+lnNoise(vec2(X*.6,p.z*.6-p.y*.4))*.3);
  if(p.y>398.&&p.y<497.){ float m=smoothstep(3505.,3512.,X)*smoothstep(3634.,3612.,X);
    if(p.z<-20.){ float yc=p.y+(-23.-p.z)*L.y/L.z; float open=p.z>-23.6?1.:max(smoothstep(416.8,415.6,yc),smoothstep(420.,422.4,yc)*smoothstep(431.2,430.,yc)); m*=open*mix(.55+.45*gob,gob*.95,smoothstep(432.,440.,p.y))*smoothstep(-80.,-60.,p.z)*1.3; }
    else m*=smoothstep(3632.,3606.,X)*(.12+gob*.9)*smoothstep(3528.,3536.,X)+smoothstep(3536.,3528.,X)*.8;
    c+=m*(max(dot(n,L),0.)*(1.-wrap)+wrap*(.35+.65*max(dot(n,L),0.))); }
  if(p.y<120.){ vec3 D=normalize(vec3(-.30,.92,.22)); vec2 q=vec2(X-p.y*D.x/D.y,p.z-p.y*D.z/D.y); float pa=smoothstep(.36,.64,lnNoise(q*.045+1.7)); float edge=smoothstep(50.,36.,abs(p.z));
    c+=pa*edge*(max(dot(n,D),0.)*(1.-wrap)+wrap*(.3+.7*max(dot(n,D),0.)))*.66*smoothstep(-2.,18.,p.y); }
  return c*mix(1.,.58,step(398.,p.y))*uSunColor*mix(vec3(1.,.97,.92),vec3(1.,.93,.80),smoothstep(100.,300.,p.y))*day; }
vec3 hgBounce(vec3 p, vec3 n){ float up=smoothstep(330.,470.,p.y), in_=smoothstep(70.,20.,abs(p.z)); vec3 to=normalize(vec3(uSunDir.x*.8,.45,-sign(p.z)*.55*smoothstep(4.,20.,abs(p.z))));
  float w=.10+.90*pow(max(.5+.5*dot(n,to),0.),1.7); return (uSunColor*mix(vec3(.84,.92,.93),vec3(1.,.90,.74),smoothstep(90.,320.,p.y))*(.036+.040*smoothstep(130.,30.,p.y))+uSkyAmb*.03)*w*(.10+.34*up+.55*smoothstep(130.,40.,p.y)+.36*smoothstep(60.,140.,p.y)*(1.-up))*(.16+.84*in_)*lnInside(p)
    // the open side of the middle streets takes cool light from the canyon
    +uSkyAmb*vec3(.86,.98,1.10)*.040*smoothstep(85.,105.,p.y)*smoothstep(420.,330.,p.y)*smoothstep(48.,22.,abs(p.z))*max(.35+.4*n.y-.45*n.z*sign(p.z),0.)*lnInside(p); }
`;
const FPARS = /* glsl */`
varying vec2 vU; varying vec4 vE; varying vec2 vM; uniform sampler2D tConc, tGrass, tTimber, tMetal, tLeaf;
float hgRough, hgMetal, hgH, hgFw; vec3 hgE, hgT, hgB;
// antialiased line at multiples of p, w wide
float hgLine(float x, float p, float w){ float f=fwidth(x), d=abs(fract(x/p+.5)-.5)*p; float q=max(w,f); return (1.-smoothstep(q*.5-f*.35,q*.5+f*.65,d))*min(1.,w/f)*step(f,p*.7); }
// slatted sunlight thrown on a surface: position measured across the sun's direction
float hgDapple(vec3 p){ vec3 s=uSunDir, a=normalize(cross(s,vec3(0.,1.,.01))), b=cross(a,s); vec2 q=vec2(dot(p,a),dot(p,b));
  float row=floor(q.y/.62), h=lnHash(vec2(row,3.)); float c=lnNoise(vec2(q.x*.55+h*40.,row*.9)); float big=smoothstep(.42,.72,lnNoise(q*.09+7.3));
  float f=abs(fract(q.y/.62)-.5); return smoothstep(.5,.9,c)*smoothstep(.45,.1,f)*big*(.4+.6*h); }
// one lit room behind the glass, by tracing the view ray into a box
vec3 hgRoom(vec2 u, vec3 v, float seed, out float lit){
  vec2 size=vec2(5.2,3.45), c=floor(u/size), f=u-c*size; float h=lnHash(c+seed*7.1), k=lnHash(c.yx+seed*3.7+5.);
  float deep=4.+3.*k; vec3 r=vec3(v.xy,max(-v.z,.05)); r.x=abs(r.x)<1e-3?1e-3:r.x; r.y=abs(r.y)<1e-3?1e-3:r.y; vec3 t=vec3((r.x>0.?size.x-f.x:-f.x)/r.x,(r.y>0.?size.y-f.y:-f.y)/r.y,deep/r.z);
  float m=min(t.x,min(t.y,t.z)); vec3 p=vec3(f,0.)+r*m; vec3 wall=mix(vec3(.55,.42,.29),vec3(.62,.58,.52),step(.5,k)); vec3 col;
  if(m==t.z){ col=wall; vec2 s=vec2(p.x,p.y); if(k>.35){ float sh=step(.12,fract(s.y/.46)); float bk=lnHash(floor(vec2(s.x/.13,s.y/.46))+c); col=mix(vec3(.20,.13,.08),mix(vec3(.42,.22,.13),vec3(.65,.6,.5),bk),sh*step(.3,bk)*step(s.y,2.8)); } else { vec2 q=abs(s-vec2(size.x*.5,1.8))-vec2(1.,.6); col=mix(vec3(.25,.30,.28),wall,step(0.,max(q.x,q.y))); } }
  else if(m==t.y){ col=r.y>0.?vec3(.7,.62,.52)+vec3(4.,3.,2.)*step(abs(p.x-size.x*.5),.16)*step(1.2,p.z)*step(p.z,3.4):vec3(.30,.20,.13); }
  else col=wall*.85; col*=.35+.65*exp(-p.z*.16);
  float per=step(.72,k)*smoothstep(.27,.2,abs(p.x-size.x*(.25+.5*h)))*step(p.y,1.7)*step(1.,m); if(per>.5) col*=.18;
  lit=step(.60,h)*(.45+.75*k); return col; }
`;
const COLOR = /* glsl */`{
  int id=int(vM.x+.5); vec2 u=vU; float e=min(min(vE.x,vE.y),min(vE.z,vE.w)), sd=vM.y; hgFw=max(fwidth(u.x),fwidth(u.y));
  hgE=vec3(0.); hgMetal=0.; hgRough=.8; hgH=0.; vec3 c=vec3(.5);
  { vec3 px=dFdx(vWP),py=dFdy(vWP); vec2 ux=dFdx(u),uy=dFdy(u); float dt=ux.x*uy.y-ux.y*uy.x; float s=dt<0.?-1.:1.; hgT=(px*uy.y-py*ux.y)*s; hgB=(py*ux.x-px*uy.x)*s; hgT/=max(length(hgT),1e-12); hgB/=max(length(hgB),1e-12); }
  float day=1.-uNight, near=smoothstep(.12,.02,hgFw), mid=smoothstep(.7,.12,hgFw), vis=hgVis(vWP);
  vec3 sunlit=uSunColor*.30+uSkyAmb;                       // what leaks through a screen that has the sun behind it
  float g1=lnNoise(u*.21+sd), g2=lnNoise(u*vec2(.9,2.3)+sd*3.);
  if(id==0||id==13||id==9){                                       // board-marked concrete
    float bw=.22, row=floor(u.y/bw), len=3.4; float bx=u.x+lnHash(vec2(row,sd))*len; float board=lnHash(vec2(row,floor(bx/len)+sd));
    vec3 tx=texture2D(tConc,u*.22+sd).rgb; float tl=dot(tx,vec3(.33));
    c=(id!=13?vec3(.405,.357,.300):vec3(.26,.213,.165))*(.50+.80*tl)*(1.+(board-.5)*(id==0?.13:.08)*mid);
    c*=.80+.4*g1; c=mix(c,c*vec3(.60,.58,.55),smoothstep(.52,.85,lnNoise(vec2(u.x*.8+sd,u.y*.07))*.7+lnNoise(vec2(u.x*2.9+sd,u.y*.11))*.3)*.75);
    float jn=max(hgLine(u.y,bw,.012),hgLine(bx,len,.012)*.8); c*=1.-jn*.16*mid;
    vec2 th=(fract(u/vec2(2.7,1.32))-.5)*vec2(2.7,1.32); float hole=smoothstep(.034,.022,length(th)); c*=1.-hole*.6*near;
    hgH=((board-.5)*.012+tl*.018-jn*.01-hole*.02)*mid; hgRough=.78; c*=1.+.28*smoothstep(.07,.0,e)*near+.12*smoothstep(.25,.0,e)*mid;
    float damp=smoothstep(190.,20.,vWP.y); c*=mix(vec3(1.),mix(vec3(.60,.62,.55),vec3(.36,.42,.30),smoothstep(.45,.75,g1*.6+lnNoise(vec2(u.x*.5+sd,u.y*.05))*.4)),damp); } // darker, mossy concrete down in the wet air
  else if(id==1||id==2||id==15){                           // weathered bronze, pale metal, dark steel sheet
    vec2 ps=vec2(6.4,2.9); vec2 q=u+vec2(sd*1.7,sd*.9); q.x+=step(1.,mod(floor(q.y/ps.y),2.))*2.1; vec2 cell=floor(q/ps); float ph=id==15?.5:lnHash(cell+sd);
    float brush=texture2D(tMetal,vec2(u.x*.06,u.y*.5)).r; float jn=max(hgLine(q.x,ps.x,.035),hgLine(q.y,ps.y,.035));
    vec3 a=id==1?mix(vec3(.62,.43,.265),vec3(.44,.285,.17),g1):id==2?mix(vec3(.54,.525,.505),vec3(.42,.41,.39),g1):mix(vec3(.17,.165,.16),vec3(.11,.105,.10),g1);
    c=a*(1.+(ph-.5)*(id==15?.10:.24)*mid)*(.88+.24*g2*mid); c=mix(c,c*vec3(.62,.60,.60),smoothstep(.5,.9,lnNoise(vec2(u.x*1.3+sd,u.y*.10)))*.5);
    c*=1.-jn*.75; hgH=-jn*.02+(brush-.5)*.003*near+(ph-.5)*.0; hgRough=(id==15?.40:id==2?.68:.46)+.16*g2+(ph-.5)*.05; hgMetal=id==2?.34:id==1?.52:.66;
    c*=1.+.55*smoothstep(.05,.0,e)*near; }
  else if(id==3){                                          // perforated screen, bright behind
    float open=0.; for(int k=0;k<2;k++){ float rh=k==0?.34:.21; float row=floor(u.y/rh), h=lnHash(vec2(row,sd+float(k)*7.)); float n=lnNoise(vec2(u.x*(k==0?.75:1.6)+h*31.,row*.53+sd)); float cl=lnNoise(vec2(u.x*.16+sd+float(k)*9.,u.y*.21))*.7+lnNoise(vec2(u.x*.5+u.y*.35,u.y*.6+sd))*.3;
      float o=smoothstep(.70,.84,n*.52+cl*.62); float f=abs(fract(u.y/rh)-.5); o*=mix(.34,smoothstep(.34,.20,f),smoothstep(.30,.08,hgFw)); open=max(open,o*(k==0?1.:.7)*(.35+.9*h)); }
    c=vec3(.42,.30,.20)*(.75+.5*g1)*(.86+.28*lnHash(floor(u/vec2(4.2,2.1))+sd)); float jn=max(hgLine(u.x,4.2,.05),hgLine(u.y,2.1,.04)); c*=1.-jn*.55; hgMetal=.55; hgRough=.42;
    float glow=smoothstep(.25,.8,lnNoise(vec2(u.x*.12+sd,u.y*.10)));
    hgE=(sunlit*vis*(open*2.2+glow*.10)*vec3(1.,.88,.70)*day+open*vec3(2.4,1.5,.8)*lnArt(vWP)*.5)*smoothstep(0.,.5,e); c*=1.-min(open,1.); hgH=-min(open,1.)*.03; }
  else if(id==4){ vec3 t=texture2D(tTimber,u.yx*vec2(.35,.35)).rgb; float jn=hgLine(u.x,.24,.014); c=t*vec3(.92,.72,.52)*(.7+.6*lnHash(vec2(floor(u.x/.24),sd)))*(1.-jn*.7*mid); hgRough=.55; hgH=-jn*.01; if(sd>2.5) hgE=c*vec3(1.,.86,.52)*1.25*hgVis(vWP); }
  else if(id==5){ vec3 v=normalize(vWP-cameraPosition); float lit; vec3 n=inverseTransformDirection(normalize(vNormal),viewMatrix); if(dot(n,v)>0.) n=-n;
    vec3 rm=hgRoom(u,vec3(dot(v,hgT),dot(v,hgB),dot(v,n)),sd,lit); float mull=max(hgLine(u.x,1.3,.06),hgLine(u.y,3.45,.22)); float art=max(lnArt(vWP)*mix(1.,.42,day),.22*day);
    hgE=rm*(lit*art*1.15+.05)*(1.-mull); hgE=mix(vec3(dot(hgE,vec3(.33)))*.7,hgE,.9); c=mix(vec3(.018,.02,.02),vec3(.10,.085,.07),mull); hgRough=mix(.07,.5,mull); hgMetal=.0; hgH=mull*.03; }
  else if(id==6){ vec2 ps=vec2(1.8,.6); vec2 q=u; q.x+=.6*mod(floor(q.y/ps.y),3.); float jn=max(hgLine(q.x,ps.x,.018),hgLine(q.y,ps.y,.018)); float ph=lnHash(floor(q/ps)+sd);
    c=vec3(.52,.485,.43)*(.80+.3*ph*mid)*(.85+.3*texture2D(tConc,u*.3).r)*(1.-jn*.45*mid)*(.86+.28*g1); hgRough=.72; hgH=-jn*.008; }
  else if(id==7){ vec3 t=texture2D(tGrass,vWP.xz*.25).rgb, t2=texture2D(tGrass,vWP.xz*.0371+.3).rgb; float p=lnNoise(vWP.xz*.11+4.); float mow=smoothstep(-.3,.3,sin(vWP.x*2.24+sin(vWP.z*.1)*2.)), wear=smoothstep(.62,.86,lnNoise(vWP.xz*.23+11.)); c=t*mix(vec3(1.),t2*3.,.5)*mix(vec3(.62,.72,.42),vec3(.98,.98,.52),smoothstep(.25,.8,p))*.95; c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.66)*.88*(.94+.12*mow); c=mix(c,vec3(.16,.125,.075)*(.6+t.g*2.),wear*.38); hgRough=.95; hgH=t.g*.06; }
  else if(id==8){ c=vec3(.05,.045,.04); hgRough=.5; }
  else if(id==10){ float jn=max(hgLine(u.x,3.,.12),hgLine(u.y,3.4,.12)); c=vec3(.3); hgE=(uSkyAmb*.55+uSunColor*.034)*day*(1.-jn*.7)*mix(.75,1.2,g1)*mix(.26,1.,smoothstep(150.,430.,vWP.y))+vec3(.02,.03,.05)*uNight; }
  else if(id==11){ c=vec3(.8,.7,.55); hgE=vec3(1.,.72,.42)*(.25+lnArt(vWP)*7.); }
  else if(id==12){ float p=abs(fract(u.x/1.1+.5*step(1.,mod(u.y/2.6,2.)))-.5)*2.; c=vec3(.66,.63,.59)*(.7+.35*p); hgH=0.; hgRough=.7; hgE=c*vec3(1.,.84,.66)*(.10+.42*hgVis(vWP)); }
  else if(id==14){ c=vec3(.02,.03,.03); hgRough=.05; hgMetal=0.; float jn=max(hgLine(u.x,3.2,.08),hgLine(u.y,3.5,.08)); c=mix(c,vec3(.18,.15,.12),jn); hgRough=mix(.05,.5,jn); hgE=(uSkyAmb*.18+uSunColor*.01)*vis*(1.-jn)*vec3(.8,1.,.95); }
  else if(id==16){ float n=lnFbm(u*.6+sd), s=lnFbm(vec2(u.x*.5,u.y*2.)+sd); c=mix(vec3(.16,.14,.115),vec3(.34,.30,.25),n)*(.7+.6*s); hgH=(n*.4+s*.2); hgRough=.55; if(sd>50.){ c*=.34; hgRough=.16; } }
  else if(id==17){ vec3 l=texture2D(tLeaf,u*.43).rgb, l2=texture2D(tLeaf,u*.21+.4).rgb; float ms=smoothstep(.45,.70,lnNoise(u*.17+3.)*.7+lnNoise(u*.9)*.3); // leaf litter with moss in drifts
    c=mix(mix(vec3(.060,.043,.030),vec3(.21,.135,.075),l.b)*(.35+1.3*l.r),mix(vec3(.040,.055,.028),vec3(.115,.140,.062),l2.r)*(.6+.7*l.g),ms)*(.7+.5*g2); hgRough=.95; hgH=l.r*.05; }
  else if(id==19){ float br=lnNoise(vec2(u.x*.35+sd,u.y*3.)); c=vec3(.66,.50,.33)*(.8+.3*br); hgMetal=.5; hgRough=.34; vec3 vv=normalize(cameraPosition-vWP), n=inverseTransformDirection(normalize(vNormal),viewMatrix); float k=pow(max(dot(n,normalize(vv+uSunDir)),0.),3.); hgE=c*uSunColor*(.034+.15*k)*(.6+.8*br)*vis*day; }
  else if(id==18){ c=vec3(.42,.30,.23); }
  if(id==9){                                               // climbing leaves over the concrete, in vertical drifts
    float s0=floor(sd), m=lnNoise(vec2(u.x*.13+s0*1.7,u.y*.032+s0))*.62+lnNoise(vec2(u.x*.41+s0,u.y*.13+7.))*.38-(.50+(.5-fract(sd))*.62), hue=lnNoise(vec2(u.x*.055+s0*3.1,u.y*.045+40.));
    vec3 l=texture2D(tLeaf,u/1.55).rgb, l2=texture2D(tLeaf,u/5.3+.37).rgb; float lump=lnNoise(u*.9+s0)*.6+lnNoise(u*2.3)*.4; float k=smoothstep(-.012,.012,m+(l.g-.5)*.10*(1.-smoothstep(.02,.2,hgFw))+(lump-.5)*.07);
    c*=1.-.45*smoothstep(-.10,0.,m)*(1.-k);                  // stained and shaded concrete round the growth
    vec3 a=mix(vec3(.056,.070,.050),vec3(.160,.176,.112),lump*.75+l.b*.25); a=mix(a,mix(vec3(.15,.034,.032),vec3(.33,.085,.055),l.b),smoothstep(.79,.86,hue)*step(.42,l.b)); a=mix(a,mix(vec3(.20,.17,.06),vec3(.50,.24,.04),l.b),smoothstep(.14,.09,hue)*step(.42,l.b));
    c=mix(c,a*pow(l.r,1.5)*1.75*mix(.6,1.25,l2.g)*(.32+1.15*lump),k); hgRough=mix(hgRough,.72,k); hgH=mix(hgH,l.r*.05+lump*.38,k); }
  if(id<=4||id==12||id==13||id==15){ vec3 n=inverseTransformDirection(normalize(vNormal),viewMatrix); float k=sd-floor(sd); if(k>.5&&uNight<.9) hgE+=c*uSunColor*.11*hgDapple(vWP)*vis*mid; }
  if(id!=5&&id!=10&&id!=11) hgE+=c*hgBounce(vWP,inverseTransformDirection(normalize(vNormal),viewMatrix));
  diffuseColor.rgb=c; }`;

const N = { F: BOUNCE + FPARS };
export const solidMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 'hg-solid', {
  uniforms: { tConc: { value: null }, tGrass: { value: null }, tTimber: { value: null }, tMetal: { value: null }, tLeaf: { value: null } },
  vPars: 'attribute vec2 aU; attribute vec4 aE; attribute vec2 aM; varying vec2 vU; varying vec4 vE; varying vec2 vM;', vertex: 'vU=aU; vE=aE; vM=aM;',
  fPars: N.F, color: COLOR, rough: 'roughnessFactor=clamp(hgRough,.04,1.); metalnessFactor=hgMetal;',
  normal: `{ vec3 vp=-vViewPosition; vec3 sx=dFdx(vp), sy=dFdy(vp); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec2 dh=vec2(dFdx(hgH),dFdy(hgH)); vec3 g=sign(dt)*(dh.x*r1+dh.y*r2); vec3 nn=abs(dt)*normal-clamp(g,-abs(dt)*.9,abs(dt)*.9); float nl=length(nn); if(nl>1e-12) normal=nn/nl; }`,
  emissive: 'totalEmissiveRadiance=hgE;',
  final: `if(vM.x!=10.&&vM.x!=11.){ vec3 n=inverseTransformDirection(normal,viewMatrix); float oc=hgOcc(vWP,n); gl_FragColor.rgb-=(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*(1.-oc);
    gl_FragColor.rgb+=diffuseColor.rgb*(directLight.color*max(dot(n,uSunDir),0.)*.16*lnInside(vWP)+hgHelio(vWP,n,0.)*RECIPROCAL_PI*1.2); }`,
});
export function loadTextures() {
  const o = solidMat; const u = { tConc: tex('textures/concrete_light_albedo.webp', { srgb: true }), tGrass: tex('textures/grass_albedo.webp', { srgb: true }), tTimber: tex('textures/timber_deck_albedo.webp', { srgb: true }), tMetal: tex('textures/metal_brushed_albedo.webp', {}), tLeaf: leafTile() };
  const before = o.onBeforeCompile; o.onBeforeCompile = sh => { before(sh); for (const k in u) sh.uniforms[k] = { value: u[k] }; };
}
