"""Run from any directory with python3 Unity/Export/portable.test.py."""
from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
from zipfile import ZipFile
import json
import subprocess
import sys

sys.dont_write_bytecode = True
from portable import package


class PortalTests(TestCase):
    def setUp(self):
        project = Path(__file__).resolve().parents[2]
        checks = project / "checks" / "engine"
        checks.mkdir(parents=True, exist_ok=True)
        tmp = TemporaryDirectory(dir=checks)
        self.addCleanup(tmp.cleanup)
        self.preview = Path(tmp.name) / "site"
        self.output = Path(tmp.name) / "export"
        self.root = self.preview / "unity"
        build = "/unity/build/" + "a" * 24
        self.player = self.preview / build[1:]
        fonts = self.player / "fonts"
        fonts.mkdir(parents=True)
        for name in ("newsreader-latin-wght-normal", "newsreader-latin-wght-italic",
                     "atkinson-hyperlegible-next-latin-wght-normal"):
            (fonts / (name + ".woff2")).write_bytes(b"font")
        for name, data in {"Web.data": b"UnityWebData1.0\0", "Web.wasm": b"\0asm",
                           "Web.loader.js": b"loader", "Web.framework.js": b"hummer-portal"}.items():
            (self.player / name).write_bytes(data)
        for name in ("hummer.webp", "hummer.svg"):
            (self.preview / name).write_bytes(b"cover")
        (self.root / "licenses.txt").write_bytes(b"Unity 6000. Newsreader")
        (self.root / "terms.txt").write_bytes(b"terms")
        self.index = self.root / "index.html"
        self.version = (project / "Unity/GAME_VERSION").read_text(encoding="ascii").strip()
        self.html = (project / "Unity/Web/index.html").read_text(encoding="utf8").replace(
            "@@GAME_VERSION@@", self.version).replace(
            "@@BUILD@@", build).replace("@@SOCIAL_IMAGE@@", "https://example.invalid/card.jpg")
        self.index.write_text(self.html, encoding="utf8")

    def run_package(self, compressed=False):
        with redirect_stdout(StringIO()):
            package(self.preview, self.output, compressed)

    def compress(self):
        for name in ("Web.data", "Web.wasm", "Web.framework.js"):
            src = self.player / name
            data = subprocess.check_output(
                ["node", "-e", "process.stdout.write(require('node:zlib').brotliCompressSync(require('node:fs').readFileSync(0)))"],
                input=src.read_bytes())
            (self.player / (name + ".br")).write_bytes(data)

    def test_portal_shell(self):
        shell = self.html.replace('<meta name="twitter:', '<meta name = "twitter:')
        shell = shell.replace('<meta property="og:type" content="website">', "<meta content='website' property='og:type'>")
        self.index.write_bytes(("\t" + shell.replace("\n", "\r\n  ")).encode())
        self.run_package()
        report = json.loads((self.output / "distribution.json").read_text())
        archive = self.output / report["archive"]
        self.assertEqual(sha256(archive.read_bytes()).hexdigest(), report["sha256"])
        with ZipFile(archive) as pack:
            self.assertEqual(set(pack.namelist()), set(report["files"]))
            for name, entry in report["files"].items():
                self.assertEqual(pack.read(name), (self.output / "game" / name).read_bytes())
                self.assertEqual(sha256(pack.read(name)).hexdigest(), entry["sha256"])
        index = (self.output / "game/index.html").read_text()
        self.assertIn('name="hummer-portal"', index)
        self.assertIn("productVersion: '" + self.version + "'", index)
        self.assertIn('name="referrer" content="no-referrer"', index)
        self.assertNotRegex(index.lower(), r"og:|twitter:|canonical|hummer-india|https?:|plausible|hummer-stats")

    def test_external_links(self):
        for extra in ['<script>fetch("https://example.invalid/")</script>',
                      '<meta name="other" content="HTTPS://example.invalid/">',
                      '<img src = "//example.invalid/">', '<style>body{background:url( /external )}</style>']:
            with self.subTest(extra=extra):
                self.index.write_text(self.html + extra, encoding="utf8")
                with self.assertRaisesRegex(ValueError, "Unexpected link"):
                    self.run_package()
                self.assertFalse(self.output.exists())

    def test_payment_and_private_metadata(self):
        for suffix in ("ICICI", "upi", "OkAxis", "ybl", "okhdfcbank", "anotherbank"):
            for encoding in ("ascii", "utf-16-le"):
                with self.subTest(suffix=suffix, encoding=encoding):
                    (self.root / "terms.txt").write_bytes(("fixture@" + suffix).encode(encoding))
                    with self.assertRaisesRegex(ValueError, "personal information"):
                        self.run_package()
                    self.assertFalse(self.output.exists())
        (self.root / "terms.txt").write_bytes(b".CODEX-ATTACHMENTS")
        with self.assertRaisesRegex(ValueError, "personal information"):
            self.run_package()

    def test_compressed_player_is_checked_before_encoding(self):
        data = self.player / "Web.data"
        data.write_bytes(data.read_bytes() + b"fixture@" + b"OkAxis")
        self.compress()
        with self.assertRaisesRegex(ValueError, "personal information"):
            self.run_package(True)
        self.assertFalse(self.output.exists())

    def test_brotli_variants(self):
        self.compress()
        data = self.player / "Web.data"
        packed = self.player / "Web.data.br"
        saved = self.player / "copy.br"
        packed.rename(saved)
        packed.symlink_to(saved)
        with self.assertRaisesRegex(ValueError, "regular"):
            self.run_package(True)
        packed.unlink()
        saved.rename(packed)
        original = data.read_bytes()
        data.write_bytes(original + b"newer")
        with self.assertRaisesRegex(ValueError, "Stale compressed"):
            self.run_package(True)
        data.write_bytes(original)
        self.run_package(True)
        game = self.output / "game"
        html = (game / "index.html").read_text()
        for name in ("Web.data.br", "Web.framework.js.br", "Web.wasm.br", "Web.loader.js"):
            self.assertIn("build + '/" + name + "'", html)
            self.assertEqual((game / "Build" / name).read_bytes(), (self.player / name).read_bytes())

    def test_symlinks(self):
        for path in (self.index, self.root / "licenses.txt", self.root / "terms.txt", self.preview / "hummer.webp",
                     self.preview / "hummer.svg", self.player / "Web.wasm", self.player / "fonts"):
            with self.subTest(name=path.name):
                saved = path.with_suffix(".saved")
                path.rename(saved)
                try:
                    path.symlink_to(saved, target_is_directory=saved.is_dir())
                    with self.assertRaisesRegex(ValueError, "regular|directory"):
                        self.run_package()
                finally:
                    path.unlink()
                    saved.rename(path)
                self.assertFalse(self.output.exists())

    def test_colliding_writer(self):
        def competing_output(*args):
            self.output.mkdir()
            (self.output / "keep").write_bytes(b"other writer")
        with patch.object(ZipFile, "extractall", side_effect=competing_output):
            with self.assertRaises(FileExistsError):
                self.run_package()
        self.assertEqual([p.name for p in self.output.iterdir()], ["keep"])

    def test_retry_after_extraction_failure(self):
        before = set(self.output.parent.iterdir())
        with patch.object(ZipFile, "extractall", side_effect=OSError("interrupted")):
            with self.assertRaisesRegex(OSError, "interrupted"):
                self.run_package()
        self.assertEqual(set(self.output.parent.iterdir()), before)
        self.run_package()
        manifest = self.output / "distribution.json"
        saved = manifest.read_bytes()
        with self.assertRaises(FileExistsError):
            self.run_package()
        self.assertEqual(manifest.read_bytes(), saved)


if __name__ == "__main__":
    main()
