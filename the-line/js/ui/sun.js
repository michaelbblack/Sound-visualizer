// Where direct sun reaches in the canyon, from the same sun position the sky uses.
import { EDGE, HEIGHT } from '../config.js';
const v = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; } };

/** { el, compass, depth, from } : elevation in degrees, compass word, metres of facade lit from the
 *  roof down (null when the sun is down), and which side it comes from (+1 south, -1 north).
 *  Counts the open slot between the two deck edges (52 m); bridges and projections shade more. */
export function sunAt(sky, hour) {
  const el = sky.direction(hour, v), up = Math.sin(el);
  return { el: el * 180 / Math.PI, z: v.z, y: up, from: v.z >= 0 ? 1 : -1, depth: up <= .01 ? null : Math.min(HEIGHT, 2 * EDGE * up / Math.max(1e-4, Math.abs(v.z))) };
}
export function sunWords(sky, hour) {
  const a = sunAt(sky, hour); if (a.depth == null) return 'The sun is down.';
  const d = Math.round(a.depth / 5) * 5, el = `The sun is ${Math.round(a.el)}° up.`;
  return d >= HEIGHT ? `${el} Between the bridges its direct light (yellow) can reach the floor.` : `${el} Its direct light (yellow) reaches down ${d} m; everything below ${HEIGHT - d} m is in shade.`;
}
