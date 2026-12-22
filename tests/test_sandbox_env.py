"""A harness gate can carry settings for its command, so tests in the agents' copy are the ones that run."""
import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
import sandbox  # noqa: E402


class GateEnv(unittest.TestCase):
    def tearDown(self):
        sandbox.EXTRA = {}

    def test_plain_settings_are_kept(self):
        self.assertEqual(sandbox.gate_env({"env": {"PYTHONPATH": "src", "MODE": "x"}}), {"PYTHONPATH": "src", "MODE": "x"})

    def test_odd_or_secret_ones_are_dropped(self):
        got = sandbox.gate_env({"env": {"lower": "x", "API_KEY": "s", "MY_TOKEN": "s", "OK": "1", "BAD": 5, "NL": "a\nb", "LONG": "x" * 301}})
        self.assertEqual(got, {"OK": "1"})

    def test_missing_or_wrong_shape_is_empty(self):
        for g in (None, {}, {"env": []}, {"env": "PYTHONPATH=src"}, "x"):
            self.assertEqual(sandbox.gate_env(g), {})

    def test_clean_env_carries_them_without_secrets(self):
        os.environ["ZZ_SECRET_TOKEN"] = "hide"
        sandbox.EXTRA = {"PYTHONPATH": "src"}
        env = sandbox.clean_env(Path("tmp"))
        self.assertEqual(env["PYTHONPATH"], "src")
        self.assertNotIn("ZZ_SECRET_TOKEN", env)
        del os.environ["ZZ_SECRET_TOKEN"]


if __name__ == "__main__":
    unittest.main()
