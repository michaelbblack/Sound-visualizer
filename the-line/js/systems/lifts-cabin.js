// The glass cabin: opaque frame, glazing, door leaves, and the live display inside the player's cabin.
import * as THREE from 'three';
import { M } from '../materials.js';
import { Geo, F, lit, materials, pool, put } from './lifts-kit.js';
import { CABIN } from './lifts-core.js';

const { hx, hz, h } = CABIN;
export const LEAF = .76;                              // width of one door leaf

/** Front (doors) faces local -z. detail 1 is the one people stand in. */
export function cabinParts(detail) {
  const K = new Geo(), G = new Geo(), post = .045;
  // floor with a glass strip along the front, so the drop is visible
  K.box(-hx, hx, -.16, -.03, .0, hz, F.steelDark); K.quad([-hx, 0, hz], [hx, 0, hz], [hx, 0, 0], [-hx, 0, 0], lit(F.stone, .5));
  for (const e of [-1, 1]) K.box(Math.min(e * 1.02, e * hx), Math.max(e * 1.02, e * hx), -.16, 0, -hz, 0, F.steelDark);
  K.box(-1.02, 1.02, -.16, 0, -hz, -hz + .16, F.steelDark); K.box(-.02, .02, -.16, -.01, -hz + .16, 0, F.steelDark); K.box(-1.02, 1.02, -.03, .004, -.03, .03, F.bronze);
  G.quad([-1.02, -.02, 0], [1.02, -.02, 0], [1.02, -.02, -hz + .16], [-1.02, -.02, -hz + .16]);
  for (const e of [-1, 1]) K.box(e * hx - .012, e * hx + .012, -.18, -.15, -hz, hz, F.lamp);
  // roof: tray, glowing panel, turntable
  K.box(-hx, hx, h - .12, h, -hz, hz, F.steelDark); K.quad([-1.02, h - .13, -.92], [1.02, h - .13, -.92], [1.02, h - .13, .92], [-1.02, h - .13, .92], detail ? F.soft : lit(F.soft, 4));
  K.box(-hx, hx, h - .2, h - .12, -hz, -hz + .14, F.bronze); K.box(-hx, hx, h - .2, h - .12, hz - .14, hz, F.bronze); for (const e of [-1, 1]) K.box(Math.min(e * (hx - .14), e * hx), Math.max(e * (hx - .14), e * hx), h - .2, h - .12, -hz, hz, F.bronze);
  const n = detail ? 28 : 10; K.rod('y', h, h + .14, 0, 0, .62, F.bronzeDark, n); K.box(-.24, .24, h + .1, h + .24, -.7, .7, F.steelDark);
  // back wall with the guide disc behind it
  K.box(-.86, .86, 0, h - .12, hz - .05, hz, F.steelDark); K.quad([.86, .0, hz - .055], [-.86, 0, hz - .055], [-.86, h - .2, hz - .055], [.86, h - .2, hz - .055], lit(F.bronze, .7));
  K.rod('z', hz, hz + .12, 0, 1.45, .74, F.steelDark, n); for (const e of [-1, 1]) K.box(e * .28 - .1, e * .28 + .1, .75, 2.15, hz + .1, hz + .24, F.bronzeDark);
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(x * (hx - post) - post, x * (hx - post) + post, 0, h - .12, z * (hz - post) - post, z * (hz - post) + post, F.bronze, 'yY');
  if (detail) {
    for (const e of [-1, 1]) { K.rod('z', -.95, 1.0, e * (hx - .12), .95, .022, F.bronze, 10); K.box(Math.min(e * (hx - .06), e * (hx - .02)), Math.max(e * (hx - .06), e * (hx - .02)), 0, .16, -hz + .1, hz - .1, F.steelDark);
      for (const z of [-.8, .85]) K.rod('x', Math.min(e * hx, e * (hx - .12)), Math.max(e * hx, e * (hx - .12)), -z, .95, .013, F.steelDark, 6); }
    K.box(-.82, .82, .42, .5, hz - .42, hz - .06, lit(F.timber, .4)); for (const x of [-.7, .7]) K.box(x - .02, x + .02, .28, .42, hz - .36, hz - .06, F.steelDark);   // perch
    K.box(-.62, .62, 1.24, 1.98, hz - .085, hz - .05, F.black);
  }
  // glazing: sides, rear corners, front lights
  for (const e of [-1, 1]) {
    const x = e * (hx - .02); G.quad(...(e > 0 ? [[x, 0, hz], [x, 0, -hz], [x, h - .12, -hz], [x, h - .12, hz]] : [[x, 0, -hz], [x, 0, hz], [x, h - .12, hz], [x, h - .12, -hz]]));
    const a = Math.min(e * LEAF, e * hx), b = Math.max(e * LEAF, e * hx); G.quad([b, 0, -hz + .02], [a, 0, -hz + .02], [a, h - .12, -hz + .02], [b, h - .12, -hz + .02]);
    const c = Math.min(e * .86, e * hx), d = Math.max(e * .86, e * hx); G.quad([c, 0, hz - .02], [d, 0, hz - .02], [d, h - .12, hz - .02], [c, h - .12, hz - .02]);
    K.box(e * (LEAF + .02) - .02, e * (LEAF + .02) + .02, 0, h - .12, -hz, -hz + .05, F.steelDark);
  }
  K.box(-LEAF, LEAF, 2.32, 2.38, -hz, -hz + .06, F.steelDark); G.quad([LEAF, 2.38, -hz + .02], [-LEAF, 2.38, -hz + .02], [-LEAF, h - .12, -hz + .02], [LEAF, h - .12, -hz + .02]);
  return { frame: K.build(), glass: G.build() };
}
export function leafParts() {
  const K = new Geo(), G = new Geo(), w = LEAF / 2, H = 2.32;
  for (const e of [-1, 1]) K.box(e * (w - .02) - .02, e * (w - .02) + .02, 0, H, -.018, .018, F.steelDark); K.box(-w, w, 0, .07, -.018, .018, F.steelDark); K.box(-w, w, H - .06, H, -.018, .018, F.steelDark); K.box(-w, w, 1.02, 1.045, -.02, .02, F.bronze);
  G.quad([w, .07, 0], [-w, .07, 0], [-w, H - .06, 0], [w, H - .06, 0]); return { frame: K.build(), glass: G.build() };
}

/** The passenger's cabin with its own door leaves and wall display. */
export function createCar(scene) {
  const { kit } = materials(), g = new THREE.Group(), P = cabinParts(1), L = leafParts(), glass = M.glassClear;
  const add = (geo, mat, order = 0) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
  add(P.frame, kit, 9); add(P.glass, glass, 6); const leaves = [add(L.frame, kit, 9), add(L.frame, kit, 9)], panes = [add(L.glass, glass, 6), add(L.glass, glass, 6)];
  const c = document.createElement('canvas'); c.width = 512; c.height = 304; const x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const scr = add(new THREE.PlaneGeometry(1.2, .7125), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.6, 1.6, 1.6) }), 9); scr.position.set(0, 1.61, hz - .09); scr.rotation.y = Math.PI;
  g.visible = false; scene.add(g); let last = '';
  return {
    group: g,
    doors(f) { leaves.forEach((m, k) => { const e = k ? 1 : -1; m.position.set(e * (LEAF / 2 + f * (LEAF - .06) * .69), 0, -hz + .07); panes[k].position.copy(m.position); }); },
    /** s: { big, unit, line1, line2, y, X0, X1, X, f } */
    show(s) {
      const key = JSON.stringify(s); if (key === last) return; last = key; const W = 512, H = 304, font = '"Helvetica Neue",Helvetica,Arial,sans-serif';
      x.fillStyle = '#0b1416'; x.fillRect(0, 0, W, H); x.fillStyle = '#f4efe6'; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.font = '600 104px ' + font; x.fillText(s.big, 28, 124); const w = x.measureText(s.big).width; x.font = '500 34px ' + font; x.fillStyle = '#9db4b4'; x.fillText(s.unit, 38 + w, 124);
      x.font = '500 29px ' + font; x.fillStyle = '#ffc98a'; x.fillText(s.line1, 28, 178, 380); x.fillStyle = '#c9d4d2'; x.font = '400 25px ' + font; x.fillText(s.line2, 28, 216, 380);
      x.fillStyle = '#26383a'; x.fillRect(28, 252, 380, 8); x.fillStyle = '#ffb45e'; x.fillRect(28, 252, 380 * s.f, 8);
      // section of the building, with the cabin's height
      const Y = v => 268 - (v + 48) / 548 * 236; x.fillStyle = '#26383a'; x.fillRect(452, Y(500), 6, Y(-48) - Y(500)); for (let k = 0; k < 6; k++) x.fillRect(440, Y(k * 100) - 1.5, 30, 3); x.fillStyle = '#ffb45e'; x.beginPath(); x.arc(455, Y(s.y), 9, 0, 7); x.fill(); t.needsUpdate = true;
    },
  };
}
/** A cabin more than NEAR metres away: floor, roof with its light, back wall, corner posts, closed doors. */
function farCabin() {
  const K = new Geo(), G = new Geo(), p = .09;
  K.box(-hx, hx, -.16, 0, -hz, hz, F.steelDark); K.box(-hx, hx, h - .2, h + .1, -hz, hz, F.steelDark, 'y'); K.quad([-hx, h - .2, -hz], [hx, h - .2, -hz], [hx, h - .2, hz], [-hx, h - .2, hz], lit(F.soft, 2.4)); K.box(-.86, .86, 0, h - .2, hz - .05, hz, lit(F.bronze, .5), 'xXyY');
  for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(Math.min(x * hx, x * (hx - p)), Math.max(x * hx, x * (hx - p)), 0, h - .2, Math.min(z * hz, z * (hz - p)), Math.max(z * hz, z * (hz - p)), F.bronze, 'yY' + (x > 0 ? 'x' : 'X') + (z > 0 ? 'z' : 'Z'));
  K.box(-.03, .03, 0, h - .2, -hz, -hz + .02, F.steelDark, 'xXyYZ');
  G.quad([hx, 0, -hz], [-hx, 0, -hz], [-hx, h - .2, -hz], [hx, h - .2, -hz]); for (const e of [-1, 1]) G.quad([e * hx, 0, e * hz], [e * hx, 0, -e * hz], [e * hx, h - .2, -e * hz], [e * hx, h - .2, e * hz]);
  return { frame: K.build(), glass: G.build() };
}
/** Door leaf from a distance: stile and rails as flat strips seen from both sides. */
function farLeaf() {
  const K = new Geo(), G = new Geo(), w = LEAF / 2, H = 2.32; for (const [x0, x1, y0, y1] of [[-w, w, 0, .08], [-w, w, H - .07, H], [-w, -w + .05, .08, H - .07], [w - .05, w, .08, H - .07]]) K.box(x0, x1, y0, y1, -.015, .015, F.steelDark, 'xXyY');
  G.quad([w, .07, 0], [-w, .07, 0], [-w, H - .06, 0], [w, H - .06, 0]); return { frame: K.build(), glass: G.build() };
}
const NEAR = 70, NEAR_LEAF = 34;

/** Ambient cabins and doors, instanced, in a detailed set near the camera and a plain one beyond. */
export function createFleet(scene, camera, max, leavesMax) {
  const { kit } = materials(), glass = M.glassClear, sets = [];
  const set = (P, n) => { const a = pool(P.frame, kit, n), b = pool(P.glass, glass, n, { order: 5 }); b.instanceMatrix = a.instanceMatrix; scene.add(a, b); const s = { a, b, n: 0, max: n }; sets.push(s); return s; };
  const near = set(cabinParts(0), 48), far = set(farCabin(), max), leafN = set(leafParts(), 160), leafF = set(farLeaf(), leavesMax), c = camera.position;
  const add = (s, x, y, z, yaw) => { if (s.n < s.max) put(s.a.instanceMatrix.array, s.n++, x, y, z, yaw); }, d2 = (x, y, z) => (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2;
  return {
    begin() { for (const s of sets) s.n = 0; },
    /** Draws a cabin; returns true if it is close enough to need door leaves of its own. */
    car(x, y, z, yaw) { const q = d2(x, y, z) < NEAR * NEAR && near.n < near.max; add(q ? near : far, x, y, z, yaw); return q; },
    leaf(x, y, z, yaw, open = 0) { const s = d2(x, y, z) < NEAR_LEAF * NEAR_LEAF ? leafN : leafF; for (const e of [-1, 1]) { const o = e * (LEAF / 2 + open * .48); add(s, x + Math.cos(yaw) * o, y, z - Math.sin(yaw) * o, yaw); } },
    end() { for (const s of sets) { s.a.count = s.b.count = s.n; s.a.visible = s.b.visible = s.n > 0; s.a.instanceMatrix.needsUpdate = true; } },
  };
}
