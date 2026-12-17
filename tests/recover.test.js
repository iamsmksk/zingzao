// Try-out steps, retry from where it stopped, errors sorted by type, handoff messages, and agents asking for help.
// Real LangGraph graphs with scripted practice agents; failures are injected with ZING_SWARM_FAIL.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const workflows = require("../extension/workflows");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rec-"));
const step = (type, what) => ({ type, do: what || "", agent: "" });
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 180000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
const failing = (agent, error, times = 1) => ({ ...env, ZING_SWARM_FAIL: JSON.stringify({ agent, error, times }) });
test.afterEach(() => swarm.stopAll());

const make = async () => { const d = path.join(tmp(), "p"); await demo.create(d); return d; };
const get = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(d, steps, e = env) {
  workflows.save(d, { name: "t", steps }, { replace: true });
  const r = swarm.start(d, "Add clearDone", "practice", e, { workflow: "t", home: tmp() });
  await exited(r.child);
  return { id: r.id, r: swarm.read(d, r.id) };
}
async function answer(d, id, action, note) {
  await exited(swarm.decide(d, id, action, note, env));
  return swarm.read(d, id);
}
async function again(d, id, e = env) {
  await exited(swarm.retry(d, id, e));
  return swarm.read(d, id);
}
async function until(d, id, ok) {
  for (let i = 0; i < 300; i++) { const r = swarm.read(d, id); if (ok(r)) return r; await sleep(300); }
  assert.fail("never got there: " + JSON.stringify(swarm.read(d, id)).slice(0, 1500));
}
const ran = (r) => r.agents.map((a) => a.agent);
const prompts = (d, id) => { const dir = path.join(d, ".zing", "swarm", id, "prompts"); return fs.readdirSync(dir).sort().map((f) => ({ name: f, text: get(dir, f) })); };

// ---- retry from where it stopped
test("a workflow that fails at step 2 is retried from step 2; step 1 is not done again", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("think", "look around"), step("prototype", "a page")], failing("step:1", "something odd happened"));
  assert.strictEqual(r.status, "failed");
  assert.strictEqual(r.errorKind, "other");
  assert.ok(r.canRetry);
  r = await again(d, id);
  assert.strictEqual(r.status, "finished", r.error);
  assert.strictEqual(r.error, "");
  assert.deepStrictEqual(ran(r), ["step:0", "step:1", "step:1"]);
  assert.ok(!r.canRetry);
  assert.ok(!fs.existsSync(path.join(process.env.ZING_SWARM_WORK, id)), "the work folder is cleaned up once it finishes");
});

test("the normal swarm can be retried too: the builder's work survives a reviewer failure", opts, async () => {
  const d = await make();
  const s = swarm.start(d, "Add clearDone", "practice", failing("reviewer", "something odd happened"), {});
  await exited(s.child);
  let r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "failed", r.error);
  assert.ok(r.canRetry);
  const builds = ran(r).filter((a) => a === "builder").length;
  const child = swarm.retry(d, s.id, env);
  r = await until(d, s.id, (x) => x.status === "waiting");
  assert.strictEqual(ran(r).filter((a) => a === "builder").length, builds);
  swarm.decide(d, s.id, "approve", "", env);
  await exited(child);
  r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "deployed", r.error);
  assert.match(get(d, "todo.js"), /!todo.done/);
});

test("a run that was stopped halfway can be picked up again", opts, async () => {
  const d = await make();
  workflows.save(d, { name: "t", steps: [step("think", "look around"), step("prototype", "a page")] }, { replace: true });
  const s = swarm.start(d, "Add clearDone", "practice", { ...env, ZING_SWARM_DELAY: "6" }, { workflow: "t", home: tmp() });
  await until(d, s.id, (x) => x.agents.some((a) => a.agent === "step:1"));
  swarm.stop(s.id);
  await exited(s.child);
  let r = await until(d, s.id, (x) => x.status === "stopped");
  assert.ok(r.canRetry);
  r = await again(d, s.id);
  assert.strictEqual(r.status, "finished", r.error);
  assert.strictEqual(ran(r).filter((a) => a === "step:0").length, 1);
});

test("there is nothing to retry when a deploy was refused or the run finished", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("think", "look around")]);
  assert.ok(!r.canRetry);
  assert.throws(() => swarm.retry(d, id, env), /nothing to retry/i);
  ({ id, r } = await run(d, [step("build", "add it")]));
  assert.strictEqual(r.approval.kind, "final", r.error);
  fs.appendFileSync(path.join(d, "todo.js"), "\n// I edited this myself while waiting\n");
  r = await answer(d, id, "approve");
  assert.strictEqual(r.status, "failed");
  assert.match(r.error, /changed in your folder/);
  assert.ok(!r.canRetry);
});

// ---- errors sorted by type
test("a timeout is retried by itself", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "look around")], failing("step:0", "no answer (timed out after 10 minutes?)"));
  assert.strictEqual(r.status, "answered", r.error);
  assert.match(r.agents[0].log.join("\n"), /took too long.*trying again/i);
});

test("a busy server is waited out", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "look around")], failing("step:0", "API Error: 529 overloaded_error", 2));
  assert.strictEqual(r.status, "answered", r.error);
  assert.match(r.agents[0].log.join("\n"), /busy/i);
});

test("a timeout that keeps happening gives up, and can be retried later", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "look around")], failing("step:0", "no answer (timed out after 10 minutes?)", 9));
  assert.strictEqual(r.status, "failed");
  assert.strictEqual(r.errorKind, "slow");
  assert.ok(r.canRetry);
});

test("a used-up plan limit is not retried by itself, and says so plainly", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "look around")], failing("step:0", "Claude usage limit reached. Your limit will reset at 5pm"));
  assert.strictEqual(r.status, "failed");
  assert.strictEqual(r.errorKind, "limit");
  assert.match(r.error, /limit/i);
  assert.match(r.error, /reset at 5pm/);
  assert.ok(r.canRetry);
});

test("being signed out is named as that", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "look around")], failing("step:0", "Invalid API key · Please run /login"));
  assert.strictEqual(r.errorKind, "login");
  assert.match(r.error, /sign in/i);
});

// ---- the handoff message
test("every working agent leaves the same handoff, with the files it really touched, and the next agent gets it", opts, async () => {
  const d = await make();
  const { id, r } = await run(d, [step("prototype", "a page"), step("check", "is it good"), step("ask", "Try it")]);
  assert.strictEqual(r.status, "waiting", r.error);
  const h = r.agents[0].handoff;
  assert.deepStrictEqual(Object.keys(h).sort(), ["assumed", "did", "files", "risks", "unsure", "verified"]);
  assert.match(h.did, /prototype\.html/);
  assert.deepStrictEqual(h.files, ["prototype.html"]);
  assert.ok(h.assumed.length && h.unsure.length);
  const check = prompts(d, id).find((p) => p.name.includes("step-1"));
  assert.match(check.text, /What it assumed:/);
  assert.match(check.text, /What it is not sure about:/);
});

test("an agent that answers in free text still produces a handoff", opts, async () => {
  const d = await make();
  const { r } = await run(d, [step("think", "PRACTICE_FREE_TEXT look around")]);
  assert.strictEqual(r.status, "answered", r.error);
  assert.match(r.agents[0].handoff.did, /just some words/);
  assert.deepStrictEqual(r.agents[0].handoff.assumed, []);
});

test("in the normal swarm the reviewer is told what the builder assumed", opts, async () => {
  const d = await make();
  const s = swarm.start(d, "Add clearDone", "practice", env, {});
  const r = await until(d, s.id, (x) => x.status === "waiting");
  assert.ok(r.agents.find((a) => a.agent === "builder").handoff.files.includes("todo.js"));
  assert.match(prompts(d, s.id).find((p) => p.name.endsWith("-reviewer.txt")).text, /What it assumed:/);
});

// ---- asking for help
test("an agent that is blocked asks another agent first, and carries on without bothering you", opts, async () => {
  const d = await make();
  const { id, r } = await run(d, [step("prototype", "PRACTICE_BLOCK_HELPER a page")]);
  assert.strictEqual(r.status, "finished", r.error);
  assert.match(r.agents[0].log.join("\n"), /Asking another agent/);
  assert.ok(prompts(d, id).some((p) => /Another agent looked and answered/.test(p.text)));
  assert.ok(fs.existsSync(path.join(r.resultDir, "prototype.html")));
});

test("if no agent knows, the question comes to you, and your answer goes back to the agent", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "PRACTICE_BLOCK_PERSON a page")]);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.ok(r.parked);
  assert.strictEqual(r.approval.kind, "question");
  assert.match(r.approval.question, /What colour/);
  r = await answer(d, id, "revise", "make it teal");
  assert.strictEqual(r.status, "finished", r.error);
  assert.match(get(r.resultDir, "prototype.html"), /make it teal/);
});

test("you can tell it to decide for itself, or stop the run", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "PRACTICE_BLOCK_PERSON a page")]);
  r = await answer(d, id, "approve");
  assert.strictEqual(r.status, "finished", r.error);
  ({ id, r } = await run(d, [step("prototype", "PRACTICE_BLOCK_PERSON a page")]));
  r = await answer(d, id, "reject");
  assert.strictEqual(r.status, "rejected");
});

test("the normal swarm's builder can ask you too", opts, async () => {
  const d = await make();
  const s = swarm.start(d, "Add clearDone PRACTICE_BLOCK_PERSON", "practice", env, {});
  let r = await until(d, s.id, (x) => x.status === "waiting");
  assert.strictEqual(r.approval.kind, "question");
  assert.ok(!ran(r).includes("tester"), "nothing is tested while a question is open");
  swarm.decide(d, s.id, "revise", "teal", env);
  r = await until(d, s.id, (x) => x.status === "waiting" && x.approval.kind === "final");
  assert.strictEqual(ran(r).filter((a) => a === "planner").length, 1);
  swarm.decide(d, s.id, "reject", "", env);
  await exited(s.child);
});

// ---- try-out: a throwaway experiment that answers "will this work?"
test("a try-out really runs its experiment, keeps the verdict and throws the code away", opts, async () => {
  const d = await make();
  const { id, r } = await run(d, [step("tryout", "can we multiply in node"), step("think", "plan the real thing")]);
  assert.strictEqual(r.status, "answered", r.error);
  const all = prompts(d, id);
  assert.ok(all.some((p) => /six times seven is 42/.test(p.text)), "the verdict is written after seeing real output");
  assert.match(r.agents[0].summary, /^It works/);
  assert.match(all[all.length - 1].text, /try-out\)[\s\S]*It works/);
  assert.ok(!fs.existsSync(path.join(d, "tryout")));
  assert.match(get(path.join(d, ".zing", "swarm", id), "tryout-0.md"), /It works/);
});

test("a try-out that says no stops before anything is built, and you decide", opts, async () => {
  const d = await make();
  const steps = [step("tryout", "PRACTICE_TRYOUT_NO can we do it offline"), step("build", "add it")];
  let { id, r } = await run(d, steps);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.approval.kind, "question");
  assert.strictEqual(r.approval.tryout, true);
  assert.match(r.approval.question, /won't work/i);
  assert.deepStrictEqual(ran(r), ["step:0"]);
  r = await answer(d, id, "approve"); // "build it anyway"
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.approval.kind, "final");
  assert.ok(ran(r).includes("step:1"));
  ({ id, r } = await run(d, steps));
  r = await answer(d, id, "reject");
  assert.strictEqual(r.status, "rejected");
  assert.deepStrictEqual(ran(r), ["step:0"]);
});

test("try-out is a step you can put in a workflow, on its own, and there is a template for it", () => {
  assert.ok(workflows.TYPES.includes("tryout"));
  const ok = (steps) => workflows.validate({ name: "x", steps });
  assert.ok(ok([step("tryout", "will it work"), step("build", "x")]));
  assert.throws(() => ok([step("think", "a"), { ...step("tryout", "b"), together: true }]), /same time/);
  assert.throws(() => ok([step("tryout", "a"), step("check", "b")]), /nothing to check/);
  const t = workflows.TEMPLATES.find((x) => x.name === "try-before-building");
  assert.strictEqual(workflows.validate(t).steps[0].type, "tryout");
});
