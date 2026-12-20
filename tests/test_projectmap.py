"""The project map: where things are, short, and never a secret."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import projectmap  # noqa: E402


def project():
    root = Path(tempfile.mkdtemp())
    def put(rel, text):
        f = root / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(text, encoding="utf-8")
    put("shop/cart.py", "def total_price(items):\n    pass\n\nclass Cart:\n    def add(self, x):\n        pass\n\ndef _private():\n    pass\n")
    put("web/app.js", "export function render() {}\nconst helper = (a) => a;\nclass Page {}\n")
    put("notes.md", "# Kiln schedule\n\ntext\n## Glazes\n")
    put("main.go", "package main\nfunc Run() {}\ntype Server struct{}\n")
    put("node_modules/lib/index.js", "function hidden() {}\n")
    put(".env", "API_KEY=SECRET123\n")
    put("secrets.txt", "SECRET456\n")
    put("keys/id_rsa.pem", "-----BEGIN-----\n")
    put("image.png", "x")
    return root


class Map(unittest.TestCase):
    def test_it_lists_files_with_the_names_inside_them(self):
        text = projectmap.build(project())
        self.assertIn("shop/cart.py: total_price, Cart, add", text)
        self.assertIn("web/app.js: render, helper, Page", text)
        self.assertIn("notes.md: Kiln schedule, Glazes", text)
        self.assertIn("main.go: Run, Server", text)
        self.assertNotIn("_private", text)

    def test_it_leaves_out_secrets_and_other_peoples_code(self):
        text = projectmap.build(project())
        for bad in ("SECRET", ".env", "secrets.txt", "id_rsa", "node_modules", "hidden", "image.png"):
            self.assertNotIn(bad, text)

    def test_it_stays_inside_its_size_limit_and_says_what_it_left_out(self):
        root = Path(tempfile.mkdtemp())
        for i in range(400):
            (root / ("module_%03d.py" % i)).write_text("def function_number_%d():\n    pass\n" % i)
        text = projectmap.build(root, limit=2000)
        self.assertLessEqual(len(text), 2000 + 100)
        self.assertIn("more files not listed", text)

    def test_an_empty_or_missing_folder_gives_an_empty_map_and_no_prefix(self):
        self.assertEqual(projectmap.build(tempfile.mkdtemp()), "")
        self.assertEqual(projectmap.prefix(""), "")
        self.assertIn("a.py", projectmap.prefix("a.py"))


class Wired(unittest.TestCase):
    def test_a_real_agent_gets_the_map_in_front_of_its_job_and_the_switch_turns_it_off(self):
        import os, json
        try:
            import swarm
        except Exception:  # noqa: BLE001
            self.skipTest("LangGraph is not installed here")
        from test_stall import Ctx, fake_claude
        folder = tempfile.mkdtemp()
        old = dict(os.environ)
        try:
            os.environ["PATH"] = folder + os.pathsep + os.environ["PATH"]
            os.environ["ARGV_OUT"] = str(Path(folder) / "in.txt")
            fake_claude(folder, "import json, os, sys\ntext = sys.stdin.read()\nopen(os.environ['ARGV_OUT'], 'w').write(text)\nprint(json.dumps({'type': 'result', 'is_error': False, 'result': 'ok'}), flush=True)\n")
            ctx = Ctx(folder)
            ctx.map = projectmap.prefix(projectmap.build(project()))
            swarm.ClaudeRunner().ask(ctx, "builder", "DO THE JOB", False)
            got = Path(os.environ["ARGV_OUT"]).read_text()
            self.assertTrue(got.index("shop/cart.py") < got.index("DO THE JOB"))
            self.assertNotIn("SECRET", got)
            work = Path(folder) / "w"; (work / "r9").mkdir(parents=True)
            os.environ["ZING_SWARM_WORK"] = str(work)
            proj = project()
            self.assertIn("shop/cart.py", swarm.Ctx(proj, "r9", "g", "claude").map)
            self.assertEqual(swarm.Ctx(proj, "r9", "g", "practice").map, "", "practice runs never get one")
            os.environ["ZING_SWARM_MAP"] = "0"
            self.assertEqual(swarm.Ctx(proj, "r9", "g", "claude").map, "")
        finally:
            os.environ.clear(); os.environ.update(old)


if __name__ == "__main__":
    unittest.main()
