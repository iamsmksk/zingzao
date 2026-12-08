"""Find the first error in an exercise's solution.py and say it in plain words.

    python explain_error.py <exercise folder>      prints {"line": n, "plain": "..."} or null
It runs the learner's own code on the visible tests, as the Run button already does.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

# Runs inside a child process: executes the solution on one test and reports where it broke.
RUNNER = r"""
import io, json, sys, traceback
job = json.loads(sys.stdin.read())
path, spec, case = job["path"], job["spec"], job["case"]
real = sys.stdout
sys.stdin, sys.stdout = io.StringIO(case.get("stdin", "")), io.StringIO()
found = None
try:
    scope = {"__name__": "__main__"}
    exec(compile(open(path, encoding="utf-8").read(), path, "exec"), scope)
    mode = spec.get("mode", "function")
    if mode == "function":
        if spec["function"] not in scope:
            found = {"type": "Missing", "message": spec["function"], "line": 1}
        else:
            scope[spec["function"]](*case.get("args", []))
    elif mode == "class":
        obj = None
        for op, args in zip(case["ops"], case["args"]):
            if op == spec["class"]:
                obj = scope[op](*args)
            else:
                getattr(obj, op)(*args)
except BaseException as exc:
    if not (isinstance(exc, SystemExit) or "raises" in case):
        lines = [f.lineno for f in traceback.extract_tb(exc.__traceback__) if f.filename == path]
        found = {"type": type(exc).__name__, "message": str(exc), "line": lines[-1] if lines else 1}
real.write(json.dumps(found))
"""


def plain(kind, message):
    quoted = re.findall(r"'([^']*)'", message)
    name = quoted[0] if quoted else ""
    if kind in ("SyntaxError", "IndentationError", "TabError"):
        if "expected ':'" in message:
            return "This line needs a colon (:) at the end."
        if "was never closed" in message:
            return f"A bracket or quote was opened with {name or 'a symbol'} and never closed."
        if "unterminated" in message:
            return "A piece of text is missing its closing quote."
        if "indent" in message:
            return "The spacing at the start of this line is wrong. Lines inside a block need 4 more spaces."
        if "Maybe you meant '=='" in message:
            return "To compare two things use ==. A single = stores a value."
        return f"Python cannot read this line. Check brackets, colons and quotes. ({message})"
    explain = {
        "NameError": f"Python does not know '{name}'. Check the spelling, or give it a value before using it.",
        "TypeError": f"A value is the wrong kind for what you are doing with it (for example text mixed with a number). ({message})",
        "IndexError": "You asked for a position that is not in the list. Positions start at 0 and end at length - 1.",
        "KeyError": f"The dictionary has no key {message}. Check it exists first, or use .get().",
        "ZeroDivisionError": "You divided by zero. Check the number before dividing.",
        "ValueError": f"A value could not be converted or used here. ({message})",
        "AttributeError": f"That value has no such action or property. ({message})",
        "UnboundLocalError": f"'{name}' is used before it gets a value inside this function.",
        "RecursionError": "The function keeps calling itself and never stops. It needs a stopping case.",
        "Missing": f"The tests look for a function called {message}. Define it with: def {message}(...):",
    }
    return explain.get(kind, f"{kind}: {message}")


def find(folder, timeout=4):
    folder = Path(folder)
    path = folder / "solution.py"
    spec = json.loads((folder / "tests.json").read_text(encoding="utf-8"))
    try:
        compile(path.read_text(encoding="utf-8"), str(path), "exec")
    except SyntaxError as exc:
        return {"line": exc.lineno or 1, "plain": plain(type(exc).__name__, exc.msg)}
    for case in spec.get("visible", []):
        try:
            done = subprocess.run([sys.executable, "-I", "-c", RUNNER], capture_output=True, text=True,
                                  timeout=timeout, cwd=folder,
                                  input=json.dumps({"path": str(path), "spec": spec, "case": case}))
            found = json.loads(done.stdout or "null")
        except subprocess.TimeoutExpired:
            return {"line": 1, "plain": "Your code ran too long. A loop may never end: does its condition ever become false?"}
        except ValueError:
            continue
        if found:
            return {"line": found["line"], "plain": plain(found["type"], found["message"])}
    return None


if __name__ == "__main__":
    try:
        print(json.dumps(find(sys.argv[1])))
    except (OSError, ValueError, KeyError):
        print("null")
