# Forepaw support during the seated wash

## Integration at ad573fe

In `model/unity/FittedPlayback.cs`, add an instance field alongside `fit`.

```cs
readonly FittedBalance balance = new FittedBalance();
```

In `Update`, insert the second line immediately after the existing solve.
Keep it ahead of `surface.Apply`, so the coat and whiskers see the same shift.

```cs
fit.Solve(target,posture,Skin);
balance.Apply(actor,Skin,posture,dt,take,age,blend);
```

`local_install.py` already passes the resolved take, its age in seconds
and the incoming crossfade weight. It copies this directory and skips
`Tests~`. Preserve one instance per actor. Each call needs freshly solved
matrices in sculpt coordinates. The correction changes their translations
in place. A zero time step clears the outgoing blend.

## Calibration

The short wash raises the left forepaw. The full wash repeats with the
right forepaw after 7.25 seconds. The pulse in `src/grooming.js` lifts
at 0.225 seconds and returns by 6.812 seconds. The load starts before
lift and stays past touchdown. A live shoulder midpoint removes the shift
already present in the source animation from the 0.306 sculpt-unit budget
in `model/posing/balance.py`. Both front paws can still be planted at the
start of a transfer, so a raised-paw signal alone would trigger too late.

The 65-control study and 87-handle fit share the same body vertices.
The neck and foreleg weights approximate a least-squares projection of
the standing displacement on those vertices, clamped to unit response.
The seated pelvis and tail share a smaller horizontal shift to preserve
floor contact. A raised forearm follows the head through the wipe.
The four rigid pad handles stay unchanged while planted.

## Regression

Use the same 60 Hz post-IK recording and 87-handle `skin.npz` used to
fit Hummer. From the project root with NumPy, SciPy and the bundled
Mono compiler on macOS, run the following command.

```sh
python3 -B 'model/unity/balance/Tests~/test_balance.py' /path/to/tracks.npz /path/to/skin.npz
```

Use `--unity /path/to/Unity.app` for another installation. The test
runs Mono with the matrix assembly and leaves the editor closed. It
checks support before lift, through the gesture and at touchdown on
both sides, exact planted pad handles, cheek alignment, interruption,
bounds, identity outside the gesture and managed allocations after warmup.
The recorded timing cases cover the two face passes, short wash and
interruption into movement. A second interrupted wash is checked when
the additional wake-up recording is present.

To exercise another solver, supply `--live /path/to/palette.npz` containing
`skin` of shape `(frames, 87, 4, 4)` before the balance step and `air`
of shape `(frames,)` from posture channel 2, in the exact track order.
Use the original `skin.npz` as the mesh reference for that same cage.
Add `--contacts` with a C++17 compiler to check static triangles, floors,
quad orientation and edge stretch on every changed body, eye and nose
pose. These checks exclude between-frame motion, expression morphs,
coat, accessories and rendering.

## Folded hind legs in Sphinx and sleep

The upright sit has a visible forward-facing hind paw. As Hummer settles onto his chest, the hock disappears under a rounded thigh. The fitted rig used to leave an open loop behind each paw. The reference for the silhouette is real footage of him settling on a bag and sitting beside his tunnel. Joint positions under the coat are inferred.

`FittedRest.Apply` follows weight transfer in both copies of `FittedPlayback`. The product of the prone and low guides eases the fold without a separate timer. A 27-handle corrective leaves the paw anchors, shoulders, idle sit and gait untouched. It runs on the shared skin before both coat tiers and the whisker attachments. The reference is private. The runtime table, fit and regression are part of the project.

After [exporting the full pose set](../README.md), use the same Unity and scientific Python environment with NumPy and SciPy.

```sh
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
"$P" -B 'model/unity/balance/Tests~/rest.py' "$RUN/fit/candidate" "$RUN/rest-audit" --unity "$UNITY_APP" --refit
```

This compiles the shipped target, solve and rest code against the Editor's Mono libraries. It replays the saved actor matrices, checks unaffected handles exactly, then tests the body triangles for self-intersections, floor clearance, edge stretch, volume and rotation on every affected frame. It also measures how far each hock projects at rest. With `--refit`, the offline optimizer refits three frames and writes `Deltas.txt` beside the audit for comparison. The optimizer can vary slightly across scientific libraries. The checked-in coefficients determine the actual game. Always review both sides, rear, entry and exit in the furred player as well. This test covers the body mesh and recorded motions, not every possible live transition or individual hair.
