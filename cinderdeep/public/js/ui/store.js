// localStorage persistence: settings, saved run, lifetime stats. All failures are swallowed.

const K_SETTINGS = 'cinderdeep.settings.v1';
const K_SAVE = 'cinderdeep.save.v1';
const K_STATS = 'cinderdeep.stats.v1';
const K_HALL = 'cinderdeep.hall.v1';
export const HALL_MAX = 30;

function read(key) {
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch { return null; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full / disabled */ }
}

const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DEFAULT_SETTINGS = {
  music: 0.6,
  sfx: 0.8,
  crt: true,
  shake: true,
  reducedMotion: prefersReduced,
  quality: 'high',
  muted: false,
};

export function loadSettings() {
  const s = read(K_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
}
export function saveSettings(s) { write(K_SETTINGS, s); }

export function loadRun() {
  const s = read(K_SAVE);
  if (!s || typeof s !== 'object' || s.version !== 1 || s.status !== 'playing') return null;
  if (!Array.isArray(s.room) || s.room.length !== 4 || !Array.isArray(s.deck)) return null;
  return s;
}
export function saveRun(state) {
  if (!state || state.status !== 'playing') { clearRun(); return; }
  write(K_SAVE, state);
}
export function clearRun() { try { localStorage.removeItem(K_SAVE); } catch { /* */ } }

export function loadStats() {
  const s = read(K_STATS);
  return { runs: 0, wins: 0, best: 0, bestClassic: null, ...(s && typeof s === 'object' ? s : {}) };
}
export function recordRun(endEvent) {
  const st = loadStats();
  st.runs++;
  if (endEvent.result === 'won') st.wins++;
  const newBest = endEvent.finalScore > st.best;
  if (newBest) st.best = endEvent.finalScore;
  if (st.bestClassic === null || endEvent.classicScore > st.bestClassic) st.bestClassic = endEvent.classicScore;
  write(K_STATS, st);
  return { stats: st, newBest };
}

// Hall of Escapes: one entry per win, newest first, capped.
export function loadHall() {
  const h = read(K_HALL);
  return Array.isArray(h) ? h.filter((e) => e && typeof e === 'object' && e.story && e.story.crest) : [];
}
export function addToHall(entry) {
  let h = [entry, ...loadHall()].slice(0, HALL_MAX);
  // if storage is full, drop the oldest crests until it fits
  while (h.length) {
    try { localStorage.setItem(K_HALL, JSON.stringify(h)); return h; } catch { h = h.slice(0, -1); }
  }
  return h;
}
