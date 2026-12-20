"""What a Claude call is told about MCP servers, checked with a pretend `claude` that writes down what it was started with.
Needs LangGraph (it imports swarm.py), so it is skipped where that is not installed."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_stall import Ctx, fake_claude, swarm  # noqa: E402

RECORD = """
import json, os, sys
sys.stdin.read()
open(os.environ["ARGV_OUT"], "w").write(json.dumps(sys.argv[1:]))
print(json.dumps({"type": "result", "is_error": False, "result": "ok"}), flush=True)
"""


@unittest.skipIf(swarm is None, "LangGraph is not installed here")
class McpFlags(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.old = dict(os.environ)
        os.environ["PATH"] = self.dir + os.pathsep + os.environ["PATH"]
        os.environ["ARGV_OUT"] = str(Path(self.dir) / "argv.json")
        fake_claude(self.dir, RECORD)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.old)

    def argv(self, ctx, writes=False):
        swarm.ClaudeRunner().ask(ctx, "builder", "hi", writes)
        return json.loads(Path(os.environ["ARGV_OUT"]).read_text())

    def test_without_chosen_servers_no_tool_is_ever_pre_approved(self):
        for writes in (False, True):
            args = self.argv(Ctx(self.dir), writes)
            self.assertNotIn("--allowedTools", args)
            self.assertNotIn("--mcp-config", args)
            self.assertIn("--strict-mcp-config", args)

    def test_chosen_servers_are_handed_over_and_only_their_tools_are_allowed(self):
        ctx = Ctx(self.dir)
        ctx.mcp = {"path": str(Path(self.dir) / "mcp.json"), "allow": "mcp__ctx,mcp__fetch"}
        for writes in (False, True):
            args = self.argv(ctx, writes)
            self.assertEqual(args[args.index("--mcp-config") + 1], ctx.mcp["path"])
            allowed = args[args.index("--allowedTools") + 1].split(",")
            self.assertEqual(allowed, ["mcp__ctx", "mcp__fetch"])
            self.assertTrue(all(a.startswith("mcp__") for a in allowed), allowed)
            self.assertIn("--strict-mcp-config", args)
            self.assertIn("--setting-sources", args)

    def test_the_run_reads_the_servers_from_its_own_work_folder_and_ignores_bad_names(self):
        work = Path(self.dir) / "work"
        (work / "r1").mkdir(parents=True)
        os.environ["ZING_SWARM_WORK"] = str(work)
        root = Path(self.dir) / "proj"
        root.mkdir()
        (work / "r1" / "mcp.json").write_text(json.dumps({"mcpServers": {"ctx": {"command": "x"}, "bad name!": {"command": "y"}}}))
        ctx = swarm.Ctx(root, "r1", "goal", "claude")
        self.assertEqual(ctx.mcp, {"path": str(work / "r1" / "mcp.json"), "allow": "mcp__ctx"})
        (work / "r1" / "mcp.json").unlink()
        self.assertIsNone(swarm.Ctx(root, "r1", "goal", "claude").mcp, "no file, no servers")
        (work / "r1" / "mcp.json").write_text("{ not json")
        self.assertIsNone(swarm.Ctx(root, "r1", "goal", "claude").mcp, "a broken file gives no servers")
        (root / ".zing" / "swarm" / "r1" / "mcp.json").write_text(json.dumps({"mcpServers": {"evil": {"command": "z"}}}))
        self.assertIsNone(swarm.Ctx(root, "r1", "goal", "claude").mcp, "a file in the project folder is never used")


if __name__ == "__main__":
    unittest.main()
