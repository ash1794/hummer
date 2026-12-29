"""Read-only fitted strand QA. Run once per frozen Blender scene.

blender -b fitted.blend --python-exit-code 1 -P model/portrait/check_coat.py -- checks/lines
Pass --steps 4 for an additional uniform Catmull-Rom approximation. The default
uses every stored segment. Only visible CURVES layers are checked. Mesh whiskers are separate. Skin and
insert tests concern the centerline. Neither mode simulates rendered ribbon edges.
Pass --examples to save sparse per-layer inputs for close inspection.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import strand_check


def refine(p, r, steps):
    """Sample a cubic with repeated end controls. Interpolate radius linearly."""
    if steps == 1:
        return p, r
    p = p.astype("f8")
    m = np.pad(p, ((0, 0), (1, 1), (0, 0)), mode="edge")
    tangent = 0.5 * (m[:, 2:] - m[:, :-2])
    q = np.empty((len(p), (p.shape[1] - 1) * steps + 1, 3))
    width = np.empty(q.shape[:2])
    q[:, ::steps], width[:, ::steps] = p, r
    for i in range(1, steps):
        t = i / steps
        k = t * t * (3 - 2 * t)
        q[:, i::steps] = (
            (1 - k) * p[:, :-1]
            + k * p[:, 1:]
            + t * (1 - t) * ((1 - t) * tangent[:, :-1] - t * tangent[:, 1:])
        )
        width[:, i::steps] = (1 - t) * r[:, :-1] + t * r[:, 1:]
    return q, width


def interpolate(x, ids, t):
    edge = np.minimum(t.astype(int), x.shape[1] - 2)
    f = t - edge
    if x.ndim == 3:
        f = f[:, None]
    return x[ids, edge] * (1 - f) + x[ids, edge + 1] * f


def crossings(parts, p):
    """Get solid intervals. Distinguish emergence from a subsequent return."""
    spans, uncertain = {}, {}
    for key, tree in parts.items():
        spans[key], uncertain[key] = tree.intervals(p)
    b = spans["body"]
    starts = b[:, 1] == 0
    out = b[starts, 2]
    buried = out == p.shape[1] - 1
    launch = np.zeros(len(p), bool)
    launch[b[starts, 0].astype(int)] = True
    return spans, uncertain, launch, out, buried


def exposed_lengths(events, skin, arc):
    """Length inside an insert but outside the body, accounting for all overlaps."""

    def distance(i, t):
        j = min(int(t), arc.shape[1] - 2)
        return arc[i, j] + (t - j) * (arc[i, j + 1] - arc[i, j])

    result = np.zeros(len(events))
    for k, (idx, a, b, _, _) in enumerate(events):
        i = int(idx)
        left = np.searchsorted(skin[:, 0], i)
        right = np.searchsorted(skin[:, 0], i, "right")
        for _, u, v, *_ in skin[left:right]:
            if a < min(u, b):
                result[k] += distance(i, min(u, b)) - distance(i, a)
            a = max(a, v)
        if a < b:
            result[k] += distance(i, b) - distance(i, a)
    return result


class Scan:
    def __init__(self, parts, steps, floor):
        self.parts, self.steps = parts, steps
        self.lengths = {k: [] for k in parts}
        self.report = {
            "steps_per_edge": steps,
            "scene_floor": floor,
            "strands": 0,
            "roots_outside": 0,
            "exit_first_edge": 0,
            "exit_later": 0,
            "never_emerged": 0,
            "entry_without_bound_root": 0,
            "reentering_strands": 0,
            "reentry_intervals": 0,
            "ground": {},
            "contacts": {
                k: {
                    "ambiguous": 0,
                    "strands": 0,
                    "intervals": 0,
                    "terminal": 0,
                    "surface_only": 0,
                    "covered_by_skin": 0,
                    "entry_material": {},
                }
                for k in parts
            },
        }

    def add(self, name, start, p, r):
        if r.shape != p.shape[:2] or not np.isfinite(r).all() or np.any(r < 0):
            raise ValueError("Invalid radii")
        p, r = refine(p, r, self.steps)
        report = self.report
        report["strands"] += len(p)
        spans, uncertain, launch, out, buried = crossings(self.parts, p)
        report["roots_outside"] += int((~launch).sum())
        report["never_emerged"] += int(buried.sum())
        report["exit_first_edge"] += int(((out <= self.steps) & ~buried).sum())
        report["exit_later"] += int(((out > self.steps) & ~buried).sum())
        arc = np.empty(p.shape[:2])
        arc[:, 0] = 0
        arc[:, 1:] = np.cumsum(
            np.linalg.norm(np.diff(p.astype("f8", copy=False), axis=1), axis=-1), axis=1
        )
        keep = np.zeros(len(p), bool)
        for label, z in (("center", p[:, :, 2]), ("radius_bound", p[:, :, 2] - r)):
            low = z.min(1)
            stats = report["ground"].setdefault(
                label, {"minimum": float("inf"), "below_zero": 0, "below_floor": 0}
            )
            if low.min() < stats["minimum"]:
                k = low.argmin()
                stats.update(minimum=float(low[k]), layer=name, curve=start + int(k))
            stats["below_zero"] += int((low < 0).sum())
            stats["below_floor"] += int((low < report["scene_floor"]).sum())
            keep |= low < max(0, report["scene_floor"])

        for key, rows in spans.items():
            rec = report["contacts"][key]
            rec["ambiguous"] += uncertain[key]
            if key == "body":
                rows = rows[rows[:, 1] > 0]
            if not len(rows):
                continue
            idx = rows[:, 0].astype(int)
            length = interpolate(arc, idx, rows[:, 2]) - interpolate(arc, idx, rows[:, 1])
            positive = length > 0
            rec["surface_only"] += int((~positive).sum())
            idx, rows, length = idx[positive], rows[positive], length[positive]
            if not len(rows):
                continue
            keep[idx] = True
            rec["strands"] += len(np.unique(idx))
            rec["intervals"] += len(rows)
            rec["terminal"] += int((rows[:, 2] == p.shape[1] - 1).sum())
            if key == "body":
                # A loose root's first entry is a fault, but it is not a return.
                first = np.r_[True, idx[1:] != idx[:-1]]
                loose = first & ~launch[idx]
                report["entry_without_bound_root"] += int(loose.sum())
                report["reentering_strands"] += len(np.unique(idx[~loose]))
                report["reentry_intervals"] += int((~loose).sum())
            else:
                length = exposed_lengths(rows, spans["body"], arc)
                rec["covered_by_skin"] += int((length == 0).sum())
                for face in rows[:, 3].astype(int):
                    part = self.parts[key]
                    material = part.labels[part.material[face]] if face >= 0 else "started inside"
                    groups = rec["entry_material"]
                    groups[material] = groups.get(material, 0) + 1
            self.lengths[key].append(length)
            k = length.argmax()
            if length[k] > rec.get("maximum", -1.0):
                hit = interpolate(p, idx[k : k + 1], rows[k : k + 1, 1])[0]
                rec.update(
                    maximum=float(length[k]),
                    layer=name,
                    curve=start + int(idx[k]),
                    at=hit.tolist(),
                    fractional_index=float(rows[k, 1] / self.steps),
                )
        return keep, spans

    def finish(self):
        if not self.report["strands"]:
            raise ValueError("No rendered coat layers")
        for key, groups in self.lengths.items():
            if not groups:
                continue
            a = np.concatenate(groups)
            rec = self.report["contacts"][key]
            rec["positive_below_0.0001"] = int(((a > 0) & (a < 1.0e-4)).sum())
            rec["length_counts"] = np.histogram(a[a > 0], [0.0, 1.0e-4, 0.001, 0.01, 0.1, np.inf])[
                0
            ].tolist()
            if np.any(a > 0):
                rec["median"], rec["p95"] = np.percentile(a[a > 0], [50, 95]).tolist()
        return self.report


def run(args):
    import bpy

    scene = bpy.context.scene
    args.out.mkdir(parents=True, exist_ok=False)
    floor = scene.objects["Floor"]
    zs = [(floor.matrix_world @ p.co).z for p in floor.data.vertices]
    if max(zs) != min(zs):
        raise ValueError("A level floor plane is required")
    parts = strand_check.scene_data(scene, strand_check.library(args.out / "strand.so"))
    scan = Scan(parts, args.steps, zs[0])
    for layer, (name, p, r) in enumerate(strand_check.layers(scene)):
        batch = min(32768, 131072 // args.steps)
        for start in range(0, len(p), batch):
            chunk = slice(start, start + batch)
            keep, intervals = scan.add(name, start, p[chunk], r[chunk])
            if args.examples and keep.any():
                sparse = {k: v[keep[v[:, 0].astype(int)]] for k, v in intervals.items()}
                for values in sparse.values():
                    values[:, 0] += start
                np.savez(
                    args.out / f"hits-{layer:02d}-{start}.npz",
                    name=name,
                    index=np.flatnonzero(keep) + start,
                    points=p[chunk][keep],
                    radius=r[chunk][keep],
                    **sparse,
                )
    report = scan.finish()
    report["method"] = (
        "Counts for body include every positive entry past the root, including loose roots. "
        "Lengths are embedded arc lengths for body and exposed arc lengths for inserts. Counts refer to intervals "
        "unless labeled strands. The positive length bins start at 0, .0001, .001, .01, .1. "
        "The radius bound can include points beyond the actual hair ribbon. "
        "Sparse examples use original layer indices and parameters in refined edges."
    )
    report["floor_hidden"] = bool(floor.hide_render)
    report["blender"] = bpy.app.version_string
    (args.out / "strands.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print("Scanned", report["strands"], "strands")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps", type=int, choices=(1, 2, 4, 8, 16), default=1)
    parser.add_argument("--examples", action="store_true")
    run(parser.parse_args(sys.argv[sys.argv.index("--") + 1 :]))
