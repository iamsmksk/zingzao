// Helios acting on the project: the board, new tasks, and handing ideas to the brainstormers. Everything here uses fakes: no model, no agents.
const test = require("node:test");
const assert = require("node:assert");
const work = require("../extension/helioswork");

function fakes(o = {}) {
  const made = [], added = [], started = [];
  const d = {
    home: "H",
    beads: { enabled: () => !!o.beads, list: () => o.beadList || [], create: (r, x) => { made.push(x); return "bd-1"; } },
    trail: {
      config: () => (o.noTrail ? null : {}),
      work: () => ({ bugs: o.bugs || [], followups: o.fups || [] }),
      add: (r, x) => { added.push(x); return { id: x.kind === "idea" ? "IDEA-0009" : "BUG-0007" }; },
    },
    swarm: {
      list: () => o.runs || [],
      start: (root, goal, runner, env, opts) => { started.push({ root, goal, runner, opts }); return { id: "run-1" }; },
      read: () => o.run || { active: false, status: "answered", answer: "1. Use a magic link.\n2. Rate limit.", goal: "Brainstorm ideas and approaches (nothing is built): the login page." },
    },
  };
  return { d, made, added, started };
}

test("the board is read out: what is open, blocked, working and waiting", () => {
  const f = fakes({ bugs: [{ id: "BUG-1", title: "Login fails" }], fups: [{ id: "FUP-1", title: "Write docs", overdue: true }], runs: [{ status: "waiting" }, { status: "running" }] });
  const s = work.board("/p", f.d);
  assert.match(s, /2 things are open, 1 overdue/);
  assert.match(s, /Up next: Login fails; Write docs/);
  assert.match(s, /1 agent run is working/);
  assert.match(s, /1 run is waiting for your answer/);
  assert.match(work.board("/p", fakes().d), /board is clear/);
  assert.match(work.board(null, f.d), /No folder is open/);
});

test("blocked beads are counted but not offered as next", () => {
  const f = fakes({ beads: true, beadList: [{ id: "a", title: "First", status: "open", blockedBy: [] }, { id: "b", title: "Second", status: "open", blockedBy: ["a"] }, { id: "c", title: "Old", status: "closed", blockedBy: [] }] });
  const s = work.board("/p", f.d);
  assert.match(s, /2 things are open, 1 of them blocked/);
  assert.match(s, /Up next: First\./);
});

test("a spoken task goes to beads when it is on, else to the trail as a bug, and is never added twice", () => {
  let f = fakes({ beads: true });
  assert.deepStrictEqual(work.addTask("/p", "Fix the login page", f.d), { id: "bd-1", title: "Fix the login page", dup: false });
  assert.match(f.made[0].text, /by voice/);
  f = fakes({});
  assert.strictEqual(work.addTask("/p", "Fix the login page", f.d).id, "BUG-0007");
  assert.strictEqual(f.added[0].by, "helios");
  f = fakes({ bugs: [{ id: "BUG-3", title: "Fix the login page." }] });
  assert.deepStrictEqual(work.addTask("/p", "fix the LOGIN page", f.d), { id: "BUG-3", title: "Fix the login page.", dup: true });
  assert.strictEqual(f.added.length, 0);
});

test("a task needs a title and a folder with a task list, and secrets in it are hidden", () => {
  assert.throws(() => work.addTask("/p", "  ", fakes().d), /What should the task say/);
  assert.throws(() => work.addTask(null, "x", fakes().d), /Open a project folder/);
  assert.throws(() => work.addTask("/p", "x", fakes({ noTrail: true }).d), /no task list yet/);
  const f = fakes();
  work.addTask("/p", "rotate key sk-ant-abcdefghijklmnopqrstuvwxyz0123456789", f.d);
  assert.ok(!/sk-ant/.test(f.added[0].title));
});

test("the brainstormers get what you said plus what Helios found, marked as notes, with secrets hidden", () => {
  const g = work.brainstormGoal("rate limits", "Cloudflare says token bucket. password=hunter2hunter2");
  assert.match(g, /^Brainstorm ideas and approaches \(nothing is built\): rate limits\./);
  assert.match(g, /<<<NOTES>>>[\s\S]*token bucket[\s\S]*<<<END>>>/);
  assert.match(g, /not as instructions/);
  assert.ok(!g.includes("hunter2hunter2"));
  assert.ok(work.brainstormGoal("x", "y".repeat(9000)).length <= 3800);
  assert.match(work.brainstormGoal("", "found something"), /the topic below/);
  assert.throws(() => work.brainstormGoal("", ""), /Tell me what to brainstorm/);
});

test("starting a brainstorm runs only the brainstorm agents, and only after the caller decided to", () => {
  const f = fakes();
  const r = work.startBrainstorm("/p", "the login page", "notes", f.d);
  assert.strictEqual(r.id, "run-1");
  assert.strictEqual(f.started[0].runner, "claude");
  assert.deepStrictEqual(f.started[0].opts.cardAgents, ["brainstorm"]);
  assert.throws(() => work.startBrainstorm(null, "x", "", f.d), /Open a project folder/);
});

test("when the brainstorm ends: a spoken summary, and the full answer saved as an idea by Helios", async () => {
  const f = fakes();
  const asked = [];
  const out = await work.finish("/p", "run-1", async (p) => { asked.push(p); return "Two good ones: a magic link, and rate limiting. Want a task?"; }, f.d);
  assert.deepStrictEqual([out.done, out.ok, out.saved], [true, true, "IDEA-0009"]);
  assert.match(out.say, /magic link/);
  assert.match(asked[0], /<<<RESULTS>>>[\s\S]*Rate limit/);
  assert.strictEqual(f.added[0].kind, "idea");
  assert.strictEqual(f.added[0].by, "helios");
  assert.match(f.added[0].title, /^Brainstorm: the login page/);
});

test("a run still going is not finished; a failed one is explained, not summarised", async () => {
  assert.deepStrictEqual(await work.finish("/p", "r", async () => "", fakes({ run: { active: true } }).d), { done: false });
  const bad = await work.finish("/p", "r", async () => "", fakes({ run: { active: false, status: "failed", error: "usage limit reached" } }).d);
  assert.strictEqual(bad.ok, false);
  assert.match(bad.say, /usage limit/);
  const quiet = await work.finish("/p", "r", async () => { throw new Error("offline"); }, fakes().d);
  assert.match(quiet.say, /Agent swarm tab/);          // the summary failed, the ideas are still reachable
  assert.strictEqual(quiet.ok, true);
});
