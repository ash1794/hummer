"""Build a trial mesh and a *separate*, editor-only palette fixture.

No source photos, recorded gameplay or serialized Python objects enter Resources.
"""
import argparse
import json
from pathlib import Path
import shutil
import struct
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / name) for name in ("portrait", "posing")]
import assembly
import runtime_features as features
from coat import export_coat
from articulation.mouth import mouth
sys.path.insert(0,str(HERE / "whiskers"))
import export_whiskers
from retarget import AXES, SCALE
from study import PARTS

# Layout must match FittedSurface.cs. Keep source precision on UV seams, thin lids
# and deformation weights. Do not quantize a corner onto the other side of a fold.
LAYOUT = np.dtype([
    ("p", "<f4", 3), ("n", "<f4", 3), ("t", "<f4", 4), ("color", "u1", 4),
    ("uv", "<f4", 2), ("id", "<f4", 4), ("weight", "<f4", 4),
    ("feature", "<f4", 4), ("blink", "<f4", (3,3)), ("shutN", "<f4", 3)
])
SAMPLES = (("registration",89), ("gaits",338), ("turns",228), ("sit_stop",180),
           ("groom",154), ("charged_jump",92), ("rest_cycle",2486))


def unit(v):
    return v / np.maximum(1e-20, np.linalg.norm(v, axis=1, keepdims=True))


def normals(v, f, fallback):
    a,b,c = v[f].transpose(1,0,2)
    weighted = np.cross(b-a, c-a)
    n = np.zeros_like(v)
    for corner in f.T:
        np.add.at(n, corner, weighted)
    return np.where((np.linalg.norm(n, axis=1) < 1e-15)[:,None], fallback, unit(n))


def split(uv):
    # Only split vertices on actual chart boundaries. Average the tangent within
    # the same chart. Duplicates keep the exact same weights and blink positions.
    original = uv["f"].ravel()
    key = np.column_stack((original, uv["uv"].reshape(-1,2), uv["tangent"][:,:,3].ravel()))
    _, first, remap = np.unique(key, axis=0, return_index=True, return_inverse=True)
    src, remap = original[first], remap.ravel()
    result = np.zeros(len(src), dtype=LAYOUT)
    result["p"], result["n"] = uv["v"][src], uv["n"][src]
    result["color"] = 255
    result["uv"] = key[first,1:3]
    tangents = np.zeros((len(src),3))
    np.add.at(tangents, remap, uv["tangent"].reshape(-1,4)[:,:3])
    n = result["n"]
    result["t"][:,:3] = unit(tangents - np.sum(tangents*n, axis=1, keepdims=True)*n)
    result["t"][:,3] = key[first,3]
    result["feature"][:,3] = 2.
    if not np.array_equal(src[remap], original):
        raise ValueError("UV split changed the surface")
    return result, src, remap.reshape(-1,3)


def shapes(points, keys, src, faces):
    d = (keys[1:] - keys[:1]).transpose(1,0,2)
    points["blink"] = d[src]
    moving = (np.abs(points["blink"]).max(axis=(1,2)) > 1.e-7)
    points["shutN"] = points["n"]
    points["shutN"][moving] = normals(keys[-1], faces, np.zeros_like(keys[-1]))[src[moving]]


def updated(cage, uv, expression):
    if expression is None:
        return uv, None
    sys.path.insert(0,str(HERE.parent / "form"))
    with np.load(expression, allow_pickle=False) as keys:
        version = 17 if "sha256.expression17.py" in keys else 16
    if version == 17:
        import expression17 as field
    else:
        import expression as field
    from test_expression import readback, exercise, checks
    import unittest
    result = readback(cage,expression,version)
    checks.setUpModule()
    try:
        exercise(cage,result)
    finally:
        unittest.doModuleCleanups()
    basis = field.alar_patch(uv["v"], np.load(cage / "body.npz")["f"])
    return dict(uv, base_n=uv["n"], v=result["body.v"],
                n=field.transport(uv["v"], uv["n"], basis)), result


def geometry(cage, uv, ids, weights, refined=None):
    times, keys = features.blink_keys(cage)
    if refined is not None:
        if not np.array_equal(times,refined["blink.times"]):
            raise ValueError("Expression and eyelid timing differ")
        keys = {name:refined[name+".blink"] for name in keys}
    body, src, triangles = split(uv)
    body["id"], body["weight"] = ids[src], weights[src]
    shapes(body, keys["body"], src, uv["f"])
    body, src, triangles = mouth(body, src, triangles)
    pieces, faces = [body], [triangles]
    sources = {"body":src}
    for name, raw in features.build(cage).items():
        if refined is not None:
            if not np.array_equal(raw["v"],refined[name+".base.v"]):
                raise ValueError("Mismatched feature registration")
            raw = dict(raw,v=refined[name+".v"],n=refined[name+".n"])
        part = features.pack(raw)
        data = np.zeros(len(part["v"]), dtype=LAYOUT)
        data["p"], data["n"] = part["v"], part["n"]
        data["shutN"] = data["n"]
        data["color"] = 255
        data["color"][:,:3] = np.rint(np.clip(part["c"],0,1) * 255)
        data["feature"][:,:3], data["feature"][:,3] = part["rest"], part["surface"]
        data["weight"][:,0] = 1.
        data["id"][:,0] = 13
        if name in keys:
            shapes(data, keys[name], part["source"], raw["f"])
        faces.append(part["f"]+sum(map(len,pieces)))
        pieces.append(data)
        sources[name] = part["source"]
    v, f = np.concatenate(pieces), np.concatenate(faces)
    if len(v) > 65535 or f.min()<0 or f.max()>=len(v):
        raise ValueError("Invalid fitted surface")
    if not all(np.isfinite(v[k]).all() for k in v.dtype.names):
        raise ValueError("Nonfinite vertex field")
    # Vertex-shader reflection is invisible to Unity's winding correction.
    # Reverse once for the entire assembly, retaining each 0-2 diagonal.
    return v, f[:, [0,2,1]].astype("<u2"), times, sources


def audited(cage, motion):
    summary = json.loads((motion / "summary.json").read_text())
    if not summary["allTicks"] or summary["failed"] or summary["ticks"] != summary["sourceTicks"]:
        raise ValueError("Need a clean complete source replay")
    for name in PARTS:
        assembly.require(cage/(name + ".npz"), summary["source"][name])
    for file in ("skin.npz", "frames.jsonl"):
        assembly.require(motion / file, summary["output"][file])
    with np.load(motion / "skin.npz", allow_pickle=False) as raw:
        s = {k:raw[k] for k in ("ids","weights","axes","unitsPerActorUnit","origin","head",
                                "skin","clip","tick","names","body.v","body.f")}
    if (not np.array_equal(s["axes"], AXES) or s["unitsPerActorUnit"] != SCALE or s["head"]!=13
            or s["skin"].shape != (summary["ticks"],87,4,4)
            or not np.isfinite(s["skin"]).all() or np.max(np.abs(s["weights"].sum(1)-1.)) > 2e-6
            or s["ids"].max()>=87 or s["ids"].min()<0 or s["weights"].min()<0):
        raise ValueError("Bad actor bind or invalid palette")
    return s


def export(cage, bake, atlas, motion, out, tier="mobile", expression=None, stride=1):
    if stride<1:
        raise ValueError("Specify a positive coat sweep stride")
    data = audited(cage, motion)
    uv = assembly.maps(cage, bake, atlas, tier)
    assembly.matching(uv, data["body.v"], data["body.f"])
    uv,refined = updated(cage,uv,expression)
    v, f, times, sources = geometry(cage, uv, data["ids"], data["weights"],refined)
    actor = np.eye(4)
    actor[:3,:3] = AXES.T/SCALE
    actor[:3,3] = AXES.T@data["origin"]/SCALE
    out.mkdir(parents=True,exist_ok=False)
    assets = out / "Resources"
    assets.mkdir()
    with (assets / "FittedSurface.bytes").open("xb") as stream:
        stream.write(struct.pack("<4sIII",b"HFS1",len(v),f.size,LAYOUT.itemsize))
        for block in (actor, times):
            stream.write(block.astype("<f4").tobytes())
        stream.write(v.tobytes())
        stream.write(f.tobytes())
    np.savez_compressed(out / "original-index.npz", **sources)
    whisker = None if refined is None else {k:refined["whisker."+k] for k in ("v","n")}
    with (assets/"FittedFans.bytes").open("xb") as stream:
        export_whiskers.write(stream,cage,uv,data["ids"],data["weights"],part=whisker)
    with (assets/"FittedLocks.bytes").open("xb") as stream:
        locks = export_coat.write(stream,cage,uv,data["ids"],data["weights"],
                                  poses=data["skin"][::stride],refined=refined)
    # These palettes are only used by editor comparisons. The game never loads them.
    with (out / "fixtures.bin").open("xb") as stream:
        stream.write(struct.pack("<I",len(SAMPLES)))
        for clip,tick in SAMPLES:
            index, = np.flatnonzero((data["clip"]==clip) & (data["tick"]==tick))
            stream.write(struct.pack("<I",int(index)))
            stream.write(data["skin"][index].astype("<f4").tobytes())
    shutil.copyfile(atlas / f"albedo-{tier}.png", assets / "FittedAlbedo.png")
    shutil.copyfile(bake / "normal.png", assets / "FittedNormal.png")
    report = dict(scope="Offline replacement surface. Sample playback is not a live solver.",
                  tier=tier, calibration=assembly.digest(motion/"skin.npz"),
                  fixtures=assembly.digest(out/"fixtures.bin"),
                  actor=actor.tolist(), samples=SAMPLES, vertices=len(v), triangles=len(f),
                  expression=None if expression is None else assembly.digest(expression),
                  locks=locks, coatStride=stride, fullSourcePoseSweep=stride==1,
                  sources={str(folder.name):assembly.digest(folder / file) for folder,file in
                           [(cage,"retopo.json"),(bake,"report.json"),(atlas,"albedo.json"),(motion,"summary.json")]},
                  files={p.name:assembly.digest(p) for p in sorted(assets.iterdir())})
    (out/"export.json").write_text(json.dumps(report,indent=2)+"\n")
    print(len(v),len(f),LAYOUT.itemsize,assembly.digest(assets/"FittedSurface.bytes"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cage","bake","atlas","motion","out"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--tier",choices=("desktop","mobile"),default="mobile")
    parser.add_argument("--expression",type=Path)
    parser.add_argument("--stride",type=int,default=1,help="Diagnostic only when larger than 1")
    export(**vars(parser.parse_args()))
