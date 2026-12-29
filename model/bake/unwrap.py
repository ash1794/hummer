"""Blender process. Preserve the source vertex array, triangulate once and store MikkTSpace per loop."""

import argparse
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seams import Pattern, align_charts, edge, triangles


def mesh(name, v, f, uv=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", np.ascontiguousarray(v, dtype="f4").ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", np.ascontiguousarray(f, dtype="i4").ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, f.shape[1], dtype="i4"))
    me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    me.update(calc_edges=True)
    if uv is not None:
        layer = me.uv_layers.new(name="Body")
        layer.data.foreach_set("uv", uv.ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def get_values(collection, name, channels):
    values = np.empty(len(collection) * channels, dtype="f4")
    collection.foreach_get(name, values)
    return values.reshape(-1, channels)


def read_frame(me):
    me.calc_tangents(uvmap="Body")
    n = get_values(me.vertices, "normal", 3)
    t = get_values(me.loops, "tangent", 3)
    sign = get_values(me.loops, "bitangent_sign", 1)
    return n, np.column_stack((t, sign)).reshape(-1, 3, 4)


def unwrap(body, out, margin):
    pattern = Pattern(body)
    cuts = pattern.mark()
    islands = pattern.islands().repeat(2)
    v = pattern.v
    f = triangles(pattern.q)
    ob = mesh("Hummer", v, f)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    me = ob.data
    me.uv_layers.new(name="Body")
    seam = np.array([edge(*e.vertices) in cuts for e in me.edges], bool)
    me.edges.foreach_set("use_seam", seam)
    if int(seam.sum()) != len(cuts):
        raise ValueError("Broken seam")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    print("Unwrapping", len(cuts), "cuts across", islands.max() + 1, "islands", flush=True)
    bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=True, margin=0.001)
    bpy.ops.uv.unwrap(
        method="MINIMUM_STRETCH", fill_holes=True, iterations=10, no_flip=True, margin=0.001
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = get_values(me.uv_layers.active.data, "uv", 2).reshape(-1, 3, 2)
    # Equalize world area per texel, reserving more of the atlas for the portrait.
    pts = v[f]
    a3 = np.linalg.norm(np.cross(pts[:, 1] - pts[:, 0], pts[:, 2] - pts[:, 0]), axis=1)
    l = uv[:, 1] - uv[:, 0]
    r = uv[:, 2] - uv[:, 0]
    a2 = l[:, 0] * r[:, 1] - l[:, 1] * r[:, 0]
    for i in np.unique(islands):
        use = islands == i
        label = pattern.z[np.argmax(use) // 2]
        density = (
            2.35 if label == "Head" and use.sum() > 1000 else 1.15 if label.startswith("Pinna") else 1
        )
        print(i, label, use.sum(), (a2[use] <= 0).sum(), a2[use].sum().round(4), flush=True)
        mid = uv[use].mean((0, 1))
        uv[use] = mid + (uv[use] - mid) * np.sqrt(a3[use].sum() / abs(a2[use]).sum()) * density * 0.03
    me.uv_layers.active.data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(
        rotate=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE"
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = get_values(me.uv_layers.active.data, "uv", 2).reshape(-1, 3, 2)
    align_charts(uv, islands)
    me.uv_layers.active.data.foreach_set("uv", uv.ravel())
    n, tangent = read_frame(me)
    np.savez(
        out / "body-uv.npz",
        v=v,
        f=f,
        n=n,
        uv=uv,
        tangent=tangent,
        island=islands,
        z=body["z"].repeat(2),
        seam=np.array(sorted(cuts), "i4"),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("body", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--margin", type=float, default=0.003)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with np.load(args.body) as body:
        unwrap(body, args.out, args.margin)
