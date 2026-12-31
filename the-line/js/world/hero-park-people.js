// Park district, still figures that give the terrace its scale: people sitting on the grass
// and at tables, standing in groups, caught in mid-stride. Posed once from the CC0/MIT cast,
// thinned to about 1500 triangles (400 from the next bay) and instanced. The moving crowd is systems/people.js.
import * as THREE from 'three';
import { glb } from '../core/assets.js';
import { patch } from '../core/shared.js';
import { OPEN, WINDOW_LIGHT } from './hero-park-mat.js';

const CAST = [['Female_Adult_02', 'f', ['walk', 'sit', 'stand']], ['Male_Adult_08', 'm', ['walk', 'chair', 'lounge']], ['Female_Adult_10', 'f', ['walk2', 'chair', 'stand']], ['Male_Adult_15', 'm', ['stand', 'sit', 'walk']]];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion();

export async function loadFigures() {
  const anims = await glb('people/anims.glb'), out = {};
  await Promise.all(CAST.map(async ([file, sex, poses], ci) => {
    const { scene } = await glb(`people/${file}.glb`), skins = [], bones = {}; scene.traverse(o => { if (o.isSkinnedMesh) skins.push(o); if (o.isBone) bones[o.name.replace(/_/g, ' ')] = o; });
    const rest = Object.values(bones).map(b => [b, b.position.clone(), b.quaternion.clone()]), mixer = new THREE.AnimationMixer(scene);
    const turn = (name, axis, a) => { const b = bones['Bip01 ' + name]; if (!b) return; scene.updateMatrixWorld(true); b.getWorldQuaternion(qa); b.parent.getWorldQuaternion(qb); b.quaternion.copy(qb.invert().multiply(qr.setFromAxisAngle(axis, a)).multiply(qa)); };
    const mats = skins.map(s => { const m = s.material.clone(); m.metalness = 0; m.roughness = .85; if (m.alphaMode === 'MASK' || m.alphaTest) m.alphaTest = .35; return patch(m, 'park-figure', { vPars: 'varying vec3 vWho; uniform float uOriginX;', vertex: `{ vec3 h=vec3(.37,.61,.83);
#ifdef USE_INSTANCING
  h=fract(sin(vec3(1.,2.,3.)*(floor((instanceMatrix[3].x+instanceMatrix[3].z*1.7)*3.1)+7.))*43758.5453);
#endif
  vWho=h; }`, fPars: OPEN + 'varying vec3 vWho;', color: /body/.test(m.name) ? `{ // the same few people dressed differently: cloth takes one of eight dyes, keeps its folds, and is never pure black
  vec3 c=diffuseColor.rgb; float l=dot(c,vec3(.3,.6,.1)), sk=smoothstep(1.35,1.75,c.r/max(c.b,.004))*smoothstep(1.10,1.28,c.r/max(c.g,.004))*smoothstep(.012,.03,l); float k=vWho.x*8.;
  vec3 d=k<1.?vec3(.62,.60,.56):k<2.?vec3(.50,.40,.28):k<3.?vec3(.42,.15,.07):k<4.?vec3(.10,.14,.21):k<5.?vec3(.20,.22,.12):k<6.?vec3(.55,.36,.12):k<7.?vec3(.19,.24,.24):vec3(.09,.095,.11);
  vec3 cl=d*(.5+1.0*smoothstep(0.,.35,l)); c=mix(mix(c,cl,step(.25,vWho.y)),c,sk*.85); diffuseColor.rgb=max(c,vec3(.045,.043,.042)); }` : 'diffuseColor.rgb=max(diffuseColor.rgb,vec3(.035,.030,.026));', emissive: WINDOW_LIGHT }); });
    for (const pose of poses) {
      for (const [b, p, q] of rest) { b.position.copy(p); b.quaternion.copy(q); } mixer.stopAllAction();
      const clip = anims.animations.find(c => c.name === `${sex}_${/walk/.test(pose) ? 'walk' : 'idle'}`); mixer.clipAction(clip).play(); mixer.setTime(clip.duration * (pose === 'walk2' ? .62 : /walk/.test(pose) ? .12 : .1 + ci * .2));
      const legs = (th, ca, sp = 0) => { for (const [s, k] of [['L', 1], ['R', -1]]) { turn(s + ' Thigh', X, th + k * .08); turn(s + ' Thigh', Y, k * sp); turn(s + ' Calf', X, ca - k * .1); } };
      if (pose === 'chair') { legs(-1.45, 1.45); turn('Spine', X, .12); for (const s of ['L', 'R']) { turn(s + ' UpperArm', X, -.5); turn(s + ' Forearm', X, -.9); } }
      if (pose === 'sit') { legs(-2.0, 1.55, .25); turn('Spine', X, .15); for (const s of ['L', 'R']) { turn(s + ' UpperArm', X, -.75); turn(s + ' Forearm', X, -.45); } }
      if (pose === 'lounge') { legs(-1.75, .55, .1); turn('Spine', X, -.38); for (const s of ['L', 'R']) turn(s + ' UpperArm', X, .55); }
      scene.updateMatrixWorld(true); const parts = [], v = new THREE.Vector3(); let low = 1e9;
      skins.forEach((s, k) => { s.skeleton.update(); const src = s.geometry, n = src.attributes.position.count, P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { s.getVertexPosition(i, v).applyMatrix4(s.matrixWorld); P.set([v.x, v.y, v.z], i * 3); low = Math.min(low, v.y); } parts.push([thin(P, src, .098), thin(P, src, .18)]); });
      const lift = pose === 'sit' || pose === 'lounge' ? low + .04 : low;
      (out[pose] ??= []).push(parts.map((gs, k) => { for (const g of gs) { g.translate(0, -lift, 0); g.userData.shared = true; } return { geometry: gs, material: mats[k] }; }));
    }
  }));
  return out;
}
/** Vertex clustering that keeps texture seams. */
function thin(P, src, c) {
  const uv = src.attributes.uv, idx = src.index, map = new Map(), re = new Uint32Array(P.length / 3), sum = [], T = [];
  for (let i = 0; i < re.length; i++) { const f = P[i * 3 + 1] > 1.45 ? .68 : 1, key = `${Math.floor(P[i * 3] / c / f)},${Math.floor(P[i * 3 + 1] / c / f)},${Math.floor(P[i * 3 + 2] / c / f)},${Math.floor(uv.getX(i) * 12)},${Math.floor(uv.getY(i) * 12)}`; let q = map.get(key); if (q === undefined) { q = sum.length; map.set(key, q); sum.push([0, 0, 0, 0]); T.push(uv.getX(i), uv.getY(i)); } re[i] = q; const s = sum[q]; s[0] += P[i * 3]; s[1] += P[i * 3 + 1]; s[2] += P[i * 3 + 2]; s[3]++; }
  const I = [], N = new Float32Array(sum.length * 3), weld = new Map(); for (let t = 0; t < idx.count; t += 3) { const a = re[idx.getX(t)], b = re[idx.getX(t + 1)], d = re[idx.getX(t + 2)]; if (a !== b && b !== d && a !== d) I.push(a, b, d); }
  const O = new Float32Array(sum.length * 3); sum.forEach((s, i) => O.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], i * 3));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(O, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
  // average normals across seams
  const n = g.attributes.normal; for (let i = 0; i < sum.length; i++) { const key = `${Math.round(O[i * 3] / c)},${Math.round(O[i * 3 + 1] / c)},${Math.round(O[i * 3 + 2] / c)}`; const w = weld.get(key) || [0, 0, 0]; w[0] += n.getX(i); w[1] += n.getY(i); w[2] += n.getZ(i); weld.set(key, w); }
  for (let i = 0; i < sum.length; i++) { const w = weld.get(`${Math.round(O[i * 3] / c)},${Math.round(O[i * 3 + 1] / c)},${Math.round(O[i * 3 + 2] / c)}`), l = Math.hypot(...w) || 1; N.set(w.map(q => q / l), i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}
export class Crowd {
  constructor(figures) { this.f = figures; this.m = new Map(); this.k = 0; }
  add(pose, x, y, z, yaw, who) { if (!this.f) return; const set = this.f[pose]; const i = (who ?? this.k++) % set.length, key = pose + i; let e = this.m.get(key); if (!e) this.m.set(key, e = { parts: set[i], m: [] }); const c = Math.cos(yaw), s = Math.sin(yaw), h = .92 + .12 * ((this.k * .37) % 1); e.m.push(c * h, 0, -s * h, 0, 0, h, 0, 0, s * h, 0, c * h, 0, x, y, z, 1); }
  meshes(lod = 0) { const o = []; for (const { parts, m } of this.m.values()) { const matrices = new Float32Array(m); for (const p of parts) o.push({ geometry: p.geometry[lod ? 1 : 0], material: p.material, matrices, cast: !lod, receive: true }); } return o; }
}
export { Z };
