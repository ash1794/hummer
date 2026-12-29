# Hummer body atlas

This is an offline inspection step. Hummer's playable mesh, coat and animation files stay separate. The projection uses only the original body sculpture. Eye and nose inserts are added for visual inspection and never participate in the normal bake.

Use Python 3 with NumPy and SciPy, a C++17 compiler, the project's `model/retopo/{surface.py,spatial.cpp}` helpers and Blender 4.5 LTS. Set `BLENDER` and `CXX` to override the executables. Run from the project root with a fresh ignored output folder. Supply `--retopo` to read the two projection helpers from another worktree.

```sh
python3 -B model/bake/test_bake.py
python3 -B model/bake/bake.py checks/cage/body.npz checks/master/Hummer.npz checks/atlas \
  --views face,lid,profile,ear,feet,shoulder,rump,heel --modes bare,baked,master,checker,left,right
```

The default size is 4096. Smaller trials can use `--size 2048` or `--size 1024`. Omitting `--views` skips the saved scene and renders. To rebake without regenerating the UVs, add `--atlas checks/atlas/body-uv.npz` and specify a new output folder. Reuse the exact frozen file when authoring pigment or hair. A Blender rebuild can change the last float bits of a tangent. After any geometry change, start from the new body and revalidate every dependent map.

## Mesh contract

The master is `v, n, f` from the sculpt. The cage uses quads with named face zones `z` and the original `g.*` vertex groups. Blender coordinates have +Z up and the muzzle toward −Y. Place `Nose.npz`, `Eye.L.npz` and `Eye.R.npz` alongside the cage for the render pass.

When the cage folder contains `retopo.json`, the bake checks its recorded digests for `Hummer.npz`, `body.npz` and the fitted inserts before unwrapping. Keep their original file names. A standalone cage without this manifest gets geometry and projection checks only. The report records the files used and the bake checks them again after rendering.

| In body-uv.npz | Shape | Meaning |
| --- | --- | --- |
| `v` | V × 3 | Exact cage positions and order |
| `f` | F × 3 | Interleaved 012, 023 triangles for each source quad |
| `n` | V × 3 | Smooth normals of those triangles |
| `uv` | F × 3 × 2 | Body layer in face-corner order |
| `tangent` | F × 3 × 4 | Blender MikkTSpace XYZ and handedness W |
| `island`, `z` | F | Island index and source zone per triangle |
| `seam` | E × 2 | Edges in original vertex numbering |

The face is continuous around the bridge, muzzle and lids. Seams run inside the eye openings, across the pinna rims, down the ventral surface and inner limbs, beneath the paws and along the underside of the tail. The sole cuts follow the standing cage's web height and include steep forward-facing steps between the front toes. Reinspect these cuts if floor alignment or toe topology changes.

UVs receive an angle-based unwrap and ten minimum-stretch iterations. Portrait and ear islands receive 2.35× and 1.15× linear density before packing. For a thin triangle that lacks a texel center, the unwrap tries translating its entire island by up to half a 4K texel per axis before generating tangents. This preserves chart scale and all mesh positions. The final audit still checks clearance, overlap and actual sample counts.

Use `normal.png` as linear RGB16, OpenGL +Y, in the Blender **Non-Color** space with tangent normal strength 1. Keep the same triangles, smooth shading, UVs and basis. For the separate albedo pass, `raster.samples` yields face index, X, Y and barycentric arrays from the bottom left. `raster.dilate` expands into empty texels in place. `raster.png` reverses rows for PNG and accepts `srgb=True` for already encoded albedo pixels. A 4096 bake expands by 12 pixels. The same distance corresponds to 1.5 pixels at 512.

## Read the evidence

- `report.json` records source and artifact digests, triangle continuity, continuous overlap checks, spacing, singular-value stretch ratios, projection outcomes by region and the seam comparison. A triangle with no texel center can still be covered by filtered neighbors. Inspect `projection.unsampled_examples` for up to 16 locations before reducing resolution.
- The audit reconstructs smooth normals from triangle angles and +U tangents from projected angles at each vertex and UV. This catches reversed directions even when all vectors are orthogonal and unit length. It allows maximum vector differences of 0.0005 for normals and 0.0001 for tangents to account for floating point precision in Blender. The full Blender reload check runs separately with views enabled.
- `projection.png` shows direct hits in blue and reduced-confidence hits in green. Gold marks a recovered distance miss and violet a recovered orientation mismatch. Red marks an unresolved sample left at the cage normal. The confidence filter also suppresses unreliable groups of hits where a ray could jump between the lip of a fold and its back wall.
- A bake stops before writing maps if the sculpt provides no usable samples for the whole mesh or for any named zone. Partial misses still require inspection. The report counts unresolved samples separately from hits suppressed by the confidence filter.
- The normal map is fitted along both sides of each seam after dilation. Thirty-three samples per edge guide a regularized adjustment of the bilinear footprints. Sixty-four other samples per edge measure object-space angular differences before and after fitting. The quantization error in the report is measured before seam fitting.
- A second pass adjusts only padding outside the full-resolution bilinear footprint. It minimizes seam differences when the texture shrinks. `projection.mip_seams` records before and after angles for every tested level down to 1.5 pixels of padding. The simulation averages 2 × 2 blocks of linear RGB at each level, samples bilinearly and renormalizes. Engine compression and runtime texture filters require separate verification.
- With views requested, Blender saves `body-uv.blend`, reopens it and checks the packed image pixel digest and recomputed tangent frame. Look at bare and baked renders with the same camera and light, then compare the dense body with the same fitted inserts. The two side lights expose glancing highlights. Check the eyelid opening and ear edge directly because surface normals cannot move a silhouette.
- Keep external review, actual motion, runtime verification and production replacement pending until independently cleared.
