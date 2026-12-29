"""Synthetic replacement skin tests without character assets or captures."""

from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

import numpy as np
from scipy.sparse import csr_matrix

from pose_fit import Project, Reduced, compile_strain
from recorded import replay, selected
from retarget import Candidate, SCALE, Tracks, rotation
from verify import measures


class TransferTests(unittest.TestCase):
    def test_quick_replay_keeps_both_sides_of_the_known_contacts(self):
        fixtures = {
            'sit_reverse': [179,180,181,182,246], 'jump': [66,67,68],
            'charged_jump': [91,92,93,94], 'roll': [106,112,113,157,179,180],
            'rest_cycle': [1865,1866,*range(2483,2490)],
            'gaits': [338,367,382], 'turns': [228]
        }
        for clip,ticks in fixtures.items():
            with self.subTest(clip=clip):
                count = max(ticks)+2
                tracks = SimpleNamespace(p=np.zeros((count,69,3)),
                    d={'clip':np.repeat(clip,count),'tick':np.arange(count)})
                self.assertTrue(set(ticks).issubset(selected(tracks,10000)))

    @classmethod
    def setUpClass(cls):
        parent = Path('checks/recorded')
        parent.mkdir(parents=True,exist_ok=True)
        cls.work = TemporaryDirectory(dir=parent)
        cls.lib = compile_strain(Path(cls.work.name)/'strain.so')

    @classmethod
    def tearDownClass(cls):
        cls.work.cleanup()

    def fixture(self):
        s = object.__new__(Candidate)
        s.v = np.array([(x,y,z) for z in (1,2) for y in (-1,1) for x in (-1,1)],float)
        s.f = np.array([[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
        s.body = dict(f=s.f)
        s.mesh = SimpleNamespace(volume=[4.],floor=0.)
        s.n, s.hard = 2, [1]
        s.groups = dict(trunk=[0],neck=[1],tail=[1])
        s.origins = np.array([[0,0,1.5],[0,0,2]],float)
        s.ids = np.tile([0,1,0,0],(8,1))
        s.weights = np.tile([1.,0.,0.,0.],(8,1))
        s.weights[4:] = [.75,.25,0,0]
        local = s.v[:,None,:]-s.origins
        local = np.concatenate([local,np.ones((8,2,1))],axis=2)
        s.A = csr_matrix((s.weights[:,:2,None]*local).reshape(8,-1))
        return s

    def test_axis_and_registration(self):
        names = ['']*116
        names[0],names[2],names[69],names[97],names[100],names[101] = (
            'Spine','Head','Tail 0','Tail 28','Ribcage','Lumbar')
        for i in (13,27,41,55):
            names[i],names[i+4],names[i+8],names[i+13] = (
                ('Thigh','Stifle','Hock','Paw') if i<41 else ('Shoulder','Elbow','Wrist','Paw'))
        pose = np.broadcast_to(np.eye(4),(4,116,4,4)).copy()
        pose[:,:,:3,:3] *= .37
        pose[2,2,:3,3] = [1,2,3]
        src = Path(self.work.name)/'sample.npz'
        np.savez(src,names=names,pose=pose,clip=['registration','walk','walk','walk'],
                 tick=[89,0,1,2],fps=60)
        tracks = Tracks(src)
        position,rot = tracks.pose(2)
        np.testing.assert_allclose(position[2],np.array([-1,-3,2])*SCALE)
        np.testing.assert_allclose(rot[2],np.eye(3))
        self.assertEqual(selected(tracks,50),[0,1,2,3])

    def test_affine_palette(self):
        s = self.fixture()
        basis = np.array([[[1,.08,.11],[.02,.84,0],[0,.14,1]],np.eye(3)])
        x = np.concatenate([basis,s.origins[:,None,:]],axis=1)
        p,frame = replay(s,s.palette(x))
        np.testing.assert_allclose(p,s.skin(x),atol=2.e-6)
        np.testing.assert_allclose(frame[-1],.75*basis[0].T+.25*basis[1].T,atol=2.e-6)
        self.assertGreater(np.linalg.det(rotation(basis)[0]),.99999)

    def test_rigid_solve_and_hard_constraint(self):
        s = self.fixture()
        solver = Reduced(s)
        projector = Project(solver,self.lib)
        r = np.array([[0.,1,0],[-1.,0,0],[0,0,1.]])
        rest = np.broadcast_to(r,(2,3,3))
        t = np.concatenate([rest,(s.origins@r+[1.,.3,2.])[:,None,:]],axis=1)
        x = solver.solve(t)
        projector.correct(x)
        np.testing.assert_allclose(s.skin(x),s.v@r+[1.,.3,2.],atol=1.e-10)
        np.testing.assert_array_equal(x[s.hard],t[s.hard])

    def test_volume_and_strain(self):
        s = self.fixture()
        projector = Project(Reduced(s),self.lib)
        x = np.concatenate([np.broadcast_to(np.eye(3),(2,3,3)),s.origins[:,None,:]],axis=1)
        x = np.ascontiguousarray(x)
        x[0,0,0] = 2.2
        locked = x[1].copy()
        lengths,_,_ = measures(s.v,s.f)
        self.assertGreater((measures(s.skin(x),s.f)[0]/lengths).max(),1.75)
        projector.correct(x)
        lengths_new,_,volume = measures(s.skin(x),s.f)
        self.assertLess((lengths_new/lengths).max(),1.75)
        self.assertGreater((lengths_new/lengths).min(),.25)
        self.assertGreater(volume.sum(),0)
        np.testing.assert_array_equal(x[1],locked)
        with self.assertRaises(ValueError):
            projector.correct(x.astype('f4'))

    def test_almost_locked_heel_cannot_throw_the_leg(self):
        # A near-locked point just below the floor used to send the
        # neighbouring handle through several body lengths in one step.
        s = self.fixture()
        s.weights[:4,:2] = [.003, .997]
        local = np.concatenate((s.v[:,None,:]-s.origins, np.ones((8,2,1))), axis=2)
        s.A = csr_matrix((s.weights[:,:2,None]*local).reshape(8,-1))
        projector = Project(Reduced(s),self.lib)
        x = np.concatenate([np.broadcast_to(np.eye(3),(2,3,3)),s.origins[:,None,:]],axis=1)
        x = np.ascontiguousarray(x)
        x[:,3,2] -= 1.015
        before = x.copy()
        self.assertLess(s.skin(x)[:,2].min(),0.)
        count = projector.lib.strain_step(projector.ref,x.ctypes.data,1,.30,1.70,.72,0.)
        self.assertGreater(count,0)
        self.assertGreater(s.skin(x)[:,2].min(),s.skin(before)[:,2].min())
        self.assertLessEqual(np.linalg.norm(x-before),.045*4+1.e-8)
        np.testing.assert_array_equal(x[1],before[1])


if __name__=='__main__':
    unittest.main()
