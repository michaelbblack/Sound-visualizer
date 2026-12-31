// The crowd. Two populations share nine animated characters (people-rig.js):
//  near: people on the player's ground within 100 m who walk, stop to talk,
//        lean on the balustrade, cross bridges and galleries and give way;
//  far:  cheap figures on every level and both sides, so the voids are inhabited.
// Also birds and delivery drones (people-air.js).
import * as THREE from 'three';
import { BAY, BAYS, QUAY_Z, DECK_PITCH, X_WEST, X_EAST, kindOf, bayAt } from '../config.js';
import { planOf, variantOf } from '../layout.js';
import { pathAt, bridgeBeds, plazaPools } from '../world/public-plan.js';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { loadCast, SPRITE, CLIP, WALK_FRAMES, IDLE_FRAMES } from './people-rig.js';
import { createAir } from './people-air.js';

const NEAR_MAX = 350, FAR_MAX = 1300, AREA_MAX = 200;
const NEAR_R = 17, MID_R = 48, LOCAL_R = 95, FAR_X = 430, GAP = .9;
// share of the busiest crowd, by hour; the roof bakes and empties in the middle of the day
const STREET = [[0, .3], [2, .08], [5, .08], [7, .5], [9, .7], [13, .55], [16, .7], [18.5, 1], [21, 1], [23, .5], [24, .3]];
const ROOF = [[0, .25], [3, .05], [6, .35], [8, .3], [11, .04], [15, .04], [17, .45], [19, .95], [22, .7], [24, .25]];
const curve = (c, h) => { for (let i = 1; i < c.length; i++) if (h <= c[i][0]) { const [a, u] = c[i - 1], [b, v] = c[i]; return u + (v - u) * (h - a) / (b - a); } return c[0][1]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// near-population mix, people at full density
const MIX = { walk: 215, group: 62, lean: 22, bridge: 28, gallery: 24 };
// Walking lines as |z|, matching the lanes the public realm keeps clear of furniture:
// beside the balustrade and along the shopfronts on the decks, two strips on the
// roof; on the canyon floor the winding garden path and the paving by the buildings.
const RAILSIDE = 27.6, SHOPSIDE = 36.8, ROOFSIDE = 44, FLOORSIDE = 35.2;
const gardenPath = (X, side) => { const i = bayAt(X); return side * pathAt(variantOf(i), side, clamp(X - i * BAY, -70, 70)); };
/** How far from a bridge's centre line one walks: round the plaza pool, between the garden hedges. */
const bridgeOffset = (b, u) => b.kind === 'plaza' ? (u < 0 ? -1 : 1) * (6.1 + Math.abs(u) * 3) : u * (b.kind === 'garden' ? 4.4 : b.w * .62);

export async function create(ctx) {
  const { chars, sprite } = await loadCast(ctx);
  const r = rng(2030, 11);
  const air = createAir(ctx);
  let density = ctx.q.density ?? 1;

  /* ---------- drawing ---------- */
  const attr = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const instanced = (geo, mat, cap) => {
    const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.frustumCulled = false; m.raycast = () => {}; m.receiveShadow = true; m.castShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ctx.scene.add(m); return m;
  };
  const lods = chars.map(c => ['near', 'mid'].map(k => {
    const cap = k === 'near' ? 60 : 160, geo = c[k];
    geo.setAttribute('iAnim', attr(cap, 4)); geo.setAttribute('iTint', attr(cap, 3));
    const mesh = instanced(geo, c.material, cap);
    if (k === 'near') { mesh.castShadow = true; mesh.customDepthMaterial = c.depth; }
    return { mesh, cap, anim: geo.attributes.iAnim, tint: geo.attributes.iTint, n: 0 };
  }));

  const SPR = NEAR_MAX + FAR_MAX;
  const quad = new THREE.PlaneGeometry(SPRITE.w, SPRITE.h).translate(0, SPRITE.h / 2 - .05, 0);
  quad.setAttribute('iCell', attr(SPR, 1)); quad.setAttribute('iTint', attr(SPR, 3));
  const sprMat = new THREE.MeshStandardMaterial({ map: sprite, roughness: .9, alphaTest: .42 });
  patch(sprMat, 'ppl-impostor', {
    vPars: 'attribute float iCell; attribute vec3 iTint; varying vec3 vTint; varying vec2 vCellUv;',
    vertex: `{ vec3 ip=instanceMatrix[3].xyz, tc=cameraPosition-ip;
      vec3 fw=normalize(vec3(tc.x,0.,tc.z)), rt=vec3(fw.z,0.,-fw.x), up=normalize(vec3(0.,1.,0.)-fw*clamp(tc.y/length(tc),-.6,.6));
      transformed=rt*position.x+up*position.y; }
      vTint=iTint; vCellUv=uv;`,
    fPars: 'varying vec3 vTint; varying vec2 vCellUv;',
    color: 'diffuseColor.rgb *= mix(vTint, vec3(1.), step(.78, vCellUv.y));',
  });
  { // cell lookup, and a rounded normal so the sprite takes the light like a body
    const base = sprMat.onBeforeCompile;
    sprMat.onBeforeCompile = sh => {
      base(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = (vec2(mod(iCell,${SPRITE.cols}.), floor(iCell/${SPRITE.cols}.)) + uv) / vec2(${SPRITE.cols}., ${SPRITE.rows}.);`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          { vec3 tc=cameraPosition-instanceMatrix[3].xyz; vec3 fw=normalize(vec3(tc.x,0.,tc.z)); objectNormal=normalize(fw*.75+vec3(fw.z,0.,-fw.x)*position.x*1.6+vec3(0.,.3,0.)); }`);
    };
  }
  const spr = { mesh: instanced(quad, sprMat, SPR), cell: quad.attributes.iCell, tint: quad.attributes.iTint, n: 0 };

  // soft contact shadow, for the shaded grounds where the sun casts none
  const blobTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.5, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const blobs = instanced(new THREE.PlaneGeometry(.95, .95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, depthWrite: false }), 300);
  blobs.receiveShadow = false;

  /* ---------- where one may stand ---------- */
  let published = false;          // true once some module supplies real floors
  /** Floor height if a person fits at (X, z) on `level`, else null. */
  function footing(X, z, level, y) {
    if (X < X_WEST + 1 || X > X_EAST - 1) return null;
    const i = bayAt(X), x = X - i * BAY, az = Math.abs(z), kind = kindOf(i), base = level * DECK_PITCH;
    if (az > 96) return null;
    if (Math.abs(x) < 9.5 && az > 43.6 && az < 62.4) return null;           // core tower
    if (level === 0) {
      if (kind !== 'std' && az < QUAY_Z + .8) return null;                  // harbour water
    } else if (kind === 'gate') return null;
    const p = planOf(i);
    if (kind === 'std' || level > 0) {
      for (const b of p.beds) if (b.level === level && x > b.x0 - .45 && x < b.x1 + .45 && z > b.z0 - .45 && z < b.z1 + .45) return null;
      if (level > 0 && az < 26.35) {
        if (!p.bridges.some(b => b.level === level && Math.abs(x - b.x) < b.w / 2 - .4)) return null;
        const v = variantOf(i);
        for (const b of bridgeBeds(v)) if (b.level === level && x > b.x0 - .4 && x < b.x1 + .4 && z > b.z0 - .4 && z < b.z1 + .4) return null;
        for (const q of plazaPools(v)) if (q.level === level && Math.abs(x - q.x) < q.hx + .35 && az < q.hz + .35) return null;
      }
    }
    const live = ctx.chunks.live.get(i);
    if (!live || live.lod || !published) return kind === 'gate' ? null : base;
    const g = ctx.chunks.groundAt(X, z, (y ?? base) + .15);
    if (g == null || g < base - 2.5 || g > base + 4) return null;
    return ctx.chunks.blocked(X, g, z, .28) ? null : g;
  }

  /* ---------- the near population ---------- */
  const total = chars.reduce((s, c) => s + c.share, 0);
  const pickChar = () => { let u = r() * total; for (let i = 0; i < chars.length; i++) if ((u -= chars[i].share) <= 0) return i; return 0; };
  const make = () => ({ on: false, path: 0, X: 0, y: 0, z: 0, level: 0, yaw: 0, face: 0, type: 'walk', axis: 0, dir: 1, lane: 0, laneT: 0, off: 0, offT: 0, v: 0, vmax: 1, phase: 0, scale: 1, c: 0, tint: null, fade: 0, out: false, clip: 0, blend: 1, x0: 0, x1: 0, hx: 0, hz: 0, hop: 0, area: null, visible: true });
  const near = Array.from({ length: NEAR_MAX + AREA_MAX }, make);
  const person = (a, c = pickChar()) => {
    a.c = c; a.tint = r.pick(chars[c].tints); a.scale = r.range(.94, 1.045); a.phase = r();
    a.vmax = chars[c].stride / 1.1667 * a.scale * r.range(.94, 1.18); a.off = a.offT = 0; a.v = 0; a.clip = 1; a.out = false; a.area = null; a.hop = Math.floor(r() * 16);
  };
  const freeSlot = () => near.find(a => !a.on);

  /** A walking line on `level`: { lane (signed z), path (side whose garden path it follows, or 0), spread }. */
  const route = (level, X) => {
    const side = r.chance(.5) ? 1 : -1, outer = r.chance(.5);
    if (level === 0) return outer ? { lane: side * FLOORSIDE, path: 0, spread: 1.9 } : { lane: gardenPath(X, side), path: side, spread: .85 };
    return { lane: side * (outer ? (level === 5 ? ROOFSIDE : SHOPSIDE) : RAILSIDE), path: 0, spread: outer ? 1.2 : .85 };
  };
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere();
  const inView = (X, y, z, rad) => { sph.center.set(X - ctx.originX, y + 1, z); sph.radius = rad; return frustum.intersectsSphere(sph); };
  /** May a new person appear here without popping into view? */
  const unseen = (X, y, z, fill) => {
    const p = ctx.player, d = Math.hypot(X - p.X, y - p.y, z - p.z);
    if (d > LOCAL_R - 3) return false;
    if (fill) return d > 3.2;
    return d > 60 || (d > 24 && !inView(X, y, z, 2));
  };
  const alongX = () => { const u = r(); return ctx.player.X + (r.chance(.5) ? 1 : -1) * Math.pow(u, 1.25) * (LOCAL_R - 5); };
  const heading = a => a.axis === 0 ? (a.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (a.dir > 0 ? 0 : Math.PI);

  function place(a, X, z, y, level, fill) {
    a.on = true; a.X = X; a.z = z; a.y = y; a.level = level; a.hx = X; a.hz = z; a.fade = fill ? 1 : 0; return a;
  }
  const spawners = {
    walk(level, fill) {
      const X = alongX(), { lane, path, spread } = route(level, X), dir = r.chance(.5) ? 1 : -1;
      const off = dir * r.range(.15, spread), z = lane + off;           // keep to the right
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a); a.type = 'walk'; a.axis = 0; a.dir = dir; a.path = path; a.lane = a.laneT = lane; a.off = a.offT = off; a.v = a.vmax; a.clip = 0;
      place(a, X, z, y, level, fill); a.yaw = heading(a);
      // friends walking side by side
      if (r.chance(.28) && !path) {
        const b = freeSlot(), z2 = z - dir * .72; if (b && footing(X, z2, level) != null) { person(b); Object.assign(b, { type: 'walk', path: 0, axis: 0, dir, lane, laneT: lane, off: off - dir * .72, offT: off - dir * .72, v: a.vmax, vmax: a.vmax, clip: 0, yaw: a.yaw }); place(b, X - dir * .1, z2, y, level, fill); return 2; }
      }
      return 1;
    },
    group(level, fill) {
      let X = alongX(), z;
      const i = bayAt(X), plaza = planOf(i).bridges.find(b => b.level === level && b.kind === 'plaza');
      if (plaza && r.chance(.3)) { X = i * BAY + plaza.x + r.range(-.3, .3) * plaza.w; z = r.range(-20, 20); }
      else z = (r.chance(.5) ? 1 : -1) * r.pick(level === 0 ? [34, 37.5, 40.5, 22] : level === 5 ? [28, 43.6, 93] : [27.6, 40.4, 42, 36.6]);
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill)) return 0;
      const n = r.chance(.45) ? 2 : r.chance(.6) ? 3 : r.chance(.6) ? 4 : 5, rad = .42 + n * .09, a0 = r.range(0, 6.3); let made = 0;
      for (let k = 0; k < n; k++) {
        const an = a0 + k / n * 6.283 + r.range(-.2, .2), x2 = X + Math.cos(an) * rad, z2 = z + Math.sin(an) * rad;
        if (footing(x2, z2, level) == null) continue;
        const a = freeSlot(); if (!a) break; person(a); a.type = 'stand'; place(a, x2, z2, y, level, fill);
        a.yaw = a.face = Math.atan2(X - x2, z - z2) + r.range(-.25, .25); made++;
      }
      return made;
    },
    lean(level, fill) {
      if (level === 0) return spawners.group(level, fill);
      const X = alongX(), s = r.chance(.5) ? 1 : -1, z = s * 26.55, x = X - bayAt(X) * BAY;
      if (planOf(bayAt(X)).bridges.some(b => b.level === level && Math.abs(x - b.x) < b.w / 2 + .6)) return 0;
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill)) return 0;
      if (near.some(o => o.on && o.type === 'lean' && Math.abs(o.X - X) < 1 && o.z === z && o.level === level)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a); a.type = 'lean'; place(a, X, z, y, level, fill); a.yaw = s > 0 ? Math.PI : 0; a.yaw += r.range(-.1, .1);
      if (r.chance(.4)) { const b = freeSlot(), X2 = X + .75; if (b && footing(X2, z, level) != null) { person(b); b.type = 'stand'; place(b, X2, s * 26.9, y, level, fill); b.yaw = b.face = Math.atan2(-1, -s * .6); return 2; } }
      return 1;
    },
    bridge(level, fill) {
      const i = bayAt(alongX()), p = planOf(i);
      const list = level === 0 ? p.footbridges : p.bridges.filter(b => b.level === level);
      if (!list.length || (level === 0 && kindOf(i) !== 'std')) return 0;
      const b = r.pick(list), dir = r.chance(.5) ? 1 : -1, off = level === 0 ? r.range(-1.2, 1.2) : bridgeOffset(b, r.range(-.5, .5)), X = i * BAY + b.x + off, z = r.range(-1, 1) * (level === 0 ? 18 : 25);
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a); a.type = 'bridge'; a.axis = 1; a.dir = dir; a.lane = a.laneT = i * BAY + b.x; a.off = a.offT = off;
      a.x1 = level === 0 ? 20 : SHOPSIDE; a.x0 = -a.x1; a.v = a.vmax; a.clip = 0; place(a, X, z, y, level, fill); a.yaw = heading(a); return 1;
    },
    gallery(level, fill) {
      const i = bayAt(alongX()), list = planOf(i).portals.filter(q => q.level === level);
      if (!list.length) return 0;
      const g = r.pick(list), X = i * BAY + r.range(g.x0 + 3, g.x1 - 3), z = g.side * r.range(45, 92);
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a); a.type = 'gallery'; a.axis = 1; a.dir = r.chance(.5) ? 1 : -1; a.lane = a.laneT = X;
      a.x0 = g.side > 0 ? 43 : -94; a.x1 = g.side > 0 ? 94 : -43; a.v = a.vmax; a.clip = 0; place(a, X, z, y, level, fill); a.yaw = heading(a);
      if (r.chance(.35)) a.type = 'stand', a.face = a.yaw, a.clip = 1, a.v = 0;
      return 1;
    },
  };

  /* ---------- the far population ---------- */
  const far = Array.from({ length: FAR_MAX }, () => ({ on: false, X: 0, y: 0, z: 0, level: 0, vx: 0, vz: 0, path: 0, off: 0, z0: 0, z1: 0, yaw: 0, c: 0, tint: null, scale: 1, phase: 0 }));
  function farSpawn(f, level, fill) {
    const p = ctx.player;
    let dx = r.range(-FAR_X, FAR_X);
    if (!fill) dx = Math.sign(dx || 1) * r.range(FAR_X * .65, FAR_X);
    const X = p.X + dx, i = bayAt(X), kind = kindOf(i);
    if (X < X_WEST + 2 || X > X_EAST - 2 || kind === 'gate') return false;
    const s = r.chance(.5) ? 1 : -1, c = pickChar(), speed = chars[c].stride / 1.1667 * r.range(.9, 1.15);
    f.level = level; f.y = level * DECK_PITCH; f.c = c; f.tint = r.pick(chars[c].tints); f.scale = r.range(.94, 1.045); f.phase = r(); f.vx = f.vz = f.path = 0; f.X = X;
    const u = r(), list = planOf(i).bridges.filter(b => b.level === level);
    if (u < .12 && list.length && !(level === 0)) {
      const b = r.pick(list); f.X = i * BAY + b.x + bridgeOffset(b, r.range(-.5, .5)); f.z = r.range(-26, 26); f.vz = speed * s; f.z0 = -28; f.z1 = 28;
    } else {
      if (level === 0 && kind !== 'std') f.z = s * r.range(72, 80);
      else if (level === 0) { if (u < .45) { f.path = s; f.off = r.range(-.8, .8); f.z = gardenPath(X, s) + f.off; } else f.z = s * r.range(33, 39); }
      else f.z = s * (u > .9 ? 26.55 : r.chance(.6) ? r.range(26.9, 28.5) : r.range(35.8, level === 5 ? 45 : 38));
      if (u < .62) f.vx = speed * (r.chance(.5) ? 1 : -1);
    }
    f.yaw = f.vx ? (f.vx > 0 ? Math.PI / 2 : -Math.PI / 2) : f.vz ? (f.vz > 0 ? 0 : Math.PI) : Math.abs(f.z - s * 26.55) < .01 ? (s > 0 ? Math.PI : 0) : r.range(0, 6.3);
    return (f.on = true);
  }

  /* ---------- areas other modules may ask to have peopled ---------- */
  const areas = [];
  /** { X0, X1, z0, z1, y, count }: a flat floor (platform, hall, quay). Returns { remove() }. */
  function addArea(o) {
    const a = { ...o, live: false }; areas.push(a);
    return { remove() { areas.splice(areas.indexOf(a), 1); for (const q of near) if (q.area === a) q.on = false; } };
  }
  function fillAreas() {
    const p = ctx.player; let used = near.reduce((n, a) => n + (a.on && a.area ? 1 : 0), 0);
    for (const ar of areas) {
      const d = Math.hypot(Math.max(ar.X0 - p.X, p.X - ar.X1, 0), ar.y - p.y);
      if (d > 110) { if (ar.live) { ar.live = false; for (const q of near) if (q.area === ar) q.on = false; } continue; }
      if (ar.live) continue; ar.live = true;
      for (let k = Math.round(ar.count * density); k > 0 && used < AREA_MAX; k--) {
        const a = freeSlot(); if (!a) break; person(a); const X = r.range(ar.X0, ar.X1), z = r.range(ar.z0, ar.z1);
        const walking = r.chance(.45); a.type = walking ? 'area' : 'stand'; a.axis = 0; a.dir = r.chance(.5) ? 1 : -1; a.lane = a.laneT = z; a.x0 = ar.X0; a.x1 = ar.X1; a.v = walking ? a.vmax : 0; a.clip = walking ? 0 : 1;
        place(a, X, z, ar.y, -1, true); a.yaw = a.face = walking ? heading(a) : r.range(0, 6.3); a.area = ar; used++;
      }
    }
  }

  /* ---------- per frame ---------- */
  const head = new Int32Array(2048), next = new Int32Array(near.length);
  const cellOf = (X, z) => ((Math.floor(X / 1.6) * 73856093) ^ (Math.floor(z / 1.6) * 19349663)) & 2047;
  let level = -9, lastX = 1e12, lastY = 1e12, refill = true, clock = 1, frameNo = 0, active = 0, drawn = 0, hourMul = 1, galeMul = 1;
  ctx.on('teleport', () => { refill = true; });
  ctx.on('hour', () => { refill = true; });

  function weather() {
    const c = ctx.climate, w = c ? Math.max(+c.gust || 0, typeof c.wind === 'number' ? c.wind : 0) : 0;
    galeMul = clamp(1 - clamp((w - 13) / 14, 0, 1) * .65 - (c?.dust ? Math.min(1, +c.dust) * .7 : 0), .08, 1);
  }

  function manage(dt) {
    const p = ctx.player, h = ctx.env.hour ?? 15;
    const k = clamp(Math.floor((p.y + 9) / DECK_PITCH), 0, 5);
    const onGround = p.y - k * DECK_PITCH < 40 && p.y > -10 && Math.abs(p.z) < 100 && p.X > X_WEST - 40 && p.X < X_EAST + 40;
    const lv = onGround ? k : -9;
    if (lv !== level || Math.hypot(p.X - lastX, p.y - lastY) > 45) refill = true;
    level = lv; lastX = p.X; lastY = p.y;
    clock += dt; if (clock < .25 && !refill) return; clock = 0;
    published = !!(ctx.systems.public?.buildVariant || ctx.systems.public?.buildBay);
    weather();
    hourMul = curve(level === 5 ? ROOF : STREET, h) * galeMul;

    const have = { walk: 0, group: 0, lean: 0, bridge: 0, gallery: 0 };
    for (const a of near) {
      if (!a.on || a.area) continue;
      if (Math.hypot(a.X - p.X, a.y - p.y, a.z - p.z) > LOCAL_R + 5) a.on = false;
      else if (a.level === level) have[a.type === 'stand' ? 'group' : a.type]++;
    }
    if (level >= 0) {
      for (const type in MIX) {
        const want = Math.round(MIX[type] * density * hourMul * (level === 0 && type === 'walk' ? .75 : 1));
        let tries = refill ? want * 4 : 6;
        while (have[type] < want && tries-- > 0) have[type] += spawners[type](level, refill);
        // thin out, unseen, when the hour or the weather empties the streets
        if (have[type] > want * 1.3 + 2) for (const a of near) { if (have[type] <= want) break; if (a.on && !a.area && a.level === level && (a.type === 'stand' ? 'group' : a.type) === type && (refill || !inView(a.X, a.y, a.z, 2))) { a.on = false; have[type]--; } }
      }
    }
    // far figures: most on the grounds nearest the eye
    const eyeK = clamp(Math.round(p.y / DECK_PITCH), 0, 5), visible = p.y > -20 && p.X > X_WEST - 600 && p.X < X_EAST + 600;
    let n = 0;
    const budget = visible ? Math.round(FAR_MAX * density) : 0, weight = [];
    let sum = 0;
    for (let q = 0; q <= 5; q++) { const w = curve(q === 5 ? ROOF : STREET, h) * galeMul * [1, .8, .55, .35, .25, .2][Math.abs(q - eyeK)]; weight.push(w); sum += w; }
    const share = weight.map(w => Math.round(budget * Math.min(1 / 3.4, w / Math.max(sum, 2.6))));
    const count = [0, 0, 0, 0, 0, 0];
    for (const f of far) {
      if (f.on && (Math.abs(f.X - p.X) > FAR_X + 20 || count[f.level] >= share[f.level] || n >= budget)) f.on = false;
      if (f.on) { count[f.level]++; n++; }
    }
    let q = 0;
    for (const f of far) {
      if (f.on || n >= budget) continue;
      while (q <= 5 && count[q] >= share[q]) q++;
      if (q > 5) break;
      if (farSpawn(f, q, refill)) { count[q]++; n++; } else count[q] += .25;
    }
    refill = false;
    fillAreas();
  }

  function walkOne(a, dt, i) {
    const p = ctx.player;
    let want = a.vmax, steer = 0;
    const hx = a.axis === 0 ? a.dir : 0, hz = a.axis === 1 ? a.dir : 0;
    // neighbours ahead
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let j = head[cellOf(a.X + dx * 1.6, a.z + dz * 1.6)]; j >= 0; j = next[j]) {
      if (j === i) continue; const o = near[j]; if (o.level !== a.level) continue;
      const rx = o.X - a.X, rz = o.z - a.z, ahead = rx * hx + rz * hz, side = a.axis === 0 ? rz : rx;
      if (ahead > 0 && ahead < 1.8 && Math.abs(side) < .65) { steer = side > 0 ? -1 : side < 0 ? 1 : -a.dir; if (ahead < .7) want = Math.min(want, a.vmax * .35); }
    }
    if (Math.abs(p.y - a.y) < 1.5) {
      const rx = p.X - a.X, rz = p.z - a.z, ahead = rx * hx + rz * hz, side = a.axis === 0 ? rz : rx;
      if (ahead > 0 && ahead < 3.2 && Math.abs(side) < 1.1) { steer = side > 0 ? -1.4 : 1.4; if (ahead < 1.25) want = 0; }
    }
    if (steer) a.offT = clamp(a.off + steer * .7, -1.9, 1.9);
    const ds = clamp(a.offT - a.off, -.6 * dt, .6 * dt); a.off += ds;
    if (a.type === 'walk' && a.path) a.laneT = gardenPath(a.X, a.path);
    a.lane += clamp(a.laneT - a.lane, -.9 * dt, .9 * dt);
    a.v += clamp(want - a.v, -2.5 * dt, 1.2 * dt);
    const step = a.v * dt;
    if (a.axis === 0) { a.X += a.dir * step; a.z = a.lane + a.off; } else { a.z += a.dir * step; a.X = a.lane + a.off; }
    a.phase = (a.phase + step / (chars[a.c].stride * a.scale)) % 1;
    a.yaw = heading(a) + (a.axis === 0 ? -a.dir : a.dir) * ds / Math.max(dt, 1e-3) * .35 * (a.v > .1 ? 1 : 0);
    a.clip += clamp((a.v < .22 ? 1 : 0) - a.clip, -4 * dt, 4 * dt);

    if (a.type === 'area') { if ((a.dir > 0 && a.X > a.x1) || (a.dir < 0 && a.X < a.x0)) a.dir = -a.dir; return; }
    if (a.axis === 1 && (a.dir > 0 ? a.z > a.x1 : a.z < a.x0)) {
      if (a.type === 'bridge') {                    // step off the bridge and join the boulevard
        a.type = 'walk'; const side = Math.sign(a.z) || 1; a.lane = a.z; a.off = a.offT = 0; a.axis = 0; a.dir = r.chance(.5) ? 1 : -1;
        a.path = a.level === 0 ? side : 0; a.laneT = a.level === 0 ? gardenPath(a.X, side) : side * RAILSIDE;
      } else a.dir = -a.dir;
      return;
    }
    if (((frameNo + a.hop) & 7) === 0 && a.v > .1) {
      const X = a.X + (a.axis === 0 ? a.dir * 1.3 : 0), z = a.z + (a.axis === 1 ? a.dir * 1.3 : 0);
      const y = footing(X, z, a.level, a.y);
      if (y == null) {
        // try to pass to one side, otherwise turn back
        const s = a.hop & 1 ? 1 : -1;
        const free = k => footing(a.axis === 0 ? X : X + k, a.axis === 0 ? z + k : z, a.level, a.y) != null;
        const k = free(s * 1.3) ? s * 1.3 : free(-s * 1.3) ? -s * 1.3 : free(s * 3) ? s * 3 : free(-s * 3) ? -s * 3 : 0;
        if (k) a.offT = a.off + k; else a.dir = -a.dir;
      }
    }
    if (((frameNo + a.hop) & (a.level === 0 ? 3 : 15)) === 3) { const y = footing(a.X, a.z, a.level, a.y); if (y != null) a.y += (y - a.y) * .7; else if (!inView(a.X, a.y, a.z, 1.5)) a.on = false; }
  }

  function giveWay(a) {
    const p = ctx.player; if (Math.abs(p.y - a.y) > 1.6 || p.mode === 'ride') return;
    let dx = a.X - p.X, dz = a.z - p.z; const d = Math.hypot(dx, dz);
    if (d >= GAP) return;
    if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    const X = p.X + dx * GAP, z = p.z + dz * GAP;
    if (a.area || footing(X, z, a.level, a.y) != null) { a.X = X; a.z = z; }
    else a.X = p.X + (dx >= 0 ? GAP : -GAP);
    if (a.axis === 0) a.off = a.z - a.lane; else a.off = a.X - a.lane;
  }

  const rowOf = c => chars[c].row;
  /** Put one figure into the mesh or sprite list its distance calls for. */
  function draw(X, y, z, yaw, c, scale, tint, fade, rowA, rowB, blend, moving, phase, cam, minLod) {
    const x = X - ctx.originX, dx = x - cam.x, dy = y - cam.y + 1, dz = z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!inView(X, y, z, d < 30 ? 5 : 1.5)) return;
    const ch = chars[c], lod = d < NEAR_R ? Math.max(0, minLod) : d < MID_R ? 1 : 2;
    const cos = Math.cos(yaw), sin = Math.sin(yaw), fy = y - ch.foot * scale;
    drawn++;
    let l = lod < 2 ? lods[c][lod] : null;
    if (l && l.n >= l.cap) l = lod === 0 && lods[c][1].n < lods[c][1].cap ? lods[c][1] : null;
    if (l) {
      const n = l.n++, m = l.mesh.instanceMatrix.array, o = n * 16;
      m[o] = cos * scale; m[o + 1] = 0; m[o + 2] = -sin * scale; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = scale; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = sin * scale; m[o + 9] = 0; m[o + 10] = cos * scale; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = fy; m[o + 14] = z; m[o + 15] = 1;
      const an = l.anim.array, t = l.tint.array;
      an[n * 4] = rowA; an[n * 4 + 1] = rowB; an[n * 4 + 2] = blend; an[n * 4 + 3] = fade;
      t[n * 3] = tint[0]; t[n * 3 + 1] = tint[1]; t[n * 3 + 2] = tint[2];
    } else if (spr.n < SPR && fade > .5) {
      const n = spr.n++, m = spr.mesh.instanceMatrix.array, o = n * 16;
      m[o] = scale; m[o + 1] = m[o + 2] = m[o + 3] = m[o + 4] = 0; m[o + 5] = scale; m[o + 6] = m[o + 7] = m[o + 8] = m[o + 9] = 0; m[o + 10] = scale; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = fy; m[o + 14] = z; m[o + 15] = 1;
      const a = ((Math.round((Math.atan2(cam.x - x, cam.z - z) - yaw) / (Math.PI / 4)) % 8) + 8) % 8;
      const pose = moving ? Math.floor(phase * 4) & 3 : 4;
      spr.cell.array[n] = c * SPRITE.poses * SPRITE.angles + pose * SPRITE.angles + a;
      const t = spr.tint.array; t[n * 3] = tint[0]; t[n * 3 + 1] = tint[1]; t[n * 3 + 2] = tint[2];
    }
    if (d < 40 && blobs.count < 300 && fade > .5) {
      const m = blobs.instanceMatrix.array, o = blobs.count++ * 16;
      m.fill(0, o, o + 16); m[o] = m[o + 5] = m[o + 10] = scale; m[o + 12] = x; m[o + 13] = y + .025; m[o + 14] = z; m[o + 15] = 1;
    }
  }

  function send(a, from, len) { a.clearUpdateRanges(); a.addUpdateRange(from, len); a.needsUpdate = true; }

  function update(dt) {
    frameNo++;
    air.update(dt);
    const p = ctx.player, cam = ctx.camera.position;
    pv.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv, ctx.camera.coordinateSystem, ctx.camera.reversedDepth);
    manage(dt);
    const t = ctx.U.uTime.value;
    head.fill(-1);
    for (let i = 0; i < near.length; i++) if (near[i].on) { const k = cellOf(near[i].X, near[i].z); next[i] = head[k]; head[k] = i; }
    for (const l of lods) { l[0].n = 0; l[1].n = 0; }
    spr.n = 0; blobs.count = 0; active = 0; drawn = 0;
    const outside = Math.abs(p.z) > 104 && p.y < 495;            // the mirror is opaque from the desert

    for (let i = 0; i < near.length; i++) {
      const a = near[i]; if (!a.on) continue;
      active++;
      if (a.type === 'walk' || a.type === 'bridge' || a.type === 'gallery' || a.type === 'area') walkOne(a, dt, i);
      else if (a.type === 'stand') {
        // drift back after making way
        a.X += clamp(a.hx - a.X, -.25 * dt, .25 * dt); a.z += clamp(a.hz - a.z, -.25 * dt, .25 * dt);
        a.yaw = a.face + Math.sin(t * .23 + i * 2.1) * .22;
      }
      giveWay(a);
      a.fade = Math.min(1, a.fade + dt * 1.3);
      if (outside || (p.y < -20 && a.y > -20)) continue;
      const ch = chars[a.c], row = rowOf(a.c);
      let rowA, rowB, blend;
      const walking = a.clip < .5 && a.type !== 'stand' && a.type !== 'lean';
      if (a.type === 'lean') { rowA = rowB = row + CLIP.lean; blend = 0; }
      else {
        const it = ((t + i * .731) / ch.idle % 1) * IDLE_FRAMES, i0 = row + CLIP.idle + Math.floor(it);
        if (a.clip >= 1) { rowA = i0; rowB = row + CLIP.idle + (Math.floor(it) + 1) % IDLE_FRAMES; blend = it % 1; }
        else {
          const wt = a.phase * WALK_FRAMES, w0 = row + CLIP.walk + Math.floor(wt) % WALK_FRAMES;
          if (a.clip <= 0) { rowA = w0; rowB = row + CLIP.walk + (Math.floor(wt) + 1) % WALK_FRAMES; blend = wt % 1; }
          else { rowA = w0; rowB = i0; blend = a.clip; }
        }
      }
      draw(a.X, a.y, a.z, a.yaw, a.c, a.scale, a.tint, a.fade, rowA, rowB, blend, walking, a.phase, cam, 0);
    }

    for (let i = 0; i < far.length; i++) {
      const f = far[i]; if (!f.on) continue;
      active++;
      if (f.path && ((frameNo + i) & 7) === 0) f.z = gardenPath(f.X, f.path) + f.off;
      if (f.vx) { f.X += f.vx * dt; f.phase = (f.phase + Math.abs(f.vx) * dt / chars[f.c].stride) % 1; }
      else if (f.vz) {
        f.z += f.vz * dt; f.phase = (f.phase + Math.abs(f.vz) * dt / chars[f.c].stride) % 1;
        if ((f.vz > 0 && f.z > f.z1) || (f.vz < 0 && f.z < f.z0)) { f.vz = -f.vz; f.yaw = f.vz > 0 ? 0 : Math.PI; }
      }
      // where the near crowd is at work, the far one stands aside
      if (outside || (f.level === level && Math.abs(f.X - p.X) < LOCAL_R - 8)) continue;
      const moving = f.vx !== 0 || f.vz !== 0, row = rowOf(f.c);
      const rowA = moving ? row + Math.floor(f.phase * WALK_FRAMES) % WALK_FRAMES : row + CLIP.idle;
      draw(f.X, f.y, f.z, f.yaw, f.c, f.scale, f.tint, 1, rowA, rowA, 0, moving, f.phase, cam, 1);
    }

    for (const l of lods) for (const d of l) {
      d.mesh.count = d.n; d.mesh.visible = d.n > 0;
      if (d.n) { send(d.mesh.instanceMatrix, 0, d.n * 16); send(d.anim, 0, d.n * 4); send(d.tint, 0, d.n * 3); }
    }
    spr.mesh.count = spr.n; spr.mesh.visible = spr.n > 0;
    if (spr.n) { send(spr.mesh.instanceMatrix, 0, spr.n * 16); send(spr.cell, 0, spr.n); send(spr.tint, 0, spr.n * 3); }
    blobs.visible = blobs.count > 0; if (blobs.count) send(blobs.instanceMatrix, 0, blobs.count * 16);
  }

  return {
    update, addArea,
    /** people simulated now, near and far */
    get count() { return active; },
    /** people inside the view at the last frame */
    get drawn() { return drawn; },
    get density() { return density; },
    /** 0..1, share of the full crowd */
    setDensity(v) { density = clamp(v, 0, 1); refill = true; for (const a of near) if (!a.area) a.on = false; for (const f of far) f.on = false; },
    stats: () => ({ near: near.filter(a => a.on).length, far: far.filter(f => f.on).length, lod0: lods.reduce((s, l) => s + l[0].n, 0), lod1: lods.reduce((s, l) => s + l[1].n, 0), sprites: spr.n, level, tris: chars.map(c => c.tris) }),
  };
}
