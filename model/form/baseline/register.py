"""Extract the solid surfaces of the Unity pose and register rigidly for review.
Usage by the comparison studio only. No modification to released content."""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial.transform import Rotation

out = Path(sys.argv[1])


def part(key):
    with (out / (key + ".bin")).open("rb") as fp:
        n, ni = map(int, np.fromfile(fp, "<i4", 2))

        def arr(k):
            return np.fromfile(fp, "<f4", n * k).reshape(n, k)

        pts = arr(3)
        norm = arr(3)
        uv = np.stack([arr(4) for i in range(4)], axis=0)
        color = arr(3)
        tris = np.fromfile(fp, "<i4", ni).reshape(-1, 3)
        assert fp.read(1) == b""
        return pts, norm, uv, color, tris


raw = (out / "landmarks.txt").read_text().splitlines()


def points(key):
    return np.array([[float(i) for i in l.split("|")[1:]] for l in raw if l.startswith(key + "|")])


def params(key):
    return np.array(
        [
            float(i)
            for i in next(l for l in raw if l.startswith("detail." + key + "|"))
            .split("(")[1][:-1]
            .split(",")
        ]
    )


def select(key):
    v, n, u, _c, f = part(key)
    # Body cards have a surface value greater or equal to one. In the second
    # stream the first tail ring is a single 57 x 22 connected strip. Keep it
    # but discard the tiny disjoint fibre islands and whisker splines.
    a = u[0, :, 3]
    if key == "body":
        keep = a < 0.94
    else:
        g = csr_matrix((np.ones(f.size), (f.flatten(), f[:, [1, 2, 0]].flatten())), shape=(len(v), len(v)))
        _, lab = connected_components(g, directed=False)
        core = (np.bincount(lab)[lab] == 57 * 22) & np.isclose(a, 1.22)
        assert core.sum() == 57 * 22
        keep = (a < 0.9) | core
        assert params("_Whiskers")[3] == 0 and params("_Lift")[0] == 1.0
    f = f[keep[f].all(1)]
    # Several double-sided details reverse winding. Keep Unity's original
    # normals. Convert the left-handed view to a right-handed authoring view.
    disagree = np.sum(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * n[f].mean(1), axis=1) < 0
    f[disagree] = f[disagree, ::-1]
    ids = np.unique(f)
    q0 = u[0, ids]
    return v[ids], n[ids], q0, np.searchsorted(ids, f)


body, bn, bu, bf = select("body")
detail, dn, du, df = select("detail")
eyes = points("Eye")[:, :3]
q = points("Head")[0, 3:]
R = Rotation.from_quat(q).inv().as_matrix().T
# Orient so +screen X is camera-right with the snout pointing toward -Y.
B = np.array([[-1, 0, 0], [0, 0, 1], [0, -1, 0.0]])
H = R @ B
faceOrigin = eyes.mean(0)
facialScale = 1.0 / np.linalg.norm(eyes[0] - eyes[1])
# The front of each eye is slightly ahead of its joint.
headOffset = np.array([0, -3.122, 9.5])
floor = body[:, 1].min()
back = body[(body[:, 2] > -0.085) & (body[:, 2] < -0.042), 1].max() - floor
fore = points("Paw")[-2:, :3].mean(0)
baseOrigin = np.array([fore[0], floor, fore[2]])
bodyScale = 8.304 / back
datum = {
    "back_world": float(back),
    "eye_span_world": 1.0 / facialScale,
    "face_scale": facialScale,
    "body_scale": float(bodyScale),
    "aligned_back": 8.304,
    "face_rotation": H.tolist(),
    "face_origin": faceOrigin.tolist(),
    "body_origin": baseOrigin.tolist(),
}
print("REFERENCE", json.dumps(datum))
data = {}
for name, verts, normals, uv, faces in (("body", body, bn, bu, bf), ("features", detail, dn, du, df)):
    print(name, len(verts), len(faces))
    data[name + "_face"] = ((verts - faceOrigin) @ H * facialScale + headOffset).astype("f4")
    data[name + "_wall"] = ((verts - baseOrigin) @ B * bodyScale).astype("f4")
    data[name + "_normal_face"] = (normals @ H).astype("f4")
    data[name + "_normal_wall"] = (normals @ B).astype("f4")
    data[name + "_tris"] = faces[:, ::-1].astype("i4")
    mark = np.zeros(len(faces), "i4")
    if name == "features":
        faceUV = uv[faces].mean(1)
        tag = faceUV[:, 3]
        x, y = faceUV[:, :2].T
        gaze = params("_Gaze")
        # Apply the original source eye frame and gaze. A matte two-tone
        # inlay replaces the game shader on both portrait variants.
        s = x + np.where(tag < -3.5, -1.0, 1.0) * gaze[2] - gaze[0]
        t = y + 0.0032 - gaze[1]
        iris = (tag < -2.5) & ((21.1 * s) ** 2 + (22.75 * t) ** 2 < 1.0)
        mark[iris] = 1
        mark[iris & ((s / 0.024) ** 2 + ((t + 0.001) / 0.027) ** 2 < 1.0)] = 2
    data[name + "_material"] = mark
    print("bounds", data[name + "_wall"].min(0).round(2), data[name + "_wall"].max(0).round(2))
np.savez(out / "release.npz", **data)
(out / "reference.json").write_text(json.dumps(datum, indent=2))
