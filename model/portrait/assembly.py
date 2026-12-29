"""Join a frozen cage, UV bake, colour bake and verified motion without changing indices."""

import hashlib
import json
from pathlib import Path

import numpy as np


def digest(path):
    with Path(path).open("rb") as stream:
        h = hashlib.sha256()
        for block in iter(lambda: stream.read(1 << 20), b""):
            h.update(block)
        return h.hexdigest()


def require(path, expected):
    if digest(path) != expected:
        raise ValueError(f"Inputs changed since their audit: {path.name}")


def triangles(quads):
    if quads.ndim != 2 or quads.shape[1] != 4:
        raise ValueError("Expected the frozen quad order")
    return quads[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)


def matching(uv, v, f):
    if not np.array_equal(uv["v"], v) or not np.array_equal(uv["f"], triangles(f)):
        raise ValueError("The UV atlas uses a different surface or diagonal")
    loops = uv["uv"]
    if loops.shape != (len(f) * 2, 3, 2) or not np.isfinite(loops).all():
        raise ValueError("Missing UV corner")
    if np.min(loops) < 0.0 or np.max(loops) > 1.0:
        raise ValueError("Atlas range")
    b, c = (loops[:, k] - loops[:, 0] for k in (1, 2))
    if np.any(b[:, 0] * c[:, 1] <= b[:, 1] * c[:, 0]):
        raise ValueError("Flipped or collapsed UV triangle")


def scale_match(cage, master, albedo):
    """Do not place lashes, markings and scalp roots in different skull spaces."""
    path = cage / "headscale"
    require(path, master["artifacts"]["headscale"])
    value = float(path.read_text())
    if not np.isfinite(value) or value <= 0 or value != master["headscale"] or value != albedo["headscale"]:
        raise ValueError("Mismatched head scale in the fitted body or colour bake")


def maps(cage, bake, atlas, variant):
    normal = json.loads((bake / "report.json").read_text())
    albedo = json.loads((atlas / "albedo.json").read_text())
    master = json.loads((cage / "retopo.json").read_text())
    scale_match(cage, master, albedo)
    if master["source"]["master/Hummer.npz"] != normal["inputs"]["Hummer.npz"]:
        raise ValueError("Normal map comes from another sculpt")
    for name in ("body.npz", "Nose.npz", "Eye.L.npz", "Eye.R.npz"):
        require(cage / name, master["artifacts"][name])
    for source in (normal, albedo):
        require(cage / "body.npz", source["inputs"]["body.npz"])
        if any(source["uv"][key] for key in ("positive_overlap_pairs", "flips")):
            raise ValueError("Fix the atlas before rendering")
    require(bake / "body-uv.npz", normal["files"]["body-uv.npz"])
    require(bake / "body-uv.npz", albedo["inputs"]["body-uv.npz"])
    require(bake / "normal.png", normal["files"]["normal.png"])
    require(atlas / f"albedo-{variant}.png", albedo["maps"][variant]["file_sha256"])
    require(Path(__file__).with_name("pigment.py"), albedo["inputs"]["pigment.py"])
    with np.load(bake / "body-uv.npz") as raw:
        uv = {k: raw[k] for k in ("v", "f", "uv", "n", "tangent")}
    with np.load(cage / "body.npz") as body:
        matching(uv, body["v"], body["f"])
    return uv


def pose_arrays(cage, motion, frame):
    """Use the exact posed coordinates checked by Blender and independently replay the bind."""
    summary = json.loads((motion / "summary.json").read_text())
    if summary["failedFrames"] or not 1 <= frame <= summary["frames"]:
        raise ValueError("Require a complete, clean motion audit and a frame within it")
    for name in ("skin.npz", "frames.json"):
        require(motion / name, summary["output"][name])
    rows = json.loads((motion / "frames.json").read_text())
    if len(rows) != summary["frames"] or any(
        r["errors"] or r["frame"] != i + 1 for i, r in enumerate(rows)
    ):
        raise ValueError("The pose audit is incomplete")
    capture = np.load(motion / "evaluated.npy", mmap_mode="r")
    if len(capture) != len(rows):
        raise ValueError("The playback has changed length")
    posed = {}
    with np.load(motion / "skin.npz") as skin:
        matrices = skin["skin"][frame - 1]
        (head,) = np.flatnonzero(skin["names"] == "Head")
        rigid = matrices[head, :3]
        if set(skin["parts"]) != {"body", "Nose", "Eye.L", "Eye.R"}:
            raise ValueError("Expected all four fitted pieces")
        offset = 0
        for key in skin["parts"]:
            path = cage / (key + ".npz")
            require(path, summary["source"][key])
            v = skin[key + ".v"]
            with np.load(path) as original:
                if not np.array_equal(v, original["v"]) or not np.array_equal(
                    skin[key + ".f"], original["f"]
                ):
                    raise ValueError(f"{key} bind order changed")
            if key == "body":
                x = np.einsum("ij,ijab->iab", skin["weights"], matrices[skin["ids"], :3])
                replay = np.einsum("ijk,ik->ij", x[:, :, :3], v) + x[:, :, 3]
            else:
                replay = np.einsum("ni,ji->nj", v, rigid[:, :3]) + rigid[:, 3]
            part = capture[frame - 1, offset : offset + len(v)].copy()
            if part.shape != replay.shape or not np.isfinite(part).all() or not np.isfinite(replay).all():
                raise ValueError(f"Invalid playback for {key}")
            if np.linalg.norm(part - replay, axis=-1).max() > 2e-5:
                raise ValueError(f"Playback mismatch for {key}")
            posed[str(key)] = part
            offset += len(v)
    if offset != capture.shape[1]:
        raise ValueError("Unmapped geometry in pose")
    return posed, rigid.astype("f4"), rows[frame - 1]


def action_frame(points, camera_world, aspect=0.8, margin=0.075):
    """Fit every posed vertex at one focal length. Use the vertical sensor axis."""
    if not (0 < margin < 0.5 and 0 < aspect <= 1):
        raise ValueError("Expected a portrait aspect and a margin on each side")
    camera = np.asarray(camera_world, dtype="f8")
    if camera.shape != (4, 4) or not np.isfinite(camera).all():
        raise ValueError("Invalid camera matrix")
    view = np.linalg.inv(camera)
    lo, hi = np.full(2, np.inf), np.full(2, -np.inf)
    for frame in points:
        xyz = np.asarray(frame)
        if xyz.ndim != 2 or xyz.shape[1] != 3 or not len(xyz) or not np.isfinite(xyz).all():
            raise ValueError("Expected finite 3D points per frame")
        p = np.einsum("ij,kj->ik", xyz, view[:3, :3]) + view[:3, 3]
        if not np.isfinite(p).all() or np.any(p[:, 2] >= -1e-6):
            raise ValueError("Action passes behind camera")
        xy = p[:, :2] / -p[:, 2:3]
        lo = np.minimum(lo, xy.min(axis=0))
        hi = np.maximum(hi, xy.max(axis=0))
    if np.any(hi <= lo):
        raise ValueError("Missing or collapsed action")
    ratio = (1 - 2 * margin) * np.min(np.array([aspect, 1.]) / (hi - lo))
    return float(ratio), (lo + hi) * (ratio / 2)


def rotations(rest, faces, pose):
    """Fit one proper rotation to the deformed edge neighbourhood of each root.

    Sharing a rotation at common vertices keeps the comb continuous at the
    atlas seams. Excluding stretch avoids growing longer hair over a bend.
    """
    if pose.shape != rest.shape or not np.isfinite(pose).all():
        raise ValueError("Invalid pose")
    i, j = faces.ravel(), np.roll(faces, -1, axis=1).ravel()
    a = rest[j].astype("f8") - rest[i]
    b = pose[j].astype("f8") - pose[i]
    cov = np.zeros((len(rest), 3, 3), "f8")
    # Boundary roots need the incoming edge too. On a closed body the two
    # accumulations differ only by cyclic ordering of the same neighbours.
    pairs = b[:, :, None] * a[:, None, :]
    np.add.at(cov, i, pairs)
    np.add.at(cov, j, pairs)
    u, s, vt = np.linalg.svd(cov)
    if np.any(s[:, 1] < 1.0e-16):
        raise ValueError("No rotation at an isolated or collapsed root")
    u[:, :, -1] *= np.sign(np.linalg.det(u @ vt))[:, None]
    return (u @ vt).astype("f4")


def follow(points, bases, tri, bary, pose, rotation):
    """Transport the neutral curves, including their shallow follicle offset."""
    base = np.einsum("ni,nij->nj", bary, pose[tri])
    blend = np.einsum("ni,nijk->njk", bary, rotation[tri])
    result = base[:, None] + np.einsum("nij,nbj->nbi", blend, points - bases[:, None])
    result[:, :, 2] = np.maximum(0.0015, result[:, :, 2])
    return np.ascontiguousarray(result, dtype="f4")
