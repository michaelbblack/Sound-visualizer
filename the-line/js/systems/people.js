// The crowd. Two populations share nine animated characters (people-rig.js):
//  near: people on the player's ground within 100 m who walk, stop to talk, sit,
//        lean on the balustrade, cross bridges and galleries, keep out of the
//        visitor's way and view, and leave an open roof in a gale;
//  far:  cheap figures on every level and both sides, so the voids are inhabited.
// Also birds and delivery drones (people-air.js).
import * as THREE from 'three';
import { BAY, QUAY_Z, DECK_PITCH, X_WEST, X_EAST, kindOf, bayAt, hasShuttleStop } from '../config.js';
import { planOf, variantOf, heroOf } from '../layout.js';
import { stopSpot } from './shuttles-parts.js';
import { pathAt, bridgeBeds, plazaPools } from '../world/public-plan.js';
import { patch } from '../core/shared.js';
import { rng } from '../core/rng.js';
import { loadCast, SPRITE, CLIP, WALK_FRAMES, IDLE_FRAMES } from './people-rig.js';
import { createAir } from './people-air.js';

const NEAR_MAX = 350, FAR_MAX = 1300, AREA_MAX = 200;
const LOCAL_R = 95, FAR_X = 430;
// full, thinned and coarse figures up to these distances, sprites beyond; shadows up to CAST_R
const LOD_R = [8, 19, 42], LOD_CAP = [24, 60, 180], CAST_R = 26, CAST_CAP = 60;
const TIER = { low: .5, medium: .8, high: 1 };
// clear space kept: round the visitor, and in front of a visitor who stands and looks
const GAP = 1.2, SIGHT = 12, SIGHT_HW = 1.6;
const UNSAFE = 20, SAFE = 17;      // mean wind at 500 m, m/s: above it the roof is cleared, below it people return
// share of the busiest crowd, by hour; the roof bakes and empties in the middle of the day
const STREET = [[0, .3], [2, .08], [5, .08], [7, .5], [9, .7], [13, .7], [16, .95], [18.5, 1], [21, 1], [23, .5], [24, .3]];
const ROOF = [[0, .25], [3, .05], [6, .35], [8, .3], [11, .04], [15, .04], [17, .45], [19, .95], [22, .7], [24, .25]];
const curve = (c, h) => { for (let i = 1; i < c.length; i++) if (h <= c[i][0]) { const [a, u] = c[i - 1], [b, v] = c[i]; return u + (v - u) * (h - a) / (b - a); } return c[0][1]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// near-population mix, people at full density
const MIX = { walk: 146, group: 100, lean: 24, sit: 36, bridge: 26, gallery: 18 };
// Walking bands as |z|, clear of beds and furniture: along the balustrade and the
// shopfronts on the decks; four strips on the roof; the paving on the canyon floor
// (its other way is the winding garden path).
const BANDS = {
  floor: [[32.9, 37.6], [38.6, 42.6]],
  deck: [[27.6, 31.3], [35.7, 38.1], [38.7, 42.8]],
  roof: [[27.6, 32], [27.6, 32], [42.8, 45.4], [47, 61], [91.2, 95]],
};
const bandsOf = level => level === 0 ? BANDS.floor : level === 5 ? BANDS.roof : BANDS.deck;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Is this the foot of an escalator, or under one, at a shuttle stop? */
const onEscalator = (i, x, z, level) => {
  if (level < 1 || level > 4 || !hasShuttleStop(i)) return false;
  const az = Math.abs(z); if (az < 24 || az > 29) return false;
  const s = stopSpot(variantOf(i), level); return x > Math.min(s.foot, s.head) - 2.6 && x < Math.max(s.foot, s.head) + 1;
};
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
  const tier = TIER[ctx.q.name] ?? 1;
  const batch = (geo, mat, cap) => {
    geo.setAttribute('iAnim', attr(cap, 4)); geo.setAttribute('iTint', attr(cap, 3));
    return { mesh: instanced(geo, mat, cap), cap, anim: geo.attributes.iAnim, tint: geo.attributes.iTint, n: 0 };
  };
  const lods = chars.map(c => [c.near, c.mid, c.low].map((geo, k) => batch(geo, c.material, LOD_CAP[k])));
  // every shadow comes from the coarse figure, and only in the first cascade: these
  // batches have no instances except while that map is drawn
  const casters = chars.map(c => {
    const b = batch(c.caster, c.material, CAST_CAP); b.mesh.castShadow = true; b.mesh.customDepthMaterial = c.depth;
    b.mesh.onBeforeShadow = (_r, _o, _c, light) => { b.mesh.count = light.right < 60 ? b.n : 0; };
    b.mesh.onBeforeRender = b.mesh.onAfterShadow = () => { b.mesh.count = 0; };
    return b;
  });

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
    color: 'diffuseColor.rgb = min(diffuseColor.rgb * mix(vTint, vec3(1.), step(.78, vCellUv.y)), max(diffuseColor.rgb, vec3(.78)));',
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
    if (onEscalator(i, x, z, level)) return null;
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
  const make = () => ({ on: false, kind: '', wait: 0, gx: 0, gz: 0, path: 0, X: 0, y: 0, z: 0, level: 0, yaw: 0, face: 0, type: 'walk', axis: 0, dir: 1, lane: 0, laneT: 0, off: 0, offT: 0, v: 0, vmax: 1, phase: 0, scale: 1, c: 0, tint: null, fade: 0, clip: 0, blend: 1, x0: 0, x1: 0, hx: 0, hz: 0, hop: 0, area: null });
  const near = Array.from({ length: NEAR_MAX + AREA_MAX }, make);
  /** Dress slot `a` for a place: nobody within 6 m wears the same, nor has the same face within 3.5 m. */
  const person = (a, X, z, level) => {
    let c = 0, tint = null;
    for (let t = 0; t < 7; t++) {
      c = pickChar(); tint = r.pick(chars[c].tints); let twin = false;
      for (const o of near) if (o.on && o.c === c && o.level === level) { const d = Math.hypot(o.X - X, o.z - z); if (d < 3.5 || (d < 6 && o.tint === tint)) { twin = true; break; } }
      if (!twin) break;
    }
    a.c = c; a.tint = tint; a.scale = r.range(.94, 1.045); a.phase = r();
    a.vmax = chars[c].stride / 1.1667 * a.scale * r.range(.94, 1.18); a.off = a.offT = 0; a.v = 0; a.clip = 1; a.area = null; a.hop = Math.floor(r() * 16);
  };
  const freeSlot = () => near.find(a => !a.on);

  /** Is there `gap` metres of room round (X, z)? */
  const roomy = (X, z, level, gap) => { for (const o of near) if (o.on && o.level === level && Math.abs(o.X - X) < gap && Math.hypot(o.X - X, o.z - z) < gap) return false; return true; };
  const anywhere = level => { const [a, b] = r.pick(bandsOf(level)); return r.range(a, b); };
  /** Side of the canyon for a newcomer: two in three on the visitor's. */
  const pickSide = () => (r.chance(.67) ? 1 : -1) * (ctx.player.z < 0 ? -1 : 1);
  /** A walking line on `level`: { lane (signed z), path (side whose garden path it follows, or 0) }. */
  const route = (level, X) => {
    const side = pickSide();
    if (level === 0 && r.chance(.45)) return { lane: gardenPath(X, side), path: side };
    return { lane: side * anywhere(level), path: 0 };
  };
  /** As many one way as the other. */
  const evenDir = () => { let n = 0; for (const o of near) if (o.on && o.type === 'walk') n += o.dir; return r.chance(clamp(.5 - n * .06, .1, .9)) ? 1 : -1; };
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere();
  const inView = (X, y, z, rad) => { sph.center.set(X - ctx.originX, y + 1, z); sph.radius = rad; return frustum.intersectsSphere(sph); };
  /** In front of the visitor, inside the picture? Uses the player, since the camera lags one frame after a jump. */
  const ahead = (X, z) => {
    const p = ctx.player, d = p.dir(), dx = X - p.X, dz = z - p.z, along = dx * d.x + dz * d.z;
    return along > 0 && Math.abs(dz * d.x - dx * d.z) < along * Math.tan(ctx.camera.fov * Math.PI / 360) * ctx.camera.aspect + 1.5;
  };
  /** May a new person appear here? fill: the visitor has just arrived; otherwise nobody may pop into view. */
  const unseen = (X, y, z, fill) => {
    const p = ctx.player, d = Math.hypot(X - p.X, y - p.y, z - p.z);
    if (d > LOCAL_R - 3) return false;
    if (fill) return d > (ahead(X, z) ? 14 : 5);
    return d > 60 || (d > 24 && !inView(X, y, z, 2));
  };
  const alongX = () => ctx.player.X + (r.chance(.5) ? 1 : -1) * r() * (LOCAL_R - 5)      /* evenly spread */;
  const heading = a => a.axis === 0 ? (a.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (a.dir > 0 ? 0 : Math.PI);

  function place(a, X, z, y, level, fill) {
    a.on = true; a.X = X; a.z = z; a.y = y; a.level = level; a.hx = X; a.hz = z; a.fade = fill ? 1 : 0; return a;
  }
  const spawners = {
    walk(level, fill) {
      const X = alongX(), { lane, path } = route(level, X), dir = evenDir(), off = dir * r.range(.1, path ? .85 : .5), z = lane + off;
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill) || !roomy(X, z, level, 1.8)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a, X, z, level);
      Object.assign(a, { type: 'walk', kind: 'walk', axis: 0, dir, path, lane, laneT: lane, off, offT: off, v: a.vmax, clip: 0 });
      place(a, X, z, y, level, fill); a.yaw = heading(a);
      if (path || !r.chance(.4)) return 1;
      let n = 1;                                                          // friends walking abreast
      for (let k = r.chance(.3) ? 2 : 1; k > 0; k--) {
        const b = freeSlot(), dz = (k === 1 ? -dir : dir) * r.range(.66, .8), z2 = z + dz, X2 = X + r.range(-.25, .25); if (!b || footing(X2, z2, level) == null) continue;
        person(b, X2, z2, level); Object.assign(b, { type: 'walk', kind: 'walk', axis: 0, dir, path: 0, lane, laneT: lane, off: off + dz, offT: off + dz, v: a.vmax, vmax: a.vmax, clip: 0 });
        place(b, X2, z2, y, level, fill); b.yaw = a.yaw; n++;
      }
      return n;
    },
    group(level, fill) {
      let X = alongX(), z;
      const i = bayAt(X), plaza = planOf(i).bridges.find(b => b.level === level && b.kind === 'plaza');
      if (plaza && r.chance(.4)) { X = i * BAY + plaza.x + r.range(-.42, .42) * plaza.w; z = r.range(-23, 23); }
      else z = pickSide() * (r.pick(level === 0 ? [34, 37.5, 40.5, 42.5, 22] : level === 5 ? [28.2, 31, 43.8, 44.4, 50, 58, 93.4] : [28.1, 28.8, 36.6, 39.8, 41, 42.6]) + r.range(-.5, .5));
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill) || !roomy(X, z, level, 2.6)) return 0;
      const n = r.chance(.4) ? 2 : r.chance(.45) ? 3 : r.chance(.5) ? 4 : r.int(5, 8), rad = .4 + n * .1, a0 = r.range(0, 6.3); let made = 0;
      for (let k = 0; k < n; k++) {
        const an = a0 + k / n * 6.283 + r.range(-.25, .25), q = rad * r.range(.85, 1.2), x2 = X + Math.cos(an) * q, z2 = z + Math.sin(an) * q;
        if (footing(x2, z2, level) == null) continue;
        const a = freeSlot(); if (!a) break; person(a, x2, z2, level); a.type = 'stand'; a.kind = 'group'; place(a, x2, z2, y, level, fill);
        a.yaw = a.face = Math.atan2(X - x2, z - z2) + r.range(-.35, .35); made++;
      }
      return made;
    },
    lean(level, fill) {
      if (level === 0) return spawners.group(level, fill);
      const X = alongX(), s = pickSide(), z = s * 26.55, x = X - bayAt(X) * BAY;
      if (planOf(bayAt(X)).bridges.some(b => b.level === level && Math.abs(x - b.x) < b.w / 2 + .6)) return 0;
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill) || !roomy(X, z, level, 1)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a, X, z, level); a.type = a.kind = 'lean'; place(a, X, z, y, level, fill); a.yaw = a.face = (s > 0 ? Math.PI : 0) + r.range(-.1, .1);
      if (r.chance(.4)) { const b = freeSlot(), X2 = X + .75; if (b && footing(X2, z, level) != null) { person(b, X2, z, level); b.type = 'stand'; b.kind = 'lean'; place(b, X2, s * 26.9, y, level, fill); b.yaw = b.face = Math.atan2(-1, -s * .6); return 2; } }
      return 1;
    },
    /** On benches: the timber edge of the planted beds, the galleries by the glass, the edge of the roof. */
    sit(level, fill) {
      const i = bayAt(alongX()); if (level === 0 || kindOf(i) !== 'std' || heroOf(i)) return spawners.group(level, fill);
      const p = planOf(i); let x, z, out, y = level * DECK_PITCH, half = .9;
      const g = p.portals.filter(q => q.level === level);
      if (level === 5) { out = pickSide(); x = r.int(-4, 4) * 14 + 7; z = out * 95.33; }
      else if (g.length && r.chance(.25)) { const q = r.pick(g); out = q.side; x = (q.x0 + q.x1) / 2 + (r.chance(.5) ? .3 : -.3) * (q.x1 - q.x0); z = out * 92.78; y += .03; half = 1.2; }
      else {
        const side = pickSide(), beds = p.beds.filter(b => b.level === level && b.side === side); if (!beds.length) return 0;
        const b = r.pick(beds); out = b.side; z = (out > 0 ? b.z1 : b.z0) + out * .15; half = (b.x1 - b.x0) / 2 - 1.1; x = (b.x0 + b.x1) / 2; if (half < .3) return 0;
      }
      const n = r.chance(.35) ? 1 : r.chance(.65) ? 2 : 3; x += r.range(-1, 1) * Math.max(0, half - n * .35); let made = 0;
      for (let k = 0; k < n; k++) {
        const X = i * BAY + x + (k - (n - 1) / 2) * .7; if (!unseen(X, y, z, fill) || !roomy(X, z, level, .6)) continue;
        if (published && ctx.chunks.live.get(i)?.lod === 0 && !ctx.chunks.blocked(X, y, z, .05)) continue;      // no bench here after all
        const a = freeSlot(); if (!a) break; person(a, X, z, level); a.type = a.kind = 'sit'; place(a, X, z, y, level, fill);
        a.yaw = a.face = (out > 0 ? 0 : Math.PI) + (n > 1 ? ((n - 1) / 2 - k) * .3 * -out : 0) + r.range(-.12, .12); made++;
      }
      return made;
    },
    bridge(level, fill) {
      const i = bayAt(alongX()), p = planOf(i);
      const list = level === 0 ? p.footbridges : p.bridges.filter(b => b.level === level);
      if (!list.length || (level === 0 && kindOf(i) !== 'std')) return 0;
      const b = r.pick(list), dir = r.chance(.5) ? 1 : -1, off = level === 0 ? r.range(-1.2, 1.2) : bridgeOffset(b, r.range(-.5, .5)), X = i * BAY + b.x + off, z = r.range(-1, 1) * (level === 0 ? 18 : 25);
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill) || !roomy(X, z, level, 1.8)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a, X, z, level); a.type = a.kind = 'bridge'; a.axis = 1; a.dir = dir; a.lane = a.laneT = i * BAY + b.x; a.off = a.offT = off;
      a.x1 = level === 0 ? 20 : r.range(29, 31); a.x0 = -a.x1; a.v = a.vmax; a.clip = 0; place(a, X, z, y, level, fill); a.yaw = heading(a); return 1;
    },
    gallery(level, fill) {
      const i = bayAt(alongX()), list = planOf(i).portals.filter(q => q.level === level);
      if (!list.length) return 0;
      const g = r.pick(list), X = i * BAY + r.range(g.x0 + 3, g.x1 - 3), z = g.side * r.range(45, 92);
      const y = footing(X, z, level); if (y == null || !unseen(X, y, z, fill) || !roomy(X, z, level, 1.8)) return 0;
      const a = freeSlot(); if (!a) return 0; person(a, X, z, level); a.type = a.kind = 'gallery'; a.axis = 1; a.dir = r.chance(.5) ? 1 : -1; a.lane = a.laneT = X;
      a.x0 = g.side > 0 ? 43 : -94; a.x1 = g.side > 0 ? 94 : -43; a.v = a.vmax; a.clip = 0; place(a, X, z, y, level, fill); a.yaw = heading(a);
      if (r.chance(.35)) a.type = 'stand', a.face = a.yaw, a.clip = 1, a.v = 0;
      return 1;
    },
  };

  /* ---------- the far population ---------- */
  const far = Array.from({ length: FAR_MAX }, () => ({ on: false, X: 0, y: 0, z: 0, level: 0, vx: 0, vz: 0, path: 0, off: 0, z0: 0, z1: 0, yaw: 0, c: 0, tint: null, scale: 1, phase: 0 }));
  const last = Array.from({ length: 6 }, () => ({ X: 1e9, z: 0, vx: 0 }));      // latest figure on each ground, for company
  function farSpawn(f, level, fill) {
    const p = ctx.player;
    let dx = r.range(-FAR_X, FAR_X);
    if (!fill) dx = Math.sign(dx || 1) * r.range(FAR_X * .65, FAR_X);
    const X = p.X + dx, i = bayAt(X), kind = kindOf(i);
    if (X < X_WEST + 2 || X > X_EAST - 2 || kind === 'gate' || heroOf(i)) return false;      // the districts drawn in detail bring their own
    const s = r.chance(.5) ? 1 : -1, c = pickChar(), speed = chars[c].stride / 1.1667 * r.range(.9, 1.15);
    f.level = level; f.y = level * DECK_PITCH; f.c = c; f.tint = r.pick(chars[c].tints); f.scale = r.range(.94, 1.045); f.phase = r(); f.vx = f.vz = f.path = 0; f.X = X;
    const u = r(), list = planOf(i).bridges.filter(b => b.level === level);
    if (u < .12 && list.length && !(level === 0)) {
      const b = r.pick(list); f.X = i * BAY + b.x + bridgeOffset(b, r.range(-.5, .5)); f.z = r.range(-26, 26); f.vz = speed * s; f.z0 = -28; f.z1 = 28;
    } else {
      if (level === 0 && kind !== 'std') f.z = s * r.range(72, 80);
      else if (level === 0) { if (u < .45) { f.path = s; f.off = r.range(-.8, .8); f.z = gardenPath(X, s) + f.off; } else f.z = s * anywhere(0); }
      else f.z = s * (u > .9 ? 26.55 : anywhere(level));
      if (u < .55) f.vx = speed * (r.chance(.5) ? 1 : -1);
      if (onEscalator(i, X - i * BAY, f.z, level)) f.z = s * r.range(35.8, 38);
      const q = last[level];                                             // most keep company
      if (!f.path && Math.abs(q.X - p.X) < FAR_X && r.chance(.62)) { f.X = q.X + r.range(-.9, .9); f.z = q.z + (Math.abs(q.z) < 26.8 ? 0 : r.range(-.8, .8)); f.vx = q.vx; }
      else if (!f.path) { q.X = f.X; q.z = f.z; q.vx = f.vx; }
    }
    f.yaw = f.vx ? (f.vx > 0 ? Math.PI / 2 : -Math.PI / 2) : f.vz ? (f.vz > 0 ? 0 : Math.PI) : Math.abs(f.z) < 26.7 ? (f.z > 0 ? Math.PI : 0) : r.range(0, 6.3);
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
        let X, z, t = 0; do { X = r.range(ar.X0, ar.X1); z = r.range(ar.z0, ar.z1); } while (++t < 12 && (!roomy(X, z, -1, 1.2) || (Math.abs(ar.y - p.y) < 3 && Math.hypot(X - p.X, z - p.z) < (ahead(X, z) ? 14 : 5))));
        const a = freeSlot(); if (!a || t > 11) break; person(a, X, z, -1); a.kind = 'area';
        const walking = r.chance(.45); a.type = walking ? 'area' : 'stand'; a.axis = 0; a.dir = r.chance(.5) ? 1 : -1; a.lane = a.laneT = z; a.x0 = ar.X0; a.x1 = ar.X1; a.v = walking ? a.vmax : 0; a.clip = walking ? 0 : 1;
        place(a, X, z, ar.y, -1, true); a.yaw = a.face = walking ? heading(a) : r.range(0, 6.3); a.area = ar; used++;
      }
    }
  }

  /* ---------- per frame ---------- */
  const head = new Int32Array(2048), next = new Int32Array(near.length);
  const cellOf = (X, z) => ((Math.floor(X / 1.6) * 73856093) ^ (Math.floor(z / 1.6) * 19349663)) & 2047;
  let level = -9, lastX = 1e12, lastY = 1e12, refill = true, clock = 1, frameNo = 0, active = 0, drawn = 0, hourMul = 1, galeMul = 1, unsafe = false, arrived = true;
  const roofAir = { x: 0, y: 0, z: 0, speed: 0 }, brace = { x: 0, z: 0 };      // wind at the roof, and how far a body leans into it
  ctx.on('teleport', () => { refill = arrived = true; });
  ctx.on('hour', () => { refill = true; });

  function weather() {
    const c = ctx.climate, w = c ? Math.max(+c.gust || 0, typeof c.wind === 'number' ? c.wind : 0) : 0;
    galeMul = clamp(1 - clamp((w - 13) / 14, 0, 1) * .65 - (c?.dust ? Math.min(1, +c.dust) * .7 : 0), .08, 1);
    unsafe = (c?.wind || 0) > (unsafe ? SAFE : UNSAFE);
  }

  function manage(dt) {
    const p = ctx.player, h = ctx.env.hour ?? 15;
    const k = clamp(Math.floor((p.y + 9) / DECK_PITCH), 0, 5);
    const onGround = p.y - k * DECK_PITCH < 40 && p.y > -10 && Math.abs(p.z) < 100 && p.X > X_WEST - 40 && p.X < X_EAST + 40;
    const lv = onGround ? k : -9;
    if (lv !== level || Math.hypot(p.X - lastX, p.y - lastY) > 45) refill = arrived = true;
    level = lv; lastX = p.X; lastY = p.y;
    clock += dt; if (clock < .25 && !refill) return; clock = 0;
    published = !!(ctx.systems.public?.buildVariant || ctx.systems.public?.buildBay);
    weather();
    hourMul = curve(level === 5 ? ROOF : STREET, h) * (level === 5 && unsafe ? 0 : galeMul);

    const have = { walk: 0, group: 0, lean: 0, sit: 0, bridge: 0, gallery: 0 };
    for (const a of near) {
      if (!a.on || a.area) continue;
      if (Math.hypot(a.X - p.X, a.y - p.y, a.z - p.z) > LOCAL_R + 5) a.on = false;
      else if (arrived && !unseen(a.X, a.y, a.z, true)) a.on = false;         // nobody in a newcomer's face
      else if (a.level === level) {
        if (level === 5 && unsafe && a.type !== 'flee') { if (Math.hypot(a.X - p.X, a.z - p.z) > 75 || !inView(a.X, a.y, a.z, 2)) { a.on = false; continue; } shelter(a); }
        if (a.kind in have) have[a.kind]++;
      }
    }
    arrived = false;
    if (level >= 0) {
      for (const type in MIX) {
        const want = Math.round(MIX[type] * Math.sqrt(density) * hourMul * (level === 0 && type === 'walk' ? .8 : 1));
        let tries = refill ? want * 4 : 6;
        while (have[type] < want && tries-- > 0) have[type] += spawners[type](level, refill);
        // thin out, unseen, when the hour or the weather empties the streets
        if (have[type] > want * 1.3 + 2) for (const a of near) { if (have[type] <= want) break; if (a.on && !a.area && a.level === level && a.kind === type && (refill || !inView(a.X, a.y, a.z, 2))) { a.on = false; have[type]--; } }
      }
    }
    // far figures: most on the grounds nearest the eye
    const eyeK = clamp(Math.round(p.y / DECK_PITCH), 0, 5), visible = p.y > -20 && p.X > X_WEST - 600 && p.X < X_EAST + 600;
    let n = 0;
    const budget = visible ? Math.round(FAR_MAX * density) : 0, weight = [];
    let sum = 0;
    for (let q = 0; q <= 5; q++) { const w = curve(q === 5 ? ROOF : STREET, h) * (q === 5 && unsafe ? 0 : galeMul) * [1, .8, .55, .35, .25, .2][Math.abs(q - eyeK)]; weight.push(w); sum += w; }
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

  const turnTo = (a, yaw, dt) => { const d = Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw)); a.yaw += clamp(d, -4.5 * dt, 4.5 * dt); };

  /** Send someone on the roof to the lift lobby of their bay. */
  function shelter(a) { a.type = 'flee'; a.wait = r() * 2.5; a.gx = a.gz = 0; a.vmax = r.range(2.1, 2.8); a.path = 0; }
  function fleeOne(a, dt) {
    a.wait -= dt; if (a.wait > 0) return;
    const i = bayAt(a.X), x = a.X - i * BAY, az = Math.abs(a.z), s = a.z < 0 ? -1 : 1;
    if ((az < 45.5 && Math.abs(az - 43) < .6 && Math.abs(x) < 6.5) || a.wait < -45) { a.fade -= dt * 3; if (a.fade <= 0) a.on = false; return; }   // through the doors
    if (((frameNo + a.hop) & 3) === 0 || !(a.gx || a.gz)) {
      const behind = az > 43.5;                                           // level with or beyond the lift tower: round it first
      let gx = 0, gz = 0;
      if (Math.abs(x) > (behind ? 10.8 : 6)) gx = -Math.sign(x); else if (behind && Math.abs(x) < 9.8) gx = Math.sign(x) || 1; else gz = s * Math.sign(43 - az);
      const free = (u, w) => footing(a.X + u * .8, a.z + w * .8, a.level, a.y) != null;
      if (!free(gx, gz)) { const k = a.hop & 1 ? 1 : -1; [gx, gz] = [gz * k, gx * k]; if (!free(gx, gz)) { a.hop ^= 1; gx = -gx; gz = -gz; } }
      a.gx = gx; a.gz = gz;
    }
    a.v += clamp(a.vmax - a.v, -3 * dt, 3 * dt); const step = a.v * Math.min(dt, .06);
    a.X += a.gx * step; a.z += a.gz * step; a.phase = (a.phase + step / (chars[a.c].stride * a.scale)) % 1; a.clip = Math.max(0, a.clip - 4 * dt);
    turnTo(a, Math.atan2(a.gx, a.gz), dt);
    if (((frameNo + a.hop) & 7) === 1) { const y = footing(a.X, a.z, a.level, a.y); if (y != null) a.y = y; }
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
    let quick = .6, reach = 1.9;                                          // sideways speed and range
    if (Math.abs(p.y - a.y) < 1.5) {
      const rx = p.X - a.X, rz = p.z - a.z, ahead = rx * hx + rz * hz, side = a.axis === 0 ? rz : rx;
      if (ahead > 0 && ahead < 7 && Math.abs(side) < 1.5) {
        steer = side > 0 ? -1.4 : 1.4; quick = 1.1; reach = 3.6;
        if (ahead < 2.2 && Math.abs(side) < .9) a.dir = -a.dir;           // no way round: turn back
      } else if ((p.speed || 0) < .3) {                                   // leave the view of someone standing still
        const d = p.dir(), along = -(rx * d.x + rz * d.z), lat = rx * d.z - rz * d.x, g = a.axis === 0 ? d.x : -d.z;
        if (along > 0 && along < SIGHT && Math.abs(lat) < SIGHT_HW && Math.abs(g) > .3) { steer = lat * g < 0 ? -1.2 : 1.2; quick = 1; reach = 3.6; }
      }
    }
    if (steer) a.offT = clamp(a.off + steer * .7, -reach, reach);
    const ds = clamp(a.offT - a.off, -quick * dt, quick * dt); a.off += ds;
    if (a.type === 'walk' && a.path) a.laneT = gardenPath(a.X, a.path);
    a.lane += clamp(a.laneT - a.lane, -.9 * dt, .9 * dt);
    a.v += clamp(want - a.v, -2.5 * dt, 1.2 * dt);
    const step = a.v * dt;
    if (a.axis === 0) { a.X += a.dir * step; a.z = a.lane + a.off; } else { a.z += a.dir * step; a.X = a.lane + a.off; }
    a.phase = (a.phase + step / (chars[a.c].stride * a.scale)) % 1;
    turnTo(a, heading(a) + (a.axis === 0 ? -a.dir : a.dir) * ds / Math.max(dt, 1e-3) * .35 * (a.v > .1 ? 1 : 0), dt);
    a.clip += clamp((a.v < .22 ? 1 : 0) - a.clip, -4 * dt, 4 * dt);

    if (a.type === 'area') { if ((a.dir > 0 && a.X > a.x1) || (a.dir < 0 && a.X < a.x0)) a.dir = -a.dir; return; }
    if (a.axis === 1 && (a.dir > 0 ? a.z > a.x1 : a.z < a.x0)) {
      if (a.type === 'bridge') {                    // step off the bridge and join the boulevard
        a.type = 'walk'; const side = Math.sign(a.z) || 1; a.lane = a.z; a.off = a.offT = 0; a.axis = 0; a.dir = r.chance(.5) ? 1 : -1;
        a.kind = 'walk'; a.path = a.level === 0 ? side : 0; a.laneT = a.level === 0 ? gardenPath(a.X, side) : side * r.range(27, 31);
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
    const p = ctx.player; if (a.type === 'sit' || Math.abs(p.y - a.y) > 1.6 || p.mode === 'ride') return;
    let dx = a.X - p.X, dz = a.z - p.z; const d = Math.hypot(dx, dz);
    if (d >= GAP) return;
    if (d < 1e-3) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    const X = p.X + dx * GAP, z = p.z + dz * GAP;
    if (a.area || footing(X, z, a.level, a.y) != null) { a.X = X; a.z = z; }
    else a.X = p.X + (dx >= 0 ? GAP : -GAP);
    if (a.axis === 0) a.off = a.z - a.lane; else a.off = a.X - a.lane;
  }

  const rowOf = c => chars[c].row;
  /** Add one figure to a batch. tx, tz: how far the head leans over per metre of height. */
  function put(l, x, y, z, cos, sin, scale, tint, fade, rowA, rowB, blend, tx, tz) {
    const back = tx * sin + tz * cos; if (back < 0) { tx -= back * .7 * sin; tz -= back * .7 * cos; }      // walking with the wind one hardly leans
    const n = l.n++, m = l.mesh.instanceMatrix.array, o = n * 16;
    m[o] = cos * scale; m[o + 1] = 0; m[o + 2] = -sin * scale; m[o + 3] = 0;
    m[o + 4] = tx * scale; m[o + 5] = scale; m[o + 6] = tz * scale; m[o + 7] = 0;
    m[o + 8] = sin * scale; m[o + 9] = 0; m[o + 10] = cos * scale; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const an = l.anim.array, t = l.tint.array;
    an[n * 4] = rowA; an[n * 4 + 1] = rowB; an[n * 4 + 2] = blend; an[n * 4 + 3] = fade;
    t[n * 3] = tint[0]; t[n * 3 + 1] = tint[1]; t[n * 3 + 2] = tint[2];
  }
  /** Put one figure into the mesh or sprite list its distance calls for. */
  function draw(X, y, z, yaw, c, scale, tint, fade, rowA, rowB, blend, moving, phase, cam, minLod, sitting) {
    const x = X - ctx.originX, dx = x - cam.x, dy = y - cam.y + 1, dz = z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!inView(X, y, z, d < 30 ? 5 : 1.5)) return;
    const ch = chars[c], q = d / tier, flat = dx * dx + dz * dz;
    if (flat < .36 && Math.abs(dy) < 2) fade = Math.min(fade, smooth(.3, .55, Math.sqrt(flat)));      // never a face against the lens
    let lod = q < LOD_R[0] ? 0 : q < LOD_R[1] ? 1 : q < LOD_R[2] ? 2 : 3; if (lod < minLod) lod = minLod;
    const cos = Math.cos(yaw), sin = Math.sin(yaw), fy = y - (sitting ? ch.seat : ch.foot) * scale, roof = y > 499 && !sitting, tx = roof ? brace.x : 0, tz = roof ? brace.z : 0;
    drawn++;
    while (lod < 3 && lods[c][lod].n >= lods[c][lod].cap) lod++;
    if (lod < 3) {
      put(lods[c][lod], x, fy, z, cos, sin, scale, tint, fade, rowA, rowB, blend, tx, tz);
      if (d < CAST_R * tier && fade > .5 && casters[c].n < CAST_CAP) put(casters[c], x, fy, z, cos, sin, scale, tint, 1, rowA, rowB, blend, tx, tz);
    } else if (spr.n < SPR && fade > .5) {
      const n = spr.n++, m = spr.mesh.instanceMatrix.array, o = n * 16;
      m[o] = scale; m[o + 1] = m[o + 2] = m[o + 3] = m[o + 4] = 0; m[o + 5] = scale; m[o + 6] = m[o + 7] = m[o + 8] = m[o + 9] = 0; m[o + 10] = scale; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = fy; m[o + 14] = z; m[o + 15] = 1;
      const a = ((Math.round((Math.atan2(cam.x - x, cam.z - z) - yaw) / (Math.PI / 4)) % 8) + 8) % 8;
      const pose = sitting ? 5 : moving ? Math.floor(phase * 4) & 3 : 4;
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
    for (const l of lods) for (const b of l) b.n = 0;
    for (const b of casters) b.n = 0;
    // body lean in the wind on the roof: drag over weight, about v^2 / 1750, tops out at 14 degrees
    if (p.y > 380 && ctx.climate?.local) { ctx.climate.local(p.X, 501.2, 30, roofAir); const v = roofAir.speed || 0, k = -Math.min(.25, v * v / 1750) / (v || 1), e = 1 - Math.exp(-dt * 2.5); brace.x += (roofAir.x * k - brace.x) * e; brace.z += (roofAir.z * k - brace.z) * e; }
    spr.n = 0; blobs.count = 0; active = 0; drawn = 0;
    const outside = Math.abs(p.z) > 104 && p.y < 495;            // the mirror is opaque from the desert

    for (let i = 0; i < near.length; i++) {
      const a = near[i]; if (!a.on) continue;
      active++;
      if (a.type === 'flee') fleeOne(a, dt);
      else if (a.type === 'walk' || a.type === 'bridge' || a.type === 'gallery' || a.type === 'area') walkOne(a, dt, i);
      else if (a.type === 'stand' || a.type === 'lean') {
        // drift back after making way
        a.X += clamp(a.hx - a.X, -.25 * dt, .25 * dt); a.z += clamp(a.hz - a.z, -.25 * dt, .25 * dt);
        a.yaw = a.type === 'lean' ? a.face : a.face + Math.sin(t * .23 + i * 2.1) * .22;
      }
      giveWay(a);
      if (a.type !== 'flee' || a.fade > .99) a.fade = Math.min(1, a.fade + dt * 1.3);
      if (outside || (p.y < -20 && a.y > -20)) continue;
      const ch = chars[a.c], row = rowOf(a.c);
      let rowA, rowB, blend;
      const walking = a.clip < .5 && (a.type !== 'flee' || a.wait <= 0) && a.type !== 'stand' && a.type !== 'lean' && a.type !== 'sit';
      if (a.type === 'sit') { rowA = rowB = row + CLIP.sit; blend = 0; }
      else if (a.type === 'lean' && Math.abs(a.X - a.hx) + Math.abs(a.z - a.hz) < .3) { rowA = rowB = row + CLIP.lean; blend = 0; }
      else {
        const it = ((t + i * .731) / ch.idle % 1) * IDLE_FRAMES, i0 = row + CLIP.idle + Math.floor(it);
        if (a.clip >= 1) { rowA = i0; rowB = row + CLIP.idle + (Math.floor(it) + 1) % IDLE_FRAMES; blend = it % 1; }
        else {
          const wt = a.phase * WALK_FRAMES, w0 = row + CLIP.walk + Math.floor(wt) % WALK_FRAMES;
          if (a.clip <= 0) { rowA = w0; rowB = row + CLIP.walk + (Math.floor(wt) + 1) % WALK_FRAMES; blend = wt % 1; }
          else { rowA = w0; rowB = i0; blend = a.clip; }
        }
      }
      draw(a.X, a.y, a.z, a.yaw, a.c, a.scale, a.tint, a.fade, rowA, rowB, blend, walking, a.phase, cam, 0, a.type === 'sit');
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
      draw(f.X, f.y, f.z, f.yaw, f.c, f.scale, f.tint, 1, rowA, rowA, 0, moving, f.phase, cam, 1, false);
    }

    for (const l of lods) for (const d of l) {
      d.mesh.count = d.n; d.mesh.visible = d.n > 0;
      if (d.n) { send(d.mesh.instanceMatrix, 0, d.n * 16); send(d.anim, 0, d.n * 4); send(d.tint, 0, d.n * 3); }
    }
    for (const d of casters) { d.mesh.count = 0; d.mesh.visible = d.n > 0; if (d.n) { send(d.mesh.instanceMatrix, 0, d.n * 16); send(d.anim, 0, d.n * 4); } }
    spr.mesh.count = spr.n; spr.mesh.visible = spr.n > 0;
    if (spr.n) { send(spr.mesh.instanceMatrix, 0, spr.n * 16); send(spr.cell, 0, spr.n); send(spr.tint, 0, spr.n * 3); }
    blobs.visible = blobs.count > 0; if (blobs.count) send(blobs.instanceMatrix, 0, blobs.count * 16);
  }

  return {
    update, addArea,
    /** everyone near the visitor, for tests; read only */
    agents: near,
    /** people simulated now, near and far */
    get count() { return active; },
    /** people inside the view at the last frame */
    get drawn() { return drawn; },
    get density() { return density; },
    /** 0..1, share of the full crowd */
    setDensity(v) { density = clamp(v, 0, 1); refill = true; for (const a of near) if (!a.area) a.on = false; for (const f of far) f.on = false; },
    stats: () => ({ near: near.filter(a => a.on).length, far: far.filter(f => f.on).length, lods: [0, 1, 2].map(k => lods.reduce((s, l) => s + l[k].n, 0)), casts: casters.reduce((s, b) => s + b.n, 0), sprites: spr.n, level, tris: chars.map(c => c.tris) }),
  };
}
