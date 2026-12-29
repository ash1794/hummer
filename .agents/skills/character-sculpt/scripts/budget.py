"""Milestone budget check using only readings known at that moment. All inputs are private."""
from datetime import datetime, timezone
import argparse
import json
import math
from pathlib import Path


def utc(t):
    dt = datetime.fromisoformat(t.replace(" UTC", "+00:00").replace("Z","+00:00"))
    if dt.tzinfo is None:
        raise ValueError("Timestamp needs timezone")
    return dt.astimezone(timezone.utc).timestamp()


def assess(samples, at, cap, hours, reserve):
    if not (0 < cap <= 100 and 0 <= reserve < cap and 0 < hours and math.isfinite(hours)):
        raise ValueError("Set an explicit cap, reserve for closeout, and positive remaining time")
    latest = utc(at)
    unknown = dict(action="HOLD", forecast="UNKNOWN")
    observations = [(utc(s["time"]), s) for s in samples if utc(s["time"]) <= latest]
    if not observations:
        return unknown
    observations.sort(key=lambda row: row[0])
    end, entry = observations[-1]
    reset = entry.get("reset")
    if not isinstance(reset, int) or latest >= reset or latest - end > 120:
        return unknown
    period = []
    for t, row in reversed(observations):
        if row.get("reset") != reset:
            break
        u = row.get("used")
        if (type(u) not in (int,float) or not 0 <= u <= 100 or
                t < reset - 7*86400 or t >= reset):
            return unknown
        period.append((t, u))
    period.reverse()
    now = period[-1][1]
    left = round(cap - now, 4)
    report = dict(asOf=entry["time"], window=reset, pointsLeft=left, forecast="UNKNOWN")
    if left <= 0:
        return dict(report, action="STOP")
    if left <= reserve:
        return dict(report, action="SAVE_AND_PAUSE")
    if any(t2 <= t1 or v2 < v1 for (t1,v1),(t2,v2) in zip(period, period[1:])):
        return dict(report, action="HOLD")
    if latest + hours*3600 >= reset or len(period) < 2:
        return dict(report, action="CHECKPOINT_ONLY")
    start, initial = period[0]
    seconds = end - start
    if seconds < 60 or now <= initial:
        return dict(report, action="CHECKPOINT_ONLY")
    # Account-wide readings are coarse. Include one point of rounding headroom.
    rate = (now - initial + 1) * 3600 / seconds
    acceptable = (left - reserve) / hours
    return dict(report, accountUpperRate=round(rate,3), sustainableRate=round(acceptable,3),
                forecast="AT_RISK" if rate > acceptable else "WITHIN_PLAN",
                action="REDUCE_SCOPE" if rate > acceptable else "CONTINUE")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("readings", type=Path)
    p.add_argument("--at", required=True)
    for name in ("cap", "hours", "reserve"):
        p.add_argument("--"+name, type=float, required=True)
    a = p.parse_args()
    result = assess(json.loads(a.readings.read_text()), a.at, a.cap, a.hours, a.reserve)
    print(json.dumps(result, indent=2))
    if result["action"] != "CONTINUE":
        raise SystemExit(2)
