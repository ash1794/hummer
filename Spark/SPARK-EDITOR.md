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

## Clean build from Git

The reference build uses Apple Silicon, Node 26.8.1 with npm 11.19.0, uv and an installed Unity 6000.7.1f1 editor. The verification run used Google Chrome. Set `UNITY_APP` to the full path of Unity.app if it is outside the standard Hub directory. Start from a fresh clone with the editor closed. The recovery command reinstalls npm dependencies in that checkout.

~~~sh
git clone --single-branch --branch spark/1.2.0-f0445bd75976c0d0 https://github.com/ash1794/hummer.git hummer-spark
cd hummer-spark
bash Spark/native/reproduce.sh
~~~

[The recovery script](native/reproduce.sh) checks the Luau 0.751 download, creates a Python 3.13.13 environment with pinned dependencies and regenerates all seven Unity resource groups. It uses the fitted runtime files tracked in `Unity/Assets/Hummer/Fitted/Resources`. The script generates fresh movement inputs, checks C# and Luau replays, builds the game, runs the simulation and visual checks, then compares all 25 files with the [1.2.0 checksums](native/1.2.0.sha256). Expect revision `f0445bd75976c0d0`. Asset processing on other platforms or with different dependencies may give different bytes. Investigate differences before replacing an approved artifact.

A clean rebuild produces two things to take to the editor.

* `checks/spark/drop/` contains the 24 assets. Select the files inside it.
* `checks/spark/bake/HummerGame.luau` contains the complete Camera script.

The Unity web game and native Spark package can reuse the checked-in runtime art without personal photos or raw video. Sculpting again from the original references is a separate [authoring workflow](../model/unity/README.md). The hosted editor scene, account settings, releases and age-rating declarations belong to their platforms. Recreate the scene bindings below after losing access to a project. The build commands do not sign in, change a public build or record an editor verification.

For new development, clone branch `port/spark-120` instead of the release tag. Run `node Unity/sync.mjs` with `HUMMER_PYTHON` set to the absolute path of `checks/spark/venv/bin/python` when the source exports change. Then use the fast path above. The checksum file describes this specific 1.2.0 import and stays with that version.

The first import contains 24 reviewed files. Keep the human-readable receipts and script outside the asset drop. The [file support guide](https://docs.unity.com/en-us/unity-spark/create/assets/add-files/supported-file-formats) describes supported types. Regular Unity projects depend on C# and shaders that the [Spark runtime](https://docs.unity.com/en-us/unity-spark/intro/limitations) cannot run.

## Initial scene bindings

Use one scene with a Camera, a Directional Light and a screen-space UI Canvas. Remove the starter character and turn off its FollowCamera. Use one script called HummerGame on Camera. Four AudioClip properties bind garden, golden-hour, purr and Moments to garden, golden, purr and moments. Two Font properties bind Heading and Reading. Under UI Canvas keep a Text object, Image with Journal.png, Image (1) with Cover.jpg and an untextured Image (2). The host clones these templates and suppresses the originals.

Place one instance of each of the sixteen GLBs at scene root with its imported filename. Dragging onto empty hierarchy space avoids accidental parenting. Runtime placement resets each transform. The Ashoka asset groups the campus and six interiors. Details contains Wing, Trail, Halo and Contact. The rest are Hummer, five friends and eight students. Leave student animation rigs generic. A preflight diagnostic is available from `node Spark/native/pack.mjs --trial`. The diagnostic is for a private editor check only. Restore HummerGame.luau before play or release.

## Release

[Public listing](https://playground.google/g/riOL6H) · 29 December 2026 · IARC 3+

Choose Playground and use Cover.jpg in Edit covers. The title is **Hummer on Campus**. The original description was

> You’re Hummer. Eight students have 45 seconds to get to class. Get into every photo before the bell, or wander Ashoka and gather five cats for a sunset nap.

Check the cat’s eyes and ears in the square and tall crops. The default editor capture can show unrelated staging geometry. Use 3D casual and confirm touch controls. Scores stay on this player’s device. This version has no ad, payout, shared leaderboard or external analytics integration. Photo mode gives an unobstructed view for a device screenshot.

[Sending to Playground](https://docs.unity.com/en-us/unity-spark/publish/send-to-playground) shares Spark project data with Google for review. Keep account consent and the age-rating questionnaire with the owner. A successful transfer is still a private draft until the separate Playground publication has completed. For future changes use **Update Playground** for this project. Record the public link, evidence and build revision separately from the website release.
