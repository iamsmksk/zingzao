import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import budget


class Budget(unittest.TestCase):
    def test_the_cap_comes_from_the_environment_and_nonsense_means_no_cap(self):
        self.assertEqual(budget.cap({"ZING_SWARM_BUDGET": "2.5"}), 2.5)
        for bad in ["", "abc", "0", "-3", "0.001", "5000", None]:
            self.assertIsNone(budget.cap({"ZING_SWARM_BUDGET": bad} if bad is not None else {}), bad)

    def test_each_call_may_only_use_what_is_left(self):
        self.assertEqual(budget.flags(None, 3.0), [])
        self.assertEqual(budget.flags(2.0, 0.5), ["--max-budget-usd", "1.5"])
        self.assertEqual(budget.flags(2.0, 1.99999), ["--max-budget-usd", "0.0001"])

    def test_it_stops_before_a_call_once_the_cap_is_used(self):
        self.assertFalse(budget.used_up(None, 99))
        self.assertFalse(budget.used_up(2.0, 1.99))
        self.assertTrue(budget.used_up(2.0, 2.0))

    def test_money_already_spent_is_added_up_from_the_run_log(self):
        lines = ['{"type":"agent-log","text":"x"}', '{"type":"cost","usd":0.25,"total":0.25}', 'not json', '{"type":"cost","usd":0.5,"total":0.75}', '{"type":"cost","usd":"bad"}']
        self.assertAlmostEqual(budget.spent_in(lines), 0.75)

    def test_the_stop_message_says_what_to_do(self):
        text = budget.why(2.0, 2.04)
        self.assertIn("$2.04", text)
        self.assertIn("$2.00", text)
        self.assertIn("Spending limits", text)


if __name__ == "__main__":
    unittest.main()
