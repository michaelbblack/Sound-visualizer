// Sun, moon and atmosphere. The sky is ray-marched once into an equirectangular
// texture whenever the sun moves, given thin high cloud, then shared by the dome,
// reflections and haze.
import * as THREE from 'three';
import { U, GLSL, clear, applyLight } from './shared.js';
import { LAT, BEARING } from '../config.js';

const D2R = Math.PI / 180;
const quadVS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const skyFS = /* glsl */`
varying vec2 vUv; uniform vec3 uSun; uniform float uE, uNightSky;
const float Rg=6371e3, Rt=6471e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6); const float bM=14e-6;
vec2 sph(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R,h=b*b-c; if(h<0.)return vec2(1.,-1.); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 trans(vec3 p,vec3 d){ float L=sph(p,d,Rt).y/8.; vec2 od=vec2(0.); float oz=0.;
  for(int i=0;i<8;i++){ vec3 q=p+d*L*(float(i)+.5); float h=length(q)-Rg; if(h<-200.) return vec3(0.);
    h=max(h,0.); od+=exp(-h/vec2(8000.,1200.))*L; oz+=max(0.,1.-abs(h-25000.)/15000.)*L; }
  return exp(-(bR*od.x+bM*1.1*od.y+vec3(.65e-6,1.88e-6,.085e-6)*oz)); }
vec3 march(vec3 d){ vec3 o=vec3(0.,Rg+60.,0.); float L=sph(o,d,Rt).y; vec2 g=sph(o,d,Rg); if(g.x>0.)L=min(L,g.x);
  float mu=dot(d,uSun); float pR=.0596831*(1.+mu*mu), k=.78, pM=.1193662*((1.-k*k)*(1.+mu*mu))/((2.+k*k)*pow(1.+k*k-2.*k*mu,1.5));
  vec3 s=vec3(0.),ms=vec3(0.),T=vec3(1.); float t=0.;
  for(int i=0;i<28;i++){ float a=(float(i)+1.)/28.; float t1=L*a*a, dt=t1-t; vec3 q=o+d*(t+dt*.5); t=t1;
    float h=max(length(q)-Rg,0.); vec2 den=exp(-h/vec2(8000.,1200.)); vec3 st=trans(q,uSun);
    vec3 sR=bR*den.x, sM=vec3(bM*den.y); vec3 ext=sR+sM*1.1; vec3 Ts=exp(-ext*dt);
    vec3 w=T*(1.-Ts)/max(ext,vec3(1e-9));
    s+=w*(sR*pR+sM*pM)*st; ms+=w*(sR+sM)*.079*(.35+.65*smoothstep(-.12,.35,uSun.y))*exp(-h/9000.)*smoothstep(-.2,.12,uSun.y)*mix(vec3(1.,.62,.5),vec3(1.),smoothstep(-.05,.3,uSun.y)); T*=Ts; }
  return (s+ms*.8)*uE; }
void main(){ float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.1415927; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
  vec3 c;
  if(d.y<0.){ vec3 hz=march(normalize(vec3(d.x,.012,d.z))); vec3 up=march(normalize(vec3(.05,1.,.05)));
    vec3 E=trans(vec3(0.,Rg+60.,0.),uSun)*uE*max(uSun.y,0.)+up*3.14*1.3;
    vec3 sand=vec3(.46,.355,.25)*E/3.14159; c=mix(hz,sand,1.-exp(d.y*14.)); }
  else c=march(d);
  // low sun: light scattered many times fills the high sky with a paler, greyer blue, and the
  // earth's shadow is edged by a pink band opposite the sun (Belt of Venus)
  float low=smoothstep(.32,.09,uSun.y)*smoothstep(-.16,-.02,uSun.y);
  if(low>0.&&d.y>-.02){ float l=dot(c,vec3(.25,.6,.15)), away=.5-.5*dot(normalize(d.xz+1e-5),normalize(uSun.xz+1e-5)), y=max(d.y,0.);
    c=mix(c,l*vec3(1.04,.97,1.11),.74*low*smoothstep(-.02,.3,d.y)*smoothstep(-.05,.55,away)); c+=l*low*smoothstep(.15,.9,away)*smoothstep(.02,.16,y)*smoothstep(.52,.2,y)*vec3(.34,.10,.20); }
  if(low>0.) c*=1.-.27*low*smoothstep(.30,.0,abs(d.y))*(.5-.5*dot(normalize(d.xz+1e-5),normalize(uSun.xz+1e-5)));   // the far horizon is already in evening air
  c+=uNightSky*vec3(.010,.013,.022)*(1.+1.5*exp(-max(d.y,0.)*5.));
  gl_FragColor=vec4(c,1.); }`;

// Cirrus streaks and a few flat mackerel patches, lit by the same sky. Painted into the
// texture so the mirror wall and the water reflect the clouds one sees.
const cloudFS = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec3 uSun,uLit,uLitC; uniform float uNightSky;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=mat2(.8,-.6,.6,.8)*p*2.05+9.7; a*=.5; } return s; }
void main(){ vec3 c=texture2D(t,vUv).rgb; float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.1415927; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
  if(d.y>.02){ vec2 p=d.xz/(d.y+.12); vec2 q=mat2(.86,-.5,.5,.86)*p; vec2 w=vec2(fbm(q*.7+3.),fbm(q*.7+11.))-.5;
    float a=smoothstep(.50,.92,fbm(vec2(q.x*.55,q.y*2.1)+w*1.8)*1.18)*.55;
    float b=smoothstep(.56,.85,fbm(q*1.35+20.+w*.9))*smoothstep(.30,.7,fbm(q*7.+w*4.))*.5;
    float det=fbm(vec2(q.x*2.1,q.y*4.3)+w*3.5+31.); a*=mix(1.,smoothstep(.28,.66,det)*1.35,.7);
    float k=(1.-(1.-a)*(1.-b))*smoothstep(.02,.22,d.y); float mu=max(dot(d,uSun),0.);
    // clouds stand higher than we do, so they keep the sun a little longer; their undersides take the reddest light
    float low=smoothstep(.32,.10,uSun.y), away=1.-smoothstep(-.3,.75,dot(d,uSun)); vec3 L=mix(uLit,uLitC*mix(vec3(1.),vec3(1.,.66,.78),smoothstep(.1,.6,det)),low);
    vec3 lit=L*(mix(.19,.115,low)+.2*pow(mu,6.)+.5*pow(mu,40.))+c*mix(1.15,.60,low);
    vec3 zen=texture2D(t,vec2(.5,.97)).rgb; float lz=dot(zen,vec3(.25,.6,.15));
    lit=mix(lit,lz*vec3(.62,.50,.62)+L*.035,low*smoothstep(.22,.62,k)*(.35+.5*away)*smoothstep(.62,.40,det));   // thick parts in shade: mauve
    c=mix(c,lit,min(k*mix(1.,1.35,low),1.)*(1.-.5*uNightSky)); }
  gl_FragColor=vec4(c,1.); }`;

export function createSky(renderer, scene) {
  const rt = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false });
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  const rt2 = rt.clone(); rt2.setSize(2048, 1024);
  const m = new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader: skyFS, depthTest: false, depthWrite: false, uniforms: { uSun: { value: new THREE.Vector3() }, uE: { value: 12 }, uNightSky: { value: 0 } } });
  const cm = new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader: cloudFS, depthTest: false, depthWrite: false, uniforms: { t: { value: rt.texture }, uSun: m.uniforms.uSun, uLit: { value: new THREE.Color() }, uLitC: { value: new THREE.Color() }, uNightSky: m.uniforms.uNightSky } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pmrem = new THREE.PMREMGenerator(renderer); let env = null;

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...U, uSun: { value: new THREE.Vector3() }, uDisc: { value: new THREE.Color() }, uStars: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p; }',
    fragmentShader: GLSL + /* glsl */`varying vec3 vD; uniform vec3 uSun,uDisc; uniform float uStars;
      float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      void main(){ vec3 d=normalize(vD); vec3 c=lineSky(d); float mu=dot(d,uSun), clr=1.-smoothstep(.1,.8,uDust);
        c+=uDisc*(smoothstep(.99996,.999985,mu)+.0012*exp(-(1.-mu)*900.))*step(0.,d.y+.005)*exp(-7.*uDust);
        if(uStars>0.&&d.y>0.){ vec3 g=d*260.; vec3 i=floor(g); float r=h3(i); if(r>.9965){ float s=smoothstep(.55,.0,length(fract(g)-.5)); c+=clr*uStars*s*s*(r-.9965)*90.*vec3(.8,.9,1.)*smoothstep(0.,.25,d.y); } }
        // from inside the canyon the low sky is seen through kilometres of its own air
        c=lnAirIn(c,cameraPosition,d,9000.);
        gl_FragColor=vec4(c,1.); }` }));
  dome.frustumCulled = false; dome.renderOrder = -1000; dome.scale.setScalar(1);
  scene.add(dome);

  const sun = new THREE.Vector3(), light = U.uSunDir.value;
  const state = { hour: 0, day: 80, elevation: 0, night: 0, sun, light };
  function direction(hour, out) {              // local solar time
    const dec = 23.44 * D2R * Math.sin(2 * Math.PI * (state.day - 81) / 365), ha = (hour - 12) * 15 * D2R, la = LAT * D2R;
    const sinEl = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha), el = Math.asin(sinEl);
    const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha)); // from north, clockwise
    const rel = az - BEARING * D2R;
    out.set(Math.cos(el) * Math.cos(rel), Math.sin(el), Math.cos(el) * Math.sin(rel));
    return el;
  }
  const px = new Float32Array(4);
  const half = v => { const s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, f = v & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * f / 1024 * 2 ** -14; };
  const buf = new Uint16Array(4), envSun = new THREE.Vector3(9, 9, 9); const gl = renderer.getContext(); let asked = 0, got = 0, readAt = 99;
  function T(el) {                              // rough direct-beam transmittance by elevation
    const s = Math.max(Math.sin(el), 0), am = 1 / (s + .0277 * Math.exp(-13.3 * s) + 0.004);
    return new THREE.Color(Math.exp(-.085 * am), Math.exp(-.122 * am), Math.exp(-.205 * am));
  }
  function set(hour, day = state.day) {
    state.hour = ((hour % 24) + 24) % 24; state.day = day;
    const el = direction(state.hour, sun); state.elevation = el;
    const night = THREE.MathUtils.smoothstep(-el, -.06, .12);    // stars
    const lamps = THREE.MathUtils.smoothstep(-el, -.15, .05); state.night = lamps; U.uNight.value = lamps;   // lamps come on before sunset
    const lit = THREE.MathUtils.smoothstep(el, -.035, .03);
    if (el > -.05) { light.copy(sun); clear.sun.copy(T(el)).multiplyScalar(12 * lit); }
    else { light.set(.25, .78, .57).normalize(); clear.sun.set(.045, .058, .085); }   // moonlight
    m.uniforms.uSun.value.copy(sun); m.uniforms.uNightSky.value = night;
    dome.material.uniforms.uSun.value.copy(sun);
    dome.material.uniforms.uDisc.value.copy(T(el)).multiplyScalar(900 * lit); dome.material.uniforms.uStars.value = night;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt); renderer.render(qs, qc);
    // mean sky radiance from a few samples
    const a = clear.amb, at = state.hour, pts = [[60, 200], [190, 180], [320, 200], [450, 180], [256, 235], [100, 150], [380, 150]];
    // a jump in time reads the sky at once; while the clock runs the answer may come a frame or two late, which spares a stall
    const jump = !env || Math.abs(state.hour - readAt) > .6; if (jump) readAt = state.hour; const mine = ++asked;
    if (jump) { a.set(0, 0, 0); for (const [x, y] of pts) { renderer.readRenderTargetPixels(rt, x, y, 1, 1, buf); a.r += half(buf[0]); a.g += half(buf[1]); a.b += half(buf[2]); } a.multiplyScalar(1 / pts.length); got = mine; }
    else Promise.all(pts.map(([x, y]) => { const b = new Uint16Array(4); const r = renderer.readRenderTargetPixelsAsync(rt, x, y, 1, 1, b); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return r.then(() => b); })).then(l => {
      if (mine < got) return; got = mine; readAt = at; a.set(0, 0, 0); for (const b of l) { a.r += half(b[0]); a.g += half(b[1]); a.b += half(b[2]); } a.multiplyScalar(1 / l.length); applyLight(); }).catch(() => {});
    cm.uniforms.uLit.value.copy(clear.sun); cm.uniforms.uLitC.value.copy(T(el + .055)).multiplyScalar(12 * THREE.MathUtils.smoothstep(el, -.09, -.02)); quad.material = cm; renderer.setRenderTarget(rt2); renderer.render(qs, qc); quad.material = m;
    renderer.setRenderTarget(prev); applyLight();
    U.tSky.value = rt2.texture;
    if (env && envSun.distanceTo(sun) < .012 && !jump) return;      // the soft reflections need no redraw for a fraction of a degree
    envSun.copy(sun); env?.dispose(); env = pmrem.fromEquirectangular(rt.texture); scene.environment = env.texture;
  }
  return { state, set, dome, direction };
}
