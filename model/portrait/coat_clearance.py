"""Guide the offline fitted coat around the posed skin, eyes, nose and floor.

The controls start inside the follicle and leave the skin exactly once.
Audit both the stored polygon and the continuous Catmull-Rom centreline. A failed
follicle in a closed crease is reported separately from a bent shaft.
"""

from pathlib import Path
import numpy as np

from assembly import triangles
from strand_check import Solid, library


class Clearance:
    def __init__(self, solids):
        self.solids = solids
        self.stats = {key: 0 for key in ("requested", "reshaped", "occluded", "accepted")}

    @classmethod
    def fitted(cls, cage, pose, build_dir):
        lib = library(Path(build_dir) / "coat.so")
        solids = {}
        for name in ("body", "Eye.L", "Eye.R", "Nose"):
            with np.load(cage / (name + ".npz")) as fitted:
                faces = triangles(fitted["f"])
            solids[name] = Solid(lib, pose[name].astype("f4"), faces)
        return cls(solids)

    def failures(self, pos, radii):
        if not len(pos):
            return np.zeros(0, dtype=bool)
        if (
            pos.shape != (*radii.shape, 3)
            or not np.isfinite(pos).all()
            or not np.isfinite(radii).all()
            or np.any(radii <= 0)
        ):
            raise ValueError("Non-finite or invalid hair")
        # The extrema of the smooth curve lie in the convex hull of
        # the cubic Bezier controls. Bound z minus the strand radius.
        h = pos[:, :, 2] - radii
        slope = (np.c_[h[:, 1:], h[:, -1]] - np.c_[h[:, 0], h[:, :-1]]) / 6
        failed = (np.minimum(h[:, :-1] + slope[:, :-1], h[:, 1:] - slope[:, 1:]).min(1) <= 0) | (
            h.min(1) <= 0
        )
        for mode in ("intervals", "cubic"):
            for name, solid in self.solids.items():
                segments, uncertain = getattr(solid, mode)(pos)
                if uncertain:
                    # A grazing trial is never safe. The native query reports
                    # ambiguity for the batch. Isolate the offending shaft
                    # before trying another direction, preserving neighbours.
                    if len(pos) == 1:
                        return np.ones(1, dtype=bool)
                    split = len(pos) // 2
                    return np.concatenate((
                        self.failures(pos[:split], radii[:split]),
                        self.failures(pos[split:], radii[split:]),
                    ))
                ids = segments[:, 0].astype(np.intp)
                if name == "body":
                    # One root entry at the beginning and one clean exit.
                    failed |= np.bincount(ids, minlength=len(pos)) != 1
                    bad = (segments[:, 3] != -1) | (segments[:, 4] == -1)
                    failed[ids[bad]] = True
                else:
                    failed[ids] = True
        return failed

    def fit(self, pos, radii, xyz, roots):
        """Lift in the local surface frame. Keep all unaffected samples identical."""
        self.stats["requested"] += len(pos)
        selection = np.flatnonzero(self.failures(pos, radii))
        keep = np.ones(len(pos), bool)
        initial = len(selection)
        if initial:
            pts = pos[selection].copy()
            # Surface normals come from the posed triangles, including
            # any shear at the shoulder. Move only the free end of each
            # shaft, preserving the attachment and pigment.
            a, b, c = xyz[selection].transpose(1, 0, 2)
            axis = np.cross(b - a, c - a)
            axis /= np.linalg.norm(axis, axis=1)[:, None]
            pivot = roots[selection]
            offsets = pts - pivot[:, None]
            travel = np.linalg.norm(offsets, axis=2)
            t = np.linspace(0.0, 1.0, pos.shape[1])[None, :]
            base = np.arange(len(selection))
            for lift, length in ((0.11, 1.0), (0.31, 0.976), (0.58, 0.88), (0.47, 0.56), (0.55, 0.27)):
                if not len(base):
                    break
                indices = selection[base]
                n = axis[base]
                delta = offsets[base]
                # Bend problematic curves away from the local tangent
                # plane within their existing arc length.
                up = travel[base] * lift * (0.77 + 0.23 * t)
                d = delta + up[:, :, None] * n[:, None]
                mag = np.linalg.norm(d, axis=2)
                d *= (travel[base] * length / np.maximum(mag, 1.0e-10))[:, :, None]
                trial = np.ascontiguousarray(pivot[base, None] + d, dtype="f4")
                trial[:, 0] = pivot[base] - 0.0018 * n
                floor = radii[indices].max(1)[:, None] + 0.00025
                trial[:, :, 2] = np.maximum(trial[:, :, 2], floor)
                failed = self.failures(trial, radii[indices])
                pos[indices[~failed]] = trial[~failed]
                base = base[failed]
            keep[selection[base]] = False
            self.stats["reshaped"] += initial - len(base)
            self.stats["occluded"] += len(base)
        self.stats["accepted"] += int(keep.sum())
        return keep
