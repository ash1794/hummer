"""Pack a downsampled fitted groom for Unity, in neutral sculpt coordinates."""

from pathlib import Path
import struct
import sys
import tempfile

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from articulation.mouth import keep_follicles
sys.path.insert(0, str(HERE.parents[1] / "portrait"))
from assembly import follow, rotations, triangles
from coat_clearance import Clearance
from flow import smooth, unit
from groom import scatter, strand
from pigment import lid_space, pigment
from runtime_features import blink_keys

if __package__:
    from .motion_clearance import sweep
else:
    from motion_clearance import sweep


# Four knots from the studio shaft. Keep the first and last edges narrow.
KNOTS = [0, 2, 4, 5]
COUNT = 58000
# Runtime reconstructs the largest weight and moment from the other three.
RECORD = np.dtype([
    ("root", "<f4", 3), ("offset", "<i2", (3, 3)), ("normal", "u1", 3),
    ("width", "u1"), ("dye", "u1", 4), ("joints", "u1", 4),
    ("weight", "<f4", 3), ("moment", "<i2", (3, 3)),
])


def _skin(v, ids, weights):
    if (ids.shape != (len(v), 4) or weights.shape != ids.shape or ids.dtype.kind not in "iu"
            or ids.min() < 0 or ids.max() >= 87 or np.any(weights < 0)
            or not np.allclose(weights.sum(axis=1), 1., atol=1e-6, rtol=0)):
        raise ValueError("Expected four validated skin influences per body vertex")
    skin = np.zeros((len(v), 87), "f4")
    np.add.at(skin, (np.arange(len(v))[:, None], ids), weights)
    return skin


def attach(v, n, tri, bary, skin):
    """Choose a surface point with at most four distinct joint influences.

    In a crease the three corners together can use five or more joints.
    Move those follicles to the nearest available edge or corner before
    evaluating the comb. Never throw away a joint on a moving follicle.
    """
    support = skin[tri] > 0
    crowded = support.any(1).sum(1) > 4
    corners = v[tri[crowded]]
    target = np.einsum("ni,nij->nj", bary[crowded], corners)
    best = np.full(len(target), np.inf)
    fixed = np.zeros_like(bary[crowded])
    for i in range(3):
        for j in (i, (i + 1) % 3):
            edge = corners[:, j] - corners[:, i]
            delta = target - corners[:, i]
            t = np.clip((delta * edge).sum(1) / np.maximum(1e-12, (edge*edge).sum(1)), 0., 1.)
            d2 = ((delta - t[:, None]*edge)**2).sum(1)
            fewer = (support[crowded, i] | support[crowded, j]).sum(1) <= 4
            better = fewer & (d2 < best)
            best[better] = d2[better]
            fixed[better] = 0.
            fixed[better, i] = 1. - t[better]
            fixed[better, j] += t[better]
    bary = bary.copy()
    bary[crowded] = fixed
    p = np.einsum("ni,nij->nj", bary, v[tri])
    norm = unit(np.einsum("ni,nij->nj", bary, n[tri]))
    return p, norm, bary


def bind(data, v, tri, bary, skin):
    """Factor three corner skinning operations into four joint reads.

    For joint j, W_j = sum_i b_i w_ij and M_j = sum_i b_i w_ij (v_i - p).
    A shaft point p+d maps to sum_j B_j [W_j*(p+d)+M_j, W_j]. At d=0
    this is exactly the barycentric sum of the three skinned corners.
    Interpolating skin weights alone would drop the M_j terms.
    """
    w = np.einsum("ni,nij->nj", bary, skin[tri])
    if np.any((w > 0).sum(1) > 4):
        raise ValueError("Too many joints on a follicle")
    j = np.argpartition(-w, 3, axis=1)[:, :4]
    weights = np.take_along_axis(w, j, axis=1)
    order = np.argsort(-weights, axis=1, kind="stable")
    j = np.take_along_axis(j, order, axis=1)
    weights = np.take_along_axis(weights, order, axis=1)
    data["joints"] = np.where(weights > 0, j, 0)
    data["weight"] = weights[:, 1:]
    corner = skin[tri[:, :, None], j[:, None, 1:]]
    moment = np.einsum("ni,nij,nik->njk", bary, corner, v[tri] - data["root"][:, None])
    data["moment"] = _short(moment, 262144.)


def _short(values, scale):
    raw = np.rint(values * scale)
    if not np.isfinite(raw).all() or np.max(abs(raw)) > 32767:
        raise ValueError("Coat geometry outside the packed range")
    return raw.astype("<i2")


def _byte(values):
    if not np.isfinite(values).all():
        raise ValueError("Invalid groom attribute")
    return np.rint(255 * np.clip(values, 0., 1.)).astype("u1")


def _scatter(v, n, faces, skin, scale):
    rng = np.random.default_rng(941)
    _, _, area, tri, bary = scatter(v, n, faces, COUNT, rng, scale, bindings=True)
    # The few long white locks inside the rolled ear have very small
    # source patches. Sample the same comb there at portrait density.
    center = v[faces].mean(1)
    pinna = (center[:, 2] > 10.) & (abs(center[:, 1] + 2.115) < .91)
    _, _, _, ear, uv = scatter(v, n, faces[pinna], 18000, rng, scale, bindings=True)
    tri, bary = np.vstack((tri, ear)), np.vstack((bary, uv))
    p, norm, bary = attach(v, n, tri, bary, skin)
    points, radius, dye, keep = strand(p, norm, scale, rng, COUNT/area, selection=True)
    extra = np.flatnonzero(keep) >= COUNT
    arc = np.linalg.norm(points[:, -1] - p[keep], axis=1)
    drawn = ~extra | ((arc > .16) & (dye[:, 1] > .55) & (radius[:, 1] > .0023))
    keep[keep] = drawn
    main = (tri[keep], bary[keep], p[keep], norm[keep], points[drawn][:, KNOTS],
            radius[drawn][:, KNOTS], dye[drawn])

    # Preserve the established random stream above. Add fine roots at
    # the bridge, temples and concha. Reserve a second group in the long
    # bib and underside where folding removes many guards in motion.
    x, y, z = center.T
    face = (z > 8.12) & (y < -2.14) & (z < 10.25)
    bib = (z > 4.25) & (z < 8.25) & (y < .52)
    skirt = (z > 3.35) & (z < 5.22) & (y > .62) & (y < 6.24) & (abs(x) < 1.34)
    groups = [main]
    for mask, count in ((face, 7100), (pinna, 3300), (bib | skirt, 4400)):
        _, _, _, tri, bary = scatter(v, n, faces[mask], count, rng, scale, bindings=True)
        p, norm, bary = attach(v, n, tri, bary, skin)
        pts, r, c, chosen = strand(p, norm, scale, rng, COUNT/area, selection=True)
        groups.append((tri[chosen], bary[chosen], p[chosen], norm[chosen],
                       pts[:, KNOTS], r[:, KNOTS], c))
    return tuple(np.concatenate(values) for values in zip(*groups))


def _fringe(p, norm, pts):
    """Stagger long tufts and roll their free ends at the soft lower edge."""
    x, y, z = p.T
    length = np.linalg.norm(pts[:, -1]-p, axis=1)
    trunk = smooth(2.4, 4.1, z)*smooth(8.8, 7.7, z)*smooth(9.2, 7.5, y)
    underside = smooth(5.7, 4.1, z)*smooth(.32, -.53, norm[:,2])
    bib = smooth(.64, -.53, y)*smooth(-2.9, -2., y)
    region = trunk*(.16 + .84*np.maximum(underside,bib))*smooth(.33,.73,length)
    plume = smooth(8.9,10.4,y)*smooth(.57,.88,length)
    free = np.maximum(region, .48*plume)
    rng = np.random.default_rng(812)
    a, b, f = rng.standard_normal((3, len(x)), dtype="f4")
    direction = unit(pts[:, -1]-p)
    sideways = unit(np.cross(direction,norm))
    lift = np.cross(sideways,direction)
    # Coarse waves follow neighbouring follicles. A second curl splits
    # each wave near its tip and breaks up the straight downward fringe.
    wave = np.sin(9.4*x+6.2*y+2.5*z+.66*np.cos(4.6*x-5.1*y))
    swirl = .093*wave+.074*np.clip(a,-2.,2.)
    bend = .056*np.cos(6.7*z-9.1*y)+.051*np.clip(b,-2.,2.)
    roll = lift*bend[:,None] + sideways*swirl[:,None]
    short = free*np.clip(.124+.127*f+.046*wave,0.,.36)
    for i,t in enumerate((.37,.81,1.),start=1):
        arc = t*(1.63*t-.63)
        pts[:,i] -= (pts[:,i]-p)*(short*t)[:,None]
        pts[:,i] += roll*(arc*length*free)[:,None]



def _appearance(data, p, norm, scale, pts, radius, dye):
    # Multiple fibres share a centreline on the GPU. Limit contrast per
    # lock while keeping the plume pigment evaluated at its visible end.
    x, y, z = p.T
    plume = smooth(8.27, 10.1, y)
    ear = smooth(9.87, 10.21, z)*smooth(.38, .76, abs(x))*smooth(.96, .6, abs(y+2.115))
    reach = np.linalg.norm(pts[:, -1] - p, axis=1)
    base = pigment(p, norm, scale)
    variance = .30 + .59*np.maximum(plume, ear)
    dye = base + (dye-base)*variance[:, None]
    # Keep the wet line open. An eye-width card would cover the very
    # short nap on the lid, even if its centreline cleared the insert.
    edge = lid_space(abs(x)/scale, (z-9.499)/scale, np.sign(x))[3]
    lid = smooth(-2.59, -2.98, y)*smooth(.12, .022, edge)
    width = .021 + .034*smooth(.091, .47, reach)
    width *= np.clip((radius[:, 1]/.002)**.35, .72, 1.16)
    width *= (1.-.46*ear)*(1.-.31*plume)*(1.-.62*lid)
    width = np.minimum(width, .176*reach)
    data["width"] = _byte(width / .080)
    data["dye"][:, :3] = _byte(dye)
    data["dye"][:, 3] = _byte((.89 - .26*ear)*(1.-.76*lid))


def centrelines(data):
    """Unposed shader centrelines including the buried first knot."""
    p = data["root"]
    direction = unit(data["normal"].astype("f4") / 127.5 - 1.)
    knots = p[:, None] + data["offset"].astype("f4") / 16384.
    return np.concatenate(((p - .0018*direction)[:, None], knots), axis=1)


def _surface(cage, uv, refined):
    pose, faces = {}, {}
    for name in ("body", "Eye.L", "Eye.R", "Nose"):
        with np.load(cage / (name + ".npz")) as part:
            faces[name] = triangles(part["f"])
            position = part["v"]
            if refined is not None:
                if not np.array_equal(position, refined[name + ".base.v"]):
                    raise ValueError(f"Different expression base for {name}")
                position = refined[name + ".v"]
                if position.shape != part["v"].shape or not np.isfinite(position).all():
                    raise ValueError(f"Invalid expression surface for {name}")
            pose[name] = position
    if not np.array_equal(uv["v"], pose["body"]) or not np.array_equal(uv["f"], faces["body"]):
        raise ValueError("Coat and skinned body use different surfaces")
    return pose, faces


def build(cage, uv, ids, weights, *, poses=None, refined=None):
    """Use unconverted sculpt palettes. A sample subset tests only those poses."""
    pose, surfaces = _surface(cage, uv, refined)
    v, n, faces = (uv[key] for key in ("v", "n", "f"))
    skin = _skin(v, ids, weights)
    scale = float((cage / "headscale").read_text())
    # Keep the original neutral comb and dye when the expression moves.
    # Transport only affected follicles on the unchanged triangulation.
    if refined is None:
        base, base_n = v, n
        _, keys = blink_keys(cage)
        blink = keys["body"]
    else:
        base = refined["body.base.v"]
        base_n = uv.get("base_n", refined["body.base.n"])
        blink = refined["body.blink"]
    tri, bary, p, norm, pts, radius, dye = _scatter(base, base_n, faces, skin, scale)
    _fringe(p, norm, pts)
    data = np.empty(len(p), RECORD)
    _appearance(data, p, norm, scale, pts, radius, dye)
    if refined is not None:
        moved = np.any(base != v, axis=1)[tri].any(axis=1)
        comb = rotations(base, faces, v)
        pts[moved] = follow(pts[moved], p[moved], tri[moved], bary[moved], v, comb)
        p[moved] = np.einsum("ni,nij->nj", bary[moved], v[tri[moved]])
        norm[moved] = unit(np.einsum("ni,nij->nj", bary[moved], n[tri[moved]]))
    checks = HERE.parents[2] / "checks"
    checks.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="fitted-coat-", dir=checks) as folder:
        guard = Clearance.fitted(cage, pose, folder)
        keep = guard.fit(pts, radius, v[tri], p)
        data["root"] = p
        data["normal"] = _byte(.5 + .5*norm)
        data["offset"] = _short(pts[:, 1:] - p[:, None], 16384.)
        bind(data, v, tri, bary, skin)
        keep &= (data["width"] > 0) & ~guard.failures(centrelines(data), radius)
    if np.mean(keep) < .98:
        raise ValueError(f"Lost too many fitted roots ({sum(~keep)} of {len(p)})")
    # Leave the moving lid triangles to the pigmented surface. Their
    # local blink morph is independent of the head's rigid palette.
    moving = np.any(blink[1:] != blink[0], axis=(0,2))
    keep &= ~np.any(moving[tri], axis=1)
    keep &= keep_follicles(tri)
    # Soft down first, then the longer guard layer. One ordered blend
    # draw, with the opaque skin already in the depth buffer.
    order = np.argsort(np.linalg.norm(pts[:, -1] - p, axis=1), kind="stable")
    order = order[keep[order]]
    if poses is not None:
        with tempfile.TemporaryDirectory(prefix="fitted-motion-", dir=checks) as folder:
            locks = data[order]
            blocked = sweep(folder, pose, surfaces, ids, weights, locks, centrelines(locks), poses)
            order = order[~blocked]
            if not len(order):
                raise ValueError("The motion sweep rejected the entire coat")
    return data[order], tri[order], bary[order]


def fibres():
    """Linear opacity of individual strands within a lock, mipmapped on load."""
    rng = np.random.default_rng(874)
    v, u = np.mgrid[:128, :64] + .5
    t = v/128.
    alpha = np.full_like(t, .13)
    for x in np.linspace(2, 62, 15):
        a, b, c = rng.uniform(-2.8, 2.8, 3)
        line = x + a + b*t + c*np.sin(np.pi*t)
        width = rng.uniform(.69, 1.48)*(1.23-.64*t)
        alpha += rng.uniform(.56, .95) * np.exp(-.5*((u-line)/width)**2)
    return _byte(alpha*smooth(0., 8., np.minimum(u, 64.-u)))


def write(stream, cage, uv, ids, weights, *, poses=None, refined=None):
    data, _, _ = build(cage, uv, ids, weights, poses=poses, refined=refined)
    stream.write(struct.pack("<4sII", b"COAT", 1, len(data)))
    stream.write(fibres().tobytes())
    stream.write(data.tobytes())
    return len(data)
