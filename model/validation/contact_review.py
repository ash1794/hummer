"""Cross-check independent offline collision reports for a single Hummer mesh.

Run after the posing, continuity, Blender subframe and whisker suites. A good
result is specific to the clips, evaluated positions and versions tested.
It provides no clearance for the renderer, wardrobe or an in-game upgrade.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np


MODEL = Path(__file__).resolve().parents[1]
PARTS = ("body", "Nose", "Eye.L", "Eye.R")
# Minimum coverage of the original Unity Web 1.1.0 capture. Allow more clips
# and later ticks, never let a shortened replay make a failure disappear.
BASELINE = {
    "registration": 90, "gaits": 469, "turns": 333, "sit_rise": 315,
    "sit_reverse": 298, "sit_stop": 302, "sit_depart": 276, "jump": 170,
    "charged_jump": 223, "pounce": 139, "groom": 542, "groom_interrupt": 378,
    "rest_cycle": 4592, "nap_interrupt": 390, "roll": 245, "face": 325,
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def read(path):
    return json.loads(path.read_text())


def rows(path):
    with path.open() as stream:
        for line in stream:
            yield json.loads(line)


def summary(folder):
    data = read(folder / "summary.json")
    require("contact.cpp" in data["tools"], f"Missing contact checker in {folder}")
    for name, signature in data["tools"].items():
        require(Path(name).name == name, "Expected a source filename")
        candidates = [MODEL / module / name for module in ("posing", "portrait")]
        require(any(p.is_file() and digest(p) == signature for p in candidates),
                f"Stale tool {name} in {folder}")
    return data


def clean(row, label):
    require(row["errors"] == {}, f"Contact or deformation error at {label}")
    require(row["floorZ"] >= 0, f"Below the ground at {label}")


def check_controls(controls):
    require(controls["pawThroughMuzzle"]["contacts"].get("body / body", 0) > 0,
            "Missed paw entering the muzzle")
    require(controls["foldedForearm"]["folded"]["count"] > 0,
            "Missed forearm fold")
    require(controls["recessedLeather"]["contacts"].get("body / Nose", 0) > 0,
            "Missed nose penetration")


def check_study(folder, swept, quarters, source):
    data = summary(folder)
    require(data["source"] == source and data["failedFrames"] == [], "Wrong or failed study")
    check_controls(data["rejectedControls"])
    n = data["frames"]
    require(n >= 718 and data["fps"] == 24, "Study coverage changed")
    inputs = {name: digest(folder / name) for name in
              ("skin.npz", "Hummer movement.blend", "frames.json", "evaluated.npy", "summary.json")}
    for name in ("skin.npz", "Hummer movement.blend", "frames.json"):
        require(data["output"][name] == inputs[name], f"Changed {name}")
    frames = read(folder / "frames.json")
    require(len(frames) == n, "Missing study pose")
    for i, row in enumerate(frames, 1):
        require(row["frame"] == i, f"Wrong study frame {i}")
        clean(row, i)
    sweep, sub = summary(swept), summary(quarters)
    require(sweep["input"] == sub["input"] == inputs, "Different Blender study inputs")
    require(sweep["failed"] == sub["failed"] == [], "Failed study interval or subframe")
    log = swept / "segments.jsonl"
    require(digest(log) == sweep["log"] and sweep["intervals"] == n - 1, "Incomplete sweep")
    for i, row in zip(range(1, n), rows(log), strict=True):
        require((row["start"], row["end"], row["errors"]) == (i, i + 1, {}),
                f"Invalid Blender segment {i}")
    for name in ("times.npy", "evaluated.npy", "frames.jsonl"):
        require(sub["output"][name] == digest(quarters / name), f"Changed subframes {name}")
    expected = [i + delta for i in range(1, n) for delta in (.25, .50, .75)]
    require(sub["samples"] == len(expected) and np.array_equal(
        np.load(quarters / "times.npy", allow_pickle=False), expected), "Quarter-frame coverage")
    for t, row in zip(expected, rows(quarters / "frames.jsonl"), strict=True):
        require(row["time"] == t, f"Missing quarter frame {t}")
        clean(row, t)
    return n, inputs["skin.npz"]


def check_runs(log, sizes):
    """Intervals are [start, end). A duplicate must never mask a gap."""
    covered = {name: 0 for name in sizes}
    for row in log:
        name, a, b = row["clip"], row["start"], row["end"]
        require(name in sizes and a == covered[name] and a < b < sizes[name] and
                row["intervals"] == b - a and row["errors"] == [],
                f"Invalid recorded sweep {name} {a}..{b}")
        covered[name] = b
    for name, count in sizes.items():
        require(covered[name] == count - 1, f"Missing intervals at end of {name}")


def check_recording(folder, swept, tracks, source):
    data = summary(folder)
    require(data["source"] == source and data["tracks"] == digest(tracks),
            "Recorded skin or source tracks changed")
    require(data["allTicks"] is True and data["failed"] == [], "Partial or failed replay")
    with np.load(tracks, allow_pickle=False) as sample:
        names, ticks = sample["clip"], sample["tick"]
        require(data["fps"] == int(sample["fps"]) == 60, "Replay tick rate")
    n = len(names)
    require(data["ticks"] == data["sourceTicks"] == n, "Partial replay")
    skin = digest(folder / "skin.npz")
    log = folder / "frames.jsonl"
    require(skin == data["output"]["skin.npz"] and digest(log) == data["output"][log.name],
            "Replay output changed")
    sizes = {}
    for i, (clip, tick, row) in enumerate(zip(names, ticks, rows(log), strict=True)):
        name = str(clip)
        require(row["index"] == i and row["clip"] == name and
                row["tick"] == tick == sizes.get(name, 0), f"Missing or duplicated tick {i}")
        clean(row, f"{name} {tick}")
        sizes[name] = int(tick) + 1
    for name, count in BASELINE.items():
        require(sizes.get(name, 0) >= count, f"Short or missing clip {name}")
    require(sizes == {k: v["ticks"] for k, v in data["clips"].items() if v["failed"] == 0},
            "Replay clip manifest changed")
    sweep = summary(swept)
    log = swept / "runs.jsonl"
    require(sweep["skin"] == skin and sweep["log"] == digest(log), "Sweep for different skin")
    require(sweep["partial"] is False and sweep["errors"] == [] and sweep["frames"] == n and
            sweep["runs"] == len(sizes) and sweep["intervals"] == n - len(sizes),
            "Partial or failed recorded sweep")
    check_runs(rows(log), sizes)
    return n, skin, sizes


def check_fan(data, dense, source, scale, study, recorded):
    require(data["cage"] == source and data["headscale"] == scale, "Different whisker binding")
    require(data["levelFloorBend"] is True and data["render"] is dense,
            "Wrong whisker tier or floor handling")
    for key, (n, skin, runs) in (("study", study), ("recorded", recorded)):
        section = data[key]
        require(section["partial"] is False and section["skin"] == skin and
                section["frames"] == n and section["runs"] == runs and
                section["intervals"] == n - runs, f"Incomplete or stale {key} whisker evidence")


def audit(args):
    source = {part: digest(args.cage / (part + ".npz")) for part in PARTS}
    scale = digest(args.cage / "headscale")
    frames, rig = check_study(args.study, args.segments, args.quarters, source)
    ticks, skin, clips = check_recording(args.recorded, args.sweep, args.tracks, source)
    tiers = [summary(folder) for folder in (args.whiskers, args.dense)]
    for dense, data in zip((False, True), tiers):
        check_fan(data, dense, source, scale, (frames, rig, 1), (ticks, skin, len(clips)))
    require(tiers[0]["strands"] == tiers[1]["strands"] == 64 and
            0 < tiers[0]["triangles"] < tiers[1]["triangles"], "Unexpected whisker geometry")
    return dict(scope="Offline skin, inserts and whisker tiers on the supplied poses and linear sweeps. "
                      "Does not cover arbitrary in-game blending, wardrobe, blinking or coat.",
                source=source, tracks=digest(args.tracks), frames=frames,
                quarters=3*(frames-1), studyIntervals=frames-1, ticks=ticks,
                recordedIntervals=ticks-len(clips), clips=clips, whiskerTiers=len(tiers))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("cage", "study", "segments", "quarters", "tracks", "recorded",
                "sweep", "whiskers", "dense"):
        parser.add_argument("--" + arg, type=Path, required=True)
    print(json.dumps(audit(parser.parse_args()), indent=2))
