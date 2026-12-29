"""Verify a fitted action render at its authored rate before encoding it locally."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "portrait"))
from check_coat import enforce
from wash_gap import lifting_side


def check_gap(report, expected, roots):
    side = lifting_side(expected.get("label", ""))
    bound = report.get("wash_gap")
    if side is None:
        if bound is not None:
            raise ValueError("Unexpected raised-paw evidence")
        return None
    if (not bound or bound.get("side") != side or bound.get("roots") != roots
            or any(not 0 < bound.get("counts", {}).get(k, 0) <= roots for k in ("paw", "jaw"))):
        raise ValueError("Incomplete or mismatched raised-paw coverage")
    low, high, skin, gap = (bound.get(k, np.nan) for k in ("low_jaw", "high_paw", "skin_gap", "gap"))
    if (not np.isfinite([low, high, skin, gap]).all() or not 0 < gap <= skin
            or low <= high or abs(low - high - gap) > 1.e-9):
        raise ValueError("Raised paw and chin did not clear")
    return gap


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_text())


def check_frame(folder, expected, bounds, motion_hash):
    report = read(folder / "render.json")
    if report["frame"] != expected or expected["errors"]:
        raise ValueError(f"{folder.name} does not match the audited pose")
    if report["frame_range"] != bounds or report["inputs"]["summary.json"] != motion_hash:
        raise ValueError(f"{folder.name} uses different movement or framing")
    if report["camera_frame"] is None or report["cameras"]["action"]["sensor"] != "VERTICAL":
        raise ValueError("Missing locked action camera")
    roots = report["roots"]
    guard = report["clearance"]
    if not roots or roots != guard["accepted"] or guard["requested"] != roots + guard["occluded"]:
        raise ValueError("Inconsistent strand audit")
    for method in ("lines", "cubic"):
        audit = read(folder / method / "strands.json")
        if (audit["strands"] != roots or audit["continuous_cubic"] != (method == "cubic")
                or set(audit["contacts"]) != {"Nose", "Eye.R", "Eye.L", "body"}):
            raise ValueError(f"Wrong {method} coat check in {folder.name}")
        enforce(audit)
    stable = {key: report[key] for key in (
        "inputs", "variant", "camera_frame", "cameras", "seed", "samples", "body_triangles",
        "whisker_triangles", "portrait_whiskers"
    )}
    view = report["views"]["action"]
    dims = (view["width"], view["height"])
    image = folder / "action.png"
    with image.open("rb") as stream:
        header = stream.read(24)
    if (header[:8] != bytes.fromhex("89504e470d0a1a0a")
            or header[12:16] != b"IHDR" or struct.unpack(">II", header[16:24]) != dims):
        raise ValueError(f"Wrong image header in {folder.name}")
    stable.update(resolution=dims, requested=guard["requested"])
    return stable, roots, digest(image), check_gap(report, expected, roots)


def verify(sequence, motion, first, last):
    study = read(motion / "summary.json")
    rows = read(motion / "frames.json")
    if study["failedFrames"] or not 1 <= first < last <= len(rows) == study["frames"]:
        raise ValueError("Missing study or invalid range")
    for name in ("skin.npz", "frames.json"):
        if digest(motion / name) != study["output"][name]:
            raise ValueError("Movement changed since audit")
    with np.load(motion / "skin.npz") as rig:
        fps = int(rig["fps"])
    if fps < 1:
        raise ValueError("Invalid frame rate")
    lock = digest(motion / "summary.json")
    reference = None
    strands, files, gaps = [], [], []
    for frame in range(first, last + 1):
        path = sequence / f"f{frame:04d}"
        current, count, sha, gap = check_frame(path, rows[frame-1], [first, last], lock)
        if gap is not None:
            gaps.append((gap, frame))
        if reference is None:
            reference = current
        for key in reference:
            if reference[key] != current[key]:
                raise ValueError(f"Frame {frame} changed {key}")
        strands.append(count)
        files.append(sha)
    return dict(first=first, last=last, fps=fps, frames=len(files), settings=reference,
                total_strands=sum(strands), strand_range=[min(strands), max(strands)], images=files,
                wash_frames=len(gaps), tightest_wash=dict(zip(("gap", "frame"), min(gaps))) if gaps else None,
                scope="Discrete Blender poses, shaft centerlines and raised paw/chin envelopes. No runtime or inter-frame hair guarantee.")


def encode(folder, proof, ffmpeg):
    destination = folder / "action.mp4"
    width, height = proof["settings"]["resolution"]
    if width % 2 or height % 2:
        raise ValueError("Use even dimensions for 4:2:0")
    command = [ffmpeg, "-nostdin", "-v", "error", "-xerror", "-n"]
    subprocess.run(command + [
        "-framerate", str(proof["fps"]), "-start_number", str(proof["first"]),
        "-i", str(folder / "f%04d" / "action.png"), "-frames:v", str(proof["frames"]),
        "-an", "-c:v", "libx264", "-crf", "15", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(destination)
    ], check=True)
    decoded = subprocess.check_output(command + ["-i", str(destination), "-vsync", "0", "-f", "framemd5", "-"])
    if sum(line[:1].isdigit() for line in decoded.splitlines()) != proof["frames"]:
        raise ValueError("Incomplete encoded action")
    proof["video"] = digest(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sequence", type=Path)
    parser.add_argument("motion", type=Path)
    parser.add_argument("first", type=int)
    parser.add_argument("last", type=int)
    parser.add_argument("--ffmpeg", help="Encode and decode-check an MP4 with this FFmpeg executable")
    args = parser.parse_args()
    evidence = verify(args.sequence, args.motion, args.first, args.last)
    if args.ffmpeg:
        encode(args.sequence, evidence, args.ffmpeg)
    (args.sequence / "verification.json").write_text(json.dumps(evidence, indent=2, allow_nan=False) + "\n")
    print(evidence["frames"], "frames at", evidence["fps"], "fps,", evidence["total_strands"], "strand instances")
