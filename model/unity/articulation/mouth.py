"""Add a recessed mouth and tongue to the fitted lip, without opening the shell.

The outer loop and eyelid keys stay untouched. Split each interior triangle
on its own plane so neutral positions, UVs and the existing diagonal survive.
Only the interior of the lip uses the otherwise unused three eyelid vectors.
"""

from functools import lru_cache

import numpy as np
from scipy.spatial import Delaunay


# Material coordinates from the standing cage. Top to bottom, right to left.
# Keep the high and low borders clear of the nose insert and hair follicles.
LIP = np.array([
    [559,9043,558,9041,557,9039,556,9037,555,9035,554,9033,553],
    [9046,24203,9044,24202,9042,24201,9040,24200,9038,24199,9036,24198,9034],
    [581,9086,580,9084,579,9082,578,9080,577,9078,576,9076,575],
    [9089,24224,9087,24223,9085,24222,9083,24221,9081,24220,9079,24219,9077],
    [586,9095,587,9096,588,9097,589,9098,590,9099,591,9100,592],
    [9056,24209,9058,24210,9060,24211,9062,24212,9064,24213,9066,24214,9068],
    [564,9055,565,9057,566,9059,567,9061,568,9063,569,9065,570]
])


def smooth(a, b, t):
    u = np.clip((t-a)/(b-a), 0., 1.)
    return u*u*(3.-2.*u)


@lru_cache(None)
def pattern(border, steps=4):
    """Don't subdivide the original perimeter edges shared with the muzzle."""
    coords = []
    for i in range(steps+1):
        for j in range(steps+1-i):
            w = (steps-i-j,i,j)
            if steps in w or not any(b and k == 0 for b,k in zip(border,w)):
                coords.append(w)
    w = np.array(coords)
    return w, Delaunay(w[:,1:]).simplices


def refine(patch, triangles):
    y,x = np.indices(patch.shape)
    uv = {k:(i,j) for k,i,j in zip(patch.flat,x.flat,y.flat)}
    vertices, faces, coeff = {}, [], []
    for tri in triangles:
        coords = np.array([uv[k] for k in tri])
        border = []
        for i in range(3):
            a,b = coords[(i+1)%3],coords[(i+2)%3]
            border.append(np.any((a==b)&((a==0)|(a==[12,6]))))
        weights, cells = pattern(tuple(border))
        row = []
        for w in weights:
            key = tuple(w@coords)
            if key not in vertices:
                vertices[key] = len(vertices)
                coeff.append((tri,w/w.sum()))
            row.append(vertices[key])
        faces.extend(np.array(row)[cells])
    coords = np.array(list(vertices),float)
    coords /= coords.max(axis=0)
    ids, bary = map(np.array,zip(*coeff))
    return coords,np.array(faces),ids,bary


def normals(v, faces):
    a,b,c = v[faces].transpose(1,0,2)
    fn = np.cross(b-a,c-a)
    n = np.zeros_like(v)
    for j in faces.T:
        np.add.at(n,j,fn)
    lengths = np.linalg.norm(n,axis=1)
    if lengths.min() < 1e-10:
        raise ValueError("Collapsed fitted lip normal")
    return n/lengths[:,None]


def mouth(body, src, triangles):
    """Run after UV splitting, the neutral expression, and blink key packing."""
    if not np.all(np.bincount(src)[LIP] == 1):
        raise ValueError("A chart boundary crosses the fitted lip")
    patch = np.empty(src.max()+1, int)
    patch[src] = np.arange(len(src))
    patch = patch[LIP]
    selected = np.isin(triangles,patch).all(1)
    if selected.sum()!=144 or np.any(body['blink'][patch]):
        raise ValueError("Unexpected lip topology or overlap with eye keys")
    if np.any(body['id'][patch,0]!=13) or np.any(body['weight'][patch,0]!=1.):
        raise ValueError("Lip lost contact with the skull")
    coords, cells, ids, weights = refine(patch,triangles[selected])
    nearest = ids[np.arange(len(ids)),weights.argmax(1)]
    data = body[nearest].copy()
    for k in ('p','n','uv','t'):
        data[k] = np.einsum('ijk,ij->ik',body[k][ids],weights)
    x,t = coords.T
    x = 2*x-1
    # Fold a pocket into the head between the outer lip and the mandible.
    # Shape the blade on the floor of this pocket, with a round end and
    # a shallow median groove. At rest it is flush with the existing groove.
    center = smooth(1.,.20,abs(x))
    pocket = center*np.sin(np.pi*t)**2
    edge = smooth(1.,.66,abs(x))*smooth(.02,.24,t)*smooth(.98,.79,t)
    r = np.hypot(x/.54,(t-.586)/.268)
    blade = smooth(1.,.70,r)
    tip = smooth(1.,.32,r)*(1.-.065*np.exp(-420.*x*x))
    open_delta = np.column_stack((0.*x, .094*pocket-.044*tip,
                                  .014*center*np.sin(2.*np.pi*t)))
    lick_delta = tip[:,None]*np.array([0.,-.343,-.090])
    data['feature'] = np.column_stack((edge,blade,tip,np.full(len(t),3.)))
    data['blink'][:,0] = open_delta
    data['blink'][:,1] = lick_delta
    data['shutN'] = normals(data['p']+open_delta,cells)
    data['blink'][:,2] = normals(data['p']+.51*open_delta+lick_delta,cells)

    # Reuse all original indices. No duplicate vertices along any shared edge.
    new = weights.max(1) < 1.
    interior = (abs(x)<1.) & (t>0.) & (t<1.)
    if np.any(new & ~interior):
        raise ValueError("Unexpected lip boundary vertex")
    original = ~new & interior
    body[nearest[original]] = data[original]
    remap = nearest.copy()
    remap[new] = len(src)+np.arange(new.sum())
    return (np.concatenate((body,data[new])),np.concatenate((src,src[nearest[new]])),
            np.concatenate((triangles[~selected],remap[cells])))


def keep_follicles(tri):
    """Only the interior of the moving mouth lacks a matching coat morph."""
    return ~np.isin(tri, LIP).all(axis=1)
