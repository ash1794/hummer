# Hummer articulation study

This study reads the standing quad cage and its three fitted inserts. It produces a separate editable Blender rig and a measured motion test. The active player continues to use its existing character.

From the project root, use Python 3.11 or newer with NumPy and SciPy, a C++17 compiler and Blender 4.5 LTS. Set `CXX` and `BLENDER` to override the executables. Point the second command at a directory containing `body.npz`, `Nose.npz`, `Eye.L.npz` and `Eye.R.npz`. Use a new study name each time.

```sh
python3 -B model/posing/test_verify.py
python3 -B model/posing/study.py /path/to/retopology move-01 --keep-evaluated
```

Open `checks/posing/move-01/Hummer movement.blend` and use the timeline markers. The first frame is the neutral bind. The source body remains editable as quads. The first modifier skins it and the second fixes the export split to corners 0–2. Disable the latter to inspect the loops. All three inserts follow the rigid skull. The short bone handles share the same axes as the rest mesh.

## Articulation and evidence

The skeleton has 65 controls. Positions come from the tagged elbow, wrist, stifle, hock, paw and caudal rows. Surface distances from each limb distribute deformation into the sternum and pelvic folds. The final weights sum to one and have at most four active influences. The distributed neck bend preserves a rigid face, and the 29 tail controls follow measured cross sections. For loaded stance the sagittal solve finds the limb bend that restores the paw height, aligns the chain to the pad and counter-rotates the paw.

The local timeline covers both sides of a 62° look, 52° tuck with up to 32° turn, foreleg reach, backward step, flexion through the elbow and wrist, near-contact paw wash, hip and hock movement, raised and sweeping tail, diagonal movement, an interruption, a retry and 0.70 study units of compression with all pads planted. The wash leaves clearance for the absent tongue. The rear frame stays in the asymmetric standing stance.

The test saves, reopens and evaluates every integer frame in Blender at 24 Hz. It checks the exported triangles, vertex order through an independent skin calculation, and these conditions on the evaluated positions.

- Every contact within a part or between parts fails, including coplanar overlap. Ordinary shared vertices and edges are allowed. A single shared vertex never exempts a pair from testing for further overlap.
- Every corner must retain positive area and agree with its quad normal and the skinned bind frame. All four volumes stay positive. The flex test retains the previous 0.25–1.75 edge-length bounds.
- Pads may never go below Z zero. Planted pad drift, change below the starting pad surface, rigid skull drift and disagreement with independent skinning each have a numerical allowance of 0.00002 study units. The contact test uses no penetration allowance.
- A deliberately overraised paw must cross the muzzle. A folded forearm quad and recessed nose must also fail their respective checks. The geometric unit tests exercise tangent, coplanar and shared-index cases in both orders.

Read `summary.json` for file hashes, markers, worst values and rejected controls. `frames.json` records all samples and the initial failing face IDs. `evaluated.npy` is optional and holds float32 Blender positions in part order. Any failed frame produces a nonzero exit code.

## Reuse

`skin.npz` contains the original per-part positions, faces and zones, joint names and parents, origins, four body indices and weights, authored channels and sampled transforms. `local` stores local rotation matrices, `quaternion` uses x,y,z,w and `move` is the displacement from the neutral joint origin. `skin[frame,joint]` acts on a homogeneous bind vertex as a column vector. The world-aligned inverse bind is a translation by the negative joint origin. Frame indices in the archive begin at zero. Blender and the JSON reports number them from one.

Authoring axes are +X toward Hummer’s left, −Y forward and +Z up. For comparison to the player, map directions to (−x, z, −y) and convert distances by 0.38931/8.304. Apply the actor registration separately. The player rig already includes its 0.37 scale in the captured actor matrices.

The result applies to the sampled study only. Subframes, deeper compression, seated motion, landing, the coat, blink, whiskers, accessories, scenery and Unity playback require their own tests. Rebind and repeat after any geometry change.
