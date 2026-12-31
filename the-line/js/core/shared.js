// Shared uniforms plus global patches to three's shader chunks. Importing this
// module changes EVERY built-in material that has fog enabled (the default):
//  - aerial haze that knows whether the camera is in the canyon or the desert
//  - canyon light: the slot of sky, light bounced down from sunlit walls, side
//    light through the outer glass, and warm lamps on the lower grounds
//  - soft cascaded sun shadows (all DirectionalLights are cascades of one sun)
import * as THREE from 'three';

const blank = new THREE.DataTexture(new Float32Array([.3, .45, .7, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
blank.needsUpdate = true;

export const U = {
  uTime: { value: 0 },
  uOriginX: { value: 0 },                                // absolute X = render x + uOriginX
  uSunDir: { value: new THREE.Vector3(.3, .8, .5) },     // towards the sun
  uSunColor: { value: new THREE.Color(10, 9.4, 8.6) },   // irradiance reaching the ground
  uSkyAmb: { value: new THREE.Color(.6, .8, 1.2) },      // mean sky radiance
  uNight: { value: 0 },                                  // 0 day .. 1 night, artificial light level
  uInside: { value: 1 },                                 // camera: 1 in the canyon, 0 outside
  uCamY: { value: 0 },
  uWind: { value: new THREE.Vector3(3, 0, 1) },          // wind over the desert, m/s, render axes
  uDust: { value: 0 },                                   // 0 clear .. 1 full sandstorm
  tSky: { value: blank },                                // equirectangular sky radiance
  // the rest is private to the lighting code
  uBounce: { value: new THREE.Vector4(.2, .18, .15, 420) },  // rgb: radiance off the sunlit wall band, w: height of its lower edge
  uDustCol: { value: new THREE.Color(.5, .35, .2) },
  uVol: { value: 0 },                                    // 1 when the pipeline adds sun shafts itself
  uShN: { value: 0 }, uShSign: { value: 1 },             // number of cascades; +1 when reversed depth
  uShTexel: { value: new THREE.Vector3(.04, .2, 1) },    // metres per shadow texel, per cascade
  uShInv: { value: new THREE.Vector3(.0125, .0025, .0005) },   // 1 / width of each cascade
  uShM0: { value: new THREE.Matrix4() }, uShM1: { value: new THREE.Matrix4() }, uShM2: { value: new THREE.Matrix4() },
  tSh0: { value: null }, tSh1: { value: null }, tSh2: { value: null },
};

/** Clear-sky light, written by sky.js. applyLight() derives the live values, dimmed by dust, every frame. */
export const clear = { sun: new THREE.Color(10, 9.4, 8.6), amb: new THREE.Color(.6, .8, 1.2), reversed: false };
export function applyLight() {
  const d = U.uDust.value, s = U.uSunDir.value, sun = U.uSunColor.value, amb = U.uSkyAmb.value, c = clear.sun, a = clear.amb;
  const k = Math.exp(-3.2 * d * d), lift = d * .75;
  U.uDustCol.value.setRGB((a.r * .75 + c.r * .062) * 1.12, (a.g * .7 + c.g * .058) * .74, (a.b * .5 + c.b * .055) * .47);
  sun.setRGB(c.r * k, c.g * k * (1 - .12 * d), c.b * k * (1 - .35 * d));
  const q = U.uDustCol.value; amb.setRGB(a.r + (q.r * .8 - a.r) * lift, a.g + (q.g * .8 - a.g) * lift, a.b + (q.b * .8 - a.b) * lift);
  // the sun rakes a band at the top of one wall; that band lights everything below it
  const across = Math.abs(s.z), depth = Math.min(500, 48 * Math.max(s.y, 0) / Math.max(across, .02)), g = .11 * (across * .9 + Math.max(s.y, 0) * .25);
  U.uBounce.value.set(sun.r * g, sun.g * g * .93, sun.b * g * .84, 500 - depth);
}

/* One shadow map lookup. Four shifted taps ask whether the blocker is far above (then the penumbra is wide), then a
   rotated disc of bilinear comparisons filters over that radius. The receiver is pushed off its surface by the
   filter radius, which removes acne without a constant depth bias. r1, r2: metres, for near and far blockers. */
const cascade = (i, taps, r1, r2, gap) => `
float lnSh${i}(vec3 p, vec3 n, float a){
  float tx=uShTexel[${i}], iv=uShInv[${i}], nl=clamp(dot(n,uSunDir),0.,1.), sl=sqrt(1.-nl*nl), an=a*6.2831853, s=0., c=0.;
  vec2 e=vec2(cos(an),sin(an))*max(${r2.toFixed(2)},tx*2.)*iv; vec3 q=(uShM${i}*vec4(p+n*tx,1.)).xyz; float z=q.z+uShSign*${(gap / 3600).toFixed(6)};
  s=textureLod(tSh${i},vec3(q.xy+e,z),0.)+textureLod(tSh${i},vec3(q.xy-e,z),0.)+textureLod(tSh${i},vec3(q.xy+e.yx*vec2(-.6,.6),z),0.)+textureLod(tSh${i},vec3(q.xy+e.yx*vec2(.6,-.6),z),0.);
  if(s<=.001) return 0.;                       // deep under something tall: most of the canyon stops here, after four taps
  float r=mix(max(${r1.toFixed(2)},tx*1.2),max(${r2.toFixed(2)},tx*2.),1.-s*.25);
  q=(uShM${i}*vec4(p+n*(r*sl*.9+tx*1.2)+uSunDir*tx*.5,1.)).xyz; r*=iv;
  for(int i=0;i<${taps};i++){ float f=(float(i)+.5)/${taps}., b=an+float(i)*2.3999632; c+=textureLod(tSh${i},vec3(q.xy+vec2(cos(b),sin(b))*r*sqrt(f),q.z),0.); }
  return c/${taps}.; }`;

export const GLSL = /* glsl */`
#ifndef LN_SHARED
#define LN_SHARED
uniform float uTime, uOriginX, uNight, uInside, uCamY;
uniform vec3 uSunDir, uSunColor, uSkyAmb, uWind, uDustCol, uShTexel, uShInv; uniform vec4 uBounce;
uniform float uDust, uVol, uShN, uShSign;
uniform sampler2D tSky;
uniform mat4 uShM0, uShM1, uShM2; uniform highp sampler2DShadow tSh0, tSh1, tSh2;
float lnHash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float lnNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(lnHash(i),lnHash(i+vec2(1,0)),f.x),mix(lnHash(i+vec2(0,1)),lnHash(i+vec2(1,1)),f.x),f.y); }
float lnFbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*lnNoise(p); p=p*2.03+17.1; a*=.5; } return s; }
float lnIGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// sky radiance in a direction; below the horizon it returns lit desert
vec3 lineSky(vec3 d){
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5);
  vec3 c=textureLod(tSky,uv,0.).rgb; float mu=max(dot(d,uSunDir),0.);
  return mix(c, uDustCol*(1.-.25*max(d.y,0.)+.9*pow(mu,8.)+(1.-uDust)*pow(mu,60.)*3.), smoothstep(0.,.75,uDust)); }
// With the sun low, half of what fills open shade is light passed on by the lit ground and the bright low sky, which a mean of the sky leaves out
float lnDusk(){ return 1.+.75*smoothstep(.34,.14,uSunDir.y)*(1.-uNight); }
// is a render-space point inside the building envelope?
float lnInside(vec3 p){
  float X=p.x+uOriginX;
  return smoothstep(100.5,97.,abs(p.z))*smoothstep(520.,497.,p.y)*smoothstep(-72.,-40.,X)*smoothstep(170040.,170020.,X)*step(-12.,p.y); }
// 0 by day and by night, 1 around sunset, when lamps and sky are equally bright: the hour of amber against blue-violet
float lnBlue(){ return 4.*uNight*(1.-uNight); }
// share of the sun that something close by keeps off this point: whatever hides the sun here hides part of the sky too
float lnNearShade=0.;
// level of artificial light at a point: everywhere after dark, and all day long
// on the lower grounds, which the sun barely reaches
float lnArt(vec3 p){ return lnInside(p)*max(uNight, .8*smoothstep(330.,60.,p.y)*smoothstep(-20.,-4.,p.y)); }

// --- canyon light -------------------------------------------------------------
// Direct view of the sky slot from p, as a vector: dot(n, slot) is the share of a
// white sky's irradiance that a surface facing n receives. Exact for an endless slot.
vec3 lnSlot(vec3 p){
  float az=abs(p.z), sg=p.z<0.?-1.:1., up=max(500.-p.y,1.), w=25.;
  float dk=mod(p.y,100.), over=dk<84.?84.-dk:184.-dk; over=min(over,up);       // underside of the next deck
  vec2 a=normalize(vec2(az-w, az>w?max(over,1.):up)), b=normalize(vec2(az+w,up));
  float open=smoothstep(-.02,.06,b.x*a.y-b.y*a.x);
  vec2 v=.5*vec2(a.y-b.y,b.x-a.x)*open;
  return vec3(0.,v.y,-sg*max(v.x,0.))*mix(.8,1.,exp(-up/200.)); }
// share of open-sky light left at a point in the canyon, whatever it faces
float lnSkyVis(vec3 p){ vec3 v=lnSlot(p); return mix(1., clamp(length(v)*1.1+.035*exp(-max(500.-p.y,0.)/250.),0.,1.), lnInside(p)); }
// mean radiance of the canyon walls at a height: the glow that fills shade and haze
vec3 lnGlow(float y){
  float up=max(500.-y,0.);
  return uNight*vec3(.0065,.0125,.026)*(.5+.5*exp(-up/220.)) + uSkyAmb*(.03+.42*exp(-up/115.)) + uBounce.rgb*(.04+.96*exp(-max(uBounce.w-y,0.)/110.)); }
// the outer wall seen from inside: sky and bright desert through tinted glass, sunny on one side
vec3 lnSideLight(vec3 p, vec3 n){
  float az=abs(p.z), sg=p.z<0.?-1.:1., f=exp(-max(97.5-az,0.)/17.)*(.42+.58*n.z*sg);
  float s=max(uSunDir.z*sg,0.);
  return max(f,0.)*(uSkyAmb*vec3(.40,.37,.33)+uSunColor*vec3(1.,.86,.66)*(.012+.075*s)); }
// Sun thrown back by the glass and steel high on the lit wall: soft-edged patches that land on the boulevards and
// facades opposite, some hundred metres further down. Mean radiance for a surface facing n.
vec3 lnThrown(vec3 p, vec3 n){
  vec3 s=vec3(uSunDir.xy,-uSunDir.z); float sg=p.z<0.?-1.:1., az=abs(p.z), nl=dot(n,s);
  if(nl<=0.||uSunDir.z*sg<.05||uSunDir.y<.12||az>49.||p.y<12.||p.x+uOriginX<1190.) return vec3(0.);
  float t=(44.+az)/abs(s.z), hy=p.y+s.y*t, low=500.-70.*uSunDir.y/abs(uSunDir.z);         // where on the wall the light left, and how far down sun reaches there
  if(hy<low||hy>498.) return vec3(0.);
  vec2 c=vec2((p.x+uOriginX+s.x*t)/7.,hy/5.); c+=(vec2(lnNoise(c*.9),lnNoise(c.yx*.9+7.))-.5)*.5;   // panes are never quite in one plane
  vec2 i=floor(c), f=abs(fract(c)-.5); float pane=smoothstep(.42,.58,lnNoise(i*.37+3.)*.6+lnHash(i)*.4)*smoothstep(.5,.34,f.x)*smoothstep(.5,.32,f.y);
  float dk=mod(p.y+.5,100.), roofed=mix(smoothstep(43.,35.,az),smoothstep(49.,46.,az),smoothstep(8.,18.,dk));   // the overhanging blocks keep it off the shopfronts
  return uSunColor*vec3(.50,.47,.40)*nl*pane*roofed*smoothstep(low,low+12.,hy)*smoothstep(498.,490.,hy)*(1.-uNight)*.3183; }
// indirect light in the canyon, as mean incoming radiance for a surface facing n
vec3 lnAmbient(vec3 p, vec3 n){
  float deep=exp(-max(abs(p.z)-40.,0.)/26.), sg=p.z<0.?-1.:1.;
  // sky light reaching a floor has mostly struck the cream and bronze walls on the way down
  float up=max(n.y,0.); vec3 sk=uSkyAmb*1.15; sk=mix(sk,dot(sk,vec3(.3,.6,.1))*vec3(1.13,1.,.84),up*(.62-.4*uNight));
  vec3 c=sk*max(dot(n,lnSlot(p)),0.)+uNight*vec3(.0065,.0130,.027)*(.45+.55*up);
  // after sunset the whole sky turns blue-violet and reaches every open surface, foliage most of all; soffits see little of it
  float blue=lnBlue(); c+=blue*vec3(.038,.050,.083)*(.62+.38*n.y)*(.6+.4*deep);
  c+=lnGlow(p.y)*(.45-.05*n.y+.27*(-n.z*sg))*deep;                                 // walls opposite, floor below
  c+=lnSideLight(p,n);
  float dk=mod(p.y+.5,100.), art=lnArt(p);
  float walk=smoothstep(20.,1.,dk)*smoothstep(14.,30.,abs(p.z))*step(-2.,p.y);      // lamps under the canopies and along the walks
  float fl=max(n.y,0.), pool=1.-mix(.62*fl,.62+.26*fl,uNight)*(1.-pow(.5+.5*cos(p.x*.62831853),1.6)*(.45+.55*smoothstep(13.,5.,abs(abs(p.z)-37.))));
  c+=art*(1.-.42*blue)*vec3(1.,.78-.05*uNight+.03*blue,.57-.13*uNight+.09*blue)*(mix(.018,.0045,uNight)+mix(.135,.20,uNight)*walk*pool*(.7+.3*n.y)+mix(.05,.016,uNight)*smoothstep(60.,0.,p.y)*(1.-walk));
  return c+lnThrown(p,n); }
// what a reflection ray sees from inside the canyon: sky through the slot, or lit walls
vec3 lnEnvR(vec3 p, vec3 r, float rough, vec3 skyc){
  float ins=lnInside(p); if(ins<.01) return skyc;
  float az=abs(p.z), dir=r.z<0.?-1.:1., rz=max(abs(r.z),.07+rough*.45);
  bool outward=dir*p.z>38.;
  float t=outward?max(97.5-az,0.)/rz:(36.+min(az,60.)*sign(-dir*p.z+1e-4))/rz; t=min(max(t,1.),320.);
  float hy=p.y+r.y*t, soft=6.+rough*110.;
  float esc=smoothstep(500.-soft,500.+soft*.35,hy);
  vec2 c=vec2((p.x+r.x*t+uOriginX)/7.,hy/4.); float k=clamp(1.1-rough*3.6,0.,1.);
  float h=lnHash(floor(c)), h2=lnHash(floor(c)+37.);
  float lit=smoothstep(uBounce.w-20.,uBounce.w+20.,hy)*step(uSunDir.z*dir,0.)*step(.35,h2);
  vec3 wall=(lnGlow(clamp(hy,0.,500.))*.75+uSunColor*abs(uSunDir.z)*.12*lit)*mix(1.,.45+1.1*h,k)*vec3(1.,.96,.9);
  wall+=lnArt(vec3(p.x,clamp(hy,0.,500.),60.))*vec3(1.,.66,.36)*mix(mix(.10,.045,uNight),.62*step(.80,h2),k);
  wall=mix(wall,lnGlow(0.)*vec3(.35,.45,.25)+lnArt(vec3(p.x,1.,30.))*vec3(.05,.045,.03),smoothstep(4.,-8.,hy));
  if(outward) wall=mix(wall,skyc*vec3(.5,.53,.55),smoothstep(56.,72.,az+4.));
  return mix(skyc, mix(wall,skyc,esc), ins); }
vec3 lnCanyonEnv(vec3 p, vec3 r, vec3 skyc){ return lnEnvR(p,r,.15,skyc); }

// --- sun visibility -----------------------------------------------------------
// Beyond the shadow maps: the slot lights only the top of the canyon, and the
// building throws one enormous straight shadow over the desert.
float lnSunFar(vec3 p){
  vec3 s=uSunDir; float up=max(500.-p.y,0.), t=up/max(s.y,.01), z=p.z+s.z*t, ins=lnInside(p);
  float slot=smoothstep(30.,22.,abs(z))*smoothstep(46.,34.,abs(p.z))+smoothstep(6.,0.,up)
    +smoothstep(70.,92.,abs(p.z))*step(0.,s.z*p.z);                                // straight in through the outer glass
  // the west end is open: low evening sun runs down the canyon through the portal
  if(s.x<-.02&&slot<1.){ float a=(p.x+uOriginX+70.)/-s.x, w=5.+a*.03; vec3 e=p+s*a;
    slot=max(slot,step(0.,a)*smoothstep(57.+w,57.-w,abs(e.z))*smoothstep(410.+w,410.-w,e.y)*smoothstep(-w,w,e.y)); }
  return mix(1.,min(slot,1.),ins); }
float lnWallShade(vec3 p){
  vec3 s=uSunDir; float sg=p.z<0.?-1.:1.; if(s.z*sg>=-1e-4) return 1.;
  float t=max(abs(p.z)-100.,0.)/-(s.z*sg), y=p.y+s.y*t, X=p.x+s.x*t+uOriginX, e=1.+.0047*t;
  float hit=smoothstep(500.+e,500.-e,y)*smoothstep(-70.-e,-70.+e,X)*smoothstep(170030.+e,170030.-e,X);
  return 1.-hit*(1.-lnInside(p)); }
// sun that has come in through the outer glass is tinted and halved
vec3 lnGlassSun(vec3 p){
  vec3 s=uSunDir; float t=max(500.-p.y,0.)/max(s.y,.01);
  return mix(vec3(1.),vec3(.50,.47,.42),lnInside(p)*smoothstep(97.,101.,abs(p.z+s.z*t))); }
${cascade(0, 8, .06, .42, 14)}${cascade(1, 6, .36, .85, 30)}${cascade(2, 7, 1.2, 1.4, 60)}
float lnEdge(vec3 q){ vec2 d=abs(q.xy-.5); return q.z<=0.||q.z>=1.?1.:max(d.x,d.y); }
// one hard tap for ray marching through haze
float lnSunTap(vec3 p){
  if(uShN>.5){ vec3 q; 
    if(uShN>1.5){ q=(uShM1*vec4(p,1.)).xyz; if(lnEdge(q)<.49) return textureLod(tSh1,q,0.); }
    if(uShN>2.5){ q=(uShM2*vec4(p,1.)).xyz; if(lnEdge(q)<.49) return textureLod(tSh2,q,0.); } }
  return lnSunFar(p); }
// share of the sun that reaches a surface point: maps near by, blended into each other, then geometry
float lnSunShadow(vec3 p, vec3 n){
  if(dot(n,uSunDir)<=0.) return 0.;                                                // turned away: no lookups needed
  float ws=lnWallShade(p); if(ws<=0.) return 0.;
  float sf=lnSunFar(p), s=sf;
  if(uShN>.5){
    float a=lnIGN(gl_FragCoord.xy);
    float e0=lnEdge((uShM0*vec4(p,1.)).xyz), e1=uShN>1.5?lnEdge((uShM1*vec4(p,1.)).xyz):1., e2=uShN>2.5?lnEdge((uShM2*vec4(p,1.)).xyz):1.;
    float k0=smoothstep(.49,.40,e0), k1=smoothstep(.49,.42,e1), k2=smoothstep(.49,.42,e2);
    if(k0<1.){ if(k1<1.&&k2>0.) s=mix(s,lnSh2(p,n,a),k2); if(k1>0.) s=mix(s,lnSh1(p,n,a),k1); }
    if(k0>0.) s=mix(s,lnSh0(p,n,a),k0); }
  lnNearShade=sf*ws*(1.-min(s,1.)); return min(s,ws); }
/** Irradiance of direct sun on a surface point, shadows included. Handy in custom shaders. */
vec3 lnSunLight(vec3 p, vec3 n){ return uSunColor*lnGlassSun(p)*max(dot(n,uSunDir),0.)*lnSunShadow(p,n); }

// --- haze ---------------------------------------------------------------------
// Metres of a view ray that run through canyon air: x where it enters the envelope, y where it leaves
// (roof slot, outer glass or the open ends). Works from inside, from above and from the sea.
vec2 lnCanyonSpan(vec3 ro, vec3 V, float dist){
  vec3 o=vec3(ro.x+uOriginX,ro.yz), iv=1./(V+vec3(equal(V,vec3(0.)))*1e-6+sign(V)*1e-6);
  vec3 a=(vec3(-70.,-60.,-99.5)-o)*iv, b=(vec3(170030.,500.,99.5)-o)*iv, lo=min(a,b), hi=max(a,b);
  float t0=max(max(lo.x,lo.y),max(lo.z,0.)), t1=min(min(hi.x,hi.y),min(hi.z,dist)); return vec2(t0,max(t1,t0)); }
// Mist over the forest floor: almost none at the ground, thickest from 4 to 15 m, gone by 60. This is its integral over height.
float lnMistF(float y){ y=max(y,0.); return 16.*(1.-exp(-y/16.))-2.5*(1.-exp(-y/2.5)); }
// Air inside the canyon. Far air is brighter than near air: over a few hundred metres the eye looks
// through many places where sun comes down the slot, and light scatters on along the axis.
vec3 lnAirIn(vec3 col, vec3 ro, vec3 V, float dist){
  vec2 sp=lnCanyonSpan(ro,V,dist); float L=sp.y-sp.x; if(L<.5) return col;
  vec3 a=ro+V*sp.x, b=ro+V*sp.y, m=.5*(a+b); float mu=max(dot(V,uSunDir),0.), d2=uDust*uDust, my=clamp(m.y,0.,500.), day=1.-uNight, ax=abs(V.x);
  float air=mix(pow(L/640.,1.4),pow(L/1150.,1.7),smoothstep(40.,65.,abs(m.z)))+L*d2*(.25+.75*my/500.)/330., dy=b.y-a.y;
  float mist=max(abs(dy)<.5?exp(-max(m.y,0.)/16.)-exp(-max(m.y,0.)/2.5):(lnMistF(b.y)-lnMistF(a.y))/dy,0.);
  if(mist*L>.4){ vec2 q=vec2(b.x+uOriginX,b.z)+uTime*vec2(.5,.12); float n=.62*lnNoise(q/73.)+.38*lnNoise(q.yx/29.+5.); mist*=.12+1.9*smoothstep(.30,.74,n); }
  mist*=L*mix(.0088,.0060,uNight)*mix(.32,1.,smoothstep(1100.,1300.,b.x+uOriginX));      // thinner over the harbour, which has no forest
  float far=1.-exp(-L/440.); far*=far;        // keeps rising for two kilometres, so each block stands paler than the one before it
  vec3 glow=lnGlow(my), airC=glow*(.80+far*(4.4*ax*mix(1.,.5,smoothstep(330.,470.,my))*(1.-.65*smoothstep(.2,.9,mu)*smoothstep(.7,.3,uSunDir.y))+1.2*pow(mu,3.))*mix(.35,1.,day))*mix(vec3(.90,1.,1.16),vec3(1.07,1.,.89),far)
    +lnArt(vec3(b.x,my,0.))*mix(vec3(.080,.064,.048),vec3(.0085,.0095,.0120),uNight);
  airC+=(1.-uVol)*uSunColor*(.006+.05*pow(mu,8.))*exp(-max(uBounce.w-my,0.)/60.);
  airC=mix(airC,uDustCol*(.10+.9*exp(-(500.-my)/160.)),uDust*.8);
  vec3 mistC=(lnGlow(120.)*(1.5+1.2*mu)+uSkyAmb*.07*vec3(1.05,1.05,.86))*(.75+3.2*day*(1.-exp(-L/110.)))+lnArt(vec3(b.x,8.,0.))*vec3(.062,.058,.050)*(1.-.72*uNight);
  return mix((air*airC+mist*mistC)/max(air+mist,1e-5),col,exp(-air-mist)); }
// Desert air: thin, blue-grey away from the sun, gold towards a low one
vec3 lnAirOut(vec3 col, vec3 ro, vec3 V, float dist){
  float my=max(ro.y+V.y*dist*.5,0.), mu=dot(V,uSunDir), low=smoothstep(.42,.10,uSunDir.y)*(1.-uNight);
  float b=1./30000.*exp(-my/1500.); vec3 outC=mix(lineSky(normalize(vec3(V.x,max(V.y,.015),V.z))),uSkyAmb,.2);
  outC*=mix(vec3(1.),mix(vec3(.80,.88,.98),vec3(1.16,1.,.80),smoothstep(-.1,.85,mu)),low);
  if(uDust>.01){ // sheets of sand racing along the ground under a brown sky
    vec2 q=(ro.xz+V.xz*dist+vec2(uOriginX,0.)-uWind.xz*uTime*1.2); float g=lnNoise(q*vec2(.006,.006))*.6+lnNoise(q*.021)*.4;
    b+=uDust*uDust*(1./420.+(.4+1.6*g)*exp(-my/14.)/160.); outC=mix(outC,uDustCol*(.8+.35*g),uDust); }
  return mix(outC,col,exp(-dist*b)); }
vec3 lnHaze(vec3 col, vec3 wp, float dist){
  vec3 V=(wp-cameraPosition)/max(dist,1e-3); vec2 sp=lnCanyonSpan(cameraPosition,V,dist); float out0=dist-(sp.y-sp.x);
  if(out0>20.) col=lnAirOut(col,cameraPosition,V,out0);
  return sp.y-sp.x>.5?lnAirIn(col,cameraPosition,V,dist):col; }
#endif
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vWP;
#endif`;
C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vWP = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
C.fog_pars_fragment = `
#ifdef USE_FOG
  varying vec3 vWP;
  uniform vec3 fogColor; uniform float fogDensity;
  ${GLSL}
#endif`;
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = lnHaze(gl_FragColor.rgb, vWP, distance(cameraPosition, vWP));
  { float lnM = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); if (lnM > 20.) gl_FragColor.rgb *= 20. / lnM; }   // keep glints from tearing edges
#endif`;

// Sky light and reflections, after three has gathered them
C.lights_fragment_maps = C.lights_fragment_maps + /* glsl */`
#if defined(USE_FOG) && defined(RE_IndirectDiffuse)
  {
    float lnI = lnInside(vWP) * (1. - smoothstep(499.4, 499.9, vWP.y));      // on the roof the whole sky is overhead, not a slot of it
    vec3 lnN = inverseTransformDirection(geometryNormal, viewMatrix), lnA = lnI > 0. ? lnAmbient(vWP, lnN) : vec3(0.);
    #ifdef STANDARD
      vec3 lnR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
      iblIrradiance = mix(iblIrradiance * mix(1., .55, uDust) * lnDusk(), PI * lnA, lnI) * (1. - .48 * lnNearShade);
      radiance = lnEnvR(vWP, lnR, material.roughness, mix(radiance, uDustCol, uDust));
    #else
      irradiance += PI * mix(uSkyAmb * (.75 + .25 * lnN.y) * lnDusk(), lnA, lnI) * (1. - .48 * lnNearShade);
    #endif
  }
#endif`;

// All directional lights are one sun, lit once with the blended cascades
{
  const src = C.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) throw new Error('three changed lights_fragment_begin');
  C.lights_fragment_begin = src.slice(0, a) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #ifdef USE_FOG
    #ifdef USE_SHADOWMAP
      if ( receiveShadow ) directLight.color *= lnSunShadow( vWP, inverseTransformDirection( nonPerturbedNormal, viewMatrix ) );
    #endif
    directLight.color *= lnGlassSun( vWP );
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#endif
` + src.slice(b);
}

const attach = shader => { for (const k in U) shader.uniforms[k] = U[k]; };
THREE.Material.prototype.onBeforeCompile = function (shader) { for (const k in U) shader.uniforms[k] = U[k]; };

/**
 * Customise a built-in material without losing the shared uniforms.
 *   patch(mat, 'key', { uniforms, vPars, vertex, fPars, color, rough, normal, emissive, final })
 * Snippets are GLSL placed: vPars/fPars at global scope; vertex after `transformed`
 * exists; color after diffuseColor is set (edit diffuseColor.rgb/.a); rough after
 * roughnessFactor/metalnessFactor; normal after `normal` (view space); emissive after
 * totalEmissiveRadiance; final just before haze (edit gl_FragColor).
 * In fragment snippets vWP is the render-space position and all GLSL helpers above exist.
 * key must be unique per distinct shader source.
 */
export function patch(mat, key, p = {}) {
  mat.onBeforeCompile = sh => {
    attach(sh); Object.assign(sh.uniforms, p.uniforms || {});
    const V = (at, add, after = true) => { if (add) sh.vertexShader = sh.vertexShader.replace(at, after ? at + '\n' + add : add + '\n' + at); };
    const F = (at, add, after = true) => { if (add) sh.fragmentShader = sh.fragmentShader.replace(at, after ? at + '\n' + add : add + '\n' + at); };
    V('#include <common>', p.vPars); V('#include <begin_vertex>', p.vertex);
    F('#include <fog_pars_fragment>', p.fPars);
    F('#include <color_fragment>', p.color); F('#include <metalnessmap_fragment>', p.rough);
    F('#include <normal_fragment_maps>', p.normal); F('#include <emissivemap_fragment>', p.emissive);
    F('#include <fog_fragment>', p.final, false);
  };
  mat.customProgramCacheKey = () => 'ln:' + key;
  return mat;
}
/** ShaderMaterial that has the shared uniforms and GLSL helpers (write your own haze call: lnHaze). */
export function shaderMaterial(o) {
  const m = new THREE.ShaderMaterial({ ...o, uniforms: { ...o.uniforms }, fragmentShader: GLSL + o.fragmentShader });
  Object.assign(m.uniforms, U);
  m.onBeforeCompile = () => {};
  return m;
}
