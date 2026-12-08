import json, shutil, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "extension"))
import explain_error as ee

SPEC = {"mode": "function", "function": "half", "visible": [{"args": [4], "expected": 2}], "hidden": []}


class ExplainErrorTest(unittest.TestCase):
    def find(self, code, spec=SPEC):
        folder = Path(tempfile.mkdtemp())
        (folder / "solution.py").write_text(code, encoding="utf-8")
        (folder / "tests.json").write_text(json.dumps(spec), encoding="utf-8")
        return ee.find(folder)

    def test_missing_colon(self):
        r = self.find("def half(n)\n    return n / 2\n")
        self.assertEqual(r["line"], 1)
        self.assertIn("colon", r["plain"])

    def test_unknown_name_points_at_the_line(self):
        r = self.find("def half(n):\n    return m / 2\n")
        self.assertEqual(r["line"], 2)
        self.assertIn("'m'", r["plain"])

    def test_runtime_error_in_stdin_program(self):
        spec = {"mode": "stdio", "visible": [{"stdin": "abc\n", "expected": "1"}], "hidden": []}
        r = self.find("n = input()\nprint(int(n))\n", spec)
        self.assertEqual(r["line"], 2)

    def test_working_or_merely_wrong_code_has_no_error(self):
        self.assertIsNone(self.find("def half(n):\n    return n\n"))

    def test_function_not_written_yet(self):
        self.assertIn("half", self.find("x = 1\n")["plain"])


if __name__ == "__main__":
    unittest.main()
