"""Seal one trial without shipping the editor fixtures, recordings or fit cache."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile

GEOMETRY = {"FittedSurface.bytes", "FittedLocks.bytes", "FittedFans.bytes",
            "FittedAlbedo.png", "FittedNormal.png"}
RUNTIME = GEOMETRY | {"FittedElastic.bytes", "FittedTargets.bytes"}
HERE = Path(__file__).resolve().parent


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def require(condition, issue):
    if not condition:
        raise ValueError(issue)


def checked_files(packet, expected, names):
    root = packet/"Resources"
    require(set(expected) == names and {p.name for p in root.iterdir()} == names,
            "Resource set differs from contract")
    files = {}
    for name in sorted(names):
        source = root/name
        require(source.is_file() and not source.is_symlink() and digest(source) == expected[name],
                "Missing or replaced resource "+name)
        files[Path("Resources")/name] = source
    return files


def verify(packet):
    info = json.loads((packet/"manifest.json").read_text())
    require(info["format"] == 1 and info["fullSourcePoseSweep"] is True, "Partial packet")
    require(digest(packet/"fixtures.bin") == info["fixtures"], "Changed editor-only fixture")
    return checked_files(packet, info["files"], RUNTIME)


def assemble(geometry, fit, nap, out):
    source = json.loads((geometry/"export.json").read_text())
    require(source["coatStride"] == 1 and source["fullSourcePoseSweep"] is True and
            source["expression"] and source["locks"] > 0, "Incomplete geometry or coat sweep")
    files = checked_files(geometry, source["files"], GEOMETRY)
    fixtures = geometry/"fixtures.bin"
    require(digest(fixtures) == source["fixtures"], "Changed palette fixture")
    inputs = json.loads((fit/"inputs.json").read_text())
    require(inputs["reference"] == source["calibration"], "Solver references a different skin")
    runs = {}
    for kind in ("candidate", "holdout"):
        log = fit/kind/"summary.json"
        report = json.loads(log.read_text())
        require(report["stride"] == 1 and report["samples"] > 0 and
                report["failures"] == [] and bool(report["excluded"]) == (kind=="holdout"),
                "Unverified solver "+kind)
        if kind == "candidate":
            require(report["extraSamples"] > 0 and report["referenceSamples"] > 0,
                    "Missing unseen or original tracks")
            raw = (fit/kind/"fit.bin").read_bytes()
            index = len(raw) - report["solverBytes"]
            require(raw.startswith(b"TGT1") and index > 4 and raw[index:index+4] == b"1LOS" and
                    hashlib.sha256(raw[index:]).hexdigest() == report["solverSHA256"],
                    "Mismatched solver sections")
        else:
            require(report["extraSamples"] == 0 and set(report["excluded"]) == set(report["clips"]),
                    "Incomplete withheld clips")
        runs[kind] = digest(log)
    tuft = json.loads((nap/"undercoat.json").read_text())
    color = nap/("albedo-"+source["tier"]+".png")
    require(tuft["tier"] == source["tier"] and tuft["input"] == source["files"]["FittedAlbedo.png"]
            and digest(color) == tuft["output"] and digest(HERE/"nap/fibres.cpp") == tuft["fibres"]
            and digest(HERE/"nap/bake_nap.py") == tuft["source"], "Undercoat changed")
    files[Path("Resources/FittedAlbedo.png")] = color
    if out.exists():
        raise FileExistsError(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        target = Path(tmp)/"ready"
        resources = target/"Resources"
        resources.mkdir(parents=True)
        for relative, source_file in files.items():
            shutil.copyfile(source_file, target/relative)
        shutil.copyfile(fixtures, target/"fixtures.bin")
        (resources/"FittedTargets.bytes").write_bytes(raw[:index])
        (resources/"FittedElastic.bytes").write_bytes(raw[index:])
        manifest = dict(format=1, fullSourcePoseSweep=True, fixtures=source["fixtures"],
                        sources=dict(geometry=digest(geometry/"export.json"),
                                     calibration=digest(fit/"inputs.json"), **runs,
                                     undercoat=digest(nap/"undercoat.json")),
                        files={f.name:digest(f) for f in sorted(resources.iterdir())})
        (target/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
        verify(target)
        target.rename(out)
    print("Assembled", digest(out/"manifest.json"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("geometry", "fit", "nap", "out"):
        parser.add_argument(key, type=Path)
    assemble(**vars(parser.parse_args()))
