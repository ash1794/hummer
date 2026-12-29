"""Generate editable Blender hair from a measured, neutral body.

All surface sampling uses world-sized triangles, so topology density has no
effect on coat density. Direction and colour are evaluated before any posing.
"""

import numpy as np
from flow import body_locks, comb, mask, smooth, xyz, unit, mix, dot
from pigment import pigment, pinna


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


def _furnish(p, n, scale, inner, toss, noise, pos, radius, color):
    """Sparse, lightly bowed hairs growing across the ear from the inner fold."""
    ids = np.flatnonzero(inner > .45)
    if not len(ids):
        return
    x, y, z = p[ids].T
    side = np.sign(x)
    h = (z-9.499)/scale
    _, _, u, v = pinna(abs(x)/scale, (-y-2.115)/scale, h, side, n[ids])
    # The tufts emerge at different heights. Keep their ends inside the
    # opposite helix, and roll the lowest group over the cartilage.
    bands = np.array([.604, .751, .942, 1.061, 1.175, 1.31, 1.409], 'f4')
    lift = np.array([-.038, -.197, -.076, .029, .157, .207, .193], 'f4')
    reach = np.array([.414, .605, .675, .636, .561, .388, .264], 'f4')
    level = h - .074*(u+.71) + .017*side + .023*np.sin(8*v - 5*h)
    j = np.argmin(abs(level[:, None]-bands), axis=1)
    offset = level - bands[j]
    # Fine scattered underfur around the longer locks keeps the opening
    # visible. The tips come up short of the opposite rim at varying depths.
    lock = smooth(.058, .011, abs(offset))
    root = smooth(.04, -.57, u)*smooth(-.77, -.21, v)
    patch = root*(.083 + .774*lock)*smooth(.476, .637, h)*smooth(1.42, 1.293, h)
    patch *= .658 + .342*smooth(.779, 1.15, h)
    picked = toss[ids] > 1.-patch
    ids, j, offset, side, lock, u = (a[picked] for a in (ids, j, offset, side, lock, u))
    R = noise[:, ids]
    span = reach[j]*scale*np.clip(.78 + .214*R[0] - .92*abs(offset), .29, 1.25)
    span *= (.78+.22*lock)*smooth(.29, -.42, u)
    free = np.maximum(.034, 1.435*scale - abs(p[ids, 0]))
    tip = np.maximum(0., span/free - .70)
    span -= free*(tip - .30*np.tanh(tip/.30))
    roll = .019*np.sin(18.*p[ids, 2] + side) - .76*lock*offset
    end = xyz(side*span, span*(.266+.088*R[1]), span*(lift[j]+.099*R[2])+roll)
    arch = xyz(.016*side, -.009+.009*R[3], .034+.012*R[4])
    for i, t in enumerate((.17, .37, .59, .81, 1.), start=1):
        bow = np.sin(np.pi*t)
        pos[ids, i] = p[ids] + t*end + bow*(.023*n[ids]+arch)
    tint = np.array([.788, .681, .566], 'f4')
    color[ids] = np.clip(tint*(.942+.21*R[7])[:, None], .21, .93)
    radius[ids] *= (1.35 + .31*lock)[:, None]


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
    ridges = np.sin(113*x + 7*z + 1.17*np.sin(24*y + 31*x))
    attraction += bridge*(.128*ridges + .085*np.sin(156*x - 16*y + 9*z))
    sweep += .043*bridge*np.sin(63*x - 11*z + .41*ripple)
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
    steep = np.maximum(.083*locks, steep + (.067*chest + .098*rear + .105*elbow)*seam)
    size *= 1.+(.059*chest + .069*rear + .061*elbow)*seam
    # Longer down falls from beneath the abdomen. Cap guard outliers so
    # isolated strands do not trail across the leg opening.
    size = mix(size, np.minimum(size, length*1.16), belly)
    size = mix(size, np.minimum(size, length*1.18), chest)
    steep = mix(steep, slope+.55*(steep-slope), belly)
    # Let the trailing leg feather over the hock without extending
    # its markings along the new guide.
    hind = smooth(7.43, 8.27, y)
    size *= 1. + hind*(.25*feet*smooth(.021, .135, z) + .18*rear)
    sweep *= 1.-.18*feet
    fall += size*(.10*belly + .045*chest + .047*rear + .23*hind*feet)
    radius *= 1.+.111*locks+.108*feet+.059*plume
    positions = np.empty((len(x), 6, 3), np.float32)
    for i, t in enumerate([0., .17, .37, .59, .81, 1.]):
        arc = np.sin(np.pi*t)
        planar = t*(1. - .16*steep + .055*R[8]*t)
        # Initial lift keeps the root clear, then the hair bends under its
        # own weight. Nearby fibres softly converge at 70% of their length.
        planar *= 1.-.39*belly-.066*rear
        out = steep*(t+.15*arc) + .035*t*(1.-t)*R[0]
        sideways = t*sweep + (.352+.16*fine)*attraction*t*(1.+.66*arc)
        sideways += curl*arc + fringe*np.sin(2*np.pi*t)
        pos = p+size[:, None]*(planar[:, None]*guide+out[:, None]*n+sideways[:, None]*u)
        pos -= (.0018*(1.-t)**5) * n
        pos[:, 2] -= fall*t*t
        pos[:, 2] = np.maximum(.0015, pos[:, 2])
        positions[:, i] = pos
    diameters = radius[:, None] * np.array([.90, 1., .92, .78, .55, .046], dtype='f4')
    _furnish(p, n, scale, inner, toss, R, positions, diameters, rgb)
    if selection:
        return positions, diameters, rgb, visible
    return positions, diameters, rgb


def finish(mesh, rgb):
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
    shaft.inputs['Roughness'].default_value = .385
    shaft.inputs['Radial Roughness'].default_value = .51
    shaft.inputs['IOR'].default_value = 1.43
    shaft.inputs['Random Roughness'].default_value = .145
    tint = tree.nodes.new('ShaderNodeAttribute')
    tint.attribute_name = 'Root dye'
    tint.location = (-925, 270)
    info = tree.nodes.new('ShaderNodeHairInfo')
    info.location = (-925, 15)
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
    tree.links.new(shaft.outputs[0], tree.nodes['Material Output'].inputs['Surface'])
    return mat


def apply(body, count, headscale=1.127, seed=941, bust=False, *, pose=None, use_atlas=False, guard=None):
    """Create editable hair curves, using chunks to limit temporary memory."""
    import bpy
    mesh = body.data
    v, n, f = surface(mesh)
    if not use_atlas:
        finish(mesh, pigment(v, n, headscale))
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
        if moving:
            chosen, = kept
            pos = follow(pos, p[ids][chosen], tri[ids][chosen], bary[ids][chosen],
                         pose, rotations_at_vertex)
            if guard is not None:
                surface_tri = pose[tri[ids][chosen]]
                roots = np.einsum("ni,nij->nj", bary[ids][chosen], surface_tri)
                keep = guard.fit(pos, radius, surface_tri, roots)
                pos, radius, rgb = pos[keep], radius[keep], rgb[keep]
                if not len(pos):
                    continue
        hair = bpy.data.hair_curves.new(f'Coat • layer {len(objects)+1:02d}')
        hair.add_curves([pos.shape[1]]*len(pos))
        hair.position_data.foreach_set('vector', pos.ravel())
        width = hair.attributes.new(name='radius', type='FLOAT', domain='POINT')
        width.data.foreach_set('value', radius.astype('f4', copy=False).ravel())
        dye = hair.attributes.new(name='Root dye', type='FLOAT_COLOR', domain='CURVE')
        rgba = np.column_stack((rgb, np.ones(len(rgb), dtype='f4')))
        dye.data.foreach_set('color', rgba.astype('f4', copy=False).ravel())
        hair.materials.append(mat)
        obj = bpy.data.objects.new(hair.name, hair)
        body.users_collection[0].objects.link(obj)
        objects.append(obj)
    return objects
