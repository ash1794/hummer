"""Fault injection for the combined contact review, independent of private captures."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from contact_review import check_controls, check_fan, check_runs, clean, summary


def run(a, b):
    return dict(clip="sit_reverse", start=a, end=b, intervals=b-a, errors=[])


class ReviewTests(unittest.TestCase):
    def test_coverage(self):
        check_runs([run(0, 180), run(180, 182)], {"sit_reverse": 183})

    def test_missing_middle_duplicate_and_open_end(self):
        for spans in ([(0, 180), (181, 182)], [(0, 181), (180, 182)],
                      [(0, 180), (179, 181)], [(0, 181)]):
            with self.subTest(spans=spans), self.assertRaises(ValueError):
                check_runs([run(*s) for s in spans], {"sit_reverse": 183})

    def test_one_unresolved_interval(self):
        row = run(0, 182)
        row["errors"] = [dict(tick=180, contacts={"body / body": 1})]
        with self.assertRaises(ValueError):
            check_runs([row], {"sit_reverse": 183})

    def test_contact_or_negative_ground_fails(self):
        clean(dict(errors={}, floorZ=0), 1)
        for sample in (dict(errors={}, floorZ=-1e-11),
                       dict(errors={"folded": [25652]}, floorZ=.001)):
            with self.assertRaises(ValueError):
                clean(sample, 2481)

    def test_control_must_actually_trigger(self):
        controls = dict(pawThroughMuzzle=dict(contacts={"body / body": 1}),
                        foldedForearm=dict(folded=dict(count=1)),
                        recessedLeather=dict(contacts={"body / Nose": 1}))
        check_controls(controls)
        for key in controls:
            damaged = deepcopy(controls)
            next(iter(damaged[key].values())).update(
                {"body / body": 0, "count": 0, "body / Nose": 0})
            with self.assertRaises(ValueError):
                check_controls(damaged)

    def test_stale_whiskers_mixed_tiers_and_partial_replays(self):
        fan = dict(cage={"body": "test"}, headscale="scale", levelFloorBend=True,
                   render=True,
                   study=dict(skin="a", frames=718, intervals=717, runs=1, partial=False),
                   recorded=dict(skin="b", frames=9087, intervals=9071, runs=16, partial=False))
        args = True, {"body": "test"}, "scale", (718, "a", 1), (9087, "b", 16)
        check_fan(fan, *args)
        for key, change in [(None, dict(render=False)), (None, dict(cage={"body": "old"})),
                            (None, dict(levelFloorBend=False)), (None, dict(headscale="other")),
                            ("study", dict(skin="b")), ("recorded", dict(partial=True)),
                            ("recorded", dict(intervals=9070))]:
            altered = deepcopy(fan)
            (altered if key is None else altered[key]).update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                check_fan(altered, *args)

    def test_unrelated_tool_version(self):
        with tempfile.TemporaryDirectory() as temp:
            file = Path(temp) / "summary.json"
            file.write_text('{"tools":{"contact.cpp":"stale"}}')
            with self.assertRaisesRegex(ValueError, "Stale tool"):
                summary(Path(temp))


if __name__ == "__main__":
    unittest.main()
