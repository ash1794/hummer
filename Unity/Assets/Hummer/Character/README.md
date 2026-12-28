# Hummer for Unity 6.7 URP

## Build a player

The Mac authoring setup uses Unity 6000.7.1f1 with an activated license, the target modules, Chrome and the dependencies in the game lockfile. Run these commands at the game root. Point `UNITY_EDITOR` at the editor if Unity Hub is installed elsewhere. You can set `HUMMER_PYTHON` to an existing Python with FontTools and Brotli instead of creating the local environment.

```sh
npm ci
python3 -m venv checks/engine/font-tools
checks/engine/font-tools/bin/python -m pip install fonttools==4.69.1 brotli==1.2.1
node Unity/sync.mjs
node Unity/cli.mjs check
node Unity/cli.mjs mac
```

Use `web` or `win` for the other targets. Outputs and logs stay in `checks/engine`. Run one editor at a time. The CLI checks the full log for shader and compiler failures even if the editor exits successfully. The web player here is a separate export from the static browser game.

The hero uses 116 joints. The last six controls animate three rows of whiskers per cheek on the existing head. Keep the first two rings of each shaft attached to the pad. The browser test `node tests/face-detail.mjs` measures root drift, reach, retraction, length change and response to a paw wipe.

After changing the model, run `node Unity/sync.mjs --status`, then `node Unity/sync.mjs` before opening the editor. The sync checks both its inputs and the generated files. It starts its own temporary loopback server. For a release, compare the generated hero against a fresh browser rig with the second command below. Keep the editor closed while refreshing its inputs.

## Check the character independently

From the browser game root start the existing Vite dev server on loopback. Keep that server running for both commands. Use its actual port in place of 5283. The two commands need the project's installed Playwright browser.

```sh
node Unity/Export/hero.mjs http://127.0.0.1:5283/ Unity/Assets/Hummer
node Unity/Export/hero-check.mjs http://127.0.0.1:5283/ Unity/Assets/Hummer
```

The first command loads the game's own `makeHummer()` in a clean page. It captures the detailed browser character, its loaded pigment atlas, both grain maps, the original movement skeleton and all local pose samples. It writes `HummerHero.bytes`, `HummerCoat.bytes` and `HummerHairs.bytes` to `Unity/Assets/Hummer/Generated/Resources`. Keep those generated files local and rebuild after any source geometry, animation or export format change. No network connection to Vite is required by the Unity player.

The second command independently decodes the three assets and compares them to a fresh browser character. It checks vertex attributes, joint names and parents, both inverse bind sets, every triangle, the coat displacements, the groomed guard strands, all animation takes, the looping endpoints and the actual skinned positions of sampled vertices. It also checks that walk, trot and run begin on the striped forepaw in straight and curved clips.

## Review the Unity player

The export comparison checks the shared source. At load time, `HummerShape.cs` reshapes the coat and facial details in the rest pose. `HummerRig.cs` also rotates the eye and eyelid controls with the sockets. `HummerCarriage.cs` and `HummerTail.cs` handle the moving silhouette. Review the results in the player with the actual coat material.

On the Mac authoring setup, use a fresh output directory for each review. The last step needs NumPy and OpenCV in the selected Python environment.

```sh
HUMMER_REVIEW=1 node Unity/cli.mjs mac
D=$(mktemp -d "$PWD/checks/engine/hero-review.XXXXXX")
checks/engine/review/Mac/Hummer.app/Contents/MacOS/"Hummer Review" \
  -screen-fullscreen 0 -screen-width 1280 -screen-height 800 \
  -reviewPath "$D" -logFile "$D/run.log"
python3 tests/unity-shadow.py "$D"
```

Compare `face`, `profile`, `profile-sit` and `face-photo` against the previous run at the same resolution. Follow the hindquarters through the numbered `stand` and `stride` captures, then check the chase, the cricket pitch, the library catch, `running-home`, `sunset-approach` and `all-home`. Review the timed photos against their shutter poses. Repeat at 430 × 932 in a new directory for portrait framing. The shadow measurement checks those two jumps. Likeness, rhythm and legibility in motion still need a human playthrough on the target device.

## Integrate

Use a linear-color URP project. Keep `Character/Resources/HummerFur.shader` and its two relative HLSL includes together. All components are runtime code. The single player and friend cats share three meshes, textures, materials and animation samples.

```csharp
using Hummer.Game;

var rig = HummerRig.Spawn(playerTransform);
rig.Scarf(true, new Color32(195, 51, 43, 255));
rig.Pose(state, ageInSeconds, speed01, signedTurn, deltaTime, worldInput, sprint);
```

- Move the parent in simulation units. Keep local +Z pointing forward. The exporter reflects browser X and the rig applies the .37 game scale once to the child. Use the parent transform for additional friend scaling.
- Call `Pose` after the motor sets the parent transform. Pass a state age in seconds, speed divided by 9.25 and the browser's signed turn fraction, with 1 corresponding to 10.65 rad/s. A zero delta holds the existing pose. The motor owns world displacement and landing height.
- Pass the same world-space `Vector2` (X, Z) and sprint flag used for `CampusMotor.Step`. The optional arguments default to zero input and walking. Studio poses and other stationary callers can omit both. A seated release with no input selects `standFromSit`. Moving out of a sit uses the first 32 ticks of the directional departures and matches the loaded paws to a repeating gait. Stopping and turning interrupt the departure.
- `HummerFooting` holds each toe in world space during stance and distributes the correction from shoulder or hip to wrist or hock. A pause preserves contact. In a gallop the sampled flight height limits the clearance introduced by blending. The editor check replays a rise, oblique departures, reversals and stops with the game motor, measuring pad slip, flight, reach and lift.
- Empty state blends idle, walk, trot and run using speed and turn. The names `idle`, `walk`, `trot` and `run` also select individual clips directly for inspection.
- Motor aliases are `jump` for gather then rise, `catch` for reach then held hang, and `climb` for pull then crest. The individual states `gather`, `rise`, `fall`, `reach`, `hang`, `pull`, `crest`, `slip` and `land` are also accepted.
- Actions are `sit`, `loaf`, `nap`, `meow`, `purr`, `pounce`, `stretch`, `roll`, `groom` for 7.25 seconds and `fullGroom` or `fullWash` for the full 37 seconds. Held rest and hang poses loop after settling.
- `Tint(Color)` applies a linear coat multiplier. White preserves Hummer. `Scarf(bool,Color)` uses the wardrobe's sRGB swatch and keeps the original seam contrast. The scarf starts hidden.
- `Coat(float)` controls the portrait slider. One is the full coat and zero is the original pressed shape. On first use below one, the studio loads the separate pressed asset and enables native blend shapes on its own renderers. Returning to one restores the shared gameplay meshes. Other cats are unaffected.
- Destroy the rig's GameObject or the owning player when finished. Runtime resources are released after the final instance is destroyed.

## Scope

The skinned body, padded feet, eye geometry, gaze, eyelids, tongue, jaw, whiskers, ears, 29 independently animated tail anchors, loose tail fibres and removable scarf come from the same game character. The URP shader carries the pigmentation and grain in rest coordinates. Depth, shadow and motion-vector passes apply the same deformations. The motion-vector pass uses Unity's previous skinned positions and the previous frame's loose-fibre and whisker offsets.

The recorded takes represent a level surface and the library catch. The motor controls trajectory, orientation and action choice. Paw placement on arbitrary uneven terrain and tail collisions with scenery remain approximate. Gaze follows selected encounters. The shader uses URP light probes, main light and shadows, so the browser and Unity will differ in final lighting. Inspect the face and coat at play distance in the target project.
