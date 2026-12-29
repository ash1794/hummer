"""Cat 16. Rest coordinates of the 14e fitted surface, including inserts.

Use the same field on the skin, eyelids, inserts, blink keys and whiskers.
The 14e bind defines the nose seat. Units are Blender world space (+Z up,
nose in -Y). Posing and animation still require a separate verification.
"""
import numpy as np


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x):
    return np.exp(-x*x)


def alar_patch(vertices, quads):
    """Lift each point through the projected triangles of the nose seat.

    Interpolating an arbitrary smooth correction independently on coarse
    muzzle quads and the much finer leather can push one through the other.
    This piecewise linear height field is shared by both triangulations.
    """
    v = np.asarray(vertices, dtype=np.float64)
    triangles = np.asarray(quads)[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    x,y,z = v.T
    gate = (abs(x)<.43) & (y < -3.81) & (z>8.545) & (z<9.005)
    wing = (step(abs(x),.126,.2)*step(abs(x),.438,.267)*
            step(z,8.554,8.710)*step(z,9.005,8.876))
    across = z - 8.765 - .79*(abs(x)-.185)
    value = np.where(gate, .275*wing*np.minimum(abs(across),.106), 0.)
    affected = triangles[(value[triangles] > 0.).any(axis=1)]
    return v[affected][:,:,[0,2]], value[affected]


def round_wings(x, z, patch):
    patch, offsets = patch
    result = np.zeros_like(x)
    ids = np.flatnonzero((abs(x)<.63) & (z>8.42) & (z<9.125))
    p = np.stack([x[ids], z[ids]], axis=-1)
    for tri, vec in zip(patch, offsets):
        t = np.einsum('ij,jk->ik', p-tri[0], np.linalg.inv(tri[1:]-tri[0]))
        weights = np.column_stack([1.-t.sum(axis=1),t])
        inside = weights.min(axis=1) >= -1e-6
        result[ids[inside]] = np.einsum('ij,j->i',weights[inside],vec)
    return result


def neutral(points, patch, eyes=1., muzzle=1.):
    """Apply the field to absolute positions in 14e rest coordinates."""
    p = np.asarray(points)
    if p.ndim != 2 or p.shape[1] != 3 or not np.isfinite(p).all():
        raise ValueError("Expected finite 3D vertices")
    q = np.array(p, dtype=np.float64, copy=True)
    zone = ((q[:,1] < -2.62) & (np.abs(q[:,0]) < 1.21)
            & (q[:,2] > 7.90) & (q[:,2] < 10.16))
    xx, y, z = q[zone].T
    x, d = abs(xx), -y
    orbit = (step(d, 2.64, 2.98)*step(x, .048, .234)*step(x, 1.20, .95)
             *step(z, 9.00, 9.183)*step(z, 10.10, 9.78)*eyes)
    # Slight natural asymmetry measured in the registered three-quarter view.
    far = step(-xx, .04, .21)
    # Avoid anisotropic squeeze. It turns the two almost-flat rows of
    # the socket inside out near full blink even when neutral is clean.
    scale, a = .965 - .045*far, .086 + .003*far
    cs, sn = scale*np.cos(a), scale*np.sin(a)
    dx = np.sign(xx)*orbit*(.003 - .011*far + (cs-1)*(x-.58) + sn*(z-9.485))
    dz = orbit*(-.007 + .017*far - sn*(x-.58) + (cs-1)*(z-9.485))
    dy = orbit*(scale-1)*(y+3.25)
    # The upper lid comes down over the outer third of the iris. Carry
    # the complete lid return through the same smooth curve as the cap.
    upper = step(z,9.452,9.654)
    dz += orbit*.74*upper*(-.033*bell((x-.678)/.182) + .012*bell((x-.435)/.156))

    # Slightly shorter, soft wedge to the bridge, without drawing out
    # the alae. Keep the centre low. Steepen only above the nares.
    seat = (step(x, .62, .268)*step(z, 8.35, 8.562)
            *step(d, 3.55, 3.90)*step(z, 9.175, 8.969)*muzzle)
    dz += seat*(-.002 + .027*step(z,8.585,8.738)
                - .054*(z-8.751) - .014*bell(x/.123)*step(z,8.819,8.936))
    dx += seat*.021*xx

    # Keep the paired cushions full where they meet the lip. Ease back
    # their forward-facing cheek plane, avoiding a round moustache.
    pad = (step(d, 3.20, 3.83)*step(x, .953, .582)
           *step(z, 7.91, 8.205)*step(z, 9.114, 8.906)*muzzle)
    lip = bell((z - 8.497)/.119)
    dy += pad*(.052*bell((x-.386)/.198)*bell((z-8.677)/.207)
               - .022*bell((x-.171)/.216)*lip
               - .016*bell(x/.35)*bell((z-8.463)/.053))
    dz -= pad*lip*(.032 - .014*step(x,.08,.29))
    dx -= pad*lip*.061*xx
    # Round the valley at the alar fold. In the original, a single
    # diagonal between bridge and cushion turned inward by 48 degrees.
    dy += muzzle*step(d,3.7,3.89)*round_wings(xx, z, patch)
    # A shorter chin curves under the mouth.
    chin = pad*step(z,8.475,8.218)
    dz += .039*chin
    dy += .024*chin + .022*pad*bell((z-8.367)/.084)*bell(x/.268)
    q[zone] += np.stack((dx,dy,dz), axis=1)
    return q.astype(p.dtype if p.dtype.kind == 'f' else np.float64)


def transport(points, normals, patch):
    """Transport authored surface normals by the local inverse transpose.

    Estimate the field gradient in double precision. Crossed tangent axes
    give its cofactor directly. Preserve exact source normals away from
    the facial field, including small corrections on the corneal surface.
    """
    v = np.asarray(points, dtype=np.float64)
    out = np.array(normals, copy=True)
    if v.shape != out.shape or not np.isfinite(out).all():
        raise ValueError("Expected one finite normal per point")
    face = ((v[:, 1] < -2.62) & (abs(v[:, 0]) < 1.21)
            & (v[:, 2] > 7.90) & (v[:, 2] < 10.16))
    if not face.any():
        return out
    u = v[face]
    eps = 1e-5
    x, y, z = [(neutral(u + h, patch) - neutral(u - h, patch)) / (2*eps)
               for h in eps*np.eye(3)]
    cofactor = np.stack([np.cross(y, z), np.cross(z, x), np.cross(x, y)], axis=1)
    det = np.einsum("ij,ij->i", x, cofactor[:, 0])
    if not (det > 0.).all():
        raise ValueError("Invalid gradient in expression field")
    moved = np.einsum("ij,ijk->ik", out[face], cofactor)
    length = np.linalg.norm(moved, axis=1, keepdims=True)
    if not (length > 1e-8).all():
        raise ValueError("Invalid transported normals")
    out[face] = moved / length
    return out
