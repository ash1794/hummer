"""Render the saved fitted wash again with neutral surfaces at the same cameras.

Run inside Blender on Hummer-Fitted.blend. Hiding the curves and changing
materials only on the in-memory scene keeps both versions registered.
"""
import argparse
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "portrait"))
import studio
from assembly import digest


def verify_camera(camera, saved):
    if (not np.allclose(camera.matrix_world, saved["world"], rtol=0, atol=2e-5)
            or abs(camera.data.lens - saved["lens"]) > 1e-5):
        raise ValueError(f"Wrong camera {camera.name}")


def run(args):
    scene = bpy.context.scene
    source = Path(bpy.data.filepath)
    study = json.loads(source.with_name("render.json").read_text())
    label = study["frame"]["label"]
    if label not in ("Wash R", "Wash L"):
        raise ValueError("Expected a fitted paw wash pose")
    scene.view_layers[0].update()
    for name in ("bust", "pose"):
        verify_camera(scene.objects[name], study["cameras"][name])
    args.out.mkdir(parents=True, exist_ok=False)
    args.bust = False
    studio.device(scene, False)
    scene.cycles.samples = args.samples
    # A fixed, registered orthographic inspection from the working side.
    # Never move the paw, camera or head between the coated and bare pass.
    side = -1 if label == "Wash R" else 1
    target = Vector((side * .5, -3.0, 5.84))
    camera = bpy.data.objects.new("gap", bpy.data.cameras.new("gap"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.82
    camera["Frame aspect"] = 1.18
    camera.location = target + Vector((side * 11.0, 0, 0))
    camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.view_layers[0].update()
    report = dict(source=digest(source), label=label, frame=study["frame"]["frame"],
                  cameras=study["cameras"], side=[list(row) for row in camera.matrix_world],
                  scale=camera.data.ortho_scale, views={})

    def capture(view, prefix):
        studio.configure(scene, args, view)
        if view != "gap":
            verify_camera(scene.camera, study["cameras"][view])
        scene.render.filepath = str((args.out / f"{prefix}-{view}.png").resolve())
        bpy.ops.render.render(write_still=True)
        report["views"][prefix+"-"+view] = digest(Path(scene.render.filepath))

    capture("gap", "coat")
    clay = bpy.data.materials.new("Neutral inspection")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (.41, .40, .38, 1.)
    bsdf.inputs["Roughness"].default_value = .71
    found = set()
    for ob in scene.objects:
        if ob.type == "CURVES":
            ob.hide_render = True
        if ob.type != "MESH" or ob.name == "Floor":
            continue
        if ob.name.endswith("fitted body") or ob.name in {"Nose", "Eye.R", "Eye.L"}:
            if ob.modifiers or not ob.matrix_world.is_identity:
                raise ValueError(f"Unexpected live transform or modifier on {ob.name}")
            found.add(ob.name)
            ob.data.materials.clear()
            ob.data.materials.append(clay)
        else:
            # The fitted whiskers are independently checked triangle tubes.
            if ob.name != "Vibrissae":
                raise ValueError(f"Unrecognized mesh {ob.name}")
            ob.hide_render = True
    if len(found) != 4:
        raise ValueError("Missing body or inserts")
    for name in ("bust", "pose", "gap"):
        capture(name, "clay")
    (args.out / "views.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--samples", type=int, default=24)
    parser.add_argument("--width", type=int, default=1500)
    run(parser.parse_args(sys.argv[sys.argv.index("--") + 1:]))
