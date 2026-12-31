// Harbour, canal and gate water: lit by the sun cascades, reflecting a planar image of
// the scene when the visitor is near and the analytic canyon light when not. Also wakes.
import * as THREE from 'three';
import { patch, shaderMaterial } from '../core/shared.js';
import { waterNormal } from '../materials.js';
import { WATER_Y } from '../config.js';
import { HALL_HAZE } from './marina-kit.js';

/** The outer basin in front of the portal: open water between the quays, absolute X. */
export const BASIN = { x0: -1000, x1: -112, z: 320 };

/**
 * Haze for things outside the portal seen from inside it: thin desert air first, then only the
 * canyon air between the eye and the portal. Put it last in fPars of a patched material.
 */
export const PORTAL_HAZE = HALL_HAZE + /* glsl */`
  vec3 mwAir(vec3 col, vec3 wp, float dist){ return lnHaze(col,wp,dist); }
  #undef lnHaze
  vec3 mwHaze(vec3 col, vec3 wp, float dist){
    float Xw=wp.x+uOriginX, Xc=cameraPosition.x+uOriginX; if(uInside<.001||Xw>-72.||Xc<-70.) return mwAir(col,wp,dist);
    float t=dist*(Xc+70.)/(Xc-Xw); vec3 V=(wp-cameraPosition)/dist; float my=max(mix(cameraPosition.y,wp.y,.5),0.);
    vec3 outC=mix(lineSky(normalize(vec3(V.x,max(V.y,.015),V.z))),uSkyAmb,.2); col=mix(col,outC,(1.-exp(-(dist-t)*exp(-my/1500.)/16000.))*(1.-uDust)+uDust*(1.-exp(-(dist-t)/900.)));
    return mwAir(col,cameraPosition+V*t,t*.55); }
  #define lnHaze mwHaze
`;

const R = { tMir: { value: null }, uMir: { value: new THREE.Matrix4() }, uMirOn: { value: 0 }, tWN: waterNormal || { value: null } };
const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .07 }), 'marina-water', {
  uniforms: R,
  fPars: /* glsl */`
    uniform sampler2D tMir, tWN; uniform mat4 uMir; uniform float uMirOn; vec3 mwN; float mwFar;
    vec3 mwEnv(vec3 p, vec3 r, float ro, vec3 s){
      // waves tip some facets towards the ground: never look below the horizon
      r.y=abs(r.y)+.004; r=normalize(r); vec3 e=lnEnvR(p,r,.6,lineSky(r));
      // looking out through the portal the water carries the sky of the gate
      { float X=p.x+uOriginX, t=(X+70.)/max(-r.x,.02), z=p.z+r.z*t; e=mix(e,lineSky(r),step(r.x,-.02)*smoothstep(62.,50.,abs(z))*smoothstep(400.,380.,p.y+r.y*t)*step(-70.,X)); } if(uMirOn<.01) return e;
      vec4 c=uMir*vec4(p,1.); vec2 u=c.xy/c.w; float d=distance(cameraPosition,p); vec2 k=mwN.xz*vec2(.30,.62)*min(1.,30./d+.3);
      vec3 V=normalize(p-cameraPosition); vec2 f=vec2(-V.z,V.x), g=vec2(V.x,V.z); vec2 o=vec2(dot(k,normalize(f)),dot(k,normalize(g)));
      // rough water smears images along the line of sight
      vec4 m=vec4(0.); float w=0., sp=.012+.030*mwFar; for(int i=0;i<7;i++){ float t=(float(i)-3.)*.67; vec2 q=u+o+vec2(0.,t*sp*.8); q=clamp(q,vec2(.002),vec2(.998)); float a=1.-abs(t)*.28; vec4 x=textureLod(tMir,q,0.); m+=vec4(min(x.rgb,vec3(30.))*x.a,x.a)*a; w+=a; }
      m/=w; return mix(e,m.rgb+lineSky(r)*(1.-m.a),uMirOn); }              // open sky (alpha 0) comes from the analytic one
    #define lnEnvR mwEnv                     // shared.js asks this for every reflection
    float mwSp; ${PORTAL_HAZE}`,
  color: /* glsl */`
    { vec2 p=vWP.xz+vec2(uOriginX,0.); float d=distance(cameraPosition,vWP), t=uTime; float out1=smoothstep(-60.,-200.,p.x), ws=clamp(length(uWind.xz)/8.,.8,2.2), chop=mix(.40,1.,out1)*ws;
      vec2 a=texture2D(tWN,p/28.+vec2(t*.013,-t*.009)).xy*2.-1., b=texture2D(tWN,p.yx/9.1+vec2(-t*.031,t*.024)).xy*2.-1., c=texture2D(tWN,p/2.9+vec2(t*.07,t*.05)).xy*2.-1., e=texture2D(tWN,p/97.+vec2(-t*.004,t*.003)).xy*2.-1.;
      // swell rolling in from the sea: long crests across the fairway, 15 to 30 m apart
      vec2 s1=texture2D(tWN,p/vec2(74.,290.)+vec2(t*.021,t*.002)).xy*2.-1., s2=texture2D(tWN,p/vec2(41.,170.)+vec2(t*.030,-t*.003)+.37).xy*2.-1.;
      float gust=.6+.8*lnNoise(p*vec2(.012,.005)+t*.03); mwFar=smoothstep(60.,900.,d);
      vec2 sw=(s1+s2*.7)*vec2(1.25,.35)*out1;
      vec2 n=(sw+e*.45+a*.8+b.yx*.6+c*.2*(1.-smoothstep(20.,140.,d)))*.13*chop*gust; mwN=normalize(vec3(-n.x,1.,-n.y));
      vec3 V=normalize(cameraPosition-vWP); float facing=max(dot(mwN,V),0.);
      diffuseColor.rgb=mix(vec3(.004,.030,.052),vec3(.002,.014,.032),facing); diffuseColor.rgb=mix(vec3(.006,.044,.070),diffuseColor.rgb,out1);
      // glitter: the share of wave facets that turn the sun to the eye, broken into sparks where they are a pixel wide
      vec3 H=normalize(uSunDir+V); vec2 sl=H.xz/max(H.y,.05)+n*.8; float D=exp(-dot(sl,sl)/.05)/.157, gc=exp2(floor(log2(max(.05,d*.0045)))); vec2 gp=p/gc+n*3., gi=floor(gp); float spk=lnHash(gi+floor(t*5.));
      vec2 gq=gp-gi-.5-.22*vec2(lnHash(gi+3.7)*2.-1.,lnHash(gi+9.1)*2.-1.); float dotR=smoothstep(.30,.10,length(gq));   // round sparks a few pixels wide at any distance
      
      mwSp=D*(.02+.98*pow(clamp(1.-dot(H,V),0.,1.),5.))/(4.*max(V.y,.08))*(.45+13.*smoothstep(.90,1.,spk)*dotR)*lnSunFar(vWP)*step(0.,uSunDir.y);
      // sunlit shallows by the embankments
      float edge=smoothstep(4.,0.,60.-abs(vWP.z))*step(p.x,-1000.); diffuseColor.rgb+=edge*vec3(.03,.06,.055); }`,
  rough: 'roughnessFactor=mix(.07,.24,mwFar); metalnessFactor=0.;',
  normal: 'normal=normalize((viewMatrix*vec4(mwN,0.)).xyz);',
  // light entering the water and coming back out, so shaded water stays deep blue rather than black
  emissive: 'totalEmissiveRadiance+=uSunColor*min(mwSp,3.)*.5+vec3(.003,.017,.030)*(uSkyAmb*lnSkyVis(vWP)*1.3+lnArt(vWP)*vec3(.55,.45,.35));',
});

/** Opens the terrain, its scrub and its stones over the basin. The land shaders belong to the exterior module, so this adds one test to them. */
export function openBasin(ctx) {
  const root = ctx.scene.getObjectByName('exterior'); if (!root) return true; let n = 0; const B = BASIN;
  root.traverse(o => { const m = o.material; if (!m?.isShaderMaterial || !/varying vec3 vP\b/.test(m.fragmentShader) || !/ground\(|groundVis\(/.test(m.fragmentShader.slice(-1600)) || m.userData.basin) return;
    const f = m.fragmentShader.replace(/void main\(\)\s*\{/, `void main(){ if(vP.x+uOriginX>${(B.x0 - 14).toFixed(1)}&&vP.x+uOriginX<=-70.&&abs(vP.z)<${(B.z + 14).toFixed(1)}) discard;`); if (f === m.fragmentShader) return; m.fragmentShader = f; m.userData.basin = true; m.needsUpdate = true; n++; });
  return n > 0;
}

/** keep: loose instanced meshes that belong in the reflection (others, such as people, are left out). */
export function createWater(ctx, extents, keep = []) {
  const group = new THREE.Group(); ctx.scene.add(group);
  for (const [x0, x1, hz] of extents) { const g = new THREE.PlaneGeometry(x1 - x0, hz * 2, Math.ceil((x1 - x0) / 140), 2); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, 0); const m = new THREE.Mesh(g, mat); m.castShadow = false; m.receiveShadow = true; m.raycast = () => {}; group.add(m); }
  const wakes = new THREE.Group(); ctx.scene.add(wakes);
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); R.tMir.value = rt.texture;
  const cam = new THREE.PerspectiveCamera(), src = new THREE.PerspectiveCamera(); src.rotation.order = 'YXZ';
  const size = new THREE.Vector2(), look = new THREE.Vector3(), up = new THREE.Vector3(), pos = new THREE.Vector3(), plane = new THREE.Plane(), N = new THREE.Vector3(), q = new THREE.Vector4(), cl = new THREE.Vector4(), hidden = [], bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  let warm = false;
  /** Things nobody would miss in rippled water: glass, leaves on the walls, small fittings, minor parts of further bays. */
  const verdict = new WeakMap();
  function trifling(o, lod) {
    let v = verdict.get(o); if (v !== undefined) return v; const g = o.geometry, m = o.material, n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1);
    v = !!(m.transparent || g.userData.small || m.alphaTest > 0 && lod || n < (lod ? 1200 : 250) || /green-skin|green-imp/.test(m.customProgramCacheKey?.() || '')); verdict.set(o, v); return v;
  }
  function mirror() {
    const p = ctx.player, C = ctx.camera, r = ctx.renderer;
    src.position.set(p.X - ctx.originX, p.y + p.eye, p.z); src.rotation.set(p.pitch, -p.yaw - Math.PI / 2, 0); src.updateMatrixWorld();
    const H = src.position.y - WATER_Y; if (H < .15 || !warm) { warm = true; return false; }          // shadow maps exist only after the first frame
    pos.copy(src.position); pos.y = WATER_Y - H; src.getWorldDirection(look); look.y = -look.y; up.set(0, 1, 0).applyQuaternion(src.quaternion); up.y = -up.y;
    cam.position.copy(pos); 
    // the view direction and up vector mirrored in the water; up is flipped back, so the image is mirrored left to right
    cam.up.copy(up).negate(); cam.lookAt(look.add(pos)); cam.updateMatrixWorld();
    cam.near = C.near; cam.far = C.far; cam.fov = C.fov; cam.aspect = C.aspect; cam._reversedDepth = C.reversedDepth; cam.projectionMatrix.copy(C.projectionMatrix);
    R.uMir.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique near plane at the water surface, for ordinary and reversed depth
    plane.setFromNormalAndCoplanarPoint(N.set(0, 1, 0), look.set(0, WATER_Y + .02, 0)).applyMatrix4(cam.matrixWorldInverse); cl.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements, rev = C.reversedDepth === true, sx = Math.sign(cl.x) || 1, sy = Math.sign(cl.y) || 1;
    q.set((sx + e[8]) / e[0], (sy + e[9]) / e[5], -1, 1 / 40000); const s = q.dot(cl);   // far corner, taken at 40 km
    if (rev) { const k = 1 / s; e[2] = -k * cl.x; e[6] = -k * cl.y; e[10] = -1 - k * cl.z; e[14] = -k * cl.w; }
    else { const k = 2 / s; e[2] = k * cl.x; e[6] = k * cl.y; e[10] = k * cl.z + 1; e[14] = k * cl.w; }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.getDrawingBufferSize(size); const k = ctx.q.name === 'high' ? .5 : .32, w = Math.max(8, Math.round(size.x * k)), h = Math.max(8, Math.round(size.y * k)); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    hidden.length = 0; const hide = o => { if (o.visible) { o.visible = false; hidden.push(o); } }; hide(group); hide(wakes); const land = ctx.scene.getObjectByName('exterior'); if (land) hide(land);   // the low far shore is lost in the ripples anyway
     if (ctx.sky.dome) hide(ctx.sky.dome); for (const o of ctx.scene.children) if (o.isInstancedMesh && !keep.includes(o)) hide(o); for (const [, c] of ctx.chunks.live) { if (c.lod > 1) hide(c.group); else for (const o of c.group.children) if (o.visible && trifling(o, c.lod)) hide(o); }
    const oldT = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate, xr = r.info.autoReset; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    const ca = r.getClearAlpha(); r.setClearAlpha(0);
    r.setRenderTarget(rt); r.clear(); r.render(ctx.scene, cam); r.setRenderTarget(oldT); r.setClearAlpha(ca); r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need; r.info.autoReset = xr;
    for (const o of hidden) o.visible = true; return true;
  }
  // On medium the reflection is redrawn every second frame, on the frames when the near shadow map is not
  let mapDrawn = false, idle = 0; const sh = ctx.shadows, was = sh?.update; if (was) sh.update = (...a) => { was(...a); mapDrawn = sh.lights[0].shadow.needsUpdate; };
  const due = () => { if (ctx.shot || ctx.q.name === 'high' || ++idle > 2 || mapDrawn && idle > 1) { idle = 0; return true; } return false; };
  return {
    group, wakes, material: mat, target: rt,
    update(near) {
      group.position.set(ctx.rx(0), WATER_Y, 0);
      const on = near && ctx.q.name !== 'low' && ctx.chunks.root.visible; if (on && due()) R.uMirOn.value = mirror() ? 1 : 0; else if (!on) R.uMirOn.value = 0;
    },
  };
}

/** Foam behind a hull: a plane from the bow back, faded by speed. len, width at the far end, hull half-beam. */
export function wake(len, width, beam) {
  const g = new THREE.PlaneGeometry(1, 1, 1, 1); g.rotateX(-Math.PI / 2);
  const m = shaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, uniforms: { uS: { value: 0 }, uD: { value: new THREE.Vector3(len, width, beam) } },
    vertexShader: 'uniform vec3 uD; varying vec2 vQ; varying vec3 vWP; void main(){ vQ=vec2((.5-position.x)*uD.x,position.z*2.*uD.y); vec4 w=modelMatrix*vec4((position.x-.5)*uD.x,0.,position.z*2.*uD.y,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec2 vQ; varying vec3 vWP; uniform vec3 uD; uniform float uS;
      void main(){ float s=vQ.x, z=abs(vQ.y); vec2 p=vWP.xz+vec2(uOriginX,0.); float n=lnFbm(p*vec2(.7,.9)/max(.35,uD.z*.12)), n2=lnFbm(p*1.7+3.);
        float arm=uD.z*.9+s*.19, w=.25+uD.z*.10+s*.025; float k=(z-arm)/w; float a=exp(-k*k)*smoothstep(0.,uD.z*2.,s)*exp(-s/uD.x*2.6);
        float core=smoothstep(uD.z*(1.+s*.004),uD.z*.2,z)*smoothstep(uD.x*.14,uD.x*.24,s)*exp(-s/uD.x*1.8)*.9;
        float f=(a*.8*smoothstep(.30,.62,n)+core*smoothstep(.34,.66,n2))*uS*smoothstep(uD.x,uD.x*.8,s);
        vec3 c=(uSkyAmb*lnSkyVis(vWP)*.75+uSunColor*max(uSunDir.y,0.)*.16*mix(1.,.15,lnInside(vWP))+lnArt(vWP)*vec3(.08,.06,.04)); gl_FragColor=vec4(lnHaze(c,vWP,distance(cameraPosition,vWP)),clamp(f,0.,.85)); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; o.castShadow = false; o.raycast = () => {}; return o;
}
