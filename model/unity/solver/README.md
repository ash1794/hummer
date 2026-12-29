# Live fitted skin

Use the same standing cage, post-IK registration and fitted reference for the entire character. A new cage needs its own complete `model/posing/recorded.py` run and audit. Keep the reference and all generated files under ignored `checks/`.

## Integration

Add `model/posing`, `model/unity/targets` and `model/unity/solver` to the exporter’s Python import path. Set `HUMMER_FIT_REFERENCE` to the recorded `skin.npz` and optionally set `HUMMER_FIT_CACHE` to a private cache path. The cache key includes the reference, tracks, bind tables and Python solver sources. Write both sections to the same stream using one `retarget.Candidate`.

```python
export_targets.write(stream, candidate)
export_solve.write(stream, candidate)
```

Copy all three `FittedSolve*.cs` files and the companion `FittedTargets*.cs` files. Construct `new FittedTargets(reader)` followed by `new FittedSolve(reader)`. Reuse one instance and set of arrays per concurrent pose.

```csharp
targets.Build(actor, target, mode);
solver.Solve(target, mode, skin);
```

The builder takes 116 actor-local matrices and writes 87 sculpt-space goals and nine posture signals. The solver writes 87 affine skin matrices with the inverse bind translation already applied. Use the original four vertex weights. Preserve shear. Apply the sculpt-to-actor transform once.

The solver takes four elastic steps, starting with the supplied rotations. Two smooth pose-space regressions correct the remaining pressure and posture residual. The pelvis and tail root share a corrective. The guards project selected floor, edge, corner and forearm constraints. The skull and four paw transforms stay fixed. No clip names, tick values, sample sequence or playback matrices enter the runtime calculation.

## Verify a candidate

Run at the project root with Python 3.11+, NumPy, SciPy, a C++17 compiler and Unity’s bundled Mono. Use a fresh output directory. `TRACKS` is the exact capture used by the offline fit. `EXTRA` is a second capture with that unchanged prefix followed by separate clips. The extra frames stay outside calibration. Omit `--extra` when only the original capture is available.

```sh
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python3 -B 'model/unity/solver/Tests~/test_solve.py' \
  "$CAGE" "$TRACKS" "$RECORDED/skin.npz" checks/solve-final \
  --holdout --extra "$EXTRA" --workers 4
```

The default runs every tick. `--stride 60` is a development sample that retains known difficult poses. `--unity` takes the path to Unity.app and `--targets` overrides the companion source directory. The test calls Mono directly and leaves the editor closed.

Inspect `candidate/summary.json` and `holdout/summary.json`. The latter rebuilds both regressions and the motion-dependent guard selection with ten whole clips excluded, then checks those clips. `frames.jsonl` identifies failures by source index, clip and tick. Matrix and vertex errors compare against the original offline fit in sculpt units. Additional clips have independent geometry checks only. The test rejects nonfinite output, history dependence after interruption, managed allocations after warm-up, rigid drift, triangle contacts, quad failures, edge distortion outside 0.25–1.75, nonpositive volume and floor violations.

Coverage is discrete and includes the body, nose and eye inserts. Check interpolated motion, whiskers, eyelids, coat, accessories, scenery and the rendered player separately. Timing covers `Solve` under Mono.
