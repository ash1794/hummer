# Hummer articulation study

## One-paw balance

Run `python3 -B model/posing/test_balance.py` for the timing checks. Add
`--measure /path/to/cage checks/posing/balance-01` to replay the two
loaded lifts and an otherwise identical right lift without the shift.
The shoulder moves towards the supporting foreleg before frame 11.
The lifted paw touches down by frame 66, while the shoulder still bears
weight. Each 76-frame take writes a reopened Blender evaluation, linear
sweep, quarter-frame samples and a CSV of frame, supporting shoulder X
displacement and free paw clearance in sculpt units. These measurements
only cover the bare Blender character. Repeat on final runtime vertices.

This study reads the standing quad cage and its three fitted inserts. It produces a separate editable Blender rig and a measured motion test. The active player continues to use its existing character.

From the project root, use Python 3.11 or newer with NumPy and SciPy, a C++17 compiler and Blender 4.5 LTS. Set `CXX` and `BLENDER` to override the executables. Point the second command at a directory containing `body.npz`, `Nose.npz`, `Eye.L.npz` and `Eye.R.npz`. Use a new study name each time.

```sh
python3 -B model/posing/test_verify.py
python3 -B model/posing/study.py /path/to/retopology move-01 --keep-evaluated
python3 -B model/posing/study_sweep.py checks/posing/move-01 checks/posing/move-01-between
python3 -B model/posing/study_subframes.py checks/posing/move-01 checks/posing/move-01-quarters
```

The sweep bounds linear interpolation between each pair of deformed
meshes. Blender also interpolates the joint controls. Reopen the file
and sample each quarter, half and three-quarter time to check that
path separately. Keep both checks. A bent leg can move its planted
pad during a pressure change even when the two end poses agree.

Open `checks/posing/move-01/Hummer movement.blend` and use the timeline markers. The first frame is the neutral bind. The source body remains editable as quads. The first modifier skins it and the second fixes the export split to corners 0–2. Disable the latter to inspect the loops. All three inserts follow the rigid skull. The short bone handles share the same axes as the rest mesh.

## Articulation and evidence

`study_sweep.py` validates the saved mesh order, evaluated positions and
hashes of the reopened Blender study. It checks linear motion between all
successive evaluated positions. Check actual intermediate bone rotations
separately. Quaternion interpolation, physics and the final engine pose
can move a point outside the line between sampled positions.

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

## Recorded movement

The second test uses the measured actor poses. It fits a separate 87-handle skin to each sample. It does not change the 65-joint local study or any Unity object.

```sh
python3 -B -m unittest discover -s model/posing
VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 -B model/posing/recorded.py /path/to/retopology /path/to/tracks.npz take-01 --workers 4
python3 -B model/posing/continuity.py checks/recorded/take-01 checks/recorded/take-01-between --workers 4
```

The input is the offline recorder archive with 116 post-IK joints. It needs `clip`, `tick`, `fps`, `names` and actor-relative `pose[time,joint,4,4]` with column-vector transforms. Registration uses `registration` tick 89. The capture already contains rig scale, carriage and IK. The meshes must be in the registered stance, with consistent face zones and joint landmarks. Rebuild the weights and solver matrices for each revision.

A full run evaluates every input tick. For a quick development sample add `--stride 60`. This includes clip endpoints, selected joint extrema and the known difficult turns, paw transfers, washes, leaps, landings and wake interruptions. The report records whether every tick was covered.

### Motion fit

`pose_guides.py` derives posture from the source joints. It guides elbows,
wrists and hocks into the reach, landing or folded paw position. It
recalculates toe clearance after blending the airborne paw pitch. A rotated
pad may touch the floor even if its center clears. The independent Blender
rig uses neck flexion to support the chin as the paw rises. Inspect both
wash directions before judging the result.

Recording writes `inputs.json` before launching the per-frame workers. A
missing or changed input at completion fails the run. Retain the interrupted
output for diagnosis and rerun in a fresh directory. Work with a fixed source
tree throughout. Matching start and end hashes cannot detect a change
that was undone mid-run.

1. Convert the measured axes to sculpt space and subtract the mean registered forepaw anchor. Use the proper rotation from each linear block so the source scale cannot shrink the replacement body.
2. Bind five trunk stations, nine neck and skull handles, eleven sections on each limb and twenty-nine tail sections. Surface distance keeps the sleeve fields on their own side of the medial folds. The skull, inserts and all four soles have a single rigid influence.
3. Compute one goal per handle from the current sample. The shoulders and hips determine compression and bank. Wrist and hock profiles preserve space for the folded limbs. Support directions separate the cheek from the raised paw. The tail follows the recorded tangent sequence at the new bind length. The mapping uses no animation names, tick switches or hidden retiming.
4. Solve for the affine handle matrices in the reduced skinning basis. Alternate local rotation estimates and linear solves for 15 iterations. Hold the skull and four paw matrices exactly. Two pressure corrections act on the signed body volume, with three local strain iterations after each. Finish with up to 20 more strain iterations, exiting when no correction is made. These soft constraints guide the fit. The independent geometry check decides the result.
5. Pack 32-bit matrices and replay four weighted transforms per vertex, including the rigid inserts. Compare with the double-precision sparse evaluation. Apply the study's intersection, corner, volume, floor and edge tests to the float32 result. For each source joint within 0.00002 sculpt units of its registered pad height, measure the actual sole against the recorded rigid paw motion with its lowest vertex on the bind plane. This measures extra slip introduced by retargeting. It does not remove sliding already in the source animation.

`checks/recorded/take-01/frames.jsonl` records every input index, clip, tick, errors and measured extrema. The `active` count is the number of soft updates during the last solver iteration. The independent `errors` map records hard failures. Contact failures include counts by region, example triangle indices, a posed triangle center and both bind centers. `summary.json` records source hashes, worst samples, clip coverage, the first failure per clip and all failed ticks. The process fails on any rejected sample.

### Contact between samples

Give each run a fresh output directory. The single-worker and parallel recorders evaluate the same samples in recording order. Each worker owns its solver and collision tree. The serial path is the default. A stride is useful for development. It always includes the known shoulder, paw and tail failures along with the regular samples and extrema.

The interval check verifies the hash of the complete recording and its sample log. It then replays the stored four-influence skin in float32. Each pair of successive ticks in a clip defines a straight path for every vertex. Separate clips end and start independently. The complete run must account for exactly one fewer interval than samples in each clip. The optional `--sample` mode skips gaps in partial recordings and is for diagnosis only.

The swept triangle test checks adjacent and distant faces. The edge-length extrema and lower bounds for corner orientation and fold use the entire interval. A turning surface is compared to its transported orientation at both ends. Reaching the subdivision limit without certifying separation or positive orientation counts as a failure. Inspect `runs.jsonl` for the start tick, triangle IDs, zones and any failed bounds. Tests include a direct crossing with clean endpoints, a rigid turn through 110 degrees, a collapsed mid-turn, a compressed tail tip and a near-rigid heel with very little leverage.

These checks cover body, nose and eyeballs. Test blinking and whiskers separately with `model/portrait/test_features.py` and `model/portrait/test_whiskers.py`. Recheck actual exported poses when interpolation, contact response, transitions, accessories, grooming or game-engine transforms change.

### Playback contract

The archive `skin.npz` stores the bind geometry in part order, body vertex indices and weights, `head` for all insert vertices, `origins`, and `skin[time,handle,4,4]` in float32. A homogeneous bind vertex is a column vector. Apply its four matrices and sum the four weighted results. Each face uses the audited triangle split 0–2. If the renderer duplicates vertices at material seams, each duplicate must inherit the original vertex's complete skin data.

In column-vector form the stored `axes` and `origin` map actor coordinates to the study. The inverse map C has linear block `axes.T / unitsPerActorUnit` and translation `axes.T @ origin / unitsPerActorUnit`. If the bind vertices have already been converted to the actor frame, use `C @ skin @ inverse(C)`. Apply the actor-to-world transform once. The matrices can have shear, so decomposing each into a single translation, rotation and scale can change the result.

For an exact offline replay in a later game test, send the first three rows of each matrix to a four-weight affine skin shader, indexed by captured clip and integer tick. For live control, capture the same ordered actor matrices after IK and evaluate `Candidate.map_pose` with the registered rotation basis. Precompute the sparse bind and reduced matrices once, run the fit and refresh the 87 matrices. The Python and C++ implementation is a reference for that port. The set of recorded clips is not a live controller. Neither frame cost in the player nor parity with a renderer has been verified here.

The evidence covers only the submitted samples and the tested bind geometry. Continuous interpolation between ticks, changed controller inputs, eyelid motion, fur, whiskers, wearables, environment contacts and a player build each need distinct evidence. A changed pose or bind must be checked again. Keep the first failing run separately so a correction can be compared on the same triangle IDs and action ticks.

## Neutral corrective

To check a separate neutral option against the registered stance, provide both directories in that order. Both need `control.npz`, `body.npz` and all three inserts. The interval checker reuses `model/portrait/blink_sweep.cpp` and `test_features.py`. Pass `--portrait /path/to/model/portrait` if they live in another checkout.

```sh
python3 -B model/posing/neutral.py /path/to/neutral /path/to/registered transfer-01
```

The test requires matching quad topology, face labels, vertex counts and unchanged insert positions. If the neutral directory includes `corrective.npz`, both stored displacement arrays must match the double-precision endpoint differences exactly. It checks all linear blends by swept triangle bounds and adaptive separating axes with a 0.000004-unit guard. An unresolved pair fails. Bernstein bounds test corner orientation and folds. Edge extrema are measured against both endpoints. A separate 61-step float32 replay tests the actual positional corrective. The feet intentionally change horizontal position during this bind transfer. Apply the full corrective before using the registered motion palette. A simultaneous partial corrective and arbitrary animated pose is outside this test.

## Combined contact review

Use the [fitted cage and posed study](../portrait/README.md#fitted-pose),
the Blender sweeps at the start of this page and the full recorded run above.
Point `TRACKS` to the same [Unity capture](../validation/README.md) used for
`take-01`. Run the fitted blink check separately. Use fresh evidence folders.

```sh
set -eu
: "${TRACKS:?Set TRACKS to the recorded tracks.npz}"
for tier in standard dense
do
  set --
  if [ "$tier" = dense ]; then set -- --render; fi
  python3 -B model/portrait/test_whiskers.py --cage checks/quad-study \
    --study checks/posing/move-01 --recorded checks/recorded/take-01 \
    --out "checks/fans-$tier" --floor --workers 4 "$@"
done
python3 -B model/validation/test_contact_review.py
python3 -B model/validation/contact_review.py \
  --cage checks/quad-study --study checks/posing/move-01 \
  --segments checks/posing/move-01-between --quarters checks/posing/move-01-quarters \
  --tracks "$TRACKS" --recorded checks/recorded/take-01 \
  --sweep checks/recorded/take-01-between \
  --whiskers checks/fans-standard --dense checks/fans-dense
```

This joins the reports by the actual input and output digests. A dropped tick,
duplicated interval, failed control, stale tool, unverified floor response or
mixed cage fails the review. The minimum capture is the 16 clips of 1.1.0.
A new capture may add cases. If an intentional edit replaces an old clip,
retain the old failure as a focused test before updating the coverage list.

Linear vertex sweeps cover the straight path between two sampled skins.
Quarter frames check additional points on the Blender joint path. Neither
method covers an arbitrary nonlinear interpolation in Unity. Recheck the
engine's final triangles, blinks, fur and wardrobe independently.

Use the [paired paw checks](../portrait/README.md#both-paws-and-the-chin)
before accepting a coat. The standing exercise caps the head dip at 41°
on the wash. The previous 52° dip passed the skin checks while pushing toe
fur into the chin. The independent deep tuck retains its original range.
Do not shorten the exercise, mask the toe hair or introduce a contact
allowance to make the wash pass.
