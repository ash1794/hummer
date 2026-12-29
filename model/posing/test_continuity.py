"""Synthetic tests for complete recorded sweeps and rapid bends, without footage."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

import numpy as np

from continuity import carried, compile_guard, intervals, prepare, segment, sweep
from retarget import uncoil
from study import digest


class SweepTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = TemporaryDirectory()
        cls.folder = Path(cls.work.name)
        compile_guard(cls.folder / 'sweep.so')

    @classmethod
    def tearDownClass(cls):
        cls.work.cleanup()

    def test_no_unseen_seams(self):
        clips = np.array(['a', 'a', 'b', 'b', 'b'])
        ticks = np.array([0, 1, 0, 1, 2])
        idx = np.arange(5)
        self.assertEqual(intervals(clips, ticks, idx), [(0, 1), (2, 4)])
        for bad in ([0, 1, 0, 1, 3], [0, 1, 0, 1, 1]):
            with self.assertRaises(ValueError):
                intervals(clips, np.array(bad), idx)
        with self.assertRaises(ValueError):
            intervals(np.array(list('aabba')), ticks, idx)
        with self.assertRaises(ValueError):
            intervals(clips, ticks, np.array([0, 1, 3, 4, 5]))
        with self.assertRaises(ValueError):
            intervals(clips, ticks, np.array([0, 1, 2, 3, 3]), True)
        self.assertEqual(intervals(clips, ticks, np.array([0, 1, 2, 4, 5]), True), [(0, 1), (3, 4)])

    def test_modified_audit_is_not_a_complete_run(self):
        d = self.folder
        (d / "frames.jsonl").write_text('{}\n')
        np.savez(d / 'skin.npz', invalid=True)
        report = dict(allTicks=True, failed=[], ticks=2, sourceTicks=2,
                      output={name: digest(d / name) for name in ('skin.npz','frames.jsonl')})
        (d / 'summary.json').write_text(json.dumps(report))
        (d / "frames.jsonl").write_text('[]\n')
        with self.assertRaisesRegex(ValueError, "clean recorded audit"):
            prepare(d, False)

    def test_true_penetration_halfway(self):
        f = np.arange(8).reshape((2,4))
        mesh = SimpleNamespace(f=f, normals=np.tile([0.,0.,1.], (2,4,1)),
                               zones=['heel','tip'], lengths=np.ones((2,4)))
        p = np.array([[0.,0.,0.],[1.,0.,0.],[1.,1.,0.],[0.,1.,0.]])
        a = np.vstack((p,p+[.3,.4,1.]))
        b = a.copy()
        b[4:,2] = -1
        guard = sweep.Sweep(a,f[:,[0,1,2,0,2,3]].reshape(-1,3))
        for pose in (a,b):
            self.assertEqual(segment(guard,mesh,pose,pose,mesh.normals,mesh.normals), {})
        problem = segment(guard,mesh,a,b,mesh.normals,mesh.normals)
        self.assertGreater(problem["pairs"], 0)
        self.assertEqual(set(problem['zones']), set(mesh.zones))

    def test_large_turn_and_hidden_collapse(self):
        p = np.array([[0.,0.,0.],[1.,0.,0.],[1.,1.,0.],[0.,1.,0.]])
        mesh = SimpleNamespace(f=np.arange(4)[None,:], normals=np.tile([0.,0.,1.], (1,4,1)),
                               zones=['jaw'], lengths=np.ones((1,4)))
        guard = sweep.Sweep(p, np.array([[0,1,2],[0,2,3]]))
        for deg in (110,180):
            x = np.deg2rad(deg)
            c,s = np.cos(x),np.sin(x)
            rot = np.array([[c,0.,s],[0.,1.,0.],[-s,0.,c]])
            after = p @ rot.T
            n = carried(mesh,np.tile(rot, (len(p),1,1)))
            problem = segment(guard,mesh,p,after,mesh.normals,n)
            if deg == 110:
                self.assertEqual(problem,{})
                self.assertLess(sweep.interval_bounds(p,after,mesh.f,mesh.lengths,mesh.normals)[2],0)
            else:
                self.assertLess(problem['edgeMin'], 1.e-10)
                self.assertLessEqual(problem['minFold'], 1.e-10)

    def test_compressed_tip_and_unaffected_trunk(self):
        lengths = np.ones(12)
        path = np.column_stack((np.arange(13.), np.zeros((13,2))))
        np.testing.assert_array_equal(uncoil(path.copy(),lengths),path)
        path[10:,0] = [9.12,8.12,7.12]
        result = uncoil(path.copy(),lengths)
        np.testing.assert_array_equal(result[:9],path[:9])
        self.assertGreaterEqual(np.min(np.diff(result[:,0])),.77999)
        self.assertLessEqual(np.max(np.diff(result[:,0])),1.02001)


if __name__ == '__main__':
    unittest.main()
