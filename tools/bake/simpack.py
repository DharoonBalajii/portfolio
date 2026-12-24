# python3 simpack.py <frames dir> <out prefix> <cell px>   packs 64 frames into three 8x8 atlases
import sys, glob, os
from PIL import Image, ImageChops, ImageFilter
src, out, C = sys.argv[1], sys.argv[2], int(sys.argv[3]); A = sorted(glob.glob(src + '/a_*.png')); B = sorted(glob.glob(src + '/b_*.png')); H = sorted(glob.glob(src + '/h_*.png')); n = 64
box = None
for p in A[::3] + A[-1:]:
    b = Image.open(p).getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
    if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
W = Image.open(A[0]).size[0]; side = min(W, int(max(box[2] - box[0], box[3] - box[1]) * 1.06)); cx = (box[0] + box[2]) / 2; ground = W - box[3] < W * .2 and 'puff' not in src
x0 = int(max(0, min(W - side, cx - side / 2))); y0 = int(max(0, min(W - side, (box[3] - side) if ground else (box[1] + box[3]) / 2 - side / 2))); crop = (x0, y0, x0 + side, y0 + side)
enc = [int(round((v / 255) ** .5 * 255)) for v in range(256)]
m = Image.new('L', (C, C), 255); px = m.load(); f = C * .05
for y in range(C):
    for x in range(C):
        e = min(x, C - 1 - x, y) / f; g = (C - 1 - y) / (C * (.16 if ground else .05)); e = max(0, min(1, e)); g = max(0, min(1, g)); px[x, y] = int(255 * e * e * (3 - 2 * e) * g * g * (3 - 2 * g))
at = [Image.new('RGB', (C * 8, C * 8)) for _ in range(3)]
for i in range(n):
    pos = ((i % 8) * C, (i // 8) * C); a = Image.open(A[i]).convert('RGBA').crop(crop).resize((C, C), Image.LANCZOS); b = Image.open(B[i]).convert('RGBA').crop(crop).resize((C, C), Image.LANCZOS)
    r, t, k, al = a.split(); l, bo, fr, _ = b.split(); al = ImageChops.multiply(al, m); h = Image.open(H[i]).convert('RGB').crop(crop).resize((C, C), Image.LANCZOS).getchannel('R') if H else Image.new('L', (C, C))
    s = lambda c: c.point(enc)
    at[0].paste(Image.merge('RGB', (s(r), s(t), s(k))), pos); at[1].paste(Image.merge('RGB', (s(l), s(bo), s(fr))), pos); at[2].paste(Image.merge('RGB', (al, h.point(enc), al)), pos)
for i, im in enumerate(at): p = f'{out}-{i}.webp'; im.save(p, quality=80 if i < 2 else 86, method=5); print(p, os.path.getsize(p) // 1024, 'KB', im.size, 'crop', crop)
