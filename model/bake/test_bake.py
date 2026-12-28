"""Small UV and normal failures. Run with NumPy and SciPy, no personal data."""

import tempfile
import unittest
import zlib
from pathlib import Path

import numpy as np
from audit import check_seams, overlaps, unit, validate
from project import decode, encode, frame, match_edges, project
from raster import dilate, png, samples
from seams import triangles


class Atlas(unittest.TestCase):
    def setUp(self):
        self.unit_square = np.array([[0.0, 0.0], [1, 0], [1, 1], [0, 1]])
        self.f = triangles(np.array([[0, 1, 2, 3]]))
        self.uv = self.unit_square[self.f]

    def test_split_and_ownership(self):
        np.testing.assert_array_equal(self.f, [[0, 1, 2], [0, 2, 3]])
        coverage = np.zeros((11, 11), int)
        for i, x, y, w in samples(self.uv, 11, block=19):
            actual = np.einsum("ij,ijk->ik", w, self.uv[i])
            np.testing.assert_allclose(actual, np.column_stack((x + 0.5, y + 0.5)) / 11, atol=1.0e-7)
            np.add.at(coverage, (y, x), 1)
        np.testing.assert_array_equal(coverage, np.ones_like(coverage))

    def test_subpixel_overlap(self):
        self.assertEqual(overlaps(self.uv), [])
        self.uv[1, 0, 0] = 1.0e-8
        self.assertEqual(overlaps(self.uv), [[0, 1]])

    def test_crack(self):
        # Two reversed triangles form a closed shell for the edge test.
        q = np.array([[0, 1, 2], [2, 1, 0]])
        uv = self.unit_square[q]
        cut = np.empty((0, 2), dtype=int)
        label = np.zeros(2, int)
        check_seams(q, uv, cut, label)
        uv[0, 1, 0] += 0.0001
        with self.assertRaisesRegex(ValueError, "seam"):
            check_seams(q, uv, cut, label)

    def test_modified_geometry_and_winding(self):
        v = np.column_stack((self.unit_square, np.zeros(4)))
        source = {"v": v, "f": np.array([[0, 1, 2, 3]])}
        low = {"v": v.copy(), "f": self.f, "uv": self.uv, "n": v, "tangent": v, "island": [], "z": []}
        low["v"][0, 0] += 0.0001
        with self.assertRaisesRegex(ValueError, "Geometry"):
            validate(low, source, 4096)
        low["v"] = v
        low["uv"] = self.uv[:, ::-1]
        with self.assertRaisesRegex(ValueError, "flipped"):
            validate(low, source, 4096)

    def test_border(self):
        rgb = np.zeros((11, 11, 3), dtype="u2")
        rgb[5, 5] = [12020, 23242, 65255]
        filled = np.any(rgb != 0, axis=-1)
        self.assertEqual(dilate(rgb, filled, 3), 28)
        np.testing.assert_array_equal(rgb[5, 8], rgb[5, 5])
        self.assertFalse(rgb[5, 9].any())

    def test_png_axes_and_precision(self):
        rgb = np.array([[[768, 231, 65534]], [[1, 2, 3]]], "u2")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "normal.png"
            png(path, rgb)
            data = path.read_bytes()
            png(path, rgb, srgb=True)
            encoded = path.read_bytes()
        self.assertNotIn(b"sRGB", data)
        self.assertGreater(encoded.index(b"sRGB"), encoded.index(b"IHDR"))
        self.assertLess(encoded.index(b"sRGB"), encoded.index(b"IDAT"))
        self.assertEqual(data[24:26], bytes([16, 2]))
        pixels = zlib.decompress(data.split(b"IDAT", 1)[1])
        self.assertEqual(
            pixels, b"\0" + rgb[1].astype(">u2").tobytes() + b"\0" + rgb[0].astype(">u2").tobytes()
        )


class Projection(unittest.TestCase):
    def test_asymmetric_slope(self):
        # +U points along world Y. +V therefore points along world -X.
        # A slope descending in +V must encode positive green.
        n = np.tile([0.0, 0.0, 1.0], (1, 3, 1))
        t = np.tile([0.0, 1.0, 0.0, 1.0], (1, 3, 1))
        basis = frame(n, t, np.array([[0.125, 0.25, 0.625]]))
        source = unit(np.array([[-0.23, 0.1, 1.0]]))
        rgb = encode(source, basis)
        self.assertGreater(rgb[0, 1], 32768)
        np.testing.assert_allclose(decode(rgb, basis), source, atol=0.00003)
        rgb[:, 1] = 65535 - rgb[:, 1]
        self.assertGreater(np.linalg.norm(decode(rgb, basis) - source), 0.4)

    def test_bilinear_seams(self):
        # Same corner at separate UVs. Both sides start with unrelated normals.
        single = np.array([[0.1, 0.1], [0.4, 0.1], [0.1, 0.4]])
        low = {
            "f": np.array([[0, 1, 2], [2, 1, 0]]),
            "uv": np.stack((single, single + 0.5)),
            "seam": np.array([[0, 1], [1, 2], [0, 2]]),
            "island": np.array([0, 1]),
            "n": np.tile([0.0, 0.0, 1.0], (3, 1)),
            "tangent": np.tile([1.0, 0.0, 0.0, 1.0], (2, 3, 1)),
        }
        rgb = np.empty((32, 32, 3), dtype="u2")
        rgb[:16] = [32768, 32768, 65535]
        rgb[16:] = [39321, 32768, 64873]
        proof = match_edges(low, rgb, np.ones((32, 32), bool))
        self.assertGreater(proof["before_deg"]["p95"], 10)
        self.assertLess(proof["after_deg"]["p95"], 1)
        np.testing.assert_array_equal(rgb[0, 0], [32768, 32768, 65535])

    def test_foreign_hits(self):
        class OtherSide:
            def query(self, p, n, w=None, ray=False):
                return (
                    p,
                    np.tile([0.0, 0.0, -1.0], (len(p), 1)),
                    np.full(len(p), 0.001 if ray else 0.0),
                )

        n = np.array([[0.0, 0.0, 1.0]])
        hit, _, miss, wrong, rejected = project(OtherSide(), np.zeros((1, 3)), n, np.array([0.01]))
        self.assertFalse(miss.item())
        self.assertTrue(wrong.item() and rejected.item())
        np.testing.assert_array_equal(hit, n)


if __name__ == "__main__":
    unittest.main()
