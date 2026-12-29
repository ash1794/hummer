"""Place a fitted candidate in the verified trial project only.

Always derive the trial hook from the untouched 1.1.0 source. Runtime data
must be self-contained. Editor-only fixtures never enter the game archive.
"""
import argparse
import json
from pathlib import Path
import shutil

from stage import ROOT, HERE, INJECT, BLOCK, record


def patch(source, token, replacement):
    if source.count(token)!=1:
        raise ValueError("Cannot locate the unique rig hook: "+token)
    return source.replace(token,replacement)


def runtime_hook(project):
    path = Path("Assets/Hummer/Character/HummerRig.cs")
    code = (ROOT / "Unity" / path).read_text()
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
                Replacement=replacement;
            }
            catch { replacement.Dispose(); throw; }
        }""")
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
    code = (ROOT / "Unity" / path).read_text()
    code = patch(code, "hummer.Playable=true;", """hummer.Playable=true;
                hummer.UseFittedCharacter();""")
    (project/path).write_text(code)


def sync(src,dst):
    if not dst.exists() or record.digest(dst)!=record.digest(src):
        dst.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(src,dst)


def stage(project, packet, solver, nap):
    if (project / BLOCK).read_text()!=record.BASELINE:
        raise ValueError("Only run inside a prepared comparison project")
    dst = project / INJECT
    files = {}
    for source,relative in ((HERE,Path()),(solver,Path("solver"))):
        for p in source.rglob("*"):
            if p.suffix not in (".cs",".shader",".hlsl") or not p.is_file():
                continue
            sub = relative/p.relative_to(source)
            if any(k.endswith("~") for k in sub.parts) or (source==HERE and sub.parts[0]=="solver"):
                continue
            if source==solver and not p.name.startswith("FittedSolve"):
                continue
            files[sub]=p
    info=json.loads((packet/"export.json").read_text())
    for name,signature in info["files"].items():
        if Path(name).name!=name or Path(name).suffix not in (".bytes",".png"):
            raise ValueError("Unexpected runtime resource name")
        p=packet/"Resources"/name
        if record.digest(p)!=signature:
            raise ValueError("Resource differs from export "+name)
        files[Path("Resources")/name]=p
    for name in ("FittedTargets","FittedElastic"):
        sub=Path("Resources")/(name+".bytes")
        files[sub]=packet/sub
    if nap:
        files[Path("Resources/FittedAlbedo.png")]=nap
    for rel,p in files.items():
        sync(p,dst/rel)
    sync(packet/"fixtures.bin",project/"fixtures.bin")
    runtime_hook(project)
    report={"base":record.BASELINE,"source":record.digest(packet/"export.json"),
            "files":{str(k):record.digest(p) for k,p in sorted(files.items())}}
    (project.parent/"installed.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trial")
    parser.add_argument("packet",type=Path)
    parser.add_argument("--solver",type=Path,default=HERE/"solver")
    parser.add_argument("--nap",type=Path)
    opt=parser.parse_args()
    if not opt.trial.replace("-","").isalnum():
        raise ValueError("Use a simple trial folder")
    stage(ROOT/"checks/model-player"/opt.trial/"Unity",opt.packet,opt.solver,opt.nap)
