"""Constrained surface correction at the inner web of the left forepaw."""

import numpy as np
from frame import ease
from net import connections, unit, vnorm
from surface import Surface, triangles


def adjacent(t, movable):
    """Incident triangles on each affected edge of the closed 0–2 split."""
    edge = np.stack([t, np.roll(t, -1, axis=1)], axis=-1).reshape(-1, 2)
    key = np.sort(edge, axis=1).astype("i8")
    order = np.argsort(key[:, 0] * len(movable) + key[:, 1]).reshape(-1, 2)
    if not np.array_equal(edge[order[:, 0]], edge[order[:, 1], ::-1]):
        raise ValueError("Expected oppositely wound closed pairs")
    pairs = t[order // 3]
    return pairs[movable[pairs].any(axis=(1, 2))]


def bend(v, pairs):
    q = v[pairs]
    a, b = q[:, :, 1] - q[:, :, 0], q[:, :, 2] - q[:, :, 0]
    cross = np.cross(a, b)
    normals = unit(cross)
    cosines = (normals[:, 0] * normals[:, 1]).sum(-1)
    return cosines, normals, cross, a, b


def soften_hinges(v, pairs, weight):
    # A closest point can be accurate but leave a sharp isolated edge.
    # Differentiate the normal dot product across the two triangles. Combine
    # the shared endpoint terms before taking the smallest weighted step.
    target = np.cos(np.radians(51))
    for _ in range(5):
        cosine, n, cross, a, b = bend(v, pairs)
        sharp = np.flatnonzero(cosine < np.cos(np.radians(55)))
        if not len(sharp):
            return
        grad = (n[:, ::-1] - cosine[:, None, None] * n) / np.maximum(
            1.0e-14, np.linalg.norm(cross, axis=2, keepdims=True)
        )
        g, h = np.cross(b, grad), np.cross(grad, a)
        derivative = np.stack([-g - h, g, h], axis=2)
        for i in sharp:
            ids, index = np.unique(pairs[i].ravel(), return_inverse=True)
            d = np.zeros((len(ids), 3))
            np.add.at(d, index, derivative[i].reshape(-1, 3))
            direction = d * weight[ids, None]
            step = 0.85 * (target - cosine[i]) / max(1.0e-8, (d * direction).sum())
            v[ids] += min(0.00005, step) * direction


def medial_web(p, f, groups, surface):
    """Refit the web between digits 1 and 2, leaving the binding sections fixed."""
    src = p.astype("f4").astype(float)
    v = src.copy()

    # The forepaw is inside the unchanged portion of the registration map.
    def radius(points):
        return np.linalg.norm((points - [0.356, -0.639, 0.079]) / [0.135, 0.218, 0.209], axis=1)

    z = src[:, 2]
    weight = ease(1.1, 0.71, radius(src)) * ease(0.245, 0.210, z) * ease(0.006, 0.018, z)
    # Protect every toe's individual low point, including on revised sculpts.
    for name, ids in groups.items():
        if name.startswith("Front paw.L"):
            weight[ids[z[ids] == z[ids].min()]] = 0.0
    move = weight > 0
    if not move.any():
        raise ValueError("No medial toe web in the standing frame")
    t = triangles(f)
    pairs = adjacent(t, move)
    _, avg = connections(f, len(v))
    neighborhood = avg[move, :]
    for _ in range(17):
        sample = v[move] + 0.68 * (neighborhood @ v - v[move])
        nearest = surface.query(sample)[0]
        target = sample + 0.985 * (nearest - sample)
        v[move] += weight[move, None] * (target - v[move])
    soften_hinges(v, pairs, weight)
    v = v.astype("f4").astype(float)
    anchors = (
        np.array_equal(src[~move], v[~move])
        and v[move, 2].max() < 0.26
        and v[move, 2].min() > src[:, 2].min()
        and all(
            v[ids, 2].min() == src[ids, 2].min()
            for name, ids in groups.items()
            if name.startswith("Front paw.L")
        )
    )
    samples = surface.v[(surface.v[:, 2] > 0.006) & (surface.v[:, 2] < 0.245)]
    samples = samples[radius(samples) < 1.1]
    if not len(samples):
        raise ValueError("Missing medial web on the master")

    def score(points):
        distance = np.sqrt(surface.query(points[move])[2].astype(float))
        with Surface(v=points, f=f, n=vnorm(points, f)) as mesh:
            reverse = np.sqrt(mesh.query(samples)[2].astype(float))
        angles = np.degrees(np.arccos(np.clip(bend(points, pairs)[0], -1.0, 1.0)))
        return dict(
            vertex_rms=float(np.sqrt(np.mean(distance**2))),
            vertex_max=float(distance.max()),
            master_rms=float(np.sqrt(np.mean(reverse**2))),
            master_max=float(reverse.max()),
            bend_p95=float(np.percentile(angles, 95)),
            bend_max=float(angles.max()),
        )

    before, after = score(src), score(v)
    accept = anchors and all(after[key] < before[key] for key in before)
    report = dict(
        applied=bool(accept),
        anchors_unchanged=bool(anchors),
        vertices=int(move.sum()),
        master_samples=len(samples),
        hinges=len(pairs),
        before=before,
        trial=after,
    )
    return (v if accept else src), report
