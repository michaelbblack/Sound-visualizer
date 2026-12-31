// Park district, folding: many instances of small models become one static mesh per bay and level, so a bay
// costs a handful of draws instead of a hundred. Each folded mesh keeps two versions in one index, fine
// first and light after it; ranges() picks the part to draw for the picture and for each shadow map.
import * as THREE from 'three';

/** A model's attribute in the folded number format, worked out once per model. */
const packs = new WeakMap();
function packed(g, { name, k, a: { constructor: T } }) { let m = packs.get(g); if (!m) packs.set(g, m = {}); return m[name] ??= k === 1 ? g.attributes[name].array : T.from(g.attributes[name].array, x => Math.max(0, Math.min(1, x)) * k + .5); }
/**
 * items: [{ near, far, matrices, cast, tag? }]. near, far and the optional low (for shadow maps only) are geometries with the same attributes;
 * cast: 2 throws a shadow in every map, 1 only in the sharp one, 0 never. tag(n): four bytes for instance n.
 * extra: further attributes to copy, [name, size, 'f32' | 'unorm8' | 'unorm16'].
 */
export function fold(items, extra = []) {
  items = [...items].sort((a, b) => b.cast - a.cast); const lods = items.some(e => e.far && e.far !== e.near) ? ['near', 'far'] : ['near']; if (items.some(e => e.low)) lods.push('low');
  let nv = 0, ni = 0; for (const l of lods) for (const e of items) { const g = e[l] || e.near, n = e.matrices.length / 16; nv += g.attributes.position.count * n; ni += g.index.count * n; }
  if (!ni) return null;
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), I = new Uint32Array(ni), tags = items.some(e => e.tag) ? new Uint8Array(nv * 4) : null;
  const X = extra.map(([name, size, kind]) => ({ name, size, k: kind === 'unorm8' ? 255 : kind === 'unorm16' ? 65535 : 1, norm: kind !== 'f32', a: new (kind === 'unorm8' ? Uint8Array : kind === 'unorm16' ? Uint16Array : Float32Array)(nv * size) }));
  let v = 0, i = 0; const split = {};
  for (const l of lods) { const s = split[l] = { start: i, all: 0, near: 0, wide: 0 };
    for (const e of items) {
      const g = e[l] || e.near, p = g.attributes.position.array, q = g.attributes.normal.array, qs = g.attributes.normal.itemSize, qk = g.attributes.normal.normalized ? 1 / 127 : 1, ix = g.index.array, c = p.length / 3, src = X.map(x => packed(g, x));
      for (let n = 0; n < e.matrices.length / 16; n++) { const m = e.matrices.subarray ? e.matrices.subarray(n * 16, n * 16 + 16) : e.matrices.slice(n * 16, n * 16 + 16), t = e.tag?.(n);
        for (let k = 0; k < c; k++) { const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2], w = v + k; P[w * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[w * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[w * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
          const a = q[k * qs] * qk, b = q[k * qs + 1] * qk, d = q[k * qs + 2] * qk, nx = m[0] * a + m[4] * b + m[8] * d, ny = m[1] * a + m[5] * b + m[9] * d, nz = m[2] * a + m[6] * b + m[10] * d, L = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); N[w * 4] = nx * L; N[w * 4 + 1] = ny * L; N[w * 4 + 2] = nz * L;
          if (t) for (let j = 0; j < 4; j++) tags[w * 4 + j] = t[j]; }
        for (let j = 0; j < X.length; j++) X[j].a.set(src[j], v * X[j].size);
        for (let f = 0; f < ix.length; f++) I[i + f] = ix[f] + v; i += ix.length; v += c; }
      s.all = i - s.start; if (e.cast) s.near = s.all; if (e.cast > 1) s.wide = s.all; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); for (const x of X) g.setAttribute(x.name, new THREE.BufferAttribute(x.a, x.size, x.norm)); if (tags) g.setAttribute('aWho', new THREE.BufferAttribute(tags, 4, true));
  g.setIndex(new THREE.BufferAttribute(I, 1)); split.near.shade = split.low || split.far || split.near; g.userData.split = split; g.setDrawRange(0, split.near.all); return g;
}
/** Static meshes of one material joined into one: [{ geometry }] with equal attributes. */
export function join(list) {
  if (list.length === 1) return list[0].geometry; const g = new THREE.BufferGeometry(), first = list[0].geometry; let nv = 0, ni = 0; for (const { geometry: o } of list) { nv += o.attributes.position.count; ni += o.index.count; }
  for (const name in first.attributes) { const a = first.attributes[name], b = new a.array.constructor(nv * a.itemSize); let at = 0; for (const { geometry: o } of list) { b.set(o.attributes[name].array, at); at += o.attributes[name].array.length; } g.setAttribute(name, new THREE.BufferAttribute(b, a.itemSize, a.normalized)); }
  const I = new Uint32Array(ni); let v = 0, i = 0; for (const { geometry: o } of list) { const x = o.index.array; for (let k = 0; k < x.length; k++) I[i + k] = x[k] + v; i += x.length; v += o.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}

/**
 * Hooks that choose what part of a folded or layered mesh is drawn. far(): the visitor is a bay away;
 * here(o): he is on this storey. The map's width tells the sharp shadow map (90 m) from the wide one.
 */
export function ranges(o, far, here) {
  const g = o.geometry, s = g.userData.split, L = g.userData.layers;
  if (s) { const lod = () => (far() || !here(o, 60)) && s.far || s.near, set = (a, n) => g.setDrawRange(a, n);
    o.onBeforeRender = () => { const r = lod(); set(r.start, r.all); };
    o.onBeforeShadow = (r, ob, c, sc) => { const q = s.near.shade, wide = sc.right > 60; set(q.start, wide ? q.wide : here(o) ? q.near : 0); }; }
  else if (L) { // architecture: solid parts first, then those too thin for a shadow, then fine parts for visitors on the storey
    o.onBeforeRender = () => g.setDrawRange(0, o.userData.below ? 0 : L.fine && here(o, L.reach) ? L.solid + L.skin + L.fine : L.solid + L.skin);
    o.onBeforeShadow = (r, ob, c, sc) => g.setDrawRange(0, (sc.right > 60 ? here(o, 260) : here(o) && !o.userData.below) ? L.solid : 0); }
}
