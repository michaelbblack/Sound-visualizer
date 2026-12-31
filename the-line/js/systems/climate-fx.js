// What the weather looks like: grains and motes round the camera, sand pouring over the
// roof edges, low streamers on desert and roof, cooling mist, and a dust pall on the sky.
// Seen from the desert, the dust standing in the shadow of the wall and the sheets that race
// along its foot. Mostly instanced quads moved in the vertex shader; under 19k triangles, 6 draws.
import * as THREE from 'three';
import { shaderMaterial } from '../core/shared.js';
import { rng } from '../core/rng.js';

const NOZZLE = 17.5;                       // mist nozzle spacing; divides the 140 m bay
const MIST_FROM = 9 * 140 - 70;            // harbour and gateway bays have no railings to mount them on

const head = /* glsl */`
  attribute vec4 seed; uniform float uTime, uAmt, uOriginX; uniform vec3 uCam, uOff, uVel, uSunDir;
  varying vec2 vQ; varying float vA; varying vec3 vP; varying float vLit;
  // a quad centred on c, stretched along the render-space axis a (half length len)
  void quad(vec3 c, vec3 a, float len, float wid){
    vec3 v = normalize(cameraPosition - c), s = cross(a, v); float l = length(s);
    s = l > 1e-3 ? s / l : vec3(0., 1., 0.);
    vec3 along = l > 1e-3 ? a : normalize(cross(v, s));
    vP = c + along * position.x * len + s * position.y * wid; vQ = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
  }
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float slotSun(vec3 p){ if (uSunDir.y < .03) return 0.; if (p.y > 497.) return 1.;
    return smoothstep(30., 22., abs(p.z + uSunDir.z / uSunDir.y * (500. - p.y))); }
`;
const frag = /* glsl */`
  #ifdef WISP
    varying float vS;
  #endif
  varying vec2 vQ; varying float vA; varying vec3 vP; varying float vLit; uniform vec3 uTint; uniform float uMote;
  void main(){
    float r = dot(vQ, vQ); if (r > 1.) discard;
    float a = vA * (1. - r) * (1. - r);
    #ifdef WISP
      a *= 1.6 * smoothstep(.34, .72, .6 * lnNoise(vec2(vQ.x * 1.3 - vS, vQ.y * 3.4 + vS * 3.)) + .4 * lnNoise(vec2(vQ.x * 3.1 - vS * 1.7, vQ.y * 8. - vS)));   // torn along its length
    #endif
    if (a < .002) discard;
    vec3 col = uTint * (uSkyAmb * .45 + uSunColor * (.012 + .055 * vLit) + lnArt(vP) * vec3(.3, .22, .15));
    gl_FragColor = vec4(lnHaze(col, vP, distance(cameraPosition, vP)), a);
  }`;

function layer(count, tint, body, extra = {}, defines = {}) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = rng(count, 911), seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = r();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  const uniforms = { uAmt: { value: 0 }, uCam: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() },
    uVel: { value: new THREE.Vector3(1, 0, 0) }, uTint: { value: new THREE.Color(...tint) }, uMote: { value: 0 }, ...extra };
  const m = shaderMaterial({ defines, uniforms, vertexShader: head + body, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 20; mesh.raycast = () => {};
  return { mesh, u: m.uniforms };
}

// grains in a 48 m box round the camera; in calm air a few of them are motes in the sunshine
const GRAINS = /* glsl */`
  uniform float uMote;
  void main(){
    float L = 48., spd = length(uVel);
    vec3 jit = vec3(sin(uTime * 1.3 + seed.w * 40.), sin(uTime * 1.7 + seed.x * 50.), cos(uTime * 1.1 + seed.y * 60.)) * (.15 + spd * .02);
    vec3 rel = mod(seed.xyz * L + uOff * (.75 + .5 * seed.w) - uCam, L) - L * .5;
    vec3 c = cameraPosition + rel + jit; float d = length(rel);
    bool mote = uMote > 0. && seed.w < .3;
    vLit = slotSun(c);
    float fade = smoothstep(.8, 3., d) * (1. - smoothstep(14., 24., d)) * step(.05, c.y);
    if (mote) { vA = uMote * fade * (.05 + .75 * vLit); quad(c, vec3(1., 0., 0.), .014, .014); }
    else { float w = .008 + .01 * seed.z + .00006 * d * d;
      vA = uAmt * fade * (.25 + .4 * seed.y);
      quad(c, uVel / max(spd, .01), w + min(spd, 30.) * .007, w); }
  }`;

// sand going over the three lips the north-westerly crosses: up the outer face and over
// (z = -100), off the windward roof into the canyon (z = -26), and off the lee edge (z = 100)
const VEIL = /* glsl */`
  uniform float uSide;
  void main(){
    float L = 620.;
    float pick = fract(seed.w * 7.31), lip = pick < .62 ? -26. : (pick < .8 ? -97. : 100.);
    float age = fract(seed.y + uTime * (.09 + .05 * seed.z));
    float x = cameraPosition.x + mod(seed.x * L + uOff.x * .25 - uCam.x, L) - L * .5;
    float patchy = smoothstep(.42, .75, vnoise(vec2((x + uOriginX) * .035 - uTime * .5, lip)));   // comes in tongues
    float fall = lip == -26. ? 95. : 55.;
    vec3 v = vec3(uVel.x * .35, 2. - 2. * fall * age, 9. * uSide);
    vec3 c = vec3(x + uVel.x * age * 2., 501.5 + 3.5 * seed.z + 2. * age - fall * age * age * (.6 + .6 * seed.z), lip + uSide * (-7. + 26. * age * (.6 + .8 * seed.w)));
    float d = distance(c, cameraPosition); float size = 2. + 11. * age;
    vLit = c.y > 470. ? 1. : .35;
    vA = uAmt * (.2 + .8 * patchy) * .65 * smoothstep(0., .06, age) * (1. - age) * smoothstep(size * .6, size * 3., d) * (1. - smoothstep(210., 310., abs(c.x - cameraPosition.x)));
    quad(c, normalize(v), size * (2. + 2.5 * seed.x), size * (.22 + .5 * seed.z * seed.z));
  }`;

// low ribbons of saltating sand, on the desert (|z| > 104) or along the roof deck
const STREAM = /* glsl */`
  uniform float uRoof;
  void main(){
    float L = 220., spd = length(uVel);
    vec3 rel = mod(vec3(seed.x, 0., seed.z) * L + uOff - uCam, L) - L * .5;
    vec3 a = vec3(uVel.x, 0., uVel.z) / max(length(uVel.xz), .01);
    vec3 c = vec3(cameraPosition.x + rel.x, 0., cameraPosition.z + rel.z);
    float h = seed.y * seed.y * (uRoof > .5 ? 1.4 : 2.6);
    c.y = (uRoof > .5 ? 500.12 : .2) + h + .15 * sin(uTime * 3. + seed.w * 30.);
    float ok = uRoof > .5 ? step(27., abs(c.z)) * step(abs(c.z), 97.) : step(104., abs(c.z));
    float d = distance(c, cameraPosition), len = 1.5 + 5. * seed.w;
    float wave = smoothstep(.35, .7, vnoise((vec2(c.x + uOriginX, c.z) - uOff.xz) * .05));
    vLit = 1.;
    vA = ok * uAmt * (.15 + wave) * .65 * (1. - .6 * seed.y) * smoothstep(1.5, 8., d) * (1. - smoothstep(75., 108., length(rel.xz)));
    quad(c, a, len, .12 + .35 * seed.y);
  }`;

// cooling nozzles under the lips of the first three decks: thin torn veils that sink out over the open canyon,
// where they meet no wall or floor, and are gone within a few metres. The forest needs none: its mist is in the haze.
const MIST = /* glsl */`
  uniform float uStep, uFrom; varying float vS;
  void main(){
    float L = uStep * 16., n = floor(seed.x * 16.), side = seed.z < .5 ? -1. : 1., row = floor(fract(seed.w * 5.17) * 3.);
    float x = cameraPosition.x + mod(n * uStep + 3. + row * 2.1 - uCam.x, L) - L * .5;
    float age = fract(seed.y + uTime * (.09 + .03 * fract(seed.x * 9.)));
    vec3 c = vec3(x + uVel.x * age * 2. + (fract(seed.z * 13.) - .5) * age * 2.5, row * 100. + 83. - 6.5 * age, side * (24.6 - 3.2 * age));
    float d = distance(c, cameraPosition);
    vLit = slotSun(c); vS = seed.w * 40. + uTime * .12;
    vA = uAmt * .10 * smoothstep(0., .2, age) * (1. - age) * (1. - age) * step(uFrom, x + uOriginX) * smoothstep(4., 14., d) * (1. - smoothstep(70., 130., d));
    quad(c, normalize(vec3(uVel.x * .5 + (fract(seed.z * 13.) - .5), -2.2, -side * .9)), 1.1 + 2.2 * age, .35 + 1.1 * age);
  }`;

// Air in front of the outer wall, drawn on a plane just off the glass. On the side away from
// the sun a column of dust 200 m deep stands in the shadow of the building: it scatters no
// sunlight, so the wall shows dark against the lit dust behind it, as a hill does. Low down,
// sheets of sand run along the foot of it with the wind.
const FACE_V = /* glsl */`
  uniform float uOriginX; varying vec3 vP;
  void main(){ vP = vec3(clamp(cameraPosition.x + position.x, -70. - uOriginX, 170030. - uOriginX), position.y, position.z * sign(cameraPosition.z));
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
    #ifdef PULL
      gl_Position.z *= 1.008;           // reversed depth: just in front of the mirror, which is itself drawn a little forward
    #endif
  }`;
const FACE_F = /* glsl */`
  varying vec3 vP; uniform vec2 uRun; uniform float uShade;
  void main(){
    float d = distance(cameraPosition, vP), X = vP.x + uOriginX, y = vP.y;
    float clearing = exp(-d * uDust * uDust / 900.);
    vec2 q = vec2(X - uRun.x, y);
    float big = lnNoise(q * vec2(.006, .012) + 3.), mid = lnNoise(q * vec2(.017, .05)), fine = lnNoise(q * vec2(.06, .22));
    // tops of the sheets: torn, up to about 90 m
    float top = 18. + 85. * big * big + 26. * mid;
    float sheet = smoothstep(top, top * .25, y + 16. * fine) * (.55 + .45 * mid);
    vec3 dark = uDustCol * .10 + uSkyAmb * .05, lit = uDustCol * (.62 + .5 * mid) * mix(1., .62, uShade);
    float a = uShade * .92 * smoothstep(0., .5, uDust) * clearing * (.9 + .1 * big);
    vec3 c = mix(dark, lit, sheet); a = mix(a, .86, sheet * smoothstep(.1, .6, uDust));
    if (a < .004) discard;
    gl_FragColor = vec4(lnHaze(c, vP, d * .2), a);
  }`;
function facePlane(reversed) {
  const xs = [0]; for (let d = 80, x = 0; x < 9000; d *= 1.25) { x += d; xs.push(x); xs.unshift(-x); }
  const p = [], ix = []; for (const x of xs) p.push(x, .2, 100.7, x, 501, 100.7);
  for (let i = 0; i < xs.length - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  const m = shaderMaterial({ defines: reversed ? { PULL: 1 } : {}, uniforms: { uRun: { value: new THREE.Vector2() }, uShade: { value: 0 } }, vertexShader: FACE_V, fragmentShader: FACE_F, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 19; mesh.raycast = () => {};
  return { mesh, u: m.uniforms };
}

export function createFx(ctx) {
  const k = .4 + .6 * ctx.q.density, n = c => Math.round(c * k);
  const grains = layer(n(4200), [1.05, .74, .44], GRAINS);
  const veil = layer(n(2400), [1.25, .82, .45], VEIL, { uSide: { value: 1 } });
  const stream = layer(n(1300), [.95, .66, .38], STREAM, { uRoof: { value: 0 } });
  const mist = layer(n(600), [1.0, 1.05, 1.1], MIST, { uStep: { value: NOZZLE }, uFrom: { value: MIST_FROM } }, { WISP: 1 });

  // dust pall over the sky dome: thick at the horizon, thinner overhead
  const pall = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), shaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: /* glsl */`varying vec3 vD;
      void main(){ vec3 d = normalize(vD); vec3 c = (uSkyAmb * .55 + uSunColor * .05) * vec3(1.05, .74, .46);
        float band = lnNoise(vec2(atan(d.z, d.x) * 9. - uTime * .03, d.y * 14.));
        float a = uDust * mix(.95, .3, smoothstep(0., .7 + .2 * band, d.y)) + .5 * uDust * pow(max(dot(d, uSunDir), 0.), 30.);
        gl_FragColor = vec4(c * (1. + .1 * band), clamp(a, 0., .96)); }` }));
  pall.frustumCulled = false; pall.renderOrder = -999; pall.raycast = () => {};
  const face = facePlane(ctx.renderer.capabilities.reversedDepthBuffer === true);
  const all = [grains.mesh, veil.mesh, stream.mesh, mist.mesh, pall, face.mesh]; ctx.scene.add(...all);

  const off = new THREE.Vector3(), flat = new THREE.Vector3(), vel = new THREE.Vector3();
  const wrap = (v, L) => ((v % L) + L) % L;
  const show = (l, amt) => { l.u.uAmt.value = amt; l.mesh.visible = amt > .005; };
  function update(dt, climate, dir, here) {
    const p = ctx.player, camY = p.y + p.eye, under = p.y < -20;
    pall.visible = !under && climate.dust > .01;
    vel.set(here.x, here.y, here.z);
    // grains drift with the local wind; offsets are kept modulo the box sizes
    off.addScaledVector(vel, dt); off.y -= .05 * dt;
    off.x = wrap(off.x, 48 * 1000); off.y = wrap(off.y, 48 * 1000); off.z = wrap(off.z, 48 * 1000);
    grains.u.uCam.value.set(wrap(p.X, 48), wrap(camY, 48), wrap(p.z, 48)); grains.u.uOff.value.copy(off); grains.u.uVel.value.copy(vel);
    const blowing = THREE.MathUtils.smoothstep(here.speed, 5, 20) * (.25 + .75 * climate.dust);
    show(grains, under ? 0 : blowing);
    const sunUp = ctx.env.elevation > .05 ? 1 : 0;
    const calm = (1 - THREE.MathUtils.smoothstep(here.speed, 2, 8)) * sunUp * (climate.dust < .2 ? 1 : 0) * (ctx.U.uInside.value);
    grains.u.uMote.value = under ? 0 : calm * .55; grains.mesh.visible ||= grains.u.uMote.value > .01;

    // the free wind: veil over the roof, streamers on roof or desert
    const free = climate.gust; flat.x = wrap(flat.x + dir.x * free * .8 * dt, 220 * 620 * 10); flat.z = wrap(flat.z + dir.z * free * .8 * dt, 220 * 620 * 10);
    const sand = THREE.MathUtils.smoothstep(climate.wind, 8, 24) * (.4 + .6 * THREE.MathUtils.smoothstep(free, climate.wind * .7, climate.wind * 1.3));
    veil.u.uCam.value.set(wrap(p.X, 620), 0, 0); veil.u.uOff.value.copy(flat); veil.u.uVel.value.set(dir.x * free, 0, dir.z * free); veil.u.uSide.value = dir.z >= 0 ? 1 : -1;
    show(veil, under || camY < 250 && ctx.U.uInside.value < .5 ? 0 : sand);
    const onRoof = camY > 470 && Math.abs(p.z) < 104 && ctx.U.uInside.value > -1;
    stream.u.uRoof.value = onRoof ? 1 : 0; stream.u.uTint.value.setRGB(...(onRoof ? [.95, .66, .38] : [1.7, 1.3, .9]));
    stream.u.uCam.value.set(wrap(p.X, 220), 0, wrap(p.z, 220)); stream.u.uOff.value.copy(flat); stream.u.uVel.value.set(dir.x * free, 0, dir.z * free);
    show(stream, under || (!onRoof && camY > 180) ? 0 : THREE.MathUtils.smoothstep(free, 7, 22));

    face.mesh.visible = !under && Math.abs(p.z) > 101 && climate.dust > .02;
    face.u.uRun.value.set(wrap(face.u.uRun.value.x + dir.x * free * .7 * dt, 1e5), 0);
    const sun = ctx.env.sun ?? ctx.U.uSunDir.value;                         // which side is in shadow
    face.u.uShade.value = THREE.MathUtils.smoothstep(-sun.z * Math.sign(p.z), -.12, .12);

    mist.u.uCam.value.set(wrap(p.X, NOZZLE * 16), 0, 0); mist.u.uVel.value.set(here.x * .25, 0, here.z * .25);
    const hot = ctx.env.hour > 8 && ctx.env.hour < 22 ? 1 : .35;
    show(mist, under || camY > 320 || Math.abs(p.z) > 110 ? 0 : hot);
  }
  return { update, meshes: all };
}
