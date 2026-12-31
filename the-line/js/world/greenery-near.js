// The fine plants around the visitor. Bays carry only cheap stand-ins; this keeps
// instanced lists of the real thing within a few tens of metres and refreshes them as
// the visitor walks or turns. Shaders cross-fade the tiers by distance, so nothing pops.
import * as THREE from 'three';
import { BAY, BAYS, kindOf } from '../config.js';
import { variantOf, heroOf, HERO_REPLACES } from '../layout.js';
import { EYE } from './greenery-impostor.js';

const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

/**
 * site(v, kind) -> { items: [{ p, x, y, z, yaw, k, sy, col }] }; tiersOf(p) -> [{ key, in0, in1, out0, out1, cast }];
 * proto(key) -> { parts: [{ geometry, material, depthMaterial }] } with materials that understand aFade.
 */
export function createNear(ctx, site, tiersOf, proto) {
  const root = new THREE.Group(); ctx.scene.add(root); root.matrixAutoUpdate = true;
  const pools = new Map(); let bx = NaN, by, bz, byaw, anchor = 0, reach = 0, live = -1;
  function pool(t) {
    let q = pools.get(t.key); if (q) return q;
    q = { t, n: 0, cap: 0, meshes: [] }; pools.set(t.key, q); return q;
  }
  function grow(q, cap) {
    for (const o of q.meshes) { root.remove(o); o.dispose(); }
    const old = q.mat, oldC = q.col; q.cap = cap; q.mat = new Float32Array(cap * 16); q.col = new Float32Array(cap * 3); if (old) { q.mat.set(old); q.col.set(oldC); }
    q.im = new THREE.InstancedBufferAttribute(q.mat, 16); q.ic = new THREE.InstancedBufferAttribute(q.col, 3); q.im.setUsage(THREE.DynamicDrawUsage); q.ic.setUsage(THREE.DynamicDrawUsage);
    q.geo ??= proto(q.t.key).parts.map(p => {
      const g = new THREE.BufferGeometry(); for (const k in p.geometry.attributes) g.setAttribute(k, p.geometry.attributes[k]); g.setIndex(p.geometry.index);
      g.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array([q.t.in0, q.t.in1, q.t.out0, q.t.out1]), 4, false, 1e6)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200); return { g, p };
    });
    q.meshes = q.geo.map(({ g, p }) => {
      const o = new THREE.InstancedMesh(g, p.material, 0); o.instanceMatrix = q.im; o.instanceColor = q.ic; o.customDepthMaterial = p.depthMaterial; o.castShadow = !!q.t.cast; o.receiveShadow = true; o.frustumCulled = false; o.raycast = () => {};
      // the widest shadow map only serves the far distance
      o.onBeforeShadow = (r, ob, c, sc) => { if (sc.right > 400) o.count = 0; }; o.onAfterShadow = () => { o.count = q.n; };
      root.add(o); return o;
    });
  }
  const bare = i => ctx.chunks.builders.some(b => b.heroes?.includes(heroOf(i))) && HERO_REPLACES.includes('greenery');
  function rebuild(X, y, z, yaw) {
    bx = X; by = y; bz = z; byaw = yaw; anchor = Math.round(X / BAY) * BAY; for (const q of pools.values()) q.n = 0;
    const half = Math.atan(Math.tan(ctx.camera.fov * Math.PI / 360) * ctx.camera.aspect) + .42, cx = Math.cos(yaw), cz = Math.sin(yaw), steep = Math.abs(ctx.player.pitch) > .8;
    const c0 = Math.max(0, Math.round((X - reach) / BAY)), c1 = Math.min(BAYS - 1, Math.round((X + reach) / BAY));
    for (let i = c0; i <= c1; i++) {
      if (bare(i)) continue;
      const ox = i * BAY - X, sh = i * BAY - anchor;
      for (const t of site(variantOf(i), kindOf(i)).items) {
        const dy = t.y - y, dz = t.z - z, dx = t.x + ox; if (dy > reach || dy < -reach || dx > reach || dx < -reach) continue;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz), tiers = tiersOf(t.p); if (!tiers || d > tiers.far + 6) continue;
        if (d > 17 && !steep) { const f = dx * cx + dz * cz, w = Math.abs(dx * -cz + dz * cx); if (Math.atan2(w - 5, f) > half) continue; }
        for (const k of tiers) {
          if (d < k.in0 / 1.12 - 6 || d > k.out1 + 6) continue;
          const q = pool(k); if (q.n >= q.cap) grow(q, Math.max(32, q.cap * 2));
          m4.compose(p3.set(t.x + sh, t.y, t.z), q4.setFromEuler(e3.set(0, t.yaw, 0)), s3.set(t.k, t.k * (t.sy ?? 1), t.k)); m4.toArray(q.mat, q.n * 16); q.col.set(t.col, q.n * 3); q.n++;
        }
      }
    }
    for (const q of pools.values()) {
      if (!q.cap) continue;
      for (const [a, k] of [[q.im, 16], [q.ic, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, q.n) * k); a.needsUpdate = true; }
      for (const o of q.meshes) { o.count = q.n; o.visible = q.n > 0; }
    }
  }
  return {
    root, pools, setReach: r => { reach = r; },
    update() {
      const p = ctx.player, y = p.y + p.eye, x = ctx.rx(p.X); EYE.value.set(x, y, p.z, 0);
      root.visible = p.y > -20 || ctx.forceWorld === true; if (!root.visible) return;
      let turn = Math.abs(p.yaw - byaw) % (2 * Math.PI); if (turn > Math.PI) turn = 2 * Math.PI - turn;
      const n = ctx.chunks.builders.length;
      if (!(Math.hypot(p.X - bx, y - by, p.z - bz) < 4 && turn < .3) || n !== live) { live = n; rebuild(p.X, y, p.z, p.yaw); }
      root.position.x = anchor - ctx.originX;
    },
  };
}
