#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
S="${UNITY_APP:-/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app}/Contents/Resources/Scripting"
mono="$S/MonoBleedingEdge/bin/mono"
libs="$S/MonoBleedingEdge/lib/mono/4.5"
export MONO_PATH="$S/Managed/UnityEngine"
F=Unity/Assets/Hummer/Fitted
out=checks/spark/bake
node Spark/native/actors.mjs
"$mono" "$libs/csc.exe" -nologo -warnaserror+ -optimize+ -out:"$out/Bake.exe" \
  -r:"$MONO_PATH/UnityEngine.CoreModule.dll" -r:"$libs/Facades/netstandard.dll" \
  "$F"/targets/FittedTargets*.cs "$F"/solver/FittedSolve*.cs "$F"/balance/FittedBalance.cs Spark/native/Bake.cs
"$mono" "$out/Bake.exe" "$F/Resources" "$out"
