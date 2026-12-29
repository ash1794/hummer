# Unity Spark • Hummer on Campus

The Spark edition is a separate Luau implementation of the released Unity Web 1.2.0 game. The existing website, saves and other listings keep their current builds. Spark handles input, rendering, camera, animation, local storage and audio. Only game exports go into the editor. Never drag the checkout, the Unity project, review captures or source footage into it.

## Fast path for the existing project

Run these commands from the game root. Each command prints the revision it prepared and what needs to change.

| Change | Command |
| --- | --- |
| Controls, play rules, camera, menus, storage or sound mixing | `node Spark/native/sync.mjs code` |
| Hummer’s fitted mesh, groom, eyes or animation bake | `node Spark/native/sync.mjs hero` |
| Static campus and room art | `node Spark/native/sync.mjs areas` |
| Updated Unity resources, including collision, student rigs or audio clips | `node Spark/native/sync.mjs full` |
| Package, simulations, original motor comparison when available and rendered Hummer checks | `node Spark/native/sync.mjs check` |

1. Use the **Hummer on Campus** project in [Unity Spark](https://spark.unity.com/). The operator receipt is local. On a new machine first compare the existing editor assets and script with the intended release.
2. If there are changed assets, drag the **contents** of the printed Assets folder into Project. Spark can keep two assets with exactly the same filename. Verify the new one by size and binding. Replace only the affected scene instance or property. The previous copy must show zero scene references before removal.
3. If the component changed, open the **existing** HummerGame script, replace its entire contents with the generated HummerGame.luau file, and save once. Preserve the six inspector properties. Play after the import and compilation finish. No game logic needs to be entered through chat.
4. Check the actual editor at 16:9 and 9:16. Verify the home art, touch and keyboard round, automatic first phone shot, final group, score after restart, journal, Chai, a room, a bandana, and a groom to idle transition. Check the phone estimate and console. Emulation leaves a real phone run outstanding.
5. Only when the tested revision matches, record it with `node Spark/native/sync.mjs accepted REVISION`. That command records an asset and script baseline **on this machine**. It never accepts terms or publishes. A subsequent unchanged build must report zero changed imports and an unchanged script. Keep the generated receipt with local recovery evidence.

## Clean build

Use the same Unity game resources as the current release. The Unity generated Resources and the seven fitted runtime files are required. Follow the [character assembly instructions](../model/unity/README.md) if the local packet is missing. The public source alone may lack private authoring inputs.

Install the root dependencies and the local Spark package. Supply the Luau CLI tools under `checks/spark/bin`. The native bake uses the Unity 6000.7.1f1 Mono compiler, NumPy, SciPy and Pillow. Set `UNITY_APP` for another editor path or `SPARK_PYTHON` for another Python environment. The local Chrome check uses Playwright. The motor comparison can use the original Unity oracle indicated by `SPARK_REPLAY`.

~~~sh
npm ci
npm --prefix Spark ci --ignore-scripts
node Spark/native/sync.mjs full
~~~

The first import contains 24 reviewed files. Keep the human-readable receipts and script outside the asset drop. The [file support guide](https://docs.unity.com/en-us/unity-spark/create/assets/add-files/supported-file-formats) describes supported types. Regular Unity projects depend on C# and shaders that the [Spark runtime](https://docs.unity.com/en-us/unity-spark/intro/limitations) cannot run.

## Initial scene bindings

Use one scene with a Camera, a Directional Light and a screen-space UI Canvas. Remove the starter character and turn off its FollowCamera. Use one script called HummerGame on Camera. Four AudioClip properties bind garden, golden-hour, purr and Moments to garden, golden, purr and moments. Two Font properties bind Heading and Reading. Under UI Canvas keep a Text object, Image with Journal.png, Image (1) with Cover.jpg and an untextured Image (2). The host clones these templates and suppresses the originals.

Place one instance of each of the sixteen GLBs at scene root with its imported filename. Dragging onto empty hierarchy space avoids accidental parenting. Runtime placement resets each transform. The Ashoka asset groups the campus and six interiors. Details contains Wing, Trail, Halo and Contact. The rest are Hummer, five friends and eight students. Leave student animation rigs generic. A preflight diagnostic is available from `node Spark/native/pack.mjs --trial`. The diagnostic is for a private editor check only. Restore HummerGame.luau before play or release.

## Release

Choose Playground and use Cover.jpg in Edit covers. Check the cat’s eyes and ears in the square and tall crops. The default editor capture can show unrelated staging geometry. Use 3D casual and confirm touch controls. Scores stay on this player’s device. This version has no ad, payout, shared leaderboard or external analytics integration. Photo mode gives an unobstructed view for a device screenshot.

[Sending to Playground](https://docs.unity.com/en-us/unity-spark/publish/send-to-playground) shares Spark project data with Google for review. Keep account consent and the age-rating questionnaire with the owner. A successful transfer is still a private draft until the separate Playground publication has completed. For future changes use **Update Playground** for this project. Record the public link, evidence and build revision separately from the website release.
