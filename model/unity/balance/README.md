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
