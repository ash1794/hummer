"""BVH projection onto a dense master. Coordinates use the Blender world frame."""

import ctypes as ct
import hashlib
import os
import subprocess
import tempfile
from pathlib import Path

import numpy as np

_api = None


def compile_library(directory):
    """Compile the local C++ helper into the specified scratch directory."""
    global _api
    folder = Path(directory).resolve()
    folder.mkdir(exist_ok=True, parents=True)
    src = Path(__file__).with_name("spatial.cpp")
    lib = folder / ("spatial-" + hashlib.sha256(src.read_bytes()).hexdigest()[:16] + ".so")
    if not lib.exists():
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            build = Path(tmp) / lib.name
            subprocess.run(
                [
                    os.environ.get("CXX", "c++"),
                    "-std=c++17",
                    "-O3",
                    "-pthread",
                    "-fPIC",
                    "-shared",
                    "-o",
                    str(build),
                    str(src),
                ],
                check=True,
            )
            build.replace(lib)
    api = ct.CDLL(str(lib))
    ptr = ct.c_void_p
    integer = ct.c_int
    api.construct.argtypes = [integer, ptr, ptr, integer, ptr]
    api.construct.restype = ptr
    api.batch.argtypes = [ptr, integer, ptr, ptr, ptr, ptr, ptr, ptr, integer, ptr, ptr]
    api.batch.restype = None
    api.release.argtypes = [ptr]
    api.release.restype = None
    _api = api


def addr(a):
    return a.ctypes.data_as(ct.c_void_p)


def triangles(f):
    if f.ndim != 2 or f.shape[1] not in (3, 4) or not len(f) or f.dtype.kind not in "iu":
        raise ValueError("Expected an array of triangles or quads.")
    if f.shape[1] == 4:
        return f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    return f


class Surface:
    def __init__(self, path=None, v=None, f=None, n=None):
        if _api is None:
            raise RuntimeError("Call compile_library(directory) first.")
        self.api = _api
        if path is not None:
            with np.load(path) as d:
                v, n, f = d["v"], d["n"], d["f"]
        if (
            v.ndim != 2
            or v.shape[1] != 3
            or v.shape != n.shape
            or not np.isfinite(v).all()
            or not np.isfinite(n).all()
        ):
            raise ValueError("Invalid vertex positions or normals")
        f = triangles(f)
        if f.min() < 0 or f.max() >= len(v):
            raise ValueError("Out-of-range vertex index")
        self.v = np.ascontiguousarray(v, dtype="f4")
        self.f = np.ascontiguousarray(f, dtype="i4")
        self.n = np.ascontiguousarray(n, dtype="f4")
        self.tree = self.api.construct(len(v), addr(self.v), addr(self.n), len(f), addr(self.f))

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()

    def query(self, p, dir=(0.0, 0.0, 0.0), w=0.0, ray=False, coordinates=False):
        """Return positions, normals and squared distances or forward ray parameters.

        A positive w adds w * (1 - dot(normal, dir)) to the distance cost.
        coordinates=True also returns triangle IDs and barycentric coordinates.
        A missed ray reports cost 1e30 and triangle ID -1.
        """
        if not self.tree:
            raise RuntimeError("Closed BVH")
        p = np.ascontiguousarray(p, dtype="f4").reshape(-1, 3)
        N = np.ascontiguousarray(np.broadcast_to(dir, p.shape), dtype="f4")
        W = np.ascontiguousarray(np.broadcast_to(w, (len(p),)), dtype="f4")
        a, b = np.empty_like(p), np.empty_like(p)
        c = np.empty(len(p), "f4")
        ids = np.empty(len(p), "i4") if coordinates else None
        uv = np.empty_like(p) if coordinates else None
        self.api.batch(
            self.tree,
            len(p),
            addr(p),
            addr(N),
            addr(W),
            addr(a),
            addr(b),
            addr(c),
            int(ray),
            addr(ids) if coordinates else None,
            addr(uv) if coordinates else None,
        )
        if coordinates:
            return a, b, c, ids, uv
        return a.astype(float), b.astype(float), c.astype(float)

    def close(self):
        if self.tree:
            self.api.release(self.tree)
            self.tree = None
