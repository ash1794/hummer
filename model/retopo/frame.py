"""Hummer registration frame used for the standing study and the fitting guides."""

import numpy as np

ORIGIN = np.array([0.0, -2.115, 9.499])


def ease(a, b, t):
    t = np.clip((t - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def register(p, scale, inverse=False):
    """Map guides to world coordinates. The world-to-guide map is explicit.
    Solve the forward map by six fixed-point steps in the blending zone.
    """
    if not inverse:
        q = p.copy()
        for _ in range(6):
            q += p - register(q, scale, True)
        return q
    _, y, z = p.T
    factor = 1.0 / scale
    w = ease(7.38, 8.22, z) * ease(0.56, -1.4, y)
    out = p + (p - ORIGIN) * (w * (factor - 1.0))[:, None]
    out[:, 1] += -0.221 * ease(1.46, 6.85, y)
    return out
