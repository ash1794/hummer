"""Report unweighted, two-way distances and projected eye and nose measurements."""

import argparse
import json
from pathlib import Path

import numpy as np
from features import nasal_frame
from frame import ORIGIN
from surface import Surface, compile_library

# FollowView fitting view 2 at 1920×1080. This is a focal-plane conversion,
# not a screen-space comparison of rendered pixels or a runtime observation.
PIXELS_PER_UNIT = 1080 * (0.38931 / 8.304) / 0.315


def stats(distance, points):
    i = int(np.argmax(distance))
    d = distance.astype(float)
    p95, p99 = np.percentile(d, [95, 99])
    return dict(
        samples=len(d),
        rms=float(np.sqrt(np.mean(d * d))),
        p95=float(p95),
        p99=float(p99),
        maximum=float(d[i]),
        location=points[i].tolist(),
        estimated_p95_px=float(p95 * PIXELS_PER_UNIT),
        estimated_max_px=float(d[i] * PIXELS_PER_UNIT),
    )


def compare(src, target, labels=None):
    """Closest triangle on target for each vertex of src, with no normal bias."""
    _, _, cost, triangle, _ = target.query(src.v, coordinates=True)
    distance = np.sqrt(cost)
    report = stats(distance, src.v)
    if labels is not None:
        groups = labels[triangle // 2]
        report["nearest_zone"] = {}
        for label in np.unique(groups):
            mask = groups == label
            report["nearest_zone"][str(label)] = stats(distance[mask], src.v[mask])
    return report


def offsets(hi, lo, path):
    with np.load(path) as data:
        labels = data["z"]
    centroids = lo.v[lo.f].mean(axis=1)
    return dict(
        master_vertices_to_fitted=compare(hi, lo, labels),
        fitted_vertices_to_master=compare(lo, hi),
        fitted_triangle_centres_to_master=stats(np.sqrt(hi.query(centroids)[2]), centroids),
    )


def rays(centre, halfwidth, halfheight, step):
    u, w = np.meshgrid(np.arange(-halfwidth, halfwidth, step), np.arange(-halfheight, halfheight, step))
    return np.stack([u.ravel() + centre[0], np.full(u.size, -5.0), w.ravel() + centre[2]], axis=1)


def cast(src, p):
    return src.query(p, (0, 1, 0), ray=True)[2]


def overlap(mask, reference, points):
    if not np.any(mask) or not np.any(reference):
        raise ValueError("Missing projected aperture")

    def size(m):
        return np.ptp(points[m][:, [0, 2]], axis=0).tolist()

    return dict(
        master_size=size(reference),
        fitted_size=size(mask),
        visible_samples=int(mask.sum()),
        master_samples=int(reference.sum()),
        fitted_over_master_area=float(mask.sum() / reference.sum()),
        intersection_over_union=float((mask & reference).sum() / (mask | reference).sum()),
    )


def eyes(master, body, folder, scale):
    # A smooth globe proxy matches the aperture measurement. Engravings
    # within the high iris and pupil are deliberately excluded.
    windows = {}
    axis = np.array([0.264, -0.967, 0.024])
    spacing = 2 * (0.402 + 0.391 * axis[0] / np.linalg.norm(axis)) * scale
    for side, name in ((1, "Eye.L"), (-1, "Eye.R")):
        centre = ORIGIN + np.array([side * 0.402, -0.687, 0.004]) * scale
        target = centre + np.array([side * 0.1, 0, 0]) * scale
        p = rays(target, 0.37 * scale, 0.27 * scale, 0.0018)
        delta = (0.391 * scale) ** 2 - ((p[:, [0, 2]] - centre[[0, 2]]) ** 2).sum(1)
        ideal = (delta > 0) & (centre[1] - p[:, 1] - np.sqrt(np.maximum(0.0, delta)) < cast(master, p))
        with Surface(folder / (name + ".npz")) as eye:
            actual = cast(eye, p) < cast(body, p)
        windows[name] = overlap(actual, ideal, p)
    width, height = np.mean([r["fitted_size"] for r in windows.values()], axis=0) / spacing
    metrics = json.loads((Path(__file__).resolve().parents[1] / "intended-character.json").read_text())[
        "metrics"
    ]
    for label, value in [("eyeWidth", width), ("eyeHeight", height)]:
        bounds = metrics[label]["protect"]
        windows[label] = dict(
            in_pupil_spacings=float(value), bounds=bounds, inside=bool(bounds[0] <= value <= bounds[1])
        )
    return windows


def muzzle(master, body, high, low, scale):
    # Scores for the exposed face are separate from the deliberately
    # shortened back of the leather. Include both in the full 3D report.
    p = rays(ORIGIN + np.array([0.0, 0.0, -0.61]) * scale, 0.238 * scale, 0.203 * scale, 0.0013)
    front = cast(high, p)
    fitted = cast(low, p)
    a, b = front < cast(master, p), fitted < cast(body, p)
    report = overlap(b, a, p)
    valid = a & b
    points = p[valid].copy()
    points[:, 1] += front[valid]
    report["common_front_depth_error"] = stats(abs(front[valid] - fitted[valid]), points)
    x, _, z = ((points - ORIGIN) / scale).T
    width_scale, height_shift = nasal_frame(high.v, scale)
    x, z = x / width_scale, z - height_shift
    report["wing_frame"] = dict(width_scale=width_scale, height_shift=height_shift)
    for side, name in [(1, "L"), (-1, "R")]:
        # Measure the recess against the upper bridge separately on each side.
        stripe = (side * x > 0.111) & (side * x < 0.132)
        cavity = stripe & (z > -0.607) & (z < -0.584)
        brow = stripe & (z > -0.568) & (z < -0.553)
        if not cavity.any() or not brow.any():
            raise ValueError("Missing nostril or bridge")

        def relief(depth, cavity=cavity, brow=brow):
            return float(np.median(depth[valid][cavity]) - np.median(depth[valid][brow]))

        report[name] = dict(master_relief=relief(front), fitted_relief=relief(fitted))
    return report


def seats(folder, surface):
    result = {}
    for name in ("Eye.L", "Eye.R", "Nose"):
        with Surface(folder / (name + ".npz")) as item:
            tri = item.v[item.f]
            samples = np.vstack([item.v, tri.mean(1), (0.5 * (np.roll(tri, 1, axis=1) + tri)).reshape(-1, 3)])
            cost = surface.query(samples)[2]
            i = int(cost.argmin())
            result[name] = dict(minimum=float(np.sqrt(cost[i])), location=samples[i].tolist())
    return result


def measure(master, folder):
    compile_library(folder.parent / ".bvh")
    scale = float((master / "headscale").read_text())
    result = {
        "units": "Blender world coordinates. Full surface data includes the interior insert seats.",
        "seats": {
            "samples": "Insert vertices, triangle centres and edge midpoints to skin. Sampled minimum only."
        },
        "coverage": "All vertices both ways, plus each fitted 0–2 triangle centroid to the master. Unweighted.",
        "pixels": dict(
            view="FollowView fitting 2, 1920 x 1080, estimated at focal plane", per_unit=PIXELS_PER_UNIT
        ),
    }
    with Surface(master / "Hummer.npz") as high, Surface(folder / "body.npz") as body:
        with Surface(folder / "control.npz") as control:
            result["control"] = offsets(high, control, folder / "control.npz")
            result["seats"]["control"] = seats(folder, control)
        result["seats"]["body"] = seats(folder, body)
        result["body"] = offsets(high, body, folder / "body.npz")
        result["eyes"] = eyes(high, body, folder, scale)
        result["floor"] = dict(master_minimum=float(high.v[:, 2].min()))
        x, y, z = body.v.T
        for side, label in [(1, "L"), (-1, "R")]:
            for label2, mask in [("fore", y < 3.0), ("hind", y > 4.0)]:
                ids = (side * x > 0.07) & mask & (z < 0.10)
                result["floor"][label2 + "." + label] = float(z[ids].min())
        with Surface(master / "Nose.npz") as leather, Surface(folder / "Nose.npz") as nose:
            result["nose"] = offsets(leather, nose, folder / "Nose.npz")
            result["front_nose"] = muzzle(high, body, leather, nose, scale)
    (folder / "fit.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if not all(result["eyes"][key]["inside"] for key in ("eyeWidth", "eyeHeight")):
        raise ValueError("Inspect fitted eye apertures")
    if any(result["front_nose"][key]["fitted_relief"] <= 0.0 for key in ("L", "R")):
        raise ValueError("Inspect fitted alar relief")
    if any(abs(v - result["floor"]["master_minimum"]) > 1.0e-5 for v in result["floor"].values()):
        raise ValueError("Inspect paw contacts")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("master", type=Path)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    result = measure(args.master, args.folder)
    for key in ["eyes", "front_nose", "floor"]:
        print(key, result[key])
