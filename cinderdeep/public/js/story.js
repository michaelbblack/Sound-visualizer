// Cinderdeep — turns a finished run's log into a story: epithet, highlights, trail, crest spec.
// Pure and DOM-free (runs in Node). buildStory() never throws: worst case it returns a small story.

const TYPE = { C: 'monster', S: 'monster', D: 'weapon', H: 'potion' };
const SYM = { C: '♣', S: '♠', D: '♦', H: '♥' };
const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const DECK = 44;

export function cardOf(id) {
  if (typeof id !== 'string' || !TYPE[id[0]]) return null;
  const rank = Number(id.slice(1));
  if (!Number.isFinite(rank)) return null;
  return { id, suit: id[0], rank, type: TYPE[id[0]] };
}
const rl = (r) => RANK[r] || String(r);
export function cardLabel(id) {
  const c = cardOf(id);
  return c ? rl(c.rank) + SYM[c.suit] : '?';
}
const num = (n) => NUM[n] || String(n);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ------------------------------------------------------------ log -> steps */

const ACTS = new Set(['equip', 'drink', 'weapon', 'barehanded', 'flee']);

function cleanLog(state) {
  const raw = Array.isArray(state?.log) ? state.log : [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object' || !ACTS.has(e.act)) continue;
    if (e.act === 'flee') {
      if (!Array.isArray(e.cards)) continue;
    } else if (!cardOf(e.card)) continue;
    const hp0 = Number.isFinite(e.hp0) ? e.hp0 : Number.isFinite(e.hp) ? e.hp : 0;
    out.push({ ...e, hp0, hp: Number.isFinite(e.hp) ? e.hp : hp0, room: Number.isFinite(e.room) ? e.room : 0, nerve: Number.isFinite(e.nerve) ? e.nerve : 1 });
  }
  return out;
}

function detailOf(e) {
  const L = cardLabel(e.card);
  switch (e.act) {
    case 'flee': return `Fled from ${e.cards.map(cardLabel).join(' ')}. Nerve back to ×1.`;
    case 'equip': return e.dropped
      ? `Equipped the ${L}, dropping the ${cardLabel(e.dropped.weapon)}${e.dropped.slain?.length ? ` and its ${plural(e.dropped.slain.length, 'kill')}` : ''}.`
      : `Equipped the ${L}.`;
    case 'drink': return e.wasted ? `Drank the ${L}: second potion this room, wasted.` : `Drank the ${L}: +${e.heal || 0}, up to ${e.hp}.`;
    case 'weapon': return `${L} with the ${cardLabel(e.weapon)}: ${e.dmg ? `took ${e.dmg}` : 'not a scratch'}${e.loot ? `, +${e.loot} loot` : ''}.`;
    case 'barehanded': return `${L} bare-handed: took ${e.dmg || 0}${e.loot ? `, +${e.loot} loot` : ''}.`;
    default: return '';
  }
}

/* ---------------------------------------------------------------- metrics */

function measure(state, log) {
  const stats = state?.stats || {};
  const takes = log.filter((e) => e.act !== 'flee');
  const complete = log.length > 0 && log[0].room === 1 && takes.length >= DECK;
  const bare = log.filter((e) => e.act === 'barehanded' && !e.lethal);
  const flees = log.filter((e) => e.act === 'flee');
  const wasted = log.filter((e) => e.act === 'drink' && e.wasted);
  const m = {
    complete,
    partial: !complete,
    steps: log.length,
    bareCount: complete ? bare.length : Math.max(bare.length, stats.barehanded || 0),
    bare,
    eliteBare: bare.filter((e) => cardOf(e.card).rank >= 11),
    fleeCount: complete ? flees.length : Math.max(flees.length, stats.roomsFled || 0),
    flees,
    wastedCount: complete ? wasted.length : Math.max(wasted.length, stats.potionsWasted || 0),
    wasted,
    finalHp: Number.isFinite(state?.hp) ? state.hp : 0,
    rooms: Number.isFinite(state?.roomNumber) ? state.roomNumber : (log.length ? log[log.length - 1].room : 0),
    peakNerve: Math.max(1, Number(state?.nerve) || 1, ...log.map((e) => e.nerve)),
    weaponsEquipped: stats.weaponsEquipped || log.filter((e) => e.act === 'equip').length,
    damageTaken: stats.damageTaken || 0,
    healed: stats.healed || 0,
  };
  // lowest point
  m.low = null; m.lowIdx = -1;
  log.forEach((e, i) => { if (m.low === null || e.hp < m.low) { m.low = e.hp; m.lowIdx = i; } });
  if (m.low === null) m.low = m.finalHp;
  // biggest single hit, best payday
  m.hit = null; m.pay = null;
  log.forEach((e, i) => {
    if ((e.dmg || 0) > 0 && (!m.hit || e.dmg > m.hit.e.dmg)) m.hit = { e, i };
    if ((e.loot || 0) > 0 && (!m.pay || e.loot > m.pay.e.loot)) m.pay = { e, i };
  });
  // weapon streaks: kills made by each equipped weapon, in order
  const streaks = [];
  let cur = null;
  log.forEach((e, i) => {
    if (e.act === 'equip') { cur = { weapon: e.card, kills: [], idx: [] }; streaks.push(cur); }
    else if (e.act === 'weapon' && !e.lethal) {
      if (!cur || cur.weapon !== e.weapon) { cur = { weapon: e.weapon, kills: [], idx: [] }; streaks.push(cur); }
      cur.kills.push(e.card); cur.idx.push(i);
    }
  });
  m.streak = streaks.reduce((b, s) => (s.kills.length > (b?.kills.length || 0) ? s : b), null);
  m.streakLen = m.streak ? m.streak.kills.length : 0;
  m.weaponKills = log.filter((e) => e.act === 'weapon' && !e.lethal).length;
  m.finalWeapon = state?.weapon && cardOf(state.weapon.id) ? state.weapon.id : null;
  return m;
}

/* ----------------------------------------------------------------- epithet */

function traits(m) {
  const t = [];
  const add = (key, score, adj, noun, why) => t.push({ key, score, adj, noun, why });
  const b = m.bareCount;
  if (b >= 4) add('brawler', 0.35 + (b - 4) * 0.2, 'BARE-KNUCKLE', 'BRAWLER', `${cap(num(b))} monsters dropped with bare hands`);
  if (m.eliteBare.length) {
    const ace = m.eliteBare.some((e) => cardOf(e.card).rank === 14);
    const names = m.eliteBare.map((e) => cardLabel(e.card));
    add('giant', 0.5 + 0.25 * m.eliteBare.length + (ace ? 0.3 : 0), 'GIANT-FELLING', 'GIANT-SLAYER',
      `Took the ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and the ' + names[names.length - 1] : names[0]} with bare hands`);
  }
  if (b <= 1 && m.complete) add('blade', b === 0 ? 0.75 : 0.5, 'STEEL-WED', 'SWORDHAND', b === 0 ? 'Not one monster fought bare-handed' : 'Only one monster fought bare-handed');
  if (m.streakLen >= 6) add('streak', 0.2 + (m.streakLen - 6) * 0.3, 'RELENTLESS', 'BUTCHER', `The ${cardLabel(m.streak.weapon)} felled ${num(m.streakLen)} in a row`);
  if (m.fleeCount === 0 && m.complete) add('stand', 0.8, 'UNFLINCHING', 'STONEWALL', 'Never once ran');
  if (m.fleeCount >= 3) add('runner', 0.35 + (m.fleeCount - 3) * 0.25, 'RESTLESS', 'ESCAPE ARTIST', `Ran from ${num(m.fleeCount)} rooms`);
  if (m.fleeCount === 1 && m.complete) add('once', 0.15, 'CHOOSY', 'STRATEGIST', 'Ran exactly once');
  const lowE = m.lowIdx >= 0 ? m.lowE : null;
  if (m.finalHp <= 3) add('limp', 0.35 + (3 - m.finalHp) * 0.12, 'LIMPING', 'STRAGGLER', `Walked out on ${m.finalHp} health`);
  else if (lowE && m.low <= 3) add('edge', 0.45 + (3 - m.low) * 0.15, 'HAIR\u2019S-BREADTH', 'REVENANT', `Down to ${m.low} health in room ${lowE.room}`);
  if (m.finalHp >= 12) add('fresh', 0.3 + (m.finalHp - 12) * 0.08, 'SPRIGHTLY', 'GADABOUT', `Strolled out on ${m.finalHp} health`);
  if (m.complete && m.low >= 8) add('calm', 0.3 + (m.low - 8) * 0.15, 'UNRUFFLED', 'UNTOUCHABLE', `Health never dipped below ${m.low}`);
  if (m.wastedCount >= 1) add('waste', 0.22 + 0.3 * (m.wastedCount - 1), 'THIRSTY', 'SPENDTHRIFT', `${cap(num(m.wastedCount))} ${m.wastedCount === 1 ? 'potion' : 'potions'} poured away`);
  if (m.peakNerve >= 12) add('fever', 0.3 + (m.peakNerve - 12) * 0.14, 'FEVERED', 'FIREBRAND', `Nerve peaked at ×${m.peakNerve}`);
  if (m.hit && m.hit.e.dmg >= 11) add('anvil', 0.3 + (m.hit.e.dmg - 11) * 0.15, 'IRON-JAWED', 'ANVIL', `Ate ${m.hit.e.dmg} from the ${cardLabel(m.hit.e.card)} in one blow`);
  add('dogged', 0.1, 'DOGGED', 'WANDERER', 'Steady, all the way down');
  add('stubborn', 0.05, 'STUBBORN', 'SURVIVOR', 'Came out the other side');
  t.sort((a, b2) => b2.score - a.score);
  return t;
}

const FAMILY = {
  brawler: 'fist', giant: 'fist', anvil: 'fist',
  blade: 'blade', streak: 'blade',
  stand: 'wall', calm: 'wall', once: 'wall',
  runner: 'flight', waste: 'flight', fresh: 'flight',
  edge: 'edge', limp: 'edge', fever: 'edge',
  dogged: 'blade', stubborn: 'wall',
};

function epithetOf(m) {
  const t = traits(m);
  const noun = t[0];
  const adj = t.find((x) => x !== noun) || t[1];
  return {
    title: `THE ${adj.adj} ${noun.noun}`,
    reason: `${noun.why}. ${adj.why}.`,
    traits: [noun.key, adj.key],
    family: FAMILY[noun.key] || 'blade',
  };
}

/* -------------------------------------------------------------- highlights */

function list(ids) {
  const L = ids.map(cardLabel);
  return L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1] : L[0] || '';
}

function candidates(m, log) {
  const c = [];
  const add = (kind, tag, i, score, text, cards) => c.push({ kind, tag, i, score, text, cards, room: log[i].room, hp: log[i].hp });
  // closest call
  if (m.lowIdx >= 0 && m.lowE && m.lowE.act !== 'equip' && m.lowIdx !== log.length - 1) {
    const e = m.lowE;
    const what = e.act === 'flee' ? 'that room' : `the ${cardLabel(e.card)}`;
    add('low', 'CLOSEST CALL', m.lowIdx, 1.5 - m.low * 0.09,
      `Room ${e.room}. ${cap(what)} left you on ${m.low} health.`, [e.card, ...(e.weapon ? [e.weapon] : [])].filter(Boolean));
  }
  // biggest bare-handed fight
  const bare = m.bare.reduce((b, e) => (!b || cardOf(e.card).rank > cardOf(b.card).rank ? e : b), null);
  if (bare && cardOf(bare.card).rank >= 6) {
    const r = cardOf(bare.card).rank;
    add('bare', 'BARE KNUCKLES', log.indexOf(bare), 0.2 + r / 14 + (r >= 11 ? 0.25 : 0),
      r >= 11 ? `You took the ${cardLabel(bare.card)} with your fists. ${bare.dmg} damage, still standing.` : `The ${cardLabel(bare.card)}, bare-handed. ${bare.dmg} damage and a story.`, [bare.card]);
  }
  // best weapon streak
  if (m.streakLen >= 3) {
    const s = m.streak;
    add('streak', 'ON A ROLL', s.idx[s.idx.length - 1], 0.3 + m.streakLen * 0.12,
      `The ${cardLabel(s.weapon)} felled ${num(m.streakLen)} in a row: ${s.kills.map((id) => rl(cardOf(id).rank)).join(', ')}.`, [s.weapon, ...s.kills.slice(0, 5)]);
  }
  // the room you ran from
  let flee = null, fleeSum = -1;
  for (const e of m.flees) {
    const sum = e.cards.map(cardOf).filter((x) => x && x.type === 'monster').reduce((a, x) => a + x.rank, 0);
    if (sum > fleeSum) { fleeSum = sum; flee = e; }
  }
  if (flee) {
    const mons = flee.cards.map(cardOf).filter((x) => x && x.type === 'monster').sort((a, b) => b.rank - a.rank).slice(0, 2).map((x) => x.id);
    const cost = flee.nerve > 1 ? ` Nerve ×${flee.nerve} went with it.` : '';
    add('flee', 'RAN FOR IT', log.indexOf(flee), 0.35 + fleeSum / 40 + (flee.nerve > 1 ? flee.nerve * 0.03 : 0),
      mons.length ? `Room ${flee.room}: you turned your back on the ${list(mons)}.${cost}` : `Room ${flee.room}: you didn't like the look of it.${cost}`, flee.cards.slice(0, 4));
  }
  // the potion that saved you
  let save = null;
  log.forEach((e, i) => {
    if (e.act === 'drink' && !e.wasted && e.hp0 <= 7 && (e.heal || 0) >= 4 && (!save || e.hp0 < save.e.hp0 || (e.hp0 === save.e.hp0 && e.heal > save.e.heal))) save = { e, i };
  });
  if (save) add('save', 'SECOND WIND', save.i, 0.5 + (8 - save.e.hp0) * 0.08 + save.e.heal * 0.03,
    `The ${cardLabel(save.e.card)} at ${save.e.hp0} health. Back up to ${save.e.hp}.`, [save.e.card]);
  // the potion you wasted
  const w = m.wasted.reduce((b, e) => (!b || cardOf(e.card).rank > cardOf(b.card).rank ? e : b), null);
  if (w) add('waste', 'DOWN THE DRAIN', log.indexOf(w), 0.35 + cardOf(w.card).rank * 0.04,
    `Room ${w.room}: second potion of the room. The ${cardLabel(w.card)} did nothing.`, [w.card]);
  // the hardest hit
  if (m.hit && m.hit.e.dmg >= 8) {
    const e = m.hit.e;
    add('hit', 'TOOK A BEATING', m.hit.i, 0.3 + e.dmg * 0.04,
      `The ${cardLabel(e.card)} hit for ${e.dmg}.${e.weapon ? ` Even with the ${cardLabel(e.weapon)} in hand.` : ''}`, [e.card, ...(e.weapon ? [e.weapon] : [])]);
  }
  // payday
  if (m.pay) {
    const e = m.pay.e;
    add('pay', 'PAYDAY', m.pay.i, 0.25 + e.loot / 400,
      `The ${cardLabel(e.card)} at nerve ×${e.nerve}: +${e.loot} loot in one go.`, [e.card, ...(e.weapon ? [e.weapon] : [])]);
  }
  return c;
}

function lastMoment(log, won) {
  const i = log.length - 1;
  const e = log[i];
  if (!e || !won || e.act === 'flee') return null;
  const L = cardLabel(e.card);
  const text = {
    weapon: `The ${L} fell to the ${cardLabel(e.weapon)}. Then daylight, on ${e.hp} health.`,
    barehanded: `The ${L}, bare-handed, on the way out the door.${e.dmg >= 8 ? ` ${e.dmg} damage; out on ${e.hp}.` : ''}`,
    drink: `The ${L} for the road. Out on ${e.hp} health.`,
    equip: `The last card was the ${L}. You carried it out.`,
  }[e.act];
  return { kind: 'last', tag: 'THE LAST CARD', i, score: 0, text, cards: [e.card, ...(e.weapon ? [e.weapon] : [])], room: e.room, hp: e.hp };
}

function pickHighlights(m, log, won) {
  const pool = candidates(m, log);
  const last = lastMoment(log, won);
  const want = last ? 4 : 5;
  const chosen = [];
  const usedIdx = new Set(last ? [last.i] : []);
  while (chosen.length < want) {
    let best = null, bestScore = -Infinity;
    for (const c of pool) {
      if (chosen.includes(c) || usedIdx.has(c.i) || chosen.some((x) => x.kind === c.kind)) continue;
      // spread: moments crowded into the same stretch of the run are worth less
      const near = chosen.filter((x) => Math.abs(x.room - c.room) <= 1).length + (last && Math.abs(last.room - c.room) <= 1 ? 1 : 0);
      const s = c.score * Math.pow(0.7, near);
      if (s > bestScore) { bestScore = s; best = c; }
    }
    if (!best) break;
    chosen.push(best);
    usedIdx.add(best.i);
  }
  if (last) chosen.push(last);
  chosen.sort((a, b) => a.i - b.i);
  return chosen.map((c, n) => ({ n: n + 1, i: c.i, room: c.room, kind: c.kind, tag: c.tag, text: c.text, cards: c.cards.filter(cardOf), hp: c.hp }));
}

/* ------------------------------------------------------------------- crest */

const FIELDS = [
  { name: 'BLOOD & PLUM', c1: '#e2334d', c2: '#4a1f6b' },
  { name: 'TEAL & NIGHT', c1: '#1fb5a8', c2: '#2a1245' },
  { name: 'EMBER & SOOT', c1: '#ff7a2f', c2: '#3a1f2e' },
  { name: 'GOLD & GARNET', c1: '#e0a91e', c2: '#9c1834' },
  { name: 'VIOLET & MOSS', c1: '#8b55c9', c2: '#17614f' },
  { name: 'COBALT & FLAME', c1: '#3b6fd8', c2: '#c46a12' },
  { name: 'MINT & PLUM', c1: '#2fbf98', c2: '#4a1f6b' },
  { name: 'BONE & BLOOD', c1: '#e8dcc0', c2: '#b0213d' },
];
const PATTERNS = ['plain', 'pale', 'fess', 'bend', 'chevron', 'quarterly'];
const PATTERN_NAME = { plain: 'PLAIN', pale: 'SPLIT', fess: 'BANDED', bend: 'SLASHED', chevron: 'CHEVRON', quarterly: 'QUARTERED' };
const SHAPE = {
  fist: { shape: 'buckler', name: 'ROUND BUCKLER', why: 'a brawler\u2019s shield' },
  blade: { shape: 'heater', name: 'HEATER', why: 'a duelist\u2019s shield' },
  wall: { shape: 'tower', name: 'TOWER', why: 'held its ground' },
  flight: { shape: 'pennant', name: 'SWALLOWTAIL', why: 'a runner\u2019s banner' },
  edge: { shape: 'kite', name: 'KITE', why: 'lived on the edge' },
};

function crestOf(m, epithet, seed) {
  const h = hashStr(String(seed ?? ''));
  const field = FIELDS[h % FIELDS.length];
  const pattern = PATTERNS[(h >>> 8) % PATTERNS.length];
  const sh = SHAPE[epithet.family] || SHAPE.blade;
  const pips = m.eliteBare.slice(0, 4).map((e) => e.card);
  const peak = m.peakNerve;
  const flames = peak >= 14 ? 4 : peak >= 11 ? 3 : peak >= 7 ? 2 : peak >= 4 ? 1 : 0;
  const low = m.low;
  const scars = !m.steps ? 0 : low <= 2 ? 3 : low <= 5 ? 2 : low <= 9 ? 1 : 0;
  const gilt = m.fleeCount === 0;
  const notches = Math.min(6, m.fleeCount);
  const drips = Math.min(4, m.wastedCount);
  const charge = m.finalWeapon ? { kind: 'weapon', card: m.finalWeapon, rank: cardOf(m.finalWeapon).rank } : { kind: 'fist' };
  const legend = [
    { part: 'shape', label: sh.name, meaning: `${sh.why} \u2014 your playstyle`, short: 'your playstyle' },
    { part: 'charge', label: charge.kind === 'weapon' ? `THE ${cardLabel(charge.card)}` : 'A FIST', meaning: charge.kind === 'weapon' ? 'the weapon you carried out' : 'you walked out bare-handed', short: charge.kind === 'weapon' ? 'carried out' : 'out unarmed' },
    { part: 'pips', label: pips.length ? `${pips.length} GOLD ${pips.length === 1 ? 'PIP' : 'PIPS'}` : 'NO PIPS', meaning: pips.length ? `elites slain bare-handed: ${pips.map(cardLabel).join(' ')}` : 'no elite slain bare-handed', short: pips.length ? `bare-handed ${pips.map(cardLabel).join(' ')}` : 'no elite bare-handed' },
    { part: 'flames', label: flames ? `${flames} ${flames === 1 ? 'FLAME' : 'FLAMES'}` : 'NO FLAMES', meaning: `nerve peaked at \u00d7${peak}`, short: `nerve \u00d7${peak}` },
    { part: 'scars', label: scars ? `${scars} ${scars === 1 ? 'SCAR' : 'SCARS'}` : 'UNSCARRED', meaning: m.steps ? `health fell to ${low}` : 'no record of the worst of it', short: m.steps ? `fell to ${low} HP` : 'unrecorded' },
    { part: 'border', label: gilt ? 'GILT BORDER' : `${notches} ${notches === 1 ? 'NOTCH' : 'NOTCHES'}`, meaning: gilt ? 'never fled a room' : `fled ${plural(m.fleeCount, 'room')}`, short: gilt ? 'never fled' : `fled ${m.fleeCount}` },
  ];
  if (drips) legend.push({ part: 'drips', label: `${drips} ${drips === 1 ? 'DRIP' : 'DRIPS'}`, meaning: `${plural(m.wastedCount, 'potion')} wasted`, short: `${m.wastedCount} wasted` });
  legend.push({ part: 'field', label: field.name, meaning: `${PATTERN_NAME[pattern].toLowerCase()} field in the colours of seed ${seed ?? '?'}`, short: `seed ${seed ?? '?'}` });
  return {
    shape: sh.shape, pattern, field: { c1: field.c1, c2: field.c2, name: field.name },
    charge, pips, flames, scars, gilt, notches, drips, salt: h, legend,
  };
}

/* ------------------------------------------------------------------- trail */

function trailOf(log, highlights) {
  const hl = new Map(highlights.map((x) => [x.i, x.n]));
  const rooms = [];
  log.forEach((e, i) => {
    let g = rooms[rooms.length - 1];
    if (!g || g.room !== e.room) { g = { room: e.room, fled: false, steps: [] }; rooms.push(g); }
    if (e.act === 'flee') g.fled = true;
    const step = { i, room: e.room, act: e.act, hp0: e.hp0, hp: e.hp, nerve: e.nerve, detail: detailOf(e), hl: hl.get(i) || 0 };
    if (e.act === 'flee') step.cards = e.cards.filter(cardOf);
    else step.card = e.card;
    for (const k of ['dmg', 'heal', 'loot', 'weapon', 'wasted', 'lethal']) if (e[k] !== undefined) step[k] = e[k];
    g.steps.push(step);
  });
  return rooms;
}

/* -------------------------------------------------------------------- main */

export function buildStory(state, { score } = {}) {
  try {
    return build(state, score);
  } catch (err) {
    // last-ditch: never let a story break the win screen
    const seed = state?.seed ?? '?';
    const m = { bare: [], eliteBare: [], flees: [], wasted: [], steps: 0, low: state?.hp ?? 0, finalHp: state?.hp ?? 0, fleeCount: 0, wastedCount: 0, peakNerve: state?.nerve || 1, finalWeapon: null, partial: true };
    const epithet = { title: 'THE SURVIVOR', reason: 'Came out the other side.', traits: ['stubborn'], family: 'wall' };
    return { version: 1, seed, partial: true, epithet, highlights: [], trail: [], hpStart: 20, crest: crestOf(m, epithet, seed), numbers: [], recap: [epithet.title], error: String(err && err.message) };
  }
}

function build(state, score) {
  const log = cleanLog(state);
  const m = measure(state, log);
  m.lowE = m.lowIdx >= 0 ? log[m.lowIdx] : null;
  const won = state?.status === 'won';
  const epithet = epithetOf(m);
  const highlights = log.length ? pickHighlights(m, log, won) : [];
  const trail = trailOf(log, highlights);
  const crest = crestOf(m, epithet, state?.seed);
  const numbers = [
    { k: 'ROOMS', v: m.rooms },
    { k: 'FLED', v: m.fleeCount },
    { k: 'BARE-HANDED', v: m.bareCount },
    { k: 'LOWEST HP', v: m.steps ? m.low : '?' },
    { k: 'PEAK NERVE', v: `×${m.peakNerve}` },
    { k: 'WASTED', v: m.wastedCount },
  ];
  const recap = [
    epithet.title,
    `Seed ${state?.seed ?? '?'}${score !== undefined ? ` · Score ${score}` : ''} · Out on ${m.finalHp} health`,
    ...highlights.map((x) => `- ${x.tag}: ${x.text}`),
  ];
  return {
    version: 1,
    seed: state?.seed ?? '?',
    partial: m.partial,
    epithet,
    highlights,
    trail,
    hpStart: m.complete ? (state?.maxHp || 20) : (log[0]?.hp0 ?? m.finalHp),
    maxHp: state?.maxHp || 20,
    low: m.steps ? { hp: m.low, i: m.lowIdx } : null,
    crest,
    numbers,
    recap,
  };
}
