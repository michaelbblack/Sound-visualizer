// Streams bays around the player. Builders make geometry per variant and level
// of detail; this file caches it, places it, and answers walking queries.
import * as THREE from 'three';
import { BAY, BAYS, X_WEST, X_EAST, HALF, EDGE, FACE, GATE_BAYS, bayAt, kindOf } from '../config.js';
import { variantOf, heroOf, HERO_REPLACES, VARIANTS } from '../layout.js';

/*
 * A builder is { name, buildVariant?(v, lod, kind), buildBay?(i, lod) }. Both return null or a Part:
 *   { meshes: [{ geometry, material, matrices?: Float32Array(16n), colors?: Float32Array(3n), cast, receive, order }],
 *     Any mesh may add { y0, y1, reach }: drawn only while the player's height is within reach of y0..y1.
 *     Such fine parts cast shadows only into the first (near) shadow map, and only at lod 0.
 *     walk:  [{ x0,x1,z0,z1, y, y1?, axis?:'x'|'z' }],   // floor; with y1 it is a ramp from y (at x0/z0) to y1 (at x1/z1)
 *     solid: [{ x0,x1,y0,y1,z0,z1 }] }                    // blocks the walker
 * Coordinates are bay-local (x from -70 to 70). kind is 'std' | 'harbour' | 'gate'.
 * walk/solid are read from the lod 0 part only. lod 0: this bay and its neighbours,
 * 1: to about 600 m, 2: to about 2 km, 3: to about 8 km.
 */
export function createChunks(ctx) {
  const builders = [], cache = new Map(), live = new Map(), root = new THREE.Group(); ctx.scene.add(root);
  const RANGE = ctx.q.lod;            // e.g. [1,4,14,58]
  // Bays are counted from where the visitor is, but a visitor out in the desert or high above is far from all of them.
  let off = 0; const setOff = () => { const p = ctx.player; off = Math.hypot(Math.max(0, Math.abs(p.z) - HALF), Math.max(0, p.y - 520)) / BAY; };
  const lodFor = (b, slack = 0) => { const o = off - slack; return lodAt(Math.min(RANGE[3], o < .7 ? b : Math.hypot(b, o))); };
  const lodAt = d => d <= RANGE[0] ? 0 : d <= RANGE[1] ? 1 : d <= RANGE[2] ? 2 : d <= RANGE[3] ? 3 : -1;
  let clock = 0, bytes = 0; const BUDGET = 650e6;               // geometry kept for reuse, in bytes
  const NONE = Object.freeze({ p: null }), empty = new Set();   // builders that have nothing for a bay are remembered cheaply
  function weigh(p) {
    const seen = new Set(); let n = 0; const add = a => { const b = a?.array?.buffer || a?.buffer; if (b && !seen.has(b)) { seen.add(b); n += b.byteLength; } };
    for (const m of p.meshes || []) { if (!m.geometry.userData.shared) { for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; add(a.isInterleavedBufferAttribute ? a.data : a); } add(m.geometry.index); } add(m.matrices); add(m.colors); }
    return n;
  }

  function part(b, key, make) {
    if (empty.has(key)) return NONE; let e = cache.get(key);
    if (!e) { const t = performance.now(); let p = null; try { p = make() || null; } catch (err) { ctx.problem?.(b.name, err); }
      if (!p) { empty.add(key); return NONE; }
      e = { p, used: 0, refs: 0, bytes: weigh(p) }; bytes += e.bytes; cache.set(key, e); if (ctx.ready) upload(p); e.ms = performance.now() - t; }
    e.used = ++clock; return e;
  }
  // A part made during the visit goes to the graphics card as soon as it exists, one part at a time, so that a new bay does not send 30 MB in the frame that first shows it.
  let dock = null;
  function upload(p) {
    dock ??= { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(), rt: new THREE.WebGLRenderTarget(1, 1), mat: new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position=vec4(2.,2.,2.,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' }) };
    const { renderer } = ctx, was = renderer.getRenderTarget(), put = [];
    for (const m of p.meshes || []) { const g = m.geometry; if (m.matrices) { m.attr ??= new THREE.InstancedBufferAttribute(m.matrices, 16); if (m.colors) m.cattr ??= new THREE.InstancedBufferAttribute(m.colors, 3); }
      const o = m.matrices ? new THREE.InstancedMesh(g, dock.mat, 0) : new THREE.Mesh(g, dock.mat); if (m.matrices) { o.instanceMatrix = m.attr; if (m.cattr) o.instanceColor = m.cattr; o.count = 1; }
      o.frustumCulled = false; put.push([g, g.drawRange.start, g.drawRange.count, o]); }
    for (const [g, , , o] of put) { g.setDrawRange(0, 0); dock.scene.add(o); }
    try { renderer.setRenderTarget(dock.rt); renderer.render(dock.scene, dock.cam); } finally { for (const [g, s, n] of put) g.setDrawRange(s, n); dock.scene.clear(); renderer.setRenderTarget(was); }
  }
  function instantiate(e, group, held, mod, lod) {
    if (!e.p) return; e.refs++; held.push(e);
    for (const m of e.p.meshes || []) {
      if (mod === 'exterior' && !m.matrices && m.reach === undefined) { (group.userData.runs ??= []).push(m); runsDirty = true; continue; }
      let o;
      if (m.matrices) {
        o = new THREE.InstancedMesh(m.geometry, m.material, 0);
        m.attr ??= new THREE.InstancedBufferAttribute(m.matrices, 16); o.instanceMatrix = m.attr; o.count = m.count ?? m.matrices.length / 16;
        if (m.colors) { m.cattr ??= new THREE.InstancedBufferAttribute(m.colors, 3); o.instanceColor = m.cattr; }
        if (!m.sphere) { o.computeBoundingSphere(); m.sphere = o.boundingSphere; } o.boundingSphere = m.sphere;
      } else o = new THREE.Mesh(m.geometry, m.material);
      if (m.depthMaterial) o.customDepthMaterial = m.depthMaterial;
      const fine = m.reach !== undefined; o.castShadow = m.cast !== false && !(fine && lod); if (fine && o.castShadow) group.userData.fine = true, o.userData.fine = true; if (!m.top) m.top = topOf(m, o); o.userData.top = m.top[0]; o.receiveShadow = m.receive !== false; o.renderOrder = m.order ?? (m.material.alphaTest > 0 ? 1 : 0);   // cut-out leaves after solids, so hidden ones cost nothing
      o.matrixAutoUpdate = false; o.raycast = () => {};
      if (fine) { o.userData.y0 = m.y0; o.userData.y1 = m.y1; o.userData.reach = m.reach; }
      o.userData.mod = mod; o.userData.lod = lod; group.add(o);
    }
  }
  // The outer wall repeats the same few shapes in every bay, so a stretch of RUN bays shares one draw call per shape.
  const RUN = 12, runs = []; let runsDirty = false; const tm = new THREE.Matrix4();
  function drawRuns() {
    runsDirty = false; for (const o of runs) { root.remove(o); o.dispose(); } runs.length = 0; const by = new Map();
    for (const c of live.values()) for (const m of c.group.userData.runs || []) { const s = Math.floor(c.i / RUN), k = m.geometry.id + '|' + s; if (!by.has(k)) by.set(k, { m, s, is: [] }); by.get(k).is.push(c.i); }
    for (const { m, s, is } of by.values()) {
      const o = new THREE.InstancedMesh(m.geometry, m.material, is.length); is.forEach((i, n) => o.setMatrixAt(n, tm.makeTranslation((i - s * RUN) * BAY, 0, 0)));
      o.castShadow = m.cast !== false; o.receiveShadow = m.receive !== false; o.renderOrder = m.order ?? 0; o.raycast = () => {}; m.top ??= topOf(m, new THREE.Mesh(m.geometry)); o.computeBoundingSphere();
      o.userData = { mod: 'exterior', lod: 9, top: m.top[0], s, west: s * RUN < GATE_BAYS }; o.position.x = s * RUN * BAY - ctx.originX; o.visible = o.userData.west || o.userData.top > low; root.add(o); runs.push(o);
    }
  }
  /** Highest point of a mesh, in metres, wrapped so that it is worked out once per part. */
  function topOf(m, o) {
    if (o.isInstancedMesh) { o.computeBoundingBox(); return [o.boundingBox.max.y]; }
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); return [g.boundingBox.max.y];
  }

  // ---- what cannot be seen is not drawn
  // 1. Fine detail is only worth drawing near the visitor's own height (reach).
  // 2. By day the outer wall is a shut mirror: from outside, whatever tops out below the roof is hidden. From above the
  //    roof the canyon slot shows only so deep, by plain geometry: the far building face is EDGE + FACE from the near edge.
  // The west gateway is an open mouth, so its bays always stay, and a visitor west of it looks right down the canyon.
  function floorSeen() {
    const p = ctx.player, z = Math.abs(p.z), y = p.y + p.eye; if (p.X < X_WEST + 20 || p.X > X_EAST - 20 || y < -20) return -1e9;
    if (y > 500) return z <= EDGE + 1 ? -1e9 : 500 - (EDGE + FACE) * (y - 500) / (z - EDGE) - 12;
    return z > HALF && (ctx.exteriorOpaque ?? (ctx.env.night < .04 || z > HALF + 432)) ? 497 : -1e9;
  }
  let lastY = NaN, low = -1e9, wide = false;
  function show(c, y) {
    const keep = c.i < GATE_BAYS || heroOf(c.i) && y > 480, floor = keep ? -1e9 : low;
    for (const o of c.group.children) { const u = o.userData; o.visible = u.top > floor && (u.reach === undefined || y > u.y0 - u.reach && y < u.y1 + u.reach); }
  }
  function cull(y) {
    const f = floorSeen(); if (Math.abs(y - lastY) < 2 && (f === low || f > -1e8 && low > -1e8 && Math.abs(f - low) < 1.5)) return; lastY = y; low = f;
    for (const c of live.values()) show(c, y); for (const o of runs) o.visible = o.userData.west || o.userData.top > low;
  }
  /** Lifts and shuttles behind the shut mirror: put away for one picture. Returns how to bring them back. */
  const away = [], back = () => { for (const o of away) o.visible = true; away.length = 0; };
  function putAway() { if (low > 490) for (const o of ctx.scene.children) if (o.visible && (o.userData.mod === 'lifts' || o.userData.mod === 'shuttles')) { o.visible = false; away.push(o); } return back; }
  /** Before a shadow map is drawn: only the near one gets the fine casters. */
  function shadowPass(near) { if (near !== wide) return; wide = !near; for (const c of live.values()) if (c.group.userData.fine) for (const o of c.group.children) if (o.userData.fine) o.castShadow = near; }
  /** The parts a bay needs, as [builder, cache key, maker]. */
  function needs(i, lod) {
    const v = variantOf(i), kind = kindOf(i), hero = builders.some(b => b.heroes?.includes(heroOf(i))), out = [];
    for (const b of builders) {
      if (hero && HERO_REPLACES.includes(b.name)) continue;
      if (b.buildVariant) out.push([b, `${b.name}|${kind}|${v}|${lod}`, () => b.buildVariant(v, lod, kind)]);
      if (b.buildBay) out.push([b, `${b.name}|#${i}|${lod}`, () => b.buildBay(i, lod)]);
    }
    return out;
  }
  /** Makes missing parts one at a time until the time is spent. True once the bay can be assembled at no cost. */
  const PACED = new Set(['hero-garden']);      // makes its own parts ahead of time, a few milliseconds a frame: never rush it
  function prepare(i, lod, until, early) {
    for (const [b, key, make] of needs(i, lod)) if (!(early && PACED.has(b.name)) && !empty.has(key) && !cache.has(key)) { if (performance.now() > until) return false; part(b, key, make); }
    return true;
  }
  function build(i, lod) {
    const group = new THREE.Group(), held = [], walk = [], solid = [];
    for (const [b, key, make] of needs(i, lod)) {
      const e = part(b, key, make); instantiate(e, group, held, b.name, lod); if (lod === 0 && e.p) { if (e.p.walk) walk.push(...e.p.walk); if (e.p.solid) solid.push(...e.p.solid); }
    }
    group.position.x = i * BAY - ctx.originX; group.matrixAutoUpdate = true; root.add(group);
    const c = { i, lod, group, held, walk, solid }; show(c, ctx.player.y); if (wide && group.userData.fine) for (const o of group.children) if (o.userData.fine) o.castShadow = false; return c;
  }
  function drop(c) { root.remove(c.group); for (const o of c.group.children) if (o.isInstancedMesh) o.dispose = () => {}; for (const e of c.held) e.refs--; }
  function evict() {
    if (bytes < BUDGET) return;
    const dead = [...cache].filter(([, e]) => !e.refs && clock - e.used > 60).sort((a, b) => a[1].used - b[1].used);
    for (const [k, e] of dead) { if (bytes < BUDGET * .9) break; bytes -= e.bytes; for (const m of e.p?.meshes || []) if (!m.geometry.userData.shared) m.geometry.dispose(); cache.delete(k); }
  }
  /** True once the bays around X are as fine as they should be there. */
  const settled = X => { const c = bayAt(X); setOff(); return [-1, 0, 1, 3].every(d => { const i = c + d, b = live.get(i); return i < 0 || i >= BAYS || b && (Math.abs(d) > 1 || b.lod <= lodFor(Math.abs(d))); }); };
  // Nothing to stream and the visitor stands still (or is reading the title): make the parts the next bays will need, one
  // at a time, so that walking on finds them ready. First the neighbours, then every ordinary variant.
  let stillFor = 0, seenX = NaN, seenYaw = NaN, clockMs = 0, spareDone = -1; const ROOM = 520e6;
  function spare(c, now) {
    const p = ctx.player, moved = p.vehicle || Math.abs(p.X - seenX) > .02 || Math.abs(p.yaw - seenYaw) > .01, title = ctx.ui?.entered === false; seenX = p.X; seenYaw = p.yaw;
    if (moved && !title) stillFor = now; if (now - clockMs < (title ? 120 : 350) || now - stillFor < (title ? 0 : 900) || spareDone === c || bytes > ROOM || off > .7 || ctx.paused) return;
    const list = []; for (let d = RANGE[0] + 1; d <= RANGE[0] + 2; d++) for (const i of [c + d * way, c - d * way]) list.push([i, 0]);
    for (const i of [c + (RANGE[1] + 1) * way, c - (RANGE[1] + 1) * way]) list.push([i, 1]);
    const one = needsOf => { for (const [b, key, make] of needsOf) if (!PACED.has(b.name) && !empty.has(key) && !cache.has(key)) { part(b, key, make); clockMs = performance.now(); return true; } return false; };
    for (const [i, lod] of list) if (i >= 0 && i < BAYS && one(needs(i, lod))) return;
    for (const lod of [0, 1, 2]) for (let v = 0; v < VARIANTS; v++) if (one(builders.filter(b => b.buildVariant).map(b => [b, `${b.name}|std|${v}|${lod}`, () => b.buildVariant(v, lod, 'std')]))) return;
    spareDone = c;
  }
  let lastX = NaN, way = 1, doneC = -1, doneOff = -9, doneReach = 0;
  function update(X, budgetMs = 5) { const done = stream(X, budgetMs); if (runsDirty) drawRuns(); return done; }
  function stream(X, budgetMs) {
    cull(ctx.player.y); setOff();
    root.visible = ctx.player.y > -20 || ctx.forceWorld === true;
    if (!root.visible && ctx.player.mode === 'train') return true;
    const c = bayAt(X), t0 = performance.now(), until = t0 + budgetMs, want = []; if (Math.abs(X - lastX) > .01) way = X > lastX ? 1 : -1; lastX = X;
    if (c === doneC && Math.abs(off - doneOff) < .05 && live.size === doneReach) { if (budgetMs < 1e6) spare(c, t0); return true; }
    doneC = -1; for (let d = 0; d <= RANGE[3]; d++) for (const i of d ? [c - d, c + d] : [c]) if (i >= 0 && i < BAYS) {
      const lod = lodFor(d), cur = live.get(i);
      // hysteresis: keep the finer version one bay longer
      if (!cur || (cur.lod > lod) || (cur.lod < lod && lodFor(Math.max(0, d - 1), .5) > cur.lod)) want.push([i, lod]);
    }
    for (const [i, c0] of live) if (Math.abs(i - c) > RANGE[3] + 2) { drop(c0); live.delete(i); runsDirty ||= !!c0.group.userData.runs; }
    for (const [i, lod] of want) {
      if (!prepare(i, lod, until)) return false;
      const n = build(i, lod), old = live.get(i); if (old) drop(old); live.set(i, n);
      if (performance.now() > until) { evict(); return false; }
    }
    evict();
    // nothing is missing: use the spare moment for the detailed bays the visitor is heading towards
    let ahead = true; if (budgetMs < 1e6 && ctx.ready && off < .7) for (const [d, lod] of [[RANGE[0] + 1, 0], [RANGE[0] + 2, 0], [RANGE[1] + 1, 1]]) { const i = c + d * way; if (i >= 0 && i < BAYS && !prepare(i, lod, t0 + budgetMs * .4, true)) { ahead = false; break; } }
    if (ahead && ctx.ready) { doneC = c; doneOff = off; doneReach = live.size; }
    return true;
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
  return { builders, update, groundAt, blocked, extraGround, extraSolid, live, cache, root, settled, shadowPass, putAway, get floorSeen() { return low; }, get bytes() { return bytes; },
    rebase() { for (const [i, c] of live) c.group.position.x = i * BAY - ctx.originX; for (const o of runs) o.position.x = o.userData.s * RUN * BAY - ctx.originX; } };
}
