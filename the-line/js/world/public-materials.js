// Public realm: surfaces that only this module uses. All are built-in lit
// materials customised through patch(), so haze, sky light and shadows match.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { M } from '../materials.js';

const S = o => new THREE.MeshStandardMaterial(o);

const PATTERN = /* glsl */`
uniform sampler2D tStone, tStoneB, tGravel, tGrass, tSoil, tWood;
float pbW(float a){ return max(fwidth(a),1e-4); }
// 1 on joints: distance to the nearest cell border, faded out when the cell is under a few pixels
float pbJoint(vec2 g, vec2 cell, float w){
  vec2 f=abs(fract(g/cell)-.5)*cell, d=cell*.5-f, a=fwidth(g);
  vec2 l=(1.-smoothstep(vec2(w),vec2(w)+max(a,vec2(.002)),d))*clamp(w/max(a,vec2(1e-4)),0.,1.)*smoothstep(cell,cell*.25,a*1.5);
  return max(l.x,l.y); }
float pbHash(vec2 c){ return lnHash(mod(c,701.)+.17); }
// stay inside float precision and seamless over an origin step
vec2 pbP(vec3 p){ return vec2(p.x, p.z); }
`;
const LAMPS = /* glsl */`{ float az=abs(vWP.z); vec2 l=vec2(abs(fract(vWP.x/14.)-.5)*14.,az-37.9); float k=exp(-dot(l,l)/14.);
  if(az>44.) k=.35; vec2 m=vec2(abs(fract(vWP.x/14.+.5)-.5)*14.,az-31.); k+=.25*exp(-dot(m,m)/12.);
  float sails=(1.-uNight*.6)*exp(-az*az/500.)*.32*step(vWP.y,150.);
  totalEmissiveRadiance+=diffuseColor.rgb*lnArt(vWP)*(vec3(1.,.80,.56)*k*.75+vec3(.95,.97,.92)*sails); }`;
const texU = { tStone: { value: tex('textures/travertine_cream_albedo.webp', { srgb: true }) }, tStoneB: { value: tex('textures/travertine_banded_albedo.webp', { srgb: true }) },
  tGravel: { value: tex('textures/gravel_light_albedo.webp', { srgb: true }) }, tGrass: { value: tex('textures/grass_albedo.webp', { srgb: true }) },
  tSoil: { value: tex('textures/desert_sand_albedo.webp', { srgb: true }) }, tWood: { value: tex('textures/timber_deck_albedo.webp', { srgb: true }) } };

// Boulevard and bridge paving. Every level has its own bond, stone and accent.
const pave = patch(S({ color: 0xffffff, roughness: .62 }), 'pb-pave', {
  uniforms: texU, fPars: PATTERN + 'float pbRough, pbJ;',
  color: /* glsl */`
  {
    vec2 p=pbP(vWP); float az=abs(p.y), lv=floor(vWP.y/100.+.5), bay=floor((vWP.x+uOriginX+70.)/140.);
    float h=lnHash(vec2(lv,3.7)), far=smoothstep(60.,260.,distance(cameraPosition,vWP));
    vec2 q=p; vec2 cell=vec2(1.,.5);
    if(h<.34){ q.x+=.5*mod(floor(p.y/.5),2.); }
    else if(h<.67){ cell=vec2(1.4,.7); q=p.yx; q.x+=.7*mod(floor(p.x/.7),2.); }
    else { cell=vec2(.5,2.); q.y+=mod(floor(p.x/.5)*.7,2.); }
    vec2 id=floor(q/cell); float r=pbHash(id+lv*13.), j=pbJoint(q,cell,.007);
    vec3 st=mix(texture2D(tStone,p/2.5+r*.61).rgb, texture2D(tStoneB,p.yx/2.5+r*.37).rgb, step(.5,r)*.8);
    vec3 warm=vec3(.60,.48,.36), cool=vec3(.52,.475,.42), pale=vec3(.70,.64,.55);
    vec3 base=lv>4.5?pale*1.02:mix(warm,cool,step(.45,fract(h*7.3)));
    vec3 c=base*(.72+.5*dot(st,vec3(.333)))*mix(.86+.26*r,1.,far*.8);
    // darker cross bands on the 7 m structural grid and a running border along the edge and the shopfronts
    vec3 dark=vec3(.215,.195,.175);
    float bx=abs(fract(p.x/7.+.5)-.5)*7., band=1.-smoothstep(.24,.24+pbW(p.x),bx);
    float e1=1.-smoothstep(.45,.45+pbW(p.y),abs(az-26.75)), e2=1.-smoothstep(.3,.3+pbW(p.y),abs(az-38.3)), e3=1.-smoothstep(.2,.2+pbW(p.y),abs(az-35.35));
    float on=step(26.,az);
    float acc=max(band*step(35.3,az)*step(az,44.),max(e1,max(e2,e3)))*on;
    // fans of small setts in front of the shops on some levels
    if(h>.5&&lv<4.5&&az>38.6&&az<44.2){ vec2 f=vec2(mod(p.x,5.)-2.5,az-38.6); float rr=length(f)/.14, ring=floor(rr); float sett=pbJoint(vec2(rr,atan(f.x,f.y)*ring),vec2(1.),.06);
      c=mix(vec3(.44,.40,.36),vec3(.62,.55,.46),pbHash(vec2(ring,floor(atan(f.x,f.y)*ring))+lv))*(1.-.45*sett); j*=.0; }
    // timber promenade along the railing on other levels
    if(h<=.5&&lv<4.5&&az>27.2&&az<31.8){ c=texture2D(tWood,p/2.5).rgb*vec3(.86,.74,.62)*(.85+.3*pbHash(vec2(floor(p.y/.14),floor(p.x/3.5)))); j=pbJoint(p,vec2(3.5,.14),.004); acc=0.; }
    // bridges: planks along the crossing, dark margins drawn by geometry
    if(az<26.){ vec3 bs=r>.84?vec3(.40,.27,.19):r>.62?vec3(.72,.61,.47):vec3(.64,.52,.39); c=bs*(.74+.5*dot(st,vec3(.333)))*(.92+.16*fract(r*7.)); acc=(1.-smoothstep(.16,.16+pbW(p.y),abs(fract(p.y/5.+.5)-.5)*5.)); }
    // public galleries: large honed slabs with bronze inlay
    if(az>44.2&&lv<4.5){ c=vec3(.56,.50,.43)*(.8+.4*dot(texture2D(tStoneB,p/5.).rgb,vec3(.333))); j=pbJoint(p,vec2(2.,2.),.006); acc=0.; }
    if(lv>4.5&&az>44.){ j=pbJoint(p,vec2(2.,1.),.008); acc=band*.5; }
    c=mix(c,dark*(.8+.4*r),acc*.85);
    float wear=lnFbm(vec2(p.x,p.y)*.35+bay*7.+lv*3.);
    c*=.84+.28*wear; c*=1.-.55*j; pbJ=j;
    pbRough=mix(.5,.82,wear)-.12*acc;
    diffuseColor.rgb=c;
  }`,
  rough: 'roughnessFactor=pbRough;',
  // light falling from the lamp posts, one every 14 m at |z| = 38.4 (and along the rail between them)
  emissive: LAMPS,
});

// Canyon floor: lawn, forest soil, gravel paths, stone paving and stream bed from signed distances in aEx.
const ground = patch(S({ color: 0xffffff, roughness: .95 }), 'pb-ground', {
  uniforms: texU, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: PATTERN + 'varying vec4 vEx; float pbRough;',
  color: /* glsl */`
  {
    vec2 p=pbP(vWP); float n=lnFbm(p*.9), n2=lnNoise(p*.21+vec2(lnHash(vec2(floor((vWP.x+uOriginX+70.)/140.),1.))*9.,0.)), n3=lnNoise(p*6.);
    float path=vEx.x+(n-.5)*.22, pav=vEx.y, wat=vEx.z+(n-.5)*.9, bed=vEx.w+(n-.5)*1.6;
    vec3 g=texture2D(tGrass,p/2.5).rgb*texture2D(tGrass,p/14.).rgb*vec3(2.3,2.2,2.6); g=mix(g*vec3(.95,.92,.9),g*vec3(1.35,1.0,.8),n2); 
    vec3 so=mix(vec3(.10,.072,.047),vec3(.17,.125,.075),n)*(.7+.6*texture2D(tGravel,p/1.4).g); so=mix(so,g*vec3(.55,.62,.5),smoothstep(.42,.66,lnFbm(p*.5+31.)));
    vec3 gr=texture2D(tGravel,p/2.5).rgb*vec3(.98,.86,.69)*(.86+.24*n2);
    float r0=pbHash(floor(p/vec2(1.,.5)+vec2(.5*mod(floor(p.y/.5),2.),0.)));
    vec2 q=p; q.x+=.5*mod(floor(p.y/.5),2.); float j=pbJoint(q,vec2(1.,.5),.008);
    float az=abs(p.y);
    vec3 st=mix(vec3(.55,.49,.41),vec3(.47,.45,.415),r0)*(.72+.5*texture2D(tStoneB,p/2.5+r0).g);
    float bx=1.-smoothstep(.22,.22+pbW(p.x),abs(fract(p.x/7.+.5)-.5)*7.), ln=1.-smoothstep(.25,.25+pbW(p.y),min(abs(az-32.3),abs(az-38.3)));
    st=mix(st,vec3(.20,.185,.165),.85*max(bx*step(32.,az),ln)); st*=(1.-.5*j)*(.84+.3*n2);
    vec3 c=mix(g,so,smoothstep(.0,1.1,bed)*.85);
    float w=pbW(vEx.x);
    float edge=smoothstep(-.16-w,-.12,vEx.x)*(1.-smoothstep(.0,.03+w,vEx.x));
    c=mix(c,gr,smoothstep(-.05,.04+w,path));
    c=mix(c,vec3(.42,.39,.34)*(.8+.4*n3),edge*step(vEx.y,-.1)*.8);
    float ws=smoothstep(-1.15,-.55,wat);
    vec3 peb=mix(vec3(.30,.27,.225),vec3(.46,.42,.36),pbHash(floor(p*5.+n*2.)))*(.5+.9*texture2D(tGravel,p/1.4).g);
    c=mix(c,peb*mix(1.,.42,smoothstep(-.7,-.2,wat)),ws);
    float pv=smoothstep(-.01,.01+pbW(vEx.y),pav)*(1.-ws); c=mix(c,st,pv);
    float rim=smoothstep(-.02,.0,pav)*(1.-smoothstep(.28,.3+pbW(vEx.y),pav))*step(az,31.9); c=mix(c,vec3(.24,.22,.195),rim*.8*(1.-ws));
    pbRough=mix(mix(.95,.6,pv),.25,smoothstep(-.8,-.45,wat));
    diffuseColor.rgb=c;
  }`,
  rough: 'roughnessFactor=pbRough;',
  emissive: LAMPS,
});

// Boulders and rough steps: triplanar stone, moss on the upper faces near water level.
const rock = patch(S({ color: 0xffffff, roughness: .9 }), 'pb-rock', {
  uniforms: texU, fPars: PATTERN, color: /* glsl */`
  { vec3 n=abs(normalize(cross(dFdx(vWP),dFdy(vWP)))); n/=n.x+n.y+n.z+1e-4; vec3 q=vWP/2.5;
    vec3 t=texture2D(tStoneB,q.zy).rgb*n.x+texture2D(tGravel,q.xz).rgb*n.y+texture2D(tStoneB,q.xy).rgb*n.z;
    float f=lnFbm(vWP.xz*1.7+vWP.y*2.3), low=smoothstep(60.,20.,vWP.y);
    vec3 c=mix(vec3(.40,.36,.31),vec3(.25,.23,.205),f)*(.4+.95*t); float moss=smoothstep(.45,.75,n.y)*smoothstep(.42,.62,lnFbm(vWP.xz*1.1+7.))*low;
    c=mix(c,vec3(.12,.16,.06),moss*.5); c*=mix(1.,smoothstep(-.7,.15,vWP.y+f*.25)*.6+.4,low); diffuseColor.rgb=c; }`,
});

// Undersides of the decks: slats of pale timber on dark felt, in 3.5 m trays.
const soffit = patch(S({ color: 0xffffff, roughness: .6 }), 'pb-soffit', {
  uniforms: texU, fPars: PATTERN, color: /* glsl */`
  { vec2 p=pbP(vWP); vec3 c=texture2D(tWood,p.yx/vec2(2.5,5.)).rgb*vec3(1.05,.80,.57)*(.82+.36*pbHash(vec2(floor(p.x/.175),floor(p.y/3.5))));
    float s=abs(fract(p.x/.175)-.5)*.175, a=fwidth(p.x), gap=smoothstep(.062,.062+max(a,.004),s)*smoothstep(.3,.06,a);
    float tray=max(1.-smoothstep(.05,.05+pbW(p.x),abs(fract(p.x/3.5+.5)-.5)*3.5), 1.-smoothstep(.05,.05+pbW(p.y),abs(fract(p.y/3.5+.5)-.5)*3.5));
    c*=mix(1.,.72,smoothstep(.1,.3,a)); diffuseColor.rgb=mix(c,vec3(.03,.025,.02),max(gap*.85,tray*.8)); }`,
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*lnArt(vWP)*vec3(1.,.76,.5)*.42;',
});

// Painted metal, fabric, rubber, cushions: linear vertex colour, alpha = glow.
const paint = patch(S({ color: 0xffffff, roughness: .72, vertexColors: true, side: THREE.DoubleSide }), 'pb-paint', {
  emissive: /* glsl */`totalEmissiveRadiance+=diffuseColor.rgb*vColor.a*(.12+lnArt(vWP)*5.);
  if(!gl_FrontFacing||inverseTransformDirection(normal,viewMatrix).y<-.5) totalEmissiveRadiance+=diffuseColor.rgb*uSunColor*.035*lnSkyVis(vWP)*max(uSunDir.y,0.);` });

// Artificial daylight: a luminous membrane, cool white by day, warm and dimmer at night.
const sail = patch(S({ color: 0xf2f0ea, roughness: .8, side: THREE.DoubleSide }), 'pb-sail', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: 'varying vec4 vEx;',
  emissive: /* glsl */`{ vec2 u=vEx.xy; float rib=1.-.38*(1.-smoothstep(.0,.03+fwidth(u.x)*1.5,abs(fract(u.x*6.)-.5)*.33));
  float body=(.62+.38*(1.-dot(u*2.-1.,u*2.-1.)*.5))*rib;
  float a=lnArt(vWP); vec3 day=vec3(1.,.955,.87)*1.5, nite=vec3(1.,.78,.53)*1.05; body*=body*mix(1.,.30,smoothstep(-3.,6.,cameraPosition.y-vWP.y));   // the light goes down
  totalEmissiveRadiance=mix(day,nite,uNight)*body*a*vEx.z; }` });

// Falling water. aEx = (metres across, metres fallen, width, seed); two or three layers slide over each other.
const fall = patch(S({ color: 0xffffff, roughness: .35, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'pb-fall', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx;',
  vertex: 'vEx=aEx; { float d=aEx.y; float g=lnNoiseV(vec2(uTime*.35+aEx.w,d*.05)); transformed.x+=(g-.5)*d*.045; transformed.z+=(lnNoiseV(vec2(uTime*.28+aEx.w*3.,d*.04+9.))-.5)*d*.05; }',
  fPars: 'varying vec4 vEx;',
  color: /* glsl */`{
    float d=vEx.y, x=vEx.x, t=uTime, s=vEx.w*17.;
    float fallen=sqrt(d+.4)*2.2;                       // stretched as it speeds up
    x+=(lnNoise(vec2(x*1.3+s,fallen*.7-t*1.6))-.5)*.9; float a=lnFbm(vec2(x*2.2+s,fallen*1.7-t*3.4)), b=lnNoise(vec2(x*7.+s,fallen*3.6-t*7.)), c=lnNoise(vec2(x*.9+s*2.,fallen*.8-t*1.9));
    float e=min(x,vEx.z-x), body=smoothstep(0.,.55+d*.012,e+(a-.5)*1.2);
    float thin=smoothstep(0.,90.,d);
    float dens=mix(1.,.72,thin)*smoothstep(.06+.17*thin,.56+.10*thin,a*.65+b*.25+c*.25);
    diffuseColor.rgb=mix(vec3(.55,.68,.74),vec3(.97),smoothstep(.3,.75,a*.5+b*.6));
    diffuseColor.a=clamp(dens*body*1.25,0.,.96)*smoothstep(0.,.3,d+.2);
  }`,
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.34*lnSkyVis(vWP)+uSunColor*.022*lnSkyVis(vWP)+lnArt(vWP)*vec3(.30,.31,.30));' });
{ // the vertex stage needs its own noise and clock
  const f = fall.onBeforeCompile; fall.onBeforeCompile = sh => { f(sh); sh.vertexShader = sh.vertexShader.replace('attribute vec4 aEx;', `attribute vec4 aEx; uniform float uTime;
float lnHV(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float lnNoiseV(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(lnHV(i),lnHV(i+vec2(1,0)),f.x),mix(lnHV(i+vec2(0,1)),lnHV(i+vec2(1,1)),f.x),f.y); }`); };
}
// Mist: camera-facing puffs. aEx = (corner x, corner y, size, seed); position is the puff centre.
const mist = patch(S({ color: 0xffffff, roughness: 1, transparent: true, depthWrite: false }), 'pb-mist', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx; uniform float uTime;',
  vertex: /* glsl */`{ vEx=aEx; float ph=fract(uTime*.05+aEx.w), sz=aEx.z*(.55+.9*ph);
    vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    transformed+=r*aEx.x*sz+vec3(0.,1.,0.)*(aEx.y*sz*.7+ph*aEx.z*.6)+vec3(sin(aEx.w*40.)*ph*4.,0.,cos(aEx.w*31.)*ph*3.); }`,
  fPars: 'varying vec4 vEx;',
  color: /* glsl */`{ float ph=fract(uTime*.05+vEx.w), d=length(vEx.xy); float n=lnFbm(vEx.xy*1.6+vEx.w*50.+uTime*.06);
    float near=smoothstep(1.5,7.,distance(cameraPosition,vWP));
    diffuseColor.a=smoothstep(1.,.0,d)*smoothstep(1.,.3,d)*smoothstep(.18,.85,n)*sin(ph*3.14159)*.13*near; diffuseColor.rgb=vec3(.80,.86,.90); }`,
  normal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);',
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.12*lnSkyVis(vWP)+lnArt(vWP)*vec3(.02,.022,.022));' });

// Foam where a fall lands: aEx = (-1..1, -1..1, radius, seed), rings running outwards.
const foam = patch(S({ color: 0xffffff, roughness: .6, transparent: true, depthWrite: false }), 'pb-foam', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: 'varying vec4 vEx;',
  color: /* glsl */`{ float d=length(vEx.xy), a=atan(vEx.y,vEx.x); vec2 q=vEx.xy*vEx.z; float n=lnFbm(q*1.4+vEx.w*9.), r=lnNoise(vec2(d*vEx.z*2.2-uTime*2.4+n*2.,a*2.)), f=lnFbm(q*3.5-normalize(q+1e-3)*uTime*.9);
    float core=smoothstep(.62,.05,d); diffuseColor.a=clamp(core*1.1+smoothstep(.45,.8,r*.5+f*.6)*smoothstep(1.,.35,d),0.,1.)*smoothstep(.2,.55,f+core*.6)*smoothstep(1.,.8,d)*.9; diffuseColor.rgb=vec3(.93,.96,.97); }`,
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.15*lnSkyVis(vWP)+lnArt(vWP)*vec3(.18,.18,.17));' });

// Everything beyond a few hundred metres shares one vertex-coloured material.
const far = patch(S({ color: 0xffffff, roughness: .7, vertexColors: true, side: THREE.DoubleSide }), 'pb-far', {
  emissive: 'totalEmissiveRadiance+=mix(diffuseColor.rgb,vec3(1.,.76,.5),.6)*vColor.a*(.1+lnArt(vWP)*3.);' });

export const MATS = {
  pave: { material: pave, cast: false }, ground: { material: ground, extra: true, cast: false }, soffit: { material: soffit, cast: false },
  paint: { material: paint, color: true }, rock: { material: rock }, sail: { material: sail, extra: true, cast: false },
  foam: { material: foam, extra: true, cast: false, order: 5 }, fall: { material: fall, extra: true, cast: false, order: 6 }, mist: { material: mist, extra: true, cast: false, receive: false, order: 7 }, far: { material: far, color: true },
  concrete: { material: M.concrete, cast: false }, sand: { material: M.sandConcrete }, white: { material: M.whitePanel }, timber: { material: M.timber }, bronze: { material: M.bronze },
  dark: { material: M.metalDark, cast: false }, light: { material: M.metalLight }, soil: { material: M.soil, cast: false }, lawn: { material: M.lawn, cast: false },
  glass: { material: M.glassRail, cast: false, order: 4 }, lamp: { material: M.lamp, cast: false }, water: { material: M.water, cast: false },
};
/** Colours standing in for each material at a distance: packed linear rgb and glow. Missing names are not drawn. */
const F = (hex, g = 0) => { const f = c => { c /= 255; return Math.round(255 * (c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); }; return (f(hex >> 16) | f(hex >> 8 & 255) << 8 | f(hex & 255) << 16 | Math.round(g * 255) << 24) >>> 0; };
export const FAR = { pave: F(0xb9ad9a), ground: F(0x4f5a35), soffit: F(0xa67c52, .12), paint: F(0xffffff), concrete: F(0xaaa396), sand: F(0xbca98c), white: F(0xd6d3cc), timber: F(0xa67c52), bronze: F(0x7a5638), dark: F(0x35363a), light: F(0x9ea4aa), soil: F(0x3e4a2a), lawn: F(0x4d6b34), rock: F(0x7d7568), lamp: F(0xffd9a0, 1), water: F(0x1d4a52), sail: F(0xf4f1ea, .8), fall: 'keep' };
