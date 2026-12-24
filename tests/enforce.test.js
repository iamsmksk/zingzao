const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const trail = require("../extension/trail");

const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, stdio: "pipe" }).toString();
const repo = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "en-")); trail.setup(d); fs.writeFileSync(path.join(d, ".gitignore"), ".zing/\nCLAUDE.md\nAGENTS.md\nGEMINI.md\n.claude/\n"); fs.writeFileSync(path.join(d, "a.txt"), "a"); git(d, "init", "-q"); git(d, "add", "-A"); git(d, "commit", "-q", "-m", "first"); return d; };
const gates = (d, cmd) => { const c = trail.config(d); c.gates = [{ id: "t", name: "T", command: cmd }]; fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(c)); };
const OK = "node -e \"process.exit(0)\"", BAD = "node -e \"process.exit(1)\"";

// A builder that claimed, worked and committed in its own workspace.
const built = () => {
  const d = repo(); gates(d, OK);
  const spec = trail.add(d, { kind: "spec", title: "Thing", by: "me" }).id;
  const w = trail.worktreeAdd(d, "builder");
  trail.claim(d, spec, "builder");
  fs.writeFileSync(path.join(w.dir, "b.txt"), "b"); git(w.dir, "add", "b.txt"); git(w.dir, "commit", "-q", "-m", "builder work");
  const impl = trail.add(d, { kind: "impl", title: "did the thing", refs: ["id:" + spec], by: "builder" });
  return { d, w, spec, impl };
};

test("merge refuses without a passing review from a different agent, then merges once there is one", async () => {
  const { d, impl } = built();
  await assert.rejects(trail.worktreeMerge(d, "builder", "you"), /No passing review/);
  await trail.runGate(d, "t", "builder");
  trail.add(d, { kind: "review", title: "self check", verdict: "pass", refs: [impl.id], by: "builder" });
  await assert.rejects(trail.worktreeMerge(d, "builder", "you"), /No passing review from a different agent/);
  await trail.runGate(d, "t", "reviewer");
  trail.add(d, { kind: "review", title: "reviewed", verdict: "pass", refs: [impl.id], by: "reviewer" });
  const r = await trail.worktreeMerge(d, "builder", "you");
  assert.ok(fs.existsSync(path.join(d, "b.txt")));
  assert.match(git(d, "log", "--oneline", "-3"), /Merge zing\/builder/);
  assert.strictEqual(trail.get(d, r.entry).kind, "impl");
  assert.ok(!fs.existsSync(path.join(d, ".zing", "worktrees", "_merge-builder")));
  assert.ok(trail.list(d, { kind: "gate", limit: 5 }).some((e) => /passed/.test(e.title)));
  assert.ok(trail.verify(d).ok);
});

test("merge leaves the main branch alone when a gate fails on the merged result", async () => {
  const { d, impl } = built();
  await trail.runGate(d, "t", "reviewer");
  trail.add(d, { kind: "review", title: "reviewed", verdict: "pass", refs: [impl.id], by: "reviewer" });
  gates(d, BAD);
  const before = git(d, "rev-parse", "HEAD");
  await assert.rejects(trail.worktreeMerge(d, "builder", "you"), /gate failed/);
  assert.strictEqual(git(d, "rev-parse", "HEAD"), before);
  assert.ok(!fs.existsSync(path.join(d, "b.txt")));
  assert.ok(!fs.existsSync(path.join(d, ".zing", "worktrees", "_merge-builder")));
});

test("merge refuses an agent that never claimed, and a workspace with uncommitted changes or conflicts", async () => {
  const d = repo(); gates(d, OK);
  const sw = trail.worktreeAdd(d, "sneaky");
  fs.writeFileSync(path.join(sw.dir, "x.txt"), "x"); git(sw.dir, "add", "x.txt"); git(sw.dir, "commit", "-q", "-m", "x");
  await trail.runGate(d, "t", "reviewer");
  trail.add(d, { kind: "review", title: "ok", verdict: "pass", by: "reviewer" });
  await assert.rejects(trail.worktreeMerge(d, "sneaky", "you"), /never claimed/);
  const { d: d2, w, impl } = built();
  await trail.runGate(d2, "t", "reviewer");
  trail.add(d2, { kind: "review", title: "ok", verdict: "pass", refs: [impl.id], by: "reviewer" });
  fs.writeFileSync(path.join(w.dir, "b.txt"), "changed"); // tracked change, not committed
  await assert.rejects(trail.worktreeMerge(d2, "builder", "you"), /uncommitted/);
  git(w.dir, "commit", "-q", "-am", "more");
  fs.writeFileSync(path.join(d2, "b.txt"), "other"); git(d2, "add", "b.txt"); git(d2, "commit", "-q", "-m", "main also made b.txt");
  trail.add(d2, { kind: "impl", title: "again", by: "builder" });
  await trail.runGate(d2, "t", "reviewer");
  trail.add(d2, { kind: "review", title: "ok again", verdict: "pass", by: "reviewer" });
  await assert.rejects(trail.worktreeMerge(d2, "builder", "you"), /conflicts/);
  assert.strictEqual(fs.readFileSync(path.join(d2, "b.txt"), "utf8"), "other");
});

test("a reviewer workspace starts from the builder's branch, and the role prompts are fixed text", () => {
  const { d } = built();
  const r = trail.worktreeAdd(d, "reviewer", { from: "zing/builder", agent: "codex", role: "reviewer" });
  assert.ok(fs.existsSync(path.join(r.dir, "b.txt")));
  const s = JSON.parse(fs.readFileSync(path.join(r.dir, ".zing", "startup.json"), "utf8"));
  assert.strictEqual(s.agent, "codex"); assert.match(s.prompt, /reviewer agent reviewer/); assert.match(s.prompt, /--role review/);
  assert.match(trail.agentPrompt("builder", "builder"), /claim <SPC or FUP id> --by builder/);
  assert.throws(() => trail.agentPrompt("builder", "x; rm -rf"), /letters, digits/);
});

test("guard: off by default; on, it refuses unclaimed edits, reviewer edits and edits outside the workspace", () => {
  const d = repo();
  const edit = (p, cwd) => trail.guard(d, d, { tool_name: "Edit", tool_input: { file_path: p }, cwd: cwd || d });
  assert.ok(edit(path.join(d, "a.txt")).allow);
  trail.setEnforce(d, true);
  const no = edit(path.join(d, "a.txt")); assert.ok(!no.allow); assert.match(no.why, /Claim an item/);
  assert.ok(edit(path.join(d, ".zing", "notes.md")).allow);
  const spec = trail.add(d, { kind: "spec", title: "T", by: "me" }).id;
  trail.claim(d, spec, "alice"); assert.ok(edit(path.join(d, "a.txt")).allow);
  trail.release(d, spec, "alice");
  const imp = trail.add(d, { kind: "impl", title: "i", by: "alice", refs: [spec] }).id;
  trail.claim(d, imp, "rev", "review");
  const w2 = trail.worktreeAdd(d, "other"); assert.ok(!edit(path.join(w2.dir, "z.txt")).allow, "main must not edit inside another agent workspace");
  const rv = edit(path.join(d, "a.txt")); assert.ok(!rv.allow); assert.match(rv.why, /review claim/);
});

test("guard in a workspace: its own claim is needed and files outside the workspace are refused (real hook call)", () => {
  const d = repo(); const w = trail.worktreeAdd(d, "builder"); trail.setEnforce(d, true);
  const spec = trail.add(d, { kind: "spec", title: "T", by: "me" }).id;
  const hook = (file) => spawnSync(process.execPath, [".zing/trail.js", "guard"], { cwd: w.dir, input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: file }, cwd: w.dir }), encoding: "utf8" });
  let r = hook(path.join(w.dir, "new.txt")); assert.strictEqual(r.status, 2); assert.match(r.stderr, /Claim an item/);
  trail.claim(d, spec, "builder");
  r = hook(path.join(w.dir, "new.txt")); assert.strictEqual(r.status, 0, r.stderr);
  r = hook(path.join(d, "a.txt")); assert.strictEqual(r.status, 2); assert.match(r.stderr, /Edit only inside/);
  assert.strictEqual(spawnSync(process.execPath, [".zing/trail.js", "guard"], { cwd: w.dir, input: "not json", encoding: "utf8" }).status, 0);
});

test("the guard hook installs once, next to the other hooks", () => {
  const d = repo();
  assert.strictEqual(trail.installGuardHook(d), true); assert.strictEqual(trail.installGuardHook(d), false);
  const cfg = JSON.parse(fs.readFileSync(path.join(d, ".claude", "settings.json"), "utf8"));
  assert.strictEqual(cfg.hooks.PreToolUse[0].matcher, "Edit|Write|MultiEdit|NotebookEdit");
  assert.match(cfg.hooks.PreToolUse[0].hooks[0].command, /trail\.js" guard$/);
  trail.installHooks(d); assert.ok(cfg.hooks.PreToolUse.length === 1 && trail.guardHookState(d));
});
