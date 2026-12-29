"""Exercise the compiled, post-solve support shift on matched 60 Hz actor and fitted palettes."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT / 'model/posing'))
from rig import smooth
from retarget import SCALE


def playback(work, unity, tracks, skin, airborne):
    # Reproduce HummerRig.Pose's incoming wash and wash-to-motion fades.
    # The capture records the resolved take and age, but omits blend weight.
    take = tracks['take']
    actor = tracks['pose']
    change = np.r_[True, take[1:] != take[:-1]] | (tracks['tick'] == 0)
    starts = np.maximum.accumulate(np.where(change, np.arange(len(take)), 0))
    elapsed = (np.arange(len(take)) - starts + 1)/60
    blend = smooth(elapsed / np.where(take == 'fullGroom', .39, .16))
    dt = (tracks['tick'] != 0)/60
    code = (take == 'groom') + 2*(take == 'fullGroom')
    fields = np.c_[code, tracks['take_age'], blend, dt, actor[:, [41,55], 0,3],
                   actor[:, [54,68], 1,3], airborne, skin.reshape(len(take), -1)]
    fields.astype('<f4').tofile(work/'input.bin')

    scripting = unity/'Contents/Resources/Scripting'
    mono = scripting/'MonoBleedingEdge/bin/mono'
    libs = scripting/'MonoBleedingEdge/lib/mono/4.5'
    engine = scripting/'Managed/UnityEngine'
    exe = work/'Replay.exe'
    subprocess.run([mono, libs/'csc.exe', '-nologo', '-warnaserror+', '-optimize+',
                    f'-out:{exe}', f'-r:{engine}/UnityEngine.CoreModule.dll',
                    f'-r:{libs}/Facades/netstandard.dll', HERE.parent/'FittedBalance.cs',
                    HERE/'Replay.cs'], check=True)
    subprocess.run([mono, exe, work/'input.bin', work/'output.bin'],
                   env=dict(os.environ, MONO_PATH=str(engine)), check=True)
    return np.fromfile(work/'output.bin', '<f4').reshape(skin.shape)


def check(tracks, before, after):
    actor = tracks['pose']
    take, age, clip = tracks['take'], tracks['take_age'], tracks['clip']
    if not np.isfinite(after).all() or not np.array_equal(after[:,:,:,:3], before[:,:,:,:3]):
        raise ValueError("Non-finite pose or changed basis")
    delta = after[:,:,:3,3] - before[:,:,:3,3]
    if np.any(np.abs(delta) > [.30601, .04101, .06101]):
        raise ValueError("Unbounded shift")
    for joint, handle in zip((26,40,54,68), (24,35,46,57)):
        planted = np.abs(actor[:,joint,1,3]*SCALE) < 2e-5
        if np.any(delta[planted,handle]):
            raise ValueError(f"Moved planted pad {handle}")

    # Find actual take-off and landing from post-IK paw heights. Compare
    # the whole support interval to the approved exercise, including the
    # last planted sample before lift and the first planted sample after.
    center = -.5*SCALE*(actor[:,41,0,3] + actor[:,55,0,3])
    for name, start, paw, shoulder, sign in (
            ('groom', 0, 68, 36, -1), ('rest_cycle', 0, 68, 36, -1),
            ('rest_cycle', 7.25, 54, 47, 1)):
        phase = (clip == name) & (take == ('groom' if name == 'groom' else 'fullGroom'))
        lifted = np.flatnonzero(phase & (age >= start) & (age < start+7.25) &
                                (actor[:,paw,1,3]*SCALE > 2e-5))
        if len(lifted) < 300 or np.any(np.diff(lifted) != 1):
            raise ValueError(f"Missing {name} lift at {start}")
        first, last = lifted[0]-1, lifted[-1]+1
        support = sign*(delta[:,shoulder,0] + center)
        if support[first:last+1].min() < .65*.306:
            raise ValueError(f"Insufficient support during {name} at {start}")
        high = lifted[actor[lifted,paw,1,3]*SCALE >= 3.7]
        if len(high) == 0 or not np.allclose(delta[high,13], delta[high,57 if paw==68 else 46],
                                            atol=2e-6):
            raise ValueError("Cheek and raised forepaw separated")
        print(f"{name} pass {start:g}, added shoulder X before lift {delta[first,shoulder,0]:.5f}, "
              f"at touchdown {delta[last,shoulder,0]:.5f}")

    allowed = (take == 'groom') | ((take == 'fullGroom') & (age < 14.5))
    for name in ('groom_interrupt', 'wash_wakeup'):
        if name not in clip and name == 'wash_wakeup':
            continue
        exits = np.flatnonzero((clip == name) & (take == 'groom'))
        if not len(exits):
            raise ValueError(f"Missing interruption in {name}")
        i = exits[-1]
        release = -delta[i:i+11,36,0]
        if release[0] < .05 or release[1] < .9*release[0] or release[-1] or np.any(np.diff(release)>0):
            raise ValueError(f"Early, delayed or discontinuous release in {name}")
        allowed[i+1:i+11] = True
    if np.any(delta[~allowed]):
        raise ValueError("Balance leaked into unrelated poses")
    return np.flatnonzero(np.any(delta, axis=(1,2)))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('tracks', type=Path)
    p.add_argument('reference', type=Path)
    p.add_argument('--live', type=Path, help='Replace the baseline with a live solver palette and airborne signal')
    p.add_argument('--unity', type=Path, default=Path('/Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app'))
    p.add_argument('--contacts', action='store_true', help='Run the complete static surface check on changed poses')
    args = p.parse_args()
    with np.load(args.tracks) as data:
        tracks = {k:data[k] for k in ('take', 'take_age', 'pose', 'clip', 'tick', 'fps')}
    with np.load(args.reference) as ref:
        if args.live:
            with np.load(args.live) as live:
                before, air = live['skin'], live['air']
        else:
            if not all(np.array_equal(tracks[k], ref[k]) for k in ('clip','tick')):
                raise ValueError("Track order differs from the fitted reference")
            before = ref['skin']
            # All recorded wash samples and exits are grounded. The live
            # solver option supplies its exact airborne signal for all poses.
            air = np.zeros(len(before))
        if before.shape != (len(tracks['clip']),87,4,4) or tracks['fps'] != 60:
            raise ValueError("Expected a matching 60 Hz palette")
    checks = ROOT/'checks'
    checks.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=checks) as temp:
        work = Path(temp)
        after = playback(work, args.unity, tracks, before, air)
        changed = check(tracks, before, after)
        print(f"{len(changed)} changed of {len(after)} poses")
        if args.contacts:
            from continuity import prepare
            from recorded import replay
            from verify import Surface, compile_contact
            mesh = prepare(args.reference.parent, partial=True)
            surface = Surface(mesh.parts, compile_contact(work/'contact.so'))
            for i in changed:
                points, field = replay(mesh, after[i])
                errors = surface.report(points, field, [], 0)['errors']
                if errors:
                    raise ValueError(f"Surface failure at {tracks['clip'][i]} {tracks['tick'][i]} {errors}")
            print("All changed poses passed static surface checks")


if __name__ == '__main__':
    main()
