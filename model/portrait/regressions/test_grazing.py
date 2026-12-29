"""A tangent trial caused the right forepaw render to stop on frame 414."""

import tempfile
import unittest
from pathlib import Path

import numpy as np

from coat_clearance import Clearance
from strand_check import Solid, library
from test_strand_check import F, V, shafts


class TrialIsolationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.skin = Solid(library(Path(cls.folder.name) / "trial.so"), V, F)

    @classmethod
    def tearDownClass(cls):
        del cls.skin
        cls.folder.cleanup()

    def test_tangent_between_healthy_roots(self):
        safe = [0.99, 1.10, 1.15, 1.2]
        p = shafts(safe, [0.99, 1.1, 1.0, 1.1], safe, [0.99, 1.0, 0.99, 1.2], safe)
        self.assertGreater(self.skin.intervals(p)[1], 0)
        guard = Clearance({"body": self.skin})
        r = np.full(p.shape[:2], 0.0004)
        np.testing.assert_equal(guard.failures(p, r), [False, True, False, True, False])
        before = p.copy()
        xyz = np.repeat(V[F[2]][None], len(p), axis=0)
        roots = np.array([[0.5, 0.5, 1.0]] * len(p))
        keep = guard.fit(p, r, xyz, roots)
        self.assertTrue(keep[::2].all())
        np.testing.assert_array_equal(p[::2], before[::2])
        self.assertFalse(guard.failures(p[keep], r[keep]).any())
        for query in (self.skin.intervals, self.skin.cubic):
            self.assertEqual(query(p[keep])[1], 0)

    def test_only_smooth_path_grazes_insert(self):
        # The control polygon clears the surface. The middle spline
        # touches it at the exact minimum of a quadratic.
        safe = [1.3, 1.3, 1.3, 1.3]
        p = shafts(safe, [3.25, 1.25, 1.25, 3.25], safe)
        self.assertEqual(self.skin.intervals(p)[1], 0)
        self.assertGreater(self.skin.cubic(p)[1], 0)
        bad = Clearance({"Nose": self.skin}).failures(p, np.full(p.shape[:2], 0.0004))
        np.testing.assert_equal(bad, [False, True, False])
