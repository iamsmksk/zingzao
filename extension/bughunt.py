"""Run a correct and a buggy version on one input. JSON on stdin: {function, hunt, args}."""
import json
import sys
import tempfile
from pathlib import Path

from make_item import check_safe


def compare(root, function, hunt, args):
    sys.path.insert(0, str(Path(root) / "tools"))
    import judge
    outputs = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name in ("correct", "buggy"):
            check_safe(hunt[name])
            path = Path(tmp) / f"{name}.py"
            path.write_text(hunt[name], encoding="utf-8")
            spec = {"mode": "function", "function": function}
            outputs[name] = judge.run_case(str(path), spec, {"args": args, "expected": None}, 4)
    right, wrong = outputs["correct"], outputs["buggy"]
    if "got" not in right:
        raise ValueError(f"That is not a valid input: {right.get('error')}")
    show = lambda r: repr(r["got"]) if "got" in r else r.get("error", "no result")
    return {"found": "got" not in wrong or wrong["got"] != right["got"], "correct": show(right), "buggy": show(wrong)}


if __name__ == "__main__":
    try:
        job = json.load(sys.stdin)
        print(json.dumps(compare(sys.argv[1], job["function"], job["hunt"], job["args"])))
    except (ValueError, TypeError, KeyError, SyntaxError, OSError) as exc:
        print(json.dumps({"error": str(exc)}))
