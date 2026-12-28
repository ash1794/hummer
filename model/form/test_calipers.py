"""Small standing fixtures. Run with NumPy or Blender's Python."""

import unittest

import numpy as np

from calipers import standing_observations


class StandingTests(unittest.TestCase):
    def setUp(self):
        # Height 10, pupil span 1. The model faces -Y in Blender.
        feet = [
            [side * 0.67, y + sign * width, z]
            for side in (-1, 1)
            for y in (0, 7)
            for sign in (-1, 1)
            for z, width in ((0, 0.725), (1.4, 0.41), (2, 0.34), (3, 0.43))
        ]
        self.body = np.array(feet + [[0, -3.74, 9.3]])
        self.nose = np.array([[0, -3.79, 9.5]])

    def measure(self):
        return standing_observations(self.body, self.nose, 1, 10)

    def test_sagittal_projection_excludes_far_foreleg(self):
        self.body[self.body[:, 0] > 0, 1] += 0.9
        v = self.measure()
        self.assertAlmostEqual(v["nose_lead_over_pupil_spacing"], 0.05)
        for label, depth in v["foreleg_depth_over_back_height"].items():
            with self.subTest(side=label):
                self.assertAlmostEqual(depth["0.14"], 0.082)
                self.assertAlmostEqual(depth["0.2"], 0.068)
                self.assertAlmostEqual(depth["paw"], 0.145)

    def test_one_floating_hind_paw(self):
        x, y, z = self.body.T
        z[(x > 0) & (y > 4)] += 0.27
        gaps = self.measure()["gap_over_back_height"]
        self.assertAlmostEqual(gaps["hind_positive_x"], 0.027)
        self.assertEqual(sum(value > 0 for value in gaps.values()), 1)

    def test_overhanging_lip_is_negative(self):
        self.body[-1, 1] -= 0.10
        self.assertAlmostEqual(self.measure()["nose_lead_over_pupil_spacing"], -0.05)

    def test_missing_pad_or_bad_scale_is_a_failed_measurement(self):
        self.body = self.body[~((self.body[:, 0] < 0) & (self.body[:, 1] < 3))]
        with self.assertRaisesRegex(ValueError, "Missing support"):
            self.measure()
        with self.assertRaisesRegex(ValueError, "Invalid standing scale"):
            standing_observations(self.body, self.nose, 0, 10)


if __name__ == "__main__":
    unittest.main()
