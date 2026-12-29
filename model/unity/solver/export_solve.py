"""Export the elastic solve, smooth pose-space correctives and cage guards.

Run with model/posing on sys.path. HUMMER_FIT_REFERENCE names the audited
skin.npz, HUMMER_FIT_CACHE optionally names a private local cache. Only
the numeric fit and bind constraints go into the player.
"""

import hashlib
import os
import inspect
from pathlib import Path
import struct

import numpy as np
from scipy.linalg import cholesky, eigh, solve
from scipy.sparse import csr_matrix
from scipy.spatial.distance import cdist

from pose_fit import Reduced
from retarget import rotation


def _digest(path):
    with open(path, 'rb') as file:
        return hashlib.file_digest(file, 'sha256').digest()


def _inputs(s, path, cache):
    # Include the actual registration, track order, bind and offline mapping.
    h = hashlib.sha256(_digest(path))
    for v in (s.tables.d['pose'], s.tables.d['clip'], s.tables.d['tick'],
              s.v, s.f, s.origins, s.ids, s.weights):
        h.update(np.ascontiguousarray(v))
    root = Path(inspect.getfile(Reduced)).parent
    for name in ('retarget.py','pose_guides.py','pose_fit.py','rig.py','verify.py'):
        h.update(_digest(root/name))
    h.update(_digest(Path(__file__)))
    key = h.hexdigest()
    if cache and cache.is_file():
        with np.load(cache) as data:
            if data['key'].item() == key:
                return data['x'], data['mode'], data['base']
    x = np.empty((len(s.tables.p), s.n, 4, 3), '<f4')
    mode = np.empty((len(x), 9), '<f4')
    for i in range(len(x)):
        target, m = s.guided_target(i)
        x[i] = target
        mode[i] = [*m.strengths, m.low, m.twist, *m.raised]
    base = _elastic(Reduced(s), x)
    if cache:
        cache.parent.mkdir(parents=True, exist_ok=True)
        temporary = cache.with_name(cache.name + f'.{os.getpid()}.tmp')
        with open(temporary, 'wb') as writer:
            np.savez(writer, key=key, x=x, mode=mode, base=base)
        temporary.replace(cache)
    return x, mode, base


def _elastic(q, x):
    """Batch reference for FittedSolve.Relax. First use target rotations."""
    out = np.empty_like(x)
    bt = csr_matrix(q.B.T)
    for first in range(0, len(x), 512):
        t = x[first:first+512]
        a = t.reshape(-1,348,3).transpose(1,0,2).reshape(348,-1)
        fixed = q.fixed@a
        r = a[np.arange(348)%4 != 3]
        for step in range(4):
            if step:
                field = (bt@y).reshape(-1,3,len(t),3).transpose(2,0,1,3)
                proper = rotation(field.reshape(-1,3,3))
                r = proper.reshape(len(t),261,3).transpose(1,0,2).reshape(261,-1)
            y = fixed.copy()
            y[q.free] += q.update@r
        out[first:first+len(t)] = y.reshape(87,4,len(t),3).transpose(2,0,1,3)
    return out


def _ints(w, *args):
    w.write(struct.pack('<'+'i'*len(args), *args))


def _real(w, a):
    w.write(np.asarray(a,'<f4').tobytes())


def _compact(w, a):
    """One symmetric int16 range per row, decoded once at load."""
    scale = np.maximum(np.abs(a).max(1)/32767., 1.e-18)
    _real(w, scale)
    w.write(np.rint(a/scale[:,None]).astype('<i2').tobytes())


def _sparse(w, m):
    a = csr_matrix(np.where(abs(m)<1.e-11, 0., m))
    _ints(w, *a.shape, len(a.data))
    w.write(a.indptr.astype('<i4').tobytes())
    w.write(a.indices.astype('<u2').tobytes())
    w.write(a.data.astype('<f8').tobytes())


def _elastic_tables(w, q):
    # Eliminate distal bones first to avoid fill across limbs. Keep the
    # rigid head and pad terms on the right hand side throughout.
    m = q.M[np.ix_(q.free,q.free)]
    upper = np.triu(cholesky(m[::-1,::-1], lower=True)[::-1,::-1])
    if not np.allclose(upper@upper.T, m, atol=1.e-10):
        raise ValueError("Elastic factorization mismatch")
    fact = np.zeros_like(q.M)
    fact[np.ix_(q.free,q.free)] = upper
    diag = np.diag(fact).copy()
    fact[np.diag_indices_from(fact)] = 0
    _sparse(w, fact)
    _sparse(w, fact.T)
    diag[q.free] = 1./diag[q.free]
    w.write(diag.astype('<f8').tobytes())
    fixed = np.zeros_like(q.fixed)
    fixed[q.free] = m@q.fixed[q.free]
    _sparse(w, fixed)
    _sparse(w, q.B * q.free[:,None])
    _sparse(w, q.B.T)


def _basis(a, count):
    cov = a.T@a
    return eigh(cov, subset_by_index=(len(cov)-count,len(cov)-1))[1]


def _centers(a, n):
    # Cover the range of poses independently of time spent in each one.
    d = np.full(len(a), np.inf)
    order = []
    i = 0
    for _ in range(n):
        order.append(i)
        delta = a-a[i]
        np.minimum(d, np.einsum('ij,ij->i',delta,delta), out=d)
        i = d.argmax()
    return np.array(order)


def _corrective(w, x, base, y, mode, body):
    # Separate the tail from the body. A curled tip has little bearing on
    # the amount of pressure in a loaded shoulder. Include the tail root
    # and lumbar controls in both descriptors to keep the base continuous.
    if body:
        start, end, center, influence = 0, 61, 0, np.arange(62)
        count, inputs, outputs = 1280, 48, 80
    else:
        start, end, center, influence = 61, 87, 4, np.r_[3:5,58:87]
        count, inputs, outputs = 704, 32, 40
    v = base[:,influence].astype(float)
    delta = v-x[:,influence]
    v[:,:,3] -= base[:,center,None,3]*[1,1,.5]
    length = .46 if body else .46*.14
    v[:,:,3] *= length
    f = np.hstack([mode, v.reshape(len(v),-1), .5*delta.reshape(len(v),-1)])
    bias = f.mean(0)
    f -= bias
    b = (y[:,start:end]-base[:,start:end]).reshape(len(x),-1)
    b = np.asarray(b, float)
    proj = _basis(f, inputs)/4.
    basis = _basis(b, outputs)
    z = f@proj
    ids = _centers(z, count)
    centers = z[ids]
    d = cdist(centers,centers)
    kernel = (1+d)*np.exp(-d) + 2.e-5*np.eye(count)
    weights = solve(kernel, b[ids]@basis, assume_a='pos')
    _ints(w, start, end, center, len(influence), count, inputs, outputs)
    w.write(influence.astype('u1').tobytes())
    _real(w, length)
    _real(w, bias)
    _compact(w, proj.T)
    _compact(w, centers)
    _real(w, weights)
    _compact(w, basis)


def _guards(w, s, y):
    # Find floor and strain witnesses in the calibration set. Store their
    # rest coordinates and skin binding only, never the posed vertices.
    count = len(s.body['v'])
    rigid = (s.weights[:count,0]==1)&np.isin(s.ids[:count,0],s.hard)
    f = s.body['f']
    i,j = f.ravel(), np.roll(f,-1,axis=1).ravel()
    use = (i<j)&~(rigid[i]&rigid[j]&(s.ids[i,0]==s.ids[j,0]))
    i,j = i[use],j[use]
    a = s.A[:count].copy()
    a.eliminate_zeros()
    e = a[i]-a[j]
    lens = np.linalg.norm(s.v[i]-s.v[j],axis=1)
    floor = np.zeros(count, bool)
    edge = np.zeros(len(i), bool)
    for first in range(0,len(y),512):
        t = y[first:first+512].reshape(-1,348,3)
        floor |= (a@t[:,:,2].T).min(1)<.20
        d = e@t.transpose(1,0,2).reshape(348,-1)
        d = d[:,0::3]**2+d[:,1::3]**2+d[:,2::3]**2
        edge |= (d.min(1)<(.40*lens)**2)|(d.max(1)>(1.60*lens)**2)
    floor &= ~rigid
    # Surface patches on the radius, throat and upper arm. Use both sides
    # independently for an asymmetric fold or a paw raised to the face.
    patches = []
    for side in (-1,1):
        for center,radius in (([side*.61,.13,2.58],[.61,.68,.90]),
                              ([side*.84,-1.42,6.81],[.73,.64,.62]),
                              ([side*.90,-.29,5.20],[.73,.64,.62])):
            d = np.linalg.norm((s.v-center)/radius,axis=1)
            patches.append(np.flatnonzero(d<1))
    # Inspect signed corner area at high-gain weight transitions, the
    # narrow arm-to-chest seam and the rigid-to-soft paw boundaries.
    u,o = f.ravel(), np.roll(f,-1,axis=1).ravel()
    gain = a[u]-a[o]
    strength = np.sqrt(gain.multiply(gain).sum(1).A1)/np.linalg.norm(s.v[u]-s.v[o],axis=1)
    leverage = strength.reshape(-1,4).max(1)
    cx,cy,cz = s.v[f].mean(1).T
    arm = (abs(cx)<.60)&(abs(cy-.50)<.65)&(abs(cz-4.35)<.65)
    # Hock flexes through the rear fold when weight changes support.
    hock = (cy>7.5)&(abs(cz-2.9)<.22)&(abs(cx)<1.5)
    seams = f[(leverage>8.)|(arm&(leverage>3.2))|((cz<.95)&(leverage>3.2))|hock]
    # Edges of the thin joints also need stretch bounds when support changes.
    sq = e.multiply(e).sum(1).A1
    edge |= (s.v[i,2]<.95)&(s.v[j,2]<.95)&(sq>4*lens*lens)
    edge |= sq>49*lens*lens
    # The thin underside of the trunk lengthens during a full extension.
    center = (s.v[i]+s.v[j])*.5
    edge |= (abs(center[:,0])<.95)&(center[:,2]>4.)&(center[:,2]<5.25)&(sq>2.*lens*lens)
    v = np.union1d(np.flatnonzero(floor),
                   np.r_[i[edge],j[edge],np.concatenate(patches),seams.ravel()])
    if len(v)>65536 or any(not len(patch) for patch in patches):
        raise ValueError('Cage exceeds the index range or lacks a contact patch')
    _ints(w, len(v), edge.sum(), floor.sum())
    _ints(w, *map(len,patches), len(seams))
    _real(w, s.mesh.floor)
    _real(w, s.v[v])
    w.write(s.ids[v].astype('u1').tobytes())
    _real(w, s.weights[v,:3])
    w.write(np.searchsorted(v, np.c_[i[edge],j[edge]]).astype('<u2').tobytes())
    w.write(np.flatnonzero(floor[v]).astype('<u2').tobytes())
    w.write(np.searchsorted(v, np.concatenate(patches)).astype('<u2').tobytes())
    w.write(np.searchsorted(v, seams).astype('<u2').tobytes())


def write(stream, candidate, *, exclude=()):
    """Fit on the selected reference. Exclude complete clips for validation."""
    s = candidate
    path = Path(os.environ['HUMMER_FIT_REFERENCE'])
    cache = os.getenv('HUMMER_FIT_CACHE')
    with np.load(path) as src:
        if (s.n != 87 or not np.array_equal(src['indices'], np.arange(len(s.tables.p)))
                or not np.array_equal(src['clip'], s.tables.d['clip'])
                or not np.array_equal(src['tick'], s.tables.d['tick'])
                or not np.array_equal(src['body.v'], s.body['v'])
                or not np.array_equal(src['body.f'], s.body['f'])
                or not np.array_equal(src['ids'], s.ids[:len(s.body['v'])])
                or not np.array_equal(src['weights'], s.weights[:len(s.body['v'])].astype('f4'))
                or not np.array_equal(src['origins'], s.origins)):
            raise ValueError('Expected a full, matching fit reference')
        if set(exclude)-set(src['clip']):
            raise ValueError('Unknown holdout clip')
        mask = ~np.isin(src['clip'],exclude)
        if mask.sum()<1280:
            raise ValueError('Need at least 1280 calibration poses')
        if src['skin'].shape != (len(mask),87,4,4) or not np.isfinite(src['skin']).all():
            raise ValueError('Invalid reference palette')
        y = src['skin'][mask,:,:3].transpose(0,1,3,2).astype(float)
    x, mode, base = _inputs(s, path, Path(cache) if cache else None)
    y[:,:,3] += np.einsum('ntij,ti->ntj', y[:,:,:3], s.origins)
    _ints(stream, 0x534f4c31)
    _real(stream, s.origins)
    _elastic_tables(stream, Reduced(s))
    for body in (True,False):
        _corrective(stream, x[mask], base[mask], y, mode[mask], body)
    _guards(stream, s, y)
