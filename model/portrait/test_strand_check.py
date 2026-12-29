"""Synthetic closed skin, tiny crossings and deliberate broken strands."""

import itertools
import tempfile
import unittest
from pathlib import Path

import numpy as np
from strand_check import Solid, library

# Outward winding on a unit cube, including a diagonal across each face.
V = np.array(
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], float
)
F = np.array(
    [
        [0, 2, 1],
        [0, 3, 2],
        [4, 5, 6],
        [4, 6, 7],
        [0, 1, 5],
        [0, 5, 4],
        [2, 3, 7],
        [2, 7, 6],
        [1, 2, 6],
        [1, 6, 5],
        [3, 0, 4],
        [3, 4, 7],
    ]
)


def shafts(*heights):
    z = np.array(heights, float)
    return np.stack((np.full_like(z, 0.5), np.full_like(z, 0.5), z), axis=-1)


class StrandCheck(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.lib = library(Path(cls.folder.name) / "test.so")
        cls.box = Solid(cls.lib, V, F)

    @classmethod
    def tearDownClass(cls):
        del cls.box
        cls.folder.cleanup()

    def test_buried_and_free(self):
        rows, ambiguous = self.box.intervals(shafts([0.13, 0.23, 0.7], [1.1, 1.2, 1.3]))
        self.assertEqual(ambiguous, 0)
        np.testing.assert_equal(rows, [[0, 0, 2, -1, -1]])

    def test_exit_reenter_and_through(self):
        # Same-face hits along a triangle diagonal must count only once.
        rows, ambiguous = self.box.intervals(shafts([0.5, 1.5, 0.5, 1.5], [2, -1, -2, -3]))
        self.assertEqual(ambiguous, 0)
        np.testing.assert_allclose(rows[:, :3], [[0, 0, 0.5], [0, 1.5, 2.5], [1, 1 / 3, 2 / 3]])

    def test_tiny_and_joint(self):
        rows, ambiguous = self.box.intervals(shafts([0.7, 1.0, 1.01, 0.99999999], [1, 1.5, 1.7, 2]))
        self.assertEqual(ambiguous, 0)
        np.testing.assert_equal(rows[0, :3], [0, 0, 1])
        self.assertGreater(3 - rows[1, 1], 0)
        self.assertLess(3 - rows[1, 1], 1e-5)
        self.assertEqual(rows[1, 4], -1)
        np.testing.assert_equal(rows[2, :3], [1, 0, 0])

    def test_cubic_parity(self):
        # Two knots have a different speed under cubic interpolation, but
        # exactly the same image, face contacts and occupancy as a line.
        p = shafts([0.13, 0.23], [1.1, 1.2], [0.9, 1.25], [2, -1], [-0.5, 1.5])
        linear, uncertain = self.box.intervals(p)
        smooth, ambiguous = self.box.cubic(p)
        self.assertEqual(uncertain, 0)
        self.assertEqual(ambiguous, 0)
        np.testing.assert_equal(smooth[:, [0, 3, 4]], linear[:, [0, 3, 4]])
        t = smooth[:, 1:3]
        np.testing.assert_allclose(0.5 * t + 1.5 * t * t - t**3, linear[:, 1:3], atol=1e-13)
        embedded, ambiguous = self.box.cubic(shafts([0.13, 0.23, 0.7, 0.69]))
        self.assertEqual(ambiguous, 0)
        np.testing.assert_equal(embedded, [[0, 0, 3, -1, -1]])

    def test_cubic_subsample_bite(self):
        # The middle edge has signed height (t-.59)^2 - delta^2.
        # All 256 uniform subdivisions miss these two crossings.
        t, delta = 0.59, 1e-5
        a = 1 + t * t - delta * delta
        b = 1 + (1 - t) ** 2 - delta * delta
        p = shafts([b + 4 * t, a, b, a + 4 * (1 - t)])
        self.assertFalse(len(self.box.intervals(p)[0]))
        rows, ambiguous = self.box.cubic(p)
        self.assertEqual(ambiguous, 0)
        self.assertEqual(len(rows), 1)
        np.testing.assert_allclose(rows[0, 1:3], [1 + t - delta, 1 + t + delta], atol=1e-10, rtol=0)

    def test_cubic_three_plane_roots(self):
        # One edge oscillates through z=1 at its .2, .4, and .8 parameters.
        z = np.poly1d([1.0, -0.2]) * np.poly1d([1.0, -0.4]) * np.poly1d([1.0, -0.8]) + 1
        d = np.polyder(z)
        p = shafts([z(1) - 2 * d(0), z(0), z(1), z(0) + 2 * d(1)])
        rows, ambiguous = self.box.cubic(p)
        self.assertEqual(ambiguous, 0)
        t = rows[:, 1:3].ravel()
        np.testing.assert_allclose(t[(t > 1) & (t < 2)], [1.2, 1.4, 1.8], atol=2e-13, rtol=0)

    def test_cubic_contact(self):
        tangent = shafts([2.125, 1.125, 1.125, 2.125])
        coplanar = shafts([1, 1, 1])
        coplanar[0, :, 0] = [0.25, 0.5, 0.75]
        for p in (tangent, coplanar):
            _, ambiguous = self.box.cubic(p)
            self.assertGreater(ambiguous, 0)
        with self.assertRaises(ValueError):
            self.box.cubic(shafts([0, np.nan]))

    def test_cubic_independent_cube(self):
        # Solve the six axis-aligned plane polynomials independently, then
        # compare occupancy at the midpoint between every two roots.
        points = np.random.default_rng(791).uniform(-0.65, 1.65, (64, 5, 3))
        expect = []
        for idx, p in enumerate(points):
            m = np.pad(p, ((1, 1), (0, 0)), mode="edge")
            d = 0.5 * (m[2:] - m[:-2])
            for i, (a, b, u, v) in enumerate(zip(p, p[1:], d, d[1:])):
                coeff = np.array([2 * (a - b) + u + v, 3 * (b - a) - 2 * u - v, u, a])
                cuts = [0, 1]
                for axis in coeff.T:
                    for side in (0, 1):
                        for t in np.roots(axis - [0, 0, 0, side]):
                            if t.imag == 0 and 0 < t.real < 1:
                                cuts.append(t.real)
                cuts.sort()
                for l, r in itertools.pairwise(cuts):
                    q = np.polyval(coeff, (l + r) * 0.5)
                    if np.all((q > 0) & (q < 1)):
                        if expect and expect[-1][0] == idx and expect[-1][2] == i + l:
                            expect[-1][2] = i + r
                        else:
                            expect.append([idx, i + l, i + r])
        rows, ambiguous = self.box.cubic(points)
        self.assertEqual(ambiguous, 0)
        np.testing.assert_allclose(rows[:, :3], expect, atol=2e-12, rtol=0)

    def test_invalid(self):
        for f in [F[:-1], F[:, ::-1]]:
            with self.assertRaises(ValueError):
                Solid(self.lib, V, f)
        with self.assertRaises(ValueError):
            self.box.intervals(shafts([0, np.nan]))


if __name__ == "__main__":
    unittest.main()
