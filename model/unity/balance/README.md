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
