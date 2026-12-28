# Shared by the offline Unity checks. Source from the repository root.
# An explicit Scripting directory supports custom Hub locations and CI.
unity_tools() {
    engine=${UNITY_SCRIPTING:-}
    if [ -z "$engine" ]; then
        version=$(awk '$1 == "m_EditorVersion:" { sub(/\r$/, "", $2); print $2; exit }' Unity/ProjectSettings/ProjectVersion.txt)
        case "$version" in
            ''|*[!0-9A-Za-z.]*) echo "Invalid Unity project version" >&2; return 1;;
        esac
        for editor in "$HOME/Applications/Unity/Hub/Editor/$version" "/Applications/Unity/Hub/Editor/$version" "$HOME/Unity/Hub/Editor/$version" "/opt/Unity/Hub/Editor/$version"; do
            for resources in "$editor/Unity.app/Contents/Resources" "$editor/Editor/Data/Resources"; do
                if [ -x "$resources/Scripting/DotNetSdk/dotnet" ]; then
                    engine="$resources/Scripting"
                    break 2
                fi
            done
        done
    fi
    sdk="$engine/DotNetSdk"
    assemblies="$engine/Managed/UnityEngine"
    mono="$engine/MonoBleedingEdge/bin/mono"
    set -- "$sdk"/sdk/*/Roslyn/bincore/csc.dll
    if [ -z "$engine" ] || [ ! -x "$sdk/dotnet" ] || [ ! -x "$mono" ] || [ ! -f "$1" ]; then
        echo "Unity SDK unavailable. Set UNITY_SCRIPTING to your Editor's Scripting directory." >&2
        return 1
    fi
    compiler=$1
    mkdir -p "$out"
    export DOTNET_ROOT="$sdk" DOTNET_CLI_HOME="$PWD/$out/dotnet"
    export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1
}

unity_compile() {
    "$sdk/dotnet" "$compiler" -nologo -target:exe -langversion:9.0 -nostdlib \
        -r:"$engine/NetStandard/ref/2.1.0/netstandard.dll" "$@"
}
