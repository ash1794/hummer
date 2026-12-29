"""Isolated one-paw balance exercise for the fitted Hummer rig.

Positive lateral displacement is towards the cat's left. The baseline
and loaded take share the gesture and the same pad contact schedule.
"""
from dataclasses import dataclass

import numpy as np

from rig import Controls, Rig, smooth


@dataclass
class BalanceControls(Controls):
    support: float = 0.0
    unloaded: float = 0.0


class BalanceRig(Rig):
    def transforms(self, controls):
        local, move, matrix = super().transforms(controls)
        amount = controls.support
        if not amount:
            return local, move, matrix
        if abs(amount)>1. or not 0 <= controls.unloaded <= 1:
            raise ValueError("Invalid weight transfer")
        # The barrel and shoulder move towards the planted leg. The
        # hip and tail lag. Keep every planted wrist and foot still.
        shift = np.array([amount*.306, .041*abs(amount), -.061*abs(amount)])
        delta = np.zeros_like(move)
        delta[0] = shift*.70
        delta[self.groups['head']] = np.linspace(.74, 1., len(self.groups['head']))[:,None]*shift
        for side, sign in (('l',1),('r',-1)):
            fore = self.groups['fore_'+side]
            free = controls.unloaded if amount*sign < 0 else 0.
            anchored = 1.-smooth(np.linspace(0.,1.,len(fore))/.92)
            delta[fore] = (anchored+(1.-anchored)*free)[:,None]*shift
            delta[self.groups['rear_'+side][0]] = .26*shift
        delta[self.groups['tail']] = .24*shift
        # Convert desired world-space offsets into the parent's local
        # coordinates so the authored bones survive a Blender round trip.
        for i, parent in enumerate(self.parents):
            if parent < 0:
                move[i] += delta[i]
            else:
                move[i] += matrix[parent,:3,:3].T @ (delta[i]-delta[parent])
        matrix[:,:3,3] += delta
        return local, move, matrix


def lift(side='R', loaded=True):
    if side not in ('R','L'):
        raise ValueError("Use R or L")
    sign = 1 if side=='L' else -1
    # One short hold in the middle. Transfer precedes lift and remains
    # until after the toes return to the floor.
    keys = [
        (1,  (0,0,0,0),       (0,0,0),     0.,0.),
        (10, (0,0,0,0),       (5,-1,1),    .73,0.),
        (16, (-4,-19,14,.13),  (9,-1,3),    .95,.45),
        (25, (-5,-95,36,.21),  (16,-2,6),   1.,1.),
        (36, (-10,-98,22,.21), (39,-3,14),  .96,1.),
        (42, (-9,-97,25,.21),  (38,-3,14),  .95,1.),
        (52, (-4,-86,34,.21),  (22,-2,8),   .90,1.),
        (60, (-4,-19,14,.13),  (11,-1,5),   .86,.45),
        (66, (0,0,0,0),       (5,-1,2),    .67,0.),
        (76, (0,0,0,0),       (0,0,0),     0.,0.),
    ]
    # Use slope-limited interpolation to avoid a stop at each key.
    from scipy.interpolate import PchipInterpolator
    fields = [(*paw,*head,weight,free) for _,paw,head,weight,free in keys]
    curve = PchipInterpolator([k[0] for k in keys], fields)
    for tick in range(1,77):
        row = curve(tick)
        if tick == 76:
            row = np.zeros(9)
        head = tuple(row[4:7]*[1,sign,sign])
        ctrl = BalanceControls(head=head, support=-sign*row[7] if loaded else 0.,
                               unloaded=row[8])
        setattr(ctrl,'fore_'+side.lower(),tuple(row[:4]))
        yield 'Balance '+side,tick,76,ctrl
