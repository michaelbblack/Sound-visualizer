# Sound Visualizer

Winamp-style, full-screen music visualizations driven by your **microphone**.
Pure HTML/CSS/JS — no build step, no dependencies.

## Running it

Microphone access requires a **secure context**, so serve the folder over
`localhost` (or HTTPS) rather than opening `index.html` directly:

```bash
# any static server works, e.g.:
python3 -m http.server 8000
# then open http://localhost:8000
```

There is nothing to choose. The page opens straight into a random
visualization, asks for the microphone, and moves to another one every 16 bars
for as long as it stays open. Each is shown once before any repeats. Until the
browser lets the microphone through (some need one click, tap or key press
first) the scenes run on a silent built-in pattern, and a small hint says what
is missing.

It runs as a presentation: no names, menus or messages over the picture. The
first click or key press fills the screen; `Esc` leaves, `F` returns. The
cursor stays hidden, and a small control bar appears only when the pointer (or
a finger) goes to the bottom edge of the screen. Installed as an app (Chrome's
"Install", Safari's "Add to Dock" or "Add to Home Screen"), it opens without
any browser around it.

## Visualizations

| # | Name | Vibe |
|---|------|------|
| 1 | Meme Cycle | A playlist of dance memes, each scrubbed to the beat and played inside a rendered venue it lights up: a festival LED stage, a wall of old televisions, a rainy neon street |
| 2 | Spectrum City | A modelled waterfront city at dusk: kicks make the whole skyline leap, the bass line raises a district that follows its pitch, snares scissor the searchlights, hi-hats glint in windows, melodies fly a light over the roofs |
| 3 | Laser Hall | Lasers in a hazy concrete hall: kicks slam the light sheets down, bass holds them in one big wave, snares crack the beams to new places, melodies climb the walls |
| 4 | Solar Corona | A boiling star: kicks swell it and send a dark shock through the plasma, bass raises a hill of fire that walks round the limb, snares ignite filaments, notes throw ropes |
| 5 | Jewel Kaleidoscope | Ray-traced gems and gold tumbling in a mirrored chamber, folded into an endless rose window |
| 6 | Harbour Fireworks | Fireworks over an old harbour town that they light up: kicks open the shells, bass holds golden fountains along the barges, snares cross silver blades low over the water, melodies draw a comet's stroke |
| 7 | Event Horizon | A black hole with real light bending: kicks add mass, bass bends the whole disc and drives the jets, snares flare on one side, notes light a ring |
| 8 | Spectre Mosaic | A real aperiodic Spectre tiling (the 2023 monotile) as moving 3D slabs of enamel, gold and glass over molten light |
| 9 | Liquid Chrome | Raymarched ferrofluid in a dark studio: spikes follow the spectrum, softboxes and neon reflect in its surface and in the rippling floor |
| 10 | Aurora Fjord | Low flight over dark water between snowy ridges, under volumetric aurora curtains drawn by the spectrum |
| 11 | Strange Attractors | Hundreds of thousands of points of light strung into silk, reshaping between chaotic attractors and mathematical forms |
| 12 | Ink Storm | A real fluid simulation: luminous inks jet, collide and curl, each emitter driven by its own band |
| 13 | Fractal Cathedral | Endless flight down a raymarched fractal nave whose seams light up in waves on the beat |
| 14 | Slipstream | A jet flat out down a flooded basalt canyon at sunset. The music throws up what is in its way one beat ahead, and it always just misses: kicks raise stands of columns, snares thrust crystal lances across, notes string glowing lines, hi-hats send splinters past, bass heaves the banks |
| 15 | Monolith Run | House-sized slabs of marble and travertine topple in an endless run across a shallow lake in morning sun: each kick drives one into the next in a wall of spray, snares shear blocks off, bass heaves the water, hi-hats chip the stone, notes ring brass rods |
| 16 | Drop Forge | A steam hammer beats a white-hot block into a bar and then a great ring: kicks are the blows and the steel keeps every one, snares clap the side rams in, bass opens the furnace, hi-hats skitter over the scale, notes run molten metal down the channel |
| 17 | Heavy Weather | A rusty trawler, lamps lit, in mountainous seas at night: kicks slam the bow down and raise the next wave, bass is the swell, snares are lightning, hi-hats the rain, notes swing the lighthouse beam |
| 18 | Movement | Inside an open mechanical watch, 52 meshing wheels on four decks: kicks jump the gear train and throw wheels up their shafts, bass lifts them by turns and shakes the picture, snares strike the gong, hi-hats tick the star wheels, notes light a shaft of rubies, and a drop pulls the whole watch apart |
| 19 | Perpetual Motion | A mirror-steel ball races down an endless machine of brass, walnut and marble: kicks fire the piston that launches it over a gap, bass lurches the flywheels and flexes the track, snares snap a gate shut behind it, hi-hats tick the ratchets, notes swing in glowing tuned bars, and a drop plunges it through a gear train |
| 20 | Speaker Cathedral | A nave walled with vintage loudspeakers: bass pumps the cones, kicks punch them all and blast off the dust, snares rake stage lamps across the wall, hi-hats flick the tweeters, notes light the valves, and a drop slides the whole wall open |
| 21 | The Deep | A humpback whale glides through a dark trench among glowing jellyfish: bass heaves the whale and the water, kicks send pressure waves that bend the light and scatter the fish, snares turn the shoal to silver, hi-hats spark in the plankton, notes light the jellyfish, and a drop lifts the whale past the lens |

## Controls

| Input | Action |
|-------|--------|
| `→`, `Space`, `Enter`, `Page Down`, click, tap, swipe left | Next visualization |
| `←`, `Backspace`, `Page Up`, swipe right | Back to the previous one |
| `↑` / `↓` | Sensitivity up / down (remembered) |
| `S` | Sound source: the microphone, any other input (a mixer, or a virtual cable such as BlackHole), or the computer's own sound |
| `F` | Toggle fullscreen |
| `B` | Toggle the live BPM readout |
| `I` | Toggle the render-info readout: output resolution, render scale, frame rate |

Skipping never stops the automatic cycle. A presentation clicker works, since
it sends `Page Up` / `Page Down`.

## On a TV or projector

The picture is drawn at the display's real pixel resolution, up to 4K. For
the sharpest result:

- Drive the screen from a computer (HDMI or a wireless display), open the
  page in a browser window on that screen and press `F` for fullscreen.
  Mirroring a phone sends the phone's picture, at the phone's shape.
- Quality adjusts itself to the computer, holding a steady 60 frames a second.
  It has 13 levels: 6 is standard, lower ones trade sharpness for speed, and
  higher ones add resolution up to native 4K, supersampling, and finer detail
  inside each scene. A fast computer climbs within the first seconds of a
  scene. What each scene could hold is remembered, so later runs start there.
- Press `I` to see the resolution drawn, the quality level and the frame rate.
- Query parameters for testing: `?quality=1` to `?quality=13` pins the level,
  `?scale=0.5` pins the render scale,
  `?dpr=1` pins the pixel ratio, `?fx=0` turns the finishing pass off,
  `?memes=sd` / `?memes=hd` forces the meme source.

## How it works

- `js/lib/hearing.js` — tells the instruments apart instead of measuring
  loudness: kick, snare, hi-hat and new notes as separate hits, plus the held
  bass line and lead with their pitch, each judged against that part of the
  spectrum's own recent range. Every scene gives each of them its own kind of
  motion, with most of the weight on kick and bass. `node
  tools/hearing/test.mjs` scores it against a synthetic band.
- `js/audio.js` — Web Audio `AnalyserNode` over the mic stream (behind an
  auto-gain stage so quiet real-world mics still drive the visuals); derives
  smoothed bass/mid/treble/level bands plus **tempo tracking by envelope
  autocorrelation**: every frame records an onset-strength sample (spectral
  flux); every 2s the last ~8s of that envelope is autocorrelated over the
  70–180 BPM range (with harmonic scoring and parabolic refinement) to find
  the tempo, and a comb filter finds the beat *phase*. A phase-locked
  metronome then fires perfectly regular beats on that grid. It times the
  meme loops and the scene changes; what is actually played comes from
  `hearing.js`.
- `js/lib/stage.js` — owns resolution. The visible canvas is backed at
  native pixels; a quality governor moves each scene up and down the quality
  ladder to hold the frame rate.
  Phones draw at most 1.2 megapixels and never queue more than two frames.
- `js/lib/crashguard.js` — phones only: notes which scene was playing when the
  browser closed the page. That scene comes back at low quality, and after a
  second time sits out for a week or until the next version.
- `js/lib/finisher.js` — the WebGL2 pass between the scene and the screen:
  multi-scale bloom (so glow is real light spread, not a canvas shadow),
  dithering that removes the banding dark gradients show on large panels,
  resampling and a light sharpen. Each visualization sets its own amounts
  through an `fx` object.
- `js/lib/glhost.js` — one WebGL2 context shared by all the GPU scenes, with
  asynchronous shader compilation, an audio texture and pixel caps that follow
  the quality governor.
- `js/visualizations/*.js` — each visualization is a small class with a
  `draw({ctx, audio, w, h, u, dt, t})` method; add your own and register it
  in `js/main.js`. `u` is the unit scale (1 at 1080p, 2 at 4K): multiply
  anything sized in pixels by it.
- The Meme Cycle scene rotates through `assets/memes/playlist.json`. Each
  meme is a set of independent frames *scrubbed* to the beat: each loop is
  pinned to an even number of beats and each beat advances it by exactly one
  beat's worth, so footfalls stay on rhythm even as tempo drifts. Each visit
  shows a single meme for up to its `beats` count (whole loops, about half as
  long as other scenes), then the show moves on; the next visit brings a meme
  not seen yet. Small screens play the original GIFs, decoded by a hand-rolled
  GIF89a/LZW decoder (`js/lib/gif.js`). Larger ones play **HD frame packs**
  (`assets/memes/hd/`, loaded by `js/lib/framepack.js`): the same loops
  AI-upscaled to about 1280 px, decoded a few frames ahead of the playhead.
  **Add your own:** drop an animated GIF into `assets/memes/`, add a line to
  `playlist.json`, and build its HD pack with `tools/hd-memes` (see the
  README there). Single-frame GIFs are skipped with a console warning.
- `assets/scenes/` holds the baked models and plates of Spectrum City and
  Harbour Fireworks, all made by the scripts in `tools/skyline` and
  `tools/fireworks` (see `tools/fireworks/README.md`). Both scenes still run,
  only plainer, if those files are missing.
- `js/main.js` runs the show: a shuffled order that never repeats until every
  scene has been seen, a change every 64 beats (or 50s without a beat), the
  next scene's shaders and files prepared in advance, microphone
  reconnection, and a screen wake lock.
- `js/lib/sourcemenu.js` is the sound source menu. The chosen input is
  remembered per browser and falls back to the microphone while it is
  unplugged; sharing the computer's own sound (Chromium on a desktop; macOS
  needs 14.2 or later) has to be allowed on every visit, so it is not.
- `js/lib/autopilot.js` stands in for the microphone until one is live.
- `js/lib/glhost.js` is the single WebGL2 context the GPU scenes share, with
  asynchronous shader compilation and an audio texture.
