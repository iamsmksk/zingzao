import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import agentctl  # noqa: E402

TICKER = "import sys,time\nwhile True:\n    print('tick', flush=True)\n    time.sleep(0.05)\n"


class Control(unittest.TestCase):
    def test_what_was_asked_is_read_back_and_a_bad_file_means_nothing(self):
        d = Path(tempfile.mkdtemp())
        self.assertIsNone(agentctl.wanted(d, "builder"))
        agentctl.set_wanted(d, "builder", "pause")
        agentctl.set_wanted(d, "tester", "stop")
        self.assertEqual(agentctl.wanted(d, "builder"), "pause")
        self.assertEqual(agentctl.wanted(d, "tester"), "stop")
        agentctl.set_wanted(d, "builder", None)
        self.assertIsNone(agentctl.wanted(d, "builder"))
        self.assertEqual(agentctl.wanted(d, "tester"), "stop", "clearing one agent leaves the others")
        (d / "control.json").write_text("{not json", encoding="utf-8")
        self.assertIsNone(agentctl.wanted(d, "tester"))
        (d / "control.json").write_text(json.dumps({"tester": {"do": "format c:"}}), encoding="utf-8")
        self.assertIsNone(agentctl.wanted(d, "tester"), "only pause and stop are understood")


class Freezing(unittest.TestCase):
    def test_a_frozen_program_stops_printing_and_carries_on_when_resumed(self):
        p = subprocess.Popen([sys.executable, "-c", TICKER], stdout=subprocess.PIPE, text=True)
        try:
            self.assertTrue(p.stdout.readline().startswith("tick"))
            self.assertTrue(agentctl.suspend_tree(p))
            time.sleep(0.4)  # let anything already in the pipe arrive
            import threading
            got = []
            t = threading.Thread(target=lambda: [got.append(p.stdout.readline()) for _ in range(200)], daemon=True)
            t.start()
            time.sleep(0.3)
            n = len(got)
            time.sleep(0.8)
            self.assertEqual(len(got), n, "nothing new while it is frozen")
            self.assertTrue(agentctl.resume_tree(p))
            time.sleep(0.8)
            self.assertGreater(len(got), n, "it carries on after resuming")
        finally:
            p.kill()
            p.wait()


if __name__ == "__main__":
    unittest.main()
