// Park district, materials. One lit material draws every architectural surface; what it is
// comes from the face attributes (see Writer): edges are rounded and joints are cut in the
// shader, in metres. All of them add the light that comes in through the outer glass,
// which the shared canyon light (a slot of sky overhead) does not know about.
import * as THREE from 'three';
import { patch, shaderMaterial, U } from '../core/shared.js';
import { tex } from '../core/assets.js';
import { VAULT_GLSL } from './hero-park-shape.js';

const T = n => tex('textures/' + n + '.webp', { srgb: /albedo/.test(n) });
export const TX = { tWood: { value: T('timber_deck_albedo') }, tConc: { value: T('concrete_light_albedo') }, tConcN: { value: T('concrete_light_normal') }, tGrass: { value: T('grass_albedo') }, tGrassN: { value: T('grass_normal') }, tGravel: { value: T('gravel_light_albedo') }, tTrav: { value: T('travertine_banded_albedo') }, tMetal: { value: T('metal_brushed_rough') } };

/** Light entering through the outer wall of the storey the point is in. Radiances, not irradiances. */
export const OPEN = /* glsl */`
vec3 pkWindow(vec3 p, vec3 n, float open){
  float sg=p.z<0.?-1.:1., D=max(97.6-abs(p.z),.4), fl=floor((p.y+7.)/100.)*100., top=fl+84.-p.y, bot=p.y-fl+1.;
  if(p.y>491.||p.y<-20.||top<0.) return vec3(0.);
  float a1=top/length(vec2(top,D)), c1=D/length(vec2(top,D)), a0=max(bot,0.)/length(vec2(bot,D)), c0=D/length(vec2(bot,D));
  vec3 Ls=lineSky(normalize(vec3(n.x*.8,.20,sg))), Ld=lineSky(normalize(vec3(n.x*.6,-.30,sg)));
  Ls=mix(Ls,dot(Ls,vec3(.3,.6,.1))*vec3(1.06,1.,.92),.45);      // half of it has met pale stone and timber on the way
  float s=max(n.z*sg,0.)+.5*abs(n.x);
  vec3 e=Ls*(s*a1+max(n.y,0.)*(1.-c1)+max(-n.y,0.)*.08)*.5+Ld*(s*a0+max(-n.y,0.)*(1.-c0))*.5;
  // sun thrown back by the pale walls at either end of the park, by lawn and plaza
  vec3 su=uSunColor*(.6/3.14159);
  e+=su*(max(uSunDir.x,0.)*max(-n.x,0.)+max(-uSunDir.x,0.)*max(n.x,0.))*.24*smoothstep(20.,60.,abs(p.z)+20.);
  e+=su*max(uSunDir.y,0.)*vec3(.8,.9,.6)*(.10*max(-n.y,0.)+.035);
  return e*mix(.22,1.,open)*1.55; }   // 1.55: light passed on between pale surfaces
vec3 pkSpec(vec3 p, vec3 r, float rough, float open){
  float sg=p.z<0.?-1.:1., rz=r.z*sg; if(p.y>491.) return vec3(0.);
  float t=(97.5-abs(p.z))/max(rz,.02), hy=p.y+r.y*t, fl=floor((p.y+7.)/100.)*100., s=2.+rough*t*.8;
  float m=smoothstep(-.02,.06+rough*.3,rz)*smoothstep(fl-s,fl+s,hy)*smoothstep(fl+84.+s,fl+84.-s,hy);
  return lineSky(normalize(r+vec3(0.,.02,0.)))*m*mix(.15,1.,open)*.85; }
`;
/** Snippet: add the outer light to a plain diffuse surface. */
export const WINDOW_LIGHT = /* glsl */`{ vec3 nw=inverseTransformDirection(normal,viewMatrix); totalEmissiveRadiance+=diffuseColor.rgb*(1.-metalnessFactor)*pkWindow(vWP,nw,1.)*lnInside(vWP); }`;

const S = o => new THREE.MeshStandardMaterial(o);

export const pix = patch(S({ color: 0xffffff, roughness: .5 }), 'park-pix', {
  uniforms: TX,
  vPars: 'attribute vec4 aF; attribute vec4 aI; varying vec4 vF; flat varying vec4 vI; varying vec3 vNw;',
  vertex: 'vF=aF; vI=aI; vNw=normal;',
  fPars: OPEN + /* glsl */`
  varying vec4 vF; flat varying vec4 vI; varying vec3 vNw;
  uniform sampler2D tWood,tConc,tMetal;
  float pkR,pkM,pkP; vec3 pkE; vec2 pkG;
  float pkLine(float d,float w,float a){ return 1.-smoothstep(w-a*.5,w+a,d); }
  // share of a pixel a wide that a groove of half width w covers, d from its middle: thin lines fade, they do not thicken
  float pkCut(float d,float w,float a){ d=abs(d); return clamp((min(d+a*.5,w)-max(d-a*.5,-w))/a,0.,1.); }
  vec3 pkWood(vec2 p){ vec3 c=texture2D(tWood,p/3.4).rgb/vec3(.096,.0626,.0378); return mix(vec3(dot(c,vec3(.33))),c,.72)*vec3(.36,.225,.135); }
  `,
  color: /* glsl */`
  { float id=vI.x+.25, sd=vI.y; vec2 uv=vF.xy, sz=vF.zw; vec3 P=vec3(vWP.x+uOriginX,vWP.yz), an=abs(vNw);
    vec2 fw=fwidth(uv)+1e-4; float a=max(fw.x,fw.y); vec3 c=vec3(.5); pkR=.5; pkM=0.; pkP=0.; pkE=vec3(0.); pkG=vec2(0.);
    float h0=lnHash(vec2(sd,3.1)), h1=lnHash(vec2(sd,9.7));
    vec2 e2=min(uv,sz-uv); float ed=min(e2.x,e2.y);
    vec2 W=an.y>.5?P.xz:an.x>.5?P.zy:P.xy;                 // world plane coordinates, for grime
    float n1=lnFbm(W*vec2(.55,.18)+sd), n2=lnNoise(W*vec2(9.,.7)+sd*3.);
    bool metal=id<3.||(id>14.&&id<15.);
    if(metal){
      bool rust=id>2.&&id<3.; float drift=lnFbm(W/23.+3.), box=mix(.89,1.11,h0);     // tone drifts over 20 m; neighbours stay close
      c=id<1.?vec3(.68,.69,.695):id<2.?vec3(.205,.225,.245):vec3(.40,.44,.465); c*=box*mix(.78,1.18,smoothstep(.3,.7,drift));
      pkM=.9; pkR=(id<1.?.40:.33)+.16*(n1-.5)+.10*(h1-.5);
      // brushed grain runs along the long side of each sheet
      vec2 gr=sz.y>sz.x?uv.xy:uv.yx; float v1=clamp(1.3-a*22.,0.,1.), v2=clamp(1.3-a*160.,0.,1.);
      float s1=lnNoise(vec2(gr.x*9.,gr.y*.22)+sd), s2=lnNoise(vec2(gr.x*70.,gr.y*1.3)+sd), s3=lnNoise(vec2(gr.x*420.,gr.y*4.)+sd);
      float st=(s1-.5)*.5+(s2-.5)*.6*v1+(s3-.5)*.7*v2; c*=1.+.16*st; pkR+=.16*st;
      vec2 gd=sz.y>sz.x?vec2(1.,0.):vec2(0.,1.); pkG+=gd*((s1-.5)*.05+(s2-.5)*.13*v1+(s3-.5)*.12*v2);
      pkG+=(uv/sz-.5)*vec2(.10,.16)+(vec2(h0,h1)-.5)*.05;                               // sheets bow slightly, so each carries a gradient of what it reflects
      if(rust){ float sr=lnFbm(vec2(W.x*1.7,W.y*.16)+sd*2.), bl=lnFbm(W*.5+sd), k=smoothstep(.34,.60,sr*.55+bl*.55);
        c=mix(vec3(.54,.50,.46),mix(vec3(.26,.150,.095),vec3(.44,.30,.205),lnNoise(W*vec2(5.,1.1))),k)*box; pkM=mix(.85,.30,k); pkR=mix(.34,.66,k);
        vec2 rv=abs(fract(uv/.9)-.5)*.9; if(ed<.42&&ed>.14) c*=1.-.45*(1.-smoothstep(.022,.022+a,length(rv))); }
      else {
        // long folded sheets with open 2 cm joints; each takes the light a little differently
        vec2 q=sz.y>sz.x?uv:uv.yx, pl=vec2(floor(q.x/1.2),floor(q.y/4.8+.5*mod(floor(q.x/1.2),2.))); float tone=lnHash(pl+sd);
        c*=.93+.14*tone; pkR+=.12*(tone-.5); pkG+=(vec2(lnHash(pl+3.),lnHash(pl+9.))-.5)*.03;
        float J=max(pkCut(min(fract(q.x/1.2),1.-fract(q.x/1.2))*1.2,.012,a),pkCut(min(fract(q.y/4.8+.5*mod(pl.x,2.)),1.-fract(q.y/4.8+.5*mod(pl.x,2.)))*4.8,.010,a)); c*=1.-J*.8; pkM*=1.-.5*J;
        c*=.90+.10*smoothstep(.0,1.6,sz.y-uv.y); }
      if(vNw.y<-.5) c*=.50; else if(an.y<.5) c*=.80+.20*smoothstep(0.,3.,uv.y);     // undersides and lower edges sit in their own shade
      pkR=clamp(pkR,.24,.8); }
    else if(id<4.){ vec3 t=texture2D(tConc,W/3.1+h0).rgb; c=mix(vec3(.30,.265,.22),vec3(.37,.33,.28),h1)*t*1.35*(.8+.4*n1); pkR=.85; pkG+=(vec2(lnNoise(W*7.),lnNoise(W*7.+40.))-.5)*.10; }
    else if(id<5.||(id>16.&&id<17.)){ // room linings; lit when inside a room (open == 0)
      c=id>16.?mix(vec3(.26,.215,.17),vec3(.30,.265,.23),step(.5,vNw.y))*(1.-.35*step(.5,fract(uv.y/.24))*clamp(1.3-a*8.,0.,1.)):pkWood(vec2(uv.y,uv.x)*.62+vec2(lnHash(vec2(floor(uv.x/1.2),sd))*7.,h0*5.))*(.72+.42*lnHash(vec2(floor(uv.x/1.2),sd+2.)))*(1.-.65*max(pkCut(abs(fract(uv.x/1.2)-.5)*1.2-.6,.008,a),pkCut(abs(fract(uv.y/2.7)-.5)*2.7-1.35,.008,a)));
      c=mix(c,vec3(dot(c,vec3(.33)))*vec3(1.10,1.,.86),.38); if(vI.w>0.){ float k=lnFbm(W*vec2(.9,.6)+sd); c=mix(vec3(.36,.17,.08),vec3(.72,.47,.26),smoothstep(.35,.65,k)); pkM=.35; pkR=.4; }
      if(vI.z<1.){ float sc=pow(.5+.5*cos(uv.x*2.618),3.), fall=an.y>.5?.75:.26+(.5+1.1*sc)*exp(-(sz.y-uv.y)/2.6)+.18*exp(-uv.y/1.5); pkE=c*vec3(1.,.83,.63)*fall*mix(.80,.26,uNight); } pkR=min(pkR,.6); }
    else if(id<6.){ c=vec3(1.); pkE=vec3(1.,.78,.50)*mix(3.,1.3,uNight); }
    else if(id<7.){ // book stacks behind a lit frame
      float row=.46,y=fract(uv.y/row)*row,ri=floor(uv.y/row),bay=fract(uv.x/1.15)*1.15; float bw=.055,bi=floor(uv.x/bw),hh=lnHash(vec2(bi,ri+sd)),hh2=lnHash(vec2(bi*1.7,ri*3.+sd));
      float top=.24+.13*hh, bk=step(.035,y)*step(y,top)*step(.06,hh2)*step(.24,lnHash(vec2(floor(uv.x/.38),ri*3.+sd))); vec3 bc=hh<.22?vec3(.62,.53,.40):hh<.42?vec3(.40,.13,.08):hh<.60?vec3(.12,.19,.22):hh<.78?vec3(.30,.27,.12):vec3(.46,.29,.15); 
      vec3 far=vec3(.62,.44,.27); float d=smoothstep(.10,.03,a/2.); vec3 lit=mix(vec3(.13,.07,.035),bc,bk); float sh=1.-step(.035,y); lit=mix(lit,vec3(.20,.12,.07),max(sh,step(bay,.05)));
      float glow=smoothstep(row,row*.72,y+.12)*.6+.5; c=mix(far*.62,lit,d); float bands=mix(1.,.55+.9*smoothstep(.0,.2,y)*step(y,.4),smoothstep(.4,.05,a)); c*=mix(.55,1.15,lnHash(vec2(floor(uv.x/1.15),ri+sd*2.))); pkE=c*vec3(1.,.74,.43)*(mix(.42,.34,uNight)*glow)*bands; pkR=.8; }
    else if(id<8.){ vec3 t=texture2D(tConc,W/4.+h0).rgb; c=vec3(.50,.485,.46)*t*1.3*(.78+.44*n1); vec2 g2=abs(fract(uv/vec2(3.5,2.8))-.5)*vec2(3.5,2.8); c*=1.-.35*max(pkLine(1.75-g2.x,.018,a),pkLine(1.4-g2.y,.018,a)); pkR=.8; }
    else if(id<10.){ vec2 g2=P.xz/vec2(1.4,.7); g2.x+=.5*mod(floor(g2.y),2.); vec2 f=abs(fract(g2)-.5)*vec2(1.4,.7); float j=max(pkLine(.7-f.x,.008,a),pkLine(.35-f.y,.008,a));
      float t1=lnHash(floor(g2)), t2=lnHash(floor(g2)+17.); c=mix(vec3(.225,.195,.158),vec3(.295,.258,.212),.7*t1+.3*step(.85,t2))*mix(vec3(1.),vec3(1.06,.96,.88),step(.6,t2)*.6);      // flags of mixed quarry beds, some rust, some grey
      c*=texture2D(tConc,P.xz/2.8+t2).rgb*1.45*(1.-.55*j)*(.70+.6*n1); c*=1.-.22*smoothstep(.45,.75,lnFbm(P.xz*.16+3.)); pkR=mix(.50,.74,t2); if(P.y>293.&&P.y<294.&&P.z>70.){ float wet=smoothstep(1.5,.1,uv.y+3.4*(lnFbm(P.xz*.7+8.)-.5)); c*=1.-.45*wet; pkR=mix(pkR,.62,wet); } }
    else if(id<11.){ // underside of a deck: dark coffers with fine slats and light lines
      vec2 g2=P.xz/vec2(7.,3.5),f=fract(g2); float sl=abs(fract(P.z/.35)-.5)*.35; c=mix(vec3(.16,.11,.075),vec3(.055,.05,.05),smoothstep(.10,.10+a,sl)*smoothstep(.4,.1,a))*(.7+.6*lnHash(floor(g2)));
      float rb=max(pkLine(min(f.x,1.-f.x)*7.,.25,a),pkLine(min(f.y,1.-f.y)*3.5,.18,a)); c=mix(c,vec3(.10,.11,.12),rb); pkR=.55; pkM=.3;
      float ln=pkLine(abs(f.y-.5)*3.5,.05,a)*step(.2,f.x)*step(f.x,.8)*step(.35,lnHash(floor(g2)+5.)); pkE=vec3(1.,.78,.5)*ln*(.8+3.*lnArt(vWP)); }
    else if(id<12.){ // dark bronze glazing with floors behind
      vec2 fl=vec2(1.75,3.5),q=uv/fl,i=floor(q),f=fract(q); float hh=lnHash(i+sd*2.3),hr=lnHash(vec2(floor(i.x/3.),i.y)+sd); float mu=max(pkLine(min(f.x,1.-f.x)*fl.x,.04,a),pkLine(min(f.y,1.-f.y)*fl.y,.13,a));
      c=mix(vec3(.028,.034,.038),vec3(.11,.10,.09),mu); pkR=mix(.06,.4,mu); pkM=mix(0.,.6,mu); float on=step(hr,.30+.45*max(uNight,lnArt(vWP)*.6));
      pkE=(1.-mu)*on*mix(vec3(1.,.70,.38),vec3(1.,.86,.66),hh)*(.35+.65*f.y)*(.32+.75*hh)*mix(.55+.9*lnArt(vWP),.42,uNight); }
    else if(id<13.){ // boardwalk: silvered boards 14 cm wide, laid across the way
      float q=uv.x/.145,b=floor(q),f=min(fract(q),1.-fract(q))*.145,h=lnHash(vec2(b,sd)); c=mix(pkWood(vec2(uv.y*.8+h*9.,uv.x*.6)),vec3(.34,.305,.26),.45)*(.78+.44*h); c*=1.-.85*pkCut(f,.004,a); pkR=.72; pkG.x+=(h-.5)*.04; }
    else if(id<14.){ // furniture and small parts, coloured by seed
      float k=vI.y; c=k<.5?vec3(.05):k<1.5?pkWood(uv*2.):k<2.5?vec3(.10,.085,.07):k<3.5?vec3(.75,.74,.70):k<4.5?vec3(.40,.165,.075):k<5.5?vec3(.13,.20,.24):vec3(.5,.42,.32); pkR=.6; if(vI.z<1.) pkE=c*.55*vec3(1.,.82,.6); }
    else if(id>20.){ // a hand's depth of water over pebbles, drawn out into long strands as it runs
      vec2 q=P.xz+.25*(vec2(lnNoise(P.xz*1.3),lnNoise(P.zx*1.3+5.))-.5); float r1=lnFbm(q*vec2(4.6,1.1)-vec2(0.,uTime*1.3)), r2=lnNoise(q*vec2(9.,1.9)-vec2(0.,uTime*2.6)); float k=clamp(1.3-a*8.,0.,1.), p1=lnNoise(P.xz*7.3+r1), p2=lnNoise(P.zx*15.+9.);
      vec3 bed=mix(vec3(.058,.050,.036),vec3(.165,.138,.10),mix(.4,smoothstep(.35,.75,p1*.62+p2*.42),k)); c=bed*(.7+.5*r1)+vec3(.16,.18,.18)*smoothstep(.62,.80,r1*.7+r2*.32); pkR=.30; pkG+=vec2(r1-.5,(r2-.5)*.6)*.07; }
    else if(id>19.){ // cast stone ribs: fine pale grit, faint day joints where one pour met the next
      vec3 t=texture2D(tConc,W/2.7+h0).rgb; c=vec3(.325,.285,.228)*mix(vec3(1.),t*2.2,.55)*(.90+.2*n1); c*=1.-.22*pkCut(ed,.012,a); pkR=.78; if(P.y>293.&&P.y<385.&&P.z>26.) pkE=c*smoothstep(296.,302.,P.y)*(P.z>97.?.35:1.)*vec3(1.,.62,.32)*uNight*(.40*exp(-(P.y-300.)/7.)+.10*exp(-(P.y-300.)/30.)); pkG+=(vec2(lnNoise(W*9.),lnNoise(W*9.+40.))-.5)*.08*clamp(1.3-a*12.,0.,1.); }
    else if(id>18.){ // rammed earth: courses of 9 to 20 cm, each its own colour, sandy above and stony below
      float wv=(lnNoise(vec2(W.x*.35,sd))-.5)*.16, yy=P.y+wv, l=lnNoise(vec2(yy*2.1,3.)), i1=floor(yy/.145), f1=fract(yy/.145), hh=lnHash(vec2(i1,5.)), k=clamp(1.4-a*7.,0.,1.);
      c=mix(vec3(.330,.205,.125),vec3(.455,.325,.205),smoothstep(.25,.75,l)); c=mix(c,vec3(.60,.485,.345),step(.80,hh)*.28*k); c*=mix(1.,.80+.40*hh,k); c*=mix(1.,.74+.40*f1,k*.8);
      float gr=lnNoise(W*vec2(34.,30.)), pb=smoothstep(.70,.82,lnNoise(W*vec2(15.,17.)+sd))*(1.-f1); c*=1.+(.30*(gr-.5)-.25*pb)*clamp(1.4-a*30.,0.,1.); c*=.52+.34*n1; pkR=.93; pkG+=(vec2(lnNoise(W*21.),lnNoise(W*21.+40.))-.5)*.16*clamp(1.3-a*22.,0.,1.);
      if(vI.w>0.){ float dn=sz.y-uv.y; c*=1.-.45*exp(-dn/.05); pkE=vec3(1.,.66,.34)*exp(-dn/.075)*(.02+.12*uNight); } }
    else { vec3 t=texture2D(tConc,W/5.).rgb; c=vec3(.20,.205,.21)*t*(.7+.6*n1); pkR=.7; }
    // rounded arrises: the normal leans out over the last few centimetres, and dirt sits in the gap
    if(id<4.||metal){ float r=metal?.055:.045; vec2 ck=vec2(uv.x<sz.x*.5?-1.:1.,uv.y<sz.y*.5?-1.:1.); vec2 k=clamp(1.-e2/r,0.,1.); float vis=clamp(1.3-a*7.,0.,1.); pkG+=ck*k*vis; if(metal) c=mix(c,min(c*1.55,vec3(.95)),pkCut(ed-.018,.018,a)*.8); }
    diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=clamp(pkR,.03,1.); metalnessFactor=pkM;',
  normal: /* glsl */`{ vec3 n=normalize(vNw), an=abs(n); vec3 t=an.x>.5?vec3(0.,0.,1.):vec3(1.,0.,0.), b=an.y>.5?vec3(0.,0.,1.):vec3(0.,1.,0.);
    vec3 nw=normalize(n+t*pkG.x+b*pkG.y); normal=normalize((viewMatrix*vec4(nw,0.)).xyz); }`,
  emissive: /* glsl */`{ float open=vI.z/255.; vec3 nw=inverseTransformDirection(normal,viewMatrix), V=normalize(vWP-cameraPosition), R=reflect(V,nw); float ins=lnInside(vWP);
    totalEmissiveRadiance=pkE;
    totalEmissiveRadiance+=diffuseColor.rgb*(1.-.62*metalnessFactor)*pkWindow(vWP,nw,open)*ins;
    float cs=clamp(1.-max(dot(-V,nw),0.),0.,1.), fr=pow(cs,5.); vec3 F=mix(vec3(.04),diffuseColor.rgb,metalnessFactor); F+=(1.-F)*fr*(1.-roughnessFactor)*(1.-roughnessFactor);
    vec3 sp=pkSpec(vWP,R,roughnessFactor,open);
    if(metalnessFactor>.5){ // brushed sheets smear what they mirror: cool sky above, warm ground and low sun below
      float sg=vWP.z<0.?-1.:1.; vec3 cool=mix(uSkyAmb,vec3(dot(uSkyAmb,vec3(.33))),.45)*vec3(.92,1.02,1.03), hot=uSunColor*vec3(.075,.058,.040)*(.25+.75*max(dot(R,normalize(vec3(uSunDir.x,.05,uSunDir.z))),0.)); float up=smoothstep(-.35,.55,R.y+(lnNoise(vWP.xy*.3)-.5)*.2);
      sp+=mix(hot*(.4+.6*max(R.z*sg,0.)),cool*.42,up)*mix(.30,1.,open)*(1.-uNight*.9);
      sp+=uSunColor*vec3(1.,.90,.74)*pow(max(dot(normalize(R+vec3(0.,.12,0.)),uSunDir),0.),mix(26.,9.,roughnessFactor))*.10*lnSunFar(vWP)*open; }
    totalEmissiveRadiance+=F*sp*ins; }`,
});

// Rolling ground. aEx: x path (1 inside), y planting bed, z stone edge, w unused
export const ground = patch(S({ color: 0xffffff, roughness: .95 }), 'park-ground', {
  uniforms: TX, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: OPEN + 'varying vec4 vEx; uniform sampler2D tGrass,tGravel,tGrassN,tConc; float pkB;',
  color: /* glsl */`{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); float n=lnFbm(p*.55), n2=lnNoise(p*.12+4.), n3=lnNoise(p*5.), n4=lnFbm(p*2.6+31.), px=max(length(fwidth(p)),1e-4);
    vec3 g=texture2D(tGrass,p/2.5).rgb, g2=texture2D(tGrass,p.yx/7.).rgb; float gl=dot(g,vec3(.25,.65,.1)); vec3 gv=texture2D(tGravel,p/1.4).rgb;
    vec3 lush=vec3(.60,.80,.29)*gl, dry=vec3(1.05,.92,.46)*gl, clov=vec3(.42,.66,.29)*gl; g=mix(lush,dry,smoothstep(.42,.72,n2*.55+n*.5)); g=mix(g,clov,smoothstep(.56,.66,lnFbm(p*.9+57.))*.8);
    g*=(.55+g2.g*1.6)*(.85+.45*n3)*1.05;
    float worn=smoothstep(.58,.76,lnFbm(p*.31+20.))*.5; vec3 so=vec3(.115,.082,.052)*(.5+1.1*gv.g);
    float mg=vEx.w>.5?min(-vEx.x,vEx.w-1.):9., rim=1.-smoothstep(.10,.34,mg+(n4-.5)*.42+(n3-.5)*.10);   // bare gravelly soil where a lawn meets its wall or its lip
    float x=max(vEx.x,0.)+(n4-.5)*.34*step(vEx.w,.5);                                   // 0 lawn .. 1 path, crossed slowly
    worn=max(worn,smoothstep(.10,.42,x)*.85); g=mix(g,so,clamp(worn+(n3-.5)*.4*worn,0.,1.)); g=mix(g,mix(so*.55,g,.5),smoothstep(.45,.9,vEx.y+(n-.5)*.7));
    g=mix(g,mix(so*1.15,gv*vec3(.40,.33,.25),smoothstep(.35,.6,n3)),rim*.92);
    float pa=smoothstep(.40,.66,x+(n3-.5)*.12); vec3 pc=mix(vec3(.47,.415,.335),vec3(.56,.51,.43),n)*(.45+.95*texture2D(tGravel,p/2.2).rgb);
    vec2 cp=p*4.3, ci=floor(cp); vec2 co=vec2(lnHash(ci),lnHash(ci+5.))*.6+.2; float cd=length(fract(cp)-co), cs=.10+.16*lnHash(ci+11.); float peb=(1.-smoothstep(cs-.05,cs+px*4.,cd))*step(.45,lnHash(ci+23.))*clamp(1.2-px*9.,0.,1.);
    pc=mix(pc,mix(vec3(.34,.32,.29),vec3(.66,.63,.57),lnHash(ci+3.)),peb*.8); pc*=.80+.36*smoothstep(.4,.95,x);
    vec3 c=mix(g,pc,pa); c=mix(c,mix(vec3(.34,.33,.31),vec3(.66,.63,.57),lnHash(ci+3.)),peb*smoothstep(.12,.40,x)*(1.-pa)*.9);
    { // stone seats: flags of three lengths with sanded joints
      float rw=.62, ry=floor(p.y/rw), ln=lnHash(vec2(ry,7.))<.5?1.24:.93, ux=p.x/ln+.37*ry; vec2 id=vec2(floor(ux),ry); float jt=min(min(fract(ux),1.-fract(ux))*ln,min(fract(p.y/rw),1.-fract(p.y/rw))*rw), t1=lnHash(id), t2=lnHash(id+31.);
      vec3 sc=mix(vec3(.205,.170,.128),vec3(.315,.268,.210),t1)*mix(vec3(1.),vec3(1.10,.94,.80),t2*.7)*texture2D(tConc,p/3.+t2).rgb*1.45*(.72+.5*n); sc*=1.-.55*(1.-smoothstep(.006,.012+px,jt))*clamp(1.4-px*8.,0.,1.); sc=mix(sc,so*1.1,smoothstep(.62,.78,n*.6+n4*.5)*.35);
      c=mix(c,sc,smoothstep(.45,.55,vEx.z)); } diffuseColor.rgb=c; pkB=pa; }`,
  rough: 'roughnessFactor=mix(.95,.8,pkB);',
  normal: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); vec2 g=(texture2D(tGrassN,p/2.5).xy*2.-1.)*(1.-.6*pkB)*(1.-smoothstep(.3,.6,vEx.z))*.9; normal=normalize(normal+(viewMatrix*vec4(g.x,0.,-g.y,0.)).xyz); }',
  emissive: WINDOW_LIGHT,
});

export const rock = patch(S({ color: 0xffffff, roughness: .92 }), 'park-rock', {
  uniforms: TX, vPars: 'attribute vec4 aEx; varying vec4 vEx; varying vec3 vNr;', vertex: 'vEx=aEx; { vec3 q=objectNormal; \n#ifdef USE_INSTANCING\n q=mat3(instanceMatrix)*q;\n#endif\n vNr=normalize(q); }',
  fPars: OPEN + 'varying vec3 vNr; varying vec4 vEx; uniform sampler2D tConc,tGravel; float pkW; float pkCr(float d,float w,float a){ return clamp((min(d+a*.5,w)-max(d-a*.5,-w))/a,0.,1.); }',
  color: /* glsl */`{ vec3 P=vec3(vWP.x+uOriginX,vWP.yz), n=normalize(vNr), w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z;
    float px=max(length(fwidth(P)),1e-4), hz=P.x+P.z;
    float bed=lnNoise(vec2(P.y*.9+hz*.05,3.)), bed2=lnNoise(vec2(P.y*4.3+hz*.12,lnNoise(vec2(hz*.3,P.y*.2))*.6)), m=lnFbm(vec2(hz*.35,P.y*.35)+P.x*.13), sp=lnFbm(vec2(hz,P.y+P.x)*2.7);
    bed=mix(bed,.5,smoothstep(.45,.85,n.y)); bed2=mix(bed2,.5,smoothstep(.35,.7,n.y));
    vec3 t=texture2D(tGravel,P.zy/2.3).rgb*w.x+texture2D(tGravel,P.xz/2.3).rgb*w.y+texture2D(tGravel,P.xy/2.3).rgb*w.z, t2=texture2D(tConc,P.zy/4.1).rgb*w.x+texture2D(tConc,P.xz/4.1).rgb*w.y+texture2D(tConc,P.xy/4.1).rgb*w.z;
    float l=dot(t,vec3(.333))*1.9, l2=dot(t2,vec3(.333))*2.3;
    vec3 c=mix(vec3(.19,.150,.110),vec3(.42,.345,.26),smoothstep(.15,.85,bed*.5+m*.35+bed2*.25)); c=mix(c,vec3(.42,.28,.18),smoothstep(.55,.8,m)*.35);
    c*=mix(.72,1.22,clamp(l,0.,1.2))*mix(.8,1.12,clamp(l2,0.,1.))*(.84+.32*sp);
    float cr=pkCr(abs(fract(P.y*.47+bed*.5)-.5)*2.1,.012,px); c*=1.-.45*cr*step(n.y,.6);
    float moss=smoothstep(.45,.85,n.y+(sp-.5)*.7)*smoothstep(.35,.6,lnFbm(P.xz*.45+9.)); moss=max(moss*.65,vEx.y*smoothstep(.30,.62,sp+n.y*.35)); c=mix(c,vec3(.075,.105,.030)*(.5+1.2*l)*(.8+.5*sp),clamp(moss,0.,.95));
    pkW=clamp(vEx.x*(.55+.9*lnNoise(vec2(hz*2.6,P.y*.22))),0.,1.); c*=mix(vec3(1.),vec3(.34,.36,.37),pkW); diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=mix(.93,.24,pkW);',
  normal: '{ vec3 P=vec3(vWP.x+uOriginX,vWP.yz); float px=max(length(fwidth(P)),1e-4), k1=clamp(1.3-px*5.,0.,1.),k2=clamp(1.3-px*18.,0.,1.); vec2 q=vec2(P.x+P.z,P.y); vec3 g=vec3(lnNoise(q*vec2(2.1,5.))-.5,lnNoise(q*vec2(1.8,6.)+3.)-.5,lnNoise(q*vec2(2.3,4.)+9.)-.5)*k1*.75+vec3(lnNoise(q*13.)-.5,lnNoise(q*15.+5.)-.5,lnNoise(q*14.+8.)-.5)*k2*.65; normal=normalize(normal+(viewMatrix*vec4(g,0.)).xyz); }',
  emissive: WINDOW_LIGHT,
});

export const water = patch(S({ color: 0x0b3b45, roughness: .05 }), 'park-water', {
  uniforms: { tW: { value: tex('water/water_normal.webp') } }, fPars: OPEN + 'uniform sampler2D tW;',
  color: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); diffuseColor.rgb=mix(vec3(.02,.16,.19),vec3(.05,.34,.36),lnFbm(p*.3+uTime*.03)); }',
  normal: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); vec2 g=texture2D(tW,p/7.+uTime*vec2(.010,.006)).xy+texture2D(tW,p/2.5-uTime*vec2(.012,.017)).xy-1.; normal=normalize((viewMatrix*vec4(g.x*.10,1.,g.y*.10,0.)).xyz); }',
  emissive: '{ vec3 V=normalize(vWP-cameraPosition), n=inverseTransformDirection(normal,viewMatrix), R=reflect(V,n); R.y=abs(R.y); float f=.03+.97*pow(1.-max(dot(-V,n),0.),5.); totalEmissiveRadiance+=diffuseColor.rgb*pkWindow(vWP,n,1.)*lnInside(vWP)+f*pkSpec(vWP,R,.05,1.)*lnInside(vWP); }',
});

/** Swimming water: the ray is bent into the tank and lands on a tiled floor; aEx.x is the depth there. */
export const pool = patch(S({ color: 0x0b3b45, roughness: .04 }), 'park-pool', {
  uniforms: { tW: { value: tex('water/water_normal.webp') } }, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;',
  fPars: OPEN + VAULT_GLSL + /* glsl */`varying vec4 vEx; uniform sampler2D tW; vec2 pkRip;
    // what the pool mirrors: a short walk along the ray against the vault's formula and the slope of the steps
    vec3 pkMirror(vec3 p, vec3 R){ vec3 q=vec3(p.x+uOriginX+70.,p.yz); float t=.5, d; vec3 h; bool land=false, hit=false;
      for(int i=0;i<13;i++){ h=q+R*t; d=300.+pkVault(vec2(mod(h.x,140.)-70.,h.z-53.))-h.y; if(h.z>97.||h.z<27.) break; if(h.y<300.-6.4*clamp((h.z-54.)/27.,0.,1.)){ land=true; break; } if(d<.5){ hit=true; break; } t+=clamp(d*.6,.9,20.); }
      if(land) return mix(vec3(.16,.13,.08),vec3(.09,.11,.04),lnNoise(h.xy*vec2(.6,2.)))*(pkWindow(vec3(p.x,h.yz),vec3(0.,.7,.7),1.)*1.3+uSunColor*max(uSunDir.y,0.)*.10);
      if(!hit){ if(h.z<=97.) return uSkyAmb*.20; float fx=abs(mod(q.x+R.x*(97.6-q.z)/max(R.z,.01),17.5)-8.75); return pkSpec(p,R,.05,1.)*mix(vec3(.50,.62,.74),vec3(.16,.15,.13),smoothstep(.30,.12,fx)); }      // the fins stand in the water
      vec2 o=vec2(mod(h.x,140.)-70.,h.z-53.); float r=length(o), an=atan(o.y,o.x)*28./3.14159265, rb=smoothstep(.26,.18,abs(fract(r>38.?an*2.+.0:an)-.5)*min(r/38.,1.3)); vec3 c=mix(vec3(.27,.165,.095),vec3(.66,.61,.54),rb);
      vec3 n=normalize(vec3(o.x/r*.4,-.75,o.y/r*.4)); return c*(pkWindow(vec3(p.x,h.yz),n,1.)*1.25+uSunColor*vec3(1.,.8,.56)*(.30+max(uSunDir.y,0.))*.020*step(.001,uSunDir.y)+vec3(1.,.6,.29)*max(uNight,.1)*2.*exp(-(h.y-300.)/18.)); }
    float caus(vec2 p){ float t=uTime*.35; vec2 q=p+.35*vec2(lnNoise(p*1.1+t),lnNoise(p*1.1-t+9.)); float a=abs(lnNoise(q*1.5+t*.7)-.5), b=abs(lnNoise(q*2.3-t*.8+17.)-.5); return pow(clamp(1.-2.6*a,0.,1.),6.)+.7*pow(clamp(1.-2.6*b,0.,1.),6.); }`,
  color: /* glsl */`{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); vec3 V=normalize(vWP-cameraPosition); float far=clamp(distance(vWP,cameraPosition)/90.,0.,1.);
    pkRip=(texture2D(tW,p/9.+uTime*vec2(.008,.005)).xy+texture2D(tW,p/3.1-uTime*vec2(.012,.015)).xy+.6*texture2D(tW,p/1.1+uTime*vec2(.03,-.02)).xy-1.3)*mix(.16,.05,far);
    float d=vEx.x; vec3 T=refract(V,normalize(vec3(pkRip.x,1.,pkRip.y)),.75); float L=d/max(-T.y,.25); vec2 b=p+T.xz*L;
    vec2 tl=b/.30; float px=max(fwidth(p.x),fwidth(p.y))/.30, j=max(1.-smoothstep(.04,.06+px,.5-abs(fract(tl.x)-.5)),1.-smoothstep(.04,.06+px,.5-abs(fract(tl.y)-.5)))*clamp(1.2-px*2.5,0.,1.);
    vec3 fl=mix(vec3(.105,.120,.105),vec3(.165,.170,.140),lnHash(floor(tl)))*(1.-.25*j); fl*=.20+.85*caus(b*1.05)*exp(-far*2.5);
    vec3 ab=exp(-vec3(.75,.27,.22)*L*1.7); diffuseColor.rgb=fl*ab+vec3(.002,.013,.019)*(1.-ab.r); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.9),clamp(vEx.y*smoothstep(.35,.7,lnFbm(p*2.2+uTime*vec2(-.25,.05))+vEx.y*.35),0.,1.)); }`,
  normal: 'normal=normalize((viewMatrix*vec4(pkRip.x,1.,pkRip.y,0.)).xyz);',
emissive: '{ vec3 V=normalize(vWP-cameraPosition), n=inverseTransformDirection(normal,viewMatrix), R=reflect(V,normalize(mix(n,vec3(0.,1.,0.),.55))); R.y=max(abs(R.y),.01); float f=.02+.98*pow(1.-max(dot(-V,n),0.),5.); totalEmissiveRadiance+=(diffuseColor.rgb*pkWindow(vWP,vec3(0.,1.,0.),1.)*1.1+(f>.03?f*pkMirror(vWP,R):vec3(0.)))*lnInside(vWP)+diffuseColor.rgb*vec3(.5,.8,.75)*uNight*.30; }',
});

/**
 * Air beyond the opening. A pane just inside the glass: along each ray that falls to the ground
 * it lays the desert haze the interior haze model leaves out, with the glow round a low sun.
 */
export const air = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uFake: { value: 0 }, uClear: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */`varying vec3 vP; uniform float uFake,uClear;
  void main(){ vec3 TR=mix(vec3(.50,.53,.52),vec3(.47,.525,.55),uClear); if(vP.z>0.&&vP.y>293.&&vP.y<384.) TR*=vec3(.62,.70,.80); /* the great window has no frit, only a grey-blue tint */ vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist; float sg=vP.z<0.?-1.:1.; if((vP.z-cameraPosition.z)*sg<0.) discard;
    float day=1.-uNight, mu=max(dot(V,uSunDir),0.), low=smoothstep(.55,.12,uSunDir.y)*step(0.,uSunDir.y+.05);
    float L=V.y<-.0005?min((cameraPosition.y+.5)/-V.y,60000.):60000.;
    vec3 hz=lineSky(normalize(vec3(V.x,.035,V.z)));
    float od=V.y<0.?L*mix(1./26000.,1./34000.,low):0., a=1.-exp(-od);      // dust near the ground
    vec3 warm=uSunColor*vec3(1.,.80,.52);
    vec3 c=hz*mix(vec3(1.),vec3(.92,.74,.52),low);
    // a dusty morning sky: teal overhead, a cream band at the horizon, no hard solar disc
    vec3 s0=lineSky(V), up=vec3(.10,.27,.285)*min(dot(s0,vec3(.25,.5,.25)),1.2);
    float hb=exp(-max(V.y,0.)*mix(24.,13.,mu*mu*mu));
    float st=V.y>-.02?lnNoise(vec2(atan(V.z,V.x)*4.6+V.y*6.,V.y*34.)):.5; // thin streaks of high dust
    vec3 sk=mix(up,min(c*2.3,vec3(2.7,2.45,1.95))*(.7+.6*st),hb); sk*=(.85+.45*st)*mix(.8,1.,low*mu);
    vec3 su=normalize(uSunDir), t1=normalize(cross(su,vec3(0.,1.,0.))), t2=cross(t1,su); float an=atan(dot(V,t2),dot(V,t1));
    float ray=smoothstep(.12,.5,lnNoise(vec2(an*11.,uTime*.03)));
    vec3 glow=warm*low*(pow(mu,7.)*.014+pow(mu,30.)*.10+pow(mu,160.)*.55)*vec3(1.,1.08,1.3)*(.6+.8*ray*smoothstep(.9995,.97,mu))*(V.y<0.?exp(V.y*14.):1.);
    float aa=mix(1.,.22,uClear)*(V.y<0.?a:max(sqrt(low),smoothstep(.9985,.9997,mu))); glow*=mix(1.,.45,uClear); if(V.y<0.) sk=min(c*vec3(1.5,1.12,.72),vec3(1.7,1.3,.8));
    vec3 col=(sk*aa+glow)*TR;
    if(uFake>.5&&V.y<-.0005){ // stand-in ground for working on this module alone
      vec3 g=cameraPosition+V*L; vec2 q=vec2(g.x+uOriginX,g.z); float h=lnFbm(q*.004+lnNoise(q*.0011)*2.), k=lnFbm(q*vec2(.02,.035)); float mt=smoothstep(.55,.75,lnFbm(q*.0016+7.));
      vec3 s=mix(vec3(.58,.32,.13),vec3(.20,.12,.07),mt)*(.55+.9*h)*(.8+.4*k)*(uSunColor*max(uSunDir.y,0.)/3.14*(.5+1.*smoothstep(.4,.6,h))+uSkyAmb); col=s*(1.-aa)*TR+col; aa=1.; }
    gl_FragColor=vec4(mix(vec3(0.),col,day),1.-(1.-aa*day)*TR.g);
  }` });
air.blending = THREE.CustomBlending; air.blendSrc = THREE.OneFactor; air.blendDst = THREE.OneMinusSrcAlphaFactor; air.blendSrcAlpha = THREE.OneFactor; air.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
// Fritted panes: the upper glass is printed with bands that hold back part of the direct sun, so the
// low sun comes in as separate shafts. Only the shadow maps see this sheet.
export const frit = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
export const fritDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
fritDepth.onBeforeCompile = sh => { sh.uniforms.uOriginX = U.uOriginX;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; uniform float uOriginX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp=(modelMatrix*vec4(position,1.)).xyz+vec3(uOriginX,0.,0.);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; float fh(float n){ return fract(sin(n)*43758.5453); }').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float u=mod(vFp.x,1400.)/10., i=floor(u), f=fract(u); if(fh(i)<.55&&f>.12&&f<.72) discard; }'); };
fritDepth.customProgramCacheKey = () => 'ln:park-frit';

/** Balustrade glass: nearly clear, with a soft sheen of sky or canyon at a slant. No pattern of lit windows in it. */
export const rail = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 vP,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */`varying vec3 vP,vN; void main(){ vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist, n=normalize(vN); if(dot(n,V)>0.) n=-n; vec3 R=reflect(V,n); float F=.04+.96*pow(1.-max(dot(-V,n),0.),5.), sg=vP.z<0.?-1.:1.;
    vec3 c=mix(lnGlow(vP.y+R.y*30.)*.9+uNight*vec3(.030,.022,.014),lineSky(normalize(R+vec3(0.,.06,0.)))*.5,smoothstep(.0,.6,R.z*sg)*smoothstep(-.1,.2,R.y));
    float a=mix(.055,.62,F); gl_FragColor=vec4(lnHaze(mix(vec3(.55,.68,.64)*lnGlow(vP.y)*.5,c,clamp(F*1.6,0.,1.)),vP,dist),a); }` });
export { S, patch, U };
