// Where the triangles go: open with ?tally=1 (or call from the test tools). Counts every draw of one frame by the
// module that made the object, split into the picture and the shadow maps.
/** Draws `frames` frames and returns { module: [picture triangles, shadow triangles, picture calls, shadow calls] } for the heaviest one. */
export function tally(ctx, frames = 4) {
  const r = ctx.renderer, plain = r.renderBufferDirect; let sum = {}, best = null, most = -1, all = 0;
  const owner = o => { for (; o; o = o.parent) if (o.userData.mod) return o.userData.mod + (o.userData.lod !== undefined ? ' ' + o.userData.lod : ''); return 'other'; };
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const n = Math.min(geometry.drawRange.count, group?.count ?? Infinity, geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0);
    const t = object.isMesh ? n / 3 * (object.isInstancedMesh ? object.count : geometry.isInstancedBufferGeometry ? geometry.instanceCount || 0 : 1) : 0, s = scene === null ? 1 : 0;
    const c = sum[owner(object)] ??= [0, 0, 0, 0]; c[s] += t; c[2 + s]++; all += t;
    return plain.call(r, camera, scene, geometry, material, object, group);
  };
  try { for (let i = 0; i < frames; i++) { sum = {}; all = 0; ctx.frame(1 / 30, false); if (all > most) { most = all; best = sum; } } } finally { r.renderBufferDirect = plain; }
  return Object.fromEntries(Object.entries(best).sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1]).map(([k, v]) => [k, v.map(Math.round)]));
}
export const total = t => { const s = [0, 0, 0, 0]; for (const k in t) t[k].forEach((v, i) => { s[i] += v; }); return s; };
