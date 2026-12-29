# Evidence for a character replacement

## References and grey sculpt

Capture the **actual shipping geometry**, including runtime correctives. Record any exclusions such as loose fibers, a bandana or whiskers. Keep a second set of the original fully dressed character. Never compare an older concept drawing as the shipped mesh.

- Group frames by orientation, perspective and behavior. A crouching cat and a standing cat have different apparent rib depths. Pick one calibration frame for each view and reserve others for verification.
- Use a common center and uniform scale. Record eye centers, inner and outer corners, nasal leather, lip, chin, ear root and apex, shoulder, elbow, wrist, toe contacts, pelvis, stifle, hock, tail base and tip. Choose stable references appropriate to other species. Prioritize the living individual over the drawing when the two disagree.
- Use level orthographic views for measurements plus a perspective view matched to the real lens. Look in silhouette first. Rotate the light across shallow surfaces and inspect backlit edges, cavities, folds and contact shadows. Keep crop, camera, material, exposure and lighting identical between contenders.
- Treat a flat plane at the edge of a generated feature as a possible domain cutoff. Measure axial sections on both sides. Correct the support or surface definition before smoothing.

## Independent review

Run the packet builder with two directories containing matching, same-size PNG renders and one or more authorized reference PNGs. Supply a fresh output directory outside the inputs. The tool creates a local page in packet/ and keeps the random key and digests one level above it. Serve **only** packet/ over loopback if required. Check the images yourself. Never serve the project tree.

```sh
python3 scripts/packet.py left right private-trial --views face side three rear feet --reference refs/front.png refs/side.png
python3 -m http.server --bind 127.0.0.1 --directory private-trial/packet 8133
```

Use a fresh conversation with the requested reviewer. Suggested brief follows.

> Inspect every view against the references. Make the strongest visual case for rejecting each alternative. Locate defects by frame and anatomical landmark. Separate possible lighting, pose and missing-coat effects. Score likeness to this individual, anatomy, silhouette and surface quality independently. Decide whether to reject, revise or proceed for each. Both may fail. Flag clipping, body penetration and self-intersection at any scale. Distinguish problems visible in play or a supported portrait from minor cosmetic differences that require magnification. State what you could not inspect and the strongest counterexample to your decision.

Confirm the reviewer actually saw both sets. Save the verbatim verdict before revealing the key. A preference does not imply clearance. Classify objections as structural, presentation, or unresolved, then correct and repeat. Stop the local server and remove the served copy once the review is archived.

## Retopology and projection

Use a closed body if required by the character. Document intentional boundaries for mouths, garments or cards. Test connected components, boundary and non-manifold edges, duplicate faces, winding, zero-area faces, inverted corners, self-intersection, normals and UV seams. Test the failure path with an intentionally damaged disposable copy. Avoid poles on the compression center of a joint. Check each side independently.

Compare master-to-game and game-to-master closest points in identical units. Report sample coverage, RMS, percentiles and maxima with locations. Check eyes and contact surfaces separately. A low average can hide a missing ridge. Scale the error into pixels at the closest allowed camera. Validate after export because triangulation and splits can change the result.

## UVs and baking

1. Freeze scale and basis. Save an editable quad source. Establish a repeatable triangulation for baking and export. Use identical tangent space at both ends.
2. Unwrap a checker grid and inspect the lids, lips, ear rims, limb bends, tail root and soles. Give the face adequate texel density at its nearest framing. Measure occupied UV space, overlapping faces and distortion. Reserve gutters for the smallest shipped mip.
3. Separate adjacent parts or use named projection groups. Tune a cage to cover the high surface without shooting through a thin ear or eyelid. Inspect misses and foreign hits before padding. Bake normals as non-color. Compare a known asymmetric bump to catch a swapped green channel. Keep albedo free of baked directional lighting.
4. Compare profile, contact shadow and a raking light in Blender and the engine. Keep details that must affect silhouette in geometry. Document map size, channel packing, color spaces, texture compression, mip behavior and original material rights.

## Motion and appearance

Verify bind matrices, hierarchy, maximum active influences, normalized weights, joint continuity and the engine's actual skinning path. Compare vertices to their bind positions. Record face, torso, paws and tip trajectories in world space. Test planted feet against their support, including moving supports. Detect single-frame pops with speed and acceleration at the real sample times. Flag crossed surfaces, negative stretch and detached accessories for visual inspection. Record the worst frame and several before and after it.

Stress the neck at full chin tuck plus a turn. Then test head turn, blink, sniff, ear twitch, meow, walking starts and stops, small-radius turn, run, jump, hang, landing, sitting, stretching, resting and paw wash. Compare the timing and overlap with footage. Test interrupts and transitions. Check both an isolated joint and the combined behavior.

Make fur flow follow surface direction. Compare close and play-distance views for eyelid readability, tail taper, coat separation and flicker, with the camera held still and moving. Inspect the root and tip of each visible attachment when compressed. Watch for eye highlights that stay glued to the viewer. Check every detail level during a transition.

## Engine and release

Profile comparable interactions on the same device, render size, quality and warm-up. Record load bytes, GPU/CPU frame times, 50th and 95th percentiles, memory, draws and shader errors. Do not report a desktop phone viewport as physical mobile validation. Compare gameplay success, clipping and camera behavior on the same route. Include a blind test at normal playback speed. Report missing evidence.

Hash the reviewed candidate and keep its matching manifest, rollback identifier, version notes, local test results, reviewer verdict and explicit release scope together. Confirm the hosted manifest and resources, start a fresh session, and replay the critical action. Roll back a failed deployment using the known-good archive. Keep code publication and third-party submissions separate from permission to update the game site.

## Read-only Blender check

Use exact names or unambiguous prefixes. This checks the stored mesh before modifiers, part by part in local coordinates. List only intended closed solids. Exclude hair cards, open garments and stage geometry. Adjust the names to the character. The optional quad and intersection tests are suitable for a small closed control mesh.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/audit.py -- work/cat.blend --objects Body Nose \
  --quads --intersections --report work/audit.json
```

For a dense master omit --intersections unless memory allows enumerating overlapping pairs. Omit --quads for a legitimate triangle mesh. Zero means the selected checks passed. Read the JSON for test coverage. Verify the expected topology and component count for each asset separately. Check the evaluated mesh in motion and intended inter-part contacts in the host application.
