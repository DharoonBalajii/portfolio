# Small modelling helpers. Fronts face -y, z is up, x runs along the facade. Units are metres.
import bpy, bmesh, math, random
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
MATS = ['wall', 'trim', 'glass', 'frame', 'iron', 'concrete', 'cloth', 'sign', 'shutter', 'lamp', 'tile', 'steel', 'plant', 'dark', 'rubber', 'glow', 'plate', 'lens', 'tail', 'amber', 'tarp', 'net']
ID = {m: i for i, m in enumerate(MATS)}

class G:
    def __init__(s, lo=False): s.v, s.f, s.m, s.uv, s.lo = [], [], [], [], lo
    def add(s, V, F, m, uv=None, flat=True):
        b = len(s.v); s.v += [tuple(p) for p in V]
        for i, f in enumerate(F): s.f.append(tuple(b + k for k in f)); s.m.append(ID[m]); s.uv.append(uv[i] if uv else None)
        return s
    def hull(s, V, F, m, c=None):
        """faces of a convex solid, turned to face outwards"""
        c = c or [sum(p[k] for p in V) / len(V) for k in range(3)]; out = []
        for f in F:
            a, b, d = (Vector(V[f[i]]) for i in (0, 1, 2)); n = (b - a).cross(d - a); mid = sum((Vector(V[i]) for i in f), Vector()) / len(f)
            out.append(f if n.dot(mid - Vector(c)) >= 0 else tuple(reversed(f)))
        return s.add(V, out, m)
    def box(s, x0, x1, y0, y1, z0, z1, m, c=0, skip=''):
        if s.lo: c = 0
        if c <= 0:
            V = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; F = {'f': (0, 4, 5, 1), 'b': (6, 2, 3, 7), 'l': (2, 0, 1, 3), 'r': (4, 6, 7, 5), 't': (1, 5, 7, 3), 'd': (2, 6, 4, 0)}
            return s.add(V, [q for k, q in F.items() if k not in skip], m)
        c = min(c, (x1 - x0) * .45, (y1 - y0) * .45, (z1 - z0) * .45); V = []; ix = {}
        for i, x in enumerate((x0, x1)):
            for j, y in enumerate((y0, y1)):
                for k, z in enumerate((z0, z1)):
                    X, Y, Z = x + (c if i == 0 else -c), y + (c if j == 0 else -c), z + (c if k == 0 else -c)
                    for a, p in enumerate(((x, Y, Z), (X, y, Z), (X, Y, z))): ix[(i, j, k, a)] = len(V); V.append(p)
        F = []; R = (0, 1)
        for i in R: F.append([ix[(i, a, b, 0)] for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]); F.append([ix[(a, i, b, 1)] for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]); F.append([ix[(a, b, i, 2)] for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])
        for i in R:
            for j in R: F.append([ix[(i, j, 0, 0)], ix[(i, j, 0, 1)], ix[(i, j, 1, 1)], ix[(i, j, 1, 0)]]); F.append([ix[(i, 0, j, 0)], ix[(i, 0, j, 2)], ix[(i, 1, j, 2)], ix[(i, 1, j, 0)]]); F.append([ix[(0, i, j, 1)], ix[(0, i, j, 2)], ix[(1, i, j, 2)], ix[(1, i, j, 1)]])
        F += [[ix[(i, j, k, a)] for a in range(3)] for i in R for j in R for k in R]
        return s.hull(V, F, m)
    def prism(s, P, y0, y1, m, caps='fb'):
        """polygon in x,z (counter clockwise seen from the front) pushed from y0 back to y1"""
        n = len(P); V = [(x, y0, z) for x, z in P] + [(x, y1, z) for x, z in P]; F = [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        if 'f' in caps: F.append(tuple(range(n)))
        if 'b' in caps: F.append(tuple(reversed(range(n, 2 * n))))
        return s.add(V, F, m)
    def wall(s, outer, holes, y, m, back=None, cell=.62):
        """flat wall with openings, diced so the light baked into its corners stays local"""
        bm = bmesh.new(); loops = [[Vector((x, z, 0)) for x, z in L] for L in [outer] + holes]; tris = tessellate_polygon(loops); pts = [p for L in loops for p in L]; vs = [bm.verts.new((p.x, y, p.y)) for p in pts]
        for t in tris:
            a, b, c = (pts[i] for i in t); cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
            if abs(cr) < 1e-7: continue
            try: bm.faces.new([vs[i] for i in (t if cr > 0 else reversed(t))])
            except ValueError: pass
        bmesh.ops.dissolve_limit(bm, angle_limit=.001, verts=bm.verts[:], edges=bm.edges[:])
        if not s.lo:
            xs, zs = [p[0] for p in outer], [p[1] for p in outer]
            for k, lo, hi in ((0, min(xs), max(xs)), (2, min(zs), max(zs))):
                n = max(1, round((hi - lo) / cell))
                for i in range(1, n):
                    co = [0, 0, 0]; no = [0, 0, 0]; co[k] = lo + (hi - lo) * i / n; no[k] = 1; bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        bm.verts.index_update(); s.add([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], m); bm.free()
        if back is not None: s.add([(x, back, z) for x, z in outer], [tuple(reversed(range(len(outer))))], 'concrete')
        return s
    def reveal(s, L, y0, y1, m, closed=True):
        n = len(L); V = [(x, y0, z) for x, z in L] + [(x, y1, z) for x, z in L]; return s.add(V, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n if closed else n - 1)], m)
    def sweep(s, prof, path, y, m, closed=False, ends=True):
        """moulding: prof = [(out, up)] runs bottom to top, path in x,z; 'up' points left of travel"""
        n = len(path); k = len(prof); V = []
        for i in range(n):
            a = path[(i - 1) % n] if closed or i else path[0]; b = path[i]; c = path[(i + 1) % n] if closed or i < n - 1 else path[-1]
            def nrm(p, q): l = math.hypot(q[0] - p[0], q[1] - p[1]) or 1; return (-(q[1] - p[1]) / l, (q[0] - p[0]) / l)
            n1 = nrm(a, b) if a != b else nrm(b, c); n2 = nrm(b, c) if b != c else n1; mx, mz = n1[0] + n2[0], n1[1] + n2[1]; l = max(.35, (mx * n1[0] + mz * n1[1])); mx, mz = mx / l, mz / l
            V += [(b[0] + mx * u, y - o, b[1] + mz * u) for o, u in prof]
        F = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1) for i in range(n if closed else n - 1) for j in range(k - 1)]
        if ends and not closed: F += [tuple(reversed(range(k))), tuple((n - 1) * k + j for j in range(k))]
        return s.add(V, F, m)
    def lathe(s, prof, x, y, seg, m, sq=False, z=0):
        if s.lo: seg = max(4, seg // 2)
        V = [(x + r * math.cos((j + (.5 if sq else 0)) / seg * math.tau), y + r * math.sin((j + (.5 if sq else 0)) / seg * math.tau), z + h) for r, h in prof for j in range(seg)]; k = len(prof)
        F = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(k - 1) for j in range(seg)]
        if prof[0][0] > .004: F.append(tuple(reversed(range(seg))))
        if prof[-1][0] > .004: F.append(tuple((k - 1) * seg + j for j in range(seg)))
        return s.add(V, F, m)
    def tube(s, P, r, seg, m, caps=True, flat=1.0):
        if s.lo: seg = 3
        V = []; n = len(P); P = [Vector(p) for p in P]; up = Vector((0, 0, 1)) if abs((P[1] - P[0]).normalized().z) < .9 else Vector((0, 1, 0))
        for i in range(n):
            t = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); a = t.cross(up).normalized(); b = t.cross(a).normalized(); R = r[i] if isinstance(r, (list, tuple)) else r
            V += [tuple(P[i] + a * (R * math.cos(j / seg * math.tau)) + b * (R * flat * math.sin(j / seg * math.tau))) for j in range(seg)]
        F = [(i * seg + j, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg, i * seg + (j + 1) % seg) for i in range(n - 1) for j in range(seg)]
        if caps: F += [tuple(range(seg)), tuple(reversed([(n - 1) * seg + j for j in range(seg)]))]
        return s.add(V, F, m)
    def quad(s, a, b, c, d, m, uv=False): return s.add([a, b, c, d], [(0, 1, 2, 3)], m, [((0, 0), (1, 0), (1, 1), (0, 1))] if uv else None)
    def sphere(s, x, y, z, r, m, seg=12, sq=(1, 1, 1)):
        if s.lo: seg = max(6, seg // 2)
        k = seg // 2; V = [(x + r * sq[0] * math.sin(i / k * math.pi) * math.cos(j / seg * math.tau), y + r * sq[1] * math.sin(i / k * math.pi) * math.sin(j / seg * math.tau), z - r * sq[2] * math.cos(i / k * math.pi)) for i in range(k + 1) for j in range(seg)]
        return s.add(V, [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(k) for j in range(seg)], m)
    def merge(s, o, dx=0, dy=0, dz=0, rot=0, sc=1, mir=False):
        c, n = math.cos(rot), math.sin(rot); b = len(s.v); q = -1 if mir else 1
        s.v += [((x * q * c - y * n) * sc + dx, (x * q * n + y * c) * sc + dy, z * sc + dz) for x, y, z in o.v]; s.f += [tuple(b + i for i in (reversed(f) if mir else f)) for f in o.f]; s.m += o.m; s.uv += [tuple(reversed(u)) if (u and mir) else u for u in o.uv]; return s
    def obj(s, name, smooth=38, pieces=None, seed=1):
        """pieces = (columns, rows, x0, x1, z0, z1): chunk number per face for the collapse"""
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); bm = bmesh.new(); bm.from_mesh(me); lay = bm.faces.layers.int.new('mat'); uv = bm.loops.layers.uv.new('uv'); bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f[lay] = s.m[f.index]; f.smooth = True; u = s.uv[f.index]
            if u:
                for l, w in zip(f.loops, u): l[uv].uv = w
        if not s.lo:   # long edges get cut up so light baked at buried ends does not smear along them
            for cuts in (1, 2, 3, 4, 5, 6, 8, 10):
                es = [e for e in bm.edges if round(e.calc_length() / .62) - 1 == cuts and not any(len(f.verts) > 4 for f in e.link_faces)]
                if es: bmesh.ops.subdivide_edges(bm, edges=es, cuts=cuts, use_grid_fill=True)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        if pieces:
            cx, cz, x0, x1, z0, z1 = pieces; lp = bm.verts.layers.float_vector.new('piece'); r = random.Random(seed); ph = [r.random() * 6 for _ in range(4)]; pid = {}
            for f in bm.faces:
                c = f.calc_center_median(); X, Z = (c.x - x0) / (x1 - x0), (c.z - z0) / (z1 - z0); X += .07 * math.sin(Z * 7 + ph[0]); Z += .09 * math.sin(X * 6 + ph[1]); pid[f] = min(cx - 1, max(0, int(X * cx))) + cx * min(cz - 1, max(0, int(Z * cz)))
            es = [e for e in bm.edges if len({pid[f] for f in e.link_faces}) > 1]; bmesh.ops.split_edges(bm, edges=es)
            for f in bm.faces:
                for v in f.verts: v[lp].x = pid[f] / 255
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5) if not pieces else None
        bm.to_mesh(me); bm.free(); me.set_sharp_from_angle(angle=math.radians(smooth))
        q = me.attributes.new('ab', 'FLOAT2', 'POINT'); p = me.attributes.get('piece')
        if p:
            for i, d in enumerate(p.data): q.data[i].vector = (d.vector[0], 0)
            me.attributes.remove(p)
        if getattr(s, 'nrm', None):   # surfaces that know their true normal keep it, whatever triangles they were cut into
            import numpy as np
            look = {}
            for P, N in s.nrm:
                for p, n in zip(np.round(P * 5000).astype(int).tolist(), N): look.setdefault(tuple(p), []).append(n)
            co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); keys = np.round(co.reshape(-1, 3) * 5000).astype(int).tolist(); no = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3).copy()
            for f in me.polygons:
                fn = np.array(f.normal)
                for i in f.loop_indices:
                    c = look.get(tuple(keys[me.loops[i].vertex_index]))
                    if c: n = max(c, key=lambda q: q @ fn); no[i] = n if n @ fn > .55 else no[i]
            me.normals_split_custom_set(no.tolist())
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def rect(x0, x1, z0, z1): return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
def arch(w, z0, zs, seg=12, rise=1.0, x=0):
    """opening w wide from z0, springing at zs; rise 1 = round, less = segmental"""
    r = w / 2; return [(x - r, z0), (x + r, z0)] + [(x + r * math.cos(i / seg * math.pi), zs + r * rise * math.sin(i / seg * math.pi)) for i in range(seg + 1)]
def arc(w, zs, seg=12, rise=1.0, x=0, extra=0): r = w / 2 + extra; return [(x + r * math.cos(i / seg * math.pi), zs + (r * rise if rise == 1 else w / 2 * rise + extra) * math.sin(i / seg * math.pi)) for i in range(seg + 1)]
