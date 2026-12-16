const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const workflows = require("../extension/workflows");
const myagents = require("../extension/myagents");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wf-"));
const step = (type, what, agent) => ({ type, do: what || "", agent: agent || "" });

test("a workflow is saved, listed, replaced and removed", () => {
  const d = tmp();
  const wf = workflows.save(d, { name: "Ship an idea", steps: [step("prototype", "a quick page"), step("ask", "try it"), step("build", "integrate it"), step("test")] });
  assert.strictEqual(wf.name, "ship-an-idea");
  assert.deepStrictEqual(workflows.list(d), [wf]);
  assert.throws(() => workflows.save(d, wf), /already/);
  workflows.save(d, { ...wf, steps: [step("build", "just build")] }, { replace: true });
  assert.strictEqual(workflows.get(d, "ship-an-idea").steps.length, 1);
  workflows.remove(d, "ship-an-idea");
  assert.deepStrictEqual(workflows.list(d), []);
});

test("a workflow that cannot work is refused, in words a beginner can act on", () => {
  const ok = (steps) => workflows.validate({ name: "x", steps });
  assert.throws(() => ok([]), /at least one step/);
  assert.throws(() => ok([step("teleport", "x")]), /Step 1/);
  assert.throws(() => ok([step("build")]), /Step 1.*what/);
  assert.throws(() => ok([step("check", "is it good"), step("build", "x")]), /Step 1.*nothing to check/);
  assert.throws(() => ok(Array(13).fill(step("build", "x"))), /12 steps/);
  assert.throws(() => workflows.validate({ name: "../evil", steps: [step("build", "x")] }), /name/);
  assert.ok(ok([step("think", "look around"), step("test")]));
});

test("every template is a valid workflow", () => {
  assert.ok(workflows.TEMPLATES.length >= 3);
  workflows.TEMPLATES.forEach((t) => assert.ok(workflows.validate(t), t.name));
});

// ---- compiled into a real LangGraph graph, with scripted agents
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0" };
test.afterEach(() => swarm.stopAll());

const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const get = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
const exited = (child) => new Promise((s) => (child.exitCode !== null ? s() : child.once("exit", s)));
async function run(d, steps, home) {
  workflows.save(d, { name: "t", steps }, { replace: true });
  const r = swarm.start(d, "Add clearDone", "practice", env, { workflow: "t", home: home || tmp() });
  await exited(r.child);
  return { id: r.id, r: swarm.read(d, r.id) };
}
async function answer(d, id, action, note) {
  const child = swarm.decide(d, id, action, note, env);
  await exited(child);
  return swarm.read(d, id);
}
const ran = (r) => r.agents.map((a) => a.agent);

test("prototype, check, stop for me, and only later integrate, test, approve", { skip, timeout: 180000 }, async () => {
  const d = await make();
  const before = get(d, "todo.js");
  let { id, r } = await run(d, [step("prototype", "a page that clears ticked todos"), step("check", "does it do the job"), step("ask", "Try the prototype"), step("build", "integrate it"), step("test"), step("check", "review the integration")]);

  assert.strictEqual(r.status, "waiting", r.error);
  assert.ok(r.parked && !r.active, "a paused workflow needs no running process");
  assert.deepStrictEqual(ran(r), ["step:0", "step:1"]);
  assert.strictEqual(r.approval.kind, "step");
  assert.strictEqual(r.approval.step, 2);
  assert.ok(fs.existsSync(path.join(r.approval.folder, "prototype.html")), "there is something to try");
  assert.ok(!fs.existsSync(path.join(d, "prototype.html")));
  assert.strictEqual(get(d, "todo.js"), before);

  r = await answer(d, id, "approve"); // a brand new process: this is "I came back tomorrow"
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r).slice(2), ["step:3", "step:4", "step:3", "step:4", "step:5"], "the failing test sends it back to the integrate step");
  assert.strictEqual(r.approval.kind, "final");
  assert.deepStrictEqual(r.approval.files.map((f) => f.file), ["tests/clear.test.js", "todo.js"], "the prototype itself is not deployed");
  assert.strictEqual(r.approval.tests.sandboxed, true);
  assert.strictEqual(get(d, "todo.js"), before);

  r = await answer(d, id, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  assert.match(get(d, "todo.js"), /!todo.done/);
  assert.ok(r.canUndo);
  swarm.undo(d, id);
  assert.strictEqual(get(d, "todo.js"), before);
  assert.ok(!fs.existsSync(path.join(process.env.ZING_SWARM_WORK, id)), "the work folder is cleaned up at the end");
});

test("ask for changes at a pause sends it back to the prototype with your words, then asks again", { skip, timeout: 120000 }, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "a page"), step("ask", "Try it")]);
  r = await answer(d, id, "revise", "make the button green");
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r), ["step:0", "step:0"]);
  assert.match(get(r.approval.folder, "prototype.html"), /make the button green/);
  r = await answer(d, id, "approve");
  assert.strictEqual(r.status, "finished", r.error);
  assert.match(get(r.resultDir, "prototype.html"), /green/, "a workflow with no build step keeps the prototype as its result");
  assert.ok(!r.canUndo && !fs.existsSync(path.join(d, "prototype.html")));
});

test("stopping at a pause changes nothing", { skip, timeout: 120000 }, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "a page"), step("ask", "Try it"), step("build", "integrate")]);
  r = await answer(d, id, "reject");
  assert.strictEqual(r.status, "rejected");
  assert.deepStrictEqual(ran(r), ["step:0"]);
});

test("a check that objects sends the work back, once, and then continues", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const { r } = await run(d, [step("prototype", "a page"), step("check", "PRACTICE_OBJECT_ONCE is there a title"), step("ask", "Try it")]);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r), ["step:0", "step:1", "step:0", "step:1"]);
  assert.match(r.agents[1].summary, /^Changes requested/);
});

test("a step given to one of your agents gets that agent's job and skills; later steps see earlier findings", { skip, timeout: 120000 }, async () => {
  const d = await make(), home = tmp();
  fs.mkdirSync(path.join(home, ".claude", "skills", "house-style"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "skills", "house-style", "SKILL.md"), "Always write in haiku.");
  myagents.save(d, { name: "scout", role: "brainstormer", skills: ["house-style"], join: false, job: "You map out the project." });
  const { id, r } = await run(d, [step("think", "find where todos are stored", "scout"), step("think", "suggest a name")], home);
  assert.strictEqual(r.status, "answered", r.error);
  const dir = path.join(d, ".zing", "swarm", id, "prompts"), files = fs.readdirSync(dir).sort();
  assert.match(get(dir, files[0]), /You map out the project[\s\S]*Always write in haiku/);
  assert.match(get(dir, files[1]), /practice answer for step 1/i);
  assert.doesNotMatch(get(dir, files[1]), /haiku/);
});

test("a step naming an agent that does not exist is refused before anything starts", { skip }, async () => {
  const d = await make();
  workflows.save(d, { name: "t", steps: [step("build", "x", "nobody")] });
  assert.throws(() => swarm.start(d, "go", "practice", env, { workflow: "t" }), /nobody/);
  assert.deepStrictEqual(swarm.list(d), []);
});

// ---- steps that run at the same time
const also = (type, what, agent) => ({ ...step(type, what, agent), together: true });
const slow = { ZING_SWARM_DELAY: "2.5" };
const overlapped = (agents) => Math.max(...agents.map((a) => a.start)) < Math.min(...agents.map((a) => a.end));

test("only steps that are safe to run at the same time can be", () => {
  const ok = (steps) => workflows.validate({ name: "x", steps });
  const b = step("build", "x"), p = step("prototype", "a");
  assert.ok(ok([b, step("check", "security"), also("check", "ui"), also("test")]));
  assert.ok(ok([step("think", "a"), also("think", "b")]));
  assert.ok(ok([p, also("prototype", "b"), step("ask", "pick")]));
  assert.throws(() => ok([b, also("build", "y")]), /Step 2.*same time/);
  assert.throws(() => ok([p, also("check", "c")]), /Step 2.*same time/);
  assert.throws(() => ok([b, step("ask", "look"), also("check", "c")]), /Step 3.*same time/);
  assert.throws(() => ok([also("think", "a")]), /Step 1.*no step above/);
  assert.throws(() => ok([b, step("test"), also("test")]), /Step 3.*once/);
  assert.throws(() => ok([b, step("check", "a"), also("check", "b"), also("check", "c"), also("check", "d")]), /Step 5.*3/);
  assert.throws(() => ok([p, also("prototype", "b"), b]), /Step 3.*pick/);
  assert.throws(() => ok([p, also("prototype", "b")]), /pick/);
});

test("checks marked to run together really overlap, and then the run continues once", { skip, timeout: 120000 }, async () => {
  const d = await make();
  workflows.save(d, { name: "t", steps: [step("prototype", "a page"), step("check", "security"), also("check", "wording"), also("check", "layout"), step("ask", "Try it")] });
  const s = swarm.start(d, "Add clearDone", "practice", slow, { workflow: "t", home: tmp() });
  await exited(s.child);
  const r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r).sort(), ["step:0", "step:1", "step:2", "step:3"]);
  assert.ok(overlapped(r.agents.filter((a) => a.agent !== "step:0")), "all three started before any of them finished");
  assert.strictEqual(r.approval.step, 4);
});

test("if any one of the parallel checks objects, the work goes back once and all of them look again", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const { r } = await run(d, [step("prototype", "a page"), step("check", "security"), also("check", "PRACTICE_OBJECT_ONCE title"), step("ask", "Try it")]);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r).filter((a) => a === "step:0").length, 2);
  assert.deepStrictEqual(ran(r).filter((a) => a === "step:1").length, 2);
  assert.deepStrictEqual(ran(r).filter((a) => a === "step:2").length, 2);
  assert.strictEqual(r.approval.step, 3);
});

test("tests can run alongside checks; a failing test sends the build back", { skip, timeout: 180000 }, async () => {
  const d = await make();
  const { r } = await run(d, [step("build", "add it"), step("test"), also("check", "is it tidy")]);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r).filter((a) => a === "step:0").length, 2);
  assert.strictEqual(r.approval.kind, "final");
  assert.match(r.approval.tests.output, /pass/);
  assert.strictEqual(r.approval.tests.sandboxed, true);
});

test("a race: two prototypes at once in separate copies, you pick one, and only that one is integrated", { skip, timeout: 180000 }, async () => {
  const d = await make();
  workflows.save(d, { name: "t", steps: [step("prototype", "plain version"), also("prototype", "fancy version"), step("ask", "Which do you like?"), step("build", "integrate it")] });
  const s = swarm.start(d, "Add clearDone", "practice", slow, { workflow: "t", home: tmp() });
  await exited(s.child);
  let r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.ok(overlapped(r.agents));
  const [a, b] = r.approval.options;
  assert.deepStrictEqual([a.step, b.step], [0, 1]);
  assert.notStrictEqual(a.folder, b.folder);
  assert.match(get(a.folder, "prototype.html"), /plain version/);
  assert.doesNotMatch(get(a.folder, "prototype.html"), /fancy/);
  assert.match(get(b.folder, "prototype.html"), /fancy version/);

  assert.throws(() => swarm.decide(d, s.id, "approve", "", env), /which one/i);
  assert.throws(() => swarm.decide(d, s.id, "approve", "", env, 7), /which one/i);

  // ask for changes to one of them: only that one is redone, and both are offered again
  await exited(swarm.decide(d, s.id, "revise", "make the button green", env, 1));
  r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(ran(r).filter((x) => x === "step:0").length, 1);
  assert.deepStrictEqual(ran(r).filter((x) => x === "step:1").length, 2);
  assert.strictEqual(r.approval.options.length, 2);
  assert.match(get(r.approval.options[1].folder, "prototype.html"), /green/);
  assert.doesNotMatch(get(r.approval.options[0].folder, "prototype.html"), /green/);

  await exited(swarm.decide(d, s.id, "approve", "", env, 1));
  r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.approval.kind, "final");
  const prompts = path.join(d, ".zing", "swarm", s.id, "prompts");
  const build = get(prompts, fs.readdirSync(prompts).find((f) => f.includes("step-3")));
  assert.match(build, /\.claude\/prototype/);
  assert.doesNotMatch(build, /Step 1 \(prototype\)/, "the builder is not told about the option that lost");
});

test("a race with no build step keeps the prototype you picked as the result", { skip, timeout: 120000 }, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "plain version"), also("prototype", "fancy version"), step("ask", "Which?")]);
  await exited(swarm.decide(d, id, "approve", "", env, 0));
  r = swarm.read(d, id);
  assert.strictEqual(r.status, "finished", r.error);
  assert.match(get(r.resultDir, "prototype.html"), /plain version/);
  assert.doesNotMatch(get(r.resultDir, "prototype.html"), /fancy/);
});
