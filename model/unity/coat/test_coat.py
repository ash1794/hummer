"""Run alone for binding tests, or add cage, bake and skin.npz for a fitted replay."""
import argparse
import io
from pathlib import Path
import struct
import tempfile
import unittest

import numpy as np

import export_coat as coat


def project(data, matrices, *, moments=True):
    """Replay the packed shader binding at the skin crossing."""
    rows = matrices[data["joints"], :3]
    w = data["weight"]
    blend = np.einsum("ni,nijk->njk", np.c_[1.-w.sum(1), w], rows)
    p = np.einsum("nij,nj->ni", blend[:, :, :3], data["root"]) + blend[:, :, 3]
    if moments:
        delta = rows[:, 1:, :, :3] - rows[:, :1, :, :3]
        p += np.einsum("nijk,nik->nj", delta, data["moment"].astype("f4")/262144.)
    return p


def reference(v, tri, bary, ids, weights, matrices):
    # Independent corner-first interpolation, exactly as on the body.
    blend = np.einsum("ni,nijk->njk", weights, matrices[ids, :3])
    moved = np.einsum("nij,nj->ni", blend[:, :, :3], v) + blend[:, :, 3]
    return np.einsum("ni,nij->nj", bary, moved[tri])


class Binding(unittest.TestCase):
    def test_padded_zero_joint_and_shear(self):
        # A real trunk root uses joints [5,0]. Padding ids with 0 before
        # gathering moments once tripled the corrective term here.
        v = np.array([[0, 0, 2], [.14, 0, 2], [0, .11, 2]], "f4")
        ids = np.array([[0, 1, 2, 3], [5, 0, 1, 2], [5, 0, 1, 2]])
        weights = np.array([[1, 0, 0, 0], [.8, .2, 0, 0], [.6, .4, 0, 0]], "f4")
        tri, bary = np.array([[0, 1, 2]]), np.array([[.2, .55, .25]], "f4")
        skin = coat._skin(v, ids, weights)
        data = np.zeros(1, coat.RECORD)
        data["root"] = bary @ v
        coat.bind(data, v, tri, bary, skin)
        rows = np.tile(np.eye(4, dtype="f4"), (87, 1, 1))
        rows[5, 2, :2] = (.82, -.76)
        expected = reference(v, tri, bary, ids, weights, rows)
        np.testing.assert_allclose(project(data, rows), expected, atol=6.e-6)
        self.assertGreater(np.linalg.norm(project(data, rows, moments=False)-expected), .001)
        self.assertTrue(np.all(data["moment"][0, 1:] == 0))

    def test_crowded_follicle_stays_on_a_valid_edge(self):
        v = np.array([[0., 0., 0.], [.1, 0., 0.], [0., .16, 0.]], "f4")
        norm = np.tile([0., 0., 1.], (3,1))
        tri = np.array([[0,1,2]])
        skin = coat._skin(v, np.array([[1,2,3,4],[2,3,4,5],[2,3,4,5]]), np.full((3,4), .25))
        _, _, bary = coat.attach(v, norm, tri, np.array([[.1, .45, .45]]), skin)
        self.assertEqual(bary[0,0], 0.)
        self.assertTrue(np.all(bary[0,1:] > 0.))
        self.assertAlmostEqual(bary.sum(), 1.)

    def test_shaft_cannot_appear_through_a_fold(self):
        v = np.array([[0,0,0], [1,0,0], [0,1,0], [0,0,1]], "f4")
        f = np.array([[0,2,1], [0,1,3], [0,3,2], [1,2,3]], "i4")
        pose, faces = {"body":v}, {"body":f}
        for i, name in enumerate(("Eye.L","Eye.R","Nose")):
            pose[name], faces[name] = v + 3*(i+1), f
        ids = np.zeros((4,4), "i4")
        weights = np.tile([1.,0.,0.,0.], (4,1))
        # The first ends in the fold. The second comes out the far side.
        # The third crosses the first eye, even though it ends inside.
        tips = np.array([[.35,.1,.1], [1.2,.1,.1], [3.3,3.1,3.1]])
        starts = np.array([[-.2,.1,.1], [-.2,.1,.1], [2.5,3.1,3.1]])
        locks = np.zeros(3, coat.RECORD)
        points = np.linspace(starts,tips,4,axis=1)
        matrices = np.tile(np.eye(4), (2,87,1,1))
        with tempfile.TemporaryDirectory() as folder:
            blocked = coat.sweep(folder, pose, faces, ids, weights, locks, points, matrices)
        np.testing.assert_array_equal(blocked, [False,True,True])

    def test_range(self):
        with self.assertRaises(ValueError):
            coat._skin(np.zeros((1,3)), np.array([[0, 0, 0, 87]]), np.full((1,4), .25))
        with self.assertRaises(ValueError):
            coat._short(np.array([2.]), 16384.)
        self.assertEqual(coat.RECORD.itemsize, 72)
        self.assertEqual(coat.fibres().shape, (128,64))


def replay(cage, bake, skin, refined=None):
    with np.load(bake / "body-uv.npz") as raw:
        uv = {key: raw[key] for key in ("v", "n", "f")}
    with np.load(skin) as raw:
        ids, weights, poses = raw["ids"], raw["weights"], raw["skin"]
        names, clip = raw["names"], raw["clip"]
        np.testing.assert_array_equal(uv["v"], raw["body.v"])
    assert len(names) == 87 and len(poses) == len(clip)
    if refined is not None:
        with np.load(refined) as npz:
            refined = dict(npz)
        uv.update(base_n=uv["n"], v=refined["body.v"], n=refined["body.n"])
    data, tri, bary = coat.build(cage, uv, ids, weights, refined=refined)
    out = io.BytesIO()
    count = coat.write(out, cage, uv, ids, weights, refined=refined)
    assert out.tell() == 12 + 8192 + count*72
    assert struct.unpack_from("<4sII", out.getbuffer()) == (b"COAT", 1, len(data))
    packed = np.frombuffer(out.getbuffer(), coat.RECORD, count=count, offset=12+8192)
    np.testing.assert_array_equal(packed, data)
    _, keys = coat.blink_keys(cage)
    np.testing.assert_array_equal(keys["body"][0][tri], keys["body"][-1][tri])
    assert np.max(data["joints"]) < len(names) and np.all(data["width"] > 0)
    maximum = broken = 0.
    samples = []
    for name in np.unique(clip):
        index = np.flatnonzero(clip == name)
        samples.extend(index[np.linspace(0,len(index)-1,6,dtype=int)])
    for frame in samples:
        expected = reference(uv["v"], tri, bary, ids, weights, poses[frame])
        def drift(moments):
            q = project(packed, poses[frame], moments=moments)
            return float(np.linalg.norm(q-expected,axis=1).max())
        maximum = max(maximum, drift(True))
        broken = max(broken, drift(False))
    print(f"{count} locks, {len(samples)} poses. Maximum root error {maximum:.8f} sculpt units"
          f", omitting moments {broken:.6f}.")
    assert maximum < 2.e-5 and broken > .001


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cage", "bake", "skin"):
        parser.add_argument(name, nargs="?", type=Path)
    parser.add_argument("--refined", type=Path)
    args = parser.parse_args()
    if args.cage:
        replay(**vars(args))
    unittest.main(argv=[__file__])
