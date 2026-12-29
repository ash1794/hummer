"""Flow across the nasal bridge, brow, orbital opening and paired muzzle pads."""

from math import pi

import numpy as np
from net import perimeter, ring_from


def snout(c, facial_fit=False):
    c.zone = "Forehead and bridge"
    # A 12-cell patch, where both orbit boundaries sweep to the same elevation.
    z = np.array(
        [10.395, 10.245, 10.064, 9.854, 9.686, 9.495, 9.320, 9.152, 9.023, 8.846, 8.672, 8.510, 8.311]
    )
    widths = np.array(
        [0.651, 0.792, 0.933, 1.006, 1.047, 1.072, 1.091, 1.060, 0.989, 0.931, 0.805, 0.683, 0.547]
    )
    offset = np.array(
        [-0.248, -0.145, -0.110, -0.096, -0.055, -0.044, 0, 0.024, 0.038, 0.055, 0.070, 0.144, 0.263]
    )
    grid = np.full((13, 13), -1, int)
    j, i = np.mgrid[0:13, 0:13]
    r = (i - 6) / 6
    pts = np.stack((r * widths[j], np.zeros_like(r), z[j] + offset[j] * r * r), axis=-1)
    pts[3:8, [5, 7], 0] = np.array([-0.120, 0.120])
    pts[11, :, 2] -= 0.039 * (1 - r[11] ** 2)
    # Rake back the parallel arcs running under the jaw.
    pts[12, :, 1] = -2.90
    pts[12, :, 2] = 8.308 + 0.231 * r[-1] ** 2
    holes = [(1, 3, 5, 7), (7, 3, 11, 7), (2, 8, 10, 11)]
    visible = j < 12
    for a, b, d, e in holes:
        visible &= ~((i > a) & (i < d) & (j > b) & (j < e))
    pts[visible] = c.from_front(pts[visible])
    pts[12] = c.snap(pts[12])
    grid[:] = c.add(pts, 0.71, "Face")
    left, right, lips = c.grid(grid, holes)
    c.tag(grid[0:9, 6], "Bridge")
    for ids, sign in ((right, 1), (left, -1)):
        orbital(c, ids, sign, facial_fit)
    lip(c, lips)
    # Perimeter starts at the crown centre and passes the left cheek.
    return np.roll(perimeter(grid), -6)


def lid_bracket(project, ring, n):
    """Find the first lid crossing even if the brow falls behind the sphere again."""
    step = 0.022
    radii = 0.72 + step * np.arange(33)
    samples = np.stack([ring(np.full(n, t)) for t in radii])
    depth = project(samples.reshape(-1, 3))[:, 1].reshape(len(radii), n)
    first = np.argmax(depth < samples[:, :, 1], axis=0)
    if np.any(first == 0):
        raise ValueError("No bracket around the orbital margin")
    return radii[first - 1], radii[first]


def orbital(c, outer, side, facial_fit=False):
    L = "L" if side > 0 else "R"
    c.zone = "Eyelid." + L
    n = len(outer)
    a = np.arange(n) * 2 * pi / n
    # Measure the actual sculpted aperture against the anterior hemisphere.
    ca = np.cos(a)
    sa = np.sin(a)
    centre = np.array([side * 0.402, -2.802, 9.503])
    if facial_fit:
        pole = np.array([side * 0.497, 0, 9.482 + 0.006 * side])
        radial = np.stack(
            [side * 0.235 * ca, np.zeros_like(a), 0.126 * sa + (0.074 + 0.006 * side) * ca], axis=1
        )
    else:
        pole = np.array([side * 0.498, 0, 9.485])
        radial = np.stack([side * 0.236 * ca, np.zeros_like(a), 0.144 * sa + 0.057 * ca], axis=1)

    def ring(t):
        p = pole + radial * t[:, None]
        r = centre - p
        p[:, 1] = centre[1] - np.sqrt(np.maximum(0.002, 0.391**2 - r[:, 0] ** 2 - r[:, 2] ** 2))
        return p

    if facial_fit:
        lo, hi = lid_bracket(c.from_front, ring, n)
    else:
        lo = np.zeros(n)
        hi = np.full(n, 1.3)
    for _ in range(15):
        t = (lo + hi) * 0.5
        trial = ring(t)
        projected = c.from_front(trial)
        covered = projected[:, 1] < trial[:, 1]
        hi = np.where(covered, t, hi)
        lo = np.where(covered, lo, t)
    if facial_fit:
        # Restore curvature lost to subdivision. The raised temporal corner
        # needs more room above the iris than below the lower lid.
        bend = hi - 0.5 * (np.roll(hi, 1) + np.roll(hi, -1))
        temporal = np.maximum(ca, 0.0) ** 4
        hi = hi * 1.037 + 0.4 * bend + temporal * (0.020 + 0.070 * sa)
    start = ring(hi)
    margin = c.from_front(ring(hi + (0.042 if facial_fit else 0.019)))
    lid = start.copy()
    lid[:, 1] -= 0.006 if facial_fit else 0.008
    # Return beneath the lip. A continuous wall leads into a recessed cap.
    outer_corner = ring(hi + 0.24)
    outer_corner[:, 1] = np.maximum(start[:, 1] + 0.098, -2.927)
    back = ring(hi + 0.19)
    back[:, 1] = -2.853 + 0.101 * (abs(back[:, 0]) - 0.402)
    inner = ring(hi * 0.89)
    inner[:, 1] = -2.831 + 0.101 * (abs(inner[:, 0]) - 0.402)
    guide = [
        ("Orbit", c.from_front(ring(hi + 0.48)), 0.64),
        ("Fold", c.from_front(ring(hi + 0.265)), 0.24),
        ("Rim", c.from_front(ring(hi + 0.105)), 0.113),
        ("Margin", margin, 0),
        ("Lid", lid, 0),
        ("Return", start * 0.81 + outer_corner * 0.19, 0),
        ("Socket", start * 0.48 + outer_corner * 0.52, 0),
        ("Socket wall", outer_corner, 0),
        ("Posterior", back, 0.2),
        ("Basin", back * 0.53 + inner * 0.47, 0.22),
        ("Back wall", inner, 0.27),
    ]
    # Begin at the lateral canthus and continue over the upper lid.
    parent = ring_from(outer, 6 if side > 0 else 14, -side)
    for label, pts, mob in guide:
        ids = c.add(pts, mob, label + "." + L)
        c.strip(parent, ids)
        if label in ["Rim", "Fold", "Margin", "Lid", "Return"]:
            c.tag(ids[:9], "Upper lid." + L)
            c.tag(ids[8:], "Lower lid." + L)
        parent = ids
    c.cap(
        np.roll(parent, 2),
        slide=lambda p, u, v: [p[0], -2.831 + 0.101 * (abs(p[0]) - 0.402), p[2]],
        group="Socket." + L,
        mobility=0.57,
    )


def lip(c, outer):
    c.zone = "Muzzle and mouth"
    # Closed line between upper and lower lip. Adjacent arcs wrap the
    # two whisker pads. Keep the inner crease shallow at the corners.
    if len(outer) != 22:
        raise ValueError("Expected 22 edges around the muzzle")
    a = np.arange(22) * 2 * pi / 22.0 + pi / 22.0
    ca, sa = np.cos(a), np.sin(a)
    parent = ring_from(outer, 9, -1)
    for width, height, mob, label in [
        (0.537, 0.110, 0.45, "Muzzle"),
        (0.461, 0.071, 0.17, "Pads"),
        (0.386, 0.044, 0.068, "Lip line"),
        (0.329, 0.021, 0.025, "Mouth"),
    ]:
        x = ca * width

        def ease(x):
            x = np.clip(x, 0, 1)
            return 3 * x**2 - 2 * x**3

        line = 9.499 - 0.823 - 0.053 * ease(abs(x) / 0.188) + 0.045 * ease((abs(x) - 0.18) / 0.321)
        z = line + sa * height
        z += max(0, height - 0.065) * (0.238 + 0.301 * np.abs(ca))
        pts = c.from_front(np.stack([x, x * 0, z], axis=1))
        ids = c.add(pts, mob, label)
        c.strip(parent, ids)
        parent = ids
    c.strip(parent[:11], parent[11:][::-1], False)
