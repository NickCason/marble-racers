# The workshop behind the marblecrafter's desk, rendered once in Cycles as a
# photograph with a shallow depth of field: shelves of glass jars full of
# marbles, a steel-framed window with daylight, warm bulbs hanging in front of
# a deep teal wall. Everything here is far behind the marbles the camera is
# focused on, so it all melts into soft shapes and bokeh. The game shows it on
# a plane where the wall stands (src/render/workshop.js reads the sidecar).
#
#   ~/.venvs/blender/bin/python tools/blender/render_workshop.py [width height]
#   env SAMPLES (default 96)
#
# Writes public/textures/workshop_plate.jpg, and src/render/workshopPlate.json
# (where the picture hangs in the game's world).
# Coordinates below are the game's (x right, y up, z toward the camera);
# G() turns them into Blender's (z up).

import json
import math
import os
import random
import sys

import bpy  # first: it sets up bmesh and mathutils
import bmesh
import mathutils

W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (2560, 1024)
SAMPLES = int(os.environ.get('SAMPLES', 96))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'textures')
NAME = os.environ.get('NAME', 'workshop_plate')

WALL_Z = -26.0       # the wall's face
CAM = (0.0, 3.5, 12.0)
HFOV = 84.0          # degrees across
SHIFT_Y = 0.12       # lens shift up (fraction of the frame's width)
FOCUS = 12.0         # the marbles on the desk
BLUR = 0.026         # bokeh at the wall, as a fraction of the frame's width

random.seed(7)


def G(x, y, z):
    return (x, -z, y)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.cycles.max_bounces = 10
sc.cycles.transmission_bounces = 10
sc.cycles.glossy_bounces = 6
sc.cycles.caustics_reflective = False
sc.cycles.caustics_refractive = False
sc.cycles.blur_glossy = 1.0
sc.render.resolution_x = W
sc.render.resolution_y = H
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0.0

world = bpy.data.worlds.new('room')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.010, 0.009, 1)
sc.world = world


def lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, color, rough=0.5, metal=0.0, trans=0.0, ior=1.45, emit=None, estr=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['IOR'].default_value = ior
    b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = estr
    return m


def link(o):
    bpy.context.collection.objects.link(o)
    return o


def box(name, x0, x1, y0, y1, z0, z1, m):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me))
    o.location = G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    o.scale = (x1 - x0, z1 - z0, y1 - y0)
    o.data.materials.append(m)
    return o


def cyl(name, x, y0, z, r, h, m, seg=32, cap_top=True, solid=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=h)
    if not cap_top:
        top = [f for f in bm.faces if all(abs(v.co.z - h / 2) < 1e-4 for v in f.verts)]
        bmesh.ops.delete(bm, geom=top, context='FACES_ONLY')
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = link(bpy.data.objects.new(name, me))
    o.location = G(x, y0 + h / 2, z)
    o.data.materials.append(m)
    if solid:
        mod = o.modifiers.new('solid', 'SOLIDIFY')
        mod.thickness = solid
    return o


SPHERE = None


def ball(x, y, z, r, m):
    global SPHERE
    if SPHERE is None:
        SPHERE = bpy.data.meshes.new('ball')
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
        bm.to_mesh(SPHERE)
        bm.free()
        for p in SPHERE.polygons:
            p.use_smooth = True
        SPHERE.materials.append(None)
    o = link(bpy.data.objects.new('marble', SPHERE))
    o.location = G(x, y, z)
    o.scale = (r, r, r)
    # one shared mesh, a material per object
    o.material_slots[0].link = 'OBJECT'
    o.material_slots[0].material = m
    return o


# ---- materials --------------------------------------------------------------
teal = mat('wall', lin('#22403b'), rough=0.75)
walnut = mat('walnut', lin('#4a2c18'), rough=0.35, coat=0.5)
maple = mat('maple', lin('#c9a473'), rough=0.4)
steel_dark = mat('steel', lin('#1b1c1e'), rough=0.35, metal=1.0)
brass = mat('brass', lin('#c99a45'), rough=0.25, metal=1.0)
copper = mat('copper', lin('#c2703f'), rough=0.3, metal=1.0)
glass = mat('glass', (0.98, 0.99, 1.0), rough=0.0, trans=1.0, ior=1.5)
cork = mat('cork', lin('#9a6b45'), rough=0.85)
board = mat('pegboard', lin('#9c7a52'), rough=0.8)
bulb = mat('bulb', (1.0, 0.55, 0.22), rough=0.2, emit=(1.0, 0.56, 0.24), estr=60.0)
wire = mat('wire', lin('#111111'), rough=0.6)
PAL = ['#ff3b5c', '#ffb020', '#23c16b', '#1e90ff', '#a35bff', '#ff6fb5', '#18d0d0', '#ffe14a', '#ff7a2f', '#7dd957']
marble_mats = []
for i, hx in enumerate(PAL):
    c = lin(hx)
    marble_mats.append(mat(f'mglass{i}', c, rough=0.02, trans=1.0, ior=1.5))
    marble_mats.append(mat(f'mpaint{i}', c, rough=0.12, coat=1.0))
cane_mats = [mat(f'cane{i}', lin(hx), rough=0.05, trans=0.85, ior=1.5) for i, hx in enumerate(PAL)]

# ---- the room ---------------------------------------------------------------
# wall (3 deep) with the window's opening
WX0, WX1, WY0, WY1 = 12.0, 34.0, 6.0, 25.0
D0, D1 = WALL_Z - 3.0, WALL_Z
box('wall_l', -120, WX0, -2, 80, D0, D1, teal)
box('wall_r', WX1, 120, -2, 80, D0, D1, teal)
box('wall_b', WX0, WX1, -2, WY0, D0, D1, teal)
box('wall_t', WX0, WX1, WY1, 80, D0, D1, teal)
# vertical boards: thin grooves every 4 units
for gx in range(-118, 120, 4):
    if WX0 - 1 < gx < WX1 + 1:
        continue
    box(f'groove{gx}', gx - 0.06, gx + 0.06, -2, 80, D1 - 0.05, D1 + 0.02, mat(f'g{gx}', lin('#162a27'), rough=0.9))
# the desk running back to the wall
box('desk', -120, 120, -3, 0, WALL_Z - 0.1, 40, walnut)
# window: sill, black steel grid, daylight beyond
box('sill', WX0 - 1, WX1 + 1, WY0 - 0.6, WY0, D0, D1 + 1.6, maple)
FR = 0.35
for gx in (WX0, WX0 + 5.5, WX0 + 11, WX0 + 16.5, WX1):
    box(f'mull{gx}', gx - FR, gx + FR, WY0, WY1, D0 + 1.2, D0 + 1.8, steel_dark)
for gy in (WY0, WY0 + 6.33, WY0 + 12.67, WY1):
    box(f'tran{gy}', WX0, WX1, gy - FR, gy + FR, D0 + 1.2, D0 + 1.8, steel_dark)
sky = bpy.data.materials.new('sky')
sky.use_nodes = True
nt = sky.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
out = nt.nodes.new('ShaderNodeOutputMaterial')
em = nt.nodes.new('ShaderNodeEmission')
tc = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs[2], ramp.inputs['Fac'])
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0.0, (0.32, 0.42, 0.26, 1)     # leaves outside
els[1].position, els[1].color = 0.45, (0.78, 0.86, 1.0, 1)     # pale sky
e = els.new(0.25)
e.color = (0.55, 0.66, 0.6, 1)
nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
em.inputs['Strength'].default_value = 1.5
nt.links.new(em.outputs[0], out.inputs['Surface'])
box('sky', WX0 - 20, WX1 + 20, WY0 - 12, WY1 + 14, WALL_Z - 16, WALL_Z - 15, sky)
# daylight through the window
ld = bpy.data.lights.new('window', 'AREA')
ld.shape = 'RECTANGLE'
ld.size, ld.size_y = WX1 - WX0, WY1 - WY0
ld.energy = 12000
ld.color = (0.78, 0.87, 1.0)
lo = link(bpy.data.objects.new('window', ld))
lo.location = G((WX0 + WX1) / 2, (WY0 + WY1) / 2, D0 - 0.5)
lo.rotation_euler = (math.radians(-90), 0, 0)   # facing into the room (-y in Blender = +z game)

# ---- shelves of jars (left) --------------------------------------------------
SH_X0, SH_X1 = -48.0, -5.0
SZ0, SZ1 = WALL_Z, WALL_Z + 4.8
for k, sy in enumerate((3.2, 9.6, 16.0)):
    box(f'shelf{k}', SH_X0, SH_X1, sy - 0.7, sy, SZ0, SZ1, walnut)
    # a warm light strip under each shelf, so the jars below it glow
    if True:
        st = bpy.data.lights.new(f'strip{k}', 'AREA')
        st.shape = 'RECTANGLE'
        st.size, st.size_y = SH_X1 - SH_X0 - 2, 0.6
        st.energy = 2600
        st.color = (1.0, 0.72, 0.42)
        so_ = link(bpy.data.objects.new(f'strip{k}', st))
        so_.location = G((SH_X0 + SH_X1) / 2, sy - 0.75, SZ1 - 1.0)

    for bx in (SH_X0 + 4, (SH_X0 + SH_X1) / 2, SH_X1 - 4):
        box(f'bracket{k}{bx}', bx - 0.25, bx + 0.25, sy - 2.2, sy - 0.7, SZ0, SZ0 + 3.4, brass)
    x = SH_X0 + 1.5
    while x < SH_X1 - 2.5:
        r = random.uniform(1.3, 2.0)
        h = random.uniform(3.2, 5.6)
        cx = x + r
        if cx + r > SH_X1 - 0.5:
            break
        cz = (SZ0 + SZ1) / 2 + random.uniform(-0.3, 0.3)
        kind = random.random()
        cyl('jar', cx, sy, cz, r, h, glass, seg=40, cap_top=False, solid=0.12)
        if kind < 0.18:
            # glass canes standing in the jar
            for i in range(random.randint(7, 12)):
                a = random.uniform(0, 2 * math.pi)
                rr = random.uniform(0, r - 0.35)
                L = h + random.uniform(1.5, 4.5)
                c = cyl('cane', cx + math.cos(a) * rr, sy + 0.15, cz + math.sin(a) * rr, 0.13, L, random.choice(cane_mats), seg=10)
                c.rotation_euler = (random.uniform(-0.12, 0.12), random.uniform(-0.12, 0.12), 0)
        else:
            # marbles, packed in from the bottom
            mr = random.choice((0.38, 0.45, 0.5))
            fill = random.uniform(0.45, 0.85) * h
            yy = sy + 0.15 + mr
            row = 0
            while yy < sy + fill:
                n = max(1, int(((r - 0.2) ** 2) / (mr * mr) * 0.8))
                for i in range(n):
                    a = random.uniform(0, 2 * math.pi)
                    rr = math.sqrt(random.random()) * max(0.0, r - 0.2 - mr)
                    ball(cx + math.cos(a) * rr, yy + random.uniform(-0.1, 0.1), cz + math.sin(a) * rr, mr, random.choice(marble_mats))
                yy += mr * 1.55
                row += 1
            if random.random() < 0.6:
                cyl('cork', cx, sy + h - 0.2, cz, r - 0.12, 1.0, cork, seg=28)
        x = cx + r + random.uniform(0.6, 1.6)

# ---- an apothecary cabinet of little drawers (between shelves and window) -----
CX0, CX1, CY1 = -2.5, 7.5, 13.0
dark_walnut = mat('dark_walnut', lin('#2e1b10'), rough=0.4, coat=0.6)
box('cabinet', CX0, CX1, 0.0, CY1, WALL_Z, WALL_Z + 5.0, dark_walnut)
cols, rows = 3, 6
dw, dh = (CX1 - CX0 - 0.8) / cols, (CY1 - 0.8) / rows
for i in range(cols):
    for j in range(rows):
        x0 = CX0 + 0.4 + i * dw + 0.12
        y0 = 0.4 + j * dh + 0.12
        box(f'drawer{i}{j}', x0, x0 + dw - 0.24, y0, y0 + dh - 0.24, WALL_Z + 5.0, WALL_Z + 5.25, walnut)
        cyl('pull', x0 + (dw - 0.24) / 2, y0 + (dh - 0.24) / 2 - 0.2, WALL_Z + 5.45, 0.22, 0.4, brass, seg=16).rotation_euler = (0, 0, 0)
# jars on top of the cabinet
for k, (jx, jr, jh) in enumerate(((-0.6, 1.3, 3.6), (3.0, 1.6, 4.6), (6.2, 1.0, 2.8))):
    cyl('jar', jx, CY1, WALL_Z + 2.5, jr, jh, glass, seg=40, cap_top=False, solid=0.12)
    yy = CY1 + 0.6
    while yy < CY1 + jh * 0.7:
        for i in range(max(1, int((jr - 0.2) ** 2 / 0.2))):
            a_ = random.uniform(0, 2 * math.pi)
            rr = math.sqrt(random.random()) * max(0.0, jr - 0.65)
            ball(jx + math.cos(a_) * rr, yy, WALL_Z + 2.5 + math.sin(a_) * rr, 0.42, random.choice(marble_mats))
        yy += 0.66
# a little brass table lamp on the desk by the window, glowing under its shade
TLX, TLZ = 9.8, WALL_Z + 3.2
cyl('lampbase', TLX, 0.0, TLZ, 0.9, 0.25, brass, seg=32)
cyl('lampstem', TLX, 0.25, TLZ, 0.12, 4.2, brass, seg=12)
shade = mat('shade', (1.0, 0.85, 0.6), rough=0.6, emit=(1.0, 0.62, 0.3), estr=6.0)
me = bpy.data.meshes.new('shade')
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=32, radius1=1.9, radius2=1.1, depth=2.0)
bm.to_mesh(me)
bm.free()
sh_o = link(bpy.data.objects.new('shade', me))
sh_o.location = G(TLX, 4.6, TLZ)
sh_o.data.materials.append(shade)
sh_o.modifiers.new('solid', 'SOLIDIFY').thickness = 0.06
tlp = bpy.data.lights.new('tablelamp', 'POINT')
tlp.energy = 1400
tlp.color = (1.0, 0.64, 0.32)
tlp.shadow_soft_size = 0.5
link(bpy.data.objects.new('tablelamp', tlp)).location = G(TLX, 4.2, TLZ)

# a picture light over the top shelf
tl = bpy.data.lights.new('top', 'AREA')
tl.shape = 'RECTANGLE'
tl.size, tl.size_y = SH_X1 - SH_X0 - 4, 0.6
tl.energy = 2200
tl.color = (1.0, 0.72, 0.42)
link(bpy.data.objects.new('top', tl)).location = G((SH_X0 + SH_X1) / 2, 22.5, SZ1 - 1.0)

# ---- warm bulbs hanging in front of the wall --------------------------------
for (bx, by, bz) in ((-16.0, 21.0, WALL_Z + 6.0), (-1.0, 17.5, WALL_Z + 8.0), (19.0, 26.5, WALL_Z + 5.0)):
    b = ball(bx, by, bz, 0.6, bulb)
    cyl('wire', bx, by + 0.6, bz, 0.05, 80 - by, wire, seg=8)
    pl = bpy.data.lights.new('bulb', 'POINT')
    pl.energy = 900
    pl.color = (1.0, 0.62, 0.3)
    pl.shadow_soft_size = 0.6
    link(bpy.data.objects.new('bulb', pl)).location = G(bx, by - 1.2, bz)

# the desk lamp's spill, and a dim warm fill
sl = bpy.data.lights.new('lamp', 'SPOT')
sl.energy = 60000
sl.color = (1.0, 0.8, 0.58)
sl.spot_size = math.radians(70)
sl.spot_blend = 0.9
sl.shadow_soft_size = 2.0
so = link(bpy.data.objects.new('lamp', sl))
so.location = G(-14.0, 26.0, 12.0)
dirv = (0 - -14.0, 0 - 26.0, -4 - 12.0)
so.rotation_euler = mathutils.Vector(G(*dirv)).to_track_quat('-Z', 'Y').to_euler()
fl = bpy.data.lights.new('fill', 'AREA')
fl.size = 60
fl.energy = 14000
fl.color = (1.0, 0.82, 0.62)
fo = link(bpy.data.objects.new('fill', fl))
fo.location = G(0, 60, 0)

# ---- the camera ---------------------------------------------------------------
cd = bpy.data.cameras.new('cam')
cd.sensor_fit = 'HORIZONTAL'
cd.sensor_width = 36.0
cd.lens = 18.0 / math.tan(math.radians(HFOV / 2))
cd.shift_y = SHIFT_Y
cd.clip_end = 1000
cd.dof.use_dof = True
cd.dof.focus_distance = FOCUS
dist = CAM[2] - WALL_Z
frame_w = 2 * dist * math.tan(math.radians(HFOV / 2))
# blur diameter at the wall = 2 a (dist - focus) / focus  ->  aperture radius a
a = BLUR * frame_w * FOCUS / (2 * (dist - FOCUS))
cd.dof.aperture_fstop = (cd.lens * 1e-3) / (2 * a)
cam = link(bpy.data.objects.new('cam', cd))
cam.location = G(*CAM)
cam.rotation_euler = (math.radians(90), 0, 0)
sc.camera = cam

sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 90
sc.render.filepath = os.path.join(OUT, NAME + '.jpg')
bpy.ops.render.render(write_still=True)

frame_h = frame_w * H / W
meta = {
    'z': WALL_Z,
    'center': [0.0, CAM[1] + SHIFT_Y * frame_w, WALL_Z],
    'size': [frame_w, frame_h],
    'note': 'plate rendered by tools/blender/render_workshop.py',
}
META = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'render', 'workshopPlate.json')
with open(META if NAME == 'workshop_plate' else os.path.join(OUT, NAME + '.json'), 'w') as f:
    json.dump(meta, f, indent=1)
print('rendered', NAME, meta, 'fstop', cd.dof.aperture_fstop, flush=True)
