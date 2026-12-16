"""Optional switches for a laptop that struggles: wait for a quiet moment, and run tests one at a time."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "extension" / "swarm"))
try:
    import calm
except ImportError:
    calm = None


class Calm(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["ZING_SETTINGS"] = str(Path(self.tmp.name) / "settings.json")
        self.said = []

    def tearDown(self):
        os.environ.pop("ZING_SETTINGS", None)
        self.tmp.cleanup()

    def settings(self, **kw):
        Path(os.environ["ZING_SETTINGS"]).write_text(json.dumps(kw), encoding="utf-8")

    def test_both_are_off_until_switched_on(self):
        calm.wait_for_room(self.said.append, read=lambda: self.fail("should not even look"))
        self.assertEqual(self.said, [])

    def test_waits_while_the_laptop_is_busy_and_says_so_once(self):
        self.settings(waitWhenBusy=True)
        readings = iter([(97, 40), (95, 99), (60, 30)])
        naps = []
        calm.wait_for_room(self.said.append, read=lambda: next(readings), sleep=naps.append)
        self.assertEqual(len(naps), 2)
        self.assertEqual(len(self.said), 1)
        self.assertIn("busy", self.said[0])

    def test_never_waits_for_ever(self):
        self.settings(waitWhenBusy=True)
        naps = []
        calm.wait_for_room(self.said.append, read=lambda: (99, 99), sleep=naps.append)
        self.assertLessEqual(sum(naps), 300)

    def test_can_read_this_computer(self):
        mem, cpu = calm.reading()
        self.assertTrue(0 <= mem <= 100 and 0 <= cpu <= 100)

    def overlap(self):
        now, most = [0], [0]
        def job():
            with calm.tests_turn(self.said.append):
                now[0] += 1
                most[0] = max(most[0], now[0])
                time.sleep(0.4)
                now[0] -= 1
        ts = [threading.Thread(target=job) for _ in range(3)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        return most[0]

    def test_tests_run_one_at_a_time_when_switched_on(self):
        self.settings(testsOneAtATime=True)
        self.assertEqual(self.overlap(), 1)

    def test_and_together_when_not(self):
        self.assertGreater(self.overlap(), 1)


if __name__ == "__main__":
    unittest.main()
