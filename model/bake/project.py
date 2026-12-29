"""Transfer smooth normals from the dense body in the saved Blender tangent frame."""

from hashlib import sha256

import numpy as np
from audit import check_seams, cross2, dot, stats, unit
from raster import dilate, png, samples
from scipy.sparse import csr_matrix


def frame(normals, tangents, bary):
    def interp(a):
        return np.einsum("ij,ijk->ik", bary, a)

    normal = unit(interp(normals))
    raw = interp(tangents[:, :, :3])
    tangent = unit(raw - dot(normal, raw)[:, None] * normal)
    bitangent = tangents[:, 0, 3:] * np.cross(normal, tangent)
    return np.stack((tangent, bitangent, normal), axis=1)


def encode(source, basis):
    local = unit(np.einsum("ij,ikj->ik", source, basis))
    return np.rint((np.clip(local, -1.0, 1.0) * 0.5 + 0.5) * 65535).astype("u2")


def decode(rgb, basis):
    local = rgb.astype("f8") / 32767.5 - 1.0
    return unit(np.einsum("ik,ikj->ij", local, basis))


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def project(master, points, normal, limit):
    # Cast in both directions from the sample itself, so opposite sides of
    # a thin pinna or lid cannot intercept an outside-in extrusion first.
    _, front, outgoing = master.query(points, normal, ray=True)
    _, back, incoming = master.query(points, -normal, ray=True)
    forward = outgoing < incoming
    distance = np.minimum(incoming, outgoing)
    chosen = np.where(forward[:, None], front, back)
    miss = distance > limit
    opposed = ~miss & (dot(chosen, normal) < 0.35)
    retry = miss | opposed
    if retry.any():
        # For silhouettes and small recesses, use the closest surface,
        # penalizing incompatible orientations. Never accept a backface.
        hit, n, _ = master.query(points[retry], normal[retry], (0.55 * limit[retry]) ** 2)
        distance[retry] = np.linalg.norm(hit - points[retry], axis=1)
        chosen[retry] = n
    rejected = (distance > limit) | (dot(chosen, normal) < 0.35)
    # Fade out the contribution of grazing or distant samples smoothly.
    # A binary cutoff on the lid rim produces a hard dark contour.
    confidence = smooth((dot(chosen, normal) - 0.35) / 0.48) * smooth((1 - distance / limit) / 0.45)
    chosen = unit(normal + confidence[:, None] * (chosen - normal))
    return chosen.astype("f4"), distance, miss, opposed, rejected


def support(master, v, n, f, uv, limits):
    """Estimate reliable correspondence over a whole fan of incident triangles.

    A narrow aperture can make successive rays alternate between a fold and
    the wall behind it. Use ten interior probes per triangle, then interpolate
    a continuous weight over the cage, including across chart boundaries.
    """
    bary = (
        np.array(
            [(i + 1 / 3, j + 1 / 3, 3 + 1 / 3 - i - j) for i in range(4) for j in range(4 - i)],
            dtype="f4",
        )
        / 4
    )
    p = np.einsum("ij,kjl->kil", bary, v[f]).reshape(-1, 3)
    normal = unit(np.einsum("ij,kjl->kil", bary, n[f]).reshape(-1, 3))
    high, d, miss, opposed, _ = project(master, p, normal, limits.repeat(len(bary)))
    good = ~(miss | opposed) & (d <= 0.013) & (dot(high, normal) > 0.87)
    area = cross2(uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0])[:, None]
    weight = area * (good.reshape(-1, len(bary)) @ bary)
    mass = area * bary.sum(0)
    return (
        np.bincount(f.ravel(), weight.ravel(), minlength=len(v))
        / np.maximum(1.0e-14, np.bincount(f.ravel(), mass.ravel(), minlength=len(v)))
    ).astype("f4")


def edge_filter(low, pairs, size, steps):
    """Each row samples one directed edge in its own UV chart and tangent frame."""
    idx = np.repeat(pairs.T, len(steps), axis=1).ravel()
    coord = np.tile(steps, len(pairs))
    coord = np.concatenate((coord, 1 - coord))
    tri, corner = np.divmod(idx, 3)
    bary = np.zeros((len(idx), 3))
    bary[np.arange(len(idx)), corner] = 1 - coord
    bary[np.arange(len(idx)), (corner + 1) % 3] = coord
    basis = frame(low["n"][low["f"][tri]], low["tangent"][tri], bary)
    pos = np.einsum("ij,ijk->ik", bary, low["uv"][tri]) * size - 0.5
    x, y = np.floor(pos).astype(int).T
    if min(x.min(), y.min()) < 0 or max(x.max(), y.max()) >= size - 1:
        raise ValueError("Seam sampling requires in-bounds bilinear footprints")
    u, v = (pos - np.floor(pos)).T
    weights = np.column_stack(((1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v))
    corners = (x + size * y)[:, None] + np.array([0, 1, size, size + 1])
    pixels, cols = np.unique(corners, return_inverse=True)
    sampling = csr_matrix(
        (weights.ravel(), cols.ravel(), np.arange(0, len(weights) * 4 + 1, 4)),
        shape=(len(idx), len(pixels)),
    )
    return pixels, sampling, basis


def angles(a, b):
    return stats(np.degrees(2 * np.arcsin(np.clip(np.linalg.norm(a - b, axis=1) * 0.5, 0, 1))))


def match_edges(low, rgb, coverage):
    """Reduce bilinear seams while preserving original surface samples.

    Project the normal mismatch back through each side's tangent basis, then
    scatter it through the same bilinear weights that would read the texture.
    The rest term keeps interior texels closer to the original bake than gutters.
    """
    pairs = check_seams(low["f"], low["uv"], low["seam"], low["island"])
    flat = rgb.reshape(-1, 3)
    probe, sample, basis_test = edge_filter(low, pairs, len(rgb), (np.arange(64) + 0.5) / 64)

    def measure():
        world = decode(sample @ flat[probe], basis_test)
        return angles(*np.split(world, 2))

    before = measure()
    pixels, weights, basis = edge_filter(low, pairs, len(rgb), np.linspace(0, 1, 33))
    src = unit(flat[pixels].astype("f8") / 32767.5 - 1)
    result = src.copy()
    inside = coverage.ravel()[pixels]
    rest = np.where(inside, 0.035, 0.001)[:, None]
    mass = np.asarray(weights.sum(0)).T + rest
    for _ in range(80):
        world = unit(np.einsum("ij,ijk->ik", weights @ result, basis))
        left, right = np.split(world, 2)
        target = np.tile(unit(left + right), (2, 1))
        residual = np.einsum("ik,ijk->ij", target - world, basis)
        result = unit(result + (weights.T @ residual + rest * (src - result)) / mass)
    flat[pixels] = np.rint((result * 0.5 + 0.5) * 65535)
    return {
        "sample_pairs": len(pairs) * 64,
        "before_deg": before,
        "after_deg": measure(),
        "affected_inside": int(inside.sum()),
        "interior_change_deg": angles(src[inside], result[inside]),
    }


LIMITS = {"body": 0.055, "pinna": 0.025, "eyelid": 0.048, "socket": 0.095, "paw": 0.085}


def bake(master, low, out, size, border):
    v, f, n, uv, t, zone = (low[key] for key in ("v", "f", "n", "uv", "tangent", "z"))
    v = v.astype("f4")
    limits = np.full(len(f), LIMITS["body"], "f4")
    limits[np.char.startswith(zone, "Pinna")] = LIMITS["pinna"]
    limits[np.char.find(zone, "paw") >= 0] = LIMITS["paw"]
    eye = np.char.startswith(zone, "Eyelid")
    interior = eye & ~np.isin(low["island"], low["island"][zone == "Forehead and bridge"])
    limits[eye] = LIMITS["eyelid"]
    limits[interior] = LIMITS["socket"]
    confidence = support(master, v, n, f, uv, limits)
    if not np.any(confidence > 0.42):
        raise ValueError("No reliable projection from the master")
    coverage = np.zeros((size, size), bool)
    normal_map = np.empty((size, size, 3), dtype="u2")
    normal_map[:] = [32768, 32768, 65535]
    proof = np.zeros((size, size, 3), dtype="u1")
    counts = np.zeros((len(f), 6), "i8")
    trace = []
    for face, x, y, bary in samples(uv, size):
        if coverage[y, x].any() or len(np.unique(y * size + x)) != len(x):
            raise ValueError("Texel belongs to more than one triangle")
        coverage[y, x] = True
        vertices = f[face]
        point = np.einsum("ij,ijk->ik", bary, v[vertices])
        basis = frame(n[vertices], t[face], bary)
        source, distance, miss, opposed, rejected = project(master, point, basis[:, 2], limits[face])
        blend = smooth((np.einsum("ij,ij->i", bary, confidence[vertices]) - 0.42) / 0.56)
        source = unit(basis[:, 2] + blend[:, None] * (source - basis[:, 2]))
        rgb = encode(source, basis)
        normal_map[y, x] = rgb
        proof[y, x] = [53, 106, 122]
        proof[y[blend < 0.999], x[blend < 0.999]] = [88, 160, 117]
        proof[y[miss], x[miss]] = [239, 187, 101]
        proof[y[opposed], x[opposed]] = [157, 132, 228]
        proof[y[rejected], x[rejected]] = [250, 60, 55]
        counts[:, 0] += np.bincount(face, minlength=len(f))
        for j, bad in enumerate(
            (miss, opposed, rejected, (blend < 0.999) & ~rejected, (blend == 0) & ~rejected), 1
        ):
            counts[:, j] += np.bincount(face[bad], minlength=len(f))
        # Verify against actual quantized values before expanding any gutter.
        take = np.arange(0, len(face), 31)
        error = np.linalg.norm(
            decode(rgb[take], basis[take]) - unit(source[take].astype("f8")), axis=1
        )
        angle = 2 * np.degrees(np.arcsin(error * 0.5))
        trace.append(np.column_stack((angle, distance[take], dot(basis[take, 2], source[take]))))
    if not trace:
        raise ValueError("No covered samples in the atlas")
    scan = np.vstack(trace)

    def summary(c):
        total, miss, opposed, rejected, faded, neutral = c.sum(0).tolist()
        return {
            "covered": total,
            "out_of_range": miss,
            "wrong_orientation": opposed,
            "closest_recovered": miss + opposed - rejected,
            "neutral_fallback": rejected,
            "filtered_hits": faded,
            "suppressed_hits": neutral,
        }

    total = summary(counts)
    empty = np.flatnonzero(counts[:, 0] == 0)
    total.update(
        triangles_under_one_sample=len(empty),
        unsampled_examples=[
            {"face": int(i), "zone": str(zone[i]), "center": v[f[i]].mean(0).tolist()}
            for i in empty[:16]
        ],
        quantization_before_seam_fit_deg=stats(scan[:, 0]),
        samples_checked=len(scan),
        distance=stats(scan[:, 1]),
        normal_cosine=stats(scan[:, 2]),
        cage_limits=LIMITS,
        zones={z: summary(counts[zone == z]) for z in np.unique(zone).tolist()},
    )
    for z, result in total["zones"].items():
        if result["covered"] <= result["neutral_fallback"] + result["suppressed_hits"]:
            raise ValueError(f"No reliable projection in zone {z}")
    total["dilated"] = dilate(normal_map, coverage, border)
    total["dilation_px"] = border
    total["seams"] = match_edges(low, normal_map, coverage)
    total["texels_sha256"] = sha256(normal_map.astype("<u2", copy=False)).hexdigest()
    png(out / "normal.png", normal_map)
    png(out / "projection.png", proof)
    return total
