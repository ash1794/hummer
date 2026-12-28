"""Bundle the local viewer, Luau source and verified game exports. Never walk checks/."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[2]
build = root / "checks/spark"
archive = build / "Hummer-Spark-local.zip"
manifest = json.loads((build / "manifest.json").read_text())
files = {item["file"]: item for item in manifest["files"]}
names = {
    "Hummer.luau", "map.json", "assets/SourceNotices.txt",
    "assets/Cover.jpg", "assets/Portrait.jpg", "assets/Journal.png", "assets/HummerWing.png",
    "assets/Campus.glb", "assets/Hummer.glb", "assets/garden.wav", "assets/golden-hour.wav", "assets/purr.wav",
    *(f"assets/{x}.ttf" for x in ("Reading", "Display", "Slant", "Heading")),
    *(f"assets/mew{i}.mp3" for i in range(10)),
    *(f"assets/Students-{i}.glb" for i in range(8)),
    *(f"assets/Friend-{x}.glb" for x in ("Chai", "Toofan", "Nimbu", "Footnote", "Miso")),
    *(f"assets/Room-{x}.glb" for x in ("library", "dining", "lecture", "commons", "auditorium", "student")),
}
if names != files.keys() or len(names) != len(manifest["files"]) or manifest.get("status") != "local":
    raise ValueError("Review the export list before packaging")
items = {build / name for name in names | {"Preview.luau", "manifest.json", "AdventureData.luau", "Ground.luau"}}
for folder, paths in {
    "Spark": ("README.md", "SPARK-EDITOR.md"),
    "Spark/src": ("Motor.luau", "Camera.luau", "Adventure.luau", "Class.luau", "Game.luau", "SparkAdapter.luau"),
    "Spark/tools": ("serve.mjs", "assemble.mjs", "hero.md", "LUAU-LICENSE.txt"),
    "Spark/preview": ("index.html", "app.js", "style.css", "scene.js", "Frame.luau"),
    "Spark/node_modules/luau-web": ("LICENSE", "src/index.js", "src/lib/Luau.Web.JSPI.js", "src/lib/Luau.Web.Asyncify.js"),
    "node_modules/three": ("LICENSE", "build/three.module.js", "build/three.core.js", "examples/jsm/loaders/GLTFLoader.js",
                           "examples/jsm/utils/BufferGeometryUtils.js", "examples/jsm/utils/SkeletonUtils.js"),
}.items():
    items.update(root / folder / path for path in paths)

def write(package, name, data):
    info = ZipInfo(name)
    info.external_attr = 0o100644 << 16
    package.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=4)

temp = archive.with_suffix(".zip.tmp")
checksums = {}
with ZipFile(temp, "w") as package:
    for path in sorted(items):
        if path.resolve() != path or not path.is_file():
            raise ValueError(f"Unverified path {path.name}")
        name = path.relative_to(root).as_posix()
        data = path.read_bytes()
        digest = sha256(data).hexdigest()
        entry = files.get(name.removeprefix("checks/spark/"))
        if entry and (entry["sha256"] != digest or entry["bytes"] != len(data)):
            raise ValueError(f"Stale output {name}")
        if any(value in data for value in (b"/Users/", b".codex-attachments/", b"-----BEGIN PRIVATE KEY")):
            raise ValueError(f"Review private data in {name}")
        write(package, name, data)
        checksums[name] = digest
    write(package, "README.txt", b"Hummer on Campus - Game by ash1794\n\nExtract this folder. Run node Spark/tools/serve.mjs here and open http://127.0.0.1:5497/ on this computer.\nSee Spark/README.md for instructions. Local preview only.\n")
    write(package, "SHA256SUMS", "".join(f"{digest}  {name}\n" for name, digest in checksums.items()).encode())
with ZipFile(temp) as package:
    if set(package.namelist()) != checksums.keys() | {"README.txt", "SHA256SUMS"}:
        raise ValueError("Unlisted file")
    for name, digest in checksums.items():
        if sha256(package.read(name)).hexdigest() != digest:
            raise ValueError(f"Corrupted output {name}")
temp.replace(archive)
print(f"{archive.name} · {len(files)} exports · {len(checksums)} verified files · {archive.stat().st_size/1e6:.1f} MB")
