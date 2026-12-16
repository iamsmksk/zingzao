"""ZingZao agent swarm: a LangGraph graph of agents working on one goal.

  brainstorm x3 (parallel) -> planner -> builder -> tester --fail--> bugfixer -> tester
                                                      |pass
                                                   reviewer --fail--> bugfixer
                                                      |pass
                                                approval (you) --reject--> end
                                                      |approve
                                                   deployer

Agents work in a copy of the project. The project is only written to by the deployer, after approval.
Progress is appended to <project>/.zing/swarm/<run>/events.jsonl, which the hub's Swarm tab reads.
The approval is answered by writing <run>/decision.json: {"action": "approve"|"reject"|"revise", "note": "..."}.
"revise" sends the person's words to the bug fixer, then tests and review run again and the person is asked again.

Runners: "claude" calls Claude Code headless on the user's own login; "practice" is scripted and calls no model.
"""
import argparse
import difflib
import hashlib
import json
import operator
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Annotated, List, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send, interrupt
from pydantic import BaseModel, Field, ValidationError

SKIP_DIRS = {".git", ".zing", ".claude", "node_modules", ".venv", "venv", "__pycache__", ".pytest_cache", "dist", "build"}
MAX_FILES, MAX_BYTES = 4000, 100 * 1024 * 1024
MAX_FIXES = 2
ANGLES = [
    ("brainstorm-simple", "Brainstormer: simplest", "the smallest change that fully does the job"),
    ("brainstorm-user", "Brainstormer: user", "what the person using this will notice, expect or trip over"),
    ("brainstorm-risk", "Brainstormer: risks", "what could break, and which tests would catch it"),
]


class Task(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    files: List[str] = Field(default_factory=list, max_length=20)


class Plan(BaseModel):
    summary: str = Field(min_length=1, max_length=600)
    tasks: List[Task] = Field(min_length=1, max_length=8)


class Review(BaseModel):
    passed: bool
    summary: str = Field(min_length=1, max_length=900)
    decisions: List[str] = Field(default_factory=list, max_length=6, description="Choices the person might want a say in: product or design calls, assumptions made, anything added that was not asked for. Empty if none. These do not fail the review.")


class State(TypedDict, total=False):
    goal: str
    ideas: Annotated[List[str], operator.add]
    asks: Annotated[List[str], operator.add]
    tests: dict
    action: str
    plan: dict
    tests_ok: bool
    problem: str
    fixes: int
    review: dict
    outcome: str


class Ctx:
    def __init__(self, root: Path, run: str, goal: str, runner: str):
        self.root, self.run, self.goal, self.runner_name = root, run, goal, runner
        self.dir = root / ".zing" / "swarm" / run
        self.dir.mkdir(parents=True, exist_ok=True)
        self.work = Path(tempfile.mkdtemp(prefix="zingzao-swarm-")) / "work"
        self.lock = threading.Lock()
        self.base = {}

    def emit(self, type_: str, **kw):
        line = json.dumps({"t": round(time.time(), 2), "type": type_, **kw}, ensure_ascii=False)
        with self.lock, open(self.dir / "events.jsonl", "a", encoding="utf-8") as f:
            f.write(line + "\n")

    def log(self, agent: str, text: str):
        self.emit("agent-log", agent=agent, text=text[:600])


def walk(top: Path):
    for d, dirs, files in os.walk(top):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS and not os.path.islink(os.path.join(d, x))]
        for name in files:
            p = Path(d) / name
            if p.is_symlink() or name.startswith(".env"):
                continue
            yield p.relative_to(top).as_posix(), p


def digest(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def make_copy(ctx: Ctx):
    ctx.work.mkdir(parents=True)
    n = size = 0
    for rel, p in walk(ctx.root):
        n += 1
        size += p.stat().st_size
        if n > MAX_FILES or size > MAX_BYTES:
            raise RuntimeError("This folder is too big for a swarm copy (over 4000 files or 100 MB). Open a smaller project folder.")
        dest = ctx.work / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dest)
        ctx.base[rel] = digest(dest)


def changes(ctx: Ctx):
    now = {rel: digest(p) for rel, p in walk(ctx.work)}
    out = [{"file": f, "change": "added" if f not in ctx.base else "modified"} for f, h in now.items() if ctx.base.get(f) != h]
    out += [{"file": f, "change": "deleted"} for f in ctx.base if f not in now]
    return sorted(out, key=lambda c: c["file"])


def read_text(p: Path) -> List[str]:
    return p.read_text(encoding="utf-8", errors="replace").splitlines() if p.is_file() else []


def diff_text(ctx: Ctx, found) -> str:
    out = []
    for c in found:
        out += difflib.unified_diff(read_text(ctx.root / c["file"]), read_text(ctx.work / c["file"]), "before/" + c["file"], "after/" + c["file"], lineterm="")
    return "\n".join(out)


def gate_command(root: Path):
    try:
        gates = json.loads((root / ".zing" / "harness.json").read_text(encoding="utf-8")).get("gates") or []
    except (OSError, ValueError):
        return None
    for g in gates:
        if g.get("id") == "tests" and g.get("command"):
            return g
    return next((g for g in gates if g.get("command")), None)


# ---------------------------------------------------------------- runners

class ClaudeRunner:
    """One headless Claude Code call per agent. Read-only agents get no edit tools; nobody gets a shell."""

    def __init__(self):
        self.exe = shutil.which("claude")
        if not self.exe:
            raise RuntimeError("Claude Code was not found on your PATH. Install it and sign in, or pick the Practice runner.")

    def ask(self, ctx: Ctx, agent: str, prompt: str, write: bool) -> str:
        tools = "Read,Glob,Grep" + (",Edit,Write" if write else "")
        cmd = [self.exe, "-p", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--setting-sources", "project",
               "--tools", tools, "--allowedTools", tools, "--permission-mode", "acceptEdits" if write else "default"]
        model = os.environ.get("ZING_SWARM_MODEL")
        if model:
            cmd += ["--model", model]
        p = subprocess.Popen(cmd, cwd=ctx.work, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        timer = threading.Timer(600, p.kill)
        timer.start()
        result, other = None, []
        try:
            p.stdin.write(prompt)
            p.stdin.close()
            for line in p.stdout:
                try:
                    ev = json.loads(line)
                except ValueError:
                    other.append(line.strip())
                    continue
                if ev.get("type") == "assistant":
                    for block in ev.get("message", {}).get("content", []):
                        if block.get("type") == "text" and block.get("text", "").strip():
                            ctx.log(agent, block["text"].strip())
                        elif block.get("type") == "tool_use":
                            inp = block.get("input", {})
                            what = inp.get("file_path") or inp.get("pattern") or ""
                            ctx.log(agent, block.get("name", "tool") + " " + os.path.basename(str(what)))
                elif ev.get("type") == "result":
                    result = ev
            p.wait()
        finally:
            timer.cancel()
            if p.poll() is None:
                p.kill()
        if not result or result.get("is_error"):
            why = (result or {}).get("result") or " ".join(other)[-500:] or "no answer (timed out after 10 minutes?)"
            raise RuntimeError(agent + ": Claude Code did not finish: " + str(why))
        return result.get("result", "")


BUGGY = """
// Removes every todo that is ticked.
function clearDone(todos) {
  return todos.filter((todo) => todo.done);
}
if (typeof module !== "undefined") module.exports.clearDone = clearDone;
"""
TEST = """const test = require("node:test");
const assert = require("node:assert");
const { clearDone } = require("../todo");

test("clearDone removes ticked todos and keeps the rest", () => {
  const list = [{ id: 1, done: true }, { id: 2, done: false }];
  assert.deepStrictEqual(clearDone(list), [{ id: 2, done: false }]);
});
"""


ASKED, END_ASK = "<person-asked>", "</person-asked>"


class PracticeRunner:
    """Scripted agents for trying the UI for free. The file edits and the test runs are real; the words are not from a model."""

    def __init__(self):
        self.delay = float(os.environ.get("ZING_SWARM_DELAY", "1.2"))

    def say(self, ctx, agent, *lines):
        for line in lines:
            time.sleep(self.delay)
            ctx.log(agent, line)

    def ask(self, ctx: Ctx, agent: str, prompt: str, write: bool) -> str:
        todo = ctx.work / "todo.js"
        if agent == "brainstorm-simple":
            self.say(ctx, agent, "Read todo.js", "One new function is enough: clearDone(todos).")
            return "Add one pure function clearDone(todos) to todo.js."
        if agent == "brainstorm-user":
            self.say(ctx, agent, "Read index.html", "People expect unticked items to stay exactly as they were.")
            return "Unticked items must not move or change."
        if agent == "brainstorm-risk":
            self.say(ctx, agent, "Read tests", "The easy mistake is inverting the filter. A test should catch that.")
            return "Write a test with one ticked and one unticked item."
        if agent == "planner":
            self.say(ctx, agent, "Combining the three ideas into two tasks.")
            return json.dumps({"summary": "Add clearDone to todo.js, proved by a test.", "tasks": [{"title": "Add clearDone(todos)", "files": ["todo.js"]}, {"title": "Test it with a mixed list", "files": ["tests/clear.test.js"]}]})
        if agent == "builder":
            if not todo.is_file():
                (ctx.work / "SWARM-PRACTICE.md").write_text("A practice swarm ran here. No model was called.\n", encoding="utf-8")
                self.say(ctx, agent, "This is not the demo project, so I only add a note file.")
                return "Added SWARM-PRACTICE.md."
            self.say(ctx, agent, "Edit todo.js", "Write clear.test.js", "Done. (This first version has a planted bug, so you can watch the bug fixer.)")
            src = todo.read_text(encoding="utf-8")
            if "function clearDone" not in src:
                todo.write_text(src + BUGGY, encoding="utf-8")
            (ctx.work / "tests").mkdir(exist_ok=True)
            (ctx.work / "tests" / "clear.test.js").write_text(TEST, encoding="utf-8")
            return "Added clearDone and a test."
        if agent == "bugfixer":
            if ASKED in prompt:
                note = " ".join(prompt.split(ASKED, 1)[1].split(END_ASK, 1)[0].split())
                self.say(ctx, agent, "You asked: " + note, "Edit todo.js")
                if todo.is_file():
                    todo.write_text(todo.read_text(encoding="utf-8") + "// Practice agents only leave your request as a note: " + note + "\n", encoding="utf-8")
                return "Left your request as a note. (Real agents would make the change.)"
            self.say(ctx, agent, "Read todo.js", "The filter is inverted: it keeps the ticked ones.", "Edit todo.js")
            if todo.is_file():
                todo.write_text(todo.read_text(encoding="utf-8").replace("filter((todo) => todo.done)", "filter((todo) => !todo.done)"), encoding="utf-8")
            return "Inverted filter fixed."
        if agent == "reviewer":
            self.say(ctx, agent, "Read the diff", "The change matches the goal and the test covers both cases.")
            return json.dumps({"passed": True, "summary": "Small change, covered by a test that failed before the fix and passes now.", "decisions": ["clearDone is only a function so far. No button on the page calls it yet: do you want one?"]})
        return "ok"


# ---------------------------------------------------------------- the graph

def parse(model, text: str):
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in the answer")
    return model.model_validate_json(text[start:end + 1])


def build_graph(ctx: Ctx, runner):
    def agent_step(agent, title, fn):
        ctx.emit("agent-start", agent=agent, title=title)
        try:
            summary, out = fn()
        except Exception as e:
            ctx.emit("agent-end", agent=agent, status="failed", summary=str(e)[:600])
            raise
        ctx.emit("agent-end", agent=agent, status="done", summary=summary[:900])
        return out

    def ask_typed(agent, model, prompt, write=False):
        text = runner.ask(ctx, agent, prompt, write)
        try:
            return parse(model, text)
        except (ValueError, ValidationError) as e:
            ctx.log(agent, "The answer did not match its contract; asking once more.")
            return parse(model, runner.ask(ctx, agent, prompt + "\n\nYour previous answer was rejected: " + str(e)[:400] + "\nReply with the JSON object only.", write))

    def fan_out(state):
        return [Send("brainstorm", {"goal": state["goal"], "angle": i}) for i in range(len(ANGLES))]

    def brainstorm(state):
        agent, title, angle = ANGLES[state["angle"]]
        def go():
            idea = runner.ask(ctx, agent, "You are one of three brainstormers for a small software task. Goal:\n" + state["goal"] + "\n\nLook at the project in the current folder as needed. Think only about: " + angle + ".\nReply with at most 5 short bullet points. Do not edit anything.", False)
            return idea, {"ideas": [title + ":\n" + idea]}
        return agent_step(agent, title, go)

    def planner(state):
        def go():
            plan = ask_typed("planner", Plan, "You are the planning agent. Goal:\n" + state["goal"] + "\n\nIdeas from three brainstormers:\n\n" + "\n\n".join(state["ideas"]) + "\n\nLook at the project in the current folder, then reply with ONLY a JSON object matching this JSON Schema, with few, small tasks:\n" + json.dumps(Plan.model_json_schema()))
            return plan.summary + "\n" + "\n".join("- " + t.title for t in plan.tasks), {"plan": plan.model_dump()}
        return agent_step("planner", "Planner", go)

    def builder(state):
        def go():
            said = runner.ask(ctx, "builder", "You are the building agent, working in a disposable copy of the project (the current folder). Goal:\n" + state["goal"] + "\n\nPlan:\n" + json.dumps(state["plan"], indent=1) + "\n\nMake the change with your edit tools, including tests where the project has tests. You have no shell; another agent runs the tests. Stay inside this folder. Finish with a two-line summary.", True)
            return said, {"fixes": 0}
        return agent_step("builder", "Builder", go)

    def tester(state):
        def go():
            g = gate_command(ctx.root)
            if not g:
                ctx.log("tester", "No test command in .zing/harness.json, so there is nothing to run.")
                return "Skipped: no test command is set up.", {"tests_ok": True, "problem": "", "tests": {"ran": False, "command": "", "output": ""}}
            ctx.log("tester", "$ " + g["command"])
            env = {k: v for k, v in os.environ.items() if k != "NODE_TEST_CONTEXT"}
            try:
                r = subprocess.run(g["command"], shell=True, cwd=ctx.work, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
                ok, tail = r.returncode == 0, (r.stdout + r.stderr)[-2500:]
            except subprocess.TimeoutExpired:
                ok, tail = False, "The test command did not finish in 5 minutes."
            ctx.emit("tests", ok=ok, tail=tail)
            return ("Tests pass." if ok else "Tests fail."), {"tests_ok": ok, "problem": "" if ok else "The test command `" + g["command"] + "` failed:\n" + tail, "tests": {"ran": True, "command": g["command"], "output": tail}}
        return agent_step("tester", "Tester", go)

    def bugfixer(state):
        def go():
            said = runner.ask(ctx, "bugfixer", "You are the bug-fixing agent, working in a disposable copy of the project (the current folder). Goal of the work:\n" + state["goal"] + "\n\nWhat is wrong:\n" + state["problem"] + "\n\nFind the cause and fix it with your edit tools. Do not weaken or delete tests to make them pass. You have no shell. Finish with a two-line summary.", True)
            return said, {"fixes": state.get("fixes", 0) + 1}
        return agent_step("bugfixer", "Bug fixer", go)

    def reviewer(state):
        def go():
            d = diff_text(ctx, changes(ctx))
            rv = ask_typed("reviewer", Review, "You are an independent reviewing agent. You did not write this change. Goal:\n" + state["goal"] + "".join("\n\nAfter reading an earlier version, the person also asked:\n" + a for a in state.get("asks", [])) + "\n\n" + ("The tests have been run by another agent and pass." if state["tests"]["ran"] else "This project has NO test command, so nothing has been run.") + " The person's own words above are the requirement. Diff:\n" + (d[:30000] or "(no changes)") + "\n\nRead files in the current folder if needed. Fail it only for a real problem: it misses the goal, is wrong, or weakens tests. Reply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Review.model_json_schema()))
            return ("Pass. " if rv.passed else "Changes requested. ") + rv.summary, {"review": rv.model_dump(), "problem": "" if rv.passed else "The reviewer asked for changes:\n" + rv.summary}
        return agent_step("reviewer", "Reviewer", go)

    def approval(state):
        found = changes(ctx)
        d = diff_text(ctx, found)
        (ctx.dir / "changes.diff").write_text(d, encoding="utf-8")
        answer = interrupt({"files": found, "review": state["review"]["summary"], "decisions": state["review"].get("decisions", []), "tests": state["tests"]})
        if answer["action"] == "revise":
            note = answer["note"]
            return {"action": "revise", "asks": [note], "fixes": 0, "problem": "Nothing is broken. The person read the change and asked for this, in their own words. Do what they ask and nothing more:\n" + ASKED + note + END_ASK}
        return {"action": answer["action"]}

    def deployer(state):
        def go():
            found = changes(ctx)
            for c in found:
                target = ctx.root / c["file"]
                have = digest(target) if target.is_file() else None
                if have != ctx.base.get(c["file"]):
                    raise RuntimeError(c["file"] + " was changed in your folder while the swarm was working, so nothing was copied. Run the swarm again.")
            for c in found:
                target = ctx.root / c["file"]
                if c["change"] == "deleted":
                    target.unlink()
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(ctx.work / c["file"], target)
                ctx.log("deployer", c["change"] + " " + c["file"])
            cli = ctx.root / ".zing" / "trail.js"
            node = shutil.which("node")
            if cli.is_file() and node:
                def trail(*a):
                    r = subprocess.run([node, str(cli), *a], cwd=ctx.root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=330)
                    ctx.log("deployer", ((r.stdout or r.stderr).strip().splitlines() or ["(no output)"])[0])
                refs = [x for c in found if c["change"] != "deleted" for x in ("--ref", "file:" + c["file"])]
                trail("add", "impl", ("Swarm: " + state["goal"])[:140], "--text", state["plan"]["summary"], "--by", "swarm-builder", "--ref", "run:" + ctx.run, *refs)
                g = gate_command(ctx.root)
                if g:
                    trail("gate", g["id"], "--by", "swarm-tester")
                trail("add", "review", ("Swarm review: " + state["goal"])[:140], "--text", state["review"]["summary"], "--verdict", "pass", "--by", "swarm-reviewer")
            return "%d file(s) copied into your project and logged in the trail." % len(found), {"outcome": "deployed"}
        return agent_step("deployer", "Deployer", go)

    def after_tests(state):
        if state["tests_ok"]:
            return "reviewer"
        return "bugfixer" if state.get("fixes", 0) < MAX_FIXES else "give_up"

    def after_review(state):
        if state["review"]["passed"]:
            return "approval"
        return "bugfixer" if state.get("fixes", 0) < MAX_FIXES else "give_up"

    g = StateGraph(State)
    for name, fn in [("brainstorm", brainstorm), ("planner", planner), ("builder", builder), ("tester", tester), ("bugfixer", bugfixer), ("reviewer", reviewer), ("approval", approval), ("deployer", deployer)]:
        g.add_node(name, fn)
    g.add_node("give_up", lambda s: {"outcome": "gave-up"})
    g.add_node("rejected", lambda s: {"outcome": "rejected"})
    g.add_conditional_edges(START, fan_out, ["brainstorm"])
    g.add_edge("brainstorm", "planner")
    g.add_edge("planner", "builder")
    g.add_edge("builder", "tester")
    g.add_edge("bugfixer", "tester")
    g.add_conditional_edges("tester", after_tests, ["reviewer", "bugfixer", "give_up"])
    g.add_conditional_edges("reviewer", after_review, ["approval", "bugfixer", "give_up"])
    g.add_conditional_edges("approval", lambda s: {"approve": "deployer", "revise": "bugfixer"}.get(s["action"], "rejected"), ["deployer", "bugfixer", "rejected"])
    for last in ("deployer", "give_up", "rejected"):
        g.add_edge(last, END)
    return g.compile(checkpointer=MemorySaver())


def wait_for_decision(ctx: Ctx) -> dict:
    f = ctx.dir / "decision.json"
    deadline = time.time() + 12 * 3600
    while time.time() < deadline:
        if f.is_file():
            try:
                d = json.loads(f.read_text(encoding="utf-8"))
            except ValueError:
                d = None  # half written; read it again
            if d is not None:
                f.unlink()
                note = str(d.get("note") or "").strip()[:4000]
                action = d.get("action")
                if action == "approve" or (action == "revise" and note):
                    return {"action": action, "note": note}
                return {"action": "reject", "note": ""}
        time.sleep(0.4)
    return {"action": "reject", "note": ""}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--run", required=True)
    ap.add_argument("--runner", choices=["claude", "practice"], default="practice")
    ap.add_argument("--goal", required=True)
    a = ap.parse_args(argv)
    ctx = Ctx(Path(a.root).resolve(), a.run, a.goal, a.runner)
    (ctx.dir / "decision.json").unlink(missing_ok=True)
    ctx.emit("run-start", goal=a.goal, runner=a.runner, pid=os.getpid())
    try:
        runner = ClaudeRunner() if a.runner == "claude" else PracticeRunner()
        make_copy(ctx)
        graph = build_graph(ctx, runner)
        cfg = {"configurable": {"thread_id": a.run}, "recursion_limit": 200}
        state = graph.invoke({"goal": a.goal, "ideas": []}, cfg)
        while state.get("__interrupt__"):
            ask = state["__interrupt__"][0].value
            ctx.emit("approval", **ask)
            answer = wait_for_decision(ctx)
            ctx.emit("decision", **answer)
            state = graph.invoke(Command(resume=answer), cfg)
        ctx.emit("run-end", status=state.get("outcome", "finished"))
        return 0
    except Exception as e:
        ctx.emit("run-end", status="failed", error=str(e)[:900])
        return 1
    finally:
        shutil.rmtree(ctx.work.parent, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
