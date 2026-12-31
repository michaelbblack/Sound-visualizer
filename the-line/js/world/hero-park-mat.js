// Park district, materials. One lit material draws every architectural surface; what it is
// comes from the face attributes (see Writer): edges are rounded and maze-like joints are cut
// in the shader, in metres. All of them add the light that comes in through the outer glass,
// which the shared canyon light (a slot of sky overhead) does not know about.
import * as THREE from 'three';
import { patch, shaderMaterial, U } from '../core/shared.js';
import { tex } from '../core/assets.js';

const T = n => tex('textures/' + n + '.webp', { srgb: /albedo/.test(n) });
export const TX = { tWood: { value: T('timber_deck_albedo') }, tConc: { value: T('concrete_light_albedo') }, tConcN: { value: T('concrete_light_normal') }, tGrass: { value: T('grass_albedo') }, tGrassN: { value: T('grass_normal') }, tGravel: { value: T('gravel_light_albedo') }, tTrav: { value: T('travertine_banded_albedo') }, tMetal: { value: T('metal_brushed_rough') } };

/** Light entering through the outer wall of the storey the point is in. Radiances, not irradiances. */
export const OPEN = /* glsl */`
vec3 pkWindow(vec3 p, vec3 n, float open){
  float sg=p.z<0.?-1.:1., D=max(97.6-abs(p.z),.4), fl=floor((p.y+7.)/100.)*100., top=fl+84.-p.y, bot=p.y-fl+1.;
  if(p.y>491.||p.y<-20.||top<0.) return vec3(0.);
  float a1=top/length(vec2(top,D)), c1=D/length(vec2(top,D)), a0=max(bot,0.)/length(vec2(bot,D)), c0=D/length(vec2(bot,D));
  vec3 Ls=lineSky(normalize(vec3(n.x*.8,.20,sg))), Ld=lineSky(normalize(vec3(n.x*.6,-.30,sg)));
  float a=p.x+uOriginX-4760.;
  float hid=step(4.,p.z)*smoothstep(62.,76.,a)*smoothstep(56.,48.,p.z)*smoothstep(150.,120.,a);  // the great mass stands between here and the glass
  float s=max(n.z*sg,0.)*(1.-.8*hid)+.5*abs(n.x);
  vec3 e=Ls*(s*a1+max(n.y,0.)*(1.-c1)+max(-n.y,0.)*.08)*.5+Ld*(s*a0+max(-n.y,0.)*(1.-c0))*.5;
  // sun thrown back by the pale walls at either end of the park, by lawn and plaza
  vec3 su=uSunColor*(.6/3.14159);
  e+=su*(max(uSunDir.x,0.)*max(-n.x,0.)+max(-uSunDir.x,0.)*max(n.x,0.))*.24*smoothstep(20.,60.,abs(p.z)+20.);
  e+=su*max(uSunDir.y,0.)*vec3(.8,.9,.6)*(.10*max(-n.y,0.)+.035);
  return e*mix(.22,1.,open)*2.7; }   // 2.7: light passed on between pale surfaces
vec3 pkSpec(vec3 p, vec3 r, float rough, float open){
  float sg=p.z<0.?-1.:1., rz=r.z*sg; if(p.y>491.) return vec3(0.);
  float t=(97.5-abs(p.z))/max(rz,.02), hy=p.y+r.y*t, fl=floor((p.y+7.)/100.)*100., s=2.+rough*t*.8;
  float m=smoothstep(-.02,.06+rough*.3,rz)*smoothstep(fl-s,fl+s,hy)*smoothstep(fl+84.+s,fl+84.-s,hy);
  return lineSky(normalize(r+vec3(0.,.02,0.)))*m*mix(.15,1.,open)*.85; }
`;
/** Snippet: add the outer light to a plain diffuse surface. */
export const WINDOW_LIGHT = /* glsl */`{ vec3 nw=inverseTransformDirection(normal,viewMatrix); totalEmissiveRadiance+=diffuseColor.rgb*(1.-metalnessFactor)*pkWindow(vWP,nw,1.)*lnInside(vWP); }`;

const S = o => new THREE.MeshStandardMaterial(o);

// Boxes the wet plaza reflects (render x is absolute - uOriginX): min.xyz, max.xyz, tone
const MAXB = 7;
export const REFLECT = { uBA: { value: Array.from({ length: MAXB }, () => new THREE.Vector4(0, 0, 0, 0)) }, uBB: { value: Array.from({ length: MAXB }, () => new THREE.Vector4(0, 0, 0, 0)) } };

export const pix = patch(S({ color: 0xffffff, roughness: .5 }), 'park-pix', {
  uniforms: { ...TX, ...REFLECT },
  vPars: 'attribute vec4 aF; attribute vec4 aI; varying vec4 vF; flat varying vec4 vI; varying vec3 vNw;',
  vertex: 'vF=aF; vI=aI; vNw=normal;',
  fPars: OPEN + /* glsl */`
  varying vec4 vF; flat varying vec4 vI; varying vec3 vNw;
  uniform sampler2D tWood,tConc,tMetal; uniform vec4 uBA[${MAXB}],uBB[${MAXB}];
  float pkR,pkM; vec3 pkE; vec2 pkG;
  // random orthogonal network of tracks: xy = distance gradient, z = distance to the nearest track
  vec3 pkMaze(vec2 p,float c,float s,float dens){
    vec2 q=p/c,i=floor(q),f=fract(q)-.5; vec3 b=vec3(0.,0.,9.);
    if(lnHash(i+vec2(.5,0.)+s)<dens){ float d=f.x>0.?abs(f.y):length(f); if(d<b.z)b=vec3(0.,sign(f.y),d); }
    if(lnHash(i-vec2(.5,0.)+s)<dens){ float d=f.x<0.?abs(f.y):length(f); if(d<b.z)b=vec3(0.,sign(f.y),d); }
    if(lnHash(i+vec2(0.,.5)+s+7.)<dens){ float d=f.y>0.?abs(f.x):length(f); if(d<b.z)b=vec3(sign(f.x),0.,d); }
    if(lnHash(i-vec2(0.,.5)+s+7.)<dens){ float d=f.y<0.?abs(f.x):length(f); if(d<b.z)b=vec3(sign(f.x),0.,d); }
    b.z*=c; return b; }
  float pkLine(float d,float w,float a){ return 1.-smoothstep(w-a*.5,w+a,d); }
  vec3 pkWood(vec2 p){ vec3 c=texture2D(tWood,p/3.4).rgb/vec3(.096,.0626,.0378); return c*vec3(.50,.30,.155); }
  `,
  color: /* glsl */`
  { float id=vI.x+.25, sd=vI.y; vec2 uv=vF.xy, sz=vF.zw; vec3 P=vec3(vWP.x+uOriginX,vWP.yz), an=abs(vNw);
    vec2 fw=fwidth(uv)+1e-4; float a=max(fw.x,fw.y); vec3 c=vec3(.5); pkR=.5; pkM=0.; pkE=vec3(0.); pkG=vec2(0.);
    float h0=lnHash(vec2(sd,3.1)), h1=lnHash(vec2(sd,9.7));
    vec2 e2=min(uv,sz-uv); float ed=min(e2.x,e2.y);
    vec2 W=an.y>.5?P.xz:an.x>.5?P.zy:P.xy;                 // world plane coordinates, for grime
    float n1=lnFbm(W*vec2(.55,.18)+sd), n2=lnNoise(W*vec2(9.,.7)+sd*3.);
    bool metal=id<3.||(id>14.&&id<15.);
    if(metal){
      bool rust=id>2.&&id<3.;
      c=id<1.?mix(vec3(.70,.73,.755),vec3(.88,.88,.87),h0):id<2.?mix(vec3(.075,.085,.097),vec3(.20,.22,.24),h0*h0):mix(vec3(.22,.29,.34),vec3(.40,.48,.53),h0);
      pkM=id<1.?.45:.6; pkR=(id<1.?.42:.34)+.18*(n2-.5)+.22*(n1-.5);
      c*=.80+.42*n1; c*=.93+.14*n2;
      if(rust){ float st=lnFbm(vec2(W.x*1.7,W.y*.16)+sd*2.), bl=lnFbm(W*.5+sd), k=smoothstep(.36,.62,st*.55+bl*.55);
        c=mix(vec3(.50,.53,.55),mix(vec3(.30,.155,.085),vec3(.46,.29,.19),lnNoise(W*vec2(5.,1.1))),k); pkM=mix(.55,.25,k); pkR=mix(.3,.72,k);
        vec2 rv=abs(fract(uv/.9)-.5)*.9; float rr=length(vec2(rv.x,rv.y)); if(ed<.42&&ed>.14) c*=1.-.6*(1.-smoothstep(.05,.05+a,rr)); }
      else {
        // plates of slightly different tone, then two scales of incised joints
        vec2 q=uv+sd*3.7; float big=1.9+1.1*h1; vec2 pl=floor((q+lnHash(vec2(sd,1.))*big)/vec2(big,big*1.6)); float tone=lnHash(pl+sd);
        c*=.86+.26*tone;
        float dens=id<1.?.50:.44; vec3 m=pkMaze(q,1.3,sd,dens), m2=pkMaze(q+3.,.42,sd+31.,.40);
        float patch2=step(.52,lnHash(floor(q/2.1)+sd*1.7))*step(an.y,.5);
        float vis=clamp(1.2-a*5.,0.,1.), w=.034, L=pkLine(m.z,w,a), L2=pkLine(m2.z,.02,a)*patch2*clamp(1.3-a*14.,0.,1.);
        float dbl=step(.6,lnHash(floor(q/4.2)+sd))*pkLine(abs(m.z-.17),.022,a)*step(m.z,.3); L=max(L,dbl*.8);
        pkG+=m.xy*smoothstep(w+.05,w,m.z)*smoothstep(w-.05,w,m.z)*vis*.9;
        float J=max(L,L2*.7); c*=1.-J*mix(.55,.86,vis); pkR=mix(pkR,.8,J*.7);
        if(vI.w>8.5) pkE=c*vec3(.50,.80,1.)*.75*(.35+.65*smoothstep(0.,1.,.5+.5*sin(P.y*.21+1.))); float gr=smoothstep(.0,1.6,sz.y-uv.y); c*=.88+.12*gr; } }
    else if(id<4.){ vec3 t=texture2D(tConc,W/3.1+h0).rgb; c=mix(vec3(.60,.57,.52),vec3(.72,.70,.66),h1)*t*1.35*(.8+.4*n1); pkR=.85; pkG+=(vec2(lnNoise(W*7.),lnNoise(W*7.+40.))-.5)*.10; }
    else if(id<5.||id>16.){ // room linings; lit when inside a room (open == 0)
      c=id>16.?mix(vec3(.62,.55,.46),vec3(.34,.30,.26),step(.5,vNw.y)):pkWood(vec2(uv.y,uv.x)*.9+h0*5.)*(.8+.35*lnHash(vec2(floor(uv.x/.6),sd)));
      if(vI.w>0.){ float k=lnFbm(W*vec2(.9,.6)+sd); c=mix(vec3(.36,.17,.08),vec3(.72,.47,.26),smoothstep(.35,.65,k)); pkM=.35; pkR=.4; }
      if(vI.z<1.){ float fall=an.y>.5?.8:.42+.9*exp(-(sz.y-uv.y)/3.6)+.25*exp(-uv.y/2.); pkE=c*vec3(1.,.82,.60)*fall*2.6; } pkR=min(pkR,.6); }
    else if(id<6.){ c=vec3(1.); pkE=vec3(1.,.80,.54)*4.6; }
    else if(id<7.){ // book stacks behind a lit frame
      float row=.46,y=fract(uv.y/row)*row,ri=floor(uv.y/row),bay=fract(uv.x/1.15)*1.15; float bw=.055,bi=floor(uv.x/bw),hh=lnHash(vec2(bi,ri+sd)),hh2=lnHash(vec2(bi*1.7,ri*3.+sd));
      float top=.24+.13*hh, bk=step(.035,y)*step(y,top)*step(.06,hh2); vec3 bc=mix(vec3(.80,.70,.54),mix(vec3(.42,.20,.11),vec3(.26,.28,.27),hh2),step(.55,hh)); 
      vec3 far=vec3(.62,.44,.27); float d=smoothstep(.10,.03,a/2.); vec3 lit=mix(vec3(.13,.07,.035),bc,bk); float sh=1.-step(.035,y); lit=mix(lit,vec3(.20,.12,.07),max(sh,step(bay,.05)));
      float glow=smoothstep(row,row*.72,y+.12)*.6+.5; c=mix(far*.62,lit,d); float bands=mix(1.,.55+.9*smoothstep(.0,.2,y)*step(y,.4),smoothstep(.4,.05,a)); pkE=c*vec3(1.,.77,.47)*(2.0*glow)*bands; pkR=.8; }
    else if(id<8.){ vec3 t=texture2D(tConc,W/4.+h0).rgb; c=vec3(.50,.485,.46)*t*1.3*(.78+.44*n1); vec2 g2=abs(fract(uv/vec2(3.5,2.8))-.5)*vec2(3.5,2.8); c*=1.-.35*max(pkLine(1.75-g2.x,.018,a),pkLine(1.4-g2.y,.018,a)); pkR=.8; }
    else if(id<9.){ // polished dark stone, a film of water on it
      vec2 g2=P.xz/vec2(3.,1.5); g2.x+=.5*mod(floor(g2.y),2.); vec2 f=abs(fract(g2)-.5)*vec2(3.,1.5); float j=max(pkLine(1.5-f.x,.012,a),pkLine(.75-f.y,.012,a));
      float wt=smoothstep(.34,.56,lnFbm(P.xz*.16+3.)); c=vec3(.050,.058,.066)*(.7+.6*lnHash(floor(g2)))*(1.-.35*j); pkR=mix(.10,.03,wt)+.1*j; pkM=0.; }
    else if(id<10.){ vec2 g2=P.xz/vec2(1.4,.7); g2.x+=.5*mod(floor(g2.y),2.); vec2 f=abs(fract(g2)-.5)*vec2(1.4,.7); float j=max(pkLine(.7-f.x,.008,a),pkLine(.35-f.y,.008,a));
      c=mix(vec3(.50,.47,.42),vec3(.62,.59,.53),lnHash(floor(g2)))*texture2D(tConc,P.xz/2.8).rgb*1.3*(1.-.4*j)*(.86+.28*n1); pkR=.62; }
    else if(id<11.){ // underside of a deck: dark coffers with fine slats and light lines
      vec2 g2=P.xz/vec2(7.,3.5),f=fract(g2); float sl=abs(fract(P.z/.35)-.5)*.35; c=mix(vec3(.16,.11,.075),vec3(.055,.05,.05),smoothstep(.10,.10+a,sl)*smoothstep(.4,.1,a))*(.7+.6*lnHash(floor(g2)));
      float rb=max(pkLine(min(f.x,1.-f.x)*7.,.25,a),pkLine(min(f.y,1.-f.y)*3.5,.18,a)); c=mix(c,vec3(.10,.11,.12),rb); pkR=.55; pkM=.3;
      float ln=pkLine(abs(f.y-.5)*3.5,.05,a)*step(.2,f.x)*step(f.x,.8)*step(.35,lnHash(floor(g2)+5.)); pkE=vec3(1.,.78,.5)*ln*(.8+3.*lnArt(vWP)); }
    else if(id<12.){ // dark bronze glazing with floors behind
      vec2 fl=vec2(1.75,3.5),q=uv/fl,i=floor(q),f=fract(q); float hh=lnHash(i+sd*2.3),hr=lnHash(vec2(floor(i.x/3.),i.y)+sd); float mu=max(pkLine(min(f.x,1.-f.x)*fl.x,.04,a),pkLine(min(f.y,1.-f.y)*fl.y,.13,a));
      c=mix(vec3(.028,.034,.038),vec3(.11,.10,.09),mu); pkR=mix(.06,.4,mu); pkM=mix(0.,.6,mu); float on=step(hr,.30+.45*max(uNight,lnArt(vWP)*.6));
      pkE=(1.-mu)*on*mix(vec3(1.,.70,.38),vec3(1.,.86,.66),hh)*(.35+.65*f.y)*(.32+.75*hh)*(.55+.9*max(uNight,lnArt(vWP))); }
    else if(id<13.){ vec3 m=pkMaze(uv+sd,.8,sd,.55); float L=pkLine(m.z,.05,a); c=vec3(.75,.48,.14); pkM=.6; pkR=.35; vec2 f=floor((uv+sd)/1.6); pkE=mix(vec3(1.,.62,.14)*(.55+.9*lnHash(f)),vec3(.25,.12,.02),L)*1.25; }
    else if(id<14.){ // furniture and small parts, coloured by seed
      float k=vI.y; c=k<.5?vec3(.05):k<1.5?pkWood(uv*2.):k<2.5?vec3(.10,.085,.07):k<3.5?vec3(.75,.74,.70):k<4.5?vec3(.62,.20,.06):k<5.5?vec3(.13,.20,.24):vec3(.5,.42,.32); pkR=.6; if(vI.z<1.) pkE=c*.55*vec3(1.,.82,.6); }
    else { vec3 t=texture2D(tConc,W/5.).rgb; c=vec3(.20,.205,.21)*t*(.7+.6*n1); pkR=.7; }
    // rounded arrises: the normal leans out over the last few centimetres, and dirt sits in the gap
    if(id<4.||metal){ float r=.075; vec2 ck=vec2(uv.x<sz.x*.5?-1.:1.,uv.y<sz.y*.5?-1.:1.); vec2 k=clamp(1.-e2/r,0.,1.); float vis=clamp(1.3-a*7.,0.,1.); pkG+=ck*k*vis; }
    diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=clamp(pkR,.03,1.); metalnessFactor=pkM;',
  normal: /* glsl */`{ vec3 n=normalize(vNw), an=abs(n); vec3 t=an.x>.5?vec3(0.,0.,1.):vec3(1.,0.,0.), b=an.y>.5?vec3(0.,0.,1.):vec3(0.,1.,0.);
    vec3 nw=normalize(n+t*pkG.x+b*pkG.y); normal=normalize((viewMatrix*vec4(nw,0.)).xyz); }`,
  emissive: /* glsl */`{ float open=vI.z/255.; vec3 nw=inverseTransformDirection(normal,viewMatrix), V=normalize(vWP-cameraPosition), R=reflect(V,nw); float ins=lnInside(vWP);
    totalEmissiveRadiance=pkE;
    totalEmissiveRadiance+=diffuseColor.rgb*(1.-.75*metalnessFactor)*pkWindow(vWP,nw,open)*(vI.x<.5?1.8:1.)*ins;
    float cs=clamp(1.-max(dot(-V,nw),0.),0.,1.), fr=pow(cs,5.); vec3 F=mix(vec3(.04),diffuseColor.rgb,metalnessFactor); F+=(1.-F)*fr*(1.-roughnessFactor)*(1.-roughnessFactor);
    vec3 sp=pkSpec(vWP,R,roughnessFactor,open);
    if(vI.x>7.5&&vI.x<8.5){ // the wet plaza mirrors the masses around it
      R=normalize(R+vec3(lnNoise(vWP.xz*.9+uTime*.12)-.5,0.,lnNoise(vWP.zx*.9-uTime*.1)-.5)*.018*(1.+roughnessFactor*8.)); R.y=abs(R.y); float best=1e9; vec3 hit=vec3(0.); float tn=0.; vec3 ra=vec3(vWP.x+uOriginX,vWP.yz);
      for(int i=0;i<${MAXB};i++){ if(uBB[i].w<=0.) continue; vec3 a=(uBA[i].xyz-ra)/R,b=(uBB[i].xyz-ra)/R,lo=min(a,b),hi=max(a,b); float t0=max(lo.x,max(lo.y,lo.z)),t1=min(hi.x,min(hi.y,hi.z)); if(t1>max(t0,0.)&&t0<best&&t0>-.5){ best=t0; tn=uBB[i].w; hit=ra+R*t0; } }
      if(best<1e8){ float bl=clamp(best*roughnessFactor*.25,0.,1.); vec2 q=vec2(hit.x+hit.z,hit.y); float col=lnHash(floor(vec2(q.x/2.6,q.y/7.+lnHash(vec2(floor(q.x/2.6),1.)))));
        vec3 w=tn<1.5?mix(vec3(.10),vec3(.62,.66,.70),mix(col*col,.35,bl)):tn<2.5?mix(vec3(.05),vec3(.28,.32,.36),mix(col*col,.35,bl)):vec3(0.);
        vec3 nb=vec3(-sign(R.x)*.8,0.,.6); sp=w*(pkWindow(vec3(hit.x-uOriginX,hit.yz),nb,1.)*2.4+uSkyAmb*.6); if(tn>2.5) sp=vec3(1.,.70,.34)*(tn-2.)*(.6+.8*col); }
      F=vec3(.05)+.95*fr; F=max(F,vec3(.05))*(1.-roughnessFactor); }
    totalEmissiveRadiance+=F*sp*ins; }`,
});

// Rolling ground. aEx: x path (1 inside), y planting bed, z stone edge, w unused
export const ground = patch(S({ color: 0xffffff, roughness: .95 }), 'park-ground', {
  uniforms: TX, vPars: 'attribute vec4 aEx; varying vec4 vEx;', vertex: 'vEx=aEx;', fPars: OPEN + 'varying vec4 vEx; uniform sampler2D tGrass,tGravel,tGrassN,tConc; float pkB;',
  color: /* glsl */`{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); float n=lnFbm(p*.55), n2=lnNoise(p*.12+4.), n3=lnNoise(p*5.);
    vec3 g=texture2D(tGrass,p/2.5).rgb, g2=texture2D(tGrass,p.yx/7.).rgb; g=g*(.35+g2*1.5); g=mix(g*vec3(.86,.78,.58),g*vec3(1.22,.92,.66),smoothstep(.25,.8,n2*.6+n*.5)); g*=1.25+.7*n3;
    float br=smoothstep(.60,.78,lnFbm(p*.31+20.)); g=mix(g,vec3(.17,.125,.07)*(.6+.8*texture2D(tGravel,p/1.4).g),br*.55);
    vec3 so=vec3(.085,.062,.040)*(.6+1.*texture2D(tGravel,p/1.4).g); g=mix(g,mix(so,g,.35),smoothstep(.35,.8,vEx.y+(n-.5)*.7));
    float pa=smoothstep(.42,.58,vEx.x+(n3-.5)*.18+(n-.5)*.25); vec3 pc=vec3(.50,.455,.385)*(.55+.75*texture2D(tGravel,p/2.2).rgb)*(.82+.36*n); pc*=1.-.25*smoothstep(.6,.42,vEx.x);
    vec3 c=mix(g,pc,pa); c=mix(c,vec3(.50,.48,.44)*texture2D(tConc,p/3.).rgb*1.3,smoothstep(.45,.55,vEx.z)); diffuseColor.rgb=c; pkB=pa; }`,
  rough: 'roughnessFactor=mix(.95,.8,pkB);',
  normal: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); vec2 g=(texture2D(tGrassN,p/2.5).xy*2.-1.)*(1.-.6*pkB)*.9; normal=normalize(normal+(viewMatrix*vec4(g.x,0.,-g.y,0.)).xyz); }',
  emissive: WINDOW_LIGHT,
});

export const rock = patch(S({ color: 0xffffff, roughness: .92 }), 'park-rock', {
  uniforms: TX, vPars: 'varying vec3 vNr;', vertex: '{ vec3 q=objectNormal; \n#ifdef USE_INSTANCING\n q=mat3(instanceMatrix)*q;\n#endif\n vNr=normalize(q); }',
  fPars: OPEN + 'varying vec3 vNr; uniform sampler2D tTrav,tGravel,tGrass;',
  color: /* glsl */`{ vec3 P=vec3(vWP.x+uOriginX,vWP.yz), n=normalize(vNr), w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z;
    float s=lnFbm(vec2(P.y*1.5+lnNoise(P.xz*.6)*2.,(P.x+P.z)*.22)), m=lnFbm(P.xz*1.3+P.y), cr=smoothstep(.035,.0,abs(lnFbm(P.xz*.55+P.yy*vec2(.9,.4))-.5));
    vec3 t=texture2D(tTrav,P.zy/5.5).rgb*w.x+texture2D(tTrav,P.xz/5.5).rgb*w.y+texture2D(tTrav,P.xy/5.5).rgb*w.z, t2=texture2D(tGravel,P.zy/1.7).rgb*w.x+texture2D(tGravel,P.xz/1.7).rgb*w.y+texture2D(tGravel,P.xy/1.7).rgb*w.z;
    float l=dot(t,vec3(.333))*1.5, l2=dot(t2,vec3(.333))*2.2; vec3 c=mix(vec3(.30,.255,.205),vec3(.66,.60,.52),smoothstep(0.,1.,s*.7+m*.3))*clamp(l,.35,1.5)*mix(.75,1.25,clamp(l2,0.,1.));
    c=mix(c,c*vec3(1.1,.72,.46),smoothstep(.45,.9,m)*.4); c*=(1.-.3*cr)*(.72+.5*lnNoise(P.xy*vec2(.9,.22)+P.zz*.4));
    c=mix(c,texture2D(tGrass,P.xz/2.).rgb*vec3(.8,.95,.45),smoothstep(.55,.85,n.y+(m-.5)*.9)*smoothstep(.42,.6,lnFbm(P.xz*.7+9.))*.6); diffuseColor.rgb=c; }`,
  normal: '{ vec3 P=vec3(vWP.x+uOriginX,vWP.yz); vec3 g=vec3(lnNoise(P.zy*6.)+.5*lnNoise(P.zy*17.),lnNoise(P.xz*vec2(5.,5.)+3.)+.5*lnNoise(P.xz*15.),lnNoise(P.xy*6.+9.)+.5*lnNoise(P.xy*17.))-.75; normal=normalize(normal+(viewMatrix*vec4(g*.7,0.)).xyz); }',
  emissive: WINDOW_LIGHT,
});

export const water = patch(S({ color: 0x0b3b45, roughness: .05 }), 'park-water', {
  uniforms: { tW: { value: tex('water/water_normal.webp') } }, fPars: OPEN + 'uniform sampler2D tW;',
  color: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); diffuseColor.rgb=mix(vec3(.02,.16,.19),vec3(.05,.34,.36),lnFbm(p*.3+uTime*.03)); }',
  normal: '{ vec2 p=vec2(vWP.x+uOriginX,vWP.z); vec2 g=texture2D(tW,p/7.+uTime*vec2(.010,.006)).xy+texture2D(tW,p/2.5-uTime*vec2(.012,.017)).xy-1.; normal=normalize((viewMatrix*vec4(g.x*.10,1.,g.y*.10,0.)).xyz); }',
  emissive: '{ vec3 V=normalize(vWP-cameraPosition), n=inverseTransformDirection(normal,viewMatrix), R=reflect(V,n); R.y=abs(R.y); float f=.03+.97*pow(1.-max(dot(-V,n),0.),5.); totalEmissiveRadiance+=diffuseColor.rgb*pkWindow(vWP,n,1.)*lnInside(vWP)+f*pkSpec(vWP,R,.05,1.)*lnInside(vWP); }',
});

/**
 * Air beyond the opening. A pane just inside the glass: along each ray that falls to the ground
 * it lays the desert haze the interior haze model leaves out, with the glow round a low sun.
 */
export const air = shaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uFake: { value: 0 }, uClear: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */`varying vec3 vP; uniform float uFake,uClear;
  void main(){ vec3 TR=mix(vec3(.50,.53,.52),vec3(.96),uClear); vec3 D=vP-cameraPosition; float dist=length(D); vec3 V=D/dist; float sg=vP.z<0.?-1.:1.; if((vP.z-cameraPosition.z)*sg<0.) discard;
    float day=1.-uNight, mu=max(dot(V,uSunDir),0.), low=smoothstep(.55,.12,uSunDir.y)*step(0.,uSunDir.y+.05);
    float L=V.y<-.0005?min((cameraPosition.y+.5)/-V.y,60000.):60000.;
    vec3 hz=lineSky(normalize(vec3(V.x,.035,V.z)));
    float od=V.y<0.?L*mix(1./26000.,1./34000.,low):0., a=1.-exp(-od);      // dust near the ground
    vec3 warm=uSunColor*vec3(1.,.80,.52);
    vec3 c=hz*mix(vec3(1.),vec3(.92,.74,.52),low);
    // a dusty morning sky: teal overhead, a cream band at the horizon, no hard solar disc
    vec3 s0=lineSky(V), up=vec3(.10,.27,.285)*min(dot(s0,vec3(.25,.5,.25)),1.2);
    float hb=exp(-max(V.y,0.)*mix(17.,8.,mu*mu*mu));
    float st=lnFbm(vec2(atan(V.z,V.x)*2.3+V.y*3.,V.y*17.-atan(V.z,V.x)*1.1)); // thin streaks of high dust
    vec3 sk=mix(up,min(c*2.3,vec3(2.7,2.45,1.95))*(.7+.6*st),hb); sk*=(.85+.45*st)*mix(.8,1.,low*mu);
    vec3 su=normalize(uSunDir), t1=normalize(cross(su,vec3(0.,1.,0.))), t2=cross(t1,su); float an=atan(dot(V,t2),dot(V,t1));
    float ray=smoothstep(.12,.5,lnFbm(vec2(an*7.,uTime*.02))*lnNoise(vec2(an*23.,3.)));
    vec3 glow=warm*low*(pow(mu,7.)*.014+pow(mu,30.)*.10+pow(mu,160.)*.55)*vec3(1.,1.08,1.3)*(.6+.8*ray*smoothstep(.9995,.97,mu))*(V.y<0.?exp(V.y*14.):1.);
    float aa=V.y<0.?a:max(sqrt(low),smoothstep(.9985,.9997,mu)); if(V.y<0.) sk=min(c*vec3(1.5,1.12,.72),vec3(1.7,1.3,.8));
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
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; float fh(float n){ return fract(sin(n)*43758.5453); }').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float u=mod(vFp.x,1400.)/3.5, i=floor(u); if(fh(i)<.34||fract(u)<.03) discard; }'); };
fritDepth.customProgramCacheKey = () => 'ln:park-frit';
export { S, patch, U };
