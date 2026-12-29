"""Paw lift regression and optional reopened Blender evidence for both sides."""
from pathlib import Path
import argparse
import json
import unittest

import numpy as np

from balance import BalanceRig, lift
from study import PARTS, FPS, blender, digest, inspect_frames, store_skin, summarize
from verify import Surface, compile_contact


def check_timing(samples, side, loaded):
    if [s[1] for s in samples] != list(range(1, 77)):
        raise ValueError("Incomplete support exercise")
    balance_sign = 1 if side == "R" else -1
    support = np.array([s[3].support * balance_sign for s in samples])
    free = "fore_" + side.lower()
    anchor = "fore_l" if side == "R" else "fore_r"
    active = [i for i, s in enumerate(samples) if any(getattr(s[3], free))]
    if any(any(getattr(s[3], anchor)) for s in samples) or active != list(range(10, 65)):
        raise ValueError("Unexpected contact schedule")
    if loaded:
        if min(support[9:66]) < .65 or support.max() > 1 or support[0] or support[-1]:
            raise ValueError("Support must move before lift and persist until landing")
    elif np.any(support):
        raise ValueError("The control take must have no weight shift")


class Timing(unittest.TestCase):
    def test_matched(self):
        for side in "RL":
            a, b = list(lift(side)), list(lift(side, False))
            check_timing(a, side, True)
            check_timing(b, side, False)
            for loaded, control in zip(a, b):
                for key in ("head", "fore_l", "fore_r", "unloaded"):
                    self.assertEqual(getattr(loaded[3], key), getattr(control[3], key))

    def test_late_and_early(self):
        for tick in (10, 66):
            samples = list(lift())
            samples[tick-1][3].support = 0
            with self.assertRaisesRegex(ValueError, "before lift"):
                check_timing(samples, "R", True)

    def test_wrong_direction(self):
        with self.assertRaisesRegex(ValueError, "before lift"):
            self.reversed()

    @staticmethod
    def reversed():
        samples = list(lift("L"))
        for _, _, _, ctrl in samples:
            ctrl.support *= -1
        check_timing(samples, "L", True)


def measure(cage, out):
    import study_sweep
    import study_subframes

    inputs = {k: cage / (k + ".npz") for k in PARTS}
    parts = {k: dict(np.load(p, allow_pickle=False)) for k, p in inputs.items()}
    out.mkdir(parents=True, exist_ok=False)
    mesh = Surface(parts, compile_contact(out / "contact.so"))
    rig = BalanceRig(parts["body"])
    for side, loaded in (("R", True), ("L", True), ("R", False)):
        name = side if loaded else "control"
        path = out / name
        path.mkdir()
        samples = list(lift(side, loaded))
        check_timing(samples, side, loaded)
        matrices = store_skin(parts, rig, samples, path)
        poses = blender(path)
        reports = inspect_frames(mesh, rig, samples, matrices, poses, path)
        failed = [r["frame"] for r in reports if r["errors"]]
        support = rig.groups["fore_" + ("l" if side == "R" else "r")][0]
        sole = mesh.paws["fore_" + side.lower()]
        height = poses[:, sole, 2].min(axis=1) - mesh.floor
        lateral = matrices[:, support, 0, 3]
        if (max(abs(height[[0, 9, 65, 75]])) > 2.e-5 or height[35] < 4
                or not np.allclose(lateral, [.306*s[3].support for s in samples], atol=1.e-8)):
            raise ValueError("Planted sole or shoulder missed its target")
        np.savetxt(path / "support.csv", np.c_[np.arange(1, 77), lateral, height], delimiter=",")
        summary = dict(scope="Isolated single paw lift in Blender", fps=FPS, frames=len(samples),
                       vertices=len(mesh.v), failedFrames=failed, extrema=summarize(reports),
                       source={k: digest(p) for k, p in inputs.items()},
                       tools={n: digest(Path(__file__).with_name(n)) for n in
                              ("balance.py", "test_balance.py", "rig.py", "study.py", "blender_replay.py")},
                       output={n: digest(path/n) for n in
                               ("skin.npz", "Hummer movement.blend", "frames.json", "support.csv")})
        (path / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
        if failed:
            raise ValueError(f"Contact failure in {name} at {failed}")
        study_sweep.run(path, out / (name + "-linear"))
        study_subframes.run(path, out / (name + "-quarters"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--measure", nargs=2, type=Path, metavar=("CAGE", "OUT"))
    opt = parser.parse_args()
    if opt.measure:
        measure(*(p.resolve() for p in opt.measure))
    else:
        unittest.main(argv=[__file__])
