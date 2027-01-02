/**
 * The sound source menu (S, or the button in the control bar): which input the
 * visuals listen to, whether sound is arriving from it, and how long to hold
 * the picture back for speakers that lag behind. It only shows and reports;
 * main.js does the connecting.
 */

/** Only Chromium can hand over the computer's own sound, and says so here. */
export const CAN_SHARE = !!navigator.mediaDevices?.getDisplayMedia
  && !!navigator.mediaDevices.getSupportedConstraints?.().suppressLocalAudioPlayback;

/** Browsers add notes such as "(Virtual)" or "(05ac:1234)" to device names. */
export const tidy = (label) => label.replace(/\s*\((virtual|built-in|[0-9a-f]{4}:[0-9a-f]{4})\)/gi, '').trim();

/** Real inputs, without Chrome's aliases for the system's choice. */
export async function inputs() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput' && d.label && d.deviceId && !['default', 'communications'].includes(d.deviceId));
  } catch { return []; }
}

const IDLE = 20;  // seconds without a touch before it leaves the picture

export class SourceMenu {
  /** on: { pick(source), delay(ms), state() -> { kind, id, name, live, level, delay } } */
  constructor(box, on) {
    this.box = box;
    this.on = on;
    this.open = false;
    this.quiet = 0;
    this.idle = 0;
    this.list = box.querySelector('.sources');
    this.meter = box.querySelector('.source-level i');
    this.status = box.querySelector('.source-status');
    this.slider = box.querySelector('input');
    this.ms = box.querySelector('output');
    this.slider.addEventListener('input', () => { on.delay(Number(this.slider.value)); this._delay(); });
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'input']) box.addEventListener(ev, () => { this.idle = 0; });
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open;
    this.idle = this.quiet = 0;
    this.box.classList.toggle('hidden', !open);
    if (open) this.refresh(true);
    else document.activeElement?.blur?.();
  }

  async refresh(focus = false) {
    if (!this.open) return;
    const turn = this.turn = (this.turn || 0) + 1;
    const found = await inputs();
    if (turn !== this.turn || !this.open) return;
    const s = this.on.state();
    const held = focus ? null : this.list.querySelector(':focus')?.dataset.key;
    const rows = [{ kind: 'input', id: '', label: '', name: 'Microphone', note: s.kind === 'input' && !s.id && s.name ? s.name : 'The one this device normally uses' }];
    for (const d of found) rows.push({ kind: 'input', id: d.deviceId, label: d.label, name: tidy(d.label) });
    if (CAN_SHARE) rows.push({ kind: 'system', id: '', label: '', name: 'This computer’s sound', note: 'Choose a screen and switch on its audio. Asked each time' });
    this.list.replaceChildren(...rows.map((r) => {
      const b = document.createElement('button');
      const on = r.kind === s.kind && (r.kind === 'system' || r.id === s.id);
      b.type = 'button';
      b.dataset.key = r.kind + r.id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(on));
      b.append(r.name);
      if (r.note) {
        const small = document.createElement('small');
        small.textContent = r.note;
        b.append(small);
      }
      // straight from the click: sharing is only allowed then
      b.addEventListener('click', () => this.on.pick({ kind: r.kind, id: r.id, label: r.label }));
      return b;
    }));
    const all = [...this.list.children];
    if (focus) (all.find((b) => b.getAttribute('aria-checked') === 'true') || all[0]).focus();
    else if (held) all.find((b) => b.dataset.key === held)?.focus();
    this.slider.value = s.delay;
    this._delay();
    this.quiet = 0;
  }

  _delay() { this.ms.textContent = `${this.slider.value} ms`; }

  /** Keys while it is open. True if this one was meant for the menu. */
  key(e) {
    const onSlider = document.activeElement === this.slider;
    if (e.key === 'Escape' || e.key === 's' || e.key === 'S') this.toggle(false);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const all = [...this.list.children, this.slider];
      const at = all.indexOf(document.activeElement);
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
    } else if (onSlider && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return true; // the slider's own
    else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab') return true;            // the button's own
    else return false;
    e.preventDefault();
    return true;
  }

  /** Once per frame. */
  tick(dt) {
    if (!this.open) return;
    this.idle += dt;
    if (this.idle > IDLE) { this.toggle(false); return; }
    const s = this.on.state();
    this.meter.style.transform = `scaleX(${Math.min(1, s.level * 3.2)})`;
    this.quiet = s.live && s.level < 0.01 ? this.quiet + dt : 0;
    const text = !s.live ? 'Not listening yet' : this.quiet > 2 ? 'No sound arriving. Is something playing?' : 'Listening';
    if (this.status.textContent !== text) this.status.textContent = text;
  }
}
