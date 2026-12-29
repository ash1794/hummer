# Delivery and recovery

## Start with a finish line

Name the smallest useful outcome, the released baseline and its rollback, the target device, the reviewer and the actual release authority. Distinguish a source checkpoint, an assembled asset, an imported player, a reviewed build and a hosted release. Record which one exists. An asset is useful even when the next milestone is out of reach.

Before a long operation, save the current inputs and a recovery note under ignored `checks/`. Give each worker one output, one owner, a time limit, a branch and a finish condition. One integrator owns the shared player. Request a local source commit and private artifact digest as soon as a usable result exists. Preserve the first end-to-end candidate before scheduling optional improvements.

## Spend against evidence

- Record account readings at start, after a material checkpoint, before increasing concurrency or starting an expensive job, and on closeout. Use UTC, the weekly window's exact reset timestamp, and percentage **used**. Record changed limits when granted. Never infer project costs or an automatic extension from a future reset.
- Keep an ignored JSON array of objects with keys `time` (ISO timestamp with offset), `used` and `reset` (epoch seconds). Supply the decision timestamp, agreed ceiling, planned remaining hours, and points reserved for integration, regression, release and recovery. For example a local diagnostic with an explicitly chosen allowance can use

```sh
python3 -B "$SCRIPTS/budget.py" "$RUN/readings.json" --at "$NOW" --cap "$CAP" --hours "$HOURS" --reserve "$CLOSEOUT"
```

- The tool ignores future samples, resets on a new window and leaves the forecast unknown on unreliable or stale evidence. Its two-minute freshness and one-minute measurement span are diagnostic defaults. One extra percentage point covers display rounding. It measures the whole account. Compare a new pace after parallelism changes using only readings since that change, within the same reset.
- At risk, close speculative branches first and use the saved candidate. Replan for fewer workers or a shorter goal. If the remaining allowance reaches the closeout reserve, save and pause. A hard cap or user stop takes priority. Missing evidence stays **UNKNOWN**. No repeated queries to coax a different reading.

## Wait once and distinguish the decisions

Prefer a completion notification or one bounded wait on the launched job. Record the job ID, expected output and deadline. Schedule extra checks only for a decision such as a timeout, permission, an agreed limit or a handoff. Note why the check exists, what changed and what action followed. Count progress from artifacts or terminal events. Do not treat an unchanged image count as a completed review or attribute the entire wait to idle workers.

For an authorized Neon image review, use the random packet from `packet.py`. Give the reviewer the exact neutral view labels and reference names, no key, previous scores or hoped-for result. Keep private files in authorized storage. Use an approved reviewer and authorized reference set only. The optional Neon adapter starts a new conversation in a disposable image-only directory.

```sh
python3 -B "$SCRIPTS/review.py" "$RUN/packet" "$PROMPT" "$REVIEWER" --seconds 720
```

The collector validates one terminal result, the selected session, exact paths, completed reads including references, and unchanged image digests. It writes one response under `review/`. A transport success can contain a rejection. Read the response before opening the key. Compare the recorded hashes with the key and save the decision per candidate and category. Incomplete, contradictory or failed reviews stay on hold. A new review needs a new packet and a reason, such as a material correction. Do not resubmit unchanged work in search of a favorable opinion.

## Stop, resume and cut scope

1. On pause, cancel new launches first. Signal workers directly. Put a `STOP` file beside the packet before intake or while waiting to quarantine late output. Interrupt the running collector to terminate its process group. Stop only jobs owned by this run. Reconcile worker acknowledgments and exit status before reporting a stop. Quarantine outputs written after the cutoff until inspected.
2. Save the last known usable state and one exact next action in the private record below. Put a sanitized pointer in the project handover. Record the design tradeoff in archaeology. Preserve failed cases as regression fixtures.
3. On recovery, distinguish an unexpected interruption from a normal completed turn. Record who actually triggered the next turn and the first **new original-task artifact**. A read, status message, copied old file or restarted editor does not prove recovery. Use timestamps and event references. Leave absent evidence unknown.
4. Compare the source, package, checks and reviewer evidence against the same candidate. A change invalidates affected downstream checks. Keep a named review hold until the reviewer or authorized owner changes it. When further polish is deferred, stop scheduling comparisons and keep the last released player intact.

```text
UTC / task / owner / decision / next scheduled decision and reason
baseline version + rollback / candidate source revision / artifact + SHA-256
window reset / used / cap / protected closeout / forecast as known then
command + inputs / measured coverage / untested cases / hard blockers / deferred polish
interruption event / next-turn initiator / first fresh output / event references
jobs owned + states / cutoff / quarantined outputs / exact next command
```

From the skill root, run `python3 -B -m unittest discover -s scripts` for the offline failure cases.
