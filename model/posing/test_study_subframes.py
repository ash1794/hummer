"""Synthetic checks for support constraints and quaternion interpolation."""

import unittest

import numpy as np
from scipy.spatial.transform import Rotation

from study_subframes import PADS, interpolate, quarter_times


class SubframeTests(unittest.TestCase):
    def channels(self):
        names = np.array(['Trunk',*PADS.values()])
        n = len(names)
        quaternions = np.zeros((2,n,4))
        quaternions[:,:,3] = 1
        channels = dict(names=names,origins=np.zeros((n,3)),parents=np.array([-1,0,0,0,0]),
                        quaternion=quaternions,move=np.zeros((2,n,3)))
        for name in ['root',*PADS]:
            channels['control.'+name] = np.zeros((2,3))
        return channels

    def test_all_quarters(self):
        np.testing.assert_array_equal(quarter_times(3),[1.25,1.5,1.75,2.25,2.5,2.75])
        self.assertEqual(len(quarter_times(718)),2151)
        with self.assertRaises(ValueError):
            quarter_times(1)

    def test_short_rotation_and_lift(self):
        c = self.channels()
        c['quaternion'][1,1] = -Rotation.from_euler('x',60,degrees=True).as_quat()
        c['control.fore_l'][1,1] = 10
        m,planted = interpolate(c,1.5)
        expected = Rotation.from_euler('x',30,degrees=True).as_matrix()
        np.testing.assert_allclose(m[1,:3,:3],expected,atol=1.e-12)
        self.assertNotIn('fore_l',planted)
        self.assertIn('fore_r',planted)

    def test_bent_chain_closes_only_at_keys_without_support(self):
        c = self.channels()
        origin = c['origins'][1] = np.array([0.,0.,-1.])
        root = Rotation.from_euler('x',[[-30.],[30.]],degrees=True)
        c['quaternion'][:,0] = root.as_quat()
        c['quaternion'][:,1] = root.inv().as_quat()
        c['move'][:,0] = origin-root.apply(origin)
        c['control.fore_l'][:,0] = 30.
        start,_ = interpolate(c,1.)
        np.testing.assert_allclose(start[1],np.eye(4),atol=1.e-12)
        mid,_ = interpolate(c,1.5)
        self.assertLess(mid[1,2,3],-.13)
        c['control.root'][:,2] = c['move'][:,0,2]
        for frame in quarter_times(2):
            corrected,planted = interpolate(c,frame)
            self.assertEqual(set(planted),set(PADS))
            for foot in corrected[1:]:
                np.testing.assert_array_equal(foot,np.eye(4))

    def test_parent_order(self):
        c = self.channels()
        c['parents'][1] = 2
        with self.assertRaisesRegex(ValueError,'parent-first'):
            interpolate(c,1.5)


if __name__=='__main__':
    unittest.main()
