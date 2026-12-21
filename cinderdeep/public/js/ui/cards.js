// Card DOM construction (all art drawn in code).
import { cardArtSVG, pipSVG, iconSVG, flavourName, rankLabel, SUIT_NAME } from './sprites.js';

const TYPE_TAG = { monster: 'MONSTER', weapon: 'WEAPON', potion: 'POTION' };
const BADGE_ICON = {
  monster: () => iconSVG('fang', { k: '#140b1f', w: '#fffaf0' }),
  weapon: () => iconSVG('sword', { k: '#140b1f', w: '#fffaf0' }),
  potion: () => iconSVG('drop', { k: '#140b1f', w: '#fffaf0', m: '#fffaf0' }),
};

export function artWidth(card) {
  if (card.type === 'monster') return Math.round(54 + ((card.rank - 2) / 12) * 42);
  const svg = cardArtSVG(card);
  const w = Number(/data-w="(\d+)"/.exec(svg)?.[1] || 16);
  return Math.round(Math.min(100, (w / 21) * 100));
}

export function cardLabel(card) {
  const r = rankLabel(card.rank);
  const kind = { monster: 'monster', weapon: 'weapon', potion: 'potion' }[card.type];
  return `${flavourName(card)}: ${kind} ${card.rank} (${r} of ${SUIT_NAME[card.suit]})`;
}

let phaseSeed = 0;

export function createCard(card, { down = false, mini = false, live = false } = {}) {
  const el = document.createElement('div');
  el.className = `card type-${card.type} suit-${card.suit}` + (card.rank > 10 ? ' elite' : '') + (down ? ' down' : '') + (mini ? ' mini' : '') + (live ? ' live' : '');
  el.dataset.id = card.id;
  if (!mini) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', cardLabel(card));
  } else {
    el.setAttribute('aria-hidden', 'true');
  }
  phaseSeed = (phaseSeed + 1) % 97;
  el.style.setProperty('--phase', `${-((phaseSeed * 0.731) % 3.4).toFixed(2)}s`);
  el.style.setProperty('--bobr', phaseSeed % 2 ? '1' : '-1');
  el.style.setProperty('--bobk', (0.85 + ((phaseSeed * 0.37) % 0.35)).toFixed(2));
  const r = rankLabel(card.rank);
  const pip = pipSVG(card.suit);
  el.innerHTML = `
    <div class="card-bob"><div class="card-tilt"><div class="card-flip">
      <div class="face front">
        ${card.rank > 10 ? '<div class="crown-glow"></div>' : ''}
        <div class="type-tag">${card.rank > 10 ? 'ELITE' : TYPE_TAG[card.type]}</div>
        <div class="corner tl"><span class="rk">${r}</span>${pip}</div>
        <div class="corner br"><span class="rk">${r}</span>${pip}</div>
        <div class="art" style="--artw:${artWidth(card)}%">${cardArtSVG(card)}</div>
        <div class="badge">${BADGE_ICON[card.type]()}<b>${card.rank}</b></div>
        <div class="sheen"></div><div class="flash"></div>
      </div>
      <div class="face back"></div>
    </div></div></div>`;
  return el;
}

export function createBack() {
  const el = document.createElement('div');
  el.className = 'card down mini';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="card-bob"><div class="card-tilt"><div class="card-flip"><div class="face front"></div><div class="face back"></div></div></div></div>';
  return el;
}
