# Hummer on Campus · Project archaeology

This file records why the game works the way it does. For the live checklist and recovery instructions start in [HANDOVER.md](HANDOVER.md).

## Origin

Ash brought two creative starting points, [Cubbon Park by Pracosm](https://pracosm.itch.io/cubbon-park) and [rea](https://github.com/morluto/rea). The brief became a clean-room project immediately. The team wrote its own game code, models, routes, animation and encounters. The original proposal featured a raccoon. Ash then chose Hummer, his small five-year-old half-Persian, and supplied photographs, an illustrated turnaround and videos. Cubbon Park deserves explicit credit for the initial inspiration of an animal roaming a familiar place. This game’s particular story is arranging a sunset nap by greeting five cats on their terms.

## Dated checkpoints

| Commit | What became possible | Why it matters |
| --- | --- | --- |
| `aa40771` | First campus, title, procedural cat and pose export | A browser sketch established the coordinate system and pose vocabulary. |
| `a759d5f` | Skinned Blender body, sound and ledge catches | The animation rig and the controller began sharing contact events. |
| `f7ccd14` | Playable Sunset Catnap, journal, perches, portrait viewer | The five invitations and ending became a continuous, saved game. |
| `f5c870e` | Measured layout, six rooms, camera and turn work, combos, groom and a private shared-walk prototype | Recovery point before splitting the single-player build. It also captures the gameplay surrounding the reported library alley. |

Use `git log --follow -- src/cat.js` for the rig and `git show --stat <commit>` for related changes. Most early work landed together. A later measurement in a document may describe a different stage than an older screenshot.

## What owns what

| Question | Source of truth | Frequent mistake |
| --- | --- | --- |
| Where is the player? | `src/layout.js`, `scale.js`, `world.js`, `doors.js`, `rooms/` | Map coordinates and simulation units differ. One simulation unit represents 0.60 m. The gate span sets the map scale to 358.2 m. |
| Can he get there? | `src/physics.js`, `perches.js`, `adventure.js`, `trails.js` | Visible gaps can have a solid box or garden border. A marker can point straight through a wall. Test the actual walk in both directions. |
| What drives a pose? | `src/game.js`, `cat.js`, `articulation.js`, `grounding.js`, `tail-contact.js`, `temperament.js` | A clean still can hide floating paws. Test turn, braking, landing and interruption in motion with a real motor. |
| Where does the head come from? | `src/skull.js`, `nose.js`, runtime eye and coat materials in `cat.js` | Enlarging pupils or triangle counts alone cannot fix a narrow muzzle or an incorrect jaw. Compare matching camera views. |
| Which mesh ships? | `src/hummer.js`, `model/hummer-coat.glb` and `model/coat-atlas.webp` | The runtime has its own shader and rig. A studio render cannot substitute for a browser screenshot. |
| Who controls the lens? | `src/camera.js`, `lens.js`, `controls.js` | Automatic wall avoidance can silently change the meaning of forward. Manual look must take priority. |
| What persists? | `src/progress.js`, `combos.js`, `main.js` | Journal key `hummer.campus.v1` includes a physical-coordinate migration. Apply it once. Saves are tied to the browser origin. |
| What does a player see? | `index.html`, `main.js`, `menus.js`, `hud.js`, `score-hud.js`, `journal.js` | Unsolicited tips and invisible move labels both create friction. Test the first minute without a populated save. |
| What is optional? | `vite.config.js`, `src/solo.js`, `sharing.js`, `visitors.js`, `walk.js`, `server/` | The private prototype places the local Hummer beside anonymous visitors with other coats. It must stay out of the solo bundle. |

## Character evidence

The most reliable identity cues are a lean adult under a loose white coat, a dark divided forehead with a white blaze, wide-set almond eyes, a pink dimensional nose, asymmetric tabby marks, a marked foreleg and a heavy, dark-tipped ringed plume. Avoid kitten eye proportions, a fixed smile, thickening the torso to simulate hair, and an identically sweeping tail in every state.

| Owner footage, in order supplied | Useful observation | Limit |
| --- | --- | --- |
| 1 · blanket | Alternating loads, head lift and shoulder action | The bedding hides contact depth. |
| 2 · window | A quiet tail hanging below the support | The tail tip and paw line are partly hidden. |
| 3 · tunnel | Attention changes while the white cat crouches | Another cat is present. Do not mix their tracks. |
| 4 · sofa | Two flank pulls, one forepaw plants before the other, a small mouth opening on recovery | The camera moves. Stabilize against the support. |
| 5 · play, 34–38 s | The tip sweeps under a nearly still rump, the chest drops, the root lifts and the tip curls late | A single camera constrains projected timing and shape. Depth needs a rig assumption. |
| 6 · standing then sitting, 55–70 s | Belly clearance and shoulder markings, then a head turn while seated | Hair changes the visible silhouette. Keep the planted leg geometry stable. |
| 7 · corridor | A short turning stride seen from above | The end of the turn leaves frame. |

Compare the profile, front, back and head against the owner’s turnaround, plus a matching photograph. Use blinded variants and held-out frames where available. An embedding similarity score can reward a matching background or pose. Record it separately from facial landmarks, contact error, gameplay readability and the owner’s opinion. Do not label a projected curve as 3D motion capture.

## Rebuilding and boundaries

The optional `sh model/build.sh` exports bind data, runs Blender, builds and bakes the coat and validates the result. Set `BLENDER` to a local executable if needed. It can change tracked assets. Use a scratch checkout for experiments. The owner-approved illustrated study is a working art input. Keep private photographs and source videos outside the shipped build.

The university inspired the setting. South Campus landmarks, building forms and distances were checked against public references. The north campus is outside this map. The AC 02 shortcut, activity details, interiors and the reading shelf are interpretations. The game carries no institutional endorsement. [Campus evidence](design/CAMPUS-AUDIT.md) distinguishes measured distances from art direction.

The private network work has a consent boundary, temporary room assignment and a solo fallback. A local build can test it later. The current launch candidate concentrates on the complete single-player route. Nothing in this history authorizes public release.
