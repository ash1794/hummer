"""Hummer's comb in the neutral space of the form master.

The marked foreleg is +X. Lengths are in sculpt units (about 47 mm each).
Each call is independent of the caller's chunk size and sampling density.
"""
import numpy as np
from pigment import pinna, tail_axis


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t*t*(3 - 2*t)


def unit(d):
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1.e-8)


def dot(a, b):
    return np.einsum('ij,ij->i', a, b)


def mix(a, b, t):
    return a + (b-a)*t


def xyz(a, b, c):
    return np.column_stack(np.broadcast_arrays(a, b, c)).astype('f4', copy=False)


def mask(p, scale):
    """Denser at the eyes, between the toes and on the small tail core."""
    x, y, z = p.T
    face = smooth(7.8, 8.9, z) * smooth(-.28, -1.86, y)
    front = smooth(-2.04, -3.04, y) * smooth(1.38, .60, abs(x)/scale)
    return ((1. + face*(1.55+2.5*front) + 1.8*smooth(8.2, 10., y)
             + .37*smooth(3.2, .4, z)) * smooth(.042, .10, z))


def head(point, normal, scale):
    """Lengths, directions, elevation, density and pale hairs inside the pinna."""
    X, Y, Z = point.T
    x = np.abs(X)/scale
    y = (-Y-2.115)/scale
    z = (Z-9.499)/scale
    side = np.where(X >= 0, np.float32(1.), np.float32(-1.))
    s = smooth
    crown = s(.03, .74, z)
    cheek = s(.13, -.58, z)
    ruff = s(.46, -.16, y)*s(.2, -.7, z)
    pad = s(.37, .93, y)*s(-.13, -.59, z)*s(.83, .38, x)
    bridge = s(.48, .11, x)*s(.63, 1.0, y)*s(-.67, -.36, z)
    brow = s(-.12, .39, z)*s(.25, .73, y)
    # Grow out from the bridge, then roll the brow and poll towards the nape.
    dx = (.52 + .54*cheek + .4*pad - .20*crown) * s(-.02, .36, x)
    dy = .93 + .4*crown - .37*pad
    dz = mix(.77 - 1.39*cheek - .52*s(.40, .93, x), -.94, ruff)
    dz += .76*bridge + .29*brow
    dx = mix(dx, .83, pad)
    dz = mix(dz, -.13-.48*s(-.62, -.86, z), pad)
    # The very short hairs at the lip, nose and eyelid never span a wet edge.
    u = np.clip((x-.497)/.236, -2.5, 2.5)
    mid = .047*u-.011-.009*u*u+.014*u*u*u+.006*side-.002*u*side
    above = s(-.038, .058, z-mid)
    v = (z-mid)/(.150-.039*above+.003*side-.001*u)
    rad = (.999+(.354-.892*above)*u*u+.224*u**4+.043*u+.179*above*u)
    edge = (np.sqrt(u*u + v*v*rad)-1)*.171
    face = s(.44, .75, y)
    eye = face*s(.205, .005, edge)
    dx += 1.28*u*eye
    dz += 1.07*np.clip(v, -1.6, 1.6)*eye
    lengths = mix(.19+.074*crown+.055*cheek, .53, ruff)
    lengths = mix(lengths, .112, brow)
    lengths = mix(lengths, .094, pad)
    lengths = mix(lengths, .064, bridge)
    lengths = mix(lengths, .038, eye)
    rise = .275 + .13*cheek + .11*ruff - .1*eye
    dense = 1.-face*s(.033, .012, edge)
    lip = -.868-.027*s(.012, .210, x)+.077*s(.193, .455, x)
    seam = np.minimum(abs(z-lip), np.hypot(1.2*x, np.maximum(0, -.834-z)))
    mouth = s(.77, 1.17, y)*s(.56, .29, x)*s(.079,.021,seam)
    leather = s(.324,.171,x)*s(-.29, -.54, z)*s(-.856, -.648, z)*s(1.05, 1.32, y)
    dense *= 1.-np.maximum(.97*mouth, leather)
    lengths *= 1.-.86*np.maximum(mouth, leather)
    # Slightly longer white sweep along the outer cheek, backcombed under jaw.
    wings = s(.52, .88, x)*s(.70, .07, y)*s(.18, -.28, z)
    lengths += .07*wings
    lengths += .064*s(-.85, -1.07, z)*s(.15, .76, y)
    rise += .088*s(-.82, -1.12, z)
    lengths += .019*pad*(1.-mouth)*(1.-leather)
    dx += .50*wings
    dz = mix(dz, -.82, s(-.805, -1.07, z))
    # The short nap on the pinna points to its apex. A sparse fan crosses
    # the opening from the leading ridge. The cartilage remains translucent.
    shell, inside, U, V = pinna(x, y, z, side, normal)
    ear = np.maximum(shell, inside)
    sweep = s(.04, -.84, U)*s(1.57, 1.23, z) * inside
    lengths = mix(lengths, .096-.038*s(.67, 1.58, z), ear) +.931*sweep
    dense *= 1. - inside*(.81 - .34*sweep)
    dx = mix(dx, .46 + 1.52*sweep, ear)
    dy = mix(dy, .21 - .96*sweep, ear)
    dz = mix(dz, .92-.987*sweep, ear)
    rise = mix(rise, .30+.27*sweep, ear)
    return xyz(dx*side, dy, dz), lengths, rise, dense, inside


def comb(p, n, scale):
    """Return the local tangential lay and uncurled lengths at skin samples."""
    x, y, z = p.T
    s = smooth
    sign = x/np.maximum(.19, abs(x))
    shoulders = s(1.41, -.42, y)
    bib = s(.32, -1.12, y)*s(4.3, 6., z)*s(9.9, 8.8, z)
    legs = s(5.55, 3.48, z)
    toes = s(.89, .37, z)
    thigh = s(4.1, 5.85, y)
    dx = sign*(.33+.12*shoulders-.33*legs)
    dy = mix(1.05-.61*shoulders, -.16+.39*thigh, legs) - .94*toes
    dz = -.43-.88*legs-.46*bib-.37*shoulders-.28*abs(n[:, 0])
    dz += .95*toes
    flow = xyz(dx, dy, dz)
    length = .48+.22*s(7., 4.8, z)+.057*bib+.10*thigh
    length = mix(length, .222+.044*thigh, legs)
    length = mix(length, .095, toes)
    lift = .36 + .060*bib + .056*thigh - .10*legs
    density = np.ones_like(x)
    white = np.zeros_like(x)
    h = (z > 7.51) & (y < .32)
    if np.any(h):
        t = s(7.51, 8.49, z[h])*s(.32, -.94, y[h])
        c, l, a, d, w = head(p[h], n[h], scale)
        flow[h] = mix(flow[h], c, t[:, None])
        length[h] = mix(length[h], l, t)
        lift[h] = mix(lift[h], a, t)
        density[h] = mix(density[h], d, t)
        white[h] = t*w
    tail = y > 7.51
    if np.any(tail):
        gap, station = tail_axis(x[tail], y[tail], z[tail])
        weight = s(7.51, 8.73, y[tail])*s(1.21, .34, gap)
        marks = [0, 1.57, 3.86, 5.11, 6.22, 7.31, 8.22, 9.26]
        def at(values):
            return np.interp(station, marks, values).astype('f4')
        axis = xyz(at([0, -.07, 0, .10, .17, .32, .45, .55]),
                   at([.93, .59, .54, .69, .82, .92, .88, .84]),
                   at([-.27, -.85, -.86, -.75, -.50, -.26, -.08, .05]))
        flow[tail] = mix(flow[tail], axis, weight[:, None])
        length[tail] = mix(length[tail], at([.55, .69, .70, .66, .65, .69, .69, .54]), weight)
        lift[tail] = mix(lift[tail], at([.51, .62, .68, .69, .71, .77, .78, .60]), weight)
    flat = flow - dot(flow, n)[:, None]*n
    dim = np.linalg.norm(flat, axis=1) < .04
    if dim.any():
        axis = np.eye(3, dtype='f4')[np.argmin(np.abs(n[dim]), axis=1)]
        flat[dim] = np.cross(n[dim], axis)
    return unit(flat), length, lift, density, white
