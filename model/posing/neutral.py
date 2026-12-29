"""Check a linear neutral-to-registered corrective at both mesh resolutions."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

import numpy as np

import verify
from study import PARTS, digest


HERE = Path(__file__).resolve().parent


def load_parts(folder, section):
    files = {k:folder/((section if k=='body' else k)+'.npz') for k in PARTS}
    parts = {k:dict(np.load(file)) for k,file in files.items()}
    return parts,{k:digest(file) for k,file in files.items()}


def check(section, neutral, registered, sweep):
    before,inputs = load_parts(neutral,section)
    after,reference = load_parts(registered,section)
    for name,p in before.items():
        if (not np.array_equal(p['f'],after[name]['f']) or
                not np.array_equal(p['z'],after[name]['z']) or
                p['v'].shape!=after[name]['v'].shape):
            raise ValueError(f'Changed {name} topology or region tags')
        if name!='body' and not np.array_equal(p['v'],after[name]['v']):
            raise ValueError(f'Unexpected displacement in {name}')
    mesh = verify.Surface(before,sweep.library)
    start = mesh.v
    end = np.concatenate([p['v'] for p in after.values()]).astype(float)
    displacement = end-start
    corrective = neutral/'corrective.npz'
    if corrective.exists():
        with np.load(corrective) as pack:
            supplied = pack[section]
        if not np.array_equal(supplied,displacement[:mesh.counts[0]]):
            raise ValueError(f'{section} corrective differs from registered displacement')
        displacement[:mesh.counts[0]] = supplied
        inputs['corrective'] = digest(corrective)
    delta = displacement.astype('f4')
    guard = sweep.Sweep(start,mesh.t)
    pairs,first = guard.unresolved(start,end)
    endpoint_error = float(np.max(abs(start.astype('f4')+delta-end)))
    result = dict(neutral=inputs,registered=reference,triangles=len(mesh.t),quads=len(mesh.f),
                  pairs=pairs,first=first,endpointError=endpoint_error)
    errors = []
    if pairs:
        errors.append('unresolved interval contact')
    if endpoint_error>2.e-5:
        errors.append('inaccurate corrective endpoint')
    for name,v in [('fromNeutral',start),('fromRegistration',end)]:
        lengths,normals,_ = verify.measures(v,mesh.f)
        short,long,turn,fold = sweep.interval_bounds(start,end,mesh.f,lengths,normals)
        result[name] = dict(edgeMin=float(short),edgeMax=float(long),
                            minTurn=float(turn),minFold=float(fold))
        if short<.25 or long>1.75 or turn<=0 or fold<=0:
            errors.append(name+' interval bounds')
    # Independently check replay of a float32 one-channel blend shape.
    # Pads intentionally translate on the horizontal plane in this transfer.
    field = np.broadcast_to(np.eye(3),(len(start),3,3))
    reports = []
    for step,t in enumerate(np.linspace(0,1,61,dtype='f4')):
        v = (start.astype('f4')+t*delta).astype(float)
        drift = float(np.linalg.norm(v[mesh.starts[1]:]-start[mesh.starts[1]:],axis=1).max())
        report = mesh.report(v,field,[],drift)
        reports.append(dict(step=step,**report))
        if report['errors']:
            errors.append('sample '+str(step))
    result['samples'], result['errors'] = reports, errors
    return result


def run(neutral, registered, path, portrait):
    path.mkdir(parents=True,exist_ok=False)
    # Reuse the same interval arithmetic and 4e-6 separation guard as the
    # eyelid proof. The supplied checkout must contain the sibling tools.
    sys.path.insert(0,str(portrait))
    import test_features as sweep
    sweep.library = path/'sweep.so'
    sweep.verify = verify
    subprocess.run([os.environ.get('CXX','c++'),'-std=c++17','-O3','-ffp-contract=off',
                    '-fPIC','-shared','-I',HERE,portrait/'blink_sweep.cpp','-o',sweep.library],check=True)
    summary = {section:check(section,neutral,registered,sweep) for section in ['control','body']}
    summary['tools'] = {str(f.name):digest(f) for f in [
        HERE/'neutral.py',HERE/'verify.py',HERE/'contact.cpp',
        portrait/'test_features.py',portrait/'blink_sweep.cpp']}
    (path/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    for section in ['control','body']:
        result = summary[section]
        print(section,result['fromNeutral'],'unresolved',result['pairs'],'errors',result['errors'])
    if any(summary[k]['errors'] for k in ['control','body']):
        raise ValueError(f'Corrective failed. See {path}/summary.json')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('neutral',type=Path)
    parser.add_argument('registered',type=Path)
    parser.add_argument('name',help='New local folder under checks/posing')
    parser.add_argument('--portrait',type=Path,default=HERE.parent/'portrait',
                        help='Sibling model/portrait directory with the interval checker')
    args = parser.parse_args()
    if Path(args.name).name!=args.name or args.name in ('','.','..'):
        parser.error('Use a simple folder name')
    run(args.neutral.resolve(strict=True),args.registered.resolve(strict=True),
        HERE.parents[1]/'checks/posing'/args.name,args.portrait.resolve(strict=True))
