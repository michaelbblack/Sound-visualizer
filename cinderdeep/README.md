# Cinderdeep

A solo dungeon-crawl card game played with a 44-card deck, dressed up as a loud
little arcade card game: chunky pixel type, a swirling shader backdrop, a CRT
overlay, cards that bob, tilt and spring, screen shake, popping numbers and a
generative synth soundtrack. All card art and sound is drawn or synthesized
in code (the one asset is a pixel font). No build step, no runtime
dependencies, no network requests at runtime.

*44 cards. 20 health. One way down.*

## Run

```sh
npm start          # serves public/ on $PORT (default 3000)
npm test           # rules-engine tests (node --test)
```

Then open http://localhost:3000.

URL options: `?seed=ABC123` starts straight into a run with that seed,
`?fast=1` plays animations ~10x faster, `?mute=1` starts muted,
`?audiodebug=1` shows a small live readout of the audio state (for
diagnosing sound problems on a device).

## How to play

- Clubs and spades are **monsters** (2–10, J 11, Q 12, K 13, A 14), diamonds are
  **weapons** (2–10), hearts are **potions** (2–10). You have 20 health.
- Each room deals 4 cards. Take them one at a time; when one card is left, the
  room is cleared and refilled from the deck.
- Weapon: equip it (the old one and its slain stack are discarded).
  Potion: heal its value — only the first potion per room works.
  Monster: bare hands = full damage; with your weapon = monster − weapon, and the
  weapon can then only hit monsters strictly weaker than the last one it slew.
- Flee a room before taking any card (never twice in a row): its cards go to
  the bottom of the deck.
- **Loot**: weapon kill = value × NERVE, bare-hand kill = 2 × value × NERVE.
  NERVE rises by 1 per room cleared and resets to ×1 when you flee.
  Escaping alive adds health × 25.

## Controls

- **Mouse / touch**: tap a card to see its options with exact costs (lethal
  options carry a skull); tap it again for the safe default. Or drag it onto
  the weapon rack (equip / fight with weapon) or the heart (drink / bare hands).
- **Keyboard**: `1`–`4` select a card, `W` weapon, `B` bare hands,
  `E`/`Enter` default action, `F` flee, `Esc` deselect, `M` mute.

Progress is saved to `localStorage` after every action (CONTINUE on the title
screen), along with settings and lifetime stats.

## Escaping

A win plays a victory sequence that goes at the player's pace: it stops and
waits, with no time limit, after the epithet, at every highlight of the descent
and after the crest (tap / click / Enter / Space / → continues; a tap while
something animates finishes it and runs to the next stop; SKIP or Esc jumps to
the end; reduced motion goes straight to the end; `?fast=1` auto-continues
after a short beat). WATCH AGAIN on the win screen and in the Hall replays the
descent the same way. It shows the
headline, an **epithet** for how you played ("THE BARE-KNUCKLE GIANT-SLAYER"),
the whole descent replayed as a ribbon of cards over your health line with the
run's highlights called out, and a pixel-art **crest** forged from the run.
Every part of the crest means something (shape = playstyle, charge = the weapon
you carried out, gold pips = elites slain bare-handed, flames = peak nerve,
scars = how close death came, gilt border = never fled / notches = rooms fled,
drips = wasted potions, field colours = the seed). Crests are kept in the
**Hall of Escapes** on the title screen, each opening to that run's story.

## Layout

```
server.js              zero-dependency static server
public/
  index.html
  css/                 base (palette, panels, buttons, CRT), cards, table, screens, fx
  fonts/               Jersey 15 (SIL Open Font License, see Jersey15-OFL.txt)
  js/
    engine.js          pure rules engine (state in, state + events out; keeps a run log)
    story.js           pure: run log -> epithet, highlights, trail, crest spec
    crest.js           pure: crest spec -> pixel-art bitmap layers
    audio.js           WebAudio synth SFX + generative music
    bg.js              WebGL backdrop (CSS fallback)
    main.js            bootstrap: wiring, layout, settings, test hooks
    ui/
      table.js         DOM reconcile + event animations (watchdog-protected)
      input.js         hover tilt, tap, drag & drop, keyboard
      screens.js       title, how-to-play, settings, end screens, Hall of Escapes
      victory.js       the victory sequence + composed win screen (watchdog-protected)
      storyview.js     crest / trail / highlights renderers (win screen + Hall)
      hall.js          Hall of Escapes grid
      cards.js         card DOM
      sprites.js       pixel-art bitmaps -> crisp SVG, flavour names
      fx.js            flying cards, popping numbers, slashes, stamps, banners
      particles.js     canvas pixel particles
      anim.js          WAAPI helpers, speed / reduced-motion / shake
      store.js         localStorage (settings, saved run, stats, Hall)
test/engine.test.js
test/story.test.js     run log + story/crest tests (fixtures/winning-runs.json)
```

Test hooks for automation: `window.__cinder = { getState(), act(action),
newGame(seed), ready }`. Setting `globalThis.__cinderFault` to a beat name
(`escape`, `epithet`, `descent`, `crest`, or `stall-<beat>`) before a win forces a
failure inside the victory sequence, to check the composed screen still appears.

## The Tale (hidden)

Certain wins unlock an animated film of the run: a final score of 1500 or more,
15 or more health left, or never fleeing a room. A gold ★ THE TALE button
appears on the win screen and on that escape in the Hall. `js/film/script.js`
turns the saved story into a timed screenplay (pure, tested), `js/film/render.js`
draws any moment of it on a canvas, and `js/ui/filmview.js` plays it with live
sound. The cards, order, damage and callbacks are the run's own; the places, the
campfire and the narration are invented.
