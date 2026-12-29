"""Re-skin the Unity body, test the hind fold and optionally refit on three poses."""
import argparse
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
LIVE = ROOT / "Unity/Assets/Hummer/Fitted"
sys.path.insert(0, str(ROOT / "model/posing"))
from verify import Contacts, compile_contact  # noqa: E402

HANDLES = np.r_[2:5, 14:24, 25:35, 58:62]
KEYS = (2630, 3205, 4270)


def replay(args):
    for name in ["FittedPlayback.cs", "balance/FittedRest.cs"]:
        if (LIVE / name).read_bytes() != (HERE.parents[1] / name).read_bytes():
            raise ValueError("Playback and model sources differ in " + name)
    scripting = args.unity / "Contents/Resources/Scripting"
    mono = scripting / "MonoBleedingEdge"
    libs = mono / "lib/mono/4.5"
    engine = scripting / "Managed/UnityEngine"
    exe = args.out / "replay.exe"
    compiler = mono / "bin/mono"
    sources = [*sorted((LIVE / "targets").glob("*.cs")), *sorted((LIVE / "solver").glob("*.cs")),
               LIVE / "balance/FittedRest.cs", HERE / "RestReplay.cs"]
    subprocess.run([compiler, libs / "csc.exe", "-nologo", "-warnaserror+", "-optimize+",
                    f"-out:{exe}", f"-r:{engine}/UnityEngine.CoreModule.dll",
                    f"-r:{libs}/Facades/netstandard.dll", *sources], check=True)
    result = args.out / "pose.bin"
    subprocess.run([compiler, exe, LIVE / "Resources", args.fit / "actor.bin", result],
                   env=dict(os.environ, MONO_PATH=str(engine)), check=True)
    return np.memmap(result, dtype="<f4", mode="r").reshape(-1, 9 + 2 * 87 * 12)


def body(path):
    """Unify UV seams by *both* position and influence. Exclude eye and mouth inserts."""
    with (path / "FittedSurface.bytes").open("rb") as f:
        magic, count, indices, stride = struct.unpack("<4sIII", f.read(16))
        if (magic, stride) != (b"HFS1", 148):
            raise ValueError("Unsupported surface packet")
        f.read(80)
        data = np.fromfile(f, "<f4", count * 37).reshape(count, 37)
        faces = np.fromfile(f, "<u2", indices).reshape(-1, 3)
    coat = data[:, 24] >= 2
    keys = np.r_[0:3, 13:21]
    _, index, inv = np.unique(data[coat][:, keys], axis=0, return_index=True, return_inverse=True)
    mapping = np.full(count, -1, dtype=np.int32)
    mapping[coat] = inv.ravel()
    tri = mapping[faces[coat[faces].all(axis=1)]]
    surf = data[coat][index]
    if len(tri) != 2 * len(surf) - 4:
        raise ValueError("Unexpected body topology")
    return surf[:, :3].astype(float), tri, surf[:, 13:17].astype(int), surf[:, 17:21].astype(float)


def lengths(z, edges):
    return np.linalg.norm(z[edges[:, 0]] - z[edges[:, 1]], axis=1)


def normals(z, tris):
    a, b, c = z[tris].transpose(1, 0, 2)
    return np.cross(b - a, c - a)


def audit(args, table, records):
    v, f, ids, weights = body(LIVE / "Resources")
    weighted = np.column_stack([v, np.ones(len(v))])[:, None] * weights[:, :, None]
    def skin(m):
        return np.einsum("nkaj,nkj->na", m[ids], weighted)
    # test_solve.py appends the bind reset and a replay of the last actor.
    if len(table) == len(records) + 2:
        if not np.array_equal(table[-1], table[-3]):
            raise ValueError("A reset changed the replayed pose")
        table = table[:-2]
    ref = table[:, 9:].reshape(-1, 2, 87, 3, 4)
    before, after = ref[:, 0], ref[:, 1]
    tuck = table[:, 1] * table[:, 5]
    active = np.flatnonzero(tuck > 0)
    if len(table) != len(records) or not len(active) or not np.any(tuck == 0):
        raise ValueError("Expected both rest and non-rest samples")
    clips = sorted(set(records[i][0] for i in active))
    if not {"nap_interrupt", "wash_wakeup", "rest_cycle"}.issubset(clips):
        raise ValueError("Include the full held-out motion set")
    if not np.array_equal(before[tuck == 0], after[tuck == 0]):
        raise ValueError("Changed an inactive pose")
    fixed = np.setdiff1d(np.arange(87), HANDLES)
    if not np.array_equal(before[:, fixed], after[:, fixed]):
        raise ValueError("Changed a planted paw or unrelated joint")
    keyframes = [records.index(("rest_cycle", tick)) for tick in KEYS]
    bone = ids[np.arange(len(v)), weights.argmax(axis=1)]
    calf = np.isin(bone, np.r_[18:23, 29:34])
    for i in keyframes:
        old_width = np.ptp(skin(before[i])[calf, 0])
        width = np.ptp(skin(after[i])[calf, 0])
        if not (tuck[i] == 1 and .60 < width / old_width < .82):
            raise ValueError(f"Hock no longer tucks in {records[i]}")
    lib = compile_contact(args.out / "contact.so")
    local = threading.local()
    edge = np.unique(np.sort(f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1), axis=0)
    rest = lengths(v, edge)
    def volume(z):
        return np.einsum("ij,ij->", z[f[:, 0]], np.cross(z[f[:, 1]], z[f[:, 2]])) / 6
    neutral = volume(v)

    def evaluate(i):
        if not hasattr(local, "tree"):
            local.tree = Contacts(lib, v, f)
        z = skin(after[i])
        hits = len(local.tree(z))
        ratio = lengths(z, edge) / rest
        a, b = normals(z, f), normals(skin(before[i]), f)
        cosine = np.einsum("ij,ij->i", a, b) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1))
        det = np.linalg.det(after[i, HANDLES, :, :3]).min()
        vol = volume(z) / neutral
        if not (hits == 0 and z[:, 2].min() >= 0 and .25 < ratio.min() and ratio.max() < 1.75
                and .88 <= vol <= 1.12 and det > 0 and cosine.min() > 0):
            raise ValueError(f"Bad fold at {records[i]}: {hits=} {z[:, 2].min()=} "
                             f"{ratio.min()=} {ratio.max()=} {vol=} {det=} {cosine.min()=}")
        return z[:, 2].min(), ratio.min(), ratio.max(), vol, det, cosine.min()

    with ThreadPoolExecutor(args.workers) as pool:
        rows = np.asarray(list(pool.map(evaluate, active)))
    low = rows.min(axis=0)
    report = dict(frames=len(records), affected=len(active), clips=clips, contacts=0,
                  minFloor=low[0], minEdge=low[1], maxEdge=rows[:, 2].max(),
                  minVolume=low[3], minDet=low[4], minNormalDot=low[5])
    if args.refit:
        from rest_fit import calibrate
        calibrate(args.out, LIVE / "Resources", v, ids, weights, HANDLES, edge,
                  [skin(before[i]) for i in keyframes], before[keyframes], after[keyframes])
    text = json.dumps(report)
    (args.out / "audit.json").write_text(text + "\n")
    print(text)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fit", type=Path, help="candidate folder with actor.bin and frames.jsonl")
    parser.add_argument("out", type=Path, help="new local evidence folder")
    parser.add_argument("--unity", type=Path, required=True, help="Unity.app")
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--refit", action="store_true", help="Also reconstruct the sculpt-space correction with SciPy")
    opts = parser.parse_args()
    opts.out.mkdir(parents=True)
    with (opts.fit / "frames.jsonl").open() as frames:
        order = [(r["clip"], r["tick"]) for r in map(json.loads, frames)]
    audit(opts, replay(opts), order)
