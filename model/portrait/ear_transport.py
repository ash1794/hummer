"""Layer the pinna surface response over a baked Blender body material.

Call apply(body.data, shader, scale) in fitted.coating after connecting
the tangent normal, with the body in its bind pose. The interpolated
attribute follows the skin as the fitted vertices are posed.
"""

import numpy as np

from pigment import ear_skin


def apply(mesh, shader, scale):
    """Add only the ear response, preserving the tangent map and surface data."""
    if not np.isfinite(scale) or scale <= 0:
        raise ValueError("Expected a positive head scale")
    points = np.empty((len(mesh.vertices), 3), dtype="f4")
    normals = np.empty_like(points)
    mesh.vertices.foreach_get("co", points.ravel())
    mesh.vertices.foreach_get("normal", normals.ravel())
    return attach(mesh, shader, ear_skin(points, normals, scale))


def attach(mesh, shader, fields):
    """Wire the same rest-space ear fields for an atlas or a vertex tint."""
    tree = shader.id_data
    sockets = shader.inputs
    rough = sockets["Roughness"]
    weight = sockets["Subsurface Weight"]
    normal = sockets["Normal"]
    # Only a single layer is valid. Reject a conflicting material rather
    # than silently overwriting an existing roughness map or subsurface lobe.
    if rough.is_linked or weight.is_linked or weight.default_value != 0.:
        raise ValueError("Expected constant roughness and no active subsurface layer")
    fields = np.ascontiguousarray(fields, dtype="f4")
    if fields.shape != (len(mesh.vertices), 3) or not np.isfinite(fields).all():
        raise ValueError("Expected finite pinna data for the complete bind mesh")
    if not np.any(fields[:, 0]):
        raise ValueError("No pinna surface found in bind coordinates")
    if rough.default_value != np.float32(.84):
        fields = fields.copy()
        fields[:, 2] = np.clip(fields[:, 2] - .84 + rough.default_value, 0., 1.)

    # Blender gives the new attribute a unique name even when another
    # layer is already named Pinna. Never reuse a user's existing layer.
    active = mesh.attributes.active_index
    layer = mesh.attributes.new(name="Pinna", type="FLOAT_VECTOR", domain="POINT")
    layer.data.foreach_set("vector", fields.ravel())
    if active >= 0:
        mesh.attributes.active_index = active
    source = tree.nodes.new("ShaderNodeAttribute")
    source.attribute_name = layer.name
    source.location = (-968, -524)
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    split.location = (-631, -516)
    tree.links.new(source.outputs["Vector"], split.inputs[0])
    relief = tree.nodes.new("ShaderNodeBump")
    relief.location = (-359, -356)
    relief.inputs["Distance"].default_value = .014
    if normal.is_linked:
        tree.links.new(normal.links[0].from_socket, relief.inputs["Normal"])
    tree.links.new(split.outputs["X"], relief.inputs["Strength"])
    tree.links.new(split.outputs["Y"], relief.inputs["Height"])
    tree.links.new(relief.outputs["Normal"], normal)
    tree.links.new(split.outputs["Z"], rough)
    tree.links.new(split.outputs["X"], weight)
    sockets["Subsurface Radius"].default_value = (1., .416, .274)
    sockets["Subsurface Scale"].default_value = .149
    return layer
