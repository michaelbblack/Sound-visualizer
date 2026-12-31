// Garden district, bays 24-26: a faceted bronze and concrete ravine round a hanging
// park, after the published interior views. Replaces the ordinary builders there.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { BAY } from '../config.js';
import { solidMat, loadTextures } from './hero-garden-kit.js';
import { plants, Field } from './hero-garden-plants.js';
import { fallMat, mistMat, veilMat, waterMat, loadWater } from './hero-garden-fx.js';
import { Site } from './hero-garden-parts.js';
import { fill, lookout, ground, solidAt, streamZ, FALL, POOL_Z, LOOK, BELVEDERE } from './hero-garden-plan.js';

/** Places to stand. y is the floor; yaw 180 looks back towards the sea. */
export const views = [
  { id: 'garden', name: 'Hanging garden', X: 3593.2, y: BELVEDERE.y, z: -16.6, yaw: 150, pitch: 9, hour: 11, fov: 62 },
  { id: 'garden-forest', name: 'Forest floor from the lookout', X: LOOK.X0 + .7, y: LOOK.y, z: LOOK.z0 + 2, yaw: 187, pitch: 3, hour: 12.6, fov: 74 },
];

const folkMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 }), 'hg-folk', {
  vPars: 'varying float vFy;', vertex: 'vFy=position.y; if(distance((modelMatrix*instanceMatrix[3]).xyz,cameraPosition)<15.) transformed*=0.;', fPars: 'varying float vFy;', color: 'if(vFy>1.5) diffuseColor.rgb=mix(vec3(.30,.19,.13),vec3(.03,.025,.02),step(1.66,vFy)); else if(vFy<.82) diffuseColor.rgb=mix(diffuseColor.rgb*.35,vec3(.06,.06,.075),.6);' });
/** a small standing or walking figure for the middle distance, about 150 triangles */
function figure() {
  const g = [], part = (r0, r1, h, x, y, z, sx = 1, sz = 1, rx = 0) => { const c = new THREE.CylinderGeometry(r1, r0, h, 5, 1); c.scale(sx, 1, sz); c.rotateX(rx); c.translate(x, y, z); g.push(c); };
  part(.055, .085, .84, -.09, .42, .10, 1, 1, -.22); part(.055, .085, .84, .09, .42, -.10, 1, 1, .22); part(.15, .20, .62, 0, 1.13, 0, 1, .62); part(.035, .05, .58, -.25, 1.14, -.05, 1, 1, .15); part(.035, .05, .58, .25, 1.14, .05, 1, 1, -.15);
  const h = new THREE.SphereGeometry(.105, 6, 4); h.scale(.9, 1.15, 1); h.translate(0, 1.62, 0); g.push(h); let n = 0, m = 0; for (const c of g) { n += c.attributes.position.count; m += c.index.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint16Array(m); let a = 0, b = 0; for (const c of g) { P.set(c.attributes.position.array, a * 3); N.set(c.attributes.normal.array, a * 3); for (let i = 0; i < c.index.count; i++) I[b++] = c.index.array[i] + a; a += c.attributes.position.count; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); o.userData.shared = true; return o;
}
const WEAR = [[.62, .28, .07], [.50, .48, .44], [.10, .12, .17], [.30, .07, .06], [.55, .52, .47], [.08, .08, .08], [.16, .23, .24], [.42, .33, .20], [.60, .58, .55]];

function stream(S) {
  const P = [], N = [], I = [], ox = S.core, quad = (a, b, c, d) => { const n = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) N.push(0, 1, 0); I.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let x = S.X0; x < S.X1; x += 5) { const z0 = streamZ(x), z1 = streamZ(x + 5); quad([x - ox, .06, z0 + 2.5], [x + 5 - ox, .06, z1 + 2.5], [x + 5 - ox, .06, z1 - 2.5], [x - ox, .06, z0 - 2.5]); }
  if (S.has(FALL.X)) for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832, b = (i + 1) / 20 * 6.2832, q = t => [FALL.X - ox + Math.cos(t) * 14.5, .08, POOL_Z + Math.sin(t) * 11.6], c = [FALL.X - ox, .08, POOL_Z]; quad(c, q(b), q(a), c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); g.computeBoundingSphere(); return { geometry: g, material: waterMat, cast: false };
}

export async function create(ctx) {
  loadTextures(); loadWater(); const kit = await plants(ctx), body = figure(), mats = { solid: solidMat, fall: fallMat, mist: mistMat, veil: veilMat };
  ctx.chunks.extraGround.push(ground); ctx.chunks.extraSolid.push(solidAt);
  const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const field = new Field(ctx, kit), memo = new Map();
  function* make(i, lod) {
    const S = new Site(i, lod, kit); yield* fill(S); if (i === 26) lookout(S); yield;
    if (lod === 0) field.set(i, S.p); const meshes = S.meshes(mats); if (lod < 3) meshes.push(stream(S));
    if (lod < 2 && S.folk.length) { const M = new Float32Array(S.folk.length * 16), C = new Float32Array(S.folk.length * 3); S.folk.forEach(([x, y, z, yaw], k) => { m.compose(p.set(x - S.core, y, z), q.setFromEuler(e.set(0, yaw, 0)), s.setScalar(.93 + (k * 37 % 11) / 80)); M.set(m.elements, k * 16); C.set(WEAR[(k * 7 + (k >> 3)) % WEAR.length], k * 3); }); meshes.push({ geometry: body, material: folkMat, matrices: M, colors: C, cast: lod === 0 }); }
    return { meshes, walk: S.walk, solid: S.solid };
  }
  // Each bay is worked out once. The plants of a bay come with its finest version, so
  // that is prepared ahead, one piece at a time, while the visitor is still some way off.
  const jobs = new Map(), job = id => { if (!jobs.has(id)) jobs.set(id, make(Math.floor(id / 10), id % 10)); return jobs.get(id); };
  const advance = (id, ms) => { if (memo.has(id)) return true; const g = job(id), t = performance.now(); for (;;) { const o = g.next(); if (o.done) { memo.set(id, o.value); jobs.delete(id); return true; } if (performance.now() - t > ms) return false; } };
  const part = (i, lod) => { const id = i * 10 + lod; advance(id, 1e9); return memo.get(id); };
  const buildBay = (i, lod) => i < 24 || i > 26 ? null : part(i, lod);
  const queue = [25, 26, 24].flatMap(i => [i * 10, i * 10 + 1]); let peopled = false;
  function update(dt) {
    const pl = ctx.player, d = Math.abs(pl.X - 3500); if (d > 2600) { field.group.visible = false; return; }
    if (queue.length && d < 2200) { if (ctx.shot) { if (d < 900) for (const id of queue.splice(0)) if (id % 10 === 0) advance(id, 1e9); } else if (advance(queue[0], 3)) queue.shift(); }
    field.update(pl.X, pl.y + pl.eye, pl.z);
    const crowd = ctx.systems.people; if (!peopled && crowd?.addArea) { peopled = true; crowd.addArea({ X0: 3518, X1: 3622, z0: -70, z1: -46, y: 400, count: 26 }); crowd.addArea({ X0: 3560, X1: 3580, z0: 23, z1: 27, y: 416.1, count: 4 }); }
  }
  return { name: 'hero-garden', heroes: ['garden'], buildBay, update, field };
}
