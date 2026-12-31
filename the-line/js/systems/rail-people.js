// Travellers: Rocketbox figures posed once at load (standing, seated), merged and
// thinned, then instanced on the platforms and in the seats with the railway's own light.
import * as THREE from 'three';
import { glb } from '../core/assets.js';
import { rng } from '../core/rng.js';
import { mat } from './rail-materials.js';

const CAST = [['Female_Adult_02', 'f'], ['Female_Adult_10', 'f'], ['Female_Adult_11', 'f'], ['Male_Adult_08', 'm'], ['Male_Adult_15', 'm'], ['Male_Adult_19', 'm']];
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
function turn(root, bones, name, axis, angle) {
  const b = bones.find(x => x.name === name || x.name === name.replace(/ /g, '_')); if (!b) return;
  root.updateMatrixWorld(true); b.getWorldQuaternion(qa); b.parent.getWorldQuaternion(qb);
  b.quaternion.copy(qb.invert().multiply(qr.setFromAxisAngle(axis, angle)).multiply(qa));
}
function sit(root, bones) {
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    turn(root, bones, `Bip01 ${s} Thigh`, X, -1.50); turn(root, bones, `Bip01 ${s} Calf`, X, 1.42);
    turn(root, bones, `Bip01 ${s} UpperArm`, X, -.42); turn(root, bones, `Bip01 ${s} Forearm`, X, -.95); turn(root, bones, `Bip01 ${s} Forearm`, Y, -.35 * k);
  }
  turn(root, bones, 'Bip01 Spine', X, -.08); turn(root, bones, 'Bip01 Neck', X, .10);
}
/** Freeze the posed meshes into one geometry, clustering vertices into cells of `cell` metres. */
function freeze(meshes, cell, bins = 12) {
  const pos = [], nor = [], uv = [], idx = [], v = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
  meshes.forEach((m, q) => {
    const a = m.geometry.attributes, map = new Map(), re = new Uint32Array(a.position.count), wrap = x => x < 0 || x > 1 ? x - Math.floor(x) : x;
    for (let i = 0; i < re.length; i++) {
      v.fromBufferAttribute(a.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(a.position, i).addScaledVector(w.fromBufferAttribute(a.normal, i), .01 / Math.max(1e-4, m.matrixWorld.getMaxScaleOnAxis())); m.applyBoneTransform(i, n); n.applyMatrix4(m.matrixWorld).sub(v).normalize();
      const U = wrap(a.uv.getX(i)), V = wrap(a.uv.getY(i)), head = v.y > 1.5 ? .55 : 1, c = cell * head;
      const key = `${Math.floor(v.x / c)},${Math.floor(v.y / c)},${Math.floor(v.z / c)},${Math.floor(U * bins)},${Math.floor(V * bins)},${n.z > 0 ? 1 : 0}`;
      let k = map.get(key); if (k === undefined) { k = pos.length / 3; map.set(key, k); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push((U * .996 + .002 + (q % 2)) / 2, (V * .996 + .002 + (q >> 1)) / 2); }
      re[i] = k;
    }
    const src = m.geometry.index; for (let i = 0; i < src.count; i += 3) { const a = re[src.getX(i)], b = re[src.getX(i + 1)], c = re[src.getX(i + 2)]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  });
  let low = 1e9; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]); for (let i = 1; i < pos.length; i += 3) pos[i] -= low;
  const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
  A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('color', new Float32Array(pos.length).fill(1), 3); g.setIndex(idx); return g;
}
export async function loadPeople() {
  const [anims, ...files] = await Promise.all([glb('people/anims.glb'), ...CAST.map(c => glb(`people/${c[0]}.glb`))]);
  return CAST.map(([name, sex], i) => {
    const scene = files[i].scene, meshes = []; scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    const bones = meshes[0].skeleton.bones, mixer = new THREE.AnimationMixer(scene), clip = anims.animations.find(c => c.name === `${sex}_idle`); mixer.clipAction(clip).play();
    const pose = (t, f) => { mixer.setTime(clip.duration * t); f?.(scene, bones); scene.updateMatrixWorld(true); for (const m of meshes) m.skeleton.update(); return { fine: freeze(meshes, .038), plain: freeze(meshes, .11, 8), far: freeze(meshes, .2, 4) }; };
    const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); meshes.forEach((m, k) => { const im = m.material.map?.image; if (im) g.drawImage(im, (k % 2) * 512, (k >> 1) * 512, 512, 512); });
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const out = { name, map: t, stand: pose((i * .37) % 1), sit: pose(.2, sit) };
    for (const m of meshes) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } return out;
  });
}
const CLOSE = 11, MIDDLE = 30;                           // metres: full figures, thinned ones, then a coarse stand-in
/**
 * spots: [{ x, y, z, yaw, sit }]; yaw 0 faces +x, 90 degrees faces +z. Returns a Group of instanced figures.
 * group.focus(x, z), in the group's own axes, gives the figures around the traveller their full detail.
 */
export function crowd(people, spots, zone, seed, copies = null) {
  const g = new THREE.Group(), r = rng(seed, 5), m = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), lists = new Map(), sets = [];
  spots.forEach((s, i) => { const k = (i * 5 + r.int(0, 2)) % people.length, key = k + (s.sit ? 's' : 't'); (lists.get(key) || lists.set(key, []).get(key)).push(s); });
  for (const [key, list] of lists) {
    const who = people[parseInt(key)], n = copies ? copies.length : 1, pose = key.endsWith('s') ? who.sit : who.stand, all = [], make = geo => { const o = new THREE.InstancedMesh(geo, mat('person', zone, who.map), list.length * n); o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; g.add(o); return o; };
    for (const c of copies || [null]) for (const s of list) { const k = r.range(.95, 1.05); m.compose(P.set(s.x, s.y || 0, s.z), q.setFromAxisAngle(Y, Math.PI / 2 - (s.yaw || 0)), S.set(k, k, k)); if (c) m.premultiply(c); all.push(m.clone()); }
    sets.push({ all, fine: make(pose.fine), plain: make(pose.plain), far: make(pose.far) });
  }
  let fx = 1e9, fz = 1e9;
  g.focus = (x, z) => {
    if (Math.abs(x - fx) + Math.abs(z - fz) < 2) return; fx = x; fz = z;
    for (const s of sets) { let a = 0, b = 0, c = 0; for (const t of s.all) { const e = t.elements, d = Math.hypot(e[12] - x, e[14] - z); if (d < CLOSE) s.fine.setMatrixAt(a++, t); else if (d < MIDDLE) s.plain.setMatrixAt(b++, t); else s.far.setMatrixAt(c++, t); }
      s.fine.count = a; s.plain.count = b; s.fine.visible = a > 0; s.plain.visible = b > 0; s.far.count = c; s.far.visible = c > 0; s.far.instanceMatrix.needsUpdate = true; s.fine.instanceMatrix.needsUpdate = s.plain.instanceMatrix.needsUpdate = true; }
  };
  g.focus(0, 0); return g;
}
