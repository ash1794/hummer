"""Small synthetic tests for a locked-camera sequence. No Blender or footage required."""

import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from sequence import digest, verify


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
