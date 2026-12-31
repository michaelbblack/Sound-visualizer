// Height maps, ground and sea shading shared by the terrain, the sea and the
// mirror. Everything seen outdoors is shaded by the same GLSL, so the desert in
// the wall matches the desert in front of it.
import * as THREE from 'three';
import { shaderMaterial } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { X_WEST, X_EAST, HEIGHT } from '../config.js';
import { GEO_GLSL, geoTable, GRADE_Y, SEA_Y } from './exterior-geo.js';

// Nested square height maps around the camera. Each texel is 4 times the last.
const RES = 512, LAYERS = 6, TEXEL = [1, 4, 16, 64, 256, 1024], OCT = [8, 8, 7, 6, 4, 3];
const REACH = 176;                    // texels around the camera that are always valid

export const G = {                    // uniforms every outdoor shader needs
  tGeo: { value: geoTable }, tHgt: { value: null }, tVis: { value: null },
  uLay: { value: TEXEL.map(t => new THREE.Vector4(0, 0, t * RES / 2, t)) },
  tSand: { value: null }, tSandN: { value: null }, tGrav: { value: null }, tGravN: { value: null }, tWave: { value: null },
};

let march = 44;                        // ray steps for mountains in the mirror, fewer on weak machines
const f = v => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
export const GROUND_GLSL = GEO_GLSL + /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray tHgt, tVis; uniform vec4 uLay[${LAYERS}];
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
float groundVis(vec2 p){ float b; int l=max(gLayer(p,b),1); return textureLod(tVis,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.).r; }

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

vec3 airOut(vec3 col,float y0,vec3 V,float d){
  float my=clamp(y0+V.y*d*.5,0.,500.); float b=(1./26000.+uDust*uDust/260.)*exp(-my/1400.);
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
// Radiance of open ground. fp: size of a pixel on the ground, metres
vec3 shadeGround(vec3 P,vec3 N,float rock,float fp,bool mirrored){
  float X=P.x+uOriginX, az=abs(P.z); vec2 A=vec2(X,P.z);
  vec4 g=geoRow(X,1); float dune=geoRow(X,0).w;
  float n1=lnFbm(A/520.), n2=lnNoise(A/43.), n3=lnNoise(A/9.);
  float wild=smoothstep(330.,520.,az+60.*(n2-.5));
  // colours after satellite imagery
  vec3 plain=mix(vec3(.45,.355,.245),vec3(.60,.50,.375),smoothstep(.25,.7,n1+.25*(n2-.5)));
  vec3 orange=mix(vec3(.50,.285,.135),vec3(.60,.39,.215),smoothstep(.25,.72,n1));
  vec3 soil=mix(plain,orange,dune*smoothstep(.15,.5,dune+.5*(n1-.5)));
  // braided wadi channels: pale silt between darker cobble bars
  float br=abs(lnFbm(A*vec2(.0016,.0042)+vec2(0.,lnNoise(A/300.)))-.48); float wadi=smoothstep(.045,.0,br)*wild*(1.-dune*.8);
  soil=mix(soil,vec3(.60,.52,.41),wadi*.7); soil*=1.-.09*smoothstep(.05,.075,br)*smoothstep(.12,.08,br)*wild*(1.-dune);
  // granite, darker and more basaltic towards the plateau
  float strat=lnFbm(vec2(A.x+A.y,P.y*3.)/70.), vein=lnFbm(A/160.+9.)*.6+lnFbm(A/17.+3.)*.4;
  vec3 gran=mix(vec3(.17,.105,.078),vec3(.37,.235,.165),smoothstep(.25,.75,strat*.6+vein*.5)); gran=mix(gran,vec3(.14,.105,.092)*(.7+.7*vein),dune*.75);
  float scree=smoothstep(.72,.93,N.y+(n3-.5)*.12);
  vec3 alb=mix(soil,mix(gran,soil*.62,scree*.38),rock);
  // the construction scar: scraped, paler, with grader lines along the wall
  float scar=(1.-wild)*(1.-rock);
  float lines=lnNoise(vec2(X/75.,P.z/1.3))*.55+lnNoise(vec2(X/210.,P.z/6.))*.45, lf=smoothstep(2.5,.4,fp);
  alb=mix(alb,mix(alb,vec3(.55,.465,.36),.55)*(1.+(lines-.5)*.30*lf),scar);
  float cob=mix(.45,1.,smoothstep(.35,.65,n2))*(1.-dune*.8); cob=max(cob*(1.-wadi*.5),rock);
  // close detail from the two photographed grounds, tiled at two scales
  vec2 u=P.xz/5., v=P.xz/11.2, r1=P.xz/20., r2=P.zx/56.; vec3 ts,tg; vec2 ns,ng; float lod=log2(max(fp,1e-4)*1024./5.)+(mirrored?.4:0.);
  if(mirrored){ ts=textureLod(tSand,u,lod).rgb*.6+textureLod(tSand,v.yx,lod-1.2).rgb*.4; tg=textureLod(tGrav,P.xz/2.8,lod+.8).rgb*.6+textureLod(tGrav,v.yx,lod-1.2).rgb*.4; ns=ng=vec2(0.); }
  else { float far2=smoothstep(.01,.08,fp)*.45+.08; ts=mix(texture(tSand,u).rgb,texture(tSand,v.yx).rgb,far2); tg=mix(texture(tGrav,P.xz/2.8).rgb,texture(tGrav,v.yx).rgb,far2);
    ns=texture(tSandN,u).xy*2.-1.; ng=texture(tGravN,P.xz/2.8).xy*2.-1.; ng+=(texture(tGravN,v).xy*2.-1.)*(rock+.1); }
  alb*=mix(ts/SAND_M,tg/GRAV_M,cob);
  // haul road: two lanes of rolled gravel, wheel tracks, windrow on the outside
  float rd=az-124.+1.6*sin(X/310.); float rw=.4+fp*.7, rk=smoothstep(1.4,.3,fp), road=smoothstep(7.+rw,7.-rw,abs(rd)+(n3-.5)*.9*rk);
  float track=smoothstep(.75,.2,abs(abs(abs(rd)-3.3)-.95));
  alb=mix(alb,vec3(.40,.345,.275)*(.9+.2*n3)*(1.+(.16*track-.1*smoothstep(.6,0.,abs(rd)))*rk),road*.8);
  alb=mix(alb,vec3(.46,.40,.32),smoothstep(1.3+rw,.2,abs(rd-8.3))*.6*rk);
  // concrete apron at the foot of the glass
  float ap=smoothstep(106.+max(.05,fp),106.-max(.05,fp),az)*mix(.25,1.,smoothstep(5.,.6,fp)); vec2 aj=abs(fract(vec2(P.x/5.,(az-101.)/5.))-.5)*5.; float jl=smoothstep(2.47,2.49,max(aj.x,aj.y))*smoothstep(.06,.01,fp);
  alb=mix(alb,vec3(.50,.47,.42)*(.92+.16*n3)*(1.-.5*jl)*(1.-.12*n2),ap);
  // distant scrub, once the modelled plants have ended
  float sc=smoothstep(.62,.80,lnNoise(A/2.7))*smoothstep(.35,.7,n1+.4*(n2-.5)); sc*=smoothstep(3.5,.8,fp)*wild*(1.-dune*.7)*(1.-rock*.6);
  float far=smoothstep(180.,300.,length(P.xz-cameraPosition.xz)); alb=mix(alb,vec3(.16,.15,.085),sc*.5*far);
  alb*=1.-.10*wild*(1.-dune)*smoothstep(.8,3.5,fp)*smoothstep(.35,.7,n1);
  // small relief
  float k=1.-ap*.9; vec2 dn=mix(ns*.42,ng*.38,cob)*k; float rp=0.;
  if(!mirrored&&fp<.05){ float ph=(P.x*.83+P.z*.56)/.14+lnNoise(P.xz*1.3)*7.; rp=cos(ph)*.16*smoothstep(.05,.012,fp)*(1.-cob)*(1.-ap)*(1.-road); }
  dn+=vec2(.83,.56)*rp; dn+=(vec2(lnNoise(A/6.3),lnNoise(A/6.3+51.))-.5)*(mix(.05,.12,wild)*(1.-ap)*(1.-road))*smoothstep(8.,1.,fp);
  if(rock>.01){ vec2 big=textureLod(tGravN,r1,log2(fp*1024./20.)).xy*1.1+textureLod(tGravN,r2,log2(fp*1024./56.)).yx*1.5-1.3;     // boulders and ledges, borrowed from the photographed gravel
    dn+=rock*(big*1.25+(vec2(gFbm(A/60.,4),gFbm(A/60.+31.,4))-.5)*.8*smoothstep(30.,5.,fp)); alb*=mix(1.,dot(textureLod(tGrav,r2,log2(fp*1024./56.)+.5).rgb/GRAV_M,vec3(.333)),rock*.6); }
  vec3 Nn=normalize(N+vec3(dn.x,0.,dn.y));
  float sv=groundVis(P.xz), sh=wallSun(P)*sv, L2=wallGlare(P)*groundVis(P.xz);
  vec3 E=uSunColor*max(dot(Nn,uSunDir),0.)*sh;
  E+=uSunColor*vec3(.70,.745,.77)*max(dot(Nn,uSunDir*vec3(1.,1.,-1.)),0.)*L2*step(0.,uSunDir.y);
  vec3 c=alb*(E*PI1+uSkyAmb*(.62+.38*Nn.y)+uSunColor*.012*(1.-Nn.y));
  c*=1.-.25*rock*smoothstep(.6,.3,vein);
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
  float c0=max(dot(N,-V),.0), rough=.05+.10*smoothstep(.05,4.,fp); float F=.02+.98*pow(1.-c0,5.)*mix(1.,.62,smoothstep(.1,3.,fp));
  vec3 R=reflect(V,N); R.y=abs(R.y)+.012; R=normalize(R);
  vec3 sky=lineSky(R); vec3 fn; float hb=hitLine(P,R,fn);
  if(hb>0.){ vec3 q=reflect(R,fn); vec3 face=lineSky(normalize(vec3(q.x,abs(q.y)+.01,q.z)))*.86; sky=mix(face+uNight*vec3(.05,.036,.022),sky,smoothstep(3000.,30000.,hb)); }
  // light going down, off the sand and back up
  float sh=wallSun(P); vec3 Ed=(uSunColor*max(uSunDir.y,0.)*sh*PI1*.93+uSkyAmb*.95);
  vec3 bed=vec3(.55,.48,.36)*(.72+.5*lnFbm((p+vec2(uOriginX,0.))/31.)); vec3 k=vec3(.40,.062,.050);
  float path=depth*(1.+1./max(.66,1.)); vec3 T=exp(-k*path*1.15);
  vec3 body=Ed*(bed*T+vec3(.003,.021,.042)*(1.-T));
  // fine web of refracted light on the bed
  if(fp<.2){ float ca=textureLod(tWave,p/6.+t*.03,2.).x+textureLod(tWave,p.yx/7.-t*.027,2.).y; body+=body*T.g*sh*smoothstep(.10,.0,abs(ca-1.))*.8*smoothstep(.2,.03,fp); }
  vec3 H=normalize(uSunDir-V); float nh=max(dot(N,H),0.), a=rough*rough+.0006, d=nh*nh*(a*a-1.)+1.; float D=a*a/(3.1416*d*d);
  float Fs=.02+.98*pow(1.-max(dot(H,uSunDir),0.),5.);
  vec3 c=mix(body,sky,F)+uSunColor*sh*min(D*Fs*.25/max(max(c0,.06)*1.,.06),60.)*max(uSunDir.y,0.);
  float lace=lnFbm((p+vec2(uOriginX,0.))*.35+vec2(t*.12,0.)); float swash=.10+.07*sin(t*.55+lace*6.+(P.x+uOriginX)*.02);
  float foam=smoothstep(swash+.07,swash-.03,depth)*smoothstep(.35,.62,lace+.12)*shoreFoam;
  return mix(c,Ed*.8,clamp(foam,0.,.85)); }

float clearance(vec3 P,vec3 R,float t){ vec3 p=P+R*t; return p.y-max(ground(p.xz).x,SEA)+gDrop(p.xz); }
// What the mirror sees. P on the glass, R leaving it, outward.
vec3 mirrorWorld(vec3 P,vec3 R,float d0,float pix){
  vec3 sky=lineSky(vec3(R.x,max(R.y,0.),R.z)); float mu=dot(R,uSunDir);
  vec3 sun=uSunColor*(75.*smoothstep(.99994,.999985,mu)+.35*pow(max(mu,0.),1800.))*step(0.,uSunDir.y);
  float out0=abs(P.z)<99.?0.:(abs(P.z)-100.), rz=max(abs(R.z),1e-4), t=0., hit=-1.;
  float flatT=R.y<0.?(GRADE-P.y)/R.y:1e9; vec3 q=P+R*min(flatT,2e5);
  if(abs(P.z)>99.&&abs(q.z)<430.&&q.x+uOriginX>-1500.) hit=flatT;       // lands on the graded strip
  else {
    t=abs(P.z)>99.?330./rz:1.; float ta=t,tb=t,ea=1e9,eb=1e9;            // the last two samples
    if(R.y>.6||P.y+R.y*t>1500.) t=1e9;
    for(int i=0;i<MARCH_STEPS&&t<1.4e5;i++){ float e=clearance(P,R,t);
      // a crest may have slipped between two samples: look for the lowest point there
      if(e>0.&&eb<ea&&eb<e&&eb<(t-ta)*.3){ float a=ta,b=t; for(int j=0;j<5;j++){ float m1=mix(a,b,.38),m2=mix(a,b,.62); if(clearance(P,R,m1)<clearance(P,R,m2)) b=m2; else a=m1; }
        float m=(a+b)*.5; if(clearance(P,R,m)<0.){ e=-1.; tb=ta; t=m; } }
      if(e<0.){ float a=tb,b=t; for(int j=0;j<7;j++){ float m=(a+b)*.5; if(clearance(P,R,m)<0.) b=m; else a=m; } hit=b; break; }
      if(P.y+R.y*t>1500.&&R.y>=0.) break; ta=tb; ea=eb; tb=t; eb=e; t+=max(max(e*.8,t*mix(.03,.08,smoothstep(0.,14.,float(i)))*(44./float(MARCH_STEPS))),6.); } }
  if(hit<0.) return sky+sun;
  vec3 p=P+R*hit; vec4 g=ground(p.xz); float d=d0+hit; float fp=d*pix/max(.12,abs(R.y)); vec3 c;
  if(g.x<SEA) c=shadeSea(vec3(p.x,SEA,p.z),R,SEA-g.x,0.,max(fp,.05),d);
  else { vec3 N=vec3(g.y,0.,g.z); N.y=sqrt(max(0.,1.-dot(N,N))); c=shadeGround(vec3(p.x,g.x,p.z),N,g.w,d*pix/max(.3,abs(dot(N,R))),true); }
  return airOut(c,P.y,R,hit); }
`;

/** ShaderMaterial with the outdoor uniforms and GLSL. */
export function outdoor({ ground, ...o }) {
  const m = shaderMaterial({ ...o, uniforms: { ...o.uniforms, ...G }, fragmentShader: `#define MARCH_STEPS ${march}\n` + GROUND_GLSL + o.fragmentShader });
  if (ground) m.vertexShader = 'uniform float uOriginX;\n' + VERTEX_GROUND + o.vertexShader;
  return m;
}
// the few helpers the vertex shaders need
const VERTEX_GROUND = /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray tHgt; uniform vec4 uLay[${LAYERS}];
float gDrop(vec2 p){ float d=max(distance(p,cameraPosition.xz)-2500.,0.); return d*d/1.472e7; }
vec4 gTap(vec2 p,int l){ return textureLod(tHgt,vec3((p-uLay[l].xy)/(2.*uLay[l].z)+.5,float(l)),0.); }
vec4 ground(vec2 p){ vec2 q=abs(p-cameraPosition.xz); float d=max(q.x,q.y); int l=${LAYERS - 1}; float b=0.;
  for(int i=0;i<${LAYERS - 1};i++){ float r=uLay[i].w*${f(REACH)}; if(d<r){ b=smoothstep(.72,1.,d/r); l=i; break; } }
  vec4 a=gTap(p,l); if(b>0.) a=mix(a,gTap(p,l+1),b); return a; }
`;

/** Bakes and re-centres the height maps. */
export function createMaps(ctx) {
  march = { low: 26, medium: 34 }[ctx.q.name] || 44;
  const { renderer } = ctx, opt = { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false };
  const hgt = new THREE.WebGLArrayRenderTarget(RES, RES, LAYERS, { ...opt, type: THREE.HalfFloatType });
  const vis = new THREE.WebGLArrayRenderTarget(RES, RES, LAYERS, { ...opt, type: THREE.UnsignedByteType });
  G.tHgt.value = hgt.texture; G.tVis.value = vis.texture;
  G.tSand.value = tex('textures/desert_sand_albedo.webp', { srgb: true }); G.tSandN.value = tex('textures/desert_sand_normal.webp');
  G.tGrav.value = tex('textures/gravel_light_albedo.webp', { srgb: true }); G.tGravN.value = tex('textures/gravel_light_normal.webp'); G.tWave.value = tex('water/water_normal.webp');
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qs.add(quad);
  const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', off = { depthTest: false, depthWrite: false };
  const uC = { value: new THREE.Vector4() }, uOct = { value: 8 }, uL = { value: 0 }, uSun = { value: new THREE.Vector3() };
  const heightM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tGeo: G.tGeo, uC, uOct }, fragmentShader: GEO_GLSL + /* glsl */`
    varying vec2 vUv; uniform vec4 uC; uniform int uOct;
    void main(){ vec2 p=uC.xy+(vUv*2.-1.)*uC.z; float e=max(uC.w,2.)*.5; vec2 a=landHeight(p.x,p.y,uOct);
      float dx=landHeight(p.x+e,p.y,uOct).x-landHeight(p.x-e,p.y,uOct).x, dz=landHeight(p.x,p.y+e,uOct).x-landHeight(p.x,p.y-e,uOct).x;
      vec3 n=normalize(vec3(-dx,2.*e,-dz)); gl_FragColor=vec4(a.x,n.x,n.z,a.y); }` });
  // sunlight past the mountains, marched through the height maps
  const visM = new THREE.ShaderMaterial({ ...off, vertexShader: vs, uniforms: { tHgt: G.tHgt, uLay: G.uLay, uL, uSun }, fragmentShader: /* glsl */`precision highp sampler2DArray;
    varying vec2 vUv; uniform sampler2DArray tHgt; uniform vec4 uLay[${LAYERS}]; uniform int uL; uniform vec3 uSun;
    float H(vec2 p){ for(int l=uL;l<${LAYERS};l++){ vec2 q=(p-uLay[l].xy)/(2.*uLay[l].z)+.5; if(q.x>.004&&q.y>.004&&q.x<.996&&q.y<.996) return textureLod(tHgt,vec3(q,float(l)),0.).x; } return -10.; }
    void main(){ vec4 c=uLay[uL]; vec2 p=c.xy+(vUv*2.-1.)*c.z; float y=max(H(p),-3.)+c.w*.12+.4, t=c.w*2., v=1.;
      if(uSun.y<=0.) v=0.; else for(int i=0;i<44;i++){ if(y+uSun.y*t>1500.||t>40000.) break; float d=y+uSun.y*t-H(p+uSun.xz*t); v=min(v,.5+d/(t*.018+c.w*.8)); if(v<=0.) break; t*=1.17; t+=c.w*.5; }
      gl_FragColor=vec4(vec3(smoothstep(0.,1.,v)),1.); }` });
  const pass = (m, rt, l) => { quad.material = m; const p = renderer.getRenderTarget(); renderer.setRenderTarget(rt, l); renderer.render(qs, qc); renderer.setRenderTarget(p); };
  const cen = TEXEL.map(() => ({ X: 1e9, z: 1e9 })), dirtyVis = new Set(); let sunKey = '';
  function bake(l, X, z) {
    const c = cen[l], t = TEXEL[l]; c.X = X; c.z = z; uC.value.set(X, z, t * RES / 2, t); uOct.value = OCT[l]; place(); pass(heightM, hgt, l); if (l) dirtyVis.add(l);
  }
  function place() { cen.forEach((c, l) => { if (c.X < 1e8) G.uLay.value[l].set(c.X - ctx.originX, c.z, TEXEL[l] * RES / 2, TEXEL[l]); }); }
  /** Keep every map centred; at most two bakes a frame unless something is stale. */
  function update(X, z) {
    place(); let n = 0;
    for (let l = 0; l < LAYERS; l++) {
      const t = TEXEL[l], step = 16 * t, c = cen[l], d = Math.max(Math.abs(X - c.X), Math.abs(z - c.z));
      if (d > 79 * t || (n < 1 && d > 40 * t)) { bake(l, Math.round(X / step) * step, Math.round(z / step) * step); n++; }
    }
    const s = ctx.U.uSunDir.value, key = s.x.toFixed(3) + s.y.toFixed(3) + s.z.toFixed(3);
    if (key !== sunKey) { sunKey = key; for (let l = 1; l < LAYERS; l++) dirtyVis.add(l); }
    const all = ctx.shot || n > 2;
    for (const l of [...dirtyVis]) { uL.value = l; uSun.value.copy(s); pass(visM, vis, l); dirtyVis.delete(l); if (!all) break; }
  }
  return { update, place, hgt, vis };
}
