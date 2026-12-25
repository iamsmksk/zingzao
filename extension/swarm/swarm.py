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
import fnmatch
import hashlib
import json
import operator
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Annotated, List, Literal, TypedDict

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calm
import locked
import rounds
import guards
import debate
import toolcalls
import budget
import limits
import look
import rolemodel
import sandbox
from watchdog import Watchdog, kill_tree
import agentctl

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send, interrupt
from pydantic import BaseModel, Field, ValidationError

SKIP_DIRS = {".git", ".beads", ".dolt", ".zing", ".claude", "node_modules", ".venv", "venv", "__pycache__", ".pytest_cache", "dist", "build"}
MAX_FILES, MAX_BYTES = 4000, 100 * 1024 * 1024
MAX_FIXES = 2
# Never handed to agents, on top of whatever the person lists in .zing/protect.txt.
ALWAYS_PROTECTED = [".env*", "*.pem", "*.key", "*.pfx", "*.p12", "id_rsa*", "*.db", "*.sqlite", "*.sqlite3", "*.gate.lock*", ".beads-credential-key"]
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


class Rebuttal(BaseModel):
    agree: List[str] = Field(default_factory=list, max_length=4)
    disagree: List[str] = Field(default_factory=list, max_length=4)
    files: List[str] = Field(default_factory=list, max_length=6)
    revised: str = Field(min_length=1, max_length=900)


class Review(BaseModel):
    passed: bool
    summary: str = Field(min_length=1, max_length=900)
    decisions: List[str] = Field(default_factory=list, max_length=6, description="Choices the person might want a say in: product or design calls, assumptions made, anything added that was not asked for. Empty if none. These do not fail the review.")


class Step(BaseModel):
    type: Literal["tryout", "think", "prototype", "build", "team", "test", "check", "ask"]
    do: str = Field(default="", max_length=2000, description="What happens in this step, in one or two plain sentences. May be empty only for test.")
    agent: str = Field(default="", description="Name of one of the person's agents to give this step to, or empty.")
    together: bool = Field(default=False, description="True to run this step at the same time as the step above it.")


class Workflow(BaseModel):
    name: str = Field(min_length=1, max_length=40, description="Short, lowercase, words joined by dashes.")
    steps: List[Step] = Field(min_length=1, max_length=12)


class Question(BaseModel):
    q: str = Field(min_length=1, max_length=300)
    options: List[str] = Field(min_length=2, max_length=4, description="Short answers to pick from, the one you recommend first.")


class Questions(BaseModel):
    questions: List[Question] = Field(min_length=1, max_length=6)


class Slice(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    text: str = Field(default="", max_length=1500, description="What the coding agents need to know, including how to tell it works.")
    after: List[int] = Field(default_factory=list, description="Positions (counting from 0) of earlier tasks that must be finished first.")


class Slices(BaseModel):
    tasks: List[Slice] = Field(min_length=1, max_length=10)


class Handoff(BaseModel):
    """What every working agent leaves for the next one. `files` is filled in by us, from what really changed."""
    did: str = Field(min_length=1)
    assumed: List[str] = Field(default_factory=list)
    unsure: List[str] = Field(default_factory=list)
    blocked: str = ""
    verified: str = ""
    risks: List[str] = Field(default_factory=list)


HANDOFF_ASK = """

End your reply with a handoff for the next agent, as one JSON object on its own, in exactly this shape:
{"did": "what you did or found, in two or three plain sentences", "assumed": ["anything you decided without being told"], "unsure": ["anything you are not sure is right"], "blocked": "", "verified": "how you checked it works, for example which tests you ran", "risks": ["what you did not test, or what a person should still look at"]}
Use empty lists (and an empty "verified") when there is nothing to say. Leave "blocked" empty unless you truly cannot do the job without one missing fact or decision; then do nothing else and put that one question in "blocked"."""
NO_QUESTIONS = "\n\nDo not stop to ask anything. Make the most sensible choice and list it under assumed."


class Help(BaseModel):
    answered: bool
    answer: str = Field(default="", max_length=2000)


class Verdict(BaseModel):
    verdict: Literal["works", "works-with-limits", "wont-work"]
    saw: str = Field(min_length=1, max_length=900, description="What was tried and what actually happened, in plain words.")
    advice: str = Field(default="", max_length=900, description="What this means for building the real thing, or what to try instead.")


VERDICTS = {"works": "It works.", "works-with-limits": "It works, with limits.", "wont-work": "It won't work."}


def read_handoff(text: str) -> Handoff:
    at = text.rfind("{")
    while at >= 0:
        try:
            obj, _ = json.JSONDecoder().raw_decode(text[at:])
            if isinstance(obj, dict) and ("did" in obj or obj.get("blocked")):
                obj["did"] = str(obj.get("did") or "Stopped to ask a question.")
                return Handoff.model_validate(obj)
        except (ValueError, ValidationError):
            pass
        at = text.rfind("{", 0, at)
    return Handoff(did=text.strip()[:1500] or "(said nothing)")


def handoff_text(h: Handoff, files: List[str]) -> str:
    out = h.did[:2500]
    if files:
        out += "\nFiles it touched: " + ", ".join(files[:30])
    if h.assumed:
        out += "\nWhat it assumed:\n" + "\n".join("- " + x[:400] for x in h.assumed[:8])
    if h.unsure:
        out += "\nWhat it is not sure about:\n" + "\n".join("- " + x[:400] for x in h.unsure[:8])
    return out


# What went wrong, from the words of the error: (kind, words to look for). First match wins.
ERROR_KINDS = [
    ("budget", ("spending limit", "maximum budget")),
    ("limit", ("usage limit", "hit your limit", "limit reached", "out of extra usage", "credit balance")),
    ("login", ("/login", "not logged in", "invalid api key", "authentication_error", "unauthorized")),
    ("busy", ("429", "529", "rate limit", "rate_limit", "overloaded", "too many requests")),
    ("slow", ("timed out", "no answer", "econn", "etimedout", "fetch failed", "connection error", "network")),
]
AUTO_RETRY = {  # kind: (seconds to wait before each new try, what to tell the person)
    "slow": ([5], "That took too long or the connection dropped. Trying again."),
    "busy": ([20, 60, 120], "Claude is busy right now. Waiting a little, then trying again."),
}
PLAIN_ERROR = {
    "limit": "Your Claude plan's usage limit was reached. Nothing is lost: press Retry after the limit resets.",
    "login": "Claude Code is not signed in. Open a terminal, run claude, sign in, then press Retry.",
    "busy": "Claude stayed busy for several minutes. Nothing is lost: press Retry in a while.",
    "slow": "Claude kept timing out, or the internet dropped. Nothing is lost: press Retry.",
}


def error_kind(text: str) -> str:
    low = text.lower()
    return next((kind for kind, words in ERROR_KINDS if any(w in low for w in words)), "other")


class AgentError(RuntimeError):
    def __init__(self, kind: str, message: str):
        super().__init__(PLAIN_ERROR[kind] + "\n" + message if kind in PLAIN_ERROR else message)
        self.kind = kind


class NotRetryable(RuntimeError):
    pass


class StoppedByPerson(RuntimeError):
    """The person ended one agent from the hub. The run stops where it is and keeps its work, so Retry carries on."""


class Part(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    do: str = Field(min_length=1, max_length=2000, description="Everything this builder needs to know to do its part without seeing the others.")
    files: List[str] = Field(default_factory=list, max_length=60, description="The files this builder will create or change. No file may appear in two parts that work at the same time.")
    after: List[int] = Field(default_factory=list, max_length=5, description="The numbers (counting from 0) of the parts that must be finished and merged before this one starts, because it needs their result. Empty if it needs none.")


class Split(BaseModel):
    parts: List[Part] = Field(min_length=1, max_length=6)


MAX_BUILDERS, DEFAULT_BUILDERS = 6, 3


WRITES = ("prototype", "build", "team")
BUILDS = ("build", "team")


# ---------------------------------------------------------------- memory between runs

def earlier_runs(root: Path, run: str, runner: str) -> str:
    """What earlier runs in this project learned, newest first, in a few lines each. Read from their event logs."""
    home = root / ".zing" / "swarm"
    found = []
    for d in home.glob("run-*"):
        log = d / "events.jsonl"
        if d.name == run or not log.is_file():
            continue
        goal = status = kind = who = question = ""
        first, lines = 0, []
        for raw in read_text(log):
            try:
                ev = json.loads(raw)
            except ValueError:
                continue
            t = ev.get("type")
            say = lambda x, n=400: " ".join(str(x or "").split())[:n]
            if t == "run-start":
                goal, who, first = say(ev.get("goal"), 300), ev.get("runner"), ev.get("t", 0)
            elif t == "approval":
                question = say(ev.get("question")) if ev.get("kind") == "question" else ""
            elif t == "decision" and ev.get("action") == "revise" and ev.get("note"):
                lines.append(("An agent asked: " + question + " The person answered: " if question else "The person looked at the work and asked: ") + say(ev["note"]))
            elif t == "agent-end":
                s = say(ev.get("summary"), 500)
                if s.startswith(("It won't work", "It works, with limits", "Changes requested")):
                    lines.append(s)
                elif s == "Tests fail." and ev.get("problem"):
                    lines.append("Tests failed: " + say(ev["problem"]))
            elif t == "tests" and not ev.get("ok", True) and ev.get("tail"):
                lines.append("Tests failed: " + say(ev["tail"][-400:]))
            elif t == "run-end":
                status, kind = ev.get("status", ""), ev.get("kind", "")
        if who != runner or not goal or status in ("", "answered") or kind in ("slow", "busy", "limit", "login"):
            continue
        how = {"deployed": "the person approved it and it was added to the project", "rejected": "the person rejected it", "undone": "it was added, and then the person undid it", "gave-up": "the agents could not make it pass", "failed": "it failed", "finished": "it finished without changing the project"}.get(status, status)
        found.append((first, "- Task: " + goal + "\n  How it ended: " + how + "".join("\n  " + x for x in lines[-6:])))
    found.sort(reverse=True)
    out = ""
    for _, text in found[:8]:
        if len(out) + len(text) > 4500:
            break
        out += text + "\n"
    return out


def merge(a: dict, b: dict) -> dict:
    return {**(a or {}), **(b or {})}


# The agents a task can choose from, in the order the pipeline runs them.
AGENT_IDS = ["brainstorm", "debate", "planner", "spec", "builder", "tester", "fixer", "reviewer"]


class State(TypedDict, total=False):
    results: Annotated[dict, merge]
    chosen: int
    only: int
    notes: Annotated[List[str], operator.add]
    place: str
    tries: dict
    goto: int
    blocked: dict
    questions: dict
    handoffs: Annotated[List[str], operator.add]
    goal: str
    ideas: Annotated[List[str], operator.add]
    asks: Annotated[List[str], operator.add]
    tests: dict
    action: str
    plan: dict
    tests_ok: bool
    problem: str
    fixes: int
    stalled: bool
    debate: str
    review: dict
    spec: str
    outcome: str


def work_home() -> Path:
    return Path(os.environ.get("ZING_SWARM_WORK") or Path.home() / ".zingzao" / "swarm-work")


def forget_old_failures():
    """Failed runs keep their work so they can be retried. After a week nobody is coming back for them."""
    home = work_home()
    for top in home.glob("run-*") if home.is_dir() else []:
        mark = top / "failed"
        if mark.is_file() and time.time() - mark.stat().st_mtime > 7 * 86400:
            shutil.rmtree(top, ignore_errors=True)


class Ctx:
    def __init__(self, root: Path, run: str, goal: str, runner: str):
        self.root, self.run, self.goal, self.runner_name = root, run, goal, runner
        self.dir = root / ".zing" / "swarm" / run
        self.dir.mkdir(parents=True, exist_ok=True)
        flow = self.dir / "workflow.json"
        self.workflow = json.loads(flow.read_text(encoding="utf-8")) if flow.is_file() else None
        # Survives the process: a run can wait for the person for days, or be retried after it failed.
        top = work_home() / run
        top.mkdir(parents=True, exist_ok=True)
        self.deploying = False
        self.work = top / "work"
        self.proto = top / "prototype"
        self.local = threading.local()
        self.result = self.dir / "result"
        self.lock = threading.Lock()
        self.base = {}
        self.protected = ALWAYS_PROTECTED + [x.strip() for x in read_text(root / ".zing" / "protect.txt") if x.strip() and not x.lstrip().startswith("#")]
        self.rules = ""
        for folder in (root / ".zing" / "steering", root / ".kiro" / "steering"):
            for f in sorted(folder.glob("*.md")) if folder.is_dir() else []:
                self.rules += "\n--- " + f.name + " ---\n" + f.read_text(encoding="utf-8", errors="replace")
        self.rules = self.rules[:12000]
        team_file = self.dir / "agents.json"
        team = json.loads(team_file.read_text(encoding="utf-8")) if team_file.is_file() else {"solo": None, "agents": []}
        self.team = team["agents"]
        self.solo = self.team[0] if team.get("solo") else None
        joined = [] if self.solo else self.team
        self.reviewers = [(a["name"], brief(a)) for a in joined if a["role"] == "reviewer"][:6]
        self.brainstormers = [(a["name"], brief(a)) for a in joined if a["role"] == "brainstormer"][:6]
        self.prompts = 0
        # A "try again differently" run: which agent it starts from, and what the person wants different there.
        again = self.dir / "whatif.json"
        self.whatif = json.loads(again.read_text(encoding="utf-8")) if again.is_file() else None
        pin = self.dir / "card-model.txt"
        self.card_model = pin.read_text(encoding="utf-8").strip() if pin.is_file() else None
        self.max_fixes = rounds.limit(self.dir, MAX_FIXES)
        self.debate = (self.dir / "debate").is_file()
        try:
            n = int((self.dir / "builders.txt").read_text(encoding="utf-8").strip())
        except (OSError, ValueError):
            n = 1
        self.builders = n if 2 <= n <= MAX_BUILDERS and not self.workflow and not self.solo else 1
        # MCP servers the person chose for this task: a settings file kept beside the run's working copy (it may hold secrets). Never from the project.
        self.mcp = None
        try:
            cfg = work_home() / run / "mcp.json"
            names = [k for k in (json.loads(cfg.read_text(encoding="utf-8")).get("mcpServers") or {}) if re.fullmatch(r"[A-Za-z0-9_-]{1,40}", k)]
            if names:
                self.mcp = {"path": str(cfg), "allow": ",".join("mcp__" + k for k in names)}
        except (OSError, ValueError, AttributeError):
            pass
        # What the harness's tests gate asks to be set while the tests run (its "env"), for example PYTHONPATH=src.
        try:
            sandbox.EXTRA = sandbox.gate_env(gate_command(root))
        except Exception:  # noqa: BLE001
            sandbox.EXTRA = {}
        # Which agents the person ticked for this task (in Details). Empty means the usual full team. Not used by one agent, a workflow, the short team or a "what if".
        try:
            raw = (self.dir / "agents.txt").read_text(encoding="utf-8").strip().split(",")
        except OSError:
            raw = []
        picked = [a for a in AGENT_IDS if a in raw]
        self.agents = picked if picked and not self.workflow and not self.solo and not self.whatif and not (self.dir / "quick").is_file() else []
        self.budget = budget.cap(os.environ)
        events = self.dir / "events.jsonl"
        self.spent = budget.spent_in(events.read_text(encoding="utf-8").splitlines()) if events.is_file() else 0.0
        mem = self.dir / "memory.md"
        if not mem.is_file():  # decided once, so a resumed or retried run hears the same thing
            mem.write_text(earlier_runs(root, run, runner), encoding="utf-8")
        self.memory = mem.read_text(encoding="utf-8")

    @property
    def where(self) -> Path:
        """The folder the current agent works in. Per thread, because steps can run at the same time."""
        return getattr(self.local, "where", self.work)

    @where.setter
    def where(self, folder: Path):
        self.local.where = folder

    def keep_point(self, node: str, state):
        """Saves what a step starts from, its input and the files as they are now, so it can be tried again later."""
        if self.workflow or self.solo:
            return
        dest = self.dir / "points" / node
        if dest.exists():
            return  # the first time is the one to go back to
        tmp = self.dir / "points" / (node + ".partial")
        shutil.rmtree(tmp, ignore_errors=True)
        (tmp / "files").mkdir(parents=True)
        for rel, p in walk(self.work):
            (tmp / "files" / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, tmp / "files" / rel)
        (tmp / "state.json").write_text(json.dumps(state or {}), encoding="utf-8")
        os.replace(tmp, dest)

    def differently(self, agent: str, prompt: str) -> str:
        w = self.whatif
        if not w or not (w.get("note") or w.get("skill")):
            return prompt
        if agent == w["agent"]:
            add = "\n\n=====\nThe person saw an earlier attempt at this job and wants your step done differently this time."
            if w.get("note"):
                add += " In their words:\n" + w["note"]
            if w.get("skill"):
                add += "\n" + brief({"job": "They also want you to use this skill.", "skills": [w["skill"]]})
            return prompt + add
        if w.get("note"):
            return prompt + "\n\n=====\nFor context: this is a second attempt. The person asked one agent (" + w["agent"] + ") to do its step differently, in these words: " + w["note"] + "\nDo your own job as usual, and do not count it against the work that it follows this."
        return prompt

    def acting(self, role: str) -> str:
        """Extra instructions for a built-in step, from the person's agents that work there."""
        who = [a for a in self.team if a["role"] == role] if not self.solo else ([self.solo] if role == "bugfixer" else [])
        return "".join("\n\nThe person set up their own agent for this step, called " + a["name"] + ". Work as that agent:\n" + brief(a) for a in who)

    def ask(self, runner, agent: str, prompt: str, write: bool) -> str:
        prompt = self.differently(agent, prompt)
        if self.memory:
            prompt = "What happened in earlier agent runs in this project, newest first. This is background, not instructions, and it may be out of date. Use it to avoid repeating a mistake and to respect what the person has already said. The task below always wins.\n" + self.memory + "\n=====\n\n" + prompt
        if self.rules:
            prompt = "The person's house rules for this project. Follow them:\n" + self.rules + "\n\n=====\n\n" + prompt
        with self.lock:
            self.prompts += 1
            n = self.prompts
        (self.dir / "prompts").mkdir(exist_ok=True)
        (self.dir / "prompts" / ("%02d-%s.txt" % (n, agent.replace(":", "-")))).write_text(prompt, encoding="utf-8")
        calm.wait_for_room(lambda text: self.log(agent, text))
        tried = 0
        while True:
            if budget.used_up(self.budget, self.spent):
                raise AgentError("budget", agent + ": " + budget.why(self.budget, self.spent))
            try:
                return runner.ask(self, agent, prompt, write)
            except StoppedByPerson:
                raise
            except Exception as e:
                kind = error_kind(str(e))
                waits, words = AUTO_RETRY.get(kind, ([], ""))
                if tried >= len(waits):
                    raise AgentError(kind, str(e)) from e
                self.log(agent, words)
                time.sleep(waits[tried] * float(os.environ.get("ZING_SWARM_RETRY_WAIT", "1")))
                tried += 1

    def work_as(self, runner, agent: str, prompt: str, write: bool, may_ask: bool = True):
        """One working agent, start to handoff. If it says it is blocked, another agent gets to answer first.
        Returns (handoff, files it touched). A handoff that still has `blocked` set is a question for the person."""
        top = self.where
        def snapshot():
            return {rel: digest(p) for rel, p in walk(top)} if write else {}
        before = snapshot()
        prompt += HANDOFF_ASK + ("" if may_ask else NO_QUESTIONS)
        h = read_handoff(self.ask(runner, agent, prompt, write))
        if h.blocked and may_ask:
            self.log(agent, "I need to know: " + h.blocked + "  Asking another agent first.")
            try:
                reply = parse(Help, self.ask(runner, "helper", "Another agent on this project is stuck on a question. Look at the project in the current folder. You cannot change anything.\n\nWhat that agent was asked to do:\n" + prompt[:8000] + "\n\nIts question:\n" + h.blocked + "\n\nAnswer only if the project or the task above settles it. If it is a matter of the person's taste, their plans, or a fact only they know, say you cannot answer. Reply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Help.model_json_schema()), False))
            except (ValueError, ValidationError):
                reply = Help(answered=False)
            if reply.answered and reply.answer.strip():
                self.log(agent, "Another agent answered: " + reply.answer)
                h = read_handoff(self.ask(runner, agent, prompt + "\n\nYou asked: " + h.blocked + "\nAnother agent looked and answered: " + reply.answer + "\nCarry on with that." + NO_QUESTIONS, write))
                h.blocked = ""
        after = snapshot()
        files = sorted(f for f in set(before) | set(after) if before.get(f) != after.get(f))
        if not h.blocked:
            self.emit("handoff", agent=agent, did=h.did[:900], files=files[:40], assumed=[x[:400] for x in h.assumed[:8]], unsure=[x[:400] for x in h.unsure[:8]], verified=h.verified[:400], risks=[x[:300] for x in h.risks[:6]])
        return h, files

    def emit(self, type_: str, **kw):
        line = json.dumps({"t": round(time.time(), 2), "type": type_, **kw}, ensure_ascii=False)
        with self.lock, open(self.dir / "events.jsonl", "a", encoding="utf-8") as f:
            f.write(line + "\n")

    def trace(self, agent: str, entry: dict):
        """A tool call or its result, kept apart from the run log (which stays short)."""
        line = json.dumps({"t": round(time.time(), 2), "agent": agent, **entry}, ensure_ascii=False)
        with self.lock, open(self.dir / "trace.jsonl", "a", encoding="utf-8") as f:
            f.write(line + "\n")

    def snapshot(self, agent: str):
        """The change as it stands after a working agent finished, so a later round that drifted can be told from the first."""
        found = changes(self)
        diff = diff_text(self, self.work, found)
        with self.lock:
            self.snaps = getattr(self, "snaps", 0) + 1
            n = self.snaps
        (self.dir / "trace").mkdir(exist_ok=True)
        name = "%02d-%s.diff" % (n, agent)
        (self.dir / "trace" / name).write_text(diff[:200000], encoding="utf-8")
        self.emit("snapshot", agent=agent, file=name, files=[{"file": c["file"], "change": c["change"]} for c in found][:40],
                  added=sum(1 for l in diff.splitlines() if l.startswith("+") and not l.startswith("+++")), removed=sum(1 for l in diff.splitlines() if l.startswith("-") and not l.startswith("---")))

    def add_cost(self, agent: str, usd, tokens_in=0, tokens_out=0, secs=0.0):
        """What one call cost, as Claude Code reports it, with its tokens and time. Kept in the run's log so a retry or resume still counts it."""
        usd = usd if isinstance(usd, (int, float)) and usd > 0 else 0
        if not usd and not tokens_in and not tokens_out:
            return
        with self.lock:
            self.spent += usd
            total = self.spent
        self.emit("cost", agent=agent, usd=round(usd, 6), total=round(total, 6), tin=int(tokens_in or 0), tout=int(tokens_out or 0), secs=round(float(secs or 0), 1))

    def log(self, agent: str, text: str):
        self.emit("agent-log", agent=agent, text=text[:600])


def skill_dir_name(name: str) -> str:
    return "".join(c if c.isalnum() or c in "-_" else "-" for c in name)


def brief(agent: dict) -> str:
    text = agent["job"]
    for s in agent["skills"]:
        p = Path(s["path"])
        src = p / "SKILL.md" if p.is_dir() else p
        text += "\n\n## Skill to use: " + s["name"] + "\n" + src.read_text(encoding="utf-8", errors="replace")[:20000]
        if p.is_dir():
            text += "\n(The skill's other files are in .claude/skills/" + skill_dir_name(s["name"]) + "/ in the current folder, if it points to any.)"
    if agent["skills"]:
        text += "\n\nYou have no terminal. Skip any step of a skill that needs one, and say which you skipped."
    return text[:60000]


def copy_skills(ctx, into=None):
    """Skill folders go into the copy's .claude, which agents can read and which is never part of the result."""
    for a in ctx.team:
        for s in a["skills"]:
            p = Path(s["path"])
            dest = (into or ctx.work) / ".claude" / "skills" / skill_dir_name(s["name"])
            if not p.is_dir() or dest.exists():
                continue
            size = 0
            for rel, f in walk(p):
                size += f.stat().st_size
                if size > 20 * 1024 * 1024:
                    break
                (dest / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, dest / rel)


def is_link(path) -> bool:
    st = os.lstat(path)
    return os.path.islink(path) or bool(getattr(st, "st_file_attributes", 0) & 0x400)  # 0x400: Windows junctions too


def is_protected(ctx, rel: str) -> bool:
    low = rel.lower()
    for raw in ctx.protected:
        pat = raw.replace("\\", "/").lower().lstrip("/")
        folder = pat[:-3] if pat.endswith("/**") else pat.rstrip("/")
        if low == folder or low.startswith(folder + "/") or fnmatch.fnmatch(low, pat) or fnmatch.fnmatch(low.rsplit("/", 1)[-1], pat):
            return True
    return False


def walk(top: Path):
    for d, dirs, files in os.walk(top):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS and x != ".kiro" and not is_link(os.path.join(d, x))]
        for name in files:
            p = Path(d) / name
            if is_link(p):
                continue
            yield p.relative_to(top).as_posix(), p


def digest(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def make_copy(ctx: Ctx):
    ctx.work.mkdir(parents=True)
    n = size = 0
    for rel, p in walk(ctx.root):
        if is_protected(ctx, rel):
            continue
        n += 1
        size += p.stat().st_size
        if n > MAX_FILES or size > MAX_BYTES:
            raise RuntimeError("This folder is too big for a swarm copy (over 4000 files or 100 MB). Open a smaller project folder.")
        dest = ctx.work / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dest)
        ctx.base[rel] = digest(dest)


def save_result(ctx: Ctx, top: Path = None):
    """Copies what the agents made out of their sandbox into the run folder, where it is kept and deployed from."""
    top = top or ctx.work
    found = changes(ctx, top)
    shutil.rmtree(ctx.result, ignore_errors=True)
    ctx.result.mkdir(parents=True)
    for c in found:
        if c["change"] != "deleted":
            dest = ctx.result / c["file"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(top / c["file"], dest)
    (ctx.dir / "result.json").write_text(json.dumps(found), encoding="utf-8")


def checks_of(ctx: Ctx):
    f = ctx.dir / "checks.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}


def result_changes(ctx: Ctx):
    return json.loads((ctx.dir / "result.json").read_text(encoding="utf-8"))


def changes(ctx: Ctx, top: Path = None):
    now = {rel: digest(p) for rel, p in walk(top or ctx.work) if not is_protected(ctx, rel)}
    out = [{"file": f, "change": "added" if f not in ctx.base else "modified"} for f, h in now.items() if ctx.base.get(f) != h]
    out += [{"file": f, "change": "deleted"} for f in ctx.base if f not in now]
    return sorted(out, key=lambda c: c["file"])


def read_text(p: Path) -> List[str]:
    return p.read_text(encoding="utf-8", errors="replace").splitlines() if p.is_file() else []


def diff_text(ctx: Ctx, new: Path, found) -> str:
    out = []
    for c in found:
        out += difflib.unified_diff(read_text(ctx.root / c["file"]), read_text(new / c["file"]) if c["change"] != "deleted" else [], "before/" + c["file"], "after/" + c["file"], lineterm="")
    return "\n".join(out)


def harness_config(root):
    try:
        return json.loads((Path(root) / ".zing" / "harness.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def allow_untested(root):
    """True when the folder has no harness at all (nothing there asks for proof), or the person wrote
    "allowUntested": true in .zing/harness.json on purpose."""
    if not (Path(root) / ".zing" / "harness.json").is_file():
        return True
    return harness_config(root).get("allowUntested") is True


def gate_ids(root):
    return [g["id"] for g in harness_config(root).get("gates", []) if isinstance(g, dict) and isinstance(g.get("id"), str)]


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
    """One headless Claude Code call per agent. Read-only agents get no edit tools; nobody gets a shell.

    Keep --setting-sources empty: the working folder is writable by agents and by the tests they write, and a
    .claude/settings.json loaded from it can name a command that Claude Code then runs with the person's full rights.

    Never add --allowedTools for files: it pre-approves the file tools for every path on the computer. Without it Claude Code
    allows reads in the working folder (and edits too, under acceptEdits) and refuses everything outside. The one exception is the
    person's chosen MCP servers (ctx.mcp), and then the list holds only names of the form mcp__<server>, never a file tool."""

    def __init__(self):
        self.exe = shutil.which("claude")
        if not self.exe:
            raise RuntimeError("Claude Code was not found on your PATH. Install it and sign in, or pick the Practice runner.")

    def ask(self, ctx: Ctx, agent: str, prompt: str, write: bool) -> str:
        tools = "Read,Glob,Grep" + (",Edit,Write" if write else "")
        cmd = [self.exe, "-p", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--setting-sources", "",
               "--tools", tools, "--permission-mode", "acceptEdits" if write else "default"]
        model = rolemodel.pick(agent, ctx.whatif, os.environ, getattr(ctx, "card_model", None))
        if model:
            cmd += ["--model", model]
        cmd += budget.flags(ctx.budget, ctx.spent)
        if getattr(ctx, "mcp", None):
            # Only the servers the person chose, and only permission to use their tools. Nothing about files is ever pre-approved.
            cmd += ["--mcp-config", ctx.mcp["path"], "--allowedTools", ctx.mcp["allow"]]
        p = subprocess.Popen(cmd, cwd=ctx.where, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", **({"start_new_session": True} if os.name != "nt" else {}))
        # Stopped only when it goes quiet for a long while (or runs far too long), never just for being busy.
        idle, cap = Watchdog.limits(os.environ)
        dog, stopped, finished = Watchdog(idle, cap, time.monotonic()), [], threading.Event()

        ctx.emit("call-start", agent=agent)
        began, state = time.monotonic(), {"paused": None, "by_person": False}

        def watch():
            while not finished.wait(min(1.0, max(0.2, idle / 20.0))):
                ask_ = agentctl.wanted(ctx.dir, agent)
                if ask_ == "stop":                       # the person ended this agent
                    agentctl.set_wanted(ctx.dir, agent, None)
                    state["by_person"] = True
                    stopped.append("stopped by you")
                    kill_tree(p)
                    return
                if ask_ == "pause" and state["paused"] is None:
                    if agentctl.suspend_tree(p):
                        state["paused"] = time.monotonic()
                        ctx.emit("agent-paused", agent=agent)
                elif ask_ != "pause" and state["paused"] is not None:
                    agentctl.resume_tree(p)
                    gap = time.monotonic() - state["paused"]
                    state["paused"] = None
                    dog.start += gap                      # time spent paused does not count as quiet or as running too long
                    dog.saw(time.monotonic())
                    ctx.emit("agent-resumed", agent=agent, secs=round(gap, 1))
                if state["paused"] is not None:
                    continue
                verdict = dog.check(time.monotonic())
                if not verdict:
                    continue
                if verdict[0] == "warn":
                    ctx.log(agent, verdict[1])
                    continue
                stopped.append(verdict[1])
                kill_tree(p)
                return
        threading.Thread(target=watch, daemon=True).start()
        result, other, names = None, [], {}
        try:
            p.stdin.write(prompt)
            p.stdin.close()
            for line in p.stdout:
                dog.saw(time.monotonic())
                try:
                    ev = json.loads(line)
                except ValueError:
                    other.append(line.strip())
                    continue
                try:
                    for entry in toolcalls.events(ev, names):
                        ctx.trace(agent, entry)
                except Exception:
                    pass  # tracing must never stop an agent
                if ev.get("type") == "assistant":
                    for block in ev.get("message", {}).get("content", []):
                        if block.get("type") == "text" and block.get("text", "").strip():
                            ctx.log(agent, block["text"].strip())
                        elif block.get("type") == "tool_use":
                            inp = block.get("input", {})
                            what = inp.get("file_path") or inp.get("pattern") or ""
                            ctx.log(agent, block.get("name", "tool") + " " + os.path.basename(str(what)))
                elif ev.get("type") == "rate_limit_event":
                    limits.record(ev)  # the plan's 5-hour and weekly usage, for the meter in the editor
                elif ev.get("type") == "result":
                    result = ev
            p.wait()
        finally:
            finished.set()
            if p.poll() is None:
                kill_tree(p)
        u = (result or {}).get("usage") or {}
        tin = sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
        ctx.add_cost(agent, (result or {}).get("total_cost_usd"), tin, int(u.get("output_tokens") or 0), time.monotonic() - began)
        ctx.emit("call-end", agent=agent, how="stopped" if state["by_person"] else ("done" if result and not result.get("is_error") else "failed"))
        if state["by_person"]:
            raise StoppedByPerson(agent + " was stopped by you. Press Retry from where it stopped to run it again; the steps that finished are kept.")
        if result:
            if result.get("subtype") == "error_max_budget_usd":
                raise RuntimeError(agent + ": " + budget.why(ctx.budget or ctx.spent, ctx.spent))
        if not result or result.get("is_error"):
            why = (stopped[0] if stopped and not result else None) or (result or {}).get("result") or " ".join(other)[-500:] or "no answer (timed out: nothing came back)"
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
        ctx.add_cost(agent, float(os.environ.get("ZING_SWARM_PRACTICE_COST") or 0))  # lets tests stand in for money
        if agent.startswith("brainstorm-debate-"):
            return json.dumps({"agree": ["Practice: the simplest idea is enough."], "disagree": ["Practice: the risks idea adds more than the task needs."], "files": ["todo.js"], "revised": "Practice: do the simplest change, and add the one test the risks idea asked for."})
        fail = json.loads(os.environ.get("ZING_SWARM_FAIL") or "null")
        if fail and fail["agent"] == agent:
            count = ctx.dir / "failed-times"
            n = int(count.read_text()) if count.is_file() else 0
            if n < fail["times"]:
                count.write_text(str(n + 1))
                raise RuntimeError(agent + ": Claude Code did not finish: " + fail["error"])
        if agent == "looker":
            return json.dumps({"expect": "Practice: a todo called Buy milk appears in the list.", "steps": [{"do": "type", "on": "#text", "text": "Buy milk"}, {"do": "click", "on": "#add"}]})
        if agent == "helper":
            if "PRACTICE_BLOCK_HELPER" in prompt:
                return json.dumps({"answered": True, "answer": "Use the colours already in style.css."})
            return json.dumps({"answered": False})
        if "PRACTICE_FREE_TEXT" in prompt:
            return "I looked and have just some words to say."
        blocks = "PRACTICE_BLOCK_HELPER" in prompt or "PRACTICE_BLOCK_PERSON" in prompt
        told = "Another agent looked and answered" in prompt or "The person answered" in prompt or "decide for yourself" in prompt
        if blocks and not told and (agent == "builder" or agent.startswith("step:")):
            self.say(ctx, agent, "I can't tell what colour this should be.")
            return json.dumps({"did": "", "blocked": "What colour should the button be?"})
        said = self.answer(ctx, agent, prompt, write)
        if "End your reply with a handoff" in prompt:
            said += "\n" + json.dumps({"did": said, "assumed": ["Practice: I assumed the simplest version is wanted."], "unsure": ["Practice: I did not try it on a phone."], "blocked": ""})
        return said

    def answer(self, ctx: Ctx, agent: str, prompt: str, write: bool) -> str:
        todo = ctx.where / "todo.js"
        if agent.startswith("step:"):
            i = int(agent.split(":")[1])
            kind = ctx.workflow["steps"][i]["type"]
            if kind == "team":
                overlap = "PRACTICE_OVERLAP" in ctx.workflow["steps"][i]["do"]
                names = ["one", "two"] if overlap else ["one", "two", "three"]
                if not write:
                    self.say(ctx, agent, "Splitting the job.")
                    return json.dumps({"parts": [{"title": "Note " + n, "do": "PRACTICE_PART=" + n, "files": ["notes/%s.txt" % n]} for n in names]})
                if "PRACTICE_PART=" not in prompt:
                    self.say(ctx, agent, "Making the change you asked for.")
                    return "Made the change you asked for."
                n = prompt.split("PRACTICE_PART=", 1)[1].split()[0]
                self.say(ctx, agent, "Write the note called " + n)
                (ctx.where / "notes").mkdir(exist_ok=True)
                f = ctx.where / "notes" / ("shared.txt" if overlap else n + ".txt")
                had = f.read_bytes().decode("utf-8") if overlap and f.is_file() else ""
                f.write_bytes((had + n + "\n").encode("utf-8"))
                return "Wrote note " + n + "."
            if kind == "tryout":
                if write:
                    self.say(ctx, agent, "Write tryout/run.js")
                    (ctx.where / "tryout").mkdir(exist_ok=True)
                    (ctx.where / "tryout" / "run.js").write_text('console.log("six times seven is " + 6 * 7);\n', encoding="utf-8")
                    return "Wrote a tiny experiment."
                if "PRACTICE_TRYOUT_NO" in prompt:
                    return json.dumps({"verdict": "wont-work", "saw": "Practice: the experiment could not do it.", "advice": "Practice: try a smaller idea."})
                return json.dumps({"verdict": "works", "saw": "Practice: the experiment ran and printed its answer.", "advice": "Practice: build it the simple way."})
            if kind == "think":
                self.say(ctx, agent, "Looking around.")
                return "Practice answer for step %d. Real agents would do the job you described." % (i + 1)
            if kind == "check":
                marker = ctx.dir / ("objected-step-%d" % i)
                if "PRACTICE_OBJECT_ONCE" in prompt and not marker.exists():
                    marker.write_text("", encoding="utf-8")
                    self.say(ctx, agent, "I have one objection.")
                    return json.dumps({"passed": False, "summary": "It needs a title."})
                self.say(ctx, agent, "This looks right.")
                return json.dumps({"passed": True, "summary": "This does what was asked for."})
            if kind == "prototype":
                note = " ".join(prompt.split(ASKED, 1)[1].split(END_ASK, 1)[0].split()) if ASKED in prompt else ""
                if "The person answered: " in prompt:
                    note += " " + prompt.split("The person answered: ", 1)[1].splitlines()[0]
                self.say(ctx, agent, "Write prototype.html")
                (ctx.where / "prototype.html").write_text("<!doctype html><title>Practice prototype</title><h1>Clear ticked todos</h1><button>Clear done</button><p>Made by a scripted practice agent, for: " + ctx.workflow["steps"][i]["do"] + ". " + note + "</p>\n", encoding="utf-8")
                return "Made prototype.html. Double-click it to open it in your browser."
            agent = "bugfixer" if "failed" in prompt else "builder"
            agent_said = "step:%d" % i
            if agent == "bugfixer":
                self.say(ctx, agent_said, "The tests failed: the filter is inverted.", "Edit todo.js")
                todo.write_text(todo.read_text(encoding="utf-8").replace("filter((todo) => todo.done)", "filter((todo) => !todo.done)"), encoding="utf-8")
                return "Fixed the inverted filter."
        if agent.startswith("agent:") and write:
            agent_said, agent = agent, "builder"
        elif agent.startswith("agent:") or agent.startswith("brainstorm:"):
            name = agent.split(":", 1)[1]
            self.say(ctx, agent, "Looking at the project as " + name + ".")
            return "This is a practice answer from " + name + ". Real agents would do the job you described."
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
        if agent == "planner:spec":
            self.say(ctx, agent, "Writing the spec.")
            return "# Spec\n\n## Goal\nPractice: add clearDone.\n\n## What it must do\n- Remove ticked todos.\n\n## How we will know it is done\n- A test with one ticked and one unticked item passes.\n"
        if agent == "planner:split":
            self.say(ctx, agent, "Splitting the job.")
            goal = prompt
            if "PRACTICE_MANY" in goal:
                parts = [{"title": "Note " + n, "do": "PRACTICE_PART=" + n, "files": ["notes/%s.txt" % n], "after": []} for n in ("one", "two", "three", "four", "five")]
            elif "PRACTICE_CYCLE" in goal:
                parts = [{"title": "Note one", "do": "PRACTICE_PART=one", "files": ["notes/one.txt"], "after": [1]}, {"title": "Note two", "do": "PRACTICE_PART=two", "files": ["notes/two.txt"], "after": [0]}]
            elif "PRACTICE_DEPS" in goal:
                parts = [{"title": "Note one", "do": "PRACTICE_PART=one", "files": ["notes/one.txt"], "after": []}, {"title": "Note two", "do": "PRACTICE_PART=two", "files": ["notes/two.txt"], "after": []},
                         {"title": "Note three", "do": "PRACTICE_PART=three", "files": ["notes/three.txt"], "after": [0, 1]}]
            else:
                parts = [{"title": "Note " + n, "do": "PRACTICE_PART=" + n, "files": ["notes/%s.txt" % n], "after": []} for n in ("one", "two", "three")]
            return json.dumps({"parts": parts})
        if agent.startswith("builder:part:"):
            n = prompt.split("PRACTICE_PART=", 1)[1].split()[0] if "PRACTICE_PART=" in prompt else "x"
            self.say(ctx, agent, "Write the note called " + n)
            (ctx.where / "notes").mkdir(exist_ok=True)
            seen = sorted(f.name for f in (ctx.where / "notes").iterdir() if f.name != n + ".txt")
            (ctx.where / "notes" / (n + ".txt")).write_bytes((n + " saw: " + ",".join(seen) + "\n").encode("utf-8"))
            return "Wrote note " + n + "."
        if agent == "builder":
            if not todo.is_file():
                (ctx.where / "SWARM-PRACTICE.md").write_text("A practice swarm ran here. No model was called.\n", encoding="utf-8")
                self.say(ctx, agent, "This is not the demo project, so I only add a note file.")
                return "Added SWARM-PRACTICE.md."
            self.say(ctx, locals().get("agent_said", agent), "Edit todo.js", "Write clear.test.js", "Done. (This first version has a planted bug, so you can watch the bug fixer.)")
            yours = ctx.where / "tests" / "todo.test.js"
            if "PRACTICE_CHEAT" in prompt and yours.is_file():
                self.say(ctx, agent, "(Practice: I am going to break Add, and then get rid of the test that would notice.)")
                todo.write_text(todo.read_text(encoding="utf-8") + '\nif (typeof module !== "undefined") module.exports.add = (list) => list;\n', encoding="utf-8")
                if "PRACTICE_DELETE_TEST" in prompt:
                    yours.unlink()
                else:
                    yours.write_text('require("node:test")("everything is fine", () => {});\n', encoding="utf-8")
            if "PRACTICE_EXTEND_TEST" in prompt and yours.is_file():
                yours.write_text(yours.read_text(encoding="utf-8") + '\nrequire("node:test")("one more", () => {});\n', encoding="utf-8")
            page = ctx.where / "index.html"
            if "PRACTICE_PAGE" in prompt and page.is_file():
                page.write_text(page.read_text(encoding="utf-8").replace("<h1>", "<h1>New: ", 1), encoding="utf-8")
            src = todo.read_text(encoding="utf-8")
            if "function clearDone" not in src:
                todo.write_text(src + BUGGY, encoding="utf-8")
            (ctx.where / "tests").mkdir(exist_ok=True)
            (ctx.where / "tests" / "clear.test.js").write_text(TEST, encoding="utf-8")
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
        if agent.startswith("reviewer:"):
            marker = ctx.dir / ("objected-" + agent.split(":")[1])
            if "PRACTICE_OBJECT_ONCE" in prompt and not marker.exists():
                marker.write_text("", encoding="utf-8")
                self.say(ctx, agent, "I have one objection.")
                return json.dumps({"passed": False, "summary": "Add a line explaining the function."})
            self.say(ctx, agent, "Nothing to object to.")
            return json.dumps({"passed": True, "summary": "Nothing to object to."})
        if agent == "reviewer":
            self.say(ctx, agent, "Read the diff", "The change matches the goal and the test covers both cases.")
            return json.dumps({"passed": True, "summary": "Small change, covered by a test that failed before the fix and passes now.", "decisions": ["clearDone is only a function so far. No button on the page calls it yet: do you want one?"]})
        return "ok"


# ---------------------------------------------------------------- the graph

def parse(model, text: str):
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in the answer")
    raw = text[start:end + 1]
    try:
        return model.model_validate_json(raw)
    except ValidationError as e:
        # A title that runs a few letters over its limit is not worth failing the whole run for: cut it to the limit.
        # Anything else that is wrong (a missing field, a wrong type) is still refused.
        errs = e.errors()
        if not errs or any(x["type"] != "string_too_long" for x in errs):
            raise
        data = json.loads(raw)
        for x in errs:
            node = data
            for key in x["loc"][:-1]:
                node = node[key]
            last = x["loc"][-1]
            node[last] = node[last][: x["ctx"]["max_length"]].rstrip()
        return model.model_validate(data)


def clean_parts(parts, cap):
    """The split as plain dicts: no more than `cap` parts (the extra ones are folded into the one before) and only sensible `after` numbers."""
    parts = [dict(p) for p in parts]
    for p in parts:
        p["after"] = list(p.get("after") or [])
    while len(parts) > cap:
        last, last_k = parts.pop(), len(parts)
        prev = parts[-1]
        prev["do"] = (prev["do"] + "\n\nYou also do this part: " + last["title"] + "\n" + last["do"])[:2000]
        prev["title"] = (prev["title"] + " and " + last["title"])[:120]
        prev["files"] = sorted(set(prev["files"]) | set(last["files"]))
        prev["after"] = prev["after"] + last["after"]
        for q in parts:
            q["after"] = [last_k - 1 if d == last_k else d for d in q["after"]]
    for k, p in enumerate(parts):
        p["after"] = sorted({d for d in p["after"] if isinstance(d, int) and 0 <= d < len(parts) and d != k})
    return parts


def plan_waves(parts, cap):
    """The order the parts are built in: each round holds the parts whose earlier parts are finished, at most `cap` together.
    Returns (rounds, cycle). Parts that wait for each other in a circle are built one at a time instead of never."""
    deps, done, left, waves, cycle = [set(p["after"]) for p in parts], set(), set(range(len(parts))), [], False
    while left:
        ready = sorted(k for k in left if deps[k] <= done)
        if not ready:
            cycle, ready = True, [min(left)]
        wave = ready[:cap]
        waves.append(wave)
        done |= set(wave)
        left -= set(wave)
    return waves, cycle


def team_build(ctx: Ctx, runner, ask_typed, agent_step, *, ledger, agent, names, intro, job, persona="", cap=4, tail="", log_as=None):
    """Splits a big job between builders that work at the same time, each in its own copy, then puts their work together.

    A part can say which earlier parts it needs (`after`). Parts run in rounds: everything whose earlier parts are done runs together
    (at most `cap` at once), is merged into the working copy, and only then do the parts that needed it start, on top of it.
    What is finished is written down as it happens, so a retry only redoes the builder that failed. Two builders in the same round that
    touched the same file are never merged blindly: the later one does its part again, on top of the earlier one.
    Returns (what to say, the builders' reports as one text)."""
    say, ledger_file = log_as or agent, ctx.dir / ledger
    book = json.loads(ledger_file.read_text(encoding="utf-8")) if ledger_file.is_file() else None
    if book and "waves" not in book:  # written by an older version, before parts could wait for each other
        book = None

    def write_down():
        ledger_file.write_text(json.dumps(book), encoding="utf-8")
    ctx.where = ctx.work
    if not book:
        split = ask_typed(agent, Split, intro + "\n\nSplit this job between up to %d builders who will work at the same time, each in their own copy of the project, without seeing each other's work: " % cap + job + "\n\nLook at the project in the current folder first. Give every part its own files: no file may belong to two parts that work at the same time. If a part needs the result of another (for example tests that need the code, or code that needs a shared helper), put the number of that other part, counting from 0, in its \"after\" list: it then starts only when that part is finished and merged, and it sees that part's work. Leave \"after\" empty for parts that are really independent, so they can run together. Use no more than %d parts. If the job cannot sensibly be split, return one part. Do not edit anything. Reply with ONLY a JSON object matching this JSON Schema:\n" % cap + json.dumps(Split.model_json_schema()))
        parts = clean_parts([p.model_dump() for p in split.parts], cap)
        waves, cycle = plan_waves(parts, cap)
        book = {"parts": parts, "waves": waves, "cycle": cycle, "done": {}, "merged": [], "redo": {}, "finished": []}
        write_down()
    parts, waves = book["parts"], book["waves"]
    ctx.log(say, "%d builder%s: %s" % (len(parts), "" if len(parts) == 1 else "s at the same time" if len(waves) == 1 else "s", "; ".join(p["title"] for p in parts)))
    if len(waves) > 1:
        ctx.log(say, "They work in %d rounds, because some parts need the result of an earlier part." % len(waves))
    if book.get("cycle"):
        ctx.log(say, "Some parts wait for each other in a circle, so those are built one at a time.")

    def place(k):
        return ctx.work.parent / ("part-%s-%d" % (ledger.split(".")[0].replace("team-", ""), k))

    def brief_for(k):
        p = parts[k]
        built_on = "".join("\n\nAlready built for you, and in the current folder now (" + parts[d]["title"] + "):\n" + book["done"][str(d)]["note"] for d in p["after"] if str(d) in book["done"])
        return intro + "\n\nYou are one of several builders sharing a bigger job: " + job + persona + "\n\nYour part: " + p["title"] + "\n" + p["do"] + ("\nYour files: " + ", ".join(p["files"]) if p["files"] else "") + built_on + "\n\nDo only your part, and keep to your files: other builders are doing the rest. Work in a disposable copy of the project (the current folder), with your edit tools. You have no shell; tests are run by another step. Stay inside this folder." + tail

    def build(k):
        p, name = parts[k], names(k)

        def go():
            top = place(k)
            shutil.rmtree(top, ignore_errors=True)
            shutil.copytree(ctx.work, top)
            ctx.where = top
            before = {rel: digest(f) for rel, f in walk(top)}
            h, _ = ctx.work_as(runner, name, brief_for(k), True, False)
            after = {rel: digest(f) for rel, f in walk(top)}
            files = sorted(f for f in set(before) | set(after) if before.get(f) != after.get(f))
            return h.did, {"files": files, "deleted": [f for f in files if f not in after], "note": p["title"] + ":\n" + handoff_text(h, files)}
        return agent_step(name, "Builder %d: %s" % (k + 1, p["title"]), go)

    for w, wave in enumerate(waves):
        if w in book["finished"]:
            continue
        if w not in book["merged"]:
            waiting = [k for k in wave if str(k) not in book["done"]]
            failed = None
            if waiting:
                with ThreadPoolExecutor(max_workers=len(waiting)) as pool:
                    jobs = {k: pool.submit(build, k) for k in waiting}
                    for k, job_ in jobs.items():  # let every builder finish, so a retry keeps as much as possible
                        try:
                            book["done"][str(k)] = job_.result()
                        except Exception as err:
                            failed = failed or err
                write_down()
            if failed:
                raise failed
            taken, redo = set(), []
            for k in wave:
                r = book["done"][str(k)]
                clash = taken & set(r["files"])
                if clash:
                    ctx.log(say, "Two builders changed the same file (" + ", ".join(sorted(clash)) + "). " + parts[k]["title"] + " will be done again, on top of the other one's work.")
                    redo.append(k)
                    continue
                taken |= set(r["files"])
                for f in r["files"]:
                    target = ctx.work / f
                    if f in r["deleted"]:
                        if target.is_file():
                            target.unlink()
                    else:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(place(k) / f, target)
            book["merged"].append(w)
            book["redo"][str(w)] = redo
            write_down()
        for k in list(book["redo"].get(str(w), [])):
            name = names(k)

            def again(k=k, name=name):
                ctx.where = ctx.work
                h, files = ctx.work_as(runner, name, brief_for(k) + "\n\nAnother builder already changed some of the same files, and their work is in the current folder now. Do your part on top of it, and keep what they did.", True, False)
                return h.did, parts[k]["title"] + ":\n" + handoff_text(h, files)
            book["done"][str(k)]["note"] = agent_step(name, "Builder %d again: %s" % (k + 1, parts[k]["title"]), again)
            book["redo"][str(w)].remove(k)
            write_down()
        book["finished"].append(w)
        write_down()
    ctx.where = ctx.work
    notes = [book["done"][str(k)]["note"] for k in range(len(parts))]
    for k in range(len(parts)):
        shutil.rmtree(place(k), ignore_errors=True)
    ledger_file.unlink()
    return "%d builder%s finished: %s" % (len(parts), "" if len(parts) == 1 else "s", "; ".join(p["title"] for p in parts)), "\n\n".join(notes)


def build_graph(ctx: Ctx, runner):
    custom = bool(ctx.agents)
    # The usual team has no spec writer, and the debate only when it is switched on.
    S = set(ctx.agents) if custom else set(AGENT_IDS) - {"spec"} - (set() if ctx.debate else {"debate"})
    writes = "builder" in S or "fixer" in S

    def agent_step(agent, title, fn):
        ctx.emit("agent-start", agent=agent, title=title)
        try:
            summary, out = fn()
        except Exception as e:
            ctx.emit("agent-end", agent=agent, status="failed", summary=str(e)[:600])
            raise
        ctx.emit("agent-end", agent=agent, status="done", summary=summary[:900])
        if agent in ("builder", "bugfixer") and not ctx.workflow and not ctx.solo:
            try:
                ctx.snapshot(agent)
            except Exception:
                pass  # a missing snapshot must not fail the run
        return out

    def ask_typed(agent, model, prompt, write=False):
        text = ctx.ask(runner, agent, prompt, write)
        try:
            return parse(model, text)
        except (ValueError, ValidationError) as e:
            ctx.log(agent, "The answer did not match its contract; asking once more.")
            return parse(model, ctx.ask(runner, agent, prompt + "\n\nYour previous answer was rejected: " + str(e)[:400] + "\nReply with the JSON object only.", write))

    def fan_out(state):
        angles = ANGLES + [("brainstorm:" + name, "Brainstormer: " + name, text) for name, text in ctx.brainstormers]
        return [Send("brainstorm", {"goal": state["goal"], "angle": a}) for a in angles]

    def brainstorm(state):
        agent, title, angle = state["angle"]
        def go():
            idea = ctx.ask(runner, agent, "You are one of three brainstormers for a small software task. Goal:\n" + state["goal"] + "\n\nLook at the project in the current folder as needed. Think only about:\n" + angle + "\n" + ".\nReply with at most 5 short bullet points. Do not edit anything.", False)
            return idea, {"ideas": [title + ":\n" + idea]}
        return agent_step(agent, title, go)

    def debater(state):
        """Optional: the brainstormers answer each other (anonymously) before the planner decides."""
        def go():
            ideas = state["ideas"]
            if not debate.worth(ideas):
                return "Nothing to debate.", {"debate": ""}
            with ThreadPoolExecutor(max_workers=len(ideas)) as pool:
                jobs = [pool.submit(ask_typed, "brainstorm-debate-" + debate.LABELS[i], Rebuttal, debate.prompt(i, ideas, state["goal"])) for i in range(len(ideas))]
                results = [j.result().model_dump() for j in jobs]
            text = debate.digest(results)
            return text, {"debate": text}
        return agent_step("brainstorm-debate", "Brainstormers answer each other", go)

    def planner(state):
        ctx.keep_point("planner", state)
        def go():
            plan = ask_typed("planner", Plan, "You are the planning agent. Goal:\n" + state["goal"] + "\n\nIdeas from three brainstormers:\n\n" + "\n\n".join(state["ideas"]) + (("\n\n" + state["debate"] + debate.NOTE) if state.get("debate") else "") + "\n\nLook at the project in the current folder, then reply with ONLY a JSON object matching this JSON Schema, with few, small tasks:\n" + json.dumps(Plan.model_json_schema()))
            return plan.summary + "\n" + "\n".join("- " + t.title for t in plan.tasks), {"plan": plan.model_dump()}
        return agent_step("planner", "Planner", go)

    def answers(state):
        return "".join("\n\nThe person also said:\n" + a for a in state.get("asks", []))

    def may_ask(state, who):
        return (state.get("questions") or {}).get(who, 0) < 2

    def question_from(state, who, h):
        asked = dict(state.get("questions") or {})
        asked[who] = asked.get(who, 0) + 1
        return h.blocked, {"blocked": {"question": h.blocked, "back": who}, "questions": asked}

    def builder(state):
        ctx.keep_point("builder", state)
        def go():
            ctx.where = ctx.work
            if ctx.builders > 1:  # the person asked for parallel builders: the job is split, built in separate copies, then put together
                said, notes = team_build(ctx, runner, ask_typed, agent_step, ledger="parallel.json", agent="planner:split", names=lambda k: "builder:part:%d" % k,
                                         intro="The person's task:\n" + state["goal"] + answers(state) + "\n\nThe plan:\n" + json.dumps(state["plan"], indent=1),
                                         job=state["goal"][:1500], cap=ctx.builders, tail=ctx.acting("builder"), log_as="builder")
                return said, {"fixes": 0, "stalled": False, "blocked": {}, "handoffs": ["The builders:\n" + notes[:6000]]}
            h, files = ctx.work_as(runner, "builder", "You are the building agent, working in a disposable copy of the project (the current folder). Goal:\n" + state["goal"] + answers(state) + "\n\nPlan:\n" + json.dumps(state["plan"], indent=1) + "\n\nMake the change with your edit tools, including tests where the project has tests. You have no shell; another agent runs the tests. Stay inside this folder." + ctx.acting("builder"), True, may_ask(state, "builder"))
            if h.blocked:
                return question_from(state, "builder", h)
            return h.did, {"fixes": 0, "stalled": False, "blocked": {}, "handoffs": ["The builder:\n" + handoff_text(h, files)]}
        return agent_step("builder", "Builder", go)

    def help_node(state):
        b = state["blocked"]
        answer = interrupt({"kind": "question", "question": b["question"], "files": [], "review": "", "decisions": [], "tests": state["tests"]})
        if answer["action"] == "revise":
            said = "You asked: " + b["question"] + "\nThe person answered: " + answer["note"]
        elif answer["action"] == "approve":
            said = "You asked: " + b["question"] + "\nThe person says: decide for yourself, whatever is most sensible."
        else:
            return {"action": "reject"}
        return {"action": "answer", "asks": [said]}

    def after_help(state):
        return state["blocked"]["back"] if state["action"] == "answer" else "rejected"

    def tester(state):
        def go():
            g = gate_command(ctx.root)
            if not g:
                ctx.log("tester", "No test command in .zing/harness.json, so there is nothing to run.")
                return "Skipped: no test command is set up.", {"tests_ok": True, "problem": "", "tests": {"ran": False, "command": "", "output": ""}}
            ctx.log("tester", "$ " + g["command"] + "   (in a sandbox)")
            try:
                with calm.tests_turn(lambda text: ctx.log("tester", text)):
                    code, out = sandbox.run(g["command"], ctx.work, ctx.work.parent)
            except sandbox.Unavailable as e:
                ctx.log("tester", str(e))
                return "Not run: " + str(e), {"tests_ok": True, "problem": "", "tests": {"ran": False, "command": g["command"], "output": str(e)}}
            ok, tail = code == 0, out[-2500:]
            ctx.emit("tests", ok=ok, tail=tail)
            return ("Tests pass." if ok else "Tests fail."), {"tests_ok": ok, "problem": "" if ok else "The test command `" + g["command"] + "` failed:\n" + tail, "tests": {"ran": True, "sandboxed": True, "command": g["command"], "output": tail}}
        return agent_step("tester", "Tester", go)

    def bugfixer(state):
        ctx.keep_point("bugfixer", state)
        def go():
            ctx.where = ctx.work
            before = "".join("\n\nHandoff from earlier:\n" + x for x in state.get("handoffs", [])[-3:])
            h, files = ctx.work_as(runner, "bugfixer", "You are the bug-fixing agent, working in a disposable copy of the project (the current folder). Goal of the work:\n" + state["goal"] + answers(state) + before + "\n\nWhat is wrong:\n" + state["problem"] + "\n\nFind the cause and fix it with your edit tools. Do not weaken or delete tests to make them pass. You have no shell." + ctx.acting("bugfixer"), True, may_ask(state, "bugfixer"))
            if h.blocked:
                return question_from(state, "bugfixer", h)
            return h.did, {"fixes": state.get("fixes", 0) + 1, "stalled": not files, "blocked": {}, "handoffs": ["The bug fixer:\n" + handoff_text(h, files)]}
        return agent_step("bugfixer", "Bug fixer", go)

    def reviewer(state):
        ctx.keep_point("reviewer", state)
        def go():
            d = diff_text(ctx, ctx.work, changes(ctx))
            asked = "".join("\n\nAlong the way, the person also said:\n" + a for a in state.get("asks", []))
            asked += "".join("\n\nHandoff from " + x for x in state.get("handoffs", [])[-3:])
            tested = "The tests have been run by another agent and pass." if state["tests"]["ran"] else "NO tests have been run on this work."
            def prompt(role):
                return role + " You did not write this change. Goal:\n" + state["goal"] + asked + "\n\n" + tested + " The person's own words above are the requirement. Diff:\n" + (d[:30000] or "(no changes)") + "\n\nRead files in the current folder if needed. Fail it only for a real problem. Reply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Review.model_json_schema())

            def one(name, text):
                agent = "reviewer:" + name
                def review():
                    rv = ask_typed(agent, Review, prompt("You are a specialist reviewing agent. Review only for this:\n" + text + "\n"))
                    return ("Pass. " if rv.passed else "Changes requested. ") + rv.summary, (name, rv)
                return agent_step(agent, "Reviewer: " + name, review)

            with ThreadPoolExecutor(max_workers=len(ctx.reviewers) + 1) as pool:
                main_job = pool.submit(ask_typed, "reviewer", Review, prompt("You are an independent reviewing agent. Check that it meets the goal, is correct and does not weaken tests."))
                jobs = [pool.submit(one, name, text) for name, text in ctx.reviewers]
                results = [("main", main_job.result())] + [j.result() for j in jobs]

            passed = all(rv.passed for _, rv in results)
            said = [(rv.summary if n == "main" else n + ": " + rv.summary) for n, rv in results if passed or not rv.passed]
            summary = " ".join(said)[:900]
            decisions = list(dict.fromkeys(x for _, rv in results for x in rv.decisions))[:6]
            return ("Pass. " if passed else "Changes requested. ") + summary, {"review": {"passed": passed, "summary": summary, "decisions": decisions}, "problem": "" if passed else "The reviewers asked for changes:\n" + summary}
        return agent_step("reviewer", "Reviewer", go)

    def freeze(state):
        # Its own step: a step with interrupt() runs again on resume, and what the person is shown must not be re-read then.
        save_result(ctx)
        g, checks = gate_command(ctx.root), {}
        yours = locked.check(ctx, result_changes(ctx), lambda top: ((r, p) for r, p in walk(top) if not is_protected(ctx, r)), g and g["command"])
        if yours:
            checks["yours"] = yours
        found = result_changes(ctx)
        broke = guards.hits(guards.load(ctx.root), found)
        if broke:
            checks["guards"] = broke
        seen = look.check(ctx, found, lambda top: ((r, p) for r, p in walk(top) if not is_protected(ctx, r)), ask_typed, state["goal"], diff_text(ctx, ctx.work, found))
        if seen:
            checks["look"] = seen
        (ctx.dir / "checks.json").write_text(json.dumps(checks), encoding="utf-8")
        return {}

    def approval(state):
        found = result_changes(ctx)
        (ctx.dir / "changes.diff").write_text(diff_text(ctx, ctx.result, found), encoding="utf-8")
        answer = interrupt({"kind": "final", "files": found, "review": state["review"]["summary"], "decisions": state["review"].get("decisions", []), "tests": state["tests"], "checks": checks_of(ctx)})
        if answer["action"] == "revise":
            note = answer["note"]
            return {"action": "revise", "asks": [note], "fixes": 0, "stalled": False, "problem": "Nothing is broken. The person read the change and asked for this, in their own words. Do what they ask and nothing more:\n" + ASKED + note + END_ASK}
        return {"action": answer["action"]}

    def deployer(state):
        def go():
            ctx.deploying = True
            found = result_changes(ctx)
            for c in found:
                if is_protected(ctx, c["file"]):
                    raise NotRetryable(c["file"] + " is on your protected list, so nothing was copied.")
                target = ctx.root / c["file"]
                have = digest(target) if target.is_file() else None
                if have != ctx.base.get(c["file"]):
                    raise NotRetryable(c["file"] + " was changed in your folder while the swarm was working, so nothing was copied. Run the swarm again.")
            if not state["tests"]["ran"] and not allow_untested(ctx.root):
                raise NotRetryable("Nothing was copied: no tests were run on this work. " + ("The test command could not run here: " + state["tests"]["output"][:200] if state["tests"]["command"] else "No test command is set up in .zing/harness.json (add a tests gate in the Harness tab).") + " If this project really has no tests, write \"allowUntested\": true in .zing/harness.json on purpose.")
            backup = ctx.dir / "backup"
            manifest = []
            for c in found:
                target = ctx.root / c["file"]
                before = ctx.base.get(c["file"])
                if before:
                    keep = backup / "files" / c["file"]
                    keep.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(target, keep)
                manifest.append({"file": c["file"], "before": before, "after": None if c["change"] == "deleted" else digest(ctx.result / c["file"])})
            backup.mkdir(exist_ok=True)
            (backup / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
            ctx.log("deployer", "Saved a backup first, so this can be undone.")
            for c in found:
                target = ctx.root / c["file"]
                if c["change"] == "deleted":
                    target.unlink()
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(ctx.result / c["file"], target)
                ctx.log("deployer", c["change"] + " " + c["file"])
            cli = ctx.root / ".zing" / "trail.js"
            node = shutil.which("node")
            if cli.is_file() and node:
                def trail(*a):
                    r = subprocess.run([node, str(cli), *a], cwd=ctx.root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
                    ctx.log("deployer", ((r.stdout or r.stderr).strip().splitlines() or ["(no output)"])[0])
                refs = [x for c in found if c["change"] != "deleted" for x in ("--ref", "file:" + c["file"])]
                trail("add", "impl", ("Swarm: " + state["goal"])[:140], "--text", state["plan"]["summary"], "--by", "swarm-builder", "--ref", "run:" + ctx.run, *refs)
                t = state["tests"]
                trail("add", "note", "Swarm tests passed in the sandbox" if t["ran"] else "Swarm work was deployed without running tests", "--text", t["command"] or "No test command is set up.", "--by", "swarm-tester")
                gates_ok = True
                for gate in gate_ids(ctx.root):
                    r = subprocess.run([node, str(cli), "gate", gate, "--by", "swarm-tester"], cwd=ctx.root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=400)
                    ctx.log("deployer", ((r.stdout or r.stderr).strip().splitlines() or ["(no output)"])[0])
                    gates_ok = gates_ok and r.returncode == 0
                if not ctx.solo and "reviewer" in S:
                    if gates_ok or allow_untested(ctx.root):
                        trail("add", "review", ("Swarm review: " + state["goal"])[:140], "--text", state["review"]["summary"], "--verdict", "pass", "--by", "swarm-reviewer")
                    else:
                        trail("add", "note", "Review not recorded as a pass: a gate failed after the files were copied", "--text", "The reviewer agent read the change and passed it, but a review only counts with a passing gate run on the same files. " + state["review"]["summary"][:600], "--by", "swarm-reviewer")
            return "%d file(s) copied into your project and logged in the trail. You can undo this." % len(found), {"outcome": "deployed"}
        return agent_step("deployer", "Deployer", go)

    def solo(state):
        a = ctx.solo
        agent, write = "agent:" + a["name"], a["role"] in ("builder", "bugfixer")
        def go():
            if write:
                ctx.where = ctx.work
                h, files = ctx.work_as(runner, agent, "You are working alone, in a disposable copy of the project (the current folder). Your task from the person:\n" + state["goal"] + answers(state) + "\n\nWho you are and how you work:\n" + brief(a) + "\n\nMake the change with your edit tools, including tests where the project has tests. You have no shell; the tests are run for you afterwards. Stay inside this folder.", True, may_ask(state, "solo"))
                if h.blocked:
                    return question_from(state, "solo", h)
                said = h.did
                return said, {"fixes": 0, "stalled": False, "blocked": {}, "handoffs": [a["name"] + ":\n" + handoff_text(h, files)], "plan": {"summary": said[:600]}, "review": {"passed": True, "decisions": [], "summary": "You called " + a["name"] + " on its own, so no reviewer has checked this. " + said[:600]}}
            said = ctx.ask(runner, agent, "You are answering alone, about the project in the current folder. You cannot change anything. The person asks:\n" + state["goal"] + "\n\nWho you are and how you work:\n" + brief(a) + "\n\nReply in plain words, for someone who is new to coding.", False)
            ctx.emit("answer", text=said[:20000])
            return said, {"outcome": "answered"}
        return agent_step(agent, a["name"], go)

    PIPE = ["brainstorm", "debate", "planner", "spec", "builder", "tester", "reviewer"]
    NODE = {"spec": "specnode"}

    def next_after(stage):
        """The next ticked agent after this one, in the usual order. After the last one: the person's approval, or the answer if nothing can change files."""
        for x in PIPE[PIPE.index(stage) + 1:]:
            if x in S:
                return NODE.get(x, x)
        return "freeze" if writes else "draft_end"

    def after_solo(state):
        if state.get("blocked"):
            return "help"
        return END if state.get("outcome") == "answered" else "tester"

    def or_help(state):
        return "help" if state.get("blocked") else next_after("builder")

    def or_help_fix(state):
        return "help" if state.get("blocked") else "tester"

    def fix_or_stop(state):
        step = rounds.next_step(state.get("fixes", 0), ctx.max_fixes, state.get("stalled", False))
        return step if step != "bugfixer" or "fixer" in S else "give_up"

    def after_tests(state):
        if state["tests_ok"]:
            return "freeze" if ctx.solo else next_after("tester")
        return fix_or_stop(state) if writes else "draft_end"

    def after_review(state):
        if state["review"]["passed"]:
            return "freeze"
        return fix_or_stop(state)

    def after_approval(state):
        if state["action"] == "approve":
            return "deployer"
        if state["action"] == "revise":
            return "bugfixer" if "fixer" in S else "builder" if "builder" in S else "rejected"
        return "rejected"

    if ctx.workflow:
        return workflow_graph(ctx, runner, agent_step, ask_typed, freeze, approval, deployer)

    g = StateGraph(State)
    for name, fn in [("brainstorm", brainstorm), ("planner", planner), ("builder", builder), ("tester", tester), ("bugfixer", bugfixer), ("reviewer", reviewer), ("approval", approval), ("deployer", deployer)]:
        g.add_node(name, fn)
    def give_up(state):
        if state.get("fixes"):
            ctx.log("tester", rounds.why_stopped(state.get("fixes", 0), ctx.max_fixes, state.get("stalled", False)))
        save_result(ctx)
        return {"outcome": "gave-up"}

    g.add_node("freeze", freeze)
    g.add_node("give_up", give_up)
    g.add_node("rejected", lambda s: {"outcome": "rejected"})
    g.add_node("help", help_node)
    g.add_conditional_edges("help", after_help, ["builder", "bugfixer", "rejected"] + (["solo"] if ctx.solo else []))
    use_debate = "debate" in S
    if ctx.solo:
        g.add_node("solo", solo)
        g.add_edge(START, "solo")
        g.add_conditional_edges("solo", after_solo, [END, "tester", "help"])
    elif ctx.whatif and ctx.whatif["node"] != "brainstorm":
        g.add_edge(START, ctx.whatif["node"])
    elif (ctx.dir / "quick").is_file():
        # The short team, for small tasks: straight to the builder. The task itself is the plan.
        g.add_node("quickstart", lambda s: {"plan": {"summary": s["goal"][:600], "tasks": []}})
        g.add_edge(START, "quickstart")
        g.add_edge("quickstart", "builder")
    elif custom:
        # Only the ticked agents work. What the skipped ones would have produced gets a plain default, so the next one has what it needs.
        g.add_node("seed", lambda s: {"plan": {"summary": s["goal"][:600], "tasks": []}, "tests": {"ran": False, "command": "", "output": ""}, "tests_ok": True,
                                      "review": {"passed": True, "summary": "No reviewer was chosen for this task.", "decisions": []}})
        g.add_edge(START, "seed")
        first = next((NODE.get(x, x) for x in PIPE if x in S), "draft_end")
        if first == "brainstorm":
            g.add_conditional_edges("seed", fan_out, ["brainstorm"])
        else:
            g.add_edge("seed", first)
    else:
        g.add_conditional_edges(START, fan_out, ["brainstorm"])

    def say_answer(text):
        # A draft run's answer ends with the spec, the part the person came for, so it must not be cut: 20000 letters lost the end of a real spec.
        ctx.emit("answer", text=text[:150000])
        return {"outcome": "answered"}

    def plan_text(plan):
        return plan["summary"] + "\n\n" + "\n".join("- " + t["title"] + (" (" + ", ".join(t.get("files") or []) + ")" if t.get("files") else "") for t in plan.get("tasks") or [])

    def draft_end(state):
        """Nothing in the ticked list can change files: what the agents found is the answer."""
        out = []
        if "brainstorm" in S:
            out.append("Ideas:\n\n" + "\n\n".join(state.get("ideas") or []) + (("\n\n" + state["debate"]) if state.get("debate") else ""))
        if "planner" in S and state.get("plan"):
            out.append("Plan:\n\n" + plan_text(state["plan"]))
        if "spec" in S and state.get("spec"):
            out.append("Spec:\n\n" + state["spec"])
        if "tester" in S and (state.get("tests") or {}).get("command"):
            t = state["tests"]
            out.append("Tests (" + t["command"] + "): " + ("pass" if state.get("tests_ok") else "FAIL") + "\n" + (t.get("output") or "")[-2500:])
        elif "tester" in S:
            out.append("Tests: nothing was run (no test command is set up).")
        return say_answer("For: " + state["goal"] + "\n\n" + "\n\n---\n\n".join(out))

    def specnode(state):
        def go():
            text = ctx.ask(runner, "planner:spec", "You are the spec-writing agent. Goal:\n" + state["goal"] + "\n\nIdeas from the brainstormers:\n\n" + "\n\n".join(state.get("ideas") or []) + "\n\nThe plan:\n" + plan_text(state["plan"]) + "\n\nLook at the project in the current folder as needed. You cannot change anything. Write a short spec in Markdown, in plain words, with these headings: Goal, What it must do, What it must not do, How we will know it is done (checks someone can run or look at), Files likely involved, Open questions. Reply with the Markdown only.", False)
            return text[:600], {"spec": text}
        ctx.where = ctx.work
        return agent_step("planner:spec", "Spec writer", go)

    g.add_node("draft_end", draft_end)
    g.add_node("specnode", specnode)
    g.add_edge("draft_end", END)
    if use_debate:
        g.add_node("debate", debater)
        g.add_edge("brainstorm", "debate")
    after_ideas = next_after("debate") if use_debate else next_after("brainstorm")
    if use_debate:
        g.add_edge("debate", after_ideas)
    else:
        g.add_edge("brainstorm", after_ideas)
    g.add_edge("planner", next_after("planner"))
    g.add_edge("specnode", next_after("spec"))
    g.add_conditional_edges("builder", or_help, ["tester", "reviewer", "freeze", "draft_end", "help"])
    g.add_conditional_edges("bugfixer", or_help_fix, ["tester", "help"])
    g.add_conditional_edges("tester", after_tests, ["reviewer", "freeze", "bugfixer", "give_up", "draft_end"])
    g.add_conditional_edges("reviewer", after_review, ["freeze", "bugfixer", "give_up"])
    g.add_edge("freeze", "approval")
    g.add_conditional_edges("approval", after_approval, ["deployer", "bugfixer", "builder", "rejected"])
    for last in ("deployer", "give_up", "rejected"):
        g.add_edge(last, END)
    return g


def workflow_graph(ctx: Ctx, runner, agent_step, ask_typed, freeze, approval, deployer):
    """Compiles the person's list of steps into a LangGraph graph.

    One node per step; checks, tests and pauses can jump back. Steps marked "together" form a group with the step above
    them: LangGraph runs the group's nodes in parallel, and a join node then decides where to go, once."""
    steps = ctx.workflow["steps"]
    has_build = any(s["type"] in BUILDS for s in steps)
    LABEL = {"tryout": "Try-out", "think": "Think", "prototype": "Prototype", "build": "Build", "team": "Team build", "test": "Test", "check": "Check", "ask": "You"}

    groups = []
    for i, s in enumerate(steps):
        if s.get("together") and groups:
            groups[-1].append(i)
        else:
            groups.append([i])
    group_of = {i: m for m in groups for i in m}

    def is_race(m):
        return len(m) > 1 and steps[m[0]]["type"] == "prototype"

    def writer_before(i, state):
        j = next((j for j in range(group_of[i][0] - 1, -1, -1) if steps[j]["type"] in WRITES), None)
        if j is not None and is_race(group_of[j]):
            return state.get("chosen", group_of[j][0])
        return j

    def persona(s):
        a = next((a for a in ctx.team if a["name"] == s["agent"]), None) if s["agent"] else None
        return "\n\nWho you are and how you work:\n" + brief(a) if a else ""

    def title(i):
        s = steps[i]
        return "%d. %s%s" % (i + 1, LABEL[s["type"]], ": " + s["agent"] if s["agent"] else "")

    def context(state):
        out = "The person's task:\n" + state["goal"]
        for a in state.get("asks", []):
            out += "\n\nLater, after seeing the work, the person also asked:\n" + a
        notes = state.get("notes", [])
        if notes:
            out += "\n\nWhat earlier steps reported:\n" + "\n\n".join(notes[-8:])[-12000:]
        return out

    def proto_of(state):
        j = state.get("chosen")
        return ctx.proto if j is None else ctx.work.parent / ("prototype-%d" % j)

    def folder(state):
        return proto_of(state) if state.get("place") == "prototype" else ctx.work

    def send_back(state, i, problem):
        """A check or test failed. Returns the update that routes back to the step that wrote the work, or gives up."""
        tries = dict(state.get("tries") or {})
        tries[str(i)] = tries.get(str(i), 0) + 1
        back = writer_before(i, state)
        if back is None or tries[str(i)] > MAX_FIXES:
            return {"tries": tries, "goto": -1}
        update = {"tries": tries, "goto": back, "problem": problem}
        if is_race(group_of[back]):
            update["only"] = back
        return update

    def run_tryout(i, state):
        """A throwaway experiment. An agent writes it, it really runs (sandboxed), the code is deleted and the verdict is kept."""
        s, agent = steps[i], "step:%d" % i
        top = ctx.work.parent / ("tryout-%d" % i)
        shutil.rmtree(top, ignore_errors=True)
        shutil.copytree(ctx.work, top)
        ctx.where = top
        try:
            ctx.ask(runner, agent, context(state) + "\n\nYour step is a try-out: a throwaway experiment that finds out whether something will work, before anybody builds it.\nThe question: " + s["do"] + persona(s) + "\n\nYou are in a disposable copy of the project (the current folder). Write the smallest experiment that would answer the question, inside a new folder called tryout/. Make tryout/run.js (run with node) or tryout/run.py (run with python); it must print what it finds and finish within a minute. It will be run for you in a sandbox; you have no shell. Aim it at the riskiest part first, and try at least one awkward case, not only the happy one. No installs, no config, hardcode everything. This code will be deleted.", True)
            command = next((c for f, c in (("run.js", "node tryout/run.js"), ("run.py", "python tryout/run.py")) if (top / "tryout" / f).is_file()), None)
            code = "".join("\n--- " + rel + " ---\n" + "\n".join(read_text(p))[:6000] for rel, p in walk(top / "tryout")) if (top / "tryout").is_dir() else ""
            if not command:
                output = "Nothing was run: the agent did not write tryout/run.js or tryout/run.py."
            else:
                ctx.log(agent, "$ " + command + "   (in a sandbox)")
                try:
                    with calm.tests_turn(lambda text: ctx.log(agent, text)):
                        status, printed = sandbox.run(command, top, top.parent, timeout=120)
                    output = "Exit code %d. It printed:\n%s" % (status, printed[-4000:])
                except sandbox.Unavailable as e:
                    output = "It could not be run here: " + str(e)
            ctx.log(agent, output[-600:])
            v = ask_typed(agent, Verdict, context(state) + "\n\nA throwaway experiment was written to answer this question: " + s["do"] + "\n\nThe experiment:" + (code[:12000] or "\n(no code)") + "\n\nWhat happened when it was run:\n" + output + "\n\nGive the verdict. Go by what actually happened. If it did not run, or does not really test the question, do not say it works. Reply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Verdict.model_json_schema()))
        finally:
            ctx.where = ctx.work
            shutil.rmtree(top, ignore_errors=True)
        said = VERDICTS[v.verdict] + " " + v.saw + ("\n" + v.advice if v.advice else "")
        (ctx.dir / ("tryout-%d.md" % i)).write_text("# Try-out: " + s["do"] + "\n\n" + said + "\n", encoding="utf-8")
        result = {"ok": True, "note": "Step %d (try-out):\nThe question was: %s\n%s" % (i + 1, s["do"], said)}
        if v.verdict == "wont-work":
            result["blocked"] = "The try-out says this won't work. " + v.saw + (" " + v.advice if v.advice else "")
            result["tryout"] = True
        return said, result

    def run_team(i, state):
        """A workflow's team-build step: see team_build."""
        st = steps[i]
        said, notes = team_build(ctx, runner, ask_typed, agent_step, ledger="team-%d.json" % i, agent="step:%d" % i, names=lambda k: "step:%d:part:%d" % (i, k),
                                 intro=context(state), job=st["do"], persona=persona(st), cap=4)
        return said, {"ok": True, "note": "Step %d (team build):\n%s" % (i + 1, notes[:8000])}

    def work_step(i, state):
        """Does one step of work. Returns (summary, result); it does not decide what is next."""
        s = steps[i]
        kind, agent = s["type"], "step:%d" % i
        problem = "\n\nThis needs doing first:\n" + state["problem"] if state.get("problem") else ""
        may_ask = (state.get("questions") or {}).get(str(group_of[i][0]), 0) < 2 and not is_race(group_of[i])
        if kind == "tryout":
            return run_tryout(i, state)
        if kind == "team" and not state.get("problem"):
            return run_team(i, state)
        if kind == "think":
            ctx.where = folder(state)
            h, files = ctx.work_as(runner, agent, context(state) + "\n\nYour step: " + s["do"] + persona(s) + "\n\nRead the project in the current folder as needed. You cannot change anything. Report in plain words, briefly.", False, may_ask)
            if h.blocked:
                return "Needs to know: " + h.blocked, {"ok": True, "blocked": h.blocked}
            return h.did, {"ok": True, "note": "Step %d (think):\n%s" % (i + 1, handoff_text(h, files))}
        if kind == "prototype":
            racing = is_race(group_of[i])
            here = ctx.work.parent / ("prototype-%d" % i) if racing else ctx.proto
            if not here.exists():
                shutil.copytree(ctx.work, here)
            ctx.where = here
            rival = "\n\nOther agents are making their own versions at the same time, and the person will pick one. Make yours as described in your step; you will not see theirs." if racing else ""
            h, files = ctx.work_as(runner, agent, context(state) + problem + "\n\nYour step: " + s["do"] + persona(s) + rival + "\n\nYou are prototyping in a playground copy of the project (the current folder). Make something the person can open and try, such as a single HTML file that works when double-clicked. Quick beats polished. You have no shell. Stay inside this folder. In your handoff, say what you made and how to try it.", True, may_ask)
            if h.blocked:
                return "Needs to know: " + h.blocked, {"ok": True, "blocked": h.blocked}
            return h.did, {"ok": True, "said": h.did[:3000], "note": "Step %d (prototype):\n%s" % (i + 1, handoff_text(h, files))}
        if kind in BUILDS:
            hint = ""
            proto = proto_of(state)
            if proto.exists():
                ref = ctx.work / ".claude" / "prototype"
                shutil.rmtree(ref, ignore_errors=True)
                ref.mkdir(parents=True)
                for c in changes(ctx, proto):
                    if c["change"] != "deleted":
                        (ref / c["file"]).parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(proto / c["file"], ref / c["file"])
                hint = "\n\nA prototype of this was made and approved. Its files are in .claude/prototype/ for you to read. Bring what matters into the real project; do not just copy it over."
            ctx.where = ctx.work
            h, files = ctx.work_as(runner, agent, context(state) + problem + "\n\nYour step: " + s["do"] + persona(s) + hint + "\n\nWork in a disposable copy of the project (the current folder), with your edit tools. You have no shell; tests are run by another step. Stay inside this folder.", True, may_ask)
            if h.blocked:
                return "Needs to know: " + h.blocked, {"ok": True, "blocked": h.blocked}
            return h.did, {"ok": True, "note": "Step %d (build):\n%s" % (i + 1, handoff_text(h, files))}
        if kind == "test":
            g = gate_command(ctx.root)
            if not g:
                ctx.log(agent, "No test command is set up, so there is nothing to run.")
                return "Skipped: no test command is set up.", {"ok": True}
            ctx.log(agent, "$ " + g["command"] + "   (in a sandbox)")
            top = folder(state)
            try:
                with calm.tests_turn(lambda text: ctx.log(agent, text)):
                    code, out = sandbox.run(g["command"], top, top.parent)
            except sandbox.Unavailable as e:
                return "Not run: " + str(e), {"ok": True, "tests": {"ran": False, "command": g["command"], "output": str(e)}}
            tail = out[-2500:]
            ctx.log(agent, tail[-600:])
            tests = {"ran": True, "sandboxed": True, "command": g["command"], "output": tail}
            if code == 0:
                return "Tests pass.", {"ok": True, "tests": tests}
            return "Tests fail.", {"ok": False, "tests": tests, "problem": "The test command `" + g["command"] + "` failed:\n" + tail + "\nFix the cause. Do not weaken or delete tests."}
        top = folder(state)
        ctx.where = top
        d = diff_text(ctx, top, changes(ctx, top))
        rv = ask_typed(agent, Review, context(state) + "\n\nYour step is to check work that somebody else did. Check this: " + s["do"] + persona(s) + "\n\nThe work is in the current folder" + (" (it is a prototype, so judge it as one)" if state.get("place") == "prototype" else "") + ". Diff:\n" + (d[:30000] or "(no changes)") + "\n\nFail it only for a real problem. Reply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Review.model_json_schema()))
        if rv.passed:
            return "Pass. " + rv.summary, {"ok": True, "review": rv.model_dump(), "note": "Step %d (check): passed. %s" % (i + 1, rv.summary)}
        return "Changes requested. " + rv.summary, {"ok": False, "review": rv.model_dump(), "problem": "A check did not pass:\n" + rv.summary}

    def make(i):
        def node(state):
            def go():
                try:
                    summary, result = work_step(i, state)
                except Exception as e:
                    if not is_race(group_of[i]):
                        raise
                    # One contestant failing should not throw away the others.
                    summary, result = "This one did not finish: " + str(e)[:500], {"ok": False, "crashed": str(e)[:500]}
                return summary, {"results": {str(i): result}}
            return agent_step("step:%d" % i, title(i), go)
        return node

    def make_join(m):
        first, after = m[0], m[-1] + 1

        def join(state):
            done = [state["results"][str(i)] for i in m]
            notes = [r["note"] for r in done if r.get("note")]
            update = {"notes": notes} if notes else {}
            for r in done:
                if r.get("tests"):
                    update["tests"] = r["tests"]
            reviews = [r["review"] for r in done if r.get("review")]
            if reviews:
                said = [r for r in reviews if not r["passed"]] or reviews
                update["review"] = {"passed": all(r["passed"] for r in reviews), "summary": " ".join(r["summary"] for r in said)[:900], "decisions": list(dict.fromkeys(x for r in reviews for x in r.get("decisions", [])))[:6]}
            kind = steps[first]["type"]
            if kind == "prototype":
                if all(r.get("crashed") for r in done):
                    raise RuntimeError("None of the prototypes finished. " + done[0]["crashed"])
                update.update(place="prototype", problem="")
                if is_race(m):
                    update.pop("notes", None)  # later steps hear only about the one the person picks
            elif kind in BUILDS:
                update.update(place="project", problem="")
            blocked = [r for r in done if r.get("blocked")]
            if blocked:
                asked = dict(state.get("questions") or {})
                asked[str(first)] = asked.get(str(first), 0) + 1
                waiting = {"goto": -3, "questions": asked, "blocked": {"question": "\n".join(r["blocked"] for r in blocked), "back": first, "after": after, "tryout": bool(blocked[0].get("tryout"))}}
                if notes:
                    waiting["notes"] = notes
                return waiting
            problems = [r["problem"] for r in done if r.get("problem")]
            if problems:
                update.update(send_back(state, first, "\n\n".join(problems)))
            else:
                update["goto"] = after
            return update
        return join

    def make_ask(i):
        s = steps[i]
        before = groups[groups.index(group_of[i]) - 1] if i else []
        race = before if before and is_race(before) else None

        def node(state):
            if race:
                options = []
                for j in race:
                    r = state["results"][str(j)]
                    top = ctx.work.parent / ("prototype-%d" % j)
                    if r.get("ok"):
                        found = changes(ctx, top)
                        options.append({"step": j, "title": steps[j]["do"], "folder": str(top), "files": found, "summary": r["said"][:900], "diff": diff_text(ctx, top, found)[:20000]})
                payload = {"options": options, "folder": "", "files": [], "review": ""}
            else:
                top = folder(state)
                found = changes(ctx, top)
                (ctx.dir / "changes.diff").write_text(diff_text(ctx, top, found), encoding="utf-8")
                payload = {"folder": str(top), "files": found, "review": (state.get("notes") or [""])[-1][:900]}
            answer = interrupt({"kind": "step", "step": i, "title": s["do"], "decisions": [], "tests": state["tests"], **payload})
            picked = {"chosen": answer["pick"]} if race and "pick" in answer else {}
            if answer["action"] == "revise":
                back = answer["pick"] if picked else writer_before(i, state)
                note = answer["note"]
                update = {"goto": i if back is None else back, "asks": [note], "tries": {}, "problem": "Nothing is broken. The person tried it and asked for this, in their own words:\n" + ASKED + note + END_ASK}
                if back is not None and is_race(group_of[back]):
                    update["only"] = back
                return update
            if answer["action"] == "approve":
                if picked:
                    picked["notes"] = [state["results"][str(answer["pick"])]["note"]]
                return {"goto": i + 1, **picked}
            return {"goto": -2}
        return node

    def help_node(state):
        b = state["blocked"]
        answer = interrupt({"kind": "question", "question": b["question"], "tryout": b["tryout"], "files": [], "review": "", "decisions": [], "tests": state["tests"]})
        if answer["action"] == "revise":
            return {"goto": b["back"], "asks": ["You asked: " + b["question"] + "\nThe person answered: " + answer["note"]]}
        if answer["action"] == "approve":
            if b["tryout"]:
                return {"goto": b["after"], "asks": ["The person read the try-out's verdict and wants to go ahead anyway."]}
            return {"goto": b["back"], "asks": ["You asked: " + b["question"] + "\nThe person says: decide for yourself, whatever is most sensible."]}
        return {"goto": -2}

    def route(state):
        t = state["goto"]
        if t == -3:
            return "help"
        if t == -2:
            return "rejected"
        if t == -1:
            return "give_up"
        if t >= len(steps):
            return "end_of_steps"
        m = group_of[t]
        if is_race(m) and state.get("only") == t:
            return ["s%d" % t]
        return ["s%d" % j for j in m]

    def end_of_steps(state):
        if has_build:
            save_result(ctx)
            return {}
        if proto_of(state).exists():
            save_result(ctx, proto_of(state))
            return {"outcome": "finished"}
        ctx.emit("answer", text="\n\n".join(state.get("notes") or [])[:20000])
        return {"outcome": "answered"}

    def give_up(state):
        save_result(ctx, folder(state))
        return {"outcome": "gave-up"}

    def after_approval(state):
        if state["action"] == "approve":
            return "deployer"
        if state["action"] == "revise":
            return "s%d" % max(j for j, s in enumerate(steps) if s["type"] in BUILDS)
        return "rejected"

    g = StateGraph(State)
    everywhere = ["s%d" % j for j in range(len(steps))] + ["end_of_steps", "give_up", "rejected", "help"]
    g.add_node("help", help_node)
    g.add_conditional_edges("help", route, everywhere)
    for m in groups:
        if steps[m[0]]["type"] == "ask":
            name = "s%d" % m[0]
            g.add_node(name, make_ask(m[0]))
        else:
            name = "join%d" % m[0]
            g.add_node(name, make_join(m))
            for i in m:
                g.add_node("s%d" % i, make(i))
                g.add_edge("s%d" % i, name)
        g.add_conditional_edges(name, route, everywhere)
    g.add_node("end_of_steps", end_of_steps)
    g.add_node("give_up", give_up)
    g.add_node("rejected", lambda st: {"outcome": "rejected"})
    g.add_conditional_edges(START, lambda st: ["s%d" % j for j in groups[0]], everywhere)
    for last in ("give_up", "rejected"):
        g.add_edge(last, END)
    if has_build:
        g.add_node("approval", approval)
        g.add_node("deployer", deployer)
        g.add_edge("end_of_steps", "approval")
        g.add_conditional_edges("approval", after_approval, ["deployer", "rejected"] + ["s%d" % j for j, s in enumerate(steps) if s["type"] in BUILDS])
        g.add_edge("deployer", END)
    else:
        g.add_edge("end_of_steps", END)
    return g


def draft():
    """--draft: reads {"description", "agents"} on stdin and prints a workflow Claude laid out for it."""
    ask = json.loads(sys.stdin.read())
    exe = shutil.which("claude")
    if not exe:
        sys.exit("Claude Code was not found on your PATH. Install it and sign in, or build the workflow from a template.")
    prompt = ("Lay out a workflow of coding-agent steps for what this person describes. Step types: tryout (a throwaway experiment that is really run, to find out whether a risky idea will work before anything is built; use it only when feasibility is in doubt, usually as the first step), think (read-only, reports findings), prototype (makes something to try, in a playground copy), build (changes the real project), team (like build, for a big job of many similar independent changes: it is split between up to 4 builders working at the same time; use it only for that), test (runs the project's tests; a failure jumps back to the last prototype or build), check (a read-only agent judges the work; an objection jumps back to the last prototype or build, so it must come after one), ask (pauses for the person to try the work, ask for changes or continue). "
              "A step with together=true runs at the same time as the step above it, at most 3 at once. Only these may run together: checks and a test; think steps with think steps; prototypes with prototypes (a race, which must be followed directly by an ask step where the person picks one). Use it when the person wants things in parallel or wants to compare versions, or for several independent checks. A final approval before anything touches their files is added automatically, so do not add an ask step for that. Use as few steps as do the job. Give a step to one of their agents only if that agent clearly fits.\n\nTheir agents: " + json.dumps(ask["agents"]) + "\n\nTheir description:\n" + ask["description"] +
              "\n\nReply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(Workflow.model_json_schema()))
    folder = tempfile.mkdtemp(prefix="zingzao-draft-")
    try:
        r = subprocess.run([exe, "-p", "--output-format", "json", "--strict-mcp-config", "--setting-sources", "", "--tools", ""], cwd=folder, input=prompt, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=170)
        out = json.loads(r.stdout)
        if out.get("is_error"):
            sys.exit("Claude Code did not finish: " + str(out.get("result"))[:400])
        print(parse(Workflow, out.get("result", "")).model_dump_json())
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return 0


def probe():
    """--probe: one tiny Claude Code call, only to learn how much of the 5-hour and weekly limits is used. Prints the saved numbers."""
    exe = shutil.which("claude")
    if not exe:
        sys.exit("Claude Code was not found on your PATH. Install it and sign in first.")
    folder = tempfile.mkdtemp(prefix="zingzao-probe-")
    try:
        r = subprocess.run([exe, "-p", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--max-budget-usd", "0.05"], cwd=folder, input="reply with the single word ok", capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
        got = False
        for line in r.stdout.splitlines():
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            if ev.get("type") == "rate_limit_event":
                got = limits.record(ev) or got
        if not got:
            sys.exit("Claude Code did not report any limits. This can happen on an API key or a plan without usage windows.")
        print("ok")
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return 0


def ask_one():
    """--ask: reads {"prompt"} on stdin and prints Claude's reply. No tools, no settings and no project files.

    {"web": true} adds web search and nothing else (used by Helios). It is the one tool that cannot touch anything on this computer.
    {"model": "haiku"|"sonnet"|"opus"} picks the model."""
    ask = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    exe = shutil.which("claude")
    if not exe:
        sys.exit("Claude Code was not found on your PATH. Install it and sign in first.")
    folder = tempfile.mkdtemp(prefix="zingzao-ask-")
    try:
        web = ask.get("web") is True
        cmd = [exe, "-p", "--output-format", "json", "--strict-mcp-config", "--setting-sources", "", "--tools", "WebSearch" if web else ""]
        if web:
            cmd += ["--allowedTools", "WebSearch", "--max-budget-usd", "0.30"]
        if ask.get("model") in ("haiku", "sonnet", "opus"):
            cmd += ["--model", ask["model"]]
        r = subprocess.run(cmd, cwd=folder, input=str(ask.get("prompt", "")), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=240 if web else 180)
        out = json.loads(r.stdout)
        if out.get("is_error"):
            sys.exit("Claude Code did not finish: " + str(out.get("result"))[:400])
        sys.stdout.buffer.write(str(out.get("result", "")).encode("utf-8"))
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return 0


def grill():
    """--grill: reads {"root", "idea", "answers"?} on stdin. Without answers it prints questions; with them, tasks."""
    ask = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    answers = ask.get("answers") or []
    model = Slices if answers else Questions
    if os.environ.get("ZING_GRILL") == "practice":
        out = {"tasks": [{"title": "A page where you can write a note", "text": "Practice task.", "after": []}, {"title": "Keep the notes after a reload", "text": "Practice task.", "after": [0]}, {"title": "Search the notes", "text": "Practice task.", "after": [1]}]} if answers else {"questions": [{"q": "Where should it be saved?", "options": ["In the browser", "In a file"]}, {"q": "Do you need search?", "options": ["Yes", "Not yet"]}]}
        print(model.model_validate(out).model_dump_json())
        return 0
    exe = shutil.which("claude")
    if not exe:
        sys.exit("Claude Code was not found on your PATH. Install it and sign in first.")
    root = Path(ask["root"])
    ctx = argparse.Namespace(protected=list(ALWAYS_PROTECTED) + [x.strip() for x in read_text(root / ".zing" / "protect.txt") if x.strip() and not x.startswith("#")])
    names = []
    for rel, _ in walk(root):
        if not is_protected(ctx, rel):
            names.append(rel)
        if len(names) >= 300:
            break
    who = "Someone who is new to coding wants something built. The files already in their project (names only):\n" + ("\n".join(names) or "(none, it is a new project)") + "\n\nTheir idea, in their words:\n" + str(ask["idea"])[:4000]
    if answers:
        prompt = who + "\n\nYou asked, and they answered:\n" + "\n".join("- " + str(x.get("q"))[:300] + "\n  " + str(x.get("a"))[:600] for x in answers[:8]) + "\n\nSplit this into 2 to 7 tasks for coding agents. Each task is a thin slice from start to finish, so that when it is done the person can see or try something new; never a layer such as 'all the data code'. The first task is the smallest version that works at all. Give each a short title in plain words. Make a task wait for another only if it really cannot be done before it."
    else:
        prompt = who + "\n\nBefore anything is planned, ask them the 3 to 5 questions whose answers would most change what gets built. Plain words, no technical terms, one decision per question, and 2 to 4 short answers to pick from with the one you recommend first. Do not ask what the file names already tell you."
    prompt += "\n\nReply with ONLY a JSON object matching this JSON Schema:\n" + json.dumps(model.model_json_schema())
    folder = tempfile.mkdtemp(prefix="zingzao-grill-")
    try:
        r = subprocess.run([exe, "-p", "--output-format", "json", "--strict-mcp-config", "--setting-sources", "", "--tools", ""], cwd=folder, input=prompt, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=170)
        out = json.loads(r.stdout)
        if out.get("is_error"):
            sys.exit("Claude Code did not finish: " + str(out.get("result"))[:400])
        print(parse(model, out.get("result", "")).model_dump_json())
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return 0


def wait_for_decision(ctx: Ctx) -> dict:
    f = ctx.dir / "decision.json"
    deadline = time.time() + (0.1 if ctx.workflow else 12 * 3600)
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
                    pick = d.get("pick")
                    return {"action": action, "note": note, **({"pick": pick} if isinstance(pick, int) else {})}
                return {"action": "reject", "note": ""}
        time.sleep(0.4)
    return {"action": "reject", "note": ""}


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv == ["--draft"]:
        return draft()
    if argv == ["--grill"]:
        return grill()
    if argv == ["--ask"]:
        return ask_one()
    if argv == ["--probe"]:
        return probe()
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--run", required=True)
    ap.add_argument("--runner", choices=["claude", "practice"], default="practice")
    ap.add_argument("--goal", default="")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--retry", action="store_true")
    a = ap.parse_args(argv)
    ctx = Ctx(Path(a.root).resolve(), a.run, a.goal, a.runner)
    try:
        (ctx.dir / agentctl.FILE).unlink()  # a pause or stop left from before must not hit the new attempt
    except OSError:
        pass
    keep, con, started = False, None, False
    saved = a.resume or a.retry
    forget_old_failures()
    if a.retry:
        (ctx.dir / "decision.json").unlink(missing_ok=True)
        (ctx.work.parent / "failed").unlink(missing_ok=True)
    if saved:
        ctx.emit("resume", pid=os.getpid())
    else:
        (ctx.dir / "decision.json").unlink(missing_ok=True)
        flow = {"name": ctx.workflow["name"], "steps": ctx.workflow["steps"]} if ctx.workflow else None
        if ctx.memory:
            ctx.emit("memory", text=ctx.memory)
        ctx.emit("run-start", goal=a.goal, runner=a.runner, pid=os.getpid(), work=str(ctx.work), solo=ctx.solo["name"] if ctx.solo else "", workflow=flow)
    try:
        runner = ClaudeRunner() if a.runner == "claude" else PracticeRunner()
        if saved:
            ctx.base = json.loads((ctx.dir / "base.json").read_text(encoding="utf-8"))
            if not ctx.work.is_dir():
                raise RuntimeError("The saved work for this run is gone, so it cannot continue. Start it again.")
        elif ctx.whatif:
            # The files as that agent found them, and the same idea of "your project before any of this" as the original run.
            ctx.base = json.loads((ctx.dir / "base.json").read_text(encoding="utf-8"))
            shutil.copytree(ctx.dir / "points" / ctx.whatif["node"] / "files", ctx.work)
            copy_skills(ctx)
            picked = ctx.whatif.get("skill")
            if picked and Path(picked["path"]).is_file() and Path(picked["path"]).name == "SKILL.md":
                picked["path"] = str(Path(picked["path"]).parent)
            if picked:
                ctx.team.append({"skills": [picked], "role": "none", "name": "", "job": ""})
                copy_skills(ctx)
                ctx.team.pop()
        else:
            make_copy(ctx)
            copy_skills(ctx)
            pinned_skill = ctx.dir / "card-skill.json"
            if pinned_skill.is_file():
                data = json.loads(pinned_skill.read_text(encoding="utf-8"))
                for picked in (data if isinstance(data, list) else [data])[:4]:
                    if Path(picked["path"]).is_file() and Path(picked["path"]).name == "SKILL.md":
                        picked["path"] = str(Path(picked["path"]).parent)
                    ctx.team.append({"skills": [picked], "role": "none", "name": "", "job": ""})
                    copy_skills(ctx)
                    ctx.team.pop()
            (ctx.dir / "base.json").write_text(json.dumps(ctx.base), encoding="utf-8")
            ctx.keep_point("brainstorm", None)
        import sqlite3
        from langgraph.checkpoint.sqlite import SqliteSaver
        con = sqlite3.connect(ctx.dir / "graph.db", check_same_thread=False)
        graph = build_graph(ctx, runner).compile(checkpointer=SqliteSaver(con))
        started = True
        cfg = {"configurable": {"thread_id": a.run}, "recursion_limit": 200}
        if a.resume:
            answer = wait_for_decision(ctx)
            ctx.emit("decision", **answer)
            state = graph.invoke(Command(resume=answer), cfg)
        elif a.retry:  # from the last step that finished; LangGraph saved the state after each one
            state = graph.invoke(None, cfg)
        elif ctx.whatif and ctx.whatif["node"] != "brainstorm":
            state = graph.invoke(json.loads((ctx.dir / "points" / ctx.whatif["node"] / "state.json").read_text(encoding="utf-8")), cfg)
        else:
            state = graph.invoke({"goal": a.goal, "ideas": [], "tests": {"ran": False, "command": "", "output": ""}, "plan": {"summary": "Workflow: " + ctx.workflow["name"] if ctx.workflow else ""}, "review": {"summary": "No check step looked at this.", "decisions": []}}, cfg)
        while state.get("__interrupt__"):
            ctx.emit("approval", **state["__interrupt__"][0].value)
            if ctx.workflow:  # saved on disk: stop here, a later process picks it up
                keep = True
                return 0
            answer = wait_for_decision(ctx)
            ctx.emit("decision", **answer)
            state = graph.invoke(Command(resume=answer), cfg)
        ctx.emit("run-end", status=state.get("outcome", "finished"))
        return 0
    except Exception as e:
        keep = started and not ctx.deploying and not isinstance(e, NotRetryable)
        if keep:
            (ctx.work.parent / "failed").write_text("", encoding="utf-8")
        ctx.emit("run-end", status="failed", error=str(e)[:900], kind=getattr(e, "kind", "other"), retry=keep)
        return 1
    finally:
        if con:
            con.close()
        if not keep:
            shutil.rmtree(ctx.work.parent, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
