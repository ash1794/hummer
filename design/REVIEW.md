# Release review · Hummer on Campus

**Target:** one complete solo adventure, from a fresh, signed-out visit on a phone to a sunset with five friends. The code checkpoint, the candidate artifact and the public service have separate verdicts. A pass in one column never fills the other two.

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
