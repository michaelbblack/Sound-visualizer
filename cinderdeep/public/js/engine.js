// Cinderdeep rules engine. Pure, deterministic, DOM-free; runs in Node and browsers.
// State is plain JSON. act() never mutates its input.

export const MAX_HP = 20;
const DECK_SIZE = 44;

// ---------- seeded PRNG (xmur3 -> mulberry32); state lives in state.rng ----------
function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

function rand(s) { // advances s.rng, returns float in [0,1)
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(s, arr) { // Fisher-Yates, in place
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomSeed() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// ---------- cards ----------
const TYPE = { C: 'monster', S: 'monster', D: 'weapon', H: 'potion' };

function makeCard(suit, rank) {
  return { id: suit + rank, suit, rank, type: TYPE[suit] };
}

function buildDeck() {
  const cards = [];
  for (const suit of ['C', 'S']) for (let r = 2; r <= 14; r++) cards.push(makeCard(suit, r));
  for (const suit of ['D', 'H']) for (let r = 2; r <= 10; r++) cards.push(makeCard(suit, r));
  return cards;
}

const clone = (x) => structuredClone(x);
const cardsIn = (room) => room.filter(Boolean);

// ---------- dealing ----------
function dealInto(s, events) { // fill empty room slots from the top of the deck
  const dealt = [];
  for (let slot = 0; slot < 4 && s.deck.length; slot++) {
    if (s.room[slot] === null) {
      const card = s.deck.shift();
      s.room[slot] = card;
      dealt.push({ slot, card });
    }
  }
  s.takenThisRoom = 0;
  s.potionUsedThisRoom = false;
  events.push({ type: 'deal', roomNumber: s.roomNumber, cards: dealt, deckCount: s.deck.length });
}

export function newGame(seed) {
  seed = seed === undefined || seed === null || seed === '' ? randomSeed() : String(seed);
  const s = {
    version: 1, seed, rng: hashSeed(seed), status: 'playing',
    hp: MAX_HP, maxHp: MAX_HP,
    deck: [], room: [null, null, null, null], weapon: null, slain: [], discard: [],
    roomNumber: 1, takenThisRoom: 0, potionUsedThisRoom: false, fledLastRoom: false,
    loot: 0, nerve: 1, log: [],
    stats: { slain: 0, barehanded: 0, damageTaken: 0, healed: 0, potionsWasted: 0,
             roomsCleared: 0, roomsFled: 0, weaponsEquipped: 0 },
  };
  s.deck = shuffle(s, buildDeck());
  const events = [];
  dealInto(s, events);
  return { state: s, events };
}

// ---------- queries ----------
export function canFlee(state) {
  return state.status === 'playing' &&
    cardsIn(state.room).length === 4 &&
    state.takenThisRoom === 0 &&
    !state.fledLastRoom &&
    state.deck.length > 0;
}

function weaponCanHit(state, card) {
  if (!state.weapon) return false;
  if (!state.slain.length) return true;
  return card.rank < state.slain[state.slain.length - 1].rank;
}

export function getActions(state) {
  if (state.status !== 'playing') return [];
  const out = [];
  state.room.forEach((card, slot) => {
    if (!card) return;
    if (card.type === 'weapon') out.push({ type: 'take', slot, mode: 'equip' });
    else if (card.type === 'potion') out.push({ type: 'take', slot, mode: 'drink' });
    else {
      if (weaponCanHit(state, card)) out.push({ type: 'take', slot, mode: 'weapon' });
      out.push({ type: 'take', slot, mode: 'barehanded' });
    }
  });
  if (canFlee(state)) out.push({ type: 'flee' });
  return out;
}

// Validate an action and work out its consequences without changing anything.
function plan(s, action) {
  if (s.status !== 'playing') throw new Error(`Game is over (${s.status})`);
  if (!action || typeof action !== 'object') throw new Error('Action must be an object');
  if (action.type === 'flee') {
    if (cardsIn(s.room).length !== 4) throw new Error('Cannot flee: room does not hold 4 cards');
    if (s.takenThisRoom > 0) throw new Error('Cannot flee: a card was already taken this room');
    if (s.fledLastRoom) throw new Error('Cannot flee: previous room was fled');
    if (!s.deck.length) throw new Error('Cannot flee: deck is empty');
    return { kind: 'flee' };
  }
  if (action.type !== 'take') throw new Error(`Unknown action type: ${action.type}`);
  const { slot, mode } = action;
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw new Error(`Invalid slot: ${slot}`);
  const card = s.room[slot];
  if (!card) throw new Error(`Slot ${slot} is empty`);
  const expected = { weapon: 'equip', potion: 'drink' }[card.type];
  const p = { kind: 'take', slot, mode, card, damage: 0, healed: 0, wasted: false, lethal: false, lootBase: 0 };
  if (card.type === 'monster') {
    if (mode !== 'weapon' && mode !== 'barehanded') throw new Error(`Cannot ${mode} a monster`);
    if (mode === 'weapon') {
      if (!s.weapon) throw new Error('No weapon equipped');
      if (!weaponCanHit(s, card)) throw new Error('Weapon cannot hit a monster that is not strictly weaker than the last one slain');
      p.damage = Math.max(0, card.rank - s.weapon.rank);
      p.lootBase = card.rank;
    } else {
      p.damage = card.rank;
      p.lootBase = card.rank * 2;
    }
    p.lethal = p.damage >= s.hp;
  } else {
    if (mode !== expected) throw new Error(`Cannot ${mode} a ${card.type} (use '${expected}')`);
    if (card.type === 'potion') {
      p.wasted = s.potionUsedThisRoom;
      p.healed = p.wasted ? 0 : Math.min(card.rank, s.maxHp - s.hp);
    }
  }
  return p;
}

export function describe(state, action) {
  const p = plan(state, action);
  if (p.kind === 'flee') {
    return { hpDelta: 0, lethal: false, wasted: false, lootGain: 0, dropsWeapon: false, nerveLost: state.nerve > 1 };
  }
  const isMonster = p.card.type === 'monster';
  return {
    hpDelta: isMonster ? 0 - p.damage : p.healed,
    lethal: p.lethal,
    wasted: p.wasted,
    lootGain: isMonster && !p.lethal ? p.lootBase * state.nerve : 0,
    dropsWeapon: p.card.type === 'weapon' && !!state.weapon,
  };
}

export function summary(state) {
  const left = [...state.deck, ...cardsIn(state.room)];
  const monsters = left.filter((c) => c.type === 'monster');
  return {
    deckCount: state.deck.length,
    roomCount: cardsIn(state.room).length,
    cardsLeft: left.length,
    monstersLeft: monsters.length,
    monsterStrengthLeft: monsters.reduce((a, c) => a + c.rank, 0),
    progress: 1 - left.length / DECK_SIZE,
  };
}

// ---------- run log ----------
// One compact, plain-JSON entry per action, enough to retell the run afterwards.
// Saves from before the log existed have none: logging simply starts from the next action.
function logEntry(s, entry) {
  if (!Array.isArray(s.log)) s.log = [];
  s.log.push(entry);
}

// ---------- applying actions ----------
function finish(s, events, result, potionBonus = 0) {
  s.status = result;
  const won = result === 'won';
  const bonus = won ? s.hp * 25 : 0;
  const classicScore = won
    ? s.hp + potionBonus
    : -[...s.deck, ...cardsIn(s.room)].filter((c) => c.type === 'monster').reduce((a, c) => a + c.rank, 0);
  events.push({
    type: 'end', result, loot: s.loot, bonus, finalScore: s.loot + bonus, classicScore, stats: clone(s.stats),
  });
}

export function act(state, action) {
  const p = plan(state, action);
  const s = clone(state);
  const events = [];

  if (p.kind === 'flee') {
    const fled = [];
    s.room.forEach((card, slot) => fled.push({ slot, card }));
    events.push({ type: 'flee', roomNumber: s.roomNumber, cards: fled });
    logEntry(s, { room: s.roomNumber, act: 'flee', cards: fled.map((f) => f.card.id), hp0: s.hp, hp: s.hp, nerve: s.nerve });
    s.deck.push(...shuffle(s, fled.map((f) => f.card)));
    s.room = [null, null, null, null];
    s.stats.roomsFled++;
    if (s.nerve > 1) {
      events.push({ type: 'nerve', from: s.nerve, to: 1, reason: 'fled' });
      s.nerve = 1;
    }
    s.roomNumber++;
    s.fledLastRoom = true;
    dealInto(s, events);
    return { state: s, events };
  }

  const { slot, card } = p;
  const hpBefore = s.hp;
  const entry = { room: s.roomNumber, act: card.type === 'monster' ? p.mode : card.type === 'weapon' ? 'equip' : 'drink',
    card: card.id, hp0: hpBefore, hp: hpBefore, nerve: s.nerve };
  s.room[slot] = null;
  s.takenThisRoom++;

  if (card.type === 'weapon') {
    const dropped = { weapon: s.weapon, slain: s.slain };
    if (s.weapon) s.discard.push(s.weapon);
    s.discard.push(...s.slain);
    if (dropped.weapon) entry.dropped = { weapon: dropped.weapon.id, slain: dropped.slain.map((c) => c.id) };
    s.weapon = card;
    s.slain = [];
    s.stats.weaponsEquipped++;
    events.push({ type: 'equip', slot, card, dropped });
  } else if (card.type === 'potion') {
    s.hp += p.healed;
    s.potionUsedThisRoom = true;
    s.discard.push(card);
    s.stats.healed += p.healed;
    if (p.wasted) s.stats.potionsWasted++;
    entry.hp = s.hp;
    entry.heal = p.healed;
    if (p.wasted) entry.wasted = true;
    events.push({ type: 'drink', slot, card, healed: p.healed, wasted: p.wasted, hp: s.hp });
  } else {
    const withWeapon = p.mode === 'weapon';
    s.hp = Math.max(0, s.hp - p.damage);
    s.stats.damageTaken += p.damage;
    events.push({ type: 'fight', slot, card, mode: p.mode, weapon: withWeapon ? s.weapon : null, damage: p.damage, hp: s.hp });
    entry.hp = s.hp;
    entry.dmg = p.damage;
    if (withWeapon) {
      entry.weapon = s.weapon.id;
      if (s.slain.length) entry.last = s.slain[s.slain.length - 1].id;
    }
    if (p.lethal) {
      entry.lethal = true;
      logEntry(s, entry);
      s.discard.push(card);
      finish(s, events, 'lost');
      return { state: s, events };
    }
    if (withWeapon) s.slain.push(card); else { s.discard.push(card); s.stats.barehanded++; }
    s.stats.slain++;
    const gain = p.lootBase * s.nerve;
    s.loot += gain;
    entry.loot = gain;
    events.push({ type: 'loot', base: p.lootBase, nerve: s.nerve, gain, loot: s.loot });
  }

  logEntry(s, entry);
  const remaining = cardsIn(s.room).length;
  if (remaining <= 1 && s.deck.length) {
    events.push({ type: 'roomCleared', roomNumber: s.roomNumber });
    s.stats.roomsCleared++;
    events.push({ type: 'nerve', from: s.nerve, to: s.nerve + 1, reason: 'roomCleared' });
    s.nerve++;
    s.roomNumber++;
    s.fledLastRoom = false;
    dealInto(s, events);
  } else if (remaining === 0) {
    finish(s, events, 'won', card.type === 'potion' && hpBefore === s.maxHp ? card.rank : 0);
  }
  return { state: s, events };
}
