// Geometry writer and the one solid material of the garden district.
// Everything hard (ribbed concrete, timber, glazed tile, rooms, paving, lawn, clipped
// hedges) shares one material: a finish number travels with each vertex.
// aU = position on the face in metres, aE = distance to up to four edges, aM = [finish, seed],
// aL = baked light: x openness under the basins overhead, y share of the roof mirrors' beams, z lamp glow.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { leafTile } from './hero-garden-atlas.js';

export const F = { CONCRETE: 0, BRONZE: 1, PALE: 2, SLAT: 3, TIMBER: 4, ROOM: 5, PAVE: 6, LAWN: 7, DARK: 8, IVY: 9, GLAZE: 10, LAMP: 11, HEDGE: 12, SOFFIT: 13, GILL: 14, STEEL: 15, ROCK: 16, SOIL: 17, STEM: 18 };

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
  constructor(ox = 0) { this.ox = ox; this.P = []; this.N = []; this.D = []; this.I = []; this.G = []; this.glow = 0; this.n = 0; }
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
      this.D.push(finish, seed); this.G.push(this.glow); this.n++;
    }
    for (let i = 2; i < k; i++) this.I.push(b, b + i - 1, b + i);
    return this;
  }
  /**
   * Smooth surface through a grid of points. at(i, j) -> [x, y, z, u, v, glow]; i runs over `cols`
   * steps, j over `rows`. The front is on the side of dP/di x dP/dj. o.closed joins the first and last column.
   */
  grid(cols, rows, at, finish, o = {}) {
    const b = this.n, C = cols + 1, q = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) q.push(at(i, j)); const g = (i, j) => q[j * C + i];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const p = g(i, j), l = i ? g(i - 1, j) : o.closed ? g(cols - 1, j) : p, r = i < cols ? g(i + 1, j) : o.closed ? g(1, j) : p; let n = cross(sub(r, l), sub(j < rows ? g(i, j + 1) : p, j ? g(i, j - 1) : p)); if (dot(n, n) < 1e-9) n = [0, o.flip ? -1 : 1, 0]; n = unit(n); if (o.flip) n = [-n[0], -n[1], -n[2]];
      this.P.push(p[0] - this.ox, p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.D.push(p[3], p[4], FAR, FAR, FAR, FAR, finish, p[6] ?? o.seed ?? 0); this.G.push(p[5] ?? this.glow); this.n++;
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = b + j * C + i, c = a + C; if (o.flip) this.I.push(a, c, c + 1, a, c + 1, a + 1); else this.I.push(a, a + 1, c + 1, a, c + 1, c); }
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
  /** takes over everything another writer holds */
  append(o) { const b = this.n, put = (a, c) => { for (let i = 0; i < c.length; i++) a.push(c[i]); }; put(this.P, o.P); put(this.N, o.N); put(this.D, o.D); put(this.G, o.G); for (let i = 0; i < o.I.length; i++) this.I.push(o.I[i] + b); this.n += o.n; }
  /** shade(x, y, z) -> [openness, beam]; called once per vertex */
  geometry(shade) {
    const L = new Uint8Array(this.n * 4); for (let i = 0; i < this.n; i++) { const [a, h] = shade ? shade(this.P[i * 3] + this.ox + this.N[i * 3] * .1, this.P[i * 3 + 1] + this.N[i * 3 + 1] * .1, this.P[i * 3 + 2] + this.N[i * 3 + 2] * .1) : [1, 1]; L[i * 4] = a * 255; L[i * 4 + 1] = h * 255; L[i * 4 + 2] = Math.min(1, this.G[i]) * 255; }
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(this.D), 8);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.N, v => Math.round(v * 127)), 3, true));
    g.setAttribute('aU', new THREE.InterleavedBufferAttribute(ib, 2, 0)); g.setAttribute('aE', new THREE.InterleavedBufferAttribute(ib, 4, 2)); g.setAttribute('aM', new THREE.InterleavedBufferAttribute(ib, 2, 6));
    g.setAttribute('aL', new THREE.BufferAttribute(L, 4, true)); g.setIndex(this.I); g.computeBoundingSphere(); return g;
  }
}

/* ------------------------------------------------------------------ material */
// light handed on by the sunlit upper walls and the haze between them: the slot at
// the top of the canyon is a bright, warm source for everything within about 100 m
export const BOUNCE = /* glsl */`
// The basins break the long view into rooms, so the air of the district is clearer and cooler between 60 and 400 m
// than the general canyon haze; towards both ends of the district it returns to the common value.
vec3 hgAirIn(vec3 c, vec3 p, float d){ float X=abs(p.x+uOriginX-3500.), k=uInside*(1.-smoothstep(150.,215.,X))*smoothstep(25.,110.,d); float s=1.-.50*k; vec3 h=lnHaze(c,cameraPosition+(p-cameraPosition)*s,d*s); float L=dot(h,vec3(.3,.6,.1)); return h*mix(vec3(1.),vec3(.86,.92,.98),k*smoothstep(.12,.7,L)*(1.-uNight)); }
#define lnHaze(c,p,d) hgAirIn(c,p,d)
float hgVis(vec3 p){ return mix(1.,.10+.90*exp(-max(500.-p.y,0.)/150.),lnInside(p)); }
// how much of the ambient light reaches into recesses and under ledges, |z| being depth from the canyon
float hgOcc(vec3 p, vec3 n){ float d=abs(p.z); return mix(1.,mix(1.-.30*smoothstep(380.,430.,p.y)*step(p.y,496.),.40,smoothstep(21.,42.,d))*(.30+.70*smoothstep(-.9,.1,n.y)),lnInside(p)*smoothstep(96.,80.,d)); }
// Light sent down by the mirror wheels on top of the stems (heliostats): the sun cannot reach these
// places by itself. The beams fall in patches; the shade of the basins above is baked per vertex.
vec3 hgHelio(vec3 p, vec3 n, float wrap){
  float day=1.-uNight, edge=smoothstep(47.,31.,abs(p.z)); if(day*edge*step(p.y,498.)<.01) return vec3(0.); float X=p.x+uOriginX;
  vec3 L=normalize(vec3(-.30,.90,.22)); vec2 q=vec2(X-p.y*L.x/L.y,p.z-p.y*L.z/L.y); float pa=smoothstep(.43,.58,lnNoise(q*.052+3.7)*.68+lnNoise(q*.19)*.32);
  pa*=mix(.35,1.,smoothstep(.30,.55,lnNoise(q*1.1+9.)*.6+lnNoise(q*2.7)*.4));             // broken up by leaves on the way down
  float d=max(dot(n,L),0.); return uSunColor*vec3(1.,.93,.80)*pa*edge*day*(d*(1.-wrap)+wrap*(.3+.7*d))*mix(.50,.72,smoothstep(80.,330.,p.y)); }
vec3 hgBounce(vec3 p, vec3 n){ float up=smoothstep(330.,470.,p.y), in_=smoothstep(70.,20.,abs(p.z)); vec3 to=normalize(vec3(uSunDir.x*.8,.45,-sign(p.z)*.55*smoothstep(4.,20.,abs(p.z))));
  float w=.10+.90*pow(max(.5+.5*dot(n,to),0.),1.7); return (uSunColor*mix(vec3(.84,.92,.93),vec3(1.,.90,.74),smoothstep(90.,320.,p.y))*(.036+.040*smoothstep(130.,30.,p.y))+uSkyAmb*.03)*w*(.10+.34*up+.55*smoothstep(130.,40.,p.y)+.36*smoothstep(60.,140.,p.y)*(1.-up))*(.16+.84*in_)*lnInside(p)
    // the open side of the middle streets takes cool light from the canyon
    +uSkyAmb*vec3(.86,.98,1.10)*.040*smoothstep(85.,105.,p.y)*smoothstep(420.,330.,p.y)*smoothstep(48.,22.,abs(p.z))*max(.35+.4*n.y-.45*n.z*sign(p.z),0.)*lnInside(p); }
`;
const FPARS = /* glsl */`
varying vec2 vU; varying vec4 vE; varying vec2 vM; varying vec3 vL; uniform sampler2D tConc, tGrass, tTimber, tMetal, tLeaf;
float hgRough, hgMetal, hgH, hgFw; vec3 hgE, hgT, hgB;
// antialiased line at multiples of p, w wide
float hgLine(float x, float p, float w){ float f=fwidth(x), d=abs(fract(x/p+.5)-.5)*p; float q=max(w,f); return (1.-smoothstep(q*.5-f*.35,q*.5+f*.65,d))*min(1.,w/f)*step(f,p*.7); }
// one lit room behind the glass, by tracing the view ray into a box
vec3 hgRoom(vec2 u, vec2 size, vec3 v, float seed, out float lit){
  vec2 c=floor(u/size), f=u-c*size; float h=lnHash(c+seed*7.1), k=lnHash(c.yx+seed*3.7+5.);
  float h3=lnHash(c+seed*1.9+31.), h4=lnHash(c.yx*1.7+seed+11.), deep=2.6+6.5*h3; vec3 r=vec3(v.xy,max(-v.z,.05)); r.x=abs(r.x)<1e-3?1e-3:r.x; r.y=abs(r.y)<1e-3?1e-3:r.y; vec3 t=vec3((r.x>0.?size.x-f.x:-f.x)/r.x,(r.y>0.?size.y-f.y:-f.y)/r.y,deep/r.z);
  float m=min(t.x,min(t.y,t.z)); vec3 p=vec3(f,0.)+r*m; vec3 wall=h4<.28?vec3(.46,.33,.21):h4<.55?vec3(.50,.47,.42):h4<.78?vec3(.30,.33,.30):vec3(.42,.25,.17); vec3 col;
  if(m==t.z){ col=wall; vec2 s=vec2(p.x,p.y); if(k>.35){ float sh=step(.12,fract(s.y/.46)); float bk=lnHash(floor(vec2(s.x/.13,s.y/.46))+c); col=mix(vec3(.24,.16,.10),mix(vec3(.27,.17,.11),vec3(.44,.36,.27),bk),sh*step(.2,bk)*step(s.y,2.8)); } else { vec2 q=abs(s-vec2(size.x*.5,1.8))-vec2(1.,.6); col=mix(vec3(.25,.30,.28),wall,step(0.,max(q.x,q.y))); } }
  else if(m==t.y){ col=r.y>0.?vec3(.7,.62,.52)+vec3(4.,3.,2.)*step(abs(p.x-size.x*.5),.16)*step(1.2,p.z)*step(p.z,3.4):vec3(.30,.20,.13); }
  else { float bk=lnHash(floor(vec2(p.z/.16,p.y/.42))+c); col=h3>.5?mix(vec3(.13,.085,.055),mix(vec3(.24,.13,.08),vec3(.40,.35,.27),bk),step(.14,fract(p.y/.42))*step(.3,bk)*step(p.y,2.6)):wall*.8; }
  // light falls from a lamp at half depth, so ceilings, corners and floors differ
  vec3 lp=p-vec3(size.x*(.3+.4*k),size.y-.5,deep*.45); col*=.10+1.35/(1.+dot(lp,lp)*.42);
  float per=step(.72,k)*smoothstep(.27,.2,abs(p.x-size.x*(.25+.5*h)))*step(p.y,1.7)*step(1.,m); if(per>.5) col*=.18;
  // a share of the rooms is dark, the others differ in level and warmth; blinds hang at any height, some curtains are half drawn
  float on=step(.50,h); lit=on*mix(.22,1.25,h4*h4); col*=mix(vec3(1.10,.88,.62),vec3(.90,.97,1.04),step(.80,h3));
  float drop=lnHash(c+seed*2.3+71.); drop=drop>.46?(drop-.46)*1.55*size.y:0.; float cw=lnHash(c.yx+seed+90.); cw=cw>.62?(cw-.5)*size.x*.9:0.; float cu=step(abs(f.x-(h<.75?0.:size.x)),cw);
  if(cu>.5) col=mix(vec3(.23,.18,.13),vec3(.27,.26,.23),h3)*(.62+.38*sin(f.x*26.)*sin(f.x*9.+h*9.));
  if(size.y-f.y<drop) col=mix(vec3(.25,.20,.14),vec3(.25,.25,.24),k)*(.72+.28*smoothstep(.2,.5,abs(fract(f.y/.13)-.5)*2.));
  return col; }
`;
const COLOR = /* glsl */`{
  int id=int(vM.x+.5); vec2 u=vU; float e=min(min(vE.x,vE.y),min(vE.z,vE.w)), sd=floor(vM.y*64.+.5)/64.; hgFw=max(max(fwidth(u.x),fwidth(u.y)),1e-4);
  hgE=vec3(0.); hgMetal=0.; hgRough=.8; hgH=0.; vec3 c=vec3(.5);
  { vec3 px=dFdx(vWP),py=dFdy(vWP); vec2 ux=dFdx(u),uy=dFdy(u); float dt=ux.x*uy.y-ux.y*uy.x; float s=dt<0.?-1.:1.; hgT=(px*uy.y-py*ux.y)*s; hgB=(py*ux.x-px*uy.x)*s; hgT/=max(length(hgT),1e-12); hgB/=max(length(hgB),1e-12); }
  float day=1.-uNight, fine=smoothstep(.006,.002,hgFw), near=smoothstep(.12,.02,hgFw), mid=smoothstep(.7,.12,hgFw), vis=hgVis(vWP);
  vec3 sunlit=uSunColor*.30+uSkyAmb;                       // what leaks through a screen that has the sun behind it
  float g1=lnNoise(u*.21+sd), g2=lnNoise(u*vec2(.9,2.3)+sd*3.);
  if(id==0||id==13||id==9||id==18){                                       // board-marked concrete
    float bw=.22, row=floor(u.y/bw), len=3.4; float bx=u.x+lnHash(vec2(row,sd))*len; float board=lnHash(vec2(row,floor(bx/len)+sd));
    vec3 tx=texture2D(tConc,u*.22+sd).rgb; float tl=dot(tx,vec3(.33));
    c=(id!=13?vec3(.405,.357,.300):vec3(.26,.213,.165))*(.50+.80*tl)*(1.+(board-.5)*(id==0?.13:.08)*mid);
    c*=.80+.4*g1; c=mix(c,c*vec3(.60,.58,.55),smoothstep(.52,.85,lnNoise(vec2(u.x*.8+sd,u.y*.07))*.7+lnNoise(vec2(u.x*2.9+sd,u.y*.11))*.3)*.75);
    float jn=max(hgLine(u.y,bw,.012),hgLine(bx,len,.012)*.8); c*=1.-jn*.16*mid;
    vec2 th=(fract(u/vec2(2.7,1.32))-.5)*vec2(2.7,1.32); float hole=smoothstep(.034,.022,length(th)); c*=1.-hole*.6*near;
    hgH=((board-.5)*.012+tl*.014*smoothstep(.014,.004,hgFw)-(jn*.01+hole*.02)*fine)*mid; hgRough=.78;
    if(id==18){                                           // stems: cast in lifts of 3.6 m, each its own tone, with a shadowed joint and streaks of lime and damp below it
      float ly=u.y/3.6, lf=fract(ly), lh=lnHash(vec2(floor(ly),sd+2.)); c=mix(c,vec3(.36,.33,.29)*(.55+.9*tl),.55)*(.94+.34*lh); float gr=smoothstep(.024,.007,.5-abs(lf-.5)); c*=1.-.62*gr*mid; hgH-=.05*gr*mid; hgH*=.5;
      float run=lnNoise(vec2(u.x*2.3+sd,u.y*.05))*.6+lnNoise(vec2(u.x*6.1,floor(ly)*3.))*.4; c=mix(c,vec3(.42,.40,.35)*(.7+.4*tl),smoothstep(.62,.80,run)*smoothstep(.0,.9,lf)*.55); c=mix(c,c*vec3(.46,.47,.42),smoothstep(.50,.28,run)*(.25+.35*lf)); }
    c*=1.+.28*smoothstep(.07,.0,e)*near+.12*smoothstep(.25,.0,e)*mid;
    float damp=smoothstep(190.,20.,vWP.y); c*=mix(vec3(1.),mix(vec3(.68,.67,.62),vec3(.42,.45,.36),smoothstep(.45,.75,g1*.6+lnNoise(vec2(u.x*.5+sd,u.y*.05))*.4)),damp); } // darker, mossy concrete down in the wet air
  else if(id==1||id==2||id==15){                           // weathered bronze, pale metal, dark steel sheet
    vec2 ps=vec2(6.4,2.9); vec2 q=u+vec2(sd*1.7,sd*.9); q.x+=step(1.,mod(floor(q.y/ps.y),2.))*2.1; vec2 cell=floor(q/ps); float ph=id==15?.5:lnHash(cell+sd);
    float brush=texture2D(tMetal,vec2(u.x*.06,u.y*.5)).r; float jn=max(hgLine(q.x,ps.x,.035),hgLine(q.y,ps.y,.035));
    vec3 a=id==1?mix(vec3(.62,.43,.265),vec3(.44,.285,.17),g1):id==2?mix(vec3(.54,.525,.505),vec3(.42,.41,.39),g1):mix(vec3(.17,.165,.16),vec3(.11,.105,.10),g1);
    c=a*(1.+(ph-.5)*(id==15?.10:.24)*mid)*(.88+.24*g2*mid); c=mix(c,c*vec3(.62,.60,.60),smoothstep(.5,.9,lnNoise(vec2(u.x*1.3+sd,u.y*.10)))*.5);
    c*=1.-jn*.75; hgH=-jn*.02*fine+(brush-.5)*.003*near+(ph-.5)*.0; hgRough=(id==15?.40:id==2?.68:.46)+.16*g2+(ph-.5)*.05; hgMetal=id==2?.34:id==1?.52:.66;
    c*=1.+.55*smoothstep(.05,.0,e)*near; }
  else if(id==3){                                          // upright timber slats, a warm room between them
    float p=.42, f=abs(fract(u.x/p)-.5)*2., slat=smoothstep(.42,.42+max(fwidth(u.x)/p*2.,.04),f); slat=mix(slat,.56,smoothstep(.12,.3,hgFw)); float h=lnHash(vec2(floor(u.x/p),sd));
    vec3 t=texture2D(tTimber,u.yx*.35).rgb*vec3(.80,.62,.46)*(.7+.5*h); float room=step(.35,lnHash(vec2(floor(u.x/6.3),sd+3.))), art=max(lnArt(vWP)*mix(1.,.45,day),.24*day); c=t*slat; hgE=(1.-slat)*vec3(.62,.40,.20)*art*(.12+.75*room)*(.6+.5*g1); hgH=slat*.04*mid; hgRough=.6; }
  else if(id==4){ vec3 t=texture2D(tTimber,u.yx*vec2(.35,.35)).rgb; t=mix(vec3(dot(t,vec3(.33))),t,.55); float jn=hgLine(u.x,.24,.014); c=t*vec3(1.,.84,.65)*(.7+.6*lnHash(vec2(floor(u.x/.24),sd)))*(1.-jn*.7*mid); hgRough=.55; hgH=-jn*.01*fine; }
  else if(id==5){ vec3 v=normalize(vWP-cameraPosition); float lit, st=step(mod(vWP.y+.5,100.),15.); vec2 rs=mix(vec2(5.2,3.45),vec2(7.8,4.9),st), ru=st>.5?vec2(u.x,mod(vWP.y,100.)):u; vec3 n=inverseTransformDirection(normalize(vNormal),viewMatrix); if(dot(n,v)>0.) n=-n;
    vec3 rm=hgRoom(ru,rs,vec3(dot(v,hgT),dot(v,hgB),dot(v,n)),sd,lit); float mull=max(hgLine(ru.x,1.3*(1.+st*.5),.06),hgLine(ru.y,rs.y,.24)); float art=max(lnArt(vWP)*mix(.36,.42,day),.22*day);
    hgE=rm*(max(lit,st*.42)*art*3.0+.05)*(1.-mull); c=mix(vec3(.018,.02,.02),vec3(.10,.085,.07),mull); hgRough=mix(.07,.5,mull); hgMetal=.0; hgH=mull*.03; }
  else if(id==6){                                          // sawn stone. Streets (seed 90): long slabs, a strip of dark setts under the trees, dark bands with a bronze line every 14 m
    float az=abs(u.y), road=step(89.5,sd), bx=abs(fract(u.x/14.+.5)-.5)*14.; float band=road*(1.-smoothstep(.45,.45+hgFw,bx)), sett=road*max(smoothstep(32.55-hgFw,32.55,az)*(1.-smoothstep(35.85,35.85+hgFw,az)),1.-smoothstep(27.3,27.3+hgFw,az));
    float dk=max(band,sett); vec2 ps=dk>.5?vec2(.45,.30):vec2(1.8,.6), q=u; q.x+=dk>.5?.225*mod(floor(q.y/ps.y),2.):.6*mod(floor(q.y/ps.y),3.);
    vec2 id2=floor(q/ps), fq=min(fract(q/ps),1.-fract(q/ps))*ps; float ph=lnHash(id2+sd), pk=lnHash(id2.yx*1.3+sd+17.), ed=min(fq.x,fq.y), jn=max(hgLine(q.x,ps.x,.022),hgLine(q.y,ps.y,.022)), tx=texture2D(tConc,u*.3+ph).r, tx2=texture2D(tConc,u*.043).r;
    vec3 a=mix(vec3(.130,.119,.104),vec3(.110,.109,.105),step(.70,pk)); a=mix(a,vec3(.146,.124,.099),step(.90,pk)*(1.-dk)); a=mix(a,vec3(.060,.057,.053),dk);
    float worn=smoothstep(.40,.70,lnNoise(vec2(u.x*.09,u.y*.45)+5.)*.6+lnNoise(u*.7)*.4), damp=smoothstep(.62,.80,lnNoise(u*.19+21.)*.7+lnNoise(u*1.1)*.3);
    c=a*(1.+(ph-.5)*.62*mid)*(.62+.62*tx)*(.74+.44*tx2)*(.86+.22*worn)*(1.-.30*damp); c*=mix(1.32,1.,smoothstep(.10,.45,uSunDir.y)); c*=1.-.72*jn*mid; c*=1.-.22*smoothstep(.07,.0,ed)*near; c*=1.-.20*smoothstep(.55,.85,lnNoise(u*2.9+3.))*mid;   // joints with dirt along them, stains
    float br=road*(1.-smoothstep(.022,.022+hgFw,abs(bx-.50)))*mid; c=mix(c,vec3(.19,.130,.075),br*.8); hgMetal=br*.7; hgRough=mix(.78-.22*worn-.20*damp,.38,br)+.10*(ph-.5); hgH=(-.016*smoothstep(.022,.0,ed)+(ph-.5)*.003+tx*.004)*fine; }
  else if(id==7){ vec3 t=texture2D(tGrass,vWP.xz*.25).rgb, t2=texture2D(tGrass,vWP.xz*.0371+.3).rgb; float p=lnNoise(vWP.xz*.11+4.); float mow=smoothstep(-.3,.3,sin(vWP.x*2.24+sin(vWP.z*.1)*2.)), wear=smoothstep(.55,.86,lnNoise(vWP.xz*.23+11.)*.7+lnNoise(vWP.xz*1.3)*.3); c=t*mix(vec3(1.),t2*3.,.5)*mix(vec3(.50,.60,.38),vec3(.74,.76,.50),smoothstep(.25,.8,p))*.70; c*=.72+.5*lnNoise(vWP.xz*3.1)*mid+.12*lnNoise(vWP.xz*13.)*near; c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.56)*.84*(.94+.12*mow); c=mix(c,vec3(.16,.125,.075)*(.6+t.g*2.),wear*.38); hgRough=.95; hgH=t.g*.06; }
  else if(id==8){ c=vec3(.05,.045,.04); hgRough=.5; }
  else if(id==10){                                         // celadon glaze on narrow upright tiles; rims of basins (seed 40 and up) have h = -1.2 at the foot and .6 at the lip
    vec2 ps=vec2(.16,.62), q=u; q.y+=.31*mod(floor(q.x/ps.x),2.); vec2 k=floor(q/ps); float h=lnHash(k+sd), jn=max(hgLine(q.x,ps.x,.010),hgLine(q.y,ps.y,.010)), far=smoothstep(.03,.14,hgFw), rim=step(39.5,sd);
    float lot=floor(u.x/1.92), lh=lnHash(vec2(lot,sd+3.)), seam=hgLine(u.x,1.92,.03), pool=lnNoise(vec2(u.x*3.1+sd,u.y*1.6)), t=mix(h,.5,far)*.42+g1*.26+lh*.34;   // tiles were fired in lots, 1.9 m of rim to a lot
    c=mix(vec3(.058,.098,.080),vec3(.235,.290,.225),t*t*1.35); c=mix(c,vec3(.215,.225,.135),smoothstep(.66,.92,lnHash(vec2(lot+9.,sd)))*.55); c*=.78+.44*pool;
    float run=lnNoise(vec2(u.x*1.7+sd,u.y*.22))*.55+lnNoise(vec2(u.x*5.3,u.y*.35+sd))*.45, lime=smoothstep(.60,.76,run), rust=1.-smoothstep(.26,.40,run);
    c=mix(c,vec3(.30,.30,.25),lime*.42*mid); c=mix(c,c*vec3(.50,.44,.34),rust*.75*mid); float wet=rim*max(smoothstep(-.10,.42,u.y+(run-.5)*1.5),(1.-smoothstep(-1.12,-.72,u.y+(run-.5)*.5))*.8); c*=1.-.58*wet;   // damp from the trough above, and a drip line
    c*=1.-jn*.55*(1.-far)-seam*.45*mid; hgRough=mix(mix(.20+.18*h,.36,far)+.22*lime,.10,wet*.8); hgH=(-jn*.006+(h-.5)*.002)*near+pool*.004*mid; }
  else if(id==11){ c=vec3(.8,.7,.55); hgE=vec3(1.,.72,.42)*(.25+lnArt(vWP)*7.); }
  else if(id==12){                                         // clipped body of a hedge: the dark leafy mass that finer sprays stand on
    vec3 l=texture2D(tLeaf,u/.92).rgb, l2=texture2D(tLeaf,u/3.7+.37).rgb; float lump=lnNoise(u*1.1)*.6+lnNoise(u*2.7)*.4, hue=lnNoise(vec2(u.x*.045+sd*3.1,sd));
    vec3 a=mix(vec3(.050,.064,.040),vec3(.150,.170,.080),lump*.7+l.b*.3); a=mix(a,mix(vec3(.09,.040,.030),vec3(.17,.075,.045),l.b),smoothstep(.86,.93,hue)*step(.70,l.b)); a=mix(a,mix(vec3(.16,.15,.06),vec3(.30,.20,.05),l.b),smoothstep(.17,.11,hue)*step(.55,l.b));
    c=a*pow(l.r,1.4)*1.25*mix(.6,1.25,l2.g)*(.35+1.0*lump); hgRough=.9; hgH=l.r*.03+lump*.30; }
  else if(id==14){                                         // timber gills under a basin, grazed by the lamps at its neck
    vec3 t=texture2D(tTimber,u.yx*.30).rgb; float jn=hgLine(u.x,.24,.012); t=mix(vec3(dot(t,vec3(.33))),t,.55); c=t*vec3(.98,.80,.60)*(.72+.5*lnHash(vec2(floor(u.x/.24),sd)))*(1.-jn*.6*mid); hgRough=.55; hgH=-jn*.008*fine; }
  else if(id==16){ float n=lnFbm(u*1.6+sd), s=lnFbm(vec2(u.x*1.1,u.y*3.)+sd), up=inverseTransformDirection(normalize(vNormal),viewMatrix).y; c=mix(vec3(.13,.12,.10),vec3(.29,.27,.23),n)*(.6+.7*s); c=mix(c,vec3(.052,.066,.034)*(.6+.9*n),smoothstep(.35,.75,up*.6+lnNoise(u*1.3+sd)*.55)*(sd>50.?.45:.8)); hgH=(n*.4+s*.2); hgRough=.55; if(sd>50.){ c*=.50; hgRough=.24; } }
  else if(id==17){ vec3 l=texture2D(tLeaf,u*.83).rgb, l2=texture2D(tLeaf,u*.37+.4).rgb; float wet=clamp(sd,0.,1.), ms=smoothstep(.50,.80,lnNoise(u*.17+3.)*.55+lnNoise(u*.9)*.3+l2.g*.15)*(1.-wet*.7); // leaf litter with moss in drifts
    c=mix(mix(vec3(.050,.040,.030),mix(vec3(.098,.080,.059),vec3(.118,.086,.054),step(.8,l.b)),l.b)*(.30+1.3*l.r),mix(vec3(.034,.043,.024),vec3(.083,.098,.052),l2.r)*(.5+.9*l.g),ms)*(.55+.8*lnNoise(u*.31+sd));
    float peb=lnNoise(u*4.3)*.6+lnNoise(u*9.7)*.4; c=mix(c,mix(vec3(.040,.036,.030),vec3(.135,.125,.105),smoothstep(.4,.75,peb)),smoothstep(.35,.8,wet+(g2-.5)*.5)); c*=1.-.45*wet; hgRough=mix(.95,.52,wet*wet); hgH=l.r*.05*(1.-wet)+peb*.05*wet; }
  if(id==9){                                               // climbing leaves over the concrete, in vertical drifts
    float s0=floor(sd), m=lnNoise(vec2(u.x*.13+s0*1.7,u.y*.032+s0))*.62+lnNoise(vec2(u.x*.41+s0,u.y*.13+7.))*.38-(.50+(.5-fract(sd))*.62), hue=lnNoise(vec2(u.x*.055+s0*3.1,u.y*.045+40.));
    vec3 l=texture2D(tLeaf,u/1.55).rgb, l2=texture2D(tLeaf,u/5.3+.37).rgb; float lump=lnNoise(u*.9+s0)*.6+lnNoise(u*2.3)*.4; float k=smoothstep(-.012,.012,m+(l.g-.5)*.10*(1.-smoothstep(.02,.2,hgFw))+(lump-.5)*.07);
    c*=1.-.45*smoothstep(-.10,0.,m)*(1.-k);                  // stained and shaded concrete round the growth
    vec3 a=mix(vec3(.056,.070,.050),vec3(.160,.176,.112),lump*.75+l.b*.25); a=mix(a,mix(vec3(.15,.034,.032),vec3(.33,.085,.055),l.b),smoothstep(.86,.92,hue)*step(.55,l.b)); a=mix(a,mix(vec3(.20,.17,.06),vec3(.50,.24,.04),l.b),smoothstep(.14,.09,hue)*step(.42,l.b));
    c=mix(c,a*pow(l.r,1.5)*1.75*mix(.6,1.25,l2.g)*(.32+1.15*lump),k); hgRough=mix(hgRough,.72,k); hgH=mix(hgH,l.r*.05+lump*.38,k); }
  if(id==18){ vec2 q=hgStrand(u,sd); vec3 l=texture2D(tLeaf,u/1.1).rgb, l2=texture2D(tLeaf,u/4.1+.37).rgb; float w=q.y, m=w-q.x+(l.g-.5)*.16*near+(lnNoise(u*2.6)-.5)*.22; float k=smoothstep(-.012,.012+hgFw,m)*step(.03,w), wood=smoothstep(.035+hgFw,.02,q.x)*step(.001,w)*mid;
    c*=1.-.5*smoothstep(-.22,0.,m)*step(.03,w); c=mix(c,vec3(.085,.065,.045),wood); c=mix(c,mix(vec3(.036,.048,.030),vec3(.105,.128,.066),l2.r*.6+l.b*.4)*pow(l.r,1.3)*2.1,k); hgRough=mix(hgRough,.72,k); hgH=mix(hgH,l.r*.06+.06,k); }
  if(id==13){ vec2 g=(fract(u/vec2(2.8,2.8))-.5)*2.8; float r=length(g); float cof=max(hgLine(u.x,2.8,.22),hgLine(u.y,2.8,.22)); c*=1.-.45*cof*mid; hgE+=vec3(1.,.70,.40)*smoothstep(.15,.10,r)*(lnArt(vWP)*5.+.10)*step(.45,lnHash(floor(u/2.8)+sd))*smoothstep(.13,.04,hgFw)+vec3(1.,.70,.40)*lnArt(vWP)*.022*smoothstep(.04,.13,hgFw); }   // coffers with a lamp in some of them
  hgE+=c*vL.z*vec3(1.,.77,.50)*(2.2*lnArt(vWP)+1.5*day*hgVis(vWP)+.22);              // lamps close by
  if(id!=5&&id!=11) hgE+=vL.x*c*hgBounce(vWP,inverseTransformDirection(normalize(vNormal),viewMatrix));
  diffuseColor.rgb=c; }`;

// Climbers on a stem: 14 strands round it, each a wandering woody stem in a ribbon of leaves. The same sums place the
// sprays (climber() in hero-garden-build.js), so leaves in relief sit on the painted ones. x: distance from the strand, y: half width of leaves.
const IVYF = /* glsl */`
const float HGC=.98730;
vec2 hgStrand(vec2 u, float sd){ vec2 best=vec2(9.,0.); float b=floor(u.x/HGC); for(int k=-1;k<=1;k++){ float i=mod(b+float(k)+14.,14.), y=u.y; float x=(b+float(k)+.5)*HGC+.36*sin(y*.23+i*2.4+sd)+.17*sin(y*.61+i*4.1);
  float s=.5+.5*sin(y*.045+i*1.9+sd*2.), w=.30*smoothstep(.30,.85,s)*(.75+.25*sin(y*.9+i))+.55*exp(-max(y,0.)/7.); float d=abs(u.x-x); if(d-w<best.x-best.y) best=vec2(d,w); } return best; }
`;
const N = { F: BOUNCE + FPARS };
export const solidMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 'hg-solid', {
  uniforms: { tConc: { value: null }, tGrass: { value: null }, tTimber: { value: null }, tMetal: { value: null }, tLeaf: { value: null } },
  vPars: 'attribute vec2 aU; attribute vec4 aE; attribute vec2 aM; attribute vec4 aL; varying vec2 vU; varying vec4 vE; varying vec2 vM; varying vec3 vL;', vertex: 'vU=aU; vE=aE; vM=aM; vL=aL.xyz;',
  fPars: N.F + IVYF, color: COLOR, rough: 'roughnessFactor=clamp(hgRough,.04,1.); metalnessFactor=hgMetal;',
  normal: `{ vec3 vp=-vViewPosition; vec3 sx=dFdx(vp), sy=dFdy(vp); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec2 dh=vec2(dFdx(hgH),dFdy(hgH)); vec3 g=sign(dt)*(dh.x*r1+dh.y*r2); vec3 nn=abs(dt)*normal-clamp(g,-abs(dt)*.9,abs(dt)*.9); float nl=length(nn); if(nl>1e-12) normal=nn/nl; }`,
  emissive: 'totalEmissiveRadiance=hgE;',
  final: `if(vM.x!=11.){ vec3 n=inverseTransformDirection(normal,viewMatrix); float oc=hgOcc(vWP,n)*vL.x; gl_FragColor.rgb-=(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*(1.-oc);
    gl_FragColor.rgb+=diffuseColor.rgb*(directLight.color*max(dot(n,uSunDir),0.)*.16*lnInside(vWP)+(vL.y>.01?hgHelio(vWP,n,0.)*vL.y*RECIPROCAL_PI*1.2*clamp(1.-1.4*directLight.color.g/max(uSunColor.g,1e-3),0.,1.):vec3(0.)));
    if(vM.x!=5.){ float L=dot(gl_FragColor.rgb,vec3(.3,.6,.1)); if(L>.24) gl_FragColor.rgb*=(.24+(L-.24)/(1.+(L-.24)*2.6))/L; } }`,   // pale floors in full sun keep their joints
});
export function loadTextures() {
  const o = solidMat; const u = { tConc: tex('textures/concrete_light_albedo.webp', { srgb: true }), tGrass: tex('textures/grass_albedo.webp', { srgb: true }), tTimber: tex('textures/timber_deck_albedo.webp', { srgb: true }), tMetal: tex('textures/metal_brushed_albedo.webp', {}), tLeaf: leafTile() };
  const before = o.onBeforeCompile; o.onBeforeCompile = sh => { before(sh); for (const k in u) sh.uniforms[k] = { value: u[k] }; };
}
