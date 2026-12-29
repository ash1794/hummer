"""Fast coat invariants using plain NumPy. No Blender engine or photos required."""
import unittest

import numpy as np

from flow import comb, dot, mask, unit
from groom import _body_layer, _lock, scatter, strand
from pigment import pigment, tail_axis, unfold_pinna


class Groom(unittest.TestCase):
    def test_wider_ear_maps_to_its_original_surface(self):
        x, z = (a.ravel() for a in np.meshgrid(np.linspace(0., 1.84, 51), np.linspace(9., 11.42, 55)))
        def ramp(a):
            t = np.clip(a, 0., 1.)
            return t*t*(3.-2.*t)
        w = ramp((z-10.233)/1.087)*ramp((x-.454)/.588)
        uv = unfold_pinna(x*(1.+.061*w)/1.169, (z+.053*w-9.499)/1.169)
        np.testing.assert_allclose(uv[0], x/1.169, atol=1.e-7)
        np.testing.assert_allclose(uv[1], (z-9.499)/1.169, atol=1.e-7)

    @classmethod
    def setUpClass(cls):
        rng = np.random.default_rng(307)
        cls.p = rng.uniform([-1.32, -3.86, .11], [1.32, 15.14, 11.3], (4800, 3)).astype('f4')
        cls.n = unit(rng.normal(size=cls.p.shape).astype('f4'))

    def test_silhouette(self):
        d, length, elevation, cover, inner = comb(self.p, self.n, 1.127)
        for a in (length, elevation):
            self.assertGreater(a.min(), 0.)
        for a in (cover, inner):
            self.assertGreaterEqual(a.min(), 0.)
            self.assertLessEqual(a.max(), 1.)
        self.assertLess(abs(dot(d, self.n)).max(), 2e-5)
        np.testing.assert_allclose(np.linalg.norm(d, axis=1), 1., atol=2.e-6)

    def test_seam_free_colour(self):
        rgb = pigment(self.p, self.n)
        self.assertTrue(np.isfinite(rgb).all())
        np.testing.assert_array_equal(rgb, pigment(self.p[::-1], self.n[::-1])[::-1])
        a, b = np.array_split(self.p, [601])
        np.testing.assert_array_equal(rgb, np.vstack([pigment(a, self.n[:601]), pigment(b, self.n[601:])]))

    def test_eyes_and_sole(self):
        eyes = np.array([[-.497, -1.07, 0], [.497, -1.07, 0]], dtype='f4')
        p = eyes*1.127 + np.array([0., -2.115, 9.499], dtype='f4')
        n = np.tile(np.array([0., -1., 0.], dtype='f4'), (2,1))
        self.assertTrue((comb(p, n, 1.127)[3] == 0).all())
        self.assertEqual(mask(np.zeros((1,3), 'f4'), 1.127).item(), 0.)

    def test_tail(self):
        p = np.array([[0.,8.432,7.002], [-.124,11.58,2.905], [1.216,15.145,1.688]], 'f4')
        dist, arc = tail_axis(*p.T)
        np.testing.assert_allclose(arc, [0.,5.11,9.26], atol=2.e-5)
        self.assertLess(dist.max(), 1.e-9)
        normal = np.tile(np.array([1.,0.,0.], 'f4'), (len(p),1))
        d, lengths, *_ = comb(p, normal, 1.127)
        self.assertTrue(np.all(d[:,1] > .3))
        self.assertTrue(lengths[-1] < lengths[1])

    def test_shape_and_seed(self):
        def sample(seed):
            return strand(self.p, self.n, 1.127, np.random.default_rng(seed), 3300.)
        p, radius, rgb = sample(88)
        self.assertEqual(p.shape[1:], (6,3))
        self.assertTrue((radius[:,-1] < .1*radius[:,0]).all())
        self.assertTrue(np.isfinite(p).all())
        self.assertTrue(np.all(p[:,:,2] > 0))
        self.assertTrue(np.all((rgb>=0) & (rgb<=1)))
        np.testing.assert_array_equal(p, sample(88)[0])
        self.assertFalse(np.array_equal(p, sample(89)[0]))

    def test_cover_hair_lock(self):
        # A shared field makes the same lock on either side of a seam
        # and across chunks. Reversing the tangent reverses just the pull.
        p = self.p/.163
        pull, roll = _lock(p, self.n)
        chunks = [_lock(q, u) for q, u in zip(np.array_split(p, 7), np.array_split(self.n, 7))]
        for expected, parts in zip((pull, roll), zip(*chunks)):
            np.testing.assert_array_equal(expected, np.concatenate(parts))
        reverse, same = _lock(p[::-1], -self.n[::-1])
        np.testing.assert_array_equal(reverse[::-1], -pull)
        np.testing.assert_array_equal(same[::-1], roll)

    def test_coat_limits(self):
        roots = np.array([[.2, -3., 9.5], [.9, -2., 10.5], [.7, 9.1, .38],
                          [.8, 1., .11], [.3, 12., 2.6], [.41, 3., 6.]], 'f4')
        np.testing.assert_array_equal(_body_layer(roots), [0., 0., 0., 0., 1., 1.])
        weight = _body_layer(self.p)
        self.assertTrue(np.all((weight >= 0.) & (weight <= 1.)))

    def test_chin_lay(self):
        for scale in (1.127, 1.169):
            p = np.array([[.02, -1.31, -1.04], [-.02, -1.31, -1.04]], 'f4')
            p = p*scale + np.array([0., -2.115, 9.499], 'f4')
            n = np.tile(np.array([0., -1., 0.], 'f4'), (2, 1))
            d, _, _, coverage, _ = comb(p, n, scale)
            self.assertTrue(np.all(d[:, 2] < -.98))
            self.assertTrue(np.all(coverage > .95))

    def test_area(self):
        # Two patches, same height and region, area ratio 1:8.
        p = np.array([[0,2,6],[1,2,6],[0,3,6],[2,2,6],[6,2,6],[2,4,6]], 'f4')
        f = np.array([[0,1,2],[3,4,5]], 'i4')
        n = np.tile(np.array([0.,0.,1.], 'f4'), (6,1))
        roots, normals, total = scatter(p,n,f,900,np.random.default_rng(42),1.127)
        self.assertAlmostEqual(total,4.5)
        self.assertEqual(int((roots[:,0] < 1.5).sum()),100)
        np.testing.assert_allclose(normals[:,2], 1.)
        with self.assertRaisesRegex(ValueError, 'Invalid surface'):
            scatter(p,n,np.zeros_like(f),900,np.random.default_rng(42),1.127)


if __name__ == '__main__':
    unittest.main()
