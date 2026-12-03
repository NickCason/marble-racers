# crop on/off/diff around the spot for each close-up: python3 scratch/croppair.py prefix name x y
import sys
from PIL import Image
import numpy as np
pre, name, x, y = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
a = Image.open(f'{pre}-close-{name}.png').convert('RGB')
b = Image.open(f'{pre}-close-{name}-off.png').convert('RGB')
r = int(sys.argv[5]) if len(sys.argv) > 5 else 120
box = (x - r, y - r, x + r, y + r)
ca, cb = a.crop(box), b.crop(box)
A, B = np.asarray(ca).astype(int), np.asarray(cb).astype(int)
D = np.abs(A - B)
print(name, 'max diff', D.max(), 'mean', round(D.mean(), 2))
W = 2 * r
out = Image.new('RGB', (W * 3, W))
out.paste(ca, (0, 0)); out.paste(cb, (W, 0)); out.paste(Image.fromarray(np.clip(D * 4, 0, 255).astype('uint8')), (2 * W, 0))
out.save(f'{pre}-crop-{name}.png')
