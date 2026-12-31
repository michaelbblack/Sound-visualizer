# The Line: engineering brief

A realistic, walkable, real-time reconstruction of NEOM's The Line. Plain ES modules, three.js r180
(vendored, WebGL2), no build step, no network requests at run time. Read `js/config.js`, `js/layout.js`,
`js/core/shared.js`, `js/core/chunks.js`, `js/main.js` first: they are the contract.

**Look**: docs/ART.md comes first and wins. Background: read `/tmp/claude-0/s/450599321351/scratchpad/research-visual.md`. In short: perfect order outside
(one ruler-straight mirror), a ravine inside. White GRC, warm sand concrete, pale timber soffits, a little
bronze, glass; green on every upward face; tiny people in huge voids; one warm sun, cool sky fill; haze
separates the layers. Never flat boxes with one colour, never cyberpunk neon, never cartoon.

**The physics is part of the point.** Show the design honestly, including what was wrong with it:
1. *Light.* Two 500 m blades face each other across 80 m or less. The lower grounds are in shade nearly all day and
   need artificial light even at noon (`lnArt()` in GLSL returns that level); the roof bakes.
2. *Transit.* 170 km in 20 minutes is 510 km/h on average, so about 591 km/h at cruise with 1 m/s2 and no stops
   at all. Hence parallel express and local tunnels in rock, 49 local stations (9 of them express) and big lift
   transfer halls under them.
3. *Wind.* A flat 500 m wall takes a huge side load in desert gales.
4. *The chandelier* is a 30-storey pendulum.

## Coordinates
Metres. +x inland (east, bearing 95.9), +y up, +z right-hand side when looking inland (south). y = 0 is the canyon floor.
Absolute position along the line is `X` (JS double); render x is `ctx.rx(X)` = X - ctx.originX. The origin moves in
steps of 1400 m: listen to `ctx.on('rebase')` or, simpler, set mover positions from `ctx.rx(X)` every frame.
Textures mapped by render-space position are seamless across rebases if their period divides 1400 and 140 (e.g. 1, 2, 2.5, 4, 5, 7, 10).

Section of each half (mirrored): canyon edge/railing |z|=26, boulevard 26-44, building face 44, outer glass 100
(inside plane 97.5). Decks fill y=100k-16..100k from |z|=26 to 97.5 for k=1..5 (5 is the roof). Bays are 140 m, core at x=0:
tower |x|<9, 44<|z|<62, full height, lift doors on the canyon face at |z|=44.

### Clearances (bay-local) everyone must respect
- Lift lobby: |x|<11, 36<|z|<44 on every ground: no planting, furniture or volumes. In front of the core (|x|<11) nothing
  may have |z|<44 at any height except the decks and lifts themselves.
- Boulevard headroom: nothing solid with |z|<44 from deck top to +14 m except railings, furniture, trees, guideway columns.
- Shuttle envelope (levels 1-4): |z| 28-32, y from deck+5.5 to deck+10. Trees in beds at |z| 32-35 must keep their crowns out of it (lean to the building side) or stay under 5 m.
- Above +14 m buildings may jut out over the boulevard to |z| >= 12, staying on their own side, mostly 18-40. Average gap about 45 m so sky stays visible.
- Sideways-lift lane: tube 3.4 m square centred |z|=28, y=deck-9 inside the deck zone, visible through the open truss fascia.
- Bay kinds: `std`; `harbour` (bays 3-8: ordinary except nobody but marina.js builds anything below y=84); `gate` (bays 0-2: marina.js only).

## Ownership (edit only your files; read anything)
| Module | File(s) |
|---|---|
| light | core/shared.js, sky.js, pipeline.js, shadows.js, materials.js |
| buildings | world/buildings.js |
| public | world/public.js |
| greenery | world/greenery.js |
| exterior | world/exterior.js |
| heroes | world/hero-garden.js, hero-park.js, hero-falls.js (one engineer each; see HEROES in layout.js) |
| marina | world/marina.js |
| lifts, shuttles | systems/lifts.js, systems/shuttles.js |
| rail | systems/rail.js |
| people | systems/people.js |
| ui | ui/*, css/*, index.html, places.js |
| climate, audio | systems/climate.js, systems/audio.js |
| architect (main session) | config.js, layout.js, main.js, modules.js, core/chunks.js, core/player.js, core/assets.js, tools/ |
You may add extra files beside yours, prefixed with your module name (`world/buildings-facade.js`). If you need a contract
change, work round it and say so in your final report; a small, clearly safe bug fix in an architect file is fine if you report it exactly.
Do not commit, stash, reset or switch git branches: several engineers share this working tree.

## Module interface
`export async function create(ctx)` returns any of:
- `buildVariant(v, lod, kind)` / `buildBay(i, lod)` → Part (see chunks.js). Geometry is cached per variant and shared by all bays with that variant, so per-bay differences must come from the shader (hash of world position + uOriginX) or `buildBay`.
- `update(dt, ctx)`, `interactables(player)` → `[{X,y,z,r,label,act()}]` (press E), and anything others should call.
- ctx: scene, camera, renderer, U (shared uniforms), q (quality: name, density 0..1), player, chunks, env (hour, night, elevation), sky, ui, systems, on/emit, rx(), nearest(), setHour().
- Riding: `player.mount({name, step(dt,p), pose(), walk, eject()})`, `player.dismount(X,y,z)`; `ctx.ui.choose({title, options:[{label,sub,value,disabled}]})` → Promise(value|null); `ctx.ui.trip({title, detail, progress, actions:[{label,act}]} | null)`; `ctx.ui.toast(text)`.
- `chunks.extraGround.push((X,z,ymax)=>height|null)` and `extraSolid.push((X,y,z,r,h)=>bool)` for floors and walls that are not part of a bay.
- climate exposes `ctx.climate = { wind, gust, dust, readout() }` (may be missing: use `?.`).

## Rendering rules
- Use `M` from materials.js, or built-in lit materials customised through `patch()`; `shaderMaterial()` for fully custom shaders (call `lnHaze` yourself, output linear HDR radiance; there is no tone mapping in materials). Radiance scale: sunlit white is about 3, blue sky about .5-1, lamps 2-10.
- Never add lights to the scene (three DirectionalLights are the sun's cascades; fake lamps with emissive surfaces and `lnArt`). Never set `scene.background/environment`.
- Anything ShaderMaterial and shadow casting needs a customDepthMaterial or `cast:false`.
- Budgets for the whole scene at high quality: under about 3.5 M triangles and 900 draw calls. Merge static geometry per material; instance repeats; give each lod real savings (lod 2 around 10%, lod 3 under 300 triangles per module per bay). `buildVariant` should take under 40 ms at lod 0 on a laptop, since it runs during play.
- No per-frame allocation in hot paths, no console noise, no `Math.random` for geometry (use rng.js).
- Keep GLSL ES 3.00 valid for real GPUs too (no reliance on SwiftShader leniency); reversed depth is on when available.
- Write readable code: short header comment, names, no minifying. No model or tool names in comments.

## Checking your work
`node tools/shot.mjs out.png "cam=2100,302,34,-10,0&t=15.6&q=high&only=public" 960x540` (see the file header; pass a JSON of
several views to render them 3 at a time). `only=`/`skip=` isolate modules, so another engineer's half-finished file cannot
block you. `at=<place id>` starts on foot at a named place. `eval=` runs JS in the page (`LINE` is ctx). Write images
to `/tmp/claude-0/s/450599321351/scratchpad/shots/<module>/`, LOOK at them with Read (combine with `python3 tools/sheet.py`), and
iterate until you would show it to an architect. Check from eye level first: what a person standing there would see. Check
day, dusk (t=17.8) and night (t=21), several bays, and frame edges. The machine has 4 cores shared by several people:
render only what you need, at 960x540 or less. Each command must finish within about a minute.

## Performance pass: height-aware detail
A bay is 500 m tall but a visitor sees fine detail on one or two levels. Split lod 0-1 geometry by level and give fine parts
`{ y0, y1, reach }` (see chunks.js): e.g. furniture, plants under 3 m, balcony rails, interior frames `reach: 60-110`;
tree crowns `reach: 200` with a cheap stand-in outside it. When a mesh hides, something simple must remain if it would be seen from another level.
Targets for the WHOLE scene at 1280x720, shadow passes included (`renderer.info.render.triangles`, printed by shot.mjs):
high 3.5 M triangles and 900 calls; medium 2.0 M and 600; low 0.8 M and 350, measured at places boulevard, floor, roof and quay.
Shares at high, all passes: buildings 1.0 M, public 0.6 M, greenery 1.0 M, marina 0.5 M (only near it), people 0.3 M, lifts and shuttles 0.2 M, exterior 0.2 M.
Shadow casters: only what matters. Small items cast no shadow beyond the first cascade's reach.

## THE TARGET MACHINE (from the client): 15-inch MacBook Air, M4, 10-core GPU, 16 GB shared memory, no fan
This replaces any "mid-range laptop" wording above. Screen 2880x1864 at 60 Hz. It runs MEDIUM by default (main.js detects it), about
1800x1165 drawn, with dynamic resolution (js/core/pace.js) down to 60 percent. Aim: 16 ms per frame at medium when cool, never above 22 ms
after ten minutes, because a fanless machine slows down. So MEDIUM is the tier that has to look good: judge fidelity at q=medium, and treat high as a photo mode.
Budgets for the WHOLE scene, all passes: medium 2.0 M triangles and 600 calls; page memory under about 2.5 GB, textures under 600 MB.
Spend on lighting, colour and silhouette before geometry. Avoid heavy per-pixel ray marching over large areas, stacked transparent foliage and extra full-screen passes.
Real timings come from `?bench=1` (js/bench.js), run by the client on that Mac. Until then no one may claim a frame rate.
