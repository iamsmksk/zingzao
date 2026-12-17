import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "extension", "swarm"))
from watchdog import Watchdog


class WatchdogTests(unittest.TestCase):
    def test_a_busy_agent_is_never_stopped_for_being_slow(self):
        w = Watchdog(idle=600, cap=2700, now=0)
        for t in range(0, 2600, 300):
            w.saw(t)
            self.assertIsNone(w.check(t + 1), t)

    def test_warns_once_at_eighty_percent_of_the_quiet_time_then_stops_at_the_limit(self):
        w = Watchdog(idle=600, cap=2700, now=0)
        self.assertIsNone(w.check(479))
        first = w.check(480)
        self.assertEqual(first[0], "warn")
        self.assertIn("8 minutes", first[1])
        self.assertIsNone(w.check(500))
        self.assertIsNone(w.check(599))
        verdict = w.check(600)
        self.assertEqual(verdict[0], "stop")
        self.assertIn("timed out", verdict[1])
        self.assertIn("10 minutes", verdict[1])

    def test_a_sign_of_life_clears_the_warning_so_it_can_warn_again_later(self):
        w = Watchdog(idle=600, cap=2700, now=0)
        self.assertEqual(w.check(500)[0], "warn")
        w.saw(510)
        self.assertIsNone(w.check(520))
        self.assertEqual(w.check(510 + 480)[0], "warn")

    def test_even_a_busy_agent_stops_at_the_overall_cap(self):
        w = Watchdog(idle=600, cap=2700, now=0)
        w.saw(2699)
        verdict = w.check(2700)
        self.assertEqual(verdict[0], "stop")
        self.assertIn("timed out", verdict[1])
        self.assertIn("45 minutes", verdict[1])

    def test_limits_come_from_settings_but_nonsense_falls_back(self):
        self.assertEqual(Watchdog.limits({}), (600, 2700))
        self.assertEqual(Watchdog.limits({"ZING_SWARM_IDLE": "120", "ZING_SWARM_CAP": "900"}), (120, 900))
        self.assertEqual(Watchdog.limits({"ZING_SWARM_IDLE": "x", "ZING_SWARM_CAP": "-5"}), (600, 2700))
        self.assertEqual(Watchdog.limits({"ZING_SWARM_IDLE": "1", "ZING_SWARM_CAP": "99999999"}), (600, 2700))


if __name__ == "__main__":
    unittest.main()
