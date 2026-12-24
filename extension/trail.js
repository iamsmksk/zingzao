// The harness trail: one append-only, hash-chained log of bugs, research, ideas, implementation,
// memory references, decisions, gate results and loop steps for a project folder.
// Source of truth: <project>/.zing/trail/trail.jsonl. Readable copies: TRAIL.md and one .md per kind.
// Plain Node, no dependencies, so a copy of this file at <project>/.zing/trail.js lets any agent use it:
//   node .zing/trail.js add bug "Title" --text "details" --ref IMP-0002 --by claude
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
// Raised whenever a fix here has to reach the copies of this file that already sit in people's projects.
const SCRIPT_VERSION = 4;

const KINDS = { bug: "BUG", research: "RES", idea: "IDEA", impl: "IMP", memory: "MEM", decision: "DEC", gate: "GATE", review: "REV", knowledge: "KNOW", spec: "SPC", followup: "FUP", claim: "CLM", question: "QST", lookup: "LKP", session: "SES", status: "STA", run: "RUN", loop: "LOOP", note: "NOTE" };
const KIND_NAMES = { bug: "Bugs", research: "Research", idea: "Brainstorm ideas", impl: "Implementation", memory: "Memory and chats referred", decision: "Decisions", gate: "Gate results", review: "Independent reviews", knowledge: "Project knowledge updates", spec: "Spec parts", followup: "Follow-ups", claim: "Claims (who is working on what)", question: "Questions for you", lookup: "Code lookups", session: "Session checkpoints", status: "Status changes", run: "Scheduled checks", loop: "Loop steps", note: "Notes" };
const OPEN_KINDS = ["bug", "followup", "spec", "claim", "question"];
const DONE_STATES = ["done", "fixed", "closed", "wontfix", "implemented", "resolved", "released", "answered"];
const ACTIVE_CAP_CHARS = 2800; // about 700 tokens
const MAX_WORDS = 400;
const STAGES = ["plan", "build", "verify", "log", "learn"];
const FALLBACK_MAX_ROUNDS = 5;
const GENESIS = "0".repeat(64);
const RULES_START = "<!-- zingzao-harness:start -->";
const RULES_END = "<!-- zingzao-harness:end -->";

const dirs = (root) => ({ zing: path.join(root, ".zing"), trail: path.join(root, ".zing", "trail"), log: path.join(root, ".zing", "trail", "trail.jsonl"), cfg: path.join(root, ".zing", "harness.json") });
const clean = (s, n) => String(s == null ? "" : s).replace(/\r/g, "").slice(0, n);
const gitRev = (root) => { try { return require("child_process").execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, timeout: 2000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).toString().trim().slice(0, 12); } catch (_) { return ""; } };
const urls = (a) => (Array.isArray(a) ? a : []).slice(0, 20).map((u) => clean(u, 300).trim()).filter((u) => /^https?:\/\/\S+$/.test(u));
// A short fingerprint of the folder's tracked and new files (the trail and ignored files left out), so a gate run and a
// review can be tied to the same state of the work. "" when the folder is not a git repository.
function treeState(root) {
  try {
    const cp = require("child_process"), run = (a) => cp.execFileSync("git", a, { cwd: root, timeout: 20000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    let head = "nohead"; try { head = run(["rev-parse", "HEAD"]).toString(); } catch (_) {}  // a fresh repo has no commit yet
    const h = crypto.createHash("sha1").update(head);
    const files = run(["status", "--porcelain", "-z", "--untracked-files=all"]).toString().split("\0").filter((l) => l.length > 3).map((l) => l.slice(3))
      .filter((f) => !f.startsWith(".zing/") && !f.startsWith(".beads/")).sort();
    for (const f of files) { h.update("\0" + f + "\0"); try { h.update(fs.readFileSync(path.join(root, f))); } catch (_) { h.update("gone"); } }
    return h.digest("hex").slice(0, 16);
  } catch (_) { return ""; }
}
const hashOf = (e) => { const { hash, ...rest } = e; return crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex"); };

// Local time with its offset, for example 2026-12-13T10:21:45+05:30.
const stamp = (d = new Date()) => {
  const p2 = (n) => String(n).padStart(2, "0"), o = -d.getTimezoneOffset(), a = Math.abs(o);
  return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "T" + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()) + (o >= 0 ? "+" : "-") + p2(Math.floor(a / 60)) + ":" + p2(a % 60);
};
// A reference to another trail entry is written as a plain ID (BUG-0001) or as id:BUG-0001.
const refId = (r) => { const m = /^(?:id:)?([A-Z]+-\d{4,})$/.exec(r); return m ? m[1] : null; };
const isOpen = (state) => !!state && !DONE_STATES.includes(state);
function stateMap(rows) {
  const st = {};
  rows.forEach((e) => {
    if (e._bad) return;
    if (e.updates && e.state) st[e.updates] = e.state;
    else if (e.kind !== "status") st[e.id] = e.state || (OPEN_KINDS.includes(e.kind) ? "open" : "");
  });
  return st;
}

function readAll(root) {
  let raw = "";
  try { raw = fs.readFileSync(dirs(root).log, "utf8"); } catch (_) { return []; }
  return raw.split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch (_) { return { _bad: i + 1 }; } });
}

// Two agents may add at the same moment, so adding takes a short lock folder.
function withLock(root, fn) {
  const lock = path.join(dirs(root).trail, ".lock");
  const end = Date.now() + 15000;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (_) {
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10000) fs.rmdirSync(lock); } catch (_) {}
      if (Date.now() > end) throw new Error("The trail is busy; try again in a moment.");
      const t = Date.now() + 25; while (Date.now() < t) {}
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch (_) {} }
}

// `first` runs inside the lock, before anything is written. It can refuse by throwing, or return an entry to use instead.
// A check that decides whether to write has to be in there, or two agents can both pass it before either writes.
function add(root, input, first) {
  const kind = KINDS[input.kind] ? input.kind : null;
  if (!kind) throw new Error("kind must be one of: " + Object.keys(KINDS).join(", "));
  const title = clean(input.title, 140).replace(/\n/g, " ").trim();
  if (!title) throw new Error("A title is needed.");
  const text = clean(input.text, input.allowLong ? 20000 : 4000).trim();
  if (!input.allowLong && text.split(/\s+/).filter(Boolean).length > MAX_WORDS) throw new Error("The text is over " + MAX_WORDS + " words. Log the outcome, put the detail in a file and reference it with --ref file:<path> (or pass --allow-long).");
  fs.mkdirSync(dirs(root).trail, { recursive: true });
  return withLock(root, () => {
    const instead = first && first();
    if (instead) return instead;
    const all = readAll(root).filter((e) => !e._bad);
    const exists = (id) => all.some((e) => e.id === id);
    const seq = all.filter((e) => e.kind === kind).length + 1;
    const entry = {
      id: KINDS[kind] + "-" + String(seq).padStart(4, "0"),
      ts: stamp(),
      kind, title, text,
      by: clean(input.by || "unknown", 30).replace(/\s+/g, "-"),
      node: clean(input.node, 20),
      rev: gitRev(input.cwd || root),
      sources: urls(input.sources),
      refs: (Array.isArray(input.refs) ? input.refs : []).slice(0, 10).map((r) => clean(r, 120).trim()).filter(Boolean),
      prev: all.length ? all[all.length - 1].hash : GENESIS,
    };
    if (input.stage && STAGES.includes(input.stage)) entry.stage = input.stage;
    if (["pass", "fail"].includes(input.verdict)) entry.verdict = input.verdict;
    if (input.tree && /^[0-9a-f]{8,40}$/.test(input.tree)) entry.tree = input.tree;
    if (kind === "review" && entry.verdict === "pass") needGateProof(root, all, input);
    if (["high", "medium", "low"].includes(input.confidence)) entry.confidence = input.confidence;
    if (input.from) { if (!exists(input.from)) throw new Error("from must be an existing trail ID, not " + clean(input.from, 40)); entry.from = input.from; }
    if (kind === "followup" && !entry.from) throw new Error("A follow-up needs from=<trail id> (--from) so it is never orphaned.");
    if (input.due) { if (!/^\d{4}-\d\d-\d\d$/.test(input.due) || isNaN(Date.parse(input.due))) throw new Error("due must be YYYY-MM-DD."); entry.due = input.due; }
    if (input.contract !== undefined && input.contract !== null) {
      if (kind !== "spec") throw new Error("Only a spec entry can carry a contract.");
      const errs = validate("Contract", input.contract); if (errs.length) throw new Error("contract: " + errs.join("; "));
      entry.contract = JSON.parse(JSON.stringify(input.contract));
    }
    if (input.tokens !== undefined && input.tokens !== null && input.tokens !== "") { const t = Number(input.tokens); if (!Number.isInteger(t) || t < 0) throw new Error("tokens must be a whole number (and only pass it when you know the real count)."); entry.tokens = t; }
    if (input.updates) { if (!exists(input.updates)) throw new Error("No entry " + clean(input.updates, 40) + " to update."); entry.updates = input.updates; }
    if (input.state && /^[a-z]{3,12}$/.test(input.state)) entry.state = input.state;
    entry.hash = hashOf(entry);
    fs.appendFileSync(dirs(root).log, JSON.stringify(entry) + "\n");
    try { render(root); } catch (_) {}
    try { emitSpan(root, entry); } catch (_) {}
    return entry;
  });
}

// A review cannot pass on reading alone: every gate in harness.json must have a passing run, logged after the last
// implementation entry and on the same state of the files. No gates at all counts as no proof, unless the person
// wrote "allowUntested": true in harness.json on purpose.
function needGateProof(root, all, input) {
  const cfg = config(root);
  if (!cfg || cfg.allowUntested === true) return;  // no harness here, so nothing asks for proof
  const gates = cfg.gates || [];
  if (!gates.length) throw new Error("This review cannot pass: .zing/harness.json has no gate (a test command), so nothing was proved by running it. Add a tests gate, or set \"allowUntested\": true there on purpose.");
  let lastImpl = -1; all.forEach((e, i) => { if (e.kind === "impl") lastImpl = i; });
  const now = treeState(input.cwd || root), missing = [];
  for (const g of gates) {
    const name = g.name || g.id;
    let last = -1; all.forEach((e, i) => { if (e.kind === "gate" && e.title.startsWith(name + ":")) last = i; });
    const e = all[last];
    if (!e || last < lastImpl || !e.title.includes("passed")) missing.push(name + (e && e.title.includes("FAILED") ? " (last run failed)" : " (no passing run since the last change)"));
    else if (now && e.tree && e.tree !== now) missing.push(name + " (the files changed since it ran)");
  }
  if (missing.length) throw new Error("This review cannot pass yet: " + missing.join("; ") + ". Run `node .zing/trail.js gate <id>` for each, then log the review again.");
}

// Status changes are new entries (STA-...) that point at the original; nothing is rewritten.
function setStatus(root, id, state, note, by) {
  if (!/^[a-z]{3,12}$/.test(String(state))) throw new Error("state must be one word, such as open, done, fixed or wontfix.");
  const target = get(root, id);
  if (!target) throw new Error("No entry " + id + ".");
  return add(root, { kind: "status", title: target.id + " is now " + state, text: note, by, updates: target.id, state });
}

function verify(root) {
  const rows = readAll(root);
  let prev = GENESIS, count = 0;
  const ids = new Set(rows.map((e) => e.id));
  for (const [i, e] of rows.entries()) {
    if (e._bad) return { ok: false, count, head: prev, problem: { line: e._bad, why: "this line is not readable" } };
    if (e.prev !== prev) return { ok: false, count, head: prev, problem: { line: i + 1, id: e.id, why: "it does not follow the entry before it (something was removed, added or reordered)" } };
    if (hashOf(e) !== e.hash) return { ok: false, count, head: prev, problem: { line: i + 1, id: e.id, why: "its content was changed after it was written" } };
    prev = e.hash; count++;
  }
  const dangling = [];
  rows.forEach((e) => { (e.refs || []).forEach((r) => { const id = refId(r); if (id && !ids.has(id)) dangling.push(e.id + " -> " + id); }); [e.from, e.updates].forEach((r) => { if (r && !ids.has(r)) dangling.push(e.id + " -> " + r); }); });
  const uncited = rows.filter((e) => e.kind === "research" && !(e.sources || []).length).map((e) => e.id);
  let activeTokens = 0; try { activeTokens = Math.ceil(fs.statSync(path.join(root, ".zing", "ACTIVE.md")).size / 4); } catch (_) {}
  return { ok: true, count, head: prev, dangling, uncited, activeTokens, activeOver: activeTokens > 700 };
}

function list(root, opts = {}) {
  const q = String(opts.q || "").toLowerCase(), all = readAll(root).filter((e) => !e._bad), st = stateMap(all);
  let rows = all;
  if (opts.kind) rows = rows.filter((e) => e.kind === opts.kind);
  if (opts.node) rows = rows.filter((e) => e.node === opts.node);
  if (opts.ref) rows = rows.filter((e) => (e.refs || []).some((r) => r === opts.ref || refId(r) === opts.ref) || e.from === opts.ref || e.updates === opts.ref);
  if (opts.since) rows = rows.filter((e) => e.ts.slice(0, 10) >= opts.since);
  if (opts.status) rows = rows.filter((e) => (opts.status === "open" ? isOpen(st[e.id]) : st[e.id] === opts.status));
  if (q) rows = rows.filter((e) => [e.id, e.title, e.text, e.by, (e.refs || []).join(" "), (e.sources || []).join(" ")].join(" ").toLowerCase().includes(q));
  rows = rows.slice().reverse();
  return rows.slice(0, opts.limit || 50);
}

const get = (root, id) => readAll(root).find((e) => e.id === String(id).toUpperCase()) || null;

function render(root) {
  const d = dirs(root), rows = readAll(root).filter((e) => !e._bad), v = verify(root);
  const line = (e) => "- **" + e.id + "** · " + e.ts.slice(0, 16).replace("T", " ") + " · " + e.by + " · " + e.title + ((e.refs || []).length ? " (→ " + e.refs.join(", ") + ")" : "");
  for (const kind of Object.keys(KINDS)) {
    const mine = rows.filter((e) => e.kind === kind).reverse();
    if (!mine.length) continue;
    const body = mine.map((e) => "### " + e.id + " · " + e.ts + " · " + e.by + "\n**" + e.title + "**\n" + (e.text ? "\n" + e.text + "\n" : "") + ((e.refs || []).length ? "\nRefs: " + e.refs.join(", ") + "\n" : "") + "\nhash: `" + e.hash.slice(0, 12) + "`\n").join("\n");
    fs.writeFileSync(path.join(d.trail, kind + ".md"), "# " + KIND_NAMES[kind] + "\n\nNewest first. Full details; the index is in TRAIL.md.\n\n" + body);
  }
  const out = ["# Trail", "", "Condensed index of everything logged in this project. Generated: do not edit by hand.",
    "Status: " + (v.ok ? "chain verified, " + v.count + " entries" : "CHAIN BROKEN at line " + v.problem.line + (v.problem.id ? " (" + v.problem.id + ")" : "") + ": " + v.problem.why),
    "Head hash: `" + (v.head || GENESIS).slice(0, 16) + "` (commit this file to Git to pin the history)", "",
    "Agents read `.zing/ACTIVE.md` first (capped at about 700 tokens). Look things up: `node .zing/trail.js list --kind bug --q word`, `node .zing/trail.js show BUG-0001`, `node .zing/trail.js verify`", ""];
  for (const kind of Object.keys(KINDS)) {
    const mine = rows.filter((e) => e.kind === kind);
    if (!mine.length) continue;
    out.push("## " + KIND_NAMES[kind] + " (" + mine.length + ")", ...mine.slice(-8).reverse().map(line), mine.length > 8 ? "- … " + (mine.length - 8) + " older in `.zing/trail/" + kind + ".md`" : "", "");
  }
  fs.writeFileSync(path.join(root, ".zing", "TRAIL.md"), out.filter((l, i) => l !== "" || out[i - 1] !== "").join("\n") + "\n");
  fs.writeFileSync(path.join(root, ".zing", "ACTIVE.md"), activeText(root) + "\n");
}

function detectGates(root) {
  const gates = [], has = (p) => fs.existsSync(path.join(root, p));
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    if (pkg.scripts && pkg.scripts.test) gates.push({ id: "tests", name: "Tests", command: "npm test" });
  } catch (_) {}
  try {
    const t = has("tests") ? fs.readdirSync(path.join(root, "tests")) : [];
    if (!gates.length && t.some((f) => f.endsWith(".test.js"))) gates.push({ id: "tests", name: "Tests", command: "node --test" });
    if (!gates.length && t.some((f) => /^test_.*\.py$/.test(f))) gates.push({ id: "tests", name: "Tests", command: "python -m unittest discover tests" });
  } catch (_) {}
  return gates;
}

function defaultConfig(root) {
  return {
    version: 1,
    about: "Edit freely. Nodes are the boxes in the Harness tab, edges are arrows, gates are checks a person can run with one click. The loop needs a goal, a stop rule and a round cap so it cannot run forever.",
    loop: { goal: "", stopWhen: "every gate passes and an independent review passes", maxRounds: FALLBACK_MAX_ROUNDS, tokenBudget: null },
    nodes: [
      { id: "plan", label: "Plan", type: "skill", hint: "brainstorming, writing-plans, spec", skills: ["superpowers:brainstorming", "superpowers:writing-plans"], model: "strong", reads: ["spec", "decision", "idea", "lookup"] },
      { id: "build", label: "Build", type: "agent", hint: "test first, small steps", skills: ["mattpocock-skills:tdd"], model: "cheap", reads: ["spec", "bug", "lookup", "impl"] },
      { id: "verify", label: "Verify", type: "gate", hint: "tests, lint, review", skills: ["zing-harness"], model: "none: commands decide", reads: ["gate", "review", "bug"] },
      { id: "log", label: "Log", type: "log", hint: "write to the trail", skills: [], model: "none", reads: ["followup", "knowledge"] },
      { id: "learn", label: "Learn", type: "memory", hint: "save to memory", skills: ["claude-mem:mem-search"], model: "cheap", reads: ["memory", "research", "decision"] },
    ],
    edges: [["plan", "build", "dynamic"], ["build", "verify", "deterministic"], ["verify", "log", "deterministic"], ["log", "learn", "dynamic"], ["verify", "build", "deterministic"], ["learn", "plan", "dynamic"]],
    gates: detectGates(root),
  };
}

function config(root) {
  try { return JSON.parse(fs.readFileSync(dirs(root).cfg, "utf8").replace(/^﻿/, "")); } catch (_) { return null; }
}

function rulesBlock() {
  return [RULES_START, "## Harness trail (ZingZao)",
    "Verifiable log in `.zing/`. Read `.zing/ACTIVE.md` first. Look up before you search or re-debug: `node .zing/trail.js list --q <word>` or `--ref file:<path>`. Read a knowledge map index if one exists (docs/project-knowledge, docs/codebase, .onboard, .context).",
    "- Log outcomes, not transcripts (title 140 chars, text 400 words): `node .zing/trail.js add <kind> \"title\" --text \"...\" --ref <ID|mem:|file:|commit:|chat:|skill:> --by <you>`. Kinds: bug research idea impl memory decision spec followup lookup review knowledge note question.",
    "- Work = `impl --ref <SPC id>`. `followup` needs `--from <id>` (+ `--due YYYY-MM-DD`). Close with `status <id> done --note \"evidence\"`. Research needs `--source <url>`.",
    "- Prove by command: `gate <id>`, then an independent `review --verdict pass|fail`. `stage plan|build|verify|log|learn` has a round cap; at the cap log a `decision` and ask. Same failure twice: make it a test or rule.",
    "- Plan: `plan` lists items with contracts (accept, gate, files); `plan next` gives the next. An item passes with an impl, a passing gate and a review by a different agent.",
    "- Several agents: `claim <ID> --by <you> [--role review]` before starting (refused if held or you built it; lapses after 1h quiet); `release <ID> --by <you>` when done. Refused edit = no claim, or you are a reviewer. A choice only the person can make: `add question \"...\"`, carry on elsewhere.",
    "- `--tokens N` only if you know the real count. Never edit trail.jsonl; `verify` detects it.", RULES_END, ""].join("\n");
}

// ---- loop, repeats, knowledge, hooks and the harness check ----
function loopConfig(root) {
  const l = ((config(root) || {}).loop) || {};
  return { goal: clean(l.goal, 300), stopWhen: clean(l.stopWhen, 300), maxRounds: Number.isInteger(l.maxRounds) && l.maxRounds > 0 ? l.maxRounds : FALLBACK_MAX_ROUNDS, tokenBudget: Number.isInteger(l.tokenBudget) && l.tokenBudget > 0 ? l.tokenBudget : null };
}

// The meta loop: the same bug or failing gate more than once means the harness is missing a rule, test or check.
function repeats(root) {
  const rows = readAll(root).filter((e) => !e._bad), groups = {};
  const norm = (t) => t.toLowerCase().replace(/\b(fixed|fix|resolved|bug|again)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  rows.forEach((e) => {
    let key = null;
    if (e.kind === "bug" && !(e.refs || []).some((r) => /^BUG-/.test(r))) key = "Bug: " + norm(e.title);
    if (e.kind === "gate" && /FAILED/.test(e.title)) key = "Failing gate: " + e.title.split(":")[0];
    if (key && key.length > 6) (groups[key] = groups[key] || []).push(e.id);
  });
  return Object.entries(groups).filter(([, ids]) => ids.length >= 2).map(([what, ids]) => ({ what, count: ids.length, ids, advice: "Seen " + ids.length + " times. Turn it into a test, a lint rule or a line in the agent rules." }));
}

const KNOWLEDGE_INDEXES = ["docs/project-knowledge/index.md", "docs/codebase/ARCHITECTURE.md", ".onboard/INDEX.md", ".context/index.md"];
const knowledge = (root) => KNOWLEDGE_INDEXES.filter((p) => fs.existsSync(path.join(root, p)));

const TRAIL_CMD = 'node "$CLAUDE_PROJECT_DIR/.zing/trail.js" ';
const HOOKS = { SessionStart: "brief", PreCompact: "checkpoint pre-compact", SessionEnd: "checkpoint end" };
function hookState(root) {
  try { return JSON.stringify((JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.json"), "utf8").replace(/^﻿/, "")).hooks || {}).SessionStart || []).includes(".zing/trail.js"); } catch (_) { return false; }
}
// Claude Code hooks, all plain scripts with no model call: SessionStart prints the brief; PreCompact and SessionEnd log a
// checkpoint only if something new was logged since the last one. (Never a Stop hook: it fires on every reply.)
function installHooks(root) {
  const file = path.join(root, ".claude", "settings.json");
  let cfg = {};
  if (fs.existsSync(file)) { try { cfg = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch (_) { throw new Error(".claude/settings.json is not valid JSON, so it was left alone."); } }
  cfg.hooks = cfg.hooks || {};
  let changed = false;
  for (const [event, arg] of Object.entries(HOOKS)) {
    if (JSON.stringify(cfg.hooks[event] || []).includes(".zing/trail.js")) continue;
    cfg.hooks[event] = (cfg.hooks[event] || []).concat([{ hooks: [{ type: "command", command: TRAIL_CMD + arg }] }]);
    changed = true;
  }
  if (!changed) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  return true;
}

// The nine parts of an agent harness (and its three properties), checked against this folder. Plain facts, no score.
const instructionTokens = (root) => Math.ceil(["CLAUDE.md", "AGENTS.md", "GEMINI.md"].reduce((n, f) => { try { return Math.max(n, fs.statSync(path.join(root, f)).size); } catch (_) { return n; } }, 0) / 4);
let nodeSeen = { at: 0, ok: false };
function nodeOnPath() {
  if (Date.now() - nodeSeen.at < 60000) return nodeSeen.ok;
  let ok = false;
  try { require("child_process").execFileSync("node", ["--version"], { timeout: 3000, stdio: "ignore", windowsHide: true, shell: process.platform === "win32" }); ok = true; } catch (_) {}
  nodeSeen = { at: Date.now(), ok };
  return ok;
}

function audit(root, home) {
  const has = (p) => fs.existsSync(path.join(root, p));
  const count = (dir) => { try { return fs.readdirSync(dir).length; } catch (_) { return 0; } };
  const cfg = config(root) || {}, loop = loopConfig(root), v = verify(root), rules = ["CLAUDE.md", "AGENTS.md", "GEMINI.md"].filter((f) => { try { return fs.readFileSync(path.join(root, f), "utf8").includes(RULES_START); } catch (_) { return false; } });
  const skills = count(path.join(root, ".claude", "skills")) + (home ? count(path.join(home, ".claude", "skills")) : 0);
  const agents = count(path.join(root, ".claude", "agents"));
  const rows = (e) => readAll(root).filter((x) => !x._bad && x.kind === e);
  const row = (name, ok, detail, partial) => ({ name, status: ok ? "ok" : partial ? "partial" : "missing", detail });
  return [
    row("Loop engine", !!loop.goal, loop.goal ? "Goal set, stops at " + loop.maxRounds + " rounds: " + loop.stopWhen : "No goal written yet. Put one in .zing/harness.json (loop.goal).", true),
    row("Context management", knowledge(root).length > 0, knowledge(root).length ? "Knowledge map: " + knowledge(root).join(", ") : "No project knowledge map. Use Map this codebase."),
    row("Tool registry", has(".mcp.json") || has(".gemini/settings.json"), has(".mcp.json") || has(".gemini/settings.json") ? "MCP servers configured for this folder." : "No MCP servers for this folder (global ones may exist; see the MCP tab).", true),
    row("Sub-agents", agents > 0, agents ? agents + " agent definitions in .claude/agents." : "None in .claude/agents (optional; plugins can bring their own).", true),
    row("Skills", skills > 0, skills + " skills available to Claude Code here."),
    row("Session persistence", v.ok && v.count > 0, v.ok ? v.count + " entries, chain verified." : "Trail chain is broken."),
    row("Prompt assembly (rules)", rules.length > 0, rules.length ? "Rules block in " + rules.join(", ") + "." : "No rules block yet. Set up the harness."),
    row("Lifecycle hooks", hookState(root), hookState(root) ? "Claude Code prints the brief at every chat start." : "Not installed. Use Add the Claude Code hook.", true),
    row("Permissions", has(".claude/settings.json") && /permissions/.test(fs.readFileSync(path.join(root, ".claude", "settings.json"), "utf8")), "Agents use their own permission prompts unless .claude/settings.json sets rules.", true),
    row("Executable: checks really run", (cfg.gates || []).length > 0 && rows("gate").length > 0, (cfg.gates || []).length ? rows("gate").length + " gate runs logged." : "No gates defined.", (cfg.gates || []).length > 0),
    row("Inspectable: independent review", rows("review").length > 0, rows("review").length ? rows("review").length + " reviews logged." : "No independent review logged yet.", true),
    row("Node.js on the PATH", nodeOnPath(), nodeOnPath() ? "Agents and hooks can run .zing/trail.js." : "node was not found. Agents and hooks need Node.js (nodejs.org) to run .zing/trail.js."),
    row("Instruction files stay small", instructionTokens(root) <= 2000, "CLAUDE.md, AGENTS.md and GEMINI.md add up to about " + instructionTokens(root) + " tokens read at every session start (budget 2000). Move detail into docs the agent reads on demand."),
    row("Clean state", claims(root).length === 0, claims(root).length ? claims(root).length + " claim(s) still held: " + claims(root).map((c) => c.id).slice(0, 4).join(", ") + ". Release them before ending a session." : "No claims left open.", false),
    row("Cited research", !v.uncited || !v.uncited.length, v.uncited && v.uncited.length ? v.uncited.length + " research entries have no source: " + v.uncited.join(", ") : "Every research entry has a source."),
  ];
}

// Makes a folder harness-ready. Safe to run again: it only adds what is missing and refreshes the script copy.
function setup(root) {
  const d = dirs(root), done = [];
  fs.mkdirSync(d.trail, { recursive: true });
  if (!fs.existsSync(d.cfg)) { fs.writeFileSync(d.cfg, JSON.stringify(defaultConfig(root), null, 2) + "\n"); done.push("harness.json"); }
  const self = fs.readFileSync(__filename, "utf8"), copy = path.join(d.zing, "trail.js");
  let cur = ""; try { cur = fs.readFileSync(copy, "utf8"); } catch (_) {}
  if (cur !== self) { fs.writeFileSync(copy, self); done.push("trail.js"); }
  for (const f of ["CLAUDE.md", "AGENTS.md", "GEMINI.md"]) {
    const p = path.join(root, f);
    let text = ""; try { text = fs.readFileSync(p, "utf8"); } catch (_) {}
    if (text.includes(RULES_START)) {
      const s = text.indexOf(RULES_START), e = text.indexOf(RULES_END) + RULES_END.length;
      const next = text.slice(0, s) + rulesBlock().trimEnd() + text.slice(e);
      if (next !== text) { fs.writeFileSync(p, next); done.push(f + " (updated)"); }
    } else { fs.writeFileSync(p, text + (text && !text.endsWith("\n") ? "\n" : "") + (text ? "\n" : "") + rulesBlock()); done.push(f); }
  }
  try { installCommitLog(root); } catch (_) {}
  if (!readAll(root).length) add(root, { kind: "note", title: "Harness set up for this folder", text: "Trail, gates and agent rules created.", by: "zingzao" });
  else render(root);
  return done;
}

// A gate must run in a clean environment: inside node --test the runner would otherwise make a child "node --test" pass without running anything.
const cleanEnv = () => { const e = { ...process.env }; delete e.NODE_TEST_CONTEXT; return e; };
const defaultRun = (command, cwd, ms) => new Promise((resolve) => {
  require("child_process").exec(command, { cwd, timeout: ms, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: cleanEnv() }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out: String(stdout || "") + String(stderr || "") }));
});

// ---- enforcement: a Claude Code PreToolUse hook that refuses edits that break the rules (opt-in, no model) ----
const linkOf = (base) => { try { const l = JSON.parse(fs.readFileSync(path.join(base, ".zing", "link.json"), "utf8")); return l && typeof l.agent === "string" ? l : null; } catch (_) { return null; } };
const enforcing = (root) => !!(((config(root) || {}).enforce || {}).claims);
function setEnforce(root, on) {
  const cfg = config(root); if (!cfg) throw new Error("Set up the harness first.");
  cfg.enforce = { ...(cfg.enforce || {}), claims: !!on };
  fs.writeFileSync(dirs(root).cfg, JSON.stringify(cfg, null, 2) + "\n");
  return !!on;
}
// Decides one file edit. Allowed: anything inside .zing or .claude. Refused: an edit outside your own workspace, an edit by an
// agent that holds only a review claim, and an edit by an agent that has claimed nothing.
function guard(root, base, input) {
  if (!enforcing(root)) return { allow: true };
  const ti = (input && input.tool_input) || {}, p = ti.file_path || ti.notebook_path;
  if (!p || typeof p !== "string") return { allow: true };
  const abs = path.resolve((input && input.cwd) || base, p);
  const low = (x) => (process.platform === "win32" ? x.toLowerCase() : x);
  const inside = (dir, f) => { const r = path.relative(low(path.resolve(dir)), low(f)); return r !== "" && !r.startsWith("..") && !path.isAbsolute(r); };
  // .zing and .claude are always fine, except in a workspace (those live under .zing/worktrees): there only your own .zing counts.
  const link = linkOf(base), inWt = inside(path.join(root, WT_DIR), abs);
  if ((inside(path.join(base, ".zing"), abs) && (link || !inWt)) || inside(path.join(base, ".claude"), abs) || (inside(path.join(root, ".zing"), abs) && !inWt)) return { allow: true };
  if (link && !inside(base, abs)) return { allow: false, why: "You are agent " + link.agent + ", working in " + base + ". Edit only inside that folder, not " + abs + "." };
  const mine = claims(root).filter((c) => !link || c.by === link.agent);
  const builds = mine.filter((c) => c.role === "build");
  if (builds.length) {
    const scopes = builds.map((c) => { const sp = get(root, c.target); return sp && sp.kind === "spec" && sp.contract && sp.contract.files && sp.contract.files.length ? sp.contract.files : null; });
    if (scopes.every(Boolean)) {
      const rel = path.relative(base, abs).split(path.sep).join("/"), all = [].concat(...scopes);
      if (!matchesAny(all, rel)) return { allow: false, why: "Your claimed item's contract only allows these files: " + all.join(", ") + ". " + rel + " is outside it. Ask the person to widen the contract, or take another item." };
    }
    new Set(builds.map((c) => c.by)).forEach((by) => stillHere(root, by));
    return { allow: true };
  }
  if (mine.length) return { allow: false, why: "You hold only a review claim, and reviewers do not edit code. Log what you found with add review or add bug, or ask the builder." };
  noteGuardBlock(root);
  return { allow: false, why: "Claim an item before you edit: node .zing/trail.js claim <SPC or FUP id> --by <your name>. (ZingZao rule enforcement is on.)" };
}
const GUARD_MATCHER = "Edit|Write|MultiEdit|NotebookEdit";
function guardHookState(root) {
  try { return JSON.stringify((JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.json"), "utf8").replace(/^﻿/, "")).hooks || {}).PreToolUse || []).includes(".zing/trail.js"); } catch (_) { return false; }
}
function installGuardHook(root) {
  if (guardHookState(root)) return false;
  const file = path.join(root, ".claude", "settings.json");
  let cfg = {};
  if (fs.existsSync(file)) { try { cfg = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch (_) { throw new Error(".claude/settings.json is not valid JSON, so it was left alone."); } }
  cfg.hooks = cfg.hooks || {};
  cfg.hooks.PreToolUse = (cfg.hooks.PreToolUse || []).concat([{ matcher: GUARD_MATCHER, hooks: [{ type: "command", command: TRAIL_CMD + "guard" }] }]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  return true;
}

// ---- several agents: claims, questions for the person, separate workspaces ----
const ROLE_NODE = { build: "build", review: "verify" };
const who = (s) => clean(s, 30).trim().replace(/\s+/g, "-");
// A claim lapses when its agent has shown no sign of life for a while (a crash, a closed window), so the item is not stuck
// for ever. Signs of life: anything it logs, and any file edit the guard hook lets through. The swarm's claims do not lapse:
// its work may wait days for the person's approval, and ZingZao releases those itself when the run ends.
const beatFile = (root, by) => path.join(dirs(root).trail, "alive", String(by).replace(/[^A-Za-z0-9_-]/g, "_"));
function stillHere(root, by) {
  try { const f = beatFile(root, by); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ""); } catch (_) {}
}
function claims(root, now = Date.now()) {
  const rows = readAll(root).filter((e) => !e._bad), st = stateMap(rows);
  const set = (config(root) || {}).claimExpiresMinutes, minutes = typeof set === "number" && set >= 0 ? set : 60;
  const open = rows.filter((e) => e.kind === "claim" && isOpen(st[e.id])).map((e) => ({ id: e.id, by: e.by, target: refId((e.refs || [])[0] || ""), role: e.node === "verify" ? "review" : "build", ts: e.ts }));
  return open.filter((c, i) => {
    if (open.slice(i + 1).some((x) => x.target === c.target && x.role === c.role)) return false; // somebody took it over
    if (!minutes || c.by === "swarm") return true;
    let seen = Date.parse(c.ts);
    rows.forEach((e) => { if (e.by === c.by) seen = Math.max(seen, Date.parse(e.ts) || 0); });
    try { seen = Math.max(seen, fs.statSync(beatFile(root, c.by)).mtimeMs); } catch (_) {}
    return now - seen <= minutes * 60000;
  });
}
const states = (root) => stateMap(readAll(root).filter((e) => !e._bad));
// Projects carry their own copy of this file. Brings an older copy (and those in agent workspaces) up to date.
function refreshCopy(root) {
  const self = fs.readFileSync(__filename, "utf8");
  const places = [root];
  try { fs.readdirSync(path.join(root, WT_DIR)).forEach((n) => places.push(path.join(root, WT_DIR, n))); } catch (_) {}
  let changed = false;
  for (const p of places) {
    const copy = path.join(p, ".zing", "trail.js");
    let cur; try { cur = fs.readFileSync(copy, "utf8"); } catch (_) { continue; }
    if (cur === self || !cur.startsWith("// The harness trail:")) continue;
    const v = /^const SCRIPT_VERSION = (\d+);/m.exec(cur);
    if (v && Number(v[1]) > SCRIPT_VERSION) continue;
    fs.writeFileSync(copy, self); changed = true;
  }
  return changed;
}
// An agent takes an item before starting. Refused if someone else holds it, and a review is refused for whoever built it.
function claim(root, target, by, role, now) {
  role = role || "build"; by = who(by);
  if (!ROLE_NODE[role]) throw new Error("role must be build or review.");
  if (!by || by === "unknown") throw new Error("Say who is claiming with --by <your name>.");
  const t = get(root, target);
  if (!t) throw new Error("No entry " + clean(target, 40) + ".");
  return add(root, { kind: "claim", title: by + " takes " + t.id + " (" + role + ")", by, node: ROLE_NODE[role], refs: [t.id] }, () => {
    const held = claims(root, now).find((c) => c.target === t.id && c.role === role);
    if (held) { if (held.by === by) return get(root, held.id); throw new Error(t.id + " is already claimed by " + held.by + " (" + held.id + "). Take another item, or ask them to release it."); }
    if (role === "review") {
      const rows = readAll(root).filter((e) => !e._bad);
      const builders = new Set(rows.filter((e) => e.id === t.id || (e.kind === "impl" && (e.refs || []).some((r) => refId(r) === t.id)) || (e.kind === "claim" && e.node === "build" && (e.refs || []).some((r) => refId(r) === t.id))).map((e) => e.by));
      if (builders.has(by)) throw new Error("A review has to come from a different agent than the one that built " + t.id + ".");
    }
    return null;
  });
}
function release(root, id, by, note) {
  by = who(by);
  const open = claims(root), c = open.find((x) => x.id === id) || open.find((x) => x.target === id && x.by === by);
  if (!c) throw new Error("No open claim " + clean(id, 40) + (by ? " held by " + by : "") + ".");
  if (by && c.by !== by) throw new Error(c.id + " is held by " + c.by + ", not " + by + ".");
  return setStatus(root, c.id, "released", note, by || c.by);
}
// A question an agent cannot settle alone. It waits in the hub and in ACTIVE.md until the person answers.
const questions = (root) => { const rows = readAll(root).filter((e) => !e._bad), st = stateMap(rows); return rows.filter((e) => e.kind === "question" && isOpen(st[e.id])).map((e) => ({ id: e.id, title: e.title, text: e.text, by: e.by, ts: e.ts })); };
function answer(root, id, text, by) {
  if (!questions(root).some((q) => q.id === id)) throw new Error("No open question " + clean(id, 40) + ".");
  const d = add(root, { kind: "decision", title: "Answer to " + id, text, by, refs: [id] });
  setStatus(root, id, "answered", d.id, by);
  return d;
}

const git = (cwd, args) => require("child_process").execFileSync("git", args, { cwd, timeout: 20000, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }).toString();
const WT_DIR = path.join(".zing", "worktrees");
const agentName = (n) => { const s = String(n == null ? "" : n).trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{1,23}$/.test(s)) throw new Error("Use 2 to 24 letters, digits or dashes for the agent name."); return s; };
const samePath = (a, b) => { const x = path.resolve(a), y = path.resolve(b); return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y; };
// One git worktree per agent, so two agents never edit the same files. Each gets a link back to this folder's trail.
function worktreeAdd(root, name, opts) {
  opts = opts || {};
  name = agentName(name);
  if (!fs.existsSync(path.join(root, ".git"))) throw new Error("This folder is not a git repository, so agent workspaces are not possible.");
  try { git(root, ["rev-parse", "--verify", "HEAD"]); } catch (_) { throw new Error("Make a first commit before creating agent workspaces."); }
  const dir = path.join(root, WT_DIR, name);
  if (fs.existsSync(dir)) throw new Error("A workspace named " + name + " already exists.");
  try { git(root, ["worktree", "add", "-b", "zing/" + name, dir].concat(opts.from ? [String(opts.from)] : [])); } catch (e) { throw new Error("git could not create the workspace: " + String((e.stderr || e.message) || "").trim().split("\n")[0]); }
  try {
    const ex = path.join(root, ".git", "info", "exclude"); fs.mkdirSync(path.dirname(ex), { recursive: true });
    let cur = ""; try { cur = fs.readFileSync(ex, "utf8"); } catch (_) {}
    const add2 = [".zing/worktrees/", ".zing/link.json"].filter((l) => !cur.split("\n").includes(l));
    if (add2.length) fs.appendFileSync(ex, (cur && !cur.endsWith("\n") ? "\n" : "") + add2.join("\n") + "\n");
  } catch (_) {}
  fs.mkdirSync(path.join(dir, ".zing"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".zing", "link.json"), JSON.stringify({ root, agent: name }) + "\n");
  for (const f of [".zing/trail.js", "CLAUDE.md", "AGENTS.md", "GEMINI.md", ".claude/settings.json"]) {
    const from = path.join(root, f), to = path.join(dir, f);
    if (fs.existsSync(from) && !fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
  }
  if (opts.agent && ["claude", "codex", "gemini", "cline"].includes(opts.agent)) {
    // Read once by ZingZao when this folder opens: it opens that agent and puts the role prompt in its chat box.
    fs.writeFileSync(path.join(dir, ".zing", "startup.json"), JSON.stringify({ agent: opts.agent, role: opts.role || "builder", prompt: agentPrompt(opts.role || "builder", name) }) + "\n");
  }
  return { name, dir, branch: "zing/" + name };
}

// The role text an agent starts with. Fixed templates, so nothing a person types ends up as an instruction.
function agentPrompt(role, name) {
  const n = agentName(name), c = "node .zing/trail.js";
  if (role === "reviewer") return "You are the reviewer agent " + n + ", working in a fresh context in your own workspace (branch zing/" + n + ", started from the builder's work). Read .zing/ACTIVE.md. Do not edit code. Take a review claim: " + c + " claim <IMP or SPC id> --by " + n + " --role review (it is refused for whoever built the work). Compare against the main branch, run the gates (" + c + " gate <id>), then log " + c + " add review \"<requirement>: <result>\" --verdict pass|fail --ref <ids> --text \"evidence\" --by " + n + ". Log defects as bug entries. Release your claim when done. Ask the person with an add question entry instead of guessing.";
  return "You are the builder agent " + n + ", working in your own workspace (branch zing/" + n + "). Read .zing/ACTIVE.md. Before you start, take one item: " + c + " claim <SPC or FUP id> --by " + n + " (refused if someone holds it). Work only inside this folder, test first, run the gates (" + c + " gate <id>), log each change as an impl entry with --ref, commit on your branch, then release your claim. Do not merge: the person merges after an independent review. Ask with an add question entry instead of guessing.";
}
function worktreeList(root) {
  if (!fs.existsSync(path.join(root, ".git"))) return [];
  let out = ""; try { out = git(root, ["worktree", "list", "--porcelain"]); } catch (_) { return []; }
  const base = path.join(root, WT_DIR), mine = [];
  out.split("\n\n").forEach((blk) => {
    const w = /^worktree (.+)$/m.exec(blk), b = /^branch refs\/heads\/(.+)$/m.exec(blk);
    if (!w || !samePath(path.dirname(w[1]), base)) return;
    let changes = 0, ahead = 0;
    try { changes = git(w[1], ["status", "--porcelain"]).split("\n").filter(Boolean).length; } catch (_) {}
    try { if (b) ahead = Number(git(root, ["rev-list", "--count", "HEAD.." + b[1]]).trim()) || 0; } catch (_) {}
    mine.push({ name: path.basename(w[1]), dir: path.resolve(w[1]), branch: b ? b[1] : "", changes, ahead });
  });
  return mine;
}
// Merge an agent's branch the careful way (idea from no-mistakes): refuse without a claim and a passing review from a different
// agent, merge in a disposable workspace, run every gate on the merged result, and only then move this folder's branch forward.
async function worktreeMerge(root, name, by, run) {
  name = agentName(name);
  const w = worktreeList(root).find((x) => x.name === name);
  if (!w) throw new Error("No workspace named " + name + ".");
  const dirty = (cwd) => git(cwd, ["status", "--porcelain", "--untracked-files=no"]).split("\n").filter(Boolean).filter((l) => !l.slice(3).replace(/^"/, "").startsWith(".zing/"));
  if (dirty(root).length) throw new Error("This folder has uncommitted changes to tracked files. Commit or stash them first.");
  if (dirty(w.dir).length) throw new Error(name + " has uncommitted changes. Ask the agent to commit them first.");
  if (!w.ahead) throw new Error("Nothing to merge: " + w.branch + " has no new commits.");
  const rows = readAll(root).filter((e) => !e._bad);
  if (!rows.some((e) => e.kind === "claim" && e.by === name && e.node === "build")) throw new Error(name + " never claimed an item, so nothing says what this work is for. It has to claim first.");
  let lastImpl = -1; rows.forEach((e, i) => { if (e.kind === "impl" && e.by === name) lastImpl = i; });
  if (!rows.some((e, i) => e.kind === "review" && e.verdict === "pass" && e.by !== name && i > lastImpl)) throw new Error("No passing review from a different agent after " + name + "'s last implementation entry. Have a reviewer check it and log add review --verdict pass.");
  const tmp = path.join(root, WT_DIR, "_merge-" + name);
  if (fs.existsSync(tmp)) throw new Error("A merge check for " + name + " is already in progress or was interrupted. Remove the folder " + tmp + " (git worktree remove --force) and try again.");
  let ident = []; try { if (!git(root, ["config", "user.email"]).trim()) throw new Error("none"); } catch (_) { ident = ["-c", "user.name=ZingZao", "-c", "user.email=zingzao@localhost"]; }
  git(root, ["worktree", "add", "--detach", tmp, "HEAD"]);
  try {
    try { git(tmp, ident.concat(["merge", "--no-ff", "-m", "Merge " + w.branch, w.branch])); }
    catch (e) { let files = ""; try { files = git(tmp, ["diff", "--name-only", "--diff-filter=U"]).trim().split("\n").filter(Boolean).join(", "); } catch (_) {} throw new Error("The merge has conflicts" + (files ? " in " + files : "") + ". Nothing was changed. Ask the agent to merge the main branch into its workspace and resolve them."); }
    const g = await prePush(root, by || "merge", run, tmp);
    if (!g.ok) throw new Error("A gate failed on the merged result (" + g.results.filter((r) => !r.ok).map((r) => r.entry).join(", ") + "). Nothing was changed.");
    const sha = git(tmp, ["rev-parse", "HEAD"]).trim();
    try { git(root, ["merge", "--ff-only", sha]); } catch (_) { throw new Error("The main branch moved while the check ran. Nothing was changed; try again."); }
    const e = add(root, { kind: "impl", title: "Merged " + w.branch + " into the main branch", text: "Gates passed on the merged result before the branch moved.", by: by || "merge", refs: ["commit:" + sha.slice(0, 10)], node: "build" });
    return { sha: sha.slice(0, 10), entry: e.id, branch: w.branch };
  } finally { try { git(root, ["worktree", "remove", "--force", tmp]); } catch (_) {} }
}

function worktreeRemove(root, name) {
  name = agentName(name);
  const w = worktreeList(root).find((x) => x.name === name);
  if (!w) throw new Error("No workspace named " + name + ".");
  if (w.changes) throw new Error(name + " has " + w.changes + " uncommitted change(s). Commit or discard them first.");
  git(root, ["worktree", "remove", w.dir]);
  return { name, branch: w.branch, ahead: w.ahead };
}

// Push gate (idea from no-mistakes): a git pre-push hook that runs every gate in harness.json and blocks the push if one
// fails. Plain commands, no model. Bypass once with ZING_SKIP_PUSHGATE=1 git push.
const PUSH_MARK = "zingzao-pushgate";
const hookFile = (root) => path.join(root, ".git", "hooks", "pre-push");
function pushGateState(root) {
  if (!fs.existsSync(path.join(root, ".git"))) return "no-git";
  try { return fs.readFileSync(hookFile(root), "utf8").includes(PUSH_MARK) ? "on" : "other"; } catch (_) { return "off"; }
}
function installPushGate(root) {
  const st = pushGateState(root);
  if (st === "no-git") throw new Error("This folder is not a git repository, so there is nothing to push.");
  if (st === "other") throw new Error("A pre-push hook that is not ZingZao's already exists, so it was left alone.");
  if (st === "on") return false;
  fs.mkdirSync(path.dirname(hookFile(root)), { recursive: true });
  fs.writeFileSync(hookFile(root), "#!/bin/sh\n# " + PUSH_MARK + ": runs the gates in .zing/harness.json before every push. Skip once: ZING_SKIP_PUSHGATE=1 git push\n[ -n \"$ZING_SKIP_PUSHGATE\" ] && exit 0\ncd \"$(git rev-parse --show-toplevel)\" && node .zing/trail.js prepush\n", { mode: 0o755 });
  return true;
}
// Commit log: a git post-commit hook that writes one note for every commit, so work done outside the board (by hand, or by
// an agent in a terminal) shows up in the trail too. It only logs; it never blocks a commit.
const COMMIT_MARK = "zingzao-commitlog";
const commitHookFile = (root) => path.join(root, ".git", "hooks", "post-commit");
function commitLogState(root) {
  if (!fs.existsSync(path.join(root, ".git"))) return "no-git";
  try { return fs.readFileSync(commitHookFile(root), "utf8").includes(COMMIT_MARK) ? "on" : "other"; } catch (_) { return "off"; }
}
function installCommitLog(root) {
  const st = commitLogState(root);
  if (st === "no-git") throw new Error("This folder is not a git repository, so there are no commits to log.");
  if (st === "other") throw new Error("A post-commit hook that is not ZingZao's already exists, so it was left alone.");
  if (st === "on") return false;
  fs.mkdirSync(path.dirname(commitHookFile(root)), { recursive: true });
  fs.writeFileSync(commitHookFile(root), "#!/bin/sh\n# " + COMMIT_MARK + ": writes a note in .zing/trail for every commit. It never blocks a commit.\ncd \"$(git rev-parse --show-toplevel)\" && node .zing/trail.js commitlog >/dev/null 2>&1\nexit 0\n", { mode: 0o755 });
  return true;
}
function logCommit(root, by) {
  const sha = git(root, ["rev-parse", "HEAD"]).trim();
  if (readAll(root).some((e) => !e._bad && (e.refs || []).includes("commit:" + sha.slice(0, 12)))) return null;
  const subject = git(root, ["log", "-1", "--format=%s"]).trim();
  const files = git(root, ["show", "--name-only", "--format=", "-m", "--first-parent", "HEAD"]).split("\n").filter(Boolean);
  const real = files.filter((f) => !f.startsWith(".zing/") && !f.startsWith(".beads/"));
  if (!real.length) return null;
  return add(root, { kind: "note", node: "log", by: by || "git-hook", title: ("Commit " + sha.slice(0, 7) + ": " + subject).slice(0, 140),
    text: real.length + " file(s) changed: " + real.slice(0, 12).join(", ") + (real.length > 12 ? ", and more" : ""), refs: ["commit:" + sha.slice(0, 12), ...real.slice(0, 5).map((f) => "file:" + f)] });
}

async function prePush(root, by, run, cwd) {
  const gates = (config(root) || {}).gates || [], results = [];
  for (const g of gates) { const r = await runGate(root, g.id, by || "push-gate", run, cwd); results.push({ id: g.id, ok: r.ok, title: r.entry.title, entry: r.entry.id }); }
  return { ok: results.every((r) => r.ok), results };
}

// Runs one gate from harness.json (never a command passed in by a caller) and logs the result.
async function runGate(root, id, by, run = defaultRun, cwd) {
  const gate = ((config(root) || {}).gates || []).find((g) => g.id === id);
  if (!gate || typeof gate.command !== "string") throw new Error("No gate named " + id + " in .zing/harness.json.");
  // A gate may say how long it needs ("timeout": seconds, at most an hour); the default is 3 minutes.
  const limit = Number.isFinite(Number(gate.timeout)) && Number(gate.timeout) > 0 ? Math.min(Number(gate.timeout), 3600) * 1000 : 180000;
  const r = await run(gate.command, cwd || root, limit);
  const tail = r.out.trim().split("\n").slice(-12).join("\n").slice(-900);
  const entry = add(root, { kind: "gate", node: "verify", by, cwd, tree: treeState(cwd || root), title: (gate.name || gate.id) + ": " + (r.code === 0 ? "passed" : "FAILED (exit " + r.code + ")"), text: "Command: " + gate.command + (tail ? "\n\n" + tail : "") });
  return { ok: r.code === 0, entry };
}

function rounds(root) { return readAll(root).filter((e) => !e._bad && e.kind === "loop" && e.stage === "plan").length; }

// Starting another round past the cap is refused: the person decides (log a decision, then raise maxRounds in harness.json).
function setStage(root, stage, by) {
  if (!STAGES.includes(stage)) throw new Error("stage must be one of: " + STAGES.join(", "));
  const last = readAll(root).filter((e) => !e._bad && e.kind === "loop").pop();
  if (stage === "plan" && (!last || last.stage !== "plan") && rounds(root) >= loopConfig(root).maxRounds) throw new Error("Round cap reached (" + loopConfig(root).maxRounds + " rounds). Log a decision, then raise loop.maxRounds in .zing/harness.json to continue.");
  return add(root, { kind: "loop", node: stage, stage, by, title: "Loop moved to " + stage });
}

// Everything the hub tab shows.
function snapshot(root, home) {
  if (!root) return { enabled: false, reason: "Open a folder first." };
  const cfg = config(root);
  if (!cfg || !fs.existsSync(dirs(root).log) ) return { enabled: false, reason: "This folder has no harness yet." };
  const rows = readAll(root).filter((e) => !e._bad);
  const loops = rows.filter((e) => e.kind === "loop");
  const lastBy = {};
  rows.forEach((e) => { if (e.node) lastBy[e.node] = { id: e.id, ts: e.ts, title: e.title, kind: e.kind }; });
  const counts = {}; rows.forEach((e) => { counts[e.kind] = (counts[e.kind] || 0) + 1; });
  const lastGate = {}; rows.filter((e) => e.kind === "gate").forEach((e) => { lastGate[e.title.split(":")[0]] = e.title.includes("passed"); });
  return {
    enabled: true, config: cfg, verify: verify(root), counts, total: rows.length, lastBy, lastGate,
    stage: loops.length ? loops[loops.length - 1].stage : null, rounds: loops.filter((e) => e.stage === "plan").length, loop: loopConfig(root),
    repeats: repeats(root), knowledge: knowledge(root), hooks: hookState(root), pushGate: pushGateState(root), claims: claims(root), questions: questions(root), worktrees: worktreeList(root), enforce: enforcing(root), guardHook: guardHookState(root), plan: plan(root), instincts: instincts(root), observeHook: observeHookState(root), telemetry: !!telemetryConfig(root), audit: audit(root, home),
    work: work(root), cost: cost(root), skills: skillSummary(root, home), states: stateMap(rows),
    entries: rows.slice(-300).reverse(), kinds: KIND_NAMES,
  };
}

// Every file the harness touches: what it is, who writes it, who reads it, what it costs, and whether it exists here.
function files(root, home) {
  const out = [];
  const info = (rel, label, what, writer, reader, cost, exists, abs) => {
    abs = abs || path.join(root, rel);
    let isFile = false; try { isFile = fs.statSync(abs).isFile(); } catch (_) {}
    out.push({ rel, abs, label, what, writer, reader, cost, exists: !!exists, isFile, group: "" });
  };
  const has = (rel) => fs.existsSync(path.join(root, rel));
  const ruled = (f) => { try { return fs.readFileSync(path.join(root, f), "utf8").includes(RULES_START); } catch (_) { return false; } };
  const tokens = (rel) => { try { return "about " + Math.ceil(fs.statSync(path.join(root, rel)).size / 4) + " tokens"; } catch (_) { return ""; } };
  for (const f of ["CLAUDE.md", "AGENTS.md", "GEMINI.md"]) info(f, f + " (rules block)", "A short block telling the agent to use the trail, how to log, and when to stop.", "ZingZao setup", "The agent, at every session start (Claude Code reads CLAUDE.md, Codex and others AGENTS.md, Gemini GEMINI.md)", "about " + Math.ceil(rulesBlock().length / 4) + " tokens each session", ruled(f));
  info(".claude/settings.json", "Claude Code hooks", "Three hooks: print the brief at chat start, log a checkpoint before compaction and at session end.", "Add the Claude Code hook button", "Claude Code, automatically", "0 model tokens (plain scripts)", hookState(root));
  info(".zing/worktrees", "Agent workspaces", "One git worktree per agent (branch zing/<name>) so agents never edit the same files. Each links back to this folder's trail.", "Start an agent workspace button", "The agent working in it", "0", has(".zing/worktrees"));
  info(".git/hooks/pre-push", "Push gate", "A git hook that runs every gate in harness.json before a push and blocks the push if one fails. Each run is logged as a gate entry.", "Add a push gate button", "git, on every push", "0 model tokens", pushGateState(root) === "on");
  info(".zing/harness.json", "harness.json", "The graph (steps, arrows, skills, model, reads), the gates (commands that prove things), the loop goal, round cap and token budget.", "You, and setup", "The hub and trail.js", "0", has(".zing/harness.json"));
  info(".zing/trail.js", "trail.js", "The one script for logging, looking up, verifying and running gates. A copy lives in each folder so any agent can use it.", "ZingZao setup", "Agents and the hub", "0 (runs on your computer)", has(".zing/trail.js"));
  info(".zing/trail/trail.jsonl", "trail.jsonl", "The record. One line per entry, each hashed together with the one before, so edits are detectable. The source of truth.", "trail.js only", "verify, the hub, and the files below", "never read whole", has(".zing/trail/trail.jsonl"));
  info(".zing/ACTIVE.md", "ACTIVE.md", "The capped summary: loop step, open items, last failed gate, latest entries. Rebuilt on every log.", "trail.js", "The agent, first", tokens(".zing/ACTIVE.md") + " (cap about 700)", has(".zing/ACTIVE.md"));
  info(".zing/TRAIL.md", "TRAIL.md", "Condensed index of everything logged, by kind, with the chain status and head hash.", "trail.js", "You, and agents that want more than ACTIVE.md", tokens(".zing/TRAIL.md") + ", read on demand", has(".zing/TRAIL.md"));
  for (const kind of Object.keys(KINDS)) if (has(".zing/trail/" + kind + ".md")) info(".zing/trail/" + kind + ".md", kind + ".md", "Full text of every " + kind + " entry, newest first.", "trail.js", "On demand, by title first", tokens(".zing/trail/" + kind + ".md") + ", read on demand", true);
  [["docs/project-knowledge/index.md", "Knowledge map index", "Where to start reading the code: capabilities, flows, the intent ledger. Each claim carries evidence.", "The maintaining-codebase-knowledge skill"],
   ["docs/codebase/ARCHITECTURE.md", "docs/codebase (seven files)", "Stack, structure, architecture, conventions, integrations, testing, concerns, from a scan of the repo.", "The acquire-codebase-knowledge skill"],
   [".onboard/INDEX.md", ".onboard explainers", "One file-cited explainer per question, such as how login works.", "The explain-codebase skill"],
   [".context/index.md", ".context index", "The Codebase Context Specification convention.", "Any tool that follows the spec"]]
    .forEach(([rel, label, what, writer]) => info(rel, label, what, writer, "Agents before exploring code; trail entries point at it with --ref file:", "read on demand", has(rel)));
  if (home) for (const name of ["zing-harness", "zing-research"]) info(".claude/skills/" + name + "/SKILL.md", name + " skill", name === "zing-harness" ? "The loop protocol and economy rules, loaded only when the task matches." : "Cited research: a source for every claim, logged to the trail.", "ZingZao", "The agent, on demand", "body loads only when used", fs.existsSync(path.join(home, ".claude", "skills", name, "SKILL.md")), path.join(home, ".claude", "skills", name, "SKILL.md"));
  return out;
}

// The story of this folder: entries grouped under the loop step they happened in.
function timeline(root) {
  const rows = readAll(root).filter((e) => !e._bad), groups = [];
  let round = 0;
  rows.forEach((e) => {
    if (e.kind === "loop") { if (e.stage === "plan") round++; groups.push({ stage: e.stage, round, entries: [] }); return; }
    if (!groups.length) groups.push({ stage: "start", round: 0, entries: [] });
    groups[groups.length - 1].entries.push({ id: e.id, kind: e.kind, title: e.title, by: e.by, verdict: e.verdict, refs: e.refs || [], files: (e.refs || []).filter((r) => /^file:/.test(r)).map((r) => r.slice(5)) });
  });
  return groups.slice(-60);
}

// ---- work tracking, cost, the capped ACTIVE view, skill usage and the no-model checks ----
const implementedBy = (rows, id) => rows.some((x) => x.kind === "impl" && (x.refs || []).some((r) => refId(r) === id));

function work(root, today = stamp().slice(0, 10)) {
  const rows = readAll(root).filter((e) => !e._bad), st = stateMap(rows);
  const specs = rows.filter((e) => e.kind === "spec").map((e) => ({ id: e.id, title: e.title, open: isOpen(st[e.id]), implemented: implementedBy(rows, e.id) }));
  const followups = rows.filter((e) => e.kind === "followup" && isOpen(st[e.id])).map((e) => ({ id: e.id, title: e.title, from: e.from, due: e.due || "", overdue: !!e.due && e.due < today })).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const bugs = rows.filter((e) => e.kind === "bug" && isOpen(st[e.id])).map((e) => ({ id: e.id, title: e.title }));
  return { specs, coverage: { done: specs.filter((x) => x.implemented).length, total: specs.length }, followups, bugs, lookups: rows.filter((e) => e.kind === "lookup").slice(-8).reverse().map((e) => ({ id: e.id, title: e.title, refs: e.refs })) };
}

function roundSpend(rows) {
  let from = -1; rows.forEach((e, i) => { if (e.kind === "loop" && e.stage === "plan") from = i; });
  return rows.slice(from + 1).reduce((n, e) => n + (e.tokens || 0), 0);
}

// Logged spend is whatever agents reported with --tokens, so unlogged work is not counted.
function cost(root) {
  const rows = readAll(root).filter((e) => !e._bad), l = loopConfig(root), round = roundSpend(rows);
  const byKind = {}; rows.forEach((e) => { if (e.tokens) byKind[e.kind] = (byKind[e.kind] || 0) + e.tokens; });
  const budget = l.tokenBudget;
  return {
    logged: rows.reduce((n, e) => n + (e.tokens || 0), 0), withTokens: rows.filter((e) => e.tokens).length, entries: rows.length, byKind,
    activeTokens: Math.ceil(activeText(root).length / 4), rulesTokens: Math.ceil(rulesBlock().length / 4),
    round, budget, state: !budget ? "none" : round >= budget ? "over" : round >= budget * 0.8 ? "warn" : "ok",
    note: "Self-reported by agents; work with no --tokens is not counted.",
  };
}

// The short view agents read at the start of a session: capped near 700 tokens. With a node id it shows only that node's items.
function activeText(root, node) {
  const rows = readAll(root).filter((e) => !e._bad), v = verify(root), l = loopConfig(root), st = stateMap(rows), today = stamp().slice(0, 10);
  const def = node ? ((config(root) || {}).nodes || []).find((n) => n.id === node) : null;
  const mine = (e) => !node || e.node === node || (def && (def.reads || []).includes(e.kind));
  const loops = rows.filter((e) => e.kind === "loop"), last = loops.length ? loops[loops.length - 1].stage : "not started";
  const head = ["ZingZao trail" + (node ? " (node " + node + ")" : "") + ": " + (v.ok ? "chain verified, " + v.count + " entries" : "CHAIN BROKEN: " + v.problem.why),
    "Loop: " + last + ", round " + rounds(root) + " of " + l.maxRounds + (l.goal ? ". Goal: " + l.goal : "") + (l.stopWhen ? ". Stop when: " + l.stopWhen : "")];
  if (l.tokenBudget) { const sp = roundSpend(rows); head.push("Tokens this round: " + sp + " of " + l.tokenBudget + (sp >= l.tokenBudget ? ". BUDGET REACHED: stop and ask the person." : "")); }
  const open = rows.filter((e) => OPEN_KINDS.includes(e.kind) && isOpen(st[e.id]) && mine(e));
  const specs = open.filter((e) => e.kind === "spec" && !implementedBy(rows, e.id));
  const fups = open.filter((e) => e.kind === "followup").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const bugs = open.filter((e) => e.kind === "bug");
  const over = fups.filter((f) => f.due && f.due < today).length;
  if (specs.length || fups.length || bugs.length) head.push("Open: " + bugs.length + " bugs, " + fups.length + " follow-ups" + (over ? " (" + over + " overdue)" : "") + ", " + specs.length + " spec parts not implemented");
  fups.slice(0, 5).forEach((f) => head.push("- " + f.id + (f.due ? " due " + f.due + (f.due < today ? " OVERDUE" : "") : "") + ": " + f.title));
  bugs.slice(0, 5).forEach((b) => head.push("- " + b.id + ": " + b.title));
  specs.slice(0, 3).forEach((x) => head.push("- " + x.id + " (not implemented): " + x.title));
  if (!node && fs.existsSync(path.join(root, ".beads"))) head.push("Tasks with dependencies are in beads: `bd ready` lists what you can start, `bd update <id> --claim` takes one, `bd close <id>` finishes it.");
  const qs = questions(root); if (qs.length && !node) { head.push("Needs the person (" + qs.length + "): do not guess."); qs.slice(0, 3).forEach((q) => head.push("- " + q.id + ": " + q.title)); }
  const held = claims(root); if (held.length) head.push("Claimed: " + held.slice(0, 5).map((c) => c.id + " " + c.by + " has " + c.target + " (" + c.role + ")").join("; "));
  const pl = plan(root); if (pl.total) head.push("Plan: " + pl.passed + " of " + pl.total + " items pass" + (pl.next ? "; next: " + pl.next.id + " " + pl.next.title.slice(0, 60) : ""));
  const dg = rows.filter((e) => e.kind === "note" && /^Digest of /.test(e.title)).slice(-1)[0]; if (dg && !node) head.push("Earlier work: " + dg.id + " " + dg.title);
  const gate = rows.filter((e) => e.kind === "gate").slice(-1).filter((e) => /FAILED/.test(e.title));
  if (gate.length && (!node || node === "verify")) head.push("Last gate FAILED: " + gate[0].id + " " + gate[0].title);
  if (!node) {
    if (v.uncited && v.uncited.length) head.push("Uncited research: " + v.uncited.join(", "));
    const rep = repeats(root); if (rep.length) head.push("Repeats: " + rep.map((r) => r.what + " x" + r.count).join("; "));
    const k = knowledge(root); head.push(k.length ? "Knowledge map: " + k.join(", ") : "No knowledge map yet.");
  }
  const recent = rows.filter(mine).filter((e) => e.kind !== "status");
  const build = (n) => head.concat(["Latest entries:"], recent.slice(-n).reverse().map((e) => "- " + e.id + " " + e.ts.slice(0, 16).replace("T", " ") + " " + e.by + ": " + e.title)).join(String.fromCharCode(10));
  let n = node ? 5 : 8, text = build(n);
  while (text.length > ACTIVE_CAP_CHARS && n > 2) text = build(--n);
  return text + String.fromCharCode(10) + "(about " + Math.ceil(text.length / 4) + " tokens)";
}
const brief = activeText;

// Which installed skills the trail shows being used (skill:<name> refs), and which sit idle.
function skillUsage(root, home, now = new Date()) {
  const names = new Set();
  [path.join(home || "", ".claude", "skills"), path.join(root, ".claude", "skills")].forEach((d) => { try { fs.readdirSync(d, { withFileTypes: true }).forEach((x) => { if (x.isDirectory() || x.isSymbolicLink()) names.add(x.name); }); } catch (_) {} });
  const uses = {};
  readAll(root).filter((e) => !e._bad).forEach((e) => (e.refs || []).forEach((r) => { const m = /^skill:(.+)$/.exec(r); if (m) { const u = uses[m[1]] = uses[m[1]] || { uses: 0, last: "" }; u.uses++; u.last = e.ts; } }));
  return [...new Set([...names, ...Object.keys(uses)])].map((name) => {
    const u = uses[name], idle = u ? Math.floor((now - Date.parse(u.last)) / 864e5) : null;
    return { name, uses: u ? u.uses : 0, last: u ? u.last : "", idleDays: idle, flag: !u ? "never used" : idle > 30 ? "idle over 30 days" : "" };
  }).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
}
function skillSummary(root, home) {
  const all = skillUsage(root, home);
  return { used: all.filter((x) => x.uses).slice(0, 15), idle: all.filter((x) => x.flag === "idle over 30 days"), never: all.filter((x) => x.flag === "never used").length };
}

// The deterministic weekly check: no model, no network. It logs a run entry only when follow-ups are overdue (and not twice for the same set).
function check(root, home, today = stamp().slice(0, 10)) {
  const v = verify(root), w = work(root, today), c = cost(root), problems = [];
  if (!v.ok) problems.push("Trail chain broken: " + v.problem.why);
  const overdue = w.followups.filter((f) => f.overdue);
  if (overdue.length) problems.push(overdue.length + " follow-ups overdue: " + overdue.map((f) => f.id).join(", "));
  if (c.state === "over") problems.push("Token budget reached this round (" + c.round + " of " + c.budget + ")");
  if (c.activeTokens > 700) problems.push("ACTIVE.md is about " + c.activeTokens + " tokens (cap 700)");
  if (v.ok && overdue.length) {
    const text = overdue.map((f) => f.id).join(", "), prev = readAll(root).filter((e) => !e._bad && e.kind === "run").pop();
    if (!prev || prev.text !== text) add(root, { kind: "run", title: "Check: " + overdue.length + " follow-ups overdue", text, by: "check" });
  }
  if (v.ok) { try { render(root); } catch (_) {} }
  return { ok: v.ok, problems };
}

// For the PreCompact and SessionEnd hooks: one short entry, and only if something new was logged since the last checkpoint.
function checkpoint(root, why, by = "hook") {
  const rows = readAll(root).filter((e) => !e._bad);
  let from = -1; rows.forEach((e, i) => { if (e.kind === "session") from = i; });
  const fresh = rows.slice(from + 1).filter((e) => e.kind !== "session");
  if (!fresh.length) return null;
  return add(root, { kind: "session", title: "Checkpoint (" + clean(why, 30) + "): " + fresh.length + " new entries", text: "head " + rows[rows.length - 1].hash.slice(0, 16), by });
}

// ---- contracts: typed schemas shared by the CLI, the REST server and Python (Pydantic) ----
const ID_RE = "^[A-Z]+-\\d{4,}$", NAME_RE = "^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$", GATE_RE = "^[a-z0-9-]{1,24}$";
const strList = (max, n) => ({ type: "array", items: { type: "string", minLength: 1, maxLength: max }, maxItems: n });
const CONTRACTS = {
  Contract: {
    description: "What a plan item must deliver: what goes in, what comes out, how it is accepted, and which files it may touch.",
    type: "object", additionalProperties: false, required: ["acceptance"],
    properties: {
      inputs: strList(200, 10), outputs: strList(200, 10),
      acceptance: { ...strList(200, 10), minItems: 1 },
      gate: { type: "string", pattern: GATE_RE },
      files: strList(120, 20),
      review: { type: "boolean" },
    },
  },
  Entry: {
    description: "One line of the trail (.zing/trail/trail.jsonl).",
    type: "object", additionalProperties: false, required: ["id", "ts", "kind", "title", "text", "by", "node", "rev", "sources", "refs", "prev", "hash"],
    properties: {
      id: { type: "string", pattern: ID_RE }, ts: { type: "string", maxLength: 40 }, kind: { type: "string", enum: Object.keys(KINDS) },
      title: { type: "string", maxLength: 140 }, text: { type: "string" }, by: { type: "string", maxLength: 30 }, node: { type: "string", maxLength: 20 },
      rev: { type: "string", maxLength: 12 }, sources: { type: "array", items: { type: "string", maxLength: 300 } }, refs: { type: "array", items: { type: "string", maxLength: 120 } },
      prev: { type: "string", pattern: "^[0-9a-f]{64}$" }, hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      stage: { type: "string", enum: STAGES }, verdict: { type: "string", enum: ["pass", "fail"] }, confidence: { type: "string", enum: ["high", "medium", "low"] },
      from: { type: "string", pattern: ID_RE }, due: { type: "string", pattern: "^\\d{4}-\\d\\d-\\d\\d$" }, tokens: { type: "integer", minimum: 0 },
      updates: { type: "string", pattern: ID_RE }, state: { type: "string", pattern: "^[a-z]{3,12}$" }, contract: { $ref: "Contract" },
    },
  },
  AddInput: {
    description: "Log a trail entry (REST: POST /api/entries).",
    type: "object", additionalProperties: false, required: ["kind", "title"],
    properties: {
      kind: { type: "string", enum: Object.keys(KINDS).filter((k) => !["status", "loop", "session", "gate"].includes(k)) }, title: { type: "string", minLength: 1, maxLength: 140 },
      text: { type: "string", maxLength: 4000 }, by: { type: "string", pattern: NAME_RE }, node: { type: "string", maxLength: 20 },
      refs: { type: "array", items: { type: "string", maxLength: 120 }, maxItems: 10 }, sources: { type: "array", items: { type: "string", maxLength: 300 }, maxItems: 20 },
      verdict: { type: "string", enum: ["pass", "fail"] }, confidence: { type: "string", enum: ["high", "medium", "low"] },
      from: { type: "string", pattern: ID_RE }, due: { type: "string", pattern: "^\\d{4}-\\d\\d-\\d\\d$" }, tokens: { type: "integer", minimum: 0 }, contract: { $ref: "Contract" },
    },
  },
  PlanItem: {
    description: "Add a plan item (a spec entry with a contract). REST: POST /api/plan.",
    type: "object", additionalProperties: false, required: ["title", "contract"],
    properties: { title: { type: "string", minLength: 1, maxLength: 140 }, text: { type: "string", maxLength: 4000 }, by: { type: "string", pattern: NAME_RE }, contract: { $ref: "Contract" } },
  },
  ClaimInput: {
    description: "Take an item before working on it. REST: POST /api/claim.",
    type: "object", additionalProperties: false, required: ["id", "by"],
    properties: { id: { type: "string", pattern: ID_RE }, by: { type: "string", pattern: NAME_RE }, role: { type: "string", enum: ["build", "review"] } },
  },
  ReleaseInput: {
    description: "Give an item back. REST: POST /api/release.",
    type: "object", additionalProperties: false, required: ["id"],
    properties: { id: { type: "string", pattern: ID_RE }, by: { type: "string", pattern: NAME_RE }, note: { type: "string", maxLength: 400 } },
  },
  AnswerInput: {
    description: "Answer a question an agent asked. REST: POST /api/answer.",
    type: "object", additionalProperties: false, required: ["id", "text"],
    properties: { id: { type: "string", pattern: ID_RE }, text: { type: "string", minLength: 1, maxLength: 2000 }, by: { type: "string", pattern: NAME_RE } },
  },
  StatusInput: {
    description: "Close or reopen an item. REST: POST /api/status.",
    type: "object", additionalProperties: false, required: ["id", "state"],
    properties: { id: { type: "string", pattern: ID_RE }, state: { type: "string", pattern: "^[a-z]{3,12}$" }, note: { type: "string", maxLength: 400 }, by: { type: "string", pattern: NAME_RE } },
  },
};

// A small JSON Schema checker (type, enum, pattern, length, range, items, required, properties, additionalProperties, $ref).
function checkValue(schema, v, p, errs) {
  const s = typeof schema.$ref === "string" ? CONTRACTS[schema.$ref] : schema;
  if (s.enum && !s.enum.includes(v)) return errs.push(p + " must be one of: " + s.enum.join(", "));
  if (s.type === "string") {
    if (typeof v !== "string") return errs.push(p + " must be text");
    if (s.minLength != null && v.length < s.minLength) errs.push(p + " is too short");
    if (s.maxLength != null && v.length > s.maxLength) errs.push(p + " is longer than " + s.maxLength + " characters");
    if (s.pattern && !new RegExp(s.pattern).test(v)) errs.push(p + " has the wrong format");
  } else if (s.type === "integer") {
    if (!Number.isInteger(v)) return errs.push(p + " must be a whole number");
    if (s.minimum != null && v < s.minimum) errs.push(p + " must be at least " + s.minimum);
  } else if (s.type === "boolean") {
    if (typeof v !== "boolean") errs.push(p + " must be true or false");
  } else if (s.type === "array") {
    if (!Array.isArray(v)) return errs.push(p + " must be a list");
    if (s.minItems != null && v.length < s.minItems) errs.push(p + " needs at least " + s.minItems + " item(s)");
    if (s.maxItems != null && v.length > s.maxItems) errs.push(p + " can have at most " + s.maxItems + " items");
    if (s.items) v.forEach((x, i) => checkValue(s.items, x, p + "[" + i + "]", errs));
  } else if (s.type === "object") {
    if (!v || typeof v !== "object" || Array.isArray(v)) return errs.push(p + " must be an object");
    (s.required || []).forEach((k) => { if (v[k] === undefined) errs.push(p + "." + k + " is required"); });
    Object.keys(v).forEach((k) => {
      if (v[k] === undefined) return;
      if (s.properties && s.properties[k]) checkValue(s.properties[k], v[k], p + "." + k, errs);
      else if (s.additionalProperties === false) errs.push(p + "." + k + " is not a known field");
    });
  }
}
function validate(name, value) {
  if (!CONTRACTS[name]) throw new Error("No contract named " + name + ".");
  const errs = []; checkValue({ $ref: name }, value, name, errs); return errs;
}
// JSON Schema documents, with $ref rewritten to the standard #/$defs form.
function exportSchemas() {
  const fix = (x) => Array.isArray(x) ? x.map(fix) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "$ref" ? "#/$defs/" + v : fix(v)])) : x;
  const out = {};
  for (const [name, s] of Object.entries(CONTRACTS)) out[name] = { $schema: "https://json-schema.org/draft/2020-12/schema", title: name, ...fix(s), $defs: { Contract: fix(CONTRACTS.Contract) } };
  return out;
}
// Python source with one Pydantic v2 model per contract (needs pydantic 2.x). Generated, never hand-edited.
function pydanticSource() {
  const kw = new Set(["from", "class", "def", "in", "is", "not", "and", "or", "pass", "import", "global", "return", "if", "else", "for", "while", "with", "as", "del", "try", "lambda", "None"]);
  const q = (s) => JSON.stringify(s);
  const typeOf = (s) => {
    if (s.$ref) return s.$ref;
    if (s.enum) return "Literal[" + s.enum.map(q).join(", ") + "]";
    if (s.type === "boolean") return "bool";
    if (s.type === "integer") return s.minimum != null ? "Annotated[int, Field(ge=" + s.minimum + ")]" : "int";
    if (s.type === "array") return "List[" + typeOf(s.items || { type: "string" }) + "]";
    const c = []; if (s.minLength != null) c.push("min_length=" + s.minLength); if (s.maxLength != null) c.push("max_length=" + s.maxLength); if (s.pattern) c.push('pattern=r"' + s.pattern + '"');
    return c.length ? "Annotated[str, StringConstraints(" + c.join(", ") + ")]" : "str";
  };
  const lines = ["# Generated by ZingZao (node .zing/trail.js contracts). Do not edit: change the contracts in trail.js and regenerate.", "# Needs pydantic 2.x.", "from __future__ import annotations", "", "import json", "from pathlib import Path", "from typing import Annotated, Iterator, List, Literal, Optional", "", "from pydantic import BaseModel, ConfigDict, Field, StringConstraints", ""];
  for (const [name, s] of Object.entries(CONTRACTS)) {
    lines.push("", "class " + name + "(BaseModel):", "    " + q(s.description).replace(/^"|"$/g, '"""').replace(/\\"/g, '"'), "    model_config = ConfigDict(extra=" + q(s.additionalProperties === false ? "forbid" : "ignore") + ", populate_by_name=True)");
    for (const [k, f] of Object.entries(s.properties)) {
      const req = (s.required || []).includes(k), field = kw.has(k) ? k + "_" : k, extra = [];
      if (f.type === "array") { if (f.minItems != null) extra.push("min_length=" + f.minItems); if (f.maxItems != null) extra.push("max_length=" + f.maxItems); }
      if (kw.has(k)) extra.push("alias=" + q(k));
      const t = typeOf(f);
      if (req) lines.push("    " + field + ": " + t + (extra.length ? " = Field(" + extra.join(", ") + ")" : ""));
      else lines.push("    " + field + ": Optional[" + t + "] = Field(default=None" + (extra.length ? ", " + extra.join(", ") : "") + ")");
    }
  }
  lines.push("", "", "def read_trail(path: str = \".zing/trail/trail.jsonl\") -> Iterator[Entry]:", "    \"\"\"Yield every trail entry, validated. Raises on an entry that does not match the contract.\"\"\"", "    for line in Path(path).read_text(encoding=\"utf-8\").splitlines():", "        if line.strip():", "            yield Entry.model_validate(json.loads(line))", "");
  return lines.join(String.fromCharCode(10));
}
function writeContracts(root) {
  const dir = path.join(dirs(root).zing, "contracts"); fs.mkdirSync(dir, { recursive: true });
  const schemas = exportSchemas();
  for (const [name, s] of Object.entries(schemas)) fs.writeFileSync(path.join(dir, name + ".schema.json"), JSON.stringify(s, null, 2) + "\n");
  fs.writeFileSync(path.join(dir, "models.py"), pydanticSource());
  return { dir, files: Object.keys(schemas).map((n) => n + ".schema.json").concat(["models.py"]) };
}

// ---- the plan: a long-horizon feature list where "passes" has to be earned (idea from Anthropic's long-running agent harness) ----
function globRe(g) {
  let r = ""; for (let i = 0; i < g.length; i++) { const c = g[i]; if (c === "*" && g[i + 1] === "*") { r += ".*"; i++; if (g[i + 1] === "/") i++; } else if (c === "*") r += "[^/]*"; else if (c === "?") r += "[^/]"; else r += c.replace(/[.+^${}()|[\]\\]/g, "\\$&"); }
  return new RegExp("^" + r + "$");
}
const matchesAny = (globs, rel) => globs.some((g) => globRe(g).test(rel));

function plan(root) {
  const rows = readAll(root).filter((e) => !e._bad), st = stateMap(rows), cfg = config(root) || {};
  const gateName = (id) => { const g = (cfg.gates || []).find((x) => x.id === id); return g ? (g.name || g.id) : id; };
  const held = claims(root).filter((c) => c.role === "build");
  const items = rows.filter((e) => e.kind === "spec" && e.contract).map((spec) => {
    const c = spec.contract, impls = rows.map((e, i) => ({ e, i })).filter((x) => x.e.kind === "impl" && (x.e.refs || []).some((r) => refId(r) === spec.id));
    const last = impls.length ? impls[impls.length - 1].i : -1, why = [];
    if (!impls.length) why.push("no implementation logged");
    const ids = new Set([spec.id, ...impls.map((x) => x.e.id)]);
    if (c.gate && impls.length) { const name = gateName(c.gate); if (!rows.some((e, i) => i > last && e.kind === "gate" && e.title.startsWith(name + ":") && e.title.includes("passed"))) why.push("gate " + c.gate + " has not passed since the last change"); }
    if (c.review !== false && impls.length) {
      const builders = new Set([...impls.map((x) => x.e.by), ...rows.filter((e) => e.kind === "claim" && e.node === "build" && (e.refs || []).some((r) => refId(r) === spec.id)).map((e) => e.by)]);
      if (!rows.some((e, i) => i > last && e.kind === "review" && e.verdict === "pass" && !builders.has(e.by) && (e.refs || []).some((r) => ids.has(refId(r))))) why.push("no passing review from a different agent");
    }
    const holder = held.find((h) => h.target === spec.id);
    return { id: spec.id, title: spec.title, contract: c, passes: !why.length, why, holder: holder ? holder.by : "", closed: !isOpen(st[spec.id]) };
  });
  const next = items.find((x) => !x.passes && !x.closed && !x.holder) || null;
  return { items, passed: items.filter((x) => x.passes).length, total: items.length, next };
}
function addPlanItem(root, input) {
  const errs = validate("PlanItem", input); if (errs.length) throw new Error(errs.join("; "));
  return add(root, { kind: "spec", title: input.title, text: input.text, by: input.by || "planner", node: "plan", contract: input.contract });
}

// ---- instincts: habits seen by a hook (no model), shown with a confidence, promoted to a rule only when you approve ----
const instinctFile = (root) => path.join(dirs(root).zing, "instincts.json");
function readInstincts(root) { try { const j = JSON.parse(fs.readFileSync(instinctFile(root), "utf8")); return j && j.items ? j : { v: 1, items: {} }; } catch (_) { return { v: 1, items: {} }; } }
function observe(root, base, input) {
  const tool = input && input.tool_name, ti = (input && input.tool_input) || {}, resp = (input && input.tool_response) || {};
  let key = null, kind = null, failed = false;
  if (["Edit", "Write", "MultiEdit"].includes(tool) && typeof ti.file_path === "string") {
    const rel = path.relative(base, path.resolve((input && input.cwd) || base, ti.file_path)).split(path.sep).join("/");
    if (rel.startsWith("..") || rel.startsWith(".zing") || rel.startsWith(".claude")) return null;
    key = "edit:" + rel; kind = "churn";
  } else if (tool === "Bash" && typeof ti.command === "string") {
    const first = (ti.command.trim().split(/\s+/)[0] || "").split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 30); // the program name only: arguments can hold secrets
    if (!first) return null;
    key = "run:" + first; kind = "failing-command";
    failed = !!(resp && typeof resp === "object" && (resp.is_error === true || resp.success === false || (Number.isInteger(resp.exitCode) && resp.exitCode !== 0) || (Number.isInteger(resp.exit_code) && resp.exit_code !== 0)));
  } else return null;
  return withLock(root, () => {
    const j = readInstincts(root), it = j.items[key] || (j.items[key] = { kind, count: 0, fails: 0, first: stamp(), last: "" });
    it.count++; if (failed) it.fails++; it.last = stamp();
    const keys = Object.keys(j.items);
    if (keys.length > 200) keys.sort((a, b) => j.items[a].count - j.items[b].count).slice(0, keys.length - 200).forEach((k) => delete j.items[k]);
    fs.writeFileSync(instinctFile(root), JSON.stringify(j));
    return key;
  });
}
function noteGuardBlock(root) {
  try { withLock(root, () => { const j = readInstincts(root), it = j.items["guard:no-claim"] || (j.items["guard:no-claim"] = { kind: "skipped-claim", count: 0, fails: 0, first: stamp(), last: "" }); it.count++; it.last = stamp(); fs.writeFileSync(instinctFile(root), JSON.stringify(j)); }); } catch (_) {}
}
const INSTINCT_RULES = {
  churn: { min: 6, text: (k, it) => "`" + k.slice(5) + "` was edited " + it.count + " times. Put its behaviour under a test before changing it again, or split it." },
  "failing-command": { min: 3, need: "fails", text: (k, it) => "`" + k.slice(4) + "` failed " + it.fails + " times. Add it as a gate in .zing/harness.json or write down the fix in the rules." },
  "skipped-claim": { min: 3, text: (k, it) => "Edits were refused " + it.count + " times for a missing claim. Claim an item first: node .zing/trail.js claim <id> --by <name>." },
};
function instincts(root) {
  const j = readInstincts(root);
  return Object.entries(j.items).map(([key, it]) => {
    const r = INSTINCT_RULES[it.kind]; if (!r || it.dismissed) return null;
    const n = r.need === "fails" ? it.fails : it.count; if (n < r.min) return null;
    return { key, kind: it.kind, count: it.count, fails: it.fails, confidence: Math.min(1, Math.round((n / (r.min * 2)) * 100) / 100), promoted: !!it.promoted, suggestion: r.text(key, it) };
  }).filter(Boolean).sort((a, b) => b.confidence - a.confidence).slice(0, 8);
}
const INSTINCT_START = "<!-- zingzao-instincts:start -->", INSTINCT_END = "<!-- zingzao-instincts:end -->";
// Writes one approved line into the agent rule files. Only called from a button the person presses.
function promoteInstinct(root, key, by) {
  const found = instincts(root).find((x) => x.key === key);
  if (!found) throw new Error("That instinct is not strong enough yet, or no longer exists.");
  const line = "- " + found.suggestion;
  let wrote = [];
  for (const f of ["CLAUDE.md", "AGENTS.md", "GEMINI.md"]) {
    const p = path.join(root, f); let text; try { text = fs.readFileSync(p, "utf8"); } catch (_) { continue; }
    if (text.includes(line)) continue;
    if (text.includes(INSTINCT_START)) text = text.replace(INSTINCT_END, () => line + "\n" + INSTINCT_END);
    else text = text.replace(/\s*$/, "\n\n") + INSTINCT_START + "\n## Learned habits (ZingZao, approved by you)\n" + line + "\n" + INSTINCT_END + "\n";
    fs.writeFileSync(p, text); wrote.push(f);
  }
  withLock(root, () => { const j = readInstincts(root); if (j.items[key]) { j.items[key].promoted = true; fs.writeFileSync(instinctFile(root), JSON.stringify(j)); } });
  const e = add(root, { kind: "decision", title: "Promoted a learned habit to the rules", text: found.suggestion, by: by || "you", refs: ["file:" + (wrote[0] || "CLAUDE.md")] });
  return { wrote, entry: e.id };
}
function dismissInstinct(root, key) {
  withLock(root, () => { const j = readInstincts(root); if (j.items[key]) { j.items[key].dismissed = true; fs.writeFileSync(instinctFile(root), JSON.stringify(j)); } });
}
const OBSERVE_MATCHER = "Edit|Write|MultiEdit|Bash";
const observeHookState = (root) => { try { return JSON.stringify((JSON.parse(fs.readFileSync(path.join(root, ".claude", "settings.json"), "utf8").replace(/^﻿/, "")).hooks || {}).PostToolUse || []).includes(".zing/trail.js"); } catch (_) { return false; } };
function installObserveHook(root) {
  if (observeHookState(root)) return false;
  const file = path.join(root, ".claude", "settings.json");
  let cfg = {};
  if (fs.existsSync(file)) { try { cfg = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch (_) { throw new Error(".claude/settings.json is not valid JSON, so it was left alone."); } }
  cfg.hooks = cfg.hooks || {};
  cfg.hooks.PostToolUse = (cfg.hooks.PostToolUse || []).concat([{ matcher: OBSERVE_MATCHER, hooks: [{ type: "command", command: TRAIL_CMD + "observe" }] }]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  return true;
}

// ---- memory: a deterministic digest of older entries (importance and merging, no model) ----
function compact(root, by, keep = 40) {
  const rows = readAll(root).filter((e) => !e._bad);
  let from = 0; rows.forEach((e, i) => { if (e.kind === "note" && /^Digest of /.test(e.title)) from = i + 1; });
  const to = rows.length - keep;
  if (to - from < 20) return null;
  const slice = rows.slice(from, to);
  const keepKinds = ["decision", "bug", "review", "research", "memory"];
  const counts = Object.entries(slice.reduce((a, e) => { a[e.kind] = (a[e.kind] || 0) + 1; return a; }, {})).map(([k, v]) => v + " " + k).join(", ");
  const failed = slice.filter((e) => e.kind === "gate" && /FAILED/.test(e.title)).length;
  const lines = ["Covers " + slice[0].id + " to " + slice[slice.length - 1].id + ": " + counts + (failed ? "; " + failed + " failed gate runs" : "") + ".", "Key items:"];
  let words = lines.join(" ").split(/\s+/).length;
  for (const e of slice.filter((x) => keepKinds.includes(x.kind))) { const l = "- " + e.id + " " + e.title.slice(0, 90) + (e.verdict ? " (" + e.verdict + ")" : ""); words += l.split(/\s+/).length; if (words > 360) { lines.push("- (more: use list --kind)"); break; } lines.push(l); }
  const text = lines.join(String.fromCharCode(10));
  return add(root, { kind: "note", title: "Digest of " + slice.length + " entries (" + slice[0].id + " to " + slice[slice.length - 1].id + ")", text, by: by || "compact", refs: ["id:" + slice[0].id, "id:" + slice[slice.length - 1].id] });
}

// ---- tracking: optional OpenTelemetry export (OTLP over HTTP/JSON) so a trace tool such as a self-hosted Langfuse can show the run ----
const pendingSpans = new Set();
function telemetryConfig(root) {
  const t = (config(root) || {}).telemetry || {};
  const url = process.env.ZING_OTLP_ENDPOINT || t.otlp;
  if (!url || !/^https?:\/\/\S+$/.test(url)) return null;
  const headers = {}; String(process.env.ZING_OTLP_HEADERS || "").split(",").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) headers[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
  return { url: url.replace(/\/$/, "") + (/\/v1\/traces$/.test(url) ? "" : "/v1/traces"), headers, service: clean(t.service || "zingzao", 40) };
}
function spanFor(root, e, service) {
  const h = (s, n) => crypto.createHash("sha256").update(s).digest("hex").slice(0, n);
  const ms = Date.parse(e.ts) || Date.now(), at = String(BigInt(ms) * 1000000n);
  const attr = (k, v) => ({ key: k, value: typeof v === "number" ? { intValue: String(v) } : { stringValue: String(v) } });
  return { resourceSpans: [{ resource: { attributes: [attr("service.name", service)] }, scopeSpans: [{ scope: { name: "zingzao.trail" }, spans: [{
    traceId: h("zing:" + path.basename(root) + ":round" + rounds(root), 32), spanId: e.hash.slice(0, 16), name: e.kind + " " + e.id, kind: 1, startTimeUnixNano: at, endTimeUnixNano: at,
    attributes: [attr("gen_ai.agent.name", e.by), attr("gen_ai.operation.name", e.kind), attr("zing.trail.id", e.id), attr("zing.trail.kind", e.kind), attr("zing.trail.hash", e.hash), attr("zing.node", e.node || ""), attr("zing.title", e.title)].concat(e.verdict ? [attr("zing.verdict", e.verdict)] : []),
  }] }] }] };
}
function emitSpan(root, e) {
  const t = telemetryConfig(root); if (!t) return;
  let u; try { u = new URL(t.url); } catch (_) { return; }
  const payload = JSON.stringify(spanFor(root, e, t.service));
  const p = new Promise((resolve) => {
    const req = require(u.protocol === "https:" ? "https" : "http").request(u, { method: "POST", timeout: 2500, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), ...t.headers } }, (res) => { res.resume(); res.on("end", resolve); });
    req.on("error", resolve); req.on("timeout", () => { req.destroy(); resolve(); });
    req.end(payload);
  }).then(() => pendingSpans.delete(p));
  pendingSpans.add(p);
}
const flushTelemetry = () => Promise.all([...pendingSpans]);

// ---- the REST server and the browser board (localhost only, token needed) ----
function boardPage(nonce) {
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>ZingZao board</title><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-' + nonce + '\'; style-src \'nonce-' + nonce + '\'; connect-src \'self\'">' +
    '<style nonce="' + nonce + '">body{font:14px system-ui,sans-serif;margin:0;padding:16px;background:#1e1e1e;color:#ddd}h1{font-size:18px}h2{font-size:14px;margin:18px 0 6px;color:#9cdcfe}.card{border:1px solid #444;border-radius:6px;padding:8px 10px;margin:6px 0}.ok{border-color:#3fb950}.bad{border-color:#f85149}small{color:#999;display:block}code{color:#ce9178}button{margin-left:8px}input{background:#252526;color:#ddd;border:1px solid #555;padding:3px 6px}pre{white-space:pre-wrap;color:#bbb}</style></head><body><h1>ZingZao board</h1><div id="r">Loading…</div>' +
    '<script nonce="' + nonce + '">' +
    'const tok=new URLSearchParams(location.hash.slice(1)).get("t")||"";' +
    'const api=(p,o)=>fetch(p,Object.assign({headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"}},o||{})).then(r=>r.json().then(j=>{if(!r.ok)throw new Error((j.error||r.status)+(j.details?": "+j.details.join("; "):""));return j}));' +
    'const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};' +
    'async function draw(){const r=document.getElementById("r");r.textContent="";let s;try{s=await api("/api/state")}catch(e){r.textContent="Could not load: "+e.message+". Open this page from the hub button so the token is in the address.";return}' +
    'const h=(t)=>r.append(el("h2",0,t));const card=(t,sub,c)=>{const d=el("div","card "+(c||""));d.append(el("b",0,t));if(sub)d.append(el("small",0,sub));r.append(d);return d};' +
    'card("Trail: "+(s.verify.ok?"verified, "+s.verify.count+" entries":"BROKEN"),s.loop.goal||"",s.verify.ok?"ok":"bad");' +
    'h("Plan: "+s.plan.passed+" of "+s.plan.total+" pass");s.plan.items.forEach(i=>{const d=card((i.passes?"✓ ":"○ ")+i.id+"  "+i.title,(i.holder?"held by "+i.holder+" · ":"")+(i.passes?"all proof present":i.why.join("; ")),i.passes?"ok":"");d.append(el("small",0,"accept: "+i.contract.acceptance.join(" | ")+(i.contract.files?" · files: "+i.contract.files.join(", "):"")))});' +
    'if(s.plan.next)card("Next up: "+s.plan.next.id+"  "+s.plan.next.title);' +
    'h("Questions for you ("+s.questions.length+")");s.questions.forEach(q=>{const d=card(q.id+"  "+q.title,q.text+" Asked by "+q.by,"bad");const i=el("input");i.placeholder="your answer";const b=el("button",0,"Answer");b.onclick=async()=>{try{await api("/api/answer",{method:"POST",body:JSON.stringify({id:q.id,text:i.value,by:"you"})});draw()}catch(e){alert(e.message)}};d.append(i,b)});' +
    'h("Claims ("+s.claims.length+")");s.claims.forEach(c=>{const d=card(c.id+"  "+c.by+" has "+c.target,c.role);const b=el("button",0,"Release");b.onclick=async()=>{await api("/api/release",{method:"POST",body:JSON.stringify({id:c.id})});draw()};d.append(b)});' +
    'h("Open work");s.work.followups.forEach(f=>card(f.id+"  "+f.title,(f.due?"due "+f.due+(f.overdue?" OVERDUE":""):"no due date"),f.overdue?"bad":""));s.work.bugs.forEach(b=>card(b.id+"  "+b.title,"open bug","bad"));' +
    'h("Habits seen (instincts)");s.instincts.forEach(i=>card(i.suggestion,"confidence "+i.confidence+" · "+i.kind));if(!s.instincts.length)r.append(el("small",0,"None strong enough yet."));' +
    'h("Latest entries");const l=await api("/api/entries?limit=25");l.forEach(e=>card(e.id+"  "+e.title,e.ts.slice(0,16).replace("T"," ")+" · "+e.by));' +
    'h("Agent brief (what agents read first)");r.append(el("pre",0,s.brief))}' +
    'draw();setInterval(draw,15000)</script></body></html>';
}

function serve(root, opts = {}) {
  const http = require("http");
  const token = opts.token || crypto.randomBytes(18).toString("hex");
  const hostOk = (h) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(String(h || ""));
  const out = (res, code, body, type, extra) => { res.writeHead(code, { "Content-Type": type || "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(extra || {}) }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
  const authed = (req) => { const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || "")); if (!m) return false; const a = Buffer.from(m[1]), b = Buffer.from(token); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const readBody = (req) => new Promise((resolve, reject) => { let n = 0; const parts = []; req.on("data", (c) => { n += c.length; if (n > 65536) { reject(new Error("The request is too large.")); req.destroy(); } else parts.push(c); }); req.on("end", () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch (_) { reject(new Error("The request body is not JSON.")); } }); });
  const need = (name, body) => { const errs = validate(name, body); if (errs.length) { const e = new Error("invalid"); e.details = errs; e.status = 400; throw e; } return body; };
  const server = http.createServer(async (req, res) => {
    try {
      if (!hostOk(req.headers.host)) return out(res, 403, { error: "bad host" });
      const u = new URL(req.url, "http://localhost"), p = u.pathname, m = req.method;
      if (m === "GET" && p === "/") { const nonce = crypto.randomBytes(12).toString("hex"); return out(res, 200, boardPage(nonce), "text/html; charset=utf-8"); }
      if (!p.startsWith("/api/")) return out(res, 404, { error: "not found" });
      if (!authed(req)) return out(res, 401, { error: "A token is needed (Authorization: Bearer <token>)." });
      if (m === "GET" && p === "/api/health") return out(res, 200, { ok: true });
      if (m === "GET" && p === "/api/state") { const v = verify(root); return out(res, 200, { brief: activeText(root), loop: loopConfig(root), plan: plan(root), claims: claims(root), questions: questions(root), work: work(root), instincts: instincts(root), verify: { ok: v.ok, count: v.count, head: v.head } }); }
      if (m === "GET" && p === "/api/entries") return out(res, 200, list(root, { kind: u.searchParams.get("kind") || undefined, q: u.searchParams.get("q") || undefined, node: u.searchParams.get("node") || undefined, ref: u.searchParams.get("ref") || undefined, since: u.searchParams.get("since") || undefined, status: u.searchParams.get("status") || undefined, limit: Math.min(200, Number(u.searchParams.get("limit")) || 20) }));
      let g = /^\/api\/entries\/([A-Z]+-\d{4,})$/.exec(p);
      if (m === "GET" && g) { const e = get(root, g[1]); return e ? out(res, 200, e) : out(res, 404, { error: "not found" }); }
      if (m === "GET" && p === "/api/contracts") return out(res, 200, exportSchemas());
      if (m === "GET" && p === "/api/contracts/pydantic") return out(res, 200, pydanticSource(), "text/x-python; charset=utf-8");
      if (m === "POST") {
        const b = await readBody(req);
        if (p === "/api/entries") { need("AddInput", b); return out(res, 201, add(root, { ...b, by: b.by || "api" })); }
        if (p === "/api/plan") { need("PlanItem", b); return out(res, 201, addPlanItem(root, b)); }
        if (p === "/api/claim") { need("ClaimInput", b); return out(res, 201, claim(root, b.id, b.by, b.role)); }
        if (p === "/api/release") { need("ReleaseInput", b); return out(res, 201, release(root, b.id, b.by || "", b.note)); }
        if (p === "/api/answer") { need("AnswerInput", b); return out(res, 201, answer(root, b.id, b.text, b.by || "you")); }
        if (p === "/api/status") { need("StatusInput", b); return out(res, 201, setStatus(root, b.id, b.state, b.note, b.by || "api")); }
      }
      return out(res, 404, { error: "not found" });
    } catch (e) { out(res, e.status || (/already claimed|different agent/.test(e.message) ? 409 : 400), { error: e.message, ...(e.details ? { details: e.details } : {}) }); }
  });
  return new Promise((resolve, reject) => { server.on("error", reject); server.listen(opts.port || 0, "127.0.0.1", () => { const port = server.address().port; resolve({ url: "http://127.0.0.1:" + port + "/", port, token, close: () => new Promise((r) => server.close(r)) }); }); });
}

// Command line, used by agents from inside a project folder.
async function cli(argv) {
  const base = path.basename(__dirname) === ".zing" ? path.dirname(__dirname) : process.cwd();
  let root = base; // inside an agent workspace, .zing/link.json points back to the folder that owns the trail
  try { const l = JSON.parse(fs.readFileSync(path.join(base, ".zing", "link.json"), "utf8")); if (l && typeof l.root === "string" && fs.existsSync(path.join(l.root, ".zing", "trail", "trail.jsonl"))) root = l.root; } catch (_) {}
  const FLAGS = { refs: "showRefs", "allow-long": "allowLong", "no-review": "noReview" };
  const LISTS = { ref: "refs", source: "sources", accept: "accept", files: "files", in: "inputs", out: "outputs" };
  const [cmd, ...rest] = argv, opt = { refs: [] }, pos = [], NL = String.fromCharCode(10);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith("--")) { pos.push(a); continue; }
    const k = a.slice(2);
    if (FLAGS[k]) { opt[FLAGS[k]] = true; continue; }
    if (i + 1 >= rest.length) continue;
    const v = rest[++i];
    if (LISTS[k]) (opt[LISTS[k]] = opt[LISTS[k]] || []).push(v); else opt[k] = v;
  }
  const show = (e) => console.log(e.id + " | " + e.ts.slice(0, 16).replace("T", " ") + " | " + e.by + " | " + e.title + (opt.showRefs && (e.refs || []).length ? " | refs: " + e.refs.join(", ") : ""));
  if (cmd === "add") { const e = add(root, { kind: pos[0], title: pos[1], text: opt.text, by: opt.by, node: opt.node, refs: opt.refs, cwd: base, sources: opt.sources, verdict: opt.verdict, confidence: opt.confidence, from: opt.from, due: opt.due, tokens: opt.tokens, allowLong: opt.allowLong }); return console.log("logged " + e.id); }
  if (cmd === "list") return list(root, { kind: opt.kind, q: opt.q, node: opt.node, ref: opt.ref, since: opt.since, status: opt.status, limit: Number(opt.limit) || 20 }).forEach(show);
  if (cmd === "show") { const e = get(root, pos[0]); return console.log(e ? JSON.stringify(e, null, 2) : "not found"); }
  if (cmd === "status") { const e = setStatus(root, pos[0], pos[1], opt.note, opt.by); return console.log("logged " + e.id); }
  if (cmd === "verify") { const v = verify(root); console.log(v.ok ? "OK: " + v.count + " entries, head " + v.head.slice(0, 16) + (v.dangling.length ? "; dangling refs: " + v.dangling.join(", ") : "") + (v.uncited.length ? "; uncited research: " + v.uncited.join(", ") : "") + (v.activeOver ? "; ACTIVE.md is about " + v.activeTokens + " tokens (cap 700)" : "") : "BROKEN at line " + v.problem.line + ": " + v.problem.why); process.exitCode = v.ok ? 0 : 1; return; }
  if (cmd === "brief") return console.log(activeText(root, opt.node));
  if (cmd === "work") { const w = work(root); return console.log(["Spec coverage: " + w.coverage.done + "/" + w.coverage.total + " implemented", ...w.followups.map((f) => "follow-up " + f.id + (f.due ? " due " + f.due : "") + (f.overdue ? " OVERDUE" : "") + ": " + f.title), ...w.bugs.map((b) => "open bug " + b.id + ": " + b.title)].join(NL)); }
  if (cmd === "cost") { const c = cost(root); return console.log(["Logged tokens: " + c.logged + " across " + c.withTokens + " of " + c.entries + " entries", "This round: " + c.round + (c.budget ? " of " + c.budget + " (" + c.state + ")" : " (no budget set)"), "Session-start cost: ACTIVE.md about " + c.activeTokens + " tokens, rules block about " + c.rulesTokens, c.note].join(NL)); }
  if (cmd === "skills") { skillUsage(root, require("os").homedir()).filter((x) => x.uses || x.flag === "idle over 30 days").forEach((x) => console.log(x.name + ": " + x.uses + " uses" + (x.flag ? " (" + x.flag + ")" : ""))); const s = skillSummary(root, require("os").homedir()); return console.log(s.never + " installed skills never referenced"); }
  if (cmd === "check") { const r = check(root, require("os").homedir()); console.log(r.problems.length ? r.problems.join(NL) : "all clear"); process.exitCode = r.ok ? 0 : 1; return; }
  if (cmd === "checkpoint") { const e = checkpoint(root, pos[0] || "manual", opt.by); return console.log(e ? "logged " + e.id : "nothing new"); }
  if (cmd === "repeats") { const r = repeats(root); return console.log(r.length ? r.map((x) => x.what + " x" + x.count + " (" + x.ids.join(", ") + ")").join(NL) : "no repeats"); }
  if (cmd === "stage") { const e = setStage(root, pos[0], opt.by); return console.log("logged " + e.id); }
  if (cmd === "commitlog") { const e = logCommit(root, opt.by); if (e) console.log("logged " + e.id); return; }
  if (cmd === "prepush") { const r = await prePush(root, opt.by, undefined, base); r.results.forEach((x) => console.log((x.ok ? "ok    " : "FAIL  ") + x.title + " (" + x.entry + ")")); if (!r.ok) console.error("Push blocked by a failing gate. Fix it, or skip once with ZING_SKIP_PUSHGATE=1 git push."); process.exitCode = r.ok ? 0 : 1; return; }
  if (cmd === "guard") {
    // Claude Code runs this before an edit and passes the tool call as JSON on stdin. Exit 2 refuses the edit and shows the reason to the agent.
    let input = {}; try { input = JSON.parse(fs.readFileSync(0, "utf8")); } catch (_) {}
    let d = { allow: true }; try { d = guard(root, base, input); } catch (_) {}
    if (!d.allow) { console.error("ZingZao: edit refused. " + d.why); process.exitCode = 2; }
    return;
  }
  if (cmd === "plan") {
    if (pos[0] === "add") {
      const contract = { acceptance: opt.accept || [] }; if (opt.inputs) contract.inputs = opt.inputs; if (opt.outputs) contract.outputs = opt.outputs; if (opt.gate) contract.gate = opt.gate; if (opt.files) contract.files = opt.files; if (opt.noReview) contract.review = false;
      const e = addPlanItem(root, { title: pos[1], text: opt.text, by: opt.by, contract }); return console.log("logged " + e.id);
    }
    const pl = plan(root);
    if (pos[0] === "next") return console.log(pl.next ? pl.next.id + "  " + pl.next.title + "  accept: " + pl.next.contract.acceptance.join(" | ") + (pl.next.contract.files ? "  files: " + pl.next.contract.files.join(", ") : "") : "nothing left to start");
    return console.log(pl.total ? ["Plan: " + pl.passed + " of " + pl.total + " items pass"].concat(pl.items.map((x) => (x.passes ? "pass " : "open ") + x.id + " " + x.title + (x.holder ? " [held by " + x.holder + "]" : "") + (x.passes ? "" : " - " + x.why.join("; ")))).join(NL) : "no plan items yet. Add one: plan add \"title\" --accept \"what proves it\" [--gate id] [--files glob]");
  }
  if (cmd === "observe") { let input = {}; try { input = JSON.parse(fs.readFileSync(0, "utf8")); } catch (_) {} try { observe(root, base, input); } catch (_) {} return; }
  if (cmd === "instincts") { const l = instincts(root); return console.log(l.length ? l.map((x) => x.key + "  confidence " + x.confidence + (x.promoted ? " (in the rules)" : "") + "  " + x.suggestion).join(NL) : "no habits strong enough yet"); }
  if (cmd === "compact") { const e = compact(root, opt.by, Number(opt.keep) || 40); return console.log(e ? "logged " + e.id : "nothing worth compacting yet"); }
  if (cmd === "contracts") { const r = writeContracts(root); return console.log("wrote " + r.files.join(", ") + " to " + r.dir); }
  if (cmd === "serve") { const r = await serve(root, { port: Number(opt.port) || 0 }); console.log("ZingZao board and REST API: " + r.url + "#t=" + r.token + NL + "Token (Authorization: Bearer): " + r.token + NL + "Local only. Stop with Ctrl+C."); return new Promise(() => {}); }
  if (cmd === "merge") { const r = await worktreeMerge(root, pos[0], opt.by); return console.log("merged " + r.branch + " at " + r.sha + " (" + r.entry + ")"); }
  if (cmd === "claim") { const e = claim(root, pos[0], opt.by, opt.role); return console.log("logged " + e.id + ": " + e.title); }
  if (cmd === "release") { const e = release(root, pos[0], opt.by, opt.note); return console.log("logged " + e.id); }
  if (cmd === "claims") { const c = claims(root); return console.log(c.length ? c.map((x) => x.id + " " + x.by + " has " + x.target + " (" + x.role + ")").join(NL) : "no open claims"); }
  if (cmd === "answer") { const e = answer(root, pos[0], pos[1], opt.by); return console.log("logged " + e.id); }
  if (cmd === "gate") { const r = await runGate(root, pos[0], opt.by, undefined, base); console.log(r.entry.title); process.exitCode = r.ok ? 0 : 1; return; }
  console.log(["usage: node .zing/trail.js <command>",
    "  add <kind> \"title\" [--text t] [--ref ID|mem:|file:|commit:|chat:|skill:|url:]... [--by name] [--node n] [--from ID] [--due YYYY-MM-DD] [--tokens N] [--source URL]... [--confidence c] [--verdict pass|fail] [--allow-long]",
    "  list [--kind k] [--q word] [--ref r] [--since YYYY-MM-DD] [--status open|done] [--node n] [--limit n] [--refs]   show ID   status <ID> <state> [--note t]",
    "  claim <ID> --by name [--role build|review]   release <ID> --by name   claims   answer <QST id> \"text\"",
    "  guard (Claude Code PreToolUse hook; reads JSON on stdin)   merge <workspace name>",
    "  plan [add \"title\" --accept t... [--gate id] [--files glob]... [--in t] [--out t] [--no-review] | next]   instincts   compact [--keep n]   contracts   serve [--port n]",
    "  brief [--node id]   work   cost   skills   check   checkpoint <why>   verify   repeats   stage <" + STAGES.join("|") + ">   gate <id>",
    "kinds: " + Object.keys(KINDS).join(", ")].join(NL));
}

module.exports = { installCommitLog, commitLogState, logCommit, treeState, states, refreshCopy, SCRIPT_VERSION, CONTRACTS, validate, exportSchemas, pydanticSource, writeContracts, plan, addPlanItem, observe, instincts, promoteInstinct, dismissInstinct, installObserveHook, observeHookState, compact, emitSpan, flushTelemetry, telemetryConfig, serve, globRe, agentPrompt, guard, setEnforce, enforcing, installGuardHook, guardHookState, worktreeMerge, claims, claim, release, questions, answer, worktreeAdd, worktreeList, worktreeRemove, pushGateState, installPushGate, prePush, files, timeline, work, cost, activeText, skillUsage, skillSummary, check, checkpoint, setStatus, loopConfig, repeats, knowledge, installHooks, audit, brief, rounds, KINDS, STAGES, add, list, get, verify, render, setup, config, runGate, setStage, snapshot, detectGates };

if (require.main === module) cli(process.argv.slice(2)).then(() => flushTelemetry()).catch((e) => { console.error("trail: " + e.message); process.exitCode = 1; });
