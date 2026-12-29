# Hummer on Campus · Handover

## Current goal · Unity Web

The [public home page](https://hummer.ash1794.me/) takes players to [Unity Web](https://hummer.ash1794.me/unity/). Keep the earlier Three.js build frozen and the film paused. The website release source is public. Third-party packages were unchanged in this release. The original recordings, account material and test captures stay local. See [distribution decisions](ops/UNITY-DISTRIBUTION.md) for the separate portal releases.

### Released · Unity 1.4.0 · 30 December 2026

[Scent trails](design/LEAF-ROUNDS.md) reached the website with the touch layout and hind leg corrections. Version 1.3 was a private test. Free roam shares a journal and wallet with Adventure. **Trails → Just roam** turns off the hunt. Late to class retains its own 45-second score. Leave Spark, the earlier game and separately hosted copies frozen.

Both blind comparisons preferred the new loop to 1.2. The desktop review covered an earlier build and flagged wayfinding, the door command and the timing of Toofan’s greeting. The phone review used single-pointer input in simulated portrait and landscape. It flagged labels, target overlap and room for fingers. The release includes changes after both reviews. The comparisons are observations from two runs. They do not establish retention or physical device performance.

**Check the player.** Follow [Unity verification](Unity/Web/README.md#verification) and the [route tests](design/LEAF-ROUNDS.md). Start with a 1.2 save and a clean profile. Keep short taps, simultaneous steering and jumping, both rotations and scorecard downloads in scope. For low rests, use [the balance replay](model/unity/balance/README.md) and examine the whole settle and rise from both behind and beside Hummer. Check upright Sit separately. The fitted surface follows the folded leg during Sphinx and Nap. Hidden joint positions are estimates.

**Local evidence.** Under ignored `checks/rounds/`, keep `site-l`, `pack-l.json`, `editor-l.log`, `site-l.log`, `native-l.log`, `full-six-4.log`, `phone-7.log` and `upgrade-4.log`. The six-patch walk finished a second outing after a paid return. The touch walk marked three, napped and woke at a chosen patch. The same-origin upgrade retained an invitation, coins and position. The private pose comparison, reviewer transcripts and device evidence stay off GitHub.

**Open questions.** A future untutored player should find a second route, explain the wake price and decide for themselves how long to keep playing without points. A physical phone still needs a complete session on this release. The earlier USB check reached startup and idle only.

### Released · Unity 1.2 model · 29 December 2026

The owner approved release of the latest complete Hummer while deferring more art changes. Expression 17 shipped with the fitted bandana and compact groom. The published source and reusable character workflow are on origin/main. Private inputs, renders and review captures stay outside Git. The website release tag identifies the player build before the workflow was synced. See the release and recovery table below.

| Recovery anchor | Scope |
| --- | --- |
| `ad573fe` | Earlier isolated Unity comparison in `checks/model-player/local14/image05`. Expression 16, earlier solver and a sampled coat. The old local rig is labelled live in those images. |
| `30acccc` | Combined source for expression 17, runtime controls, seated support shift, solver v5, coat, whiskers and resource assembly. |
| `1743838` | [Delivery and recovery](.agents/skills/character-sculpt/references/delivery.md) and [rebuild instructions](model/unity/README.md). |
| `checks/model-player/packet17` | Seven runtime resources and one separate editor fixture. SHA-256 of `manifest.json` is `5f0d3f5616d0ef5a5b80756431cf97fa4e158a1c3cb583bb2c7459f7967facdf`. Keep the local inputs and ignored evidence. |

**Verified offline.** The reference fit covered 9,087 ticks. The compiled
target and solver covered 12,536 ticks including 3,449 additional samples.
The separate withheld-clip run covered 2,837 ticks. Both runs reported zero
discrete geometry failures. The v3 wake-up fault at tick 920 was absent in
v5. The exported body and coat reproduced byte for byte. The full source
coat sweep retained 57,983 locks. These results concern different parts of
the pipeline. They do not certify the combined character in a player.

**Deferred art.** Neon reviewed all twelve blinded images and preferred
17 over 14e for eyes, mouth and nose. It requested revision of 17 and
discarded 14e. No art sign-off. Keep `checks/hummer-clay/lab/review/hidden18`
and `checks/hummer-clay/lab/face17` local. The folder named face18 is an
interrupted experiment and is excluded from the checkpoint. Do not restart
it by default. An additional likeness pass would address the lid angle,
mouth crease, philtrum and highlights. See [the original form and play
review policy](.agents/skills/character-sculpt/references/hummer.md).

**If revisiting the source packet.** Verify the manifest and saved files without opening Unity.

```sh
P=checks/fit-env/bin/python
PACKET=checks/model-player/packet17
PYTHONPATH=model/unity "$P" -B -c 'import assemble,sys,pathlib; p=pathlib.Path(sys.argv[1]); print(assemble.digest(p/"manifest.json"),len(assemble.verify(p)))' "$PACKET"
```

**Release evidence.** See `checks/model-player/release17/studio04/` for the fitted Unity comparison and `checks/release-120/` for the staged and published Web player checks. The editor comparison stays isolated. The release uses the seven runtime files from packet17. Eyelids, mouth and nose polish remain deferred.

The owner added [GameHunt](https://gamehunt.lol/g/hummer-on-campus-b13a) after the website release. It embeds the live Unity site. See the [distribution notes](ops/UNITY-DISTRIBUTION.md#gamehunt) for the signed-out checks and Plausible source filter.

### Website recovery

**Unity Web 1.4.0 is live.** [The player source](https://github.com/ash1794/hummer/commit/9d1958aa36b6ff67eb8b0c3bf4b81de5413a517e) includes the new rounds and the fitted Hummer. Keep Spark frozen. Read [AGENTS.md](AGENTS.md) and the [resource index](RESOURCE_INDEX.md) before editing. Start from the published `main` in a clean checkout. Keep the comparison builds intact and use a fresh package directory for the next candidate.

| Which build | Player source | Exact build ID | Local site under `checks/` |
| --- | --- | --- | --- |
| 1.0.0 · retained rollback | `ac8b2f4` | `a482242f9b501a645aa60c69` | `second-look/site19` |
| 1.1.0 · blind comparison, frozen | `e75243c` | `118ea4ed13557ae984ae3de5` | `second-photo/site-i` |
| 1.1.0 · retained rollback | `facfd17` | `d24b3a164d6a648a276f2636` | `second-photo/site-j` |
| 1.2.0 · immediate rollback | `5cecc89` | `30c502676ab665b089ee6d3e` | `release-120/site-A` |
| **1.4.0 · live website** | `9d1958a` | `2ae381ea1d245f7f051818e4` | `rounds/site-l` |

The tag `web/2ae381ea1d245f7f051818e4` points to the player source. The package SHA-256 is `2ae381ea1d245f7f051818e40339338564b2758fc30749f1fa5dca1cbd919589`. For rollback, check the active ID and both file manifests. Restore the entire pointer to 1.2.0, keep both sets of immutable files, then verify the site against `release-120/site-A`. That source is tagged `web/30c502676ab665b089ee6d3e`, package SHA-256 `30c502676ab665b089ee6d3e3f75caa5b62374be8233210d3995c76a51ffc7d8`. Preserve a copy of the newer save when testing older code. The 1.2 player predates scent progress.

Under `checks/release-120/`, see `editor12b.log` for the editor and 10,000 rounds, `save-proof/` for the 1.1 → 1.2 → 1.1 score check, and `verify-live.log` for three redirects and 20 responses. The live Chrome desktop, touch and WebKit runs in `source/checks/engine/live12-*/` all saved photos without reported errors. WebKit used the existing Playwright browser cache. Physical phone frame pacing remains unverified. A 12 Mbps Chrome simulation took 43.3 seconds cold and 1.0 second on return with all four Unity files cached.

### Parked idea · Hummer knows the campus by smell

Version 1.4 explores familiarity through scent marks and revisits. The wider idea of gradually revealing the map as Hummer gains confidence remains open for discussion.

A scent catches Hummer’s attention. He follows it into unfamiliar ground, investigates and leaves a scent mark of his own. On a return visit he recognises the place. As he learns his way around, he moves with more confidence. The reward for exploring is watching a hesitant cat come to feel at home.

Unexplored areas could look darker and become clearer as Hummer learns them. He might start with one familiar patch of campus. Both ideas are open. Before building, decide where familiarity should be visible (the world, the map, or both), what changes in Hummer’s behaviour, whether marking and familiarity mean different things, and whether any area starts unlocked. Keep access rules undecided. The first design question is what would make a player follow a smell and want to return.

### Earlier website release · 1.1.0 · 29 December 2026 IST

The website switched from `a482242f9b501a645aa60c69` to `d24b3a164d6a648a276f2636`. Both packages passed all 25 server-side file checks. The previous release and its immutable files remain available for old tabs or rollback. If a live regression requires reverting, confirm the current ID, verify the previous manifest, restore the previous website pointer and run the public checks against `checks/second-look/site19`. Avoid mixing individual player files across releases.

- Under `checks/second-photo/release-d24b3a/`, compare `before.html` and `live.html` to the [release history](CHANGELOG.md). The public home page, X and LinkedIn crawler requests returned the 1.1.0 page. The old loader remained reachable. The public verifier checked three redirects and 20 responses on a successful repeat, including the four player files in both compressed and uncompressed form. Some downloads on both releases exceeded the verifier’s 60-second timeout. The repeat with timing logs is in `long-verify.log`. Preserve these observations when measuring startup.
- In a single fresh Chrome profile on loopback the old game earned 2/8 and muted sound. After loading 1.1.0 and again after returning to 1.0.0, Pause showed Best 2 and the title offered Unmute. See `save-proof/` and `upgrade.log`. That run exercised the class record and one preference. It did not test every possible old save.
- Signed-out live play passed in desktop Chrome, Chrome with portrait touch emulation and WebKit with a phone viewport. All three exported a JPEG and reported zero browser errors. Chrome earned the first two photos and WebKit checked the opening photo. Analytics were disabled for these runs. WebKit had a slow reload. Screen captures and results are under `checks/engine/release-d24b3a-{desktop,touch,webkit}/`. This leaves physical handset performance open.
- To recheck a release, save a fresh response and run `node ops/web-history.mjs --published <saved-page>` followed by `node tests/unity-published.mjs https://hummer.ash1794.me checks/second-photo/site-j`. These checks do not record a visit. The underlying host may change after this entry.

**On this Mac**, run `"checks/ears/Play Hummer.command"` to open the latest local game on a fresh loopback port. Keep its window open. Prefix it with `HUMMER_CHECK=1` for a startup check without opening Chrome. The older launcher in `checks/second-photo/` plays the frozen comparison. The media, launchers and results in `checks/` are ignored. A fresh clone of the updated `main` includes the release source. Start with [Run Unity locally](README.md#run-unity-locally) to regenerate ignored assets, then [package into a new directory](Unity/Web/README.md). Record the resulting build ID.

**Next decision.** Watch five first-time players through the bell using the [recall protocol](design/PHOTO-RECALL.md). Let each decide whether to replay. Check whether they see the earned Lounge portrait and know when a late Stretch counted. Only compare an ending that brings back the earned picture if people value it but miss it during play. Check a physical phone, including speaker audibility, a muted run, portrait controls and frame pacing. Neither hardware results nor human retention are in hand.

### What is finished

- Two independent blind comparisons are complete. The browser pass preferred the website but missed the new opening and heard neither tab. The matched recordings favoured the preview and elicited the deadpan look and shutter without a hint. The third session played the follow-up twice, scored 4/8 twice and chose Scorecard before replaying. [Read the observations and limits](design/PHOTO-RECALL.md#what-the-blind-reviews-established). All three sessions were with Neon. Keep the human rows empty until people play.
- In Free roam, walk up to Chai and stand still. She can greet Hummer after a short wait. Try a fresh approach and meow first. In Adventure she can answer and join. A reply is audible separately from an invitation. Interrupt a wash, kick the ball with Nimbu, miss a ledge and take a photo. Listen for the real action and for silence when a reward was not earned. See the [build diary](CHANGELOG.md) and [reasoning behind these choices](ARCHAEOLOGY.md).
- Neon suspected a reused end photo. A same-tab portrait replay with two different 4/8 groups produced different students and two shutters each. Compare `checks/ears/replay/0-end.png` with `1-end.png`. Treat late-pose uncertainty and the expectation of a score breakdown as open observations.

### Proof and recovery

Run only the affected checks from the game root. The [verification guide](Unity/Web/README.md#verification) lists dependencies. On this Mac run `export PLAYWRIGHT_BROWSERS_PATH="$PWD/checks/cross-engine/browsers"` for WebKit.

| Check | Last result | Evidence under `checks/` |
| --- | --- | --- |
| `node Unity/cli.mjs check` | 451 Adventure assertions and 256 student combinations passed | `engine/unity-check-1798486914394-66919.log` |
| `sh Unity/Assets/Hummer/Movement/Tests~/rounds.sh 10000` | 32 × 5 paired choices and 10,000 rounds, zero failed checks. Some strategies deliberately lose. | `engine/rounds/second-choice.tsv`, `second-photo/sweep-final-j.log` |
| Native review, 1280×800 and 430×932 | Both completed Adventure and 8/8 in class with zero reported errors. One guide reply and four ball contacts each. | `second-photo/review-j.j93Vst/run.log`, `second-photo/review-j-compact.n0DuDc/run.log` |
| `npm run test:unity -- --site checks/second-photo/site-j` | 13 passed, including Chrome, emulated portrait touch, WebKit, stats and delivery | `engine/review-aq2ZdO/result.json`, `second-photo/pack-j.log` |
| `npm run test:staged` on the staged game changes | 75 passed and 19/19 broken examples caught | `studio/staged-1633404-aPN2hY/index.html` |

Local evidence in `checks/ears/` includes the three sessions in `first-impressions.txt`, `clips-impressions.txt` and `player-impressions.txt`. Compare `control/desktop-manual/desktop-manual.mp4` and `frozen/desktop-manual/desktop-manual.mp4` at matched volume. The old audio traces under `baseline/` fail the two-voice check. The new ones under `tested-j/` pass. `Chai-replies.wav` is an excerpt from the Free roam capture. Keep all raw evidence local.

**Earlier offline recovery exercise.** For current work use `main`. A source-only checkpoint is in `checks/ears/Hummer-1.1.0-d24b3a.bundle` on the development Mac. It contains the pre-release handover at `fe7a758`, the gameplay source and both preview tags. It depends on the history through `ee24d72`. It has no player export, personal media, playtest logs or uncommitted work. On a clean checkout that includes that base, set `BUNDLE` to the absolute path of the saved file. Use a new recovery branch to avoid disturbing other work.

```sh
git bundle verify "$BUNDLE"
git fetch --no-tags "$BUNDLE" refs/heads/play/first-eight:refs/heads/recovered/first-eight 'refs/tags/preview/*:refs/tags/preview/*'
git switch recovered/first-eight
git log -3 --oneline
```

### Earlier 1.1.0 comparison build · 29 December 2026 IST

The [build diary](CHANGELOG.md) keeps public website history separate from development. Source `e75243c` on `play/first-eight` produced local candidate `118ea4ed13557ae984ae3de5`. Its full package SHA-256 is `118ea4ed13557ae984ae3de5d60a52f93ca27435bed73f5e113d8d868a40cffc`. At the time of this comparison the public response was `a482242f9b501a645aa60c69` on version `1.0.0`. No site, portal or public source was updated for this preview. Spark stays frozen. Keep the owner’s references and raw footage local.

The first earned landing allows Hummer to sit, hear the phone, turn an ear and give the lens a look. Leave before the shutter and no credit is granted. The second shot is a decision. Press R, use X on the prompt or tap Lounge to see his tucked paws. The student moves aside and the live print freezes at the shutter. The camera stays behind Hummer. Recovering from a wrong Sit needs no extra jump. A later sprint and long jump can still earn a flying picture. The class bell marks time running out, a purr marks all eight, and the path, grass and water have separate sounds.

Use `checks/second-photo/Play Hummer.command` to serve the frozen local package in `site-i`. Its Mac review in `review-i.1yaMlA` scored eight and reported zero errors. The round sweep in `sweep-h.log` tested 10,000 seeds under the same rules. The final tuning changed the small portrait texture and two effect mixes. The browser checks in `checks/engine/review-1FvTCw` passed 13 checks. Desktop Chrome, portrait Chrome touch and mobile WebKit are emulations or desktop runs. Real phone performance is open. The staged snapshot in `checks/studio/staged-b1287d8-GKu3op` passed 75 checks and detected 19 deliberately broken examples.

Under `checks/second-photo/`, compare the archived website run in `published-a482` to `after-i` with the same inputs. `endings-i` contains the full run, the zero-score timeout and the mute test. `retry-i` covers desktop and portrait. The automation finished all eight in 19.9 seconds in Chrome. This is a replay time, with no human speed or retention claim. The earlier Neon pass prompted the clearer second-pair staging and lower portrait. It did not evaluate the final mix.

The two comparison videos in `reel/Hummer-Build-Diary-01.zip` use the new gameplay audio, raised 8.5 dB for sharing. Keep the separate offline listening test at its recorded levels. `reel/Hummer-Listening-Test.html` compares matched clips from internal builds `ed2ea39ce4506de3e5bdc88a` and `118ea4ed13557ae984ae3de5`. Run the [unprompted recall and listening study](design/PHOTO-RECALL.md) before deciding on further changes. The listening controls, completion and local answer download were exercised on Chrome and WebKit. Human results are still open.

For future releases follow [recording a release](Unity/Web/README.md#recording-a-release). The six backfilled local `web/<build ID>` tags map the archived website pages to source commits. The preview has its own local tag. Use `node ops/web-history.mjs checks/second-photo/live-page.html` to check that archived page against history. Fetch a new response before promoting any future release.

### Earlier website release · 28 December 2026 · Engineering follow-up

The [website](https://hummer.ash1794.me/unity/) previously served `a482242f9b501a645aa60c69`. GitHub’s `main` fast-forwarded to `dca4d24`, bringing in all 23 commits from `engineering/early-checks`. The deployed package is the tested Unity Web player from `ac8b2f4`. The remaining commits through `dca4d24` changed tests, tooling and documentation only.

[Walk through all 55 findings](design/ENGINEERING-REVIEW.md) or use the [verification commands](Unity/Web/README.md#verification). The release includes the ten L1 fixes from Follow Chai and the subsequent Unity changes. All 30 L2 and 15 L3 responses are on `main`. Fourteen concerned the earlier player or offline tools. The public player remains single-player.

The staged suite ran 75 checks and detected all 19 older deliberately broken examples. The 26-step Unity run covered 47 resource omissions, all 256 class-photo combinations, seven flying-photo scenarios, a 114-recording movement comparison, 10,000 deterministic rounds, the two Mac layouts, six intentional Unity regressions, Web delivery and both portable formats. Both native runs completed Adventure with the ledge catch, save and sunset, scored 8/8 in class and checked six doors with and without a fade. A second Web rehearsal also checked that stale screenshots fail.

The local evidence is under ignored `checks/`. The interactive guide is in `second-look/cto/guide.html`, the staged run in `studio/staged-ac8b2f4-sfXWEm`, the combined rehearsal in `engine/review-zlRmcb` and the browser repeat in `engine/review-FKR07x`. The origin check in `second-look/release-a482/verify-live.log` matched 3 redirects and 20 responses to the frozen package in `second-look/site19`. The X and LinkedIn crawler checks received the new page and the previous build’s loader remained available. Desktop Chrome, touch-emulated Chrome and mobile WebKit emulation each ran the public build, scheduled audio and saved a nonblank JPEG. The two-thumb Chrome test earned the first class photo while steering. Keep `3393e089d5bf8bd2d5bf2229` available for rollback.

The remaining hardware check is to measure startup, two-thumb input, temperature and frame pacing on real phones. The local 12 Mbps retry returned a usable menu in about 33 seconds on a cold connection and about a second on a warm return. The compact Mac player and simulated Chrome and WebKit runs do not answer those hardware questions. Windows upscaling remains unverified. Source publication and website deployment are separate decisions. The clean solo export audit covers only a 124-file projection of the older browser game, while the full source contains public credits, payment markers, Git metadata and synthetic test strings.

### Earlier website release · 28 December 2026 · Follow Chai

The [website](https://hummer.ash1794.me/unity/) previously served `3393e089d5bf8bd2d5bf2229` from source `fdcb3f9`. Hummer can chase and tag his friends, play with the ball and bring everyone back for sunset. Late to Class gives the player time to recover and captures the chosen pose. This release also includes the ten high-priority engineering corrections covering touch controls, rendering, memory, frame pacing, export inputs, source checks and credits.

The public URL, all eleven uncompressed responses, social crawler requests and the previous loader were checked after deployment. Chrome desktop and simulated Chrome and WebKit phones each opened the live game, played audio and exported a photo. No physical handset was used. The deterministic round checks include intentional losses and test the rules separately from rendering.

#### Earlier playtest checklist

The first playtest question is whether a newcomer follows Chai to a second friend without opening the map or needing instructions from us. The other is whether the picture in Late to Class matches the trick they thought they did.

- Start Adventure with a fresh save. Walk up to Chai, meow and try to tag the departing cat. Stop on the grass and check that Chai waits. Purr by Toofan at the Dhaba. Tap the next name or press X, run downhill, then pounce with Nimbu. A miss must leave the invitation open. Climb the library ledge for Footnote. Lounge with Miso by RH 2. Run back via the avenue and check that Miso joins you. All five should arrive on the rug before the nap starts. Free roam must still allow detours without sending invitations.
- Start Late to Class and hold forward across a shutter. Try a sit immediately after releasing Jump. Both students should take the photo, then Hummer should move on. A flying shot requires a clean jump through the frame and a landing. Check that the print shows the player’s pose and outfit. The 45-second round leaves room for recovery.
- Run `node Unity/sync.mjs`, then `node Unity/cli.mjs check` and `node Unity/Export/campus.test.mjs Unity/Assets/Hummer`. Use the [native review player](Unity/Assets/Hummer/Character/README.md) to check the first three approaches, five invitations, save, ending and photo timing. Run the [packaged player checks](Unity/Web/README.md) on the actual Unity Web output as well.
- Keep analytics and playtest recordings private. Compare the share of starts reaching 60 active seconds, visits reaching a second invitation, successful rounds and repeat attempts once the build has players. Separate loading failures and returning saves from fresh starts where possible. The current counts describe the previous build. Phone browser emulation still needs a handset check.

### Earlier preview image release · 28 December 2026

The [website](https://hummer.ash1794.me/) previously used `352e65358c4cd73ff7930ae4`. A dedicated JPEG now supplies [the link preview](https://hummer.ash1794.me/unity/build/352e65358c4cd73ff7930ae4/hummer-on-campus.jpg). LinkedIn Post Inspector rendered it on the root URL. The Twitterbot and browser checks returned the same JPEG. The [promo pack](https://hummer.ash1794.me/unity/build/f1ae56b3f25ba331c705cd6a/Hummer-on-Campus-Promos.zip) contains the link, landscape, Story and feed images plus two paintings without lettering. See [link previews](Unity/Web/README.md#link-previews).

The four Unity player files and three fonts matched the previous release byte for byte. The touch browser check passed with photo export. A physical Android check is still open. Portal builds remain separate.

### Previous analytics release · 27 December 2026

The previous release was `583405e8449b7e1752fe8903`. It added [website play counts](Unity/Web/README.md#website-play-counts) to the keyboard camera build. The tagged production check reached the first class photo. An isolated touch replay exercised all eight students, a challenge copy and a second start without sending test events. WebKit emulation on the live site confirmed a photo export with tracking disabled. The portal packages keep their own release schedule.

### Previous keyboard camera release

The previous build is `8d048c567fc39128a1328919`. The site retains `62965644f55c76bdaa40443b` from `7b1fe19` for rollback. The owner chose to ship without waiting for a 9.5 rating. The independent review scores describe a previous cut. Later fixes changed Hummer’s sit, pose reach and camera response.

- In Adventure and Free roam, a held diagonal steers the camera after 150 ms. A held sidestep takes 380 ms. Keep the travel vector fixed as the view catches up, or the player will run in circles. Taps, backing up, touch and the class lane keep their framing. Manual orbit or X has priority. The Unity review measured four holds with at most 1.47 degrees of turn per tick. Chrome replayed both diagonals, a side turn and manual aim on the public build.

- After the switch, all ten decoded public files matched the staged SHA-256 hashes. Signed-out desktop Chrome, touch-emulated Chrome and WebKit saved JPEGs. The [challenge](https://hummer.ash1794.me/#late=8-184) kept its target through the redirect. Scripted touch input returned 8/8 in 18.4 seconds and copied the same challenge. This time belongs to a test, never to a human.
- The isolated Unity run saved the five invitations and sunset after a ledge catch. Twelve door checks passed across 5,808 camera samples. The offline round sweep exercises game rules without a renderer. Keep those results distinct from browser play.
- Open checks include the physical Android replay below. Repeat the library reader interaction, tracking against a tight corner, visibility of the ground shadow on bright paving and the B and X prompts with a new player. Do not infer a device result or an endorsement from a desktop test.

### Next release procedure

1. Work in the Unity project. Check the commit and local changes. Regenerate only changed inputs with `node Unity/sync.mjs`. Run `node Unity/cli.mjs check`, the offline round sweep and the isolated player review. Include the real first minute, entrances, sightlines, posture, the five invitations, sunset and both ways of finishing the timed round.
2. Make a clean Unity Web export and a new immutable package. Rehearse the exact bytes. Follow [the web checks](Unity/Web/README.md) for Chrome, embedded HTML5, touch WebKit, export, share, save and motion. Record the ID. An earlier preview can have the same title but different rules.
3. Keep real phone evidence separate. Replay the owner's Android case with a thumb held to the left, walk to Chai, say hello, charge and release a jump, finish the round, then resume from a backgrounded browser. Check heat and frame pacing after several minutes. The last physical report predates these changes.
4. After sign-off, switch only the approved Unity version on the existing site, keep the rollback build and exercise the public player signed out. Test the non-payment and opt-in Indian settings separately. Never switch back to the frozen game without the owner's decision.
5. Follow [distribution decisions](ops/UNITY-DISTRIBUTION.md) for the two portable formats. An archive that fits is only a technical candidate. The owner approved free listings on itch.io and Unity Play and a non-exclusive CrazyGames Basic Launch submission after website sign-off. Leave advertising, payouts and tips off. Pause for any login, identity check, new contract or charge. Astra Games is also approved, with selected prompts and the source link. Other channels and social posts need a separate decision.

### Previous paired build checks

The old browser edition and Unity shared the authored campus and cat and had separate local saves. Only Unity is promoted now. Keep old static assets available for existing tabs. Reviving the earlier edition needs the owner's decision.

The route covers the timed photo round, all five invitations through sunset, resumed free roam and each of the six rooms. Keep these regression checks for Unity.

- Start behind Hummer with Chai ahead. Move along the paw trail around the AC 02 and Mess piers. Turn the lens beside AC 04. Watch the wall edges and the landing shadow, including a held jump.
- Press B near each threshold, including during automatic entry. Verify a real interior frame before awarding a first visit. Leave and return. Check the upstairs reader, lecturer and diner reactions on repeat inputs.
- Finish two chains of at least two moves. Check the Pause and card count after a reload. Old records retain known moves. Equip Sky again after Brick. Retake a photograph before saving.
- Review the eight student arrivals, shutter timing, timeout, retry, pause, sound and reduced-motion settings. Preserve a fixed lens on poses. Use the action cue for every pair.
- Use `node production/campus-views.mjs candidate` for the reproducible 109 camera marks, including returns and service elevations. Our gate canopy details, rear window bays and cash machine design are original approximations. The [campus facilities page](https://www.ashoka.edu.in/campus-facilities/) is the location reference.
- Use `node Unity/sync.mjs`, `node Unity/cli.mjs check`, the isolated player review and `node Unity/cli.mjs web`. Package with [the Unity web guide](Unity/Web/README.md) and `Unity/Web/terms.txt`. Verify the compressed player in an actual browser. The Mac review player and emulated phone view cannot establish performance on a handset.

### Hummer model review

The dated notes below document earlier iterations. For the latest character start with [the resource index](RESOURCE_INDEX.md), the [Unity export checks](Unity/Assets/Hummer/Character/README.md) and the [identity targets](model/intended-character.json). Use the same camera, pupil spacing, age and coat settings for visual comparisons. Check the dark left wrist and hind sock from both sides. During a lick the tongue needs to stay connected at its base as well as touch the paw. Test the ear fringe while rolling and the tail on the floor in both directions. The authoring machine keeps the private camera fits and paired review frames under ignored `checks/director/`.

The browser build comes from a frozen commit. Generated Unity and Blender assets are separate local deliverables. A successful export checks consistency. Review actual player screenshots for colour and anatomy, and a sequence of frames for sliding and clipping.

**Done means a stranger on a phone can start the game, see Hummer’s face, find all five friends, catch and climb a ledge and finish the sunset catnap without a blocker.** The public check also requires a clean HTTPS load on an actual phone off the developer network.

## Historical browser workflow

1. Work in the folder containing this file and `package.json`. Check `git status -sb`, `git log -6 --oneline --decorate` and the diff before editing. Changes can coexist with the checkpoint. Never reset the tree to the checkpoint over somebody’s work.
2. Use a recent Node.js and npm. The reference machine uses Node 26.8.1, Chrome, WebGL 2 and an optional local Blender install. A fresh clone needs `npm ci`. The committed coat is playable without Blender. Avoid reinstalling dependencies under running servers.
3. Launch locally with `npm run dev -- --host 127.0.0.1 --port 5283 --strictPort`. Check existing listeners first. For a production preview use `npm run build`, then `npm run preview -- --host 127.0.0.1 --port 5275 --strictPort`. Use only the freshly built `dist/` as a candidate.
4. The review address is [localhost on 5274](http://127.0.0.1:5274/). That listener serves a separate snapshot in ignored `checks/preview-06/`. Start it with `npm run preview -- --outDir checks/preview-06 --host 127.0.0.1 --port 5274 --strictPort` only if the folder still exists. Local-only query shortcuts `?view=play` and `?view=meet` are available there. A new clone can instead preview `dist/` on that port and press Play. Keep the host and port for a returning player. Use a fresh browser context for new-game testing.
5. Read [Archaeology](ARCHAEOLOGY.md) for the rationale, [campus audit](design/CAMPUS-AUDIT.md) for accuracy and [production notes](design/PRODUCTION.md) for older measurements. Use the current tests and actual build over dated notes.

## Earlier browser checks

- The earlier solo candidate was `3d53a19`. The local static directory is `checks/freeze-3d53a19/`, with a sibling SHA-256 manifest. A second build from clean production settings matched byte for byte. The verified private ZIP is `checks/distribution/hummer-on-campus-3d53a19.zip`. Its adjacent checksum file uses the ZIP filename relative to that folder. The ZIP has 32 files and opens at `index.html` on a web server. The localhost shortcut on 5274 uses its assets plus a shortcut in the HTML. It kept the existing origin. It was tested with a fresh start, Meet Hummer and an isolated 3/5 save near AC 04. An already-open tab needs a reload.
- Use `dist/` from a fresh matching production build for distribution after approval. Keep the local shortcut on 5274 and the development directory private. Default Play is solo. The shared mode requires an explicit build choice and stays outside this package. `d6012ab` only fixed a test which assumed a particular random room.
- The opening shows Hummer’s face, then reveals the first moves near Chai. All moves remain accessible. Visit Toofan by the Dhaba and Nimbu by Sunken Field. A new player must reach Footnote on the outdoor library shelf. Miso waits near RH 2. At sunset, keep the six cats in view, take a group photograph, read the score or keep roaming. No timer limits the walk.
- For a shorter art check use the spare stool at the tea table, one of the open books inside the library and the slope at Sunken Field. The personal details and the shape of Hummer’s plume matter more here than another landmark. The round amphitheatre, north academic cluster and activity levels are still approximations. The [campus audit](design/CAMPUS-AUDIT.md) records sources and discrepancies.
- The film, local close-ups, captures and reports are private review material. See [launch notes](design/LAUNCH.md) for the cuts, an edited prompt history, a recognition test and publication boundaries. Only numerical annotations and fitted curves from the owner’s footage are needed for the motion checks.

## Hummer's model

- Start with [the Blender study](README.md#editable-movement-study) for late changes to the face, seated posture or groom. The browser and Unity players remain the tests for Hummer in play. Compare the same action, camera, coat setting and light before judging proportions.
- A coat bake writes the growth triangles into `model/build/coat-anchors.bin`. Rebuild with `sh model/build.sh` before measuring all roots with `node tests/coat-anchors.mjs --staged`. The fast check without that flag runs the former worst points on the installed skin.
- Use the walking footage for calm tail width. Check the rounded end beyond the last joint as well as the five stations in `tests/tail-silhouette.mjs`. Only the startle response lifts the full plume.
- Test a quiet rise and an interrupted turn separately. `tests/sit.mjs` measures the first hip movement and tip speed. `tests/walking-turn.mjs` checks pivot contact with scale set before creating the motor.

## Open checks

1. **Real handset.** A physical test of this cut is still outstanding. Keep local sessions on loopback. Chrome touch emulation completed a full run at 320 × 568. An actual mid-range phone still needs a first visit, real thumb reach, a ledge catch, tab background and resume, the finale, local save, native share cancellation and a repeat run when warm. Track sustained frame times, stalls, memory, heat and legibility in portrait and landscape. Record the exact device and build.
2. **Public origin.** The earlier HTTP 525 report was superseded by the verified Unity release. Recheck the actual public URL and package identity before a future switch. A passing localhost build says nothing about the deployed version.
3. **Recognition and permission.** No student or alum playtest has been conducted. The independent reviews found a promising personal scene and some generic stretches. Preserve that distinction. Before any post, submission or change of repository visibility, get Ash’s explicit decision and check the material that would become public. No contest eligibility is established here.

## Reproduce the frozen Three.js checks

The local logs for the 26 December browser candidate are in `checks/gate-3d53a19/`. Read [the decision record](design/REVIEW.md) before treating any earlier pass as current. Keep any failed image, trace and assertion along with the exact commit and input before changing the code. Run from the game root, with each server in a separate terminal. Use a different loopback port if one is occupied and pass that address to the scripts which accept it.

```sh
set -e
for suite in field-roll adventure camera-rest camera-reading camera-steering camera-benches camera-swimming campus-routes combos departure dhaba hummer-motion locomotion plume side-wash side-wash-rig sit toofan
do
  node "tests/$suite.mjs"
done
```

With a solo Vite development server on 5283, run the controlled studies. The camera scene tests manage their own local listener on 5296.

```sh
set -e
export URL=http://127.0.0.1:5283/
for suite in lighting required-catch player-perches player-journal progression campus-memories
do
  node "tests/$suite.mjs" "$URL"
done
node tests/camera-rest-scenes.mjs
node tests/camera-rest-scenes.mjs --phone
```

For the repeatability study, start a solo development server on 5282. In another terminal run `node tests/replay.mjs --diagnostics`. The two fresh Chrome processes should agree on every motion tick. For a separate fixed software renderer comparison run `node tests/replay.mjs --reference --diagnostics`. The optional `--cpu-canvas` flag alone changes how 2D textures are generated while keeping hardware WebGL. Inspect pixel and repaint differences separately. The test records both and keeps its exact comparison. Each configuration has a separate folder under `checks/`. Do not use the software run to estimate hardware performance.

With the production preview on 5275, run the player checks using a clean browser profile. They use real rendered controls. They never require the owner’s saved game.

```sh
set -e
export URL=http://127.0.0.1:5275/
node tests/release.mjs dist --url "$URL"
node tests/player.mjs "$URL" touch desktop
for suite in sunset storage-browser scorecard player-ui player-bandanas narrow-controls player-butterflies
do
  node "tests/$suite.mjs" "$URL"
done
```

For a separate private regression of shared walks use `node tests/rooms-relay.mjs` and `node tests/visitors-browser.mjs`. See [the protocol](server/README.md). These tests create their own loopback servers.

## Protect the work

- The source remote is public. Verify the intended branch, visibility and approval before any push. Keep ignored captures, originals, model work files, personal notes, authorization helpers, cookies, callbacks, environment files and raw chats off Git and out of the build. Review all outgoing commits as well as the working tree.
- The local workshop in `checks/workshop/` is a scratch copy. It is easy to overwrite newer gameplay there. Promote individual reviewed source files and any matching generated assets together. Re-run checks from the game root. Preserve a private copy of any fitted numeric motion curves and their scripts in tracked source when complete.
- Before pausing again, record the most recent good commit, the preview it serves, a failing case if any and the next executable test here. Avoid session IDs and local account paths. Only the user can clear the publication gate.
