"""A real Claude call, with a pretend `claude` program: a quiet one is stopped and a busy one is left alone.
Needs LangGraph (it imports swarm.py), so it is skipped where that is not installed."""
import os
import sys
import tempfile
import textwrap
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
try:
    import swarm
except Exception:  # noqa: BLE001
    swarm = None


class Ctx:
    def __init__(self, where):
        self.where, self.whatif, self.logged = where, None, []
        self.dir = Path(where)
        self.budget, self.spent = None, 0.0

    def log(self, agent, text):
        self.logged.append(text)

    def add_cost(self, agent, usd, tin=0, tout=0, secs=0.0):
        pass

    def emit(self, type_, **kw):
        pass


def fake_claude(folder, body):
    script = Path(folder) / "fakeclaude.py"
    script.write_text(textwrap.dedent(body), encoding="utf-8")
    exe = Path(folder) / ("claude.cmd" if os.name == "nt" else "claude")
    exe.write_text('@"%s" "%s" %%*\r\n' % (sys.executable, script) if os.name == "nt" else '#!/bin/sh\nexec "%s" "%s" "$@"\n' % (sys.executable, script), encoding="utf-8")
    if os.name != "nt":
        exe.chmod(0o755)
    return exe


@unittest.skipIf(swarm is None, "LangGraph is not installed here")
class Stall(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.old = dict(os.environ)
        os.environ["PATH"] = self.dir + os.pathsep + os.environ["PATH"]
        os.environ["ZING_SWARM_IDLE"], os.environ["ZING_SWARM_CAP"] = "10", "300"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.old)

    def test_a_quiet_agent_is_warned_then_stopped(self):
        fake_claude(self.dir, "import sys, time\nsys.stdin.read()\ntime.sleep(60)\n")
        ctx, t0 = Ctx(self.dir), time.time()
        with self.assertRaises(RuntimeError) as e:
            swarm.ClaudeRunner().ask(ctx, "builder", "hi", False)
        self.assertLess(time.time() - t0, 40)
        self.assertIn("timed out", str(e.exception))
        self.assertIn("no sign of progress", str(e.exception))
        self.assertTrue(any("No sign of progress" in x for x in ctx.logged), ctx.logged)

    def test_a_busy_agent_that_takes_longer_than_the_quiet_limit_is_left_alone(self):
        fake_claude(self.dir, """
            import json, sys, time
            sys.stdin.read()
            for i in range(4):
                print(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "step %d" % i}]}}), flush=True)
                time.sleep(4)
            print(json.dumps({"type": "result", "is_error": False, "result": "all done"}), flush=True)
            """)
        ctx = Ctx(self.dir)
        self.assertEqual(swarm.ClaudeRunner().ask(ctx, "builder", "hi", False), "all done")
        self.assertFalse(any("No sign of progress" in x for x in ctx.logged))


if __name__ == "__main__":
    unittest.main()
