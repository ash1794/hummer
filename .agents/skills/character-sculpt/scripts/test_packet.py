import struct
import tempfile
import unittest
from pathlib import Path
import zlib
from packet import create, SIGNATURE


def png(n, width=1):
    def chunk(kind, data):
        return struct.pack(">I", len(data))+kind+data+struct.pack(">I", zlib.crc32(kind+data))
    header = struct.pack(">2I5B", width, 1, 8, 2, 0, 0, 0)
    return (SIGNATURE+chunk(b"IHDR", header)+chunk(b"tEXt", b"title\0SecretRevision")+
            chunk(b"IDAT", zlib.compress(bytes([0]+[n, 20, 50]*width)))+chunk(b"IEND", b""))


class TestPacket(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.left = self.root / "old"
        self.right = self.root / "new"
        self.dest = self.root / "blind"
        for i, path in enumerate([self.left, self.right]):
            path.mkdir()
            (path/"face.png").write_bytes(png(i))

    def build(self, views=("face",)):
        return create(self.left, self.right, self.dest, views, [self.left/"face.png"])

    def test_key_outside_and_no_text(self):
        path = self.build()
        self.assertTrue((self.dest/"private-key.json").exists())
        self.assertEqual({p.name for p in path.iterdir()}, {"index.html", "A1.png", "B1.png", "ref-1.png"})
        for p in path.iterdir():
            self.assertNotIn(b"SecretRevision", p.read_bytes())
            self.assertNotIn(str(self.root).encode(), p.read_bytes())
        with self.assertRaises(ValueError):
            self.build()

    def test_bad_inputs_leave_no_packet(self):
        for bad in [png(0), png(3, 2), png(2)[:-1], b"empty", png(2)[:-8]+b"bad crc!"]:
            (self.right / "face.png").write_bytes(bad)
            with self.assertRaises(ValueError):
                self.build()
            self.assertFalse(self.dest.exists())
        with self.assertRaises(ValueError):
            self.build(["../face"])


if __name__ == "__main__":
    unittest.main()
