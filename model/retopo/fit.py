"""Bidirectional fit. A one-way shrinkwrap may completely miss a ridge."""

import numpy as np
from net import connections, ease_corners, unit, vnorm
from surface import Surface


def fit_relief(p, f, zone, s, steps=8):
    v = s.v
    n = s.n
    region = (v[:, 2] > 9.62) & (np.abs(v[:, 0]) > 0.37) & (v[:, 1] < -1.0) & (v[:, 1] > -2.67)
    # Fix the perimeter shared with the skull.
    move = np.ones(len(p), bool)
    move[f[~np.char.startswith(zone, "Pinna.")]] = False
    # Reverse projection restores lost pad and pectoral volume. Exclude
    # webbing beyond the heel so adjacent toes stay on separate surfaces.
    region |= (v[:, 2] < 0.80) | ((v[:, 2] > 3.75) & (v[:, 2] < 5.19) & (v[:, 1] < 2.22))
    move |= (
        (p[:, 2] < 0.71)
        & ((p[:, 1] > -0.34) & (p[:, 1] < 1.0) | (p[:, 1] > 5.82) & (p[:, 1] < 7.5) | (p[:, 1] > 9.22))
    ) | ((p[:, 2] > 3.94) & (p[:, 2] < 5.29) & (p[:, 1] < 0.78))
    _, avg = connections(f, len(p))
    select = np.flatnonzero(region)[::2]
    v, n = v[select], n[select]
    out = p.copy()
    for _ in range(steps):
        dn = vnorm(out, f)
        with Surface(v=out, f=f, n=dn) as current:
            foot, _, _, inds, w = current.query(v, n, 0.00020, coordinates=True)
            verts = current.f[inds].ravel()
        # Bound reverse projection at occluded edges and regularise before
        # touching the reference again. A sharp fold cannot cross its neighbour.
        offset = v - foot
        cost = np.clip(np.linalg.norm(offset, axis=1) / 0.012, 0.24, 2.2)
        weights = (w * cost[:, None]).ravel()
        mass = np.maximum(0.035, np.bincount(verts, weights, minlength=len(out)))
        delta = (
            np.stack(
                [np.bincount(verts, np.repeat(x, 3) * weights, minlength=len(out)) for x in offset.T], axis=1
            )
            / mass[:, None]
        )
        reverse = 0.78 * delta + 0.22 * (avg @ delta)
        a = avg @ out - out
        a -= np.einsum("ij,ij->i", a, dn)[:, None] * dn
        q = out[move] + reverse[move] * 0.83 + a[move] * 0.07
        h = s.query(q, dn[move], 0.000048)[0]
        out[move] = 0.59 * q + 0.41 * h
        out[move] = ease_corners(out, f, limit=7.5, mincos=0.35)[move]
    return out


def clear_webs(p, f):
    """Keep compressed interdigital folds from rolling past their neighbours.
    Compare adjacent triangle normals using the same diagonal as the bake."""
    tri = f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    a, b = np.sort(np.stack([np.roll(tri, 1, axis=1), tri]), axis=0)
    ix = np.argsort((a * len(p) + b).ravel()).reshape(-1, 2) // 3
    _, avg = connections(f, len(p))
    out = p.copy()
    for _ in range(8):
        t = out[tri]
        n = unit(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]))
        dot = (n[ix[:, 0]] * n[ix[:, 1]]).sum(1)
        steep = (dot < -0.715) & (t[ix[:, 0], 0, 2] < 0.42)
        if not steep.any():
            break
        ids = np.unique(tri[ix[steep]])
        out[ids] += 0.34 * (avg @ out - out)[ids]
    return out
