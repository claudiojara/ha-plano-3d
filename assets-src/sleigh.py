"""
Builds the `xmas.moment` sleigh (original, stylized design): a curled sleigh with gold trim, a sack of presents,
a seated gift-bringer, a guiding lantern on a pole ahead of the team and two pairs of reindeer, then exports a
small GLB and an optional test render.

Run headless (Blender 5.2), then shrink it with glTF Transform (dedup + KHR_mesh_quantization; no Draco or
meshopt: their decoders weigh more than they save here) into the release asset the card fetches:
    blender -b -P assets-src/sleigh.py -- --out /tmp/sleigh.glb [--render shots/sleigh.png]
    npx @gltf-transform/cli@4 dedup /tmp/sleigh.glb /tmp/sleigh-d.glb
    npx @gltf-transform/cli@4 quantize --quantize-normal 8 /tmp/sleigh-d.glb assets/ha-plano-3d-sleigh.glb

Frame: Blender +X is the flight direction, +Z up; the glTF export turns it into +X forward, +Y up (the frame of
sleigh-scene.ts). Metres. The origin is the middle of the sleigh, under its runners; the reindeer go ahead (+X).

Few draw calls: colours live in a vertex colour attribute and there are only two materials (matte and gold), and
the whole model is two meshes: `sleigh` (everything that never moves) and `team` (everything that does), skinned
rigidly to a small armature whose bones are the animated nodes (no deforming rig: each vertex follows one bone,
except the reins, which blend from the hand to their reindeer's collar through a sag bone). 2 meshes × 2 materials
= 4 draw calls.

Clips:
- «trot» (TROT_FRAMES at FPS, loops seamlessly): legs swing in diagonal pairs, bodies bob and pitch, heads and
  antlers nod against the bob, the four reindeer out of step (PHASES), the reins tighten and slacken, the sack and
  the hat's pompom bounce.
- «wave» (WAVE_FRAMES, played once by the card at the close pass): the gift-bringer raises the free arm and waves.

Empty nodes the card lights with additive sprites: `glow_lantern` (the lantern's glass) and `glow_bell_1`..`4`
(the collar bells, children of their reindeer's bone so they follow the trot).
"""
import argparse
import math
import sys

import bpy
from mathutils import Vector

FPS = 24
TROT_FRAMES = 12  # one stride = 0.5 s

# ---------------------------------------------------------------------------------------------------- arguments


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, help="GLB output path")
    ap.add_argument("--render", help="optional PNG test render")
    return ap.parse_args(argv)


# ---------------------------------------------------------------------------------------------------- helpers

MATS = {}


def mat(name, color, rough=0.6, metal=0.0, emit=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1.0)
        b.inputs["Emission Strength"].default_value = emit
    MATS[name] = m
    return m


def srgb(hexv):
    """#rrggbb -> linear rgb (Principled BSDF works in linear)."""
    out = []
    for i in (0, 2, 4):
        c = int(hexv[1 + i : 3 + i], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def assign(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return obj


def smooth(obj, angle=40):
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.modifiers.new("ws", "WEIGHTED_NORMAL") if False else None
    try:
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except Exception:
        pass
    return obj


def sphere(name, loc, scale, m, seg=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    return smooth(assign(o, m))


def cube(name, loc, size, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    return assign(o, m)


def cyl_between(name, a, b, r, m, verts=8, r2=None):
    a, b = Vector(a), Vector(b)
    d = b - a
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return smooth(assign(o, m), 65)


def tube(name, pts, r, m, res=4, bevel_res=2, smooth_curve=True):
    """A round tube along 3D points (a Bezier with auto handles, or a poly line)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = res
    cu.bevel_depth = r
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    if smooth_curve:
        sp = cu.splines.new("BEZIER")
        sp.bezier_points.add(len(pts) - 1)
        for bp, p in zip(sp.bezier_points, pts):
            bp.co = p
            bp.handle_left_type = bp.handle_right_type = "AUTO"
    else:
        sp = cu.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for pp, p in zip(sp.points, pts):
            pp.co = (*p, 1)
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    return o


def to_mesh(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    return bpy.context.object


def join(name, objs):
    objs = [to_mesh(o) if o.type != "MESH" else o for o in objs]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:  # bake modifiers (bevels, booleans) before joining
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    j = bpy.context.object
    j.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return j


def set_origin(o, point):
    cur = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = point
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cur


def parent(child, par):
    m = child.matrix_world.copy()
    child.parent = par
    child.matrix_world = m


# ---------------------------------------------------------------------------------------------------- palette

bpy.ops.wm.read_factory_settings(use_empty=True)  # before the materials: a reset would delete them
RED = mat("sleigh_red", srgb("#b3202a"), 0.45)
RED_DARK = mat("sleigh_red_dark", srgb("#7d1520"), 0.55)
GOLD = mat("gold", srgb("#e0a83a"), 0.3, 0.8)
WOOD = mat("runner_wood", srgb("#3a2a22"), 0.7)
SUIT = mat("suit_red", srgb("#c62a2f"), 0.7)
WHITE = mat("fur_white", srgb("#f4efe6"), 0.9)
SKIN = mat("skin", srgb("#f0b896"), 0.7)
BLACK = mat("black", srgb("#1d1a1a"), 0.5)
MITTEN = mat("mitten_green", srgb("#2e6b3f"), 0.8)
SACK = mat("sack", srgb("#8a6a45"), 0.95)
GIFT_G = mat("gift_green", srgb("#2fa84f"), 0.5)
GIFT_B = mat("gift_blue", srgb("#3d7bd9"), 0.5)
DEER = mat("deer_brown", srgb("#8b5a3c"), 0.85)
DEER_LIGHT = mat("deer_light", srgb("#d9b48a"), 0.9)
ANTLER = mat("antler", srgb("#e8d3a8"), 0.7)
HOOF = mat("hoof", srgb("#2a211c"), 0.6)
LANTERN_GLASS = mat("lantern_glass", srgb("#ffd36b"), 0.3)

# ---------------------------------------------------------------------------------------------------- sleigh

PROFILE = [  # side silhouette (x forward, z up), clockwise from the back bottom
    (-0.58, 0.14), (0.42, 0.14), (0.6, 0.24), (0.7, 0.44), (0.66, 0.62), (0.55, 0.66), (0.5, 0.56),
    (0.36, 0.44), (-0.18, 0.44), (-0.4, 0.58), (-0.46, 0.84), (-0.58, 0.88), (-0.66, 0.66), (-0.66, 0.3),
]
HALF_W = 0.28


def sleigh_body():
    cu = bpy.data.curves.new("body", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = HALF_W
    cu.bevel_depth = 0.025
    cu.bevel_resolution = 2
    cu.resolution_u = 5
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(PROFILE) - 1)
    for bp, (x, z) in zip(sp.bezier_points, PROFILE):
        bp.co = (x, z, 0)
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    sp.use_cyclic_u = True
    o = bpy.data.objects.new("body", cu)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (math.radians(90), 0, 0)  # profile plane x-y -> x-z, extrusion along y
    cu.materials.append(RED)
    body = to_mesh(o)
    bpy.ops.object.transform_apply(rotation=True)
    # seat well: carve the inside, leaving walls ~4 cm
    cav = cube("cavity", (-0.06, 0, 0.78), (0.86, 2 * HALF_W - 0.1, 0.7), RED_DARK)
    b = body.modifiers.new("well", "BOOLEAN")
    b.operation = "DIFFERENCE"
    b.object = cav
    b.solver = "EXACT"
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier="well")
    bpy.data.objects.remove(cav)
    body.data.materials.append(RED_DARK)  # inside faces (pointing up/in) get the darker red
    for p in body.data.polygons:
        if p.center.z < 0.84 and abs(p.center.y) < HALF_W - 0.03 and -0.5 < p.center.x < 0.38 and p.center.z > 0.2:
            p.material_index = 1
    return smooth(body, 35)


def gold_trim():
    parts = []
    top = [(-0.6, 0.86), (-0.47, 0.82), (-0.4, 0.6), (-0.18, 0.47), (0.36, 0.47), (0.52, 0.58), (0.58, 0.66)]
    for s in (1, -1):
        parts.append(tube("trim", [(x, s * (HALF_W + 0.012), z) for x, z in top], 0.016, GOLD))
        # a swirl on each side panel
        sw = [(-0.3 + 0.12 * math.cos(a), s * (HALF_W + 0.01), 0.3 + 0.07 * math.sin(a)) for a in [i * 0.7 for i in range(10)]]
        parts.append(tube("swirl", [(x + 0.03 * i, y, z) for i, (x, y, z) in enumerate(sw)], 0.009, GOLD))
    return parts


def runners():
    parts = []
    path = [(-0.72, 0.03), (-0.2, 0.0), (0.5, 0.0), (0.82, 0.08), (0.9, 0.25), (0.8, 0.34), (0.72, 0.27)]
    for s in (1, -1):
        y = s * 0.24
        parts.append(tube("runner", [(x, y, z) for x, z in path], 0.02, GOLD, res=6))
        for x in (-0.42, 0.0, 0.36):
            parts.append(cyl_between("strut", (x, y, 0.02), (x, y, 0.16), 0.016, WOOD, verts=6))
    return parts


def sack():
    """The sack of presents (it bounces: a part of the team mesh, on the `sack` bone)."""
    parts = [sphere("sack", (-0.38, 0, 0.72), (0.24, 0.22, 0.28), SACK, seg=14, rings=10)]
    parts.append(cyl_between("neck", (-0.42, 0, 0.94), (-0.46, 0, 1.06), 0.07, SACK, verts=10, r2=0.1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.014, major_segments=14, minor_segments=5, location=(-0.43, 0, 0.97))
    parts.append(smooth(assign(bpy.context.object, GOLD)))
    return parts


def gifts():
    parts = []
    for (w, h, d, x, y, z, rz, m) in [
        (0.16, 0.14, 0.16, -0.2, 0.15, 0.95, 18, GIFT_G),
        (0.13, 0.17, 0.13, -0.24, -0.14, 0.96, -12, GIFT_B),
    ]:
        g = cube("gift", (x, y, z), (w, d, h), m)
        g.rotation_euler = (0, 0, math.radians(rz))
        parts.append(g)
        for size in ((w + 0.006, 0.025, h + 0.006), (0.025, d + 0.006, h + 0.006)):
            rb = cube("ribbon", (x, y, z), size, GOLD)
            rb.rotation_euler = (0, 0, math.radians(rz))
            parts.append(rb)
    return parts


X0 = 0.12  # the gift-bringer's middle (x)
REIN_HAND = (X0 + 0.33, 0.12, 0.7)  # every rein ends in the left mitten: the right arm is free to wave
SHOULDER_R = (X0 + 0.02, -0.17, 0.78)
POM_PIVOT = (X0 - 0.09, 0, 1.15)


def rider():
    """A round, cheerful gift-bringer seated mid-sleigh: the still parts, the waving right arm and the pompom."""
    x0 = X0
    still = [
        sphere("coat", (x0, 0, 0.66), (0.2, 0.21, 0.24), SUIT, seg=16, rings=10),
        cyl_between("belt", (x0, 0, 0.6), (x0, 0, 0.66), 0.205, BLACK, verts=16),
        cube("buckle", (x0 + 0.2, 0, 0.63), (0.02, 0.07, 0.05), GOLD),
        cyl_between("hem", (x0, 0, 0.44), (x0, 0, 0.49), 0.18, WHITE, verts=16),
        sphere("head", (x0 + 0.02, 0, 0.98), (0.1, 0.1, 0.1), SKIN, seg=14, rings=9),
        sphere("beard", (x0 + 0.07, 0, 0.9), (0.08, 0.11, 0.11), WHITE, seg=12, rings=8),
        sphere("moustache_l", (x0 + 0.12, 0.035, 0.955), (0.025, 0.04, 0.018), WHITE, seg=8, rings=5),
        sphere("moustache_r", (x0 + 0.12, -0.035, 0.955), (0.025, 0.04, 0.018), WHITE, seg=8, rings=5),
        sphere("nose", (x0 + 0.12, 0, 0.98), (0.02, 0.02, 0.02), SKIN, seg=8, rings=5),
        sphere("eye_l", (x0 + 0.105, 0.04, 1.01), (0.012, 0.012, 0.014), BLACK, seg=6, rings=4),
        sphere("eye_r", (x0 + 0.105, -0.04, 1.01), (0.012, 0.012, 0.014), BLACK, seg=6, rings=4),
        cyl_between("hat", (x0 + 0.01, 0, 1.04), (x0 - 0.12, 0, 1.2), 0.1, SUIT, verts=12, r2=0.02),
        cyl_between("brim", (x0 + 0.012, 0, 1.03), (x0 + 0.005, 0, 1.075), 0.105, WHITE, verts=14),
    ]
    pom = [sphere("pom", (x0 - 0.13, 0, 1.2), (0.035, 0.035, 0.035), WHITE, seg=8, rings=6)]
    arm = []
    for s in (1, -1):
        sh = (x0 + 0.02, s * 0.17, 0.78)
        hand = (x0 + 0.3, s * 0.12, 0.7)
        part = [
            cyl_between("arm", sh, hand, 0.045, SUIT, verts=8),
            cyl_between("cuff", (x0 + 0.25, s * 0.13, 0.71), (x0 + 0.28, s * 0.125, 0.705), 0.05, WHITE, verts=8),
            sphere("mitten", hand, (0.045, 0.04, 0.04), MITTEN, seg=8, rings=6),
        ]
        (still if s > 0 else arm).extend(part)
        still.append(cyl_between("boot", (x0 + 0.15, s * 0.09, 0.47), (x0 + 0.36, s * 0.09, 0.3), 0.05, BLACK, verts=8))
    return still, arm, pom


LANTERN = (2.95, 0, 0.86)  # the lantern's glass, ahead of the front pair


def lantern():
    """A gold lantern hanging from a pole that rises from the shaft's tip, ahead of the team."""
    lx, ly, lz = LANTERN
    parts = [
        tube("pole", [(2.2, 0, 0.56), (2.6, 0, 0.82), (2.95, 0, 1.0)], 0.012, GOLD, res=4, bevel_res=1),
        cyl_between("hook", (lx, ly, 1.0), (lx, ly, 0.93), 0.006, GOLD, verts=6),
        cyl_between("glass", (lx, ly, lz - 0.05), (lx, ly, lz + 0.05), 0.04, LANTERN_GLASS, verts=10),
        cyl_between("cap", (lx, ly, lz + 0.05), (lx, ly, lz + 0.085), 0.055, GOLD, verts=10, r2=0.012),
        cyl_between("base", (lx, ly, lz - 0.065), (lx, ly, lz - 0.05), 0.05, GOLD, verts=10),
    ]
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        x, y = lx + 0.042 * math.cos(a), ly + 0.042 * math.sin(a)
        parts.append(cyl_between("bar", (x, y, lz - 0.05), (x, y, lz + 0.05), 0.005, GOLD, verts=4))
    return parts


# ---------------------------------------------------------------------------------------------------- reindeer

HIPS = [(0.19, 0.075, "front"), (0.19, -0.075, "front"), (-0.2, 0.075, "rear"), (-0.2, -0.075, "rear")]
LEG_LEN = 0.34
PAIRS = [(1.35, 0.2), (2.15, 0.2)]  # two pairs ahead on a gold shaft; bodies 0.62 m above the runners' line
DEER_Z = 0.62
PHASES = [0.0, 0.27, 0.52, 0.79]  # each reindeer's place in the stride: out of step


def deer_spots():
    out = []
    for px, half in PAIRS:
        for s in (1, -1):
            out.append((px, s * half, DEER_Z))
    return out


def leg_name(k, kind, hy):
    return f"leg_{k}_{kind}_{'l' if hy > 0 else 'r'}"


def reindeer(k, at):
    """One reindeer centred at `at`: (bone, parts) for its body, its head (neck, antlers, ears) and its four legs."""
    ax, ay, az = at
    d = lambda x, y, z: (ax + x, ay + y, az + z)
    body = [
        sphere("torso", d(0, 0, 0), (0.3, 0.13, 0.14), DEER, seg=16, rings=10),
        sphere("belly", d(0.02, 0, -0.045), (0.22, 0.1, 0.09), DEER_LIGHT, seg=12, rings=8),
        sphere("ruff", d(0.25, 0, 0.08), (0.08, 0.075, 0.1), DEER_LIGHT, seg=10, rings=7),
        sphere("tail", d(-0.3, 0, 0.06), (0.04, 0.035, 0.045), WHITE, seg=8, rings=5),
        sphere("bell", d(0.33, 0, 0.04), (0.025, 0.025, 0.025), GOLD, seg=8, rings=6),
    ]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.085, minor_radius=0.02, major_segments=14, minor_segments=5, location=d(0.25, 0, 0.1),
                                     rotation=(0, math.radians(-55), 0))
    body.append(smooth(assign(bpy.context.object, RED)))
    head = [
        cyl_between("neck", d(0.2, 0, 0.04), d(0.32, 0, 0.24), 0.07, DEER, verts=10, r2=0.055),
        sphere("head", d(0.36, 0, 0.29), (0.1, 0.065, 0.07), DEER, seg=12, rings=8),
        sphere("muzzle", d(0.45, 0, 0.26), (0.06, 0.05, 0.045), DEER_LIGHT, seg=10, rings=6),
        sphere("nose", d(0.505, 0, 0.27), (0.02, 0.022, 0.018), BLACK, seg=8, rings=5),
    ]
    for s in (1, -1):
        head.append(sphere("eye", d(0.42, s * 0.045, 0.32), (0.013, 0.01, 0.015), BLACK, seg=6, rings=4))
        head.append(cyl_between("ear", d(0.33, s * 0.05, 0.33), d(0.3, s * 0.12, 0.37), 0.022, DEER, verts=6, r2=0.004))
        beam = [d(0.34, s * 0.035, 0.35), d(0.33, s * 0.07, 0.45), d(0.27, s * 0.13, 0.53), d(0.2, s * 0.15, 0.56)]
        head.append(tube("antler", beam, 0.011, ANTLER, res=3, bevel_res=1))
        head.append(tube("tine", [d(0.33, s * 0.07, 0.45), d(0.38, s * 0.1, 0.52)], 0.009, ANTLER, res=2, bevel_res=1, smooth_curve=False))
        head.append(tube("tine", [d(0.29, s * 0.12, 0.51), d(0.31, s * 0.17, 0.59)], 0.008, ANTLER, res=2, bevel_res=1, smooth_curve=False))
    groups = [(f"deer_{k}", body), (f"head_{k}", head)]
    for (hx, hy, kind) in HIPS:
        hip = d(hx, hy, -0.05)
        knee = d(hx + (0.03 if kind == "front" else -0.04), hy, -0.05 - LEG_LEN * 0.55)
        foot = d(hx, hy, -0.05 - LEG_LEN)
        groups.append((leg_name(k, kind, hy), [
            cyl_between("thigh", hip, knee, 0.035, DEER, verts=7, r2=0.025),
            cyl_between("shin", knee, foot, 0.022, DEER, verts=7, r2=0.02),
            sphere("hoof", foot, (0.026, 0.024, 0.022), HOOF, seg=8, rings=5),
        ]))
    return groups


def collar(k):
    px, py, _ = deer_spots()[k]
    return (px + 0.25, py, 0.72)


def rein_mid(k):
    hx, hy, hz = REIN_HAND
    c = collar(k)
    return ((hx + c[0]) / 2, (hy + c[1]) / 2, min(hz, c[2]) - 0.06)


def rein(k):
    """Rein k, from the left mitten to reindeer k's collar, weighted hand → sag bone → collar (Bernstein)."""
    h, c = Vector(REIN_HAND), Vector(collar(k))
    o = to_mesh(tube("rein", [REIN_HAND, rein_mid(k), collar(k)], 0.006, RED_DARK, res=6, bevel_res=1))
    d = c - h
    groups = [o.vertex_groups.new(name=n) for n in ("root", f"deer_{k}", f"rein_{k}")]
    for v in o.data.vertices:
        u = min(1.0, max(0.0, (v.co - h).dot(d) / d.length_squared))
        for g, w in zip(groups, ((1 - u) ** 2, u * u, 2 * u * (1 - u))):
            if w > 1e-4:
                g.add([v.index], w, "REPLACE")
    return o


# ---------------------------------------------------------------------------------------------------- rig


def tag(o, bone):
    """All of a part's vertices follow one bone."""
    if o.type != "MESH":
        o = to_mesh(o)
    o.vertex_groups.new(name=bone).add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
    return o


def bone_list():
    """(name, head, parent): every bone points straight up (local x = world X, y = world Z, z = -world Y)."""
    out = [("root", (0, 0, 0), None)]
    for k, (px, py, pz) in enumerate(deer_spots()):
        out.append((f"deer_{k}", (px, py, pz), "root"))
        out.append((f"head_{k}", (px + 0.22, py, pz + 0.06), f"deer_{k}"))
        for (hx, hy, kind) in HIPS:
            out.append((leg_name(k, kind, hy), (px + hx, py + hy, pz - 0.05), f"deer_{k}"))
        out.append((f"rein_{k}", rein_mid(k), "root"))
    out.append(("sack", (-0.38, 0, 0.46), "root"))
    out.append(("pom", POM_PIVOT, "root"))
    out.append(("arm_r", SHOULDER_R, "root"))
    return out


def make_rig():
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", arm)
    bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, head, par in bone_list():
        eb = arm.edit_bones.new(name)
        eb.head = head
        eb.tail = Vector(head) + Vector((0, 0, 0.08))
        eb.roll = 0
        if par:
            eb.parent = arm.edit_bones[par]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in rig.pose.bones:
        pb.rotation_mode = "ZYX" if pb.name == "arm_r" else "XYZ"
    return rig


def bone_child(name, pos, rig, bone):
    """An empty that follows a bone (kept where it is)."""
    from mathutils import Matrix

    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    e.parent = rig
    e.parent_type = "BONE"
    e.parent_bone = bone
    bpy.context.view_layer.update()
    e.matrix_world = Matrix.Translation(pos)
    return e


def pitch(angle):
    """A turn about world Y (nose down for positive angles) as a bone's local euler (bones point up: local z = -Y)."""
    return (0, 0, -angle)


def animate_trot(rig):
    """The «trot» clip (see the module docstring); keys every frame, linear, so it loops seamlessly."""
    P = rig.pose.bones
    n = TROT_FRAMES
    for f in range(n + 1):
        base = f / n
        for k in range(len(PHASES)):
            a = 2 * math.pi * ((base + PHASES[k]) % 1.0)
            body = P[f"deer_{k}"]
            body.location = (0, 0.025 * math.sin(2 * a), 0)  # local y = world up
            body.rotation_euler = pitch(math.radians(3) * math.cos(2 * a))
            P[f"head_{k}"].rotation_euler = pitch(math.radians(8) * math.sin(2 * a + 2.0))  # nods against the bob
            for (hx, hy, kind) in HIPS:
                diag = (kind == "front") == (hy > 0)  # front-left with rear-right
                swing = math.radians(32) * math.sin(a + (0 if diag else math.pi))
                P[leg_name(k, kind, hy)].rotation_euler = pitch(-swing if kind == "front" else swing * 0.8)
            # the rein tightens (its sag rises) as the reindeer pulls, slackens as it eases
            P[f"rein_{k}"].location = (0, 0.035 * math.sin(2 * a + 1.0), 0)
            for b in (body, P[f"head_{k}"], P[f"rein_{k}"]):
                b.keyframe_insert("location", frame=f)
                b.keyframe_insert("rotation_euler", frame=f)
            for (hx, hy, kind) in HIPS:
                P[leg_name(k, kind, hy)].keyframe_insert("rotation_euler", frame=f)
        s = math.sin(4 * math.pi * base - 0.6)  # the sack bounces twice a stride, squashing a little
        P["sack"].location = (0, 0.018 * s, 0)
        P["sack"].scale = (1 - 0.03 * s, 1 + 0.06 * s, 1 - 0.03 * s)
        P["sack"].keyframe_insert("location", frame=f)
        P["sack"].keyframe_insert("scale", frame=f)
        P["pom"].rotation_euler = (math.radians(10) * math.sin(2 * math.pi * base), 0, -math.radians(16) * math.sin(4 * math.pi * base - 1.2))
        P["pom"].keyframe_insert("rotation_euler", frame=f)
    push(rig, "trot", linear=True)


WAVE_FRAMES = 48  # 2 s


def animate_wave(rig):
    """The «wave» clip: the right arm rises (a turn about world Y), waves side to side three times, comes down."""
    pb = rig.pose.bones["arm_r"]
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))
    for f in range(WAVE_FRAMES + 1):
        t = f / WAVE_FRAMES
        up = ss(0.0, 0.2, t) * (1 - ss(0.8, 1.0, t))
        wave = math.radians(28) * math.sin(2 * math.pi * 3 * (t - 0.2) / 0.6) * ss(0.15, 0.25, t) * (1 - ss(0.75, 0.85, t))
        pb.rotation_euler = (wave, 0, math.radians(115) * up)  # ZYX: raised first (local z), then the wave (x)
        pb.keyframe_insert("rotation_euler", frame=f)
    push(rig, "wave", linear=False)


def push(rig, name, linear):
    """The keys made so far become NLA track `name`: the exporter writes one glTF clip per track."""
    ad = rig.animation_data
    act = ad.action
    act.name = name
    if linear:
        for fc in _fcurves(ad):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    track = ad.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, act)
    ad.action = None


def _fcurves(ad):
    act = ad.action
    if hasattr(act, "fcurves"):
        return act.fcurves
    # slotted actions (Blender 4.4+): layers -> strips -> channelbags
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            cb = strip.channelbag(ad.action_slot)
            if cb:
                out.extend(cb.fcurves)
    return out


# ---------------------------------------------------------------------------------------------------- colours


DECIMATE = 0.5  # keeps half the triangles: still smooth at the size it flies, and the GLB stays small


def decimate(obj, ratio):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("lod", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)


def vc_material(name, rough, metal):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True  # closed shapes: single-sided
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Col"
    nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def flatten(obj, matte, metal):
    """Each face's material colour goes into the `Col` corner attribute; the slots become [matte, gold]."""
    me = obj.data
    bsdf = [m.node_tree.nodes["Principled BSDF"] for m in me.materials]
    cols = [tuple(b.inputs["Base Color"].default_value) for b in bsdf]
    shiny = [1 if b.inputs["Metallic"].default_value > 0.5 else 0 for b in bsdf]
    attr = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    idx = []
    for p in me.polygons:
        c = cols[p.material_index]
        for li in p.loop_indices:
            attr.data[li].color = c
        idx.append(shiny[p.material_index])
    me.materials.clear()
    me.materials.append(matte)
    me.materials.append(metal)
    for p, i in zip(me.polygons, idx):
        p.material_index = i
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


# ---------------------------------------------------------------------------------------------------- scene


def build():
    scn = bpy.context.scene
    scn.render.fps = FPS
    scn.frame_start, scn.frame_end = 0, TROT_FRAMES

    still, arm, pom = rider()
    tack = [cyl_between("shaft", (0.75, 0, 0.42), (2.2, 0, 0.56), 0.018, GOLD, verts=6)]
    for px, half in PAIRS:
        tack.append(cyl_between("yoke", (px + 0.2, half, 0.6), (px + 0.2, -half, 0.6), 0.014, GOLD, verts=6))
    sleigh = join("sleigh", [sleigh_body(), *gold_trim(), *runners(), *gifts(), *still, *tack, *lantern()])
    set_origin(sleigh, Vector((0, 0, 0)))

    rig = make_rig()
    team_parts = [tag(o, "sack") for o in sack()] + [tag(o, "pom") for o in pom] + [tag(o, "arm_r") for o in arm]
    for k, at in enumerate(deer_spots()):
        for bone, parts in reindeer(k, at):
            team_parts += [tag(o, bone) for o in parts]
        team_parts.append(rein(k))
    team = join("team", team_parts)
    set_origin(team, Vector((0, 0, 0)))
    for o in (sleigh, team):
        decimate(o, DECIMATE)
    team.parent = rig
    team.modifiers.new("rig", "ARMATURE").object = rig

    matte, metal = vc_material("matte", 0.65, 0.0), vc_material("gold", 0.35, 0.6)
    for o in (sleigh, team):
        flatten(o, matte, metal)

    # the glows the card lights: the lantern's glass (still) and one bell per reindeer (following its bone)
    g = bpy.data.objects.new("glow_lantern", None)
    bpy.context.collection.objects.link(g)
    g.location = LANTERN
    parent(g, sleigh)
    for k, (px, py, pz) in enumerate(deer_spots()):
        bone_child(f"glow_bell_{k + 1}", (px + 0.33, py, pz + 0.04), rig, f"deer_{k}")

    animate_trot(rig)
    animate_wave(rig)
    scn.frame_set(0)
    return sleigh


def export(path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_merge_animation="NLA_TRACK",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_skins=True,
        export_vertex_color="ACTIVE",
        export_cameras=False,
        export_lights=False,
        export_texcoords=False,
        export_yup=True,
    )


def render(path):
    scn = bpy.context.scene
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*srgb("#0d1a33"), 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scn.world = world
    key = bpy.data.lights.new("key", "SUN")
    key.energy = 3.0
    key.color = srgb("#fff1d6")
    ko = bpy.data.objects.new("key", key)
    ko.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    scn.collection.objects.link(ko)
    rim = bpy.data.lights.new("rim", "SUN")
    rim.energy = 1.6
    rim.color = srgb("#9cc4ff")
    ro = bpy.data.objects.new("rim", rim)
    ro.rotation_euler = (math.radians(60), 0, math.radians(150))
    scn.collection.objects.link(ro)
    cam = bpy.data.cameras.new("cam")
    cam.lens = 40
    co = bpy.data.objects.new("cam", cam)
    co.location = (4.6, -4.6, 2.3)
    scn.collection.objects.link(co)
    target = bpy.data.objects.new("target", None)
    target.location = (1.2, 0, 0.55)
    scn.collection.objects.link(target)
    tr = co.constraints.new("TRACK_TO")
    tr.target = target
    scn.camera = co
    scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 1600, 900
    scn.render.film_transparent = False
    scn.view_settings.view_transform = "AgX"
    scn.frame_set(20)  # mid-wave (the trot strip holds its last pose)
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)


def stats():
    tris = verts = draws = 0
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        me = o.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        verts += len(me.vertices)
        draws += len({p.material_index for p in me.polygons})
        o.evaluated_get(dg).to_mesh_clear()
    bones = sum(len(o.data.bones) for o in bpy.context.scene.objects if o.type == "ARMATURE")
    print(f"SLEIGH_STATS meshes={len(meshes)} draw_calls={draws} bones={bones} verts={verts} tris={tris}")


if __name__ == "__main__":
    args = parse_args()
    build()
    stats()
    export(args.out)
    if args.render:
        render(args.render)
