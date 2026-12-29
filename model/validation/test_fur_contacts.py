"""Small geometric fixtures for the fitted fur contact checker."""

import unittest

import numpy as np
from fur_contacts import run, search, seg
from wash_review import check_pairs


def line(a, b, width=0.02):
    p = np.linspace(a, b, 4)
    return np.c_[p, np.broadcast_to(width, 4)][None]


class ContactTests(unittest.TestCase):
    def setUp(self):
        self.x = line((-1, 0, 0), (1, 0, 0))

    def test_require_both_full_radius_reports(self):
        clear = dict(radiusScale=1, pairs=0, spans=0, unresolved=0)
        ok = dict(first=["Front paw.L"], second=["Muzzle and mouth"], total=30,
                  selected=[8, 15], lines=clear, cubic=clear)
        check_pairs(ok, "L", 30)
        for patch in (dict(cubic=dict(clear, pairs=1)), dict(lines=dict(clear, unresolved=1)),
                      dict(cubic=dict(clear, radiusScale=.5)), dict(selected=[0, 15]),
                      dict(first=["Front paw.R"]), dict(second=["Back"]), dict(total=29)):
            with self.assertRaises(ValueError):
                check_pairs(dict(ok, **patch), "L", 30)

    def test_projected_crossing(self):
        for height, expected in ((0.07, 0), (0.03, 1)):
            y = line((0, -1, height), (0, 1, height))
            hit, ambiguous = run(self.x, y)
            self.assertEqual(len(hit), expected)
            self.assertEqual(len(ambiguous), 0)
            if expected:
                self.assertAlmostEqual(hit[0, 3], -0.01)

    def test_taper(self):
        y = line((1, -1, 0.03), (1, 1, 0.03))
        tapered = line((-1, 0, 0), (1, 0, 0), np.linspace(0.02, 0.004, 4))
        hit, ambiguous = run(tapered, y)
        self.assertFalse(len(hit) or len(ambiguous))

    def test_cubic_bows_through_gap(self):
        p = np.array(
            [
                [
                    [-2, 0, 1.0],
                    [-1, 0, 0.1],
                    [1, 0, 0.1],
                    [2, 0, 1.0],
                    [3, 0, 1.0],
                    [4, 0, 1.0],
                ],
                [
                    [0, -2, 0.0],
                    [0, -1, 0.0],
                    [0, 1, 0.0],
                    [0, 2, 0.0],
                    [0, 3, 0.0],
                    [0, 4, 0.0],
                ],
            ]
        )
        r = np.full((2, 6), 0.01)
        candidates = search(p, r, np.array([0]), np.array([1]))
        self.assertTrue(np.any((candidates == [1, 6]).all(1)))
        a, b = [seg(p, r, np.array([s]), 1.0) for s in [1, 6]]
        self.assertEqual(len(run(a, b, False)[0]), 0)
        hit, ambiguous = run(a, b)
        self.assertEqual(len(ambiguous), 0)
        self.assertTrue(len(hit))
        self.assertAlmostEqual(hit[0, 3], -0.0075)

    def test_exact_tangent_unresolved(self):
        y = line((-1, 0, 0.04), (1, 0, 0.04))
        hit, ambiguous = run(self.x, y)
        self.assertFalse(len(hit))
        self.assertEqual(ambiguous.tolist(), [0])


if __name__ == "__main__":
    unittest.main()
