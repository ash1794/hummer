"""Offline articulation tests. These clips have no dependency on player takes."""

from dataclasses import asdict
import numpy as np
from scipy.optimize import brentq
from rig import Controls, smooth

FPS = 24


def squat(rig, name, drop):
    # In the sagittal plane, solve flexion for the required reach,
    # then rotate the whole chain and counter-rotate the pad to level.
    pts = rig.origins[rig.groups[name],1:]
    fore = name.startswith('fore')
    target = complex(*(pts[-1]-pts[0])) + 1j*drop
    steps = np.diff(pts,axis=0) @ np.array([1,1j])
    amounts = -np.linspace(0,1,len(steps)) if fore else np.array([0,1,.16])
    def tip(bend):
        return steps @ np.exp(1j*amounts*bend)
    flex = brentq(lambda t:abs(tip(t))-abs(target),0,2.35)
    root = np.angle(target/tip(flex))
    if fore:
        return (np.degrees(root), -np.degrees(flex), np.degrees(flex-root), 0)
    return (np.degrees(root), np.degrees(flex), -np.degrees(.84*flex), -np.degrees(root+.16*flex), 0)


def motion(rig, *, wash_pitch=41.0):
    """Yield a whole timeline, including reversals, with no jumps between tests."""
    base = previous = Controls()
    events = [
        ('Bind', 1, base),
        ('Look left', 18, Controls(head=(0,0,62))),
        ('Look right', 30, Controls(head=(0,0,-62))),
        ('Chin up', 16, Controls(head=(-22,0,-42))),
        ('Centre', 15, base),
        ('Tuck', 18, Controls(head=(52,0,0))),
        ('Turn under left', 14, Controls(head=(52,-4,32))),
        ('Turn under right', 24, Controls(head=(52,4,-32))),
        ('Neck release', 18, base),
    ]
    for side, sign in [('L',1),('R',-1)]:
        arm = 'fore_'+side.lower()
        leg = 'rear_'+side.lower()
        hip = (-18,28,-21,5,.18) if sign>0 else (-15,17,-18,10,.24)
        extend = (11,8,-16,-9,.10) if sign>0 else (10,25,-26,-10,.30)
        events += [
            ('Reach '+side, 14, Controls(**{arm:(-25,-25,35,.10)})),
            ('Plant '+side, 14, base),
            ('Retract '+side, 12, Controls(**{arm:(16,3,-21,.10)})),
            ('Elbow regression '+side, 18, Controls(**{arm:(10,-92,49,.22)})),
            ('Raise '+side, 12, Controls(**{arm:(-5,-98,38,.21)})),
            # The deeper tuck clears naked skin but jams the toe guard
            # hairs into the chin. Preserve full flexion in Tuck and turns.
            ('Wash '+side, 20, Controls(head=(wash_pitch,-3*sign,14*sign), tail=(28,36*sign,15),
                                         **{arm:(-10,-98,22,.21)})),
            ('Break contact '+side, 12, Controls(head=(28,0,-12*sign), tail=(32,10*sign,15),
                                                 **{arm:(-4,-85,36,.20)})),
            ('Lower '+side, 20, base),
            ('Hip flex '+side, 15, Controls(**{leg:hip})),
            ('Hip settle '+side, 15, base),
            ('Hock extension '+side, 15, Controls(**{leg:extend})),
            ('Return '+side, 15, base),
        ]
    events += [
        ('Tail high', 24, Controls(tail=(69,70,45))),
        ('Tail sweep', 30, Controls(tail=(60,-45,21))),
        ('Tail release', 22, base),
        ('Diagonal left', 18, Controls(head=(17,-5,31), fore_l=(-19,-20,27,.13),
                                       rear_r=(-15,17,-18,10,.24), tail=(33,-27,15))),
        ('Diagonal transfer', 14, base),
        ('Diagonal right', 18, Controls(head=(13,6,-29), fore_r=(-19,-20,27,.13),
                                        rear_l=(-18,28,-21,5,.18), tail=(31,30,13))),
        ('Interrupt', 10, Controls(head=(15,1,-4), fore_r=(-9,-9,13,.09),
                                   rear_l=(-9,14,-10,2,.11), tail=(17,9,6))),
        ('Resume', 12, Controls(head=(13,6,-29), fore_r=(-19,-20,27,.13),
                                rear_l=(-18,28,-21,5,.18), tail=(31,30,13))),
        ('Rest', 16, base),
        ('Load pads', 16, Controls(root=(0,0,-.70),head=(17.5,0,0),tail=(17.5,-12.6,7))),
        ('Unweight', 20, base),
    ]
    for label, count, goal in events:
        for step in range(1,count+1):
            u = smooth(step/count)
            controls = Controls(**{k: tuple((1-u)*np.array(getattr(previous,k))+u*np.array(v))
                                   for k,v in asdict(goal).items()})
            if label.startswith('Retract'):
                # Lift off the pad plane before drawing the paw backward.
                joint = 'fore_'+label[-1].lower()
                a,b,c,lift = getattr(controls, joint)
                setattr(controls, joint, (a,b,c,lift+.12*u*(1-u)))
            if controls.root[2] < 0:
                for name in ('fore_l','fore_r','rear_l','rear_r'):
                    setattr(controls,name,squat(rig,name,-controls.root[2]))
            yield label, step, count, controls
        previous = goal
