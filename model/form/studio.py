"""Blender sculpt and photographic review stage. Use Blender 4.5 LTS."""

import argparse
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

root = Path.cwd()
parser = argparse.ArgumentParser()
parser.add_argument("path")
parser.add_argument("--views", default="face,sideface,three")
parser.add_argument("--size", type=int, default=680)
parser.add_argument("--samples", type=int, default=6)
parser.add_argument("--subdiv", type=int, default=0)
parser.add_argument("--smooth", type=int, default=6)
parser.add_argument("--eyes", default="relief", choices=["relief", "blank", "slate"])
parser.add_argument("--emit", action="store_true")
parser.add_argument("--release", action="store_true")
parser.add_argument("--save", action="store_true")
parser.add_argument("--bust", action="store_true")
parser.add_argument("--prefix", default="")
parser.add_argument("--measure", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
out = root / args.path
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = "Hummer  /  Form study"
sc.unit_settings.system = "METRIC"
sc.unit_settings.scale_length = 0.38931 / 8.304
sc["Scale convention"] = (
    "Approximate eye spacing in authoring units. Back height derived from the Unity game scale."
)
sc["Study"] = "Hummer | form master | no coat, no motion assets"


def collection(name):
    c = bpy.data.collections.new(name)
    sc.collection.children.link(c)
    return c


clay = collection("01    HUMMER    /    Clay")
eyes = collection("02    EYES    /    Removable inserts")
stage = collection("03    STUDIO    /    Portrait")
cameras = collection("04    ANGLES    /    Select a view")


def material(name, grey, rough=0.57, spec=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes.get("Principled BSDF")
    c = (grey, grey * 0.988, grey * 0.972, 1) if isinstance(grey, float) else (*grey, 1)
    m.diffuse_color = c
    n.inputs["Base Color"].default_value = c
    n.inputs["Roughness"].default_value = rough
    n.inputs["Specular IOR Level"].default_value = spec
    return m


stone = material("Hummer  •  neutral grey clay", 0.345, 0.57, 0.32)
steel = material("Iris  •  graphite", 0.069, 0.230, 0.39)
recess = material("Centre  •  slate", 0.016, 0.162, 0.41)
floor = material("Cyclorama  •  shale", (0.11, 0.121, 0.133), 0.79, 0.25)


def mesh(name, pts, faces, mat, coll):
    me = bpy.data.meshes.new(name)
    pts, faces = np.ascontiguousarray(pts, dtype="f4"), np.ascontiguousarray(faces, dtype="i4")
    me.vertices.add(len(pts))
    me.vertices.foreach_set("co", pts.ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, faces.shape[1], dtype="i4"))
    me.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    me.update(calc_edges=True)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def load(key, name):
    with (out / (key + ".clay")).open("rb") as fp:
        nv, nf = np.fromfile(fp, "<u4", count=2)
        v = np.fromfile(fp, "<f4", count=int(nv) * 3).reshape(-1, 3)
        f = np.fromfile(fp, "<i4", count=int(nf) * 4).reshape(-1, 4)
    ob = mesh(name, v, f, stone, clay)
    bpy.context.view_layer.objects.active = ob
    if args.smooth:
        mod = ob.modifiers.new("Relax surface", "SMOOTH")
        mod.factor = 0.694
        mod.iterations = args.smooth if key == "Hummer" else args.smooth // 2 + 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    me = ob.data
    print(
        "FORM",
        key,
        len(me.vertices),
        len(me.polygons),
        "Euler",
        len(me.vertices) - len(me.edges) + len(me.polygons),
        flush=True,
    )
    if args.emit:
        me.update()
        pos = np.empty(len(me.vertices) * 3, dtype="f4")
        me.vertices.foreach_get("co", pos)
        norm = np.empty_like(pos)
        me.vertices.foreach_get("normal", norm)
        np.savez(out / (key + ".npz"), v=pos.reshape(-1, 3), n=norm.reshape(-1, 3), f=f)
    if args.subdiv:
        sub = ob.modifiers.new("Sculpt finish", "SUBSURF")
        sub.levels = sub.render_levels = args.subdiv
        sub.show_only_control_edges = True
    return ob


if not args.release:
    H = load("Hummer", "Hummer  •  anatomy")
    N = load("Nose", "Rhinarium  •  alae & septum")
head = Vector((0, -2.115, 9.499))


def eye(side):
    # Globe axis follows the convergence of the two eyes. Recess at the
    # centre, incised limbus and broad, gently convex iris. No eye texture.
    org = Vector((side * 0.402, -0.687, 0.004)) + head
    axis = Vector((side * 0.264, -0.967, 0.024)).normalized()
    lat = Vector((-axis.y, axis.x, 0)).normalized()
    up = axis.cross(lat)
    nr, na = 270, 192
    t = (np.arange(nr) + 0.5) * np.pi / nr
    a = np.arange(na) * np.pi * 2 / na
    sa = np.sin(a)[None, :]
    ca = np.cos(a)[None, :]
    r = 0.391
    X = r * np.sin(t)[:, None] * ca
    Z = r * np.sin(t)[:, None] * sa
    D = r * np.cos(t)[:, None] * np.ones_like(X)
    globe = np.sqrt(X * X + Z * Z)
    pup = np.sqrt((X / 0.116) ** 2 + (Z / 0.129) ** 2)
    if args.eyes != "blank":
        D -= (
            (0.18 if args.eyes == "slate" else 1.0)
            * (D > 0)
            * (
                0.014 * np.exp(-(((globe - 0.239) / 0.007) ** 2))
                + 0.015 * np.exp(-(((pup - 1) / 0.065) ** 2))
            )
        )
        if args.eyes == "relief":
            D -= (D > 0) * 0.043 * np.clip((1 - pup) * 5, 0, 1)
    v = (
        np.asarray(org)
        + X[:, :, None] * np.asarray(lat)
        + Z[:, :, None] * np.asarray(up)
        + D[:, :, None] * np.asarray(axis)
    )
    # Match the rigid part of the skull transform in volumes.cpp. Both
    # globes are entirely inside its constant-weight region.
    scale = float((out / "headscale").read_text())
    if not math.isfinite(scale) or scale <= 0:
        raise ValueError("Invalid skull scale")
    v = np.asarray(head) + (v - np.asarray(head)) * scale
    i = np.arange((nr - 1) * na)
    j = (i // na) * na + (i + 1) % na
    f = np.stack([i, i + na, j + na, j], axis=-1)
    ob = mesh("Eye  •  " + ("Left" if side > 0 else "Right"), v.reshape(-1, 3), f, stone, eyes)
    ob.data.materials.append(steel)
    ob.data.materials.append(recess)
    if args.eyes != "blank":
        indices = (
            ((globe < 0.239) & (D > 0)).astype("i4")
            if args.eyes == "slate"
            else np.zeros_like(globe, dtype="i4")
        )
        indices[(pup < 0.990) & (D > 0)] = 2 if args.eyes == "slate" else 1
        ob.data.polygons.foreach_set("material_index", indices[:-1].ravel())
    bpy.context.view_layer.objects.active = ob
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


close = {
    "pinna",
    "shell",
    "face",
    "straight",
    "sideface",
    "otherface",
    "three",
    "reverse",
    "detail",
    "nose",
    "eyes",
    "left",
    "rightface",
    "portrait",
}
if not args.release:
    for side in (-1, 1):
        eye(side)
else:
    d = np.load(out / "release.npz")
    source = {}
    for var in ["wall", "face"]:
        for part in ("body", "features"):
            ob = mesh(part + "  •  " + var, d[part + "_" + var], d[part + "_tris"], stone, clay)
            # Preserve artist-authored split normals of the old skinned surface.
            ob.data.normals_split_custom_set_from_vertices(d[part + "_normal_" + var].tolist())
            ob.data.materials.append(steel)
            ob.data.materials.append(recess)
            if args.eyes == "slate":
                ob.data.polygons.foreach_set("material_index", d[part + "_material"])
            source[ob] = var
    H = next(iter(source.keys()))


def point(obj, at, roll=0):
    vec = Vector(at) - obj.location
    obj.rotation_euler = (
        vec.to_track_quat("-Z", "Y").to_matrix() @ Matrix.Rotation(math.radians(roll), 3, "Z")
    ).to_euler()


def lamp(name, at, where, power, w, h, col):
    light = bpy.data.lights.new(name, "AREA")
    light.energy = power
    light.shape = "RECTANGLE"
    light.size = w
    light.size_y = h
    light.color = col
    ob = bpy.data.objects.new(name, light)
    stage.objects.link(ob)
    ob.location = where
    if name == "Bounce":
        ob.visible_glossy = False
    if name == "North window":
        light.specular_factor = 0.14
    point(ob, at)
    return ob


def camera(name, where, azi, elev, width, ratio, dist=0, roll=0):
    c = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, c)
    cameras.objects.link(cam)
    a = math.radians(azi)
    e = math.radians(elev)
    cam.location = Vector(where) + (dist or 80.0) * Vector(
        (math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))
    )
    c.sensor_fit = "HORIZONTAL"
    c.sensor_width = 36
    if dist:
        c.type = "PERSP"
        c.lens = 36 * dist / width
    else:
        c.type = "ORTHO"
        c.ortho_scale = width
    point(cam, where, roll)
    c.clip_start = 0.02
    c.clip_end = 300
    cam["Frame aspect"] = ratio
    return cam


camlist = {
    "bend": ((0, -0.67, 8.46), 90, 0, 8.63, 1.34),
    "flexed": ((0, -0.92, 8.4), 39, 3, 8.08, 1.16),
    "nape": ((0, -0.48, 8.869), 90, 0, 7.735, 1.505),
    "shell": ((-0.962, -1.955, 10.301), -36, -9, 1.87, 1.04, 11),
    "pinna": ((-0.986, -1.754, 10.344), -134, 19, 1.83, 1.08, 11),
    "scruff": ((0, -0.258, 8.732), 129, 12.1, 7.83, 1.35, 24),
    "cheek": ((0, -1.359, 9.043), 68, 1, 6.807, 1.306, 19),
    "oppose": ((0, 4.88, 5.57), -42, 7.4, 17, 1.17, 43),
    "detail": ((0, -3.34, 8.834), 9, 3, 1.475, 1.39, 9, 0),
    "eyes": ((0, -3.06, 9.5), 0, 0, 2.23, 2.25, 10),
    "portrait": ((0, -2.14, 9.519), -21, 1.25, 4.1, 0.9, 13),
    "nose": ((0, -3.63, 8.88), 18, -5, 0.68, 1.42, 8),
    "feet": ((0, 0.02, 0.598), 26, 10, 4.55, 1.78, 16),
    "low": ((0, 4.61, 5.63), 78, 3.5, 24.52, 1.6, 54),
    "face": ((0, -2.18, 9.709), 10.7, 3.9, 3.99, 1.0, 12.5, 4.6),
    "straight": ((0, -2.16, 9.714), 0, 0, 3.94, 1),
    "sideface": ((0, -2.331, 9.702), 90, 0, 3.99, 1),
    "otherface": ((0, -2.331, 9.702), -90, 0, 3.99, 1),
    "three": ((0, -2.182, 9.672), 42, 6, 4.54, 1.065, 15),
    "reverse": ((0, -2.19, 9.565), -54, 3.7, 4.34, 1.04, 16),
    "side": ((0, 6.437, 5.850), 90, 0, 22.916, 1.72),
    "right": ((0, 6.437, 5.850), -90, 0, 22.916, 1.72),
    "front": ((0, 3.3, 5.72), 0, 0, 7.2, 0.54),
    "back": ((0, 3.3, 5.72), 180, 0, 7.2, 0.54),
    "pose": ((0, 7.42, 5.61), 43, 6.2, 22.48, 1.53, 52),
    "hip": ((0, 6.32, 5.64), -128, 8.4, 18.9, 1.31, 39),
}
cams = {k: camera(k, *p) for k, p in camlist.items()}
if not args.bust:
    ground = mesh(
        "Floor",
        [(-200, -200, -0.004), (200, -200, -0.004), (200, 200, -0.004), (-200, 200, -0.004)],
        [[0, 1, 2, 3]],
        floor,
        stage,
    )
sc.world = bpy.data.worlds.new("Studio air")
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.63, 0.694, 0.806, 1)
bg.inputs[1].default_value = 0.245
nodes = sc.world.node_tree.nodes
links = sc.world.node_tree.links
path = nodes.new("ShaderNodeLightPath")
mix = nodes.new("ShaderNodeMixShader")
bck = nodes.new("ShaderNodeBackground")
bck.inputs[0].default_value = (0.068, 0.082, 0.098, 1)
bck.inputs[1].default_value = 0.73
links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
links.new(bg.outputs[0], mix.inputs[1])
links.new(bck.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], nodes.get("World Output").inputs[0])


# Soft studio sweep. The distant plane rolls into the world with no false
# line behind the face. The backdrop colour varies gently with frame position.
def sweep(nt):
    n = nt.nodes
    L = nt.links
    d = n.new("ShaderNodeVectorMath")
    d.operation = "DISTANCE"
    d.inputs[1].default_value = (0.36, 0.60, 0)
    L.new(n.new("ShaderNodeTexCoord").outputs["Window"], d.inputs[0])
    ramp = n.new("ShaderNodeValToRGB")
    r = ramp.color_ramp
    r.interpolation = "EASE"
    r.elements[0].color = (0.102, 0.129, 0.150, 1)
    r.elements[1].color = (0.025, 0.034, 0.041, 1)
    r.elements[1].position = 0.89
    L.new(d.outputs["Value"], ramp.inputs["Fac"])
    return ramp.outputs[0]


bck.inputs[1].default_value = 1.0
links.new(sweep(sc.world.node_tree), bck.inputs[0])
nt = floor.node_tree
L = nt.links
n = nt.nodes
d = n.new("ShaderNodeVectorMath")
d.operation = "DISTANCE"
d.inputs[1].default_value = (0, 4.5, 0)
L.new(n.new("ShaderNodeNewGeometry").outputs["Position"], d.inputs[0])
t = n.new("ShaderNodeMapRange")
t.interpolation_type = "SMOOTHSTEP"
t.inputs[1].default_value = 11
t.inputs[2].default_value = 28
L.new(d.outputs["Value"], t.inputs[0])
mask = n.new("ShaderNodeMath")
mask.operation = "MULTIPLY"
L.new(n.new("ShaderNodeLightPath").outputs["Is Camera Ray"], mask.inputs[0])
L.new(t.outputs[0], mask.inputs[1])
summix = n.new("ShaderNodeMixShader")
L.new(mask.outputs[0], summix.inputs[0])
emit = n.new("ShaderNodeEmission")
L.new(sweep(nt), emit.inputs[0])
L.new(n.get("Principled BSDF").outputs[0], summix.inputs[1])
L.new(emit.outputs[0], summix.inputs[2])
L.new(summix.outputs[0], n.get("Material Output").inputs[0])


def lightset(key):
    for o in list(stage.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o, do_unlink=True)
    if args.release:
        for ob, var in source.items():
            ob.hide_render = ob.hide_viewport = var != ("face" if key in close else "wall")
    if not args.bust:
        ground.hide_render = key in close
    if key in close:
        lamp("North window", head, (-5.0, -7.40, 14.0), 830, 5.6, 6.5, (1, 0.968, 0.895))
        lamp("Bounce", head, (4.46, -6.41, 10.8), 250, 4.8, 5.6, (0.853, 0.908, 1.0))
        lamp("Edge", head, (1.71, 1.94, 13.34), 635, 3.0, 3.4, (0.898, 0.95, 1.0))
        lamp("Card", head, (-0.21, -6.93, 10.51), 11, 0.322, 0.238, (1.0, 0.959, 0.907))
    else:
        k = -1 if key in ("right", "hip") else 1
        lamp("North window", (0, 2, 5), (8 * k, -8, 17), 2900, 8.5, 11, (1, 0.95, 0.88))
        lamp("Bounce", (0, 3, 7), (-12 * k, -6, 9), 1450, 11, 14, (0.854, 0.916, 1))
        lamp("Edge", (0, 5, 6), (-6 * k, 12, 16), 3530, 6.2, 12, (0.90, 0.957, 1))
        lamp("Tail", (0, 10, 3), (7 * k, 16, 9), 780, 5, 7, (0.916, 0.955, 1))


sc.render.engine = "CYCLES"
dev = bpy.context.preferences.addons["cycles"].preferences
try:
    backend = os.environ.get("HUMMER_CYCLES", "METAL" if sys.platform == "darwin" else "CPU")
    sc.cycles.device = "CPU"
    if backend != "CPU":
        dev.compute_device_type = backend
        dev.get_devices()
        if any(d.type == backend for d in dev.devices):
            for d in dev.devices:
                d.use = d.type == backend
            sc.cycles.device = "GPU"
except (ValueError, TypeError, RuntimeError) as e:
    print(e)
sc.cycles.samples = args.samples
sc.cycles.max_bounces = 4
sc.cycles.use_denoising = True
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.012
sc.cycles.seed = 137
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.render.resolution_percentage = 100
sc.render.use_file_extension = True
sc.render.film_transparent = False
sc.render.use_persistent_data = True


def view(k):
    sc.camera = cams[k]
    lightset(k)
    sc.render.resolution_x = args.size
    sc.render.resolution_y = round(args.size / cams[k]["Frame aspect"])
    sc.render.filepath = str(out / (args.prefix + k + ".png"))


def save():
    bpy.context.view_layer.objects.active = H
    H.select_set(True)
    view("pose")
    # In the file the viewport opens on the full cat in clean, orbitable
    # solid mode. Helpers remain available in the outliner and F12 renders.
    for ci in [stage, cameras]:
        ci.hide_select = True
        for o in ci.objects:
            o.hide_set(True)
    for area in bpy.context.screen.areas:
        if area.type != "VIEW_3D":
            continue
        vs = area.spaces.active
        vs.clip_start = 0.01
        vs.clip_end = 500
        vs.overlay.show_overlays = False
        vs.shading.type = "SOLID"
        vs.shading.color_type = "MATERIAL"
        vs.shading.light = "STUDIO"
        vs.shading.show_cavity = True
        vs.shading.cavity_type = "WORLD"
        vs.shading.curvature_ridge_factor = 0.37
        vs.shading.cavity_ridge_factor = 0.27
        vs.shading.cavity_valley_factor = 0.31
        vs.region_3d.view_location = (0, 4.926, 5.58)
        vs.region_3d.view_distance = 17.8
        vs.region_3d.view_rotation = cams["pose"].rotation_euler.to_quaternion()
        vs.region_3d.view_perspective = "ORTHO"
    H["Purpose"] = (
        "Continuous clay body from the pinnae to the tail tip. Select the nose or eyes independently."
    )
    sc.render.resolution_x = 2200
    sc.render.resolution_y = round(2200 / sc.camera["Frame aspect"])
    sc.render.filepath = "//Hummer.png"
    bpy.context.preferences.filepaths.save_version = 0
    old_device = sc.cycles.device
    sc.cycles.device = "CPU"
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "Hummer.blend"), compress=True)
    sc.cycles.device = old_device


if args.measure:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from calipers import measure

    measure(out, H, N, list(eyes.objects))
if args.save:
    save()
for k in args.views.split(","):
    if not k:
        continue
    view(k)
    print("VIEW", k, flush=True)
    bpy.ops.render.render(write_still=True)
