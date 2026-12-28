"""Minimal contact fixtures. Run with Python and NumPy from the game root."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from verify import Contacts, compile_contact


class ContactTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        out = Path('checks/posing')
        out.mkdir(parents=True,exist_ok=True)
        cls.work = TemporaryDirectory(dir=out)
        cls.lib = compile_contact(Path(cls.work.name)/'contact.so')

    @classmethod
    def tearDownClass(cls):
        cls.work.cleanup()

    def detect(self, points, faces=((0,1,2),(3,4,5))):
        v = np.array(points,float)
        for t in [np.array(faces),np.array(faces)[::-1]]:
            yield len(Contacts(self.lib,v,t)(v))

    def test_coplanar_vertex_only(self):
        # The two opposite segments lie wholly on different sides of
        # the common vertex. Testing only the full triangle's in-plane
        # normals incorrectly reports this shape as a cut.
        p = [(0,0,0),(-3,0,-13),(-4,0,-13),(3,0,18),(2,0,0)]
        self.assertEqual(list(self.detect(p,((0,1,2),(3,4,0)))),[0,0])

    def test_shared_vertex_cut(self):
        p = [(0,0,0),(2,0,0),(0,2,0),(1,1,-1),(1,1,1)]
        self.assertEqual(list(self.detect(p,((0,1,2),(0,3,4)))),[1,1])

    def test_shared_edge(self):
        p = [(0,0,0),(1,0,0),(0,1,0),(0,-1,0)]
        f = ((0,1,2),(1,0,3))
        self.assertEqual(list(self.detect(p,f)),[0,0])
        p[-1] = (.2,.2,0)
        self.assertEqual(list(self.detect(p,f)),[1,1])

    def test_no_common_indices(self):
        a = [(0,0,0),(2,0,0),(0,2,0)]
        for b,n in [
            ([(.1,.1,0),(.3,.1,0),(.1,.3,0)],1),  # coplanar overlap
            ([(1.2,1.2,0),(1.8,1.2,0),(1.2,1.8,0)],0),  # AABBs overlap
            ([(0,0,0),(-1,0,0),(0,0,1)],1),  # tangent
            ([(.1,.1,-.01),(.1,.1,.01),(.1,.3,.01)],1),
            ([(.1,.1,.000001),(.3,.1,.000001),(.1,.3,.000001)],0),
        ]:
            self.assertEqual(list(self.detect(a+b)),[n,n])


if __name__ == '__main__':
    unittest.main()
