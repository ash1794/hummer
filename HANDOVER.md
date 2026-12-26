# Hummer on Campus · Handover

**Private working build · 26 December 2026.** Ash has reserved the release decision. A code backup, a successful test run or the proposed defaults in a review do not authorize a live deployment, public repository, social post or contest submission.

**Done means a stranger on a phone can start the game, see Hummer’s face, find all five friends, catch and climb a ledge and finish the sunset catnap without a blocker.** The public check also requires a clean HTTPS load on an actual phone off the developer network.

## Resume here

1. Work in the folder containing this file and `package.json`. Check `git status -sb`, `git log -6 --oneline --decorate` and the diff before editing. Changes can coexist with the checkpoint. Never reset the tree to the checkpoint over somebody’s work.
2. Use a recent Node.js and npm. The reference machine uses Node 26.8.1, Chrome, WebGL 2 and an optional local Blender install. A fresh clone needs `npm ci`. The committed coat is playable without Blender. Avoid reinstalling dependencies under running servers.
3. Launch locally with `npm run dev -- --host 127.0.0.1 --port 5283 --strictPort`. Check existing listeners first. For the public-shaped version use `npm run build`, then `npm run preview -- --host 127.0.0.1 --port 5275 --strictPort`. Use only the freshly built `dist/` as a candidate.
4. The review address is [localhost on 5274](http://127.0.0.1:5274/). That listener serves a separate snapshot in ignored `checks/preview-06/`. Start it with `npm run preview -- --outDir checks/preview-06 --host 127.0.0.1 --port 5274 --strictPort` only if the folder still exists. Local-only query shortcuts `?view=play` and `?view=meet` are available there. A new clone can instead preview `dist/` on that port and press Play. Keep the host and port for a returning player. Use a fresh browser context for new-game testing.
5. Read [Archaeology](ARCHAEOLOGY.md) for the rationale, [campus audit](design/CAMPUS-AUDIT.md) for accuracy and [production notes](design/PRODUCTION.md) for older measurements. Use the current tests and actual build over dated notes.

## State at the scope freeze

- `f5c870e` preserves the first large integration including the opt-in network prototype. Its title still offered shared play. On the next revision single player is the default. The private shared mode is explicitly selected and writes a separate build under `checks/`. Do not deploy that directory.
- The movement snapshot on 5274 has the braking fix, planted turns and paws-forward L rest. Chrome smoke tests used a separate save with three friends and two butterflies plus a new player and the character viewer. Eight movement, camera and route suites passed. The earlier reverse-paw failure was corrected when the motor and gait changes landed together.
- Current work follows the first-minute review. Open near Chai on Hummer’s face, reduce initial prompts, require Footnote’s library catch with a forgiving retry, make the creator credit and unofficial status visible, and preserve the sunset best line. Finish one bounded proportion and tail pass using the owner's footage. Keep all controls available immediately.
- The last anonymous GET to the intended host returned **525**. No physical Android device was attached. Emulated touch, a local preview or a successful build cannot satisfy these two checks. Confirm the target origin, legitimate administrative access and the certificate configuration before any authorized change. Never downgrade TLS or share private keys.
- Keep the app playable without a server-side session. Cut further location rebuilding, new interiors, network features and a complete face rebuild from this candidate. Preserve experiments locally for later.

## Verification

Run short checks first. Stop at a failure and record the assertion, commit and scenario before changing a test.

```sh
set -e
for suite in locomotion hummer-motion plume adventure camera-benches camera-swimming camera-steering campus-routes player-perches
do
  node "tests/$suite.mjs"
done
```

Run the browser scripts against a **local URL explicitly**. These scripts use their own browser storage. Do not erase the player’s origin. Recheck the opening with reduced motion, both keyboard and touch, an old save at the library, a slipped ledge, recovery, all five invitations, sunset, Continue, free roam and the photo controls. Capture errors and unsupported WebGL behaviour. Verify production fetches only local resources and the share image opens, record the commit, build hash, device and any remaining risks.

For a private regression of shared walks use `node tests/rooms-relay.mjs` and `node tests/visitors-browser.mjs`. See [the protocol](server/README.md). This is a separate test path.

## Protect the work

- Push only reviewed paths to the intended private remote after checking its owner and visibility. Keep ignored captures, originals, model work files, personal notes, authorization helpers, cookies, callbacks, environment files and raw chats off Git and out of the build. Review prior history as well as the working tree before considering a public code release.
- The local workshop in `checks/workshop/` is a scratch copy. It is easy to overwrite newer gameplay there. Promote individual reviewed source files and any matching generated assets together. Re-run checks from the game root. Preserve a private copy of any fitted numeric motion curves and their scripts in tracked source when complete.
- Before pausing again, record the most recent good commit, the preview it serves, a failing case if any and the next executable test here. Avoid session IDs and local account paths. Only the user can clear the publication gate.
