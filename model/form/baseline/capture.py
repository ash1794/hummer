"""Recreate the 1.1.0 neutral pose in a throwaway Unity project."""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from study import ROOT, VIEWS, blender, digest, run

BASELINE = "facfd177c83663b6431735fc0438725f94253ea5"
EXPECTED = {
    "HummerHero": "1769428059894ea20b79512be9d12658f5bd0d8c354f123130cbccdcbeef892e",
    "HummerCoat": "7d7ec14711db38b1a86d4c2e35b8ccedcf42876b0770b2d7a38578033fc3b51a",
    "HummerHairs": "0939462eafea2e4ed45d432ba268ee5582ddbe228a307cf4f3ff2c5bed6570b3",
}


def verify(path):
    if path.name != "Unity":
        raise ValueError("Point to the Unity folder within the game checkout")
    resource = path / "Assets/Hummer/Generated/Resources"
    for name, expected in EXPECTED.items():
        data = resource / (name + ".bytes")
        if not data.is_file() or digest(data) != expected:
            raise ValueError(
                f"Expected the 1.1.0 input for {name}. Check your release checkout and generated assets"
            )
    untracked = subprocess.check_output(
        ["git", "ls-files", "--others", "--exclude-standard", "--", "Unity/Assets/Hummer/Character"],
        cwd=path.parent,
    )
    if untracked:
        raise ValueError("Character sources include untracked files")
    subprocess.run(
        ["git", "diff", "--quiet", BASELINE, "--", "Unity/Assets/Hummer/Character"],
        cwd=path.parent,
        check=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name")
    parser.add_argument("--unity-project", type=Path, default=ROOT / "Unity")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", args.name):
        parser.error("Choose a new, simple folder name")
    unity = os.environ.get(
        "UNITY_BIN", "/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/MacOS/Unity"
    )
    path = args.unity_project.resolve(strict=True)
    verify(path)
    render = blender()
    out = ROOT / "checks/hummer-clay/masters" / args.name
    out.mkdir(exist_ok=False, parents=True)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        work = Path(tmp)
        for folder in ["Assets", "Packages", "ProjectSettings"]:
            shutil.copytree(path / folder, work / folder)
        shutil.copyfile(HERE / "StandingClay.cs", work / "Assets/Hummer/StandingClay.cs")
        subprocess.run(
            [
                unity,
                "-batchmode",
                "-nographics",
                "-projectPath",
                tmp,
                "-executeMethod",
                "Hummer.Game.StandingClay.Capture",
                "-quit",
                "-logFile",
                out / "standing.log",
            ],
            env=dict(os.environ, HUMMER_REFERENCE=str(out)),
            check=True,
        )
    run([sys.executable, HERE / "register.py", out], out / "register.log")
    run(
        [
            *render,
            HERE.parent / "studio.py",
            "--",
            out,
            "--release",
            "--views",
            VIEWS,
            "--size",
            "1770",
            "--eyes",
            "slate",
            "--samples",
            "28",
        ],
        out / "view.log",
    )
    inputs = {
        p.name: digest(p)
        for p in (HERE / "StandingClay.cs", HERE / "register.py", HERE.parent / "studio.py")
    }
    report = {
        "release": BASELINE,
        "generated": EXPECTED,
        "exporter": inputs,
        "neutral": digest(out / "release.npz"),
    }
    (out / "source.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Recreated 1.1.0 neutral comparison", out)


if __name__ == "__main__":
    main()
