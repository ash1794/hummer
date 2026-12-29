"""Offline regression for fitted whiskers, including between-frame contacts.

    python3 -B model/portrait/test_whiskers.py --cage CAGE --out NEW_DIR
    python3 -B model/portrait/test_whiskers.py --cage CAGE --out NEW_DIR \
        --study MOVEMENT --recorded REPLAY

Add --render for the close-portrait mesh.
Use --sample for incomplete recordings. Never join separate clips or gaps.
Use --floor to test physical deflection and the numerical level-floor
response on the same poses. The audit does not invoke the game.
Requires the posing tools' Python environment and a C++17 compiler.
"""

import argparse
import ctypes as ct
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np

if __package__:
    from . import runtime_whiskers as whiskers
else:
    import runtime_whiskers as whiskers

HERE = Path(__file__).resolve().parent
POSING = HERE.parent / "posing"


def compile_guard(output):
    subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-O3", "-ffp-contract=off",
                    "-shared", "-fPIC", "-I", POSING, HERE / "whisker_sweep.cpp", "-o", output],
                   check=True)
    lib = ct.CDLL(str(output.resolve()))
    vec = np.ctypeslib.ndpointer(np.float64, ndim=2, flags="C_CONTIGUOUS")
    tree = (ct.c_void_p, vec, vec)
    lib.whisker_sweep.argtypes = (*tree, *tree, ct.POINTER(ct.c_int))
    lib.whisker_sweep.restype = ct.c_int
    lib.whisker_turn.argtypes = tree
    lib.whisker_turn.restype = ct.c_int
    return lib


def unresolved(lib, tree, start, end, other=None, a=None, b=None):
    if other is None:
        other, a, b = tree, start, end
    for mesh, p, q in ((tree, start, end), (other, a, b)):
        if p.shape != mesh.shape or q.shape != mesh.shape:
            raise ValueError("Wrong sweep vertex count")
    pair = (ct.c_int * 2)()
    if lib.whisker_sweep(tree.tree, start, end, other.tree, a, b, pair):
        return tuple(pair)
    return None


def controls(lib, tree):
    # These triangles have separate vertex tables starting at zero. Neither
    # endpoint nor the midpoint detects the crossing at t = .63.
    a = np.array([[0., 0., 0.], [1., 0., 0.], [0., 1., 0.]])
    b = a*.1 + [.2, .2, -.63]
    c = b + [0., 0., 1.]
    x, y = (tree(p, np.array([[0, 1, 2]])) for p in (a, b))
    for p in (b, (b+c)/2, c):
        if unresolved(lib, x, a, a, y, p, p):
            raise AssertionError("Separated triangles failed")
    if unresolved(lib, x, a, a, y, b, c) != (0, 0):
        raise AssertionError("Missed a crossing between clear samples")
    if lib.whisker_turn(x.tree, a, -a) != 0:
        raise AssertionError("Missed a collapse between clear samples")


def collars(part, skin, faces):
    """Require one outward exit through the first span at its centre and corners."""
    triangles = skin[faces]
    lo, hi = triangles.min(1), triangles.max(1)
    base = np.zeros(len(part["v"]), bool)
    caps = []
    strands = np.unique(part["strand"])
    if len(strands) != 64:
        raise ValueError("Missing whisker strands")
    for strand in strands:
        ids = np.flatnonzero(part["strand"] == strand)
        n = 4 if part["fan"][ids[0]] >= 0 else 3
        base[ids[:n]] = True
        caps.extend([[ids[0], ids[k], ids[k+1]] for k in range(1, n-1)])
        rings = part["v"][ids[:2*n]].astype(float).reshape(2, n, 3)
        box = rings.reshape(-1, 3)
        local = triangles[((hi >= box.min(0)) & (lo <= box.max(0))).all(1)]
        a, b, c = local.transpose(1, 0, 2)
        normal = np.cross(b-a, c-a)
        for start, end in np.concatenate((rings, rings.mean(1, keepdims=True)), 1).transpose(1, 0, 2):
            direction = end-start
            facing = normal @ direction
            valid = np.abs(facing) > 1.e-14
            mat = np.stack((b-a, c-a, np.broadcast_to(-direction, a.shape)), axis=-1)
            u, v, t = np.linalg.solve(mat[valid], (start-a[valid])[..., None])[..., 0].T
            hits = (u >= -1.e-9) & (v >= -1.e-9) & (u+v <= 1+1.e-9) & (t > 0) & (t < 1)
            if (not hits.any() or np.ptp(t[hits]) > 1.e-7
                    or np.any(facing[valid][hits] <= 0)):
                raise ValueError(f"Invalid root or exit on strand {strand}")
    return base, np.array(caps, dtype="i4")


class Guard:
    """Test inserted root segments against moving parts separately from exposed tips."""

    def __init__(self, lib, tree, part, base, caps, skin, faces, mobile):
        self.lib = lib
        v, f = part["v"], part["f"]
        roots = base[f].any(1)
        self.all = tree(v, f)
        self.visible = tree(v, np.vstack((f[~roots], caps)))
        self.bases = tree(v, f[roots])
        self.body = tree(skin, faces)
        self.mobile = tree(skin, mobile)

    def check(self, start, end, label):
        x, a = start
        y, b = end
        if not all(np.isfinite(p).all() for p in (x, y, a, b)):
            raise ValueError(f"Invalid coordinates at {label}")
        if self.lib.whisker_turn(self.all.tree, x, y) >= 0:
            raise ValueError(f"Possible triangle collapse at {label}")
        for name, pair in (
            ("strand", unresolved(self.lib, self.all, x, y)),
            ("surface", unresolved(self.lib, self.visible, x, y, self.body, a, b)),
            ("base", unresolved(self.lib, self.bases, x, y, self.mobile, a, b)),
        ):
            if pair:
                raise ValueError(f"Unresolved {name} pair {pair} at {label}")


def read_cage(cage):
    parts, faces, vertices = {}, [], []
    offset = 0
    for key in ("body", "Nose", "Eye.L", "Eye.R"):
        with np.load(cage / (key + ".npz")) as data:
            part = {k: data[k] for k in ("v", "f", "z")}
        vertices.append(part["v"])
        f = part["f"]
        faces.append(offset + f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3))
        parts[key] = part
        offset += len(part["v"])
    return parts, np.vstack(vertices).astype(float), np.vstack(faces)


def neutral(lib, tree, part, base, caps, skin, faces, inserts):
    guard = Guard(lib, tree, part, base, caps, skin, faces, inserts)
    last = part["v"].astype(float)
    # The two fans can be driven independently. Keep each on its own
    # side of the sagittal plane throughout every linear blend.
    side = np.sign(last[:, 0])
    for p in (.25, .50, .75, 1.):
        pose = whiskers.wash_pose(part, p, p)
        xyz = pose["v"].astype(float)
        if np.any(side * xyz[:, 0] <= 0) or not np.array_equal(xyz[base], last[base]):
            raise ValueError("Whisker crossed the midline or moved its root")
        if not np.allclose(np.linalg.norm(pose["n"], axis=1), 1., atol=2.e-6):
            raise ValueError("Invalid whisker normals")
        guard.check((last, skin), (xyz, skin), f"wash key {p}")
        last = xyz


def playback(cage, parts, folder, study, sample):
    """Return per-frame world coordinates and ranges of adjacent samples."""
    import continuity
    from study import digest

    path = folder / "skin.npz"
    with np.load(path) as data:
        if tuple(data["parts"]) != tuple(parts):
            raise ValueError("Wrong assembly order")
        for name, arrays in parts.items():
            for k, expected in arrays.items():
                if not np.array_equal(data[name+"."+k], expected):
                    raise ValueError(f"Playback does not match {name}.{k}")
        head = int(np.flatnonzero(data["names"] == "Head").item()) if study else int(data["head"])
        fixed = (data["ids"][:, 0] == head) & (data["weights"][:, 0] == 1)
        if study:
            # Check the study provenance once, then replay every sampled
            # vertex against its capture without repeatedly opening the files.
            from assembly import pose_arrays
            pose_arrays(cage, folder, 1)
            capture = np.load(folder/"evaluated.npy", mmap_mode="r")
            matrices, weights, ids = data["skin"], data["weights"], data["ids"]

            def frame(i):
                m = matrices[i]
                rigid = m[head, :3]
                blend = np.einsum("ij,ijab->iab", weights, m[ids, :3])
                body = np.einsum("ijk,ik->ij", blend[:, :, :3], parts["body"]["v"]) + blend[:, :, 3]
                rest = [p["v"] @ rigid[:, :3].T + rigid[:, 3] for p in list(parts.values())[1:]]
                vertices = np.vstack([body, *rest])
                if np.linalg.norm(vertices-capture[i], axis=1).max() > 2.e-5:
                    raise ValueError(f"Study replay mismatch at frame {i+1}")
                return capture[i], rigid

            if len(capture) != len(matrices):
                raise ValueError("Incomplete study playback")
            return frame, fixed, [(0, len(matrices)-1)], digest(path)

    src = continuity.prepare(folder, sample)

    def frame(i):
        return continuity.replay(src, src.matrices[i])[0], src.matrices[i, head, :3]

    return frame, fixed, src.runs, src.key


def floor_bend(xyz):
    """Existing level-floor response in upright sculpt space before interpolation."""
    from retarget import SCALE
    unit = .37 * SCALE
    d = .004 - xyz[:, 2] / unit
    bend = .5 * (d + np.sqrt(d*d + .00025))
    return xyz + bend[:, None] * np.array([0., .78, 1.]) * unit


def check_deflection(before, after):
    """Keep the base fixed and measure the floating-point ring transport."""
    mask = before["fan"] >= 0
    a, b = (p["v"][mask].astype(float).reshape(-1, 4, 3) for p in (before, after))
    ids = before["strand"][mask][::4]
    joins = np.diff(ids) == 0
    base = np.flatnonzero(np.r_[True, ~joins])

    def length(rings):
        return np.linalg.norm(np.diff(rings.mean(1), axis=0)[joins], axis=1)

    def area(rings):
        return np.linalg.norm(np.cross(rings[:, 0]-rings[:, 2],
                                       rings[:, 1]-rings[:, 3]), axis=1) / 2

    if (not np.array_equal(a[base], b[base]) or not np.array_equal(a[base+1], b[base+1])
            or not np.allclose(length(a), length(b), rtol=1.e-5, atol=1.e-7)
            or not np.allclose(area(a), area(b), rtol=.003, atol=1.e-10)
            or not np.allclose(np.linalg.norm(after["n"], axis=1), 1., atol=2.e-6)):
        raise ValueError("Floor deflection changed a root, length, section or unit normal")


def motion(lib, tree, cage, parts, part, base, caps, skin, faces, folder, study, args):
    from concurrent.futures import ThreadPoolExecutor
    from threading import local

    frame, fixed, runs, key = playback(cage, parts, folder, study, args.sample)
    if not fixed[part["source"]].all():
        raise ValueError("Every follicle must follow Head")
    # Only the first span may intersect rigid head skin. Its buried end
    # is capped for the test, so even a transient lifted root is caught.
    fixed = np.pad(fixed, (0, len(skin)-len(fixed)))
    mobile = faces[~fixed[faces].all(1)]
    binding = whiskers.motion_binding(parts["body"])

    def pose(i):
        xyz, head = frame(i)
        rotation, shift = head[:, :3], head[:, 3]
        posed, _ = whiskers.motion_pose(part, xyz, head, binding)
        hair = np.ascontiguousarray(posed["v"] @ rotation.T + shift, dtype=float)
        xyz = np.ascontiguousarray(xyz, dtype=float)
        if not args.floor:
            return (hair, xyz), None, None
        swept = whiskers.floor_pose(posed, head)
        shaped = hair
        if swept is not posed:
            check_deflection(posed, swept)
            shaped = np.ascontiguousarray(swept["v"] @ rotation.T + shift, dtype=float)
        if shaped[:, 2].min() <= 0:
            raise ValueError(f"Ground crossed at index {i}")
        return (hair, xyz), (shaped, xyz), (floor_bend(shaped), xyz)

    context = local()

    def check(bounds):
        if not hasattr(context, "guard"):
            context.guard = Guard(lib, tree, part, base, caps, skin, faces, mobile)
        a, b = bounds
        before = pose(a)
        changed = 0
        control = []
        for i in range(a, b):
            after = pose(i+1)
            label = f"sample indices {i} to {i+1}"
            g = context.guard
            g.check(before[0], after[0], label)
            if args.floor:
                if before[0][0] is not before[1][0] or after[0][0] is not after[1][0]:
                    changed += 1
                    g.check(before[1], after[1], "deflected " + label)
                    # Negative control. The old response alone can flatten
                    # opposite tip walls below the projection guard.
                    pair = unresolved(lib, g.all, floor_bend(before[0][0]), floor_bend(after[0][0]))
                    if pair:
                        control.append((i, pair))
                g.check(before[2], after[2], "floor response " + label)
            before = after
        return b-a, changed, control

    jobs = [(k, min(k+32, b)) for a, b in runs for k in range(a, b, 32)]
    with ThreadPoolExecutor(args.workers) as pool:
        results = list(pool.map(check, jobs))
    count = sum(n for n, _, _ in results)
    if count == 0 or count != sum(b-a for a, b in runs):
        raise ValueError("Missing sweep intervals")
    report = dict(intervals=count, frames=count+len(runs), runs=len(runs), skin=key)
    if args.floor:
        controls = [hit for _, _, errors in results for hit in errors]
        report.update(deflected=sum(n for _, n, _ in results),
                      priorResponseUnresolved=len(controls), firstControl=controls[:1])
    return report


def run(args):
    sys.path.insert(0, str(POSING))
    from verify import Contacts
    from study import digest

    parts, skin, faces = read_cage(args.cage)
    part = whiskers.build(args.cage, render=args.render)["Whiskers"]
    body = parts["body"]
    at_rest, _ = whiskers.motion_pose(part, body["v"], np.eye(4), whiskers.motion_binding(body))
    if any(not np.array_equal(at_rest[k], part[k]) for k in ("v", "n")):
        raise ValueError("Resting body changed the neutral whiskers")
    nbody = 2*len(body["f"])
    base, caps = collars(part, skin, faces[:nbody])
    report = dict(
        scope="Fitted whiskers at seed 941. Four neutral blend intervals. "
              "Motion uses linear world-space interpolation between fitted poses "
              "within each run. No coat or engine playback.",
        levelFloorBend=args.floor, render=args.render,
        strands=len(np.unique(part["strand"])), triangles=len(part["f"]),
        cage={k: digest(args.cage/(k+".npz")) for k in parts},
        headscale=digest(args.cage/"headscale"),
        tools={p.name: digest(p) for p in (
            Path(__file__), HERE/"runtime_whiskers.py", HERE/"whiskers.py",
            HERE/"whisker_sweep.cpp", HERE/"blink_sweep.cpp", POSING/"contact.cpp",
            HERE/"assembly.py", POSING/"continuity.py", POSING/"recorded.py",
            POSING/"retarget.py", POSING/"verify.py")},
    )
    args.out.mkdir(parents=True, exist_ok=False)
    with TemporaryDirectory(dir=args.out) as temp:
        library = Path(temp)/"sweep.so"
        lib = compile_guard(library)

        def tree(v, f):
            return Contacts(library, v, f)

        controls(lib, tree)
        neutral(lib, tree, part, base, caps, skin, faces, faces[nbody:])
        for label, folder in (("study", args.study), ("recorded", args.recorded)):
            if folder:
                result = motion(lib, tree, args.cage, parts, part, base, caps, skin, faces,
                                folder, label == "study", args)
                result["partial"] = label == "recorded" and args.sample
                report[label] = result
                print(label, result["intervals"], "intervals clear", flush=True)
    (args.out/"summary.json").write_text(json.dumps(report, indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cage", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--study", type=Path)
    parser.add_argument("--recorded", type=Path)
    parser.add_argument("--sample", action="store_true")
    parser.add_argument("--floor", action="store_true")
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--workers", type=int, choices=range(1, 33), default=2)
    run(parser.parse_args())
