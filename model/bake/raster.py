"""Sample a UV triangle mesh with one ownership rule on shared edges."""

import struct
import zlib
from pathlib import Path

import numpy as np
from audit import cross2
from scipy.ndimage import distance_transform_edt


def samples(uv, size, block=400000):
    uv = uv.astype("f8") * size
    lo = np.maximum(0, np.ceil(uv.min(1) - 0.5).astype(int))
    hi = np.minimum(size, np.floor(uv.max(1) + 0.5).astype(int))
    ext = hi - lo
    count = ext[:, 0] * ext[:, 1]
    stop = np.cumsum(count)
    start = stop - count
    for offset in range(0, stop[-1], block):
        flat = np.arange(offset, min(offset + block, stop[-1]))
        face = np.searchsorted(stop, flat, side="right")
        y, x = np.divmod(flat - start[face], ext[face, 0])
        x += lo[face, 0]
        y += lo[face, 1]
        pt = np.column_stack((x + 0.5, y + 0.5))
        bary = np.empty((len(face), 3), dtype="f8")
        keep = np.ones(len(face), bool)
        for corner in range(3):
            a = uv[face, corner - 2]
            b = uv[face, corner - 1]
            delta = b - a
            # Antisymmetric form, so reversing a shared edge negates its value.
            w = cross2(a - pt, b - pt)
            closed = (delta[:, 1] > 0) | ((delta[:, 1] == 0) & (delta[:, 0] < 0))
            keep &= (w > 0) | ((w == 0) & closed)
            bary[:, corner] = w
        if keep.any():
            bary = bary[keep]
            bary /= bary.sum(axis=1, keepdims=True)
            yield face[keep], x[keep], y[keep], bary.astype("f4")


def dilate(img, covered, radius):
    dist, src = distance_transform_edt(~covered, return_indices=True)
    fill = (dist <= radius) & ~covered
    img[fill] = img[src[0, fill], src[1, fill]]
    return int(fill.sum())


def png(path, rgb, *, srgb=False):
    """RGB8/RGB16, UV origin at bottom left. Pass encoded sRGB values for albedo."""
    if rgb.ndim != 3 or rgb.shape[2] != 3 or rgb.dtype not in (np.uint8, np.uint16):
        raise ValueError("Expected 3-channel unsigned pixels")

    def chunk(key, data):
        return struct.pack(">I", len(data)) + key + data + struct.pack(">I", zlib.crc32(key + data))

    h, w, _ = rgb.shape
    bits = 8 * rgb.itemsize
    pixels = rgb[::-1].astype(">u2" if bits == 16 else "u1", copy=False)
    raw = b"".join(b"\0" + line.tobytes() for line in pixels)
    header = struct.pack(">2I5B", w, h, bits, 2, 0, 0, 0)
    transfer = chunk(b"sRGB", b"\x00") if srgb else b""
    Path(path).write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + transfer
        + chunk(b"IDAT", zlib.compress(raw, 2))
        + chunk(b"IEND", b"")
    )
