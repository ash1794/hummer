"""Registration checks for the optional 17 fit, run by test_expression.py."""
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

import expression17
import test_whiskers


def seat_gap(skin, triangles, rear):
    """Measure separation along the -Y projection used to seat the leather.

    Positive gaps alone cannot establish contact safety. The continuous
    sweep checks entire triangles and the path from the previous bind.
    """
    points = rear[:, [0, 2]]
    xyz = skin[triangles]
    xz = xyz[:, :, [0, 2]]
    overlap = ((xz.min(1) <= points.max(0)) & (xz.max(1) >= points.min(0))).all(1)
    depth = np.full(len(points), np.inf)
    for face in xyz[overlap]:
        tri = face[:, [0, 2]]
        edges = tri[1:] - tri[0]
        if abs(np.linalg.det(edges)) < 1e-12:
            continue
        t = np.einsum("ij,jk->ik", points - tri[0], np.linalg.inv(edges))
        weights = np.column_stack([1. - t.sum(axis=1), t])
        inside = weights.min(axis=1) >= -1e-8
        y = np.einsum("ij,j->i", weights[inside], face[:, 1])
        depth[inside] = np.minimum(depth[inside], y)
    if not np.isfinite(depth).all():
        raise AssertionError("No skin under part of the leather")
    return depth - rear[:, 1]


def landmarks(cage, data):
    """Check physical direction of change in the fitted 14e landmark groups."""
    with np.load(cage / "body.npz") as body, np.load(cage / "Nose.npz") as nose:
        tri = body["f"][:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
        seat = nose["g.Leather seat"]
        skin, base = (data[name].astype(float) for name in ("body.v", "body.base.v"))
        fitted, raw = (data[name].astype(float) for name in ("Nose.v", "Nose.base.v"))
        gaps = seat_gap(skin, tri, fitted[seat])
        prior = seat_gap(base, tri, raw[seat])
        if gaps.min() <= 0 or gaps.max() > prior.max():
            raise AssertionError("Recessed or excessively projected leather seat")
        print(f"Rear leather clearance {gaps.min():.5f} through {gaps.max():.5f} sculpt units")
        for side in ("L", "R"):
            ring = body[f"g.Lid.{side}"]
            # Lateral canthus first, medial canthus at the ninth vertex.
            current, old = skin[ring, 2], base[ring, 2]
            if np.ptp(current) < np.ptp(old) or current[0]-current[8] < old[0]-old[8]:
                raise AssertionError(f"Lost open upper lid or lifted outer corner on {side}")
        mouth = body["g.Mouth"][:11]
        pads = body["g.Pads"]
        if fitted[:, 2].min() - skin[mouth, 2].max() <= raw[:, 2].min() - base[mouth, 2].max():
            raise AssertionError("No increase in separation between nose and lip")
        if np.ptp(skin[mouth, 2]) >= np.ptp(base[mouth, 2]):
            raise AssertionError("Upper lip arc deepened")
        if fitted[:, 1].min() >= skin[pads, 1].min():
            raise AssertionError("Whisker pads lead the nose")


def whiskers(cage, data, contacts):
    """Sweep both fitted fans against the exact exported skin and inserts."""
    parts, _, faces = test_whiskers.read_cage(cage)
    skin = np.concatenate([data[key + ".v"] for key in parts]).astype(float)
    body = parts["body"]
    patch = expression17.alar_patch(body["v"], body["f"])
    nbody = 2*len(body["f"])
    with TemporaryDirectory() as temp:
        library = Path(temp) / "sweep.so"
        lib = test_whiskers.compile_guard(library)

        def tree(v, f):
            return contacts(library, v, f)

        test_whiskers.controls(lib, tree)
        for key, render in (("whisker", False), ("whisker.portrait", True)):
            raw = test_whiskers.whiskers.build(cage, render=render)["Whiskers"]
            fitted = {**raw, "v": data[key + ".v"]}
            base, caps = test_whiskers.collars(fitted, skin, faces[:nbody])
            guard = test_whiskers.Guard(lib, tree, fitted, base, caps, skin, faces, faces[nbody:])
            last = fitted["v"].astype(float)
            for pressure in (0., .25, .5, .75, 1.):
                driven = test_whiskers.whiskers.wash_pose(raw, pressure, pressure)
                new = expression17.neutral(driven["v"], patch, part=key).astype(float)
                if not np.array_equal(new[base], last[base]) or np.any(new[:, 0]*last[:, 0] <= 0):
                    raise AssertionError(f"Detached or crossed whisker in {key}")
                guard.check((last, skin), (new, skin), f"{key} at pressure {pressure}")
                last = new
            print(f"{key} clear over four neutral pressure intervals")
