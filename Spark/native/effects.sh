#!/bin/bash
# Render the released non-musical SFX through the same code as CampusSound.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=checks/spark/bake
mkdir -p "$out"
S="${UNITY_APP:-/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app}/Contents/Resources/Scripting"
mono="$S/MonoBleedingEdge/bin/mono"
{
  echo 'using System; using System.IO; namespace HummerAudio {'
  cat <<'CS'
internal static class Emit {
    public static void Main(string[] args) {
        foreach(string name in args) {
            var parts = name.Split('_');
            var samples = CampusFoley.Render(parts[0], parts.Length==1?"stone":parts[1], 0);
            using var file = new BinaryWriter(File.Create("checks/spark/bake/"+name+".raw"));
            foreach(var f in samples) file.Write(f);
        }
    }
}
CS
  sed -n '/internal static class CampusFoley/,$p' Unity/Assets/Hummer/Runtime/CampusSound.cs
} > "$out/Audio.cs"
"$mono" "$S/MonoBleedingEdge/lib/mono/4.5/csc.exe" -nologo -out:"$out/Audio.exe" "$out/Audio.cs"
"$mono" "$out/Audio.exe" step step_grass step_terrace step_pool takeoff land catch climb slide miss hover shutter phone settle bell coin wallet splash confirm heart brush leather butterfly
