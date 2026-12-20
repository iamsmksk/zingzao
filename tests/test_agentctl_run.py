"""Pause, resume and stop one agent during a real Claude call, with a pretend `claude` program. Skipped without LangGraph."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
try:
    import swarm
    import agentctl
    from test_stall import fake_claude
except Exception:  # noqa: BLE001
    swarm = None

BUSY = """
import json, sys, time
sys.stdin.read()
for i in range(12):
    print(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "step %d" % i}]}}), flush=True)
    time.sleep(0.5)
print(json.dumps({"type": "result", "is_error": False, "result": "all done", "total_cost_usd": 0.25,
                  "usage": {"input_tokens": 100, "cache_creation_input_tokens": 50, "cache_read_input_tokens": 850, "output_tokens": 321}}), flush=True)
"""


class Ctx:
    def __init__(self, where):
        self.where, self.whatif, self.logged, self.events, self.costs = where, None, [], [], []
        self.dir, self.budget, self.spent = Path(where), None, 0.0

    def log(self, agent, text):
        self.logged.append(text)

    def emit(self, type_, **kw):
        self.events.append((type_, kw))

    def add_cost(self, agent, usd, tin=0, tout=0, secs=0.0):
        self.costs.append((agent, usd, tin, tout, secs))

    def kinds(self):
        return [e[0] for e in self.events]


@unittest.skipIf(swarm is None, "LangGraph is not installed here")
class OneAgent(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.old = dict(os.environ)
        os.environ["PATH"] = self.dir + os.pathsep + os.environ["PATH"]
        os.environ["ZING_SWARM_IDLE"], os.environ["ZING_SWARM_CAP"] = "10", "300"
        fake_claude(self.dir, BUSY)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.old)

    def go(self, ctx, out):
        def run():
            try:
                out.append(swarm.ClaudeRunner().ask(ctx, "builder", "hi", False))
            except BaseException as e:  # noqa: BLE001
                out.append(e)
        t = threading.Thread(target=run)
        t.start()
        return t

    def test_tokens_cost_and_time_are_reported_for_the_agent(self):
        ctx, out = Ctx(self.dir), []
        self.go(ctx, out).join(60)
        self.assertEqual(out, ["all done"])
        agent, usd, tin, tout, secs = ctx.costs[0]
        self.assertEqual((agent, usd, tin, tout), ("builder", 0.25, 1000, 321))
        self.assertGreater(secs, 4)
        self.assertEqual(ctx.kinds()[0], "call-start")
        self.assertIn(("call-end", {"agent": "builder", "how": "done"}), ctx.events)

    def test_a_paused_agent_makes_no_progress_and_carries_on_when_resumed(self):
        ctx, out = Ctx(self.dir), []
        t = self.go(ctx, out)
        time.sleep(2.0)
        agentctl.set_wanted(ctx.dir, "builder", "pause")
        time.sleep(2.5)
        self.assertIn("agent-paused", ctx.kinds())
        n = len(ctx.logged)
        time.sleep(3.0)
        self.assertEqual(len(ctx.logged), n, "nothing new while paused")
        self.assertEqual(out, [])
        agentctl.set_wanted(ctx.dir, "builder", None)
        t.join(60)
        self.assertEqual(out, ["all done"])
        self.assertIn("agent-resumed", ctx.kinds())
        self.assertGreater(len(ctx.logged), n)

    def test_a_long_pause_does_not_count_as_quiet_time(self):
        os.environ["ZING_SWARM_IDLE"] = "10"
        ctx, out = Ctx(self.dir), []
        t = self.go(ctx, out)
        time.sleep(1.5)
        agentctl.set_wanted(ctx.dir, "builder", "pause")
        time.sleep(13)  # longer than the quiet limit
        agentctl.set_wanted(ctx.dir, "builder", None)
        t.join(60)
        self.assertEqual(out, ["all done"], out)

    def test_a_stopped_agent_ends_at_once_and_the_run_can_be_retried(self):
        ctx, out = Ctx(self.dir), []
        t = self.go(ctx, out)
        time.sleep(2.0)
        t0 = time.time()
        agentctl.set_wanted(ctx.dir, "builder", "stop")
        t.join(30)
        self.assertLess(time.time() - t0, 8)
        self.assertIsInstance(out[0], swarm.StoppedByPerson)
        self.assertIn("stopped by you", str(out[0]))
        self.assertIsNone(agentctl.wanted(ctx.dir, "builder"), "the request is cleared so Retry does not stop it again")
        self.assertIn(("call-end", {"agent": "builder", "how": "stopped"}), ctx.events)
        self.assertNotIsInstance(out[0], swarm.NotRetryable, "the run keeps its work")

    def test_stopping_a_paused_agent_works(self):
        ctx, out = Ctx(self.dir), []
        t = self.go(ctx, out)
        time.sleep(1.5)
        agentctl.set_wanted(ctx.dir, "builder", "pause")
        time.sleep(2.5)
        agentctl.set_wanted(ctx.dir, "builder", "stop")
        t.join(30)
        self.assertIsInstance(out[0], swarm.StoppedByPerson)


if __name__ == "__main__":
    unittest.main()
