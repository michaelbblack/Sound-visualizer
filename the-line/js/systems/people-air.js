// Small life in the canyon void: flocks of birds wheeling between the two walls
// and delivery drones on fixed lanes above the bridge decks.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { X_WEST, X_EAST, DECK_PITCH } from '../config.js';
import { rng } from '../core/rng.js';

const BIRDS = 40, DRONES = 18;

function birdGeometry() {
  const p = [
    0, 0, .2, -.05, 0, -.14, .05, 0, -.14,
    .03, .01, .07, .46, 0, -.08, .03, .01, -.07,
    -.03, .01, .07, -.03, .01, -.07, -.46, 0, -.08,
  ];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
function droneGeometry() {
  const parts = [new THREE.BoxGeometry(.46, .2, .62), new THREE.BoxGeometry(.34, .24, .34).translate(0, -.22, 0), new THREE.BoxGeometry(1.25, .045, .06).rotateY(.7), new THREE.BoxGeometry(1.25, .045, .06).rotateY(-.7)];
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) parts.push(new THREE.CylinderGeometry(.22, .22, .012, 10).translate(x * .48, .06, z * .4));
  const pos = [], nor = [];
  for (const g of parts) { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

export function createAir(ctx) {
  const r = rng(91, 7);
  const birdMat = patch(new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: .9, side: THREE.DoubleSide }), 'ppl-bird', {
    vertex: 'transformed.y += abs(position.x) * .75 * sin(uTime*8. + float(gl_InstanceID)*1.7) * step(-.3, sin(uTime*.6 + float(gl_InstanceID)));',
    vPars: 'uniform float uTime;',
  });
  const birds = new THREE.InstancedMesh(birdGeometry(), birdMat, BIRDS);
  const drones = new THREE.InstancedMesh(droneGeometry(), new THREE.MeshStandardMaterial({ color: 0x8d9093, roughness: .4, metalness: .6 }), DRONES);
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 6, 4).translate(0, -.36, .14), patch(new THREE.MeshStandardMaterial({ color: 0x222222 }), 'ppl-dronelamp', { emissive: 'totalEmissiveRadiance = vec3(.5,1.6,2.2);' }), DRONES);
  for (const m of [birds, drones, lamps]) { m.frustumCulled = false; m.castShadow = false; m.raycast = () => {}; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ctx.scene.add(m); }

  const flocks = Array.from({ length: 5 }, (_, i) => ({ dx: (i - 2) * 130 + r.range(-40, 40), y: r.range(40, 460), a: r.range(0, 6), w: r.range(.09, .16) * (r.chance(.5) ? 1 : -1), rx: r.range(25, 55), rz: r.range(5, 11) }));
  const bird = Array.from({ length: BIRDS }, (_, i) => ({ f: flocks[i % 5], da: r.range(-.35, .35), dy: r.range(-4, 4), dr: r.range(.85, 1.15), s: r.range(.75, 1.15) }));
  const drone = Array.from({ length: DRONES }, (_, i) => ({ u: r.range(0, 800), level: i % 5, z: (i & 1 ? 1 : -1) * r.range(5, 9), v: r.range(9, 14), dy: r.range(30, 46) }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();

  return {
    update(dt) {
      const p = ctx.player, t = ctx.U.uTime.value, night = ctx.env.night, inside = p.y > -20;
      birds.visible = inside && night < .5; drones.visible = lamps.visible = inside;
      if (!inside) return;
      const lo = X_WEST + 300, cx = Math.min(X_EAST - 300, Math.max(lo, p.X));
      if (birds.visible) {
        bird.forEach((b, i) => {
          const f = b.f, a = f.a + t * f.w + b.da;
          // flocks are fixed to the world and hop ahead once left far behind
          let X = Math.round((cx - f.dx) / 650) * 650 + f.dx;
          X += Math.cos(a) * f.rx * b.dr;
          const z = Math.sin(a) * f.rz * b.dr, vx = -Math.sin(a) * f.rx * f.w, vz = Math.cos(a) * f.rz * f.w;
          e.set(0, Math.atan2(vx, vz), -Math.sign(f.w) * .3);
          m.compose(P.set(ctx.rx(X), f.y + b.dy + Math.sin(a * 2 + i) * 3, z), q.setFromEuler(e), S.setScalar(b.s));
          birds.setMatrixAt(i, m);
        });
        birds.instanceMatrix.needsUpdate = true;
      }
      drone.forEach((d, i) => {
        d.u += d.v * dt * Math.sign(d.z);
        const X = cx + ((((d.u - cx) % 800) + 800) % 800) - 400;
        const y = d.level * DECK_PITCH + d.dy + Math.sin(t * 1.3 + i) * .15;
        e.set(.09, Math.sign(d.z) * Math.PI / 2, 0);
        m.compose(P.set(ctx.rx(X), y, d.z), q.setFromEuler(e), S.setScalar(1));
        drones.setMatrixAt(i, m); lamps.setMatrixAt(i, m);
      });
      drones.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    },
  };
}
