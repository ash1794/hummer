"""Editable vibrissae on the relaxed portrait sculpt. Forward is negative Y."""

from random import Random

HEAD = (0, -2.115, 9.499)

# Head-space X,Z of each follicle on the three ridges of one pad, followed by
# two cubic handles and the tip relative to the skin, then the root radius.
# The outer whiskers reach back past the cheek. The short inner ones curl down
# at the mouth, with the odd immature shaft between full-length whiskers.
_PAD = (
    (.201, -.677, (.06, -.07, -.01), (.13, -.09, -.04), (.15, -.08, -.13), .0021),
    (.272, -.644, (.18, -.145, -.02), (.52, -.10, -.04), (.55,  .02, -.35), .0031),
    (.343, -.606, (.39, -.05,  .11), (.89,  .08,  .18), (1.18, .34, -.46), .0038),
    (.413, -.565, (.62,  .07,  .13), (1.39, .39,  .19), (1.80, .82, -.47), .0045),
    (.481, -.522, (.57,  .16,  .05), (1.50, .62,  .06), (1.89, 1.13, -.56), .0041),

    (.219, -.741, (.09, -.08, -.02), (.19, -.12, -.11), (.23, -.14, -.30), .0024),
    (.290, -.709, (.18, -.128, -.01), (.65, -.04, -.10), (.74,  .09, -.51), .0034),
    (.361, -.671, (.32, -.06,  .01), (.85,  .05, -.08), (1.02, .25, -.54), .0035),
    (.430, -.628, (.46,  .02,  .02), (1.10, .23, -.02), (1.46, .67, -.56), .0040),
    (.497, -.584, (.58,  .11,  .06), (1.36, .55,  .00), (1.64, 1.01, -.60), .0042),

    (.237, -.802, (.04, -.05, -.04), (.06, -.07, -.09), (.05, -.06, -.17), .0021),
    (.308, -.771, (.11, -.09, -.03), (.24, -.12, -.22), (.28, -.08, -.44), .0024),
    (.378, -.734, (.20, -.05, -.01), (.43, -.01, -.12), (.51,  .21, -.38), .0028),
    (.447, -.691, (.31, -.05, -.05), (.74,  .05, -.21), (.84,  .40, -.64), .0037),
    (.513, -.646, (.39,  .04, -.01), (.97,  .34, -.09), (1.18, .76, -.54), .0035),
)

_BROW = (
    (.356, .297, (.03, -.05, .13), (.10, -.08, .30), (.17, -.05, .38), .0014),
    (.393, .335, (.08, -.11, .24), (.28, -.16, .41), (.51, -.10, .48), .0018),
    (.442, .317, (.12, -.08, .18), (.36, -.13, .36), (.62, -.04, .36), .0017),
    (.482, .293, (.11, -.06, .15), (.26, -.07, .22), (.42,  .02, .24), .0013),
)


def face_guides(side, rand, *, profile=12):
    """Yield follicle, three handles and radius for a pad, then its brow."""
    if profile not in (6, 7, 8, 9, 10, 11, 12, 13, 14):
        raise ValueError("Unknown whisker profile")
    for index, (x, z, first, second, tip, radius) in enumerate(_PAD + _BROW):
        if profile < 9:
            if index == 1:
                first = (.19, -.10, -.01)
            elif index == 6:
                first = (.20, -.08, -.01)
        # Vary the sweep coherently along each shaft to keep highlights smooth.
        span = side * rand(.91, 1.06)
        depth = rand(.85, 1.15)
        fall = rand(-.075, .065)
        handles = [(span*dx, depth*dy, dz + fall*dx) for dx, dy, dz in (first, second, tip)]
        # Separate the middle arcs of the two short left whiskers on the
        # narrower pad. Keep their follicles and endpoints in place.
        if profile >= 9 and side > 0 and index in (1, 6):
            offset = -.007 if index == 1 else .007
            handles[:2] = [(a, b+offset, c) for a, b, c in handles[:2]]
        # Leave room between the neighbouring shafts when the deeper
        # cheek folds. Keep both first tangents and tips unchanged.
        if profile in (12, 13, 14) and side > 0 and index in (6, 7):
            a, b, c = handles[1]
            handles[1] = (a, b + (-.014 if index == 6 else .022), c)
        # The 13 muzzle moves the right upper tip across its neighbour
        # during a wipe. Bow the lower shaft forward without moving its tip.
        if profile in (13, 14) and side < 0 and index == 6:
            a, b, c = handles[1]
            handles[1] = (a, b - .020, c)
        yield (side*x, z), handles, radius * rand(.92, 1.08)


def ear_guides(side, rand, *, profile=12):
    """Yield the offset from a pinna apex and handles in units of hair height."""
    if profile not in (6, 7, 8, 9, 10, 11, 12, 13, 14):
        raise ValueError("Unknown whisker profile")
    heights = (.011, .028) if profile >= 9 else (.022, .053)
    radii = (.00030, .00057) if profile >= 9 else (.00040, .00076)
    for _ in range(13):
        offset = (rand(-.032, .032), rand(-.016, .016))
        height = rand(*heights)
        lean = side * rand(.07, .94)
        sweep = rand(-.35, .33)
        handles = [(.15*lean, .24*sweep, .37), (.60*lean, .64*sweep, .72), (lean, sweep, 1)]
        yield offset, handles, height, rand(*radii)


def _material():
    import bpy

    material = bpy.data.materials.new("Whiskers • warm ivory")
    material.use_nodes = True
    material.diffuse_color = (.88, .83, .75, 1)
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    nodes.clear()
    info = nodes.new('ShaderNodeHairInfo')
    info.location = (-670, 0)
    color = nodes.new('ShaderNodeValToRGB')
    color.location = (-460, 0)
    root, shaft = color.color_ramp.elements
    root.color = (.46, .37, .29, 1)
    shaft.position = .085
    shaft.color = (.945, .911, .85, 1)
    hair = nodes.new('ShaderNodeBsdfHairPrincipled')
    hair.location = (-130, 0)
    hair.parametrization = 'COLOR'
    hair.inputs['Roughness'].default_value = .39
    hair.inputs['Radial Roughness'].default_value = .42
    hair.inputs['Random Roughness'].default_value = .09
    output = nodes.new('ShaderNodeOutputMaterial')
    output.location = (180, 0)
    link(info.outputs['Intercept'], color.inputs[0])
    link(color.outputs[0], hair.inputs['Color'])
    link(hair.outputs[0], output.inputs['Surface'])
    return material


def apply(body, headscale=1.127, seed=941, *, profile=None):
    """Return one native hair object anchored to the unposed, world-space body."""
    import bpy
    from mathutils import Vector

    head = Vector(HEAD)
    if profile is None:
        # Preserve the previous studio bind on the shallower pads. The
        # first follicle is at Y −1.585 on 12 and −1.658 on 13.
        x, z = _PAD[0][:2]
        hit, point, _, _ = body.ray_cast(head + headscale * Vector((x, -3, z)), (0, 1, 0))
        profile = 13 if hit and point.y < head.y - 1.622 * headscale else 12
    rand = Random(seed).uniform
    lengths, positions, radii = [], [], []

    def strand(origin, direction, a, b, c, radius, steps):
        hit, skin, normal, _ = body.ray_cast(head + headscale * origin, direction)
        # Preserve the downstream shaft while lifting the first control in
        # the local tangent frame. Re-evaluate on each new whisker pad.
        if profile >= 9 and hit and normal.dot(a.normalized()) < .31:
            d = normal.dot(a)
            offset = max(0., .39 * (a-normal*d).length - d)
            a = a + offset * normal
            b = b + (.29 * offset) * normal
        if not hit or normal.dot(a.normalized()) < .18:
            raise ValueError(f"Missing or grazing whisker root at {origin}")
        # Extend the first tangent just under the surface so the base remains
        # buried after curve interpolation, without a kink at the skin.
        start = -2.5 * radius / (3 * a.dot(normal))
        lengths.append(steps + 1)
        for i in range(steps + 1):
            t = start + (1 - start) * i / steps
            u = 1 - t
            delta = 3*u*u*t*a + 3*u*t*t*b + t**3*c
            positions.extend(skin + headscale * delta)
            radii.append(headscale * radius * (.025 + .975*(1 - max(0, t)**1.48)))

    for side in (-1, 1):
        for (x, z), handles, radius in face_guides(side, rand, profile=profile):
            strand(Vector((x, -3, z)), (0, 1, 0), *map(Vector, handles), radius, 24)

        # Cast from above onto the outside of each asymmetric ear. A frontal
        # ray here could accidentally attach to the underside of the rim.
        above = head + headscale * Vector((side * 1.36, -.06, 3))
        hit, apex, _, _ = body.closest_point_on_mesh(above)
        if not hit:
            raise ValueError("Missing ear")
        apex = (apex - head) / headscale
        for (dx, dy), handles, height, radius in ear_guides(side, rand, profile=profile):
            origin = Vector((apex.x + dx, apex.y + dy, 2))
            strand(origin, (0, 0, -1), *(height * Vector(h) for h in handles), radius, 6)

    curves = bpy.data.hair_curves.new("Whiskers • pads, brows and ear tips")
    curves.add_curves(lengths)
    curves.position_data.foreach_set('vector', positions)
    width = curves.attributes.new(name='radius', type='FLOAT', domain='POINT')
    width.data.foreach_set('value', radii)
    curves.materials.append(_material())
    obj = bpy.data.objects.new(curves.name, curves)
    body.users_collection[0].objects.link(obj)
    return obj
