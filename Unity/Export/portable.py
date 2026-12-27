"""Package a verified Unity Web release for an HTML5 host without uploading it.

python3 Unity/Export/portable.py checks/director/pair/preview-... checks/publish/review-... [--brotli]

Use --brotli only on a host serving Unity .br files with Content-Encoding: br
and the original MIME types. The default package works on a plain static host.
"""
from hashlib import sha256
from pathlib import Path
from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json
import subprocess
import re


def require(test, message):
    if not test:
        raise ValueError(message)


def compressed(source):
    # Use the same decoder as the existing Node build pipeline. Verify identity
    # before shipping only the smaller variant, without the plain fallback.
    packed = source.with_name(source.name + ".br")
    require(packed.is_file() and not packed.is_symlink(), "Missing Brotli player file")
    payload = packed.read_bytes()
    decoded = subprocess.run(
        ["node", "-e", "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"],
        input=payload, check=True, stdout=subprocess.PIPE)
    require(decoded.stdout == source.read_bytes(), "Stale compressed file " + str(source.name))
    return payload


def package(preview, output, brotli=False):
    root = preview / "unity"
    reader = lambda f: f.read_bytes()
    html = (root / "index.html").read_text()
    ids = re.findall(r"const build = '/unity/build/([a-f0-9]{24})'", html)
    require(len(ids) == 1, "Expected the packaged Unity shell")
    uid = ids[0]
    folder = "build/" + uid
    inputs = ["Web.data", "Web.wasm", "Web.framework.js", "Web.loader.js",
              "fonts/newsreader-latin-wght-normal.woff2", "fonts/newsreader-latin-wght-italic.woff2",
              "fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2"]
    # Keep the loader and fonts in their original formats.
    files = {}
    for rel in inputs:
        source = root / folder / rel
        require(source.is_file() and not source.is_symlink(), "Missing player resource " + rel)
        if brotli and rel in ("Web.data", "Web.framework.js", "Web.wasm"):
            token = "build + '/" + rel + "'"
            require(html.count(token) == 1, "Unknown loader configuration")
            html = html.replace(token, "build + '/" + rel + ".br'")
            files["Build/" + rel + ".br"] = compressed(source)
        else:
            files["Build/" + rel] = reader(source)
    for name in ("hummer.webp", "hummer.svg"):
        files[name] = reader(preview / name)
    for name in ("licenses.txt", "terms.txt"):
        files[name] = reader(root / name)
    files["terms.txt"] = files["terms.txt"].replace(
        b"https://hummer.ash1794.me/unity/licenses.txt", b"See licenses.txt in this game package.")
    # The player disables external challenge links and its fullscreen toggle.
    require("<head>" in html and b"hummer-portal" in reader(root / folder / "Web.framework.js"),
            "Embedded player support missing")
    # Never ship the owner's measurement script to third-party hosts.
    html = re.sub(r'<script id="hummer-stats">.*?</script>\s*', '', html, flags=re.S)
    require("stats.ash1794.me" not in html and "plausible" not in html.lower(), "Unexpected analytics")
    html = html.replace("<head>", '<head>\n<meta name="hummer-portal" content="1">', 1)
    html = re.sub(r'^<(?:meta (?:name="(?:hummer-india|twitter:[^"]*)"|property="og:[^"]*")|link rel="canonical")[^\n]*\n',
                  '', html, flags=re.M)
    html = html.replace("/unity/" + folder, "./Build")
    html = html.replace("/unity/terms.txt", "./terms.txt").replace("/unity/licenses.txt", "./licenses.txt")
    for name in ("hummer.webp", "hummer.svg"):
        html = html.replace("/" + name, "./" + name)
    require("const build = './Build'" in html, "Player path is absolute")
    require(not re.search(r'(?:href|src)=["\'](?:https?:|/)|url\([\'"]?/|hummer-india|@icici|@@BUILD@@',
                          html, re.I), "Unexpected link or payment information")
    files["index.html"] = html.encode()
    for name, data in files.items():
        require(0 < len(data) <= 200_000_000 and len(name) < 240, "Bad size or path " + name)
        require(b"@icici" not in data and b".codex-attachments" not in data, "Unexpected personal information")
    require(len(files) <= 1000 and sum(map(len, files.values())) <= 500_000_000, "HTML5 file limits")
    require(reader(root / folder / "Web.wasm")[:4] == b"\0asm" and
            reader(root / folder / "Web.data").startswith(b"UnityWebData1.0\0"), "Invalid Unity release")
    if brotli:
        require(sum(map(len, files.values())) <= 50_000_000, "Portal initial load exceeds 50 MB")
    require(b"Unity 6000." in files["licenses.txt"] and b"Newsreader" in files["licenses.txt"],
            "Missing Unity or font notices")
    output.mkdir(exist_ok=False, parents=True)
    profile = "unity-br" if brotli else "html5"
    archive = output / ("Hummer-on-Campus-" + profile + "-" + uid + ".zip")
    with ZipFile(archive, "x") as pack:
        for name in sorted(files):
            info = ZipInfo(name)
            info.external_attr = 0o100644 << 16
            pack.writestr(info, files[name], compress_type=ZIP_DEFLATED, compresslevel=9)
    # The smoke test serves the contents extracted from this exact file.
    with ZipFile(archive) as pack:
        require(set(pack.namelist()) == set(files), "Unexpected entry")
        require(all(pack.read(k) == v for k, v in files.items()), "Packaged byte mismatch")
        pack.extractall(output / "game")
    report = {"unity": uid, "profile": profile, "archive": archive.name, "sha256": sha256(reader(archive)).hexdigest(),
              "compressed": archive.stat().st_size, "expanded": sum(map(len, files.values())),
              "files": {k: {"size": len(v), "sha256": sha256(v).hexdigest()} for k, v in files.items()}}
    (output / "distribution.json").write_text(json.dumps(report, indent=2) + "\n")
    print(uid, report["compressed"], report["expanded"], len(files), report["sha256"])


if __name__ == "__main__":
    require(len(argv) == 3 or (len(argv) == 4 and argv[3] == "--brotli"), __doc__)
    package(Path(argv[1]), Path(argv[2]), len(argv) == 4)
