# Hummer on Campus · Project archaeology

This file records why the game works the way it does. For the live checklist and recovery instructions start in [HANDOVER.md](HANDOVER.md).

## Releasing the first rounds · 30 December 2026

The rear-view defect was easiest to see from the ordinary follow camera. In Sphinx the hind leg opened into a bright loop around a hole. Side footage showed the rear paw pointing forward under a low hock. In the rear view the coat closed over the folded thigh. The clips establish the outside shape. The fitted rest solver estimates what happens inside. Apply its correction after weight transfer and use the same result for skin and coat. An upright sit and a moving cat are controls. Compare the silhouette through the transition as well as at rest. The [replay and refit](model/unity/balance/README.md) keep those checks repeatable.

A blind desktop comparison caught three problems that a story completion alone missed. A direction could point at an impassable corner, the turn button could open a door, and a greeting could pay before Toofan accepted it. Test where the player ends up after a turn and interrupt the greeting between the early and accepted times. A separate blind phone comparison made it clear that a fitting rectangle alone says little about hitting a button. Rotate, try the bottom edge and check the exported picture. All nine moves now have visible touch targets.

Gold is a promise about the landing. In a sweep of 5,976 starting positions and bearings, 36 of the old suggestions missed. Some diagonal shots were inside the nominal cone but outside the motor’s turn limit. The cue now projects the same bounded launch used to play. In the repeated sweep all 4,032 suggested jumps landed. The moving-target checks also landed all 85 suggested jumps across three sampled patches. These tests cover specified trajectories. Player timing and changes of direction still matter.

## Giving Free roam a reason to return · 29 December 2026

A player could already pounce, nap, visit rooms and collect coins. The question was what those actions changed about the next walk. [Scent trails](design/LEAF-ROUNDS.md) ties a moving leaf to the existing motor, a familiar place to the next route, and a deliberate nap to the end of a round. Only a landed pounce with a low leaf in reach counts. A first-time player can still walk anywhere and leave the hunt.

Two early tests changed the rules. A five-minute script could turn, wait for gold and pin 98 of 98 times without chasing anything. Later winds now sometimes carry the leaf beyond one leap. A call can bend a moving leaf once in each patch. The other choice is to cut it off or follow it. A single 15-coin fare also paid for the next full trip after every three pins. A long trip now costs 25, enough to make the intervening walk worth considering.

In a second pass we replayed the same 100 later hunts using five input strategies. A step helped on only 41 of the first 100 pursuit runs. We tried an extra roll along the far edge, but that made waiting take up to 27.5 seconds. The chosen change varies the sweep as the leaf escapes a paw. Hummer can still turn and wait, but there is more reason to close the gap, redirect a gust or catch a moving leaf. The [strategy test](Unity/Assets/Hummer/Adventure/Tests~/LeafHarness.cs) checks those alternatives. Its timings measure controls and wind, not enjoyment.

An early approach assist made a 1.6-second walk too short to greet Chai. Braking now eases off before the ordinary walk past an in-range leaf. Another test caught the Pounce prompt hiding the active Groom key. A sideways phone also put the hint across Hummer’s ears. A wide layout now fits it between the two thumbs. A short, narrow one borrows the receipt row. Keep the original story, movement, safe-area and pose checks alongside the new hunt replay.

## Fitting the new Hummer to the existing game · 29 December 2026

For [1.2.0](CHANGELOG.md), the old rig still places the paws. We map its 116 joints to 87 handles that shape the new body after foot placement. Hummer can shift his weight during a wash without changing where the game thinks he stands. The bandana follows the neckline and presses down the coat. Companion cats keep their own appearances.

One test mistook a change in fur colour for a missing Lounge photo. It counted pale pixels inside the picture. We now locate the print by its top edge and caption strip, then check separately that the image changes before the shutter and holds afterwards. The first download grew from 48 MB to 63 MB for the four Brotli-compressed Unity files.

## Earlier 1.2 model checkpoint before the website release · 29 December 2026

A later blind comparison preferred the new cat on all three portrait
criteria. It still found the lid angle, bare mouth crease and nose proportions
unconvincing. The owner chose to defer further polishing. We kept expression
17 as an inspectable baseline and stopped the following experiment. This
preserves a useful improvement without treating a preference as approval.

At that checkpoint the last Unity editor images predated the combined asset. The new package
contains 37,934 surface vertices, 71,464 triangles, the full source-swept
coat, undercoat, whiskers, and the two motion tables. Their hashes travel
together. Earlier trials could silently substitute a texture or solver after
export and sampled only every 88th pose for the coat. The [packet builder](model/unity/assemble.py)
rejects a partial sweep or mismatched calibration, and its [regression
tests](model/unity/test_assemble.py) deliberately swap files and remove
evidence. The site then served 1.1.0. No package count,
offline timing or solver success establishes real player performance.

For future runs, [the workflow](.agents/skills/character-sculpt/references/delivery.md)
asks the integrator to protect time for a playable checkpoint. It treats
account burn as window-specific, explicitly records the next action, and
separates a terminal reviewer response from an artistic verdict. A new
iteration needs a decision it can actually change.

## From a sculpt to the Unity player · 29 December 2026

The Blender rig and game actor have different joint counts, axes and jobs.
The first swappable version retains the game's final pose after paw placement
and tail response. It reconstructs transforms in actor space to avoid precision
loss far from spawn, maps them onto the replacement bind and deforms the
surface, hair roots, lids and whiskers from that pose. The initial comparison
runs in an isolated copy of the tagged player. Sampled pose fixtures belong
outside Unity Resources. Rebuilding the stock project at this point would
still ship the previous character.

The overnight run exposed two independent sources of false progress.
A complete image count kept appearing before the reviewer finished writing.
A successful review command could still return a request to revise both cats.
Workers produced useful geometry during those waits, yet the finished work
was spread over separate worktrees. Preserve each usable revision immediately,
record the next integration step, budget for that step and collect one
terminal verdict per packet. A normal task completion, a user restart and a
platform resumption need separate entries in the private record.

## Hummer's fitted coat and the raised paw · 29 December 2026 IST

An earlier grooming still showed fur crossing the chin although the skin
was clear. The later checks separate body contacts, hair against skin,
and the full width of opposing paw and muzzle hairs. These answer
different questions. A clear gap can still look like an awkward gesture.

The 14c study failed six recorded poses. The foreleg folded during the
jump at tick 67 and the hind leg folded during rest at ticks 2484–2488.
The 14e form and wrist weights passed the same cases and the full replay.
The faster test now includes the lead-in and exit at 2483 and 2489.
The offline body checks cover 718 Blender poses, 717 linear intervals,
2,151 intermediate evaluations, 9,087 recorded samples and 9,071 recorded
intervals. Both whisker densities passed. Arbitrary runtime blends, blinking
with fur, accessories and Unity rendering remain separate checks.

In the right paw lift, frame 414 stopped on a proposed hair direction
that grazed the skin. The fitter now isolates and rejects an uncertain
direction before trying another. The final polyline and spline checks
still reject every ambiguous contact. See the
[tangent cases](model/portrait/regressions/test_grazing.py).

The independent reviewer inspected all 46 images without the order key.
13d and 14e tied on likeness, anatomy, surface and finish at 4.5, 5, 5.5
and 4.5 out of 10 respectively. The reviewer requested changes to both.
The reviewer estimated a right-angle bend at the wrist. In both versions
the wrist's local rotation from its rest pose measures 22° at the top of
each lift and peaks at 48.8° over the action. The supporting foreleg
controls stayed at their neutral values throughout. Keep the stiffness
finding. Test the transfer of weight onto the planted paw, the rounded
sole and the line from elbow to toes before changing joint limits.
Check the brow and muzzle at portrait size against the same references
before doing another expensive coat pass.
The player remains on 1.1.0.

## Which 1.1.0 shipped · 29 December 2026 IST

The blind comparison used `118ea4ed13557ae984ae3de5`. The website shipped `d24b3a164d6a648a276f2636` from `facfd17`, which kept the first two portraits and added sound across the campus. Matching the version label alone would select either package. Use the exact ID for a performance comparison or a rollback. The old class record and mute preference survived a same-origin upgrade and return in Chrome. See [release checks](HANDOVER.md#proof-and-recovery) and [the build diary](CHANGELOG.md).

## When Chai answers · 29 December 2026 IST

The first eight seconds were a place to test a question. Could a player tell from sound alone when a student had actually taken a photo? Once the shutter had a clear job, the next step was to listen to the rest of the game for moments where a sound promised the wrong thing or a real action went unheard.

One ordinary meow exposed the problem. Hummer called, Chai moved her mouth and the player heard the invitation. Chai's voice was missing. The old code asked for a reply at the instant the score changed, using the same audio source that was still playing Hummer. It dropped the answer. In Free roam there was no invitation to trigger one in the first place.

In `facfd17`, Hummer, the answering cat and the camera each have a reserved voice within the existing seven. The answering cat's animation starts the call. Position, line of sight and distance matter. A separate sound marks the invitation only in Adventure. In the recorded approach, Chai answered 0.80 seconds after Hummer there and about 1.04 seconds later in Free roam. These are measured examples. The motion determines the timing.

[Pet the Cat](https://astra-games.ycombinator.com/prompts/653) gave us a second way into the encounter. A quiet visitor on the lawn can let Chai make the first move. Running through or calling first gives a different exchange. Waiting earns no invitation or coins. The same principle puts a soft brush on actual licks, quieter taps on successive bounces, a purr at the end of the group nap sequence and the shutter on the capture. Saving a photograph does not take another one. A miss can leave base coins in the wallet without sounding like a new reward.

### What changed our minds

The two blind comparisons disagreed. In the silent browser session the unfinished prompt to sit made the older version worth another go. The reviewer missed the new opening between screenshots. With matched recordings and sound, a fresh reviewer picked the new version and described the sideways look, deadpan turn and shutter. It could not resolve the ear movement at four sampled frames per second. The recording changed movement, prompts and sound together. We kept the first automatic sit and protected the player's choice on the second shot.

The Astra 100 study suggested testing one decision from the same starting state. The [paired runs](design/PHOTO-RECALL.md#what-the-automated-opponents-tested) showed why doing nothing near Chai and doing nothing at the second crossing deserve different outcomes. Chai can start a conversation. The second photographer is waiting for the player to choose. A wrong Sit was recoverable in all 32 schedules. Repeating it never bought another picture.

An unbriefed follow-up discovered Lounge and replayed after opening Scorecard. It also reported seeing the same four students twice. In a controlled retry at the same score, skipping the first crossing changed yellow and blue to pink and red in the final picture. The other two students remained. Someone can see a pair react without earning their photograph. Before changing the cast or the rules, watch what people believe counted during a late Stretch and which picture they want to keep. The [playtest notes](design/PHOTO-RECALL.md) separate these observations from the open human study.

## What a cat parent should remember · 29 December 2026 IST

The owner wanted a player to recognise a familiar act of selective attention. A student raises a phone. Hummer gives away that he heard it with one ear, follows it with his eyes and finally looks straight at the lens. Asking for a pose before the player had seen that exchange made the opening a reading test. The first successful approach now buys him time to sit by himself. A player who leaves early still forfeits the photograph.

Swinging the chase camera round to show the face would take away the player's view down the path. A small live print lets the student supply that second viewpoint. It freezes on the same event that awards the photograph. The next pair waits for an intentional choice. Their low side angle makes the tucked paws visible on a narrow screen. The manual Lounge, a wrong Sit followed by recovery and a flying picture are useful comparisons because they ask different things of the same player.

The early mix sometimes rewarded an approach before there was a picture. In `e75243c`, the fabric of a raised phone carries the invitation, a quieter background leaves space for the look, and the shutter belongs to the earned picture. Two classmates in one frame produce one shutter. The quieter contact is allowed to go unanswered. The time limit and a completed collection have different endings.

The first listening deck compares successful and missed photos in two development mixes. Keep it separate from the later comparison with the website. Preserve what the observer remembers before asking about specific senses. See the [build diary](CHANGELOG.md) and [session protocol](design/PHOTO-RECALL.md).

## The first two photographs · 27 December

A repeat player could finish Late to Class while a new player twice stopped at two of eight. The second pair moved out of line and the screen taught the optional flying shot at the same time the required pose changed. Repeating Sit looked like a broken control. An automated player that reads the internal target and request never has to discover either.

The route now bends down the same avenue. The marker names the next pose, the landing asks for it again, a wrong tap gets a correction, and the shutter bar covers the brief wait. One landing requests one pair. Movement still interrupts a pose. Repeated taps while the photo is exposing cannot undo it. Keep the 45-second time limit and first portrait requirement when comparing scores. A held jump still needs a release.

The next blind run found that reading a prompt early could lose the pose. Queue only the requested pose in the approach, consume it only when that pair accepts the landing and clear it on interruption. A pair waits while the cat remains nearby, even if the player needs more time to read. The 45-second clock still runs. Replay the first two pairs from flight through exposure. A sweep over movement and class rules alone cannot verify the browser input path.

The camera checks now measure the ray through the centre of the screen as well as the orbit angle. Testing at a wall revealed a sudden change in where that ray pointed even though the angle alone looked stable. The sprint test crosses cell boundaries at every entrance. Photo mode chooses a side once from the live plume and the walls, then checks the front paws against its bottom controls. A seated reader's reaction uses a second ray above table height. Scoring continues to require its own line of sight.

## Origin

Ash brought two creative starting points, [Cubbon Park by Pracosm](https://pracosm.itch.io/cubbon-park) and [rea](https://github.com/morluto/rea). The brief became a clean-room project immediately. The team wrote its own game code, models, routes, animation and encounters. The original proposal featured a raccoon. Ash then chose Hummer, his small five-year-old half-Persian, and supplied photographs, an illustrated turnaround and videos. Cubbon Park deserves explicit credit for the initial inspiration of an animal roaming a familiar place. This game’s particular story is arranging a sunset nap by greeting five cats on their terms.

## Dated checkpoints

| Commit | What became possible | Why it matters |
| --- | --- | --- |
| `aa40771` | First campus, title, procedural cat and pose export | A browser sketch established the coordinate system and pose vocabulary. |
| `a759d5f` | Skinned Blender body, sound and ledge catches | The animation rig and the controller began sharing contact events. |
| `f7ccd14` | Playable Sunset Catnap, journal, perches, portrait viewer | The five invitations and ending became a continuous, saved game. |
| `f5c870e` | Measured layout, six rooms, camera and turn work, combos, groom and a private shared-walk prototype | Recovery point before splitting the single-player build. It also captures the gameplay surrounding the reported library alley. |
| `56833c8` | Split shared walks out of the default build | The private relay remains testable. Solo play can continue through a disconnection once the required assets are loaded. The first visit still needs a connection. |
| `5ae15d1` | Meet Chai on the lawn, face the camera, learn moves, make a library catch and keep a scorecard | The first encounter introduces Hummer. The library visit shows the jump, grip, climb and retry in ordinary play. |
| `e0c5d77` | Reproduce the shaded bench, match the face and strand lighting, settle toes and gate the sharing prompt | A shaded coat had lit ears and whiskers. The contact layer painted over toes. |
| `28bc086` | Continue even when storage rejects a save | Keeping the previous record and explaining temporary progress were both necessary. |
| `97264bf` | Toofan chooses whether to take the last few steps | The grey Dhaba cat responds to a purr. |
| `a1a71cf` | Follow a sit and side wash, let the camera settle, place two students at the Dhaba | The motion draws on the owner’s footage. The spare seat gives Hummer a way into an ordinary conversation. |
| `805211e` | Follow the asymmetric foreleg marking and loose coat | Keep the narrow ribcage and adult proportions visible through the fur. |
| `2e5e620` | Roll on the grassy slope and stay for sunset | Let the group rest as long as the player likes. The photo and records are optional. This checkpoint exposed a hidden marker after the library nap. |
| `4ad2e45` | Dock the next destination while resting | A player who napped beside Footnote could lose Miso’s direction. Both input paths hit this in a complete playthrough. |
| `d88c9fb` | Make action changes immediate, separate narrow tap targets and teach the first line | Switching modes could show an old action for a frame. A 320 px view also placed Free roam over part of Butterflies. |
| `6aee282` | Ask which butterfly the player meant when a tap straddles two | Preserve the original finger position even when the browser moves the click. The journal list resolves ties. |
| `3d53a19` | Two tea drinkers wave, three readers make space, and a nap leaves a bookmark | The game remembers who answered and whether the cat is actually on a book. Show the earned name on the receipt when a pose also ends a line. |
| `d6012ab` | Check both legal rooms on returning to a private walk | The browser test had assumed one specific random assignment. No game or relay code changed. |
| `2fc28c8` | Compare repeatability on both the native GPU and a fixed reference renderer | Start with the ordinary browser. Use the separate reference for exact pose and pixel comparisons. The difference masks and original failures matter. |

Use `git log --follow -- src/cat.js` for the rig and `git show --stat <commit>` for related changes. Most early work landed together. A later measurement in a document may describe a different stage than an older screenshot.

## Who owns the Unity player

Start with the [resource index](RESOURCE_INDEX.md). The active code below is relative to `Unity/Assets/Hummer/`. The campus and character export still depend on shared authoring files.

| Player question | Where to begin | What to check |
| --- | --- | --- |
| Did the jump buy a picture? | `Class/ClassRules.cs`, `Runtime/PlayerInput.cs`, `Runtime/CampusGame.cs` | A request can be interrupted. Check the score at exposure and inspect retry. |
| Whose eyes are we looking through? | `Runtime/ClassSnapshot.cs`, `Runtime/FollowView.cs`, `Character/HummerRig.cs` | The small print can turn towards Hummer without steering the chase camera. |
| Who got into the group shot? | `Class/ClassPhoto.cs`, `Runtime/Memories.cs` | Compare the students who earned credit at equal scores and after Play again. |
| Whose sound is it? | `Adventure/CampusFriends.cs`, `Adventure/PitchBall.cs`, `Runtime/CampusSound.cs` | Compare animation and Web Audio timestamps. Recheck mute, distance and interruption. |
| Did somebody choose another game? | `Runtime/PlayStats.cs`, `Runtime/CampusGame.cs` | A second start in one loaded session does not establish why a person played again. |

## What owned the earlier Three.js player

| Question | Source of truth | Frequent mistake |
| --- | --- | --- |
| Where is the player? | `src/layout.js`, `scale.js`, `world.js`, `doors.js`, `rooms/` | Map coordinates and simulation units differ. One simulation unit represents 0.60 m. The gate span sets the map scale to 358.2 m. |
| Can he get there? | `src/physics.js`, `perches.js`, `adventure.js`, `trails.js` | Visible gaps can have a solid box or garden border. A marker can point straight through a wall. Test the actual walk in both directions. |
| What drives a pose? | `src/game.js`, `cat.js`, `articulation.js`, `grounding.js`, `tail-contact.js`, `temperament.js` | A clean still can hide floating paws. Test turn, braking, landing and interruption in motion with a real motor. |
| Where does the head come from? | `src/skull.js`, `nose.js`, runtime eye and coat materials in `cat.js` | Enlarging pupils or triangle counts alone cannot fix a narrow muzzle or an incorrect jaw. Compare matching camera views. |
| Which mesh ships? | `src/hummer.js`, `model/hummer-coat.glb` and `model/coat-atlas.webp` | The runtime has its own shader and rig. A studio render cannot substitute for a browser screenshot. |
| Who controls the lens? | `src/camera.js`, `lens.js`, `controls.js` | Automatic wall avoidance can silently change the meaning of forward. Manual look must take priority. |
| What persists? | `src/progress.js`, `combos.js`, `main.js` | Journal key `hummer.campus.v1` includes a physical-coordinate migration. Apply it once. Saves are tied to the browser origin. |
| What does a player see? | `index.html`, `main.js`, `menus.js`, `hud.js`, `score-hud.js`, `journal.js` | Unsolicited tips and invisible move labels both create friction. Test the first minute without a populated save. |
| What is optional? | `vite.config.js`, `src/solo.js`, `sharing.js`, `visitors.js`, `walk.js`, `server/` | The private prototype places the local Hummer beside anonymous visitors with other coats. It must stay out of the solo bundle. |

## How to recognise the campus

The most useful playtest is a detour someone chooses. Watch a visitor decide where to go before explaining the references. The [campus audit](design/CAMPUS-AUDIT.md) records the student accounts and the places we condensed.

- At the Dhaba the seats, gestures and scoring share the same table placement. `src/props.js` places the cups and stool. `src/dhaba.js` owns the two people and which one heard Hummer. A meow followed by a sit earns **Chai for three** if the same person is still engaged. The motion and score are separate.
- The shelf outside the HDFC Library is the required climb. Going inside is optional. `src/rooms/library.js` builds five open books. The three readers' hands stay above the desk while they move apart. The score test uses the books' local axes and actual surface height. A nap below the desk cannot earn **Living bookmark**.
- `src/combos.js` issues the receipt in the same frame as the last move. When testing a new discovery, verify that `src/score-hud.js` displays its name. An assertion on the wallet alone missed this fault.
- `src/journal.js` resolves touch ambiguity only on the butterfly map. Mouse clicks, keyboard focus and completed markers have separate regression cases. The thumb-friendly list reuses the existing destination records.
- The six friends linger at sunset until the player leaves. The player can keep the scene, save a group picture, read the best line or return to roaming.

## Character evidence

The most reliable identity cues are a lean adult under a loose white coat, a dark divided forehead with a white blaze, wide-set almond eyes, a pink dimensional nose, asymmetric tabby marks, a marked foreleg and a heavy, dark-tipped ringed plume. Avoid kitten eye proportions, a fixed smile, thickening the torso to simulate hair, and an identically sweeping tail in every state.

| Owner footage, in order supplied | Useful observation | Limit |
| --- | --- | --- |
| 1 · blanket | Alternating loads, head lift and shoulder action | The bedding hides contact depth. |
| 2 · window | A quiet tail hanging below the support | The tail tip and paw line are partly hidden. |
| 3 · tunnel | Attention changes while the white cat crouches | Another cat is present. Do not mix their tracks. |
| 4 · sofa | Two flank pulls, one forepaw plants before the other, a small mouth opening on recovery | The camera moves. Stabilize against the support. |
| 5 · play, 34–38 s | The tip sweeps under a nearly still rump, the chest drops, the root lifts and the tip curls late | A single camera constrains projected timing and shape. Depth needs a rig assumption. |
| 6 · standing then sitting, 55–70 s | Belly clearance and shoulder markings, then a head turn while seated | Hair changes the visible silhouette. Keep the planted leg geometry stable. |
| 7 · corridor | A short turning stride seen from above | The end of the turn leaves frame. |

Compare the profile, front, back and head against the owner’s turnaround, plus a matching photograph. Use blinded variants and held-out frames where available. An embedding similarity score can reward a matching background or pose. Record it separately from facial landmarks, contact error, gameplay readability and the owner’s opinion. Do not label a projected curve as 3D motion capture.

## How motion was checked

Two small curve fits are reproducible with Python 3 and NumPy. Run `python3 model/fit-sit.py` and `python3 model/fit-side-wash.py` without arguments. The data are annotations in working-image coordinates. Use `--write` only to intentionally regenerate a curve table and inspect its diff.

- **Sit.** Of 64 annotated frames, 51 set the curves and 13 were withheld. Mean absolute tip error on visible withheld samples in the 264 × 248 crop was 3.76 px horizontally and 1.70 px vertically. Peak residual was 17.13 px. The plume starts to lift before the hips drop, then turns back toward the paws. The active sit skips the opening wait.
- **Side wash.** Most channels have 192 training and 48 held-out samples. Tongue and lid visibility reduce those counts. The shoulder brace, side pulls and moment of recovery are timed separately. The longer sequence follows the seated washes during idle.
- Both checks interpolate within the same clips. They say little about an unseen movement, joint depth or the quality of a new camera angle. Use `tests/sit.mjs`, `tests/side-wash.mjs` and `tests/side-wash-rig.mjs` to check how the browser rig responds to interruptions.
- In a blind look at the portrait passes, the preferred version kept an adult eye shape and avoided a dark band around the whole foreleg. An image metric favoured a version with an inaccurate cuff. Its score was useful for spotting changes, while the actual marking and eye silhouette decided the revision.

## Rebuilding and boundaries

The optional `sh model/build.sh` uses the [frozen authoring bind](model/authoring-bind.json) and stages a validated coat and atlas under `model/build/`. Set `BLENDER` to a local executable if needed. Only `sh model/build.sh --install` replaces the browser assets. See [the production guide](design/PRODUCTION.md#hummers-coat) for the recipe and checks. The owner-approved illustrated study is a working art input. Keep private photographs and source videos outside the shipped build.

The university inspired the setting. South Campus landmarks, building forms and distances were checked against public references. The north campus is outside this map. The AC 02 shortcut, activity details, interiors and the reading shelf are interpretations. The game carries no institutional endorsement. [Campus evidence](design/CAMPUS-AUDIT.md) distinguishes measured distances from art direction.

The private network work has a consent boundary, temporary room assignment and a solo fallback. A local build can test it later. The current launch candidate concentrates on the complete single-player route. Nothing in this history authorizes public release.

## One model for two players · 27 December

The first fit made the ears edge-on, narrowed the white blaze, left a pale straight muzzle and attached a dark patch to the wrong part of the moving shoulder. A second pass compared photographs at matched pupil spacing, both walking profiles and overhead views. The bind now carries the body markings, feet and wrist. The eyes, inner ears, nose, ruff and loose tail hairs have their own contact or deformation checks. A paired capture exposed a floating tongue for a few frames. A paw reach test alone had missed it. The regression now samples attachment at the moving lip.

Use the shared source definition for shape and animation changes. The Unity exporter samples the browser character and preserves local transforms. A separate decoder samples the skinned results. The two renderers still need visual review under their own light, especially the nose, the eyelid line, the neck and the transition into the tail. Personal photos, recordings and review overlays stay outside the repository.
