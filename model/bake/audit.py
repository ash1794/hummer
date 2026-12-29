"""Measure distortion, continuous overlap and padding on the stored triangles."""

from collections import defaultdict
from itertools import combinations

import numpy as np
from scipy.spatial import cKDTree
from seams import edge, triangles


def dot(a, b):
    return np.einsum("...i,...i->...", a, b)


def cross2(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def unit(a):
    return a / np.maximum(1e-16, np.linalg.norm(a, axis=-1, keepdims=True))


def stats(a):
    values = np.percentile(a, [0, 50, 95, 99, 100])
    return dict(zip(("min", "p50", "p95", "p99", "max"), values.tolist()))


def overlaps(uv):
    # Broad phase is just a spatial index. Test positive-area intersection at
    # full vertex precision even for triangles too small to cover a texel.
    cells = defaultdict(list)
    lo = uv.min(1)
    hi = uv.max(1)
    scale = int(np.sqrt(len(uv))) or 1
    for i, (a, b, c, d) in enumerate(np.floor(np.column_stack((lo, hi)) * scale).astype(int).tolist()):
        for x in range(a, c + 1):
            for y in range(b, d + 1):
                cells[x, y].append(i)
    pairs = np.array([p for cell in cells.values() for p in combinations(cell, 2)], dtype=np.int32)
    if not pairs.size:
        return []
    a, b = pairs.T
    keep = ((lo[a] < hi[b]) & (hi[a] > lo[b])).all(1)
    codes = np.unique(a[keep].astype("i8") * len(uv) + b[keep])
    a, b = np.divmod(codes, len(uv))
    # Separating axes of convex, counterclockwise triangles. Touching is valid.
    for k in range(2):
        for j in range(3):
            v = uv[a, j]
            side = uv[a, (j + 1) % 3] - v
            inside = np.zeros(len(a), bool)
            for m in range(3):
                inside |= cross2(side, uv[b, m] - v) > 1.0e-16
            a, b = a[inside], b[inside]
        a, b = b, a
    return np.column_stack((a, b)).tolist()


def gutter(uv, f, seam, island):
    # With nonintersecting edges, one endpoint realizes the minimum separation.
    marked = {tuple(pair) for pair in seam.tolist()}
    paths = []
    labels = []
    for i, tri in enumerate(f.tolist()):
        for j in range(3):
            if edge(tri[j - 1], tri[j]) in marked:
                paths.append(uv[i, [j - 1, j]])
                labels.append(island[i])
    if len(paths) != 2 * len(marked):
        raise ValueError("Seam not represented on both sides")
    labels = np.asarray(labels)
    lines = np.array(paths)
    u, v = lines[:, 0], lines[:, 1]
    delta = v - u
    longest = np.linalg.norm(delta, axis=1).max()
    # Search starts at a small radius and expands until no unseen segment
    # could beat the current closest distance, even for very long segments.
    tree = cKDTree((u + v) * 0.5)
    radius = 0.01
    while radius < 4:
        neighbors = tree.query_ball_point(u, radius + 0.5 * longest)
        i = np.repeat(np.arange(len(u)), [len(row) for row in neighbors])
        j = np.concatenate(neighbors)
        diff = labels[i] != labels[j]
        d = u[i[diff]] - u[j[diff]]
        e = delta[j[diff]]
        if len(d):
            t = np.clip(dot(d, e) / dot(e, e), 0, 1)
            dist = np.linalg.norm(d - t[:, None] * e, axis=1).min()
            if dist <= radius:
                return float(dist)
        radius *= 2
    raise ValueError("At least two islands are required")


def check_seams(f, uv, seam, island):
    # Match reversed directed edges by source vertex indices. UV loops
    # must have exactly the declared cuts, including slits within an island.
    a = f.ravel().astype("i8")
    b = np.roll(f, -1, axis=1).ravel().astype("i8")
    count = int(a.max()) + 1
    codes = np.minimum(a, b) * count + np.maximum(a, b)
    left, right = np.argsort(codes).reshape(-1, 2).T
    if not ((a[left] == b[right]) & (b[left] == a[right])).all():
        raise ValueError("Broken winding or edge incidence")
    pair = seam.astype("i8")
    marked = np.isin(codes[left], pair[:, 0] * count + pair[:, 1])
    start = uv.reshape(-1, 2)
    end = np.roll(uv, -1, axis=1).reshape(-1, 2)
    split = np.any(start[left] != end[right], axis=1) | np.any(start[right] != end[left], axis=1)
    if not np.array_equal(split, marked) or marked.sum() != len(seam):
        raise ValueError("UV split and marked seam disagree")
    if ((island[left // 3] != island[right // 3]) & ~marked).any():
        raise ValueError("UV islands share an uncut edge")
    return np.column_stack((left[marked], right[marked]))


def check_frame(xyz, f, uv, n, tangent, du):
    """Check directions as well as length and orthogonality without a Blender render."""
    a = np.roll(xyz, -1, axis=1) - xyz
    b = np.roll(xyz, 1, axis=1) - xyz
    angle = np.arccos(np.clip(dot(unit(a), unit(b)), -1, 1))
    smooth = np.zeros_like(n, dtype="f8")
    np.add.at(smooth, f, unit(np.cross(a, b)) * angle[:, :, None])
    normal_error = np.linalg.norm(unit(smooth) - n, axis=-1).max()
    # Blender's float32 polygon normal calculation loses precision on small faces.
    if normal_error > 5e-4:
        raise ValueError("Normals disagree with smooth triangle winding")

    # On a smooth mesh with positive UVs, MikkTSpace accumulates the projected
    # +U direction using projected corner angles, separately on each side of a cut.
    basis = n[f].astype("f8")

    def project(x):
        return unit(x - dot(x, basis)[:, :, None] * basis)

    angle = np.arccos(np.clip(dot(project(a), project(b)), -1, 1))
    loops = np.column_stack((f.ravel(), uv.reshape(-1, 2)))
    _, index = np.unique(loops, axis=0, return_inverse=True)
    sums = np.zeros((index.max() + 1, 3))
    direction = project(du[:, None, :]) * angle[:, :, None]
    np.add.at(sums, index.ravel(), direction.reshape(-1, 3))
    expected = unit(sums)[index.reshape(f.shape)]
    tangent_error = np.linalg.norm(expected - tangent, axis=-1).max()
    if tangent_error > 1e-4:
        raise ValueError("Tangents disagree with UV directions")
    return float(normal_error), float(tangent_error)


def validate(low, body, size):
    v, f, n, uv, t, idx, zone = (low[key] for key in ("v", "f", "n", "uv", "tangent", "island", "z"))
    if body is not None and (
        not np.array_equal(v, body["v"]) or not np.array_equal(f, triangles(body["f"]))
    ):
        raise ValueError("Geometry or triangle order changed")
    if body is not None and "z" in body and not np.array_equal(zone, body["z"].repeat(2)):
        raise ValueError("Source face zones changed")
    if not all(np.isfinite(a).all() for a in (uv, t, v, n)):
        raise ValueError("Nonfinite coordinate")
    if uv.min() < 0 or uv.max() > 1:
        raise ValueError("UV outside atlas")
    uv = uv.astype("f8")
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    area = cross2(a, b)
    if (area <= 0).any():
        raise ValueError(f"{(area <= 0).sum()} flipped or collapsed triangles")
    check_seams(f, uv, low["seam"], idx)
    bad = overlaps(uv)
    if bad:
        raise ValueError(f"{len(bad)} overlapping UV pairs, including {bad[:10]}")
    tangent = t[:, :, :3]
    if (t[:, :, 3] != 1).any() or not np.allclose(dot(tangent, tangent), 1, atol=1e-5):
        raise ValueError("Tangent handedness or length")
    normal_error = abs(dot(n[f], tangent)).max()
    if normal_error > 1e-5 or not np.allclose(dot(n, n), 1, atol=1e-5):
        raise ValueError("Invalid normal frame")
    xyz = v[f].astype("f8")
    dx, dy = xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0]
    world = np.linalg.norm(np.cross(dx, dy), axis=1)
    if (world <= 0).any():
        raise ValueError("Collapsed 3D triangle")
    jacobian = np.stack((dx, dy), -1) @ np.linalg.inv(np.stack((a, b), -1))
    n_error, t_error = check_frame(xyz, f, uv, n, tangent, jacobian[:, :, 0])
    s = np.linalg.svd(jacobian, compute_uv=False)
    stretch = s[:, 0] / s[:, 1]
    density = size * np.sqrt(area / world)
    where = int(np.argmax(stretch))
    gap = size * gutter(uv, f, low["seam"], idx)
    border = float(size * min(uv.min(), 1 - uv.max()))
    return {
        "vertices": len(v),
        "triangles": len(f),
        "islands": len(np.unique(idx)),
        "seam_edges": len(low["seam"]),
        "geometry_identical": True if body is not None else None,
        "positive_overlap_pairs": 0,
        "flips": 0,
        "uv_area": float(0.5 * area.sum()),
        "separation_px": gap,
        "edge_padding_px": border,
        "max_abs_normal_dot_tangent": float(normal_error),
        "max_normal_vector_error": n_error,
        "max_tangent_vector_error": t_error,
        "negative_handedness": int((t[:, :, 3] < 0).sum()),
        "anisotropy": stats(stretch),
        "worst": {"face": where, "zone": str(zone[where]), "center": xyz[where].mean(0).tolist()},
        "zones": {
            z: {"anisotropy": stats(stretch[zone == z]), "pixels_per_unit": stats(density[zone == z])}
            for z in np.unique(zone).tolist()
        },
    }
