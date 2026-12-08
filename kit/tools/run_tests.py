"""Run the tests for one exercise or problem folder.

    python3 tools/run_tests.py <folder> [--hidden]
    python3 tools/run_tests.py <folder>/solution.py      (a file path works too)

Exit code 0 when every test that ran passed.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import judge  # noqa: E402

GREEN, RED, DIM, BOLD, END = "\033[32m", "\033[31m", "\033[2m", "\033[1m", "\033[0m"
if not sys.stdout.isatty() or os.environ.get("NO_COLOR"):
    GREEN = RED = DIM = BOLD = END = ""


def short(v, n=120):
    s = v if isinstance(v, str) else json.dumps(v)
    return s if len(s) <= n else s[:n] + "..."


def main(argv):
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 2
    target = argv[0]
    if os.path.isfile(target):
        target = os.path.dirname(target) or "."
    hidden = "--hidden" in argv
    report = judge.run_folder(target, include_hidden=hidden)
    if report is None:
        print(f"No tests.json in {target}. (This may be a manual checkpoint: see its README.md)")
        return 2
    spec = report["spec"]
    print(f"{BOLD}{spec.get('title', target)}{END}")
    for r in report["results"]:
        mark = f"{GREEN}PASS{END}" if r["passed"] else f"{RED}FAIL{END}"
        label = f"{r['group']} #{r['n']}"
        print(f"  {mark}  {label:<11} {DIM}{r['ms']:>8.2f} ms{END}")
        if not r["passed"]:
            if r["group"] == "visible":
                print(f"        input:    {short(json.dumps(r.get('input')))}")
                print(f"        expected: {short(r.get('expected'))}")
            if "error" in r:
                print(f"        error:    {r['error']}")
            elif r["group"] == "visible":
                got = r.get('got')
                print(f"        got:      {short(got) if got not in ('', None) or not isinstance(got, str) else '(nothing printed)'}")
        if r.get("printed") and r["group"] == "visible" and not r["passed"]:
            print(f"        printed:  {short(r['printed'])}")
    color = GREEN if report["passed"] == report["total"] else RED
    print(f"{color}{report['passed']}/{report['total']} passed{END}"
          + ("" if hidden else f"  {DIM}(add --hidden to run hidden tests){END}"))
    return 0 if report["passed"] == report["total"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
