// The ground the building stands on: one height function written twice, in
// GLSL (baked into height maps on the GPU) and in JavaScript (for walking).
// Both use the same integer hash, so they agree to a few centimetres.
//
// The building keeps one level datum in this model, so heights here are
// relative to it. What is real: the 1 km elevation profile of the route (AWS
// Terrain Tiles), used as relief beyond the graded strip; the line of the bay
// to the south between km 3 and 64; and the order of landscapes seen in
// Sentinel-2 imagery: pale coastal plain, brown-red granite cut by pale
// wadis, then a plateau of orange sand with dark mesas.
// What is our own composition and not the survey: how close the crags crowd the
// wall (km 55 on), the outcrop at km 6-10, the crescent lagoon and its islet
// beside the west end, and the range on the far side of the water.
import * as THREE from 'three';

/** Elevation above sea every kilometre from the coast, metres. */
export const PROFILE = [18, 43, 32, 21, 18, 41, 11, 17, 10, 12, 18, 18, 25, 24, 23, 25, 20, 26, 33, 26, 24, 23, 23, 23, 17, 19, 24, 21, 24, 26, 20, 22, 21, 27, 27, 26, 29, 24, 21, 7, 8, 8, 6, 33, 34, 40, 51, 64, 66, 81, 93, 98, 130, 131, 116, 97, 98, 85, 91, 105, 116, 130, 126, 117, 170, 166, 173, 179, 200, 169, 156, 175, 184, 219, 235, 211, 214, 216, 204, 204, 205, 211, 225, 231, 275, 255, 254, 311, 454, 455, 343, 359, 361, 316, 334, 345, 359, 406, 437, 419, 450, 470, 454, 413, 425, 440, 453, 470, 522, 509, 550, 537, 592, 618, 678, 727, 806, 987, 1217, 1079, 1254, 1300, 1169, 1128, 1094, 1116, 1085, 1053, 1062, 1094, 1052, 1061, 1057, 1067, 1124, 1076, 1086, 1097, 1104, 1111, 1130, 1145, 1159, 1200, 1149, 1132, 1120, 1108, 1104, 1102, 1102, 1113, 1135, 1157, 1138, 1144, 1161, 1174, 1230, 1256, 1255, 1240, 1242, 1234, 1293, 1186, 1189, 1302, 1309, 1198, 1151];

export const GRADE_Y = -.5;             // level of the graded strip beside the walls
export const SEA_Y = -3;

// Character by kilometre: [km, mountain height m, distance over which it builds up km, southern coast z km, sand 0-1, granite 0-1]
const KEYS = [
  [-40, 260, 13, 3.6, 0, 0], [0, 300, 11, 3.0, 0, 0], [5, 330, 10, 2.0, 0, .05], [9, 340, 10, 1.7, 0, .05], [11, 350, 10, 4.6, 0, .05], [18, 380, 9, 3.6, 0, .1],
  [24, 400, 9, 6.6, 0, .1], [31, 400, 8, 5.6, 0, .15], [36, 380, 7, 2.3, 0, .2], [39, 360, 7, 1.15, 0, .2], [43, 340, 6, 1.4, 0, .25], [47, 330, 5, 4.7, 0, .4],
  [53, 330, 4.2, 4.5, 0, .7], [58, 380, 3.6, 6.4, 0, .85], [61, 420, 3.2, 12, 0, .95], [64, 450, 3, 40, 0, 1], [75, 560, 2.6, 400, 0, 1], [88, 720, 2.2, 400, 0, 1],
  [100, 820, 2, 400, .05, 1], [116, 900, 1.8, 400, .2, 1], [122, 620, 2.4, 400, .6, .8], [128, 330, 4, 400, 1, .35], [140, 220, 5, 400, 1, .15], [152, 200, 5, 400, .85, .3], [160, 260, 4, 400, .45, .8], [172, 280, 4, 400, .35, .9], [240, 300, 4, 400, .35, .9],
];
const KM0 = -40, KMS = 256;
const table = new Float32Array(KMS * 2 * 4);
{
  const at = i => PROFILE[Math.max(0, Math.min(PROFILE.length - 1, i))];
  for (let n = 0; n < KMS; n++) {
    const km = n + KM0; let j = 0; while (j < KEYS.length - 2 && KEYS[j + 1][0] <= km) j++;
    const a = KEYS[j], b = KEYS[j + 1], t = Math.max(0, Math.min(1, (km - a[0]) / (b[0] - a[0]))), m = i => a[i] + (b[i] - a[i]) * t;
    // local departure of the real profile from its 15 km mean: hills and dips the route crosses
    let s = 0; for (let k = -7; k <= 7; k++) s += at(km + k); const dev = km < 0 || km > 170 ? 0 : at(km) - s / 15;
    table.set([m(1), m(2) * 1000, m(3) * 1000, m(4)], n * 4); table.set([m(5), dev, 0, 0], (KMS + n) * 4);
  }
}
export const geoTable = new THREE.DataTexture(table, KMS, 2, THREE.RGBAFormat, THREE.FloatType); geoTable.needsUpdate = true;

/** GLSL: vec4 geoRow(X,row) and vec2 landHeight(X,z) = (height, rock 0..1). X is absolute. Needs `uniform sampler2D tGeo`. */
export const GEO_GLSL = /* glsl */`
uniform highp sampler2D tGeo;
vec4 geoRow(float X,int row){ float k=clamp(X/1000.+${-KM0}.,0.,${KMS - 1.001}); int i=int(k); return mix(texelFetch(tGeo,ivec2(i,row),0),texelFetch(tGeo,ivec2(i+1,row),0),k-float(i)); }
float gHash(ivec2 p){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u; h=(h^(h>>13))*1274126177u; h^=h>>16; return float(h&0xffffffu)/16777215.; }
float gNoise(vec2 p){ vec2 f=floor(p); ivec2 i=ivec2(f); f=p-f; f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(gHash(i),gHash(i+ivec2(1,0)),f.x),mix(gHash(i+ivec2(0,1)),gHash(i+ivec2(1,1)),f.x),f.y); }
float gFbm(vec2 p,int n){ float a=.5,s=0.,t=0.; for(int i=0;i<n;i++){ s+=a*gNoise(p); t+=a; p=vec2(.8*p.x-.6*p.y,.6*p.x+.8*p.y)*2.03+vec2(19.7,7.3); a*=.5; } return s/t; }
float gRidge(vec2 p,int n){ float a=.5,s=0.,w=1.; float e=.016; for(int i=0;i<n;i++){ float r=2.*gNoise(p)-1.; r=1.+sqrt(e)-sqrt(r*r+e); e*=.35; r*=r;   // summits are worn round; the crags on them are not
    s+=a*r*w; w=clamp(r*1.5+.12,0.,1.); p=vec2(.8*p.x-.6*p.y,.6*p.x+.8*p.y)*2.07+vec2(11.3,27.1); a*=.48; } return s; }
float gSmax(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return max(a,b)+h*h*k*.25; }
// the lagoon north of the west end: metres inside its shore, negative outside
float lagoonDist(vec2 p){
  if(abs(p.x+900.)>2700.||p.y>-430.||p.y<-2600.) return -1e4;
  float edge=smoothstep(-460.,-620.,p.y);
  p+=(vec2(gFbm(p/430.,4),gFbm(p/430.+9.3,4))-.5)*vec2(520.,460.);
  float a=(1.-length((p-vec2(40.,-1330.))/vec2(880.,520.)))*480., b=(1.-length((p-vec2(-860.,-1260.))/vec2(480.,300.)))*300., c=(1.-length((p-vec2(720.,-930.))/vec2(360.,230.)))*230.;
  vec2 u=p-vec2(-1000.,-1250.), v=vec2(-2300.,-200.); float n=95.-length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.));
  float isle=(length((p-vec2(210.,-1190.))/vec2(300.,130.))-1.)*150.;      // an islet of old reef makes the water a crescent
  return min(gSmax(gSmax(a,b,160.),gSmax(c,n,60.),90.),isle)-(1.-edge)*600.; }
// signed distance to the shore, metres, positive on land
float shoreDist(float X,float z,float southZ){
  float az=abs(z), wig=smoothstep(160.,1500.,az);
  float xc=-2520.+.45*max(-z-1500.,0.)+wig*(gFbm(vec2(z/900.,3.5),4)-.5)*1500.;
  float zc=southZ+(gFbm(vec2(X/1300.,8.5),5)-.5)*1900.;
  float s=min(min(X-xc,max(zc,820.)-z),-lagoonDist(vec2(X,z)));
  if(s<0.&&X<-2700.){ float isle=gFbm(vec2(X,z)/1700.+31.,5); s=max(s,min(-s*.2,1.)*(isle-.755)*2600.-3.); 
    s=max(s,-26000.-X+(gFbm(vec2(z/5200.,1.5),4)-.5)*7000.); }
  return s; }
float gCrest(vec2 p){ float r=2.*gNoise(p)-1.; r=1.09-sqrt(r*r+.0081); return r*r; }
// blocks with steep sides, like jointed granite
float gBlock(vec2 p){ vec2 f=floor(p); ivec2 i=ivec2(f); f=smoothstep(.22,.78,p-f); return mix(mix(gHash(i),gHash(i+ivec2(1,0)),f.x),mix(gHash(i+ivec2(0,1)),gHash(i+ivec2(1,1)),f.x),f.y); }
// Crags on bare rock, metres: ribs, buttresses and pinnacles at periods of about 220, 90, 40 and 16 m
float gCrag(vec2 P,int oct){
  vec2 w=P+(vec2(gNoise(P/140.),gNoise(P/140.+17.))-.5)*90.+(vec2(gNoise(P/31.+3.),gNoise(P/31.+23.))-.5)*16.;
  float a=gCrest(w/220.), h=52.*pow(a,1.5); if(oct<6) return h;
  float b=gCrest(vec2(.8*w.x-.6*w.y,.6*w.x+.8*w.y)/92.+5.); h+=28.*pow(b,1.5)*(.35+.65*a); if(oct<7) return h;
  float c=gBlock(vec2(.6*w.x+.8*w.y,-.8*w.x+.6*w.y)/33.+11.); h+=46.*c*c*c*(.35+.65*a); if(oct<8) return h;
  return h+13.*pow(gBlock(vec2(.8*w.x+.6*w.y,-.6*w.x+.8*w.y)/13.+3.),2.)*(.4+.6*c); }
// water courses of the plain: x bed of the main braids, y bed of the side channels, z nearness to a main one, all 0..1
vec3 gChan(vec2 p){ float w=gNoise(p/75.+13.)-.5;
  float a=abs(2.*gNoise(vec2(p.x/300.+w*.45,p.y/58.+w*1.1)+3.7)-1.), b=abs(2.*gNoise(vec2(p.x/105.-w*.5,p.y/24.+w*1.2)+9.1)-1.);
  float A=smoothstep(.17,.10,a); return vec3(A,smoothstep(.17,.05,b)*smoothstep(.9,.4,a)*(1.-A),smoothstep(.62,.16,a)); }
// wider drainage lines that gather on the open ground farther out
float gDrain(vec2 p){ return smoothstep(.80,1.,gCrest((p+(vec2(gNoise(p/190.),gNoise(p/190.+9.))-.5)*210.)/430.+2.2)); }
vec2 landHeight(float X,float z,int oct){
  vec4 a=geoRow(X,0), b=geoRow(X,1); float az=abs(z);
  float s=shoreDist(X,z,a.z);
  if(s<0.){ float reef=gFbm(vec2(X,z)/260.,4), lag=lagoonDist(vec2(X,z)), D=44.*smoothstep(250.,1100.,-s+(reef-.5)*1500.);
    if(lag>0.) D=max(D*step(X,-2000.),18.*smoothstep(75.,230.,lag+(reef-.5)*260.));
    return vec2(${SEA_Y.toFixed(1)}-min(-s*.016,2.2)*(.3+1.4*reef)-D,0.); }
  float beach=mix(${SEA_Y.toFixed(1)},${GRADE_Y.toFixed(1)},smoothstep(0.,130.,s));
  float w=smoothstep(430.,1500.,az), inland=smoothstep(60.,1500.,s);
  vec2 P=vec2(X,z);
  // gravel plain and wadi beds
  float roll=(gFbm(P/820.,min(oct,6))-.42)*2.;
  float h=roll*(5.+.012*a.x)*w*mix(.35,1.,b.x);
  h+=b.y*.55*smoothstep(900.,6000.,az)*w;
  // mountains rise out of flat wadi floors
  float up=smoothstep(480.,480.+a.y,az);
  vec2 q=P/4600.+vec2(gFbm(P/3900.+5.,3),gFbm(P/3900.+17.,3))*.9;
  float big=gFbm(P/11000.+3.,3);
  float r=gRidge(q,oct);
  float m=(r*.62+big*.62-.51+.17*b.x-.12*a.w)*up;
  float rock=smoothstep(.0,.035,m);
  h+=a.x*(max(m,0.)*2.3+rock*.018);
  // orange sand: long wind-drawn dunes
  vec2 d=vec2(P.x*.83+P.y*.56,-P.x*.56+P.y*.83)/vec2(1500.,310.);
  float dn=gRidge(d+gFbm(P/900.,2)*.5,3);
  float field=smoothstep(.50,.66,gNoise(P/2300.+6.))*(1.-b.x)*smoothstep(3200.,5200.,X)*.32;       // stray dune fields on the coastal plain
  h+=max(a.w,field)*(1.-rock*.8)*dn*30.*w;
  h=mix(beach,${GRADE_Y.toFixed(1)}+max(h,-1.6),inland*w); rock*=inland;
  // broken ranges that crowd the wall where the line cuts through granite: spurs, bays and a wadi between
  float gr=smoothstep(.55,.95,b.x)*smoothstep(.75,.35,a.w)*step(0.,X), out1=smoothstep(5500.,6300.,X)*smoothstep(10400.,9200.,X)*step(0.,z); gr=max(gr,out1*.62);
  float cr=0., fan=0.;
  // low spurs that tie the outcrops near km 6-10 to each other and to the plain
  float sp=smoothstep(2600.,5000.,X)*smoothstep(14500.,11000.,X)*step(0.,z)*smoothstep(450.,1000.,az)*smoothstep(150.,600.,s);
  if(sp>0.){ float q2=gRidge(P/vec2(1350.,900.)+gNoise(P/500.)*.3+12.3,min(oct,5)); h+=sp*(30.*q2*q2+4.*q2); rock=max(rock,sp*smoothstep(.80,1.05,q2)*.8); }
  if(gr>0.&&az>190.){
    float sd=z>0.?3.5:9.5, front=400.+(gNoise(vec2(X/760.,sd))-.5)*330.+(gNoise(vec2(X/240.,sd+4.))-.5)*110.+out1*330.;
    float e=az-front, rise=smoothstep(0.,560.,e), body=gRidge(P/1250.+vec2(gNoise(P/600.),gNoise(P/600.+7.))*.35+41.,min(oct,5));
    float k=gr*smoothstep(80.,420.,s), hr=rise*(34.+330.*body*body+70.*body)*mix(1.,.45,smoothstep(2200.,5200.,az));
    fan=k*smoothstep(-170.,60.,e)*(.2+.8*smoothstep(.3,.75,gNoise(vec2(X/85.,sd+8.)))); h+=fan*4.5;     // fans of wash below the gullies
    float n=k*smoothstep(0.,70.,e-30.*gNoise(P/30.)-12.*gNoise(P/9.)); h+=k*hr; rock=max(rock,n); cr=n*smoothstep(-20.,170.,e); }
  // the coast: low, sculpted red knolls with gullies running to the shore
  float co=smoothstep(8200.,6200.,X)*smoothstep(-9000.,-7000.,X)*smoothstep(300.,620.,az)*smoothstep(15.,240.,s);
  if(co>0.){ float kn=max(gFbm(P/540.+2.7,min(oct,5))-.37,0.)*88., gu=gCrest((P+(vec2(gNoise(P/170.),gNoise(P/170.+3.))-.5)*190.)/260.+1.7);
    h+=co*(kn-min(kn*.5,8.)*gu+(oct>5?1.6*gCrest(P/38.):0.)); }
  // braids cut into the plain, and creeks where they reach the tide
  float dry=(1.-smoothstep(.0,.4,rock))*(1.-a.w)*smoothstep(12.,70.,s);
  if(dry>0.&&az>142.){ if(oct>6&&az<860.){ vec3 c=gChan(P); h-=dry*(1.-.75*fan)*smoothstep(142.,165.,az)*smoothstep(860.,700.,az)*((1.05*c.x+.38*c.y)*mix(1.,1.9,co)-.34*(1.-c.x)*(gNoise(P/19.)-.3)); }
    if(az>380.){ float d2=gDrain(P); h-=dry*smoothstep(380.,700.,az)*3.4*d2*d2; } }
  // the far side of the water
  if(X<-24000.){ float f=smoothstep(0.,5200.,-26000.-X+(gFbm(vec2(z/5200.,1.5),4)-.5)*7000.); h+=f*(160.+1700.*gRidge(P/7000.+3.,min(oct,6))); rock=max(rock,f); }
  cr=max(cr,rock*smoothstep(.02,.2,m)*.8*step(-20000.,X));
  if(cr>0.){ h+=cr*gCrag(P,oct);
    // strata: treads and risers about 13 m high, so crests break into steps
    float t=h/13.+gNoise(P/160.)*2., i=floor(t); h=mix(h,h+13.*(smoothstep(.12,.72,t-i)-(t-i)),cr*.62); }
  return vec2(h,rock); }
`;

// ---- the same in JavaScript -------------------------------------------------
const row = (X, r, out) => { const k = Math.max(0, Math.min(KMS - 1.001, X / 1000 - KM0)), i = Math.floor(k), t = k - i, o = (r * KMS + i) * 4; for (let c = 0; c < 4; c++) out[c] = table[o + c] + (table[o + 4 + c] - table[o + c]) * t; return out; };
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h & 0xffffff) / 16777215; };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * f * (f * (f * 6 - 15) + 10); g = g * g * g * (g * (g * 6 - 15) + 10);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
export const fbm = (x, y, n) => { let a = .5, s = 0, t = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y); t += a; [x, y] = [(.8 * x - .6 * y) * 2.03 + 19.7, (.6 * x + .8 * y) * 2.03 + 7.3]; a *= .5; } return s / t; };
const ridge = (x, y, n) => { let a = .5, s = 0, w = 1, e = .016; for (let i = 0; i < n; i++) { let r = 2 * noise(x, y) - 1; r = 1 + Math.sqrt(e) - Math.sqrt(r * r + e); e *= .35; r *= r; s += a * r * w; w = Math.max(0, Math.min(1, r * 1.5 + .12)); [x, y] = [(.8 * x - .6 * y) * 2.07 + 11.3, (.6 * x + .8 * y) * 2.07 + 27.1]; a *= .48; } return s; };
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
/** Metres inside the shore of the lagoon beside the west end; negative outside. */
export function lagoonDistance(x, z) {
  if (Math.abs(x + 900) > 2700 || z > -430 || z < -2600) return -1e4;
  const edge = ss(460, 620, -z), px = x + (fbm(x / 430, z / 430, 4) - .5) * 520, pz = z + (fbm(x / 430 + 9.3, z / 430 + 9.3, 4) - .5) * 460;
  const e = (cx, cz, rx, rz) => 1 - Math.hypot((px - cx) / rx, (pz - cz) / rz), a = e(40, -1330, 880, 520) * 480, b = e(-860, -1260, 480, 300) * 300, c = e(720, -930, 360, 230) * 230, isle = -e(210, -1190, 300, 130) * 150;
  const ux = px + 1000, uz = pz + 1250, vx = -2300, vz = -200, t = Math.max(0, Math.min(1, (ux * vx + uz * vz) / (vx * vx + vz * vz))), n = 95 - Math.hypot(ux - vx * t, uz - vz * t);
  return Math.min(smax(smax(a, b, 160), smax(c, n, 60), 90), isle) - (1 - edge) * 600;
}
const farShore = (X, z) => -26000 - X + (fbm(z / 5200, 1.5, 4) - .5) * 7000;
function shore(X, z, southZ) {
  const wig = ss(160, 1500, Math.abs(z)), xc = -2520 + .45 * Math.max(-z - 1500, 0) + wig * (fbm(z / 900, 3.5, 4) - .5) * 1500, zc = southZ + (fbm(X / 1300, 8.5, 5) - .5) * 1900;
  let s = Math.min(X - xc, Math.max(zc, 820) - z, -lagoonDistance(X, z));
  if (s < 0 && X < -2700) { s = Math.max(s, Math.min(-s * .2, 1) * (fbm(X / 1700 + 31, z / 1700 + 31, 5) - .755) * 2600 - 3); s = Math.max(s, farShore(X, z)); }
  return s;
}
const crest = (x, y) => { const t = 2 * noise(x, y) - 1, r = 1.09 - Math.sqrt(t * t + .0081); return r * r; };
const block = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = ss(.22, .78, x - i), g = ss(.22, .78, y - j), a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
function crag(x, z) {
  const u = x + (noise(x / 140, z / 140) - .5) * 90 + (noise(x / 31 + 3, z / 31 + 3) - .5) * 16, v = z + (noise(x / 140 + 17, z / 140 + 17) - .5) * 90 + (noise(x / 31 + 23, z / 31 + 23) - .5) * 16;
  const a = crest(u / 220, v / 220), b = crest((.8 * u - .6 * v) / 92 + 5, (.6 * u + .8 * v) / 92 + 5), c = block((.6 * u + .8 * v) / 33 + 11, (-.8 * u + .6 * v) / 33 + 11);
  return 52 * a ** 1.5 + 28 * b ** 1.5 * (.35 + .65 * a) + 46 * c * c * c * (.35 + .65 * a) + 13 * block((.8 * u + .6 * v) / 13 + 3, (-.6 * u + .8 * v) / 13 + 3) ** 2 * (.4 + .6 * c);
}
const chan = [0, 0, 0];
/** Water courses of the plain at absolute X, z: [main bed, side channel, nearness to a main one]. The array is reused. */
export function channels(x, z) {
  const w = noise(x / 75 + 13, z / 75 + 13) - .5, a = Math.abs(2 * noise(x / 300 + w * .45 + 3.7, z / 58 + w * 1.1 + 3.7) - 1), b = Math.abs(2 * noise(x / 105 - w * .5 + 9.1, z / 24 + w * 1.2 + 9.1) - 1), A = 1 - ss(.10, .17, a);
  chan[0] = A; chan[1] = (1 - ss(.05, .17, b)) * (1 - ss(.4, .9, a)) * (1 - A); chan[2] = 1 - ss(.16, .62, a); return chan;
}
const drain = (x, z) => ss(.80, 1, crest((x + (noise(x / 190, z / 190) - .5) * 210) / 430 + 2.2, (z + (noise(x / 190 + 9, z / 190 + 9) - .5) * 210) / 430 + 2.2));
const outcrop = (X, z) => ss(5500, 6300, X) * (1 - ss(9200, 10400, X)) * (z >= 0 ? 1 : 0);
const edgeOf = (X, z, out) => { const sd = z > 0 ? 3.5 : 9.5; return Math.abs(z) - (400 + (noise(X / 760, sd) - .5) * 330 + (noise(X / 240, sd + 4) - .5) * 110 + out * 330); };
/** Metres beyond the foot of the crags that crowd the wall (negative: still on the plain); -1e4 where there are none. */
export function cragFoot(X, z) { row(X, 0, A); row(X, 1, B); const out = outcrop(X, z), gr = Math.max(ss(.55, .95, B[0]) * (1 - ss(.35, .75, A[3])) * (X >= 0 ? 1 : 0), out * .62); return gr > .3 ? edgeOf(X, z, out) : -1e4; }
/** Height of the open ground (or sea bed) at absolute X, z, relative to the canyon floor. */
export function landHeight(X, z) {
  row(X, 0, A); row(X, 1, B); const az = Math.abs(z), s = shore(X, z, A[2]);
  if (s < 0) {
    const reef = fbm(X / 260, z / 260, 4), lag = lagoonDistance(X, z); let D = 44 * ss(250, 1100, -s + (reef - .5) * 1500);
    if (lag > 0) D = Math.max(X <= -2000 ? D : 0, 18 * ss(75, 230, lag + (reef - .5) * 260));
    return SEA_Y - Math.min(-s * .016, 2.2) * (.3 + 1.4 * reef) - D;
  }
  const beach = mix(SEA_Y, GRADE_Y, ss(0, 130, s)), w = ss(430, 1500, az), inland = ss(60, 1500, s);
  let h = beach, rock = 0, m = 0;
  if (w > 0) {
    h = (fbm(X / 820, z / 820, 6) - .42) * 2 * (5 + .012 * A[0]) * w * mix(.35, 1, B[0]) + B[1] * .55 * ss(900, 6000, az) * w;
    const up = ss(480, 480 + A[1], az), r = ridge(X / 4600 + fbm(X / 3900 + 5, z / 3900 + 5, 3) * .9, z / 4600 + fbm(X / 3900 + 17, z / 3900 + 17, 3) * .9, 8);
    m = (r * .62 + fbm(X / 11000 + 3, z / 11000 + 3, 3) * .62 - .51 + .17 * B[0] - .12 * A[3]) * up;
    rock = ss(0, .035, m); h += A[0] * (Math.max(m, 0) * 2.3 + rock * .018);
    const wob = fbm(X / 900, z / 900, 2) * .5; const field = ss(.50, .66, noise(X / 2300 + 6, z / 2300 + 6)) * (1 - B[0]) * ss(3200, 5200, X) * .32; h += Math.max(A[3], field) * (1 - rock * .8) * ridge((X * .83 + z * .56) / 1500 + wob, (-X * .56 + z * .83) / 310 + wob, 3) * 30 * w;
    h = mix(beach, GRADE_Y + Math.max(h, -1.6), inland * w); rock *= inland;
  }
  const out = outcrop(X, z), gr = Math.max(ss(.55, .95, B[0]) * (1 - ss(.35, .75, A[3])) * (X >= 0 ? 1 : 0), out * .62); let cr = 0, fan = 0;
  const sp = ss(2600, 5000, X) * (1 - ss(11000, 14500, X)) * (z >= 0 ? 1 : 0) * ss(450, 1000, az) * ss(150, 600, s);
  if (sp > 0) { const n = noise(X / 500, z / 500) * .3 + 12.3, q = ridge(X / 1350 + n, z / 900 + n, 5); h += sp * (30 * q * q + 4 * q); rock = Math.max(rock, sp * ss(.80, 1.05, q) * .8); }
  if (gr > 0 && az > 190) {
    const sd = z > 0 ? 3.5 : 9.5, e = edgeOf(X, z, out);
    const body = ridge(X / 1250 + noise(X / 600, z / 600) * .35 + 41, z / 1250 + noise(X / 600 + 7, z / 600 + 7) * .35 + 41, 5), k = gr * ss(80, 420, s);
    h += k * ss(0, 560, e) * (34 + 330 * body * body + 70 * body) * mix(1, .45, ss(2200, 5200, az));
    fan = k * ss(-170, 60, e) * (.2 + .8 * ss(.3, .75, noise(X / 85, sd + 8))); h += fan * 4.5;
    const n = k * ss(0, 70, e - 30 * noise(X / 30, z / 30) - 12 * noise(X / 9, z / 9)); rock = Math.max(rock, n); cr = n * ss(-20, 170, e);
  }
  const co = (1 - ss(6200, 8200, X)) * ss(-9000, -7000, X) * ss(300, 620, az) * ss(15, 240, s);
  if (co > 0) {
    const kn = Math.max(fbm(X / 540 + 2.7, z / 540 + 2.7, 5) - .37, 0) * 88, gu = crest((X + (noise(X / 170, z / 170) - .5) * 190) / 260 + 1.7, (z + (noise(X / 170 + 3, z / 170 + 3) - .5) * 190) / 260 + 1.7);
    h += co * (kn - Math.min(kn * .5, 8) * gu + 1.6 * crest(X / 38, z / 38));
  }
  const dry = (1 - ss(0, .4, rock)) * (1 - A[3]) * ss(12, 70, s);
  if (dry > 0 && az > 142) {
    if (az < 860) { const c = channels(X, z); h -= dry * (1 - .75 * fan) * ss(142, 165, az) * (1 - ss(700, 860, az)) * ((1.05 * c[0] + .38 * c[1]) * mix(1, 1.9, co) - .34 * (1 - c[0]) * (noise(X / 19, z / 19) - .3)); }
    if (az > 380) h -= dry * ss(380, 700, az) * 3.4 * drain(X, z) ** 2;
  }
  if (X < -24000) { const f = ss(0, 5200, farShore(X, z)); h += f * (160 + 1700 * ridge(X / 7000 + 3, z / 7000 + 3, 6)); rock = Math.max(rock, f); }
  cr = Math.max(cr, X >= -20000 ? rock * ss(.02, .2, m) * .8 : 0);
  if (cr > 0) { h += cr * crag(X, z); const t = h / 13 + noise(X / 160, z / 160) * 2, f = t - Math.floor(t); h += 13 * (ss(.12, .72, f) - f) * cr * .62; }
  return h;
}
/** Signed distance to the sea shore at absolute X, z: positive on land. */
export const shoreDistance = (X, z) => shore(X, z, row(X, 0, A)[2]);
