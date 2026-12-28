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
        for side in ("L", "R"):
            for end in ("Front", "Rear"):
                sole = (z == f"{end} paw.{side}") & (
                    self.v[self.q, 2].mean(1) < (0.164 if end == "Front" else 0.16)
                )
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
