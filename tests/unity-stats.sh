#!/bin/sh
# Run from the project root with Unity's bundled compiler.
set -eu
engine=${UNITY_SCRIPTING:-"$HOME/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/Resources/Scripting"}
sdk="$engine/DotNetSdk"
out=checks/engine/play-stats
mkdir -p "$out"
export DOTNET_ROOT="$sdk" DOTNET_CLI_HOME="$PWD/$out/dotnet"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1
set -- "$sdk"/sdk/*/Roslyn/bincore/csc.dll
"$sdk/dotnet" "$1" -nologo -target:exe -langversion:9.0 -nostdlib -optimize+ \
  -r:"$engine/NetStandard/ref/2.1.0/netstandard.dll" -out:"$out/Stats.exe" \
  Unity/Assets/Hummer/Runtime/PlayStats.cs tests/PlayStatsChecks.cs
"$engine/MonoBleedingEdge/bin/mono" "$out/Stats.exe"
