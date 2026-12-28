"""Branch the axial quad grid into four legs and a tail. Include wrist,
elbow, knee and hock support rows. Route a closed patch around each toe."""

import re

import numpy as np
from net import perimeter, ring_from, unit
from scipy.interpolate import PchipInterpolator


def stations(c, name):
    # Prefer the station table saved alongside the exact sculpt revision.
    text = c.stations.read_text()
    match = re.search(r"\b" + name + r"\s*\{(.*?)\}\s*;", text, re.S)
    if not match:
        raise ValueError(f"Missing {name} loft in body.hpp")
    block = match[1]
    matrix = np.array([[float(v) for v in r.split(",")] for r in re.findall(r"{([^{}]*)}", block)])
    return PchipInterpolator(matrix[:, 0], matrix[:, 1:])


def ribbon(c, prev, q, group, weight=0.4):
    ids = c.add(c.snap(q), weight, group)
    if len(prev) == len(ids):
        c.strip(prev, ids)
    else:
        c.down(prev, ids)
    return ids


def paw(c, prev, side, rear):
    label = ("Rear" if rear else "Front") + " paw." + ("L" if side > 0 else "R")
    c.zone = label
    base = (
        np.array([side * (0.869 if side > 0 else 0.769), 9.558 if side > 0 else 6.122, 0])
        if rear
        else np.array([side * 0.594, 0.010 if side > 0 else 0.225, 0])
    )

    def place(q):
        x, y, z = q.T
        s = (0.062 if rear else 0.034) * side
        x = x * (0.864 if rear else 0.973)
        y = y * (1.139 if rear else 1.01)
        return np.stack([x - s * y, y + s * x, z * (1 + s * s)], axis=-1) / (1 + s * s) + base

    # Heel sections use the same transverse axis on both sides.
    prev = ring_from(prev, 0, side)
    n = len(prev)
    a = np.arange(n) * 2 * np.pi / n
    # Control the arc of the heel as the rows turn underneath the sole.
    for fy, fz, sy, sz, w, by, bz in [
        [-0.291, 0.657, 0.014, 0.557, 0.313, 0.325, 0.488],
        [-0.326, 0.559, -0.054, 0.399, 0.354, 0.276, 0.311],
        [-0.402, 0.499, -0.143, 0.317, 0.383, 0.182, 0.097],
        [-0.460, 0.469, -0.253, 0.261, 0.435, -0.034, 0.028],
        [-0.539, 0.458, -0.390, 0.235, 0.493, -0.277, 0.023],
    ]:
        u = np.maximum(0, np.cos(a))
        d = np.maximum(0, -np.cos(a))
        q = np.stack(
            [np.sin(a) * w, sy + u * (fy - sy) + d * (by - sy), sz + u * (fz - sz) + d * (bz - sz)], axis=-1
        )
        prev = ribbon(c, prev, place(q), label, 0.59)
    # At each webbing crease adjacent toes share the same edge.
    # Two common web rows, plus two progressively smaller loops per digit
    # above the support plane. The medial digit reaches farther than its peer.
    height = n // 2 - 8
    j, i = np.mgrid[0 : height + 1, 0:9]
    x = (i - 4) * 0.103
    z = 0.193 + (0.194 - 0.066 * abs(x / 0.412) ** 3) * (1 - 2 * j / height)
    y = -0.55 + 0.18 * np.abs(x / 0.412) ** 2
    y -= (1.0 - (2 * j / height - 1) ** 2) * (0.077 + (0.105 - 0.137 * np.abs(x / 0.412)) * (i % 2 == 0))
    y += 0.015 * j / height
    coords = place(np.stack([x, y, z], axis=-1).reshape(-1, 3))
    grid = c.add(c.snap(coords).reshape(height + 1, 9, 3), 0.35, label)
    rim = perimeter(grid)
    c.strip(ring_from(prev, -4), rim)
    shapes = [
        (-0.294, 0.424, 0.126, 0.236, 0.165, -0.056),
        (-0.101, 0.606, 0.136, 0.277, 0.204, -0.006),
        (0.109, 0.574, 0.139, 0.280, 0.201, 0.044),
        (0.301, 0.374, 0.121, 0.224, 0.157, 0.086),
    ]
    for i in range(4):
        tag = label + " • " + str(i + 1)
        # Anchor each digit at the centre of its two-edge dorsal span.
        group = ring_from(perimeter(grid[:, 2 * i : 2 * i + 3]), 1)
        cx, cy, w, length, h, angle = shapes[i if side > 0 else 3 - i]
        a = np.arange(len(group)) * np.pi * 2 / len(group)
        for distance in [0.41, 0.69, 0.875]:
            frac = np.sqrt(1 - distance**2)
            dy = length * distance
            x = side * (cx + angle * dy)
            z = h + 0.002 - 0.121 * dy - 0.048 * min(1, dy / 0.23)
            pts = np.stack(
                [x + w * frac * np.sin(a), np.full_like(a, -cy - dy), z + h * frac * np.cos(a)], axis=1
            )
            group = ribbon(c, group, place(pts), tag, 0.17)

        def center(p, u, t):
            return c.snap([p + [0, -0.055, 0]])[0]

        c.cap(np.roll(group, len(group) // 8), slide=center, group=tag, mobility=0.28)


def leg(c, parent, side, rear):
    inner = "L" if side > 0 else "R"
    label = ("Hindleg" if rear else "Foreleg") + "." + inner
    c.zone = label
    if rear:
        guide = stations(c, "trail" if side > 0 else "leading")
        steps = [
            4.57,
            4.34,
            4.13,
            3.801,
            3.45,
            3.13,
            2.883,
            2.67,
            2.5,
            2.37,
            2.23,
            2.10,
            1.88,
            1.59,
            1.29,
            1.016,
            0.816,
            0.681,
        ]
        off = 0
    else:
        guide = stations(c, "front")
        steps = [
            4.015,
            3.855,
            3.663,
            3.431,
            3.226,
            3.032,
            2.74,
            2.39,
            2.080,
            1.756,
            1.46,
            1.262,
            1.107,
            0.95,
            0.795,
            0.675,
        ]
        off = 0.010 if side > 0 else 0.225
    prev = parent
    for i, z in enumerate(steps):
        x, y, w, d = guide(z)
        ct = len(parent) if i <= 1 else (24 if rear else 20)
        a = np.arange(ct) * np.pi * 2 / ct
        q = np.stack([side * (x + np.sin(a) * w), off - y - d * np.cos(a), z + 0.0 * a], axis=1)
        if i == 0:
            q[:, 2] += (0.117 if rear else 0.164) * np.sin(a)
            ids = c.add(c.snap(q), 0.63, label)
            # Walk from the anterior hip or shoulder along the outer leg.
            rim = ring_from(parent, 6 if rear else 4 + side, -side)
            c.via(rim, ids, 5, label, 0.87)
        else:
            ids = ribbon(c, prev, q, label, 0.53 if i == 2 or i == 1 else 0.32)
        if rear:
            if i <= 3:
                c.tag(ids, "Stifle." + inner)
            if 7 <= i <= 11:
                c.tag(ids, "Hock." + inner)
        else:
            if i <= 3:
                c.tag(ids, "Elbow." + inner)
            if 10 <= i <= 14:
                c.tag(ids, "Wrist." + inner)
        prev = ids
    paw(c, prev, side, rear)


def tail(c, parent):
    c.zone = "Tail"
    guide = stations(c, "caudal")
    prev = ring_from(parent, 1)
    lateral = np.array([1.0, 0, 0])
    for k, t in enumerate(
        np.r_[1.20, 1.39, 1.536, 1.689, 1.89, np.linspace(2.127, 8.842, 29), 8.98, 9.092, 9.187, 9.249]
    ):
        cnt = 48 if k == 0 else 24 if k <= 3 else 12
        x, y, z, r = guide(t)
        ctr = np.array([x, -y, z])
        d = unit(guide(t, 1)[:3] * [1, -1, 1])
        lateral = unit(lateral - d * d.dot(lateral))
        up = np.cross(lateral, d)
        a = np.arange(cnt) * np.pi * 2 / cnt
        points = ctr + (r * np.cos(a))[:, None] * up + (r * np.sin(a))[:, None] * lateral
        prev = ribbon(c, prev, points, "Tail", 0.66 if k <= 3 else 0.30)
        if k < 6:
            c.tag(prev, "Tail root")
        if k % 3 == 1:
            c.tag(prev, "Caudal section %02d" % k)
    c.cap(np.roll(prev, 1), slide=lambda p, u, v: p + d * 0.067, group="Tail")
