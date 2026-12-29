"""Build Hummer's neutral standing sculpt in a new local study directory."""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
AUDIT = ROOT / ".agents/skills/character-sculpt/scripts/audit.py"
INPUTS = [
    HERE / s
    for s in ("stone.hpp", "head.hpp", "body.hpp", "lower.hpp", "volumes.cpp", "studio.py", "calipers.py", "study.py")
] + [HERE.parent / "intended-character.json", AUDIT]
VIEWS = "face,side,three,straight,sideface,pose,scruff,feet,nape,hip,front,detail,cheek,right,back"
PROFILES = {"quick": (".80", "10", "938", "13"), "master": (".56", "14", "1770", "28")}


def blender():
    mac = Path("Applications/Blender.app/Contents/MacOS/Blender")
    exe = os.environ.get("BLENDER") or shutil.which("blender")
    if not exe:
        exe = next((p for p in (Path.home() / mac, Path("/") / mac) if p.is_file()), None)
    if not exe:
        raise RuntimeError("Set BLENDER to the Blender 4.5 LTS executable")
    return [
        str(exe),
        "-b",
        "--factory-startup",
        "--disable-autoexec",
        "-noaudio",
        "--python-exit-code",
        "1",
        "-P",
    ]


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as obj:
        for block in iter(lambda: obj.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def fingerprints():
    return {str(p.relative_to(ROOT)): digest(p) for p in INPUTS}


def run(cmd, log):
    with log.open("w") as stream:
        p = subprocess.run(
            cmd,
            cwd=ROOT,
            check=False,
            stdout=stream,
            stderr=subprocess.STDOUT,
            env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"),
        )
    if p.returncode:
        print("\n".join(log.read_text(errors="replace").splitlines()[-10:]), file=sys.stderr)
        raise RuntimeError(f"See {log}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", help="New folder name below checks/hummer-clay/masters")
    parser.add_argument("--profile", choices=PROFILES, default="quick")
    parser.add_argument("--views", default=VIEWS, help="Comma-separated names in studio.py")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", args.name):
        parser.error("Supply a simple, unused study name")
    views = args.views.split(",")
    if len(set(views)) != len(views) or any(not re.fullmatch("[A-Za-z0-9_-]+", v) for v in views):
        parser.error("Use distinct camera names")
    output = ROOT / "checks/hummer-clay/masters" / args.name
    cmd = blender()
    source = fingerprints()
    step, smooth, size, samples = PROFILES[args.profile]
    output.mkdir(parents=True, exist_ok=False)
    print("Study", output, flush=True)
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        exe = Path(tmp) / "sculpt"
        run(
            [
                os.environ.get("CXX", "c++"),
                "-o",
                exe,
                "-std=c++17",
                "-O3",
                "-ffp-contract=off",
                "-pthread",
                HERE / "volumes.cpp",
            ],
            output / "compile.log",
        )
        run([exe, "whole", output, step], output / "field.log")
    run(
        [
            *cmd,
            HERE / "studio.py",
            "--",
            output,
            "--emit",
            "--measure",
            "--save",
            "--eyes",
            "slate",
            "--size",
            size,
            "--samples",
            samples,
            "--smooth",
            smooth,
            "--views",
            args.views,
        ],
        output / "view.log",
    )
    run(
        [
            *cmd,
            AUDIT,
            "--",
            output / "Hummer.blend",
            "--objects",
            "Hummer",
            "Rhinarium",
            "Eye  •  Left",
            "Eye  •  Right",
            "--report",
            output / "audit.json",
        ],
        output / "audit.log",
    )
    parts = json.loads((output / "audit.json").read_text())["parts"]
    if len(parts) != 4 or any(p["euler"] != 2 for p in parts) or any(p["non_quads"] for p in parts[:2]):
        raise ValueError("Inspect topology and the number of solids")
    calipers = json.loads((output / "calipers.json").read_text())["metrics"]
    misses = [k for k, v in calipers.items() if not v["inside"]]
    if source != fingerprints():
        raise RuntimeError("Inputs changed during build. Rebuild under a new name")
    artifacts = ["headscale", "Hummer.blend", "Hummer.npz", "Nose.npz", "audit.json", "calipers.json"] + [
        v + ".png" for v in views
    ]
    record = {
        "profile": args.profile,
        "settings": {"spacing": step, "smooth": smooth, "size": size, "samples": samples},
        "source": source,
        "artifacts": {name: digest(output / name) for name in artifacts},
        "outside_ranges": misses,
        "artistic_review": "unreviewed",
    }
    (output / "study.json").write_text(json.dumps(record, indent=2) + "\n")
    print("Verified closed solids", [(p["object"], p["faces"]) for p in parts])
    print("Proportion ranges", len(calipers) - len(misses), "of", len(calipers))
    if misses:
        raise SystemExit("Review measurements before advancing — " + ", ".join(misses))


if __name__ == "__main__":
    main()
