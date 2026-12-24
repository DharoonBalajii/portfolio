# The car, drawn from scratch. Blender -b --factory-startup --python car.py -- preview|export <outdir> [views]
import bpy, sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from surf import *
mode, out = sys.argv[sys.argv.index('--') + 1:][:2]; views = sys.argv[sys.argv.index('--') + 3:]
os.makedirs(out, exist_ok=True)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
MATS = ['paint', 'carbon', 'black', 'glass', 'rim', 'tyre', 'disc', 'caliper', 'tail', 'lamp', 'metal', 'mesh', 'pearl', 'inner']
FL, RL, FR, RR = 1.38, -1.32, 0.345, 0.365          # axles and wheel radii
groups = {}
LO = os.environ.get('LOD') == 'lo'

# ---------------------------------------------------------------- mesh plumbing
def add(P, t, mat, N=None, grp='body', mirror=True, uv=None, sharp=35, bevel=0):
    P = np.asarray(P, float); t = np.asarray(t, int)
    for s in ((1, -1) if mirror else (1,)):
        Q = P * [s, 1, 1]; T = t if s == 1 else t[:, ::-1]
        me = bpy.data.meshes.new(mat); me.from_pydata((Q * [-1, -1, 1]).tolist(), [], T.tolist()); me.update()
        l = me.uv_layers.new(name='uv'); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
        w = uv if uv is not None else np.stack([P[:, 1], P[:, 0] + P[:, 2]], 1); l.data.foreach_set('uv', np.asarray(w, float)[vi].ravel())
        for p in me.polygons: p.use_smooth = True
        if N is not None: me.normals_split_custom_set_from_vertices((N * [s, 1, 1] * [-1, -1, 1]).tolist())
        else: me.set_sharp_from_angle(angle=math.radians(sharp))
        o = bpy.data.objects.new(mat, me); bpy.context.scene.collection.objects.link(o); me.materials.append(M[mat]); o['m'] = MATS.index(mat); groups.setdefault(grp, []).append(o)
        if bevel:
            b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = 0.6; b.harden_normals = True
def patch(p, mat, **k): P, N, t, uv = p.mesh(); add(P, t, mat, N=N, uv=uv, **k)
def flange(p, depth, mat, **k):
    f = p.flange(depth, k.pop('along', None))
    if f: add(f[0], f[1], mat, **k)
def quads(n, m, wrap=False):
    i = np.arange(n - 1)[:, None] * m + (np.arange(m) if wrap else np.arange(m - 1)); i = i.ravel(); j = i + 1 if not wrap else (i // m) * m + (i + 1) % m
    return np.concatenate([np.stack([i, i + m, j + m], 1), np.stack([i, j + m, j], 1)])
def loft(sections, caps=True):
    """Join closed loops with equal point counts."""
    S = np.asarray(sections, float); n, m = S.shape[:2]; t = quads(n, m, True); P = S.reshape(-1, 3)
    if caps:
        a = np.array([[0, i, i + 1] for i in range(1, m - 1)]); t = np.concatenate([t, a[:, ::-1] * 1, a + (n - 1) * m])
    c = P.mean(0); v = np.sum(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]) * (P[t].mean(1) - c), 1).sum()
    return P, (t if v > 0 else t[:, ::-1])
def box(x0, x1, l0, l1, h0, h1):
    return loft([[(x, l0, h0), (x, l1, h0), (x, l1, h1), (x, l0, h1)] for x in (x0, x1)])
def plate(poly, axis, a, b):
    """Extrude an outline; axis names the thin direction."""
    f = {'x': lambda p, z: (z, p[0], p[1]), 'l': lambda p, z: (p[0], z, p[1]), 'h': lambda p, z: (p[0], p[1], z)}[axis]
    return loft([[f(p, z) for p in poly] for z in (a, b)])
def revolve(prof, segs, x0=0.0, mod=None):
    """Turn (x, r) points around the wheel axis."""
    p = np.asarray(prof, float); a = np.arange(segs) / segs * math.tau; r = p[:, 1][:, None] * np.ones(segs); x = p[:, 0][:, None] * np.ones(segs)
    if mod is not None: r = mod(x, r, a)
    P = np.stack([x + x0, r * np.cos(a), r * np.sin(a)], 2).reshape(-1, 3); return P, quads(len(p), segs, True)[:, ::-1]
def tube(path, rad, segs=10):
    p = np.asarray(path, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); up = np.array([0.13, 0.31, 0.94]); s = []
    for q, e in zip(p, d):
        a = np.cross(e, up); a /= np.linalg.norm(a); b = np.cross(e, a); s.append([q + rad * (math.cos(k) * a + math.sin(k) * b) for k in np.arange(segs) / segs * math.tau])
    return loft(s)
def ball(c, r, n=12):
    a = np.linspace(0, math.pi, n); P, t = revolve([(-math.cos(k) * r, max(1e-4, math.sin(k) * r)) for k in a], n * 2); return P + c, t

# ---------------------------------------------------------------- materials, only for previews
M = {}
def material(name, col, rough, metal=0, coat=0, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value, b.inputs['Coat Weight'].default_value = rough, metal, coat
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    M[name] = m
for a in (('paint', (0.62, 0.70, 0.71), 0.32, 0.55, 1), ('carbon', (0.02, 0.022, 0.025), 0.35, 0, 0.6), ('black', (0.012, 0.012, 0.013), 0.6), ('glass', (0.006, 0.008, 0.01), 0.03, 0, 1),
          ('rim', (0.33, 0.33, 0.35), 0.25, 1), ('tyre', (0.018, 0.018, 0.018), 0.8), ('disc', (0.35, 0.34, 0.33), 0.35, 1), ('caliper', (0.75, 0.09, 0.03), 0.3, 0, 1), ('tail', (1, 0.05, 0.02), 0.3, 0, 0, 9),
          ('lamp', (0.9, 0.95, 1), 0.2, 0, 0, 7), ('metal', (0.55, 0.45, 0.38), 0.22, 1), ('mesh', (0.02, 0.02, 0.02), 0.5, 0.5), ('pearl', (0.95, 0.9, 0.88), 0.12, 0.1, 1, 0.6), ('inner', (0.03, 0.03, 0.032), 0.8)): material(*a)

# ---------------------------------------------------------------- body side and top
L = [-2.28, -1.90, -1.32, -0.75, -0.10, 0.55, 1.00, 1.38, 1.80, 2.15, 2.30]
X = [[.800, .880, .900, .895, .868, .862, .890, .895, .860, .740, .640],
     [.872, .950, .985, .930, .880, .872, .920, .960, .915, .790, .690],
     [.905, .985, 1.008, .900, .826, .822, .905, .982, .945, .825, .722],
     [.925, 1.000, 1.022, .910, .846, .848, .920, .990, .955, .838, .735],
     [.930, 1.000, 1.024, .962, .926, .918, .948, .990, .948, .832, .730],
     [.915, .980, 1.000, .952, .916, .905, .930, .965, .920, .800, .700],
     [.850, .905, .925, .880, .845, .835, .850, .878, .835, .720, .620],
     [.720, .760, .780, .755, .730, .720, .720, .725, .690, .600, .515],
     [.560, .590, .610, .600, .590, .585, .570, .540, .515, .455, .390],
     [.360, .385, .400, .400, .395, .390, .375, .345, .330, .295, .255],
     [.170, .180, .190, .190, .190, .190, .180, .165, .160, .145, .125], [0] * 11]
H = [[.330, .240, .150, .135, .120, .118, .118, .120, .125, .150, .165],
     [.420, .345, .270, .255, .235, .225, .230, .245, .235, .222, .225],
     [.520, .470, .430, .410, .385, .365, .365, .400, .365, .305, .292],
     [.610, .600, .585, .560, .530, .505, .505, .535, .478, .368, .330],
     [.692, .708, .712, .672, .632, .622, .636, .662, .580, .436, .376],
     [.760, .796, .812, .748, .694, .684, .708, .752, .654, .486, .408],
     [.812, .856, .884, .802, .736, .728, .764, .816, .706, .522, .432],
     [.834, .866, .894, .826, .764, .756, .782, .802, .694, .530, .446],
     [.838, .852, .868, .826, .782, .774, .774, .736, .646, .520, .452],
     [.836, .846, .856, .826, .796, .792, .774, .688, .606, .508, .452],
     [.834, .844, .852, .828, .806, .802, .776, .674, .592, .502, .452],
     [.834, .844, .852, .828, .808, .804, .776, .674, .592, .502, .452]]
stations = np.linspace(-2.28, 2.30, 30)
def bend(x, l):
    """Round the nose and tail in plan view."""
    return l - 0.40 * (np.abs(x) / 0.9) ** 2.4 * smooth(1.35, 2.3, l) + 0.24 * (np.abs(x) / 0.95) ** 3 * smooth(-1.55, -2.28, l)
net = []
for xr, hr in zip(X, H):
    x, h = curve(list(zip(L, xr)))(stations), curve(list(zip(L, hr)))(stations); net.append(np.stack([x, bend(x, stations), h], 1))
shell = Surf(net)
P0 = Patch(shell, *((96, 44) if LO else (250, 112)))
circle = lambda c, r, hh: lambda x, l, h: np.where(x > 0.55, np.hypot(l - c, h - hh) - r, 1.0)
side = lambda x: x > 0.60
arches = [(FL, 0.402, FR + 0.012), (RL, 0.424, RR + 0.012)]
for c, r, hh in arches: P0.cut(circle(c, r, hh))
flange(P0, 0.055, 'paint', along=(-1, 0, 0)); P0.edges = []
# openings: vent behind the front wheel, intake ahead of the rear wheel
vent = [(0.98, .20), (0.93, .56), (0.80, .585), (0.44, .44), (0.40, .36), (0.62, .20)]
intake = [(-0.40, .515), (-0.80, .655), (-0.915, .60), (-0.915, .30), (-0.78, .235), (-0.50, .36)]
for poly, r in ((vent, .035), (intake, .045)):
    P0.cut(lambda x, l, h: np.where(side(x) & (h < .70), sd_poly(l, h, poly, r), 1.0))
    flange(P0, 0.17, 'black', along=(-0.86, -0.45, 0) if poly is vent else (-0.80, -0.60, 0)); P0.edges = []
# headlight glass sits flush, cooling slots over the wheel, duct in the hood
lamp = [(.585, 1.93), (.665, 1.80), (.800, 1.42), (.815, 1.47), (.768, 1.74), (.690, 1.90), (.610, 1.985)]
top = lambda h, l: h > 0.40 + 0.10 * smooth(2.3, 1.4, l)
fl = lambda x, l, h: np.where((l > 1.2) & top(h, l), sd_poly(x, l, lamp, .012), 1.0)
Lp = P0.copy().cut(lambda x, l, h: -fl(x, l, h) - .004); patch(Lp, 'glass'); P0.cut(fl); flange(P0, .014, 'black'); P0.edges = []
for k in range(6):
    c = 1.115 + k * .062; w = .5 - .055 * abs(k - 2.2)
    P0.cut(lambda x, l, h: np.where((l > .9) & (l < 1.7) & (h > .6), sd_poly(x, l, [(.80 - w * .30, c - .012), (.80 - w * .30, c + .012), (.80, c + .030), (.80, c + .006)], .003), 1.0))
flange(P0, .035, 'black'); P0.edges = []
duct = [(0, 1.30), (.265, 1.27), (.335, 1.47), (.20, 1.585), (0, 1.61)]
P0.cut(lambda x, l, h: np.where((l > 1.1) & (l < 1.8) & (h > .5), sd_poly(np.abs(x) + 0, l, [(-.2, 1.30)] + duct[1:4] + [(-.2, 1.61)], .03), 1.0)); flange(P0, .10, 'black', along=(0, -.75, -.66)); P0.edges = []
# door handle: a slot under the shoulder line
handle = [(-.12, .640), (-.27, .662), (-.285, .645), (-.13, .618)]
P0.cut(lambda x, l, h: np.where(side(x) & (h < .72), sd_poly(l, h, handle, .008), 1.0)); flange(P0, .022, 'black'); P0.edges = []
# shut lines
door = [(.79, .640), (.90, .40), (.84, .185), (-.30, .175), (-.38, .33), (-.46, .60), (-.42, .86), (.70, .86)]
gap = lambda d, w=.0032: np.abs(d) - w
def split(pieces, sd, w=.0032):
    """Divide every piece along a closed outline, leaving a real gap between the halves."""
    res = []
    for p in pieces:
        for s in (1, -1):
            q = p.copy().cut(lambda x, l, h: s * sd(x, l, h) - w)
            if len(q.t): res.append((q, q.edges))
    for q, e in res: q.edges = e; flange(q, .014, 'black'); q.edges = []
    return [q for q, _ in res]
hood = [(-.3, 1.06), (.42, 1.04), (.56, 1.20), (.575, 1.70), (.50, 2.00), (.30, 2.11), (-.3, 2.135)]
clam = [(-.3, -1.04), (.74, -1.05), (.60, -1.30), (.56, -1.75), (.62, -2.6), (-.3, -2.6)]
panels = split([P0], lambda x, l, h: np.where(side(x) & (h < .80), sd_poly(l, h, door, .03), 1.0))
panels = split(panels, lambda x, l, h: np.where((l > .9) & (h > .43), sd_poly(x, l, hood, .02), 1.0))
panels = split(panels, lambda x, l, h: np.where((l < -.9) & (h > .70), sd_poly(x, l, clam, .02), 1.0))
panels = split(panels, lambda x, l, h: np.where(side(x) & (h > .60), np.hypot(l + .625, h - .735) - .052, 1.0), .0024)      # fuel cap
for p in panels: patch(p, 'paint')

# what sits in the openings: blades in the vent, a grille and two blades in the intake
_g = shell.at(np.stack(np.meshgrid(np.linspace(0, 1, 420), np.linspace(0, .62, 260), indexing='ij'), -1).reshape(-1, 2)); _g = _g[_g[:, 0] > .5]
def skin(l, h):
    """How far out the side is at this place: a plane through the nearest points, so parts laid along it do not step."""
    q = _g[np.argpartition((_g[:, 1] - l) ** 2 + (_g[:, 2] - h) ** 2, 14)[:14]]; q = q[q[:, 0] > q[:, 0].max() - .12]; c = np.linalg.lstsq(np.stack([np.ones(len(q)), q[:, 1] - l, q[:, 2] - h], 1), q[:, 0], rcond=None)[0]; return float(np.clip(c[0], q[:, 0].min() - .01, q[:, 0].max() + .01))
mix = lambda a, b, t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
def slat(a, b, d0, d1, sweep, th, mat='carbon', n=9):
    """A blade from a to b (along, up), standing in the opening between depths d0 and d1 and leaning back by sweep."""
    e = np.array(b, float) - a; e /= np.linalg.norm(e); q = np.array([-e[1], e[0]]) * th; S = []
    for t in np.linspace(0, 1, n):
        l, h = mix(a, b, t); x = skin(l, h); S.append([(x - d0, l + q[0], h + q[1]), (x - d0 + .004, l, h), (x - d0, l - q[0], h - q[1]), (x - d1, l - sweep[0] - q[0], h + sweep[1] - q[1]), (x - d1, l - sweep[0] + q[0], h + sweep[1] + q[1])])
    add(*loft(S), mat, sharp=30)
for t in (.16, .37, .58, .79): slat(mix((.625, .19), (.985, .19), t), mix((.40, .40), (.90, .595), t), .012, .095, (.055, 0), .0045)
for t in (.34, .67): slat(mix((-.50, .33), (-.80, .20), 0)[:1] + (.24 + .37 * t,), (-.90, .27 + .37 * t), .014, .085, (.0, .012), .0045)
ls_, hs_ = np.linspace(-.892, -.38, 22), np.linspace(.21, .69, 16); add(np.array([(skin(l, h) - .088, l, h) for l in ls_ for h in hs_]), quads(22, 16), 'mesh', uv=np.array([(l, h) for l in ls_ for h in hs_]))

# wheel wells
for c, r, hh in arches:
    a = np.linspace(-0.45, math.pi + 0.45, 40); S = [[(x, c + (r + .012) * math.cos(k), hh + (r + .012) * math.sin(k)) for k in a] for x in (.52, .75, .925 if c > 0 else .955)]
    add(np.array(S).reshape(-1, 3), quads(3, 40)[:, ::1], 'inner'); d = [(.52, c + (r + .012) * math.cos(k), hh + (r + .012) * math.sin(k)) for k in a]
    add(np.array(d + [(.52, c, hh)]), [[i, i + 1, 40] for i in range(39)], 'inner')

add(*box(-.66, .66, -.86, .93, .13, .735), 'inner', mirror=False); add(*box(.60, .80, -.97, -.90, .16, .72), 'inner'); add(*box(.60, .80, .93, .98, .16, .62), 'inner')
# ---------------------------------------------------------------- nose
uv = lambda u, v: np.stack(np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)), -1).reshape(-1, 2)
vtop = np.linspace(1, 0.418, 40); vside = np.linspace(0.418, 0, 26)
T = shell.at(uv(1.0, vtop)); Rr = shell.at(uv(1.0, vside))
def coons(T, B, Lf, Rt, nv):
    n, m = len(T), len(Lf); u = np.linspace(0, 1, n)[:, None, None]; v = np.linspace(0, 1, m)[None, :, None]
    P = (1 - v) * T[:, None] + v * B[:, None] + (1 - u) * Lf[None] + u * Rt[None]
    return P - ((1 - u) * (1 - v) * T[0] + u * (1 - v) * T[-1] + (1 - u) * v * B[0] + u * v * B[-1])
bot = np.array([0, 2.335, .150]); k = np.linspace(0, 1, 40)[:, None]
B_ = np.stack([Rr[-1][0] * k[:, 0], bend(Rr[-1][0] * k[:, 0], 2.335) + (Rr[-1][1] - bend(Rr[-1][0], 2.335)) * k[:, 0] ** 2, bot[2] + (Rr[-1][2] - bot[2]) * k[:, 0] ** 2], 1)
v = np.linspace(0, 1, 26)[:, None]; Lf = T[0] * (1 - v) + bot * v + np.array([0, .035, 0]) * np.sin(math.pi * v)
C = coons(T, B_, Lf, Rr, 26)
class Grid(Surf):
    def __init__(self, G): Surf.__init__(self, np.transpose(G, (1, 0, 2)))
nose = Patch(Grid(C[::3, ::2]), *((60, 28) if LO else (150, 70)))
mouth = [(0, .172), (.350, .172), (.420, .198), (.372, .330), (.318, .372), (0, .392)]
fang = [(.468, .176), (.640, .200), (.672, .285), (.650, .335), (.505, .345), (.440, .270)]
full = lambda p: [(-.3, p[0][1])] + p[1:-1] + [(-.3, p[-1][1])]
nose.cut(lambda x, l, h: sd_poly(x, h, full(mouth), .022)); nose.cut(lambda x, l, h: sd_poly(x, h, fang, .022))
patch(nose, 'paint'); flange(nose, .13, 'black', along=(0, -1, 0))
add(np.array([(x, 2.16 - .35 * x * x, h) for x in np.linspace(0, .70, 14) for h in np.linspace(.16, .44, 8)]), quads(14, 8), 'mesh', uv=np.array([(x, h) for x in np.linspace(0, .70, 14) for h in np.linspace(.16, .44, 8)]))
for h, d in ((.225, 0), (.278, -.010), (.331, -.022)):       # vanes in the mouth
    xs = np.linspace(0, .37 - (h - .2) * .33, 14); S = [[(x, l0 + d - .33 * x * x, h + dh) for l0, dh in ((2.31, .000), (2.30, .008), (2.235, .012), (2.235, .002))] for x in xs]; add(*loft(S), 'carbon', sharp=30)
for x in (.13, .255): add(*plate([(2.285 - .33 * x * x, .185), (2.20, .185), (2.20, .375), (2.265 - .33 * x * x, .378)], 'x', x, x + .007), 'carbon')
add(*tube([(.60 - i * .010, 2.05 + i * .006, .215 + i * .0185) for i in range(7)], .008), 'lamp')
# struts that hold the splitter, and winglets on the corners of the nose
for x in (.215, .455): add(*tube([(x, 2.315 - .33 * x * x, .178), (x, 2.350 - .33 * x * x, .150), (x, 2.385 - .33 * x * x, .120)], .0055, 8), 'metal')
for h0, l0, l1, w_ in ((.262, 2.065, 1.845, .052), (.352, 2.000, 1.835, .040)):
    S = []; k_ = np.linspace(0, 1, 40); line_ = np.polyfit(k_, [skin(l0 + (l1 - l0) * t, h0 + .070 * t ** 1.4) for t in k_], 4)
    for t in np.linspace(0, 1, 26):
        l = l0 + (l1 - l0) * t; h = h0 + .070 * t ** 1.4; x = float(np.polyval(line_, t)); w = w_ * math.sin(math.pi * min(1, .12 + t * .80)) ** .7; S.append([(x - .020, l, h - .003), (x + w, l - .012, h + .006), (x + w + .003, l - .012, h + .013), (x + w - .002, l - .012, h + .013), (x - .020, l, h + .004)])
    add(*loft(S), 'carbon', sharp=30)
# splitter with end fences
xs = np.linspace(0, .905, 34); edge = lambda x: bend(x, 2.335) + .075 - .16 * smooth(.62, .905, x) + .012 * math.cos(x * 9)
S = [[(x, edge(x), .108), (x, edge(x) - .012, .118), (x, 1.62, .124), (x, 1.62, .104)] for x in xs]; add(*loft(S), 'carbon', sharp=30)
for x, a, b in ((.835, 2.02, .085), (.897, 1.98, .125)): add(*plate([(a, .118), (1.66, .118), (1.66, .118 + b * .6), (1.74, .118 + b), (a - .05, .118 + b * .45)], 'x', x, x + .008), 'carbon', bevel=.002)
add(*plate([(.60, .30), (.66, .345), (.71, .335), (.70, .20), (.63, .19)], 'l', 1.99, 2.0), 'black')

# ---------------------------------------------------------------- tail
Ts, Rs = shell.at(uv(0.0, vtop)), shell.at(uv(0.0, vside))
lip = Ts.copy(); lipd = lip + np.stack([np.zeros(40), -.055 - .02 * (1 - (lip[:, 0] / .93) ** 2), .020 + .022 * (1 - (lip[:, 0] / .93) ** 2)], 1)     # ducktail
under = lipd + [0, .012, -.018]; back = Ts + [0, .035, -.030]
add(np.concatenate([Ts - [0, -.03, .0008], Ts, lipd]), quads(3, 40)[:, ::-1], 'paint'); add(np.concatenate([lipd, under, back]), quads(3, 40)[:, ::-1], 'carbon')
c = np.concatenate([Ts, Rs[1:]]); ctr = np.array([0, 0, .60]); inset = lambda s, d: (c - ctr) * [s, 1, s] + ctr + [0, d, 0]
rim = np.stack([c, inset(.985, -.012), inset(.965, .004), inset(.955, .115)]); add(rim.reshape(-1, 3), quads(4, len(c))[:, ::-1], 'carbon', sharp=50)
face = inset(.957, .115); mid = face * [0, 1, 0] + [0, -.012, 0]; mid[:, 2] = np.clip(face[:, 2], .30, .83); add(np.concatenate([face, face * [.5, 1, 1] + mid * [0, 0, 0] + [0, -.006, 0], mid]), quads(3, len(c))[:, ::-1], 'black', sharp=60)
def rear(x, h, d=0): return -2.28 + .24 * (abs(x) / .95) ** 3 + d
# light blade that hooks down at the ends, over a string of pearls
def blade(path, w, dep, mat, z=0):
    p = np.array(path); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.stack([-d[:, 1], d[:, 0]], 1); S = []
    for q, e in zip(p, n):
        a, b = q + e * w / 2, q - e * w / 2; S.append([(a[0], rear(a[0], a[1], z), a[1]), (b[0], rear(b[0], b[1], z), b[1]), (b[0], rear(b[0], b[1], z + dep), b[1]), (a[0], rear(a[0], a[1], z + dep), a[1])])
    return loft(S)
xs = np.linspace(.0, 1, 40); up = [(.075 + .775 * t, .742 + .018 * math.sin(t * math.pi) - .045 * t ** 3) for t in xs]; hook = [(.85 + .024 * math.sin(t * math.pi / 2), .697 - .125 * t) for t in np.linspace(.06, 1, 14)]
add(*blade(up + hook, .013, .05, 'tail', -.004), 'tail'); add(*blade([(x, h - .046 + .012 * i / 40) for i, (x, h) in enumerate(up[4:37])], .008, .05, 'tail', .004), 'tail')
add(*blade([(x, h - .023 + .006 * i / 40) for i, (x, h) in enumerate(up)], .078, .06, 'black', .022), 'glass')
for i in range(9):
    t = i / 8; x = .15 + .60 * t; h = .655 - .030 * math.sin(math.pi * t); add(*(lambda b: (b[0], b[1]))(ball(np.array([x, rear(x, h, .035), h]), .0115 + .0035 * math.sin(math.pi * t), 8)), 'pearl')
add(*ball(np.array([0, rear(0, 0, .012), .742]), .021, 12), 'pearl', mirror=False); P, t = revolve([(-.006, .024), (.008, .026), (.008, .034), (-.006, .034), (-.006, .024)], 32); add(np.stack([P[:, 1], P[:, 0] + rear(0, 0, .012), P[:, 2] + .742], 1), t[:, ::-1], 'metal', mirror=False)
# mesh panel, exhausts, plate
G = [(x, rear(x, h, .075 - .05 * smooth(.60, .44, h)), h) for x in np.linspace(0, .80, 20) for h in np.linspace(.43, .635, 8)]; add(np.array(G), quads(20, 8)[:, ::-1], 'mesh', uv=np.array(G)[:, [0, 2]])
for r0, d0, m_ in ((.066, -.075, 'metal'),):
    prof = [(d0, r0 - .010), (d0 - .004, r0 - .004), (d0, r0), (.10, r0 + .004), (.12, r0 - .012), (d0 + .03, r0 - .012), (d0, r0 - .010)]
    P, t = revolve(prof, 40); Q = np.stack([P[:, 1] + .098, P[:, 0] - 2.25, P[:, 2] + .515], 1); add(Q, t[:, ::-1], m_, sharp=40)
    P, t = revolve([(.05, 1e-4), (.05, r0 - .01)], 32); add(np.stack([P[:, 1] + .098, P[:, 0] - 2.25, P[:, 2] + .515], 1), t[:, ::-1], 'inner')
add(*plate([(-.13, .368), (.13, .368), (.13, .412), (-.13, .412)], 'l', -2.292, -2.282), 'black', mirror=False, bevel=.004)
# diffuser: one curved ramp, seven fins, rain light
ramp = curve([(-2.315, .372), (-2.15, .290), (-1.9, .182), (-1.6, .114), (-1.4, .102)]); ls = np.linspace(-2.315, -1.40, 26); wd = lambda l: .845 - .10 * smooth(-1.9, -1.45, l)
add(np.array([(x * wd(l), l + .10 * (x ** 4) * smooth(-2, -2.4, l), ramp(l)) for l in ls for x in np.linspace(0, 1, 14)]), quads(26, 14)[:, ::1], 'carbon')
add(np.array([(x * wd(l), l + .10 * (x ** 4) * smooth(-2, -2.4, l), ramp(l) + .018) for l in ls for x in np.linspace(0, 1, 14)]), quads(26, 14)[:, ::-1], 'carbon')
add(np.array([(x * wd(-2.315), -2.315 + .10 * x ** 4, .372 + d) for d in (0, .018) for x in np.linspace(0, 1, 14)]), quads(2, 14)[:, ::1], 'carbon')
for x in (.145, .315, .485, .665):
    lf = np.linspace(-2.335 + .06 * x, -1.62, 16); poly = [(l, ramp(l) + .004) for l in lf] + [(l, max(.075, ramp(l) - .115 * smooth(-1.62, -2.0, l) - .010 * smooth(-2.0, -2.4, l))) for l in lf[::-1]]; add(*plate(poly, 'x', x, x + .009), 'carbon', bevel=.002)
lf = np.linspace(-2.25, -1.70, 14); add(*plate([(l, ramp(l) + .05 * smooth(-1.9, -2.25, l)) for l in lf] + [(l, max(.075, ramp(l) - .125 * smooth(-1.70, -2.0, l))) for l in lf[::-1]], 'x', .775, .786), 'carbon', bevel=.003)
add(*box(-.015, .015, -2.342, -2.30, .232, .335), 'tail', mirror=False); add(*box(-.028, .028, -2.336, -2.1, .215, .352), 'black', mirror=False, bevel=.006)
# corner outlets behind the rear wheels
add(np.array([(x, rear(x, h, -.004), h) for x in np.linspace(.62, .845, 8) for h in np.linspace(.425, .60, 6)]), quads(8, 6)[:, ::-1], 'mesh', uv=np.array([(x, h) for x in np.linspace(.62, .845, 8) for h in np.linspace(.425, .60, 6)]))
for h in (.455, .50, .545, .59): add(*blade([(x, h + .012 * (x - .6)) for x in np.linspace(.60, .86, 8)], .008, .05, 'carbon', -.016), 'carbon')

# ---------------------------------------------------------------- canopy
CL = [-1.92, -1.55, -1.15, -0.75, -0.35, 0.05, 0.40, 0.72, 0.98, 1.16]
base = [.300, .430, .560, .665, .722, .738, .728, .690, .620, .540]; roof = [.872, .945, 1.022, 1.092, 1.140, 1.146, 1.092, .985, .868, .790]
sill = [.832, .838, .835, .815, .788, .775, .768, .764, .762, .752]
cs_ = np.linspace(-1.92, 1.16, 26); bx, rf, si = (curve(list(zip(CL, q)))(cs_) for q in (base, roof, sill))
frac = [(1.00, -.10), (1.005, .10), (.985, .30), (.925, .55), (.80, .785), (.62, .925), (.40, .985), (.18, 1.0), (0, 1.0)]
wrap = lambda x, l: l - .46 * (x / .7) ** 2.3 * smooth(.25, 1.16, l) + .10 * (x / .5) ** 2 * smooth(-1.2, -1.92, l)
can = Surf([np.stack([bx * fx, wrap(bx * fx, cs_), si + (rf - si) * fh], 1) for fx, fh in frac])
Kp = Patch(can, *((56, 26) if LO else (150, 64)))
belt = lambda l: .800 + .020 * smooth(.6, -.5, l) + .055 * smooth(-.5, -1.1, l)
edge_ = lambda l: np.interp(l, [-1.9, -1.2, -.7, -.2, .15, .40, .62], [.18, .30, .395, .455, .47, .455, .42])              # roof panel edge
isroof = lambda x, l, h: np.minimum(np.minimum(edge_(l) - x, .445 - .30 * x - l), l + .80)
isrear = lambda x, l, h: np.minimum(-.80 - l - .05, .50 - x * 1.15 - (-.9 - l) * .22)
glassy = lambda x, l, h: np.minimum(np.minimum(h - belt(l), -isroof(x, l, h) - .010), l + .66 - (h - .9) * .55)
roofp = Kp.copy().cut(isroof); patch(roofp, 'carbon'); flange(roofp, .02, 'black')
gl = Kp.copy().cut(glassy); pil = lambda x, l, h: gap(sd_line(l, h, [(.42, .78), (.10, 1.30)]), .017)
gl.cut(lambda x, l, h: np.where(x > .30, pil(x, l, h), 1)); patch(gl, 'glass'); flange(gl, .012, 'black')
rear_ = Kp.copy().cut(isrear)
for k in range(7):
    c = -.97 - k * .108; rear_.cut(lambda x, l, h: np.where(h > .8, sd_poly(x, l, [(-.2, c - .030), (.335 - k * .028, c - .030), (.355 - k * .028, c + .018), (-.2, c + .018)], .008), 1))
patch(rear_, 'carbon'); flange(rear_, .055, 'black', along=(0, .8, -.6))
rest = Kp.copy(); rest.cut(lambda x, l, h: np.maximum(np.maximum(-np.maximum(np.maximum(isroof(x, l, h), glassy(x, l, h)), isrear(x, l, h)) - .004, -1), -1)); patch(rest, 'paint')
pp = Kp.copy(); pp.cut(lambda x, l, h: np.where(x > .30, -pil(x, l, h) + .002, -1)); pp.cut(lambda x, l, h: glassy(x, l, h) + .012); patch(pp, 'black')
under_ = Surf(can.c * [.955, 1, 1] - [0, 0, .035]); patch(Patch(under_, 60, 40), 'inner')
# roof scoop and its fin
S = []
for l, w, h in ((.10, .155, .012), (.02, .165, .058), (-.12, .160, .082), (-.35, .135, .085), (-.62, .095, .066), (-.95, .050, .034), (-1.2, .02, .01)):
    z = float(curve(list(zip(CL, roof)))(l)) - .012; S.append([(w * math.cos(a), l, z + (h + .012) * max(0, math.sin(a)) ** .7) for a in np.linspace(0, math.pi, 17)] + [(-w * .5, l, z - .01), (w * .5, l, z - .01)])
add(*loft(S), 'carbon', mirror=False, sharp=40); add(*loft([[(.128 * math.cos(a), .072 + d, 1.150 + .040 * math.sin(a)) for a in np.arange(20) / 20 * math.tau] for d in (0, .004)]), 'inner', mirror=False)
lf = np.linspace(-.45, -1.86, 18); rz = curve(list(zip(CL, roof))); add(*plate([(l, rz(l) - .03) for l in lf] + [(l, rz(l) + .030 + .105 * smooth(-.45, -1.45, l) - .10 * smooth(-1.62, -1.86, l)) for l in lf[::-1]], 'x', -.006, .006), 'paint', mirror=False, bevel=.003)

# ---------------------------------------------------------------- mirrors, skirts, lights, small parts
S = [[(.735 + .165 * t, .60 - .03 * t + r * math.cos(a) * 1.5, .828 + .070 * t - .02 * math.sin(t * 3) + r * math.sin(a) * .5) for a in np.arange(10) / 10 * math.tau] for t in np.linspace(0, 1, 10) for r in (.016,)]; add(*loft(S), 'carbon')
S = [[(.875 + .150 * t, .605 - .035 * t * t + (.062 * s) * math.cos(a) - .012, .905 + (.042 * s) * math.sin(a)) for a in np.arange(20) / 20 * math.tau] for t, s in ((0, .35), (.03, .72), (.12, .95), (.35, 1.05), (.65, 1.0), (.88, .80), (.97, .5), (1, .2))]; add(*loft(S), 'paint', sharp=60)
add(*loft([[(.886 + .125 * u, .560 + d, .905 + .031 * v) for u, v in ((0, -1), (1, -.72), (1, .72), (0, 1))] for d in (0, -.012)]), 'glass')
sk = np.linspace(-.93, .99, 30); S = [[(.860 + .02 * smooth(.6, .99, l), l, .098), (.985 - .06 * smooth(.6, .99, l) + .02 * smooth(-.6, -.93, l), l, .100), (.988 - .06 * smooth(.6, .99, l) + .02 * smooth(-.6, -.93, l), l, .114 + .055 * smooth(-.55, -.93, l)), (.965 - .06 * smooth(.6, .99, l), l, .118), (.860, l, .135)] for l in sk]; add(*loft(S), 'carbon', sharp=30)
for i in range(4):
    t = i / 3; x, l = .625 + .135 * t, 1.875 - .34 * t - .02 * math.sin(t * 3); q = min(np.linspace(.35, .80, 120), key=lambda v: abs(shell.at([[(l + .10 + 2.28) / 4.58, v]])[0][0] - x)); u = (l + 2.28) / 4.58
    for _ in range(6): p = shell.at([[u, q]])[0]; u += (l - p[1]) / 4.58 * .9; q -= (x - p[0]) * -.55 * -1
    n = shell.normal(np.array([[u, q]]))[0]; r_ = .024 - .003 * i; add(*ball(p + n * (-.012), r_ * .92, 14), 'lamp')
    a_ = np.cross(n, [0, 0, 1]); a_ /= np.linalg.norm(a_); b_ = np.cross(n, a_); ring = [p + n * .0015 + (a_ * math.cos(k) + b_ * math.sin(k)) * r_ * 1.12 for k in np.linspace(0, math.tau, 29)]; add(*tube(ring, .0042, 6), 'metal')
for (x0, l0), (x1, l1) in (((.60, 1.935), (.79, 1.50)),):
    pts = []
    for t in np.linspace(0, 1, 22):
        x, l = x0 + (x1 - x0) * t + .022 * math.sin(t * math.pi), l0 + (l1 - l0) * t; vs = np.linspace(.35, .85, 260); us = np.full(260, (l + 2.28) / 4.58)
        for _ in range(4): Q = shell.at(np.stack([us, vs], 1)); us = us + (l - Q[:, 1]) / 4.58
        i = np.argmin(np.abs(Q[:, 0] - x)); pts.append(Q[i] + shell.normal(np.array([[us[i], vs[i]]]))[0] * .003)
    add(*tube(pts, .0045, 6), 'lamp')
add(*box(-.90, .90, -1.6, 1.7, .100, .112), 'black', mirror=False)
bd = shell.at(np.array([[.952, 1.0]]))[0]; add(*ball(bd + [0, 0, .004], .020, 12), 'pearl', mirror=False)

# ---------------------------------------------------------------- active wing (its own part so it can rise)
wx = np.linspace(-.80, .80, 41); foil = [(0, 0), (.010, .013), (.06, .024), (.14, .024), (.22, .012), (.275, -.004), (.22, -.002), (.14, .004), (.06, .000), (.012, -.008)]
S = [[(x, -2.06 - a - .05 * (x / .8) ** 2 * 1 + .045 * (x / .8) ** 2 * 2, .915 + b - .018 * abs(x / .8) ** 3) for a, b in foil] for x in wx]; add(*loft(S), 'carbon', grp='wing', mirror=False, sharp=50)
add(*loft([[(x, -2.336 - .01 + .045 * (x / .8) ** 2, .912 + d) for d in (0, .016)] + [(x, -2.322 + .045 * (x / .8) ** 2, .928 - .016), (x, -2.322 + .045 * (x / .8) ** 2, .912)] for x in wx]), 'paint', grp='wing', mirror=False)
add(*plate([(-2.02, .872), (-2.36, .888), (-2.37, .948), (-2.24, .962), (-2.05, .940)], 'x', .80, .811), 'paint', grp='wing', bevel=.003)
for x in (.30,): add(*plate([(-1.98, .72), (-2.06, .72), (-2.12, .90), (-2.22, .925), (-2.10, .925), (-2.03, .90)], 'x', x, x + .014), 'carbon', grp='wing', bevel=.003)

# ---------------------------------------------------------------- wheels
def wheel(grp, R, W, rim):
    h = W / 2; prof = [(-h * .78, rim - .012), (-h * .90, rim), (-h * 1.0, rim + .018), (-h * 1.04, (rim + R) / 2), (-h * 1.0, R - .022), (-h * .93, R - .008)]
    tr = np.linspace(-h * .88, h * .88, 23); prof += [(x, R - .004 * (x / h) ** 4) for x in tr] + [(-a, b) for a, b in prof[::-1]]
    def tread(x, r, a):
        g = np.zeros_like(r); xx = x / h
        for c in (-.55, -.18, .18, .55): g += .0075 * np.exp(-((xx - c) / .055) ** 2)
        s = (a * 34 / math.tau * 2 + np.sign(xx) * np.abs(xx) * 2.6) % 1; return r - np.where((r > R - .0075) & (np.abs(xx) < .92), np.maximum(g, .0055 * ((s < .10) & (np.abs(xx) > .22))), 0)
    P, t = revolve(prof, 48 if LO else 170, mod=None if LO else tread); rr = np.hypot(P[:, 1], P[:, 2]); add(P, t, 'tyre', grp=grp, mirror=False, sharp=28, uv=np.stack([np.where(P[:, 0] < 0, -1, 1) * np.where(np.abs(P[:, 0]) < h * .90, np.where(rr > (rim + R) / 2, 1., 0.), (rr - rim) / (R - rim)), P[:, 0]], 1))
    P, t = revolve([(h * .92, rim + .002), (h * .955, rim - .004), (h * .93, rim - .014), (h * .60, rim - .030), (h * .1, rim - .034), (-h * .7, rim - .024), (-h * .92, rim - .004), (-h * .92, rim + .002)], 72); add(P, t, 'rim', grp=grp, mirror=False, sharp=40)
    n = 10; face = h * .80
    for k in range(n):
        a0 = k / n * math.tau
        for sgn in (-1, 1):
            S = []
            for t in np.linspace(0, 1, 9):
                r = .052 + (rim - .068) * t; split = smooth(.18, .62, t) * .118 * sgn; w = .0135 - .0045 * t + .003 * smooth(.85, 1, t); d = face - .035 * (1 - t) ** 1.6 * 1 + .012 * smooth(.7, 1, t); th = .030 - .008 * t; a = a0 + split + .006 * sgn * (1 - smooth(.1, .3, t))
                e = np.array([0, math.cos(a), math.sin(a)]); q = np.array([0, -math.sin(a), math.cos(a)]); o = e * r
                S.append([o + q * w * .62 + [d, 0, 0], o + q * w + [d - .006, 0, 0], o + q * w + [d - th, 0, 0], o - q * w + [d - th, 0, 0], o - q * w + [d - .006, 0, 0], o - q * w * .62 + [d, 0, 0]])
            add(*loft(S), 'rim', grp=grp, mirror=False, sharp=38)
    P, t = revolve([(face - .055, .074), (face - .030, .070), (face - .012, .050), (face + .004, .040), (face + .010, .030), (face + .010, 1e-4)], 40); add(P, t, 'rim', grp=grp, mirror=False, sharp=40)
    P, t = revolve([(face + .008, .026), (face + .024, .024), (face + .028, .018), (face + .028, 1e-4)], 6); add(P, t, 'caliper', grp=grp, mirror=False, sharp=20, bevel=.002)
    for k in range(5): # wheel bolts, and the valve
        a = (k + .5) / 5 * math.tau; P, t = revolve([(face - .030, .0085), (face - .008, .0085), (face - .005, .006), (face - .005, 1e-4)], 6); add(P + [0, .0535 * math.cos(a), .0535 * math.sin(a)], t, 'metal', grp=grp, mirror=False, sharp=25)
    P, t = revolve([(face - .018, .0042), (face + .008, .0042), (face + .010, .003), (face + .010, 1e-4)], 8); add(P + [0, (rim - .034), 0], t, 'metal', grp=grp, mirror=False, sharp=30)
    P, t = revolve([(h * .20, .085), (h * .20, .182), (h * .20 - .006, .186), (h * .20 - .026, .186), (h * .20 - .032, .182), (h * .20 - .032, .085)], 64); add(P, t, 'disc', grp=grp, mirror=False, sharp=40, uv=np.stack([np.hypot(P[:, 1], P[:, 2]), np.arctan2(P[:, 2], P[:, 1]) / math.tau], 1))
    P, t = revolve([(h * .34, .02), (h * .32, .088), (h * .10, .090)], 32); add(P, t, 'black', grp=grp, mirror=False)
def caliper(grp, W, R, a0):
    h = W / 2; S = []
    for a in np.linspace(a0 - .42, a0 + .42, 12):
        k = 1 - .25 * abs((a - a0) / .42) ** 4; e = lambda r, x: (x, r * math.cos(a), r * math.sin(a)); S.append([e(.112, h * .20 + .034), e(.150, h * .20 + .046 * k), e(.198, h * .20 + .042 * k), e(.212, h * .20 + .010), e(.212, h * .20 - .050), e(.150, h * .20 - .066), e(.115, h * .20 - .056)])
    add(*loft(S), 'caliper', grp=grp, mirror=False, sharp=40, bevel=.003)
    for a in (a0 - .24, a0, a0 + .24): P, t = revolve([(h * .20 + .038, .0165), (h * .20 + .0505, .0165), (h * .20 + .0525, .0135), (h * .20 + .0525, 1e-4)], 20); add(P + [0, .172 * math.cos(a), .172 * math.sin(a)], t, 'metal', grp=grp, mirror=False, sharp=30)
wheel('wheelF', FR, .265, .262); wheel('wheelR', RR, .345, .272); caliper('calF', .265, FR, 2.75); caliper('calR', .345, RR, .45)

print('TRIS', {g: sum(len(o.data.polygons) for o in v) for g, v in groups.items()}, flush=True)
if mode == 'export':
    import pack
    done = pack.bake(groups, dist=.55, samples=32 if LO else 96)
    for o in done['body']: # corners on a cut edge sit against the part behind it and come out dark one by one, which shows as teeth: they take the shade of the paint next to them
        if o['m'] != MATS.index('paint'): continue
        me = o.data; n = len(me.vertices); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); c = me.color_attributes['ao']; q = np.empty(len(me.loops) * 4, np.float32); c.data.foreach_get('color', q); q = q.reshape(-1, 4)
        a = np.bincount(vi, q[:, 0], n) / np.maximum(np.bincount(vi, minlength=n), 1)
        pairs = np.sort(np.array([k for f in me.polygons for k in f.edge_keys], np.int64), 1); u, cnt = np.unique(pairs, axis=0, return_counts=True); rim_ = np.zeros(n, bool); rim_[u[cnt == 1].ravel()] = True
        def mean(w): s = np.bincount(u[:, 0], a[u[:, 1]] * w[u[:, 1]], n) + np.bincount(u[:, 1], a[u[:, 0]] * w[u[:, 0]], n); k = np.bincount(u[:, 0], w[u[:, 1]], n) + np.bincount(u[:, 1], w[u[:, 0]], n); return np.where(k > 0, s / np.maximum(k, 1e-6), a)
        a = np.where(rim_, np.maximum(a, mean((~rim_).astype(float))), a)
        for _ in range(6): a = a * .5 + mean(np.ones(n)) * .5
        q[:, 0] = a[vi]; c.data.foreach_set('color', q.ravel())
    pack.write(os.path.join(out, 'car-lo.bin' if LO else 'car.bin'), done)
if mode == 'preview':
    import mathutils
    sc = bpy.context.scene
    def inst(grp, x, l, h, flip):
        for o in groups[grp]:
            c = o.copy(); sc.collection.objects.link(c); c.matrix_world = mathutils.Matrix.Translation((-x, -l, h)) @ (mathutils.Matrix.Rotation(math.pi, 4, 'Z') if flip else mathutils.Matrix())
    for g, l, h, tx, W in (('wheelF', FL, FR, .824, 0), ('wheelR', RL, RR, .838, 0), ('calF', FL, FR, .824, 0), ('calR', RL, RR, .838, 0)):
        inst(g, tx, l, h, False); inst(g, -tx, l, h, True)
        for o in groups[g]: o.hide_render = True
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); cr = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs['Z'], cr.inputs[0]); nt.links.new(cr.outputs[0], bg.inputs[0]); e = cr.color_ramp.elements; e[0].position = 0; e[0].color = (.03, .03, .035, 1); e[1].position = .75; e[1].color = (.10, .20, .26, 1)
    for p, c in ((.02, (.05, .05, .05, 1)), (.05, (.95, .55, .32, 1)), (.22, (.85, .72, .62, 1)), (.40, (.30, .42, .46, 1))): k = e.new(p); k.color = c
    bg.inputs[1].default_value = .9
    def area(loc, rot, sx, sy, p, col=(1, 1, 1)):
        l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy, l.color = sx, sy, p, col; o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    area((0, 0, 4.2), (0, 0, 0), 1.2, 6, 170); area((5, 2, 2.2), (0, 1.2, 0), 1.2, 5, 260, (1, .75, .5)); area((-5, -1, 2), (0, -1.2, 0), 1, 5, 90, (.6, .85, 1))
    bpy.ops.mesh.primitive_plane_add(size=60); g = bpy.context.object; material('gr', (.05, .05, .055), .28); g.data.materials.append(M['gr'])
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = 900, 506; sc.render.image_settings.file_format = 'JPEG'; sc.view_settings.view_transform = 'AgX'; sc.eevee.taa_render_samples = 24
    try: sc.eevee.use_raytracing = True
    except Exception: pass
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    V = {'rear34': ((2.6, 6.0, 1.9), (0, .4, .45), 38), 'rear': ((0, 7.4, 1.9), (0, 0, .52), 45), 'front34': ((-3.6, -5.0, 1.25), (0, -.2, .45), 38), 'side': ((-9.5, 0, 1.05), (0, 0, .52), 62), 'top': ((.01, .3, 9), (0, 0, 0), 48), 'front': ((0, -7, 1.0), (0, 0, .5), 45), 'low34': ((-2.4, -4.2, .55), (0, -.4, .5), 32), 'tail': ((1.0, 4.4, 1.15), (0, 2, .55), 45), 'wheel': ((-3.2, -2.4, .7), (-.9, -1.3, .42), 55)}
    for n in views or ['rear34', 'rear', 'front34', 'side']:
        loc, at, lens = V[n]; co.location = loc; co.rotation_euler = (mathutils.Vector(at) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = lens
        sc.render.filepath = os.path.join(out, n + '.jpg'); bpy.ops.render.render(write_still=True)
