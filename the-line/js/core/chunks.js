// Streams bays around the player. Builders make geometry per variant and level
// of detail; this file caches it, places it, and answers walking queries.
import * as THREE from 'three';
import { BAY, BAYS, bayAt, kindOf } from '../config.js';
import { variantOf, heroOf, HERO_REPLACES } from '../layout.js';

/*
 * A builder is { name, buildVariant?(v, lod, kind), buildBay?(i, lod) }. Both return null or a Part:
 *   { meshes: [{ geometry, material, matrices?: Float32Array(16n), colors?: Float32Array(3n), cast, receive, order }],
 *     walk:  [{ x0,x1,z0,z1, y, y1?, axis?:'x'|'z' }],   // floor; with y1 it is a ramp from y (at x0/z0) to y1 (at x1/z1)
 *     solid: [{ x0,x1,y0,y1,z0,z1 }] }                    // blocks the walker
 * Coordinates are bay-local (x from -70 to 70). kind is 'std' | 'harbour' | 'gate'.
 * walk/solid are read from the lod 0 part only. lod 0: this bay and its neighbours,
 * 1: to about 600 m, 2: to about 2 km, 3: to about 8 km.
 */
export function createChunks(ctx) {
  const builders = [], cache = new Map(), live = new Map(), root = new THREE.Group(); ctx.scene.add(root);
  const RANGE = ctx.q.lod;            // e.g. [1,4,14,58]
  const lodFor = d => d <= RANGE[0] ? 0 : d <= RANGE[1] ? 1 : d <= RANGE[2] ? 2 : d <= RANGE[3] ? 3 : -1;
  let clock = 0;

  function part(b, key, make) {
    let e = cache.get(key);
    if (!e) { const t = performance.now(); let p = null; try { p = make() || null; } catch (err) { ctx.problem?.(b.name, err); }
      e = { p, used: 0, refs: 0 }; cache.set(key, e); e.ms = performance.now() - t; }
    e.used = ++clock; return e;
  }
  function instantiate(e, group, held) {
    if (!e.p) return; e.refs++; held.push(e);
    for (const m of e.p.meshes || []) {
      let o;
      if (m.matrices) {
        o = new THREE.InstancedMesh(m.geometry, m.material, 0);
        m.attr ??= new THREE.InstancedBufferAttribute(m.matrices, 16); o.instanceMatrix = m.attr; o.count = m.count ?? m.matrices.length / 16;
        if (m.colors) { m.cattr ??= new THREE.InstancedBufferAttribute(m.colors, 3); o.instanceColor = m.cattr; }
        if (!m.sphere) { o.computeBoundingSphere(); m.sphere = o.boundingSphere; } o.boundingSphere = m.sphere;
      } else o = new THREE.Mesh(m.geometry, m.material);
      if (m.depthMaterial) o.customDepthMaterial = m.depthMaterial;
      o.castShadow = m.cast !== false; o.receiveShadow = m.receive !== false; o.renderOrder = m.order || 0; o.matrixAutoUpdate = false; o.raycast = () => {};
      group.add(o);
    }
  }
  function build(i, lod) {
    const group = new THREE.Group(), held = [], walk = [], solid = [], v = variantOf(i), kind = kindOf(i);
    const hero = builders.some(b => b.heroes?.includes(heroOf(i)));
    for (const b of builders) {
      if (hero && HERO_REPLACES.includes(b.name)) continue;
      const es = [];
      if (b.buildVariant) es.push(part(b, `${b.name}|${kind}|${v}|${lod}`, () => b.buildVariant(v, lod, kind)));
      if (b.buildBay) es.push(part(b, `${b.name}|#${i}|${lod}`, () => b.buildBay(i, lod)));
      for (const e of es) { instantiate(e, group, held); if (lod === 0 && e.p) { if (e.p.walk) walk.push(...e.p.walk); if (e.p.solid) solid.push(...e.p.solid); } }
    }
    group.position.x = i * BAY - ctx.originX; group.matrixAutoUpdate = true; root.add(group);
    return { i, lod, group, held, walk, solid };
  }
  function drop(c) { root.remove(c.group); for (const o of c.group.children) if (o.isInstancedMesh) o.dispose = () => {}; for (const e of c.held) e.refs--; }
  function evict() {
    if (cache.size < 700) return;
    const dead = [...cache].filter(([, e]) => !e.refs).sort((a, b) => a[1].used - b[1].used).slice(0, 200);
    for (const [k, e] of dead) { for (const m of e.p?.meshes || []) if (!m.geometry.userData.shared) m.geometry.dispose(); cache.delete(k); }
  }
  function update(X, budgetMs = 5) {
    root.visible = ctx.player.y > -20 || ctx.forceWorld === true;
    if (!root.visible && ctx.player.mode === 'train') return true;
    const c = bayAt(X), t0 = performance.now(), want = [];
    for (let d = 0; d <= RANGE[3]; d++) for (const i of d ? [c - d, c + d] : [c]) if (i >= 0 && i < BAYS) {
      const lod = lodFor(d), cur = live.get(i);
      // hysteresis: keep the finer version one bay longer
      if (!cur || (cur.lod > lod) || (cur.lod < lod && lodFor(Math.max(0, d - 1)) > cur.lod)) want.push([i, lod]);
    }
    for (const [i, c0] of live) if (Math.abs(i - c) > RANGE[3] + 2) { drop(c0); live.delete(i); }
    for (const [i, lod] of want) {
      const n = build(i, lod), old = live.get(i); if (old) drop(old); live.set(i, n);
      if (performance.now() - t0 > budgetMs) { evict(); return false; }
    }
    evict(); return true;
  }
  /** Highest floor at or below y + step under absolute X; null if none. */
  function groundAt(X, z, y, step = .55) {
    let best = null; const c = bayAt(X);
    for (let i = c - 1; i <= c + 1; i++) { const b = live.get(i); if (!b || b.lod) continue; const x = X - i * BAY;
      for (const w of b.walk) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) {
        const h = w.y1 === undefined ? w.y : w.y + (w.y1 - w.y) * (w.axis === 'z' ? (z - w.z0) / (w.z1 - w.z0) : (x - w.x0) / (w.x1 - w.x0));
        if (h <= y + step && (best === null || h > best)) best = h; } }
    for (const f of extraGround) { const h = f(X, z, y + step); if (h != null && h <= y + step && (best === null || h > best)) best = h; }
    return best;
  }
  function blocked(X, y, z, r = .35, h = 1.7) {
    const c = bayAt(X);
    for (let i = c - 1; i <= c + 1; i++) { const b = live.get(i); if (!b || b.lod) continue; const x = X - i * BAY;
      for (const s of b.solid) if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r && y + h > s.y0 && y + .45 < s.y1) return true; }
    for (const f of extraSolid) if (f(X, y, z, r, h)) return true;
    return false;
  }
  const extraGround = [], extraSolid = [];
  return { builders, update, groundAt, blocked, extraGround, extraSolid, live, cache, root,
    rebase() { for (const [i, c] of live) c.group.position.x = i * BAY - ctx.originX; } };
}
