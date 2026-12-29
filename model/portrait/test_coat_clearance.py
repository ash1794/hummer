"""Regression cases for the offline pose-specific groom."""

import tempfile
import unittest
from pathlib import Path

import numpy as np

from coat_clearance import Clearance
from strand_check import Solid, library
from test_strand_check import F, V, shafts


class CoatTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.lib = library(Path(cls.tmp.name) / "guard.so")
        cls.skin = Solid(cls.lib, V, F)
        cls.insert = Solid(cls.lib, V + [0.0, 0.0, 1.4], F)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_one_opening(self):
        p = shafts(
            [0.99, 1.05, 1.1], [1.01, 1.07, 1.2], [0.99, 0.9, 0.87], [0.99, 1.16, 0.96], [0.99, 1.39, 1.45]
        )
        r = np.full(p.shape[:2], 0.0004)
        guard = Clearance({"body": self.skin, "Nose": self.insert})
        np.testing.assert_array_equal(guard.failures(p, r), [False, True, True, True, True])

    def test_smooth_return_between_knots(self):
        # First interval leaves the surface. Later knots and their straight
        # chords are all above it, but a short piece of the smooth shaft dips in.
        p = shafts([0.98, 1.2, 1.019, 1.021, 1.19])
        rows, _ = self.skin.intervals(p)
        self.assertEqual(len(rows), 1)
        self.assertGreater(len(self.skin.cubic(p)[0]), 1)
        self.assertTrue(Clearance({"body": self.skin}).failures(p, np.full((1, 5), 0.0004))[0])

    def test_floor_accounts_for_radius_and_between_knots(self):
        p = shafts([0.2, 0.015, 0.018, 0.19], [0.2, 0.1, 0.01, 0.009], [0.5, 0.48, 0.4, 0.31])
        r = np.full((3, 4), 0.01)
        np.testing.assert_array_equal(Clearance({}).failures(p, r), [True, True, False])

    def test_only_bad_roots_move(self):
        guard = Clearance({"body": self.skin})
        p = shafts([0.99, 1.12, 1.22], [0.99, 1.05, 0.99]).astype("f4")
        p[1, :, 0] = [0.5, 0.6, 0.7]
        r = np.full(p.shape[:2], 0.0005)
        np.testing.assert_array_equal(guard.failures(p, r), [False, True])
        copy = p.copy()
        xyz = np.repeat(V[F[2]][None], len(p), axis=0)
        roots = np.array([[0.5, 0.5, 1.0]] * len(p))
        keep = guard.fit(p, r, xyz, roots)
        np.testing.assert_array_equal(p[0], copy[0])
        self.assertTrue(keep.all())
        self.assertEqual(guard.stats["reshaped"], 1)
        self.assertFalse(guard.failures(p, r).any())

    def test_closed_crease_is_counted_and_excluded(self):
        # An adjacent insert completely covers the follicle.
        guard = Clearance({"body": self.skin, "Eye.R": self.skin})
        p = shafts([0.99, 1.05, 1.1])
        r = np.full(p.shape[:2], 0.0005)
        keep = guard.fit(p, r, V[F[2]][None], np.array([[0.5, 0.5, 1.0]]))
        self.assertFalse(keep.any())
        self.assertEqual(guard.stats, {"requested": 1, "reshaped": 0, "occluded": 1, "accepted": 0})

    def test_corrupt_data_is_not_a_clean_result(self):
        for r in (np.inf, np.nan, -1.0):
            with self.assertRaises(ValueError):
                Clearance({}).failures(shafts([0.99, 1.1]), np.full((1, 2), r))


if __name__ == "__main__":
    unittest.main()
