"""Bidirectional fit. A one-way shrinkwrap may completely miss a ridge."""

import numpy as np
from frame import ORIGIN, ease
from net import connections, ease_corners, unit, vnorm
from surface import Surface, triangles
from webbing import adjacent, soften_hinges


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


def lip_weight(p):
    """Taper into the muzzle, preserving the nose seat and the underside of the chin."""
    x, y, z = (p - ORIGIN).T
    return ease(0.42, 0.285, abs(x)) * ease(-0.73, -0.79, z) * ease(-0.986, -0.933, z) * ease(-1.19, -1.33, y)


def fit_lips(p, f, zone, surface):
    """Fit the closed crease from both directions in the unscaled head frame."""
    weight = lip_weight(p)
    weight[f[zone != "Muzzle and mouth"]] = 0.0
    move = weight > 0.0
    sample = lip_weight(surface.v) > 0.05
    if not move.any() or not sample.any():
        raise ValueError("No closed lip patch on the fitted head or master")
    v, n = surface.v[sample], surface.n[sample]
    _, avg = connections(f, len(p))
    neighbors = avg[move, :]
    out = p.copy()
    local = f[move[f].any(axis=1)]
    for _ in range(12):
        with Surface(v=out, f=local, n=vnorm(out, f)) as patch:
            foot, _, _, idx, bary = patch.query(v, n, 0.00003, coordinates=True)
            ids = patch.f[idx].ravel()
        # Distribute dense residuals to the corresponding triangle before
        # smoothing along the groove. A one-way snap can miss the lip step.
        w = bary.ravel()
        mass = np.maximum(0.05, np.bincount(ids, w, minlength=len(out)))
        delta = (
            np.stack(
                [np.bincount(ids, np.repeat(a, 3) * w, minlength=len(out)) for a in (v - foot).T], axis=1
            )
            / mass[:, None]
        )
        q = out[move] + 0.46 * delta[move] + 0.38 * (neighbors @ out - out[move])
        q += 0.82 * (surface.query(q)[0] - q)
        out[move] += weight[move, None] * (q - out[move])
    soften_hinges(out, adjacent(triangles(f), move), weight)
    # Recover the sculpted lip profile without restoring the sharp hinge.
    out[move] += 0.55 * (surface.query(out[move])[0] - out[move])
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
