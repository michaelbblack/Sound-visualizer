// Every world and system module, loaded in parallel. Each exports create(ctx).
// A module that fails to load is reported and skipped; the rest still run.
export const MODULES = {
  buildings: () => import('./world/buildings.js'),
  public: () => import('./world/public.js'),
  greenery: () => import('./world/greenery.js'),
  heroGarden: () => import('./world/hero-garden.js'),
  heroPark: () => import('./world/hero-park.js'),
  heroFalls: () => import('./world/hero-falls.js'),
  exterior: () => import('./world/exterior.js'),
  marina: () => import('./world/marina.js'),
  lifts: () => import('./systems/lifts.js'),
  shuttles: () => import('./systems/shuttles.js'),
  rail: () => import('./systems/rail.js'),
  people: () => import('./systems/people.js'),
  climate: () => import('./systems/climate.js'),
  audio: () => import('./systems/audio.js'),
};
