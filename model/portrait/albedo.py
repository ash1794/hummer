"""Bake the neutral body field as sRGB albedo for two display sizes.

Run with NumPy and SciPy. Use the fitted triangle atlas and its head scale.
Use inspect_albedo.py in Blender to verify the files and render matched views.

    python model/portrait/albedo.py body-uv.npz checks/coat --body body.npz

The --body option also checks the fitted quad source and its headscale
sidecar. Without the sidecar supply --headscale explicitly. Preserve face
ordering and V orientation when the maps are used downstream.
"""

import argparse
import json
import sys
from hashlib import sha256
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "bake"))
from pigment import pigment


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def encode(values):
    """IEC sRGB transfer applied once, after all area filtering."""
    linear = np.clip(values, 0, 1)
    srgb = np.where(linear <= 0.0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - 0.055)
    return np.rint(255 * srgb).astype("u1")


def decode(rgb):
    value = rgb.astype("f4") / 255
    return np.where(value <= 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)


def sample_field(data, size, rate, scale):
    """Accumulate RGB and coverage separately so unpainted space has no weight."""
    from audit import unit
    from raster import samples

    v, f, n, uv = (data[k] for k in ("v", "f", "n", "uv"))
    sums = np.zeros((size, size, 3), "f4")
    weight = np.zeros((size, size), "u1")
    source = size * rate
    seen = np.zeros((source, source), bool)
    for face, x, y, w in samples(uv, source):
        if seen[y, x].any() or len(np.unique(y * source + x)) != len(x):
            raise ValueError("Overlapping subpixel ownership")
        seen[y, x] = True
        corners = f[face]
        pos = np.einsum("ij,ijk->ik", w, v[corners])
        normal = unit(np.einsum("ij,ijk->ik", w, n[corners]))
        color = pigment(pos, normal, scale)
        if not np.isfinite(color).all() or color.min() < 0 or color.max() > 1:
            raise ValueError("Invalid linear albedo")
        cell = (y // rate, x // rate)
        np.add.at(sums, cell, color)
        np.add.at(weight, cell, 1)
    if not weight.any() or weight.sum() != seen.sum():
        raise ValueError("Missing color samples")
    return sums, weight


def reduce_area(values, factor):
    h, w = values.shape[:2]
    if h % factor or w % factor:
        raise ValueError("Atlas sizes must divide evenly")
    return values.reshape(h // factor, factor, w // factor, factor, *values.shape[2:]).sum((1, 3))


def footprint(size, uv):
    """Four texel indices and weights, relative to texel centres."""
    xy = uv * size - 0.5
    corner = np.floor(xy).astype(int)
    if corner.min() < 0 or corner.max() + 1 >= size:
        raise ValueError("Sampling footprint crosses the texture boundary")
    u, v = (xy - corner).T
    offset = corner[:, 0] + size * corner[:, 1]
    weights = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], axis=1)
    return offset[:, None] + [0, 1, size, size + 1], weights


def bilinear(rgb, uv):
    ids, weights = footprint(len(rgb), uv)
    return np.einsum("ij,ijk->ik", weights, decode(rgb.reshape(-1, 3)[ids]))


def seam_copies(data):
    from audit import check_seams

    uv = data["uv"].astype("f8")
    edges = check_seams(data["f"], uv, data["seam"], data["island"])
    start = uv.reshape(-1, 2)[edges]
    end = np.roll(uv, -1, axis=1).reshape(-1, 2)[edges]
    # Each directed half-edge has the opposite winding of its partner.
    return np.stack((start[:, 0], end[:, 1]), 1), np.stack((end[:, 0], start[:, 1]), 1)


def join_seams(linear, data):
    """Match bilinear samples across chart boundaries before quantizing.

    Each row of A evaluates the colour difference at one point on a cut.
    Minimize ||A c||² + k ||c-c0||², where c0 is the filtered linear atlas.
    Only texels touching a seam footprint participate. This keeps small
    markings at the same location on the face even at the lower resolution.
    """
    from scipy.sparse import csr_matrix

    start, end = seam_copies(data)
    size = len(linear)
    span = np.linalg.norm(end - start, axis=2).max(axis=1) * size
    steps = np.ceil(2.5 * span).astype(int)
    edge = np.repeat(np.arange(len(steps)), steps)
    t = (np.arange(len(edge)) + 0.5 - (np.cumsum(steps) - steps)[edge]) / steps[edge]
    coords = start[edge] + t[:, None, None] * (end - start)[edge]
    i, u = footprint(size, coords[:, 0])
    j, v = footprint(size, coords[:, 1])
    ids, columns = np.unique(np.column_stack((i, j)).ravel(), return_inverse=True)
    offsets = 8 * np.arange(len(edge) + 1)
    a = csr_matrix((np.column_stack((u, -v)).ravel(), columns, offsets), shape=(len(edge), len(ids)))
    base = linear.reshape(-1, 3)[ids]
    # Bound each step by the row sum of abs(A).T @ abs(A) plus regularization.
    k = 0.12
    rate = 0.87 / (2 * np.asarray(abs(a).sum(axis=0)).T + k)
    color = base
    for _ in range(12):
        color = np.clip(color - rate * (a.T @ (a @ color) + k * (color - base)), 0, 1)
    linear.reshape(-1, 3)[ids] = color
    return {"footprint_texels": len(ids), "max_correction": float(abs(color - base).max())}


def measure(data, rgb, scale):
    """Probe every triangle, then compare the two sides of every cut."""
    from audit import stats, unit

    v, f, n, uv, zone = (data[k] for k in ("v", "f", "n", "uv", "z"))
    bary = np.array([[0.14, 0.27, 0.59], [0.59, 0.14, 0.27], [0.27, 0.59, 0.14]], "f4")

    def interpolate(a):
        return np.einsum("ij,kjl->kil", bary, a).reshape(-1, a.shape[-1])

    reference = pigment(interpolate(v[f]), unit(interpolate(n[f])), scale)
    actual = bilinear(rgb, interpolate(uv))
    err = abs(reference - actual).max(axis=1).reshape(len(f), len(bary))
    worst_face, worst_sample = np.unravel_index(np.argmax(err), err.shape)
    # Check at a new set of sample positions independent of the solve.
    start, end = seam_copies(data)
    t = np.linspace(0.025, 0.975, 13)[None, :, None, None]
    a, b = np.moveaxis(start[:, None] * (1 - t) + end[:, None] * t, 2, 0)
    seam = abs(bilinear(rgb, a.reshape(-1, 2)) - bilinear(rgb, b.reshape(-1, 2)))
    return {
        "probes": err.size,
        "max_channel_error": stats(err),
        "mean_abs": float(abs(reference - actual).mean()),
        "zones": {k: stats(err[zone == k]) for k in np.unique(zone).tolist()},
        "worst": {
            "triangle": int(worst_face),
            "zone": str(zone[worst_face]),
            "point": (bary[worst_sample] @ v[f[worst_face]]).tolist(),
        },
        "seams": len(start),
        "seam_samples": len(seam),
        "seam_difference": stats(seam.max(axis=1)),
    }


def save_map(path, sums, weight, data, scale, gap):
    from raster import dilate, png

    size = len(weight)
    border = int(size * 0.003)
    if gap + 0.01 < border:
        raise ValueError("UV layout has insufficient padding")
    covered = weight > 0
    np.divide(sums, np.maximum(1, weight[:, :, None]), out=sums)
    # Extend to the nearest chart in all empty space. Coarse mip levels
    # must never average against transparent or unpainted backgrounds.
    filled = dilate(sums, covered, np.inf)
    if filled + covered.sum() != size * size:
        raise ValueError("Incomplete padding")
    join = join_seams(sums, data)
    # Retain probes spanning the actual tonal range for the shader check.
    points = np.flatnonzero(covered)
    small = points[:: max(1, len(points) // 5000)]
    y, x = np.divmod(small, size)
    colors = sums[y, x]
    indices = np.argsort(colors.mean(axis=1))[np.linspace(0, len(colors) - 1, 16).astype(int)]
    probes = [{"x": int(x[i]), "y": int(y[i]), "linear": colors[i].tolist()} for i in indices]
    rgb = np.empty((size, size, 3), "u1")
    err = 0.0
    for j in range(0, size, 128):
        rows = slice(j, j + 128)
        rgb[rows] = encode(sums[rows])
        err = max(err, float(abs(decode(rgb[rows]) - sums[rows]).max()))
    png(path, rgb, srgb=True)
    return {
        "size": size,
        "covered": len(points),
        "dilated": filled,
        "padding_px": border,
        "seam_filter": join,
        "max_quantization_error": err,
        "probes": probes,
        "pixels_sha256": sha256(rgb).hexdigest(),
        "file_sha256": digest(path),
        "checks": measure(data, rgb, scale),
    }


def head_scale(body, requested):
    """Keep the pigment field registered to the fitted head."""
    path = None if body is None else body.parent / "headscale"
    if path is not None and path.is_file():
        value = float(path.read_text())
        if requested is not None and requested != value:
            raise ValueError("Requested head scale disagrees with the body")
        return value
    if requested is None:
        raise ValueError("Supply the fitted body with its headscale file or pass --headscale")
    return requested


def bake(args):
    import audit
    import raster
    import seams

    if args.mobile >= args.desktop:
        raise ValueError("Mobile must be smaller than desktop")
    args.headscale = head_scale(args.body, args.headscale)
    if not np.isfinite(args.headscale) or args.headscale <= 0:
        raise ValueError("Invalid skull scale")
    paths = [args.uv, HERE / "pigment.py", Path(__file__)]
    paths.extend(Path(m.__file__) for m in (audit, raster, seams))
    if args.body:
        paths.append(args.body)
    inputs = {p.name: digest(p) for p in paths}
    with np.load(args.uv, allow_pickle=False) as source:
        data = dict(source)
    if args.body:
        with np.load(args.body, allow_pickle=False) as body:
            metrics = audit.validate(data, body, args.desktop)
    else:
        metrics = audit.validate(data, None, args.desktop)
    gap = min(metrics["separation_px"] * 0.5, metrics["edge_padding_px"])
    args.out.mkdir(parents=True, exist_ok=False)
    sums, weight = sample_field(data, args.desktop, args.supersample, args.headscale)
    factor = args.desktop // args.mobile
    # Both outputs derive from the same linear source. Neither padded texels
    # nor the desktop map's sRGB quantization participate in the mobile filter.
    mobile = reduce_area(sums, factor), reduce_area(weight, factor)
    report = {
        "inputs": inputs,
        "uv": metrics,
        "headscale": args.headscale,
        "source_size": args.desktop * args.supersample,
        "source_samples": int(weight.sum()),
        "convention": (
            "Body UV, bottom-left origin, RGB8 sRGB, linear box filter, "
            "nearest chart extension, paired seam filtering"
        ),
        "maps": {},
    }
    for label, color, count in (("desktop", sums, weight), ("mobile", *mobile)):
        path = args.out / f"albedo-{label}.png"
        info = save_map(path, color, count, data, args.headscale, gap * len(count) / args.desktop)
        report["maps"][label] = info
        print(label, info["size"], info["checks"]["max_channel_error"], flush=True)
    if any(digest(p) != inputs[p.name] for p in paths):
        raise ValueError("An input changed during the bake")
    (args.out / "albedo.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("uv", type=Path, help="Fitted body-uv.npz from model/bake")
    ap.add_argument("out", type=Path, help="New directory for both maps and their report")
    ap.add_argument("--body", type=Path, help="Check identity against the original fitted quad body")
    ap.add_argument("--desktop", type=int, choices=[2048, 4096], default=4096)
    ap.add_argument("--mobile", type=int, choices=[1024, 2048], default=2048)
    ap.add_argument("--supersample", type=int, choices=[1, 2], default=2)
    ap.add_argument("--headscale", type=float, help="Defaults to the registered scale next to --body")
    bake(ap.parse_args())
