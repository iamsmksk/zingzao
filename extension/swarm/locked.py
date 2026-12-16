"""Your tests are the judge.

Agents may edit test files (they have to, to add tests), so a green test run proves nothing on its own: the test that
would have failed may have been rewritten or deleted. Whenever a run touched a test that already existed, this runs the
tests again on the agents' code with those tests put back as they were. The answer is shown next to Approve.
"""
import fnmatch
import json
import re
import shutil

import calm
import sandbox

FOLDERS = {"test", "tests", "__tests__", "spec", "specs"}
NAMES = ["test_*.py", "*_test.py", "conftest.py", "*_test.go", "*.test.*", "*.spec.*"]
# These decide which tests run at all, so changing one can switch a test off as well as deleting it.
CONFIG = ["pytest.ini", "tox.ini", "setup.cfg", "jest.config.*", "vitest.config.*"]


def judges(rel):
    parts = rel.lower().split("/")
    return bool(FOLDERS & set(parts[:-1])) or any(fnmatch.fnmatch(parts[-1], p) for p in NAMES + CONFIG)


def failing(text):
    """The names of the tests that failed, as far as node, pytest or TAP output says."""
    names = []
    for line in text.splitlines():
        m = re.match(r"\s*✖ (.+?) \([\d.]+m?s\)\s*$", line) or re.match(r"\s*not ok \d+ - (.+)", line) or re.match(r"FAILED \S+?::(\S+)", line) or re.match(r"(?:FAIL|ERROR): (\w+)", line)
        if m and m.group(1) not in names and m.group(1) != "failing tests:":
            names.append(m.group(1)[:160])
    return names[:8]


def scripts_of(path):
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("scripts")
    except (OSError, ValueError, AttributeError):
        return None


def check(ctx, found, files_of, command):
    """None if no existing test was touched. Otherwise {"files", "status": pass|fail|unchecked, "command", "output"}."""
    touched = [c["file"] for c in found if c["change"] != "added" and judges(c["file"])]
    new_conftests = [c["file"] for c in found if c["change"] == "added" and c["file"].lower().split("/")[-1] == "conftest.py"]
    pkg = "package.json"
    scripts_changed = any(c["file"] == pkg for c in found) and scripts_of(ctx.root / pkg) != scripts_of(ctx.work / pkg)
    files = sorted(touched + new_conftests + ([pkg] if scripts_changed else []))
    if not files:
        return None
    out = {"files": files, "command": command or "", "output": ""}
    if not command:
        return {**out, "status": "unchecked", "output": "This folder has no test command, so your tests could not be run."}
    base = ctx.work.parent / "yours"
    shutil.rmtree(base, ignore_errors=True)
    top = base / "project"
    top.mkdir(parents=True)
    try:
        for rel, p in files_of(ctx.work):
            (top / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, top / rel)
        for rel in touched:
            if not (ctx.root / rel).is_file():
                return {**out, "status": "unchecked", "output": rel + " is no longer in your folder, so it could not be put back to run."}
            (top / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ctx.root / rel, top / rel)
        for rel in new_conftests:
            (top / rel).unlink(missing_ok=True)
        if scripts_changed:
            data = json.loads((top / pkg).read_text(encoding="utf-8")) if (top / pkg).is_file() else {}
            data["scripts"] = scripts_of(ctx.root / pkg) or {}
            (top / pkg).write_text(json.dumps(data, indent=2), encoding="utf-8")
        with calm.tests_turn(lambda text: ctx.log("tester", text)):
            code, text = sandbox.run(command, top, base)
        return {**out, "status": "pass" if code == 0 else "fail", "broke": [] if code == 0 else failing(text), "output": text[-2500:]}
    except (sandbox.Unavailable, OSError, ValueError) as e:
        return {**out, "status": "unchecked", "output": str(e)[:600]}
    finally:
        shutil.rmtree(base, ignore_errors=True)
