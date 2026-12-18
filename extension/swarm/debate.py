"""An optional round where the brainstormers answer each other before the planner decides.

How other multi-agent debate setups are built, and what is copied here: debaters see the others' ideas without names (so
nobody defers to a label), they reply with where they agree, where they disagree and a revised idea, and a separate agent
(the planner) writes the synthesis. The known weakness is a false consensus that sounds convincing, so each debater must
name the files it really opened, and a digest that has no such evidence says so to the planner.
"""
LABELS = "ABCDEFGH"


def worth(ideas):
    return len(ideas) >= 2


def body(idea):
    return idea.split(":\n", 1)[-1].strip()


def prompt(i, ideas, goal):
    mine = "Idea " + LABELS[i] + " (yours):\n" + body(ideas[i])
    others = "\n\n".join("Idea " + LABELS[j] + ":\n" + body(t) for j, t in enumerate(ideas) if j != i)
    return ("You are one of the brainstormers for a small software task. Goal:\n" + goal + "\n\nThe ideas, without names:\n\n" + mine + "\n\n" + others +
            "\n\nAnswer the other ideas. Look at the project in the current folder if you need to. You cannot change anything. "
            "Do not just agree to be agreeable: say where you really disagree and why. Name the files you really opened to check; leave the list empty if you opened none. "
            "Reply with ONLY a JSON object: {\"agree\": [\"points you accept from the others\"], \"disagree\": [\"points you reject, and why\"], "
            "\"files\": [\"files you really opened\"], \"revised\": \"your idea now, in a few sentences\"}. At most 4 agree, 4 disagree and 6 files.")


def digest(results):
    lines = ["The brainstormers then answered each other (their ideas are anonymous). Where they disagreed matters most."]
    unsupported = 0
    for i, r in enumerate(results):
        lines.append("\nIdea " + LABELS[i] + " after the debate: " + str(r.get("revised", "")).strip())
        for d in r.get("disagree") or []:
            lines.append("  Disagrees: " + str(d))
        files = [f for f in (r.get("files") or []) if str(f).strip()]
        lines.append("  Checked files: " + (", ".join(map(str, files)) if files else "named no files, so this is opinion, not something it checked"))
        if not files:
            unsupported += 1
    if unsupported == len(results) and not any(r.get("disagree") for r in results):
        lines.append("\nThey all agreed without naming any file they checked. Do not treat that as proof: look yourself before you rely on it.")
    return "\n".join(lines)


NOTE = ("\n\nThe brainstormers debated. In the plan summary, say in one sentence where they disagreed and which side you took and why. "
        "Agreement only counts as a reason when they named files they really checked.")
