"""Landmark-driven offline skin for the standing Hummer cage.

Right-handed sculpt coordinates. +X is Hummer's left, −Y is forward and
+Z is up. Joint rest bases are world aligned. One unit is a study unit.
"""

from dataclasses import dataclass

import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import dijkstra


def smooth(t):
    u = np.clip(t, 0, 1)
    return u*u*(3-2*u)


def rotations(x=0, y=0, z=0):
    a, b, d = np.radians([x, y, z])
    c, s = np.cos(a), np.sin(a)
    k, t = np.cos(b), np.sin(b)
    m, n = np.cos(d), np.sin(d)
    return (np.array([[m,-n,0], [n,m,0], [0,0,1]]) @
            np.array([[k,0,t], [0,1,0], [-t,0,k]]) @
            np.array([[1,0,0], [0,c,-s], [0,s,c]]))


@dataclass
class Controls:
    # Degrees. Fore = shoulder, elbow, wrist, scapular lift (study units).
    # Rear = hip, stifle, hock, toe, pelvic lift (study units).
    head: tuple = (0, 0, 0)  # chin tuck, bank, turn
    fore_l: tuple = (0, 0, 0, 0)
    fore_r: tuple = (0, 0, 0, 0)
    rear_l: tuple = (0, 0, 0, 0, 0)
    rear_r: tuple = (0, 0, 0, 0, 0)
    tail: tuple = (0, 0, 0)  # elevation, sweep, tip curl
    root: tuple = (0, 0, 0)


class Rig:
    def __init__(self, body):
        self.v = v = body['v'].astype(float)
        edge = np.unique(np.sort(body['f'][:, [0,1,1,2,2,3,3,0]].reshape(-1,2), axis=1), axis=0)
        self.graph = csr_matrix((np.linalg.norm(v[edge[:,0]]-v[edge[:,1]],axis=1), edge.T), shape=(len(v),len(v)))
        # A short radial average suppresses grid stair steps where a
        # surface path changes direction in the axillary fold.
        idx = self.transition = np.flatnonzero((v[:,2]>2.82) & (v[:,2]<7.95) & (v[:,1]<9.30))
        tree = cKDTree(v[idx])
        kernel = tree.sparse_distance_matrix(tree, .45, output_type="coo_matrix").tocsr()
        kernel.data = np.maximum(0, 1-(kernel.data/.45)**2)**3
        self.filter = kernel.multiply(1/kernel.sum(axis=1)).tocsr()
        self.parents, self.names, self.origins = [], [], []
        self.groups = {}
        self.weights = np.zeros((len(v), 65))
        self.add('Trunk', -1, [0, 3.5, 6.5])
        self.weights[:, 0] = 1
        self.neck()
        for side in ('L','R'):
            self.foreleg(body, side)
            self.hindleg(body, side)
        self.tail(body)

        # Up to four influences. Keep the order stable on exact ties.
        w = self.weights[:, :len(self.names)]
        self.ids = np.argsort(-w, axis=1, kind='stable')[:, :4].astype(np.int32)
        self.weights = np.take_along_axis(w, self.ids, axis=1)
        self.discarded = np.max(np.abs(1-self.weights.sum(axis=1)))
        self.weights /= self.weights.sum(axis=1, keepdims=True)
        self.origins = np.asarray(self.origins)
        self.parents = np.asarray(self.parents, np.int32)
        self.names = np.asarray(self.names)
        self.head = self.groups['head'][-1]
        self.attachments = np.unique(body['f'][np.isin(body['z'], [
            'Eyelid.L','Eyelid.R','Forehead and bridge','Muzzle and mouth','Pinna.L','Pinna.R'])])
        if not len(self.attachments) or not np.all((self.weights[self.attachments] == 0) |
                      (self.ids[self.attachments] == self.head)):
            raise ValueError('Seat or pinna is outside the rigid skull')

    def add(self, name, parent, origin):
        self.names.append(name)
        self.parents.append(parent)
        self.origins.append(np.array(origin))
        return len(self.names)-1

    def chain(self, group, names, points, param, influence, stations):
        # The active pair changes along the curve. The bone pivots sit
        # halfway between their fully weighted sample stations.
        ids = [0]
        for name, origin in zip(names, points, strict=True):
            ids.append(self.add(name, ids[-1], origin))
        self.groups[group] = ids[1:]
        amount = np.interp(param, stations, np.arange(len(ids)))
        i = np.minimum(amount.astype(int), len(ids)-2)
        blend = amount-i
        self.weights *= (1-influence[:,None])
        rows = np.arange(len(self.v))
        self.weights[rows, np.array(ids)[i]] += influence*(1-blend)
        self.weights[rows, np.array(ids)[i+1]] += influence*blend

    def neck(self):
        tangent = np.array([0, -.584, np.sqrt(1-.584**2)])
        base = np.array([0, .075, 6.91])
        s = (self.v-base) @ tangent
        stations = np.linspace(0, 2.47, 10)
        points = base + ((stations[1:]+stations[:-1])*.5)[:,None]*tangent
        names = [f'Cervical {i:02d}' for i in range(1,9)] + ['Head']
        self.chain('head', names, points, s, (s>0).astype(float), stations)

    def height(self, body, name, root=4.0):
        paw = name.replace('Hindleg','Rear paw').replace('Foreleg','Front paw')
        vertices = np.unique(body['f'][np.isin(body['z'], [name, paw])])
        z = self.v[:,2]
        src = vertices[(z[vertices] < root) & (z[vertices] > root-.25)]
        h = dijkstra(self.graph, directed=False, indices=src, min_only=True) + root
        h[vertices[z[vertices] < root]] = z[vertices[z[vertices] < root]]
        # Suppress traversal over the ventral bridge to the far limb.
        side = 1 if name.endswith('.L') else -1
        h += 2.50*smooth((.26-side*self.v[:,0])/1.10)
        h += 2.26*smooth((self.v[:,1]-8.2)/1.41)*smooth((z-4.0)/1.6)
        graph = self.graph + self.graph.T
        graph.data = 1/np.maximum(graph.data,1e-4)
        total = np.asarray(graph.sum(axis=1)).ravel()
        for _ in range(20):
            h += (.70*smooth((h-2.3)/1.3))*((graph @ h)/total - h)
        idx = self.transition
        h[idx] += .55*smooth((z[idx]-3.22)/.65)*((self.filter @ h[idx])-h[idx])
        return h

    def foreleg(self, body, side):
        z = self.v[:,2]
        sign = 1 if side == 'L' else -1
        elbow = self.v[body['g.Elbow.'+side]].mean(0)
        wrist = self.v[body['g.Wrist.'+side]].mean(0)
        shoulder = [sign*.76, .54+wrist[1]-.17, 5.27]
        # Let the medial fold follow the elbow while sharing the motion
        # gradually with the sternum and flank at the top of the limb.
        h = self.height(body,'Foreleg.'+side)
        influence = smooth((7.46-h)/3.42)
        # A deeper elbow stretches the outside of the bend and crowds
        # the cheek during a wash. Spread flexion further down the forearm
        # and share the medial fold with the brisket as the section widens.
        sleeve = np.unique(body['f'][body['z']=='Foreleg.'+side])
        section = sleeve[np.abs(z[sleeve]-4.2)<.12]
        if not len(section):
            raise ValueError('Missing elbow depth section')
        depth = smooth((np.ptp(self.v[section,1])-1.40)/.055)
        medial = smooth((z-3.2)/1.1)*smooth((1.12-abs(self.v[:,0]))/.52)
        influence *= 1-.13*depth*medial
        arm = np.linspace(4.74, 2.52-.17*depth, 8)
        pivots = [[elbow[0], elbow[1]-.055, h] for h in (arm[1:]+arm[:-1])/2]
        names = ['Shoulder']+[f'Elbow {k:02d}' for k in range(1,8)]+['Wrist']
        self.chain('fore_'+side.lower(), [n+'.'+side for n in names],
                   [shoulder]+pivots+[wrist], -h, influence, -np.r_[8.25, arm, .36])
        # The hand stays rigid through the pads.
        hand, lower = self.groups['fore_'+side.lower()][-1:-3:-1]
        radius = self.weights[:, hand]+self.weights[:, lower]
        u = smooth((wrist[2]+.56-z)/1.12)
        # Ease the dorsal bend into the carpus, keeping the pads and tips rigid.
        reach = wrist[1]-self.v[:,1]
        dorsal = np.exp(-((reach-.57)/.18)**2)*smooth((z-.16)/.55)
        u *= 1-.46*dorsal*smooth((.93-reach)/.15)
        self.weights[:, lower] = radius*(1-u)
        self.weights[:, hand] = radius*u

    def hindleg(self, body, side):
        sign = 1 if side == 'L' else -1
        knee = self.v[body['g.Stifle.'+side]].mean(0)
        hock = self.v[body['g.Hock.'+side]].mean(0)
        paw = self.v[body['g.Rear paw.'+side]].mean(0) + [0, .45, .34]
        hip = [sign*.84, knee[1]+(-.10 if sign>0 else .61), 6.4]
        h = self.height(body,'Hindleg.'+side)
        influence = smooth((7.45-h)/3.42)
        # Keep the medial bridge closer to the torso. Taper the added
        # trunk weight toward the lateral thigh and stifle so flexion
        # does not overstretch the short edges along the abdomen.
        idx = self.transition
        spread = smooth((self.v[idx,2]-3.2)/1.1)*smooth((1.35-abs(self.v[idx,0]))/.65)
        # Let the abdominal midline follow the trunk more than the
        # back of the thigh so the posterior stifle can bend freely.
        support = .21+.11*smooth((8.-self.v[idx,1])/1.65)
        influence[idx] *= 1-support*spread
        names = [n+'.'+side for n in ('Hip','Stifle','Hock','Rear paw')]
        self.chain('rear_'+side.lower(), names, [hip,knee,hock,paw], -h,
                   influence, -np.array([7.46,5.4,3.34,1.43,.22]))

    def tail(self, body):
        # Fit the distributed controls to the actual tagged cross sections.
        points = np.array([self.v[body[k]].mean(0) for k in sorted(body)
                           if k.startswith('g.Caudal section ')])
        if len(points) < 4:
            raise ValueError('Tail cross sections are missing')
        arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        idx = np.unique(body['f'][body['z']=='Tail'])
        t = np.zeros(len(self.v))
        distance = np.full(len(idx), np.inf)
        for i, (a,b) in enumerate(zip(points, points[1:])):
            vec = b-a
            u = np.clip((self.v[idx]-a) @ vec / (vec@vec), 0, 1)
            error = np.linalg.norm(self.v[idx]-(a+u[:,None]*vec), axis=1)
            keep = error < distance
            t[idx[keep]] = arc[i]+u[keep]*(arc[i+1]-arc[i])
            distance[keep] = error[keep]
        stations = np.linspace(.21, arc[-1], 30)
        pivots = np.array([np.interp((stations[1:]+stations[:-1])*.5, arc, col)
                           for col in points.T]).T
        names = [f'Tail {i:02d}' for i in range(1,30)]
        self.chain('tail', names, pivots, t, (t>0).astype(float), stations)

    def transforms(self, controls):
        # Return local joint rotations, displacements and world skin matrices.
        n = len(self.parents)
        local = np.broadcast_to(np.eye(3), (n,3,3)).copy()
        move = np.zeros((n,3))
        move[0] = controls.root
        for name, ids in self.groups.items():
            values = getattr(controls, name)
            if name == 'head' or name == 'tail':
                if name == 'head':
                    # Support a tucked chin as a flexed forearm comes up.
                    # The last cervical joint remains rigid with the skull.
                    flex = -min(controls.fore_l[1],controls.fore_r[1])
                    settle = smooth((flex-70.)/24)*smooth((controls.head[0]-28.)/17)
                    move[ids[0],2] = .045*settle
                previous = np.eye(3)
                for j, i in enumerate(ids):
                    t = (j+1)/len(ids)
                    if name == 'head':
                        current = rotations(*(np.array(values)*t))
                    else:
                        lift, sweep, curl = values
                        current = rotations(lift*smooth(t/.78)+curl*smooth((t-.63)/.37),
                                            0, sweep*smooth(t/.85))
                    local[i] = previous.T @ current
                    previous = current
            elif name.startswith('fore'):
                shoulder, elbow, wrist, rise = values
                move[ids[0],2] = rise
                local[ids[0]] = rotations(shoulder)
                local[ids[1:-1]] = rotations(elbow/(len(ids)-2))
                local[ids[-1]] = rotations(wrist)
            else:
                move[ids[0],2] = values[-1]
                local[ids] = [rotations(angle) for angle in values[:-1]]
        matrix = np.broadcast_to(np.eye(4), (n,4,4)).copy()
        for i, parent in enumerate(self.parents):
            if parent < 0:
                matrix[i,:3,3] = move[i]
                continue
            o = self.origins[i]
            matrix[i,:3,:3] = local[i]
            matrix[i,:3,3] = o + move[i] - local[i] @ o
            matrix[i] = matrix[parent] @ matrix[i]
        return local, move, matrix

    def skin(self, matrix):
        field = np.einsum('ik,ikab->iab', self.weights, matrix[self.ids,:3])
        return np.einsum('iab,ib->ia', field[:,:,:3], self.v)+field[:,:,3], field
