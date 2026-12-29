"""Blink regression with Python 3.11+, NumPy, and a C++17 compiler.

Run the synthetic controls from any checkout containing model/posing.
Supply the frozen quad directories for the complete character regression.

    python3 -B model/portrait/test_features.py
    python3 -B model/portrait/test_features.py --cage /path/to/quads-07 --cage /path/to/high06-eyes

Each external directory contains body.npz, Eye.L.npz, Eye.R.npz, Nose.npz
and headscale. All fixtures are read only. Use CXX to select the compiler.
"""
import argparse
import ctypes
import importlib.util
from math import comb
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import numpy as np

if __package__:
    from . import runtime_features as features
else:
    import runtime_features as features


HERE = Path(__file__).resolve().parent
POSING = HERE.parent / 'posing'
CAGES = []


def setUpModule():
    global verify, library
    spec = importlib.util.spec_from_file_location('pose_verify', POSING / 'verify.py')
    verify = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(verify)
    temp = TemporaryDirectory()
    unittest.addModuleCleanup(temp.cleanup)
    library = Path(temp.name) / 'blink.so'
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O3', '-ffp-contract=off',
                    '-fPIC', '-shared', '-I', POSING, HERE / 'blink_sweep.cpp', '-o', library],
                   check=True)


class Sweep:
    """The pose auditor handles static contact. The extension bounds subframes."""

    def __init__(self, points, triangles):
        self.static = verify.Contacts(library, points, triangles)
        vec = np.ctypeslib.ndpointer(np.float64, ndim=2, flags='C_CONTIGUOUS')
        self.run = self.static.lib.blink_sweep
        self.run.argtypes = (ctypes.c_void_p, vec, vec, ctypes.POINTER(ctypes.c_int))
        self.run.restype = ctypes.c_int

    def unresolved(self, start, end):
        pair = (ctypes.c_int * 2)(-1, -1)
        for p in (start, end):
            if p.shape != self.static.shape or not np.isfinite(p).all():
                raise ValueError('Invalid blink coordinates')
        count = self.run(self.static.tree, np.ascontiguousarray(start, dtype=float),
                         np.ascontiguousarray(end, dtype=float), pair)
        return count, tuple(pair)


def _dot(a, b):
    return np.einsum('...i,...i->...', a, b)


def _lower(controls, depth=8):
    """Bound each Bernstein polynomial, bisecting only uncertain intervals."""
    low = controls.min(axis=-1)
    if np.all(low > 0) or depth == 0:
        return low.min()
    c = controls[low <= 0]
    left, right = [c[:, 0]], [c[:, -1]]
    while c.shape[1] > 1:
        c = .5 * (c[:, 1:] + c[:, :-1])
        left.append(c[:, 0])
        right.append(c[:, -1])
    return min(low[low > 0].min(initial=np.inf),
               _lower(np.stack(left, axis=1), depth-1),
               _lower(np.stack(right[::-1], axis=1), depth-1))


def interval_bounds(start, end, quads, lengths, normals, end_normals=None):
    """Check every linear blend for edge stretch, corner turns and folds."""
    a, b = start[quads], end[quads]
    e = np.roll(a, -1, axis=1) - a
    u = np.roll(b, -1, axis=1) - b
    delta = u - e
    t = np.clip(-_dot(delta, e) / np.maximum(1.e-20, _dot(delta, delta)), 0., 1.)
    short = (np.linalg.norm(e + t[..., None]*delta, axis=-1) / lengths).min()
    long = (np.sqrt(np.maximum(_dot(e, e), _dot(u, u))) / lengths).max()

    # Each corner normal is quadratic in time. Its dot product with the
    # bind normal is quadratic and with the moving quad mean is quartic.
    g, w = np.roll(e, -1, axis=1), np.roll(u, -1, axis=1)
    n = (np.cross(e, g), .5*(np.cross(e, w) + np.cross(u, g)), np.cross(u, w))
    if end_normals is None:
        turn = np.stack([_dot(x, normals) for x in n], axis=-1)
    else:
        # A linearly blended skin transports the reference normal with
        # a linear matrix field. Dotting the quadratic corner normal
        # against that field yields a cubic polynomial in Bernstein form.
        # Using a fixed normal would flag a rigid turn past 90 degrees.
        a0, a1, a2 = (_dot(x, normals) for x in n)
        b0, b1, b2 = (_dot(x, end_normals) for x in n)
        turn = np.stack((a0, (2*a1+b0)/3, (a2+2*b1)/3, b2), axis=-1)
    fold = np.zeros((*quads.shape, 5))
    for i, x in enumerate(n):
        for j, y in enumerate(n):
            factor = comb(2, i) * comb(2, j) / comb(4, i+j)
            fold[..., i+j] += factor * _dot(x, y.mean(axis=1)[:, None])
    return short, long, _lower(turn), _lower(fold)


class BlinkTests(unittest.TestCase):
    def test_crossing_between_clear_endpoints(self):
        # Both endpoints are clear. Skipping the two withdrawal poses sends
        # the small triangle directly through the large one.
        a = np.array([(0,0,0), (1,0,0), (0,1,0), (.2,.2,1), (.3,.2,1), (.2,.3,1)])
        b = a.copy()
        b[3:, 2] = -1
        check = Sweep(a, np.array([[0,1,2], [3,4,5]]))
        self.assertEqual([len(check.static(p)) for p in (a, (a+b)/2, b)], [0, 1, 0])
        self.assertEqual(check.unresolved(a, b)[0], 1)
        path = [a, a.copy(), b.copy(), b]
        for p in path[1:3]:
            p[3:, 0] += 2
        for start, end in zip(path, path[1:]):
            self.assertEqual(check.unresolved(start, end)[0], 0)

    def test_projection_guard(self):
        a = np.array([(0,0,0), (1,0,0), (0,1,0), (.2,.2,0), (.3,.2,0), (.2,.3,0)])
        check = Sweep(a, np.array([[0,1,2], [3,4,5]]))
        for distance, expected in ((2.e-6, 1), (5.e-6, 0)):
            a[3:, 2] = distance
            self.assertEqual(len(check.static(a)), 0)
            self.assertEqual(check.unresolved(a, a)[0], expected)

    def test_shared_edge_and_vertex(self):
        for second in ((1,0,3), (0,3,4)):
            a = np.array([(0,0,0), (1,0,0), (0,1,0), (.2,.2,1), (.4,.1,1)])
            b = a.copy()
            b[3:, 2] *= -1
            check = Sweep(a, np.array([(0,1,2), second]))
            self.assertEqual(check.unresolved(a, a)[0], 0)
            self.assertEqual(check.unresolved(b, b)[0], 0)
            self.assertEqual(check.unresolved(a, b)[0], 1)

    def test_twisted_lid_corner(self):
        # Right outer lid on 09. All corners still face their bind normals,
        # but one turns past the current face normal at full closure.
        rings = np.arange(15 * 32).reshape(1, 15, 32)
        quad = rings[:, [6, 5, 5, 6], [0, 0, 31, 31]]
        rest = np.zeros((rings.size, 3))
        rest[quad] = [(-.8160744, -3.2007298, 9.5297918), (-.8335943, -3.1830583, 9.5538874),
                      (-.8352047, -3.1838710, 9.4889793), (-.8149614, -3.1979346, 9.4978075)]
        closed = rest.copy()
        closed[quad] = [(-.8281398, -3.2261724, 9.5369425), (-.8395869, -3.2088158, 9.5451269),
                        (-.8353444, -3.2167017, 9.5261793), (-.8222487, -3.2336993, 9.5331583)]
        lengths, normals, _ = verify.measures(rest, quad)
        _, _, turn, fold = interval_bounds(rest, closed, quad, lengths, normals)
        self.assertGreater(turn, 0.)
        self.assertLess(fold, 0.)
        fixed = features._relax(rest, closed.copy(), rings, quad).astype('f4').astype(float)
        short, long, turn, fold = interval_bounds(rest, fixed, quad, lengths, normals)
        self.assertGreater(turn, 0.)
        self.assertGreater(fold, 0.)
        self.assertGreaterEqual(short, .25)
        self.assertLessEqual(long, 1.75)
        self.assertLess(np.linalg.norm(fixed[quad] - closed[quad], axis=-1).max(), 1.e-4)

    def test_fitted_blink(self):
        if not CAGES:
            self.skipTest('Supply --cage for the full external mesh regression')
        for cage in CAGES:
            with self.subTest(cage=cage):
                self.check_cage(cage)

    def check_cage(self, cage):
        inserts = features.build(cage)
        rest, quads, labels = {}, [], []
        offset = 0
        for name in ('body', 'Eye.L', 'Eye.R', 'Nose'):
            with np.load(cage / (name + '.npz'), allow_pickle=False) as mesh:
                rest[name] = mesh['v'].astype('f4')
                q = mesh['f']
            self.assertEqual(q.shape[1], 4)
            self.assertTrue(q.min() >= 0 and q.max() < len(rest[name]))
            # The contact test must describe exactly the triangles drawn
            # after splitting the shader seam. Duplicated vertices inherit
            # the same source motion throughout the blink.
            if name != 'body':
                part = inserts[name]
                packed = features.pack(part)
                f = packed['f']
                np.testing.assert_array_equal(packed['v'], rest[name][packed['source']])
                np.testing.assert_array_equal(packed['source'][f], q[:, [0,1,2,0,2,3]].reshape(-1, 3))
                self.assertTrue(np.all(packed['surface'][f] == part['face_surface'][:, None]))
                a, b, c = np.moveaxis(packed['v'][f], 1, 0)
                normal = np.cross(b - a, c - a)
                for n in (packed['n'][f], features.corneal_preview(part)):
                    self.assertTrue(np.all(_dot(normal[:, None], n) > 0.))
            quads.append(q + offset)
            labels.extend([name] * (2 * len(q)))
            offset += len(rest[name])
        quads = np.concatenate(quads)
        triangles = quads[:, [0,1,2,0,2,3]].reshape(-1, 3)
        labels = np.array(labels)

        times, poses = features.blink_keys(cage)
        np.testing.assert_allclose(times, [0., .055, .13, 1.])
        self.assertEqual(set(poses), {'body', 'Eye.L', 'Eye.R'})
        for name, keys in poses.items():
            self.assertEqual(keys.shape, (4, *rest[name].shape))
            np.testing.assert_array_equal(keys[0], rest[name])
            self.assertFalse(np.array_equal(keys[0], keys[-1]))
        frames = [np.concatenate([poses[name][i] if name in poses else p
                                  for name, p in rest.items()]) for i in range(len(times))]
        check = Sweep(frames[0], triangles)
        # A broken open-to-shut lerp must actually cross BOTH inserts. A
        # guard rejection alone could instead indicate a narrow clearance.
        direct = (frames[0] + frames[-1]) * .5
        hits = check.static(direct)
        for eye in ('Eye.L', 'Eye.R'):
            self.assertTrue(np.any(np.all(labels[hits] == ['body', eye], axis=1)))
        self.assertGreater(check.unresolved(frames[0], frames[-1])[0], 0)

        lengths, normals, _ = verify.measures(frames[0].astype(float), quads)
        minimum = maximum = 1.
        for i, (start, end) in enumerate(zip(frames, frames[1:])):
            self.assertEqual(len(check.static(start)), 0)
            count, first = check.unresolved(start, end)
            self.assertEqual(count, 0, f'Interval {i}, first unresolved triangle pair {first}')
            short, long, turn, fold = interval_bounds(start.astype(float), end.astype(float),
                                                      quads, lengths, normals)
            self.assertGreater(turn, 0.)
            self.assertGreater(fold, 0.)
            self.assertGreaterEqual(short, .25)
            self.assertLessEqual(long, 1.75)
            minimum, maximum = min(minimum, short), max(maximum, long)
        self.assertEqual(len(check.static(frames[-1])), 0)
        print(f'{cage.name} passed 3 blink intervals, edges {minimum:.5f}–{maximum:.5f}×, '
              f'{len(hits)} direct midpoint contacts rejected')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--cage', type=Path, action='append', default=[])
    parser.add_argument('--posing', type=Path, default=POSING, help='Directory with verify.py and contact.cpp')
    args, options = parser.parse_known_args()
    CAGES, POSING = args.cage, args.posing
    unittest.main(argv=[sys.argv[0], *options], verbosity=2)
