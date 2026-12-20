// The Board as the one screen to work from: choose who does a task, watch them, approve, queue, and see what happened.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const kanban = require("../extension/kanban");
const queue = require("../extension/queue");
const notify = require("../extension/notify");
const swarm = require("../extension/swarm");
let beads = null; try { beads = require("../extension/beads"); } catch (_) {}
const trail = require("../extension/trail");
const demo = require("../extension/demo");
const myagents = require("../extension/myagents");
const workflows = require("../extension/workflows");

const who = (agent, status = "done", more = {}) => ({ agent, status, title: agent, summary: "", log: [], ...more });
const run = (agents, more = {}) => ({ id: "run-a", ticket: "t-1", status: "running", started: 1000, agents, solo: "", quick: false, workflow: null, error: "", ...more });
const bead = (more = {}) => ({ id: "t-1", title: "Add a due date", text: "", status: "in_progress", holder: "swarm", blockedBy: [], ...more });
const cardIn = (col, src) => kanban.columns(src).find((c) => c.id === col).cards[0];

test("a small task gets the short team, a big one gets everyone, and both say why", () => {
  const small = kanban.suggest("Make the Add button bigger", "");
  assert.strictEqual(small.mode, "quick");
  assert.ok(small.why);
  assert.strictEqual(kanban.suggest("Redesign the whole page", "").mode, "team");
  assert.strictEqual(kanban.suggest("Add due dates", "x".repeat(400)).mode, "team");
  assert.strictEqual(cardIn("todo", { beads: [bead({ status: "open", holder: "", title: "Make the title blue" })] }).pick.mode, "quick");
});

test("progress counts finished steps and says who is working", () => {
  const at = (agents, more) => kanban.progress(run(agents, more));
  assert.deepStrictEqual([at([]).pct, at([]).of], [0, 5]);
  assert.deepStrictEqual(at([who("brainstorm-user", "working")]), { pct: 0, step: 1, of: 5, label: "Brainstorming how to do it", since: 1000 });
  assert.deepStrictEqual(at([who("brainstorm-user"), who("planner"), who("builder", "working")]), { pct: 40, step: 3, of: 5, label: "Builder is writing the code", since: 1000 });
  assert.strictEqual(at([who("brainstorm-user"), who("planner"), who("builder"), who("tester", "working")]).pct, 60);
  assert.strictEqual(cardIn("doing", { beads: [bead()], runs: [run([who("builder", "working")], { quick: true })] }).progress.label, "Builder is writing the code");
});
test("when the tests fail the bar holds and says why", () => {
  const p = kanban.progress(run([who("builder"), who("tester"), who("bugfixer", "working")], { quick: true }));
  assert.deepStrictEqual([p.of, p.step, p.label], [3, 2, "Bug fixer is fixing what went wrong"]);
});
test("one agent, and a workflow, count their own steps", () => {
  assert.strictEqual(kanban.progress(run([who("agent:ui", "working")], { solo: "ui" })).of, 2);
  const w = kanban.progress(run([who("step:0"), who("step:1", "working")], { workflow: { steps: [{ type: "build" }, { type: "test" }, { type: "check" }] } }));
  assert.deepStrictEqual([w.pct, w.step, w.of], [33, 2, 3]);
});

test("1: a card waiting for you carries the picture, the summary and any warning", () => {
  const approval = { kind: "final", files: [{ file: "a.js", change: "modified" }, { file: "old.js", change: "deleted" }], review: "Adds the button.", tests: { ran: true, output: "" },
    checks: { yours: { status: "fail" }, look: { status: "ok", images: { after: "data:image/png;base64,AAA" } } } };
  const c = cardIn("waiting", { beads: [bead()], runs: [run([], { status: "waiting", approval })] });
  assert.strictEqual(c.review.image, "data:image/png;base64,AAA");
  assert.strictEqual(c.review.summary, "Adds the button.");
  assert.strictEqual(c.review.approve, "Approve anyway");
  assert.match(c.review.warns.join(" | "), /your tests/i);
  assert.match(c.review.warns.join(" | "), /DELETE old.js/);
});
test("1: if the agents are asking a question, the card does not offer Approve", () => {
  assert.ok(!cardIn("waiting", { beads: [bead()], runs: [run([], { status: "waiting", approval: { kind: "question" } })] }).review);
});

test("2: you are told once when a run starts needing you, and not about ones that already were", () => {
  let runs = [run([], { id: "old", status: "waiting", approval: { kind: "final" } })];
  const said = [], check = notify.watcher(() => runs, () => "Add a due date", (m) => said.push(m));
  check();
  assert.deepStrictEqual(said, []);
  runs = [...runs, run([], { id: "new" })]; check();
  runs[1].status = "waiting"; runs[1].approval = { kind: "final" }; check(); check();
  assert.deepStrictEqual(said, ["“Add a due date” is ready to look at"]);
  runs[1].status = "running"; runs[1].approval = null; check();
  runs[1].status = "waiting"; runs[1].approval = { kind: "question" }; check();
  assert.strictEqual(said[1], "“Add a due date”: the agents have a question for you");
  runs[1].status = "running"; check();
  runs[1].status = "gave-up"; check();
  assert.strictEqual(said[2], "“Add a due date” didn’t work out. The Board says why");
});

function world(ids, blocked = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "queue-")), runs = [], given = [];
  const deps = {
    list: () => runs, settle: () => {},
    ready: (r, id) => !(blocked[id] && !runs.some((x) => x.ticket === blocked[id] && x.status === "deployed")),
    give: (r, id, runner) => { given.push(id + " " + runner); const x = { id: "run-" + id, ticket: id, status: "running" }; runs.push(x); return x; },
  };
  queue.set(root, ids, "practice");
  return { root, runs, given, tick: () => queue.tick(root, deps), state: () => queue.get(root) };
}
test("3: queued tasks go one at a time, and the next waits for your approval of the last", () => {
  const w = world(["a", "b"]);
  w.tick(); w.tick();
  assert.deepStrictEqual(w.given, ["a practice"]);
  w.runs[0].status = "waiting"; w.tick();
  assert.strictEqual(w.given.length, 1);
  w.runs[0].status = "deployed"; w.tick();
  assert.deepStrictEqual(w.given, ["a practice", "b practice"]);
  w.runs[1].status = "deployed"; w.tick();
  assert.strictEqual(w.state(), null);
});
test("3: if you reject one, the queue stops and waits for you", () => {
  const w = world(["a", "b"]);
  w.tick(); w.runs[0].status = "rejected"; w.tick(); w.tick();
  assert.deepStrictEqual(w.given, ["a practice"]);
  assert.match(w.state().paused, /turned down/);
  queue.resume(w.root); w.tick();
  assert.deepStrictEqual(w.given, ["a practice", "b practice"]);
});
test("3: a task that needs another queued one is done after it, whatever order you ticked them", () => {
  const w = world(["b", "a"], { b: "a" });
  w.tick();
  assert.deepStrictEqual(w.given, ["a practice"]);
});
test("3: nothing starts while something else is already with the agents", () => {
  const w = world(["a"]);
  w.runs.push({ id: "other", ticket: "z", status: "waiting" }); w.tick();
  assert.deepStrictEqual(w.given, []);
});
test("3: if it can't start a task it stops and says why, instead of trying forever", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "queue-"));
  queue.set(root, ["a"], "claude");
  queue.tick(root, { list: () => [], settle() {}, ready: () => true, give: () => { throw new Error("LangGraph is not set up yet."); } });
  assert.match(queue.get(root).paused, /LangGraph/);
});

test("5: a task that didn't work out goes back to To do and says why", () => {
  const agents = [who("builder"), who("tester", "done", { summary: "Tests fail.", log: ["✖ the date is shown next to the todo (3ms)"] }), who("bugfixer"), who("tester", "done", { summary: "Tests fail.", log: ["✖ the date is shown next to the todo (2ms)"] })];
  const c = cardIn("todo", { beads: [bead({ status: "open", holder: "" })], runs: [run(agents, { status: "gave-up" })] });
  assert.strictEqual(c.failed, "Tests failed 2 times: the date is shown next to the todo");
});
test("5: a crash says what crashed, even while the task is still marked as the agents'", () => {
  const c = cardIn("todo", { beads: [bead()], runs: [run([], { status: "failed", error: "Claude Code did not finish: usage limit reached" })] });
  assert.match(c.failed, /usage limit reached/);
  assert.ok(c.give);
});
test("5: only the latest try counts", () => {
  const c = cardIn("doing", { beads: [bead()], runs: [run([], { id: "run-2", started: 2000 }), run([], { id: "run-1", status: "failed", error: "old" })] });
  assert.ok(!c.failed);
});

test("6: a finished task says how many agents and how long, not counting the time it waited for you", () => {
  const agents = [who("builder", "done", { start: 1000, end: 1070 }), who("tester", "done", { start: 1070, end: 1080 }), who("reviewer", "done", { start: 1080, end: 1125 }), who("deployer", "done", { start: 9000, end: 9002 })];
  const c = cardIn("done", { beads: [bead({ status: "closed" })], runs: [run(agents, { status: "deployed" })] });
  assert.strictEqual(c.cost, "3 agents, 2 minutes");
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "boardgive-"));
process.env.ZING_SWARM_WORK = tmp();
const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "0" };
const opts = { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 240000 };
test.afterEach(() => swarm.stopAll());
async function give(how, before) {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  if (before) before(d);
  const id = trail.add(d, { kind: "bug", title: "there is no way to clear ticked todos", text: "Add clearDone, with a test.", by: "you" }).id;
  const s = swarm.give(d, id, "practice", env, how);
  for (let i = 0; i < 500; i++) {
    const r = swarm.read(d, s.id);
    if (!["starting", "running"].includes(r.status)) return { d, id, r };
    await new Promise((x) => setTimeout(x, 300));
  }
  assert.fail("never finished");
}
test("the short team is builder, tests and reviewer: no brainstorming, no planner", opts, async () => {
  const { r } = await give({ quick: true });
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.quick, true);
  const names = r.agents.map((a) => a.agent);
  assert.ok(names.includes("builder") && names.includes("tester") && names.includes("reviewer"), names.join());
  assert.ok(!names.some((n) => n.startsWith("brainstorm") || n === "planner"), names.join());
});
test("a task can go to one of your own agents", opts, async () => {
  const { r, id } = await give({ solo: "fixer" }, (d) => myagents.save(d, { name: "fixer", role: "builder", skills: [], join: false, job: "Make small fixes." }));
  assert.strictEqual(r.status, "waiting", r.error);
  assert.deepStrictEqual([r.solo, r.ticket], ["fixer", id]);
});
test("a task can go to one of your workflows", opts, async () => {
  const { r, id } = await give({ workflow: "just-build" }, (d) => workflows.save(d, { name: "just-build", steps: [{ type: "build", do: "Do the task." }, { type: "test" }] }));
  assert.strictEqual(r.status, "waiting", r.error);
  assert.strictEqual(r.ticket, id);
  assert.ok(r.agents.some((a) => a.agent.startsWith("step:")));
});
test("4: what you say while giving the task reaches the agents", opts, async () => {
  const { r } = await give({ quick: true, note: "keep it simple, don't touch the colours" });
  assert.match(r.goal, /clear ticked todos[\s\S]*keep it simple, don't touch the colours/);
});
test("5: a task whose agents crashed can be given again", opts, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const id = trail.add(d, { kind: "bug", title: "x", by: "you" }).id;
  trail.claim(d, id, "swarm");
  const dir = path.join(d, ".zing", "swarm", "run-dead-0001");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ticket.json"), JSON.stringify({ id, settled: "" }));
  fs.writeFileSync(path.join(dir, "events.jsonl"), [{ t: 1, type: "run-start", goal: "x", runner: "practice", pid: 0 }, { t: 2, type: "run-end", status: "failed", error: "boom", retry: true }].map((e) => JSON.stringify(e)).join("\n") + "\n");
  const s = swarm.give(d, id, "practice", env, { quick: true });
  assert.notStrictEqual(s.id, "run-dead-0001");
});

test("6: a bug from the Harness stays on the Board in Done after you approve it, though the Harness no longer lists it as open", () => {
  const agents = [who("builder", "done", { start: 1000, end: 1030 }), who("tester", "done", { start: 1030, end: 1040 })];
  const goal = "Fix this bug from the project's trail (BUG-0002): Make the Add button bigger\n\nOnly the Add button.";
  const c = cardIn("done", { work: { bugs: [] }, runs: [run(agents, { status: "deployed", ticket: "BUG-0002", goal })] });
  assert.deepStrictEqual({ id: c.id, title: c.title, kind: c.kind, cost: c.cost }, { id: "BUG-0002", title: "Make the Add button bigger", kind: "bug", cost: "2 agents, under a minute" });
  assert.strictEqual(cardIn("done", { runs: [run(agents, { status: "undone", ticket: "BUG-0002", goal })] }), undefined);
});

test("a run that was mistaken for stopped while it was starting up still closes its bug once you approve it", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const swarm = require("../extension/swarm"), trail = require("../extension/trail");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "zing-settle-"));
  try {
    fs.mkdirSync(path.join(d, ".zing"));
    fs.copyFileSync(path.join(__dirname, "..", "extension", "trail.js"), path.join(d, ".zing", "trail.js"));
    const bug = trail.add(d, { kind: "bug", title: "Make the Add button bigger", text: "x", by: "you" });
    const id = "run-mxqrvh5w-8g5m", dir = path.join(d, ".zing", "swarm", id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "ticket.json"), JSON.stringify({ id: bug.id }));
    swarm.settle(d); // no process and no events yet: reads as stopped
    assert.strictEqual(trail.states(d)[bug.id], "open");
    const ev = [{ t: 1, type: "run-start", goal: "g", runner: "practice", pid: 1 }, { t: 2, type: "run-end", status: "deployed" }];
    fs.writeFileSync(path.join(dir, "events.jsonl"), ev.map((e) => JSON.stringify(e)).join("\n") + "\n");
    swarm.settle(d);
    assert.strictEqual(trail.states(d)[bug.id], "fixed");
    swarm.settle(d);
    assert.strictEqual(trail.states(d)[bug.id], "fixed");
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("the notes on a card go to the agents with the task, before what was typed when giving it", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cardnotes-"));
  require("../extension/cardmeta").addNote(d, "t-1", "keep the colours", "you", 1);
  const g = swarm.withNote("Do this task: Login", { note: "use quick mode please", cardNotes: require("../extension/cardmeta").notesText(d, "t-1") });
  assert.match(g, /notes on this task[\s\S]*- keep the colours[\s\S]*use quick mode please$/i);
  assert.ok(swarm.withNote("g".repeat(5000), { cardNotes: "- x".repeat(500), note: "LAST" }).endsWith("LAST"));
  assert.ok(swarm.withNote("g".repeat(5000), { cardNotes: "- x".repeat(500), note: "LAST" }).length <= 4000);
});

test("what the card says is done and allowed goes in the goal, before the notes and the typed note", () => {
  const g = swarm.withNote("Do this task: Login", { cardSpec: "It is done when:\n- it works\nOnly change these files: a.js", cardNotes: "Notes on this task: x", note: "LAST" });
  assert.match(g, /Do this task: Login[\s\S]*It is done when:[\s\S]*Only change these files: a\.js[\s\S]*Notes on this task[\s\S]*LAST$/);
  assert.ok(swarm.withNote("g".repeat(5000), { cardSpec: "s".repeat(3000), cardNotes: "n".repeat(3000), note: "LAST" }).length <= 4000);
});

test("the queue does not hand out a task that is on hold or parked", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "qhold-"));
  const cm = require("../extension/cardmeta");
  const real = queue.deps(d);
  const bead = { id: "t-1", title: "x", text: "", status: "open", blockedBy: [], holder: "" };
  const b = require("../extension/beads"), was = { enabled: b.enabled, list: b.list };
  b.enabled = () => true; b.list = () => [bead];
  try {
    assert.strictEqual(real.ready(d, "t-1"), true);
    cm.hold(d, "t-1");
    assert.strictEqual(real.ready(d, "t-1"), false);
  } finally { b.enabled = was.enabled; b.list = was.list; }
});

test("a note written on a card reaches the agents in the goal of the run", opts, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const id = trail.add(d, { kind: "bug", title: "there is no way to clear ticked todos", text: "Add clearDone, with a test.", by: "you" }).id;
  require("../extension/cardmeta").addNote(d, id, "Keep it the same blue as the logo", "you");
  const s = swarm.give(d, id, "practice", env, { quick: true, note: "go small" });
  let goal = "";
  for (let i = 0; i < 200 && !goal; i++) { goal = swarm.read(d, s.id).goal; if (!goal) await new Promise((x) => setTimeout(x, 200)); }
  assert.match(goal, /Keep it the same blue as the logo[\s\S]*go small$/);
});

// ---- 0.53.0: two tasks at once, only when you allow it
async function waitFor(d, id, want, ms = 120000) {
  for (let t = 0; t < ms; t += 300) {
    const r = swarm.read(d, id);
    if (want.includes(r.status)) return r;
    await new Promise((x) => setTimeout(x, 300));
  }
  assert.fail("run " + id + " never reached " + want.join("/") + ": " + swarm.read(d, id).status);
}
test("two tasks run at once only when allowed, and the second one cannot be approved over the first one's changes", opts, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "there is no way to clear ticked todos", text: "Add clearDone, with a test.", by: "you" }).id;
  const b = trail.add(d, { kind: "bug", title: "the heading is dull", text: "Change the heading.", by: "you" }).id;
  const first = swarm.give(d, a, "practice", env, { quick: true, maxParallel: 2 });
  assert.throws(() => swarm.give(d, b, "practice", env, { quick: true }), /already running/);
  assert.throws(() => swarm.give(d, b, "practice", env, { quick: true, maxParallel: 1 }), /already running/);
  const second = swarm.give(d, b, "practice", env, { quick: true, maxParallel: 2 });
  const third = trail.add(d, { kind: "bug", title: "a third thing", text: "x", by: "you" }).id;
  assert.throws(() => swarm.give(d, third, "practice", env, { quick: true, maxParallel: 2 }), /Two swarms are already running/);
  const ra = await waitFor(d, first.id, ["waiting"]), rb = await waitFor(d, second.id, ["waiting"]);
  assert.deepStrictEqual([ra.stale, rb.stale], [[], []]);
  swarm.decide(d, first.id, "approve", "", env);
  await waitFor(d, first.id, ["deployed"]);
  const after = swarm.read(d, second.id);
  assert.ok(after.stale.length > 0, "the second run should know the folder changed under it");
  assert.ok(after.stale.every((f) => typeof f === "string"));
  swarm.decide(d, second.id, "approve", "", env);
  const end = await waitFor(d, second.id, ["failed", "deployed", "gave-up"]);
  assert.strictEqual(end.status, "failed");
  assert.match(end.error, /was changed in your folder/);
});

// ---- 0.56.0: a model for each job
test("the model chosen for each job reaches the agents' process, and rubbish never does", () => {
  const swarmMod = require("../extension/swarm");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zrm-"));
  assert.strictEqual(swarmMod.roleModelsEnv(home), undefined, "no setting means no change");
  fs.mkdirSync(path.join(home, ".zingzao"));
  fs.writeFileSync(path.join(home, ".zingzao", "settings.json"), JSON.stringify({ parallel: 2, roleModels: { planning: "opus", building: "Sonnet", testing: "haiku", reviewing: "opus; rm", hacker: "opus", helper: "opus" } }));
  assert.deepStrictEqual(JSON.parse(swarmMod.roleModelsEnv(home)), { planning: "opus", building: "sonnet", testing: "haiku" });
  fs.writeFileSync(path.join(home, ".zingzao", "settings.json"), "{broken");
  assert.strictEqual(swarmMod.roleModelsEnv(home), undefined);
});

// ---- 0.57.0: the next task hears what the finished one did
test("a task that comes after a finished one is given that one's story", { skip: (!beads || !beads.installed() && "beads (bd) is not installed") || (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 240000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  beads.setup(d);
  const a = beads.create(d, { title: "Add clearDone", text: "Add a clearDone function with a test." });
  const b = beads.create(d, { title: "Use clearDone in the page", text: "Call it from a button.", after: [a.id || a] });
  const aid = a.id || a, bid = b.id || b;
  const first = swarm.give(d, aid, "practice", env, { quick: true });
  await waitFor(d, first.id, ["waiting"]);
  swarm.decide(d, first.id, "approve", "", env);
  await waitFor(d, first.id, ["deployed"]);
  swarm.settle(d);
  const second = swarm.give(d, bid, "practice", env, { quick: true });
  let goal = ""; for (let i = 0; i < 100 && !goal; i++) { goal = swarm.read(d, second.id).goal; if (!goal) await new Promise((x) => setTimeout(x, 300)); }
  assert.match(goal, /comes after already did/);
  assert.match(goal, /Add clearDone/);
  assert.match(goal, new RegExp(aid));
  await waitFor(d, second.id, ["waiting"]);
});

// ---- 0.59.0: a model and a skill pinned to one card
test("a card's pinned model reaches the run, and a pinned skill that is not installed stops the give before anything is claimed", () => {
  const cardmeta = require("../extension/cardmeta");
  const d = path.join(tmp(), "p");
  fs.mkdirSync(d, { recursive: true });
  const e = trail.add(d, { kind: "bug", title: "needs the strongest model", text: "x", by: "you" });
  cardmeta.set(d, e.id, { skill: "no-such-skill-anywhere" });
  const home = tmp();
  assert.throws(() => swarm.give(d, e.id, "practice", env, { quick: true, home }), /no-such-skill-anywhere pinned to this task is not installed/);
  assert.ok(!trail.claims(d).some((c) => c.target === e.id), "nothing was claimed");
  assert.match(swarm.withNote("Do it", { cardSkill: { name: "My Skill!", path: "x" } }), /Use the skill My Skill! for this task\. Its instructions are in \.claude\/skills\/My-Skill-\/SKILL\.md/);
});
test("the pinned model is written for the run to read", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 240000 }, async () => {
  const cardmeta = require("../extension/cardmeta");
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const e = trail.add(d, { kind: "bug", title: "hard one", text: "x", by: "you" });
  cardmeta.set(d, e.id, { model: "opus" });
  const r = swarm.give(d, e.id, "practice", env, { quick: true });
  assert.strictEqual(fs.readFileSync(path.join(d, ".zing", "swarm", r.id, "card-model.txt"), "utf8"), "opus");
  await waitFor(d, r.id, ["waiting"]);
});

// ---- 0.61.0: merging a task whose files were changed by another one
test("the text handed to the agents for a re-do names the earlier change and the files that moved", () => {
  const t = swarm.rebaseText({ goal: "Make the heading say New", stale: ["todo.js", "index.html"], diff: "--- before/todo.js\n+++ after/todo.js\n@@ -1 +1 @@\n-old\n+new\n" });
  assert.match(t, /project was changed by something else since/);
  assert.match(t, /todo\.js, index\.html/);
  assert.match(t, /\+new/);
  assert.match(t, /Do not undo/);
  assert.ok(swarm.rebaseText({ goal: "g", stale: ["a"], diff: "x".repeat(9000) }).length <= 2200);
  assert.match(swarm.withNote("Do this", { rebase: "REBASE TEXT" }), /REBASE TEXT/);
});

test("Merge it for me turns the clashing version down and starts it again on the folder as it is now", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 400000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "there is no way to clear ticked todos", text: "Add clearDone, with a test.", by: "you" }).id;
  const b = trail.add(d, { kind: "bug", title: "clearDone is missing", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", env, { quick: true, maxParallel: 2 });
  const two = swarm.give(d, b, "practice", env, { quick: true, maxParallel: 2 });
  await waitFor(d, one.id, ["waiting"]); await waitFor(d, two.id, ["waiting"]);
  swarm.decide(d, one.id, "approve", "", env);
  await waitFor(d, one.id, ["deployed"]);
  assert.ok(swarm.read(d, two.id).stale.length > 0);
  const again = await swarm.rebase(d, two.id, "practice", env, { quick: true, maxParallel: 2 });
  assert.strictEqual(swarm.read(d, two.id).status, "rejected");
  let goal = ""; for (let i = 0; i < 100 && !goal; i++) { goal = swarm.read(d, again.id).goal; if (!goal) await new Promise((x) => setTimeout(x, 300)); }
  assert.match(goal, /project was changed by something else since/);
  assert.strictEqual(swarm.read(d, again.id).ticket, b);
  const end = await waitFor(d, again.id, ["waiting", "failed", "finished", "gave-up"], 200000);
  assert.deepStrictEqual(end.stale || [], [], "starting from the current folder, nothing clashes");
});
test("Merge it for me refuses when there is nothing to merge", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 240000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", env, { quick: true });
  await waitFor(d, one.id, ["waiting"]);
  await assert.rejects(() => swarm.rebase(d, one.id, "practice", env, {}), /nothing in your folder has changed/i);
});

test("the rounds a card asks for are handed to the run, and the usual two are used otherwise", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 200000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  require("../extension/cardmeta").set(d, a, { rounds: 5 });
  const one = swarm.give(d, a, "practice", env, { quick: true });
  assert.strictEqual(fs.readFileSync(path.join(d, ".zing", "swarm", one.id, "fix-rounds.txt"), "utf8"), "5");
  await waitFor(d, one.id, ["waiting"]);
  swarm.decide(d, one.id, "reject", "", env);
  const b = trail.add(d, { kind: "bug", title: "again", text: "Add clearDone, with a test.", by: "you" }).id;
  await waitFor(d, one.id, ["rejected"]);
  swarm.settle(d);
  const two = swarm.give(d, b, "practice", env, { quick: true });
  assert.ok(!fs.existsSync(path.join(d, ".zing", "swarm", two.id, "fix-rounds.txt")));
});

// ---- 0.64.0: a rule locked behind a test
test("a run that changes the test guarding a rule is flagged next to Approve", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 200000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  fs.mkdirSync(path.join(d, "tests"), { recursive: true });
  fs.writeFileSync(path.join(d, "tests", "clear.test.js"), "// guards the clear rule\nrequire('node:test')('placeholder', () => {});\n");
  const lessons = require("../extension/lessons");
  const rule = lessons.add(d, "Clearing todos must keep the unticked ones");
  lessons.lock(d, rule.id, "tests/clear.test.js");
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const one = swarm.give(d, a, "practice", env, { quick: true });
  const r = await waitFor(d, one.id, ["waiting"]);
  assert.deepStrictEqual(r.approval.checks.guards.map((g) => [g.file, g.change]), [["tests/clear.test.js", "modified"]]);
  const card = kanban.columns({ beads: [bead({ id: a, holder: "swarm" })], runs: [{ ...r, ticket: a }] }).find((c) => c.id === "waiting").cards[0];
  assert.match(card.review.warns.join(" "), /the test that guards your rule: Clearing todos must keep the unticked ones/);
  assert.strictEqual(card.review.approve, "Approve anyway");
  swarm.decide(d, one.id, "reject", "", env);
  await waitFor(d, one.id, ["rejected"]);
});

// ---- 0.66.0: the brainstormers answer each other
test("with the debate switched on the brainstormers answer each other, and the planner hears it", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 300000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const b = trail.add(d, { kind: "bug", title: "no clear either", text: "Add clearDone, with a test.", by: "you" }).id;
  require("../extension/cardmeta").set(d, a, { debate: true });
  const one = swarm.give(d, a, "practice", env, {});
  assert.ok(fs.existsSync(path.join(d, ".zing", "swarm", one.id, "debate")));
  const r = await waitFor(d, one.id, ["waiting"]);
  assert.ok(r.agents.some((x) => x.agent === "brainstorm-debate" && x.status === "done"), r.agents.map((x) => x.agent + ":" + x.status).join());
  const prompts = fs.readdirSync(path.join(d, ".zing", "swarm", one.id, "prompts")).map((f) => fs.readFileSync(path.join(d, ".zing", "swarm", one.id, "prompts", f), "utf8"));
  assert.strictEqual(prompts.filter((p) => /Idea A/.test(p) && /files you really opened/.test(p)).length, 3);
  const planner = prompts.find((p) => /You are the planning agent/.test(p));
  assert.match(planner, /answered each other/);
  assert.match(planner, /where they disagreed and which side you took/);
  swarm.decide(d, one.id, "reject", "", env);
  await waitFor(d, one.id, ["rejected"]);
  swarm.settle(d);
  const two = swarm.give(d, b, "practice", env, {});
  assert.ok(!fs.existsSync(path.join(d, ".zing", "swarm", two.id, "debate")), "off unless the card asks");
  await waitFor(d, two.id, ["waiting"]);
  swarm.decide(d, two.id, "reject", "", env);
  await waitFor(d, two.id, ["rejected"]);
});

test("plan limit: near the limit the queue waits for you instead of starting a Claude run, and says when it resets", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "queue-")), given = [];
  queue.set(root, ["a"], "claude");
  queue.tick(root, { list: () => [], settle() {}, ready: () => true, limitHigh: (r) => (r === "claude" ? "Your weekly Claude limit is 96% used and resets at 4:30 pm." : ""), give: (r, id) => { given.push(id); return { id: "run-a" }; } });
  assert.deepStrictEqual(given, []);
  assert.match(queue.get(root).paused, /I stopped before the next one\. Your weekly Claude limit is 96% used/);
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "queue-"));
  queue.set(root2, ["a"], "practice");     // practice agents do not use the plan, so the limit does not matter
  queue.tick(root2, { list: () => [], settle() {}, ready: () => true, limitHigh: (r) => (r === "claude" ? "high" : ""), give: (r, id) => { given.push(id); return { id: "run-a" }; } });
  assert.deepStrictEqual(given, ["a"]);
});
