"""Test the actual triangle soup and every quad corner of a skinned pose."""

import ctypes as c
import os
from pathlib import Path
import subprocess

import numpy as np


def compile_contact(output):
    src = Path(__file__).with_name("contact.cpp")
    subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-shared", "-fPIC", "-O3",
                    "-ffp-contract=off", src, "-o", output], check=True)
    return output


class Contacts:
    def __init__(self, library, vertices, triangles):
        lib = self.lib = c.CDLL(str(Path(library).resolve()))
        vec = np.ctypeslib.ndpointer(np.float64, ndim=2, flags="C_CONTIGUOUS")
        ids = np.ctypeslib.ndpointer(np.int32, ndim=2, flags="C_CONTIGUOUS")
        lib.contact_tree.argtypes = (vec, ids, c.c_int)
        lib.contact_tree.restype = c.c_void_p
        lib.contact_pairs.argtypes = (c.c_void_p, vec, c.POINTER(c.c_int))
        lib.contact_pairs.restype = c.POINTER(c.c_int)
        lib.contact_release.argtypes = (c.c_void_p,)
        lib.contact_release.restype = None
        self.shape = vertices.shape
        if (triangles.ndim != 2 or triangles.shape[1] != 3 or vertices.ndim != 2
                or vertices.shape[1] != 3 or not np.issubdtype(triangles.dtype, np.integer)
                or triangles.min() < 0 or triangles.max() >= len(vertices)):
            raise ValueError("Invalid triangle data")
        self.tree = lib.contact_tree(np.ascontiguousarray(vertices, np.float64),
                                     np.ascontiguousarray(triangles, np.int32), len(triangles))

    def __call__(self, xyz):
        if xyz.shape != self.shape or not np.isfinite(xyz).all():
            raise ValueError("Invalid pose coordinates")
        count = c.c_int()
        result = self.lib.contact_pairs(self.tree, np.ascontiguousarray(xyz, np.float64), c.byref(count))
        if not count.value:
            return np.zeros((0, 2), np.int32)
        return np.ctypeslib.as_array(result, (count.value, 2)).copy()

    def __del__(self):
        if getattr(self, "tree", None):
            self.lib.contact_release(self.tree)


def measures(p, faces):
    q = p[faces]
    e = np.roll(q, -1, axis=1)-q
    corners = np.cross(e, np.roll(e, -1, axis=1))
    # Signed volume from the very same 0–2 split, without a separate hull.
    volume = np.einsum('ij,ij->i', q[:,0], np.cross(q[:,1]-q[:,3], q[:,2]))/6
    return np.linalg.norm(e, axis=2), corners, volume


class Surface:
    def __init__(self, parts, library):
        self.names = list(parts)
        self.v = np.concatenate([p['v'] for p in parts.values()]).astype(float)
        self.counts = np.array([len(p['v']) for p in parts.values()])
        self.starts = np.cumsum(self.counts)-self.counts
        self.f = np.concatenate([p['f']+s for p,s in zip(parts.values(), self.starts)])
        self.zones = np.concatenate([p['z'] for p in parts.values()])
        self.part = np.repeat(np.arange(len(parts)), [len(p['f']) for p in parts.values()])
        self.t = self.f[:,[0,1,2,0,2,3]].reshape(-1,3)
        self.tree = Contacts(library, self.v, self.t)
        self.lengths, self.normals, volumes = measures(self.v, self.f)
        self.volume = np.bincount(self.part, volumes)
        if self.lengths.min() <= 0 or self.volume.min() <= 0:
            raise ValueError("Invalid bind geometry")
        self.floor = float(parts['body']['v'][:,2].min())
        self.paws = {}
        for side in ['L','R']:
            for zone, control in [('Front paw.', 'fore_'),('Rear paw.', 'rear_')]:
                ids = np.unique(self.f[self.zones == zone+side])
                self.paws[control+side.lower()] = ids[self.v[ids,2] < .15]

    def report(self, p, frame, planted, rigid):
        errors = {}
        pairs = self.tree(p)
        if len(pairs):
            errors['contacts'] = {}
            for i,j in pairs:
                a,b = i//2,j//2
                key = self.names[self.part[a]]+' / '+self.names[self.part[b]]
                errors['contacts'][key] = 1+errors['contacts'].get(key,0)
            errors['examples'] = [
                [int(i),int(j),str(self.zones[i//2]),str(self.zones[j//2])]
                for i,j in pairs[:6]
            ]
        lengths,corners,volume = measures(p,self.f)
        volumes = np.bincount(self.part, volume)
        if np.min(volumes) <= 0:
            errors['nonpositiveVolume'] = volumes.tolist()
        # All four corners have to agree with the quad normal. Also compare
        # against the skinned bind frame, so flipping a whole quad fails.
        folded = np.einsum('ijk,ik->ij', corners, corners.mean(axis=1)) <= 0
        direction = np.einsum('mij,mkj,mki->mk', frame[self.f].mean(axis=1), self.normals, corners)
        for name, mask in [('folded',folded),('inverted',direction<=0),
                           ('collapsed',np.linalg.norm(corners,axis=2)<=1.e-11)]:
            ids = np.flatnonzero(mask.any(axis=1))
            if len(ids):
                errors[name] = {'count':len(ids), 'quads':ids[:12].tolist()}
        ratio = lengths/self.lengths
        if ratio.min() < .25 or ratio.max() > 1.75:
            errors['edgeStretch'] = [int(ratio.argmin()//4),int(ratio.argmax()//4)]
        z = float(p[:,2].min())
        slip = max((float(np.linalg.norm(p[i]-self.v[i],axis=1).max())
                    for name,i in self.paws.items() if name in planted), default=0)
        if slip > 2e-5:
            errors['plantedPadDrift'] = slip
        if z < 0 or z < self.floor-2e-5:
            errors['belowBindFloor'] = self.floor-z
        if rigid > 2e-5:
            errors['headDrift'] = rigid
        return dict(errors=errors, edgeMin=float(ratio.min()), edgeMax=float(ratio.max()),
                    bodyVolumeRatio=float(volumes[0]/self.volume[0]), floorZ=z, padSlip=slip,
                    headDrift=rigid)
