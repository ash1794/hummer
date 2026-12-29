"""Write the live retargeter's static calibration immediately before the solver.

No motion samples are stored. The tables use little-endian doubles to keep
the nearest support and rotation decisions consistent with retarget.py.
"""

import struct

import numpy as np
from scipy.spatial import ConvexHull


def write(stream, candidate):
    from retarget import LIMBS, PAWS, SCALE, transport

    def table(values):
        a = np.asarray(values, dtype='<f8')
        if not np.isfinite(a).all():
            raise ValueError('Non-finite target calibration')
        stream.write(a.tobytes())

    def support(points):
        # All runtime queries are extrema of a linear functional. Interior
        # vertices can therefore be discarded exactly, for every rotation.
        hull = points[ConvexHull(points).vertices]
        stream.write(struct.pack('<I', len(hull)))
        table(hull)

    s = candidate
    if s.n != 87 or s.head != 13 or s.hsrc.shape != (116, 3) or len(s.directions) != 512:
        raise ValueError('Unexpected standing rig or source skeleton')
    stream.write(b'TGT1')
    table([SCALE, s.mesh.floor])
    table(s.tables.origin)
    table(s.head_rest)
    table(s.origins)
    table(s.hsrc)
    # Write columns of the inverse registration, i.e. rows of the base.
    table(s.tables.base[[0, 2, *PAWS, 100, 101]])
    for k, group in enumerate(LIMBS):
        end = s.groups[group][-1]
        table(s.limb_stations[k])
        table(s.distances[k])
        table(s.bind_frames[k])
        support(s.v[s.soles[group]] - s.origins[end])
        support(s.toe[k])
    table(s.directions)
    table(s.cranium_limit)
    table(s.tail_len)
    table(transport(s.origins[s.groups['tail']], [1, 0, 0]))
