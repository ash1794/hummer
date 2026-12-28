"""Exercise the real export, then prove sensitivity on isolated copies in RAM."""
from pathlib import Path
import json
import sys
import unittest

import numpy as np

from decode import SCALE, digest, validate


class RuntimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((EXPORT / "tracks.json").read_text())
        for name, expected in cls.manifest["sha256"].items():
            if digest(EXPORT / name) != expected:
                raise ValueError(f"Artifact has changed since recording: {name}")
        with np.load(EXPORT / "tracks.npz", allow_pickle=False) as f:
            cls.data = dict(f)
        with np.load(EXPORT / "probes.npz", allow_pickle=False) as f:
            cls.probes = dict(f)

    def test_native_bakes_and_contacts(self):
        result = validate(self.data, self.probes)
        self.assertEqual(result["frames"], self.manifest["frames"])
        self.assertGreater(result["native_positions"], 0)
        self.assertLess(result["native_max_error"], .0001)

    def test_rest_bind(self):
        d = self.data
        target = np.diag([SCALE, SCALE, SCALE, 1])
        np.testing.assert_allclose(d["rest"] @ d["bindposes"][0],
                                   np.broadcast_to(target, d["rest"].shape), atol=1e-6)
        for i, bone in enumerate(self.manifest["bones"]):
            self.assertEqual(int(bone["index"]), i)
            self.assertEqual(bone["name"], d["names"][i])
            self.assertEqual(int(bone["parent"]), d["parents"][i])
            self.assertEqual(bone["path"], d["paths"][i])

    def test_double_scale_fails(self):
        bad = self.data["pose"].copy()
        bad[:, :, :3] *= SCALE
        with self.assertRaisesRegex(ValueError, "BakeMesh"):
            validate({**self.data, "pose": bad}, self.probes)

    def test_swapped_wrists_fail(self):
        bad = self.data["pose"].copy()
        bad[:, [49, 63]] = bad[:, [63, 49]]
        with self.assertRaisesRegex(ValueError, "BakeMesh"):
            validate({**self.data, "pose": bad}, self.probes)

    def test_body_binds_on_details_fail(self):
        bad = self.data["bindposes"].copy()
        bad[1] = bad[0]
        with self.assertRaisesRegex(ValueError, "BakeMesh"):
            validate({**self.data, "bindposes": bad}, self.probes)

    def test_world_contact_shift_fails(self):
        bad = self.data["toe_world"].copy()
        bad[42, 1, 0] += .001
        with self.assertRaisesRegex(ValueError, "toe_world"):
            validate({**self.data, "toe_world": bad}, self.probes)

    def test_lost_tick_fails(self):
        bad = self.data["tick"].copy()
        bad[42] += 1
        with self.assertRaisesRegex(ValueError, "Missing ticks"):
            validate({**self.data, "tick": bad}, self.probes)


if __name__ == "__main__":
    EXPORT = Path(sys.argv.pop(1))
    unittest.main()
