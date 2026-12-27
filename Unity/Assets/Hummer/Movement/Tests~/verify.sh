#!/bin/sh
# Usage from the repository root with a running loopback Vite instance
# sh Unity/Assets/Hummer/Movement/Tests~/verify.sh http://127.0.0.1:5173
# Set UNITY_SCRIPTING to the editor's Scripting directory on other installations.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/../../../../.." && pwd)
cd "$root"
engine=${UNITY_SCRIPTING:-"$HOME/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/Resources/Scripting"}
sdk="$engine/DotNetSdk"
assemblies="$engine/Managed/UnityEngine"
motor=Unity/Assets/Hummer/Movement
out=checks/engine/motor
mkdir -p "$out"
export DOTNET_ROOT="$sdk" DOTNET_CLI_HOME="$root/$out/dotnet"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1
node Unity/Export/ground.mjs "${1:?Expected loopback Vite URL}" Unity/Assets/Hummer "$out/replay.bytes"
set -- "$sdk"/sdk/*/Roslyn/bincore/csc.dll
"$sdk/dotnet" "$1" -nologo -target:exe -langversion:9.0 -nostdlib \
  -r:"$engine/NetStandard/ref/2.1.0/netstandard.dll" -r:"$assemblies/UnityEngine.CoreModule.dll" \
  -out:"$out/Replay.exe" "$motor"/*.cs "$motor"/Tests~/CampusMotorReplay.cs
MONO_PATH="$assemblies" "$engine/MonoBleedingEdge/bin/mono" "$out/Replay.exe" \
  Unity/Assets/Hummer/Generated/Resources/CampusGround.bytes "$out/replay.bytes"
