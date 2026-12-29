# Live standing-cage targets

Copy the five `FittedTargets*.cs` files together. In the Python exporter,
call `export_targets.write(stream, candidate)` with the same
`retarget.Candidate` used for fitting. The little-endian `TGT1` section
contains registration, bind frames, limb stations and convex supports.
Its size is independent of the number of recorded ticks. Keep the cage,
registration and solver calibration from one fit.

Read that section once with `new FittedTargets(reader)`. Reuse the instance
and the three arrays across frames. Each instance owns its scratch space
and can process one pose at a time.

| Argument to `Build` | Meaning |
| --- | --- |
| `Matrix4x4[116] actor` | Current post-IK joints relative to the actor, including the character scale. Use the joint ordering from `Tracks` and positive-scale transforms for the spine, head, paws, ribcage and lumbar joints. |
| `Matrix4x4[87] target` | Raw sculpt frames for the solver, with absolute handle positions in column 3. Apply the inverse bind offset only after fitting. |
| `float[9] mode` | Seat, prone, airborne, wash, landing, low, twist, right forepaw raised and left forepaw raised. |

## Standalone comparison

Run from the project root with NumPy, SciPy, a C++17 compiler and Unity
6000.7.1f1 on macOS. Use `--unity /path/to/Unity.app` for another install
location. The script runs the bundled Mono compiler and runtime with the
Unity matrix assembly. It leaves the editor closed.

```sh
python3 -B 'model/unity/targets/Tests~/test_targets.py' /path/to/cage /path/to/tracks.npz
```

The default checks every recorded tick against `Candidate.guided_target`,
then interrupts and retries a pose. It also checks interpolated inputs,
shear, a compressed axis and near-half-turn rotations. The test rejects
nonfinite output, absolute element errors above 0.000001, missing posture
coverage, invalid homogeneous rows and managed allocations after warm-up.
Use `--stride 50` for a sampled development check.

This checks target generation. Run the downstream fit, contact checks
and visual review separately before approving the animated body.
