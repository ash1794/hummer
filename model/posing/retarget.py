"""Fit the standing cage to Hummer's recorded, post-IK actor-space matrices.

The source has 116 joints, including facial detail. The body uses measured
spine, head, limbs and tail. All trajectories depend on the pose itself so
the same mapping can run on a live sample. There are no action-name gates.
"""

import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial.transform import Rotation

import pose_guides as guides
from pose_guides import LIMBS, PAWS
from rig import Rig, smooth
from verify import Surface


AXES = np.array([[-1,0,0], [0,0,-1], [0,1,0]], float)
SCALE = 8.304/.38931


def normal(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1.e-15)


def rotation(matrices):
    """Closest proper rotation for each 3 × 3 block."""
    u,_,v = np.linalg.svd(matrices)
    u[:,:,2] *= np.sign(np.linalg.det(u@v))[:,None]
    return u@v


def frame(direction, lateral):
    z = normal(direction)
    y = normal(np.cross(z,lateral))
    if np.min(np.linalg.norm(y,axis=1)) < .99:
        raise ValueError('Cannot frame a zero segment or a parallel lateral axis')
    return np.stack([np.cross(y,z),y,z],axis=2)


def vdot(matrix, vector):
    return np.einsum('nij,nj->ni',matrix,vector)


def transport(path, lateral):
    """Parallel transport along the tail without twisting around vertical."""
    tangent = normal(np.gradient(path,axis=0))
    x = np.empty_like(tangent)
    x[0] = lateral
    for i in range(1,len(path)):
        v = x[i-1]-tangent[i]*(x[i-1]@tangent[i])
        if np.linalg.norm(v) < 1.e-10:
            raise ValueError('Degenerate tail section')
        x[i] = v/np.linalg.norm(v)
    return frame(tangent,x)


def uncoil(path, lengths):
    """Keep the outer third from folding into a hairpin as the tip changes sides.

    The source can move a curled tip through its own previous path in one
    tick. Local averaging shortens the inner links of that arc to almost
    zero. Blend toward a forward cone where the minimum link is compressed,
    passing curvature down the chain instead of flipping its tangent frame.
    """
    d = np.diff(path,axis=0)
    i = 2*len(d)//3
    ratio = np.min(np.linalg.norm(d[i:],axis=1)/lengths[i:])
    if ratio >= .77:
        return path
    weight = smooth((.77-ratio)/.38)
    for j in range(i,len(d)):
        tangent = normal(d[j-1])
        v = d[j]/lengths[j]
        along = np.dot(tangent,v)
        guided = max(.78,along)*tangent + .31*(v-along*tangent)
        arc = normal(guided)*np.clip(np.linalg.norm(guided),.78,1.02)
        d[j] += weight*lengths[j]*(arc-v)
    path[i+1:] = path[i]+np.cumsum(d[i:],axis=0)
    return path


class Tracks:
    def __init__(self, source):
        with np.load(source) as data:
            d = self.d = {key:data[key] for key in ('pose','tick','clip','names','fps')}
        if d['pose'].shape != (len(d['clip']),116,4,4) or not np.isfinite(d['pose']).all():
            raise ValueError('Expected finite, actor-relative 116-joint matrices')
        expected = {0:'Spine',2:'Head',69:'Tail 0',97:'Tail 28',100:'Ribcage',101:'Lumbar'}
        for k,paw in enumerate(PAWS):
            expected[paw-13] = 'Shoulder' if k>=2 else 'Thigh'
            expected[paw-9] = 'Elbow' if k>=2 else 'Stifle'
            expected[paw-5] = 'Wrist' if k>=2 else 'Hock'
            expected[paw] = 'Paw'
        if any(d['names'][i]!=name for i,name in expected.items()):
            raise ValueError('Unexpected source joint order')
        self.reg = ref = self.where('registration',89)
        self.p = d['pose'][:,:,:3,3] @ AXES.T * SCALE
        self.origin = self.p[ref,[54,68]].mean(0)
        self.p -= self.origin
        self.rot = AXES @ d['pose'][:,:,:3,:3] @ AXES.T
        self.base = rotation(self.rot[ref])

    def where(self, name, tick):
        matches = np.flatnonzero((self.d['clip']==name)&(self.d['tick']==tick))
        if len(matches)!=1:
            raise ValueError(f'Expected exactly one {name} sample at tick {tick}')
        return int(matches[0])

    def pose(self, index):
        return self.p[index], rotation(self.rot[index]) @ self.base.transpose(0,2,1)


class Candidate:
    """Four-weight skin with a rigid head, rigid pad soles and affine sleeves."""

    def __init__(self, tracks, parts, contact_library):
        self.tables, self.parts = tracks, parts
        self.mesh = m = Surface(parts,contact_library)
        self.v, self.f = m.v, m.f
        self.body = body = parts['body']
        self.r = rig = Rig(body)
        self.names, self.origins, self.groups = [], [], {}
        self.hard = []
        self.hsrc = tracks.p[tracks.reg]
        self.head_rest = np.array([0,-2.115,9.499])
        self.limb_stations = []
        self.w = np.zeros((len(m.v),5+len(rig.groups['head'])+44+len(rig.groups['tail'])))

        trunk = np.array([[0,.45,6.55], [0,2.5,6.51], [0,4.1,6.62], [0,5.6,6.71], [0,7.46,6.55]])
        self.add('trunk',trunk)
        self.chain(self.groups['trunk'],np.interp(m.v[:,1],trunk[:,1],np.arange(5)),np.ones(len(m.v)))
        ids = rig.groups['head']
        self.add('neck',rig.origins[ids])
        s = (m.v-[0,.075,6.91]) @ [0,-.584,np.sqrt(1-.584**2)]
        # Continue soft support behind the cranium and onto the throat.
        tangent = (m.v-[0,.075,6.91]) @ [0,np.sqrt(1-.584**2),.584]
        dorsal = smooth((tangent+.21)/.83)*smooth((m.v[:,1]+1.222)/.50)
        s *= 1-.212*dorsal*smooth((s-.72)/1.60)
        throat = smooth((-.16-tangent)/.99)*smooth((-.34-m.v[:,1])/.63)
        s += throat*.18*np.maximum(0.,2.47-s)
        self.chain([0]+self.groups['neck'],np.interp(s,[0,2.47],[0,len(ids)]),(s>0).astype(float))
        self.head = self.groups['neck'][-1]
        self.hard.append(self.head)
        for k,g in enumerate(LIMBS):
            self.bind_limb(k,g)
        self.bind_tail()
        self.origins = np.asarray(self.origins)
        self.n = len(self.origins)
        expected = dict(trunk=5,neck=9,rear_r=11,rear_l=11,fore_r=11,fore_l=11,tail=29)
        start = 0
        for group,count in expected.items():
            if self.groups[group]!=list(range(start,start+count)):
                raise ValueError(f'Unexpected handle layout for {group}')
            start += count
        legs = [self.origins[self.groups[g]] for g in LIMBS]
        self.distances = [np.r_[0,np.linalg.norm(np.diff(line,axis=0),axis=1).cumsum()]
                          for line in legs]
        self.bind_frames = [guides.frame(line) for line in legs]
        self.pack()
        self.ref_limb = [self.src_curve(self.hsrc,k) for k in range(4)]
        self.tail_len = np.linalg.norm(np.diff(self.origins[self.groups['tail']],axis=0),axis=1)
        self.supports()

    def add(self, name, points):
        self.groups[name] = []
        for j,point in enumerate(points):
            self.groups[name].append(len(self.names))
            self.names.append(f'{name}_{j}')
            self.origins.append(point)

    def chain(self, ids, param, amount):
        w = self.w[:len(param)]
        i = np.minimum(param.astype(int),len(ids)-2)
        f = param-i
        rows = np.arange(len(param))
        w *= 1-amount[:,None]
        w[rows,np.array(ids)[i]] += amount*(1-f)
        w[rows,np.array(ids)[i+1]] += amount*f

    def bind_limb(self, k, group):
        front, side = k>=2, group[-1].upper()
        sleeve = ('Foreleg.' if front else 'Hindleg.')+side
        toes = ('Front paw.' if front else 'Rear paw.')+side
        h = self.r.height(self.body,sleeve)
        ids = np.unique(self.f[np.isin(self.mesh.zones,[sleeve,toes])])
        # Pair section heights on the cage with fractional source stations
        # between the post-IK shoulder or hip (0) and the paw (13).
        if front:
            z = np.array([5.4,4.85,4.25,3.81,3.34,2.8,2.22,1.64,1.14,.78,.43])
            u = np.array([1,2.4,4,4.6,5.2,5.9,6.5,7.25,8,10,13])
        else:
            z = np.array([5.6,4.94,4.32,3.82,3.38,2.96,2.38,1.88,1.34,.88,.47])
            u = np.array([1,2.5,4,5,6,7,8,9,10,11,13])
        centers = []
        for height in z:
            band = self.v[ids[np.abs(self.v[ids,2]-height)<.17]]
            if not len(band):
                raise ValueError(f'Missing {group} section at {height}')
            cent = (band.max(0)+band.min(0))*.5
            centers.append([*cent[:2],height])
        self.add(group,centers)
        self.limb_stations.append(u)
        self.hard.append(self.groups[group][-1])
        sign = 1 if k%2 else -1
        amount = smooth((6.92-h)/3.72)*smooth(sign*self.v[:len(h),0]/(.15+.68*smooth((h-3.6)/1.84)))
        self.chain(self.groups[group],np.interp(-h,-z,np.arange(len(z))),amount)

    def bind_tail(self):
        ids = self.r.groups['tail']
        self.add('tail',self.r.origins[ids])
        handles = self.groups['tail']
        for old,new in zip(ids,handles,strict=True):
            w = np.where(self.r.ids==old,self.r.weights,0).sum(1)
            self.w[:len(w),new] = w
        tail = np.unique(self.f[self.mesh.zones=='Tail'])
        remaining = 1-self.w[tail][:,handles].sum(1)
        self.w[tail,:handles[0]] = 0
        self.w[tail,4] = remaining

    def pack(self):
        ids = self.ids = np.argsort(-self.w,axis=1,kind='stable')[:,:4]
        weights = np.take_along_axis(self.w,ids,axis=1)
        del self.w
        if (np.max(abs(1-weights.sum(1)))>1.e-7 or np.min(weights)<0
                or not np.isfinite(weights).all()):
            raise ValueError('Invalid weights or skin needs more than four influences')
        self.weights = weights/weights.sum(1)[:,None]
        # X holds the 3 × 3 basis transposed, then absolute handle position.
        # A @ X therefore evaluates weighted local offsets in one sparse pass.
        local = np.concatenate([self.v[:,None,:]-self.origins[ids],np.ones((*ids.shape,1))],axis=2)
        data = self.weights[:,:,None]*local
        rows = np.repeat(np.arange(len(self.v)),16)
        columns = (ids[:,:,None]*4+np.arange(4)).ravel()
        self.A = csr_matrix((data.ravel(),(rows,columns)),shape=(len(self.v),self.n*4))
        self.anchors = np.r_[self.r.attachments,np.arange(self.mesh.starts[1],len(self.v))]
        for i,sel in [(self.head,self.anchors)]+[(self.groups[g][-1],self.mesh.paws[g]) for g in LIMBS]:
            if not len(sel) or np.any(ids[sel,0]!=i) or np.any(self.weights[sel,0]!=1):
                raise ValueError('The skull or paw has blended rigid landmarks')

    def supports(self):
        # Support in a finite set of directions is conservative for separation.
        z = 1-2*(np.arange(512)+.5)/512
        a = np.arange(512)*np.pi*(3-np.sqrt(5))
        self.directions = np.stack([np.sqrt(1-z*z)*np.cos(a),np.sqrt(1-z*z)*np.sin(a),z],axis=1)
        sel = (self.weights[:,0]>.999)&(self.ids[:,0]==self.head)
        skull = self.v[sel]-self.origins[self.head]
        self.cranium_limit = np.max(skull @ self.directions.T,axis=0)
        self.toe = []
        self.soles = {}
        for g in LIMBS:
            bone = self.groups[g][-1]
            sleeve = np.flatnonzero(np.sum((self.ids==bone)*self.weights,axis=1)>.22)
            self.toe.append(self.v[sleeve]-self.origins[bone])
            self.soles[g] = np.flatnonzero((self.ids[:,0]==bone)&(self.weights[:,0]==1))

    def src_curve(self, p, k):
        q = p[13+k*14:27+k*14]
        return np.array([np.interp(self.limb_stations[k],np.arange(14),v) for v in q.T]).T

    def skin(self, x):
        return self.A@x.reshape(-1,3)

    def palette(self, x):
        """Column-vector matrices acting on the original sculpt coordinates."""
        m = np.broadcast_to(np.eye(4),(self.n,4,4)).copy()
        m[:,:3,:3] = x[:,:3].transpose(0,2,1)
        m[:,:3,3] = x[:,3]-vdot(m[:,:3,:3],self.origins)
        return m.astype('f4')

    def target(self, index):
        """Compute the 87 target transforms from a single sample."""
        return self.guided_target(index)[0]

    def guided_target(self, index):
        p,rot = self.tables.pose(index)
        mode = guides.measure(p,rot)
        return self.map_pose(p,rot,mode),mode

    def map_pose(self, p, rot, mode=None):
        if mode is None:
            mode = guides.measure(p,rot)
        c, a = self.origins, self.hsrc
        q = c.copy()
        r = np.broadcast_to(np.eye(3),(self.n,3,3)).copy()
        body = np.array([100,100,101,101,0])
        r[:5] = rot[body]
        q[:5] = p[body]+vdot(r[:5],c[:5]-a[body])
        head = rot[2]
        skull = p[2]+head@(self.head_rest-a[2])

        # These smooth posture weights are inferred from shoulder and hip
        # heights, limb lift and spine bank. The offsets are in sculpt units.
        dwell = smooth((4.7-p[2,2])/2.45)
        seated = smooth((3.45-p[[13,27],2].mean())/1.4)
        prone = smooth((4.05-p[[41,55],2].mean())/2.1)
        sideways = smooth((abs(rot[0,2,0])-.62)/.30)
        # During a change of support the first paw lands before its partner
        # lifts. The bank keeps the pelvis above both heels through that gap.
        bank = abs(rot[0,2,0])
        transfer = smooth((bank-.05)/.20)*smooth((.66-bank)/.12)
        lift = smooth((p[[26,40],2].max()-.001)/.21)
        stepping = (1-(1-lift)*(1-transfer))*smooth((2.48-p[[13,27],2].mean())/.76)*(1-sideways)
        q[:5,2] -= np.array([0,.02,.13,.39,.70])*seated
        q[:4,2] -= prone*(.13+.87*sideways)*np.array([.48,.58,.57,.2])
        q[4,2] -= prone*sideways*.48
        q[:5,2] += stepping*np.array([0,.07,.23,.64,.85])
        # Follow the recorded head direction while keeping the chin above
        # the pads and outside the brisket in a tuck.
        skull[2] += dwell*.61
        skull[2] -= prone*(.13+.87*sideways)*.39
        skull += smooth((head[2,1]-.54)/.33)*np.array([.0,-.75,.19])
        # When the tucked chin turns towards the raised shoulder, pass
        # the jaw beside it. Neutral poses retain their existing offset.
        clearance = .32 + .22*smooth((head[2,1]-.35)/.20)
        skull[0] += smooth((-.45-head[1,1])/.35)*clearance*np.tanh(p[2,0])
        h, sh = self.groups['neck'], self.head
        w = np.linspace(.08,1,len(h))
        turn = Rotation.from_matrix(head@r[0].T).as_rotvec()
        r[h] = Rotation.from_rotvec(w[:,None]*turn).as_matrix()@r[0]
        c0 = q[0]+r[0]@(c[h[0]]-c[0])
        c1 = skull+head@(c[sh]-self.head_rest)
        q[h] = (1-w[:,None])*(c0+(c[h]-c[h[0]])@r[0].T)+w[:,None]*(c1+(c[h]-c[sh])@head.T)

        for k in range(4):
            self.limb(k,p,rot,q,r,seated,prone,sideways,stepping)
        guides.targets(self,p,q,r,mode)
        self.separate_feet(p,rot,q,r)
        self.clear_chin(q,r,r[self.head],w)
        self.tail(p,q,r,seated)
        return np.concatenate([r.transpose(0,2,1),q[:,None,:]],axis=1)

    def limb(self, k, p, rot, q, r, seated, prone, sideways, stepping):
        group, paw = LIMBS[k], PAWS[k]
        front, sign = k>=2, 1 if k%2 else -1
        ids = self.groups[group]
        rest = self.origins[ids]
        src = self.src_curve(p,k)
        slide = smooth((np.linalg.norm(p[paw]-self.hsrc[paw])-.10)/2.15)
        offset = rest-self.ref_limb[k]
        neutral = np.repeat(offset[-1:],len(ids),axis=0)
        neutral[:,2] = np.linspace(0,.40,len(ids))
        neutral[:,0] = offset[:,0]
        dst = src+(1-slide)*offset+slide*neutral
        # The source stations include a compressed, nearly flat hock in
        # a sit. Fold around the planted pad, with clearance for the thigh.
        if not front:
            squat = seated*smooth(1-abs(rot[0,2,0])/.80)
            dst[:,2] = np.maximum(dst[:,2],[3.3,3,2.8,2.55,2.27,2,1.62,1.35,1,.73,.45])
            dst[:,2] -= squat*np.array([.55,.66,.65,.66,.61,.65,.9,.78,.45,.28,0])
            dst[:,0] += sign*squat*np.array([.45,.73,.8,.88,.89,.80,.72,.54,.40,.25,0])
            dst[:,1] += squat*np.array([0,-.35,-.45,-.38,-.07,.12,.23,.36,.17,.1,0])
            folded = smooth((p[paw,2]-.002)/.30)*smooth((3.0-p[paw-13,2])/1.15)*(1-sideways)
            folded = max(folded,stepping)
            dst[:,2] += folded*np.array([.59,.92,1.1,1.06,.95,.76,.32,.12,.02,0,0])
            dst[:,0] += sign*folded*np.array([.23,.48,.59,.64,.59,.46,.34,.22,.12,.06,0])
        else:
            dst[:,2] = np.maximum(dst[:,2],[2.62,2.26,2.11,1.8,1.55,1.27,1.06,.88,.78,.58,.43])
            bend = smooth((3.5-p[paw-13,2])/1.5)
            dst[:,0] += sign*bend*np.array([.12,.25,.35,.4,.4,.4,.36,.34,.25,.17,0])
        for _ in range(3):
            dst[1:-1] = .5*dst[1:-1]+.25*(dst[:-2]+dst[2:])
        activity = smooth(np.mean(np.linalg.norm(src-self.ref_limb[k],axis=1))/.90)
        dst = (1-activity)*(src+offset)+activity*dst
        bind = frame(np.gradient(rest,axis=0),[1,0,0])
        rt = frame(np.gradient(dst,axis=0),[1,0,0])@bind.transpose(0,2,1)
        r[ids], q[ids] = rt, dst

        # Keep the source pad anchor during stance. A raised hand can turn
        # with the wrist to keep its dorsal surface toward the cheek.
        end = ids[-1]
        r[end] = rot[paw]
        relaxed = smooth((p[paw,2]-1.65)/2.55) if front else 0
        claw = rest[-1]-self.hsrc[paw]
        claw[1] *= 1-relaxed
        contact = p[paw]+rot[paw]@claw
        if relaxed>0:
            contact += .13*relaxed*np.array([sign,0,-1])
            pose = Rotation.from_matrix(rt[-3]@rot[paw].T).as_rotvec()
            r[end] = Rotation.from_rotvec(.80*relaxed*pose).as_matrix()@rot[paw]
        q[end] = contact
        low = ((self.v[self.soles[group]]-rest[-1])@r[end,2]).min()
        lift = smooth((p[paw,2]-.0001)/.14)
        q[end,2] = self.mesh.floor-low+lift*max(0.,q[end,2]-self.mesh.floor+low)

        # Stack the outer limb above the grounded one through a lateral roll.
        torso = rot[100 if front else 0][:,0]*sign
        outer = smooth((torso[2]-.18)/.68)
        delta = normal(torso+np.array([0,0,1.35]))
        amount = (np.array([.05,.11,.19,.23,.31,.42,.55,.66,.69,.67,.54]) if front else
                  np.array([.24,.57,.76,.81,.76,.63,.55,.42,.27,.16,.0]))
        amount[-1] *= smooth(p[paw,2]/.25)
        q[ids] += outer*amount[:,None]*delta
        q[ids[:-1],2] -= prone*sideways*np.linspace(.62,.23,len(ids)-1)

    def separate_feet(self, p, rot, q, r):
        for i in range(4):
            for j in range(i+1,4):
                ia, ib = self.groups[LIMBS[i]], self.groups[LIMBS[j]]
                u, v = ia[-1], ib[-1]
                delta = q[u]-q[v]
                if np.linalg.norm(delta)>2.5:
                    continue
                direction = normal(delta)
                if i//2==j//2:
                    side = -rot[100 if i>1 else 0][:,0]
                    direction = normal(.65*direction+.35*side)
                pa, pb = self.toe[i]@r[u].T, self.toe[j]@r[v].T
                gap = delta@direction+(pa@direction).min()-(pb@direction).max()
                if gap>=.10:
                    continue
                ma, mb = smooth((p[[PAWS[i],PAWS[j]],2]-.0001)/.36)
                if ma+mb<=0:
                    continue
                move = direction*(.10-gap)
                weight = smooth(np.linspace(0,1,len(ia)))[:,None]
                q[ia] += move*weight*(ma/(ma+mb))
                q[ib] -= move*weight*(mb/(ma+mb))
                for end,g in [(u,LIMBS[i]),(v,LIMBS[j])]:
                    lo = ((self.v[self.soles[g]]-self.origins[end])@r[end,2]).min()
                    q[end,2] = max(q[end,2],self.mesh.floor-lo)

        # A swinging hind paw can clear its partner but hit the carpus.
        for k in (0,1):
            back, fore = self.groups[LIMBS[k]], self.groups[LIMBS[k+2]]
            dx,dy,dz = q[back[-1]]-q[fore[-1]]
            reach = smooth((1.10-abs(dx))/.48)*smooth((2.10-abs(dz))/.56)
            move = reach*max(0.,1.59-dy)*smooth((dy+.4)/.63)
            a,b = smooth((p[[PAWS[k],PAWS[k+2]],2]-.0001)/.33)
            if move>0 and a+b>0:
                curve = smooth(np.linspace(0,1,len(back)))
                q[back,1] += curve*(move*a/(a+b))
                q[fore,1] -= curve*(move*b/(a+b))

    def clear_chin(self, q, r, head, neck_weights):
        for k in (2,3):
            ids = self.groups[LIMBS[k]]
            paw = ids[-1]
            if np.linalg.norm(q[paw]-q[self.head])>4.0:
                continue
            offset = (q[paw]-q[self.head])@head
            actual = self.toe[k]@(r[paw].T@head)
            gap = np.min(actual@self.directions.T,axis=0)+self.directions@offset-self.cranium_limit
            j = int(np.argmax(gap))
            if gap[j]<.11:
                vec = head@self.directions[j]*(.11-gap[j])
                mix = smooth((q[paw,2]-.78)/1.45)
                q[ids] += (mix*vec)[None,:]*smooth(np.linspace(0,1,len(ids)))[:,None]
                q[self.groups['neck']] -= ((1-mix)*vec)[None,:]*neck_weights[:,None]

    def tail(self, p, q, r, seated):
        ids = self.groups['tail']
        c = self.origins
        root = q[4]+r[4]@(c[ids[0]]-c[4])
        tail = p[69:98]
        directions = normal(np.diff(tail,axis=0))
        path = root+np.vstack([np.zeros(3),np.cumsum(self.tail_len[:,None]*directions,axis=0)])
        stations = np.arange(len(path))
        path[:,2] = np.maximum(path[:,2]-seated*1.15,np.interp(stations,[0,6,20,28],[.8,.26,.215,.12]))
        activity = smooth(np.mean(np.linalg.norm(tail-self.hsrc[69:98],axis=1))/1.9)
        path = (1-activity)*(root+c[ids]-c[ids[0]])+activity*path
        # Clear the extended hocks during a leap, then relax curvature.
        reach = max(q[self.groups[g][-1],1] for g in LIMBS[:2])-q[4,1]
        # An upright tail already clears the hock. Applying the lift there
        # can pull the middle of the tail into its curled tip.
        lift = smooth((reach-3.15)/1.25)*smooth((q[4,2]+1.60-path[-1,2])/1.20)
        path[:,2] += lift*np.interp(stations,[0,6,12,20,28],[0,.74,1.05,.60,0])
        for _ in range(8):
            path[1:-1] = .5*path[1:-1]+.25*(path[:-2]+path[2:])
            for g in LIMBS[:2]:
                near = q[self.groups[g][3:]]
                d = path[1:,None,:]-near[None,:,:]
                dist = np.linalg.norm(d,axis=-1)
                i, j = np.arange(len(d)), dist.argmin(1)
                radius = np.linspace(1.36,1.,len(d))
                path[1:] += .33*np.maximum(0.,radius-dist[i,j])[:,None]*normal(d[i,j])
        curl = smooth((3.6-p[[13,27],2].mean())/1.55)*smooth((5.8-p[[41,55],2].mean())/2.7)
        path[:,0] += curl*smooth((path[-1,0]-.2)/1.25)*np.interp(stations,[0,3,8,17,28],[0,.18,.71,.87,.92])
        # Keep the tip outside the flank when rising from a sit.
        for j in (3,4):
            delta = path-q[j]
            width = smooth((2.44-np.linalg.norm(delta[:,1:],axis=1))/.92)*smooth((stations-11)/7)
            path[:,0] += width*np.maximum(0.,2.25-np.abs(delta[:,0]))*np.tanh(delta[:,0]*3)
        path = (1-activity)*c[ids]+activity*path
        # Let a tucked tail unwind around the outside of the hock. If
        # its tip rises vertically at the heel the frame-to-frame sweep
        # passes through the lower leg even when both endpoints are clear.
        delta = path-q[4]
        along = stations/(len(path)-1)
        heel = smooth((delta[:,1]+4.4)/2.6)*smooth((2.-delta[:,1])/1.35)
        tuck = heel*smooth((along-.24)/.43)*smooth((1.2-delta[-1,1])/2.8)
        # When the tip rises above the root, carry the returning arc
        # around the outside of the calf until the tip clears the hip.
        width = 2.94 + .26*smooth((tail[-1,2]-tail[0,2])/1.50)
        path[:,0] += .92*tuck*np.maximum(0.,width-np.abs(delta[:,0]))*np.tanh(delta[:,0]*3)
        path = uncoil(path,self.tail_len)
        q[ids] = path
        r[ids] = transport(path,r[4,:,0])@transport(c[ids],[1,0,0]).transpose(0,2,1)
