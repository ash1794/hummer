"""Add unseen transitions to an isolated copy of the released pose recorder.

The first 16 clips provide a bitwise repeatability control. Keep the extra
sequences out of model calibration. Retain a separate acceptance capture
if any of these actions becomes a training input.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess

from stage import ROOT, record

EXTRA = """
            Run("diagonal_stop", s => {
                s.Step(36); s.Step(89,"",43,.53f); s.Step(48,"",-13,.94f,true);
                s.Step(31,"",154,1,true); s.Step(70);
                s.Step(78,"",-95,.43f); s.Step(69);
            });
            Run("paws_release", s => {
                s.Step(48); s.Step(155,"sit"); s.Step(13,"",54,.54f);
                s.Step(23); s.Step(48,"",-55,.63f);
                s.Step(81,"sit"); s.Step(64,"",125,.76f); s.Step(45);
            });
            Run("run_leap", s => {
                s.Step(31); s.Step(74,"",13,.94f,true);
                s.Step(19,"",22,.85f,true,"charge"); s.Step(85,"",20,.93f,true,"release");
                s.Step(76); s.Step(72,"",-43,.64f); s.Step(104,"",-41,.56f,false,"jump"); s.Step(61);
            });
            Run("wash_wakeup", s => {
                s.Step(64); s.Step(175,"groom"); s.Step(65,"",37,.44f);
                s.Step(49); s.Step(195,"loaf"); s.Step(360,"nap");
                s.Step(113,"",-76,.74f); s.Step(53);
            });
            Run("long_stretch", s => {
                s.Step(73); s.Step(530,"stretch"); s.Step(130);
                s.Step(104,"meow"); s.Step(79,"",29,.63f); s.Step(39);
            });
"""


def holdout(name):
    if not name.replace("-","").isalnum():
        raise ValueError("Use a simple trial name")
    run = ROOT / "checks/model-player" / name
    project = run / "Unity"
    project.mkdir(parents=True, exist_ok=False)
    record.prepare(project, ROOT / "Unity/Assets/Hummer/Generated/Resources")
    script = project / "Assets/Hummer/RuntimePoseCapture.cs"
    source = script.read_text()
    marker = "\n        }\n\n        public static void Capture()"
    if source.count(marker)!=1:
        raise ValueError("The reference recording routine changed")
    script.write_text(source.replace(marker,EXTRA+marker))
    log = run / "editor.log"
    raw = run / "raw"
    subprocess.run(["/usr/bin/sandbox-exec", "-p", record.PROFILE, os.getenv("UNITY_BIN",record.EDITOR),
                    "-batchmode","-nographics","-projectPath",project,"-executeMethod",
                    "Hummer.Game.RuntimePoseCapture.Capture","-quit","-logFile",log],
                   check=True,cwd=project,env=dict(os.environ,HUMMER_TRACKS=str(raw)))
    if "POSE_COMPLETE" not in log.read_text(errors="replace"):
        raise ValueError("Incomplete recording")
    stats = record.write(raw,run / "export")
    print(stats["frames"], "frames")
    target = run / "export/tracks.npz"
    (run / "source.json").write_text(json.dumps({"baseline":record.BASELINE, "recorder":record.digest(script),
        "holdout":record.digest(Path(__file__)), "frames":stats["frames"],"tracks":record.digest(target)},indent=2)+"\n")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("name")
    holdout(args.parse_args().name)
