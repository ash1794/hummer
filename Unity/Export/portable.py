"""Package a verified Unity Web release for an HTML5 host without uploading it.

python3 Unity/Export/portable.py checks/director/pair/preview-... checks/publish/review-... [--brotli]

Use --brotli only on a host serving Unity .br files with Content-Encoding: br
and the original MIME types. The default package works on a plain static host.
"""
from hashlib import sha256
from html import unescape
from pathlib import Path
from sys import argv
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json
import subprocess
import re


def require(test, message):
    if not test:
        raise ValueError(message)


def reader(path):
    require(not path.is_symlink() and path.is_file(), "Expected a regular file: " + path.name)
    require(0 < path.stat().st_size <= 200_000_000, "Bad size: " + path.name)
    return path.read_bytes()


def check_private(name, data):
    # Check the actual uncompressed player too. Removing NULs catches UTF-16
    # handles at either byte alignment in otherwise binary Unity resources.
    plain = data.replace(b"\0", b"").lower()
    if name.endswith((".html", ".js", ".svg", ".txt")):
        # Catch new payment providers without mistaking the email domains
        # required in license notices for handles.
        require(not re.search(rb"[\w.-]{1,64}@[a-z][a-z0-9]{1,31}(?![\w.-])", plain),
                "Unexpected personal information")
    require(not re.search(rb"@(?:icici|upi|okaxis|okicici|okhdfcbank|oksbi|ybl|ibl|axl|paytm|"
                          rb"ptyes|ptaxis|pthdfc|ptsbi|apl|axisbank|hdfcbank|sbi)|upi://|\.codex-attachments", plain),
            "Unexpected personal information")


def compressed(source, original):
    # Check the exact bytes already approved, including on a concurrent repackage.
    payload = reader(source.with_name(source.name + ".br"))
    decoded = subprocess.run(
        ["node", "-e", "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"],
        input=payload, check=True, stdout=subprocess.PIPE)
    require(decoded.stdout == original, "Stale compressed file " + source.name)
    return payload


def portal_shell(html, folder):
    # Strip whole tags, regardless of indentation, line endings or attribute order.
    html = re.sub(r"""<script\s+id\s*=\s*["']hummer-stats["']\s*>.*?</script\s*>\s*""",
                  "", html, flags=re.I | re.S)
    require(not re.search(r"stats\.ash1794\.me|plausible|hummer-stats", html, re.I), "Unexpected analytics")
    html = re.sub(r"""<(?:meta|link)\s+(?=[^>]*\b(?:name|property|rel)\s*=\s*["']"""
                  r"""(?:hummer-india|(?:twitter|og):[^"']+|canonical)["'])[^>]*>\s*""",
                  "", html, flags=re.I)
    html = html.replace("<head>", '<head>\n<meta name="hummer-portal" content="1">', 1)
    html = html.replace("/unity/" + folder, "./Build")
    html = html.replace("/unity/terms.txt", "./terms.txt").replace("/unity/licenses.txt", "./licenses.txt")
    for name in ("hummer.webp", "hummer.svg"):
        html = html.replace("/" + name, "./" + name)
    require("const build = './Build'" in html, "Player path is absolute")
    # Reject unexpected URLs anywhere, including JS, metadata and CSS.
    decoded = unescape(html)
    require(not re.search(r"""(?:https?|wss?|javascript):|["'\x60]\s*//|(?:href|src|content|action)\s*=\s*["']?\s*/|"""
                          r"""url\(\s*["']?\s*/|hummer-india|@@\w+@@""", decoded, re.I),
            "Unexpected link or payment information")
    check_private("index.html", decoded.encode())
    return html.encode()


def package(preview, output, brotli=False):
    if output.exists() or output.is_symlink():
        raise FileExistsError("Choose a new output directory")
    root = preview / "unity"
    for directory in (preview, root, root / "build"):
        require(not directory.is_symlink() and directory.is_dir(), "Expected a regular preview directory")
    html = reader(root / "index.html").decode("utf8")
    ids = re.findall(r"const build = '/unity/build/([a-f0-9]{24})'", html)
    require(len(ids) == 1, "Expected the packaged Unity shell")
    uid = ids[0]
    folder = "build/" + uid
    for directory in (root / folder, root / folder / "fonts"):
        require(not directory.is_symlink() and directory.is_dir(), "Expected a regular build directory")
    inputs = ["Web.data", "Web.wasm", "Web.framework.js", "Web.loader.js",
              "fonts/newsreader-latin-wght-normal.woff2", "fonts/newsreader-latin-wght-italic.woff2",
              "fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2"]
    # Keep the loader and fonts in their original formats.
    files = {}
    for rel in inputs:
        source = root / folder / rel
        data = reader(source)
        if rel == "Web.wasm":
            require(data.startswith(b"\0asm"), "Invalid Unity release")
        if rel == "Web.data":
            require(data.startswith(b"UnityWebData1.0\0"), "Invalid Unity release")
        if rel == "Web.framework.js":
            require("<head>" in html and b"hummer-portal" in data, "Embedded player support missing")
        if brotli and rel in ("Web.data", "Web.framework.js", "Web.wasm"):
            check_private(rel, data)
            token = "build + '/" + rel + "'"
            require(html.count(token) == 1, "Unknown loader configuration")
            html = html.replace(token, "build + '/" + rel + ".br'")
            files["Build/" + rel + ".br"] = compressed(source, data)
        else:
            files["Build/" + rel] = data
    for name in ("hummer.webp", "hummer.svg"):
        files[name] = reader(preview / name)
    for name in ("licenses.txt", "terms.txt"):
        files[name] = reader(root / name)
    files["terms.txt"] = files["terms.txt"].replace(
        b"https://hummer.ash1794.me/unity/licenses.txt", b"See licenses.txt in this game package.")
    files["index.html"] = portal_shell(html, folder)
    for name, data in files.items():
        require(0 < len(data) <= 200_000_000 and len(name) < 240, "Bad size or path " + name)
        check_private(name, data)
    require(len(files) <= 1000 and sum(map(len, files.values())) <= 500_000_000, "HTML5 file limits")
    if brotli:
        require(sum(map(len, files.values())) <= 50_000_000, "Portal initial load exceeds 50 MB")
    require(b"Unity 6000." in files["licenses.txt"] and b"Newsreader" in files["licenses.txt"],
            "Missing Unity or font notices")
    profile = "unity-br" if brotli else "html5"
    output.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(prefix=".hummer-", dir=output.parent) as temporary:
        stage = Path(temporary) / "package"
        stage.mkdir()
        report = write_package(stage, uid, profile, files)
        if output.exists() or output.is_symlink():
            raise FileExistsError("The output directory was created during packaging")
        stage.rename(output)
    print(uid, report["compressed"], report["expanded"], len(files), report["sha256"])


def write_package(output, uid, profile, files):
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
    report = {"unity": uid, "profile": profile, "archive": archive.name, "sha256": sha256(archive.read_bytes()).hexdigest(),
              "compressed": archive.stat().st_size, "expanded": sum(map(len, files.values())),
              "files": {k: {"size": len(v), "sha256": sha256(v).hexdigest()} for k, v in files.items()}}
    (output / "distribution.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


if __name__ == "__main__":
    require(len(argv) == 3 or (len(argv) == 4 and argv[3] == "--brotli"), __doc__)
    package(Path(argv[1]), Path(argv[2]), len(argv) == 4)
