"""Compile both live C# stages and audit the resulting skin on the candidate cage."""

import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import multiprocessing
import os
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path[:0] = [str(HERE.parent), str(ROOT/'model/posing')]
from export_solve import write
from recorded import PARTS, replay, selected
from retarget import Candidate, Tracks
from verify import compile_contact
from study import digest

# Entire clips omitted from both the corrective regression and guard selection.
HOLDOUT = ('groom_interrupt', 'nap_interrupt', 'jump', 'sit_stop', 'sit_reverse',
           'sit_depart', 'pounce', 'gaits', 'face', 'registration')


def candidate(cage, tracks, library):
    parts = {k: dict(np.load(cage/(k+'.npz'))) for k in PARTS}
    return Candidate(Tracks(tracks), parts, library)


def compile_solver(args):
    scripting = args.unity/'Contents/Resources/Scripting'
    tools = scripting/'MonoBleedingEdge'
    libs = tools/'lib/mono/4.5'
    engine = scripting/'Managed/UnityEngine'
    exe = args.out/'CompareSolve.exe'
    mono = tools/'bin/mono'
    subprocess.run([mono, libs/'csc.exe', '-nologo', '-warnaserror+', '-optimize+',
                    f'-out:{exe}', f'-r:{engine}/UnityEngine.CoreModule.dll',
                    f'-r:{libs}/Facades/netstandard.dll', *sorted(args.targets.glob('FittedTargets*.cs')),
                    *sorted(HERE.parent.glob('FittedSolve*.cs')), HERE/'CompareSolve.cs'], check=True)
    return mono, exe, engine


def setup(cage, tracks, library, reference, results):
    global mesh, expected, actual
    mesh = candidate(cage, tracks, library)
    expected = np.load(reference)['skin']
    actual = np.memmap(results, mode='r', dtype='<f4').reshape(-1,87,3,4)


def check(item):
    row, i = item
    s, palette = mesh, actual[row]
    p, field = replay(s, palette)
    goal, _ = s.guided_target(i)
    rigid = float(np.abs(palette[s.hard]-s.palette(goal)[s.hard,:3]).max())
    head = (s.v[s.anchors]-s.origins[s.head])@goal[s.head,:3] + goal[s.head,3]
    head_drift = float(np.linalg.norm(head-p[s.anchors],axis=1).max())
    # recorded.audit also leaves the fixed bind paw list empty. Here we
    # check the full rigid transforms against each moving post-IK goal.
    info = s.mesh.report(p, field, [], head_drift)
    info.pop('padSlip')
    if rigid > 2.e-5:
        info['errors']['rigidMatrixDrift'] = rigid
    d = s.tables.d
    info.update(index=i, clip=str(d['clip'][i]), tick=int(d['tick'][i]), rigidDrift=rigid)
    if i < len(expected):
        m = expected[i,:,:3].astype(float)
        info['coefficientMax'] = float(np.max(np.abs(m-palette)))
        m[:,:,3] += np.einsum('nij,nj->ni',m[:,:,:3],s.origins)
        diff = np.linalg.norm(p-s.skin(m.transpose(0,2,1)), axis=1)
        info.update(vertexMean=float(diff.mean()), vertexMax=float(diff.max()))
    return info


def results(files, ids, workers):
    if workers == 1:
        setup(*files)
        yield from map(check, enumerate(ids))
    else:
        with ProcessPoolExecutor(workers, mp_context=multiprocessing.get_context('spawn'),
                                 initializer=setup, initargs=files) as pool:
            yield from pool.map(check, enumerate(ids), chunksize=12)


def run(args, library, compiler, s, evaluation, label, ids, exclude):
    from export_targets import write as write_targets
    work = args.out/label
    work.mkdir()
    if not ids:
        raise ValueError(f'No {label} samples')
    table = work/'fit.bin'
    with table.open('wb') as stream:
        write_targets(stream,s)
        offset = stream.tell()
        write(stream,s,exclude=exclude)
    data = table.read_bytes()[offset:]
    actors, matrices = work/'actor.bin', work/'skin.bin'
    # The last sample is retried after interrupting it with registration.
    evaluation.d['pose'][[*ids,evaluation.reg,ids[-1]],:,:3].astype('<f4').tofile(actors)
    mono, exe, engine = compiler
    timing = subprocess.check_output([mono,exe,table,actors,matrices], text=True,
                                     env=dict(os.environ, MONO_PATH=str(engine))).strip()
    print(label, timing, flush=True)
    m = np.fromfile(matrices,'<f4').reshape(len(ids)+2,87,3,4)
    if not np.isfinite(m).all() or not np.array_equal(m[-1],m[-3]):
        raise ValueError('Invalid skin or history-dependent result after interruption')
    files = args.cage, args.extra or args.tracks, library, args.reference, matrices
    frames = []
    with (work/'frames.jsonl').open('w') as log:
        for i, frame in zip(ids, results(files,ids,args.workers), strict=True):
            if frame['index'] != i:
                raise ValueError('Incorrect frame ordering')
            log.write(json.dumps(frame, allow_nan=False)+'\n')
            frames.append(frame)
    summary = dict(samples=len(frames), stride=args.stride, excluded=list(exclude),
                   solverBytes=len(data), solverSHA256=hashlib.sha256(data).hexdigest(),
                   timing=timing, failures=[r['index'] for r in frames if r['errors']],
                   edgeMin=min(r['edgeMin'] for r in frames),
                   edgeMax=max(r['edgeMax'] for r in frames),
                   floorMin=min(r['floorZ'] for r in frames),
                   volumeMin=min(r['bodyVolumeRatio'] for r in frames),
                   volumeMax=max(r['bodyVolumeRatio'] for r in frames),
                   rigidDrift=max(r['rigidDrift'] for r in frames))
    known = [r for r in frames if 'vertexMax' in r]
    summary['extraSamples'] = len(frames)-len(known)
    summary['clips'] = {}
    for r in frames:
        entry = summary['clips'].setdefault(r['clip'], {'samples':0, 'failures':0})
        entry['samples'] += 1
        entry['failures'] += int(bool(r['errors']))
    if known:
        worst = max(known,key=lambda r:r['vertexMax'])
        summary.update(referenceSamples=len(known), vertexMean=float(np.mean([r['vertexMean'] for r in known])),
                       vertexMax=worst['vertexMax'], worst=[worst['clip'],worst['tick']],
                       coefficientMax=max(r['coefficientMax'] for r in known))
    (work/'summary.json').write_text(json.dumps(summary,indent=2,allow_nan=False)+'\n')
    print(label, len(frames), 'frames,', len(summary['failures']), 'failures', flush=True)
    return bool(summary['failures'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('cage','tracks','reference','out'):
        parser.add_argument(name,type=Path)
    parser.add_argument('--extra',type=Path,help='Capture with new clips appended to the original tracks')
    parser.add_argument('--holdout',action='store_true',help='Also fit without ten clips and test only those clips')
    parser.add_argument('--targets',type=Path,default=HERE.parents[1]/'targets')
    parser.add_argument('--unity',type=Path,default=Path('/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app'))
    parser.add_argument('--stride',type=int,default=1)
    parser.add_argument('--workers',type=int,default=1)
    args = parser.parse_args()
    if min(args.stride,args.workers)<1:
        parser.error('Use positive stride and worker counts')
    sys.path.insert(0,str(args.targets))
    args.out.mkdir(parents=True,exist_ok=False)
    inputs = dict(source={k:digest(args.cage/(k+'.npz')) for k in PARTS},
                  tracks=digest(args.tracks), reference=digest(args.reference),
                  extra=digest(args.extra) if args.extra else None)
    source_log = args.reference.with_name('inputs.json')
    if source_log.is_file():
        original = json.loads(source_log.read_text())
        if any(original[key] != inputs[key] for key in ('source','tracks')):
            raise ValueError('Cage or track digest differs from recorded fit')
    (args.out/'inputs.json').write_text(json.dumps(inputs,indent=2)+'\n')
    os.environ['HUMMER_FIT_REFERENCE'] = str(args.reference)
    os.environ.setdefault('HUMMER_FIT_CACHE',str(args.out/'elastic.npz'))
    library = compile_contact(args.out/'contact.so')
    s = candidate(args.cage,args.tracks,library)
    evaluation = Tracks(args.extra) if args.extra else s.tables
    n = len(s.tables.p)
    if args.extra:
        old, new = s.tables.d, evaluation.d
        if (len(new['pose'])<=n or set(old['clip']) & set(new['clip'][n:]) or
                any(not np.array_equal(old[k],new[k][:n]) for k in ('pose','clip','tick'))):
            raise ValueError('Extra capture must preserve the prefix and append separate clips')
    compiler = compile_solver(args)
    ids = selected(evaluation,args.stride)
    bad = run(args,library,compiler,s,evaluation,'candidate',ids,())
    if args.holdout:
        withheld = [i for i in ids if i<n and evaluation.d['clip'][i] in HOLDOUT]
        bad |= run(args,library,compiler,s,evaluation,'holdout',withheld,HOLDOUT)
    if bad:
        raise SystemExit(f'Geometry failures in {args.out}')


if __name__ == '__main__':
    main()
