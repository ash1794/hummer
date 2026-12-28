#!/bin/sh
# Usage from the game root after node Unity/sync.mjs: sh Unity/Assets/Hummer/Movement/Tests~/rounds.sh [count] [firstSeed]
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/../../../../.." && pwd)
cd "$root"
motor=Unity/Assets/Hummer/Movement
out=checks/engine/rounds
. ./Unity/tools.sh
unity_tools

count=${1:-10000}
first=${2:-0}
unity_compile -optimize+ \
  -r:"$assemblies/UnityEngine.CoreModule.dll" \
  -out:"$out/Rounds.exe" "$motor"/*.cs "$motor"/Tests~/Rounds.cs \
  "$motor"/../Class/ClassRound.cs "$motor"/../Class/ClassRules.cs \
  "$motor"/../Class/StudentMotion.cs "$motor"/../Class/StudentHands.cs "$motor"/../Class/StudentSeats.cs
MONO_PATH="$assemblies" "$mono" "$out/Rounds.exe" \
  Unity/Assets/Hummer/Generated/Resources/CampusGround.bytes "$count" "$first" "$out"
