# Hummer in window light

This is the local look development scene. Use the [grey master](../form/README.md) from the same revision. The coat follows the rest surface and is separate from the game renderer. Running this command never changes a game asset. Private references are unnecessary.

## Rebuild

From the repository root, point `BLENDER` to Blender 4.5 LTS and use a fresh directory under `checks/`. The Blender environment provides NumPy. Use the Python environment for the numeric tests.

```sh
python3 -B model/portrait/test_groom.py
python3 -B model/form/study.py standing --profile master
BASE=checks/hummer-clay/masters/standing
"$BLENDER" --background --factory-startup --disable-autoexec -noaudio "$BASE/Hummer.blend" \
  --python-exit-code 1 -P model/portrait/studio.py -- checks/portrait/study \
  --headscale "$(cat "$BASE/headscale")" --hairs 2350000 --width 2160 --samples 48 \
  --views bust,profile,face,three,sideface,pose,hip --save
```

A quicker screen test can use `--width 960 --samples 12 --hairs 550000`. Use `--bust` only with close cameras. This option omits the lower coat. Review the full mesh before comparing silhouettes. Keep equal budgets, light, cameras, devices and seed for alternatives. The output includes one PNG per camera and a JSON record with accepted root count, frame sizes and elapsed rendering times. The optional standalone `Hummer-Portrait.blend` opens on the first camera. It uses CPU for portability. Select your local Cycles device to accelerate a re-render. The saved lighting belongs to that camera.

## Art controls

- `pigment.py` evaluates the tabby cap, iris surround, muzzle, shoulder saddle, leg patches, rings and exposed skin from neutral coordinates. Positive X is Hummer’s left. One sculpt unit corresponds to about 47 mm in the game.
- `flow.py` defines the length and lie of the fur. The soft chest, tucked jaw, foot nap and taper of the relaxed tail have separate controls. Ear coordinates and tail distance come from the same landmarks as the pigment.
- `groom.py` scatters roots by triangle area. The weighted distribution puts additional hairs around the eyes, feet and tail. Each curve has six controls and a tapered radius. Seeded guard hairs, shorter soft down and intermediate hairs follow the comb. The split between short and long hair affects the silhouette.
- `eyes.py` supplies the studio cornea, iris, lid and nose shading. `whiskers.py` seats the whiskers, eyebrows and pinna hairs. The high sculpt includes internal support geometry. Only the separately fitted assembly can be used to test body and insert clearance.
- `studio.py` sets fixed portrait and full-body rigs, with a perspective standing view and a separate orthographic measurement view. Use the two-camera comparison to check for accidental effects of lens position or illumination.

## Review

Check eyelid margins, muzzle relief, pinna rim, belly contour, limb gaps, all four toes and the tail bands. Inspect native size and actual play size before recording severity. Reopen the saved file and render the first view again. Small variations from the renderer are possible. A Cycles frame demonstrates the art direction only. Check the final triangulation, mapping, deformation and rendering in the actual game before release. Follow the [character workflow](../../.agents/skills/character-sculpt/SKILL.md).
