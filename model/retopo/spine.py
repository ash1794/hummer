"""Loops run from the skull, round the nape and along the spine. Branches
are part of the body grid. No coincident caps at the joints."""

import numpy as np
from ears import pinna
from face import snout

# Dorsal y and height, lateral y and height, half-width, ventral y and height.
# The underside at the jaw is more tightly spaced for the compression fold.
neck = [
    [-2.45, 10.482, -2.456, 9.38, 1.153, -2.727, 8.335],
    [-2.27, 10.533, -2.275, 9.412, 1.202, -2.563, 8.371],
    [-2.075, 10.563, -2.066, 9.433, 1.230, -2.398, 8.395],
    [-1.86, 10.53, -1.879, 9.425, 1.195, -2.256, 8.410],
    [-1.646, 10.49, -1.710, 9.376, 1.152, -2.143, 8.408],
    [-1.451, 10.377, -1.527, 9.325, 1.111, -2.047, 8.355],
    [-1.286, 10.264, -1.375, 9.231, 1.070, -1.972, 8.269],
    [-1.088, 10.04, -1.19, 9.077, 1.003, -1.907, 8.125],
    [-0.884, 9.745, -1.023, 8.867, 0.978, -1.85, 7.921],
    [-0.703, 9.476, -0.855, 8.612, 0.929, -1.789, 7.724],
    [-0.545, 9.342, -0.727, 8.403, 0.941, -1.735, 7.504],
    [-0.373, 9.006, -0.605, 8.08, 0.990, -1.653, 7.202],
    [-0.242, 8.879, -0.471, 7.74, 1.018, -1.528, 6.905],
    [-0.082, 8.684, -0.32, 7.39, 1.048, -1.390, 6.571],
    [0.075, 8.557, -0.175, 7.06, 1.120, -1.272, 6.178],
    [0.225, 8.40, -0.012, 6.76, 1.213, -1.108, 5.841],
    [0.352, 8.367, 0.153, 6.60, 1.281, -0.897, 5.575],
    [0.481, 8.315, 0.317, 6.53, 1.300, -0.698, 5.270],
    [0.596, 8.241, 0.472, 6.46, 1.295, -0.484, 4.95],
    [0.726, 8.193, 0.626, 6.445, 1.271, -0.267, 4.77],
    [0.864, 8.167, 0.795, 6.40, 1.249, 0.016, 4.694],
    [0.99, 8.12, 0.953, 6.40, 1.216, 0.288, 4.666],
    [1.13, 8.11, 1.105, 6.40, 1.205, 0.528, 4.668],
    [1.27, 8.11, 1.245, 6.42, 1.20, 0.756, 4.688],
    [1.43, 8.115, 1.403, 6.43, 1.22, 1.006, 4.706],
    [1.63, 8.126, 1.613, 6.43, 1.255, 1.32, 4.722],
    [1.88, 8.14, 1.878, 6.46, 1.310, 1.67, 4.732],
]


def middle():
    stations = [
        # Common y, top, mid, width, underside
        [2.18, 8.202, 6.49, 1.36, 4.745],
        [2.52, 8.236, 6.51, 1.37, 4.758],
        [2.92, 8.271, 6.52, 1.37, 4.772],
        [3.35, 8.292, 6.56, 1.34, 4.797],
        [3.784, 8.324, 6.59, 1.290, 4.85],
        [4.169, 8.337, 6.65, 1.246, 4.917],
        [4.529, 8.343, 6.69, 1.186, 5.024],
        [4.860, 8.345, 6.73, 1.16, 5.115],
        [5.164, 8.343, 6.767, 1.13, 5.190],
        [5.425, 8.33, 6.781, 1.13, 5.222],
        [5.705, 8.313, 6.78, 1.18, 5.23],
        [5.982, 8.31, 6.758, 1.31, 5.205],
        [6.264, 8.299, 6.724, 1.407, 5.103],
        [6.55, 8.285, 6.679, 1.474, 5.063],
        [6.853, 8.256, 6.64, 1.504, 5.028],
        [7.153, 8.212, 6.60, 1.501, 4.987],
        [7.456, 8.152, 6.59, 1.436, 5.008],
        [7.741, 8.075, 6.59, 1.321, 5.072],
        [8.015, 7.967, 6.584, 1.177, 5.197],
        [8.265, 7.859, 6.599, 1.003, 5.326],
    ]
    return [[y, a, y, b, w, y - (0.128 if y == 2.18 else 0), d] for y, a, b, w, d in stations]


rump = [
    [8.45, 7.746, 8.501, 6.604, 0.891, 8.55, 5.52],
    [8.602, 7.61, 8.67, 6.604, 0.732, 8.71, 5.762],
    [8.763, 7.45, 8.79, 6.604, 0.598, 8.833, 5.995],
]


def row(station, n=48):
    ty, tz, sy, sz, width, by, bz = station
    a = np.arange(n) * (np.pi * 2 / n)
    up = np.maximum(0, np.cos(a))
    down = np.maximum(0, -np.cos(a))
    return np.stack(
        [np.sin(a) * width, sy + (ty - sy) * up + (by - sy) * down, sz + (tz - sz) * up + (bz - sz) * down],
        axis=-1,
    )


def axial(c, facial_fit=False):
    front = snout(c, facial_fit)
    band = [front]
    for k, param in enumerate(neck + middle() + rump, 1):
        q = row(param)
        group = (
            "Skull"
            if k <= 6
            else ("Neck" if k <= 14 else ("Shoulders" if k <= 27 else ("Thorax" if k < 36 else "Pelvis")))
        )
        if k < 7:
            # Interpolate the face boundary to the circular occipital section.
            k0 = k / 6.0
            a = c.coords(front)
            q[:, 0] *= 1.0 - 0.053 * (1.0 - k0)
            q[:, 2] = q[:, 2] * k0 + a[:, 2] * (1.0 - k0)
            q[:, 1] += np.minimum(0, a[:, 1] + 2.627) * (1.0 - k0) * 0.417
        mob = 0.80 if k <= 6 else 0.38 if k <= 13 else 0.69
        band.append(c.add(c.snap(q), mob, group))
    ring = np.column_stack([np.array(band), np.array(band)[:, 0]])
    # Tuples of j0, first ring, j1, last ring
    holes = [(3, 0, 11, 6), (14, 16, 22, 28), (9, 35, 22, 46)]
    cut = holes + [(48 - b, i, 48 - a, j) for a, i, b, j in holes]
    c.zone = "Spine and neck"
    loops = c.grid(ring, cut)
    c.tag(ring[7:15:2, :], "Neck turn guides")
    c.tag(ring[8:16, 21:28], "Throat")
    c.tag(ring[7:17, :4], "Nape")
    c.tag(ring[7:17, -4:], "Nape")
    for k, side in enumerate([1, -1]):
        pinna(c, loops[k * len(holes)], side)
    return band[-1], [(loops[i + 1], loops[i + 2]) for i in (0, len(holes))]
