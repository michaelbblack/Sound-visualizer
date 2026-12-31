// Dynamic resolution: gives up some sharpness to keep movement smooth, and takes it back when there is room.
// A fanless laptop slows as it warms, so this keeps watching for the whole visit. Fixed steps, so small swings change nothing.
export const STEPS = [1, .94, .88, .82, .76, .7, .64, .6];
export const LIMITS = { slow: 18.3, fast: 17.2 };                    // mean ms per frame, on a 60 Hz screen

/** Pure decision logic, separate so it can be tested: feed frame times in ms, get a new scale or null. */
export function pacer(L = LIMITS) {
  let at = 0, from = 0, was = 0, cuts = 0, sum = 0, n = 0, good = 0, wait = 8, rest = 0, nap = 30, raised = false;
  const set = i => { at = Math.max(0, Math.min(STEPS.length - 1, i)); good = 0; return STEPS[at]; };
  return ms => {
    if (!(ms > 0) || ms > 250) return null;                          // a hidden tab or a load, not a frame rate
    sum += ms; n++; if (sum < 1000) return null;
    const mean = sum / n; sum = n = 0;
    if (rest > 0) { rest--; return null; }
    if (mean > L.slow) {
      if (cuts >= 3 && mean > was * .92) { cuts = 0; rest = nap; nap = Math.min(600, nap * 3); return set(from); }   // pixels are not the limit
      if (at === STEPS.length - 1) return null;
      if (raised) { wait = Math.min(120, wait * 2); raised = false; }
      if (!cuts || mean <= was * .92) { was = mean; from = at; cuts = 0; }
      cuts++; return set(at + (mean > 24 ? 2 : 1));
    }
    cuts = 0; good = mean < L.fast ? good + 1 : 0;
    if (good >= wait && at) { raised = true; return set(at - 1); }
    return null;
  };
}
export function createPace(ctx) {
  const step = pacer();
  return ms => { if (document.hidden) return; const s = step(ms); if (s) { ctx.scale = s; ctx.resize(); } };
}
