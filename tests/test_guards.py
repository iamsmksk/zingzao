import json, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import guards


def project(items):
    d = Path(tempfile.mkdtemp())
    (d / ".zing").mkdir()
    (d / ".zing" / "lessons.json").write_text(json.dumps({"items": items}), encoding="utf-8")
    return d


class Guards(unittest.TestCase):
    def test_only_approved_rules_with_a_test_guard_anything(self):
        d = project([
            {"state": "approved", "text": "Never use eval", "test": "tests/no-eval.test.js"},
            {"state": "pending", "text": "Use tabs", "test": "tests/tabs.test.js"},
            {"state": "approved", "text": "Keep it short"},
            {"state": "dismissed", "text": "Old", "test": "tests/old.test.js"},
        ])
        self.assertEqual(guards.load(d), [{"rule": "Never use eval", "test": "tests/no-eval.test.js"}])

    def test_no_lessons_file_or_a_broken_one_means_no_guards(self):
        self.assertEqual(guards.load(Path(tempfile.mkdtemp())), [])
        d = Path(tempfile.mkdtemp())
        (d / ".zing").mkdir()
        (d / ".zing" / "lessons.json").write_text("{nope", encoding="utf-8")
        self.assertEqual(guards.load(d), [])

    def test_a_change_to_a_guarding_test_is_reported_with_its_rule(self):
        g = [{"rule": "Never use eval", "test": "tests/no-eval.test.js"}]
        found = [{"file": "todo.js", "change": "modified"}, {"file": "tests/no-eval.test.js", "change": "modified"}]
        self.assertEqual(guards.hits(g, found), [{"rule": "Never use eval", "file": "tests/no-eval.test.js", "change": "modified"}])
        self.assertEqual(guards.hits(g, [{"file": "tests/no-eval.test.js", "change": "deleted"}])[0]["change"], "deleted")
        self.assertEqual(guards.hits(g, [{"file": "tests/other.test.js", "change": "added"}]), [])
        self.assertEqual(guards.hits(g, [{"file": "TESTS/No-Eval.test.js", "change": "modified"}])[0]["file"], "TESTS/No-Eval.test.js")


if __name__ == "__main__":
    unittest.main()
