"""Place a fitted candidate in the verified trial project only.

Always derive the trial hook from the untouched 1.1.0 source. Runtime data
must be self-contained. Editor-only fixtures never enter the game archive.
"""
import argparse
import json
from pathlib import Path
import shutil

from stage import ROOT, HERE, INJECT, BLOCK, record, prepare
from assemble import verify


def patch(source, token, replacement):
    if source.count(token)!=1:
        raise ValueError("Cannot locate the unique rig hook: "+token)
    return source.replace(token,replacement)


def runtime_hook(project):
    path = Path("Assets/Hummer/Character/HummerRig.cs")
    code = record.git("show", record.BASELINE+":Unity/"+str(path)).decode()
    code = patch(code, "internal bool Playable { get; set; }", """internal bool Playable { get; set; }
        internal FittedPlayback Replacement { get; private set; }

        internal void UseFittedCharacter()
        {
            if (Replacement!=null) return;
            var replacement=new FittedPlayback(transform,nodes,lidFrames,data.Parents);
            try
            {
                replacement.Update(0,"",0,1,current.Gaze);
                replacement.Coat(fullness);
                FineCoat(false);
                renderers[0].enabled=false;
                renderers[1].enabled=false;
                renderers[2].enabled=false;
                Replacement=replacement;
            }
            catch { replacement.Dispose(); throw; }
        }""")
    code = patch(code, "internal bool HasGuardHairs=>hair!=null;",
                 "internal bool HasGuardHairs=>Replacement!=null ? Replacement.FullCoat : hair!=null;")
    code = patch(code, "internal bool WearingScarf => renderers[2].enabled;",
                 "internal bool WearingScarf => Replacement!=null ? Replacement.WearingScarf : renderers[2].enabled;")
    code = patch(code, "renderers[2].enabled = visible;", """if(Replacement!=null){Replacement.Scarf(visible,color);return;}
            renderers[2].enabled = visible;""")
    code = patch(code, "if(!CampusGame.CompactRenderer && !hair",
                 "if(Replacement!=null)return;\n            if(!CampusGame.CompactRenderer && !hair")
    code = patch(code, "if (value == fullness) return;", """if (value == fullness) return;
            if(Replacement!=null){fullness=value; Replacement.Coat(value); return;}""")
    code = patch(code, "blocks[0].SetVector(PriorFloor,", """if(Replacement!=null)
            {
                Replacement.Update(sinceCommit,name,previousAge,fading ? Ramp(0f,blendTime,transition) : 1f,current.Gaze);
                sinceCommit=0;
#if HUMMER_REVIEW
                FrameWrites.hero++;
#endif
                initialized=true;
                return;
            }
            blocks[0].SetVector(PriorFloor,""")
    code = patch(code, "data.Release();", """Replacement?.Dispose();
            Replacement=null;
            data.Release();""")
    (project/path).write_text(code)
    path = Path("Assets/Hummer/Runtime/CampusGame.cs")
    code = record.git("show", record.BASELINE+":Unity/"+str(path)).decode()
    code = patch(code, "hummer.Playable=true;", """hummer.Playable=true;
                hummer.UseFittedCharacter();""")
    (project/path).write_text(code)
    path = Path("Assets/Hummer/Editor/HummerResources.cs")
    code = record.git("show", record.BASELINE+":Unity/"+str(path)).decode()
    code = patch(code,'"HummerHairs",','"HummerHairs",\n                "FittedSurface","FittedTargets","FittedElastic","FittedFans","FittedLocks",')
    code = patch(code,'new[]{"HummerWing"}','new[]{"HummerWing","FittedAlbedo","FittedNormal"}')
    code = patch(code,'"HummerFur","HummerCampus",','"HummerFur","HummerCampus",\n                "FittedSkin","FittedCoat","FittedWhiskers",')
    (project/path).write_text(code)


def sync(src,dst):
    if not dst.exists() or record.digest(dst)!=record.digest(src):
        dst.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(src,dst)


def sources():
    files = {}
    for p in sorted(HERE.rglob("*")):
        if p.suffix not in (".cs",".shader",".hlsl") or not p.is_file():
            continue
        sub = p.relative_to(HERE)
        if any(k.endswith("~") for k in sub.parts):
            continue
        files[sub] = p
    return files


def stage(project, packet):
    files = verify(packet)
    files.update(sources())
    if not project.exists():
        prepare(project)
    if (project / BLOCK).read_text()!=record.BASELINE:
        raise ValueError("Only run inside a prepared comparison project")
    dst = project / INJECT
    stale = [p for p in dst.rglob("*") if p.is_file() and p.suffix != ".meta"
             and p.relative_to(dst) not in files]
    if stale:
        raise ValueError("Unexpected files in the trial. Use a fresh project.")
    for rel,p in files.items():
        sync(p,dst/rel)
    sync(packet/"fixtures.bin",project/"fixtures.bin")
    runtime_hook(project)
    report={"base":record.BASELINE,"source":record.digest(packet/"manifest.json"),
            "files":{str(k):record.digest(dst/k) for k in sorted(files)}}
    for k,p in files.items():
        if report["files"][str(k)] != record.digest(p):
            raise ValueError("Failed to copy "+str(k))
    (project.parent/"installed.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trial")
    parser.add_argument("packet",type=Path)
    opt=parser.parse_args()
    if not opt.trial.replace("-","").isalnum():
        raise ValueError("Use a simple trial folder")
    stage(ROOT/"checks/model-player"/opt.trial/"Unity",opt.packet)
