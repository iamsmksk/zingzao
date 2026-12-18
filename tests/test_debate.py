import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import debate

IDEAS = ["Brainstormer: simplest:\nChange one line.", "Brainstormer: user:\nShow a message.", "Brainstormer: risks:\nAdd a test."]


class Debate(unittest.TestCase):
    def test_ideas_are_anonymous_and_each_debater_sees_the_others_not_themselves(self):
        p = debate.prompt(1, IDEAS, "Make it clear")
        self.assertIn("Show a message.", p)
        self.assertIn("Change one line.", p)
        self.assertIn("Add a test.", p)
        self.assertNotIn("Brainstormer", p)
        self.assertNotIn("simplest", p)
        self.assertIn("Idea B", p)  # their own is labelled, so they can say which they mean
        self.assertIn("files you really opened", p)

    def test_the_digest_keeps_disagreements_and_says_when_nobody_named_a_file(self):
        out = debate.digest([
            {"agree": ["a"], "disagree": ["the risks idea is too big"], "files": ["todo.js"], "revised": "Change one line and add one test."},
            {"agree": [], "disagree": [], "files": [], "revised": "Show a message."},
        ])
        self.assertIn("the risks idea is too big", out)
        self.assertIn("Change one line and add one test.", out)
        self.assertIn("todo.js", out)
        self.assertIn("named no files", out)
        self.assertIn("where they disagreed", out.lower())

    def test_a_unanimous_debate_with_no_evidence_is_called_out(self):
        out = debate.digest([{"agree": ["x"], "disagree": [], "files": [], "revised": "same"}] * 3)
        self.assertIn("agreed without naming any file", out)

    def test_nothing_to_debate_with_fewer_than_two_ideas(self):
        self.assertFalse(debate.worth(IDEAS[:1]))
        self.assertTrue(debate.worth(IDEAS))


if __name__ == "__main__":
    unittest.main()
