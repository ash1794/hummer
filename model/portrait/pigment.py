"""Hummer's coat and exposed skin in the standing sculpt's rest space.

All constants are linear RGB. Evaluate at the root before grooming or posing.
In Blender +X is the cat's left, -Y points towards the nose, and Z is height.
"""

import numpy as np


# A fixed periodic lattice gives continuous ticking between neighbouring roots.
# Use separate strides so a displacement on one axis does not repeat on another.
_LATTICE = np.random.RandomState(729).uniform(-1, 1, 65536).astype(np.float32)
_INK = (.018, .014, .012)
_IVORY = (.80, .766, .706)


def _step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def _line(x, centres, values):
    return np.interp(x, centres, values).astype(np.float32)


def _mix(a, b, t):
    return a + (b - a) * t


def _dye(a, b, mask):
    return _mix(np.asarray(a, dtype=np.float32), np.asarray(b, dtype=np.float32), mask[:, None])


def _noise(x, y, z):
    def axis(a):
        i = np.floor(a)
        d = a - i
        return i.astype(np.int32), d * d * (3 - 2 * d)

    i, u = axis(x)
    j, v = axis(y)
    k, w = axis(z)
    cell = i + 311 * j + 2789 * k

    def row(n):
        return _mix(_LATTICE[n & 65535], _LATTICE[(n + 1) & 65535], u)

    return _mix(_mix(row(cell), row(cell + 311), v),
                _mix(row(cell + 2789), row(cell + 3100), v), w)


def _stroke(d, radius):
    return np.exp(-np.square(d / radius))


def _lids(c, x, y, z, side):
    # Repeat the aperture coordinates from the sculpt so the soft brown skin
    # meets the dark waterline even at the two differently angled canthi.
    u = (x - .497) / .236
    dz = z - .003 * side
    mid = .061*u - .014 - .029*u*u + .013*u*u*u + .003*side - .002*u*side
    above = _step(-.038, .058, dz - mid)
    v = (dz - mid) / (.153 - .009*above + .003*side + .003*u)
    shape = .999 + (.514 - .369*above)*u*u + .180*u**4 + .101*u
    r = .171 * (np.sqrt(u*u + v*v*shape) - 1)
    front = _step(.43, .66, y)
    tear = _stroke(x - .259 + .19*(z + .153), .035) * _stroke(z + .16, .062)
    inner = _step(.46, .23, x)
    soft = _step(.098 + .025*inner, .009, r)
    c = _dye(c, (.203, .112, .080), front * np.maximum(.64*soft, .88*tear))
    c = _dye(c, (.081, .042, .034), .71*front*_step(.052, .017, r))
    dark = _step(.026 + .006*above + .003*inner, .009, r)
    c = _dye(c, (.012, .009, .010), front*np.maximum(dark, .8*tear))
    return c


def _muzzle(c, x, y, z):
    # Lip step and the lower end of the philtrum under the leather.
    lip = -.848 - .055*_step(.012, .210, x) + .078*_step(.193, .455, x)
    arc = _stroke(z - lip, .011) * _step(.407, .115, x)
    cleft = _stroke(x, .013) * _step(-.868, -.813, z) * _step(-.655, -.727, z)
    rim = _stroke(z + .466 + 2.76*x*x, .071) * _stroke(x, .237)
    skin = _stroke(z + .584, .138) * _stroke(x, .206)
    fade = _step(1.02, 1.27, y)
    c = _dye(c, (.716, .359, .331), fade*np.maximum(.62*skin, .73*rim))
    c = _dye(c, (.30, .151, .132), fade*.41*_stroke(z - lip, .039)*_step(.44, .137, x))
    c = _dye(c, (.082, .023, .027), fade*np.maximum(.94*arc, .99*cleft))
    # Three rows of vibrissae emerge from faint pigmented pores.
    for row in range(3):
        k = np.clip(np.rint((x - .201 - .018*row) / .071), 0, 4)
        dx = x - (.201 + .071*k + .018*row)
        dz = z - (-.679 + .028*k - .062*row + .002*k*k)
        spot = _stroke(dx, .011) * _stroke(dz, .009)
        c = _dye(c, (.117, .071, .054), fade * (.257 + .032*k) * spot)
    return c


def pinna(x, y, z, side, normals):
    """Return shell and bowl weights and the two normalised ear coordinates.

    x is the absolute lateral coordinate, y points forward and z points up,
    all in skull units. Keep the signed side and outward Blender normals.
    """
    # Inside and outside are very close at the helix. Use the normal there.
    h = z - .041*_step(.26, 1.57, z) + .014*side
    stations = [.168, .333, .526, .673, .814, .978, 1.18, 1.368, 1.53, 1.653]
    a = _line(h, stations, [.813, .826, .849, .896, .941, .992, 1.056, 1.121, 1.318, 1.409])
    b = _line(h, stations, [-.15, -.139, -.112, -.085, -.074, -.036, .012, .056, .097, .144])
    w = _line(h, stations, [.411, .489, .557, .585, .553, .506, .429, .351, .232, .09])
    d = _line(h, stations, [.357, .387, .398, .394, .361, .292, .225, .177, .112, .057])
    tip = _step(.892, 1.467, h)
    dh = 1.653 - h
    a = _mix(a, 1.365 - .625*dh, tip) - side*.036*_step(.49, 1.68, h)
    b = _mix(b, .091 - .154*dh, tip) + side*.077*_step(.20, 1.6, h) - .056*_step(1.481, 1.653, h)
    w = _mix(w, np.sqrt(np.maximum(.001, dh*(.223 + .412*dh))), tip)
    d = _mix(d, np.sqrt(np.maximum(.0008, dh*(.106 + .125*dh))), tip)
    sn = .424 + side*.042 + .086*_step(.4, 1.4, h)
    cs = np.sqrt(1 - sn*sn)
    u = ((x - a)*cs - (y - b)*sn) / w
    v = ((x - a)*sn + (y - b)*cs) / d
    facing = normals[:, 0]*side*sn - normals[:, 1]*cs
    shell = _step(.21, .48, h) * _step(1.25, .98, np.hypot(u, v))
    inside = _step(.23, .58, h + .07*u) * _step(1.025, .84, abs(u))
    inside *= _step(-1.02, -.78, v) * _step(1.13, .86, v)
    # The ridge across the entrance faces upward even inside the bowl.
    ridge = _step(-.71, -.44, v) * _step(.57, .26, v) * _step(.86, .57, abs(u))
    ridge *= _step(.44, .61, h) * _step(1.02, .796, h)
    inside *= np.maximum(ridge, _step(-.24, .51, facing + .38*v))
    inside *= _step(1.645, 1.571, h)
    return shell, inside, u, v


def _ears(c, x, y, z, side, normals, grain):
    shell, inside, u, v = pinna(x, y, z, side, normals)
    h = z - .041*_step(.26, 1.57, z) + .014*side
    silver = .16*grain + .025*np.sin(21*u - 7*h)
    outside = _dye((.641, .49, .355), (.102, .071, .062), _step(.86, 1.635, h + silver))
    ivory = _stroke(h - .73, .54) * _step(-.17, -.66, v)
    outside = _dye(outside, _IVORY, .83*ivory)
    outside *= (1 + .26*grain)[:, None]
    c = _dye(c, outside, shell)
    blush = _step(.34, 1.56, h + .06*grain + .125*u)
    skin = _dye((.259, .068, .058), (.748, .346, .257), blush)
    # Fine vessels diverge towards the outer helix in the thinnest skin.
    stem = .43*u - .073 - .097*(h - 1) - .011*np.sin(16*h + side)
    branch = stem - .37*(h - .93) - .009*np.sin(25*h)
    veins = np.maximum(_stroke(stem, .008), _stroke(branch, .006)*_step(.921, 1.11, h))
    skin = _dye(skin, (.482, .11, .081), .34*veins*_stroke(h - 1.035, .38))
    skin = _dye(skin, (.66, .467, .312), .50*_step(.68, .98, abs(u)))
    skin = _dye(skin, (.53, .19, .14), .50*_step(-.18, .51, v))
    return _dye(c, skin, inside)


def _head(c, points, normals, scale):
    # Local skull units. y points forward from the orbital frame.
    X, Y, Z = points.T
    a, y, z = X/scale, (-Y - 2.115)/scale, (Z - 9.499)/scale
    side = np.sign(a)
    x = abs(a)
    angle = np.arctan2(x, y)
    # Streaks run lengthwise over the crown. Shorter cheek hairs turn back.
    swirl = _noise(10*a, 9*y, 9*z)
    crest = a + .053*(_step(-.51, .51, a)*2 - 1)*y + .018*swirl
    fine = _noise(69*crest, 13*y, 15*z)
    streak = _noise(159*crest, 22*y, 26*z)
    grain = .54*fine + .46*streak
    edge = .042*swirl + .064*grain
    # The two sides of the white blaze meet in a narrow, offset peak.
    levels = [.10, .225, .35, .48, .56, .67, .746, .85, .95, 1.06]
    left = _line(z, levels, [.58, .358, .31, .249, .192, .088, .015, -.032, -.011, -.01])
    right = _line(z, levels, [.64, .497, .419, .37, .298, .192, .114, .091, .035, -.01])
    # Use the distance to both borders through the crown. The narrowest
    # part of the blaze lies entirely on one side of the skull midline.
    border = np.maximum(a - left, -a - right)
    softness = .063 + .088*_step(.52, .29, z)
    blaze = _step(-softness, softness, border + edge)
    front = _step(-.09, .41, y)
    # Fall of the cap around the cheekbones, then up behind the ears.
    jaw = _line(angle, [0, .56, .71, .78, .91, 1.12, 1.42, 1.8, 2.3, 2.7, 3.142],
                [.24, .16, -.034, -.219, -.304, -.394, -.404, -.246, -.119, -.069, -.205])
    across = _step(-.088, .088, a)
    skew = 2*across - 1
    cap = _step(-.124, .121, z - jaw + .021*skew + edge + .041*swirl)
    cap *= _mix(1., blaze, front)
    cap *= _step(-1.57, -1.035, y)
    # Double fork over one eye and a higher, shorter split over the other.
    stations = [.24, .4, .52, .63, .72, .80, .90, 1.04]
    outer_l = _line(z, stations, [.36, .293, .241, .190, .168, .196, .241, .283])
    outer_r = _line(z, stations, [.44, .382, .303, .242, .221, .213, .201, .279])
    outer = _mix(outer_r, outer_l, across)
    inner = outer - .093 - .033*across
    t = x + .48*edge + .021*np.sin(14*y + 3*z + skew)
    fork = _stroke(t - outer, .034 + .012*grain)
    fork *= _step(.201, .491, z - .096*(1 - skew))
    fork = np.maximum(fork, _stroke(t - inner, .043)*_step(.495, .683, z))
    fork *= _step(-.24, .3, y)
    crown = _step(.8, .21, y) * _step(.83, .30, x) * _step(-.27, .48, z)
    rails = np.cos(37*crest + .64*swirl + .49*grain + .17*np.sin(16*y + 6*x))
    bars = np.maximum(fork, crown*(.44 + .37*rails + .17*grain))
    # Ochre flanks and a dark, cool centre. Keep the superciliary arcs pale.
    warm = _step(.156, .68, x + .07*swirl) * _step(-.88, .26, y)
    color = _dye((.236, .194, .16), (.449, .285, .164), warm)
    color *= np.clip(1 + .30*swirl + .57*grain, .52, 1.45)[:, None]
    color = _dye(color, _INK, _step(.028, .874, bars))
    temple = _stroke(x - 1.15 + .43*z, .139)*_stroke(z - .24, .24)*_step(.96, .33, y)
    color = _dye(color, (.098, .059, .039), .73*temple)
    brow = _stroke(z - .169 - .13*(x - .5) + .026*swirl, .171) * _stroke(x - .578, .348)
    color = _dye(color, (.718, .614, .492), brow*front)
    c = _dye(c, color, cap)
    # The lateral canthus sends one dark arc towards the ear, with a shorter
    # fork turning into the white cheek. A second russet line lies below.
    cheek = _noise(16*a, 9*y, 85*z - 16*y)
    marks = z + .017*cheek + .018*swirl
    path = _line(angle, [.60, .68, .795, .925, 1.12, 1.38, 1.57, 1.92],
                 [.047, .049, .019, -.064, -.176, -.228, -.206, -.112])
    upper = _stroke(marks - path, .026 + .057*_step(.68, 1.18, angle))
    upper *= _step(.596, .69, angle) * _step(1.91, 1.205, angle)
    hook = _stroke(z + .039*cheek + .218 - .49*(angle - .696), .073)
    hook *= _step(.458, .89, angle) * _step(1.044, .87, angle)
    lower = _stroke(marks - path + .193 + .02*cheek, .066) * _step(.704, .978, angle) * _step(1.7, 1.12, angle)
    cream = _stroke(x - .74, .226)*_stroke(z + .137 - .187*(x - .65), .16)
    c = _dye(c, (.705, .615, .491), cream*front)
    c = _dye(c, (.112, .059, .041), .92*lower)
    c = _dye(c, (.047, .026, .019), _step(.021, .978, np.maximum(upper, hook*.789)))
    lid = (x < 1.02) & (y > .42) & (abs(z) < .4)
    c[lid] = _lids(c[lid], x[lid], y[lid], z[lid], side[lid])
    mouth = (x < .65) & (y > 1.02) & (z < -.28)
    c[mouth] = _muzzle(c[mouth], x[mouth], y[mouth], z[mouth])
    ear = (x > .37) & (abs(y) < .83) & (z > .14)
    c[ear] = _ears(c[ear], x[ear], y[ear], z[ear], side[ear], normals[ear], grain[ear])
    return c


def _saddle(c, x, y, z):
    # Irregular, two-lobed patch on the right. Only the shoulder lobe crosses
    # the midline fully, leaving a thin dark streak above the left flank.
    cloud = _noise(3.1*x, 2.8*y, 2.9*z)
    fleck = _noise(18*x, 14*y + 8*z, 9*z)
    rough = _noise(51*x, 39*y + 27*z, 24*z)
    fringe = .095*cloud + .069*fleck + .038*rough
    along = y + fringe + .082*np.sin(3*x + 4*z)
    right = _line(along,
                  [.72, .94, 1.08, 1.25, 1.51, 1.77, 2.06, 2.30, 2.48, 2.66, 2.88,
                   3.09, 3.38, 3.86, 4.24, 4.64, 4.98, 5.33, 5.70, 5.94],
                  [8.6, 8.08, 7.50, 6.41, 5.86, 5.63, 5.71, 5.97, 6.36, 6.72, 6.84,
                   6.64, 6.51, 6.56, 6.69, 7.10, 7.53, 7.88, 8.24, 8.61])
    left = _line(along,
                 [.73, 1.04, 1.22, 1.49, 1.84, 2.23, 2.52, 2.87, 3.13, 3.36,
                  3.59, 3.81, 4.12, 4.44, 5.24, 5.64],
                 [8.6, 8.0, 7.49, 6.6, 6.03, 5.77, 5.71, 5.84, 6.13, 6.59,
                  7.07, 7.56, 7.97, 8.18, 8.30, 8.69])
    edge = _mix(right, left, _step(-.19, .38, x))
    dye = _step(-.086, .075, z - edge + fringe)
    spur = _step(3.38, 4.28, y) * _step(5.93, 5.24, along) * _step(7.76, 8.13, z)
    dye = np.maximum(dye, spur*_step(.22, .03, abs(x - .165 + fringe)))
    # Short, broken bars spread from a dark dorsal track toward the shoulder.
    slope = 1.03*(8.21 - z) + .77*abs(x)
    phase = 7.9*y + .97*slope + .82*np.sin(2.4*y + 2*slope) + 1.7*cloud + .84*fleck
    bars = _step(.02, .95, np.sin(phase))
    spine = _stroke(x + .035*cloud, .245)
    dark = .58*bars + .34*spine + .13*cloud
    tone = _dye((.192, .153, .124), (.311, .191, .105), _step(-.62, .77, cloud + .15*fleck))
    coat = _dye(tone, _INK, np.clip(dark, 0, .95))
    coat *= np.clip(1 + .23*cloud + .53*fleck + .55*rough, .38, 1.65)[:, None]
    return _dye(c, coat, dye)


def _legs(c, x, y, z):
    # Marked forearm, warm along the outside and dark across the flexors.
    # White toes climb up the front of the carpus.
    cloud = _noise(11*x, 8*y, 5*z)
    tick = _noise(51*x, 48*y, 25*z)
    rough = .068*cloud + .049*tick
    rear = _step(-.07, .31, y - .131*z)
    inside = _step(.74, .40, x)
    top = 2.65 - .49*_step(.48, .776, x) + .47*rear + .09*cloud
    toe = .574 + .189*_step(.41, .78, x) - .188*rear + .15*_stroke(x - .602, .062)
    mark = _step(.092, -.095, z - top + rough) * _step(-.05, .074, z - toe + rough)
    mark *= _step(.26, .412, x) * _step(1.65, 1.03, y)
    stripe = _step(-.35, .77, np.sin(12.1*z + 5*x + 3.9*y + 1.25*cloud))
    brown = _dye((.371, .242, .145), (.142, .119, .10), inside)
    dark = np.clip(.27*stripe + .29*inside + .71*rear + .09*cloud, 0, .98)
    coat = _dye(brown, _INK, dark)
    coat *= np.clip(1 + .56*cloud + .48*tick, .48, 1.63)[:, None]
    c = _dye(c, coat, mark)
    # The dark back of the left hock has a narrow white break. A smaller
    # isolated spot is on the inside of the other hind leg, above the foot.
    calf = _line(z, [.41, .86, 1.53, 2.57, 3.13, 3.76, 4.33, 4.81, 5.20, 5.57],
                 [9.93, 9.87, 9.81, 9.79, 9.42, 8.95, 8.58, 8.46, 8.34, 8.17])
    edge = y - calf - .15*(x - .94) + rough
    gap = z + .41*(y - 9.931) + .34*(x - .87) + rough
    hock = _step(-.08, .085, edge) * _step(.24, .49, x)
    hock *= _step(.29, .58, gap)*(1 - _step(1.89, 2.13, gap)*_step(2.71, 2.48, gap))
    hock *= _step(5.77, 5.18, z)
    spot = _step(1.1, .77, ((y - 6.95 - .56*(z - 1.23))/.31)**2 + ((z - 1.23)/.495)**2 + 3.8*rough)
    spot *= _step(-.13, -.66, x)*_step(-.854, -.651, x)
    dark = _dye((.124, .079, .049), _INK, np.clip(.59 + .25*cloud + .28*tick, 0, 1))
    return _dye(c, dark, np.maximum(spot, hock))


def _pads(c, x, y, z, nz):
    # Register with the splayed toe axes and use the underside normal to
    # restrict the colour to the pad surface, leaving white toe edges.
    hind = y > 4
    width = np.where(hind, .864, .973)
    length = np.where(hind, 1.139, 1.01)
    splay = np.where(hind, .062, .034)
    cx = np.where(hind, np.where(x > 0, .869, .769), .594)
    cy = np.where(hind, np.where(x > 0, 9.779, 6.338), np.where(x > 0, .010, .225))
    a, b = abs(x) - cx, cy - y
    u, v = (a - b*splay)/width, (b + a*splay)/length
    palm = ((v - .07 + .30*u*u)/.218)**2 + (u/.255)**2
    lobe = ((v + .093)/.117)**2 + ((abs(u) - .127)/.137)**2
    pad = np.minimum(palm, lobe)
    for lat, reach, w, d in [(-.294, .476, .110, .145), (-.101, .658, .12, .166),
                              (.109, .626, .121, .17), (.301, .426, .103, .135)]:
        pad = np.minimum(pad, ((u - lat)/w)**2 + ((v - reach)/d)**2)
    skin = _step(1.125, .81, pad) * _step(.09, .028, z) * _step(.10, -.66, nz)
    shade = _step(.05, .23, x) * _step(.17, -.10, u + .33*v)
    return _dye(c, _dye((.59, .218, .173), (.059, .027, .023), shade), skin)


# The +Y offset from the pelvic shift is included in these stations.
_TAIL = np.array([
    [0, 8.432, 7.002, 0], [-.025, 9.01, 6.579, .8], [-.075, 9.524, 5.929, 1.57],
    [-.141, 10.125, 4.91, 2.735], [-.172, 10.759, 3.899, 3.863],
    [-.124, 11.58, 2.905, 5.11], [.013, 12.465, 2.211, 6.225],
    [.305, 13.432, 1.774, 7.31], [.636, 14.278, 1.626, 8.224],
    [1.048, 14.925, 1.641, 8.974], [1.216, 15.145, 1.688, 9.26],
], dtype=np.float32)


def tail_axis(x, y, z):
    """Squared distance and longitudinal parameter (0 to 9.26) in Blender space."""
    best = np.full_like(x, np.inf, dtype=np.float32)
    along = np.zeros_like(x)
    for (a, b, h, s), (dx, dy, dz, ds) in zip(_TAIL, np.diff(_TAIL, axis=0)):
        t = np.clip(((x - a)*dx + (y - b)*dy + (z - h)*dz) / (dx*dx + dy*dy + dz*dz), 0, 1)
        d = (x - a - t*dx)**2 + (y - b - t*dy)**2 + (z - h - t*dz)**2
        along = np.where(d < best, s + t*ds, along)
        best = np.minimum(best, d)
    return best, along


def _tail(c, x, y, z):
    best, along = tail_axis(x, y, z)
    fine = _noise(x*38, y*16, z*31)
    cloud = _noise(6*x, 4*y, 5*z)
    fringe = .084*cloud + .052*fine
    # Keep a white gap between the saddle and the dark tail root.
    # The brush bands begin halfway down the plume.
    seat = _step(7.51, 7.83, y - .59*x*x + .21*(z - 7.02) + fringe)
    seat *= _step(5.31, 6.32, z + .19*cloud) * _step(1.16, .73, abs(x + fringe))
    mask = np.maximum(seat, _step(.71, .47, np.sqrt(best) - .065*cloud))
    dorsal = _step(-.19, .18, z - _line(along, _TAIL[:, 3], _TAIL[:, 2]) + .19*cloud)
    base = _dye((.139, .089, .062), (.299, .176, .093), dorsal)
    root = _stroke(x + .055*cloud, .28)*_step(3.03, .23, along)
    base = _dye(base, (.053, .036, .027), .84*root)
    base = _dye(base, (.096, .073, .058), _step(2.22, 5.54, along - cloud))
    distance = along + fringe + .185*x + .157*dorsal
    silver = np.maximum(_stroke(distance - 5.47, .407), _stroke(distance - 6.67, .389))
    silver = np.maximum(silver, _stroke(distance - 7.81, .374))
    band = _dye((.016, .014, .014), (.371, .338, .304), _step(.124, .977, silver))
    ink = _dye(base, band, _step(3.92, 5.71, distance))
    ink *= np.clip(1 + .41*cloud + .48*fine, .47, 1.59)[:, None]
    return _dye(c, ink, mask)


def pigment(points, normals, headscale=1.127):
    """Return linear float32 RGB at N neutral surface samples and their normals."""
    points = np.asarray(points, dtype=np.float32)
    normals = np.asarray(normals, dtype=np.float32)
    x, y, z = points.T
    white = _noise(5.3*x, 3.6*y, 4.1*z)
    c = np.full_like(points, _IVORY) * (1 + .043*white)[:, None]
    head = (z > 8.02) & (y < .15)
    back = (y > .20) & (y < 6.5) & (z > 5.16)
    legs = (z < 5.84) & (y < 10.87)
    feet = z < .11
    tail = (y > 7.02) & (z > 1.01)
    c[head] = _head(c[head], points[head], normals[head], headscale)
    c[back] = _saddle(c[back], x[back], y[back], z[back])
    c[legs] = _legs(c[legs], x[legs], y[legs], z[legs])
    c[feet] = _pads(c[feet], x[feet], y[feet], z[feet], normals[feet, 2])
    c[tail] = _tail(c[tail], x[tail], y[tail], z[tail])
    return c
