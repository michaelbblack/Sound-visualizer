// Climate: wind, dust, heat and daylight. The numbers live in climate-model.js, the
// dust, sand and mist in climate-fx.js; this file runs them and applies the wind to the player.
//   ctx.climate = { wind, gust (m/s free stream at 500 m: mean, instant), dust 0..1, name,
//                   set('calm'|'breezy'|'gale', instant?), local(X,y,z), swayAt(y), readout() }
// U.uWind is the gusting wind 10 m above the desert (render axes); U.uDust the dust load.
// Set ctx.reduceMotion to stop the camera buffeting and the push.
import * as M from './climate-model.js';
import { createFx } from './climate-fx.js';

const BLEND = 20;                  // seconds from one weather to the next

export function create(ctx) {
  const U = ctx.U, dir = { x: 1, z: 0 }, here = { x: 0, y: 0, z: 0, speed: 0 }, probe = { x: 0, y: 0, z: 0, speed: 0 };
  let t = 0, from = M.PRESETS.breezy, to = from, since = BLEND, table = null, tableDay = -1, factor = 1;
  const dustFor = u => .9 * M.smooth(8, 18, u * M.profile(10));      // lifts above about 8 m/s at 10 m
  const sunDir = (h, out) => { const v = out.v ??= new ctx.THREE.Vector3(); ctx.sky.direction(h, v); out.x = v.x; out.y = v.y; out.z = v.z; };
  const hours = () => { if (tableDay !== ctx.env.day) { tableDay = ctx.env.day; table = M.sunTable(sunDir); } return table; };

  const climate = {
    wind: from, gust: from, dust: 0, name: 'breezy', presets: Object.keys(M.PRESETS),
    set(name, instant = false) {
      if (!(name in M.PRESETS)) return;
      from = climate.wind; to = M.PRESETS[name]; since = instant ? BLEND : 0; climate.name = name;
      if (instant) { climate.wind = from = to; climate.gust = to * factor; climate.dust = dustFor(to); }
      ctx.emit('climate', name);
    },
    /** Wind here and now: { x, y, z (render axes), speed } in m/s. */
    local: (X, y, z, out) => M.localWind(climate.gust, dir, X, y, z, out),
    /** Lateral movement of the structure at height y, metres, positive towards +z. */
    swayAt: y => M.sway(climate.wind, dir.z, factor, t, y),
    /**
     * Conditions at the player. temp, feels: C. lux: on the ground. artificial: share of it
     * from lamps, 0..1. skyVisible: % of sky hemisphere. sunHours: direct sun per day at this
     * height. wind, gustWind: mean and instant m/s here. wallPressure: stagnation pressure of
     * the gusting wind outside at this height, kPa. wallForcePerModule: MN on 800 m of wall
     * from the mean wind's cross component; wallForcePerMetre kN/m, overturning GN m.
     */
    readout() {
      const p = ctx.player, X = p.X, y = p.y, z = p.z, sun = ctx.env.sun;
      const where = M.zone(X, y, z), lit = M.sunlit(X, y + p.eye, z, sun), svf = M.skyVisible(X, y, z);
      const gustHere = M.localWind(climate.gust, dir, X, y, z, probe).speed, meanHere = M.localWind(climate.wind, dir, X, y, z, probe).speed;
      const temp = M.airTemp(X, y, z, ctx.env.hour, ctx.env.day, climate.dust);
      const feels = M.feelsLike(temp, y, gustHere, sun, lit, svf, climate.dust);
      const light = M.illuminance(X, y, z, sun, ctx.env.night, lit, climate.dust);
      let sunHours = 0;
      if (where === 'canyon' || where === 'roof') sunHours = M.hoursAt(hours(), y);
      else if (where === 'outside') { const s = {}; for (let h = .125; h < 24; h += .25) { sunDir(h, s); sunHours += M.sunlit(X, y + p.eye, z, s) * .25; } }
      const load = M.wallLoad(climate.wind, Math.abs(dir.z)), worst = M.wallLoad(climate.wind);
      const wallPressure = M.wallLoad(climate.gust * M.profile(Math.max(y, 0) + 1.7)).q / 1000;
      let note;
      if (where === 'tunnel') note = 'Rock tunnel: conditioned air, no daylight.';
      else if (where === 'outside') note = climate.dust > .4 ? 'Dust storm: about a kilometre of visibility, less near the ground.' : 'Open desert beside a 500 m mirror.';
      else if (where === 'roof') note = climate.wind > 20 ? 'Gale on the open roof: unsafe to stand, sand pouring into the canyon.' : 'Open roof: full sun and no shelter.';
      else if (sunHours < .05) note = 'No direct sun reaches this height today' + (light.share > .25 ? '; lamps run at noon.' : '.');
      else if (sunHours < 1.5) note = `Under ${Math.max(1, Math.ceil(sunHours))} h of direct sun a day here` + (light.share > .25 ? '; lamps run at noon.' : '.');
      else if (light.share > .25) note = 'Deep in the slot: artificial light by day.';
      else note = 'Upper canyon: daylight, more wind, more heat.';
      return { temp, feels, lux: light.lux, artificial: light.share, skyVisible: svf, sunHours, sunlit: lit,
        wind: meanHere, gustWind: gustHere, wallPressure, wallForcePerModule: load.force / 1e6, wallForcePerMetre: load.perMetre / 1e3,
        broadsideForcePerModule: worst.force / 1e6, overturning: load.moment / 1e9, sway: climate.swayAt(y), note };
    },
  };
  ctx.climate = climate;
  if (ctx.params?.get('wind')) climate.set(ctx.params.get('wind'), true);

  const fx = createFx(ctx);
  let prevYaw = 0, prevPitch = 0;
  function buffet(dt, p) {
    const where = M.zone(p.X, p.y, p.z);
    const exposed = p.mode === 'walk' && (where === 'roof' || (where === 'outside' && p.y < 20));
    const force = exposed && !ctx.reduceMotion ? M.smooth(11, 30, here.speed) : 0;
    // camera: at most 0.35 degree, applied as a change so the view never drifts
    const a = .006 * force, yaw = a * (M.noise(t * 7) * .6 + M.noise(t * 2.3 + 9) * .4), pitch = a * .7 * M.noise(t * 8.7 + 3);
    p.yaw += yaw - prevYaw; p.pitch += pitch - prevPitch; prevYaw = yaw; prevPitch = pitch;
    if (!force) return;
    const push = Math.min(.6, .7 * force * force) * dt / (here.speed || 1);   // at most 0.6 m/s
    const nx = p.X + here.x * push, nz = p.z + here.z * push;
    if (ctx.chunks.blocked(nx, p.y, nz)) return;
    const g = ctx.chunks.groundAt(nx, nz, p.y);
    if (g != null && g > p.y - .25) { p.X = nx; p.z = nz; }
  }
  function update(dt) {
    t += dt; since = Math.min(BLEND, since + dt);
    climate.wind = from + (to - from) * M.smooth(0, BLEND, since);
    factor = M.gustFactor(t); climate.gust = climate.wind * factor;
    M.windDir(t, dir);
    climate.dust += (dustFor(climate.wind) - climate.dust) * (1 - Math.exp(-dt / 6));
    const g10 = climate.gust * M.profile(10);
    U.uWind.value.set(dir.x * g10, 0, dir.z * g10); // seen from outside, the thick of it races along the ground (climate-fx) and the air above is clearer
    U.uDust.value = climate.dust * (1 - .25 * (1 - U.uInside.value) * (ctx.player.y > -20 ? 1 : 0));
    const p = ctx.player;
    M.localWind(climate.gust, dir, p.X, p.y, p.z, here);
    buffet(dt, p);
    fx.update(dt, climate, dir, here);
  }
  return { update, fx };
}
