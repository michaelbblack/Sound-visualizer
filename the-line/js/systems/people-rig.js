// Crowd characters prepared for instancing. At load every rigged figure is merged
// into one geometry with one texture atlas, its clips are baked to a shared
// bone-matrix texture, two thinned copies are made for the middle distances (the
// coarser one also casts every shadow), and an 8-angle sprite atlas is rendered
// for the far field.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { glb } from '../core/assets.js';

// [file, sex, share of the crowd, garment tints, length of step (1 = as captured)]
const WHITE = [1, 1, 1];
// multiplied into dark photographed cloth, so mostly above 1; the shader caps the result at white cotton
const BLUE = [.8, 1.05, 1.6], SAND = [1.7, 1.42, 1.05], ROSE = [1.75, 1.05, .9], SAGE = [1.05, 1.35, .95], SLATE = [.62, .66, .75], TEAL = [.7, 1.55, 1.5], PALE = [2.3, 2.25, 2.1];
const CAST = [
  ['Female_Adult_02', 'f', 1.2, [WHITE, BLUE, SAND, SLATE, TEAL, PALE]],
  ['Female_Adult_06', 'f', 1.5, [WHITE, BLUE, ROSE, SAND, SAGE, PALE]],
  ['Female_Adult_10', 'f', .7, [WHITE, [2.6, 1.3, 1.5], [1.3, 1.9, 2.8], [2.2, 1.9, 1.4], [3.4, 3.2, 2.9], [1.6, 2.2, 1.7]], .62],   // abaya: short steps
  ['Female_Adult_11', 'f', 1.3, [WHITE, BLUE, ROSE, SAGE, PALE, TEAL]],
  ['Male_Adult_02', 'm', 1.3, [WHITE, BLUE, SAGE, SLATE, SAND, PALE]],
  ['Male_Adult_08', 'm', 1.4, [WHITE, ROSE, SLATE, TEAL, PALE]],
  ['Male_Adult_12', 'm', 1, [WHITE, SLATE, SAND, BLUE, PALE]],
  ['Male_Adult_15', 'm', 1.1, [WHITE, [.82, .86, .95], [.95, .9, .8]]],
  ['Male_Adult_19', 'm', .75, [WHITE, [.94, .92, .86], [.82, .85, .92], [.8, .72, .6]]],
];
export const WALK_FRAMES = 32, IDLE_FRAMES = 64;
const ROWS = WALK_FRAMES + IDLE_FRAMES + 2;               // + leaning and sitting poses
export const CLIP = { walk: 0, idle: WALK_FRAMES, lean: WALK_FRAMES + IDLE_FRAMES, sit: WALK_FRAMES + IDLE_FRAMES + 1 };
export const STRIDE = { m: 1.187, f: 1.412 };             // metres per walk cycle
export const IDLE_TIME = { m: 2.708, f: 2.667 };
const BONES = 80, TEXW = BONES * 3;

const SKIN_PARS = /* glsl */`
attribute vec4 aBone, aWeight; attribute float aCloth;
attribute vec4 iAnim;    // frame row A, frame row B, blend, fade
attribute vec3 iTint;
uniform highp sampler2D tBones;
varying float vFade; varying vec3 vTint;
vec4 lnR0, lnR1, lnR2;
void lnAdd(float bone, float w, float row){
  if(w<=0.) return; ivec2 p=ivec2(int(bone)*3, int(row));
  lnR0+=w*texelFetch(tBones,p,0); lnR1+=w*texelFetch(tBones,p+ivec2(1,0),0); lnR2+=w*texelFetch(tBones,p+ivec2(2,0),0); }
void lnSkin(){
  lnR0=vec4(0.); lnR1=vec4(0.); lnR2=vec4(0.);
  float wb=iAnim.z;
  for(int i=0;i<4;i++){ lnAdd(aBone[i], aWeight[i]*(1.-wb), iAnim.x); lnAdd(aBone[i], aWeight[i]*wb, iAnim.y); }
  vFade=iAnim.w; vTint=mix(vec3(1.),iTint,aCloth); }
`;
const DITHER = /* glsl */`
  if(vFade<.999 && vFade <= fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;`;
const POSITION = /* glsl */`
  { vec4 p4=vec4(transformed,1.); transformed=vec3(dot(lnR0,p4),dot(lnR1,p4),dot(lnR2,p4)); }`;

function skinned(mat, key, uniforms, lit) {
  patch(mat, key, {
    uniforms, vPars: SKIN_PARS,
    vertex: (lit ? '' : 'lnSkin();') + POSITION,
    fPars: 'varying float vFade; varying vec3 vTint;',
    color: 'diffuseColor.rgb = min(diffuseColor.rgb * vTint, max(diffuseColor.rgb, vec3(.78)));' + DITHER,
  });
  if (lit) {
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => {
      base(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\n lnSkin(); objectNormal=normalize(vec3(dot(lnR0.xyz,objectNormal),dot(lnR1.xyz,objectNormal),dot(lnR2.xyz,objectNormal)));');
    };
  }
  return mat;
}

/* ---------- loading and merging ---------- */

function atlasOf(meshes) {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  meshes.forEach((m, i) => { const img = m.material.map?.image; if (img) g.drawImage(img, (i % 2) * 512, (i >> 1) * 512, 512, 512); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function merge(meshes, bones) {
  let nv = 0, ni = 0; for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), bone = new Uint8Array(nv * 4), wgt = new Float32Array(nv * 4), cloth = new Float32Array(nv), quad = new Uint8Array(nv), idx = new Uint32Array(ni);
  const bare = /Head|Neck|Hand|Finger|Eye|Jaw|Lip|Mouth|Cheek|Nose|brow|Masseter|Caninus|Tongue|Toe|Foot/;
  const v = new THREE.Vector3(), n3 = new THREE.Matrix3();
  let o = 0, oi = 0;
  meshes.forEach((m, q) => {
    const g = m.geometry, a = g.attributes, count = a.position.count; n3.getNormalMatrix(m.bindMatrix);
    for (let i = 0; i < count; i++) {
      const k = o + i;
      v.fromBufferAttribute(a.position, i).applyMatrix4(m.bindMatrix).toArray(pos, k * 3);
      v.fromBufferAttribute(a.normal, i).applyMatrix3(n3).normalize().toArray(nor, k * 3);
      const u = a.uv.getX(i), w = a.uv.getY(i), wrap = x => x < 0 || x > 1 ? x - Math.floor(x) : x;
      uv[k * 2] = (wrap(u) * .996 + .002 + (q % 2)) / 2; uv[k * 2 + 1] = (wrap(w) * .996 + .002 + (q >> 1)) / 2; quad[k] = q;
      let top = 0, tw = -1;
      for (let j = 0; j < 4; j++) {
        const b = bones.indexOf(m.skeleton.bones[a.skinIndex.getComponent(i, j)]), x = a.skinWeight.getComponent(i, j);
        bone[k * 4 + j] = Math.max(0, b); wgt[k * 4 + j] = x; if (x > tw) { tw = x; top = Math.max(0, b); }
      }
      // tint only the clothes: not the head texture, not hands, feet or face
      cloth[k] = q === 0 && !bare.test(bones[top].name) ? 1 : 0;
    }
    const src = g.index; for (let i = 0; i < src.count; i++) idx[oi + i] = o + src.getX(i);
    o += count; oi += src.count;
  });
  return { pos, nor, uv, bone, wgt, cloth, quad, idx };
}

function geometryOf(d) {
  const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(a, s));
  A('position', d.pos, 3); A('normal', d.nor, 3); A('uv', d.uv, 2); A('aBone', d.bone, 4); A('aWeight', d.wgt, 4); A('aCloth', d.cloth, 1);
  g.setIndex(new THREE.BufferAttribute(d.idx, 1)); return g;
}

/** Vertex clustering: cells of side `cell`, never merging across bones, textures or distant uv. */
function decimate(d, cell, group, tex = 10) {
  const map = new Map(), remap = new Uint32Array(d.pos.length / 3), rep = [], sum = [];
  for (let i = 0; i < remap.length; i++) {
    let b = 0; for (let j = 1; j < 4; j++) if (d.wgt[i * 4 + j] > d.wgt[i * 4 + b]) b = j;
    const key = `${Math.floor(d.pos[i * 3] / cell)},${Math.floor(d.pos[i * 3 + 1] / cell)},${Math.floor(d.pos[i * 3 + 2] / cell)},${group[d.bone[i * 4 + b]]},${d.quad[i]},${Math.floor(d.uv[i * 2] * tex)},${Math.floor(d.uv[i * 2 + 1] * tex)}`;
    let k = map.get(key);
    if (k === undefined) { k = rep.length; map.set(key, k); rep.push(i); sum.push([0, 0, 0, 0]); }
    remap[i] = k; const s = sum[k]; s[0] += d.pos[i * 3]; s[1] += d.pos[i * 3 + 1]; s[2] += d.pos[i * 3 + 2]; s[3]++;
  }
  const pick = (src, n) => { const out = new src.constructor(rep.length * n); rep.forEach((i, k) => { for (let j = 0; j < n; j++) out[k * n + j] = src[i * n + j]; }); return out; };
  const pos = new Float32Array(rep.length * 3); sum.forEach((s, k) => pos.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], k * 3));
  const idx = [];
  for (let t = 0; t < d.idx.length; t += 3) { const a = remap[d.idx[t]], b = remap[d.idx[t + 1]], c = remap[d.idx[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  return { pos, nor: pick(d.nor, 3), uv: pick(d.uv, 2), bone: pick(d.bone, 4), wgt: pick(d.wgt, 4), cloth: pick(d.cloth, 1), quad: pick(d.quad, 1), idx: new Uint32Array(idx) };
}

/* ---------- animation baking ---------- */

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
/** Turn a bone about a model-space axis, on top of the sampled pose. */
function turn(root, bones, name, axis, angle) {
  const b = bones.find(x => x.name === name || x.name === name.replace(/ /g, '_')); if (!b) return;
  root.updateMatrixWorld(true);
  b.getWorldQuaternion(qa); b.parent.getWorldQuaternion(qb);
  b.quaternion.copy(qb.invert().multiply(qr.setFromAxisAngle(axis, angle)).multiply(qa));
}
function leanPose(root, bones) {
  turn(root, bones, 'Bip01 Spine', X, .17); turn(root, bones, 'Bip01 Spine1', X, .16); turn(root, bones, 'Bip01 Neck', X, -.16);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    turn(root, bones, `Bip01 ${s} UpperArm`, X, -.95);
    turn(root, bones, `Bip01 ${s} Forearm`, X, -.45); turn(root, bones, `Bip01 ${s} Forearm`, Y, -.75 * k);
  }
}

function sitPose(root, bones) {
  turn(root, bones, 'Bip01 Spine', X, .12); turn(root, bones, 'Bip01 Neck', X, -.10);
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    turn(root, bones, `Bip01 ${s} Thigh`, X, -1.48); turn(root, bones, `Bip01 ${s} Calf`, X, 1.36);
    turn(root, bones, `Bip01 ${s} UpperArm`, X, -.42); turn(root, bones, `Bip01 ${s} Forearm`, X, -.55); turn(root, bones, `Bip01 ${s} Forearm`, Y, -.4 * k);
  }
}

function bake(scene, clips, sex, bones, inverses, data, row0, step) {
  const mixer = new THREE.AnimationMixer(scene), m = new THREE.Matrix4();
  const rest = bones.map(b => [b.position.clone(), b.quaternion.clone()]);
  const write = row => {
    scene.updateMatrixWorld(true);
    bones.forEach((b, i) => {
      const e = m.multiplyMatrices(b.matrixWorld, inverses[i]).elements, o = (row * TEXW + i * 3) * 4;
      for (let r = 0; r < 3; r++) data.set([e[r], e[r + 4], e[r + 8], e[r + 12]], o + r * 4);
    });
  };
  const run = (name, frames, offset, after) => {
    bones.forEach((b, i) => { b.position.copy(rest[i][0]); b.quaternion.copy(rest[i][1]); });
    mixer.stopAllAction(); const clip = clips.find(c => c.name === `${sex}_${name}`); mixer.clipAction(clip).play();
    for (let f = 0; f < frames; f++) { mixer.setTime(clip.duration * f / frames); after?.(); write(row0 + offset + f); }
  };
  const legs = step < 1 ? bones.map((b, i) => [b, rest[i][1]]).filter(([b]) => /Thigh|Calf|Foot/.test(b.name)) : [];
  run('walk', WALK_FRAMES, CLIP.walk, () => { for (const [b, q] of legs) b.quaternion.slerpQuaternions(q, qa.copy(b.quaternion), step); }); run('idle', IDLE_FRAMES, CLIP.idle); run('idle', 1, CLIP.lean, () => leanPose(scene, bones)); run('idle', 1, CLIP.sit, () => sitPose(scene, bones));
}

/** Height of the lowest point of the figure over `frames` rows, to stand feet on the floor. */
function footLevel(d, data, row0, frames = WALK_FRAMES) {
  let low = 1e9; const n = d.pos.length / 3;
  const feet = []; for (let i = 0; i < n; i++) if (d.pos[i * 3 + 1] < .2 || i % 7 === 0) feet.push(i);
  for (let f = 0; f < frames; f += 2) for (const i of feet) {
    let y = 0;
    for (let j = 0; j < 4; j++) { const w = d.wgt[i * 4 + j]; if (!w) continue; const o = ((row0 + f) * TEXW + d.bone[i * 4 + j] * 3 + 1) * 4; y += w * (data[o] * d.pos[i * 3] + data[o + 1] * d.pos[i * 3 + 1] + data[o + 2] * d.pos[i * 3 + 2] + data[o + 3]); }
    if (y < low) low = y;
  }
  return low;
}

/* ---------- sprite atlas ---------- */

export const SPRITE = { cols: 32, rows: 14, poses: 6, angles: 8, w: 1.15, h: 2.1, cw: 64, ch: 128 };

function sprites(renderer, chars, bonesTex) {
  const { cols, rows, poses, angles, w, h, cw, ch } = SPRITE;
  const rt = new THREE.WebGLRenderTarget(cols * cw, rows * ch, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.generateMipmaps = true; rt.texture.anisotropy = 4;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, .1, 20);
  const tilt = .12; cam.position.set(0, h / 2 - .05 + Math.sin(tilt) * 6, Math.cos(tilt) * 6); cam.lookAt(0, h / 2 - .05, 0);
  const old = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
  rt.scissorTest = false; renderer.setRenderTarget(rt); renderer.clear();
  chars.forEach((c, ci) => {
    const geo = c.near.clone();
    const anim = new Float32Array(4), tint = new Float32Array([1, 1, 1]);
    geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(anim, 4)); geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3));
    const mat = skinned(new THREE.MeshBasicMaterial({ map: c.map, alphaTest: .35, side: THREE.DoubleSide, fog: false }), 'ppl-sprite', { tBones: { value: bonesTex } }, false);
    const mesh = new THREE.InstancedMesh(geo, mat, 1); mesh.frustumCulled = false; const lift = new THREE.Matrix4(); scene.add(mesh);
    for (let p = 0; p < poses; p++) for (let a = 0; a < angles; a++) {
      const cell = ci * poses * angles + p * angles + a, x = (cell % cols) * cw, y = Math.floor(cell / cols) * ch;
      anim[0] = anim[1] = c.row + (p < 4 ? CLIP.walk + p * WALK_FRAMES / 4 : p < 5 ? CLIP.idle : CLIP.sit); anim[2] = 0; anim[3] = 1; geo.attributes.iAnim.needsUpdate = true;
      // angle a: the viewer is a*45 degrees round from the figure's front, towards its left
      mesh.rotation.y = -a * Math.PI / 4; mesh.setMatrixAt(0, lift.makeTranslation(0, p < 5 ? -c.foot : -c.seat, 0)); mesh.instanceMatrix.needsUpdate = true; mesh.updateMatrixWorld();
      rt.viewport.set(x, y, cw, ch); rt.scissor.set(x, y, cw, ch); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(scene, cam);
    }
    scene.remove(mesh); mat.dispose(); geo.dispose();
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height);
  renderer.setRenderTarget(old); renderer.setClearColor(col, alpha); renderer.autoClear = auto;
  return rt.texture;
}

/* ---------- public ---------- */

export async function loadCast(ctx) {
  const [anims, ...files] = await Promise.all([glb('people/anims.glb'), ...CAST.map(c => glb(`people/${c[0]}.glb`))]);
  const data = new Float32Array(TEXW * ROWS * CAST.length * 4);
  const chars = CAST.map(([name, sex, share, tints, step = 1], ci) => {
    const scene = files[ci].scene, meshes = [];
    scene.updateMatrixWorld(true); scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    const skel = meshes[0].skeleton, bones = skel.bones.slice(0, BONES);
    const data2 = merge(meshes, bones), row = ci * ROWS;
    bake(scene, anims.animations, sex, bones, skel.boneInverses, data, row, step);
    const map = atlasOf(meshes);
    for (const m of meshes) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    // fingers move with the hand and face bones with the head at this distance
    const group = bones.map((b, i) => { let n = b; while (/Finger|Nub|Eye|Jaw|Lip|Mouth|Cheek|Nose|brow|Masseter|Caninus|Tongue|Toe/.test(n.name) && n.parent?.isBone) n = n.parent; return bones.indexOf(n) < 0 ? i : bones.indexOf(n); });
    const mid = decimate(data2, .034, group), low = decimate(data2, .085, group, 5);
    return { name, sex, share, tints, row, map, stride: STRIDE[sex] * step, idle: IDLE_TIME[sex], foot: footLevel(data2, data, row), seat: footLevel(data2, data, row + CLIP.sit, 1), near: geometryOf(data2), mid: geometryOf(mid), low: geometryOf(low), caster: geometryOf(low), tris: [data2, mid, low].map(d => d.idx.length / 3) };
  });
  const bonesTex = new THREE.DataTexture(data, TEXW, ROWS * CAST.length, THREE.RGBAFormat, THREE.FloatType);
  bonesTex.needsUpdate = true;
  const uniforms = { tBones: { value: bonesTex } };
  for (const c of chars) {
    c.material = skinned(new THREE.MeshStandardMaterial({ map: c.map, roughness: .82, metalness: 0, alphaTest: .35, side: THREE.DoubleSide }), 'ppl-skin', uniforms, true);
    c.depth = skinned(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: c.map, alphaTest: .35 }), 'ppl-depth', uniforms, false);
  }
  return { chars, sprite: sprites(ctx.renderer, chars, bonesTex) };
}
