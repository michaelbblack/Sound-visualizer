import * as THREE from 'three';
import { U } from './core/shared.js';
import { createSky } from './core/sky.js';
import { createPipeline } from './core/pipeline.js';
import { createShadows } from './core/shadows.js';
import { createChunks } from './core/chunks.js';
import { createPlayer } from './core/player.js';
import { createUI } from './ui/ui.js';
import { ORIGIN_STEP, BAY, BAYS, X_WEST, X_EAST, HALF } from './config.js';
import { VARIANTS } from './layout.js';
import { idle } from './core/assets.js';
import { createPace } from './core/pace.js';
import { MODULES } from './modules.js';
import { PLACES, joinViews } from './places.js';

const Q = new URLSearchParams(location.search), SHOT = Q.has('shot');
const TIERS = {
  low: { name: 'low', dpr: .8, msaa: 0, ao: false, maxPixels: 1.2e6, shadowMap: 1024, shadowRadii: [50, 260], lod: [1, 2, 7, 26], density: .4 },
  medium: { name: 'medium', dpr: 1.25, maxPixels: 2.1e6, msaa: 2, ao: true, shadowMap: 2048, shadowRadii: [45, 240], lod: [1, 3, 11, 44], density: .7 },
  high: { name: 'high', dpr: 1.5, maxPixels: 4.5e6, msaa: 4, ao: true, shadowMap: 2048, shadowRadii: [40, 200, 1000], lod: [1, 4, 14, 58], density: 1 },
};
const phone = matchMedia('(pointer:coarse)').matches;
let saved = null; try { saved = localStorage.getItem('line-quality'); } catch {}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true });
// Metal leaves pow undefined for any base below zero, even one rounded to -1e-9, and smoothstep undefined when its edges
// run high to low. One bad pixel spreads through bloom, so every shader gets a safe version of both.
{ const g = renderer.getContext(), put = g.shaderSource.bind(g), V = ['float', 'vec2', 'vec3', 'vec4'], fn = (e, x) => `highp ${x} safeStep(highp ${e} a,highp ${e} b,highp ${x} x){ highp ${x} t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }`;
  const SAFE = '#define pow(a,b) pow(abs(a),b)\n' + [...V.map(v => fn('float', v)), ...V.slice(1).map(v => fn(v, v))].join('\n') + '\n#define smoothstep(a,b,x) safeStep(a,b,x)\n';
  g.shaderSource = (s, t) => put(s, t.replace(/^\s*#version[^\n]*\n(?:[^\S\n]*(?:#extension[^\n]*)?\n)*/, v => v + SAFE)); }
const gl = renderer.getContext(), gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpu = String(gl.getParameter(gpuInfo ? gpuInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
// Plain Apple chips (the fanless MacBook Air is the design target) start on medium; Safari only says "Apple GPU".
const modest = /apple/i.test(gpu) && !/\b(pro|max|ultra)\b/i.test(gpu);
const q = { ...TIERS[Q.get('q') || saved] || TIERS[phone ? 'low' : modest ? 'medium' : 'high'] };
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // the pipeline writes display values itself
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
const reversed = renderer.capabilities.reversedDepthBuffer === true;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xffffff, 1e-5);
const camera = new THREE.PerspectiveCamera(68, 1, reversed ? .12 : .35, 160000); camera.rotation.order = 'YXZ';

const subs = {};
const ctx = {
  THREE, scene, camera, renderer, U, q, gpu, canvas, problems: [], shot: SHOT, params: Q, originX: 0,
  /** absolute X -> render-space x */ rx: X => X - ctx.originX,
  on: (e, f) => { (subs[e] ??= []).push(f); }, emit: (e, ...a) => { for (const f of subs[e] || []) f(...a); },
  systems: {},
};
ctx.sky = createSky(renderer, scene); ctx.env = ctx.sky.state;
ctx.pipeline = createPipeline(renderer, scene, camera, q); ctx.shadows = createShadows(scene, q);
ctx.player = createPlayer(ctx); ctx.chunks = createChunks(ctx); ctx.ui = createUI(ctx);
/** Things to press E at: a system may expose interactables(player) -> [{ X, y, z, r, label, act() }] */
ctx.setHour = h => { ctx.sky.set(h); ctx.shadows.invalidate(); ctx.emit('hour', ctx.env.hour); };

const only = Q.get('only')?.split(','), skip = Q.get('skip')?.split(',') || [];
const updaters = [], problems = ctx.problems;
ctx.problem = (who, e) => { const t = who + ': ' + e.message; if (problems.length < 20 && !problems.includes(t)) { problems.push(t); console.error(who, e); } };
const mark = n => performance.mark('line ' + n);          // read back with performance.getEntriesByType('mark')
async function boot() {
  mark('boot');
  const names = Object.keys(MODULES).filter(n => (!only || only.includes(n)) && !skip.includes(n));
  let done = 0; ctx.ui.progress(.05, 'Loading');
  const mods = await Promise.all(names.map(async n => { try { const m = await MODULES[n](); ctx.ui.progress(.05 + .45 * ++done / names.length, 'Loading'); return [n, m]; } catch (e) { problems.push(n + ': ' + e.message); console.error(n, e); } }));
  mark('modules fetched');
  for (const nm of mods) if (nm) { const [n, m] = nm; try { const had = new Set(scene.children), s = await m.create(ctx) || {}; for (const o of scene.children) if (!had.has(o)) o.userData.mod ??= n; ctx.systems[n] = s; joinViews(m.views); if (s.buildVariant || s.buildBay) { s.name ??= n; ctx.chunks.builders.push(s); } if (s.update) updaters.push([n, s]); } catch (e) { problems.push(n + ': ' + e.message); console.error(n, e); } }
  mark('modules made'); await idle(); mark('textures in');
  ctx.setHour(parseFloat(Q.get('t') ?? '15.6'));
  const at = Q.get('at') && PLACES.find(a => a.id === Q.get('at'));
  const cam = Q.get('cam')?.split(',').map(Number);          // X,y,z,yawDeg,pitchDeg ; y = eye height, free camera
  const p = ctx.player;
  if (cam) { p.mode = 'drone'; p.X = cam[0]; p.y = cam[1] - p.eye; p.z = cam[2]; p.yaw = (cam[3] || 0) * Math.PI / 180; p.pitch = (cam[4] || 0) * Math.PI / 180; camera.fov = cam[5] || 68; }
  else if (at) { Object.assign(p, { X: at.X, y: at.y, z: at.z, yaw: at.yaw * Math.PI / 180, pitch: at.pitch * Math.PI / 180, mode: at.mode || 'walk' }); if (SHOT) camera.fov = at.fov || 68; if (!Q.has('t')) ctx.setHour(at.hour); }
  else ctx.emit('start');
  resize(); rebase(true);
  let compiled = null; const near = Math.min(BAYS, ctx.q.lod[1] * 2 + 1);
  for (let n = 0; n < 4000; n++) {
    const ok = ctx.chunks.update(p.X, SHOT ? 1e9 : 30); ctx.ui.progress(.5 + .45 * Math.min(1, ctx.chunks.live.size / (ctx.q.lod[3] + 8)), 'Building the canyon');
    // shaders compile on the graphics driver's own threads while the farther bays are still being made; nothing is drawn until they are in
    if (!SHOT && !compiled && (ok || ctx.chunks.live.size >= near)) { const t0 = performance.now(); compiled = compile().then(() => { ctx.canDraw = performance.now() - t0 < 12000 && !/swiftshader|llvmpipe|software/i.test(gpu); mark('first shaders'); }); }   // a slow machine loads first and draws once
    if (ok) break; await new Promise(r => setTimeout(r));
  }
  mark('bays built'); await idle(); await compiled; await warm(); mark('ready'); ctx.ready = true; ctx.ui.ready(); ctx.emit('ready');
  if (SHOT) {
    const n = +(Q.get('frames') || 3), dt = +(Q.get('dt') || 1 / 30);
    for (let i = 0; i < n; i++) frame(dt, i === 0);
    const inf = renderer.info; window.__shot = { calls: inf.render.calls, tris: inf.render.triangles, geoms: inf.memory.geometries, textures: inf.memory.textures, problems, reversed };
  } else { requestAnimationFrame(loop); ctx.speedTest = () => { ctx.testing = true; return import('./bench.js').then(m => m.run(ctx)); }; if (Q.has('bench') || location.hash === '#speed-test') ctx.speedTest(); }
}
/** Compile shaders behind the title, not on first sight of each thing. Then one real frame for shadows and the picture passes. */
async function warm() {
  if (SHOT) return; ctx.ui.progress(.99, 'Preparing the light');
  await compile(); frame(1 / 60, true);
}
async function compile() {
  renderer.debug.checkShaderErrors = SHOT || Q.has('debug'); renderer.debug.onShaderError = (g, p, v, f) => ctx.problem('shader', new Error(((g.getShaderInfoLog(v) || '') + (g.getShaderInfoLog(f) || '') || g.getProgramInfoLog(p)).slice(0, 400))); renderer.setRenderTarget(ctx.pipeline.main); let job;
  try { job = renderer.compileAsync(scene, camera); } catch (e) { ctx.problem('warm', e); } renderer.setRenderTarget(null);
  try { await Promise.race([job, new Promise(r => setTimeout(r, 20000))]); } catch (e) { ctx.problem('warm', e); }
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ctx.paused = true; ctx.problem('graphics', new Error('context lost')); alert('The graphics system was reset, usually because memory ran low. Reload the page to carry on.'); });
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, d = SHOT ? 1 : Math.min(devicePixelRatio, q.dpr, Math.sqrt(q.maxPixels / (w * h))) * (ctx.scale || 1);
  renderer.setPixelRatio(d); renderer.setSize(w, h, false); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); ctx.pipeline.resize(s.x, s.y); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); ctx.resize = resize;
function rebase(force) {
  const o = Math.round(ctx.player.X / ORIGIN_STEP) * ORIGIN_STEP;
  if (!force && Math.abs(ctx.player.X - ctx.originX) < ORIGIN_STEP * .75) return;
  ctx.originX = o; U.uOriginX.value = o; ctx.chunks.rebase(); ctx.shadows.invalidate(); ctx.emit('rebase', o);
}
const vdir = new THREE.Vector3(); let expo = 0;
function frame(dt, first) {
  U.uTime.value += dt; const p = ctx.player;
  p.update(dt); rebase(false);
  ctx.chunks.update(p.X, SHOT ? 1e9 : 5);
  for (const [n, s] of updaters) try { s.update(dt, ctx); } catch (e) { if (problems.length < 20) { problems.push(n + ' update: ' + e.message); console.error(n, e); } }
  const bob = p.mode === 'walk' ? Math.sin(p.bob * 4.2) * .018 * Math.min(1, p.speed) : 0;
  camera.position.set(p.X - ctx.originX, p.y + p.eye + bob, p.z); camera.rotation.set(p.pitch, -p.yaw - Math.PI / 2, 0); camera.updateMatrixWorld();
  const inX = Math.min(1, Math.max(0, (p.X - X_WEST + 60) / 60)) * Math.min(1, Math.max(0, (X_EAST + 60 - p.X) / 60)), y = p.y + p.eye;
  const inside = inX * THREE.MathUtils.smoothstep(HALF + 3 - Math.abs(p.z), 0, 6) * (1 - THREE.MathUtils.smoothstep(y, 490, 540)); U.uInside.value = inside; U.uCamY.value = y;
  // the eye adapts: brighter exposure deeper in the canyon and after dark
  const amb = U.uSkyAmb.value, sky = amb.r * .3 + amb.g * .6 + amb.b * .1, sun = U.uSunColor.value.g * Math.max(.12, U.uSunDir.value.y) * .25;
  const vis = 1 - inside * (.86 - .70 * Math.exp(-Math.max(500 - y, 0) / 170)), art = inside * Math.max(ctx.env.night, 1 - THREE.MathUtils.smoothstep(y, 90, 330));
  const lum = (sky + sun) * vis + .16 * art + .012, target = .62 / Math.pow(lum, .82);
  expo = first || !expo ? target : expo + (Math.min(target, 9) - expo) * (1 - Math.exp(-dt * 1.6)); ctx.pipeline.exposure = Math.min(expo, 9) * (ctx.exposureBias || 1);
  camera.getWorldDirection(vdir); ctx.shadows.update(camera.position, vdir, first); ctx.chunks.shadowPass(ctx.shadows.lights[0].shadow.needsUpdate);
  ctx.ui.update?.(dt); renderer.info.reset(); const back = ctx.chunks.putAway(); ctx.pipeline.render(dt); back();
}
ctx.frame = frame;                                       // lets the test tools step time by hand
const pace = createPace(ctx); let last = 0;
function loop(t) { requestAnimationFrame(loop); const dt = Math.min(.06, (t - last) / 1000 || .016); const ms = t - last; last = t; if (!ctx.paused) { if (ctx.ready && !ctx.testing) pace(ms); frame(dt, false); } }
/** The nearest thing the player can use right now, or null. */
ctx.nearest = () => { const p = ctx.player; let best = null, bd = 1e9; for (const s of Object.values(ctx.systems)) for (const a of s.interactables?.(p) || []) { const d = Math.hypot(a.X - p.X, (a.y - p.y) * 1.5, a.z - p.z); if (d < (a.r || 3) && d < bd) { bd = d; best = a; } } return best; };
window.LINE = ctx;
boot().catch(e => { problems.push('boot: ' + e.message); console.error(e); ctx.ui.progress(0, 'Could not start: ' + e.message); window.__shot = { problems }; });
