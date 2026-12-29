"""Author neutral shape keys on the original meshes and verify both stored poses."""

import sys
from pathlib import Path

import bpy
import numpy as np


def open_file(path):
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)


def read_coords(vertices):
    result = np.empty((len(vertices), 3), "f4")
    vertices.foreach_get("co", result.ravel())
    return result


def checked_object(name, faces):
    if name == "Hummer":
        (obj,) = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith("Hummer")]
    else:
        obj = bpy.context.scene.objects[name]
    mesh = obj.data
    if len(mesh.loops) != faces.size or len(mesh.polygons) != len(faces):
        raise ValueError(f"{name} changed topology")
    ids = np.empty_like(faces)
    mesh.loops.foreach_get("vertex_index", ids.ravel())
    if not np.array_equal(ids, faces) or not np.array_equal(np.asarray(obj.matrix_world), np.eye(4)):
        raise ValueError(f"{name} no longer in the original mesh frame")
    return obj


def globes(directory):
    """Store the unchanged master globes from its Blender scene for the review views."""
    for suffix in ("Left", "Right"):
        (obj,) = [
            o
            for o in bpy.context.scene.objects
            if o.type == "MESH" and o.name.startswith("Eye") and o.name.endswith(suffix)
        ]
        mesh = obj.data
        mesh.calc_loop_triangles()
        v = read_coords(mesh.vertices)
        n = np.empty_like(v)
        mesh.vertices.foreach_get("normal", n.ravel())
        f = np.empty((len(mesh.loop_triangles), 3), dtype="i4")
        mesh.loop_triangles.foreach_get("vertices", f.ravel())
        m = np.empty(len(f), dtype="i4")
        mesh.loop_triangles.foreach_get("material_index", m)
        # The original two pole caps are n-gons. Preserve their exact triangles.
        np.savez(directory / f"Eye.{suffix[0]}.npz", v=v, n=n, f=f, materials=m)


def assemble(source, destination, filename, names):
    target = destination / filename
    if target.exists():
        raise FileExistsError(target)
    open_file(source / filename)
    for name in names:
        with np.load(source / (name + ".npz")) as ref, np.load(destination / (name + ".npz")) as neutral:
            obj = checked_object(name, ref["f"])
            if obj.data.shape_keys or not np.array_equal(read_coords(obj.data.vertices), ref["v"]):
                raise ValueError(f"{name} needs the matching, unposed registration")
            obj.data.vertices.foreach_set("co", neutral["v"].ravel())
            obj.data.update()
            obj.shape_key_add(name="Neutral", from_mix=False)
            key = obj.shape_key_add(name="Registered", from_mix=False)
            key.data.foreach_set("co", ref["v"].ravel())
            key.value = 0.0
            obj.active_shape_key_index = 1
            obj.data.update()
    bpy.context.scene["Pose"] = (
        "Neutral bind. Set the Registered shape key to 1.0 for the original fitting pose."
    )
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True)
    open_file(target)
    for name in names:
        path = destination / (name + ".npz")
        with np.load(source / (name + ".npz")) as ref, np.load(path) as neutral:
            obj = checked_object(name, neutral["f"])
            mesh = obj.data
            keys = mesh.shape_keys.key_blocks
            if (
                keys["Registered"].value != 0.0
                or not np.array_equal(read_coords(mesh.vertices), neutral["v"])
                or not np.array_equal(read_coords(keys["Neutral"].data), neutral["v"])
                or not np.array_equal(read_coords(keys["Registered"].data), ref["v"])
                or not np.array_equal(ref["f"], neutral["f"])
            ):
                raise ValueError(f"{name} lost a shape on reload")
            print(name, len(mesh.vertices), "neutral and registered endpoints verified", flush=True)
            if name == "Hummer":
                # Match studio.py by taking the master normals directly from Blender.
                arrays = dict(neutral)
                mesh.update()
                mesh.vertices.foreach_get("normal", arrays["n"].ravel())
        if name == "Hummer":
            np.savez(path, **arrays)


if __name__ == "__main__":
    master, registered, out = map(Path, sys.argv[sys.argv.index("--") + 1 :])
    assemble(registered, out, "Hummer-retopo.blend", ["control", "body"])
    assemble(master, out / "master", "Hummer.blend", ["Hummer"])
    globes(out / "master")
