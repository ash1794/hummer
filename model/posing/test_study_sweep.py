"""Tiny rigid boxes stand in for a saved local study and its three inserts."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import numpy as np

import study_sweep as check


class StudyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        work = TemporaryDirectory()
        cls.addClassCleanup(work.cleanup)
        check.continuity.compile_guard(Path(work.name)/'sweep.so')

    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name)
        self.out = self.folder/'swept'
        self.enterContext(patch.object(check.continuity,'compile_guard'))
        self.enterContext(redirect_stdout(StringIO()))

    def fixture(self, dz):
        d = self.folder
        v = np.array([(x,y,z) for z in (2,3) for y in (0,1) for x in (0,1)],'f4')
        f = np.array([[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
        parts = {}
        for k,offset in zip(check.PARTS,([0,0,0],[0,0,2],[-3,0,2],[3,0,2]),strict=True):
            parts[k+'.v'] = v+offset
            parts[k+'.f'] = f
            parts[k+'.z'] = np.full(len(f),k)
        start = np.vstack([parts[k+'.v'] for k in check.PARTS])
        end = start.copy()
        end[len(v):,2] += dz
        matrices = np.broadcast_to(np.eye(4),(2,2,4,4)).copy()
        matrices[1,1,2,3] = dz
        np.save(d/'evaluated.npy',np.array([start,end],dtype='f4'))
        np.savez(d/'skin.npz',**parts,parts=check.PARTS,names=['Trunk','Head'],
                 ids=np.zeros((len(v),4),int),weights=np.tile([1.,0.,0.,0.],(len(v),1)),
                 labels=['rest','end'],skin=matrices)
        (d/'Hummer movement.blend').write_bytes(b'fixture')
        rows = [dict(frame=i+1,label=k,errors={}) for i,k in enumerate(['rest','end'])]
        (d/'frames.json').write_text(json.dumps(rows))
        files = ('skin.npz','frames.json','Hummer movement.blend')
        report = dict(failedFrames=[],frames=2,vertices=len(start),
                      output={k:check.digest(d/k) for k in files})
        (d/'summary.json').write_text(json.dumps(report))

    def test_clean_assembly(self):
        self.fixture(.5)
        check.run(self.folder,self.out)
        report = json.loads((self.out/'summary.json').read_text())
        self.assertEqual((report['intervals'],report['failed']),(1,[]))

    def test_insert_crosses_interior_between_clear_endpoints(self):
        self.fixture(-4.)
        with self.assertRaisesRegex(ValueError,'failed intervals'):
            check.run(self.folder,self.out)
        report = json.loads((self.out/'summary.json').read_text())
        failure, = report['failed']
        self.assertEqual((failure['start'],failure['end']),(1,2))
        self.assertGreater(failure['errors']['pairs'],0)
        self.assertEqual(set(failure['errors']['zones']),{'Nose','body'})

    def test_changed_evaluated_position(self):
        self.fixture(.5)
        v = np.load(self.folder/'evaluated.npy')
        v[1,3,0] += .00015
        np.save(self.folder/'evaluated.npy',v)
        with self.assertRaisesRegex(ValueError,'frame 2 at vertex 3'):
            check.run(self.folder,self.out)
        self.assertFalse((self.out/'summary.json').exists())

    def test_changed_source_report(self):
        self.fixture(.5)
        (self.folder/'frames.json').write_text('[]')
        with self.assertRaisesRegex(ValueError,'Changed study asset'):
            check.run(self.folder,self.out)


if __name__=='__main__':
    unittest.main()
