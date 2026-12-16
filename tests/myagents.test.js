const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const myagents = require("../extension/myagents");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ag-"));
const put = (d, rel, text) => { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), text); };

test("an agent is saved as a markdown file and read back", () => {
  const d = tmp();
  const a = myagents.save(d, { name: "Frontend Builder", role: "builder", skills: ["ui-kit", "some-plugin:tdd"], join: true, job: "Build small, tidy pages.\nUse plain CSS." });
  assert.strictEqual(a.name, "frontend-builder");
  assert.deepStrictEqual(myagents.list(d), [{ name: "frontend-builder", role: "builder", skills: ["ui-kit", "some-plugin:tdd"], join: true, job: "Build small, tidy pages.\nUse plain CSS." }]);
  myagents.setJoin(d, "frontend-builder", false);
  assert.strictEqual(myagents.list(d)[0].join, false);
  myagents.remove(d, "frontend-builder");
  assert.deepStrictEqual(myagents.list(d), []);
});

test("a plain file from 0.38 is still a reviewer that joins the swarm", () => {
  const d = tmp();
  put(d, ".zing/agents/security.md", "Look for unsafe input handling.");
  assert.deepStrictEqual(myagents.list(d), [{ name: "security", role: "reviewer", skills: [], join: true, job: "Look for unsafe input handling." }]);
});

test("bad input is refused: path tricks, unknown roles, an empty job, overwriting another agent", () => {
  const d = tmp(), ok = { name: "x", role: "reviewer", skills: [], join: false, job: "check" };
  assert.throws(() => myagents.save(d, { ...ok, name: "../../evil" }), /name/i);
  assert.throws(() => myagents.save(d, { ...ok, role: "root" }), /where/i);
  assert.throws(() => myagents.save(d, { ...ok, job: "  " }), /job/i);
  assert.throws(() => myagents.save(d, { ...ok, skills: ["a\njoin: yes"] }), /skill/i);
  myagents.save(d, ok);
  assert.throws(() => myagents.save(d, ok), /already/);
  assert.throws(() => myagents.remove(d, "../x"), /name/i);
});

// ---- with the real graph and scripted agents
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const env = { ZING_SWARM_DELAY: "0" };
test.afterEach(() => swarm.stopAll());

const make = async () => {
  const d = path.join(tmp(), "p"); await demo.create(d);
  const home = tmp();
  put(home, ".claude/skills/house-style/SKILL.md", "---\nname: house-style\ndescription: how we write\n---\nAlways write in haiku. See extra.md.");
  put(home, ".claude/skills/house-style/extra.md", "Five seven five.");
  return { d, home };
};
async function until(root, id, ok) {
  for (let i = 0; i < 240; i++) {
    const r = swarm.read(root, id);
    if (ok(r)) return r;
    if (!r.active) assert.fail("run ended as " + r.status + ": " + r.error);
    await new Promise((s) => setTimeout(s, 250));
  }
  assert.fail("timed out");
}
const waiting = (r) => r.status === "waiting";
const exited = (child) => new Promise((s) => (child.exitCode !== null ? s() : child.once("exit", s)));
const prompt = (d, id, agent) => {
  const dir = path.join(d, ".zing", "swarm", id, "prompts");
  return fs.readdirSync(dir).filter((f) => f.replace(/^\d+-/, "") === agent.replace(/:/g, "-") + ".txt").map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
};

test("agents that join take their place in the swarm, with their skills; agents that don't stay out", { skip, timeout: 120000 }, async () => {
  const { d, home } = await make();
  myagents.save(d, { name: "poet", role: "builder", skills: ["house-style"], join: true, job: "You build things poetically." });
  myagents.save(d, { name: "dreamer", role: "brainstormer", skills: [], join: true, job: "Think about colours." });
  myagents.save(d, { name: "medic", role: "bugfixer", skills: [], join: true, job: "Fix things gently." });
  myagents.save(d, { name: "benched", role: "reviewer", skills: [], join: false, job: "Should not appear." });
  const run = swarm.start(d, "Add clearDone", "practice", env, { home });
  const r = await until(d, run.id, waiting);
  const names = r.agents.map((a) => a.agent);
  assert.ok(names.includes("brainstorm:dreamer"));
  assert.ok(!names.includes("reviewer:benched"));
  assert.match(prompt(d, run.id, "brainstorm:dreamer"), /Think about colours/);
  const build = prompt(d, run.id, "builder");
  assert.match(build, /You build things poetically/);
  assert.match(build, /Always write in haiku/);
  assert.match(prompt(d, run.id, "bugfixer"), /Fix things gently/);
  assert.doesNotMatch(prompt(d, run.id, "planner"), /poetically/);
  assert.strictEqual(fs.readFileSync(path.join(r.workDir, ".claude", "skills", "house-style", "extra.md"), "utf8"), "Five seven five.");
  assert.deepStrictEqual(r.approval.files.map((f) => f.file), ["tests/clear.test.js", "todo.js"], "skill files are not part of the work");
  swarm.decide(d, run.id, "reject"); await exited(run.child);
});

test("run a reviewer alone: it answers, and nothing else runs or changes", { skip, timeout: 120000 }, async () => {
  const { d, home } = await make();
  myagents.save(d, { name: "critic", role: "reviewer", skills: ["house-style"], join: false, job: "Judge the readme." });
  const run = swarm.start(d, "Is the readme clear?", "practice", env, { home, solo: "critic" });
  await exited(run.child);
  const r = swarm.read(d, run.id);
  assert.strictEqual(r.status, "answered", r.error);
  assert.strictEqual(r.solo, "critic");
  assert.deepStrictEqual(r.agents.map((a) => a.agent), ["agent:critic"]);
  assert.match(r.answer, /critic/);
  assert.match(prompt(d, run.id, "agent:critic"), /Judge the readme[\s\S]*Always write in haiku/);
  assert.ok(!r.hasResult && !r.canUndo);
});

test("run a builder alone: no planner or reviewer, but still tests, approval and undo", { skip, timeout: 120000 }, async () => {
  const { d, home } = await make();
  const before = fs.readFileSync(path.join(d, "todo.js"), "utf8");
  myagents.save(d, { name: "solo-dev", role: "builder", skills: [], join: false, job: "Build carefully." });
  myagents.save(d, { name: "bystander", role: "brainstormer", skills: [], join: true, job: "Must not run in a solo run." });
  const run = swarm.start(d, "Add clearDone", "practice", env, { home, solo: "solo-dev" });
  let r = await until(d, run.id, waiting);
  assert.deepStrictEqual(r.agents.map((a) => a.agent), ["agent:solo-dev", "tester", "bugfixer", "tester"]);
  assert.match(r.approval.review, /on its own/);
  assert.strictEqual(fs.readFileSync(path.join(d, "todo.js"), "utf8"), before);
  swarm.decide(d, run.id, "approve"); await exited(run.child);
  r = swarm.read(d, run.id);
  assert.strictEqual(r.status, "deployed", r.error);
  swarm.undo(d, run.id);
  assert.strictEqual(fs.readFileSync(path.join(d, "todo.js"), "utf8"), before);
});

test("a skill that is no longer installed stops the run with its name, before any agent starts", { skip }, async () => {
  const { d, home } = await make();
  myagents.save(d, { name: "poet", role: "builder", skills: ["gone-skill"], join: true, job: "x" });
  assert.throws(() => swarm.start(d, "Add clearDone", "practice", env, { home }), /poet.*gone-skill/);
  assert.deepStrictEqual(swarm.list(d), []);
});
