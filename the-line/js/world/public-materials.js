// Public realm: surfaces that only this module uses. All are built-in lit
// materials customised through patch(), so haze, sky light and shadows match.
import * as THREE from 'three';
import { patch, GLSL } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { Kit } from './public-kit.js';
import { M, T, surface } from '../materials.js';

const S = o => new THREE.MeshStandardMaterial(o);

const PATTERN = /* glsl */`
uniform sampler2D tStone, tStoneB, tGravel, tGrass, tSoil, tWood;
float pbW(float a){ return max(fwidth(a),1e-4); }
// 1 on joints: distance to the nearest cell border, faded out when the cell is under a few pixels
float pbJoint(vec2 g, vec2 cell, float w){
  vec2 f=abs(fract(g/cell)-.5)*cell, d=cell*.5-f, a=fwidth(g);
  vec2 l=(1.-smoothstep(vec2(w),vec2(w)+max(a,vec2(.002)),d))*clamp(w/max(a,vec2(1e-4)),0.,1.)*(1.-smoothstep(cell*.25,cell,a*1.5));
  return max(l.x,l.y); }
float pbHash(vec2 c){ return lnHash(mod(c,701.)+.17); }
// stay inside float precision and seamless over an origin step
vec2 pbP(vec3 p){ return vec2(p.x, p.z); }
`;
// Pools of light under the posts and bollards that public.js really draws (positions in public.js, roof())
const POOLS = /* glsl */`
float pbPools(vec3 p){ float az=abs(p.z), dx=abs(fract(p.x/14.)-.5)*14., k;
  if(p.y>450.){ float bx=abs(fract(p.x/7.)-.5)*7., a=az-46., b=az-90.6; k=exp(-(dx*dx+a*a)/9.)+exp(-(dx*dx+b*b)/9.);
    float q=min(min(abs(az-32.5),abs(az-42.3)),abs(az-65.5)); return k*1.25+.8*exp(-(bx*bx+q*q)/2.2)+.35*(1.-smoothstep(3.,9.,abs(az-55.))); }
  vec2 l=vec2(dx,az-37.4); float r2=dot(l,l); k=exp(-r2/11.); if(az>44.) k=.3; if(p.y<50.) return k*.57+.10*exp(-(az-33.4)*(az-33.4)/3.);
  // decks: the lamps, the lit underside of the guideway, fittings at the foot of the railing (every 14 m) and light spilling out of the shops
  float ex=abs(fract(p.x/14.+.5)-.5)*14., e=az-27.4, g=az-30.2; if(az>44.15) return .24+.5*smoothstep(84.,94.,az);
  return exp(-r2/7.)*1.15+.26*exp(-r2/34.)+.16*exp(-g*g/4.)+.85*exp(-(ex*ex*.55+e*e)/2.4)+.34*smoothstep(38.6,44.,az)+.10*exp(-(az-33.4)*(az-33.4)/3.); }
`;
// Warm rooms behind the shopfronts at |z| = 44, seen in polished stone
const SHOPS = /* glsl */`
vec3 pbShops(vec3 p, vec3 v, float ro, vec2 tilt){
  vec3 r=normalize(vec3(v.x+tilt.x*.35,-v.y,v.z+tilt.y*.35)); float sg=p.z<0.?-1.:1., t=(44.-abs(p.z)*sign(r.z*sg))/max(abs(r.z),.02); vec3 h=p+r*t; float y=mod(p.y+.5,100.)-.5+r.y*t, b=.45+t*ro*.22;
  float X=h.x/7., id=floor(X), on=step(.30,lnHash(vec2(mod(id,20.)+9.*floor(p.y/100.+.5),sign(r.z)))), e=abs(fract(X)-.5)*7.;
  float win=(1.-smoothstep(3.1-b,3.1+b,e))*smoothstep(.25-b,.25+b,y)*(1.-smoothstep(4.6-b,4.6+b,y));
  float F=.04+.96*pow(1.-clamp(-v.y,0.,1.),5.); return vec3(1.,.66,.36)*win*on*F*exp(-t/45.); }
`;
const LAMPS = 'totalEmissiveRadiance+=diffuseColor.rgb*lnArt(vWP)*vec3(1.,.78,.55)*pbPools(vWP);';
const texU = { tStone: { value: tex('textures/travertine_cream_albedo.webp', { srgb: true }) }, tStoneB: { value: tex('textures/travertine_banded_albedo.webp', { srgb: true }) },
  tGravel: { value: tex('textures/gravel_light_albedo.webp', { srgb: true }) }, tGrass: { value: tex('textures/grass_albedo.webp', { srgb: true }) },
  tSoil: { value: tex('textures/desert_sand_albedo.webp', { srgb: true }) }, tWood: { value: tex('textures/timber_deck_albedo.webp', { srgb: true }) } };

// Boulevard and bridge paving, laid in lanes: a dark border with a bronze line at the edge, a promenade (timber on some
// levels), setts and leaf litter round the planters, a polished walking lane, and a patterned carpet before the shops.
const pave = patch(S({ color: 0xffffff, roughness: .62 }), 'pb-pave', {
  uniforms: texU, fPars: PATTERN + POOLS + SHOPS + /* glsl */`
float pbRough, pbMetal, pbGloss; vec2 pbTilt;
// The great window at the end of a gallery, seen in its floor: sky between the mullions (every 5 m), softer the farther it is thrown
vec3 pbWindow(vec3 p, vec3 v, float ro, vec2 tilt){
  float sg=p.z<0.?-1.:1.; vec3 r=normalize(vec3(v.x+tilt.x*.5,max(-v.y,.01),v.z+tilt.y*.5)); float rz=r.z*sg; if(rz<.03) return vec3(0.);
  float t=(97.5-abs(p.z))/rz, x=p.x+r.x*t, y=mod(p.y+.5,100.)-.5+r.y*t, b=.12+t*ro*.16, m=abs(fract(x/5.)-.5)*5.;
  float open=smoothstep(.1,.1+b,2.5-m)*smoothstep(.85-b,.85+b,y)*(1.-smoothstep(4.,24.,y))*(1.-.7*exp(-(y-5.5)*(y-5.5)/(.05+b*b)));
  vec3 c=lineSky(r); c=mix(c,dot(c,vec3(.3,.6,.1))*vec3(1.07,1.,.90),.8); return c*open*(.012+.17*pow(1.-clamp(r.y,0.,1.),4.)); }
float pbLine(float d, float w){ float a=pbW(d); return (1.-smoothstep(w,w+a,abs(d)))*min(1.,2.*w/a+.12); }
`,
  color: /* glsl */`
  {
    vec2 p=pbP(vWP); float az=abs(p.y), lv=floor(vWP.y/100.+.5), bay=floor((vWP.x+uOriginX+70.)/140.);
    float h=lnHash(vec2(lv,3.7)), h2=lnHash(vec2(lv,8.1)), D=distance(cameraPosition,vWP), far=smoothstep(60.,260.,D);
    float n1=lnFbm(vec2(p.x+bay*31.,p.y)*.35+lv*3.), n2=lnNoise(vec2(p.x+bay*17.,p.y)*1.7);
    vec3 cream=vec3(.68,.555,.42), sand=vec3(.51,.375,.255), terra=vec3(.38,.215,.135), umber=vec3(.185,.135,.105), black=vec3(.082,.072,.066), brass=vec3(.33,.20,.10);
    float stk=2.5, sta=.55, oak=0.; float wet=0., ro=.62, mt=0., j=0., inlay=0., r=.5; vec3 c; vec2 cell, q, id;
    #define SLAB(cw,sh) cell=cw; q=p; q.x+=sh*floor(p.y/cell.y); id=floor(q/cell); r=pbHash(mod(id,vec2(140.,97.))+lv*13.); j=pbJoint(q,cell,.008);
    float band=abs(fract(p.x/7.+.5)-.5)*7.;
    if(lv>4.5){                                              // roof: pale flags, warm bands
      if(az<27.){ SLAB(vec2(.5,.5),.0) c=mix(umber*1.7,sand*.62,r); inlay=pbLine(az-26.95,.03); }            // dark border at the edge
      else if(az<32.05){ SLAB(vec2(1.,.5),.5) c=mix(vec3(.56,.50,.43),vec3(.45,.385,.315),fract(r*5.3))*(.88+.18*r); inlay=.7*pbLine(abs(fract(p.x/7.)-.5)*7.,.03); }   // promenade, a thin line every 7 m
      else if(az<33.1||(az>42.&&az<42.7)){ SLAB(vec2(.125,.125),.0) c=mix(umber*1.5,vec3(.36,.30,.24),r); ro=.8; }                      // setts beside the planting
      else if(az<46.){ SLAB(vec2(1.,.5),.5) c=mix(vec3(.55,.48,.40),vec3(.43,.36,.29),fract(r*5.3))*(.88+.18*r); }
      else { SLAB(vec2(.7,.7),.0) float w=step(.5,lnNoise(floor(p/2.8)*1.7+lv)); c=mix(vec3(.50,.44,.365),vec3(.37,.30,.235),w)*(.88+.2*r); inlay=.5*pbLine(abs(fract(p.x/14.)-.5)*14.,.05); }
      stk=1.; sta=.26;
    } else if(az<26.){                                       // bridges: planks of stone across the way, bronze every 5 m
      SLAB(vec2(.7,2.5),.0) q=vec2(p.x,p.y+1.1*floor(p.x/.7)); id=floor(q/cell); r=pbHash(id+lv*13.); j=pbJoint(q,cell,.008);
      c=(r>.82?terra:r>.6?cream:sand)*(.76+.4*fract(r*7.)); inlay=pbLine(abs(fract(p.y/5.+.5)-.5)*5.,.05); ro=.46;
    } else if(az<27.25){                                     // border
      SLAB(vec2(1.4,.9),.0) c=black*(.8+.5*r); inlay=pbLine(az-26.5,.03); ro=.44;
    } else if(az<31.75){
      if(h<=.5){ vec2 b=vec2(floor(p.x/3.5+pbHash(vec2(floor(p.y/.14),5.))),floor(p.y/.14)); r=pbHash(b);   // planks, one tone each
        float gr=dot(texture2D(tWood,p/1.4).rgb,vec3(5.2,6.5,8.)); c=mix(vec3(.255,.175,.118),vec3(.215,.150,.105),fract(r*7.))*mix(1.,gr,.26*(1.-far))*(.94+.12*r); j=.8*pbJoint(p,vec2(140.,.14),.006); ro=.40+.08*r; oak=1.; }
      else { SLAB(vec2(1.,.5),.35) c=mix(sand,cream,fract(r*5.3))*(.66+.42*r); inlay=pbLine(band,.045); ro=.42; }
    } else if(az<35.4){                                      // setts under and between the planters
      SLAB(vec2(.25,.25),.0) c=mix(umber,terra*.8,r)*(.7+.6*fract(r*9.)); ro=.7;
      inlay=pbLine(az-35.3,.06);
    } else if(az<38.35){                                     // walking lane: big honed slabs, damp in places
      SLAB(vec2(1.4,.7),.5) c=mix(mix(sand,cream,fract(r*5.3)),terra*1.15,step(.93,r))*(.62+.42*r);
      wet=smoothstep(.50,.62,n1); ro=mix(.33,.17,wet); inlay=pbLine(band,.05)+pbLine(az-38.25,.05);
    } else if(az<44.15){                                     // carpets in front of the shops: chevrons, fans or a woven bond
      if(h2<.36){ float u=p.x/1.; float zig=abs(fract(u*.5)-.5)*2.; vec2 g=vec2(floor(u),(az-38.35)/.5+zig); float w=floor(g.y); r=pbHash(vec2(w,g.x)+lv); float m=mod(w,4.);
        c=(m<1.?umber:m<2.?sand:m<3.?terra:cream)*(.75+.4*r); j=max(1.-smoothstep(.02,.02+pbW(g.y),min(fract(g.y),1.-fract(g.y))),0.)*.6*step(fwidth(g.y),.5); }
      else if(h2<.7){ vec2 f=vec2(mod(p.x,5.)-2.5,az-38.35); float rr=length(f)/.2, ring=floor(rr), an=atan(f.x,f.y); vec2 g=vec2(rr,an*max(ring,1.)*.7); r=pbHash(vec2(ring,floor(g.y))+lv);
        c=mix(umber,mix(sand,cream,r),step(.28,fract(ring*.25+.1)))*(.74+.42*r); j=pbJoint(g,vec2(1.),.05); }
      else { vec2 g=vec2(p.x,az-38.35)/1.4, i=floor(g), f=fract(g); float s=mod(i.x+i.y,2.); float w=s<.5?f.x:f.y; float k=floor(w*4.); r=pbHash(i*4.+k+lv); c=(s<.5?mix(terra,sand,step(.5,fract(k*.5))):mix(cream,sand,step(.5,fract(k*.5))))*(.72+.42*r); j=pbJoint(vec2(w*1.4,0.1),vec2(.35,9.),.006); }
      ro=mix(.52,.34,smoothstep(.5,.65,n1)); float bn=pbLine(band,.35); c=mix(c,black*1.5,bn*.85); inlay=pbLine(band-.42,.035);
    } else if(az>84.){                                       // lookout: broad oiled oak boards, grey-brown
      vec2 b=vec2(floor(p.x/3.5+pbHash(vec2(floor(p.y/.2),5.))),floor(p.y/.2)); r=pbHash(b); float gr=dot(texture2D(tWood,p/2.).rgb,vec3(5.2,6.5,8.));
      c=mix(vec3(.300,.235,.175),vec3(.235,.178,.130),r)*mix(1.,gr,.30); j=.8*pbJoint(p,vec2(140.,.2),.005); ro=.30+.08*r; oak=1.; inlay=pbLine(az-84.06,.05);
    } else {                                                 // galleries: large honed slabs with bronze inlay
      SLAB(vec2(2.,2.),.0) c=mix(sand,cream,.35+.5*r)*(.70+.3*r); ro=.30; wet=.3; inlay=pbLine(abs(fract(p.y/4.)-.5)*4.,.03); }
    vec3 st=mix(texture2D(tStone,p/stk+r*.61).rgb/vec3(.7412,.6021,.4138),texture2D(tStoneB,p.yx/stk+r*.37).rgb/vec3(.3824,.3242,.2271),step(.5,fract(r*5.))*.7);
    if(oak<.5) c*=mix(vec3(1.),st,sta*(1.-far*.6))*(.90+.18*n1);
    // drifts of fallen leaves and seeds round the planting
    if(lv<4.5){ float near=(1.-smoothstep(.0,3.4,abs(az-33.4)))*smoothstep(.42,.75,n1*.55+n2*.55); vec2 g=p/.13, i=floor(g), f=fract(g)-.5; float u=pbHash(i), a=u*6.28; f+=(vec2(fract(u*17.),fract(u*31.))-.5)*.5; f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;
      float leaf=(1.-smoothstep(.16,.22,length(f*vec2(1.,2.2))))*step(1.-near*.75,fract(u*7.7))*(1.-smoothstep(.03,.09,fwidth(p.x)+fwidth(p.y)));
      c=mix(c,mix(vec3(.36,.17,.045),vec3(.20,.19,.055),fract(u*5.)),leaf); ro=mix(ro,.8,leaf); }
    c*=1.-.55*j; ro=mix(ro,.8,j*.7); c*=1.-.28*wet;
    inlay=clamp(inlay,0.,1.); c=mix(c,brass,inlay); mt=inlay*.8; ro=mix(ro,.3,inlay);
    c*=.92; pbGloss=max((1.-smoothstep(.14,.6,ro))*step(35.3,az),oak*.30); pbTilt=(vec2(fract(r*13.),fract(r*37.))-.5)*.016*(1.-.7*oak)+(vec2(n2,n1)-.5)*.02*(1.-wet); pbRough=ro; pbMetal=mt;
    diffuseColor.rgb=c;
  }`,
  rough: 'roughnessFactor=pbRough; metalnessFactor=pbMetal;',
  normal: 'normal=normalize(normal+(viewMatrix*vec4(pbTilt.x,0.,pbTilt.y,0.)).xyz);',
  emissive: LAMPS + /* glsl */`
  if(vWP.y<450.&&abs(vWP.z)>60.) totalEmissiveRadiance+=pbWindow(vWP,normalize(vWP-cameraPosition),pbRough,pbTilt);
  else if(pbGloss>.02&&vWP.y>-1.&&vWP.y<450.){ vec3 v=normalize(vWP-cameraPosition); totalEmissiveRadiance+=pbShops(vWP,v,pbRough,pbTilt)*pbGloss*(1.1+1.6*lnArt(vWP)); }
  { float az=abs(vWP.z), x=abs(fract(vWP.x/3.5)-.5)*3.5; if(vWP.y<450.&&vWP.y>50.) totalEmissiveRadiance+=vec3(1.,.66,.34)*lnArt(vWP)*2.2*(1.-smoothstep(.045,.05+fwidth(az),abs(az-35.55)))*(1.-smoothstep(.58,.62,x))*min(1.,.09/max(fwidth(az),1e-4)); }`,
});

// Canyon floor: lawn, forest soil, gravel paths, stone paving and stream bed from signed distances in aEx.
const ground = patch(S({ color: 0xffffff, roughness: .95 }), 'pb-ground', {
  uniforms: texU, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: PATTERN + POOLS + SHOPS + 'varying vec4 vEx; float pbRough, pbGloss; vec2 pbTilt;',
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
    vec3 st=mix(vec3(.41,.335,.26),vec3(.53,.455,.37),fract(r0*5.3))*(.60+.36*r0)*(.6+1.1*texture2D(tStoneB,p/2.5+r0).g); if(r0>.92) st*=vec3(.72,.52,.42);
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
    float lane=step(32.5,az)*step(az,38.2)*pv, damp=smoothstep(.48,.62,lnFbm(p*.35+5.)); c*=1.-.25*damp*lane; pbTilt=(vec2(fract(r0*13.),fract(r0*37.))-.5)*.02; pbGloss=lane*(.35+.65*damp);
    pbRough=mix(mix(.95,mix(.6,mix(.36,.18,damp),lane),pv),.25,smoothstep(-.8,-.45,wat));
    diffuseColor.rgb=c;
  }`,
  rough: 'roughnessFactor=pbRough;',
  emissive: LAMPS + 'if(pbGloss>.02) totalEmissiveRadiance+=pbShops(vWP,normalize(vWP-cameraPosition),pbRough,pbTilt)*pbGloss*(.9+.9*lnArt(vWP));',
});

// Boulders and rough steps: triplanar stone, moss on the upper faces near water level.
const rock = patch(S({ color: 0xffffff, roughness: .9 }), 'pb-rock', {
  uniforms: texU, fPars: PATTERN, color: /* glsl */`
  { vec3 n=abs(normalize(cross(dFdx(vWP),dFdy(vWP)))); n/=n.x+n.y+n.z+1e-4; vec3 q=vWP/2.5;
    vec3 t=texture2D(tStoneB,q.zy).rgb*n.x+texture2D(tGravel,q.xz).rgb*n.y+texture2D(tStoneB,q.xy).rgb*n.z;
    float f=lnFbm(vWP.xz*1.7+vWP.y*2.3), low=(1.-smoothstep(20.,60.,vWP.y));
    vec3 c=mix(vec3(.40,.36,.31),vec3(.25,.23,.205),f)*(.4+.95*t); float moss=smoothstep(.45,.75,n.y)*smoothstep(.42,.62,lnFbm(vWP.xz*1.1+7.))*low;
    c=mix(c,vec3(.12,.16,.06),moss*.5); c*=mix(1.,smoothstep(-.7,.15,vWP.y+f*.25)*.6+.4,low); diffuseColor.rgb=c; }`,
});

// Undersides of decks and bridges: big folded copper sheets with dark seams, some of them slatted timber, on boxes of
// many depths. A few small warm downlights in groups, more by the lift lobbies.
const soffit = patch(S({ color: 0xffffff, roughness: .5, metalness: .6 }), 'pb-soffit', {
  uniforms: texU, fPars: PATTERN + 'float pbRough, pbMetal, pbDown;', color: /* glsl */`
  { vec3 fn=normalize(cross(dFdx(vWP),dFdy(vWP))); vec3 an=abs(fn); pbDown=smoothstep(.6,.8,an.y); float X=vWP.x+uOriginX;
    vec2 p=pbDown>.5?vWP.xz:an.x>an.z?vWP.zy:vWP.xy; float lv=floor(vWP.y/100.+.6);
    vec2 cell=vec2(3.5,1.75), id=floor(p/cell); float r=pbHash(id+lv*7.), zone=pbHash(floor(p/vec2(14.,7.))+lv*3.);
    float n=lnFbm(vec2(X,p.y)*vec2(.12,.31)+lv), streak=lnNoise(vec2(p.x*.6,p.y*7.));
    vec3 c=mix(vec3(.40,.245,.155),vec3(.20,.128,.088),smoothstep(.35,.7,n))*(.80+.40*r)*(.88+.24*streak);
    c=mix(c,vec3(.10,.115,.10),smoothstep(.66,.85,n)*.5); pbMetal=.62; pbRough=.34+.22*n+.08*r;
    float j=pbJoint(p,cell,.022);
    if(zone>.66){ float s=abs(fract(p.x/.2)-.5)*.2, a=fwidth(p.x), g=smoothstep(.07,.07+max(a,.004),s)*(1.-smoothstep(.05,.25,a));
      c=texture2D(tWood,p.yx/vec2(2.5,5.)).rgb*vec3(3.4,2.5,1.75)*(.85+.3*pbHash(vec2(floor(p.x/.2),floor(p.y/3.5))))*(1.-.8*g)*mix(1.,.72,smoothstep(.05,.25,a)); pbMetal=0.; pbRough=.62; }
    c=mix(c,vec3(.02,.016,.013),j*.85); diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=pbRough; metalnessFactor=pbMetal;',
  emissive: /* glsl */`
  { float art=lnArt(vWP), az=abs(vWP.z), lx=abs(mod(vWP.x+70.,140.)-70.);
    totalEmissiveRadiance+=diffuseColor.rgb*art*vec3(1.,.78,.56)*.11;
    if(pbDown>.5){ vec2 c=vec2(3.5,3.5), q=vWP.xz+vec2(1.75,.9), id=floor(q/c), f=(fract(q/c)-.5)*c; float grp=max(step(.84,pbHash(floor(vec2(vWP.x/14.,az/9.))+31.)),step(lx,13.)*step(az,47.));
      float w=max(fwidth(q.x),fwidth(q.y)), k=(1.-smoothstep(.09,.10+w,length(f)))*min(1.,.03/(w*w+1e-4)+.05);
      totalEmissiveRadiance+=vec3(1.,.70,.40)*(.05+art)*(k*4.+.16*exp(-dot(f,f)*2.2))*grp*step(.45,pbHash(id)); } }`,
});

// Painted metal, fabric, rubber, cushions: linear vertex colour, alpha = glow.
const paint = patch(S({ color: 0xffffff, roughness: .72, vertexColors: true, side: THREE.DoubleSide }), 'pb-paint', {
  emissive: /* glsl */`totalEmissiveRadiance+=diffuseColor.rgb*vColor.a*(.12+lnArt(vWP)*5.);
  if(!gl_FrontFacing||inverseTransformDirection(normal,viewMatrix).y<-.5) totalEmissiveRadiance+=diffuseColor.rgb*uSunColor*.035*lnSkyVis(vWP)*max(uSunDir.y,0.);` });

// Trailing growth and small shrubs: cards cut from the leaf scans. aEx = (u, v, 0 vine | 1 shrub, light 0..1); the tint
// decides the hue, the scan only its light and dark.
const leaf = patch(S({ color: 0xffffff, roughness: .75, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42 }), 'pb-leaf', {
  uniforms: { tVine: { value: tex('foliage/hanging_vine_rgba.webp', { srgb: true }) }, tShrub: { value: tex('foliage/shrub_card_rgba.webp', { srgb: true }) } },
  vPars: 'attribute vec4 aEx; varying vec4 vEx; uniform float uTime;', vertex: 'vEx=aEx; { float s=(1.-aEx.w)*step(aEx.z,.5); transformed.x+=sin(uTime*.9+position.z*.7+position.y*.4)*.10*s; transformed.z+=sin(uTime*.7+position.x*.6)*.10*s; }',
  fPars: 'varying vec4 vEx; uniform sampler2D tVine,tShrub;',
  color: /* glsl */`{ vec4 t=vEx.z>.5?texture2D(tShrub,vEx.xy):texture2D(tVine,vEx.xy*vec2(1.,1.)); vec2 e=fwidth(vEx.xy)*512.; float mip=max(0.,.5*log2(max(dot(e,e)*.5,1.)));
    diffuseColor.a=t.a*(1.+mip*mix(.17,.06,vEx.z))-.20*vEx.z*smoothstep(.35,.8,lnNoise(vEx.xy*9.+vWP.xz*.3)); float L=dot(t.rgb,vec3(.3,.6,.1)), k=mix(L/.22,1.,clamp(mip*.12,0.,.45)); k*=.62+.76*lnNoise(vEx.xy*vec2(11.,9.)+floor(vWP.xz*.5));
    float n=lnNoise(vWP.xz*.9+vWP.y*.7+uOriginX); diffuseColor.rgb*=k*k*.55+k*.45; diffuseColor.rgb*=mix(.42,1.,vEx.w)*(.72+.56*n); }`,
  normal: 'normal=normalize(vNormal);',
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.1,1.15,.6)*(uSunColor*.012*lnSkyVis(vWP)+lnArt(vWP)*.02);' });

// Honed paving mirrors the walls opposite as soft streaks. The shared reflection picks lit and dark rooms cell by cell with
// hard edges, which on a floor breaks into blotches, so these two use the same function with smooth noise in its place.
{ const src = GLSL.match(/vec3 lnEnvR\([\s\S]*?\n(?=vec3 lnCanyonEnv)/)?.[0];
  if (src) { const soft = src.replace('lnEnvR', 'pbEnvR').replace(/lnHash\(floor\(c\)/g, 'lnNoise((c)').replace('step(.35,h2)', 'smoothstep(.2,.55,h2)').replace('step(.80,h2)', '.6*smoothstep(.45,.95,h2)').replace('hy/4.)', 'hy/16.)');
    for (const m of [pave, ground]) { const f = m.onBeforeCompile; m.onBeforeCompile = sh => { f(sh);
      sh.fragmentShader = sh.fragmentShader.replace('uniform sampler2D tStone,', soft + '\nuniform sampler2D tStone,').replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('lnEnvR(', 'pbEnvR(')); }; } } }

// Falling water. aEx = (metres across, metres fallen, width, seed); two or three layers slide over each other.
const fall = patch(S({ color: 0xffffff, roughness: .55, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'pb-fall', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx;',
  vertex: 'vEx=aEx; { float d=aEx.y; float g=lnNoiseV(vec2(uTime*.35+aEx.w,d*.05)); transformed.x+=(g-.5)*d*.045; transformed.z+=(lnNoiseV(vec2(uTime*.28+aEx.w*3.,d*.04+9.))-.5)*d*.05; }',
  fPars: 'varying vec4 vEx; float pbFoam;',
  color: /* glsl */`{
    float d=vEx.y, x=vEx.x, t=uTime, s=vEx.w*17.;
    float fallen=sqrt(d+.4)*2.2;                       // stretched as it speeds up
    x+=(lnNoise(vec2(x*1.3+s,fallen*.7-t*1.6))-.5)*.9; float a=lnFbm(vec2(x*2.2+s,fallen*1.7-t*3.4)), b=lnNoise(vec2(x*7.+s,fallen*3.6-t*7.)), c=lnNoise(vec2(x*.9+s*2.,fallen*.8-t*1.9));
    float e=min(x,vEx.z-x), body=smoothstep(0.,.55+d*.012,e+(a-.5)*1.2);
    float thin=smoothstep(0.,90.,d);
    float strand=lnNoise(vec2(x*4.6+s*1.7,fallen*.42-t*.9)), fine=lnNoise(vec2(x*13.+s,fallen*.9-t*2.6));      // threads that hold together as they drop
    float dens=mix(1.,.80,thin)*smoothstep(.12+.10*thin,.56+.10*thin,a*.34+b*.12+c*.14+strand*.28+fine*.12);
    pbFoam=smoothstep(.34,.80,strand*.45+fine*.30+b*.25); diffuseColor.rgb=mix(vec3(.24,.33,.37),vec3(.74,.78,.79),pbFoam);
    diffuseColor.a=clamp(dens*body*1.1,0.,.86)*smoothstep(0.,.3,d+.2);
  }`,
  // daylight carried through the sheet; after dark only the lamps at the lip and round the basin reach it
  emissive: `{ float up=mod(vWP.y+.5,100.), lamps=.16+1.15*exp(-up/11.)+.6*exp(-(100.-up)/9.); totalEmissiveRadiance+=diffuseColor.rgb*((uSkyAmb*.30+uSunColor*.020)*lnSkyVis(vWP)+lnArt(vWP)*vec3(.30,.235,.165)*lamps*(.35+.65*pbFoam)); }` });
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
    diffuseColor.a=(1.-smoothstep(.0,1.,d))*(1.-smoothstep(.3,1.,d))*smoothstep(.18,.85,n)*sin(ph*3.14159)*.17*near; diffuseColor.rgb=vec3(.80,.86,.90); }`,
  normal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);',
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.12*lnSkyVis(vWP)+lnArt(vWP)*vec3(.17,.135,.10)*exp(-mod(vWP.y+.5,100.)/14.));' });

// Foam where a fall lands: aEx = (-1..1, -1..1, radius, seed), rings running outwards.
const foam = patch(S({ color: 0xffffff, roughness: .6, transparent: true, depthWrite: false }), 'pb-foam', {
  vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: 'varying vec4 vEx;',
  color: /* glsl */`{ float d=length(vEx.xy), a=atan(vEx.y,vEx.x); vec2 q=vEx.xy*vEx.z; float n=lnFbm(q*1.4+vEx.w*9.), r=lnNoise(vec2(d*vEx.z*2.2-uTime*2.4+n*2.,a*2.)), f=lnFbm(q*3.5-normalize(q+1e-3)*uTime*.9);
    float core=(1.-smoothstep(.05,.62,d)); diffuseColor.a=clamp(core*1.1+smoothstep(.45,.8,r*.5+f*.6)*(1.-smoothstep(.35,1.,d)),0.,1.)*smoothstep(.2,.55,f+core*.6)*(1.-smoothstep(.8,1.,d))*.9; diffuseColor.rgb=vec3(.78,.82,.83); }`,
  emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(uSkyAmb*.15*lnSkyVis(vWP)+lnArt(vWP)*vec3(.16,.128,.092));' });

// Everything beyond a few hundred metres shares one vertex-coloured material.
const far = patch(S({ color: 0xffffff, roughness: .7, vertexColors: true, side: THREE.DoubleSide }), 'pb-far', {
  emissive: 'totalEmissiveRadiance+=mix(diffuseColor.rgb,vec3(1.,.76,.5),.6)*vColor.a*(.1+lnArt(vWP)*3.);' });

// The ten plain surfaces of the decks and furniture in one material, so a bay draws them in two calls instead of ten.
// The vertex colour holds the base colour of materials.js and, in its alpha, which surface it is (JOIN below).
const trim = surface('pb-trim', { color: 0xffffff, roughness: .8, metalness: 0, vertexColors: true }, { tilt: true,
  uniforms: { tMe: T.metal.a, tMeN: T.metal.n, tCo: T.concrete.a, tCoN: T.concrete.n, tTi: T.timber.a, tTiN: T.timber.n, tGr: T.gravel.a },
  pars: `uniform sampler2D tMe,tMeN,tCo,tCoN,tTi,tTiN,tGr;
    vec3 pbBump(sampler2D t, vec2 uv, vec2 gx, vec2 gy, float P, float k){ vec3 n=lnTex(t,uv,gx,gy,P)*2.-1.; n.xy*=k; return normalize(n); }
    float pbPanel(vec2 uv, vec2 gx, vec2 gy, vec2 cell, float w, float tone, inout vec3 col){ float j=lnGrid(uv,gx,gy,cell,w); col*=(1.+tone*(lnHash(floor(uv/cell))-.5)*2.)*(1.-.62*j); return j; }`,
  code: `int kind=int(vColor.a*12.75+.5); float dt=1.-.75*far, nb=1.-far;
    if(kind<5){                                              // bronze, dark metal, light metal, steel
      float P0=kind==1||kind==4?1.4:1.; vec3 r=lnTex(tMe,uv,gx,gy,P0)/vec3(.2888,.2992,.3154); col*=mix(vec3(1.),r,dt*(kind==1?.9:kind==4?.8:1.)); if(far<.99) tn=pbBump(tMeN,uv,gx,gy,P0,.45*nb);
      if(kind==1){ rg=.4; mt=.85; float p=lnFbm(vec2(along*.55,(vert>.5?W.y:W.z)*.32)), o=smoothstep(.38,.68,p); col=mix(col,vec3(.115,.062,.036),o*.62); col=mix(col,vec3(.16,.21,.18),smoothstep(.66,.8,p)*.25); rg+=.22*o; mt-=.35*o;
        float j=pbPanel(uv,gx,gy,vec2(1.4,2.8),.012,.09,col); rg=mix(rg,.9,j); mt*=1.-.6*j; }
      else if(kind==2){ rg=.42+.1*(macro-.5); mt=.8; col*=.9+.2*macro; }
      else if(kind==3){ rg=.32+.1*(macro-.5); mt=.95; col*=.94+.12*macro; }
      else { vec2 pc=vec2(5.6,7.), id=floor(vec2(along,uv.y)/pc); float h=lnHash(id), h2=lnHash(id+5.); col*=(.82+.3*h)*mix(vec3(1.),vec3(.86,.95,1.08),h2*.7);
        float c=h2<.33?.7:h2<.62?1.4:.35, g=h<.8?lnMaze(uv,gx,gy,c,.035,floor(h*40.)):0.; g=max(g,lnGrid(uv,gx,gy,pc,.05)); col*=1.-.72*g; rg=mix(.36+.16*(h-.5)+.08*(macro-.5),.8,g); mt=.72*(1.-.7*g); }
    } else if(kind<8){                                       // sand and white precast, board-marked concrete
      float P0=kind==5?7.:5., am=kind==5?1.1:kind==6?.45:1.15; col*=mix(vec3(1.),lnTex(tCo,uv,gx,gy,P0)/vec3(.4315,.4103,.3928),am*dt); if(far<.99) tn=pbBump(tCoN,uv,gx,gy,P0,(kind==6?.1:.75)*nb);
      float run=lnNoise(vec2(along*2.3,W.y*.045))*lnNoise(vec2(along*.37+3.,W.y*.02)); run=smoothstep(.18,.62,run)*vert; col*=1.-(kind==5?.18:kind==6?.09:.24)*(run*.8+(macro-.5)*.9);
      float j=pbPanel(uv,gx,gy,kind==5?vec2(2.8,5.):kind==6?vec2(3.5,4.):vec2(3.5,2.5),.016,.04,col); rg=mix(kind==5?.8:kind==6?.52:.86,.9,j)+.06*(macro-.5); mt=0.;
      if(kind==7&&far<.98){ vec2 q=abs(fract(uv/vec2(3.5,2.5))-.5)*vec2(3.5,2.5)-vec2(1.05,.72); col*=1.-.5*(1.-smoothstep(.012,.022+foot,length(q)))*nb*vert; }
    } else if(kind==8){ col*=mix(vec3(1.),lnTex(tGr,uv,gx,gy,2.)/vec3(.3018,.2933,.2663),dt)*(.75+.5*macro); rg=1.; mt=0.; }
    else if(kind==9){ col*=mix(vec3(1.),lnTex(tTi,uv,gx,gy,2.5)/vec3(.096,.0626,.0378),.8*dt); if(far<.99) tn=pbBump(tTiN,uv,gx,gy,2.5,.9*nb); mt=0.;
      float pl=floor(uv.y/.1471), h=lnHash(vec2(pl,floor(along/3.5+lnHash(vec2(pl,9.))))); col*=(.84+.32*h)*mix(vec3(1.),vec3(1.06,.97,.86),macro); rg=.58+(h-.5)*.14; }
    else { rg=1.; mt=0.; }`,
  emissive: 'if(kind==10) totalEmissiveRadiance=vec3(1.,.70,.40)*(.12+lnArt(vWP)*3.6);' });
{ const pack = (hex, kind) => { const f = c => { c /= 255; return Math.round(255 * (c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); }; return (f(hex >> 16) | f(hex >> 8 & 255) << 8 | f(hex & 255) << 16 | kind * 20 << 24) >>> 0; };
  // 'trim' casts shadows, 'plain' does not
  Kit.JOIN = Object.fromEntries([['bronze', 0x90694a, 1, 'trim'], ['dark', 0x3a3b3d, 2, 'plain'], ['light', 0xb4b9be, 3, 'trim'], ['steel', 0xaeb9c4, 4, 'trim'], ['sand', 0xc9b08e, 5, 'trim'], ['white', 0xe6e2da, 6, 'trim'],
    ['concrete', 0xb9b2a6, 7, 'plain'], ['soil', 0x4a3a2a, 8, 'plain'], ['timber', 0xad8560, 9, 'trim'], ['lamp', 0xffffff, 10, 'plain']].map(([n, hex, k, to]) => [n, { to, col: pack(hex, k) }])); }

export const MATS = {
  trim: { material: trim, color: true }, plain: { material: trim, color: true, cast: false },
  pave: { material: pave, cast: false }, ground: { material: ground, extra: true, cast: false }, soffit: { material: soffit, cast: false },
  paint: { material: paint, color: true }, rock: { material: rock }, leaf: { material: leaf, extra: true, color: true, cast: false },
  foam: { material: foam, extra: true, cast: false, order: 5 }, fall: { material: fall, extra: true, cast: false, order: 6 }, mist: { material: mist, extra: true, cast: false, receive: false, order: 7 }, far: { material: far, color: true },
  concrete: { material: M.concrete, cast: false }, sand: { material: M.sandConcrete }, white: { material: M.whitePanel }, timber: { material: M.timber }, bronze: { material: M.bronze }, steel: { material: M.steel },
  dark: { material: M.metalDark, cast: false }, light: { material: M.metalLight }, soil: { material: M.soil, cast: false }, lawn: { material: M.lawn, cast: false },
  glass: { material: M.glassRail, cast: false, order: 4 }, lamp: { material: M.lamp, cast: false }, water: { material: M.water, cast: false },
};
/** Colours standing in for each material at a distance: packed linear rgb and glow. Missing names are not drawn. */
const F = (hex, g = 0) => { const f = c => { c /= 255; return Math.round(255 * (c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); }; return (f(hex >> 16) | f(hex >> 8 & 255) << 8 | f(hex & 255) << 16 | Math.round(g * 255) << 24) >>> 0; };
const COLOURS = { concrete: F(0x9d9588), sand: F(0xb09a7a), white: F(0xc9c4ba), steel: F(0x98a2ac), timber: F(0x8a6444), bronze: F(0x6e4a30), dark: F(0x26272a), light: F(0x8e9499), soil: F(0x2c2a1c), lamp: F(0xffb46c, 1) };
// from 600 m on one material draws everything
export const FAR = { ...COLOURS, to: 'far', pave: F(0xa08a6c), ground: F(0x4a5438), soffit: F(0x6e4630), paint: F(0xffffff), lawn: F(0x4d6b34), rock: F(0x7d7568), water: F(0x1d4a52), leaf: F(0x4a5834), fall: 'keep' };
const keep = names => Object.fromEntries(names.split(' ').map(n => [n, 'keep']));
/** Neighbouring bays: the big surfaces keep their materials, small things share the painted one */
export const LITE = { ...COLOURS, to: 'paint', paint: 1, ...keep('pave ground soffit concrete bronze leaf fall water') };
/** Furniture layers */
export const NEAR = { ...COLOURS, to: 'paint', paint: 1, ...keep('pave ground rock water glass timber bronze leaf') };
