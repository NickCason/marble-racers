# Contact sheet of a link survey (tools/linksurvey.mjs): each picture
# labelled with its link number, the two pieces and how they're joined.
#   python3 scratch/linksheet.py <out-prefix> [cols] [scale]
import json, sys
from PIL import Image, ImageDraw, ImageFont
pre = sys.argv[1]
cols = int(sys.argv[2]) if len(sys.argv) > 2 else 4
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 0.6
links = json.load(open(pre + '-index.json'))
ims = []
for L in links:
    im = Image.open(f"{pre}-{L['shot']:02d}.png").convert('RGB')
    im = im.resize((int(im.width * scale), int(im.height * scale)))
    d = ImageDraw.Draw(im)
    label = f"#{L['i']} {L['a']} > {L['b']}  [{L['how']}{'' if L['ok'] else ' MISMATCH'}]"
    d.rectangle([0, 0, im.width, 16], fill=(0, 0, 0))
    d.text((3, 2), label, fill=(255, 255, 0) if L['ok'] else (255, 80, 80))
    ims.append(im)
if not ims:
    sys.exit('no pictures')
w, h = ims[0].size
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), (30, 30, 30))
for k, im in enumerate(ims):
    sheet.paste(im, ((k % cols) * w, (k // cols) * h))
sheet.save(pre + '-sheet.png')
print(pre + '-sheet.png', sheet.size, len(ims), 'links')
