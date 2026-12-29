"""Fit a reusable, closed quad cage to Hummer's standing sculpt."""

import argparse
import importlib.util
import json
import platform
from pathlib import Path

import numpy as np
import scipy
from distances import measure
from features import eye, nose
from fit import clear_webs, fit_lips, fit_relief
from frame import register
from limbs import leg, tail
from net import Cage, catmull, conformance, ease_corners, fair, vnorm
from spine import axial
from surface import Surface, compile_library
from webbing import medial_web
from wire import sheet

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
STUDY = HERE.parent / "form/study.py"
PARTS = ["control", "body", "Eye.L", "Eye.R", "Nose"]


def station_table(master):
    table = master / "body.hpp"
    return table if table.is_file() else HERE.parent / "form/body.hpp"


def build(s, master, facial_fit=False):
    c = Cage(s)
    c.stations = station_table(master)
    base, holes = axial(c, facial_fit)
    for sign, (a, b) in zip([1, -1], holes, strict=True):
        leg(c, a, sign, False)
        leg(c, b, sign, True)
    tail(c, base)
    return c.join()


def save(out, name, p, f, zone, mob, groups):
    p = p.astype("f4")
    cos, _ = conformance(p, f, zone, name, True)
    if not np.isfinite(cos).all() or np.any(cos <= 0):
        raise ValueError(f"Folded or invalid quad on {name}")
    np.savez(
        out / (name + ".npz"),
        v=p,
        n=vnorm(p.astype(float), f).astype("f4"),
        f=f.astype("i4"),
        z=zone,
        m=mob,
        **{"g." + k: i for k, i in groups.items()},
    )


def make(master, out, forepaw_web=False, facial_fit=False, nasal_span=False):
    out.mkdir(exist_ok=False, parents=True)
    compile_library(out.parent / ".bvh")
    scale = float((master / "headscale").read_text())
    if not np.isfinite(scale) or scale <= 0:
        raise ValueError("Expected a positive skull scale")
    (out / "headscale").write_text(f"{scale}\n")
    with np.load(master / "Hummer.npz") as d:
        v, n, f = d["v"], d["n"], d["f"]
    with Surface(v=register(v, scale, True), n=n, f=f) as s:
        p, f, zone, mob, groups = build(s, master, facial_fit)
        p = fair(p, f, mob, s, nstep=22)
        p = clear_webs(ease_corners(p, f), f)
        p[:, 2] = np.maximum(v[:, 2].min(), p[:, 2])
        save(out, "control", register(p, scale), f, zone, mob, groups)
        p, f, zone, mob, groups = catmull(p, f, zone, mob, groups)
        ref = fair(p, f, mob, s, nstep=5, first=0.36)
        p = ease_corners(0.93 * ref + 0.07 * p, f)
        p = fit_relief(p, f, zone, s, steps=7)
        if facial_fit:
            p = fit_lips(p, f, zone, s)
        p[:, 2] = np.maximum(v[:, 2].min(), p[:, 2])
        p = register(p, scale)
        if forepaw_web:
            p, web = medial_web(p, f, groups, s)
            (out / "web.json").write_text(json.dumps(web, indent=2, allow_nan=False) + "\n")
            print("Medial forepaw web", web)
        save(out, "body", p, f, zone, mob, groups)
    # Fit the inserts against both stored surfaces at Blender precision.
    with (
        Surface(master / "Nose.npz") as s,
        Surface(out / "body.npz") as body,
        Surface(out / "control.npz") as control,
    ):
        with np.load(out / "control.npz") as data:
            for sign, label in ((1, "L"), (-1, "R")):
                lid = register(control.v[data["g.Lid." + label]], scale, True)
                p, f, zone, mob, groups = eye(sign, lid, body, control, scale)
                save(out, "Eye." + label, register(p, scale), f, zone, mob, groups)
        save(out, "Nose", *nose(s, body, control, scale, facial_fit, nasal_span))


def study_helpers():
    # Use the sculpt workflow's executable lookup, subprocess runner and hashes.
    spec = importlib.util.spec_from_file_location("standing_study", STUDY)
    study = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(study)
    return study


def fingerprint(master, study):
    code = [
        *sorted(p for p in HERE.glob("*.py") if not p.name.startswith("test_")),
        HERE / "spatial.cpp",
        STUDY,
        study.AUDIT,
        HERE.parent / "intended-character.json",
    ]
    table = station_table(master)
    files = {str(p.relative_to(ROOT)): p for p in code}
    files.update({"master/" + name: master / name for name in ("headscale", "Hummer.npz", "Nose.npz")})
    files["master/body.hpp" if table.parent == master else "model/form/body.hpp"] = table
    return {key: study.digest(path) for key, path in files.items()}


def review(master, out, forepaw_web=False, facial_fit=False, nasal_span=False):
    study = study_helpers()
    blender = study.blender()
    source = fingerprint(master, study)
    make(master, out, forepaw_web, facial_fit, nasal_span)
    study.run([*blender, HERE / "inspect_mesh.py", "--", out], out / "reload.log")
    fit = measure(master, out)
    for name in ["control", "body"]:
        sheet(out, out / f"{name}-wire.png", [name, *PARTS[2:]])
    if source != fingerprint(master, study):
        raise RuntimeError("Inputs changed during the fitting study. Rebuild under a new name")
    artifacts = [name + ".npz" for name in PARTS] + [
        "headscale",
        "Hummer-retopo.blend",
        "mesh.json",
        "fit.json",
        "control-wire.png",
        "body-wire.png",
    ]
    if forepaw_web:
        artifacts.append("web.json")
    report = {
        "scope": "Registered standing pose only. Artistic review, skinning, animation and runtime checks remain separate.",
        "command": "python3 -B model/retopo/make.py MASTER OUTPUT"
        + (" --forepaw-web" if forepaw_web else "")
        + (" --facial-fit" if facial_fit else "")
        + (" --nasal-span" if nasal_span else ""),
        "environment": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scipy": scipy.__version__,
            "blender": json.loads((out / "mesh.json").read_text())["blender"],
        },
        "headscale": float((out / "headscale").read_text()),
        "split": [[0, 1, 2], [0, 2, 3]],
        "source": source,
        "artifacts": {name: study.digest(out / name) for name in artifacts},
    }
    (out / "retopo.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print("Stored", out / "retopo.json")
    print("Master to body RMS", fit["body"]["master_vertices_to_fitted"]["rms"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("master", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument(
        "--forepaw-web",
        action="store_true",
        help="Try the inner left toe refit and require better distance and bend measurements",
    )
    parser.add_argument(
        "--facial-fit",
        action="store_true",
        help="Fit the raised outer eye corners and the closed mouth of the revised head",
    )
    parser.add_argument(
        "--nasal-span",
        action="store_true",
        help="Extend the nose over the bridge and septum of the revised muzzle",
    )
    args = parser.parse_args()
    review(args.master.resolve(), args.out.resolve(), args.forepaw_web, args.facial_fit, args.nasal_span)
