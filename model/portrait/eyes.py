"""Hummer's eyes, wet lid margins and nasal leather for the neutral Cycles portrait.

All measurements are in the unscaled orbital frame of model/form. The outer
surface is the removable globe itself. Its curved interface refracts the real
geometry of the iris, so the limbus foreshortens and glints move with the light.
"""
import bpy
import numpy as np
from mathutils import Vector


_HEAD = np.array((0., -2.115, 9.499))
_RADIUS = .391


def _smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0., 1.)
    return t * t * (3. - 2. * t)


def _mix(a, b, mask):
    t = np.asarray(mask)[..., None]
    return (1. - t) * a + t * b


def _points(obj, scale):
    p = np.empty((len(obj.data.vertices), 3), 'f')
    obj.data.vertices.foreach_get('co', p.ravel())
    return (p - _HEAD) / scale


def _colour(mesh, rgb):
    name = 'Pigment'
    layer = mesh.color_attributes.get(name)
    if layer is None:
        layer = mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    rgba = np.ones((len(mesh.vertices), 4), 'f')
    rgba[:, :3] = rgb.reshape(-1, 3)
    layer.data.foreach_set('color', rgba.ravel())


def _assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def _rings(eye, part, p, rgb, mat, scale, *, reverse=False, closed=False):
    """Join adjacent rows with quads, wrapping the circumferential seam."""
    nr, na = p.shape[:2]
    a = np.arange((nr - 1) * na).reshape(-1, na)
    b = np.roll(a, -1, axis=1)
    f = np.stack([a, a + na, b + na, b], axis=-1).reshape(-1, 4)
    if reverse:
        f = f[:, ::-1]
    me = bpy.data.meshes.new(part)
    me.vertices.add(nr * na)
    me.vertices.foreach_set('co', (_HEAD + p * scale).astype('f').ravel())
    indices = f.astype('i').ravel()
    starts = np.arange(0, f.size, 4, dtype='i')
    if closed:
        # Seal the dark recess and back of the insert without pinched poles.
        starts = np.append(starts, np.array([f.size, f.size + na], dtype='i'))
        cap = np.arange(na, dtype='i')
        indices = np.concatenate((indices, cap, nr * na - 1 - cap))
    me.loops.add(len(indices))
    me.loops.foreach_set('vertex_index', indices)
    me.polygons.add(len(starts))
    me.polygons.foreach_set('loop_start', starts)
    me.polygons.foreach_set('use_smooth', np.ones(len(starts), dtype=bool))
    me.update(calc_edges=True)
    obj = bpy.data.objects.new(part + (' L' if p[..., 0].mean() > 0 else ' R'), me)
    eye.users_collection[0].objects.link(obj)
    _colour(me, rgb)
    _assign(obj, mat)


def _tissue(name, roughness, specular):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    shader = nt.nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Specular IOR Level'].default_value = specular
    tint = nt.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'Pigment'
    tint.location = (-590, 320)
    nt.links.new(tint.outputs['Color'], shader.inputs['Base Color'])
    return mat, shader


def _cornea():
    mat = bpy.data.materials.new('Eyes • cornea and aqueous humour')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    glass = nt.nodes.new('ShaderNodeBsdfGlass')
    glass.inputs['IOR'].default_value = 1.336
    glass.inputs['Roughness'].default_value = .044
    glass.location = (-370, 150)
    # The camera sees refraction. Let light reach the stroma directly
    # without requiring a solved caustic inside this small convex shell.
    clear = nt.nodes.new('ShaderNodeBsdfTransparent')
    clear.location = (-370, -90)
    path = nt.nodes.new('ShaderNodeLightPath')
    path.location = (-615, 400)
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.location = (10, 250)
    nt.links.new(path.outputs['Is Shadow Ray'], mix.inputs[0])
    nt.links.new(glass.outputs[0], mix.inputs[1])
    nt.links.new(clear.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return mat


def _axis(side):
    # Small shared turn toward positive X, independent of camera position.
    axis = np.array((side * .250 + .067, -.967, -.016))
    return axis / np.linalg.norm(axis)


def _globe(eye, scale, centre, axis, material):
    unit = _points(eye, scale) - centre
    unit /= np.linalg.norm(unit, axis=1)[:, None]
    # Polish away the clay pupil and roll the small corneal dome into
    # the sclera before reaching the outer canthus.
    lateral = np.array((-axis[1], axis[0], 0.))
    dome = axis + .171 * np.sign(centre[0]) * lateral
    dome /= np.linalg.norm(dome)
    cosine = np.sum(unit * dome, axis=1)
    rise = .031 * np.exp((cosine - 1.) / (.235 ** 2))
    p = centre + (_RADIUS + rise[:, None]) * unit
    eye.data.vertices.foreach_set('co', (_HEAD + p * scale).astype('f').ravel())
    eye.data.update()
    _assign(eye, material)


def _periodic(rng, a, divisions):
    """Interpolated pigment variation seamless across the angular origin."""
    table = rng.standard_normal(divisions)
    x = a * (divisions / (2. * np.pi))
    i = np.floor(x).astype(int)
    t = _smooth(0., 1., x - i)
    return table[i % divisions] * (1. - t) + table[(i + 1) % divisions] * t


def _iris(eye, scale, centre, axis, material, rng):
    lat = np.array((-axis[1], axis[0], 0.))
    lat /= np.linalg.norm(lat)
    up = np.cross(axis, lat)
    a = np.linspace(0., 2. * np.pi, 768, endpoint=False)[None, :]
    c, s = np.cos(a), np.sin(a)
    # The front face of the stroma runs from an elliptical, slightly
    # scalloped pupil margin to the circular ciliary region.
    aperture = ((np.abs(c) / .108) ** 1.85 + (np.abs(s) / .127) ** 1.85) ** (-1 / 1.85)
    aperture += .00045 * _periodic(rng, a, 70)
    band = np.linspace(0., 1., 128)[:, None]
    radius = aperture + band * (.235 - aperture)
    warp = .042 * _periodic(rng, a, 11) * band + .008 * np.sin(37 * a + 4 * band)
    bundle = _periodic(rng, a + warp, 83)
    fibre = _periodic(rng, a - .65 * warp, 271)
    fine = _periodic(rng, a + .32 * warp, 402)
    mottling = _periodic(rng, a + .4 * warp, 26)
    collarette = .20 + .056 * _periodic(rng, a, 37) + .033 * fibre
    flecks = np.exp(-((band - collarette) / .070) ** 2)
    limbus = _smooth(.156, .203, radius + .0021 * bundle)
    pigment = _mix((.041, .055, .046), (.059, .075, .053), _smooth(.03, .65, band))
    pigment = _mix(pigment, (.099, .083, .049), .34 * flecks)
    variation = .15 * bundle + .18 * fibre + .12 * fine + .13 * mottling
    pigment *= np.clip(1. + variation, .14, 2.)[..., None]
    pigment = _mix((.004, .007, .005), pigment, _smooth(.0, .064, band))
    pigment = _mix(pigment, (.007, .007, .006), limbus)
    pigment *= (.200 + .402 * _smooth(.112, -.063, radius * s))[..., None]
    # Tiny trabecular gaps and shorter branching fibres break up the
    # spokes, particularly where the collarette crosses the iris.
    gaps = _periodic(rng, a + .037 * np.sin(19. * band + 4. * a), 193)
    pits = _smooth(1.15, 2.4, gaps + .4 * fine) * _smooth(.55, .16, band)
    pigment *= (1. + .112 * gaps - .51 * pits)[..., None]
    # Inset the pupil behind the free edge. Broad undulations carry the
    # radial bundles into the thinner, folded tissue at the collarette.
    depth = .337 - .82 * radius ** 2
    depth += .004 * flecks + .0013 * bundle + .0004 * fibre
    depth -= .003 * pits + .009 * _smooth(.035, .0, band)
    # Return behind the lens to occlude the socket from oblique angles.
    back = np.array([(.291, .240), (.346, .146), (.377, .038), (.366, -.095),
                     (.314, -.192), (.211, -.292), (.070, -.344)])
    rings = np.ones_like(a)
    radius = np.vstack((.30 * aperture, .97 * aperture, aperture, radius,
                        back[:, :1] * rings))
    depth = np.vstack((.217 * rings, depth[0] - .027, depth[0] - .012, depth,
                       back[:, 1:] * rings))
    pupil = np.full((3, a.size, 3), (.0018, .0026, .0045))
    pigment = np.vstack((pupil, pigment, np.repeat(pigment[-1:], len(back), axis=0)))
    points = (centre + (radius * c)[..., None] * lat + (radius * s)[..., None] * up
              + depth[..., None] * axis)
    _rings(eye, 'Iris', points, pigment, material, scale, closed=True)


def _nose(body, nose, scale):
    points = _points(nose, scale)
    x, y, z = points.T
    x = np.abs(x) / 1.073
    z = z + .021
    inset = y - y.min()
    # Turn over the pale bridge into a deeper rose septum. Follow the
    # alar recess in three dimensions, leaving the curled lower lip pink.
    pad = _smooth(-.483, -.615, z)
    rgb = _mix((.636, .217, .248), (.412, .081, .116), pad)
    septum = np.exp(-(x / .083) ** 2) * _smooth(-.575, -.724, z)
    rgb = _mix(rgb, (.153, .023, .048), septum)
    arch = -.590 + .205 * (x - .122) - 1.34 * (x - .127) ** 2
    opening = np.exp(-((z - arch) / (.023 - .011 * _smooth(.137, .183, x))) ** 4)
    rim = _smooth(.066, .096, x) * _smooth(.198, .173, x)
    recess = _smooth(.032, .092, inset - .61 * (x - .106))
    rgb = _mix(rgb, (.042, .009, .016), np.minimum(1., 1.36 * opening * rim * recess))
    rgb *= (1. - .25 * np.exp(-(x / .006) ** 2) * _smooth(-.553, -.641, z))[:, None]
    # The change to white skin follows the sculpted nose seat, including
    # the shallow centre of the bridge. Keep the alar slits clear.
    bridge = np.flatnonzero((z > -.579) & (inset < .266))
    separation = np.empty(len(bridge))
    for i, index in enumerate(bridge):
        p = _HEAD + scale * points[index]
        hit, skin, _, _ = body.ray_cast((p[0], -4.8, p[2]), (0, 1, 0))
        separation[i] = (skin.y - p[1]) / scale if hit else .10
    edge = _smooth(.082, 0., separation) * _smooth(-.551, -.456, z[bridge])
    rgb[bridge] = _mix(rgb[bridge], (.717, .487, .462), .85 * edge)
    _colour(nose.data, rgb)
    mat, shader = _tissue('Nose • rose leather', .384, .35)
    shader.inputs['Subsurface Weight'].default_value = .155
    shader.inputs['Subsurface Scale'].default_value = .012 * scale
    leather_detail(mat, shader, scale)
    _assign(nose, mat)


def leather_detail(mat, shader, scale):
    """Fine keratin cells on both the original and fitted leather."""
    nt = mat.node_tree
    p = nt.nodes.new('ShaderNodeTexCoord')
    p.location = (-1260, 0)
    cells = nt.nodes.new('ShaderNodeTexVoronoi')
    cells.feature = 'DISTANCE_TO_EDGE'
    cells.location = (-1010, 40)
    cells.inputs['Scale'].default_value = 42. / scale
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.location = (-1010, -330)
    noise.inputs['Scale'].default_value = 105. / scale
    noise.inputs['Detail'].default_value = 3.
    nt.links.new(p.outputs['Object'], cells.inputs['Vector'])
    nt.links.new(p.outputs['Object'], noise.inputs['Vector'])
    rise = nt.nodes.new('ShaderNodeMath')
    rise.operation = 'MULTIPLY_ADD'
    rise.location = (-718, 0)
    rise.inputs[1].default_value = .61
    nt.links.new(cells.outputs['Distance'], rise.inputs[0])
    nt.links.new(noise.outputs['Fac'], rise.inputs[2])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.location = (-480, 0)
    bump.inputs['Strength'].default_value = .76
    bump.inputs['Distance'].default_value = .009 * scale
    nt.links.new(rise.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], shader.inputs['Normal'])


def _contour(body, scale, side, a):
    """Trace the actual aperture from the front of the neutral head.

    Start with rays in the upper and lower lid planes, locate the rolled
    edge by bisection and sample the outer skin just beyond the crest.
    The trace deliberately skips the back of the socket.
    """
    origin = np.array((.497, -.017 + .006 * side))
    ca, sa = np.cos(a), np.sin(a)
    rays = np.stack((.235 * ca, .126 * sa + (.074 + .006 * side) * ca), axis=-1)

    def depth(x, z):
        source = Vector(_HEAD + scale * np.array((side * x, -1.54, z)))
        # A fixed depth can see the far wall through a narrow socket.
        # Stop each ray at the local globe with a short overlap to catch
        # the rolled edge. Keep the outer limit at the lateral canthus.
        front = .687 + np.sqrt(max(0., _RADIUS**2 - (x-.402)**2 - (z-.004)**2))
        reach = 1.54 - max(.836, front - .030)
        hit, pos, _, _ = body.ray_cast(source, (0, 1, 0), distance=reach * scale)
        return (_HEAD[1] - pos.y) / scale if hit else 0.

    def filter_loop(v):
        return .5 * v + .25 * (np.roll(v, -1) + np.roll(v, 1))

    ratios = []
    for v in rays:
        lo, hi = .54, .72
        # First contact can be a narrow ledge, especially at the temple.
        while hi < 1.4 and not depth(*(origin + v * hi)):
            lo, hi = hi, hi + .022
        for _ in range(12):
            mid = .5 * (lo + hi)
            if depth(*(origin + v * mid)):
                hi = mid
            else:
                lo = mid
        ratios.append(hi)
    edge = filter_loop(filter_loop(np.array(ratios)))
    rim = origin + (edge[:, None] + .010 / .171) * rays
    front = filter_loop(np.array([depth(*p) for p in rim]))
    # Checking the range alone misses a rear-wall hit at the inner canthus.
    # Measure the axial offset against the globe at the actual contact radius.
    vx, vz = (origin + edge[:, None] * rays).T
    globe = .687 + np.sqrt(np.maximum(0., _RADIUS**2 - (vx-.402)**2 - (vz-.004)**2))
    if front.min() <= .82 or np.max(np.abs(front-globe)) > .070:
        raise ValueError('Lid contour does not match the neutral head and scale')
    return origin, rays, edge, front


def _lid(body, eye, scale, side, material):
    a = np.linspace(0., 2. * np.pi, 432, endpoint=False)
    origin, rays, edge, front = _contour(body, scale, side, a)
    # The lacrimal lake broadens under the nasal corner and tapers into
    # the lower lid. The inner rows disappear underneath the cornea.
    inner = np.exp(-((a - 3.52) / .32) ** 2)
    lower = _smooth(.1, -.55, np.sin(a))
    inward = .005 + .001 * lower + .011 * inner
    u = np.array([-.009, -.007, -.005, -.003, -.001, .001, .003, .005,
                  .007, .009, .011, .013, .015])[:, None]
    shift = u - _smooth(.009, -.006, u) * (inward - .007)
    px, pz = np.moveaxis(origin + (edge + shift / .171)[..., None] * rays, 2, 0)
    reached = .687 + np.sqrt(np.maximum(.001, _RADIUS ** 2 - (px - .402) ** 2 - (pz - .004) ** 2))
    reach = np.array([-.32, .00, .16, .32, .46, .62, .77, .89, .966, 1., .98, .91, .75])[:, None]
    d = reached + (front - reached) * reach
    d += np.array([-.004, .000, .0024, .0028, .0026, .003, .0035, .0043,
                   .0042, .0036, .0023, -.0004, -.003])[:, None]
    d += .0031 * inner * np.exp(-((u + .002) / .004) ** 2)
    black = _mix((.007, .005, .006), (.020, .010, .011), lower * .6)
    pink = _mix((.016, .008, .009), (.044, .017, .016), _smooth(.005, -.005, u))
    pigment = _mix(black, pink, inner)
    pigment *= (.71 + .29 * _smooth(-.008, .002, u))[..., None]
    p = np.stack([side * px, -d, pz], axis=-1)
    _rings(eye, 'Waterline', p, pigment, material, scale, reverse=side < 0)


def apply(body, nose, eyes, headscale=1.127, seed=941):
    """Finish one neutral form study with identity transforms in Cycles.

    Pass the body, separate nasal leather and both untouched removable eye
    objects. The body is read only. The new anatomy joins the eye collection.
    """
    cornea = _cornea()
    iris, _ = _tissue('Eyes • olive stroma', .77, .0)
    margin, tissue = _tissue('Eyes • wet palpebral margin', .273, .217)
    tissue.inputs['Coat Weight'].default_value = .34
    tissue.inputs['Coat Roughness'].default_value = .094
    tissue.inputs['Coat IOR'].default_value = 1.34
    for eye in tuple(eyes):
        side = 1 if eye.data.vertices[0].co.x > 0 else -1
        centre = np.array((.402 * side, -.687, .004))
        axis = _axis(side)
        _globe(eye, headscale, centre, axis, cornea)
        _iris(eye, headscale, centre, axis, iris, np.random.default_rng(seed + (side > 0)))
        _lid(body, eye, headscale, side, margin)
    _nose(body, nose, headscale)
