import json, shutil, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "extension"))
import lesson
import make_item
import nodes

BASE = {"title": "T", "mode": "function", "description": "d", "hints": ["a", "b", "c", "d"]}


class NodesTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "kit" / "tools", self.root / "tools")

    def build(self, name, code, params, returns, args, expected):
        data = dict(BASE, function=name, starter=code.split("\n")[0] + "\n    pass\n", reference_solution=code,
                    structure={"params": params, "returns": returns},
                    visible=[{"args": args, "expected": expected}], hidden=[{"args": args, "expected": expected}])
        return make_item.create(self.root, data)  # raises if the tests do not pass

    def test_reverse_a_real_linked_list(self):
        code = ('def reverse(head: "ListNode"):\n    prev = None\n    while head:\n        head.next, prev, head = prev, head, head.next\n    return prev\n')
        item = self.build("reverse", code, ["linked"], "linked", [[1, 2, 3]], [3, 2, 1])
        text = (self.root / item / "solution.py").read_text(encoding="utf-8")
        mine, provided = nodes.split(text)
        self.assertEqual(mine, 'def reverse(head: "ListNode"):\n    pass')
        self.assertIn("class ListNode", provided)
        self.assertNotIn("prev", provided)
        self.assertEqual(json.loads((self.root / item / "tests.json").read_text())["function"], "reverse_from_test")
        # a walkthrough or lesson only writes the learner's part
        lesson.verify(self.root, item, {"lines": [{"code": c, "note": "n"} for c in code.splitlines()]})

    def test_trees_cycles_many_lists_and_in_place(self):
        self.build("depth", "def depth(root):\n    return 0 if not root else 1 + max(depth(root.left), depth(root.right))\n",
                   ["tree"], "value", [[3, 9, 20, None, None, 15, 7]], 3)
        self.build("invert", "def invert(root):\n    if root:\n        root.left, root.right = invert(root.right), invert(root.left)\n    return root\n",
                   ["tree"], "tree", [[4, 2, 7, 1]], [4, 7, 2, None, None, None, 1])
        self.build("loops", "def loops(head):\n    slow = fast = head\n    while fast and fast.next:\n        slow, fast = slow.next, fast.next.next\n        if slow is fast:\n            return True\n    return False\n",
                   ["cycle"], "value", [[[3, 2, 0], 1]], True)
        self.build("firsts", "def firsts(lists):\n    return [h.val for h in lists if h]\n", ["linked_lists"], "value", [[[1, 2], [], [5]]], [1, 5])
        self.build("drop", "def drop(head):\n    head.next = head.next.next\n", ["linked"], "first", [[1, 2, 3]], [1, 3])

    def test_unknown_kind_is_refused(self):
        with self.assertRaisesRegex(ValueError, "structure"):
            self.build("f", "def f(a):\n    return a\n", ["graph"], "value", [1], 1)

    def test_ordinary_exercise_has_nothing_added(self):
        self.assertEqual(nodes.split("def f():\n    pass\n"), ("def f():\n    pass\n", ""))


if __name__ == "__main__":
    unittest.main()
