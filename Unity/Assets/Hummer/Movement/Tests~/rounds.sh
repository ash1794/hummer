#!/bin/sh
# Usage from the game root after node Unity/sync.mjs: sh Unity/Assets/Hummer/Movement/Tests~/rounds.sh [count] [firstSeed]
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/../../../../.." && pwd)
cd "$root"
engine=${UNITY_SCRIPTING:-"$HOME/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/Resources/Scripting"}
sdk="$engine/DotNetSdk"
assemblies="$engine/Managed/UnityEngine"
motor=Unity/Assets/Hummer/Movement
out=checks/engine/rounds
mkdir -p "$out"
export DOTNET_ROOT="$sdk" DOTNET_CLI_HOME="$root/$out/dotnet"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1

count=${1:-10000}
first=${2:-0}
set -- "$sdk"/sdk/*/Roslyn/bincore/csc.dll
"$sdk/dotnet" "$1" -nologo -target:exe -langversion:9.0 -nostdlib -optimize+ \
  -r:"$engine/NetStandard/ref/2.1.0/netstandard.dll" -r:"$assemblies/UnityEngine.CoreModule.dll" \
  -out:"$out/Rounds.exe" "$motor"/*.cs "$motor"/Tests~/Rounds.cs \
  "$motor"/../Class/ClassRound.cs "$motor"/../Class/ClassRules.cs
MONO_PATH="$assemblies" "$engine/MonoBleedingEdge/bin/mono" "$out/Rounds.exe" \
  Unity/Assets/Hummer/Generated/Resources/CampusGround.bytes "$count" "$first" "$out"
