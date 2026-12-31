// Hidden Marina gateway: the Nave. Nineteen stone ribs stand 24 m apart from the sea to the canyon
// (X -90 to 342). Each carries a tall arch; the wells between them are open to the sky. Inland of the
// tower the arches part at the crown and lean back until they line up with the canyon walls.
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { M } from '../materials.js';
import { patch } from '../core/shared.js';
import { Batch, Pix, Plants, K, WELL_GLSL, ROOM_GLSL, HALL_HAZE } from './marina-kit.js';

const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const PITCH = 24, RIB0 = -90, RIBS = Array.from({ length: 19 }, (_, n) => RIB0 + n * PITCH);
export const QUAY_TURN = 98;                       // the quay steps back here to make room for the ship
/** Crown of each arch, metres up; the lowest one carries the tower. */
const CROWN = [488, 472, 458, 448, 441, 438, 442, 452, 464];
const crown = X => { const q = (X - RIB0) / PITCH, i = Math.max(0, Math.min(CROWN.length - 2, Math.floor(q))); return lerp(CROWN[i], CROWN[i + 1], Math.min(1, Math.max(0, q - i))); };
const foot = X => X > QUAY_TURN ? 72.6 : lerp(71, 57, ss(-92, -40, X));
/** Half width of the opening at (X, y): an upright arch near the sea, two leaning blades towards the canyon. */
export function half(X, y) {
  const W = foot(X), Y = crown(X), t = Math.max(0, y) / Y, p = lerp(3.3, 2.7, ss(-90, 0, X)), arch = t >= 1 ? 0 : W * Math.pow(1 - Math.pow(t, p), .56);
  return lerp(arch, lerp(72.6, 63.5, ss(62, 98, y)), ss(98, 196, X));
}
/** Half width of the light well between two ribs. */
const well = X => lerp(40, 66, ss(100, 160, X));

/* ---------- ribs ---------- */
// uv.x is metres from the inner edge; uv.y says which face: 0 broad side, 1 splayed reveal, 2 nose, 3 back and top
const ribMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), 'marina-rib', {
  vPars: 'varying vec2 vRU; varying vec3 vRN;', vertex: 'vRU=uv; vRN=normal;',
  fPars: /* glsl */`varying vec2 vRU; varying vec3 vRN; vec3 rbE, rbN; float rbR, rbM; ${ROOM_GLSL}${WELL_GLSL}
    float rbL(float d,float w,float px){ return smoothstep(w+px,w-px,d)*min(1.,2.*w/max(px,1e-4)); }${HALL_HAZE}`,
  color: /* glsl */`{ rbE=vec3(0.); rbN=vec3(0.); rbR=.68; rbM=0.; float u=vRU.x, y=vWP.y, X=vWP.x+uOriginX, px=max(length(dFdx(vec2(u,y))),length(dFdy(vec2(u,y)))), art=max(lnArt(vWP),uNight*.9), id=floor(X/24.+.5); vec3 c;
    float cloud=lnFbm(vec2(vWP.z*.045+id*3.,y*.018)), run=lnNoise(vec2(vWP.z*1.7+id*9.,y*.03));
    float low=smoothstep(27.,15.,y)*step(-78.,X)*step(X,352.)*step(56.,abs(vWP.z)), hallw=step(352.,X);
    if(vRU.y>3.5){                                            // passage of the arcade: voussoirs of honed limestone, 1.3 m along the arch, edged in bronze
      float v=(vRU.y-4.)*5.2, row=floor(u/1.3), a=u-row*1.3, b=v/1.73+.5*mod(row,2.), bi=floor(b); b=(b-bi)*1.73; float h=lnHash(vec2(row,bi)+id*7.), ea=min(a,1.3-a), eb=min(b,1.73-b), j=rbL(min(ea,eb),.028,px), near=smoothstep(.09,.015,px);
      c=mix(vec3(.285,.245,.20),vec3(.445,.395,.325),h)*(.70+.55*cloud)*(.88+.22*lnNoise(vec2(u*5.,v*1.1)+h*40.)); c*=1.-.72*j;
      vec3 T=normalize(cross(vec3(1.,0.,0.),vRN)+vec3(0.,1e-4,0.)); if(T.y<0.) T=-T; rbN=(T*sign(a-.65)*smoothstep(.10,.03,ea)+vec3(sign(b-.865)*smoothstep(.10,.03,eb),0.,0.))*.42*near; rbN+=(vec3(h,fract(h*7.7),fract(h*17.3))-.5)*.05;
      c*=mix(1.,.56,smoothstep(-.05,-.75,vRN.y));             // the crown of the arch keeps its shade
      float br=smoothstep(.20+px,.20,min(v,5.2-v)); c=mix(c,vec3(.23,.135,.065),br); rbM=br*.7; rbR=mix(.55+.2*h,.36,br);
    } else if(vRU.y<.5||vRU.y>2.5){                                  // cast stone with crushed shell: lifts 4 m high, flutes that follow the arch
      c=mix(vec3(.60,.59,.57),vec3(.47,.455,.435),smoothstep(-60.,-85.,X))*(.66+.52*cloud)*(.90+.14*run); { vec2 bi=floor(vec2(u/2.2,y/4.)); c*=mix(vec3(.90,.89,.88),vec3(1.05,1.04,1.02),lnHash(bi+id*5.)); } float ring=lnNoise(vec2(u*.30+id*7.3,2.5)), rs=smoothstep(.40,.46,ring); c*=vRU.y<.5?mix(vec3(.80,.77,.75),vec3(1.06,1.06,1.05),rs):vec3(1.);   // growth rings that follow the arch, honed and rough by turns
      float lift=rbL(min(fract(y/4.),1.-fract(y/4.))*4.,.035,px), fl=fract(u/2.2); c*=1.-.45*lift;
      { // seen from close by, every lift is built of metre-high courses, and stone sheltered from the rain is darker and warmer
        float sh=max(low,hallw), cy=floor(y), q=u/2.2+.5*mod(cy,2.), ci=floor(q); vec2 e2=vec2(min(q-ci,1.-q+ci)*2.2,min(y-cy,1.-y+cy)); float h=lnHash(vec2(ci,cy)+id*3.), nr=smoothstep(.22,.04,px)*sh; c*=mix(1.,.76+.42*h,nr); c*=1.-.55*nr*rbL(min(e2.x,e2.y),.018,px); c=mix(c,c*vec3(.70,.625,.53),low); c=mix(c,c*vec3(.80,.74,.67),hallw);
        rbN=vec3(0.,sign(y-cy-.5)*smoothstep(.09,.02,e2.y),sign(q-ci-.5)*sign(vWP.z)*smoothstep(.09,.02,e2.x))*.32*nr*smoothstep(.09,.015,px); }
      if(vRU.y<.5){ float w=smoothstep(3.5,6.,u); c*=1.-w*.42*rbL(min(fl,1.-fl)*2.2,.07,px); c*=1.-w*.10*smoothstep(.5,.0,abs(fl-.2))*smoothstep(1.5,.2,px);
        // a string of lens-shaped windows runs up each rib, every one three storeys tall
        float k=smoothstep(58.,30.,u)*step(20.,y); vec2 q=vec2(u-9.5,mod(y,16.)-8.), q2=vec2(u-15.2,mod(y+8.,16.)-8.); float h=lnHash(vec2(floor(y/16.),id)), h2=lnHash(vec2(floor((y+8.)/16.),id+9.));
        if(abs(q2.x)<abs(q.x)){ q=q2; h=h2+.01; } float r=1.35*(1.-q.y*q.y/38.); float d=r-abs(q.x), hole=smoothstep(-px,px,d)*step(abs(q.y),6.16)*k*step(u,17.2), lip=smoothstep(-.45-px,-.45+px,d)*step(abs(q.y),6.7)*k*step(u,17.6)*(1.-hole);
        vec3 V=normalize(vWP-cameraPosition); mrW=px; vec2 cc=vec2(clamp(q.x+1.35,0.,2.7),mod(q.y+6.,4.)); vec3 rm=mrRoom(cc,vec2(2.7,4.),4.,vec3(V.z,V.y,max(abs(V.x),.05)),h);
        // the glass stands .8 m behind the face, in a bronze frame: what the slanting eye meets first is the stone of the reveal
        vec2 g=q+.8*vec2(V.z*(vWP.z<0.?-1.:1.),V.y)/max(abs(V.x),.12); float dg=min(1.35*(1.-g.y*g.y/38.)-abs(g.x),(6.16-abs(g.y))*.35), pane=smoothstep(.13-px,.13+px,dg)*hole, frm=smoothstep(-px,px,dg)*hole*(1.-pane), rev=hole*(1.-pane-frm);
        c=mix(c*(1.-.25*lip),c*mix(.62,.26,smoothstep(-3.,4.,g.y-q.y+q.y*.4)),rev); c=mix(c,vec3(.16,.105,.065),frm); c=mix(c,vec3(.05,.04,.035),pane); hole=pane; rbR=mix(rbR,.12,hole); rbE+=hole*rm*(.06+.30*step(.5,h)+.8*art*step(.35,h))*vec3(1.,.82,.60)*(1.-.45*uNight)*(1.-rbL(min(cc.y,4.-cc.y),.14,px)); }
      // salt and algae at the waterline
      c*=mix(vec3(.30,.34,.28),vec3(1.),smoothstep(-2.4,.8,y+cloud)); c*=mix(.80,1.,smoothstep(0.,26.,y)); { float pl=smoothstep(px,-px,y-1.5)*step(-.2,y); c=mix(c,vec3(.20,.185,.17)*(.8+.5*run),pl*.85); c*=1.-.45*smoothstep(.22,0.,abs(y-1.62)); rbR=mix(rbR,.38,pl); } }
    else if(vRU.y<1.5){                                       // the splay is lined with warm glazed tiles, like the inside of a shell
      vec2 cs=vec2(.92,.5), q=vec2(u,y)/cs; q.x+=.5*mod(floor(q.y),2.); vec2 i=floor(q), bk=floor(vec2(u*.5,y*.125)+id); float h=mix(lnHash(i+id*17.),lnHash(bk),smoothstep(.12,.7,px)*.8); c=mix(vec3(.47,.335,.275),vec3(.70,.60,.52),h*.55+.45*cloud); c=mix(c,vec3(.60,.42,.42),smoothstep(.45,.75,cloud)*.5); c=mix(c,vec3(dot(c,vec3(.34)))*vec3(1.05,1.,.93),.35); c*=(h>.93?.72:1.)*(.72+.5*lnNoise(vec2(u*.22+id*3.,y*.07))); { float bd=rbL(abs(u-.55),.07,px)+rbL(abs(fract(y/12.)-.5)*12.-5.94,.05,px)*0.; c=mix(c,vec3(.24,.155,.09),min(bd,1.)); }
      c*=1.-.45*rbL(min(min(fract(q.x),1.-fract(q.x))*cs.x,min(fract(q.y),1.-fract(q.y))*cs.y),.03,px); rbR=.24+.14*h; { float sh=max(low,hallw); c*=mix(vec3(1.),vec3(.66,.63,.58),sh); vec2 fq=fract(q)-.5; vec2 bz=smoothstep(.5-.05/cs,vec2(.5),abs(fq))*sign(fq); rbN=vec3(0.,bz.y,bz.x*sign(vWP.z))*.35*smoothstep(.06,.01,px)+(vec3(0.,fract(h*7.3),fract(h*17.7))-.5)*.05; } c*=mix(vec3(.30,.34,.28),vec3(1.),smoothstep(-2.4,.8,y+cloud)); rbE+=c*vec3(1.,.72,.46)*art*.07; }
    else { c=vec3(.80,.72,.60); rbE+=vec3(1.,.66,.34)*(.05+.35*art+2.2*uNight)*rbL(abs(u),.22,px); }
    // ivy climbs the reveals and their shoulders in one slow diagonal wave, rib after rib, as the terraces behind do
    if(vRU.y<1.5&&y>20.&&X>-70.&&X<352.){ float iv=lnFbm(vec2(vWP.z*.09+id*5.3,y*.022))+.16*sin(y*.030-id*.62)-.10*smoothstep(2.,16.,u)*step(vRU.y,.5), n3=lnNoise(vec2(u*2.6+id*7.,y*2.1)), n2=lnNoise(vec2(u*.7+id*3.,y*.5)); iv=smoothstep(.50,.56,iv+.13*(n3-.5)+.10*(n2-.5))*smoothstep(20.,32.,y);
      vec3 lf=mix(vec3(.030,.055,.022),vec3(.17,.23,.085),n2*.55+n3*.55); lf=mix(lf,vec3(.30,.12,.22)*(.5+n3),smoothstep(.70,.82,lnNoise(vec2(u*.15+id*11.,y*.045)))*.8); c=mix(c,lf,iv); rbR=mix(rbR,.9,iv); rbM*=1.-iv; rbE*=1.-iv; rbN=mix(rbN,vec3(0.,n2-.5,n3-.5)*.9,iv); }
    if(low+hallw>.01&&y>-.3&&vRU.y>.5){ // a plinth of dark basalt with a bronze bead, and shade gathering at the foot
      float pl=smoothstep(px,-px,y-1.5)*max(low,hallw), bd=smoothstep(.05+px,.05,abs(y-1.56))*max(low,hallw); c=mix(c,vec3(.085,.08,.075)*(.8+.5*run),pl); c=mix(c,vec3(.27,.165,.08),bd); rbR=mix(rbR,.62,max(pl,bd)); rbM=max(rbM,bd*.7); rbN*=1.-pl; }
    c*=mix(1.,.62+.38*smoothstep(0.,7.,y),max(low,hallw));
    diffuseColor.rgb=c; rbE+=c*mrWell(vWP,vRN)*(vRU.y<1.5&&vRU.y>.5?1.25:1.);
    // light off moving water on the feet of the ribs
    if(y<9.){ vec2 w=vec2(vWP.z+vWP.x,y*1.5)*.22; float a=0.; for(int i=0;i<2;i++){ vec2 q=w*(1.+.7*float(i))+vec2(uTime*.10,-uTime*.08); q+=.8*lnNoise(q*1.7+uTime*.25); a+=pow(max(1.-abs(2.*lnNoise(q*2.)-1.),0.),11.); } rbE+=c*a*.7*smoothstep(9.,1.,y)*(uSkyAmb*.07+uSunColor*max(uSunDir.y,0.)*.012)*smoothstep(2.5,.3,px); } }`,
  rough: 'roughnessFactor=rbR; metalnessFactor=rbM;', emissive: 'totalEmissiveRadiance+=rbE;',
  normal: 'normal=normalize(normal+(viewMatrix*vec4(rbN,0.)).xyz);',
});

/** One rib in bay-local x. half2(y): opening. door: [pier, inner, outer, spring, top] of the passage along the quay. */
export function ribGeometry(x, { h = y => 60, top = 500, base = -8, outer = 97.35, t = 2.6, nose = .8, splay = 4.2, door = null, rows = 44, west = 0, cap = null, closed = true, roofed = true }) {
  const P = [], N = [], U = [], I = [], ys = [], st = door ? [base, 0, 4, door[3], ...[.26, .5, .7, .85, .95, .99, 1].map(q => door[3] + (door[4] - door[3]) * q)] : [base];
  // rows crowd together where the arch turns over
  const y0 = st[st.length - 1], yc = cap ?? top; ys.push(...st); for (let i = 1; i <= rows; i++) { const q = i / rows; ys.push(y0 + (yc - y0) * (1 - Math.pow(1 - q, 1.9))); } if (yc < top - .5) ys.push(top);
  const quad = (a, b, c, d, n, uv) => { const k = P.length / 3; for (const [i, p] of [a, b, c, d].entries()) { P.push(...p); N.push(...(n[i] || n[0])); U.push(...uv[i]); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const arc = [base, base];                            // metres along the passage arch, for its voussoirs
  for (const s of [-1, 1]) for (let i = 0; i + 1 < ys.length; i++) {
    if (!i) arc[0] = arc[1] = base; const y1 = ys[i], y2 = ys[i + 1], a1 = h(y1), a2 = h(y2), dy = y2 - y1, solid = a1 < .05 && a2 < .05;
    const dw = y => { if (!door || y >= door[4]) return null; const m = (door[1] + door[2]) / 2, r = (door[2] - door[1]) / 2, k = y <= door[3] ? 1 : Math.sqrt(Math.max(0, 1 - ((y - door[3]) / (door[4] - door[3])) ** 2)); return [m - r * k, m + r * k]; };
    const sp = (a, y) => a < .05 && closed ? 0 : splay * Math.min(1, a / 3), b1 = a1 + sp(a1), b2 = a2 + sp(a2), d1 = dw(y1), d2 = dw(y2);
    // unit normal of the inner surface, pointing at the open side
    const nz = dy, ny = -(a1 - a2) * -1, L = Math.hypot(nz, ny) || 1;
    for (const f of [-1, 1]) { const X = f < 0 ? x - t - west : x + t, xn = f < 0 ? x - nose - west : x + nose, face = (z1, z2, w1, w2) => { const A = [X, y1, s * z1], B = [X, y1, s * w1], C = [X, y2, s * w2], D = [X, y2, s * z2], uv = [[z1 - a1, 0], [w1 - a1, 0], [w2 - a2, 0], [z2 - a2, 0]]; f * s < 0 ? quad(A, B, C, D, [[f, 0, 0]], uv) : quad(B, A, D, C, [[f, 0, 0]], [uv[1], uv[0], uv[3], uv[2]]); };
      if (d1) { const e2 = d2 || [(door[1] + door[2]) / 2, (door[1] + door[2]) / 2]; face(b1, b2, Math.max(b1, d1[0]), Math.max(b2, e2[0])); face(d1[1], e2[1], outer, outer); } else face(b1, b2, outer, outer);
      if (!solid) { const k = Math.hypot(splay, t - nose), nn = [f * splay / k, -ny / L * (t - nose) / k * -1 * -1, -s * nz / L * (t - nose) / k], A = [xn, y1, s * a1], B = [X, y1, s * b1], C = [X, y2, s * b2], D = [xn, y2, s * a2], uv = [[0, 1], [splay, 1], [splay, 1], [0, 1]]; f * s < 0 ? quad(A, B, C, D, [nn], uv) : quad(B, A, D, C, [nn], [uv[1], uv[0], uv[3], uv[2]]); } }
    if (!solid) { const n = [0, -ny / L, -s * nz / L], A = [x - nose - west, y1, s * a1], B = [x + nose, y1, s * a1], C = [x + nose, y2, s * a2], D = [x - nose - west, y2, s * a2], uv = [[-nose, 2], [nose, 2], [nose, 2], [-nose, 2]]; s < 0 ? quad(A, B, C, D, [n], uv) : quad(B, A, D, C, [n], [uv[1], uv[0], uv[3], uv[2]]); }
    if (d1) { const e2 = d2 || [(door[1] + door[2]) / 2, (door[1] + door[2]) / 2]; for (const e of [0, 1]) { const z1 = d1[e], z2 = e2[e], nr = y => { const q = Math.min(1, Math.max(0, (y - door[3]) / (door[4] - door[3]))); return [0, -q, s * (e ? -1 : 1) * Math.sqrt(1 - q * q)]; }, na = nr(y1), nb = nr(y2), n = [na, na, nb, nb], g0 = arc[e], g1 = arc[e] += Math.hypot(z2 - z1, dy), uv = [[g0, 4], [g0, 5], [g1, 5], [g1, 4]], A = [x - t - west, y1, s * z1], B = [x + t, y1, s * z1], C = [x + t, y2, s * z2], D = [x - t - west, y2, s * z2]; (e ? s : -s) < 0 ? quad(A, B, C, D, n, uv) : quad(B, A, D, C, n, uv); } }
  }
  if (roofed) for (const s of [-1, 1]) { const a = h(top), A = [x - t - west, top, s * a], B = [x + t, top, s * a], C = [x + t, top, s * outer], D = [x - t - west, top, s * outer], uv = [[0, 3], [0, 3], [9, 3], [9, 3]]; s > 0 ? quad(D, C, B, A, [[0, 1, 0]], uv) : quad(A, B, C, D, [[0, 1, 0]], uv); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
export { ribMat };
/** Bronze moulding round both passages of a rib, standing 9 cm proud of the stone. door as in ribGeometry. */
function archTrim(x, t, [, zi, zo, spring, top], w = .34) {
  const P = [], I = [], m = (zi + zo) / 2, r = (zo - zi) / 2, k = top - spring, line = [[-1, 0], [-1, spring]]; for (let i = 1; i < 14; i++) { const a = Math.PI * (1 - i / 14); line.push([Math.cos(a), spring + Math.sin(a) * k]); } line.push([1, spring], [1, 0]);
  for (const s of [-1, 1]) for (const f of [-1, 1]) line.forEach(([c, y], i) => {
    const up = y > spring ? (y - spring) / k : 0, z = m + c * r, z2 = m + c * (r + w), y2 = y + up * w, X = x + f * t, F = X + f * .09, b = P.length / 3; P.push(X, y, s * z, F, y, s * z, F, y2, s * z2, X, y2, s * z2);
    if (i) for (let q = 0; q < 3; q++) { const a = b - 4 + q; f * s > 0 ? I.push(a, a + 4, a + 1, a + 1, a + 4, a + 5) : I.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); const n = g.toNonIndexed(); n.computeVertexNormals(); return n;
}
/** The return of the gateway's end wall, from its front edge back to the mirror. */
function flank(s) { const g = new THREE.BoxGeometry(33, 511, 2.8); g.translate(-82.5, 247.5, s * 98.65); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 30, 0); return g; }

/** Flawless outer mirror of the gate bays, seen from the desert. */
const mirrorMat = patch(new THREE.MeshStandardMaterial({ color: 0xc9d6df, metalness: 1, roughness: .045 }), 'marina-mirror', {
  color: 'vec2 mq=vec2(vWP.x,vWP.y); vec2 mf=abs(fract(mq/vec2(5.,10.)+.5)-.5)*vec2(5.,10.); float mw=fwidth(mq.x)+fwidth(mq.y); diffuseColor.rgb*=1.-.35*smoothstep(.04+mw,.04,min(mf.x,mf.y))*min(1.,.08/mw);',
});

/* ---------- the inhabited wall between two ribs ---------- */
/**
 * Storeys stacked in drums of three, each drum set forward or back so that a slow wave of terraces climbs
 * diagonally from rib to rib. face(y): line of the ribs. Records boxes, planting and nothing walkable.
 */
export function hangingStreet(r, pix, plants, { x0, x1, s, y0, y1, face, limit = 96, phase = 0, deep = 1, lod = 1, wellZ = 0, floor3 = 12, still = 0, green = .06 }) {
  const w = x1 - x0; let prev = null;
  for (let y = y0; y < y1 - 3; y += floor3) {
    const h = Math.min(floor3, y1 - y), wave = Math.sin(y * .030 - phase * .62) * .5 + .5, set = still ? still : 3.5 + 8.5 * wave * deep; let f = Math.max(face(y + h / 2), face(y + h)) + set; f = Math.max(f, wellZ); f = Math.round(f * 4) / 4; if (f > limit - 5) { prev = null; continue; }
    const u = r(), tall = u < .10 && h > 11, k = tall ? K.ROOM : u < .46 ? K.LOGGIA : u < .46 + green ? K.GREEN : K.GLASS;
    // the street of rooms, broken once so that no two drums share a joint
    const c = tall ? x1 : x0 + 3.5 * Math.round(r.range(.3, .7) * w / 3.5), back = Math.min(limit + 1, f + 14);
    pix.add(x0, c, y, y + h, s * f, s * back, k, r()); if (c < x1) { const o = r.chance(.5) ? 1.6 : 0; pix.add(c, x1, y, y + h, s * (f + o), s * back, r.chance(.7) ? K.GLASS : K.LOGGIA, r()); }
    // terrace edge: a deep stone lip in front, a rail and planting where the drum below reaches further out
    const lip = prev !== null && prev < f - .8 ? prev : f - 1.5; pix.add(x0, x1, y - .55, y + .05, s * (lip - .5), s * (f + 1), K.SHELL, r());
    if (lod) { pix.add(x0, x1, y + 1.02, y + 1.1, s * (lip - .35), s * (lip - .27), K.DARK, r()); for (const v of [4, 8]) if (v < h - 1) pix.add(x0, tall ? x0 + .01 : x1, y + v - .14, y + v + .1, s * (f - 1.2), s * (f + 1), K.SHELL, r()); }
    const room = f - lip; if (plants && (room > 1.6 || r.chance(.25))) { const kind = r.pick(['sage', 'sage', 'silver', 'green', 'deep', 'violet']); const n = Math.round(w / 2.6); for (let q = 0; q < n; q++) { const x = x0 + (q + .5) * w / n + r.range(-.5, .5); if (r.chance(.84)) plants.bush(x, y + .55, s * (lip + .5), r.range(.9, 1.7), r.chance(.8) ? kind : 'silver'); if (r.chance(.55)) plants.vine(x, y + .4, s * (lip - .55), r.range(1.4, 2.4), r.range(2.5, 9), s > 0 ? Math.PI : 0, kind); if (room > 4 && r.chance(.28)) plants.tree(x, y, s * (lip + room * .5), r.range(5, 8.5), r.pick(['sage', 'silver', 'green'])); } }
    prev = f;
  }
}

/** Columns and doorways of a rib at X: [pier inner, pier outer, door outer]. */
const doorOf = X => X < -80 ? [74, 74.6, 86.6, 8, 17] : X > QUAY_TURN ? [75.5, 76, 88.6, 7, 15] : [Math.max(62.4, foot(X) + 2.4), 62.6 + Math.max(0, foot(X) - 60) * .4, 83.8, 7, 17];

export function buildGate(walk) {
  const r = rng(1906, 7), pix = new Pix(), plants = new Plants(rng(7, 9)), bat = [new Batch(), new Batch(), new Batch()], bay = X => Math.max(0, Math.min(2, Math.round(X / 140)));
  const bx = (m, x0, x1, ...a) => { const i = bay((x0 + x1) / 2); bat[i].box(m, x0 - i * 140, x1 - i * 140, ...a); };
  for (const X of RIBS) {
    const i = bay(X), first = X === RIB0, t0 = 2.6, d = doorOf(X), Yc = X <= QUAY_TURN + 5 ? crown(X) : null;
    bat[i].geo(ribMat, ribGeometry(X - i * 140, { h: y => half(X, y), cap: Yc, door: d, t: first ? 5 : 2.6, splay: first ? 9 : 4.6, nose: first ? 1 : .8, outer: first ? 100.05 : 97.35, top: first ? 503 : 500, rows: first ? 52 : 40 })); if (!first) bat[i].geo(M.bronze, archTrim(X - i * 140, t0, d));
    for (const s of [-1, 1]) { const t = first ? 5 : 2.6, a = half(X, 4); walk.wall(X - t, X + t, -6, 12, s * a, s * d[1]); walk.wall(X - t, X + t, -6, 12, s * d[2], s * 97.4); }
  }
  // the outermost lip: a thinner frame standing 7 m in front of the first rib, so the mouth has a real shadow line
  bat[0].geo(ribMat, ribGeometry(-98, { h: y => { const t = Math.max(0, y) / 497; return t >= 1 ? 0 : 89 * Math.pow(1 - Math.pow(t, 3.5), .56); }, cap: 497, t: 1.8, splay: 2.6, nose: .5, outer: 100.05, top: 503, rows: 48 }));
  for (const s of [-1, 1]) walk.wall(-100, -96, -6, 12, s * 88.6, s * 100);
  // the wells: homes, terraces and halls behind the line of the ribs
  RIBS.slice(0, -1).forEach((X, n) => {
    const x0 = X + (n ? 2.6 : 5), x1 = X + PITCH - 2.6, mid = (x0 + x1) / 2, early = X < QUAY_TURN - 3, W = well(mid);
    for (const s of [-1, 1]) {
      const base = early ? 20 : 18, f = y => half(mid, y), gallery = X > 200;
      hangingStreet(r, pix, plants, { x0, x1, s, y0: base, y1: gallery ? 96 : 500, face: f, green: .20, phase: n + (s > 0 ? 2.4 : 0), wellZ: early || X < 150 ? W * ss(250, 340, base + 330) : 0 });
      if (gallery) for (let k = 1; k <= 4; k++) hangingStreet(r, pix, plants, { x0, x1, s, y0: 100 * k, y1: 100 * k + 96, face: () => 62.5, green: .2, phase: n + k * 1.7, deep: .8 });
      // shops and boat rooms along the quay
      const zq = early ? 84.4 : 88.8; for (let x = x0; x < x1 - 1; x += 9.4) pix.add(x, Math.min(x1, x + 9), 0, 6.4, s * zq, s * 97, r.chance(.55) ? K.VITRINE : K.ROOM, r()); pix.add(x0, x1, 6.4, base, s * (zq - 1.6), s * 97, K.TIMBER, r()); pix.add(x0, x1, 6.1, 6.6, s * (zq - 3), s * 97, K.SHELL, r());
      // planting of the arcade: a green panel on the boards above the shops, ferns trailing from the storey overhead
      { const zw = zq - 1.6, g0 = x0 + 1.4 + (n % 2) * 8; pix.add(g0, g0 + 7.6, 7.4, base - 1.4, s * (zw - .45), s * zw, K.GREEN, r()); pix.add(g0 - .12, g0 + 7.72, 7.2, 7.4, s * (zw - .6), s * zw, K.DARK, r());
        for (let q = 0; q < 7; q++) plants.vine(x0 + 1.2 + q * 2.6 + r.range(-.5, .5), base - .3, s * (zw - 1.1 - (q % 3) * .5), r.range(1.6, 2.5), r.range(2.5, 6.5), s > 0 ? Math.PI : 0, r.pick(['green', 'deep', 'sage']));
        for (let q = 0; q < 4; q++) plants.bush(g0 + 1 + q * 1.9, 7.5, s * (zw - .7), r.range(.7, 1.1), r.pick(['green', 'sage', 'violet'])); }
      bx(M.lamp, x0 + 1, x1 - 1, 6.02, 6.1, s * (zq - 2.7), s * (zq - 2.58)); walk.wall(x0 - 1, x1 + 1, 0, 6, s * zq, s * 97);
      // solid backing so that no light leaks through the wall
      pix.add(X, X + PITCH, -8, 499, s * 96.6, s * 97.3, K.DARK, .3);
    }
  });
  // decks at the city's levels where the nave meets the canyon
  for (const s of [-1, 1]) {
    for (let k = 1; k <= 4; k++) {
      const y = k * 100; bx(M.sandConcrete, 208, 350, y - 3, y, s * 45, s * 66); bx(M.paving, 208, 350, y, y + .04, s * 45.4, s * 62); for (let x = 207.95; x < 349; x += 47.35) pix.add(x, x + 47.3, y - 3.25, y - .9, s * 44.95, s * 66, K.TIMBER, r());   // one thick board, so that it survives the far versions
      // the edge is scalloped with planters
      bat[2].rail(M, 208 - 280, 334 - 280, s * 45.3, s * 45.3, y); walk.floor(208, 350, s * 45.6, s * 61, y); walk.wall(208, 350, y - 1, y + 14, s * 61.2, s * 97); walk.wall(207, 208.3, y, y + 2, s * 44, s * 66); bx(M.bronze, 207.9, 208.1, y, y + 1.2, s * 45.3, s * 62);
      if (k < 4) { walk.floor(336, 351, s * 26, s * 47, y); bx(M.sandConcrete, 336, 350, y - 2.4, y, s * 26.2, s * 46); bx(M.paving, 336, 350, y, y + .04, s * 26.2, s * 46); const b = bat[2]; b.rail(M, 336.2 - 280, 336.2 - 280, s > 0 ? 26.2 : -45.3, s > 0 ? 45.3 : -26.2, y); b.rail(M, 336.2 - 280, 350 - 280, s * 26.3, s * 26.3, y); }
      for (let x = 212; x < 330; x += 12) { bx(M.stone, x, x + 7, y, y + .55, s * 46, s * 48.2); for (let q = 0; q < 6; q++) plants.bush(x + .6 + q * 1.15, y + .8, s * 47.1, r.range(.8, 1.2), r.pick(['sage', 'silver', 'violet', 'white'])); plants.tree(x + 3.5, y + .4, s * 47.4, r.range(5, 8), r.pick(['sage', 'silver'])); for (let q = 0; q < 4; q++) plants.vine(x + 1 + q * 1.6, y + .4, s * 45.1, 1.8, r.range(4, 13), s > 0 ? Math.PI : 0, r.pick(['sage', 'violet', 'silver'])); }
    }
    for (const [a, b] of [[-66, 70], [70, 210], [210, 350]]) bx(mirrorMat, a, b, 0, 500, s * 97.4, s * 100);
    bat[0].geo(ribMat, flank(s));
  }
  roof(r, bx, plants, walk);
  return { pix, plants, bat };
}

/** Roof: promenades both sides, a foot-bridge on the back of every rib, railings round the wells. */
function roof(r, bx, plants, walk) {
  const Y = 500;
  RIBS.slice(0, -1).forEach((X, n) => {
    const x0 = X + (n ? 2.6 : 5), x1 = X + PITCH - 2.6, W = Math.ceil(well((x0 + x1) / 2)), a = half(X, 499) > .1 ? 0 : 1;
    for (const s of [-1, 1]) {
      bx(M.stone, X - 2.6, x1 + 2.6, 498.6, Y, s * W, s * 97.3); bx(M.paving, X - 2.6, x1 + 2.6, Y, Y + .1, s * 84, s * 97.3); bx(M.paving, X - 2.6, x1 + 2.6, Y, Y + .1, s * W, s * (W + 6)); bx(n % 3 === 1 ? M.water : M.lawn, x0, x1, Y, Y + .12, s * (W + 6), s * 84); if (n % 3 === 1) for (const z of [W + 5.6, 83.6]) bx(M.stone, x0, x1, Y, Y + .5, s * z, s * (z + .8));
      bx(M.metalLight, X, X + PITCH, Y + 1.25, Y + 1.33, s * 96.7, s * 97.6); bx(M.glassRail, X, X + PITCH, Y, Y + 1.25, s * 97.1, s * 97.15); bx(M.lamp, X, X + PITCH, Y + .12, Y + .17, s * 96.8, s * 96.9);
      bx(M.glassRail, x0, x1, Y, Y + 1.2, s * W, s * (W + .05)); bx(M.metalLight, x0, x1, Y + 1.2, Y + 1.26, s * W - .04, s * W + .06); walk.wall(x0, x1, Y, Y + 1.2, s * (W - .3), s * (W + .3));
      if (n % 3 !== 1) { const c = n % 3 ? 5 : 8; for (let q = 0; q < c; q++) { const x = r.range(x0 + 1.5, x1 - 1.5), z = s * r.range(W + 8, 82); q % 3 ? plants.bush(x, Y + .7, z, r.range(1.6, 3.4), r.pick(['sage', 'silver', 'deep', 'violet']), .6) : plants.tree(x, Y, z, r.range(6, 11), r.pick(['deep', 'sage', 'silver'])); } }
      if (a) { bx(M.paving, X - 2.4, X + 2.4, Y, Y + .1, 0, s * W); for (const e of [-2.5, 2.5]) { bx(M.glassRail, X + e - .02, X + e + .02, Y, Y + 1.2, 0, s * W); bx(M.metalLight, X + e - .04, X + e + .04, Y + 1.2, Y + 1.26, 0, s * W); walk.wall(X + e - .1, X + e + .1, Y, Y + 1.2, 0, s * W); } walk.floor(X - 2.4, X + 2.4, 0, s * W, Y + .1); }
      walk.floor(X - 2.6, x1 + 2.6, s * W, s * 96.6, Y + .1);
    }
  });
  for (const s of [-1, 1]) { bx(M.stone, 342, 350, 498.6, 500, s * 66, s * 97.3); bx(M.paving, 342, 350, 500, 500.1, s * 66, s * 97.3); walk.floor(341, 352, s * 66, s * 96.6, Y + .1); walk.wall(-95, 352, Y, Y + 1.3, s * 96.7, s * 98); }
  bx(M.glassRail, -92.9, -92.8, 503, 504.2, -99, 99); walk.wall(-100, -92.4, Y, Y + 4, -99, 99);
}
