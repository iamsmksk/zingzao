"""An answer that is a little too long in one text field is cut to fit, not thrown away; other mistakes still fail."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
try:
    import swarm
except ImportError:  # LangGraph is only in the app's own Python
    swarm = None


@unittest.skipIf(swarm is None, "needs the LangGraph Python")
class Clip(unittest.TestCase):
    def test_long_title_is_cut(self):
        long = "x" * 300
        p = swarm.parse(swarm.Plan, '{"summary": "s", "tasks": [{"title": "' + long + '", "files": []}, {"title": "ok"}]}')
        self.assertEqual(len(p.tasks[0].title), 160)
        self.assertEqual(p.tasks[1].title, "ok")

    def test_other_mistakes_still_fail(self):
        with self.assertRaises(Exception):
            swarm.parse(swarm.Plan, '{"summary": "s", "tasks": []}')
        with self.assertRaises(Exception):
            swarm.parse(swarm.Plan, '{"tasks": [{"title": "' + "y" * 300 + '"}]}')


if __name__ == "__main__":
    unittest.main()
