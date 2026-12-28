# Earlier browser edition · Solo source review

Run from the project root with Git and Node.js 22.12 or newer. Audit and export use Node built-ins and local Git objects. They never install packages, contact a host, change refs or publish.

```sh
mkdir -p checks
node tests/source-audit.mjs --snapshot
node ops/source-audit.mjs
node ops/source-audit.mjs --verify
node ops/source-audit.mjs --export checks/solo-source
node tests/source-audit.mjs
```

The snapshot test uses the project's installed dependencies. It gives the reviewed working inputs a disposable local Git history, builds an export, and checks that unrelated byte changes, missing notices and synthetic privacy violations fail. Run it before committing. Use the full history audit on the intended commit before release.

Use `--repo <path>` to inspect another local repository with this trusted copy of the tool and policy. The export directory must be new and its parent must already exist. Treat a nonzero exit as a failed check.

## Read the result

The JSON contains counts, finding types and relative paths. Unknown filenames are grouped by directory and extension. No identity values, excerpts, ref names, object IDs or raw Git diagnostics are printed.

- `head` covers the selected commit and its tracked files.
- `history` totals include HEAD. Findings cover other commits, messages, ref metadata, annotated tags and additional distinct path, mode and blob combinations reachable from local refs. Identical versions at the same path are counted once.
- `--verify` checks the projected source without writing. `--export` performs the same checks before writing. Review the original repository separately from the projected snapshot. The existing visible byline and canonical links are intentional in the snapshot. The exporter hides the support button and removes its payment destination. Other payment handles or support fields in projected files block export.
- Exit 0 means inspection completed and any requested candidate passed. `--strict` returns 1 for any repository findings and prevents writing, including for ordinary Git author records. Exit 2 indicates an incomplete audit, invalid input or rejected candidate.

The audit can identify known credential forms, contact details, payment handles, local paths, linked files, unreviewed media, some embedded metadata and Git identities. It checks printable ASCII and UTF-16LE strings in binary files. It cannot prove that a scene, comment, image, compressed payload or encoded string contains no personal information. It does not inspect ignored files, uncommitted edits, reflogs, unreachable objects, submodule contents, external LFS objects, or refs unavailable locally. Shallow history is rejected. Blobs above 32 MiB are flagged and ineligible. The checks do not establish rights or permission to share.

## Review the candidate

The repository now includes the Unity source. This export still selects only the earlier solo browser edition. For separate review of that edition, use the contents of a fresh export without its parent directory or Git metadata. Never include a working .git directory in a download.

The policy in [source-scope.json](source-scope.json) selects the solo runtime modules, artwork, audio, game-ready model, texture and existing third-party notices. New runtime modules or public files require review. The game may be at the repository root or wholly under production/. The exporter never sweeps up a studio, tools, captures, notes or relay directory. It preserves the approved visible credits, writes build instructions, and generates the solo Vite configuration and a pinned subset of the original npm lock. No license for the original work is assigned.

Test a separate disposable copy so the candidate stays free of installed dependencies and build output. These commands assume the npm cache already holds the selected packages. Use the project root for the first and last commands.

```sh
node ops/source-audit.mjs --export checks/solo-build-test
cd checks/solo-build-test
npm ci --offline --ignore-scripts --no-audit --no-fund
npm run build --offline
cd ../..
node tests/release.mjs --exported checks/solo-build-test/dist
```

The final check needs the full project's installed test dependencies and a checkout matching the audited revision. Use `--exported` only for a build from the source export. It hides the support button in the independent reference build and compares every candidate file byte for byte. Verification also covers the model, media and bundled notices, including both FidelityFX FSR 1 notices. Only the build's dist/ folder contains the website.

## Update a reviewed model

Inspect the new coat, geometry and metadata first. Check that the reviewed file matches the tracked version, then compute its digest locally.

```sh
git diff --exit-code HEAD -- model/hummer-coat.glb
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {createHash} from 'node:crypto'; console.log(createHash('sha256').update(readFileSync('model/hummer-coat.glb')).digest('hex'))"
```

After approval, replace just the value at `assets["model/hummer-coat.glb"]` in the policy. Re-run verification, export and build checks. A changed asset, credit or projected dependency lock needs its own review. Never refresh all digests to silence a failure.
