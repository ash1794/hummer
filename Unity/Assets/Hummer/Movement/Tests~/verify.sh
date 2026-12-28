#!/bin/sh
# Usage from the repository root with a running loopback Vite instance
# sh Unity/Assets/Hummer/Movement/Tests~/verify.sh http://127.0.0.1:5173
# Set UNITY_SCRIPTING to the editor's Scripting directory on other installations.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/../../../../.." && pwd)
cd "$root"
motor=Unity/Assets/Hummer/Movement
out=checks/engine/motor
. ./Unity/tools.sh
unity_tools
node Unity/Export/ground.mjs "${1:?Expected loopback Vite URL}" Unity/Assets/Hummer "$out/replay.bytes"
unity_compile \
  -r:"$assemblies/UnityEngine.CoreModule.dll" \
  -out:"$out/Replay.exe" "$motor"/*.cs "$motor"/Tests~/CampusMotorReplay.cs
MONO_PATH="$assemblies" "$mono" "$out/Replay.exe" \
  Unity/Assets/Hummer/Generated/Resources/CampusGround.bytes "$out/replay.bytes"
