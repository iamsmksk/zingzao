import json, shutil, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "extension"))
import make_item

ZING = ROOT / "kit"

GOOD = {
    "title": "Add two numbers", "difficulty": "Easy", "pattern": "math", "mode": "function",
    "function": "add", "class": None, "description": "Return a + b.",
    "starter": "def add(a, b):\n    pass\n",
    "reference_solution": "def add(a, b):\n    return a + b\n",
    "hints": ["nudge", "concept", "plan", "skeleton ___"], "complexity": "O(1)",
    "visible": [{"args": [1, 2], "expected": 3}, {"args": [0, 0], "expected": 0}],
    "hidden": [{"args": [-1, 1], "expected": 0}],
}


class MakeItemTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        shutil.copytree(ZING / "tools", self.root / "tools")

    def test_writes_a_verified_item_without_the_solution(self):
        item = make_item.create(self.root, GOOD)
        folder = self.root / item
        self.assertEqual(item, "problems/my_questions/001_add_two_numbers")
        self.assertEqual((folder / "solution.py").read_text(), GOOD["starter"])
        readme = (folder / "README.md").read_text(encoding="utf-8")
        self.assertEqual(readme.count("<summary>Hint "), 4)
        self.assertNotIn("return a + b\n", "".join(p.read_text(encoding="utf-8") for p in folder.iterdir()))
        spec = json.loads((folder / "tests.json").read_text(encoding="utf-8"))
        self.assertEqual((spec["kind"], spec["function"], len(spec["hidden"])), ("problem", "add", 1))
        self.assertEqual(make_item.create(self.root, GOOD), "problems/my_questions/002_add_two_numbers")

    def test_wrong_expected_value_is_rejected_and_nothing_written(self):
        bad = dict(GOOD, visible=[{"args": [1, 2], "expected": 4}])
        with self.assertRaisesRegex(ValueError, "failed"):
            make_item.create(self.root, bad)
        self.assertFalse((self.root / "problems").exists())

    def test_code_that_touches_the_system_is_refused(self):
        for code in ("import os\n", "from subprocess import run\n", "open('x','w')\n",
                     "().__class__\n", "eval('1')\n"):
            for key in ("reference_solution", "starter"):
                with self.assertRaisesRegex(ValueError, "not allowed", msg=code):
                    make_item.create(self.root, dict(GOOD, **{key: code + GOOD[key]}))

    def test_missing_fields_are_reported(self):
        with self.assertRaisesRegex(ValueError, "hints"):
            make_item.create(self.root, {k: v for k, v in GOOD.items() if k != "hints"})


class CodeHintTest(unittest.TestCase):
    def test_indented_outlines_are_fenced(self):
        from make_item import as_code
        self.assertEqual(as_code("while x:\n    x -= 1"), "```python\nwhile x:\n    x -= 1\n```")
        self.assertEqual(as_code("Think about the ends."), "Think about the ends.")


if __name__ == "__main__":
    unittest.main()
