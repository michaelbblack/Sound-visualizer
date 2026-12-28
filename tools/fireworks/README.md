# Scene generators

These scripts build everything in `assets/scenes/`. Nothing in there comes from
a stock library.

## City (`tools/skyline`)

Needs `numpy` and `pillow`.

- `buildings.py` models the towers, boats and waterfront: `meshes.bin`
  (`draft` skips the slow ambient occlusion)
- `textures.py` draws the facades: `mat_*.webp`, `lit_*.webp`
- `trees.py` draws the trees: `trees.webp`

## Harbour (`tools/fireworks`)

Needs `numpy`, `pillow`, Blender as a module (`bpy`) and a C compiler.
Intermediate files go to `tools/fireworks/work/`, which git ignores.

1. Compile `terrain.c` and `clouds.c` into `work/` (`-O3 -lm -lpthread`).
2. `land.py`, then `rock.py`: the eroded hills and the fortress rock.
3. `work/clouds work/sky.raw 2048 683 <seed>`: the night clouds.
4. Render with `town.py`, `far.py` and `fore.py`. Each file's first line gives
   its arguments. `beauty` is the lit scene, `resp` how it answers the shells,
   `depth` the haze and `albedo` the colour of the walls.
5. `bake.py sky far town left right`: the finished `fw-*.webp` plates.
6. `small.py`: the smaller `*-s.webp` copies that phones load.
