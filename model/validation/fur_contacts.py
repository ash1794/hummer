"""Compare tapered hair tubes rooted on disjoint zones of a frozen fitted body.

Run with NumPy, SciPy and Blender. The sibling render.json must identify the
cage digest, frame and root count. Root ownership uses the closest triangle
on the posed surface. The test counts distinct shaft pairs. Visibility,
mesh whiskers and skin penetration need separate checks.

    python fur_contacts.py SCENE.blend BODY.npz RESULT.json --first REGION_A --second REGION_B

Repeat either region flag to aggregate disjoint groups. Use a new report
path. Indices in each example are zero-based layer-local strand and span.
The signed gap measures one witness. Penetration may be deeper elsewhere.
An unresolved bound always returns exit status 2. Overlaps return status 1
with --strict. Use --blender to specify an executable outside PATH.
"""

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def extract(out, body):
    import bpy
    from mathutils.bvhtree import BVHTree

    scene = bpy.context.scene
    file = Path(bpy.data.filepath)
    meta = json.loads((file.parent / "render.json").read_text())
    report = {
        "sha256": digest(file),
        "frame": meta["frame"],
        "bodyHash": meta["inputs"]["body.npz"],
        "sources": [],
    }
    if meta["frame"].get("errors") or report["bodyHash"] != digest(body):
        raise ValueError("Unverified pose or wrong body")
    cage = np.load(body)
    f = cage["f"]
    (mesh,) = [
        o
        for o in scene.objects
        if o.type == "MESH"
        and len(o.data.vertices) == len(cage["v"])
        and len(o.data.polygons) == 2 * len(f)
    ]

    def xyz(o, v):
        if o.animation_data or o.data.animation_data or o.modifiers:
            raise ValueError("Use a frozen scene")
        m = np.array(o.matrix_world)
        if not np.allclose(m[:3, :3].T @ m[:3, :3], np.eye(3), atol=1e-7):
            raise ValueError("Unapplied object scale")
        return v if np.array_equal(m, np.eye(4)) else v @ m[:3, :3].T + m[:3, 3]

    verts = np.empty((len(mesh.data.vertices), 3), "f4")
    mesh.data.vertices.foreach_get("co", verts.ravel())
    v = xyz(mesh, verts)
    indices = np.empty(len(mesh.data.loops), np.int32)
    mesh.data.loops.foreach_get("vertex_index", indices)
    t = indices.reshape(2 * len(f), 3)
    match = t.reshape(-1, 6, 1) == f[:, None, :]
    if not (match.any(-1).all() and match.any(1).all()):
        raise ValueError("Face order differs from the cage")
    tree = BVHTree.FromPolygons(v.tolist(), t.tolist(), all_triangles=True)
    n_total = meta["roots"]
    pos = np.lib.format.open_memmap(
        out / "position.npy", mode="w+", dtype="f8", shape=(n_total, 6, 3)
    )
    rad = np.lib.format.open_memmap(
        out / "radius.npy", mode="w+", dtype="f4", shape=(n_total, 6)
    )
    src = np.empty(n_total, np.int32)
    gap = np.empty(n_total, "f4")
    off = 0
    for o in scene.objects:
        if o.type != "CURVES" or o.hide_render:
            continue
        h = o.data
        n = len(h.curves)
        offsets = np.empty(n + 1, "i4")
        h.curve_offset_data.foreach_get("value", offsets)
        if not (np.diff(offsets) == 6).all():
            raise ValueError("Expected six controls per coat hair")
        v = np.empty((n, 6, 3), "f4")
        h.position_data.foreach_get("vector", v.ravel())
        r = np.empty((n, 6), "f4")
        h.attributes["radius"].data.foreach_get("value", r.ravel())
        v = xyz(o, v)
        if not (np.isfinite(v).all() and np.isfinite(r).all() and (r > 0).all()):
            raise ValueError("Invalid geometry or radius")
        pos[off : off + n] = v
        rad[off : off + n] = r
        for j, q in enumerate(v[:, 0].tolist(), off):
            _, _, src[j], gap[j] = tree.find_nearest(q)
        report["sources"].append([o.name, off, n])
        off += n
    if off != n_total:
        raise ValueError("Missing hairs")
    np.save(out / "tri.npy", src)
    report.update(total=off, maxRootDistance=float(gap.max()))
    (out / "export.json").write_text(json.dumps(report, indent=2))


def cubics(p, j):
    # Uniform Catmull-Rom with repeated end controls, converted to Bezier.

    v = p[j].astype(float)
    m = np.pad(v, ((0, 0), (1, 1), (0, 0)), mode="edge")
    h = (m[:, 2:] - m[:, :-2]) / 6
    return np.stack(
        [v[:, :-1], v[:, :-1] + h[:, :-1], v[:, 1:] - h[:, 1:], v[:, 1:]], axis=2
    )


def boxes(p, r, j):
    q = cubics(p, j)
    w = np.maximum(r[j, :-1], r[j, 1:])[:, :, None]
    return q.min(2) - w, q.max(2) + w


def inside_box(p, r, j, lo, hi, pad=0):
    a, b = boxes(p, r, j)
    return (b >= lo - pad).all(-1) & (a <= hi + pad).all(-1)


def segments(p, r, j):
    a, b = boxes(p, r, j)
    return (
        a.reshape(-1, 3),
        b.reshape(-1, 3),
        np.repeat(j, 5) * 5 + np.tile(np.arange(5), len(j)),
    )


def search(p, r, first, second):
    from scipy.spatial import cKDTree

    # The cubic and straight chord are inside the same Bezier hull. Expand
    # each span by its maximum radius before rejecting disjoint boxes.
    lo, hi = boxes(p, r, first)
    lo, hi = lo.min((0, 1)), hi.max((0, 1))
    chunks = [second[k : k + 20000] for k in range(0, len(second), 20000)]
    j = np.concatenate([t[inside_box(p, r, t, lo, hi).any(-1)] for t in chunks])

    a, b, ix = segments(p, r, first)
    c, d, jx = segments(p, r, j)
    if not len(c):
        return np.empty((0, 2), dtype=np.int64)
    keep = (b >= c.min(0)).all(1) & (a <= d.max(0)).all(1)
    a, b, ix = a[keep], b[keep], ix[keep]
    if not len(a):
        return np.empty((0, 2), dtype=np.int64)
    tree = cKDTree((a + b) / 2)
    width = (b - a).max(0) / 2
    radius = ((d - c) / 2 + width).max(-1) + 1.0e-10
    ans = []
    for k in range(0, len(c), 2000):
        near = tree.query_ball_point(
            (c[k : k + 2000] + d[k : k + 2000]) / 2, radius[k : k + 2000], p=np.inf
        )
        i = np.array([q for row in near for q in row], dtype=int)
        z = k + np.repeat(np.arange(len(near)), [len(row) for row in near])
        mask = (b[i] >= c[z]).all(-1) & (a[i] <= d[z]).all(-1)
        ans.append(np.column_stack([ix[i[mask]], jx[z[mask]]]))
    return np.concatenate(ans)


def dot(x, y):
    return np.einsum("ij,ij->i", x, y)


def norm(x):
    return np.sqrt(dot(x, x))


def closest(a, b, e):
    # Minimise |A(t)-B(u)|^2 - (rA(t)+rB(u)+bound)^2 on [0,1]^2.
    # Test each clamped edge and any interior stationary point.
    x = a[:, 0, :3] - b[:, 0, :3]
    y = a[:, 3, :3] - a[:, 0, :3]
    z = b[:, 0, :3] - b[:, 3, :3]
    r = a[:, 0, 3] + b[:, 0, 3] + e
    s = a[:, 3, 3] - a[:, 0, 3]
    v = b[:, 3, 3] - b[:, 0, 3]
    A = dot(y, y) - s * s
    D = dot(z, z) - v * v
    B = dot(y, z) - s * v
    C = dot(x, y) - r * s
    E = dot(x, z) - r * v
    delta = A * D - B * B
    inv = 1 / np.where(delta > 1e-32, delta, 1.0)
    t = np.clip((B * E - C * D) * inv, 0, 1)
    u = np.clip((C * B - A * E) * inv, 0, 1)
    T = np.stack(
        [
            t,
            t * 0,
            t * 0 + 1,
            np.clip(-C / np.maximum(A, 1e-32), 0, 1),
            np.clip(-(C + B) / np.maximum(A, 1e-32), 0, 1),
            0 * t,
            t * 0,
            t * 0 + 1,
            t * 0 + 1,
        ]
    )
    U = np.stack(
        [
            u,
            np.clip(-E / np.maximum(D, 1e-32), 0, 1),
            np.clip(-(E + B) / np.maximum(D, 1e-32), 0, 1),
            u * 0,
            u * 0 + 1,
            u * 0,
            u * 0 + 1,
            u * 0,
            u * 0 + 1,
        ]
    )
    w = (A * T + 2 * B * U + 2 * C) * T + (D * U + 2 * E) * U + dot(x, x) - r * r
    j = w.argmin(0), np.arange(len(a))
    return T[j], U[j], w[j]


def seg(p, r, i, scale):
    j, k = np.divmod(i, 5)
    ix = np.arange(len(i))
    curve = cubics(p, j)[ix, k]
    w = r[j].astype(float)
    z = np.linspace(0, 1, 4)
    rad = scale * ((1 - z) * w[ix, k, None] + z * w[ix, k + 1, None])
    return np.concatenate([curve, rad[:, :, None]], axis=2)


def error(q):
    # Same-parameter distance between cubic and chord is bounded by its
    # degree-elevated difference control hull.
    a, b, c, d = q[:, :, :3].transpose(1, 0, 2)
    return np.maximum(norm(b - (2 * a + d) / 3), norm(c - (a + 2 * d) / 3))


def evalcurve(q, t):
    t = t[:, None]
    h = 1 - t
    return (
        q[:, 0] * h**3
        + 3 * h * h * t * q[:, 1]
        + 3 * h * t * t * q[:, 2]
        + q[:, 3] * t**3
    )


def split(q):
    a, b, c, d = q.transpose(1, 0, 2)
    h = (a + b) / 2
    k = (b + c) / 2
    l = (c + d) / 2
    m = (h + k) / 2
    n = (k + l) / 2
    o = (m + n) / 2
    return np.concatenate(
        (np.stack((a, h, m, o), axis=1), np.stack((o, n, l, d), axis=1))
    )


def run(a, b, cubic=True):
    # Bounds use maximum chord errors for each pair. Verify every claimed
    # hit on the actual curves. Bisect the less flat curve until resolved.

    ids = np.arange(len(a))
    wins = []
    lo = np.zeros((len(ids), 2))
    size = np.ones_like(lo)
    for _ in range(35):
        if not len(ids):
            break
        error_a = error(a)
        error_b = error(b)
        t, u, w = closest(a, b, 0.0)
        if cubic:
            x = evalcurve(a, t)
            y = evalcurve(b, u)
            plausible = closest(a, b, error_a + error_b)[2] <= 1.0e-16
        else:
            x = a[:, 0] + t[:, None] * (a[:, -1] - a[:, 0])
            y = b[:, 0] + u[:, None] * (b[:, -1] - b[:, 0])
            plausible = w <= 1.0e-16
        distance = norm(x[:, :3] - y[:, :3])
        gap = distance - x[:, 3] - y[:, 3]
        sure = gap < -1.0e-12
        param = lo + size * np.c_[t, u]
        if sure.any():
            wins.append(np.c_[ids, param, gap, distance, x, y][sure])
        retry = plausible & ~sure & ~np.isin(ids, ids[sure])
        # Exact tangencies can make subdivision unbounded. Stop with
        # unresolved bounds rather than a false clearance certificate.
        if (
            not cubic
            or retry.sum() > 100000
            or (retry.any() and np.max((error_a + error_b)[retry]) < 1.0e-14)
        ):
            ids = ids[retry]
            break
        i = np.flatnonzero(retry)
        R = error_b[i] > error_a[i]
        aa = a[i]
        bb = b[i]
        a = np.concatenate([aa, aa])
        b = np.concatenate([bb, bb])
        a[np.tile(~R, 2)] = split(aa[~R])
        b[np.tile(R, 2)] = split(bb[R])
        size = size[i]
        size[np.arange(len(i)), R.astype(int)] *= 0.5
        lo = lo[i]
        high = lo.copy()
        high[np.arange(len(i)), R.astype(int)] += size[np.arange(len(i)), R.astype(int)]
        lo = np.concatenate([lo, high])
        size = np.tile(size, (2, 1))
        ids = np.tile(ids[i], 2)
    data = np.concatenate(wins) if wins else np.zeros((0, 13))
    return data, np.unique(ids)


def audit(out, body, first, second):
    meta = json.loads((out / "export.json").read_text())
    if digest(body) != meta["bodyHash"]:
        raise ValueError("Changed cage")
    zones = np.load(body)["z"]
    labels, codes = np.unique(zones, return_inverse=True)
    codes = codes[np.load(out / "tri.npy") // 2]
    if set(first) & set(second):
        raise ValueError("Regions must be disjoint")

    def lookup(names):
        groups = [list(labels).index(name) for name in names]
        ids = np.flatnonzero(np.isin(codes, groups))
        if not len(ids):
            raise ValueError("Empty hair region")
        return ids

    a_ids = lookup(first)
    b_ids = lookup(second)
    p = np.load(out / "position.npy", mmap_mode="r")
    r = np.load(out / "radius.npy", mmap_mode="r")
    rows = search(p, r, a_ids, b_ids)
    meta.update(
        first=first,
        second=second,
        selected=[len(a_ids), len(b_ids)],
        candidateSpans=len(rows),
    )

    def address(s):
        for layer, off, count in meta["sources"]:
            if off <= s // 5 < off + count:
                return [layer, int(s // 5 - off), int(s % 5)]

    for label, scale, cubic in [
        ("lines", 1.0, False),
        ("cubic", 1.0, True),
        ("half", 0.5, True),
    ]:
        marks = []
        bounds = []
        for off in range(0, len(rows), 20000):
            part = rows[off : off + 20000]
            a, b = [seg(p, r, k, scale) for k in part.T]
            w, bound = run(a, b, cubic)
            w[:, 0] += off
            marks.append(w)
            bounds.append(bound + off)
        w = np.concatenate(marks) if marks else np.zeros((0, 13))
        w = w[np.argsort(w[:, 3])]
        ix = np.unique(w[:, 0], return_index=True)[1]
        w = w[np.sort(ix)]
        pairs = rows[w[:, 0].astype(int)] // 5
        unclassified = sum(map(len, bounds))
        result = {
            "pairs": len(np.unique(pairs, axis=0)),
            "spans": len(w),
            "firstHairs": len(np.unique(pairs[:, 0])),
            "secondHairs": len(np.unique(pairs[:, 1])),
            "unresolved": unclassified,
            "radiusScale": scale,
        }
        if len(w):
            best = w[0]
            result["example"] = {
                "segments": [address(s) for s in rows[int(best[0])]],
                "params": best[1:3].tolist(),
                "gap": float(best[3]),
                "distance": float(best[4]),
                "centersAndRadii": best[5:].reshape(2, 4).tolist(),
            }
        meta[label] = result
    return meta


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("blend", type=Path)
    ap.add_argument("body", type=Path)
    ap.add_argument("report", type=Path)
    ap.add_argument("--blender", default="blender")
    ap.add_argument("--first", action="append", required=True)
    ap.add_argument("--second", action="append", required=True)
    ap.add_argument(
        "--strict", action="store_true", help="Fail if either path overlaps"
    )
    args = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            [
                args.blender,
                "--background",
                "--factory-startup",
                "--disable-autoexec",
                "-noaudio",
                str(args.blend.resolve()),
                "--python-exit-code",
                "1",
                "-P",
                str(Path(__file__).resolve()),
                "--",
                "extract",
                tmp,
                str(args.body.resolve()),
            ],
            check=True,
        )
        data = audit(Path(tmp), args.body, args.first, args.second)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    with args.report.open("x") as out:
        json.dump(data, out, indent=2)
    for mode in ["lines", "cubic", "half"]:
        print(
            mode, data[mode]["pairs"], "pairs", data[mode]["unresolved"], "unresolved"
        )
    if any(data[k]["unresolved"] for k in ["lines", "cubic", "half"]):
        return 2
    if args.strict and (data["lines"]["pairs"] or data["cubic"]["pairs"]):
        return 1
    return 0


if __name__ == "__main__":
    if "--" in sys.argv and sys.argv[sys.argv.index("--") + 1 :][:1] == ["extract"]:
        extract(*map(Path, sys.argv[sys.argv.index("--") + 2 :]))
    else:
        raise SystemExit(main())
