// Garden district, bays 24-26: THE BASINS.
//
// Idea. The canyon here is a chain of round rooms. Six fluted stems, 3.8 m thick, stand in the forest
// and rise 500 m to the roof. Each carries shallow round gardens, 16 to 36 m across, set off centre
// and at irregular heights like leaves on a stalk. At every street a large basin is the crossing:
// a visitor walks from the deck on to a ring path under trees or round a pool, then up a curved
// bridge to a quieter basin seven metres higher. The rest are out of reach and belong to the birds.
// Forms. Circles against the straight lines of the city. The walls answer the basins: every terrace
// is one long curve that draws back round a stem and swells out between two, so the rooms read from
// the street, from below and from the roof. A basin is a trumpet: radial timber gills run from the
// stem to a thin glazed rim, and most people know it from underneath, lit from its neck.
// Water. One supply rises in each stem and comes down in steps: every basin overflows along a
// short part of its rim, as a curtain, into the basin or forest pool below it. No single great fall.
// Materials. Warm board-marked concrete for stems and terraces, oiled timber for everything seen
// from below, celadon glaze on every rim and column foot, dark leaves, a few drifts of red and amber.
// Light. Mirror wheels on top of the stems send sun down in patches; basins shade what lies under
// them, so bright rims stand over dark undersides, warm lamps at each neck against cool canyon air.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { BAY } from '../config.js';
import { solidMat, loadTextures } from './hero-garden-kit.js';
import { plants, Field } from './hero-garden-plants.js';
import { fallMat, mistMat, veilMat, waterMat, loadWater } from './hero-garden-fx.js';
import { Site } from './hero-garden-parts.js';
import { ground, solidAt, streamZ, shade, BASINS, CANOPY } from './hero-garden-plan.js';
import { fill } from './hero-garden-build.js';

/** Places to stand. y is the floor; yaw 180 looks back towards the sea. */
export const views = [
  { id: 'garden', name: 'The upper basins', X: 3512, y: 400, z: -31, yaw: 26, pitch: 7, hour: 11, fov: 66 },
  { id: 'garden-crossing', name: 'On the bridge between two basins', X: 3573, y: 305.8, z: 2.2, yaw: 170, pitch: 4, hour: 14, fov: 74 },
  { id: 'garden-canopy', name: 'Basin over the forest', X: CANOPY.X - 9.6, y: CANOPY.y, z: CANOPY.z + 4.6, yaw: 200, pitch: 12, hour: 13, fov: 72 },
  { id: 'garden-dusk', name: 'Third street at dusk', X: 3521, y: 300, z: 33, yaw: -18, pitch: 8, hour: 17.8, fov: 70 },
];

const folkMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 }), 'hg-folk', {
  vPars: 'varying float vFy;', vertex: 'vFy=position.y; if(distance((modelMatrix*instanceMatrix[3]).xyz,cameraPosition)<15.) transformed*=0.;', fPars: 'varying float vFy;', color: 'if(vFy>1.5) diffuseColor.rgb=mix(vec3(.30,.19,.13),vec3(.03,.025,.02),step(1.66,vFy)); else if(vFy<.82) diffuseColor.rgb=mix(diffuseColor.rgb*.35,vec3(.06,.06,.075),.6);' });
/**
 * What stops the sun, in a few plain boxes and discs: the building behind the streets, the decks and the
 * basins of the lower levels, whose detailed meshes are left out of the shadow maps. Never seen itself.
 */
const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
function blockers() {
  const g = [], box = (y0, y1, z0, z1) => { const c = new THREE.BoxGeometry(420, y1 - y0, z1 - z0); c.translate(0, (y0 + y1) / 2, (z0 + z1) / 2); g.push(c); };
  for (const s of [-1, 1]) { box(-1, 499, Math.min(s * 47, s * 96), Math.max(s * 47, s * 96)); for (let k = 1; k <= 4; k++) box(k * 100 - 15, k * 100 - 1.5, Math.min(s * 26.6, s * 46), Math.max(s * 26.6, s * 46)); }
  for (const b of BASINS) if (b.y < 384) { const c = new THREE.CylinderGeometry(b.R, b.R * .4, 2.5, 18, 1); c.translate(b.X - 3500, b.y - 2.2, b.z); g.push(c); }
  const o = new THREE.Mesh(joined(g), hidden); o.castShadow = true; o.raycast = () => {}; return o;
}
const joined = g => { let n = 0, m = 0; for (const c of g) { n += c.attributes.position.count; m += c.index.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint16Array(m); let a = 0, b = 0; for (const c of g) { P.set(c.attributes.position.array, a * 3); N.set(c.attributes.normal.array, a * 3); for (let i = 0; i < c.index.count; i++) I[b++] = c.index.array[i] + a; a += c.attributes.position.count; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o; };
/** a small standing or walking figure for the middle distance: about 150 triangles, or 50 when `plain` */
function figure(plain) {
  const g = [], part = (r0, r1, h, x, y, z, sx = 1, sz = 1, rx = 0) => { const c = new THREE.CylinderGeometry(r1, r0, h, plain ? 3 : 5, 1, plain); c.scale(sx, 1, sz); c.rotateX(rx); c.translate(x, y, z); g.push(c); };
  part(.055, .085, .84, -.09, .42, .10, 1, 1, -.22); part(.055, .085, .84, .09, .42, -.10, 1, 1, .22); part(.15, .20, .62, 0, 1.13, 0, 1, .62); if (!plain) { part(.035, .05, .58, -.25, 1.14, -.05, 1, 1, .15); part(.035, .05, .58, .25, 1.14, .05, 1, 1, -.15); }
  const h = new THREE.SphereGeometry(.105, plain ? 4 : 6, plain ? 3 : 4); h.scale(.9, 1.15, 1); h.translate(0, 1.62, 0); g.push(h); return joined(g);
}
const WEAR = [[.62, .28, .07], [.50, .48, .44], [.10, .12, .17], [.30, .07, .06], [.55, .52, .47], [.08, .08, .08], [.16, .23, .24], [.42, .33, .20], [.60, .58, .55]];

/** Everyone in the district who is too far off for the animated crowd (systems/people.js), refilled as the visitor moves. */
class Folk {
  constructor(ctx) { this.ctx = ctx; this.all = []; this.at = [1e9, 0, 0]; this.group = new THREE.Group(); ctx.scene.add(this.group); this.m = [0, 1].map(k => { const o = new THREE.InstancedMesh(figure(k), folkMat, [220, 420][k]); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(o.count * 3), 3); o.frustumCulled = false; o.castShadow = !k; o.receiveShadow = true; o.raycast = () => {}; o.count = 0; if (!k) { o.onBeforeShadow = (_r, _o, _c, cam) => { if (cam.right > 60) o.count = 0; }; o.onAfterShadow = () => { o.count = this.near; }; } this.group.add(o); return o; }); }
  set(i, list) { this.all.push(...list.map(([X, y, z, yaw], k) => ({ X, y, z, yaw, k }))); this.at[0] = 1e9; }
  update(X, y, z) {
    this.group.position.x = this.ctx.rx(3500); if (Math.hypot(X - this.at[0], y - this.at[1], z - this.at[2]) < 6) return; this.at = [X, y, z]; const n = [0, 0], cap = [220, 420];
    for (const p of this.all) { const d = Math.hypot(p.X - X, p.y - y, p.z - z), t = d < 48 ? 0 : 1; if (d > 190 || n[t] >= cap[t]) continue; const o = this.m[t], j = n[t]++; tm.compose(tp.set(p.X - 3500, p.y, p.z), tq.setFromEuler(te.set(0, p.yaw, 0)), ts.setScalar(.93 + (p.k * 37 % 11) / 80)); tm.toArray(o.instanceMatrix.array, j * 16); o.instanceColor.array.set(WEAR[(p.k * 7 + (p.k >> 3)) % WEAR.length], j * 3); }
    this.near = n[0]; this.m.forEach((o, t) => { o.count = n[t]; o.visible = n[t] > 0; o.instanceMatrix.needsUpdate = o.instanceColor.needsUpdate = true; });
  }
}
const tm = new THREE.Matrix4(), te = new THREE.Euler(), tq = new THREE.Quaternion(), tp = new THREE.Vector3(), ts = new THREE.Vector3();

function stream(S) {
  const P = [], N = [], I = [], ox = S.core, quad = (a, b, c, d) => { const n = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) N.push(0, 1, 0); I.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let x = S.X0; x < S.X1; x += 5) { const z0 = streamZ(x), z1 = streamZ(x + 5); quad([x - ox, .06, z0 + 2.5], [x + 5 - ox, .06, z1 + 2.5], [x + 5 - ox, .06, z1 - 2.5], [x - ox, .06, z0 - 2.5]); }
  for (const [X, y, z, R, m] of S.pools) for (let i = 0; i < m; i++) { const q = a => [X - ox + Math.cos(a) * R, y, z + Math.sin(a) * R], c = [X - ox, y, z]; quad(c, q((i + 1) / m * 6.2832), q(i / m * 6.2832), c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); g.computeBoundingSphere(); return { geometry: g, material: waterMat, cast: false };
}

export async function create(ctx) {
  loadTextures(); loadWater(); const kit = await plants(ctx), mats = { solid: solidMat, fall: fallMat, mist: mistMat, veil: veilMat };
  ctx.chunks.extraGround.push(ground); ctx.chunks.extraSolid.push(solidAt);
  const folk = new Folk(ctx), picks = []; let dirty = true, px = 1e9, py = 0;
  /** full detail only on the levels and bays round the visitor; the plain version elsewhere */
  function pick(X, y) {
    if (!dirty && Math.abs(X - px) < 4 && Math.abs(y - py) < 4) return; dirty = false; px = X; py = y;
    for (const g of picks) { const p = g.userData.pick, dy = Math.max(p.y0 - y, y - p.y1, 0), dx = Math.max(0, Math.abs(X - p.X) - 70), keep = p.near ? 8 : 0, near = dx < 34 + keep && dy < 12 + keep; if (near !== p.near) { p.near = near; if (near) g.setDrawRange(0, p.full); else g.setDrawRange(p.full, p.all - p.full); } }
  }
  const shades = blockers(); ctx.scene.add(shades); const field = new Field(ctx, kit), memo = new Map();
  function* make(i, lod) {
    const S = new Site(i, lod, kit); yield* fill(S); let coarse = null; if (lod === 0) { S.p.shade(shade); field.set(i, S.p); folk.set(i, S.folk); yield; coarse = new Site(i, 1, kit); yield* fill(coarse); } yield;
    const meshes = yield* S.meshes(mats, shade, coarse); if (lod < 3) meshes.push(stream(S)); for (const m of meshes) if (m.geometry.userData.pick) picks.push(m.geometry); dirty = true;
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
    const pl = ctx.player, d = Math.abs(pl.X - 3500); shades.position.x = ctx.rx(3500); shades.visible = d < 2600; if (d > 2600) { field.group.visible = folk.group.visible = false; return; } folk.group.visible = d < 700;
    if (queue.length && d < 2200) { if (ctx.shot) { if (d < 900) for (const id of queue.splice(0)) if (id % 10 === 0) advance(id, 1e9); } else if (advance(queue[0], 3)) queue.shift(); }
    field.update(pl.X, pl.y + pl.eye, pl.z); folk.update(pl.X, pl.y, pl.z); pick(pl.X, pl.y);
    const crowd = ctx.systems.people; if (!peopled && crowd?.addArea) { peopled = true; for (const b of BASINS) if (b.open) for (const e of [-1, 1]) { const w = (b.R - 3) * .5; crowd.addArea({ X0: b.X - w, X1: b.X + w, z0: b.z + e * (b.R - 3) - .5, z1: b.z + e * (b.R - 3) + .5, y: b.y, count: 5 }); } for (const y of [0, 100, 200, 300, 400]) for (const e of [-1, 1]) crowd.addArea({ X0: 3300, X1: 3700, z0: e * 39 - 3.2, z1: e * 39 + 3.2, y, count: 22 }); }
  }
  return { name: 'hero-garden', heroes: ['garden'], buildBay, update, field };
}
