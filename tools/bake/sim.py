# Runs a small fire or dust simulation and renders it to flipbook frames.
# Blender -b --factory-startup --python sim.py -- <boom|dust|puff> <outdir> <res> <size> <samples> [frames]
# Two lit passes store light arriving from six directions (r,g,b = right,top,back / left,bottom,front),
# a third stores heat, so the game can relight the smoke from any angle.
import bpy, sys, os, math, random, time
kind, out, res, size, spp = sys.argv[sys.argv.index('--') + 1:][:5]
res, size, spp = int(res), int(size), int(spp)
extra = sys.argv[sys.argv.index('--') + 6:]
want = int(extra[0]) if extra else 64
every = int(extra[1]) if len(extra) > 1 else 1
os.makedirs(out, exist_ok=True)
random.seed({'boom': 3, 'dust': 8, 'puff': 21}[kind])
P = {
    'boom': dict(size=(7, 7, 7), z=1.5, stop=7, step=1.0, alpha=0.7, beta=1.9, vort=0.65, dissolve=64, dens=4.4, fuel=2.6, up=5.6, out=7.6, n=24, r=0.5, spread=0.5, ts=0.62),
    'dust': dict(size=(9, 9, 5.5), z=0.4, stop=16, step=1.0, alpha=-0.2, beta=1.1, vort=0.6, dissolve=85, dens=3.6, fuel=0, up=7.4, out=6.0, n=30, r=0.5, spread=1.35, ts=0.72),
    'puff': dict(size=(5, 5, 5), z=2.1, stop=8, step=1.0, alpha=-0.05, beta=0.5, vort=0.5, dissolve=60, dens=3.2, fuel=0, up=1.6, out=3.0, n=12, r=0.5, spread=0.5, ts=0.75),
}[kind]
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
last = int(want * P['step']) + 2
sc.frame_start, sc.frame_end = 1, last
sc.render.fps = 30

sx, sy, sz = P['size']
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, sz / 2)); dom = bpy.context.object; dom.scale = (sx, sy, sz)
bpy.ops.object.transform_apply(location=False, scale=True)
m = dom.modifiers.new('Fluid', 'FLUID'); m.fluid_type = 'DOMAIN'; d = m.domain_settings
d.domain_type = 'GAS'; d.resolution_max = res; d.cache_type = 'REPLAY'
d.cache_directory = os.path.join(out, 'cache'); d.cache_frame_start, d.cache_frame_end = 1, last
d.alpha, d.beta, d.vorticity = P['alpha'], P['beta'], P['vort']
d.use_dissolve_smoke = True; d.dissolve_speed = P['dissolve']; d.use_dissolve_smoke_log = True
d.use_adaptive_domain = False; d.time_scale = P['ts']
if P['fuel']: d.burning_rate, d.flame_smoke, d.flame_vorticity, d.flame_max_temp, d.flame_ignition = 0.42, 1.2, 0.7, 2.6, 1.3
for side in ('front', 'back', 'left', 'right', 'top', 'bottom'): setattr(d, f'use_collision_border_{side}', side == 'bottom')
d.use_noise = True; d.noise_scale = 2; d.noise_strength = 1.1

for i in range(P['n']):
    a, k = (i + random.random() * 0.7) / P['n'] * math.tau * 3, random.random() ** 0.6
    lift = random.random()
    loc = (math.cos(a) * k * P['spread'], math.sin(a) * k * P['spread'], P['z'] * (0.55 + 0.6 * lift))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=P['r'] * (0.45 + 0.75 * random.random()), location=loc)
    e = bpy.context.object; f = e.modifiers.new('Fluid', 'FLUID'); f.fluid_type = 'FLOW'; f = f.flow_settings
    f.flow_type = 'BOTH' if P['fuel'] else 'SMOKE'; f.flow_behavior = 'INFLOW'
    f.density = 1.0; f.temperature = 1.0 if not P['fuel'] else 1.6; f.fuel_amount = P['fuel']
    f.use_initial_velocity = True
    v = P['out'] * (0.35 + 0.9 * random.random())
    f.velocity_coord = (math.cos(a) * v * (0.4 + k), math.sin(a) * v * (0.4 + k), P['up'] * (0.2 + 1.5 * random.random()))
    stop = 1 + int(P['stop'] * (0.5 + 0.9 * random.random()))
    f.use_inflow = True; f.keyframe_insert('use_inflow', frame=1); f.use_inflow = False; f.keyframe_insert('use_inflow', frame=stop)
    e.hide_render = True

mat = bpy.data.materials.new('vol'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
outn = nt.nodes.new('ShaderNodeOutputMaterial'); vol = nt.nodes.new('ShaderNodeVolumePrincipled')
att = nt.nodes.new('ShaderNodeAttribute'); att.attribute_name = 'density'
mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = P['dens']
nt.links.new(att.outputs['Fac'], mul.inputs[0]); nt.links.new(mul.outputs[0], vol.inputs['Density'])
vol.inputs['Density Attribute'].default_value = ''
vol.inputs['Color'].default_value = (0.93, 0.93, 0.93, 1); vol.inputs['Anisotropy'].default_value = 0.12
nt.links.new(vol.outputs[0], outn.inputs['Volume'])
fl = nt.nodes.new('ShaderNodeAttribute'); fl.attribute_name = 'flame'
heat = nt.nodes.new('ShaderNodeMath'); heat.operation = 'MULTIPLY'; heat.inputs[1].default_value = 0.0
nt.links.new(fl.outputs['Fac'], heat.inputs[0]); nt.links.new(heat.outputs[0], vol.inputs['Emission Strength'])
dom.data.materials.clear(); dom.data.materials.append(mat)

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
for n in w.node_tree.nodes:
    if n.type == 'BACKGROUND': n.inputs[0].default_value = (0, 0, 0, 1); n.inputs[1].default_value = 0

def sun(name, col, to, passes):
    l = bpy.data.lights.new(name, 'SUN'); l.energy = 5; l.color = col; l.angle = 0.25
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o)
    import mathutils
    o.rotation_euler = mathutils.Vector(to).to_track_quat('-Z', 'Y').to_euler(); o['pass'] = passes
    return o
R, G, B = (1, 0, 0), (0, 1, 0), (0, 0, 1)
suns = [sun('right', R, (-1, 0, 0), 0), sun('top', G, (0, 0, -1), 0), sun('back', B, (0, -1, 0), 0),
        sun('left', R, (1, 0, 0), 1), sun('bottom', G, (0, 0, 1), 1), sun('front', B, (0, 1, 0), 1)]

cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
view = {'boom': 6.9, 'dust': 8.6, 'puff': 4.9}[kind]; cz = {'boom': 3.3, 'dust': 2.5, 'puff': 2.45}[kind]
cam.ortho_scale = view; co.location = (0, -20, cz); co.rotation_euler = (math.pi / 2, 0, 0)
sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type = 'METAL'; pr.get_devices()
for dv in pr.devices: dv.use = dv.type == 'METAL'
c = sc.cycles; c.device = 'GPU'; c.samples = spp; c.use_denoising = True; c.max_bounces = 3; c.volume_bounces = 2
c.use_adaptive_sampling = False; sc.render.film_transparent = True; sc.render.use_persistent_data = False
sc.render.resolution_x = sc.render.resolution_y = size; sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
sc.view_settings.view_transform = 'Raw'
picks = {1 + round(1 + i * P['step']): i for i in range(want)}
t0 = time.time()
for fr in range(1, last + 1):
    sc.frame_set(fr)
    if fr not in picks: continue
    i = picks[fr]
    if i % every: continue
    for ps in range(3 if P['fuel'] else 2):
        for o in suns: o.hide_render = ps == 2 or o['pass'] != ps
        heat.inputs[1].default_value = 6.0 if ps == 2 else 0.0
        vol.inputs['Color'].default_value = (0, 0, 0, 1) if ps == 2 else (0.93, 0.93, 0.93, 1)
        sc.render.filepath = os.path.join(out, f'{"abh"[ps]}_{i:03d}.png'); bpy.ops.render.render(write_still=True)
    print(f'SIM {kind} frame {i} t={time.time() - t0:.1f}', flush=True)
