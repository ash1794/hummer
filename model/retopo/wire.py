"""Orthographic review of the actual fitted quads and inserts. No image assets."""

import argparse
import struct
import zlib
from pathlib import Path

import numpy as np
from net import unit
from surface import Surface, compile_library


def png(path, pixels):
    def block(tag, b):
        return struct.pack(">I", len(b)) + tag + b + struct.pack(">I", zlib.crc32(tag + b))

    h, w, _ = pixels.shape
    stream = b"".join(b"\0" + r.tobytes() for r in pixels)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + block(b"IHDR", struct.pack(">2I5B", w, h, 8, 2, 0, 0, 0))
        + block(b"IDAT", zlib.compress(stream, 6))
        + block(b"IEND", b"")
    )


def view(parts, centre, width, yaw=0, tilt=0, w=720, h=560, lines=True):
    yaw, tilt = np.radians([yaw, tilt])
    right = np.array([np.cos(yaw), np.sin(yaw), 0])
    forward = np.array([-np.sin(yaw) * np.cos(tilt), np.cos(yaw) * np.cos(tilt), -np.sin(tilt)])
    up = np.cross(right, forward)
    y, x = np.mgrid[: h * 2, : w * 2]
    samples = (
        centre
        - 25.0 * forward
        + (x.ravel()[:, None] + 0.5 - w) * right * width / (w * 2)
        - (y.ravel()[:, None] + 0.5 - h) * up * width / (w * 2)
    )
    pixels = np.tile([234.0, 236.0, 238.0], (len(samples), 1))
    depth = np.full(len(samples), 1e30)
    light = unit(-forward * 0.9 - right * 0.59 + up * 0.81)
    for material, part in parts:
        section = part.v - centre
        if np.min(abs(section @ right)) > width * 0.5 or np.min(abs(section @ up)) > width * h / w * 0.5:
            continue
        pos, n, d, tri, bary = part.query(samples, forward, ray=True, coordinates=True)
        hit = (d < 1e4) & (d < depth)
        depth[hit] = d[hit]
        tri, bary, n = tri[hit], bary[hit], n[hit]
        shade = 0.53 + 0.36 * (n @ light) + 0.13 * (n @ (-forward))
        colors = material[tri // 2] * shade[:, None]
        if lines:
            q = part.v[part.f[tri]]
            e0 = q[:, 1] - q[:, 0]
            e1 = q[:, 2] - q[:, 0]
            alt = np.abs(np.cross(e0, e1) @ forward)
            dist = (
                alt[:, None]
                * bary
                / np.maximum(
                    1.0e-12,
                    np.linalg.norm(
                        np.cross(np.roll(q, -1, axis=1) - np.roll(q, 1, axis=1), forward), axis=-1
                    ),
                )
            )
            dist[np.arange(len(tri)), np.where(tri % 2 == 0, 1, 2)] = 1e6
            alpha = np.clip(1.15 - 2.0 * dist.min(1) * w / width, 0, 0.885)[:, None]
            colors = colors * (1 - alpha) + np.array([18, 29, 40]) * alpha
        pixels[hit] = colors
    return np.clip(pixels.reshape(h, 2, w, 2, 3).mean(axis=(1, 3)), 0, 255).astype("u1")


def sheet(folder, target, bodies):
    compile_library(folder.parent / ".bvh")
    parts = []
    for name in bodies:
        file = folder / (name + ".npz")
        with np.load(file) as d:
            zones = d["z"]
        colors = np.tile([208, 210, 215], (len(zones), 1))
        colors[zones == "Iris"] = [112, 134, 130]
        colors[zones == "Pupil"] = [33, 39, 42]
        if name == "Nose":
            colors[:] = [194, 167, 161]
        parts.append((colors, Surface(file)))
    plates = [
        ((0, -2.1, 9.71), 4.89, 0, 2),
        ((0, -2.1, 9.81), 4.96, 43, 8),
        ((0, 0.25, 0.569), 2.88, -18, 31),
        ((0.82, 1.21, 4.61), 2.38, 136, -18),
        ((0, 8.82, 6.14), 4.91, 149, 6),
        ((0.91, 9.52, 0.53), 1.99, 42, 28),
    ]
    panes = [view(parts, *plate) for plate in plates]
    side = view(parts, (0, 5.65, 5.72), 20.61, 90, 0, 1440, 848)
    png(target, np.vstack([side, *[np.hstack(panes[k : k + 2]) for k in (0, 2, 4)]]))
    for _, s in parts:
        s.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dir", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("names", nargs="+")
    args = parser.parse_args()
    sheet(args.dir, args.target, args.names)
