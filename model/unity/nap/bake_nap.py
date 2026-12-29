"""Bake short, fitted underfur into the Unity body UV atlas."""

import argparse
import ctypes
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zlib

import numpy as np

HERE = Path(__file__).resolve().parent
MODEL = HERE.parents[1]
sys.path[:0] = [str(MODEL / "portrait"), str(MODEL / "bake")]
import albedo
import flow
import pigment
import project as atlas_projection
import raster


def read_source(path, size, digest):
    """Read the RGB8, filter 0, bottom-left colour map emitted by raster.png."""
    if albedo.digest(path) != digest:
        raise ValueError("Atlas digest mismatch")
    data = path.read_bytes()
    offset = data.index(b"IDAT") + 4
    length = int.from_bytes(data[offset - 8:offset - 4], "big")
    payload = zlib.decompress(data[offset:offset + length])
    rows = np.frombuffer(payload, "u1").reshape(size, 1 + 3 * size)
    if rows[:, 0].any():
        raise ValueError("Expected the original albedo bake from model/portrait")
    return rows[::-1, 1:].reshape(size, size, 3)


def project(data, face, bary, scale, size):
    """Interpolate the frame and express the groom's local lay in UV texels."""
    corners = data["f"][face]
    def at(a):
        return np.einsum("ij,ijk->ik", bary, a)

    p = at(data["v"][corners])
    u, v, n = np.moveaxis(atlas_projection.frame(data["n"][corners], data["tangent"][face], bary), 1, 0)
    comb, length, rise, coverage, inside = flow.comb(p, n, scale)
    x, y, z = p.T
    s = flow.smooth
    coverage *= s(.05, .14, z)
    # Preserve bare lids and nasal leather. The two separate exposed
    # inserts aren't part of the body texture.
    X, Y, Z = abs(x)/scale, (-y-2.115)/scale, (z-9.499)/scale
    edge = pigment.lid_space(X, Z, np.sign(x))[3]
    coverage *= 1 - s(.43, .69, Y)*s(.04, .008, edge)
    shoulder = s(-.28, 1., y)*s(6.87, 6.1, y)*s(4.9, 5.61, z)
    brow = s(.073, .31, Z)*s(.23, .56, Y)*s(1.2, .91, X)
    # Introduce coherent, small bends from the same comb as groom.strand.
    a, b, c = 4.2*x-2.4*y+3.1*z, 2.3*x+4.56*y-.77*z, -2.1*x+1.4*y+4.94*z
    turn = np.sin(a+.77*np.sin(c)) + .66*np.sin(b+np.sin(a))
    ripple = np.sin(2.52*a+np.sin(2.1*c)+b)*np.cos(1.6*b+1.2*np.sin(c))
    wave = (.091*turn+.081*ripple)*(1.-.54*inside)
    guide = flow.unit(comb + wave[:,None]*np.cross(n,comb))
    # Follow the pale helix and down near the entrance of the ear.
    rim = np.zeros_like(x)
    furnishing = np.zeros_like(x)
    ear = (Z > .14) & (abs(Y) < .83) & (X > .37)
    if ear.any():
        shell, bowl, U, V, h = pigment.ear_surface(X[ear], Y[ear], Z[ear], np.sign(x[ear]), n[ear])
        rim[ear] = pigment.helix(shell, U, V, h)
        medial = s(-.03, -.66, U) * s(-.61,-.03,V)
        base = s(.33,.63,h)*s(.84,.59,h)*s(.89,-.11,U)
        cuff = s(.43,.94,abs(U))*s(.28,.61,h)
        furnishing[ear] = bowl * np.maximum.reduce([medial,base,.64*cuff])
        coverage[ear] = np.maximum(coverage[ear], .46*bowl + .45*furnishing[ear])
    # The leather has fine white down at its upper edge. Subdue the
    # strong pink halo where its root pigment continues into white hair.
    down = s(.29,.106,X)*s(1.03,1.26,Y)*s(-.64,-.39,Z)*s(-.24,-.38,Z)
    # Solve the per-triangle differential in the interpolated Mikk frame.
    # Using just the two dot products as UV offsets assumes equal U/V
    # density and zero shear, which is untrue over the cheek and crown.
    tri = data["v"][corners]
    uv = data["uv"][face]
    A, B = tri[:, 1]-tri[:, 0], tri[:, 2]-tri[:, 0]
    gu, gv = flow.dot(guide,u), flow.dot(guide,v)
    # Carry the smooth tangent axes to the actual facet by their
    # shortest rotation. Flattening the edges onto the smooth plane
    # can fold at the rolled helix and the undersides of the toes.
    normal = flow.unit(np.cross(A, B))
    bisector = (normal+n)/(1+flow.dot(n,normal))[:, None]
    u = u - flow.dot(u,normal)[:, None]*bisector
    v = v - flow.dot(v,normal)[:, None]*bisector
    au, av, bu, bv = flow.dot(A,u), flow.dot(A,v), flow.dot(B,u), flow.dot(B,v)
    det = au*bv - av*bu
    if np.any(det <= 0):
        raise ValueError("Invalid UV tangent frame")
    delta = ((gu*bv - gv*bu)[:,None]*(uv[:,1]-uv[:,0])
             +(gv*au - gu*av)[:,None]*(uv[:,2]-uv[:,0])) / det[:,None]
    pixels = np.linalg.norm(delta,axis=1)
    reach = length * size * pixels / np.hypot(1,rise)
    cap = s(.20,.66,Z)*s(-.48,.38,Y)*s(.92,.51,X)
    portrait = s(7.9,9.11,z)*s(-.16,-1.47,y)
    # A guard lock picks up the colour of its neighbours in rest space.
    # Keep the fine variation coherent across the UV splits at the ears.
    lock = pigment._noise(29*x+4*y,27*y-5*z,25*z+6*x)
    lock += .53*pigment._noise(56*x,61*y,58*z)
    return np.column_stack([delta/pixels[:,None], reach, coverage, inside, rim, shoulder, brow,
                            down, cap, portrait, furnishing, lock, data["island"][face]+1])


def join_mips(linear, covered, data, border):
    """Solve for matching linear colour on opposite sides of all UV cuts.

    A row of the system samples the bilinear footprints of both copies
    with opposite signs. A mip pixel contributes a q x q box of original
    texels. Constrain the actual mapped texels more than unused padding.
    """
    from scipy.sparse import csr_matrix, vstack

    start, end = albedo.seam_copies(data)
    span = np.linalg.norm(end-start,axis=2).max(axis=1)
    size = len(linear)
    filters, footprints = [], []
    q = 1
    while 1.5*q <= border:
        n = size // q
        steps = np.maximum(3, np.ceil(3.25*span*n).astype(int))
        edge = np.repeat(np.arange(len(steps)),steps)
        t = (np.arange(len(edge))+.5 - (np.cumsum(steps)-steps)[edge])/steps[edge]
        coords = start[edge]+t[:,None,None]*(end-start)[edge]
        left, a = albedo.footprint(n,coords[:,0])
        right, b = albedo.footprint(n,coords[:,1])
        pixels, columns = np.unique(np.column_stack([left,right]).ravel(),return_inverse=True)
        weights = csr_matrix((np.column_stack([a,-b]).ravel(),columns,
                              np.arange(len(edge)+1)*8), shape=(len(edge),len(pixels)))
        filters.append(weights)
        y, x = np.divmod(pixels, n)
        offsets = np.arange(q)[:, None]*size + np.arange(q)
        footprints.append((y*size+x)[:, None]*q + offsets.ravel())
        q *= 2

    ids = np.unique(np.concatenate([block.ravel() for block in footprints]))
    rows = []
    for sample, block in zip(filters, footprints):
        count = block.shape[1]
        pick = csr_matrix((np.full(block.size, 1/count),
                           np.searchsorted(ids, block).ravel(), np.arange(0, block.size+1, count)),
                          shape=(len(block), len(ids)))
        rows.append(sample @ pick)
    a = vstack(rows, format="csr", dtype="f4")
    base = linear.reshape(-1,3)[ids]
    rest = np.where(covered.ravel()[ids], .052, .0015).astype("f4")[:,None]
    # Bound the Jacobi step by the row sum of |A|.T @ |A| plus regularization.
    mass = abs(a).T @ np.asarray(abs(a).sum(axis=1))
    rate = .93 / (mass + rest)
    colour = base
    for _ in range(40):
        delta = a.T @ (a @ colour) + rest*(colour-base)
        colour = np.clip(colour-rate*delta, 0, 1)
    linear.reshape(-1,3)[ids] = colour
    return {"texels":len(ids), "levels":len(filters), "max_change":float(abs(colour-base).max())}


def run_fibres(field, linear, out):
    with tempfile.TemporaryDirectory(dir=out) as folder:
        lib = Path(folder)/"fibres.so"
        subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-O3", "-shared", "-fPIC",
                        str(HERE/"fibres.cpp"), "-o", str(lib)], check=True)
        fn = ctypes.CDLL(str(lib)).bake
        array = np.ctypeslib.ndpointer(dtype=np.float32, ndim=3, flags="C_CONTIGUOUS")
        fn.argtypes = [ctypes.c_int, array, array]
        fn.restype = None
        fn(len(field), field, linear)


def bake(cage, uv, atlas, out, variant):
    report = json.loads((atlas / "albedo.json").read_text())
    scale = float((cage / "headscale").read_text())
    for p in [uv, cage / "body.npz"]:
        if albedo.digest(p) != report["inputs"][p.name]:
            raise ValueError("Map registered on another surface")
    if scale != report["headscale"]:
        raise ValueError("Map registered to another skull scale")
    info = report["maps"][variant]
    size = info["size"]
    name = "albedo-" + variant + ".png"
    source = read_source(atlas/name, size, info["file_sha256"])
    out.mkdir(parents=True,exist_ok=False)
    with np.load(uv, allow_pickle=False) as npz:
        data = dict(npz)
    field = np.zeros((size,size,14), "f4")
    for face, x, y, bary in raster.samples(data["uv"],size):
        field[y,x] = project(data,face,bary,scale,size)
    print("Projected", np.count_nonzero(field[:,:,-1]), "roots", flush=True)
    linear = np.ascontiguousarray(albedo.decode(source))
    run_fibres(field,linear,out)
    covered = field[:,:,-1] != 0
    del field
    np.clip(linear, 0, 1, out=linear)
    raster.dilate(linear, covered, np.inf)
    print("Seam filter", join_mips(linear,covered,data,info['padding_px']), flush=True)
    rgb = albedo.encode(linear)
    raster.png(out/name, rgb, srgb=True)
    (out/"undercoat.json").write_text(json.dumps(dict(
        tier=variant, input=info["file_sha256"], pixels=size, output=albedo.digest(out/name),
        source=albedo.digest(HERE/"bake_nap.py"), fibres=albedo.digest(HERE/"fibres.cpp")),
        indent=2)+"\n")
    print(out/name, flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    for arg in ("cage","uv","atlas","out"):
        ap.add_argument(arg,type=Path)
    ap.add_argument("--variant",choices=["mobile","desktop"],default="mobile")
    args = ap.parse_args()
    bake(**vars(args))
