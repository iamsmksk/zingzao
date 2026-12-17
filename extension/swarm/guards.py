"""Rules you locked behind a test.

A rule you taught the agents can name a test in your project that checks it. If a run changes or deletes that test, the
approval says so next to Approve, because a rule is only as strong as the test that guards it.
"""
import json


def load(root):
    try:
        items = json.loads((root / ".zing" / "lessons.json").read_text(encoding="utf-8")).get("items") or []
    except (OSError, ValueError, AttributeError):
        return []
    return [{"rule": x["text"], "test": x["test"]} for x in items if isinstance(x, dict) and x.get("state") == "approved" and x.get("test") and x.get("text")]


def hits(guarded, found):
    out = []
    for c in found:
        for g in guarded:
            if c["file"].lower() == g["test"].lower() and c["change"] != "added":
                out.append({"rule": g["rule"], "file": c["file"], "change": c["change"]})
    return out
