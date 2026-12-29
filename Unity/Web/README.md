# Package the Unity web player

From the project root, set `MAIN_FREEZE` to the frozen Vite directory with the shared images, notices and fonts and `TERMS_FILE` to the UTF-8 player terms at `Unity/Web/terms.txt`. Choose a fresh output directory. Packaging uses Node built-ins and runs offline.

```sh
node Unity/Web/package.mjs \
  --build checks/engine/Web/Build \
  --main "$MAIN_FREEZE" \
  --terms "$TERMS_FILE" \
  --out checks/staged-site/unity
```

Keep Unity's generated `Web/index.html` beside the `Build` directory for its version check. The packager reads the product version from that file and ships the reviewed page in `Unity/Web`.

Use the uncompressed release export from `node Unity/cli.mjs web`. The build directory must contain exactly `Web.data`, `Web.wasm`, `Web.framework.js` and `Web.loader.js`. The packager checks the archive table, game markers, loader size information, WebAssembly module, symbol files and common local path strings. A warning counts known Unity IL2CPP diagnostics that contain the public creator handle. The exported bytes stay intact. These checks cannot establish the provenance of compressed game assets. Use a reviewed build.

Keep the WebGL IL2CPP version in the supplied terms in sync with the build and the reviewed Unity player report. The packager copies those terms to `terms.txt` and includes the section starting at “Unity rendering package notices follow.” in `licenses.txt`.

The command prints JSON containing the game version, the full SHA-256 digest, a 24-character release ID and the public build path. The hash covers the four files, the three WOFF2 fonts, the social preview JPEG, the HTML template, the supplied terms and the generated licence notices. Renaming a source directory or changing a Vite filename suffix leaves the ID unchanged.

## Recording a release

[GAME_VERSION](../GAME_VERSION) sets the three-part player version for Mac, Windows and Web. The npm version belongs to the earlier browser package. The editor version pins the toolchain. Neither identifies a Unity game release.

1. When the player changes, update the game version and start the top section of [the changelog](../../CHANGELOG.md) with `## 1.1.0 · In development`, substituting the next version. Use a patch number for fixes and a minor number when play changes. Keep the current number when another candidate is built for the same release. A website-only image change has a new build ID.
2. Record what a player experienced, one decision we made and a way to reproduce the difference. Compare the last hosted cut and this one with the same input. Keep raw recordings, interviews, local paths and logs out of source. The package test checks the changelog, player label and exported page.
3. Before deployment, retain the source commit, package output and an exact copy of the verified package under ignored `checks/`. Keep the previous one available for rollback. Each distinct package has its own build ID.
4. After an approved deployment and successful origin verification, date the entry. Add the website build ID and source commit in the format used in the history. Run `node ops/web-history.mjs --published checks/live-page.html` against the saved public response. Keep portal updates separate. When tagging the corresponding commit use `web/<24-character build ID>`. Never infer a release from a successful local build.

## Verification

Use a current Node installation, `npm ci`, Python 3 and Chrome or a compatible Chromium with WebGL 2. Set `CHROME_CHANNEL` to an empty string to use Playwright’s bundled Chromium in the Unity browser checks. The site and compressed portal checks also need Playwright WebKit. Install the necessary browsers before testing offline.

From the project root, run the parts that cover the change. Flags can be combined. All tests write to ignored folders in `checks/`. The only command below that contacts the public website is the final origin verification.

```sh
npm run test:unity
npm run test:staged
node Unity/sync.mjs
npm run test:unity -- --editor --mutations
npm run test:unity -- --mac
npm run test:unity -- --site "$SITE" --portal "$PLAIN" --portal "$COMPRESSED"
```

- The first command runs source preflight, synthetic export failures, the WebGL probe, source privacy checks, the stats shell, the broken-origin fixture and both packagers without opening Unity. The staged command also checks the Git index in isolation. Include each intended source file in the index first.
- For `--editor`, sync assets and close the project in the matching Unity Editor. This pass checks imported data and the bundled C# compiler, compares the movement replay to the scene, runs Editor checks and exercises 10,000 seeded rounds. The shell checks require a POSIX environment. Use `UNITY_SCRIPTING` if the SDK is outside the expected Hub folders.
- `--mutations` tests an isolated copy of Unity. Eleven intentional logic changes must trigger their own named assertions. The clean project must pass before and after. A missing Editor licence, compile failure or timeout is a failed test. Each copy lives under `checks/` and is removed on exit.
- `--mac` builds and opens the private review player in two sizes. This exercises the two story endings, low and high quality, photo cancellation, memory lifetimes and touch layout. Keep the review player out of distribution.
- Set `SITE` to the parent of the packaged `unity/` folder with the icon and cover. Each optional `--portal` takes a portable export directory containing `distribution.json`. Their build IDs must agree. The tests use loopback servers and intercept external requests. Use `--tracker "$LOCAL_TRACKER"` with `--site` to exercise a previously saved tracker in place of the test double. The player checks measure the initial response, a failed bootstrap, retry, warm return, two-finger control, visible mode changes, audio across reloads and the actual JPEG download. Check the recorded images and test physical phones separately.
- The site check also runs `tests/unity-actions.mjs`. It taps the nine moves on phone-sized screens, rotates the player, opens the landscape scorecard, checks the downloaded picture and exercises the outer edges of the journal controls. Inspect the captures under `checks/engine/<run>-actions/`. These checks use simulated touch.
- For [Scent trails](../../design/LEAF-ROUNDS.md), the site pass checks three pins, Meowcoin spending, sound, practice isolation and reload on desktop Chrome, touch Chrome and WebKit. Use `node tests/unity-leaves.mjs "$SITE" long-walk desktop tour` to walk three patches and buy a return after the nap. Repeat with `phone-walk touch tour` for a touch-only route. Use `six-patches desktop campus` for a no-sprint circuit and a long return trip. Run `node tests/unity-leaves.mjs "$SITE" chase desktop practice` for five continuous minutes without earning or spending anything. Use `node tests/unity-leaves.mjs "$SITE" upgrade desktop upgrade "$OLD_SITE"` with the previous 1.2 player to carry a real invitation, wallet and position through a same-origin replacement and reopen. These longer runs use real time and disposable saves.
- After an approved release, run `node tests/unity-published.mjs https://hummer.ash1794.me "$SITE"` with the exact frozen directory for that release. This checks redirects and asset headers and bytes without running the page or recording a visit. Keep the previous build available until the new one passes.

See the [issue-by-issue guide](../../design/ENGINEERING-REVIEW.md) for the boundary cases and remaining device checks.

## Serving the result

Mount the generated directory at `/unity/`. The cover and icon use `/hummer.webp` and `/hummer.svg`. The terms and notices live at `/unity/terms.txt` and `/unity/licenses.txt`. Redirect the root to the game and preserve query strings and challenge fragments. Its fonts and player files live under `/unity/build/<id>/`. Keep the page URL stable for browser saves. Revalidate the page, terms and notices, and cache the files under each release ID as immutable.

Add `precompressed br gzip` inside the site's existing [Caddy file_server](https://caddyserver.com/docs/caddyfile/directives/file_server) block. Keep the original files and their `.br` and `.gz` siblings together. The browser requests the original names. Serve `.wasm` as `application/wasm`, `.js` as JavaScript and `.data` as `application/octet-stream`. The package uses Brotli quality 8 and gzip level 9 for the player, HTML and terms. WOFF2 and JPEG files are already compressed.

## Link previews

The game loads `/hummer.webp`. The social card is the separate 1200 × 630 baseline JPEG `Unity/Web/hummer-on-campus.jpg`. Packaging gives it an absolute URL under the release ID. The X and Open Graph tags should agree. The portable exporter removes these tags and omits the card.

To typeset new promotional artwork, run `node ops/promo.mjs <wide.png> <tall.png> <new-output-folder>` with the two finished paintings. It uses the in-game brushstroke and local fonts. Review the link card at small size and the landscape, Story and feed posters at their intended aspect ratios. Keep faces, lettering and web addresses clear of interface controls. Copy only the approved `Hummer-link.jpg` to `Unity/Web/hummer-on-campus.jpg`, update the `socialPreview` digest in `production/preflight.mjs` and check that both alt tags describe the new art. Keep private references out of the source tree.

Run `node Unity/Web/package.test.mjs checks/engine/Web/Build "$MAIN_FREEZE"`. After deployment, open the root URL in [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/), verify the preview visually and fetch the image with Twitterbot's user agent. Checking metadata alone cannot verify a platform's cached thumbnail.

## Website play counts

The site owner uses self-hosted [Plausible](https://plausible.io/docs/custom-event-goals). The tracker runs only at the official origin. The HTML loader sends site visits, readiness and errors. Unity reports actual state transitions in `PlayStats.cs` through the WebGL plug-in. A blocked or delayed tracker never gates startup. The portal packager removes the tracker, and the embedded player suppresses the Unity event sink.

| Question | Measure |
| --- | --- |
| How many people reached the game? | Unique visitors estimate reach. Pageviews include reloads. Neither measures impressions on another website. |
| Was it playable? | **Game Ready** fires after initialization. The `load` property groups elapsed time since navigation. **Load Failed** and **Game Interrupted** distinguish startup failure from a later error. |
| Did they actually play? | **Mode Opened** includes Meet Hummer. **Play Started** waits for the class clock to begin, or a move, jump or deliberate action on a walk. Changing the objective on the same walk does not restart it. |
| Did they stay? | **Played 30s**, **Played 1m** and **Played 3m** count once per page, across attempts. Only simulated play counts. Menus, still photos and the ending do not advance the count. Credit stops ten seconds after the last movement or action. |
| Did the class game work? | **First Class Photo** is the first successful pair in a round. **Class Finished** includes timeouts. Filter `result` to **All eight** or inspect `photos` from 0 to 8. **Class Replay** counts the second and later actual class starts on that page, including a retry after abandoning a round. |
| Did they progress in the story? | **Friend Invited** counts each newly earned invitation with the current `friends` count. **Sunset Reached** marks the group nap. |
| Did they share? | **Challenge Copied** requires a successful clipboard write of a challenge link. **Share Handoff** requires the native share promise to resolve. **Download Requested** counts a browser download request, including a fallback. None proves a public post. |

For reach, read unique conversions of **Play Started** against unique visitors in the same date range. For play volume, read total conversions. Filter by `mode` or `entry` to compare play types and challenge links. Use today's date range for launch day. The saved **Audience · exclude QA** segment omits the tagged release check.

Keep the referring origin and simple campaign labels in `utm_source`, `utm_medium` and `utm_campaign`. Never put personal data in these labels. On the root redirect use `Referrer-Policy: strict-origin`, then `no-referrer` on the player. The page also sets a no-referrer meta tag. The tracker discards all other query fields, fragments and referring paths. The integration sets no analytics cookies. Do Not Track, Global Privacy Control and Plausible's local opt-out skip the script.

The page queues a single visit and converts it to a pageview when sending. Automatic pageviews stay off because the tracker would also send engagement requests outside the filter. Class challenges allow 0 through 8 photos. Only eight photos can carry a time of 1 through 450 tenths, without leading zeros.

Run the state tests with `sh tests/unity-stats.sh`. Run `node tests/unity-stats.mjs` in Chrome to check the source page with a simulated loader and tracker. Set `CHROME_CHANNEL=""` to use Playwright’s bundled Chromium. The browser test intercepts every request, including tracker downloads and events. It checks opt-outs, hidden tabs, campaign and challenge labels, load failures, interruptions and request headers.

For integration, save the public script referenced by `tracker.src` in `Unity/Web/index.html` under ignored `checks/`. Run `node tests/unity-stats.mjs <tracker-file>` to exercise that script before building. Run `node tests/unity-stats.mjs <staged-site> <tracker-file>` to add real Unity input and a blocked tracker on the packaged player. Use `tests/unity-play.mjs` for release smoke tests with measurement opted out.

## Notices

The player and the Web package include offline text. `Unity/Export/notices.mjs` checks the package inventory and editor revision and keeps AMD FSR 1 with the active renderer. `HummerBuild.PrepareNotices` embeds one report selected by build target. The credit panel loads the text on demand. The Web download also includes `licenses.txt`.

The reports in `Unity/Notices/` come from the [6000.7.1f1 release](https://unity.com/releases/editor/whats-new/6000.7.1f1), revision `d6f3d73be958`. The first lines of each file identify the original PDF and its SHA-256. For an upgrade, use the [player reports](https://support.unity.com/hc/en-us/articles/17460811610772-What-is-a-Third-Party-Notice-TPN-file) for WebGL IL2CPP, macOS Mono and Windows Mono. Check the platform, revision, page count and rendering package notices. Extract every page in order, replace nonbreaking spaces, strip trailing whitespace, and review the text before updating the pins in `notices.mjs`. Check the installed AMD and NVIDIA modules for new notices and run `node --test tests/unity-cli.mjs` before rebuilding.

## Offline verification

Run the fixture checks before the first Unity export.

```sh
node Unity/Web/package.test.mjs
python3 Unity/Export/portable.test.py
```

Repeat the Web test on the exact release with `node Unity/Web/package.test.mjs checks/engine/Web/Build "$MAIN_FREEZE"`. Both modes compare two packages after changing the font filenames. They check every decompressed file, the supplied rendering terms and the baseline JPEG frame. Rejection cases include an incorrect editor version, debug builds, unstripped WebAssembly, private paths and ambiguous fonts.

The portable test uses the source shell to check portal metadata, links, payment handles, symlinks and Brotli files. The exporter verifies the ZIP, extracts the game and writes the manifest in a temporary directory. It moves the finished directory into place only after those steps succeed. These checks never start Unity or publish anything.

## Replay a round

After `node Unity/sync.mjs`, run `sh Unity/Assets/Hummer/Movement/Tests~/rounds.sh 10000` from the project root. The test uses the Unity scripting tools, the actual campus ground, motor and photo rules. Set `UNITY_SCRIPTING` to the editor’s Scripting directory if it is installed elsewhere. The two arguments are the number of rounds and the starting seed. To isolate seed 71, pass `1 71`. Read the tab-separated results in `checks/engine/rounds`.

Profiles include complying, correcting a wrong pose, waiting, never releasing and mashing input. A passing run means the checked invariants held. Most strategies should never finish. Rendering, input dispatch, camera composition and a newcomer’s ability to find the next pair require the player checks below.

## Play the exact build

Keep the preview root, the Unity player and the release hash together. The preview needs the shared cover and icon at its root. Use an empty output path for each command.

```sh
python3 Unity/Export/portable.py "$PREVIEW" checks/publish/plain
python3 Unity/Export/portable.py "$PREVIEW" checks/publish/compressed --brotli
node tests/unity-play.mjs checks/publish/plain embedded-touch touch
node tests/unity-play.mjs checks/publish/compressed embedded-desktop desktop
node tests/unity-play.mjs http://127.0.0.1:5405/unity/ webkit-touch webkit
```

To rehearse site delivery, run `node tests/unity-delivery.mjs "$PREVIEW" clean-return 12` with the directory containing `unity/`, the icon and cover. The final argument sets the simulated download rate in Mbps. The test serves the exact Brotli bytes on loopback. It deliberately fails a bootstrap request, taps Retry, checks that the shared challenge survives, and opens a new document with a temporary Chrome profile. The ordinary return should reuse the four player files. Set `PRIVATE_WINDOW=1` to measure a separate ephemeral session where large resources may be evicted. This does not measure the CDN or actual device hardware.

Replace the loopback URL with the served preview. The folder tests start their own loopback-only iframe host, match files to the manifest and record browser evidence in `checks/engine`. They exercise local downloads and listen for non-silent audio buffers. Review the captures and the audio mix separately. Neither touch emulation nor a WebKit desktop run measures handset frame pacing.

A native review export writes a log and paired jump frames when run with `-reviewPath` and `-logFile`. With OpenCV and NumPy available, run `python3 tests/unity-shadow.py "$CAPTURE_DIR"` against that directory. The test uses the ground point recorded by the player and measures the difference from an identical frame with the shadow disabled.

The two portable packages omit the site support control, external challenges and the custom fullscreen button. Use the Brotli variant only on a host that serves the required encodings and MIME types. [Review each destination](../../ops/UNITY-DISTRIBUTION.md) before a submission.

### Optional USB frame timing

For a phone you have permission to use, run the test host with the packaged site root. Leave the normal host alone for delivery checks. Only the in-memory test page gets the probe.

```sh
node tests/studio/device-timing.mjs "$SITE" 54236
# In a separate terminal
adb -d reverse --no-rebind tcp:54236 tcp:54236
# On that device open http://127.0.0.1:54236/unity/
# When finished, remove only this mapping and stop the host with Ctrl-C.
adb -d reverse --remove tcp:54236
```

Keep the local logs out of source control. The probe counts touches, frame callbacks and delays on loopback. It omits device IDs and touch locations. Record loading, idle and hands-on play separately. Idle callback rate cannot establish sustained gameplay frame rate or display latency.
