"""Invertible registration to neutral standing pose in Hummer's sculpt frame."""

import numpy as np
from frame import ease
from scipy.interpolate import CubicSpline, PchipInterpolator


def smoothstep(a, b, x):
    u = np.clip((x - a) / (b - a), 0.0, 1.0)
    return u**3 * (10.0 - 15.0 * u + 6.0 * u**2)


def slope(a, b, x):
    u = np.clip((x - a) / (b - a), 0.0, 1.0)
    return 6 * u * (1 - u) / (b - a)


# Mean station shift and half the relative correction in Y.
Z = np.array([0.395, 0.674, 1.05, 1.46, 1.93, 2.41, 2.87, 3.31, 3.79, 4.17, 4.65, 5.13, 5.79, 6.62, 7.4])
DRIFT = CubicSpline(
    Z,
    np.array(
        [
            [0.0, 1.718],
            [-0.01, 1.658],
            [-0.015, 1.521],
            [-0.015, 1.395],
            [-0.005, 1.271],
            [0.005, 1.113],
            [0.005, 0.93],
            [0.0, 0.795],
            [0.0, 0.685],
            [0.0, 0.63],
            [0.0, 0.537],
            [0.0, 0.407],
            [0.0, 0.277],
            [0.0, 0.120],
            [0.0, 0.0],
        ]
    ),
    bc_type="clamped",
)


def lateral(y, z):
    return -0.050 * ease(3.25, 4.88, y) * ease(9.77, 8.99, y) * ease(3.88, 1.83, z)


def slide(x, y, z, inverse=False, chest_drop=0.0):
    """Translate planted paws intact and redistribute the stagger up each limb.

    In the projection frame the fronts are offset by .215 and rears by 3.436.
    The first station covers the planted toes. Taper the shear at the hips,
    switching sides over a wider transverse band as they join the trunk.
    """
    # Supports of the shoulder and pelvic windows are disjoint.
    xf = ease(-0.15, 0.15, x) * 2.0 - 1.0
    outer = ease(0.35, 0.825, abs(x))
    # A deeper sternum can meet the medial side of the elbow falloff.
    # Let a deep sternum take a wider share of the medial falloff while
    # preserving the original transfer for shallow chests.
    reach = max(0.25, 0.135 + 0.8 * chest_drop)
    chest = chest_drop * ease(reach, 0.135, abs(x))
    fore = 0.1075 * xf * ease(4.32 + 0.90 * outer - chest, 3.47 + 0.43 * outer, z)
    width = 0.39 + 0.79 * ease(3.17, 5.25, z) + 0.21 * ease(5.0, 6.50, z)
    side = ease(-width, width, x) * 2.0 - 1.0
    c, d = DRIFT(np.clip(z, 0.395, 7.40)).T
    dy = c - d * side
    # Keep the tail and its root beyond the hind limb window.
    left = ease(-0.36, 0.39, x)
    start = 9.89 + left * (2.36 - 1.19 * ease(3.58, 5.62, z)) - 0.70 * z
    stop = 12.98 + 1.21 * ease(0.18, 1.41, x) - 0.70 * z

    # Let the forward hind toe reach the full translation. This keeps the
    # complete distal foot rigid while retaining a gap to the foreleg window.
    toe = 0.18 * ease(1.78, 0.74, z)

    def evaluate(t):
        a, b, c = ease(2.42, 5.39, t + toe), ease(stop, start, t), ease(2.22, 1.68, t)
        return dy * a * b + fore * c

    if not inverse:
        return y + evaluate(y)
    t = y - evaluate(y)
    for _ in range(8):
        jac = (
            1
            + dy
            * (
                slope(2.42, 5.39, t + toe) * ease(stop, start, t)
                + ease(2.42, 5.39, t + toe) * slope(stop, start, t)
            )
            + fore * slope(2.22, 1.68, t)
        )
        t -= (t + evaluate(t) - y) / jac
    # Newton can oscillate on off-surface points in the narrow rear falloff.
    # The window is monotone and no displacement can exceed two units.
    bad = np.abs(t + evaluate(t) - y) > 1e-11
    if bad.any():
        dy, fore, start, stop, toe, y = (a[bad] for a in (dy, fore, start, stop, toe, y))
        lo, hi = y - 2.0, y + 2.0
        for _ in range(46):
            m = (lo + hi) * 0.5
            low = m + evaluate(m) < y
            lo, hi = np.where(low, m, lo), np.where(low, hi, m)
        t[bad] = (lo + hi) * 0.5
    return t


TY = 10.13
CENTRE = CubicSpline(
    [
        9.33,
        9.69,
        10.063,
        10.450,
        10.874,
        11.341,
        11.866,
        12.451,
        13.083,
        13.742,
        14.397,
        14.899,
        15.123,
        15.455,
    ],
    [-0.041, -0.091, -0.135, -0.162, -0.169, -0.145, -0.089, 0.013, 0.189, 0.416, 0.708, 1.031, 1.199, 1.451],
    bc_type=((1, -0.1), (1, 0.76)),
)


def sweep(y):
    return CENTRE(y) * smoothstep(TY, 11.64, y)


_T = np.linspace(TY, 16.4, 600)
TURN = CubicSpline(_T, sweep(_T), bc_type=((1, 0.0), (1, 0.76)))
LENGTH = PchipInterpolator(_T, np.hypot(1.0, TURN(_T, 1))).antiderivative()


def tail(x, y, inverse=False):
    # Rotate normal sections into the sagittal plane while preserving the arc.
    if inverse:
        u = np.clip(x, -0.5, 0.5)
        t = y.copy()
        for _ in range(7):
            t -= (LENGTH(t) + TY + TURN(t, 1) * u - y) / (LENGTH(t, 1) + TURN(t, 2) * u)
        return x * np.hypot(1.0, TURN(t, 1)) + TURN(t), t
    u = (x - TURN(y)) / np.hypot(1.0, TURN(y, 1))
    return u, LENGTH(y) + TY + TURN(y, 1) * np.clip(u, -0.5, 0.5)


def straighten_base(y, z):
    return 0.101 * ease(5.25, 4.16, z) * ease(9.27, 9.76, y) * ease(11.26, 10.34, y)


def transfer(v, inverse=False, chest_drop=0.0):
    """Apply after projecting the cage. Use inverse=True before refitting.

    Use the same chest_drop value recorded in the study for both directions.
    Both the Z coordinate and the untouched shoulder and skull are preserved.
    The tail map is calibrated through the tip of Hummer's standing master.
    """
    if not 0.0 <= chest_drop <= 0.5:
        raise ValueError("Chest offset outside the calibrated standing frame")
    out = np.array(v, dtype=float, copy=True)
    if out.ndim != 2 or out.shape[1] != 3 or not np.isfinite(out).all():
        raise ValueError("Expected finite three-dimensional vertices")
    x, y, z = out.T

    def do_tail():
        at = y > TY
        x[at], y[at] = tail(x[at], y[at], inverse)

    def shift():
        at = z < 7.4
        y[at] = slide(x[at], y[at], z[at], inverse, chest_drop)

    if inverse:
        x -= straighten_base(y, z)
        do_tail()
        x -= lateral(y, z)
        shift()
    else:
        shift()
        x += lateral(y, z)
        do_tail()
        x += straighten_base(y, z)
    if not np.isfinite(out).all():
        raise ValueError("Invalid pose result")
    return out
