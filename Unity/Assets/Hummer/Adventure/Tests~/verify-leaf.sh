#!/bin/sh
# Test the chase with the production motor, without the wallet, camera or renderer.
set -eu
cd "$(dirname "$0")/../../../../.."
out=checks/engine/leaf
. ./Unity/tools.sh
unity_tools
h=Unity/Assets/Hummer
mkdir -p "$out"
unity_compile -r:"$assemblies/UnityEngine.CoreModule.dll" -out:"$out/Leaf.exe" \
  "$h"/Movement/*.cs "$h"/Adventure/LeafChase.cs "$h"/Adventure/LeafRound.cs \
  "$h"/Adventure/Tests~/LeafHarness.cs
MONO_PATH="$assemblies" "$mono" "$out/Leaf.exe" "$h/Generated/Resources/CampusGround.bytes"
