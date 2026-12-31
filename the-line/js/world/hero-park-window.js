// Park district, the great window. Everywhere else the outer wall is a grid of 5 x 4 m panes with wind bracing
// behind it. Before the shore that grid is taken out and the glass hangs from slender fins 17.5 m apart, tied
// by three rods; the lowest 12 m carry only the fins' narrow feet, so that nothing stands between a bather and
// the desert. The wind load goes up to the arch and along its edge to the cores.
import { K } from './hero-park-geo.js';
import { Y, AXIS, vaultHeight, Z_GLASS } from './hero-park-shape.js';

export const PITCH = 17.5, WEST = 4690, EAST = 5110, SILL = 293.3, HEAD = 384;      // the opening, X and y
export function glassFins(S, core) {
  const W = S.W, lod = S.lod; if (lod > 1) return;
  for (let j = 0; j < 8; j++) { const x = -70 + PITCH * (j + .5), a = core + x, top = Y + Math.min(84, vaultHeight(x, Z_GLASS - AXIS));
    if (a < -65 || a > 345) continue;
    // a spindle: a hand's breadth at the foot, widest two thirds up
    const w = y => .045 + .10 * Math.sin(Math.PI * Math.min(1, Math.max(0, y - SILL - 6) / (top - SILL) * .75)), n = Math.max(2, Math.ceil((top - SILL) / 9)), z0 = 97.55, z1 = y => z0 + .25 + w(y) * 5;
    for (let i = 0; i < n; i++) { const p = SILL + (top + 1.5 - SILL) * i / n, q = SILL + (top + 1.5 - SILL) * (i + 1) / n, u = w(p), v = w(q);
      W.quad(K.RIB, [[a + u, p, z0], [a - u, p, z0], [a - v, q, z0], [a + v, q, z0]], 40); for (const s of [-1, 1]) { const f = [[a + s * u, p, z0], [a + s * u, p, z1(p)], [a + s * v, q, z1(q)], [a + s * v, q, z0]]; W.quad(K.RIB, s < 0 ? f : f.reverse(), 40); } }
    W.box(K.DARK, a - .13, a + .13, SILL - .1, SILL + .30, 97.5, 97.9, 63, j); }
  for (const h of [28, 48, 66]) { // tie rods, only where the arch leaves them in view
    const half = [...Array(140)].map((_, i) => i / 2).filter(x => vaultHeight(x, Z_GLASS - AXIS) > h - 1)[0]; if (half === undefined) continue; for (const s of [-1, 1]) W.box(K.DARK, core + (s < 0 ? -70 : half), core + (s < 0 ? -half : 70), Y + h - .05, Y + h + .05, 97.75, 97.87, 63, 3); }
}

/**
 * Takes the ordinary glazing out of the opening. The panes, mullions and braces are drawn by the exterior module as
 * endless repeats; their shaders are told, from here, to leave this rectangle free. Returns true when all are done.
 */
export function openWindow(ctx) {
  if (!ctx.systems.exterior) return true; let panes = 0; const steel = new Set();
  const inside = (p, x) => `${p}.z>97.0&&${p}.z<99.6&&${x}>${WEST}.0&&${x}<${EAST}.0&&${p}.y>${SILL.toFixed(1)}&&${p}.y<${HEAD.toFixed(1)}`;
  ctx.scene.traverse(o => { const m = o.material; if (!m || m.userData.parkOpen) return;
    if (m.isShaderMaterial && m.uniforms.uFace?.value.z === -1 && !m.depthWrite && /varying vec3 vP,vC;/.test(m.fragmentShader)) { m.fragmentShader = m.fragmentShader.replace(/void main\(\)\{(?![\s\S]*void main\(\)\{)/, `void main(){ if(${inside('vP', 'vP.x+uOriginX')}) discard;`); m.userData.parkOpen = m.needsUpdate = true; panes++; } });
  for (const c of ctx.chunks.live.values()) for (const r of c.group.userData.runs || []) if (r.material.isMeshStandardMaterial) steel.add(r.material);
  for (const m of steel) { if (m.userData.parkOpen) continue; const make = m.onBeforeCompile, key = m.customProgramCacheKey; m.userData.parkOpen = true;
    m.onBeforeCompile = function (sh, r) { make.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n if(${inside('vWP', 'vWP.x+uOriginX')}) discard;`); };
    m.customProgramCacheKey = function () { return key.call(this) + '|park-open'; }; m.needsUpdate = true; }
  return panes > 0 && steel.size > 0;
}
