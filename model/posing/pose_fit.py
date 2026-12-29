"""Precompute a reduced as-rigid-as-possible fit and project local strain."""

import ctypes as c
import os
from pathlib import Path
import subprocess

import numpy as np
from scipy.linalg import cho_factor, cho_solve, inv
from scipy.sparse import csr_matrix, diags

from pose_guides import Surfaces
from retarget import rotation


def compile_strain(output):
    source = Path(__file__).with_name('strain.cpp')
    subprocess.run([os.environ.get('CXX','c++'),'-std=c++17','-shared','-fPIC','-O3',
                    '-ffp-contract=off',source,'-o',output],check=True)
    return output


class Reduced:
    """Solve the skin variables directly, with five exact rigid constraints.

    E maps offsets of the affine handles to deformed edges. P applies the
    average influence of the two endpoints to the rotated reference edge.
    The orientation at each iteration is the polar factor of B.T @ x,
    where B = E.T W P plus a diagonal preference for rotation.
    """

    def __init__(self, candidate):
        s = self.s = candidate
        n, v = s.n, s.v
        edges = s.f[:,[0,1,1,2,2,3,3,0]].reshape(-1,2)
        # Each undirected edge of the closed, oriented cage appears twice.
        a,b = edges[edges[:,0]<edges[:,1]].T
        e = v[a]-v[b]
        E = s.A[a]-s.A[b]
        weights = np.clip(.12/np.linalg.norm(e,axis=1),.42,3.25)
        idx = (np.repeat(np.arange(len(v)),4),s.ids.ravel())
        influences = csr_matrix((s.weights.ravel(),idx),shape=(len(v),n))
        group = (influences[a]+influences[b])*.5
        group.eliminate_zeros()
        rows,cols = group.nonzero()
        rotated = (e[rows]*group.data[:,None]).ravel()
        indices = np.repeat(rows,3), (3*cols[:,None]+np.arange(3)).ravel()
        P = csr_matrix((rotated,indices),shape=(len(a),3*n))
        weighted = E.T@diags(weights)
        K = (weighted@E).toarray()
        self.B = (weighted@P).toarray()
        self.hard = np.isin(np.arange(n),s.hard).repeat(4)
        self.free = ~self.hard
        stiff = np.tile([1.,1.,1.,2.],(n,1))
        stiff[s.groups['neck']] *= [.75,.75,.75,.15]
        stiff[s.groups['tail'],3] *= .5
        stiff[s.groups['trunk']] *= [4,4,4,3]
        local_weight = .6
        self.B.reshape(n,4,n,3)[np.arange(n),:3,np.arange(n)] += np.eye(3)*local_weight
        self.M = K+np.diag(stiff.ravel())
        factor = cho_factor(self.M[self.free,:][:,self.free],lower=True)
        self.update = cho_solve(factor,self.B[self.free])
        self.fixed = np.eye(n*4)
        stiff[:,:3] -= local_weight
        rhs = np.diag(stiff.ravel())*self.free[:,None]-K*self.hard[None,:]
        self.fixed[self.free] = cho_solve(factor,rhs[self.free])

        self.surfaces = None
        self.guides = []
        if not hasattr(s,'distances'):
            return
        self.surfaces = Surfaces(self)
        # Pre-factor changes to position stiffness in Posture.strengths order.
        seat,prone,air,wash,landing = stiffness = np.zeros((5,s.n))
        seat[14:36] = np.tile([3,10,16,16,22,18,17,13,17,16,0],2)
        seat[2:5] = [5,15,36]
        prone[36:58] = np.tile([2,8,11,11,9,10,12,9,7,5,0],2)
        prone[:2] = [15,7]
        prone[s.groups['neck']] = [1,2,5,6,7,7,6,4,0]
        air[14:58] = 7
        wash[s.groups['neck']] = [1,2,6,9,10,10,8,4,0]
        landing[36:58] = np.tile([2,7,13,10,8,7,6,6,8,4,0],2)
        for row in stiffness:
            delta = np.zeros_like(stiff)
            delta[:,3] = row
            delta = np.diag(delta.ravel())*self.free[:,None]
            factor = cho_factor((self.M+delta)[self.free,:][:,self.free],lower=True)
            update = cho_solve(factor,self.B[self.free])
            fixed = self.fixed.copy()
            fixed[self.free] = cho_solve(factor,(rhs+delta)[self.free])
            self.guides.append((update-self.update,fixed-self.fixed))

    def solve(self, target, mode=None):
        x = target.reshape(-1,3)
        fixed = self.fixed@x
        update = self.update
        if mode is not None:
            for value,(u,f) in zip(mode.strengths,self.guides,strict=True):
                if value>0:
                    fixed += value*(f@x)
                    update = update+value*u
        for _ in range(15):
            R = rotation((self.B.T@x).reshape(-1,3,3))
            x = fixed.copy()
            x[self.free] += update@R.reshape(-1,3)
            if mode is not None:
                self.surfaces.apply(x,mode)
                self.surfaces.stretch(x,mode)
        return x.reshape(-1,4,3)


class Project:
    """Project in the fit metric, leaving head and paw controls fixed."""

    def __init__(self, solver, library):
        self.surfaces = solver.surfaces
        s = self.s = solver.s
        metric = solver.M.copy()
        metric[solver.hard,:] = 0
        metric[:,solver.hard] = 0
        metric[solver.hard,solver.hard] = 1
        inverse = inv(metric)
        inverse[solver.hard] = 0
        rigid = np.where((s.weights[:,0]==1)&np.isin(s.ids[:,0],s.hard),s.ids[:,0],-1)
        gram = np.ascontiguousarray(s.A@inverse,float)
        # The native workspace borrows these arrays for its entire lifetime.
        self.arrays = (
            np.ascontiguousarray(s.v,'f8'), np.ascontiguousarray(s.f,'i4'),
            np.ascontiguousarray(s.A.indptr,'i4'), np.ascontiguousarray(s.A.indices,'i4'),
            np.ascontiguousarray(s.A.data,'f8'), gram, np.ascontiguousarray(inverse,'f8'),
            np.ascontiguousarray(rigid,'i4'))
        f = self.arrays[1]
        if (f.shape!=(len(f),4) or f.min()<0 or f.max()>=len(s.v) or len(f)<len(s.body['f'])
                or gram.shape!=(len(s.v),4*s.n) or not np.isfinite(gram).all()):
            raise ValueError('Invalid projection matrices')
        lib = self.lib = c.CDLL(str(Path(library).resolve()))
        lib.strain_new.argtypes = (c.c_int,)*3+(c.c_void_p,)*8
        lib.strain_new.restype = c.c_void_p
        lib.strain_step.argtypes = (c.c_void_p,c.c_void_p,c.c_int,c.c_double,c.c_double,c.c_double,c.c_double)
        lib.strain_step.restype = c.c_int
        lib.strain_volume.argtypes = (c.c_void_p,c.c_void_p,c.c_double,c.c_int,c.c_int)
        lib.strain_volume.restype = None
        lib.strain_release.argtypes = (c.c_void_p,)
        lib.strain_release.restype = None
        self.ref = lib.strain_new(len(s.v),len(f),gram.shape[1],*(p.ctypes.data for p in self.arrays))

    def correct(self, x, mode=None):
        s = self.s
        if (x.shape!=(s.n,4,3) or x.dtype!=np.float64 or not x.flags.c_contiguous
                or not x.flags.writeable or not np.isfinite(x).all()):
            raise ValueError('Expected a finite, contiguous and writable matrix palette')

        def relax(steps):
            # Internal targets leave room inside the independent audit limits.
            return self.lib.strain_step(self.ref,x.ctypes.data,steps,.30,1.70,.72,s.mesh.floor)

        for _ in range(2):
            self.lib.strain_volume(self.ref,x.ctypes.data,s.mesh.volume[0],
                                   4*s.groups['tail'][0],len(s.body['f']))
            relax(3)
        if mode is None or not mode.seat:
            return relax(20)

        self.surfaces.collar(x.reshape(-1,3),mode)
        self.surfaces.press(x.reshape(-1,3),mode)
        relax(4)
        # Restore flank volume while leaving the neck, tail and rigid anchors alone.
        before = x.copy()
        self.lib.strain_volume(self.ref,x.ctypes.data,s.mesh.volume[0],
                               4*s.groups['tail'][0],len(s.body['f']))
        gain = np.zeros(s.n)
        gain[:5] = [.34,1.,1.15,.91,.45]
        gain[1:4] += [.45,.32,.20]
        gain[1:4] += mode.twist*np.array([.94,1.,.46])
        gain[14:36] = .52
        gain[36:58] = .23
        gain[:1] *= 1-mode.twist
        x[:] = before+mode.seat*gain[:,None,None]*(x-before)
        relax(14)
        # Ease the staggered left hock inwards. The spring preload is internal.
        # Relax against the real floor after each push and audit the replay.
        x[29:35,3,0] -= .24*mode.seat*np.array([.43,.71,1,.82,.47,.16])
        H,W = self.surfaces.soles
        for _ in range(3):
            z = x.reshape(-1,3)[:,2]
            z += .78*mode.seat*W@(np.array([.12,.04,.07,.34,.065,-.04,.07,.39])-H@z)
            relax(6)
        return relax(24)

    def __del__(self):
        if getattr(self,'ref',None):
            self.lib.strain_release(self.ref)
