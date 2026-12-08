import shutil, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "extension"))
import bughunt

TOOLS = ROOT / "kit" / "tools"
HUNT = {"correct": "def big(n):\n    return max(n)\n",
        "buggy": "def big(n):\n    b = 0\n    for x in n:\n        b = max(b, x)\n    return b\n",
        "witness": [[-3, -1]]}


class BugHuntTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        shutil.copytree(TOOLS, self.root / "tools")

    def run_with(self, args, **extra):
        return bughunt.compare(self.root, "big", dict(HUNT, **extra), args)

    def test_input_that_exposes_the_bug(self):
        r = self.run_with([[-5, -2]])
        self.assertEqual((r["found"], r["buggy"], r["correct"]), (True, "0", "-2"))

    def test_input_that_does_not(self):
        self.assertFalse(self.run_with([[1, 2]])["found"])

    def test_input_the_correct_version_cannot_handle(self):
        with self.assertRaisesRegex(ValueError, "valid input"):
            self.run_with([[]])

    def test_unsafe_code_is_refused(self):
        with self.assertRaisesRegex(ValueError, "not allowed"):
            self.run_with([[1]], buggy="import os\n" + HUNT["buggy"])


if __name__ == "__main__":
    unittest.main()
