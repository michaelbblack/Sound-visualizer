import { test, describe as suite } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, describe, getActions, canFlee, summary, MAX_HP } from '../public/js/engine.js';

// ---------- helpers ----------
const TYPE = { C: 'monster', S: 'monster', D: 'weapon', H: 'potion' };
const c = (id) => ({ id, suit: id[0], rank: Number(id.slice(1)), type: TYPE[id[0]] });
const cs = (...ids) => ids.map(c);

// Hand-built state. room: array of ids/null (padded to 4).
function mk({ room = [], deck = [], weapon = null, slain = [], discard = [], ...rest } = {}) {
  const r = room.map((x) => (x ? c(x) : null));
  while (r.length < 4) r.push(null);
  return {
    version: 1, seed: 'TEST', rng: 12345, status: 'playing', hp: 20, maxHp: 20,
    deck: cs(...deck), room: r, weapon: weapon && c(weapon), slain: cs(...slain), discard: cs(...discard),
    roomNumber: 1, takenThisRoom: 0, potionUsedThisRoom: false, fledLastRoom: false, loot: 0, nerve: 1,
    stats: { slain: 0, barehanded: 0, damageTaken: 0, healed: 0, potionsWasted: 0, roomsCleared: 0, roomsFled: 0, weaponsEquipped: 0 },
    ...rest,
  };
}
const take = (slot, mode) => ({ type: 'take', slot, mode });
const types = (events) => events.map((e) => e.type);
const allCards = (s) => [...s.deck, ...s.room.filter(Boolean), ...(s.weapon ? [s.weapon] : []), ...s.slain, ...s.discard];

// ---------- deck & determinism ----------
suite('deck', () => {
  test('44 cards with correct suits, ranks and types', () => {
    const { state } = newGame('ABC123');
    const cards = allCards(state);
    assert.equal(cards.length, 44);
    assert.equal(new Set(cards.map((x) => x.id)).size, 44);
    const by = (suit) => cards.filter((x) => x.suit === suit).map((x) => x.rank).sort((a, b) => a - b);
    const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    assert.deepEqual(by('C'), range(2, 14));
    assert.deepEqual(by('S'), range(2, 14));
    assert.deepEqual(by('D'), range(2, 10));
    assert.deepEqual(by('H'), range(2, 10));
    for (const x of cards) {
      assert.equal(x.id, x.suit + x.rank);
      assert.equal(x.type, TYPE[x.suit]);
    }
  });

  test('newGame deals 4 cards and emits a deal event', () => {
    const { state, events } = newGame('ABC123');
    assert.equal(state.room.filter(Boolean).length, 4);
    assert.equal(state.deck.length, 40);
    assert.equal(state.roomNumber, 1);
    assert.equal(state.status, 'playing');
    assert.equal(state.hp, 20);
    assert.equal(state.maxHp, MAX_HP);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'deal');
    assert.equal(events[0].deckCount, 40);
    assert.deepEqual(events[0].cards.map((x) => x.slot), [0, 1, 2, 3]);
    assert.deepEqual(events[0].cards.map((x) => x.card), state.room);
  });

  test('same seed -> identical deal; different seeds differ', () => {
    assert.deepEqual(newGame('SEED01'), newGame('SEED01'));
    assert.notDeepEqual(newGame('SEED01').state.deck, newGame('SEED02').state.deck);
  });

  test('no seed -> random 6-char A-Z0-9 seed', () => {
    const a = newGame().state.seed;
    assert.match(a, /^[A-Z0-9]{6}$/);
    const seeds = new Set(Array.from({ length: 20 }, () => newGame().state.seed));
    assert.ok(seeds.size > 1);
  });

  test('act is deterministic: same state + action -> same result', () => {
    const { state } = newGame('DET001');
    const a = getActions(state)[0];
    assert.deepEqual(act(state, a), act(state, a));
  });
});

// ---------- taking cards ----------
suite('weapons', () => {
  test('equip sets weapon, emits equip event, counts stat', () => {
    const s = mk({ room: ['D5', 'S9', 'H3', 'C4'], deck: ['C2'] });
    const r = act(s, take(0, 'equip'));
    assert.equal(r.state.weapon.id, 'D5');
    assert.equal(r.state.room[0], null);
    assert.equal(r.state.stats.weaponsEquipped, 1);
    assert.deepEqual(r.events[0], { type: 'equip', slot: 0, card: c('D5'), dropped: { weapon: null, slain: [] } });
  });

  test('equipping drops old weapon and slain stack to discard', () => {
    const s = mk({ room: ['D7', 'S9', 'H3', null], deck: ['C2'], weapon: 'D4', slain: ['S9', 'C5'] });
    s.takenThisRoom = 1;
    const r = act(s, take(0, 'equip'));
    assert.equal(r.state.weapon.id, 'D7');
    assert.deepEqual(r.state.slain, []);
    assert.deepEqual(r.state.discard.map((x) => x.id).sort(), ['C5', 'D4', 'S9']);
    assert.deepEqual(r.events[0].dropped, { weapon: c('D4'), slain: cs('S9', 'C5') });
  });

  test('weapon vs monster: damage = max(0, monster - weapon), stacks on weapon', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], weapon: 'D5' });
    const r = act(s, take(0, 'weapon'));
    assert.equal(r.state.hp, 16);
    assert.deepEqual(r.state.slain.map((x) => x.id), ['S9']);
    assert.deepEqual(r.state.discard, []);
    const fight = r.events[0];
    assert.deepEqual(fight, { type: 'fight', slot: 0, card: c('S9'), mode: 'weapon', weapon: c('D5'), damage: 4, hp: 16 });
    assert.equal(r.state.stats.damageTaken, 4);
  });

  test('weapon at damage 0: monster value <= weapon deals 0 and is still stacked', () => {
    const s = mk({ room: ['S3', 'H3', 'C4', 'C2'], deck: ['C3'], weapon: 'D8' });
    const r = act(s, take(0, 'weapon'));
    assert.equal(r.state.hp, 20);
    assert.equal(r.events[0].damage, 0);
    assert.equal(r.state.slain.length, 1);
  });

  test('weapon must hit strictly lower than last slain', () => {
    const base = mk({ room: ['S6', 'C5', 'C7', 'H2'], deck: ['C3'], weapon: 'D3', slain: ['S6'] });
    const keys = (st) => getActions(st).filter((a) => a.mode === 'weapon').map((a) => a.slot);
    assert.deepEqual(keys(base), [1]); // only C5 (< 6); S6 equal and C7 higher are refused
    assert.throws(() => act(base, take(0, 'weapon')), /strictly/);
    assert.throws(() => act(base, take(2, 'weapon')), /strictly/);
    const r = act(base, take(1, 'weapon'));
    assert.deepEqual(r.state.slain.map((x) => x.id), ['S6', 'C5']);
    // barehanded is always allowed
    assert.doesNotThrow(() => act(base, take(2, 'barehanded')));
  });

  test('weapon with nothing slain can hit any monster; no weapon -> no weapon mode', () => {
    const s = mk({ room: ['S14', 'H3', 'C4', 'C2'], deck: ['C3'], weapon: 'D2' });
    assert.ok(getActions(s).some((a) => a.slot === 0 && a.mode === 'weapon'));
    const none = mk({ room: ['S14', 'H3', 'C4', 'C2'], deck: ['C3'] });
    assert.ok(!getActions(none).some((a) => a.mode === 'weapon'));
    assert.throws(() => act(none, take(0, 'weapon')), /No weapon/);
  });

  test('barehanded: full damage, monster to discard', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], weapon: 'D5' });
    const r = act(s, take(0, 'barehanded'));
    assert.equal(r.state.hp, 11);
    assert.deepEqual(r.state.discard.map((x) => x.id), ['S9']);
    assert.deepEqual(r.state.slain, []);
    assert.equal(r.events[0].mode, 'barehanded');
    assert.equal(r.events[0].weapon, null);
    assert.equal(r.state.stats.barehanded, 1);
    assert.equal(r.state.stats.slain, 1);
  });
});

suite('potions', () => {
  test('heals by value, capped at 20', () => {
    let r = act(mk({ room: ['H7', 'S9', 'C4', 'C2'], deck: ['C3'], hp: 10 }), take(0, 'drink'));
    assert.equal(r.state.hp, 17);
    assert.deepEqual(r.events[0], { type: 'drink', slot: 0, card: c('H7'), healed: 7, wasted: false, hp: 17 });
    r = act(mk({ room: ['H7', 'S9', 'C4', 'C2'], deck: ['C3'], hp: 18 }), take(0, 'drink'));
    assert.equal(r.state.hp, 20);
    assert.equal(r.events[0].healed, 2);
    assert.equal(r.state.stats.healed, 2);
    assert.equal(r.state.discard.length, 1);
  });

  test('only the first potion per room heals; later ones are wasted', () => {
    let s = mk({ room: ['H7', 'H5', 'C4', 'C2'], deck: ['C3', 'C5'], hp: 5 });
    s = act(s, take(0, 'drink')).state;
    assert.equal(s.hp, 12);
    const r = act(s, take(1, 'drink'));
    assert.equal(r.state.hp, 12);
    assert.equal(r.events[0].wasted, true);
    assert.equal(r.events[0].healed, 0);
    assert.equal(r.state.stats.potionsWasted, 1);
    assert.equal(r.state.discard.length, 2);
  });

  test('potion limit resets when a new room is dealt', () => {
    let s = mk({ room: ['H7', 'C4', 'C2', 'C5'], deck: ['H3', 'C3', 'C6'], hp: 5 });
    s = act(s, take(0, 'drink')).state;
    assert.equal(s.potionUsedThisRoom, true);
    s = act(s, take(1, 'barehanded')).state;
    s = act(s, take(2, 'barehanded')).state; // one card left -> refill
    assert.equal(s.potionUsedThisRoom, false);
    assert.equal(s.roomNumber, 2);
    const slot = s.room.findIndex((x) => x && x.id === 'H3');
    const r = act(s, take(slot, 'drink'));
    assert.equal(r.events[0].wasted, false);
  });

  test('describe flags wasted potion', () => {
    const s = mk({ room: ['H5', 'C4', 'C2', 'C5'], deck: ['C3'], potionUsedThisRoom: true, takenThisRoom: 1, hp: 5 });
    assert.deepEqual(describe(s, take(0, 'drink')), { hpDelta: 0, lethal: false, wasted: true, lootGain: 0, dropsWeapon: false });
  });

  test('wrong mode for card type throws', () => {
    const s = mk({ room: ['H5', 'D4', 'C2', 'C5'], deck: ['C3'] });
    assert.throws(() => act(s, take(0, 'equip')), /Cannot equip/);
    assert.throws(() => act(s, take(1, 'drink')), /Cannot drink/);
    assert.throws(() => act(s, take(2, 'drink')), /Cannot drink a monster/);
  });
});

// ---------- rooms ----------
suite('rooms', () => {
  test('refill: carried card keeps its slot, empty slots refilled from deck top', () => {
    let s = mk({ room: ['C2', 'C3', 'C4', 'S5'], deck: ['H2', 'H3', 'H4', 'H5', 'H6'] });
    s = act(s, take(0, 'barehanded')).state;
    s = act(s, take(1, 'barehanded')).state;
    const r = act(s, take(3, 'barehanded')); // carried: C4 in slot 2
    assert.equal(r.state.room[2].id, 'C4');
    assert.deepEqual(r.state.room.map((x) => x.id), ['H2', 'H3', 'C4', 'H4']);
    assert.deepEqual(r.state.deck.map((x) => x.id), ['H5', 'H6']);
    assert.equal(r.state.roomNumber, 2);
    assert.equal(r.state.takenThisRoom, 0);
    const deal = r.events.at(-1);
    assert.deepEqual(deal.cards.map((x) => x.slot), [0, 1, 3]);
    assert.equal(deal.deckCount, 2);
    assert.equal(deal.roomNumber, 2);
  });

  test('refill with a partial deck deals only what is available', () => {
    let s = mk({ room: ['H2', 'H3', 'H4', 'C5'], deck: ['C2', 'C3'] });
    s = act(s, take(0, 'drink')).state;
    s = act(s, take(1, 'drink')).state;
    const r = act(s, take(2, 'drink'));
    assert.deepEqual(r.state.room.map((x) => x && x.id), ['C2', 'C3', null, 'C5']);
    assert.equal(r.state.deck.length, 0);
    assert.equal(r.events.at(-1).cards.length, 2);
  });

  test('room is not refilled while 2+ cards remain', () => {
    const s = mk({ room: ['H2', 'H3', 'H4', 'C5'], deck: ['C2'] });
    const r = act(s, take(0, 'drink'));
    assert.equal(r.state.roomNumber, 1);
    assert.deepEqual(types(r.events), ['drink']);
  });

  test('deck empty: take every card left, no refill, win on last card', () => {
    let s = mk({ room: ['H2', 'D3', null, null], deck: [], hp: 10 });
    let r = act(s, take(1, 'equip'));
    assert.deepEqual(types(r.events), ['equip']);
    assert.equal(r.state.status, 'playing');
    assert.equal(r.state.roomNumber, 1);
    r = act(r.state, take(0, 'drink'));
    assert.deepEqual(types(r.events), ['drink', 'end']);
    assert.equal(r.state.status, 'won');
  });
});

// ---------- flee ----------
suite('flee', () => {
  const fresh = () => mk({ room: ['C2', 'C3', 'C4', 'S5'], deck: ['H2', 'H3', 'H4', 'H5', 'H6'] });

  test('flee works on a fresh full room', () => {
    assert.equal(canFlee(fresh()), true);
    assert.ok(getActions(fresh()).some((a) => a.type === 'flee'));
  });

  test('cannot flee when a card was taken', () => {
    const s = fresh();
    s.takenThisRoom = 1; // room still holds 4 cards (e.g. carried card + refill)
    assert.equal(canFlee(s), false);
    assert.throws(() => act(s, { type: 'flee' }), /already taken/);
    // taking a card in the normal way also closes the flee option
    assert.equal(canFlee(act(fresh(), take(0, 'barehanded')).state), false);
  });

  test('cannot flee when room holds fewer than 4 cards', () => {
    const s = fresh();
    s.room[3] = null;
    assert.equal(canFlee(s), false);
    assert.throws(() => act(s, { type: 'flee' }), /4 cards/);
  });

  test('cannot flee when the previous room was fled', () => {
    const s = fresh();
    s.fledLastRoom = true;
    assert.equal(canFlee(s), false);
    assert.throws(() => act(s, { type: 'flee' }), /previous room/);
  });

  test('cannot flee when the deck is empty', () => {
    const s = fresh();
    s.deck = [];
    assert.equal(canFlee(s), false);
    assert.throws(() => act(s, { type: 'flee' }), /deck is empty/);
  });

  test('cannot flee when game is over', () => {
    const s = fresh();
    s.status = 'lost';
    assert.equal(canFlee(s), false);
    assert.throws(() => act(s, { type: 'flee' }), /over/);
  });

  test('fled cards go to the bottom of the deck, 4 new cards dealt', () => {
    const s = fresh();
    const r = act(s, { type: 'flee' });
    assert.deepEqual(r.state.room.map((x) => x.id), ['H2', 'H3', 'H4', 'H5']);
    assert.equal(r.state.deck.length, 5);
    assert.deepEqual(r.state.deck.slice(0, 1).map((x) => x.id), ['H6']);
    assert.deepEqual(r.state.deck.slice(1).map((x) => x.id).sort(), ['C2', 'C3', 'C4', 'S5']);
    assert.equal(r.state.roomNumber, 2);
    assert.equal(r.state.fledLastRoom, true);
    assert.equal(r.state.stats.roomsFled, 1);
    assert.equal(allCards(r.state).length, 9);
  });

  test('flee shuffle is seeded (deterministic) and can reorder', () => {
    const a = act(fresh(), { type: 'flee' }).state.deck.map((x) => x.id).join();
    assert.equal(a, act(fresh(), { type: 'flee' }).state.deck.map((x) => x.id).join());
    const orders = new Set();
    for (let rng = 0; rng < 30; rng++) {
      const s = fresh();
      s.rng = rng;
      orders.add(act(s, { type: 'flee' }).state.deck.slice(1).map((x) => x.id).join());
    }
    assert.ok(orders.size > 1);
  });

  test('no flee twice in a row; allowed again after clearing a room', () => {
    let s = act(fresh(), { type: 'flee' }).state;
    assert.equal(canFlee(s), false);
    // clear the room: take 3 of the 4 cards -> refill
    s.deck.push(...cs('H7', 'H8'));
    s = act(s, take(0, 'drink')).state;
    s = act(s, take(1, 'drink')).state;
    s = act(s, take(2, 'drink')).state;
    assert.equal(s.fledLastRoom, false);
    assert.equal(s.room.filter(Boolean).length, 4);
    assert.equal(canFlee(s), true);
  });

  test('flee events: flee, nerve (only if nerve > 1), deal', () => {
    let r = act(fresh(), { type: 'flee' });
    assert.deepEqual(types(r.events), ['flee', 'deal']);
    assert.deepEqual(r.events[0].cards.map((x) => x.card.id), ['C2', 'C3', 'C4', 'S5']);
    assert.equal(r.events[0].roomNumber, 1);
    assert.equal(r.events[1].roomNumber, 2);

    const s = fresh();
    s.nerve = 4;
    r = act(s, { type: 'flee' });
    assert.deepEqual(types(r.events), ['flee', 'nerve', 'deal']);
    assert.deepEqual(r.events[1], { type: 'nerve', from: 4, to: 1, reason: 'fled' });
    assert.equal(r.state.nerve, 1);
  });

  test('describe(flee) reports nerveLost', () => {
    const s = fresh();
    assert.deepEqual(describe(s, { type: 'flee' }), { hpDelta: 0, lethal: false, wasted: false, lootGain: 0, dropsWeapon: false, nerveLost: false });
    s.nerve = 3;
    assert.equal(describe(s, { type: 'flee' }).nerveLost, true);
  });
});

// ---------- scoring ----------
suite('scoring', () => {
  test('weapon kill: loot = value x nerve', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], weapon: 'D5', nerve: 3 });
    const r = act(s, take(0, 'weapon'));
    assert.equal(r.state.loot, 27);
    assert.deepEqual(r.events[1], { type: 'loot', base: 9, nerve: 3, gain: 27, loot: 27 });
  });

  test('barehanded kill: loot = 2 x value x nerve', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], nerve: 2 });
    const r = act(s, take(0, 'barehanded'));
    assert.equal(r.state.loot, 36);
    assert.deepEqual(r.events[1], { type: 'loot', base: 18, nerve: 2, gain: 36, loot: 36 });
  });

  test('nerve +1 per room cleared', () => {
    let s = mk({ room: ['H2', 'H3', 'H4', 'H5'], deck: ['H6', 'H7', 'H8', 'H9', 'H10', 'C2', 'C3'] });
    for (let i = 0; i < 3; i++) s = act(s, take(i, 'drink')).state;
    assert.equal(s.nerve, 2);
    assert.equal(s.stats.roomsCleared, 1);
    for (const slot of [0, 1, 2]) s = act(s, take(slot, 'drink')).state;
    assert.equal(s.nerve, 3);
  });

  test('loot is credited at the nerve held when the monster is slain', () => {
    // monster is the 3rd card taken -> loot at nerve 1, then nerve rises
    const s = mk({ room: ['C2', 'H3', 'H4', 'C5'], deck: ['C3', 'C4', 'C6'], takenThisRoom: 2 });
    s.room[1] = null; s.room[2] = null;
    const r = act(s, take(0, 'barehanded'));
    assert.deepEqual(types(r.events), ['fight', 'loot', 'roomCleared', 'nerve', 'deal']);
    assert.equal(r.events[1].gain, 4);
    assert.equal(r.state.nerve, 2);
  });

  test('no loot for the lethal monster', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], hp: 9, loot: 10 });
    const r = act(s, take(0, 'barehanded'));
    assert.equal(r.state.status, 'lost');
    assert.equal(r.state.hp, 0);
    assert.equal(r.state.loot, 10);
    assert.deepEqual(types(r.events), ['fight', 'end']);
    assert.equal(r.events[0].hp, 0);
    assert.equal(r.events[1].bonus, 0);
    assert.equal(r.events[1].finalScore, 10);
  });

  test('win: bonus = hp x 25, finalScore = loot + bonus; classic = hp', () => {
    const s = mk({ room: ['C4', null, null, null], deck: [], hp: 12, loot: 100, weapon: 'D6' });
    const r = act(s, take(0, 'weapon'));
    assert.equal(r.state.status, 'won');
    assert.deepEqual(types(r.events), ['fight', 'loot', 'end']);
    const end = r.events.at(-1);
    assert.equal(end.result, 'won');
    assert.equal(end.loot, 104);
    assert.equal(end.bonus, 300);
    assert.equal(end.finalScore, 404);
    assert.equal(end.classicScore, 12);
    assert.deepEqual(end.stats, r.state.stats);
  });

  test('classicScore on win: + potion value if final card is a potion taken at full HP', () => {
    let r = act(mk({ room: ['H7', null, null, null], deck: [] }), take(0, 'drink'));
    assert.equal(r.events.at(-1).classicScore, 27);
    r = act(mk({ room: ['H7', null, null, null], deck: [], hp: 18 }), take(0, 'drink'));
    assert.equal(r.events.at(-1).classicScore, 20); // not at full HP -> no bonus
    r = act(mk({ room: ['D7', null, null, null], deck: [] }), take(0, 'equip'));
    assert.equal(r.events.at(-1).classicScore, 20); // final card not a potion
  });

  test('classicScore on loss: minus value of every monster left in deck and room', () => {
    const s = mk({ room: ['S9', 'S5', 'H3', 'D4'], deck: ['C10', 'H5', 'C2', 'D8'], hp: 5 });
    const r = act(s, take(0, 'barehanded'));
    const end = r.events.at(-1);
    assert.equal(end.result, 'lost');
    assert.equal(end.classicScore, -(5 + 10 + 2));
  });

  test('stats track everything', () => {
    let s = mk({ room: ['D5', 'S9', 'H3', 'C4'], deck: ['C3', 'C2', 'H9'], hp: 10 });
    s = act(s, take(0, 'equip')).state;
    s = act(s, take(1, 'weapon')).state; // 4 dmg
    s = act(s, take(2, 'drink')).state; // +3
    const r = act(s, take(3, 'barehanded')); // 4 dmg -> refill
    assert.deepEqual(r.state.stats, { slain: 2, barehanded: 1, damageTaken: 8, healed: 3, potionsWasted: 0, roomsCleared: 1, roomsFled: 0, weaponsEquipped: 1 });
  });
});

// ---------- events & describe ----------
suite('events', () => {
  test('lethal monster that is also the last card: fight, end', () => {
    const s = mk({ room: ['S9', null, null, null], deck: [], hp: 3 });
    assert.deepEqual(types(act(s, take(0, 'barehanded')).events), ['fight', 'end']);
  });

  test('equip as last card: equip, end', () => {
    const r = act(mk({ room: ['D9', null, null, null], deck: [] }), take(0, 'equip'));
    assert.deepEqual(types(r.events), ['equip', 'end']);
  });

  test('killing blow exactly to 0 hp is lethal', () => {
    const s = mk({ room: ['S9', 'H3', 'C4', 'C2'], deck: ['C3'], hp: 9 });
    assert.equal(act(s, take(0, 'barehanded')).state.status, 'lost');
    assert.equal(describe(s, take(0, 'barehanded')).lethal, true);
  });

  test('taking a potion at the end of a cleared room: drink, roomCleared, nerve, deal', () => {
    const s = mk({ room: ['H5', 'C2', null, null], deck: ['C3', 'C4', 'C5'] });
    s.room[1] = null;
    s.room[2] = c('C2');
    s.room[0] = c('H5');
    const r = act(s, take(0, 'drink'));
    assert.deepEqual(types(r.events), ['drink', 'roomCleared', 'nerve', 'deal']);
    assert.deepEqual(r.events[1], { type: 'roomCleared', roomNumber: 1 });
    assert.deepEqual(r.events[2], { type: 'nerve', from: 1, to: 2, reason: 'roomCleared' });
  });

  test('illegal actions throw', () => {
    const s = mk({ room: ['S9', null, 'H3', 'C4'], deck: ['C3'] });
    assert.throws(() => act(s, take(1, 'barehanded')), /empty/);
    assert.throws(() => act(s, take(7, 'barehanded')), /Invalid slot/);
    assert.throws(() => act(s, { type: 'dance' }), /Unknown action/);
    assert.throws(() => act(s, null), /object/);
    assert.throws(() => act({ ...s, status: 'won' }, take(0, 'barehanded')), /over/);
    assert.throws(() => describe(s, take(1, 'barehanded')), /empty/);
  });

  test('getActions empty when not playing', () => {
    assert.deepEqual(getActions({ ...mk({ room: ['S9'] }), status: 'lost' }), []);
    assert.deepEqual(getActions({ ...mk({ room: ['S9'] }), status: 'won' }), []);
  });

  test('describe agrees with act for every legal action', () => {
    const states = [
      mk({ room: ['S9', 'H8', 'D5', 'C4'], deck: ['C3'], hp: 7, nerve: 3 }),
      mk({ room: ['S9', 'H8', 'D5', 'C4'], deck: ['C3'], hp: 4, nerve: 2, weapon: 'D6', slain: ['S9'] }),
      mk({ room: ['H8', 'H2', 'D5', 'C4'], deck: ['C3'], hp: 15, weapon: 'D3', potionUsedThisRoom: true, takenThisRoom: 1 }),
      mk({ room: ['S12', 'H8', 'D5', 'C4'], deck: ['C3'], hp: 12, weapon: 'D3', nerve: 5 }),
    ];
    for (const s of states) {
      for (const a of getActions(s)) {
        const p = describe(s, a);
        const r = act(s, a);
        if (a.type === 'flee') continue;
        assert.equal(r.state.hp - s.hp, Math.max(p.hpDelta, -s.hp), JSON.stringify(a)); // hp clamps at 0
        assert.equal(r.state.status === 'lost', p.lethal);
        assert.equal(r.state.loot - s.loot, p.lootGain);
        assert.equal(r.events.some((e) => e.type === 'drink' && e.wasted), p.wasted);
        assert.equal(r.events.some((e) => e.type === 'equip' && (e.dropped.weapon !== null)), p.dropsWeapon);
      }
    }
  });

  test('describe examples', () => {
    const s = mk({ room: ['D5', 'S9', 'H3', 'C4'], deck: ['C3'], weapon: 'D2', nerve: 2 });
    assert.deepEqual(describe(s, take(0, 'equip')), { hpDelta: 0, lethal: false, wasted: false, lootGain: 0, dropsWeapon: true });
    assert.deepEqual(describe(s, take(1, 'weapon')), { hpDelta: -7, lethal: false, wasted: false, lootGain: 18, dropsWeapon: false });
    assert.deepEqual(describe(s, take(1, 'barehanded')), { hpDelta: -9, lethal: false, wasted: false, lootGain: 36, dropsWeapon: false });
    assert.equal(describe(s, take(2, 'drink')).hpDelta, 0); // at full hp
  });

  test('summary', () => {
    const { state } = newGame('SUM001');
    const sm = summary(state);
    assert.equal(sm.deckCount, 40);
    assert.equal(sm.roomCount, 4);
    assert.equal(sm.cardsLeft, 44);
    assert.equal(sm.progress, 0);
    assert.equal(sm.monstersLeft, 26);
    assert.equal(sm.monsterStrengthLeft, 208); // 2..14 sums to 104, two suits
    const s = mk({ room: ['S9', 'H3', null, null], deck: ['C3', 'D2'] });
    const m = summary(s);
    assert.deepEqual([m.cardsLeft, m.monstersLeft, m.monsterStrengthLeft], [4, 2, 12]);
    assert.equal(m.progress, 1 - 4 / 44);
  });
});

// ---------- immutability ----------
suite('immutability', () => {
  test('act and describe never mutate their input', () => {
    const { state } = newGame('IMMUT1');
    const frozen = JSON.stringify(state);
    const deepFreeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };
    const s = deepFreeze(JSON.parse(frozen));
    for (const a of getActions(s)) {
      describe(s, a);
      act(s, a);
    }
    assert.equal(JSON.stringify(s), frozen);
    assert.equal(JSON.stringify(state), frozen);
  });

  test('returned state does not share references with input', () => {
    const s = mk({ room: ['D5', 'S9', 'H3', 'C4'], deck: ['C3', 'C2'] });
    const r = act(s, take(0, 'equip'));
    r.state.deck.push(c('H9'));
    r.state.room[1].rank = 99;
    assert.equal(s.deck.length, 2);
    assert.equal(s.room[1].rank, 9);
  });
});

// ---------- fuzz ----------
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

suite('fuzz', () => {
  test('3000 random games keep all invariants', () => {
    const rnd = prng(2024);
    const results = { won: 0, lost: 0 };
    let fledGames = 0;
    for (let g = 0; g < 3000; g++) {
      let { state } = newGame(`FUZZ${g}`);
      let total = 44;
      if (g % 2) { // shortened dungeon (card conservation still checked) so wins are reachable
        total = 6 + Math.floor(rnd() * 14);
        const keep = allCards(state).slice(0, total);
        state.room = keep.slice(0, 4);
        state.deck = keep.slice(4);
      }
      let steps = 0;
      let fled = false;
      while (true) {
        // invariants
        const cards = allCards(state);
        assert.equal(cards.length, total);
        assert.equal(new Set(cards.map((x) => x.id)).size, total);
        assert.ok(state.hp >= 0 && state.hp <= 20);
        assert.equal(state.room.length, 4);
        assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
        const actions = getActions(state);
        if (state.status === 'playing') assert.ok(actions.length > 0, 'no actions while playing');
        else { assert.equal(actions.length, 0); break; }
        // bias slightly towards non-flee actions so games progress
        const pool = actions.filter((a) => a.type !== 'flee');
        let a;
        if (g % 2 && rnd() > 0.05) { // half the games: a sensible player, so wins get exercised too
          const score = (x) => {
            const card = state.room[x.slot];
            return { equip: 100, drink: 90, weapon: 50 - card?.rank, barehanded: -card?.rank }[x.mode];
          };
          a = pool.reduce((best, x) => (score(x) > score(best) ? x : best));
        } else {
          const pick = rnd() < 0.1 || !pool.length ? actions : pool;
          a = pick[Math.floor(rnd() * pick.length)];
        }
        if (a.type === 'flee') fled = true;
        const r = act(state, a);
        const end = r.events.filter((e) => e.type === 'end');
        assert.equal(end.length, r.state.status === 'playing' ? 0 : 1);
        state = r.state;
        assert.ok(++steps < 500, 'game did not terminate');
      }
      results[state.status]++;
      if (fled) fledGames++;
    }
    console.log(JSON.stringify(results)); assert.ok(results.lost > 0 && results.won > 0);
    assert.ok(fledGames > 0);
  });
});
