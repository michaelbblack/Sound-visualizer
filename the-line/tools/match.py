"""Compare a frame with a reference image: python3 tools/match.py out.jpg reference.jpg ours.png"""
import sys, colorsys
from PIL import Image
def stats(im):
    s = im.resize((240, 160)); L = sorted(s.convert('L').tobytes()); b = s.tobytes()
    px = [b[i:i + 3] for i in range(0, len(b), 3)]
    sat = sum(colorsys.rgb_to_hsv(*[c / 255 for c in p])[1] for p in px) / len(px)
    q = s.quantize(6); pal = q.getpalette(); cols = ' '.join('%02x%02x%02x' % tuple(pal[i * 3:i * 3 + 3]) for _, i in sorted(q.getcolors(), reverse=True))
    return [L[int(p * (len(L) - 1))] for p in (.05, .25, .5, .75, .95)], round(sat, 2), cols
out, ref, ours = sys.argv[1:4]
a, b = (Image.open(f).convert('RGB') for f in (ref, ours)); h = 620
for n, i in (('reference', a), ('ours', b)): print(n.ljust(10), *stats(i))
a, b = (i.resize((i.width * h // i.height, h)) for i in (a, b))
s = Image.new('RGB', (a.width + b.width + 8, h), (255, 0, 0)); s.paste(a, (0, 0)); s.paste(b, (a.width + 8, 0)); s.save(out, quality=88)
