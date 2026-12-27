# Package the Unity web player

From the project root, set `MAIN_FREEZE` to the reviewed main-edition directory and `TERMS_FILE` to the UTF-8 player terms at `Unity/Web/terms.txt`. Choose a fresh output directory. Packaging uses Node built-ins and runs offline.

```sh
node Unity/Web/package.mjs \
  --build checks/engine/Web/Build \
  --main "$MAIN_FREEZE" \
  --terms "$TERMS_FILE" \
  --out checks/staged-site/unity
```

Use the uncompressed release export from `node Unity/cli.mjs web`. The build directory must contain exactly `Web.data`, `Web.wasm`, `Web.framework.js` and `Web.loader.js`. The packager checks the archive table, game markers, loader size information, WebAssembly module, symbol files and common local path strings. A warning counts known Unity IL2CPP diagnostics that contain the public creator handle. The exported bytes stay intact. These checks cannot establish the provenance of compressed game assets. Use a reviewed build.

The command prints JSON containing the full SHA-256 digest, a 24-character release ID and the public build path. The hash covers the four files, the three WOFF2 fonts, the HTML template and the supplied terms. Renaming a source directory or changing a Vite filename suffix leaves the ID unchanged.

## Serving the result

Mount the generated folder at `/unity/` beside the main game. Its cover and links use `/hummer.webp`, `/hummer.svg`, `/licenses.txt` and `/`. Its fonts and player files live under `/unity/build/<id>/`. Keep the page URL stable for browser saves. Revalidate the page and `/unity/terms.txt`, and cache the files under each release ID as immutable.

Add `precompressed br gzip` inside the site's existing [Caddy file_server](https://caddyserver.com/docs/caddyfile/directives/file_server) block. Keep the original files and their `.br` and `.gz` siblings together. The browser requests the original names. Serve `.wasm` as `application/wasm`, `.js` as JavaScript and `.data` as `application/octet-stream`. The package uses Brotli quality 8 and gzip level 9 for the player, HTML and terms. WOFF2 files are already compressed.

## Notices

The game imports `public/licenses.txt` through `Unity/Export/art.mjs`. This Web export produces no separate Unity runtime notice. Unity distinguishes [player notices from editor and build-support notices](https://support.unity.com/hc/en-us/articles/17460811610772-What-is-a-Third-Party-Notice-TPN-file). For the pinned [6000.7.1f1 release](https://unity.com/releases/editor/whats-new/6000.7.1f1), the [WebGL IL2CPP player report](https://storage.googleapis.com/live-platform-resources-prd/templates/assets/Player_Windows_Web_GL_IL_2_CPP_6000_7_1f1_38cc69b619/Player_Windows_Web_GL_IL_2_CPP_6000_7_1f1_38cc69b619.pdf) matches revision `d6f3d73be958`. Check the installed rendering packages' notice files separately. The packager copies the supplied terms verbatim. Review those notices when changing editor or package versions.

## Offline verification

```sh
node Unity/Web/package.test.mjs checks/engine/Web/Build "$MAIN_FREEZE"
```

The test uses temporary terms and two fresh directories. It compares both releases after changing the input font filenames, checks every decompressed file and rejects missing terms, unexpected files, symlinks, source maps, private paths, malformed WebAssembly, missing or ambiguous fonts and existing output directories. It never starts Unity or publishes anything.
