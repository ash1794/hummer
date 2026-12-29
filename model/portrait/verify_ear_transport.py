"""Headless Blender regression test for the fitted ear material.

Start Blender with --background --factory-startup --disable-autoexec and
--python-exit-code 1 -P verify_ear_transport.py -- CAGE BAKE ATLAS MOTION SCRATCH
"""

import argparse
from hashlib import sha256
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import assembly
import ear_transport
import fitted
from pigment import ear_skin


def attribute(items, key, width, dtype="f4"):
    out = np.empty((len(items), width), dtype=dtype)
    items.foreach_get(key, out.ravel())
    return out


def surface(mesh):
    return {
        "coordinates": attribute(mesh.vertices, "co", 3),
        "normal": attribute(mesh.vertices, "normal", 3),
        "vertices": attribute(mesh.loops, "vertex_index", 1, "i4"),
        "uv": attribute(mesh.uv_layers["Body"].data, "uv", 2),
        "tangent": attribute(mesh.loops, "tangent", 3),
        "bitangent_sign": attribute(mesh.loops, "bitangent_sign", 1),
        "original": attribute(mesh.attributes["Pinna"].data, "value", 1),
    }


def verify(mesh, fields, colour, normal):
    shader = mesh.materials[0].node_tree.nodes["Principled BSDF"]
    colour_node = shader.inputs["Base Color"].links[0].from_node
    bump = shader.inputs["Normal"].links[0].from_node
    tangent = bump.inputs["Normal"].links[0].from_node
    assert tangent.bl_idname == "ShaderNodeNormalMap" and tangent.uv_map == "Body"
    normal_node = tangent.inputs["Color"].links[0].from_node
    for node, path, space in ((colour_node, colour, "sRGB"), (normal_node, normal, "Non-Color")):
        assert node.image.colorspace_settings.name == space
        assert sha256(node.image.packed_file.data).hexdigest() == assembly.digest(path)
    split = bump.inputs["Height"].links[0].from_node
    attr = split.inputs[0].links[0].from_node
    assert attr.attribute_name != "Pinna"
    for socket, channel in (
        (shader.inputs["Subsurface Weight"], "X"),
        (bump.inputs["Strength"], "X"),
        (bump.inputs["Height"], "Y"),
        (shader.inputs["Roughness"], "Z"),
    ):
        assert socket.links[0].from_socket == split.outputs[channel]
    assert np.allclose(shader.inputs["Subsurface Radius"].default_value, (1., .416, .274))
    assert np.isclose(shader.inputs["Subsurface Scale"].default_value, .149)
    actual = attribute(mesh.attributes[attr.attribute_name].data, "vector", 3)
    np.testing.assert_array_equal(actual, fields)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("cage", "bake", "atlas", "motion", "scratch"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--frame", type=int, default=244)
    parser.add_argument("--variant", choices=("mobile", "desktop"), default="desktop")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    scale = float((args.cage / "headscale").read_text())
    uv = assembly.maps(args.cage, args.bake, args.atlas, args.variant)
    pose, _, _ = assembly.pose_arrays(args.cage, args.motion, args.frame)
    obj = fitted.mesh("Ear validation", uv["v"], uv["f"], uv["uv"])
    mesh = obj.data
    name = obj.name
    # Occupy the default name. A material must own a separate attribute.
    existing = mesh.attributes.new(name="Pinna", domain="POINT", type="FLOAT")
    existing.data.foreach_set("value", np.linspace(.1, .9, len(mesh.vertices), dtype="f4"))
    active = mesh.attributes.active.name
    _, tangents = fitted.read_frame(mesh)
    np.testing.assert_allclose(tangents, uv["tangent"], atol=2e-6)
    initial = surface(mesh)
    fields = ear_skin(initial["coordinates"], initial["normal"], scale)
    assert np.any(fields[:, 0])
    x, y, z = initial["coordinates"].T
    elsewhere = (abs(x) < .37*scale) | (abs(y+2.115) > .83*scale) | (z < 9.499+.14*scale)
    assert np.all(fields[elsewhere, :2] == 0.)
    assert np.all(fields[elsewhere, 2] == np.float32(.84))
    normal = args.bake / "normal.png"
    colour = args.atlas / f"albedo-{args.variant}.png"
    fitted.coating(obj, normal, colour, scale)
    assert mesh.attributes.active.name == active
    # Read the cached MikkTSpace frame directly. Recomputing it can introduce
    # small rounding changes even when the geometry is identical.
    for key, value in surface(mesh).items():
        np.testing.assert_array_equal(value, initial[key], err_msg=key)
    verify(mesh, fields, colour, normal)
    shader = mesh.materials[0].node_tree.nodes["Principled BSDF"]
    count = len(shader.id_data.nodes), len(mesh.attributes)
    with np.testing.assert_raises(ValueError):
        ear_transport.apply(mesh, shader, scale)
    assert count == (len(shader.id_data.nodes), len(mesh.attributes))
    moved = np.ascontiguousarray(pose["body"], dtype="f4")
    mesh.vertices.foreach_set("co", moved.ravel())
    mesh.update()
    with TemporaryDirectory(dir=args.scratch) as folder:
        saved = str(Path(folder).resolve() / "Material.blend")
        bpy.ops.wm.save_as_mainfile(filepath=saved, check_existing=False, copy=True)
        bpy.ops.wm.open_mainfile(filepath=saved, load_ui=False)
        mesh = bpy.data.objects[name].data
        verify(mesh, fields, colour, normal)
        np.testing.assert_array_equal(attribute(mesh.vertices, "co", 3), moved)
        np.testing.assert_array_equal(attribute(mesh.uv_layers["Body"].data, "uv", 2), initial["uv"])
    print("PASS", args.variant, "frame", args.frame, "preserved", len(moved), "fitted vertices")


if __name__ == "__main__":
    main()
