# How closely does Hummer’s campus match Ashoka?

**Sonipat · 26 December 2026 · South Campus**

You can recognise the walk from the Atrium past Mess Lawns, with the courts on your left, AC 02 on your right and the library ahead. The revised game uses the real distance between the east gates to set its scale. It straightens the campus boundary and invents some shortcuts. The amphitheatre changes both position and shape. The separate North Campus falls outside the playable area. Use the game for exploring a familiar setting. For a real visit, use the [university’s campus map](https://www.ashoka.edu.in/wp-content/uploads/2026/09/Parents-Handbook.pdf#page=32).

The table below records the displacement of the compared centres. An optional local diagram in `checks/cartography/campus-comparison.html` visualises these measurements against an approximate outline.

## What changed

The original layout is the version inspected at 18:21 IST on 26 December, before the geographical revisions. Its `src/layout.js` SHA-256 starts with `d7a6574229eb`. The revised layout uses the same gates, spawn point, field, stage and six climbing locations. Its [building and street coordinates](../src/layout.js), [outdoor objects](../src/props.js), [collision surfaces](../src/world.js) and [illustrated journal](../src/journal.js) were checked together.

The [2025 convocation diagram](https://www.ashoka.edu.in/wp-content/uploads/2025/05/Convocation-Campus-Map.pdf) explicitly disclaims scale. It shows the food stalls, amphitheatre and court order particularly well. The [2026 Parent’s Handbook, printed page 31](https://www.ashoka.edu.in/wp-content/uploads/2026/09/Parents-Handbook.pdf#page=32) separates Student Commons from Dining and includes the expansion across the road. The [university’s 360° tour](https://iviewd.com/ashokauniversity/) supplies ground-level views and the aerial overview. These sources establish relationships and appearance. The numerical check below uses separate geographical data.

| Place | Original game | Revised game and remaining differences |
|---|---|---|
| South entrance | Gate 1 on the correct side. Mess occupied the eastern frontage. AC 01, Student Commons and the flagpole were absent. | West to east, Admin, the Atrium passage, AC 01 and Student Commons now line the south edge. Dining sits one row north. A tricolour stands south of the passage. The Atrium is wider than the opening on the campus diagrams. |
| Central Pathway | The main walk approached one edge of the Atrium. Diagonals crossed the lawn. A lamp intersected a bench. | The walk aligns with the Atrium and bends towards Mess Lawns. Facing benches under green steel hoops sit east of the path. The courts sit west of it, with volleyball immediately east of basketball, as in tour scene 21. The real west lawn slopes down more broadly. |
| Food and field | Dhaba and Dosai were reversed. Sunken Field was represented by a small cricket bowl. | Dosai now sits north of Dhaba. Toofan moved to the tables at the southern stall. The game keeps a compact cricket bowl and stylised market canopy. The [mapped Sunken Field](https://www.openstreetmap.org/way/1475936904) covers a much larger area than the isolated cricket patch on the 2025 diagram. |
| Teaching and library | AC 03 was too far south. AC 02 lacked its east projection. The library stood alone with inaccessible steps. | AC 03 has moved north. AC 02 gains an east wing. Seven walkable steps lead up to the library. A paved alley separates it from the AC 04 return wing. The library complex remains south of its mapped position. |
| Student housing | Five similar rectangles lined the east edge in the right order. | RH 1 and RH 2 have opposite returns. RH 3 and RH 4 enclose west-facing courts. RH 5 is a shorter rectangle near the pool. The pedestrian and cycle routes clear these wings. |
| Faculty and sports | Both faculty blocks were similar in height. Football, the sports building, the pool and RH 5 were already in the right west-to-east order. | FH 1 remains north of FH 2. FH 2 is now taller, consistent with [The Edict’s 2024 account](https://www.the-edict.in/post/remembering-rajesh-garodia-ashoka-s-administrative-point-man). The pool now has the university’s [published water dimensions of 25 by 21 metres](https://www.ashoka.edu.in/sports-and-exercise/), plus a one-metre deck. The overall sports compound remains simplified. |
| Amphitheatre | Round central stage and two fans of steps. | Retained for the playable finale. The real venue has a more rectangular arrangement with a raised stage and overhead truss. Tour scene 30 shows the library behind it. |

## Walking distances

The two gates were 214 game units apart in the original layout. Its distance display treated each unit as one metre. [Gate 1](https://www.openstreetmap.org/node/12629760032) and [Gate 2](https://www.openstreetmap.org/node/12629797683) are about **358.2 metres apart** on the map. The [revised scale](../src/scale.js) gives the game the same spacing. The playable bounds are roughly 249 by 388 metres. A plan square spans 1.674 metres to a side. One movement unit spans 0.60 metres. Typical paths are about 4.2 metres wide and the perimeter road is 6.6 metres wide.

The journal shows straight-line distances. From the start they are about 20 m to Chai, 69 m to Toofan, 96 m to Nimbu, 98 m to Miso and 141 m to Footnote. A route around obstacles can be longer. The campus plan determines these game distances, and the cats are story locations.

The basketball lines enclose 28 by 15 metres, volleyball 18 by 9, and the football pitch 90 by 64. Those are design dimensions, subject to the available space. The university confirms the pool dimensions. The remaining playing surfaces, lane count, equipment, building heights and street widths are estimates.

## Walking route checks

An optional local diagram in `checks/cartography/campus-walkability.png` shows the in-game obstacles and four tested passages. The university sources establish the buildings’ relative positions. Both shortcuts below are game design decisions. Their locations and widths have not been verified on site.

| Crossing in plan coordinates | What blocked the route | Change and result |
|---|---|---|
| Library to AC 04, from (−28, −40.6) to (−3, −40.6) | The two collision boxes overlapped. Hummer stopped at x ≈ −22.65 and the guide sent him around the building. | Moving and shortening the AC 04 wing opened about 4.2 m between the facades, with 3.1 m of paving. The guided route fell from 2.52 times the direct distance to 1.00 times. |
| AC 02 to the residence lane, from (5, 38.5) to (31, 38.5) | The teaching block forced a long detour. A second stretch of paving at z = 17 led into glass. | A roughly 4.1 m wide opening now connects the lawns and residence path. The guided route fell from 1.90 times the direct distance to 1.02 times. Paving at z = 17 now stops at the path junction. |

The review also covered the Atrium, residence courts and lamps, faculty housing, lanes beside the sports areas, Dhaba and Dosai tables, Dining Hall approaches and all four perimeter roads. Two lamps moved clear of the residence courtyards. The AC 02 flower bed leaves the new passage open.

Run [`node tests/campus-routes.mjs`](../tests/campus-routes.mjs) from the project directory with Playwright and Chrome or Chromium installed. The test builds the actual outdoor world locally in a browser. It walks 38 lines in both directions at a trot and a sprint, including both edges of the two shortcuts. All 152 crossings passed. It also samples the guided paths from the starting point to six building approaches, five cats and 30 butterfly locations at intervals of at most 7.2 cm. All 41 paths cleared obstacles.

On 26 December, `node tests/campus-routes.mjs --full --grid` found that all 14,066,505 open ground samples on a 7.2 cm grid connected to the start using horizontal or vertical steps. This check uses the higher-detail world and excludes water and surfaces above walking height. Small gaps between samples, jumps, indoor transitions, camera visibility and the behaviour of a player turning at speed require separate tests. The map illustrates the sampled geometry and simplifies the curved seating.

## Fourteen comparable centres

After aligning the two east gates, the **median distance between a game centre and its mapped counterpart fell from 12.1 m to 8.8 m**. The mean fell from 15.9 m to 9.1 m. Ten centres moved closer and four stayed put. These measurements cover horizontal position only. They cannot support an overall percentage score for campus accuracy.

Each pair gives `(x, z)` in the plan grid, with east to the right and north towards negative z. Offsets are straight-line distances in metres. Both layouts use the same 358.2 m span for this comparison, so the change reflects landmark placement after accounting for scale. The feature links below identify the mapped footprints used in the calculation.

| Place | Mapped centre | Original game | Revised game | Original offset (m) | Revised offset (m) |
|---|---:|---:|---:|---:|---:|
| [Football](https://www.openstreetmap.org/way/1186489179) | −51.6, −83.8 | −47, −87 | −47, −87 | 9.4 | 9.4 |
| [Pool](https://www.openstreetmap.org/way/591433894) | 24.3, −93.6 | 29, −92 | 29, −92 | 8.3 | 8.3 |
| [RH 5](https://www.openstreetmap.org/way/1186489182) | 45.9, −90.0 | 52, −91 | 49, −90 | 10.3 | 5.2 |
| [RH 4](https://www.openstreetmap.org/way/619853685) | 42.3, −61.5 | 52, −54 | 47.25, −56 | 20.5 | 12.4 |
| [FH 1](https://www.openstreetmap.org/way/1186489178) | −50.5, −51.2 | −47, −49 | −49, −50 | 6.9 | 3.2 |
| [AC 03](https://www.openstreetmap.org/way/621426010) | 19.4, −34.0 | 17, −13 | 21.5, −23 | 35.4 | 18.7 |
| [RH 3](https://www.openstreetmap.org/way/619853686) | 42.5, −28.6 | 52, −21 | 47.25, −25 | 20.4 | 10.0 |
| [FH 2](https://www.openstreetmap.org/way/1186489177) | −45.2, −27.7 | −49, −31 | −47, −28 | 8.4 | 3.1 |
| [Amphitheatre](https://www.openstreetmap.org/way/1475936903) | 4.8, 2.5 | −10, 0 | −10, 0 | 25.1 | 25.1 |
| [RH 2](https://www.openstreetmap.org/way/619853687) | 47.0, 9.7 | 52, 11 | 47.25, 11 | 8.6 | 2.2 |
| [AC 02](https://www.openstreetmap.org/way/1186489183) | 27.3, 27.7 | 17, 26 | 21.5, 26 | 17.5 | 10.1 |
| [Basketball](https://www.openstreetmap.org/way/591433895) | −27.5, 35.8 | −34, 37 | −34, 37 | 11.1 | 11.1 |
| [RH 1](https://www.openstreetmap.org/way/619853688) | 46.9, 48.0 | 52, 42 | 47.25, 46 | 13.2 | 3.4 |
| [Mess](https://www.openstreetmap.org/way/1476936335) | 34.9, 66.4 | 42, 81 | 32, 67 | 27.2 | 5.0 |

### How the comparison works

- Mapped positions derive from [© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright), viewed on 26 December 2026. The [main site](https://www.openstreetmap.org/way/591433893) is tapered, approximately 211 metres across the south edge and 282 metres along the north. The game uses a 149 by 232 plan grid.
- Convert longitude and latitude differences near 28.947° N to local east and south distances using about 97,489 and 110,835 metres per degree, respectively. Rotate so the line from [Gate 1](https://www.openstreetmap.org/node/12629760032) to [Gate 2](https://www.openstreetmap.org/node/12629797683), roughly 2.47° west of true north, points up. Place the gates at (73.2, 102) and (73.2, −112). The approximately 358.2 metre gap becomes 214 plan units, or about 0.597 plan units per metre.
- Take the midpoint of the minimum and maximum coordinates on each axis after rotation. Include the side wings in the revised game bounds. For example, the centre of AC 02 moves east even though its door remains fixed. Take the straight-line difference using the mapped centres rounded to a tenth and the game centres at full precision, then multiply by 358.2 / 214.
- Neither gate counts as a test. The sample excludes new structures, rooms without independent footprints and ambiguous matches such as the combined library wing, sports compound and Sunken Field. Community map features can be dated, incomplete or mislabelled. The displayed tenths make comparisons reproducible and imply no surveying precision.
- The optional **Fit the game width** view stretches each east–west slice to fit the game walls. It interpolates the west edge between (−92.25, −152.67) and (−50.15, 108.22), takes x = 74 as the east edge and maps that interval to [−75, 74]. This helps plan changes within the current walls. The table uses the single scale set by the gates throughout.

## Rooms and the limits of the evidence

**HDFC Library is part of AC 04.** The [university research infrastructure document, page 10](https://www.ashoka.edu.in/wp-content/uploads/2023/10/Final-RI-document-16-10-23.pdf#page=10) places it on two floors. Tour scenes 31 and 37–41 show the exterior, foyer, reading areas and stacks. The game combines these into one explorable reading room. Its white stacks, blue study surfaces, green seating, pendant lights, patterned carpet and view from the window draw on those scenes. The furniture arrangement, sill perch and floor plan are original. The two campus diagrams place the library label in different parts of the L, so the game’s exact internal division is approximate.

**Shanghvi Library and Student Commons serve different purposes.** The [library’s own guide](https://library.ashoka.edu.in/shanghvi-library/) describes Shanghvi as a reference and reading space with a Haryana collection. The [university’s account of the Commons](https://www.ashoka.edu.in/10-best-spots-on-ashoka-campus-to-relax-and-unwind/) describes group projects, snacks and films. The handbook places SC east of AC 01, while [OpenStreetMap labels a footprint there Shanghvi Library](https://www.openstreetmap.org/way/1476936336). Tour scenes 11, 13 and 14 link the Mess Lawns foyer, merchandise store and Shanghvi. The west door of AC 01 is an in-game shortcut to Shanghvi. The evidence does not establish that entrance on the real building.

**Other room choices use the tour as a visual guide.** Check Dr Reddy’s Auditorium against scene 12, the ground-floor Dining Hall against 15, Lecture Room 1 against 27 and Students Common against 63. Scene 62 is a separate residence common room. Door transitions compress corridors and changes of level. None of the room layouts was surveyed.

## What people remember

These are particular accounts from different years. They describe how a place felt to the people interviewed or writing, without establishing a campus-wide consensus.

- In [Aditya Padinjat’s 2022 evening walk for The Edict](https://www.the-edict.in/post/the-sights-and-sounds-of-a-night-on-campus), the lane behind RH 5 falls quiet while crowds move between the mess, library steps and eateries. A pair of friends passing a reader on the steps says more about this route than a crowd at every door.
- [Saadia Peerzada’s interviews about friendship](https://www.the-edict.in/post/over-dhaba-chai-and-laundry-friendship-at-ashoka) connect belonging to repeated encounters, shared projects and ordinary errands. [Srijana Siri’s account of Thursday nights](https://www.the-edict.in/post/thursday-nights-an-alter-ego) follows lawn games and snack runs into a reminder of the night work that keeps the mess and AC 02 running.
- [Interviews with founding professors in 2020](https://www.the-edict.in/post/the-founding-professors-of-ashoka-university-part-ii) recall a half-built campus and informal encounters with students at the gym. Some faculty missed that intimacy as enrolment grew. Others valued the greater range of voices in class.
- The [university’s campus activity guide](https://www.ashoka.edu.in/10-things-to-do-once-you-are-on-campus/) associates a cat named Toofan with the Dhaba. The game’s actions and character writing are fictional.

### Details in the game

A photograph can establish the outline of a building. For a familiar place, the harder test is whether a visitor remembers what they used to do there.

| Place | Reference | What the player can do |
| --- | --- | --- |
| Dhaba | A [student account of friendship](https://www.the-edict.in/post/over-dhaba-chai-and-laundry-friendship-at-ashoka) and the [campus guide to gathering places](https://www.ashoka.edu.in/10-best-spots-on-ashoka-campus-to-relax-and-unwind/) | Take the empty stool at a table with two fictional students, tea and jalebi. Meow and see who looks up. |
| The cat by the Dhaba | [The university’s activity guide](https://www.ashoka.edu.in/10-things-to-do-once-you-are-on-campus/) and a [student bucket list](https://www.ashoka.edu.in/the-only-ashoka-bucket-list-you-will-need-this-year/) | Purr beside a grey tabby. Toofan blinks and comes closer. The journal plays with the habit of calling more than one campus cat by that name. |
| Sunken Field | [A graduate remembers rolling down the slope](https://www.ashoka.edu.in/graduatestories-like-a-box-of-chocolates/) | Stop on a grassy bank and roll across it. Gravity carries Hummer a short way. He stays put on level ground and when reduced motion is enabled. |
| Amphitheatre | [One graduating class’s farewell](https://www.ashoka.edu.in/a-series-of-heartfelt-goodbyes/) | Lie down with five friends. After the light settles the group can stay there. Open the scorecard only if you want it. |

These are interpretations. The two students, their gestures, the cat invitations and the last nap belong to the game. No alumni have been interviewed for this check. For a future playtest, let an alum choose the first destination without directions. Record the first place they recognise, the first memory they volunteer, and anything they say feels off. Recognition from a text label alone is weaker evidence than an unprompted memory.

## Next corrections, in order of impact

1. Rebuild the amphitheatre as a rectangular performance space facing south, closer to (1, 2.5) within the current walls. Reserve the stage, spectator steps and finale positions together. The present circular floor is also part of the movement model.
2. Rework the north academic cluster together. The width-adjusted targets are approximately (18.7, −34) for AC 03, (3.5, −68.2) for the [long AC 04 wing](https://www.openstreetmap.org/way/1186489176) and (−14.3, −46.9) for the west return. Moving AC 03 alone would occupy the current library approach. Keep the library steps, café and path between the blocks connected.
3. Reshape the broader western sports lawn and the slanted west boundary. The real site also includes service buildings, additional courts, a café in the library complex and facilities beyond the two east gates. The handbook places Gates 3 and 4, AC 05, AC 06 and RH 6–7 by the separate north development. Those areas still need their own playable space.
