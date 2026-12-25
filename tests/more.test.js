// Memory between runs, the chat-or-swarm suggestion, and team builds (several builders at once).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const workflows = require("../extension/workflows");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const suggest = require("../extension/whereto");
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? {} : orig.call(this, r, ...a); };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "more-"));
const step = (type, what) => ({ type, do: what || "", agent: "" });
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const opts = { skip, timeout: 180000 };
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0" };
test.afterEach(() => swarm.stopAll());

// These workflows only build, so there is no test step. That is allowed here on purpose: the tests below are about team building.
const make = async () => {
  const d = path.join(tmp(), "p"); await demo.create(d);
  const f = path.join(d, ".zing", "harness.json"), c = JSON.parse(fs.readFileSync(f, "utf8"));
  c.allowUntested = true; fs.writeFileSync(f, JSON.stringify(c));
  return d;
};
const get = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));
async function run(d, steps, e = env, goal = "Add clearDone") {
  workflows.save(d, { name: "t", steps }, { replace: true });
  const r = swarm.start(d, goal, "practice", e, { workflow: "t", home: tmp() });
  await exited(r.child);
  return { id: r.id, r: swarm.read(d, r.id) };
}
async function answer(d, id, action, note) {
  await exited(swarm.decide(d, id, action, note, env));
  return swarm.read(d, id);
}
const ran = (r) => r.agents.map((a) => a.agent);
const prompts = (d, id) => { const dir = path.join(d, ".zing", "swarm", id, "prompts"); return fs.readdirSync(dir).sort().map((f) => ({ name: f, text: get(dir, f) })); };
function past(d, id, events) {
  const dir = path.join(d, ".zing", "swarm", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "events.jsonl"), events.map((e, i) => JSON.stringify({ t: 1000 + i, ...e })).join("\n") + "\n");
}
const HEADING = /What happened in earlier agent runs in this project/;

// ---- memory between runs
test("the first run in a project is told nothing about earlier runs", opts, async () => {
  const d = await make();
  const { id, r } = await run(d, [step("think", "look around")]);
  assert.strictEqual(r.status, "answered", r.error);
  assert.ok(prompts(d, id).every((p) => !HEADING.test(p.text)));
  assert.strictEqual(r.memory, "");
});

test("a later run is told what you asked to change and what you rejected", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("prototype", "a page"), step("ask", "Try it")], env, "Make a dark mode switch");
  r = await answer(d, id, "revise", "never use bright purple");
  r = await answer(d, id, "reject");
  assert.strictEqual(r.status, "rejected");
  const second = await run(d, [step("think", "look around")], env, "Add a footer");
  assert.strictEqual(second.r.status, "answered", second.r.error);
  const p = prompts(d, second.id)[0].text;
  assert.match(p, HEADING);
  assert.match(p, /Make a dark mode switch/);
  assert.match(p, /never use bright purple/);
  assert.match(p, /rejected/);
  assert.match(second.r.memory, /never use bright purple/, "and you can see what they were told");
});

test("what a try-out found, your answers and failed tests are remembered; timeouts, plan limits and other runners are not", opts, async () => {
  const d = await make();
  past(d, "run-aaaaaa1", [
    { type: "run-start", goal: "Sync todos", runner: "practice" },
    { type: "agent-start", agent: "step:0", title: "1. Try-out" },
    { type: "agent-end", agent: "step:0", status: "done", summary: "It won't work. There is no server to sync with." },
    { type: "approval", kind: "question", question: "Which port should it use?" },
    { type: "decision", action: "revise", note: "always port 4321" },
    { type: "tests", ok: false, tail: "AssertionError: ids must be unique" },
    { type: "run-end", status: "gave-up" },
  ]);
  past(d, "run-aaaaaa2", [
    { type: "run-start", goal: "Ran out of plan", runner: "practice" },
    { type: "run-end", status: "failed", kind: "limit", error: "usage limit" },
  ]);
  past(d, "run-aaaaaa3", [
    { type: "run-start", goal: "A real Claude job", runner: "claude" },
    { type: "decision", action: "revise", note: "real runs only" },
    { type: "run-end", status: "deployed" },
  ]);
  const { id } = await run(d, [step("think", "look around")]);
  const p = prompts(d, id)[0].text;
  assert.match(p, /There is no server to sync with/);
  assert.match(p, /Which port should it use\?[\s\S]*always port 4321/);
  assert.match(p, /ids must be unique/);
  assert.doesNotMatch(p, /Ran out of plan|usage limit/);
  assert.doesNotMatch(p, /real runs only|A real Claude job/);
});

// ---- chat or swarm?
test("the suggestion picks the obvious place for a task", () => {
  const cases = {
    "why is this button not working?": "chat",
    "what does clearDone do": "chat",
    "explain todo.js to me": "chat",
    "make the Add button green": "chat",
    "rename addTodo to createTodo": "chat",
    "fix the typo in the heading": "chat",
    "is it possible to sync my todos between my phone and laptop": "try-before-building",
    "not sure if we can read PDFs in the browser": "try-before-building",
    "show me two ways the empty screen could look": "race-two-ideas",
    "give me a couple of options for the homepage design": "race-two-ideas",
    "add tests to all 15 modules": "big-job",
    "migrate every component to the new button style": "big-job",
    "update 20 files to use the new api client": "big-job",
    "save my todos so they are still there after a refresh": "swarm",
    "add dark mode, with tests": "swarm",
    "can you add a login page": "swarm",
  };
  for (const [task, where] of Object.entries(cases)) assert.strictEqual(suggest(task).to, where, task);
});

test("no suggestion until there is something to go on, and every suggestion says why", () => {
  assert.strictEqual(suggest(""), null);
  assert.strictEqual(suggest("  add"), null);
  for (const t of ["why is it broken", "add dark mode, with tests", "add tests to all 15 modules"]) assert.ok(suggest(t).why.length > 20);
});

test("the hub page carries the same suggestion code", () => {
  assert.ok(require("../extension/hubpanel").page("n").includes(suggest.toString()));
});

// ---- team build
test("team build is a step, with a template, and counts as writing", () => {
  assert.ok(workflows.TYPES.includes("team"));
  const ok = (steps) => workflows.validate({ name: "x", steps });
  assert.ok(ok([step("team", "update every page"), step("test"), step("check", "is it consistent")]));
  assert.throws(() => ok([step("team", "a"), { ...step("team", "b"), together: true }]), /same time/);
  assert.strictEqual(workflows.validate(workflows.TEMPLATES.find((t) => t.name === "big-job")).steps[0].type, "team");
});

test("several builders work at the same time and their work is put together", opts, async () => {
  const d = await make();
  workflows.save(d, { name: "t", steps: [step("team", "write three notes")] });
  const s = swarm.start(d, "Three notes", "practice", { ...env, ZING_SWARM_DELAY: "2.5" }, { workflow: "t", home: tmp() });
  await exited(s.child);
  let r = swarm.read(d, s.id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.approval.kind, "final");
  assert.deepStrictEqual(r.approval.files.map((f) => f.file), ["notes/one.txt", "notes/three.txt", "notes/two.txt"]);
  const parts = r.agents.filter((a) => a.agent.startsWith("step:0:part:"));
  assert.strictEqual(parts.length, 3);
  assert.ok(Math.max(...parts.map((a) => a.start)) < Math.min(...parts.map((a) => a.end)), "they overlapped");
  assert.ok(!fs.existsSync(path.join(d, "notes")), "nothing is in the project before you approve");
  r = await answer(d, s.id, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  assert.strictEqual(get(d, "notes/two.txt"), "two\n");
});

test("if two builders touch the same file, the second redoes its part on top of the first", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("team", "PRACTICE_OVERLAP write notes")]);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.match(r.agents.find((a) => a.agent === "step:0").log.join("\n"), /same file.*notes\/shared\.txt/i);
  const redo = prompts(d, id).find((p) => /Another builder already changed/.test(p.text));
  assert.ok(redo);
  r = await answer(d, id, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  assert.strictEqual(get(d, "notes/shared.txt"), "one\ntwo\n", "neither builder's work was lost");
});

test("if one builder fails, Retry reruns only that builder", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("team", "write three notes")], { ...env, ZING_SWARM_FAIL: JSON.stringify({ agent: "step:0:part:1", error: "something odd happened", times: 1 }) });
  assert.strictEqual(r.status, "failed");
  assert.ok(r.canRetry);
  await exited(swarm.retry(d, id, env));
  r = swarm.read(d, id);
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual(r.approval.files.map((f) => f.file), ["notes/one.txt", "notes/three.txt", "notes/two.txt"]);
  const count = (k) => ran(r).filter((a) => a === "step:0:part:" + k).length;
  assert.deepStrictEqual([count(0), count(1), count(2)], [1, 2, 1]);
});

test("asking for changes after a team build goes to one builder; the job is not split again", opts, async () => {
  const d = await make();
  let { id, r } = await run(d, [step("team", "write three notes")]);
  r = await answer(d, id, "revise", "add a full stop to each");
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(ran(r).filter((a) => a.includes(":part:")).length, 3);
  assert.strictEqual(ran(r).filter((a) => a === "step:0").length, 2);
});
