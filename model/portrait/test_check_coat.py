"""Scan deliberately broken body, insert and ground cases without Blender."""

import tempfile
import unittest
from pathlib import Path

import numpy as np
from check_coat import Scan, enforce, minimum, refine
from test_strand_check import F, Solid, V, library, shafts


class CoatCheck(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        lib = library(Path(cls.folder.name) / "test.so")
        cls.parts = {
            "body": Solid(lib, V, F),
            "Eye": Solid(lib, V + [0, 0, 1.25], F),
            "inside": Solid(lib, 0.5 * V + 0.25, F),
        }
        for name, part in cls.parts.items():
            part.labels = [name]
            part.material = np.zeros(len(F), int)

    @classmethod
    def tearDownClass(cls):
        del cls.parts
        cls.folder.cleanup()

    def test_strict_clearance(self):
        for smooth in (False, True):
            for z, fault in (
                ([.99, 1.09, 1.16], None),
                ([.99, .93, .96], "never_emerged"),
                ([.99, 1.02, .97], "reentry_intervals"),
                ([.99, 1.12, 1.26], "Eye.intervals"),
                ([.01, .0004, .0002], "floor radius_bound"),
            ):
                scan = Scan(self.parts, 1, -.004, smooth)
                scan.add("layer", 0, shafts(z), np.full((1,3), .0005))
                if fault:
                    with self.assertRaisesRegex(ValueError, fault):
                        enforce(scan.finish())
                else:
                    enforce(scan.finish())

    def test_crossing_and_emergence(self):
        p = shafts(
            [0.5, 1.1, 1.4],
            [0.6, 1.1, 1 - 1e-8],
            [0.5, 0.6, 0.65],
            [1.2, 0.8, 0.4],
            [0.75, 1.1, -0.0045],
            [0.75, 0.8, 1.15],
        )
        scan = Scan(self.parts, 1, -0.004)
        scan.add("layer", 73, p, np.full(p.shape[:2], 0.001))
        d = scan.finish()
        self.assertEqual(d["strands"], 6)
        self.assertEqual(d["never_emerged"], 1)
        self.assertEqual(d["exit_first_edge"], 3)
        self.assertEqual(d["exit_later"], 1)
        self.assertEqual(d["roots_outside"], 1)
        self.assertEqual(d["entry_without_bound_root"], 1)
        self.assertEqual(d["reentering_strands"], 2)
        self.assertEqual(d["reentry_intervals"], 2)
        contacts = d["contacts"]
        self.assertEqual(contacts["body"]["positive_below_0.0001"], 1)
        self.assertEqual(contacts["inside"]["covered_by_skin"], contacts["inside"]["intervals"])
        self.assertEqual(contacts["Eye"]["entry_material"], {"Eye": 1})
        self.assertAlmostEqual(contacts["Eye"]["maximum"], 0.15)
        self.assertEqual(d["ground"]["center"]["below_floor"], 1)
        self.assertEqual(d["ground"]["radius_bound"]["curve"], 77)

    def test_smoothing_bite(self):
        p = shafts([2, 1.1, 1.1, 2])
        r = np.array([[0.004, 0.003, 0.002, 0.001]])
        refined, width = refine(p, r, 4)
        np.testing.assert_equal(refined[:, ::4], p)
        self.assertAlmostEqual(width[0, 6], 0.0025)
        self.assertAlmostEqual(refined[0, 6, 2], 0.9875)
        for steps, entries in ((1, 0), (4, 1)):
            scan = Scan({"body": self.parts["body"]}, steps, 0)
            scan.add("layer", 0, p, r)
            self.assertEqual(scan.finish()["contacts"]["body"]["intervals"], entries)

    def test_continuous_bite(self):
        p = shafts([2, 1.1, 1.1, 2])
        r = np.full((1, 4), 0.002)
        scan = Scan({"body": self.parts["body"]}, 1, 0.99, True)
        scan.add("layer", 0, p, r)
        d = scan.finish()
        self.assertEqual(d["contacts"]["body"]["intervals"], 1)
        self.assertAlmostEqual(d["contacts"]["body"]["at"][2], 1.0)
        self.assertAlmostEqual(d["ground"]["center"]["minimum"], 0.9875)
        self.assertAlmostEqual(d["ground"]["radius_bound"]["minimum"], 0.9855)
        self.assertEqual(d["ground"]["center"]["below_floor"], 1)
        with self.assertRaises(ValueError):
            Scan(self.parts, 4, 0, True)

    def test_minimum_against_independent_derivative(self):
        knots = np.random.default_rng(36).uniform(-1, 1, (50, 6))
        expected = []
        for z in knots:
            m = np.pad(z, (1, 1), mode="edge")
            d = 0.5 * (m[2:] - m[:-2])
            low = z.min()
            for a, b, u, v in zip(z, z[1:], d, d[1:]):
                curve = np.poly1d([2 * (a - b) + u + v, 3 * (b - a) - 2 * u - v, u, a])
                for t in np.roots(np.polyder(curve)):
                    if t.imag == 0 and 0 < t.real < 1:
                        low = min(low, curve(t.real))
            expected.append(low)
        np.testing.assert_allclose(minimum(knots), expected, rtol=0, atol=2e-14)

    def test_clean_and_invalid(self):
        scan = Scan(self.parts, 1, 0)
        p = shafts([0.83, 1.01, 1.1])
        r = np.full((1, 3), 0.001)
        keep, _ = scan.add("layer", 0, p, r)
        self.assertFalse(keep.any())
        self.assertEqual(scan.finish()["reentry_intervals"], 0)
        with self.assertRaises(ValueError):
            scan.add("layer", 0, p, -r)


if __name__ == "__main__":
    unittest.main()
