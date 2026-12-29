"""Transfer Hummer's projected standing meshes into the neutral bind frame."""

import argparse
import json
from contextlib import ExitStack
from pathlib import Path
from shutil import copyfile

import numpy as np
from distances import measure
from make import HERE, PARTS, fingerprint, study_helpers
from net import unit, vnorm
from stance import transfer
from surface import Surface
from wire import png, view

CHUNK = 100_000
ARCHIVES = [name + ".npz" for name in PARTS]
REGISTERED = [*ARCHIVES, "headscale", "Hummer-retopo.blend"]


def inputs(master, registered, study):
    source = fingerprint(master, study)
    source["master/Hummer.blend"] = study.digest(master / "Hummer.blend")
    for name in [*REGISTERED, "retopo.json"]:
        source["registered/" + name] = study.digest(registered / name)
    record = json.loads((registered / "retopo.json").read_text())
    for name in ("Hummer.npz", "Nose.npz", "headscale"):
        key = "master/" + name
        if source[key] != record["source"][key]:
            raise ValueError(f"Registered study uses a different {key}")
    for name in REGISTERED:
        if source["registered/" + name] != record["artifacts"][name]:
            raise ValueError(f"Registered study changed since fitting {name}")
    return source


def chest_adjustment(registered):
    """Read one shared shoulder boundary in the original registration."""
    anchors = []
    for name in ("body", "control"):
        with np.load(registered / (name + ".npz")) as mesh:
            anchors.append(mesh["v"][mesh["g.Shoulders"]].astype(float))
    # Keep the historic drop when the whole shoulder clears the foreleg
    # fade. A slightly wider chest can reach it above the lowest point.
    drop = 2.0 * max(0.0, 4.36 - float(anchors[0][:, 2].min()))
    points = np.concatenate(anchors)
    for step in range(1 + int(np.ceil((0.5 - drop) * 1000))):
        candidate = min(drop + 0.001 * step, 0.5)
        moved = transfer(points, chest_drop=candidate)
        if np.array_equal(moved, points):
            return candidate
    raise ValueError("Cannot preserve shoulders within the calibrated standing frame")


def positions(v, chest_drop):
    """Check the original double precision transfer and the stored float32 result."""
    out = np.empty(v.shape, "f4")
    error = rounded = 0.0
    for start in range(0, len(v), CHUNK):
        section = slice(start, start + CHUNK)
        points = v[section]
        moved = transfer(points, chest_drop=chest_drop)
        out[section] = moved
        error = max(error, float(abs(transfer(moved, True, chest_drop) - points).max()))
        rounded = max(rounded, float(abs(transfer(out[section], True, chest_drop) - points).max()))
    if error > 1e-9 or rounded > 2e-5 or not np.array_equal(v[:, 2], out[:, 2]):
        raise ValueError("Inspect neutral inversion and pad height")
    return out, dict(inverse_max_abs=error, inverse_max_abs_float32=rounded)


def geometry(v, u, f):
    ratios = []
    minimum = 1.0
    for start in range(0, len(f), CHUNK):
        ids = f[start : start + CHUNK]
        q = u[ids].astype(float)
        sides = np.roll(q, -1, axis=1) - q
        turns = unit(np.cross(sides, np.roll(sides, -1, axis=1)))
        normal = unit(np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]))
        minimum = min(minimum, float((normal[:, None] * turns).sum(-1).min()))
        i, j = ids[:, [0, 1, 2, 3, 0]], ids[:, [1, 2, 3, 0, 2]]
        before = np.linalg.norm(v[i].astype(float) - v[j], axis=-1)
        after = np.linalg.norm(u[i].astype(float) - u[j], axis=-1)
        ratios.append((after / before).ravel())
    if minimum <= 0.0:
        raise ValueError("Reversed quad corner in neutral pose")
    ratios = np.percentile(np.concatenate(ratios), [0, 1, 50, 99, 100])
    if not np.isfinite(ratios).all() or ratios[0] <= 0.0:
        raise ValueError("Collapsed edge")
    return dict(
        vertices=len(v),
        quads=len(f),
        min_corner_cosine=minimum,
        neutral_over_registered_edges_including_diagonal=ratios.tolist(),
    )


def pads(v, u):
    """The complete toe box must translate as one piece."""
    x, y, z = v.T
    result = {}
    for side, sign in (("L", 1), ("R", -1)):
        for location, mask in (("fore", y < 3.0), ("hind", y > 4.0)):
            idx = (sign * x > 0.0) & mask & (z < 0.395)
            if not idx.any():
                raise ValueError(f"Missing {location} pads")
            shifts = u[idx].astype(float) - v[idx]
            span = np.ptp(shifts, axis=0)
            if span.max() > 2e-6:
                raise ValueError("Toe box lost rigidity")
            result[location + "." + side] = dict(
                vertices=int(idx.sum()),
                shift=shifts.mean(0).tolist(),
                max_deviation=float(span.max()),
                floor=float(z[idx].min()),
            )
    return result


def prepare(source, out, name, report, chest_drop):
    with np.load(source / (name + ".npz")) as data:
        arrays = dict(data)
    v, f = arrays["v"], arrays["f"]
    u, metrics = positions(v, chest_drop)
    metrics.update(geometry(v, u, f))
    metrics["pads"] = pads(v, u)
    arrays["v"] = u
    report[name] = metrics
    # The dense normals come from Blender on reload, as in the sculpt exporter.
    if name != "Hummer":
        arrays["n"] = vnorm(u.astype(float), f).astype("f4")
        for group in ("Face", "Skull", "Neck", "Shoulders", "Tail root"):
            ids = arrays["g." + group]
            if not np.array_equal(v[ids], u[ids]):
                raise ValueError(f"Moved protected group {group}")
        metrics["centres"] = {
            key[2:]: u[idx].astype(float).mean(0).tolist()
            for key, idx in arrays.items()
            if key.startswith(
                ("g.Elbow.", "g.Stifle.", "g.Hock.", "g.Caudal section ", "g.Front paw.", "g.Rear paw.")
            )
            and "•" not in key
        }
    np.savez(out / (name + ".npz"), **arrays)
    if name != "Hummer":
        delta = v.astype(float) - u
        if not np.array_equal(u + delta, v):
            raise ValueError("Inexact registration corrective")
        return delta


def sheet(folder, body):
    """Matched orthographic front, profile, back and rear leg views."""
    with ExitStack() as stack:
        parts = []
        for name in (body, "Eye.L", "Eye.R", "Nose"):
            path = folder / (name + ".npz")
            part = stack.enter_context(Surface(path))
            colors = np.tile(np.array([214, 215, 215], dtype="u1"), (len(part.f) // 2, 1))
            if name.startswith("Eye"):
                with np.load(path) as data:
                    if "materials" in data:
                        colors[:] = np.array([[214, 215, 215], [103, 118, 114], [33, 37, 39]])[
                            data["materials"][::2]
                        ]
                    else:
                        colors[data["z"] == "Iris"] = [103, 118, 114]
                        colors[data["z"] == "Pupil"] = [33, 37, 39]
            if name == "Nose":
                colors[:] = [146, 130, 122]
            parts.append((colors, part))
        origin = (0.0, 5.92, 5.77)
        side = view(parts, origin, 21.2, 90, 0, 1280, 740, False)
        front = view(parts, origin, 6.0, 0, 0, 400, 800, False)
        rear = view(parts, origin, 6.0, 180, 0, 400, 800, False)
        hock = view(parts, (0, 8.8, 3.42), 4.8, 132, 0, 480, 800, False)
    png(folder / "stance.png", np.vstack([side, np.hstack([front, rear, hock])]))


def review(master, registered, out):
    study = study_helpers()
    blender = study.blender()
    source = inputs(master, registered, study)
    dense = out / "master"
    out.mkdir(parents=True, exist_ok=False)
    dense.mkdir()
    chest_drop = chest_adjustment(registered)
    report = dict(
        chest_drop=chest_drop,
        scope="Neutral standing pose. Source head inserts remain seated in the dense sculpt. Fitted assemblies use independent closed inserts. Motion checks are separate.",
        command="python3 -B model/retopo/neutral.py MASTER REGISTERED OUTPUT",
        source=source,
        edge_statistics=["min", "p01", "median", "p99", "max"],
        corrective="Add the matching float64 displacement to body or control vertices to recover the registered pose.",
        meshes={},
    )
    for folder, dest, files in [
        (master, dense, ["headscale", "Nose.npz"]),
        (registered, out, ["headscale", *ARCHIVES[2:]]),
    ]:
        for name in files:
            copyfile(folder / name, dest / name)
    delta = {name: prepare(registered, out, name, report["meshes"], chest_drop) for name in PARTS[:2]}
    np.savez(out / "corrective.npz", **delta)
    prepare(master, dense, "Hummer", report["meshes"], chest_drop)
    study.run([*blender, HERE / "pose_blender.py", "--", master, registered, out], out / "keys.log")
    study.run([*blender, HERE / "inspect_mesh.py", "--", out, "--reload-only"], out / "reload.log")
    fit = measure(dense, out)
    sheet(out, "body")
    sheet(dense, "Hummer")
    if inputs(master, registered, study) != source:
        raise RuntimeError("Inputs changed during transfer")
    files = [*REGISTERED, "corrective.npz", "mesh.json", "fit.json", "stance.png"]
    files.extend(
        "master/" + name
        for name in (
            "Hummer.blend",
            "Hummer.npz",
            "Nose.npz",
            "Eye.L.npz",
            "Eye.R.npz",
            "headscale",
            "stance.png",
        )
    )
    report["artifacts"] = {name: study.digest(out / name) for name in files}
    (out / "neutral.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print("Stored", out / "neutral.json")
    print("Neutral master to body RMS", fit["body"]["master_vertices_to_fitted"]["rms"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("master", "registered", "out"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    review(args.master.resolve(), args.registered.resolve(), args.out.resolve())
