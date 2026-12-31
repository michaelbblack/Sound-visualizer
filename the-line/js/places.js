// Named viewpoints. y is the floor height; yaw 0 looks inland (+x), 90 looks to +z (south).
// mode 'drone' starts in the air. weather sets the climate on arrival. group and note feed the
// Places menu. Any world module may export views in the same form: joinViews adds them, or lets them replace the entry
// with the same id, so a district that is redesigned brings its own viewpoints and names. arrive(systems, ctx) runs once the visitor is standing there (used to board things).
export const PLACES = [
  { id: 'boulevard', group: 'In the canyon', name: 'Boulevard, 300 m up', note: 'Mid-height, mid-afternoon: where the design works best', X: 3010, y: 300, z: 28, yaw: -14, pitch: 4, hour: 15.6 },
  { id: 'floor', group: 'In the canyon', name: 'Canyon floor at noon', note: 'Half a kilometre below the sky, with the lamps on', X: 3120, y: 0, z: 38, yaw: -32, pitch: 16, hour: 12.2 },
  { id: 'night', group: 'In the canyon', name: 'Boulevard at night', note: 'Both facades lit, 200 m up', X: 4440, y: 200, z: 27.2, yaw: -20, pitch: 6, hour: 20 },
  { id: 'shuttle', group: 'In the canyon', name: 'Shuttle stop', note: 'Board for a ride at height, a stop every 840 m', X: 3820, y: 200, z: 37, yaw: -35, pitch: 8, hour: 16.2 },
  { id: 'roof', group: 'At the edges', name: 'Open roof', note: 'Full sun, full wind', X: 3035, y: 500, z: 30, yaw: -20, pitch: -8, hour: 17.4 },
  { id: 'gallery', group: 'At the edges', name: 'Gallery facing the desert', note: 'Cut through the building to the glass', X: 3128, y: 300, z: 92, yaw: 66, pitch: -10, hour: 16.8 },
  { id: 'air', group: 'At the edges', name: 'From the air', note: 'The roof garden, 200 m wide, running out of sight', X: 2300, y: 980, z: 620, yaw: -19, pitch: -17, hour: 16.6, mode: 'drone' },
  { id: 'desert', group: 'At the edges', name: 'Mirror wall from the desert', note: 'One flat plane to the horizon', X: 4600, y: 160, z: 1500, yaw: -42, pitch: 1, hour: 16.6, mode: 'drone' },
  { id: 'gale', group: 'At the edges', name: 'Gale on the wall', note: 'What 500 m of flat glass has to resist', X: 9000, y: 18, z: -300, yaw: 38, pitch: 14, hour: 15.2, mode: 'drone', weather: 'gale' },
  { id: 'quay', group: 'Hidden Marina', name: 'Harbour quay', note: 'Inside the building, at the water', X: 700, y: 0, z: 78, yaw: 197, pitch: 14, hour: 16.5 },
  { id: 'gateway', group: 'Hidden Marina', name: 'Gateway from the sea', note: 'The way ships would come in', X: -640, y: 22, z: 30, yaw: 0, pitch: 9, hour: 17.2, mode: 'drone' },
  { id: 'chandelier', group: 'Hidden Marina', name: 'Chandelier', note: 'Thirty storeys hung upside down over the water', X: 190, y: 318, z: 34, yaw: 193, pitch: 3, hour: 17.0, mode: 'drone' },
  { id: 'pod', group: 'Hidden Marina', name: 'Lamp room of the Lantern', note: 'The tip of the hanging tower, 270 m up and swinging', X: 47, y: 400, z: 12, yaw: 180, pitch: -26, hour: 16.9, arrive: s => s.marina?.chandelier?.ride?.(true) },
  { id: 'station', group: 'Underground', name: 'Express platform', note: '48 m down in the rock, for the 20 minute train', X: 694, y: -48, z: 8.6, yaw: 5, pitch: 4, hour: 15.6 },
];
export const START = 'boulevard';
const DISTRICT = 'Districts drawn in detail';
export function joinViews(views = []) {
  for (const v of views) {
    const at = PLACES.findIndex(a => a.id === v.id), old = PLACES[at], km = ((v.X + 70) / 1000).toFixed(1);
    const place = { group: old?.group || DISTRICT, note: `${v.y < 6 ? 'At the canyon floor' : Math.round(v.y) + ' m up'}, ${km} km from the coast`, ...(old?.arrive ? { arrive: old.arrive } : {}), ...v };
    if (old) PLACES[at] = place; else { let n = -1; PLACES.forEach((a, i) => { if (a.group === place.group) n = i; }); if (n < 0) PLACES.forEach((a, i) => { if (a.group === 'In the canyon') n = i; }); PLACES.splice(n + 1, 0, place); }
  }
}
