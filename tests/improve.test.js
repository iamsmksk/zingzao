// Improve an agent: try a small change to its job, compare real results blind, keep it only if it is clearly better.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const improve = require("../extension/improve");
const myagents = require("../extension/myagents");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "improve-"));
const base = { wins: 0, losses: 0, ties: 0, passOld: 0, passNew: 0, lenOld: 100, lenNew: 100 };
const rig = () => {
  const d = tmp();
  myagents.save(d, { name: "fixer", role: "builder", skills: [], join: false, job: "Make small fixes. Always add a test." });
  return d;
};
// Fake trials and judges: no real agents, so these run in a moment.
const fakes = (o = {}) => {
  const calls = { trial: [], judge: [], propose: 0 };
  return {
    calls,
    trial: async (task, job) => { calls.trial.push([task, job]); return (o.trial || (() => ({ passed: true, diff: "+x", summary: "did it" })))(task, job); },
    propose: async (x) => { calls.propose++; return (o.propose || ((y) => ({ hypothesis: "say it shorter", job: y.job.slice(0, 20) })))(x); },
    judge: async (x) => { calls.judge.push(x); return (o.judge || (() => ({ winner: "tie", why: "same" })))(x); },
    random: o.random || (() => 0.9),
  };
};

test("verdict: strictly better is kept, and tests getting worse is never kept", () => {
  assert.strictEqual(improve.verdict({ ...base, wins: 2, losses: 1, passOld: 2, passNew: 2 }).keep, true);
  assert.strictEqual(improve.verdict({ ...base, wins: 3, passOld: 3, passNew: 2 }).keep, false);
  assert.strictEqual(improve.verdict({ ...base, wins: 1, losses: 2, passOld: 1, passNew: 1 }).keep, false);
  assert.strictEqual(improve.verdict({ ...base, ties: 2, passOld: 1, passNew: 2 }).keep, true);
});
test("verdict: a tie is kept only if the new version is shorter", () => {
  assert.strictEqual(improve.verdict({ ...base, ties: 2, passOld: 2, passNew: 2, lenNew: 80 }).keep, true);
  const same = improve.verdict({ ...base, ties: 2, passOld: 2, passNew: 2, lenNew: 100 });
  assert.strictEqual(same.keep, false);
  assert.match(same.why, /no evidence|no better/i);
  assert.strictEqual(improve.verdict({ ...base, ties: 2, passOld: 2, passNew: 2, lenNew: 120 }).keep, false);
});

test("blind pairing: the judge sees A and B in a random order and never which is new", () => {
  const first = improve.pair(0.1, "OLD", "NEW"), second = improve.pair(0.9, "OLD", "NEW");
  assert.deepStrictEqual([first.a, first.b, first.newIs], ["NEW", "OLD", "A"]);
  assert.deepStrictEqual([second.a, second.b, second.newIs], ["OLD", "NEW", "B"]);
});

test("a run tries the old job, proposes one change, tries the new job on the same tasks, and changes nothing yet", async () => {
  const d = rig(), f = fakes({ trial: (t, job) => ({ passed: job.includes("Be clear"), diff: "+" + job.length, summary: "s" }), propose: (x) => ({ hypothesis: "be clearer", job: x.job + " Be clear." }) });
  const out = await improve.run(d, "fixer", f, { tasks: ["task one", "task two"] });
  assert.deepStrictEqual(f.calls.trial.map((c) => c[0]), ["task one", "task two", "task one", "task two"]);
  assert.strictEqual(f.calls.trial[0][1], "Make small fixes. Always add a test.");
  assert.ok(f.calls.trial[2][1].endsWith("Be clear."));
  assert.strictEqual(out.phase, "done");
  assert.strictEqual(out.hypothesis, "be clearer");
  assert.strictEqual(myagents.list(d)[0].job, "Make small fixes. Always add a test.");
});

test("when only one version passes the tests, that decides it and no judge is needed", async () => {
  const d = rig(), f = fakes({ trial: (t, job) => ({ passed: job.includes("Be clear"), diff: "", summary: "" }), propose: (x) => ({ hypothesis: "h", job: x.job + " Be clear." }) });
  const out = await improve.run(d, "fixer", f, { tasks: ["a", "b"] });
  assert.strictEqual(f.calls.judge.length, 0);
  assert.deepStrictEqual([out.verdict.keep, out.results.map((r) => r.winner)], [true, ["new", "new"]]);
});

test("when both pass, a blind judge decides, and the prompt never says which is new", async () => {
  const d = rig(), f = fakes({ judge: () => ({ winner: "A", why: "cleaner" }), propose: (x) => ({ hypothesis: "h", job: x.job.replace("small", "large") }) });
  const out = await improve.run(d, "fixer", f, { tasks: ["a"] });
  assert.strictEqual(f.calls.judge.length, 1);
  const seen = JSON.stringify(f.calls.judge[0]);
  assert.ok(!/\b(old|new|before|after|candidate|baseline)\b/i.test(seen), seen);
  assert.strictEqual(out.results[0].why, "cleaner");
  assert.ok(["old", "new"].includes(out.results[0].winner));
});

test("a tie that is not shorter is thrown away: no evidence, no change", async () => {
  const d = rig(), f = fakes({ propose: (x) => ({ hypothesis: "h", job: x.job.replace("small", "large") }) });
  const out = await improve.run(d, "fixer", f, { tasks: ["a", "b"] });
  assert.strictEqual(out.verdict.keep, false);
});

test("a longer version is refused when nothing was failing, so the agent does not just grow", async () => {
  const d = rig(), f = fakes({ propose: (x) => ({ hypothesis: "h", job: x.job + " ".repeat(5) + "x".repeat(300) }) });
  const out = await improve.run(d, "fixer", f, { tasks: ["a"] });
  assert.strictEqual(out.phase, "error");
  assert.match(out.error, /longer/i);
  assert.strictEqual(f.calls.trial.length, 1);
});

test("keeping saves the old job first, so you can go back; throwing away changes nothing", async () => {
  const d = rig(), f = fakes({ trial: (t, job) => ({ passed: job.includes("Be clear"), diff: "", summary: "" }), propose: (x) => ({ hypothesis: "h", job: x.job + " Be clear." }) });
  await improve.run(d, "fixer", f, { tasks: ["a"] });
  improve.keep(d, "fixer");
  assert.ok(myagents.list(d)[0].job.endsWith("Be clear."));
  const versions = improve.history(d, "fixer");
  assert.strictEqual(versions.length, 1);
  assert.strictEqual(versions[0].job, "Make small fixes. Always add a test.");
  improve.back(d, "fixer", versions[0].stamp);
  assert.strictEqual(myagents.list(d)[0].job, "Make small fixes. Always add a test.");
  assert.strictEqual(improve.history(d, "fixer").length, 2);
  assert.strictEqual(improve.status(d, "fixer").phase, "idle");
});

test("throwing away leaves the agent as it was", async () => {
  const d = rig(), f = fakes();
  await improve.run(d, "fixer", f, { tasks: ["a"] });
  improve.drop(d, "fixer");
  assert.strictEqual(myagents.list(d)[0].job, "Make small fixes. Always add a test.");
  assert.strictEqual(improve.status(d, "fixer").phase, "idle");
  assert.throws(() => improve.keep(d, "fixer"), /nothing to keep/i);
});

test("only one improvement at a time, and the folder is marked busy while it runs", async () => {
  const d = rig();
  let release; const gate = new Promise((r) => { release = r; });
  const slow = fakes(); const inner = slow.trial; slow.trial = async (...a) => { await gate; return inner(...a); };
  const first = improve.run(d, "fixer", slow, { tasks: ["a"] });
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(improve.busy(d), true);
  await assert.rejects(improve.run(d, "fixer", fakes(), { tasks: ["a"] }), /already/i);
  release();
  await first;
  assert.strictEqual(improve.busy(d), false);
});

test("a trial that crashes ends the run with the reason and leaves the agent alone", async () => {
  const d = rig(), f = fakes({ trial: () => { throw new Error("Claude is not signed in"); } });
  const out = await improve.run(d, "fixer", f, { tasks: ["a"] });
  assert.deepStrictEqual([out.phase, /not signed in/.test(out.error)], ["error", true]);
  assert.strictEqual(improve.busy(d), false);
});

test("it suggests tasks from what the person has really asked for", async () => {
  const d = rig();
  for (const goal of ["Fix this bug (BUG-0001): add clearDone\n\nWith a test.", "Fix this bug (BUG-0002): rename the button", "Fix this bug (BUG-0001): add clearDone\n\nWith a test."]) {
    const id = "run-" + Math.random().toString(36).slice(2, 10) + "-abcd", dir = path.join(d, ".zing", "swarm", id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ t: 1, type: "run-start", goal, runner: "practice", pid: 1 }) + "\n");
  }
  const tasks = improve.tasksFor(d, "fixer");
  assert.strictEqual(tasks.length, 2);
  assert.ok(tasks.every((t) => t.length <= 600));
});

const live = { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 300000 };
test.afterEach(() => swarm.stopAll());
test("a trial run uses the version of the job being tried and is turned down at the end, so nothing is added", live, async () => {
  process.env.ZING_SWARM_WORK = tmp();
  const d = path.join(tmp(), "p");
  await demo.create(d);
  myagents.save(d, { name: "fixer", role: "builder", skills: [], join: false, job: "ORIGINAL JOB TEXT" });
  const deps = improve.realDeps(d, { runner: "practice", env: { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "0" }, name: "fixer", home: os.homedir() });
  const got = await deps.trial("Add a clearDone function with a test.", "TRIED JOB TEXT");
  const r = swarm.list(d)[0];
  assert.strictEqual(r.trial, true);
  assert.strictEqual(r.status, "rejected");
  assert.ok(JSON.parse(fs.readFileSync(path.join(d, ".zing", "swarm", r.id, "agents.json"), "utf8")).agents[0].job.includes("TRIED JOB TEXT"));
  assert.strictEqual(typeof got.passed, "boolean");
  assert.strictEqual(myagents.list(d)[0].job, "ORIGINAL JOB TEXT");
});

test("the Board's queue waits while an improvement is trying runs, so the two never fight over the folder", () => {
  const queue = require("../extension/queue");
  const d = tmp(), given = [];
  queue.set(d, ["t-1"], "practice");
  const deps = { list: () => [], settle: () => {}, ready: () => true, give: (r, id) => { given.push(id); return { id: "run-1" }; }, busy: () => true };
  queue.tick(d, deps);
  assert.deepStrictEqual(given, []);
  deps.busy = () => false;
  queue.tick(d, deps);
  assert.deepStrictEqual(given, ["t-1"]);
});
test("stopping an improvement ends it with nothing changed", async () => {
  const d = rig(), signal = { stopped: false }, f = fakes();
  const inner = f.trial; f.trial = async (...a) => { signal.stopped = true; return inner(...a); };
  const out = await improve.run(d, "fixer", f, { tasks: ["a", "b"], signal });
  assert.strictEqual(out.phase, "error");
  assert.match(out.error, /stopped/i);
  assert.strictEqual(myagents.list(d)[0].job, "Make small fixes. Always add a test.");
});
test("an improvement left 'working' by a closed window is reported as interrupted, not as still running", () => {
  const d = rig();
  fs.mkdirSync(path.join(d, ".zing", "improve"), { recursive: true });
  fs.writeFileSync(path.join(d, ".zing", "improve", "fixer.json"), JSON.stringify({ name: "fixer", phase: "working", say: "x", step: 1, of: 3 }));
  const s = improve.status(d, "fixer");
  assert.strictEqual(s.phase, "error");
  assert.match(s.error, /interrupted/i);
});

test("if the first idea is longer and nothing was failing, it asks once more and says why", async () => {
  const d = rig(); let asked = 0, told = "";
  const f = fakes({ propose: (x) => { asked++; told = x.retry || ""; return asked === 1 ? { hypothesis: "long", job: x.job + " " + "word ".repeat(30) } : { hypothesis: "short", job: x.job.replace("small", "tiny") }; } });
  const out = await improve.run(d, "fixer", f, { tasks: ["a"] });
  assert.strictEqual(asked, 2);
  assert.match(told, /longer/i);
  assert.strictEqual(out.phase, "done");
  assert.strictEqual(out.hypothesis, "short");
});

test("the stop key reaches an improvement that is in progress", async () => {
  const d = rig();
  const signal = { stopped: false };
  const f = fakes({ trial: async () => { improve.stopNow(); return { passed: true, diff: "", summary: "" }; } });
  const s = await improve.run(d, "fixer", f, { tasks: ["one", "two"], signal });
  assert.strictEqual(s.phase, "error");
  assert.match(s.error, /You stopped it/);
  assert.strictEqual(myagents.list(d)[0].job, "Make small fixes. Always add a test.");
  improve.stopNow(); // nothing is running now: must not throw
});
