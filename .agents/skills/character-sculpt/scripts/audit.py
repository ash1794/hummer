"""Open an authored Blender file read-only and check explicitly named, closed parts."""
import argparse
import json
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils.bvhtree import BVHTree
import numpy as np


def check(obj, quads_only, intersections):
    mesh = obj.data
    v = np.empty(3 * len(mesh.vertices), dtype=np.float32)
    mesh.vertices.foreach_get("co", v)
    if not np.isfinite(v).all() or not len(v) or not len(mesh.polygons):
        raise ValueError(f"{obj.name}: missing faces or invalid positions")
    v = v.reshape(-1, 3)
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bm.normal_update()
        bm.faces.ensure_lookup_table()
        count = len(bm.faces)
        volume = bm.calc_volume(signed=True)
        scale = max(float(np.ptp(v, axis=0).max()), 1e-9)
        issues = {
            "invalid_vertices": sum(not x.is_manifold for x in bm.verts),
            "boundary_or_nonmanifold_edges": sum(not e.is_manifold for e in bm.edges),
            "inconsistent_edges": sum(e.is_manifold and not e.is_contiguous for e in bm.edges),
            "degenerate_faces": sum(f.calc_area() < scale**2 * 1e-13 for f in bm.faces),
            "inward_or_zero_volume": int(volume <= 0.0),
        }
        non_quads = sum(len(f.verts) != 4 for f in bm.faces)
        if quads_only:
            issues["non_quads"] = non_quads
        # A bow-tie or reversed corner can survive a signed-volume test.
        if not non_quads:
            loops = np.empty(len(mesh.loops), dtype=np.int32)
            mesh.loops.foreach_get("vertex_index", loops)
            bad = 0
            for start in range(0, count, 100000):
                q = v[loops.reshape(-1, 4)[start:start + 100000]].astype(np.float64)
                edges = np.roll(q, -1, axis=1) - q
                normals = np.cross(edges, np.roll(edges, -1, axis=1))
                bad += int(np.sum(np.min((normals * normals.mean(1)[:, None]).sum(2), axis=1) <= 0))
            issues["invalid_quad_corners"] = bad
        examples = []
        if intersections:
            tree = BVHTree.FromBMesh(bm)
            hits = 0
            for i, j in tree.overlap(tree):
                if i >= j or not set(bm.faces[i].verts).isdisjoint(bm.faces[j].verts):
                    continue
                hits += 1
                if hits <= 8:
                    examples.append((i, j))
            issues["intersecting_nonadjacent_pairs"] = hits
        return dict(object=obj.name, faces=count, vertices=len(bm.verts), non_quads=non_quads,
                    local_bounds=[v.min(0).tolist(), v.max(0).tolist()],
                    euler=len(bm.verts)-len(bm.edges)+count, signed_volume=volume,
                    intersections_tested=intersections, examples=examples, issues=issues)
    finally:
        bm.free()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("file", type=Path)
    p.add_argument("--objects", nargs="+", required=True, help="Unique exact names or prefixes of the intended solid mesh objects")
    p.add_argument("--report", type=Path, required=True)
    p.add_argument("--quads", action="store_true")
    p.add_argument("--intersections", action="store_true", help="For game meshes. Pair enumeration may be expensive on dense sculpts")
    args = p.parse_args(sys.argv[sys.argv.index("--")+1:])
    src = args.file.resolve()
    out = args.report.resolve()
    if out == src or out.suffix != ".json":
        raise ValueError("Write to a separate JSON report")
    bpy.ops.wm.open_mainfile(filepath=str(src), load_ui=False, use_scripts=False)
    rows = []
    for prefix in args.objects:
        matches = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith(prefix)]
        if len(matches) != 1 or any(r["object"] == matches[0].name for r in rows):
            raise ValueError(f"{prefix}: specify each solid once, using an unambiguous name")
        rows.append(check(matches[0], args.quads, args.intersections))
    report = dict(scope="Rest mesh in local coordinates, before modifiers. Each object checked separately.", parts=rows)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    for row in rows:
        print(row["object"], row["faces"], row["issues"])
    if any(any(r["issues"].values()) for r in rows):
        raise ValueError("Geometry defects found. Inspect the JSON report")


if __name__ == "__main__":
    main()
