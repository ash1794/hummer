"""A replay must identify the same measurements and code it started with."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np

import recorded


class InputTests(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name)
        self.tracks = self.folder/'tracks.npz'
        self.tracks.write_bytes(b'pose')
        for k in recorded.PARTS:
            (self.folder/(k+'.npz')).write_text(k)
        for k in recorded.TOOLS:
            (self.folder/k).write_text(k)
        self.enterContext(patch.object(recorded,'HERE',self.folder))

    def replay(self, out, change):
        # A single synthetic result keeps compilation and captured assets
        # out of this test. The real entry, save and final checks still run.
        part = dict(v=np.zeros((4,3)),f=np.arange(4)[None,:],z=['plate'])
        d = dict(clip=np.array(['hold']),tick=np.array([0]),fps=24)
        s = SimpleNamespace(parts={k:part for k in recorded.PARTS},body=part,n=1,
                            tables=SimpleNamespace(p=[0],d=d,origin=np.zeros(3)),
                            mesh=SimpleNamespace(t=[0,1],floor=0),f=part['f'],head=0,
                            names=['Head'],origins=np.zeros((1,3)),ids=np.zeros((4,4)),
                            weights=np.tile([1.,0.,0.,0.],(4,1)))
        info = dict(clip='hold',tick=0,index=0,planted=0,errors={},edgeMin=1.,edgeMax=1.,
                    bodyVolumeRatio=1.,floorZ=0.,padSlip=0.,headDrift=0.,replayDifference=0.)
        local = (SimpleNamespace(s=s),None)
        with (patch.object(recorded,'compile_contact',side_effect=lambda _:change()),
              patch.object(recorded,'compile_strain'),
              patch.object(recorded,'_load',return_value=local),
              patch.object(recorded,'_results',return_value=[(info,np.eye(4)[None])]),
              redirect_stdout(StringIO())):
            recorded.run(self.folder,self.tracks,out,1)

    def test_clean_replay_uses_starting_signatures(self):
        path = self.folder/'clean'
        self.replay(path,lambda:None)
        report = json.loads((path/'summary.json').read_text())
        initial = json.loads((path/'inputs.json').read_text())
        self.assertEqual({k:report[k] for k in initial},initial)
        self.assertEqual(initial,recorded.fingerprints(self.folder,self.tracks))

    def test_changes_after_entry_block_the_summary(self):
        for name in ('pose_guides.py','strain.cpp','body.npz','Eye.R.npz','tracks.npz'):
            with self.subTest(name=name):
                path = self.folder/('changed-'+name)
                before = recorded.fingerprints(self.folder,self.tracks)
                with self.assertRaisesRegex(ValueError,'inputs changed'):
                    self.replay(path,lambda:(self.folder/name).write_text('modified'))
                self.assertFalse((path/'summary.json').exists())
                self.assertEqual(json.loads((path/'inputs.json').read_text()),before)
                self.assertNotEqual(json.loads((path/'changed-inputs.json').read_text()),before)

    def test_missing_input_is_rejected(self):
        path = self.folder/'missing'
        with self.assertRaisesRegex(ValueError,'inputs unavailable'):
            self.replay(path,self.tracks.unlink)
        self.assertFalse((path/'summary.json').exists())


if __name__=='__main__':
    unittest.main()
