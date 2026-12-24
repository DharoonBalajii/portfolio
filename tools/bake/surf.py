# Smooth trimmed surfaces for the car, plus small helpers for hard-surface parts.
# Car space: x to the right, l forward, h up. Blender space is (x, -l, h).
import numpy as np, math

def basis(n, t):
    """Clamped uniform cubic B-spline basis, one row per parameter value."""
    t = np.clip(np.asarray(t, float).ravel(), 0, 1 - 1e-9)
    k = 3; knots = np.concatenate([np.zeros(k), np.linspace(0, 1, n - k + 1), np.ones(k)])
    N = np.zeros((len(t), n + k)); s = np.searchsorted(knots, t, side='right') - 1
    N[np.arange(len(t)), s] = 1
    for d in range(1, k + 1):
        M = np.zeros_like(N)
        for i in range(n + k - d):
            a = knots[i + d] - knots[i]; b = knots[i + d + 1] - knots[i + 1]
            if a > 0: M[:, i] += (t - knots[i]) / a * N[:, i]
            if b > 0: M[:, i] += (knots[i + d + 1] - t) / b * N[:, i + 1]
        N = M
    return N[:, :n]

def curve(keys):
    """Shape-preserving cubic through (position, value) pairs."""
    k = np.array(sorted(keys), float); x, y = k[:, 0], k[:, 1]
    h = np.diff(x); d = np.diff(y) / h; m = np.zeros(len(x))
    m[1:-1] = np.where(d[:-1] * d[1:] <= 0, 0, 3 * (h[:-1] + h[1:]) / ((2 * h[1:] + h[:-1]) / np.where(d[:-1] == 0, 1, d[:-1]) + (h[1:] + 2 * h[:-1]) / np.where(d[1:] == 0, 1, d[1:])))
    m[0], m[-1] = d[0], d[-1]
    def f(q):
        q = np.clip(np.asarray(q, float), x[0], x[-1]); i = np.clip(np.searchsorted(x, q, side='right') - 1, 0, len(h) - 1)
        t = (q - x[i]) / h[i]; H = h[i]
        return y[i] * (1 + 2 * t) * (1 - t) ** 2 + H * m[i] * t * (1 - t) ** 2 + y[i + 1] * t * t * (3 - 2 * t) + H * m[i + 1] * t * t * (t - 1)
    return f

def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

class Surf:
    """Tensor B-spline over a control net [row][station][xyz]."""
    def __init__(self, net): self.c = np.asarray(net, float); self.nv, self.nu = self.c.shape[:2]
    def at(self, uv):
        uv = np.asarray(uv, float); out = np.empty((len(uv), 3))
        for s in range(0, len(uv), 20000):
            q = uv[s:s + 20000]; out[s:s + 20000] = np.einsum('pi,pj,jik->pk', basis(self.nu, q[:, 0]), basis(self.nv, q[:, 1]), self.c, optimize=True)
        return out
    def normal(self, uv, e=1e-3):
        a = np.clip(uv + [e, 0], 0, 1); b = np.clip(uv - [e, 0], 0, 1); c = np.clip(uv + [0, e], 0, 1); d = np.clip(uv - [0, e], 0, 1)
        n = np.cross(self.at(a) - self.at(b), self.at(c) - self.at(d)); return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

class Patch:
    """A triangulated piece of a surface that can be cut by any function."""
    def __init__(self, surf, nu, nv, u=(0, 1), v=(0, 1), flip=False):
        self.s = surf; uu, vv = np.meshgrid(np.linspace(*u, nu), np.linspace(*v, nv), indexing='ij')
        self.uv = np.stack([uu.ravel(), vv.ravel()], 1); i = (np.arange(nu - 1)[:, None] * nv + np.arange(nv - 1)).ravel()
        self.t = np.concatenate([np.stack([i, i + nv, i + nv + 1], 1), np.stack([i, i + nv + 1, i + 1], 1)])
        self.flip = flip; self.edges = []; self.P = surf.at(self.uv)
    def copy(self):
        q = object.__new__(Patch); q.s, q.uv, q.t, q.flip, q.edges, q.P = self.s, self.uv, self.t, self.flip, [], self.P; return q
    def cut(self, f, keep=True):
        """Keep where f >= 0 and remember the new boundary."""
        val = f(self.P[:, 0], self.P[:, 1], self.P[:, 2]); val = np.where(np.abs(val) < 1e-7, 1e-7, val); inside = val > 0
        c = inside[self.t].sum(1); whole = self.t[c == 3]; mixed = self.t[(c > 0) & (c < 3)]
        if not len(mixed): self.t = whole; return self
        e = np.concatenate([mixed[:, [0, 1]], mixed[:, [1, 2]], mixed[:, [2, 0]]]); x = inside[e[:, 0]] != inside[e[:, 1]]
        key = np.sort(e[x], 1); uq, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
        w = val[uq[:, 0]] / (val[uq[:, 0]] - val[uq[:, 1]]); nuv = self.uv[uq[:, 0]] * (1 - w[:, None]) + self.uv[uq[:, 1]] * w[:, None]
        base = len(self.uv); self.uv = np.concatenate([self.uv, nuv]); self.P = np.concatenate([self.P, self.s.at(nuv)])
        look = {tuple(k): base + i for i, k in enumerate(uq)}; tris = []; bound = []
        for tr in mixed:
            ins = inside[tr]; k = [i for i in range(3) if ins[i]]
            if len(k) == 1:
                a, b, d = tr[k[0]], tr[(k[0] + 1) % 3], tr[(k[0] + 2) % 3]; p, q = look[tuple(sorted((a, b)))], look[tuple(sorted((a, d)))]
                tris.append((a, p, q)); bound.append((p, q))
            else:
                o = [i for i in range(3) if not ins[i]][0]; a, b, d = tr[o], tr[(o + 1) % 3], tr[(o + 2) % 3]
                p, q = look[tuple(sorted((a, b)))], look[tuple(sorted((a, d)))]; tris += [(p, b, d), (p, d, q)]; bound.append((q, p))
        self.t = np.concatenate([whole, np.array(tris)]); self.edges = [e for e in self.edges] + bound
        return self
    def mesh(self):
        used, inv = np.unique(self.t, return_inverse=True); P = self.P[used]; N = self.s.normal(self.uv[used]); t = inv.reshape(-1, 3)
        if self.flip: t = t[:, ::-1]; N = -N
        return P, N, t, self.uv[used]
    def flange(self, depth, along=None, inset=0.0, steps=1):
        """Fold the cut edges inwards so openings have real thickness."""
        live = set(map(tuple, np.sort(np.concatenate([self.t[:, [0, 1]], self.t[:, [1, 2]], self.t[:, [2, 0]]]), 1)))
        E = np.array([e for e in self.edges if tuple(sorted(e)) in live]).reshape(-1, 2).astype(int)
        if not len(E): return None
        used, inv = np.unique(E, return_inverse=True); E = inv.reshape(-1, 2); P = self.P[used]; N = self.s.normal(self.uv[used]) * (-1 if self.flip else 1)
        d = -N * depth if along is None else np.asarray(along, float) * depth
        Q = P + d; n = len(P); f = np.concatenate([np.stack([E[:, 0], E[:, 1], E[:, 1] + n], 1), np.stack([E[:, 0], E[:, 1] + n, E[:, 0] + n], 1)])
        if self.flip: f = f[:, ::-1]
        return np.concatenate([P, Q]), f

def sd_poly(px, py, pts, r=0.0):
    """Signed distance to a polygon, negative inside, corners rounded by r."""
    pts = np.asarray(pts, float); n = len(pts)
    if r:  # shrink then grow so the corners round off
        c = pts.mean(0); e = np.roll(pts, -1, 0) - pts; nr = np.stack([e[:, 1], -e[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1, keepdims=True)
        if np.sum((pts - c) * nr) < 0: nr = -nr
        q = []
        for i in range(n):
            a, b = nr[i - 1], nr[i]; m = np.array([a, b]); q.append(np.linalg.solve(m, [a @ pts[i] - r, b @ pts[i] - r]) if abs(np.linalg.det(m)) > 1e-3 else pts[i] - a * r)
        pts = np.array(q)
    d = np.full(px.shape, 1e9); s = np.ones(px.shape)
    for i in range(n):
        a, b = pts[i], pts[i - 1]; ex, ey = b - a; wx, wy = px - a[0], py - a[1]; t = np.clip((wx * ex + wy * ey) / max(ex * ex + ey * ey, 1e-18), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); c1, c2, c3 = py >= a[1], py < b[1], ex * wy > ey * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d) - r

def sd_line(px, py, pts):
    d = np.full(px.shape, 1e9); pts = np.asarray(pts, float)
    for a, b in zip(pts[:-1], pts[1:]):
        e = b - a; t = np.clip(((px - a[0]) * e[0] + (py - a[1]) * e[1]) / (e @ e), 0, 1); d = np.minimum(d, np.hypot(px - a[0] - e[0] * t, py - a[1] - e[1] * t))
    return d
