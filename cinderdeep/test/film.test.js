import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newGame, act } from '../public/js/engine.js';
import { buildStory } from '../public/js/story.js';
import { buildFilm, filmReason } from '../public/js/film/script.js';
import { SFX_NAMES } from '../public/js/audio.js';

const RUNS = JSON.parse(readFileSync(new URL('./fixtures/winning-runs.json', import.meta.url)));
const play = (r) => { let s = newGame(r.seed).state; for (const a of r.actions) s = act(s, a).state; return s; };

test('every winning fixture becomes a continuous, faithful film', () => {
  for (const r of RUNS) {
    const s = play(r), story = JSON.parse(JSON.stringify(buildStory(s, { score: 900 })));
    const f = buildFilm(story, { no: 3, score: 900, hp: s.hp });
    assert.ok(f.dur > 80 && f.dur < 200, `${r.seed}: ${f.dur}s`);
    f.segs.reduce((p, g) => { assert.ok(Math.abs(g.t0 - p.t1) < 0.02 && g.t1 >= g.t0, `${r.seed} gap at ${g.t0}`); return g; }, { t1: f.intro });
    assert.ok(Math.abs(f.segs.at(-1).t1 - f.out) < 0.2);
    assert.equal(f.hpEv.at(-1).v, s.hp);
    assert.equal(f.encs.filter((e) => e.card).length, 44);
    if (f.roll) { // the "once ran from" count covers every kill in the streak, from any room
      const said = f.caps.find((c) => c.tag === 'ON A ROLL').lines[1], shown = f.roll.fled.filter(Boolean).length;
      assert.equal(!!said, shown > 0);
      const n = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN'].indexOf(said.split(' ')[0]);
      if (said && !said.startsWith('EVERY')) assert.ok(n >= shown, `${r.seed}: says ${n}, shows ${shown}`);
    }
    for (const c of f.caps) { assert.ok(c.t1 > c.t0); assert.doesNotMatch(c.lines.join(' '), /undefined|NaN|SOMETHING/); }
    for (let i = 1; i < f.caps.length; i++) assert.ok(f.caps[i].t0 >= f.caps[i - 1].t1 - 0.11, `${r.seed} captions overlap`);
    for (const e of f.sfx) { assert.ok(SFX_NAMES.includes(e.name)); assert.ok(e.at >= 0 && e.at < f.dur); }
    assert.deepEqual(f, buildFilm(story, { no: 3, score: 900, hp: s.hp }));
  }
});

test('the film only unlocks on standout, fully recorded wins', () => {
  const fled = { trail: [{ fled: true }] }, stood = { trail: [{ fled: false }] };
  assert.equal(filmReason(fled, { score: 1499, hp: 14 }), '');
  assert.equal(filmReason(fled, { score: 1500, hp: 1 }), 'score');
  assert.equal(filmReason(fled, { score: 1, hp: 15 }), 'health');
  assert.equal(filmReason(fled, { score: 1198, hp: 16 }), 'health');
  assert.equal(filmReason(stood, { score: 1, hp: 1 }), 'stand');
  assert.equal(filmReason({ ...stood, partial: true }, { score: 5000, hp: 20 }), '');
  assert.equal(filmReason(null, { score: 5000 }), '');
});
