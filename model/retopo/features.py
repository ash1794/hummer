"""A separate nasal leather with nostril loops, and two fitted anterior eye inserts."""

import numpy as np
from frame import ORIGIN, register
from net import Cage, perimeter, unit


def eye(side, lid, body, control, scale):
    """Closed anterior insert. The visible surface remains a .391 sphere.
    Taper the hidden rim into the actual measured socket."""
    c = Cage(None)
    centre = np.array([side * 0.402, -2.802, 9.503])
    axis = unit(np.array([side * 0.264, -0.967, 0.024]))
    across = unit(np.array([-axis[1], axis[0], 0]))
    up = np.cross(axis, across)
    r = 0.391
    pole = centre + r * axis
    # Interpolate each lid span without overshooting the corners.
    rim = np.stack(
        [lid * 0.75 + np.roll(lid, -1, axis=0) * 0.25, lid * 0.25 + np.roll(lid, -1, axis=0) * 0.75], axis=1
    ).reshape(-1, 3)
    radial = rim - pole

    def shell(t):
        p = pole + radial * np.broadcast_to(t, (len(rim),))[:, None]
        diff = p - centre
        p[:, 1] = centre[1] - np.sqrt(np.maximum(0.001, r * r - diff[:, 0] ** 2 - diff[:, 2] ** 2))
        return p

    # The aperture at the cornea differs from the recess behind it. A
    # single radius either clips the lid or shrinks the visible iris.
    def radial_limit(rear):
        lo = np.full(len(rim), 0.6 if rear else 0.68)
        hi = np.full(len(rim), 1.6)
        for _ in range(17 if rear else 18):
            t = (lo + hi) * 0.5
            p = register(shell(t), scale)
            near = p.copy()
            near[:, 1] = -5.0
            limit = np.minimum(
                body.query(near, (0, 1, 0), ray=True)[2], control.query(near, (0, 1, 0), ray=True)[2]
            )
            depth = 5.0 - 2.115 - 0.84 * scale if rear else p[:, 1] + 5.0 + 0.0015
            visible = depth < limit
            lo = np.where(visible, t, lo)
            hi = np.where(visible, hi, t)
        return lo

    aperture = radial_limit(False)
    margin = 0.991
    # The chord between adjacent samples can cross a sharp canthus even
    # when both endpoints lie clear. Pull back only the two affected rays.
    for _ in range(8):
        arc = register(shell(margin * aperture), scale)
        edge = np.roll(arc, -1, axis=0) - arc
        samples = np.vstack([arc + edge * t for t in (0.0, 0.25, 0.5, 0.75)])
        dist2 = np.minimum(body.query(samples)[2], control.query(samples)[2])
        close = (dist2.reshape(-1, len(arc)) < 0.00085**2).any(axis=0)
        if not close.any():
            break
        aperture[close | np.roll(close, 1)] *= 0.995
    inset = np.minimum(margin - 0.042, radial_limit(True) * 0.976 / aperture)
    radial *= aperture[:, None]

    def extent(w, h):
        lo = np.zeros(len(rim))
        hi = np.ones_like(lo)
        for _ in range(15):
            t = (lo + hi) * 0.5
            offset = shell(t) - centre
            mask = ((offset @ across) / w) ** 2 + ((offset @ up) / h) ** 2 < 1.0
            lo = np.where(mask, t, lo)
            hi = np.where(mask, hi, t)
        return lo

    pupil = np.minimum(0.867, extent(0.116, 0.129))
    iris = np.minimum(0.934, extent(0.239, 0.239))

    def sphere(p, x, y):
        return centre + r * unit(p - centre)

    prev = None
    for name, rows in [
        ("Pupil", [shell(pupil * t) for t in (0.37, 0.62, 0.81, 1.0)]),
        ("Iris", [shell(pupil + t * (iris - pupil)) for t in (0.5, 1.0)]),
        ("Sclera", [shell(margin)]),
    ]:
        c.zone = name
        for row in rows:
            ring = c.add(row, 0, "Globe")
            if prev is None:
                c.cap(np.roll(ring, 4), slide=sphere, mobility=0, group="Globe")
            else:
                c.strip(prev, ring)
            prev = ring
        if name != "Sclera":
            c.tag(ring, name + " rim")
    # Two short return rings tuck under the eyelid before closing the
    # posterior wall. The external cap remains on the reference sphere.
    front = shell(inset)
    thickness = 0.005
    for d, t in [(thickness * 0.43, 0.38), (thickness, 0.995)]:
        p = shell((1.0 - t) * margin + t * inset)
        p[:, 1] += d
        ring = c.add(p, 0, "Globe")
        c.strip(prev, ring)
        prev = ring
    front[:, 1] += thickness
    rear = pole + 0.704 * radial
    rear[:, 1] = -2.918
    for t in [0.08, 0.27, 0.5, 0.77, 1.0]:
        p = (1.0 - t) * front + t * rear
        ring = c.add(p, 0, "Globe")
        c.strip(prev, ring)
        prev = ring
    c.cap(np.roll(prev, 4), slide=lambda p, x, y: [p[0], -2.918, p[2]], mobility=0, group="Globe")
    return c.join()


def nasal_frame(vertices, scale):
    """Measure the paired wings in the unscaled orbital frame.
    The original profile spans .41465 at the turnover. Preserve the
    unmodified guide within one thousandth of a scene unit.
    """
    reference_span = 0.41465
    x = vertices[:, 0]
    span = float(np.ptp(x)) / scale
    if abs(span - reference_span) < 0.001:
        return 1.0, 0.0
    sides = vertices[[x.argmin(), x.argmax()]]
    centre_height = (sides[:, 2].astype(float).mean() - ORIGIN[2]) / scale
    return span / reference_span, centre_height - (-0.57163)


def broaden_leather(x, z, u):
    """Carry the original 28 horizontal guide rows to the longer bridge and lower septum."""
    # The outer edge follows the visible leather. Spread the central
    # columns in the narrow rows where the septum fans out into the wings.
    offsets = (
        np.array(
            [
                [-16, -8, -4, -6, -9, -11, -10],
                [-15, -20, -15, -11, -8, -4, -4],
                [-1, 0, 0, 0, 1, 1, 2],
                [1, 2, 4, 8, 11, 16, 25],
            ]
        ).ravel()
        / 1000.0
    )
    z = z + offsets[:, None]
    z[6:10] += np.array([-0.0025, 0.0005, 0.0035, 0.001])[:, None] * (1 - 0.65 * u * u)
    z[0] -= 0.009 * (1 - u * u)
    z[-1] += 0.004 * (1 - u * u)
    x = x.copy()
    x[13:17] -= np.array([0.0006, 0.0084, 0.0048, 0.0012])[:, None] * u
    x[17:19] += 0.001 * u
    return x, z


def fair_seat(bound, ids, neighbours):
    """Smooth the return over the muzzle ridge without entering its clearance envelope."""
    # Include both directions around each quad, also at the perimeter.
    i = np.concatenate([ids, neighbours])
    j = np.concatenate([neighbours, ids])
    count = np.bincount(i, minlength=len(bound))
    depth = bound.copy()
    for _ in range(14):
        total = np.bincount(i, depth[j], minlength=len(bound))
        mean = np.divide(total, count, out=depth.copy(), where=count > 0)
        depth = np.minimum(bound, 0.58 * depth + 0.42 * mean)
    return depth


def nose(s, body, control, scale, facial_fit=False, nasal_span=False):
    """Project the exposed alar cartilage, then turn under against the muzzle.
    The master extends the back into the skull. Make a closed independent
    insert here so the recessed nostrils cannot cut into the underlying skin.
    """
    c = Cage(None)
    c.zone = "Nose bridge"
    # Midline height, extent, lateral height. The septum should descend
    # between, not through, the paired whisker pads.
    guide = np.array(
        [
            [-0.738, 0.015, -0.735],
            [-0.726, 0.03, -0.723],
            [-0.710, 0.044, -0.707],
            [-0.691, 0.055, -0.688],
            [-0.675, 0.065, -0.672],
            [-0.660, 0.074, -0.657],
            [-0.650, 0.086, -0.646],
            [-0.642, 0.111, -0.639],
            [-0.633, 0.142, -0.634],
            [-0.625, 0.166, -0.626],
            [-0.618, 0.178, -0.617],
            [-0.611, 0.185, -0.609],
            [-0.604, 0.191, -0.600],
            [-0.597, 0.194, -0.593],
            [-0.590, 0.192, -0.586],
            [-0.583, 0.19, -0.579],
            [-0.576, 0.193, -0.572],
            [-0.569, 0.196, -0.566],
            [-0.561, 0.195, -0.561],
            [-0.551, 0.192, -0.554],
            [-0.540, 0.185, -0.546],
            [-0.529, 0.172, -0.535],
            [-0.518, 0.156, -0.524],
            [-0.507, 0.137, -0.515],
            [-0.496, 0.115, -0.505],
            [-0.485, 0.094, -0.495],
            [-0.475, 0.066, -0.486],
            [-0.469, 0.038, -0.476],
        ]
    )
    height, width, tip = guide.T
    u = np.linspace(-1, 1, 29)
    x = width[:, None] * u
    z = np.broadcast_to((height * 0.7 + tip * 0.3)[:, None], x.shape)
    if nasal_span:
        x, z = broaden_leather(x, z, u)
    pts = np.stack([x, np.full_like(x, -3.0), z], axis=2)
    grid = c.add(pts)
    c.tag(grid[:, 14], "Nasal groove")
    holes = c.grid(grid, [(18, 9, 27, 19), (1, 9, 10, 19)])
    for sign, hole in zip([1, -1], holes, strict=True):
        c.zone = "Naris." + ("L" if sign > 0 else "R")
        coords = c.coords(hole)
        centre = np.array([0.118 * sign, -3.0, -0.597])
        # Round the corners while retaining the oblique alar fold.
        offsets = coords - centre
        u = offsets[:, 0] * sign / 0.068
        w = (offsets[:, 2] - 0.128 * sign * offsets[:, 0]) / 0.035
        angle = np.arctan2(w, u)
        rim = centre + np.stack(
            [
                0.048 * sign * np.cos(angle),
                np.zeros_like(angle),
                0.017 * np.sin(angle) + 0.006 * np.cos(angle),
            ],
            axis=1,
        )
        prev = hole
        for step in (0.32, 0.66, 1.0):
            loop = c.add(coords * (1.0 - step) + step * rim, group=c.zone)
            c.strip(prev, loop)
            prev = loop
        c.cap(prev, width=9, group=c.zone)
    # Relax the 2D parameterization prior to any depth projection.
    pts = np.asarray(c.p)
    rim = perimeter(grid)
    f = np.array(c.f)
    fixed = np.zeros(len(pts), bool)
    fixed[rim] = True
    ids = f.ravel()
    neighbours = np.roll(f, -1, axis=1).ravel()
    used = np.bincount(ids, minlength=len(pts)) > 0
    for _ in range(18):
        avg = (
            np.stack([np.bincount(ids, pts[neighbours, k], minlength=len(pts)) for k in range(3)], axis=1)
            / np.maximum(1, np.bincount(ids, minlength=len(pts)))[:, None]
        )
        pts[grid.size :] += 0.45 * (avg - pts)[grid.size :]
    # Carry both nostril loops with the alar corners. Measuring after
    # projection would shift their relative positions on a wider muzzle.
    width_scale, height_shift = nasal_frame(s.v, scale)
    pts[:, 0] *= width_scale
    pts[:, 2] += height_shift
    start = pts * scale + ORIGIN

    def cast(src):
        rays = start.copy()
        rays[rays[:, 0] == 0, 0] = 0.000013
        dist = src.query(rays, (0, 1, 0), ray=True)[2]
        return start[:, 1] + dist

    front = cast(s)
    skin = np.minimum(cast(body), cast(control))
    if (skin > 0).any():
        raise ValueError("No muzzle under the nose")
    margin = 0.0042
    back = skin - margin
    # A low control quad can leave a ridge along either diagonal. Check
    # across each seat cell, including its boundary, before closing it.
    triangles = f[:, [0, 1, 2, 0, 2, 3, 0, 1, 3, 1, 2, 3]].reshape(-1, 3)
    weights = np.array([(i, j, 6 - i - j) for i in range(7) for j in range(7 - i)]) / 6.0
    rays = np.einsum("ij,kjl->kil", weights, start[triangles]).reshape(-1, 3)
    rays[rays[:, 0] == 0, 0] = 0.000013
    skin_depth = np.minimum(
        body.query(rays, (0, 1, 0), ray=True)[2], control.query(rays, (0, 1, 0), ray=True)[2]
    )
    rear_depth = back[triangles] @ weights.T
    excess = (rear_depth - (start[0, 1] + skin_depth.reshape(rear_depth.shape))).max(axis=1)
    # On the revised muzzle a sharp control diagonal can peak between
    # samples. Keep the full allowance even if every sample is just clear.
    if facial_fit or nasal_span or excess.max() > 0.0:
        correction = np.zeros(len(back))
        np.maximum.at(correction, triangles, (excess + 0.002)[:, None])
        back -= correction
    if nasal_span:
        # Ease the backing toward the bridge. Smoothing across the full
        # height would leave a gap in profile above the wings. Convert
        # excess back to distance from the skin before adding clearance.
        band = np.clip((pts[:, 2] + 0.542) / 0.058, 0.0, 1.0)
        band = band * band * (3.0 - 2.0 * band)
        clearance = 0.00125
        inset = np.full_like(back, clearance)
        np.maximum.at(inset, triangles, (excess + margin + clearance)[:, None])
        back = fair_seat(back, ids, neighbours) * (1 - band) + (skin - inset) * band
    depth = np.minimum(front, back - 0.004)
    depth[rim] = np.maximum(depth[rim], back[rim] - 0.011)
    # Turn the leather against the seat. Matching front and back grids keep
    # the two layers separated even at the anterior corners of the apertures.
    for _ in range(3):
        avg = np.bincount(ids, depth[neighbours], minlength=len(pts)) / np.maximum(
            1, np.bincount(ids, minlength=len(pts))
        )
        avg = np.clip(avg - depth, -0.015, 0.015)
        depth[~fixed & used] += 0.22 * avg[~fixed & used]
        depth = np.minimum(depth, back - 0.004)
    # In an especially deep wing fold the bridge widens by several columns
    # within a single row. Relax only those local depth samples whose corner
    # turns would otherwise invert. The projected grid and its seat stay fixed.
    for iteration in range(8):
        sample = start[f]
        sample[:, :, 1] = depth[f]
        e = np.roll(sample, -1, axis=1) - sample
        normal = unit(np.cross(sample[:, 2] - sample[:, 0], sample[:, 3] - sample[:, 1]))
        turn = unit(np.cross(e, np.roll(e, -1, axis=1)))
        cosine = (turn * normal[:, None]).sum(-1).min(1)
        if cosine.min() > (0.25 if iteration else 0.0):
            break
        move = np.unique(f[cosine <= 0.25])
        move = move[~fixed[move]]
        avg = np.bincount(ids, depth[neighbours], minlength=len(pts)) / np.maximum(
            1, np.bincount(ids, minlength=len(pts))
        )
        depth[move] = np.minimum(0.64 * depth[move] + 0.36 * avg[move], back[move] - 0.004)
    start[:, 1] = depth
    c.p = list(start)
    start = start.copy()
    start[:, 1] = back
    rear = c.add(start, group="Leather seat")
    c.zone = "Nose seat"
    c.strip(rim, rear[rim])
    for face in f:
        c.quad(*rear[face])
    return c.join()
