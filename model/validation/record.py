"""Record the released Unity cat in an offline, disposable editor project."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from decode import write

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent / "form" / "baseline"))
from capture import BASELINE, EXPECTED, digest

EDITOR = "/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/MacOS/Unity"
SOURCE = ("Unity/Assets", "Unity/Packages", "Unity/ProjectSettings")
ASSETS = {**EXPECTED, "CampusGround": "c424416f2a9cd7c4dfeb9c8d89ed07380752a470f3d32e8f21937e7bdc86d9ba"}
PROFILE = """(version 1)
(allow default)
(deny network-outbound (remote ip "*:*"))
(allow network-outbound (remote ip "localhost:*"))
"""


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def prepare(project, resources):
    # Copy only tracked, release-matching inputs. Existing Unity Library files,
    # unrelated generated assets and other workers' local scripts stay behind.
    git("diff", "--quiet", BASELINE, "--", *SOURCE)
    for file in git("ls-files", "-z", "--", *SOURCE).split(b"\0"):
        if not file:
            continue
        relative = Path(os.fsdecode(file)).relative_to("Unity")
        dst = project / relative
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / "Unity" / relative, dst)
    target = project / "Assets/Hummer/Generated/Resources"
    target.mkdir(parents=True, exist_ok=True)
    for name, expected in ASSETS.items():
        dst = target / (name + ".bytes")
        shutil.copyfile(resources / dst.name, dst)
        if digest(dst) != expected:
            raise ValueError(f"Expected 1.1.0 resource {dst.name}")
    script = HERE / "RuntimePoseCapture.cs"
    shutil.copyfile(script, project / "Assets/Hummer" / script.name)


def capture(name, resources):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", name):
        raise ValueError("Use a fresh, simple run name")
    editor = Path(os.environ.get("UNITY_BIN", EDITOR)).resolve(strict=True)
    sandbox = Path("/usr/bin/sandbox-exec").resolve(strict=True)
    run = ROOT / "checks/runtime" / name
    run.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(dir=run) as scratch:
        project = Path(scratch) / "Unity"
        raw = Path(scratch) / "raw"
        prepare(project, resources)
        log = run / "unity.log"
        subprocess.run(
            [
                str(sandbox), "-p", PROFILE, str(editor), "-batchmode", "-nographics",
                "-projectPath", str(project), "-executeMethod", "Hummer.Game.RuntimePoseCapture.Capture",
                "-quit", "-logFile", str(log),
            ],
            cwd=project, env=dict(os.environ, HUMMER_TRACKS=str(raw)), check=True,
        )
        text = log.read_text(errors="replace")
        done = re.search(r"^POSE_COMPLETE (\d+) (\S+)", text, flags=re.MULTILINE)
        if (not done or done.group(2) != "6000.7.1f1" or
                re.search(r"error CS\d+|Shader error|^\w+Exception:", text, flags=re.MULTILINE)):
            raise ValueError(f"Editor did not complete cleanly. See {log}")
        summary = write(raw, run / "export")
        if summary["frames"] != int(done.group(1)):
            raise ValueError("Editor count differs from recorded frames")
        manifest = {
            "source": BASELINE, "revision": git("rev-parse", "HEAD").decode().strip(),
            "editor": done.group(2), "generated": ASSETS,
            "recorder": {p.name: digest(p) for p in [HERE / "RuntimePoseCapture.cs", HERE / "decode.py", Path(__file__)]},
            "artifacts": {p.name: digest(p) for p in sorted((run / "export").iterdir())},
        }
        (run / "source.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(run / "export/tracks.npz")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name")
    parser.add_argument("--resources", type=Path, default=ROOT / "Unity/Assets/Hummer/Generated/Resources")
    args = parser.parse_args()
    capture(args.name, args.resources.resolve(strict=True))
