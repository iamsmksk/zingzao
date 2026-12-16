const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const demo = require("../extension/demo");
const trail = require("../extension/trail");

const make = async () => { const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "demo-")), "d"); const r = await demo.create(dir); return { dir, r }; };

test("the demo builds a verified trail where the gate fails once and then passes", async () => {
  const { dir, r } = await make();
  assert.deepStrictEqual(r.gates, [false, true]);
  assert.ok(trail.verify(dir).ok);
  const t = (id) => (trail.get(dir, id) || {}).title;
  assert.match(t("GATE-0001"), /FAILED/); assert.match(t("GATE-0002"), /passed/);
  assert.match(t("BUG-0001"), /Toggle/); assert.match(t("IMP-0002"), /Fix toggle/); assert.match(t("IMP-0003"), /index\.html/);
  assert.match(t("REV-0002"), /fail/); assert.match(t("FUP-0001"), /localStorage/); assert.match(t("FUP-0002"), /browser/);
  const w = trail.work(dir);
  assert.deepStrictEqual(w.coverage, { done: 4, total: 4 });
  assert.deepStrictEqual(w.followups.map((f) => f.id).sort(), ["FUP-0001", "FUP-0002"]);
  assert.deepStrictEqual(w.bugs, []);
  assert.deepStrictEqual(trail.claims(dir), []);
  const pl = trail.plan(dir); assert.strictEqual(pl.total, 4); assert.deepStrictEqual(pl.items.map((x) => x.passes), [true, true, true, false]);
  assert.match(pl.items[3].why.join(), /no passing review/);
  assert.deepStrictEqual(trail.questions(dir).map((q) => q.id), ["QST-0002"]);
  assert.match(trail.activeText(dir), /Needs the person \(1\)/);
  assert.deepStrictEqual([...new Set(trail.list(dir, { limit: 1000 }).map((e) => e.by))].sort(), ["builder", "demo", "reviewer", "you", "zingzao"]);
  assert.strictEqual(trail.list(dir, { kind: "claim", limit: 20 }).length, 6);
});

test("every trail ID mentioned in the demo's documents exists", async () => {
  const { dir } = await make();
  const ids = new Set(trail.list(dir, { limit: 1000 }).map((e) => e.id));
  const docs = ["README.md", "docs/project-knowledge/index.md", "docs/project-knowledge/intent-ledger.md", "docs/project-knowledge/capabilities/todo-list.md", ".onboard/toggle-todo.md", ".onboard/INDEX.md"];
  for (const d of docs) for (const id of fs.readFileSync(path.join(dir, d), "utf8").match(/\b(?:BUG|RES|IDEA|IMP|MEM|DEC|GATE|REV|KNOW|SPC|FUP|LKP|SES|STA|RUN|LOOP|NOTE)-\d{4}\b/g) || []) assert.ok(ids.has(id), d + " mentions " + id);
});

test("the demo's own tests pass, its page uses its module, and the cited lines are right", async () => {
  const { dir } = await make();
  execFileSync(process.execPath, ["--test", "tests"], { cwd: dir, stdio: "ignore" });
  assert.match(fs.readFileSync(path.join(dir, "index.html"), "utf8"), /src="todo\.js"/);
  const lines = fs.readFileSync(path.join(dir, "todo.js"), "utf8").split(/\r?\n/);
  assert.match(lines[1], /function add/); assert.match(lines[7], /function toggle/); assert.match(lines[11], /function remove/);
});

test("the demo refuses a folder that is not empty and the harness check sees everything set up", async () => {
  const { dir } = await make();
  await assert.rejects(demo.create(dir), /not empty/);
  const a = Object.fromEntries(trail.audit(dir, null).map((x) => [x.name, x.status]));
  assert.strictEqual(a["Context management"], "ok"); assert.strictEqual(a["Lifecycle hooks"], "ok"); assert.strictEqual(a["Session persistence"], "ok");
  assert.strictEqual(a["Inspectable: independent review"], "ok"); assert.strictEqual(a["Loop engine"], "ok");
});

test("files catalog says what exists, who writes and reads it; timeline groups the story by loop step", async () => {
  const { dir } = await make();
  const f = Object.fromEntries(trail.files(dir, null).map((x) => [x.rel, x]));
  for (const rel of ["CLAUDE.md", "AGENTS.md", "GEMINI.md", ".claude/settings.json", ".zing/harness.json", ".zing/trail.js", ".zing/trail/trail.jsonl", ".zing/ACTIVE.md", ".zing/TRAIL.md", ".zing/trail/bug.md", "docs/project-knowledge/index.md", ".onboard/INDEX.md"]) { assert.ok(f[rel] && f[rel].exists, rel + " should exist"); assert.ok(f[rel].what && f[rel].writer && f[rel].reader); }
  assert.strictEqual(f["docs/codebase/ARCHITECTURE.md"].exists, false);
  assert.strictEqual(f[".zing/trail/trail.jsonl"].isFile, true);
  const stages = trail.timeline(dir).map((g) => g.stage);
  assert.deepStrictEqual(stages, ["start", "plan", "build", "verify", "build", "verify", "build", "verify", "log", "learn"]);
  const verify1 = trail.timeline(dir)[3];
  assert.ok(verify1.entries.some((e) => e.id === "GATE-0001" && /FAILED/.test(e.title)));
  assert.deepStrictEqual(trail.files(tmpEmpty(), null).filter((x) => x.exists).length, 0);
});

function tmpEmpty() { return fs.mkdtempSync(path.join(os.tmpdir(), "empty-")); }
