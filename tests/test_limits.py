import json, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import limits

EVENT = {"type": "rate_limit_event", "rate_limit_info": {"status": "allowed_warning", "resetsAt": 1797764400, "rateLimitType": "seven_day", "utilization": 0.96,
         "unifiedWindows": {"five_hour": {"utilization": 0.18, "resetsAt": 1797750000, "status": "allowed"}, "seven_day": {"utilization": 0.96, "resetsAt": 1797764400, "status": "allowed_warning"}}}}


class Limits(unittest.TestCase):
    def setUp(self):
        self.path = str(Path(tempfile.mkdtemp()) / "usage.json")

    def test_both_windows_are_saved_as_percentages_with_their_reset_times(self):
        self.assertTrue(limits.record(EVENT, self.path, now=1000))
        d = json.load(open(self.path))["claude"]
        self.assertEqual(d["at"], 1000)
        self.assertEqual(d["windows"]["five_hour"], {"pct": 18.0, "resetsAt": 1797750000})
        self.assertEqual(d["windows"]["seven_day"], {"pct": 96.0, "resetsAt": 1797764400})

    def test_nothing_but_numbers_is_saved(self):
        limits.record({"rate_limit_info": {**EVENT["rate_limit_info"], "session_id": "secret-id", "uuid": "x"}}, self.path)
        text = open(self.path).read()
        self.assertNotIn("secret-id", text)

    def test_one_window_only_is_kept_next_to_the_other(self):
        limits.record(EVENT, self.path, now=1)
        limits.record({"rate_limit_info": {"rateLimitType": "five_hour", "utilization": 0.5, "resetsAt": 5}}, self.path, now=2)
        w = json.load(open(self.path))["claude"]["windows"]
        self.assertEqual(w["five_hour"]["pct"], 50.0)
        self.assertEqual(w["seven_day"]["pct"], 96.0)

    def test_other_agents_in_the_file_are_left_alone(self):
        json.dump({"codex": {"at": 1}}, open(self.path, "w"))
        limits.record(EVENT, self.path)
        self.assertEqual(json.load(open(self.path))["codex"], {"at": 1})

    def test_junk_never_raises_and_saves_nothing(self):
        for bad in [None, {}, {"rate_limit_info": "x"}, {"rate_limit_info": {}}, {"rate_limit_info": {"unifiedWindows": {"five_hour": {"utilization": "lots"}}}}]:
            self.assertFalse(limits.record(bad, self.path))
        self.assertFalse(Path(self.path).exists())
        self.assertFalse(limits.record(EVENT, None))   # no file given: quietly nothing

    def test_a_broken_file_is_replaced_not_fatal(self):
        open(self.path, "w").write("{not json")
        self.assertTrue(limits.record(EVENT, self.path))
        self.assertIn("claude", json.load(open(self.path)))


if __name__ == "__main__":
    unittest.main()
