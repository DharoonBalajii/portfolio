# Bakes ambient occlusion into the vertices and writes one compact file the game can stream.
# Vertex: pos u16x3 (in box) + u16 pad, normal i16x3 + pad, uv f16x2, ao/mat/a/b u8x4 = 24 bytes, gzip on top.
import bpy, numpy as np, json, gzip, struct, time

def _apply(objs):
    dg = bpy.context.evaluated_depsgraph_get(); res = []
    for o in objs:
        e = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        if not me.attributes.get('mat'): q = me.attributes.new('mat', 'INT', 'FACE'); q.data.foreach_set('value', np.full(len(me.polygons), int(o.get('m', 0)), np.int32))
        if not me.attributes.get('ab'): q = me.attributes.new('ab', 'FLOAT2', 'POINT'); q.data.foreach_set('vector', np.tile(np.array([o.get('a', 0), o.get('b', 0)], np.float32), len(me.vertices)))
        n = bpy.data.objects.new('x', me); bpy.context.scene.collection.objects.link(n); res.append(n)
    # one mesh per group: the bake sees everything at once and runs once
    bpy.ops.object.select_all(action='DESELECT')
    for n in res: n.select_set(True)
    bpy.context.view_layer.objects.active = res[0]
    if len(res) > 1: bpy.ops.object.join()
    n = bpy.context.view_layer.objects.active; n['m'] = 0; bpy.context.scene.collection.objects.unlink(n)
    return [n]

def bake(groups, dist=0.6, samples=48, ctx=None):
    """groups: name -> objects. Returns name -> list of (object with 'ao' colours)."""
    sc = bpy.context.scene; done = {}
    for g, objs in groups.items(): done[g] = _apply(objs)
    for o in list(sc.collection.all_objects): o.hide_render = True
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w
    sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = d.type == 'METAL'
    sc.cycles.device = 'GPU'; sc.cycles.samples = samples; sc.render.bake.target = 'VERTEX_COLORS'; sc.render.bake.margin = 0
    for g, objs in done.items():
        t = time.time(); w.light_settings.distance = dist[g] if isinstance(dist, dict) else dist; bpy.ops.object.select_all(action='DESELECT')
        near = (ctx or {}).get(g, [])
        for o in near: o.hide_render = False
        for o in objs:
            sc.collection.objects.link(o); c = o.data.color_attributes.new(name='ao', type='FLOAT_COLOR', domain='CORNER'); o.data.color_attributes.active_color = c; o.select_set(True)
            if not o.data.materials: o.data.materials.append(bpy.data.materials.new('x'))
            for m in o.data.materials: m.use_nodes = True
        bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.bake(type='AO')
        for o in objs: sc.collection.objects.unlink(o)
        for o in near: o.hide_render = True
        print(f'AO {g} {len(objs)} parts {time.time() - t:.1f}s', flush=True)
    return done

def arrays(objs, uvscale=1.0):
    P, N, U, D = [], [], [], []
    for o in objs:
        me = o.data; me.calc_loop_triangles(); nt = len(me.loop_triangles); lp = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', lp)
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        no = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
        uv = np.zeros((len(me.loops), 2), np.float32)
        if me.uv_layers: q = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', q); uv = q.reshape(-1, 2)
        ao = np.ones(len(me.loops), np.float32); c = me.color_attributes.get('ao')
        if c: q = np.empty(len(me.loops) * 4, np.float32); c.data.foreach_get('color', q); ao = q.reshape(-1, 4)[:, 0]
        # smooth the bake: every corner of a vertex that shares a normal gets the mean
        extra = np.zeros((len(me.loops), 2), np.float32); x = me.attributes.get('ab')
        if x: q = np.empty(len(me.vertices) * 2, np.float32); x.data.foreach_get('vector', q); extra = q.reshape(-1, 2)[vi]
        P.append(co[vi[lp]]); N.append(no[lp]); U.append(uv[lp] * uvscale)
        mt = me.attributes.get('mat'); mid = np.full(len(lp), float(o['m']))
        if mt: q = np.empty(len(me.polygons), np.int32); mt.data.foreach_get('value', q); tp = np.empty(nt, np.int32); me.loop_triangles.foreach_get('polygon_index', tp); mid = np.repeat(q[tp], 3).astype(float)
        D.append(np.stack([ao[lp], mid, extra[lp, 0], extra[lp, 1]], 1))
    P, N, U, D = (np.concatenate(a) for a in (P, N, U, D))
    P = P[:, [0, 2, 1]] * [1, 1, -1]; N = N[:, [0, 2, 1]] * [1, 1, -1]
    k = np.concatenate([np.round(P * 4000), np.round(N * 60), D[:, 1:2]], 1).astype(np.int32); _, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True); inv = inv.ravel()
    D[:, 0] = (np.bincount(inv, D[:, 0]) / cnt)[inv]
    return P, N, U, D

def write(path, groups, uvscale=1.0):
    man, vb, ib, vo, io = {}, [], [], 0, 0
    for name, objs in groups.items():
        P, N, U, D = arrays(objs, uvscale); lo, hi = P.min(0), P.max(0); ex = np.maximum(hi - lo, 1e-5)
        v = np.zeros(len(P), dtype=[('p', '<u2', 4), ('n', '<i2', 4), ('t', '<f2', 2), ('d', 'u1', 4)])
        v['p'][:, :3] = np.round((P - lo) / ex * 65535); n = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); v['n'][:, :3] = np.round(n * 2047) * 16
        D[:, 0] = np.clip(D[:, 0], 0, 1); D[:, 0] = .5 + .5 * D[:, 0] if name.endswith('_l') else .06 + .94 * D[:, 0]
        v['t'] = U; v['d'] = np.stack([np.clip(D[:, 0], 0, 1) * 255, D[:, 1], np.clip(D[:, 2], 0, 1) * 255, np.clip(D[:, 3], 0, 1) * 255], 1).round()
        raw = v.view(np.uint8).reshape(len(v), 24); uq, idx, inv = np.unique(raw, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        # keep first-use order so the vertex cache stays warm
        first = np.full(len(uq), len(inv)); np.minimum.at(first, inv, np.arange(len(inv))); order = np.argsort(first); rank = np.empty(len(order), int); rank[order] = np.arange(len(order))
        tri = rank[inv].reshape(-1, 3); tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
        man[name] = dict(v=vo, nv=int(len(uq)), i=io, ni=int(tri.size), lo=[round(float(a), 5) for a in lo], ex=[round(float(a), 5) for a in ex])
        vb.append(uq[order]); ib.append(tri.astype('<u4').ravel()); vo += len(uq); io += tri.size
        print(f'PACK {name}: {len(uq)} verts {len(tri)} tris', flush=True)
    V = np.concatenate(vb); I = np.concatenate(ib); j = json.dumps(man).encode()
    # byte planes and deltas compress far better than raw rows
    planes = V.T.copy(); planes[:, 1:] = planes[:, 1:] - planes[:, :-1]; di = np.diff(I.astype(np.int64), prepend=0); z = ((di << 1) ^ (di >> 63)).astype('<u4'); zi = z.view(np.uint8).reshape(-1, 4).T
    data = gzip.compress(struct.pack('<4I', 0x314B4150, len(j), len(V), len(I)) + j + b' ' * (-len(j) % 4) + planes.tobytes() + zi.tobytes(), 9)
    open(path, 'wb').write(data); print(f'WROTE {path} {len(data) / 1024:.0f} KB', flush=True)
