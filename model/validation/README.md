# Hummer's shipped motion in a local test project

This recorder runs the 1.1.0 Unity rig and motor at the game's 60 Hz tick. It reads the final transforms after the runtime blends, procedural carriage, paw placement, eye controls and tail solve. It also checks the result against Unity's native skinned meshes. The input sequences are scripted. They do not simulate a full playthrough or test shader deformation.

## Capture

Use an activated local Unity 6000.7.1f1 editor on macOS, NumPy, locally available Unity packages and the matching generated resources. The launcher uses the macOS application sandbox to block outbound IP traffic beyond localhost for the editor process. Set `UNITY_BIN` if the editor is outside its usual Hub path. Run these commands from the game root with a fresh name.

```sh
python3 -B model/validation/record.py take01 --resources Unity/Assets/Hummer/Generated/Resources
python3 -B model/validation/test_record.py checks/runtime/take01/export -v
```

It checks the tracked Unity inputs against the baseline used by [the standing study](../form/baseline/capture.py). It copies only those inputs and four hash-checked generated resources into a temporary project under ignored `checks/runtime/`. The recorder is guarded by `UNITY_EDITOR`. It is copied outside the Editor assembly in that temporary project so it can read the same internal fields as the player. Keep the source project and its generated assets unchanged. The scratch project is removed after capture.

The output folder contains the editor log and source hashes. Its `export` subdirectory contains compressed `tracks.npz`, a human-readable `tracks.json` with per-clip ranges and source names, and `probes.npz` with sampled rest vertices, weights and native mesh positions. Keep those files local.

## Read the data

Use Unity's left-handed axes with X right, Y up and Z forward. Multiplication is matrix times a column vector. Arrays use row and column as the last two axes. World and actor positions use gameplay units. The rig's 0.37 scale is already included in the actor-space transforms.

```python
import numpy as np

with np.load("checks/runtime/take01/export/tracks.npz", allow_pickle=False) as archive:
    d = dict(archive)

i = np.flatnonzero((d["clip"] == "rest_cycle") & (d["tick"] == 2106)).item()
bones = d["pose"][i]                        # 116 local-to-actor transforms
points = bones[:, :3, 3]                    # joint centers in actor space
world = d["actor"][i] @ bones               # local to Unity world
mesh_world = d["actor"][i] @ d["pivot"][i]  # animated mesh pivot
delta = bones @ np.linalg.inv(d["rest"])    # body bind actor to pose actor
```

For replacement vertices, express the candidate in the matching rest frame before applying a delta. The older skeleton has asymmetric feet and an elevated tail in its authored bind. The neutral photographed alignment differs from that bind. A candidate fitted to a settled reference pose can use `bones @ np.linalg.inv(d["pose"][89])` as a starting point if its rest correspondences have first been checked against registration tick 89. Reassess any offset between the real and replacement centers of rotation.

For original Unity mesh vertices, use `bones @ d["bindposes"][part]` before blending the four influences. Part 0 is the coat. Part 1 holds features and plume. Part 2 is the scarf. The three bind sets are preserved separately. The bound body rest frame is constructed from the first set.

| Field | Interpretation |
|---|---|
| `clip`, `tick`, `time` | Sequence, zero-based sample index, elapsed seconds since the first sample of that sequence |
| `state`, `age` | State and age passed to HummerRig.Pose |
| `phase`, `grounded`, `landed` | Motor phase, contact and one-tick touchdown event |
| `take`, `take_age` | Executed take and age after aliases and automatic transitions. Empty take invokes procedural locomotion. |
| `lead_a`, `lead_b` | Directional departure pair. Ignore both whenever lead_a is empty. |
| `drive_x`, `drive_z`, `sprint`, `speed`, `turn`, `input` | World drive, speed mode, normalized speed and turn, one-tick scripted events |
| `names`, `parents`, `paths` | Source joint order and parent indices. A parent of −1 means Body pivot. Sibling indices disambiguate repeated names. Paths include the two inserted Lid plane transforms. |
| `paw_world`, `toe_world` | Runtime paw control and toe contact points, 0.045 and 0.086 forward in unscaled rig units. Each array is already in world space. |
| `lick`, `gaze`, `whiskers` | Tongue activity and two renderer property vectors |

All motion sequences apart from the standing registration set the playable flag. A fresh actor starts each sequence. The registration sample at tick 89 matches the standing study's settled portrait-tail setting. Gaits, turning, jumps, the pounce and stops use the game motor. The action schedule includes a complete fullGroom take between sit and loaf, followed by nap and stretch. It also covers ordinary grooming, a rolling pose, seated directional departures and movement interrupting grooming and sleep.

Joint landmarks use zero-based indices. The leg chains are ordered by bind position. The principal limb controls share the animated pivot as their parent, so treating each chain as recursively parented would double its motion.

| Limb | Hip or shoulder | Stifle or elbow | Hock or wrist | Heel | Paw |
|---|---:|---:|---:|---:|---:|
| Hind +X | 13 | 17 | 21 | 25 | 26 |
| Hind −X | 27 | 31 | 35 | 39 | 40 |
| Fore +X | 41 | 45 | 49 | 53 | 54 |
| Fore −X | 55 | 59 | 63 | 67 | 68 |

The head is joint 2. The tail uses 69 through 97. Nape, lower neck, ribcage, lumbar and both scapulae use 98 through 103. The arrays retain nonuniform scales and the complete lid hierarchy through the composed matrices.

## Verification limits

The check reconstructs native positions on the body and feature meshes at state changes, input events, segment ends and regular intervals. It also reproduces paw and toe positions in world space at every recorded tick. The tests corrupt a copy in memory to demonstrate sensitivity to doubled scale, switched wrists, incorrect bind sets, contact drift and a missing tick. The comparison tolerates 0.0001 game unit for single-precision transforms at campus coordinates.

The propulsive motor and pose solver run in the Editor with specific scheduled inputs. Camera logic, NPC targeting, rendered fur displacement, material contacts, guard hairs, arbitrary terrain, collision geometry of a replacement body and the handheld player remain separate checks. A joint-distance minimum identifies a useful inspection frame. It cannot determine whether two surfaces intersect.
