# Hummer on Campus · Spark editor handoff

**Local only.** This package supplies the Luau simulation, a tested presentation adapter and GLBs. No project has been uploaded to Unity Spark. The local browser preview is a separate renderer. An editor playtest and comparison against the existing Unity Web player are still required.

## Runtime boundary

From the game root, after exporting the map, ground and GLBs, run the following with a standalone Luau interpreter.

```sh
checks/spark/bin/luau Spark/tests/SparkAdapter.test.luau
```

The test executes the actual gameplay modules through the input and output boundary. It checks menu changes, jump ownership, class photos, pause, replay, movement and the switch from Adventure to Free Roam. It cannot test Spark's lifecycle, its GPU or its native UI.

The [Spark scripting guide](https://docs.unity.com/en-us/unity-spark/create/build/scripts/about-scripts) documents Luau components and a restricted API. The [button guide](https://docs.unity.com/en-us/unity-spark/create/build/ui-editor/ui-assistant) documents `button:OnClick(callback)`, which the adapter uses for clicks. The public guides reviewed here do not specify complete input, frame, animation, transform or camera bindings. The functions below belong to this project. **An editor component still needs to supply those bindings.** Confirm their signatures in the target editor before claiming native compatibility.

## Scene contract for a future private draft

1. Use a new blank test project. [Import the GLBs](https://docs.unity.com/en-us/unity-spark/create/assets/add-files/import-files) as assets, in batches of at most 50 files or 250 MB. Verify the actual imported dimensions, materials and [animation clips](https://docs.unity.com/en-us/unity-spark/create/build/animation/add-animation-clips). Disable any starter camera and movement controller.
2. Place one initially hidden scene root per GLB, named after its filename without the extension. Keep the map and six rooms at the origin. Add one optional `Ball` visual for the field. The scene uses metres, Y up and yaw in radians from +Z. Ground collision, jump timing and character displacement come from Luau. Leave root motion and independent physics off. Check the GLB handedness conversion exactly once at import against Chai and the entry doors.
3. In the [Script window](https://docs.unity.com/en-us/unity-spark/create/build/scripts/write-scripts), use the generated `checks/spark/Hummer.luau` as source. Its last return exports `Game` and `SparkAdapter` for local testing. For a single component, replace just that return with the editor-specific startup, input and frame hooks. Bind one session for its lifetime. Do not assume Spark supports local paths, a filesystem loader or standalone Luau's `require`.
4. Create one session using `local session = SparkAdapter.new(Game, bindings, savedState)`. Supply a saved value from `Game.save(session.game)` only from a separate test save slot. Never replace the production save. Pass the exact button components once to `session:bindButtons(buttons)`. Feed input before `session:step(deltaSeconds, width / height)` each frame. Set delta to zero while suspended and use `session:blur()` on focus loss.

### Bindings supplied by the component

| Function in the bindings table | Effect |
| --- | --- |
| `visible(name, enabled)` | Switch roots as the room, mode or group portrait changes. |
| `place(name, x, y, z, yaw)` | Apply the absolute actor pose in world space. |
| `animate(name, clip, age, changed, dt)` | Select the named clip on changes, crossfade locomotion, seek to a supplied age in seconds, otherwise advance by dt. Respect the exported loop points. |
| `camera(x,y,z, tx,ty,tz, fov,shift)` | Aim the single active camera at the target. Use vertical degrees and preserve the class lens shift. Refit the group photo at 16:9. |
| `hud(mode, paused, objective, message, round, story)` | Show the four home choices or the active HUD. Bind the clock, task, round progress, friends, coins and pause controls. Freeze animation on pause. Keep the one-line credit **Game by ash1794**. |
| `wear(id)`, `cue(event)` | Apply the selected bandana and route one-shot sound events. |

Buttons use keys `home`, `adventure`, `class`, `roam`, `studio`, `pause`, `prompt`, `door`, `focus` or a move ID. Keyboard events go to `session:key(name, down)` with uppercase letters, `Space`, `Enter`, `Shift`, `Escape`, `Tab` or arrow names such as `Left`. Send raw joystick displacement in radii to `session:stick(right, forward)`, including `(0,0)` on release. Send jump press and release to `session:jump(down, fingerId)`, preserving the same pointer throughout. Send incremental orbit angles in radians to `session:orbit(yaw, pitch)`. Wardrobe and journal selections call `session:wear(id)` and `session:track(kind, index)`.

## Release boundary

Compare a real editor run with the live reference, including opening direction, movement and framing, five invitations and sunset, six doors, all eight students and the final class photograph, touch input, pause and reload. Check lighting, coat detail, animation blending, sound, saves, photo exports and frame pacing independently. Keep any failed or unverified behavior open.

[Spark distribution](https://docs.unity.com/en-us/unity-spark/intro/limitations) does not offer a self-hostable build. [Sending to Playground](https://docs.unity.com/en-us/unity-spark/publish/send-to-playground) transfers project data and triggers review. No send, upload, overwrite, DNS change or publication is part of local verification.
