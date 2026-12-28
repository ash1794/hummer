"""Reload the stored triangles and produce matched Cycles evidence in Blender."""

import argparse
import sys
from hashlib import sha256
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seams import triangles
from unwrap import mesh, read_frame

CAMERAS = {
    "face": ((0, -2.38, 9.69), 22, 5, 4.93),
    "profile": ((0, 5.6, 5.7), 89, 0, 21.7),
    "ear": ((1.22, -2.2, 10.59), 36, 3, 2.5),
    "lid": ((0.49, -3.2, 9.54), 14, 3, 1.54),
    "feet": ((0, -0.19, 0.47), 20, 10, 3.07),
    "shoulder": ((0.44, 0.50, 5.33), 124, -15, 5.01),
    "heel": ((0.86, 9.2, 0.36), 13, -27, 2.32),
    "rump": ((0, 8.46, 6.4), 132, 6, 5.97),
}


def point(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def material(name, shade, rough=0.47):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (shade, shade * 0.986, shade * 0.967, 1)
    bsdf.inputs["Roughness"].default_value = rough
    return mat


def body_material(folder):
    clay = material("Body • matte porcelain", 0.43)
    tree = clay.node_tree
    nodes = tree.nodes
    bsdf = nodes.get("Principled BSDF")
    texture = nodes.new("ShaderNodeTexImage")
    texture.location = (-750, 0)
    texture.image = bpy.data.images.load(str(folder / "normal.png"))
    texture.image.colorspace_settings.name = "Non-Color"
    texture.image.pack()
    normal = nodes.new("ShaderNodeNormalMap")
    normal.location = (-390, 0)
    normal.space = "TANGENT"
    normal.uv_map = "Body"
    tree.links.new(texture.outputs["Color"], normal.inputs["Color"])
    tree.links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
    return clay, normal


def checker():
    mat = material("Checker • atlas grid", 0.4, 0.62)
    tree = mat.node_tree
    nodes = tree.nodes
    value = nodes.new("ShaderNodeTexChecker")
    value.inputs["Scale"].default_value = 104
    value.inputs["Color1"].default_value = (0.22, 0.44, 0.51, 1)
    value.inputs["Color2"].default_value = (0.78, 0.78, 0.68, 1)
    uv = nodes.new("ShaderNodeUVMap")
    uv.uv_map = "Body"
    tree.links.new(uv.outputs[0], value.inputs["Vector"])
    tree.links.new(value.outputs[0], nodes.get("Principled BSDF").inputs["Base Color"])
    return mat


def load(folder, source):
    with np.load(folder / "body-uv.npz") as data:
        ob = mesh("Hummer • baked body", data["v"], data["f"], data["uv"])
        n, t = read_frame(ob.data)
        if not np.allclose(n, data["n"], atol=2e-6) or not np.allclose(t, data["tangent"], atol=2e-6):
            raise ValueError("Tangent frame changed on mesh reconstruction")
    clay, normal = body_material(folder)
    ob.data.materials.append(clay)
    grey = material("Clay inserts", 0.40)
    pupil = material("Pupil", 0.019, 0.29)
    iris = material("Iris", 0.13, 0.33)
    for name in ("Nose", "Eye.L", "Eye.R"):
        path = source.parent / (name + ".npz")
        if path.exists():
            with np.load(path) as part:
                item = mesh(name, part["v"], triangles(part["f"]))
                item.data.materials.append(grey)
                if name.startswith("Eye"):
                    item.data.materials.append(iris)
                    item.data.materials.append(pupil)
                    z = part["z"].repeat(2)
                    index = np.where(z == "Pupil", 2, np.where(z == "Iris", 1, 0)).astype("i4")
                    item.data.polygons.foreach_set("material_index", index)
    return ob, normal


def camera(scene, name):
    target, az, tilt, width = CAMERAS[name]
    cam = scene.camera
    if cam is None:
        cam = bpy.data.objects.new("Inspection", bpy.data.cameras.new("Inspection"))
        scene.collection.objects.link(cam)
        scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = width
    az, tilt = np.radians([az, tilt])
    cam.location = Vector(target) + 30 * Vector(
        (np.sin(az) * np.cos(tilt), -np.cos(az) * np.cos(tilt), np.sin(tilt))
    )
    point(cam, target)


def illuminate(scene, angle):
    if "Raking key" not in bpy.data.objects:
        light = bpy.data.lights.new("Raking key", "SUN")
        light.energy = 4
        light.angle = np.radians(8)
        key = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(key)
    key = bpy.data.objects["Raking key"]
    a = np.radians(angle)
    key.location = Vector((np.sin(a), -np.cos(a), 0.45))
    point(key, (0, 0, 0))


def run(args):
    folder = args.out.resolve()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Neutral studio")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.28, 0.30, 0.34, 1)
    bg.inputs["Strength"].default_value = 0.59
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.seed = 704
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_x = args.width
    scene.render.resolution_y = round(args.width * 0.79)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    ob, normal = load(folder, args.body)

    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    camera(scene, "face")
    illuminate(scene, 57)
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / "body-uv.blend"))
    bpy.ops.wm.open_mainfile(filepath=str(folder / "body-uv.blend"), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    ob = bpy.data.objects["Hummer • baked body"]
    mat = ob.data.materials[0]
    normal = next(node for node in mat.node_tree.nodes if node.type == "NORMAL_MAP")
    image = next(node.image for node in mat.node_tree.nodes if node.type == "TEX_IMAGE")
    if not image.packed_file or image.colorspace_settings.name != "Non-Color":
        raise ValueError("Normal map was not saved as packed non-color data")
    with np.load(folder / "body-uv.npz") as data:
        n, t = read_frame(ob.data)
        if not np.allclose(n, data["n"], atol=2e-6) or not np.allclose(t, data["tangent"], atol=2e-6):
            raise ValueError("Tangent frame changed on .blend reload")
    if args.pixel_hash:
        pixels = np.empty(len(image.pixels), dtype="f4")
        image.pixels.foreach_get(pixels)
        rgb = np.rint(pixels.reshape(-1, 4)[:, :3] * 65535).astype("<u2")
        if sha256(rgb).hexdigest() != args.pixel_hash:
            raise ValueError("Packed map changed RGB16 values or row order on reload")
        del pixels, rgb
    grid = checker()
    # Preserve the low mesh in the saved file. Compare with a temporary copy
    # of the master under identical lighting, inserts and camera projection.
    reference = None
    if "master" in args.modes.split(","):
        with np.load(args.master) as source:
            reference = mesh("Reference body", source["v"], source["f"])
            reference.data.materials.append(material("Master clay", 0.43))
    for name in args.views.split(","):
        camera(scene, name)
        for mode in args.modes.split(","):
            if mode not in {"bare", "baked", "master", "checker", "left", "right"}:
                raise ValueError(f"Unknown render {mode}")
            ob.hide_render = mode == "master"
            if reference:
                reference.hide_render = not ob.hide_render
            ob.data.materials[0] = grid if mode == "checker" else mat
            normal.inputs["Strength"].default_value = float(mode not in ("bare", "checker"))
            illuminate(scene, {"left": -53, "right": 95, "checker": 28}.get(mode, 57))
            scene.render.filepath = str(folder / f"{name}-{mode}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("body", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--master", type=Path)
    parser.add_argument("--pixel-hash")
    parser.add_argument("--views", default="face,profile,ear,lid,feet,shoulder")
    parser.add_argument("--modes", default="bare,baked,checker")
    parser.add_argument("--width", type=int, default=768)
    parser.add_argument("--samples", type=int, default=8)
    run(parser.parse_args(sys.argv[sys.argv.index("--") + 1 :]))
