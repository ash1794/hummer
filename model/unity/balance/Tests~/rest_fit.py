"""Offline, constrained pose correction. This has no runtime SciPy dependency."""
import numpy as np
import scipy.sparse as sparse
from scipy.spatial import cKDTree
from scipy.linalg import cholesky
from scipy.optimize import minimize


def ease(start, end, x):
    t = np.clip((x - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def target(z, bone):
    """Art-directed envelope in sculpt coordinates. The sole is fixed by the available handles."""
    x, y, h = z.T
    w, sign = np.abs(x), np.sign(x)
    leg = (bone >= 14) & (bone < 36)
    root = ease(2.7, 5.8, y) * ease(10, 8.4, y)
    height = ease(5.5, 3.45, h)
    lower = ease(4.65, 7.7, y) * ease(4.5, 2, h)
    dx = (-.49 * np.maximum(0, w - 1.42) - .15 * ease(.56, 1.77, w)) * sign
    dx *= ease(.06, .60, h) * ease(2.71, 1.91, h)
    dx -= .32 * sign * ease(.12, .49, h) * ease(1., .59, h) * ease(.85, 1.51, w)
    dx += .02 * sign * ease(.6, 1.8, w) * ease(.98, 1.94, h) * ease(4.22, 2.5, h)
    dx = dx * root + .085 * x * lower
    dy = .29 * root * ease(.55, 1.76, h) * ease(5.5, 3.35, h) + .14 * lower
    dz = -.9 * ease(.15, 1.14, h) * root * height - .42 * lower + .71 * ease(1.85, 3, h) * root
    motion = np.column_stack((dx, dy, dz))
    tail = bone >= 58
    motion[tail] *= .92 * ease(65, 58, bone[tail])[:, None]

    # Fold the outside of the calf toward the planted paw. Give the leg
    # room to rotate at the hock before it comes under the pelvis.
    joint = (bone - 14) % 11
    knee = ease(.28, .86, h) * ease(2.41, 1.38, h)
    band = ease(.12, .95, h) * ease(2.42, 1.43, h)
    shin = ease(.55, 1, w) * ease(0, .43, h) * ease(2.43, 1.27, h) * ease(10, 6, joint)
    dx = -band * x * (.43 - .05 * ease(1.35, .7, w))
    dx -= .17 * sign * ease(1., 1.69, w) * ease(.1, .5, h) * ease(.96, .51, h)
    dx -= .31 * shin * sign
    dy = -.14 * band * ease(7.6, 6.8, y) + .03 * ease(.1, .61, h) * ease(6, 7.9, y) - .33 * shin
    dz = .08 * knee * ease(1.2, 2., w) - .16 * ease(1.5, 2.2, h)
    dz -= .12 * (joint >= 8) * (joint < 10) * ease(0, .7, h)
    dz += .105 * ease(.08, .82, h) * ease(1.58, .86, h) * ease(5.7, 7.45, y)
    dz = .1 * dz + .12 * band - .06 * ease(4., 2., h) * ease(.3, 1.43, h)
    motion[leg] = np.column_stack((dx, dy, dz))[leg]

    # Round the outside of the haunch over the folded leg.
    skin = (bone < 5) * ease(4, 6.4, y) * ease(10, 9, y)
    hip = ease(.8, 1.54, w) * skin * ease(.4, 1.21, h) * ease(3.65, 2., h)
    motion[:, 0] += .68 * hip * sign
    motion[:, 1] += .15 * skin * ease(3., 1.67, h)
    motion[:, 2] -= .73 * skin * ease(5.8, 7.65, y) * ease(3., 1.31, h) + .43 * hip * ease(3.2, 1.6, h)
    return motion


def lengths(points, pairs):
    return np.linalg.norm(points[pairs[:, 0]] - points[pairs[:, 1]], axis=1)


def constraints(z, rest, moving, influence):
    # Preserve gaps between opposing folds. Include both nearby cuff
    # wrinkles and surfaces far apart in bind space, like shin and toes.
    which = np.flatnonzero((z[:, 1] > 2.6) & (z[:, 1] < 10.4) & (z[:, 2] < 3.4))
    pairs = which[cKDTree(z[which]).query_pairs(1.45, output_type="ndarray")]
    original = lengths(rest, pairs)
    fold = (original > .20) & (lengths(z, pairs) < .7 * original)
    pairs = pairs[moving[pairs].any(1) & ((original > 1.2) | fold)]
    d = lengths(z, pairs)

    def nearest(mask, margin, limit):
        small = np.full(len(z), 5.)
        for side in (0, 1):
            np.minimum.at(small, pairs[mask, side], d[mask])
        return mask & ((d < np.maximum(small[pairs[:, 0]], small[pairs[:, 1]]) + margin) | (d < limit))

    far = lengths(rest, pairs) > 1.2
    pick = nearest(np.ones_like(far), .05, .2) | nearest(far, .07, .24)
    i, j = pairs[pick].T
    diff = z[i] - z[j]
    space = np.minimum(.104, np.where(far[pick], d[pick] * .86, d[pick] * .48))
    return influence[i] - influence[j], diff / np.maximum(d[pick, None], 1e-10), space - d[pick]


def calibrate(out, path, vertices, ids, weights, handles, edge, samples, before, after):
    with (path / "FittedTargets.bytes").open("rb") as stream:
        stream.seek(4 + 8 * 8)
        origins = np.fromfile(stream, "<f8", 87 * 3).reshape(87, 3)
    bone = ids[np.arange(len(ids)), weights.argmax(axis=1)]
    offset = np.stack([vertices[:, i, None] - origins[ids, i] for i in range(3)] +
                      [np.ones_like(weights)], axis=2)
    cols = (4 * ids[:, :, None] + np.arange(4)).ravel()
    p = sparse.coo_matrix(((offset * weights[:, :, None]).ravel(),
                           (np.repeat(np.arange(len(vertices)), 16), cols)),
                          shape=(len(vertices), 87 * 4)).tocsr()[:, (4 * handles[:, None] + np.arange(4)).ravel()]
    p.eliminate_zeros()
    moving = np.abs(p).sum(axis=1).A1 > .0001
    e = edge[moving[edge].any(1)]
    size = lengths(vertices, e)
    q = sparse.diags(1 / size) @ (p[e[:, 0]] - p[e[:, 1]])
    data = []
    for z, skin in zip(samples, before):
        a = (z[e[:, 0]] - z[e[:, 1]]) / size[:, None]
        data.append((z, a, lengths(z, e) / size, skin[handles, :, :3], *constraints(z, vertices, moving, p)))

    # Precondition against the quadratic part. Remaining terms preserve
    # orientation, local strain, floor clearance and separation of folds.
    a = (p.T @ p + .30 * (q.T @ q)).toarray() + np.eye(p.shape[1]) * .75
    initial = np.linalg.solve(a, p.T @ np.mean([target(z, bone) for z in samples], axis=0))
    basis = np.linalg.inv(cholesky(a))

    def objective(x, penalty):
        pre = x.reshape(initial.shape)
        delta = basis @ pre + initial
        value = np.sum(pre * pre)
        grad = np.zeros_like(delta)
        diff, points = q @ delta, p @ delta
        strain, floor = np.zeros_like(diff), np.zeros(len(points))
        for z, base, ratio, rest, separation, normal, gap in data:
            matrices = rest + delta.reshape(-1, 4, 3)[:, :3].transpose(0, 2, 1)
            cof = np.cross(matrices[:, [1, 2, 0]], matrices[:, [2, 0, 1]])
            inv = np.minimum(0, np.einsum("ij,ij->i", cof[:, 0], matrices[:, 0]) - .34)
            value += penalty * (inv @ inv)
            grad.reshape(-1, 4, 3)[:, :3] += penalty * inv[:, None, None] * cof.transpose(0, 2, 1)
            new = base + diff
            length = np.sqrt(np.einsum("ij,ij->i", new, new))
            err = length - np.clip(length, .34, 1.63)
            w = penalty * .35
            value += w * (err @ err)
            strain += w * new * (err / length)[:, None]
            span = np.einsum("ij,ij->i", new, base) / ratio
            err = np.minimum(0, span - np.minimum(.29, ratio * .82))
            value += w * (err @ err)
            strain += w * base * (err / ratio)[:, None]
            overlap = np.minimum(0, np.einsum("ij,ij->i", separation @ delta, normal) - gap)
            value += penalty * (overlap @ overlap)
            grad += penalty * (separation.T @ (normal * overlap[:, None]))
            below = np.minimum(0, z[:, 2] + points[:, 2] - np.clip(z[:, 2], .003, .011))
            value += penalty * (below @ below)
            floor += penalty * below
        grad += q.T @ strain
        grad[:, 2] += p.T @ floor
        return value * .5, (pre + basis.T @ grad).ravel()

    x = -np.linalg.solve(basis, initial).ravel()
    for weight in (5, 180, 4800):
        result = minimize(objective, x, args=(weight / len(data),), jac=True, method="L-BFGS-B",
                          options={"maxiter": 115, "maxcor": 12, "ftol": 1e-8})
        x = result.x
    delta = np.zeros((87, 3, 4))
    delta[handles] = (basis @ x.reshape(initial.shape) + initial).reshape(-1, 4, 3).transpose(0, 2, 1)
    delta[:, :, 3] -= np.einsum("bij,bj->bi", delta[:, :, :3], origins)
    delta = delta.astype("<f4")
    # Store a replacement table for inspection only. Never rewrite a live asset from a test.
    with (out / "Deltas.txt").open("w") as file:
        for handle in handles:
            print(f"            // {handle}", file=file)
            for row in delta[handle]:
                print("            " + ", ".join(format(float(x), ".9g") + "f" for x in row) + ",", file=file)
    error = np.max(np.abs(before + delta - after))
    print(f"Maximum reconstructed transform difference {error:.7g}")
    if error > .003:
        raise ValueError("The fitted correction has drifted. Inspect the emitted table and replay before use.")
