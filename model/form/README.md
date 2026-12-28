# Hummer in grey

This is the editable source for the under-coat sculpture. The playable character is a separate asset. Running these commands only makes local evidence in `checks/hummer-clay/masters/`. To continue a model through to the actual player, follow the [character workflow](../../.agents/skills/character-sculpt/SKILL.md) and [Hummer review rules](../../.agents/skills/character-sculpt/references/hummer.md).

## Rebuild the form

Use a little-endian machine with a C++17 compiler, Python 3 and Blender 4.5 LTS. Blender includes the NumPy and geometry tools used by this stage. Set `CXX` and `BLENDER` to override the executables. For Cycles set `HUMMER_CYCLES` to a backend supported by the installed Blender. The macOS default is Metal, with a CPU fallback. Use a fresh study name each time.

```sh
python3 model/form/study.py proportions --views face,side,three,feet
python3 model/form/study.py standing --profile master
```

Open `standing/Hummer.blend` to sculpt directly, or edit the source and build under a new name. In Blender one scene unit approximates one projected eye spacing, +Z is up, and the nose points toward −Y. The C++ field uses the opposite Y direction and corrects winding during extraction. The master uses a denser surface than a quick study. Compare equally sampled renders throughout an independent review.

- `head.hpp` defines cranial sections, the relationship of the eyelids to the eye globes, whisker cushions, cartilage and the separate nasal leather.
- `body.hpp` defines the trunk, nape, shoulder, limbs, paws and the bare tail curve. Fur should not be added to these volumes.
- `stone.hpp` samples a continuous field on a variable-spacing grid and resolves ambiguous grid edges. `volumes.cpp` applies the final shared form adjustments.
- `studio.py` constructs the editable mesh, adds neutral eyes, saves the relaxed surfaces for projection and renders fixed Cycles cameras. A prettier light on just one candidate invalidates the comparison.
- `calipers.py` measures the actual eyelid openings using projected visibility tests against the two eye meshes. It also checks the 15 standing ratios against [the character observations](../intended-character.json). Re-register the eye landmarks if the topology of the inserts changes. Pose or perspective can change apparent proportions. Never loosen a range to make a new form pass.
- `audit.json` reports rest topology per part. Self-intersection testing is a separate operation on the retopologized mesh. `study.json` records digests of the inputs, images and meshes and leaves artistic review pending.

If the Blender file is edited directly, save that version in a new study, regenerate the projection meshes and renders from it, and audit again. A rebuild from the field will omit those manual strokes.

## Check the standing form against photographs

The field saves `headscale` so the removable eyes and eyelid surfaces share the same rigid transform. Treat the scale file as part of the mesh. Keep camera settings fixed between alternatives. A separate alignment plate can match pupil spacing and midpoint to a portrait. Estimate yaw, pitch, roll and distance independently, then compare the unpinned landmarks. For a profile, identify which points were used to fit the camera. Never count those as independent validation. Check a second photograph at another angle.

The `observations` section of `calipers.json` records distances to the lowest paw, projected foreleg thickness on each side at three heights, sagittal paw length and the signed distance from the most forward skin to the nose tip. The front of the model is negative Y. A positive nose measurement means the leather leads. A single shoulder-to-floor ratio cannot establish an individual cat's coat thickness. Annotate the outer contour of the cat in two standing frames, record edge uncertainty and compare against the individual limb sections. Track changes in support pose and foreshortening separately. Keep the raw photographs and plates private.

Run `python3 -B model/form/test_calipers.py` with NumPy for the manufactured overhanging lip, floating paw, offset stance and missing support cases. Run `python3 -B model/form/test_study.py` for the build and baseline checks.

## Recreate the released comparison

Use a local checkout of `web/d24b3a164d6a648a276f2636` with its Unity resources generated, or an unchanged copy of the same character source and resources. Set `UNITY_BIN` to the licensed 6000.7.1f1 editor executable. This one command needs NumPy and SciPy in the calling Python environment.

```sh
python3 model/form/baseline/capture.py released --unity-project /path/to/release/Unity
```

The exporter checks the three generated character file hashes and tracked character code, opens a temporary Unity project, settles the released rig for 90 ticks and bakes the two actual skinned renderers. It hides the loose strands, scarf and whiskers for the neutral comparison. The original coat volume remains. The portrait uses the neutralized head orientation and eye spacing. Full-body views align floor and back height. Both registrations are uniform transforms. Keep the clothed in-game capture alongside these studies.

## Compare without giving away the revision

Pass equally sized, similarly rendered views and locally authorized references to the [packet builder](../../.agents/skills/character-sculpt/scripts/packet.py). Expose only its anonymous packet. Withhold the key, history, scores and requested result until the reviewer records an independent decision. Images, personal footage, response text and temporary Unity projects remain local.

## Anatomy reading

The [domestic cat paw study](https://pubmed.ncbi.nlm.nih.gov/10932388/) and [claw-sheath study](https://pmc.ncbi.nlm.nih.gov/articles/PMC2736126/) informed placement of the forepaw's first digit and the folds above the retracted claws. Shape and stance are original and were compared with Hummer's own recordings. No external geometry or textures are incorporated.

The [European Shorthair CT study](https://www.mdpi.com/2306-7381/8/8/161) provided skeletal context for the rounded cranium and zygomatic arches. Individual soft-tissue shapes come from the photographs. The study population does not establish Hummer's breed or exact dimensions.
