"""Optional fitted whisker mesh for the portrait feature stream, using NumPy.

Run python3 model/portrait/runtime_whiskers.py CAGE_DIR OUTPUT.npz.
Add --render for close portraits. The default is the game mesh.
The mesh is fitted in sculpt space. Use the same transform as the body,
mapping positions and normals to Unity (-x, z, -y) and reversing triangle
winding once. Skip any legacy reshaping. Bind all vertices to Head.
Use motion_binding and motion_pose to bend the neutral part during grooming.

Optional fan IDs address R 0..2, then L 0..2. The weight 'flex' replaces
that fraction of Head influence with a cheek control. In rest space each
fan pivots about its five basal ring centres' mean plus (±.034, .0145, .016),
with X signed like the cheek. A negative fan ID always stays on Head.
"""

from pathlib import Path
from random import Random

import numpy as np

if __package__:
    from . import whiskers
else:
    import whiskers


# Median left/right depth on the portrait's pad in whiskers.face_guides
# order. The fitted muzzle is slightly flatter between follicles. Seat on
# the new skin, then recover the original reach along the free shaft.
_PAD_DEPTH_06 = (-1.59525, -1.58620, -1.55899, -1.50116, -1.41708,
                 -1.59970, -1.59606, -1.57127, -1.51942, -1.45105,
                 -1.57161, -1.57618, -1.55501, -1.50709, -1.44442)
_PAD_DEPTH_07 = (-1.61009, -1.60823, -1.59305, -1.54372, -1.46227,
                 -1.61847, -1.62270, -1.60946, -1.56598, -1.50353,
                 -1.58950, -1.60651, -1.59835, -1.55853, -1.50658)
_PAD_DEPTH_08 = (-1.60726, -1.60123, -1.58891, -1.54271, -1.46198,
                 -1.59625, -1.60148, -1.59898, -1.56388, -1.50289,
                 -1.56799, -1.58416, -1.58608, -1.55584, -1.50570)

_PAD_DEPTH_09 = (-1.54969, -1.55519, -1.55033, -1.51397, -1.44570,
                 -1.55296, -1.56071, -1.56531, -1.54125, -1.49089,
                 -1.52865, -1.54456, -1.55486, -1.53764, -1.49751)
_PAD_DEPTH_10 = (-1.58990, -1.58251, -1.58253, -1.56320, -1.50484,
                 -1.58665, -1.57941, -1.58350, -1.57474, -1.53658,
                 -1.57261, -1.57638, -1.58031, -1.56615, -1.53197)
_PAD_DEPTH_11 = (-1.58254, -1.58033, -1.58276, -1.56157, -1.49928,
                 -1.58762, -1.58021, -1.58417, -1.57266, -1.53076,
                 -1.58254, -1.58213, -1.58218, -1.56367, -1.52511)
_PAD_DEPTH_12 = (-1.58501, -1.60710, -1.62625, -1.59604, -1.51363,
                 -1.58985, -1.60923, -1.63575, -1.62597, -1.55901,
                 -1.57904, -1.59868, -1.62117, -1.61657, -1.56084)
_PAD_DEPTH_13 = (-1.65793, -1.66923, -1.65420, -1.60157, -1.51754,
                 -1.64736, -1.65960, -1.65875, -1.62994, -1.56446,
                 -1.59525, -1.61673, -1.62824, -1.61706, -1.56887)
_PAD_DEPTH_14 = (-1.65791, -1.66893, -1.65606, -1.60793, -1.52655,
                 -1.64740, -1.66014, -1.66151, -1.63865, -1.57886,
                 -1.59526, -1.61719, -1.63243, -1.62970, -1.59159)
_PROFILES = {6: _PAD_DEPTH_06, 7: _PAD_DEPTH_07, 8: _PAD_DEPTH_08,
             9: _PAD_DEPTH_09, 10: _PAD_DEPTH_10, 11: _PAD_DEPTH_11,
             12: _PAD_DEPTH_12, 13: _PAD_DEPTH_13, 14: _PAD_DEPTH_14}

# Mirrored mean normals at grazing follicles on the dense pads.
# The coarser triangles span a crease here. Their normals can turn a
# shaft out of the plane of its neighbours. The pinna tips are asymmetric.
_PAD_NORMAL_10 = {
    2: (-.02487, -.99565, .08975),
    3: (.22146, -.86536, .44957),
    4: (.36917, -.66746, .64666),
    7: (-.03880, -.99879, -.03026),
    8: (.28322, -.95689, .06401),
    12: (.03013, -.99832, -.04943),
}
_PAD_NORMAL_11 = {
    2: (-.01831, -.99593, .08819),
    3: (.26398, -.85836, .43993),
    4: (.40822, -.65067, .64025),
    7: (-.04109, -.99904, -.01538),
    8: (.33813, -.93917, .05886),
}
_PAD_NORMAL_12 = {
    1: (-.40679, -.90883, .09211),
    2: (-.19834, -.94482, .26066),
    3: (.23001, -.71185, .66359),
    4: (.42288, -.58082, .69557),
    6: (-.27438, -.93747, -.21413),
    7: (-.17479, -.97856, -.10890),
    12: (-.00902, -.93319, -.35926),
}
_PAD_NORMAL_13 = {
    0: (-.36380, -.87374, .32283),
    4: (.38814, -.59636, .70264),
}
_PAD_NORMAL_14 = {
    0: (-.36171, -.87477, .32240),
    3: (.28908, -.70293, .64986),
    4: (.35484, -.58814, .72676),
    7: (.18231, -.97051, -.15770),
    8: (.36453, -.90497, .21941),
}
_PAD_NORMALS = {10: _PAD_NORMAL_10, 11: _PAD_NORMAL_11,
                12: _PAD_NORMAL_12, 13: _PAD_NORMAL_13, 14: _PAD_NORMAL_14}
_EAR_APEX_10 = {-1: (-1.403269, .020515), 1: (1.327422, -.130323)}


_EAR_APEX_12 = {-1: (-1.389850, .011975), 1: (1.327690, -.130932)}

_EAR_APEX_14 = {-1: (-1.465207, .011669), 1: (1.398701, -.137125)}

_RENDER_STEPS = 6


def _unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _seat(v, triangles, uv, ear=False):
    """Cast from the front of the face or down onto an outer ear."""
    axes = (0, 1) if ear else (0, 2)
    points = v[triangles][:, :, axes]
    nearby = ((points.min(1) <= uv) & (uv <= points.max(1))).all(1)
    faces = triangles[nearby]
    a, b, c = points[nearby].transpose(1, 0, 2)

    def cross(x, y):
        return x[:, 0]*y[:, 1] - x[:, 1]*y[:, 0]

    d = cross(b-a, c-a)
    good = abs(d) > 1e-12
    w = np.stack([cross(b-uv, c-uv), cross(c-uv, a-uv), cross(a-uv, b-uv)], 1)
    w = w[good] / d[good, None]
    inside = np.all(w >= -1e-8, axis=1)
    if not inside.any():
        raise ValueError(f"No fitted surface at {uv}")
    faces, w = faces[good][inside], w[inside]
    hits = np.einsum('ijk,ij->ik', v[faces], w)
    k = hits[:, 2].argmax() if ear else hits[:, 1].argmin()
    a, b, c = v[faces[k]]
    normal = _unit(np.cross(b-a, c-a))
    return hits[k], normal, faces[k][w[k].argmax()]


def _lift_tangent(handles, normal):
    """Match the native first-tangent lift, preserving the tip."""
    first = handles[0]
    dot = first @ normal
    if dot < .31 * np.linalg.norm(first):
        offset = max(0., .39 * np.linalg.norm(first-normal*dot) - dot)
        handles[0] += offset * normal
        handles[1] += (.29 * offset) * normal


def _tube(seat, handles, radius, strand, fan, *, ear_profile=None, render=False):
    ear = ear_profile is not None
    skin, normal, source = seat
    a, b, tip = handles
    if a @ normal <= .12 * np.linalg.norm(a):
        raise ValueError(f"Grazing or reversed whisker root on strand {strand}")
    # A cubic's maximum second derivative gives a bound on chord error.
    # Use fewer rings for short hairs and more for a long, curved shaft.
    bend = max(np.linalg.norm(b-2*a), np.linalg.norm(tip-2*b+a))
    spans = max(3 if ear else 5, int(np.ceil(np.sqrt(.75*bend/.0032))))
    sides = 4 if fan >= 0 else 3
    # Compensate for the smaller projected diameter of a polygonal section.
    if not ear:
        radius *= 1.18 if sides == 4 else 1.30
    # The floor bend displaces fine hairs on the lower ear during a roll.
    # On the shorter 09 and 10 tips, deepen the root and lengthen the first
    # span to keep both ends clear of the skin.
    embed, power = 1.85, 1.68
    if ear_profile == 8:
        embed, power = 3.0, 1.40
    elif ear_profile == 9:
        embed, power = 4.0, .90
    elif ear_profile in (10, 11, 12, 13, 14):
        embed, power = 4.0, .62
    start = -embed * radius / (3 * (a @ normal))
    along = np.linspace(0., 1., spans+1)
    if render and not ear:
        # Keep the original collar at the skin. Subdivide the exposed
        # cubic directly so that roots, silhouettes and tips remain aligned.
        spans = 1 + (spans-1)*_RENDER_STEPS
        along = np.r_[along[0], np.linspace(along[1], 1., spans)]
    if ear:
        along = along**power
    t = (start + (1-start)*along)[:, None]
    u = 1-t
    center = skin + 3*u*u*t*a + 3*u*t*t*b + t**3*tip
    tangent = _unit(u*u*a + 2*t*u*(b-a) + t*t*(tip-b))
    reference = np.eye(3)[np.abs(tangent).max(axis=0).argmin()]
    x = _unit(np.cross(tangent, reference))
    y = np.cross(tangent, x)
    theta = (2*np.pi/sides) * np.arange(sides)[None, :, None]
    n = np.cos(theta)*x[:, None] + np.sin(theta)*y[:, None]
    width = radius * (1 - .95*np.maximum(t, 0)**1.48)
    positions = center[:, None] + n*width[:, None]
    current = np.arange(spans*sides).reshape(-1, sides)
    around = np.roll(current, -1, axis=1)
    faces = np.stack([current, around, around+sides, current, around+sides, current+sides], -1)
    # Keep both basal rings rigid, including on the shortest splines.
    flex = np.zeros_like(along)
    if fan >= 0:
        # Very short lip hairs sit inboard of the cheek pivot. A full
        # rotation there would pull them against the sweep of the fan.
        reach = np.clip((abs(tip[0]) - .27) / .44, 0, 1)
        free = np.clip((along - .10) / .90, 0, 1)
        flex = .87 * reach**2 * (3 - 2*reach) * (1 - (1-free)**1.7)
        flex[:2] = 0
    # Linear ivory, slightly warmer where the strand emerges from the coat.
    root = np.array([.70, .607, .52])
    outer = np.array([.995, .958, .897])
    rgb = root + (outer-root)*np.clip(along[:, None]/.115, 0, 1)
    count = positions.size // 3
    return dict(v=positions.reshape(-1, 3), n=n.reshape(-1, 3),
                f=faces.reshape(-1, 3), c=rgb.repeat(sides, axis=0),
                strand=np.full(count, strand, 'i4'), source=np.full(count, source, 'i4'),
                fan=np.full(count, fan, 'i4'), flex=flex.repeat(sides))


def build(cage_dir, headscale=None, seed=941, *, render=False):
    """Return {'Whiskers': arrays} matching the offline portrait feature stream.

    Set render=True for close shots. Sample the same cubic six times more
    densely past each face and brow collar. The short ear hairs are unchanged.
    'source' is the strongest vertex of the body triangle under each root.
    'rest' uses the browser's unreflected head frame for growth.xyz. Surface
    .94 selects the whisker lighting and floor bend. Disable plume lift by
    writing -1 to lift.w and leave the ear-cup and plume attributes zero.
    """
    cage_dir = Path(cage_dir)
    if headscale is None:
        headscale = float((cage_dir / 'headscale').read_text())
    if not np.isfinite(headscale) or headscale <= 0:
        raise ValueError("Invalid head scale")
    with np.load(cage_dir / 'body.npz') as mesh:
        v, f = mesh['v'], mesh['f']
    if (v.ndim != 2 or v.shape[1] != 3 or not np.isfinite(v).all()
            or f.ndim != 2 or f.shape[1] not in (3, 4) or not f.size
            or f.dtype.kind not in 'ui' or f.min() < 0 or f.max() >= len(v)):
        raise ValueError("Invalid fitted body mesh")
    v = (v.astype(float) - whiskers.HEAD) / headscale
    if f.shape[1] == 4:
        f = f[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    f = f[(v[f, 2].max(axis=1) > -1.) & (v[f, 1].min(axis=1) < .5)]
    rand = Random(seed).uniform
    tubes = []
    wrist_lift = None
    for side in (-1, 1):
        # Scale alone cannot distinguish successive muzzle fits. Choose the
        # closest depth profile at the same fifteen follicle positions.
        pad = [_seat(v, f, (side*x, z)) for x, z, *_ in whiskers._PAD]
        observed = np.array([seat[0][1] for seat in pad])
        # The six inner roots sit on flatter skin and lose less depth
        # during fitting. Weight them more to separate the 10 and 11 lips.
        weights = np.tile([4., 4., 1., 1., 1.], 3)
        profile = min(_PROFILES, key=lambda k: np.linalg.norm(weights * (observed - _PROFILES[k])))
        # Fitting removes more depth than the difference between the two
        # latest pads. Resolve those profiles by the wider pinnae on 14.
        if profile in (13, 14):
            peak = v[np.argmax(np.where(v[:, 0]*side > .8, v[:, 2], -np.inf)), :2]
            apices = {13: _EAR_APEX_12[side], 14: _EAR_APEX_14[side]}
            profile = min(apices, key=lambda k: np.linalg.norm(peak - apices[k]))
        # The revised lip carries the two short shafts closer to the
        # passing wrist. Increase the response only for this pad.
        if profile in (11, 12, 13, 14):
            wrist_lift = {11: .40, 12: .40, 13: .60, 14: .72}[profile]
        normals = _PAD_NORMALS.get(profile, {})
        depth = _PROFILES[profile]
        guides = whiskers.face_guides(side, rand, profile=profile)
        for index, (uv, controls, radius) in enumerate(guides):
            seat = pad[index] if index < len(pad) else _seat(v, f, uv)
            handles = np.asarray(controls)
            fan = -1
            if index in normals:
                normal = _unit(np.asarray(normals[index]) * [side, 1., 1.])
                _lift_tangent(handles, normal)
            if index < len(depth):
                fan = (0 if side < 0 else 3) + index//5
                handles[:, 1] += depth[index] - seat[0][1]
                # Two short shafts meet at rest on the 07 left cheek and
                # partway through a wipe on the 08 right cheek. Separate
                # their middle arcs while preserving both roots and tips.
                if index in (1, 6):
                    if profile == 7 and side > 0:
                        handles[:2, 1] += -.007 if index == 1 else .007
                    if profile == 8 and side < 0:
                        handles[:2, 1] += .011 if index == 1 else -.011
            if profile == 9:
                _lift_tangent(handles, seat[1])
            tube = _tube(seat, handles, radius, len(tubes), fan, render=render)
            if profile >= 9 and fan >= 0:
                # A pad crease can run through the buried ring. Sink just
                # that ring by one extra radius along the local normal.
                tube['v'][:4] -= seat[1] * radius
            tubes.append(tube)

        if profile == 14:
            apex = np.asarray(_EAR_APEX_14[side])
        elif profile in (12, 13):
            apex = np.asarray(_EAR_APEX_12[side])
        elif profile in (10, 11):
            apex = np.asarray(_EAR_APEX_10[side])
        else:
            apex = v[np.argmax(np.where(v[:, 0]*side > .8, v[:, 2], -np.inf)), :2]
        for offset, handles, height, radius in whiskers.ear_guides(side, rand, profile=profile):
            seat = _seat(v, f, apex + offset, ear=True)
            tube = _tube(seat, np.asarray(handles)*height, radius, len(tubes), -1,
                         ear_profile=profile)
            if profile == 14:
                # The taller rim compresses farther on the floor. Sink only
                # the buried collar so the exposed rings retain their arc.
                tube['v'][:3] -= 1.5 * radius * seat[1]
            tubes.append(tube)

    offset = 0
    for tube in tubes:
        tube['f'] += offset
        offset += len(tube['v'])
    data = {k: np.concatenate([tube[k] for tube in tubes]).astype('f4' if a.dtype.kind == 'f' else 'i4')
            for k, a in tubes[0].items()}
    rest = data['v'][:, [0, 2, 1]] * [.226, .226, -.226] + [0., .018, -.0156]
    data['rest'] = np.ascontiguousarray(rest, dtype='f4')
    data['v'] = (whiskers.HEAD + headscale*data['v']).astype('f4')
    data['surface'] = np.full(len(rest), .94, 'f4')
    data['face_surface'] = np.full(len(data['f']), .94, 'f4')
    data['preview'] = data['c'].copy()
    if wrist_lift is not None:
        data['wrist_lift'] = np.float32(wrist_lift)
    if render:
        data['substeps'] = np.int32(_RENDER_STEPS)
    return {'Whiskers': data}


def wash_pressure(paw_center, side, fps=None):
    """Return the cheek bend for a paw approaching the fitted muzzle.

    Use +1 for L, -1 for R. Average the unique body vertices on all triangles
    tagged Front paw.L or Front paw.R, including the toes. Apply inverse Head
    skinning to that posed centroid to recover rest-space sculpt coordinates.
    Pass fps with a single continuous take of xyz points for eased motion.
    Leave fps unset for a single point or unconnected samples.
    """
    p = np.asarray(paw_center, dtype=float)
    if side not in (-1, 1) or p.shape[-1:] != (3,) or not np.isfinite(p).all():
        raise ValueError("Expected a paw centre in sculpt space and side -1 or 1")
    target = np.array([side*1.2, -3.65, 8.56])
    distance = np.linalg.norm(p - target, axis=-1)
    t = np.clip((2.1 - distance) / (2.1 - .75), 0, 1)
    pressure = t*t*(3 - 2*t)
    if fps is None:
        return pressure
    if pressure.ndim != 1 or not np.isfinite(fps) or fps <= 0:
        raise ValueError("Expected one continuous take and a positive frame rate")
    # Anticipate the paw and release more slowly. A moving average could
    # reduce the bend at closest approach and let a tip pass through a toe.
    result = pressure.copy()
    for sequence, output, seconds in ((pressure, result, .12),
                                      (pressure[::-1], result[::-1], .16)):
        span = fps * seconds
        for i in range(1, min(len(pressure), int(np.ceil(span)))):
            f = 1 - i/span
            output[:-i] = np.maximum(output[:-i], sequence[i:] * f*f*(3 - 2*f))
    return result


def _wash_rotation(count, pressure, side, lift, substeps):
    # Carry the whisker forward and up as the paw rises from behind it.
    # The first two rings stay seated. Gradually rotate the free segments.
    t = np.linspace(0, 1, count-1)
    # Each original step used its end angle over the whole segment.
    # Centre the substep angles on that sample so a denser wash bends
    # by the same amount instead of relaxing toward a passing wrist.
    if substeps > 1:
        t[1:] += .5*(substeps-1)/(count-2)
    t = np.clip(t / .45, 0, 1)
    free = np.r_[0., t*t*(3 - 2*t)]
    bend = pressure * free
    x, y, z = -.04*bend, -side*.55*bend, -side*.58*bend
    # A folded neck pushes up under the entire fan. A wrist brushing
    # the lip also needs to lift the shorter hairs at full strength.
    y -= side * lift * free
    z -= side * .65 * lift * free
    cx, cy, cz = np.cos([x, y, z])
    sx, sy, sz = np.sin([x, y, z])
    return np.array([[cz*cy, cz*sy*sx - sz*cx, cz*sy*cx + sz*sx],
                     [sz*cy, sz*sy*sx + cz*cx, sz*sy*cx - cz*sx],
                     [-sy, cy*sx, cy*cx]]).transpose(2, 0, 1)


def wash_pose(part, left=0., right=0., *, lift=(0., 0.)):
    """Pose a neutral Whiskers part for a wash before applying Head motion.

    Returns a shallow copy with new v and n. For a blend-shape export, sample
    each cheek at .25, .50, .75 and 1 and interpolate between adjacent keys.
    Use rigid Head weights with these poses. Leave the optional fan motion off.
    The lift pair adds left and right under-chin deflections in radians.
    Use motion_pose when a chest or foreleg can also reach the whiskers.
    """
    xyz, normals = part['v'].copy(), part['n'].copy()
    if np.shape(lift) != (2,) or not all(0 <= u <= 1 for u in lift):
        raise ValueError("Expected two lift angles between zero and one radian")
    for side, pressure, angle in ((1, left, lift[0]), (-1, right, lift[1])):
        if not np.isfinite(pressure) or not 0 <= pressure <= 1:
            raise ValueError("Whisker pressure must be between zero and one")
        if pressure == 0 and angle == 0:
            continue
        fan = part['fan']
        cheek = (fan >= 3) if side > 0 else (fan >= 0) & (fan < 3)
        for strand in np.unique(part['strand'][cheek]):
            idx = np.flatnonzero(part['strand'] == strand)
            rings = xyz[idx].astype(float).reshape(-1, 4, 3)
            centers = rings.mean(axis=1)
            # Short hairs close to the lip barely reach the approaching paw.
            reach = np.linalg.norm(centers[-1] - centers[0])
            response = np.clip((reach - .30) / .28, .35, 1.)
            rotation = _wash_rotation(len(centers), pressure*response, side, angle,
                                      int(part.get('substeps', 1)))
            # Rotate each segment before accumulating it, preserving its length.
            delta = np.diff(centers, axis=0, prepend=centers[:1])
            steps = np.einsum('ijk,ik->ij', rotation, delta)
            path = centers[0] + np.cumsum(steps, axis=0)
            offsets = np.einsum('ijk,ilk->ilj', rotation, rings - centers[:, None])
            xyz[idx] = (path[:, None] + offsets).reshape(-1, 3)
            n = normals[idx].reshape(-1, 4, 3)
            normals[idx] = np.einsum('ijk,ilk->ilj', rotation, n).reshape(-1, 3)
    return dict(part, v=xyz, n=normals)


def motion_binding(body):
    """Cache vertex indices from the fitted body.npz once per mesh."""
    faces, regions = body['f'], body['z']
    names = ('Front paw.L', 'Front paw.R', 'Spine and neck', 'Foreleg.L', 'Foreleg.R')
    indices = {name: np.unique(faces[regions == name]) for name in names}
    # The neck label also covers the underside of the rigid jaw. Keep
    # only tissue behind the head centre in the neutral sculpt.
    neck = indices['Spine and neck']
    indices['Spine and neck'] = neck[body['v'][neck, 1] >= whiskers.HEAD[1]]
    if any(not len(ids) for ids in indices.values()):
        raise ValueError("Missing forepaw, foreleg or neck skin")
    return indices


def motion_pose(part, body, head, binding, *, floor=False):
    """Fit the neutral part to one pose, returning the part and paw pressures.

    Pass the posed body vertices, the rigid Head skinning matrix and the result
    of motion_binding. Both transforms and vertices use sculpt coordinates.
    Apply Head to the returned part to place it in the world. Enable floor
    only if the character stands on a level plane at world Z = 0.
    """
    head = np.asarray(head, dtype=float)
    rotation, shift = head[:3, :3], head[:3, 3]

    def local(region):
        return np.einsum("ni,ij->nj", body[binding[region]] - shift, rotation)

    def approach(points, target, near, far):
        delta = points - target
        distance = np.sqrt(np.einsum('ij,ij->i', delta, delta).min())
        u = np.clip((far-distance) / (far-near), 0., 1.)
        return u*u*(3 - 2*u)

    wrist_lift = float(part.get('wrist_lift', .285))
    spine = local('Spine and neck')
    pressure, lift = [], []
    for side, name in ((1, 'L'), (-1, 'R')):
        center = local('Front paw.' + name).mean(axis=0)
        pressure.append(float(wash_pressure(center, side)))
        # Sample near the middle of the fan and just under the lip. The
        # foreleg can pass there with the paw already beyond the muzzle.
        chest = approach(spine, [side*1.2, -3.65, 8.56], .45, 1.12)
        # A shallow fold can graze the long outer shafts before the
        # chest approaches the whisker pad itself.
        outer = approach(spine, [side*2.31, -2.98, 8.16], .11, .39)
        wrist = approach(local('Foreleg.' + name), [side*.62, -4.09, 8.2], .105, .32)
        lift.append(max(.86*chest, wrist_lift*wrist, .11*outer))
    posed = wash_pose(part, *pressure, lift=lift)
    return (floor_pose(posed, head) if floor else posed), pressure


def _pack_sections(points, path):
    """Round each four-corner section while keeping its centre on the path."""
    packed = points.astype('f4')
    # A single float rounding step matters on short, closely spaced
    # segments. Preserve the original values if their lengths are stable.
    def lengths(centers):
        return np.linalg.norm(np.diff(centers, axis=0), axis=1)

    if np.allclose(lengths(path), lengths(packed.mean(1, dtype=float)), rtol=5.e-6, atol=0.):
        return packed
    # Four nearest floats can err by at most two units in the last
    # place in total. Correct the largest residual first, only if doing
    # so reduces the centroid error.
    for _ in range(2):
        residual = points - packed
        error = residual.sum(1)
        corner = (residual * np.sign(error[:, None])).argmax(1)
        index = np.arange(len(points))[:, None], corner, np.arange(3)
        current = packed[index]
        toward = np.copysign(np.float32(np.inf), error.astype('f4'))
        other = np.nextafter(current, toward)
        improve = abs(error - (other - current)) < abs(error)
        packed[index] = np.where(improve, other, current)
    return packed


def floor_pose(part, head):
    """Deflect low whiskers before applying a rigid sculpt-space Head transform.

    Pass the neutral or wash-posed part and Head's skinning matrix. A level
    floor is at world Z = 0. The returned part stays in the same local frame
    as its input. Turning entire rings preserves their area near the ground.
    """
    head = np.asarray(head, dtype=float)
    if (head.shape not in ((3, 4), (4, 4)) or not np.isfinite(head).all()
            or not np.allclose(head[:3, :3].T @ head[:3, :3], np.eye(3), atol=1.e-5)):
        raise ValueError("Expected a rigid Head transform in sculpt space")
    up, offset = _unit(head[2, :3]), head[2, 3]
    span = .22
    low = (np.einsum('ni,i->n', part['v'], up) + offset < span) & (part['fan'] >= 0)
    if not low.any():
        return part
    xyz, normals = part['v'].copy(), part['n'].copy()

    def tangent(segments):
        return _unit(np.vstack((segments[0], segments[1:] + segments[:-1], segments[-1])))

    for strand in np.unique(part['strand'][low]):
        idx = np.flatnonzero(part['strand'] == strand)
        rings = xyz[idx].astype(float).reshape(-1, 4, 3)
        centers = rings.mean(1)
        z = np.einsum('ni,i->n', centers, up) + offset
        # Join the free path with unit slope, then approach the plane
        # asymptotically. Keep both attachment rings fixed.
        contact = z < span
        contact[:2] = False
        z[contact] = span*span / (2*span - z[contact])
        dz = np.diff(z)
        step = np.diff(centers, axis=0)
        flat = step - np.einsum('ni,i->n', step, up)[:, None]*up
        # A vertical segment has no preferred tangent in the floor plane.
        flat[np.linalg.norm(flat, axis=1) < 1.e-10] = np.cross(up, np.eye(3)[abs(up).argmin()])
        run = np.sqrt(np.maximum(0., (step*step).sum(1) - dz*dz))
        bent = _unit(flat)*run[:, None] + dz[:, None]*up
        path = np.vstack((centers[0], centers[0] + np.cumsum(bent, axis=0)))

        # Transport each section by the shortest rotation between tangents.
        a, b = tangent(step), tangent(bent)
        axis = np.cross(a, b)[:, None]
        denominator = 1 + (a*b).sum(1)[:, None, None]

        def rotate(x):
            cross = np.cross(axis, x)
            return x + cross + np.cross(axis, cross) / denominator

        result = path[:, None] + rotate(rings - centers[:, None])
        if int(part.get('substeps', 1)) > 1:
            result = _pack_sections(result, path)
        xyz[idx[8:]] = result[2:].reshape(-1, 3)
        n = normals[idx].reshape(-1, 4, 3)
        normals[idx[8:]] = rotate(n)[2:].reshape(-1, 3)
    return dict(part, v=xyz, n=normals)


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cage_dir', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--seed', type=int, default=941)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args()
    result = build(args.cage_dir, seed=args.seed, render=args.render)['Whiskers']
    np.savez_compressed(args.output, **result)
    print(f"{len(result['v'])} vertices, {len(result['f'])} triangles")
