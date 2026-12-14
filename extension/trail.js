// The harness trail: one append-only, hash-chained log of bugs, research, ideas, implementation,
// memory references, decisions, gate results and loop steps for a project folder.
// Source of truth: <project>/.zing/trail/trail.jsonl. Readable copies: TRAIL.md and one .md per kind.
// Plain Node, no dependencies, so a copy of this file at <project>/.zing/trail.js lets any agent use it:
//   node .zing/trail.js add bug "Title" --text "details" --ref IMP-0002 --by claude
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const KINDS = { bug: "BUG", research: "RES", idea: "IDEA", impl: "IMP", memory: "MEM", decision: "DEC", gate: "GATE", review: "REV", knowledge: "KNOW", spec: "SPC", followup: "FUP", lookup: "LKP", session: "SES", status: "STA", run: "RUN", loop: "LOOP", note: "NOTE" };
const KIND_NAMES = { bug: "Bugs", research: "Research", idea: "Brainstorm ideas", impl: "Implementation", memory: "Memory and chats referred", decision: "Decisions", gate: "Gate results", review: "Independent reviews", knowledge: "Project knowledge updates", spec: "Spec parts", followup: "Follow-ups", lookup: "Code lookups", session: "Session checkpoints", status: "Status changes", run: "Scheduled checks", loop: "Loop steps", note: "Notes" };
const OPEN_KINDS = ["bug", "followup", "spec"];
const DONE_STATES = ["done", "fixed", "closed", "wontfix", "implemented", "resolved"];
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
  const end = Date.now() + 3000;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (_) {
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10000) fs.rmdirSync(lock); } catch (_) {}
      if (Date.now() > end) throw new Error("The trail is busy; try again in a moment.");
      const t = Date.now() + 25; while (Date.now() < t) {}
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch (_) {} }
}

function add(root, input) {
  const kind = KINDS[input.kind] ? input.kind : null;
  if (!kind) throw new Error("kind must be one of: " + Object.keys(KINDS).join(", "));
  const title = clean(input.title, 140).replace(/\n/g, " ").trim();
  if (!title) throw new Error("A title is needed.");
  const text = clean(input.text, input.allowLong ? 20000 : 4000).trim();
  if (!input.allowLong && text.split(/\s+/).filter(Boolean).length > MAX_WORDS) throw new Error("The text is over " + MAX_WORDS + " words. Log the outcome, put the detail in a file and reference it with --ref file:<path> (or pass --allow-long).");
  fs.mkdirSync(dirs(root).trail, { recursive: true });
  return withLock(root, () => {
    const all = readAll(root).filter((e) => !e._bad);
    const exists = (id) => all.some((e) => e.id === id);
    const seq = all.filter((e) => e.kind === kind).length + 1;
    const entry = {
      id: KINDS[kind] + "-" + String(seq).padStart(4, "0"),
      ts: stamp(),
      kind, title, text,
      by: clean(input.by || "unknown", 30).replace(/\s+/g, "-"),
      node: clean(input.node, 20),
      rev: gitRev(root),
      sources: urls(input.sources),
      refs: (Array.isArray(input.refs) ? input.refs : []).slice(0, 10).map((r) => clean(r, 120).trim()).filter(Boolean),
      prev: all.length ? all[all.length - 1].hash : GENESIS,
    };
    if (input.stage && STAGES.includes(input.stage)) entry.stage = input.stage;
    if (["pass", "fail"].includes(input.verdict)) entry.verdict = input.verdict;
    if (["high", "medium", "low"].includes(input.confidence)) entry.confidence = input.confidence;
    if (input.from) { if (!exists(input.from)) throw new Error("from must be an existing trail ID, not " + clean(input.from, 40)); entry.from = input.from; }
    if (kind === "followup" && !entry.from) throw new Error("A follow-up needs from=<trail id> (--from) so it is never orphaned.");
    if (input.due) { if (!/^\d{4}-\d\d-\d\d$/.test(input.due) || isNaN(Date.parse(input.due))) throw new Error("due must be YYYY-MM-DD."); entry.due = input.due; }
    if (input.tokens !== undefined && input.tokens !== null && input.tokens !== "") { const t = Number(input.tokens); if (!Number.isInteger(t) || t < 0) throw new Error("tokens must be a whole number (and only pass it when you know the real count)."); entry.tokens = t; }
    if (input.updates) { if (!exists(input.updates)) throw new Error("No entry " + clean(input.updates, 40) + " to update."); entry.updates = input.updates; }
    if (input.state && /^[a-z]{3,12}$/.test(input.state)) entry.state = input.state;
    entry.hash = hashOf(entry);
    fs.appendFileSync(dirs(root).log, JSON.stringify(entry) + "\n");
    try { render(root); } catch (_) {}
    return entry;
  });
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
    "- Log outcomes, not transcripts (title 140 chars, text 400 words): `node .zing/trail.js add <kind> \"title\" --text \"...\" --ref <ID|mem:|file:|commit:|chat:|skill:> --by <you>`. Kinds: bug research idea impl memory decision spec followup lookup review knowledge note.",
    "- Spec part = `spec`, its work = `impl` with `--ref <SPC id>`. `followup` needs `--from <id>` (+ `--due YYYY-MM-DD`). Close with `status <id> done --note \"evidence\"`. Research needs `--source <url>`.",
    "- Prove by command: `gate <id>`, then an independent `review --verdict pass|fail`. Loop `stage plan|build|verify|log|learn` has a round cap; at the cap log a `decision` and ask. Same failure twice: make it a test or rule.",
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
  if (!readAll(root).length) add(root, { kind: "note", title: "Harness set up for this folder", text: "Trail, gates and agent rules created.", by: "zingzao" });
  else render(root);
  return done;
}

// A gate must run in a clean environment: inside node --test the runner would otherwise make a child "node --test" pass without running anything.
const cleanEnv = () => { const e = { ...process.env }; delete e.NODE_TEST_CONTEXT; return e; };
const defaultRun = (command, cwd, ms) => new Promise((resolve) => {
  require("child_process").exec(command, { cwd, timeout: ms, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: cleanEnv() }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out: String(stdout || "") + String(stderr || "") }));
});

// Runs one gate from harness.json (never a command passed in by a caller) and logs the result.
async function runGate(root, id, by, run = defaultRun) {
  const gate = ((config(root) || {}).gates || []).find((g) => g.id === id);
  if (!gate || typeof gate.command !== "string") throw new Error("No gate named " + id + " in .zing/harness.json.");
  const r = await run(gate.command, root, 180000);
  const tail = r.out.trim().split("\n").slice(-12).join("\n").slice(-900);
  const entry = add(root, { kind: "gate", node: "verify", by, title: (gate.name || gate.id) + ": " + (r.code === 0 ? "passed" : "FAILED (exit " + r.code + ")"), text: "Command: " + gate.command + (tail ? "\n\n" + tail : "") });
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
    repeats: repeats(root), knowledge: knowledge(root), hooks: hookState(root), audit: audit(root, home),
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

// Command line, used by agents from inside a project folder.
async function cli(argv) {
  const root = path.basename(__dirname) === ".zing" ? path.dirname(__dirname) : process.cwd();
  const FLAGS = { refs: "showRefs", "allow-long": "allowLong" };
  const [cmd, ...rest] = argv, opt = { refs: [] }, pos = [], NL = String.fromCharCode(10);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith("--")) { pos.push(a); continue; }
    const k = a.slice(2);
    if (FLAGS[k]) { opt[FLAGS[k]] = true; continue; }
    if (i + 1 >= rest.length) continue;
    const v = rest[++i];
    if (k === "ref") opt.refs.push(v); else if (k === "source") (opt.sources = opt.sources || []).push(v); else opt[k] = v;
  }
  const show = (e) => console.log(e.id + " | " + e.ts.slice(0, 16).replace("T", " ") + " | " + e.by + " | " + e.title + (opt.showRefs && (e.refs || []).length ? " | refs: " + e.refs.join(", ") : ""));
  if (cmd === "add") { const e = add(root, { kind: pos[0], title: pos[1], text: opt.text, by: opt.by, node: opt.node, refs: opt.refs, sources: opt.sources, verdict: opt.verdict, confidence: opt.confidence, from: opt.from, due: opt.due, tokens: opt.tokens, allowLong: opt.allowLong }); return console.log("logged " + e.id); }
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
  if (cmd === "gate") { const r = await runGate(root, pos[0], opt.by); console.log(r.entry.title); process.exitCode = r.ok ? 0 : 1; return; }
  console.log(["usage: node .zing/trail.js <command>",
    "  add <kind> \"title\" [--text t] [--ref ID|mem:|file:|commit:|chat:|skill:|url:]... [--by name] [--node n] [--from ID] [--due YYYY-MM-DD] [--tokens N] [--source URL]... [--confidence c] [--verdict pass|fail] [--allow-long]",
    "  list [--kind k] [--q word] [--ref r] [--since YYYY-MM-DD] [--status open|done] [--node n] [--limit n] [--refs]   show ID   status <ID> <state> [--note t]",
    "  brief [--node id]   work   cost   skills   check   checkpoint <why>   verify   repeats   stage <" + STAGES.join("|") + ">   gate <id>",
    "kinds: " + Object.keys(KINDS).join(", ")].join(NL));
}

module.exports = { files, timeline, work, cost, activeText, skillUsage, skillSummary, check, checkpoint, setStatus, loopConfig, repeats, knowledge, installHooks, audit, brief, rounds, KINDS, STAGES, add, list, get, verify, render, setup, config, runGate, setStage, snapshot, detectGates };

if (require.main === module) cli(process.argv.slice(2)).catch((e) => { console.error("trail: " + e.message); process.exitCode = 1; });
