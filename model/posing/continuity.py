"""Bound intersections and foldovers between consecutive sampled skin positions.

Only piecewise-linear vertex interpolation is covered. Clips are independent.
Use --sample only for internal diagnosis, never for promotion.
"""

import argparse
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace

import numpy as np

from recorded import replay
from study import PARTS, digest
import verify

HERE = Path(__file__).resolve().parent
PORTRAIT = HERE.parent / "portrait"
sys.path.insert(0, str(PORTRAIT))
import test_features as sweep  # noqa: E402


def intervals(clips, ticks, indices, partial=False):
    """Return disjoint inclusive runs. Never teleport between clips or over missing frames."""
    if len(clips) < 2 or len(clips) != len(ticks) or len(clips) != len(indices):
        raise ValueError("Incomplete frame labels")
    if len(np.unique(indices)) != len(indices) or np.any(ticks < 0) or np.any(indices < 0):
        raise ValueError("Unordered frame input")
    same = clips[1:] == clips[:-1]
    consecutive = (np.diff(indices) == 1) & (np.diff(ticks) == 1)
    if not partial:
        if not np.array_equal(indices, np.arange(len(indices))) or np.any(same & ~consecutive):
            raise ValueError("Missing ticks in complete run")
        if len(np.unique(clips)) != 1 + np.count_nonzero(~same):
            raise ValueError("Unexpected split inside a clip")
    runs = []
    i = 0
    for end in [*np.flatnonzero(~(same & consecutive)), len(indices)-1]:
        if end > i:
            runs.append((int(i), int(end)))
        elif not partial:
            raise ValueError("Clip has no interval")
        i = end + 1
    if not runs:
        raise ValueError("No consecutive frames")
    return runs


def prepare(folder, partial):
    file = folder / "skin.npz"
    signature = digest(file)
    if not partial:
        report = json.loads((folder / "summary.json").read_text())
        if (not report["allTicks"] or report["failed"] or
                report["sourceTicks"] != report["ticks"] or
                report["output"]["skin.npz"] != signature or
                report["output"]["frames.jsonl"] != digest(folder / "frames.jsonl")):
            raise ValueError("Need the original complete, clean recorded audit")
    with np.load(file) as a:
        if tuple(a["parts"]) != PARTS:
            raise ValueError("Unexpected assembly")
        parts = {name: {key: a[name+"."+key] for key in ("v","f","z")} for name in PARTS}
        vertices = np.concatenate([p["v"] for p in parts.values()])
        m = a["skin"]
        ids, w = a["ids"], a["weights"]
        head = int(a["head"])
        ticks, clips, indices = a["tick"], a["clip"], a["indices"]
        if not partial and (len(ticks) != report["ticks"] or
                            set(clips) != set(report["clips"]) or
                            any(np.count_nonzero(clips == k) != c["ticks"] for k,c in report["clips"].items())):
            raise ValueError("Wrong recorded clip lengths")
        if (m.ndim != 4 or m.shape[2:] != (4,4) or len(m) != len(ticks) or
                not np.isfinite(m).all() or not np.isfinite(vertices).all() or
                not 0 <= head < m.shape[1] or a["names"][head] != "neck_8"):
            raise ValueError("Invalid pose palette")
        if (w.shape != ids.shape or w.shape != (len(parts["body"]["v"]),4) or
                w.min() < 0 or not np.isfinite(w).all() or ids.min() < 0 or
                ids.max() >= m.shape[1] or np.max(abs(w.sum(1)-1)) > 2e-6):
            raise ValueError("Invalid influence table")
    extra = len(vertices) - len(w)
    w = np.vstack((w,np.tile(np.array([1,0,0,0], w.dtype),(extra,1))))
    ids = np.vstack((ids,np.full((extra,4),head,ids.dtype)))
    return SimpleNamespace(v=vertices, ids=ids, weights=w, matrices=m, parts=parts,
                           clips=clips, ticks=ticks, key=signature,
                           runs=intervals(clips,ticks,indices,partial))


def compile_guard(path):
    sweep.verify = verify
    sweep.library = path.resolve()
    subprocess.run([os.environ.get("CXX","c++"), "-std=c++17", "-O3", "-ffp-contract=off",
                    "-shared", "-fPIC", "-I", HERE, PORTRAIT/"blink_sweep.cpp", "-o", path],check=True)


def carried(mesh, frame):
    """Repeat the pose verifier's skinned orientation for each corner."""
    return np.einsum("mij,mkj->mki",frame[mesh.f].mean(axis=1),mesh.normals)


def segment(sensor, mesh, start, end, n0, n1):
    short, long, turn, fold = sweep.interval_bounds(start,end,mesh.f,mesh.lengths,n0,n1)
    count, first = sensor.unresolved(start,end)
    result = {}
    if count:
        result.update(pairs=count, first=first, zones=[str(mesh.zones[i//2]) for i in first])
    if (not np.isfinite([short,long,turn,fold]).all() or
            short < .25 or long > 1.75 or turn <= 0 or fold <= 0):
        result.update(edgeMin=float(short), edgeMax=float(long),
                      minTurn=float(turn), minFold=float(fold))
    return result


def run(folder, out, workers, partial=False):
    src = prepare(folder,partial)
    out.mkdir(parents=True,exist_ok=False)
    compile_guard(out/"sweep.so")
    mesh = verify.Surface(src.parts, sweep.library)
    total = sum(j-i for i,j in src.runs)

    def check(pair):
        # Each task needs its own mutable BVH.
        guard = sweep.Sweep(mesh.v, mesh.t)
        a,b = pair
        before, axes = replay(src,src.matrices[a])
        n0 = carried(mesh, axes)
        errors = []
        for i in range(a,b):
            after, axes = replay(src,src.matrices[i+1])
            n1 = carried(mesh, axes)
            error = segment(guard,mesh,before,after,n0,n1)
            if error:
                errors.append(dict(clip=str(src.clips[i]),tick=int(src.ticks[i]),**error))
            before, n0 = after, n1
        return dict(clip=str(src.clips[a]),start=int(src.ticks[a]),
                    end=int(src.ticks[b]),intervals=b-a,errors=errors)

    chunks = [(i,min(i+24,b)) for a,b in src.runs for i in range(a,b,24)]
    done = 0
    errors = []
    with ThreadPoolExecutor(workers) as pool, (out/"runs.jsonl").open("x") as log:
        for result in pool.map(check,chunks):
            log.write(json.dumps(result)+"\n")
            log.flush()
            done += result["intervals"]
            errors.extend(result["errors"])
            if result["errors"] or done%200 < result["intervals"] or done == total:
                print(done,"of",total,"unresolved",len(errors),flush=True)
    if done != total or (not partial and total != len(src.ticks)-len(set(src.clips))):
        raise ValueError("Lost intervals")
    report = dict(scope="Linear vertex interpolation only. Consecutive recorded ticks within clips. "
                  "Fitted body, both eyes and nose. No hairs, attachments, engine transforms or extrapolation.",
                  partial=partial, frames=len(src.ticks), intervals=done, runs=len(src.runs),
                  skin=src.key, log=digest(out/"runs.jsonl"), errors=errors,
                  tools={x.name:digest(x) for x in [Path(__file__), HERE/"verify.py", HERE/"recorded.py",
                         HERE/"contact.cpp", PORTRAIT/"test_features.py", PORTRAIT/"blink_sweep.cpp"]})
    (out/"summary.json").write_text(json.dumps(report,indent=2)+"\n")
    if errors:
        raise ValueError(f"{len(errors)} intervals require inspection")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--workers", type=int, choices=range(1,33), default=4)
    p.add_argument("--sample", action="store_true", help="Allow partial trials and gaps for diagnostics")
    a = p.parse_args()
    run(a.folder,a.out,a.workers,a.sample)

