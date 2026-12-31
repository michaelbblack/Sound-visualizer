// Running tunnels through the rock under the building: a blasted horseshoe with
// bolts and sprayed concrete, alternating with stretches of ring segments, lamps
// every 20 m, cable trays, a walkway, and cross passages every 140 m. The express
// pair shares a long arcade, so a train going the other way flickers past.
import * as THREE from 'three';
import { tunnelMaterial, pillarMaterial, lampMaterial, RU } from './rail-materials.js';

const SEG = 140, RING = 1.25;
// cross-section relative to the track centre, from the far foot over the crown to the arcade side
const FOOT = -1.25, W = 3.3;
function outline(arcade) {
  const p = []; const n = 7; for (let i = 0; i < n; i++) p.push([W, FOOT + (2.2 - FOOT) * i / n]);
  for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; p.push([W * Math.cos(a), 2.2 + 3.5 * Math.sin(a)]); }
  if (arcade) p.push([-W, 3.1]), p.push(null), p.push([-W, .9]), p.push([-W, FOOT]);
  else for (let i = 1; i <= n; i++) p.push([-W, 2.2 - (2.2 - FOOT) * i / n]);
  return p;
}
function tunnelGeometry(arcade) {
  const pos = [], inn = [], uv = [], k = [], col = [], idx = [], P = outline(arcade), N = Math.round(SEG / RING);
  const strip = (a, b, na, nb, ua, ub, kind, c, dx, tot) => { const n = kind ? 1 : dx; for (let i = 0; i < n; i++) { const x0 = SEG * i / n, x1 = SEG * (i + 1) / n, o = pos.length / 3;
    pos.push(x0, a[1], a[0], x1, a[1], a[0], x1, b[1], b[0], x0, b[1], b[0]); inn.push(0, ...na, 0, ...na, 0, ...nb, 0, ...nb); uv.push(tot, ua, tot, ua, tot, ub, tot, ub); for (let q = 0; q < 4; q++) { k.push(kind); col.push(...c); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } };
  let s = 0; const at = i => { const a = P[i]; if (!a) return null; if (a[1] <= 2.2 + 1e-6) return [0, a[0] > 0 ? -1 : 1]; const y = (a[1] - 2.2) / 3.5, z = a[0] / W, l = Math.hypot(y, z); return [-y / l, -z / l]; };
  let tot = 0; for (let i = 0; i < P.length - 1; i++) if (P[i] && P[i + 1]) tot += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if (!a || !b) { continue; } const l = Math.hypot(b[0] - a[0], b[1] - a[1]); strip(a, b, at(i), at(i + 1), s, s + l, 0, [arcade ? 0 : (a[0] < 0 ? 1 : 0), 0, 0], N, tot); s += l; }
  const F = (z0, y0, z1, y1, n, c, kind = 2) => strip([z0, y0], [z1, y1], n, n, 0, Math.hypot(z1 - z0, y1 - y0), kind, c, 1, 1);
  F(-W, FOOT, W, FOOT, [1, 0], [.2, .2, .2], 1);
  const box = (z0, z1, y0, y1, c) => { F(z0, y1, z1, y1, [1, 0], c); F(z0, y0, z0, y1, [0, -1], c); F(z1, y0, z1, y1, [0, 1], c); F(z0, y0, z1, y0, [-1, 0], c); };
  for (const z of [-1.05, 1.05]) { box(z - .2, z + .2, FOOT, -.62, [.36, .34, .31]); box(z - .15, z + .15, -.62, -.57, [.6, .6, .6]); }
  box(2.35, W, FOOT, -.15, [.42, .40, .36]);                    // walkway and handrail
  box(3.02, 3.06, .85, .90, [.55, .36, .2]); box(3.02, 3.06, .45, .48, [.55, .36, .2]);
  for (const y of [2.45, 2.7, 2.95]) box(3.0, 3.22, y, y + .06, [.16, .16, .17]); if (!arcade) for (const y of [2.4, 2.7]) box(-3.2, -3.0, y, y + .05, [.16, .16, .17]);
  box(-.9, -.55, 5.25, 5.5, [.3, .3, .3]);
  if (arcade) { box(-W - .3, -W, .7, .9, [.42, .39, .35]); box(-W - .3, -W, 3.1, 3.3, [.42, .39, .35]); }
  const g = new THREE.BufferGeometry(), A = (n, a, z) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), z));
  A('position', pos, 3); A('aIn', inn, 3); A('uv', uv, 2); A('aK', k, 1); A('color', col, 3); g.setIndex(idx.length && pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : idx); return g;
}

export function buildTunnels() {
  const g = new THREE.Group(), MAXT = 14, MAXL = 14 * 14;
  const mk = (geo, m, n, order = 0) => { const o = new THREE.InstancedMesh(geo, m, n); o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; o.count = 0; o.renderOrder = order; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(o); return o; };
  const express = mk(tunnelGeometry(true), tunnelMaterial(), MAXT * 2), local = mk(tunnelGeometry(false), tunnelMaterial(), MAXT * 2);
  const plane = new THREE.PlaneGeometry(SEG, 2.2).translate(SEG / 2, 2.0, 0), pillars = mk(plane, pillarMaterial(), MAXT, 21);
  const lamp = mk(new THREE.PlaneGeometry(1, .13), lampMaterial(), MAXL * 2, 22);
  const m = new THREE.Matrix4(), flip = new THREE.Matrix4().makeRotationY(Math.PI);
  return { group: g,
    /**
     * rx: render x to centre on; tracks: indices to draw (0..3); reach: segments each way.
     * hall: render x of the nearest station, whose own length is left out.
     * Everything is snapped to absolute multiples of its own period, so nothing slides.
     */
    update(rx, tracks, reach, hall = 1e9) {
      const base = Math.floor(rx / SEG); let ne = 0, nl = 0, np = 0, nk = 0; const streak = Math.max(1.3, RU.uBlur.value);
      const put = (o, i, x, z, turn) => { m.makeTranslation(turn ? x + SEG : x, 0, z); if (turn) m.multiply(flip); o.setMatrixAt(i, m); };
      for (const t of tracks) {
        const z = [-21.4, -3.6, 3.6, 21.4][t], ex = t === 1 || t === 2, s = t < 2;
        for (let k = -reach; k <= reach; k++) if (Math.abs((base + k + .5) * SEG - hall) > 60) put(ex ? express : local, ex ? ne++ : nl++, (base + k) * SEG, z, s);
        const L = Math.round(rx / 20), n = Math.min(48, reach * 7);
        for (let k = -n; k <= n && nk < MAXL * 2 - 1; k++) for (const e of ex ? [1] : [1, -1]) { m.makeScale(streak, 1, 1); m.setPosition((L + k) * 20, 1.95, z + (s ? -1 : 1) * e * 3.02); if ((s ? -1 : 1) * e > 0) { m.elements[0] = -streak; m.elements[10] = -1; } lamp.setMatrixAt(nk++, m); }
      }
      if (tracks.includes(1) || tracks.includes(2)) for (let k = -reach; k <= reach; k++) { m.makeTranslation((base + k) * SEG, 0, 0); pillars.setMatrixAt(np++, m); }
      express.count = ne; local.count = nl; pillars.count = np; lamp.count = nk; for (const o of [express, local, pillars, lamp]) o.instanceMatrix.needsUpdate = true;
    } };
}
