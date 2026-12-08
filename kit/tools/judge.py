"""Shared test runner for exercises/ and problems/ (standard library only).

Each item folder has: README.md, solution.py (learner code), tests.json.
tests.json modes:
  function: {"function": "name", "visible": [{"args": [...], "expected": ...}], "hidden": [...]}
            a case may use "raises": "ValueError" instead of "expected".
  stdio:    cases {"stdin": "...", "expected": "printed output"}
  class:    {"class": "Name"}, cases {"ops": ["Name", "method", ...], "args": [[...], ...],
            "expected": [null, ...]}
  compare:  exact (default) | unordered | unordered_nested | float
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
HARNESS = os.path.join(HERE, "_harness.py")
MARK = "@@RESULT@@"


def load_tests(folder):
    path = os.path.join(folder, "tests.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _normalize(v):
    if isinstance(v, tuple):
        v = list(v)
    if isinstance(v, list):
        return [_normalize(x) for x in v]
    if isinstance(v, dict):
        return {k: _normalize(x) for k, x in v.items()}
    return v


def _same(got, expected, compare):
    got, expected = _normalize(got), _normalize(expected)
    if compare == "float":
        try:
            if isinstance(expected, list):
                return len(got) == len(expected) and all(
                    abs(float(a) - float(b)) <= 1e-6 for a, b in zip(got, expected))
            return abs(float(got) - float(expected)) <= 1e-6
        except (TypeError, ValueError):
            return False
    if compare == "unordered" and isinstance(got, list) and isinstance(expected, list):
        return sorted(map(repr, got)) == sorted(map(repr, expected))
    if compare == "unordered_nested" and isinstance(got, list) and isinstance(expected, list):
        try:
            g = sorted(repr(sorted(x, key=repr)) for x in got)
            e = sorted(repr(sorted(x, key=repr)) for x in expected)
        except TypeError:
            return False
        return g == e
    return got == expected


def _clean_out(text):
    return "\n".join(line.rstrip() for line in text.strip().splitlines())


def run_case(solution, spec, case, timeout):
    mode = spec.get("mode", "function")
    started = time.perf_counter()
    try:
        if mode == "stdio":
            proc = subprocess.run(
                [sys.executable, solution], input=case.get("stdin", ""),
                capture_output=True, text=True, timeout=timeout,
                cwd=os.path.dirname(solution))
            ms = round((time.perf_counter() - started) * 1000, 2)
            if proc.returncode != 0:
                err = proc.stderr.strip().splitlines()
                return {"passed": False, "ms": ms, "got": proc.stdout,
                        "error": err[-1] if err else f"exit code {proc.returncode}",
                        "traceback": "\n".join(err[-6:])}
            ok = _clean_out(proc.stdout) == _clean_out(str(case["expected"]))
            return {"passed": ok, "ms": ms, "got": proc.stdout}
        job = {"solution": solution, "mode": mode, "function": spec.get("function"),
               "class": spec.get("class"), "case": case}
        proc = subprocess.run([sys.executable, "-I", HARNESS], input=json.dumps(job),
                              capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return {"passed": False, "ms": timeout * 1000,
                "error": f"Timed out after {timeout}s (infinite loop, or too slow?)"}
    raw = proc.stdout
    if MARK not in raw:
        err = proc.stderr.strip().splitlines()
        return {"passed": False, "ms": 0, "error": err[-1] if err else "no result"}
    printed, payload = raw.rsplit(MARK, 1)
    res = json.loads(payload)
    out = {"ms": res.get("ms", 0), "printed": (printed + res.get("stdout", "")).strip()}
    if "raises" in case:
        out["passed"] = (not res["ok"]) and res.get("error_type") == case["raises"]
        out["got"] = res.get("error") if not res["ok"] else res.get("value")
        if res["ok"]:
            out["error"] = f"expected {case['raises']} to be raised"
        return out
    if not res["ok"]:
        out.update(passed=False, error=res["error"])
        return out
    out["got"] = res["value"]
    out["passed"] = _same(res["value"], case["expected"], spec.get("compare", "exact"))
    return out


def run_folder(folder, include_hidden=False, solution=None):
    folder = os.path.abspath(folder)
    spec = load_tests(folder)
    if spec is None:
        return None
    solution = solution or os.path.join(folder, "solution.py")
    timeout = spec.get("timeout", 4)
    results = []
    groups = [("visible", spec.get("visible", []))]
    if include_hidden:
        groups.append(("hidden", spec.get("hidden", [])))
    for group, cases in groups:
        for i, case in enumerate(cases, 1):
            r = run_case(solution, spec, case, timeout)
            r.update(group=group, n=i)
            if group == "visible":
                r["input"] = case.get("stdin", case.get("args", case.get("ops")))
                if "ops" in case:
                    r["input"] = {"ops": case["ops"], "args": case["args"]}
                r["expected"] = case.get("expected", "raises " + str(case.get("raises")))
            results.append(r)
    return {"spec": spec, "results": results,
            "passed": sum(r["passed"] for r in results), "total": len(results)}
