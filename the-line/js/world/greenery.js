// Planting: the canyon-floor forest, the boulevard and roof beds, the bridge gardens,
// ivy walls, growth spilling off every ledge, and the trees along the roof edge.
// Placement is worked out once per variant (site). Each bay draws it cheaply: leaf
// blankets (greenery-skin.js) and photographed stand-ins (greenery-impostor.js). The fine
// plants exist only around the visitor (greenery-near.js).
import * as THREE from 'three';
import { U, patch } from '../core/shared.js';
import { glb } from '../core/assets.js';
import { rng, hash } from '../core/rng.js';
import { plan, variantOf } from '../layout.js';
import { BAY, BAYS, EDGE, bayAt, kindOf } from '../config.js';
import { makeAtlas, makeIvy } from './greenery-atlas.js';
import { SPECIES, tree, tuft, sprigs, vine } from './greenery-plants.js';
import { bake, impostorMaterial, impostorQuad, EYE, PLANAR, SWITCH, JITTER } from './greenery-impostor.js';
import { skinMaterial, skinBuilder, TILE } from './greenery-skin.js';
import { createNear } from './greenery-near.js';

let api = null;
/** Part for plants at given spots: [{ x, y, z, s?, yaw?, type?: species | 'date_palm' }], x bay-local. */
export const plantAt = (list, lod = 0) => api?.plantAt(list, lod) || null;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- materials
const VPARS = /* glsl */`
uniform float uTime, uOriginX; uniform vec3 uWind; attribute vec2 aWind; varying float vLeaf;
#ifdef GREEN_FADE
  uniform vec4 uGreenEye; attribute vec4 aFade; varying vec2 vFade;
#endif`;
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
  float fl = aWind.y * (.012 + .12 * sp * sp) * sin(uTime * (3. + 6. * sp) + ph + dot(position, vec3(3.1, 2.3, 4.7)));
  wo += vec3(fl * .6, fl * .8, -fl * .5);
  mat3 m3 = mat3(gm); transformed += transpose(m3) * wo / max(dot(m3[0], m3[0]), 1e-4);
  vLeaf = min(aWind.y * 4., 1.);
  #ifdef GREEN_FADE
    float gd = distance(o, uGreenEye.xyz) * ${JITTER('o')}; vFade = vec2(aFade.y > 0. ? smoothstep(aFade.x, aFade.y, gd) : 1., smoothstep(aFade.z, aFade.w, gd));
    if (projectionMatrix[3][3] > .5) vFade = step(.5, vFade);
    if (vFade.x <= 0. || vFade.y >= 1.) transformed = vec3(0.);
  #endif
}`;
// full sun and the grade both push greens: leaves start out a little greyer than they were painted
const SOBER = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), .26 * vLeaf);';
// Light through the leaf when the sun is behind it; directLight already carries the shadow. A crown also passes
// light on from leaf to leaf, so its shaded side still glows: `crown` ignores what the plant itself blocks.
const THROUGH = /* glsl */`{
  vec3 lnV = normalize(vWP - cameraPosition), nw = inverseTransformDirection(normal, viewMatrix);
  float mu = max(dot(lnV, uSunDir), 0.), back = mu * mu, thin = back * .7 + max(-dot(nw, uSunDir), 0.) * .35 + .06;
  vec3 crown = uSunColor * lnGlassSun(vWP) * (lnSunFar(vWP) * lnWallShade(vWP) * (.09 + .18 * back));
  // on the open roof every leaf sees half the sky or more
  float roof = smoothstep(498., 501., vWP.y) * lnInside(vWP);
  vec3 sky = max((diffuseColor.rgb + vLeaf * vec3(.026, .032, .015)) * uSkyAmb * (roof * (1.5 + .5 * nw.y)) - reflectedLight.indirectDiffuse, vec3(0.));
  // leaves are thin: in open shade they pass on the light of the sky slot and of the lamps from every side
  vec3 slot = uSkyAmb * (1.5 * lnSkyVis(vWP) * lnInside(vWP)) * (1. - roof) + vec3(1., .86, .66) * ((.27 - .17 * uNight) * lnArt(vWP));
  gl_FragColor.rgb += sky + vLeaf * diffuseColor.rgb * (vec3(1., 1.06, .86) * (directLight.color * thin + crown) * RECIPROCAL_PI + vec3(1., 1., .7) * slot)
    + vLeaf * (reflectedLight.indirectDiffuse + sky) * vec3(1.02, 1., .66);
}`;
function foliage(material, key, fade) {
  if (fade) material.defines = { ...material.defines, GREEN_FADE: 1 };
  return patch(material, 'green-' + key + (fade ? '-near' : ''), {
    uniforms: { uGreenEye: EYE }, vPars: VPARS, vertex: SWAY,
    fPars: 'varying float vLeaf;\n#ifdef GREEN_FADE\nvarying vec2 vFade;\n#endif',
    color: '#ifdef GREEN_FADE\n{ float j = lnIGN(gl_FragCoord.xy); if (vFade.x <= j || vFade.y > j) discard; }\n#endif\n' + SOBER,
    // normals are authored to point out of the crown on both faces of a leaf card
    // and a leaf lets the sun in from either side, so the shadow lookup must not give up on cards that face away
    normal: 'normal = mix(normal, normalize(vNormal), vLeaf); if (vLeaf > .5) nonPerturbedNormal = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz);', final: THROUGH });
}
function depthOf(material) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map, alphaTest: material.alphaTest, side: THREE.DoubleSide }), fade = !!material.defines?.GREEN_FADE;
  if (fade) d.defines = { ...d.defines, GREEN_FADE: 1 };
  d.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uOriginX = U.uOriginX; sh.uniforms.uWind = U.uWind; sh.uniforms.uGreenEye = EYE;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY);
  };
  d.customProgramCacheKey = () => 'ln:green-depth' + (fade ? '-near' : '');
  return d;
}

// ---------------------------------------------------------------- loading
const image = async path => { const i = new Image(); i.src = new URL('../../assets/' + path, import.meta.url).href; await i.decode(); return i; };
async function leafSheet(name) { const gltf = await glb(`trees/${name}.glb`); let map = null; gltf.scene.traverse(o => { if (o.isMesh && (o.material.alphaTest > 0 || o.material.transparent || /leaf|leaves/i.test(o.material.name))) map ??= o.material.map; }); return map.image; }

/** The CC0 palm as float geometry per material, in metres, with wind weights. */
async function palmModel() {
  const gltf = await glb('trees/date_palm.glb'); gltf.scene.updateMatrixWorld(true);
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
    const make = fade => { const m = o.material.clone(); m.roughness = .85; m.metalness = 0; m.metalnessMap = null; m.roughnessMap = null; if (leaf) { m.color.multiply(new THREE.Color(.72, .7, .8)); m.alphaTest = .4; m.transparent = false; m.side = THREE.DoubleSide; } foliage(m, 'model', fade); return { geometry: g, material: m, depthMaterial: depthOf(m), leaf }; };
    parts.push({ far: make(false), near: make(true), top });
  });
  return parts;
}

// Which stand-in a species uses: [picture, scale against the pictured plant]
const LOOKS = ['big', 'broad', 'tall', 'olive', 'acacia', 'palm', 'bush'];
const LIKE = { big: ['big', 1], broad: ['broad', 1], ficus: ['broad', .8], lean: ['broad', .72], tall: ['tall', 1], olive: ['olive', 1], small: ['olive', .68], mangrove: ['olive', .95], acacia: ['acacia', 1], palm: ['palm', 1],
  maple: ['broad', .72, [3.4, 1.05, .7]], bush: ['bush', 1], bloom: ['bush', 1, [2.7, .72, 1.75]], autumn: ['bush', 1, [2.9, 1.25, .7]], white: ['bush', 1, [1.9, 1.5, 1.9]] };
const TUFTS = new Set(['sprigs', 'grass', 'reed']), CURTAIN = [3, 3, 6, 6, 6, 10, 10, 10];
// drifts of colour, linear
const HUES = { magenta: [.31, .06, .145], red: [.21, .05, .036], amber: [.36, .185, .055] };

export async function create(ctx) {
  const density = ctx.q.density;
  const optional = async name => { try { return await import(name); } catch { return {}; } };
  const [pub, bld, mass, marina] = await Promise.all(['./public.js', './buildings.js', './buildings-layout.js', './marina.js'].map(optional));

  const [broadSheet, smallSheet, palm, frondImg] = await Promise.all([leafSheet('broadleaf_a'), leafSheet('shrubtree'), palmModel(), image('foliage/palm_frond_rgba.webp')]);
  const atlas = makeAtlas({ frond: frondImg, broad: broadSheet, small: smallSheet }, density > .5 ? 2048 : 1024), a2c = ctx.q.msaa > 0;
  const leafy = fade => { const m = foliage(new THREE.MeshStandardMaterial({ map: atlas, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .82, alphaToCoverage: a2c }), 'atlas', fade); return { material: m, depthMaterial: depthOf(m) }; };
  const leafMat = leafy(false), leafNear = leafy(true);
  const skinMat = skinMaterial(makeIvy({ small: smallSheet }, density > .5 ? 1024 : 512), THROUGH);

  // ------------------------------------------------------------ prototypes
  const geos = new Map(), MAKE = {
    ...Object.fromEntries(Object.keys(SPECIES).flatMap(n => [[n + '0', () => tree(n, 0, density)], [n + '1', () => tree(n, 1, density)]])),
    grass: () => tuft('grass', .8, .55), reed: () => tuft('reed', 1.1, 1.9), sprigs: () => sprigs(1),
    ...Object.fromEntries(CURTAIN.map((len, i) => ['vine' + i, () => vine(i + 1, len, 4, 6)])),
  };
  const geo = key => { let g = geos.get(key); if (!g) geos.set(key, g = MAKE[key]()); return g; };
  const nearProto = key => ({ parts: key === 'palm' ? palm.map(p => p.near) : [{ geometry: geo(key), ...leafNear }] });

  // pictures of every kind of plant for the distance
  const sphere = n => { if (n === 'palm') { const top = Math.max(...palm.map(p => p.top)); return { cy: top * .5, R: top * .56 }; } const s = SPECIES[n], top = s.cy + s.ry + s.lump * .5, cy = s.foot ? s.cy : top / 2; return { cy, R: Math.max(top - cy, s.rx + s.lump * .55) * 1.03 }; };
  const PIC = Object.fromEntries(LOOKS.map((n, i) => [n, { i, ...sphere(n) }]));
  const pics = bake(ctx.renderer, LOOKS.map(n => ({ ...PIC[n], parts: n === 'palm' ? palm.map(p => ({ geometry: p.far.geometry, map: p.far.material.map, cut: p.far.leaf ? .4 : 0, tint: p.far.material.color })) : [{ geometry: geo(n + '0'), map: atlas, cut: .45 }] })),
    CURTAIN.map((len, i) => ({ w: 5.4, y0: -len - .1, y1: 1, parts: [{ geometry: geo('vine' + i), map: atlas, cut: .45 }] })), density > .5 ? 2048 : 1024);
  const imp = impostorMaterial(pics, THROUGH, a2c, SOBER);

  // ------------------------------------------------------------ tiers: how far each kind is drawn in full
  const D = density > .9 ? 1 : density > .5 ? .8 : .42, TIERS = new Map();
  function tiersOf(p) {
    let t = TIERS.get(p); if (t) return t;
    // each plant changes over within SWITCH metres, at a distance of its own: no belt of half-drawn plants
    const two = (a, b, cast) => [{ key: p + '0', in0: 0, in1: 0, out0: a * D - SWITCH, out1: a * D, cast }, { key: p + '1', in0: a * D - SWITCH, in1: a * D, out0: b * D - SWITCH, out1: b * D, cast }];
    if (TUFTS.has(p)) { const f = (p === 'reed' ? 46 : 32) * D; t = [{ key: p, in0: 0, in1: 0, out0: f - SWITCH, out1: f }]; }
    else if (p.startsWith('vine')) t = [{ key: p, in0: 0, in1: 0, out0: 40 * D - SWITCH, out1: 40 * D, cast: true }];
    else if (p === 'palm') t = [{ key: p, in0: 0, in1: 0, out0: 80 * D - SWITCH, out1: 80 * D, cast: true }];
    else if (SPECIES[p].foot) t = two(20, 40, false);
    else t = SPECIES[p].cy < 5 ? two(24, 52, true) : two(29, 64, true);
    t.far = t.at(-1).out1; TIERS.set(p, t); return t;
  }

  // ------------------------------------------------------------ placement
  const sites = new Map(), noise = pub.noise || ((x, z) => (hash(Math.floor(x), Math.floor(z)) & 1023) / 1023);
  const fbm = (x, y) => noise(x, y) * .62 + noise(x * 2.3 + 7.7, y * 2.3 + 3.1) * .38;
  /** Drifts of magenta, red and amber, 6-15 m across: strong on one stretch in three. */
  function drift(v, x, y, sg) {
    const n = fbm(x * .085 + v * 37 + sg * 11, y * .1 + 5), strong = noise(x * .012 + v * 5.3 + sg * 3, y * .009 + 40) > .56, lo = strong ? .47 : .7;
    if (n < lo) return null; const k = noise(x * .016 + v * 3 + 60, y * .014 + sg * 9);
    return { amt: smooth(lo, lo + .13, n) * .85, kind: k < .47 ? 'magenta' : k < .66 ? 'red' : 'amber' };
  }
  /** { items, skins }: items { p, x, y, z, yaw, k, sy, col, level, w } where w in 0..1 says how much it matters far away. */
  function site(v, kind) {
    const id = v + kind; let out = sites.get(id); if (out) return out;
    const p = plan(v), r = rng(v, 5151, kind === 'harbour' ? 1 : 0), items = [], skins = [], harbour = kind === 'harbour';
    sites.set(id, out = { items, skins }); if (kind === 'gate') return out;
    const bedY = (bed, x, z) => pub.bedY ? pub.bedY(v, bed, x, z) : bed.y ?? bed.level * 100 + (bed.level ? .4 : 0);
    const tint = base => { const k = r.range(1.05, 1.6), h = r.range(-.13, .13); base ||= [1, 1, 1]; return [base[0] * k * (1 + h), base[1] * k, base[2] * k * (1 - 1.2 * h)]; };   // olive to blue-green
    const add = (s, x, y, z, k, level, o = {}) => { items.push({ p: s, x, y, z, yaw: o.yaw ?? r() * 6.283, k, sy: o.sy ?? 1, col: o.col || tint(o.tint), level, w: o.w ?? r(), pin: o.pin }); };
    const clearOfCore = (x, z, radius) => Math.abs(z) + radius < 36 || Math.abs(x) - radius > 11;
    const levels = mass.massing ? mass.massing(v).levels : [];
    /** lowest thing hanging over a crown at floor level */
    const headroom = (x, z, rad) => { let h = 82; const L = levels.find(l => l.k === 0 && l.side === (z < 0 ? -1 : 1)); if (L) for (const c of L.cells) if (c.x1 > x - rad && c.x0 < x + rad && c.d < Math.abs(z) + rad * .8 && c.y0 > 10) h = Math.min(h, c.y0); return h; };
    const bushType = (x, y, sg) => { const d = drift(v, x, y, sg); if (d && r.chance(d.amt)) return d.kind === 'magenta' ? 'bloom' : 'autumn'; return r() < .05 ? 'white' : 'bush'; };

    /** a planted rectangle: a leafy blanket, shrubs on it, and small stuff for the visitor's feet */
    const carpet = (bed, level, o = {}) => {
      const w = bed.x1 - bed.x0, d = bed.z1 - bed.z0, area = w * d, bare = o.bare ?? .3, tone = o.tint || [1, 1, 1];
      const cover = (x, z) => smooth(bare - .08, bare + .14, fbm(x * .3 + v, z * .3 + level * 3)) * smooth(0, .35, Math.min(x - bed.x0, bed.x1 - x, z - bed.z0, bed.z1 - z) + .12);
      skins.push({ o: [bed.x0, 0, bed.z1], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], w, h: d, fine: Math.min(1.5, d / 3), max: 2, area, tile: (s, t) => [bed.x0 + s, bed.z1 - t],
        at: (s, t) => { const x = bed.x0 + s, z = bed.z1 - t, c = cover(x, z), b = fbm(x * .5 + 20, z * .5 + v), k = .55 + .6 * b; return { cover: c, out: bedY(bed, x, z) + .02 + c * (o.high ?? .34) * b * b * 1.6, tint: [tone[0] * k, tone[1] * k, tone[2] * k] }; } });
      const spot = m => { const x = r.range(bed.x0 + Math.min(m, w * .4), bed.x1 - Math.min(m, w * .4)), z = r.range(bed.z0 + Math.min(m, d * .4), bed.z1 - Math.min(m, d * .4)); return [x, z]; };
      for (let i = 0, n = Math.round(area * (o.bush ?? .28)); i < n; i++) {
        const k0 = r.range(.45, o.tall ?? .95), [x, z] = spot(k0), k = level > 0 && Math.abs(z) < 44 ? Math.min(k0, Math.max(.2, (Math.abs(x) - 11) / 1.3)) : k0; if (cover(x, z) < .3) continue;
        add(bushType(x, level * 100, bed.side || 1), x, bedY(bed, x, z) - .06, z, k, level, { sy: r.range(.75, 1.25), tint: o.tint });
      }
      if (area < 700) for (let i = 0, n = Math.round(area * (o.tuft ?? 1.1)); i < n; i++) { const [x, z] = spot(.3), g = r() < (o.grass ?? .3); if (!g && cover(x, z) < .15) continue; add(g ? 'grass' : 'sprigs', x, bedY(bed, x, z) - .03, z, g ? r.range(.5, 1.1) : r.range(.7, 1.2), level, { tint: o.tint, sy: r.range(.7, 1.2) }); }
    };

    // canyon floor: a closed, billowing canopy, stems kept clear of paths, paving and water
    if (kind === 'std') {
      const field = pub.floorField ? (x, z) => pub.floorField(v, x, z) : (x, z) => ({ path: -9, pave: Math.abs(z) - 32, water: 2 - Math.abs(z), y: 0 });
      const features = pub.floorFeatures ? pub.floorFeatures(v) : [], open = (x, z, m) => features.every(f => Math.hypot(x - f.x, z - f.z) > f.r + m), stood = [];
      const pass = (step, choose, gap, wet) => {
        for (const side of [-1, 1]) for (let x0 = -70; x0 < 69; x0 += step) for (let z0 = 2.6; z0 < 32; z0 += step) for (let tries = 0; tries < 3; tries++) {
          const x = x0 + r() * step, z = side * (z0 + r() * step); if (x >= 70 || Math.abs(z) > 31.4) continue;
          const f = field(x, z); if (f.path > -.5 || f.pave > -.8 || f.water > wet || !open(x, z, .6)) continue;
          let s = choose(Math.abs(z)), k = r.range(.88, 1.1) * (.74 + .5 * noise(x * .06 + v * 5, z * .09 + side * 4)); const S = SPECIES[s];
          const H = (S.cy + S.ry + S.lump * .5) * k, room = headroom(x, z, S.rx * k) - .5; if (H > room) k *= room / H; if (k < .55) { s = 'olive'; k = r.range(.8, 1.1); }
          const rad = SPECIES[s].rx * k; if (!clearOfCore(x, z, rad + .4) || stood.some(q => Math.hypot(q.x - x, q.z - z) < (q.r + rad) * gap)) continue;
          stood.push({ x, z, r: rad }); add(s, x, f.y - .1, z, k, 0, { w: .4 * r(), tint: [1.3, 1.36, 1.1] }); break;
        }
      };
      pass(7, () => r.chance(.6) ? 'big' : 'broad', .6, -.4);
      pass(5, az => { const u = r(); return u < .4 ? 'broad' : u < .66 ? 'ficus' : u < .84 ? 'tall' : 'olive'; }, .62, -.4);
      pass(3.6, az => r.chance(.05) ? 'maple' : r.chance(.6) ? 'olive' : 'mangrove', .66, -.1);
      const under = (x, z) => { const f = field(x, z); return smooth(.02, .4, -Math.max(f.path, f.pave)) * smooth(-.1, .5, -f.water) * (open(x, z, .1) ? 1 : 0) * (.55 + .45 * smooth(.12, .34, fbm(x * .25 + v * 3, z * .25))); };
      for (const side of [-1, 1]) skins.push({ o: [-70, 0, side > 0 ? 32 : -2], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], w: 140, h: 30, fine: 1.8, max: 1, area: 4200, tile: (s, t) => [s - 70, (side > 0 ? 32 : -2) - t],
        at: (s, t) => { const x = s - 70, z = (side > 0 ? 32 : -2) - t, c = under(x, z), b = fbm(x * .42 + 9, z * .42 + v), k = .5 + .6 * b; return { cover: c, out: field(x, z).y + .02 + c * .55 * b * b * 1.6, tint: [k, k, k] }; } });
      for (let i = 0; i < 2600; i++) {
        const x = r.range(-70, 70), z = r.range(-31.8, 31.8), f = field(x, z); if (f.path > -.2 || f.pave > -.2 || f.water > -.1 || !open(x, z, 0)) continue;
        const u = r(), e = Math.max(f.path, f.pave);
        if (u < .16 && e < -.7) add(r() < .1 ? 'white' : r() < .06 ? 'bloom' : 'bush', x, f.y - .1, z, r.range(.6, 1.7) * (e > -1.6 ? .6 : 1), 0, { sy: r.range(.7, 1.4) });
        else add(u < .4 ? 'grass' : 'sprigs', x, f.y - .04, z, r.range(.7, 1.35), 0, { sy: r.range(.7, 1.2) });
      }
      for (let x = -69; x < 69; x += .8) for (const e of [-1, 1]) {
        if (noise(x * .23 + e * 31 + v * 7, 3.5) < .5) continue;
        const st = pub.streamAt ? pub.streamAt(v, x) : { z: 0, hw: 2 }, z = st.z + e * (st.hw + r.range(.05, .7)), f = field(x, z);
        if (f.path > -.2 || f.water > .25) continue; add('reed', x + r.range(-.3, .3), f.y - .1, z, r.range(.45, 1), 0);
      }
    }

    // boulevard and roof beds
    const sun = [1.02, .96, .8];
    for (const bed of p.beds) {
      const k = bed.level, side = bed.side; if (k === 0) continue;
      if (k < 5) {
        carpet(bed, k, { bush: .5, tall: .85, bare: .16 });
        const n = Math.max(2, Math.round((bed.x1 - bed.x0) / 4.2));
        for (let i = 0; i < n; i++) {
          const x = bed.x0 + (i + r.range(.3, .7)) * (bed.x1 - bed.x0) / n, z = side * r.range(33.2, 34), y = bedY(bed, x, z) - .12, u = r(), toBuilding = (side > 0 ? 0 : Math.PI) + r.range(-.18, .18);
          if (u < (k === 1 ? .28 : .45) && clearOfCore(x, 37.5, 3.7)) add('lean', x, y, side * Math.max(33.6, Math.abs(z)), r.range(.9, 1.1), k, { yaw: toBuilding, w: .4 });
          else if (harbour && u < .7) add('palm', x, y, z, r.range(.36, .42), k, { w: .4, tint: [1, 1, 1] });
          else if (u < .85) add('small', x, y, z, r.range(.8, k === 1 ? .9 : 1.05), k, { w: .5, tint: [.95, 1, 1] });
        }
      } else {
        const outer = Math.abs(bed.z0) > 60 || Math.abs(bed.z1) > 60;
        carpet(bed, 5, { bush: outer ? .05 : .16, tuft: .9, grass: .7, tint: sun, bare: outer ? .62 : .45, high: .25 });
        for (let i = 0, n = Math.round(bed.trees * (outer ? 2.2 : 1.4)); i < n; i++) {
          const x = r.range(bed.x0 + 1.5, bed.x1 - 1.5), z = r.range(bed.z0 + 1.5, bed.z1 - 1.5), u = r(), s = harbour && u < .35 ? 'palm' : u < (outer ? .45 : .3) ? 'acacia' : u < .8 ? 'olive' : 'small';
          if (clearOfCore(x, z, SPECIES[s]?.rx || 3)) add(s, x, bedY(bed, x, z) - .12, z, s === 'palm' ? r.range(.7, 1) : r.range(.75, 1.15), 5, { tint: s === 'palm' ? [1, 1, 1] : sun, w: (outer ? .1 : 0) + .5 * r() });
        }
      }
    }
    // the roof line: loose groves in the outer lawns, just inside the promenade. From the desert only their crowns
    // show over the edge: a dense stand here, two palms there, then nothing for a while.
    const g = rng(v, 5252, harbour ? 1 : 0), mood = v % 3;                      // 0 wooded, 1 a few groups, 2 almost bare
    for (const side of [-1, 1]) for (let x = -70 + g.range(4, 60); x < 66; x += g.range(...[[14, 40], [26, 72], [50, 120]][mood])) {
      const n = mood === 2 ? g.int(1, 3) : g.chance(.35) ? g.int(6, 10) : g.int(2, 5), wide = 1.6 + n * g.range(.8, 1.9), palms = g.chance(.55), tall = g.range(.85, 1.25), stood = [];
      for (let i = 0; i < n * 2 && stood.length < n; i++) {
        const px = x + (g() + g() - 1) * wide, pz = side * g.range(82, 88.6), bed = p.beds.find(b => b.level === 5 && b.side === side && Math.abs(b.z0) > 60 && px > b.x0 + 1.2 && px < b.x1 - 1.2);
        const s = palms ? g.chance(.78) ? 'palm' : 'small' : g.chance(.5) ? 'olive' : g.chance(.6) ? 'acacia' : 'small', gap = s === 'palm' ? 2.1 : SPECIES[s].rx * 1.1;
        if (!bed || !clearOfCore(px, pz, 3) || stood.some(q => Math.hypot(q[0] - px, q[1] - pz) < gap)) continue; stood.push([px, pz]);
        add(s, px, bedY(bed, px, pz) - .12, pz, tall * g.range(.7, 1.15), 5, { w: 0, pin: true, sy: g.range(.88, 1.15), yaw: g() * 6.283, tint: s === 'palm' ? [.95, .95, .95] : sun });
      }
    }

    // bridge gardens and their trailing sides
    for (const bed of pub.bridgeBeds ? pub.bridgeBeds(v) : []) {
      const k = bed.level; carpet(bed, k, { bush: .5, tall: 1, bare: .14 });
      for (let i = 0; i < bed.trees * 1.3; i++) {
        const x = r.range(bed.x0 + 1, Math.max(bed.x0 + 1.1, bed.x1 - 1)), z = r.range(bed.z0 + 1, bed.z1 - 1), u = r(), s = bed.bridge === 'plaza' && u < .4 ? 'ficus' : u < .1 ? 'maple' : u < .62 ? 'olive' : 'small';
        if (Math.abs(x) < 11 + SPECIES[s].rx) continue; add(s, x, bed.y - .15, z, r.range(.72, 1), k, { w: .5 * r() });
      }
      if (bed.edge) { const x = bed.edge > 0 ? bed.x1 - .35 : bed.x0 + .35; for (let z = bed.z0 + 1; z < bed.z1 - .6; z += 1.25) add(bushType(z * 1.3, k * 100, bed.edge), x, bed.y - .1, z, r.range(.8, 1.15), k, { sy: r.range(.9, 1.5), w: .4 * r() }); }
    }
    /**
     * A curtain over an edge: a thick blanket of very uneven length, masses of leaves along its head, loose strands at its foot.
     * (x, z) is one end, dir the unit direction along the edge, out the outward normal in plan.
     */
    const spill = (x, y, z, dir, face, w, level, len, room, seed, thick = .55) => {
      const long = s => { const n = fbm(s * .16 + seed * 3.7, seed + 2) * .72 + noise(s * .9 + seed, seed * 2) * .28; return Math.max(0, Math.min(room, len * smooth(.24, .85, n) * 1.7)); };
      const H = Math.min(room, len * 1.7), X = s => x + dir[0] * s, Z = s => z + dir[1] * s, a = s => X(s) + Z(s);
      const flip = dir[0] * face[1] - dir[1] * face[0] < 0;       // keep u x v along the outward normal, v pointing down
      const at = (s, t) => { const L = long(s); if (L < .2) return null; const q = t / L, xx = a(s), yy = y - t, b = fbm(xx * .42 + seed, yy * .3), side = smooth(0, .5, Math.min(s, w - s) + .15), d = drift(v, xx, yy, face[0] + face[1]), k = .28 + .35 * b + 1.1 * b * b;
        return { cover: side * (1.02 - .1 * q - smooth(.55, 1.05, q)), out: (.08 + thick * (.25 + 1.3 * b) * (1 - .55 * q)) * side, bloom: d?.amt || 0, hue: HUES[d?.kind], tint: [k, k, k] }; };
      skins.push({ o: flip ? [X(0), y + .15, Z(0)] : [X(w), y + .15, Z(w)], u: flip ? [dir[0], 0, dir[1]] : [-dir[0], 0, -dir[1]], v: [0, -1, 0], n: [face[0], 0, face[1]], w, h: H, fine: 1.5, max: 1, area: w * H, tile: (s, t) => [a(flip ? s : w - s), t - y], at: (s, t) => at(flip ? s : w - s, t) });
      const yaw = Math.atan2(face[0], face[1]);
      for (let s = .8; s < w - .4; s += r.range(1, 3)) { const L = long(s); if (L < .5) continue; const k = r.range(.4, 1.1) * Math.min(1, .55 + L * .15), sy = r.range(.9, 1.35), off = .92 * k;   // hung outside the edge, crest at most a hand above it: walks stay clear
        add(bushType(a(s), y, face[0] + face[1]), X(s) + face[0] * off, y + .2 - 1.3 * k * sy - r.range(0, .4) * k, Z(s) + face[1] * off, k, level, { sy, w: .3 + .7 * r() }); }
      for (let s = 1.6; s < w - 1; s += r.range(3, 5)) { const L = long(s); if (L < 1.4 || r.chance(.25)) continue; const n = L > 6.5 ? r.int(5, 7) : L > 3.4 ? r.int(2, 4) : r.int(0, 1), h = Math.min(room, L * r.range(.9, 1.3)); add('vine' + n, X(s) + face[0] * (.3 + thick * .5), y - .1, Z(s) + face[1] * (.3 + thick * .5), 1, level, { yaw, sy: h / CURTAIN[n], w: .2 + .8 * r() }); }
    };
    for (const b of p.bridges) for (const e of [-1, 1]) spill(b.x + e * (b.w / 2 + .1), b.level * 100 - .15, -23, [0, 1], [e, 0], 46, b.level, b.kind === 'slim' ? 3.4 : 5, 9, v + e * .37 + b.level * 1.7, .5);
    // deck fascias, in drifts with bare stretches between
    for (let k = 1; k <= 5; k++) for (const side of [-1, 1]) for (const [x0, x1] of [[-70, -13.5], [13.5, 70]]) {
      let a = x0; const cuts = p.bridges.filter(b => b.level === k && b.x + b.w / 2 > x0 && b.x - b.w / 2 < x1).sort((q, w) => q.x - w.x).map(b => [b.x - b.w / 2 - 1.4, b.x + b.w / 2 + 1.4]);
      for (const [c0, c1] of [...cuts, [x1, x1]]) { if (c0 - a > 2) spill(a, k * 100 - .2, side * (EDGE - .2), [1, 0], [0, -side], c0 - a, k, 4.6, 11, v * 1.3 + k * 2.1 + side * .7 + (x0 > 0 ? 0 : 5) + a * .01, .5); a = Math.max(a, c1); }
    }

    // building terraces become small parks; ledges spill
    const get = fn => { try { return fn ? fn(v) || [] : []; } catch { return []; } };
    for (const t of get(bld.terraces)) {
      const y = t.y, level = t.level ?? Math.floor(y / 100); if (y === undefined || (harbour && level === 0) || !(t.w > 1 && t.d > 1)) continue;
      const bed = { x0: t.x - t.w / 2, x1: t.x + t.w / 2, z0: t.z - t.d / 2, z1: t.z + t.d / 2, y, level, side: Math.sign(t.z) };
      carpet(bed, level, { bush: .13, tall: 1.2, tuft: .25, bare: .26 });
      for (let i = 0, n = Math.min(5, Math.floor(t.w * t.d / 34 + r())); i < n; i++) {
        const x = r.range(bed.x0 + .8, bed.x1 - .8), z = r.range(bed.z0 + .8, bed.z1 - .8), s = t.d > 7 && r.chance(.25) ? 'ficus' : r.chance(.07) ? 'maple' : r.chance(.5) ? 'olive' : 'small', rad = SPECIES[s].rx, edge = Math.abs(t.z) - t.d / 2;
        if (!clearOfCore(x, z, rad) || (edge < 44 && Math.abs(x) - rad < 11) || edge < 13) continue; add(s, x, y - .12, z, r.range(.7, 1.05), level, { w: .25 + .7 * r() });
      }
    }
    for (const l of get(bld.ledges)) {
      const { x0, x1, y, z, level } = l; if (harbour && level === 0) continue; const sg = Math.sign(z) || 1;
      for (const [a, b] of Math.abs(z) < 44 ? [[x0, Math.min(x1, -13)], [Math.max(x0, 13), x1]] : [[x0, x1]]) {
        if (b - a < 1.6 || Math.abs(z) < 12) continue; const room = Math.min(17, y - level * 100 - (Math.abs(z) < 44 ? 14 : 2)); if (room < 1.2) continue;
        // whole stretches of wall are clad from ledge to ledge
        const rich = noise((a + b) * .02 + v * 13 + sg * 7, y * .028); if (rich < .2) continue;
        spill(a, y - .1, z - sg * .12, [1, 0], [0, -sg], b - a, level, rich > .42 ? 11 : 5, room, v + y * .013 + a * .11, rich > .42 ? 1 : .6);
      }
    }
    // living walls: continuous ivy, 10-30 m across, over the clad cuboids of the massing
    const garden = [3, 7, 11].includes(v % 12) ? -.07 : 0, U_ = mass.USE || {};
    /** one ivy face: origin at its foot, u along it, n outward; the clad faces carry cuboids up to 2.4 m proud, so the mat stands well off */
    const ivy = (o, u, n, w, h, level, side, thr, stand) => {
      const xz = s => o[0] + u[0] * s + (o[2] + u[2] * s) * .8;
      const at = (s, t) => {
        const x = xz(s), y = o[1] + t, f = fbm(x * .05 + v * 17 + side * 9, y * .042), b = fbm(x * .3 + v, y * .24 + 8), rim = Math.min(s, w - s, t + .3, h - t);
        const cov = smooth(thr - .05, thr + .07, f) * smooth(-.1, 1.3, rim + (b - .5) * 1.8), d = drift(v, x, y, side), k = .3 + 1.15 * b * b + .2 * b;
        return { cover: cov, out: .15 + cov * (stand + 2.4 * b * b) * smooth(-.6, 1.2, rim), bloom: d?.amt || 0, hue: HUES[d?.kind], tint: [k * (.9 + .2 * f), k, k * 1.04] };
      };
      let any = false; for (let i = 0; i < 9 && !any; i++) any = at(w * ((i % 3) + .5) / 3, h * (Math.floor(i / 3) + .5) / 3).cover > .3; if (!any) return;
      skins.push({ o, u, v: [0, 1, 0], n, w, h, fine: 1.75, max: 2, area: w * h, tile: (s, t) => [xz(s), o[1] + t], at });
      for (let i = 0, m = Math.round(w * h * .04 + r() * .8); i < m; i++) { const s = r.range(.3, .7) * w + r.range(-.4, .4) * (w - 1.2), t = r.range(.4, h - .4), a = at(s, t); if (a.cover < .8) continue; add(a.bloom > r() ? (a.hue === HUES.magenta ? 'bloom' : 'autumn') : 'bush', o[0] + u[0] * s + n[0] * a.out * .8, o[1] + t - .5, o[2] + u[2] * s + n[2] * a.out * .8, r.range(.7, 1.6), level, { sy: r.range(.9, 1.5), w: .3 + .7 * r() }); }
    };
    const clothe = c => c.use === U_.CLAD || c.use === U_.BLIND ? 0 : c.use === U_.METAL ? .07 : c.use === U_.GLASS || c.use === U_.PORTAL || c.use === U_.VOID || c.use === U_.SHOP ? null : .16;
    for (const L of levels) {
      if (harbour && L.k === 0) continue; const side = L.side;
      for (const c of L.cells) {
        const w = c.x1 - c.x0, y0 = Math.max(c.y0, c.d < 44 ? 14.3 : 3), h = c.y1 - y0, more = clothe(c);
        if (more === null || w < 1.9 || h < 3 || c.d > 62 || c.d < 13 || (c.d < 47 && c.x1 > -11.6 && c.x0 < 11.6)) continue;
        ivy([side > 0 ? c.x1 : c.x0, L.k * 100 + y0, side * c.d], [side > 0 ? -1 : 1, 0, 0], [0, 0, -side], w, h, L.k, side, .33 + garden + more + (c.d > 50 ? .05 : 0), more ? .5 : 1.2);
      }
      // the flanks are what one sees looking along the canyon
      for (const f of L.sides || []) {
        const y0 = Math.max(f.y0, f.d0 < 44 ? 14.3 : 3), h = f.y1 - y0, w = f.d1 - f.d0, more = clothe(f.c); if (more === null || f.blank || w < 1.4 || h < 3 || f.d0 < 13 || f.d1 > 66 || (f.d0 < 47 && Math.abs(f.x) < 13)) continue;
        ivy([f.x, L.k * 100 + y0, side * f.d0 * (side * -f.nx > 0 ? 1 : 0) + side * f.d1 * (side * -f.nx > 0 ? 0 : 1)], [0, 0, -f.nx], [f.nx, 0, 0], w, h, L.k, side + 2, .35 + garden + Math.min(more, .07), more ? .3 : .8);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ drawing a bay
  const q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
  function standIns(list, near, grow = 1) {
    const M = [], C = [], A = [];
    for (const t of list) {
      const far = near ? tiersOf(t.p).far : 0;
      if (t.p.startsWith('vine')) {
        const n = +t.p[4], len = CURTAIN[n], mid = (1 - len - .1) / 2; m4.compose(v3.set(t.x, t.y + mid * t.sy, t.z), q4.setFromEuler(e3.set(0, t.yaw, 0)), s3.set(2.7 * grow, (len + 1.1) / 2 * t.sy, 1));
        M.push(...m4.elements); C.push(...t.col); A.push(PLANAR + n, far, mid * t.sy, 0); continue;
      }
      const [look, scale, hue] = LIKE[t.p], P = PIC[look], k = t.k * scale * (t.pin ? Math.min(grow, 1.1) : grow), lean = (SPECIES[t.p]?.lean || 0) * t.k, up = P.cy * t.k * scale * t.sy;
      m4.compose(v3.set(t.x + Math.sin(t.yaw) * lean, t.y + up, t.z + Math.cos(t.yaw) * lean), q4.setFromEuler(e3.set(0, t.yaw, 0)), s3.set(P.R * k, P.R * k * t.sy, P.R * k));
      M.push(...m4.elements); C.push(t.col[0] * (hue?.[0] ?? 1), t.col[1] * (hue?.[1] ?? 1), t.col[2] * (hue?.[2] ?? 1)); A.push(P.i, far, up, lean);
    }
    return M.length ? { geometry: impostorQuad(new Float32Array(A)), ...imp, matrices: new Float32Array(M), colors: new Float32Array(C), cast: true, receive: true } : null;
  }

  // Blankets take a while to work out, so the ones needed next are made ahead, a few milliseconds a frame.
  const blankets = new Map(), coarse = density > .9 ? 1 : density > .5 ? 1.4 : 1.9;
  function blanket(v, kind, lod, ms = Infinity) {
    const id = `${v}|${kind}|${lod}`; let j = blankets.get(id); if (!j) blankets.set(id, j = { i: 0, b: skinBuilder(), g: undefined }); if (j.g !== undefined) return j.g;
    const { skins } = site(v, kind), cell = [1, 2.1, 6][lod] * coarse, least = [0, 14, 60][lod], t0 = performance.now();
    while (j.i < skins.length) { const s = skins[j.i++]; if (s.max >= lod && s.area > least) j.b.sheet({ ...s, cell: s.fine * cell }); if (performance.now() - t0 > ms) return undefined; }
    j.g = j.b.build(); j.b = null; if (j.g) j.g.userData.shared = true; return j.g;
  }
  function ahead() {
    const c = bayAt(ctx.player.X), [a, b] = ctx.q.lod;
    for (const [d, lod] of [[a + 1, 0], [b + 1, 1]]) for (const i of [c + d, c - d]) { if (i < 0 || i >= BAYS || kindOf(i) === 'gate') continue; const v = variantOf(i), k = kindOf(i); if (blankets.get(`${v}|${k}|${lod}`)?.g === undefined) { blanket(v, k, lod, 2); return; } }
  }

  function buildVariant(v, lod, kind) {
    if (kind === 'gate') return null;
    const { items } = site(v, kind), meshes = [], keep = [1, .62, .3, .1][lod], small = [1, .4, .12, 0][lod];
    const list = items.filter(t => !TUFTS.has(t.p) && (t.pin || t.w < (SPECIES[t.p]?.foot ? small : keep)));
    const m = standIns(list, lod === 0, [1, 1.06, 1.25, 1.5][lod]); if (m) { m.cast = lod < 3; meshes.push(m); }
    if (lod < 3) {
      const g = blanket(v, kind, lod); if (g) meshes.push({ geometry: g, material: skinMat, cast: false, receive: true });
    }
    return { meshes };
  }

  function plant(list, lod) {
    const thin = i => ((i * 2654435761) >>> 0) / 4294967296, meshes = [], by = new Map();
    const all = list.map((p, i) => ({ p: !p.type || p.type === 'date_palm' || p.type === 'palm' ? 'palm' : SPECIES[p.type] ? p.type : 'mangrove', x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw ?? thin(i + 7) * 6.283, k: p.s ?? p.scale ?? .85 + thin(i) * .3, sy: 1, col: [.9 + .2 * thin(i + 3), 1, 1] }));
    if (lod > 1) { const m = standIns(all, false); return m ? { meshes: [{ ...m, cast: false }] } : null; }
    for (const t of all) { const key = t.p === 'palm' ? 'palm' : t.p + (lod || list.length > 14 ? 1 : 0); if (!by.has(key)) by.set(key, []); by.get(key).push(t); }
    for (const [key, ts] of by) {
      const matrices = new Float32Array(ts.length * 16), colors = new Float32Array(ts.length * 3);
      ts.forEach((t, i) => { m4.compose(v3.set(t.x, t.y, t.z), q4.setFromEuler(e3.set(0, t.yaw, 0)), s3.set(t.k, t.k, t.k)).toArray(matrices, i * 16); colors.set(t.col, i * 3); });
      for (const p of key === 'palm' ? palm.map(q => q.far) : [{ geometry: geo(key), ...leafMat }]) meshes.push({ geometry: p.geometry, material: p.material, depthMaterial: p.depthMaterial, matrices, colors, cast: true, receive: true });
    }
    return meshes.length ? { meshes } : null;
  }

  // palms where the marina asks for them (absolute X)
  let spots = null;
  function buildBay(i, lod) {
    if (!marina.palmSpots || kindOf(i) === 'std') return null;
    spots ??= marina.palmSpots() || [];
    const here = spots.filter(p => Math.round((p.X ?? p.x) / BAY) === i).map(p => ({ ...p, x: (p.X ?? p.x) - i * BAY }));
    return here.length ? plant(here, Math.min(lod, 3)) : null;
  }

  const near = createNear(ctx, site, tiersOf, nearProto); near.setReach(82 * D);
  api = { name: 'greenery', buildVariant, buildBay, plantAt: plant, update: () => { near.update(); if (!ctx.shot) ahead(); }, near, pics, site };
  return api;
}
