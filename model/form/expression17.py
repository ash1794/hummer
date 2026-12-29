"""Rest variant 17. Apply the 14e orbital opening and a shorter nose.

Work in Blender sculpt space. The previously fitted alar correction is
retained. The leather has its own registration on the receding cushions.
"""
import numpy as np

import expression as sixteen
from expression import bell, step


def alar_patch(vertices, quads):
    return sixteen.alar_patch(vertices, quads)


def neutral(points, patch, part="body"):
    """Transfer one part from the original 14e bind. Never stack variants."""
    v = np.asarray(points)
    if v.ndim != 2 or v.shape[1] != 3 or not np.isfinite(v).all():
        raise ValueError("Expected finite 3D vertices")
    q = np.array(v, dtype=float, copy=True)
    zone = ((q[:, 1] < -2.62) & (abs(q[:, 0]) < 1.21)
            & (q[:, 2] > 7.9) & (q[:, 2] < 10.16))
    p = q[zone]
    xx, y, z = p.T
    x, d = abs(xx), -y
    fitted = sixteen.neutral(p, patch, eyes=0.)

    # Open 14e eyelids. A slight rigid lift at the outer canthus travels
    # with all four blink keys, without shortening the aperture.
    orbit = (step(d, 2.64, 2.98) * step(x, .048, .234) * step(x, 1.20, .95)
             * step(z, 9.0, 9.183) * step(z, 10.10, 9.78))
    far = step(-xx, .04, .21)
    a = -.027 + .006*far
    cs, sn = np.cos(a), np.sin(a)
    dx = np.sign(xx) * orbit * ((cs-1)*(x-.58) + sn*(z-9.485))
    dz = orbit * (-sn*(x-.58) + (cs-1)*(z-9.485))

    pad = (step(d, 3.15, 3.84) * step(x, 1.02, .621)
           * step(z, 7.98, 8.32) * step(z, 9.204, 8.989))
    # Pull the rounded front of the cushions behind the leather.
    dy = pad * (.076*bell((x-.362)/.265)*bell((z-8.666)/.277)
                + .047*bell(x/.238)*bell((z-8.638)/.201)
                + .024*bell((x-.167)/.156)*bell((z-8.582)/.159))
    mouth = pad * bell((z-8.498)/.095)
    dz += mouth * (-.024*bell(x/.135) + .005*bell((x-.241)/.118))
    # Keep a soft break at the mouth, with no pointed frown.
    dy -= mouth * .013*bell(x/.132)

    if part == "Nose":
        # Compact leather cap with a rounded centre below the nostrils.
        end = bell((z-8.573)/.105)
        dx += xx*(-.059 + .358*end)
        dz += (.060*end - .024*step(z,8.775,8.946)
               - .005*step(x,.0,.029)*end)
        dy -= .020*end + .006
        dy += .030*step(d, 4.068, 4.153)
        dy += .027*bell((z-8.572)/.020) - .003*bell((z-8.626)/.036)
    else:
        # Support the underside of the septum and reduce the step at the chin.
        dy -= pad*.011*bell(x/.057)*bell((z-8.595)/.068)
        dy += pad*.014*bell(x/.204)*bell((z-8.377)/.066)
    q[zone] = fitted + np.stack((dx, dy, dz), axis=1)
    return q.astype(v.dtype if v.dtype.kind == 'f' else np.float64)


def transport(points, normals, patch, part="body"):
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
    x, y, z = [(neutral(u + h, patch, part) - neutral(u - h, patch, part)) / (2*eps)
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
