"""Synthetic closed skin, tiny crossings and deliberate broken strands."""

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

    def test_invalid(self):
        for f in [F[:-1], F[:, ::-1]]:
            with self.assertRaises(ValueError):
                Solid(self.lib, V, f)
        with self.assertRaises(ValueError):
            self.box.intervals(shafts([0, np.nan]))


if __name__ == "__main__":
    unittest.main()
