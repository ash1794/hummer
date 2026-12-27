# Offline campus swarm

From the game root with the usual dependencies installed, run the full 10,000 cases or a smaller sample.

```sh
npm run test:swarm
npm run test:swarm -- --smoke
node tests/swarm/run.mjs --count 160 --jobs 1
node tests/swarm/run.mjs --seed 1523 --start 7109 --count 1
```

Staged checks run the first 40 bots and all five additional regression cases with `--smoke`. A release candidate runs 10,000. Its replay data goes beside the receipt, even when the isolated checkout is removed. Use `--out` to change the destination for a new run.

Each batch gets a new directory in ignored `checks/swarm/`. A failed case exits the run with status 1 after all bots finish. The report records visited areas, site counts, unique input tapes, aggregate events, the geometry digest, and a digest of ordered plans and outcomes. Compare the latter on the same code and Node platform across worker counts. The defaults use seed 1523, start index 0, and up to four workers. Changing the worker count leaves the index and bot seed sequence intact.

Replace `run-XXXXXX` below with the printed run directory. Replay one failure or every failure in a report. These commands read saved frame counts, movement vectors, actions, and controller instructions independently of the current plan generator. A fresh report preserves the previous evidence.

```sh
node tests/swarm/run.mjs --replay checks/swarm/run-XXXXXX/case-7109.json
node tests/swarm/run.mjs --replay checks/swarm/run-XXXXXX/report.json
```

At the default seed, index 0 targets the pool ladder. Indices 879, 6989 and 7109 turn near Dhaba furniture, 5179 descends past a Library Lawns bench, and 7829 lands beside a starting block. These are directed regression cases. Counts of failures in this distribution do not estimate how often players encounter those bugs.

## What runs

- Each Node worker builds the outdoor low-detail campus through `createWorld(true)`. Canvas painting is inert. All generated solids, occupied seats, bench parts, perches, height fields and navigation data come from the production builders.
- Each bot loads its own in-memory journal through Adventure, resets friend and trail state, and creates a fresh motor, temperament and combo counter. A headless controller supplies world-space movement and manual actions. Invitations, checkpoints, ledger updates, storage writes and completion use the game modules.
- Crossings share the browser benchmark lines. Route probes sample complete paths from spawn for walkable clearance, then steer along the first few seconds. Other bots target obstacles, gaps, water, benches, corners, interrupted invitations, handholds, practice, free roam, and the sunset.
- The wallet check computes payouts independently. A butterfly is worth 5 and a perch is worth 15, outside the combo multiplier. Free roam shares discoveries and the wallet while invitations stay paused. Crossing modes settles earned moves once and drops unfinished gestures and jumps. Door visits are checked separately in the browser.
- The checks cover finite and bounded movement, body clearance, support, large frame jumps, recovery, one reward per action, multiplier accounting, repeat banking, saved progress and practice isolation. A stopped bot must try four directions and a jump before a blocked escape counts as a failure.

The simulation runs without a server, a browser, rendered frames, external requests, or shared players. It exercises collision volumes and gameplay state. It cannot assess visible skin or tail intersections, GPU output, camera comfort, DOM input wiring, or simultaneous players. Ambient walkers stay at their initial positions. Browser and visual checks remain separate.
