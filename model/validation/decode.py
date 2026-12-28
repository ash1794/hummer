"""Decode a disposable Unity run and check the matrices against native BakeMesh."""
from pathlib import Path
import argparse
import csv
import hashlib
import json
import numpy as np

PARTS = ("Hummer coat", "Hummer features and plume", "Hummer scarf")
BONES = 116
SAMPLES = 216
SCALE = np.float32(.37)
FPS = 60


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def table(path):
    with path.open() as f:
        return list(csv.DictReader(f, delimiter="\t"))


def read(raw):
    frame_meta = table(raw / "frames.tsv")
    bones = table(raw / "bones.tsv")
    if [int(b["index"]) for b in bones] != list(range(BONES)):
        raise ValueError("Joint order changed")
    out = {}
    for k in frame_meta[0]:
        kind = str if k in ("clip", "state", "phase", "take", "lead_a", "lead_b", "input") else (
            np.int32 if k in ("tick", "sprint", "landed", "grounded", "lick") else np.float32
        )
        out[k] = np.array([r[k] for r in frame_meta], dtype=kind)
    out["time"] = out["tick"].astype(np.float64) / FPS
    out["names"] = np.array([b["name"] for b in bones])
    out["parents"] = np.array([b["parent"] for b in bones], dtype=np.int32)
    out["paths"] = np.array([b["path"] for b in bones])
    out["parts"] = np.array(PARTS)
    out["scale"] = SCALE
    out["fps"] = np.int32(FPS)
    out["bindposes"] = np.fromfile(raw / "bind.bin", "<f4").reshape(3, BONES, 4, 4)
    # Each renderer can bind a different rest mesh. The first, Hummer coat,
    # carries the full character skeleton in authored mesh coordinates.
    out["rest"] = np.linalg.inv(out["bindposes"][0])
    out["rest"][:, :3] *= SCALE
    data = np.fromfile(raw / "poses.bin", "<f4").reshape(len(frame_meta), -1)
    offset = 0
    for field, dims in (
        ("actor", (4, 4)), ("pivot", (4, 4)), ("pose", (BONES, 4, 4)),
        ("paw_world", (4, 3)), ("toe_world", (4, 3)), ("gaze", (4,)), ("whiskers", (4,)),
    ):
        n = int(np.prod(dims))
        out[field] = data[:, offset:offset+n].reshape((len(frame_meta), *dims))
        offset += n
    if data.shape[1] != offset or not np.isfinite(data).all():
        raise ValueError("Frame stride or floating-point data invalid")
    return out


def probe_data(raw):
    fields = [("id", "<i4"), ("v", "<f4", 3), ("idx", "<i4", 4), ("w", "<f4", 4)]
    vertices = np.fromfile(raw / "probes.bin", np.dtype(fields)).reshape(2, SAMPLES)
    bakes = np.fromfile(raw / "bakes.bin", np.dtype([("frame", "<i4"), ("v", "<f4", (2, SAMPLES, 3))]))
    return dict(frame=bakes["frame"], baked=bakes["v"], **{k: vertices[k] for k, *_ in fields})


def bake_errors(d, probes):
    """Compare actual native skinning against computed post-IK bone transforms."""
    frames = probes["frame"]
    errors = []
    for part in range(2):
        indices = probes["idx"][part]
        weights = probes["w"][part]
        vertices = probes["v"][part]
        skin = d["pose"][frames] @ d["bindposes"][part]
        blends = (skin[:, indices] * weights[None, :, :, None, None]).sum(2)
        predicted = (blends[:, :, :3, :3] @ vertices[None, :, :, None])[..., 0] + blends[:, :, :3, 3]
        pivot = d["pivot"][frames, None]
        # Unity 6000.7.1f1's baked vertices include the common uniform
        # ancestor scale. This is the same conversion as StandingClay.cs.
        observed = (pivot[..., :3, :3] @ (probes["baked"][:, part, :, :, None] / SCALE))[..., 0]
        observed += pivot[..., :3, 3]
        errors.append(np.linalg.norm(predicted - observed, axis=-1))
    return np.array(errors)


def validate(d, probes):
    if len(set(d["paths"])) != BONES or np.any(d["parents"] >= np.arange(BONES)):
        raise ValueError("Ambiguous bone hierarchy")
    error = bake_errors(d, probes)
    if not np.isfinite(error).all() or np.max(error) > .0001:
        raise ValueError(f"BakeMesh disagrees with pose matrices by {np.max(error)}")
    paws = [26, 40, 54, 68]
    forward = d["pose"][:, paws][:, :, :3, 2]
    center = d["pose"][:, paws][:, :, :3, 3]
    offset = forward * (SCALE / np.linalg.norm(forward, axis=-1, keepdims=True))
    paw_errors = {}
    for field, lead in (("paw_world", .045), ("toe_world", .086)):
        actor = d["actor"][:, None]
        pos = center + offset * lead
        direct = (actor[..., :3, :3] @ pos[..., None])[..., 0] + actor[..., :3, 3]
        err = np.linalg.norm(direct - d[field], axis=-1)
        if np.max(err) > .0001:
            raise ValueError(f"Joint transform does not reproduce {field}")
        paw_errors[field] = float(np.max(err))
    clips = {}
    for clip in dict.fromkeys(d["clip"]):
        subset = np.flatnonzero(d["clip"] == clip)
        if not np.array_equal(d["tick"][subset], np.arange(len(subset))):
            raise ValueError(f"Missing ticks in {clip}")
        clips[str(clip)] = {
            "start": int(subset[0]), "stop": int(subset[-1] + 1),
            "ticks": len(subset), "takes": sorted(set(d["take"][subset]) - {""}),
            "phases": sorted(set(d["phase"][subset]) - {""}),
            "lick_ticks": int(np.sum(d["lick"][subset])),
            "landings": d["tick"][subset[d["landed"][subset] != 0]].tolist(),
        }
    for clip in ("jump", "charged_jump"):
        if set(clips[clip]["phases"]) != {"gather", "rise", "fall", "land"} or not clips[clip]["landings"]:
            raise ValueError(f"Incomplete motor jump in {clip}")
    if "standFromSit" not in clips["sit_rise"]["takes"] or not clips["rest_cycle"]["lick_ticks"]:
        raise ValueError("Missing executed rise or grooming strokes")
    if not (np.max(d["turn"]) > .3 and np.min(d["turn"]) < -.3 and np.max(d["speed"]) > .9):
        raise ValueError("Insufficient steering or speed")
    for name in ("sit_reverse", "sit_stop"):
        ids = np.flatnonzero((d["clip"] == name) & (d["input"] != ""))
        if not len(ids) or not d["lead_a"][ids[0] - 1] or d["lead_a"][ids[0]]:
            raise ValueError(f"Expected interrupted seat departure in {name}")
    return {
        "frames": len(d["clip"]), "fps": FPS, "clips": clips, "probed_ticks": len(probes["frame"]),
        "native_positions": int(error.size), "native_max_error": float(np.max(error)),
        "native_p99_error": float(np.percentile(error, 99)), "max_contact_error": paw_errors,
    }


def write(raw, out):
    d = read(raw)
    probes = probe_data(raw)
    stats = validate(d, probes)
    out.mkdir(parents=True, exist_ok=False)
    np.savez_compressed(out / "tracks.npz", **d)
    np.savez_compressed(out / "probes.npz", **probes)
    summary = {
        "coordinates": {
            "axes": "Unity left-handed X right, Y up, Z forward. Column vectors, matrices indexed [row,column].",
            "units": "Gameplay actor units. The .37 rig scale is included in pose, pivot and rest.",
            "pose": "Per-tick bone-local to actor, with all local helpers, pivot, IK and procedural transforms.",
            "actor": "Actor to Unity world. actor @ pivot maps mesh to world. actor @ pose maps bone to world.",
            "pivot": "Renderer local to actor. The three renderers share the moving Body pivot.",
            "rest": "Bone to actor for authored body bind, scale(.37) @ inverse(bindposes[0]).",
            "skin": "For replacement vertices in actor bind space, pose @ inverse(rest). For original mesh vertices, pose @ bindposes[part].",
            "parents": "Source joint parents. -1 means Body pivot. Full Unity paths include two extra Lid plane helpers.",
            "clock": "tick starts at zero after each clip's first update. time is tick / 60. state is the Pose argument, take is the executed take. Empty take uses the procedural locomotion mixer.",
            "contacts": "paw_world and toe_world in Unity world, ordered joints 26,40,54,68. Offsets +.045 and +.086 along paw forward in unscaled rig units.",
        },
        "bones": table(raw / "bones.tsv"),
        "landmarks": {
            "limb_order": ["hind +X", "hind -X", "fore +X", "fore -X"],
            "limbs": [[n + off for off in (0, 4, 8, 12, 13)] for n in (13, 27, 41, 55)],
            "tail": list(range(69, 98)),
            "trunk": [0, 101, 100, 99, 1, 98, 2], "scapula": [102, 103],
        },
        "sha256": {p.name: digest(p) for p in sorted(out.glob("*.npz"))}, **stats,
    }
    (out / "tracks.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps({k: v for k, v in stats.items() if k != "clips"}, indent=2))
    return summary


if __name__ == "__main__":
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("raw", type=Path)
    cmd.add_argument("out", type=Path)
    args = cmd.parse_args()
    write(args.raw, args.out)
