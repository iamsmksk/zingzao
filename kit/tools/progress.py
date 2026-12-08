"""Progress helper (standard library only).

    python3 tools/progress.py          summary
    python3 tools/progress.py --due    review items due today

Also imported by the Claude Code hook in .claude/hooks/ (other agents run this script directly).
"""
import datetime as _dt
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ROOT = os.path.dirname(HERE)


def _read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _field(text, name):
    m = re.search(rf"^{re.escape(name)}:\s*(.+)$", text, re.M)
    return m.group(1).strip() if m else "?"


def _section_lines(text, heading, limit):
    m = re.search(rf"^## {re.escape(heading)}\s*$(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not m:
        return []
    lines = [l.strip() for l in m.group(1).splitlines()
             if l.strip().startswith("-")]
    return lines[:limit]


def review_rows(root):
    text = _read(os.path.join(root, "progress", "review-queue.md"))
    rows = []
    for line in text.splitlines():
        if not line.startswith("|") or "---" in line:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 7 or cells[0].lower() == "item":
            continue
        rows.append(dict(zip(
            ["item", "pattern", "reason", "added", "next", "interval", "status"],
            cells)))
    return rows


def due_reviews(root, today=None):
    today = today or _dt.date.today()
    due = []
    for r in review_rows(root):
        if r["status"].lower() == "cleared":
            continue
        try:
            when = _dt.date.fromisoformat(r["next"])
        except ValueError:
            when = today
        if when <= today:
            due.append(r)
    return due


def count_items(root):
    total, solved = 0, 0
    for base in ("exercises", "problems"):
        for dirpath, _dirs, files in os.walk(os.path.join(root, base)):
            if "tests.json" in files:
                total += 1
    for name in os.listdir(os.path.join(root, "progress", "notes")) if os.path.isdir(
            os.path.join(root, "progress", "notes")) else []:
        t = _read(os.path.join(root, "progress", "notes", name))
        if re.search(r"^Status:\s*solved", t, re.M | re.I):
            solved += 1
    return solved, total


def streak(root=DEFAULT_ROOT, today=None):
    """Consecutive days with a session-log entry, ending today or yesterday."""
    today = today or _dt.date.today()
    log = _read(os.path.join(root, "progress", "progress-log.md"))
    days = set()
    for line in _section_lines(log, "Session log", 1000):
        m = re.match(r"-\s*(\d{4}-\d{2}-\d{2})", line)
        if m:
            try:
                days.add(_dt.date.fromisoformat(m.group(1)))
            except ValueError:
                pass
    day = today if today in days else today - _dt.timedelta(days=1)
    n = 0
    while day in days:
        n += 1
        day -= _dt.timedelta(days=1)
    return n


def stats(root=DEFAULT_ROOT):
    log = _read(os.path.join(root, "progress", "progress-log.md"))
    solved, total = count_items(root)
    learner = _field(log, "Learner")
    return {"solved": solved, "total": total, "due": len(due_reviews(root)), "streak": streak(root),
            "stage": _field(log, "Current stage"),
            "learner": "" if "not set" in learner else learner}


def session_summary(root=DEFAULT_ROOT):
    log = _read(os.path.join(root, "progress", "progress-log.md"))
    solved, total = count_items(root)
    due = due_reviews(root)
    out = ["[Coding tutor] Tutor mode is ON. Follow AGENTS.md: hints before answers, "
           "one idea at a time, ask the learner to explain, update the progress log.",
           f"Learner: {_field(log, 'Learner')} | Stage: {_field(log, 'Current stage')} | "
           f"Current item: {_field(log, 'Current item')}",
           f"Solved items: {solved}/{total} | Reviews due today: {len(due)}"]
    for r in due[:5]:
        out.append(f"  - due: {r['item']} ({r['pattern']}, interval {r['interval']}d)")
    recent = _section_lines(log, "Session log", 5)
    if recent:
        out.append("Latest progress notes:")
        out += [f"  {l}" for l in recent]
    weak = [l for l in _section_lines(log, "Weak spots", 5) if "filled in" not in l]
    if weak:
        out.append("Weak spots: " + "; ".join(l.lstrip("- ") for l in weak))
    if "(not set yet)" in log:
        out.append("First session: run the /start flow (ask name, level, goal).")
    return "\n".join(out)


def one_line(root=DEFAULT_ROOT):
    log = _read(os.path.join(root, "progress", "progress-log.md"))
    due = len(due_reviews(root))
    return (f"[tutor] Coach with hints, not answers. Stage: {_field(log, 'Current stage')}; "
            f"item: {_field(log, 'Current item')}; reviews due: {due}.")


def main(argv):
    root = DEFAULT_ROOT
    if "--due" in argv:
        due = due_reviews(root)
        if not due:
            print("No reviews due today.")
        for r in due:
            print(f"{r['item']}  [{r['pattern']}]  next={r['next']}  interval={r['interval']}d  reason={r['reason']}")
        return
    print(session_summary(root))


if __name__ == "__main__":
    main(sys.argv[1:])
