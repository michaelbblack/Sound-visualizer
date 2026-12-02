# HD meme packs

The Meme Cycle plays the GIFs in `assets/memes/` on small screens. On large
ones it plays an **HD frame pack** instead: the same loop, AI-upscaled to
about 1280 px wide and stored as WebP frames in one `.pack` file under
`assets/memes/hd/`. This folder builds those packs.

## Setup (once)

```bash
cd tools/hd-memes
python3 -m venv venv && ./venv/bin/pip install torch numpy pillow
./fetch-weights.sh
```

It runs on the CPU. A frame takes roughly one second, so a typical meme
takes a minute or two.

## Adding a meme

1. Put the animated GIF in `assets/memes/` and add it to `playlist.json`.
2. Build its pack:
   ```bash
   ./venv/bin/python build_hd.py my-meme
   ```
3. Point the playlist entry at it:
   ```json
   { "file": "my-meme.gif", "hd": "hd/my-meme.pack", "beats": 32 }
   ```

Running `build_hd.py` with no arguments rebuilds every meme in the playlist.

## Recipes

Each meme has a recipe in `build_hd.py` (`RECIPES`). Unlisted memes get
`DEFAULT`, which is the cautious one.

| Setting | What it does |
|---------|--------------|
| `kind`  | `anime` for cartoons and flat colour, `general` for video and 3D |
| `pre`   | Blur (in source pixels) applied before upscaling. It melts the GIF's dither dots so the model does not sharpen them into texture |
| `mix`   | Share of a plain Lanczos upscale blended back in. This limits invented detail. Keep it at 0.3 or more for real faces, where an upscaler's guesses look wrong fastest |
| `maxw`  | Output width cap. The upscale never exceeds 4x |
| `q`     | WebP quality |

To judge a recipe before a full build, render one frame:

```bash
./venv/bin/python build_hd.py test my-meme 10 /tmp/frame.png
```

Static areas are also smoothed across frames, so backgrounds stop
shimmering; moving areas are left alone.
