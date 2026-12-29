"""Hummer's comb in the neutral space of the form master.

The marked foreleg is +X. Lengths are in sculpt units (about 47 mm each).
Each call is independent of the caller's chunk size and sampling density.
"""
import numpy as np
from pigment import ear_surface, helix, lid_space, pinna, tail_axis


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
    u, v, above, edge = lid_space(x, z, side)
    face = s(.44, .75, y)
    eye = face*s(.205, .005, edge)
    dx += 1.28*u*eye
    dz += 1.07*np.clip(v, -1.6, 1.6)*eye
    lengths = mix(.19+.074*crown+.055*cheek, .53, ruff)
    lengths = mix(lengths, .129, brow)
    lengths = mix(lengths, .094, pad)
    lengths = mix(lengths, .071, bridge)
    lengths = mix(lengths, .056, eye)
    rise = .275 + .13*cheek + .11*ruff - .1*eye
    # Short, outward-swept roots soften the temporal corner. Retain a
    # clean line of exposed skin at the wet edge.
    temple = s(.46, .96, u)
    dense = 1.-face*s(.024+.003*above-.004*temple, .010-.002*temple, edge)
    lip = -.831-.057*s(.004, .192, x)+.091*s(.192, .495, x)
    seam = np.minimum(abs(z-lip), np.hypot(1.2*x, z-np.clip(z, -.856, -.742)))
    # Taper the oral seam before its projection turns into the far lip.
    mouth = s(.77, 1.17, y)*s(.478, .233, x)*s(.045,.006,seam)
    # Limit the bare groove to the line between the leather and the lip.
    leather = s(.324,.171,x)*s(-.287, -.474, z)*s(-.856, -.648, z)*s(1.05, 1.32, y)
    dense *= 1.-np.maximum(.61*mouth, leather)
    lengths *= 1.-np.maximum(.65*mouth, .78*leather)
    # Slightly longer white sweep along the outer cheek, backcombed under jaw.
    wings = s(.52, .88, x)*s(.70, .07, y)*s(.18, -.28, z)
    lengths += .043*wings
    lengths += .048*s(-.88, -1.12, z)*s(.15, .76, y)
    rise += .088*s(-.82, -1.12, z)
    lengths += .031*pad*(1.-mouth)*(1.-leather)
    # Split the lower muzzle into two rolling cushions rather than a hard smile.
    crease = s(-.994,-.824,z)*s(-.45,-.66,z)*s(.416,.178,x)*s(.99,1.33,y)
    dx += .08*crease
    dz -= .22*crease
    rise += .095*pad*(1.-mouth)*(1.-leather)*s(.065,.204,x)
    # Let hair fall down the jaw, with the cheek tufts following the
    # outer edge of the whisker pads.
    fall = s(.089, -.398, z)*s(-1.30,-.884,z)*s(.48,.936,x)*s(-.585,.44,y)
    dz -= .43*fall
    rise -= .119*fall
    dx += .28*wings
    dz = mix(dz, -.82, s(-.805, -1.07, z))
    # Soft, off-centre flow from the nasal plane, up between the eyes and
    # over the crown. The short roots cross the centre before turning out.
    a = X/scale
    blaze = s(.27, .085, x)*s(-.53, -.36, z)*s(.18, .64, y)
    twist = .033*np.sin(7.3*z - 1.8*y) + .014*np.sin(17.1*z + 5.2*y)
    dx = mix(dx, side*(.53*(a - twist) + .056*np.sin(11.3*z + 8.7*a)), blaze)
    dz = mix(dz, 1.29 + .14*np.sin(9.1*a + 4.2*y), blaze)
    # Keep the lay travelling down the convex occiput. Projecting the
    # upward brow direction here would send two rows back into the crown.
    poll = s(-.16, -.65, y)*s(-1.72, -1.43, y)*s(-.66, -.29, z)*s(1.07, .63, x)
    part = .047*np.sin(7.5*y + 2.7*z) + .073*np.sin(9.7*a + 1.7*y)
    dx = mix(dx, side*(.26*a + part - .09), poll)
    dy = mix(dy, 1.17, poll)
    dz = mix(dz, -.27 - 1.05*s(-.29, -.90, y), poll)
    lengths = mix(lengths, .272 + .103*s(-.61, -1.39, y), poll)
    rise = mix(rise, .238 + .051*s(-.68, -1.37, y), poll)
    # Let both sides of the chin fall together with a slight sweep
    # below the lower lip. The outer whisker pads still fan out.
    chin = s(.49, .19, x)*s(.74, 1.04, y)*s(-.88, -1.01, z)
    dx = mix(dx, .20*x + .051*side, chin)
    dy = mix(dy, .79, chin)
    dz = mix(dz, -.98, chin)
    lengths += .009*chin*s(.33, .025, x)
    # Preserve the sampled roots and random stream across the rest of
    # the body. Only the lay and colour use the rolled ear coordinates.
    _, coverage, rim, _ = pinna(x, y, z, side, normal)
    sweep = s(.04, -.84, rim)*s(1.57, 1.23, z)*coverage
    dense *= 1. - coverage*(.81 - .34*sweep)
    shell, inside, U, V, h = ear_surface(x, y, z, side, normal)
    ear = np.maximum(shell, inside)
    ear = np.maximum(ear, s(1.26, 1.48, z)*s(.66, .98, x))
    sweep = s(.04, -.84, U)*s(1.57, 1.23, h)*inside
    # A few groups of longer furnishings emerge under the inner fold.
    # The apex and rolled helix wear short, low nap on both faces.
    wave = np.sin(23.8*z + 3.4*U + .59*np.sin(12.1*z + side))
    fan = sweep*s(.48, .72, z)*s(1.394, 1.13, z)*s(-.937, -.703, U)
    nap = .077 - .034*s(.67, 1.52, h) - .029*inside
    nap += .038*inside*s(-.08, -.65, U)*s(1.483, 1.15, h)
    # Across the back of the ear the short coat fans in towards the
    # apex. Longer roots at its base overlap the change to the nape.
    back = shell*(1.-inside)*s(-.14, -.78, V)
    nap += back*(.044 - .038*s(.48, 1.19, z))
    nap *= 1. - .67*s(1.48, 1.628, z)
    lengths = mix(lengths, nap, ear) + (.121 + .054*wave)*fan
    dx = mix(dx, .41 + 1.18*fan, ear)
    dy = mix(dy, .14 + .16*fan, ear)
    dz = mix(dz, .86 - (.58 + .18*wave)*fan, ear)
    rise = mix(rise, .205 + .127*fan, ear)
    dx = mix(dx, .51 - .61*U + .046*wave, back)
    dy = mix(dy, -.11 - .23*U, back)
    dz = mix(dz, .98, back)
    rise = mix(rise, .167, back)
    # A white line of short hair tracks the inside of the helix.
    crest = helix(shell, U, V, h)
    lengths = mix(lengths, .105 - .069*s(1.18, 1.652, h), crest)
    dx = mix(dx, .527 - .48*U, crest)
    dy = mix(dy, -.041, crest)
    dz = mix(dz, 1., crest)
    return xyz(dx*side, dy, dz), lengths, rise, dense, inside


def body_locks(p, n):
    """Blend the ventral skirt, chest, elbow and hock without widening the ribs."""
    x, y, z = p.T
    s = smooth
    under = s(.41, 1.92, y)*s(6.60, 5.37, y)*s(6.05, 4.73, z)*s(3.70, 4.19, z)
    belly = under*s(.41, -.62, n[:, 2])*s(1.63, .92, abs(x))
    chest = s(.85, -.23, y)*s(3.49, 5.60, z)*s(7.99, 7.55, z)*s(-2.56, -1.65, y)
    chest *= s(.55, -.47, n[:, 1]) * s(1.38, .85, abs(x))
    chest = np.maximum(chest, .63*s(.64, .08, y)*s(-.19, -.86, n[:, 1])
                       *s(3.20, 4.53, z)*s(5.60, 4.67, z))
    elbow = s(2.26, 1.30, y)*s(1.24, 2.40, z)*s(5.03, 3.89, z)*s(.01, .69, n[:, 1])
    rear = s(5.60, 6.83, y-1.16*s(-.2, .35, x))*s(10.64, 10.05, y)
    rear *= s(2.01, 2.87, z)*s(5.94, 4.92, z)*s(.41, .78, abs(x))
    rear *= .38+.62*s(-.11, .59, n[:, 1])
    feet = s(.79, .43, z)
    return belly, chest, elbow, rear, feet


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
    # The breeches sweep down and back from the haunch toward the hock.
    # The advancing right leg sits farther forward than the trailing left.
    back = s(5.69, 7.16, y - 1.11*s(-.2, .35, x))
    feather = back*s(2.43, 3.65, z)*s(6.28, 5.1, z)*s(.22, .74, abs(x))
    feather *= .67 + .33*s(-.11, .54, n[:, 1])
    dy += .36*feather
    dz -= .38*feather
    # The dorsal lay sweeps across the centre as it reaches the tail.
    root = s(6.68, 8.44, y)*s(5.78, 7.06, z)*s(1.17, .44, abs(x))
    dx = mix(dx, .105 + .06*np.sin(4.7*y - 3.2*z), root)
    flow = xyz(dx, dy, dz)
    length = .48+.22*s(7., 4.8, z)+.057*bib+.10*thigh
    length = mix(length, .222+.044*thigh, legs)
    length = mix(length, .095, toes) + .326*feather
    lift = .36 + .060*bib + .056*thigh - .10*legs + .103*feather
    belly, chest, elbow, rear, feet = body_locks(p, n)
    # The bib fans over the sternum. Above it, the original cheek and jaw
    # hairs remain unchanged. Keep the longer abdominal coat below the ribs.
    # Avoid disturbing the guide used to sample projected tail bands.
    front = s(8.27, 7.43, y)
    flow[:, 0] += .44*sign*chest - .24*sign*belly - .39*n[:, 0]*feet*front
    flow[:, 1] += .063*chest + .39*elbow + .48*rear*front
    flow[:, 2] -= .36*chest
    # The bib turns inward at the sternum and clears the forelegs.
    breast = chest*s(5.54, 4.79, z)*s(-.52, .02, y)
    flow[:, 0] -= 1.16*sign*breast
    flow[:, 1] -= 1.51*breast
    lift += .426*breast
    # Adjacent hairs sweep back around the ribs in loose waves.
    roll = s(.82, 1.93, y)*s(5.11, 3.92, y)*s(6.51, 4.90, z)*s(3.70, 4.29, z)
    turn = np.sin(3.38*y - 2.17*x + 1.31*np.sin(3.81*z+x))
    flow[:, 1] += (.49+.28*turn)*roll + .31*belly*s(5.20, 4.08, y)
    flow[:, 2] -= .39*belly
    length += (.233+.042*s(5.71, 6.24, z)-.072*s(6.80, 7.62, z))*chest + .128*elbow + .115*rear*front
    lift += (.123+.144*s(4.85, 6.05, z)-.176*s(6.58, 7.39, z))*chest
    # The short upper ruff stands off the throat before rolling into the bib.
    lift += .215*chest*s(7.36, 7.86, z)
    lift += .110*elbow + .116*rear
    length = mix(length, .974+.085*s(2.7, 4.88, y)+.014*turn, belly)
    # Let the skirt taper into the front of the stifle.
    fold = s(4.63, 5.41, y)*s(.27, .72, abs(x))*s(.05, -.62, n[:, 1])
    length *= 1.-.218*fold*belly
    lift = mix(lift, .756-.35*s(-.87, -.14, n[:, 2]), belly)
    lift += .085*belly*s(3.76, 4.61, y)*s(.42, .89, abs(n[:, 0]))
    # Toe nap rolls toward the floor. Keep the pads and contact edge short.
    length += feet*front*(.018+.020*s(.28, -.72, n[:, 1]))*s(.021, .135, z)
    lift += .021*feet
    flow[:, 2] -= (.54 + .15*s(.46, .14, z))*feet*front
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
        axis = xyz(at([.09, -.024, .041, .10, .17, .32, .45, .55]),
                   at([.93, .59, .54, .69, .82, .92, .88, .84]),
                   at([-.27, -.85, -.86, -.75, -.50, -.26, -.08, .05]))
        # Small changes of lay break up the longitudinal part on the
        # upper brush. Ease out before reaching the striped plume.
        cross = .154*np.sin(station*2.29 + .54) + .081*np.sin(station*4.09 - .8)
        axis[:, 0] += cross*s(5.84, 3.21, station)
        flow[tail] = mix(flow[tail], axis, weight[:, None])
        length[tail] = mix(length[tail], at([.64, .792, .826, .83, .821, .788, .766, .571]), weight)
        lift[tail] = mix(lift[tail], at([.54, .684, .764, .776, .753, .734, .702, .548]), weight)
    # The fur above and beside the tail root falls back over the haunch.
    croup = s(7.33, 8.59, y)*s(9.58, 9.04, y)*s(5.08, 5.99, z)
    croup *= s(8.38, 7.43, z)*s(.06, .61, n[:, 1])
    lift += .134*croup
    flow[:,2] -= .264*croup
    length *= 1. - .133*croup
    # The longest fibres under the jaw sweep backward as they fall.
    # Keep the free edge inside the cheeks and taper into the breast.
    throat = s(-3.29,-2.24,y)*s(-.48,-1.55,y)*s(6.94,7.91,z)*s(8.95,8.23,z)
    throat *= s(1.18,.63,abs(x))*s(.16,-.15,n[:,2]+.49*n[:,1])
    blend = s(6.55,7.22,z)*s(8.51,7.72,z)*s(-2.78,-1.84,y)*s(-.47,-1.37,y)
    blend *= s(1.18,.73,abs(x))*s(.18,-.54,n[:,1]+.26*n[:,2])
    weight = np.maximum(throat,blend)
    length = mix(length, .76 + .104*throat, weight)
    lift = mix(lift, .568 + .138*throat, weight)
    flow[:,0] = mix(flow[:,0], .18*sign, weight)
    flow[:,1] = mix(flow[:,1], .89, weight)
    flow[:,2] = mix(flow[:,2], -1.12, weight)
    # Sweep the middle of the ruff across the breastbone. Following the
    # cheeks outward all the way down opens an artificial central part.
    middle = s(1.29, .39, abs(x))*s(4.48, 5.31, z)*s(7.89, 7.38, z)
    middle *= s(.04, -.28, y)*s(-2.41, -1.87, y)*s(.11, -.41, n[:, 1])
    flow[:, 0] = mix(flow[:, 0], .43*np.sin(3.12*z - 1.3*y + 1.36*x) - .11*x, middle)
    # The cover hairs lie close along the moving flank. Keep a soft
    # transition over the round of the pelvis before the tail begins.
    flank = s(-.68, 1.04, y)*s(8.23, 7.6, y)*s(2.8, 4.65, z)
    # Preserve the deep, loose skirt underneath. Change the lay of
    # the outer hairs without shortening the entire outline.
    flank *= 1. - .92*belly
    ridge = s(4.12, 6.09, y)*s(8.31, 7.53, y)*s(6.77, 7.57, z)*s(.1, .72, n[:, 2])
    length *= 1. - .163*flank + .038*belly - .172*feather - .058*chest + .048*ridge
    lift += .029*ridge - .039*flank + .012*belly
    flow[:, 1] += .19*flank + .10*belly
    # A short, dense nap follows the ribs. Preserve the roots in the
    # low density throat and wrist, and sweep back across the flank.
    edge = s(-.3,1.8,y)*s(7.,5.4,y)*s(5.78,4.32,z)*s(3.21,4.18,z)
    edge *= s(1.7, .88, abs(x))
    bibEdge = s(-2.18,-1.72,y)*s(.81,.012,y)*s(4.02,5.24,z)*s(8.02,7.26,z)
    length *= 1. - .046*edge - .042*bibEdge - .058*feather
    lift *= 1. - .034*edge - .026*bibEdge
    flow[:,1] += .126*edge
    flat = flow - dot(flow, n)[:, None]*n
    dim = np.linalg.norm(flat, axis=1) < .04
    if dim.any():
        axis = np.eye(3, dtype='f4')[np.argmin(np.abs(n[dim]), axis=1)]
        flat[dim] = np.cross(n[dim], axis)
    return unit(flat), length, lift, density, white
