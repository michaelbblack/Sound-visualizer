// Materials for everything below ground. Nothing down here sees the sun or the
// sky, so these shaders carry their own light: the station is lit by its own
// luminous vault, the cars by their ceilings, the tunnels by lamps every 20 m.
// Polished surfaces trace a small distance field of the hall for reflections.
import * as THREE from 'three';
import { tex } from '../core/assets.js';

export const RU = {
  uStn: { value: 0 },                                   // render x of the nearest station's centre
  uTrk: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) }, // train centres on tracks z = -21.4, -3.6, 3.6, 21.4 (station x)
  uBlur: { value: 0 },                                  // metres travelled while the shutter is open
  uHall: { value: 0 },                                  // 0 car in a tunnel .. 1 car in a station
  uDay: { value: new THREE.Color(1, 1, 1) },            // daylight reaching the top of the escalators
  uSignGain: { value: 1.5 },
  uTime: { value: 0 },
  uMode: { value: 0 },                                  // escalator shaft: 0 plain, 1 seen through its doorway from outside, 2 camera inside its upper part
};
export const DOOR = { x: 21, z0: 34, z1: 42, y0: 48, y1: 51.5 };   // doorway of the head-house, station axes

/** Set once at start: whether the renderer's depth buffer is reversed. */
export const setReversed = v => { RU.reversed = v; };
const uniformsOnly = () => { const { reversed, ...u } = RU; return u; };

const COMMON = /* glsl */`
uniform float uStn, uBlur, uHall, uTime; uniform vec4 uTrk; uniform vec3 uDay;
float dstep(float a, float b, float x){ return 1.-smoothstep(b,a,x); }   // falling from 1 at b to 0 at a
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
// anti-aliased line of width w every p metres
float line(float x, float p, float w){ float f=fwidth(x)*.75, d=abs(fract(x/p+.5)-.5)*p; return (1.-smoothstep(w*.5-f*.5,w*.5+f,d))*min(1.,w/max(f,1e-4)*1.2); }
const float TOP=21.;
// distance to the axis of the nearest column (every 28 m, |z| = 12.5)
vec2 colQ(vec2 xz){ return vec2(mod(xz.x,28.)-14., abs(xz.y)-12.5); }
float flare(float y){ float u=clamp((y-7.)/14.,0.,1.); return .95+11.55*(1.-sqrt(1.-u*u)); }
// ribs are radial, 28 to a column: metres to the nearest one, for a point q from the column's axis
float ribDist(vec2 q){ return abs(fract(atan(q.y,q.x)*4.45634)-.5)*.2244*length(q); }
// from the axis of the nearest real column (none stand beyond |x| = 98)
vec2 bayQ(vec2 xz){ return vec2(xz.x-(floor(clamp(xz.x,-98.,97.9)/28.)*28.+14.), abs(xz.y)-12.5); }
// metres to the nearest light slot: along the ridges where two fans meet, and either side of the arcade beam
float slotDist(vec2 xz){ float az=abs(xz.y); vec2 q=abs(bayQ(xz)); return az<25.?min(abs(14.-q.x),12.5-q.y):az-25.; }
float gSoft=0.;                                         // metres of blur when a rough floor mirrors the slots
// radiance of the vault seen from below at a plan position: plaster washed by the slots, shaded beside its ribs
vec3 laylight(vec2 xz){
  float az=abs(xz.y), s=slotDist(xz), wash=exp(-s*.27), c; vec3 day=vec3(1.,.965,.905), warm=vec3(1.,.76,.52);
  if(az<25.){ vec2 q=bayQ(xz); float d=length(q), on=1.-smoothstep(12.3,12.9,d);
    c=(.29+.64*wash)*mix(.66,1.,smoothstep(1.5,8.,d))*(1.-on*(.46*exp(-ribDist(q)*7.)+.16*exp(-ribDist(q)*2.2))); }
  else { float r=abs(fract(xz.x/3.5+.5)-.5)*3.5; c=(.28+.56*wash+.30*exp(-max(43.6-az,0.)*.30))*(1.-.42*exp(-r*7.)-.16*exp(-r*2.2)); }
  vec3 col=mix(warm,day,smoothstep(.18,.62,c))*c; float lip=smoothstep(.62,.68,s)*(1.-smoothstep(.84,.90,s));
  return mix(col*(1.-.6*lip*step(gSoft,.01)), day*2.3, (1.-smoothstep(max(.50-gSoft,-.01),.62+gSoft*1.6,s))*.56/(.56+gSoft*.45)); }
vec3 paint(vec3 p){ return vec3(.62,.62,.61)*(p.y>.85&&p.y<1.95?.22:1.)+(p.y>.85&&p.y<1.95?vec3(.30,.25,.18):vec3(0.)); }
float box3(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
float hallMap(vec3 p){
  float d=TOP-p.y+step(43.6,abs(p.z))*14.; d=min(d,48.-abs(p.z)); d=min(d,124.5-abs(p.x));
  float o=p.y<15.?(length(colQ(p.xz))-flare(p.y))*.75:9.;
  float bx=abs(abs(p.x)-28.); o=min(o,box3(vec3(bx,p.y-6.2,max(abs(p.z)-1.,0.)),vec3(4.5,.42,32.)));
  float t=p.z<0.?(p.z<-12.?uTrk.x:uTrk.y):(p.z<12.?uTrk.z:uTrk.w); float tz=abs(abs(p.z)<12.5?abs(p.z)-3.6:abs(p.z)-21.4);
  o=min(o,box3(vec3(p.x-t,p.y-1.2,tz),vec3(101.,1.85,1.65))); if(p.y>=15.) o=(length(colQ(p.xz))-flare(p.y))*.75; return min(d,o); }
float gT=0.;
vec3 hallShade(vec3 p){
  float az=abs(p.z), bx=abs(abs(p.x)-28.);
  if(p.y>5.6&&p.y<6.8&&bx<4.7&&az<33.2) return p.y<6.2?vec3(.42,.27,.16)+vec3(1.,.72,.42)*.7*line(bx,3.,.35):vec3(.5);
  if(p.y>17.&&az<43.8){ vec2 q=colQ(p.xz); float rib=az<25.?dstep(.06,.035,abs(fract(atan(q.y,q.x)/6.2832*28.)-.5))*step(length(q),12.6):dstep(.12,.07,abs(fract(p.x/3.5+.5)-.5)*3.5);
    return mix(laylight(p.xz), vec3(.34,.19,.10), rib*dstep(75.,25.,gT)); }
  if(az>47.5) return vec3(.60,.52,.42)*(.6+.6*smoothstep(0.,16.,p.y));
  if(length(colQ(p.xz))-flare(p.y)<.4) return mix(vec3(.40,.35,.28), laylight(p.xz), smoothstep(8.,17.,p.y));
  if(abs(p.x)>124.) return vec3(.22,.18,.13);
  if(p.y>3.3) return mix(vec3(.40,.35,.28),laylight(p.xz),smoothstep(5.,17.,p.y));   // a ray that ran out of steps beside a fan
  return paint(p); }
vec3 hallEnv(vec3 p, vec3 r, float rough){
  vec3 avgr=mix(vec3(.17,.14,.105), vec3(.92,.93,.92), smoothstep(-.3,1.,r.y));
  if(rough>.5) return avgr;
  float t=.15; vec3 q=p; for(int i=0;i<34;i++){ q=p+r*t; float d=hallMap(q); gT=t; if(d<.03+t*.002||t>260.) break; t+=max(d,.04); }
  gSoft=rough>.05?clamp(gT*rough*.6,1.6,3.2):0.;           // wide enough to hide the uneven steps of rays that graze a fan
  vec3 c=q.y<.05&&r.y<0.?vec3(.24,.20,.155):hallShade(q);
  gSoft=0.; 
  return mix(c, avgr, min(rough*1.7,.85)); }
// irradiance / pi in the hall
vec3 hallIrr(vec3 p, vec3 n){
  float az=abs(p.z), up=.5+.5*n.y;
  float cd=length(colQ(p.xz)), nave=1.-smoothstep(24.,27.,az);
  float open=mix(1.,mix(.52,1.08,smoothstep(0.,11.,cd)),nave)*mix(1.,.86,dstep(12.,0.,abs(az-25.)));
  vec3 e=mix(vec3(.20,.165,.125), vec3(.90,.92,.93)*open, up*up*.75+up*.25);
  // the side facing the bright middle of the nearest bay is lighter
  vec2 cq=colQ(p.xz); e*=1.+.28*dot(n.xz,cq/max(cd,.5))*step(cd,3.5)*nave;
  float bx=abs(abs(p.x)-28.), s=dstep(8.,3.4,bx)*dstep(35.,31.,az)*dstep(6.4,5.6,p.y);
  e*=mix(1.,.5,s); e+=vec3(1.,.70,.42)*s*(.10+.34*max(n.y,0.))*(.6+.4*cos((abs(p.x)-28.)*2.09));
  e*=mix(1.,.8,smoothstep(98.,126.,abs(p.x)));
  e*=mix(1.,.30,dstep(0.,-1.1,p.y)*step(0.,TOP-p.y));
  e+=vec3(1.,.88,.70)*.50*smoothstep(36.,47.,az)*(.45+.55*smoothstep(0.,18.,p.y))*step(9.,abs(p.x));
  e+=vec3(1.,.95,.86)*1.3*smoothstep(5.,30.,p.y)*smoothstep(43.,44.5,az);
  return e; }
// lamps along a tunnel, x in render space (periods divide the origin step)
float lamps(float x, float soft){ float m=mod(x+10.,20.)-10.; return mix(1./(1.+m*m*.055), .43, clamp(soft,0.,1.)); }
vec3 tunIrr(vec3 wp, vec3 n){ float b=smoothstep(4.,16.,uBlur); return vec3(1.,.84,.62)*(.035+.30*lamps(wp.x,b))*(.55+.45*abs(n.y+.3)); }
// a railway car's interior, seen from inside: ceiling strips, dark window band, seats
vec3 cabEnv(vec3 p, vec3 r){
  float tz=(sign(r.z)*1.5-p.z)/(abs(r.z)<1e-4?1e-4:r.z), ty=((r.y>0.?2.32:0.)-p.y)/(abs(r.y)<1e-4?1e-4:r.y);
  if(ty<tz){ float z=p.z+r.z*ty; if(r.y<0.) return vec3(.13,.11,.09);
    float a=abs(z); return vec3(.62,.6,.57)+vec3(1.,.95,.86)*5.*dstep(.10,.07,abs(a-.86)); }
  float y=p.y+r.y*tz, x=p.x+r.x*tz; if(y>.86&&y<1.92) return mix(vec3(.03,.028,.026),vec3(.7),uHall)+vec3(.35,.3,.24)*step(.86,abs(fract(x/2.)*2.-1.));
  return y>1.92?vec3(.68,.65,.6):vec3(.30,.25,.20); }
vec3 cabIrr(vec3 p, vec3 n){
  float a=abs(p.z); vec3 e=mix(vec3(.86,.82,.75), vec3(1.22,1.17,1.08), .5+.5*n.y);
  e*=mix(1.,.62,dstep(1.1,.0,p.y)*(.55+.45*smoothstep(.35,.7,a))); e+=vec3(1.,.93,.82)*.5*max(n.y,0.)*dstep(.6,.05,abs(a-.86))*smoothstep(.2,1.4,p.y);
  e+=uHall*vec3(.5)*max(0.,-n.z*sign(p.z)+.3)*smoothstep(.2,1.2,p.y); return e; }
// the inclined escalator shaft: light rings every 7 m, daylight pouring in at the top. d = metres below the canyon floor
vec3 shaftIrr(vec3 p, vec3 n){ float d=48.-p.y, s=fract(p.x/3.5+.5)-.5;
  return vec3(1.,.86,.68)*(.46+.30*n.y+.55*exp(-s*s*22.)*(.75-.45*n.y))+uDay*exp(-max(d-2.,0.)/5.)*(.6+.4*n.y)*step(28.,abs(p.x)); }
`;

const VS = /* glsl */`
attribute vec3 color; varying vec3 vP,vS,vN,vL,vC; varying vec2 vUv; uniform float uStn, uTime;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal; vC=color; vUv=uv+uv.yx*vec2(1e-4,-1e-4);   // never exactly aligned with the screen: some drivers fail on zero derivatives
  #ifdef USE_INSTANCING
    p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vC*=instanceColor;
  #endif
  #ifdef SWAY
    { float a=float(gl_InstanceID)*2.4; p.xz+=vec2(sin(uTime*.7+a),cos(uTime*.53+a*1.7))*.012*max(position.y-.5,0.); }
  #endif
  vL=p.xyz; vec4 w=modelMatrix*p; vN=mat3(modelMatrix)*n; vP=w.xyz; vS=vec3(w.x-uStn,w.y+48.,w.z); gl_Position=projectionMatrix*viewMatrix*w; }`;

const HEAD = 'varying vec3 vP,vS,vN,vL,vC; varying vec2 vUv; uniform sampler2D tA,tB; uniform float uSignGain;' + COMMON;
// zone: 0 station (and trains in tunnels), 1 car interior, 2 escalator shaft
const ZONE = /* glsl */`
vec3 irr(vec3 n){
  #if ZONE==1
    return cabIrr(vL,n);
  #elif ZONE==2
    return shaftIrr(vS,n);
  #else
    return abs(vS.x)<124.6?hallIrr(vS,n):tunIrr(vP,n);
  #endif
}
vec3 env(vec3 r, float rough){
  #if ZONE==1
    return mix(cabEnv(vL,r), cabIrr(vL,r), rough);
  #elif ZONE==2
    return shaftIrr(vS+r*1.5,vec3(0.,.2,0.))*(.8+.5*r.y);
  #else
    return abs(vS.x)<124.6?hallEnv(vS,r,rough):tunIrr(vP+r*2.,r)*1.2;
  #endif
}
vec3 litF(vec3 alb, vec3 n, float rough, float metal, float f0){
  vec3 V=normalize(cameraPosition-vP), r=reflect(-V,n); float f=pow(1.-max(dot(n,V),0.),5.);
  vec3 F0=mix(vec3(f0),alb,metal), F=F0+(max(vec3(1.-rough),F0)-F0)*f;
  return alb*(1.-metal)*irr(n)+env(r,rough)*F*mix(1.,.8,rough); }
vec3 lit(vec3 alb, vec3 n, float rough, float metal){ return litF(alb,n,rough,metal,.04); }
// The head-house stands where another builder's paving and furniture are. Its inside is
// therefore drawn as a view through the doorway: only rays that pass the opening count, and
// they take the depth of the doorway, so whatever stands inside the house is covered.
#if ZONE==2
uniform float uMode; uniform highp mat4 projectionMatrix;
bool lnPortal(){
  gl_FragDepth=gl_FragCoord.z;
  if(uMode>1.5){ gl_FragDepth=REV==1?min(gl_FragCoord.z*14.,1.):max(1.-(1.-gl_FragCoord.z)*14.,0.); return true; }
  if(uMode>.5){ float s=vS.z<0.?-1.:1.; vec3 c=vec3((cameraPosition.x-uStn)*s,cameraPosition.y+48.,cameraPosition.z*s), p=vec3(vS.x*s,vS.y,vS.z*s);
    if(c.x>DOORX||p.x<DOORX) return false; float t=(DOORX-c.x)/(p.x-c.x); vec3 h=mix(c,p,t); if(h.z<DOORZ.x||h.z>DOORZ.y||h.y<DOORY.x-.01||h.y>DOORY.y) return false;
    float L=length(p-c); h+=(p-c)/L*(.01+.3*(1.-exp(-L*(1.-t)/40.))); h=vec3(h.x*s+uStn,h.y-48.,h.z*s); vec4 q=projectionMatrix*viewMatrix*vec4(h,1.); gl_FragDepth=REV==1?q.z/q.w:q.z/q.w*.5+.5; }
  return true; }
#endif
void put(vec3 c){ gl_FragColor=vec4(max(c,0.),1.); }
`;

const BODY = {
  // polished pale stone, bronze inlays, studded warning strip along every platform edge
  floor: /* glsl */`vec3 n=normalize(vN); vec2 g=vUv; vec3 t=.47*texture2D(tA,g/vec2(4.2,4.2)+floor(g/vec2(1.4,.7)+.001)*vec2(.37,.61)).rgb;
    float az=abs(vS.z); vec3 a=t*mix(.80,1.02,hash(floor(g/vec2(1.4,.7))))*vec3(.98,.97,.95); float jt=max(line(g.x,1.4,.006),line(g.y,.7,.006)); a*=1.-.45*jt;
    float rough=.13+.09*noise(g*2.);
    float band=dstep(.02,.0,abs(az-25.9)-.35); a=mix(a,t*vec3(.42,.36,.30),band);
    float in0=min(min(abs(az-5.45),abs(az-19.55)),abs(az-23.25));
    #if ZONE==1
    a*=1.65;
    #else
    if(n.y>.5&&abs(vS.y)>.05) a*=.95;                    // bridge decks and stairs
    else if(n.y>.5){ if(in0<.32){ a=vec3(.30,.27,.24)*(.9+.2*hash(floor(g*8.))); rough=.4; }
      else if(in0>.75&&in0<1.35){ vec2 q=fract(g/.15)-.5; float w=fwidth(g.x)+fwidth(g.y), s=dstep(.30,.16,length(q))*dstep(.12,.03,w); a=mix(vec3(.66,.50,.24),vec3(.92,.74,.42),s); rough=.55; n=normalize(n+vec3(q.x,0.,q.y)*s*1.4); }
      float inl=line(vS.x-14.,28.,.06)*step(5.9,az); a=mix(a,vec3(.45,.27,.14),inl); }
    else { a*=.8; rough=.5; }
    #endif
    put(litF(a,n,rough,0.,rough<.3?.085:.04));`,          // polished stone
  stone: /* glsl */`vec3 n=normalize(vN); vec2 c=floor(vUv/vec2(2.8,1.4)); vec2 f=fract(vUv/vec2(2.8,1.4)); if(mod(c.x+c.y,2.)>.5) f.x=1.-f.x;
    vec3 t=texture2D(tB,(f*vec2(2.8,1.4)+c*vec2(0.,.33))/vec2(6.,5.)).rgb; vec3 a=mix(t,t*t*1.25+.05,.15)*vC*mix(.9,1.05,hash(c)); a=mix(a,vec3(.56,.49,.40)*(.55+a.g*1.0),.55)*1.22;
    a*=1.-.55*max(line(vUv.x,2.8,.012),line(vUv.y,1.4,.012)); put(lit(a,n,.34,0.));`,
  // vault: plaster panels between the ribs, washed from the light slots; the column below is lit by the hall
  vault: /* glsl */`vec3 n=normalize(vN); float az=abs(vS.z), s=slotDist(vS.xz); vec2 q=bayQ(vS.xz); float d=length(q), seam, tone;
    if(az<25.){ seam=line(d,1.75,.035); tone=hash(vec2(mod(floor(atan(q.y,q.x)*4.45634+.5),28.),floor(d/1.75+.5))+floor(vS.xz/vec2(28.,25.))*7.); }
    else { seam=line(az-25.,2.2,.035); tone=hash(vec2(floor(vS.x/3.5),floor((az-25.)/2.2+.5))); }
    float solid=smoothstep(.60,.90,s); vec3 l=laylight(vS.xz)*mix(1.,(1.-.42*seam)*mix(.90,1.06,tone),solid);
    vec3 sh=vec3(.66,.61,.54)*hallIrr(vS,n)*(1.-.25*line(vUv.y,1.75,.02)); sh+=vec3(1.,.72,.44)*.16*exp(-max(vS.y-6.5,0.)*.2)*smoothstep(3.,7.5,vS.y);
    put(mix(sh,l,smoothstep(8.,15.,vS.y)));`,
  metal: /* glsl */`vec3 n=normalize(vN); float b=texture2D(tA,vUv*vec2(.5,.5)).r; float rough=.24+.18*b; put(lit(vC*(.85+.3*b),normalize(n+(b-.5)*.05),rough,1.));`,
  matte: /* glsl */`vec3 n=normalize(vN); float g=ZONE==1?1.:.9+.2*noise(vUv*7.)*noise(vUv*1.3+4.); put(lit(vC*g,n,.75,0.));`,
  gloss: /* glsl */`vec3 n=normalize(vN); put(lit(vC,n,.12,0.));`,
  timber: /* glsl */`vec3 n=normalize(vN); vec3 a=pow(texture2D(tA,vUv/vec2(1.6,1.6)).rgb,vec3(.50))*vec3(1.,.70,.45); put(lit(a,n,.42,0.));`,
  lantern: /* glsl */`vec3 n=normalize(vN); vec3 a=texture2D(tA,vUv/3.1).rgb; put(lit(a*.8,n,.35,0.)+vec3(1.,.70,.40)*a.g*a.g*.42);`,
  glow: 'put(vC*uSignGain/1.5);',
  fabric: /* glsl */`vec3 n=normalize(vN); float w=.86+.28*hash(floor(vUv*260.)); w=mix(w,1.,smoothstep(.002,.01,fwidth(vUv.x))); vec3 V=normalize(cameraPosition-vP); float fz=pow(1.-max(dot(n,V),0.),3.); put(vC*w*irr(n)*(1.+.7*fz));`,
  sign: 'vec4 t=texture2D(tA,vUv); vec3 V=normalize(cameraPosition-vP),n=normalize(vN); vec3 r=reflect(-V,n); put(t.rgb*vC*uSignGain+irr(n)*.012+env(r,.3)*(.03+.5*pow(1.-max(dot(n,V),0.),5.)));',
  person: /* glsl */`vec4 t=texture2D(tA,vUv); if(t.a<.4) discard; vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; put(t.rgb*vC*irr(n)*1.25);`,
};
const GLASS = /* glsl */`vec3 n=normalize(vN); vec3 V=normalize(cameraPosition-vP); if(dot(n,V)<0.) n=-n; float f=.035+.6*pow(1.-max(dot(n,V),0.),5.); vec3 r=reflect(-V,n);
  float a=clamp(f+vC.r,0.,1.); 
  #if ZONE==1
  vec3 e=abs(cameraPosition.z-vP.z+vL.z)>1.6?(abs(vS.x)<124.6?hallEnv(vS,r,0.):tunIrr(vP,r)):cabEnv(vL,r);
  #else
  vec3 e=env(r,0.);
  #endif
  vec3 c=e*f+irr(n)*vec3(.55,.66,.62)*vC.g; gl_FragColor=vec4(c,a);`;

let T = null;
const textures = () => T ??= {
  cream: tex('textures/travertine_cream_albedo.webp', { srgb: true }), banded: tex('textures/travertine_banded_albedo.webp', { srgb: true }),
  brushed: tex('textures/metal_brushed_albedo.webp'), timber: tex('textures/timber_deck_albedo.webp', { srgb: true }),
};
const cache = new Map();
/** Shared material: kind is a BODY key or 'glass'; zone 0 hall, 1 car, 2 shaft; map for 'sign' and 'person'. */
export function mat(kind, zone = 0, map = null, o = {}) {
  const key = kind + zone + (map ? map.uuid : ''); if (cache.has(key)) return cache.get(key);
  const t = textures(), tA = map || { floor: t.cream, lantern: t.cream, metal: t.brushed, timber: t.timber }[kind] || t.brushed;
  const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: HEAD + ZONE + `void main(){ ${zone === 2 ? 'if(!lnPortal()) discard;' : ''} ${kind === 'glass' ? GLASS : BODY[kind]} }`, defines: kind === 'person' ? { ZONE: zone, SWAY: 1 } : zone === 2 ? { ZONE: 2, REV: RU.reversed ? 1 : 0, DOORX: DOOR.x.toFixed(2), DOORZ: `vec2(${DOOR.z0.toFixed(2)},${DOOR.z1.toFixed(2)})`, DOORY: `vec2(${DOOR.y0.toFixed(2)},${DOOR.y1.toFixed(2)})` } : { ZONE: zone },
    uniforms: { ...uniformsOnly(), tA: { value: tA }, tB: { value: t.banded } }, ...o });
  if (kind === 'glass') Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
  if (kind === 'person') m.side = THREE.DoubleSide;
  m.onBeforeCompile = () => {}; cache.set(key, m); return m;
}

/* ---------- tunnels ---------- */
const TUN_VS = /* glsl */`
attribute vec3 aIn; attribute float aK; attribute vec3 color; varying vec3 vP,vS,vN,vC; varying vec2 vUv; varying float vK, vR; ${COMMON.replace('fwidth(x)', '.01')}
void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vN=mat3(instanceMatrix)*aIn; vUv=vec2(w.x,uv.y); vK=aK; vC=color;
  float m=mod(w.x,700.); vR=(1.-smoothstep(4.,8.,uBlur))*smoothstep(279.9,280.1,m)*(1.-smoothstep(699.9,700.,m))*step(aK,.5);
  if(aK<.5&&m>=280.){ float s=uv.y*1.1+(w.z>0.?0.:40.); vec2 q=vec2(mod(w.x,1400.)*.55,s); float d=(noise(q)-.35)*.75+(noise(q*2.7+9.)-.5)*.34; w.xyz-=vN*d*mix(1.,.25,1.-vR)*smoothstep(0.,1.2,uv.y)*smoothstep(0.,1.2,uv.x-uv.y); }
  vP=w.xyz; vS=vec3(w.x-uStn,w.y+48.,w.z); gl_Position=projectionMatrix*viewMatrix*w; }`;
const TUN_FS = /* glsl */`
varying vec3 vP,vS,vN,vC; varying vec2 vUv; varying float vK, vR; ${COMMON}
void main(){ if(abs(vS.x)<124.) discard; vec3 n0=normalize(vN),n=n0; vec3 a; float y=vS.y, s=vUv.y, x=mod(vP.x+1400.,1400.); float B=uBlur;
  float soft=smoothstep(4.,16.,B), m=mod(x,700.); vec3 add=vec3(0.);
  float big=noise(vec2(x*.05,s*.7)), streak=noise(vec2(x/max(4.,B*3.),s*9.));
  if(vK<.5){
    if(m>=280.){ vec3 fn=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fn,n)<0.) fn=-fn; n=normalize(mix(n,fn,vR)); { float dd=(1.-smoothstep(.4,2.,B)); vec2 q=vec2(x*3.1,s*3.1); float h=fbm(q); vec2 gr=vec2(fbm(q+vec2(.22,0.))-h,fbm(q+vec2(0.,.22))-h); vec3 tb=normalize(cross(vec3(1.,0.,0.),n0)); n=normalize(n-(vec3(1.,0.,0.)*gr.x+tb*gr.y)*1.5*dd); }
      float d=1.-smoothstep(.6,3.,B); float f=fbm(vec2(x*1.7,s*1.7)); vec3 rk=mix(vec3(.27,.225,.185),vec3(.50,.42,.335),clamp(mix(.5,f,d),0.,1.)*.45+.30*big+.25*noise(vec2(x*.12,s*2.6+x*.1)));
      rk=mix(rk,vec3(.46,.44,.42),smoothstep(.52,.60,noise(vec2(x*.09+5.,s*.35)))*.75);            // sprayed concrete
      float hole=line(s,.82,.05)*step(.5,noise(vec2(x*.24,floor(s/.82+.5)*7.)))*d; rk*=1.-.55*hole;  // half-barrels of the blast holes
      vec2 q=vec2(mod(x,2.)-1.,mod(s,2.)-1.); float plate=dstep(.13,.11,max(abs(q.x),abs(q.y)))*d; rk=mix(rk,vec3(.34,.33,.31),plate);
      a=rk*mix(1.,.72+.56*streak,1.-d); }
    else { float r=line(x,2.,.03)*(1.-smoothstep(.3,1.2,B)), l=line(s+floor(x/2.)*1.3,3.9,.03)*(1.-smoothstep(.6,2.,B)); a=vec3(.46,.45,.43)*(.86+.2*big)*mix(1.,.8+.4*streak,smoothstep(.6,2.,B)); a*=1.-.6*max(r,l);
      vec2 q=vec2(mod(x,2.)-1.,mod(s,1.3)-.65); a*=1.-.5*dstep(.11,.09,length(q*vec2(.6,1.)))*(1.-smoothstep(.2,.8,B)); }
    // cross passage to the next tunnel every 140 m
    float cx=mod(x,140.)-70.; if(vC.r>.5&&abs(cx)<1.7&&y>0.&&y<2.5){ add=mix(vec3(.62,.60,.52),vec3(.95,.92,.82),y/2.5)*(1.-.5*smoothstep(1.2,1.7,abs(cx))); a=vec3(0.); }
    if(vC.r>.5&&abs(cx)<1.1&&y>2.65&&y<3.05) add=vec3(.05,1.,.38)*1.6;
  } else if(vK<1.5) a=vec3(.17,.165,.16)*(.8+.4*noise(vec2(x/max(1.,B),s*4.)));
  else a=vC*(.85+.3*noise(vec2(x/max(1.,B*2.),s*6.)));
  float ldx=(mod(-vP.x+10.,20.)-10.)*(1.-soft); vec3 ld=normalize(vec3(ldx,(1.95-y)*.8,0.)+n0*(vK<.5?1.5:3.)); float L=lamps(vP.x,soft)*mix(.35+1.1*max(dot(n,ld),0.),1.,soft); float wash=dstep(3.6,1.2,abs(y-1.95));
  vec3 e=vec3(1.,.83,.60)*(.07+L*(.26+1.1*wash*(vK<.5?1.:.5)))*(.72+.28*n.y)+vec3(.55,.62,.72)*.05;
  vec3 c=a*e+add; float far=exp(-distance(cameraPosition,vP)/190.); gl_FragColor=vec4(mix(vec3(.060,.050,.038),c,far),1.); }`;
/** The rock tunnel; geometry carries aIn (inward normal), aK (0 wall, 1 invert, 2 fittings), uv (perimeter total, position). */
export const tunnelMaterial = () => cache.get('tun') || (cache.set('tun', new THREE.ShaderMaterial({ vertexShader: TUN_VS, fragmentShader: TUN_FS, uniforms: uniformsOnly(), side: THREE.DoubleSide })), cache.get('tun'));
/** Pillars between the two express tunnels, blurred by exposure time. */
export const pillarMaterial = () => cache.get('pil') || (cache.set('pil', new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uniformsOnly(),
  vertexShader: 'varying vec3 vP,vS; uniform float uStn; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; vS=vec3(w.x-uStn,w.y+48.,w.z); gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec3 vP,vS; ${COMMON} void main(){ if(abs(vS.x)<124.) discard; float d=abs(mod(vP.x,5.)-2.5), w=max(uBlur*.5,fwidth(vP.x)); float a=mix(1.-smoothstep(.45-min(w,.4),.45+w,d),.2,smoothstep(1.5,5.,uBlur)); float l=lamps(vP.x,smoothstep(4.,16.,uBlur)); gl_FragColor=vec4(vec3(.40,.35,.28)*(.06+.5*l),a); }` })), cache.get('pil'));
/** Lamps and other glowing things that smear with speed: instance scale x is the streak length. */
export const lampMaterial = () => cache.get('lamp') || (cache.set('lamp', new THREE.ShaderMaterial({ uniforms: uniformsOnly(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec3 vS; varying vec2 vE; uniform float uStn; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vE=vec2(position.x,position.y); vS=vec3(w.x-uStn,w.y+48.,w.z); gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec3 vS; varying vec2 vE; ${COMMON} void main(){ if(abs(vS.x)<124.) discard; float e=mix(1.,dstep(.5,.25,abs(vE.x)),smoothstep(1.,4.,uBlur)); gl_FragColor=vec4(vec3(1.,.80,.52)*9.*e*min(1.,1.6/max(1.6,uBlur*.8)),1.); }` })), cache.get('lamp'));
