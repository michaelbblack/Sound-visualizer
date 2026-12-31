// Leaf blankets: ivy on walls, curtains over ledges and fascias, ground cover in beds.
// A blanket is a coarse grid pushed out of its surface in billows (worked out here, so
// light and shade are real) and drawn with the ivy tile; a per-vertex cover value
// thins it leaf by leaf towards a ragged edge, and drifts of colour replace leaves.
import * as THREE from 'three';
import { patch } from '../core/shared.js';

export const TILE = 4;                     // metres covered by the ivy tile

export function skinMaterial(tex, final) {
  return patch(new THREE.MeshStandardMaterial({ alphaTest: .5, side: THREE.DoubleSide, roughness: .85, vertexColors: true }), 'green-skin', {
    uniforms: { tIvy: { value: tex } },
    vPars: 'attribute vec4 aSkin; attribute float aBloom; varying vec2 vTile; varying vec4 vSkin; varying float vBloom, vLeaf;',
    vertex: 'vTile = uv; vSkin = aSkin; vBloom = aBloom; vLeaf = .5;',
    fPars: 'uniform sampler2D tIvy; varying vec2 vTile; varying vec4 vSkin; varying float vBloom, vLeaf; float ivyH;',
    color: /* glsl */`{
      // a second, larger, turned and blurred reading of the tile breaks up its repeat
      vec4 t = texture2D(tIvy, vTile), t2 = texture2D(tIvy, vec2(vTile.y, -vTile.x) * .37 + .31, 3.5); ivyH = t.a;
      float a = t.a * .8 + t2.a * .2 + vSkin.w * 1.3 - 1.;
      diffuseColor.a = clamp(a * 9. + .5, 0., 1.);
      vec3 leaf = t.rgb * (.35 + .75 * t.a) * (.55 + 1.5 * t2.a);
      float pick = lnHash(floor(vTile * 53.)) * .7 + lnNoise(vTile * 9.) * .3;
      leaf = mix(leaf, vSkin.rgb * (.12 + 1.1 * t.a * t.a) * (.6 + .8 * pick), smoothstep(pick - .06, pick + .06, vBloom) * smoothstep(.25, .45, t.a));
      diffuseColor.rgb *= leaf; }`,
    normal: /* glsl */`{ // relief of the single leaves
      vec2 dx = dFdx(vTile), dy = dFdy(vTile); float k = .075 / (1. + 90. * max(length(dx), length(dy)));
      vec2 dH = vec2(texture2D(tIvy, vTile + dx).a, texture2D(tIvy, vTile + dy).a) - ivyH; dH *= k * faceDirection;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2)); }`,
    final });
}

/** Collects blankets into one geometry. */
export function skinBuilder() {
  const P = [], T = [], C = [], S = [], B = [], N = [], I = [];
  /**
   * o: origin, u and v: unit axes with u x v = n pointing out of the surface; w, h: extent; cell: grid pitch.
   * at(s, t) -> { cover 0..1, out: metres, bloom 0..1, hue: [r,g,b], tint: [r,g,b] } or null; tile(s, t) -> metres along the tile axes.
   */
  function sheet({ o, u, v, n, w, h, cell, at, tile }) {
    const nu = Math.max(1, Math.round(w / cell)), nv = Math.max(1, Math.round(h / cell)), row = nu + 1, base = P.length / 3, cov = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i * w / nu, t = j * h / nv, a = at(s, t) || at.none || { cover: 0, out: 0 }, [tu, tv] = tile(s, t), d = a.out;
      P.push(o[0] + u[0] * s + v[0] * t + n[0] * d, (a.lift || 0) + o[1] + u[1] * s + v[1] * t + n[1] * d, o[2] + u[2] * s + v[2] * t + n[2] * d);
      T.push(tu / TILE, tv / TILE); cov.push(a.cover); const c = a.tint || [1, 1, 1], e = a.hue || [0, 0, 0]; C.push(c[0], c[1], c[2]); S.push(e[0], e[1], e[2], a.cover); B.push(a.bloom || 0);
    }
    const p = (i, j) => (base + j * row + i) * 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = p(Math.min(nu, i + 1), j), b = p(Math.max(0, i - 1), j), c = p(i, Math.min(nv, j + 1)), d = p(i, Math.max(0, j - 1));
      const x1 = P[a] - P[b], y1 = P[a + 1] - P[b + 1], z1 = P[a + 2] - P[b + 2], x2 = P[c] - P[d], y2 = P[c + 1] - P[d + 1], z2 = P[c + 2] - P[d + 2];
      let x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; const l = Math.hypot(x, y, z) || 1; N.push(x / l, y / l, z / l);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i; if (Math.max(cov[a], cov[a + 1], cov[a + row], cov[a + row + 1]) < .06) continue;
      const q = base + a; if ((i + j) & 1) I.push(q, q + 1, q + row, q + 1, q + row + 1, q + row); else I.push(q, q + 1, q + row + 1, q, q + row + 1, q + row);
    }
  }
  function build() {
    if (!I.length) return null;
    // drop vertices that no triangle uses
    const map = new Int32Array(P.length / 3).fill(-1), order = []; for (let i = 0; i < I.length; i++) { if (map[I[i]] < 0) { map[I[i]] = order.length; order.push(I[i]); } I[i] = map[I[i]]; }
    const take = (src, k) => { const a = new Float32Array(order.length * k); order.forEach((s, d) => { for (let i = 0; i < k; i++) a[d * k + i] = src[s * k + i]; }); return new THREE.BufferAttribute(a, k); };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', take(P, 3)); g.setAttribute('normal', take(N, 3)); g.setAttribute('uv', take(T, 2)); g.setAttribute('color', take(C, 3)); g.setAttribute('aSkin', take(S, 4)); g.setAttribute('aBloom', take(B, 1));
    g.setIndex(I); g.computeBoundingSphere(); return g;
  }
  return { sheet, build };
}
