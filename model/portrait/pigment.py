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


def lid_space(x, z, side):
    """Signed distance proxy for both skin and hair at the rolled lid."""
    u = np.clip((x - .497) / .241, -2.5, 2.5)
    mid = .055*u - .004 - .010*u*u + .019*u*u*u + .006*side + .006*u*side
    above = _step(-.038, .058, z - mid)
    taper = 1.01 - .101*np.minimum(1.1, abs(u))**4
    v = (z - mid) / ((.151 - .038*above + .002*side - .005*u)*taper)
    shape = .999 + (.598 - .489*above)*u*u + .321*u**4 + .060*u + .192*above*u
    return u, v, above, .171 * (np.sqrt(u*u + v*v*shape) - 1) + .014*_step(.645, .995, u)


def _lids(c, x, y, z, side):
    u, _, above, r = lid_space(x, z, side)
    front = _step(.43, .66, y)
    tear = _stroke(x - .260 + .12*(z + .146), .029) * _stroke(z + .153, .047)
    inner = _step(.46, .23, x)
    temple = _step(.45, .97, u)
    soft = _step(.125 + .021*inner, .009, r)
    c = _dye(c, (.122, .091, .088), front * np.maximum(.58*soft, .80*tear))
    c = _dye(c, (.079, .049, .042), .66*front*_step(.041, .014, r))
    # A narrow crease catches the outer light. Keep the temporal point
    # clear of the dark band that crosses the upper lid.
    dark = _step(.021 + .004*above + .003*inner - .005*temple, .006, r)
    c = _dye(c, (.014, .011, .011), front*np.maximum(dark, .67*tear))
    return c


def _muzzle(c, x, y, z):
    # Lip step and the lower end of the philtrum under the leather.
    lip = -.831 - .057*_step(.004, .192, x) + .091*_step(.192, .495, x)
    arc = _stroke(z - lip, .012) * _step(.388, .116, x)
    cleft = _stroke(x, .019) * _step(-.872, -.819, z) * _step(-.655, -.727, z)
    rim = _stroke(z + .442 + 2.34*x*x, .081) * _stroke(x, .223)
    skin = _stroke(z + .584, .138) * _stroke(x, .206)
    fade = _step(1.02, 1.27, y)
    c = _dye(c, (.646, .275, .292), fade*np.maximum(.71*skin, .76*rim))
    c = _dye(c, (.30, .151, .132), fade*.37*_stroke(z - lip, .035)*_step(.411, .126, x))
    c = _dye(c, (.126, .073, .081), fade*np.maximum(.65*arc, .91*cleft))
    # Three rows of vibrissae emerge from faint pigmented pores.
    for row in range(3):
        k = np.clip(np.rint((x - .201 - .018*row) / .071), 0, 4)
        dx = x - (.201 + .071*k + .018*row)
        dz = z - (-.679 + .028*k - .062*row + .002*k*k)
        spot = _stroke(dx, .014) * _stroke(dz, .013)
        c = _dye(c, (.117, .071, .054), fade * (.424 + .050*k) * spot)
    return c


def pinna(x, y, z, side, normals, *, thin=False):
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
    # Preserve the density mask for reproducible sampling. The hair and
    # the ear material use the revised, shallower cartilage profile.
    turn = .014*_step(1.444, 1.663, h) if thin else .056*_step(1.481, 1.653, h)
    b = _mix(b, .091 - .154*dh, tip) + side*.077*_step(.20, 1.6, h) - turn
    w = _mix(w, np.sqrt(np.maximum(.001, dh*(.223 + .412*dh))), tip)
    depth = (.063 + .115*dh) if thin else (.106 + .125*dh)
    d = _mix(d, np.sqrt(np.maximum(.0008, dh*depth)), tip)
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


def unfold_pinna(x, z, skull=1.169):
    """Invert the lateral and vertical splay of the upper pinna in volumes.cpp."""
    active = (z > (10.233-9.499)/skull) & (x > .454/skull)
    if not np.any(active):
        return x, z
    x, z = x.copy(), z.copy()
    vx = x[active]*skull
    vz = z[active]*skull + 9.499
    tx, tz = vx, vz
    for _ in range(9):
        w = _step(10.233, 11.32, tz)*_step(.454, 1.042, tx)
        tx, tz = vx / (1.+.061*w), vz-.053*w
    x[active], z[active] = tx/skull, (tz-9.499)/skull
    return x, z


def ear_surface(x, y, z, side, normals):
    """Sample the cartilage in the unrolled loft coordinates of the sculpt."""
    x, z = unfold_pinna(x, z)
    # The final form pass lowers the apex and turns it back. Undo its
    # smooth falloff before measuring distances to the thin rolled edge.
    tip = _step(.529, .956, x)*_step(.15, 1.29, y + 2.115)
    lift = _step(.615, 1.86, z)*tip
    for _ in range(3):
        lift = _step(.615, 1.86, z + .082*lift)*tip
    z = z + .082*lift
    shell, inside, u, v = pinna(x, y + .018*lift, z, side, normals, thin=True)
    h = z - .041*_step(.26, 1.57, z) + .014*side
    return shell, inside, u, v, h


def helix(shell, u, v, h):
    """Where short ivory hairs run along the rolled margin of the pinna."""
    crest = np.maximum(_step(.826, .978, abs(u)), _step(1.547, 1.619, h))
    return crest*_step(.012, .427, v)*_step(.665, 1.046, h)*shell


def _vessels(u, h, side):
    """Small branches under the exposed skin, shared by relief and pigment."""
    stem = u - .18 - .215*(h - 1.) - .023*np.sin(16*h + side)
    branch = stem - .613*(h - .974) - .022*np.sin(25*h)
    vein = np.maximum(_stroke(stem, .028), _stroke(branch, .023)*_step(.937, 1.11, h))
    return vein*_stroke(h - 1.169, .291)


def ear_skin(points, normals, scale):
    """Thin cartilage under the short hair. Return transport, relief and roughness."""
    fields = np.zeros_like(points, dtype='f4')
    fields[:, 2] = .84
    X, Y, Z = points.T
    keep = (abs(X) > .37*scale) & (abs(Y+2.115) < .83*scale) & (Z > 9.499+.14*scale)
    x, y, z = points[keep].T
    shell, cup, u, v, h = ear_surface(abs(x)/scale, (-y-2.115)/scale,
                                      (z-9.499)/scale, np.sign(x), normals[keep])
    strong = _step(.46, 1.09, h)
    fields[keep, 0] = shell*(.145 + .723*strong)*_step(.39, .74, h)
    fields[keep, 2] -= .256*cup
    texture = _noise(32*u, 27*v, 42*h)
    fields[keep, 1] = cup*(.095*texture + .152*_vessels(u, h, np.sign(x)))
    return fields


def _ears(c, x, y, z, side, normals, grain):
    shell, inside, u, v, h = ear_surface(x, y, z, side, normals)
    # Pale roots at the base give way to tawny backs and dark tips. The
    # right pinna carries the broader brown marking, especially medially.
    fibre = _noise(29*u, 8*v, 7*h)
    height = h + .094*grain + .105*fibre - .155*side - .073*u
    cinnamon = _step(.48, 1.03, height)
    outside = _dye((.706, .591, .474), (.143, .089, .067), cinnamon)
    outside = _dye(outside, (.058, .039, .029), _step(1.11, 1.58, height))
    fleck = _step(.22, .81, .91*fibre - .56*grain)
    outside = _dye(outside, (.581, .442, .315), .19*fleck)
    tip = _step(1.34, 1.596, h + .042*grain - .031*side)
    outside = _dye(outside, (.028, .019, .017), .89*tip)
    outside *= np.clip(1 + .39*grain + .21*fibre, .52, 1.52)[:, None]
    c = _dye(c, outside, shell)
    # A deeper umber inlet splits below the two raised branches of the
    # antihelix. The branch locations follow the folds of the sculpt.
    pore = _noise(26*u + .7*grain, 9*v, 38*h)
    drift = .016*grain + .012*fibre + .008*pore
    arch = h + drift
    inlet = _stroke(u - .169 + .21*(h - .6), .482)*_stroke(arch - .652, .264)
    pit = _stroke(u - .107, .263)*_stroke(arch - .593 + .124*u, .131)
    crease = _stroke(u - .745 + .067*_step(.42, .71, h) + drift, .089)
    crease *= _stroke(h - .695, .244)
    medial = u + .232 + .463*_step(.56, 1.065, h) + drift
    outer = u - .638 + .207*_step(.43, .811, h) + drift
    fork = u - .125 - .318*_step(.526, .88, h) - drift
    fold = np.maximum(_stroke(medial, .096)*_stroke(h - .867, .369),
                      _stroke(outer, .083)*_stroke(h - .637, .251))
    fold = np.maximum(fold, _stroke(fork, .096)*_stroke(h - .713, .153))
    # Slightly different pigmentation of the two bowls. Thinner skin
    # crosses the upper half and the supporting edge stays dark red.
    high = _step(.658, 1.389, arch + .127*u)
    light = _step(-.39, .497, u)*_stroke(h - 1.312, .364)
    rose = _dye((.084, .029, .027), (.244, .075, .071), high)
    glow = _dye((.183, .065, .081), (.729, .239, .153), .5 + .5*side)
    skin = _dye(rose, glow, light*_step(.76, -.38, v))
    pale = _stroke(u - .44, .278)*_stroke(arch - 1.406, .179)
    skin = _dye(skin, (.852, .372, .193), .525*pale*(side > 0))
    depth = np.maximum(crease, .686*inlet + .278*pit)
    depth = np.maximum(depth, .7*_stroke(medial + .152, .088)*_stroke(h - .99, .418))
    skin = _dye(skin, (.052, .017, .021), depth)
    skin = _dye(skin, (.296, .122, .106), .413*fold)
    skin *= np.clip(1 + .226*grain + .156*pore + .178*fibre, .62, 1.38)[:, None]
    skin = _dye(skin, (.206, .048, .041), .294*_vessels(u, h, side))
    # Pale down scatters some of the transmitted red light.
    skin = _dye(skin, (.489, .310, .281), .185*_step(.32, 1.26, h))
    # Ivory down follows the rolled margin over the tip and down the
    # lateral edge. A strip of darker skin separates it from the recess.
    crest = np.maximum(_step(.892, .995, abs(u + drift)), _step(1.562, 1.648, arch))
    crest *= _step(-.023, .564, v)*_step(.677, 1.022, h)
    trim = _stroke(u + .889, .049)*_step(.24, .618, v)*_step(.752, 1.163, h)
    c = _dye(c, skin, inside)
    tint = .645 + .291*side - .221*u + .114*grain
    return _dye(c, (.768, .624, .468), np.maximum(crest, trim)*shell*np.clip(tint, 0., .845))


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
    edge = .035*swirl + .071*grain
    # The two sides of the white blaze meet in a narrow, offset peak.
    levels = [.10, .225, .35, .48, .56, .67, .746, .85, .95, 1.06]
    left = _line(z, levels, [.58, .358, .31, .249, .192, .088, .015, -.032, -.011, -.01])
    right = _line(z, levels, [.64, .497, .419, .37, .298, .192, .114, .091, .035, -.01])
    # Use the distance to both borders through the crown. The narrowest
    # part of the blaze lies entirely on one side of the skull midline.
    border = np.maximum(a - left, -a - right)
    softness = .043 + .087*_step(.52, .29, z)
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
    stations = [.30, .45, .54, .63, .70, .76, .82, .89, 1.02]
    outer_l = _line(z, stations, [.334, .252, .228, .208, .176, .165, .182, .205, .241])
    outer_r = _line(z, stations, [.439, .375, .314, .269, .244, .225, .212, .221, .263])
    outer = _mix(outer_r, outer_l, across)
    # One fork reaches down to the pale brow. The shorter pair turns
    # sharply towards the crown and parts over the narrower silver lane.
    inner = outer - .117 - .014*across + .016*swirl
    inner += .037*_step(.9, .604, z)*across
    t = x + .43*edge + .014*np.sin(18*y + 4*z + skew)
    split = _step(.592, .769, z + .069*swirl + .041*skew)
    rake = _step(.458, .632, z - .149*(1 - across) + .067*grain)
    fork = _stroke(t - outer, .037 + .011*grain + .004*swirl)*rake
    fork = np.maximum(fork, _stroke(t - inner, .033 + .006*grain)*split)
    fork *= _step(.064, .388, y) * _step(-.812, -.203, grain + .24*swirl)
    crown = _step(.84, .23, y) * _step(.81, .33, x) * _step(-.27, .48, z)
    rails = np.cos(37*crest + .88*swirl + .57*grain + .29*np.sin(16*y + 6*x))
    bars = np.maximum(fork, crown*(.35 + .38*rails + .25*grain))
    # Fawn temples, a silvery parting, and a pale tuft over each eye.
    warm = _step(.119, .449, x + .06*swirl) * _step(-.88, .24, y)
    color = _dye((.338, .314, .285), (.723, .479, .257), warm)
    frost = _stroke(a + .029 + .042*swirl, .097)*_step(.38, .64, z)*front
    color = _dye(color, (.634, .603, .548), frost)
    color *= np.clip(1 + .26*swirl + .65*grain, .34, 1.34)[:, None]
    temple = _stroke(x - 1.15 + .43*z, .139)*_stroke(z - .24, .24)*_step(.96, .33, y)
    color = _dye(color, (.108, .074, .041), .67*temple)
    brow = _stroke(z - .177 - .18*(x - .5) + .031*swirl, .144) * _stroke(x - .566, .373)
    color = _dye(color, (.736, .621, .482), brow*front)
    tick = _step(.318, .643, .61*fine + .54*streak + .18*swirl)
    dark = np.maximum(_step(.13, .821, bars), .91*tick)
    # A few light shafts run between the broken ink marks.
    shafts = _step(.252, .597, .61*fine - .51*streak + .17*swirl)
    color = _dye(color, (.019, .017, .017), dark)
    color = _dye(color, (.806, .705, .524), .77*shafts)
    cap = np.maximum(cap, _step(.053, .611, fork)*_step(.258, .507, z))
    c = _dye(c, color, cap)
    # A continuous darker cap spans the two forks over the white blaze.
    # Small irregular strands of silver pick up the light along the part.
    bridge = _step(.483, .813, z + .081*swirl + .078*grain)
    bridge *= _step(.675, .309, x + .093*swirl)*_step(-.397, .083, y)
    mantle = _dye((.213, .151, .102), (.024, .022, .020),
                  _step(-.39, .712, .47*rails + .48*swirl + .61*grain + .84*fork))
    band = _stroke(crest + .017 + .023*swirl, .092)
    ash = _step(.113, .679, .55*fine - .51*streak + .23*swirl + .186*band)
    mantle = _dye(mantle, (.652, .599, .524), .84*ash)
    joined = np.maximum(cap, _step(.681, .864, z + .121*grain + .053*swirl))
    c = _dye(c, mantle, .67*bridge*joined)
    # Light hairs separate the dark prongs across the parting.
    lane = _stroke(t - .5*(inner + outer), .043)*split
    part = _stroke(a + .033 + .021*swirl, .084)
    sheen = np.maximum(.83*lane, part)*_step(.411, .772, z)*front
    c = _dye(c, (.835, .786, .719), .81*sheen)
    prongs = _step(.084, .637, fork)*(1 - .76*shafts)
    c = _dye(c, (.012, .011, .013), prongs)
    # Two broken lines of walnut hair follow the crown into a taper on
    # the nape. The end bends slightly towards Hummer's right shoulder.
    taper = _step(-.77, -1.61, y)
    centre = a + .031 + .16*taper + .057*swirl
    width = .811 - .56*taper + .061*swirl + .112*grain
    width += .13*_step(-.04, -.58, a)*_stroke(y + .831, .392)
    point = z + .502 - .636*abs(centre) + .131*grain + .048*swirl
    nape = _step(-.08, -.61, y)*_step(-1.68, -1.46, y)
    nape *= _step(width + .152, width - .091, abs(centre))
    nape *= _step(-.152, .119, point)*_step(-.64, -.481, z)
    nape *= _step(1.081, .932, x)
    strands = .41*swirl + .46*grain + .24*streak
    split = abs(centre) - .28 + .132*taper + .062*swirl
    run = _stroke(split, .092) + .71*_stroke(centre + .053, .068)
    walnut = _dye((.238, .170, .115), (.039, .030, .025),
                  _step(-.28, .81, run + .34*rails + strands))
    walnut = _dye(walnut, (.591, .469, .355), .54*shafts)
    walnut = _dye(walnut, (.029, .021, .017), .47*tick)
    walnut *= np.clip(1. + .57*grain + .39*swirl, .38, 1.53)[:, None]
    c = _dye(c, walnut, nape)
    # Two cheek stripes diverge from a shorter fork under the outer canthus.
    # A narrow cream gap follows the jaw and opens up towards the ears.
    cheek = _noise(16*a, 9*y, 83*z - 21*y)
    hair = _noise(21*a, 15*y, 163*z - 48*y)
    marks = z + .019*cheek + .014*swirl + .01*hair
    path = _line(angle, [.60, .68, .795, .925, 1.12, 1.38, 1.57, 1.92],
                 [.047, .049, .022, -.042, -.146, -.192, -.168, -.087])
    path += .024*skew*np.sin(6*angle - 4.1)
    # The marking picks up just beyond the corner with a few pale roots
    # interrupting the line where the short lid hairs give way to coat.
    corner = _step(.916, .687, angle)
    upper = _stroke(marks - path - (.015 + .010*side)*corner,
                    .022 + .043*_step(.68, 1.18, angle) + .003*(1. - corner))
    upper *= _step(.639, .732, angle) * _step(1.76, 1.19, angle)
    hook = _stroke(marks + .212 - .53*(angle - .68), .037 + .015*across)
    hook *= _step(.468, .687, angle) * _step(1.083, .851, angle)
    lower = _stroke(marks - path + .222 + .026*cheek + .019*skew, .066)
    lower *= _step(.784, 1.034, angle) * _step(1.69, 1.138, angle)
    cream = _stroke(x - .74, .239)*_stroke(z + .138 - .187*(x - .65), .157)
    part = _stroke(marks - path + .121, .062) * _step(1.72, 1.29, angle) * _step(.51, .74, angle)
    c = _dye(c, (.754, .596, .392), np.maximum(cream*front, .86*part))
    tuft = .61*cheek + .39*hair
    pepper = _step(.081, .441, tuft + .21*swirl)
    plume = _stroke(z + .179 - .29*(angle - .714), .119)
    plume *= _step(.463, .591, angle) * _step(1.37, .883, angle)
    # His right cheek is much paler. The lower bar breaks up behind
    # the eye and the distal part dissolves into short ivory tips.
    right = (1. - across) * _step(.60, .78, angle)
    fade = right * _step(.60, 1.17, angle + .108*cheek + .071*hair)
    lower *= 1. - .46*right
    upper *= 1. - .31*fade
    hook *= 1. - .36*right
    pale = _step(.133, -.063, marks - path)*_step(-.51, -.29, marks - path)
    c = _dye(c, (.688, .555, .435), .31*fade*pale)
    c = _dye(c, (.094, .061, .039), _step(.026, .729, lower))
    stripe = np.maximum(upper, hook*(.58 + .31*across + .47*tuft))
    c = _dye(c, (.038, .025, .020), (1.-.25*fade)*_step(.065, .715, stripe))
    c = _dye(c, (.034, .025, .022), pepper*plume*(1.-.32*right))
    # Separate pale shafts pick out the edges of the lower stripe.
    silver = _step(.101, .572, .48*cheek - .63*hair - .11*swirl)
    c = _dye(c, (.788, .699, .539), .83*silver*np.maximum(plume, lower))
    lid = (x < 1.02) & (y > .42) & (abs(z) < .4)
    c[lid] = _lids(c[lid], x[lid], y[lid], z[lid], side[lid])
    mouth = (x < .65) & (y > 1.02) & (z < -.28)
    c[mouth] = _muzzle(c[mouth], x[mouth], y[mouth], z[mouth])
    ear = (x > .37) & (abs(y) < .83) & (z > .14)
    c[ear] = _ears(c[ear], x[ear], y[ear], z[ear], side[ear], normals[ear], grain[ear])
    return c


def _saddle(c, x, y, z):
    # The broad double lobe is on the anatomical right. On the left the
    # same patch comes to one narrow point behind the white shoulder.
    cloud = _noise(3.1*x, 2.8*y, 2.9*z)
    fleck = _noise(18*x, 14*y + 8*z, 9*z)
    rough = _noise(51*x, 39*y + 27*z, 24*z)
    fringe = .083*cloud + .066*fleck + .04*rough
    along = y + fringe + .069*np.sin(3*x + 4*z)
    right = _line(along,
                  [.72, .94, 1.08, 1.25, 1.51, 1.77, 2.06, 2.30, 2.48, 2.66, 2.88,
                   3.09, 3.38, 3.86, 4.24, 4.64, 4.98, 5.33, 5.70, 5.94],
                  [8.6, 8.08, 7.50, 6.41, 5.86, 5.63, 5.71, 5.97, 6.36, 6.72, 6.84,
                   6.64, 6.51, 6.56, 6.69, 7.10, 7.53, 7.88, 8.24, 8.61])
    left = _line(along,
                 [.73, 1.04, 1.22, 1.49, 1.71, 1.85, 2.04, 2.23, 2.38, 2.56,
                  2.71, 2.91, 3.12, 3.46, 3.99, 4.55, 4.96, 5.33, 5.78],
                 [8.6, 8.0, 7.55, 6.97, 6.41, 6.06, 5.76, 5.65, 5.84, 6.39,
                  7.18, 7.93, 8.04, 7.90, 7.77, 7.83, 7.98, 8.23, 8.57])
    edge = _mix(right, left, _step(-.24, .37, x))
    # White notches pinch the saddle behind the shoulder blades. A
    # sloping back edge leaves a dark point just left of the spine.
    notch = _stroke(along - 2.89 + .09*x, .209)
    # The right-side cleft ends below a soft bridge of brown guard hairs.
    bridge = _step(.12, -.62, x)*_stroke(along - 2.89, .419)
    edge += notch*(.356 + .32*abs(x))*_step(.11, .59, abs(x))*(1 - .824*bridge)
    edge -= .218*bridge
    edge += _step(4.23, 5.47, along)*(.172 - .34*x + .114*cloud)
    edge += _step(3.14, 4.13, along)*(.086*fleck + .043*rough)
    dye = _step(-.111 - .143*bridge, .106 + .097*bridge, z - edge + fringe)
    # A tapered spur of dark hair runs along the spine above the white flank.
    spur = _step(3.38, 4.28, y) * _step(5.97, 5.33, along) * _step(7.92, 8.16, z)
    dye = np.maximum(dye, spur*_step(.239, .064, abs(x - .248 + fringe)))
    # Interrupted brown-grey streaks part at the spine. Sparse black tips
    # and oat-coloured hairs break up the larger marks on the shoulder.
    fall = 1.03*(8.21 - z) + .77*abs(x)
    phase = 7.9*y + .97*fall + .82*np.sin(2.4*y + 2*fall) + 1.7*cloud + .84*fleck
    bars = _step(.02, .95, np.sin(phase))
    spine = _stroke(x + .055*cloud, .193)
    streak = _noise(23*x, 25*y + 18*z, 4*z)
    dark = .31*bars + .33*spine + .28*cloud + .21*streak
    dark += .212*bridge*_step(6.87, 7.53, z)
    tone = _dye((.186, .169, .149), (.292, .195, .118), _step(-.67, .67, cloud + fleck))
    coat = _dye(tone, (.047, .038, .036), np.clip(dark, 0, .91))
    tips = _step(.225, .665, .67*streak + .46*fleck + .49*rough)
    coat = _dye(coat, _INK, tips)
    straw = _step(.29, .79, .59*rough - .73*streak + .41*fleck)
    coat = _dye(coat, (.541, .459, .358), straw)
    coat *= np.clip(1 + .26*cloud + .63*fleck + .71*rough, .32, 1.74)[:, None]
    return _dye(c, coat, dye)


def _legs(c, x, y, z):
    # The left wrist mark covers the inside and rear, with dark roots
    # turning to smoke and buff at the irregular white cuff.
    cloud = _noise(11*x, 8*y, 5*z)
    tick = _noise(51*x, 48*y, 25*z)
    rough = .068*cloud + .049*tick
    wrist = y - .131*z
    rear = _step(-.112, .263, wrist)
    inside = _step(.77, .39, x)
    # Follow the inner edge around the back of the wrist. A few paler
    # tabby bars turn onto the front above the notched white cuff.
    turn = .97*(.554 - x) + .128*_step(.535, .33, x)
    wrap = _step(-.183, .101, wrist + turn + 1.31*rough)
    top = 2.27 - .72*_step(.51, .794, x) + .63*rear + .119*cloud
    toe = .567 + .24*_step(.41, .78, x) - .192*rear + .19*_stroke(x - .578, .068)
    mark = _step(.196, -.175, z - top + rough) * _step(-.108, .132, z - toe + rough)
    side = x - .193*wrist + .057*cloud
    mark *= _step(.914, .714, side) * _step(.182, .328, x) * _step(1.65, 1.03, y)
    stripe = _step(-.35, .77, np.sin(12.1*z + 5*x + 3.9*y + 1.25*cloud))
    brown = _dye((.351, .248, .156), (.223, .205, .187), inside)
    dark = np.clip(.33*stripe + .26*inside + .45*rear + .33*cloud, .03, .93)
    coat = _dye(brown, (.031, .027, .027), dark)
    coat = _dye(coat, (.538, .516, .478), _step(.187, .692, .89*tick - .26*cloud))
    coat *= np.clip(1 + .49*cloud + .61*tick, .39, 1.75)[:, None]
    mark *= _mix(.32 + .39*stripe, 1., wrap)
    c = _dye(c, coat, mark)
    # The larger marking runs down the back of the left hind leg,
    # interrupted by a diagonal white cuff above the heel.
    calf = _line(z, [.41, .86, 1.53, 2.57, 3.13, 3.76, 4.33, 4.81, 5.20, 5.57],
                 [9.93, 9.87, 9.81, 9.79, 9.42, 8.95, 8.58, 8.46, 8.34, 8.17])
    fan = _stroke(z - 3.34 + .16*_step(2.38, 3.08, z), .82)*_step(.64, 1.09, x)
    edge = y - calf - .15*(x - .94) + .303*fan + rough
    gap = z + .33*(y - 9.931) + .38*(x - .87) + 1.3*rough
    hock = _step(-.105, .12, edge) * _step(.24, .49, x)
    hock *= _step(.32, .59, gap)*(1 - _step(1.78, 2.02, gap)*_step(2.63, 2.34, gap))
    hock *= _step(5.26, 4.69, z + rough)
    # A much smaller drop lies on the back of the other ankle, just
    # inside the Achilles line. The narrow end stops short of the paw.
    height = z + .61*rough
    width = _line(height, [.39, .61, .9, 1.16, 1.34, 1.58], [.021, .054, .117, .154, .131, .014])
    heel = _line(z, [.34, .47, .63, .78, 1., 1.3, 1.6], [6.75, 6.89, 7.04, 7.15, 7.29, 7.46, 7.61])
    center = -.768 + .041*(1.12 - z) + .21*rough
    drop = _step(.044, -.037, abs(x - center) - width)
    drop *= _step(-.183, -.068, y - heel + .53*rough)
    drop *= _step(.36, .52, height)*_step(1.61, 1.39, height)
    dark = _dye((.181, .141, .109), _INK, np.clip(.48 + .37*cloud + .42*tick, 0, 1))
    return _dye(c, dark, np.maximum(drop, hock))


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

    # Match the soft joins of the sculpt and the tilt of each digit.
    def join(a, b, radius):
        w = np.maximum(0, radius - abs(a - b))
        return np.minimum(a, b) - w*w*(.25/radius)

    palm = ((v - .056 + .36*u*u)/.206)**2 + (u/.236)**2
    back = ((v + .104)/.105)**2 + ((abs(u) - .137)/.110)**2
    heel = ((v + .136)/.086)**2 + (u/.095)**2
    pad = join(palm, join(back, heel, .497), .441)
    pad += .208*np.exp(-(u/.053)**2 - ((v - .253)/.077)**2)
    for lat, reach, w, d, angle in [
        (-.294, .476, .110, .145, -.172), (-.101, .658, .120, .166, -.045),
        (.109, .626, .121, .170, .101), (.301, .426, .103, .135, .189),
    ]:
        b = v - reach
        a = u - lat - angle*b
        bean = (a/(.896*w))**2 + ((b + .13*a)/(.884*d))**2
        pad = join(pad, bean, .263)
    # Pink and smoky beans have fine mottling and a slightly darker rim
    # where the exposed skin rolls into the fur.
    grain = _noise(128*u, 137*v, 72*z)
    mottle = _noise(26*u, 31*v, 13*z)
    r = np.sqrt(np.maximum(0, pad)) + .011*grain + .024*mottle
    edge = _step(.54, 1.02, r)
    skin = _step(1.079, .84, r) * _step(.096, .032, z) * _step(.062, -.68, nz)
    shade = _step(.05, .23, x) * _step(.159, -.082, u + .33*v + .041*mottle)
    pink = _dye((.565, .249, .207), (.294, .107, .088), edge)
    charcoal = _dye((.097, .061, .056), (.045, .025, .026), edge)
    leather = _dye(pink, charcoal, shade)
    leather *= (1 + .048*mottle + .052*grain)[:, None]
    return _dye(c, leather, skin)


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
    # Keep the rump white up to the root. The short brown cap breaks
    # into fine points between overlapping, longer white guard hairs.
    locks = _noise(16*x, 3.2*y + 2.6*z, 1.75*z)
    hip = x + .063 + .048*cloud + .05*locks
    edge = y - .41*hip*hip + .061*np.sin(8*hip + 1.9*cloud)
    seat = _step(7.84, 8.09, edge + .195*cloud + .26*locks + .083*fine)
    seat *= _step(6.18, 6.87, z + .16*cloud) * _step(.927, .649, abs(hip + fringe))
    # The dorsal cap rolls down the right side toward the tail. Its
    # lower edge follows the slope of the pelvis, leaving the thigh white.
    ridge = _step(7.09, 7.443, y - .281*(x + .49)**2 + fringe + .128*locks)
    fall = z + .82*(y - 8.16) + .089*cloud + .071*locks
    ridge *= _step(6.916, 7.367, fall)*_step(.68, -.163, x)
    ridge *= _step(1.324, 1.047, abs(x + .072 + fringe))
    seat = np.maximum(seat, ridge*_step(7.02, 7.22, y))
    mask = np.maximum(seat, _step(.71, .47, np.sqrt(best) - .065*cloud))
    # Carry a warm grey mixture of short dark hair and silver streaks
    # over the root. A wide interrupted mantle replaces a hard part.
    dorsal = _step(-.29, .25, z - _line(along, _TAIL[:, 3], _TAIL[:, 2]) + .21*cloud)
    mantle = _noise(7.1*x, 2.7*y + 2.4*z, 1.1*z)
    streak = _noise(22*x, 13*y + 10*z, 5*z)
    base = _dye((.151, .117, .087), (.142, .091, .054), dorsal)
    base = _dye(base, (.028, .021, .017), .92*_step(-.39, .61, mantle + .39*cloud + .19*dorsal))
    base = _dye(base, (.097, .086, .077), _step(2.03, 5.47, along - 1.21*mantle))
    fleck = _step(.17, .76, streak + .58*cloud)
    base = _dye(base, (.302, .267, .221), .36*fleck)
    # Darker soft brown at the high root under the silver guard hairs.
    root = _step(3.2, .29, along + .34*cloud) * dorsal
    base = _dye(base, (.04, .027, .019), .44*root)
    # Uneven smoke bands show through the cover hairs towards the end.
    # The distal one narrows and fades gradually into the dark brush tip.
    distance = along + 1.50*fringe + .117*x + .098*dorsal + .11*streak
    silver = np.maximum(_stroke(distance - 5.39, .418), _stroke(distance - 6.56, .367))
    silver = np.maximum(silver, _stroke(distance - 7.81, .396))
    silver *= np.clip(.93 - .17*dorsal + .36*cloud + .24*mantle, .21, 1)
    band = _dye((.032, .027, .025), (.239, .22, .192), silver)
    ink = _dye(base, band, _step(4.18, 5.73, distance))
    tip = _step(7.93, 8.84, distance)
    ink = _dye(ink, (.027, .022, .021), tip)
    # Sparse pale guard hairs cross the darker bars and the tip.
    guard = _step(.41, .71, .79*fine + .48*streak - .15*mantle)
    ink *= np.clip(1 + .32*cloud + .47*fine + .38*streak, .43, 1.72)[:, None]
    ink = _dye(ink, (.493, .422, .342), guard*(.694 - .357*tip - .219*root))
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
