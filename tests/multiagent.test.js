const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const trail = require("../extension/trail");

const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ma-")); trail.setup(d); return d; };
const repo = () => {
  const d = folder();
  const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: d, stdio: "ignore" });
  g("init", "-q"); g("add", "-A"); g("commit", "-q", "-m", "first");
  return d;
};

test("a claim is refused while someone else holds it, and release frees it", () => {
  const d = folder();
  const s = trail.add(d, { kind: "spec", title: "Add a todo", by: "me" });
  const c = trail.claim(d, s.id, "alice");
  assert.match(c.id, /^CLM-/);
  assert.strictEqual(trail.claim(d, s.id, "alice").id, c.id);
  assert.throws(() => trail.claim(d, s.id, "bob"), /already claimed by alice/);
  assert.deepStrictEqual(trail.claims(d).map((x) => [x.by, x.target, x.role]), [["alice", s.id, "build"]]);
  assert.match(trail.activeText(d), /Claimed: .*alice has SPC-0001 \(build\)/);
  assert.throws(() => trail.release(d, s.id, "bob"), /No open claim/);
  trail.release(d, s.id, "alice", "done here");
  assert.deepStrictEqual(trail.claims(d), []);
  assert.ok(trail.claim(d, s.id, "bob"));
  assert.throws(() => trail.claim(d, "SPC-0099", "bob"), /No entry/);
  assert.throws(() => trail.claim(d, s.id, ""), /--by/);
  assert.ok(trail.verify(d).ok);
});

test("the builder cannot review their own work, a different agent can", () => {
  const d = folder();
  const s = trail.add(d, { kind: "spec", title: "Toggle", by: "me" });
  trail.claim(d, s.id, "builder");
  const i = trail.add(d, { kind: "impl", title: "toggle written", refs: ["id:" + s.id], by: "builder" });
  assert.throws(() => trail.claim(d, i.id, "builder", "review"), /different agent/);
  assert.throws(() => trail.claim(d, s.id, "builder", "review"), /different agent/);
  assert.ok(trail.claim(d, i.id, "reviewer", "review"));
  assert.throws(() => trail.claim(d, s.id, "x", "nonsense"), /role/);
});

test("a question waits for the person, shows in ACTIVE.md, and answering logs a decision and closes it", () => {
  const d = folder();
  const q = trail.add(d, { kind: "question", title: "Use localStorage or a server?", text: "Blocks FUP-1", by: "builder" });
  assert.strictEqual(trail.questions(d).length, 1);
  assert.match(trail.activeText(d), /Needs the person \(1\)[\s\S]*QST-0001/);
  const dec = trail.answer(d, q.id, "localStorage", "you");
  assert.deepStrictEqual(trail.questions(d), []);
  assert.deepStrictEqual(dec.refs, [q.id]);
  assert.throws(() => trail.answer(d, q.id, "again", "you"), /No open question/);
  assert.doesNotMatch(trail.activeText(d), /Needs the person/);
});

test("agent workspaces: create, link back to the shared trail, run the gate in the workspace, remove safely", () => {
  const d = repo();
  assert.throws(() => trail.worktreeAdd(d, "Bad Name!"), /letters, digits/);
  const w = trail.worktreeAdd(d, "builder");
  assert.strictEqual(w.branch, "zing/builder");
  assert.throws(() => trail.worktreeAdd(d, "builder"), /already exists/);
  assert.ok(fs.existsSync(path.join(w.dir, ".zing", "link.json")) && fs.existsSync(path.join(w.dir, ".zing", "trail.js")));
  // gate: write a marker file; it must run in the workspace, not in the main folder
  const cfg = trail.config(d); cfg.gates = [{ id: "mark", name: "Mark", command: "node -e \"require('fs').writeFileSync('ran.txt','x')\"" }];
  fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(cfg));
  fs.writeFileSync(path.join(w.dir, ".zing", "harness.json"), JSON.stringify(cfg));
  const sp = (...a) => spawnSync(process.execPath, [".zing/trail.js", ...a], { cwd: w.dir, encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: "" } });
  const specId = trail.add(d, { kind: "spec", title: "Thing", by: "me" }).id;
  const r1 = sp("claim", specId, "--by", "builder");
  assert.strictEqual(r1.status, 0, r1.stderr);
  assert.deepStrictEqual(trail.claims(d).map((c) => c.by), ["builder"]);
  const r2 = sp("gate", "mark", "--by", "builder");
  assert.strictEqual(r2.status, 0, r2.stderr + r2.stdout);
  assert.ok(fs.existsSync(path.join(w.dir, "ran.txt")) && !fs.existsSync(path.join(d, "ran.txt")));
  assert.ok(trail.list(d, { kind: "gate", limit: 5 }).length === 1);
  const own = path.join(w.dir, ".zing", "trail", "trail.jsonl");
  assert.ok(!fs.existsSync(own) || fs.readFileSync(own, "utf8").split("\n").filter(Boolean).length === 1, "the workspace must not grow its own trail (a committed copy stays as it was)");
  assert.ok(trail.verify(d).ok);
  const l = trail.worktreeList(d); assert.strictEqual(l.length, 1); assert.strictEqual(l[0].name, "builder");
  assert.ok(l[0].changes >= 1);
  assert.throws(() => trail.worktreeRemove(d, "builder"), /uncommitted/);
  fs.rmSync(path.join(w.dir, "ran.txt")); execFileSync("git", ["checkout", "--", "."], { cwd: w.dir, stdio: "ignore" });
  for (const f of [".zing", "CLAUDE.md", "AGENTS.md", "GEMINI.md", ".claude"]) { /* untracked copies are ignored below */ }
  const status = execFileSync("git", ["status", "--porcelain"], { cwd: w.dir }).toString().split("\n").filter(Boolean).filter((x) => !/\.zing|CLAUDE|AGENTS|GEMINI|\.claude/.test(x));
  assert.deepStrictEqual(status, []);
});

test("instruction files over the budget are flagged in the harness check", () => {
  const d = folder();
  const row = () => trail.audit(d, null).find((x) => x.name === "Instruction files stay small");
  assert.strictEqual(row().status, "ok");
  fs.appendFileSync(path.join(d, "CLAUDE.md"), "x".repeat(9000));
  assert.notStrictEqual(row().status, "ok");
});
