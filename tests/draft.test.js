// Draft runs: only part of the team works (ideas, a plan, or a spec), nothing is built, and the answer can be saved or carried on in chat.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const trail = require("../extension/trail");
const cardmeta = require("../extension/cardmeta");
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? {} : orig.call(this, r, ...a); };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "draft-"));
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 240000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
test.afterEach(() => swarm.stopAll());

const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
const snapshot = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => !f.startsWith(".zing") && !f.includes("node_modules")).sort().join("|");
async function draft(d, kind, goal = "Add clearDone", extra = {}) {
  const r = swarm.start(d, goal, "practice", env, { cardAgents: extra.cardDebate ? ["brainstorm", "debate"] : PRESET[kind] });
  await exited(r.child);
  return { id: r.id, r: swarm.read(d, r.id) };
}
const PRESET = { ideas: ["brainstorm"], plan: ["brainstorm", "planner"], spec: ["brainstorm", "planner", "spec"] };
const names = (r) => r.agents.map((a) => a.agent);

test("brainstorm only: the three brainstormers answer, and nobody plans, builds, tests or reviews", opts, async () => {
  const d = await make(), before = snapshot(d);
  const { r } = await draft(d, "ideas");
  assert.strictEqual(r.status, "answered", r.error);
  assert.strictEqual(r.draft, "ideas");
  assert.deepStrictEqual(names(r).filter((n) => n.startsWith("brainstorm")).length, 3);
  for (const n of ["planner", "builder", "tester", "reviewer", "bugfixer"]) assert.ok(!names(r).includes(n), n + " ran");
  assert.match(r.answer, /^For: Add clearDone[\s\S]*Ideas:/);
  assert.match(r.answer, /Brainstormer: simplest/);
  assert.strictEqual(snapshot(d), before, "nothing in the project changed");
  assert.strictEqual(r.canUndo, false);
});

test("plan only: brainstorm and plan, then the plan is the answer", opts, async () => {
  const d = await make(), before = snapshot(d);
  const { r } = await draft(d, "plan");
  assert.strictEqual(r.status, "answered", r.error);
  assert.ok(names(r).includes("planner"));
  for (const n of ["builder", "tester", "reviewer"]) assert.ok(!names(r).includes(n), n + " ran");
  assert.match(r.answer, /^For: Add clearDone[\s\S]*Plan:/);
  assert.match(r.answer, /- Add clearDone\(todos\) \(todo\.js\)/);
  assert.strictEqual(snapshot(d), before);
});

test("spec only: brainstorm, plan and a spec writer, then the spec is the answer", opts, async () => {
  const d = await make(), before = snapshot(d);
  const { r } = await draft(d, "spec");
  assert.strictEqual(r.status, "answered", r.error);
  assert.ok(names(r).includes("planner:spec"));
  assert.ok(!names(r).includes("builder"));
  assert.match(r.answer, /^For: Add clearDone[\s\S]*Spec:/);
  assert.match(r.answer, /## How we will know it is done/);
  assert.strictEqual(snapshot(d), before);
});

test("the debate still happens before a brainstorm-only run ends", opts, async () => {
  const d = await make();
  const { r } = await draft(d, "ideas", "Add clearDone", { cardDebate: true });
  assert.strictEqual(r.status, "answered", r.error);
  assert.ok(names(r).includes("brainstorm-debate"));
  assert.match(r.answer, /disagree|agree/i);
});

test("a short team, a single agent or a workflow ignores the draft setting", opts, async () => {
  const d = await make();
  const r = swarm.start(d, "Add clearDone", "practice", env, { cardAgents: PRESET.plan, quick: true });
  assert.ok(!fs.existsSync(path.join(d, ".zing", "swarm", r.id, "agents.txt")));
  swarm.stopAll();
});

test("a task whose agents only drafted something gets one note, goes back to To do, and the draft can be saved and attached", opts, async () => {
  const d = await make();
  const id = trail.add(d, { kind: "bug", title: "clearing ticked todos does nothing", by: "you" }).id;
  const r = swarm.give(d, id, "practice", env, { cardAgents: PRESET.plan, home: tmp() });
  await exited(r.child);
  assert.strictEqual(swarm.read(d, r.id).status, "answered");
  swarm.settle(d); swarm.settle(d);
  const notes = cardmeta.get(d, id).notes.filter((n) => /drafted a plan/.test(n.text));
  assert.strictEqual(notes.length, 1, "one note, even after settling twice");
  assert.strictEqual(trail.states(d)[id] || "open", "open", "the task is still to do");
  assert.strictEqual(trail.claims(d).filter((c) => c.target === id && c.by === "swarm").length, 0, "and no longer held by the agents");
  const saved = swarm.saveDraft(d, r.id);
  assert.match(saved.rel, /^docs\/drafts\/plan-clearing-ticked-todos-does-nothing-[a-z0-9]{4}\.md$/);
  assert.match(fs.readFileSync(path.join(d, saved.rel), "utf8"), /^For:[\s\S]*Plan:/);
  cardmeta.attach(d, id, saved.rel);
  assert.deepStrictEqual(cardmeta.get(d, id).attached, [saved.rel]);
  assert.match(cardmeta.specText(d, id), /docs\/drafts\/plan-/, "the next full run is told to read it first");
});

test("only a finished draft can be saved", opts, async () => {
  const d = await make();
  const r = swarm.start(d, "Add clearDone", "practice", env);
  assert.throws(() => swarm.draftFile(d, r.id), /no draft to save/);
  swarm.stopAll();
});
