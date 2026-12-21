// Shared renderers for a run's story: crest, legend, epithet, highlights, trail (+ HP line).
// Used by the victory sequence, the composed win screen and the Hall of Escapes.
import { svgFromRows, flavourName, cardArtSVG } from './sprites.js';
import { artWidth } from './cards.js';
import { crestLayers, crestRows, CREST_W, CREST_H } from '../crest.js';
import { cardOf, cardLabel } from '../story.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/* ------------------------------------------------------------------ glyphs */
const GLYPH_ROWS = {
  weapon: ['.....kk', '....kwk', '...kwk.', 'k.kwk..', '.kkk...', '.kk....', 'k.k....'],
  barehanded: ['.kkkkk.', 'kWkWkWk', 'kWWWWWk', 'kkkkWWk', 'kWWWWWk', '.kWWWk.', '..kkk..'],
  equip: ['...k...', '..kyk..', '.kyyyk.', 'kkyyykk', '..kyk..', '..kyk..', '..kkk..'],
  drink: ['...k...', '..kwk..', '.kwmmk.', '.kmmmk.', 'kmmmmmk', 'kmmmmmk', '.kkkkk.'],
  wasted: ['...k...', '..kgk..', '.kgkgk.', '.kgkgk.', 'kgggkgk', 'kggkggk', '.kkkkk.'],
  flee: ['..k....', '.kWk...', 'kWWkkkk', 'kWWWWWk', 'kWWkkkk', '.kWk...', '..k....'],
};
const glyphCache = new Map();
export function glyph(act) {
  if (!glyphCache.has(act)) glyphCache.set(act, svgFromRows(GLYPH_ROWS[act] || GLYPH_ROWS.flee, { W: '#f3e9d2', g: '#9a8fa8' }, 'glyph'));
  return glyphCache.get(act);
}
export const GLYPH_LEGEND = [
  ['weapon', 'WEAPON'], ['barehanded', 'BARE HANDS'], ['equip', 'EQUIPPED'], ['drink', 'DRANK'], ['wasted', 'WASTED'], ['flee', 'FLED'],
];
const ACT_NAME = { weapon: 'with a weapon', barehanded: 'bare-handed', equip: 'equipped', drink: 'drank', flee: 'fled' };

/* ------------------------------------------------------------------- crest */
export function crestSVG(spec, cls = 'crest-svg') {
  const { rows, colors } = crestRows(spec);
  return svgFromRows(rows, colors, cls);
}

// Crest as stacked per-part SVG layers (for the forge animation).
export function crestEl(spec, { layered = false, cls = '' } = {}) {
  const el = document.createElement('div');
  el.className = `crest ${cls}`;
  el.style.setProperty('--ar', `${CREST_W} / ${CREST_H}`);
  if (!layered) { el.innerHTML = crestSVG(spec); return el; }
  const { layers, colors } = crestLayers(spec);
  for (const l of layers) {
    const d = document.createElement('div');
    d.className = `crest-layer l-${l.name}`;
    d.dataset.layer = l.name;
    d.innerHTML = svgFromRows(l.rows, colors, 'crest-svg');
    el.appendChild(d);
  }
  return el;
}

export function silhouetteEl(shape = 'heater') {
  const spec = { shape, pattern: 'plain', field: { c1: '#1d0f2e', c2: '#1d0f2e' }, charge: { kind: 'none' }, pips: [], flames: 0, scars: 0, gilt: false, notches: 0, drips: 0, salt: 1 };
  const { layers } = crestLayers(spec);
  const sh = layers.find((l) => l.name === 'shield');
  const el = document.createElement('div');
  el.className = 'crest silhouette';
  el.innerHTML = svgFromRows(sh.rows.map((r) => r.replace(/[^.]/g, 'k')), { k: '#1a0c29' }, 'crest-svg') + '<span class="q">?</span>';
  return el;
}

export function legendEl(spec, { short = false } = {}) {
  const ul = document.createElement('ul');
  ul.className = `crest-legend${short ? ' short' : ''}`;
  ul.innerHTML = (spec.legend || []).map((l) => `<li data-part="${esc(l.part)}" title="${esc(l.meaning)}"><b>${esc(l.label)}</b><span>${esc(short ? (l.short || l.meaning) : l.meaning)}</span></li>`).join('');
  return ul;
}

/* -------------------------------------------------------------- highlights */
export function highlightsEl(story, { cards = true } = {}) {
  const ol = document.createElement('ol');
  ol.className = 'hl-list';
  for (const hl of story.highlights || []) {
    const li = document.createElement('li');
    li.className = `hl k-${hl.kind}`;
    li.dataset.i = hl.i;
    li.dataset.n = hl.n;
    li.innerHTML = `<span class="hl-n">${hl.n}</span><div class="hl-body"><div class="hl-tag">${esc(hl.tag)} <small>ROOM ${hl.room}</small></div><div class="hl-text">${esc(hl.text)}</div></div><div class="hl-cards"></div>`;
    if (cards) li.querySelector('.hl-cards').innerHTML = hl.cards.slice(0, 3).map((id) => tileHTML(id)).join('');
    ol.appendChild(li);
  }
  return ol;
}

/* ------------------------------------------------------------------- trail */
// A replay tile drawn the way the table draws the card: its pixel art on its in-game face
// (type colours, elite frame for J/Q/K/A monsters) and its value badge. Not a live .card:
// no drag/touch handling, no container queries, no idle bob, so 45+ of them stay cheap.
const tileCache = new Map();
function tileHTML(id, extra = '') {
  const c = cardOf(id);
  if (!c) return '';
  const key = c.id + extra;
  if (tileCache.has(key)) return tileCache.get(key);
  const elite = c.type === 'monster' && c.rank > 10;
  const html = `<span class="tt-card t-${c.type}${elite ? ' elite' : ''}${extra}"><span class="tt-art" style="--artw:${artWidth(c)}%">${cardArtSVG(c)}</span><span class="tt-v">${c.rank}</span></span>`;
  tileCache.set(key, html);
  return html;
}

export function stepText(step) {
  const name = step.card ? `${cardLabel(step.card)} ${flavourName(cardOf(step.card)).toUpperCase()}` : '';
  const hp = step.hp !== step.hp0 ? `${step.hp0} → ${step.hp} HP` : `${step.hp} HP`;
  return `<b>ROOM ${step.room}</b> · ${step.act === 'flee' ? 'FLED' : esc(name)} <span class="dim">(${ACT_NAME[step.act] || ''})</span> <br>${esc(step.detail)} <span class="hp-t">${hp}</span>`;
}

// Builds the trail ribbon. Returns { el, steps:[{el, step}], layoutHP(), reveal(k), info(step) }.
export function trailEl(story, { big = false } = {}) {
  const el = document.createElement('div');
  el.className = `trail${big ? ' big' : ''}`;
  el.innerHTML = `<div class="trail-scroll"><div class="trail-track"><div class="trail-rooms"></div><svg class="trail-hp" aria-hidden="true"></svg></div></div>`;
  const roomsEl = el.querySelector('.trail-rooms');
  const steps = [];
  for (const g of story.trail || []) {
    const ge = document.createElement('div');
    ge.className = `trail-room${g.fled ? ' fled' : ''}`;
    ge.innerHTML = `<div class="tr-steps"></div><div class="tr-label">${g.fled ? 'FLED ' : 'R'}${g.room}</div>`;
    const se = ge.querySelector('.tr-steps');
    for (const s of g.steps) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tstep a-${s.wasted ? 'wasted' : s.act}${s.hl ? ' is-hl' : ''}${s.dmg ? ' hurt' : ''}`;
      b.dataset.i = s.i;
      b.setAttribute('aria-label', `Room ${s.room}: ${s.detail}`);
      if (s.act === 'flee') {
        b.innerHTML = `<span class="tt-fan">${s.cards.slice(0, 4).map((id) => tileHTML(id)).join('')}</span><span class="tt-glyph">${glyph('flee')}</span>`;
      } else {
        b.innerHTML = `${tileHTML(s.card)}<span class="tt-glyph">${glyph(s.wasted ? 'wasted' : s.act)}</span>${s.dmg ? `<span class="tt-dmg">-${s.dmg}</span>` : s.heal ? `<span class="tt-heal">+${s.heal}</span>` : ''}`;
      }
      if (s.hl) b.insertAdjacentHTML('beforeend', `<span class="tt-star">${s.hl}</span>`);
      se.appendChild(b);
      steps.push({ el: b, step: s });
    }
    roomsEl.appendChild(ge);
  }
  const svg = el.querySelector('.trail-hp');
  let pts = [];
  let clip = null;
  const uid = `tc${Math.random().toString(36).slice(2, 8)}`;

  // Draw the HP line under the ribbon; call once the element is in the DOM and laid out.
  function layoutHP() {
    const track = el.querySelector('.trail-track');
    const W = Math.max(1, roomsEl.scrollWidth);
    const H = svg.getBoundingClientRect().height || 60;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W);
    track.style.width = `${W}px`;
    const max = story.maxHp || 20;
    const pad = 6;
    const y = (hp) => pad + (1 - Math.max(0, Math.min(max, hp)) / max) * (H - pad * 2);
    const tr = track.getBoundingClientRect();
    pts = steps.map(({ el: b, step }) => {
      const r = b.getBoundingClientRect();
      return { x: r.left - tr.left + r.width / 2, y: y(step.hp), step };
    });
    let x0 = pts.length ? Math.max(2, pts[0].x - 26) : 0;
    let prev = { x: x0, y: y(story.hpStart ?? max) };
    let segs = '';
    let area = `M${prev.x} ${H} L${prev.x} ${prev.y}`;
    for (const p of pts) {
      const s = p.step;
      const col = s.dmg ? 'var(--blood)' : s.heal ? 'var(--mint)' : s.act === 'flee' ? 'var(--ash)' : 'var(--bone)';
      const mid = p.x - (p.x - prev.x) * 0.35;
      segs += `<path d="M${prev.x} ${prev.y} H${mid} V${p.y} H${p.x}" stroke="${col}"${s.act === 'flee' ? ' stroke-dasharray="4 4"' : ''}/>`;
      area += ` H${mid} V${p.y} H${p.x}`;
      prev = p;
    }
    area += ` H${prev.x} V${H} Z`;
    // gridlines at 5/10/15/20 hp
    let grid = '';
    for (const v of [5, 10, 15, 20]) grid += `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="4" y="${y(v) - 2}" class="gl">${v}</text>`;
    let low = '';
    if (story.low && pts.length) {
      const lp = pts.find((p) => p.step.i === story.low.i);
      if (lp) low = `<g class="low-mark" transform="translate(${lp.x} ${lp.y})"><rect x="-5" y="-5" width="10" height="10" transform="rotate(45)"/><text y="-11" text-anchor="middle">LOW ${story.low.hp}</text></g>`;
    }
    const dots = pts.map((p) => `<rect class="d${p.step.dmg ? ' r' : p.step.heal ? ' h' : ''}" x="${p.x - 3}" y="${p.y - 3}" width="6" height="6"/>`).join('');
    svg.innerHTML = `<defs><clipPath id="${uid}"><rect x="0" y="0" width="${W}" height="${H + 30}"/></clipPath>
      <linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a2f" stop-opacity=".35"/><stop offset="1" stop-color="#ff7a2f" stop-opacity="0"/></linearGradient></defs>
      ${grid}<g clip-path="url(#${uid})"><path d="${area}" fill="url(#${uid}g)" class="area"/><g class="segs" fill="none">${segs}</g>${dots}${low}</g>`;
    clip = svg.querySelector('clipPath rect');
    return pts;
  }

  // Reveal the HP line up to step k (inclusive); k = -1 hides it, k >= length shows all.
  function revealTo(k) {
    if (!clip) return;
    if (k >= pts.length - 1) { clip.setAttribute('width', svg.viewBox.baseVal?.width || 99999); clip.setAttribute('x', 0); return; }
    const x = k < 0 ? (pts[0]?.x ?? 0) - 30 : pts[k].x + 4;
    clip.setAttribute('width', Math.max(0, x));
  }

  return { el, steps, layoutHP, revealTo, points: () => pts };
}

// Make a laid-out trail interactive: hover/tap a step to read it, drag to pan (mouse).
export function makeInteractive(t, infoEl) {
  const scroller = t.el.querySelector('.trail-scroll');
  let active = null;
  const show = (b) => {
    const s = t.steps.find((x) => x.el === b)?.step;
    if (!s) return;
    if (active) active.classList.remove('active');
    active = b; b.classList.add('active');
    infoEl.innerHTML = stepText(s);
  };
  t.el.addEventListener('pointerover', (e) => { const b = e.target.closest('.tstep'); if (b && e.pointerType === 'mouse') show(b); });
  t.el.addEventListener('focusin', (e) => { const b = e.target.closest('.tstep'); if (b) show(b); });
  let drag = null, moved = false;
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) moved = true;
    scroller.scrollLeft = drag.sl - dx;
  };
  const onUp = () => { drag = null; removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); };
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, sl: scroller.scrollLeft }; moved = false;
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerup', onUp, { passive: true });
  });
  t.el.addEventListener('click', (e) => {
    const b = e.target.closest('.tstep');
    if (!b) return;
    if (moved) { moved = false; return; }
    show(b);
  });
  scroller.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.scrollWidth > scroller.clientWidth) { scroller.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  return {
    focusStep(i) {
      const s = t.steps.find((x) => x.step.i === i);
      if (!s) return;
      show(s.el);
      const r = s.el.getBoundingClientRect(), sr = scroller.getBoundingClientRect();
      scroller.scrollTo({ left: scroller.scrollLeft + (r.left - sr.left) - sr.width / 2 + r.width / 2, behavior: 'smooth' });
      s.el.classList.remove('ping'); void s.el.offsetWidth; s.el.classList.add('ping');
    },
  };
}

export function glyphLegendEl() {
  const d = document.createElement('div');
  d.className = 'glyph-legend';
  d.innerHTML = GLYPH_LEGEND.map(([k, label]) => `<span class="gl-i a-${k}"><span class="tt-glyph">${glyph(k)}</span>${label}</span>`).join('');
  return d;
}

export function numbersEl(story) {
  const d = document.createElement('div');
  d.className = 'v-numbers';
  d.innerHTML = (story.numbers || []).map((n) => `<div><b>${esc(n.v)}</b><span>${esc(n.k)}</span></div>`).join('');
  return d;
}

// Full read-only story block (Hall entry): epithet, crest + legend, highlights, trail.
export function storyBlock(entry) {
  const st = entry.story;
  const el = document.createElement('div');
  el.className = 'story-block';
  el.innerHTML = `
    <div class="sb-head">
      <div class="sb-crest"></div>
      <div class="sb-ep">
        <div class="v-pre">SEED <b>${esc(entry.seed)}</b> · ${esc(fmtDate(entry.date))}</div>
        <div class="v-epithet">${esc(st.epithet?.title)}</div>
        <div class="v-reason">${esc(st.epithet?.reason)}</div>
        <div class="sb-score">SCORE <b>${esc(entry.score)}</b> · OUT ON <b>${esc(entry.hp)}</b> HEALTH</div>
      </div>
    </div>
    <div class="sb-legend"></div>
    <h3>HIGHLIGHTS</h3><div class="sb-hl"></div>
    <h3>THE DESCENT</h3><div class="sb-trail"></div><div class="trail-info dim">${(st.trail || []).length ? 'Tap a card on the trail to see what happened.' : 'This run began before the deep kept records.'}</div>`;
  el.querySelector('.sb-crest').appendChild(crestEl(st.crest));
  el.querySelector('.sb-legend').appendChild(legendEl(st.crest));
  el.querySelector('.sb-hl').appendChild(highlightsEl(st));
  const t = trailEl(st);
  el.querySelector('.sb-trail').appendChild(t.el);
  const ix = makeInteractive(t, el.querySelector('.trail-info'));
  el.querySelector('.sb-hl').addEventListener('click', (e) => {
    const li = e.target.closest('.hl');
    if (li) ix.focusStep(Number(li.dataset.i));
  });
  return { el, mount() { try { t.layoutHP(); t.revealTo(Infinity); } catch { /* */ } } };
}

export function fmtDate(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()]} ${d.getFullYear()}`;
  } catch { return ''; }
}
