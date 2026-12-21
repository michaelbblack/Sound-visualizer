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
`?fast=1` plays animations ~10x faster, `?mute=1` starts muted.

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

## Layout

```
server.js              zero-dependency static server
public/
  index.html
  css/                 base (palette, panels, buttons, CRT), cards, table, screens, fx
  fonts/               Jersey 15 (SIL Open Font License, see Jersey15-OFL.txt)
  js/
    engine.js          pure rules engine (state in, state + events out)
    audio.js           WebAudio synth SFX + generative music
    bg.js              WebGL backdrop (CSS fallback)
    main.js            bootstrap: wiring, layout, settings, test hooks
    ui/
      table.js         DOM reconcile + event animations (watchdog-protected)
      input.js         hover tilt, tap, drag & drop, keyboard
      screens.js       title, how-to-play, settings, end screens
      cards.js         card DOM
      sprites.js       pixel-art bitmaps -> crisp SVG, flavour names
      fx.js            flying cards, popping numbers, slashes, stamps, banners
      particles.js     canvas pixel particles
      anim.js          WAAPI helpers, speed / reduced-motion / shake
      store.js         localStorage (settings, saved run, stats)
test/engine.test.js
```

Test hooks for automation: `window.__cinder = { getState(), act(action),
newGame(seed), ready }`.
