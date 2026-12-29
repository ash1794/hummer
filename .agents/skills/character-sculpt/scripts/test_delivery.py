"""Small, offline failure fixtures for the delivery workflow."""
from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import budget
import review


START = 1800000000
WINDOW = START+3600*24


def when(minute):
    return datetime.fromtimestamp(START+minute*60,timezone.utc).isoformat()


def reading(minute, value, reset=WINDOW):
    return {"time":when(minute), "used":value, "reset":reset}


class Limits(unittest.TestCase):
    def check(self, rows, minute=60, hours=2):
        return budget.assess(rows,when(minute),70,hours,2)

    def test_only_visible_same_reset_readings(self):
        pair = [reading(0,30), reading(60,33)]
        expected = self.check(pair)
        self.assertEqual(expected["action"], "CONTINUE")
        self.assertEqual(self.check([reading(-1,98,WINDOW-1),*pair,reading(62,72)]),expected)
        self.assertEqual(self.check([reading(0,6,WINDOW-1),pair[1]])["forecast"],"UNKNOWN")

    def test_no_free_work_from_bad_data(self):
        for rows in ([], [reading(58,4),reading(58,5)], [reading(40,60),reading(60,59)],
                     [reading(0,20),reading(1,50)], [reading(60,None)],
                     [reading(60,11,START-2)], [reading(40,20),reading(60,20)]):
            self.assertEqual(self.check(rows)["forecast"], "UNKNOWN")
        self.assertEqual(self.check([reading(0,3),reading(60,4)],hours=24)["forecast"],"UNKNOWN")

    def test_stop_beats_forecast(self):
        self.assertEqual(self.check([reading(60,70)])["action"], "STOP")
        self.assertEqual(self.check([reading(0,29),reading(60,69)])["action"], "SAVE_AND_PAUSE")
        self.assertEqual(self.check([reading(0,2),reading(60,24)],hours=8.5)["action"], "REDUCE_SCOPE")


class Verdict(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name).resolve()
        self.names = ["ref-1.png","A1.png","B1.png"]
        for n in self.names:
            (self.root/n).write_bytes(n.encode())
        self.images = review.images(self.root)
        self.start = dict(event="init", conversation_id="session",init=dict(cwd=str(self.root)))
        self.finish = dict(event="result", result=dict(conversation_id="session",
                           status="SUCCESS",response="Revise both."))
        self.reads = [self.event(self.root/n) for n in self.names]

    def event(self,p):
        return dict(event="step_update",step_update=dict(conversation_id="session",step_type="tool",
                    tool_name="read_file",state="DONE",tool_info=dict(parameters=dict(Path=str(p)))))

    def collect(self,*rows):
        return review.collect(map(json.dumps,rows), self.root,self.images)

    def test_transport_is_distinct_from_approval(self):
        self.assertEqual(self.collect(self.start,*self.reads,self.finish),"Revise both.")

    def test_incomplete_and_mismatched_sessions(self):
        wrong = self.event(self.root/"ref-1.png")
        wrong["step_update"]["conversation_id"]="other"
        for rows in ([*self.reads]*6, [self.finish], [*self.reads[1:],self.finish],
                     [self.event(self.root.parent/"ref-1.png"),*self.reads,self.finish],
                     [*self.reads,wrong,self.finish], [*self.reads,self.finish,self.finish]):
            with self.assertRaises(ValueError):
                self.collect(self.start,*rows)
        (self.root/"A1.png").write_bytes(b"replacement")
        with self.assertRaises(ValueError):
            self.collect(self.start,*self.reads,self.finish)

    def test_stop_before_launch(self):
        packet = self.root/"job"/"packet"
        packet.mkdir(parents=True)
        (packet/"ref-1.png").write_bytes(b"x")
        (packet.parent/"STOP").touch()
        prompt = self.root/"prompt"
        prompt.write_text("test")
        with patch.object(review,"invoke") as run, self.assertRaises(InterruptedError):
            review.run(packet,prompt,prompt,"test",60)
        run.assert_not_called()
        self.assertEqual(json.loads((packet.parent/"review/status.json").read_text())["status"],"HOLD")


if __name__ == "__main__":
    unittest.main()
