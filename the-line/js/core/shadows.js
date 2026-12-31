// One sun, up to three nested shadow maps that follow the camera. The maps are depth
// textures with hardware comparison; shared.js samples them (lnSunShadow), softens
// them and blends each cascade into the next, so nothing pops.
import * as THREE from 'three';
import { U, clear, applyLight } from './shared.js';

const NEAR = 1, FAR = 3600, UP = 1800;

export function createShadows(scene, q) {
  const radii = q.shadowRadii, N = q.shadowMap, rev = clear.reversed;
  U.uShN.value = radii.length; U.uShSign.value = rev ? 1 : -1;
  const lights = radii.map((R, i) => {
    const l = new THREE.DirectionalLight(0xffffff, i ? 0 : 1), s = l.shadow, c = s.camera;
    l.castShadow = true; s.mapSize.set(N, N); s.autoUpdate = false; s.needsUpdate = true;
    c.left = c.bottom = -R; c.right = c.top = R; c.near = NEAR; c.far = FAR;
    c._reversedDepth = rev; c.updateProjectionMatrix();          // three would only set this after the first draw
    const depth = new THREE.DepthTexture(N, N, THREE.UnsignedIntType);
    depth.compareFunction = rev ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    s.map = new THREE.WebGLRenderTarget(N, N, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth });
    U['tSh' + i].value = depth; U['uShM' + i].value = s.matrix;
    U.uShTexel.value.setComponent(i, 2 * R / N); U.uShInv.value.setComponent(i, .5 / R);
    scene.add(l, l.target); return l;
  });
  // unused cascades still need a comparison texture bound
  for (let i = radii.length; i < 3; i++) { U['tSh' + i].value = U.tSh0.value; U['uShM' + i].value = U.uShM0.value; }

  const m = new THREE.Matrix4(), mi = new THREE.Matrix4(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3(), last = new THREE.Vector3();
  const centre = radii.map(() => new THREE.Vector3(1e9, 0, 0));
  let frame = 0;
  function update(camPos, viewDir, force = false) {
    applyLight();
    const d = U.uSunDir.value, moved = last.distanceToSquared(d) > 1e-7; last.copy(d);
    m.lookAt(d, o, up); mi.copy(m).invert();
    lights.forEach((l, i) => {
      l.color.copy(U.uSunColor.value);
      const R = radii[i], texel = 2 * R / N, every = [2, 4, 16][i], phase = [0, 1, 3][i];
      v.copy(camPos).addScaledVector(viewDir, R * .55);
      // never two maps in one frame: the near one every second frame, wide ones seldom, or at once if the camera has run
      // well into their margin. A map keeps its own matrix, so a late one is still exactly right for things that stand still.
      const far = v.distanceTo(centre[i]) > R * .3;
      if (!force && !moved && !far && frame % every !== phase) return;
      centre[i].copy(v); v.applyMatrix4(mi);
      v.x = Math.round(v.x / texel) * texel; v.y = Math.round(v.y / texel) * texel; v.applyMatrix4(m);
      l.target.position.copy(v); l.position.copy(v).addScaledVector(d, UP); l.target.updateMatrixWorld(); l.updateMatrixWorld();
      l.shadow.needsUpdate = true;
    });
    frame++;
  }
  return { update, lights, invalidate: () => { frame = 0; for (const c of centre) c.x = 1e9; } };
}
