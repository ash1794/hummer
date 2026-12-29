# Hummer on Campus

[How we built Hummer · changelog](CHANGELOG.md)

[Play Hummer on Campus](https://hummer.ash1794.me/). The website runs Unity Web 1.4.0. Progress stays in the current browser and is separate from the earlier Three.js save.

Eight students are on their way to class. Hummer has 45 seconds to get them all into his photo.

**Late to class** starts the clock when you move, jump or pose. Jump in front of the first pair. Hummer sits down by himself. Watch his ear turn and his eyes find the phone. The live print freezes when the shutter fires. If you walk away early, come back and sit for the photo. The second pair steps apart. Jump nearby, then press **R** or tap **Lounge**. The student crouches and catches Hummer’s curled paws as he settles. If you sat down instead, try Lounge without jumping again. On the keyboard, **X** also performs the gold action. After the first portrait you can also run, hold Jump and release to fly past a pair. Get all eight to stop the clock. Save the picture or send someone your score to beat.

**Adventure** ends with a sunset nap at the amphitheatre. Follow the paw prints and use each gold move to invite five cats. Chai is on Mess Lawns, Toofan is at the Dhaba, and Footnote has claimed a library shelf.

**Free roam** lets you explore without a timer. Stop beside Chai and wait for her to say hello, or meow first and listen for her answer. Find butterflies and earn coins for bandanas. Switch between Adventure and Free roam with the mode button or the O key. They share one journal and wallet.

**[Scent trails](design/LEAF-ROUNDS.md)** starts in Free roam. Watch for the gold cue, then press **F** or tap **Pounce** to pin the leaf. Press **X** or tap the patch name to face it. Three pins mark one place. Nap after three places or go for all six. The **Trails** button or **N** opens route choices, coin prices, practice without rewards and **Just roam**.

**Camera and movement** · Use WASD or the arrow keys. Hold a diagonal to turn into it. Hold left or right a little longer to turn from a sidestep. A tap moves Hummer without swinging the camera. Drag to look around, or press X to face the tracked goal. At a doorway, use B or Enter to go inside. The timed photo lane keeps its own framing. Tap Space for a short hop or hold and release for a longer leap.

**Touch controls** · Steer with your left thumb and drag on the world with your right to look around. The nine moves sit along the bottom in both orientations. Jump keeps its own button. Tap the target to turn toward the next waypoint.

An independent, unofficial fan game by [ash1794](https://ash1794.me/). Ashoka University, Sonipat inspired the setting and has no role in production or endorsement. The player supports keyboard and touch. The current phone checks use emulation.

The official website uses self-hosted Plausible to count visits and [game milestones](Unity/Web/README.md#website-play-counts). Photos and save files stay on your device. Enable Do Not Track or Global Privacy Control to opt out. Local and portable builds omit site measurement.

## Run Unity locally

Use the editor release in [ProjectVersion.txt](Unity/ProjectSettings/ProjectVersion.txt) with Web Build Support. Run `npm ci` and `node Unity/sync.mjs` from this directory, then open the `Unity` folder as the editor project. Use `node Unity/cli.mjs check` and `node Unity/cli.mjs web` with that project closed in the editor. [Build, package and test](Unity/Web/README.md) the Web player before distributing it. See the [distribution plan](ops/UNITY-DISTRIBUTION.md) for the portable builds.

Use `npm run test:unity` for the fast source, packaging, shader and analytics checks. The [engineering review](design/ENGINEERING-REVIEW.md) maps each finding to its regression check. The [Unity verification commands](Unity/Web/README.md#verification) include native play, a simulated phone, faulty inputs and a local rehearsal of the packaged release.

### Earlier browser implementation

The following command starts the frozen Three.js implementation for reference. It also supplies the shared campus, motion and artwork used in the Unity export.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the address Vite prints.

## Playing the game

Choose a mode to play or **Meet Hummer** for a closer look. **Adventure** resumes the story even after a session in **Free roam**. Progress belongs to this browser and origin. When storage fails the game can still continue for the session.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Walk or run | WASD or arrows, hold Shift to run | Push the stick further to run |
| Look or face the goal | Drag the view or press X | Drag the view or tap the marker |
| Jump in Unity | Tap Space for a hop or hold and release to leap | Tap Jump or hold and release it |
| Enter or leave a room in Unity | B at a doorway | Tap the door prompt |
| Find every move | Q shows move names | Tap Moves |
| Invite a friend | Use the move in gold | Tap the nearby invitation |
| Explore | M for the journal, O to switch modes | Map or the mode button |
| Review a photo | V, then Space | Camera, then shutter |

Touch controls appear on the first tap. In Settings, choose **Touch pads on** to keep them visible while using a keyboard or to steer with the mouse.

Choose **Save** to keep the full frame as a JPEG or **Retake** to return to the camera.

**Free roam** pauses invitations and the ending. Link cat moves, visit six rooms, find thirty butterflies and climb six perches. Each new butterfly earns 5 Meowcoins. A first climb or room visit earns 15. Each discovery pays once across both modes. Equip Brick at 30 coins in Pause. Take a picture or leave Hummer in the sun to wash. After sunset, save a group photograph, review your best line or keep exploring.

The Dhaba has one spare stool. Try a meow and a sit there. In the library, see if anyone minds when you fall asleep on an open book.

The default game is single player. It does not require a sign-in, a relay or an external asset host. Scorecards are made locally and the player chooses whether to save or share one. [Shared walks](server/README.md) are a separate opt-in development experiment.

## Character pipeline

Unity 1.2.0 introduced a [fitted body, face, coat and whiskers](Unity/Assets/Hummer/Fitted/). The seven runtime assets are checked into the repository. Their checksums are in [preflight](production/preflight.mjs). The original rig still supplies the pose. In 1.4 a [rest correction](model/unity/balance/README.md) keeps the hind paws tucked during low rests and transitions. The companion cats and the earlier browser edition keep their original appearance.

For a fresh bake of the base rig, run `node production/blender.mjs --status` then `node production/blender.mjs`. The bake checks a separate staging directory. Review the bind and the side, rear and face captures before an explicit `--install`. Follow the [Unity character guide](Unity/Assets/Hummer/Character/README.md) to export the rig and motion, compare poses and build a player. Keep private reference media and generated editor files out of Git.

## Check the earlier browser build

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 5275 --strictPort
```

In a second terminal, with Chrome installed, run the checks against the same build.

```sh
node tests/release.mjs dist --url http://127.0.0.1:5275/
node tests/player.mjs http://127.0.0.1:5275/ touch desktop
node tests/sunset.mjs http://127.0.0.1:5275/
node tests/player-butterflies.mjs http://127.0.0.1:5275/
node tests/narrow-controls.mjs http://127.0.0.1:5275/
```

The commands above exercise the earlier Three.js files in `dist/`. Use the [Unity verification guide](Unity/Web/README.md#verification) for the live game. Browser emulation covers input and layout. Hardware performance needs a handset. See the [handover](HANDOVER.md), [project history](ARCHAEOLOGY.md), [campus audit](design/CAMPUS-AUDIT.md) and [review protocol](design/REVIEW.md).

## Review Hummer in Blender

The game mesh and groom drive the studio views. With Blender 4.5 LTS and the project dependencies installed, run either command from the project root. Set `BLENDER` to the executable if it is outside the default search path.

```sh
sh model/build.sh --studio --bare --views portrait,profile,side,rearquarter
sh model/build.sh --studio --scarf sky --views threequarter,side
```

Each run writes PNGs in `checks/` and replaces the local `model/Hummer.blend` with a static Cycles scene. Use the browser and Unity players to assess deformation, shadows and motion. The studio scene and personal references stay out of the game download.

### Editable movement study

To inspect the same cat in motion, build a separate file from the staged skin and a 60 Hz recording of the live joints. In Blender, scrub the timeline markers for the first lick, paw wipe and rise. Render with F12 to see the fitted coat and eyes. The saved scene uses native bones, keys and geometry nodes. No script needs to run when you open it.

```sh
sh model/build.sh --studio --motion --bare
"${BLENDER:-blender}" -b model/build/Hummer-motion.blend --python-exit-code 1 -P tests/studio-motion.py -- --all
"${BLENDER:-blender}" -b model/build/Hummer-motion.blend --python-exit-code 1 -P model/render-study.py -- checks/wash
ffmpeg -framerate 60 -start_number 1 -i checks/wash/f%04d.png -an -pix_fmt yuv420p -c:v libx264 -crf 16 -movflags +faststart checks/wash.mp4
```

The test opens the saved file independently, compares the joints, eye controls and deformed skin with the game and measures strand lengths, follicle attachment and floor clearance. Omit `-- --all` to check selected frames. Keep the staged inputs alongside the test.

The render produces the odd frames first for a half-rate review, then fills the gaps. Run the render command again to resume the same scene. A changed scene or render configuration needs a fresh output folder. Pass `--frames 1,251,327,696` after the directory to render just those samples. The motion scene is an offline study. The game ships the lighter fitted locks.

## Credits and provenance

- [Cubbon Park by Pracosm](https://pracosm.itch.io/cubbon-park) inspired the idea of seeing a familiar place at animal height. [rea](https://github.com/morluto/rea) was also an early reference. The game was built independently. No code, levels, models, graphics, audio or other assets were imported from either project.
- Hummer is a five-year-old half-Persian. His owner's photographs, videos and illustrated character study informed his proportions, markings and motion. The model, rig, shaders, animation, UI and world were made for this game. Only numerical observations from the private footage are used in the motion fits.
- The gate spacing sets the scale of a stylised South Campus. We consulted the [official campus diagram](https://www.ashoka.edu.in/wp-content/uploads/2025/05/Convocation-Campus-Map.pdf), [virtual tour](https://iviewd.com/ashokauniversity/), [Perkins Eastman](https://perkinseastman.com/projects/ashoka-university/), [Ashoka campus stories](https://www.ashoka.edu.in/10-things-to-do-once-you-are-on-campus/), [Architectural Digest India](https://www.architecturaldigest.in/story/at-ashoka-university-a-sculptural-bamboo-structure-weaves-through-the-trees/) and [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer). No imagery, map tiles or source models from these references ship with the game.
- [Campus traditions](https://www.ashoka.edu.in/the-only-ashoka-bucket-list-you-will-need-this-year/) and [student accounts of friendship](https://www.the-edict.in/post/over-dhaba-chai-and-laundry-friendship-at-ashoka) informed the small encounters. The characters, conversations implied by the animation and cat antics are fictional.
- The title and the postcard use two original OpenAI-generated illustrations. The scorecard adds local progress to the second illustration in your browser. The original music, ambience and vocal samples were made with Sound.
- Three.js and bundled build helpers use permissive licences. Newsreader and Atkinson Hyperlegible Next are packaged locally under the SIL Open Font License. See [third-party notices](public/licenses.txt).

The source is public for inspection. The game and its original art, audio and code have no open-source license. Third-party software and fonts keep their respective licenses.
