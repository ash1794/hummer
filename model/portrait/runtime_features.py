"""Offline attributes for the fitted eye and nose inserts.

build() preserves the neutral sculpt coordinates and vertex order. Use the
original mesh to audit contact, and pack() for triangle rendering with Unity
1.1.0's feature shader. Both use the same 0–2 diagonal. Only shader vertices
on the wet rim and its hidden return are split. No second surface sits on
the cornea.

Positions and normals use the right-handed sculpt axes, +Z up, −Y forward.
The independent 'rest' field is in the browser shader's original feature
coordinates (+Y up, +Z forward), as consumed by growth.xyz in HummerFur.
All colours are linear RGB. Carry the inserts rigidly on Head.
"""
from pathlib import Path

import numpy as np


_ORIGIN = np.array((0., -2.115, 9.499))
_WET = -.83
_NOSE = .06


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0., 1.)
    return t * t * (3. - 2. * t)


def _lerp(a, b, t):
    t = np.asarray(t)[..., None]
    return (1. - t) * a + t * b


def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1.e-9)


def _angular(a, count, rng):
    ring = rng.standard_normal(count)
    x = a * count / (2. * np.pi)
    i = np.floor(x).astype(int)
    t = _smooth(0., 1., x - i)
    return ring[i % count] * (1. - t) + ring[(i + 1) % count] * t


def iris_preview(rest, side, seed=941, gaze=(0., .006, .0048, .0155), sunset=.47):
    """Sample a front-view iris for an offline still, at vertices or texels.

    Uses the released pupil response and coordinate convention. Cycles
    supplies the highlights. The live shader supplies its own texture grain,
    refraction, time of day and gaze, so only 'c' is runtime albedo.
    """
    x = rest[..., 0] + side * gaze[2] - gaze[0]
    y = rest[..., 1] + .0032 - gaze[1]
    r = np.hypot(21.1 * x, 22.75 * y)
    angle = np.arctan2(y, x)
    aperture = gaze[3] + .0049 + .009 * sunset
    dusk = _smooth(.016, .034, aperture)
    u = np.abs(x) / min(.033, .008 + .738 * aperture)
    v = (y + .001) / (.028 + .005 * dusk)
    pupil = np.hypot(u, v) + .333 * (1. - dusk) * (u + v*v - np.hypot(u, v))
    rng = np.random.default_rng(seed + int(side > 0))
    wave = _angular(angle, 14, rng) * .049 * (r - .64)
    cords = _angular(angle + wave, 73, rng)
    fibre = _angular(angle - .66 * wave, 201, rng)
    fleck = _angular(angle + .023 * np.sin(r * 20. + angle * 4.), 326, rng)
    gaps = _angular(angle + .024 * np.sin(29. * r + 3. * angle), 194, rng)
    collar = np.exp(-((pupil - 1.14 - .067 * cords - .058 * fleck) / .103) ** 2)
    rgb = _lerp((.041, .056, .046), (.058, .075, .052), _smooth(.44, .85, r))
    rgb = _lerp(rgb, (.099, .083, .048), .34 * collar)
    grain = .19 * cords + .21 * fibre + .135 * fleck + .126 * gaps
    grain -= .46 * _smooth(1.1, 2.4, gaps + .4 * fleck) * _smooth(1.53, 1.13, pupil)
    rgb *= np.clip(1. + grain, .12, 2.1)[..., None]
    limb = _smooth(.664, .940, r + .012 * fibre)
    rgb = _lerp(rgb, (.009, .009, .010), limb)
    shade = 1. - .57 * _smooth(-.003, .022, rest[..., 1] + .15 * np.abs(rest[..., 0]))
    shade *= 1. - .34 * _smooth(.025, .048, np.abs(rest[..., 0]))
    rgb *= (1.01 * shade * (1. - .53 * dusk))[..., None]
    return _lerp((.0017, .0024, .0041), rgb, _smooth(.96, 1.055, pupil)).astype('f4')


def _axis(side):
    axis = _unit(np.array((side * .250 + .067, -.967, -.016)))
    lateral = _unit(np.array((-axis[1], axis[0], 0.)))
    return axis, lateral


def _eye(mesh, p, side, seed):
    # Resolve gaze on the spherical cap. The flattened control loops tuck
    # their top edges under the narrow eyelid opening.
    axis, lateral = _axis(side)
    basis = np.stack([lateral, np.cross(axis, lateral), axis])
    radial = p - np.array((side * .402, -.687, .004))
    local = np.einsum('ij,kj->ik', radial, basis)
    rest = local * (.224, .236, .226) + (-.0048 * side, .0018, -.391 * .226)
    # HummerFur owns the moving limbus, pupil and skylight. Neutral pigment
    # stays independent of gaze so the eye does not carry a second pupil.
    shade = 1. - .38 * _smooth(.036, .139, local[:, 1])
    shade *= 1. - .33 * _smooth(.126, .205, np.abs(local[:, 0]))
    color = np.array((.208, .257, .129)) * shade[:, None]
    preview = iris_preview(rest, side, seed)
    lower = _smooth(.041, -.087, p[:, 2] - .23 * (np.abs(p[:, 0]) - .49))
    tear = np.exp(-((np.abs(p[:, 0]) - .284) / .046) ** 2 - ((p[:, 2] + .11) / .07) ** 2)
    water = _lerp((.008, .005, .005), (.027, .012, .011), lower)
    water = _lerp(water, (.089, .031, .027), tear)
    front = np.isin(mesh['z'], ('Pupil', 'Iris'))
    tag = -3. if side == 1 else -4.
    skin = np.full(len(p), _WET)
    face = np.where(front, tag, _WET)
    ids = np.unique(mesh['f'][front])
    skin[ids] = tag
    # Keep the cap optically smooth across the turn to the darker roll.
    normals = mesh['n'].copy()
    normals[ids] = _unit(radial[ids])
    color[skin == _WET] = water[skin == _WET]
    preview[skin == _WET] = water[skin == _WET]
    return dict(rest=rest, c=color, preview=preview, n=normals,
                surface=skin, face_surface=face.repeat(2), water=water)


def _leather(mesh, p):
    x, y, z = p.T
    # Register the leather pattern to the two physical nostril openings.
    # The wider muzzle study carries them outward and slightly lower.
    naris = np.concatenate((mesh['g.Naris.L'], mesh['g.Naris.R']))
    width = np.mean(np.abs(x[naris]))
    x = np.abs(x) * (.1143 / width)
    z = z - np.mean(z[naris]) - .593
    inset = y - y.min()
    arch = -.59 + .205 * (x - .122) - 1.34 * (x - .127) ** 2
    bore = np.exp(-((z - arch) / (.024 - .011 * _smooth(.137, .183, x))) ** 4)
    bore *= _smooth(.064, .094, x) * _smooth(.198, .173, x)
    recess = _smooth(.030, .085, inset - .61 * (x - .106))
    pigment = _lerp((.636, .217, .248), (.412, .081, .116), _smooth(-.483, -.615, z))
    septum = np.exp(-(x / .083) ** 2) * _smooth(-.575, -.724, z)
    pigment = _lerp(pigment, (.153, .023, .048), septum)
    pigment = _lerp(pigment, (.021, .003, .005), np.minimum(1., 1.36 * bore * recess))
    pigment *= (1. - .21 * np.exp(-(x / .006) ** 2) * _smooth(-.553, -.641, z))[:, None]
    # The cage has matching front and rear grids across the recessed seat.
    rear = mesh['g.Leather seat']
    front = np.setdiff1d(np.arange(len(p)), rear)
    if len(front) != len(rear) or not np.allclose(p[front, ::2], p[rear, ::2], atol=1e-5):
        raise ValueError('Nose requires a registered front and rear grid')
    fade = _smooth(.078, 0., y[rear] - y[front]) * _smooth(-.551, -.456, z[front])
    pigment[front] = _lerp(pigment[front], (.717, .487, .462), .85 * fade)
    pigment[rear] = pigment[front] * (.41 + .43 * fade[:, None])
    rest = p[:, [0, 2, 1]] * (.226, .226, -.226) + (0., .018, -.0156)
    return dict(rest=rest, c=pigment, preview=pigment.copy(), n=mesh['n'],
                surface=np.full(len(p), _NOSE), face_surface=np.full(2 * len(mesh['f']), _NOSE))


def build(cage_dir, headscale=None, seed=941):
    """Return neutral Eye.L, Eye.R and Nose arrays with the cage's indexing.

    v, n, c and rest are float32 triples. f indexes triangles and source
    maps vertices to the original cage. Bind the packed c to COLOR.rgb,
    rest to growth.xyz and surface to growth.w. For unsplit import use
    face_surface per triangle and water on all corners of the wet roll.
    preview is static albedo for offline inspection.
    """
    path = Path(cage_dir)
    scale = float((path / 'headscale').read_text()) if headscale is None else headscale
    result = {}
    for name, side in (('Eye.L', 1), ('Eye.R', -1), ('Nose', 0)):
        with np.load(path / (name + '.npz'), allow_pickle=False) as mesh:
            v, q = mesh['v'], mesh['f']
            p = (v - _ORIGIN) / scale
            fields = _eye(mesh, p, side, seed) if side else _leather(mesh, p)
            part = {k: np.ascontiguousarray(a, dtype='f4') for k, a in fields.items()}
            part['v'] = v.astype('f4')
            part['source'] = np.arange(len(v), dtype='i4')
            part['f'] = q[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3).astype('i4')
            result[name] = part
    return result


def _corner_normals(part, crease):
    # Preserve authored normals where they fit the incident faces. The
    # hidden returns turn too tightly for the original area-weighted average.
    f, n = part['f'], part['n']
    a, b, c = np.moveaxis(part['v'][f], 1, 0)
    face = _unit(np.cross(b - a, c - a))
    if len(crease):
        normal = np.zeros_like(n)
        np.add.at(normal, f, face[:, None])
        n[crease] = _unit(normal[crease])
    for _ in range(8):
        dots = np.einsum('ij,ikj->ik', face, n[f])
        row, k = np.where(dots < .09)
        if not len(row):
            break
        np.add.at(n, f[row, k], face[row] * (.76 * (.09 - dots[row, k]))[:, None])
        affected = np.unique(f[row, k])
        n[affected] = _unit(n[affected])


def pack(part):
    """Split feature tags and the sharp return, retaining the source map.

    Interpolating a negative iris ID into the wet edge would switch eye
    sides mid-face. The outer edge of the wet strip doubles back behind
    the lid and needs a separate normal on its hidden side.
    """
    f = part['f'].copy()
    face = part['face_surface']
    split = part['surface'][f] != face[:, None]
    rim, remap = np.unique(f[split], return_inverse=True)
    index = np.concatenate((np.arange(len(part['v'])), rim))
    crease = []
    if len(rim):
        f[split] = len(part['v']) + remap.ravel()
        strip = split.any(axis=1)
        fold = np.intersect1d(f[strip], f[~strip])
        hidden = (~strip)[:, None] & np.isin(f, fold)
        f[hidden] = len(index) + np.searchsorted(fold, f[hidden])
        crease = np.concatenate((fold, len(index) + np.arange(len(fold))))
        index = np.concatenate((index, fold))
    result = {k: v[index] for k, v in part.items() if k not in ('f', 'face_surface', 'water')}
    result['f'] = f
    if len(rim):
        wet = slice(len(part['v']), len(part['v']) + len(rim))
        result['surface'][wet] = _WET
        for name in ('c', 'preview'):
            result[name][wet] = part['water'][rim]
    if not np.all(result['surface'][f] == face[:, None]):
        raise ValueError('Mixed feature tags after rim split')
    if len(rim) or np.all(face == _NOSE):
        _corner_normals(result, crease)
    return result


def corneal_preview(part):
    """Cycles-only per-corner normals from the portrait's corneal curvature.

    Pass the (triangle, corner, xyz) result flattened to (-1, 3) to Blender
    on the unsplit build() geometry. Keep pack()['n'] for Unity, which adds
    its optical correction in view space in DetailLight.
    """
    data = pack(part)
    n = data['n']
    cap = data['surface'] < -2.5
    if np.any(cap):
        side = 1 if np.max(data['v'][:, 0]) > 0. else -1
        axis, lateral = _axis(side)
        dome = _unit(axis + .171 * side * lateral)
        # Differentiate the radial rise from eyes._globe. The highlight
        # rolls over the iris without changing the fitted silhouette.
        cosine = np.einsum('ij,j->i', n[cap], dome)
        rise = .031 * np.exp((cosine - 1.) / .235**2)
        slope = rise / ((.391 + rise) * .235**2)
        n[cap] = _unit(n[cap] + (cosine[:, None] * n[cap] - dome) * slope[:, None])
    return n[data['f']]


def _rings(body):
    """Follow the original ordered orbit controls and their inserted midpoints."""
    rings = []
    f, z = body['f'], body['z']
    for side in ('L', 'R'):
        strip = f[z == 'Eyelid.' + side]
        if side == 'R':
            strip = strip[:, ::-1]
        across = {}
        for a, b, c, d in strip:
            across[a, b], across[b, c], across[c, d], across[d, a] = d, a, b, c
        orbit = body['g.Orbit.' + side]
        row = np.empty(32, dtype=int)
        row[::2] = orbit[:16]
        for i, (a, b) in enumerate(zip(orbit[:16], np.roll(orbit[:16], -1))):
            row[2*i + 1], = [m for m in orbit[16:] if (a, m) in across and (m, b) in across]
        rows = [row]
        for _ in range(14):
            row = np.array([across[a, b] for a, b in zip(row, np.roll(row, -1))])
            rows.append(row)
        if not np.array_equal(np.sort(rows[14]), np.sort(body['g.Socket wall.' + side])):
            raise ValueError('Blink requires the fitted 32-column eyelid loops')
        rings.append(rows)
    return np.array(rings)


def lid_rgb(cage_dir, rgb):
    """Optional retopo correction after pigment(), on the original body vertices.

    Carry the coat over the sliding lid and keep the dark wet line on the
    actual margin. Sampling the high sculpt's contour alone paints a dark
    patch across the entire lid when it rolls over the eye.
    """
    with np.load(Path(cage_dir) / 'body.npz', allow_pickle=False) as body:
        rings = _rings(body)
    color = np.array(rgb, dtype='f4', copy=True)
    height = np.sin(np.arange(32) * np.pi / 16.)
    central = _smooth(.025, .68, np.abs(height)) * (1. - .23 * _smooth(0., .68, height))
    for ring in rings:
        coat = .77 * color[ring[1]] + .23 * color[ring[2]]
        tint = coat * (.86, .795, .746)
        mask = np.array((.30, .72, .52, .24, .022))[:, None] * central
        ids = ring[2:7]
        color[ids] = _lerp(color[ids], tint, mask)
    return color


def _depth(x, z):
    return .687 + np.sqrt(np.maximum(.016, .391**2 - (x - .402)**2 - (z - .004)**2))


def _closed_lids(p, rings):
    """Lay out a curved closure line, with a short return inside the socket."""
    closed = p.copy()
    travel = np.array((0, .08, .22, .47, .72, .931, .995, .971, .798, .473, .108, 0))[:, None]
    blend = np.array((0, .14, .36, .68, .86, .98, 1., .98, .88, .64, .15, 0))[:, None]
    width = np.array((.3, .27, .256, .243, .229, .218, .211, .214, .217, .226, .237, .26))[:, None]
    rise = np.array((0, .04, .028, .027, .026, .023, .016, .007, -.003, -.014, -.028, 0))[:, None]
    for side, ring in zip((1, -1), rings):
        ids = ring[1:13]
        x, y, z = np.moveaxis(p[ids], -1, 0)
        x = side * x
        x1 = x + blend * (.490 + width * np.cos(np.arange(32) * np.pi / 16.) - x)
        seam = -.026 + .228 * (x1 - .49) + .010 * ((x1 - .49) / .22)**2
        # Close at the height of the raised temporal corner so the two
        # lips roll under the brow without twisting the outermost quad.
        seam += .040 * _smooth(.519, .693, x1)
        z1 = z + travel * (seam - z)
        depth = _depth(x1, z1) + (1. - blend) * (-y - _depth(x, z)) + blend * rise
        closed[ids] = np.stack((side * x1, -depth, z1), axis=-1)
    return closed


def _corners(p, faces):
    points = p[faces]
    edges = np.roll(points, -1, axis=1) - points
    nxt = np.roll(edges, -1, axis=1)
    return edges, nxt, np.cross(edges, nxt)


def _relax(p, closed, rings, f):
    """Distribute strain between orbit and socket while keeping a fine seam.

    This is an offline position constraint solve. The first and last loops
    are pinned. Opposite halves of the seam can drift together but cannot
    merge, and the corner constraints keep each quad facing its bind normal.
    """
    ids = np.unique(rings)
    faces = np.searchsorted(ids, f[np.isin(f, ids).all(axis=1)])
    edges = np.stack((faces.ravel(), np.roll(faces, -1, axis=1).ravel()), axis=1)
    i, j = np.unique(np.sort(edges, axis=1), axis=0).T
    rest, posed = p[ids], closed[ids]
    lengths = np.linalg.norm(rest[i] - rest[j], axis=1)
    normals = _unit(_corners(rest, faces)[2])
    weight = np.ones(len(ids))
    weight[np.searchsorted(ids, rings[:, (0, -1)])] = 0.
    line = np.searchsorted(ids, rings[:, 7])
    weight[line] = .35
    top, bottom = line[:, 1:16].ravel(), line[:, 31:16:-1].ravel()
    gap = posed[top] - posed[bottom]
    gap[:, 2] = np.maximum(.00053, gap[:, 2])
    total = np.maximum(weight[i] + weight[j], 1.e-12)
    wi, wj = weight[i] / total, weight[j] / total

    def project(e, g, row, k, n, correction):
        ga, gc = np.cross(n, g[row, k]), np.cross(n, e[row, k])
        gradient = np.stack((ga, -ga - gc, gc), axis=1)
        at = faces[row[:, None], (k[:, None] + np.arange(3)) % 4]
        move = weight[at, None] * gradient
        den = np.maximum((move * gradient).sum(axis=(1, 2)), 1.e-14)
        np.add.at(posed, at, move * (correction / den)[:, None, None])

    for _ in range(220):
        edge = posed[j] - posed[i]
        length = np.linalg.norm(edge, axis=-1)
        error = length - np.clip(length, .32 * lengths, 1.676 * lengths)
        change = .64 * edge * (error / length)[:, None]
        np.add.at(posed, i, change * wi[:, None])
        np.add.at(posed, j, -change * wj[:, None])
        # Project any corner approaching a right angle to its rest normal.
        e, g, cross = _corners(posed, faces)
        value = np.einsum('...i,...i->...', cross, normals) - .075 * np.linalg.norm(cross, axis=-1)
        row, k = np.where(value < 0.)
        if len(row):
            n = normals[row, k] - .045 * _unit(cross[row, k])
            project(e, g, row, k, n, -.48 * value[row, k])
        offset = .5 * (posed[top] - posed[bottom] - gap)
        posed[top] -= offset
        posed[bottom] += offset

    # A twisted corner can still face its bind normal. Pin the solved seam
    # and give nearly folded corners clearance against the moving quad mean.
    weight[line] = 0.
    for _ in range(8):
        e, g, cross = _corners(posed, faces)
        normal = _unit(cross.mean(axis=1))
        signed = np.einsum('ijk,ik->ij', cross, normal)
        area = np.linalg.norm(cross, axis=-1)
        row, k = np.where(signed < .075 * area)
        if not len(row):
            break
        n = normal[row] - .12 * _unit(cross[row, k])
        project(e, g, row, k, n, .12 * area[row, k] - signed[row, k])
    closed[ids] = posed
    return closed


def _eye_keys(p, side):
    # Draw the broad return inward along the sphere before drawing the cap
    # back. Easing this motion at the centre keeps the pupil broad.
    x, y, z = p.T
    dx = x - .49 * side
    dz = z - .004 - .20 * (np.abs(x) - .49)
    w = .23 + .77 * _smooth(.08, .18, np.hypot(dx, 1.5 * dz))
    x1, z1 = x - .13 * w * dx, z - .23 * w * dz
    y1 = y + _depth(np.abs(x), z) - _depth(np.abs(x1), z1)
    a = np.stack((x1, y1, z1), axis=-1)
    b = np.stack((x1, y - .23 * (y + .802), z1), axis=-1)
    c = np.stack((x - .165 * w * dx, y - .38 * (y + .802), z - .30 * w * dz), axis=-1)
    return np.stack((p, a, b, c))


def blink_keys(cage_dir, headscale=None):
    """Return (times, positions) for one synchronized blink on the fitted cage.

    positions[name][k] holds absolute sculpt coordinates in original vertex
    order for body, Eye.L and Eye.R. Linearly interpolate adjacent keys only,
    apply before rigid Head skinning and remap by pack()['source'] afterwards.
    Nose stays fixed. Update the moving normals from the original topology.
    The Unity 1.1.0 eyelid-strip transforms must be disabled for these meshes.
    """
    path = Path(cage_dir)
    scale = float((path / 'headscale').read_text()) if headscale is None else headscale
    times = np.array((0., .055, .13, 1.), dtype='f4')
    poses = {}
    with np.load(path / 'body.npz', allow_pickle=False) as body:
        rings = _rings(body)
        p = (body['v'] - _ORIGIN) / scale
        closed = _relax(p, _closed_lids(p, rings), rings, body['f'])
        keys = _lerp(p, closed, np.array((0., .02, .075, 1.))[:, None])
        poses['body'] = (keys * scale + _ORIGIN).astype('f4')
    for key, side in (('Eye.L', 1), ('Eye.R', -1)):
        with np.load(path / (key + '.npz'), allow_pickle=False) as eye:
            p = (eye['v'] - _ORIGIN) / scale
            poses[key] = (_eye_keys(p, side) * scale + _ORIGIN).astype('f4')
    return times, poses
