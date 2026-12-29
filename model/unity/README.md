# Fitted Hummer in Unity

**Offline study.** This directory sits outside the shipping Unity project. The game still loads the tagged 1.1.0 character. The comparison installer uses the released actor and a replacement rendering path only in an isolated trial. A full import, a tested player and release approval are separate milestones.

## What moves

The post-IK pose of the existing 116-joint character supplies the inputs. [Targets](targets/README.md) transform those into 87 handles. [The solver](solver/README.md) fits the standing skin. [Weight transfer](balance/README.md) offsets the supporting shoulder during a wash. [Local expression](articulation/README.md) carries ear, lip and tongue controls into the skin and compatible secondary geometry. Lids use fitted blink keys. Player control, cameras and companion cats stay with the existing game.

## Reproduce a packet

Run from the repository root with the project's scientific Python environment, Clang and the pinned Unity Mono tools. Keep the original source paths, references and generated resources local. Use a fresh, ignored output directory each time. See [the recovery note](../../HANDOVER.md) for the saved packet.

Set `P` to the Python executable. Set `C` to the standing cage, `M` to the complete offline pose audit, `T` to the original recorded tracks and `EXTRA` to a second recording with the same prefix and fresh clips appended. Set `NORMAL` and `ATLAS` to the registered normal and albedo bakes. Set `RUN` to a new directory under `checks/model-player/`. The calibration requires the signed-off bind and the complete original track order.

```sh
set -eu
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1
mkdir "$RUN"
"$P" -B model/form/export_expression.py "$C" "$RUN/neutral.npz" --variant 17
"$P" -B model/form/test_expression.py "$C" "$RUN/neutral.npz" --variant 17
"$P" -B model/unity/export_fitted.py "$C" "$NORMAL" "$ATLAS" "$M" "$RUN/mesh" --expression "$RUN/neutral.npz"
"$P" -B model/unity/nap/bake_nap.py "$C" "$NORMAL/body-uv.npz" "$ATLAS" "$RUN/nap" --variant mobile
"$P" -B 'model/unity/solver/Tests~/test_solve.py' "$C" "$T" "$M/skin.npz" "$RUN/fit" --holdout --extra "$EXTRA" --workers 5
"$P" -B model/unity/assemble.py "$RUN/mesh" "$RUN/fit" "$RUN/nap" "$RUN/packet"
```

Use [the delivery checklist](../../.agents/skills/character-sculpt/references/delivery.md) between steps. `--stride` above one is for diagnosis only. The material variant called mobile selects a texture size. It provides no evidence of phone compatibility. Seven runtime resources are hashed together. `fixtures.bin` stays outside Resources. The aggregate manifest includes calibration and review evidence hashes, including timing reports that can vary between runs. Compare the individual resource hashes for reproducibility.

## Resume after the hold is lifted

Validate an existing packet without opening Unity. Compare its manifest hash to the stored checkpoint first. From the project root run

```sh
"$P" -B model/unity/test_assemble.py
PYTHONPATH=model/unity "$P" -B -c 'import assemble,sys,pathlib; p=pathlib.Path(sys.argv[1]); print(assemble.digest(p/"manifest.json"),len(assemble.verify(p)))' "$PACKET"
```

For an authorized offline trial, choose a fresh simple trial name and proof name. The installer checks the packet and creates an isolated project under `checks/model-player/`. The proof captures the previous and fitted skins with matching cameras. It also captures the scarf, wash and meow. Inspect the saved images, jaw maxima and editor log.

```sh
"$P" -B model/unity/local_install.py "$TRIAL" "$PACKET"
"$P" -B model/unity/stage.py "$TRIAL" proof "$PROOF"
```

Check real camera framing, the compressed coat, paw and scarf contact throughout transitions, tongue stretch, player frame time and memory. Preserve the previous player, use the [Unity release checks](../../Unity/Web/README.md#verification), and get independent clearance for the actual candidate before promoting it. Never deploy this comparison project or its review flags.
