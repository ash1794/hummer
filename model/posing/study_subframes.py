"""Check actual Blender time at 1/4, 1/2 and 3/4 of each local study interval.

Run study.py with --keep-evaluated first. The discrete samples complement
study_sweep.py, which bounds the linear vertex path between integer frames.
"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

import numpy as np
from scipy.spatial.transform import Rotation

from study import digest, summarize
import study_sweep
from verify import Surface, compile_contact


HERE = Path(__file__).resolve().parent
PADS = {'fore_l':'Wrist.L','fore_r':'Wrist.R','rear_l':'Rear paw.L','rear_r':'Rear paw.R'}


def signatures(folder):
    files = study_sweep.fingerprints(folder)
    for key in ('blender_subframes.py','blender_replay.py','study_subframes.py'):
        files['tools'][key] = digest(HERE/key)
    return files


def quarter_times(count):
    if count<2:
        raise ValueError('Expected at least two frames')
    return (np.arange(1,count)[:,None]+np.array([.25,.50,.75])).ravel()


def interpolate(channels, time):
    """Reconstruct the independent expected palette, including pad constraints."""
    j = int(time)-1
    t = time-int(time)

    def blend(key):
        a,b = channels[key][j:j+2]
        return (1-t)*a+t*b

    a,b = channels['quaternion'][j:j+2]
    sign = np.where((a*b).sum(axis=1)<0,-1.,1.)
    rotations = Rotation.from_quat((1-t)*a+t*sign[:,None]*b).as_matrix()
    origins = channels['origins']
    pose = np.broadcast_to(np.eye(4),(len(origins),4,4)).copy()
    pose[:,:3,:3] = rotations
    pose[:,:3,3] = origins+blend('move')-np.einsum('ijk,ik->ij',rotations,origins)
    for k,parent in enumerate(channels['parents']):
        if parent>=k:
            raise ValueError('Expected parent-first joint order')
        if parent>=0:
            pose[k] = pose[parent]@pose[k]
    # The independent target for a loaded sole is bind, even if an
    # unconstrained interpolation of the chain would move it below ground.
    loaded = blend('control.root')[2]<0
    planted = []
    for key,bone in PADS.items():
        if loaded:
            index, = np.flatnonzero(channels['names']==bone)
            pose[index] = np.eye(4)
        if loaded or not np.any(blend('control.'+key)):
            planted.append(key)
    return pose,planted


def run(folder, out):
    initial = signatures(folder)
    _,parts,ids,weights,matrices,labels = study_sweep.load_study(folder,initial['input'])
    with np.load(folder/'skin.npz') as data:
        keys = ['parents','names','origins','move','quaternion','control.root']
        channels = {k:data[k] for k in keys+['control.'+key for key in PADS]}
    head, = np.flatnonzero(channels['names']=='Head')
    rigid = (ids[:,0]==head)&(weights[:,0]==1)
    out.mkdir(parents=True,exist_ok=False)
    times = quarter_times(len(matrices))
    np.save(out/'times.npy',times)
    blender = (os.environ.get('BLENDER') or shutil.which('blender')
               or Path.home()/'Applications/Blender.app/Contents/MacOS/Blender')
    with (out/'blender.log').open('x') as log:
        subprocess.run([blender,'-b','--factory-startup','--disable-autoexec','-noaudio','-t','1',
                        '--python-exit-code','1','-P',HERE/'blender_subframes.py','--',folder,out],
                       stdout=log,stderr=subprocess.STDOUT,check=True)
    vertices = np.load(out/'evaluated.npy',mmap_mode='r')
    mesh = Surface(parts,compile_contact(out/'contact.so'))
    if vertices.shape!=(len(times),len(mesh.v),3):
        raise ValueError('Incomplete Blender subframes')
    reports = []
    with (out/'frames.jsonl').open('x') as log:
        for i,time in enumerate(times):
            pose,planted = interpolate(channels,time)
            field = np.einsum('ik,ikab->iab',weights,pose[ids,:3])
            expected = np.einsum('iab,ib->ia',field[:,:,:3],mesh.v)+field[:,:,3]
            actual = vertices[i].astype(float)
            delta = np.linalg.norm(expected-actual,axis=1)
            if not np.isfinite(delta).all():
                raise ValueError(f'Non-finite pose at frame {time}')
            report = mesh.report(actual,field[:,:,:3],planted,float(delta[rigid].max()))
            report.update(time=float(time),label=str(labels[int(time)]),replayDifference=float(delta.max()))
            if delta.max()>2.e-5:
                report['errors']['differentVertex'] = int(delta.argmax())
            reports.append(report)
            log.write(json.dumps(report)+'\n')
            log.flush()
            if report['errors'] or i%250==0:
                print(time,report['errors'],flush=True)
    if signatures(folder)!=initial:
        raise ValueError('Study inputs changed during fractional replay')
    extrema = summarize(reports)
    for values in extrema.values():
        for key in ('frameLow','frameHigh'):
            values[key] = float(times[values[key]-1])
    failed = [r['time'] for r in reports if r['errors']]
    report = dict(scope='Three reopened Blender samples per interval, excluding integer frames.',
                  **initial,samples=len(times),failed=failed,extrema=extrema,
                  output={k:digest(out/k) for k in ('times.npy','evaluated.npy','frames.jsonl')})
    (out/'summary.json').write_text(json.dumps(report,indent=2)+'\n')
    if failed:
        raise ValueError(f'{len(failed)} failed fractional samples')
    print('Checked',len(times),'fractional Blender frames')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('out',type=Path)
    args = parser.parse_args()
    run(args.folder.resolve(strict=True),args.out.resolve())
