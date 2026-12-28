"""Blender verification of a packed pair of albedo maps on the fitted body.

Supply the UV file, atlas directory and neutral master. Pass --body to include
the fitted inserts and tangent normal map from a completed model/bake run.

    blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
      -P model/portrait/inspect_albedo.py -- body-uv.npz checks/coat Hummer.npz --body body.npz

The saved file contains the fitted body and both packed atlases. The dense
reference, probe geometry and extra scenes exist only during verification.
"""

import argparse
import json
import sys
from hashlib import sha256
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from albedo import decode, digest, encode
from inspect_bake import camera, illuminate, load, material
from pigment import pigment
from unwrap import get_values, mesh


def inspect_pixels(image, info):
    if not image.packed_file or image.colorspace_settings.name != "sRGB":
        raise ValueError("Packed sRGB texture required")
    if tuple(image.size) != (info["size"], info["size"]):
        raise ValueError("Atlas dimensions changed")
    # Blender exposes stored bytes here. Verify the shader transfer separately.
    values = np.empty(len(image.pixels), "f4")
    image.pixels.foreach_get(values)
    rgb = np.rint(255 * values.reshape(-1, 4)[:, :3]).astype("u1")
    if sha256(rgb).hexdigest() != info["pixels_sha256"]:
        raise ValueError("RGB data or UV orientation changed on reload")


def check_transfer(image, info, path):
    """Read selected texel centres through a real Cycles shader into linear EXR."""
    scene = bpy.data.scenes.new("Transfer check")
    bpy.context.window.scene = scene
    probes = info["probes"]
    count = len(probes)
    corners = np.array([[0, -0.5, 0], [1, -0.5, 0], [1, 0.5, 0], [0, 0.5, 0]], "f4")
    vertices = np.tile(corners, (count, 1))
    vertices[:, 0] += np.repeat(np.arange(count) - count / 2, 4)
    uv = (np.array([[p["x"], p["y"]] for p in probes], "f4") + 0.5) / info["size"]
    faces = np.arange(4 * count, dtype="i4").reshape(-1, 4)
    test = mesh("Swatches", vertices, faces, uv.repeat(4, axis=0))
    mat = bpy.data.materials.new("Scene linear probe")
    mat.use_nodes = True
    tree = mat.node_tree
    tint = tree.nodes.new("ShaderNodeTexImage")
    tint.image = image
    shader = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(tint.outputs["Color"], shader.inputs["Color"])
    tree.links.new(shader.outputs[0], tree.nodes["Material Output"].inputs["Surface"])
    test.data.materials.append(mat)
    cam = bpy.data.objects.new("Swatch camera", bpy.data.cameras.new("Swatch camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = count
    cam.location = (0, 0, 2)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 8 * count, 8
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    result = bpy.data.images.load(str(path))
    actual = np.asarray(result.pixels[:]).reshape(8, 8 * count, 4)[4, 4::8, :3]
    source = np.array([p["linear"] for p in probes], "f4")
    expected = decode(encode(source))
    delta = float(abs(actual - expected).max())
    if not np.isfinite(delta) or delta > 0.0005:
        raise ValueError(f"Incorrect sRGB decoding in the shader, max error {delta}")
    return {
        "samples": count,
        "shader_max_error": delta,
        "max_error_to_unquantized": float(abs(actual - source).max()),
    }


def fitted(args, manifest):
    if args.body:
        # Retain the neutral inserts, tangent map and cameras of the UV inspection.
        folder = args.uv.parent
        report = json.loads((folder / "report.json").read_text())
        for p in (args.uv, folder / "normal.png"):
            if digest(p) != report["files"][p.name]:
                raise ValueError("Normal map and fitted UV provenance differ")
        for p in (args.body, args.master):
            if digest(p) != report["inputs"][p.name]:
                raise ValueError("Fitted source differs from the normal bake")
        for name in ("Nose.npz", "Eye.L.npz", "Eye.R.npz"):
            path = args.body.parent / name
            expected = report["inputs"].get(name)
            if (digest(path) if path.exists() else None) != expected:
                raise ValueError("Neutral inserts differ from the normal bake")
        body, _ = load(folder, args.body)
    else:
        with np.load(args.uv) as low:
            body = mesh("Body", low["v"], low["f"], low["uv"])
        body.data.materials.append(material("Coat", 0.43))
    body.name = "Fitted coat"
    base = body.data.materials[0]
    for label, info in manifest["maps"].items():
        path = args.folder / f"albedo-{label}.png"
        if digest(path) != info["file_sha256"]:
            raise ValueError("Map file has changed since baking")
        mat = base.copy()
        mat.name = f"Coat • {label}"
        mat.use_fake_user = True
        tree = mat.node_tree
        shader = tree.nodes["Principled BSDF"]
        shader.inputs["Roughness"].default_value = 0.84
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.name = "Albedo"
        tex.location = (-680, 350)
        tex.image = bpy.data.images.load(str(path))
        tex.image.pack()
        tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    body.data.materials[0] = bpy.data.materials["Coat • desktop"]


def reference(path, scale):
    with np.load(path, allow_pickle=False) as data:
        v, n, f = data["v"], data["n"], data["f"]
    ob = mesh("Dense reference", v, f)
    tint = np.ones((len(v), 4), "f4")
    for i in range(0, len(v), 100000):
        tint[i : i + 100000, :3] = pigment(v[i : i + 100000], n[i : i + 100000], scale)
    attr = ob.data.color_attributes.new(name="Neutral", type="FLOAT_COLOR", domain="POINT")
    attr.data.foreach_set("color", tint.ravel())
    mat = material("Procedural reference", 0.43, 0.84)
    tree = mat.node_tree
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = attr.name
    tree.links.new(color.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    ob.data.materials.append(mat)
    return ob


def check_geometry(ob, path):
    """Check position, oriented triangles and UV loop order after reload."""
    data = ob.data
    index = np.empty(len(data.loops), "i4")
    data.loops.foreach_get("vertex_index", index)
    positions = get_values(data.vertices, "co", 3)
    uv = get_values(data.uv_layers["Body"].data, "uv", 2)
    with np.load(path) as low:
        if not np.array_equal(index, low["f"].ravel()) or not np.array_equal(
            positions, low["v"].astype("f4")
        ):
            raise ValueError("Fitted geometry changed on reload")
        if not np.array_equal(uv, low["uv"].reshape(-1, 2)):
            raise ValueError("Body UV coordinates changed on reload")


def rendered_pixels(path):
    image = bpy.data.images.load(str(path))
    pixels = np.empty(len(image.pixels), "f4")
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(-1, 4)[:, :3]


def run(args):
    args.folder = args.folder.resolve()
    manifest = json.loads((args.folder / "albedo.json").read_text())
    for parent in {args.master.parent, args.body.parent if args.body else args.uv.parent}:
        scale = parent / "headscale"
        if scale.exists() and not np.isclose(float(scale.read_text()), manifest["headscale"]):
            raise ValueError("The atlas and neutral master use different skull scales")
    for p in (args.uv, HERE / "pigment.py"):
        if digest(p) != manifest["inputs"][p.name]:
            raise ValueError("UV or pigment source changed since baking")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Albedo inspection"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.28, 0.30, 0.34, 1)
    bg.inputs["Strength"].default_value = 0.59
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.max_bounces = 2
    scene.cycles.seed = 704
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = args.width, round(args.width * 0.79)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    fitted(args, manifest)
    camera(scene, "face")
    illuminate(scene, 57)
    blend = str(args.folder / "albedo.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    bpy.ops.wm.open_mainfile(filepath=blend, load_ui=False, use_scripts=False)
    check_geometry(bpy.data.objects["Fitted coat"], args.uv)
    proof = {
        "blender": bpy.app.version_string,
        "script": digest(Path(__file__)),
        "packed": digest(Path(blend)),
        "manifest": digest(args.folder / "albedo.json"),
        "mean_display_delta": {},
        "uv": digest(args.uv),
        "master": digest(args.master),
        "maps": {},
        "samples": args.samples,
        "width": args.width,
        "views": args.views.split(","),
    }
    for label, info in manifest["maps"].items():
        mat = bpy.data.materials[f"Coat • {label}"]
        base = mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
        if not base.is_linked or base.links[0].from_node != mat.node_tree.nodes["Albedo"]:
            raise ValueError("Base color is not driven by the packed albedo")
        image = mat.node_tree.nodes["Albedo"].image
        inspect_pixels(image, info)
        proof["maps"][label] = check_transfer(image, info, args.folder / f"transfer-{label}.exr")
    scene = bpy.data.scenes["Albedo inspection"]
    bpy.context.window.scene = scene
    ob = bpy.data.objects["Fitted coat"]
    ref = reference(args.master, manifest["headscale"])
    for view in proof["views"]:
        camera(scene, view)
        pixels = {}
        for label in ("reference", "desktop", "mobile"):
            ref.hide_render = label != "reference"
            ob.hide_render = not ref.hide_render
            if ref.hide_render:
                ob.data.materials[0] = bpy.data.materials[f"Coat • {label}"]
            path = args.folder / f"{view}-{label}.png"
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            pixels[label] = rendered_pixels(path)
        # Display-referred RGB differences include silhouette and normal errors.
        # The atlas report isolates bilinear colour error on the fitted surface.
        proof["mean_display_delta"][view] = {
            f"{a}_{b}": float(abs(pixels[a] - pixels[b]).mean())
            for a, b in (("desktop", "reference"), ("mobile", "reference"), ("mobile", "desktop"))
        }
    (args.folder / "appearance.json").write_text(json.dumps(proof, indent=2) + "\n")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("uv", type=Path)
    ap.add_argument("folder", type=Path)
    ap.add_argument("master", type=Path)
    ap.add_argument("--body", type=Path)
    ap.add_argument("--views", default="face,profile,lid")
    ap.add_argument("--width", type=int, default=800)
    ap.add_argument("--samples", type=int, default=6)
    run(ap.parse_args(sys.argv[sys.argv.index("--") + 1 :]))
