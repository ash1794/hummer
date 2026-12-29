"""Check every straight interval between the 65-joint study's evaluated frames.

Run study.py with --keep-evaluated first. The bound covers piecewise-linear
vertex positions. Blender's quaternion channels need separate subframe checks.
"""

import argparse
import json
from pathlib import Path

import numpy as np

import continuity
from study import PARTS, digest
from verify import Surface


def fingerprints(folder):
    tools = [Path(__file__),Path(continuity.__file__),Path(continuity.sweep.__file__),
             continuity.PORTRAIT/'blink_sweep.cpp',continuity.HERE/'verify.py',
             continuity.HERE/'contact.cpp',continuity.HERE/'study.py']
    inputs = ('skin.npz','summary.json','evaluated.npy','frames.json','Hummer movement.blend')
    return dict(input={k:digest(folder/k) for k in inputs},
                tools={p.name:digest(p) for p in tools})


def load_study(folder, hashes):
    result = json.loads((folder/'summary.json').read_text())
    if result['failedFrames'] or result['frames']<2:
        raise ValueError('Need a clean, complete Blender study')
    for name in ('skin.npz','frames.json','Hummer movement.blend'):
        if hashes[name]!=result['output'].get(name):
            raise ValueError(f'Changed study asset {name}')
    reports = json.loads((folder/'frames.json').read_text())
    with np.load(folder/'skin.npz') as data:
        if tuple(data['parts'])!=PARTS:
            raise ValueError('Unexpected study parts')
        parts = {k:{a:data[k+'.'+a] for a in ('v','f','z')} for k in PARTS}
        ids,weights = data['ids'],data['weights']
        labels,matrices,names = data['labels'],data['skin'],data['names']
    head = np.flatnonzero(names=='Head')
    n,t = result['vertices'],result['frames']
    vertices = np.load(folder/'evaluated.npy',mmap_mode='r')
    if (len(head)!=1 or len(labels)!=t or matrices.shape!=(t,len(names),4,4)
            or len(reports)!=t or sum(len(p['v']) for p in parts.values())!=n
            or ids.ndim!=2 or ids.shape[1]!=4 or not np.issubdtype(ids.dtype,np.integer)
            or vertices.shape!=(t,n,3) or ids.shape!=weights.shape
            or len(ids)!=len(parts['body']['v']) or ids.min()<0 or ids.max()>=len(names)
            or np.max(abs(weights.sum(axis=1)-1))>1e-10 or weights.min()<0
            or not np.isfinite(weights).all() or not np.isfinite(matrices).all()):
        raise ValueError('Malformed study archive')
    for i,r in enumerate(reports):
        if r['frame']!=i+1 or r['label']!=labels[i] or r['errors']:
            raise ValueError(f'Incorrect or failed study frame {i+1}')
    ids = np.vstack([ids,np.full((n-len(ids),4),head[0],dtype=ids.dtype)])
    weights = np.vstack([weights,np.tile([1.,0.,0.,0.],(n-len(weights),1))])
    return vertices,parts,ids,weights,matrices,labels


def run(folder, out):
    initial = fingerprints(folder)
    vertices,parts,ids,weights,matrices,labels = load_study(folder,initial['input'])
    out.mkdir(parents=True,exist_ok=False)
    continuity.compile_guard(out/'sweep.so')
    mesh = Surface(parts,continuity.sweep.library)
    guard = continuity.sweep.Sweep(mesh.v,mesh.t)

    def frame(i):
        field = np.einsum('ik,ikab->iab',weights,matrices[i][ids,:3])
        expected = np.einsum('iab,ib->ia',field[:,:,:3],mesh.v)+field[:,:,3]
        actual = vertices[i].astype(float)
        delta = np.linalg.norm(expected-actual,axis=1)
        if not np.isfinite(delta).all() or delta.max()>2e-5:
            raise ValueError(f'Invalid evaluated frame {i+1} at vertex {delta.argmax()}')
        return actual,continuity.carried(mesh,field[:,:,:3])

    before,n0 = frame(0)
    failed = []
    with (out/'segments.jsonl').open('x') as log:
        for j in range(1,len(vertices)):
            after,n1 = frame(j)
            errors = continuity.segment(guard,mesh,before,after,n0,n1)
            row = dict(start=j,end=j+1,label=str(labels[j]),errors=errors)
            log.write(json.dumps(row)+'\n')
            log.flush()
            if errors:
                failed.append(row)
            if errors or j%100==0:
                print(j,errors,flush=True)
            before,n0 = after,n1
    if fingerprints(folder)!=initial:
        raise ValueError('Study inputs changed during the sweep')
    report = dict(scope='Linear interpolation of consecutive evaluated Blender vertex positions only.',
                  **initial,log=digest(out/'segments.jsonl'),intervals=len(vertices)-1,failed=failed)
    (out/'summary.json').write_text(json.dumps(report,indent=2)+'\n')
    if failed:
        raise ValueError(f'{len(failed)} failed intervals')
    print('Checked',report['intervals'],'evaluated intervals')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('out',type=Path)
    args = parser.parse_args()
    run(args.folder,args.out)
