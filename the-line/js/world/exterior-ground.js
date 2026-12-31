// Height maps, ground and sea shading shared by the terrain, the sea and the
// mirror. Everything seen outdoors is shaded by the same GLSL, so the desert in
// the wall matches the desert in front of it.
import * as THREE from 'three';
import { shaderMaterial } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { X_WEST, X_EAST, HEIGHT } from '../config.js';
import { GEO_GLSL, STEP_GLSL, geoTable, netTable, GRADE_Y, SEA_Y } from './exterior-geo.js';

// Nested square height maps around the camera. Each texel is 4 times the last.
const LAYERS = 6, TEXEL = [1, 4, 16, 64, 256, 1024], OCT = [8, 8, 7, 6, 4, 3];
let RES = 1024, REACH = 420;          // map size, and texels around the camera that are always valid; see createMaps

export const G = {                    // uniforms every outdoor shader needs
  tGeo: { value: geoTable }, tNet: { value: netTable }, tHgt: { value: null }, tVis: { value: null }, tWad: { value: null },
  uLay: { value: TEXEL.map(t => new THREE.Vector4(0, 0, t * 512, t)) },
  uCamp: { value: new THREE.Vector4(0, 0, 0, 0) }, uCampR: { value: 0 },      // nearest shade roof: render x, z, bearing of its path, present; bearing of the roof
  tSand: { value: null }, tSandN: { value: null }, tGrav: { value: null }, tGravN: { value: null }, tWave: { value: null },
};

const GROVE_GLSL = /* glsl */`
// mangrove and scrub forest either side of the canal: 0..1, with sandy clearings
float grove(vec2 A){ if(A.x>700.||A.x<-3000.) return 0.; float az=abs(A.y), n=gFbm(A/170.,4); float edge=A.y<0.?mix(760.,430.,smoothstep(-1700.,-300.,A.x)):1150.;
  return smoothstep(-2560.,-2400.,A.x)*(A.y<0.?smoothstep(-70.,-190.,A.x+(n-.5)*160.):smoothstep(620.,380.,A.x+(n-.5)*300.))*(A.x>-80.?smoothstep(140.,165.,az):smoothstep(74.,86.,az))*smoothstep(edge,edge*.62,az+(n-.5)*420.)*smoothstep(.375,.43,n); }
`;
let tufts = 880;                       // distance at which modelled shrubs give way to painted ones
let march = 44;                        // ray steps for mountains in the mirror, fewer on weak machines
const f = v => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
const groundGLSL = () => GEO_GLSL + /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray tHgt, tVis, tWad; uniform vec4 uLay[${LAYERS}];
uniform sampler2D tSand, tSandN, tGrav, tGravN, tWave;
const float XW=${f(X_WEST)}, XE=${f(X_EAST)}, TOP=${f(HEIGHT)}, SEA=${f(SEA_Y)}, GRADE=${f(GRADE_Y)};
const float PI1=.31830989;
// fall of the earth's surface below the tangent plane, with ordinary refraction
float gDrop(vec2 p){ float d=max(distance(p,cameraPosition.xz)-2500.,0.); return d*d/1.472e7; }
int gLayer(vec2 p,out float blend){ vec2 q=abs(p-cameraPosition.xz); float d=max(q.x,q.y); blend=0.;
  for(int i=0;i<${LAYERS - 1};i++){ float r=uLay[i].w*${f(REACH)}; if(d<r){ blend=smoothstep(.72,1.,d/r); return i; } } return ${LAYERS - 1}; }
vec4 gTap(vec2 p,int l){ return textureLod(tHgt,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.); }
// (height, normal.x, normal.z, rock) at a render-space point
vec4 ground(vec2 p){ float b; int l=gLayer(p,b); vec4 a=gTap(p,l); if(b>0.) a=mix(a,gTap(p,l+1),b); return a; }
// (sunlight past the hills; openness: 0 in a gully, .5 on a plane, 1 on a crest; distance to the shore; forest)
vec4 groundLit(vec2 p){ float b; int l=max(gLayer(p,b),1); return textureLod(tVis,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.); }
float groundVis(vec2 p){ return groundLit(p).r; }
// the water courses, baked beside the heights: a coarser map only holds what it can resolve, so fine channels fade with distance
vec4 wadTap(vec2 p){ float b; int l=gLayer(p,b); vec4 a=textureLod(tWad,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.);
  if(b>0.) a=mix(a,textureLod(tWad,vec3((p-uLay[l+1].xy)/(2.*uLay[l+1].z)+.5,float(l+1)),0.),b); return a; }

// The nearest shade roof and its path, lit from dusk on: warm light at P as a multiple of the ground's own colour.
// The path swings gently; low lamps stand every 9 m on alternate sides of it (the same sums place the posts in exterior-land.js).
uniform vec4 uCamp; uniform float uCampR;
float pathBend(float l){ return 2.2*sin(l/17.); }
vec3 campLight(vec3 P,out float path){ vec2 d=P.xz-uCamp.xy; path=0.; if(uCamp.w<.5||dot(d,d)>19600.) return vec3(0.);
  float c=cos(uCamp.z),s=sin(uCamp.z), l=dot(d,vec2(c,s)), t=dot(d,vec2(-s,c)), g=0.;
  path=smoothstep(1.15,.45,abs(t-pathBend(l)))*smoothstep(125.,85.,abs(l)); if(uNight<=0.) return vec3(0.);
  float i0=floor(l/9.+.5); for(int k=-1;k<2;k++){ float i=i0+float(k), l0=i*9.; if(abs(i)<2.||abs(i)>11.) continue; vec2 q=vec2(l-l0,t-pathBend(l0)-(mod(i,2.)*2.-1.)*1.7); float r2=dot(q,q); g+=.62*exp(-r2*.36)+.16/(1.+r2*.14); }
  c=cos(uCampR); s=sin(uCampR); vec2 q=max(abs(vec2(dot(d,vec2(c,s)),dot(d,vec2(-s,c))))-vec2(7.6,3.4),0.); float e=length(q); g+=.62*exp(-e*e*.04)+.20*exp(-e*.09);
  return vec3(1.,.53,.22)*g*uNight; }

// sunlight left after the building's own shadow: a 500 m wall, 170 km long
float wallSun(vec3 P){
  float az=abs(P.z), X=P.x+uOriginX; vec3 L=uSunDir;
  vec3 iv=1./(L+vec3(1e-6)); vec2 a=(vec2(XW,-100.)-vec2(X,P.z))*iv.xz, b=(vec2(XE,100.)-vec2(X,P.z))*iv.xz;
  float t0=max(max(min(a.x,b.x),min(a.y,b.y)),0.), t1=min(max(a.x,b.x),max(a.y,b.y));
  float pen=max(t0*.0095,.12), lap=(t1-t0);
  float block=smoothstep(-pen,pen,TOP+1.-(P.y+L.y*t0))*smoothstep(0.,1.+pen*3.,lap);
  return 1.-block; }
// the wall is a mirror: the ground on its sunny side is lit a second time
float wallGlare(vec3 P){
  float az=abs(P.z)-100., X=P.x+uOriginX; if(az<=0.||uSunDir.z*P.z<=0.) return 0.;
  float t=az/max(abs(uSunDir.z),1e-3), y=P.y+uSunDir.y*t, x=X+uSunDir.x*t; float pen=.3+t*.012;
  float k=smoothstep(TOP+pen,TOP-pen,y)*smoothstep(XW-pen,XW+pen,x)*smoothstep(XE+pen,XE-pen,x);
  // slightly tilted panes throw slightly shifted patches: bright and dim seams
  vec2 c=vec2(x/5.,y/4.); float sharp=exp(-t/420.);
  float n=lnNoise(c*1.7+7.)*.6+lnNoise(c*.55)*.4; return k*mix(1.,.72+.56*n,sharp); }

// fine dust hangs in the granite valleys and over the shore, thickest in the first hundred metres
float valley(){ float X=cameraPosition.x+uOriginX; return mix(.30,1.,smoothstep(.3,.9,geoRow(X,1).x)); }
vec3 airOut(vec3 col,float y0,vec3 V,float d){
  float my=clamp(y0+V.y*d*.5,0.,500.); float b=(1./26000.+uDust*uDust/260.)*exp(-my/1400.);
  float a0=max(y0,0.)/110., a1=max(y0+V.y*d,0.)/110., da=a1-a0; float low=d/8500.*valley()*(abs(da)<.02?exp(-a0):(exp(-a0)-exp(-a1))/da);
  float mu=max(dot(V,uSunDir),0.); vec3 dusty=uSkyAmb*vec3(.62,.56,.50)+uSunColor*vec3(1.,.84,.68)*(.015+.05*pow(mu,5.))*smoothstep(-.02,.12,uSunDir.y);
  col=mix(col,dusty,1.-exp(-low));
  vec3 c=mix(lineSky(normalize(vec3(V.x,max(V.y,.015),V.z))),uSkyAmb,.25);
  c=mix(c,(uSkyAmb*.55+uSunColor*.05)*vec3(1.05,.74,.46),uDust);
  return mix(col,c,1.-exp(-d*b)); }
// haze for things outdoors: desert air first, then whatever canyon air lies before the glass
vec3 outdoorHaze(vec3 col,vec3 P){
  vec3 C=cameraPosition, d=P-C; float D=length(d); vec3 V=d/max(D,1e-3); float X=C.x+uOriginX, t=0.;
  if(abs(C.z)<97.5&&C.y<TOP&&X>XW&&X<XE){ vec3 iv=1./(abs(V)+1e-6);
    t=min(D,min((97.5-C.z*sign(V.z))*iv.z,min(((V.x>0.?XE-X:X-XW))*iv.x,V.y>0.?(TOP-C.y)*iv.y:1e9))); }
  col=airOut(col,C.y+V.y*t,V,D-t); return t>0.?lnHaze(col,C+V*t,t):col; }

const vec3 SAND_M=vec3(.465,.314,.146), GRAV_M=vec3(.308,.299,.271);
// grain whose size follows the pixel, so open ground stays crisp at any distance
float grain(vec2 A,float fp){ float k=log2(max(fp,.02)*3.2), i=floor(k), f=k-i; float c=exp2(i); return mix(gNoise(A/c),gNoise(A/(c*2.)+7.),f)-.5; }
uvec2 h2(ivec2 p,uint key){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+key; h=(h^(h>>13))*1274126177u; h^=h>>15; return uvec2(h,h*2246822519u); }
// salt-tolerant scrub in patches near the water
float saltScrub(vec2 A,float s){ float n=gFbm(A/85.+3.,4); return smoothstep(.57,.70,n+(gNoise(A/7.)-.5)*.10+.13*smoothstep(170.,20.,s))*smoothstep(1.,8.,s)*smoothstep(330.,200.,s); }
// one plane of photographed rubble: albedo ratio in w, slope in xy
vec3 rub(vec2 u,float lod){ vec2 n=textureLod(tGravN,u,lod).xy*2.-1.; return vec3(n,dot(textureLod(tGrav,u,lod).rgb,vec3(1.14,1.14,1.14))); }
// jointed blocks: (tilt.xy, tone, crack). Cells are the nearest of four jittered points, each block with its own face
vec4 joint(vec2 p,uint key){ p-=.5; ivec2 b=ivec2(floor(p)); vec2 f=p-vec2(b); float d1=9.,d2=9.; uint id=0u;
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); uvec2 h=h2(b+o,key); vec2 q=vec2(o)+(vec2(h.x&255u,(h.x>>8)&255u)/255.-.5)*.72-f; float d=dot(q,q); if(d<d1){ d2=d1; d1=d; id=h.y; } else d2=min(d2,d); }
  vec3 r=vec3(id>>24,(id>>16)&255u,(id>>8)&255u)/255.-.5; return vec4(r,smoothstep(.075,.01,sqrt(d2)-sqrt(d1))*smoothstep(-.1,.4,r.x+r.z)); }          // most joints are tight; some have opened
// Broken rock, seen square on: joint blocks and photographed rubble laid on the planes that face the surface most, at
// sizes that grow with distance in octaves that cross-fade, because real crags look equally broken from 20 m and from 2 km
void rockFace(vec3 P,vec3 N,float fp,out vec3 dn,out float tone){
  vec3 w=abs(N); w.y*=.75; w=pow(w,vec3(4.)); w/=w.x+w.y+w.z; vec3 Q=vec3(P.x+uOriginX,P.y*.8,P.z); dn=vec3(0.); tone=0.;
  float k=clamp(log2(fp*20.),0.,8.), e=floor(k), m=k-e, E=exp2(e), L=log2(fp*1024.); vec3 wt=vec3(1.-m,1.,m); vec2 bend=vec2(gNoise(Q.xz/(9.*E)),gNoise((Q.xz+Q.y)/(2.3*E)+5.))*vec2(1.6,.8);
  for(int i=0;i<3;i++){ if(w[i]<.15) continue; vec2 p=i==0?Q.zy:i==1?Q.xz:Q.xy; vec2 g=vec2(0.); float t=0.;
    for(int j=0;j<3;j++){ if(wt[j]<.03) continue; float s=E*exp2(float(j)); bool turn=((j+int(e))&1)==1; vec2 r=turn?vec2(.8*p.x-.6*p.y,.6*p.x+.8*p.y):p;
      vec4 b=joint(r*vec2(1.,i==1?1.:.62)/(s*.9)+bend+float(j+int(e))*3.7,uint(17*(j+int(e)))); vec3 a=rub(r/(s*6.)+float(j+int(e))*.37,L-log2(s*6.));
      vec2 x=b.xy*(1.-b.w)*.95+a.xy*.8; g+=wt[j]*(turn?vec2(.8*x.x+.6*x.y,-.6*x.x+.8*x.y):x); t+=wt[j]*(b.z*.34-b.w*.38+(a.z-1.)*.62); }
    dn+=w[i]*(i==0?vec3(0.,g.y,g.x):i==1?vec3(g.x,0.,g.y):vec3(g.x,g.y,0.)); tone+=w[i]*t; } }
// Radiance of open ground. fp: size of a pixel on the ground, metres
vec3 shadeGround(vec3 P,vec3 N,float rock,float fp,bool mirrored){
  float X=P.x+uOriginX, az=abs(P.z); vec2 A=vec2(X,P.z);
  vec4 g=geoRow(X,1); float dune=geoRow(X,0).w;
  float n1=lnFbm(A/520.), n2=lnNoise(A/43.), n3=lnNoise(A/9.), gn=grain(A+vec2(.9,.6)*P.y*rock,fp);
  float wild=smoothstep(150.,215.,az+60.*(n2-.5)), red=smoothstep(6200.,2200.,X)*step(-20000.,X); vec4 lit=groundLit(P.xz);
  // colours after satellite imagery; the coast is ours: iron-stained marl with salt at its edges
  vec3 plain=mix(vec3(.270,.200,.132),vec3(.400,.312,.218),smoothstep(.25,.7,n1+.25*(n2-.5)));
  plain=mix(plain,plain*vec3(1.,.87,.70),smoothstep(.4,.9,g.x));
  vec3 orange=mix(vec3(.50,.285,.135),vec3(.60,.39,.215),smoothstep(.25,.72,n1));
  vec3 soil=mix(plain,orange,dune*smoothstep(.15,.5,dune+.5*(n1-.5)));
  // the plain has a history: beds of dark cobble, pale silt left along their banks, cracked pans, and pavements of stone the wind has swept
  float dry=smoothstep(134.,150.,az)*(1.-smoothstep(0.,.4,rock))*(1.-dune); vec3 ch=vec3(0.); float pan=0., pave=0.;
  if(dry>0.){ ch=wadTap(P.xz).rgb*dry;
    soil*=mix(.86,1.10,smoothstep(.25,.75,gNoise(A/15.+n2*2.)*.65+n3*.35)); float pn=gNoise(A/64.+31.)*.58+n2*.27+n3*.15; pave=smoothstep(.44,.60,pn)*dry; pan=smoothstep(.60,.70,gNoise(A/105.+21.)+.06*(n3-.5))*(1.-ch.z)*dry;
    soil=mix(soil,vec3(.262,.192,.132)*(.8+.4*n3),pave*.50*(1.-pan));
    soil=mix(soil,vec3(.475,.405,.315),pan*.7);
    if(pan>.02&&fp<.12&&!mirrored){ vec4 ck=joint(A/.55+gNoise(A/2.),77u); soil*=1.-(.55*ck.w-ck.z*.12)*pan*smoothstep(.12,.03,fp); }
    // a wadi is a broad pale bed of washed silt and gravel, darker threads where water last ran, and scrub along its banks
    soil=mix(soil,vec3(.505,.425,.312)*(.84+.22*n3+.20*smoothstep(1.2,.3,fp)*(gNoise(A/1.7)-.5)),smoothstep(0.,.9,ch.x)*.88);
    soil=mix(soil,vec3(.230,.176,.122)*(.8+.4*n2),ch.y*.62);
    float fringe=ch.z*(1.-ch.x), sp=mix(smoothstep(.46,.68,gNoise(A/5.5)*.65+gNoise(A/17.+4.)*.35),.34,smoothstep(1.5,7.,fp));
    soil=mix(soil,vec3(.112,.103,.055),min(1.,fringe*sp*.95)); }
  float wadi=max(ch.x,ch.y);
  float sh0=1e4, mud=0.;
  if(red>0.){ float s=(lit.z-.25)*680.+(n3-.5)*5.; sh0=s; float v=gFbm(A/230.,5), str=gNoise(vec2(P.y*.55+v*5.,v*3.));
    vec3 ochre=mix(vec3(.37,.205,.112),vec3(.60,.415,.255),smoothstep(.3,.7,v)); ochre=mix(ochre,vec3(.47,.235,.120),str*.55);
    ochre*=mix(.42,1.18,smoothstep(.28,.58,lit.y));                                           // hollows keep the dark, damp soil
    ochre=mix(ochre,vec3(.62,.50,.36),smoothstep(80.,30.,s+(n2-.5)*50.+(n3-.5)*18.)*.55);
    ochre=mix(ochre,vec3(.56,.45,.31)*(.85+.3*n3),smoothstep(0.,.9,ch.x)*.8); ochre=mix(ochre,ochre*vec3(.46,.43,.40),ch.y*.75);                // creek beds
    ochre=mix(ochre,vec3(.13,.11,.062),ch.z*(1.-ch.x)*smoothstep(.45,.65,mix(gNoise(A/6.),.5,smoothstep(1.5,7.,fp)*.8))*.6);
    ochre=mix(ochre,vec3(.64,.57,.47),smoothstep(5.,0.,abs(s-31.-(n2-.5)*16.)-1.5)*.8);       // the salt line the highest tides leave
    mud=smoothstep(20.,9.,s+(n2-.5)*9.); ochre=mix(ochre,vec3(.125,.098,.066),mud*.85);                             // and the dark wet edge below it
    soil=mix(soil,ochre,red*max(mud,mix(.55,1.,smoothstep(150.,420.,az)))); }
  // granite, darker and more basaltic towards the plateau
  float strat=lnFbm(vec2(A.x+A.y,P.y*3.)/70.), vein=lnFbm(A/160.+9.)*.6+lnFbm(A/17.+3.)*.4;
  vec3 gran=mix(vec3(.080,.048,.035),vec3(.215,.138,.096),smoothstep(.25,.75,strat*.6+vein*.5)); gran=mix(gran,vec3(.12,.090,.078)*(.7+.7*vein),dune*.75);
  // dolerite dykes: near-black, dead straight walls that cut the older granite, as they do all along this coast range
  float dq=dot(A,vec2(.87,.49))+(gNoise(A/420.)-.5)*110., di=floor(dq/230.), dw=2.2+4.*gHash(ivec2(int(di),71)), dd=abs(dq-(di+.3+.4*gHash(ivec2(int(di),5)))*230.);
  float dyke=smoothstep(dw+fp,dw-fp*.5,dd+(n3-.5)*2.5)*min(1.,dw*1.4/max(fp,.01))*step(.35,gNoise(A/310.+di*7.)); gran=mix(gran,vec3(.036,.034,.033)*(.7+.7*vein),dyke*.88);
  float scree=smoothstep(.76,.95,N.y+(n3-.5)*.14);
  // a dark, stony margin where the slopes run out into the sand
  float foot=smoothstep(0.,.35,rock)*smoothstep(1.,.5,rock);
  vec3 alb=mix(soil,mix(gran,soil*vec3(.52,.46,.42),scree*.5),smoothstep(.12,.55,rock)); alb*=1.-.35*foot;
  // the construction scar: scraped, paler, with grader lines along the wall
  float scar=(1.-wild)*(1.-rock)*(1.-red*.75);
  float lines=lnNoise(vec2(X/75.,P.z/1.3))*.55+lnNoise(vec2(X/210.,P.z/6.))*.45, lf=smoothstep(2.5,.4,fp);
  alb=mix(alb,mix(alb,vec3(.34,.270,.192),.55)*(1.+(lines-.5)*.55*lf),scar);
  float cob=mix(.45,1.,smoothstep(.35,.65,n2))*(1.-dune*.8); cob*=mix(.35,1.,smoothstep(.35,.62,gNoise(A/5.3+9.)*.6+n3*.4)); cob=max(mix(cob,1.,max(wadi,pave*.7))*(1.-pan*.9),rock);
  // close detail from the two photographed grounds; past a few metres the tiles would show, and grain takes over
  vec3 toP=P-cameraPosition; float dc=length(toP), face=mirrored?1.:mix(.35,1.,smoothstep(.02,.28,abs(dot(N,toP))/max(dc,.1)));      // at a glancing angle roughness evens out
  gn*=face; float near=smoothstep(.16,.035,fp); alb*=1.+gn*mix(.34,.62,rock)*(1.-near*.8)*(mirrored?.8:1.);
  vec2 u=P.xz/5., v=P.xz/11.2; vec2 ns=vec2(0.),ng=vec2(0.);
  if(near>0.){ vec3 ts,tg; float lod=log2(max(fp,1e-4)*1024./5.);
    float far2=smoothstep(.01,.08,fp)*.45+.08; ts=mix(textureLod(tSand,u,lod).rgb,textureLod(tSand,v.yx,lod-1.2).rgb,far2); tg=mix(textureLod(tGrav,P.xz/2.8,lod+.8).rgb,textureLod(tGrav,v.yx,lod-1.2).rgb,far2);
    if(!mirrored){ ns=textureLod(tSandN,u,lod).xy*2.-1.; ng=textureLod(tGravN,P.xz/2.8,lod+.8).xy*2.-1.; }
    alb*=mix(vec3(1.),mix(ts/SAND_M,tg/GRAV_M,cob),near); ns*=near; ng*=near; }
  // haul road: two lanes of rolled gravel, wheel tracks, windrow on the outside
  float rd=az-124.+1.6*sin(X/310.); float rw=.4+fp*.7, rk=smoothstep(1.4,.3,fp), road=smoothstep(7.+rw,7.-rw,abs(rd)+(n3-.5)*.9*rk)*step(XW,X);
  float track=(1.-smoothstep(.2,.75,abs(abs(abs(rd+.35*(gNoise(vec2(X/17.,2.))-.5))-3.3)-.95)))*(.25+1.1*smoothstep(.25,.75,gNoise(vec2(X/11.,rd/1.9))));
  alb=mix(alb,vec3(.235,.190,.145)*(.8+.4*n3+(1.-smoothstep(.02,.12,fp))*1.1*(gNoise(A/.16)-.5)+(1.-smoothstep(.1,.5,fp))*.45*(gNoise(A/.8+5.)-.5))*(1.+(.42*track-.25*smoothstep(.6,0.,abs(rd)))*rk),road*.85);
  alb=mix(alb,vec3(.40,.325,.235),smoothstep(1.3+rw,.2,abs(rd-8.3))*.8*rk*step(XW,X));
  // a pair of wheel ruts wandering along the plain, and the trodden path to a shade roof
  float tz=az-(258.+44.*sin(X/610.)+15.*sin(X/173.)), rut=smoothstep(.24+fp*.6,.10,abs(abs(tz)-.88))*min(1.,.5/max(fp,.01))*dry*(1.-ch.x*.7); alb*=1.-.34*rut; alb=mix(alb,alb*1.13,smoothstep(2.2+fp,.6,abs(tz))*dry*(1.-rut));
  float path; vec3 lamp=campLight(P,path); alb=mix(alb,vec3(.43,.345,.250)*(.92+.16*n3),path*.75*(1.-rock)); cob*=1.-path;
  // concrete apron at the foot of the glass
  float ap=smoothstep(106.+max(.05,fp),106.-max(.05,fp),az)*mix(.25,1.,smoothstep(5.,.6,fp)); vec2 aj=abs(fract(vec2(P.x/5.,(az-101.)/5.))-.5)*5.; float jl=smoothstep(2.47,2.49,max(aj.x,aj.y))*smoothstep(.06,.01,fp);
  alb=mix(alb,vec3(.50,.47,.42)*(.92+.16*n3)*(1.-.5*jl)*(1.-.12*n2),ap);
  float shade=1.;
  // beside the glass: two steel rails for the cleaning cradles, sand drifted over the slab, then a kerbed drain of dumped stone
  if(az<117.&&X>XW){ float w=fp*.6+.03, seen=1.-smoothstep(.5,3.,fp);
    float rail=(1.-smoothstep(.07,.07+w,abs(abs(az-103.)-.8)))*min(1.,.14/max(fp,.01)); float tie=(1.-smoothstep(.14,.14+w,abs(fract(X/2.4)-.5)*2.4))*(1.-smoothstep(1.15,1.15+w,abs(az-103.)))*(1.-smoothstep(.05,.4,fp));
    alb=mix(alb,vec3(.30,.28,.25),tie*.7); alb=mix(alb,vec3(.085,.075,.065),rail*.9);
    float drift=smoothstep(.54,.72,gNoise(vec2(X/6.5,az/2.2))*.7+gNoise(vec2(X/23.,4.))*.45-.08*(az-103.))*(1.-smoothstep(105.5,106.5,az));
    alb=mix(alb,vec3(.44,.32,.19)*(.92+.16*n3),drift*.85*(1.-rail*.6));
    float bedw=1.-smoothstep(2.3,2.3+w,abs(az-109.3)); if(bedw>0.){ vec4 st=joint(vec2(X,P.z)/.55,311u); vec3 stone=mix(vec3(.21,.17,.13),vec3(.34,.28,.20),st.z+.5)*(1.-.42*st.w);
      alb=mix(alb,mix(vec3(.245,.20,.15),stone,1.-smoothstep(.12,.45,fp)),bedw); if(!mirrored&&fp<.2) N=normalize(N+vec3(st.x,0.,st.y)*.35*bedw*(1.-smoothstep(.05,.2,fp))); }
    float kerb=(1.-smoothstep(.22,.22+w,abs(abs(az-109.3)-2.55)))*min(1.,.5/max(fp,.01)); alb=mix(alb,vec3(.56,.53,.47)*(.9+.2*n3)*(1.-.45*(1.-smoothstep(.02,.02+w,abs(fract(X/1.5)-.5)*1.5-.0))*seen),kerb);
    shade*=1.-.45*(1.-smoothstep(0.,.5+fp,abs(az-106.95)))*bedw*seen; cob*=1.-bedw; }
  // shrubs: the same hash as the modelled ones, painted where those end and always in the mirror
  if(fp<14.&&dune<.9){ ivec2 id=ivec2(floor(A/14.)); uvec2 h=h2(id,37u); vec4 r=vec4(h.x&255u,(h.x>>8)&255u,(h.x>>16)&255u,(h.y>>12)&255u)/255.;
    vec2 c=(vec2(id)+.12+.76*r.xy)*14.; float R=.40+1.7*r.w*r.w*r.w, k=step(.66,gNoise(A/90.)*.9+r.z*.35+.17*ch.z)*step(170.,az)*(1.-rock*.75)*(1.-dune); 
    float far=mirrored?1.:smoothstep(TUFTS-90.,TUFTS,length(P.xz-cameraPosition.xz)); vec2 q=A-c; float d=length(q);
    float cv=min(1.,R*R/(fp*fp*.6))*smoothstep(R+fp*.6,max(R-fp*.6,0.),d); alb=mix(alb,vec3(.072,.066,.034),cv*k*far); shade-=.45*cv*k*far;
    // its shadow, stretched away from the sun
    vec2 sd=normalize(uSunDir.xz+1e-5); float len=min(R*.9/max(uSunDir.y,.08),14.*.5), al=-dot(q,sd); float sw=smoothstep(R+fp*.5,R*.4,abs(dot(q,vec2(-sd.y,sd.x))))*smoothstep(-R,0.,al)*smoothstep(len+R,len*.3,al); shade-=.42*sw*k*min(1.,R/(fp*.8))*(1.-cv*far)*step(0.,uSunDir.y)*lit.x*(mirrored?1.:smoothstep(70.,110.,dc)); }
  if(fp<1.6&&dune<.9){ ivec2 id=ivec2(floor(A/4.7)); uvec2 h=h2(id,911u); vec4 r=vec4(h.x&255u,(h.x>>8)&255u,(h.x>>16)&255u,(h.y>>12)&255u)/255.;   // cobbles and dry tussocks
    float R=.14+.5*r.w*r.w*r.w, k=step(.62,n2*.35+r.z*.7)*step(107.,az)*(1.-road); vec2 q=A-(vec2(id)+.14+.72*r.xy)*4.7; float cv=min(1.,R*R*3.14/(fp*fp))*smoothstep(R+fp*.6,max(R-fp*.6,0.),length(q)); shade*=1.-.55*cv*k*(mirrored?1.:smoothstep(14.,40.,dc)); }
  // forest on the canal banks and salt scrub on the shore
  // the canal forest stands in clumps with open ground between (the crowns in exterior-land.js follow the same noise)
  float gv=lit.w*(lit.w>.01?mix(smoothstep(.41,.50,gNoise(A/58.+vec2(7.,0.))*.65+gNoise(A/19.)*.35),.45,smoothstep(14.,45.,fp)):0.), ss1=red>0.&&sh0<340.?saltScrub(A,sh0)*red:0.;
  if(red>0.&&sh0<340.&&!mirrored&&uSunDir.y>0.){ vec2 o=uSunDir.xz/max(uSunDir.y,.16)*3.4; float veg=saltScrub(A+o,sh0)*red; shade*=1.-.62*veg*(1.-ss1)*lit.x; }      // the belt's shadow on the open sand
  if(gv+ss1>.01){ float cl=gNoise(A/9.)*.5+gNoise(A/21.+4.)*.3+gn*.5, full=mirrored?1.:mix(.62,1.,smoothstep(500.,1300.,dc)); vec3 leaf=mix(vec3(.018,.030,.012),vec3(.085,.105,.042),smoothstep(.15,.75,cl)); leaf=mix(leaf,leaf*vec3(1.5,1.15,.7),step(.62,gNoise(A/34.+9.)));
    leaf=mix(vec3(.050,.046,.030),leaf,smoothstep(.62,1.,full));      // near by it is only the litter under the modelled crowns
    float m=clamp(max(gv,ss1)*1.4-(.4-cl*.55),0.,1.)*(mirrored?1.:mix(.45,1.,smoothstep(70.,240.,dc))); alb=mix(alb,leaf,m); N=normalize(N+vec3(gNoise(A/7.+3.)-.5,0.,gNoise(A/7.+31.)-.5)*1.1*m*smoothstep(9.,2.,fp)); shade*=mix(1.,.55+.6*cl,m); }
  // small relief
  float k=1.-ap*.9; vec2 dn=mix(ns*.42,ng*.38,cob)*k; float rp=0.;
  if(!mirrored&&fp<.05){ float ph=(P.x*.83+P.z*.56)/.14+lnNoise(P.xz*1.3)*7.; rp=cos(ph)*.16*smoothstep(.05,.012,fp)*(1.-cob)*(1.-ap)*(1.-road); }
  dn+=vec2(.83,.56)*rp; dn+=(vec2(lnNoise(A/6.3),lnNoise(A/6.3+51.))-.5)*(mix(.05,.16,wild)*(1.-ap)*(1.-road))*smoothstep(8.,1.,fp);
  vec3 d3=vec3(dn.x,0.,dn.y); float open=1.;
  if(rock>.02){ vec3 rn=vec3(0.); float tone=0., rr=smoothstep(.22,.7,rock), kf=face*mix(.5,1.,smoothstep(.01,.06,fp))*(mirrored?smoothstep(2.,1.3,fp):1.);   // in the mirror, far rock keeps only its modelled relief
    if(kf>.01) rockFace(P,N,max(fp,.01),rn,tone); rn*=kf; tone*=kf; d3+=rn*rr*1.25;
    alb*=mix(1.,clamp(1.+tone*1.15,.22,2.1),rr); open=mix(1.,smoothstep(.12,.56,lit.y)*clamp(1.+tone*.9,.3,1.2),rr); alb*=mix(1.,.66+.46*smoothstep(.2,.65,lit.y),rr);
    // beds a few metres thick, each its own shade: a lip that catches the light and a dark undercut below it
    float lf=smoothstep(7.,2.,fp)*rr; if(lf>.01){ float st=P.y/9.5+gNoise(A/64.)*3.4+gNoise(A/17.)*.7+gNoise(vec2(P.y/21.,4.))*1.6, bf=fract(st), bw=fp/9.5; lf*=smoothstep(.30,.66,gNoise(vec2(A.x-A.y,P.y*2.2)/52.+3.)); float steep=smoothstep(.96,.78,N.y), cut=smoothstep(.20+bw,.03,bf)*steep, lip=smoothstep(.70-bw,.93,bf)*steep;
      float side=gNoise(vec2(dot(A,vec2(.8,.6))/6.5+floor(st)*7.3,floor(st)))-.5; cut=max(cut,smoothstep(.05+fp*.03,.0,abs(side))*steep*.8);          // upright joints that stop at each bed
      alb*=1.+lf*(.30*(gHash(ivec2(int(floor(st)),19))-.5)+.20*lip-.42*cut); open*=1.-.5*cut*lf; d3+=lf*steep*(vec3(0.,.55,0.)*lip-vec3(0.,.5,0.)*cut+vec3(.8,0.,-.6)*side*.9); } }
  // hills: rills that keep their edges at middle distance, dark steep rock, pale sand lodged in the hollows
  float hill=max(smoothstep(.02,.30,rock),smoothstep(.035,.14,1.-N.y))*step(107.,az);
  if(hill>.01){ float steep=smoothstep(.07,.30,1.-N.y);
    alb*=mix(vec3(1.),vec3(.66,.63,.64),steep*hill);
    alb=mix(alb,vec3(.43,.31,.19)*(.9+.2*n3),smoothstep(.46,.30,lit.y)*(1.-steep)*hill*.7);
    alb*=1.+.34*smoothstep(.56,.76,lit.y)*hill;
    vec2 w=A+(vec2(gNoise(A/90.),gNoise(A/90.+17.))-.5)*60.;
    for(int i=0;i<2;i++){ float s=i==0?53.:19., vis=smoothstep(s*.40,s*.10,fp)*hill; if(vis<.02) continue;
      vec2 q=w/s+float(i)*13.7; float r0=abs(gNoise(q)*2.-1.), rx=abs(gNoise(q+vec2(.12,0.))*2.-1.), rz=abs(gNoise(q+vec2(0.,.12))*2.-1.);
      d3.xz+=clamp(vec2(rx-r0,rz-r0)/.12,-1.5,1.5)*.34*vis;
      alb*=1.+vis*(.20*smoothstep(.22,.0,r0)-.16*smoothstep(.30,.75,r0)); } }
  vec3 Nn=normalize(N+d3);
  float sh=wallSun(P)*lit.x, L2=wallGlare(P)*lit.x;
  vec3 E=uSunColor*max(dot(Nn,uSunDir),0.)*sh;
  E+=uSunColor*vec3(.52,.57,.56)*max(dot(Nn,uSunDir*vec3(1.,1.,-1.)),0.)*L2*step(0.,uSunDir.y);
  // the sky's light: rock standing on sunlit sand is lit from below as well; after sunset the glow in the west rakes the ground and the wall hands the rest of the sky back
  vec3 sky=uSkyAmb*(.62+.38*Nn.y)*(1.+.30*rock)*(1.+.85*uNight)+uSunColor*mix(vec3(.012),vec3(.052,.037,.025),rock)*smoothstep(-.02,.14,uSunDir.y)*(1.1-Nn.y);
  float west=smoothstep(-.06,-.015,uSunDir.y)*smoothstep(.15,.0,uSunDir.y);
  if(west>.01){ vec3 low=normalize(vec3(uSunDir.x,.12,uSunDir.z)); vec3 glow=lineSky(low); glow=mix(glow,vec3(dot(glow,vec3(.3,.6,.1)))*vec3(1.06,.98,.92),.62); sky+=glow*west*(.10+.34*pow(max(dot(Nn,normalize(vec3(low.x,.30,low.z))),0.),1.5)); }
  sky+=uSkyAmb*.55*uNight*exp(-(az-100.)/330.)*step(XW,X)*max(dot(Nn,vec3(0.,.8,-.6*sign(P.z))),0.);
  sky=mix(sky,vec3(dot(sky,vec3(.3,.6,.1)))*vec3(.96,1.,1.10),.60*uNight);      // the eye loses colour as the light goes
  vec3 c=alb*shade*(E*PI1+sky*mix(.36,1.,open)+lamp);
  c+=alb*uNight*vec3(1.,.70,.42)*(.10*exp(-(az-100.)/45.)+.02*exp(-(az-100.)/260.))*step(XW,X);   // light spilling through the glass
  // sand on the move in a gale
  if(uDust>.02||length(uWind)>9.){ float s=lnFbm(vec2(dot(P.xz,normalize(uWind.xz+1e-4)),dot(P.xz,normalize(vec2(-uWind.z,uWind.x)+1e-4))*4.)/22.-vec2(uTime*length(uWind.xz)/22.,0.));
    c=mix(c,(uSkyAmb*.6+uSunColor*.16*sh)*vec3(.9,.66,.42),smoothstep(.45,.8,s)*clamp(uDust*.8+(length(uWind)-9.)*.03,0.,.6)); }
  return c; }

// does a ray from outside meet the building? returns distance or -1; n: its face normal
float hitLine(vec3 P,vec3 R,out vec3 n){ vec3 iv=1./(R+vec3(1e-6)); vec3 o=vec3(P.x+uOriginX,P.yz);
  vec3 a=(vec3(XW,-50.,-100.)-o)*iv,b=(vec3(XE,TOP,100.)-o)*iv, lo=min(a,b), hi=max(a,b);
  float t0=max(max(lo.x,lo.y),lo.z),t1=min(min(hi.x,hi.y),hi.z); n=t0==lo.x?vec3(-sign(R.x),0.,0.):t0==lo.z?vec3(0.,0.,-sign(R.z)):vec3(0.,1.,0.);
  return t1>max(t0,0.)&&t0>0.?t0:-1.; }

// Radiance of open sea. depth: metres of water; V: from the eye; fp: pixel size
vec3 shadeSea(vec3 P,vec3 V,float depth,float shoreFoam,float fp,float dist){
  float t=uTime; vec2 p=P.xz; vec2 w=vec2(0.);
  w+=(textureLod(tWave,p/14.+t*vec2(.021,.013),log2(max(fp,1e-3)*512./14.)).xy*2.-1.)*.55*smoothstep(1.2,.08,fp);
  w+=(textureLod(tWave,p.yx/56.+t*vec2(-.010,.012),log2(max(fp,1e-3)*512./56.)).xy*2.-1.)*.6*smoothstep(6.,.4,fp);
  w+=(textureLod(tWave,p/280.+t*vec2(.0045,.0035),log2(max(fp,1e-3)*512./280.)).xy*2.-1.)*.55*smoothstep(40.,3.,fp);
  float calm=mix(.10,.26,lnNoise((p+vec2(uOriginX,0.))/900.+t*.004))*mix(.35,1.,smoothstep(.0,4.,depth));
  vec3 N=normalize(vec3(w.x*calm,1.,w.y*calm));
  float c0=max(dot(N,-V),.0), rough=.05+.10*smoothstep(.05,4.,fp)+.08*smoothstep(3.,9.,fp); float F=.02+.98*pow(1.-c0,5.)*mix(1.,.62,smoothstep(.1,3.,fp));
  vec3 R=reflect(V,N); R.y=abs(R.y)+.012; R=normalize(R);
  vec3 sky=lineSky(R); vec3 fn; float hb=hitLine(P,R,fn);
  if(hb>0.){ vec3 q=reflect(R,fn); vec3 face=lineSky(normalize(vec3(q.x,abs(q.y)+.01,q.z)))*.86; sky=mix(face+uNight*vec3(.05,.036,.022),sky,smoothstep(3000.,30000.,hb)); }
  // light going down, off the sand and back up
  float sh=wallSun(P); vec3 Ed=(uSunColor*max(uSunDir.y,0.)*sh*PI1*.93+uSkyAmb*.95);
  vec3 bed=vec3(.55,.48,.36)*(.72+.5*lnFbm((p+vec2(uOriginX,0.))/31.)); vec3 k=vec3(.40,.058,.060);
  float path=depth*(1.+1./max(.66,1.)); vec3 T=exp(-k*path*1.15);
  vec3 body=Ed*(bed*T+mix(vec3(.003,.021,.042),vec3(.001,.032,.040),smoothstep(-3500.,-2000.,P.x+uOriginX))*(1.-T));
  // fine web of refracted light on the bed
  if(fp<.2){ float ca=textureLod(tWave,p/6.+t*.03,2.).x+textureLod(tWave,p.yx/7.-t*.027,2.).y; body+=body*T.g*sh*smoothstep(.10,.0,abs(ca-1.))*.8*smoothstep(.2,.03,fp); }
  vec3 H=normalize(uSunDir-V); float nh=max(dot(N,H),0.), a=rough*rough+.0006, d=nh*nh*(a*a-1.)+1.; float D=a*a/(3.1416*d*d);
  float Fs=.02+.98*pow(1.-max(dot(H,uSunDir),0.),5.);
  vec3 c=mix(body,sky,F)+uSunColor*sh*min(D*Fs*.25/max(max(c0,.06)*1.,.06),60.)*max(uSunDir.y,0.);
  float lace=lnFbm((p+vec2(uOriginX,0.))*.35+vec2(t*.12,0.)); float swash=.10+.07*sin(t*.55+lace*6.+(P.x+uOriginX)*.02);
  float foam=smoothstep(swash+.07,swash-.03,depth)*smoothstep(.35,.62,lace+.12)*shoreFoam;
  return mix(c,Ed*.8,clamp(foam,0.,.85)); }

// Heights for the mirror. The map level follows the length of the ray as well as the camera, so that a crest is never
// finer than the steps that look for it: ridges come out as clean lines instead of torn ones.
vec4 mirGround(vec2 p,float t){ float b; int l=gLayer(p,b); float q=max(float(l)+b,min(max(log2(max(t*.024,1.))*.5,2.3+log2(max(t/1100.,.001))*.9),3.8)); l=int(q); b=q-float(l); vec4 a=gTap(p,l); if(b>.01) a=mix(a,gTap(p,l+1),b); return a; }
float clearance(vec3 P,vec3 R,float t){ vec3 p=P+R*t; return p.y-max(mirGround(p.xz,t).x,SEA)+gDrop(p.xz); }
// What the mirror sees. P on the glass, R leaving it, outward.
vec3 mirrorWorld(vec3 P,vec3 R,float d0,float pix){
  // a sheet of slightly tilted panes smears the clouds, and the coating greys them
  vec3 sky=lineSky(vec3(R.x,max(R.y,0.),R.z))*.22+(lineSky(normalize(vec3(R.x,max(R.y,0.)+.22,R.z+.25)))+lineSky(normalize(vec3(R.x+.35,max(R.y-.12,0.),R.z)))+lineSky(normalize(vec3(R.x-.35,max(R.y,0.)+.08,R.z-.2))))*.26;
  sky=mix(sky,vec3(dot(sky,vec3(.25,.6,.15)))*vec3(.97,1.02,.95),.6); float mu=dot(R,uSunDir);
  vec3 sun=uSunColor*(75.*smoothstep(.99994,.999985,mu)+.35*pow(max(mu,0.),1800.))*step(0.,uSunDir.y);
  float rz=max(abs(R.z),1e-4), t=0., hit=-1., eb=1e9, tb=0.; int seek=0;
  float mn=1e9, tm=0., cov=1.;                                   // the nearest miss, as an angle, and where it was
  float flatT=R.y<0.?max((GRADE-P.y)/R.y,.01):1e9; vec3 q=P+R*min(flatT,2e5);
  if(abs(P.z)>99.&&abs(q.z)<205.&&q.x+uOriginX>-1500.) hit=flatT;       // lands on the graded strip
  else {
    t=abs(P.z)>99.?95./rz:1.; float ta=t,ea=1e9; tb=t;            // the last two samples
    if(R.y>.6||P.y+R.y*t>1500.) t=1e9;
    for(int i=0;i<MARCH_STEPS&&t<1.4e5;i++){ float e=clearance(P,R,t);
      // a crest may have slipped between two samples: look for the lowest point there
      if(seek<5&&e>0.&&eb<ea&&eb<e&&eb<(t-ta)*.7){ seek++; float m=0., low=1e9; for(int j=1;j<5&&low>0.;j++){ float n=mix(ta,t,float(j)*.2), h=clearance(P,R,n); if(h<low){ low=h; m=n; } }
        if(low<0.){ e=-1.; tb=ta; t=m; } else if(low<mn*m){ mn=low/m; tm=m; } }
      if(e<0.){ float a=tb,b=t; for(int j=0;j<5;j++){ float m=(a+b)*.5; if(clearance(P,R,m)<0.) b=m; else a=m; } float ca=max(clearance(P,R,a),0.), cb=min(clearance(P,R,b),0.); hit=mix(a,b,ca/max(ca-cb,1e-4)); break; }
      if(e<mn*t){ mn=e/t; tm=t; }
      if(P.y+R.y*t>1500.&&R.y>=0.) break; ta=tb; ea=eb; tb=t; eb=e; t+=max(max(e*(.8+clamp(R.y*1.5,0.,.25)),t*(mix(.028,.062,smoothstep(0.,14.,float(i)))+.07*smoothstep(.45,1.,float(i)/float(MARCH_STEPS)))*(44./float(MARCH_STEPS))),6.); } }
  if(hit<0.&&t>1.&&t<1.4e5&&eb<min(tb*.004,5.)) hit=tb;                      // out of steps while skimming a crest: call it rock, not a hole of sky
  // a ray that only just clears a crest shares its pixel between rock and sky, so crests stay clean instead of speckled
  if(hit<0.&&mn<pix*2.4){ hit=tm; cov=1.-smoothstep(0.,pix*2.4,mn); }
  if(hit<0.) return sky+sun;
  vec3 p=P+R*hit; vec4 g=mirGround(p.xz,hit); float d=d0+hit; float fp=d*pix/max(.12,abs(R.y)); vec3 c;
  if(g.x<SEA) c=shadeSea(vec3(p.x,SEA,p.z),R,SEA-g.x,0.,max(fp,.05),d);
  else { vec3 N=vec3(g.y,0.,g.z); N.y=sqrt(max(0.,1.-dot(N,N))); c=shadeGround(vec3(p.x,g.x,p.z),N,g.w,d*pix/max(.3,abs(dot(N,R))),true); }
  return mix(sky+sun,airOut(c,P.y,R,hit),cov); }
`;

/** ShaderMaterial with the outdoor uniforms and GLSL. */
export function outdoor({ ground, ...o }) {
  const m = shaderMaterial({ ...o, uniforms: { ...o.uniforms, ...G }, fragmentShader: `#define MARCH_STEPS ${march}\n#define TUFTS ${tufts}.\n` + groundGLSL() + o.fragmentShader });
  if (ground) m.vertexShader = 'uniform float uOriginX;\n' + vertexGround() + o.vertexShader;
  return m;
}
// the few helpers the vertex shaders need
const vertexGround = () => STEP_GLSL + /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray tHgt; uniform vec4 uLay[${LAYERS}];
float gDrop(vec2 p){ float d=max(distance(p,cameraPosition.xz)-2500.,0.); return d*d/1.472e7; }
vec4 gTap(vec2 p,int l){ return textureLod(tHgt,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.); }
vec4 ground(vec2 p){ vec2 q=abs(p-cameraPosition.xz); float d=max(q.x,q.y); int l=${LAYERS - 1}; float b=0.;
  for(int i=0;i<${LAYERS - 1};i++){ float r=uLay[i].w*${f(REACH)}; if(d<r){ b=smoothstep(.72,1.,d/r); l=i; break; } }
  vec4 a=gTap(p,l); if(b>0.) a=mix(a,gTap(p,l+1),b); return a; }
`;

/** Bakes and re-centres the height maps. */
export function createMaps(ctx) {
  march = { low: 22, medium: 40 }[ctx.q.name] || 44; tufts = { low: 540, medium: 770 }[ctx.q.name] || 880; RES = { low: 512, medium: 768 }[ctx.q.name] || 1024; REACH = RES / 2 - 84;
  G.uLay.value.forEach((v, l) => { v.z = TEXEL[l] * RES / 2; });
  const { renderer } = ctx, opt = { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false };
  const hgt = new THREE.WebGLArrayRenderTarget(RES, RES, LAYERS, { ...opt, type: THREE.HalfFloatType });
  const vis = new THREE.WebGLArrayRenderTarget(RES, RES, LAYERS, { ...opt, type: THREE.UnsignedByteType });
  const raw = new THREE.WebGLRenderTarget(RES, RES, { ...opt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.FloatType, format: THREE.RGFormat });
  const wad = new THREE.WebGLArrayRenderTarget(RES, RES, LAYERS, { ...opt, type: THREE.UnsignedByteType });
  G.tHgt.value = hgt.texture; G.tVis.value = vis.texture; G.tWad.value = wad.texture;
  G.tSand.value = tex('textures/desert_sand_albedo.webp', { srgb: true }); G.tSandN.value = tex('textures/desert_sand_normal.webp');
  G.tGrav.value = tex('textures/gravel_light_albedo.webp', { srgb: true }); G.tGravN.value = tex('textures/gravel_light_normal.webp'); G.tWave.value = tex('water/water_normal.webp');
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qs.add(quad);
  const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', off = { depthTest: false, depthWrite: false };
  const uC = { value: new THREE.Vector4() }, uOct = { value: 8 }, uL = { value: 0 }, uSun = { value: new THREE.Vector3() };
  const heightM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tGeo: G.tGeo, tNet: G.tNet, uC, uOct }, fragmentShader: GEO_GLSL + /* glsl */`
    varying vec2 vUv; uniform vec4 uC; uniform int uOct;
    void main(){ gl_FragColor=vec4(landHeight(uC.x+(vUv.x*2.-1.)*uC.z,uC.y+(vUv.y*2.-1.)*uC.z,uOct),0.,1.); }` });
  const wadM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tGeo: G.tGeo, tNet: G.tNet, uC }, fragmentShader: GEO_GLSL + /* glsl */`
    varying vec2 vUv; uniform vec4 uC;
    void main(){ vec2 p=uC.xy+(vUv*2.-1.)*uC.z; gl_FragColor=uC.w<100.?wadi(p,uC.w*1.6):vec4(0.); }` });
  // slopes from the finished heights: one evaluation of the terrain per texel instead of five
  const slopeM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tRaw: { value: raw.texture }, uC }, fragmentShader: /* glsl */`uniform highp sampler2D tRaw; uniform vec4 uC;
    float H(ivec2 p){ return texelFetch(tRaw,clamp(p,ivec2(0),ivec2(textureSize(tRaw,0)-1)),0).x; }
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec2 a=texelFetch(tRaw,p,0).xy; vec3 n=normalize(vec3(H(p-ivec2(1,0))-H(p+ivec2(1,0)),2.*uC.w,H(p-ivec2(0,1))-H(p+ivec2(0,1)))); gl_FragColor=vec4(a.x,n.x,n.z,a.y); }` });
  // sunlight past the mountains, marched through the height maps
  const visM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tGeo: G.tGeo, tHgt: G.tHgt, uLay: G.uLay, uL, uSun, uOriginX: ctx.U.uOriginX }, fragmentShader: GEO_GLSL + GROVE_GLSL + /* glsl */`precision highp sampler2DArray; uniform float uOriginX;
    varying vec2 vUv; uniform sampler2DArray tHgt; uniform vec4 uLay[${LAYERS}]; uniform int uL; uniform vec3 uSun;
    float H(vec2 p){ for(int l=uL;l<${LAYERS};l++){ vec2 q=(p-uLay[l].xy)/(2.*uLay[l].z)+.5; if(q.x>.004&&q.y>.004&&q.x<.996&&q.y<.996) return textureLod(tHgt,vec3(q,float(l)),0.).x; } return -10.; }
    void main(){ vec4 c=uLay[uL]; vec2 p=c.xy+(vUv*2.-1.)*c.z; float y=max(H(p),-3.)+c.w*.12+.4, t=c.w*2., v=1.;
      if(uSun.y<=0.) v=0.; else for(int i=0;i<44;i++){ if(y+uSun.y*t>1500.||t>40000.) break; float d=y+uSun.y*t-H(p+uSun.xz*t); v=min(v,.5+d/(t*.018+c.w*.8)); if(v<=0.) break; t*=1.17; t+=c.w*.5; }
      // openness: how far a point stands above the mean of its surroundings, at two sizes
      float o=0., h=H(p); for(int k=0;k<8;k++){ float a=float(k)*.7854; vec2 e=vec2(cos(a),sin(a)); o+=(h-H(p+e*max(c.w*2.,9.)))/max(c.w*2.,9.)*.6+(h-H(p+e*max(c.w*6.,34.)))/max(c.w*6.,34.); }
      vec2 A=p+vec2(uOriginX,0.); float s=A.x<8000.?shoreDist(A.x,A.y,geoRow(A.x,0).z):1e4;
      gl_FragColor=vec4(smoothstep(0.,1.,v),clamp(.5+o*.11,0.,1.),clamp(s/680.+.25,0.,1.),grove(A)); }` });
  const pass = (m, rt, l) => { quad.material = m; const p = renderer.getRenderTarget(); renderer.setRenderTarget(rt, l); renderer.render(qs, qc); renderer.setRenderTarget(p); };
  const cen = TEXEL.map(() => ({ X: 1e9, z: 1e9 })), dirtyVis = new Set(); let sunKey = '';
  function bake(l, X, z) {
    const c = cen[l], t = TEXEL[l]; c.X = X; c.z = z; uC.value.set(X, z, t * RES / 2, t); uOct.value = OCT[l]; place(); pass(heightM, raw, 0); pass(slopeM, hgt, l); pass(wadM, wad, l); if (l) dirtyVis.add(l);
  }
  function place() { cen.forEach((c, l) => { if (c.X < 1e8) G.uLay.value[l].set(c.X - ctx.originX, c.z, TEXEL[l] * RES / 2, TEXEL[l]); }); }
  /** Keep every map centred; at most two bakes a frame unless something is stale. */
  function update(X, z) {
    place(); let n = 0;
    for (let l = 0; l < LAYERS; l++) {
      const t = TEXEL[l], step = 16 * t, c = cen[l], d = Math.max(Math.abs(X - c.X), Math.abs(z - c.z));
      if (d > 75 * t || (n < 1 && d > 40 * t)) { bake(l, Math.round(X / step) * step, Math.round(z / step) * step); n++; }
    }
    const s = ctx.U.uSunDir.value, key = s.x.toFixed(3) + s.y.toFixed(3) + s.z.toFixed(3);
    if (key !== sunKey) { sunKey = key; for (let l = 1; l < LAYERS; l++) dirtyVis.add(l); }
    const all = ctx.shot || n > 2;
    for (const l of [...dirtyVis]) { uL.value = l; uSun.value.copy(s); pass(visM, vis, l); dirtyVis.delete(l); if (!all) break; }
  }
  return { update, place, hgt, vis, wad };
}
