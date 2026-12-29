"""Compare the standalone Unity target builder with the Python pose guide."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from scipy.spatial.transform import Rotation

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path[:0] = [str(HERE.parent), str(ROOT/'model/posing')]

from export_targets import write
from pose_guides import measure
from recorded import PARTS, selected
from retarget import AXES, SCALE, Candidate, Tracks, rotation
from verify import compile_contact


def check_unity(unity, work):
    scripting = unity/'Contents/Resources/Scripting'
    tools = scripting/'MonoBleedingEdge'
    mono = tools/'bin/mono'
    libs = tools/'lib/mono/4.5'
    engine = scripting/'Managed/UnityEngine'
    exe = work/'CompareTargets.exe'
    subprocess.run([mono, libs/'csc.exe', '-nologo', '-warnaserror+', '-optimize+',
                    f'-out:{exe}', f'-r:{engine}/UnityEngine.CoreModule.dll',
                    f'-r:{libs}/Facades/netstandard.dll', *sorted(HERE.parent.glob('*.cs')),
                    HERE/'CompareTargets.cs'], check=True)
    subprocess.run([mono, exe, work/'calibration.bin', work/'actors.bin', work/'actual.bin'],
                   check=True, env=dict(os.environ, MONO_PATH=str(engine)))


def row(x, mode):
    return np.r_[x.transpose(0, 2, 1).ravel(), mode.strengths, mode.low, mode.twist, mode.raised]


def probes(tracks):
    d = tracks.d
    for clip in np.unique(d['clip']):
        indices = np.flatnonzero(d['clip'] == clip)
        for i, j in zip(indices[:-1:100], indices[1::100], strict=True):
            a = (.63*d['pose'][i] + .37*d['pose'][j]).astype('<f4')
            a[2, 0, 1] += .015
            a[2, 0, 3] += .001
            yield f"{clip} {d['tick'][i]} interpolated with shear", a

    # Stress the positive-scale polar solve and the turn-axis recovery.
    a = d['pose'][tracks.reg].astype('<f4')
    a[2, :3, 0] *= .005
    yield 'compressed axis', a
    for degrees in (179.999999, 180.000001):
        a = d['pose'][tracks.reg].astype('<f4')
        axis = np.array([1., 2., 3.])/np.sqrt(14)
        turn = Rotation.from_rotvec(np.radians(degrees)*axis).as_matrix()
        a[2, :3, :3] = AXES.T @ turn @ tracks.base[2] @ AXES * .37
        yield f'{degrees} degree turn', a


def compare(candidate, stride, unity, work):
    s, tracks = candidate, candidate.tables
    calibration = work/'calibration.bin'
    with calibration.open('wb') as stream:
        write(stream, s)
    print(f'{calibration.stat().st_size} calibration bytes', flush=True)

    ids = selected(tracks, stride)
    labels = []
    expected = []
    d = tracks.d
    # Interrupt the final motion with registration and retry the same pose.
    # Identical inputs must yield identical matrices after arbitrary history.
    with (work/'actors.bin').open('wb') as actors:
        for i in [*ids, tracks.reg, ids[-1]]:
            actors.write(d['pose'][i, :, :3].astype('<f4').tobytes())
            labels.append(f"{d['clip'][i]} {d['tick'][i]}")
            expected.append(row(*s.guided_target(i)))

        # Probe unseen actor transforms, including shear, without clip
        # metadata. Compute the reference directly from that float input.
        for label, a in probes(tracks):
            actors.write(a[:, :3].tobytes())
            p = a[:, :3, 3] @ AXES.T * SCALE - tracks.origin
            r = rotation(AXES @ a[:, :3, :3] @ AXES.T) @ tracks.base.transpose(0, 2, 1)
            mode = measure(p, r)
            labels.append(label)
            expected.append(row(s.map_pose(p, r, mode), mode))

    check_unity(unity, work)
    expected = np.asarray(expected, dtype='<f4')
    actual = np.fromfile(work/'actual.bin', dtype='<f4').reshape(expected.shape)
    if not np.isfinite(actual).all() or not np.isfinite(expected).all():
        raise AssertionError('Non-finite targets')
    if not np.array_equal(actual[len(ids)-1], actual[len(ids)+1]):
        raise AssertionError('Retried pose inherited state')
    if not (expected[:, -9:].max(0) > 0).all():
        raise AssertionError('Input missed at least one posture signal')
    error = np.abs(actual-expected)
    i, j = np.unravel_index(error.argmax(), error.shape)
    location = f'handle {j//12} element {j%12}' if j < 87*12 else f'mode {j-87*12}'
    print(f'{len(ids)} recorded poses and {len(labels)-len(ids)-2} unseen poses')
    print(f'Maximum absolute error in matrices {error[:, :-9].max():.8g}, modes {error[:, -9:].max():.8g}')
    if error[i, j] > 1e-6:
        raise AssertionError(f'{labels[i]}, {location}, expected {expected[i,j]}, got {actual[i,j]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cage', type=Path)
    parser.add_argument('tracks', type=Path)
    parser.add_argument('--unity', type=Path,
                        default=Path('/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app'))
    parser.add_argument('--stride', type=int, default=1)
    args = parser.parse_args()
    if args.stride < 1:
        parser.error('Use a positive stride')
    parts = {k: dict(np.load(args.cage/(k+'.npz'))) for k in PARTS}
    tracks = Tracks(args.tracks)
    checks = ROOT/'checks'
    checks.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=checks) as temp:
        work = Path(temp)
        candidate = Candidate(tracks, parts, compile_contact(work/'contact.so'))
        compare(candidate, args.stride, args.unity, work)


if __name__ == '__main__':
    main()
