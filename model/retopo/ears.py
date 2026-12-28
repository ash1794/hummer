"""Conform the two different pinnae. Develop closed cross sections over
the auricular cartilage, then route one continuous grid into each temple."""

from collections import defaultdict

import numpy as np
from net import ring_from, unit


def slice_at(v, tri, g, h):
    mask = g > h
    ids = tri[mask[tri].any(axis=1) & ~mask[tri].all(axis=1)]
    edges = defaultdict(list)
    for face in ids:
        t = []
        for a, b in [(face[0], face[1]), (face[1], face[2]), (face[2], face[0])]:
            if mask[a] != mask[b]:
                t.append((min(a, b), max(a, b)))
        a, b = t
        edges[a].append(b)
        edges[b].append(a)
    p = []
    while edges:
        start = next(iter(edges))
        q = [start]
        a = edges.pop(start)[0]
        while a != start:
            q.append(a)
            if a not in edges:
                break
            b = edges.pop(a)
            a = b[0] if b[0] != q[-2] else b[1]
        p.append(q)
    a, b = np.array(max(p, key=len)).T
    t = (h - g[a]) / (g[b] - g[a])
    return v[a] + (v[b] - v[a]) * t[:, None]


def sample(seg, n):
    w = np.linalg.norm(np.diff(seg, axis=0), axis=1)
    # Place extra samples at the thin turnover. Uniform spacing there
    # skips one of the two surfaces and leaves a wavy line on the rim.
    tangent = unit(np.diff(seg, axis=0))
    curve = np.arccos(np.clip((tangent[1:] * tangent[:-1]).sum(-1), -1.0, 1.0))
    w += 0.026 * 0.5 * (np.r_[0, curve] + np.r_[curve, 0])
    t = np.r_[0, np.cumsum(w)]
    return np.array([np.interp(t[-1] * np.arange(n) / n, t, seg[:, k]) for k in range(3)]).T


def pinna(c, outer, side):
    L = "L" if side > 0 else "R"
    c.zone = "Pinna." + L
    v = c.surf.v
    area = (v[:, 0] * side > 0.348) & (v[:, 1] < -0.87) & (v[:, 2] > 9.786)
    f = c.surf.f[area[c.surf.f].all(axis=1)]
    uid, ind = np.unique(f.ravel(), return_inverse=True)
    f = ind.reshape(-1, 3)
    v = v[uid].astype(float)
    g = v[:, 2] + 0.48 * (side * v[:, 0] - 1.0)
    f = f[g[f].max(1) > 10.277]
    high = g.max()
    edges = len(outer) // 2
    last = outer
    for k, h in enumerate(np.r_[np.linspace(10.286, high - 0.115, 13), high - 0.064, high - 0.031]):
        section = slice_at(v, f, g, h)
        a = 0.466 + side * 0.07 + 0.11 * max(0, h - 10.3)
        u = side * section[:, 0] * np.cos(a) + (section[:, 1] + 2.1) * np.sin(a)
        y = side * section[:, 0] * np.sin(a) - (section[:, 1] + 2.1) * np.cos(a)
        seq = np.roll(np.arange(len(u)), -np.argmin(u))
        mid = int(np.argmax(u[seq]))
        if y[seq[:mid]].mean() < y[seq[mid:]].mean():
            seq = np.r_[seq[0], seq[:0:-1]]
            mid = len(seq) - mid
        cut = np.vstack(
            [sample(section[seq[: mid + 1]], edges), sample(section[np.r_[seq[mid:], seq[0]]], edges)]
        )
        ids = c.add(cut, 0.038 + 0.073 * np.sin(k * 0.2), "Ear." + L)
        c.tag(ids[[0, edges]], "Auricle rim." + L)
        if k == 0:
            # Start at the medial end of each auricular section.
            rim = ring_from(outer, 0 if side > 0 else 9, side)
            c.via(rim, ids, 5, "Ear attachment." + L, 0.68)
        else:
            c.strip(last, ids)
        last = ids
    point = v[np.argmax(g)]
    lastmean = c.coords(last).mean(0)
    c.cap(
        np.roll(last, edges // 4),
        slide=lambda p, i, j: p + (point - lastmean) * np.sin(i * np.pi) * np.sin(j * np.pi),
        group="Ear." + L,
    )
