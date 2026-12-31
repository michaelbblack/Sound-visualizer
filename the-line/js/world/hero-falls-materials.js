// Waterfall terraces: materials. One 'clad' shader draws every architectural
// finish; the others are ground, rock, still and falling water, and mist.
import * as THREE from 'three';
import { patch, shaderMaterial } from '../core/shared.js';
import { tex } from '../core/assets.js';

// Light that three's sun and sky do not carry here: the translucent southern
// skin, sunlit ground glowing up onto the soffits, and the pale north wall.
// Returns irradiance. It scales with the real sun and sky, so it dies at night.
export const BOUNCE = /* glsl */`
vec3 hfBounce(vec3 p, vec3 n){
  float under=smoothstep(296.,312.,p.y)*smoothstep(402.,372.,p.y), hall=smoothstep(8.,30.,p.z);
  vec3 skin=(uSkyAmb*1.5+uSunColor*vec3(1.,.93,.80)*.24)*max(.22+.78*n.z,0.)*exp(-max(97.5-p.z,0.)/42.)*mix(.45,1.,under)*step(0.,p.z);
  vec3 ground=uSunColor*vec3(1.,.70,.42)*.135*max(.30-.70*n.y,0.)*hall*under*(.62+.5*smoothstep(.35,.75,lnNoise(p.xz*.045+7.)))*exp(-max(p.y-318.,0.)/60.)*(.55+.45*smoothstep(110.,-30.,p.x+uOriginX-5740.));
  float slot=smoothstep(62.,20.,abs(p.z));
  vec3 slotE=(uSkyAmb*vec3(1.05,1.,.95)*1.0+uSunColor*vec3(.97,.95,.93)*.115)*max(.34+.40*n.x-.45*n.z*sign(p.z)+.42*n.y,0.)*slot*(.16+.84*exp(-max(500.-p.y,0.)/190.));
  vec3 q=vec3(p.x+uOriginX-5740.,p.yz)-vec3(84.,350.,52.), q2=vec3(p.x+uOriginX-5740.,p.yz)-vec3(38.,346.,30.);   // glare off the falls and the wet terrace, caught by the undersides
  vec3 glare=uSunColor*vec3(1.,.74,.48)*max(.15-.85*n.y,0.)*(.16*exp(-dot(q,q)/420.)+.13*exp(-dot(q2,q2)/260.));
  vec3 e=skin+ground+slotE+glare; return mix(e,vec3(dot(e,vec3(.3,.6,.1)))*vec3(1.03,1.,.96),.48)*mix(1.45,1.9,smoothstep(350.,322.,p.y)*smoothstep(280.,300.,p.y))*lnInside(p); }
float hfLine(float x,float w){ float f=fwidth(x),e=abs(fract(x-.5)-.5); return (1.-smoothstep(w,w+f*1.3,e))*clamp(1.4-f*1.8,0.,1.); }
vec3 hfAir(vec3 p,vec3 V){ float mu=max(dot(V,uSunDir),0.); vec3 c=uSkyAmb*(.35+.55*lnSkyVis(p))+uSunColor*(.045+.05*mu*mu+.10*pow(mu,10.)); return mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.985,1.,1.03),.8)*lnInside(p)+lnArt(p)*vec3(.16,.13,.10); }
// spray hangs in the whole district: extra lit haze that builds up over the first few hundred metres
vec3 hfHaze(vec3 c,vec3 p,float d){ vec3 V=(p-cameraPosition)/max(d,.01); float in_=smoothstep(56.,14.,abs(p.z)); float k=(1.-exp(-max(d-mix(78.,74.,in_),0.)/mix(520.,390.,in_)))*(.75+.5*lnNoise(p.xy*.03+p.z*.02+uTime*.01))*uInside*(1.-.75*uNight)*smoothstep(-40.,60.,p.y); return mix(c,hfAir(p,V)*mix(vec3(2.0,1.78,1.5),vec3(3.1),in_),clamp(k,.028*smoothstep(8.,40.,d)*uInside,.75)); }
`;

const HAZE = 'gl_FragColor.rgb=hfHaze(gl_FragColor.rgb,vWP,distance(cameraPosition,vWP));';
export { HAZE };

const CLAD = {
  vPars: 'attribute vec2 aUv; attribute vec4 aFx; varying vec2 vU; varying vec4 vF;', vertex: 'vU=aUv; vF=aFx;',
  fPars: BOUNCE + /* glsl */`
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
  else if(t==tz){ vec2 g=vec2(h.x*1.6,h.y*2.2); float sh=lnHash(floor(g*vec2(3.,1.))+id*7.); c=mix(vec3(.62,.44,.27),vec3(.24,.15,.10)*(1.+2.*sh),step(.35,k)*step(.12,fract(g.y))); }
  else c=vec3(.52,.36,.22);
  // standing figures
  float px=(q.x+r.x*2.2/r.z)*1.1, id2=floor(px); float fig=step(.72,lnHash(vec2(id2,id.x*3.+id.y)))*smoothstep(.17,.12,abs(fract(px)-.5))*step(q.y+r.y*2.2/r.z,1.5+.3*lnHash(vec2(id2,9.)));
  c=mix(c,vec3(.03),fig*step(2.2,depth)*step(tz*2.2/depth,min(tx,ty)));
  return c*far*(.55+.9*k); }`,
  color: /* glsl */`
{ hfFrame(vNormal); hEmit=vec3(0.); hTilt=vec2(0.); hRough=.62; hMetal=0.; float P=vF.x, dist=distance(cameraPosition,vWP); vec2 u=vU; vec3 V=(vWP-cameraPosition)/dist; vec3 base=diffuseColor.rgb;
  float cloud=lnFbm(u*vec2(.035,.09)+vF.z*7.), grain=lnNoise(u*vec2(1.3,9.));
  if(P<.5){                                   // stone or cast panels, open joints
    vec2 c=u/vec2(5.4,2.7); c.x+=.37*floor(c.y); float k=lnHash(floor(c)); base*=(.93+.10*k)*(.86+.28*cloud)*(.95+.10*grain); base*=1.-(vF.z>0.?.05:.22)*max(hfLine(c.x,.003),hfLine(c.y,.006)); hRough=.72; }
  else if(P<1.5){                             // long ribs
    float w=max(vF.z,.2), x=u.y/w, f=fwidth(x), s=fract(x)-.5; float near=clamp(1.3-f*1.6,0.,1.);
    float k=lnHash(vec2(floor(x),floor(u.x/7.+lnHash(vec2(floor(x),2.))*9.))); base*=mix(.80,1.,near)*(.74+.36*k)*(.70+.6*cloud);
    base*=1.-.70*near*smoothstep(.30,.42,abs(s)); hTilt.y=near*s*1.1; base*=1.-.16*hfLine(u.x/7.,.002); base*=.85+.3*lnNoise(u*vec2(.12,2.4)); hRough=.50; hMetal=.25; }
  else if(P<2.5){                             // copper and timber strips in running bond
    float row=floor(u.y/.42), L=2.1+1.3*lnHash(vec2(row,4.)); vec2 c=vec2(u.x/L+lnHash(vec2(row,8.))*5.,u.y/.42); float k=lnHash(floor(c)), k2=lnHash(floor(c/vec2(3.,5.))+31.);
    float nr=clamp(1.3-fwidth(c.y)*1.4,0.,1.);
    base*=(.72+.42*mix(.55,k,.35+.65*nr))*(.78+.4*k2)*(.72+.56*cloud); base=mix(base,base*vec3(1.12,.93,.78),k2*.55); base*=.9+.2*grain;
    base*=1.-.5*nr*max(hfLine(c.y,.05),hfLine(c.x,.006)); base*=1.-.20*max(hfLine(u.x/12.,.0012),hfLine(u.y/6.3,.003)); hTilt=vec2(0.,(fract(c.y)-.5)*.16*nr)+vec2(k-.5,k2-.5)*.035*nr; hRough=.42+.2*k; hMetal=.35; }
  else if(P<3.5){                             // perforated soffit: broken dashes through a pale sheet
    float row=floor(u.y/.62), x=u.x/.55+lnHash(vec2(row,1.))*9.; float id=floor(x/ (2.+2.*lnHash(vec2(row,6.)))); float on=step(.36,lnHash(vec2(id,row)));
    float fy=abs(fract(u.y/.62)-.5), near=clamp(1.4-fwidth(u.y/.62)*1.2,0.,1.); float hole=on*(1.-smoothstep(.17,.17+fwidth(u.y/.62)*1.2,fy)); vec3 lit=vec3(1.,.62,.30)*lnArt(vWP)*.8;
    base*=.86+.28*cloud; base=mix(base,vec3(.035,.022,.016),hole*mix(.55,.95,near)); hEmit+=hole*lit; hRough=.55; }
  else if(P<4.5){                             // pixel facade: deep openings, some of them lit rooms
    vec2 s=vec2(vF.z>0.?vF.z:3.6,4.); vec2 c=u/s, id=floor(c), f=fract(c); float k=lnHash(id+floor(vWP.z*.05)); float wide=step(.62,lnHash(vec2(floor(id.x/2.),id.y)+5.)); if(wide>.5){ id.x=floor(id.x/2.); f.x=fract(c.x*.5); s.x*=2.; }
    vec2 aa=fwidth(c)*vec2(1.-.5*wide,1.); vec2 lo=vec2(.07,.13),hi=vec2(.93,.91); vec2 w=smoothstep(lo-aa,lo+aa,f)*smoothstep(hi+aa,hi-aa,f); float open=w.x*w.y*step(.16,k);
    base*=(.84+.26*lnHash(id+17.))*(.8+.4*cloud); base*=1.-.5*max(hfLine(c.y,.01),hfLine(u.x/1.2,.01)); hRough=.48; hMetal=.3;
    vec3 rm=hfRoom(id,(f-lo)/(hi-lo),s*(hi-lo),5.,V); float lit=step(.55,k)*(.12+.88*lnArt(vWP)); vec3 V2=reflect(V,hN);
    base=mix(base,vec3(.030,.034,.036),open); hEmit+=open*rm*(lit*1.1+.05); hRough=mix(hRough,.12,open); hMetal=mix(hMetal,0.,open);
    // shade at the head and jamb of the opening
    hTilt+=vec2(0.); base*=1.-.35*w.x*(smoothstep(hi.y+aa.y+.05,hi.y,f.y)-smoothstep(hi.y,hi.y-.03,f.y)); }
  else if(P<5.5){                             // curtain wall
    vec2 c=u/vec2(1.8,3.6); float k=lnHash(floor(c)); base*=.7+.6*k; float m=max(hfLine(c.x,.018),hfLine(c.y,.012)); hTilt=vec2(k-.5,lnHash(floor(c)+9.)-.5)*.02; base=mix(base,vec3(.20,.17,.15),m); hRough=mix(.09,.4,m); hMetal=mix(.55,.6,m);
    hEmit+=(1.-m)*hfRoom(floor(u/vec2(7.2,3.6)),fract(u/vec2(7.2,3.6)),vec2(7.2,3.6),6.,V)*(.06+.5*step(.5,lnHash(floor(u/vec2(7.2,3.6))+2.))*lnArt(vWP)); }
  else if(P<6.5){                             // big glowing room; vF.z = depth, uv runs over the whole opening
    vec2 s=vec2(max(vF.z,6.),4.2); vec2 c=u/s; float m=max(hfLine(c.x,.006),hfLine(c.y,.035)); hEmit+=hfRoom(floor(c),fract(c),s,7.,V)*(.55+.9*lnArt(vWP))*(1.-m); base=mix(vec3(.05,.04,.035),base*.5,m); hRough=.2; }
  else if(P<7.5){ hEmit+=base*vF.w*(.12+3.5*lnArt(vWP)); }   // light fitting
  else if(P<8.5){                             // fine square grid over ribs (bar flanks)
    vec2 c=u/vec2(.9,.45); float nr=clamp(1.3-fwidth(c.y)*1.5,0.,1.); float k=lnHash(floor(c/vec2(6.,4.)))*.6+lnHash(floor(c))*.4; base*=(.78+.34*k)*(.74+.52*cloud); base*=1.-.42*nr*max(hfLine(c.x,.05),hfLine(c.y,.10)); hTilt=vec2(0.,(fract(c.y)-.5)*.3*nr); hRough=.5; hMetal=.2; }
  else if(P<9.5){                             // fritted inner skin of the south wall: daylight comes through it
    float ln=hfLine(u.x/1.75,.02), big=hfLine(u.x/14.,.006), fl=hfLine(u.y/25.,.0025); float mu=max(dot(V,uSunDir),0.);
    float t=(.80+.30*lnNoise(vec2(u.x*.09,3.))+.14*lnNoise(vec2(u.x*1.9,1.)))*(1.-.30*ln)*(1.-.45*big)*(1.-.35*fl);
    vec3 sk=uSkyAmb*.95+uSunColor*(.060+.07*mu*mu+.30*pow(mu,30.)); vec3 gl=uSunColor*vec3(1.,.78,.42)*.085*exp(-max(vWP.y-317.,0.)/9.)*smoothstep(.35,.8,lnNoise(vec2(u.x*.03,2.)))*(1.-.5*ln); hEmit+=t*vF.w*1.8*mix(sk,vec3(dot(sk,vec3(.3,.6,.1)))*vec3(1.01,1.,.97),.65)+gl+t*lnArt(vWP)*vec3(.05,.045,.04); base=vec3(.06); hRough=.3; }
  else { vec2 c=u/vec2(1.2,.6); c.x+=.5*mod(floor(c.y),2.); float k=lnHash(floor(c)), nr=clamp(1.3-fwidth(c.y)*1.6,0.,1.); base*=(.82+.3*k)*(.8+.4*cloud); base*=1.-.5*nr*max(hfLine(c.x,.008),hfLine(c.y,.016)); hRough=.55; }   // paving
  if(vF.y>0.){                                // golden moss, in drifts that follow the ribs
    float n=lnFbm(u*vec2(.045,.13)+11.), str=lnNoise(vec2(u.x*.10,u.y*1.7)), fine=lnNoise(u*vec2(4.1,6.3))*.55+lnNoise(u*vec2(11.,17.))*.45, d=smoothstep(.98-vF.y*.72,1.16-vF.y*.72,n*.80+str*.30+fine*.26)*(.55+.45*smoothstep(.25,.6,fine));
    vec3 mc=mix(vec3(.050,.043,.018),mix(vec3(.60,.41,.11),vec3(.30,.27,.09),lnNoise(u*.09+5.)),smoothstep(.35,.95,fine*.7+str*.3)*(.35+.65*lnNoise(u*vec2(.05,.4)))*(.45+1.5*smoothstep(.38,.72,lnNoise(u*vec2(.030,.075)+vec2(2.3,6.1)))));
    base=mix(base,mc,d); hRough=mix(hRough,.95,d); hMetal*=1.-d; hTilt=mix(hTilt,(vec2(lnNoise(u*7.),lnNoise(u*7.+40.))-.5)*1.5,d*clamp(1.-dist/260.,.2,1.)); }
  diffuseColor.rgb=base; }`,
  rough: 'roughnessFactor=hRough; metalnessFactor=hMetal;',
  normal: 'normal=normalize(normal+mat3(viewMatrix)*(hT*hTilt.x+hB*hTilt.y));',
  emissive: 'totalEmissiveRadiance+=hEmit+diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix))*(1.+(vF.x<5.5||vF.x>7.5&&vF.x<8.5?vF.w:0.));',
  final: HAZE,
};

export function materials() {
  const T = (n, srgb) => tex(`textures/${n}.webp`, { srgb });
  const clad = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'falls-clad', CLAD);
  const cladCard = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'falls-clad', CLAD);

  // Meadow, earth, gravel path and wet banks. aFx = paved, wet, bare earth, dryness
  const land = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'falls-land', {
    uniforms: { tG: { value: T('grass_albedo', true) }, tGN: { value: T('grass_normal') }, tS: { value: T('gravel_light_albedo', true) }, tSN: { value: T('gravel_light_normal') } },
    vPars: 'attribute vec4 aFx; varying vec4 vF;', vertex: 'vF=aFx;',
    fPars: BOUNCE + 'uniform sampler2D tG,tGN,tS,tSN; varying vec4 vF; float lWet,lGl; vec3 lUp;',
    color: /* glsl */`{ vec2 q=vWP.xz; float X=vWP.x+uOriginX; vec2 w=vec2(X,vWP.z); float n1=lnFbm(w*.11), n2=lnFbm(w*.031+9.), n3=lnNoise(w*1.7);
      vec3 g=mix(texture2D(tG,q*.5).rgb,texture2D(tG,q*.1).rgb,.5), s=mix(texture2D(tS,q*.4).rgb,texture2D(tS,q*.1).rgb,.4);
      vec3 dry=vec3(dot(g,vec3(.4,.5,.1)))*vec3(3.0,1.85,.62), lush=g*vec3(1.35,1.02,.52);
      vec3 c=mix(lush,dry,clamp(vF.w+(n1-.5)*1.1,0.,1.)); c*=1.2; c=mix(c,s*vec3(.62,.44,.29),clamp(smoothstep(.55,.72,n1+vF.z*.5+(n3-.5)*.2),0.,1.)*.8); c*=.62+.75*n2;
      // promenade: brass-coloured setts in a steel grid, worn pale where people walk
      vec2 k=w/vec2(1.,.5); k.x+=.5*mod(floor(k.y),2.); float h=lnHash(floor(k)); vec3 pv=mix(vec3(.46,.37,.25),vec3(.30,.25,.20),h*.7)*(.75+.5*n2); pv=mix(pv,vec3(.50,.35,.13),step(.60,lnHash(floor(k*vec2(.5,1.))+4.))*.55);
      pv*=1.-.55*max(hfLine(k.x,.025),hfLine(k.y,.05)); float e=smoothstep(.42,.58,vF.x+(n3-.5)*.25*(1.-abs(vF.x*2.-1.))); c=mix(c,pv,e);
      float glint=smoothstep(.50,.72,lnNoise(vec2((X-vWP.z)*.055,(X+vWP.z)*.16+3.)))*e; lGl=glint*smoothstep(48.,30.,vWP.z)*step(18.,vWP.z); lWet=smoothstep(.25,.8,vF.y+(n1-.5)*.7); c*=mix(1.,.42,lWet); diffuseColor.rgb=c*vColor.rgb;
      lUp=mix(texture2D(tGN,q*.5).xyz,texture2D(tSN,q*.4).xyz,max(vF.z,e))*2.-1.; }`,
    rough: 'roughnessFactor=mix(mix(.95,.6,smoothstep(.4,.6,vF.x)),.14,lWet);',
    normal: 'normal=normalize(normal+mat3(viewMatrix)*vec3(lUp.x,0.,lUp.y)*.7*(1.-.6*lWet)*clamp(1.-distance(cameraPosition,vWP)/160.,0.,1.));',
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*(hfBounce(vWP,normalize(inverseTransformDirection(normal,viewMatrix)+vec3(0.,0.,.75)))*(1.+2.2*smoothstep(42.,70.,vWP.z)*vec3(1.15,.95,.62))+uSunColor*vec3(1.,.82,.52)*lGl*.42);',   // sun thrown back by the glazing opposite
    final: HAZE });

  const rock = patch(new THREE.MeshStandardMaterial({ color: 0xd9bd9c, roughness: .9 }), 'falls-rock', {
    uniforms: { tS: { value: T('concrete_light_albedo', true) }, tSN: { value: T('concrete_light_normal') } },
    fPars: BOUNCE + 'uniform sampler2D tS,tSN; float rW; vec3 rN;',
    color: /* glsl */`{ rN=inverseTransformDirection(normalize(vNormal),viewMatrix); vec3 a=pow(abs(rN),vec3(4.)); a/=a.x+a.y+a.z; vec3 p=vec3(vWP.x+uOriginX,vWP.yz);
      vec3 t=(texture2D(tS,p.zy*.35).rgb*a.x+texture2D(tS,p.xz*.35).rgb*a.y+texture2D(tS,p.xy*.35).rgb*a.z)*1.3; float str=lnNoise(vec2(p.y*2.6+lnNoise(p.xz*.6)*2.,p.x*.2)), n=lnFbm(p.xz*.5+p.y*.3);
      float moss=smoothstep(.35,.75,rN.y*.75+(n-.5)*1.2); rW=smoothstep(.62,.38,n+(p.y-319.)*.012); 
      diffuseColor.rgb*=t*(.5+.75*str)*mix(vec3(1.),vec3(1.15,.86,.62),n); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.10,.095,.02),vec3(.34,.24,.06),lnNoise(p.xz*3.)),moss*.8); diffuseColor.rgb*=mix(1.,.62,rW); }`,
    rough: 'roughnessFactor=mix(.92,.22,rW);',
    normal: '{ vec3 p=vWP; vec3 q=abs(rN); vec2 uvn=q.y>.6?p.xz:q.x>q.z?p.zy:p.xy; vec3 t=texture2D(tSN,uvn*.35).xyz*2.-1.; vec3 w=q.y>.6?vec3(t.x,0.,t.y):q.x>q.z?vec3(0.,t.y,t.x):vec3(t.x,t.y,0.); normal=normalize(normal+mat3(viewMatrix)*w*1.1); }', final: HAZE,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix));',
  });

  // Pools and streams. aFx = flow speed x, flow z, foam, depth 0..1
  const water = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .07, metalness: 0 }), 'falls-water', {
    uniforms: { tW: { value: tex('water/water_normal.webp') } },
    vPars: 'attribute vec4 aFx; varying vec4 vF;', vertex: 'vF=aFx;', fPars: BOUNCE + 'uniform sampler2D tW; varying vec4 vF; float wFoam;',
    color: /* glsl */`{ vec2 w=vec2(vWP.x+uOriginX,vWP.z); vec2 fl=vF.xy; float sp=length(fl); vec2 d=sp>.01?fl/sp:vec2(1.,0.); vec2 q=vec2(dot(w,d)-uTime*sp,dot(w,vec2(-d.y,d.x)));
      float n=lnFbm(q*vec2(1.1,3.4)), m=lnNoise(q*vec2(4.,12.)), f2=lnNoise(q*vec2(9.,24.)); wFoam=clamp(smoothstep(.72,.30,n+m*.26+f2*.14+.24-vF.z*.62)*(.35+.65*smoothstep(.25,.7,f2*.5+m*.5))*step(.01,vF.z),0.,1.);
      diffuseColor.rgb=mix(mix(vec3(.105,.085,.055),vec3(.022,.040,.038),vF.w),vec3(.80,.80,.78),wFoam*.85); }`,
    rough: 'roughnessFactor=mix(.06+vF.z*.12,.7,wFoam);',
    final: HAZE, normal: /* glsl */`{ vec2 w=vWP.xz, f=vF.xy*uTime; vec3 a=texture2D(tW,(w-f)*.10+vec2(uTime*.006,0.)).xyz*2.-1., b=texture2D(tW,(w-f*1.3)*.37-vec2(0.,uTime*.011)).xyz*2.-1.;
      float amp=(.05+.35*clamp(length(vF.xy)*.5+vF.z,0.,1.))*clamp(1.2-distance(cameraPosition,vWP)/220.,.12,1.); normal=normalize(normal+mat3(viewMatrix)*vec3(a.x+b.x,0.,a.y+b.y)*amp); }`,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,inverseTransformDirection(normal,viewMatrix)); { vec3 v=normalize(cameraPosition-vWP), n=inverseTransformDirection(normal,viewMatrix); totalEmissiveRadiance+=hfAir(vWP,-v)*(.03+1.3*pow(1.-max(dot(n,v),0.),4.))*(1.-wFoam)*(.55+.75*lnNoise(vec2(vWP.x*.16,vWP.z*.5)))*(1.-min(1.6*vF.z,.92))*step(300.,vWP.y); }',   // lit haze mirrored in the pool
  });

  const lit = /* glsl */`
    vec3 airLight(vec3 p,vec3 V){ float mu=max(dot(V,uSunDir),0.); vec3 n=vec3(0.,.2,0.);
      vec3 c=uSkyAmb*(.35+.55*lnSkyVis(p))+uSunColor*(.045+.05*mu*mu+.10*pow(mu,10.)); return mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.985,1.,1.03),.8)*lnInside(p)+lnArt(p)*vec3(.16,.13,.10); }`;
  // Falling water. uv.x across 0..1, uv.y metres fallen, aFx = width, seed, density, total drop
  const fall = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aFx; varying vec4 vF; varying vec2 vUv; varying vec3 vP; uniform float uTime;
      void main(){ vUv=uv; vF=aFx; vec3 p=position; float s=sqrt(uv.y); p.z+=sin(uTime*1.7+uv.y*.35+aFx.y)*.03*s; p.x+=sin(uTime*1.1+uv.y*.22+aFx.y*2.)*.035*s; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: lit + /* glsl */`varying vec4 vF; varying vec2 vUv; varying vec3 vP;
      void main(){ float d=vUv.y, x=vUv.x*vF.x, t=uTime, dist=distance(cameraPosition,vP); vec3 V=(vP-cameraPosition)/dist;
        float y=sqrt(d+.6)*4.4-t*2.6;                      // accelerating frame: streaks stretch as they fall
        float br=lnNoise(vec2(x*.9+vF.y*7.,y*.55)), st=lnNoise(vec2(x*5.+br*1.5+vF.y,y*1.3)), fi=lnNoise(vec2(x*15.+vF.y*3.,y*2.6)), lg=lnNoise(vec2(x*2.6+vF.y*11.,y*.12+t*.05));
        float body=st*.42+fi*.26+lg*.42; float loose=smoothstep(0.,60.,d);
        float a=smoothstep(.42+.16*loose-vF.z*.36,.78-vF.z*.10,body+br*.14);
        float e=min(vUv.x,1.-vUv.x)*vF.x; float ragged=.25+.9*lnNoise(vec2(vUv.x>.5?3.:7.,y*.7+vF.y*5.))*(.3+loose); a*=smoothstep(0.,ragged,e);
        a=max(a,.22*vF.z*smoothstep(0.,ragged*1.5,e)); a*=smoothstep(0.,.5,d+.35)*smoothstep(vF.w,vF.w*.72,d+(st-.5)*1.4+(vF.w>12.?-vF.w*.4:0.)); a*=1.-.45*smoothstep(vF.w-5.,vF.w,d);
        if(vF.w<8.){ float mid=1.-abs(2.*vUv.x-1.); a*=smoothstep(.05,.8,mid+(st-.5)*1.3+(fi-.5)*.7-.45*d/vF.w)*smoothstep(.34,.6,fi*.55+st*.45+.12*mid); }   // cascades break into separate strands
        vec3 L=airLight(vP,V); vec3 c=L*mix(vec3(.62,.72,.84),vec3(1.55,1.56,1.55),smoothstep(.35,.85,body+.1*br))*1.2;
        gl_FragColor=vec4(lnHaze(c,vP,dist),clamp(a,0.,1.)*.96); }` });

  // Spray and hanging mist: camera-facing cards. instanceColor = (opacity, warmth, drift)
  const mist = shaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; varying vec3 vP,vI; varying float vS; uniform float uTime;
      void main(){ vUv=uv; vI=instanceColor; vec3 c=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float sx=length(instanceMatrix[0].xyz), sy=length(instanceMatrix[1].xyz); vS=instanceMatrix[3].x*.13+instanceMatrix[3].z*.7;
        c.y+=sin(uTime*.13+vS)*sy*.05; vec3 f=normalize(cameraPosition-c), r=normalize(cross(vec3(0.,1.,0.),f)), u=cross(f,r); vP=c+r*position.x*sx+u*position.y*sy; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: lit + /* glsl */`varying vec2 vUv; varying vec3 vP,vI; varying float vS;
      void main(){ vec2 p=vUv-.5; float d=length(p)*2.; float n=lnFbm(p*3.2+vec2(vS,uTime*.045*(1.+vI.z*4.)+vS*2.)); float a=smoothstep(1.,.12,d+(n-.5)*.7); float dist=distance(cameraPosition,vP); vec3 V=(vP-cameraPosition)/dist;
        a*=vI.x*(.45+.9*n)*smoothstep(3.,26.,dist); vec3 c=airLight(vP,V)*mix(vec3(1.02,1.02,1.),vec3(1.3,1.0,.70),vI.y); gl_FragColor=vec4(lnHaze(c,vP,dist),a); }` });

  // Veils of lit air across the canyon, thickest in the distance. aFx = opacity, warmth, seed; uv 0..1
  const veil = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aFx; varying vec4 vF; varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vF=aFx; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: lit + /* glsl */`varying vec4 vF; varying vec2 vUv; varying vec3 vP;
      void main(){ vec2 e=smoothstep(vec2(0.),vec2(.16),vUv)*smoothstep(vec2(1.),vec2(.80),vUv); float dist=distance(cameraPosition,vP); vec3 V=(vP-cameraPosition)/dist; float n=lnFbm(vP.zy*.028+vec2(vF.z*5.,uTime*.012));
        float a=vF.x*e.x*e.y*(.62+.75*n)*smoothstep(14.,70.,dist)*smoothstep(.05,.35,abs(V.x))*(1.-uNight*.7); vec3 c=airLight(vP,V)*mix(vec3(1.),vec3(1.14,.99,.84),vF.y)*(1.15+vF.w); gl_FragColor=vec4(c,a); }` });

  return {
    clad, glow: { material: cladCard, cast: false, receive: false }, land, rock, water: { material: water, cast: false }, fall: { material: fall, cast: false, receive: false, order: 4 },
    mist: { material: mist, cast: false, receive: false, order: 6 }, veil: { material: veil, cast: false, receive: false, order: 3 },
  };
}

/** Greenery's leaf material with this district's bounce light added. */
export function leafLight(src) {
  const m = src.clone(), base = src.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { base.call(src, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + BOUNCE).replace('#include <fog_fragment>', 'gl_FragColor.rgb+=diffuseColor.rgb*RECIPROCAL_PI*hfBounce(vWP,vec3(.0,.35,.35))*1.2;\n#include <fog_fragment>\ngl_FragColor.rgb=hfHaze(gl_FragColor.rgb,vWP,distance(cameraPosition,vWP));'); };
  m.customProgramCacheKey = () => 'ln:falls-leaf:' + src.customProgramCacheKey(); return m;
}
