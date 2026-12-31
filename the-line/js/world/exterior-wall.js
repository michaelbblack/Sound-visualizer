// The mirrored walls: two planes of glass 2.5 m apart. The outer one is a
// near-perfect mirror from the desert, the inner one a tinted, fritted window
// from the rooms, with mullions and wind bracing in the cavity between them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from '../materials.js';
import { shaderMaterial } from '../core/shared.js';
import { outdoor } from './exterior-ground.js';
import { X_WEST, X_EAST, HALF, HEIGHT, GLASS_IN, BAY } from '../config.js';

// A strip along x that always has fine steps near the camera. position.x is an
// offset from the camera, clamped to the building in the vertex shader.
function strip(rows, flip) {
  const off = [0]; for (let d = 60; off[off.length - 1] < 176000;) { off.push(off[off.length - 1] + d); d *= 1.12; }
  const xs = [...off.slice(1).reverse().map(v => -v), ...off], p = [], ix = [], n = rows.length;
  for (const x of xs) for (const [y, z] of rows) p.push(x, y, z);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; flip ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
const VS = /* glsl */`uniform float uOriginX; uniform vec3 uFace; varying vec3 vP,vC;
  void main(){ vec3 p=position; if(uFace.z!=0.) p.x=clamp(p.x+cameraPosition.x,${X_WEST.toFixed(1)}-uOriginX,${X_EAST.toFixed(1)}-uOriginX); else p.x-=uOriginX;
    vP=p; float d=max(distance(p.xz,cameraPosition.xz)-2500.,0.); vC=p-vec3(0.,d*d/1.472e7,0.); gl_Position=projectionMatrix*viewMatrix*vec4(vC,1.);
    #ifdef PULL
      gl_Position.z*=1.004;              // reversed depth: keep room edges behind the glass from sparkling through
    #endif
  }`;

const PANEL = /* glsl */`
  // coverage of a line of width w repeating every period, filtered over a pixel
  float gint(float x,float p,float w){ float k=x/p; return floor(k)*w+min(fract(k)*p,w); }
  float gline(float x,float period,float w,float px){ float h=max(px*.75,w*.25); x+=w*.5; return (gint(x+h,period,w)-gint(x-h,period,w))/(2.*h); }
`;

export function createWall(ctx) {
  const root = new THREE.Group(), outer = [], inner = [], { q } = ctx;
  const pull = ctx.renderer.capabilities.reversedDepthBuffer ? { defines: { PULL: 1 } } : {};
  const uOpen = { value: 0 }, uFlex = { value: 0 }, uPix = { value: .0015 }, uReal = { value: 8000 };
  const blend = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const outerM = (face, extra) => outdoor({ ...extra,
    uniforms: { uFace: { value: face }, uOpen, uFlex, uPix, uReal }, vertexShader: VS,
    fragmentShader: PANEL + /* glsl */`uniform vec3 uFace; uniform float uOpen,uFlex,uPix,uReal; varying vec3 vP,vC;
      void main(){ vec3 d=vC-cameraPosition; float dist=length(d); vec3 V=d/dist; bool side=uFace.z!=0.;
        vec2 u=side?vec2(vP.x,vP.y):vec2(vP.z,vP.y); vec2 px=vec2(length(vec2(dFdx(u.x),dFdy(u.x))),length(vec2(dFdx(u.y),dFdy(u.y))))+1e-5;
        vec2 cs=u/vec2(5.,4.); ivec2 id=ivec2(floor(cs)); if(side) id.x+=int(uOriginX/5.+.5); vec2 f=fract(cs)-.5;
        float h1=gHash(id),h2=gHash(id+ivec2(913,77)),h3=gHash(id+ivec2(41,1907));
        // each pane is hung a hair out of true, and bows a little in its frame
        float keep=smoothstep(3.6,1.2,max(px.x*.8,px.y)); float rare=1.+2.2*step(.985,h3);
        vec2 tilt=(vec2(h1,h2)-.5)*vec2(.0022,.0025)*rare*keep;
        float near=smoothstep(.9,.12,max(px.x*.8,px.y)); tilt+=f*(h3-.42)*.0030*near; tilt+=.0007*vec2(sin(u.y*.9+h1*6.),sin(u.x*.7+h2*6.))*near;
        // the whole 500 m sheet breathes in a gale
        float X=vP.x+uOriginX; tilt+=uFlex*vec2(sin(X/61.-uTime*.9)*cos(u.y/90.),.7*sin(u.y/75.+X/140.-uTime*.7));
        vec3 T1=side?vec3(1.,0.,0.):vec3(0.,0.,1.); vec3 N=normalize(uFace+T1*tilt.x+vec3(0.,tilt.y,0.));
        vec3 R=reflect(V,N); if(dot(R,uFace)<.0005) R=normalize(R+uFace*(.0005-dot(R,uFace)));
        float c0=clamp(-dot(V,uFace),0.,1.), F=mix(.87,1.,pow(1.-c0,5.));
        vec3 refl=mirrorWorld(vP,R,dist,uPix)*F*mix(vec3(.93,.965,.985),vec3(1.),pow(1.-c0,3.));
        // desert dust: a thin film, heavier in the first metres
        float film=.05+.05*exp(-vP.y/7.)+.010*lnFbm(vec2(X/9.,vP.y/60.))*exp(-vP.y/160.);
        float sun=max(dot(uFace,uSunDir),0.)*groundVis(vP.xz+uFace.xz*3.); vec3 dirt=vec3(.62,.54,.44)*(uSunColor*sun*PI1+uSkyAmb*.6);
        vec3 c=mix(refl,dirt,film);
        // open joints with a dark gasket; every fifth level carries a cleaning-rail shadow line
        float jv=gline(u.x,5.,.035,px.x), jh=max(gline(u.y,4.,.035,px.y),gline(u.y,20.,.09,px.y)); float j=max(jv,jh)*mix(1.,.35,smoothstep(300.,3000.,dist));
        vec3 jc=refl*.22+vec3(.06,.065,.07)*(uSunColor*sun*PI1+uSkyAmb); c=mix(c,jc,j*.85);
        // after dark: lamps inside win over the reflection of a dark sky
        float bays=smoothstep(uReal*.45,uReal,dist); float deck=mod(vP.y+16.,100.); float slab=smoothstep(15.,17.,deck)*smoothstep(99.,97.,deck);
        vec2 rc=vec2(X/5.,vP.y/4.); float cell=gHash(id+ivec2(5,8)); float grp=lnNoise(vec2(X/47.,vP.y/19.)); float lit=step(cell,.12+.75*smoothstep(.3,.8,grp)); 
        float avg=.12+.75*smoothstep(.3,.8,grp); lit=mix(avg,lit,smoothstep(4.,1.5,max(px.x,px.y)));
        vec3 warm=mix(vec3(1.,.66,.36),vec3(1.,.82,.62),h2); vec3 glow=warm*lit*slab*(.35+.9*h1)*uNight*(1.-j);
        c+=glow*mix(.018,.16,bays)*mix(.35,1.,c0);
        gl_FragColor=vec4(airOut(c,cameraPosition.y,V,dist),1.);
        #ifdef NIGHT
          float o=uOpen*(.25+.75*c0)*(1.-j)*(1.-bays*.8); gl_FragColor.a=1.-o;
        #endif
      }`,
  });
  // by day the outer face is opaque and drawn first, so nothing behind it costs anything
  const innerM = face => shaderMaterial({
    uniforms: { uFace: { value: face } }, vertexShader: VS, ...blend, depthWrite: false,
    fragmentShader: PANEL + /* glsl */`uniform vec3 uFace; varying vec3 vP,vC;
      void main(){ vec3 d=vC-cameraPosition; float dist=length(d); vec3 V=d/dist; bool side=uFace.z!=0.;
        vec2 u=side?vec2(vP.x,vP.y):vec2(vP.z,vP.y); vec2 px=vec2(length(vec2(dFdx(u.x),dFdy(u.x))),length(vec2(dFdx(u.y),dFdy(u.y))))+1e-5;
        float c0=clamp(-dot(V,uFace),0.,1.), F=.045+.955*pow(1.-c0,5.); vec3 R=reflect(V,uFace);
        vec3 room=lnCanyonEnv(vP,R,uSkyAmb*.4)*mix(.5,.3,uNight);
        float a=.34; vec3 c=vec3(0.);                                             // tint
        // ceramic frit: 6 mm dots every 50 mm, denser towards the sill and head of each pane
        vec2 g=u/.05; float fy=abs(fract(u.y/4.)-.5)*2.; float dens=mix(.012,.10,smoothstep(.55,1.,fy));
        float fpx=max(px.x,px.y)/.05; float dotv=mix(smoothstep(.02,-.02,length(fract(g)-.5)-sqrt(dens*.318)),dens,smoothstep(.04,.13,fpx));
        vec3 light=lineSky(-uFace)*.22+uSunColor*max(dot(-uFace,uSunDir),0.)*.05;  // daylight glowing in the frit and frames
        c+=dotv*(light*.6+room*.12); a=mix(a,1.,dotv);
        float jv=gline(u.x,5.,.012,px.x), jh=gline(u.y,4.,.012,px.y), j=max(jv,jh); c=mix(c,room*.06,j); a=mix(a,1.,j);
        // beyond the modelled mullions, draw them as lines
        float far=smoothstep(480.,620.,dist); float mv=max(gline(u.x,5.,.16,px.x),gline(u.y,4.,.12,px.y))*far; c=mix(c,room*.12+light*.12,mv); a=mix(a,1.,mv);
        c+=room*F*(1.-a*.5); a=max(a,F*.9);
        vec3 hz=lnHaze(vec3(0.),vC,dist), h1=lnHaze(vec3(1.),vC,dist); float tr=clamp(h1.g-hz.g,0.,1.);
        gl_FragColor=vec4(c*tr+hz*a,a); }`,
  });
  for (const s of [-1, 1]) {
    const day = outerM(new THREE.Vector3(0, 0, s), pull), night = outerM(day.uniforms.uFace.value, { ...blend, defines: { NIGHT: 1 } });
    const o = new THREE.Mesh(strip([[-1.2, s * HALF], [HEIGHT + 1.25, s * HALF]], s < 0), day); o.userData = { day, night }; outer.push(o);
    inner.push(new THREE.Mesh(strip([[0, s * GLASS_IN], [HEIGHT - 1, s * GLASS_IN]], s > 0), innerM(new THREE.Vector3(0, 0, -s))));
  }
  { // the eastern end: a plain sheet across the whole section
    const day = outerM(new THREE.Vector3(1, 0, 0), pull), night = outerM(day.uniforms.uFace.value, { ...blend, defines: { NIGHT: 1 } }), end = (x, z, back) => { const g = new THREE.PlaneGeometry(2 * z, HEIGHT + (back ? 0 : 2.45), 8, 1); g.rotateY(back ? -Math.PI / 2 : Math.PI / 2); g.translate(x, HEIGHT / 2 + (back ? 0 : .025), 0); return g; };
    const o = new THREE.Mesh(end(X_EAST, HALF, false), day); o.userData = { day, night }; outer.push(o);
    inner.push(new THREE.Mesh(end(X_EAST - 2.5, GLASS_IN, true), innerM(new THREE.Vector3(-1, 0, 0))));
  }
  for (const m of [...outer, ...inner]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.raycast = () => {}; root.add(m); }
  for (const m of outer) m.renderOrder = -20; for (const m of inner) m.renderOrder = 30;

  // Beyond the streamed bays the roof and the slot are one simple lid
  const lid = new THREE.Mesh(strip([[499, -98], [499, -26], [470, -25.9], [470, 25.9], [499, 26], [499, 98]], true), outdoor({
    uniforms: { uFace: { value: new THREE.Vector3(0, 0, 1) }, uCut: { value: new THREE.Vector2() } }, vertexShader: VS, side: THREE.DoubleSide,
    fragmentShader: /* glsl */`uniform vec2 uCut; varying vec3 vP,vC;
      void main(){ if(vP.x>uCut.x&&vP.x<uCut.y) discard; float X=vP.x+uOriginX, az=abs(vP.z), dist=distance(vC,cameraPosition);
        float n=lnNoise(vec2(X/26.,vP.z/9.)), n2=lnNoise(vec2(X/140.,az/40.)); vec3 alb=mix(vec3(.46,.42,.35),vec3(.10,.15,.055),smoothstep(.38,.6,n*.7+n2*.3)*smoothstep(30.,38.,az));
        vec3 c=alb*(uSunColor*max(uSunDir.y,0.)*PI1+uSkyAmb)+uNight*vec3(.05,.035,.02);
        float slot=smoothstep(27.,25.9,az); float br=smoothstep(.93,.96,sin(X/22.3)*.5+.5); c=mix(c,mix((uSkyAmb*.10+vec3(.004))*vec3(.8,1.,.75)+uNight*vec3(.12,.085,.05),alb*1.2*(uSunColor*max(uSunDir.y,0.)*PI1*.6+uSkyAmb*.6),br*.7),slot);
        gl_FragColor=vec4(airOut(c,cameraPosition.y,normalize(vC-cameraPosition),dist),1.); }`,
  }));
  lid.frustumCulled = false; lid.matrixAutoUpdate = false; lid.raycast = () => {}; lid.renderOrder = 6; root.add(lid);

  // Cavity steel, repeated in every bay: mullions, transoms and wind bracing, plus the roof coping
  const box = (x, y, z, w, h, d, rot = 0) => { const b = new THREE.BoxGeometry(w, h, d); if (rot) b.rotateZ(rot); b.translate(x, y, z); return b; };
  const frame = [], brace = [], cope = [];
  for (const s of [-1, 1]) {
    for (let x = -67.5; x < 70; x += 5) frame.push(box(x + 2.5, 249.5, s * 98.2,   .075, 499, .55));
    for (let y = 4; y < 498; y += 4) frame.push(box(0, y, s * 98.05, BAY, .06, .4));
    // 70 x 100 m diagonals: what it takes to hand a desert gale to the cores
    const L = Math.hypot(70, 100), a = Math.atan2(100, 70);
    for (let k = 0; k < 5; k++) for (const [x, r] of [[-35, a], [35, -a]]) brace.push(box(x, k * 100 + 50, s * 99.15, L, .75, .5, k & 1 ? -r : r));
    cope.push(box(0, 500.15, s * 98.6, BAY, 1.5, 2.6), box(0, 501.0, s * 98.55, BAY, .22, 2.8));
  }
  const G = { frame: mergeGeometries(frame), brace: mergeGeometries(brace), cope: mergeGeometries(cope) };
  for (const k in G) G[k].userData.shared = true;
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: .5, metalness: .1 }), mullion = new THREE.MeshStandardMaterial({ color: 0x55575a, roughness: .45, metalness: .6 });
  function buildVariant(v, lod) {
    const m = [{ geometry: G.cope, material: M.metalLight, cast: false }];
    if (lod < 3) m.push({ geometry: G.brace, material: steel, cast: false, receive: false });
    if (lod < 2) m.push({ geometry: G.frame, material: mullion, cast: false, receive: false });
    return { meshes: m };
  }
  function update(dt) {
    const p = ctx.player, night = ctx.env.night, clear = THREE.MathUtils.smoothstep(night, .02, .8) * .62;
    uOpen.value = clear; for (const o of outer) { const m = clear > .002 ? o.userData.night : o.userData.day; if (o.material !== m) { o.material = m; o.renderOrder = clear > .002 ? 40 : -20; } }
    steel.visible = mullion.visible = clear > .002 || Math.abs(p.z) < HALF && p.X < X_EAST;      // hidden behind an opaque mirror
    const w = ctx.U.uWind.value, sp = Math.hypot(w.x, w.z); uFlex.value = Math.min(.0016, 1.6e-6 * sp * sp);
    const cam = ctx.camera; uPix.value = 2 * Math.tan(cam.fov * Math.PI / 360) / (ctx.pipeline.main?.height || 720);
    const R = q.lod[3]; uReal.value = R * BAY; const c = Math.max(0, Math.round(p.X / BAY)); lid.material.uniforms.uCut.value.set((c - R) * BAY - 70 - ctx.originX, (c + R) * BAY + 70 - ctx.originX);
    lid.visible = p.y > 430;
  }
  return { root, update, buildVariant, outer, inner };
}
