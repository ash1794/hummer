"""Create a local Hummer armature, then audit the actual reopened Blender poses."""

import argparse
from dataclasses import asdict
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

import numpy as np
from scipy.spatial.transform import Rotation

from motions import FPS, motion
from rig import Controls, Rig
from verify import Surface, compile_contact


HERE = Path(__file__).resolve().parent
PARTS = ('body','Nose','Eye.L','Eye.R')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def store_skin(parts, rig, samples, path):
    transforms = [rig.transforms(c) for _,_,_,c in samples]
    local, move, matrix = (np.array(a) for a in zip(*transforms))
    quats = Rotation.from_matrix(local.reshape(-1,3,3)).as_quat().reshape(*local.shape[:2],4)
    arrays = {name+'.'+attr:p[attr] for name,p in parts.items() for attr in ['v','f','z']}
    params = [asdict(c) for _,_,_,c in samples]
    arrays.update({'control.'+name: np.array([p[name] for p in params]) for name in params[0]})
    np.savez_compressed(path/'skin.npz', **arrays, parts=list(parts), names=rig.names,
                        parents=rig.parents, origins=rig.origins, ids=rig.ids, weights=rig.weights,
                        local=local, move=move, quaternion=quats, skin=matrix, fps=FPS,
                        labels=[s[0] for s in samples], keyframe=[s[1]==s[2] for s in samples])
    return matrix


def blender(path):
    executable = (os.environ.get('BLENDER') or shutil.which('blender')
                  or Path.home()/'Applications/Blender.app/Contents/MacOS/Blender')
    cmd = [executable, '-b','--factory-startup','--disable-autoexec','-noaudio','-t','2',
           '--python-exit-code','1','-P',HERE/'blender_replay.py','--',path]
    log = path/'blender.log'
    with log.open('w') as output:
        run = subprocess.run(cmd, stdout=output, stderr=subprocess.STDOUT)
    if run.returncode:
        raise RuntimeError(log.read_text(errors='replace')[-2000:])
    return np.load(path/'evaluated.npy',mmap_mode='r')


def compare(mesh, rig, matrix, p, controls):
    body, rot = rig.skin(matrix)
    head = matrix[rig.head,:3]
    extra = mesh.v[len(body):]
    expected = np.concatenate([body, extra @ head[:,:3].T + head[:,3]])
    field = np.concatenate([rot[:,:,:3],np.broadcast_to(head[:,:3],(len(extra),3,3))])
    p = p.astype(float)
    error = np.linalg.norm(p-expected,axis=1)
    rigid = float(max(error[rig.attachments].max(),error[len(body):].max()))
    planted = [key for key in mesh.paws if controls.root[2] < 0 or not np.any(getattr(controls,key))]
    report = mesh.report(p,field,planted,rigid)
    report['replayDifference'] = float(error.max())
    if error.max() > 2e-5:
        report['errors']['differentVertex'] = int(error.argmax())
    return report


def inspect_frames(mesh, rig, samples, matrices, poses, path):
    reports = []
    for i,(label,step,count,controls) in enumerate(samples):
        result = compare(mesh,rig,matrices[i],poses[i],controls)
        reports.append(dict(frame=i+1,label=label,step=step,count=count,**result))
        if len(result['errors']) or step == count:
            print(i+1,label,result,flush=True)
    (path/'frames.json').write_text(json.dumps(reports,indent=1)+'\n')
    return reports


def mutations(mesh, rig):
    # Run these on independent copies. A normal result for any broken
    # control means the detector did not exercise the corresponding failure.
    output = {}
    c = Controls(head=(52,-3,14),fore_l=(-13,-98,22,.21))
    m = rig.transforms(c)[2]
    h = m[rig.head,:3]
    p = np.vstack([rig.skin(m)[0],mesh.v[len(rig.v):] @ h[:,:3].T+h[:,3]])
    output['pawThroughMuzzle'] = compare(mesh,rig,m,p,c)['errors']
    fallback = Controls()
    rest = rig.transforms(fallback)[2]
    q = mesh.f[np.flatnonzero(mesh.zones=='Foreleg.R')[13]]
    p = mesh.v.copy()
    p[q[0]] = .82*p[q[2]]+.18*p[q[0]]
    output['foldedForearm'] = compare(mesh,rig,rest,p,fallback)['errors']
    p = mesh.v.copy()
    p[mesh.starts[1]:mesh.starts[2],1] += .06
    output['recessedLeather'] = compare(mesh,rig,rest,p,fallback)['errors']
    if (not output['pawThroughMuzzle'].get('contacts',{}).get('body / body')
            or 'folded' not in output['foldedForearm'] or 'inverted' not in output['foldedForearm']
            or not output['recessedLeather'].get('contacts',{}).get('body / Nose')
            or 'headDrift' not in output['recessedLeather']):
        raise ValueError('An intentionally damaged fixture escaped detection')
    return output


def summarize(reports):
    summary = {}
    for key in ['edgeMin','edgeMax','bodyVolumeRatio','floorZ','padSlip','headDrift','replayDifference']:
        values = [r[key] for r in reports]
        summary[key] = dict(low=min(values),frameLow=values.index(min(values))+1,
                            high=max(values),frameHigh=values.index(max(values))+1)
    return summary


def run(source, path, keep):
    path.mkdir(parents=True,exist_ok=False)
    inputs = {key:source/(key+'.npz') for key in PARTS}
    parts = {key:dict(np.load(file)) for key,file in inputs.items()}
    rig = Rig(parts['body'])
    samples = list(motion(rig))
    matrices = store_skin(parts,rig,samples,path)
    if (rig.discarded > 1e-7 or np.min(rig.weights)<0 or not np.isfinite(rig.weights).all()
            or abs(rig.weights.sum(axis=1)-1).max()>1e-10):
        raise ValueError('Invalid skin weights or lost influence')
    if (abs(matrices[0]-np.eye(4)).max()>1e-12 or
            np.max(np.abs(np.linalg.det(matrices[:,:,:3,:3])-1))>1e-10):
        raise ValueError('Invalid bind or rigid transform')
    lib = compile_contact(path/'contact.so')
    mesh = Surface(parts, lib)
    defects = mutations(mesh,rig)
    poses = blender(path)
    reports = inspect_frames(mesh,rig,samples,matrices,poses,path)
    failed = [r['frame'] for r in reports if r['errors']]
    keyframes = {r['label']:r['frame'] for r in reports if r['step']==r['count']}
    summary = {
        'scope':'Offline linear blend skinning at integer Blender frames. No Unity runtime, accessories or coat.',
        'source':{k:digest(file) for k,file in inputs.items()},
        'tools':{p.name:digest(p) for p in HERE.iterdir() if p.name in ('motions.py','rig.py','blender_replay.py','study.py','verify.py','contact.cpp','test_verify.py')},
        'output':{name:digest(path/name) for name in ('skin.npz','Hummer movement.blend','frames.json')},
        'fps':FPS,'frames':len(reports),'keyframes':keyframes,
        'joints':len(rig.parents),'maxInfluences':int(np.max((rig.weights>0).sum(axis=1))),
        'vertices':len(mesh.v),'quads':len(mesh.f),'triangles':len(mesh.t),
        'bindFloor':mesh.floor,'extrema':summarize(reports),
        'rejectedControls':defects,'failedFrames':failed,
    }
    (path/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    if failed:
        raise ValueError(f'{len(failed)} failed frames. See {path}/frames.json')
    if not keep:
        del poses
        (path/'evaluated.npy').unlink()
    print('Passed',len(reports),'evaluated Blender frames. Evidence in',path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Retopologized parts folder')
    parser.add_argument('name', help='New local folder under checks/posing')
    parser.add_argument('--keep-evaluated',action='store_true',help='Keep per-frame vertex positions')
    args = parser.parse_args()
    if Path(args.name).name != args.name or args.name in ('.','..',''):
        parser.error('Use a simple folder name')
    run(args.source.resolve(strict=True),HERE.parents[1]/'checks/posing'/args.name,args.keep_evaluated)
