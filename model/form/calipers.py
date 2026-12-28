"""Uncoated standing sculpt only. See ../intended-character.json for target ranges.

Use measured eye caps, visible apertures and nose profile. The inferred
anatomical registration of a standing pose is specific to Hummer's neutral
master. Never apply this to a posed mesh or enforce a score for likeness.
"""

import json
from pathlib import Path

import numpy as np
from mathutils.bvhtree import BVHTree


def vertices(ob):
    v = np.empty(len(ob.data.vertices) * 3, dtype="f4")
    ob.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3).astype(float)


def eyelids(body, v, eyes):
    """Project actual geometry along +Y. Cast only through the orbital region."""
    indices = np.empty(len(body.data.loops), dtype="i4")
    body.data.loops.foreach_get("vertex_index", indices)
    quads = indices.reshape(-1, 4)
    x, y, z = v.T
    roi = (abs(x) < 1) & (y < -1.8) & (z > 9.05) & (z < 9.92)
    faces = quads[roi[quads].any(axis=1)]
    used, remap = np.unique(faces.ravel(), return_inverse=True)
    skull = BVHTree.FromPolygons(v[used].tolist(), remap.reshape(-1, 4).tolist())
    apertures = []
    centres = []
    for eye in eyes:
        points = vertices(eye)
        # The first ring bounds the closed anterior pole in the review insert.
        pole = points[:192].mean(0)
        if np.ptp(points[:192], axis=0).max() > 0.01:
            raise ValueError("Changed eye topology. Register the new pupil landmark")
        centres.append(pole)
        globe = BVHTree.FromPolygons(points.tolist(), [p.vertices[:] for p in eye.data.polygons])
        visible = []
        for u in np.arange(pole[0] - 0.37, pole[0] + 0.37, 0.003):
            for w in np.arange(pole[2] - 0.30, pole[2] + 0.24, 0.003):
                start = (u, -5.0, w)
                front = globe.ray_cast(start, (0, 1, 0))[3]
                if front is not None and skull.ray_cast(start, (0, 1, 0), front)[0] is None:
                    visible.append((u, w))
        if not visible:
            raise ValueError("The eyeball has no visible aperture")
        apertures.append(np.ptp(np.asarray(visible), axis=0))
    return np.stack(centres), np.stack(apertures)


def measure(out, body, nose, eyes):
    if len(eyes) != 2:
        raise ValueError("Expected exactly two sculpt inserts")
    metrics = json.loads((Path(__file__).resolve().parents[1] / "intended-character.json").read_text())[
        "metrics"
    ]
    v = vertices(body)
    x, y, z = v.T
    a = vertices(nose)
    poles, windows = eyelids(body, v, eyes)
    eye = poles.mean(axis=0)
    span = np.ptp(poles[:, 0])
    floor = z.min()
    back = z[(abs(y - 3.75) < 0.035) & (abs(x) < 0.075)].max()
    height = back - floor
    chin = np.quantile(z[(y < -2.62) & (abs(x) < 0.24)], 0.001)
    tip = np.quantile(a[:, 1], 0.001)
    level = a[a[:, 1] <= tip, 2].mean()
    ears = np.stack([v[np.argmax(np.where(x * side > 0, z, -np.inf))] for side in [-1, 1]])
    crown = np.quantile(z[(y < -1.48) & (abs(x) < 0.21)], 0.999)
    rear = np.median(y[(y > 9.26) & (z < 0.175) & (x > 0.66)])
    depth = np.median([np.ptp(z[abs(y - t) < 0.031]) for t in np.linspace(2.65, 4.45, 14)])
    values = {
        "pupilChin": (eye[2] - chin) / height,
        "earChin": (ears[:, 2].mean() - chin) / height,
        "crownChin": (crown - chin) / height,
        "pupilBack": (eye[2] - back) / height,
        "muzzle": (eye[1] - tip) / height,
        "noseChin": (level - chin) / height,
        "backHeight": height / (rear - tip),
        "sleekChest": depth / height,
        "frontPupilChin": (eye[2] - chin) / span,
        "frontEarChin": (ears[:, 2].mean() - chin) / span,
        "earSpread": np.ptp(ears[:, 0]) / span,
        "noseDrop": (eye[2] - level) / span,
        "noseWidth": np.ptp(a[:, 0]) / span,
        "eyeWidth": windows[:, 0].mean() / span,
        "eyeHeight": windows[:, 1].mean() / span,
    }
    result = {}
    for name, v in values.items():
        spec = metrics[name]
        bounds = spec.get("protect", spec.get("review"))
        if not np.isfinite(v):
            raise ValueError(f"No data for {name}")
        result[name] = {
            "value": round(float(v), 5),
            "target": spec["target"],
            "unit": spec["unit"],
            "bounds": bounds,
            "inside": bool(bounds[0] <= v <= bounds[1]),
        }
    report = {
        "scope": "Standing clay only. No coat or animation.",
        "eyes": poles.tolist(),
        "visible_windows": windows.tolist(),
        "floor": float(floor),
        "back": float(back),
        "metrics": result,
    }
    (out / "calipers.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print("Outside proportion ranges", [k for k, p in result.items() if not p["inside"]])
