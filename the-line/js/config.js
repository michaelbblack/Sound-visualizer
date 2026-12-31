// Dimensions of The Line, in metres. One unit in the scene is one metre.
// Axes: +x runs inland along the building from the Red Sea, +y is up,
// +z is the right-hand (southern) side when looking inland.
export const HEIGHT = 500;
export const WIDTH = 200;
export const HALF = WIDTH / 2;          // outer glass is the plane |z| = 100
export const BAY = 140;                 // spacing of the concrete cores
export const BAYS = 1215;               // 1215 x 140 m = 170.1 km
export const LENGTH = BAY * BAYS;
export const X_WEST = -BAY / 2;         // bay i is centred on its core at x = i * BAY
export const X_EAST = X_WEST + LENGTH;
export const MODULE = 800;              // urban modules, numbered from the coast
export const LEVELS = 6;                // walkable grounds: 0,100,200,300,400 and the roof at 500
export const DECK_PITCH = 100;
export const DECK_T = 16;               // structural deck: from y = 100k-16 to 100k

// Cross-section of each half (mirror for z < 0)
export const EDGE = 26;                 // canyon edge of every deck (railing line)
export const FACE = 44;                 // building face behind the boulevard; core doors are here
export const GLASS_IN = 97.5;           // inside plane of the outer facade
export const CORE_HALF_X = 9;           // core tower: |x| < 9, 44 < |z| < 62
export const CORE_BACK = 62;
export const LANE_Z = 28;               // sideways-lift lane, inside the deck zone just behind the fascia
export const LANE_DY = -9;              // lane centre relative to deck top
export const SHUTTLE_Z = 30;            // shuttle guideway centre line
export const SHUTTLE_DY = 6.5;          // shuttle guideway running surface above deck top
export const SHUTTLE_EVERY = 6;         // a stop at bays where i % 6 === 3 (840 m, about one module)
export const HEADROOM = 14;             // nothing may overhang a boulevard below this height
export const RAIL_Y = -48;              // platform level of the underground railway

// Bays 0-2: open gateway atrium of the Hidden Marina. Bays 3-8: harbour at ground level.
export const GATE_BAYS = 3;
export const HARBOUR_BAYS = 9;
export const WATER_Y = -3;              // harbour, canal and sea level
export const QUAY_Z = 70;               // harbour water spans |z| < 70 in harbour bays

export const LAT = 28.1;                // degrees north
export const LON = 35.3;
export const BEARING = 95.9;             // compass bearing of +x, degrees (measured from satellite imagery)
export const ORIGIN_STEP = 1400;        // the floating origin only moves by multiples of this

// Underground railway: 48 stations were planned, later cut to 9. Both are here:
// local trains stop at 49 stations 3.5 km apart, express trains at 9 of them, 21 km apart.
export const STATION_BAYS = Array.from({ length: 49 }, (_, n) => 5 + 25 * n);
export const isStation = i => i % 25 === 5;
export const isExpress = i => i % 150 === 5;
export const hasShuttleStop = i => i >= GATE_BAYS && i % SHUTTLE_EVERY === 3;
export const bayAt = X => Math.max(0, Math.min(BAYS - 1, Math.round(X / BAY)));
export const moduleAt = X => Math.max(1, Math.floor((X - X_WEST) / MODULE) + 1);
export const kindOf = i => i < GATE_BAYS ? 'gate' : i < HARBOUR_BAYS ? 'harbour' : 'std';
export const levelY = k => k * DECK_PITCH;
