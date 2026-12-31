"""Contact sheet: python3 tools/sheet.py out.jpg a.png b.png ... (labels are file names)"""
import sys
from PIL import Image, ImageDraw
out, *fs = sys.argv[1:]
n = 2 if len(fs) < 7 else 3; w = 1600 // n; h = w * 9 // 16
s = Image.new('RGB', (w * n, h * -(-len(fs) // n)))
for i, f in enumerate(fs):
    s.paste(Image.open(f).convert('RGB').resize((w, h)), (i % n * w, i // n * h)); ImageDraw.Draw(s).text((i % n * w + 6, i // n * h + 4), f.split('/')[-1], fill=(255, 60, 60))
s.save(out, quality=88)
