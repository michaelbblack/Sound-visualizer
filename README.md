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

## Visualizations

| # | Name | Vibe |
|---|------|------|
| 1 | Spectrum Bars (Classic) | Full-width, center-mirrored green-to-red LED analyzer with falling peak caps over a MilkDrop-style warp-feedback aura |
| 2 | Oscilloscope | The live waveform as glowing ink in a per-pixel feedback warp: every trace keeps flowing, folding and dissolving; the warp preset mutates every 16 beats |
| 3 | Radial Burst | A mirrored spectrum sun: tapered wedges around a waveform ring, peak-hold dots, beat shock rings and outward dust that fill a wide screen |
| 4 | Psychedelic Feedback | Kaleidoscopic tunnel: waveform chords and spectrum beads folded into an N-fold mandala that converges on a vanishing point |
| 5 | Beat Fireworks | A firework shell on every beat (peony, ring, willow, crackle), a big one on each downbeat, with gravity, drag and trails |
| 6 | Starfield Warp | Hyperspace star streaks over a slowly turning nebula; speed follows the music |
| 7 | Pulse Rings (BPM) | Beat-emitted rings paced to the bar, metronome core with a live BPM readout and a beat dial |
| 8 | Meme Cycle | Rotates through a playlist of memes in random order, each beat-scrubbed, cutting between them on the beat; HD frames on large screens, over a wash of the picture's own colours |
| 9 | Spectre Diffraction Bloom | Flight over a real Spectre aperiodic tiling (2023 monotile, true substitution rules) morphing into its computed Fourier diffraction pattern — Bragg peaks stream past as a star tunnel |
| 10 | Liquid Chrome | Raymarched ferrofluid in a dark studio: spikes follow the spectrum, softboxes and neon reflect in its surface and in the rippling floor |
| 11 | Aurora Fjord | Low flight over dark water between snowy ridges, under volumetric aurora curtains drawn by the spectrum |
| 12 | Strange Attractors | Hundreds of thousands of points of light strung into silk, reshaping between chaotic attractors and mathematical forms |
| 13 | Ink Storm | A real fluid simulation: luminous inks jet, collide and curl, each emitter driven by its own band |
| 14 | Fractal Cathedral | Endless flight down a raymarched fractal nave whose seams light up in waves on the beat |

## Controls

| Input | Action |
|-------|--------|
| `→`, `Space`, `Enter`, `Page Down`, click, tap, swipe left | Next visualization |
| `←`, `Backspace`, `Page Up`, swipe right | Back to the previous one |
| `↑` / `↓` | Microphone sensitivity up / down (remembered) |
| `F` | Toggle fullscreen |
| `B` | Toggle the live BPM readout |
| `I` | Toggle the render-info readout: output resolution, render scale, frame rate |

Skipping never stops the automatic cycle. A presentation clicker works, since
it sends `Page Up` / `Page Down`. A small control bar appears on mouse
movement and fades, with the cursor, after a moment.

## On a TV or projector

The picture is drawn at the display's real pixel resolution, up to 4K. For
the sharpest result:

- Drive the screen from a computer (HDMI or a wireless display), open the
  page in a browser window on that screen and press `F` for fullscreen.
  Mirroring a phone sends the phone's picture, at the phone's shape.
- Press `I` to see what is actually being rendered. `3840x2160 · render
  100%` means native 4K. If frames run long, the render scale steps down
  automatically (and back up when there is headroom) so motion stays smooth;
  a lower percentage there means the computer's GPU is the limit.
- Query parameters for testing: `?scale=0.5` pins the render scale,
  `?dpr=1` pins the pixel ratio, `?fx=0` turns the finishing pass off,
  `?memes=sd` / `?memes=hd` forces the meme source.

## How it works

- `js/audio.js` — Web Audio `AnalyserNode` over the mic stream (behind an
  auto-gain stage so quiet real-world mics still drive the visuals); derives
  smoothed bass/mid/treble/level bands plus **tempo tracking by envelope
  autocorrelation**: every frame records an onset-strength sample (spectral
  flux); every 2s the last ~8s of that envelope is autocorrelated over the
  70–180 BPM range (with harmonic scoring and parabolic refinement) to find
  the tempo, and a comb filter finds the beat *phase*. A phase-locked
  metronome then fires perfectly regular beats on that grid — robust with
  real microphones, where individual kick attacks are too smeared to detect
  reliably. Several visualizations pump with the beat phase (tempo-locked)
  rather than a fixed decay.
- `js/lib/stage.js` — owns resolution. The visible canvas is backed at
  native pixels; visualizations draw into a separate scene canvas whose size
  a quality governor adjusts to hold the frame rate.
- `js/lib/finisher.js` — the WebGL2 pass between the scene and the screen:
  multi-scale bloom (so glow is real light spread, not a canvas shadow),
  dithering that removes the banding dark gradients show on large panels,
  resampling and a light sharpen. Each visualization sets its own amounts
  through an `fx` object.
- `js/lib/warpfx.js` — the per-pixel feedback engine behind Spectrum Bars,
  Oscilloscope and Psychedelic Feedback. It runs at three quarters of the
  output resolution in half-float buffers, with motion normalised to 60 Hz.
- `js/visualizations/*.js` — each visualization is a small class with a
  `draw({ctx, audio, w, h, u, dt, t})` method; add your own and register it
  in `js/main.js`. `u` is the unit scale (1 at 1080p, 2 at 4K): multiply
  anything sized in pixels by it.
- The Meme Cycle scene rotates through `assets/memes/playlist.json`. Each
  meme is a set of independent frames *scrubbed* to the beat: each loop is
  pinned to an even number of beats and each beat advances it by exactly one
  beat's worth, so footfalls stay on rhythm even as tempo drifts. Each meme
  holds for its `beats` count, then the next beat hard-cuts to a random
  other meme. Small screens play the original GIFs, decoded by a hand-rolled
  GIF89a/LZW decoder (`js/lib/gif.js`). Larger ones play **HD frame packs**
  (`assets/memes/hd/`, loaded by `js/lib/framepack.js`): the same loops
  AI-upscaled to about 1280 px, decoded a few frames ahead of the playhead.
  **Add your own:** drop an animated GIF into `assets/memes/`, add a line to
  `playlist.json`, and build its HD pack with `tools/hd-memes` (see the
  README there). Single-frame GIFs are skipped with a console warning.
- `js/main.js` runs the show: a shuffled order that never repeats until every
  scene has been seen, a change every 64 beats (or 50s without a beat), the
  next scene's shaders and files prepared in advance, microphone
  reconnection, and a screen wake lock.
- `js/lib/autopilot.js` stands in for the microphone until one is live.
- `js/lib/glhost.js` is the single WebGL2 context the GPU scenes share, with
  asynchronous shader compilation and an audio texture.
