"""Prepare an isolated 1.1.0 player and run an offline fitted-character trial."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent / "validation"))
import record

RESOURCE = Path("Assets/Hummer/Generated/Resources")
INJECT = Path("Assets/Hummer/Fitted")
BLOCK = ".offline-hummer"


def prepare(project):
    parent = project.parent
    parent.mkdir(parents=True, exist_ok=True)
    project.mkdir()
    record.prepare(project, ROOT / "Unity" / RESOURCE)
    (project / "Assets/Hummer/RuntimePoseCapture.cs").unlink()
    for file in (ROOT / "Unity" / RESOURCE).iterdir():
        if file.suffix != ".meta" and file.is_file() and file.stem not in record.ASSETS:
            shutil.copyfile(file, project / RESOURCE / file.name)
    shutil.copytree(ROOT / "Unity/Notices", project / "Notices")
    shutil.copyfile(ROOT / "Unity/GAME_VERSION", project / "GAME_VERSION")
    (project / BLOCK).write_text(record.BASELINE)


def editor(project, command, run):
    if (project / BLOCK).read_text() != record.BASELINE:
        raise ValueError("Expected an offline project")
    method = {"proof":"Hummer.Game.FittedTrial.Capture",
              "audit":"Hummer.Game.FittedTrial.Audit",
              "check":"Hummer.Game.Editor.HummerBuild.Check",
              "mac":"Hummer.Game.Editor.HummerBuild.Mac",
              "web":"Hummer.Game.Editor.HummerBuild.Web"}[command]
    editor_bin = Path(os.environ.get("UNITY_BIN", record.EDITOR)).resolve(strict=True)
    log = run / "editor.log"
    run.mkdir(parents=True, exist_ok=False)
    target = "webgl" if command == "web" else "osxuniversal"
    cmd = ["/usr/bin/sandbox-exec", "-p", record.PROFILE, editor_bin, "-batchmode"]
    if command != "proof":
        cmd += ["-nographics"]
    cmd += ["-projectPath", project, "-buildTarget", target, "-executeMethod", method,
            "-quit", "-logFile", log]
    result = subprocess.run(cmd, cwd=project, env=dict(os.environ, FITTED_EVIDENCE=str(run), HUMMER_REVIEW="1"))
    text = log.read_text(errors="replace")
    signature = "FITTED_DONE " + command if command in ("proof", "audit") else "HUMMER_OK " + command
    if result.returncode or signature not in text or re.search(
            r"error CS\d+|Shader error|^\w+Exception:|^Assertion failed", text, flags=re.M):
        raise RuntimeError(f"Inspect failed {command} in {log}")
    print(signature, run)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("trial", help="Offline folder under checks/model-player")
    ap.add_argument("command", choices=("check","proof","audit","mac","web"))
    ap.add_argument("run", help="Fresh evidence folder within the trial")
    args = ap.parse_args()
    if any(not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", x) for x in (args.trial, args.run)):
        ap.error("Use simple names")
    location = ROOT / "checks/model-player" / args.trial
    project = location / "Unity"
    if not project.exists():
        prepare(project)
    editor(project, args.command, location / args.run)
