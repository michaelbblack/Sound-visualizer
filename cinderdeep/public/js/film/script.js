// THE TALE — turns a finished run's story into a timed screenplay for the film renderer.
// Pure and DOM-free: buildFilm(story, meta) -> a plain timeline. Everything that happened in the
// run (cards, order, damage, weapons, flights, nerve) comes from the story's trail; the places,
// the campfire and the narration are invented to join it up.
import { cardOf } from '../story.js';
import { flavourName } from '../ui/sprites.js';

export const PLACES = ['THE BURIED CRYPT', 'THE MOSS GALLERIES', 'THE BONE HALLS', 'THE CINDER FORGE', 'THE LONG STAIR'];
const NUM = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE'];
const num = (n) => NUM[n] || String(n);

// The wins that unlock the film. Returns the reason, or '' when it stays hidden.
export function filmReason(story, { score = 0, hp = 0 } = {}) {
  if (!story?.trail?.length || story.partial) return '';
  if (score >= 1500) return 'score';
  if (hp >= 15) return 'health';
  if (!story.trail.some((g) => g.fled)) return 'stand';
  return '';
}

// In-game name without the suit prefix ("Shade Deep Wyrm" -> "DEEP WYRM").
export function nameOf(id) {
  const c = cardOf(id);
  if (!c) return 'SOMETHING';
  const n = flavourName(c);
  return (c.type === 'monster' ? n.replace(/^\S+ /, '') : n).toUpperCase();
}
const an = (s) => (/^[AEIOU]/.test(s) ? 'AN ' : 'A ') + s;

const INTRO = 7.4;
const RUN = 185; // px per second

export function buildFilm(story, { no = 1, score = 0, hp = 0 } = {}) {
  const F = {
    intro: INTRO, no, score, hp, epithet: story.epithet?.title || 'THE SURVIVOR', seed: story.seed, crest: story.crest,
    segs: [], encs: [], rooms: [], caps: [], places: [], pops: [], sfx: [], moods: [], shakes: [], flashes: [], zooms: [], wipes: [],
    weapon: [{ t: 0, id: null }], hpEv: [{ t: 0, v: story.hpStart ?? 20 }], loot: [{ t: 0, v: 0 }], nerve: [{ t: 0, v: 1 }], roomEv: [], bare: [], low: null, roll: null,
  };
  const sfx = (name, at, opts) => F.sfx.push({ name, at, opts });
  const shake = (t, a) => F.shakes.push({ t, a });
  const flash = (t, col, a = 0.8, d = 0.25) => F.flashes.push({ t, col, a, d });
  const cap = (t0, t1, tag, lines) => F.caps.push({ t0, t1, tag, lines });
  const pop = (t, txt, x, dy, col, size = 13) => F.pops.push({ t, txt, x, dy, col, size });
  const zoom = (t0, t1, z, x, y = 0) => F.zooms.push({ t0, t1, z, x, y });
  const mood = (at, danger, intensity) => F.moods.push({ at, danger, intensity });
  const seg = (t0, t1, x0, x1, pose, extra) => { F.segs.push({ t0, t1, x0, x1, pose, face: x1 < x0 ? -1 : 1, ...extra }); };

  const trail = story.trail;
  const all = trail.flatMap((g) => g.steps);
  const hlOf = new Map((story.highlights || []).map((h) => [h.i, h]));
  const fledIn = new Map(); // card id -> first room it was fled from
  const lastStep = all[all.length - 1];

  /* ---- prologue ---- */
  cap(0.7, 3.3, '', ['FORTY-FOUR CARDS IN THE DEEP.', 'ONE WAY OUT.']);
  F.title = { t0: 3.5, t1: 6.9 };
  sfx('slash', 3.5); sfx('punch', 3.55, { intensity: 1 }); shake(3.55, 5); sfx('nerveLost', 6.5);
  mood(0, 0.1, 0.1); mood(3.5, 0.3, 0.35);

  /* ---- which potion becomes the campfire ---- */
  let camp = -1, campHeal = 4;
  for (const s of all) {
    const p = s.i / all.length;
    if (s.act === 'drink' && !s.hl && !s.wasted && p > 0.3 && p < 0.72 && (s.heal || 0) > campHeal) { campHeal = s.heal; camp = s.i; }
  }

  /* ---- the descent ---- */
  let t = INTRO, x = 640, loot = 0, nerve = 1, streak = 0, biome = -1, landed = true;
  const total = all.length;
  trail.forEach((g, gi) => {
    const b = Math.min(4, Math.floor((g.steps[0].i / total) * 5));
    const room = { x0: landed ? x - 500 : x - 40, x1: 0, biome: b, n: g.room };
    F.rooms.push(room);
    F.roomEv.push({ t, v: g.room });
    if (b !== biome) {
      biome = b;
      F.places.push({ t0: t + 0.35, t1: t + 3, name: PLACES[b] });
      mood(t, 0.15 + b * 0.13, 0.3 + b * 0.13);
    }
    if (landed) { seg(t, t + 0.4, x, x, 'fall'); seg(t + 0.4, t + 0.62, x, x, 'land'); sfx('punch', t + 0.38, { intensity: 0.3 }); t += 0.62; landed = false; }
    const n0 = g.steps[0].nerve;
    if (n0 !== nerve) { F.nerve.push({ t: t + 0.2, v: n0 }); if (n0 > nerve) sfx('nerveUp', t + 0.2, { pitch: Math.min(12, n0), intensity: 0.6 }); nerve = n0; }

    g.steps.forEach((s, si) => {
      const hl = hlOf.get(s.i);
      const kind = hl?.kind;
      const c = s.card ? cardOf(s.card) : null;
      const door = si === 0 && gi > 0 ? 46 : 0;
      const isLast = s === lastStep;

      /* -- running from a room -- */
      if (s.act === 'flee') {
        const stop = x + 120 + door, ta = t + (stop - x) / RUN;
        const slow = !!hl;
        const turn = ta + (slow ? 3.5 : 1.35), out = turn + (slow ? 1.2 : 0.9);
        const ids = [...s.cards].sort((a, b2) => cardOf(a).rank - cardOf(b2).rank);
        const e = { act: 'flee', x: stop + 74, t0: t, ta, th: turn, t1: out, cards: ids, reveal: slow ? 0.38 : 0.13, slow };
        F.encs.push(e);
        seg(t, ta, x, stop, 'run'); seg(ta, turn, stop, stop, 'scared');
        seg(turn, out, stop, stop - 230 * (slow ? 1 : 0.8), 'run', { fast: true });
        ids.forEach((_, i) => sfx('flip', ta + 0.25 + i * e.reveal, { pitch: -i * 2 }));
        sfx('flee', turn); shake(turn, 4); sfx('shuffle', out - 0.35);
        if (nerve > 1) { sfx('nerveLost', turn + 0.25); }
        F.nerve.push({ t: turn + 0.2, v: 1 }); nerve = 1; streak = 0;
        const mons = [...ids].reverse().filter((id) => cardOf(id).type === 'monster');
        if (slow) {
          mood(ta, 0.9, 0.5);
          cap(ta + 0.3, turn + 0.1, hl.tag, mons.length > 1 ? [`THE ${nameOf(mons[0])}. THE ${nameOf(mons[1])}.`, 'THE DARK HAD COMPANY.'] : ['YOU DID NOT LIKE THE LOOK OF IT.']);
          cap(turn + 0.15, out + 1.1, '', ['SO YOU RAN.']);
          zoom(ta + 0.2, turn, 1.22, stop + 60);
          mood(out + 0.4, 0.2, 0.4);
        } else pop(turn, 'NOPE!', stop, -58, '#c7a2f2', 15);
        for (const id of ids) if (!fledIn.has(id)) fledIn.set(id, s.room);
        t = out; F.wipes.push({ t }); room.x1 = e.x + 700;
        x = room.x1 + 900; landed = true;
        return;
      }

      const mon = c.type === 'monster';
      const elite = mon && c.rank > 10;
      const boss = mon && (kind === 'pay' || kind === 'bare' || kind === 'hit' || (kind === 'last' && c.rank >= 8));
      const smallLast = isLast && mon && !boss;
      const gap = mon ? (boss ? 84 : 30 + Math.max(0, c.rank - 6) * 3) : 0; // where the hero stops short
      const D = (boss || smallLast ? 175 : elite ? 135 : 104) + door;
      const stop = x + D, ta = t + D / RUN, ex = stop + gap;
      const again = mon ? fledIn.get(s.card) : 0;
      const e = { act: s.act, card: s.card, c, x: ex, t0: t, ta, th: 0, t1: 0, dmg: s.dmg || 0, wasted: !!s.wasted, heal: s.heal || 0, boss, small: smallLast, kind: kind || '' };
      F.encs.push(e);
      seg(t, ta, x, stop, 'run');
      const steel = s.act === 'weapon';

      const hurt = (at, amt) => {
        F.hpEv.push({ t: at, v: s.hp, d: -amt }); pop(at, `-${amt}`, stop, -52, '#ff6b81', 13 + Math.min(9, amt));
        sfx('hurt', at, { intensity: Math.min(1, amt / 10) }); shake(at, 2 + amt * 0.4); flash(at, '#e2334d', 0.3, 0.2);
      };
      const kill = (at, big) => {
        if (!steel) F.bare.push({ t0: ta - 0.5, t1: at + (big ? 1.4 : 0.35) }); // weapon put away for a fist fight
        e.th = at; streak = steel ? streak + 1 : 0; e.combo = streak;
        sfx(steel ? 'slash' : 'punch', at, { intensity: Math.min(1, 0.4 + c.rank / 20), pitch: steel ? Math.min(8, streak) : 0 });
        shake(at, big ? 9 : 1.5 + c.rank * 0.25); if (big || elite) flash(at, '#fffaf0', big ? 0.9 : 0.4, big ? 0.4 : 0.14);
        if (s.loot) { loot += s.loot; F.loot.push({ t: at + 0.35, v: loot, d: s.loot }); pop(at + 0.12, `+${s.loot}`, ex, -46 - c.rank * 1.5, '#ffd34a', big ? 30 : 13); sfx('lootTick', at + 0.3, { pitch: Math.min(20, nerve + streak) }); }
      };

      if (boss) {
        // eyes in the dark, a roar, a volley, a leap, one blow
        e.eyes = ta - 0.5; e.roar = ta + 1.1; e.fire = ta + 1.7; const tb = ta + 2.35;
        const leap = ta + 3.1, hit = ta + 3.95; e.leap = leap;
        mood(ta - 0.4, 1, 0.55);
        sfx('nerveLost', ta - 0.4); sfx('hurt', e.roar, { pitch: -12, intensity: 1 }); shake(e.roar, 6); shake(e.roar + 0.25, 5); sfx('flee', e.fire, { pitch: -8 });
        const lead = kind === 'pay' ? (again ? [`YOU RAN FROM THIS ONE IN ROOM ${again}.`, 'NOT TODAY.'] : [`THE ${nameOf(s.card)}.`, `AND YOU, AT NERVE \u00d7${s.nerve}.`])
          : kind === 'last' ? ['BETWEEN YOU AND THE SKY:', `THE ${nameOf(s.card)}.`] : steel ? [`THE ${nameOf(s.card)}.`, 'IT DID NOT MOVE ASIDE.'] : [`THE ${nameOf(s.card)}.`, 'AND YOU, WITH EMPTY HANDS.'];
        cap(ta - 0.2, leap - 0.1, hl.tag, lead);
        seg(ta, e.fire, stop, stop, 'guard'); seg(e.fire, tb, stop, stop - 14, 'guard');
        if (s.dmg) { seg(tb, tb + 0.35, stop - 14, stop - 30, 'hurt'); seg(tb + 0.35, leap, stop - 30, stop - 26, 'guard'); hurt(tb, s.dmg); }
        else { seg(tb, leap, stop - 14, stop - 14, 'guard'); pop(tb, 'BLOCKED', stop, -52, '#dfe6f2'); }
        const from = s.dmg ? stop - 26 : stop - 14;
        seg(leap, hit, from, ex - 26, 'leap'); kill(hit, true);
        seg(hit, hit + 0.45, ex - 26, ex + 34, 'cut'); seg(hit + 0.45, hit + 3.7, ex + 34, ex + 34, 'cool');
        zoom(ta - 0.2, leap, 1.14, ex - 34); zoom(leap, hit + 1, 1.32, ex - 10);
        sfx('roomClear', hit + 0.25);
        if (s.loot && kind === 'pay') { e.gold = true; for (let k = 0; k < 12; k++) sfx('lootTick', hit + 0.5 + k * 0.11, { pitch: k * 1.7 }); }
        cap(hit + 0.6, hit + 3.6, '', kind === 'pay' ? [`+${s.loot} LOOT.`, 'ONE BLOW.'] : kind === 'last' ? ['IT MOVED.'] : s.dmg ? [`${s.dmg} DAMAGE.`, 'STILL STANDING.'] : ['NOT A SCRATCH.']);
        mood(hit + 0.4, 0.35, 0.8);
        e.t1 = t = hit + 3.7; x = ex + 34;
      } else if (smallLast) {
        // the anticlimax the deep deserves
        mood(ta - 0.3, 0.7, 0.1);
        cap(ta + 0.1, ta + 2.5, hl?.tag || 'THE LAST CARD', ['THE LAST THING BETWEEN', 'YOU AND THE SKY\u2026']);
        cap(ta + 2.6, ta + 4.9, '', [`WAS ${an(nameOf(s.card))}.`, again ? `YES. THE ONE FROM ROOM ${again}.` : '']);
        sfx('error', ta + 2.7, { intensity: 0.5 });
        zoom(ta, ta + 5.2, 1.4, ex - 14);
        const tb = ta + 5.1; let at = tb;
        seg(ta, tb, stop, stop, 'guard');
        if (s.dmg) { hurt(tb, s.dmg); seg(tb, tb + 0.4, stop, stop - 8, 'hurt'); at = tb + 0.6; seg(tb + 0.4, at, stop - 8, stop, 'guard'); }
        kill(at, true); seg(at, at + 0.45, stop, stop, 'swing'); seg(at + 0.45, at + 2.5, stop, stop, 'cool');
        cap(at + 0.5, at + 2.5, '', [steel ? `THE ${nameOf(s.weapon)} WAS ENOUGH.` : 'YOUR FISTS WERE ENOUGH.']);
        e.t1 = t = at + 2.5; x = stop;
      } else if (mon && kind === 'low') {
        // the blow that nearly ended it: the world stops around one heartbeat
        mood(ta - 0.3, 1, 0.3);
        const tb = ta + 0.45;
        seg(ta, tb, stop, stop, 'guard'); if (s.dmg) hurt(tb, s.dmg); shake(tb, 9); flash(tb, '#fffaf0', 0.9, 0.3);
        F.low = { t0: tb, t1: tb + 3.6, x: stop };
        seg(tb, tb + 0.5, stop, stop - 16, 'hurt'); seg(tb + 0.5, tb + 3.5, stop - 16, stop - 16, 'kneel');
        for (let k = 0; k < 4; k++) sfx('punch', tb + 0.8 + k * 0.72, { intensity: 0.25, pitch: -14 });
        cap(tb + 0.35, tb + 3.5, hl.tag, [`THE ${nameOf(s.card)} GOT ITS TEETH IN.`, `${s.hp} HEALTH LEFT.`]);
        zoom(tb, tb + 3.6, 1.5, stop);
        const at = tb + 3.85; seg(tb + 3.5, at, stop - 16, stop, 'guard'); kill(at, true);
        seg(at, at + 0.4, stop, stop, 'swing'); e.t1 = t = at + 0.9; seg(at + 0.4, t, stop, stop, 'cool'); x = stop;
        mood(at + 0.3, 0.3, 0.45);
      } else if (mon) {
        const menace = elite ? 0.45 : 0.12;
        let at = ta + menace;
        if (s.dmg) { hurt(at, s.dmg); seg(ta, at, stop, stop, 'guard'); seg(at, at + 0.22, stop, stop - 7, 'hurt'); at += 0.42; seg(at - 0.2, at, stop - 7, stop, 'guard'); } else seg(ta, at, stop, stop, 'guard');
        kill(at, false);
        const rest = elite ? 0.5 : 0.3;
        seg(at, at + rest, stop, stop, steel ? 'swing' : 'punch');
        if (again) { e.again = again; pop(t + 0.25, 'YOU AGAIN.', ex, -40 - c.rank * 3, '#c7a2f2', 12); }
        t = at + rest; x = stop;
        if (kind === 'streak') {
          // the roll call
          const w = story.highlights.find((h) => h.kind === 'streak');
          const kills = []; for (const q of all) { if (q.i > s.i) break; if (q.act === 'equip') kills.length = 0; else if (q.act === 'weapon') kills.push(q.card); }
          const show = kills.slice(-6), step = 0.36, len = 1.0 + show.length * step + 3.1;
          F.roll = { t0: t, t1: t + len, weapon: s.weapon, kills: show, step, fled: show.map((id) => fledIn.get(id) || 0) };
          show.forEach((_, i) => { sfx('slash', t + 0.7 + i * step, { pitch: i * 2, intensity: 0.9 }); shake(t + 0.7 + i * step, 4); });
          sfx('roomClear', t + 0.8 + show.length * step);
          const ran = kills.filter((id) => fledIn.has(id)).length;
          cap(t + 0.7 + show.length * step, t + len, w.tag, [`${nameOf(s.weapon)}: ${num(kills.length)} IN A ROW.`, ran ? `${ran === kills.length ? 'EVERY ONE' : num(ran)} OF THEM YOU ONCE RAN FROM.` : '']);
          seg(t, t + len, x, x, 'cool'); t += len; mood(t, 0.4, 0.85);
        }
      } else if (s.act === 'equip') {
        const at = ta + 0.08; e.th = at;
        F.weapon.push({ t: at, id: s.card }); sfx('equip', at, { pitch: c.rank - 5 }); streak = 0;
        pop(at, nameOf(s.card), ex, -58, '#ffb23f', 12);
        const len = isLast ? 2.4 : 0.55; seg(ta, at + len, stop, stop, 'raise'); t = at + len; x = stop;
        if (isLast) cap(at, t, hl?.tag || '', ['YOU TOOK IT WITH YOU.']);
      } else {
        const at = ta + 0.12; e.th = at;
        const slow = kind === 'save' || kind === 'waste' || isLast;
        const len = slow ? 3 : s.i === camp ? 0.5 : 0.5;
        sfx(s.wasted ? 'wasted' : 'drink', at);
        if (s.wasted) pop(at, 'WASTED', ex, -52, '#9a8fa8'); else { F.hpEv.push({ t: at + 0.1, v: s.hp, d: s.heal }); pop(at + 0.1, `+${s.heal || 0}`, ex, -52, '#6ff0c8', 13 + (s.heal || 0) * 0.7); }
        if (slow) { zoom(ta, at + len, 1.4, stop); cap(at, at + len, hl?.tag || '', s.wasted ? [`THE ${nameOf(s.card)}. YOUR SECOND`, 'THAT ROOM. IT DID NOTHING.'] : kind === 'save' ? [`${s.hp0} HEALTH. THEN THE ${nameOf(s.card)}.`, 'NOT YET, THEN.'] : ['ONE FOR THE ROAD.']); }
        seg(ta, at + len, stop, stop, 'drink'); t = at + len; x = stop;
        if (s.i === camp) {
          const cx = x + 70, c0 = t + 70 / RUN, c1 = c0 + 5.2;
          F.encs.push({ act: 'camp', x: cx + 44, t0: t, ta: c0, th: c0, t1: c1 });
          seg(t, c0, x, cx, 'run'); seg(c0, c1, cx, cx, 'sit');
          cap(c0 + 0.4, c1 - 0.3, '', [`SOMEWHERE PAST ROOM ${s.room},`, 'YOU STOPPED TO REMEMBER THE SKY.']);
          mood(c0, 0, 0.05); mood(c1, 0.35, 0.7); zoom(c0, c1, 1.35, cx + 12);
          seg(c1, c1 + 150 / RUN, cx, cx + 150, 'run'); t = c1 + 150 / RUN; x = cx + 150;
        }
      }
      e.t1 = t;
    });
    if (!landed) { room.x1 = x + 62; x = room.x1 - 22; seg(t, t + 40 / RUN, x - 40, x, 'run'); t += 40 / RUN; }
  });

  /* ---- the door ---- */
  const lastRoom = F.rooms[F.rooms.length - 1];
  lastRoom.x1 = x + 900;
  F.door = { x: x + 150, t0: t - 0.2, t1: t + 1.6 };
  sfx('slide', t, { pitch: -10 }); shake(t + 0.1, 3); shake(t + 0.6, 3); sfx('roomClear', t + 1.0);
  seg(t, t + 0.9, x, x + 30, 'walk'); seg(t + 0.9, t + 2.7, x + 30, x + 150, 'run');
  mood(t, 0, 0.6);
  t += 2.55;
  F.out = t; // from here on: outside, at dawn
  sfx('win', t + 0.5);
  cap(t + 1.1, t + 4.1, '', ['THEN DAYLIGHT.']);
  sfx('equip', t + 4.6, { pitch: 7 }); sfx('punch', t + 6.3, { intensity: 0.7 }); shake(t + 6.3, 3);
  F.end = t + 6.2;
  F.dur = t + 12.5;
  mood(t, 0, 0.75); mood(t + 8, 0, 0.2);
  F.sfx.sort((a, b) => a.at - b.at); F.moods.sort((a, b) => a.at - b.at);
  return F;
}
