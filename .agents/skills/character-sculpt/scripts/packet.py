#!/usr/bin/env python3
"""Create a local blind comparison. Serve only the packet/ child directory."""
import argparse
import hashlib
import html
import json
from pathlib import Path
import re
import secrets
import struct
import zlib

SIGNATURE = bytes.fromhex("89504e470d0a1a0a")
# Blender's embedded scene name and timestamps can give the choice away.
# Preserve the compressed pixel stream and color profile byte for byte.
EXCLUDE = {b"tEXt", b"iTXt", b"zTXt", b"eXIf", b"tIME"}


def public_png(path):
    data = path.read_bytes()
    if not data.startswith(SIGNATURE):
        raise ValueError(f"Expected PNG: {path.name}")
    pos, result, size, image = 8, bytearray(SIGNATURE), None, False
    while pos + 12 <= len(data):
        length, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 12 + length
        if end > len(data) or zlib.crc32(data[pos+4:end-4]) != int.from_bytes(data[end-4:end], "big"):
            raise ValueError(f"Corrupt PNG: {path.name}")
        if kind == b"IHDR" and length == 13 and pos == 8:
            size = struct.unpack_from(">II", data, pos + 8)
        if kind == b"IDAT":
            image = True
        if kind not in EXCLUDE:
            result += data[pos:end]
        if kind == b"IEND" and not length and image and size and min(size) > 0:
            return size, result
        pos = end
    raise ValueError(f"Incomplete PNG: {path.name}")


def create(left, right, dest, views, references):
    sources = [left.resolve(), right.resolve()]
    if sources[0] == sources[1]:
        raise ValueError("Choose two distinct input folders")
    if not views or len(set(views)) != len(views) or not references:
        raise ValueError("Provide unique view names and at least one reference")
    if dest.exists() or any(s in dest.resolve().parents for s in sources):
        raise ValueError("Choose a new output folder outside the render folders")
    if any(not re.fullmatch("[a-zA-Z0-9_-]+", name) for name in views):
        raise ValueError("Use simple view names without file extensions")
    if secrets.randbelow(2):
        sources.reverse()
    record = dict(order=dict(zip("AB", map(str, sources))), images={})
    assets, rows = {}, []
    def add_image(filename, src, label):
        size, content = public_png(src)
        record["images"][filename] = dict(dimensions=size, sha256=hashlib.sha256(content).hexdigest())
        assets[filename] = content
        return f'<figure><figcaption>{html.escape(label)}</figcaption><a href="{filename}"><img alt="{html.escape(label)}" src="{filename}"></a></figure>'
    for i, ref in enumerate(references, 1):
        rows.append(add_image(f"ref-{i}.png", ref, f"Reference {i}"))
    same = True
    for i, name in enumerate(views, 1):
        row = [f'<h2>{i} · {html.escape(name)}</h2><section>']
        a, b = f"A{i}.png", f"B{i}.png"
        for code, folder in zip("AB", sources):
            row.append(add_image(f"{code}{i}.png", folder / (name + ".png"), code))
        if record["images"][a]["dimensions"] != record["images"][b]["dimensions"]:
            raise ValueError(f"{name}: render sizes differ, recapture with locked camera settings")
        same = same and assets[a] == assets[b]
        rows.append("".join(row) + "</section>")
    if same:
        raise ValueError("Every frame is identical. Confirm both assets were loaded")
    page = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Character comparison</title><style>
body{max-width:1560px;margin:auto;padding:18px;font:18px system-ui;color:#253137;background:#faf9f5}
img{display:block;width:100%;height:auto}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
figure{margin:0 0 16px}figcaption,h2{font:600 20px system-ui;margin:16px 0 8px}
@media(max-width:650px){section{grid-template-columns:100%}}</style><body>""" + "".join(rows) + "</body></html>"
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    packet = dest / "packet"
    packet.mkdir()
    for name, contents in assets.items():
        (packet / name).write_bytes(contents)
    (packet / "index.html").write_text(page, encoding="utf-8")
    (dest / "private-key.json").write_text(json.dumps(record, indent=2)+"\n", encoding="utf-8")
    return packet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("left", "right", "dest"):
        parser.add_argument(arg, type=Path)
    parser.add_argument("--views", nargs="+", required=True)
    parser.add_argument("--reference", dest="references", nargs="+", type=Path, required=True)
    packet = create(**vars(parser.parse_args()))
    print("Review only:", packet)


if __name__ == "__main__":
    main()
