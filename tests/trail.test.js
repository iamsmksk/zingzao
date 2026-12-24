const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const trail = require("../extension/trail");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "trail-"));

test("entries get ids, timestamps and a hash chain that verifies", () => {
  const r = tmp();
  const a = trail.add(r, { kind: "bug", title: "Crash on empty list", by: "claude" });
  const b = trail.add(r, { kind: "bug", title: "Fixed", refs: [a.id], by: "claude" });
  const c = trail.add(r, { kind: "research", title: "Read the docs" });
  assert.deepStrictEqual([a.id, b.id, c.id], ["BUG-0001", "BUG-0002", "RES-0001"]);
  assert.strictEqual(b.prev, a.hash);
  assert.match(a.ts, /^\d{4}-\d\d-\d\dT/);
  const v = trail.verify(r);
  assert.ok(v.ok); assert.strictEqual(v.count, 3); assert.deepStrictEqual(v.dangling, []);
});

test("editing, deleting or reordering a past entry is detected", () => {
  const r = tmp();
  ["one", "two", "three"].forEach((t) => trail.add(r, { kind: "note", title: t }));
  const file = path.join(r, ".zing", "trail", "trail.jsonl");
  const lines = fs.readFileSync(file, "utf8").trim().split("\n");
  fs.writeFileSync(file, lines.join("\n").replace("two", "TWO") + "\n");
  assert.ok(!trail.verify(r).ok);
  fs.writeFileSync(file, [lines[0], lines[2]].join("\n") + "\n");
  const v = trail.verify(r);
  assert.ok(!v.ok); assert.strictEqual(v.problem.line, 2);
  fs.writeFileSync(file, lines.join("\n") + "\nnot json\n");
  assert.ok(!trail.verify(r).ok);
});

test("a reference to an entry that does not exist is reported, other references are free text", () => {
  const r = tmp();
  trail.add(r, { kind: "memory", title: "Used earlier chat", refs: ["BUG-0099", "mem#123", "chat:claude:abc"] });
  assert.deepStrictEqual(trail.verify(r).dangling, ["MEM-0001 -> BUG-0099"]);
});

test("list filters by kind and word, newest first, and bad input is refused", () => {
  const r = tmp();
  trail.add(r, { kind: "bug", title: "alpha problem" });
  trail.add(r, { kind: "idea", title: "alpha idea" });
  trail.add(r, { kind: "bug", title: "beta problem" });
  assert.deepStrictEqual(trail.list(r, { kind: "bug" }).map((e) => e.id), ["BUG-0002", "BUG-0001"]);
  assert.deepStrictEqual(trail.list(r, { q: "ALPHA" }).map((e) => e.id), ["IDEA-0001", "BUG-0001"]);
  assert.throws(() => trail.add(r, { kind: "nope", title: "x" }), /kind must be/);
  assert.throws(() => trail.add(r, { kind: "bug", title: "  " }), /title/);
});

test("markdown copies are written: TRAIL.md index and one file per kind", () => {
  const r = tmp();
  trail.add(r, { kind: "idea", title: "Show a graph", text: "nodes and arrows" });
  const idx = fs.readFileSync(path.join(r, ".zing", "TRAIL.md"), "utf8");
  assert.match(idx, /chain verified, 1 entries/);
  assert.match(idx, /IDEA-0001/);
  assert.match(fs.readFileSync(path.join(r, ".zing", "trail", "idea.md"), "utf8"), /nodes and arrows/);
});

test("setup creates config, script copy and agent rules once, and is safe to repeat", () => {
  const r = tmp();
  fs.writeFileSync(path.join(r, "CLAUDE.md"), "# Mine\n");
  fs.mkdirSync(path.join(r, "tests"));
  fs.writeFileSync(path.join(r, "tests", "a.test.js"), "");
  const first = trail.setup(r);
  assert.ok(first.includes("harness.json") && first.includes("trail.js"));
  assert.deepStrictEqual(trail.config(r).gates.map((g) => g.id), ["tests"]);
  const claude = fs.readFileSync(path.join(r, "CLAUDE.md"), "utf8");
  assert.ok(claude.startsWith("# Mine") && claude.includes("trail.js add"));
  assert.ok(fs.existsSync(path.join(r, "AGENTS.md")) && fs.existsSync(path.join(r, "GEMINI.md")));
  assert.deepStrictEqual(trail.setup(r), []);
  assert.strictEqual(fs.readFileSync(path.join(r, "CLAUDE.md"), "utf8"), claude);
  assert.strictEqual(trail.list(r, { kind: "note" }).length, 1);
});

test("a gate runs only the command written in harness.json and logs pass or fail", async () => {
  const r = tmp(); trail.setup(r);
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify({ gates: [{ id: "t", name: "Tests", command: "echo hi" }] }));
  const seen = [];
  const ok = await trail.runGate(r, "t", "hub", async (cmd) => { seen.push(cmd); return { code: 0, out: "all good" }; });
  const bad = await trail.runGate(r, "t", "hub", async () => ({ code: 2, out: "boom" }));
  assert.deepStrictEqual(seen, ["echo hi"]);
  assert.ok(ok.ok && !bad.ok);
  assert.match(bad.entry.title, /FAILED \(exit 2\)/);
  await assert.rejects(trail.runGate(r, "rm -rf", "hub"), /No gate named/);
  assert.ok(trail.verify(r).ok);
});

test("loop stage and round count come from the trail", () => {
  const r = tmp(); trail.setup(r);
  ["plan", "build", "verify", "plan"].forEach((s) => trail.setStage(r, s, "you"));
  const s = trail.snapshot(r);
  assert.strictEqual(s.stage, "plan"); assert.strictEqual(s.rounds, 2);
  assert.throws(() => trail.setStage(r, "fly", "you"), /stage must be/);
  assert.deepStrictEqual(trail.snapshot(tmp()).enabled, false);
});

test("the copied script works from the command line for an agent", () => {
  const r = tmp(); trail.setup(r);
  const run = (...a) => execFileSync(process.execPath, [path.join(r, ".zing", "trail.js"), ...a], { cwd: r, encoding: "utf8" });
  assert.match(run("add", "bug", "Off by one", "--text", "in loop", "--by", "codex"), /logged BUG-0001/);
  assert.match(run("list", "--q", "off"), /BUG-0001 \|.*\| codex \| Off by one/);
  assert.match(run("show", "bug-0001"), /"in loop"/);
  assert.match(run("verify"), /^OK: 2 entries/);
});

test("research needs sources: uncited research is reported, sources are validated and searchable", () => {
  const r = tmp();
  trail.add(r, { kind: "research", title: "No link", confidence: "high" });
  const ok = trail.add(r, { kind: "research", title: "With link", sources: ["https://example.com/a", "javascript:alert(1)", "not a url"], confidence: "bogus" });
  assert.deepStrictEqual(ok.sources, ["https://example.com/a"]);
  assert.strictEqual(ok.confidence, undefined);
  assert.deepStrictEqual(trail.verify(r).uncited, ["RES-0001"]);
  assert.strictEqual(trail.list(r, { q: "example.com" }).length, 1);
});

test("reviews carry a verdict and every entry records the git revision when there is one", () => {
  const r = tmp();
  execFileSync("git", ["init", "-q"], { cwd: r });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"], { cwd: r });
  const e = trail.add(r, { kind: "review", title: "Requirement 1: ok", verdict: "pass" });
  assert.strictEqual(e.verdict, "pass");
  assert.match(e.rev, /^[0-9a-f]{7,12}$/);
  assert.strictEqual(trail.add(tmp(), { kind: "note", title: "no git here" }).rev, "");
});

test("the round cap refuses another round and a logged decision plus a higher cap lets it continue", () => {
  const r = tmp(); trail.setup(r);
  const cfg = trail.config(r); cfg.loop.maxRounds = 2;
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  trail.setStage(r, "plan", "a"); trail.setStage(r, "build", "a"); trail.setStage(r, "plan", "a");
  assert.throws(() => trail.setStage(r, "build", "a") && trail.setStage(r, "plan", "a"), /Round cap reached \(2 rounds\)/);
  cfg.loop.maxRounds = 3; fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  assert.ok(trail.setStage(r, "plan", "a"));
});

test("repeats finds the same bug or failing gate twice, but not a bug and its fix", () => {
  const r = tmp(); trail.setup(r);
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify({ gates: [{ id: "t", name: "Tests", command: "x" }] }));
  const b = trail.add(r, { kind: "bug", title: "Crash on empty list" });
  trail.add(r, { kind: "bug", title: "Fixed: crash on empty list", refs: [b.id] });
  assert.deepStrictEqual(trail.repeats(r), []);
  trail.add(r, { kind: "bug", title: "crash on empty list!" });
  return trail.runGate(r, "t", "x", async () => ({ code: 1, out: "" })).then(() => trail.runGate(r, "t", "x", async () => ({ code: 1, out: "" }))).then(() => {
    const w = trail.repeats(r).map((x) => x.what + " x" + x.count).sort();
    assert.deepStrictEqual(w, ["Bug: crash on empty list x2", "Failing gate: Tests x2"]);
  });
});

test("the Claude Code hook is merged once, keeps other settings and refuses broken settings", () => {
  const r = tmp(); trail.setup(r);
  fs.mkdirSync(path.join(r, ".claude"));
  const f = path.join(r, ".claude", "settings.json");
  fs.writeFileSync(f, JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo hi" }] }] } }));
  assert.strictEqual(trail.installHooks(r), true);
  assert.strictEqual(trail.installHooks(r), false);
  const cfg = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.deepStrictEqual(cfg.permissions.allow, ["Bash(ls)"]);
  assert.strictEqual(cfg.hooks.SessionStart.length, 2);
  fs.writeFileSync(f, "{ nope");
  const r2 = tmp(); fs.mkdirSync(path.join(r2, ".claude")); fs.writeFileSync(path.join(r2, ".claude", "settings.json"), "{ nope");
  assert.throws(() => trail.installHooks(r2), /not valid JSON/);
});

test("brief and audit report where the work stands and what the harness lacks", () => {
  const r = tmp(); trail.setup(r);
  trail.add(r, { kind: "research", title: "Uncited claim" });
  const b = trail.brief(r);
  assert.match(b, /chain verified/); assert.match(b, /Loop: not started, round 0 of 5/); assert.match(b, /Uncited research: RES-0001/); assert.match(b, /No knowledge map yet/);
  const a = Object.fromEntries(trail.audit(r, null).map((x) => [x.name, x.status]));
  assert.strictEqual(a["Session persistence"], "ok"); assert.strictEqual(a["Context management"], "missing"); assert.strictEqual(a["Lifecycle hooks"], "partial"); assert.strictEqual(a["Cited research"], "missing");
  fs.mkdirSync(path.join(r, "docs", "project-knowledge"), { recursive: true });
  fs.writeFileSync(path.join(r, "docs", "project-knowledge", "index.md"), "# k");
  trail.installHooks(r);
  const a2 = Object.fromEntries(trail.audit(r, null).map((x) => [x.name, x.status]));
  assert.strictEqual(a2["Context management"], "ok"); assert.strictEqual(a2["Lifecycle hooks"], "ok");
});

test("timestamps carry the local UTC offset", () => {
  const e = trail.add(tmp(), { kind: "note", title: "x" });
  assert.match(e.ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
});

test("a follow-up must come from a real entry, due dates and tokens are validated, long text is refused", () => {
  const r = tmp();
  const b = trail.add(r, { kind: "bug", title: "Crash" });
  assert.throws(() => trail.add(r, { kind: "followup", title: "x" }), /needs from/);
  assert.throws(() => trail.add(r, { kind: "followup", title: "x", from: "BUG-0099" }), /existing trail ID/);
  assert.throws(() => trail.add(r, { kind: "followup", title: "x", from: b.id, due: "next week" }), /YYYY-MM-DD/);
  assert.throws(() => trail.add(r, { kind: "note", title: "x", tokens: "lots" }), /whole number/);
  assert.throws(() => trail.add(r, { kind: "note", title: "x", text: "word ".repeat(401) }), /over 400 words/);
  assert.ok(trail.add(r, { kind: "note", title: "x", text: "word ".repeat(401), allowLong: true }));
  const f = trail.add(r, { kind: "followup", title: "Retest", from: b.id, due: "2026-12-17", tokens: "120" });
  assert.strictEqual(f.tokens, 120);
});

test("spec parts count as implemented only through an impl entry; status entries close items without rewriting", () => {
  const r = tmp();
  const a = trail.add(r, { kind: "spec", title: "Login page" });
  const b = trail.add(r, { kind: "spec", title: "Logout" });
  trail.add(r, { kind: "followup", title: "Mention " + a.id, from: a.id, refs: ["id:" + a.id] });
  trail.add(r, { kind: "impl", title: "Built login", refs: ["id:" + a.id] });
  let w = trail.work(r, "2026-12-13");
  assert.deepStrictEqual(w.coverage, { done: 1, total: 2 });
  assert.deepStrictEqual(w.specs.filter((s) => !s.implemented).map((s) => s.id), [b.id]);
  assert.strictEqual(w.followups.length, 1);
  const before = fs.readFileSync(path.join(r, ".zing", "trail", "trail.jsonl"), "utf8");
  const st = trail.setStatus(r, "FUP-0001", "done", "checked", "claude");
  assert.strictEqual(st.updates, "FUP-0001");
  assert.ok(fs.readFileSync(path.join(r, ".zing", "trail", "trail.jsonl"), "utf8").startsWith(before));
  assert.strictEqual(trail.work(r).followups.length, 0);
  assert.throws(() => trail.setStatus(r, "BUG-0042", "done"), /No entry/);
  assert.ok(trail.verify(r).ok);
});

test("overdue follow-ups sort by due date and are flagged", () => {
  const r = tmp();
  const b = trail.add(r, { kind: "bug", title: "B" });
  trail.add(r, { kind: "followup", title: "later", from: b.id, due: "2026-12-30" });
  trail.add(r, { kind: "followup", title: "early", from: b.id, due: "2026-12-01" });
  const f = trail.work(r, "2026-12-13").followups;
  assert.deepStrictEqual(f.map((x) => [x.title, x.overdue]), [["early", true], ["later", false]]);
});

test("list filters by typed ref, date and open status", () => {
  const r = tmp();
  trail.add(r, { kind: "lookup", title: "How refresh works", refs: ["file:src/auth.py", "commit:abc1234"] });
  const bug = trail.add(r, { kind: "bug", title: "Race", refs: ["file:src/lock.py"] });
  trail.setStatus(r, bug.id, "fixed", "ok");
  assert.deepStrictEqual(trail.list(r, { ref: "file:src/auth.py" }).map((e) => e.id), ["LKP-0001"]);
  assert.deepStrictEqual(trail.list(r, { status: "open" }).map((e) => e.id), []);
  assert.deepStrictEqual(trail.list(r, { kind: "bug", status: "fixed" }).map((e) => e.id), ["BUG-0001"]);
  assert.strictEqual(trail.list(r, { since: "2999-01-01" }).length, 0);
  assert.ok(trail.list(r, { since: "2000-01-01" }).length >= 3);
});

test("ACTIVE.md stays under the cap even with a big trail, and a node brief only shows that node", () => {
  const r = tmp(); trail.setup(r);
  for (let i = 0; i < 60; i++) trail.add(r, { kind: i % 2 ? "bug" : "impl", title: "Entry number " + i + " with a reasonably long title to take up space in the brief output", node: i % 3 ? "build" : "verify" });
  const a = fs.readFileSync(path.join(r, ".zing", "ACTIVE.md"), "utf8");
  assert.ok(a.length <= 3000, "length " + a.length);
  assert.match(a, /\(about \d+ tokens\)/);
  assert.ok(trail.verify(r).activeTokens <= 750);
  const n = trail.activeText(r, "verify");
  assert.match(n, /node verify/);
  assert.ok(n.split("Latest entries:")[1].split("- ").length - 1 <= 5);
  assert.ok(n.length < a.length);
});

test("loop token budget turns warn then over, and cost reports the session-start size", () => {
  const r = tmp(); trail.setup(r);
  const cfg = trail.config(r); cfg.loop.tokenBudget = 1000;
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  trail.setStage(r, "plan", "a");
  trail.add(r, { kind: "impl", title: "a", tokens: 500 });
  assert.strictEqual(trail.cost(r).state, "ok");
  trail.add(r, { kind: "impl", title: "b", tokens: 350 });
  assert.strictEqual(trail.cost(r).state, "warn");
  trail.add(r, { kind: "impl", title: "c", tokens: 200 });
  const c = trail.cost(r);
  assert.strictEqual(c.state, "over"); assert.strictEqual(c.round, 1050); assert.strictEqual(c.withTokens, 3);
  assert.ok(c.activeTokens > 0 && c.rulesTokens > 0 && c.rulesTokens < 400);
  assert.match(trail.activeText(r), /BUDGET REACHED/);
  assert.strictEqual(trail.cost(tmp()).state, "none");
});

test("skill usage counts skill: refs, flags idle skills, and lists installed but unused ones", () => {
  const r = tmp(), home = tmp();
  fs.mkdirSync(path.join(home, ".claude", "skills", "used-one"), { recursive: true });
  fs.mkdirSync(path.join(home, ".claude", "skills", "never-one"), { recursive: true });
  trail.add(r, { kind: "impl", title: "x", refs: ["skill:used-one"] });
  const now = new Date(Date.now() + 40 * 864e5);
  const u = Object.fromEntries(trail.skillUsage(r, home, now).map((x) => [x.name, x]));
  assert.strictEqual(u["used-one"].uses, 1); assert.strictEqual(u["used-one"].flag, "idle over 30 days");
  assert.strictEqual(u["never-one"].flag, "never used");
  assert.strictEqual(trail.skillSummary(r, home).never, 1);
});

test("check is a no-model run: logs overdue follow-ups once, reports a broken chain, exits by chain state", () => {
  const r = tmp(), home = tmp(); trail.setup(r);
  const b = trail.add(r, { kind: "bug", title: "B" });
  trail.add(r, { kind: "followup", title: "old", from: b.id, due: "2020-01-01" });
  let c = trail.check(r, home, "2026-12-13");
  assert.ok(c.ok); assert.match(c.problems.join(" "), /1 follow-ups overdue: FUP-0001/);
  trail.check(r, home, "2026-12-13");
  assert.strictEqual(trail.list(r, { kind: "run" }).length, 1);
  const f = path.join(r, ".zing", "trail", "trail.jsonl");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("old", "new"));
  c = trail.check(r, home, "2026-12-13");
  assert.ok(!c.ok); assert.match(c.problems[0], /chain broken/i);
});

test("checkpoint logs only when something new was logged since the last one", () => {
  const r = tmp();
  assert.strictEqual(trail.checkpoint(r, "end"), null);
  trail.add(r, { kind: "note", title: "work" });
  const e = trail.checkpoint(r, "pre-compact");
  assert.strictEqual(e.kind, "session"); assert.match(e.title, /1 new entries/);
  assert.strictEqual(trail.checkpoint(r, "end"), null);
});

test("hooks: three events are added once each, and an existing SessionStart hook of ours is not doubled", () => {
  const r = tmp(); trail.setup(r);
  assert.strictEqual(trail.installHooks(r), true);
  const cfg = JSON.parse(fs.readFileSync(path.join(r, ".claude", "settings.json"), "utf8"));
  assert.deepStrictEqual(Object.keys(cfg.hooks).sort(), ["PreCompact", "SessionEnd", "SessionStart"]);
  assert.ok(!("Stop" in cfg.hooks));
  assert.strictEqual(trail.installHooks(r), false);
});

test("the copied script handles the new commands", () => {
  const r = tmp(); trail.setup(r);
  const run = (...a) => execFileSync(process.execPath, [path.join(r, ".zing", "trail.js"), ...a], { cwd: r, encoding: "utf8" });
  run("add", "spec", "Part one");
  run("add", "bug", "Crash", "--ref", "file:a.py", "--tokens", "50");
  assert.match(run("add", "followup", "Retest", "--from", "BUG-0001", "--due", "2026-12-20"), /logged FUP-0001/);
  assert.match(run("status", "BUG-0001", "fixed", "--note", "done"), /logged STA-0001/);
  assert.match(run("list", "--ref", "file:a.py", "--refs"), /BUG-0001 .*refs: file:a.py/);
  assert.match(run("work"), /Spec coverage: 0\/1 implemented/);
  assert.match(run("cost"), /Logged tokens: 50/);
  assert.match(run("brief", "--node", "build"), /node build/);
  assert.match(run("check"), /all clear|overdue/);
});

test("a review cannot pass without a passing gate run after the last change, on the same files", async () => {
  const r = tmp(); execFileSync("git", ["init", "-q"], { cwd: r }); trail.setup(r);
  const cfg = trail.config(r); cfg.gates = [{ id: "t", name: "T", command: "node -e \"process.exit(0)\"" }];
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  trail.add(r, { kind: "impl", title: "built it", refs: ["file:a.txt"], by: "builder" });
  assert.throws(() => trail.add(r, { kind: "review", title: "looks fine", verdict: "pass", by: "rev" }), /no passing run since the last change/);
  assert.ok(trail.add(r, { kind: "review", title: "looks wrong", verdict: "fail", by: "rev" }), "a failing review needs no proof");
  await trail.runGate(r, "t", "rev");
  assert.ok(trail.add(r, { kind: "review", title: "proved", verdict: "pass", by: "rev" }));
  fs.writeFileSync(path.join(r, "a.txt"), "changed after the gate ran");
  assert.throws(() => trail.add(r, { kind: "review", title: "stale", verdict: "pass", by: "rev" }), /files changed since it ran/);
});

test("a harness with no gate cannot pass a review unless allowUntested is set on purpose", () => {
  const r = tmp(); trail.setup(r);
  const cfg = trail.config(r); cfg.gates = [];
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  assert.throws(() => trail.add(r, { kind: "review", title: "x", verdict: "pass", by: "rev" }), /no gate/);
  cfg.allowUntested = true;
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  assert.ok(trail.add(r, { kind: "review", title: "x", verdict: "pass", by: "rev" }));
});

test("the commit hook writes one note per commit and ignores commits that only touch the trail", () => {
  const r = tmp(); execFileSync("git", ["init", "-q"], { cwd: r }); trail.setup(r);
  assert.strictEqual(trail.commitLogState(r), "on");
  fs.writeFileSync(path.join(r, "a.txt"), "a");
  const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: r });
  g("add", "a.txt"); g("commit", "-q", "-m", "add a");
  const notes = trail.list(r, { kind: "note", limit: 20 }).filter((e) => e.by === "git-hook");
  assert.strictEqual(notes.length, 1);
  assert.match(notes[0].title, /add a/);
  assert.ok(notes[0].refs.includes("file:a.txt"));
  assert.strictEqual(trail.logCommit(r), null, "the same commit is never logged twice");
});

test("a gate can set its own time limit in seconds, and one that runs past it is logged as failed", async () => {
  const r = tmp(); trail.setup(r);
  const cfg = trail.config(r);
  cfg.gates = [{ id: "slow", name: "Slow", command: "node -e \"setTimeout(() => {}, 5000)\"", timeout: 1 }, { id: "quick", name: "Quick", command: "node -e \"0\"", timeout: 60 }];
  fs.writeFileSync(path.join(r, ".zing", "harness.json"), JSON.stringify(cfg));
  assert.strictEqual((await trail.runGate(r, "slow", "t")).ok, false);
  assert.strictEqual((await trail.runGate(r, "quick", "t")).ok, true);
});
