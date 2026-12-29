"""Portable checks for the posture factors and moving limb targets."""

from types import SimpleNamespace
import unittest

import numpy as np

from pose_guides import (LIMBS, PAWS, Posture, bend, folded, forearm_clearance,
                         frame, hind_clearance, land, limb_targets, measure, pitch, reach)


class GuideTests(unittest.TestCase):
    def setUp(self):
        self.p = np.zeros((116,3))
        self.p[[13,27],2] = 6
        self.p[[41,55],2] = 5
        self.p[[26,40],1] = 8
        self.rot = np.broadcast_to(np.eye(3),(116,3,3)).copy()

    def test_support_and_bank(self):
        self.assertEqual(measure(self.p,self.rot).strengths,(0,0,0,0,0))
        self.p[[13,27,41,55],2] = 1.5
        self.assertEqual(measure(self.p,self.rot).strengths,(1,1,0,0,0))
        self.rot[0] = np.array([[0,0,1],[0,1,0],[-1,0,0]])
        self.assertEqual(measure(self.p,self.rot).strengths,(0,0,0,0,0))

    def test_washing_arm_is_selected_by_height(self):
        self.p[[13,27],2] = 2.
        self.rot[2] = pitch(.92)
        self.p[54,2] = 5.25
        self.assertEqual(measure(self.p,self.rot).raised,(1,0))
        self.p[[54,68]] = self.p[[68,54]]
        self.assertEqual(measure(self.p,self.rot).raised,(0,1))

    def test_two_link_pole_and_stretch(self):
        start = np.array([0.,0.,0.])
        end = np.array([3.,0.,0.])
        pole = np.array([0.,1.,0.])
        for factor in (1.,2.):
            joint = bend(start,factor*end,2.,2.5,pole)
            a,b = np.linalg.norm(joint-start),np.linalg.norm(joint-factor*end)
            self.assertGreater(joint[1],0)
            self.assertAlmostEqual(a/b,2./2.5)
            if factor==1.:
                self.assertAlmostEqual(a,2.)
                self.assertAlmostEqual(b,2.5)
        with self.assertRaises(ValueError):
            bend(start,start,1.,1.,pole)

    def test_rotated_toe_clears_floor_after_liftoff(self):
        # A weak airborne blend can rotate the toe through the floor
        # before the rest of the foot has risen enough to accommodate it.
        groups = {g:list(range(11*k,11*(k+1))) for k,g in enumerate(LIMBS)}
        origins = np.zeros((44,3))
        origins[:,2] = np.tile(np.linspace(5.,0.,11),4)
        origins[:22,1] = 8.
        q = origins.copy()
        r = np.broadcast_to(np.eye(3),(44,3,3)).copy()
        soles = {g:[i] for i,g in enumerate(LIMBS)}
        toe = origins[10::11]+[0,-1,0]
        s = SimpleNamespace(groups=groups,origins=origins,v=toe,soles=soles,
                            mesh=SimpleNamespace(floor=0.),
                            distances=[np.linspace(0.,5.,11)]*4,
                            bind_frames=[frame(origins[groups[g]]) for g in LIMBS])
        strength = .03
        mode = Posture(0,0,strength,0,0,0,0,(0,0))
        # Right hind toe with just the translation and partial pitch.
        self.assertLess(.36*strength-np.sin(1.87*strength),-.04)
        limb_targets(s,self.p,q,r,mode)
        for i,g in enumerate(LIMBS):
            end = groups[g][-1]
            low = q[end,2]+(toe[i]-origins[end])@r[end,2]
            self.assertGreaterEqual(low,0.)
        self.assertAlmostEqual(q[10,2],np.sin(1.87*strength))

    def test_rising_radius_has_mirrored_clearance_and_fixed_anchors(self):
        groups = {g:list(range(11*k,11*k+11)) for k,g in enumerate(LIMBS)}
        s = SimpleNamespace(groups=groups)
        self.p[list(PAWS),2] = 2.
        for base,side in ((41,-1),(55,1)):
            self.p[base] = [side,0.,7.]
            self.p[base+4] = [side,-.4,6.]
            self.p[base+8] = [side,-1.,7.]
        q = np.zeros((44,3))
        forearm_clearance(s,self.p,q)
        np.testing.assert_array_equal(q[:22],0.)
        left,right = q[33:],q[22:33]
        np.testing.assert_allclose(left,right*[-1.,1.,1.])
        np.testing.assert_array_equal(right[[0,1,8,9,10]],0.)
        self.assertLess(right[5,0],0.)
        self.assertLess(right[5,1],0.)
        self.assertLess(np.linalg.norm(right[5]),.16)

        self.p[49,1] = -4.
        q.fill(0.)
        forearm_clearance(s,self.p,q)
        np.testing.assert_array_equal(q[:33],0.)
        self.assertLess(q[38,1],0.)
        self.p[26,2] = 0.
        q.fill(0.)
        forearm_clearance(s,self.p,q)
        np.testing.assert_array_equal(q,0.)

    def test_hind_guides_keep_the_paw_fixed_through_bank_and_transfer(self):
        groups = {g:list(range(11*k,11*k+11)) for k,g in enumerate(LIMBS)}
        s = SimpleNamespace(groups=groups)
        self.p[[26,40],2] = .7
        self.p[[17,31],2] = 1.5
        self.p[[17,31],1] = 7.
        q = np.zeros((44,3))
        hind_clearance(s,self.p,q,0.)
        np.testing.assert_array_equal(q,0.)
        hind_clearance(s,self.p,q,-.95)
        np.testing.assert_array_equal(q[[10,21]],0.)
        np.testing.assert_array_equal(q[22:],0.)
        self.assertGreater(q[2,2],0.)
        self.assertGreater(q[15,2],0.)
        opposite = np.zeros_like(q)
        hind_clearance(s,self.p,opposite,.95)
        np.testing.assert_allclose(q[:11],opposite[11:22]*[-1.,1.,1.])
        np.testing.assert_allclose(q[11:22],opposite[:11]*[-1.,1.,1.])

        self.p[40,2] = 0.
        q.fill(0.)
        hind_clearance(s,self.p,q,.65)
        self.assertLess(q[2,0],0.)
        np.testing.assert_array_equal(q[6:],0.)
        self.p[26,2] = 0.
        q.fill(0.)
        hind_clearance(s,self.p,q,.65)
        np.testing.assert_array_equal(q,0.)

    def test_load_bearing_paws_do_not_slide(self):
        for k,side in enumerate((-1,1,-1,1)):
            paw = np.array([side*1.08,7.43 if k<2 else .212,.463])
            lengths = np.linspace(0.,5.,11)
            for low in (0,.42,1):
                rest = folded(k,side,low,paw)
                landing = land(k,side,lengths,rest,np.array([0.,7.,6.]))
                np.testing.assert_array_equal(rest[-1],paw)
                np.testing.assert_allclose(landing[-1],paw,atol=1.e-12)
                line,tip = reach(k,side,lengths,rest,paw)
                for pose in (rest,landing,line):
                    basis = frame(pose)
                    np.testing.assert_allclose(np.linalg.det(basis),1.,atol=1.e-12)
                self.assertAlmostEqual(np.linalg.det(tip),1.)


if __name__=='__main__':
    unittest.main()
