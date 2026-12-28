"""Explicit ring, cap and limb-branch layout. Never reduce triangles by collapsing edges."""

from collections import defaultdict

import numpy as np
from scipy.sparse import coo_matrix


def unit(p):
    return p / np.maximum(1.0e-16, np.linalg.norm(p, axis=-1, keepdims=True))


def vnorm(p, f):
    q = p[f]
    face = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
    return unit(
        np.column_stack(
            [np.bincount(f.ravel(), np.repeat(face[:, i], 4), minlength=len(p)) for i in range(3)]
        )
    )


def perimeter(a):
    return np.r_[a[0, :-1], a[:-1, -1], a[-1, :0:-1], a[:0:-1, 0]]


def ring_from(ids, start, direction=1):
    """Anchor each branch to a particular boundary edge in the parent grid.
    Choosing a phase by proximity can shift the topology by one edge when
    the selected master changes slightly.
    """
    return ids[(start + direction * np.arange(len(ids))) % len(ids)]


def orient(p, f):
    edges = {}
    adj = [[] for _ in f]
    for i, row in enumerate(f):
        for a, b in zip(row, np.roll(row, -1), strict=True):
            if (a, b) in edges:
                j = edges.pop((a, b))
                adj[j].append((i, -1))
                adj[i].append((j, -1))
            elif (b, a) in edges:
                j = edges.pop((b, a))
                adj[j].append((i, 1))
                adj[i].append((j, 1))
            else:
                edges[a, b] = i
    if edges:
        raise ValueError(("unmatched edges", len(edges), list(edges)[:12]))
    visit = {0: 1}
    q = [0]
    while q:
        i = q.pop()
        for j, w in adj[i]:
            if j in visit:
                if visit[j] != visit[i] * w:
                    raise ValueError("Non-orientable patch")
            else:
                visit[j] = visit[i] * w
                q.append(j)
    if len(visit) != len(f):
        raise ValueError("Disconnected patches")
    rev = np.array([visit[i] for i in range(len(f))]) < 0
    f[rev] = f[rev, ::-1]
    a, b, c, d = p[f].transpose(1, 0, 2)
    if (np.cross(c - a, d - b) * a).sum() < 0:
        f = f[:, ::-1].copy()
    return f


class Cage:
    def __init__(self, surf):
        self.surf = surf
        self.p = []
        self.f = []
        self.zone = "untitled"
        self.areas = []
        self.weight = []
        self.loops = defaultdict(set)

    def tag(self, ids, label):
        self.loops[label].update(np.ravel(ids))
        return ids

    def add(self, pts, mobility=1.0, group=None):
        pts = np.array(pts, dtype=float)
        at = len(self.p)
        self.p.extend(pts.reshape(-1, 3))
        self.weight.extend(np.broadcast_to(mobility, pts.shape[:-1]).ravel().tolist())
        ids = np.arange(at, len(self.p)).reshape(pts.shape[:-1])
        if group:
            self.tag(ids, group)
        return ids

    def coords(self, ids):
        return np.array([self.p[k] for k in ids])

    def snap(self, p, normal=(0.0, 0.0, 0.0), bias=0.0):
        return self.surf.query(p, normal, bias)[0]

    def from_front(self, pts):
        pts = np.array(pts, dtype=float)
        pts[:, 1] = -5
        p, n, d = self.surf.query(pts, (0, 1, 0), ray=True)
        if np.any(d >= 1e12):
            raise ValueError(("ray missed", pts[d >= 1e12]))
        return p

    def quad(self, *a):
        if len(a) != 4 or len(set(a)) != 4:
            raise ValueError("Expected four different quad corners")
        self.f.append(a)
        self.areas.append(self.zone)

    def strip(self, x, y, cycle=True):
        if len(x) != len(y):
            raise ValueError("Mismatched rings")
        for i in range(0 if cycle else 1, len(x)):
            self.quad(x[i - 1], x[i], y[i], y[i - 1])

    def down(self, x, y):
        if len(x) != len(y) * 2 or len(x) % 4:
            raise ValueError("Expected a two-to-one transition across even rings")
        for i in range(0, len(y), 2):
            a, b, c, d, e = x[np.arange(2 * i, 2 * i + 5) % len(x)]
            k, middle, m = y[np.arange(i, i + 3) % len(y)]
            self.quad(a, b, middle, k)
            self.quad(b, c, d, middle)
            self.quad(d, e, m, middle)

    def grid(self, grid, holes=()):
        h, w = grid.shape[0] - 1, grid.shape[1] - 1
        for j in range(h):
            for i in range(w):
                if any(x0 <= i < x1 and y0 <= j < y1 for x0, y0, x1, y1 in holes):
                    continue
                self.quad(grid[j, i], grid[j, i + 1], grid[j + 1, i + 1], grid[j + 1, i])
        return [perimeter(grid[y0 : y1 + 1, x0 : x1 + 1]) for x0, y0, x1, y1 in holes]

    def via(self, a, b, count, group=None, weight=1.0):
        q = a
        for k in range(1, count + 1):
            t = k / (count + 1)
            pts = self.coords(a) * (1 - t) + self.coords(b) * t
            r = self.add(self.snap(pts), weight, group)
            self.strip(q, r)
            q = r
        self.strip(q, b)

    def cap(self, ring, width=None, slide=None, mobility=0.6, group=None):
        w = width or len(ring) // 4
        h = len(ring) // 2 - w
        grid = np.full((h + 1, w + 1), -1, dtype=int)
        grid[0, :w] = ring[:w]
        grid[:h, w] = ring[w : w + h]
        grid[h, :0:-1] = ring[w + h : w * 2 + h]
        grid[:0:-1, 0] = ring[w * 2 + h :]
        for j in range(1, h):
            for i in range(1, w):
                u = i / w
                t = j / h
                middle = self.coords([grid[0, i], grid[h, i], grid[j, 0], grid[j, w]])
                c = self.coords([grid[0, 0], grid[h, 0], grid[0, w], grid[h, w]])
                point = (
                    (1 - t) * middle[0]
                    + t * middle[1]
                    + (1 - u) * middle[2]
                    + u * middle[3]
                    - (1 - u) * ((1 - t) * c[0] + t * c[1])
                    - u * ((1 - t) * c[2] + t * c[3])
                )
                if slide is not None:
                    point = slide(point, u, t)
                grid[j, i] = int(self.add(point, mobility, group))
        self.grid(grid)
        return grid

    def join(self):
        f = np.asarray(self.f, dtype=int)
        uni, g = np.unique(f.ravel(), return_inverse=True)
        g = g.reshape(-1, 4)
        p = np.asarray(self.p)[uni]
        g = orient(p, g)
        if len(p) - len(g) != 2:
            raise ValueError("Expected a single genus-zero quad component")
        area = np.array(self.areas)
        mob = np.array(self.weight)[uni]
        groups = {key: np.flatnonzero(np.isin(uni, np.array(sorted(val)))) for key, val in self.loops.items()}
        return p, g, area, mob, groups


def connections(f, N):
    a = f.ravel()
    b = np.roll(f, -1, axis=1).ravel()
    flag = coo_matrix((np.full(len(a), 1.0), (a, b)), shape=(N, N)).tocsr()
    if flag.nnz != f.size or (flag != flag.T).nnz or np.any(flag.diagonal()):
        raise ValueError("Non-manifold edge or inconsistent winding")
    val = np.diff(flag.indptr)
    avg = flag.multiply((1 / np.maximum(1, val)).reshape(-1, 1)).tocsr()
    return val, avg


def catmull(p, f, area, mob, groups):
    """One Catmull–Clark step, with old vertices first and four children per parent."""
    mid = p[f].mean(axis=1)
    row = f.ravel()
    col = np.roll(f, -1, axis=1).ravel()
    ids = np.minimum(row, col) * len(p) + np.maximum(row, col)
    uniq, idx = np.unique(ids, return_inverse=True)
    idx = idx.ravel()
    a = uniq // len(p)
    b = uniq % len(p)
    m = np.argsort(idx).reshape(-1, 2) // 4
    edgepoints = (mid[m[:, 0]] + mid[m[:, 1]] + p[a] + p[b]) * 0.25

    def mean_at(x, ind, shape):
        return np.column_stack([np.bincount(ind, weights=c, minlength=shape) for c in x.T])

    deg, avg = connections(f, len(p))
    midavg = mean_at(mid.repeat(4, axis=0), row, len(p)) / deg[:, None]
    vp = p + (midavg + avg @ p - 2 * p) / deg[:, None]
    count = len(p)
    full = np.vstack([vp, edgepoints, mid])
    cell = idx.reshape(-1, 4) + count
    g = np.stack(
        [f, cell, np.tile((np.arange(len(f)) + count + len(a))[:, None], (1, 4)), np.roll(cell, 1, axis=1)],
        axis=2,
    ).reshape(-1, 4)
    weight = np.r_[mob, (mob[a] + mob[b]) * 0.5, mob[f].mean(axis=1)]
    sets = {}
    for label, vs in groups.items():
        sel = np.zeros(len(p), bool)
        sel[vs] = True
        sets[label] = np.r_[
            vs, count + np.flatnonzero(sel[a] & sel[b]), count + len(a) + np.flatnonzero(sel[f].all(1))
        ]
    return full, g, area.repeat(4), weight, sets


def conformance(p, f, area, tag="topology", detail=False):
    val, _ = connections(f, len(p))
    q = p[f]
    face = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
    sides = np.roll(q, -1, axis=1) - q
    corners = np.cross(sides, np.roll(sides, -1, axis=1))
    ratios = np.linalg.norm(sides, axis=-1)
    skew = ratios.max(1) / np.maximum(1e-10, ratios.min(1))
    cos = (unit(corners) * unit(face)[:, None]).sum(-1).min(1)
    bad = np.flatnonzero(cos <= 0.0)
    print(
        tag,
        len(p),
        "V",
        len(f),
        "Q",
        "val",
        dict(zip(*[rows.tolist() for rows in np.unique(val, return_counts=True)], strict=True)),
        "edge ratio",
        np.percentile(skew, [50, 95, 99, 100]).round(2),
        "folded",
        len(bad),
    )
    if len(bad) > 0 and detail:
        print(
            "fold statistics",
            dict(zip(*[row.tolist() for row in np.unique(area[bad], return_counts=True)], strict=True)),
        )
        for i in bad[:10]:
            print(i, area[i], q[i].mean(0).round(3))
    return cos, skew


def fair(p, f, mob, surf, nstep=8, first=0.5):
    _, avg = connections(f, len(p))
    # Keep loop directions, relax tangent to the reference, and project.
    p = p.copy()
    move = mob > 0
    hit, n, _ = surf.query(p)
    p[move] = hit[move]
    for _ in range(nstep):
        h = avg @ p - p
        h -= np.einsum("ij,ij->i", h, n)[:, None] * n
        p += first * h * mob[:, None]
        hit, n, _ = surf.query(p)
        p[move] = hit[move]
    return p


def ease_corners(p, f, limit=6.0, mincos=0.46):
    """Trade subpixel fit for valid quads near a furrow or joint.
    Spread the displacement outside the peak to preserve the adjacent fan."""
    _, avg = connections(f, len(p))
    p = p.copy()
    for _ in range(28):
        q = p[f]
        s = np.roll(q, -1, axis=1) - q
        cs = np.cross(s, np.roll(s, -1, axis=1))
        face = unit(cs.mean(1))
        tilt = (unit(cs) * face[:, None]).sum(-1).min(1)
        lengths = np.linalg.norm(s, axis=-1)
        ratio = lengths.max(1) / np.maximum(1e-10, lengths.min(1))
        # Detect very obtuse planar corners too.
        ang = (unit(s) * unit(np.roll(s, -1, axis=1))).sum(-1).max(1)
        risk = np.maximum.reduce([(mincos - tilt) * 2.0, (ratio / limit - 1) * 2.0, (ang - 0.945) * 9.0])
        if np.max(risk) <= 0.001:
            break
        w = np.zeros(len(p))
        np.maximum.at(w, f.ravel(), np.repeat(np.clip(risk * 2.0, 0, 1), 4))
        w = np.maximum(w, 0.68 * (avg @ w))
        p += 0.415 * w[:, None] * (avg @ p - p)
    return p
