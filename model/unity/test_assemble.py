"""Reject stale or partial fitted packets before starting an editor."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from assemble import GEOMETRY, HERE, assemble, digest, verify


class Packets(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.geometry, self.fit, self.nap, self.out = [self.root/k for k in ("g","fit","nap","out")]
        res = self.geometry/"Resources"
        res.mkdir(parents=True)
        for name in GEOMETRY:
            (res/name).write_bytes(name.encode())
        fixture = self.geometry/"fixtures.bin"
        fixture.write_bytes(b"poses")
        self.export = self.geometry/"export.json"
        self.export.write_text(json.dumps(dict(coatStride=1,fullSourcePoseSweep=True,locks=12,
            expression="neutral",tier="mobile",calibration="cal",fixtures=digest(fixture),
            files={f.name:digest(f) for f in res.iterdir()})))
        for name in ("candidate","holdout"):
            path = self.fit/name
            path.mkdir(parents=True)
            data = b"1LOSweight"
            (path/"fit.bin").write_bytes(b"TGT1binding"+data)
            held = name=="holdout"
            (path/"summary.json").write_text(json.dumps(dict(
                stride=1,samples=2,failures=[],excluded=["test"] if held else [],
                referenceSamples=1,extraSamples=0 if held else 1,clips={"test":{}},
                solverBytes=len(data),solverSHA256=hashlib.sha256(data).hexdigest())))
        (self.fit/"inputs.json").write_text(json.dumps(dict(reference="cal")))
        self.nap.mkdir()
        image = self.nap/"albedo-mobile.png"
        image.write_bytes(b"undercoat")
        (self.nap/"undercoat.json").write_text(json.dumps(dict(tier="mobile",
            input=digest(res/"FittedAlbedo.png"), output=digest(image),
            source=digest(HERE/"nap/bake_nap.py"), fibres=digest(HERE/"nap/fibres.cpp"))))

    def pack(self):
        assemble(self.geometry,self.fit,self.nap,self.out)

    def test_resource_and_fixture_tampering(self):
        self.pack()
        files = list(verify(self.out).values())
        self.assertEqual(len(files), 7)
        for path in [*files,self.out/"fixtures.bin"]:
            with self.subTest(path=path.name):
                data = path.read_bytes()
                path.write_bytes(data+b"x")
                with self.assertRaises(ValueError):
                    verify(self.out)
                path.write_bytes(data)
        (self.out/"Resources/recording.bytes").touch()
        with self.assertRaises(ValueError):
            verify(self.out)

    def test_missing_or_wrong_evidence(self):
        for p,changes in [(self.export,{"coatStride":88}), (self.export,{"fullSourcePoseSweep":False}),
                          (self.fit/"inputs.json",{"reference":"other"}),
                          (self.fit/"candidate/summary.json",{"failures":[7]}),
                          (self.fit/"holdout/summary.json",{"excluded":["unplayed"]}),
                          (self.nap/"undercoat.json",{"output":"other"})]:
            original = p.read_text()
            p.write_text(json.dumps(json.loads(original) | changes))
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.pack()
            self.assertFalse(self.out.exists())
            p.write_text(original)


if __name__ == "__main__":
    unittest.main()
