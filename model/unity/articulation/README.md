# Fitted ear, jaw and tongue motion

This source plugs into the isolated fitted player at `ad573fe`. It uses the
existing 116 actor matrices before the 87-handle fit. Articulation acts in
sculpt space before skinning. The mouth stays connected to the muzzle along
every perimeter edge. The tongue is a morph of the recessed lip surface.
Its interior triangles lengthen substantially at full extension.

## Export

In `export_fitted.py`, import `mouth` from `articulation.mouth`. Inside
`geometry`, add the following immediately after
`shapes(body, keys["body"], src, uv["f"])` and before constructing `pieces`.

```python
body, src, triangles = mouth(body, src, triangles)
```

In `coat/export_coat.py`, import `keep_follicles` from `articulation.mouth`.
After filtering the moving lid triangles inside `build`, use
`keep &= keep_follicles(tri)`. The coat receives the smooth jaw rotation.
Hair on the moving lip itself would remain in front of the mouth.

Rebuild the packet. The 148-byte layout stays fixed. The lip adds 1,026
vertices and 2,052 triangles. Its new entries in `sources["body"]` identify
the nearest original corner. Never replace their interpolated coordinates
by looking up that corner. Both the blink and mouth keys inhabit the same
attributes and require the branch below.

## Runtime

In `FittedSurface.cs`, add `internal readonly FittedArticulation Articulation;`.
Right after creating the material, assign
`Articulation = new FittedArticulation(surface);`. In each of `FittedCoat.cs`
and `FittedWhiskers.cs`, add the following method to the material owner.

```csharp
internal void Articulate(FittedArticulation pose) => pose.Bind(material);
```

In `FittedPlayback.Update`, immediately after the actor matrices are built,
run these calls once per pose, including the first pose and interrupted takes.

```csharp
surface.Articulation.Apply(actor);
locks.Articulate(surface.Articulation);
whiskers.Articulate(surface.Articulation);
```

Set `surface.Articulation.MouthEnabled = false` before these calls to isolate
ear motion. Offline trials that only supply a skin palette have no local
expression. Supply the corresponding actor frame to exercise articulation.
The trial installer already stages the C# and HLSL files recursively.

## Shader integration

Add `float4 _FittedEarL, _FittedEarR, _FittedJaw;` to the per-material
buffer in the skin, coat and whisker shaders. Include
`../articulation/FittedArticulation.hlsl` after the buffer in the skin shader
and `../../articulation/FittedArticulation.hlsl` in the two nested shaders.

In `FittedSkin.shader`, replace the existing blink, position and normal setup
in `Resolve` after loading the three rows with the following code. Keep the
cofactor calculation and use `tanDir` for all three tangent row products.
All depth and shadow passes share this function.

```hlsl
float4 blink = v.feature.w > 2.5 ? float4(0.,0.,0.,0.) : _FittedBlink;
float3 rest = v.p + v.blink1*blink.x + v.blink2*blink.y + v.blink3*blink.z;
float3 normal = lerp(v.n,v.shutN,blink.w);
float3 tanDir = v.tangent.xyz;
FittedArticulate(rest,normal,tanDir);
FittedLip(rest,normal,v.feature,v.blink1,v.blink2,v.blink3,v.shutN);
float4 q = float4(rest,1.);
p = float3(dot(x,q),dot(y,q),dot(z,q));
```

Leave `o.feature = v.feature;` intact. Immediately before lighting the body
pigment, call `pigment = FittedMouth(pigment,i.feature.xyz);`.

In the coat's `Grow`, move the existing `raw` declaration above the position
transform and articulate the rest point first. Keep the existing cofactor
calculation with the updated `raw`. Use `float4(direction,0.)` in the axis
transform. Leave the width and ribbon calculations alone.

```hlsl
float3 raw = v.normalWidth.xyz*2.-1.;
float3 direction = v.axisKnot.xyz*2.-1.;
FittedArticulateRoot(rest,raw,direction,v.position-v.freeEnd);
float3 p = mul(skin,float4(rest,1.));
```

In the whisker's `WhiskerVertex`, call
`float3 t = 0.; FittedArticulate(p,n,t);` before applying the head rows.
In `DepthVertex`, use `float3 n = 0., t = 0.; FittedArticulate(p,n,t);`
at the same point.

## Independent geometry check

From the game root with Python, NumPy, SciPy and Clang, run the first command
without any local character data. The second also checks a fitted expression
and recorded joint matrices.

```sh
python3 -B 'model/unity/articulation/Tests~/check.py'
python3 -B 'model/unity/articulation/Tests~/check.py' --recorded "$CAGE" "$NEUTRAL" "$TRACKS" --full-mouth
```

The check compiles the actual HLSL vertex math as C++ with vector swizzles.
It reconstructs controls independently from the recording, checks the welded
perimeter and a deliberately corrupt blink, and tests surface intersections
at sampled poses and between adjacent samples. Full mouth mode includes
all active jaw samples and transitions. The 64 neutral whisker root exits
and ears are sampled. This covers local head geometry. Check the compiled
Unity material, moving whiskers, coat, paws, floor and full-body playback
in the integrated trial before judging the result.
