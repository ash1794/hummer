# Package the Unity web player

From the project root, set `MAIN_FREEZE` to the frozen Vite directory with the shared images, notices and fonts and `TERMS_FILE` to the UTF-8 player terms at `Unity/Web/terms.txt`. Choose a fresh output directory. Packaging uses Node built-ins and runs offline.

```sh
node Unity/Web/package.mjs \
  --build checks/engine/Web/Build \
  --main "$MAIN_FREEZE" \
  --terms "$TERMS_FILE" \
  --out checks/staged-site/unity
```

Use the uncompressed release export from `node Unity/cli.mjs web`. The build directory must contain exactly `Web.data`, `Web.wasm`, `Web.framework.js` and `Web.loader.js`. The packager checks the archive table, game markers, loader size information, WebAssembly module, symbol files and common local path strings. A warning counts known Unity IL2CPP diagnostics that contain the public creator handle. The exported bytes stay intact. These checks cannot establish the provenance of compressed game assets. Use a reviewed build.

The command prints JSON containing the full SHA-256 digest, a 24-character release ID and the public build path. The hash covers the four files, the three WOFF2 fonts, the HTML template, the supplied terms and the generated licence notices. Renaming a source directory or changing a Vite filename suffix leaves the ID unchanged.

## Serving the result

Mount the generated directory at `/unity/`. The cover and icon use `/hummer.webp` and `/hummer.svg`. The terms and notices live at `/unity/terms.txt` and `/unity/licenses.txt`. Redirect the root to the game and preserve query strings and challenge fragments. Its fonts and player files live under `/unity/build/<id>/`. Keep the page URL stable for browser saves. Revalidate the page, terms and notices, and cache the files under each release ID as immutable.

Add `precompressed br gzip` inside the site's existing [Caddy file_server](https://caddyserver.com/docs/caddyfile/directives/file_server) block. Keep the original files and their `.br` and `.gz` siblings together. The browser requests the original names. Serve `.wasm` as `application/wasm`, `.js` as JavaScript and `.data` as `application/octet-stream`. The package uses Brotli quality 8 and gzip level 9 for the player, HTML and terms. WOFF2 files are already compressed.

## Notices

The game imports `public/licenses.txt` through `Unity/Export/art.mjs`. This Web export produces no separate Unity runtime notice. Unity distinguishes [player notices from editor and build-support notices](https://support.unity.com/hc/en-us/articles/17460811610772-What-is-a-Third-Party-Notice-TPN-file). For the pinned [6000.7.1f1 release](https://unity.com/releases/editor/whats-new/6000.7.1f1), the [WebGL IL2CPP player report](https://storage.googleapis.com/live-platform-resources-prd/templates/assets/Player_Windows_Web_GL_IL_2_CPP_6000_7_1f1_38cc69b619/Player_Windows_Web_GL_IL_2_CPP_6000_7_1f1_38cc69b619.pdf) matches revision `d6f3d73be958`. Check the installed rendering packages' notice files separately. The packager copies the supplied terms verbatim. Review those notices when changing editor or package versions.

## Offline verification

```sh
node Unity/Web/package.test.mjs checks/engine/Web/Build "$MAIN_FREEZE"
```

The test uses temporary terms and two fresh directories. It compares both releases after changing the input font filenames, checks every decompressed file and rejects missing terms, unexpected files, symlinks, source maps, private paths, malformed WebAssembly, missing or ambiguous fonts and existing output directories. It never starts Unity or publishes anything.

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
