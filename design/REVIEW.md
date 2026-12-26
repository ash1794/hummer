# Release review · Hummer on Campus

**The target is one complete solo adventure**, from a fresh, signed-out visit on a phone to a sunset with five friends. The code checkpoint, the candidate artifact and the public service have separate verdicts. A pass in one column never fills the other two.

## Review protocol

1. Freeze an identified candidate. Record source commit, clean or dirty state, the exact files in the static build and their SHA-256 values. Serve an unchanged copy over loopback. Keep helper scripts and private footage outside the root. If the files change, invalidate the affected proofs and the final playthrough.
2. Run three independent reviews. Give each reviewer the same anonymous build and no other reviewer's score. The adversarial reviewer tries to break the critical path. The verification reviewer rejects unmeasured claims. The design reviewer challenges whether the premise, controls and priorities are right for a first-time player. Each returns an observed issue, reproduction or evidence, impact and a specific fix or an explicit pass. Do not average their opinions.
3. Cross two axes. On the first axis follow **entry → greeting → crossing → catch → invitation → ending → return**. On the second axis vary player state, input and environment. Test the intersections most likely to fail. Preserve a minimal replay or screenshot at each failure and a matching successful rerun.
4. Use paired runs. A control shows the intended route. Its counterexample changes one assumption, such as a paused tab, absent storage, a missing relay, an unanticipated approach or a phone-sized display. A required step must remain reachable without hidden developer controls. A single reproducible critical failure overrides any quality score.
5. After repair, rerun the failing pair, adjacent mechanics and the full finish on a frozen replacement. Verify the served bytes against the manifest. Any serious new failure reopens the affected gate. A missing device or authorization leaves a gate open. Only explicit owner approval authorizes release.

## Counterexamples to run

| Assumption to break | Experiment | Failure condition |
| --- | --- | --- |
| The previous player always has a compatible save | Restore a legacy coordinate save inside the new ledge, a post-catch save, and a completed game | Trapped player, skipped catch, lost invitation, scaled twice or repeated completed goal |
| Every browser grants storage | Throw on access, corrupt the journal and block writes in separate contexts | Cannot play, crash, or claim progress is safely saved when it failed |
| The player understands hanging | Tap, hold, reverse into a miss and retry on touch and keyboard from both sides | Unclimbable shelf, invitation from below or hanging indefinitely without a visible way out |
| A relay or third-party asset host will answer | Start with old sharing consent and block all nonlocal traffic | WebSocket attempt, leaked consent UI or broken solo game |
| A portrait viewport is equivalent to a desktop | Complete a fresh route with real touch input in a narrow emulated browser, then try a physical handset | Overlap, inaccessible input or an unverified phone-performance claim |
| The intended path is the only path | Approach from the reported alley, manually rotate by a wall, detour through a room and resume | Camera enters geometry, waypoint goes through a solid, progress becomes unreachable |
| Every frame is timely | Test multiple frame rates, interruption, hidden tab and restored input with reduced motion | Paw teleport, stuck controls, falling through a ledge or involuntary camera swing |
| A successful local build implies a valid public page | Compare exact artifact assets, card, anonymous HTTPS and device checks | Stale files, HTTP error, missing asset, private material, redirect to a login or a build mismatch |

## Decision record

- **Stop** for data exposure, a crash, a blocked required goal, a broken save migration, a failed HTTPS check or missing permission. Never treat a submission deadline as permission.
- **Repair before freeze** for misleading first instructions, an avoidable camera jump, an inaccessible control or the wrong creator credit.
- **Record for later** for optional content, art experiments beyond the bounded identity pass and the shared-walk prototype.
- **Unknown** remains unknown. A browser emulating a phone can establish layout and interactions. Device thermals, touch feel and real GPU performance require the handset.

## Private review on 26 December

Three independent agent reviewers played the same anonymous local build of `2e5e620`. Each was given a distinct brief. Each worked without the other reviewers’ scores or the developer controls. These are observations about one build. No Ashoka alum or student has judged the result for this review.

| Review | Observed | Response |
| --- | --- | --- |
| Break the critical path · 8/10 | Completed an out-of-order run including reloads and a library detour. At 320 px, tapping the edge of Butterflies could toggle Free roam. | Changed the narrow control layout. The replacement has a test for the overlap and four edge taps. |
| Demand evidence · 8.5/10 | All 195 observed requests across five contexts were local. A cold launch after disconnecting at the title required a retry. Idle poses could hide the current destination. Tight groups of butterflies were hard to pick. | Keep the initial connection requirement explicit. Dock the tracker while resting and offer a choice for an ambiguous tap. Align the first combo hints with Help. |
| Challenge the premise · 7/10 | Napping on a book and staying with the group after sunset felt personal. Generic greetings and fingers through the pages weakened the illusion. | Fit the three readers’ hands to the desks. Give them a response to a cat on the page. Distinguish the two students at chai from a passer-by. |

Both original complete routes stopped after the library nap when the next marker disappeared. The old build also failed when a touch player switched modes before the next frame. The failed runs are preserved locally in `checks/gate-2e5e620/failure/`. Those blockers outweighed every score.

### Replacement build

The candidate is `3d53a1909effc158648d342abcaffc9d96dde65f`. No tracked source changes were pending at build time. The separate untracked deployment ignore file was left alone. The local manifest is `checks/freeze-3d53a19.sha256`. Its SHA-256 is `776f723b822381fabcdc8ebb186141af5eb3918c3e5964eebb5c699c98317b5e`. All 32 HTTP responses matched their expected bytes. An independent production rebuild matched the directory exactly. Total size was 13,238,126 bytes. The largest JavaScript file was about 830 kB before compression.

| Assumption challenged | Result |
| --- | --- |
| Saved data are always usable | Tested coordinate migration and restored arrivals at the shelf, landing, completed play and free roam. All 15 storage cases passed, including denied reads, rejected writes, corrupt saves and a quota failure at the ending. |
| Everyone understands the ledge | The catch study covered 2,336 approach cases. Separate movement checks include a miss, hanging, dropping and release. The browser exercised taps, a hold and release, a retry, a rejected ground nap and the next marker. |
| All services respond | Signed-out solo sessions made 61 desktop and 32 touch requests, all local, with zero sockets. After loading, a disconnection still allowed play and a local photograph. A cold first load needs access to the host. |
| Touch behaves like a smaller desktop | Chrome 159 on the Mac completed a 320 × 568 emulated touch run and a 1366 × 768 keyboard run, using the visible controls without developer placement. Both reloaded at two friends, finished all five, took the sunset nap and continued in free roam. Actual phone hardware remains untested. |
| Everyone takes the intended route | The traversal check covered 152 crossings and 41 guided routes. The browser entered and exited all six playable interiors. The Dhaba and book studies used controlled starting positions and real keyboard or touch actions. |
| A quiet tab or slow frame cannot matter | Checked the rest camera, interrupted movement, turns, alley exits, the 30-second share cue, tab visibility, reduced motion, and cancellation. Both image sizes were exported locally. The native share sheet was simulated. |
| A person always returns to the same group | Separate prototype tests filled a room and disconnected a player. One test wrongly required a particular random destination. The test-only correction in `d6012ab` checked both legal assignments across four passing runs, including consent withdrawal, signal loss and local recovery. Multiplayer remains outside the package. |
| A local pass means a public pass | At 16:31 UTC on 26 December a signed-out GET to the intended site and another to its postcard both returned HTTP 525. No server settings were changed. Publication, device verification and contest entry remain open. |

The saved release suite passed all ten commands, including both full routes. The separate 18 movement, camera, traversal and logic checks passed. The three touch layouts selected every butterfly at its centre, 90 out of 90 trials. Another 40 narrow layouts and four edge taps resolved the previous overlap. The sunset view, saved group photo and return path passed in 14 layouts.

The 7,679,312-byte private ZIP at `checks/distribution/hummer-on-campus-3d53a19.zip` has its index at the root. We read back all 32 members, compared them with the file manifest and checked the ZIP’s own SHA-256, `ed53905fdcdcca2d5de833d2e2187cb1ec07927ef29553727c4f364158b4e682`.

### Simulation and image repeatability

The controlled study runs 820 fixed 60 Hz steps with seed 1701 and captures ten 1600 × 900 frames. Hummer starts on the lawn, turns, meows and sits. At tick 424 the study places him at the library approach. A held jump, catch, release and nap follow. This is separate from the unassisted, continuous browser routes.

- **Native Metal rendering.** In three paired comparisons the counts of differing pixels were 34, 0 and 65,337 out of 14.4 million. The largest channel delta was 5 on a 0–255 scale. A substantial part of the last difference map followed the paving. Simulation ticks, bone matrices, scene matrices and draw counts matched. The hardware comparison is intermittently different and remains an exact test.
- **Isolate the 2D textures.** Requesting software 2D canvas drawing with hardware WebGL produced two exact pairs and a third with nine pixels differing by one level. The observations do not establish a single cause.
- **Fixed reference.** The optional `--reference` pass uses software 2D canvas drawing and SwiftShader for WebGL. Across the pilot and the committed harness, four fresh renderer processes produced identical first and second paints, poses and 820-step traces. This is a visual regression control. It says nothing about phone speed.

The review evidence, including temporary browser profiles’ output and the test logs, stays in the ignored `checks/` folder. See [Handover](../HANDOVER.md) for rerun commands and [Launch notes](LAUNCH.md) for a short, unprompted test of campus recognition.
