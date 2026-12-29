"""Match both fitted paw lifts to the same cage, study and frozen contact views."""

import argparse
import json
from pathlib import Path

from contact_review import require
from sequence import check_gap, digest, enforce, read, verify


def check_pairs(data, side, roots):
    require(data["first"] == ["Front paw." + side] and data["second"] == ["Muzzle and mouth"],
            "Wrong opposing hair regions")
    require(data["total"] == roots and len(data["selected"]) == 2 and
            min(data["selected"]) > 0 and sum(data["selected"]) <= roots,
            "Incomplete opposing hair coverage")
    for name in ("lines", "cubic"):
        row = data[name]
        require(row["radiusScale"] == 1 and row["pairs"] == row["spans"] == row["unresolved"] == 0,
                "Intersecting or unresolved hair spans")


def frozen(folder, comparison, pose, inputs, side):
    report = read(folder / "render.json")
    pairs = read(folder / "fur-contact.json")
    source = digest(folder / "Hummer-Fitted.blend")
    require(report["inputs"] == inputs and pairs["bodyHash"] == inputs["body.npz"],
            "Frozen and moving subjects differ")
    require(report["frame"] == pairs["frame"] == pose and pairs["sha256"] == source,
            "Wrong inspection frame or stale scene")
    roots = report["roots"]
    require(roots == report["clearance"]["accepted"] and report["portrait_whiskers"],
            "Wrong groom or missing whiskers")
    gap = check_gap(report, pose, roots)
    check_pairs(pairs, side, roots)
    for kind in ("lines", "cubic"):
        log = read(folder / kind / "strands.json")
        require(log["strands"] == roots and log["continuous_cubic"] == (kind == "cubic")
                and set(log["contacts"]) == {"Nose", "Eye.R", "Eye.L", "body"},
                "Missing frozen coat check")
        enforce(log)
    views = read(comparison / "views.json")
    require(views["source"] == source and views["frame"] == pose["frame"]
            and views["label"] == pose["label"] and views["cameras"] == report["cameras"],
            "Unregistered inspection images")
    for name in ("clay-gap", "coat-gap", "clay-bust", "clay-pose"):
        require(digest(comparison / (name + ".png")) == views["views"][name],
                "Inspection image changed")
    return dict(frame=pose["frame"], scene=source, roots=roots, zoneCounts=pairs["selected"],
                minimumSeparation=gap)


def audit(cage, movement, left, right):
    frames = read(movement / "frames.json")
    baseline = None
    result = {}
    for side, case in (("L", left), ("R", right)):
        sequence, still, views = case
        # Derive the complete lift from the reviewed movement manifest.
        steps = [[p["frame"] for p in frames if p["label"] == name + " " + side]
                 for name in ("Raise", "Wash", "Break contact", "Lower")]
        require([len(s) for s in steps] == [12, 20, 12, 20], "Truncated exercise")
        first, last = steps[0][0], steps[-1][-1]
        require(sum(steps, []) == list(range(first, last+1)), "Missing or reordered action")
        proof = verify(sequence, movement, first, last)
        require(proof["wash_frames"] == proof["frames"] and proof["fps"] == 24, "Incomplete lift")
        inputs = proof["settings"]["inputs"]
        require(inputs["body.npz"] == digest(cage / "body.npz"), "Different fitted cage")
        require(baseline is None or inputs == baseline, "Left and right use different sources")
        baseline = inputs
        for name, signature in inputs.items():
            if name.endswith(".py"):
                path = Path(__file__).resolve().parents[1] / "portrait" / name
                require(Path(name).name == name and digest(path) == signature, "Changed " + name)
        apex = frozen(still, views, frames[steps[1][-1]-1], inputs, side)
        result[side] = dict(apex=apex, frames=proof["frames"], tightest=proof["tightest_wash"],
                            strandInstances=proof["total_strands"])
    return dict(scope="Offline 24 fps. Opposing hair tubes at each apex, full paw and chin "
                      "bounds at authored frames. No claim between hair samples or in Unity.",
                cage=baseline["body.npz"], movement=baseline["summary.json"], sides=result)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("cage", type=Path)
    args.add_argument("movement", type=Path)
    for side in ("left", "right"):
        args.add_argument("--" + side, type=Path, nargs=3, required=True, metavar=("FRAMES", "STILL", "VIEWS"))
    print(json.dumps(audit(**vars(args.parse_args())), indent=2, allow_nan=False))
