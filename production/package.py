"""Deterministic, browser-only archive. No source, logs or build receipts in the ZIP."""
import hashlib
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

def digest(data):
    return hashlib.sha256(data).hexdigest()

def package(root):
    assert re.fullmatch("freeze-[0-9a-f]{7}", root.name)
    folder = root.parent / "distribution"
    folder.mkdir(exist_ok=True)
    output = folder / ("hummer-on-campus-" + root.name[7:] + ".zip")
    entries = {}
    for row in root.with_suffix(".sha256").read_text().splitlines():
        checksum, name = row.split("  ./", 1)
        assert re.fullmatch(r"(?:assets/)?[\w-]+\.[a-z0-9]+", name)
        assert name not in entries
        path = root / name
        assert not path.is_symlink() and path.resolve().is_relative_to(root.resolve())
        entries[name] = checksum
    assert {"index.html", "licenses.txt", "postcard.jpg"} <= entries.keys()
    assert {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()} == entries.keys()
    target = output.with_suffix(".pending")
    with ZipFile(target, "x") as archive:
        for name, checksum in sorted(entries.items()):
            data = (root / name).read_bytes()
            assert digest(data) == checksum
            item = ZipInfo(name, (2026, 12, 26, 0, 0, 0))
            item.external_attr = 0o100644 << 16
            archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        assert archive.testzip() is None and sorted(archive.namelist()) == sorted(entries)
        assert all(digest(archive.read(n)) == entries[n] for n in entries)
    checksum = digest(target.read_bytes())
    if output.exists():
        assert output.read_bytes() == target.read_bytes()
        target.unlink()
    else:
        target.rename(output)
    Path(str(output) + ".sha256").write_text(checksum + "  " + output.name + "\n")
    print(output.name, checksum, len(entries), "files")

if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Archive verification requires Python assertions")
    package(Path(sys.argv[1]))
