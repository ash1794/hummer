"""Small synthetic tests for a locked-camera sequence. No Blender or footage required."""

import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from sequence import check_gap, digest, verify
from wash_gap import WashGap, clearance_low, lifting_side


def write(path, obj):
    path.write_text(json.dumps(obj))


class SequenceTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = p = Path(temp.name)
        np.savez(p / "skin.npz", fps=24)
        frames = [dict(frame=i, errors={}) for i in (1, 2)]
        write(p / "frames.json", frames)
        output = {name: digest(p / name) for name in ["skin.npz", "frames.json"]}
        write(p / "summary.json", dict(output=output, frames=2, failedFrames=[]))
        for i, frame in enumerate(frames, start=1):
            folder = p / f"f{i:04d}"
            folder.mkdir()
            (folder / "action.png").write_bytes(bytes.fromhex("89504e470d0a1a0a0000000d49484452") +
                                                struct.pack(">II", 160, 200))
            write(folder / "render.json", dict(
                frame=frame, camera_frame=1, frame_range=[1, 2], inputs={"summary.json":digest(p / "summary.json")},
                cameras={"action":dict(sensor="VERTICAL", lens=25)}, variant="desktop", seed=941,
                samples=8, body_triangles=16, whisker_triangles=8, portrait_whiskers=True,
                roots=10, clearance=dict(accepted=10, occluded=1, requested=11),
                views={"action":dict(width=160, height=200)}))
            for method in ("lines", "cubic"):
                (folder / method).mkdir()
                write(folder / method / "strands.json", dict(
                    strands=10, continuous_cubic=method=="cubic", scene_floor=0,
                    ground={n:dict(minimum=.01) for n in ("center", "radius_bound")},
                    roots_outside=0, never_emerged=0, reentry_intervals=0, entry_without_bound_root=0,
                    contacts={key:dict(ambiguous=0, intervals=0, surface_only=0)
                              for key in ("Nose", "Eye.R", "Eye.L", "body")}))

    def test_locked_frames(self):
        proof = verify(self.folder, self.folder, 1, 2)
        self.assertEqual((proof["fps"], proof["frames"], proof["total_strands"]), (24, 2, 20))

    def test_reject_missing_wrong_or_inconsistent_wash(self):
        expected = {"label":"Wash R"}
        info = dict(side="R", roots=10, counts=dict(paw=2, jaw=3),
                    low_jaw=2., high_paw=1., skin_gap=1.5, gap=1.)
        self.assertEqual(check_gap({"wash_gap":info}, expected, 10), 1.)
        for change in (dict(side="L"), dict(counts={}), dict(roots=9),
                       dict(high_paw=2.), dict(gap=0.), dict(gap=np.nan), dict(skin_gap=.9)):
            with self.assertRaises(ValueError):
                check_gap({"wash_gap":dict(info, **change)}, expected, 10)
        with self.assertRaises(ValueError):
            check_gap({}, expected, 10)
        for action in ("Raise", "Wash", "Break contact", "Lower"):
            self.assertEqual(lifting_side(action + " L"), "L")
        self.assertIsNone(lifting_side("Tuck R"))

    def test_curve_sags_below_its_knots(self):
        self.assertLess(clearance_low([[1., .05, .05, 1.]], [[.001]*4]), 0.)
        with self.assertRaises(ValueError):
            clearance_low([[1., 1.]], [[.1, -.1]])

    def test_two_covered_regions_required(self):
        mesh = {"f":np.arange(6).reshape(2, 3), "z":np.array(["Front paw.R", "Muzzle and mouth"])}
        body = np.zeros((6, 3))
        body[3:, 2] = 1.
        gate = WashGap(mesh, {"body":body, "Nose":body[3:]}, "R")
        pos = np.repeat(body[[0, 3], None, :], 4, axis=1)
        gate.add(mesh["f"][:1], pos[:1], np.full((1, 4), .1))
        with self.assertRaises(ValueError):
            gate.result(1)
        gate.add(mesh["f"][1:], pos[1:], np.full((1, 4), .1))
        self.assertAlmostEqual(gate.result(2)["gap"], .8)
        with self.assertRaises(ValueError):
            gate.result(3)
        gate.add(mesh["f"], pos, np.full((2, 4), .6))
        with self.assertRaises(ValueError):
            gate.result(4)

    def test_mixed_inputs_and_moving_camera(self):
        path = self.folder / "f0002/render.json"
        text = path.read_text()
        for key, value in (("seed", 99), ("inputs", {"summary.json":"stale"}),
                           ("frame", {"frame":1, "errors":{}}),
                           ("cameras", {"action":{"sensor":"VERTICAL", "lens":24}})):
            with self.subTest(key=key), self.assertRaises(ValueError):
                write(path, dict(json.loads(text), **{key:value}))
                verify(self.folder, self.folder, 1, 2)

    def test_one_crossing_rejects_entire_sequence(self):
        path = self.folder / "f0002/cubic/strands.json"
        write(path, dict(json.loads(path.read_text()), reentry_intervals=1))
        with self.assertRaisesRegex(ValueError, "reentry"):
            verify(self.folder, self.folder, 1, 2)


if __name__ == "__main__":
    unittest.main()
