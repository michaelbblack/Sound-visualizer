// Small helpers shared by the interface files.
const SVG = 'http://www.w3.org/2000/svg';
function fill(e, props, kids) {
  for (const k in props || {}) { const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
export const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const whole = v => Math.round(v).toLocaleString('en-GB');
export const clock = hour => { const m = Math.round(((hour % 24 + 24) % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** Storage can be refused inside a sandboxed frame, so every access is guarded. */
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
};
/** A row of exclusive choices. set(value) updates it without firing. */
export function segmented(label, options, value, pick) {
  const btns = options.map(([v, text]) => h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => { set(v); pick(v); } }, text));
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label,
    onkeydown: e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (!d) return; e.preventDefault(); e.stopPropagation(); const b = btns[(btns.indexOf(document.activeElement) + d + btns.length) % btns.length]; b.focus(); b.click(); } }, btns);
  const set = v => btns.forEach(b => { const on = b.dataset.v === String(v); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  set(value); if (!btns.some(b => b.tabIndex === 0)) btns[0].tabIndex = 0;
  return { el, set };
}
