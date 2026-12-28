#!/bin/sh
# Run from the project root with Unity's bundled compiler.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"
out=checks/engine/play-stats
. ./Unity/tools.sh
unity_tools
unity_compile -optimize+ \
  -out:"$out/Stats.exe" \
  Unity/Assets/Hummer/Runtime/PlayStats.cs tests/PlayStatsChecks.cs
"$mono" "$out/Stats.exe"
