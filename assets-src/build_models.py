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

# ---------------------------------------------------------------- people (facing -Y, which becomes +Z in glTF)
def person(style, crowd=False):
    reset()
    skin, hair, top, sleeve = mat("skin", "#7a4b2c", .6), mat("hair", "#17110d", .9), mat("top", "#1f4fbf", .75), mat("sleeve", "#f2f2f2", .75)
    legs, shoe, trim, eye = mat("legs", "#26324a", .85), mat("shoe", "#f4f4f2", .6), mat("trim", "#ffffff", .7), mat("eye", "#120d0a", .25)
    fem = style == "b"; sh, wa, hi = (.185, .125, .165) if fem else (.215, .165, .165)
    torso = [loft("t", [((0, 0, .86), hi, .108), ((0, 0, .93), hi, .115), ((0, 0, 1.06), wa, .102), ((0, 0, 1.22), sh * .93, .122), ((0, 0, 1.36), sh, .112), ((0, .004, 1.43), sh * .72, .085), ((0, .006, 1.47), .07, .064)], top, 14, 1, 2.5)]
    if style == "a":
        torso += [loft("w", [((0, 0, .845), hi + .004, .113), ((0, 0, .895), hi + .008, .12)], trim, 14, 1, 2.5), box("zip", (.012, .01, .46), (0, -.118, 1.13), trim, .003, (.03, 0, 0)), loft("col", [((0, .006, 1.44), .083, .076), ((0, .008, 1.485), .072, .068)], trim, 12, 1)]
    else:
        torso += [box("lapL", (.05, .012, .24), (-.035, -.117, 1.28), top, .004, (.06, .24, 0)), box("lapR", (.05, .012, .24), (.035, -.117, 1.28), top, .004, (.06, -.24, 0)), box("shirt", (.065, .01, .2), (0, -.112, 1.33), trim, .003, (.12, 0, 0))]
    torso.append(loft("neck", [((0, .008, 1.43), .054, .054), ((0, .004, 1.56), .05, .052)], skin, 10, 1)); join("Torso", torso)
    head = [loft("h", [((0, -.012, 1.52), .045, .05), ((0, -.012, 1.55), .078, .083), ((0, -.004, 1.61), .097, .107), ((0, .002, 1.69), .104, .117), ((0, .006, 1.76), .096, .108), ((0, .008, 1.805), .058, .066)], skin, 14, 2),
            ball("nose", .017, (0, -.115, 1.635), skin, (.9, 1.1, 1.3)), ball("eL", .023, (-.1, .008, 1.64), skin, (.5, .8, 1.3)), ball("eR", .023, (.1, .008, 1.64), skin, (.5, .8, 1.3))]
    for s in (-1, 1):
        head += [ball("wh", .0165, (s * .04, -.1, 1.665), trim, (1.15, .55, .9)), ball("ir", .0095, (s * .04, -.109, 1.665), eye, (1, .5, 1.1)), box("br", (.042, .012, .009), (s * .041, -.108, 1.696), hair, .003, (0, s * -.1, s * .16))]
    head.append(box("mouth", (.046, .008, .009), (0, -.104, 1.588), mat("lip", "#6e3329", .6), .003))
    if style == "a":
        import random; random.seed(4)
        head.append(loft("cap", [((0, .03, 1.7), .104, .098), ((0, .014, 1.75), .111, .114), ((0, .01, 1.81), .098, .108), ((0, .01, 1.85), .05, .056)], hair, 12, 1))
        for i in range(64):
            a = i * 2.39996; z = i / 64; r = math.sqrt(max(0, 1 - (z * .98) ** 2)); y = .012 + .112 * r * math.sin(a)
            zz = 1.735 + .12 * z
            if y < -.07 and zz < 1.765: continue
            head.append(ball("c", .023 + random.random() * .007, (.108 * r * math.cos(a), y, zz), hair, sub=1))
    elif style == "b":
        head.append(loft("bob", [((0, .045, 1.52), .108, .085), ((0, .04, 1.6), .122, .1), ((0, .03, 1.7), .12, .112), ((0, .016, 1.78), .112, .118), ((0, .01, 1.835), .07, .078)], hair, 14, 1))
        head.append(loft("fr", [((0, -.052, 1.732), .098, .062), ((0, -.042, 1.79), .096, .075), ((0, -.02, 1.825), .05, .05)], hair, 12, 1))
    else:
        head.append(loft("sh", [((0, .036, 1.65), .104, .089), ((0, .02, 1.74), .11, .112), ((0, .006, 1.8), .102, .118), ((-.012, -.002, 1.843), .06, .076)], hair, 14, 1))
    join("Head", head, (0, 0, 1.5))
    for s, n in ((-1, "R"), (1, "L")):
        x = s * (sh + .028)
        arm = [loft("a", [((x + s * .052, -.03, .9), .034, .035), ((x + s * .05, -.024, .96), .04, .042), ((x + s * .034, 0, 1.14), .046, .049), ((x + s * .006, .002, 1.32), .058, .062), ((x - s * .022, .002, 1.4), .05, .058)], sleeve, 10, 1)]
        if style == "a": arm.append(loft("cuff", [((x + s * .053, -.032, .885), .038, .039), ((x + s * .052, -.03, .92), .041, .042)], trim, 10, 1))
        arm += [loft("hand", [((x + s * .056, -.05, .765), .017, .024), ((x + s * .058, -.045, .8), .025, .04), ((x + s * .055, -.036, .86), .026, .038), ((x + s * .052, -.03, .9), .024, .028)], skin, 8, 1), ball("th", .014, (x + s * .035, -.075, .835), skin, (1, 1, 2), 1)]
        join("Arm" + n, arm, (x - s * .01, 0, 1.37))
        x = s * .083
        leg = [loft("l", [((x + s * .01, .004, .075), .05, .055), ((x + s * .01, .006, .2), .055, .062), ((x + s * .006, 0, .47), .064, .069), ((x, 0, .7), .08, .088), ((x - s * .002, 0, .9), .083, .1)], legs, 10, 1),
               loft("sh", [((x + s * .012, -.05, 0), .05, .125), ((x + s * .012, -.05, .03), .052, .128), ((x + s * .012, -.04, .065), .046, .11), ((x + s * .01, .0, .11), .042, .058)], shoe, 12, 1, 2.6)]
        join("Leg" + n, leg, (x, 0, .88))
    if crowd:   # seen from a distance and drawn a hundred times
        for o in [x for x in bpy.data.objects if x.type == "MESH"]:
            m = o.modifiers.new("d", "DECIMATE"); m.ratio = .28
    export(("crowd-" if crowd else "person-") + style)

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

def car():
    p, g, k, s = mat("paint", "#c3202b", .22, .35), mat("glass", "#12161c", .08, .2), mat("tyre", "#17181a", .85), mat("rim", "#c4c9d0", .25, .9)
    def hull(name, secs, m, sub=2):   # secs along Y: (y, half width, z bottom, z top, top inset)
        v, f = [], []
        for y, w, b, t, i in secs: v += [(-w, y, b), (-w, y, b + (t - b) * .55), (-w + i, y, t), (w - i, y, t), (w, y, b + (t - b) * .55), (w, y, b)]
        n = 6
        for a in range(len(secs) - 1):
            for j in range(n): f.append((a * n + j, a * n + (j + 1) % n, (a + 1) * n + (j + 1) % n, (a + 1) * n + j))
        f += [tuple(reversed(range(n))), tuple(range((len(secs) - 1) * n, len(secs) * n))]
        o = finish(new(name, v, f), m, sub=sub); bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode="OBJECT"); return o
    o = [hull("body", [(-2.28, .72, .34, .5, .1), (-2.2, .86, .22, .66, .12), (-1.5, .97, .18, .78, .16), (-.7, .96, .17, .86, .16), (.6, .97, .17, .9, .16), (1.5, 1.0, .19, .94, .2), (2.1, .92, .26, .92, .2), (2.2, .8, .4, .86, .14)], p),
         hull("cab", [(-.95, .74, .78, .84, .06), (-.25, .76, .8, 1.2, .2), (.45, .76, .82, 1.27, .23), (1.25, .74, .84, 1.12, .22), (1.95, .66, .84, .92, .08)], g)]
    for y in (-1.42, 1.42):
        for x in (-.9, .9):
            o += [cyl("ty", .345, .26, (x, y, .345), k, (0, math.pi / 2, 0), 28, bevel=.03), cyl("ri", .23, .275, (x, y, .345), s, (0, math.pi / 2, 0), 10, bevel=.02), cyl("hub", .07, .285, (x, y, .345), k, (0, math.pi / 2, 0), 10)]
    for x in (-.62, .62): o += [box("hl", (.34, .1, .05), (x, -2.2, .58), mat("lamp", "#e9f3ff", .2, 0, 3), .015, (.5, 0, x * .5)), box("tl", (.5, .04, .04), (x * .75, 2.2, .76), mat("tail", "#ff3028", .3, 0, 2), .01)]
    return o + [box("sp", (1.5, .22, .03), (0, 2.05, 1.03), p, .01, (-.1, 0, 0)), box("dif", (1.4, .1, .16), (0, 2.18, .3), k, .02), box("grl", (1.1, .06, .13), (0, -2.24, .36), k, .02)]

def tree():
    import random; random.seed(2); t = mat("trunk", "#5b4433", .95); g = mat("leaf", "#2f6b34", .95); g2 = mat("leaf2", "#3f8240", .95)
    o = [cyl("t", .11, 1.3, (0, 0, .65), t, r2=.07, seg=8)]
    for i in range(15):
        a = i * 2.4; h = i / 14; r = .62 * (1 - h * .72)
        o.append(ball("l", .52 - h * .22, (r * math.cos(a), r * math.sin(a), 1.35 + h * 1.75), g2 if i % 3 == 0 else g, (1, 1, .82), 1))
    for x in o[1:]:
        for v in x.data.vertices: v.co *= 1 + random.uniform(-.13, .13)
        for p in x.data.polygons: p.use_smooth = False
    return o

def plant():
    g = mat("leaf", "#3b7a3a", .7); o = [cyl("pot", .2, .4, (0, 0, .2), mat("pot", "#e4e1da", .5), r2=.26, seg=20, bevel=.015), cyl("soil", .235, .02, (0, 0, .395), mat("soil", "#33261d", 1), seg=20)]
    for i in range(13):
        a = i * 2.4; L = .75 + .3 * ((i * 7) % 5) / 5; tilt = .3 + .55 * ((i * 3) % 7) / 7; v, f = [], []
        for s in range(6):
            q = s / 5; w = .075 * math.sin(math.pi * min(.97, q * .9 + .1)); out = L * q * math.sin(tilt + q * .5); z = .4 + L * q * math.cos(tilt + q * .5)
            for sd in (-1, 0, 1): v.append((out * math.cos(a) - sd * w * math.sin(a), out * math.sin(a) + sd * w * math.cos(a), z - (0 if sd else .018)))
        for s in range(5):
            for c in range(2): f.append((s * 3 + c, s * 3 + c + 1, s * 3 + c + 4, s * 3 + c + 3))
        o.append(finish(new("lf", v + v, f + [tuple(x + 18 for x in reversed(q)) for q in f]), g))
    return o

def sofa():
    c, l = mat("fabric", "#7d6a57", .95), mat("leg", "#2a221c", .6)
    o = [box("b", (1.9, .82, .24), (0, 0, .28), c, .05), box("bk", (1.9, .22, .52), (0, .34, .6), c, .08)] + [box("ar", (.2, .82, .36), (x, 0, .45), c, .07) for x in (-.9, .9)] + [box("cu", (.76, .62, .16), (x, -.08, .46), c, .05) for x in (-.39, .39)]
    return o + [cyl("l", .025, .16, (x, y, .08), l, seg=8) for x in (-.85, .85) for y in (-.33, .33)]

def table():
    w, s = mat("wood", "#a9794c", .6), mat("steel", "#33363c", .4, .5)
    o = [cyl("top", .5, .045, (0, 0, .74), w, seg=28, bevel=.01), cyl("st", .035, .7, (0, 0, .37), s, seg=10), cyl("ft", .28, .025, (0, 0, .015), s, seg=24)]
    for i in range(3):
        a = i * 2.094 + .5; x, y = .85 * math.cos(a), .85 * math.sin(a)
        o += [cyl("se", .2, .05, (x, y, .46), mat("seat", "#e9e6df", .7), seg=18, bevel=.015), cyl("sp", .022, .44, (x, y, .22), s, seg=8), cyl("sf", .16, .02, (x, y, .01), s, seg=16)]
        b = box("bk", (.34, .03, .24), (x + .19 * math.cos(a), y + .19 * math.sin(a), .72), mat("seat"), .012); b.rotation_euler = (0, 0, a + math.pi / 2); o.append(b)
    return o

def chair():
    c, s = mat("seat", "#2b2f3a", .8), mat("steel", "#8d939c", .35, .7)
    return [box("s", (.46, .44, .06), (0, 0, .45), c, .02), box("b", (.46, .05, .42), (0, .22, .72), c, .02, (-.12, 0, 0))] + [cyl("l", .014, .44, (x, y, .22), s, seg=6) for x in (-.2, .2) for y in (-.18, .18)]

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

os.makedirs(OUT, exist_ok=True)
for s in "abc": person(s); person(s, True)
for n in ("treadmill", "rack", "dumbbells", "car", "tree", "plant", "sofa", "table", "chair", "kiosk", "lamp", "shelf"): model(n, globals()[n])
print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in sorted(os.listdir(OUT))}, "KB")

if "--preview" in sys.argv:
    reset(); files = sorted(os.listdir(OUT)); x = 0
    for i, f in enumerate(files):
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, f))
        for o in set(bpy.data.objects) - before:
            if o.parent is None: o.location.x += (i % 8) * 2.4; o.location.y += (i // 8) * 4.2
    fl = box("fl", (40, 40, .1), (8, 0, -.05), mat("floor", "#b9aa98"), 0)
    sc = bpy.context.scene; cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); cam.location = (3, -15, 9); cam.rotation_euler = (Vector((8.2, 1.5, .4)) - cam.location).to_track_quat("-Z", "Y").to_euler(); cam.data.lens = 34; sc.camera = cam
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 3; sun.data.angle = .2; sun.rotation_euler = (.7, -.4, 0); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.7, .8, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .6
    sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.render.resolution_x = 1600; sc.render.resolution_y = 850; sc.render.filepath = "/tmp/preview.png"; bpy.ops.render.render(write_still=True)
