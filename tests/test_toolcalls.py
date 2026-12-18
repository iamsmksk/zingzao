import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import toolcalls as trace


class Trace(unittest.TestCase):
    def test_a_tool_call_keeps_its_arguments_short(self):
        seen = {}
        ev = {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Edit", "input": {"file_path": "todo.js", "old_string": "a" * 900, "new_string": "b"}}]}}
        out = trace.events(ev, seen)
        self.assertEqual(len(out), 1)
        self.assertEqual((out[0]["kind"], out[0]["tool"]), ("call", "Edit"))
        self.assertEqual(out[0]["input"]["file_path"], "todo.js")
        self.assertLessEqual(len(out[0]["input"]["old_string"]), 301)
        self.assertEqual(seen["t1"], "Edit")

    def test_the_result_is_matched_to_its_call_and_flags_errors(self):
        seen = {"t1": "Read"}
        ok = trace.events({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "line one\nline two"}]}}, seen)
        self.assertEqual((ok[0]["kind"], ok[0]["tool"], ok[0]["error"]), ("result", "Read", False))
        self.assertIn("line one", ok[0]["text"])
        bad = trace.events({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "is_error": True, "content": [{"type": "text", "text": "File not found"}]}]}}, seen)
        self.assertTrue(bad[0]["error"])
        self.assertIn("File not found", bad[0]["text"])

    def test_odd_events_are_ignored_not_crashed_on(self):
        for ev in [{}, {"type": "assistant"}, {"type": "assistant", "message": "x"}, {"type": "user", "message": {"content": "hello"}}, {"type": "assistant", "message": {"content": [None, 3]}}]:
            self.assertEqual(trace.events(ev, {}), [])

    def test_a_long_result_is_cut(self):
        out = trace.events({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "x", "content": "z" * 5000}]}}, {})
        self.assertLessEqual(len(out[0]["text"]), 601)


if __name__ == "__main__":
    unittest.main()
