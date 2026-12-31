// Desert, sea, scrub and stones: meshes that follow the camera.
import * as THREE from 'three';
import { outdoor } from './exterior-ground.js';
import { SEA_Y, geoTable, fbm, lagoonDistance, shoreDistance } from './exterior-geo.js';
import { rng } from '../core/rng.js';

const RINGS = 12;                      // clip-map: cells of 1, 2, 4 ... 2048 m

// A square of N x N cells in three parts: the 24 cells under the eye, the rest of them, or a ring without the middle quarter. Triangles are sorted by bearing and listed
// twice, so that any sector of the ring is one contiguous range: only the sector in view is drawn, in one call.
function grid(N, part) {
  const pos = [], tri = [], id = (i, j) => j * (N + 1) + i, h = N / 2, q = N / 4;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(i - h, 0, j - h);
  // the hole is one cell too small on every side; the overlap is folded away in the vertex shader
  const hole = part === 'ring', m = hole ? q - 1 : 12, inHole = i => i - h >= -m && i - h < m;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if ((inHole(i) && inHole(j)) !== (part === 'core')) continue;
    const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1), t = Math.atan2(j + .5 - h, i + .5 - h);
    tri.push((i + j) & 1 ? [t, a, c, b, b, c, d] : [t, a, c, d, a, d, b]);
  }
  const twice = part !== 'core'; if (twice) tri.sort((a, b) => a[0] - b[0]);
  const idx = new Uint32Array(tri.length * 6 * (twice ? 2 : 1)), SEC = 256, start = new Uint32Array(SEC + 1); let s = 0;
  tri.forEach((t, n) => { while (s <= SEC && t[0] >= -Math.PI + s / SEC * 2 * Math.PI) start[s++] = n * 6; for (let k = 0; k < 6; k++) { idx[n * 6 + k] = t[k + 1]; if (twice) idx[(tri.length + n) * 6 + k] = t[k + 1]; } });
  while (s <= SEC) start[s++] = tri.length * 6;
  return { N, total: tri.length * 6, start, SEC, pos: new THREE.Float32BufferAttribute(pos, 3), index: new THREE.BufferAttribute(idx, 1),
    geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pos); g.setIndex(this.index); g.setDrawRange(0, this.total); return g; } };
}
// Bearings the camera can see, as [centre, half width]; half width pi when the nadir or zenith is in view
const v3 = new THREE.Vector3(), corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
function sector(cam) {
  const ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * cam.aspect; cam.updateMatrixWorld(); const e = cam.matrixWorld.elements;
  const ax = -e[8], ay = -e[9], az = -e[10]; if (Math.abs(ay) > .985) return [0, Math.PI];
  // the vertical through the eye is in view if it projects inside the frame
  for (const s of [-1, 1]) { const d = s * ay; if (d > 0 && Math.abs(s * e[1] / d) < tx && Math.abs(s * e[5] / d) < ty) return [0, Math.PI]; }
  const c = Math.atan2(az, ax); let w = 0;
  for (const [i, j] of corner) { v3.set(i * tx, j * ty, -1).transformDirection(cam.matrixWorld); let d = Math.atan2(v3.z, v3.x) - c; d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; w = Math.max(w, Math.abs(d)); }
  return [c, Math.min(Math.PI, w)];
}

export function createLand(ctx) {
  const { fine, plain } = { low: { fine: 112, plain: 80 }, medium: { fine: 144, plain: 88 } }[ctx.q.name] || { fine: 176, plain: 104 };
  // `fine` outdoors, where the crests of the hills are the picture; `plain` through the glass
  const nets = [fine, plain].map(n => [grid(n, 'core'), grid(n, 'rest'), grid(n, 'ring')]), root = new THREE.Group(), rings = [];
  const uN = { value: 64 }, landM = () => outdoor({
    ground: true, uniforms: { uInner: { value: new THREE.Vector4() }, uN },
    vertexShader: /* glsl */`uniform vec4 uInner; uniform float uN; varying vec3 vP; varying float vH;
      void main(){ float s=modelMatrix[0][0]; vec2 c=modelMatrix[3].xz, i=position.xz, cam=cameraPosition.xz;
        vec2 q=abs(c+i*s-cam)/(s*uN); float m=smoothstep(.70,.94,max(q.x,q.y));
        i-=(i-2.*floor(i*.5))*m; vec2 p=c+i*s;
        vec2 r=p-uInner.xy; float hf=uInner.z;                   // fold the overlap onto the finer ring's edge
        if(hf>0.&&abs(r.x)<hf-.01&&abs(r.y)<hf-.01){ if(abs(r.x)>abs(r.y)) r.x=sign(r.x)*hf; else r.y=sign(r.y)*hf; p=uInner.xy+r; }
        float h=ground(p).x; vP=vec3(p.x,h,p.y); vH=h; gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h-gDrop(p),p.y,1.); }`,
    fragmentShader: /* glsl */`varying vec3 vP; varying float vH;
      void main(){ float X=vP.x+uOriginX, az=abs(vP.z);
        if((az<99.&&X>XW&&X<XE)||(az<74.6&&X>-2600.&&X<=XW)||vH<-9.) discard;
        vec4 g=ground(vP.xz); vec3 N=vec3(g.y,0.,g.z); N.y=sqrt(max(0.,1.-dot(N,N)));
        float fp=max(length(dFdx(vP)),length(dFdy(vP))); fp=max(min(length(dFdx(vP)),length(dFdy(vP)))*1.15,fp*.12);
        vec3 c=shadeGround(vP,N,g.w,fp,false);
        float wet=smoothstep(SEA+.55,SEA+.05,vP.y); c*=1.-.45*wet;
        gl_FragColor=vec4(outdoorHaze(c,vP-vec3(0.,gDrop(vP.xz),0.)),1.); }`,
  });
  for (let l = 0; l <= RINGS; l++) { const m = new THREE.Mesh(nets[0][2].geometry(), landM()); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5 + l; m.raycast = () => {}; m.userData = nets.map(n => [n[1].geometry(), n[2].geometry()]); root.add(m); rings.push(m); }
  const core = rings.pop(), cores = nets.map(n => n[0].geometry()); core.renderOrder = 5;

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

  // Desert scrub and stones, scattered by hash on a grid of cells around the camera. The list of cells that carry
  // something is made here, with the same hash as the shaders, so that empty cells cost nothing.
  const mul = Math.imul, h2 = (x, y, key) => { let h = (mul(x, 374761393) + mul(y, 668265263) + key) | 0; h = mul(h ^ (h >>> 13), 1274126177); h ^= h >>> 15; return h >>> 0; };
  const gh = (x, y) => { let h = (mul(x, 374761393) + mul(y, 668265263)) | 0; h = mul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h & 0xffffff) / 16777215; };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * f * (f * (f * 6 - 15) + 10); g = g * g * g * (g * (g * 6 - 15) + 10);
    const a = gh(i, j), b = gh(i + 1, j), c = gh(i, j + 1), d = gh(i + 1, j + 1); return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; };
  const granite = X => geoTable.image.data[(256 + Math.max(0, Math.min(255, Math.round(X / 1000 + 40)))) * 4], sand = X => geoTable.image.data[Math.max(0, Math.min(255, Math.round(X / 1000 + 40))) * 4 + 3];
  const scatters = [];
  // alive(r, X, z, clump) decides which cells are used; the shader's `body` sets the size k
  const scatter = (geo, side, cell, key, max, alive, body, tint, extra = {}, share = null) => {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const at = share ? share.at : new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCell', at); g.instanceCount = 0;
    const uBase = share ? share.uBase : { value: new THREE.Vector2(1e9, 0) };
    const m = new THREE.Mesh(g, outdoor({
      ground: true, ...extra, uniforms: { uBase },
      vertexShader: /* glsl */`attribute vec2 aCell; attribute float aTone; varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ; uniform vec3 uSunDir; uniform vec2 uBase;
        uvec2 h2(ivec2 p){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+${key}u; h=(h^(h>>13))*1274126177u; h^=h>>15; return uvec2(h,h*2246822519u); }
        void main(){ const float C=${cell.toFixed(1)}; ivec2 id=ivec2(uBase+aCell); uvec2 h=h2(id);
          vec4 r=vec4(h.x&255u,(h.x>>8)&255u,(h.x>>16)&255u,(h.y>>12)&255u)/255.;
          vec2 a=(vec2(id)+.12+.76*r.xy)*C; vec2 p=a-vec2(uOriginX,0.); vec4 g=ground(p); float az=abs(a.y);
          float far=length(p-cameraPosition.xz)/(C*${side / 2}.), k=1.;
          ${body}
          k*=smoothstep(1.,.85,far)*step(${(SEA_Y + 1.6).toFixed(1)},g.x);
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
    m.frustumCulled = false; m.renderOrder = 4; m.raycast = () => {}; root.add(m);
    const S = { m, g, at, uBase, side, cell, key, max, alive, share, n: 0 }; scatters.push(S); return S;
  };
  function fill(S, X, z) {
    if (S.share) { S.g.instanceCount = S.share.n; return; }
    const { cell: C, side, at, key } = S, bx = Math.floor(X / C), bz = Math.floor(z / C); if (S.uBase.value.x === bx && S.uBase.value.y === bz) return;
    S.uBase.value.set(bx, bz); const R = side / 2, a = at.array; let n = 0;
    for (let j = -R; j < R; j++) for (let i = -R; i < R; i++) {
      if (i * i + j * j > R * R || n >= S.max) continue; const h = h2(bx + i, bz + j, key), r0 = (h & 255) / 255, r1 = (h >>> 8 & 255) / 255, r2 = (h >>> 16 & 255) / 255, r3 = (mul(h, 2246822519) >>> 12 & 255) / 255;
      const x = (bx + i + .12 + .76 * r0) * C, y = (bz + j + .12 + .76 * r1) * C, az = Math.abs(y); if (az < 105 || Math.abs(az - 124) < 11 && x > -80 || !S.alive(r2, r3, x, y, az)) continue;
      a[n * 2] = i; a[n * 2 + 1] = j; n++;
    }
    S.n = S.g.instanceCount = n; at.clearUpdateRanges(); at.addUpdateRange(0, n * 2); at.needsUpdate = true;
  }
  const lit = /* glsl */`vec3 N=normalize(gl_FrontFacing?vN:-vN); float sh=wallSun(vP)*groundVis(vP.xz);
    vec3 E=uSunColor*PI1*sh*(max(dot(N,uSunDir),0.)*.8+.12)+uSunColor*PI1*.5*wallGlare(vP)*max(dot(N,uSunDir*vec3(1.,1.,-1.)),0.)+uSkyAmb*(.6+.4*N.y)*mix(.35,1.,vT);
    gl_FragColor=vec4(outdoorHaze(alb*mix(.45,1.,vT)*E,vP),1.);`;
  const bush = scatter(bushGeometry(), 26, 9, 11, 400, (r, w, x, z, az) => r > (az < 400 ? .74 : .40) && noise(x / 70, z / 70) * .75 + r * .5 > .52, 'k=(.35+1.0*r.w*r.w)*mix(1.,.45,g.w)*mix(.75,1.,smoothstep(300.,480.,az));',
    'vec3 alb=mix(vec3(.21,.18,.11),vec3(.13,.14,.075),vR)*(.8+.5*vT);' + lit); bush.m.material.side = THREE.DoubleSide;
  const shade = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); shade.setAttribute('aTone', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
  const bushShade = scatter(shade, 26, 9, 11, 0, null, 'k=(.35+1.0*r.w*r.w)*mix(1.,.45,g.w)*mix(.75,1.,smoothstep(300.,480.,az));', 'float a=smoothstep(1.,.25,length(vQ)); a*=.62*wallSun(vP)*groundVis(vP.xz)*smoothstep(.0,.05,uSunDir.y); gl_FragColor=vec4(0.,0.,0.,a);', { defines: { SHADOW: 1 }, transparent: true, depthWrite: false }, bush);
  bushShade.m.renderOrder = 21; bushShade.m.material.side = THREE.DoubleSide;
  scatter(stoneGeometry(1), 40, 7, 977, 420, (r, w, x, z, az) => r > (az < 420 ? .93 : granite(x) > .5 ? .5 : .72) && w > .25, 'k=(.10+.32*pow(r.w,5.)+g.w*1.5*pow(r.w,7.));', 'vec3 alb=mix(vec3(.30,.215,.16),vec3(.42,.35,.27),vR);' + lit);
  // farther out: shrubs as dark dots with a hash shared with the painted ones (shadeGround), and boulders under the crags
  const D = { low: 80, medium: 112 }[ctx.q.name] || 128;
  scatter(tuftGeometry(), D, 14, 37, 6500, (r, w, x, z, az) => az > 200 && noise(x / 90, z / 90) * .62 + r * .5 > .42 && sand(x) < .9, 'k=(.40+1.5*r.w*r.w*r.w)*(1.-g.w*.6)*smoothstep(70.,110.,length(p-cameraPosition.xz));', 'vec3 alb=mix(vec3(.10,.080,.044),vec3(.062,.066,.032),vR);' + lit);
  scatter(stoneGeometry(0), D * .625, 13, 4401, 2200, (r, w, x, z, az) => az > 230 && r > .55 && w > .3 && (granite(x) > .6 || z > 0 && x > 5600 && x < 9800), 'k=(.6+3.*pow(r.w,6.))*smoothstep(.05,.3,g.w);', 'vec3 alb=mix(vec3(.09,.056,.041),vec3(.21,.14,.095),vR);' + lit);

  // forest crowns on the canal banks, thickest near the water; shadeGround paints the floor under them
  const grove = instanced(crownGeometry(), 4200, (put, r) => { for (let n = 0; n < 9000; n++) { const s = r() < .5 ? -1 : 1, X = r.range(-2380, s > 0 ? 420 : -110), z = s * ((X > -90 ? 150 : 80) + 420 * r() ** 1.5), c = noise(X / 60 + 3, z / 60) + .2 * r(), clear = fbm(X / 170, z / 170, 4); if (c > .5 && clear > .42 && (z > 0 || -z < 430 - (clear - .5) * 420)) put(X, z, r.range(2.6, 5.2) * (.6 + c * .6), r() * 6.28, r(), 0); } },
    'vec3 alb=mix(vec3(.020,.034,.013),vec3(.080,.100,.036),clamp(vT*.8+vR*.5-.2,0.,1.));' + lit);
  // sails and yachts, for scale: some in the lagoon, the rest off the point
  const boats = instanced(boatGeometry(), 30, (put, r) => { for (let n = 0, k = 0; n < 4000 && k < 30; n++) { const lagoon = k < 11, X = lagoon ? r.range(-1000, 900) : r.range(-5600, -2700), z = lagoon ? r.range(-1600, -650) : r.range(-2300, 2300);
      if (lagoon ? lagoonDistance(X, z) < 60 : Math.abs(z) < 160 || shoreDistance(X, z) > -120) continue; put(X, z, r.range(.9, 1.5), r.range(-.5, .5) + (r() < .5 ? Math.PI : 0), r(), 1); k++; } },
    'if(vT>1.5){ float a=.22*(1.-vN.x); gl_FragColor=vec4(outdoorHaze(uSkyAmb*.8+uSunColor*.1,vP)*a,a); return; } vec3 alb=mix(vec3(.80,.78,.74),vec3(.10,.12,.15),step(vT,.2));' + lit.replace('gl_FrontFacing?vN:-vN', 'dot(vN,cameraPosition-vP)>0.?vN:-vN'), { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
  function instanced(geo, max, place, tint, extra = {}) {
    const a = [], b = [], r = rng(8086); place((X, z, k, an, tone, sea) => { if (a.length < max * 4) { a.push(X, z, k, an); b.push(tone, sea); } }, r);
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('aVar', new THREE.InstancedBufferAttribute(new Float32Array(b), 2)); g.instanceCount = a.length / 4;
    const m = new THREE.Mesh(g, outdoor({ ground: true, ...extra,
      vertexShader: /* glsl */`attribute vec4 aAt; attribute vec2 aVar; attribute float aTone; varying vec3 vP,vN; varying float vT,vR; uniform float uTime;
        void main(){ vec2 p=aAt.xy-vec2(uOriginX,0.); float y=aVar.y>.5?${SEA_Y.toFixed(1)}:ground(p).x; float c=cos(aAt.w),s=sin(aAt.w); vec3 v=position*aAt.z,n=normal; if(aVar.y>.5){ float roll=.03*sin(uTime*.9+aAt.x); v.z+=v.y*roll; } else v.y*=.75+.5*aVar.x;
          v.xz=mat2(c,s,-s,c)*v.xz; vN=aTone>1.5?n:vec3(mat2(c,s,-s,c)*n.xz,n.y).xzy; vT=aTone; vR=aVar.x; vP=vec3(p.x,y,p.y)+v; gl_Position=projectionMatrix*viewMatrix*vec4(vP-vec3(0.,gDrop(p),0.),1.); }`,
      fragmentShader: `varying vec3 vP,vN; varying float vT,vR; void main(){ ${tint} }` }));
    m.frustumCulled = false; m.renderOrder = extra.transparent ? 22 : 4; m.raycast = () => {}; root.add(m); return m;
  }

  function update(X, y, z) {
    const inside = Math.abs(z) < 98 && X > -70 && X < 170030 && y < 520, [yaw, half] = sector(ctx.camera), TAU = 2 * Math.PI;
    const s0 = Math.max(inside ? 1 : 0, Math.min(6, Math.floor(Math.log2(Math.max(1, y / 55))))); let px = 0, pz = 0;
    const net = inside ? 1 : 0, N = net ? plain : fine; uN.value = N / 2;
    for (let l = 0; l < RINGS; l++) {
      const m = rings[l], s = 2 ** l; m.visible = l >= s0; if (!m.visible) continue;
      const cx = Math.round(X / (2 * s)) * 2 * s, cz = Math.round(z / (2 * s)) * 2 * s, rx = cx - ctx.originX, first = l === s0, G = nets[net][first ? 1 : 2];
      m.geometry = m.userData[net][first ? 0 : 1]; m.matrix.makeScale(s, 1, s).setPosition(rx, 0, cz); m.matrixWorld.copy(m.matrix);
      if (first) { m.material.uniforms.uInner.value.set(0, 0, 0, 0); core.geometry = cores[net]; core.matrix.copy(m.matrix); core.matrixWorld.copy(m.matrix); } else m.material.uniforms.uInner.value.set(px, pz, N / 2 * s / 2, 0);
      const w = half + .18;                                    // .18: the eye is up to 1.5 cells off the centre
      if (w >= Math.PI) m.geometry.setDrawRange(0, G.total); else {
        const f = a => ((a + Math.PI) % TAU + TAU) % TAU / TAU * G.SEC, p0 = G.start[Math.floor(f(yaw - w))], p1 = G.start[Math.min(Math.ceil(f(yaw + w)), G.SEC)]; m.geometry.setDrawRange(p0, (p1 > p0 ? p1 : p1 + G.total) - p0); }
      px = rx; pz = cz;
    }
    sea.visible = X < 150000;
    const near = !inside && y < 260 || y < 60 && X < -60, mid = !inside && y < 700;
    for (const S of scatters) if ((S.m.visible = S.cell > 10 ? mid : near)) fill(S, X, z);
    grove.visible = X < 2600 && X > -5000; boats.visible = X < 5000;
  }
  return { root, update, rings, sea };
}

const geometry = (p, n, t) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aTone', new THREE.Float32BufferAttribute(t, 1)); return g; };
// a shrub seen from more than 100 m: a low, uneven cushion of 12 faces
function tuftGeometry() {
  const p = [], n = [], t = [], S = 4, f = (...q) => { for (const v of q) { p.push(...v); n.push(v[0], v[1] + .2, v[2]); t.push(.25 + .75 * v[1]); } };
  const lo = [], mid = [], top = [.12, .82, .05]; for (let i = 0; i < S; i++) { const a = i * Math.PI / 2; lo.push([Math.cos(a), 0, Math.sin(a)]); mid.push([Math.cos(a + .7) * .8, .52 + .16 * (i & 1), Math.sin(a + .7) * .8]); }
  for (let i = 0; i < S; i++) { const j = (i + 1) % S; f(lo[i], mid[i], lo[j]); f(mid[i], mid[j], lo[j]); f(mid[i], top, mid[j]); }
  return geometry(p, n, t);
}
// a clump of crowns: a squashed, uneven dome of 15 faces
function crownGeometry() {
  const p = [], n = [], t = [], r = rng(77), S = 5, lo = [], mid = []; for (let i = 0; i < S; i++) { const a = i / S * 6.283; lo.push([Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25]); const k = r.range(.75, 1.05); mid.push([Math.cos(a + .6) * k, r.range(.6, .85), Math.sin(a + .6) * k]); }
  const top = [.1, 1.15, -.05], f = (...q) => { for (const v of q) { p.push(...v); n.push(v[0], v[1] * 1.2 - .1, v[2]); t.push(.15 + .75 * v[1]); } };
  for (let i = 0; i < S; i++) { const j = (i + 1) % S; f(lo[i], mid[i], lo[j]); f(mid[i], mid[j], lo[j]); f(mid[i], top, mid[j]); }
  return geometry(p, n, t);
}
// a 12 m sailing boat with its wake; aTone 0 dark, 1 white, 2 water
function boatGeometry() {
  const p = [], n = [], t = [], f = (tone, nn, ...q) => { for (let i = 1; i < q.length - 1; i++) for (const v of [q[0], q[i], q[i + 1]]) { p.push(...v); n.push(...nn); t.push(tone); } };
  for (const s of [-1, 1]) f(1, [.1, .3, s], [-6, 0, s * 1.5], [2, 0, s * 1.7], [6.5, 0, 0], [6.8, 1.5, 0], [2, 1.3, s * 2], [-6, 1.2, s * 1.8]);
  f(1, [0, 1, 0], [-6, 1.2, -1.8], [-6, 1.2, 1.8], [2, 1.3, 2], [6.8, 1.5, 0], [2, 1.3, -2]); f(1, [-1, 0, 0], [-6, 0, -1.5], [-6, 0, 1.5], [-6, 1.2, 1.8], [-6, 1.2, -1.8]); f(0, [0, .4, 1], [-3, 1.3, 1.1], [1.5, 1.3, 1.1], [1, 2.3, .8], [-3, 2.3, .8]); f(0, [0, .4, -1], [-3, 1.3, -1.1], [1.5, 1.3, -1.1], [1, 2.3, -.8], [-3, 2.3, -.8]);
  f(1, [0, .2, 1], [.6, 2, 0], [-5.4, 2.4, .9], [.6, 17, 0]); f(1, [0, .2, 1], [6.4, 1.6, 0], [1, 2.2, .7], [.7, 15, 0]);
  for (const s of [-1, 1]) { p.push(-5, .06, s * 1.2, -26, .06, s * 3.4, -26, .06, s * 1.6); n.push(-1, 0, 0, 1, 0, 0, 1, 0, 0); t.push(2, 2, 2); }
  return geometry(p, n, t);
}

// a dry, thorny cushion
function bushGeometry() {
  const r = rng(5150), p = [], n = [], t = [];
  const tri = (a, b, c, nn, tones) => { p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { n.push(...nn); t.push(tones[i]); } };
  for (let i = 0; i < 18; i++) {                       // twigs from one root, each ending in a tuft of small grey leaves
    const a = i * 2.4 + r(), el = r.range(.18, 1.35), len = r.range(.55, .95), h = Math.cos(el) * len, tip = [Math.cos(a) * h, Math.sin(el) * len * .8, Math.sin(a) * h];
    tri([-Math.sin(a) * .012, 0, Math.cos(a) * .012], [Math.sin(a) * .012, 0, -Math.cos(a) * .012], tip, [Math.cos(a), .4, Math.sin(a)], [0, 0, .5]);
    for (let k = 0; k < 7; k++) {
      const f = r.range(.45, 1.05), c = tip.map(v => v * f + r.range(-.11, .11)); c[1] = Math.max(.02, c[1]);
      const u = r() * 6.283, w = r.range(.045, .095), e = r.range(-.8, .8), q = [Math.cos(u) * w, e * w, Math.sin(u) * w], o = [-Math.sin(u) * w * .4, w * .35, Math.cos(u) * w * .4];
      const nn = [c[0] + o[0] * 3, c[1] + .35, c[2] + o[2] * 3], tone = .35 + .65 * Math.min(1, Math.hypot(...c));
      tri([c[0] - q[0], c[1] - q[1], c[2] - q[2]], [c[0] + o[0], c[1] + o[1], c[2] + o[2]], [c[0] + q[0], c[1] + q[1], c[2] + q[2]], nn, [tone * .8, tone, tone]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aTone', new THREE.Float32BufferAttribute(t, 1)); return g;
}
function stoneGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, t = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = rng(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100)), k = .74 + .3 * q(); p.setXYZ(i, x * k * 1.15, y * k * .66 + .12, z * k); t.push(THREE.MathUtils.clamp(.55 + y * .9, .3, 1)); }
  g.computeVertexNormals(); g.setAttribute('aTone', new THREE.Float32BufferAttribute(t, 1)); return g;
}
