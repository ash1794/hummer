#!/usr/bin/env bash
# Rebuild the 1.2 Spark import in a fresh checkout. No cloud, publication or editor operations.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "$(uname -s)" == Darwin ]] || { echo 'This reference build uses the macOS Unity toolchain.' >&2; exit 1; }
version=$(awk '/^m_EditorVersion: / {print $2}' Unity/ProjectSettings/ProjectVersion.txt)
export UNITY_APP="${UNITY_APP:-/Applications/Unity/Hub/Editor/$version/Unity.app}"
export UNITY_SCRIPTING="$UNITY_APP/Contents/Resources/Scripting"
[[ -x "$UNITY_SCRIPTING/MonoBleedingEdge/bin/mono" ]] || { echo "Set UNITY_APP to the installed Unity $version app." >&2; exit 1; }
for tool in uv node npm curl shasum unzip; do
  command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }
done
[[ ! -e Unity/Temp/UnityLockfile ]] || { echo 'Use a checkout closed in Unity.' >&2; exit 1; }
out=checks/spark
mkdir -p "$out/bin"
archive="$out/luau-0.751-macos.zip"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --proto '=https' --retry 2 --silent --show-error \
    https://github.com/luau-lang/luau/releases/download/0.751/luau-macos.zip -o "$archive.part"
  mv "$archive.part" "$archive"
fi
echo "446153455a46a700fd7edecb3b73df98e773735d4fb8fee7bc50c6af308d7091  $archive" | shasum -a 256 -c -
unzip -qo "$archive" luau luau-compile -d "$out/bin"

npm ci --no-audit --no-fund
npm --prefix Spark ci --ignore-scripts --no-audit --no-fund
if [[ ! -d "/Applications/Google Chrome.app" ]]; then
  node_modules/.bin/playwright install chromium
fi
export SPARK_PYTHON="$PWD/$out/venv/bin/python"
export HUMMER_PYTHON="$SPARK_PYTHON"
if [[ ! -x "$SPARK_PYTHON" ]]; then
  uv venv --python 3.13.13 "$out/venv"
fi
uv pip install --python "$SPARK_PYTHON" numpy==2.6.0 scipy==1.18.1 pillow==13.0.0 fonttools==4.69.1 brotli==1.2.1
node Unity/sync.mjs

# Generate a fresh C# movement oracle against the checked-out campus.
# serve() owns the loopback listener and closes it even if the exporter fails.
export SPARK_REPLAY="$PWD/checks/engine/motor/replay.bytes"
node --input-type=module <<'JS'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {serve} from './production/serve.mjs'
await serve(process.cwd(),null,async url=>{
  const {stdout,stderr}=await promisify(execFile)('sh',['Unity/Assets/Hummer/Movement/Tests~/verify.sh',url])
  process.stdout.write(stdout)
  process.stderr.write(stderr)
})
JS
test -s "$SPARK_REPLAY"
node Spark/native/sync.mjs full
(cd "$out" && shasum -a 256 -c ../../Spark/native/1.2.0.sha256)
echo 'Verified the 24 game assets and the script for Spark 1.2.0 (f0445bd75976c0d0).'
