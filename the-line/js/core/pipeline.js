// HDR render -> ambient occlusion and sun shafts -> bloom -> automatic exposure ->
// film response and grade -> edge smoothing. Extra passes are switched by quality:
// q.ao (occlusion) and q.shafts (haze lit by the sun; defaults to q.ao).
//
// Exposure is measured from the picture on the GPU, so nothing is read back.
// Below ground, `api.exposure` (set by main.js and the railway) is used as given.
import * as THREE from 'three';
import { U, GLSL, clear } from './shared.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export function createPipeline(renderer, scene, camera, q) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const reversed = renderer.capabilities.reversedDepthBuffer === true;
  clear.reversed = reversed;               // the shadow maps need to know
  const mk = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const mat = (fs, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
  const shafts = q.shafts ?? q.ao;

  const main = mk(4, 4, { depthBuffer: true, samples: q.msaa });
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
  const comp = mk(4, 4), ldr = mk(4, 4, { type: THREE.UnsignedByteType });
  const aoA = mk(4, 4, { type: THREE.UnsignedByteType }), aoB = mk(4, 4, { type: THREE.UnsignedByteType });
  const volA = mk(4, 4), volB = mk(4, 4);
  const bl = Array.from({ length: 7 }, () => mk(4, 4)), up = Array.from({ length: 6 }, () => mk(4, 4));
  const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  let ex0 = mk(1, 1, near), ex1 = mk(1, 1, near);

  // how far the eye is in canyon light: gone by the time one stands on the open roof. (Not called uInside:
  // every material is handed the shared uniforms, and one of the same name would overwrite it.)
  const uIn = { value: 1 };
  const depthGLSL = /* glsl */`
    uniform sampler2D tDepth; uniform mat4 uPI; uniform float uRev;
    vec3 vpos(vec2 uv){ float d=texture2D(tDepth,uv).r; vec4 c=vec4(uv*2.-1.,uRev>.5?max(d,1e-7):d*2.-1.,1.); vec4 v=uPI*c; return v.xyz/v.w; }`;
  const uPI = { value: new THREE.Matrix4() }, tDepth = { value: main.depthTexture }, uRev = { value: reversed ? 1 : 0 }, uCW = { value: new THREE.Matrix4() };
  const D = { tDepth, uPI, uRev }, v2 = () => ({ value: new THREE.Vector2() });

  // Occlusion: horizon search along two or three screen directions, half resolution
  const aoM = mat(/* glsl */`varying vec2 vUv; ${depthGLSL} uniform vec2 uPx; uniform float uProj,uAsp;
    float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
    void main(){ vec2 uv=(floor(vUv/uPx-.25)+.5)*uPx; vec3 P=vpos(uv); float zz=-P.z; if(zz>700.){ gl_FragColor=vec4(1.); return; }
      vec3 l=vpos(uv-vec2(uPx.x,0.)),r=vpos(uv+vec2(uPx.x,0.)),b=vpos(uv-vec2(0.,uPx.y)),t=vpos(uv+vec2(0.,uPx.y));
      vec3 dx=abs(l.z-P.z)<abs(r.z-P.z)?P-l:r-P, dy=abs(b.z-P.z)<abs(t.z-P.z)?P-b:t-P; vec3 N=normalize(cross(dx,dy)), V=normalize(-P);
      float R=clamp(zz*.10,.8,10.), rs=min(R*uProj/zz,.22), n=ign(gl_FragCoord.xy), n2=fract(n*7.13+.37), occ=0.;
      P+=N*zz*.0012;
      for(int d=0;d<DIRS;d++){ float a=(float(d)+n)*3.1415927/float(DIRS); vec2 o=vec2(cos(a)/uAsp,sin(a))*rs;
        for(int s=0;s<2;s++){ float h=0.; vec2 dir=s==0?o:-o;
          for(int i=0;i<TAPS;i++){ float f=(float(i)+n2+.15)/float(TAPS); f*=f; vec2 u2=uv+dir*max(f,uPx.y*1.5/rs); float on=step(0.,u2.x)*step(0.,u2.y)*step(u2.x,1.)*step(u2.y,1.);
            vec3 v=vpos(u2)-P; float L=length(v); float c=dot(v,N)/max(L,1e-3); h=max(h,on*c*(1.-smoothstep(R*.35,R*1.3,L))); }
          occ+=h*h*.55+h*.45; } }
      float ao=1.-occ/float(2*DIRS)*1.45; gl_FragColor=vec4(vec3(clamp(ao,0.,1.)),1.); }`, { ...D, uPx: v2(), uProj: { value: 1 }, uAsp: { value: 1 } }, q.name === 'high' ? { DIRS: 3, TAPS: 5 } : { DIRS: 2, TAPS: 4 });

  // Near air stays clear, and so do the bright rooms behind the outer glass: the haze is for the far layers.
  // Sun shafts: march the haze, asking the wide shadow maps (then the shape of the canyon) what is lit
  const volM = mat(GLSL + /* glsl */`varying vec2 vUv; ${depthGLSL} uniform mat4 uCW; uniform float uFrame;
    void main(){ vec3 P=vpos(vUv); float D=length(P); vec3 rd=normalize(mat3(uCW)*(P/D)), ro=cameraPosition; D=min(D,1500.);
      if(rd.y>0.) D=min(D,max(500.-ro.y,0.)/rd.y); float j=lnIGN(gl_FragCoord.xy+uFrame), mu=dot(rd,uSunDir), t0=0.; vec3 s=vec3(0.);
      float g=.55, ph=.045+.62*(1.-g*g)/(12.566*pow(1.+g*g-2.*g*mu,1.5));
      for(int i=0;i<STEPS;i++){ float f=(float(i)+1.)/float(STEPS); float t1=D*f*f, dt=t1-t0, t=t0+dt*j; vec3 p=ro+rd*t; t0=t1; float I=lnInside(p); if(I<.01) continue;
        float b=(1./1500.+1./700.*exp(-max(p.y,0.)/26.)+uDust*uDust/260.)*(.75+.5*lnNoise(vec2(p.x*.021+uTime*.03,p.y*.03+p.z*.02)));
        float v=lnSunTap(p); if(v>0.) s+=v*lnGlassSun(p)*b*dt*exp(-t*(1./1300.+uDust*uDust/300.))*I*mix(.4,1.,smoothstep(40.,500.,t))*mix(1.,.4,smoothstep(40.,65.,abs(p.z))); }
      vec3 sc=mix(uSunColor,vec3(dot(uSunColor,vec3(.3,.6,.1))),.40*smoothstep(.40,.12,uSunDir.y)); // looking straight into a low sun the raw phase function would white out the frame; the eye and a print hold it back
      gl_FragColor=vec4(s*sc*ph*mix(4.6,.34,smoothstep(.2,.9,mu)*smoothstep(.70,.30,uSunDir.y)),1.); }`, { ...U, ...D, uCW, uFrame: { value: 0 } }, { STEPS: q.name === 'high' ? 24 : 14 });

  const blur = mat(/* glsl */`varying vec2 vUv; ${depthGLSL} uniform sampler2D t; uniform vec2 uD;
    void main(){ float z=vpos(vUv).z,w=0.; vec3 s=vec3(0.); for(int i=-RAD;i<=RAD;i++){ vec2 u=vUv+uD*float(i); float k=exp(-float(i*i)/float(RAD*RAD)*1.6)*exp(-abs(vpos(u).z-z)/(.02*-z+.05)); s+=texture2D(t,u).rgb*k; w+=k; } gl_FragColor=vec4(s/max(w,1e-4),1.); }`, { ...D, t: { value: null }, uD: v2() }, { RAD: 3 });

  // Put the two half-resolution results back, weighting samples by depth so edges stay clean
  const compM = mat(/* glsl */`varying vec2 vUv; ${depthGLSL} uniform sampler2D t,tAO,tVol,tExp; uniform vec2 uA,uV; uniform float uAO,uVolOn;
    vec3 fetch(sampler2D s, vec2 px, float z){ vec2 g=vUv/px-.5, f=fract(g), b=(floor(g)+.5)*px; vec3 c=vec3(0.); float w=0.;
      for(int i=0;i<4;i++){ vec2 o=vec2(float(i%2),float(i/2)), u=b+o*px; vec2 q=mix(1.-f,f,o); float k=q.x*q.y*exp(-abs(vpos(u).z-z)/(.03*-z+.04))+1e-5; c+=texture2D(s,u).rgb*k; w+=k; } return c/w; }
    void main(){ vec3 c=texture2D(t,vUv).rgb; float z=vpos(vUv).z;
      if(uAO>.5&&-z<700.){ float a=fetch(tAO,uA,z).r; a=mix(1.,a,exp(z/330.)); float e=dot(c,vec3(.3,.6,.1))*texture2D(tExp,vec2(.5)).r;
        a=mix(a,1.,.45*smoothstep(.15,.9,e)); c*=mix(vec3(a),vec3(1.),(1.-a)*a*vec3(.45,.28,.18)); }   // light bounces warm in corners; sunlit and glowing things stay clean
      if(uVolOn>.5) c+=fetch(tVol,uV,z);
      if(isnan(c.r)||isnan(c.g)||isnan(c.b)||isinf(c.r)||isinf(c.g)||isinf(c.b)) c=vec3(0.);   // one bad pixel must not reach the bloom
      gl_FragColor=vec4(min(max(c,0.),vec3(900.)),1.); }`, { ...D, t: { value: main.texture }, tAO: { value: aoA.texture }, tVol: { value: volA.texture }, tExp: { value: null }, uA: v2(), uV: v2(), uAO: { value: q.ao ? 1 : 0 }, uVolOn: { value: 0 } });

  const down = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst;
    vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*uPx).rgb,vec3(300.)); return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.04):c; }
    void main(){ gl_FragColor=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(0))*4.+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2))))*.0625,1.); }`, { t: { value: null }, uPx: v2(), uFirst: { value: 0 } });
  const upM = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t,tB; uniform vec2 uPx;
    void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture2D(t,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.); gl_FragColor=vec4(mix(texture2D(tB,vUv).rgb,c/16.,.62),1.); }`, { t: { value: null }, tB: { value: null }, uPx: v2() });

  // The eye: log-average brightness, centre weighted, followed over a second or so.
  // It adapts most of the way, not all: a dim place still looks dimmer than a bright one.
  const expM = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t,tPrev; uniform float uK,uGiven,uAuto,uNight,uEyeIn;
    void main(){ float s=0.,w=0.; for(int y=0;y<9;y++)for(int x=0;x<16;x++){ vec2 u=(vec2(float(x),float(y))+.5)/vec2(16.,9.), d=(u-vec2(.5,.45))*vec2(1.3,1.5); float k=exp(-dot(d,d)*2.2);
        float l=dot(texture2D(t,u).rgb,vec3(.2126,.7152,.0722)); s+=log(clamp(l,.0015,6.))*k; w+=k; }
      float L=exp(s/w), e=clamp(mix(.39*pow(L,-.70),KEY*pow(L,-.50),max(uEyeIn,uNight)),.09,14.)*(1.+.02*uNight+.8*uNight*(1.-uNight)*uEyeIn); e=exp(mix(log(max(uGiven,1e-3)),log(e),uAuto));
      float p=texture2D(tPrev,vec2(.5)).r; if(isnan(e)||isinf(e)) e=uGiven; bool ok=!(isnan(p)||isinf(p))&&p>0.; gl_FragColor=vec4(vec3(ok?exp(mix(log(p),log(e),e<p?min(1.,uK*1.7):uK)):e),1.); }`, { t: { value: null }, tPrev: { value: null }, uK: { value: 1 }, uGiven: { value: .4 }, uAuto: { value: 1 }, uNight: U.uNight, uEyeIn: uIn }, { KEY: '.73' });

  const final = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t,tBloom,tExp; uniform float uNight,uEyeIn;
    vec3 agx(vec3 c){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      c=A*max(c,vec3(1e-10)); c=clamp((log2(c)+12.47393)/(4.026069+12.47393),0.,1.);
      vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
      float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.23)); c=l+(c-l)*1.17; c=min(c*1.10,1.); c=mix(c,c*c*(3.-2.*c),.30);
      const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      return clamp(I*c,0.,1.); }
    void main(){ vec3 c=texture2D(t,vUv).rgb, b=texture2D(tBloom,vUv).rgb; c=mix(c,b,mix(.085,.12,uNight))*texture2D(tExp,vec2(.5)).r;
      c*=mix(vec3(1.),vec3(.95,1.,1.12),4.*uNight*(1.-uNight)*uEyeIn);   // around sunset the eye half accepts the lamps as white
      vec2 p=vUv-.5; c*=1.-dot(p,p)*.30; c=agx(c);
      // print contrast: a firm toe, and a long shoulder: bright haze, sky and sunlit stone keep their layers, lamps and the sun reach paper white
      c=max(c-.028,0.)*1.18; c=mix(c,c*c*(1.9-.9*c),.42); c=mix(c,.64+.36*tanh((c-.64)/.36),step(.64,c));
      // cool shade, warm sun; the canyon's shade is lit by its own warm walls, so it is cooled less
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(l+(c-l)*mix(.90,.94,uEyeIn)*(1.-.22*uNight),0.);
      float gn=max(c.g-max(c.r,c.b),0.); c+=gn*vec3(.06,-.10,.02);        // print greens: leaves lean to olive, never neon
      float bn=max(c.b-max(c.r,c.g),0.)*(1.-uEyeIn)*(1.-uNight); c+=bn*vec3(.34,.20,-.04);   // and open sky to a paler, milkier blue
      c*=mix(mix(vec3(.965,1.,1.045),vec3(.955,.995,1.055),uEyeIn),vec3(1.018,1.,.978),smoothstep(.08,.72,l));
      gl_FragColor=vec4(clamp(c,0.,1.),1.); }`, { t: { value: comp.texture }, tBloom: { value: up[0].texture }, tExp: { value: null }, uNight: U.uNight, uEyeIn: uIn });

  // Edge smoothing on the finished picture: catches sun-bright edges that multisampling cannot average, and alpha-tested leaves
  const fxaa = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uT;
    float L(vec2 u){ return sqrt(dot(textureLod(t,u,0.).rgb,vec3(.299,.587,.114))); }
    vec3 aa(vec2 u){ vec3 c=textureLod(t,u,0.).rgb; float m=L(u),n=L(u+vec2(0.,uPx.y)),s=L(u-vec2(0.,uPx.y)),e=L(u+vec2(uPx.x,0.)),w=L(u-vec2(uPx.x,0.));
      float hi=max(m,max(max(n,s),max(e,w))),lo=min(m,min(min(n,s),min(e,w))),rg=hi-lo; if(rg<max(.04,hi*.11)) return c;
      float ne=L(u+uPx),nw=L(u+vec2(-uPx.x,uPx.y)),se=L(u+vec2(uPx.x,-uPx.y)),sw=L(u-uPx);
      float eh=abs(nw+sw-2.*w)+2.*abs(n+s-2.*m)+abs(ne+se-2.*e), ev=abs(nw+ne-2.*n)+2.*abs(w+e-2.*m)+abs(sw+se-2.*s); bool hz=eh>=ev;
      float a=hz?s:w,b=hz?n:e; float ga=abs(a-m),gb=abs(b-m); vec2 st=hz?vec2(0.,uPx.y):vec2(uPx.x,0.); float la; if(ga>=gb){ st=-st; la=.5*(a+m); } else la=.5*(b+m); float g=.25*max(ga,gb);
      vec2 q=u+st*.5, dir=hz?vec2(uPx.x,0.):vec2(0.,uPx.y); vec2 p1=q-dir,p2=q+dir; float d1=0.,d2=0.; bool k1=false,k2=false;
      for(int i=0;i<9;i++){ float k=i<3?1.:i<6?1.5:3.; if(!k1){ d1=L(p1)-la; k1=abs(d1)>=g; if(!k1) p1-=dir*k; } if(!k2){ d2=L(p2)-la; k2=abs(d2)>=g; if(!k2) p2+=dir*k; } if(k1&&k2) break; }
      float x1=hz?u.x-p1.x:u.y-p1.y,x2=hz?p2.x-u.x:p2.y-u.y; bool f=x1<x2; float o=(((f?d1:d2)<0.)!=((m-la)<0.))?.5-min(x1,x2)/(x1+x2):0.;
      float av=(2.*(n+s+e+w)+ne+nw+se+sw)/12., sp=clamp(abs(av-m)/rg,0.,1.); sp=(3.-2.*sp)*sp*sp; o=max(o,sp*sp*.55);
      return textureLod(t,u+st*o,0.).rgb; }
    void main(){ vec3 c=aa(vUv); float n=fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453); gl_FragColor=vec4(c+(n-.5)/150.,1.); }`, { t: { value: ldr.texture }, uPx: v2(), uT: { value: 0 } });

  const pass = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(qs, qc); };
  const smooth2 = (a, b, r) => { blur.defines.RAD = r; blur.uniforms.t.value = a.texture; blur.uniforms.uD.value.set(1 / a.width, 0); pass(blur, b); blur.uniforms.t.value = b.texture; blur.uniforms.uD.value.set(0, 1 / a.height); pass(blur, a); };
  let W = 0, H = 0, tick = 0, fresh = true; const lastPos = new THREE.Vector3(1e9, 0, 0), sunWas = new THREE.Vector3();
  function resize(w, h) {
    W = w; H = h; for (const r of [main, comp, ldr]) r.setSize(w, h);
    const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1), k = .36, vw = Math.max(1, Math.round(w * k)), vh = Math.max(1, Math.round(h * k));
    aoA.setSize(aw, ah); aoB.setSize(aw, ah); volA.setSize(vw, vh); volB.setSize(vw, vh);
    bl.forEach((r, i) => r.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); up.forEach((r, i) => r.setSize(bl[i].width, bl[i].height));   // no cut: exposure carries on through a change of resolution
  }
  function render(dt) {
    const shaftsOn = shafts && U.uInside.value > .01 && U.uCamY.value > -8 && U.uNight.value < .98; U.uVol.value = shaftsOn ? 1 : 0;
    renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
    uPI.value.copy(camera.projectionMatrixInverse); uCW.value.copy(camera.matrixWorld);
    if (q.ao) { aoM.uniforms.uPx.value.set(1 / W, 1 / H); aoM.uniforms.uProj.value = .5 * camera.projectionMatrix.elements[5]; aoM.uniforms.uAsp.value = W / H; pass(aoM, aoA); smooth2(aoA, aoB, 3); }
    if (shaftsOn) { volM.uniforms.uFrame.value = 0; pass(volM, volA); smooth2(volA, volB, 3); }
    compM.uniforms.uA.value.set(1 / aoA.width, 1 / aoA.height); compM.uniforms.uV.value.set(1 / volA.width, 1 / volA.height); compM.uniforms.uVolOn.value = shaftsOn ? 1 : 0; compM.uniforms.tExp.value = ex0.texture;
    pass(compM, comp);
    let src = comp; bl.forEach((r, i) => { down.uniforms.t.value = src.texture; down.uniforms.uPx.value.set(1 / src.width, 1 / src.height); down.uniforms.uFirst.value = i ? 0 : 1; pass(down, r); src = r; });
    for (let i = 5; i >= 0; i--) { upM.uniforms.t.value = i === 5 ? bl[6].texture : up[i + 1].texture; upM.uniforms.tB.value = bl[i].texture; upM.uniforms.uPx.value.set(1 / bl[i + 1].width, 1 / bl[i + 1].height); pass(upM, up[i]); }
    // a jump in place or time is a cut: expose for the new view at once
    const cut = fresh || dt <= 0 || lastPos.distanceTo(camera.position) > 60 && lastPos.distanceTo(camera.position) < 1300 || sunWas.distanceTo(U.uSunDir.value) > .03 || tick < 2;
    fresh = false; tick++; lastPos.copy(camera.position); sunWas.copy(U.uSunDir.value);
    uIn.value = U.uInside.value * (1 - THREE.MathUtils.smoothstep(U.uCamY.value, 465, 500));
    const e = expM.uniforms; e.t.value = bl[3].texture; e.tPrev.value = ex0.texture; e.uK.value = cut ? 1 : 1 - Math.exp(-dt * 1.3); e.uGiven.value = api.exposure;
    e.uAuto.value = THREE.MathUtils.smoothstep(U.uCamY.value, -14, -4); pass(expM, ex1); [ex0, ex1] = [ex1, ex0];
    final.uniforms.tExp.value = ex0.texture; pass(final, ldr);
    fxaa.uniforms.uPx.value.set(1 / W, 1 / H); fxaa.uniforms.uT.value = (U.uTime.value * 60) % 1000; pass(fxaa, null);
  }
  const api = { resize, render, exposure: .4, main };
  return api;
}
