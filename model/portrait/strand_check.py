"""Closed-mesh intersections for world-space strand polylines and cubics.

Compiles the native helper alongside the pose BVH. Keep all mesh vertices
fixed for the lifetime of each Solid, and call it from one worker at a time.
"""

import ctypes as c
import os
import subprocess
from pathlib import Path

import numpy as np


def library(path):
    src = Path(__file__).with_name("strand_intervals.cpp")
    subprocess.run(
        [
            os.environ.get("CXX", "c++"),
            "-std=c++17",
            "-shared",
            "-fPIC",
            "-O3",
            "-ffp-contract=off",
            src,
            "-o",
            path,
        ],
        check=True,
    )
    lib = c.CDLL(str(path.resolve()))
    integer = c.POINTER(c.c_int)
    lib.strand_solid.argtypes = c.c_void_p, c.c_void_p, c.c_int
    lib.strand_solid.restype = c.c_void_p
    lib.strand_free.argtypes = (c.c_void_p,)
    lib.strand_free.restype = None
    lib.strand_scan.argtypes = c.c_void_p, c.c_void_p, c.c_int, c.c_int, integer, integer
    lib.strand_scan.restype = c.POINTER(c.c_double)
    lib.strand_cubic.argtypes = lib.strand_scan.argtypes
    lib.strand_cubic.restype = lib.strand_scan.restype
    return lib


class Solid:
    def __init__(self, lib, vertices, faces):
        v = self.vertices = np.ascontiguousarray(vertices, "f8")
        f = np.asarray(faces)
        if (
            v.ndim != 2
            or v.shape[1] != 3
            or not np.isfinite(v).all()
            or f.ndim != 2
            or not len(f)
            or f.shape[1] != 3
            or f.dtype.kind not in "iu"
            or f.min() < 0
            or f.max() >= len(v)
        ):
            raise ValueError("Invalid triangle mesh")
        f = np.ascontiguousarray(f, "i4")
        i = f.ravel().astype("i8")
        j = np.roll(f, 1, axis=1).ravel()
        edges = np.sort(len(v) * i + j)
        a, b, d = v[f].transpose(1, 0, 2)
        n = np.cross(b - a, d - a)
        if (
            np.any(edges[1:] == edges[:-1])
            or not np.array_equal(edges, np.sort(i + len(v) * j.astype("i8")))
            or np.any(np.linalg.norm(n, axis=1) == 0)
            or np.sum(n * a) <= 0
        ):
            raise ValueError("Require closed, outward oriented triangles")
        self.lib = lib
        self.handle = lib.strand_solid(v.ctypes.data, f.ctypes.data, len(f))

    def __del__(self):
        if getattr(self, "handle", None):
            self.lib.strand_free(self.handle)

    def intervals(self, points):
        """Return interval rows and a count of ambiguous or tangent contacts.

        Each row stores strand index, start, end, entry face, exit face.
        The parameter counts control edges plus a linear fraction of one
        edge. A face of -1 means the curve already started or ended inside.
        A zero-length interval is contact only. Rows follow strand order.
        """
        return self._scan(self.lib.strand_scan, points)

    def cubic(self, points):
        """Same result as intervals, for uniform Catmull-Rom with repeated ends.

        Parameters are original knot indices plus the cubic edge parameter.
        Bisection isolates triangle-plane crossings on monotone intervals.
        """
        return self._scan(self.lib.strand_cubic, points)

    def _scan(self, scan, points):
        p = np.ascontiguousarray(points, "f8")
        if p.ndim != 3 or p.shape[2] != 3 or p.shape[1] < 2 or not np.isfinite(p).all():
            raise ValueError("Invalid strand points")
        count, uncertain = c.c_int(), c.c_int()
        ptr = scan(self.handle, p.ctypes.data, len(p), p.shape[1], c.byref(count), c.byref(uncertain))
        if not count.value:
            return np.empty((0, 5)), uncertain.value
        return np.ctypeslib.as_array(ptr, shape=(count.value, 5)).copy(), uncertain.value


def values(collection, field, width=1, dtype="f4"):
    result = np.empty((len(collection), width), dtype)
    collection.foreach_get(field, result.ravel())
    return result if width > 1 else result.ravel()


def scene_data(scene, lib):
    objects = {ob.name: ob for ob in scene.objects if not ob.hide_render}
    (body,) = [name for name in objects if name.endswith("fitted body")]
    parts = {}
    for name in (body, "Eye.L", "Eye.R", "Nose"):
        ob = objects[name]
        if not ob.matrix_world.is_identity or ob.modifiers:
            raise ValueError("Require the frozen world-space mesh")
        mesh = ob.data
        mesh.calc_loop_triangles()
        f = values(mesh.loop_triangles, "vertices", 3, "i4")
        part = Solid(lib, values(mesh.vertices, "co", 3), f)
        part.labels = [m.name for m in mesh.materials]
        part.material = values(mesh.loop_triangles, "material_index", 1, "i4")
        parts["body" if name == body else name] = part
    return parts


def layers(scene):
    for ob in sorted(scene.objects, key=lambda o: o.name):
        if ob.type != "CURVES" or ob.hide_render:
            continue
        if not ob.matrix_world.is_identity or ob.modifiers:
            raise ValueError("Require frozen world-space hair")
        hair = ob.data
        offsets = values(hair.curve_offset_data, "value", 1, "i4")
        lengths = np.diff(offsets)
        if not len(lengths) or lengths.min() != lengths.max() or lengths.min() < 2:
            raise ValueError("Expect the same number of points on every strand in each layer")
        p = values(hair.position_data, "vector", 3).reshape(len(lengths), -1, 3)
        r = values(hair.attributes["radius"].data, "value").reshape(p.shape[:2])
        yield ob.name, p, r
