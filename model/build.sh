#!/bin/sh
# Regenerate with Blender and the private, local project checkout.
set -eu
cd "$(dirname "$0")/.."
if [ -z "${BLENDER:-}" ]; then
  if command -v blender >/dev/null; then BLENDER=blender
  else BLENDER="$HOME/Applications/Blender.app/Contents/MacOS/Blender"
  fi
fi
run_blender() {
  "$BLENDER" -b --factory-startup -noaudio --python-exit-code 1 "$@"
}
mkdir -p checks
node model/bind.mjs
run_blender -P model/skin.py
run_blender -P model/game.py
node model/bake-atlas.mjs
if [ "${1:-}" = "--studio" ]; then
  shift
  run_blender -P model/studio.py -- --save "$@"
fi

node model/validate.mjs
