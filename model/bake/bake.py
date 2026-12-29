"""Build a local UV body, tangent normal atlas and reproducible offline checks."""

import argparse
import json
import os
import shlex
import shutil
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

import numpy as np
from audit import validate
from project import bake

HERE = Path(__file__).resolve().parent


def digest(path):
    with path.open("rb") as stream:
        return sha256(stream.read()).hexdigest()


def check_retopology(inputs, manifest):
    """Reject a mismatched sculpt or borrowed inserts when a cage manifest is present."""
    expected = {"Hummer.npz": manifest["source"]["master/Hummer.npz"]}
    for name in ("body.npz", "Eye.L.npz", "Eye.R.npz", "Nose.npz"):
        if name in manifest["artifacts"] or name in inputs:
            expected[name] = manifest["artifacts"].get(name)
    for name, value in expected.items():
        if inputs.get(name) != value:
            raise ValueError(f"{name} does not match retopo.json")


def blender(script, args, extra=()):
    cmd = [
        os.environ.get("BLENDER", "blender"),
        "--background",
        "--factory-startup",
        "--disable-autoexec",
        "--python-exit-code",
        "1",
        "-P",
        str(HERE / script),
        "--",
        str(args.body.resolve()),
        str(args.out.resolve()),
        *extra,
    ]
    subprocess.run(cmd, check=True)


def run(args):
    sys.path.insert(0, str(args.retopo.resolve()))
    from surface import Surface, compile_library

    out = args.out
    out.mkdir(parents=True, exist_ok=False)
    inputs = [args.body, args.master]
    inputs.extend(
        p
        for p in (args.body.parent / (key + ".npz") for key in ("Nose", "Eye.L", "Eye.R"))
        if p.exists()
    )
    if args.atlas:
        inputs.append(args.atlas)
    manifest = args.body.parent / "retopo.json"
    if manifest.exists():
        inputs.append(manifest)
    sources = [*sorted(HERE.glob("*.py")), args.retopo / "surface.py", args.retopo / "spatial.cpp"]
    record = {
        "command": shlex.join([sys.executable, *sys.argv]),
        "sources": {p.name: digest(p) for p in sources},
        "inputs": {p.name: digest(p) for p in inputs},
        "size": args.size,
        "convention": "Z up, nose toward -Y, Blender smooth triangles, MikkTSpace, RGB16 +Y, Non-Color",
        "decision": "Offline inspection only. No engine import, motion or artistic clearance.",
    }
    if manifest.exists():
        check_retopology(record["inputs"], json.loads(manifest.read_text()))
    if args.atlas:
        shutil.copyfile(args.atlas, out / "body-uv.npz")
    else:
        blender("unwrap.py", args)
    with np.load(out / "body-uv.npz") as low, np.load(args.body) as body:
        metrics = validate(low, body, args.size)
        record["uv"] = metrics
        gap = min(metrics["separation_px"] * 0.5, metrics["edge_padding_px"])
        radius = int(args.size * 0.003)
        if gap + 0.01 < radius:
            raise ValueError("Insufficient room for normal map border")
        compile_library(out / ".bvh")
        with Surface(path=args.master) as master:
            record["projection"] = bake(master, low, out, args.size, radius)
    if args.views:
        blender(
            "inspect_bake.py",
            args,
            [
                "--pixel-hash",
                record["projection"]["texels_sha256"],
                "--master",
                str(args.master.resolve()),
                "--views",
                args.views,
                "--width",
                str(args.width),
                "--samples",
                str(args.samples),
                "--modes",
                args.modes,
            ],
        )
    if any(record["inputs"][p.name] != digest(p) for p in inputs):
        raise ValueError("An input changed while baking or rendering")
    record["files"] = {p.name: digest(p) for p in sorted(out.iterdir()) if p.is_file()}
    (out / "report.json").write_text(json.dumps(record, indent=2) + "\n")
    print(json.dumps({k: v for k, v in metrics.items() if k != "zones"}, indent=2))
    print(json.dumps({k: v for k, v in record["projection"].items() if k != "zones"}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("body", type=Path)
    parser.add_argument("master", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--atlas", type=Path, help="Reuse a previously frozen body-uv.npz")
    parser.add_argument("--retopo", type=Path, default=HERE.parent / "retopo")
    parser.add_argument("--size", type=int, choices=(1024, 2048, 4096), default=4096)
    parser.add_argument(
        "--views", default="", help="Comma-separated Cycles views, e.g. face,profile,lid"
    )
    parser.add_argument("--modes", default="bare,baked,checker")
    parser.add_argument("--width", type=int, default=768)
    parser.add_argument("--samples", type=int, default=8)
    run(parser.parse_args())
