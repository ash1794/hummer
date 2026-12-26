# Hummer on Campus | Production and tuning guide

Hummer should look sure of his footing before he leaps. A player who changes direction at the last instant should see his weight shift, hear the right paw touch down and still understand where the next ledge is. Review that complete moment before increasing the amount of detail in the scene.

This guide separates three kinds of information. Section 1 records published studio practices. Sections 2–5 describe artistic decisions and proposed checks for this game. Section 6 reports measurements from local development builds on 26 December 2026. Section 7 lists repeatable checks. The numerical targets are local starting points. None are claimed to be Rockstar’s internal budgets.

## 1. Evidence from shipped games

### Players notice transitions

- **Rockstar Games, *Grand Theft Auto VI*.** Gameplay animation director Mike Jones described tuning momentum across different approaches, vaults and landings. Mark Tennant discussed coordination between animation and design for everyday activities. Studio head Rob Nelson explained why highly finished encounters had to sit comfortably beside ordinary pedestrian behavior. These are direct accounts published by [TechRadar](https://www.techradar.com/gaming/there-are-close-to-a-thousand-animation-sets-for-ambient-activities-how-rockstars-gameplay-animation-makes-gta-6-a-fully-living-and-breathing-world-from-breathtaking-foot-chases-to-details-like-how-characters-open-a-door) and [GamesRadar+](https://www.gamesradar.com/games/grand-theft-auto/red-dead-redemption-2s-overproduced-random-encounters-taught-rockstar-that-everything-has-to-rise-to-a-certain-level-in-gta-6/). The [official credits](https://www.rockstargames.com/VI/credits) identify distinct production disciplines. The interviews do not disclose a complete toolchain, frame budget or approval process.
- **Rockstar Games, *Red Dead Redemption II*.** Tobias Kleanthous described separating changes in travel speed from changes of gait, varying the pose during acceleration and braking, preserving control and using timing markers for related motion. [GDC 2021, *Making the Believable Horses of Red Dead Redemption II*](https://media.gdcvault.com/GDC%2B2021/making_horses_gdc2021.pdf#page=26).
- **Naughty Dog and Ubisoft.** Simon Clavet explains how the current pose and intended trajectory guide selection from an animation database. Michal Mach describes adapting traversal to world-space targets, solving a horse’s legs separately against uneven ground and paying significant data, tooling and memory costs for motion matching. [Ubisoft’s GDC presentation](https://www.gdcvault.com/play/1022985) and [Naughty Dog’s GDC 2021 slides](https://media.gdcvault.com/GDC%2B2021/Motion_Matching_In_TLOU2.pdf#page=79).
- **BlueTwelve Studio, *Stray*.** Co-founder Viv describes years of collaboration between the cat animator and programmer on basic movement. Complex lighting was prebaked to support detailed environments on consoles. [Developer interview with Unreal Engine](https://www.unrealengine.com/developer-interviews/28-people-and-two-cats-inside-the-making-of-stray?lang=en-US).

### The asset pipeline protects the playable scene

- **Bethesda Game Studios.** Joel Burgess describes planning, rough layout, gameplay, feedback, content, lighting and target-platform polish in successive passes. The team’s later modular kits allowed artists and designers to reuse tested parts across many locations. [GDC 2014, *The Iterative Level Design Process*](https://media.gdcvault.com/GDC2014/Presentations/Burgess_Joel_How_We_Used.pdf) and [GDC 2016, *Fallout 4’s Modular Level Design*](https://www.gdcvault.com/play/1022930/-Fallout-4-s-Modular).
- **Guerrilla, *Horizon*.** David Marcelis describes identifying missing assets before a change enters a build, then extending dependency analysis to level-wide checks. Artists authored placement rules, and the renderer gathered visible instances into batches. [GDC 2023, slides 37–38](https://media.gdcvault.com/gdc2023/Slides/Scaling%2BTools%2Bfor_Marcelis_David.pdf#page=37), [placement system](https://www.gdcvault.com/play/1024700) and [Decima visibility](https://www.guerrilla-games.com/read/decima-engine-visibility-in-horizon-zero-dawn).
- **Ubisoft Reflections, *The Division*.** Simulated players traversed streets to collect performance data, exercised missions and helped reproduce specific defects. [GDC, *Automated Testing*](https://gdcvault.com/play/1026069/Automated-Testing-Using-AI-Controlled).

### Lighting and performance are reviewed together

- **Rockstar and Sucker Punch.** Fabian Bauer’s presentation explains the links between sky, fog, atmospheric effects and ambient illumination in *Red Dead Redemption 2*. Jasmin Patry describes using plausible material response alongside art-directed light, tone mapping and color choices in *Ghost of Tsushima*. [SIGGRAPH 2019, *Creating the Atmospheric World of Red Dead Redemption 2*](https://advances.realtimerendering.com/s2019/index.htm) and [SIGGRAPH 2021, *Real-Time Samurai Cinema*](https://advances.realtimerendering.com/s2021/jpatry_advances2021.pdf#page=10).
- **Insomniac Games, *Ratchet & Clank: Rift Apart*.** Brian Mullen and Anna Roan show how simpler lighting arrangements reduced tuning cost while preserving path readability. They describe reviewing expensive views early and moving time between departments as scenes demanded. [GDC 2022, *Recalibrating Our Limits*, slides 32–39](https://media.gdcvault.com/GDC%2B2022/Speaker%2BSlides/RecalibratingOurLimits_Mullen_Brian.pdf#page=32).

## 2. A playable route for daily review

Use the same short journey after changing movement, art, the camera or lighting. Keep one recording from the player camera and an unobstructed side view for diagnosing a particular failure. A close-up can explain a problem. The player camera decides its priority.

| Stop | Input and visible result | What can fail |
| --- | --- | --- |
| Crossroads to Mess Lawns | Start near `(-10,46)`. Walk toward Chai at `(-10,58)`, stop short, turn back, then sprint toward him. | Paw drift, footstep timing, an abrupt about-face or a tail that changes direction before the hips. |
| Chai | Meow once. Wait for the reply. Ask again quickly, then walk away during a reaction. | A repeated call that resets the greeting, a frozen quest, or two cats staring past one another. |
| Bench | Approach the seat head-on and from both sides. Jump, land, rotate the camera around the back and jump down. | Arms and rails that look solid but allow clipping, a hidden landing, or an abrupt camera reversal. |
| Stepped ledge | Catch, hold, release to climb, repeat and pull away to drop. Approach just off the corner for a glancing miss. | Paws sliding along the lip, a body that snaps upright, duplicate landing sounds or loss of steering. |
| Sunken Field and Amphitheatre | Descend diagonally near `(-46,1)`. Climb the steps around `(-10,0)`. Turn uphill and repeat. | All four paws inheriting the same height, a shadow floating above a stair or the chest ignoring the slope. |
| Library and room threshold | Approach Footnote near `(-6,-38)`, enter the Library, return to campus, reopen the journal and resume the route. | A door prompt through a wall, stale collision after a scene switch, a lost objective or an exit that faces the wrong way. |
| Photo and portrait room | Switch to dusk, frame a backlit ear, take a photo, then inspect the profile at full and compressed coat. | Fur breaking into speckles, mismatched exposure between views, background blur bleeding through whiskers or controls in the saved image. |

For a new location, first prove the route with simple collision shapes. Set sight lines at Hummer’s eye height. Add the material and lighting pass, then populate the scene. Repeat the route in both directions and on touch input. A detail that hides a landing can move to the edge of the frame.

## 3. Motion, contact and personality

### Keep each decision in one place

| Decision | Implementation to inspect | Review question |
| --- | --- | --- |
| Travel, collision and traversal phase | [physics.js](../src/physics.js) and [game.js](../src/game.js) | Does the pose follow the displacement the motor actually achieved after collision? |
| Gait, gaze, limb targets, tongue and tail | [cat.js](../src/cat.js) and [temperament.js](../src/temperament.js) | Can the eye find the target before the head turns, and can the tail settle after the body stops? |
| Social response and progress | [friends.js](../src/friends.js) and [adventure.js](../src/adventure.js) | Can a greeting always advance the encounter, even if the previous call was ignored? |
| View and framing | [camera.js](../src/camera.js) and [studio.js](../src/studio.js) | Does the player see both paws and the intended landing while still controlling direction? |
| Sound and grounding | [audio.js](../src/audio.js) and the contact rig in [game.js](../src/game.js) | Does the cue correspond to a planted paw on the surface below it? |

**Walking.** Use the existing procedural rig. Derive the stance sweep from actual speed, the fraction of a cycle in contact, cycle frequency and root scale. Keep a planted target on the supporting surface, transform it back into rig space after the shoulder or hip oscillates, and release it progressively into swing. If a paw would exceed reach, shorten the stance or raise cadence. Check for a hurried cadence at normal playback speed.

**Changing direction.** A short lead step should make the turn readable. Allow a small counter-rotation of the hindquarters and let the plume follow. Record reversals at a walk, at sprint speed, on a slope and immediately after a landing. Check both leads. Preserve steering while the settle animation finishes.

**Jumping.** The motor owns the lip, takeoff and eventual landing. Aim each forepaw at its own point on the lip. During a hold the chest may settle and the hind legs may search for support. Keep the planted forepaws stable. Let a deliberate drop look different from a glancing miss. Watch a ledge from the front, side and chase camera, including a missed catch followed immediately by another jump.

**Social actions.** A normal request can produce a call, ear turn or mild protest. Protect the greeting needed for progression. Use the selected recording’s timing for the jaw and tongue. During grooming, make contact between paw, tongue and cheek readable from both sides. Interrupt with movement and verify that shoulders and ears return to a plausible traveling pose. Keep the nearby cats and students reactive enough that Hummer’s close-up feels continuous with the wider scene.

## 4. Asset handoff and art direction

### Hummer’s coat

The [authoring bind](../model/authoring-bind.json) records the local joint transforms from the JSON skeleton of the approved base coat at `9869848`. Each row holds a name, parent index (−1 for the root), translation, quaternion in XYZW order and scale. The row index is the skin joint index. Preserve the full precision of these numbers. A movement change does not require a new bind.

1. Run `node tests/authoring-bind.mjs` to check that changing the live pose leaves all Blender inputs unchanged. [bind.mjs](../model/bind.mjs) reads the procedural mesh, checks joint order, parents and source bind, then applies the frozen transforms to dry and pressed vertices. Review the sculpt, groom and pressed-coat shape together. Reject clipping at the ear roots, jaw, wrists, scarf or tail base before exporting.
2. Stage with `sh model/build.sh` using Blender 4.5.18 LTS and the locked Node dependencies. Set `BLENDER` to the executable if needed. The [build script](../model/build.sh) writes the coat, atlas and standalone `Hummer.glb` to `model/build/`. The original bind is preserved in `build/bind.glb`. The final mesh passes through the nose and jaw sculpt followed by the throat and breast comb. Run `node tests/authoring-bind.mjs --reference` after staging to compare both the original bytes and the final assets against the tracked versions. The standalone interchange model records the authoring stage. Review the actual game for final contour, face and motion. [game.py](../model/game.py) exports the skinned coat. [hummer.js](../src/hummer.js) combines it with the animated face, eyes, ear cups, tail and accessories. Compare the exported names in joint order against the runtime bones. A correctly formatted model may still be attached to the wrong joints.
3. Keep the source turnaround and authoring intermediates out of the browser. [bake-atlas.mjs](../model/bake-atlas.mjs) clips the visible pigment coordinates at the shader threshold, retains one pixel for bilinear filtering and extends valid edge colors into mip padding. A few triangles cross the space between the two sampling regions. Only their average background color is retained there. Review the atlas if the UV projection changes.
4. The build runs the [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) and checks joint transforms, inverse binds and pigment coordinates. Run `node model/validate.mjs --staged` and `node tests/identity.mjs --staged` to inspect the result again. The build checks the staged silhouette before any installation. Once reviewed, `sh model/build.sh --install` rebuilds, validates and replaces the two browser assets. Put `--install` before `--studio` if also saving a Blender scene. Run the release test. Inspect the actual game render with and without the scarf. A standalone model viewer cannot exercise the procedural rig and custom material together.
5. Capture frontal, three-quarter, profile and rear views at 0%, 50% and 100% coat. Repeat the most revealing view during blink, groom, roll, nap, sprint and hang. Keep the forehead markings, white muzzle and shape of the plume recognizable at gameplay distance. Check the eyes and nose for doubled features when the eyelids close or the jaw opens.

### Campus kit

Use [layout.js](../src/layout.js) as the common reference for blocks, paths, landmarks and interactions. Align visible seat cushions, rails and paving with the physics surfaces. When an asset is reused, vary its surroundings in a way that explains the place. A shaded bench with a cup beside the Dhaba and a quiet reading spot near the Library can share geometry while inviting different actions.

Approve one example of each module before multiplying it. Rotate a bench through all four orientations. Check both ends against a wall, then approach the seat obliquely and from behind. Validate the inside and outside of each working [doorway](../src/rooms/index.js). Confirm that a scene change returns the cat to a walkable point and that a saved campus position survives the excursion.

During a crowd pass, separate the foreground, the walkable route and distant silhouettes. A student close to Hummer can shift weight or turn toward a call. A distant group needs coherent travel and timing. Stagger gestures and keep a clear approach to Chai. Review at least ten seconds before and after the encounter to catch simultaneous resets, actors appearing from nowhere and attention that switches on too abruptly.

## 5. Lighting and rendering choices

**Choose the lighting once per scene.** Drive sun direction, shadow direction, sky, ambient fill, fog and exposure from the same time-of-day value. Review three views in daylight and dusk. Use a backlit ear against the sky, white fur in tree shade, and a dark doorway behind a bright path. Recover texture in white fur before adding bloom. Make the eye highlight small enough that the pupil remains legible. Keep the studio as a neutral check on coat color.

**Use stable contact cues.** The coordinator in [atmosphere.js](../src/atmosphere.js) already snaps the local light target to shadow texels. Keep dynamic shadows for Hummer and moving characters. Where a wall, planter or bench never moves, test a gentle baked contact term. Avoid baking directional sunlight into a surface that will be seen at dusk. Inspect one stationary frame and a slow pan for shimmering edges.

**Measure the whole frame.** [lens.js](../src/lens.js) draws the scene, extracts highlights, blurs twice and composites. It already resets the renderer statistics once for all passes. Record draw calls, submitted triangles, programs, texture counts and drawing-buffer dimensions. A triangle count indicates workload. Only a timed comparison on the target device establishes what makes a frame slow. [Three.js renderer documentation](https://threejs.org/docs/pages/WebGLRenderer) explains the counters and asynchronous shader compilation. [MDN’s WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) covers batching and reducing the drawing buffer.

| Symptom | First controlled comparison | Preserve |
| --- | --- | --- |
| Long delay after Play | Log the game import, transfer and parsing of the coat, procedural mesh construction, first shader compilation and first presented frame separately. Try loading the selected scene while the model transfers. | A lightweight title page. No world download before the user chooses a mode. |
| Hitch at the first photo, doorway or sunset | Warm the actual materials after setting up the final lights. Compare cold and warm traces and check GPU memory. | A working first frame even on browsers without parallel shader compilation. |
| Slow views across trees and crowds | Isolate shadow casters, then visible batches. Try a skinned shadow mesh with fewer hair triangles. Inspect [trees.js](../src/trees.js) detail transitions while moving both ways. | The ear, back and tail silhouettes, leaf movement, contact at the feet and a clear route. |
| Slow full-screen camera movement | Halve the drawing-buffer area, then separately disable the depth blur and highlight extraction for diagnosis. | Eye and whisker definition, readable objectives and stable exposure. |
| Memory growth after repeated visits | Enter and exit the same room and portrait view ten times. Compare geometry, texture and program counts after the first warm visit. Inspect retained resources if counts rise on every return. | Cached resources for rooms the game deliberately retains. |

## 6. Development measurements

These are dated baselines from a changing checkout. Repeat the measurements on the candidate being evaluated. A local capture cannot establish download speed over the internet or performance on a physical phone.

### Planted-paw travel

On flat terrain at `x = 16`, start at `z = -35` and drive the real motor and Hummer rig forward for eight seconds at a scale of 0.71. Ignore the first second and incomplete contacts at either end. Transform each toe marker into world space after updating the pose. For each run of at least three consecutive samples within 0.000001 world units of the ground, measure the maximum distance from its first position. The 95th percentile across those complete plants is the p95 value. This tests animated markers. Verify the actual pads against the rendered surface as well.

| Input | Complete contacts at 60 Hz | p95 travel | Complete contacts at 120 Hz | p95 travel |
| --- | ---: | ---: | ---: | ---: |
| Half forward | 50 | 0.1410 | 50 | 0.1410 |
| Full forward | 64 | 0.1966 | 64 | 0.2048 |
| Sprint | 98 | 0.0850 | 97 | 0.0920 |

In this snapshot normal walking advanced the root by 4.17 world units per second. At 2.43 cycles per second and a contact fraction of 0.517, each plant covered about 0.89 units of travel. The leg sweep could cancel at most `2 × 0.478 × 0.71`, or 0.68 units. The difference predicts about 0.21 units of slide, close to the measured value. Compare that with the approximate 0.13-unit length of a modeled paw.

For a steady gait, compute `halfSweep = groundSpeed × contactFraction / (2 × cyclesPerSecond × rootScale)`. In a turn or collision, prefer the actual support point to this straight-line approximation. The first proposed regression target is p95 travel below 0.03 units at both tested frequencies. Also check shoulder motion in profile so that reducing drift does not introduce a snap.

### Coat conversion and loading

The initial production build occupied 13,684,951 bytes. The title view loaded 662,655 bytes before a gesture. At 900 × 560 on local Chrome, a single cold run took about 679 ms from pointer-down to the game mode change, and a separate run took 412 ms to enter the portrait room. These timings include local initialization and exclude field network conditions. The original coat mesh alone was 7,939,588 bytes.

In the tested atlas bake, 29,194 triangles carried visible pigment. Seventy-eight bridged distant UV regions. The lossless WebP copied 116,232 source pixels, about 7.39% of the sheet, before expanding edges. It used 170,432 bytes versus 2,837,721 bytes for the original PNG. The unchanged 1536 × 1024 dimensions preserve texture coordinates and keep the same approximate decoded texture memory.

To compare appearances, hold the model, pose, light, camera and simulation time fixed. Exchange just the pigment texture between successive draws. At 1152 × 720, compare portrait, profile, full body, groom, compressed coat, campus and dusk on each quality tier. In 14 paired RGB frames the largest difference on any channel was 9 out of 255. The largest number of pixels differing by at least 5 levels in any channel was 112 of 829,440 in a compressed-coat close-up. The campus view differed by at most 4 levels. Inspect the images as well as the counts.

### Scene workload

The following measurements use a 900 × 560 drawing buffer at pixel ratio 1, reduced camera motion, a fixed pose after 0.6 seconds of simulation and the actual game renderer. The low tier was forced in desktop Chrome. To estimate shadow work, render the same pose again with all visible casters disabled. The difference counts geometry submitted for shadow rendering across the scene.

| Scene | Full calls | Full triangles | Full shadow triangles | Low calls | Low triangles | Low shadow triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mess Lawns | 92 | 745,425 | 326,616 | 84 | 649,279 | 270,534 |
| Amphitheatre | 99 | 696,066 | 305,730 | 91 | 631,486 | 249,274 |
| Sunken Field | 90 | 680,967 | 265,276 | 84 | 657,544 | 256,086 |
| Library | 86 | 635,503 | 297,030 | 78 | 583,269 | 252,948 |
| Dhaba | 69 | 571,643 | 264,016 | 64 | 551,612 | 248,802 |

In the same views, hiding Hummer after disabling shadows removed 169,010 triangles on both tiers. Of these, 92,430 came from the continuous coat and 76,580 from the procedural components. A useful first comparison is a lower-detail shadow caster at Mess Lawns. Check the position and silhouette of the shadow on a stair and in a slow orbit before adopting it. Keep the full model for portrait review.

## 7. Repeatable release review

### Mechanical checks

Run from the project root after installing the locked dependencies. Regenerating the model is necessary only when its sources change, and requires the local authoring checkout. The release check builds inside a temporary directory. Supplying a candidate folder also compares its complete file list and contents with the clean build.

```sh
node tests/locomotion.mjs
node tests/camera-benches.mjs
node tests/adventure.mjs
node tests/release.mjs
npm run build -- --outDir checks/distribution/candidate
node tests/release.mjs checks/distribution/candidate
npm run preview -- --outDir checks/distribution/candidate --host 127.0.0.1 --port 5283 --strictPort
```

With the preview running, exercise keyboard and touch controls in a second terminal.

```sh
node tests/player.mjs http://127.0.0.1:5283/
node tests/player-ui.mjs http://127.0.0.1:5283/
```

The browser tests require Chrome or the Chromium build installed for Playwright. For reproducible pose captures, use the development-only controls in [game.js](../src/game.js). For timing, use real input on the candidate and confirm there is no development hook. Keep reference captures and test outputs outside the public directory.

### Proposed acceptance criteria

| Area | Initial acceptance test |
| --- | --- |
| Movement | Reproduce takeoff, catch, hold, release, miss, drop and landing at 24, 30, 60, 120 and 144 Hz. Check the same final support and event order. Run the separate contact measurement in section 6. |
| Ledges | During a stable hold, both forepaws stay within 0.02 units of their respective anchors. One catch and one terminal landing occur on a successful climb. Dropping clears the grip and restores steering. |
| Camera and UI | At desktop and narrow phone sizes, keep the next landing and the contact point visible during traversal. Verify the map, pause, resume, photo, mute and reduced-motion flows. Check that labels and touch targets remain inside the viewport. |
| Character and campus | Preserve facial markings and plume silhouette across views. No detached whiskers, doubled eyes, visible camera penetration, animated clipping through the bench or synchronized crowd resets during the route. |
| Packaging | No unapproved modules, external requests, source maps, private artwork, unreviewed metadata or missing attribution. Verify fresh startup and a saved game from the actual candidate. Check the social image and the atlas visually. |
| Timing | On named hardware, run three warm 60-second traces per device. Start with a p95 presented-frame interval of at most 18 ms for a 60 Hz desktop and 35 ms for a phone targeting 30 Hz. Report p99 and every stall over 50 ms. Record cold start, first room entry and first photo separately. A phone-sized browser window alone cannot establish phone performance. |

### Record one decision per review

Keep the build identifier, scene, input sequence, starting save, browser, hardware, viewport, pixel ratio, quality tier and thermal state together. Attach the corresponding before and after frames, timing trace and exact reproduction steps. State the defect in player terms, assign an owner and agree on what would count as a fix. Retest the full route after changing a shared asset, camera rule or collision shape. Preserve a replay for every defect that escaped a previous review.
