// Planting: the canyon-floor forest, the boulevard and roof beds, the bridge
// gardens, trailing growth off every deck edge, and whatever terraces and ledges
// the buildings offer. Placement is worked out once per variant; each level of
// detail draws the same plants in a cheaper way.
import * as THREE from 'three';
import { U, patch } from '../core/shared.js';
import { glb } from '../core/assets.js';
import { rng, hash } from '../core/rng.js';
import { plan } from '../layout.js';
import { BAY, EDGE, kindOf } from '../config.js';
import { makeAtlas, CELL } from './greenery-atlas.js';
import { SPECIES, tree, blob, shrub, tuft, mat, vine, hedge, wallPatch } from './greenery-plants.js';

let api = null;
/** Part for plants at given spots: [{ x, y, z, s?, yaw?, type?: species | 'date_palm' }], x bay-local. */
export const plantAt = (list, lod = 0) => api?.plantAt(list, lod) || null;

// ---------------------------------------------------------------- materials
const VPARS = /* glsl */`
uniform float uTime, uOriginX; uniform vec3 uWind; attribute vec2 aWind; varying float vLeaf;`;
const SWAY = /* glsl */`
{
  #ifdef USE_INSTANCING
    mat4 gm = modelMatrix * instanceMatrix;
  #else
    mat4 gm = modelMatrix;
  #endif
  vec3 o = gm[3].xyz; float ph = (o.x + uOriginX) * .37 + o.z * .61;
  // the canyon is sheltered; the roof takes the full gale
  float sp = clamp(length(uWind.xz) / 20., 0., 1.6) * mix(.5, 1., smoothstep(250., 520., o.y));
  vec2 wd = normalize(uWind.xz + vec2(1e-4));
  float gust = sin(uTime * (1.1 + sp) + ph - dot(o.xz, wd) * .09);
  vec3 wo = vec3(wd.x, 0., wd.y) * aWind.x * (sp * sp * (.9 + .7 * gust) + .05 * sin(uTime * 1.4 + ph));
  float fl = aWind.y * (.018 + .16 * sp * sp) * sin(uTime * (3. + 6. * sp) + ph + dot(position, vec3(3.1, 2.3, 4.7)));
  wo += vec3(fl * .6, fl * .8, -fl * .5);
  mat3 m3 = mat3(gm); transformed += transpose(m3) * wo / max(dot(m3[0], m3[0]), 1e-4);
  vLeaf = min(aWind.y * 4., 1.);
}`;

function foliage(material, key) {
  return patch(material, 'green-' + key, {
    vPars: VPARS, vertex: SWAY, fPars: 'varying float vLeaf;',
    // normals are authored to point out of the crown on both faces of a leaf card
    normal: 'normal = mix(normal, normalize(vNormal), vLeaf);',
    // light through the leaf when the sun is behind it; directLight already carries the shadow
    final: /* glsl */`{
      vec3 lnV = normalize(vWP - cameraPosition);
      float back = pow(max(dot(lnV, uSunDir), 0.), 3.);
      vec3 nw = inverseTransformDirection(normal, viewMatrix);
      float thin = back * .75 + max(-dot(nw, uSunDir), 0.) * .22 + .045;
      gl_FragColor.rgb += vLeaf * diffuseColor.rgb * vec3(1.25, 1.35, .5) * (directLight.color * thin * RECIPROCAL_PI + (uSkyAmb * .07 + lnArt(vWP) * vec3(.07, .062, .04)));
    }`,
  });
}
function depthOf(material) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map, alphaTest: material.alphaTest, side: THREE.DoubleSide });
  d.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY);
  };
  d.customProgramCacheKey = () => 'ln:green-depth';
  return d;
}

// ---------------------------------------------------------------- loading
const image = async path => { const i = new Image(); i.src = new URL('../../assets/' + path, import.meta.url).href; await i.decode(); return i; };

/** A CC0 model as float geometry per material, in metres, with wind weights. */
async function model(name) {
  const gltf = await glb(`trees/${name}.glb`); gltf.scene.updateMatrixWorld(true);
  const parts = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, g = new THREE.BufferGeometry(), n = src.attributes.position.count;
    for (const key of ['position', 'normal', 'uv']) {
      const a = src.attributes[key], size = a.itemSize, out = new Float32Array(n * size);
      for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
      g.setAttribute(key, new THREE.BufferAttribute(out, size));
    }
    g.setIndex(src.index); g.applyMatrix4(o.matrixWorld);
    const leaf = o.material.alphaTest > 0 || o.material.transparent || /leaf|leaves|frond/i.test(o.material.name);
    g.computeBoundingBox(); const top = g.boundingBox.max.y, p = g.attributes.position, wind = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { wind[i * 2] = .3 * Math.pow(Math.max(0, p.getY(i)) / top, 2) * Math.min(1.4, top / 8); wind[i * 2 + 1] = leaf ? .7 : 0; }
    g.setAttribute('aWind', new THREE.BufferAttribute(wind, 2)); g.userData.shared = true;
    const m = o.material.clone(); m.roughness = .8; m.metalness = 0; m.metalnessMap = null; m.roughnessMap = null;
    if (leaf) { m.alphaTest = .4; m.transparent = false; m.side = THREE.DoubleSide; }
    foliage(m, 'model');
    parts.push({ geometry: g, material: m, depthMaterial: depthOf(m), leaf, cast: leaf || name === 'date_palm' });
  });
  return parts;
}

// ---------------------------------------------------------------- instance lists
const q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function batch() {
  const map = new Map();
  return {
    add(key, x, y, z, yaw, sx, sy, sz, col) {
      let b = map.get(key); if (!b) map.set(key, b = { m: [], c: [] });
      m4.compose(v3.set(x, y, z), q4.setFromEuler(e3.set(0, yaw, 0)), s3.set(sx, sy, sz));
      for (let i = 0; i < 16; i++) b.m.push(m4.elements[i]);
      b.c.push(col[0], col[1], col[2]);
    },
    part(protos) {
      const meshes = [];
      for (const [key, b] of map) {
        const matrices = new Float32Array(b.m), colors = new Float32Array(b.c);
        const proto = protos(key.split('#')[0]);
        for (const p of proto.parts) meshes.push({ geometry: p.geometry, material: p.material, depthMaterial: p.depthMaterial, matrices, colors, cast: proto.cast && p.cast !== false, receive: true });
      }
      return meshes.length ? { meshes } : null;
    },
  };
}

export async function create(ctx) {
  const density = ctx.q.density;
  const optional = async name => { try { return await import(name); } catch { return {}; } };
  const [pub, bld, mass, marina] = await Promise.all(['./public.js', './buildings.js', './buildings-layout.js', './marina.js'].map(optional));

  const [a, b_, shrubTree, palm, vineImg, frondImg, shrubImg] = await Promise.all([
    model('broadleaf_a'), model('broadleaf_b'), model('shrubtree'), model('date_palm'),
    image('foliage/hanging_vine_rgba.webp'), image('foliage/palm_frond_rgba.webp'), image('foliage/shrub_card_rgba.webp')]);
  const smallSheet = shrubTree.find(p => p.leaf).material.map.image, broadSheet = a.find(p => p.leaf).material.map.image;
  const atlas = makeAtlas({ vine: vineImg, frond: frondImg, shrub: shrubImg, broad: broadSheet, small: smallSheet }, density > .8 ? 2048 : 1024);

  const leafMat = foliage(new THREE.MeshStandardMaterial({ map: atlas, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .78, alphaToCoverage: ctx.q.msaa > 0 }), 'atlas');
  const leafDepth = depthOf(leafMat);

  // ------------------------------------------------------------ prototypes
  const cache = new Map();
  const card = (geometry, cast = true) => ({ cast, parts: [{ geometry, material: leafMat, depthMaterial: leafDepth }] });
  const MAKE = {
    ...Object.fromEntries(Object.keys(SPECIES).flatMap(n => [[n + '0', () => card(tree(n, 0, density))], [n + '1', () => card(tree(n, 1, density))]])),
    blob: () => card(blob('blob'), false), far: () => card(blob('blob', false), false),
    bush: () => card(shrub(CELL.round, 1, 13, .48), false), bushSmall: () => card(shrub(CELL.olive, 2, 14, .46), false),
    bushDark: () => card(shrub(CELL.glossy, 3, 12, .5), false), bloom: () => card(shrub(CELL.magenta, 4, 12, .46), false),
    white: () => card(shrub(CELL.white, 5, 12, .45), false),
    grass: () => card(tuft('grass', 1.0, .7), false), reed: () => card(tuft('reed', 1.3, 2.1), false),
    cover: () => card(mat('cover'), false), coverFlower: () => card(mat('white'), false),
    vine3: () => card(vine(1, 3, 4, 5)), vine6: () => card(vine(2, 6, 4, 5)), vine10: () => card(vine(3, 10, 4, 4)),
    far6: () => card(vine(2, 6, 4, 2, 1), false),
    hedge: () => card(hedge(1)), wall: () => card(wallPatch(1)), wallFar: () => card(wallPatch(1, 1), false),
    heroA: () => ({ cast: true, parts: a }), heroB: () => ({ cast: true, parts: b_ }), heroC: () => ({ cast: true, parts: shrubTree }),
    palm: () => ({ cast: true, parts: palm }),
  };
  const proto = key => { let p = cache.get(key); if (!p) cache.set(key, p = MAKE[key]()); return p; };

  // ------------------------------------------------------------ placement
  const sites = new Map();
  /** { trees: [{s, x,y,z, yaw, k, col}], under: [...], vines: [...] } */
  function site(v, kind) {
    const id = v + kind; let out = sites.get(id); if (out) return out;
    const p = plan(v), r = rng(v, 5151, kind === 'harbour' ? 1 : 0), trees = [], under = [], vines = [], walls = [], harbour = kind === 'harbour';
    const noise = pub.noise || ((x, z) => (hash(Math.floor(x), Math.floor(z)) & 1023) / 1023);
    const bedY = (bed, x, z) => pub.bedY ? pub.bedY(v, bed, x, z) : bed.y ?? bed.level * 100 + (bed.level ? .4 : 0);
    const tint = (level, base) => {
      base ||= [1, 1, 1];
      const k = r.range(.82, 1.15), warm = r.range(-.08, .1), pale = level === 0 ? [1.34, 1.34, 1.08] : level === 1 ? [1.18, 1.17, 1.05] : [1, 1, 1];
      return [base[0] * k * pale[0] * (1 + warm), base[1] * k * pale[1], base[2] * k * pale[2] * (1 - warm)];
    };
    const addTree = (s, x, y, z, level, o = {}) => trees.push({ s, x, y, z, level, yaw: o.yaw ?? r() * 6.283, k: o.k ?? r.range(.85, 1.12), col: o.col || tint(level, o.tint), hero: o.hero, minor: o.minor });
    const addUnder = (t, x, y, z, k, level, o = {}) => {
      // nothing may reach into the slot in front of a core tower
      if (level > 0 && Math.abs(z) < 44 && Math.abs(x) - k * 1.3 < 11) k = Math.max(.25, (Math.abs(x) - 11) / 1.3);
      under.push({ t, x, y, z, level, yaw: o.yaw ?? r() * 6.283, k, sy: o.sy ?? r.range(.8, 1.25), col: o.col || tint(level, o.tint), minor: o.minor });
    };
    const bushType = level => { const u = r(); return u < .03 ? 'bloom' : u < .07 ? 'white' : u < .45 ? 'bush' : u < .72 ? 'bushDark' : 'bushSmall'; };
    /** shrubs, grasses and ground cover over a rectangle */
    const carpet = (bed, level, o = {}) => {
      const step = o.step ?? 1.6, nx = Math.max(1, Math.round((bed.x1 - bed.x0) / step)), nz = Math.max(1, Math.round((bed.z1 - bed.z0) / step));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = bed.x0 + (i + r.range(.2, .8)) * (bed.x1 - bed.x0) / nx, z = bed.z0 + (j + r.range(.2, .8)) * (bed.z1 - bed.z0) / nz, y = bedY(bed, x, z) - .05;
        const inset = Math.min(x - bed.x0, bed.x1 - x, z - bed.z0, bed.z1 - z);
        addUnder('cover', x, y, z, Math.max(.45, Math.min(step * .62, inset + .5)), level, { sy: 1, tint: (o.tint || [1, 1, 1]).map(c => c * .76), minor: o.minor });
        const u = r();
        if (u < (o.bush ?? .36)) addUnder(bushType(level), x, y, z, Math.max(.45, Math.min(r.range(.6, o.tall ?? 1.25), inset + .5)), level, { minor: o.minor });
        else if (u < (o.bush ?? .36) + (o.grass ?? .3)) addUnder('grass', x + r.range(-.4, .4), y, z + r.range(-.4, .4), r.range(.7, 1.3), level, { tint: o.tint, minor: o.minor });
      }
    };
    const clearOfCore = (x, z, radius) => Math.abs(z) + radius < 36 || Math.abs(x) - radius > 11;

    // canyon floor: a forest wherever there is no path, paving or water
    if (kind === 'std') {
      const field = pub.floorField ? (x, z) => pub.floorField(v, x, z) : (x, z) => ({ path: -9, pave: Math.abs(z) - 32, water: 2 - Math.abs(z), y: 0 });
      const features = pub.floorFeatures ? pub.floorFeatures(v) : [];
      const open = (x, z, m) => features.every(f => Math.hypot(x - f.x, z - f.z) > f.r + m);
      const grid = (step, fn) => { for (const side of [-1, 1]) for (let x0 = -70; x0 < 69; x0 += step) for (let z0 = 3; z0 < 32; z0 += step) fn(x0 + r.range(.1, .9) * step, side * (z0 + r.range(.1, .9) * step), side); };
      grid(5.6, (x, z, side) => {
        if (x >= 70 || Math.abs(z) > 31.5) return;
        const f = field(x, z); if (f.path > -.5 || f.pave > -.8 || f.water > -.6 || !open(x, z, 1)) return;
        const u = r(), az = Math.abs(z);
        let s = u < .36 ? 'broad' : u < .66 ? 'ficus' : u < .8 ? 'tall' : u < .9 ? 'olive' : 'mangrove';
        if (az < 6.5 && s !== 'olive') s = r.chance(.6) ? 'mangrove' : 'olive';
        const k = r.range(.68, 1.2);
        if (!clearOfCore(x, z, SPECIES[s].rx * k + .6)) s = 'olive';
        addTree(s, x, f.y - .1, z, 0, { k });
      });
      grid(2.9, (x, z) => {
        if (x >= 70 || Math.abs(z) > 31.8) return;
        const f = field(x, z); if (f.path > -.35 || f.pave > -.35 || f.water > -.3 || !open(x, z, 0)) return;
        const u = r(), patchy = noise(x * .11 + v * 3, z * .13);
        addUnder('cover', x, f.y - .05, z, r.range(1.2, 1.65), 0, { sy: 1, tint: [.72, .76, .74] });
        if (u < .2 + patchy * .5) addUnder(bushType(0), x, f.y - .1, z, r.range(.9, 2.1) * (f.path > -1.4 ? .6 : 1), 0);
        else addUnder('grass', x, f.y - .08, z, r.range(.8, 1.5), 0);
        if (r.chance(.35)) addUnder('grass', x + r.range(-1.2, 1.2), f.y - .1, z + r.range(-.5, .5), r.range(.5, .9), 0);
      });
      for (let x = -69; x < 69; x += .85) for (const e of [-1, 1]) {
        if (noise(x * .23 + e * 31 + v * 7, 3.5) < .5) continue;
        const st = pub.streamAt ? pub.streamAt(v, x) : { z: 0, hw: 2 }, z = st.z + e * (st.hw + r.range(.05, .7)), f = field(x, z);
        if (f.path > -.2 || f.water > .25) continue;
        addUnder('reed', x + r.range(-.3, .3), f.y - .1, z, r.range(.5, 1.05), 0);
      }
    }

    // boulevard and roof beds
    for (const bed of p.beds) {
      const k = bed.level, side = bed.side;
      if (k === 0 || (kind === 'gate')) continue;
      if (k < 5) {
        carpet(bed, k, { step: 1.35, bush: .46, tall: .9 });
        const n = Math.max(2, Math.round((bed.x1 - bed.x0) / 4.6));
        for (let i = 0; i < n; i++) {
          const x = bed.x0 + (i + r.range(.3, .7)) * (bed.x1 - bed.x0) / n, z = side * r.range(33.2, 34), y = bedY(bed, x, z) - .12, u = r();
          const toBuilding = (side > 0 ? 0 : Math.PI) + r.range(-.18, .18);
          if (u < (k === 1 ? .28 : .45) && clearOfCore(x, 37.5, 3.7)) addTree('lean', x, y, side * Math.max(33.6, Math.abs(z)), k, { yaw: toBuilding, k: r.range(.9, 1.1) });
          else if (harbour && u < .7) addTree('palm', x, y, z, k, { k: r.range(.36, .42) });
          else if (u < .78) { const w = r(); addTree('small', x, y, z, k, { k: r.range(.8, k === 1 ? .9 : 1.05), hero: w < .2 ? 'heroA' : w < .36 ? 'heroB' : w < .48 ? 'heroC' : null }); }
          else if (harbour) addTree('mangrove', x, y, z, k, { k: r.range(.6, .75) });
        }
      } else {
        const outer = Math.abs(bed.z0) > 60 || Math.abs(bed.z1) > 60;
        const sun = [1.2, 1.1, .82];
        carpet(bed, 5, { step: outer ? 2.6 : 1.9, bush: .16, grass: .55, tint: sun });
        const n = Math.round(bed.trees * (outer ? 2.2 : 1.4));
        for (let i = 0; i < n; i++) {
          const x = r.range(bed.x0 + 1.5, bed.x1 - 1.5), z = r.range(bed.z0 + 1.5, bed.z1 - 1.5), u = r();
          const s = harbour && u < .35 ? 'palm' : u < (outer ? .55 : .3) ? 'acacia' : u < .8 ? 'olive' : 'small';
          if (!clearOfCore(x, z, SPECIES[s]?.rx || 3)) continue;
          addTree(s, x, bedY(bed, x, z) - .12, z, 5, { tint: s === 'palm' ? null : sun, k: s === 'palm' ? r.range(.7, 1) : r.range(.75, 1.1) });
        }
      }
    }

    // bridge gardens, hedged edges and trailing sides
    const bb = kind === 'gate' ? [] : pub.bridgeBeds ? pub.bridgeBeds(v) : [];
    for (const bed of bb) {
      const k = bed.level;
      carpet(bed, k, { step: 1.5, bush: .42, tall: 1.0 });
      for (let i = 0; i < bed.trees; i++) {
        const x = r.range(bed.x0 + 1, Math.max(bed.x0 + 1.1, bed.x1 - 1)), z = r.range(bed.z0 + 1, bed.z1 - 1), u = r();
        const s = bed.bridge === 'plaza' && u < .4 ? 'ficus' : u < .6 ? 'olive' : 'small';
        if (Math.abs(x) < 11 + SPECIES[s].rx) continue;
        addTree(s, x, bed.y - .15, z, k, { k: r.range(.72, .98) });
      }
      if (bed.edge) {
        const x = bed.edge > 0 ? bed.x1 - .3 : bed.x0 + .3;
        for (let z = bed.z0 + 1.5; z < bed.z1 - .8; z += 2.9) addUnder('hedge', x, bed.y - .1, z, 1, k, { yaw: Math.PI / 2 + (r.chance(.5) ? Math.PI : 0), sy: r.range(.8, 1.2) });
      }
    }
    const addVine = (x, y, z, yaw, len, level, stretch = 1) => {
      const u = r(), type = len > 7.5 ? 10 : len > 4 ? 6 : 3;
      const base = u < .07 ? [2.5, 1.35, .45] : u < .2 ? [1.45, 1.25, .7] : [1, 1, 1];
      const col = tint(level, base).map(c => c * 1.18);
      vines.push({ type, x, y, z, yaw, k: stretch, sy: len / type, col });
      if (u > .95 || (u > .2 && u < .23)) addUnder('bloom', x + r.range(-1, 1), y - .7, z + Math.cos(yaw) * .15, r.range(.9, 1.5), level, { sy: 1.2 });
    };
    if (kind !== 'gate') {
      for (const b of p.bridges) {
        const y = b.level * 100;
        for (const e of [-1, 1]) for (let z = -21; z <= 21; z += 3.6) {
          if (noise(z * .17 + b.x, v * 5 + e + b.level * 7) < .46) continue;
          addVine(b.x + e * (b.w / 2 + .15), y - .25, z + r.range(-.8, .8), e * Math.PI / 2, r.range(2.5, 9), b.level, r.range(.9, 1.2));
        }
      }
      // deck fascias, in drifts with bare stretches between
      for (let k = 1; k <= 5; k++) for (const side of [-1, 1]) for (let x = -68; x < 69; x += 3.7) {
        const n = noise(x * .075 + v * 11 + k * 5.3, side * 4 + k);
        if (Math.abs(x) < 13.5 || n < .42) continue;
        addVine(x + r.range(-.5, .5), k * 100 - .3, side * (EDGE - .3), side > 0 ? Math.PI : 0, 2.2 + (n - .42) * 20 * r.range(.6, 1.1), k, r.range(.9, 1.15));
      }
    }

    // building terraces become small parks; ledges trail and sprout
    const get = (fn) => { try { return kind !== 'gate' && fn ? fn(v) || [] : []; } catch { return []; } };
    for (const t of get(bld.terraces)) {
      // centre, width along x, depth along z; y is the planted surface
      const y = t.y, level = t.level ?? Math.floor(y / 100);
      if (y === undefined || (harbour && level === 0)) continue;
      const bed = { x0: t.x - t.w / 2, x1: t.x + t.w / 2, z0: t.z - t.d / 2, z1: t.z + t.d / 2, y, level };
      if (!(t.w > 1 && t.d > 1)) continue;
      carpet(bed, level, { step: 3, bush: .34, grass: .2, tall: 1.05, minor: true });
      const n = Math.min(3, Math.floor(t.w * t.d / 70 + r()));
      for (let i = 0; i < n; i++) {
        const x = r.range(bed.x0 + .8, bed.x1 - .8), z = r.range(bed.z0 + .8, bed.z1 - .8), s = t.d > 7 && r.chance(.18) ? 'ficus' : r.chance(.4) ? 'olive' : 'small';
        const rad = SPECIES[s].rx, edge = Math.abs(t.z) - t.d / 2;
        if (!clearOfCore(x, z, rad) || (edge < 44 && Math.abs(x) - rad < 11) || edge < 13) continue;
        addTree(s, x, y - .12, z, level, { k: r.range(.7, 1), minor: true });
      }
      // a terrace's canyon edge is one of the ledges below
    }
    for (const l of get(bld.ledges)) {
      const { x0, x1, y, z, level } = l;
      if (harbour && level === 0) continue;
      const sg = Math.sign(z) || 1;
      for (let x = x0 + 1.6; x < x1 - 1; x += 3.2) {
        const n = noise(x * .09 + v * 3, y * .07 + sg);
        // whole stretches of wall are clad: curtains in two tiers, one below the other
        const clad = noise(x * .04 + v * 13 + sg * 7, y * .028) > .54;
        if ((n < .35 && !clad) || (Math.abs(x) < 13 && Math.abs(z) < 44) || Math.abs(z) < 12) continue;
        const floorClear = y - level * 100 - (Math.abs(z) < 44 ? 14 : 2);
        const len = Math.min(10, floorClear, clad ? r.range(6, 10) : 2.5 + (n - .35) * 22);
        if (len > 1.2) addVine(x, y - .15, z - sg * .25, sg > 0 ? Math.PI : 0, len, level, Math.min(1.3, (x1 - x0) / 3.4));
        if (clad && floorClear > len + 4) addVine(x + r.range(-1.6, 1.6), y - len * .85, z - sg * r.range(.05, .5), sg > 0 ? Math.PI : 0, Math.min(floorClear - len * .85, r.range(4, 10)), level, r.range(.8, 1.2));
        if (r.chance(clad ? .6 : .3)) addUnder(bushType(level), x, y - .15, z + sg * .4, r.range(.7, 1.2), level);
      }
    }
    // living walls: drifts of planting over the blank, clad cuboids of the massing
    for (const L of get(mass.massing && (u => mass.massing(u).levels))) {
      if (harbour && L.k === 0) continue;
      const side = L.side;
      for (const c of L.cells) {
        const w = c.x1 - c.x0, h = c.y1 - c.y0;
        if (!(c.use === mass.USE.CLAD) || w < 2.4 || h < 4 || c.d > 62 || c.d < 13) continue;
        const nx = Math.max(1, Math.round(w / 3.6)), ny = Math.max(1, Math.round(h / 3.8));
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
          const x = c.x0 + (i + .5) * w / nx, yr = c.y0 + (j + .5) * h / ny, y = L.k * 100 + yr;
          if (noise(x * .055 + v * 17 + side * 9, y * .045) < .48 || (Math.abs(x) - 3.2 < 11 && c.d < 47) || yr - 3 < (c.d < 44 ? 14 : 1)) continue;
          const u = r(), patchy = noise(x * .13 + 31, y * .11 + v);
          const base = patchy > .7 ? [2.3, 1.45, .5] : u < .04 ? [1.6, 1.3, .7] : [1.05, 1.1, .95];
          // the clad faces carry small cuboids standing up to 2.8 m proud; drape over most of them
          const out = c.fixed ? 1.05 : r.range(1.3, 2.85);
          walls.push({ x, y, z: side * (c.d - out), yaw: side > 0 ? Math.PI : 0, sx: w / nx / 3.7, sy: h / ny / 3.7 * r.range(.85, 1.2), col: tint(L.k, base) });
          if (patchy < .2 && r.chance(.5)) addUnder('bloom', x, y - 1, side * (c.d - out - .3), r.range(1.3, 2.2), L.k, { sy: 1.2 });
        }
      }
    }
    sites.set(id, out = { trees, under, vines, walls });
    return out;
  }

  // ------------------------------------------------------------ drawing
  const thin = i => ((i * 2654435761) >>> 0) / 4294967296;            // stable 0..1 per index
  function drawTree(b, t, lod, i) {
    const band = t.level === 0 ? '#f' : '';
    if (t.s === 'palm') {
      if (lod < 2) b.add('palm', t.x, t.y, t.z, t.yaw, t.k, t.k, t.k, [1.1, 1.1, 1]);
      else b.add(lod > 2 ? 'far' : 'blob', t.x, t.y + 9.6 * t.k, t.z, t.yaw, 3.6 * t.k, 2.6 * t.k, 3.6 * t.k, [.85, .95, .7]);
      return;
    }
    const s = SPECIES[t.s];
    if (lod === 0 && t.hero) {
      const k = t.k * (t.hero === 'heroA' ? .92 : t.hero === 'heroB' ? 1.15 : 1.5);
      b.add(t.hero, t.x, t.y - .1, t.z, t.yaw, k, k, k, [t.col[0] * 1.25, t.col[1] * 1.3, t.col[2] * 1.1]);
      b.add('small1', t.x, t.y, t.z, t.yaw, t.k, t.k, t.k, t.col);
    } else if (lod < 2 && !(lod && t.minor)) b.add(t.s + lod + band, t.x, t.y, t.z, t.yaw, t.k, t.k, t.k, t.col);
    else {
      // the lean is along local +z
      const lean = (s.lean || 0) * t.k, x = t.x + Math.sin(t.yaw) * lean, z = t.z + Math.cos(t.yaw) * lean, grow = lod > 2 ? 1.3 : 1.08;
      b.add(lod > 2 ? 'far' : 'blob', x, t.y + s.cy * t.k, z, t.yaw, s.rx * t.k * grow, (s.flat ? s.ry * 1.6 : s.ry) * t.k * grow, s.rx * t.k * grow, t.col);
    }
  }

  function buildVariant(v, lod, kind) {
    const b = batch();
    const { trees, under, vines, walls } = site(v, kind);
    let heroes = 0;                          // the full models are dear: a few per bay
    trees.forEach((t, i) => {
      if (lod === 3 && (thin(i) > .4 || t.s === 'small')) return;
      drawTree(b, t.hero && ++heroes > 1 + 5 * density ? { ...t, hero: null } : t, lod, i);
    });
    under.forEach((u, i) => {
      if (lod === 0) {
        if (u.t !== 'hedge' && u.t !== 'reed' && u.t !== 'cover' && thin(i) > .45 + .55 * density) return;
        b.add(u.t, u.x, u.y, u.z, u.yaw, u.k, u.k * u.sy, u.k, u.col);
      } else if (lod === 1) {
        if (u.t === 'grass') return;
        if (u.t === 'hedge') return b.add(u.t, u.x, u.y, u.z, u.yaw, u.k, u.k * u.sy, u.k, u.col);
        if (thin(i) > ((u.t === 'cover' ? .3 : .28) * density + .03) * (u.minor ? .5 : 1)) return;
        const k = u.k * (u.t === 'reed' ? 1.4 : 1.75);
        const t = u.t === 'bushSmall' || u.t === 'white' ? 'bush' : u.t;
        b.add(t, u.x, u.y, u.z, u.yaw, k, u.t === 'cover' ? 1 : u.k * u.sy * 1.3, k, u.col);
      } else if (lod === 2 && u.t === 'cover' && thin(i) < (u.minor ? .04 : .07)) b.add('cover', u.x, u.y + .25, u.z, u.yaw, u.k * 3, 1, u.k * 2.2, u.col);
    });
    vines.forEach((n, i) => {
      if (lod === 0) b.add('vine' + n.type, n.x, n.y, n.z, n.yaw, n.k, n.sy, 1, n.col);
      else if (lod === 1) { if (thin(i) < .8) b.add('far6', n.x, n.y, n.z, n.yaw, n.k * 1.15, n.sy * n.type / 6, 1, n.col); }
      else if (lod === 2) { if (thin(i) < .45) b.add('far6', n.x, n.y, n.z, n.yaw, n.k * 1.8, n.sy * n.type / 6, 1, n.col); }
      else if (thin(i) < .1) { const len = n.sy * n.type; b.add('far', n.x, n.y - len / 2, n.z, n.yaw, 6, len / 2, 1.5, [n.col[0] * .8, n.col[1] * .85, n.col[2] * .7]); }
    });
    walls.forEach((w, i) => {
      if (lod === 0) b.add('wall', w.x, w.y, w.z, w.yaw, w.sx, w.sy, 1, w.col);
      else if (lod === 1) b.add('wallFar', w.x, w.y, w.z, w.yaw, w.sx * 1.1, w.sy * 1.1, 1, w.col);
      else if (lod === 2 && thin(i) < .25) b.add('wallFar', w.x, w.y, w.z, w.yaw, w.sx * 1.9, w.sy * 1.9, 1, w.col);
    });
    return b.part(proto);
  }

  function plant(list, lod) {
    const b = batch();
    list.forEach((p, i) => {
      const s = !p.type || p.type === 'date_palm' || p.type === 'palm' ? 'palm' : SPECIES[p.type] ? p.type : 'mangrove';
      const k = p.s ?? p.scale ?? .85 + thin(i) * .3;
      drawTree(b, { s, x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw ?? thin(i + 7) * 6.283, k, col: [1, 1, 1], level: 1 }, lod, i);
    });
    return b.part(proto);
  }

  // palms where the marina asks for them (absolute X)
  let spots = null;
  function buildBay(i, lod) {
    if (!marina.palmSpots || kindOf(i) === 'std') return null;
    spots ??= marina.palmSpots() || [];
    const here = spots.filter(p => Math.round((p.X ?? p.x) / BAY) === i).map(p => ({ ...p, x: (p.X ?? p.x) - i * BAY }));
    return here.length ? plant(here, Math.min(lod, 3)) : null;
  }

  api = { name: 'greenery', buildVariant, buildBay, plantAt: plant };
  return api;
}
