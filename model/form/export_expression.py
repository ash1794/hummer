"""Write the fitted 14e expression in original vertex order.

    python3 -B model/form/export_expression.py CAGE OUTPUT.npz

This is an offline rest and blink study. Apply before packing feature seams.
Coordinates remain in Blender sculpt space. Keep the cage topology, rest
coordinates, UVs and insertion groups. Verify a new rig independently.
"""
import argparse
import hashlib
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "portrait")]
import expression
import runtime_features
import runtime_whiskers


def produce(cage):
    parts = runtime_features.build(cage)
    with np.load(cage / "body.npz", allow_pickle=False) as body:
        patch = expression.alar_patch(body["v"], body["f"])
        parts["body"] = {k: body[k] for k in ("v", "n")}
    for name, render in (("whisker", False), ("whisker.portrait", True)):
        parts[name] = runtime_whiskers.build(cage, render=render)["Whiskers"]
    times, blink = runtime_features.blink_keys(cage)
    result = {"blink.times": times}
    for name, data in parts.items():
        v, n = data["v"], data["n"]
        q = expression.neutral(v, patch)
        m = expression.transport(v, n, patch)
        if not np.isfinite(q).all() or not np.allclose(np.linalg.norm(m, axis=1), 1., atol=2e-6):
            raise ValueError(f"Invalid expression geometry for {name}")
        result[f"{name}.base.v"] = v
        result[f"{name}.base.n"] = n
        result[f"{name}.v"] = q
        result[f"{name}.n"] = m
        if name in blink:
            keys = np.stack([expression.neutral(frame, patch) for frame in blink[name]])
            if not np.array_equal(keys[0], q):
                raise ValueError(f"Bind and blink disagree on {name}")
            result[f"{name}.blink"] = keys
    sources = [cage / f"{k}.npz" for k in ("body", "Eye.L", "Eye.R", "Nose")]
    sources.append(cage / "headscale")
    for module in (expression, runtime_features, runtime_whiskers):
        sources.append(Path(module.__file__))
    for path in sources:
        result[f"sha256.{path.name}"] = np.array(hashlib.sha256(path.read_bytes()).hexdigest())
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cage", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = produce(args.cage)
    with args.output.open("xb") as dest:
        np.savez_compressed(dest, **data)
    with np.load(args.output, allow_pickle=False) as saved:
        for name, expected in data.items():
            if not np.array_equal(saved[name], expected):
                raise ValueError(f"Reload mismatch at {name}")
    print(f"{args.output} verified {len(data)} arrays")


if __name__ == "__main__":
    main()
