import json, shutil, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "extension"))
import lesson

SPEC = {"mode": "function", "function": "add", "visible": [{"args": [1, 2], "expected": 3}], "hidden": []}
GOOD = {"solution": "def add(a, b):\n    total = a + b\n    return total\n",
        "example": {"task": "Multiply two numbers", "code": "def mul(x, y):\n    return x * y"},
        "steps": [{"label": "Combine", "plain": "Add them.", "lines": "total = a + b", "blank": "total = a ___ b"},
                  {"label": "Hand back", "plain": "Return it.", "lines": "return total", "blank": "___ total"}]}


class LessonTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "kit" / "tools", self.root / "tools")
        (self.root / "item").mkdir()
        (self.root / "item" / "tests.json").write_text(json.dumps(SPEC))

    def test_good_lesson_passes(self):
        lesson.verify(self.root, "item", GOOD)

    def test_wrong_solution_rejected(self):
        with self.assertRaisesRegex(ValueError, "failed"):
            lesson.verify(self.root, "item", dict(GOOD, solution=GOOD["solution"].replace("    return total", "    total = 0\n    return total")))

    def test_step_lines_must_come_from_the_solution(self):
        bad = dict(GOOD, steps=[dict(GOOD["steps"][0], lines="total = b + a")])
        with self.assertRaisesRegex(ValueError, "step"):
            lesson.verify(self.root, "item", bad)

    def test_walkthrough_lines_are_run_as_the_solution(self):
        lines = [{"code": c, "note": "why"} for c in GOOD["solution"].splitlines()]
        lesson.verify(self.root, "item", {"lines": lines})
        with self.assertRaisesRegex(ValueError, "failed"):
            lesson.verify(self.root, "item", {"lines": lines[:-1] + [{"code": "    return 0", "note": "why"}]})
        with self.assertRaisesRegex(ValueError, "explanation"):
            lesson.verify(self.root, "item", {"lines": [{"code": "x = 1"}]})

    def test_unsafe_solution_refused(self):
        with self.assertRaisesRegex(ValueError, "not allowed"):
            lesson.verify(self.root, "item", dict(GOOD, solution="import os\n" + GOOD["solution"]))


if __name__ == "__main__":
    unittest.main()
