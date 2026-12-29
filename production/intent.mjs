// One route from a player promise to the work and evidence that protect it.
// Every executable test has a home. A cross-cutting test may serve several promises.
export const vision='Recognise Hummer in his first few steps. Make a class late in 45 seconds, share the photo or learn Ashoka by stalking leaves and choosing where to nap.'
const words=s=>s.trim()?s.trim().split(/\s+/):[]
const area=(title,files,stop,review,unit,play='',ship='')=>({
  title,files:words(files),stop,review,unit:words(unit),play:words(play),ship:words(ship)
})
export const promises={
  likeness:area('A small adult Hummer, recognisable on a phone',
    'Unity/Assets/Hummer/Character/ Unity/Export/hero Unity/Assets/Hummer/Runtime/UpscaleStatus model/ src/cat src/whiskers src/hummer src/tail src/plume src/skull src/nose src/coat src/guard-hair src/studio src/lens src/fsr src/atmosphere src/feline/',
    'Stop a mismatched bind, missing ink, oversized head, tucked hock, a suspended resting pose or a permanently puffed tail before replacing the asset.',
    'Match the front, both profiles and pressed coat to the private references. Check eyes, lips, nose depth, ruff direction and ears in light and shade. Watch Hummer look towards Chai and settle his tail as he runs. Compare the same coat in the studio, on campus and at sunset.',
    'authoring-bind guard-hair coat-anchors ruff-fit identity stance resting-contact paws face-registration face-detail jaw-registration eyelids ear-contact tail-silhouette mandible haunches shoulders hummer-motion sit actors','lighting','coat-cache'),
  motion:area('Let the paws carry the turn and the tail finish it',
    'Unity/Assets/Hummer/Character/ Unity/Assets/Hummer/Movement/ Unity/Assets/Hummer/Runtime/CampusGame src/game src/runtime/ src/paw-contact src/simulation src/feline/ src/cat src/physics src/grounding src/plume src/tail src/actions src/temperament src/articulation src/grooming src/sit src/perch-rest src/side-wash src/social-wash src/field-roll src/butterfly-play src/audio src/actors',
    'Reject foot slip, pivot turns, identical tail timing, floating paws, a buried muzzle, skipped contacts or a reward from an idle action.',
    'Watch start, reverse, run, climb, miss, landing, long stretch and wash at normal speed and in silence. Then check sound against contact.',
    'actions approach butterfly-play field-roll grooming-rig hummer-motion locomotion loose-plume tail-silhouette perch-rest play-audio plume plume-perches side-wash side-wash-rig sit social-wash walking-turn simulation-clock',
    'actions-browser butterfly-play-browser loose-plume-camera perch-rest-browser replay simulation-browser'),
  control:area('Reach the left edge as easily as the right and keep Hummer in frame',
    'Unity/Assets/Hummer/Runtime/Hud Unity/Assets/Hummer/Runtime/FollowView Unity/Assets/Hummer/Runtime/PlayerInput index.html src/cover src/game src/runtime/ src/main src/controls src/camera src/hud src/icons src/lens src/menus src/style src/play src/loading src/layout src/score-hud',
    'Reject a hidden mode or goal, a clipped How to play button, a one-sided stick, a first-step speed jump, an obstructed hang or a marker across the face.',
    'Read Modes, Keyboard and Touch without scrolling. Check the labelled Jump button, up to three touch shortcuts and all nine moves under All. Use two thumbs on a real phone. Walk left, turn near a wall, climb, rotate the screen and resume. Look for jolts and unreadable prompts.',
    'touch-left touch-pace camera-benches camera-reading camera-rest camera-steering camera-swimming walking-turn',
    'touch-pace camera-rest-scenes tracker-clearance required-catch progression roam-moves','player-ui narrow-controls reach-browser title-browser player'),
  campus:area('Familiar places invite feline detours',
    'Unity/Assets/Hummer/Campus/ Unity/Assets/Hummer/Adventure/PitchBall Unity/Export/courtyards Unity/Export/catnap Unity/Export/campus Unity/Export/ground src/rooms/ src/architecture src/atmosphere src/doors src/dhaba src/garden src/grounding src/journal src/layout src/lawn src/life src/paving src/perches src/physics src/props src/scale src/students src/trails src/trees src/world src/campus-props src/campus/',
    'Block a broken route, invisible obstacle, decorative perch without a landing, or ledge that cannot be left.',
    'Follow a normal route through Mess Lawns, the Dhaba, Sunken Field, library and amphitheatre. Land on a garden seat and catch the library ledge. Ask a campus player what they recognise and which path feels false.',
    'unity-campus-shader campus-props lawn dhaba toofan approach player-perches required-catch camera-benches camera-reading','campus-routes campus-memories lawn-browser player-journal player-perches required-catch'),
  class:area('Eight students and a class photo in 45 seconds',
    'Unity/Assets/Hummer/Class/ Unity/Assets/Hummer/Runtime/ClassSnapshot Unity/Assets/Hummer/Runtime/CampusSound Unity/Assets/Hummer/Runtime/Memories Unity/Assets/Hummer/Runtime/Hud Unity/Assets/Hummer/Runtime/PlayerReview Unity/Assets/Hummer/Runtime/CampusGame Unity/Export/students.mjs tests/studio/unity-touch.mjs tests/studio/touch-layout.mjs tests/studio/unity-sound.mjs tests/studio/unity-visuals.mjs src/bell src/class src/late src/audio src/students src/controls src/game src/main index.html tests/late/',
    'Stop an automatic clock start, repeated-input win, mismatched guest, clipped portrait, lost record or change to the adventure.',
    'Wait on the lawn on a small phone. In Unity, jump once beside the first pair. Watch Hummer sit, turn one ear and look into the phone before the live print freezes. Listen for the sleeve before his ear turns. Walk away early and recover with Sit. Only a scored picture gets a shutter. The bell marks time running out and all eight earn a purr. Approach the next pair in portrait. See both students. Jump and wait, then repeat Sit. The request must survive. Choose Lounge and check that the live picture freezes with the cheek and curled paws in view. Check unaided recall after the bell. On the same approach compare stopping, repeating Sit, correcting it and following the prompt. Hold forward through a photo, queue the next pose on release and land a flying shot. Finish and share the group photo. Open a friend’s link.',
    'bell-cast class-camera class-score class-shot class-step','class-browser','class-share'),
  evening:area('Five friends at sunset and a campus that rewards exploring at your own pace',
    'Unity/Assets/Hummer/Adventure/ Unity/Export/adventure Unity/Assets/Hummer/Runtime/AdventureReview Unity/Assets/Hummer/Runtime/LeafTrails tests/studio/leaf-tour.mjs tests/studio/leaf-practice.mjs tests/studio/leaf-upgrade.mjs design/LEAF-ROUNDS.md Unity/Assets/Hummer/Runtime/CampusSound Unity/Assets/Hummer/Runtime/Memories tests/studio/unity-sound.mjs Unity/Assets/Hummer/Runtime/Hud Unity/Assets/Hummer/Runtime/CampusGame src/actions src/adventure src/combos src/wardrobe src/challenge src/friends src/game src/journal src/progress src/score src/share-cue src/main src/menus src/cover index.html',
    'Stop repeated discovery payouts, practice awards, charged retries, lost territory, passive income, unasked invitations in Free roam, lost saves, a skipped catch, challenge spillover or automatic sharing.',
    'Pin a leaf, turn to the next gust, choose a patch and nap after three marks. Repeat without rewards for five minutes. Visit two rooms, equip Brick and reload. Choose Adventure and keep your coins and visits. Stop beside Chai in Free roam. Listen for one greeting without an invitation. Call her in Adventure and hear her answer separately. Interrupt grooming between licks. Tag Chai, purr beside Toofan and hear the ball bounce with Nimbu. A miss keeps earned base coins silently. Each greeting must point to the next friend. Reach sunset, then check the best line, both crops and the invitation link.',
    'unity-stats adventure actions combos save-boundaries departure required-catch social-wash toofan','challenge progression roam-moves wardrobe-browser','player-bandanas player-butterflies scorecard storage-browser sunset player'),
  delivery:area('A private source workspace and a self-contained, playable build',
    'tests/unity/ tests/studio/ tests/unity-stats.sh tests/PlayStatsChecks.cs public/ src/coat-cache src/loading src/solo src/sharing src/visitors src/walk server/ Unity/ CHANGELOG.md index.html vite.config.js package ops/ production/ tools/ .gitignore',
    'Reject unreviewed files, a stale build, missing notices, unintended connections, a broken retry or a partial rollback.',
    'Verify the live origin and every response against the candidate. Test clean profiles and real phone performance. Publication of source or a contest entry is separate.',
    'actors blender preflight source-audit studio unity-cli unity-published-fixture unity-stats unity-campus-shader','rooms-relay visitors-browser','startup coat-cache release published published-fixture')
}

// These run on a packaged Unity player with its own loopback server and
// fixtures. They cannot be passed the Vite URL of the legacy gameplay suite.
// Each entry names the gameplay promise it exercises, including its helper.
export const unityPlayerChecks={
  'tests/unity-play.mjs':'class',
  'tests/unity-actions.mjs':'class',
  'tests/unity-leaves.mjs':'evening',
  'tests/unity-published.mjs':'delivery',
  'tests/unity-host.mjs':'delivery',
  'tests/unity-delivery.mjs':'delivery'
}
export const phases=['unit','play','ship']
export function coveredBy(paths){
  const affected=[]
  for(const [name,area] of Object.entries(promises)){
    if(paths.some(file=>unityPlayerChecks[file]===name||area.files.some(stem=>file.startsWith(stem))||
      phases.some(phase=>area[phase].some(id=>file==='tests/'+id+'.mjs'))))affected.push(name)
  }
  return affected
}

export function casesFor(phase,focus=Object.keys(promises)){
  if(!phases.includes(phase))throw Error('Unknown phase '+phase)
  return [...new Set(focus.flatMap(key=>{
    if(!Object.hasOwn(promises,key))throw Error('Unknown area '+key)
    return promises[key][phase]
  }))].sort()
}
