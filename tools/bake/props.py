# Street, harbour and shore props. Blender -b --factory-startup --python props.py -- <export|preview> <outdir> [names]
import bpy, sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kitlib import *
import pack
from kit import plant
import traffic
P = {}
def prop(name, ao=1.0, ground=True):
    def d(f): P[name] = (f, ao, ground); return f
    return d
TAU = math.tau
def card(g, c, u, v, uv=((0, 0), (1, 0), (1, 1), (0, 1)), m='plant'):
    c, u, v = Vector(c), Vector(u), Vector(v); g.add([tuple(c - u - v), tuple(c + u - v), tuple(c + u + v), tuple(c - u + v)], [(0, 1, 2, 3)], m, [uv])
def cell(i): x, y = (i % 2) * .5, (i // 2) * .5; return ((x + .01, y + .01), (x + .49, y + .01), (x + .49, y + .49), (x + .01, y + .49))
def limb(g, p, d, l, r, n, rr, bend=.35, m='shutter', seg=7):
    pts, rad = [Vector(p)], [r]; d = Vector(d).normalized()
    for i in range(n): d = (d + Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), rr.uniform(-.2, .6))) * bend / n * 1.6).normalized(); pts.append(pts[-1] + d * l / n); rad.append(r * (1 - .72 * (i + 1) / n))
    g.tube([tuple(q) for q in pts], rad, seg, m, False); return pts, d
def canopy(g, tips, n, size, rr, kind=0, squash=.7):
    ctr = sum((Vector(t) for t in tips), Vector()) / len(tips)
    for i in range(n):
        t = Vector(rr.choice(tips)); o = Vector((rr.gauss(0, 1), rr.gauss(0, 1), rr.gauss(0, 1) * squash)); o = o.normalized() * (rr.random() ** .5) * 1.5 * size; c = t + o; nrm = (c - ctr).normalized() + Vector((rr.uniform(-.7, .7), rr.uniform(-.7, .7), rr.uniform(-.1, .9))); nrm.normalize(); u = nrm.cross(Vector((0, 0, 1))); u = u.normalized() if u.length > .01 else Vector((1, 0, 0)); v = nrm.cross(u); a = rr.random() * TAU; s = size * rr.uniform(.55, 1.0); card(g, c, (u * math.cos(a) + v * math.sin(a)) * s, (v * math.cos(a) - u * math.sin(a)) * s, cell(kind))

@prop('tree', 2.4)
def tree(g, kind=0, seed=4, h=3.1, n=330):
    rr = random.Random(seed); pts, d = limb(g, (0, 0, -.2), (.08, .05, 1), h, .24, 5, rr, .25, seg=9); tips = []; g.lathe([(.42, -.1), (.32, .12), (.25, .4)], 0, 0, 9, 'shutter')
    for i in range(7):
        a = i / 7 * TAU + rr.random() * .5; q, e = limb(g, pts[-1 if i % 2 else -2], (math.cos(a), math.sin(a), .75 + .5 * rr.random()), 2.2 + rr.random(), .11, 4, rr, .5, seg=5); tips += [q[-1], q[-2]]
        for k in range(2 if not g.lo else 0): b = a + rr.uniform(-.8, .8); q2, _ = limb(g, q[2], (math.cos(b), math.sin(b), .6), 1.4, .05, 3, rr, .5, seg=4); tips.append(q2[-1])
    canopy(g, [tuple(t) for t in tips], n if not g.lo else n // 5, .62 if not g.lo else 1.25, rr, kind)
@prop('treeb', 2.4)
def treeb(g): tree(g, 1, 9, 2.6, 300)
@prop('hedge', 1.0)
def hedge(g):
    g.box(-1.1, 1.1, -.35, .35, 0, .5, 'concrete', .03); rr = random.Random(3); canopy(g, [(x * .3, 0, .75 + .12 * (x % 2)) for x in range(-3, 4)], 110 if not g.lo else 24, .26 if not g.lo else .5, rr, 1, .5); canopy(g, [(x * .3, -.1, .95) for x in range(-3, 4)], 40 if not g.lo else 6, .2, rr, 2, .4)
def frond(g, p, a, l, droop, w, rr, lift=.55):
    n = 4 if g.lo else 9; d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-math.sin(a), math.cos(a), 0)); q = Vector(p); pts = [q.copy()]; e = lift
    for i in range(n): q = q + (d * math.cos(e) + Vector((0, 0, math.sin(e)))) * l / n; pts.append(q.copy()); e -= droop / n * (1 + i * .12)
    V, F, U = [], [], []
    for i, c in enumerate(pts): t = i / n; k = w * (.35 + .65 * math.sin(min(1, t * 1.25 + .12) * math.pi) ** .7); V += [tuple(c + s * k - Vector((0, 0, k * .55))), tuple(c), tuple(c - s * k - Vector((0, 0, k * .55)))]
    for i in range(n): b = i * 3; u0, u1 = .52 + .46 * i / n, .52 + .46 * (i + 1) / n; F += [(b, b + 1, b + 4, b + 3), (b + 1, b + 2, b + 5, b + 4)]; U += [((u0, .99), (u0, .75), (u1, .75), (u1, .99)), ((u0, .75), (u0, .51), (u1, .51), (u1, .75))]
    g.add(V, F, 'plant', U)
@prop('palm', 2.0)
def palm(g, seed=2, h=8.6):
    rr = random.Random(seed); n = 6 if g.lo else 16; pts = [(.9 * (i / n) ** 1.7, .12 * math.sin(i / n * 3), h * i / n) for i in range(n + 1)]; rad = [.21 - .085 * (i / n) + (.10 if i == 0 else 0) + (.012 if i % 2 and not g.lo else 0) for i in range(n + 1)]; g.tube(pts, rad, 9, 'shutter', False); t = pts[-1]
    for i in range(19 if not g.lo else 11): k = i / 19; frond(g, (t[0], t[1], t[2] - .05), i * 2.399, 3.3 + .7 * rr.random(), 1.3 + 1.5 * k + .3 * rr.random(), .62, rr, 1.15 - 1.35 * k)
    if not g.lo: [g.sphere(t[0] + .24 * math.cos(i * 1.25), t[1] + .24 * math.sin(i * 1.25), t[2] - .28 - .05 * (i % 2), .13, 'tile', 8, (1, 1, 1.15)) for i in range(5)]
@prop('palmyra', 2.0)
def palmyra(g):
    rr = random.Random(5); n = 5 if g.lo else 12; h = 9.5; g.tube([(0, 0, h * i / n) for i in range(n + 1)], [.26 - .07 * i / n + (.12 if i == 0 else 0) for i in range(n + 1)], 9, 'shutter', False)
    for i in range(26 if not g.lo else 12): a = i * 2.399; e = rr.uniform(-.7, 1.35); d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))); s = Vector((-math.sin(a), math.cos(a), 0)); u = d.cross(s); c = Vector((0, 0, h)) + d * 1.15; g.tube([(0, 0, h), tuple(c)], .025, 3, 'shutter', False) if not g.lo else None; card(g, c + d * .45, s * .72, d * .72, ((.01, .51), (.49, .51), (.49, .99), (.01, .99)))

@prop('lampa')
def lampa(g):
    g.lathe([(.24, 0), (.24, .12), (.17, .2), (.15, .7), (.18, .74), (.10, .8), (.075, 1.0), (.06, 4.2), (.09, 4.25), (.05, 4.3), (.045, 4.9)], 0, 0, 10, 'iron')
    for s in (-1, 1):
        g.tube([(0, 0, 4.25), (s * .25, 0, 4.42), (s * .55, 0, 4.40), (s * .74, 0, 4.22), (s * .74, 0, 4.1)], .026, 6, 'iron'); g.lathe([(.03, .46), (.16, .34), (.19, .32), (.15, .32), (.09, -.02), (.03, -.06)], s * .74, 0, 8, 'iron', z=3.68); g.lathe([(.075, 0), (.135, .30)], s * .74, 0, 8, 'glow', z=3.69)
        if not g.lo: g.sweep([(0, 0), (.02, 0), (.02, .02), (0, .02)], [(s * (.28 + .13 * math.cos(a / 9 * TAU)), 4.2 + .13 * math.sin(a / 9 * TAU)) for a in range(9)], 0, 'iron', closed=True)
    g.lathe([(.09, 0), (.03, .1), (.05, .16), (0, .28)], 0, 0, 8, 'iron', z=4.9)
@prop('lampb')
def lampb(g):
    g.lathe([(.16, 0), (.16, .5), (.10, .55), (.055, 8.0)], 0, 0, 9, 'steel'); g.tube([(0, 0, 7.6), (0, -.6, 8.25), (0, -2.1, 8.45)], .042, 6, 'steel'); g.box(-.16, .16, -2.9, -2.0, 8.40, 8.50, 'steel', .02); g.box(-.12, .12, -2.85, -2.15, 8.38, 8.40, 'glow'); g.box(-.09, .09, -.12, -.09, .8, 1.15, 'iron', .01)
@prop('signal')
def signal(g):
    g.lathe([(.18, 0), (.18, .4), (.11, .5), (.08, 6.0)], 0, 0, 10, 'iron'); g.tube([(0, 0, 5.7), (-2.0, 0, 6.1), (-5.6, 0, 6.2)], [.07, .06, .045], 7, 'iron')
    def disc(q, x, y, c): b = len(g.v); g.v += [(x + a, y - .12 - k, c + e) for a, e, k in q.v]; g.f += [tuple(b + j for j in f) for f in q.f]; g.m += q.m; g.uv += q.uv
    for x, y, z in ((-5.2, 0, 5.45), (-2.9, 0, 5.42), (-.30, 0, 2.7)):
        g.box(x - .17, x + .17, y - .12, y + .12, z, z + .95, 'iron', .02); g.box(x - .26, x + .26, y + .02, y + .05, z - .10, z + 1.05, 'dark')
        for i, m in enumerate(('glow', 'frame', 'lamp')):
            c = z + .17 + i * .3; q = G(g.lo); q.lathe([(.10, 0), (.10, .02), (0, .035)], 0, 0, 10, m); disc(q, x, y, c)
            if not g.lo: q = G(); q.lathe([(.12, 0), (.13, .15)], 0, 0, 10, 'iron'); disc(q, x, y, c)
@prop('gantry')
def gantry(g):
    for s in (-1, 1): g.box(s * 11.2 - .22, s * 11.2 + .22, -.22, .22, 0, 7.4, 'steel', .03); g.box(s * 11.2 - .45, s * 11.2 + .45, -.45, .45, 0, .5, 'concrete', .04)
    for y in (-.4, .4):
        for z in (6.4, 7.3): g.tube([(-11.2, y, z), (11.2, y, z)], .06, 6, 'steel')
        for i in range(6 if g.lo else 18): x = -11.2 + i * 22.4 / (6 if g.lo else 18); d = 22.4 / (6 if g.lo else 18); g.tube([(x, y, 6.4 + .9 * (i % 2)), (x + d, y, 7.3 - .9 * (i % 2))], .03, 4, 'steel', False)
    for x in (-5.4, 5.4): g.box(x - 3.9, x + 3.9, -.62, -.52, 5.7, 7.7, 'iron', .02); g.quad((x - 3.8, -.625, 5.8), (x + 3.8, -.625, 5.8), (x + 3.8, -.625, 7.6), (x - 3.8, -.625, 7.6), 'sign', True)
@prop('pole')
def pole(g):
    g.lathe([(.17, 0), (.10, 8.6)], 0, 0, 8, 'concrete')
    for z, w in ((8.1, 1.1), (7.4, .9)):
        g.box(-w, w, -.05, .05, z, z + .09, 'iron')
        for x in (-w + .08, -w * .45, w * .45, w - .08): g.lathe([(.03, 0), (.055, .03), (.03, .06), (.055, .09), (.03, .12), (.045, .16)], x, 0, 7, 'trim', z=z + .09)
    if not g.lo: g.lathe([(.26, 0), (.28, .05), (.28, .75), (.22, .82), (0, .84)], .42, 0, 12, 'steel', z=5.6); [g.box(.42 + .27 * math.cos(a) - .015, .42 + .27 * math.cos(a) + .015, .27 * math.sin(a) - .015, .27 * math.sin(a) + .06, 5.7, 6.3, 'steel') for a in (0, 1, 2, 3, 4, 5)]; g.box(.05, .45, -.04, .04, 5.5, 5.6, 'iron'); g.tube([(.42, 0, 6.45), (.42, 0, 6.8), (.2, 0, 7.4)], .012, 4, 'rubber')
@prop('bench')
def bench(g):
    for x in (-.75, .75): g.prism([(x - .03, 0), (x + .03, 0), (x + .03, .42), (x - .03, .42)], -.25, .22, 'iron'); g.tube([(x, .2, .42), (x, .32, .9)], .025, 5, 'iron')
    for i in range(5): g.box(-.95, .95, -.24 + i * .095, -.165 + i * .095, .42, .455, 'shutter', .008)
    for i in range(3): g.box(-.95, .95, .235 + i * .033, .26 + i * .033, .54 + i * .13, .64 + i * .13, 'shutter', .008)
@prop('bin')
def bin_(g): g.lathe([(.22, .05), (.25, .8), (.27, .82), (.27, .88), (.2, .95), (0, 1.0)], 0, 0, 12, 'frame'); [g.lathe([(.235 + i * .008, 0), (.26 + i * .008, .02), (.235 + i * .008, .04)], 0, 0, 12, 'iron', z=.2 + i * .25) for i in range(3)] if not g.lo else None
@prop('boll')
def boll(g): g.lathe([(.11, 0), (.11, .1), (.08, .14), (.07, .7), (.09, .72), (.09, .77), (.06, .82), (.07, .88), (0, .94)], 0, 0, 10, 'iron'); g.lathe([(.078, 0), (.078, .07)], 0, 0, 10, 'trim', z=.55)
@prop('cone')
def cone(g): g.box(-.2, .2, -.2, .2, 0, .04, 'cloth', .01); g.lathe([(.15, .04), (.09, .3), (.09, .3), (.055, .48), (.03, .66), (0, .67)], 0, 0, 12, 'cloth'); g.lathe([(.108, .24), (.072, .42)], 0, 0, 12, 'trim')
@prop('jersey')
def jersey(g): g.prism([(-.32, 0), (.32, 0), (.32, .08), (.14, .32), (.09, .82), (-.09, .82), (-.14, .32), (-.32, .08)], -1.5, 1.5, 'concrete'); g.prism([(-.115, .56), (.115, .56), (.105, .68), (-.105, .68)], -1.505, 1.505, 'cloth', '')
@prop('kiosk')
def kiosk(g):
    g.box(-1.2, 1.2, -.7, .8, 0, .95, 'frame', .02); g.box(-1.3, 1.3, -.95, -.6, .95, 1.02, 'shutter', .015); [g.box(x - .05, x + .05, y - .05, y + .05, .95, 2.4, 'frame') for x in (-1.15, 1.15) for y in (-.65, .75)]; g.box(-1.2, 1.2, .72, .8, .95, 2.4, 'frame'); g.box(-1.5, 1.5, -1.2, 1.0, 2.4, 2.48, 'steel', .02); g.quad((-1.4, -1.21, 2.5), (1.4, -1.21, 2.5), (1.4, -1.21, 2.95), (-1.4, -1.21, 2.95), 'sign', True); g.box(-1.42, 1.42, -1.2, -1.15, 2.48, 2.97, 'iron')
    if not g.lo:
        rr = random.Random(8)
        for z in (1.3, 1.65, 2.0): g.box(-1.1, 1.1, .5, .72, z, z + .02, 'shutter'); [g.box(-1.05 + i * .16, -.94 + i * .16, .54, .66, z + .02, z + .1 + rr.random() * .18, rr.choice(['cloth', 'tile', 'trim', 'steel', 'frame'])) for i in range(13)]
        [g.lathe([(.07, 0), (.08, .02), (.08, .16), (.05, .2), (.05, .23), (0, .23)], -1.0 + i * .24, -.78, 9, 'glass' if i % 2 else 'tile', z=1.02) for i in range(5)]; [g.tube([(-1.1 + i * .2, -1.1, 2.4), (-1.1 + i * .2, -1.1, 2.0)], .035, 5, ['cloth', 'steel', 'trim'][i % 3]) for i in range(12)]; g.lathe([(.13, 0), (.15, .02), (.15, .3), (.05, .38), (.03, .42), (0, .43)], .7, -.5, 12, 'steel', z=1.02)
@prop('stop')
def stop(g):
    [g.box(x - .05, x + .05, .55, .65, 0, 2.5, 'steel', .01) for x in (-1.9, 0, 1.9)]; g.box(-2.15, 2.15, -.75, .8, 2.5, 2.6, 'steel', .02); g.box(-1.85, -.05, .58, .62, .4, 2.2, 'glass'); g.box(.05, 1.85, .55, .65, .5, 2.2, 'iron', .02); g.quad((.12, .545, .56), (1.78, .545, .56), (1.78, .545, 2.14), (.12, .545, 2.14), 'sign', True); [g.box(-1.7, 1.7, .05 + i * .13, .15 + i * .13, .46, .5, 'shutter', .01) for i in range(3)]; [g.box(x - .03, x + .03, .08, .42, 0, .46, 'steel') for x in (-1.4, 0, 1.4)]; g.box(-2.0, 2.0, -.1, .1, 2.46, 2.5, 'glow')

@prop('skyw', 2.0, False)
def skyw(g):   # half of a footbridge, hinged at x = 0, reaching to x = -14.5
    L = 14.5; g.box(-L, .4, -1.6, 1.6, 6.0, 6.28, 'concrete', .02); [g.box(-L, .4, y - .10, y + .10, 5.75, 6.55, 'wall', .02) for y in (-1.6, 1.6)]; [g.box(-L, .4, y - .07, y + .07, 8.55, 8.72, 'wall', .02) for y in (-1.6, 1.6)]; n = 5 if g.lo else 9
    for y in (-1.6, 1.6):
        for i in range(n + 1): x = .3 - (L + .2) * i / n; g.box(x - .05, x + .05, y - .05, y + .05, 6.4, 8.6, 'wall')
        for i in range(n): x0, x1 = .3 - (L + .2) * i / n, .3 - (L + .2) * (i + 1) / n; g.tube([(x0, y, 6.5 if i % 2 else 8.6), (x1, y, 8.6 if i % 2 else 6.5)], .045, 5, 'wall', False)
        if not g.lo: [g.box(-L, .3, y * .96 - .015, y * .96 + .015, z, z + .035, 'steel') for z in (7.0, 7.3, 7.6)]
    k = 5 if g.lo else 9; P = [(1.9 * math.sin(t), 8.7 + .75 * math.cos(t) - .15) for t in [(-1 + 2 * i / (k - 1)) * 1.45 for i in range(k)]]; g.add([(x, y, z) for x in (-L, .5) for y, z in P], [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)], 'steel'); g.add([(x, y, z - .04) for x in (-L, .5) for y, z in P], [(k + i, k + i + 1, i + 1, i) for i in range(k - 1)], 'steel'); [g.box(-L + 1.2 + i * 2.6, -L + 1.35 + i * 2.6, -.08, .08, 8.95, 9.05, 'glow') for i in range(5)]
    g.box(-L + .2, -L + 9.4, -1.82, -1.74, 6.35, 8.5, 'iron', .02); g.quad((-L + .3, -1.825, 6.45), (-L + 9.3, -1.825, 6.45), (-L + 9.3, -1.825, 8.4), (-L + .3, -1.825, 8.4), 'sign', True)
@prop('skyp', 1.6)
def skyp(g):   # pier and stairs, stands on the pavement at the hinge
    g.box(-.2, .5, -.55, .55, 0, 5.8, 'concrete', .06); g.box(-.5, .8, -1.7, 1.7, 5.45, 5.98, 'concrete', .05); n = 7 if g.lo else 20
    for i in range(n): y = 1.6 + i * (6.6 / n); z = 6.1 - (i + 1) * (6.1 / n); g.box(-.45, .75, y, y + 6.6 / n + .03, z, z + .16, 'concrete')
    for x in (-.48, .78): g.tube([(x, 1.6, 6.1), (x, 8.2, .1)], .09, 5, 'wall'); g.tube([(x, 1.6, 7.1), (x, 8.2, 1.1)], .03, 5, 'steel'); [g.tube([(x, 1.6 + i * 1.1, 6.1 - i), (x, 1.6 + i * 1.1, 7.1 - i)], .022, 4, 'steel', False) for i in range(7)]
    g.box(-.45, .75, -1.75, 1.6, 5.98, 6.14, 'concrete')
@prop('post')
def post(g): g.lathe([(.26, 0), (.26, .12), (.22, .16), (.22, 1.15), (.27, 1.2), (.27, 1.26), (.18, 1.36), (.05, 1.42), (0, 1.43)], 0, 0, 16, 'cloth'); g.box(-.11, .11, -.24, -.20, 1.0, 1.04, 'dark'); g.box(-.10, .10, -.236, -.20, .62, .86, 'trim', .01)
@prop('cart', 1.0)
def cart(g):
    g.box(-.62, .62, -.95, .95, .72, .78, 'shutter', .01); [g.box(x - .025, x + .025, -.95, .95, .78, .92, 'frame', .01) for x in (-.62, .62)]; [g.box(-.62, .62, y - .025, y + .025, .78, .92, 'frame', .01) for y in (-.95, .95)]; [g.box(x - .03, x + .03, y - .03, y + .03, .34, .74, 'iron') for x in (-.5, .5) for y in (-.68, .68)]
    for s in (-1, 1):
        for y in (-.68, .68):
            q = G(g.lo); n = 10 if g.lo else 20; [q.add([(math.cos(a) * r, math.sin(a) * r, h) for r in (.34, .31) for h in (-.02, .02) for a in (i / n * TAU, (i + 1) / n * TAU)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)], 'rubber') for i in range(n)]
            if not g.lo: [q.tube([(0, 0, 0), (math.cos(i / 8 * TAU) * .32, math.sin(i / 8 * TAU) * .32, 0)], .008, 3, 'steel', False) for i in range(8)]
            b = len(g.v); g.v += [(s * .58 + h, y + a, .34 + c) for a, c, h in q.v]; g.f += [tuple(b + i for i in f) for f in q.f]; g.m += q.m; g.uv += q.uv
    rr = random.Random(4); cols = [('cloth', -.6), ('glow', -.2) if False else ('tile', -.2), ('plant', .2) if False else ('frame', .2), ('cloth', .6)]
    for m, y in cols: [g.sphere(rr.uniform(-.48, .48), y + rr.uniform(-.17, .17), .84 + .10 * k, .062, m, 6 if g.lo else 7) for k in range(3) for i in range(5 if g.lo else 11 - 3 * k)]
    g.tube([(0, .6, .78), (0, .6, 2.15)], .02, 5, 'steel'); n = 8; V = [(0, .6, 2.35)] + [(1.05 * math.cos(i / n * TAU), .6 + 1.05 * math.sin(i / n * TAU), 1.98) for i in range(n)]; [g.add([V[0], V[1 + i], V[1 + (i + 1) % n]], [(0, 1, 2)], 'cloth' if i % 2 else 'trim') for i in range(n)]; [g.add([(v[0], v[1], v[2] - .01) for v in (V[0], V[1 + i], V[1 + (i + 1) % n])], [(2, 1, 0)], 'cloth' if i % 2 else 'trim') for i in range(n)]
@prop('scoot')
def scoot(g): traffic.scoot(g)
@prop('rock', 1.0, False)
def rock(g):
    rr = random.Random(21); g.sphere(0, 0, 0, 1, 'concrete', 6 if g.lo else 9); g.v = [tuple(c * (1 + .22 * math.sin(x * 5.1 + y * 3.3) + .18 * math.sin(z * 6.7 + x * 2.9) + rr.uniform(-.06, .06)) for c in (x, y * .82, z * .7)) for x, y, z in g.v]

# ---- traffic. front is -y
def loft(g, ST, mats, close=True):
    """ST: (y, half profile bottom centre -> top centre). mats(i, j) names the material of strip j between stations i and i+1"""
    k = len(ST[0][1]); V = []
    for y, H in ST: V += [(x, y, z) for x, z in H] + [(-x, y, z) for x, z in H]
    for i in range(len(ST) - 1):
        for j in range(k - 1):
            m = mats(i, j); a, b = i * 2 * k, (i + 1) * 2 * k; g.add([V[a + j], V[b + j], V[b + j + 1], V[a + j + 1]], [(0, 1, 2, 3)], m); g.add([V[a + k + j], V[b + k + j], V[b + k + j + 1], V[a + k + j + 1]], [(3, 2, 1, 0)], m)
    if close:
        for i, r in ((0, False), (len(ST) - 1, True)): a = i * 2 * k; L = [V[a + j] for j in range(k)] + [V[a + k + j] for j in range(k - 1, -1, -1)]; g.add(L, [tuple(reversed(range(2 * k))) if r else tuple(range(2 * k))], mats(-1 if not r else -2, 0))
@prop('hatch', .7)
def hatch(g): traffic.car(g, traffic.HATCH)
@prop('sedan', .7)
def sedan(g): traffic.car(g, traffic.SEDAN)
@prop('van', .7)
def van(g): traffic.car(g, traffic.VAN)
@prop('auto', .8)
def auto(g): traffic.auto(g)
@prop('bus', 1.0)
def bus(g): traffic.bus(g)
@prop('truck', 1.0)
def truck(g): traffic.truck(g)

# ---- harbour
def corrugated(g, x0, x1, y0, y1, z0, z1, L, m='wall'):
    """container box, L long in y"""
    n = 5 if g.lo else int(L / .30); 
    for s, x in ((-1, x0), (1, x1)):
        V, F = [], []; k = 0
        if g.lo: g.add([(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], m); continue
        for i in range(n):
            a = y0 + (y1 - y0) * i / n; p = (y1 - y0) / n; ys = [a, a + p * .32, a + p * .5, a + p * .82]; ds = [0, 0, -.036, -.036]
            for y, d in zip(ys, ds): V += [(x + s * d, y, z0), (x + s * d, y, z1)]
        V += [(x, y1, z0), (x, y1, z1)]; q = len(V) // 2; F = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) if s > 0 else (2 * i + 1, 2 * i + 3, 2 * i + 2, 2 * i) for i in range(q - 1)]; g.add(V, F, m)
def container(g, L):
    w, h = 1.22, 2.59; e = .06; corrugated(g, -w + .03, w - .03, -L / 2 + e, L / 2 - e, .14, h - .08, L); g.box(-w + .02, w - .02, -L / 2 + e, L / 2 - e, h - .09, h - .05, 'wall'); g.box(-w + .02, w - .02, -L / 2 + e, L / 2 - e, .08, .14, 'iron')
    for x in (-w, w - .12):
        for y in (-L / 2, L / 2 - .12): g.box(x, x + .12, y, y + .12, 0, h, 'wall')
        g.box(x, x + .12, -L / 2, L / 2, h - .12, h, 'wall'); g.box(x, x + .12, -L / 2, L / 2, 0, .16, 'wall')
    for y in (-L / 2, L / 2 - .1): g.box(-w, w, y, y + .1, h - .14, h, 'wall'); g.box(-w, w, y, y + .1, 0, .16, 'wall')
    g.box(-w + .1, w - .1, L / 2 - .1, L / 2 - .05, .14, h - .12, 'wall'); y = -L / 2 + .04
    for s in (-1, 1):
        g.box(min(s * .02, s * (w - .12)), max(s * .02, s * (w - .12)), y, y + .05, .18, h - .16, 'wall')
        if not g.lo: [g.tube([(s * a, y - .03, .1), (s * a, y - .03, h - .06)], .018, 5, 'steel') for a in (.28, .82)]; [g.box(s * a - .10, s * a + .10, y - .05, y - .03, 1.0, 1.05, 'steel') for a in (.28, .82)]
@prop('box40')
def box40(g): container(g, 12.19)
@prop('box20')
def box20(g): container(g, 6.06)
def lattice(g, a, b, w, n, m='wall', r=.07, legs=.13):
    a, b = Vector(a), Vector(b); d = (b - a); t = d.normalized(); u = t.cross(Vector((0, 0, 1))) if abs(t.z) < .9 else t.cross(Vector((0, 1, 0))); u.normalize(); v = t.cross(u); C = [(u * i + v * j) * w / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for c in C: g.tube([tuple(a + c), tuple(b + c)], legs, 4 if g.lo else 6, m)
    n = max(2, n // 3) if g.lo else n
    for i in range(n):
        p, q = a + d * i / n, a + d * (i + 1) / n
        for k in range(4): c, e = C[k], C[(k + 1) % 4]; g.tube([tuple(p + (c if i % 2 else e)), tuple(q + (e if i % 2 else c))], r, 4, m, False); g.tube([tuple(q + c), tuple(q + e)], r * .8, 4, m, False) if not g.lo else None
@prop('crane', 4.0)
def crane(g):   # ship-to-shore crane, boom over -x
    for x in (-8, 8):
        for y in (-9, 9): g.box(x - .8, x + .8, y - .8, y + .8, 1.6, 34, 'wall', .1); g.box(x - 1.1, x + 1.1, y - 3, y + 3, .7, 1.7, 'wall', .1); [g.lathe([(.4, 0), (.4, .3)], 0, 0, 10, 'iron') if False else g.box(x - .25, x + .25, y + k - .4, y + k + .4, 0, .8, 'iron', .1) for k in (-2.2, -.8, .8, 2.2)]
        g.box(x - .7, x + .7, -9, 9, 12, 13.6, 'wall', .1); g.box(x - .7, x + .7, -9, 9, 32.6, 34.4, 'wall', .1)
    for y in (-9, 9): g.box(-8, 8, y - .55, y + .55, 32.8, 34.2, 'wall', .1); g.box(-8, 8, y - .5, y + .5, 12.2, 13.4, 'wall', .1); g.tube([(-8, y, 13.4), (8, y, 32.8)], .35, 8, 'wall')
    for y in (-2.6, 2.6): g.box(-58, 26, y - .45, y + .45, 34.4, 36.6, 'wall', .08); 
    for i in range(6 if g.lo else 22): x = -57 + i * (82 / (6 if g.lo else 22)); g.box(x - .15, x + .15, -2.6, 2.6, 34.6, 35.0, 'wall')
    for y in (-3, 3): g.tube([(-8, y, 34.4), (-3, y * .4, 56)], .5, 8, 'wall'); g.tube([(8, y, 34.4), (-3, y * .4, 56)], .4, 8, 'wall')
    g.box(-4, -2, -1.8, 1.8, 55.4, 56.4, 'wall', .1); [g.tube([(-3, y * .4, 56), (x, y, 36.6)], .14, 5, 'steel') for y in (-2.6, 2.6) for x in (-54, -32, 24)]; g.box(9, 21, -4, 4, 36.6, 41.5, 'trim', .15); g.box(-22, -18, -2.2, 2.2, 32.4, 34.2, 'frame', .1); g.box(-21.2, -18.8, 2.2, 4.6, 30.4, 33.2, 'glass', .1); [g.tube([(x, y, 32.4), (x, y, 20)], .05, 4, 'iron') for x in (-21, -19) for y in (-1.8, 1.8)]; g.box(-21.6, -18.4, -6.2, 6.2, 19.2, 19.9, 'cloth', .05)
    if not g.lo: [g.tube([(-8.9, -9 + 18 * (i % 2), 2 + i * 3.3), (-8.9, 9 - 18 * (i % 2), 5.3 + i * 3.3)], .05, 4, 'steel') for i in range(9)] if False else None; [g.box(-58, 26, y, y + .05, 37.4 + k * .4, 37.45 + k * .4, 'steel') for y in (-3.2, 3.2) for k in (0, 1)]; [g.box(-57.5 + i * 3.4, -57.45 + i * 3.4, y, y + .05, 36.6, 37.9, 'steel') for i in range(25) for y in (-3.2, 3.2)]
    [g.sphere(x, 0, z, .35, 'lamp', 6) for x, z in ((-58, 37), (-3, 57), (26, 37))]
@prop('rtg', 3.0)
def rtg(g):
    for x in (-11.5, 11.5): g.box(x - .6, x + .6, -5.4, 5.4, 1.4, 2.6, 'wall', .08); [g.box(x - .5, x + .5, y - .5, y + .5, 2.6, 18, 'wall', .06) for y in (-4.2, 4.2)]; g.box(x - .5, x + .5, -4.2, 4.2, 17, 18.2, 'wall', .08); [traffic.wheel(g, x + s * .02, y, .8, .6, 'truck', 'trim') for s in (1,) for y in (-4.4, 4.4)]
    for y in (-3.4, 3.4): g.box(-12.2, 12.2, y - .5, y + .5, 18.2, 19.8, 'wall', .08)
    g.box(-3.6, 1.6, -3.2, 3.2, 19.8, 21.4, 'trim', .1); g.box(-4.8, -2.6, 1.6, 3.4, 15.8, 18, 'glass', .06); [g.tube([(x, y, 19.8), (x, y, 11)], .035, 4, 'iron') for x in (-2, 1) for y in (-2, 2)]; g.box(-2.2, 1.2, -6, 6, 10.4, 10.9, 'cloth', .04)
@prop('ware', 3.0)
def ware(g):
    w, d, h = 15, 22, 8; n = 6 if g.lo else 46
    for s in (-1, 1):
        for i in range(n): a, b = -d / 2 + d * i / n, -d / 2 + d * (i + 1) / n; m = (a + b) / 2; g.add([(s * w / 2, a, 0), (s * w / 2 + s * .06, m, 0), (s * w / 2, b, 0), (s * w / 2, b, h), (s * w / 2 + s * .06, m, h), (s * w / 2, a, h)], [(0, 1, 4, 5), (1, 2, 3, 4)] if s > 0 else [(5, 4, 1, 0), (4, 3, 2, 1)], 'wall')
    for y in (-d / 2, d / 2): L = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (0, h + 2.6), (-w / 2, h)]; g.add([(x, y, z) for x, z in L], [(0, 1, 2, 3, 4) if y < 0 else (4, 3, 2, 1, 0)], 'wall')
    for s in (-1, 1): g.add([(0, -d / 2 - .4, h + 2.65), (0, d / 2 + .4, h + 2.65), (s * (w / 2 + .5), d / 2 + .4, h - .12), (s * (w / 2 + .5), -d / 2 - .4, h - .12)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], 'steel')
    for x in (-3.8, 3.8):
        g.box(x - 2.2, x + 2.2, -d / 2 - .12, -d / 2, .1, 5.2, 'steel', .03); [g.box(x - 2.15, x + 2.15, -d / 2 - .16, -d / 2 - .12, .3 + i * .42, .34 + i * .42, 'iron') for i in range(12)] if not g.lo else None
    g.box(-w / 2, w / 2, -d / 2 - 2.2, -d / 2, 5.6, 5.75, 'steel', .02); [g.box(x - .12, x + .12, -d / 2 - 2.1, -d / 2 - 1.9, 0, 5.6, 'steel') for x in (-7, 0, 7)]; g.quad((-3.6, -d / 2 - .03, 6.3), (3.6, -d / 2 - .03, 6.3), (3.6, -d / 2 - .03, 8.1), (-3.6, -d / 2 - .03, 8.1), 'sign', True); [g.lathe([(.5, 0), (.5, .5), (.75, .7), (.75, .8), (0, 1.1)], x, y, 10, 'steel', z=h + 2.3) for x, y in ((0, -6), (0, 0), (0, 6))]
@prop('silo', 3.0)
def silo(g):
    R, h = 6.5, 13; g.lathe([(R, 0), (R, h), (R * .96, h + .25), (R * .5, h + 1.4), (0, h + 1.8)], 0, 0, 36, 'trim'); [g.lathe([(R, 0), (R + .06, .05), (R + .06, .15), (R, .2)], 0, 0, 36, 'steel', z=z) for z in (3.2, 6.4, 9.6, 12.7)]
    n = 6 if g.lo else 30
    if not g.lo:
        for i in range(n): a = i / n * 3.6; b = (i + 1) / n * 3.6; z, y = h * i / n, h * (i + 1) / n; g.add([(math.cos(q) * r, math.sin(q) * r, zz) for q, zz in ((a, z), (b, y)) for r in (R + .02, R + .9)], [(0, 1, 3, 2)], 'steel'); g.tube([(math.cos(a) * (R + .9), math.sin(a) * (R + .9), z + 1.0), (math.cos(b) * (R + .9), math.sin(b) * (R + .9), y + 1.0)], .03, 4, 'steel', False); g.tube([(math.cos(a) * (R + .9), math.sin(a) * (R + .9), z), (math.cos(a) * (R + .9), math.sin(a) * (R + .9), z + 1.0)], .02, 3, 'steel', False)
        for i in range(28): a, b = i / 28 * TAU, (i + 1) / 28 * TAU; g.tube([(math.cos(a) * R * .97, math.sin(a) * R * .97, h + 1.1), (math.cos(b) * R * .97, math.sin(b) * R * .97, h + 1.1)], .03, 4, 'steel', False); g.tube([(math.cos(a) * R * .97, math.sin(a) * R * .97, h + .1), (math.cos(a) * R * .97, math.sin(a) * R * .97, h + 1.1)], .02, 3, 'steel', False)
    g.box(-2.2, 2.2, -R - .3, -R + .8, 0, .01, 'steel') if False else None
@prop('ship', 5.0)
def ship(g):   # lies along y, bow at -y
    L, B, D = 150, 12, 13; n = 8 if g.lo else 26; ST = []
    for i in range(n + 1): t = i / n; y = -L / 2 + L * t; k = min(1, (t / .20)) ** .55 * (1 if t < .93 else 1 - (t - .93) * 2.2); fl = max(0, 1 - t / .16); w = max(.12, B * k); ST.append((y - fl * 3.5 * 0, [(0, -4), (w * (.55 - .45 * fl), -4), (w * (.92 - .5 * fl), -1.5), (w * (1 - .22 * fl), 3), (w, D * .8 + fl * 2.4), (w * 1.0, D + fl * 3.2), (w * .97, D + fl * 3.2), (0, D - .9 + fl * 3.0)]))
    loft(g, ST, lambda i, j: 'frame' if j < 2 else 'iron' if j == 6 else 'wall'); g.box(-B * .9, B * .9, L / 2 - 26, L / 2 - 13, D - 1, D + 21, 'trim', .3); [g.box(-B * .905, B * .905, L / 2 - 26.05, L / 2 - 12.95, D + 2 + i * 3, D + 3.2 + i * 3, 'glass') for i in range(6)]; g.box(-B * 1.25, B * 1.25, L / 2 - 25, L / 2 - 19, D + 21, D + 24, 'trim', .3); g.box(-B * 1.26, B * 1.26, L / 2 - 25.05, L / 2 - 18.95, D + 22, D + 23.3, 'glass'); g.box(-2.6, 2.6, L / 2 - 12, L / 2 - 6, D, D + 17, 'cloth', .4); g.tube([(0, L / 2 - 22, D + 24), (0, L / 2 - 22, D + 33)], .3, 6, 'steel')
    rr = random.Random(6); mm = ['cloth', 'frame', 'tile', 'steel', 'shutter', 'trim']
    for i in range(8):
        y = -L / 2 + 22 + i * 12.8
        for x in range(-4, 5):
            t = 2 + int(rr.random() * 4) - (1 if i == 0 else 0)
            if g.lo: g.box(x * 2.5 - 1.2, x * 2.5 + 1.2, y, y + 12.2, D, D + t * 2.6, rr.choice(mm)); continue
            for z in range(t): g.box(x * 2.5 - 1.2, x * 2.5 + 1.2, y, y + 12.2, D + z * 2.6, D + z * 2.6 + 2.55, rr.choice(mm))
@prop('tug', 2.0)
def tug(g):
    n = 6 if g.lo else 12; ST = []
    for i in range(n + 1): t = i / n; k = math.sin(min(1, t * 2.2) * math.pi / 2) ** .7 * (1 if t < .85 else 1 - (t - .85) * 1.6); w = max(.05, 1.9 * k); fl = max(0, 1 - t * 2.6); ST.append((-5.5 + 11 * t, [(0, -.6), (w * .5, -.6), (w * .85, .1), (w, 1.0 + fl * .9), (w * .96, 1.08 + fl * .95), (0, .8 + fl * .8)]))
    loft(g, ST, lambda i, j: 'frame' if j < 2 else 'wall' if j < 3 else 'shutter'); g.box(-1.1, 1.1, .4, 3.2, .8, 2.9, 'trim', .06); g.box(-1.12, 1.12, .38, 3.22, 1.9, 2.5, 'glass'); g.box(-1.3, 1.3, .1, 3.5, 2.9, 3.05, 'cloth', .04); g.tube([(0, .2, .9), (0, .2, 6.6)], .07, 6, 'shutter'); g.tube([(0, .2, 6.4), (0, -5.2, 2.2)], .015, 3, 'iron'); g.tube([(0, .2, 6.4), (0, 5.2, 1.6)], .015, 3, 'iron'); g.tube([(0, .4, 2.2), (0, 4.8, 4.6)], .05, 5, 'shutter')
    if not g.lo: [card(g, (0, -5 + i * .85, 2.5 + i * .72), (0, .22, 0), (0, 0, .16), m=['cloth', 'frame', 'trim'][i % 3]) for i in range(6)]; [g.lathe([(.22, -.08), (.34, 0), (.22, .08)], 0, 0, 10, 'rubber') if False else g.sphere(s * 1.95, -1 + i * 1.6, .75, .24, 'rubber', 8, (.5, 1, 1)) for s in (-1, 1) for i in range(4)]
@prop('vallam', 1.0)
def vallam(g): traffic.vallam(g)
@prop('mound', 2.5)
def mound(g):
    rr = random.Random(12); n, k = (10, 4) if g.lo else (30, 9); V = []; F = []
    for i in range(k + 1):
        t = i / k
        for j in range(n): a = j / n * TAU; r = 5.2 * (1 - t) ** .92 * (1 + .07 * math.sin(a * 3 + 1) + .035 * math.sin(a * 11 + t * 7)); V.append((r * math.cos(a) * 1.35, r * math.sin(a), 3.6 * t ** 1.06 - (.25 if i == 0 else 0)))
    g.add(V, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k) for j in range(n)], 'trim')
@prop('turb', 4.0)
def turb(g): g.lathe([(3.2, -1), (3.2, .4), (2.1, .5), (1.75, 30), (1.25, 78)], 0, 0, 20, 'trim'); g.box(-1.9, 1.9, -3.4, 6.4, 77.4, 81.2, 'trim', .5); g.sphere(0, 1.5, 81.6, .3, 'lamp', 6)
@prop('rotor', 3.0, False)
def rotor(g):   # hub at the origin, turning in the xz plane
    g.sphere(0, -.4, 0, 1.7, 'trim', 12, (1, 1.2, 1)); n = 5 if g.lo else 14
    for b in range(3):
        a = b / 3 * TAU; d = Vector((math.sin(a), 0, math.cos(a))); s = Vector((math.cos(a), 0, -math.sin(a))); V = []
        for i in range(n + 1): t = i / n; r = 1 + 41 * t; c = (1.1 + 1.6 * math.sin(min(1, t * 5) * math.pi / 2)) * (1 - .78 * t) + .2; tw = .6 * (1 - t) ** 2; o = Vector((0, 1, 0)); p = d * r; u = s * math.cos(tw) + o * math.sin(tw); w = o * math.cos(tw) - s * math.sin(tw); V += [tuple(p - u * c * .3 + w * 0), tuple(p + u * c * .1 - w * c * .13), tuple(p + u * c * .7), tuple(p + u * c * .1 + w * c * .13)]
        g.add(V, [(i * 4 + j, i * 4 + (j + 1) % 4, (i + 1) * 4 + (j + 1) % 4, (i + 1) * 4 + j) for i in range(n) for j in range(4)] + [tuple(n * 4 + j for j in range(4))], 'trim')
@prop('light', 4.0)
def light(g):
    g.lathe([(9.5, -2), (9.5, .9), (9.2, 1.1), (8.6, 1.1), (8.6, .9), (0, .9)], 0, 0, 40, 'concrete'); g.lathe([(4.6, .9), (4.5, 2.2), (4.2, 2.5), (3.9, 2.6), (3.35, 14), (2.95, 26), (2.75, 34.4), (2.95, 35.2), (3.7, 35.8), (3.7, 36.1), (2.2, 36.1)], 0, 0, 36, 'wall'); g.lathe([(2.0, 36.1), (2.0, 37.0)], 0, 0, 20, 'wall'); g.lathe([(1.85, 37.0), (1.85, 40.0)], 0, 0, 16, 'glass'); g.lathe([(2.25, 39.9), (2.3, 40.15), (1.7, 41.0), (.7, 41.8), (.3, 42.0), (.32, 42.5), (0, 42.9)], 0, 0, 20, 'cloth'); g.tube([(0, 0, 42.8), (0, 0, 44.6)], .06, 5, 'iron'); g.lathe([(.5, 37.3), (.75, 37.8), (.75, 39.2), (.5, 39.7)], 0, 0, 10, 'glow')
    if not g.lo:
        for i in range(16): a = i / 16 * TAU; g.tube([(3.55 * math.cos(a), 3.55 * math.sin(a), 36.1), (3.55 * math.cos(a), 3.55 * math.sin(a), 37.2)], .035, 4, 'iron', False); g.tube([(1.88 * math.cos(a), 1.88 * math.sin(a), 37.0), (1.88 * math.cos(a), 1.88 * math.sin(a), 40.0)], .045, 4, 'iron', False)
        for z in (36.65, 37.2): [g.tube([(3.55 * math.cos(i / 24 * TAU), 3.55 * math.sin(i / 24 * TAU), z), (3.55 * math.cos((i + 1) / 24 * TAU), 3.55 * math.sin((i + 1) / 24 * TAU), z)], .035, 4, 'iron', False) for i in range(24)]
        for i, z in enumerate((8, 15, 22, 29)): a = -math.pi / 2 + i * .9; r = 4.0 - z * .037; x, y = r * math.cos(a), r * math.sin(a); g.box(x - .35, x + .35, y - .35, y + .35, z, z + 1.3, 'dark', .04); g.box(x - .5, x + .5, y - .45, y + .45, z + 1.3, z + 1.5, 'trim', .03)
        for i in range(14): a = i / 14 * TAU; g.box(math.cos(a) * 3.2 - .15, math.cos(a) * 3.2 + .15, math.sin(a) * 3.2 - .15, math.sin(a) * 3.2 + .15, 34.6, 35.7, 'trim', .03)
    g.box(-.7, .7, -4.75, -4.0, .9, 3.3, 'shutter', .04); g.box(-.95, .95, -4.95, -4.1, 3.3, 3.6, 'trim', .04)
@prop('mastt', 3.0)
def mastt(g):   # tall radio mast, red and white
    H, n = 58, 12
    for i in range(n): z0, z1 = H * i / n, H * (i + 1) / n; w = 5.2 * (1 - i / n) ** 1.15 + 1.0; w2 = 5.2 * (1 - (i + 1) / n) ** 1.15 + 1.0; m = 'cloth' if i % 2 == 0 else 'trim'; c0 = [(x * w / 2, y * w / 2, z0) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; c1 = [(x * w2 / 2, y * w2 / 2, z1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; [(g.tube([c0[k], c1[k]], .13 - .06 * i / n, 5, m, False), g.tube([c0[k], c1[(k + 1) % 4]], .055, 4, m, False), g.tube([c0[(k + 1) % 4], c1[k]], .055, 4, m, False), g.tube([c1[k], c1[(k + 1) % 4]], .055, 4, m, False)) for k in range(4)]
    g.tube([(0, 0, H), (0, 0, H + 7)], .10, 5, 'steel'); [g.sphere(0, 0, z, .35, 'lamp', 6) for z in (H, H + 7)]
    for z, a in ((38, 0), (41, 2), (44, 4), (47, 1), (36, 3)): q = G(g.lo); q.lathe([(0, 0), (.6, .1), (1.1, .4), (1.25, .7), (1.22, .72), (0, .08)], 0, 0, 14, 'trim'); b = len(g.v); g.v += [(math.cos(a) * (1.3 + h) - math.sin(a) * x, math.sin(a) * (1.3 + h) + math.cos(a) * x, z + y) for x, y, h in q.v]; g.f += [tuple(b + i for i in f) for f in q.f]; g.m += q.m; g.uv += q.uv
# ---- the bridge: one 12 m deck bay and one pylon
@prop('deck', 2.0, False)
def deck(g):
    for x in (-5.2, 5.2): g.box(x - .3, x + .3, -6, 6, -2.6, -.7, 'wall', .04, 'fb'); g.box(x - .75, x + .75, -6, 6, -.8, -.62, 'wall', .02, 'fb'); g.box(x - .75, x + .75, -6, 6, -2.7, -2.5, 'wall', .02, 'fb')
    [g.box(-5.2, 5.2, y - .14, y + .14, -2.2, -.7, 'wall', .02) for y in (-6 + .14, -2, 2)]; [g.tube([(-5, y, -2.3), (5, y + 4, -2.3)], .07, 5, 'wall') for y in (-6, -2, 2)] if not g.lo else None
    for s in (-1, 1):
        x = s * 8.0; g.box(x - .18, x + .18, -6, 6, -.55, .32, 'concrete', .04, 'fb'); [g.box(x - .06, x + .06, y - .06, y + .06, .3, 1.25, 'wall', .015) for y in (-6, -4, -2, 0, 2, 4)]; [g.tube([(x, -6, z), (x, 6, z)], .045, 6, 'wall', False) for z in (.62, .92, 1.25)]
        if not g.lo: [g.box(x - s * .3 - .08, x - s * .3 + .08, y - .03, y + .03, .33, .42, 'glow') for y in (-4, 0, 4)]
@prop('pylon', 4.0, False)
def pylon(g):
    for s in (-1, 1): g.hull([(s * (9.2 + a), y, z) for z, q, o in ((-14, 1.6, 1.4), (0, 1.35, .9)) for a in (-q * .5 + o * 0, q * .5) for y in (-q * .8, q * .8)], [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)], 'wall'); V = [(s * (x + a), y, z) for z, x, q in ((0, 9.2, 1.35), (30, 3.0, 1.1)) for a in (-q * .5, q * .5) for y in (-q * .8, q * .8)]; g.hull(V, [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)], 'wall')
    g.box(-3.4, 3.4, -1.0, 1.0, 29, 40, 'wall', .15); g.box(-9.4, 9.4, -.8, .8, -3.4, -1.6, 'wall', .1); g.box(-6.6, 6.6, -.7, .7, 14.5, 16.0, 'wall', .1); g.box(-13, 13, -3.4, 3.4, -16.5, -13.5, 'concrete', .2); g.sphere(0, 0, 40.6, .4, 'lamp', 8)
    if not g.lo: [g.box(-3.5, 3.5, -1.1, 1.1, 30 + i * 1.3, 30.25 + i * 1.3, 'steel', .02) for i in range(8)]

def build(names=None):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    out, ctx, dist = {}, {}, {}
    for i, (n, (f, ao, gr)) in enumerate(P.items()):
        if names and n not in names: continue
        for L in (False, True):
            g = G(L); f(g); k = n + ('_l' if L else ''); out[k] = [g.obj(n, smooth=42)]; dist[k] = ao
            if gr: q = G(True); r = 90 if n in ('ship', 'crane') else 25; q.quad((-r, -r, -.02), (r, -r, -.02), (r, r, -.02), (-r, r, -.02), 'dark'); ctx[k] = [q.obj('ground')]
    return out, ctx, dist
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; out, ctx, dist = build(set(a[2:]) or None); print({k: sum(len(p.vertices) - 2 for p in v[0].data.polygons) for k, v in out.items()}, flush=True)
    if a[0] == 'export': pack.write(os.path.join(a[1], 'props.bin'), pack.bake(out, dist, 32, ctx=ctx))
    else: import preview; preview.props({k: v for k, v in out.items() if not k.endswith('_l')}, a[1])
