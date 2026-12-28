"""Blender regression for an interdigital cut that a whole-quad test missed."""

import runpy
from pathlib import Path

import numpy as np

split_check = runpy.run_path(str(Path(__file__).resolve().parents[1] / "inspect_mesh.py"))["split_check"]

# Two neighbouring quads from the old right forepaw. On the 0–2 split
# triangles 1 and 2 are disjoint in index space but cross in world space.
v = np.array(
    [
        [-0.39038745, -0.37438822, 0.29409057],
        [-0.37714517, -0.41614884, 0.13340335],
        [-0.38421056, -0.30608985, 0.01536477],
        [-0.36584350, -0.33995101, 0.00567003],
        [-0.37415409, -0.38902766, 0.05523504],
        [-0.35561264, -0.37502030, 0.21338852],
    ],
    dtype="f4",
)
f = np.array([[3, 4, 1, 2], [4, 5, 0, 1]])
if split_check(v, f)[1] != [(1, 2)]:
    raise ValueError("Missed the front paw crossing")

# This unfolded pair has identical connectivity and must pass.
v = np.array([[2, 1, 0], [1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]])
if split_check(v, f)[1]:
    raise ValueError("Flagged a sound adjacent pair")
