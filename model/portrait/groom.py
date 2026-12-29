"""Generate editable Blender hair from a measured, neutral body.

All surface sampling uses world-sized triangles, so topology density has no
effect on coat density. Direction and colour are evaluated before any posing.
"""

import numpy as np
from flow import body_locks, comb, mask, smooth, xyz, unit, mix, dot
from pigment import ear_skin, ear_surface, helix, pigment


def surface(mesh):
    mesh.calc_loop_triangles()
    v = np.empty((len(mesh.vertices), 3), np.float32)
    n = np.empty_like(v)
    f = np.empty((len(mesh.loop_triangles), 3), np.int32)
    mesh.vertices.foreach_get("co", v.ravel())
    mesh.vertices.foreach_get("normal", n.ravel())
    mesh.loop_triangles.foreach_get("vertices", f.ravel())
    return v, n, f


def scatter(v, n, f, count, rng, scale, bust=False, *, bindings=False):
    """Stratified triangle sampling followed by uniform barycentric sampling."""
    w = np.empty(len(f), np.float64)
    lower = np.zeros(len(f), np.float32)
    for i in range(0, len(f), 160000):
        t = f[i:i+160000]
        a, b, c = (v[k] for k in t.T)
        centres = (a+b+c)/3
        area = .5*np.linalg.norm(np.cross(b-a, c-a), axis=1)
        factor = mask(centres, scale)
        if bust:
            factor *= smooth(5.25, 6.40, centres[:, 2])*smooth(2., .76, centres[:, 1])
        w[i:i+len(t)] = area*factor
        if not bust:
            # Resample only slots already on the lower legs. A second CDF
            # keeps the accepted root budget and face random stream intact.
            z = centres[:, 2]
            limb = (z < 2.74) & (centres[:, 1] < 10.48)
            toe = 1. + .56*smooth(.62, .23, z) + .90*smooth(.25, .078, z)
            lower[i:i+len(t)] = np.where(limb, area*factor*toe, 0.)
    np.cumsum(w, out=w)
    if w[-1] <= 0 or not np.isfinite(w[-1]):
        raise ValueError('Invalid surface for scattering')
    offsets = rng.random(count)
    indices = np.searchsorted(w, (np.arange(count) + offsets)*(w[-1]/count), side='right')
    change = lower[indices] > 0.
    k = np.count_nonzero(change)
    if k:
        cdf = np.cumsum(lower, dtype='f8')
        rank = (np.arange(k) + offsets[change])*(cdf[-1]/k)
        indices[change] = np.searchsorted(cdf, rank, side='right')
    tri = f[indices]
    s, t = rng.random((2, count), dtype=np.float32)
    r = np.sqrt(s)
    bary = xyz(1-r, r*(1-t), r*t)
    p = np.einsum('ij,ijk->ik', bary, v[tri])
    norm = unit(np.einsum('ij,ijk->ik', bary, n[tri]))
    if bindings:
        return p, norm, w[-1], tri, bary
    return p, norm, w[-1]


def _furnish(p, n, scale, toss, noise, pos, radius, color):
    """Sparse, lightly bowed hairs growing across the ear from the inner fold."""
    ids = np.flatnonzero((p[:, 2] > 9.499 + .38*scale)
                         & (abs(p[:, 1]+2.115) < .79*scale)
                         & (abs(p[:, 0]) > .36*scale))
    if not len(ids):
        return
    x, y, z = p[ids].T
    side = np.sign(x)
    shell, cup, u, v, h = ear_surface(abs(x)/scale, (-y-2.115)/scale,
                                      (z-9.499)/scale, side, n[ids])
    # Ivory nap on the helix points along the rolled edge. Keep the
    # short, dark hair in the entrance of the ear.
    crest = helix(shell, u, v, h)
    dye = np.array([.861, .727, .531], 'f4')
    patchy = .764 + .173*side - .195*u + .183*np.sin(45*h + u)
    color[ids] = mix(color[ids], dye, (crest*np.clip(patchy, .107, 1.))[:, None])
    radius[ids] *= (1.+.252*crest)[:, None]
    # Part the hairs into uneven locks along the leading fold. Each has
    # a preferred height, slope and reach. Small changes in depth keep
    # the locks from lying in a plane.
    bands = np.array([.517, .601, .673, .832, 1.045, 1.147, 1.258, 1.411], 'f4')
    lift = np.array([.412, .764, .431, -.207, .129, .305, .537, .513], 'f4')
    reach = np.array([.245, .418, .531, .686, .576, .512, .439, .343], 'f4')
    level = h - .118*(u+.7) + .022*side + .026*np.sin(11*v - 5*h + .864*side)
    j = np.argmin(abs(level[:, None]-bands), axis=1)
    offset = level - bands[j]
    lock = smooth(.045, .008, abs(offset))
    root = smooth(-.071, -.592, u)*smooth(-.62, -.04, v)*smooth(.278, .74, cup)
    patch = root*(.053 + .838*lock)*smooth(.494, .611, h)*smooth(1.373, 1.272, h)
    patch *= .632 + .369*smooth(.705, 1.13, h)
    patch *= 1. + .497*np.sin(34*v + 23*h) + .351*np.sin(32*u - 11*h)
    # A second fan rises out of the lower tragus. Part it into shorter
    # locks which lie in front of the long, descending upper hair.
    from_base = smooth(-.02, .29, v)*smooth(.66, .169, u)*smooth(.282, .72, cup)
    from_base *= smooth(.465, .579, h)*smooth(.75, .624, h)
    from_base *= .083 + .062*np.sin(33*u + .884*side + 5*v)
    base = from_base > patch
    picked = toss[ids] > 1. - np.maximum(from_base, patch)
    base = base[picked]
    ids, j, offset, side, lock, u, v = (a[picked] for a in (ids, j, offset, side, lock, u, v))
    R = noise[:, ids]
    span = reach[j]*scale*np.clip(.876 + .176*R[0] - 1.21*abs(offset), .33, 1.19)
    span *= (.78+.35*lock)*smooth(.21, -.38, u)
    span *= 1. - .125*side*smooth(.857, 1.15, bands[j])
    # The descending lock stops higher on the dark ear.
    folded = (lift[j] < 0.) & (side < 0.)
    span *= 1. - .219*folded
    span *= 1. - .469*smooth(1.144, 1.434, bands[j])
    span[base] = scale*np.clip(.222+.046*R[0, base]-.127*u[base], .114, .371)
    free = np.maximum(.034, 1.449*scale - abs(p[ids, 0]))
    tip = np.maximum(0., span/free - .70)
    span -= free*(tip - .30*np.tanh(tip/.30))
    sheaf = np.sin(25*v+8*u+1.71*side)
    roll = .021*np.sin(13.*p[ids, 2] + side) - .91*offset + .022*sheaf
    roll -= .113*(u+.703)*smooth(.738, 1.046, bands[j])
    elevation = lift[j]+.069*R[2]
    elevation += .224*folded
    elevation[base] = .926 + .189*sheaf[base] + .121*R[2, base]
    depth = .341 + .073*R[1] + .119*v + .107*sheaf
    depth += .092*smooth(1.14, 1.366, bands[j])
    end = xyz(side*span, span*np.clip(depth, .239, .68), span*elevation + roll)
    arch = xyz(.014*side, -.016+.009*R[3], .045+.018*sheaf+.011*R[4])
    arch += .021*n[ids]
    # Let the tip continue backward to avoid hairpin loops in profile.
    high = smooth(1.08, 1.27, bands[j])
    arch[:, 1] = np.maximum((-.15 + .21*high)*end[:, 1], arch[:, 1])
    arch[:, 2] *= 1. - .722*high
    for i, t in enumerate((.17, .37, .59, .81, 1.), start=1):
        bow = np.sin(np.pi*t)
        pos[ids, i] = p[ids] + t*end + bow*arch
    color[ids] = np.clip(dye*(1.211+.148*R[7])[:, None], .28, .978)
    radius[ids] *= (1.83 + .956*lock + .338*(R[8] > .89))[:, None]


def _body_layer(p):
    """Fade the longer lay out before the head, forefeet and toe pads."""
    y, z = p[:, 1], p[:, 2]
    coat = smooth(-2.58, -1.91, y)*smooth(1.21, 2.74, z)
    coat *= 1.-smooth(7.51, 7.89, z)*smooth(2.42, 1.84, y)
    return np.maximum(coat, smooth(8.27, 10.1, y)*smooth(.83, 1.4, z))


def _lock(q, across):
    """Transverse offset and shared roll in a warped, neutral-space cell."""
    cells = np.floor(q+.5)
    a, b, c = cells.T
    wobble = xyz(np.sin(4.3*c + 2.7*b), np.sin(1.7*a - 4.7*c),
                 np.sin(5.3*b + 1.9*a))
    return dot(cells + .22*wobble - q, across), np.sin(2.5*a + 3.6*b - 4.8*c)


def strand(p, n, scale, rng, per_area, *, selection=False):
    """Layer short crimped down, longer cover hairs and sparse guards.

    Sideways bends have both spatial coherence (the comb) and strand-level
    variation. Locks converge just before the tip and split slightly again.
    """
    guide, length, slope, coverage, inner = comb(p, n, scale)
    draws = rng.random(len(p))
    visible = draws < coverage
    # The bridge has a separate random stream to keep every pre-existing
    # coat root stable, including all later chunks of the body and tail.
    bridge = visible & (abs(p[:, 0]) < .067*scale) & (p[:, 2] > 9.499-.754*scale)
    x, y = p[bridge, 0]/scale, (-p[bridge, 1]-2.115)/scale
    added = np.zeros(len(p), dtype=bool)
    added[bridge] = draws[bridge] >= 1.-.97*smooth(.77, 1.17, y)*smooth(.079, .021, 1.2*abs(x))
    added = added[visible]
    p, n, guide, length, slope, inner = (a[visible] for a in (p, n, guide, length, slope, inner))
    u = np.cross(n, guide)
    x, y, z = p.T
    R = np.empty((9, len(x)), dtype=np.float32)
    toss = np.empty(len(x), dtype=np.float32)
    count = np.count_nonzero(~added)
    R[:, ~added] = rng.standard_normal((9, count), dtype=np.float32)
    toss[~added] = rng.random(count, dtype=np.float32)
    if count < len(x):
        more = np.random.Generator(rng.bit_generator.jumped())
        R[:, added] = more.standard_normal((9, len(x)-count), dtype=np.float32)
        toss[added] = more.random(len(x)-count, dtype=np.float32)
    down = toss < .36
    guard = toss > .95
    open_coat = smooth(.104, .59, length)
    # Parting at the throat, swirls at the shoulders and finer ridges down
    # the bridge. Two frequencies per band avoid evenly spaced bundles.
    a = 4.2*x-2.4*y+3.1*z
    b = 2.3*x+4.56*y-.77*z
    c = -2.1*x+1.4*y+4.94*z
    combed = np.sin(a+.77*np.sin(c)) + .66*np.sin(b+np.sin(a))
    ripple = np.sin(2.52*a+np.sin(2.1*c)+b) * np.cos(1.6*b+1.2*np.sin(c))
    fine = smooth(7.98,9.06,z)*smooth(-.14,-1.2,y)
    wave = (.081+.026*fine)*combed+.088*ripple
    # Tangent-plane nearest lock attractor. World-space bundle fields are
    # continuous through UV seams and a change of vertex ordering.
    q = p / (.050+.105*open_coat[:, None])
    cell = np.floor(q+.5)
    jitter = xyz(np.sin(7.*cell[:, 2]+cell[:, 1]), np.sin(5.*cell[:, 0]-cell[:, 2]),
                 np.sin(3.*cell[:, 1]+cell[:, 0]))
    attraction = dot(cell+.25*jitter-q, u)
    sweep = wave + .136*R[0] + .14*down*R[1] + .056*guard*R[2]
    spread = .86 + .1*np.sin(c-.58*a) + .07*np.sin(2.72*b+np.sin(a))
    size = length * spread * np.clip(1.02+.172*R[2]-.48*down+.25*guard, .26, 1.82)
    steep = np.clip(slope + .09*R[3] + .12*down + .16*guard + .072*ripple, .085, 1.46)
    curl = (.078 + .07*down)*R[4]
    fringe = (.036+.022*down)*R[5]
    fall = (.063+.13*open_coat)*size
    # Keep the sparse inner tufts soft and aligned. Elsewhere vary the
    # convergence across the bridge with two smaller scales of clumping.
    ear = smooth(9.82, 10.25, z)*smooth(.36, .73, abs(x))*smooth(1., .51, abs(y+2.115))
    ear = np.maximum(ear, inner)
    sweep *= 1. - .54*ear
    curl *= 1. - .62*ear
    fringe *= 1. - .68*ear
    attraction *= 1. - .53*ear
    steep *= 1. - .115*ear
    size = mix(size, np.minimum(size, .405), ear)
    bridge = smooth(.43, .07, abs(x))*smooth(8.94, 9.26, z)*smooth(-2.25, -2.94, y)
    # Fine irregular locks disperse over the nasal bridge.
    ridges = np.sin(91*x + 7*z + 1.72*np.sin(66*y + 31*x) + .80*np.sin(17*z - 15*y))
    attraction = mix(attraction, .31*attraction + .039*ridges, bridge)
    sweep += .018*bridge*np.sin(63*x - 11*z + 1.228*ripple)
    # A depressed centre with brighter rim. Root radii at master density are
    # 0.025–0.058 mm. Keep draft tests legible at lower sampling densities.
    radius = np.clip(.00084*(1.+.14*R[6]-.20*down+.23*guard), .00043, .00129)
    radius *= np.clip((3900/per_area)**.39, .91, 2.4)
    plume = smooth(8.27, 10.1, p[:, 1])
    radius *= 1. + .27*plume
    radius *= 1. - .17*ear - .18*inner
    # Short fibres borrow the colour of a parent lock. Match the
    # bands at the visible section of the hair instead of smearing the
    # coat with the full root-to-tip length of the plume.
    sample = p + (.78*plume*size)[:, None]*guide
    rgb = pigment(sample, n, scale)
    warm = mix(np.array([.291, .186, .138], 'f4'), np.array([.795, .668, .558], 'f4'),
               smooth(-.72, 1.06, R[8]+.39*ripple)[:, None])
    rgb = mix(rgb, warm, inner[:, None])
    # Keep deep brown hairs among the light roots on a tabby mark and
    # just a few silver guard hairs in the darker ring.
    eumelanin = smooth(.70, .121, rgb[:, 1])
    # Intermixed silver edge hairs in the tabby areas, darker near the part.
    temple = (smooth(8.64,9.84,z)*smooth(-.62,-1.89,y)
              *smooth(1.54,1.14,abs(x))*(1.-inner))
    rgb *= (1. - .18*temple*eumelanin)[:,None]
    rgb = mix(rgb,np.asarray([.80,.71,.58],dtype='f4'),
              (smooth(1.20,1.68,R[8])*eumelanin*temple)[:, None])
    tick = np.clip(1. + (.188+.592*eumelanin+.105*fine)*R[7]-.045*down+.079*guard, .27, 1.82)
    rgb = np.clip(rgb*tick[:, None], .004, .98)
    # Tone down specular bloom on the dark tips. Maintain individual
    # longitudinal stripes even under a large backlight.
    rgb = np.power(rgb, 1.226 - .20*smooth(.23,.65,rgb[:,1])[:,None])
    rgb *= (1.-.16*plume)[:,None]
    belly, chest, elbow, rear, feet = body_locks(p, n)
    locks = np.maximum.reduce([belly, chest, elbow, rear])
    # Group the soft coat into uneven locks with a shared arc and parting.
    # The lock field follows skin coordinates through the entire strand.
    line = 14.6*z + 3.14*x + 2.69*y + .88*np.sin(4.16*y - 5.61*x)
    seam = np.sin(line) + .51*np.sin(.57*line + 3.59*x + .62*np.sin(5.8*z))
    q = p/.213 + xyz(.29*np.sin(b), .41*np.sin(c), .38*np.cos(a))
    offset = np.floor(q+.5)-q
    gather = dot(offset, u)
    attraction = mix(attraction, .84*gather, locks)
    sweep = sweep*(1. - .29*locks) + .126*seam*(chest+rear+elbow)
    curl *= 1.-.29*locks
    fringe *= 1.-.24*locks
    steep = np.maximum(.083*locks, steep + (.085*chest + .098*rear + .105*elbow)*seam)
    size *= 1.+(.082*chest + .069*rear + .061*elbow)*seam
    # Vary the angle and reach of each lock under the ribs. Keep the
    # longest guard hairs clear of the opening between the legs.
    grain = np.sin(9.13*y + 1.16*np.sin(4.78*x - 1.78*y) + 3.71*z)
    sweep += (.099*grain + .064*combed)*belly
    # Keep the sparse guard hairs and fill between them so the
    # underside does not appear as a row of straight spikes.
    size = mix(size, np.minimum(size, length*(1.089 + .030*grain)), belly)
    size = mix(size, np.minimum(size, length*(1.21+.043*seam)), chest)
    steep = mix(steep, slope+.51*(steep-slope), belly)
    steep = mix(steep, slope+.78*(steep-slope), chest)
    # Let the trailing leg feather over the hock without extending
    # its markings along the new guide.
    hind = smooth(7.43, 8.27, y)
    size *= 1. + hind*(.25*feet*smooth(.021, .135, z) + .18*rear)
    sweep *= 1.-.18*feet
    fall += size*(.086*belly + .063*chest + .047*rear + .23*hind*feet)
    radius *= 1.+.136*locks+.108*feet+.074*plume
    lay = (.185 - .074*grain + .153*smooth(3.95, 4.80, y)*smooth(.43, .86, abs(x)))*belly
    # Nest small groups of cover hairs in broader locks. Warp the
    # neutral coordinates to break up the spacing across the flanks.
    # Use the existing draw for the few guards that escape each lock.
    field = _body_layer(p)
    warp = xyz(np.sin(b+1.2*np.cos(c)), np.sin(c+.62*np.sin(a)), np.cos(a+.9*np.sin(b)))
    coarse, roll = _lock(p/.163 + .51*warp, u)
    wisps, twist = _lock(p/.057 + 1.21*warp + .74, u)
    free = smooth(.978, .999, toss)
    held = field*(1.-.64*free)*(1.-.71*down)
    # Limit lateral travel in sculpt units. The long skirt and short
    # back hairs can share the same lock without crossing at the tips.
    width = .113*coarse + .040*wisps
    strength = np.minimum(1., .245/np.maximum(size,.01))
    attraction = mix(attraction, 6.1*strength*width, held).astype('f4')
    sweep = mix(sweep, .092*combed + .110*roll + .084*twist + .078*R[0], held)
    curl = mix(curl, .034*roll + .014*twist + .026*R[4], held)
    fringe = mix(fringe, .014*twist + .006*R[5], held)
    curl += .053*chest*held*np.sin(6.7*x + 3.13*z + .73*combed)
    sweep += .13*chest*held*np.sin(6.3*z + 3.65*x - 2.1*y)
    # Overlap the upper throat with the bib. The longest layer rolls
    # back into the sternum while the back of the belly sweeps to the hip.
    upper = chest*smooth(6.18, 7.09, z)*smooth(7.89, 7.51, z)
    breast = chest*smooth(5.61, 6.25, z)*smooth(7.28, 6.46, z)
    steep += held*((.088*roll + .049*twist + .028*combed)*(1.-.45*plume) - .056*guard)
    steep += .191*upper + .044*breast
    steep = np.maximum(steep, .083*field)
    ratio = 1. + held*((.049*roll + .031*twist)*(1.-.45*plume) - .061*R[2] - .119*guard)
    ratio += field*(.059*down + .029*free + .022*plume) + .098*upper - .039*breast
    size *= ratio
    fall *= ratio
    lay -= belly*(.081 + .077*combed)
    # A few slightly stouter guard fibres emerge through each layer.
    radius *= 1. + field*(.052 + .135*guard - .064*down + .068*plume)
    # Long shafts bend toward gravity at the tip. Short down stays springy.
    bend = (.19*chest + .244*belly)*smooth(.15, 1., size)
    fold = .226*breast*smooth(-.28, -.78, n[:, 1])*smooth(.22, .65, size)
    positions = np.empty((len(x), 6, 3), np.float32)
    for i, t in enumerate([0., .17, .37, .59, .81, 1.]):
        arc = np.sin(np.pi*t)
        planar = t*(1. - .16*steep + .055*R[8]*t)
        # Initial lift keeps the root clear, then the hair bends under its
        # own weight. Nearby fibres softly converge at 70% of their length.
        planar *= 1.-lay-.066*rear
        out = steep*(t+.15*arc) + .035*t*(1.-t)*R[0]
        sideways = t*sweep + (.352+.16*fine)*attraction*t*(1.+.66*arc)
        sideways += curl*arc + fringe*np.sin(2*np.pi*t)
        axis = planar[:, None]*guide + out[:, None]*n + sideways[:, None]*u
        sag = t*bend
        drop = sag*np.linalg.norm(axis, axis=1)
        axis *= (1.-sag)[:, None]
        axis[:, 2] -= drop
        # The free ends roll round the breastbone towards the forelegs.
        axis[:, 1] += fold*t*t
        pos = p+size[:, None]*axis
        pos -= (.0018*(1.-t)**5) * n
        pos[:, 2] -= fall*t*t
        pos[:, 2] = np.maximum(.0015, pos[:, 2])
        positions[:, i] = pos
    diameters = radius[:, None] * np.array([.90, 1., .92, .78, .55, .046], dtype='f4')
    _furnish(p, n, scale, toss, R, positions, diameters, rgb)
    if selection:
        return positions, diameters, rgb, visible
    return positions, diameters, rgb


def finish(mesh, rgb, *, skin=None):
    """Soft, pigmented guard layer underneath the individual strands."""
    import bpy
    nt_mat = bpy.data.materials.new('Undercoat • directional nap')
    nt_mat.use_nodes = True
    nt = nt_mat.node_tree
    shader = nt.nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = .84
    shader.inputs['Specular IOR Level'].default_value = .17
    shader.inputs['Sheen Weight'].default_value = .083
    shader.inputs['Sheen Roughness'].default_value = .61
    attr = mesh.color_attributes.new(name='Undercoat', type='FLOAT_COLOR', domain='POINT')
    attr.data.foreach_set('color', np.column_stack((rgb, np.ones(len(rgb), 'f4'))).ravel())
    tint = nt.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = attr.name
    tint.location = (-405, 330)
    nt.links.new(tint.outputs['Color'], shader.inputs['Base Color'])
    if skin is not None:
        from ear_transport import attach
        attach(mesh, shader, skin)
    mesh.materials.clear()
    mesh.materials.append(nt_mat)


def hair_material():
    import bpy
    mat = bpy.data.materials.new('Hummer • guard hairs and down')
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.remove(tree.nodes['Principled BSDF'])
    shaft = tree.nodes.new('ShaderNodeBsdfHairPrincipled')
    shaft.location = (-95, 230)
    shaft.model = 'CHIANG'
    shaft.parametrization = 'COLOR'
    shaft.inputs['Radial Roughness'].default_value = .51
    shaft.inputs['IOR'].default_value = 1.43
    shaft.inputs['Random Roughness'].default_value = .145
    tint = tree.nodes.new('ShaderNodeAttribute')
    tint.attribute_name = 'Root dye'
    tint.location = (-925, 270)
    info = tree.nodes.new('ShaderNodeHairInfo')
    info.location = (-925, 15)
    # Keep scattered light around the roots. Narrow the longitudinal
    # lobe along the exposed tips to show the direction of the coat.
    rough = tree.nodes.new('ShaderNodeMapRange')
    rough.location = (-681, -244)
    rough.inputs['To Min'].default_value = .022
    rough.inputs['To Max'].default_value = -.196
    tree.links.new(info.outputs['Intercept'], rough.inputs['Value'])
    field = tree.nodes.new('ShaderNodeAttribute')
    field.location = (-925, -244)
    field.attribute_name = 'Outer lay'
    sheen = tree.nodes.new('ShaderNodeMath')
    sheen.operation = 'MULTIPLY_ADD'
    sheen.location = (-446, -230)
    sheen.inputs[2].default_value = .385
    tree.links.new(field.outputs['Fac'], sheen.inputs[0])
    tree.links.new(rough.outputs['Result'], sheen.inputs[1])
    tree.links.new(sheen.outputs[0], shaft.inputs['Roughness'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.location = (-679, 60)
    stops = ramp.color_ramp.elements
    stops[0].color = (.79, .77, .749, 1.)
    stops[1].color = (.958, .915, .866, 1.)
    stops.new(.544).color = (1., .997, .984, 1.)
    tone = tree.nodes.new('ShaderNodeMixRGB')
    tone.blend_type = 'MULTIPLY'
    tone.location = (-322, 242)
    tone.inputs[0].default_value = 1.
    tree.links.new(tint.outputs['Color'], tone.inputs[1])
    tree.links.new(info.outputs['Intercept'], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], tone.inputs[2])
    tree.links.new(tone.outputs[0], shaft.inputs['Color'])
    # Share a small fraction of the long coat's light with a wider,
    # diffuse lobe. Keep the same dye, including the root-to-tip ramp.
    layer = tree.nodes.new('ShaderNodeMath')
    layer.operation = 'MULTIPLY'
    layer.location = (-253, -260)
    layer.inputs[1].default_value = .183
    tree.links.new(field.outputs['Fac'], layer.inputs[0])
    soft = tree.nodes.new('ShaderNodeBsdfDiffuse')
    soft.location = (-59, -259)
    soft.inputs['Roughness'].default_value = .591
    tree.links.new(tone.outputs[0], soft.inputs['Color'])
    scatter = tree.nodes.new('ShaderNodeMixShader')
    scatter.location = (143, 233)
    tree.links.new(layer.outputs[0], scatter.inputs[0])
    tree.links.new(shaft.outputs[0], scatter.inputs[1])
    tree.links.new(soft.outputs[0], scatter.inputs[2])
    output = tree.nodes['Material Output']
    output.location = (353, 230)
    tree.links.new(scatter.outputs[0], output.inputs['Surface'])
    return mat


def apply(body, count, headscale=1.127, seed=941, bust=False, *, pose=None, use_atlas=False, guard=None,
          wash=None):
    """Create editable hair curves, using chunks to limit temporary memory."""
    import bpy
    mesh = body.data
    v, n, f = surface(mesh)
    if not use_atlas:
        finish(mesh, pigment(v, n, headscale), skin=ear_skin(v, n, headscale))
    rng = np.random.default_rng(seed)
    moving = pose is not None
    p, norm, area, *binding = scatter(v, n, f, count, rng, headscale, bust, bindings=moving)
    if moving:
        from assembly import rotations, follow
        tri, bary = binding
        rotations_at_vertex = rotations(v, f, pose)
    del v, n, f
    print(f'COAT sampling {len(p)} roots across {area:.1f} weighted units', flush=True)
    mat = hair_material()
    objects = []
    for start in range(0, count, 200000):
        ids = slice(start, start+200000)
        pos, radius, rgb, *kept = strand(p[ids], norm[ids], headscale, rng, count/area,
                                         selection=moving)
        if not len(pos):
            continue
        # Sample the outer coat once before posing. Carry its shading
        # weight through the same cull as the follicle and pigment.
        rest = pos[:, 0]
        layer = _body_layer(rest)
        layer *= .54 + .46*smooth(.82, -.47, rest[:, 1])*smooth(3.8, 5.1, rest[:, 2])
        if moving:
            chosen, = kept
            pos = follow(pos, p[ids][chosen], tri[ids][chosen], bary[ids][chosen],
                         pose, rotations_at_vertex)
            if guard is not None:
                surface_tri = pose[tri[ids][chosen]]
                roots = np.einsum("ni,nij->nj", bary[ids][chosen], surface_tri)
                keep = guard.fit(pos, radius, surface_tri, roots)
                pos, radius, rgb = pos[keep], radius[keep], rgb[keep]
                layer = layer[keep]
                if not len(pos):
                    continue
                if wash is not None:
                    wash.add(tri[ids][chosen][keep], pos, radius)
        hair = bpy.data.hair_curves.new(f'Coat • layer {len(objects)+1:02d}')
        hair.add_curves([pos.shape[1]]*len(pos))
        hair.position_data.foreach_set('vector', pos.ravel())
        width = hair.attributes.new(name='radius', type='FLOAT', domain='POINT')
        width.data.foreach_set('value', radius.astype('f4', copy=False).ravel())
        dye = hair.attributes.new(name='Root dye', type='FLOAT_COLOR', domain='CURVE')
        rgba = np.column_stack((rgb, np.ones(len(rgb), dtype='f4')))
        dye.data.foreach_set('color', rgba.astype('f4', copy=False).ravel())
        lay = hair.attributes.new(name='Outer lay', type='FLOAT', domain='CURVE')
        lay.data.foreach_set('value', layer.astype('f4', copy=False).ravel())
        hair.materials.append(mat)
        obj = bpy.data.objects.new(hair.name, hair)
        body.users_collection[0].objects.link(obj)
        objects.append(obj)
    return objects
