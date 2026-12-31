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
float gRidge(vec2 p,int n){ float a=.5,s=0.,w=1.; for(int i=0;i<n;i++){ float r=1.-abs(2.*gNoise(p)-1.); r*=r; s+=a*r*w; w=clamp(r*1.5+.12,0.,1.); p=vec2(.8*p.x-.6*p.y,.6*p.x+.8*p.y)*2.07+vec2(11.3,27.1); a*=.48; } return s; }
// signed distance to the shore, metres, positive on land
float shoreDist(float X,float z,float southZ){
  float az=abs(z), wig=smoothstep(160.,1500.,az);
  float xc=-2520.+.45*max(-z-1500.,0.)+wig*(gFbm(vec2(z/900.,3.5),4)-.5)*1500.;
  float zc=southZ+(gFbm(vec2(X/1300.,8.5),5)-.5)*1900.;
  float s=min(X-xc,max(zc,820.)-z);
  if(s<0.){ float isle=gFbm(vec2(X,z)/1700.+31.,5); s=max(s,min(-s*.2,1.)*(isle-.70)*2600.-3.); }
  return s; }
vec2 landHeight(float X,float z,int oct){
  vec4 a=geoRow(X,0), b=geoRow(X,1); float az=abs(z);
  float s=shoreDist(X,z,a.z);
  if(s<0.){ float reef=gFbm(vec2(X,z)/260.,4); return vec2(${SEA_Y.toFixed(1)}-min(-s*.012,2.2)*(.3+1.4*reef)-44.*smoothstep(250.,1100.,-s+(reef-.5)*1500.),0.); }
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
  // foothill knolls close to the line where the granite begins
  float kn=max(gRidge(P/1150.+41.,min(oct,6))-.47,0.)*b.x*smoothstep(520.,1000.,az)*(1.-rock);
  h+=kn*230.; rock=max(rock,smoothstep(0.,.05,kn));
  // orange sand: long wind-drawn dunes
  vec2 d=vec2(P.x*.83+P.y*.56,-P.x*.56+P.y*.83)/vec2(1500.,310.);
  float dn=gRidge(d+gFbm(P/900.,2)*.5,3);
  h+=a.w*(1.-rock*.8)*dn*30.*w;
  return vec2(mix(beach,${GRADE_Y.toFixed(1)}+max(h,-1.6),inland*w),rock*inland); }
`;

// ---- the same in JavaScript -------------------------------------------------
const row = (X, r, out) => { const k = Math.max(0, Math.min(KMS - 1.001, X / 1000 - KM0)), i = Math.floor(k), t = k - i, o = (r * KMS + i) * 4; for (let c = 0; c < 4; c++) out[c] = table[o + c] + (table[o + 4 + c] - table[o + c]) * t; return out; };
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h & 0xffffff) / 16777215; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * f * (f * (f * 6 - 15) + 10); g = g * g * g * (g * (g * 6 - 15) + 10);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
const fbm = (x, y, n) => { let a = .5, s = 0, t = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y); t += a; [x, y] = [(.8 * x - .6 * y) * 2.03 + 19.7, (.6 * x + .8 * y) * 2.03 + 7.3]; a *= .5; } return s / t; };
const ridge = (x, y, n) => { let a = .5, s = 0, w = 1; for (let i = 0; i < n; i++) { let r = 1 - Math.abs(2 * noise(x, y) - 1); r *= r; s += a * r * w; w = Math.max(0, Math.min(1, r * 1.5 + .12)); [x, y] = [(.8 * x - .6 * y) * 2.07 + 11.3, (.6 * x + .8 * y) * 2.07 + 27.1]; a *= .48; } return s; };
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
function shore(X, z, southZ) {
  const wig = ss(160, 1500, Math.abs(z)), xc = -2520 + .45 * Math.max(-z - 1500, 0) + wig * (fbm(z / 900, 3.5, 4) - .5) * 1500, zc = southZ + (fbm(X / 1300, 8.5, 5) - .5) * 1900;
  let s = Math.min(X - xc, Math.max(zc, 820) - z);
  if (s < 0) s = Math.max(s, Math.min(-s * .2, 1) * (fbm(X / 1700 + 31, z / 1700 + 31, 5) - .70) * 2600 - 3);
  return s;
}
/** Height of the open ground (or sea bed) at absolute X, z, relative to the canyon floor. */
export function landHeight(X, z) {
  row(X, 0, A); row(X, 1, B); const az = Math.abs(z), s = shore(X, z, A[2]);
  if (s < 0) { const reef = fbm(X / 260, z / 260, 4); return SEA_Y - Math.min(-s * .012, 2.2) * (.3 + 1.4 * reef) - 44 * ss(250, 1100, -s + (reef - .5) * 1500); }
  const beach = mix(SEA_Y, GRADE_Y, ss(0, 130, s)), w = ss(430, 1500, az), inland = ss(60, 1500, s);
  if (w <= 0) return beach;
  let h = (fbm(X / 820, z / 820, 6) - .42) * 2 * (5 + .012 * A[0]) * w * mix(.35, 1, B[0]);
  h += B[1] * .55 * ss(900, 6000, az) * w;
  const up = ss(480, 480 + A[1], az), r = ridge(X / 4600 + fbm(X / 3900 + 5, z / 3900 + 5, 3) * .9, z / 4600 + fbm(X / 3900 + 17, z / 3900 + 17, 3) * .9, 8);
  const m = (r * .62 + fbm(X / 11000 + 3, z / 11000 + 3, 3) * .62 - .51 + .17 * B[0] - .12 * A[3]) * up;
  let rock = ss(0, .035, m); h += A[0] * (Math.max(m, 0) * 2.3 + rock * .018);
  const kn = Math.max(ridge(X / 1150 + 41, z / 1150 + 41, 6) - .47, 0) * B[0] * ss(520, 1000, az) * (1 - rock); h += kn * 230; rock = Math.max(rock, ss(0, .05, kn));
  const wob = fbm(X / 900, z / 900, 2) * .5; h += A[3] * (1 - rock * .8) * ridge((X * .83 + z * .56) / 1500 + wob, (-X * .56 + z * .83) / 310 + wob, 3) * 30 * w;
  return mix(beach, GRADE_Y + Math.max(h, -1.6), inland * w);
}
/** Signed distance to the sea shore at absolute X, z: positive on land. */
export const shoreDistance = (X, z) => shore(X, z, row(X, 0, A)[2]);
