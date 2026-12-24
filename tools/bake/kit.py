# Building kit. Blender -b --factory-startup --python kit.py -- <export|preview> <outdir> [names]
import bpy, sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kitlib import *
import pack
W, H, H0 = 3.6, 3.5, 4.6; hw = W / 2
MOD = {}
def mod(name, h=H, pieces=(2, 3), top=None, ctx=True):
    def d(f): MOD[name] = (f, h, pieces, top, ctx); return f
    return d

def string_course(g, z, d=.12, t=.22, m='trim'):
    g.sweep([(0, 0), (d * .45, 0), (d * .55, t * .25), (d, t * .5), (d, t * .8), (d * .3, t), (0, t)], [(-hw, z), (hw, z)], 0, m, ends=False)
def pilaster(g, x, w, z0, z1, d=.1, m='trim'):
    g.box(x - w / 2, x + w / 2, -d, .01, z0, z1, m, .012, 'b')
    if not g.lo:
        g.box(x - w / 2 - .04, x + w / 2 + .04, -d - .04, .01, z0, z0 + .24, m, .015, 'b'); g.sweep([(0, 0), (.03, 0), (.05, .05), (.1, .09), (.1, .17), (0, .18)], [(x - w / 2 - .02, z1 - .3), (x + w / 2 + .02, z1 - .3)], -d, m)
def window(g, x0, x1, z0, z1, y, nx=2, nz=3, m='frame', b=.055, mb=.028, arch_top=None):
    """timber or steel frame with glass behind it"""
    g.quad((x0, y + .03, z0), (x1, y + .03, z0), (x1, y + .03, z1), (x0, y + .03, z1), 'glass')
    if g.lo: return
    for a, c in ((x0, x0 + b), (x1 - b, x1)): g.box(a, c, y - .02, y + .05, z0, z1, m, 0, 'b')
    for a, c in ((z0, z0 + b), (z1 - b, z1)): g.box(x0, x1, y - .02, y + .05, a, c, m, 0, 'b')
    for i in range(1, nx): x = x0 + (x1 - x0) * i / nx; w = mb * (1.6 if nx % 2 == 0 and i == nx // 2 else 1); g.box(x - w / 2, x + w / 2, y - .012, y + .04, z0 + b, z1 - b, m, 0, 'btd')
    for i in range(1, nz): z = z0 + (z1 - z0) * i / nz; g.box(x0 + b, x1 - b, y - .008, y + .04, z - mb / 2, z + mb / 2, m, 0, 'blr')
def shutter(g, x0, x1, z0, z1, y, ang=0.0, hinge=None, n=None, m='shutter'):
    q = G(g.lo); w = x1 - x0; b = .06
    if g.lo: q.box(0, w, -.02, .02, z0, z1, m)
    else:
        for a, c in ((0, b), (w - b, w)): q.box(a, c, -.02, .02, z0, z1, m, .004)
        for z in (z0, (z0 + z1) / 2 - b / 2, z1 - b): q.box(b, w - b, -.018, .018, z, z + b, m, 0, 'lr')
        n = n or int((z1 - z0) / .1)
        for i in range(n): z = z0 + b + (z1 - z0 - 2 * b) * (i + .5) / n; q.add([(b, -.016, z - .028), (w - b, -.016, z - .028), (w - b, .012, z + .03), (b, .012, z + .03)], [(0, 1, 2, 3)], m)
    if hinge == 'r': g.merge(q, x1, y, 0, ang + math.pi, 1)
    else: g.merge(q, x0, y, 0, ang)
def railing(g, x0, x1, y, z0, z1, n, m='iron', style=0, r=.011):
    g.box(x0, x1, y - .025, y + .025, z1 - .035, z1, m, .008); 
    if g.lo: return
    g.box(x0, x1, y - .012, y + .012, z0 + .07, z0 + .095, m); g.box(x0, x1, y - .012, y + .012, z1 - .16, z1 - .14, m)
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n; g.box(x - r, x + r, y - r, y + r, z0, z1 - .03, m, 0, 'td')
        if style and i < n: xm = x + (x1 - x0) / n / 2; g.lathe([(.035, -.006), (.05, 0), (.035, .006)], 0, 0, 8, m) if False else g.sphere(xm, y, z1 - .22, .03, m, 6)
def plant(g, x, y, z, r, seed=0, n=16):
    rr = random.Random(seed); n = n // 3 if g.lo else n
    for i in range(n):
        a = rr.random() * 6.28; e = rr.random() * 1.2 + .1; l = r * (.6 + .6 * rr.random()); d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))); s = Vector((-math.sin(a), math.cos(a), 0)) * r * .22; p = Vector((x, y, z)); q = p + d * l * .55; t = p + d * l + Vector((0, 0, -r * .18)); g.add([tuple(p), tuple(q + s), tuple(t), tuple(q - s)], [(0, 1, 2, 3)], 'plant')
def acunit(g, x, y, z, w=.82, h=.56, d=.30):
    g.box(x, x + w, y - d, y, z, z + h, 'steel', .02)
    if g.lo: return
    c = x + w * .38; g.lathe([(.215, 0), (.215, .012), (.2, .02), (.02, .03)], 0, 0, 16, 'dark') if False else None
    q = G(); q.lathe([(.225, 0), (.225, .02), (.19, .02), (.18, .005), (.03, .008), (.03, .03), (0, .03)], 0, 0, 16, 'iron')
    g.v += [(c + a, y - d - b, z + h / 2 + e) for a, e, b in q.v] if False else []; b0 = len(g.v); g.v += [(c + a, y - d - k, z + h / 2 + e) for a, e, k in q.v]; g.f += [tuple(b0 + i for i in reversed(f)) for f in q.f]; g.m += q.m; g.uv += q.uv
    for i in range(6): g.box(x + w * .70, x + w - .04, y - d - .008, y - d, z + .08 + i * .07, z + .10 + i * .07, 'iron', 0, 'b')
    for a in (x + .08, x + w - .12): g.box(a, a + .04, y - d, y, z - .05, z, 'iron'); g.box(a, a + .04, y - .04, y, z - .3, z, 'iron')
    g.tube([(x + w, y - .1, z + .12), (x + w + .07, y - .1, z + .1), (x + w + .07, y - .05, z - .5), (x + w + .07, y, z - .55)], .018, 5, 'rubber')

# ---- A: colonial arcade
@mod('a0', H0)
def a0(g):
    w, zs = 2.72, 2.55; A = arch(w, 0, zs, 6 if g.lo else 14, .92); hole = list(reversed(A)); L = [(-hw, 0), A[0]] + [p for p in reversed(A[2:])] + [A[1], (hw, 0), (hw, H0), (-hw, H0)]
    L = [(-hw, 0), A[0]] + list(reversed(A[2:]))[0:] + [A[1], (hw, 0), (hw, H0), (-hw, H0)]; seen = []; [seen.append(p) for p in L if not seen or math.dist(seen[-1], p) > 1e-4]
    g.wall(seen, [], 0, 'wall'); g.reveal(A[1:] + [A[0]], 0, .62, 'wall', closed=False); g.wall(seen, [], .62, 'wall') if False else g.add([(x, .62, z) for x, z in seen], [tuple(reversed(range(len(seen))))], 'wall')
    if not g.lo:
        g.sweep([(0, 0), (.045, 0), (.05, .05), (.085, .07), (.085, .19), (.05, .22), (0, .23)], list(reversed(arc(w, zs, 14, .92))), 0, 'trim'); g.prism([(-.12, zs + w / 2 * .92 - .06), (.12, zs + w / 2 * .92 - .06), (.18, zs + w / 2 * .92 + .36), (-.18, zs + w / 2 * .92 + .36)], -.14, .02, 'trim')
        for x in (-1.32, 1.32): g.sphere(x, 0, 3.72, .13, 'trim', 10, (1, .45, 1)); g.sweep([(0, 0), (.04, .0), (.04, .035), (0, .04)], [(x + .19 * math.cos(a / 12 * math.tau), 3.72 + .19 * math.sin(a / 12 * math.tau)) for a in range(12, 0, -1)], 0, 'trim', closed=True)
    for x in (-hw,):
        g.box(x - .30, x + .30, -.42, .05, 0, .42, 'trim', .02, 'b'); g.lathe([(.235, 0), (.25, .04), (.235, .09), (.2, .12), (.19, .2), (.186, .9), (.172, 1.85), (.17, 1.9), (.2, 1.93), (.2, 1.98), (.175, 2.0), (.19, 2.06), (.27, 2.2)], x, -.17, 16, 'trim', z=.42); g.box(x - .30, x + .30, -.47, .05, 2.62, 2.76, 'trim', .015, 'b')
        g.box(x - .26, x + .26, -.40, .05, 2.76, 3.95, 'wall', .012, 'b')
    for x in (-1.36 - .06, 1.36 + .06): g.box(x - .10, x + .10, -.05, .66, zs - .16, zs, 'trim', .012)
    for x in (-1.6, 1.6): g.box(x - .22, x + .22, -.05, .02, 0, .5, 'trim', .012, 'b')
    string_course(g, 4.28, .2, .32)
    # behind the arch: ceiling, paving, a shop
    g.quad((-hw, .62, 4.2), (-hw, 3, 4.2), (hw, 3, 4.2), (hw, .62, 4.2), 'wall'); g.quad((-hw, 0, .03), (hw, 0, .03), (hw, 3, .03), (-hw, 3, .03), 'tile')
    if not g.lo: g.box(-hw, hw, 1.7, 1.95, 3.95, 4.2, 'trim', .01, 'lr'); g.box(-.14, .14, .62, 2.9, 3.95, 4.2, 'trim', .01, 'fb')
    g.quad((-hw, 2.9, 0), (hw, 2.9, 0), (hw, 2.9, 4.2), (-hw, 2.9, 4.2), 'wall'); g.box(-1.45, 1.45, 2.8, 2.9, .1, .62, 'shutter', .015, 'b'); window(g, -1.45, .35, .62, 2.75, 2.82, 3, 2, 'frame', .08, .045); window(g, .45, 1.45, .1, 2.75, 2.82, 2, 3, 'frame', .1, .04); g.box(-1.5, 1.5, 2.72, 2.9, 2.75, 3.3, 'frame', .02, 'b'); g.quad((-1.4, 2.715, 2.8), (1.4, 2.715, 2.8), (1.4, 2.715, 3.25), (-1.4, 2.715, 3.25), 'sign', True)
    # lantern
    if not g.lo: g.tube([(0, .3, 3.75), (0, .3, 3.3)], .008, 4, 'iron'); g.lathe([(.03, .36), (.13, .27), (.14, .25), (.11, .25), (.10, 0), (.07, -.02), (.02, -.05)], 0, .3, 6, 'iron', z=2.95); g.lathe([(.075, .02), (.095, .24)], 0, .3, 6, 'glow', z=2.95)
@mod('a1')
def a1(g):
    x, z0, z1 = .68, .14, 2.62; O = rect(-x, x, z0, z1); g.wall(rect(-hw, hw, 0, H), [O], 0, 'wall', .26); g.reveal(O, 0, .2, 'trim'); window(g, -x, x, z0, z1, .16, 2, 4)
    pilaster(g, -hw, .46, 0, H - .02, .11)
    if not g.lo:
        g.sweep([(0, 0), (.05, 0), (.06, .04), (.06, .13), (.03, .16), (0, .16)], [(-x, z0), (-x, z1), (x, z1), (x, z0)], 0, 'trim'); g.box(-.95, .95, -.12, 0, 2.84, 2.93, 'trim', .015, 'b'); P = [(-1.02, 2.93), (0, 3.28), (1.02, 2.93)]; g.sweep([(0, 0), (.14, 0), (.17, .05), (.17, .1), (0, .12)], P, 0, 'trim'); g.prism([(-.98, 2.93), (.98, 2.93), (0, 3.27)], -.05, 0, 'trim', 'f'); g.sphere(0, -.05, 3.05, .07, 'trim', 8, (1.6, .5, 1))
        for s in (-1, 1): g.prism([(s * .86 - .06, 2.50), (s * .86 + .06, 2.50), (s * .86 + .06, 2.84), (s * .86 - .06, 2.84)], -.10, 0, 'trim', 'f')
    shutter(g, -x - .66, -x - .02, z0, z1, -.06, .10); shutter(g, x + .02, x + .66, z0, z1, -.06, -.10, 'r')
    g.box(-1.32, 1.32, -.78, .02, -.02, .11, 'trim', .02, 'b')
    if not g.lo:
        for a in (-1.0, 1.0): V = [(0, 0), (-.62, 0), (-.60, -.08), (-.40, -.13), (-.24, -.28), (-.16, -.46), (0, -.52)]; n = len(V); q = [(a - .07, y, z - .02) for y, z in V] + [(a + .07, y, z - .02) for y, z in V]; g.hull(q, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'trim')
    railing(g, -1.28, 1.28, -.72, .11, 1.02, 14, 'iron', 1)
    for a in (-1.28, 1.28):
        g.box(a - .02, a + .02, -.72, 0, .98, 1.02, 'iron')
        if not g.lo: [g.box(a - .01, a + .01, -.72 + .12 * k, -.70 + .12 * k, .11, 1.0, 'iron', 0, 'td') for k in range(1, 6)]
    string_course(g, H - .2, .13, .2)
@mod('a2')
def a2(g):
    w, z0, zs = 1.24, .82, 2.05; A = arch(w, z0, zs, 6 if g.lo else 12, 1); g.wall(rect(-hw, hw, 0, H), [A], 0, 'wall', .26); g.reveal(A, 0, .2, 'trim'); window(g, -w / 2, w / 2, z0, zs, .16, 2, 3); pilaster(g, -hw, .46, 0, H - .02, .11)
    g.add([(x, .19, z) for x, z in arch(w, zs, zs, 6 if g.lo else 12, 1)[2:]], [tuple(range(len(arch(w, zs, zs, 6 if g.lo else 12, 1)[2:])))], 'glass')
    if not g.lo:
        for a in (45, 90, 135): c, n = math.cos(math.radians(a)), math.sin(math.radians(a)); g.tube([(0, .16, zs), (c * w / 2, .16, zs + n * w / 2)], .015, 4, 'frame')
        g.sweep([(0, 0), (.03, 0), (.03, .05), (0, .055)], list(reversed(arc(w, zs, 12, 1, 0, -.055))), .16, 'frame'); g.sweep([(0, 0), (.05, 0), (.055, .05), (.085, .07), (.085, .16), (0, .19)], [(-w / 2, z0)] + list(reversed(arc(w, zs, 12))) + [(w / 2, z0)], 0, 'trim'); g.prism([(-.09, zs + w / 2 - .03), (.09, zs + w / 2 - .03), (.13, zs + w / 2 + .3), (-.13, zs + w / 2 + .3)], -.15, 0, 'trim', 'f')
        g.box(-.5, .5, -.035, 0, .22, .62, 'trim', .012, 'b'); [g.box(s * .72 - .06, s * .72 + .06, -.13, 0, .48, .72, 'trim', .02, 'b') for s in (-1, 1)]
    g.box(-.92, .92, -.2, .02, .72, .82, 'trim', .018, 'b'); shutter(g, -w / 2 - .6, -w / 2 - .02, z0, zs + .1, -.07, .16); shutter(g, w / 2 + .02, w / 2 + .6, z0, zs + .1, -.07, -.16, 'r')
    g.box(-.62, .62, -.42, -.2, .74, .95, 'tile', .015); [plant(g, x, -.31, .95, .24, i + 3, 12) for i, x in enumerate((-.45, -.15, .15, .45))]
    string_course(g, H - .2, .13, .2)
@mod('a9', 1.75, (2, 2))
def a9(g):
    g.sweep([(0, 0), (.06, 0), (.08, .12), (.16, .16), (.18, .28), (.42, .33), (.46, .40), (.46, .50), (.52, .55), (.52, .62), (0, .66)], [(-hw, 0), (hw, 0)], 0, 'trim', ends=False); g.quad((-hw, -.0, .66), (hw, 0, .66), (hw, .4, .66), (-hw, .4, .66), 'trim')
    if not g.lo:
        for i in range(12): x = -hw + (i + .5) * W / 12; g.box(x - .07, x + .07, -.36, -.12, .17, .29, 'trim', .008)
    g.box(-hw - .24, -hw + .24, -.14, .34, .66, 1.72, 'trim', .02); g.box(-hw - .29, -hw + .29, -.19, .39, 1.60, 1.75, 'trim', .02); g.lathe([(.10, 0), (.07, .06), (.16, .16), (.21, .30), (.17, .40), (.07, .46), (.05, .54), (0, .60)], -hw, .1, 12, 'trim', z=1.75)
    g.box(-hw + .24, hw - .24, -.03, .23, .66, .80, 'trim', .015, 'lrd'); g.box(-hw + .24, hw - .24, -.05, .25, 1.46, 1.60, 'trim', .02, 'lr')
    if g.lo: g.quad((-hw, .1, .8), (hw, .1, .8), (hw, .1, 1.46), (-hw, .1, 1.46), 'trim')
    else:
        for i in range(9): x = -hw + .42 + i * (W - .84) / 8; g.lathe([(.06, 0), (.06, .05), (.035, .08), (.075, .24), (.03, .46), (.035, .52), (.055, .58), (.06, .66)], x, .1, 8, 'trim', z=.8)

# ---- B: painted concrete
@mod('b0', H0)
def b0(g):
    O = rect(-1.5, 1.5, .28, 3.05); g.wall(rect(-hw, hw, 0, H0), [O], 0, 'wall', 3.0); g.reveal(O, 0, .3, 'concrete'); g.box(-hw, hw, -.5, 0, 0, .14, 'concrete', .02, 'blr'); g.box(-1.6, 1.6, -.25, 0, .14, .28, 'concrete', .02, 'b')
    n = 5 if g.lo else 17; zt, zb = 3.05, 2.05   # rolling shutter, half up
    for i in range(n): z = zb + (zt - zb) * i / n; h = (zt - zb) / n; g.add([(-1.5, .1, z), (1.5, .1, z), (1.5, .055, z + h * .5), (-1.5, .055, z + h * .5), (1.5, .1, z + h), (-1.5, .1, z + h)], [(0, 1, 2, 3), (3, 2, 4, 5)], 'steel')
    g.box(-1.5, 1.5, .06, .14, zb - .09, zb, 'iron'); 
    # shop inside
    g.quad((-1.5, 1.9, .28), (1.5, 1.9, .28), (1.5, 1.9, 3.05), (-1.5, 1.9, 3.05), 'shutter'); g.quad((-1.5, .3, .28), (1.5, .3, .28), (1.5, 1.9, .28), (-1.5, 1.9, .28), 'tile'); g.quad((-1.5, 1.9, 3.05), (1.5, 1.9, 3.05), (1.5, .3, 3.05), (-1.5, .3, 3.05), 'wall'); g.quad((-1.5, .3, .28), (-1.5, 1.9, .28), (-1.5, 1.9, 3.05), (-1.5, .3, 3.05), 'wall'); g.quad((1.5, 1.9, .28), (1.5, .3, .28), (1.5, .3, 3.05), (1.5, 1.9, 3.05), 'wall')
    g.box(-1.35, .35, .45, .95, .28, 1.18, 'frame', .02)
    if not g.lo:
        r = random.Random(5); g.box(-1.3, .3, .43, .97, 1.18, 1.22, 'trim', .01)
        for k, z in enumerate((.75, 1.35, 1.95, 2.55)):
            g.box(-1.45, 1.45, 1.55, 1.9, z - .03, z, 'frame'); x = -1.4
            while x < 1.25: w = .1 + r.random() * .2; h = .16 + r.random() * .3; g.box(x, x + w, 1.6, 1.8, z, z + h, r.choice(['cloth', 'shutter', 'tile', 'frame', 'trim', 'steel']), 0, 'bd'); x += w + .03
        [g.box(-1.2 + i * .42, -.86 + i * .42, .5, .8, 1.22, 1.22 + .18 + .08 * (i % 2), ['cloth', 'tile', 'trim', 'shutter'][i % 4], .01) for i in range(3)]
        g.box(.75, 1.25, -.2, .2, .28, .66, 'shutter', .02); g.box(.82, 1.18, -.13, .13, .66, .9, 'plant', .05)
    g.box(-.55, .55, .5, .56, 2.9, 2.96, 'glow')
    # signboard with lamps
    g.box(-1.68, 1.68, -.20, 0, 3.32, 4.16, 'frame', .02, 'b'); g.quad((-1.62, -.205, 3.38), (1.62, -.205, 3.38), (1.62, -.205, 4.10), (-1.62, -.205, 4.10), 'sign', True)
    if not g.lo:
        for x in (-1.0, 0, 1.0): g.tube([(x, 0, 4.36), (x, -.35, 4.46), (x, -.55, 4.40), (x, -.6, 4.32)], .016, 5, 'iron'); g.lathe([(.03, .08), (.11, 0), (.10, -.005)], x, -.6, 8, 'iron', z=4.25); g.sphere(x, -.6, 4.25, .045, 'glow', 6)
    # awning
    y1, zA, zB = -1.45, 3.22, 2.68; k = 4 if g.lo else 12; V = []; F = []
    for i in range(k + 1): x = -1.7 + 3.4 * i / k; sag = .03 * math.sin(i * 2.1); V += [(x, -.02, zA), (x, y1 * .5, (zA + zB) / 2 - .05 + sag * .5), (x, y1, zB), (x, y1 - .02, zB - (.24 if i % 2 else .17))]
    for i in range(k): F += [(i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4) for j in range(3)]
    g.add(V, F, 'cloth'); 
    if not g.lo: [g.tube([(x, 0, 2.55), (x, y1, zB - .02)], .014, 4, 'iron') for x in (-1.68, 1.68)]; g.tube([(-1.7, y1, zB), (1.7, y1, zB)], .014, 4, 'iron')
    string_course(g, H0 - .16, .08, .16, 'trim')
def downpipe(g, x, h):
    if g.lo: return
    g.tube([(x, -.07, 0), (x, -.07, h)], .045, 7, 'steel', False); [g.box(x - .07, x + .07, -.13, 0, z, z + .035, 'iron', 0, 'b') for z in (.5, h - .6)]
@mod('b1')
def b1(g):
    O = rect(-.85, .75, .92, 2.36); g.wall(rect(-hw, hw, 0, H), [O], 0, 'wall', .24); g.reveal(O, 0, .14, 'trim'); window(g, -.85, .75, .92, 2.36, .1, 3, 1, 'frame', .06, .05); g.box(-1.02, .92, -.62, .02, 2.44, 2.53, 'trim', .012, 'b'); g.box(-.95, .85, -.09, .02, .84, .92, 'trim', .01, 'b')
    if not g.lo:
        for i in range(7): z = 1.0 + i * .2; g.box(-.85, .75, -.005, .012, z, z + .018, 'iron', 0, 'b')
        for i in range(8): x = -.8 + i * .214; g.box(x, x + .016, -.012, 0, .92, 2.36, 'iron', 0, 'b')
        for i in range(4): x = -.55 + i * .37; g.lathe([(.07, 0), (.085, .008), (.07, .016)], 0, 0, 8, 'iron') if False else g.sweep([(0, 0), (.012, 0), (.012, .014), (0, .014)], [(x + .075 * math.cos(-a / 8 * math.tau), 1.72 + .075 * math.sin(-a / 8 * math.tau)) for a in range(8)], 0, 'iron', closed=True)
    acunit(g, .92, 0, .62); downpipe(g, -1.62, H); g.box(-hw, hw, -.045, 0, H - .26, H, 'trim', .008, 'blr')
@mod('b2')
def b2(g):
    D, N = rect(-1.35, -.45, .12, 2.3), rect(.05, 1.3, .95, 2.3); g.wall(rect(-hw, hw, 0, H), [D, N], 0, 'wall', .24); g.reveal(D, 0, .14, 'trim'); g.reveal(N, 0, .14, 'trim'); window(g, .05, 1.3, .95, 2.3, .1, 2, 1, 'frame', .06, .05); g.box(-1.35, -.45, .08, .12, .12, 2.3, 'shutter', 0, 'b')
    if not g.lo: [g.box(-1.25 + a * .42, -.92 + a * .42, .055, .08, .3 + b * .98, 1.15 + b * .98, 'shutter', .012, 'b') for a in (0, 1) for b in (0, 1)]; g.sphere(-.54, .05, 1.2, .03, 'steel', 6)
    g.box(-1.72, 1.72, -1.05, .02, -.04, .1, 'trim', .015, 'b'); g.box(-1.72, 1.72, -1.05, -.97, .1, .42, 'wall', .012, 'd'); [g.box(x - .04, x + .04, -1.05, 0, .1, .42, 'wall', .01, 'bd') for x in (-1.68, 1.68)]
    for z in (.58, .78, .98): g.tube([(-1.70, 0, z), (-1.70, -1.01, z), (1.70, -1.01, z), (1.70, 0, z)], .021, 6, 'steel')
    if not g.lo:
        [g.box(x - .02, x + .02, -1.03, -.99, .42, 1.0, 'steel') for x in (-1.7, -.85, 0, .85, 1.7)]
        for i, x in enumerate((-1.45, -1.1, 1.35)): g.lathe([(.10, 0), (.15, .24), (.165, .25), (.165, .28), (.13, .28)], x, -.82, 9, 'tile', z=.1); plant(g, x, -.82, .36, .36 + .08 * (i % 2), i + 9, 16)
        g.tube([(-.2, -.9, 1.9), (1.6, -.9, 1.86)], .006, 3, 'iron'); r = random.Random(4)
        for i in range(4):
            x = -.05 + i * .42; w = .30 + .08 * r.random(); h = .55 + .4 * r.random(); V = [(x + w * a / 3, -.9 + .03 * math.sin(a * 2 + i), 1.885 - h * b / 3 + .01 * a) for b in range(4) for a in range(4)]; g.add(V, [(b * 4 + a, (b + 1) * 4 + a, (b + 1) * 4 + a + 1, b * 4 + a + 1) for b in range(3) for a in range(3)], ['cloth', 'trim', 'frame', 'cloth'][i])
        g.box(-.2, .2, -.5, -.44, H - .1, H - .04, 'glow')
    g.box(-hw, hw, -.045, 0, H - .26, H, 'trim', .008, 'blr'); downpipe(g, 1.62, H) if False else None
@mod('b9', 1.15, (2, 1))
def b9(g):
    g.box(-hw, hw, -.24, .1, 0, .14, 'trim', .015, 'lrb'); g.box(-hw, hw, 0, .16, .14, .32, 'wall', 0, 'lr'); g.box(-hw, hw, -.05, .21, .95, 1.06, 'trim', .015, 'lr'); g.box(-hw - .15, -hw + .15, -.03, .19, .14, 1.12, 'wall', .015)
    if g.lo: g.quad((-hw, .05, .32), (hw, .05, .32), (hw, .05, .95), (-hw, .05, .95), 'wall')
    else:
        for i in range(10):
            x = -hw + .3 + i * .315
            for z in (.32, .635): g.prism([(x, z), (x + .3, z), (x + .3, z + .3), (x, z + .3)], .02, .13, 'wall', ''); g.tube([(x, .07, z), (x + .3, .07, z + .3)], .022, 4, 'wall', False); g.tube([(x + .3, .07, z), (x, .07, z + .3)], .022, 4, 'wall', False)

# ---- C: brick mill
def voussoirs(g, w, zs, rise, n, th=.36, m='trim'):
    if g.lo: return
    P = arc(w, zs, n, rise); Q = arc(w, zs, n, rise, 0, th)
    for i in range(n): e = .06 if i % 2 else 0; a, b, c, d = P[i], P[i + 1], Q[i + 1], Q[i]; k = (1 + e); g.prism([a, (d[0] * k - a[0] * e, d[1] + e * .3), (c[0] * k - b[0] * e, c[1] + e * .3), b][::-1], -.045 - e * .3, .0, m, 'f')
@mod('c0', H0)
def c0(g):
    w = 2.7; A = arch(w, .55, 3.15, 6 if g.lo else 10, .34); g.wall(rect(-hw, hw, 0, H0), [A], 0, 'wall', .3); g.reveal(A, 0, .26, 'wall'); window(g, -w / 2, w / 2, .55, 3.15, .2, 6, 4, 'frame', .06, .03); T = arch(w, 3.15, 3.15, 6 if g.lo else 10, .34)[2:]; g.add([(x, .23, z) for x, z in T], [tuple(range(len(T)))], 'glass')
    voussoirs(g, w, 3.15, .34, 15); g.box(-hw, hw, -.09, 0, 0, .5, 'trim', .02, 'blr'); g.box(-w / 2 - .1, w / 2 + .1, -.14, .24, .46, .58, 'trim', .015); pilaster(g, -hw, .5, .5, H0 - .02, .1, 'wall')
    if not g.lo:
        g.tube([(0, 0, 4.22), (0, -.45, 4.36), (0, -.68, 4.28), (0, -.72, 4.16)], .022, 6, 'iron'); g.lathe([(.04, .12), (.09, .1), (.24, 0), (.23, -.01)], 0, -.72, 12, 'iron', z=4.03); g.sphere(0, -.72, 4.03, .07, 'glow', 8)
        for x in (-1.0, 1.0): g.tube([(x * .9, .2, 3.15), (x * .75, .2, 3.15 + .30)], .014, 4, 'frame')
    string_course(g, H0 - .26, .12, .26, 'trim')
@mod('c1')
def c1(g):
    w = 2.16; A = arch(w, .7, 2.5, 6 if g.lo else 10, .24); g.wall(rect(-hw, hw, 0, H), [A], 0, 'wall', .3); g.reveal(A, 0, .24, 'wall'); window(g, -w / 2, w / 2, .7, 2.5, .18, 5, 4, 'frame', .05, .024); T = arch(w, 2.5, 2.5, 6 if g.lo else 10, .24)[2:]; g.add([(x, .21, z) for x, z in T], [tuple(range(len(T)))], 'glass'); voussoirs(g, w, 2.5, .24, 13, .3)
    g.box(-w / 2 - .12, w / 2 + .12, -.13, .2, .58, .72, 'trim', .015); pilaster(g, -hw, .5, 0, H - .02, .1, 'wall')
    if not g.lo:
        for i in range(12): x = -hw + .3 + i * .27; g.box(x, x + .13, -.07, 0, H - .34, H - .26, 'wall', 0, 'b')
        g.box(-hw + .25, hw - .25, -.07, 0, H - .26, H - .18, 'wall', 0, 'blr'); q = arc(.36, 0, 10, 1); g.prism([(-hw + .16 * math.cos(a / 10 * math.tau) * (1 if a % 2 else .45), 3.0 + .16 * math.sin(a / 10 * math.tau) * (1 if a % 2 else .45)) for a in range(10)], -.14, -.1, 'iron', 'f')
        g.quad((-.35, .15, 1.65), (.35, .15, 1.65), (.35, -.12, 2.05), (-.35, -.12, 2.05), 'glass')
@mod('c9', 1.6, (2, 2))
def c9(g):
    g.wall(rect(-hw, hw, 0, 1.45), [], 0, 'wall', .3); g.box(-hw, hw, -.2, .34, 1.4, 1.55, 'trim', .02, 'lr'); g.box(-hw - .25, -hw + .25, -.14, .3, 0, 1.45, 'wall', .01); g.box(-hw - .32, -hw + .32, -.28, .42, 1.42, 1.62, 'trim', .02)
    if not g.lo:
        for r, (z, d) in enumerate(((.42, .06), (.56, .12), (.70, .18))):
            g.box(-hw, hw, -d, 0, z + .07, z + .14, 'wall', 0, 'blr')
            for i in range(14): x = -hw + (i + .25) * W / 14; g.box(x, x + .13, -d, 0, z, z + .07, 'wall', 0, 'b')
        for i in range(5): x = -hw + .5 + i * .65; g.box(x, x + .4, -.04, 0, 1.0, 1.28, 'trim', .01, 'b')

# ---- D: seaside deco
@mod('d1')
def d1(g):
    O = rect(-1.55, 1.55, .95, 2.45); g.wall(rect(-hw, hw, 0, H), [O], 0, 'wall', .24); g.reveal(O, 0, .16, 'trim'); window(g, -1.55, 1.55, .95, 2.45, .12, 4, 3, 'frame', .05, .03); 
    P = [(-1.72, -.02)] + [(-1.72 + .5 * (1 - math.cos(a)), -.02 - .62 * math.sin(a)) for a in [math.pi / 2 * i / 6 for i in range(1, 7)]]; P += [(-x, y) for x, y in reversed(P)]; n = len(P)
    g.hull([(x, y, 2.55) for x, y in P] + [(x, y, 2.67) for x, y in P], [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'trim'); g.box(-1.62, 1.62, -.08, .02, .84, .95, 'trim', .015, 'b')
    for z in (.28, .44, .60): g.box(-hw, hw, -.05, 0, z, z + .07, 'trim', .012, 'blr')
    g.box(-.09, .09, -.10, .14, .95, 2.45, 'trim', .02); g.box(-hw, hw, -.06, 0, H - .14, H, 'trim', .01, 'blr')
@mod('d2')
def d2(g):
    D = rect(-.62, .62, .12, 2.4); C = [(1.25 + .3 * math.cos(a / 14 * math.tau), 1.6 + .3 * math.sin(a / 14 * math.tau)) for a in range(14)]; g.wall(rect(-hw, hw, 0, H), [D, C], 0, 'wall', .24); g.reveal(D, 0, .16, 'trim'); g.reveal(C, 0, .12, 'trim'); window(g, -.62, .62, .12, 2.4, .12, 2, 4); g.add([(x, .1, z) for x, z in C], [tuple(range(14))], 'glass')
    n = 6 if g.lo else 14; P = [(-1.45 * math.cos(i / n * math.pi), -1.15 * math.sin(i / n * math.pi) ** .8) for i in range(n + 1)]; k = len(P); g.hull([(x, y, -.03) for x, y in P] + [(x, y, .1) for x, y in P], [tuple(range(k)), tuple(range(k, 2 * k))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)], 'trim')
    g.add([(x, y, z) for z in (.1, .5) for x, y in P] + [(x * .955, y * .95, z) for z in (.5, .1) for x, y in P], [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(3) for i in range(k - 1)], 'wall')
    for z in (.68, .86, 1.04): g.tube([(x * .98, y * .98, z) for x, y in P], .022, 6, 'steel')
    if not g.lo: [g.tube([(P[i][0] * .98, P[i][1] * .98, .5), (P[i][0] * .98, P[i][1] * .98, 1.04)], .016, 5, 'steel') for i in range(1, k - 1, 3)]; g.sweep([(0, 0), (.04, 0), (.04, .07), (0, .08)], [C[-i] for i in range(14)], 0, 'trim', closed=True); g.tube([(x, y, .45) for x, y in ((-1.0, -.5, ), (-1.0, -.45))], .02, 4, 'steel'); plant(g, -.95, -.55, .3, .5, 2, 22); g.lathe([(.14, 0), (.2, .24), (.16, .26)], -.95, -.55, 9, 'tile', z=.1)
    for z in (2.7, 2.86, 3.02): g.box(-hw, hw, -.05, 0, z, z + .07, 'trim', .012, 'blr')
    g.box(-hw, hw, -.06, 0, H - .14, H, 'trim', .01, 'blr')
@mod('d9', 2.0, (2, 2))
def d9(g):
    g.wall(rect(-hw, hw, 0, 1.2), [], 0, 'wall', .25); g.box(-hw, hw, -.07, .3, 1.16, 1.28, 'trim', .015, 'lr')
    for i, (x, h) in enumerate(((-.62, 1.65), (-.31, 1.9), (0, 2.2), (.31, 1.9), (.62, 1.65))): g.box(x - .10, x + .10, -.22, .22, 0, h, 'trim', .025, 'd')
    for z in (.3, .5, .7): g.box(-hw, -.8, -.05, 0, z, z + .08, 'trim', .012, 'br'); g.box(.8, hw, -.05, 0, z, z + .08, 'trim', .012, 'bl')

# ---- E: glass and precast
@mod('e0', H0)
def e0(g):
    g.quad((-hw, .35, 0), (hw, .35, 0), (hw, .35, H0), (-hw, .35, H0), 'glass'); g.box(-hw, hw, -.35, .4, 0, .12, 'trim', .015, 'lrb'); g.box(-hw, hw, -.02, .5, H0 - .42, H0, 'steel', .015, 'lrb')
    for x in (-hw, -.6, .6): g.box(x - .045, x + .045, -.05, .36, .12, H0 - .42, 'steel', .01)
    for z in (1.1, 2.7): g.box(-hw, hw, .24, .36, z - .03, z + .03, 'steel', 0, 'lrb')
    g.box(-hw, hw, -1.7, -.02, 3.15, 3.33, 'steel', .02, 'lr')
    if not g.lo: [g.lathe([(.09, 0), (.09, -.01)], x, -1.0, 10, 'glow', z=3.145) for x in (-1.2, 0, 1.2)]; [g.tube([(x, -.02, 4.1), (x, -1.45, 3.33)], .018, 5, 'steel') for x in (-1.2, 1.2)]; g.box(-.05, .05, .18, .24, .95, 1.35, 'steel', .01); g.box(-.58, .58, .30, .36, .12, .2, 'steel'); plant(g, 1.2, -.05, .5, .55, 7, 26); g.box(.85, 1.55, -.3, .15, .12, .52, 'concrete', .02)
@mod('e1')
def e1(g):
    g.quad((-hw, .04, .95), (hw, .04, .95), (hw, .04, H), (-hw, .04, H), 'glass'); g.quad((-hw, .05, 0), (hw, .05, 0), (hw, .05, .95), (-hw, .05, .95), 'rubber'); g.add([(-hw, .3, 0), (hw, .3, 0), (hw, .3, H), (-hw, .3, H)], [(3, 2, 1, 0)], 'concrete')
    for x in (-hw, -.6, .6): g.box(x - .03, x + .03, -.15, .05, 0, H, 'steel', .008, 'btd')
    for z in (0, .95): g.box(-hw, hw, -.035, .05, z, z + .07, 'steel', .008, 'blr')
    if not g.lo: g.box(-.57, .57, -.02, .04, 2.6, 2.64, 'steel', 0, 'b'); g.quad((-.55, -.02, 2.66), (.55, -.02, 2.66), (.55, .03, 3.42), (-.55, .03, 3.42), 'glass'); [g.box(-hw + .04, hw, -.08, -.03, .2 + i * .16, .24 + i * .16, 'steel', 0, 'blr') for i in range(4)]
@mod('e2')
def e2(g):
    O, I = rect(-1.62, 1.62, .32, 3.2), rect(-1.32, 1.16, .74, 2.9); g.wall(rect(-hw, hw, 0, H), [O], -.1, 'concrete', .46); V = [(x, -.1, z) for x, z in O] + [(x, .34, z) for x, z in I]; g.add(V, [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)], 'concrete'); window(g, -1.32, 1.16, .74, 2.9, .32, 2, 1, 'steel', .06, .05)
    g.box(-hw - .02, -hw + .02, -.11, 0, 0, H, 'dark', 0, 'b'); g.box(-hw, hw, -.11, 0, -.012, .012, 'dark', 0, 'b')
    if not g.lo: [g.lathe([(.03, 0), (.03, .004)], x, -.1, 6, 'dark') if False else g.box(x - .025, x + .025, -.104, -.1, z - .025, z + .025, 'dark', 0, 'b') for x in (-1.71, 1.71) for z in (.2, 3.32)]; [g.box(-1.3 + i * .31, -1.27 + i * .31, .02, .3, .76, 2.88, 'steel', 0, 'b') for i in range(1, 8, 2)] if False else None
@mod('e9', 2.4, (2, 1))
def e9(g):
    g.box(-hw, hw, -.06, .3, 0, .35, 'steel', .02, 'lr'); [g.box(x - .04, x + .04, -.02, .2, .35, 2.4, 'steel', .01) for x in (-hw, 0)]
    for i in range(4 if g.lo else 12): z = .5 + i * (.46 if g.lo else .155); g.add([(-hw, -.05, z), (hw, -.05, z), (hw, .05, z + .11), (-hw, .05, z + .11)], [(0, 1, 2, 3)], 'steel')
    g.box(-hw, hw, -.06, .2, 2.3, 2.4, 'steel', .01, 'lr')

# ---- sides, floors, roof
@mod('s0')
def s0(g):
    g.wall(rect(-hw, hw, 0, H), [], 0, 'wall', .24, .9); g.box(-hw, hw, -.02, 0, H - .14, H - .06, 'trim', 0, 'blr')
    if not g.lo: downpipe(g, 1.1, H); g.box(-.9, -.5, -.03, 0, 2.6, 2.9, 'steel', .01, 'b'); [g.box(-.88, -.52, -.045, -.03, 2.62 + i * .06, 2.65 + i * .06, 'iron', 0, 'b') for i in range(5)]; g.tube([(-1.5, -.03, 0), (-1.5, -.03, 2.1), (-1.3, -.03, 2.3), (-1.3, -.03, H)], .012, 4, 'rubber', False)
@mod('s1')
def s1(g):
    O = rect(-.5, .5, 1.0, 2.3); g.wall(rect(-hw, hw, 0, H), [O], 0, 'wall', .24, .9); g.reveal(O, 0, .14, 'trim'); window(g, -.5, .5, 1.0, 2.3, .1, 2, 2); g.box(-.66, .66, -.42, .01, 2.38, 2.46, 'trim', .01, 'b'); g.box(-.6, .6, -.07, .01, .92, 1.0, 'trim', .01, 'b'); g.box(-hw, hw, -.02, 0, H - .14, H - .06, 'trim', 0, 'blr'); acunit(g, .75, 0, .55, .7, .5, .26) if not g.lo else None
@mod('fl', 0, (2, 2), top=.3, ctx=False)
def fl(g):
    g.box(-hw, hw, .28, 6.2, -.26, 0, 'concrete', 0); g.box(-hw, hw, .28, .6, -.6, -.26, 'concrete', 0, 'lr'); g.box(-hw - .18, -hw + .18, .35, .71, 0, 2.9, 'concrete', .02); g.box(-hw - .18, -hw + .18, 3.6, 3.96, 0, 2.9, 'concrete', 0)
    g.quad((-hw, 4.6, 0), (hw, 4.6, 0), (hw, 4.6, 3.0), (-hw, 4.6, 3.0), 'wall')
    if not g.lo:
        r = random.Random(2); g.box(-hw + .5, -hw + .58, .7, 4.5, 0, 2.9, 'wall'); g.box(-.6, .9, 2.2, 2.95, .68, .74, 'shutter', .01); [g.box(x, x + .06, y, y + .06, 0, .68, 'shutter') for x in (-.55, .8) for y in (2.25, 2.85)]; g.box(-.1, .4, 1.55, 2.0, .40, .46, 'cloth', .02); g.box(-.1, .4, 1.52, 1.58, .46, .95, 'cloth', .02); g.box(1.2, 1.7, 4.1, 4.55, 0, 2.0, 'frame', .01); [g.box(1.22, 1.68, 4.08, 4.1, .1 + i * .48, .5 + i * .48, 'shutter', .01) for i in range(4)]
        for i in range(9): x = -hw + .2 + i * .4; z = r.random() * .3; g.tube([(x, .3, -.1 - .1 * (i % 2)), (x + .03, -.05 - z * .5, -.12), (x + .05 * r.random(), -.2 - z, -.2 - z)], .009, 3, 'iron')
@mod('rf', 0, (1, 1), top=.3, ctx=False)
def rf(g): g.box(-hw, hw, 0, 3.6, -.2, 0, 'concrete', 0)
@mod('tank', 0, (1, 1), top=4, ctx=False)
def tank(g):
    [g.box(x - .1, x + .1, y - .1, y + .1, 0, 1.0, 'concrete', .01) for x in (-.75, .75) for y in (-.75, .75)]; g.box(-1.0, 1.0, -1.0, 1.0, 1.0, 1.14, 'concrete', .015)
    P = [(.86, 0)]; [P.extend([(.86, .12 + i * .24), (.89, .16 + i * .24), (.89, .26 + i * .24), (.86, .30 + i * .24)]) for i in range(5)] if not g.lo else None; P += [(.86, 1.36), (.80, 1.46), (.40, 1.58), (.28, 1.58), (.28, 1.68), (.24, 1.72), (0, 1.73)]; g.lathe(P, 0, 0, 22, 'rubber', z=1.14); g.tube([(.95, 0, 1.3), (1.1, 0, 1.3), (1.1, 0, .05), (1.6, 0, .05)], .035, 6, 'steel')
@mod('acs', 0, (1, 1), top=2, ctx=False)
def acs(g):
    for k in (-1, 1):
        g.box(k * .95 - .8, k * .95 + .8, -.7, .7, .22, 1.35, 'steel', .03); g.lathe([(.56, 0), (.56, .14), (.5, .14), (.48, .04), (.1, .06), (.1, .12), (0, .12)], k * .95, 0, 18, 'iron', z=1.35); g.box(k * .95 - .7, k * .95 + .7, -.62, .62, 0, .22, 'concrete')
        if not g.lo: [g.box(k * .95 - .74, k * .95 + .74, -.72, -.70, .32 + i * .11, .36 + i * .11, 'iron', 0, 'b') for i in range(9)]
    if not g.lo: g.tube([(1.75, 0, .7), (2.3, 0, .7), (2.3, 0, .1), (2.3, 2.2, .1)], .09, 8, 'steel')
@mod('stair', 0, (2, 2), top=3.2, ctx=False)
def stair(g):
    D = rect(-.45, .45, 0, 2.05); L = [(-1.4, 0), (-.45, 0), (-.45, 2.05), (.45, 2.05), (.45, 0), (1.4, 0), (1.4, 2.6), (-1.4, 2.6)]; g.wall(L, [], -1.3, 'wall'); g.box(-1.4, 1.4, -1.3, 1.5, 0, 2.6, 'wall', 0, 'fd'); g.box(-.45, .45, -1.24, -1.2, 0, 2.05, 'shutter', 0, 'b'); g.box(-1.6, 1.6, -1.75, 1.7, 2.6, 2.74, 'trim', .015); g.box(-.7, .7, -1.8, -1.3, 2.18, 2.25, 'trim', .01, 'b')
    if not g.lo: g.sphere(.36, -1.26, 1.0, .03, 'steel', 6); g.tube([(1.0, -1.34, 2.74), (1.0, -1.34, 5.4)], .02, 5, 'steel'); [g.tube([(1.0 - .5 + i * .02, -1.34, 5.2 - i * .16), (1.0 + .5 - i * .02, -1.34, 5.2 - i * .16)], .01, 4, 'steel') for i in range(4)]; g.lathe([(0, 0), (.2, .03), (.38, .12), (.45, .2), (.44, .205), (.2, .045), (0, .015)], -.8, .3, 14, 'steel', z=2.95); g.tube([(-.8, .3, 2.74), (-.8, .3, 2.96)], .03, 5, 'iron')
@mod('mast', 0, (1, 3), top=9, ctx=False)
def mast(g):
    n = 7; c = [(-.32, -.32), (.32, -.32), (.32, .32), (-.32, .32)]
    for x, y in c: g.tube([(x * 1.4, y * 1.4, 0), (x * .5, y * .5, 8)], .035, 4, 'steel')
    for i in range(n):
        k0, k1 = 1.4 - .9 * i / n, 1.4 - .9 * (i + 1) / n; z0, z1 = 8 * i / n, 8 * (i + 1) / n
        for a in range(4): p, q = c[a], c[(a + 1) % 4]; g.tube([(p[0] * k0, p[1] * k0, z0), (q[0] * k1, q[1] * k1, z1)], .016, 3, 'steel', False); g.tube([(p[0] * k1, p[1] * k1, z1), (q[0] * k1, q[1] * k1, z1)], .016, 3, 'steel', False)
    for z, a in ((5.2, .3), (6.3, 2.2), (6.9, 4.0)): q = G(g.lo); q.lathe([(0, 0), (.2, .03), (.4, .13), (.46, .2), (.45, .21), (0, .02)], 0, 0, 14, 'steel'); b0 = len(g.v); g.v += [(math.cos(a) * (.35 + h) - math.sin(a) * x, math.sin(a) * (.35 + h) + math.cos(a) * x, z + y) for x, y, h in q.v]; g.f += [tuple(b0 + i for i in f) for f in q.f]; g.m += q.m; g.uv += q.uv
    g.tube([(0, 0, 8), (0, 0, 9)], .02, 4, 'steel'); g.sphere(0, 0, 8.15, .1, 'lamp', 8)
@mod('bill', 0, (3, 2), top=5.4, ctx=False)
def bill(g):
    g.box(-3.7, 3.7, -.12, .06, 1.5, 5.1, 'iron', .02); g.quad((-3.58, -.125, 1.62), (3.58, -.125, 1.62), (3.58, -.125, 4.98), (-3.58, -.125, 4.98), 'sign', True)
    for x in (-3, -1, 1, 3): g.box(x - .06, x + .06, .06, .18, 0, 5.0, 'steel'); g.tube([(x, .12, 3.6), (x, 2.0, 0)], .045, 4, 'steel')
    if not g.lo: [g.tube([(-3 + 2 * i, .14, 0), (-1 + 2 * i, .14, 1.5)], .03, 4, 'steel') for i in range(3)]; g.box(-3.7, 3.7, -.8, -.12, 1.4, 1.45, 'steel'); [(g.tube([(x, -.12, 1.45), (x, -.95, 1.3)], .02, 4, 'iron'), g.box(x - .16, x + .16, -1.05, -.9, 1.24, 1.34, 'glow', .01)) for x in (-2.7, -.9, .9, 2.7)]

def build(names=None):
    sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    hi, lo, ctx = {}, {}, {}
    for i, (n, (f, h, pc, top, cx)) in enumerate(MOD.items()):
        if names and n not in names: continue
        for L, D in ((False, hi), (True, lo)):
            g = G(L); f(g); zs = [v[2] for v in g.v]; xs = [v[0] for v in g.v]; D[n + ('_l' if L else '')] = [g.obj(n, pieces=(*pc, *((min(xs), max(xs), min(zs), max(zs)) if not h else (-hw, hw, 0, h))), seed=i + 1)]
        if cx:
            q = G(True); f(q); C = G(True); [C.merge(q, dx * W, 0, dz * h) for dx, dz in ((-1, 0), (1, 0), (0, 1), (0, -1)) if h or dz == 0]; C.merge(q, 0, 0, h) if h == 0 else None; ctx[n] = [C.obj(n + '_ctx')]
        if h == H0 or n in ('stair', 'tank', 'acs', 'fl'): p = G(True); p.quad((-12, -12, -.01 if n != 'fl' else -3.6), (12, -12, -.01 if n != 'fl' else -3.6), (12, 12, -.01 if n != 'fl' else -3.6), (-12, 12, -.01 if n != 'fl' else -3.6), 'dark'); ctx.setdefault(n, []).append(p.obj('ground'))
    return hi, lo, ctx

if __name__ == '__main__' and 'kit.py' in ' '.join(sys.argv):
    a = sys.argv[sys.argv.index('--') + 1:]; hi, lo, ctx = build(set(a[2:]) or None)
    for D in (hi, lo): print({k: sum(len(p.vertices) - 2 for p in v[0].data.polygons) for k, v in D.items()}, flush=True)
    if a[0] == 'export':
        everything = {**hi, **lo}; done = pack.bake(everything, .9, 40, ctx={**ctx, **{k + '_l': v for k, v in ctx.items()}}); pack.write(os.path.join(a[1], 'kit.bin'), done)
    else:
        import preview; preview.kit(hi, a[1], W, H, H0)
