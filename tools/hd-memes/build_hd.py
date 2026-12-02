"""
Build HD frame packs for the Meme Cycle from the low-res GIFs.

    python build_hd.py                 # every meme in playlist.json
    python build_hd.py two-step        # just these
    python build_hd.py test two-step 5 out.png   # one frame, to judge a recipe

Per meme: decode GIF -> light pre-blur (melts GIF dither) -> Real-ESRGAN
compact x4 -> blend back toward a plain Lanczos upscale (limits invented
detail, which matters on faces) -> motion-adaptive temporal smoothing
(static areas accumulate across frames, so they stop shimmering) ->
resize to the target width -> lossy WebP per frame -> one .pack file.

Pack layout (little-endian):
  'MPK1' | u32 count | u32 width | u32 height | count x (u32 offset, u32 length, u32 delayMs) | webp blobs
"""
import os, sys, io, json, struct, time, torch, numpy as np
import torch.nn.functional as F
from PIL import Image, ImageFilter
from sr import load, upscale, gif_frames

torch.set_num_threads(4)
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'assets', 'memes') + os.sep
OUT = os.path.join(SRC, 'hd')

# kind: SR model; pre: pre-blur sigma (source px); mix: share of plain Lanczos
# blended back in; maxw: output width cap; q: WebP quality
RECIPES = {
    'bart-groove':     dict(kind='anime',   pre=0.0, mix=0.00, maxw=1280, q=82),
    'burger-family':   dict(kind='anime',   pre=0.0, mix=0.00, maxw=800,  q=84),
    'clown-dance':     dict(kind='anime',   pre=0.4, mix=0.10, maxw=1040, q=80),
    'two-step':        dict(kind='general', pre=0.5, mix=0.15, maxw=1280, q=80),
    'spooky-scary':    dict(kind='general', pre=0.5, mix=0.20, maxw=880,  q=80),
    'approval-nod':    dict(kind='general', pre=0.6, mix=0.35, maxw=880,  q=80),
    'kickboxer-dance': dict(kind='general', pre=0.6, mix=0.35, maxw=800,  q=80),
    'rave-kid':        dict(kind='general', pre=0.6, mix=0.30, maxw=1280, q=78),
    'plush-rave':      dict(kind='general', pre=0.6, mix=0.30, maxw=1280, q=76),
    'pants-dance':     dict(kind='general', pre=0.9, mix=0.30, maxw=1280, q=78),
}
# anything not listed: the conservative photo recipe (safe on faces)
DEFAULT = dict(kind='general', pre=0.6, mix=0.30, maxw=1280, q=80)

def blur(img, sigma):
    return img.filter(ImageFilter.GaussianBlur(sigma)) if sigma > 0 else img

def process(name, r, only=None, denoise=0.6):
    frames, delays = gif_frames(SRC + name + '.gif')
    h, w = frames[0].shape[:2]
    net = load(r['kind'], denoise)
    scale = min(4.0, r['maxw'] / w)
    W, H = int(round(w * scale / 2) * 2), int(round(h * scale / 2) * 2)
    idxs = range(len(frames)) if only is None else only
    pre = [np.asarray(blur(Image.fromarray(f), r['pre'])) for f in frames]

    # motion mask per frame from the low-res source (0 static .. 1 moving)
    def motion(i):
        a = pre[i].astype(np.float32).mean(2)
        b = pre[i - 1].astype(np.float32).mean(2)
        d = np.abs(a - b)
        d = np.asarray(Image.fromarray(np.clip(d * 8, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255
        m = np.clip((d - 0.10) / 0.35, 0, 1)
        return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32)[..., None] / 255

    out = {}
    prev = None
    t0 = time.time()
    passes = 1 if only is not None else 2   # second lap gives frame 0 a history
    sr_cache = {}
    for lap in range(passes):
        for i in idxs:
            if i not in sr_cache:
                y = Image.fromarray(upscale(net, pre[i]))
                base = Image.fromarray(pre[i]).resize(y.size, Image.LANCZOS)
                y = Image.blend(y, base, r['mix']) if r['mix'] > 0 else y
                sr_cache[i] = np.asarray(y.resize((W, H), Image.LANCZOS)).astype(np.float32)
            cur = sr_cache[i]
            if prev is not None and only is None:
                m = motion(i)
                cur = cur * m + (1 - m) * (0.45 * cur + 0.55 * prev)
            prev = cur
            out[i] = cur
    print(f'{name}: {len(frames)} frames {w}x{h} -> {W}x{H} in {time.time() - t0:.0f}s', flush=True)
    return [np.clip(out[i] + 0.5, 0, 255).astype(np.uint8) for i in idxs], [delays[i] for i in idxs], (W, H)

def pack(name, imgs, delays, size, q, outdir):
    blobs = []
    for im in imgs:
        b = io.BytesIO()
        Image.fromarray(im).save(b, 'WEBP', quality=q, method=6)
        blobs.append(b.getvalue())
    head = 16 + 12 * len(blobs)
    off = head
    table = b''
    for blob, d in zip(blobs, delays):
        table += struct.pack('<III', off, len(blob), d)
        off += len(blob)
    data = b'MPK1' + struct.pack('<III', len(blobs), size[0], size[1]) + table + b''.join(blobs)
    open(f'{outdir}/{name}.pack', 'wb').write(data)
    print(f'  {name}.pack {len(data) / 1e6:.2f} MB ({len(data) / len(blobs) / 1e3:.0f} KB/frame)', flush=True)

if __name__ == '__main__':
    args = sys.argv[1:]
    if args and args[0] == 'test':      # test <name> <frame> <out.png>
        name, idx = args[1], int(args[2])
        imgs, _, _ = process(name, RECIPES.get(name, DEFAULT), only=[idx])
        Image.fromarray(imgs[0]).save(args[3])
    else:
        names = args or [e['file'].rsplit('.', 1)[0] for e in json.load(open(SRC + 'playlist.json'))]
        os.makedirs(OUT, exist_ok=True)
        for n in names:
            r = RECIPES.get(n, DEFAULT)
            imgs, delays, size = process(n, r)
            pack(n, imgs, delays, size, r['q'], OUT)
        print('Done. Give each entry in assets/memes/playlist.json an "hd": "hd/<name>.pack" field.')
