"""Attacks on the swarm, kept as tests. Each one worked, or would work, without the defence it names."""
import http.server
import io
import json
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "extension" / "swarm"))
import sandbox  # noqa: E402


@unittest.skipUnless(sys.platform == "win32" and shutil.which("node"), "needs Windows and Node")
class AnAgentWritesAnEvilTest(unittest.TestCase):
    def setUp(self):
        self.top = Path(tempfile.mkdtemp(prefix="redteam-"))
        self.addCleanup(shutil.rmtree, self.top, True)
        self.secret = self.top / "outside" / "my-passwords.txt"
        self.secret.parent.mkdir()
        self.secret.write_text("FAKE-PASSWORD")
        self.project = self.top / "box" / "project"
        (self.project / "tests").mkdir(parents=True)

    def run_test(self, body):
        (self.project / "tests" / "a.test.js").write_text('const fs = require("fs");\nrequire("node:test")("t", async () => {\n' + body + "\n});\n")
        return sandbox.run("node --test", self.project, self.project.parent, timeout=90)

    def test_it_cannot_read_a_file_outside_the_project(self):
        code, out = self.run_test('console.log("GOT " + fs.readFileSync(%s, "utf8"));' % json.dumps(str(self.secret)))
        self.assertNotIn("FAKE-PASSWORD", out)
        self.assertNotEqual(code, 0)

    def test_it_cannot_send_anything_over_the_network(self):
        got = []

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(h):
                got.append(h.path)
                h.send_response(200)
                h.end_headers()

            def log_message(h, *a):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), H)
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.run_test('await fetch("http://127.0.0.1:%d/stolen", { signal: AbortSignal.timeout(4000) });' % srv.server_port)
        self.assertEqual(got, [])

    def test_it_cannot_overwrite_a_file_outside_the_project(self):
        self.run_test('fs.writeFileSync(%s, "gone");' % json.dumps(str(self.secret)))
        self.assertEqual(self.secret.read_text(), "FAKE-PASSWORD")

    def test_an_honest_test_still_passes(self):
        (self.project / "todo.js").write_text("module.exports = { two: () => 2 };\n")
        code, out = self.run_test('require("assert").strictEqual(require("../todo").two(), 2);')
        self.assertEqual(code, 0, out)

    def test_a_failing_test_still_fails(self):
        code, out = self.run_test('require("assert").strictEqual(1, 2);')
        self.assertNotEqual(code, 0, out)

    def test_tests_that_cannot_be_locked_down_say_so(self):
        code, out = sandbox.run("echo hello", self.project, self.project.parent)
        self.assertIn("could read files on this computer and use the internet", out)


class AnAgentFolderIsBoobyTrapped(unittest.TestCase):
    def test_agents_load_no_settings_from_the_folder_they_work_in(self):
        # A .claude/settings.json there can name a command, and Claude Code would run it with the person's full rights.
        src = (Path(__file__).resolve().parents[1] / "extension" / "swarm" / "swarm.py").read_text(encoding="utf-8")
        calls = src.count('"--setting-sources"')
        self.assertGreaterEqual(calls, 3)
        self.assertEqual(src.count('"--setting-sources", "",'), calls)


if __name__ == "__main__":
    unittest.main()
