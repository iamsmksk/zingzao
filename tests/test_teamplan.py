"""How a job's pieces are ordered and limited, without any agent (the decisions behind parallel builders)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "extension" / "swarm"))
try:
    import swarm
except Exception:  # noqa: BLE001
    swarm = None


def part(title, files=(), after=()):
    return {"title": title, "do": "do " + title, "files": list(files), "after": list(after)}


@unittest.skipIf(swarm is None, "LangGraph is not installed here")
class Plan(unittest.TestCase):
    def test_independent_pieces_run_together_up_to_the_limit(self):
        parts = [part(str(i)) for i in range(5)]
        waves, cycle = swarm.plan_waves(parts, 3)
        self.assertEqual(waves, [[0, 1, 2], [3, 4]])
        self.assertFalse(cycle)

    def test_a_piece_waits_for_the_ones_it_needs(self):
        parts = [part("a"), part("b"), part("c", after=[0, 1]), part("d", after=[2])]
        waves, cycle = swarm.plan_waves(parts, 3)
        self.assertEqual(waves, [[0, 1], [2], [3]])
        self.assertFalse(cycle)

    def test_a_circle_is_built_one_at_a_time_not_forever(self):
        waves, cycle = swarm.plan_waves([part("a", after=[1]), part("b", after=[0]), part("c")], 3)
        self.assertTrue(cycle)
        self.assertEqual(sorted(k for w in waves for k in w), [0, 1, 2])
        self.assertTrue(all(len(w) >= 1 for w in waves))

    def test_nonsense_dependencies_are_dropped(self):
        parts = swarm.clean_parts([part("a", after=[0, 5, -1, "x", 1]), part("b")], 3)
        self.assertEqual(parts[0]["after"], [1])
        self.assertEqual(parts[1]["after"], [])

    def test_more_pieces_than_builders_are_folded_into_the_last_allowed_one(self):
        parts = swarm.clean_parts([part("a", ["a.js"]), part("b", ["b.js"]), part("c", ["c.js"], after=[0]), part("d", ["d.js"], after=[2])], 3)
        self.assertEqual(len(parts), 3)
        self.assertEqual(parts[2]["files"], ["c.js", "d.js"])
        self.assertIn("c and d", parts[2]["title"])
        self.assertIn("do d", parts[2]["do"])
        self.assertEqual(parts[2]["after"], [0], "the folded piece's own link to itself is dropped")
        parts = swarm.clean_parts([part(str(i), after=[i - 1] if i else []) for i in range(6)], 2)
        self.assertEqual(len(parts), 2)
        self.assertTrue(all(0 <= d < len(parts) and d != k for k, p in enumerate(parts) for d in p["after"]))

    def test_the_default_is_three_and_the_most_is_six(self):
        self.assertEqual((swarm.DEFAULT_BUILDERS, swarm.MAX_BUILDERS), (3, 6))
        self.assertEqual(swarm.Split.model_json_schema()["properties"]["parts"]["maxItems"], 6)


if __name__ == "__main__":
    unittest.main()
