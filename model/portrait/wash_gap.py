"""A sufficient, deliberately conservative air-gap check for a raised paw.

For this standing exercise the toes are below the chin. Separate the entire
front paw and muzzle by a horizontal plane, including hair widths. This is
not a general contact test for a different gesture or camera projection.
"""

import numpy as np

from check_coat import minimum


def lifting_side(label):
    action, _, side = label.rpartition(" ")
    return side if side in {"R", "L"} and action in {"Raise", "Wash", "Break contact", "Lower"} else None


def clearance_low(heights, radii):
    """Conservative lower envelope for both straight and cubic strand spans."""
    z = np.asarray(heights, dtype=np.float32)
    r = np.asarray(radii, dtype=np.float32)
    if not (z.shape == r.shape and z.ndim == 2 and len(z) and z.shape[1] > 1
            and np.isfinite(z).all() and np.isfinite(r).all() and r.min() >= 0):
        raise ValueError("Invalid fibre bounds")
    # The minimum includes knots. Subtract the largest radius on the whole
    # shaft, even when that occurs away from the lowest point on the curve.
    return float(np.min(minimum(z) + minimum(-r)))


class WashGap:
    def __init__(self, mesh, pose, side):
        self.side = side
        self.low, self.count, self.mask = {}, {}, {}
        self.total = 0
        for label, zone, sign in (("paw", "Front paw." + side, -1),
                                  ("jaw", "Muzzle and mouth", 1)):
            ids = np.unique(mesh["f"][mesh["z"] == zone])
            if not len(ids):
                raise ValueError(f"Missing wash region {zone}")
            self.mask[label] = np.zeros(len(pose["body"]), dtype=bool)
            self.mask[label][ids] = True
            self.low[label] = float(np.min(sign * pose["body"][ids, 2]))
            self.count[label] = 0
        self.low["jaw"] = min(self.low["jaw"], float(pose["Nose"][:, 2].min()))
        self.skin_gap = self.low["jaw"] + self.low["paw"]

    def add(self, triangles, positions, radius):
        """Use actual retained root triangles, including one ring at boundaries."""
        if len(triangles) != len(positions) or len(radius) != len(positions):
            raise ValueError("Missing strand bindings")
        self.total += len(triangles)
        for name, sign in (("jaw", 1), ("paw", -1)):
            selected = self.mask[name][triangles].any(axis=1)
            if not selected.any():
                continue
            self.count[name] += int(selected.sum())
            bound = clearance_low(sign * positions[selected, :, 2], radius[selected])
            self.low[name] = min(self.low[name], bound)

    def result(self, roots):
        if self.total != roots or min(self.count.values()) < 1:
            raise ValueError("Incomplete wash strand coverage")
        gap = self.low["jaw"] + self.low["paw"]
        if not np.isfinite(gap) or gap <= 0:
            raise ValueError(f"Cannot separate raised paw and muzzle envelopes ({gap:.6f})")
        return dict(side=self.side, roots=self.total, counts=self.count,
                    skin_gap=self.skin_gap, low_jaw=self.low["jaw"],
                    high_paw=-self.low["paw"], gap=gap)
