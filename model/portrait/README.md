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

## Fitted pose

Start with the standing master above and follow the [retopology](../retopo/README.md), [bake](../bake/README.md) and [pose](../posing/README.md) checks. Every output directory must be new. Keep the evaluated positions for playback. Frame 1 is the bind and 244 shows a paw wash.

```sh
python3 -B model/portrait/test_assembly.py
python3 -B model/retopo/make.py "$BASE" checks/quad-study --forepaw-web
python3 -B model/bake/bake.py checks/quad-study/body.npz "$BASE/Hummer.npz" checks/atlas
python3 -B model/portrait/albedo.py checks/atlas/body-uv.npz checks/colour \
  --body checks/quad-study/body.npz --headscale "$(cat "$BASE/headscale")"
python3 -B model/posing/study.py checks/quad-study move-01 --keep-evaluated
python3 -B model/portrait/test_features.py --cage checks/quad-study
"$BLENDER" --background --factory-startup --disable-autoexec -noaudio "$BASE/Hummer.blend" \
  --python-exit-code 1 -P model/portrait/fitted.py -- \
  checks/quad-study checks/atlas checks/colour checks/posing/move-01 checks/portrait-01 \
  --frame 244 --views bust,pose,profile --width 1600 --hairs 2120000 --samples 32 --save
```

The fitted scene uses the master cameras with the triangulated skin, packed colour and tangent textures, shaded inserts and pressure-sensitive whiskers. Roots follow their own triangle by barycentric coordinates. Rotation follows the closest rigid motion without stretching the hair. The saved `Hummer-Fitted.blend` is one posed still. Use the separate movement file for animation. The renderer compares mesh and bake hashes and independently replays the selected pose before accepting the measured skin positions. Use `--hairs 0` to inspect the surface alone. `--variant mobile` selects a smaller colour texture. Neither setting estimates frame time on a phone.

### Inspect the saved pose

Use `--portrait-whiskers` in the fitted render for a close camera. Add
`--render` to the whisker test below to check the corresponding denser
shafts. Run the default test as well for the smaller mesh. The two share
the attachment points and deformation law. Verify that their intermediate
samples also clear the moving body.

Use a C++17 compiler and a clean output folder per run. Test both the stored
segments and the continuous curve. A smooth hair can re-enter the skin
even if all the control points and connecting lines appear clear.

```sh
python3 -B model/portrait/test_coat_clearance.py
python3 -B model/portrait/test_check_coat.py
python3 -B model/portrait/test_whiskers.py --cage checks/quad-study \
  --study checks/posing/move-01 --floor --out checks/whiskers-01
for curve in lines cubic
do
  set -- --strict
  if [ "$curve" = cubic ]; then set -- "$@" --cubic; fi
  "$BLENDER" --background --factory-startup --disable-autoexec -noaudio \
    checks/portrait-01/Hummer-Fitted.blend --python-exit-code 1 \
    -P model/portrait/check_coat.py -- "checks/portrait-01/$curve" "$@" || exit 1
done
for size in desktop mobile
do
  "$BLENDER" --background --factory-startup --disable-autoexec -noaudio \
    --python-exit-code 1 -P model/portrait/verify_ear_transport.py -- \
    checks/quad-study checks/atlas checks/colour checks/posing/move-01 checks \
    --frame 426 --variant "$size" || exit 1
done
```

The fitted groom checks the centerline against the exact triangles of the
body and each insert. Each root starts inside the skin, emerges once and
stays outside. The repair bends failed strands away from the skin using
their posed attachment normal. A trapped follicle is counted and removed
from the still. The build fails if more than 2% cannot be placed or any
contact is ambiguous. Every retained strand must clear the checks. There is
no percentage allowance for intersections. Check the count in
`render.json` and reopen the packed scene for both `strands.json` reports.
The floor check includes radius. Skin tests cover centerlines, so inspect
the rendered ribbon edges and compressed fur separately.

These tests cover one groomed pose per invocation. They do not certify
interpolated hair movement, attachment identity across separately generated
frames, or an engine material. Test the separate moving skin, whiskers,
blinks and accessories before an engine comparison. Always include the
right paw wash at frame 426 and both sides of the raised-paw transition.

## Art controls

- `pigment.py` evaluates the tabby cap, iris surround, muzzle, shoulder saddle, leg patches, rings and exposed skin from neutral coordinates. Positive X is Hummer’s left. One sculpt unit corresponds to about 47 mm in the game.
- `flow.py` defines the length and lie of the fur. The soft chest, tucked jaw, foot nap and taper of the relaxed tail have separate controls. Ear coordinates and tail distance come from the same landmarks as the pigment.
- `groom.py` scatters roots by triangle area. The weighted distribution puts additional hairs around the eyes, feet and tail. Each curve has six controls and a tapered radius. Seeded guard hairs, shorter soft down and intermediate hairs follow the comb. The split between short and long hair affects the silhouette.
- `eyes.py` supplies the studio cornea, iris, lid and nose shading. `whiskers.py` seats the whiskers, eyebrows and pinna hairs. The high sculpt includes internal support geometry. Only the separately fitted assembly can be used to test body and insert clearance.
- `studio.py` sets fixed portrait and full-body rigs, with a perspective standing view and a separate orthographic measurement view. Use the two-camera comparison to check for accidental effects of lens position or illumination.

## Review

Check eyelid margins, muzzle relief, pinna rim, belly contour, limb gaps, all four toes and the tail bands. Inspect native size and actual play size before recording severity. Reopen the saved file and render the first view again. Small variations from the renderer are possible. A Cycles frame demonstrates the art direction only. Check the final triangulation, mapping, deformation and rendering in the actual game before release. Follow the [character workflow](../../.agents/skills/character-sculpt/SKILL.md).
