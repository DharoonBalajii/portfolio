# Ordinary traffic, light enough to line a street with. A body is a band wrapped from the middle of the nose round the side to the middle
# of the tail, a cabin band on top, and caps for hood, deck and roof. Each band is triangulated exactly along its windows, doors and lamps
# and carries the true surface normal, so reflections stay clean however few triangles there are.
# x right, y back (the front is -y), z up. Only the right half is described, the left is its mirror.
import numpy as np, math
from mathutils.geometry import delaunay_2d_cdt
from surf import sd_poly, curve, smooth
from kitlib import G

def lay(g, P, t, m, mirror=True, N=None, uv=None):
    """triangles (or quads) plus their mirror image; N = true normals, kept for the exporter"""
    P = np.asarray(P, float); t = np.asarray(t)
    if not len(t): return
    for k in ((1, -1) if mirror else (1,)):
        f = t if k > 0 else t[:, ::-1]; g.add((P * [k, 1, 1]).tolist(), f.tolist(), m, None if uv is None else [[tuple(uv[i]) for i in q] for q in f])
        if N is not None: g.nrm = getattr(g, 'nrm', []) + [(P * [k, 1, 1], N * [k, 1, 1])]
def face_out(P, t, c):
    a = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]); return t if np.sum(a * (P[t].mean(1) - c)) > 0 else t[:, ::-1]
def quads(n, m): i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)).ravel(); return np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
def rounded(poly, r, k=4):
    P = np.asarray(poly, float); n = len(P); o = []
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]; u, v = a - b, c - b; lu, lv = np.hypot(*u), np.hypot(*v); u, v = u / lu, v / lv; h = math.acos(max(-1, min(1, float(u @ v)))) / 2; d = min(r / math.tan(h), .46 * lu, .46 * lv) if r > 0 and h < 1.54 else 0
        if d <= 0: o.append(b); continue
        p, q = b + u * d, b + v * d; o += [(1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q for t in np.linspace(0, 1, k + 1)]
    return np.array(o)
def grow(poly, d):
    """push every edge of a polygon outwards by d"""
    P = np.asarray(poly, float); e = np.roll(P, -1, 0) - P; n = np.stack([e[:, 1], -e[:, 0]], 1); n /= np.linalg.norm(n, axis=1, keepdims=True); A = np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]); n *= 1 if A > 0 else -1; o = []
    for i in range(len(P)): a, b = n[i - 1], n[i]; m = np.array([a, b]); o.append(np.linalg.solve(m, [a @ P[i] + d, b @ P[i] + d]) if abs(np.linalg.det(m)) > 1e-3 else P[i] + a * d)
    return np.array(o)
def clip(poly, axis, lim, keep):
    """the part of a polygon on one side of a straight line; keep = -1 below, 1 above"""
    P = list(map(np.array, poly)); o = []; f = lambda p: keep * (p[axis] - lim)
    for i in range(len(P)):
        a, b = P[i - 1], P[i]; x, y = f(a), f(b)
        if (x > 0) != (y > 0): o.append(a + (b - a) * x / (x - y))
        if y > 0: o.append(b)
    return np.array(o)
def dense(P, step, closed=True):
    P = np.asarray(P, float); o = []; Q = np.roll(P, -1, 0) if closed else P[1:]
    for a, b in zip(P if closed else P[:-1], Q): n = max(1, int(math.ceil(np.hypot(*(b - a)) / step))); o += [a + (b - a) * i / n for i in range(n)]
    return np.array(o if closed else o + [P[-1]])

# what each region of a sheet is: how far it sits out or in, what lines the step down to it, whether anything is drawn there
KIND = dict(wall=(0, 'dark', 1), rubber=(.0015, 'rubber', 1), glass=(-.007, 'rubber', 1), iron=(.001, 'dark', 1), dark=(-.01, 'dark', 1), lens=(-.004, 'dark', 1), tail=(-.003, 'dark', 1), lamp=(-.003, 'dark', 1), amber=(-.003, 'dark', 1), trim=(0, 'dark', 1), cloth=(0, 'dark', 1), frame=(0, 'dark', 1), steel=(.002, 'steel', 1), gap=(-.016, 'dark', 0), hole=(-.05, 'dark', 0), arch=(-.045, 'wall', 0))
class Sheet:
    """a curved panel in (s, h) metres, painted region by region"""
    def __init__(s, at, centre, smax, hmax): s.at, s.c, s.S, s.H, s.fe = at, np.asarray(centre, float), smax, hmax, []
    def paint(s, label, loop): L = np.clip(np.asarray(loop, float), [-.2, -.2], [s.S + .2, s.H]); s.fe.append((label, L[np.hypot(*(L - np.roll(L, 1, 0)).T) > 1e-5])); return s
    def build(s, g, us, vs, m='wall', mirror=True, cut=False):
        E = []; V = []
        def loop(L, closed=True): b = len(V); V.extend(map(tuple, L)); n = len(L); E.extend((b + i, b + (i + 1) % n) for i in range(n if closed else n - 1))
        loop([(q, 0) for q in us] + [(s.S, h) for h in vs[1:-1]] + [(q, s.H) for q in us[::-1]] + [(0, h) for h in vs[1:-1][::-1]])
        for _, L in s.fe: loop(np.clip(L, [0, 0], [s.S, s.H]) if L.min() < 0 or L[:, 0].max() > s.S or L[:, 1].max() > s.H else L)
        if cut: [loop([(q, 0), (q, s.H)], False) for q in us[1:-1]]; [loop([(0, h), (s.S, h)], False) for h in vs[1:-1]]
        near = [np.asarray(L) for _, L in s.fe]; gx, gy = np.meshgrid(us[1:-1], vs[1:-1], indexing='ij'); K = np.stack([gx.ravel(), gy.ravel()], 1); ok = np.ones(len(K), bool)
        for L in near: ok &= np.abs(sd_poly(K[:, 0], K[:, 1], L)) > (.018 if not g.lo else .05)
        V.extend(map(tuple, K[ok] if not cut else [])); from mathutils import Vector; q, _, f, *_ = delaunay_2d_cdt([Vector(p) for p in V], E, [], 0, 1e-5); q = np.array([tuple(p) for p in q]); t = np.array([x for x in f if len(x) == 3]); a = q[t]; ar = np.abs((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])); t = t[ar > 1e-9]; mid = q[t].mean(1)
        lab = np.full(len(t), m, object)
        for n, L in s.fe: lab[sd_poly(mid[:, 0], mid[:, 1], L) < 0] = n
        P = s.at(q[:, 0], q[:, 1]); e = 1e-3; d = lambda dx, dy: s.at(np.clip(q[:, 0] + dx, 0, s.S), np.clip(q[:, 1] + dy, 0, s.H)); N = np.cross(d(e, 0) - d(-e, 0), d(0, e) - d(0, -e)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); N *= np.where(np.sum(N * (P - s.c), 1, keepdims=True) < 0, -1, 1); mid0 = np.abs(q[:, 0]) < 1e-6; N[mid0 | (np.abs(q[:, 0] - s.S) < 1e-6), 0] = 0; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); P[mid0 | (np.abs(q[:, 0] - s.S) < 1e-6), 0] = 0; t = face_out(P, t, s.c)
        for n in sorted(set(lab)):
            o, _, on = KIND[n]
            if not on: continue
            k = t[lab == n]; used, inv = np.unique(k, return_inverse=True); uv = None
            if n in ('lens', 'tail', 'lamp', 'amber'):
                uv = np.zeros((len(used), 2)); 
                for l, L in s.fe:
                    if l == n: lo, hi = L.min(0), L.max(0); w = (sd_poly(q[used][:, 0], q[used][:, 1], L) < 1e-4); uv[w] = ((q[used] - lo) / (hi - lo))[w]
            lay(g, P[used] + N[used] * o, inv.reshape(-1, 3), n, mirror, N[used], uv)
        ed = {}
        for i, f in enumerate(t):
            for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): ed.setdefault((min(a, b), max(a, b)), []).append((i, a, b))
        W = {}
        for L in ed.values():
            if len(L) != 2 or lab[L[0][0]] == lab[L[1][0]]: continue
            (i, a, b), (j, _, _) = L if KIND[lab[L[0][0]]][0] > KIND[lab[L[1][0]]][0] else L[::-1]; A, B = lab[i], lab[j]
            if not KIND[A][2] or KIND[A][0] == KIND[B][0] or (g.lo and B != 'arch'): continue
            W.setdefault((A, B), []).append((a, b))
        for (A, B), L in W.items():
            L = np.array(L); used, inv = np.unique(L, return_inverse=True); inv = inv.reshape(-1, 2); n = len(used); a, b = KIND[A][0], KIND[B][0]; p = P[used]; q0 = p + N[used] * a; q1 = p + (N[used] * b if B != 'arch' else np.array([b, 0, 0])); lay(g, np.concatenate([q0, q1]), np.stack([inv[:, 1], inv[:, 0], inv[:, 0] + n, inv[:, 1] + n], 1), KIND[B][1], mirror)

def plan(W, f, b, nf, nb, yc=None, k=.30, N=900):
    """rounded plan curve from the nose (0, f) round (W, yc) to the tail (0, b); u runs faster where it is straight"""
    yc = (f + b) / 2 if yc is None else yc; a = np.linspace(0, math.pi / 2, 4000); X = np.concatenate([W * np.sin(a) ** (2 / nf), W * np.cos(a[1:]) ** (2 / nb)]); Y = np.concatenate([yc - (yc - f) * np.cos(a) ** (2 / nf), yc + (b - yc) * np.sin(a[1:]) ** (2 / nb)])
    ds = np.hypot(np.diff(X), np.diff(Y)); L = np.concatenate([[0], np.cumsum(ds)]); q = np.linspace(0, L[-1], 6000); X, Y = np.interp(q, L, X), np.interp(q, L, Y); th = np.unwrap(np.arctan2(np.gradient(Y), np.gradient(X))); w = np.concatenate([[0], np.cumsum(np.abs(np.diff(q)) + k * np.abs(np.diff(th)))]); u = w / w[-1]
    U = np.linspace(0, 1, N); s = np.interp(U, u, q); x, y = np.interp(s, q, X), np.interp(s, q, Y); tx, ty = np.gradient(x, s), np.gradient(y, s); l = np.hypot(tx, ty); n = np.stack([ty / l, -tx / l]); n[:, 0] = (0, -1); n[:, -1] = (0, 1)
    return dict(u=U, x=x, y=y, s=s, nx=n[0], ny=n[1], len=q[-1], W=W, f=f, b=b)

class Band:
    """the body side: plan curve times a height profile of (v, inset, share of the height)"""
    def __init__(s, pl, prof, zs, z0, swell=None):
        s.pl, s.zs, s.z0, s.sw = pl, zs, z0, swell; p = np.array(prof, float); s.ins, s.k = curve(list(zip(p[:, 0], p[:, 1]))), curve(list(zip(p[:, 0], p[:, 2]))); s.vv = np.linspace(0, 1, 500); s.kv = s.k(s.vv); s.H = float(np.mean(zs(pl['y']) - z0(pl['y']))) * 1.08; s.c = np.array([0, (pl['f'] + pl['b']) / 2, float(zs(0) + z0(0)) / 2]); s.len = pl['len']
    def at(s, q, h):
        pl = s.pl; g = lambda k: np.interp(q, pl['s'], pl[k]); x, y, nx, ny = g('x'), g('y'), g('nx'), g('ny'); v = np.asarray(h) / s.H; i = s.ins(v); z = s.z0(y) + (s.zs(y) - s.z0(y)) * s.k(v)
        if s.sw: i = i - s.sw(y, z) * np.abs(nx)
        return np.stack([np.maximum(x - nx * i, 0), y - ny * i, z], -1)
    def sy(s, y): return np.interp(y, s.pl['y'], s.pl['s'])
    def h(s, z, q): y = np.interp(q, s.pl['s'], s.pl['y']); k = (z - s.z0(y)) / (s.zs(y) - s.z0(y)); return np.where(k < 0, k, np.interp(k, s.kv, s.vv)) * s.H
    def front(s, P): P = np.asarray(P, float); return np.stack([P[:, 0], s.h(P[:, 1], P[:, 0])], 1)                       # (s, z)
    def rear(s, P): P = np.asarray(P, float); q = s.len - P[:, 0]; return np.stack([q, s.h(P[:, 1], q)], 1)                # (metres from the middle of the tail, z)
    def side(s, P): P = np.asarray(P, float); q = s.sy(P[:, 0]); return np.stack([q, s.h(P[:, 1], q)], 1)                  # (y, z)
    def on(s, q, z, off=0):
        q = np.atleast_1d(np.asarray(q, float)); z = np.broadcast_to(np.asarray(z, float), q.shape); g = lambda k: np.interp(q, s.pl['s'], s.pl[k]); return s.at(q, np.maximum(s.h(z, q), 0)) + np.stack([g('nx'), g('ny'), 0 * q], -1) * off
    def rows(s, q0, q1, R, n):
        u = np.interp(np.linspace(np.interp(q0, s.pl['s'], s.pl['u']), np.interp(q1, s.pl['s'], s.pl['u']), n), s.pl['u'], s.pl['s']); y = np.interp(u, s.pl['s'], s.pl['y']); return np.concatenate([s.on(u, z(y) if callable(z) else z, o) for z, o in R]), len(u)
    def bar(s, g, q0, q1, R, m, n=14, mirror=True):
        """a raised bar that follows the body; R = rows of (height, distance out)"""
        S, n = s.rows(q0, q1, R, n); k = len(R); t = np.concatenate([quads(k, n)] + [np.array([[e, j * n + e, (j + 1) * n + e] for j in range(1, k - 1)]) for e in (0, n - 1)]); a = quads(k, n); f = face_out(S, a, s.c); ends = [face_out(S, np.array([[e, j * n + e, (j + 1) * n + e] for j in range(1, k - 1)]), S.reshape(k, n, 3)[:, n // 2].mean(0)) for e in (0, n - 1)] if k > 2 else []; lay(g, S, np.concatenate([f] + ends), m, mirror)
    def strip(s, g, q0, q1, z0, z1, off, m, n=14, back=0, r=.006): up = (lambda z, d: (lambda y: z(y) + d) if callable(z) else z + d); s.bar(g, q0, q1, [(z0, back), (up(z0, r), off), (up(z1, -r), off), (z1, back)] if not g.lo else [(z0, back), (z0, off), (z1, off), (z1, back)], m, n)
    def bumper(s, g, q0, q1, z0, z1, off, m, n=14): d = z1 - z0; s.bar(g, q0, q1, [(z0 + d * t, o) for t, o in ([(0, -.02), (.05, off * .6), (.22, off), (.62, off * .96), (.90, off * .72), (1, off * .30), (1.04, -.02)] if not g.lo else [(0, -.02), (.15, off), (.85, off), (1, -.02)])], m, n if not g.lo else 5)
    def bends(s, n, v):
        """columns that follow the corners, for a body with few triangles"""
        a = np.degrees(np.unwrap(np.arctan2(s.pl['ny'], s.pl['nx']))); a = np.maximum.accumulate(a) if a[-1] > a[0] else -np.minimum.accumulate(a); lo, hi = a[0], a[-1]; mid = (lo + hi) / 2; q = np.concatenate([np.linspace(lo + 5, mid - 4, n), np.linspace(mid + 4, hi - 5, n)]); return np.concatenate([[0], np.interp(q, a, s.pl['s']), [s.len]]), np.array(v) * s.H
    def grid(s, nu, nv): return np.interp(np.linspace(0, 1, nu), s.pl['u'], s.pl['s']), np.linspace(0, 1, nv) * s.H
def cap(g, edge, y0, y1, crown, nu, rows, c, m='wall', seam=None):
    """fills the space inside an edge curve: spine from y0 to y1 on the centre line, edge at r = 1"""
    zf = getattr(edge, 'z', None)
    def f(u, r):
        E = edge(u); s = y0 + (y1 - y0) * u; Y = s + (E[..., 1] - s) * r; return np.stack([E[..., 0] * r, Y, (zf(Y) + (E[..., 2] - zf(E[..., 1])) * r ** 3 if zf else E[..., 2]) + crown * np.maximum(1 - r * r, 0) ** 1.4], -1)
    U = np.linspace(0, 1, nu); bands = [rows] if seam is None else [[r for r in rows if r < seam] + [seam], [seam + .012, 1.0]]
    for R in bands:
        u, r = [a.ravel() for a in np.meshgrid(U, R, indexing='ij')]; P = f(u, r); e = 1e-3; d = lambda a, b: f(np.clip(u + a, 0, 1), np.clip(r + b, 0, 1)); N = np.cross(d(e, 0) - d(-e, 0), d(0, e) - d(0, -e)); bad = np.linalg.norm(N, axis=1) < 1e-12; N[bad] = (0, 0, 1); N /= np.linalg.norm(N, axis=1, keepdims=True); N *= np.where(N[:, 2:] < 0, -1, 1); N[P[:, 0] < 1e-6, 0] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); t = quads(nu, len(R)); a = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]); t = np.where((a[:, 2] < 0)[:, None], t[:, ::-1], t); t = t[np.linalg.norm(a, axis=1) > 1e-9]; lay(g, P, t, m, True, N)
    if seam is not None:
        for r in (seam, seam + .012): P = f(U, np.full(nu, r)); lay(g, np.concatenate([P, P - [0, 0, .014]]), quads(2, nu), 'dark')

def turn(q, prof, seg, m, z=0, cx=0, cy=0):
    """lathe without end caps"""
    k = len(prof); q.add([(cx + r * math.cos(j / seg * math.tau), cy + r * math.sin(j / seg * math.tau), z + h) for r, h in prof for j in range(seg)], [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(k - 1) for j in range(seg)], m)
def wheel(g, x, y, r, w, style='cover', paint='cloth'):
    """tyre with a real sidewall and one of four rims"""
    s = 1 if x > 0 else -1; seg = 10 if g.lo else 24; q = G(False); h = w / 2; R = r * (.62 if style != 'truck' else .56)
    if g.lo: turn(q, [(R, h * .8), (r * .93, h), (r, h * .6), (r, -h * .7), (r * .8, -h)], seg, 'rubber'); turn(q, [(R, h * .78), (R * .3, h * .6), (0, h * .8)], seg, 'steel')
    else:
        turn(q, [(R, h * .70), (R + .006, h * .90), (r * .83, h * 1.0), (r * .94, h * .93), (r * .987, h * .76), (r, h * .58), (r, h * .06), (r - .008, h * .04), (r - .008, -h * .06), (r, -h * .08), (r, -h * .7), (r * .92, -h), (R, -h)], seg, 'rubber')
        def spoke(a, r0, r1, w0, w1, z0, z1, m, th=.012):
            e, p = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]); P = []
            for rr, ww, zz in ((r0, w0, z0), ((r0 + r1) / 2, (w0 + w1) / 2 * .92, (z0 + z1) / 2 + .006), (r1, w1, z1)):
                for sg, dz in ((-1, -th), (-.78, 0), (.78, 0), (1, -th)): c = e * rr + p * ww * sg; P.append((c[0], c[1], zz + dz))
            q.add(P, [(i * 4 + j, (i + 1) * 4 + j, (i + 1) * 4 + j + 1, i * 4 + j + 1) for i in range(2) for j in range(3)], m)
        if style == 'cover':     # pressed cover with slots
            turn(q, [(R + .004, h * .86), (R - .010, h * .92), (R * .86, h * .94), (R * .84, h * .82)], seg, 'steel'); turn(q, [(R * .84, h * .82), (0, h * .80)], seg, 'dark'); [spoke(k / 9 * math.tau, R * .30, R * .88, .010 + r * .05, .010 + r * .115, h * 1.0, h * .92, 'steel') for k in range(9)]; turn(q, [(R * .42, h * .90), (R * .36, h * 1.03), (R * .16, h * 1.07), (R * .15, h * 1.0), (0, h * 1.0)], 16, 'steel')
        elif style == 'alloy':
            turn(q, [(R + .004, h * .86), (R - .008, h * .90), (R - .016, h * .80), (R - .024, h * .1)], seg, 'steel'); turn(q, [(R - .024, h * .1), (0, h * .1)], 16, 'dark'); turn(q, [(R * .70, h * .20), (R * .70, h * .30), (R * .28, h * .30)], 18, 'iron'); [spoke(k / 5 * math.tau + d, R * .18, R - .012, .019, .015, h * .90, h * .82, 'steel', .034) for k in range(5) for d in (-.13, .13)]; turn(q, [(R * .32, h * .66), (R * .28, h * .92), (R * .12, h * .97), (R * .10, h * .92), (0, h * .92)], 15, 'steel')
            for k in range(5): a = (k + .5) / 5 * math.tau; turn(q, [(.009, 0), (.008, .008), (0, .009)], 6, 'iron', h * .93, math.cos(a) * R * .20, math.sin(a) * R * .20)
        else:                    # pressed steel with round holes
            m = 'steel' if style == 'steel' else paint; turn(q, [(R + .004, h * .84), (R - .012, h * .88), (R - .018, h * .50), (R * .84, h * .56), (R * .58, h * .66), (R * .46, h * .46), (R * .30, h * .46), (R * .28, h * .80), (R * .20, h * .94), (0, h * .96)], seg, m); n = 8
            for k in range(n):
                a = k / n * math.tau; c = (math.cos(a) * R * .70, math.sin(a) * R * .70); o = [(c[0] + math.cos(b) * R * .10, c[1] + math.sin(b) * R * .10, h * .635 + .004) for b in [i / 8 * math.tau for i in range(8)]]; q.add(o, [tuple(range(8))], 'dark'); a += .2; turn(q, [(.05 * R + .006, 0), (.05 * R + .005, .018), (0, .019)], 6, 'iron', h * .46, math.cos(a) * R * .38, math.sin(a) * R * .38)
    b = len(g.v); g.v += [(x + s * z, y + a, r + c) for a, c, z in q.v]; g.f += [tuple(b + i for i in (f if s > 0 else reversed(f))) for f in q.f]; g.m += q.m; g.uv += q.uv
def well(g, x0, x1, y, z, r, zb):
    """dark liner round a wheel"""
    n = 6 if g.lo else 14; a = np.linspace(-.35, math.pi + .35, n); P = [(x, y + r * math.cos(t), z + r * math.sin(t)) for x in (x0, x1) for t in a]; i = np.arange(n - 1); lay(g, P, np.concatenate([np.stack([i, i + 1, i + 1 + n], 1), np.stack([i, i + 1 + n, i + n], 1)]), 'dark'); Q = P[:n] + [(x0, y, z)]; lay(g, Q, np.stack([i, i + 1, np.full(n - 1, n)], 1), 'dark')
def plate(g, y, z, front, w=.25, h=.055, tilt=0):
    d = -1 if front else 1; g.box(-w - .008, w + .008, min(y, y - d * .012), max(y, y - d * .012), z - h - .008, z + h + .008, 'dark', .003); a, b = (-w, w) if front else (w, -w); y2 = y + d * .002; g.quad((a, y2, z - h), (b, y2, z - h), (b, y2 + tilt, z + h), (a, y2 + tilt, z + h), 'plate', True)
def pairs(f): [f(s) for s in (-1, 1)]
def sbox(g, s, x0, x1, *a, **k): g.box(min(s * x0, s * x1), max(s * x0, s * x1), *a, **k)

# ---- cars and vans: one recipe, three sets of measurements
PROF = [(0, .085, 0), (.06, .026, .045), (.20, .004, .22), (.40, 0, .46), (.55, .003, .655), (.60, .013, .70), (.74, .020, .86), (.86, .036, .955), (.94, .072, .995), (1, .125, 1)]
def car(g, c):
    lo = g.lo; W, f, b, r, ax = c['W'], c['f'], c['b'], c['r'], c['ax']; pl = plan(W, f, b, *c['n']); zs, z0 = curve(c['zs']), curve(c['z0']); ra = r + .05; hw = c.get('hw', .185); st = .34 if lo else .11; k = 1 if lo else 4; w = .0045
    B = Band(pl, c.get('prof', PROF), zs, z0, lambda y, z: sum(.020 * np.exp(-((y - a) / .40) ** 2) for a in ax) * smooth(.78, .52, z)); A = Sheet(B.at, B.c, B.len, B.H); C = B.c; sy = lambda y: float(B.sy(y)); far = B.len
    F = lambda P, rr=.012: B.front(dense(rounded(P, rr, k), st)); R_ = lambda P, rr=.012: B.rear(dense(rounded(P, rr, k), st)); S_ = lambda P, rr=.04: B.side(dense(rounded(P, rr, k) if rr else P, st))
    if not lo:
        U = c['door']; A.paint('gap', S_(grow(U, w))); E = [U[0][0] - 9] + c['pil'] + [99]; I = rounded(grow(U, -w), .035, k)
        for a, e in zip(E[:-1], E[1:]): q = clip(clip(I, 0, a + w, 1), 0, e - w, -1); A.paint('wall', S_(q, 0))
        if c.get('gate'): A.paint('gap', R_(grow(c['gate'], w), .03)); A.paint('wall', R_(grow(c['gate'], -w), .03))
    n = 9 if lo else 22; [A.paint('arch', B.side([(a + ra * math.cos(t), r + ra * math.sin(t)) for t in np.linspace(-.7, math.pi + .7, n)])) for a in ax]
    for poly, m in c['lampF']: A.paint(m, F(poly))
    for poly, m in c['lampR']: A.paint(m, R_(poly))
    if c.get('grille'):
        x1, za, zb_, rows, gm = c['grille']; A.paint('hole' if not lo else 'dark', F([(-.2, za), (x1, za), (x1 - .02, zb_), (-.2, zb_)]))
        if not lo: [B.strip(g, 0, x1 - .012, za + (zb_ - za) * (i + .5) / rows - .006, za + (zb_ - za) * (i + .5) / rows + .006, -.012, gm, 6, back=-.03) for i in range(rows)]; g.sphere(0, f + .004, (za + zb_) / 2, .032, 'steel', 10, (1, .35, 1))
    A.build(g, *B.grid(*((13, 5) if lo else (40, 11)))); [well(g, W * .45, W - .035, a, r, ra + .004, 0) for a in ax]
    # cabin
    (zb, zr), (f0, f1), (b0, b1), (w0, w1), nh = c['gz'], c['gf'], c['gb'], c['gw'], c['nh']; mid = plan((w0 + w1) / 2, (f0 + f1) / 2, (b0 + b1) / 2, *nh); cx, cy = mid['x'] / mid['W'], (mid['y'] - (mid['f'] + mid['b']) / 2) / ((mid['b'] - mid['f']) / 2); tt, kz, ins = curve([(0, 0), (.84, .95), (1, 1)]), curve([(0, 0), (.84, .915), (.92, .982), (1, 1)]), curve([(0, 0), (.84, 0), (.92, .022), (1, .075)]); Hh = (zr - zb) * 1.12; hl = mid['len']; hc = np.array([0, (f0 + b0) / 2, zb - .1]); vv = np.linspace(0, 1, 400)
    ends = lambda t: (f0 + (f1 - f0) * t, b0 + (b1 - b0) * t)
    def cabin(q, h): v = np.asarray(h) / Hh; t = tt(v); g_ = lambda a: np.interp(q, mid['s'], a); ya, yb = ends(t); wd = w0 + (w1 - w0) * t ** 1.25; return np.stack([np.maximum(wd * g_(cx) - g_(mid['nx']) * ins(v), 0), (ya + yb) / 2 + (yb - ya) / 2 * g_(cy) - g_(mid['ny']) * ins(v), zb + (zr - zb) * kz(v)], -1)
    hv = lambda z: np.interp((np.asarray(z, float) - zb) / (zr - zb), kz(vv), vv); hh = lambda z: hv(z) * Hh
    def hs(P, rr=.03): P = dense(rounded(P, rr, k) if rr else P, st); ya, yb = ends(tt(hv(P[:, 1]))); return np.stack([np.interp((P[:, 0] - (ya + yb) / 2) / ((yb - ya) / 2), cy, mid['s']), hh(P[:, 1])], 1)
    scr = lambda q, rear, d=0: (lambda P: np.stack([hl - P[:, 0] if rear else P[:, 0], hh(P[:, 1])], 1))(dense(rounded(grow([(-.3, q[2]), (q[0], q[2]), (q[1], q[3]), (-.3, q[3])], d), .03, k), st)); T = Sheet(cabin, hc, hl, Hh); ws = c['screen']; win = c['win']
    if not lo:
        U = c['frame']; T.paint('gap', hs(grow(U, w), .05)); I = rounded(grow(U, -w), .045, k)
        for a, e in zip(E[:-1], E[1:]): T.paint('wall', hs(clip(clip(I, 0, a + w, 1), 0, e - w, -1), 0))
        for p in c['pil']: T.paint('rubber', hs(clip(clip(I, 0, p - .034, 1), 0, p - w, -1), 0)); T.paint('rubber', hs(clip(clip(I, 0, p + w, 1), 0, p + .034, -1), 0))
        T.paint('iron', [(0, .001), (ws[0] + .02, .001), (ws[0] + .02, hh(ws[2] - .012)), (0, hh(ws[2] - .012))]); [T.paint('rubber', hs(grow(q, .014))) for q in win]; T.paint('rubber', scr(ws, False, .014)); T.paint('rubber', scr(c['rear'], True, .014))
    [T.paint('glass', hs(q)) for q in win]; T.paint('glass', scr(ws, False)); T.paint('glass', scr(c['rear'], True)); T.build(g, np.interp(np.linspace(0, 1, 12 if lo else 34), mid['u'], mid['s']), np.array([0, .3, .6, .84, 1] if lo else [0, .14, .30, .46, .62, .76, .84, .89, .94, 1]) * Hh)
    edge = lambda u: cabin(np.interp(u, mid['u'], mid['s']), np.full_like(u, Hh)); cap(g, edge, f1 + .34, b1 - .34, c.get('crown', .035), 9 if lo else 26, [0, .6, 1] if lo else [0, .3, .55, .75, .9, 1], hc)
    # hood and deck
    def lid(q0, q1, s0, s1, crown, seam): e = lambda u: B.at(q0 + (q1 - q0) * (np.interp(np.interp(u, [0, 1], np.interp([q0, q1], pl['s'], pl['u'])), pl['u'], pl['s']) - q0) / (q1 - q0), np.full_like(u, B.H)); e.z = zs; cap(g, e, s0, s1, crown, 8 if lo else 22, [0, .6, 1] if lo else [0, .3, .55, .75, .88, 1], C, seam=None if lo else seam)
    if c.get('hood'): lid(0, sy(f0 + .16), f + .42, f0 + .16, c['hood'], .945)
    if c.get('deck'): lid(sy(b0 - .16), far, b0 - .16, b - .36, c['deck'], .945)
    elif c.get('shelf'): lid(sy(b0 - .30), far, b0 - .30, b - .30, .0, None)
    # dark shells behind the gaps, floor
    if not lo:
        for fn, S, H, cc, k_ in ((B.at, far, B.H, C, .04), (cabin, hl, Hh, hc, .03)): q, h = [a.ravel() for a in np.meshgrid(np.interp(np.linspace(0, 1, 18), pl['u'], pl['s']) * S / far, np.linspace(.02, .97, 4) * H, indexing='ij')]; P = fn(q, h); N = np.cross(fn(q + .002, h) - fn(q - .002, h), fn(q, h + .002) - fn(q, h - .002)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); N *= np.where(np.sum(N * (P - cc), 1, keepdims=True) < 0, -1, 1); P = P - N * k_; P[q < 1e-6, 0] = 0; P[q > S - 1e-6, 0] = 0; lay(g, P, face_out(P, quads(18, 4), cc), 'dark')
    g.add([(-W * .80, f + .25, .23), (W * .80, f + .25, .23), (W * .80, b - .2, .23), (-W * .80, b - .2, .23)], [(0, 1, 2, 3)], 'dark')
    # bumpers, sills, mouldings
    fa, ba = sy(ax[0] - ra - .012), far - sy(ax[1] + ra + .012); bz = c['bump']; B.bumper(g, 0, fa, bz[0], bz[1], bz[4], bz[5]); B.bumper(g, far, far - ba, bz[2], bz[3], bz[4], bz[5]); da, db = sy(ax[0] + ra + .02), sy(ax[1] - ra - .02)
    if not lo:
        B.bumper(g, 0, fa - .02, bz[0] - .085, bz[0] + .012, bz[4] * .55, 'iron', 10); B.bumper(g, far, far - ba + .02, bz[2] - .07, bz[2] + .012, bz[4] * .5, 'iron', 10); B.strip(g, 0, fa - .05, (bz[0] + bz[1]) / 2 - .02, (bz[0] + bz[1]) / 2 + .012, bz[4] + .006, bz[6]); B.strip(g, far, far - ba + .05, (bz[2] + bz[3]) / 2 - .02, (bz[2] + bz[3]) / 2 + .012, bz[4] + .006, bz[6]); B.strip(g, da, db, lambda y: z0(y) - .012, lambda y: z0(y) + .055, .004, 'iron', 8)
        if c.get('rub'): B.strip(g, da + .02, db - .02, c['rub'], c['rub'] + .042, .012, 'iron', 10)
        [B.strip(g, sy(y), sy(y + .15), z, z + .026, .024, c.get('hand', 'iron'), 4, back=.002) for y, z in c['handles']]; g.tube([(-.36, b - .3, .235), (-.36, b + .02, .225)], .024, 8, 'steel')
        if c.get('cap'): a = np.linspace(0, math.tau, 21)[:-1]; i = np.arange(20); j = (i + 1) % 20; y_, z_ = c['cap']; P = np.concatenate([B.on(B.sy(y_ + q * np.cos(a)), z_ + q * np.sin(a), .0025) for q in (.058, .064)]); lay(g, P, face_out(P, np.concatenate([np.stack([i, i + 20, j + 20], 1), np.stack([i, j + 20, j], 1)]), C), 'dark')
        for x0, x1 in ((0, .5), (-.56, -.02)): t = np.linspace(0, 1, 6); x = x0 + (x1 - x0) * t; p = cabin(np.abs(x), hh(ws[2] + .012 + .15 * np.sin(t * 1.3))); g.tube([(math.copysign(a[0], q), a[1] - .012, a[2] + .012) for a, q in zip(p, x)], .0065, 4, 'rubber')
        g.hull([(x, y, z) for x, y, z in ((-.016, b1 - .46, zr - .01), (.016, b1 - .46, zr - .01), (-.022, b1 - .30, zr - .01), (.022, b1 - .30, zr - .01), (0, b1 - .335, zr + .055), (0, b1 - .30, zr + .05))], [(0, 1, 4), (2, 3, 5), (0, 2, 5, 4), (1, 3, 5, 4), (0, 1, 3, 2)], 'iron')
        if c.get('rail'): [g.tube([(s * (w1 - .05), y, zr - .02 + (.05 if 0 < i < 5 else 0)) for i, y in enumerate(np.linspace(f1 + .22, b1 - .2, 6))], .012, 6, 'iron') for s in (-1, 1)]
    my, mz = c['mirror']; pairs(lambda s: (sbox(g, s, W * .93, W + .06, my + .03, my + .07, mz + .01, mz + .05, 'iron'), sbox(g, s, W + .02, W + .185, my, my + .085, mz, mz + .125, c.get('mm', 'wall'), .035)))
    plate(g, f - bz[4] - .004, (bz[0] + bz[1]) / 2 - .012, True); plate(g, b + c.get('py', .004), c['pz'], False); [wheel(g, s * (W - .02 - hw / 2), a, r, hw, c['rim']) for s in (-1, 1) for a in ax]
    return B

HATCH = dict(W=.82, f=-1.86, b=1.86, r=.295, ax=(-1.17, 1.24), n=(4.6, 6), nh=(5.5, 6), zs=[(-1.86, .665), (-1.62, .745), (-1.0, .868), (-.5, .915), (1.2, .955), (1.86, .94)], z0=[(-1.86, .25), (-1.3, .20), (1.3, .20), (1.86, .28)],
    lampF=[([(.47, .555), (.43, .665), (.80, .690), (.90, .655), (.86, .565)], 'lens'), ([(.92, .572), (.955, .655), (1.03, .650), (.99, .578)], 'amber')], lampR=[([(.60, .62), (.60, .90), (.80, .90), (.80, .62)], 'lamp'), ([(.815, .62), (.815, .90), (.90, .885), (.88, .62)], 'tail')], grille=(.40, .575, .655, 3, 'iron'),
    door=[(-.85, .245), (.70, .245), (.92, .60), (.94, 1.1), (-.70, 1.1), (-.85, .74)], frame=[(-.72, .90), (.885, .90), (.885, 1.33), (.74, 1.428), (-.225, 1.425), (-.715, .945)], gate=[(-.3, .55), (.585, .55), (.585, 1.3), (-.3, 1.3)], cap=(1.42, .80),
    gz=(.925, 1.485), gf=(-.92, -.26), gb=(1.70, 1.30), gw=(.765, .600), win=[[(-.60, .965), (.115, .975), (.115, 1.385), (-.20, 1.375)], [(.205, .976), (.84, .985), (.80, 1.33), (.70, 1.375), (.205, 1.385)], [(.93, .986), (1.24, .992), (1.08, 1.26), (.90, 1.345)]], screen=(.66, .56, .955, 1.395), rear=(.60, .53, 1.03, 1.385), hood=.045, shelf=True,
    bump=(.265, .475, .29, .50, .035, 'wall', 'iron'), rub=.53, handles=[(-.02, .80), (.74, .815)], mirror=(-.62, .955), pz=.655, py=.012, rim='cover', mm='iron', pil=[.16])
SEDAN = dict(W=.865, f=-2.21, b=2.21, r=.31, ax=(-1.36, 1.27), n=(5, 6), nh=(5.5, 5), zs=[(-2.21, .660), (-1.9, .755), (-1.1, .868), (-.6, .915), (1.1, .945), (1.6, .955), (2.21, .905)], z0=[(-2.21, .24), (-1.6, .195), (1.6, .20), (2.21, .30)],
    lampF=[([(.40, .565), (.40, .675), (.80, .690), (.92, .650), (.88, .575)], 'lens'), ([(.935, .580), (.965, .650), (1.05, .645), (1.02, .585)], 'amber')], lampR=[([(.42, .66), (.42, .80), (.72, .80), (.72, .66)], 'tail'), ([(.735, .66), (.735, .80), (.95, .80), (.90, .66)], 'lamp')], grille=(.36, .565, .672, 4, 'steel'),
    door=[(-1.01, .245), (.72, .245), (.93, .60), (.98, 1.1), (-.84, 1.1), (-1.01, .76)], frame=[(-.75, .90), (.845, .90), (.80, 1.28), (.66, 1.385), (-.20, 1.385), (-.735, .945)], gate=[(-.3, .60), (.62, .60), (.62, 1.3), (-.3, 1.3)], cap=(1.50, .82),
    gz=(.925, 1.445), gf=(-.98, -.24), gb=(1.62, .98), gw=(.800, .615), win=[[(-.62, .965), (.055, .975), (.055, 1.345), (-.18, 1.34)], [(.145, .976), (.80, .985), (.76, 1.27), (.62, 1.335), (.145, 1.345)], [(.89, .986), (1.16, .992), (.86, 1.23)]], screen=(.69, .57, .955, 1.36), rear=(.64, .52, .99, 1.345), hood=.045, deck=.018,
    bump=(.25, .455, .30, .505, .04, 'wall', 'steel'), rub=.50, handles=[(-.09, .80), (.78, .815)], hand='steel', mirror=(-.66, .955), pz=.70, py=.010, rim='alloy', pil=[.10])
VAN = dict(W=.775, f=-1.72, b=1.72, r=.265, ax=(-1.08, 1.04), hw=.165, n=(7, 9), nh=(8, 9), zs=[(-1.72, 1.02), (-1.2, 1.06), (1.72, 1.07)], z0=[(-1.72, .30), (-1.2, .25), (1.2, .25), (1.72, .32)],
    lampF=[([(.40, .665), (.40, .815), (.665, .815), (.665, .665)], 'lens'), ([(.695, .675), (.695, .805), (.80, .805), (.80, .675)], 'amber')], lampR=[([(.62, .66), (.62, .86), (.79, .86), (.79, .66)], 'tail'), ([(.62, .875), (.62, 1.0), (.79, 1.0), (.79, .875)], 'lamp')], grille=(.36, .70, .785, 3, 'iron'),
    door=[(-1.38, .62), (-1.0, .62), (-.72, .33), (.525, .33), (.525, 1.3), (-1.38, 1.3)], frame=[(-1.40, .98), (.525, .98), (.525, 1.70), (-1.10, 1.70), (-1.40, 1.12)], gate=[(-.3, .56), (.60, .56), (.60, 1.3), (-.3, 1.3)], cap=(1.40, .78),
    gz=(1.05, 1.86), gf=(-1.66, -1.16), gb=(1.685, 1.56), gw=(.752, .660), win=[[(-1.30, 1.115), (-.465, 1.115), (-.465, 1.645), (-1.06, 1.645)], [(-.365, 1.115), (.475, 1.115), (.475, 1.645), (-.365, 1.645)], [(.575, 1.115), (1.50, 1.115), (1.42, 1.645), (.575, 1.645)]], screen=(.68, .60, 1.12, 1.66), rear=(.62, .56, 1.16, 1.64), crown=.03,
    bump=(.33, .52, .34, .52, .035, 'iron', 'iron'), rub=.62, handles=[(-.62, .90), (-.36, .90)], mirror=(-1.36, 1.10), mm='iron', pz=.70, py=.012, rim='steel', rail=True, pil=[-.415])

# ---- big ones: a single band from the skirt to the roof edge
def box_body(g, c, feats, grid, crown=.05, roof=True):
    pl = plan(c['W'], c['f'], c['b'], *c['n'], k=c.get('k', .5)); zs, z0 = (lambda y, v=c['z'][1]: v + 0 * np.asarray(y, float)), (lambda y, v=c['z'][0]: v + 0 * np.asarray(y, float)); B = Band(pl, c['prof'], zs, z0); A = Sheet(B.at, B.c, B.len, B.H); lo = g.lo; st = 9 if lo else .3; k = 1 if lo else 3
    for m, how, poly, rr in feats(B):
        P = np.asarray(poly, float); P = rounded(P, rr, k) if rr else P; A.paint(m, getattr(B, how)(dense(P, st)))
    A.build(g, *(B.bends(3, grid) if lo else B.grid(*grid)), cut=lo); e = lambda u: B.at(np.interp(u, pl['u'], pl['s']), np.full_like(u, B.H))
    if roof: cap(g, e, c['f'] + c['W'] * .9, c['b'] - c['W'] * .9, crown, 10 if lo else 26, [0, .6, 1] if lo else [0, .35, .65, .88, 1], B.c, c.get('top', 'wall'))
    if not lo:
        q, h = [a.ravel() for a in np.meshgrid(np.interp(np.linspace(0, 1, 20), pl['u'], pl['s']), np.array([.02, .5, .9]) * B.H, indexing='ij')]; P = B.at(q, h); N = np.cross(B.at(q + .002, h) - B.at(q - .002, h), B.at(q, h + .002) - B.at(q, h - .002)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); N *= np.where(np.sum(N * (P - B.c), 1, keepdims=True) < 0, -1, 1); P = P - N * .055; P[q < 1e-6, 0] = 0; P[q > B.len - 1e-6, 0] = 0; lay(g, P, face_out(P, quads(20, 3), B.c), 'dark')
    return B
rect_ = lambda x0, x1, z0, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
def slats(B, g, x1, za, zb, n, m, rear=False, off=-.014):
    for i in range(n): z = za + (zb - za) * (i + .5) / n; B.strip(g, B.len if rear else 0, B.len - x1 if rear else x1, z - .007, z + .007, off, m, 5, back=-.04)
def bus(g):
    lo = g.lo; c = dict(W=1.25, f=-5.2, b=5.2, n=(9, 13), z=(.42, 3.02), prof=[(0, .05, 0), (.03, .006, .025), (.33, 0, .34), (.80, .018, .80), (.89, .05, .895), (.95, .12, .955), (1, .26, 1)], top='trim'); r = .48; ax = (-3.25, 2.95)
    def feats(B):
        F = [('trim', 'side', rect_(-9, 9, 1.34, 9), 0)]; F[0] = ('trim', 'front', [(-.2, 1.34), (B.len + .2, 1.34), (B.len + .2, 3.1), (-.2, 3.1)], 0)
        F += [('frame', 'front', [(-.2, a), (B.len + .2, a), (B.len + .2, b), (-.2, b)], 0) for a, b in ((1.10, 1.17), (1.22, 1.25))]
        if not lo:
            F += [('gap', 'side', rect_(y - .004, y + .004, .46, 1.08), 0) for y in (-2.45, -1.5, -.4, .7, 1.8, 4.3)] + [('gap', 'side', rect_(-2.45, 1.8, 1.075, 1.083), 0)]
            F += [('gap', 'side', rect_(-4.86, -3.98, .50, 2.42), .05), ('trim', 'side', rect_(-4.85, -3.99, 1.34, 2.41), .05), ('wall', 'side', rect_(-4.85, -3.99, .51, 1.34), .02), ('gap', 'side', rect_(-4.424, -4.416, .52, 2.40), 0)] + [('rubber', 'side', rect_(a - .015, b + .015, 1.435, 2.335), .06) for a, b in ((-4.76, -4.45), (-4.39, -4.08))]
            F += [('rubber', 'side', rect_(-3.66 + i * 1.09, -2.63 + i * 1.09, 1.43, 2.36), .07) for i in range(8)] + [('rubber', 'front', [(-.2, 1.31), (1.33, 1.31), (1.30, 2.44), (-.2, 2.44)], .07), ('rubber', 'rear', [(-.2, 1.49), (.98, 1.49), (.94, 2.36), (-.2, 2.36)], .07)]
        F += [('glass', 'side', rect_(a, b, 1.45, 2.32), .05) for a, b in ((-4.76, -4.45), (-4.39, -4.08))] + ([('glass', 'side', rect_(-3.64 + i * 1.09 + d, -3.64 + i * 1.09 + d + .49, 1.45, 2.34), .05) for i in range(8) for d in (0, .52)] if not lo else [('glass', 'side', rect_(-3.64 + i * 1.09, -2.65 + i * 1.09, 1.45, 2.34), 0) for i in range(8)])
        F += [('glass', 'front', [(.02 if not lo else -.2, 1.33), (1.31, 1.33), (1.28, 2.42), (.02 if not lo else -.2, 2.42)], .05), ('glass', 'rear', [(-.2, 1.51), (.96, 1.51), (.92, 2.34), (-.2, 2.34)], .05), ('dark', 'front', [(-.2, 2.50), (1.02, 2.50), (1.02, 2.86), (-.2, 2.86)], .03)]
        F += [('lens', 'front', rect_(.60, .98, .80, 1.02), .03), ('amber', 'front', rect_(1.02, 1.17, .80, 1.02), .03), ('tail', 'rear', rect_(.94, 1.14, .84, 1.06), .03), ('lamp', 'rear', rect_(.94, 1.14, 1.08, 1.30), .03), ('hole' if not lo else 'dark', 'front', [(-.2, .76), (.52, .76), (.50, 1.03), (-.2, 1.03)], .03), ('hole' if not lo else 'dark', 'rear', [(-.2, .74), (.80, .74), (.80, 1.28), (-.2, 1.28)], .03)]
        n = 8 if lo else 20; return F + [('arch', 'side', [(a + .56 * math.cos(t), r + .56 * math.sin(t)) for t in np.linspace(-.5, math.pi + .5, n)], 0) for a in ax]
    B = box_body(g, c, feats, (0, .80, .89, .95, 1) if lo else (30, 9)); [well(g, .6, 1.2, a, r, .565, 0) for a in ax]; [wheel(g, s * 1.09, a, r, .28, 'truck', 'trim') for s in (-1, 1) for a in ax]; fa = float(B.sy(ax[0] - .58)); B.bumper(g, 0, fa, .40, .70, .05, 'iron'); B.bumper(g, B.len, float(B.sy(ax[1] + .58)), .40, .70, .05, 'iron')
    g.quad((-.96, -5.215, 2.53), (.96, -5.215, 2.53), (.96, -5.215, 2.83), (-.96, -5.215, 2.83), 'sign', True); plate(g, -5.256, .55, True, .26, .06); plate(g, 5.256, .55, False, .26, .06); g.box(-1.1, 1.1, -5.0, 5.0, .40, .46, 'dark')
    for s in (-1, 1):
        g.tube([(s * 1.16, -5.02, 2.62), (s * 1.44, -5.42, 2.58), (s * 1.44, -5.42, 2.24)], .022, 6, 'iron'); sbox(g, s, 1.33, 1.55, -5.46, -5.38, 1.80, 2.26, 'iron', .035); g.quad((s * 1.35 if s < 0 else 1.53, -5.378, 1.83), (s * 1.53 if s < 0 else 1.35, -5.378, 1.83), (s * 1.53 if s < 0 else 1.35, -5.378, 2.23), (s * 1.35 if s < 0 else 1.53, -5.378, 2.23), 'steel')
    if lo: return
    slats(B, g, .50, .76, 1.03, 5, 'steel'); slats(B, g, .78, .74, 1.28, 9, 'iron', True); B.strip(g, fa + .03, float(B.sy(ax[1] - .60)), 1.02, 1.055, .014, 'steel', 6)
    for x0, x1 in ((.10, .95), (-1.05, -.20)): t = np.linspace(0, 1, 6); g.tube([(x0 + (x1 - x0) * a, -5.235 + .06 * abs(x0 + (x1 - x0) * a), 1.38 + .34 * math.sin(a * 1.4)) for a in t], .010, 4, 'rubber')
    [g.box(-.55, .55, a, a + 1.0, 3.05, 3.16, 'trim', .04) for a in (-2.6, 1.5)]; [g.tube([(x, -1.2, 3.12), (x, 1.1, 3.12)], .018, 5, 'steel') for x in (-.85, .85)]; [g.tube([(-.85, y, 3.12), (.85, y, 3.12)], .014, 5, 'steel') for y in np.linspace(-1.2, 1.1, 5)]; [g.tube([(x, y, 3.0), (x, y, 3.12)], .014, 4, 'steel') for x in (-.85, .85) for y in (-1.2, -.05, 1.1)]
    [g.tube([(x, 5.24, .85), (x, 5.27, 1.6), (x, 5.20, 2.8), (x, 4.95, 3.14)], .014, 5, 'steel') for x in (.55, .88)]; [g.tube([(.55, 5.25 + .02 * math.sin(i), 1.0 + i * .30), (.88, 5.25 + .02 * math.sin(i), 1.0 + i * .30)], .011, 4, 'steel') for i in range(7)]; [sbox(g, s, .60, 1.16, y, y + .02, .16, .50, 'rubber') for s in (-1, 1) for y in (ax[0] + .60, ax[1] + .60)]

def truck(g):
    lo = g.lo; w = 1.12; f = -3.6; r = .5; ay = f + .82; c = dict(W=w, f=f, b=f + 1.72, n=(7, 12), z=(.70, 2.52), prof=[(0, .05, 0), (.04, .008, .035), (.45, 0, .46), (.80, .03, .81), (.90, .07, .905), (.96, .14, .96), (1, .27, 1)], k=.4)
    def feats(B):
        F = [('cloth', 'front', [(-.2, 1.34), (B.len + .2, 1.34), (B.len + .2, 1.42), (-.2, 1.42)], 0), ('trim', 'front', [(-.2, .90), (B.len + .2, .90), (B.len + .2, .945), (-.2, .945)], 0)]
        if not lo:
            F += [('frame', 'front', [(x, 1.24), (x + .055, 1.31), (x + .11, 1.24), (x + .055, 1.17)], 0) for x in np.arange(.02, .95, .15)] + [('trim', 'front', [(x + .035, 1.24), (x + .055, 1.265), (x + .075, 1.24), (x + .055, 1.215)], 0) for x in np.arange(.02, .95, .15)]
            F += [('gap', 'side', [(f + .40, 1.10), (f + 1.42, 1.10), (f + 1.42, 2.27), (f + .40, 2.27)], .06), ('wall', 'side', [(f + .409, 1.109), (f + 1.411, 1.109), (f + 1.411, 2.261), (f + .409, 2.261)], .055), ('cloth', 'side', rect_(f + .409, f + 1.411, 1.34, 1.42), 0), ('frame', 'side', [(f + .66, 1.225), (f + .91, 1.325), (f + 1.16, 1.225), (f + .91, 1.125)], 0), ('trim', 'side', [(f + .78, 1.225), (f + .91, 1.277), (f + 1.04, 1.225), (f + .91, 1.173)], 0)]
            F += [('rubber', 'front', [(-.2, 1.51), (1.055, 1.51), (1.02, 2.22), (-.2, 2.22)], .07), ('rubber', 'side', rect_(f + .485, f + 1.355, 1.485, 2.195), .07)]
        F += [('glass', 'front', [(.02 if not lo else -.2, 1.53), (1.035, 1.53), (1.0, 2.20), (.02 if not lo else -.2, 2.20)], .05), ('glass', 'side', rect_(f + .50, f + 1.34, 1.50, 2.18), .05), ('hole' if not lo else 'dark', 'front', [(-.2, .97), (.50, .97), (.50, 1.14), (-.2, 1.14)], .02), ('amber', 'front', rect_(.98, 1.08, 1.0, 1.13), .02)]; return F + [('arch', 'side', [(ay + .56 * math.cos(t), r + .56 * math.sin(t)) for t in np.linspace(-.5, math.pi + .5, 8 if lo else 20)], 0)]
    B = box_body(g, c, feats, (0, .80, .90, .96, 1) if lo else (24, 9)); well(g, .55, w - .02, ay, r, .565, 0); g.box(-w * .5, w * .5, f + .1, f + 1.7, .55, .72, 'dark')
    # headlamps in bright rims, bumper with painted blocks, visor with its name and a fringe
    for s in (-1, 1):
        q = G(False); turn(q, [(.125, 0), (.13, .03), (.115, .04), (.105, .025)], 8 if lo else 20, 'steel'); b = len(g.v); n = 8 if lo else 20; q.add([(0, 0, .034)] + [(.107 * math.cos(i / n * math.tau), .107 * math.sin(i / n * math.tau), .026) for i in range(n)], [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], 'lens', [((2.5, .5), (2.5 + .5 * math.cos(i / n * math.tau), .5 + .5 * math.sin(i / n * math.tau)), (2.5 + .5 * math.cos((i + 1) / n * math.tau), .5 + .5 * math.sin((i + 1) / n * math.tau))) for i in range(n)])
        g.v += [(s * .76 + x, f + .035 - z, 1.045 + y) for x, y, z in q.v]; g.f += [tuple(b + i for i in t) for t in q.f]; g.m += q.m; g.uv += q.uv
    [g.box(-w + i * .28, -w + i * .28 + .28, f - .16, f + .02, .50, .74, ('cloth', 'trim')[i % 2], 0 if lo else .008) for i in range(8)]; plate(g, f - .162, .62, True, .25, .06); g.box(-w - .05, w + .05, f - .22, f + 1.35, 2.42, 2.66, 'cloth', .04); g.quad((-w * .9, f - .225, 2.45), (w * .9, f - .225, 2.45), (w * .9, f - .225, 2.63), (-w * .9, f - .225, 2.63), 'sign', True)
    # chassis and body
    [sbox(g, s, .36, .46, f + 1.2, 3.55, .62, .80, 'iron') for s in (-1, 1)]; g.box(-w, w, f + 1.85, 3.6, .95, 1.08, 'iron', .015); y0, y1, bays = f + 1.88, 3.56, 4; L = (y1 - y0) / bays
    for s in (-1, 1):
        for i in range(bays):
            a = y0 + i * L; m = ('cloth', 'frame', 'wall', 'trim')[i]
            if lo: sbox(g, s, w, w + .05, a, a + L, 1.08, 2.25, m)
            else:
                [sbox(g, s, w, w + .035, a + .05, a + L - .05, 1.10 + k * .228, 1.10 + k * .228 + .212, m if k not in (0, 4) else 'shutter', .008) for k in range(5)]; q = [(a + L / 2, 1.90), (a + L / 2 + .26, 1.665), (a + L / 2, 1.43), (a + L / 2 - .26, 1.665)]; x = s * (w + .038); [g.add([(x + s * d, a + L / 2 + (y - a - L / 2) * k, 1.665 + (z - 1.665) * k) for y, z in q], [(3, 2, 1, 0) if s < 0 else (0, 1, 2, 3)], mm) for k, d, mm in ((1, 0, 'trim'), (.62, .002, 'cloth' if m != 'cloth' else 'frame'), (.28, .004, 'trim'))]
            sbox(g, s, w - .02, w + .085, a - .045, a + .045, .98, 2.36, 'shutter', 0 if lo else .012)
        sbox(g, s, w - .02, w + .085, y1 - .045, y1 + .045, .98, 2.36, 'shutter', 0 if lo else .012); sbox(g, s, w - .03, w + .06, y0 - .04, y1 + .04, 2.25, 2.34, 'shutter', 0 if lo else .012); [wheel(g, s * .96, y, r, .30, 'truck', 'cloth') for y in (ay, 1.62, 2.70)]
        if not lo:
            sbox(g, s, .55, 1.10, 3.28, 3.30, .22, .92, 'rubber'); sbox(g, s, .55, 1.10, f + 1.40, f + 1.42, .25, .80, 'rubber'); g.tube([(s * .72, -1.3, .74), (s * .72, -.25, .74)], .24, 14, 'steel' if s > 0 else 'iron'); g.tube([(s * (w - .1), f + .10, 2.20), (s * (w + .22), f - .12, 2.16), (s * (w + .22), f - .12, 1.75)], .014, 5, 'iron'); sbox(g, s, w + .13, w + .31, f - .15, f - .09, 1.70, 2.08, 'cloth', .03); g.quad((s * (w + .15) if s < 0 else w + .29, f - .088, 1.73), (s * (w + .29) if s < 0 else w + .15, f - .088, 1.73), (s * (w + .29) if s < 0 else w + .15, f - .088, 2.05), (s * (w + .15) if s < 0 else w + .29, f - .088, 2.05), 'steel')
            q = G(False); turn(q, [(.02, 0), (.022, .22), (.05, .32), (.085, .36), (.078, .36), (.02, .25)], 12, 'steel'); b = len(g.v); g.v += [(s * .55 + x, f + .30 - z, 2.74 + y) for x, y, z in q.v]; g.f += [tuple(b + i for i in t) for t in q.f]; g.m += q.m; g.uv += q.uv
    if not lo:
        slats(B, g, .48, .97, 1.14, 4, 'steel'); [g.tube([(x, f - .225, 2.42), (x + .01, f - .235, 2.30)], .010, 4, ('cloth', 'trim', 'frame')[i % 3]) for i, x in enumerate(np.linspace(-w * .96, w * .96, 27))]; [g.tube([(x, f - .19, .52), (x, f - .24, 1.18)], .02, 6, 'steel') for x in (-.42, .42)]; [g.tube([(-.62, f - .23, z), (.62, f - .23, z)], .018, 6, 'steel') for z in (.86, 1.16)]
        for x0, x1 in ((.08, .75), (-.85, -.12)): g.tube([(x0 + (x1 - x0) * a, f - .012 + .09 * abs(x0 + (x1 - x0) * a) ** 2, 1.56 + .26 * math.sin(a * 1.4)) for a in np.linspace(0, 1, 5)], .009, 4, 'rubber')
    if lo: g.box(-w, w, 3.55, 3.62, 1.08, 2.25, 'cloth')
    else: [g.box(-w + .02, w - .02, 3.56, 3.60, 1.10 + k * .228, 1.10 + k * .228 + .212, ('frame', 'cloth', 'cloth', 'cloth', 'frame')[k], .008) for k in range(5)]; [g.box(x - .03, x + .03, 3.56, 3.64, 1.0, 2.32, 'shutter', .01) for x in (-.72, 0, .72)]
    g.quad((w * .8, 3.645, 1.36), (-w * .8, 3.645, 1.36), (-w * .8, 3.645, 1.62), (w * .8, 3.645, 1.62), 'sign', True); g.box(-w, w, 3.56, 3.68, .74, .93, 'cloth', .015); plate(g, 3.682, .83, False, .25, .06); [(sbox(g, s, .80, .92, 3.68, 3.70, .78, .89, 'tail'), sbox(g, s, .94, 1.08, 3.68, 3.70, .78, .89, 'lamp')) for s in (-1, 1)]
    n = 6 if lo else 18; top = lambda x, y: 2.28 + .50 * (1 - abs(x) ** 2.6) * (.82 + .18 * math.sin(y * 2.1 + x * 3)) + .02 * math.sin(y * 9 + x * 4) * (1 - abs(x)); V = [(x * w * .97, y, top(x, y)) for y in np.linspace(y0, y1, n + 1) for x in np.linspace(-1, 1, n + 1)]; g.add(V, [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n) for j in range(n)], 'tarp')
    if not lo: [g.tube([(x * w * 1.0, y + d * x, top(x, y + d * x) + .012) for x in np.linspace(-1, 1, 13)], .011, 4, 'concrete') for y, d in ((y0 + .5, .4), (y0 + 1.6, -.4), (y0 + 2.6, .4), (y0 + 3.7, -.4), (y0 + 4.6, .4))]

# ---- small ones
def blob(g, c, r, m, e=(1, 1), nu=18, nv=10, u=(0, 1), v=(0, 1), mirror=False, bend=None):
    """superellipsoid with true normals; e below 1 squares it off"""
    if g.lo: nu, nv = max(6, nu // 3), max(4, nv // 3)
    p = lambda a, k: np.sign(a) * np.abs(a) ** k
    def f(U, V): a, b = U * math.tau, (V - .5) * math.pi; P = np.stack([c[0] + r[0] * p(np.cos(b), e[1]) * p(np.sin(a), e[0]), c[1] - r[1] * p(np.cos(b), e[1]) * p(np.cos(a), e[0]), c[2] + r[2] * p(np.sin(b), e[1])], -1); return bend(P) if bend else P
    U, V = [q.ravel() for q in np.meshgrid(np.linspace(*u, nu), np.linspace(*v, nv), indexing='ij')]; P = f(U, V); d = 1e-3; V2 = np.clip(V, .004, .996); N = np.cross(f(U + d, V2) - f(U - d, V2), f(U, V2 + d) - f(U, V2 - d)); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); cc = np.array(c, float) if not bend else P.mean(0); N *= np.where(np.sum(N * (P - cc), 1, keepdims=True) < 0, -1, 1); t = quads(nu, nv); a = np.linalg.norm(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), axis=1); t = t[a > 1e-9]; lay(g, P, face_out(P, t, cc), m, mirror, N)
def disc(g, c, r, m, front, n=16):
    """round lamp facing forwards or back; u is shifted by 2 so the shader knows it is round"""
    n = 7 if g.lo else n; d = -1 if front else 1; P = [(c[0], c[1] + d * .02, c[2])] + [(c[0] + r * math.cos(i / n * math.tau), c[1], c[2] + r * math.sin(i / n * math.tau)) for i in range(n)]; uv = lambda i: (2.5 + .5 * math.cos(i / n * math.tau), .5 + .5 * math.sin(i / n * math.tau)); F = [(0, 1 + i, 1 + (i + 1) % n) if front else (0, 1 + (i + 1) % n, 1 + i) for i in range(n)]; g.add(P, F, m, [((2.5, .5), uv(i), uv(i + 1)) if front else ((2.5, .5), uv(i + 1), uv(i)) for i in range(n)])
    if not g.lo: g.tube([(c[0] + r * 1.04 * math.cos(i / n * math.tau), c[1], c[2] + r * 1.04 * math.sin(i / n * math.tau)) for i in range(n + 1)], r * .10, 5, 'steel', False)

def auto(g):
    lo = g.lo; w = .66
    # nose: a narrow band closed at the windscreen
    pl = plan(.50, -1.30, -.60, 2.3, 9, yc=-.74, k=.2); N = Band(pl, [(0, .05, 0), (.10, .008, .10), (.45, 0, .46), (.80, .012, .82), (.93, .035, .955), (1, .08, 1)], curve([(-1.30, .92), (-1.05, .985), (-.6, 1.02)]), curve([(-1.30, .62), (-1.12, .56), (-.90, .34), (-.6, .30)])); A = Sheet(N.at, N.c, N.len, N.H)
    if not lo: A.paint('frame', N.front(dense([(.05, .96), (N.len, .96), (N.len, .99), (.05, .99)], .2)))
    A.build(g, *N.grid(*((9, 3) if lo else (22, 8)))); e = lambda u: N.at(np.interp(u * .9, pl['u'], pl['s']), np.full_like(u, N.H)); cap(g, e, -1.0, -.62, .012, 6 if lo else 14, [0, .6, 1], N.c); disc(g, (0, -1.315, .80), .085, 'lens', True); [disc(g, (s * .235, -1.20, .80), .036, 'amber', True, 10) for s in (-1, 1)]; plate(g, -1.322, .665, True, .13, .04)
    # rear tub with arches, sill between
    c = dict(W=w, f=-.02, b=1.27, n=(16, 8), z=(.30, .92), prof=[(0, .03, 0), (.06, .004, .06), (.5, 0, .5), (.9, .012, .93), (1, .035, 1)], k=.3); r = .235; ay = .90
    def feats(B):
        F = [('arch', 'side', [(ay + .29 * math.cos(t), r + .29 * math.sin(t)) for t in np.linspace(-.5, math.pi + .5, 7 if lo else 18)], 0), ('tail', 'rear', rect_(.43, .53, .58, .70), .015), ('lamp', 'rear', rect_(.43, .53, .715, .82), .015)]
        return F if lo else [('frame', 'side', rect_(-.1, 1.4, .80, .83), 0), ('gap', 'rear', [(-.2, .40), (.36, .40), (.36, .86), (-.2, .86)], .03), ('wall', 'rear', [(-.2, .408), (.352, .408), (.352, .852), (-.2, .852)], .025)] + [('hole', 'rear', rect_(-.2, .28, z, z + .022), 0) for z in (.62, .67, .72, .77)] + F
    B = box_body(g, c, feats, (0, .5, 1) if lo else (22, 6), 0, False); well(g, .30, w - .03, ay, r, .30, 0); g.box(-w, w, -.72, .02, .27, .335, 'wall', .02); g.box(-w + .03, w - .03, -.78, 1.2, .30, .33, 'dark'); g.box(-w + .02, w - .02, 0, 1.24, .88, .90, 'dark')
    g.box(-w + .07, w - .07, .12, .64, .50, .67, 'dark', .05); g.box(-w + .07, w - .07, .60, .74, .64, 1.20, 'dark', .05); g.box(-.24, .24, -.32, -.02, .52, .64, 'dark', .04); g.box(-.20, .20, -.05, .02, .62, .92, 'dark', .03); g.box(-.18, .18, -.26, -.06, .33, .53, 'iron', .02)
    # screen, posts, hood over bows
    ya, yb, za, zb = -.70, -.52, 1.0, 1.60; X = lambda t: .505 - .045 * t; g.quad((-X(0), ya, za), (X(0), ya, za), (X(1), yb, zb), (-X(1), yb, zb), 'glass'); [g.tube([(s * X(0), ya, za), (s * X(1), yb, zb)], .021, 6, 'iron') for s in (-1, 1)]; g.tube([(-X(1), yb, zb), (X(1), yb, zb)], .021, 6, 'iron'); g.tube([(-X(0), ya, za), (X(0), ya, za)], .018, 6, 'rubber')
    n = 5 if lo else 15; R = [(-.72, 1.575, .53), (-.60, 1.625, .575), (-.30, 1.70, .645), (.05, 1.735, .675), (.40, 1.745, .68), (.75, 1.73, .68), (1.05, 1.69, .675), (1.23, 1.58, .665), (1.285, 1.40, .66), (1.30, 1.10, .655), (1.29, .90, .65)]; R = R if not lo else R[::2]; T = [(-1 + 2 * i / (n - 1)) * math.pi / 2 for i in range(n)]; side_ = lambda a, t: a * math.copysign(abs(math.sin(t)) ** .72, t); drop = lambda t: .30 * (1 - abs(math.cos(t)) ** .62)
    V = [(side_(a, t), y, z - drop(t) * (1 if z > 1.2 else .25)) for y, z, a in R for t in T]; k = len(R); F = [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for i in range(k - 1) for j in range(n - 1)]; g.add(V, F, 'frame'); g.add([(v[0] * .98, v[1] - .012, v[2] - .018) for v in V], [tuple(reversed(f)) for f in F], 'dark'); [g.tube([(s * w * .985, y, .88), (s * w * .985, y, 1.46)], .017, 6, 'iron') for s in (-1, 1) for y in ((.05, 1.0) if not lo else (1.0,))]
    if not lo:
        [g.tube([(side_(a, t) * 1.005, y, z - drop(t) + .006) for t in T], .012, 5, 'frame') for y, z, a in (R[1], R[3], R[5], R[6])]; [g.tube([(s * side_(a, math.pi / 2) * 1.004, y, z - .30 * (1 if z > 1.2 else .25)) for y, z, a in R[:8]], .010, 5, 'cloth') for s in (-1, 1)]; g.quad((.30, 1.312, 1.16), (-.30, 1.312, 1.16), (-.30, 1.306, 1.40), (.30, 1.306, 1.40), 'glass')
        g.tube([(w * .99, -.70, .72), (w * .99, .02, .74)], .014, 6, 'steel'); g.tube([(w * .99, -.70, .52), (w * .99, .02, .54)], .012, 6, 'steel'); g.tube([(0, -.72, .62), (0, -.60, 1.10)], .026, 7, 'iron'); g.tube([(-.32, -.50, 1.13), (-.12, -.60, 1.10), (.12, -.60, 1.10), (.32, -.50, 1.13)], .014, 6, 'steel'); [g.tube([(s * .30, -.51, 1.128), (s * .40, -.465, 1.14)], .021, 7, 'rubber') for s in (-1, 1)]; g.box(-.13, .13, -.72, -.62, 1.04, 1.16, 'iron', .02); g.box(.30, .44, -.62, -.52, 1.06, 1.24, 'iron', .015); g.box(.32, .42, -.522, -.518, 1.14, 1.21, 'glow')
        [(g.tube([(s * .50, -.70, 1.08), (s * .66, -.76, 1.16)], .008, 4, 'iron'), g.box(min(s * .61, s * .75), max(s * .61, s * .75), -.79, -.75, 1.12, 1.22, 'iron', .02)) for s in (-1, 1)]; g.tube([(-.30, -.735, 1.03), (-.02, -.712, 1.16)], .007, 4, 'rubber'); g.tube([(-.50, 1.33, .33), (-.44, 1.37, .33), (.44, 1.37, .33), (.50, 1.33, .33)], .020, 7, 'steel'); [g.tube([(s * .30, 1.26, .36), (s * .30, 1.37, .33)], .014, 5, 'steel') for s in (-1, 1)]; g.tube([(.22, 1.10, .28), (.22, 1.36, .27)], .022, 7, 'steel')
    plate(g, 1.285, .50, False, .15, .045); wheel(g, .001 + .055, -.98, r, .115, 'steel'); [wheel(g, s * .575, ay, r, .12, 'steel') for s in (-1, 1)]; blob(g, (0, -.98, .30), (.10, .33, .24), 'wall', (.8, .7), 18, 8, v=(.55, 1)); [g.tube([(s * .075, -.98, .235), (s * .085, -.92, .62)], .016, 6, 'iron') for s in (-1, 1)]

def scoot(g):
    lo = g.lo; r = .215; [wheel(g, .045, y, r, .09, 'cover' if not lo else 'steel') for y in (-.62, .60)]
    blob(g, (0, .40, .52), (.145, .44, .20), 'wall', (.8, .75), 26, 12); [blob(g, (s * .105, .44, .43), (.105, .30, .165), 'wall', (.9, .85), 22, 10) for s in (-1, 1)]; blob(g, (0, .34, .735), (.135, .36, .062), 'dark', (.75, .6), 24, 8, bend=lambda P: P + np.stack([0 * P[:, 0], 0 * P[:, 0], .035 * np.sin((P[:, 1] - .05) * 5)], 1)); blob(g, (0, -.62, .27), (.082, .27, .19), 'wall', (.85, .75), 20, 8, v=(.52, 1)); g.box(-.155, .155, -.36, .16, .235, .285, 'wall', .02); g.box(-.12, .12, -.33, .10, .285, .295, 'rubber')
    n, k = (5, 4) if lo else (13, 9); f = lambda x, z: (x * (.215 - .055 * ((z - .28) / .66) ** 2), -.40 - .135 * (z - .28) / .66 + .17 * abs(x) ** 2.2, z); U = [f(x, z) for z in np.linspace(.27, .94, k) for x in np.linspace(-1, 1, n)]; F = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(k - 1) for j in range(n - 1)]; g.add(U, F, 'wall'); g.add([(x * .985, y + .014, z) for x, y, z in U], [tuple(reversed(q)) for q in F], 'iron')
    blob(g, (0, -.505, 1.0), (.105, .115, .085), 'wall', (.85, .85), 18, 9); disc(g, (0, -.622, 1.0), .062, 'lens', True, 14); g.tube([(-.33, -.40, 1.045), (-.18, -.46, 1.03), (.18, -.46, 1.03), (.33, -.40, 1.045)], .014, 6, 'steel'); [g.tube([(s * .24, -.435, 1.038), (s * .35, -.39, 1.048)], .021, 7, 'rubber') for s in (-1, 1)]; g.tube([(0, -.61, .24), (0, -.47, .95)], .024, 7, 'iron')
    if not lo:
        g.tube([f(-1, z) for z in np.linspace(.27, .94, 8)] + [f(x, .945) for x in np.linspace(-.8, .8, 7)] + [f(1, z) for z in np.linspace(.94, .27, 8)], .008, 5, 'steel'); [(g.tube([(s * .27, -.43, 1.05), (s * .31, -.46, 1.24)], .005, 4, 'steel'), blob(g, (s * .31, -.46, 1.28), (.055, .014, .045), 'iron', (1, 1), 12, 6)) for s in (-1, 1)]; [g.tube([(s * .20, -.40, 1.02), (s * .30, -.47, 1.0)], .004, 4, 'steel') for s in (-1, 1)]; g.tube([(.10, .20, .26), (.17, .10, .02)], .010, 5, 'iron'); g.tube([(-.12, .30, .22), (-.13, .86, .26)], .032, 8, 'steel'); g.tube([(-.10, .62, .74), (-.10, .84, .80), (.10, .84, .80), (.10, .62, .74)], .010, 5, 'steel'); [g.box(min(s * .13, s * .19), max(s * .13, s * .19), -.555, -.535, .80, .835, 'amber', .006) for s in (-1, 1)]; g.box(-.06, .06, -.578, -.566, .74, .77, 'steel', .003); g.box(-.10, .10, .18, .34, .30, .42, 'iron', .02)
    g.box(-.055, .055, .825, .85, .58, .64, 'lamp', .008); plate(g, .855, .50, False, .085, .045)

def vallam(g):
    """beach boat: painted strakes, ribs, thwarts, an eye at each side of the bow"""
    lo = g.lo; n = 9 if lo else 30; half = lambda t: max(.02, .78 * (1 - abs(t) ** 2.7)); sheer = lambda t: .42 + .62 * abs(t) ** 2.5 * (1.12 if t < 0 else 1); keel = lambda t: -.24 + .52 * abs(t) ** 3.2
    def f(t, v, k=1): w, a, b = half(t) * k, keel(t), sheer(t); return (w * math.sin(v * math.pi / 2) ** .62, t * 3.6, a + (b - a) * (1 - math.cos(v * math.pi / 2)) ** .9)
    tt = np.linspace(-1, 1, n); vv = np.array([0, .35, .62, .76, .90, 1] if lo else [0, .16, .32, .47, .62, .69, .76, .83, .90, 1]); m_ = len(vv)
    for j in range(m_ - 1):
        v = (vv[j] + vv[j + 1]) / 2; m = 'wall' if v < .62 else 'trim' if v < .76 else 'frame' if v < .90 else 'cloth'
        P = np.array([f(t, q) for t in tt for q in (vv[j], vv[j + 1])]); lay(g, P, face_out(P, quads(n, 2), np.array([0, 0, .5])), m)
    I = np.array([f(t, q, .95) for t in tt for q in vv]) + [0, 0, .025]; lay(g, I, face_out(I, quads(n, m_), np.array([0, 0, .5]))[:, ::-1], 'shutter'); rail = [f(t, 1) for t in tt]; [g.tube([(s * p[0], p[1], p[2] + .012) for p in rail], .030, 6, 'shutter') for s in (-1, 1)]
    [g.box(-half(y / 3.6) * .93, half(y / 3.6) * .93, y - .11, y + .11, .22, .26, 'shutter', 0 if lo else .01) for y in (-1.9, -.6, .7, 1.9)]
    # floor boards, high enough that the sea never shows inside
    def wide(t, z): a, b = keel(t), sheer(t); c = 1 - min(1, max(0, (z - a) / (b - a))) ** (1 / .9); return half(t) * math.sqrt(max(0, 1 - c * c)) ** .62 * .95
    ty = np.linspace(-.86, .86, 7 if lo else 15); k = 1 if lo else 6
    for i in range(k): e = 0 if lo else .02; g.add([(wide(t, .12) * (-1 + 2 * (i + q) / k), t * 3.6, .12) for t in ty for q in (e, 1 - e)], [(j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2) for j in range(len(ty) - 1)], 'shutter')
    if lo: return
    for y in np.linspace(-2.7, 2.7, 11): t = y / 3.6; p = [f(t, q, .945) for q in np.linspace(0, 1, 7)]; g.tube([(-a, b, c + .03) for a, b, c in p[::-1]] + [(a, b, c + .03) for a, b, c in p[1:]], .016, 4, 'shutter', False)
    for s in (-1, 1):
        for q, mm, d in ((.085, 'trim', .006), (.045, 'dark', .010)): c = [f(-.80 + q * 1.25 * math.cos(a) / 3.6 * 1.0, .80 + q * 1.15 * math.sin(a)) for a in np.linspace(0, math.tau, 13)[:-1]]; g.add([(s * (x + d), y, z) for x, y, z in c], [tuple(range(12)) if s > 0 else tuple(reversed(range(12)))], mm)
        g.tube([(s * .30, -1.7, .30), (s * .42, 1.6, .44)], .018, 6, 'shutter'); g.box(min(s * .38, s * .50), max(s * .38, s * .50), 1.55, 2.15, .42, .45, 'shutter', .008)
    for i in range(3): a = np.linspace(0, math.tau, 17); g.tube([((.20 - i * .035) * math.cos(q), 1.32 + (.20 - i * .035) * math.sin(q), .145 + i * .035) for q in a], .020, 5, 'concrete', False)
    blob(g, (0, -1.25, .16), (.42, .42, .20), 'net', (1, 1), 16, 8, bend=lambda P: P + np.stack([.05 * np.sin(P[:, 1] * 9), .04 * np.sin(P[:, 0] * 11), .05 * np.sin(P[:, 0] * 8 + P[:, 1] * 7)], 1)); g.tube([(0, -3.55, 1.02), (0, -3.95, .55), (.2, -4.5, .02), (.9, -5.2, -.02)], .014, 5, 'concrete', False)
