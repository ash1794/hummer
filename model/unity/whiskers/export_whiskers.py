"""Pack fitted game whiskers and the skin samples that drive their deflection."""

from pathlib import Path
import struct
import sys

import numpy as np

# Also works when the Unity packer is invoked directly as a script.
sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from model.portrait import runtime_whiskers


def _paw(stream, xyz, ids, weights):
    # Linear skinning commutes with summation. Collapse the entire paw to
    # one homogeneous, weighted point per joint, including the translation.
    points = np.column_stack((xyz, np.ones(len(xyz))))
    bones = np.unique(ids[weights > 0])
    stream.write(struct.pack('<i', len(bones)))
    for bone in bones:
        coeff = np.where(ids == bone, weights, 0.).sum(1)
        stream.write(struct.pack('<i4f', bone, *(coeff @ points / len(xyz))))


def _split(xyz, index):
    """Partition a set of skin samples into compact boxes for the near test."""
    if len(index) <= 64:
        yield index
        return
    axis = np.ptp(xyz[index], axis=0).argmax()
    order = index[np.argsort(xyz[index, axis], kind='stable')]
    for half in np.array_split(order, 2):
        yield from _split(xyz, half)


def _patches(stream, xyz, ids, weights):
    # A patch shares a bone list, in the original summation order. Its
    # transformed boxes bound every convex blend, including nonrigid joints.
    groups = {}
    for i, (bones, w) in enumerate(zip(ids, weights)):
        key = tuple(bones[w > 0])
        groups.setdefault(key, []).append(i)
    patches = [(key, idx) for key, group in groups.items()
               for idx in _split(xyz, np.array(group))]
    stream.write(struct.pack('<i', len(patches)))
    for key, idx in patches:
        p, w = xyz[idx], weights[idx]
        stream.write(struct.pack('<ii', len(key), len(idx)))
        stream.write(np.asarray(key, '<i4').tobytes())
        w = w[w > 0].reshape(len(idx), len(key))
        stream.write(np.column_stack((p, w)).astype('<f4').tobytes())


def write(stream, cage, uv, ids, weights, part=None):
    """Write WKR1 in raw sculpt space.

    Pass a reprojected part with neutral v and n when refining the fitted
    surface. Vertex order, strand indexing and triangle topology must match.
    """
    with np.load(cage / 'body.npz') as body:
        xyz = uv['v']
        if xyz.shape != body['v'].shape or not np.isfinite(xyz).all():
            raise ValueError('Invalid whisker support positions')
        if not np.array_equal(xyz, body['v']):
            faces = body['f'][:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
            if part is None or not np.array_equal(faces, uv['f']):
                raise ValueError('Refined supports require matching topology and reprojected shafts')
        binding = runtime_whiskers.motion_binding(dict(v=xyz, f=body['f'], z=body['z']))
    if (ids.shape != weights.shape or ids.shape != (len(xyz), 4)
            or ids.dtype.kind not in 'ui' or ids.min() < 0 or ids.max() >= 87
            or not np.isfinite(weights).all() or weights.min() < 0
            or np.max(abs(weights.sum(1) - 1)) > 2e-6):
        raise ValueError('Invalid whisker contact skin')
    original = runtime_whiskers.build(cage)['Whiskers']
    if part is not None:
        for key in ('f', 'strand', 'fan'):
            if key in part and not np.array_equal(part[key], original[key]):
                raise ValueError(f'Reprojected whiskers changed {key}')
        for key in ('v', 'n'):
            values = np.asarray(part[key], dtype='<f4')
            if values.shape != original[key].shape or not np.isfinite(values).all():
                raise ValueError(f'Invalid reprojected whisker {key}')
            original[key] = values
        if not np.allclose(np.linalg.norm(original['n'], axis=1), 1, atol=1e-4):
            raise ValueError('Expected unit whisker normals')
    part = original
    source = part['source']
    head = ids[source[0], 0]
    if (not (ids[source, 0] == head).all() or not (weights[source, 0] == 1).all()
            or np.any(weights[source, 1:])):
        raise ValueError('Every whisker collar must be rigidly bound to Head')

    strands = []
    for strand in np.unique(part['strand'][part['fan'] >= 0]):
        idx = np.flatnonzero(part['strand'] == strand)
        if len(idx) % 4 or len(idx) < 12 or np.any(np.diff(idx) != 1):
            raise ValueError('Expected contiguous four-sided cheek rings')
        side = 1 if part['fan'][idx[0]] >= 3 else -1
        strands.append((idx[0], len(idx) // 4, side))

    stream.write(struct.pack('<4sifiii', b'WKR1', head, part.get('wrist_lift', .285),
                             len(part['v']), part['f'].size, len(strands)))
    stream.write(np.column_stack([part[k] for k in ('v', 'n', 'c')]).astype('<f4').tobytes())
    # The common sculpt-to-actor transform reverses orientation once.
    stream.write(part['f'].astype('<i4').tobytes())
    stream.write(np.asarray(strands, '<i4').tobytes())
    for region in ('Front paw.L', 'Front paw.R', 'Spine and neck', 'Foreleg.L', 'Foreleg.R'):
        idx = binding[region]
        pack = _paw if region.startswith('Front paw') else _patches
        pack(stream, xyz[idx], ids[idx], weights[idx])
