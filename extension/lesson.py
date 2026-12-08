"""Check a guided lesson against the exercise's own tests. Lesson JSON on stdin: lesson.py <root> <item id>."""
import json
import sys
import tempfile
from pathlib import Path

import nodes
from make_item import check_safe


def verify(root, item, data):
    root = Path(root)
    sys.path.insert(0, str(root / "tools"))
    import judge
    spec = judge.load_tests(str(root / item))
    if "lines" in data:  # a "watch me" walkthrough: the lines are the solution
        if not all(isinstance(l.get("code"), str) and (not l["code"].strip() or l.get("note")) for l in data["lines"]):
            raise ValueError("Every line of code needs its explanation.")
        data = {"solution": "\n".join(l["code"] for l in data["lines"]) + "\n", "steps": None}
    check_safe(data["solution"])
    squash = lambda text: [" ".join(l.split()) for l in text.splitlines() if l.strip()]
    solution = squash(data["solution"])
    if data["steps"] is not None and not data["steps"]:
        raise ValueError("The lesson has no steps.")
    for number, step in enumerate(data["steps"] or [], 1):
        if not all(step.get(k) for k in ("label", "plain", "lines", "blank")) or \
                not all(line in solution for line in squash(step["lines"])):
            raise ValueError(f"Lesson step {number} is incomplete or its lines are not in the solution.")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "solution.py"
        starter = Path(root) / item / "solution.py"
        block = nodes.split(starter.read_text(encoding="utf-8"))[1] if starter.is_file() else ""
        path.write_text(nodes.join(data["solution"], block), encoding="utf-8")
        for case in spec.get("visible", []) + spec.get("hidden", []):
            if not judge.run_case(str(path), spec, case, 5).get("passed"):
                raise ValueError(f"The lesson's solution failed a test: {json.dumps(case)[:200]}")


if __name__ == "__main__":
    try:
        verify(sys.argv[1], sys.argv[2], json.load(sys.stdin))
        print('{"ok": true}')
    except (ValueError, TypeError, KeyError, SyntaxError, OSError) as exc:
        print(json.dumps({"error": str(exc)}))
