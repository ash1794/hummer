"""Post-IK anatomical guides for the 87-handle standing body.

All offsets use the registered sculpt basis. The same unlabelled joint pose
always gives the same targets. Limb station 2 marks the elbow or stifle,
station 8 or 6 the carpus or hock, and station 10 the rigid paw.
"""

from dataclasses import dataclass

import numpy as np
from scipy.spatial.transform import Rotation

from rig import smooth

LIMBS = ('rear_r','rear_l','fore_r','fore_l')
PAWS = (26,40,54,68)


@dataclass(frozen=True)
class Posture:
    seat: float
    prone: float
    airborne: float
    wash: float
    landing: float
    low: float
    twist: float
    raised: tuple

    @property
    def strengths(self):
        return self.seat,self.prone,self.airborne,self.wash,self.landing


def measure(p, rot):
    """Smooth posture factors based on support, bank, reach and head angle."""
    front, rear = p[[54,68]], p[[26,40]]
    shoulder = p[[41,55],2].mean()
    hip = p[[13,27],2].mean()
    bank = abs(rot[0,2,0])
    upright = smooth((.5-bank)/.35)
    seat = smooth((2.80-hip)/.66)*upright*smooth((.35-rear[:,2].max())/.31)
    low = smooth((4.64-shoulder)/2.11)*seat
    prone = smooth((3.02-shoulder)/1.11)*upright*smooth((.34-front[:,2].max())/.28)
    span = rear[:,1].mean()-front[:,1].mean()
    tilt = abs(rear[:,2].mean()-front[:,2].mean())
    airborne = smooth((span-12.2)/3.)*smooth((p[list(PAWS),2].min()-.1)/1.28)
    airborne *= smooth((2.6-tilt)/1.7)
    held = smooth((front[:,2].max()-2.45)/1.75)
    wash = smooth((rot[2,2,1]-.35)/.37)*seat*held
    landing = (smooth((4.40-shoulder)/1.21)*smooth((hip-2.70)/.72)*
               smooth((.35-front[:,2].max())/.31)*smooth((.42-bank)/.31))
    twist = smooth((.05-rot[2,1,1])/.65)
    raised = tuple(smooth((front[:,2]-2.9)/2.1)*wash)
    return Posture(seat,prone,airborne,wash,landing,low,twist,raised)


def unit(v):
    return v/max(np.linalg.norm(v),1.e-12)


def pitch(angle):
    return Rotation.from_rotvec([angle,0,0]).as_matrix()


def bend(a, b, proximal, distal, pole):
    """Two-link construction. Allow proportional extension beyond full reach."""
    e = b-a
    distance = np.linalg.norm(e)
    if distance < 1.e-9 or min(proximal,distal) <= 0:
        raise ValueError('Degenerate limb guides')
    axis = unit(e)
    stretch = max(1,distance/(.985*(proximal+distal)))
    ra,rb = stretch*proximal,stretch*distal
    forward = (distance*distance+ra*ra-rb*rb)/(2*distance)
    height = np.sqrt(max(0,ra*ra-forward*forward))
    return a+forward*axis+height*unit(pole-axis*(pole@axis))


def chain(lengths, joints, wrist, weight):
    """Place skin stations by distance along the upper, lower and distal bones."""
    stations = (0,2,wrist,10)
    line = np.empty((11,3),float)
    for i,j,a,b in zip(stations,stations[1:],joints,joints[1:]):
        t = (lengths[i:j+1]-lengths[i])/(lengths[j]-lengths[i])
        line[i:j+1] = a+t[:,None]*(b-a)
    line[1:-1] = weight*line[:-2]+round(1-2*weight,2)*line[1:-1]+weight*line[2:]
    return line


def folded(k, side, low, paw):
    """Separate a folded tibia from the planted metatarsus, or rest an elbow."""
    if k < 2:
        x = np.array([.17,.67,1.10,1.17,1.08,.89,.60,.34,.14,.07,0.])*side
        y = np.array([1.48,1.01,.39,.46,.91,1.51,2.00,1.79,1.16,.57,0.])
        z = np.array([2.38,2.07,1.69,1.39,1.14,.91,.67,.42,.24,.23,.47])
        if k == 0:
            y *= .91
        y += low*np.array([-.46,-.64,-.73,-.72,-.57,-.46,-.31,-.16,-.08,-.04,0])
        z += np.array([.27,.58,.84,.70,.42,.18,.03,.06,.07,.05,.0])*low
        x += np.array([.16,.34,.46,.43,.33,.28,.15,.04,.0,.0,.0])*side*low
    else:
        x = np.array([.38,.66,.89,1.01,1.06,1.02,.86,.62,.31,.08,0.])*side
        y = np.array([3.24,3.51,3.48,3.21,2.69,2.25,1.78,1.29,.82,.46,0.])
        z = np.array([1.94,1.35,.82,.57,.48,.43,.41,.38,.39,.43,.43])
    line = np.column_stack([x,y,z-paw[2]])+paw
    line[-1] = paw
    return line


def land(k, side, lengths, current, pelvis):
    if k < 2:
        # Let the stifle travel forwards and out as the pelvis gets lower.
        lead = smooth((pelvis[1]+1.38-current[-1,1])/1.03)
        x = np.array([.07,.24,.49,.49,.42,.30,.20,.13,.08,.03,0])*side
        y = np.array([.11,-.12,-.48,-.54,-.29,.10,.45,.35,.22,.08,0.])
        z = np.array([.18,.24,.35,.32,.29,.19,.04,.04,.04,.03,0.])
        return current+np.column_stack([x,y,z])*(.39+.61*lead)
    origin = current[0]+[.05*side,.09,.16]
    paw = current[-1]
    wrist = paw+[.01*side,.58,.44]
    pole = np.array([.44*side,1.,-.46])
    shoulder = origin+[0,-.30,.81]
    elbow = bend(shoulder,wrist,lengths[2]+.84,.92*(lengths[8]-lengths[2]),pole)
    return chain(lengths,(origin,elbow,wrist,paw),8,.16)


def reach(k, side, lengths, current, source):
    if k >= 2:
        origin = current[0]+[.13*side,.13,.03]
        paw = source+[.09*side,-.27,1.42-.17*side]
        wrist = paw+[0,.76,.41]
        station = 8
        angle = .23 if k == 2 else .07
        pole = np.array([.13*side,.28,-1.0])
    else:
        origin = current[0]+[.08*side,-.1,0]
        paw = source+[.02*side,1.10,.47+.11*side]
        wrist = paw+[0,-1.37,1.30]
        station = 6
        angle = 1.87
        pole = np.array([.08*side,-.54,-1.0])
    joint = bend(origin,wrist,lengths[2],lengths[station]-lengths[2],pole)
    return chain(lengths,(origin,joint,wrist,paw),station,.2),pitch(angle)


def frame(line):
    a = np.array([unit(v) for v in np.gradient(line,axis=0)])
    b = np.array([unit(v) for v in np.cross(a,[1.,0,0])])
    return np.stack([np.cross(b,a),b,a],axis=2)


def limb_targets(s, p, q, r, mode):
    for k,(group,paw) in enumerate(zip(LIMBS,PAWS,strict=True)):
        ids = s.groups[group]
        side = 1 if k%2 else -1
        q0,r0 = q[ids],r[ids]
        planted = r0[-1]
        if mode.airborne:
            amount = mode.airborne
            line,planted = reach(k,side,s.distances[k],q0,p[paw])
        elif mode.landing:
            amount = mode.landing
            if k < 2:
                amount *= smooth((.54-p[paw,2])/.40)
            if not amount:
                continue
            line = land(k,side,s.distances[k],q0,q[4])
        else:
            amount = mode.seat if k < 2 else mode.prone
            if not amount:
                continue
            line = folded(k,side,mode.low,q0[-1])
        pivots = frame(line)@s.bind_frames[k].transpose(0,2,1)
        pivots[-1] = planted
        q[ids] = q0+amount*(line-q0)
        turn = Rotation.from_matrix(pivots@r0.transpose(0,2,1)).as_rotvec()
        r[ids] = Rotation.from_rotvec(turn*amount).as_matrix()@r0
        if mode.airborne:
            # The interpolated paw pitch can put a rigid toe below the
            # original support plane just after lift-off. Recompute it here.
            end = ids[-1]
            low = ((s.v[s.soles[group]]-s.origins[end])@r[end,2]).min()
            q[end,2] = max(q[end,2],s.mesh.floor-low)


def forearm_clearance(s, p, q):
    """Let a rising forearm pass in front of the upper arm in a tight fold.

    Both arms use their own shoulder, elbow and wrist stations. The guide
    fades out as the wrist extends, the front drops or a paw takes weight.
    Shoulder, carpus and paw anchors retain their recorded targets.
    """
    free = smooth((p[list(PAWS),2].min()-.12)/.78)
    if not free:
        return
    for group,paw,side in zip(LIMBS[2:],PAWS[2:],(-1,1),strict=True):
        shoulder,elbow,wrist = p[[paw-13,paw-9,paw-5]]
        axis = wrist-shoulder
        fold = smooth((2.40-np.linalg.norm(axis))/1.10)
        rise = smooth((wrist[2]-elbow[2]+.40)/.90)
        lift = smooth((shoulder[2]-4.60)/1.50)
        weight = free*fold*rise*lift
        if weight:
            # Direct the middle of the radius forward and slightly out.
            # A soft denominator keeps a collapsed limb well defined.
            offset = axis+np.array([.59*side,0.,-.22])
            offset *= .16*weight/np.sqrt(offset@offset+.25)
            arc = np.array([.04,.28,.68,1.,1.,.72])
            q[s.groups[group][2:8]] += arc[:,None]*offset


def hind_clearance(s, p, q, bank):
    """Guide the upper legs past one another during a change of support."""
    lean = smooth((abs(bank)-.36)/.26)
    if not lean:
        return
    thigh = np.array([.46,.90,1.,.81,.39,.09])[:,None]
    calf = np.array([.07,.29,.72,1.,.81,.10])[:,None]
    free = smooth((p[list(PAWS[:2]),2].min()-.10)/.43)
    for k,side in enumerate((-1,1)):
        ids = s.groups[LIMBS[k]]
        paw = p[PAWS[k]]
        # While the far foot bears weight, keep the free stifle outside
        # the lower abdomen as the pelvis rotates across it.
        step = lean*(1.-free)*smooth((paw[2]-.07)/.39)
        lower = smooth((-side*bank-.36)/.26)
        q[ids[:6]] += step*lower*thigh*np.array([.17*side,-.06,.12])

        # On the side, raise the upper knee and allow the lower calf
        # to lift away from a folded metatarsus. Keep both pads free.
        above = smooth((side*bank-.67)/.26)
        q[ids[:6]] += free*above*thigh*np.array([.04*side,-.04,.095])
        stifle = p[PAWS[k]-9]
        fold = smooth((2.85-np.linalg.norm(stifle-paw))/1.08)
        q[ids[1:7]] += free*lower*fold*calf*np.array([-.075*side,0.,.145])


def targets(s, p, q, r, mode):
    """Place the pole targets before the paw-paw and chin clearance solves."""
    limb_targets(s,p,q,r,mode)
    forearm_clearance(s,p,q)
    hind_clearance(s,p,q,r[4,2,0])
    seat,prone,_,wash,landing = mode.strengths
    neck = s.groups['neck']
    q[neck,2] -= wash*np.array([.12,.35,.70,.98,1.07,1.02,.61,.23,0])
    q[:5,2] -= seat*np.array([0.,.08,.19,.46,.84])
    q[:4,2] += landing*np.array([.08,.1,.03,0])
    q[:4,1] -= landing*np.array([.13,.075,.03,0])
    q[:5,2] += mode.low*np.array([0.,.04,.17,.09,.74])
    shift = .66*(seat-mode.low)*(q[[24,35],1].mean()+1.55-q[4,1])
    q[:5,1] += shift*np.array([0,.1,.42,.76,1.])
    q[neck,1] += wash*np.linspace(.0,.64,9)
    q[neck,2] -= wash*np.linspace(.03,.12,9)
    q[0,1] -= .38*wash
    for k in (2,3):
        hand = smooth((p[PAWS[k],2]-3.7)/1.85)
        ids = s.groups[LIMBS[k]]
        side = 1 if k == 3 else -1
        q[ids,1] += hand*wash*np.linspace(.07,.64,11)
        q[ids,2] -= hand*wash*np.linspace(.0,.12,11)
        q[ids,1] += hand*wash*np.array([.18,.41,.56,.54,.45,.37,.25,.14,.03,0.,0.])
        q[ids,0] += hand*wash*side*np.array([.03,.12,.28,.31,.29,.24,.19,.12,.03,0.,0.])
        q[ids,2] -= hand*wash*np.array([0,.05,.15,.18,.16,.11,.08,.05,.03,0.,0.])
    q[neck,2] += prone*np.array([.63,.84,1.03,1.17,.99,.74,.41,.17,0])
    q[neck,1] += prone*np.linspace(0,.73,9)
    q[:3,1] -= prone*np.array([.37,.26,.13])
    q[:3,2] += prone*np.array([.79,.19,-.11])
    # Rock the head around the chin as the arms take its weight.
    if prone:
        pivot = np.array([0.,-3.41,8.20])-s.origins[s.head]
        tip = q[s.head]+r[s.head]@pivot
        r[neck] = np.array([pitch(.17*prone*w)@r[j] for j,w in zip(neck,np.linspace(.1,1,9))])
        q[neck] += np.linspace(.08,1,9)[:,None]*(tip-r[s.head]@pivot-q[s.head])
    q[neck,2] -= prone*np.linspace(0,.30,9)


class Surfaces:
    """Small soft surface constraints in the reduced strain metric.

    A row of H evaluates a patch mean or a joint difference. W maps its
    residual back to the affine handles. Zero rows on all four paws and
    the skull keep the rigid supports fixed throughout these corrections.
    """

    def __init__(self, solver):
        s = self.s = solver.s
        mat = solver.M.copy()
        mat[solver.hard,:] = 0
        mat[:,solver.hard] = 0
        mat[solver.hard,solver.hard] = 1
        self.inv = np.linalg.inv(mat)
        self.inv[solver.hard] = 0
        pairs = []
        for k,g in enumerate(LIMBS):
            ids = s.groups[g]
            pivots = ids[0],ids[2],ids[6 if k<2 else 8],ids[10]
            pairs.extend(zip(pivots,pivots[1:]))
        i,j = np.array(pairs).T
        self.lengths = np.linalg.norm(s.origins[j]-s.origins[i],axis=1)
        D = np.eye(s.n*4)
        self.springs = self.guide(D[4*j+3]-D[4*i+3],[11,11,8]*4)
        self.seat = self.guide([self.spot(p) for p in (
            [.29,9.,5.88],[-.29,9.,5.88],[.88,8.9,5.62],[-.88,8.9,5.62])],[49,49,10,10])

        def midline(yz):
            return np.array([self.spot([0,y,z]) for y,z in yz])

        self.drape = self.guide(midline([(.44,8.34),(.08,8.51),(-.19,8.8)]),[5,10,5])
        self.neck = self.guide(midline([
            (-.83,9.84),(-.68,9.54),(-.45,9.12),(-.13,8.7),(.20,8.43),
            (.63,8.23),(1.18,8.13)]),[10,21,24,24,21,15,12])
        self.refs = midline([(-1.075,10.14),(1.64,8.08)])
        self.ventral = self.guide(midline([
            (-1.91,7.77),(-1.73,7.14),(-1.58,6.84),(-1.38,6.53),
            (-1.16,6.22),(-.97,5.86)]),[5,9,9,9,7,5])
        self.lap = self.guide(midline([
            (3.45,4.35),(4.09,4.41),(4.51,4.43),(5.1,4.50),
            (5.57,4.67),(6.1,4.89)]),[4,10,11,8,5,3])

        def rear(offsets):
            rows = []
            for side,g in ((-1,'rear_r'),(1,'rear_l')):
                for j,dx,dy,dz in offsets:
                    anchor = s.origins[s.groups[g][j]]
                    rows.append(self.spot(anchor+[dx*side,dy,dz]))
            return rows

        self.upper = self.guide(rear([
            (1,.45,.71,-.10),(2,.51,.48,-.14),(3,.39,.58,-.11),
            (4,.32,.44,.03),(5,.19,.50,.04)]),[8,10,9,7,6]*2)
        self.soles = self.guide(rear([
            (6,.16,.46,-.17),(7,.15,.32,-.06),(8,.08,.33,.19),
            (9,.09,.31,.17)]),[90,220,175,88]*2)
        self.calf = self.guide(rear([
            (4,.12,-.56,-.15),(5,.18,-.57,.01),(5,-.18,.58,.09)]),[8,10,6]*2)

    def spot(self, point):
        d = np.linalg.norm(self.s.v-point,axis=1)
        ids = np.flatnonzero(d<=d.min()+.17)
        return self.s.A[ids].mean(axis=0).A1

    def guide(self, spots, stiffness):
        H = np.asarray(spots)
        W = self.inv@H.T
        return H,W@np.linalg.inv(np.diag(1/np.array(stiffness))+H@W)

    def stretch(self, x, mode):
        """Restore soft limb lengths with independent support on each side."""
        if not max(mode.strengths):
            return
        seat,nap,leap,_,rebound = mode.strengths
        a,b = mode.raised
        H,W = self.springs
        weights = np.array([.31*seat+.66*rebound+.46*leap,.21*seat+.59*rebound+.5*leap,
                            .04*seat+.32*nap+.79*a+.57*rebound+.61*leap,
                            .04*seat+.47*nap+.79*b+.57*rebound+.61*leap])
        vec = H@x
        length = np.linalg.norm(vec,axis=1)
        shift = np.clip(self.lengths-length,-.48,.54)*np.repeat(weights,3)
        x += W@(vec*(shift/np.maximum(length,1e-6))[:,None])

    def collar(self, x, mode):
        """Drape the nape from the skull onto the shoulder and support the throat."""
        if not mode.prone:
            return
        H,W = self.neck
        a,b = self.refs@x
        phase = np.array([.067,.136,.215,.332,.491,.680,.850])[:,None]
        arc = a+phase*(b-a)
        arc[:,2] -= .07*np.sin(np.pi*phase[:,0]**.71)
        x += mode.prone*(W@((arc-H@x)*[.45,.66,1.]))
        H,W = self.ventral
        position = H@x
        x[:,0] -= .76*mode.prone*W@position[:,0]
        x[:,2] += .85*mode.prone*W@(np.array([1.28,1.14,1.05,.94,.84,.70])-position[:,2])

    def apply(self, x, mode):
        if mode.seat:
            H,W = self.seat
            z = x[:,2]
            dst = np.array([.27,.32,.86,.89])+mode.prone*np.array([.61,.61,.32,.32])
            z += mode.seat*W@(dst-H@z)
        if mode.prone:
            self.collar(x,mode)
            _,W = self.drape
            x[:,2] += mode.prone*W@np.array([.63,.84,.45])

    def press(self, x, mode):
        """Transfer weight to the folded hind legs before the final strain pass."""
        seat,low = mode.seat,mode.low
        z = x[:,2]
        H,W = self.seat
        z += (seat-low)*W@(np.array([.3,.32,.83,.85])-H@z)
        _,W = self.upper
        gain = .86*seat-.42*low
        x[:,1] += gain*W@np.tile([.23,.60,.70,.64,.34],2)
        z += gain*W@np.tile([.13,.24,.43,.49,.23],2)
        H,W = self.lap
        z += low*W@(np.array([.055,.06,.12,.25,.55,.92])-H@z)
        if low:
            b = x.reshape(-1,4,3)
            for base,sign in [(14,-1),(25,1)]:
                b[base+1:base+5,0,2] -= low*sign*np.array([.10,.20,.21,.08])
                b[base+1:base+5,3,2] += low*np.array([.07,.135,.08,.03])
        H,W = self.soles
        z += .95*seat*W@(np.tile([.09,.02,.025,.26],2)-H@z)
        H,W = self.calf
        z += .23*seat*W@(np.tile([.40,.33,1.22],2)-H@z)
