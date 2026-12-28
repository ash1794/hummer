"""Optional fitted whisker mesh for the portrait feature stream, using NumPy.

Run python3 model/portrait/runtime_whiskers.py CAGE_DIR OUTPUT.npz.
The mesh is fitted in sculpt space. Use the same transform as the body,
mapping positions and normals to Unity (-x, z, -y) and reversing triangle
winding once. Skip any legacy reshaping. Bind all vertices to Head.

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
_PAD_DEPTH = (-1.59525, -1.58620, -1.55899, -1.50116, -1.41708,
              -1.59970, -1.59606, -1.57127, -1.51942, -1.45105,
              -1.57161, -1.57618, -1.55501, -1.50709, -1.44442)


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


def _tube(seat, handles, radius, strand, fan, ear):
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
    start = -1.85 * radius / (3 * (a @ normal))
    along = np.linspace(0., 1., spans+1)
    if ear:
        # The pinna hairs are closest together where they emerge.
        along = along**1.68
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


def build(cage_dir, headscale=None, seed=941):
    """Return {'Whiskers': arrays} matching the offline portrait feature stream.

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
    for side in (-1, 1):
        for index, (uv, handles, radius) in enumerate(whiskers.face_guides(side, rand)):
            seat = _seat(v, f, uv)
            handles = np.asarray(handles)
            fan = -1
            if index < len(_PAD_DEPTH):
                fan = (0 if side < 0 else 3) + index//5
                handles[:, 1] += _PAD_DEPTH[index] - seat[0][1]
            tubes.append(_tube(seat, handles, radius, len(tubes), fan, False))

        apex = v[np.argmax(np.where(v[:, 0]*side > .8, v[:, 2], -np.inf)), :2]
        for offset, handles, height, radius in whiskers.ear_guides(side, rand):
            seat = _seat(v, f, apex + offset, ear=True)
            tubes.append(_tube(seat, np.asarray(handles)*height, radius, len(tubes), -1, True))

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
    return {'Whiskers': data}


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cage_dir', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--seed', type=int, default=941)
    args = parser.parse_args()
    result = build(args.cage_dir, seed=args.seed)['Whiskers']
    np.savez_compressed(args.output, **result)
    print(f"{len(result['v'])} vertices, {len(result['f'])} triangles")
