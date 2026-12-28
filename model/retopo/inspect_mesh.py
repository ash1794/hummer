"""Build and reopen an editable Blender study. Check both fixed triangle assemblies."""

import argparse
import importlib.util
import itertools
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
AUDIT = HERE.parents[1] / ".agents/skills/character-sculpt/scripts/audit.py"
PARTS = ("control", "body", "Nose", "Eye.L", "Eye.R")


def material(name, color):
    item = bpy.data.materials.new(name)
    item.diffuse_color = (*color, 1.0)
    return item


def create(folder, file):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Hummer • Quad study"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 0.38931 / 8.304
    scene["Source"] = "Retopology study. Toggle between body and control before editing."
    scene["Head scale"] = float((folder / "headscale").read_text())
    clay = material("Clay", (0.45, 0.45, 0.45))
    nose = material("Nasal leather", (0.35, 0.26, 0.24))
    iris = material("Iris", (0.105, 0.138, 0.126))
    pupil = material("Pupil", (0.018, 0.021, 0.023))
    for name in PARTS:
        with np.load(folder / (name + ".npz")) as data:
            p, f, z = data["v"], data["f"], data["z"]
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(p.tolist(), [], f.tolist(), shade_flat=False)
            mesh.update()
            obj = bpy.data.objects.new(name, mesh)
            scene.collection.objects.link(obj)
            mesh.materials.append(nose if name == "Nose" else clay)
            if name.startswith("Eye."):
                mesh.materials.append(iris)
                mesh.materials.append(pupil)
                indices = np.where(z == "Pupil", 2, np.where(z == "Iris", 1, 0))
                mesh.polygons.foreach_set("material_index", indices.astype("i4"))
            for key in data.files:
                if key.startswith("g."):
                    obj.vertex_groups.new(name=key[2:]).add(data[key].tolist(), 1.0, "REPLACE")
            labels, regions = np.unique(z, return_inverse=True)
            mesh["zones"] = json.dumps(labels.tolist(), ensure_ascii=False)
            column = mesh.attributes.new("Zone", "INT", "FACE")
            column.data.foreach_set("value", regions.ravel().astype("i4"))
            if name == "control":
                obj.hide_render = True
                obj.show_wire = True
    bpy.context.view_layer.update()
    scene.objects["control"].hide_set(True)
    bpy.context.view_layer.objects.active = scene.objects["body"]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.region_3d.view_location = (0.0, 5.6, 5.8)
                view.region_3d.view_distance = 22.0
                view.clip_end = 200.0
                view.shading.color_type = "MATERIAL"
    bpy.ops.wm.save_as_mainfile(filepath=str(file), compress=True)


def arrays(obj):
    m = obj.data
    v = np.empty((len(m.vertices), 3), np.float32)
    f = np.empty((len(m.polygons), 4), np.int32)
    if any(p.loop_total != 4 for p in m.polygons):
        raise ValueError(f"Expected all quads on {obj.name}")
    m.vertices.foreach_get("co", v.ravel())
    m.loops.foreach_get("vertex_index", f.ravel())
    return v, f


def split_check(v, f):
    triangles = f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    tree = BVHTree.FromPolygons(v.tolist(), triangles.tolist(), all_triangles=True)
    bad = [(i, j) for i, j in tree.overlap(tree) if i < j and set(triangles[i]).isdisjoint(triangles[j])]
    return tree, bad


def components(v, f):
    graph = [[] for _ in v]
    for a, b, c, d in f:
        graph[a].append(b)
        graph[b].append(c)
        graph[c].append(d)
        graph[d].append(a)
    seen = set()
    count = 0
    for i in range(len(v)):
        if i in seen:
            continue
        count += 1
        queue = [i]
        while queue:
            k = queue.pop()
            if k not in seen:
                seen.add(k)
                queue.extend(graph[k])
    return count


def verify(folder, file):
    spec = importlib.util.spec_from_file_location("sculpt_audit", AUDIT)
    audit = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(audit)
    bpy.ops.wm.open_mainfile(filepath=str(file), load_ui=False, use_scripts=False)
    report = {
        "scope": "Rest pose. Blender quad tests and fixed 0–2 triangle tests on the reopened file. Control and render are alternatives.",
        "blender": bpy.app.version_string,
        "meshes": {},
        "between_parts": {},
    }
    trees = {}
    for name in PARTS:
        obj = bpy.data.objects[name]
        v, f = arrays(obj)
        with np.load(folder / (name + ".npz")) as data:
            if not np.array_equal(v, data["v"]) or not np.array_equal(f, data["f"]):
                raise ValueError(f"{name} changed on Blender reload")
            n = data["n"]
            if not np.isfinite(n).all() or not np.allclose(np.linalg.norm(n, axis=1), 1.0, atol=1e-6):
                raise ValueError(f"{name} has invalid stored normals")
            if {k[2:] for k in data.files if k.startswith("g.")} != set(obj.vertex_groups.keys()):
                raise ValueError(f"{name} lost feature groups")
            groups = [[] for _ in obj.vertex_groups]
            for vertex in obj.data.vertices:
                for membership in vertex.groups:
                    if membership.weight != 1.0:
                        raise ValueError(f"{name} has a changed feature tag")
                    groups[membership.group].append(vertex.index)
            for group in obj.vertex_groups:
                if not np.array_equal(groups[group.index], data["g." + group.name]):
                    raise ValueError(f"{name} lost members of {group.name}")
            indices = np.empty(len(f), "i4")
            obj.data.attributes["Zone"].data.foreach_get("value", indices)
            labels = np.array(json.loads(obj.data["zones"]))
            if not np.array_equal(data["z"], labels[indices]):
                raise ValueError(f"{name} lost zone labels")
        item = audit.check(obj, True, True)
        trees[name], bad = split_check(v, f)
        q = v[f].astype(float)
        face = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
        item["components"] = components(v, f)
        item["issues"].update(
            unexpected_components=int(item["components"] != 1),
            fixed_split_nonadjacent_pairs=len(bad),
            reversed_mean_normal=int(((face * n[f].mean(1)).sum(1) <= 0).sum()),
            duplicate_faces=len(f) - len(np.unique(np.sort(f, axis=1), axis=0)),
            unexpected_euler=int(item["euler"] != 2),
        )
        item["fixed_split_examples"] = bad[:8]
        report["meshes"][name] = item
        print(name, len(f), item["issues"])
    for a, b in itertools.combinations(PARTS, 2):
        if (a, b) == ("control", "body"):
            continue
        hits = trees[a].overlap(trees[b])
        report["between_parts"][a + " / " + b] = len(hits)
    (folder / "mesh.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    if any(report["between_parts"].values()) or any(
        any(row["issues"].values()) for row in report["meshes"].values()
    ):
        raise ValueError("Geometry defects on reload. See mesh.json.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--reload-only", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    folder = args.folder.resolve()
    file = folder / "Hummer-retopo.blend"
    if not args.reload_only:
        if file.exists():
            raise FileExistsError(file)
        create(folder, file)
    verify(folder, file)


if __name__ == "__main__":
    main()
