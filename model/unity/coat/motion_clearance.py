"""Cull shafts that emerge through a moving fold or any rigid insert."""

import ctypes as c
import os
from pathlib import Path
import subprocess

import numpy as np


BINDING = np.dtype([("id", "<i4", 4), ("weight", "<f4", 4), ("moment", "<f4", (3, 3))])


def sweep(folder, pose, faces, ids, weights, data, knots, poses):
    src = Path(__file__).with_name("clearance.cpp")
    path = Path(folder) / "coat-motion.so"
    subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-shared", "-fPIC", "-O3",
                    "-ffp-contract=off", "-pthread", src, "-o", path], check=True)
    lib = c.CDLL(str(path.resolve()))
    p, i = c.c_void_p, c.c_int
    lib.sweep.argtypes = p, p, i, p, i, i, p, p, i, p, i, p
    lib.sweep.restype = None
    if poses.ndim != 4 or poses.shape[1:] != (87, 4, 4) or not len(poses) or not np.isfinite(poses).all():
        raise ValueError("Expected a nonempty set of finite sculpt-space palettes")
    # Many authored holds are exactly identical. Test each distinct
    # palette once, without rounding or interpolating across any pose.
    frames = np.ascontiguousarray(poses, "f4").reshape(len(poses), -1)
    _, unique = np.unique(frames.view(f"V{frames.strides[0]}"), return_index=True)
    frames = frames[np.sort(unique)]
    v, triangles = [], []
    offset = 0
    for name in ("body", "Eye.L", "Eye.R", "Nose"):
        v.append(pose[name])
        triangles.append(faces[name]+offset)
        offset += len(pose[name])
    v = np.ascontiguousarray(np.vstack(v), "f8")
    f = np.ascontiguousarray(np.vstack(triangles), "i4")
    vertices = np.zeros(len(v), BINDING)
    vertices["id"][:,0] = 13
    vertices["weight"][:,0] = 1.
    vertices["id"][:len(ids)] = ids
    vertices["weight"][:len(ids)] = weights
    locks = np.empty(len(data), BINDING)
    locks["id"] = data["joints"]
    locks["weight"][:,1:] = data["weight"]
    locks["weight"][:,0] = 1. - data["weight"].sum(1)
    locks["moment"] = data["moment"].astype("f4") / 262144.
    blocked = np.zeros(len(data), "u1")
    pts = np.ascontiguousarray(knots, "f8")
    if (pts.shape != (len(data),4,3) or v.shape != (len(v),3) or f.shape != (len(f),3)
            or not len(f) or f.min() < 0 or f.max() >= len(v)
            or not (np.isfinite(pts).all() and np.isfinite(v).all())
            or min(ids.min(), locks["id"].min()) < 0 or max(ids.max(), locks["id"].max()) >= 87):
        raise ValueError("Incompatible coat sweep geometry")
    lib.sweep(v.ctypes.data, vertices.ctypes.data, len(v), f.ctypes.data, len(f), len(faces["body"]),
              pts.ctypes.data, locks.ctypes.data, len(data), frames.ctypes.data, len(frames), blocked.ctypes.data)
    return blocked.astype(bool)
