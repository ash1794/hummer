# Hummer · resource index

Find a symptom with `npm run find -- "left thumb starts too fast"`. Open just the relevant section and its test. The symbol after `#` is a declaration, heading or JSON key. A test requiring the game runs through the studio runner.

| What needs work | Read first | Check |
| --- | --- | --- |
| Resume overnight work, budget parallel jobs, collect one blind verdict | [Delivery checklist](.agents/skills/character-sculpt/references/delivery.md) · `.agents/skills/character-sculpt/scripts/budget.py` | `.agents/skills/character-sculpt/scripts/test_delivery.py` |
| Assemble or resume the offline Unity fitted model | [Fitted character](model/unity/README.md) · `model/unity/assemble.py` | `model/unity/test_assemble.py` |
| Rebuild Hummer in grey, measure his face or recover the 1.1.0 pose | `model/form/README.md` · `model/form/study.py` | `model/form/baseline/capture.py` |
| Check replacement skin for cuts during a turn, roll or wash | `model/posing/README.md#contact-between-samples` · `model/posing/continuity.py` | `model/posing/test_continuity.py` |
| Check that weight shifts before a paw leaves the floor | `model/posing/README.md#one-paw-balance` · `model/posing/balance.py` | `model/posing/test_balance.py` |
| Verify the same fitted cat passed both rigs and both whisker sweeps | `model/posing/README.md#combined-contact-review` · `model/validation/contact_review.py` | `model/validation/test_contact_review.py` |
| Render and check a locked-camera paw lift, including every saved frame | `model/portrait/README.md#locked-motion-study` · `model/validation/sequence.py` | `model/validation/test_sequence.py` |
| Grey sculpt, retopology, baking, skinning and blind art review | `.agents/skills/character-sculpt/SKILL.md` · `.agents/skills/character-sculpt/references/acceptance.md` | `.agents/skills/character-sculpt/references/hummer.md` |
| Rebuild a coated, posed portrait from the fitted mesh | `model/portrait/README.md` · `model/portrait/fitted.py` | `model/portrait/test_assembly.py` |
| Offline body UVs, tangent normals, seam jumps or projection misses | `model/bake/README.md` · `model/bake/bake.py` | `model/bake/test_bake.py` |
| Adult face, side profile, chin, ears, silhouette | `model/intended-character.json#metrics` · `model/identity.mjs#sampleIdentity` | `tests/identity.mjs` |
| Ear flicker or pixels changing on repaint | `src/cat.js#coatShader` · `Unity/Assets/Hummer/Character/HummerPigment.hlsl` | `tests/replay.mjs` |
| Ear rim, inner fringe or cheek clips on a roll | `src/grounding.js#cupContact` · `src/grounding.js#cheekContact` | `tests/ear-contact.mjs` |
| Eyes, eyelids, expression | `src/skull.js#sculptEye` | `tests/face-registration.mjs` · `tests/eyelids.mjs` |
| Iris depth, pupil or corneal glare | `src/cat.js#coatShader` · `Unity/Assets/Hummer/Character/HummerPigment.hlsl` | `tests/lighting.mjs` |
| Nose, muzzle, facial markings | `src/nose.js#sculptNose` · `model/cheeks.mjs` | `tests/face-detail.mjs` |
| Whisker spread, muzzle contact or folded cheek | `src/whiskers.js#whiskerFans` · `src/cat.js#createCat` | `tests/face-detail.mjs` |
| Offline Cycles portrait, guard hairs or scarf colour | `model/studio.py` · `model/studio_fibres.py` | `tests/authoring-bind.mjs` |
| Editable Blender wash, tongue bind and winding, loose roots or stretched hair | `model/pose-study.mjs` · `model/studio_rig.py#extended_bind` | `tests/studio-motion.py` in a saved motion scene |
| Blender mesh, anatomy, bind, skin weights | `model/bind.mjs#authoringInputs` · `model/skin.py#transfer` | `tests/authoring-bind.mjs` |
| Folded forelegs, wrist, elbow or ground contact | `model/haunches.mjs#shape` · `src/cat.js#update` | `tests/hummer-motion.mjs` |
| Side wash, perched rest and folded paw | `src/cat.js#update` | `tests/side-wash-rig.mjs` · `tests/perch-rest.mjs` |
| Quiet stance, marked forepaw and shoulder pattern | `model/saddle.mjs#saddle` · `src/cat.js#update` | `tests/stance.mjs` |
| Toe separation, pad size, stance and wrist fur | `model/paws.mjs` · `src/hummer.js#peltMaterial` | `tests/paws.mjs` |
| Hindquarters, hip, moving thigh, hock | `model/haunches.mjs#haunches` · `src/cat.js#update` | `tests/haunches.mjs` |
| Jaw, tongue, chin movement and cheek stripes | `model/contour.mjs#weightChin` · `model/cheeks.mjs` | `tests/mandible.mjs` |
| Tongue root separates during a lick | `src/articulation.js#secondaryRig` | `tests/jaw-registration.mjs` |
| GPU drops a skin weight or distorts the tongue | `src/cat.js#coatShader` | `tests/lighting.mjs#checkSkinnedDetails` |
| Portrait hairs, pressed shape and coat detail budget | `src/guard-hair.js#guardGeometry` · `src/hummer.js#makeHummer` | `tests/guard-hair.mjs` |
| Sliding fur at the shoulder or hip | `model/game.py#main` · `model/anchors.mjs#anchorLocks` | `tests/coat-anchors.mjs` after staging |
| Fur hair, neck groom, wet coat | `model/groom.py#fields` · `model/ruff.mjs` | `tests/ruff-fit.mjs` |
| Tail sway, loose fibres, tip drag, floor contact | `src/plume.js#loosePlume` · `src/tail-contact.js#tailContact` | `tests/plume-perches.mjs` |
| Direction of licks, paw wipe, muzzle collision, grooming | `src/grooming.js#seatedWash` · `src/articulation.js#secondaryRig` | `tests/grooming-rig.mjs` |
| Shoulder folds, armpit, hair fall, elbow | `model/fall.mjs#fall` · `model/shoulders.mjs#shoulders` | `tests/shoulders.mjs` |
| Floating rump, sleeping chest, folded hocks or tail | `src/cat.js#update` · `src/tail-drive.js#tailDrive` | `tests/resting-contact.mjs` |
| Puffed coat, narrower tip, rump, tail carriage | `src/tail-profile.js#startle` · `src/tail-drive.js#tailDrive` | `tests/tail-silhouette.mjs` |
| Walking speed, left thumb, joystick, touch, first step | `src/controls.js#stickPace` · `src/physics.js#motor` | `tests/touch-pace.mjs` |
| First visit, choose mode, title buttons, objectives | `index.html` · `src/cover.css` | `tests/title-browser.mjs` |
| How to play, Modes, Keyboard, Touch | `src/menus.js#guide` | `tests/title-browser.mjs` · `tests/player-bandanas.mjs` |
| Support, copy UPI ID | `src/menus.js#menu` · `src/main.js#copyUpi` | `tests/title-browser.mjs` |
| Touch shortcuts, move labels, All moves, Jump button | `src/hud.js#showMoves` · `src/play.css` | `tests/progression.mjs` |
| Landscape cutout, notches, rotation, focus, HUD overlap | `src/play.css` · `src/hud.js#createHud` | `tests/reach-browser.mjs` |
| Gait, pivot, nimble turn, paw slip | `src/cat.js#update` · `src/physics.js#motor` | `tests/walking-turn.mjs` |
| Pounce, jump, catch, miss, ledge, fall | `src/physics.js#motor` · `src/layout.js#readingLedge` | `tests/required-catch.mjs` |
| Meow, hiss, purr, refusal, idle, wash, stretch, sit | `src/actions.js#actions` · `src/temperament.js#callReply` | `tests/actions-browser.mjs` |
| Website releases, version numbers and changelog | `CHANGELOG.md` · `Unity/Web/README.md#recording-a-release` | `ops/web-history.mjs` |
| Unity class sound, phone, shutter and timeout | `Unity/Assets/Hummer/Class/ClassRules.cs#Listen` · `Unity/Assets/Hummer/Runtime/CampusSound.cs#Photograph` | `tests/studio/unity-sound.mjs` |
| Chai answers, quiet greetings, pounces and Nimbu’s ball | `Unity/Assets/Hummer/Adventure/CampusFriends.cs#Step` · `Unity/Assets/Hummer/Runtime/CampusSound.cs#Answer` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs#ReviewAdventure` |
| Licks, two cat voices, invitations and the camera shutter | `Unity/Assets/Hummer/Character/HummerRig.cs#Pose` · `Unity/Assets/Hummer/Runtime/CampusSound.cs#Wash` | `tests/studio/unity-sound.mjs#verifyExchange` |
| Unity ambient loops, purr and browser memory | `Unity/Export/ambience.mjs` · `Unity/Assets/Hummer/Runtime/CampusSound.cs` | `tests/unity-play.mjs` |
| Footsteps, sounds, foley, audio, landing surface | `src/paw-contact.js#movementSounds` · `src/audio.js#foley` | `tests/play-audio.mjs` |
| Slow frames, clock, pause, replay drift | `src/simulation.js#simulationClock` | `tests/simulation-clock.mjs` · `tests/simulation-browser.mjs` |
| Camera shake, hang, orbit, obstruction, follow | `src/camera.js#createCamera` · `src/game.js#trackedMarker` | `tests/camera-rest-scenes.mjs` |
| Lighting, directional fur, shadow, exposure | `src/coat-light.js#exposeSun` · `src/lens.js#lens` | `tests/lighting.mjs` |
| FSR, upscaling, high DPI, resolution, sharpening | `src/lens.js#createUpscale` · `src/fsr.js#easuFragment` | `tests/lighting.mjs#checkDisplay` |
| Campus nostalgia, scale, landmarks, routes, alleys | `design/CAMPUS-AUDIT.md#What people remember` · `src/physics.js#navigatorFor` | `tests/campus-routes.mjs` |
| Collision swarm, replay seeds, double banking, escapes | `tests/swarm/README.md` · `tests/swarm/session.mjs#simulator` | `tests/swarm/run.mjs` |
| Bench clipping, shelf, perch, collision | `src/campus-props.js#bench` · `src/physics.js#createGround` | `tests/campus-props.mjs` |
| Interiors, room, entrance, door | `src/doors.js#destinations` · `src/rooms/kit.js#makeRoom` | `tests/player-journal.mjs` |
| Make students late, pose timing, flying shots | `src/late.js#createRules` · `src/bell.js#field` | `tests/late/cases.mjs` |
| Students, phone camera, jump frame, hand gestures | `src/bell-cast.js#createBellCast` · `src/class-camera.js#createClassCamera` | `tests/class-camera.mjs` |
| Class picture, photo framing, crop and size | `src/class-shot.js#classShot` · `src/class-photo.js#classPhoto` | `tests/class-shot.mjs` |
| Class challenge, time to beat, personal best | `src/class-score.js#recordRun` · `src/class-panel.js#results` | `tests/class-score.mjs` |
| Touch poses, saved control labels, round timeout | `src/class-ui.js#classHud` · `src/class.css` | `tests/class-browser.mjs` |
| Class post, story, native sharing, cancellation | `src/class-panel.js#results` · `src/class-photo.js#classPhoto` | `tests/class-share.mjs` |
| Invitations, friends, story, sunset ending | `src/adventure.js#createAdventure` · `src/layout.js#cats` | `tests/player.mjs` |
| Free roam leaf hunt, scents, nap, wake at a patch | `design/LEAF-ROUNDS.md` · `Unity/Assets/Hummer/Adventure/CampusAdventure.Leaves.cs` | `tests/unity-leaves.mjs` |
| Gold cue suggests a jump the motor cannot land | `Unity/Assets/Hummer/Adventure/LeafChase.cs` | `Unity/Assets/Hummer/Adventure/Tests~/verify-leaf.sh` |
| Pin, meow, crosswind, swirl and recovery | `Unity/Assets/Hummer/Adventure/LeafChase.cs` · `Unity/Assets/Hummer/Adventure/LeafRound.cs` | `Unity/Assets/Hummer/Adventure/LeafChecks.cs` |
| Free roam, first visits, perches, butterflies | `src/adventure.js#collect` · `src/combos.js#discover` | `tests/save-boundaries.mjs` |
| Photo mode, review, retake, JPEG download | `src/main.js#capture` · `src/game.js#capture` | `tests/player-ui.mjs` |
| Free roam, journal, resume Adventure, return from a photo | `src/game.js#roam` · `src/main.js#begin` | `tests/roam-moves.mjs` |
| Score, combo, coins, rewards, bandana | `src/combos.js#combos` · `src/combos.js#scoreContext` | `tests/combos.mjs` |
| Bandana disappears, outfit, studio, Meet Hummer | `src/wardrobe.js#dress` · `src/game.js#toggleCloth` | `tests/wardrobe-browser.mjs` |
| Save, progress, resume, migration, storage | `src/progress.js#readProgress` · `src/progress.js#saveProgress` | `tests/storage-browser.mjs` |
| Sharing, card, portrait, invite link, challenge | `src/scorecard.js#showCard` · `src/challenge.js#readChallenge` | `tests/scorecard.mjs` |
| Shared walk, consent, multiplayer, offline fallback | `server/README.md#Client contract` · `src/visitors.js#visitors` | `tests/visitors-browser.mjs` |
| Git privacy, license, credit, public source | `ops/SOURCE-RELEASE.md#Review the candidate` · `ops/source-scope.json#modules` | `tests/source-audit.mjs` |
| Rebuild the coat, Blender installation and stale material inputs | `production/blender.mjs` · `model/build.sh` | `tests/blender.mjs` |
| Unity Adventure opening and the first greeting | `Unity/Assets/Hummer/Adventure/CampusAdventure.cs#Approach` | `Unity/Assets/Hummer/Adventure/Editor/AdventureParity.cs#FirstRun` |
| Following Chai and turning towards the cricket pitch | `Unity/Assets/Hummer/Adventure/CampusFriends.Run.cs` · `Unity/Assets/Hummer/Adventure/CampusAdventure.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs#ReviewLawn` |
| Unity garden climbing routes and the final nap | `Unity/Export/courtyards.mjs` · `Unity/Export/catnap.mjs` | `Unity/Export/campus.test.mjs` |
| Pouncing with Nimbu on Sunken Field | `Unity/Assets/Hummer/Adventure/PitchBall.cs` · `Unity/Assets/Hummer/Adventure/CampusFriends.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs#ReviewAdventure` |
| Unity shutter timing and the printed keepsake | `Unity/Assets/Hummer/Runtime/ClassSnapshot.cs` · `Unity/Assets/Hummer/Class/ClassRules.cs#PoseSample` | `Unity/Assets/Hummer/Runtime/PlayerReview.cs#ReviewStrideShots` |
| Unity buffered pose, jump release or held movement | `Unity/Assets/Hummer/Runtime/CampusGame.cs` · `Unity/Assets/Hummer/Class/ClassRound.cs` | `Unity/Assets/Hummer/Runtime/PlayerReview.cs#ReviewShutter` |
| Unity head shape, eye angle, fur growth and resident markings | `Unity/Assets/Hummer/Character/HummerShape.cs` · `Unity/Assets/Hummer/Character/HummerPigment.hlsl` | `Unity/Assets/Hummer/Runtime/PlayerReview.cs#ScreenReview` |
| Unity gaze, ear attention and tail carriage | `Unity/Assets/Hummer/Character/HummerCarriage.cs` · `Unity/Assets/Hummer/Character/HummerTail.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs` |
| Unity wall framing, obstruction or sudden rotation | `Unity/Assets/Hummer/Runtime/FollowView.cs` · `Unity/Assets/Hummer/Movement/CampusCollision.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs` |
| Unity opening jump and automatic sit | `Unity/Assets/Hummer/Class/ClassRules.cs#TakeOpening` | `Unity/Assets/Hummer/Movement/Tests~/Rounds.cs#CheckFirstPortrait` |
| Unity ear turn and frozen phone portrait | `Unity/Assets/Hummer/Character/HummerCarriage.cs#AcknowledgePhone` · `Unity/Assets/Hummer/Runtime/ClassSnapshot.cs#ShowPrint` | `tests/studio/unity-visuals.mjs#verifyExposure` |
| Unity Lounge, curled paws and the second photographer | `Unity/Assets/Hummer/Runtime/ClassSnapshot.cs#FrameLounge` | `Unity/Assets/Hummer/Movement/Tests~/Rounds.cs#CheckLoungeFraming` · `design/PHOTO-RECALL.md` |
| Unity missed photo, pair spacing or pose cue | `Unity/Assets/Hummer/Class/ClassRules.cs` · `Unity/Assets/Hummer/Runtime/Hud.cs` | `Unity/Assets/Hummer/Class/Editor/ClassChecks.cs` |
| Second photo, wrong Sit, matched attempts, voluntary replay | `design/PHOTO-RECALL.md` · `Unity/Assets/Hummer/Movement/Tests~/Rounds.cs#CheckSecondChoice` | `Unity/Assets/Hummer/Movement/Tests~/rounds.sh` |
| Unity round pressure, retry or invalid scoring | `Unity/Assets/Hummer/Movement/Tests~/Rounds.cs` · `Unity/Web/README.md` | `Unity/Assets/Hummer/Movement/Tests~/rounds.sh` with 10000 rounds |
| Students miss Hummer's call | `Unity/Assets/Hummer/Adventure/CampusListeners.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs` |
| Students float at a stop | `Unity/Assets/Hummer/Class/StudentSeats.cs` · `Unity/Assets/Hummer/Class/StudentMotion.cs` | `Unity/Assets/Hummer/Runtime/AdventureReview.cs` |
| Unity keyboard turns, manual aim and a stable class lane | `Unity/Assets/Hummer/Runtime/PlayerInput.cs` · `Unity/Assets/Hummer/Runtime/FollowView.cs` | `Unity/Assets/Hummer/Runtime/PlayerReview.cs#ReviewKeyboardTurns` |
| Unity held jump or HUD | `Unity/Assets/Hummer/Runtime/PlayerInput.cs` · `Unity/Assets/Hummer/Runtime/Hud.cs` | `Unity/Assets/Hummer/Runtime/PlayerReview.cs` |
| Missing landing shadow | `Unity/Assets/Hummer/Runtime/Resources/Grounding.shader` · `Unity/Assets/Hummer/Runtime/PlayerReview.cs` | `tests/unity-shadow.py` |
| Unity offline credits and target notices | `Unity/Export/notices.mjs` · `Unity/Assets/Hummer/Runtime/Interface.cs#LoadNotices` | `tests/unity-cli.mjs` |
| CTO review, severity, regression prevention, shift left | `design/ENGINEERING-REVIEW.md` · `Unity/Web/README.md#verification` | `production/unity-checks.mjs` |
| Reintroduce a broken pounce, class photo or pose | `Unity/Assets/Hummer/Adventure/Editor/AdventureParity.cs` · `Unity/Assets/Hummer/Class/ClassRound.Editor.cs` | `production/unity-mutations.mjs` |
| Sphinx or nap leaves a hole behind the hock | `Unity/Assets/Hummer/Fitted/balance/FittedRest.cs` · `model/unity/balance/README.md` | `model/unity/balance/Tests~/rest.py` |
| Nine touch moves, thumb reach, rotated pause and card | `Unity/Assets/Hummer/Runtime/Hud.cs` · `Unity/Assets/Hummer/Runtime/CampusGame.cs` | `tests/unity-actions.mjs` |
| Mobile steering steals pose, broken photo or muted replay | `tests/studio/unity-touch.mjs` · `tests/studio/unity-visuals.mjs` | `tests/unity-play.mjs` |
| Unity Web player license bundle | `Unity/Web/README.md#notices` · `Unity/Web/package.mjs` | `Unity/Web/package.test.mjs` |
| Social thumbnail, LinkedIn and X | `Unity/Web/README.md#link-previews` · `Unity/Web/index.html` | `Unity/Web/package.test.mjs` · LinkedIn Post Inspector |
| Story and feed posters | `Unity/Web/README.md#link-previews` · `ops/promo.mjs` | `Unity/Web/package.test.mjs` |
| Visits, play starts, time played and outcomes | `Unity/Web/README.md#website-play-counts` · `Unity/Assets/Hummer/Runtime/PlayStats.cs` | `tests/unity-stats.sh` |
| Website event privacy | `Unity/Web/index.html#hummer-stats` | `tests/unity-stats.mjs` |
| Unity release, game ZIPs and mobile | `Unity/Web/README.md` · `ops/UNITY-DISTRIBUTION.md` | `Unity/Web/package.test.mjs` |
| Unity iframe play and packaged delivery | `tests/unity-host.mjs` | `tests/unity-play.mjs` · `tests/unity-delivery.mjs` |
| Unity editor, imports or cached build | `Unity/cli.mjs` · `Unity/sync.mjs` | `tests/unity-cli.mjs` |
| Unity paw placement, rising from sit or sliding on a turn | `Unity/Assets/Hummer/Character/HummerFooting.cs` · `Unity/Assets/Hummer/Character/HummerRig.cs` | `Unity/Assets/Hummer/Editor/HummerBuild.cs` |
| Unity portrait match, bones, hair or pose transfer | `Unity/Export/hero.mjs` · `Unity/Assets/Hummer/Character/README.md` | `Unity/Export/hero-check.mjs` |
| Deploy, release, startup, asset size, stale link | `tests/release.mjs#checkGraph` · `public/licenses.txt` | `tests/published.mjs` |

**External leads.** Start with [accessible controls](https://gameaccessibilityguidelines.com/basic/), [simulation timing](https://gafferongames.com/post/fix_your_timestep/), [pathfinding](https://www.redblobgames.com/pathfinding/a-star/introduction.html), [level blockouts](https://book.leveldesignbook.com/process/blockout), [Three.js GLB import](https://threejs.org/docs/pages/GLTFLoader.html) or [glTF Transform](https://gltf-transform.dev/) if a gap remains. For a missing campus prop, search [SimReady](https://huggingface.co/datasets/nvidia/simready-assets) metadata before considering an individual download. [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/) are possible material sources. Verify each file, origin, distribution rights and cost before adoption. Keep unrelated scans, biped motion libraries and third-party characters away from Hummer.

The local glossary and fit notes live under ignored `design/reference/` on the authoring machine. Use them for vocabulary and visual comparison only. The search never reads the private library.
