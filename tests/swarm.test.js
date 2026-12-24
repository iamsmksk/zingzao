const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const trail = require("../extension/trail");

// These run the real LangGraph graph with the scripted runner: real file edits, real test runs, no model.
const skip = !swarm.ready() && "LangGraph is not set up on this machine";
const make = async () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sw-")), "p"); await demo.create(d); return d; };
const env = { ZING_SWARM_DELAY: "0" };
test.afterEach(() => swarm.stopAll()); // a failed assertion must not leave a swarm waiting for an approval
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

test("approve: parallel brainstorm, plan, build, failing test, bug fix, review, then files land and are logged", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const before = fs.readFileSync(path.join(d, "todo.js"), "utf8"), entries = trail.verify(d).count;
  const { id, child } = swarm.start(d, "Add clearDone", "practice", env);
  let r = await until(d, id, waiting);
  const names = r.agents.map((a) => a.agent);
  assert.deepStrictEqual(names.slice(0, 3).sort(), ["brainstorm-risk", "brainstorm-simple", "brainstorm-user"]);
  assert.deepStrictEqual(names.slice(3), ["planner", "builder", "tester", "bugfixer", "tester", "reviewer"]);
  assert.match(r.agents[5].summary, /fail/); assert.match(r.agents[7].summary, /pass/);
  assert.deepStrictEqual(r.approval.files, [{ file: "tests/clear.test.js", change: "added" }, { file: "todo.js", change: "modified" }]);
  assert.match(r.diff, /\+function clearDone/);
  assert.strictEqual(fs.readFileSync(path.join(d, "todo.js"), "utf8"), before, "nothing may be written before approval");
  assert.ok(!fs.existsSync(path.join(d, "tests", "clear.test.js")));
  assert.throws(() => swarm.start(d, "another", "practice", env), /already running/);
  swarm.decide(d, id, "approve");
  await exited(child);
  r = swarm.read(d, id);
  assert.strictEqual(r.status, "deployed", r.error);
  assert.match(fs.readFileSync(path.join(d, "todo.js"), "utf8"), /filter\(\(todo\) => !todo.done\)/);
  const added = trail.list(d, {}).filter((e) => /^swarm-/.test(e.by));
  assert.deepStrictEqual(added.map((e) => e.kind).sort(), ["gate", "impl", "note", "review"]);  // the gate really ran after the files landed, so the review could pass
  assert.strictEqual(trail.verify(d).count, entries + 4);
  assert.ok(trail.verify(d).ok);
});

test("reject: the project is left exactly as it was", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const before = fs.readFileSync(path.join(d, "todo.js"), "utf8"), entries = trail.verify(d).count;
  const { id, child } = swarm.start(d, "Add clearDone", "practice", env);
  await until(d, id, waiting);
  swarm.decide(d, id, "reject");
  await exited(child);
  assert.strictEqual(swarm.read(d, id).status, "rejected");
  assert.strictEqual(fs.readFileSync(path.join(d, "todo.js"), "utf8"), before);
  assert.ok(!fs.existsSync(path.join(d, "tests", "clear.test.js")));
  assert.strictEqual(trail.verify(d).count, entries);
});

test("a file you edited while the agents worked is never overwritten", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const { id, child } = swarm.start(d, "Add clearDone", "practice", env);
  await until(d, id, waiting);
  fs.appendFileSync(path.join(d, "todo.js"), "\n// mine\n");
  swarm.decide(d, id, "approve");
  await exited(child);
  const r = swarm.read(d, id);
  assert.strictEqual(r.status, "failed"); assert.match(r.error, /was changed in your folder/);
  assert.match(fs.readFileSync(path.join(d, "todo.js"), "utf8"), /\/\/ mine/);
  assert.ok(!fs.existsSync(path.join(d, "tests", "clear.test.js")), "all or nothing");
});

test("stop ends a run, and a dead run is reported as stopped", { skip, timeout: 60000 }, async () => {
  const d = await make();
  const { id, child } = swarm.start(d, "Add clearDone", "practice", { ZING_SWARM_DELAY: "30" });
  await until(d, id, (r) => r.agents.length > 0);
  swarm.stop(id);
  await exited(child);
  const r = swarm.read(d, id);
  assert.ok(!r.active); assert.strictEqual(r.status, "stopped");
});

test("ask for changes: your words go to an agent, tests and review run again, and you are asked again", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const { id, child } = swarm.start(d, "Add clearDone", "practice", env);
  let r = await until(d, id, waiting);
  assert.strictEqual(r.approval.tests.ran, true);
  assert.match(r.approval.tests.command, /node --test/);
  assert.match(r.approval.tests.output, /clearDone removes ticked todos/);
  assert.ok(r.approval.decisions.length > 0, "the reviewer hands judgement calls to the person");
  assert.throws(() => swarm.decide(d, id, "revise", "   "), /Write what/);
  const n = r.agents.length;
  swarm.decide(d, id, "revise", "add a comment saying who asked for this");
  r = await until(d, id, (x) => waiting(x) && x.agents.length > n);
  assert.deepStrictEqual(r.agents.slice(n).map((a) => a.agent), ["bugfixer", "tester", "reviewer"]);
  assert.match(r.diff, /add a comment saying who asked for this/);
  assert.ok(!fs.existsSync(path.join(d, "tests", "clear.test.js")), "asking for changes is not an approval");
  swarm.decide(d, id, "approve");
  await exited(child);
  assert.strictEqual(swarm.read(d, id).status, "deployed");
  assert.match(fs.readFileSync(path.join(d, "todo.js"), "utf8"), /who asked for this/);
});

test("a folder with no test command says that nothing was tested", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const f = path.join(d, ".zing", "harness.json"), c = JSON.parse(fs.readFileSync(f, "utf8"));
  c.gates = []; fs.writeFileSync(f, JSON.stringify(c));
  const { id, child } = swarm.start(d, "Add clearDone", "practice", env);
  const r = await until(d, id, waiting);
  assert.deepStrictEqual(r.approval.tests, { ran: false, command: "", output: "" });
  swarm.decide(d, id, "reject");
  await exited(child);
});

test("input is checked before anything is started", () => {
  assert.throws(() => swarm.start(os.tmpdir(), "  ", "practice"), /Write what/);
  assert.throws(() => swarm.start(os.tmpdir(), "x", "rm"), /Unknown runner/);
  assert.throws(() => swarm.read(os.tmpdir(), "../../etc"), /Bad run id/);
});
