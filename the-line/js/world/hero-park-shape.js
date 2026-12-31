// Park district, the shape of the fan vaults: one formula, for the builder and, in GLSL, for the pool that mirrors them.
export const Y = 300, AXIS = 53;                      // floor level; z of the core's middle
export const REACH = 84, RISE = 78, SPRING = 9, HALF = 9.4;  // radius where the curve is level, its height, where it leaves the core, half the core
export const Z_CANYON = 26.6, Z_GLASS = 96.7, SLOT = 11.8;   // edges of the vault, half width kept free for the lifts
export const root = (dx, dz) => HALF * Math.hypot(dx, dz) / Math.max(Math.abs(dx), Math.abs(dz), 1e-6);
/** Height of the vault above the deck at an offset from the core's axis. */
export function vaultHeight(dx, dz) {
  const r = Math.hypot(dx, dz), r0 = root(dx, dz), u = Math.max(0, Math.min(1, (r - r0) / (REACH - r0)));
  return SPRING + (RISE - SPRING) * Math.pow(1 - Math.pow(1 - u, 1.8), .62);
}
/** The same surface for shaders: p is the offset from the core's axis. */
export const VAULT_GLSL = /* glsl */`
float pkVault(vec2 p){ float r=length(p), r0=${HALF.toFixed(2)}*r/max(max(abs(p.x),abs(p.y)),.01), u=clamp((r-r0)/(${REACH.toFixed(1)}-r0),0.,1.);
  return ${SPRING.toFixed(1)}+${(RISE - SPRING).toFixed(1)}*pow(max(1.-pow(1.-u,1.8),0.),.62); }`;
