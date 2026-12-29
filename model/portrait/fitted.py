"""Render a verified posed game-mesh study in the same Cycles set as the dense sculpt."""

import argparse
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "bake")]
import assembly
from coat_clearance import Clearance
import ear_transport
import eyes
import groom
import runtime_features as features
import runtime_whiskers
import studio
from wash_gap import WashGap, lifting_side
from unwrap import mesh, read_frame


def arguments():
    ap = argparse.ArgumentParser(description=__doc__)
    for folder in ("cage", "bake", "atlas", "motion", "out"):
        ap.add_argument(folder, type=Path)
    ap.add_argument("--frame", type=int, default=1)
    ap.add_argument("--camera-frame", type=int, help="Lock framing to one verified pose for a sequence")
    ap.add_argument("--frame-range", nargs=2, type=int, metavar=("FIRST", "LAST"),
                    help="Fit the action view to this inclusive sequence at a fixed camera position")
    ap.add_argument("--check-strands", action="store_true", help="Reject centerline, root and floor faults before rendering")
    ap.add_argument("--variant", choices=["desktop", "mobile"], default="desktop")
    ap.add_argument("--hairs", type=int, default=950000)
    ap.add_argument("--width", type=int, default=1200)
    ap.add_argument("--seed", type=int, default=941)
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--views", default="bust,profile,three")
    ap.add_argument("--device", choices=["auto", "cpu"], default="auto")
    ap.add_argument("--save", action="store_true")
    ap.add_argument("--portrait-whiskers", action="store_true", help="Subdivide exposed whiskers for close stills")
    if "--" not in sys.argv:
        ap.error("Pass the folders after Blender --")
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if args.hairs < 0 or min(args.samples, args.width, args.frame) < 1:
        ap.error("Invalid count, resolution, samples or frame")
    if args.check_strands and not args.hairs:
        ap.error("--check-strands needs a nonempty coat")
    if args.frame_range and (args.camera_frame is None or "action" not in args.views.split(",")):
        ap.error("--frame-range needs a fixed --camera-frame and the action view")
    args.bust = False
    return args


def coating(body, normal, pigment, scale):
    mat = bpy.data.materials.new("Fitted body • baked colour and tangent detail")
    mat.use_nodes = True
    nt = mat.node_tree
    shader = nt.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = 0.84
    shader.inputs["Specular IOR Level"].default_value = 0.17
    shader.inputs["Sheen Weight"].default_value = 0.083
    shader.inputs["Sheen Roughness"].default_value = 0.61

    def tex(path, colour, y):
        image = bpy.data.images.load(str(path.resolve()))
        image.colorspace_settings.name = colour
        image.pack()
        image.filepath_raw = "//" + path.name
        sample = nt.nodes.new("ShaderNodeTexImage")
        sample.image = image
        sample.location = (-970, y)
        return sample.outputs["Color"]

    nt.links.new(tex(pigment, "sRGB", 270), shader.inputs["Base Color"])
    vector = nt.nodes.new("ShaderNodeNormalMap")
    vector.uv_map = "Body"
    vector.location = (-635, -112)
    nt.links.new(tex(normal, "Non-Color", -110), vector.inputs["Color"])
    nt.links.new(vector.outputs["Normal"], shader.inputs["Normal"])
    ear_transport.apply(body.data, shader, scale)
    body.data.materials.append(mat)


def eye_material(me, data, side, seed):
    wet, rim = eyes._tissue(me.name + " • wet margin", 0.25, 0.27)
    rim.inputs["Coat Weight"].default_value = 0.31
    rim.inputs["Coat Roughness"].default_value = 0.09
    dome, cap = eyes._tissue(me.name + " • dome", 0.070, 0.36)
    cap.inputs["IOR"].default_value = 1.34
    me.materials.append(wet)
    me.materials.append(dome)
    me.polygons.foreach_set("material_index", (data["face_surface"] < -2.5).astype("i4"))
    eyes._colour(me, data["water"] * (0.62, 0.74, 0.82))
    # Sample the shader field in the orbital plane. Interpolating the pupil
    # on the sparse geometry makes a polygonal highlight in close portraits.
    size = 512
    st = (np.arange(size) + 0.5) / size - 0.5
    coords = 0.132 * np.stack(np.meshgrid(st, st, indexing="xy"), axis=-1)
    rgba = np.ones((size, size, 4), dtype="f4")
    rgba[:, :, :3] = features.iris_preview(coords, side, seed)
    ir = bpy.data.images.new(me.name + " • stroma", size, size, alpha=True, float_buffer=True)
    ir.colorspace_settings.name = "Non-Color"
    ir.pixels.foreach_set(rgba.ravel())
    ir.update()
    ir.pack()
    uv = me.uv_layers.new(name="Orbital coordinates")
    uv.data.foreach_set("uv", (0.5 + data["rest"][data["f"], :2] / 0.132).astype("f4").ravel())
    tx = dome.node_tree.nodes.new("ShaderNodeTexImage")
    tx.image = ir
    tx.extension = "EXTEND"
    tx.location = (-650, 30)
    dome.node_tree.links.new(tx.outputs["Color"], cap.inputs["Base Color"])


def details(args, pose, rigid):
    parts = features.build(args.cage, seed=args.seed)
    for key, part in parts.items():
        me = mesh(key, pose[key], part["f"]).data
        angles = np.einsum("ni,ji->nj", features.corneal_preview(part).reshape(-1, 3), rigid[:, :3])
        if not np.isfinite(angles).all():
            raise ValueError(f"Invalid {key} normals")
        me.normals_split_custom_set(angles.tolist())
        if key.startswith("Eye."):
            eye_material(me, part, 1 if key == "Eye.L" else -1, args.seed)
        else:
            eyes._colour(me, part["preview"])
            mat, shader = eyes._tissue("Nose • leather", 0.387, 0.35)
            shader.inputs["Subsurface Weight"].default_value = 0.09
            shader.inputs["Subsurface Scale"].default_value = 0.010
            eyes.leather_detail(mat, shader, float((args.cage / "headscale").read_text()))
            me.materials.append(mat)
    part = runtime_whiskers.build(args.cage, seed=args.seed, render=args.portrait_whiskers)["Whiskers"]
    with np.load(args.cage / "body.npz") as data:
        binding = runtime_whiskers.motion_binding(data)
    part, pressure = runtime_whiskers.motion_pose(part, pose["body"], rigid, binding, floor=True)
    v = np.einsum("ni,ji->nj", part["v"], rigid[:, :3]) + rigid[:, 3]
    normals = np.einsum("ni,ji->nj", part["n"], rigid[:, :3])
    if not np.isfinite(v).all() or not np.isfinite(normals).all():
        raise ValueError("Invalid posed whiskers")
    me = mesh("Vibrissae", v, part["f"]).data
    me.normals_split_custom_set_from_vertices(normals.tolist())
    # Thin keratin is partly transmissive at this angle. Keep the live
    # tube radii and taper, let the coat show through in the Cycles study.
    eyes._colour(me, part["c"] * 0.68)
    mat, _ = eyes._tissue("Whiskers • keratin", 0.36, 0.28)
    mat.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.50
    me.materials.append(mat)
    return len(part["f"]), pressure


def aim(sc, rigid, pose, frame):
    """Keep close cameras with the head and preserve the stage for the wide shots."""
    if frame == 1:
        return
    transform = Matrix(rigid.tolist()).to_4x4()
    sc.view_layers[0].update()
    for camera in sc.objects:
        if camera.type != "CAMERA":
            continue
        if camera.name in studio.PORTRAIT:
            if camera.name == "bust":
                # Include the working paw, even with the chin tucked.
                anchor = Vector((0, -2.115, 9.499))
                offset = transform @ anchor - anchor
                camera.location += offset + Vector((0, 0, -0.54))
                camera.data.lens *= 0.75
            else:
                camera.matrix_world = transform @ camera.matrix_world
        else:
            if camera.name not in {"front", "back", "profile", "pose", "side", "right", "oppose", "hip"}:
                continue
            # Make room for a raised tail or an outstretched front paw.
            cam = np.array(camera.matrix_world.inverted())
            p = np.einsum("ni,ji->nj", pose["body"], cam[:3, :3]) + cam[:3, 3]
            extent = np.maximum(np.abs(p[:, 0]) + 0.74, (np.abs(p[:, 1]) + 0.36) * camera["Frame aspect"])
            if camera.data.type == "ORTHO":
                camera.data.ortho_scale = max(camera.data.ortho_scale, float(2.1 * extent.max()))
            else:
                angle = (extent / -p[:, 2]).max()
                camera.data.lens = min(camera.data.lens, float(36.0 / (2.1 * angle)))


def main():
    args = arguments()
    scale = float((args.cage / "headscale").read_text())
    uv = assembly.maps(args.cage, args.bake, args.atlas, args.variant)
    pose, rigid, status = assembly.pose_arrays(args.cage, args.motion, args.frame)
    sc = bpy.context.scene
    old = [o for o in sc.objects if o.type == "MESH" and o.name != "Floor"]
    if len(old) != 4 or any(o.type == "CURVES" for o in sc.objects):
        raise ValueError("Start from the grey four-part master with the camera stage")
    args.out.mkdir(parents=True, exist_ok=False)
    for o in old:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    studio.setup(sc, args)
    camera_frame = args.frame if args.camera_frame is None else args.camera_frame
    if camera_frame == args.frame:
        aim(sc, rigid, pose, args.frame)
    else:
        frozen, fixed_head, _ = assembly.pose_arrays(args.cage, args.motion, camera_frame)
        aim(sc, fixed_head, frozen, camera_frame)
    if args.frame_range:
        first, last = args.frame_range
        capture = np.load(args.motion / "evaluated.npy", mmap_mode="r")
        if not 1 <= first <= args.frame <= last <= len(capture):
            raise ValueError("Frame outside action or action outside study")
        sc.view_layers[0].update()
        action = sc.objects["bust"].copy()
        action.data = action.data.copy()
        action.name = "action"
        action["Frame aspect"] = .8
        ratio, shift = assembly.action_frame(capture[first - 1:last], action.matrix_world)
        action.data.sensor_fit = 'VERTICAL'
        action.data.lens = ratio * action.data.sensor_height
        action.data.shift_x, action.data.shift_y = shift
        sc.collection.objects.link(action)
        action.hide_set(True)
    body = mesh("Hummer • fitted body", uv["v"], uv["f"], uv["uv"])
    n, t = read_frame(body.data)
    if not np.allclose(n, uv["n"], atol=2e-6) or not np.allclose(t, uv["tangent"], atol=2e-6):
        raise ValueError("Changed normals or tangent basis after import")
    coating(body, args.bake / "normal.png", args.atlas / f"albedo-{args.variant}.png", scale)
    hair = []
    guard = None
    gap = None
    if args.hairs:
        guard = Clearance.fitted(args.cage, pose, args.out)
        side = lifting_side(status["label"])
        if side:
            with np.load(args.cage / "body.npz") as cage:
                gap = WashGap(cage, pose, side)
        hair = groom.apply(body, args.hairs, scale, args.seed, pose=pose["body"],
                           use_atlas=True, guard=guard, wash=gap)
        if not hair or guard.stats["accepted"] < .98*guard.stats["requested"]:
            raise ValueError(f"Too many lost follicles in this pose: {guard.stats}")
        print("COAT clearance", guard.stats, flush=True)
    body.data.vertices.foreach_set("co", np.ascontiguousarray(pose["body"], dtype="f4").ravel())
    body.data.update()
    whiskers, pressure = details(args, pose, rigid)
    sc.view_layers[0].update()
    if args.check_strands:
        import check_coat

        for mode in ("lines", "cubic"):
            check_coat.run(argparse.Namespace(
                out=args.out / mode, steps=1, cubic=mode == "cubic", examples=False, strict=True
            ))
    sc["Study"] = f"Fitted topology • {status['label']} • offline Cycles pose"
    report = {
        "scope": "Fitted geometry, artist lighting and offline strands. No engine clearance.",
        "frame": status,
        "camera_frame": camera_frame,
        "frame_range": args.frame_range,
        "cameras": {
            c.name: {"world": [list(row) for row in c.matrix_world], "lens": c.data.lens,
                     "shift": [c.data.shift_x, c.data.shift_y], "sensor": c.data.sensor_fit,
                     "ortho_scale": c.data.ortho_scale, "type": c.data.type}
            for c in sc.objects if c.type == "CAMERA" and c.name in args.views.split(",")
        },
        "variant": args.variant,
        "clearance": guard.stats if guard else None,
        "wash_gap": gap.result(sum(len(h.data.curves) for h in hair)) if gap else None,
        "whisker_triangles": whiskers,
        "portrait_whiskers": args.portrait_whiskers,
        "cheek_flex": pressure,
        "body_triangles": len(uv["f"]),
        "seed": args.seed,
        "samples": args.samples,
        "roots": sum(len(h.data.curves) for h in hair),
        "views": {},
        "inputs": {
            p.name: assembly.digest(p)
            for p in (
                args.cage / "body.npz",
                args.bake / "report.json",
                args.atlas / "albedo.json",
                args.motion / "summary.json",
                *sorted(HERE.glob("*.py")),
            )
        },
    }
    print("ASSEMBLED", report["roots"], report["frame"]["label"], flush=True)
    studio.render(sc, args, report, "Hummer-Fitted.blend")


if __name__ == "__main__":
    main()
