// Physics behind the climate readout and the wind. No three.js in here, so every
// number can be checked in node. Metres, m/s, degrees C, lux; render axes (+x inland, +z south).
import { BAY, BEARING, EDGE, FACE, HALF, X_WEST, X_EAST, bayAt, MODULE, HEIGHT } from '../config.js';
import { planOf, kindOf } from '../layout.js';

export const RHO = 1.225;          // air density used for loads (design-code value), kg/m^3
export const CD = 1.4;             // net pressure coefficient of a very long wall (1.3 to 2.0 in the codes)
export const Z0 = .03;             // roughness length of open stony desert, m
export const SLOT = 2 * EDGE;      // open canyon between deck edges, 52 m
export const PRESETS = { calm: 3, breezy: 9, gale: 30 };   // mean speed at 500 m
const FROM = 315;                  // prevailing wind from the north-west
const D2R = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- noise, gusts
const hashI = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = t => { const i = Math.floor(t), f = t - i; return mix(hashI(i), hashI(i + 1), f * f * (3 - 2 * f)) * 2 - 1; };
/** Gust multiplier about the mean: turbulence intensity about 0.14 at roof height, peaks near 1.4. */
export const gustFactor = t => 1 + .24 * noise(t / 17) + .15 * noise(t / 5.3 + 40) + .08 * noise(t / 1.6 + 90);
/** Unit vector the wind blows TOWARDS, render axes; the bearing wanders by about 12 degrees. */
export function windDir(t, out = { x: 0, z: 0 }) {
  const rel = (FROM - 180 + 12 * noise(t / 47 + 7) - BEARING) * D2R;
  out.x = Math.cos(rel); out.z = Math.sin(rel); return out;
}
/** Log law: speed at height h as a fraction of the speed at 500 m. 10 m gives 0.60. */
export const profile = h => Math.log(clamp(h, 1, 1200) / Z0) / Math.log(HEIGHT / Z0);

// ---------------------------------------------------------------- where is this point
export const inLength = X => X > X_WEST && X < X_EAST;
export function zone(X, y, z) {
  if (y < -20) return 'tunnel';
  if (!inLength(X) || Math.abs(z) > HALF + 1 || y > HEIGHT + 25) return 'outside';
  return y >= HEIGHT - 3 ? 'roof' : 'canyon';
}
export function portalAt(X, y, z) {
  if (Math.abs(z) < FACE) return null;
  const i = bayAt(X), x = X - i * BAY;
  if (kindOf(i) !== 'std') return null;
  return planOf(i).portals.find(p => Math.sign(z) === p.side && x >= p.x0 && x <= p.x1 && y >= p.level * 100 - 1 && y < p.level * 100 + p.h) || null;
}

/**
 * Wind vector at a point, given the free-stream speed `u` at 500 m and the direction.
 * Outside: log law, slowed at the windward face and in the lee. Roof: 1.15 lip speed-up.
 * Canyon (52 m wide, 500 m deep, so skimming flow): the along-canyon part is funnelled and
 * decays slowly with depth, the across part dies within a few tens of metres of the roof.
 */
export function localWind(u, dir, X, y, z, out = { x: 0, y: 0, z: 0, speed: 0 }) {
  const where = zone(X, y, z); let x = 0, up = 0, w = 0;
  if (where === 'tunnel') { x = 1.5; }
  else if (where === 'outside') {
    const v = u * profile(y + 1.7), az = Math.abs(z);
    let fx = 1, fz = 1;
    if (inLength(X) && y < HEIGHT + 120) {
      if (z * dir.z < 0) { const near = 1 - smooth(HALF, 420, az); fz = 1 - .75 * near; up = v * Math.abs(dir.z) * .3 * near; }   // windward
      else { const f = .3 + .7 * smooth(HALF + 200, 3000, az) + .7 * smooth(HEIGHT - 60, HEIGHT + 80, y); fx = fz = Math.min(1, f); }        // lee
    }
    x = v * dir.x * fx; w = v * dir.z * fz;
  } else if (where === 'roof') {
    const v = u * 1.15 * mix(.82, 1, smooth(0, 30, y - HEIGHT));
    x = v * dir.x; w = v * dir.z;
  } else {
    const d = HEIGHT - y - 1.7;
    let fa = .10 + .55 * Math.exp(-Math.max(d, 0) / 110), fc = .04 + .6 * Math.exp(-Math.max(d, 0) / 45);
    if (Math.abs(z) > FACE) { fa *= .65; fc *= .65; }
    if (portalAt(X, y, z)) { fc = Math.max(fc, .42 * profile(y)); fa = Math.max(fa, .2); }
    const gate = 1 - smooth(200, 520, X);                    // the 400 m gateway lets the wind straight in
    fa = mix(fa, .85 * profile(y + 1.7), gate); fc = mix(fc, .6 * profile(y + 1.7), gate);
    x = u * dir.x * fa; w = u * dir.z * fc;
  }
  out.x = x; out.y = up; out.z = w; out.speed = Math.hypot(x, up, w); return out;
}

// ---------------------------------------------------------------- loads and sway
/**
 * Load on one 800 m module (face 400,000 m^2) from a mean speed `u` at 500 m.
 * q = 0.5 rho v^2: 30 m/s gives 551 Pa = 0.55 kPa. The log profile averaged over the
 * height keeps 0.815 of q(500) and puts the resultant 277 m up. Only the component
 * across the wall pushes on it, so speed is multiplied by |dir.z| first.
 * Broadside at 30 m/s: 551 x 0.815 x 1.4 x 400,000 = 251 MN (314 kN per metre), 70 GN m.
 */
export function wallLoad(u, normal = 1) {
  const q = .5 * RHO * (u * normal) ** 2, force = q * .815 * CD * MODULE * HEIGHT;   // N
  return { q, force, perMetre: force / MODULE, moment: force * 277 };
}
/**
 * Lateral movement in metres (+ towards +z) at height y. Static deflection is taken as
 * H/500 = 1 m at a 40 m/s design wind, varying with v^2 and y^1.8; on top of that a
 * resonant part of up to 30 % at the first period, about H/46 = 11 s for a 500 m tower.
 */
export function sway(u, dirZ, gust, t, y) {
  const s = clamp(y / HEIGHT, 0, 1) ** 1.8, top = (u * Math.abs(dirZ) / 40) ** 2;
  return Math.sign(dirZ || 1) * s * top * (1 + 2 * (gust - 1) * .5 + .3 * Math.sin(t * 2 * Math.PI / 11 + .7 * noise(t / 13)));
}

// ---------------------------------------------------------------- sun and sky
/**
 * 1 if the direct sun (unit vector s, render axes) reaches the point, else 0..1.
 * In the canyon the ray must stay in the 52 m slot at every deck it climbs past and miss
 * the bridges; bridges and jutting volumes further along the canyon are a transmission
 * loss exp(-distance/350). Jutting volumes beside the point are not traced.
 */
export function sunlit(X, y, z, s) {
  if (s.y <= .01) return 0;
  const where = zone(X, y, z);
  if (where === 'tunnel') return 0;
  if (where === 'roof') return 1;
  if (where === 'outside') {
    if (Math.abs(z) <= HALF || s.z * Math.sign(z) >= 0) return 1;
    const t = (Math.abs(z) - HALF) / Math.abs(s.z);
    return y + s.y * t < HEIGHT && inLength(X + s.x * t) ? 0 : 1;
  }
  for (let k = 1; k <= 5; k++) {
    const top = k * 100, soffit = top - 16;
    if (top <= y + .5) continue;
    for (const h of [Math.max(soffit, y), top - 2]) {
      const t = (h - y) / s.y, zz = z + s.z * t, xx = X + s.x * t;
      if (Math.abs(zz) >= EDGE) return 0;
      if (h === top - 2) {
        const i = bayAt(xx), lx = xx - i * BAY;
        if (kindOf(i) !== 'gate' && planOf(i).bridges.some(b => b.level === k && Math.abs(lx - b.x) < b.w / 2)) return 0;
      }
    }
  }
  return Math.exp(-(HEIGHT - y) / s.y * Math.abs(s.x) / 350);
}
/** Share of the open canyon's width that is in sun at height y (average over |z| < 26). */
export function sunShare(y, s) {
  if (s.y <= .01) return 0;
  if (y >= HEIGHT - 3) return 1;
  const d = HEIGHT - y;
  return Math.max(0, 1 - d * Math.abs(s.z) / s.y / SLOT) * Math.exp(-d / s.y * Math.abs(s.x) / 350);
}
/** Direct sun hours per day every 10 m of height; dir(hour, out) returns the sun vector. */
export function sunTable(dir) {
  const t = new Float32Array(51), s = { x: 0, y: 0, z: 0 }, dh = .1;
  for (let h = dh / 2; h < 24; h += dh) { dir(h, s); for (let i = 0; i <= 50; i++) t[i] += sunShare(i * 10, s) * dh; }
  return t;
}
export const hoursAt = (table, y) => { const f = clamp(y / 10, 0, 50), i = Math.min(49, Math.floor(f)); return mix(table[i], table[i + 1], y >= HEIGHT - 3 ? 1 : f - i); };

/** Cosine-weighted percentage of the sky hemisphere seen from a person's eye. */
export function skyVisible(X, y, z) {
  const where = zone(X, y, z);
  if (where === 'tunnel') return 0;
  if (where === 'roof') return 98;
  if (where === 'outside') {
    if (!inLength(X) || y >= HEIGHT) return 100;
    const d = Math.max(Math.abs(z) - HALF, .5), beta = Math.atan((HEIGHT - y) / d);
    return 100 * (1 - (1 - Math.cos(beta)) / 2);
  }
  const D = Math.max(HEIGHT - y - 1.7, 1), az = Math.abs(z);
  let v = (Math.sin(Math.atan((EDGE - Math.min(az, EDGE)) / D)) + Math.sin(Math.atan((EDGE + Math.min(az, EDGE)) / D))) / 2;
  if (az > EDGE) v *= 1 - .9 * smooth(EDGE, FACE, az);          // under the deck above
  const i = bayAt(X), x = X - i * BAY;
  if (kindOf(i) === 'gate') v = Math.max(v, .3);
  else if (planOf(i).bridges.some(b => b.level * 100 - 8 > y + 1.7 && b.level * 100 - y < 110 && Math.abs(x - b.x) < b.w / 2)) v *= .45;
  return 100 * v;
}

// ---------------------------------------------------------------- light (ports of core/shared.js)
export function lnInside(X, y, z) {
  return smooth(100.5, 97, Math.abs(z)) * smooth(520, 497, y) * smooth(-72, -40, X) * smooth(170040, 170020, X) * (y >= -12 ? 1 : 0);
}
export const lnArt = (X, y, z, night) => lnInside(X, y, z) * Math.max(night, .8 * smooth(330, 60, y) * smooth(-20, -4, y));
export function lnSkyVis(X, y, z) {
  const open = .07 + .93 * Math.exp(-Math.max(HEIGHT - y, 0) / 135), deep = smooth(40, 90, Math.abs(z));
  return mix(1, open * mix(1, .55, deep), lnInside(X, y, z));
}
/** Clear-sky direct-normal and diffuse horizontal illuminance for a sun of elevation sine `se`. */
export function skyLight(se) {
  if (se <= 0) return { normal: 0, diffuse: 800 * smooth(-.1, 0, se) + .2 };
  const am = 1 / (se + .03);
  return { normal: 127500 * Math.exp(-.21 * am), diffuse: 800 + 15500 * Math.sqrt(se) };
}
/**
 * Illuminance on the ground here. Daylight = diffuse sky x the renderer's sky factor plus
 * direct sun where the slot test passes. Artificial = lnArt x 1500 lux by day (enough to
 * keep planting alive), x 150 lux after dark (street lighting).
 */
export function illuminance(X, y, z, sun, night, lit, dust) {
  if (y < -20) return { lux: 300, share: 1 };
  const L = skyLight(sun.y), dim = 1 - .55 * dust;
  const vis = zone(X, y, z) === 'outside' ? skyVisible(X, y, z) / 100 : y >= HEIGHT - 3 ? 1 : lnSkyVis(X, y, z);
  const day = (L.diffuse * vis + L.normal * Math.max(sun.y, 0) * lit) * dim;
  const art = lnArt(X, y, z, night) * mix(1500, 150, night);
  return { lux: day + art, share: art / (day + art + 1e-9) };
}

// ---------------------------------------------------------------- heat
/**
 * Air temperature. Coastal NW Saudi Arabia: daily mean 17 C in January to 32 C in July,
 * about 6 C either side over the day, warmest at 15:00; lapse rate 6.5 C/km. In the canyon
 * the daily swing is damped by mass and shade, waste heat adds up to 1 C, and water and
 * planting cool the lowest grounds by up to 3.5 C (most when the air is dry and warm).
 */
export function airTemp(X, y, z, hour, day, dust) {
  const mean = 24.5 - 7.5 * Math.cos(2 * Math.PI * (day - 20) / 365);
  const swing = 6 * Math.cos(2 * Math.PI * (hour - 15) / 24) * (1 - .4 * dust);
  const where = zone(X, y, z);
  if (where === 'tunnel') return 24;
  const lapse = -.0065 * Math.max(y, 0);
  if (where !== 'canyon') return mean + swing + lapse;
  const up = smooth(0, HEIGHT, y), evap = (2 + 1.5 * clamp(swing / 6, 0, 1)) * Math.exp(-Math.max(y, 0) / 60);
  return mean + swing * (.45 + .55 * up) + lapse + (1 - up) - evap;
}
/** Steadman apparent temperature with radiation: ta + 0.348 e - 0.70 v + 0.70 Q/(v+10) - 4.25. */
export function feelsLike(ta, y, v, sun, lit, svf, dust) {
  const rh = y < -20 ? .45 : .28 + .3 * Math.exp(-Math.max(y, 0) / 80);
  const e = rh * 6.105 * Math.exp(17.27 * ta / (237.7 + ta));
  const wind = Math.min(v, 20);
  const Q = lit * skyLight(sun.y).normal * .0015 * (1 - .5 * dust) + (sun.y > 0 ? 40 * svf / 100 * sun.y : -25 * svf / 100);   // W/m^2 absorbed
  return ta + .348 * e - .7 * wind + .7 * Q / (wind + 10) - 4.25;
}
