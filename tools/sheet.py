"""Kontaktark: sheet.py ut.png cellbredd cellhöjd kolumner bild..."""
import sys, os
from PIL import Image, ImageDraw
o, cw, ch, n = sys.argv[1], *map(int, sys.argv[2:5]); fs = sys.argv[5:]
S = Image.new('RGB', (cw * n, (ch + 12) * -(-len(fs) // n)), (90, 120, 90)); d = ImageDraw.Draw(S)
for i, f in enumerate(fs):
    im = Image.open(f).convert('RGBA'); im.thumbnail((cw - 4, ch - 4)); x, y = i % n * cw, i // n * (ch + 12)
    S.paste(im, (x + 2, y + 2), im); d.text((x + 2, y + ch - 2), os.path.basename(f)[:cw // 6], fill='white')
S.save(o)
