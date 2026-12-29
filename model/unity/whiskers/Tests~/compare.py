"""Check the C# whisker solver against the original fitted pose law.

Run from the project root with the fit environment, e.g.
    python3 -B model/unity/whiskers/Tests~/compare.py CAGE REPLAY NEW_DIR --sweep
The replay directory must contain the complete skin.npz. Uses the standalone
Mono tools shipped with Unity on macOS. No editor or project import required.
Add --sweep to check moving triangles between ticks with the C++ guard.
"""

import argparse
import os
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'model' / 'posing'))
from model.portrait import runtime_whiskers as whiskers
from model.unity.whiskers import export_whiskers
from retarget import vdot
import continuity


def execute(folder, cage, palette, body, ids, weights):
    version = (ROOT / 'Unity/ProjectSettings/ProjectVersion.txt').read_text().split()[1]
    default = f'/Applications/Unity/Hub/Editor/{version}/Unity.app/Contents/MacOS/Unity'
    sdk = Path(os.environ.get('UNITY_EDITOR', default)).parents[1] / 'Resources/Scripting'
    mono = sdk / 'MonoBleedingEdge'
    cli = mono / 'bin/mono'
    managed = sdk / 'Managed/UnityEngine'
    runner = folder / 'Replay.exe'
    subprocess.run([cli, mono / 'lib/mono/4.5/csc.exe', '-nologo', '-optimize+',
                    f'-r:{managed}/UnityEngine.CoreModule.dll',
                    f'-r:{mono}/lib/mono/4.5/Facades/netstandard.dll', f'-out:{runner}',
                    HERE / 'Replay.cs', *sorted(HERE.parent.glob('Whisker*.cs'))], check=True)
    with (folder / 'whiskers.bytes').open('wb') as stream:
        export_whiskers.write(stream, cage, body, ids, weights)
    palette.astype('<f4').tofile(folder / 'skin.bin')
    subprocess.run([cli, runner, folder / 'whiskers.bytes', folder / 'skin.bin', folder / 'replay.bin'],
                   env=dict(os.environ, MONO_PATH=str(managed)), check=True)


def sweep_guard(folder, cage, src, part, head):
    from model.portrait import test_whiskers as check
    from verify import Contacts

    parts, skin, faces = check.read_cage(cage)
    base, caps = check.collars(part, skin, faces[:2*len(parts['body']['f'])])
    fixed = (src.ids[:, 0] == head) & (src.weights[:, 0] == 1)
    fixed[len(parts['body']['v']):] = False
    mobile = faces[~fixed[faces].all(1)]
    library = folder / 'sweep.so'
    lib = check.compile_guard(library)

    def tree(v, f):
        return Contacts(library, v, f)

    check.controls(lib, tree)
    return check.Guard(lib, tree, part, base, caps, skin, faces, mobile)


def compare(cage, replay, folder, sweep):
    src = continuity.prepare(replay, False)
    body = src.parts['body']
    n = len(body['v'])
    palette, head = src.matrices, src.ids[-1, 0]
    folder.mkdir(parents=True, exist_ok=False)
    execute(folder, cage, palette, body, src.ids[:n], src.weights[:n])
    part = whiskers.build(cage)['Whiskers']
    binding = whiskers.motion_binding(body)
    ends = {end for start, end in src.runs}
    if sweep:
        guard = sweep_guard(folder, cage, src, part, head)
        selected = np.arange(len(src.v))
    else:
        selected = np.unique(np.concatenate(list(binding.values())))
        binding = {k: np.searchsorted(selected, idx) for k, idx in binding.items()}
    v = src.v[selected].astype('f4')
    ids, weights = src.ids[selected], src.weights[selected]
    regions = [np.flatnonzero(w > 0) for w in weights.T]
    err = np.zeros((len(palette), 2))
    fixed = part['fan'] < 0
    for s in np.unique(part['strand'][~fixed]):
        fixed[np.flatnonzero(part['strand'] == s)[:8]] = True
    low = float('inf')
    with (folder / 'replay.bin').open('rb') as data:
        triangle_indices, = np.fromfile(data, dtype='<i4', count=1)
        triangles = np.fromfile(data, dtype='<i4', count=triangle_indices)
        if not np.array_equal(triangles, part['f'].ravel()):
            raise ValueError('Decoded whisker topology or winding changed')
        for i, skin in enumerate(palette):
            changed, = np.fromfile(data, dtype='?', count=1)
            if changed or i == 0:
                points, normal = np.fromfile(data, dtype='<f4', count=part['v'].size*2).reshape(2, -1, 3)
                if not np.array_equal(points[fixed], part['v'][fixed]):
                    raise ValueError(f'Root or fixed shaft moved at sample {i}')
            # Match recorded.replay on exactly the relevant skin vertices.
            xyz = np.zeros_like(v)
            for j, idx in enumerate(regions):
                m = skin[ids[idx, j]]
                xyz[idx] += weights[idx, j, None]*(m[:, :3, 3] + vdot(m[:, :3, :3], v[idx]))
            rigid = skin[head]
            posed = xyz.astype(float)
            if sweep:
                hair = points @ rigid[:3, :3].astype(float).T + rigid[:3, 3]
                current = (np.ascontiguousarray(hair), posed)
                if i and i-1 not in ends:
                    guard.check(previous, current, str(i))
                previous = current
            expected, _ = whiskers.motion_pose(part, posed, rigid, binding, floor=True)
            err[i] = [np.linalg.norm(actual - expected[k], axis=1).max()
                      for actual, k in ((points, 'v'), (normal, 'n'))]
            low = min(low, float((points @ rigid[2, :3] + rigid[2, 3]).min()))
        if data.read(1):
            raise ValueError('Replay has trailing records')
    print('Worst errors in position and normal', err.max(0), 'at samples', err.argmax(0))
    print('Minimum floor clearance', low)
    if sweep:
        print(len(palette) - len(ends), 'intervals clear across', len(ends), 'runs')
    if not (np.isfinite(err).all() and err.max() < 3e-5 and low > 0):
        raise ValueError('Pose or floor mismatch')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cage', type=Path)
    parser.add_argument('replay', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--sweep', action='store_true')
    args = parser.parse_args()
    compare(args.cage, args.replay, args.output, args.sweep)
