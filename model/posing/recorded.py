"""Replay the measured Hummer tracks against an independent replacement skin."""

import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import multiprocessing
from pathlib import Path

import numpy as np

from pose_fit import Reduced, Project, compile_strain
from retarget import AXES, SCALE, Candidate, Tracks, LIMBS, PAWS, vdot
from study import PARTS, digest, summarize
from verify import compile_contact


HERE = Path(__file__).resolve().parent
TOOLS = ('recorded.py','retarget.py','pose_fit.py','pose_guides.py','strain.cpp',
         'study.py','motions.py','rig.py','verify.py','contact.cpp')
CRITICAL = {
    'registration': [89],
    'gaits': [160,331,338,344,346,362,367,382,390],
    'turns': [164,165,168,169,181,182,183,221,228,234,237,296,297],
    'sit_rise': [224],
    'sit_stop': [180,181,197,237],
    'sit_depart': [180,181],
    'sit_reverse': [179,180,181,182,191,246,254],
    'jump': [61,66,67,68,84,88],
    'charged_jump': [81,82,91,92,93,94,123,127],
    'pounce': [49,51,60],
    'roll': [96,97,98,99,*range(106,114),120,128,*range(157,181),184,185],
    'groom': [154,176,243,244],
    'groom_interrupt': list(range(288,296)),
    'nap_interrupt': list(range(299,307)),
    'rest_cycle': [428,450,863,885,1260,1440,1500,1659,1668,1725,1748,1754,1757,
                   1764,1777,1786,1865,1866,2106,2220,2280,2400,*range(2483,2490),2496,2499,2500,2508,3059,4536,4537],
}


def selected(tracks, stride):
    if stride==1:
        return list(range(len(tracks.p)))
    chosen = set()
    for clip in np.unique(tracks.d['clip']):
        ids = np.flatnonzero(tracks.d['clip']==clip)
        chosen.update(int(i) for i in ids[::stride])
        chosen.add(int(ids[-1]))
        chosen.update(int(i) for i in ids[np.isin(tracks.d['tick'][ids],CRITICAL.get(clip,[]))])
        for joint in (2,13,41,54,68):
            z = tracks.p[ids,joint,2]
            chosen.update([int(ids[z.argmin()]),int(ids[z.argmax()])])
    return sorted(chosen)


def replay(candidate, palette):
    """Emulate a float32, four-influence matrix skin on the fixed cage."""
    s = candidate
    p = np.zeros((len(s.v),3),'f4')
    field = np.zeros((len(s.v),3,3),'f4')
    v = s.v.astype('f4')
    for j in range(4):
        m = palette[s.ids[:,j]]
        w = s.weights[:,j].astype('f4')
        p += w[:,None]*(m[:,:3,3]+vdot(m[:,:3,:3],v))
        field += w[:,None,None]*m[:,:3,:3]
    return p.astype(float),field.astype(float)


def locations(mesh, p):
    """Keep one example per contact zone and the full pair count per zone."""
    examples = {}
    for a,b in mesh.tree(p):
        key = str(mesh.zones[a//2])+' / '+str(mesh.zones[b//2])
        if key not in examples:
            examples[key] = dict(count=0,triangles=[int(a),int(b)],
                                 position=p[mesh.t[a]].mean(0).tolist(),
                                 bind=mesh.v[mesh.t[[a,b]]].mean(1).tolist())
        examples[key]['count'] += 1
    return examples


def audit(s, x, target, index):
    palette = s.palette(x)
    p,field = replay(s,palette)
    head = target[s.head]
    expected = (s.v[s.anchors]-s.origins[s.head])@head[:3]+head[3]
    rigid = float(np.linalg.norm(expected-p[s.anchors],axis=1).max())
    # The local study uses feet fixed in the bind pose. Here each contact
    # follows the source joint in the moving actor frame instead.
    info = s.mesh.report(p,field,[],rigid)
    pose,rot = s.tables.pose(index)
    pads = {}
    for group,paw in zip(LIMBS,PAWS,strict=True):
        if abs(pose[paw,2])>2.e-5:
            continue
        idx = s.mesh.paws[group]
        expected = (s.v[idx]-s.hsrc[paw])@rot[paw].T+pose[paw]
        expected[:,2] += s.mesh.floor-expected[:,2].min()
        pads[group] = float(np.linalg.norm(expected-p[idx],axis=1).max())
    info['planted'] = len(pads)
    info['padSlip'] = max(pads.values(),default=0)
    if info['padSlip']>2.e-5:
        info['errors']['plantedPadDrift'] = pads
    info['replayDifference'] = float(np.linalg.norm(p-s.skin(x),axis=1).max())
    if info['replayDifference']>2.e-5:
        info['errors']['replay'] = info['replayDifference']
    if 'contacts' in info['errors']:
        info['locations'] = locations(s.mesh,p)
    return info,palette


def evaluate(solver, projector, index):
    s = solver.s
    target,mode = s.guided_target(index)
    x = solver.solve(target,mode)
    active = projector.correct(x,mode)
    report,palette = audit(s,x,target,index)
    d = s.tables.d
    report.update(index=index,clip=str(d['clip'][index]),tick=int(d['tick'][index]),active=active)
    return report,palette


def fingerprints(source, tracks_path):
    return dict(source={k:digest(source/(k+'.npz')) for k in PARTS},
                tracks=digest(tracks_path),tools={k:digest(HERE/k) for k in TOOLS})


def save(s, source, tracks_path, path, reports, matrices, *, initial):
    d = s.tables.d
    ids = np.array([r['index'] for r in reports])
    labels = [f"{r['clip']} {r['tick']}" for r in reports]
    arrays = {name+'.'+key:part[key] for name,part in s.parts.items() for key in ('v','f','z')}
    body = len(s.body['v'])
    np.savez_compressed(path/'skin.npz',**arrays,parts=PARTS,names=s.names,head=s.head,
                        origins=s.origins,ids=s.ids[:body].astype('i4'),weights=s.weights[:body].astype('f4'),
                        labels=labels,indices=ids,clip=d['clip'][ids],tick=d['tick'][ids],fps=d['fps'],
                        skin=matrices,axes=AXES,unitsPerActorUnit=SCALE,origin=s.tables.origin)
    clips = {}
    for r in reports:
        entry = clips.setdefault(r['clip'],dict(ticks=0,failed=0,firstFailure=None))
        entry['ticks'] += 1
        if r['errors']:
            entry['failed'] += 1
            if entry['firstFailure'] is None:
                entry['firstFailure'] = r
    extrema = summarize(reports)
    for values in extrema.values():
        for key in ('frameLow','frameHigh'):
            values[key] = labels[values[key]-1]
    failed = [label for label,r in zip(labels,reports,strict=True) if r['errors']]
    summary = dict(
        scope='Offline matrix replay on sampled post-IK ticks. No runtime renderer, subframe or accessory coverage.',
        **initial,
        output={k:digest(path/k) for k in ('skin.npz','frames.jsonl')},
        fps=int(d['fps']),ticks=len(reports),sourceTicks=len(s.tables.p),
        allTicks=bool(np.array_equal(ids,np.arange(len(s.tables.p)))),
        clips=clips,failed=failed,plantedSamples=sum(r['planted'] for r in reports),
        handles=s.n,influences=4,triangles=len(s.mesh.t),quads=len(s.f),
        extrema=extrema,bindFloor=s.mesh.floor)
    # A worker or compiler may have seen another revision. Retain the
    # evidence, but never issue a completed summary for mixed inputs.
    try:
        final = fingerprints(source,tracks_path)
    except OSError as error:
        raise ValueError('Recorded inputs unavailable after replay') from error
    if final!=initial:
        (path/'changed-inputs.json').write_text(json.dumps(final,indent=2)+'\n')
        raise ValueError(f'Recorded inputs changed during replay. Compare input hashes in {path}')
    (path/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    return summary


def _load(source, tracks_path, path):
    parts = {k:dict(np.load(source/(k+'.npz'))) for k in PARTS}
    tracks = Tracks(tracks_path)
    s = Candidate(tracks,parts,path/'contact.so')
    solver = Reduced(s)
    return solver, Project(solver,path/'strain.so')


def _start_worker(*args):
    # Mutable BVH and projection workspaces cannot be shared by jobs.
    global _worker
    _worker = _load(*args)


def _frame(index):
    return evaluate(*_worker,index)


def _results(indices, local, workers, files):
    if workers == 1:
        for index in indices:
            yield evaluate(*local,index)
    else:
        with ProcessPoolExecutor(workers, mp_context=multiprocessing.get_context("spawn"),
                                 initializer=_start_worker,initargs=files) as pool:
            yield from pool.map(_frame,indices,chunksize=20)


def run(source, tracks_path, path, stride, workers=1):
    initial = fingerprints(source,tracks_path)
    path.mkdir(parents=True,exist_ok=False)
    (path/'inputs.json').write_text(json.dumps(initial,indent=2)+'\n')
    compile_contact(path/'contact.so')
    compile_strain(path/'strain.so')
    files = source, tracks_path, path
    local = _load(*files)
    s = local[0].s
    tracks = s.tables
    indices = selected(tracks,stride)
    reports = []
    matrices = np.empty((len(indices),s.n,4,4),'f4')
    with (path/'frames.jsonl').open('w') as log:
        for j,(report,matrix) in enumerate(_results(indices,local,workers,files)):
            if report['index']!=indices[j]:
                raise ValueError('Incorrect frame ordering')
            matrices[j] = matrix
            reports.append(report)
            log.write(json.dumps(report)+'\n')
            log.flush()
            if report['errors'] or report['tick']==0 or j%250==0:
                print(j+1,'/',len(indices),report['clip'],report['tick'],report['errors'],flush=True)
    if len(reports)!=len(indices):
        raise ValueError('Incomplete replay')
    summary = save(s,source,tracks_path,path,reports,matrices,initial=initial)
    if summary['failed']:
        raise ValueError(f"{len(summary['failed'])} failed samples. See {path}/summary.json")
    print('Checked',len(indices),'of',len(tracks.p),'recorded samples in',path)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path,help='Folder of retopologized body and fitted inserts')
    parser.add_argument('tracks',type=Path,help='Post-IK tracks.npz from the recorder')
    parser.add_argument('name',help='New local folder under checks/recorded')
    parser.add_argument('--stride',type=int,default=1,help='Development sampling interval. Default checks every tick.')
    parser.add_argument('--workers',type=int,default=1,choices=range(1,33))
    args = parser.parse_args()
    if args.stride<1 or Path(args.name).name!=args.name or args.name in ('','.','..'):
        parser.error('Use a simple folder name and positive stride')
    run(args.source.resolve(strict=True),args.tracks.resolve(strict=True),
        HERE.parents[1]/'checks/recorded'/args.name,args.stride,args.workers)
