"""Builds the 3D models used by the web app. Run: python3 assets-src/build_models.py (needs `pip install bpy`)."""
import math, os, sys
import bpy
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "public", "models")
MATS = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()

def mat(name, hexcol="#cccccc", rough=0.7, metal=0.0, emit=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    c = [int(hexcol[i:i+2], 16) / 255 for i in (1, 3, 5)]
    lin = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*lin, 1); b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*lin, 1); MATS[name] = m; return m

def finish(o, m, smooth=True, bevel=0.0, sub=0):
    o.data.materials.append(m)
    if bevel: b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2; b.limit_method = "ANGLE"
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    for p in o.data.polygons: p.use_smooth = smooth
    return o

def new(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def loft(name, rings, m, seg=12, sub=1, power=2.0):
    """rings: (centre, radius x, radius y) from bottom to top. power > 2 squares the outline off."""
    v, f = [], []
    for c, rx, ry in rings:
        for i in range(seg):
            a = 2 * math.pi * i / seg; ca, sa = math.cos(a), math.sin(a)
            v.append((c[0] + rx * math.copysign(abs(ca) ** (2 / power), ca), c[1] + ry * math.copysign(abs(sa) ** (2 / power), sa), c[2]))
    for r in range(len(rings) - 1):
        for i in range(seg):
            j = (i + 1) % seg; f.append((r * seg + i, r * seg + j, (r + 1) * seg + j, (r + 1) * seg + i))
    f.append(tuple(reversed(range(seg)))); f.append(tuple(range((len(rings) - 1) * seg, len(rings) * seg)))
    return finish(new(name, v, f), m, sub=sub)

def box(name, size, at, m, bevel=0.02, rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    v = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = finish(new(name, v, f), m, smooth=False, bevel=min(bevel, min(size) * .45)); o.location = at; o.rotation_euler = rot; return o

def cyl(name, r, depth, at, m, rot=(0, 0, 0), seg=16, r2=None, bevel=0.0):
    r2 = r if r2 is None else r2; v, f = [], []
    for z, rr in ((-depth / 2, r), (depth / 2, r2)): v += [(rr * math.cos(2 * math.pi * i / seg), rr * math.sin(2 * math.pi * i / seg), z) for i in range(seg)]
    f = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)] + [tuple(reversed(range(seg))), tuple(range(seg, 2 * seg))]
    o = new(name, v, f); finish(o, m, smooth=False, bevel=bevel)
    for p in o.data.polygons[:seg]: p.use_smooth = True
    o.location = at; o.rotation_euler = rot; return o

def bar(name, a, b, r, m, seg=10):
    a, b = Vector(a), Vector(b); o = cyl(name, r, (b - a).length, (a + b) / 2, m, seg=seg); o.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler(); return o

def ball(name, r, at, m, scale=(1, 1, 1), sub=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=at); o = bpy.context.object; o.name = name; o.scale = scale
    return finish(o, m)

def join(name, objs, origin=(0, 0, 0)):
    dg = bpy.context.evaluated_depsgraph_get(); verts = []
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH"); bpy.ops.object.join()
    o = bpy.context.object; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.data.transform(__import__("mathutils").Matrix.Translation(-Vector(origin))); o.location = origin; o.name = o.data.name = name
    return o

def export(name):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_apply=True, export_yup=True, export_texcoords=False, export_animations=False, export_cameras=False, export_lights=False)

# ---------------------------------------------------------------- objects
def model(name, build):
    reset(); objs = build(); join(name, objs); export(name)

def treadmill():
    k, s, d, r = mat("black", "#17181b", .5), mat("steel", "#a9afb8", .35, .7), mat("belt", "#2a2b2f", .95), mat("accent", "#c92a2a", .5)
    o = [box("deck", (.82, 1.9, .16), (0, 0, .13), k, .03), box("belt", (.54, 1.7, .02), (0, .05, .215), d, .004), box("hood", (.78, .36, .2), (0, -.82, .24), k, .06)]
    for x in (-.36, .36): o += [bar("up", (x, -.72, .2), (x, -.86, 1.3), .035, s), bar("rail", (x, -.84, 1.12), (x, -.2, 1.02), .022, k), box("side", (.1, 1.7, .03), (x, .05, .22), s, .008), box("st", (.1, 1.2, .012), (x, .05, .238), r, .002)]
    return o + [box("con", (.78, .1, .36), (0, -.9, 1.38), k, .03, (-.35, 0, 0)), box("scr", (.5, .02, .24), (0, -.853, 1.4), mat("screen", "#4da3ff", .3, 0, 1.4), .004, (-.35, 0, 0)), bar("grip", (-.36, -.8, 1.15), (.36, -.8, 1.15), .02, s)]

def plate(o, x, y, z, m, r=.22, n=1):
    for i in range(n): o.append(cyl("p", r, .045, (x + math.copysign(i * .055, x), y, z), m, (0, math.pi / 2, 0), 24, bevel=.008))

def rack():
    k, s, r = mat("frame", "#202226", .45, .3), mat("steel", "#b4bac3", .3, .8), mat("accent", "#c92a2a", .5)
    o = []
    for x in (-.6, .6):
        for y in (-.55, .55): o.append(box("post", (.08, .08, 2.3), (x, y, 1.15), k, .01))
        o += [box("foot", (.1, 1.4, .08), (x, 0, .04), k, .01), box("topb", (.08, 1.1, .08), (x, 0, 2.28), k, .01), box("saf", (.06, 1.1, .07), (x, 0, .72), r, .01), box("hook", (.07, .13, .05), (x, -.62, 1.4), r, .01)]
    o += [box("crossb", (1.2, .08, .1), (0, .55, .3), k, .01), bar("pull", (-.6, -.5, 2.27), (.6, -.5, 2.27), .02, s), bar("bar", (-1.1, -.66, 1.45), (1.1, -.66, 1.45), .016, s)]
    for x in (-.82, .82): plate(o, x, -.66, 1.45, k, .225, 2)
    for x in (-.72, .72): plate(o, x, .55, 1.0, r, .2, 1); plate(o, x, .55, .55, k, .2, 1)
    v = mat("vinyl", "#1b1c1f", .6); o += [box("pad", (.3, .85, .09), (0, .1, .46), v, .03), box("bk", (.3, .75, .09), (0, -.12, .5), v, .03), bar("bl", (0, .45, .42), (0, .45, .03), .03, k), bar("b2", (0, -.35, .45), (0, -.35, .03), .03, k), box("bf", (.45, .07, .05), (0, .47, .03), k, .01), box("bg", (.45, .07, .05), (0, -.35, .03), k, .01)]
    return o

def dumbbells():
    k, s = mat("frame", "#202226", .45, .3), mat("steel", "#b4bac3", .3, .8); o = []
    for x in (-.95, .95): o += [box("p", (.07, .5, .06), (x, 0, .03), k, .01), box("u", (.07, .07, 1.05), (x, .16, .52), k, .01)]
    for t, z in enumerate((.32, .66, 1.0)):
        o.append(box("shelf", (1.9, .32, .035), (0, .02 + t * .05, z), k, .008, (.22, 0, 0)))
        for i in range(6):
            x = -.78 + i * .31; r = .075 - t * .014
            o.append(bar("h", (x - .1, .02 + t * .05, z + .1), (x + .1, .02 + t * .05, z + .1), .014, s, 8))
            for q in (-.09, .09): o.append(cyl("d", r, .07, (x + q, .02 + t * .05, z + .1), mat("rubber", "#26272b", .8), (0, math.pi / 2, 0), 10, bevel=.01))
    return o

def sheet(name, rows, m, thick=.012, sub=2):
    """A thin moulded shell from rows of points."""
    n = len(rows[0]); v = [p for r in rows for p in r]; f = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(rows) - 1) for j in range(n - 1)]
    o = finish(new(name, v, f), m); t = o.modifiers.new("t", "SOLIDIFY"); t.thickness = thick; t.offset = 0; q = o.modifiers.new("q", "SUBSURF"); q.levels = q.render_levels = sub; return o
def table():
    w, s = mat("oakwood", "#c79a66", .5), mat("steel", "#2f3238", .38, .6)
    return [cyl("top", .43, .028, (0, 0, .735), w, seg=48, bevel=.008), cyl("co", .05, .02, (0, 0, .712), s, seg=20), cyl("st", .032, .7, (0, 0, .36), s, seg=16), cyl("ft", .27, .014, (0, 0, .008), s, seg=40, bevel=.005)]
def cafechair():
    """Moulded shell on beech legs. The sitter faces -y (forward)."""
    c, w, s = mat("shell", "#f0eee8", .42), mat("beech", "#c9a274", .5), mat("steel", "#2f3238", .4, .6)
    prof = [(-.225, .425, .20, .0), (-.215, .452, .215, .004), (-.1, .447, .23, .014), (.05, .437, .23, .02), (.15, .445, .222, .026), (.2, .50, .215, .034), (.222, .60, .215, .05), (.245, .72, .205, .05), (.262, .80, .175, .036), (.267, .825, .14, .03)]
    rows = [[(x * hw, y - (abs(x) ** 2.2) * (lift * .9 if z > .48 else 0), z + (abs(x) ** 2.4) * (lift * 1.5 if z < .48 else 0)) for x in (-1, -.72, -.36, 0, .36, .72, 1)] for y, z, hw, lift in prof]
    o = [sheet("sh", rows, c, sub=1)]
    for x in (-1, 1):
        for y in (-1, 1): o.append(cyl("l", .0125, .455, (x * .175, y * .165 + .01, .215), w, (-y * .2, x * .17, 0), 12, r2=.016))
        o.append(bar("r", (x * .15, -.14, .41), (x * .15, .15, .41), .008, s, 8))
    o += [bar("r", (-.15, y, .41), (.15, y, .41), .008, s, 8) for y in (-.13, .14)]; return o
def cushion(name, size, at, m, rot=(0, 0, 0), puff=.05, sub=1, n=7):
    x, y, z = (q / 2 for q in size); v, f = [], []
    for t in (-1, 1):
        for i in range(n):
            for j in range(n): a, b = 2 * i / (n - 1) - 1, 2 * j / (n - 1) - 1; k = (1 - a ** 4) * (1 - b ** 4); v.append((a * x * (1 - .015 * b * b), b * y * (1 - .015 * a * a), t * (z * (.72 if max(abs(a), abs(b)) == 1 else .96) + puff * k * .5)))
    g = lambda t, i, j: t * n * n + i * n + j
    for i in range(n - 1):
        for j in range(n - 1): f += [(g(1, i, j), g(1, i + 1, j), g(1, i + 1, j + 1), g(1, i, j + 1)), (g(0, i, j), g(0, i, j + 1), g(0, i + 1, j + 1), g(0, i + 1, j))]
    for i in range(n - 1): f += [(g(0, i, 0), g(0, i + 1, 0), g(1, i + 1, 0), g(1, i, 0)), (g(0, i + 1, n - 1), g(0, i, n - 1), g(1, i, n - 1), g(1, i + 1, n - 1)), (g(0, 0, i + 1), g(0, 0, i), g(1, 0, i), g(1, 0, i + 1)), (g(0, n - 1, i), g(0, n - 1, i + 1), g(1, n - 1, i + 1), g(1, n - 1, i))]
    o = finish(new(name, v, f), m, sub=sub); o.location = at; o.rotation_euler = rot; return o
def sofa():
    """Low modern two-seater. Sitters face -y."""
    c, d, w = mat("wool", "#5d6d6b", .95), mat("woold", "#53625f", .95), mat("beech", "#8b6240", .5)
    o = [box("base", (1.98, .84, .16), (0, .02, .24), d, .03)] + [cushion("seat", (.87, .72, .17), (x, -.05, .4), c, puff=.045) for x in (-.44, .44)] + [cushion("back", (.87, .46, .19), (x, .29, .665), c, (math.radians(74), 0, 0), .06) for x in (-.44, .44)]
    o += [box("bk", (1.98, .13, .5), (0, .42, .5), d, .05)] + [box("arm", (.13, .86, .42), (x, .02, .4), d, .05) for x in (-.96, .96)]
    o += [cushion("pil", (.42, .4, .1), (x, .13, .66), mat("acc", "#c9763d", .9), (math.radians(66), 0, r), .05) for x, r in ((-.68, .12),)]
    return o + [cyl("l", .013, .17, (x, y, .085), w, seg=12, r2=.02) for x in (-.85, .85) for y in (-.3, .34)]
def coffeetable():
    w, s = mat("walnutw", "#6f4a30", .45), mat("steel", "#2f3238", .38, .6)
    return [cyl("t", .5, .03, (0, 0, .36), w, seg=56, bevel=.01)] + [bar("l", (.3 * math.cos(a), .3 * math.sin(a), .345), (.4 * math.cos(a), .4 * math.sin(a), 0), .012, s, 10) for a in (.5, 2.6, 4.7)] + [box("m", (.21, .28, .012), (.12, .1, .384), mat("mag", "#d6d1c5", .4), .002, (0, 0, .4)), box("m2", (.2, .27, .008), (.13, .09, .394), mat("mag2", "#b4532a", .4), .002, (0, 0, .7)), cyl("c", .036, .07, (-.2, -.12, .41), mat("cup", "#f4f2ec", .3), seg=22, r2=.042), cyl("sa", .07, .008, (-.2, -.12, .379), mat("cup"), seg=26)]
def chair():
    """Upholstered conference chair. The sitter faces -y."""
    c, s = mat("seat", "#2f3a56", .92), mat("steel", "#aab0b8", .28, .9)
    o = [cushion("s", (.47, .46, .07), (0, -.01, .455), c, puff=.03, sub=0, n=9), cushion("b", (.45, .4, .05), (0, .245, .73), c, (math.radians(80), 0, 0), .03, 0, 9)]
    for x in (-.235, .235):
        o += [bar("f", (x, -.2, .43), (x * 1.04, -.23, 0), .011, s, 10), bar("bk", (x, .17, .43), (x * 1.04, .25, 0), .011, s, 10), bar("r", (x, -.2, .425), (x, .2, .425), .011, s, 10), bar("u", (x, .19, .42), (x * .92, .275, .9), .011, s, 10)]
    return o + [bar("c", (-.235, y, .42), (.235, y, .42), .009, s, 8) for y in (-.18, .17)]

def kiosk():
    k = mat("body", "#1b1e25", .35, .2)
    return [box("ba", (.6, .42, .05), (0, 0, .025), k, .015), box("b", (.56, .14, 1.9), (0, 0, 1.0), k, .03), box("s", (.46, .01, 1.2), (0, -.073, 1.2), mat("screen", "#4da3ff", .3, 0, 1.1), .004)]

def lamp():
    k = mat("body", "#22252b", .4, .4)
    return [cyl("b", .16, .03, (0, 0, .015), k, seg=20), cyl("p", .016, 1.6, (0, 0, .82), k, seg=8), cyl("sh", .2, .26, (0, 0, 1.68), mat("glow", "#ffe2b0", .6, 0, 1.6), r2=.13, seg=20)]

def shelf():
    w = mat("body", "#e8e6e1", .6); cols = ["#c92a2a", "#1f6fb5", "#e8a11c", "#1f7a3d", "#6b7079"]
    o = [box("s", (.04, .36, 1.7), (x, 0, .85), w, .006) for x in (-.6, .6)] + [box("h", (1.2, .36, .035), (0, 0, z), w, .006) for z in (.1, .5, .9, 1.3, 1.68)] + [box("bk", (1.2, .02, 1.6), (0, .17, .88), w, .004)]
    for r, z in enumerate((.1, .5, .9, 1.3)):
        for i in range(5): h = .17 + .1 * ((i * 3 + r) % 3) / 3; o.append(box("i", (.15, .16, h), (-.45 + i * .225, -.02, z + .02 + h / 2), mat("i%d" % ((i + r) % 5), cols[(i + r) % 5], .6), .01))
    return o


def screen(o, w, h, at, col="#3f7fd0", rot=(0, 0, 0)): o.append(box("scr", (w, .012, h), at, mat("screen" + col, col, .25, 0, 1.1), .003, rot))
def rower():
    k, s = mat("black", "#17181b", .5), mat("steel", "#b4bac3", .3, .85)
    o = [box("rail", (.09, 2.0, .07), (0, .25, .36), s, .015), cyl("fly", .27, .17, (0, -.86, .42), k, (0, math.pi / 2, 0), 32, bevel=.02), cyl("cage", .2, .19, (0, -.86, .42), mat("mesh", "#3a3d43", .5, .5), (0, math.pi / 2, 0), 32), box("seat", (.3, .24, .06), (0, .35, .45), k, .025), box("f1", (.62, .07, .05), (0, 1.2, .03), k, .012), bar("l", (0, 1.2, .04), (0, 1.15, .36), .03, k), box("f2", (.6, .08, .05), (0, -.95, .03), k, .012), bar("arm", (0, -.78, .6), (0, -.5, 1.12), .025, k), box("mon", (.24, .04, .2), (0, -.5, 1.17), k, .015, (-.3, 0, 0)), bar("h", (-.24, -.42, .72), (.24, -.42, .72), .016, s), bar("cb", (0, -.6, .62), (0, -.42, .72), .006, k)]
    screen(o, .18, .13, (0, -.476, 1.175), rot=(-.3, 0, 0))
    for x in (-.17, .17): o.append(box("ft", (.12, .05, .32), (x, -.45, .4), k, .012, (.75, 0, 0)))
    return o
def cable():
    k, s, r = mat("frame", "#202226", .42, .3), mat("steel", "#b4bac3", .3, .85), mat("accent", "#c92a2a", .5); o = []
    for x in (-.85, .85):
        o += [box("p", (.1, .12, 2.25), (x, .1, 1.12), k, .012), box("g", (.24, .32, 1.55), (x, .22, .86), mat("shroud", "#2b2d32", .35, .2), .02), box("ft", (.12, 1.0, .07), (x, -.05, .035), k, .012), cyl("pu", .07, .05, (x, -.02, 2.02), s, (0, math.pi / 2, 0), 20), box("sl", (.13, .16, .18), (x, .02, 1.25), r, .015), bar("cab", (x, -.05, 2.0), (x * .9, -.1, 1.32), .005, k, 6), bar("hd", (x * .9 - .07, -.12, 1.27), (x * .9 + .07, -.12, 1.27), .016, k)]
        for i in range(14): o.append(box("w", (.17, .13, .05), (x, .05, .22 + i * .058), s if i % 7 == 6 else k, .006))
    return o + [box("t", (1.8, .12, .12), (0, .1, 2.26), k, .012), bar("b1", (-.4, .0, 2.17), (.4, .0, 2.17), .018, s), box("br", (.5, .03, .2), (0, .03, 2.05), r, .01)]
def kettlebells():
    k = mat("rubber", "#232428", .6); o = [box("s", (1.5, .45, .06), (0, 0, .5), mat("frame", "#202226", .45, .3), .012)] + [box("l", (.06, .42, .5), (x, 0, .25), mat("frame"), .01) for x in (-.68, .68)]; cs = ["#c92a2a", "#e0a020", "#2465b5", "#2f8a4a", "#6b3fa0"]
    for i in range(5):
        x = -.56 + i * .28; r = .075 + i * .009; o += [ball("b", r, (x, 0, .53 + r * .92), k, (1, 1, .95), 3), cyl("rg", r * .55, .012, (x, 0, .53 + r * 1.78), mat("c%d" % i, cs[i], .5), seg=20)]
        o += [bar("h", (x + math.cos(a) * r * .72, 0, .53 + r * 1.55 + math.sin(a) * r * 1.05), (x + math.cos(a + .45) * r * .72, 0, .53 + r * 1.55 + math.sin(a + .45) * r * 1.05), .014, k, 8) for a in (0, .45, .9, 1.35, 1.8, 2.25, 2.7)]
    return o
def robot():
    w, d, y = mat("shell", "#eceef0", .32), mat("joint", "#2a2d33", .45, .3), mat("accent", "#2f57c9", .4)
    p = [(0, 0, .28), (0, 0, .62), (0, -.42, 1.38), (.0, -1.02, 1.12), (0, -1.2, .82)]
    o = [cyl("base", .34, .12, (0, 0, .06), d, seg=32, bevel=.015), cyl("b2", .24, .3, (0, 0, .24), w, r2=.2, seg=32, bevel=.02), cyl("wa", .245, .03, (0, 0, .2), y, seg=32)]
    for i, r in ((1, .19), (2, .15), (3, .115)): o += [cyl("j", r, r * 2.3, p[i], d, (0, math.pi / 2, 0), 32, bevel=.015), cyl("jc", r * .8, r * 2.44, p[i], w, (0, math.pi / 2, 0), 32, bevel=.015)]
    def limb(a, b, r0, r1): x = bar("li", a, b, 1, w, 20); x.scale = (1, 1, 1); bpy.data.objects.remove(x); v = Vector(b) - Vector(a); q = cyl("li", r0, v.length, (Vector(a) + Vector(b)) / 2, w, seg=24, r2=r1, bevel=.02); q.rotation_euler = v.to_track_quat("Z", "Y").to_euler(); return q
    o += [limb(p[1], p[2], .13, .1), limb(p[2], p[3], .1, .075), limb(p[3], p[4], .06, .05), cyl("wr", .07, .08, p[4], y, seg=24, bevel=.01), box("gr", (.16, .07, .06), (0, -1.21, .755), d, .01)] + [box("fi", (.025, .05, .16), (x, -1.21, .66), d, .008) for x in (-.06, .06)] + [bar("ho", (.17, .02, .5), (.15, -.4, 1.2), .017, d, 8), bar("h2", (.13, -.45, 1.42), (.1, -.95, 1.2), .014, d, 8)]
    return o
def espresso():
    s, k, c = mat("steel", "#cdd1d6", .2, .95), mat("black", "#18191c", .4), mat("copper", "#b86b3c", .25, .9)
    o = [box("b", (1.0, .56, .2), (0, 0, .15), s, .03), box("body", (1.0, .34, .42), (0, .11, .44), s, .05), box("top", (1.02, .58, .05), (0, 0, .67), k, .015), box("tr", (.86, .3, .02), (0, -.13, .26), k, .005), box("p", (.98, .012, .12), (0, -.065, .58), c, .004)] + [cyl("ft", .03, .06, (x, y, .03), k, seg=12) for x in (-.42, .42) for y in (-.2, .2)]
    for x in (-.24, .24): o += [cyl("g", .06, .08, (x, -.13, .48), s, seg=24, bevel=.008), cyl("pf", .045, .035, (x, -.13, .43), k, seg=20), bar("ha", (x, -.17, .43), (x, -.36, .41), .014, k, 10), cyl("cu", .035, .055, (x, -.13, .3), mat("cup", "#f4f1ea", .3), seg=20, r2=.045)]
    for x in (-.43, .43): o += [bar("st", (x, -.08, .55), (x * 1.02, -.2, .3), .008, s, 8), cyl("kn", .03, .04, (x, -.09, .6), k, (math.pi / 2, 0, 0), 16)]
    for i in range(4):
        for j in range(5): o.append(cyl("c", .033, .05, (-.36 + i * .1 + .18 * (j % 2 == 9), -.18 + j * .09, .72), mat("cup"), seg=16, r2=.04))
    return o
def server():
    k, d = mat("frame", "#1b1d22", .4, .4), mat("unit", "#2b2e35", .45, .5); o = [box("c", (.62, .9, 2.0), (0, .05, 1.0), k, .015)]
    import random; random.seed(3)
    for i in range(17):
        z = .16 + i * .108; o.append(box("u", (.5, .03, .092), (0, -.41, z), d, .004))
        for j in range(6): o.append(box("l", (.012, .006, .012), (-.21 + j * .022, -.428, z + .02), mat("led%d" % (random.random() > .25), "#46e08a" if random.random() > .25 else "#58a6ff", .3, 0, 5), .001))
        o.append(box("v", (.24, .005, .05), (.09, -.427, z), mat("vent", "#121317", .8), .001))
    return o
def charger():
    w, k = mat("shell", "#eef0f2", .3), mat("black", "#17191d", .35); o = [box("p", (.62, .4, 1.95), (0, 0, .98), w, .06), box("f", (.5, .03, 1.2), (0, -.2, 1.25), k, .02), box("b", (.72, .5, .06), (0, 0, .03), k, .015), box("st", (.62, .02, .035), (0, -.205, .56), mat("light", "#37e08c", .3, 0, 5), .004)]
    screen(o, .36, .5, (0, -.222, 1.52)); 
    for s in (-1, 1):
        o += [box("ho", (.09, .1, .22), (s * .34, -.1, 1.1), k, .02), cyl("pl", .04, .16, (s * .35, -.17, 1.12), k, (.9, 0, 0), 16)]; pts = [(s * .36, -.2, 1.05), (s * .47, -.24, .75), (s * .48, -.2, .42), (s * .41, -.12, .28), (s * .34, -.06, .42)]
        o += [bar("ca", pts[i], pts[i + 1], .018, k, 10) for i in range(4)] + [ball("cj", .018, q, k) for q in pts[1:4]]
    return o
def battery():
    w, k = mat("shell", "#f0f1f2", .35), mat("black", "#1c1e23", .4); o = [box("b", (.95, .4, .1), (0, 0, .05), k, .012)]
    for i in range(4): o += [box("m", (.9, .36, .34), (0, 0, .29 + i * .37), w, .025), box("s", (.9, .365, .012), (0, 0, .475 + i * .37), mat("gap", "#2f9e7a", .4), .002), box("l", (.16, .006, .018), (.3, -.181, .36 + i * .37), mat("led", "#46e08a", .3, 0, 4), .002)]
    return o + [box("t", (.92, .38, .05), (0, 0, 1.6), k, .015)]
def heatpump():
    w, k = mat("shell", "#e9ebec", .4), mat("grille", "#24272c", .5); o = [box("b", (1.15, .45, 1.25), (0, 0, .72), w, .04)] + [box("f", (.1, .45, .09), (x, 0, .045), k, .01) for x in (-.4, .4)]
    o += [cyl("r", .46, .04, (-.06, -.23, .74), k, (math.pi / 2, 0, 0), 48, bevel=.008), cyl("h", .09, .06, (-.06, -.245, .74), w, (math.pi / 2, 0, 0), 24)]
    for r in (.14, .2, .26, .32, .38, .44):
        n = 36; o += [bar("g", (-.06 + r * math.cos(a * 2 * math.pi / n), -.262, .74 + r * math.sin(a * 2 * math.pi / n)), (-.06 + r * math.cos((a + 1) * 2 * math.pi / n), -.262, .74 + r * math.sin((a + 1) * 2 * math.pi / n)), .005, w, 5) for a in range(n)]
    for i in range(5): a = i * 1.257 + .2; o.append(box("bl", (.36, .012, .15), (-.06 + .24 * math.cos(a), -.253, .74 + .24 * math.sin(a)), mat("blade", "#3a3e45", .5), .003, (.5, -a, 0)))
    return o
def monitor():
    w, k = mat("shell", "#eef1f3", .35), mat("dark", "#20252d", .4); o = [cyl("b", .3, .05, (0, 0, .07), w, seg=5, bevel=.01), bar("p", (0, 0, .08), (0, 0, 1.1), .025, mat("steel", "#b4bac3", .3, .8)), box("m", (.62, .16, .46), (0, 0, 1.33), w, .04), box("bs", (.3, .24, .06), (0, 0, .95), w, .015)] + [cyl("wh", .04, .03, (.27 * math.cos(i * 1.257), .27 * math.sin(i * 1.257), .04), k, (0, math.pi / 2, i * 1.257), 14) for i in range(5)]
    screen(o, .54, .36, (0, -.082, 1.345), "#0c1a22")
    import random
    for r, c in ((.12, "#4be08a"), (.02, "#5fc3ff"), (-.08, "#ffd24d")):
        pts = [(-.24 + i * .02, -.092, 1.345 + r + (.05 if i % 9 == 4 else -.02 if i % 9 == 5 else .004 * math.sin(i))) for i in range(18)]; o += [bar("tr", pts[i], pts[i + 1], .0025, mat("t" + c, c, .3, 0, 4), 5) for i in range(17)]; o.append(box("nu", (.07, .004, .045), (.2, -.09, 1.345 + r), mat("t" + c), .002))
    return o
def speakers():
    k, c = mat("cab", "#1d1e22", .45), mat("cone", "#33363c", .7); o = []
    for x in (-.75, .75):
        o += [box("s", (.42, .42, 1.15), (x, 0, .58), k, .02), cyl("c1", .16, .03, (x, -.21, .4), c, (math.pi / 2, 0, 0), 36, bevel=.006), cyl("d1", .06, .05, (x, -.215, .4), k, (math.pi / 2, 0, 0), 24, r2=.03), cyl("c2", .12, .03, (x, -.21, .78), c, (math.pi / 2, 0, 0), 36, bevel=.006), cyl("d2", .045, .05, (x, -.215, .78), k, (math.pi / 2, 0, 0), 24, r2=.02), cyl("t", .045, .03, (x, -.212, 1.03), mat("tw", "#8d939c", .3, .8), (math.pi / 2, 0, 0), 24)]
    return o + [box("mx", (.7, .5, .1), (0, 0, .82), k, .015, (.12, 0, 0)), box("tb", (.8, .55, .04), (0, 0, .74), mat("wood", "#a9794c", .6), .01)] + [box("l", (.05, .05, .73), (x, y, .365), k, .006) for x in (-.36, .36) for y in (-.22, .22)] + [box("fa", (.02, .035, .015), (-.28 + i * .062, -.12 + (i * 7 % 5) * .03, .885), mat("cap", "#e5e7ea", .4), .003, (.12, 0, 0)) for i in range(10)] + [cyl("kn", .012, .02, (-.28 + i * .062, .08 + j * .05, .9), mat("cap"), (.12, 0, 0), 12) for i in range(10) for j in range(3)]
def filters():
    s, b = mat("steel", "#c6ccd3", .25, .9), mat("blue", "#1f8fb8", .35); o = [box("b", (1.5, .5, .1), (0, 0, .05), mat("frame", "#2a2d33", .5), .01)]
    for i, x in enumerate((-.5, 0, .5)): o += [cyl("t", .19, 1.1, (x, 0, .72), b if i == 1 else s, seg=32, bevel=.03), ball("d", .19, (x, 0, 1.27), b if i == 1 else s, (1, 1, .45), 3), cyl("v", .05, .1, (x, 0, 1.38), s, seg=20), cyl("g", .055, .03, (x, -.2, 1.0), mat("dial", "#f3f3f1", .4), (math.pi / 2, 0, 0), 24)] + [bar("l", (x + .14 * math.cos(a), .14 * math.sin(a), .1), (x + .12 * math.cos(a), .12 * math.sin(a), .2), .015, s, 8) for a in (.6, 2.6, 4.7)]
    return o + [bar("p1", (-.5, 0, 1.43), (.5, 0, 1.43), .028, s, 14), bar("p2", (-.7, .12, .3), (.7, .12, .3), .028, s, 14)]
def washer():
    w, k = mat("shell", "#f0f1f2", .3), mat("dark", "#1b1d22", .25); o = [box("b", (.62, .6, .86), (0, 0, .45), w, .025), box("p", (.6, .012, .12), (0, -.3, .82), k, .004), cyl("r", .22, .04, (0, -.31, .42), mat("chrome", "#c9ced5", .18, .95), (math.pi / 2, 0, 0), 48, bevel=.012), cyl("g", .17, .05, (0, -.32, .42), k, (math.pi / 2, 0, 0), 48, r2=.12), cyl("kn", .03, .03, (.0, -.315, .82), mat("chrome"), (math.pi / 2, 0, 0), 24)]; screen(o, .13, .05, (.19, -.307, .82)); return o
def printer():
    w, k = mat("shell", "#dfe2e6", .4), mat("dark", "#23262c", .4); o = [box("b", (1.9, .55, .42), (0, 0, 1.0), w, .05), box("l", (1.7, .02, .16), (0, -.275, 1.02), k, .01), box("e", (.3, .5, .3), (.95, -.02, 1.0), k, .04)] + [box("lg", (.09, .6, .8), (x, 0, .42), k, .012) for x in (-.8, .8)] + [box("ft", (.12, .85, .06), (x, 0, .03), k, .01) for x in (-.8, .8)]; screen(o, .2, .13, (.95, -.28, 1.05))
    for i, c in enumerate(("#d6336c", "#f59f00", "#2f9e44", "#1c7ed6", "#7048e8")): o.append(box("pr", (.3, .006, .82), (-.62 + i * .305, -.3, .62), mat("ink" + c, c, .5), .001))
    return o
def turbine():
    w = mat("shell", "#f2f3f3", .3); o = [cyl("b", .3, .05, (0, 0, .025), mat("dark", "#2a2d33", .5), seg=32, bevel=.01), cyl("t", .05, 1.9, (0, 0, 1.0), w, seg=20, r2=.028), loft("n", [((0, .16, 1.96), .03, .03), ((0, .1, 1.97), .045, .045)], w)]; o.append(box("na", (.09, .32, .1), (0, 0, 1.97), w, .03)); o.append(ball("hu", .055, (0, -.18, 1.97), w, (1, 1.3, 1)))
    for i in range(3):
        a = i * 2.094 + .3; pts = [(r, .055 * (1 - r / .95) ** .8 + .012) for r in (.05, .2, .4, .6, .8, .9)]; v = []
        for r, c in pts:
            for s, y in ((-1, .008), (1, -.012)): v.append((r * math.sin(a) + s * c * math.cos(a), -.19 + y, 1.97 + r * math.cos(a) - s * c * math.sin(a)))
        f = [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(5)]; x = new("bl", v, f); finish(x, w); m = x.modifiers.new("so", "SOLIDIFY"); m.thickness = .014; o.append(x)
    return o
def glass():
    s = mat("frame", "#c8ccd1", .3, .85); o = [box("b", (1.5, .5, .06), (0, 0, .03), mat("dark", "#2a2d33", .5), .01)]
    for i, c in enumerate(("#8fd0ee", "#3f86c9", "#1b2f4d")):
        x = -.48 + i * .48; o += [box("g", (.4, .02, 1.5), (x, 0, .86), mat("glass" + c, c, .06, .3), .002)] + [box("f", (.022, .05, 1.56), (x + d, 0, .86), s, .003) for d in (-.21, .21)] + [box("f", (.44, .05, .022), (x, 0, z), s, .003) for z in (.09, 1.63)]
    return o
def laptop():
    s, k = mat("alu", "#b9bdc4", .35, .8), mat("dark", "#17181c", .4); o = [box("b", (.33, .23, .014), (0, 0, .01), s, .005), box("k", (.28, .1, .003), (0, .03, .018), k, .001), box("l", (.33, .01, .215), (0, .135, .12), s, .004, (-.28, 0, 0))]; screen(o, .305, .19, (0, .129, .121), "#e8eef7", (-.28, 0, 0)); return o
def stool():
    s = mat("steel", "#c2c7ce", .22, .95); return [cyl("s", .19, .07, (0, 0, .72), mat("seat", "#22252b", .55), seg=28, bevel=.025), cyl("p", .026, .66, (0, 0, .36), s, seg=14), cyl("b", .21, .025, (0, 0, .014), s, seg=36, bevel=.008)] + [bar("r", (.15 * math.cos(a * .524), .15 * math.sin(a * .524), .27), (.15 * math.cos((a + 1) * .524), .15 * math.sin((a + 1) * .524), .27), .009, s, 6) for a in range(12)] + [bar("q", (0, 0, .27), (.15 * math.cos(a), .15 * math.sin(a), .27), .008, s, 6) for a in (.3, 2.4, 4.5)]
def armlight():
    s = mat("alu", "#c4c8ce", .35, .8); return [bar("a", (0, 0, 0), (0, -.42, .06), .011, s, 8), cyl("h", .055, .11, (0, -.46, .02), mat("dark", "#24272d", .45), (-.75, 0, 0), 18, r2=.04), cyl("l", .048, .006, (0, -.424, -.022), mat("lamp", "#fff3dc", .3, 0, 9), (-.75, 0, 0), 18)]
def bin_(): return [cyl("b", .17, .62, (0, 0, .31), mat("steel", "#aeb4bb", .32, .85), seg=28, r2=.19, bevel=.01), cyl("t", .185, .05, (0, 0, .64), mat("dark", "#22252b", .5), seg=28, bevel=.01)]
def bench():
    w, s = mat("wood", "#a9794c", .55), mat("dark", "#2b2e34", .4, .4); return [box("s", (2.0, .1, .05), (0, -.18 + i * .12, .45), w, .012) for i in range(4)] + [box("l", (.06, .5, .42), (x, 0, .21), s, .01) for x in (-.8, .8)]
EXHIBITS = ["treadmill", "rower", "rack", "cable", "dumbbells", "kettlebells", "robot", "espresso", "server", "charger", "battery", "heatpump", "monitor", "speakers", "filters", "washer", "printer", "turbine", "glass"]
PROPS = ["laptop", "stool", "armlight", "bench", "table", "chair", "cafechair", "sofa", "coffeetable", "kiosk", "lamp", "shelf"]
def photo(name):
    """A studio product photo, used on booth walls and brochures."""
    sc = bpy.context.scene; o = [x for x in bpy.data.objects if x.type == "MESH"][0]; bb = [o.matrix_world @ Vector(c) for c in o.bound_box]; lo = Vector([min(b[i] for b in bb) for i in range(3)]); hi = Vector([max(b[i] for b in bb) for i in range(3)]); ce = (lo + hi) / 2; r = (hi - lo).length / 2
    v = [(-30, -30, lo.z), (30, -30, lo.z)]; f = []; 
    for i in range(13): a = i / 12 * math.pi / 2; y = 2.4 * r + 2.5 * r * math.sin(a); z = lo.z + 2.5 * r * (1 - math.cos(a)); v += [(-30, y, z), (30, y, z)]
    v += [(-30, 4.9 * r, lo.z + 30), (30, 4.9 * r, lo.z + 30)]; f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(v) // 2 - 1)]; finish(new("cyc", v, f), mat("cyc", "#dfe3e8", .6))
    def area(at, size, e, col=(1, 1, 1)):
        l = bpy.data.objects.new("a", bpy.data.lights.new("a", "AREA")); l.data.size = size; l.data.energy = e; l.data.color = col; l.location = at; l.rotation_euler = (ce - Vector(at)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(l)
    k = r * r; area(ce + Vector((-2.4 * r, -2.6 * r, 2.8 * r)), 1.8 * r, 330 * k, (1, .97, .93)); area(ce + Vector((3 * r, -1.2 * r, 1.4 * r)), 1.4 * r, 120 * k, (.86, .93, 1)); area(ce + Vector((.6 * r, 2.2 * r, 3 * r)), 1.2 * r, 220 * k)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); cam.data.lens = 70; d = Vector((.62, -1, .34)).normalized(); cam.location = ce + d * r * 4.6; cam.rotation_euler = (ce - cam.location).to_track_quat("-Z", "Y").to_euler(); sc.camera = cam
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.75, .82, .92, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .35
    sc.render.engine = "CYCLES"; sc.cycles.samples = 40; sc.cycles.use_denoising = True; sc.render.resolution_x = sc.render.resolution_y = 640; sc.view_settings.view_transform = "AgX"; sc.view_settings.exposure = .3; sc.render.image_settings.file_format = "WEBP"; sc.render.image_settings.quality = 86; sc.render.filepath = os.path.join(OUT, "..", "photos", name + ".webp"); bpy.ops.render.render(write_still=True)
if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(OUT, "..", "photos"), exist_ok=True); only = [a for a in sys.argv[1:] if not a.startswith("-")]
    for n in EXHIBITS + PROPS + ["bin"]:
        if only and n not in only: continue
        reset(); join(n, globals()[n if n != "bin" else "bin_"]()); export(n)
        if n in EXHIBITS and "--no-photos" not in sys.argv: photo(n)
    print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in sorted(os.listdir(OUT))}, "KB")
