"""Runs ONE test case against a learner's solution, in its own process.

Input (stdin, JSON): {"solution": path, "mode": ..., "function": ..., "class": ..., "case": {...}}
Output (stdout): one line "@@RESULT@@<json>" after any learner prints.
Standard library only. Used by tools/judge.py; you don't run it directly.
"""
import contextlib
import io
import json
import os
import sys
import time
import traceback


def _jsonable(value, depth=0):
    if depth > 50:
        return repr(value)
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, (list, tuple)):
        return [_jsonable(v, depth + 1) for v in value]
    if isinstance(value, (set, frozenset)):
        return sorted((_jsonable(v, depth + 1) for v in value), key=repr)
    if isinstance(value, dict):
        return {str(k): _jsonable(v, depth + 1) for k, v in value.items()}
    return repr(value)


def _short_tb(exc):
    tb = traceback.extract_tb(exc.__traceback__)
    lines = [f for f in tb if f.filename.endswith("solution.py")]
    where = f" (line {lines[-1].lineno}: {lines[-1].line})" if lines else ""
    return f"{type(exc).__name__}: {exc}{where}"


def main():
    job = json.loads(sys.stdin.read())
    sol = job["solution"]
    case = job["case"]
    os.chdir(os.path.dirname(os.path.abspath(sol)))
    sys.path.insert(0, os.getcwd())
    out = io.StringIO()
    result = {"ok": True}
    namespace = {"__name__": "solution", "__file__": sol}
    start = time.perf_counter()
    try:
        with open(sol, encoding="utf-8") as f:
            code = compile(f.read(), sol, "exec")
        with contextlib.redirect_stdout(out):
            exec(code, namespace)
            if job["mode"] == "function":
                fn = namespace.get(job["function"])
                if not callable(fn):
                    raise NameError(f"function '{job['function']}' not found in solution.py")
                start = time.perf_counter()
                result["value"] = _jsonable(fn(*case.get("args", [])))
            elif job["mode"] == "class":
                cls = namespace.get(job["class"])
                if cls is None:
                    raise NameError(f"class '{job['class']}' not found in solution.py")
                start = time.perf_counter()
                values, obj = [], None
                for name, args in zip(case["ops"], case["args"]):
                    if name == job["class"]:
                        obj = cls(*args)
                        values.append(None)
                    else:
                        values.append(_jsonable(getattr(obj, name)(*args)))
                result["value"] = values
    except BaseException as exc:  # report every learner error
        result = {"ok": False, "error_type": type(exc).__name__, "error": _short_tb(exc)}
    result["ms"] = round((time.perf_counter() - start) * 1000, 2)
    result["stdout"] = out.getvalue()[-4000:]
    sys.stdout.write("\n@@RESULT@@" + json.dumps(result) + "\n")


if __name__ == "__main__":
    main()
