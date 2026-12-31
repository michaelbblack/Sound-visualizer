// Water district: materials. One 'clad' shader draws every architectural
// finish; the others are ground, rock, still and falling water, and mist.
import * as THREE from 'three';
import { patch, shaderMaterial } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { FIELD, WATER, POURS } from './hero-falls-land.js';

// Light that three's sun and sky do not carry here: the translucent southern
// skin, sunlit ground glowing up onto the soffits, and the pale north wall.
// Returns irradiance. It scales with the real sun and sky, so it dies at night.
export const BOUNCE = /* glsl */`
vec3 hfBounce(vec3 p, vec3 n){
  float under=smoothstep(296.,312.,p.y)*(1.-smoothstep(372.,402.,p.y)), hall=smoothstep(8.,30.,p.z);
  vec3 skin=(uSkyAmb*1.5+uSunColor*vec3(1.,.93,.80)*.24)*max(.22+.78*n.z,0.)*exp(-max(97.5-p.z,0.)/42.)*mix(.45,1.,under)*step(0.,p.z);
  vec3 ground=uSunColor*vec3(1.,.70,.42)*.135*max(.30-.70*n.y,0.)*hall*under*(.62+.5*smoothstep(.35,.75,lnNoise(p.xz*.045+7.)))*exp(-max(p.y-318.,0.)/60.)*.85;
  float slot=(1.-smoothstep(20.,62.,abs(p.z)));
  vec3 slotE=(uSkyAmb*vec3(1.05,1.,.95)*1.0+uSunColor*vec3(.97,.95,.93)*.115)*max(.34+.40*n.x-.45*n.z*sign(p.z)+.42*n.y,0.)*slot*(.16+.84*exp(-max(500.-p.y,0.)/190.));
  vec3 q=vec3(p.x+uOriginX-5740.,p.yz)-vec3(80.,352.,46.), q2=vec3(p.x+uOriginX-5740.,p.yz)-vec3(48.,338.,6.);   // glare off the veils and the pool, caught by the undersides
  vec2 cq=p.xz*.33+.7*sin(p.zx*.21+uTime*vec2(.23,.31)); float rip=pow(max(1.-abs(2.*lnNoise(cq+uTime*.12)-1.),0.),4.)+pow(max(1.-abs(2.*lnNoise(cq*1.7-uTime*.15+9.)-1.),0.),5.);
  vec3 glare=uSunColor*vec3(1.,.82,.62)*(max(.15-.85*n.y,0.)*.13*exp(-dot(q,q)/420.)+max(-n.y,0.)*.10*exp(-(q2.x*q2.x/2600.+q2.z*q2.z/420.+q2.y*q2.y/900.))*(.55+.75*rip));
  vec3 e=skin+ground+slotE+glare; return mix(e,vec3(dot(e,vec3(.3,.6,.1)))*vec3(1.03,1.,.96),.48)*mix(.62,.80,(1.-smoothstep(322.,350.,p.y))*smoothstep(280.,300.,p.y))*lnInside(p); }
float hfLine(float x,float w){ float f=fwidth(x),e=abs(fract(x-.5)-.5); return (1.-smoothstep(w,w+f*1.3,e))*clamp(1.4-f*1.8,0.,1.); }
vec3 hfAir(vec3 p,vec3 V){ float mu=max(dot(V,uSunDir),0.); vec3 c=uSkyAmb*(.35+.55*lnSkyVis(p))+uSunColor*(.045+.05*mu*mu+.10*pow(mu,10.)); return mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.985,1.,1.03),.8)*lnInside(p)+lnArt(p)*vec3(.16,.13,.10); }
// spray hangs in the whole district: extra lit haze that builds up over the first few hundred metres
vec3 hfHaze(vec3 c,vec3 p,float d){ vec3 V=(p-cameraPosition)/max(d,.01); float in_=(1.-smoothstep(14.,56.,abs(p.z))); float x=max(d-60.,0.)/mix(620.,430.,in_);
  float k=(1.-exp(-x*x*1.6-x*.55))*(.8+.4*lnNoise(p.xy*.03+p.z*.02+uTime*.01))*uInside*(1.-.75*uNight)*smoothstep(-40.,60.,p.y); return mix(c,hfAir(p,V)*mix(vec3(.80,.79,.77),vec3(.84,.84,.84),in_),min(k*.22,.22)*mix(1.,.35,smoothstep(.30,.75,uSunDir.y))); }
`;

const HAZE = 'gl_FragColor.rgb=hfHaze(gl_FragColor.rgb,vWP,distance(cameraPosition,vWP));';
export { HAZE };
// The air of the canyon is thick with light at high sun. Inside the district the eye sees through less of it, so that trunks, walls
// and falls keep their depth; past its ends the ordinary haze takes over again. Every lnHaze call after this text goes through it.
const CLEAR = /* glsl */`
vec3 hfLn(vec3 c,vec3 p,float d){ float s=p.x+uOriginX-5740., k=(.30+.48*smoothstep(.30,.75,uSunDir.y))*(1.-uNight)*(1.-smoothstep(170.,300.,abs(s)))*smoothstep(290.,312.,p.y)*(1.-smoothstep(384.,410.,p.y))*lnInside(p);
  float q=d*(1.-k); return lnHaze(c,mix(cameraPosition,p,1.-k),q); }
#define lnHaze hfLn
`;
// Where falls land: nearest splash as metres along the ground outwards (x, y = direction, z = distance), on the level of the pool or of the basins
const LANDINGS = POURS.filter(p => p.y < 330).map(p => { const w = p.d[3] * p.w * .85; return [p.s, p.z, -Math.sin(p.a) * w, Math.cos(p.a) * w, p.y > WATER + .4 ? 1 : 0]; });
const SPLASH = /* glsl */`
vec3 hfSeg(vec2 p,vec2 c,vec2 h){ vec2 d=p-c; float t=clamp(dot(d,h)/max(dot(h,h),1e-4),-1.,1.); d-=h*t; float l=length(d); return vec3(d/max(l,.05),l); }
vec3 hfLand(vec2 p,float up){ vec3 b=vec3(1.,0.,99.),q; ${LANDINGS.map(l => `q=hfSeg(p,vec2(${l[0].toFixed(2)},${l[1].toFixed(2)}),vec2(${l[2].toFixed(2)},${l[3].toFixed(2)})); if(q.z<b.z&&abs(up-${l[4]}.)<.5) b=q;`).join('\n')} return b; }
`;
// Sun on the ground comes past edges a hundred metres up, so its shadows are a metre or two soft. Offsets lie in the ground
// plane, so no bias is needed; falling water and leaves in the way break the light into drifting patches.
const SUN = /* glsl */`
float hfSunLand(vec3 p,vec3 n){ if(dot(n,uSunDir)<=0.) return 0.; vec3 q0=(uShM0*vec4(p+n*.08,1.)).xyz; float e=lnEdge(q0), s;
  if(uShN>.5&&e<.44){ vec2 h=normalize(uSunDir.xz+vec2(1e-4)); mat3 M=mat3(uShM0); vec3 u=M*vec3(h.x,0.,h.y)*min(1.25/max(uSunDir.y,.35),2.6), v=M*vec3(-h.y,0.,h.x)*1.25; float a=lnIGN(gl_FragCoord.xy)*6.2831853; s=0.;
    for(int i=0;i<12;i++){ float f=sqrt((float(i)+.5)/12.), b=a+float(i)*2.3999632; s+=textureLod(tSh0,q0+(u*cos(b)+v*sin(b))*f,0.); } s=mix(min(s/12.,lnWallShade(p)),lnSunShadow(p,n),smoothstep(.36,.44,e)); }
  else s=lnSunShadow(p,n);
  if(p.y>300.){ vec2 w=vec2(p.x+uOriginX,p.z); float k=lnNoise(vec2(w.x*.16+.4*lnNoise(w*.5),w.y*.42)+vec2(uTime*.02,0.))*.6+lnNoise(w*vec2(.75,1.3)+4.-uTime*.03)*.4; s*=mix(.30,1.,smoothstep(.34,.62,k)); }
  return s; }
#define lnSunShadow hfSunLand
`;

const CLAD = {
  vPars: 'attribute vec2 aUv; attribute vec4 aFx; varying vec2 vU; varying vec4 vF;', vertex: 'vU=aUv; vF=aFx;',
  fPars: CLEAR + BOUNCE + /* glsl */`
varying vec2 vU; varying vec4 vF;
vec3 hT,hB,hN,hEmit; vec2 hTilt; float hRough,hMetal;
void hfFrame(vec3 n0){ hN=inverseTransformDirection(normalize(n0),viewMatrix); vec3 a=dFdx(vWP),b=dFdy(vWP); vec2 c=dFdx(vU),d=dFdy(vU); vec3 bp=cross(b,hN),ap=cross(hN,a);
  hT=normalize(bp*c.x+ap*d.x+vec3(1e-9)); hB=normalize(bp*c.y+ap*d.y+vec3(1e-9)); }
// a furnished room behind an opening of size s, seen from uv position f (0..1) : cheap parallax interior
vec3 hfRoom(vec2 id,vec2 f,vec2 s,float depth,vec3 V){
  vec3 r=vec3(dot(V,hT),dot(V,hB),max(-dot(V,hN),.04)); vec2 q=f*s;
  float tz=depth/r.z, tx=((r.x>0.?s.x:0.)-q.x)/(r.x>0.?max(r.x,1e-3):min(r.x,-1e-3)), ty=((r.y>0.?s.y:0.)-q.y)/(r.y>0.?max(r.y,1e-3):min(r.y,-1e-3));
  float t=min(tz,min(tx,ty)); vec3 h=vec3(q,0.)+r*t; float far=exp(-h.z/(depth*.9)); float k=lnHash(id+3.7); vec3 c;
  if(t==ty) c=r.y>0.?vec3(1.0,.78,.52)*(.55+1.6*smoothstep(.42,.5,abs(fract(h.z*.5)-.5))):vec3(.30,.19,.11);
  else if(t==tz){ vec2 g=vec2(h.x*1.6,h.y*2.2); float sh=lnHash(floor(g*vec2(3.,1.))+id*7.), u1=h.x/s.x; vec3 wall=mix(vec3(.70,.52,.34),vec3(.50,.40,.33),step(.5,fract(k*7.))); wall*=1.-.35*(1.-smoothstep(.0,.25,h.y/s.y)); wall=mix(wall,vec3(.16,.10,.07),step(abs(u1-.25-.5*fract(k*13.)),.09)*step(h.y,2.3)); wall+=vec3(1.,.72,.42)*.9*exp(-26.*dot(vec2(u1-fract(k*5.),h.y/s.y-.62),vec2(u1-fract(k*5.),h.y/s.y-.62))); c=mix(wall,vec3(.24,.15,.10)*(1.+2.*sh),step(.80,k)*step(.12,fract(g.y))); }
  else c=vec3(.52,.36,.22);
  // standing figures
  float px=(q.x+r.x*2.2/r.z)*1.1, id2=floor(px); float fig=step(.72,lnHash(vec2(id2,id.x*3.+id.y)))*(1.-smoothstep(.12,.17,abs(fract(px)-.5)))*step(q.y+r.y*2.2/r.z,1.5+.3*lnHash(vec2(id2,9.)));
  c=mix(c,vec3(.03),fig*step(2.2,depth)*step(tz*2.2/depth,min(tx,ty)));
  return c*far*(.55+.9*k); }`,
  color: /* glsl */`
{ hfFrame(vNormal); hEmit=vec3(0.); hTilt=vec2(0.); hRough=.62; hMetal=0.; float P=vF.x, dist=distance(cameraPosition,vWP); vec2 u=vU; vec3 V=(vWP-cameraPosition)/dist; vec3 base=diffuseColor.rgb;
  float cloud=lnFbm(u*vec2(.035,.09)+vF.z*7.), grain=lnNoise(u*vec2(1.3,9.));
  if(P<.5){                                   // stone or cast panels: open joints, bevelled edges, rain streaks
    float z=vF.z>.5?.42:1.; vec2 w=vec2(5.4,2.7)*z, c=u/w; c.x+=.37*floor(c.y); vec2 id=floor(c), f=fract(c); float k=lnHash(id), k2=lnHash(id+41.); base*=(.84+.24*k)*(.86+.28*cloud)*(.95+.10*grain);
    float st=lnNoise(vec2(u.x*2.3,u.y*.16+3.))*lnNoise(vec2(u.x*.5+7.,u.y*.1)); base*=1.-.55*smoothstep(.22,.62,st)*(.35+.65*f.y); base*=1.-.38*max(hfLine(c.x,.004),hfLine(c.y,.008)); hRough=.56+.3*k2; hTilt=(vec2(k,k2)-.5)*.022; }
  else if(P<1.5){                             // long ribs
    float w=max(vF.z,.2), x=u.y/w, f=fwidth(x), s=fract(x)-.5; float near=clamp(1.3-f*1.6,0.,1.);
    float k=lnHash(vec2(floor(x),floor(u.x/7.+lnHash(vec2(floor(x),2.))*9.))); base*=mix(.80,1.,near)*(.74+.36*k)*(.70+.6*cloud);
    base*=1.-.70*near*smoothstep(.30,.42,abs(s)); hTilt.y=near*s*1.1; base*=1.-.16*hfLine(u.x/7.,.002); base*=.85+.3*lnNoise(u*vec2(.12,2.4)); hRough=.50; hMetal=.25; }
  else if(P<2.5){                             // long oiled boards, 4 to 8 m by 0.2 m, laid between bronze shadow gaps
    float py=u.y/.2, row=floor(py), L=4.+4.*lnHash(vec2(row,4.)), px=u.x/L+lnHash(vec2(row,8.))*5.; float k=lnHash(vec2(floor(px),row)), g=lnHash(vec2(floor(u.x/9.6),floor(u.y/2.4))+31.), nr=clamp(1.25-fwidth(py)*1.1,0.,1.);
    float fig=lnNoise(vec2(u.x*.9+row*7.,py*1.3))*.6+lnNoise(vec2(u.x*3.7+row*3.,py*4.))*.4; vec3 b0=base; base=mix(vec3(dot(base,vec3(.3,.6,.1))),base,.62)*vec3(1.02,1.,.96);
    base*=(.86+.24*mix(.5,k,.25+.75*nr))*(.88+.2*g)*(.78+.42*cloud)*mix(1.,.84+.3*fig,nr); base=mix(base,base*vec3(1.08,.96,.86),g*.5);
    base*=1.-.34*nr*max(hfLine(py,.05),hfLine(px,.0012)); base*=1.-.45*hfLine(u.y/2.4,.014); base*=1.-.3*hfLine(u.x/9.6,.0022); hTilt=vec2(k-.5,(fract(py)-.5)*.12+(g-.5)*.05)*vec2(.012,1.)*nr+vec2(0.,(g-.5)*.02); hRough=.30+.16*k+.14*cloud; hMetal=.12;
    if(vF.z>.5) hEmit+=base*vec3(1.,.62,.32)*lnArt(vWP)*(.10+1.9*exp(-u.x*u.x/70.)); }   // staves washed by the lamp in the trunk's collar
  else if(P<3.5){                             // punched metal: round holes on a staggered grid, sized by a slow wave
    vec2 g=u/.46; g.x+=.5*mod(floor(g.y),2.); vec2 id=floor(g), f=fract(g)-.5; float wave=.5+.5*sin(id.x*.045+3.*lnNoise(id*.021)+id.y*.031), r=.43*smoothstep(.06,.95,wave*.75+.35*lnNoise(id*.05+4.)-.06), aa=max(length(fwidth(g)),1e-4), hole=(1.-smoothstep(r-aa*.6,r+aa*.6,length(f)))*step(.05,r), avg=3.1416*r*r;
    hole=mix(hole,avg,smoothstep(.45,1.1,aa)); base*=.84+.3*cloud; base*=1.-.3*max(hfLine(u.x/5.52,.0025),hfLine(u.y/2.76,.005)); base*=.92+.16*lnHash(floor(u/vec2(5.52,2.76)));
    base=mix(base,vec3(.028,.022,.018),hole*.93); hEmit+=hole*vec3(1.,.66,.36)*(.05+.35*lnArt(vWP))*step(.6,lnNoise(u*.09)); hRough=.38; hMetal=.35*(1.-hole); }
  else if(P<4.5){                             // pixel facade: deep openings, some of them lit rooms
    vec2 s=vec2(vF.z>0.?vF.z:3.6,4.); vec2 c=u/s, id=floor(c), f=fract(c); float k=lnHash(id+floor(vWP.z*.05)); float wide=step(.62,lnHash(vec2(floor(id.x/2.),id.y)+5.)); if(wide>.5){ id.x=floor(id.x/2.); f.x=fract(c.x*.5); s.x*=2.; }
    vec2 aa=fwidth(c)*vec2(1.-.5*wide,1.); vec2 lo=vec2(.07,.13),hi=vec2(.93,.91); vec2 w=smoothstep(lo-aa,lo+aa,f)*(1.-smoothstep(hi-aa,hi+aa,f)); float open=w.x*w.y*step(.16,k);
    base*=(.84+.26*lnHash(id+17.))*(.8+.4*cloud); base*=1.-.5*max(hfLine(c.y,.01),hfLine(u.x/1.2,.01)); hRough=.48; hMetal=.3;
    vec3 rm=hfRoom(id,(f-lo)/(hi-lo),s*(hi-lo),5.,V); float lit=step(.70,k)*(.42+.58*lnArt(vWP)); vec3 V2=reflect(V,hN);
    base=mix(base,vec3(.030,.034,.036),open); hEmit+=open*rm*(lit*1.1+.05)*(1.-.6*uNight)*mix(vec3(1.),vec3(1.12,.92,.70),uNight); hRough=mix(hRough,.12,open); hMetal=mix(hMetal,0.,open);
    // shade at the head and jamb of the opening
    hTilt+=vec2(0.); base*=1.-.35*w.x*((1.-smoothstep(hi.y,hi.y+aa.y+.05,f.y))-(1.-smoothstep(hi.y-.03,hi.y,f.y))); }
  else if(P<5.5){                             // curtain wall
    vec2 c=u/vec2(1.8,3.6); float k=lnHash(floor(c)); base*=.7+.6*k; float m=max(hfLine(c.x,.018),hfLine(c.y,.012)); hTilt=vec2(k-.5,lnHash(floor(c)+9.)-.5)*.02; base=mix(base,vec3(.20,.17,.15),m); hRough=mix(.09,.4,m); hMetal=mix(.55,.6,m);
    hEmit+=(1.-m)*hfRoom(floor(u/vec2(7.2,3.6)),fract(u/vec2(7.2,3.6)),vec2(7.2,3.6),6.,V)*(.06+.5*step(.5,lnHash(floor(u/vec2(7.2,3.6))+2.))*lnArt(vWP)); }
  else if(P<6.5){                             // big glowing room; vF.z = depth, uv runs over the whole opening
    vec2 s=vec2(max(vF.z,6.),4.2); vec2 c=u/s; float m=max(hfLine(c.x,.006),hfLine(c.y,.035)); hEmit+=hfRoom(floor(c),fract(c),s,7.,V)*(1.05+.7*lnArt(vWP))*(1.-.62*uNight)*mix(vec3(1.),vec3(1.12,.92,.70),uNight)*(1.-m); base=mix(vec3(.05,.04,.035),base*.5,m); hRough=.2; }
  else if(P<7.5){ hEmit+=base*vF.w*(.12+3.5*lnArt(vWP)); }   // light fitting
  else if(P<8.5){                             // fine square grid over ribs (bar flanks)
    vec2 c=u/vec2(.9,.45); float nr=clamp(1.3-fwidth(c.y)*1.5,0.,1.); float k=lnHash(floor(c/vec2(6.,4.)))*.6+lnHash(floor(c))*.4; base*=(.78+.34*k)*(.74+.52*cloud); base*=1.-.42*nr*max(hfLine(c.x,.05),hfLine(c.y,.10)); hTilt=vec2(0.,(fract(c.y)-.5)*.3*nr); hRough=.5; hMetal=.2; }
  else if(P<9.5){                             // fritted inner skin of the south wall: daylight comes through it
    float ln=hfLine(u.x/1.75,.02), big=hfLine(u.x/14.,.006), fl=hfLine(u.y/25.,.0025); float mu=max(dot(V,uSunDir),0.);
    float t=(.80+.30*lnNoise(vec2(u.x*.09,3.))+.14*lnNoise(vec2(u.x*1.9,1.)))*(1.-.30*ln)*(1.-.45*big)*(1.-.35*fl);
    vec3 sk=uSkyAmb*.95+uSunColor*(.060+.07*mu*mu+.30*pow(mu,30.)); vec3 gl=uSunColor*vec3(1.,.78,.42)*.085*exp(-max(vWP.y-317.,0.)/9.)*smoothstep(.35,.8,lnNoise(vec2(u.x*.03,2.)))*(1.-.5*ln); hEmit+=t*vF.w*mix(1.35,.72,smoothstep(.35,.75,uSunDir.y))*mix(sk,vec3(dot(sk,vec3(.3,.6,.1)))*vec3(1.01,1.,.97),.65)+gl+t*lnArt(vWP)*vec3(.05,.045,.04); base=vec3(.06); hRough=.3; }
  else if(P<10.5){                            // paving: half-metre courses with a dark band every eighth
    float PU=u.x, PV=u.y; vec2 cc=vec2(PU,PV/.5); float row=floor(cc.y), band=step(6.5,mod(row,8.)), h=lnHash(vec2(row,3.)); cc.x=cc.x/mix(.62,1.35,h)+h*17.; if(band>.5) cc.x*=.6; float k=lnHash(vec2(floor(cc.x),row)), fw=max(fwidth(PU),fwidth(PV)), nr=clamp(1.25-fw*3.2,0.,1.);
      vec2 e2=min(fract(cc),1.-fract(cc))*vec2(mix(.62,1.35,h),.5); float jn=(1.-smoothstep(.004,.010+fw*1.2,min(e2.x,e2.y)))*clamp(1.4-fw*14.,0.,1.);
    float wear=lnFbm(u*.21+5.), spot=lnNoise(u*2.7)*lnNoise(u*.6+3.);
    base*=mix(.93,.84+.22*k,nr)*(.80+.42*wear); base=mix(base,base*vec3(1.05,.95,.86),step(.7,k)*.6*nr); base*=1.-.62*band*clamp(1.6-fw*1.6,0.,1.); base*=1.-.14*smoothstep(.34,.62,spot); base*=1.-.38*jn; hRough=.68+.16*k*nr+.1*wear; hTilt=(vec2(k,lnHash(vec2(k*91.,row)))-.5)*.012*nr; }
  else {                                      // metal cassettes: every panel its own tone, gloss and tilt; folded edges, dark gaps
    vec2 w=vec2(7.3,1.05), c=u/w; float row=floor(c.y); c.x+=.5*mod(row,2.)+.12*lnHash(vec2(row,3.)); vec2 id=floor(c), f=fract(c); float split=step(.7,lnHash(id+9.)); if(split>.5){ f.x=fract(f.x*2.); id.x+=.5*step(.5,fract(c.x)); }
    float k=lnHash(id*2.), k2=lnHash(id*2.+19.), nr=clamp(1.3-fwidth(c.y)*1.8,0.,1.); vec2 e=min(f,1.-f)*w*vec2(1.-.5*split,1.); float fw=length(fwidth(u)), gap=1.-smoothstep(.018,.04+fw,min(e.x,e.y)), ret=1.-smoothstep(.05,.12+fw,min(e.x,e.y));
    base*=mix(.93,.78+.30*k,.35+.65*nr)*(.82+.34*cloud); base=mix(base,base*vec3(.93,.98,1.06),k2*.6); float run=lnNoise(vec2(u.x*3.1,u.y*.22))*lnNoise(vec2(u.x*.7+4.,u.y*.13+2.)); base*=1.-.42*smoothstep(.25,.6,run)*(.3+.7*f.y);
    base*=1.+.10*ret*nr*(f.y>.5?1.:-1.); base*=1.-.5*gap*max(nr,.2); hTilt=(vec2(k,k2)-.5)*vec2(.05,.035)+vec2(0.,ret*(f.y>.5?.25:-.25)*nr); hRough=.26+.26*k2+.1*cloud; hMetal=.55; }
  if(vF.y>0.){                                // golden moss, in drifts that follow the ribs
    float n=lnFbm(u*vec2(.045,.13)+11.), str=lnNoise(vec2(u.x*.10,u.y*1.7)), fine=lnNoise(u*vec2(4.1,6.3))*.55+lnNoise(u*vec2(11.,17.))*.45, d=smoothstep(.98-vF.y*.72,1.16-vF.y*.72,n*.80+str*.30+fine*.26)*(.55+.45*smoothstep(.25,.6,fine));
    vec3 mc=mix(vec3(.050,.043,.018),mix(vec3(.34,.30,.09),vec3(.17,.19,.06),lnNoise(u*.09+5.)),smoothstep(.35,.95,fine*.7+str*.3)*(.35+.65*lnNoise(u*vec2(.05,.4)))*(.45+1.5*smoothstep(.38,.72,lnNoise(u*vec2(.030,.075)+vec2(2.3,6.1)))));
    base=mix(base,mc,d); hRough=mix(hRough,.95,d); hMetal*=1.-d; hTilt=mix(hTilt,(vec2(lnNoise(u*7.),lnNoise(u*7.+40.))-.5)*1.5,d*clamp(1.-dist/260.,.2,1.)); }
  diffuseColor.rgb=base; }`,
  rough: 'roughnessFactor=hRough; metalnessFactor=hMetal;',
  normal: 'normal=normalize(normal+mat3(viewMatrix)*(hT*hTilt.x+hB*hTilt.y));',
  emissive: 'totalEmissiveRadiance+=hEmit+diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix))*(1.+(vF.x<5.5||vF.x>7.5&&vF.x<8.5||vF.x>10.5?min(vF.w,2.4):0.));',
  final: HAZE,
};

/** field: the ground map of fieldTexture() */
export function materials(field) {
  const T = (n, srgb) => tex(`textures/${n}.webp`, { srgb });
  const clad = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'falls-clad', CLAD);
  const cladCard = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'falls-clad', CLAD);

  // Meadow, earth, gravel path and wet banks. aFx = paved, wet, bare earth, dryness
  const land = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'falls-land', {
    uniforms: { tG: { value: T('grass_albedo', true) }, tGN: { value: T('grass_normal') }, tS: { value: T('gravel_light_albedo', true) }, tSN: { value: T('gravel_light_normal') } },
    vPars: 'attribute vec4 aFx; varying vec4 vF;', vertex: 'vF=aFx;',
    fPars: CLEAR + SUN + SPLASH + BOUNCE + `uniform sampler2D tG,tGN,tS,tSN; varying vec4 vF; float lWet,lPv,lRg; vec3 lUp;
      // paving courses bend with the contour lines: a coordinate that is constant along every step of the ground
      vec2 courses(float s,float z){ float a=(s-75.)/17., b=(s+96.)/26., f=35.5+1.6*sin(s*.05)+9.*exp(-a*a)+6.*exp(-b*b)+21.*smoothstep(142.,160.,s);
        return vec2(z<f?z-(f-35.5)*clamp((z-4.)/(f-4.),0.,1.):35.5+(z-f)/(72.5+2.*sin(s*.033+1.)-f)*37., f-z); }`,
    color: /* glsl */`{ vec2 q=vWP.xz; float X=vWP.x+uOriginX, dist=distance(cameraPosition,vWP); vec2 w=vec2(X,vWP.z); float n1=lnFbm(w*.11), n2=lnFbm(w*.031+9.), n3=lnNoise(w*1.7), n4=lnFbm(w*.55+21.);
      vec3 g=mix(texture2D(tG,q*.5).rgb,texture2D(tG,q*.1).rgb,.5), s=mix(texture2D(tS,q*.8).rgb,texture2D(tS,q*.2).rgb,.4)/.29;
      // trodden earth with litter; straw and olive sward over it
      vec3 earth=mix(vec3(.130,.088,.052),vec3(.235,.165,.098),n4)*s; earth=mix(earth,vec3(.34,.25,.14),.55*smoothstep(.66,.80,lnNoise(w*7.3)*.6+lnNoise(w*vec2(15.,11.))*.4));
      float gl=dot(g,vec3(.4,.5,.1))/.135; vec3 straw=mix(vec3(.25,.19,.095),vec3(.42,.325,.17),n4)*gl, olive=mix(vec3(.066,.080,.026),vec3(.135,.150,.052),n4)*gl;
      float bl=lnNoise(w*vec2(23.,9.)+n4*4.)*.6+lnNoise(w*vec2(9.,27.))*.4; olive*=.55+.95*bl; straw*=.7+.6*bl;   // blades, seen as streaks between the real ones
      vec3 c=mix(olive,straw*vec3(.86,.95,.95),clamp(vF.w-.20+(n1-.5)*1.1,0.,.8)); float bare=smoothstep(.60,.84,n1*.8+vF.z*.75+(n3-.5)*.22); c=mix(c,earth,bare); c*=.62+.72*n2;
      // promenade: courses of half-metre stone that follow the contours, a dark band with a drain slot every eighth
      vec2 cr=courses(X-5740.,vWP.z); float PU=X, PV=cr.x; vec2 cc=vec2(PU,PV/.5); float row=floor(cc.y), band=step(6.5,mod(row,8.)), h=lnHash(vec2(row,3.)); cc.x=cc.x/mix(.62,1.35,h)+h*17.; if(band>.5) cc.x*=.6; float k=lnHash(vec2(floor(cc.x),row)), fw=max(fwidth(PU),fwidth(PV)), nr=clamp(1.25-fw*3.2,0.,1.);
      vec2 e2=min(fract(cc),1.-fract(cc))*vec2(mix(.62,1.35,h),.5); float jn=(1.-smoothstep(.004,.010+fw*1.2,min(e2.x,e2.y)))*clamp(1.4-fw*14.,0.,1.);
      vec3 pv=vec3(.400,.380,.348)*mix(.93,.82+.24*k,nr)*(.70+.56*n2)*(.85+.3*n4); pv*=mix(vec3(1.),k>.86?vec3(1.22,1.17,1.08):k<.2?vec3(.76,.77,.79):vec3(1.),nr*.9); float bnd=band*clamp(1.6-fw*1.6,0.,1.); pv=mix(pv,vec3(.155,.142,.128)*(.8+.4*k),bnd*.88);
      float strip=(1.-smoothstep(.58,.62+fw,cr.y))*step(-.02,cr.y); pv=mix(pv,vec3(.20,.18,.155)*(.85+.3*k),strip*.8); pv*=1.-.40*jn; pv*=1.-.75*bnd*(1.-smoothstep(.018,.026+fw,abs(fract(cc.y)-.5)*.5))*clamp(1.3-fw*10.,0.,1.);
      pv*=1.-.16*smoothstep(.45,.75,lnNoise(w*2.3)*.6+lnNoise(w*7.1)*.4);
      float e=smoothstep(.40,.62,vF.x+(n3-.5)*.42*(1.-abs(vF.x*2.-1.))+(n4-.5)*.3*(1.-abs(vF.x*2.-1.))); pv=mix(pv,earth*1.5,.5*smoothstep(.45,.75,n4)*(1.-smoothstep(.6,1.,vF.x))); c=mix(c,pv,e); lPv=e; lRg=mix(.95,.70+.16*k*nr+.1*n4,e);
      lWet=smoothstep(.25,.8,vF.y+(n1-.5)*.7); { vec3 ld=hfLand(vec2(X-5740.,vWP.z),0.); lWet=max(lWet,step(300.,vWP.y)*e*smoothstep(.40,.62,lnFbm(w*.28+3.)+.55*(1.-smoothstep(4.,15.,ld.z))-.22)*(1.-smoothstep(9.,24.,ld.z))); } c*=mix(1.,.36,lWet); diffuseColor.rgb=c*vColor.rgb;
      lUp=mix(mix(texture2D(tGN,q*.5).xyz,texture2D(tSN,q*.8).xyz,max(vF.z,bare)),vec3(.5,.5,1.),e*.85)*2.-1.; }`,
    rough: 'roughnessFactor=mix(lRg,.16,lWet);',
    normal: 'normal=normalize(normal+mat3(viewMatrix)*vec3(lUp.x,0.,lUp.y)*.85*(1.-.6*lWet)*clamp(1.-distance(cameraPosition,vWP)/160.,0.,1.));',
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,normalize(inverseTransformDirection(normal,viewMatrix)+vec3(0.,0.,.75)))*(1.+1.5*smoothstep(46.,74.,vWP.z)*vec3(1.12,.96,.70));',   // the open southern wall throws light far in
    final: HAZE });

  // Bedded, fractured stone. Wetness comes from the ground map, so only stones that stand in water shine.
  const FLD = `vec2(${FIELD.s0}.,${FIELD.z0}.)`, rock = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }), 'falls-rock', {
    uniforms: { tS: { value: T('concrete_light_albedo', true) }, tSN: { value: T('gravel_light_normal') }, tF: { value: field } },
    fPars: CLEAR + BOUNCE + 'uniform sampler2D tS,tSN,tF; float rW; vec3 rN;',
    color: /* glsl */`{ rN=inverseTransformDirection(normalize(vNormal),viewMatrix); vec3 a=pow(abs(rN),vec3(4.)); a/=a.x+a.y+a.z; vec3 p=vec3(vWP.x+uOriginX,vWP.yz);
      float t=dot(texture2D(tS,p.zy*.35).rgb*a.x+texture2D(tS,p.xz*.35).rgb*a.y+texture2D(tS,p.xy*.35).rgb*a.z,vec3(.8)); float bed=p.y*3.1+lnNoise(p.xz*.6)*2.2+p.x*.22, str=lnNoise(vec2(bed,p.x*.2)), fine=lnNoise(vec2(bed*5.,dot(p.xz,vec2(.7)))), n=lnFbm(p.xz*.5+p.y*.3), sp=lnNoise(p.xz*9.+p.y*7.)*lnNoise(p.xz*3.1+p.y*5.);
      vec4 F=texelFetch(tF,ivec2(clamp((vec2(p.x-5740.,p.z)-${FLD})*2.+.5,vec2(0.),vec2(${FIELD.w - 1}.,${FIELD.h - 1}.))),0); rW=clamp(F.z*1.6+(n-.5)*.5,0.,1.)*(1.-smoothstep(.2,1.5,p.y-F.x))*step(300.,p.y);
      vec3 c=mix(vec3(.29,.245,.195),vec3(.43,.345,.25),str)*(.55+.55*t)*(.78+.4*fine); c=mix(c,vec3(.40,.24,.13),.4*smoothstep(.55,.8,n)); c=mix(c,vec3(.50,.48,.42),.5*smoothstep(.36,.6,sp)); c*=1.-.45*smoothstep(.42,.5,abs(fract(bed*.5)-.5))*(1.-a.y)*lnNoise(p.xz*.9+4.);
      float moss=smoothstep(.62,.95,rN.y*.8+(n-.5)*1.1+.12*lnNoise(p.xz*6.)); c=mix(c,mix(vec3(.055,.056,.018),vec3(.19,.16,.052),lnNoise(p.xz*13.)),moss*.85); c*=mix(.50,1.,smoothstep(-.05,.5,p.y-F.x+step(p.y,300.)*9.)); diffuseColor.rgb*=c*mix(1.,.42,rW); }`,
    rough: 'roughnessFactor=mix(.96,.2,rW);',
    normal: '{ vec3 p=vWP; vec3 q=abs(rN); vec2 uvn=q.y>.6?p.xz:q.x>q.z?p.zy:p.xy; vec3 t=texture2D(tSN,uvn*.42).xyz*2.-1., t2=texture2D(tSN,uvn*1.7).xyz*2.-1.; t.xy+=t2.xy*.6*clamp(1.-distance(cameraPosition,vWP)/30.,0.,1.); vec3 w=q.y>.6?vec3(t.x,0.,t.y):q.x>q.z?vec3(0.,t.y,t.x):vec3(t.x,t.y,0.); normal=normalize(normal+mat3(viewMatrix)*w*1.0*(1.-.6*rW)); }', final: HAZE,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix));',
  });

  /*
   * Clear dark water. aFx = still 1 / running 0, foam, ripple, depth. Running water is mapped by metres across and
   * seconds travelled, so ripples and foam ride the current without shearing. Reflections come from the mirror
   * picture over the big pool (uMir), otherwise from the canyon model.
   */
  const mirror = { tMir: { value: null }, uMir: { value: 0 }, uMirM: { value: new THREE.Matrix4() } };
  const water = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .1, metalness: 0 }), 'falls-water', {
    uniforms: { tW: { value: tex('water/water_normal.webp') }, ...mirror },
    vPars: 'attribute vec4 aFx; attribute vec2 aUv; varying vec4 vF; varying vec2 vU;', vertex: 'vF=aFx; vU=aUv;',
    fPars: CLEAR + SPLASH + BOUNCE + 'uniform sampler2D tW,tMir; uniform float uMir; uniform mat4 uMirM; varying vec4 vF; varying vec2 vU; float wFoam,wBas; vec3 wN,wLd;',
    color: /* glsl */`{ vec2 w=vec2(vWP.x+uOriginX,vWP.z), q=vF.x>.5?w*1.3:vec2(vU.x*1.5,(vU.y-uTime)*1.25); float fw=fwidth(vF.x>.5?w.x:vU.x)*6., nr=clamp(1.2-fw,0.,1.);
      float n=lnFbm(q), m=lnNoise(q*vec2(3.7,2.1)+n*2.), f2=mix(.5,lnNoise(q*vec2(9.,4.2)+3.),nr), v=n*.5+m*.3+f2*.2; float F=clamp(vF.y,0.,1.2);
      wBas=step(.5,vF.x)*step(vF.x,1.5)*step(${(WATER + .3).toFixed(2)},vWP.y); wLd=vF.x>.5&&vF.x<1.5&&vWP.y>300.?hfLand(vec2(w.x-5740.,w.y),step(${(WATER + .3).toFixed(2)},vWP.y)):vec3(1.,0.,99.);
      F=max(F,1.1*(1.-smoothstep(.4,3.4,wLd.z+(n-.5)*3.)));   // a ring of foam round the foot of every fall
      F=max(F,.92*wBas*(1.-smoothstep(.05,1.25,vU.y+(n-.5)*.5+(m-.5)*.35+(f2-.5)*.9))); if(vF.x>1.5){ float l=length(vU)+(n-.5)*2.2, e=vF.w<0.?abs(l+vF.w)-.5:l-vF.w; F=max(F,1.05*(1.-smoothstep(-.6,1.9,e))); }
      wFoam=smoothstep(.98-F*.86,1.22-F*.72,v+.18*F)*(.55+.45*smoothstep(.3,.7,f2)); wFoam=max(wFoam,.75*smoothstep(.55,.85,F)*(.35+.65*v)); wFoam=clamp(wFoam*step(.02,F),0.,1.); float lace=mix(.5,lnNoise(q*vec2(19.,17.)+n*6.+uTime*.3),clamp(1.3-fw*2.,0.,1.)); wFoam*=mix(1.,.40+.45*smoothstep(.25,.60,f2)+.30*smoothstep(.3,.75,lace),wBas);   // foam is a net of bubbles, not paint
      float la=fwidth(vU.x); wFoam=max(wFoam,wBas*(1.-smoothstep(.20,.32+la,vU.x+.10*(m-.5)))*(.62+.38*f2));   // the lip of each basin: water thin and white over pale stone
      if(vF.x<.5) wFoam=max(wFoam,1.-smoothstep(.27,.36+.10*m,vU.y));

      float bed=lnFbm(w*.9+.15*sin(uTime*.8+w.yx*2.)); vec3 body=mix(vec3(.062,.074,.062)*(.6+.8*bed),vec3(.014,.032,.031),smoothstep(.05,.8,vF.w)); body=mix(body,vec3(.030,.050,.049)*(.55+.9*bed),wBas); if(vF.x>1.5) body=mix(vec3(.004,.012,.013),vec3(.009,.025,.025),bed); if(vF.x<.5) wFoam*=.8; diffuseColor.rgb=mix(body,vF.x<.5?vec3(.48,.51,.52):vec3(.62,.65,.65),wFoam); }`,
    rough: 'roughnessFactor=mix(.09,.8,wFoam);',
    normal: /* glsl */`{ vec2 w=vWP.xz; vec2 a,b; if(vF.x>.5){ a=texture2D(tW,w*.05+vec2(uTime*.006,uTime*.004)).xy; b=texture2D(tW,w*.2-vec2(uTime*.010,-uTime*.007)).xy; } else { float t=vU.y-uTime; a=texture2D(tW,vec2(vU.x*.16,t*.13)).xy; b=texture2D(tW,vec2(vU.x*.43+.3,t*.36)).xy; }
      float d=distance(cameraPosition,vWP), amp=vF.x>.5?(.012+.05*vF.z)*(1.+9.*vF.y):.10+.55*vF.z; amp*=1./(1.+d*.012); vec2 k=(a+b-1.)*amp;
      if(vF.x>.5&&vF.x<1.5){ float d1=1.-smoothstep(12.,60.,d), d2=1.-smoothstep(4.,26.,d);   // wind ripples a hand to a metre long; they break long reflections into glints
        k=k*mix(1.,.6,wBas)+((texture2D(tW,w*.62+vec2(uTime*.05,-uTime*.03)).xy-.5)*d1*.16+(texture2D(tW,vec2(-w.y,w.x)*1.55+vec2(uTime*.09,uTime*.04)).xy-.5)*d2*.13)*mix(.30,2.1,wBas); }
      if(vF.x>1.5){ float l=length(vU), s=1.-smoothstep(.12,.5,fwidth(l)); k+=vU/max(l,.1)*sin(l*3.1-uTime*5.2+2.*lnNoise(vU*.4))*exp(-l*.07)*.075*s; k+=(texture2D(tW,w*.33+vec2(uTime*.03,0.)).xy-.5)*.13+(texture2D(tW,w*.09-vec2(0.,uTime*.012)).xy-.5)*.12; }
      if(vF.x>.5&&vF.x<1.5&&vWP.y>300.){ vec3 ld=wLd; float l=ld.z, br=.65+.7*lnNoise(w*.45), aa=1.-smoothstep(.14,.6,fwidth(l));   // rings run out from the foot of every fall
        k+=ld.xy*(sin(l*3.4-uTime*6.5+br*2.)*.6+sin(l*6.1-uTime*9.+br*5.)*.4)*exp(-l*.16)*smoothstep(0.,1.2,l)*.20*br*aa; }
      normal=normalize(normal+mat3(viewMatrix)*vec3(k.x,0.,k.y)); wN=inverseTransformDirection(normal,viewMatrix); }`,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,vec3(0.,1.,0.));',
    final: /* glsl */`{ vec3 V=normalize(vWP-cameraPosition), R=reflect(V,wN); R.y=abs(R.y)+.01; float c=max(-dot(V,wN),0.), F=vF.x>1.5?.06+.94*pow(max(1.-c,0.),3.):.02+.98*pow(max(1.-c,0.),5.);
      vec3 rf=lnEnvR(vWP,R,vF.x>1.5?.15:.30,min(lineSky(R),vec3(1.6))); float near=(1.-smoothstep(314.,330.,vWP.y))*smoothstep(300.,312.,vWP.y); rf=mix(rf,hfAir(vWP,R)*1.3,.45*near);
      if(uMir>0.&&vF.x>.5&&abs(vWP.y-WLEV)<7.){ vec4 q=uMirM*vec4(vWP.x,2.*WLEV-vWP.y,vWP.z,1.);   // basins above the pool borrow its picture: right for anything far away
      vec2 u=q.xy/q.w+wN.xz*vec2(.55,.9); vec4 mi=texture2D(tMir,clamp(u,.002,.998)); rf=mix(rf,mi.rgb/clamp(mi.a+.15,.5,1.),uMir*smoothstep(.25,.6,mi.a)*(1.-.55*wBas)); }
      if(vF.x>1.5) rf=mix(rf,hfAir(vWP,R)*.62+uSkyAmb*.10,.85*smoothstep(.83,.99,abs(R.x)+.022*(lnNoise(vWP.xz*vec2(.9,.35)+uTime*.2)-.5)));   // from a dish the eye looks along the canyon: its bright end lies on the water
      if(vF.x<.5) rf*=.45;
      if(vF.x<1.5) rf*=1./(1.+dot(rf,vec3(.3,.6,.1))*mix(.25,5.2,smoothstep(.1,1.,vWP.y-WLEV)));   // the glazed south wall must not turn the upper basins white
      if(vF.x<1.5){ float lu=dot(rf,vec3(.3,.6,.1)); rf=mix(rf,vec3(lu)*vec3(.98,1.,1.02),.65*smoothstep(.08,.5,lu)); rf*=1./(1.+max(lu-.22,0.)*mix(.7,2.6,smoothstep(.1,1.,vWP.y-WLEV))); }   // a low sun behind the glazed wall gives a sheen, not a bar of gold
      rf=mix(rf,vec3(dot(rf,vec3(.3,.6,.1)))*vec3(.91,1.,1.07)+uSkyAmb*vec3(.06,.07,.075),.75*wBas);   // the upper basins look up at cool sky, not at the lamps
      rf=min(rf,vec3(3.2)); rf*=1.-.68*(1.-uMir)*near;   // without the picture the open sky would win everywhere
      gl_FragColor.rgb=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse+totalEmissiveRadiance)*(1.-F)+rf*F*(1.-wFoam)+min(reflectedLight.directSpecular,vec3(vF.x>1.5?3.:mix(.7,.07,smoothstep(.1,1.,vWP.y-WLEV)))); }`.replaceAll('WLEV', WATER.toFixed(2)) + HAZE,
  });

  const lit = CLEAR + /* glsl */`
    vec3 airLight(vec3 p,vec3 V){ float mu=max(dot(V,uSunDir),0.);
      vec3 c=uSkyAmb*(.35+.55*lnSkyVis(p))+uSunColor*(.045+.05*mu*mu+.10*pow(mu,10.)); return mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.985,1.,1.03),.8)*lnInside(p)+lnArt(p)*vec3(.16,.13,.10); }`;
  // Falling water. uv.x across 0..1, uv.y metres fallen, aFx = width, seed, density, total drop
  const fall = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aFx; varying vec4 vF; varying vec2 vUv; varying vec3 vP; uniform float uTime;
      void main(){ vUv=uv; vF=aFx; vec3 p=position; float s=sqrt(uv.y); p.z+=sin(uTime*1.7+uv.y*.35+aFx.y)*.03*s; p.x+=sin(uTime*1.1+uv.y*.22+aFx.y*2.)*.04*s; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: lit + /* glsl */`varying vec4 vF; varying vec2 vUv; varying vec3 vP;
      void main(){ float d=vUv.y, x=(vUv.x-.5)*vF.x+vF.y*9.; vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist;
        // r = seconds of fall: noise in r moves with the water and lengthens as it speeds up. One sheet: lumps, ropes and drops all come from
        // the same thickness, which thins out and tears lower down
        float r=(sqrt(d/4.9+.03)-uTime)*3.1, fx=fwidth(x), run=clamp(d/min(vF.w,60.),0.,1.), loose=smoothstep(0.,46.,d), brief=step(vF.w,8.);
        float w1=x+.5*lnNoise(vec2(x*.5,r*.35)), a=lnFbm(vec2(w1*.85,r*.95)), rope=lnNoise(vec2(w1*.80+vF.y*5.,r*.13));
        float b=lnNoise(vec2(w1*3.1+a*1.8,r*2.1)), st=mix(.5,lnNoise(vec2(w1*7.3+a,r*.55)),clamp(1.4-fx*7.,0.,1.)), c=mix(.5,lnNoise(vec2(x*11.+b*2.,r*4.)),clamp(1.6-fx*8.,0.,1.)), e=mix(.5,lnNoise(vec2(x*26.,r*9.)),clamp(1.6-fx*18.,0.,1.));
        float v=a*.36+b*.22+st*.17+c*.16+e*.12-.015+(rope-.5)*mix(.10,.42,run);
        float lo=mix(.16,.33,loose)+.08*brief, body=smoothstep(lo+.15,lo+.33,v), veil=smoothstep(lo-.10,lo+.14,v);
        float ed=min(vUv.x,1.-vUv.x)*min(vF.x,6.), fray=.15+(.25+1.1*run)*lnNoise(vec2(vUv.x>.5?3.:7.,r*.7+vF.y)); float edge=smoothstep(0.,fray,ed+(b-.5)*.5*run);
        float rag=run*step(vF.w,200.); body*=1.-.7*rag; veil*=1.-.45*rag;
        float al=edge*(veil*mix(.50,.36,loose)+body*.50)*min(vF.z*1.05,1.); al*=smoothstep(0.,.35,d+.12); if(vF.w>200.) al*=.10+.90*exp(-d/95.);   // at the foot it runs into the spray
        vec3 L=airLight(vP,V)+uSunColor*lnSunTap(vP)*lnGlassSun(vP)*.05; L*=1./(1.+.55*dot(L,vec3(.3,.6,.1))); vec3 col=L*mix(vec3(.34,.39,.43),vec3(.95,.96,.95),clamp(body*(.35+.65*c+.35*b),0.,1.))*(.86+.28*a);
        gl_FragColor=vec4(lnHaze(col,vP,dist),clamp(al,0.,.97)); }` });

  /*
   * Grass that follows the visitor. Each clump owns a cell of a square that wraps round the camera; its height and
   * whether it grows come from the ground map, so nothing is stored per plant. uR = half-width of the square.
   */
  const grass = (R, tall) => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, side: THREE.DoubleSide }); return patch(m, 'falls-grass', {
    uniforms: { tF: { value: field }, uR: { value: R }, uTall: { value: tall } },
    vPars: /* glsl */`attribute vec4 aCell; uniform highp sampler2D tF; uniform float uR,uTall,uTime,uOriginX; uniform vec3 uWind; varying vec4 vG; varying vec3 vGN;
      float gh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1.,0.)),f.x),mix(gh(i+vec2(0.,1.)),gh(i+vec2(1.,1.)),f.x),f.y); }
      vec4 gf(vec2 g){ vec2 q=clamp((g-${FLD})*2.,vec2(0.),vec2(${FIELD.w - 2}.,${FIELD.h - 2}.)); ivec2 i=ivec2(floor(q)); vec2 f=fract(q); return mix(mix(texelFetch(tF,i,0),texelFetch(tF,i+ivec2(1,0),0),f.x),mix(texelFetch(tF,i+ivec2(0,1),0),texelFetch(tF,i+ivec2(1,1),0),f.x),f.y)*vec4(0.,1.,1.,1.)+vec4(texelFetch(tF,ivec2(floor(q+.5)),0).x,0.,0.,0.); }`,
    vertex: /* glsl */`{ vec2 S=vec2(cameraPosition.x+uOriginX-5740.,cameraPosition.z), H=vec2(uR,min(uR,19.5)), O=vec2(S.x,clamp(S.y,35.5+min(uR,19.),75.-min(uR,19.))), g=aCell.xy*2.*H; g=O+mod(g-O+H,2.*H)-H;   // the planted steps lie between z = 37 and 75
       vec4 F=gf(g); float r=distance(g,S);
      float n=gn(g*.16+7.), n2=gn(g*.55+31.), in_=step(-209.5,g.x)*step(g.x,209.5)*step(15.,g.y)*step(g.y,96.4);
      float on=in_*step(aCell.z,F.y*(.85+.6*smoothstep(.25,.75,n*.65+n2*.35)))*step(300.,F.x); float sz=on*(1.-smoothstep(uR*.72,uR*.99,r+aCell.w*4.))*uTall*(.42+.85*n*n+.35*aCell.w)*(.55+.45*F.y);
      float a=aCell.w*6.283, c=cos(a), s=sin(a); vec3 p=vec3(c*position.x+s*position.z,position.y,c*position.z-s*position.x)*vec3(max(sz,.35*on),sz,max(sz,.35*on));
      float sp=clamp(length(uWind.xz)/20.,0.,1.6)*.5, gu=sin(uTime*1.6+g.x*.31+g.y*.23)+.5*sin(uTime*3.1+g.x*.9); p.xz+=normalize(uWind.xz+1e-4)*uv.y*uv.y*sz*(.05+.22*sp)*(gu*.5+.6);
      transformed=on>0.?vec3(g.x+5740.-uOriginX,F.x-.05,g.y)+p:vec3(0.,-1e4,0.); vG=vec4(uv.x,uv.y,clamp(F.w+(n-.5)*.9,0.,1.),n2); vGN=normalize(vec3(c*normal.x+s*normal.z,1.,c*normal.z-s*normal.x)); }`,
    fPars: CLEAR + BOUNCE + 'varying vec4 vG; varying vec3 vGN;',
    color: /* glsl */`{ vec3 c=mix(vec3(.085,.115,.036),vec3(.40,.345,.165),smoothstep(.12,.90,vG.z+(vG.x-.5)*.6)); c=mix(c,vec3(.55,.45,.26),step(.88,vG.x)*.7); c*=mix(.42,1.35,smoothstep(0.,.8,vG.y))*(.8+.4*vG.w); diffuseColor.rgb=c; }`,
    normal: 'normal=normalize(mat3(viewMatrix)*vGN);',
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,normalize(vGN+vec3(0.,0.,.75)))*(1.+1.5*smoothstep(46.,74.,vWP.z)*vec3(1.12,.96,.70));',
    final: '{ vec3 V=normalize(vWP-cameraPosition); gl_FragColor.rgb+=diffuseColor.rgb*vec3(1.2,1.1,.6)*directLight.color*(.10+.55*pow(max(dot(V,uSunDir),0.),3.))*RECIPROCAL_PI*vG.y; }' + HAZE,
  }); };

  // Spray and hanging mist: camera-facing cards. instanceColor = (opacity, warmth, drift)
  const mist = shaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; varying vec3 vP,vI; varying float vS; uniform float uTime;
      void main(){ vUv=uv; vI=instanceColor; vec3 c=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float sx=length(instanceMatrix[0].xyz), sy=length(instanceMatrix[1].xyz); vS=instanceMatrix[3].x*.13+instanceMatrix[3].z*.7;
        c.y+=sin(uTime*.13+vS)*sy*.05; vec3 f=normalize(cameraPosition-c), r=normalize(cross(vec3(0.,1.,0.),f)), u=cross(f,r); vP=c+r*position.x*sx+u*position.y*sy; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: lit + /* glsl */`varying vec2 vUv; varying vec3 vP,vI; varying float vS;
      void main(){ vec2 p=vUv-.5; float d=length(p)*2.; vec2 q=p*3.2+vec2(vS,uTime*.045*(1.+vI.z*4.)+vS*2.); float n=.62*lnNoise(q)+.34*lnNoise(q*2.3+17.); float a=(1.-smoothstep(.12,1.,d+(n-.5)*.7)); float dist=distance(cameraPosition,vP); vec3 V=(vP-cameraPosition)/dist;
        if(vI.z>.9){   // spray at the foot of a fall: a low broken crown of jets and drops that fades upwards
          float hh=vUv.y, x=p.x*6.+vS*5., t=uTime*1.5, j=lnNoise(vec2(x*2.1,hh*1.6-t))*.55+lnNoise(vec2(x*5.3+3.,hh*3.7-t*1.7))*.45, d2=lnNoise(vec2(x*17.,hh*13.-t*4.))*lnNoise(vec2(x*31.+5.,hh*23.-t*6.));
          float side=(1.-smoothstep(.12,.5,abs(p.x)+(j-.5)*.18)), top=(1.-smoothstep(j*.35,j*1.15,hh)), foot=smoothstep(0.,.10,hh); a=side*foot*(top*(.20+.65*j*j)*(1.-.55*hh)+1.5*smoothstep(.26,.48,d2)*(1.-smoothstep(.15,1.,hh))*(1.-smoothstep(.05,.12,fwidth(p.x)*5.))); n=.6; }
        a*=vI.x*(.45+.9*n)*smoothstep(4.,30.,dist); vec3 c=airLight(vP,V)*mix(vec3(1.02,1.02,1.),vec3(1.3,1.0,.70),vI.y); gl_FragColor=vec4(lnHaze(c,vP,dist),a); }` });

  return {
    clad, glow: { material: cladCard, cast: false, receive: false }, land: { material: land, cast: false }, rock, water: { material: water, cast: false }, mirror, grass, fall: { material: fall, cast: false, receive: false, order: 4 },
    mist: { material: mist, cast: false, receive: false, order: 6 },
  };
}

/** Greenery's leaf material with this district's bounce light added. */
export function leafLight(src) {
  const m = src.clone(), base = src.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { base.call(src, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + CLEAR + BOUNCE).replace('#include <fog_fragment>', 'gl_FragColor.rgb+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,vec3(.0,.35,.35))*1.2;\n#include <fog_fragment>\ngl_FragColor.rgb=hfHaze(gl_FragColor.rgb,vWP,distance(cameraPosition,vWP));'); };
  m.customProgramCacheKey = () => 'ln:falls-leaf:' + src.customProgramCacheKey(); return m;
}
