/**
 * CrashGuard: remembers which scene was playing when a phone's browser closed
 * the page ("This webpage was reloaded because a problem occurred").
 *
 * No event announces that, so the guard keeps a note in localStorage while a
 * scene is on screen and clears it whenever the page is hidden or left. A note
 * still there at start-up means that scene went down with the page. After the
 * first time it runs at a low quality level, after the second it sits out.
 * Notes are forgotten after a week, and with every new version of the app.
 */
const NOTE = 'playing';
const LIST = 'crashes';
const VERSION = new URL(import.meta.url).search;
const WEEK = 7 * 864e5;
const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => {
  try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { /* private mode */ }
};

export class CrashGuard {
  constructor() {
    this.count = {};
    if (!PHONE) return;
    const list = read(LIST);
    if (list?.version === VERSION && Date.now() - list.at < WEEK) this.count = list.count || {};
    const note = read(NOTE);
    if (note?.version === VERSION && note.scene) {
      this.count[note.scene] = (this.count[note.scene] || 0) + 1;
      write(LIST, { version: VERSION, at: Date.now(), count: this.count });
    }
    write(NOTE, null);
    const settle = () => write(NOTE, document.hidden ? null : this.note);
    document.addEventListener('visibilitychange', settle);
    window.addEventListener('pagehide', () => write(NOTE, null));
    window.addEventListener('pageshow', settle);
  }

  /** The scene now on screen. */
  enter(scene) {
    if (!PHONE) return;
    this.note = { version: VERSION, scene };
    if (!document.hidden) write(NOTE, this.note);
  }

  /** Highest quality level (from 0) the scene may use; undefined: no limit. */
  cap(scene) { return this.count[scene] ? 1 : undefined; }

  /** Has it happened twice? Never bars more than a few: then the scenes are not to blame. */
  barred(scene) {
    const out = Object.keys(this.count).filter((k) => this.count[k] >= 2);
    return out.length < 5 && out.includes(scene);
  }
}
