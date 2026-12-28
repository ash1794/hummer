#!/bin/sh
# Stage in model/build. Only --install replaces the two browser assets.
set -eu
cd "$(dirname "$0")/.."
install=false
studio=false
while [ "$#" -gt 0 ]; do
  case "$1" in
    --install) install=true; shift ;;
    --studio) studio=true; shift; break ;;
    *) echo "Usage: sh model/build.sh [--install] [--studio [options]]" >&2; exit 2 ;;
  esac
done
# The direct studio recipe and the cached builder share one staging area.
mkdir -p checks/engine
if ! mkdir checks/engine/blender.lock 2>/dev/null; then
  echo "Cannot lock the coat workspace. Check for another build." >&2
  exit 1
fi
trap 'rmdir checks/engine/blender.lock' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [ -z "${BLENDER:-}" ]; then
  if command -v blender >/dev/null; then BLENDER=blender
  else BLENDER="$HOME/Applications/Blender.app/Contents/MacOS/Blender"
  fi
fi
run_blender() {
  "$BLENDER" -b --factory-startup -noaudio --python-exit-code 1 "$@"
}
node tests/authoring-bind.mjs
node model/bind.mjs
run_blender -P model/skin.py
run_blender -P model/game.py
mv model/build/hummer-coat.glb model/build/bind.glb
node model/contour.mjs model/build/bind.glb model/build/contoured.glb
node model/ruff.mjs model/build/contoured.glb model/build/hummer-coat.glb model/build/coat-anchors.bin
node model/bake-atlas.mjs model/build model/markings.png
if "$studio"; then
  run_blender -P model/studio.py -- --save "$@"
fi
node model/validate.mjs --staged
node tests/identity.mjs --staged
node tests/stance.mjs --staged
node tests/resting-contact.mjs --staged
node tests/paws.mjs --staged
node tests/guard-hair.mjs --staged
node tests/coat-anchors.mjs --staged
node tests/ruff-fit.mjs --staged
node tests/face-registration.mjs --staged
node tests/face-detail.mjs --staged
node tests/jaw-registration.mjs --staged
node tests/eyelids.mjs --staged
node tests/ear-contact.mjs --staged
node tests/mandible.mjs --staged
node tests/haunches.mjs --staged
node tests/shoulders.mjs --staged
node tests/grooming-rig.mjs --staged
node tests/tail-silhouette.mjs --staged
if "$install"; then
  node model/install-coat.mjs
  echo "Installed the validated coat and atlas in model/"
else
  echo "Staged the validated coat and atlas in model/build/"
fi
