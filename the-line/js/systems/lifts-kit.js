// Parts bin shared by the lifts and the shuttles: jerk-limited motion, a small
// geometry builder, the engineering materials and the wayfinding signs.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { tex } from '../core/assets.js';

/* ---------- motion ---------- */
/**
 * Rest-to-rest move over distance d with speed, acceleration and jerk limits.
 * Returns { d, T, at(t) -> distance, v(t) -> speed }.
 */
export function profile(d, vmax, amax, jmax) {
  let v = vmax, tj, ta;
  const ramp = v => {                      // time and distance to reach v from rest
    if (v * jmax < amax * amax) { tj = Math.sqrt(v / jmax); ta = 0; } else { tj = amax / jmax; ta = v / amax - tj; }
    return v * (2 * tj + ta) / 2;
  };
  if (2 * ramp(v) > d) { let lo = 0, hi = vmax; for (let n = 0; n < 40; n++) { v = (lo + hi) / 2; 2 * ramp(v) > d ? hi = v : lo = v; } v = lo; }
  const dr = ramp(v), j = tj > 0 ? jmax : 0, a = j * tj, Tr = 2 * tj + ta, tc = v > 1e-6 ? Math.max(0, (d - 2 * dr) / v) : 0, T = 2 * Tr + tc;
  const sr = t => {                        // distance within the ramp
    if (t < tj) return j * t * t * t / 6;
    const s1 = j * tj ** 3 / 6, v1 = a * tj / 2; if (t < tj + ta) { const u = t - tj; return s1 + v1 * u + a * u * u / 2; }
    const u = Tr - t; return dr - v * u + j * u * u * u / 6;
  };
  const vr = t => t < tj ? j * t * t / 2 : t < tj + ta ? a * tj / 2 + a * (t - tj) : v - j * (Tr - t) ** 2 / 2;
  return { d, T,
    at: t => t <= 0 ? 0 : t >= T ? d : t < Tr ? sr(t) : t < Tr + tc ? dr + v * (t - Tr) : d - sr(T - t),
    v: t => t <= 0 || t >= T ? 0 : t < Tr ? vr(t) : t < Tr + tc ? v : vr(T - t) };
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- finishes: [r, g, b, roughness, metalness, glow, pattern] (linear colour) ---------- */
// pattern 1: ribs along local y, 2: ribs along x, 3: brushed, 4: terrazzo, 5: slats along x, 6: tread, 7: matt interior, 8: cladding panels along x
export const F = {
  steel: [.52, .57, .62, .34, .9, 0, 3], steelDark: [.10, .115, .13, .42, .8, 0, 3], black: [.025, .027, .03, .5, .4, 0, 0],
  bronze: [.31, .205, .13, .38, .9, 0, 3], bronzeDark: [.14, .092, .062, .4, .85, 0, 3], white: [.78, .77, .74, .5, 0, 0, 0],
  stone: [.60, .55, .47, .45, 0, 0, 4], timber: [.42, .25, .135, .55, 0, 0, 5], rubber: [.05, .052, .056, .85, 0, 0, 6], seat: [.10, .145, .15, .8, 0, 0, 0], cushion: [.52, .40, .27, .85, 0, 0, 0],
  pier: [.42, .45, .48, .62, .15, 0, 3], steelPanel: [.44, .48, .53, .36, .85, 0, 8], copper: [.255, .165, .108, .46, .75, 0, 8],
  coilY: [.33, .19, .11, .4, .85, 0, 1], coilX: [.33, .19, .11, .4, .85, 0, 2], concrete: [.42, .39, .34, .85, 0, 0, 0],
  lamp: [1, .74, .47, .6, 0, 5, 0], cool: [.80, .90, 1, .6, 0, 4, 0], soft: [1, .80, .58, .6, 0, 1.6, 0], green: [.12, 1, .42, .5, 0, 5, 0], amber: [1, .42, .06, .5, 0, 5, 0],
};

/** The same finish with some of the vehicle's own light on it. */
export const lit = (f, glow) => f.map((v, i) => i === 5 ? glow : v);

/* ---------- geometry ---------- */
/** Accumulates quads, boxes and prisms into one geometry. side -1 mirrors everything in z. */
export class Geo {
  constructor() { this.side = 1; this.fin = F.white; this.n = 0; this.cap = 0; this.signs = false; this.grow(256); }
  grow(cap) {                              // cap in quads; four corners each
    const up = (a, k) => { const b = new Float32Array(cap * 4 * k); if (a) b.set(a); return b; };
    this.P = up(this.P, 3); this.N = up(this.N, 3); this.C = up(this.C, 3); this.A = up(this.A, 4); this.T = up(this.T, 2); this.S = up(this.S, 3); const f = new Uint8Array(cap); if (this.flip) f.set(this.flip); this.flip = f; this.cap = cap;
  }
  use(f) { this.fin = f; return this; }
  /** a,b,c,d counter-clockwise seen from the front; sg: per corner atlas data for signs */
  quad(a, b, c, d, f = this.fin, sg = null) {
    if (this.n === this.cap) this.grow(this.cap * 2);
    const s = this.side, q = this.n++, { P, N, C, A, T } = this; let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 4; k++) {          // Newell's method copes with repeated corners
      const v = k === 0 ? a : k === 1 ? b : k === 2 ? c : d, w = k === 0 ? b : k === 1 ? c : k === 2 ? d : a, o = (q * 4 + k) * 3; P[o] = v[0]; P[o + 1] = v[1]; P[o + 2] = v[2] * s;
      nx += (v[1] - w[1]) * (v[2] + w[2]); ny += (v[2] - w[2]) * (v[0] + w[0]); nz += (v[0] - w[0]) * (v[1] + w[1]);
    }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz *= s / l; const ax = Math.abs(nx) > .7, ay = Math.abs(ny) > .7;
    for (let k = 0; k < 4; k++) { const i = q * 4 + k, o = i * 3; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; C[o] = f[0]; C[o + 1] = f[1]; C[o + 2] = f[2]; A[i * 4] = f[3]; A[i * 4 + 1] = f[4]; A[i * 4 + 2] = f[5]; A[i * 4 + 3] = f[6];
      T[i * 2] = ax ? P[o + 2] : P[o]; T[i * 2 + 1] = ay ? P[o + 2] : P[o + 1]; if (sg) this.S.set(sg[k], o); }
    if (sg) this.signs = true; if (s < 0) this.flip[q] = 1; return this;
  }
  /** faces: any of 'x','X','y','Y','z','Z' (lower case = min side) to leave out */
  box(x0, x1, y0, y1, z0, z1, f = this.fin, omit = '') {
    const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y1, z0], d = [x0, y1, z0], e = [x0, y0, z1], g = [x1, y0, z1], h = [x1, y1, z1], i = [x0, y1, z1], no = k => omit !== '' && omit.includes(k);
    no('Z') || this.quad(e, g, h, i, f); no('z') || this.quad(b, a, d, c, f); no('X') || this.quad(g, b, c, h, f); no('x') || this.quad(a, e, i, d, f); no('Y') || this.quad(i, h, c, d, f); no('y') || this.quad(a, b, g, e, f); return this;
  }
  /** polygon prism: pts [[u,v],...] counter-clockwise; axis 'x' (u=z reversed), 'y' or 'z'; from a to b */
  prism(pts, axis, a, b, f = this.fin, caps = true) {
    const P = axis === 'z' ? (u, v, w) => [u, v, w] : axis === 'x' ? (u, v, w) => [w, v, -u] : (u, v, w) => [u, w, -v], n = pts.length;
    for (let k = 0; k < n; k++) { const [u0, v0] = pts[k], [u1, v1] = pts[(k + 1) % n]; this.quad(P(u0, v0, b), P(u0, v0, a), P(u1, v1, a), P(u1, v1, b), f); }
    if (caps) for (let k = 1; k < n - 1; k++) { const t = pts[0], q = pts[k], r = pts[k + 1]; this.quad(P(...t, b), P(...q, b), P(...r, b), P(...r, b), f); this.quad(P(...t, a), P(...r, a), P(...q, a), P(...q, a), f); }
    return this;
  }
  rod(axis, a, b, u, v, r, f = this.fin, n = 8, caps = true) { return this.prism(Array.from({ length: n }, (_, k) => { const t = (k + .5) / n * 2 * Math.PI; return [u + r * Math.cos(t), v + r * Math.sin(t)]; }), axis, a, b, f, caps); }
  /** beam of square section between two points, s = half width */
  bar(p, q, s, f = this.fin) {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(), up = Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const a = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(s), b = new THREE.Vector3().crossVectors(a, d).normalize().multiplyScalar(s);
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [a.x * i + b.x * j, a.y * i + b.y * j, a.z * i + b.z * j]), A = (o, k) => [o[0] + c[k][0], o[1] + c[k][1], o[2] + c[k][2]];
    for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; this.quad(A(p, k), A(p, l), A(q, l), A(q, k), f); } return this;
  }
  get empty() { return !this.n; }
  build() {
    const g = new THREE.BufferGeometry(), v = this.n * 4, A = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a.slice(0, v * k), k));
    A('position', this.P, 3); A('normal', this.N, 3); A('color', this.C, 3); A('aM', this.A, 4); A('uv', this.T, 2); if (this.signs) A('aSg', this.S, 3);
    const I = new Uint32Array(this.n * 6); for (let q = 0; q < this.n; q++) { const o = q * 4, i = q * 6, f = this.flip[q]; I[i] = o; I[i + 1] = o + (f ? 2 : 1); I[i + 2] = o + (f ? 1 : 2); I[i + 3] = o; I[i + 4] = o + (f ? 3 : 2); I[i + 5] = o + (f ? 2 : 3); }
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/* ---------- materials ---------- */
// underground there is no sky to reflect: warm hall light only
const UNDER = `{ float ug=smoothstep(-5.,-14.,vWP.y); if(ug>0.){ vec3 uN=inverseTransformDirection(normal,viewMatrix); gl_FragColor.rgb=mix(gl_FragColor.rgb,diffuseColor.rgb*vec3(1.,.84,.66)*(.42+.12*uN.y+.06*abs(uN.x))+totalEmissiveRadiance*.8,ug*gl_FragColor.a); } }`;
let mats;
export function materials() {
  if (mats) return mats;
  const kitPars = { vPars: 'attribute vec4 aM; varying vec4 vM; varying vec3 vLP;', vertex: 'vM=aM; vLP=position;',
    fPars: 'varying vec4 vM; varying vec3 vLP;\nfloat ktLine(float x,float w){ float f=fwidth(x); float e=abs(fract(x-.5)-.5); return (1.-smoothstep(w,w+f*1.2,e))*clamp(1.-f*1.6,0.,1.); }',
    color: `{ float P=vM.w; float t=1.;
      if(P>.5&&P<1.5) t=mix(1.,.28,ktLine(vLP.y*4.,.22));
      else if(P<2.5&&P>1.5) t=mix(1.,.28,ktLine(vLP.x*4.,.22));
      else if(P>2.5&&P<3.5) t=.9+.2*lnNoise(vec2(vLP.x*3.+vLP.z*3.,vLP.y*.7));
      else if(P>3.5&&P<4.5){ float c=lnNoise(vLP.xz*70.),d=lnNoise(vLP.xz*33.+9.); t=.86+.22*c; t*=mix(1.,.62,smoothstep(.70,.78,d)*clamp(1.-fwidth(vLP.x)*40.,0.,1.)); }
      else if(P>4.5&&P<5.5){ float k=floor(vLP.z*8.); t=(.78+.4*lnHash(vec2(k,3.)))*(.88+.24*lnNoise(vec2(vLP.x*2.+k*7.,vLP.z*60.))); t*=mix(1.,.3,ktLine(vLP.z*8.,.05)); }
      else if(P>7.5){ float c=floor(vLP.x/2.5), h=lnHash(vec2(c,floor(vLP.y/100.)+sign(vLP.z)*3.)), hy=fract(vLP.y*2.3+h);   // cassettes with staggered, incised joints
        t=(.80+.34*h)*(.90+.2*lnNoise(vec2(vLP.x*.8,vLP.z*9.+vLP.y*7.)))*mix(1.,.86+.28*lnNoise(vLP.xz*vec2(.35,1.7)+h),.8);
        t*=mix(1.,.45,max(ktLine(vLP.x/2.5,.004),ktLine(vLP.x/2.5+.31+.4*h,.003)*step(.45,h))); }
      else if(P>5.5&&P<6.5) t=mix(1.,1.7,ktLine(vLP.x*18.,.18));
      diffuseColor.rgb*=t; }`,
    rough: 'roughnessFactor=vM.x; metalnessFactor=vM.y;', emissive: 'totalEmissiveRadiance=diffuse.r*vColor.rgb*vM.z;', final: UNDER };
  const kit = patch(new THREE.MeshStandardMaterial({ vertexColors: true }), 'lifts-kit', kitPars);
  const base = kit.onBeforeCompile;        // linings inside a vehicle must not mirror the canyon
  kit.onBeforeCompile = sh => { base(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n if(vM.w>6.5&&vM.w<7.5){ material.specularColor*=0.; material.specularF90=0.; }'); };

  const alb = tex('textures/concrete_light_albedo.webp', { srgb: true }), nor = tex('textures/concrete_light_normal.webp');
  // In-situ concrete cast against 200 mm boards in 4 m lifts, with tie holes and rain streaks
  const concrete = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 }), 'lifts-concrete', {
    uniforms: { tCA: { value: alb }, tCN: { value: nor } },
    fPars: `uniform sampler2D tCA,tCN; vec3 cN; vec2 cUV; float cGroove;
      float cEdge(float x,float w){ float f=fwidth(x),e=abs(fract(x-.5)-.5); return (1.-smoothstep(w,w+f*1.4,e))*clamp(1.-f*2.,0.,1.); }`,
    color: `{ cN=inverseTransformDirection(normalize(vNormal),viewMatrix); vec3 a=abs(cN);
      cUV=a.y>.7?vWP.xz:a.x>a.z?vWP.zy:vWP.xy;
      vec3 tx=mix(texture2D(tCA,cUV*.4).rgb,texture2D(tCA,cUV*.1+.37).rgb,.5)*1.28;
      float wall=step(a.y,.7), b=floor(cUV.x*5.), lift=floor((cUV.y+.02)/4.);
      float tone=.90+.13*lnHash(vec2(b,lift))+.10*lnHash(vec2(lift,floor(cUV.x/10.)));
      float gb=cEdge(cUV.x*5.,.035)*.5, gl=cEdge(cUV.y/4.,.004)*clamp(1.4-distance(cameraPosition,vWP)/260.,.25,1.);
      vec2 th=vec2(fract(cUV.x)-.5,(fract(cUV.y/2.)-.5)*2.); float px=fwidth(cUV.x)+fwidth(cUV.y);
      float hole=(1.-smoothstep(.028,.028+px,length(th)))*clamp(1.-px*9.,0.,1.);
      float streak=lnNoise(vec2(cUV.x*2.3,cUV.y*.05))*lnNoise(vec2(cUV.x*9.,cUV.y*.02+4.));
      cGroove=max(gb,gl)*wall;
      vec3 q=diffuseColor.rgb*tx*vec3(1.05,1.,.93)*1.18;
      q*=mix(1.,tone*(1.-.55*max(gb*.6,gl))*(1.-.75*hole)*(1.-.30*smoothstep(.25,.6,streak)),wall);
      diffuseColor.rgb=q; }`,
    // lamps on the lobby canopies wash the wall above them; light lines inside the glazed shafts
    emissive: `{ float h=mod(vWP.y,100.), az=abs(vWP.z), art=lnArt(vWP);
      float w=step(4.,h)*step(h,9.)*smoothstep(.12,.0,abs(az-43.9))*exp(-(h-4.3)*.33)*.62+step(8.7,h)*step(h,84.)*step(44.3,az)*step(az,47.3)*.09;
      totalEmissiveRadiance=diffuseColor.rgb*vec3(1.,.74,.50)*w*art; }`,
    normal: `{ vec3 t=texture2D(tCN,cUV*.4).xyz*2.-1.; vec3 a=abs(cN); vec3 up=vec3(t.x,t.y,0.)*.55;
      up.x+=.5*cGroove*(fract(cUV.x*5.)>.5?-1.:1.);
      vec3 w=a.y>.7?vec3(up.x,0.,up.y):a.x>a.z?vec3(0.,up.y,up.x):vec3(up.x,up.y,0.);
      normal=normalize(normal+mat3(viewMatrix)*w*clamp(1.-distance(cameraPosition,vWP)/220.,0.,1.)); }`, final: UNDER });

  // body-tinted glazing for the vehicles
  const tint = patch(new THREE.MeshStandardMaterial({ color: 0x1d2a2c, roughness: .05, metalness: 0, transparent: true, opacity: .36, depthWrite: false, side: THREE.DoubleSide }), 'lifts-tint');
  const signs = signAtlas();
  const sign = patch(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .5 }), 'lifts-sign', {
    uniforms: { tSg: { value: signs.texture } },
    // aSg = atlas u, v and which decimal of the bay number to show (-1: fixed text)
    vPars: 'attribute vec3 aSg; attribute vec4 aM; varying vec4 vM; varying vec2 vSg; uniform float uOriginX;',
    vertex: `vM=aM; vSg=aSg.xy; if(aSg.z>-.5){ float bay=floor((modelMatrix[3].x+uOriginX)/140.+.5); float d=mod(floor(bay/pow(10.,aSg.z)+.001),10.); vSg.x+=floor(d+.5)/16.; }`,
    fPars: 'uniform sampler2D tSg; varying vec2 vSg; varying vec4 vM;', color: 'diffuseColor.a=texture2D(tSg,vSg).r; if(diffuseColor.a<.03) discard;',
    rough: 'roughnessFactor=vM.x; metalnessFactor=vM.y;', emissive: 'totalEmissiveRadiance=vColor.rgb*vM.z;' });
  return mats = { kit, concrete, sign, tint, signs };
}

/* ---------- signs ---------- */
const WORDS = ['CORE', 'LEVEL', 'm', 'GROUND', 'ROOF', 'LIFTS', 'STATION', 'SHUTTLE', 'INLAND', 'TO THE SEA', 'STOP', 'المستوى', 'مصاعد', 'محطة', 'السطح', 'CANYON', 'MARINA', 'QUAY'];
function signAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const g = c.getContext('2d'), font = '"Helvetica Neue",Helvetica,Arial,"Noto Sans Arabic","Segoe UI",sans-serif';
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1280); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  const map = {}; g.font = '600 116px ' + font; g.textAlign = 'center';
  for (let d = 0; d < 10; d++) g.fillText(d, d * 64 + 32, 106, 62);
  const arrow = (n, rot) => { g.save(); g.translate(n * 64 + 32, 64); g.rotate(rot); g.beginPath(); g.moveTo(0, -40); g.lineTo(26, -8); g.lineTo(9, -8); g.lineTo(9, 40); g.lineTo(-9, 40); g.lineTo(-9, -8); g.lineTo(-26, -8); g.closePath(); g.fill(); g.restore(); };
  arrow(10, 0); arrow(11, Math.PI); arrow(12, -Math.PI / 2); arrow(13, Math.PI / 2);
  g.textAlign = 'left'; g.font = '600 92px ' + font;
  WORDS.forEach((w, k) => { const x = k % 2 * 512 + 6, y = 128 + (k >> 1) * 128, wd = Math.min(496, g.measureText(w).width); g.fillText(w, x, y + 92, 496); map[w] = { x, y, w: wd }; });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; const V = y => 1 - y / 1280, u = x => x / 1024;
  /**
   * Write on a wall facing the canyon (or the building, if away) (towards -z before mirroring) with the reader seeing left to right.
   * x is measured towards the reader's left. items: strings from WORDS, digits, 'up' 'down' 'left' 'right', or 'bay' (four live digits). h = cap height.
   */
  const write = (G, items, x, y, z, h, f, align = 0, away = false) => {
    x *= away ? -G.side : G.side; const S = h / 84, gap = h * .35, dir = away ? G.side : -G.side, parts = [];   // on side + the reader's right is -x
    for (const it of items) if (map[it]) parts.push({ w: map[it].w * S, H: 128 * S, b: 36 * S, uv: [u(map[it].x), V(map[it].y + 128), u(map[it].x + map[it].w), V(map[it].y)], pl: -1, gap });
      else { const s = String(it), L = it === 'bay' ? [3, 2, 1, 0].map(pl => ['0', pl]) : { up: [['a', -1]], down: [['b', -1]], left: [['c', -1]], right: [['d', -1]] }[it] || [...s].map(ch => [ch, -1]);
        L.forEach(([ch, pl], k) => { const n = '0123456789abcd'.indexOf(ch); parts.push({ w: 62 * S, H: 128 * S, b: 22 * S, uv: [u(n * 64 + 1), V(128), u(n * 64 + 63), V(0)], pl, gap: k === L.length - 1 ? gap : 0 }); }); }
    const total = parts.reduce((s, p) => s + p.w + p.gap, -gap); let c = x - dir * total * (align + 1) / 2;
    for (const p of parts) { const a = c, b = c + dir * p.w, y0 = y - p.b, y1 = y0 + p.H, [u0, v0, u1, v1] = p.uv;
      const lo = (away ? dir > 0 : dir < 0) ? [a, u0, b, u1] : [b, u1, a, u0];
      G.quad([lo[0], y0, z], [lo[2], y0, z], [lo[2], y1, z], [lo[0], y1, z], f, [[lo[1], v0, p.pl], [lo[3], v0, p.pl], [lo[3], v1, p.pl], [lo[1], v1, p.pl]]); c = b + dir * p.gap; }
  };
  return { texture: t, write };
}

/** Write a yaw-only transform into a Float32Array of instance matrices. */
export function put(a, n, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1) {
  const o = n * 16, c = Math.cos(yaw), s = Math.sin(yaw);
  a[o] = c * sx; a[o + 1] = 0; a[o + 2] = -s * sx; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
  a[o + 8] = s * sz; a[o + 9] = 0; a[o + 10] = c * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
export function pool(geometry, material, max, { cast = false, receive = true, order = 0 } = {}) {
  const m = new THREE.InstancedMesh(geometry, material, max); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = receive; m.renderOrder = order; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.raycast = () => {}; m.count = 0; return m;
}

/**
 * Passengers seen from outside: borrows the crowd's impostor sprites once the people module has made them.
 * add(x, y, z, heading, id): render-space position, heading as player yaw, any integer to choose the person.
 */
export function createRiders(ctx, max) {
  let mesh = null, cell, tint, n = 0, wait = 0; const TINT = [[1, 1, 1], [.7, .78, .9], [.95, .86, .74], [.62, .66, .62], [.9, .72, .66], [.45, .48, .55]];
  function find() {
    const src = ctx.scene.children.find(o => o.isInstancedMesh && o.geometry.attributes.iCell && o.geometry.attributes.iTint); if (!src) return;
    const g = new THREE.BufferGeometry(), I = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.geometry.attributes[k]); g.setIndex(src.geometry.index); cell = I('iCell', 1); tint = I('iTint', 3);
    mesh = pool(g, src.material, max); mesh.name = 'lift-riders'; ctx.scene.add(mesh);
  }
  return {
    begin(on) { n = 0; if (!mesh && --wait < 0) { wait = 60; find(); } if (mesh) mesh.visible = on; },
    add(x, y, z, heading, id) {
      if (!mesh || n >= max) return; const cx = ctx.camera.position.x - x, cz = ctx.camera.position.z - z, fx = Math.cos(heading), fz = Math.sin(heading), a = Math.round(Math.atan2(cx * fz - cz * fx, cx * fx + cz * fz) / (Math.PI / 4)) & 7;
      cell.array[n] = (id >>> 3) % 9 * 40 + 32 + a; const t = TINT[id % 6]; tint.array.set(t, n * 3); put(mesh.instanceMatrix.array, n++, x, y, z);
    },
    end() { if (!mesh) return; mesh.count = n; mesh.instanceMatrix.needsUpdate = cell.needsUpdate = tint.needsUpdate = true; },
  };
}
