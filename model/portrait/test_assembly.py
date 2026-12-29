"""Small regression fixtures for the offline assembled portrait."""

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from albedo import head_scale
from assembly import (
    action_frame,
    digest,
    follow,
    matching,
    pose_arrays,
    require,
    rotations,
    scale_match,
    triangles,
)
from groom import scatter, strand


class Fitted(unittest.TestCase):
    def test_action_keeps_extrema_inside_a_locked_portrait(self):
        frames = np.array([[[-.6, .8, -1], [.6, .2, -1]],
                           [[-.2, 1.6, -1], [.9, .1, -1]],
                           [[-.5, -1.2, -2], [1., .2, -2]]])
        ratio, centre = action_frame(frames, np.eye(4))
        xy = frames[:, :, :2] / -frames[:, :, 2:]
        screens = .5 + (xy * ratio - centre) / [.8, 1.]
        self.assertGreaterEqual(screens.min(), .075 - 1e-10)
        self.assertAlmostEqual(screens.max(), .925)
        for invalid in ([], frames * 0, -frames, frames * np.nan, frames[:, :, :2]):
            with self.assertRaises(ValueError):
                action_frame(invalid, np.eye(4))

    def test_matching_scale(self):
        with tempfile.TemporaryDirectory() as folder:
            body = Path(folder) / "body.npz"
            self.assertEqual(head_scale(body, 1.127), 1.127)
            with self.assertRaises(ValueError):
                head_scale(body, None)
            (body.parent / "headscale").write_text("1.169\n")
            self.assertEqual(head_scale(body, None), 1.169)
            with self.assertRaises(ValueError):
                head_scale(body, 1.127)

    def setUp(self):
        self.v = np.array([[0, 1, 6], [1, 1, 6], [1, 2, 6], [0, 2, 6]], dtype="f4")
        self.n = np.tile(np.array([[0.0, 0.0, 1.0]], "f4"), (len(self.v), 1))
        self.q = np.array([[0, 1, 2, 3]], dtype="i4")
        self.f = triangles(self.q)
        self.uv = {"v": self.v.copy(), "f": self.f.copy(), "uv": (self.v[self.f, :2] - [0, 1])}

    def test_changing_split_or_position_invalidates_a_bake(self):
        matching(self.uv, self.v, self.q)
        with self.assertRaisesRegex(ValueError, "different surface"):
            matching(self.uv, self.v, np.roll(self.q, 1, axis=1))
        with self.assertRaisesRegex(ValueError, "different surface"):
            matching(self.uv, self.v + 0.001, self.q)

    def test_sign_and_uv_folds(self):
        for uv in (
            self.uv["uv"][:, ::-1],
            np.full((2, 3, 2), np.nan),
            np.zeros((2, 3, 2)),
            self.uv["uv"] + 0.005,
            self.uv["uv"][:, :2],
        ):
            with self.assertRaises(ValueError):
                matching(dict(self.uv, uv=uv), self.v, self.q)

    def test_fibres_stay_on_their_own_triangles(self):
        r = np.random.default_rng(478)
        p, n, a, tri, w = scatter(self.v, self.n, self.f, 4096, r, 1.127, bindings=True)
        hairs, sizes, col, keep = strand(p, n, 1.127, r, 4096 / a, selection=True)
        q = np.array([[0, 1, 0], [0, 0, -1], [-1, 0, 0]], "f4")
        shift = np.array([4.0, 2.0, 3.0], "f4")
        posed = self.v @ q.T + shift
        rot = rotations(self.v, self.f, posed)
        placed = follow(hairs, p[keep], tri[keep], w[keep], posed, rot)
        np.testing.assert_allclose(placed, hairs @ q.T + shift, atol=2e-6)
        self.assertEqual(placed.shape, (len(sizes), 6, 3))
        self.assertEqual(len(col), len(sizes))

    def test_no_extra_growth_at_a_stretched_joint(self):
        pos = self.v * [1.6, 0.83, 1.0]
        m = rotations(self.v, self.f, pos)
        np.testing.assert_allclose(np.linalg.det(m), 1.0, atol=1e-6)
        v = self.v[:1]
        hairs = np.array([[v[0], v[0] + [0.8, 0, 0.6]]])
        placed = follow(hairs, v, self.f[:1], np.array([[1, 0, 0]]), pos, m)
        self.assertAlmostEqual(np.linalg.norm(np.diff(placed, axis=1)), 1.0, places=5)
        with self.assertRaisesRegex(ValueError, "collapsed"):
            rotations(self.v, self.f, np.zeros_like(self.v))

    def test_changed_input_after_bake(self):
        with tempfile.TemporaryDirectory() as path:
            p = Path(path) / "albedo.png"
            p.write_bytes(b"fixture")
            h = digest(p)
            require(p, h)
            p.write_bytes(b"stale")
            with self.assertRaisesRegex(ValueError, "Inputs changed"):
                require(p, h)

    def test_unverified_frame_cannot_be_selected(self):
        with tempfile.TemporaryDirectory() as path:
            p = Path(path)
            for failures, frame in (([3], 1), ([], 0), ([], 4)):
                (p / "summary.json").write_text(json.dumps({"failedFrames": failures, "frames": 3}))
                with self.assertRaisesRegex(ValueError, "clean motion"):
                    pose_arrays(p, p, frame)

    def test_mixed_revision_colour_bake(self):
        with tempfile.TemporaryDirectory() as path:
            p = Path(path)
            file = p / "headscale"
            file.write_text("1.169\n")
            source = {"artifacts": {"headscale": digest(file)}, "headscale": 1.169}
            scale_match(p, source, {"headscale": 1.169})
            for scalar in (1.127, float("inf"), float("nan")):
                with self.assertRaisesRegex(ValueError, "head scale"):
                    scale_match(p, source, {"headscale": scalar})
            file.write_text("1.127\n")
            with self.assertRaisesRegex(ValueError, "Inputs changed"):
                scale_match(p, source, {"headscale": 1.127})


if __name__ == "__main__":
    unittest.main()
