"""Exercise the exact rest and blink arrays written by export_expression.py.

    python3 -B model/form/test_expression.py CAGE OUTPUT.npz [--variant 17]
"""
import argparse
from pathlib import Path
import unittest

import numpy as np

from export_expression import produce
import test_features as checks


def readback(cage, path, variant=16):
    expected = produce(cage, variant)
    with np.load(path, allow_pickle=False) as data:
        if set(data.files) != set(expected):
            raise ValueError("Expression export is incomplete or contains additional entries")
        result = {key: data[key] for key in data.files}
    for key, array in result.items():
        if array.dtype != expected[key].dtype or not np.array_equal(array, expected[key]):
            raise ValueError(f"Changed expression input or mismatched output at {key}")
    return result


def exercise(cage, data):
    names = ("body", "Eye.L", "Eye.R", "Nose")
    quads = []
    offset = 0
    for key in names:
        with np.load(cage / (key + ".npz"), allow_pickle=False) as part:
            quads.append(part["f"] + offset)
            if not np.array_equal(part["v"], data[key + ".base.v"]):
                raise AssertionError(f"Vertex indexing changed for {key}")
            offset += len(part["v"])
    q = np.concatenate(quads)
    tri = q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    raw = np.concatenate([data[key + ".base.v"] for key in names])
    frames = [np.concatenate([data[key + ".blink"][k] if key != "Nose" else data["Nose.v"]
                              for key in names]) for k in range(4)]
    probe = checks.Sweep(raw, tri)
    for index, (a, b) in enumerate(zip([raw, *frames[:-1]], frames)):
        label = "Rest transfer" if not index else f"Blink interval {index}"
        reference = raw if not index else frames[0]
        length, normal, _ = checks.verify.measures(reference.astype(float), q)
        low, high, turn, fold = checks.interval_bounds(a.astype(float), b.astype(float), q, length, normal)
        count, pair = probe.unresolved(a, b)
        if count or len(probe.static(a)) or len(probe.static(b)):
            raise AssertionError(f"{label} unresolved contact {count} at {pair}")
        if not (.25 <= low <= high <= 1.75 and min(turn, fold) > 0):
            raise AssertionError(f"{label} failed stretch or orientation {low, high, turn, fold}")
        print(f"{label} clear, edge ratios {low:.5f} through {high:.5f}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cage", type=Path)
    parser.add_argument("export", type=Path)
    parser.add_argument("--variant", type=int, choices=(16, 17), default=16)
    args = parser.parse_args()
    data = readback(args.cage, args.export, args.variant)
    checks.setUpModule()
    try:
        exercise(args.cage, data)
        if args.variant == 17:
            import verify_expression17

            verify_expression17.landmarks(args.cage, data)
            verify_expression17.whiskers(args.cage, data, checks.verify.Contacts)
    finally:
        unittest.doModuleCleanups()


if __name__ == "__main__":
    main()
