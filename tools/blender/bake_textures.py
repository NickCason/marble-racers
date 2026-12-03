# Bakes the workshop's PBR textures with Blender (headless, as a Python
# module): walnut and maple wood, saddle leather, brushed steel. Each is a
# seamless tile: every noise is sampled on a 4D torus (u and v each wrapped
# onto a circle), so the image repeats with no seam either way.
#
#   ~/.venvs/blender/bin/python tools/blender/bake_textures.py [size]
#
# Writes public/textures/<name>_albedo.jpg, _normal.jpg, _rough.jpg.

import math
import os
import sys

import bpy

SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'textures')
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    bpy.ops.mesh.primitive_plane_add(size=2)
    return bpy.context.active_object


class G:
    """A little helper for building node graphs."""

    def __init__(self, mat):
        self.nt = mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links
        for node in list(self.n):
            self.n.remove(node)

    def node(self, kind, **props):
        nd = self.n.new(kind)
        for k, v in props.items():
            setattr(nd, k, v)
        return nd

    def link(self, a, b):
        self.l.new(a, b)

    def math(self, op, a, b=None, value=None):
        m = self.node('ShaderNodeMath', operation=op)
        self.feed(m.inputs[0], a)
        if b is not None:
            self.feed(m.inputs[1], b)
        elif value is not None:
            m.inputs[1].default_value = value
        return m.outputs[0]

    def feed(self, sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        else:
            self.link(v, sock)

    def torus(self, u, v, ru, rv, ou=0.0, ov=0.0):
        """4D point on a torus: (cos 2pi u, sin 2pi u) * ru, (cos 2pi v, sin 2pi v) * rv."""
        tu = self.math('MULTIPLY', u, value=2 * math.pi)
        tv = self.math('MULTIPLY', v, value=2 * math.pi)
        x = self.math('ADD', self.math('MULTIPLY', self.math('COSINE', tu), value=ru), value=ou)
        y = self.math('MULTIPLY', self.math('SINE', tu), value=ru)
        z = self.math('ADD', self.math('MULTIPLY', self.math('COSINE', tv), value=rv), value=ov)
        w = self.math('MULTIPLY', self.math('SINE', tv), value=rv)
        c = self.node('ShaderNodeCombineXYZ')
        self.link(x, c.inputs[0])
        self.link(y, c.inputs[1])
        self.link(z, c.inputs[2])
        return c.outputs[0], w

    def noise4(self, vec, w, scale=1.0, detail=4.0, rough=0.55, distort=0.0):
        nz = self.node('ShaderNodeTexNoise', noise_dimensions='4D')
        self.link(vec, nz.inputs['Vector'])
        self.feed(nz.inputs['W'], w)
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = detail
        nz.inputs['Roughness'].default_value = rough
        nz.inputs['Distortion'].default_value = distort
        return nz.outputs['Fac']

    def along(self, u, r, ru, kr, w0=0.0):
        """A point for noise that runs along the grain (u, wrapped) and
        across the growth rings (r): detail that follows the figure."""
        tu = self.math('MULTIPLY', u, value=2 * math.pi)
        c = self.node('ShaderNodeCombineXYZ')
        self.link(self.math('MULTIPLY', self.math('COSINE', tu), value=ru), c.inputs[0])
        self.link(self.math('MULTIPLY', self.math('SINE', tu), value=ru), c.inputs[1])
        self.link(self.math('MULTIPLY', r, value=kr), c.inputs[2])
        return c.outputs[0], w0

    def noise1(self, x, scale=1.0, detail=2.0, rough=0.5):
        nz = self.node('ShaderNodeTexNoise', noise_dimensions='1D')
        self.feed(nz.inputs['W'], x)
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = detail
        nz.inputs['Roughness'].default_value = rough
        return nz.outputs['Fac']

    def ramp(self, fac, stops):
        r = self.node('ShaderNodeValToRGB')
        self.feed(r.inputs['Fac'], fac)
        els = r.color_ramp.elements
        while len(els) > 1:
            els.remove(els[-1])
        els[0].position, els[0].color = stops[0][0], (*stops[0][1], 1.0)
        for pos, col in stops[1:]:
            e = els.new(pos)
            e.color = (*col, 1.0)
        return r.outputs['Color']

    def mix(self, a, b, fac, blend='MIX'):
        m = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self.feed(m.inputs['Factor'], fac)
        self.link(a, m.inputs['A'])
        self.link(b, m.inputs['B'])
        return m.outputs['Result']


def hexrgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # to linear
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def bake(obj, mat, name, albedo, height, rough, bump_strength=0.6, rough_lo=0.3, rough_hi=0.6):
    g = G(mat)
    # (rebuild: G cleared the nodes; the caller's sockets are from a graph we
    # build fresh here - so take builders, not sockets)
    out = g.node('ShaderNodeOutputMaterial')
    bsdf = g.node('ShaderNodeBsdfPrincipled')
    g.link(bsdf.outputs[0], out.inputs['Surface'])
    tc = g.node('ShaderNodeTexCoord')
    sep = g.node('ShaderNodeSeparateXYZ')
    g.link(tc.outputs['UV'], sep.inputs[0])
    u, v = sep.outputs[0], sep.outputs[1]
    col = albedo(g, u, v)
    h = height(g, u, v)
    rgh = rough(g, u, v)
    g.link(col, bsdf.inputs['Base Color'])
    bump = g.node('ShaderNodeBump')
    bump.inputs['Strength'].default_value = bump_strength
    bump.inputs['Distance'].default_value = 0.02
    g.link(h, bump.inputs['Height'])
    g.link(bump.outputs['Normal'], bsdf.inputs['Normal'])
    rr = g.node('ShaderNodeMapRange')
    g.link(rgh, rr.inputs['Value'])
    rr.inputs['To Min'].default_value = rough_lo
    rr.inputs['To Max'].default_value = rough_hi
    g.link(rr.outputs['Result'], bsdf.inputs['Roughness'])
    sc = bpy.context.scene
    for kind, suffix, colorspace in (('DIFFUSE', 'albedo', 'sRGB'), ('NORMAL', 'normal', 'Non-Color'), ('ROUGHNESS', 'rough', 'Non-Color')):
        img = bpy.data.images.new(f'{name}_{suffix}', SIZE_W, SIZE_H)
        img.colorspace_settings.name = colorspace
        tex = g.node('ShaderNodeTexImage')
        tex.image = img
        g.nt.nodes.active = tex
        tex.select = True
        if kind == 'DIFFUSE':
            sc.render.bake.use_pass_direct = False
            sc.render.bake.use_pass_indirect = False
            sc.render.bake.use_pass_color = True
        bpy.ops.object.bake(type=kind, normal_space='TANGENT', margin=0)
        img.filepath_raw = os.path.join(OUT, f'{name}_{suffix}.jpg')
        img.file_format = 'JPEG'
        sc.render.image_settings.quality = 88
        img.save()
        g.n.remove(tex)
        print('baked', name, suffix, flush=True)


def wood(dark, mid, light, rings=20.0, arch=0.24, depth=0.3, curl=0.0, pores=1.0, streak=0.5, board=False, aspect=1.0):
    """Flat-sawn boards. The growth rings are cylinders round the pith, which
    runs nearly along the board; the board's face slices them at a depth that
    rises and falls along its length. So the rings show as nested arches - the
    cathedral - down the middle of the tile and as close straight lines
    toward its edges. Each ring darkens slowly through its earlywood into a
    band of latewood, then starts again sharply. Ring widths vary year to
    year, a few rings are darker than others, and the fibres, pores and
    mineral streaks all follow the rings. Optional curl: ripples across the
    grain (flame / tiger figure) that shimmer as the light moves.

    A tile repeats both ways, so its slice depth has to rise and fall: the
    arches close into long flames, pointed one way. board=True bakes one
    whole plank instead (aspect = its length / width, u along it): the depth
    just rises along the plank, the way a real flat-sawn board is cut, and
    the arches nest one inside the next down its length."""
    A = aspect

    def geo(g, u, v):
        # slow wander of the arch's centre line and depth
        p1, w1 = g.torus(u, v, 0.42 * (A * 0.5 if board else A), 0.42)
        n1 = g.noise4(p1, w1, scale=1.3, detail=1.5 if board else 3.0, rough=0.5)
        # (a whole board's wander is gentler: its lines run long and smooth)
        p2, w2 = g.torus(u, v, 1.1 * (A * 0.45 if board else A), 0.9, 5.0, 3.0)
        n2 = g.noise4(p2, w2, scale=1.0, detail=1.5 if board else 4.0, rough=0.5 if board else 0.55)
        c1 = g.math('SUBTRACT', n1, value=0.5)
        c2 = g.math('SUBTRACT', n2, value=0.5)
        vw = g.math('ADD', v, g.math('MULTIPLY', c1, value=0.14))
        vw = g.math('ADD', vw, g.math('MULTIPLY', c2, value=0.035))
        if board:
            y2 = g.math('MULTIPLY', g.math('SUBTRACT', vw, value=0.5), value=2.0)
            s2 = g.math('MULTIPLY', y2, y2)
            d = g.math('ADD', g.math('MULTIPLY', u, value=arch), value=depth)
        else:
            s = g.math('SINE', g.math('MULTIPLY', g.math('SUBTRACT', vw, value=0.5), value=math.pi))
            s2 = g.math('MULTIPLY', s, s)
            # a skewed wave: the slice climbs slowly and drops back quicker,
            # so each closed figure is a flame - long one way, blunt the other
            tu = g.math('MULTIPLY', u, value=2 * math.pi)
            su = g.math('SINE', g.math('ADD', tu, g.math('MULTIPLY', g.math('SINE', tu), value=0.75)))
            d = g.math('ADD', g.math('MULTIPLY', su, value=arch / 2), value=depth + arch / 2)
        d = g.math('ADD', d, g.math('MULTIPLY', c1, value=0.07 if board else 0.12))
        d = g.math('ADD', d, g.math('MULTIPLY', c2, value=0.03 if board else 0.06))
        r = g.math('SQRT', g.math('ADD', s2, g.math('MULTIPLY', d, d)))
        # year-to-year ring widths
        ph = g.math('ADD', g.math('MULTIPLY', r, value=rings), g.math('MULTIPLY', g.math('SUBTRACT', g.noise1(r, scale=5.0, detail=2.0), value=0.5), value=2.2))
        # and a fine fibrous jitter, so a ring's edge is torn, not drawn
        pj, wj = g.along(u, r, 2.4 * A, 260.0, g.math('MULTIPLY', v, value=40.0))
        ph = g.math('ADD', ph, g.math('MULTIPLY', g.math('SUBTRACT', g.noise4(pj, wj, scale=1.0, detail=3.0, rough=0.6), value=0.5), value=0.16))
        p = g.math('FRACT', ph)
        return r, ph, p, c1, c2

    def ring_tone(g, ph):
        # some years darker than others
        return g.ramp(g.noise1(g.math('FLOOR', ph), scale=0.73, detail=0.0), [(0.3, (0.86, 0.85, 0.84)), (0.7, (1.06, 1.04, 1.02))])

    def fibres(g, u, r):
        pf, wf = g.along(u, r, 0.9 * A, 70.0, 3.0)
        return g.noise4(pf, wf, scale=1.0, detail=3.0, rough=0.6)

    def hair(g, u, r, v):
        # the finest fibres: hairlines along the grain, seen up close
        ph, wh = g.along(u, r, 3.2 * A, 420.0, g.math('MULTIPLY', v, value=90.0))
        return g.noise4(ph, wh, scale=1.0, detail=2.0, rough=0.6)

    def pore_mask(g, u, r, p, v=None):
        # (fine across the board too, or where the rings run parallel to the
        # surface - an arch's tip - the pores would smear into streaks)
        pp, wp = g.along(u, r, 7.0 * A, 520.0, g.math('MULTIPLY', v, value=260.0) if v is not None else 7.0)
        n = g.noise4(pp, wp, scale=1.0, detail=1.0)
        m = g.ramp(n, [(0.62, (0.0, 0.0, 0.0)), (0.7, (1.0, 1.0, 1.0))])
        # pores crowd the earlywood
        early = g.ramp(p, [(0.0, (1.0, 1.0, 1.0)), (0.5, (0.8, 0.8, 0.8)), (0.85, (0.25, 0.25, 0.25)), (1.0, (0.2, 0.2, 0.2))])
        return g.math('MULTIPLY', g.math('MULTIPLY', m, early), value=pores)

    def curl_wave(g, u, c1, c2):
        # ripples across the grain, bunched and spread, strong in places and
        # all but gone in others
        ph = g.math('ADD', g.math('MULTIPLY', u, value=26.0 * A), g.math('ADD', g.math('MULTIPLY', c1, value=4.5), g.math('MULTIPLY', c2, value=2.0)))
        wv = g.math('SINE', g.math('MULTIPLY', ph, value=2 * math.pi))
        pk, wk = g.torus(u, 0.0, 0.7 * A, 0.0, 13.0, 2.0)
        k = g.ramp(g.noise4(pk, wk, scale=1.4, detail=1.0), [(0.3, (0.15, 0.15, 0.15)), (0.65, (1.0, 1.0, 1.0))])
        return g.math('MULTIPLY', wv, k)

    def albedo(g, u, v):
        r, ph, p, c1, c2 = geo(g, u, v)
        ringc = g.ramp(p, [(0.0, hexrgb(light)), (0.5, hexrgb(light)), (0.8, hexrgb(mid)), (0.92, hexrgb(dark)), (0.985, hexrgb(dark)), (1.0, hexrgb(mid))])
        col = g.mix(ringc, ring_tone(g, ph), 1.0, 'MULTIPLY')
        fib = fibres(g, u, r)
        col = g.mix(col, g.ramp(fib, [(0.25, (0.8, 0.78, 0.76)), (0.75, (1.04, 1.03, 1.02))]), 1.0, 'MULTIPLY')
        col = g.mix(col, g.ramp(hair(g, u, r, v), [(0.3, (0.86, 0.85, 0.84)), (0.7, (1.06, 1.05, 1.04))]), 1.0, 'MULTIPLY')
        # mineral streaks: long soft darker runs along the grain
        ps, ws = g.along(u, r, 0.55 * A, 9.0, 11.0)
        st = g.noise4(ps, ws, scale=1.0, detail=2.0)
        k = streak
        col = g.mix(col, g.ramp(st, [(0.52, (1.0, 1.0, 1.0)), (0.72, (1.0 - 0.3 * k, 1.0 - 0.3 * k, 1.0 - 0.26 * k))]), 1.0, 'MULTIPLY')
        # a slow drift of tone across the board
        pd, wd = g.torus(u, v, 0.5 * A, 0.5, 6.0, 1.0)
        drift = g.noise4(pd, wd, scale=1.2, detail=2.0)
        col = g.mix(col, g.ramp(drift, [(0.3, (0.88, 0.86, 0.84)), (0.7, (1.07, 1.04, 1.0))]), 1.0, 'MULTIPLY')
        if curl:
            cw = curl_wave(g, u, c1, c2)
            col = g.mix(col, g.ramp(cw, [(0.0, (1.0 - 0.09 * curl,) * 3), (1.0, (1.0 + 0.06 * curl,) * 3)]), 1.0, 'MULTIPLY')
        pm = pore_mask(g, u, r, p, v)
        porec = g.ramp(pm, [(0.0, (1.0, 1.0, 1.0)), (1.0, (0.45, 0.4, 0.36))])
        return g.mix(col, porec, 1.0, 'MULTIPLY')

    def height(g, u, v):
        r, ph, p, c1, c2 = geo(g, u, v)
        late = g.ramp(p, [(0.0, (0.0, 0.0, 0.0)), (0.7, (0.25, 0.25, 0.25)), (0.88, (1.0, 1.0, 1.0)), (1.0, (0.85, 0.85, 0.85))])
        fib = fibres(g, u, r)
        h = g.math('ADD', g.math('MULTIPLY', late, value=0.3), g.math('MULTIPLY', fib, value=0.45))
        h = g.math('ADD', h, g.math('MULTIPLY', hair(g, u, r, v), value=0.3))
        h = g.math('SUBTRACT', h, g.math('MULTIPLY', pore_mask(g, u, r, p, v), value=0.55))
        if curl:
            h = g.math('ADD', h, g.math('MULTIPLY', curl_wave(g, u, c1, c2), value=0.22 * curl))
        return h

    def rough(g, u, v):
        r, ph, p, c1, c2 = geo(g, u, v)
        late = g.ramp(p, [(0.0, (0.55, 0.55, 0.55)), (0.85, (0.3, 0.3, 0.3)), (1.0, (0.35, 0.35, 0.35))])
        return g.math('ADD', late, g.math('MULTIPLY', pore_mask(g, u, r, p, v), value=0.6))

    return albedo, height, rough


def leather(base, dark):
    def albedo(g, u, v):
        p, w = g.torus(u, v, 4.0, 4.0)
        vor = g.node('ShaderNodeTexVoronoi', voronoi_dimensions='4D', feature='F2')
        g.link(p, vor.inputs['Vector'])
        g.link(w, vor.inputs['W'])
        vor.inputs['Scale'].default_value = 3.0
        cells = g.ramp(vor.outputs['Distance'], [(0.0, hexrgb(dark)), (0.35, hexrgb(base)), (1.0, hexrgb(base))])
        p2, w2 = g.torus(u, v, 1.0, 1.0, 9.0, 2.0)
        blotch = g.noise4(p2, w2, scale=1.4, detail=3.0)
        return g.mix(cells, g.ramp(blotch, [(0.3, (0.75, 0.75, 0.75)), (0.7, (1.0, 1.0, 1.0))]), 1.0, 'MULTIPLY')

    def height(g, u, v):
        p, w = g.torus(u, v, 4.0, 4.0)
        vor = g.node('ShaderNodeTexVoronoi', voronoi_dimensions='4D', feature='F2')
        g.link(p, vor.inputs['Vector'])
        g.link(w, vor.inputs['W'])
        vor.inputs['Scale'].default_value = 3.0
        return vor.outputs['Distance']

    def rough(g, u, v):
        p, w = g.torus(u, v, 1.0, 1.0, 9.0, 2.0)
        return g.noise4(p, w, scale=2.0, detail=2.0)

    return albedo, height, rough


def steel():
    def albedo(g, u, v):
        return g.ramp(0.5, [(0.0, hexrgb('#b9bec6')), (1.0, hexrgb('#b9bec6'))])

    def height(g, u, v):
        # brushing: very long fine streaks along u
        p, w = g.torus(u, v, 0.3, 40.0)
        return g.noise4(p, w, scale=1.0, detail=6.0, rough=0.7)

    def rough(g, u, v):
        p, w = g.torus(u, v, 0.3, 14.0, 2.0, 3.0)
        return g.noise4(p, w, scale=1.0, detail=3.0)

    return albedo, height, rough


def run(name, fns, size=None, **kw):
    global SIZE_W, SIZE_H
    SIZE_W, SIZE_H = size or (SIZE, SIZE)
    obj = reset()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bake(obj, mat, name, *fns, **kw)


if __name__ == '__main__':
    which = os.environ.get('ONLY', 'walnut,maple,plank,leather,steel').split(',')
    if 'walnut' in which:
        run('walnut', wood('#472a18', '#5e3b22', '#7f5537'), bump_strength=0.45, rough_lo=0.28, rough_hi=0.6)
    if 'maple' in which:
        run('maple', wood('#c09a66', '#d9b98a', '#ecd5ae', rings=14.0, arch=0.2, curl=1.0, pores=0.25, streak=0.15), bump_strength=0.35, rough_lo=0.26, rough_hi=0.5)
    if 'plank' in which:
        # one whole walnut plank for the workbench top, 4 times as long as wide
        run('plank', wood('#462a18', '#5e3b22', '#80563a', rings=22.0, arch=0.36, depth=0.3, board=True, aspect=4.0),
            size=(SIZE * 4, SIZE), bump_strength=0.45, rough_lo=0.28, rough_hi=0.6)
    if 'leather' in which:
        run('leather', leather('#6b3a1f', '#3a1c0c'), bump_strength=0.45, rough_lo=0.45, rough_hi=0.7)
    if 'steel' in which:
        run('steel', steel(), bump_strength=0.25, rough_lo=0.18, rough_hi=0.34)
    print('done', flush=True)
