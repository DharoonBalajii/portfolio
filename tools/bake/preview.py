# Quick look at the kit: every module side by side, lit by a low sun, with flat stand-in colours.
import bpy, math, os
from kitlib import MATS
COL = dict(wall=(.72, .58, .42), trim=(.86, .82, .74), glass=(.03, .05, .06), frame=(.09, .25, .25), iron=(.03, .03, .03), concrete=(.5, .48, .45), cloth=(.7, .16, .08), sign=(.9, .75, .3), shutter=(.10, .30, .30), lamp=(1, .3, .1), tile=(.55, .25, .15), steel=(.6, .62, .64), plant=(.12, .3, .06), dark=(.01, .01, .01), rubber=(.02, .02, .025), glow=(1, .75, .4))
def kit(hi, out, W, H, H0):
    sc = bpy.context.scene; M = []
    for m in MATS:
        x = bpy.data.materials.new(m); x.use_nodes = True; b = x.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*COL[m], 1); b.inputs['Roughness'].default_value = .05 if m == 'glass' else .35 if m in ('steel', 'iron') else .75
        if m in ('glow', 'lamp'): b.inputs['Emission Color'].default_value = (*COL[m], 1); b.inputs['Emission Strength'].default_value = 6
        M.append(x)
    for o in list(sc.collection.objects): sc.collection.objects.unlink(o)
    rows = [['a9', 'a2', 'a1', 'a0'], ['b9', 'b2', 'b1', 'b0'], ['c9', 'c1', 'c1', 'c0'], ['d9', 'd2', 'd1', 'b0'], ['e9', 'e1', 'e2', 'e0'], [None, 's0', 's1', 's0']]; hs = dict(a0=H0, b0=H0, c0=H0, e0=H0); x = 0
    def put(n, x, y, z):
        if n not in hi: return
        o = hi[n][0]; me = o.data
        if not me.materials: 
            for m in M: me.materials.append(m)
            v = [d.value for d in me.attributes['mat'].data]; me.polygons.foreach_set('material_index', v)
        k = bpy.data.objects.new(n, me); k.location = (x, y, z); sc.collection.objects.link(k)
    for r in rows:
        for c in (0, 1):
            z = 0
            for n in reversed(r):
                if n: put(n, x, 0, z); z += hs.get(n, H)
            x += W
        x += .8
    for i, n in enumerate(('tank', 'acs', 'stair', 'mast', 'bill', 'fl')): put(n, 3 + i * 7.5, -9, 0)
    bpy.ops.mesh.primitive_plane_add(size=300, location=(20, 0, 0)); bpy.context.object.data.materials.append(M[5])
    s = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.data.energy = 5; s.data.angle = .01; s.data.color = (1, .72, .45); s.rotation_euler = (math.radians(62), 0, math.radians(-38)); sc.collection.objects.link(s)
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.45, .6, .7, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .8
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera = c; sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); sc.cycles.device = 'GPU'; sc.cycles.samples = 40; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'
    from mathutils import Vector
    for name, loc, look, lens, size in (('left', (6, -30, 9), (10.5, 0, 7.2), 48, (1500, 1100)), ('right', (36, -30, 9), (32, 0, 7.2), 48, (1500, 1100)), ('close', (2.5, -9, 4.2), (4.5, 0, 6.0), 30, (1500, 1100)), ('roof', (20, -34, 7), (20, -9, 2.5), 34, (1500, 700))):
        c.location = loc; c.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; sc.render.resolution_x, sc.render.resolution_y = size; sc.render.filepath = os.path.join(out, f'kit-{name}.png'); bpy.ops.render.render(write_still=True)

def props(out, dst):
    from mathutils import Vector
    sc = bpy.context.scene; M = []
    for m in MATS:
        x = bpy.data.materials.new(m); x.use_nodes = True; b = x.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*COL[m], 1); b.inputs['Roughness'].default_value = .08 if m == 'glass' else .35 if m in ('steel', 'iron', 'wall') else .7
        if m in ('glow', 'lamp'): b.inputs['Emission Color'].default_value = (*COL[m], 1); b.inputs['Emission Strength'].default_value = 4
        M.append(x)
    for o in list(sc.collection.objects): sc.collection.objects.unlink(o)
    small = ['tree', 'treeb', 'palm', 'palmyra', 'lampa', 'lampb', 'signal', 'pole', 'kiosk', 'stop', 'bench', 'bin', 'boll', 'cone', 'jersey', 'hedge']; cars = ['hatch', 'sedan', 'van', 'auto', 'bus', 'truck', 'box20', 'box40', 'tug', 'vallam', 'mound']; big = ['crane', 'rtg', 'ware', 'silo', 'ship', 'light', 'turb', 'mastt', 'pylon', 'deck', 'gantry']; spots = {}
    x = 0
    for n in small: spots[n] = (x, 0, 0); x += {'tree': 7, 'treeb': 7, 'palm': 6, 'palmyra': 4}.get(n, 3)
    x = 0
    for n in cars: spots[n] = (x, 200, 0); x += {'bus': 5, 'truck': 5, 'box40': 6, 'tug': 6, 'mound': 10}.get(n, 3.4)
    x = 0
    for n in big: spots[n] = (x, 600, 0); x += {'crane': 60, 'ship': 45, 'rtg': 35, 'silo': 24}.get(n, 28)
    for n, p in spots.items():
        if n not in out: continue
        me = out[n][0].data; [me.materials.append(m) for m in M]; me.polygons.foreach_set('material_index', [d.value for d in me.attributes['mat'].data]); k = bpy.data.objects.new(n, me); k.location = p; sc.collection.objects.link(k)
    bpy.ops.mesh.primitive_plane_add(size=3000, location=(20, 0, 0)); bpy.context.object.data.materials.append(M[5]); s = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.data.energy = 5; s.data.color = (1, .75, .5); s.rotation_euler = (math.radians(58), 0, math.radians(-32)); sc.collection.objects.link(s)
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.45, .6, .7, 1); c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); c.data.clip_end = 5000; sc.collection.objects.link(c); sc.camera = c; sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); sc.cycles.device = 'GPU'; sc.cycles.samples = 32; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'
    for name, loc, look, lens in (('street', (26, -32, 5), (27, 0, 4.0), 20), ('cars', (20, 178, 7), (23, 200, .8), 24), ('port', (150, 380, 60), (150, 600, 28), 24)):
        c.location = loc; c.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; sc.render.resolution_x, sc.render.resolution_y = 1800, 760; sc.render.filepath = os.path.join(dst, f'props-{name}.png'); bpy.ops.render.render(write_still=True)
