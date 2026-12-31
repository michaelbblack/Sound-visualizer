// Desert, sea, scrub and stones: meshes that follow the camera.
import * as THREE from 'three';
import { outdoor, G as shared } from './exterior-ground.js';
import { SEA_Y, geoTable, fbm, noise, lagoonDistance, shoreDistance, channels, cragFoot } from './exterior-geo.js';
import { rng } from '../core/rng.js';

// shade roofs with people about them: [X, z, bearing of the roof, bearing of the path if it differs]
export const CAMPS = [[93020, 330, .15], [92420, 300, .1], [93800, -330, .1], [4742, 670, .5, -.93], [5400, 330, 0], [8300, 420, .2], [420, -690, .3], [-590, -688, .1], [9080, -190, .05], [61000, 330, 0], [120100, -340, 0]];

const bend = l => 2.2 * Math.sin(l / 17);            // the swing of a path; the same as pathBend in exterior-ground.js
// is a point on the floor of a shade roof or on its path?
function kept(x, z) {
  for (const [X, Z, , b0] of CAMPS) { const dx = x - X, dz = z - Z, d2 = dx * dx + dz * dz; if (d2 > 14400) continue; if (d2 < 200) return true;
    const b = b0 ?? CAMPS.find(c => c[0] === X)[2], c = Math.cos(b), s = Math.sin(b), l = dx * c + dz * s; if (Math.abs(dz * c - dx * s - bend(l)) < 2.6) return true; }
  return false;
}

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
        float fp=max(length(dFdx(vP)),length(dFdy(vP))); fp=max(min(length(dFdx(vP)),length(dFdy(vP)))*1.15,fp*.2);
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
  const granite = X => geoTable.image.data[(256 + Math.max(0, Math.min(255, Math.round(X / 1000 + 40)))) * 4], sand = X => geoTable.image.data[Math.max(0, Math.min(255, Math.round(X / 1000 + 40))) * 4 + 3];
  const scatters = [];
  // size(r, X, z) gives the size of what stands in a cell, 0 for nothing; the shader's `body` may trim it
  const scatter = (geo, side, cell, key, max, alive, body, tint, extra = {}, share = null) => {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const at = share ? share.at : new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCell', at); g.instanceCount = 0;
    const uBase = share ? share.uBase : { value: new THREE.Vector2(1e9, 0) };
    const m = new THREE.Mesh(g, outdoor({
      ground: true, ...extra, uniforms: { uBase },
      vertexShader: /* glsl */`attribute vec3 aCell; attribute float aTone; varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ; uniform vec3 uSunDir; uniform vec2 uBase;
        uvec2 h2(ivec2 p){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+${key}u; h=(h^(h>>13))*1274126177u; h^=h>>15; return uvec2(h,h*2246822519u); }
        void main(){ const float C=${cell.toFixed(1)}; ivec2 id=ivec2(uBase+aCell.xy); uvec2 h=h2(id);
          vec4 r=vec4(h.x&255u,(h.x>>8)&255u,(h.x>>16)&255u,(h.y>>12)&255u)/255.;
          vec2 a=(vec2(id)+.12+.76*r.xy)*C; vec2 p=a-vec2(uOriginX,0.); vec4 g=ground(p); float az=abs(a.y);
          float far=length(p-cameraPosition.xz)/(C*${side / 2}.), k=aCell.z;
          ${body}
          k*=smoothstep(1.,.85,far)*step(${(SEA_Y + 1.6).toFixed(1)},g.x);
          float an=r.x*6.2831+r.y*40.; mat2 rot=mat2(cos(an),sin(an),-sin(an),cos(an)); vec3 v=position; 
          #ifdef SHADOW
            vec2 dir=-uSunDir.xz/max(uSunDir.y,.12); vec2 w=normalize(vec2(-dir.y,dir.x)+1e-5); vQ=v.xz;
            v=vec3(0.,.05,0.)+vec3(w.x,0.,w.y)*v.x*.62*k+vec3(dir.x,0.,dir.y)*(v.z*.5+.42)*k*.75; vN=vec3(0.,1.,0.);
          #else
            v.xz=rot*v.xz; v*=k; v.y*=.8+.5*r.w; vec3 n=normal; n.xz=rot*n.xz; vN=n; vQ=vec2(0.);
          #endif
          vT=aTone; vR=r.z; float sink=0.;
          #ifndef SHADOW
            sink=k*(.06+.22*smoothstep(40.,320.,length(p-cameraPosition.xz)));
          #endif
          vP=vec3(p.x,g.x-sink,p.y)+v; if(k<.01) gl_Position=vec4(2.,2.,2.,1.); else gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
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
      const x = (bx + i + .12 + .76 * r0) * C, y = (bz + j + .12 + .76 * r1) * C, az = Math.abs(y); if (az < 105 || Math.abs(az - 124) < 11 && x > -80) continue;
      const k = S.alive(r2, r3, x, y, az); if (!k || kept(x, y)) continue; a[n * 3] = i; a[n * 3 + 1] = j; a[n * 3 + 2] = k; n++;
    }
    S.n = S.g.instanceCount = n; at.clearUpdateRanges(); at.addUpdateRange(0, n * 3); at.needsUpdate = true;
  }
  const shadeBy = bump => /* glsl */`vec3 N=normalize((gl_FrontFacing?vN:-vN)${bump}); float pth, hill=groundVis(vP.xz), sh=wallSun(vP)*hill;
    vec3 E=uSunColor*PI1*sh*(max(dot(N,uSunDir),0.)*.8+.12)+uSunColor*PI1*.5*mix(.22,1.,hill)*wallGlare(vP)*max(dot(N,uSunDir*vec3(1.,1.,-1.)),0.)+(uSkyAmb*(.72+.38*N.y)*(1.+.7*uNight)+uSunColor*vec3(.030,.022,.015)*smoothstep(0.,.14,uSunDir.y)*(1.-.6*N.y))*mix(.45,1.,vT)+campLight(vP,pth)*.8*(.7-.3*N.y);
    gl_FragColor=vec4(outdoorHaze(alb*mix(.45,1.,vT)*E,vP),1.);`, lit = shadeBy(''), rough = shadeBy('+rn*.9');
  // foliage: leaf-sized light and dark, and a ragged edge where the shell turns away from the eye
  const leafy = k => `float lk=${k.toFixed(1)}, le=gNoise((vP.xz+vP.y*vec2(.7,1.3))*lk)*.6+gNoise((vP.zx-vP.y*vec2(1.1,.6))*lk*2.3)*.4; float fw=length(fwidth(vP))*lk; le=mix(le,.5,smoothstep(.7,2.4,fw)); if(fw<.14) le=mix(le,gNoise((vP.xz*1.3-vP.y*vec2(.9,1.7))*lk*7.),.5*smoothstep(.14,.05,fw));
    if(abs(dot(normalize(vN),normalize(cameraPosition-vP)))<.75*le-.12) discard; alb*=.35+1.3*le;`;
  // scrub follows the water: thick along the banks of the braids, sparse between them
  const bushK = 'k*=mix(1.,.45,g.w);', bush = scatter(bushGeometry(), 26, 9, 11, 400, (r, w, x, z, az) => { const base = noise(x / 70, z / 70) * .75 + r * .5; if (base < .52 || az < 150) return 0; const c = channels(x, z); return base + .30 * c[2] * (1 - c[0]) - .20 * c[0] > .80 ? (.28 + 1.25 * w * w * w) * (1 + .35 * c[2]) : 0; }, bushK,
    'vec3 alb=mix(vec3(.21,.18,.11),vec3(.13,.14,.075),vR)*(.8+.5*vT);' + lit); bush.m.material.side = THREE.DoubleSide;
  const shade = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); shade.setAttribute('aTone', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
  const bushShade = scatter(shade, 26, 9, 11, 0, null, bushK, 'float a=smoothstep(1.,.25,length(vQ)); a*=.62*wallSun(vP)*groundVis(vP.xz)*smoothstep(.0,.05,uSunDir.y); gl_FragColor=vec4(0.,0.,0.,a);', { defines: { SHADOW: 1 }, transparent: true, depthWrite: false }, bush);
  bushShade.m.renderOrder = 21; bushShade.m.material.side = THREE.DoubleSide;
  const chip = k => `vec3 rn=vec3(0.); float rt=0., rp=length(fwidth(vP))*.7; if(rp<.4) rockFace(vP*${k.toFixed(1)},normalize(vN),max(rp*${k.toFixed(1)},.01),rn,rt); alb*=clamp(1.+rt*1.1,.35,1.9);`;
  const wash = c => Math.max(c[0], c[1] * .8), stony = 'vec3 alb=mix(vec3(.150,.105,.078),vec3(.30,.232,.168),vR*vR);';
  // cobbles in the beds, close to the visitor only
  scatter(stoneGeometry(0), 44, 2.2, 6151, 950, (r, w, x, z, az) => { if (az < 142 || r < .3) return 0; const c = channels(x, z), f = cragFoot(x, z); return r > .97 - .62 * wash(c) - .4 * smooth(-90, 20, f) ? .04 + .20 * w * w * w : 0; }, '', stony + lit);
  scatter(stoneGeometry(1), 40, 7, 977, 420, (r, w, x, z, az) => { if (r < .3) return 0; const c = channels(x, z), f = cragFoot(x, z); return r > .95 - .40 * wash(c) - .35 * smooth(-120, 20, f) ? .10 + .62 * w ** 4 : 0; }, '', stony + chip(9) + rough);
  // farther out: shrubs as dark dots with a hash shared with the painted ones (shadeGround), and boulders in trains below the crags, thinning away from them
  const D = { low: 80, medium: 112 }[ctx.q.name] || 128;
  scatter(tuftGeometry(), D, 14, 37, 6500, (r, w, x, z, az) => { const base = noise(x / 90, z / 90) * .9 + r * .35; return az > 170 && base > .49 && sand(x) < .9 && base + .24 * (c => c[2] * (1 - c[0]) - .5 * c[0])(channels(x, z)) > .66 ? .40 + 1.7 * w * w * w : 0; }, 'k*=(1.-g.w*.6)*smoothstep(70.,110.,length(p-cameraPosition.xz));', 'vec3 alb=mix(vec3(.135,.112,.066),vec3(.078,.084,.042),vR);' + leafy(5) + lit);
  const boulder = (r, w, x, z, az) => { const f = cragFoot(x, z); if (f < -170 || az < 150) return 0;
    const near = smooth(-170, 5, f) * mix(1, .45, smooth(60, 160, f)), train = smooth(.40, .68, noise(x / 38 + 4, 7)) ; return r < near * near * (.25 + .75 * train) * .95 ? (.32 + 2.9 * w ** 5) * mix(.55, 1, near) : 0; };
  const granite1 = 'vec3 alb=mix(vec3(.150,.105,.080),vec3(.31,.225,.165),vR);', rocks = scatter(stoneGeometry(0), D * .75 & ~1, 11, 4401, 2600, boulder, 'k*=step(75.,length(p-cameraPosition.xz));', granite1 + chip(3) + rough);
  scatter(stoneGeometry(1), 20, 11, 4401, 180, boulder, 'k*=step(length(p-cameraPosition.xz),75.);', granite1 + chip(3) + rough);      // the same ones, better cut, within 75 m
  /** Is a point inside a boulder? Those over half a metre stop a walker. */
  function solid0(X, y, z, rad) { const C = rocks.cell, i0 = Math.floor(X / C), j0 = Math.floor(z / C);
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const h = h2(i, j, rocks.key), x = (i + .12 + .76 * (h & 255) / 255) * C, q = (j + .12 + .76 * (h >>> 8 & 255) / 255) * C, k = boulder((h >>> 16 & 255) / 255, (mul(h, 2246822519) >>> 12 & 255) / 255, x, q, Math.abs(q));
      if (k > .55 && Math.hypot(x - X, q - z) < k * .85 + rad && !kept(x, q)) return true; } return false; }

  // Forest crowns on the canal banks, thickest near the water, and the salt-tolerant belts round the lagoon, which stand
  // into the shallows. shadeGround paints the litter under them with the same noise.
  const grove = instanced(crownGeometry(), 9400, (add, r) => {
    const put = (X, z, ...rest) => { if (noise(X / 58 + 7, z / 58) * .65 + noise(X / 19, z / 19) * .35 > .455) add(X, z, ...rest); };
    const C = 36, NX = 120, NZ = 62, x0 = -2300, z0 = -2670, sh = new Float32Array((NX + 1) * (NZ + 1)); for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) sh[j * (NX + 1) + i] = shoreDistance(x0 + i * C, z0 + j * C);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const o = j * (NX + 1) + i, a = sh[o], b = sh[o + 1], c = sh[o + NX + 1], d = sh[o + NX + 2]; if (Math.max(a, b, c, d) < -6 || Math.min(a, b, c, d) > 330) continue;
      for (let n = 0; n < 16; n++) { const u = ((n & 3) + r()) / 4, v = ((n >> 2) + r()) / 4, X = x0 + (i + u) * C, z = z0 + (j + v) * C, s = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; if (s < -5 || s > 330 || z > -440) continue;
        const f = fbm(X / 85 + 3, z / 85 + 3, 4) + (noise(X / 7, z / 7) - .5) * .10 + .13 * (1 - smooth(20, 170, s)) - (s < 3 ? .03 : 0) - .10 * smooth(200, 330, s); if (f > .625) put(X, z, r.range(2.4, 5.4) * (.55 + Math.min(.6, (f - .60) * 5)), r() * 6.28, r(), 0); } }
 for (let n = 0; n < 9000; n++) { const s = r() < .5 ? -1 : 1, X = r.range(-2380, s > 0 ? 420 : -110), z = s * ((X > -90 ? 150 : 80) + 420 * r() ** 1.5), c = noise(X / 60 + 3, z / 60) + .2 * r(), clear = fbm(X / 170, z / 170, 4); if (c > .5 && clear > .42 && (z > 0 || -z < 430 - (clear - .5) * 420)) put(X, z, r.range(2.6, 5.2) * (.6 + c * .6), r() * 6.28, r(), 0); } },
    'vec3 alb=mix(vec3(.030,.042,.020),vec3(.115,.128,.058),clamp(vT*.8+vR*.5-.2,0.,1.));' + leafy(.75).replace('.75*le-.12', '1.15*le-.22') + 'vec3 rn=vec3(gNoise(vP.xz*.9+vP.y),gNoise(vP.zx*.8-vP.y*1.1+7.),gNoise(vP.xz*1.1+vP.yy*.7+19.))*2.-1.; rn+=(vec3(gNoise(vP.xz*3.1+vP.y*2.),gNoise(vP.zx*3.3-vP.y*2.3),gNoise(vP.xz*2.7-vP.y*3.))*2.-1.)*smoothstep(.5,.1,fw); alb*=.72+.56*smoothstep(-.8,.8,rn.y);' + rough);
  // sails and yachts, for scale: some in the lagoon, the rest off the point
  const boats = instanced(boatGeometry(), 30, (put, r) => { for (let n = 0, k = 0; n < 4000 && k < 30; n++) { const lagoon = k < 11, X = lagoon ? r.range(-1000, 900) : r.range(-5600, -2700), z = lagoon ? r.range(-1600, -650) : r.range(-2300, 2300);
      if (lagoon ? lagoonDistance(X, z) < 60 : Math.abs(z) < 160 || shoreDistance(X, z) > -120) continue; put(X, z, r.range(.9, 1.5), r.range(-.5, .5) + (r() < .5 ? Math.PI : 0), r(), 1); k++; } },
    'if(vT>1.5){ float a=.22*(1.-vN.x); gl_FragColor=vec4(outdoorHaze(uSkyAmb*.8+uSunColor*.1,vP)*a,a); return; } vec3 alb=mix(vec3(.80,.78,.74),vec3(.10,.12,.15),step(vT,.2));' + lit.replace('gl_FrontFacing?vN:-vN', 'dot(vN,cameraPosition-vP)>0.?vN:-vN'), { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
  // walkers in the wadis and on the shore, and the shade roofs they walk to: a person is what makes 500 m of glass 500 m
  const cloth = 'if(vT>1.5){ float a=vT>2.5?.55*smoothstep(1.,.1,length(vN.xz)):.62*wallSun(vP)*groundVis(vP.xz)*smoothstep(.0,.05,uSunDir.y); gl_FragColor=vec4(0.,0.,0.,a); return; } ', solid = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, defines: { STAND: 1 } };
  const each = f => { for (const [X, z, a, b = a] of CAMPS) f(X, z, a, b); };
  const folk = instanced(walkerGeometry(), 260, (put, r) => each((X, z, a, b) => {
    for (let n = 0; n < 9; n++) { const t = r() * 6.28, d = r.range(2, 13); put(X + Math.cos(t) * d, z + Math.sin(t) * d * .7, r.range(.93, 1.05), r() * 6.28, r(), 0); }
    for (let g = 0; g < 6; g++) { const d = (g + 1) * r.range(16, 26) * (g & 1 ? 1 : -1), n = 1 + Math.floor(r() * 4); for (let k = 0; k < n; k++) { const q = d + r.range(-2, 2), t = bend(q) + r.range(-1, 1), x = X + Math.cos(b) * q - Math.sin(b) * t, y = z + Math.sin(b) * q + Math.cos(b) * t; if (Math.hypot(x - 4718.5, y - 699) > 7) put(x, y, r.range(.9, 1.05), -b + r.range(-.4, .4) + (g & 2 ? 3.14 : 0), r(), 0); } } }),
    cloth + 'vec3 alb=vT<.35?vec3(.16,.085,.05):vR<.35?vec3(.72,.69,.63):vR<.55?vec3(.33,.20,.12):vR<.72?vec3(.09,.12,.17):vR<.86?vec3(.45,.13,.06):vec3(.05,.05,.055);' + lit.replace('mix(.45,1.,vT)*E', 'E'), solid);
  const lamplit = lit.replace('mix(.45,1.,vT)*E', 'E'), roofs = instanced(shelterGeometry(), 24, put => each((X, z, a) => put(X, z, 1, -a, .5, 0)), cloth + `if(vT>1.1){ gl_FragColor=vec4(outdoorHaze(mix(vec3(.30,.27,.22)*(uSkyAmb+uSunColor*.05),vec3(1.,.60,.27)*2.2,uNight),vP),1.); return; }
      float rib=.86+.14*smoothstep(.06,.10,abs(fract(vQ.x*1.111)-.5)), fq=max(fwidth(vQ.y),1e-4);
      float board=.8+.4*gHash(ivec2(int(floor(vQ.y/.28)),int(floor(vQ.x/3.2+40.))));
      vec3 alb=vT>.4&&vT<.5?vec3(.17,.12,.085)*(.75+.5*gNoise(vec2(vP.y*7.,(vQ.x+vQ.y)*.35))):vT>.65&&vT<=.8?vec3(.32,.22,.14)*(vN.y>.5?board*(.55+.45*smoothstep(.02,.09+fq*4.,abs(fract(vQ.y/.28+.5)-.5))):.62):vT>.8?vec3(.47,.40,.31)*rib:vT>.4?vec3(.36,.235,.15)*(.75+.5*gNoise(vec2(vP.y*9.,3.))):vec3(.15,.105,.072);` + lamplit.replace('*.8*(.7-.3*N.y)', '*(vT>.8?1.1*step(N.y,0.):.85)'), solid);
  // low marker lamps along the paths: a post, and a head that glows
  const posts = instanced(postGeometry(), 240, put => each((X, z, a, b) => { for (let i = -11; i <= 11; i++) { if (Math.abs(i) < 2) continue; const l = i * 9, t = bend(l) + ((i & 1) * 2 - 1) * 1.7; put(X + Math.cos(b) * l - Math.sin(b) * t, z + Math.sin(b) * l + Math.cos(b) * t, 1, -b, .5, 0); } }),
    'if(vT>.9){ gl_FragColor=vec4(outdoorHaze(mix(vec3(.42,.38,.32)*(uSkyAmb+uSunColor*.1),vec3(1.,.62,.29)*3.,uNight),vP),1.); return; } vec3 alb=vec3(.15,.12,.095);' + lamplit, { defines: { STAND: 1 } });
  // Along the foot of the glass, near the visitor: marker lamps, service cabinets, cradles on their rails, rubble in the drain.
  const steelPaint = lit.replace('mix(.45,1.,vT)*E', 'E'), verge = [];
  const along = (geo, step, reach, max, place, tint, extra) => { const m = instanced(geo, max, put => { for (let i = 0; i < max; i++) put(0, 0, 0, 0, 0, 0); }, tint, extra); m.geometry.attributes.aAt.setUsage(THREE.DynamicDrawUsage); verge.push({ m, step, reach, max, place, key: '' }); return m; };
  const fixture = 'if(vT>.93){ gl_FragColor=vec4(outdoorHaze(mix(vec3(.55,.52,.46)*(uSkyAmb+uSunColor*.1),vec3(1.,.66,.34)*3.2,uNight),vP),1.); return; } vec3 alb=vT<.3?vec3(.055,.050,.045):vT<.55?vec3(.36,.33,.28):vT<.75?vec3(.52,.29,.07):vec3(.60,.58,.53);' + steelPaint;
  const hash1 = (i, k) => (h2(i, k, 733) >>> 7 & 1023) / 1023;
  along(lampGeometry(), 14, 24, 100, (i, r, put) => put(i * 14, 112.6, 1, 0), cloth + fixture, solid);
  along(cabinetGeometry(), 49, 9, 40, (i, r, put) => { if (hash1(i, 1) < .75) put(i * 49 + 6, 104.9, .85 + .3 * hash1(i, 2), 0); }, cloth + fixture, solid);
  along(cradleGeometry(), 310, 3, 6, (i, r, put) => put(i * 310 + 60 + 120 * hash1(i, 3), 103, 1, 0), cloth + fixture, solid);
  along(stoneGeometry(0), 2, 50, 620, (i, r, put) => { for (let k = 0; k < 6; k++) { const a = hash1(i * 6 + k, 4), b = hash1(i * 6 + k, 5), c = hash1(i * 6 + k, 6); put(i * 2 + a * 2, 107.2 + 4.2 * b, .09 + .27 * c * c * c, a * 40); } },
    'vec3 alb=mix(vec3(.17,.135,.105),vec3(.40,.33,.24),vR*vR);' + lit, { defines: { STAND: 1 } });
  function fillVerge(X, z, on) {
    for (const V of verge) { V.m.visible = on; if (!on) continue;
      const c = Math.floor(X / (V.step * 4)) * 4, side = z < 0 ? -1 : 1, key = c + ':' + side; if (key === V.key) continue; V.key = key;
      const g = V.m.geometry, A = g.attributes.aAt, B = g.attributes.aVar; let n = 0;
      for (let i = c - V.reach; i <= c + V.reach; i++) V.place(i, null, (x, az, k, an) => { if (n < V.max && x > 40 && x < 170000) { A.setXYZW(n, x, side * az, k, side < 0 ? Math.PI - an : an); B.setXY(n, hash1(Math.round(x * 7), 9), 0); n++; } });
      g.instanceCount = n; A.needsUpdate = B.needsUpdate = true; }
  }
  function instanced(geo, max, place, tint, extra = {}) {
    const a = [], b = [], r = rng(8086); place((X, z, k, an, tone, sea) => { if (a.length < max * 4) { a.push(X, z, k, an); b.push(tone, sea); } }, r);
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('aVar', new THREE.InstancedBufferAttribute(new Float32Array(b), 2)); g.instanceCount = a.length / 4;
    const m = new THREE.Mesh(g, outdoor({ ground: true, ...extra,
      vertexShader: /* glsl */`attribute vec4 aAt; attribute vec2 aVar; attribute float aTone; varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ; uniform float uTime; uniform vec3 uSunDir;
        void main(){ vec2 p=aAt.xy-vec2(uOriginX,0.); float y=aVar.y>.5?${SEA_Y.toFixed(1)}:ground(p).x; float c=cos(aAt.w),s=sin(aAt.w); vec3 v=position*aAt.z,n=normal; if(aVar.y>.5){ float roll=.03*sin(uTime*.9+aAt.x); v.z+=v.y*roll; }
          #ifndef STAND
            else v.y*=.75+.5*aVar.x;
          #endif

          vQ=position.xz; v.xz=mat2(c,s,-s,c)*v.xz; vN=aTone>1.5?n:vec3(mat2(c,s,-s,c)*n.xz,n.y).xzy; vT=aTone; vR=aVar.x;
          #ifdef STAND
            if(aTone>2.5) y=ground(p+v.xz).x;
            if(aTone>1.5&&aTone<2.5){ v.xz-=uSunDir.xz/max(uSunDir.y,.10)*v.y; v.y=.05; y=ground(p+v.xz).x; }      // its shadow, laid out on the ground
          #endif
          vP=vec3(p.x,y,p.y)+v; gl_Position=projectionMatrix*viewMatrix*vec4(vP-vec3(0.,gDrop(p),0.),1.); }`,
      fragmentShader: `varying vec3 vP,vN; varying float vT,vR; varying vec2 vQ; void main(){ ${tint} }` }));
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
    fillVerge(X, z, !inside && y < 120 && Math.abs(z) < 320);
    const near = !inside && y < 260 || y < 60 && X < -60, mid = !inside && y < 700;
    for (const S of scatters) if ((S.m.visible = S.cell > 10 ? mid : near)) fill(S, X, z);
    grove.visible = X < 3600 && X > -5000; boats.visible = X < 5000; 
    let c = CAMPS[0], best = 1e9; for (const q of CAMPS) { const d = Math.hypot(q[0] - X, q[1] - z); if (d < best) { best = d; c = q; } }
    folk.visible = roofs.visible = posts.visible = !inside && y < 420 && best < 900; shared.uCamp.value.set(c[0] - ctx.originX, c[1], c[3] ?? c[2], best < 1500 ? 1 : 0); shared.uCampR.value = c[2];
  }
  return { root, update, rings, sea, solid: solid0 };
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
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

// a standing figure 1.72 m tall in loose clothes; aTone .2 skin and hair, 1 cloth, 2 shadow
function walkerGeometry() {
  const p = [], n = [], t = [], S = 6, lathe = (rings, tone, z0 = 0, S1 = S) => { for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < S1; i++) for (const [a, b] of [[r, i], [r + 1, i], [r + 1, i + 1], [r, i], [r + 1, i + 1], [r, i + 1]]) {
    const [y, w, d, o = 0, q = 0] = rings[a], c = b / S1 * 6.283; p.push(Math.cos(c) * d + o, y, z0 + q + Math.sin(c) * w); n.push(Math.cos(c), .15, Math.sin(c)); t.push(tone); } };
  // two legs in mid stride, a loose tunic, arms, neck, head and scarf
  lathe([[0, .05, .09, .13], [.45, .065, .075, .09], [.88, .09, .10]], .3, -.09, 4); lathe([[0, .05, .09, -.17], [.45, .065, .075, -.05], [.88, .09, .10]], .3, .09, 4);
  lathe([[.34, .25, .22], [.80, .22, .175], [1.10, .20, .145], [1.36, .245, .14], [1.47, .08, .075]], 1);      // a robe to the shin, full at the shoulders
  for (const q of [-1, 1]) lathe([[.80, .035, .04, q * .12, q * .06], [1.10, .045, .05, q * .02, q * .05], [1.36, .05, .06, 0, -q * .02], [1.42, .012, .02, 0, -q * .05]], q > 0 ? 1 : .9, q * .235, 4);
  lathe([[1.44, .05, .055], [1.53, .075, .09, .01], [1.66, .075, .095], [1.74, .02, .03]], .2);
  p.push(0, 0, -.18, 0, 0, .18, 0, 1.7, .1, 0, 0, -.18, 0, 1.7, .1, 0, 1.7, -.1, -.16, 0, 0, .16, 0, 0, .1, 1.7, 0, -.16, 0, 0, .1, 1.7, 0, -.1, 1.7, 0); for (let i = 0; i < 12; i++) { n.push(0, 1, 0); t.push(2); }
  for (const [x, z] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) { p.push(x * .62, .05, z * .5); n.push(x, .3, z); t.push(3); }      // soft contact shadow; the normal carries its radius
  return geometry(p, n, t);
}
// a shade roof: one thin folded sheet, 18 x 9 m, on six timber posts beside a wall of rammed earth
function shelterGeometry() {
  const p = [], n = [], t = [], quad = (tone, nn, a, b, c, d) => { for (const v of [a, b, c, a, c, d]) { p.push(...v); n.push(...nn); t.push(tone); } };
  const box = (tone, x, y, z, w, h, d) => { const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
    quad(tone, [0, 0, 1], [X[0], Y[0], Z[1]], [X[1], Y[0], Z[1]], [X[1], Y[1], Z[1]], [X[0], Y[1], Z[1]]); quad(tone, [0, 0, -1], [X[0], Y[0], Z[0]], [X[0], Y[1], Z[0]], [X[1], Y[1], Z[0]], [X[1], Y[0], Z[0]]); quad(tone, [1, 0, 0], [X[1], Y[0], Z[0]], [X[1], Y[1], Z[0]], [X[1], Y[1], Z[1]], [X[1], Y[0], Z[1]]);
    quad(tone, [-1, 0, 0], [X[0], Y[0], Z[0]], [X[0], Y[0], Z[1]], [X[0], Y[1], Z[1]], [X[0], Y[1], Z[0]]); quad(tone, [0, 1, 0], [X[0], Y[1], Z[0]], [X[0], Y[1], Z[1]], [X[1], Y[1], Z[1]], [X[1], Y[1], Z[0]]); };
  const F = [[-9, 3.3], [-4.5, 4.2], [0, 3.5], [4.5, 4.6], [9, 3.7]];
  for (let i = 0; i < 4; i++) { const [a, ya] = F[i], [b, yb] = F[i + 1], k = (ya - yb) / 4.5; quad(1, [k, 1, 0], [a, ya, -4.5], [a, ya, 4.5], [b, yb, 4.5], [b, yb, -4.5]); quad(.2, [0, 0, 1], [a, ya - .18, 4.5], [b, yb - .18, 4.5], [b, yb, 4.5], [a, ya, 4.5]); quad(.2, [0, 0, -1], [a, ya - .18, -4.5], [a, ya, -4.5], [b, yb, -4.5], [b, yb - .18, -4.5]); quad(2, [0, 1, 0], [a, ya, -4.5], [a, ya, 4.5], [b, yb, 4.5], [b, yb, -4.5]); }
  for (const x of [-8, 0, 8]) for (const z of [-3.9, 3.9]) box(.2, x, -.4, z, .24, x ? 4 : 3.8, .24);
  box(.7, 0, -.1, 0, 19.4, .22, 10.2); box(.45, 0, -1.9, 0, 18.5, 1.8, 9.3);
  { const c = (i, j) => [i * 3.3, .04, j * 3.0], tri = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];      // contact shade, in small cells so that it follows the ground
    for (let i = -4; i < 4; i++) for (let j = -3; j < 3; j++) for (const [a, b] of tri) { const q = c(i + a, j + b); p.push(...q); n.push(q[0] / 13, .3, q[2] / 8.4); t.push(3); } } box(1.3, -4.5, 3.86, 0, .10, .08, 8); box(1.3, 4.5, 4.22, 0, .10, .08, 8);      // floor slab, and two lines of light under the ridges
  box(.6, -2, -.6, -3.1, 13, 2.9, .55); box(.6, 3, -.4, 1.6, 6, .85, .6);
  return geometry(p, n, t);
}

// fittings beside the glass, built of boxes; aTone 0.2 dark steel, 0.45 concrete, 0.65 ochre paint, 0.85 pale, 1 lamp, 2 shadow
function boxes(list, shadows) {
  const p = [], n = [], t = [], quad = (tone, nn, ...q) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); n.push(...nn); t.push(tone); } };
  for (const [tone, x, y, z, w, h, d] of list) { const [a, b] = [x - w / 2, x + w / 2], [c, e] = [y, y + h], [f, g] = [z - d / 2, z + d / 2];
    quad(tone, [0, 0, 1], [a, c, g], [b, c, g], [b, e, g], [a, e, g]); quad(tone, [0, 0, -1], [a, c, f], [a, e, f], [b, e, f], [b, c, f]); quad(tone, [1, 0, 0], [b, c, f], [b, e, f], [b, e, g], [b, c, g]);
    quad(tone, [-1, 0, 0], [a, c, f], [a, c, g], [a, e, g], [a, e, f]); quad(tone, [0, 1, 0], [a, e, f], [a, e, g], [b, e, g], [b, e, f]); }
  for (const [w, h, d] of shadows) { quad(2, [0, 1, 0], [-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]); quad(2, [0, 1, 0], [0, 0, -d / 2], [0, 0, d / 2], [0, h, d / 2], [0, h, -d / 2]); }
  return geometry(p, n, t);
}
const lampGeometry = () => boxes([[.45, 0, -.3, 0, .34, .42, .34], [.2, 0, .1, 0, .09, 1.0, .09], [1, 0, 1.1, 0, .13, .12, .13], [.2, 0, 1.22, 0, .22, .05, .22]], [[.11, 1.25, .11]]);
const cabinetGeometry = () => boxes([[.45, 0, -.3, 0, 2.3, .42, 1.1], [.85, -.45, .12, 0, 1.1, 1.35, .7], [.45, .6, .12, 0, .7, .95, .65], [.2, -.45, 1.47, 0, 1.2, .07, .8], [.2, -.45, .25, .36, .03, 1.1, .02], [.65, .6, .75, .34, .4, .2, .02]], [[2, 1.35, .7]]);
// a cradle that cleans the glass: a bogie on the two rails, a mast, and a basket held just off the pane
const cradleGeometry = () => boxes([
  ...[-2.2, 2.2].flatMap(x => [-.8, .8].map(z => [.2, x, .02, z, .7, .42, .18])), [.65, 0, .42, 0, 5.8, .55, 2.0], [.85, -1.7, .97, .1, 1.6, 1.25, 1.5], [.2, -1.7, 1.5, .87, 1.3, .5, .04],
  [.2, .9, .97, .3, .28, 14, .28], [.2, 2.1, .97, .3, .28, 14, .28], ...[3, 6, 9, 12, 14.9].map(y => [.2, 1.5, y, .3, 1.2, .12, .12]),
  [.65, 1.5, 14.9, -.8, .3, .3, 2.4], [.45, 1.5, 11.2, -2.0, 3.6, .15, .8], [.65, 1.5, 12.2, -1.62, 3.6, .08, .06], [.65, 1.5, 12.2, -2.38, 3.6, .08, .06],
  ...[-.3, .9, 2.1, 3.3].map(x => [.2, x, 11.3, -1.62, .06, .9, .06]), [.2, .2, 11.3, -2.0, .03, 3.7, .03], [.2, 2.8, 11.3, -2.0, .03, 3.7, .03]], [[5.8, 2.2, 2], [1.5, 15, 1]]);

// a marker lamp 0.8 m high
function postGeometry() {
  const p = [], n = [], t = [], ring = (w, y0, y1, tone) => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), A = [(c - s) * w, (s + c) * w], B = [(c + s) * w, (s - c) * w];
    for (const [q, y] of [[A, y0], [A, y1], [B, y1], [A, y0], [B, y1], [B, y0]]) { p.push(q[0], y, q[1]); n.push(c, 0, s); t.push(tone); } } };
  ring(.055, -.3, .66, .2); ring(.05, .66, .76, 1); ring(.085, .76, .82, .2);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) { p.push(x * .085, .82, z * .085); n.push(0, 1, 0); t.push(.2); }
  return geometry(p, n, t);
}

// a dry, thorny cushion
function bushGeometry() {
  const r = rng(5150), p = [], n = [], t = [];
  const tri = (a, b, c, nn, tones) => { p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { n.push(...nn); t.push(tones[i]); } };
  for (let i = 0; i < 22; i++) {                       // twigs from one root, each ending in a tuft of small grey leaves
    const a = i * 2.4 + r(), el = r.range(.18, 1.35), len = r.range(.5, .85), h = Math.cos(el) * len, tip = [Math.cos(a) * h, Math.sin(el) * len * .8, Math.sin(a) * h];
    tri([-Math.sin(a) * .012, 0, Math.cos(a) * .012], [Math.sin(a) * .012, 0, -Math.cos(a) * .012], tip, [Math.cos(a), .4, Math.sin(a)], [0, 0, .5]);
    for (let k = 0; k < 7; k++) {
      const f = r.range(.45, 1.05), c = tip.map(v => v * f + r.range(-.11, .11)); c[1] = Math.max(.02, c[1]);
      const u = r() * 6.283, w = r.range(.07, .13), e = r.range(-.8, .8), q = [Math.cos(u) * w, e * w, Math.sin(u) * w], o = [-Math.sin(u) * w * .4, w * .35, Math.cos(u) * w * .4];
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
