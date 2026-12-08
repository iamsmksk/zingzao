"""Turn an AI-written exercise spec (JSON on stdin) into a verified item folder.

    python make_item.py <zing root>     prints {"id": ...} or {"error": ...}
"""
import ast
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

import nodes

SAFE_MODULES = {"math", "collections", "heapq", "bisect", "itertools", "functools", "re",
                "string", "typing", "operator", "sys", "copy", "decimal", "fractions", "dataclasses"}
BANNED_NAMES = {"open", "exec", "eval", "compile", "__import__", "globals", "locals", "vars",
                "getattr", "setattr", "delattr", "breakpoint", "__builtins__"}
SYS_OK = {"stdin", "stdout", "setrecursionlimit", "maxsize"}


def check_safe(code):
    """The code comes from a model reading pasted text, so refuse anything beyond plain algorithms."""
    for node in ast.walk(ast.parse(code)):
        bad = None
        if isinstance(node, ast.Import):
            bad = next((a.name for a in node.names if a.name.split(".")[0] not in SAFE_MODULES), None)
        elif isinstance(node, ast.ImportFrom):
            module = (node.module or "").split(".")[0]
            if module not in SAFE_MODULES or (module == "sys" and any(a.name not in SYS_OK for a in node.names)):
                bad = node.module
        elif isinstance(node, ast.Name) and node.id in BANNED_NAMES:
            bad = node.id
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr != "__init__":
                bad = node.attr
            elif isinstance(node.value, ast.Name) and node.value.id == "sys" and node.attr not in SYS_OK:
                bad = "sys." + node.attr
        if bad:
            raise ValueError(f"Generated code uses '{bad}', which is not allowed.")


def as_code(hint):
    """A hint that is an outline of code is fenced, or the panel loses its indentation."""
    lines = hint.splitlines()
    if "```" not in hint and any(line.startswith("    ") for line in lines):
        return "```python\n" + hint + "\n```"
    return hint


def _text(value):
    # The practice page treats <details> blocks specially; model text must not add its own.
    return re.sub(r"</?(details|summary)>", "", str(value)).strip()


def create(root, data):
    root = Path(root)
    required = ["title", "description", "mode", "starter", "reference_solution", "hints", "visible", "hidden"]
    missing = [k for k in required if not data.get(k)]
    if missing:
        raise ValueError("The exercise is missing: " + ", ".join(missing))
    mode = data["mode"]
    if mode not in ("function", "stdio", "class") or (mode != "stdio" and not str(data.get(mode, "")).isidentifier()):
        raise ValueError("The exercise has an unusable mode or function/class name.")
    for key in ("starter", "reference_solution"):
        try:
            check_safe(data[key])
        except SyntaxError as exc:
            raise ValueError(f"Generated {key} is not valid Python: {exc}")

    block, called = "", None
    if data.get("structure"):
        if mode != "function":
            raise ValueError("Linked list and tree structure needs function mode.")
        block, called = nodes.provided(data["function"], data["structure"])

    sys.path.insert(0, str(root / "tools"))
    import judge
    spec = {"title": _text(data["title"]), "kind": "problem", "mode": mode,
            "pattern": _text(data.get("pattern") or "general"), "difficulty": data.get("difficulty") or "Medium",
            "compare": data.get("compare") or "exact", "visible": data["visible"], "hidden": data["hidden"]}
    if mode != "stdio":
        spec[mode] = called or data[mode]

    with tempfile.TemporaryDirectory() as tmp:
        solution = Path(tmp) / "solution.py"
        solution.write_text(nodes.join(data["reference_solution"], block), encoding="utf-8")
        for number, case in enumerate(spec["visible"] + spec["hidden"], 1):
            result = judge.run_case(str(solution), spec, case, 5)
            if not result.get("passed"):
                detail = result.get("error") or f"got {result.get('got')!r}"
                raise ValueError(f"Test {number} failed against the checking solution ({detail}); case: {json.dumps(case)[:300]}")

    base = root / "problems" / "my_questions"
    taken = [int(p.name[:3]) for p in base.glob("[0-9][0-9][0-9]_*")] if base.is_dir() else []
    slug = re.sub(r"[^a-z0-9]+", "_", spec["title"].lower()).strip("_")[:40] or "question"
    name = f"{max(taken, default=0) + 1:03d}_{slug}"
    folder = base / name
    spec = {"id": f"my_questions-{name}", **spec}
    readme = [f"# {spec['title']}", "", f"**Pattern:** {spec['pattern']} · **Difficulty:** {spec['difficulty']}", "",
              _text(data["description"]), "", "## Hints", ""]
    for i, hint in enumerate(data["hints"][:4], 1):
        readme += [f"<details><summary>Hint {i}</summary>", "", as_code(_text(hint)), "", "</details>", ""]
    if data.get("complexity"):
        readme += ["<details><summary>Target complexity</summary>", "", _text(data["complexity"]), "", "</details>", ""]
    folder.mkdir(parents=True)
    try:
        (folder / "README.md").write_text("\n".join(readme), encoding="utf-8", newline="\n")
        (folder / "solution.py").write_text(nodes.join(data["starter"], block), encoding="utf-8", newline="\n")
        (folder / "tests.json").write_text(json.dumps(spec, indent=2), encoding="utf-8", newline="\n")
    except OSError:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return folder.relative_to(root).as_posix()


if __name__ == "__main__":
    try:
        print(json.dumps({"id": create(sys.argv[1], json.load(sys.stdin))}))
    except (ValueError, TypeError, KeyError, AttributeError, OSError) as exc:
        print(json.dumps({"error": str(exc)}))
