import { test, describe as suite } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newGame, act } from '../public/js/engine.js';
import { buildStory } from '../public/js/story.js';
import { crestLayers, crestRows, CREST_W, CREST_H } from '../public/js/crest.js';

const RUNS = JSON.parse(readFileSync(new URL('./fixtures/winning-runs.json', import.meta.url)));
const TYPE = { C: 'monster', S: 'monster', D: 'weapon', H: 'potion' };
const c = (id) => ({ id, suit: id[0], rank: Number(id.slice(1)), type: TYPE[id[0]] });
function mk({ room = [], deck = [], weapon = null, slain = [], ...rest } = {}) {
  const r = room.map((x) => (x ? c(x) : null));
  while (r.length < 4) r.push(null);
  return {
    version: 1, seed: 'TEST', rng: 12345, status: 'playing', hp: 20, maxHp: 20,
    deck: deck.map(c), room: r, weapon: weapon && c(weapon), slain: slain.map(c), discard: [],
    roomNumber: 1, takenThisRoom: 0, potionUsedThisRoom: false, fledLastRoom: false, loot: 0, nerve: 1,
    stats: { slain: 0, barehanded: 0, damageTaken: 0, healed: 0, potionsWasted: 0, roomsCleared: 0, roomsFled: 0, weaponsEquipped: 0 },
    ...rest,
  };
}
const take = (slot, mode) => ({ type: 'take', slot, mode });

function play(run, upto = run.actions.length, { dropLogAt = -1 } = {}) {
  let s = newGame(run.seed).state;
  for (let i = 0; i < upto; i++) {
    if (i === dropLogAt) delete s.log;
    s = act(s, run.actions[i]).state;
  }
  return s;
}

suite('run log', () => {
  test('newGame starts with an empty log', () => {
    assert.deepEqual(newGame('LOG1').state.log, []);
  });

  test('one entry per action with the details needed to retell it', () => {
    let s = mk({ room: ['D5', 'C9', 'H4', 'H6'], deck: ['S2', 'S3', 'S4', 'C5'], hp: 12 });
    s = act(s, take(0, 'equip')).state;
    s = act(s, take(1, 'weapon')).state;
    s = act(s, take(2, 'drink')).state;
    assert.equal(s.log.length, 3);
    assert.deepEqual(s.log[0], { room: 1, act: 'equip', card: 'D5', hp0: 12, hp: 12, nerve: 1 });
    assert.deepEqual(s.log[1], { room: 1, act: 'weapon', card: 'C9', hp0: 12, hp: 8, nerve: 1, dmg: 4, weapon: 'D5', loot: 9 });
    assert.deepEqual(s.log[2], { room: 1, act: 'drink', card: 'H4', hp0: 8, hp: 12, nerve: 1, heal: 4 });
  });

  test('wasted potions, the last kill of a weapon, dropped weapons, bare hands', () => {
    let s = mk({ room: ['H4', 'H6', 'C3', 'C2'], deck: ['D7', 'S5', 'S9', 'C4', 'D2'], weapon: 'D9', slain: ['C8'], hp: 10 });
    s = act(s, take(0, 'drink')).state;
    s = act(s, take(1, 'drink')).state;
    assert.equal(s.log[1].wasted, true);
    assert.equal(s.log[1].heal, 0);
    s = act(s, take(2, 'weapon')).state;
    assert.equal(s.log[2].last, 'C8');
    assert.equal(s.log[2].weapon, 'D9');
    // room cleared -> new room dealt: C2 left + D7 S5 S9
    const slotOf = (id) => s.room.findIndex((x) => x && x.id === id);
    s = act(s, take(slotOf('S5'), 'barehanded')).state;
    assert.deepEqual({ act: s.log[3].act, dmg: s.log[3].dmg, room: s.log[3].room, nerve: s.log[3].nerve }, { act: 'barehanded', dmg: 5, room: 2, nerve: 2 });
    s = act(s, take(slotOf('D7'), 'equip')).state;
    assert.deepEqual(s.log[4].dropped, { weapon: 'D9', slain: ['C8', 'C3'] });
  });

  test('flee entries record the cards fled; lethal fights are logged', () => {
    let s = mk({ room: ['C10', 'S11', 'H2', 'D3'], deck: ['S14', 'C13', 'S12', 'C11'], hp: 9, nerve: 4 });
    s = act(s, { type: 'flee' }).state;
    assert.deepEqual(s.log[0], { room: 1, act: 'flee', cards: ['C10', 'S11', 'H2', 'D3'], hp0: 9, hp: 9, nerve: 4 });
    s = act(s, take(s.room.findIndex((x) => x.id === 'S14'), 'barehanded')).state;
    assert.equal(s.status, 'lost');
    assert.equal(s.log[1].lethal, true);
    assert.equal(s.log[1].hp, 0);
  });

  test('act() never mutates the input log; old saves without a log start one', () => {
    const s0 = mk({ room: ['C2', 'C3', 'H4', 'D5'], deck: ['S2', 'S3'] });
    delete s0.log;
    const s1 = act(s0, take(0, 'barehanded')).state;
    assert.equal(s0.log, undefined);
    assert.equal(s1.log.length, 1);
    const s2 = act(s1, take(1, 'barehanded')).state;
    assert.equal(s1.log.length, 1);
    assert.equal(s2.log.length, 2);
  });

  test('every fixture logs one entry per action and stays plain JSON', () => {
    for (const run of RUNS) {
      const s = play(run);
      assert.equal(s.status, 'won', run.seed);
      assert.equal(s.log.length, run.actions.length);
      assert.equal(s.log.filter((e) => e.act !== 'flee').length, 44);
      assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    }
  });
});

suite('story', () => {
  const stories = RUNS.map((run) => ({ run, state: play(run), story: buildStory(play(run), { score: 1 }) }));

  test('every fixture gets an epithet, 3+ highlights, a full trail and a crest', () => {
    for (const { run, state, story } of stories) {
      const tag = `${run.seed}/${run.style}`;
      assert.match(story.epithet.title, /^THE [A-Z’' -]+$/, tag);
      assert.ok(story.epithet.reason.length > 10, tag);
      assert.ok(story.highlights.length >= 3 && story.highlights.length <= 5, tag);
      assert.equal(story.partial, false, tag);
      const steps = story.trail.flatMap((g) => g.steps);
      assert.equal(steps.length, state.log.length, tag);
      assert.deepEqual(steps.map((x) => x.i), state.log.map((_, i) => i), tag);
      assert.equal(steps[steps.length - 1].hp, state.hp, tag);
      for (const g of story.trail) assert.ok(g.steps.every((x) => x.room === g.room), tag);
      // highlights: chronological, distinct, each pointing at a real step, ending on the last card
      const idx = story.highlights.map((h) => h.i);
      assert.deepEqual(idx, [...idx].sort((a, b) => a - b), tag);
      assert.equal(new Set(idx).size, idx.length, tag);
      assert.equal(story.highlights[story.highlights.length - 1].kind, 'last', tag);
      for (const h of story.highlights) {
        assert.ok(h.text && h.tag && h.cards.length >= 1, tag);
        assert.equal(steps.find((x) => x.i === h.i).hl, h.n, tag);
      }
      const cr = story.crest;
      assert.ok(['buckler', 'heater', 'tower', 'pennant', 'kite'].includes(cr.shape), tag);
      assert.equal(cr.gilt, state.stats.roomsFled === 0, tag);
      assert.equal(cr.notches, Math.min(6, state.stats.roomsFled), tag);
      assert.equal(cr.drips, Math.min(4, state.stats.potionsWasted), tag);
      assert.ok(cr.legend.length >= 7, tag);
      const L = crestLayers(cr);
      assert.ok(L.layers.some((l) => l.name === 'shield') && L.layers.some((l) => l.name === 'charge'), tag);
      for (const l of L.layers) { assert.equal(l.rows.length, CREST_H); assert.ok(l.rows.every((r) => r.length === CREST_W)); }
      assert.ok(story.recap.length >= 5, tag);
      assert.deepEqual(JSON.parse(JSON.stringify(story)), story, tag);
    }
  });

  test('epithets read the run correctly', () => {
    const byStyle = (seed, style) => stories.find((x) => x.run.seed === seed && x.run.style === style).story;
    assert.match(byStyle('SOLVE5', 'careful').epithet.title, /STONEWALL|UNFLINCHING/); // never fled
    assert.match(byStyle('SOLVE0', 'skittish').epithet.title, /ESCAPE ARTIST|RESTLESS/); // fled six rooms
    assert.match(byStyle('SOLVE3', 'brawler').epithet.title, /GIANT/); // took an Ace bare-handed
  });

  test('different playstyles get different names and crests; same run, same story', () => {
    const titles = new Set(stories.map((x) => x.story.epithet.title));
    assert.ok(titles.size >= 8, `only ${titles.size} distinct epithets`);
    const bitmaps = new Set(stories.map((x) => crestRows(x.story.crest).rows.join('|') + JSON.stringify(crestRows(x.story.crest).colors)));
    assert.ok(bitmaps.size >= 12, `only ${bitmaps.size} distinct crests`);
    // runs with different epithets on the same seed never share a crest
    for (const a of stories) for (const b of stories) {
      if (a.run.seed === b.run.seed && a.story.epithet.title !== b.story.epithet.title) {
        assert.notDeepEqual(crestRows(a.story.crest).rows, crestRows(b.story.crest).rows, `${a.run.style} vs ${b.run.style} on ${a.run.seed}`);
      }
    }
    const again = buildStory(play(RUNS[3]), { score: 1 });
    assert.deepEqual(again, stories[3].story);
  });

  test('no log (old save) still yields a valid, smaller story', () => {
    const s = play(RUNS[0]);
    delete s.log;
    const st = buildStory(s);
    assert.equal(st.partial, true);
    assert.match(st.epithet.title, /^THE /);
    assert.deepEqual(st.trail, []);
    assert.deepEqual(st.highlights, []);
    assert.ok(st.crest && st.crest.shape);
    assert.doesNotThrow(() => crestLayers(st.crest));
  });

  test('a log that starts mid-run yields a partial story from where it starts', () => {
    const run = RUNS[8];
    const s = play(run, run.actions.length, { dropLogAt: 30 });
    assert.equal(s.status, 'won');
    const st = buildStory(s);
    assert.equal(st.partial, true);
    const steps = st.trail.flatMap((g) => g.steps);
    assert.equal(steps.length, run.actions.length - 30);
    assert.ok(st.highlights.length >= 1);
    assert.equal(st.hpStart, s.log[0].hp0);
  });

  test('never throws on junk', () => {
    for (const junk of [null, undefined, {}, { log: 'x' }, { log: [null, 5, { act: 'take' }, { act: 'weapon', card: 'Z9' }, { act: 'flee' }] }, { ...play(RUNS[1]), log: [{ act: 'barehanded', card: 'C9' }] }]) {
      const st = buildStory(junk);
      assert.match(st.epithet.title, /^THE /);
      assert.ok(Array.isArray(st.highlights) && Array.isArray(st.trail));
      assert.doesNotThrow(() => crestLayers(st.crest));
    }
  });
});
