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

Start with the standing master above and follow the [retopology](../retopo/README.md), [bake](../bake/README.md) and [pose](../posing/README.md) checks. Every output directory must be new. Keep the evaluated positions for playback. Frame 1 is the bind. Frame 426 brings the right paw to the muzzle.

```sh
python3 -B model/portrait/test_assembly.py
python3 -B model/retopo/make.py "$BASE" checks/quad-study --forepaw-web --facial-fit --nasal-span
python3 -B model/bake/bake.py checks/quad-study/body.npz "$BASE/Hummer.npz" checks/atlas
python3 -B model/portrait/albedo.py checks/atlas/body-uv.npz checks/colour \
  --body checks/quad-study/body.npz --headscale "$(cat "$BASE/headscale")"
python3 -B model/posing/study.py checks/quad-study move-01 --keep-evaluated
python3 -B model/portrait/test_features.py --cage checks/quad-study
"$BLENDER" --background --factory-startup --disable-autoexec -noaudio "$BASE/Hummer.blend" \
  --python-exit-code 1 -P model/portrait/fitted.py -- \
  checks/quad-study checks/atlas checks/colour checks/posing/move-01 checks/portrait-01 \
  --frame 426 --views bust,pose,profile --width 1700 --hairs 2440000 --samples 36 \
  --portrait-whiskers --save
```

For the matching still, use frame 1, a different output directory and
`--views bust,profile,sideface,three,face,pose,right,front,back`.
Keep the same seed, cage, movement file and maps. Run the saved-pose checks
on both directories. Follow the [combined contact review](../posing/README.md#combined-contact-review)
before comparing with a build.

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
their posed attachment normal. If a trial grazes a surface, split the batch
until the uncertain shaft is isolated. Reject that direction and try the
next one. A trapped follicle is counted and removed from the still. The
build fails if more than 2% cannot be placed or any retained shaft has an
ambiguous contact. Both independent audits must pass. There is
no percentage allowance for intersections. Check the count in
`render.json` and reopen the packed scene for both `strands.json` reports.
The floor check includes radius. Skin tests cover centerlines, so inspect
the rendered ribbon edges and compressed fur separately.

These tests cover one groomed pose per invocation. They do not certify
interpolated hair movement, attachment identity across separately generated
frames, or an engine material. Test the separate moving skin, whiskers,
blinks and accessories before an engine comparison. Always include the
right paw wash at frame 426 and both sides of the raised-paw transition.

## Locked motion study

Use the audited, reopened movement folder from above. The right paw
reaches the face at frame 426. Frame 414 fixes the camera transform.
All 64 poses determine one vertical field of view, with a margin around
the body. The action camera stays locked. Keep 24 fps for this wash
and leave every rendered frame in its own folder.

```sh
set -e
MOTION=checks/posing/move-01
TAKE=checks/portrait-action-01
for i in $(seq 395 458)
do
  frame=$(printf 'f%04d' "$i")
  "$BLENDER" --background --factory-startup --disable-autoexec -noaudio "$BASE/Hummer.blend" \
    --python-exit-code 1 -P model/portrait/fitted.py -- \
    checks/quad-study checks/atlas checks/colour "$MOTION" "$TAKE/$frame" \
    --frame "$i" --camera-frame 414 --frame-range 395 458 --views action \
    --width 880 --samples 26 --hairs 1080000 --portrait-whiskers --check-strands
done
python3 -B model/validation/test_sequence.py
python3 -B model/validation/sequence.py "$TAKE" "$MOTION" 395 458 --ffmpeg ffmpeg
```

Each frame passes both line and cubic checks before rendering. The
verifier rejects changed camera transforms, a mismatched input set,
missing or mislabelled poses and even a single failed strand check.
Omit `--ffmpeg` to audit the reports and PNG headers alone. With FFmpeg,
it encodes a silent H.264 study and decodes the result to count frames.
It refuses to overwrite an existing video. Review the result at speed
and stepped. Pose-dependent hair suppression can still cause shimmer.
The action is a contact exercise with fixed expression and no tongue.

## Both paws and the chin

Repeat the locked take for the left paw using frames 213–276, camera
232 and a new folder `checks/portrait-action-02`. Repeat the fitted
still and both strict saved-pose strand checks at frame 244 in
`checks/portrait-02`. Keep the right side in the original folders.
The side cameras below render the fitted skin and the dressed pose
from exactly the same position without saving any changes to the scene.

```sh
set -e
python3 -B model/validation/test_fur_contacts.py
for side in R L
do
  id=01
  if [ "$side" = L ]; then id=02; fi
  still="checks/portrait-$id"
  "$BLENDER" --background --factory-startup --disable-autoexec -noaudio \
    "$still/Hummer-Fitted.blend" --python-exit-code 1 \
    -P model/validation/wash_views.py -- "checks/chin-$id"
  python3 -B model/validation/fur_contacts.py "$still/Hummer-Fitted.blend" \
    checks/quad-study/body.npz "$still/fur-contact.json" --blender "$BLENDER" \
    --first "Front paw.$side" --second "Muzzle and mouth" --strict
done
python3 -B model/validation/wash_review.py checks/quad-study checks/posing/move-01 \
  --left checks/portrait-action-02 checks/portrait-02 checks/chin-02 \
  --right checks/portrait-action-01 checks/portrait-01 checks/chin-01
```

Every retained hair rooted on a paw or muzzle triangle or its boundary
ring contributes to a height bound. Include the nose and skin, the shaft's
widest radius and extrema between cubic knots. Require a strictly positive
gap at every authored frame. A failed bound means the pose needs closer
inspection. The two envelopes can overlap without a real intersection.
This conservative horizontal test applies to this specific paw lift.

At each apex, independently assign roots from the saved mesh and test
opposing tapered tubes at full radius. A single unresolved or intersecting
pair fails. Half-radius results help locate the problem and cannot grant
clearance. Confirm image registration, both whisker tiers, the
[body sweeps](../posing/README.md#combined-contact-review) and the
actual player view separately. These stills and discrete strand samples
do not measure every possible hair pair between frames.

## Art controls

- `pigment.py` evaluates the tabby cap, iris surround, muzzle, shoulder saddle, leg patches, rings and exposed skin from neutral coordinates. Positive X is Hummer’s left. One sculpt unit corresponds to about 47 mm in the game.
- `flow.py` defines the length and lie of the fur. The soft chest, tucked jaw, foot nap and taper of the relaxed tail have separate controls. Ear coordinates and tail distance come from the same landmarks as the pigment.
- `groom.py` scatters roots by triangle area. The weighted distribution puts additional hairs around the eyes, feet and tail. Each curve has six controls and a tapered radius. Seeded guard hairs, shorter soft down and intermediate hairs follow the comb. The split between short and long hair affects the silhouette.
- `eyes.py` supplies the studio cornea, iris, lid and nose shading. `whiskers.py` seats the whiskers, eyebrows and pinna hairs. The high sculpt includes internal support geometry. Only the separately fitted assembly can be used to test body and insert clearance.
- `studio.py` sets fixed portrait and full-body rigs, with a perspective standing view and a separate orthographic measurement view. Use the two-camera comparison to check for accidental effects of lens position or illumination.

## Review

Check eyelid margins, muzzle relief, pinna rim, belly contour, limb gaps, all four toes and the tail bands. Inspect native size and actual play size before recording severity. Reopen the saved file and render the first view again. Small variations from the renderer are possible. A Cycles frame demonstrates the art direction only. Check the final triangulation, mapping, deformation and rendering in the actual game before release. Follow the [character workflow](../../.agents/skills/character-sculpt/SKILL.md).
