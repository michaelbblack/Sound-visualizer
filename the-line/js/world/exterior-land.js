// Desert, sea, scrub and stones: meshes that follow the camera.
import * as THREE from 'three';
import { outdoor } from './exterior-ground.js';
import { SEA_Y } from './exterior-geo.js';
import { rng } from '../core/rng.js';

const N = 128, RINGS = 12;            // clip-map: cells of 1, 2, 4 ... 2048 m, out to 131 km

function grid(hole) {
  const pos = [], idx = [], id = (i, j) => j * (N + 1) + i, h = N / 2, q = N / 4;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(i - h, 0, j - h);
  // the hole is one cell too small on every side; the overlap is folded away in the vertex shader
  const inHole = i => i - h >= -q + 1 && i - h < q - 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (hole && inHole(i) && inHole(j)) continue;
    const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1);
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

export function createLand(ctx) {
  const root = new THREE.Group(), full = grid(false), ring = grid(true), rings = [];
  const landM = () => outdoor({
    ground: true, uniforms: { uInner: { value: new THREE.Vector4() } },
    vertexShader: /* glsl */`uniform vec4 uInner; varying vec3 vP; varying float vH;
      void main(){ float s=modelMatrix[0][0]; vec2 c=modelMatrix[3].xz, i=position.xz, cam=cameraPosition.xz;
        vec2 q=abs(c+i*s-cam)/(s*${N / 2}.); float m=smoothstep(.70,.94,max(q.x,q.y));
        i-=(i-2.*floor(i*.5))*m; vec2 p=c+i*s;
        vec2 r=p-uInner.xy; float hf=uInner.z;                   // fold the overlap onto the finer ring's edge
        if(hf>0.&&abs(r.x)<hf-.01&&abs(r.y)<hf-.01){ if(abs(r.x)>abs(r.y)) r.x=sign(r.x)*hf; else r.y=sign(r.y)*hf; p=uInner.xy+r; }
        float h=ground(p).x; vP=vec3(p.x,h,p.y); vH=h; gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h-gDrop(p),p.y,1.); }`,
    fragmentShader: /* glsl */`varying vec3 vP; varying float vH;
      void main(){ float X=vP.x+uOriginX, az=abs(vP.z);
        if((az<99.&&X>XW&&X<XE)||(az<74.6&&X>-2600.&&X<=XW)||vH<-9.) discard;
        vec4 g=ground(vP.xz); vec3 N=vec3(g.y,0.,g.z); N.y=sqrt(max(0.,1.-dot(N,N)));
        float fp=max(length(dFdx(vP)),length(dFdy(vP))); fp=mix(fp,min(length(dFdx(vP)),length(dFdy(vP))),.3);
        vec3 c=shadeGround(vP,N,g.w,fp,false);
        float wet=smoothstep(SEA+.55,SEA+.05,vP.y); c*=1.-.45*wet;
        gl_FragColor=vec4(outdoorHaze(c,vP-vec3(0.,gDrop(vP.xz),0.)),1.); }`,
  });
  for (let l = 0; l < RINGS; l++) { const m = new THREE.Mesh(ring, landM()); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5 + l; m.raycast = () => {}; root.add(m); rings.push(m); }

  // sea: a disc at one level; the height maps say how deep it is
  const sg = new THREE.BufferGeometry(); {
    const p = [0, 0, 0], ix = [], S = 72, R = 60; for (let r = 1; r <= R; r++) for (let a = 0; a < S; a++) { const d = 14 * Math.pow(1.166, r) , t = a / S * Math.PI * 2; p.push(Math.cos(t) * d, 0, Math.sin(t) * d); }
    for (let a = 0; a < S; a++) { const b = (a + 1) % S; ix.push(0, 1 + b, 1 + a); for (let r = 0; r < R - 1; r++) { const o = 1 + r * S; ix.push(o + a, o + b, o + S + a, o + b, o + S + b, o + S + a); } }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sg.setIndex(ix);
  }
  const sea = new THREE.Mesh(sg, outdoor({
    ground: true,
    vertexShader: /* glsl */`varying vec3 vP; void main(){ vec2 p=position.xz+cameraPosition.xz; vP=vec3(p.x,${SEA_Y.toFixed(1)},p.y); gl_Position=projectionMatrix*viewMatrix*vec4(p.x,${SEA_Y.toFixed(1)}-gDrop(p),p.y,1.); }`,
    fragmentShader: /* glsl */`varying vec3 vP;
      void main(){ float X=vP.x+uOriginX, az=abs(vP.z); if(az<75.&&X>-2600.) discard; float h=ground(vP.xz).x; if(h>SEA+.02) discard;
        vec3 d=vP-cameraPosition; float D=length(d); float fp=length(fwidth(vP))*.6;
        vec3 c=shadeSea(vP,d/D,SEA-h,smoothstep(.0,.3,SEA-h+.3)*smoothstep(4.,.5,fp),fp,D);
        gl_FragColor=vec4(outdoorHaze(c,vP-vec3(0.,gDrop(vP.xz),0.)),1.); }`,
  }));
  sea.frustumCulled = false; sea.renderOrder = 20; sea.raycast = () => {}; root.add(sea);

  // desert scrub and stones, scattered by hash on a grid that moves with the camera
  const scatter = (geo, side, cell, key, body, tint, extra = {}) => {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const ij = new Float32Array(side * side * 2); for (let n = 0; n < side * side; n++) { ij[n * 2] = n % side - side / 2; ij[n * 2 + 1] = Math.floor(n / side) - side / 2; }
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(ij, 2)); g.instanceCount = side * side;
    const m = new THREE.Mesh(g, outdoor({
      ground: true, ...extra,
      vertexShader: /* glsl */`attribute vec2 aCell; attribute float aTone; varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ; uniform vec3 uSunDir;
        uvec2 h2(ivec2 p){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+${key}u; h=(h^(h>>13))*1274126177u; h^=h>>15; return uvec2(h,h*2246822519u); }
        float vn(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); ivec2 k=ivec2(i); 
          vec4 v=vec4(h2(k).x&1023u,h2(k+ivec2(1,0)).x&1023u,h2(k+ivec2(0,1)).x&1023u,h2(k+ivec2(1,1)).x&1023u)/1023.; return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y); }
        void main(){ const float C=${cell.toFixed(1)}; vec2 A=vec2(cameraPosition.x+uOriginX,cameraPosition.z); ivec2 id=ivec2(floor(A/C)+aCell); uvec2 h=h2(id);
          vec4 r=vec4(h.x&255u,(h.x>>8)&255u,(h.x>>16)&255u,(h.y>>12)&255u)/255.;
          vec2 a=(vec2(id)+.12+.76*r.xy)*C; vec2 p=a-vec2(uOriginX,0.); vec4 g=ground(p); float az=abs(a.y);
          float far=length(p-cameraPosition.xz)/(C*${side / 2}.), clump=vn(a/70.);
          ${body}
          k*=smoothstep(1.,.85,far)*step(105.,az)*(1.-smoothstep(11.5,10.,abs(az-124.)))*step(${(SEA_Y + 1.6).toFixed(1)},g.x);
          float an=r.x*6.2831+r.y*40.; mat2 rot=mat2(cos(an),sin(an),-sin(an),cos(an)); vec3 v=position; 
          #ifdef SHADOW
            vec2 dir=-uSunDir.xz/max(uSunDir.y,.12); vec2 w=normalize(vec2(-dir.y,dir.x)+1e-5); vQ=v.xz;
            v=vec3(0.,.05,0.)+vec3(w.x,0.,w.y)*v.x*.62*k+vec3(dir.x,0.,dir.y)*(v.z*.5+.42)*k*.75; vN=vec3(0.,1.,0.);
          #else
            v.xz=rot*v.xz; v*=k; v.y*=.8+.5*r.w; vec3 n=normal; n.xz=rot*n.xz; vN=n; vQ=vec2(0.);
          #endif
          vT=aTone; vR=r.z; vP=vec3(p.x,g.x,p.y)+v; if(k<.01) gl_Position=vec4(2.,2.,2.,1.); else gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: /* glsl */`varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ;
        void main(){ ${tint} }`,
    }));
    m.frustumCulled = false; m.renderOrder = 4; m.raycast = () => {}; root.add(m); return m;
  };
  const lit = /* glsl */`vec3 N=normalize(gl_FrontFacing?vN:-vN); float sh=wallSun(vP)*groundVis(vP.xz);
    vec3 E=uSunColor*PI1*sh*(max(dot(N,uSunDir),0.)*.8+.12)+uSunColor*PI1*.7*wallGlare(vP)*max(dot(N,uSunDir*vec3(1.,1.,-1.)),0.)+uSkyAmb*(.6+.4*N.y)*mix(.35,1.,vT);
    gl_FragColor=vec4(outdoorHaze(alb*mix(.45,1.,vT)*E,vP),1.);`;
  const bushBody = 'float k=step(.52,clump*.75+r.z*.5)*(.35+1.0*r.w*r.w)*mix(1.,.45,g.w)*mix(.75,1.,smoothstep(300.,480.,az)); if(az<400.&&r.z<.62) k=0.;';
  const bush = scatter(bushGeometry(), 48, 9, 11, bushBody, 'vec3 alb=mix(vec3(.27,.235,.15),vec3(.19,.195,.11),vR)*(.8+.5*vT);' + lit);
  bush.material.side = THREE.DoubleSide;
  const shade = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); shade.setAttribute('aTone', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
  const bushShade = scatter(shade, 48, 9, 11, bushBody, 'float a=smoothstep(1.,.25,length(vQ)); a*=.62*wallSun(vP)*groundVis(vP.xz)*smoothstep(.0,.05,uSunDir.y); gl_FragColor=vec4(0.,0.,0.,a);', { defines: { SHADOW: 1 }, transparent: true, depthWrite: false });
  bushShade.renderOrder = 21; bushShade.material.side = THREE.DoubleSide;
  const stones = scatter(stoneGeometry(), 40, 7, 977, 'float k=step(mix(.72,.30,g.w),r.z)*(.10+.32*pow(r.w,5.)+g.w*1.5*pow(r.w,7.)); if(az<420.&&az>104.) k*=step(.93,r.z)*.7;', 'vec3 alb=mix(vec3(.30,.215,.16),vec3(.42,.35,.27),vR);' + lit);

  function update(X, y, z) {
    const s0 = Math.max(0, Math.min(6, Math.floor(Math.log2(Math.max(1, y / 55))))); let px = 0, pz = 0;
    for (let l = 0; l < RINGS; l++) {
      const m = rings[l], s = 2 ** l; m.visible = l >= s0; if (!m.visible) continue;
      const cx = Math.round(X / (2 * s)) * 2 * s, cz = Math.round(z / (2 * s)) * 2 * s, rx = cx - ctx.originX;
      m.geometry = l === s0 ? full : ring; m.matrix.makeScale(s, 1, s).setPosition(rx, 0, cz); m.matrixWorld.copy(m.matrix);
      if (l === s0) m.material.uniforms.uInner.value.set(0, 0, 0, 0); else m.material.uniforms.uInner.value.set(px, pz, N / 2 * s / 2, 0);
      px = rx; pz = cz;
    }
    sea.visible = X < 150000; const near = y < 260 && Math.abs(z) > 60 || y < 60 && X < -100; bush.visible = bushShade.visible = stones.visible = near;
  }
  return { root, update, rings, sea };
}

// a dry, thorny cushion
function bushGeometry() {
  const r = rng(5150), p = [], n = [], t = [];
  const tri = (a, b, c, nn, tones) => { p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { n.push(...nn); t.push(tones[i]); } };
  for (let i = 0; i < 18; i++) {                       // twigs from one root, each ending in a tuft of small grey leaves
    const a = i * 2.4 + r(), el = r.range(.18, 1.35), len = r.range(.55, .95), h = Math.cos(el) * len, tip = [Math.cos(a) * h, Math.sin(el) * len * .8, Math.sin(a) * h];
    tri([-Math.sin(a) * .012, 0, Math.cos(a) * .012], [Math.sin(a) * .012, 0, -Math.cos(a) * .012], tip, [Math.cos(a), .4, Math.sin(a)], [0, 0, .5]);
    for (let k = 0; k < 6; k++) {
      const f = r.range(.45, 1.05), c = tip.map(v => v * f + r.range(-.11, .11)); c[1] = Math.max(.02, c[1]);
      const u = r() * 6.283, w = r.range(.05, .11), e = r.range(-.8, .8), q = [Math.cos(u) * w, e * w, Math.sin(u) * w], o = [-Math.sin(u) * w * .4, w * .35, Math.cos(u) * w * .4];
      const nn = [c[0] + o[0] * 3, c[1] + .35, c[2] + o[2] * 3], tone = .35 + .65 * Math.min(1, Math.hypot(...c));
      tri([c[0] - q[0], c[1] - q[1], c[2] - q[2]], [c[0] + o[0], c[1] + o[1], c[2] + o[2]], [c[0] + q[0], c[1] + q[1], c[2] + q[2]], nn, [tone * .8, tone, tone]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aTone', new THREE.Float32BufferAttribute(t, 1)); return g;
}
function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, t = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = rng(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100)), k = .74 + .3 * q(); p.setXYZ(i, x * k * 1.15, y * k * .66 + .12, z * k); t.push(THREE.MathUtils.clamp(.55 + y * .9, .3, 1)); }
  g.computeVertexNormals(); g.setAttribute('aTone', new THREE.Float32BufferAttribute(t, 1)); return g;
}
