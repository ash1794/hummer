"""Cut the quad cage along named deformation loops without splitting positions."""

from collections import defaultdict
from heapq import heappop, heappush

import numpy as np


def edge(a, b):
    return (a, b) if a < b else (b, a)


class Pattern:
    def __init__(self, body):
        self.v = body["v"]
        self.n = body["n"]
        self.q = body["f"]
        self.z = body["z"].astype("U32")
        self.members = {k[2:]: set(body[k].tolist()) for k in body.files if k.startswith("g.")}
        self.cuts = set()
        self.adj = defaultdict(list)
        for i, (a, b, c, d) in enumerate(self.q.tolist()):
            for x, y in ((a, b), (b, c), (c, d), (d, a)):
                self.adj[edge(x, y)].append(i)
        if any(len(faces) != 2 for faces in self.adj.values()):
            raise ValueError("Expected two faces at every cage edge")
        self.regions = defaultdict(list)
        self.borders = defaultdict(set)

    def follow(self, label):
        ids = self.members[label]
        es = [e for e in self.adj if e[0] in ids and e[1] in ids]
        if not es:
            raise ValueError(f"No edges in {label}")
        self.cuts.update(es)
        return es

    def slit(self, label, start, end, penalty=None):
        """Minimum cost path, with higher cost given to exposed surfaces."""
        graph = defaultdict(list)
        edges = self.regions[label]
        a, b = np.array(edges).T
        costs = np.linalg.norm(self.v[b] - self.v[a], axis=1)
        if penalty is not None:
            costs *= 1 + 0.5 * (penalty[a] + penalty[b])
        for (a, b), cost in zip(edges, costs.tolist()):
            graph[a].append((cost, b))
            graph[b].append((cost, a))
        queue = []
        distance = {}
        for i in sorted(start):
            heappush(queue, (0, i))
            distance[i] = 0
        prev = {}
        while queue:
            c, p = heappop(queue)
            if p in end:
                while p in prev:
                    self.cuts.add(edge(p, prev[p]))
                    p = prev[p]
                return
            if c != distance[p]:
                continue
            for step, j in graph[p]:
                if c + step < distance.get(j, float("inf")):
                    distance[j] = c + step
                    prev[j] = p
                    heappush(queue, (c + step, j))
        raise ValueError(f"No path across {label}")

    def ear(self, side):
        label = "Pinna." + side
        ridge = self.follow("Auricle rim." + side)
        # Two meridians begin at the attachment and finish just below the apex.
        val, count = np.unique(ridge, return_counts=True)
        ends = val[count == 1]
        root_a, root_b, tip_a, tip_b = ends[np.argsort(self.v[ends, 2])].tolist()
        border = self.borders[label, "Head"] | self.borders[label, "Spine and neck"]
        for a in (root_a, root_b):
            self.slit(label, {a}, border)
        self.slit(label, {tip_a}, {tip_b})

    def mark(self):
        # Join the forehead, both lids and mouth all the way to the nape.
        z = self.z
        head = np.isin(self.q, list(self.members["Skull"] | self.members["Face"])).any(1)
        z[(z == "Spine and neck") & head] = "Head"
        z[np.isin(z, ["Forehead and bridge", "Eyelid.L", "Eyelid.R", "Muzzle and mouth"])] = "Head"
        # Steep webs can wrap back across the next toe when cut at mean height.
        # Continue the sole over the last forward-facing quad at a tall step.
        points = self.v[self.q]
        heights = np.sort(points[:, :, 2], axis=1)
        face = np.cross(points[:, 2] - points[:, 0], points[:, 3] - points[:, 1])
        forward = face[:, 1] < -0.55 * np.linalg.norm(face, axis=1)
        web = forward & (heights[:, 1] < 0.158) & (heights[:, 2] - heights[:, 1] > 0.040)
        for side in ("L", "R"):
            for end in ("Front", "Rear"):
                low = points[:, :, 2].mean(1) < (0.164 if end == "Front" else 0.16)
                if end == "Front":
                    low |= web
                sole = (z == f"{end} paw.{side}") & low
                z[sole] = f"{end} sole.{side}"
        for e, (i, j) in self.adj.items():
            a, b = z[i], z[j]
            self.regions[a].append(e)
            if a != b:
                self.cuts.add(e)
                self.regions[b].append(e)
                self.borders[a, b].update(e)
                self.borders[b, a].update(e)

        trunk = "Spine and neck"
        x, y, _h = self.v.T
        nx, ny, nz = self.n.T
        self.slit(
            trunk,
            self.borders[trunk, "Head"],
            self.borders[trunk, "Tail"],
            50 * x * x + 15 * np.maximum(nz, 0),
        )
        self.follow("Caudal section 37")
        self.slit(
            "Tail",
            self.borders["Tail", trunk],
            self.members["Caudal section 37"],
            4 * (1 + nz) + 2 * ny,
        )
        for side, sign in (("L", 1), ("R", -1)):
            self.ear(side)
            self.follow("Lid." + side)
            self.follow("Basin." + side)
            self.slit("Head", self.members["Lid." + side], self.members["Basin." + side], 5 * (1 + nz))
            for leg, end in (("Foreleg", "Front"), ("Hindleg", "Rear")):
                limb = f"{leg}.{side}"
                paw = f"{end} paw.{side}"
                sole = f"{end} sole.{side}"
                rim = self.borders[limb, paw]
                inner = min(rim, key=lambda i: sign * x[i] - 0.25 * y[i])
                hidden = 6 * (1 + sign * nx) + 1 - ny
                self.slit(limb, self.borders[limb, trunk], {inner}, hidden)
                self.slit(paw, {inner}, self.borders[paw, sole], hidden)
        return self.cuts

    def islands(self):
        graph = defaultdict(list)
        for e, (i, j) in self.adj.items():
            if e not in self.cuts:
                graph[i].append(j)
                graph[j].append(i)
        islands = np.full(len(self.q), -1, dtype="i4")
        idx = 0
        for i in range(len(self.q)):
            if islands[i] >= 0:
                continue
            todo = [i]
            islands[i] = idx
            while todo:
                for j in graph[todo.pop()]:
                    if islands[j] == -1:
                        islands[j] = idx
                        todo.append(j)
            idx += 1
        return islands


def triangles(q):
    return q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3).astype("i4")


def align_charts(uv, islands, size=4096):
    """Align thin triangles to 4K texel centers with a rigid subpixel shift of the island."""
    pixels = uv.astype("f8") * size
    edge = np.roll(pixels, -1, axis=1) - pixels
    ax, ay = edge[:, 0].T
    bx, by = edge[:, 1].T
    radius = (ax * by - ay * bx) / np.maximum(1e-16, np.linalg.norm(edge, axis=2).sum(1))
    # An incircle wider than the square grid's covering radius always contains a center.
    thin = radius < 0.71
    steps = sorted(
        ((x, y) for x in range(-8, 9) for y in range(-8, 9)), key=lambda t: t[0] ** 2 + t[1] ** 2
    )
    for k in np.unique(islands[thin]):
        selected = islands == k
        coords = pixels[selected & thin]
        lo = np.floor(coords.min(1)).astype(int)
        extent = np.floor(coords.max(1)).astype(int) - lo + 1
        count = extent.prod(1)
        ids = np.repeat(np.arange(len(coords)), count)
        dy, dx = np.divmod(
            np.arange(len(ids)) - np.repeat(np.cumsum(count) - count, count), extent[ids, 0]
        )
        points = np.column_stack((dx, dy)) + lo[ids] + 0.5
        bounds = pixels[selected].reshape(-1, 2)
        lo, hi = bounds.min(0), bounds.max(0)
        border = int(size * 0.003)
        best = len(coords) + 1
        delta = np.zeros(2)
        for step in steps:
            shift = np.asarray(step) / 16
            if (lo + shift < border).any() or (hi + shift > size - border).any():
                continue
            # Reproduce float32 storage when scoring candidate offsets.
            corners = (coords + shift).astype("f4").astype("f8")[ids]
            a, b = (corners - points[:, None, :]).transpose(2, 0, 1)
            hits = (a * np.roll(b, -1, axis=1) - b * np.roll(a, -1, axis=1) > 0).all(1)
            missed = len(coords) - np.count_nonzero(np.bincount(ids[hits]))
            if missed < best:
                best = missed
                delta = shift
            if not missed:
                break
        if delta.any():
            uv[selected] += delta / size
