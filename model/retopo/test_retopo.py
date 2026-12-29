"""Small regression fixtures for the quad generator and projection routines."""

import tempfile
import unittest
from pathlib import Path

import numpy as np
from distances import PIXELS_PER_UNIT
from face import lid_bracket
from features import broaden_leather, fair_seat, nasal_frame
from fit import lip_weight
from frame import ORIGIN, register
from make import HERE, ROOT, make, study_helpers
from net import Cage, catmull, connections, orient, vnorm
from neutral import chest_adjustment
from stance import TURN, transfer
from surface import Surface, compile_library, triangles
from webbing import adjacent, bend, soften_hinges


def cube():
    cage = Cage(None)
    base = np.array([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]])
    lower = cage.add(base)
    upper = cage.add(base + [0, 0, 2], group="Upper")
    cage.zone = "sides"
    cage.strip(lower, upper)
    cage.zone = "ends"
    cage.cap(upper)
    cage.cap(lower)
    return cage.join()


class GeometryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        checks = ROOT / "checks"
        checks.mkdir(exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=checks)
        cls.addClassCleanup(tmp.cleanup)
        cls.folder = Path(tmp.name)
        compile_library(cls.folder)

    def test_subdivision(self):
        p, f, z, m, g = cube()
        self.assertTrue(np.all(vnorm(p, f) * p > 0.0))
        q, h, area, weight, groups = catmull(p, f, z, m, g)
        self.assertEqual((len(q), len(h)), (26, 24))
        np.testing.assert_array_equal(h[::4, 0], f[:, 0])
        np.testing.assert_array_equal(area, z.repeat(4))
        np.testing.assert_array_equal(groups["Upper"][:4], g["Upper"])
        self.assertEqual(len(groups["Upper"]), 9)
        self.assertTrue(np.all(weight >= 0))
        self.assertTrue(np.all(vnorm(q, h) * np.sign(q) >= 0.0))
        connections(h, len(q))

    def test_open_duplicate_and_disconnected(self):
        p, f, *_ = cube()
        with self.assertRaisesRegex(ValueError, "unmatched edges"):
            orient(p, f[:-1])
        with self.assertRaisesRegex(ValueError, "Non-manifold"):
            connections(np.vstack([f, f[0]]), len(p))
        with self.assertRaisesRegex(ValueError, "Disconnected"):
            orient(np.vstack([p, p + 4]), np.vstack([f, f + len(p)]))

    def test_projection_and_split(self):
        v = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]])
        f = np.array([[0, 1, 2, 3]])
        n = np.tile([0, 0, 1], (4, 1))
        np.testing.assert_array_equal(triangles(f), [[0, 1, 2], [0, 2, 3]])
        with Surface(v=v, f=f, n=n) as plane:
            hit, _, cost, ids, bary = plane.query([[0.75, 0.25, 2], [0.25, 0.75, 2]], coordinates=True)
            np.testing.assert_array_equal(ids, [0, 1])
            np.testing.assert_allclose(cost, [4, 4])
            np.testing.assert_allclose(hit, np.einsum("ijk,ij->ik", v[plane.f[ids]], bary))
            _, _, t, ids, _ = plane.query(
                [[0.25, 0.75, 2], [3, 4, 2]], (0, 0, -1), ray=True, coordinates=True
            )
            np.testing.assert_array_equal(ids, [1, -1])
            self.assertEqual(t[0], 2.0)
            self.assertGreater(t[1], 1.0e20)
        with self.assertRaisesRegex(RuntimeError, "Closed BVH"):
            plane.query([[0, 0, 0]])
        with self.assertRaisesRegex(ValueError, "Out-of-range"):
            Surface(v=v, f=f + 1, n=n)
        with self.assertRaisesRegex(ValueError, "Invalid vertex"):
            Surface(v=v, f=f, n=n[:-1])

    def test_head_and_paw_frame(self):
        source = np.array([[-0.5, -2.8, 9.51], [0, -1.1, 7.85], [0.6, 0, 0], [0.86, 9.5, 0]])
        for scale in (1.075, 1.127):
            world = register(source, scale)
            # Bound the six-step registration residual at the close fitting view.
            error = np.linalg.norm(register(world, scale, True) - source, axis=1)
            self.assertLess(error.max() * PIXELS_PER_UNIT, 0.02)
            np.testing.assert_allclose(
                world[0], [0.0, -2.115, 9.499] + (source[0] - [0.0, -2.115, 9.499]) * scale, rtol=1.0e-6
            )
            np.testing.assert_array_equal(world[2:, 2], source[2:, 2])

    def test_first_lid_crossing(self):
        def ring(t):
            return np.stack([t, np.zeros_like(t), np.arange(len(t))], axis=1)

        def rim(points):
            t, _, col = points.T
            front = (abs(t - 0.91) < 0.021) & (col == 0)
            points[:, 1] = np.where(front | (t >= 1.2), -1.0, 1.0)
            return points

        lo, hi = lid_bracket(lambda p: rim(p.copy()), ring, 2)
        self.assertTrue(lo[0] < 0.889 < hi[0] < lo[1] < 1.2 < hi[1])
        with self.assertRaisesRegex(ValueError, "orbital margin"):
            lid_bracket(lambda p: p, ring, 2)

    def test_lip_patch(self):
        # Cover the oral groove and the lower lip, excluding the nose seat,
        # cheek and underside of the chin from the local fit.
        p = np.array(
            [
                [0.0, -1.50, -0.826],
                [0.162, -1.49, -0.903],
                [0.0, -1.55, -0.72],
                [0.44, -1.37, -0.82],
                [0.16, -1.42, -1.03],
                [0.11, -0.81, -0.825],
            ]
        )
        np.testing.assert_array_equal(lip_weight(ORIGIN + p), [1, 1, 0, 0, 0, 0])

    def test_wider_nasal_wings(self):
        # Ignore changes in skull scale. Only the alar guide should widen.
        template = np.array([[-0.207325, -1.48, -0.57163], [0.207325, -1.48, -0.57163], [0, -1.46, -0.77]])
        for scale in (1.075, 1.127):
            self.assertEqual(nasal_frame(ORIGIN + template * scale, scale), (1.0, 0.0))
            wider = template.copy()
            wider[:, 0] *= 1.095
            wider[:, 2] -= 0.005
            np.testing.assert_allclose(nasal_frame(ORIGIN + wider * scale, scale), (1.095, -0.005))

    def test_nasal_span_and_seat(self):
        u = np.linspace(-1, 1, 29)
        x = np.tile(u * 0.18, (28, 1))
        z = np.broadcast_to(np.linspace(-0.74, -0.47, 28)[:, None], x.shape)
        wide, tall = broaden_leather(x, z, u)
        np.testing.assert_allclose(wide, -wide[:, ::-1], atol=1e-14)
        np.testing.assert_allclose(tall, tall[:, ::-1])
        self.assertGreater(np.diff(tall, axis=0).min(), 0.0)
        self.assertAlmostEqual(tall[0, 14] - z[0, 14], -0.025)
        self.assertAlmostEqual(tall[-1, 14] - z[-1, 14], 0.029)
        # A protrusion at the corner of a single quad affects both
        # boundary neighbours equally. Unused rows must not drift.
        depth = np.array([-4.01, -4.0, -4.0, -4.0, -3.9])
        ids = np.arange(4)
        result = fair_seat(depth, ids, np.roll(ids, -1))
        self.assertTrue(np.all(result <= depth))
        self.assertLess(result[1], depth[1])
        self.assertEqual(result[1], result[3])
        self.assertAlmostEqual(result[-1], depth[-1])

    def test_fixed_binding_hinge(self):
        points = np.array([[0.0, 0.0, 0.0], [0.025, 0.0, 0.0], [0.0, 0.02, 0.0], [0.0, -0.005, 0.024]])
        pair = np.array([[[0, 1, 2], [1, 0, 3]]])
        moved = points.copy()
        soften_hinges(moved, pair, np.array([0.0, 0.0, 1.0, 1.0]))
        np.testing.assert_array_equal(moved[:2], points[:2])
        self.assertGreater(float(bend(moved, pair)[0][0]), np.cos(np.radians(56)))
        p, f, *_ = cube()
        self.assertEqual(len(adjacent(triangles(f), np.ones(len(p), bool))), 18)
        with self.assertRaises(ValueError):
            adjacent(triangles(f[:-1]), np.ones(len(p), bool))

    def test_standing_round_trip(self):
        rng = np.random.default_rng(440)
        v = rng.uniform([-1.8, -4.2, 0], [1.8, 15.35, 11.5], (25000, 3))
        # The final probe needs the bracketed inverse in the rear falloff.
        v[0] = [0.4309395, 12.47399386, 0.4225667]
        u = transfer(v)
        np.testing.assert_allclose(transfer(u, True), v, rtol=0.0, atol=1.0e-9)
        np.testing.assert_array_equal(v[:, 2], u[:, 2])
        a = transfer(v + [1.0e-6, 0, 0]) - transfer(v - [1.0e-6, 0, 0])
        b = transfer(v + [0, 1.0e-6, 0]) - transfer(v - [0, 1.0e-6, 0])
        determinant = np.cross(a, b)[:, 2] / 4.0e-12
        self.assertGreater(determinant.min(), 0.12)
        with self.assertRaises(ValueError):
            transfer([[0, np.nan, 0]])

    def test_deep_sternum(self):
        vertices = np.array(
            [
                [0.009, 1.71, 4.307],
                [-0.093, 1.716, 4.312],
                [0.112, 1.70, 4.318],
                [0.51, 0.16, 3.49],
                [0.12, 0.62, 3.9],
            ]
        )
        with tempfile.TemporaryDirectory(dir=self.folder) as path:
            for name in ("body", "control"):
                np.savez(Path(path) / (name + ".npz"), v=vertices, **{"g.Shoulders": np.arange(3)})
            drop = chest_adjustment(Path(path))
        self.assertAlmostEqual(drop, 0.106)
        moved = transfer(vertices, chest_drop=drop)
        np.testing.assert_array_equal(vertices[:3], moved[:3])
        np.testing.assert_array_equal(transfer(vertices)[3], moved[3])
        np.testing.assert_allclose(transfer(moved, True, drop), vertices, atol=1.0e-12)
        with self.assertRaises(ValueError):
            transfer(vertices, chest_drop=1.0)

    def test_shoulders_at_outer_fade(self):
        body = np.array([[0.01, 1.70, 4.18526], [0.327057, 1.657932, 4.22844]])
        control = np.array([[0.334744, 1.659631, 4.230209]])
        original = 2.0 * (4.36 - body[0, 2])
        self.assertFalse(np.array_equal(transfer(control, chest_drop=original), control))
        with tempfile.TemporaryDirectory(dir=self.folder) as path:
            for name, points in (("body", body), ("control", control)):
                np.savez(Path(path) / (name + ".npz"), v=points, **{"g.Shoulders": np.arange(len(points))})
            drop = chest_adjustment(Path(path))
        self.assertLess(drop, 0.37)
        for points in (body, control):
            np.testing.assert_array_equal(transfer(points, chest_drop=drop), points)

    def test_low_shoulder_boundary(self):
        # The lower edge of a broad chest can meet both medial elbow windows.
        points = np.array(
            [
                [-0.162, 1.224, 4.153],
                [0.224, 1.355, 4.172],
                [0.330, 1.695, 4.232],
                [-0.294, 1.732, 4.220],
                [0.51, 0.16, 3.49],
                [-0.31, 1.24, 3.84],
            ]
        )
        drop = 2.0 * (4.36 - points[0, 2])
        moved = transfer(points, chest_drop=drop)
        np.testing.assert_array_equal(points[:4], moved[:4])
        np.testing.assert_array_equal(transfer(points)[4], moved[4])
        self.assertLess(moved[5, 1], points[5, 1])
        np.testing.assert_allclose(transfer(moved, True, drop), points, rtol=0, atol=1.0e-12)

    def test_neutral_anchors(self):
        locked = np.array([[0.24, -3.32, 9.8], [1.15, 0.92, 7.165], [0.09, 9.44, 6.11]])
        np.testing.assert_array_equal(transfer(locked), locked)
        for sign in (-1.0, 1.0):
            centre = np.array([0.84 * sign + 0.05, 7.81 + 1.718 * sign, 0.18])
            toes = centre + np.array([[-0.06, -0.82, 0.09], [0.04, -0.11, -0.08], [0.01, 0.43, 0.18]])
            expected = toes - [0.05, 1.718 * sign, 0]
            np.testing.assert_allclose(transfer(toes), expected, rtol=0.0, atol=1.0e-12)
            front = np.array([[0.58 * sign, -0.10 - 0.1075 * sign, 0.05]])
            np.testing.assert_allclose(transfer(front), [[0.58 * sign, -0.10, 0.05]], atol=1.0e-12)
        stations = np.linspace(11.65, 15.26, 101)
        tail = np.column_stack((TURN(stations), stations, np.full_like(stations, 2.3)))
        np.testing.assert_allclose(transfer(tail)[:, 0], 0.0, atol=1.0e-10)

    def test_no_overwrite(self):
        with self.assertRaises(FileExistsError):
            make(self.folder, self.folder)

    def test_fixed_split_in_blender(self):
        study = study_helpers()
        study.run([*study.blender(), HERE / "tests/broken_split.py"], self.folder / "split.log")


if __name__ == "__main__":
    unittest.main()
