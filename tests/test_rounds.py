import sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import rounds


class Rounds(unittest.TestCase):
    def test_default_is_two_and_a_card_can_ask_for_more_or_fewer(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            self.assertEqual(rounds.limit(d, 2), 2)
            (d / "fix-rounds.txt").write_text("5")
            self.assertEqual(rounds.limit(d, 2), 5)
            (d / "fix-rounds.txt").write_text("99")
            self.assertEqual(rounds.limit(d, 2), 6)
            (d / "fix-rounds.txt").write_text("0")
            self.assertEqual(rounds.limit(d, 2), 1)
            (d / "fix-rounds.txt").write_text("many")
            self.assertEqual(rounds.limit(d, 2), 2)

    def test_it_goes_round_again_until_the_limit_or_a_round_that_changed_nothing(self):
        self.assertEqual(rounds.next_step(0, 3, False), "bugfixer")
        self.assertEqual(rounds.next_step(2, 3, False), "bugfixer")
        self.assertEqual(rounds.next_step(3, 3, False), "give_up")
        self.assertEqual(rounds.next_step(1, 3, True), "give_up")

    def test_the_reason_it_stopped_is_in_plain_words(self):
        self.assertIn("changed nothing", rounds.why_stopped(1, 3, True))
        self.assertIn("3 rounds", rounds.why_stopped(3, 3, False))
        self.assertIn("1 round", rounds.why_stopped(1, 1, False))
        self.assertNotIn("1 rounds", rounds.why_stopped(1, 1, False))


if __name__ == "__main__":
    unittest.main()
