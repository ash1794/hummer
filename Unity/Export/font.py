"""Convert the installed web typefaces into deterministic, static player fonts."""
from pathlib import Path
import sys

if len(sys.argv) != 2 or not sys.argv[1]:
    raise SystemExit("Usage: python Unity/Export/font.py <output directory>")

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[2] / "node_modules/@fontsource-variable"
for alias, family, weight, style in [
    ("Reading", "atkinson-hyperlegible-next", 560, "normal"),
    ("Display", "atkinson-hyperlegible-next", 790, "normal"),
    ("Heading", "newsreader", 720, "normal"),
    ("Slant", "newsreader", 570, "italic"),
]:
    path = root / family / "files" / f"{family}-latin-wght-{style}.woff2"
    source = TTFont(path, recalcTimestamp=False)
    axes = {axis.axisTag: axis.defaultValue for axis in source["fvar"].axes}
    axes["wght"] = weight
    face = instantiateVariableFont(source, axes, inplace=True, optimize=True)
    face.flavor = None
    face.recalcTimestamp = False
    # Never alias two variable instances to the same installed family in Unity.
    names = face["name"]
    for record in names.names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = ("Hummer" + alias).encode(record.getEncoding())
        if record.nameID in (2, 17):
            record.string = "Regular".encode(record.getEncoding())
    face.save(out / (alias + ".ttf"))
