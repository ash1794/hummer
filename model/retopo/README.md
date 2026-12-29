# Hummer's standing quad study

Use the standing sculpt's original world frame and its matching guide tables. This local study is independent of the playable character. Keep art review, baking, deformation and runtime verification separate.

## Rebuild

Start in the project root. Use Python 3.10 or later with NumPy and SciPy, a C++17 compiler and Blender 4.5 LTS. Set `CXX` and `BLENDER` to executable paths if needed. Replace the example master directory with the local standing study and choose a fresh output path under `checks/`.

```sh
python3 -B model/retopo/test_retopo.py -v
python3 -B model/retopo/make.py checks/hummer-clay/masters/standing checks/quad-study
```

The master directory must contain `Hummer.npz`, `Nose.npz` and `headscale` from the same sculpt. For a separate sculpt revision, keep its `body.hpp` beside them. Otherwise the command uses [the current limb and tail tables](../form/body.hpp). These guides describe Hummer in his standing pose, with Z up, the muzzle toward negative Y and anatomical left toward positive X. A change to stance or anatomy may need new guide stations.

The build creates an unused output directory and compiles the projection helper in the adjacent `.bvh` cache. An incomplete build leaves diagnostics in place. Inspect the logs, then retry in a fresh directory. Only a completed run writes `retopo.json` with input and output SHA-256 digests, software versions and the fixed triangle split.

### Optional forepaw correction

Append `--forepaw-web` to the fitting command to test a local refit between the two inner toes of Hummer's left forepaw. This preserves the planted vertices and the limb binding sections. The control cage stays intact. The fitting command retains the original body if distance or bend measurements regress. Check `web.json` for the decision, root mean square and maximum distances in both directions, and the 95th percentile and maximum angles between adjacent triangle normals. Every changed surface requires fresh baking and motion verification.

### Optional facial fit

Append `--facial-fit` for the head with raised outer eye corners. The fitting pass measures where each ray first reaches the lid, compensates for rounding during subdivision and adjusts the closed lip crease from both sides. It preserves the mesh order and the eyelid loops used by the blink. Combine it with `--forepaw-web` for the revised standing study. Omit it to reproduce the earlier head guides.

To match the visible bridge, wings and septum on the revised muzzle, also append `--nasal-span`. This changes only the separate nasal insert. The rear grid follows the more restrictive of the fitted skin and control cage. Inspect the exposed silhouette in `fit.json` and repeat the assembly and motion checks before using the insert.

Check the fitted blink using `python3 -B model/portrait/test_features.py --cage checks/quad-study` in a checkout with the portrait and posing tools. Repeat with the neutral directory once it is ready.

## Work with the mesh

In `Hummer-retopo.blend` the fitted `body` is visible. Hide it and reveal `control` to inspect the lower resolution cage. They occupy the same space and represent alternative bodies. Each accepts the same three separate closed inserts, `Nose`, `Eye.L` and `Eye.R`. The two wire sheets show the actual quad edges on those assemblies.

- The body grid flows across the brow, nape, chest, back and pelvis. Ear, leg and tail branches share the attachment edges. Section loops support each joint and each digit.
- The control body has 7,885 quads. One Catmull–Clark subdivision followed by another surface fit produces 31,540 quads. Subdivision preserves the control vertex indices at the start of the new vertex array. Four child quads follow each parent in order.
- The compressed backs of the eye and nasal inserts keep them clear of the sculpted seats. The visible eye cap follows a sphere. Its back and its under-lid return have a different profile. Preserve the return when shading the eye.
- Before baking, skinning or export, split each ordered quad into `[0, 1, 2]` and `[0, 2, 3]` in that order. Keep the original winding. The fitted assembly including inserts has 69,412 triangles.

Each mesh also has a NumPy archive. Coordinates and vertex normals are float32 arrays `v` and `n`. The int32 array `f` contains four indices per face. The per-face string array `z` maps to the Blender face attribute `Zone` and the mesh's `zones` lookup. The `g.*` arrays contain the vertex indices for each named feature. The mobility array `m` controls fitting only. Rig weights belong to the subsequent motion study.

## Neutral bind

Project in the registered stance first. Keep the resulting study intact. The neutral pass needs the matching original master including `Hummer.blend`, the completed registration and a fresh destination.

```sh
python3 -B model/retopo/neutral.py checks/hummer-clay/masters/standing checks/quad-study checks/neutral-study
```

The same field moves both fitted bodies and the dense sculpt. The four feet translate rigidly through Z = 0.395. Longitudinal shifts taper up the legs. The distal tail uses cross sections along its curved centreline. Its root, shoulders, skull, inserts and every Z coordinate remain in the registered frame. This calibration follows the original stagger, toe stations and tail of the standing study. Recheck the fit if those guides change.

Open `Hummer-retopo.blend` for the fitted alternatives or `master/Hummer.blend` for the dense study. Each body has a **Registered** shape key. Leave it at 0 for the neutral stance and use 1 for the original registration. The dense file preserves the source sculpt's buried nose and globe seats. The fitted Blender file uses the separate, shortened inserts. Its vertex order, faces, zones and groups stay intact.

For either low mesh, add the matching float64 entry in `corrective.npz` to `v` to recover the exact stored registration. Use `stance.transfer(v, inverse=True, chest_drop=drop)` for arbitrary nearby points in the neutral frame. Read `drop` from `chest_drop` in `neutral.json` and use the same value for both directions. This single adjustment follows the lower boundary of the registered shoulder section on both meshes. Earlier studies without this entry use zero. It reverses the tail and lateral shears and solves the remaining monotone displacement. Use the untouched original when refitting.

The pose pass writes `neutral.json` only after checking the master and registration digests, double and float32 inverse errors, protected groups, rigid toes, quad turns, both Blender endpoints and the same fitted assembly and distance checks as the original study. Review both `stance.png` sheets. Run the motion team's separate continuous corrective and pose tests before using intermediate values.

## Read the evidence

`mesh.json` covers the reopened Blender file. It checks the stored vertex and face order, group membership, zones, normals, components, orientation, volume, boundaries, quad corners, duplicates and nonadjacent crossings. It also tests inter-part triangle pairs on the fixed split for each assembly. The nonadjacent test skips triangles sharing vertices. Use the motion checker's full contact test for shared-vertex cuts, coplanar contacts and deformed poses.

`fit.json` reports unweighted closest-surface distances in both directions and from fitted triangle centres. Examine the maximum locations alongside percentiles. Socket closures and hidden nasal backs contribute to the full distances. The visible nasal face, paired nostril relief, eye apertures, sampled insert clearance and individual pad contacts have separate measurements. The eye reference uses the master socket against a smooth globe proxy. Pixel values estimate scale at the focal plane of the close fitting view.

To repeat the Blender check on an unchanged output, supply the local Blender executable. It refreshes `mesh.json` and leaves the Blender file untouched.

```sh
"$BLENDER" -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P model/retopo/inspect_mesh.py -- checks/quad-study --reload-only
```

Any geometry edit requires a new fit comparison, contact tests and downstream validation. A clean rest pose alone cannot establish motion safety or likeness.
