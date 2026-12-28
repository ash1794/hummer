# Hummer model for Spark

At the game root, use the installed project dependencies and the generated Unity resources. If the Unity archive has not been staged, run [the existing sync](../../Unity/Assets/Hummer/Character/README.md#build-a-player) first.

```sh
node Spark/tools/hero.mjs
node Spark/tools/hero-check.mjs
```

The exporter reads `Unity/Assets/Hummer/Generated/Resources/HummerHero.bytes`. It writes a self-contained `checks/spark/assets/Hummer.glb` and the clip names, loop points in seconds and validation report in `checks/spark/hero.json`. Rebuild the companion models after changing the hero. The second command opens a local-only Chromium renderer, samples all 49 clips, checks eye winding and tail segments, and writes `checks/spark/hero-check.png`. The sheet shows a three-quarter portrait and a side view, walking and running, washing and rising, then sitting and lying down.

## Scene conventions

- Use scale 1. The model uses metres, +Y up, +Z forward and the same X reflection as the campus export. Put the root on the ground. Movement and ledge travel are driven by the motor.
- The body and details share 116 joints, including 29 tail anchors, with distinct inverse binds. Use vertex colors for both `Coat` and `Features` and the embedded image for `Iris`. The two eyelid planes keep their corrective transforms.
- Hide the skinned node `Hummer_Bandana` unless the save has a cloth selected. The fabric starts with `Sky`. Recolor its material with an sRGB wardrobe swatch, preserving the vertex shading. This mesh is visible by default in a plain GLB viewer.
- Use the original clip names. `idle`, `walk`, `trot` and `run` loop from the start. `sit`, `nap`, `loaf` and `hang` have an entrance. Their `extras.loopStart` is the start of the repeatable section. A negative loop start means play once. The archive retains all authored takes, including legacy poses. A stored pose does not enable a corresponding gameplay command.

## Fidelity checks before replacing any player

Compare the coat, face, eyelid closure, tail, grooming, gait and a held jump in actual Spark. Check cresting a ledge and contact on slopes. This conversion bakes an approximation of the Unity fur pigment, neutral gaze and the upright tail response for walking, running and idle takes. Live pupil response, optional portrait guard hairs, reactive whisker and strand shaders, world-space foot placement and the pressed-coat slider need separate runtime treatment. The portable material uses a grayscale cloth weave and tint. A successful Chromium render does not establish Spark device performance or shader parity.
