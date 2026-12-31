# Art direction, corrected against the official renderings (viewed 2026-12-31)

This overrides colour and massing guesses in earlier notes. Reference images (copyright NEOM, published by
designboom; look at them, never ship or trace them): `/tmp/claude-0/s/450599321351/scratchpad/refs/web/`
`k1.jpg` (canyon forest | gateway from inside | gateway from the sea), `k2.jpg` (terrace park and pixel facade),
`k3.jpg` (waterfall terraces), `pick.jpg` (overview).

1. **Pixelated cuboid clusters.** The signature massing is hundreds of long vertical and horizontal cuboids of many
   sizes (2-30 m), stepping in and out by 1-8 m, corbelling outward as they rise like stalactites, with ragged stepped
   undersides over the voids. Oblique bars and faceted wedges (k3) are the second family; blobs are rare.
2. **Materials.** Brushed, slightly blued steel and pale metal panels with incised maze-like joints (k2); weathered
   bronze/copper-brown and warm terracotta-timber soffits (k1, k3); dark bronze glass; pale stone. Much less plain
   white than the first brief said: about 30% steel/pale metal, 25% bronze-brown, 15% white/stone, 15% glass, the rest green.
   Glowing warm double-height rooms cut as big rectangular openings, with people and shelves visible.
3. **Vegetation is structural.** Whole walls are clad in hanging green with magenta/pink and amber patches; bridges
   carry hedges and trailing vines; the canyon floor is a dense, misty broadleaf forest with canopy at 10-20 m. Terraces are
   real parkland: rolling lawn, boulders, winding pale paths, white flowering shrubs, airy trees.
4. **Water.** Tall waterfalls drop 40-90 m from terraces to the floor and break into cascades and mist.
5. **Light.** Backlit, luminous haze; sun-struck pale far layers behind dark near ones; warm (amber) against cool (steel blue).
6. **Outer wall.** A plain flawless pale mirror with a crisp rectangular end, trees visible along the roof line.
7. **Gateway** (k1 centre, right). The opening is nearly the full height: about 400 m clear, 110-130 m wide, with a
   ragged stepped-cuboid underside, jambs of dark stepped pixel blocks that step out in tiers towards the base, and an
   outer face of pale blue-white steel cuboids layered like a frame. Beyond it: straight canal to the sea, planted banks.
8. **Chandelier.** TWO slender emerald-green glass towers side by side, each a stepped stack of translucent green glass
   boxes with visible floors and dark frames, about 130 m tall and 22-26 m wide, 14 m apart, linked near the top by a
   few bridge floors, tapering in steps to a small tip, hung from the underside of the gateway at about y=400 so the tips
   are near y=270. Bright emerald when backlit.
9. **Marina.** Deep blue, gently rippled water with long reflections; white motor yachts along warmly lit quays; a white cruise ship.

## More references (same folder) and measured targets
`k4.jpg` faceted garden canyon (Tom Wiscombe): bronze and pale-metal wedges with louvres and dappled light, board-marked
concrete balcony frames, walls of ivy with red and amber patches, planted zigzag bridges, a waterfall in a blinding shaft of haze.
`k5_ship_top.jpg` gateway from above: dark steel slab, promenade along the roof edge, liner passing under it, yachts on green-edged piers.
`k6_mountains.jpg` (the best exterior reference): evening, pink-lilac clouds; the wall is a pale grey-green mirror doubling dark, craggy
ranges; thin horizontal floor lines and sparse verticals; small clusters of warm windows showing through; palms and pavilions on the roof edge.
`k7_coast.jpg` golden coast aerial with turquoise lagoons.

Tone measured on the originals (0-255 luminance at the 5/25/50/75/95 percentiles, then mean HSV saturation):

| View | 5 | 25 | 50 | 75 | 95 | sat | main colours |
|---|---|---|---|---|---|---|---|
| canyon forest | 13 | 37 | 72 | 128 | 211 | .34 | 121911 5c664c 283121 909a75 cbd4b8 |
| waterfall terraces | 39 | 71 | 117 | 173 | 230 | .23 | 402c32 9c8c7b 5b4d4b c4bdb2 7a604e e3e2df |
| terrace park | 42 | 76 | 116 | 180 | 233 | .31 | 3f3621 97937c 56593a 746446 c6c5bb |
| gateway from inside | 20 | 44 | 79 | 137 | 220 | .25 | 1e1e18 6e705d 35352c 9a9f83 ded9bf |
| gateway from sea | 50 | 111 | 165 | 195 | 227 | .31 | 94c1db 364d61 658aa2 cfe5ee |
| mountains | 31 | 55 | 124 | 166 | 217 | .34 | 372314 9c9493 b7b0b5 7e5e44 e2d6cb |
| coast aerial | 29 | 82 | 127 | 188 | 243 | .43 | 3d3423 a69977 a16733 e3cba1 |

So: deep darks AND luminous highlights in one frame, a wide histogram, moderate saturation. Flat mid-grey is the failure mode.

`python3 tools/match.py out.jpg <reference.jpg> <ours.png>` makes a side-by-side and prints both tone rows.

## Client decision: the gateway stays at the west END of the building
Do not turn it sideways through the long walls, and do not mark it down for lacking open sky behind the arch: looking in from
the sea there really are 170 km of building behind it. Match the published view in everything else (frame, jambs, proportions,
towers, water, ships). The opening must still not read as a black cave. Seen from the sea it should be a deep, luminous
canyon: low western sun reaching far into the atrium in the afternoon, sunlit pale and planted walls stepping away on both sides, the
sky slot overhead, and bright haze dissolving the distance, so the emerald towers stand out against light, not dark. From inside
looking out to sea the open sky is real: that view should match the reference (img_13) closely.

## Original work in the same design language
The published images set the bar for mood, light, palette, materials, scale and density. Do not rebuild any one image object for object:
massing, planting layouts, vessels, towers and set pieces are our own designs, shaped by the announced facts (dimensions, decks, cores,
gateway, hanging tower). Reviewers score quality, atmosphere and believability beside the references, not a one-to-one match of shapes.
