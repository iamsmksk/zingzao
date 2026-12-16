// Try again differently: rerun a swarm from one agent, with a new instruction, and keep whichever version is better.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const trail = require("../extension/trail");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "whatif-"));
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 240000 };
test.afterEach(() => swarm.stopAll());
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
async function until(d, id, ok) {
  for (let i = 0; i < 300; i++) { const r = swarm.read(d, id); if (ok(r)) return r; await new Promise((s) => setTimeout(s, 300)); }
  assert.fail("never got there: " + JSON.stringify(swarm.read(d, id)).slice(0, 1500));
}
const waiting = (d, id) => until(d, id, (x) => x.status === "waiting");
const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
async function first(d) {
  const s = swarm.start(d, "Add a clearDone function, with a test", "practice", env);
  await waiting(d, s.id);
  return s;
}
const who = (r) => r.agents.map((a) => a.agent);
const todo = (d) => fs.readFileSync(path.join(d, "todo.js"), "utf8");

test("trying the builder again reruns it and everyone after it, and nobody before it", opts, async () => {
  const d = await make(), a = await first(d), before = todo(d);
  const b = swarm.whatif(d, a.id, { agent: "builder", note: "keep it under ten lines" }, env);
  const r = await waiting(d, b.id);
  assert.ok(!who(r).some((x) => x.startsWith("brainstorm") || x === "planner"), who(r).join());
  assert.strictEqual(who(r)[0], "builder");
  assert.ok(who(r).includes("reviewer"));
  assert.deepStrictEqual([r.whatif.from, r.whatif.agent, r.whatif.note], [a.id, "builder", "keep it under ten lines"]);
  assert.match(swarm.told(d, b.id, "builder"), /done differently[\s\S]*keep it under ten lines/);
  assert.match(swarm.told(d, b.id, "reviewer"), /keep it under ten lines/, "the reviewer is told, so it does not mark the change down for it");
  assert.doesNotMatch(swarm.told(d, b.id, "reviewer"), /wants your step done differently/);
  assert.strictEqual(todo(d), before, "nothing reaches the project before you approve");
  assert.strictEqual(swarm.read(d, a.id).status, "waiting", "the original is still there to compare with");
});

test("the second builder starts from the files as they were, not on top of the first one's code", opts, async () => {
  const d = await make(), a = await first(d);
  const saved = fs.readFileSync(path.join(d, ".zing", "swarm", a.id, "points", "builder", "files", "todo.js"), "utf8");
  assert.doesNotMatch(saved, /clearDone/);
});

test("trying only the reviewer again runs only the reviewer, on the same code", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "reviewer", note: "be strict about names" }, env);
  const r = await waiting(d, b.id);
  assert.deepStrictEqual(who(r), ["reviewer"]);
  assert.strictEqual(fs.readFileSync(path.join(r.resultDir, "todo.js"), "utf8"), fs.readFileSync(path.join(swarm.read(d, a.id).resultDir, "todo.js"), "utf8"));
});

test("a note for one brainstormer goes to that one only", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "brainstorm-user", note: "think about phones" }, env);
  const r = await waiting(d, b.id);
  assert.ok(who(r).includes("planner"));
  assert.match(swarm.told(d, b.id, "brainstorm-user"), /wants your step done differently[\s\S]*think about phones/);
  assert.doesNotMatch(swarm.told(d, b.id, "brainstorm-risk"), /wants your step done differently/);
});

test("keeping the new version adds it and turns the original down by itself", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "builder", note: "add a comment at the top" }, env);
  await waiting(d, b.id);
  swarm.decide(d, b.id, "approve", "", env);
  await exited(b.child);
  assert.strictEqual(swarm.read(d, b.id).status, "deployed");
  assert.match(todo(d), /clearDone/);
  swarm.settle(d);
  await exited(a.child);
  assert.strictEqual(swarm.read(d, a.id).status, "rejected");
});

test("keeping the original turns the new version down", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "reviewer", again: true }, env);
  await waiting(d, b.id);
  swarm.decide(d, a.id, "approve", "", env);
  await exited(a.child);
  swarm.settle(d);
  await exited(b.child);
  assert.strictEqual(swarm.read(d, b.id).status, "rejected");
});

test("run it again unchanged adds no instruction at all", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "builder", again: true }, env);
  await waiting(d, b.id);
  assert.doesNotMatch(swarm.told(d, b.id, "builder"), /done differently/);
});

test("a skill picked under Advanced is given to that agent only", opts, async () => {
  const d = await make(), home = tmp();
  fs.mkdirSync(path.join(home, ".claude", "skills", "tiny"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "skills", "tiny", "SKILL.md"), "---\nname: tiny\ndescription: small code\n---\nWRITE VERY SMALL FUNCTIONS\n");
  const a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "builder", skill: "tiny", model: "haiku" }, env, home);
  const r = await waiting(d, b.id);
  assert.match(swarm.told(d, b.id, "builder"), /WRITE VERY SMALL FUNCTIONS/);
  assert.doesNotMatch(swarm.told(d, b.id, "reviewer"), /WRITE VERY SMALL FUNCTIONS/);
  assert.strictEqual(r.whatif.model, "haiku");
});

test("a new version can itself be tried again", opts, async () => {
  const d = await make(), a = await first(d);
  const b = swarm.whatif(d, a.id, { agent: "builder", note: "one" }, env);
  await waiting(d, b.id);
  const c = swarm.whatif(d, b.id, { agent: "reviewer", note: "two" }, env);
  const r = await waiting(d, c.id);
  assert.strictEqual(r.whatif.root, a.id);
});

test("what cannot be tried again says why, and nothing is started", opts, async () => {
  const d = await make(), a = await first(d), n = () => swarm.list(d).length;
  assert.throws(() => swarm.whatif(d, a.id, { agent: "builder" }, env), /what should be different/i);
  assert.throws(() => swarm.whatif(d, a.id, { agent: "tester", note: "x" }, env), /not an agent you can try again/);
  assert.throws(() => swarm.whatif(d, a.id, { agent: "../../x", note: "x" }, env), /not an agent you can try again/);
  assert.throws(() => swarm.whatif(d, a.id, { agent: "builder", model: "--dangerously" }, env), /model/i);
  assert.throws(() => swarm.whatif(d, a.id, { agent: "builder", skill: "no-such-skill" }, env, tmp()), /not installed/);
  assert.strictEqual(n(), 1);
  swarm.decide(d, a.id, "approve", "", env);
  await exited(a.child);
  assert.throws(() => swarm.whatif(d, a.id, { agent: "builder", note: "x" }, env), /Undo/);
  swarm.undo(d, a.id);
  fs.rmSync(path.join(d, ".zing", "swarm", a.id, "points"), { recursive: true });
  assert.throws(() => swarm.whatif(d, a.id, { agent: "builder", note: "x" }, env), /no saved starting point/);
  assert.strictEqual(n(), 1);
});

test("a rejected run can be tried again", opts, async () => {
  const d = await make(), a = await first(d);
  swarm.decide(d, a.id, "reject", "", env);
  await exited(a.child);
  const b = swarm.whatif(d, a.id, { agent: "planner", note: "fewer tasks" }, env);
  const r = await waiting(d, b.id);
  assert.strictEqual(who(r)[0], "planner");
});

test("a ticket stays with the agents while a new version is waiting, and closes when that version is kept", opts, async () => {
  const d = await make();
  const t = trail.add(d, { kind: "bug", title: "no way to clear ticked todos", by: "you" }).id;
  const a = swarm.give(d, t, "practice", env);
  await waiting(d, a.id);
  const b = swarm.whatif(d, a.id, { agent: "builder", note: "shorter" }, env);
  await waiting(d, b.id);
  swarm.decide(d, a.id, "reject", "", env);
  await exited(a.child);
  swarm.settle(d);
  assert.deepStrictEqual(trail.claims(d).map((c) => c.by), ["swarm"]);
  swarm.decide(d, b.id, "approve", "", env);
  await exited(b.child);
  swarm.settle(d);
  assert.strictEqual(trail.states(d)[t], "fixed");
  assert.strictEqual(trail.claims(d).length, 0);
});
