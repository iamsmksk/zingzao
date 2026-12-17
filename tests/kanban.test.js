// One board over everything: harness tickets, beads tasks, and what the swarm is doing with them.
const test = require("node:test");
const assert = require("node:assert");
let kanban = null; try { kanban = require("../extension/kanban"); } catch (_) {}

const src = {
  work: { bugs: [{ id: "BUG-0001", title: "crash" }, { id: "BUG-0002", title: "typo" }], followups: [{ id: "FUP-0001", title: "save todos" }] },
  plan: { items: [{ id: "SPC-0001", title: "web page", passes: false, closed: false }, { id: "SPC-0002", title: "old", passes: true, closed: false }] },
  claims: [{ target: "BUG-0002", by: "codex", role: "build" }, { target: "FUP-0001", by: "swarm", role: "build" }],
  runs: [{ id: "run-a", ticket: "FUP-0001", status: "waiting" }],
  beads: [{ id: "t-1", title: "Database", status: "open", holder: "", blockedBy: [] }, { id: "t-2", title: "Login", status: "open", holder: "", blockedBy: ["t-1"] },
    { id: "t-3", title: "Docs", status: "in_progress", holder: "swarm", blockedBy: [] }, { id: "t-4", title: "Logo", status: "closed", holder: "", blockedBy: [] }],
};
const where = (b) => Object.fromEntries(b.flatMap((c) => c.cards.map((x) => [x.id, c.id])));

test("every ticket lands in exactly one column, by what is true of it now", () => {
  assert.deepStrictEqual(where(kanban.columns({ ...src, runs: [...src.runs, { id: "run-b", ticket: "t-3", status: "running" }] })), {
    "BUG-0001": "todo", "SPC-0001": "todo", "t-1": "todo",
    "t-2": "blocked",
    "BUG-0002": "doing", "t-3": "doing",
    "FUP-0001": "waiting",
    "SPC-0002": "done", "t-4": "done",
  });
});

test("a blocked card says what it waits for, by name", () => {
  const c = kanban.columns(src).find((x) => x.id === "blocked").cards[0];
  assert.match(c.note, /waiting for: Database/);
});

test("only a free, unblocked ticket can be given to the agents, and a card with a run can be opened", () => {
  const all = kanban.columns(src).flatMap((c) => c.cards);
  assert.deepStrictEqual(all.filter((x) => x.give).map((x) => x.id).sort(), ["BUG-0001", "SPC-0001", "t-1"]);
  assert.strictEqual(all.find((x) => x.id === "FUP-0001").run, "run-a");
});

test("an empty project gives five empty columns", () => {
  assert.deepStrictEqual(kanban.columns({}).map((c) => [c.id, c.cards.length]), [["todo", 0], ["blocked", 0], ["doing", 0], ["waiting", 0], ["done", 0]]);
});

test("a task that others wait for says how many it unlocks, and stops saying it once they are done", () => {
  const card = (s, id) => kanban.columns(s).flatMap((c) => c.cards).find((x) => x.id === id);
  assert.strictEqual(card(src, "t-1").unlocks, 1);
  assert.strictEqual(card(src, "t-2").unlocks, undefined);
  const two = { ...src, beads: [...src.beads, { id: "t-5", title: "Signup", status: "open", holder: "", blockedBy: ["t-1"] }] };
  assert.strictEqual(card(two, "t-1").unlocks, 2);
  const finished = { ...src, beads: src.beads.map((b) => (b.id === "t-2" ? { ...b, status: "closed" } : b)) };
  assert.strictEqual(card(finished, "t-1").unlocks, undefined);
});

// ---- 0.50.0: priority, due date, who, age, history, holding, and stopping after repeated failures
const fail = (id, started, status = "failed") => ({ id, ticket: "t-1", status, started, error: "boom", agents: [] });
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const one = (extra) => ({ beads: [{ id: "t-1", title: "Login", status: "open", holder: "", blockedBy: [] }], now: NOW, ...extra });
const cardOf = (s, id = "t-1") => kanban.columns(s).flatMap((c) => c.cards.map((x) => ({ ...x, col: c.id }))).find((x) => x.id === id);

test("cards in a column are put in priority order, and a card says its priority and due date", () => {
  const s = { now: NOW, beads: ["a", "b", "c", "d"].map((id) => ({ id, title: id, status: "open", holder: "", blockedBy: [] })),
    meta: { a: { priority: "low" }, b: { priority: "critical" }, c: {}, d: { priority: "high", due: "2026-12-19" } } };
  assert.deepStrictEqual(kanban.columns(s).find((c) => c.id === "todo").cards.map((x) => x.id), ["b", "d", "c", "a"]);
  const d = cardOf(s, "d");
  assert.deepStrictEqual([d.priority, d.due, d.late], ["high", "2026-12-19", true]);
  assert.strictEqual(cardOf(s, "c").priority, "medium");
  assert.strictEqual(cardOf({ ...s, meta: { c: { due: "2026-12-20" } } }, "c").late, false);
});

test("three failures in a row park a task in Blocked and it can no longer be given, until you let it go", () => {
  const runs = [fail("r1", 100), fail("r2", 200), fail("r3", 300)];
  const c = cardOf(one({ runs }));
  assert.strictEqual(c.col, "blocked");
  assert.ok(!c.give);
  assert.strictEqual(c.parked, true);
  assert.match(c.note, /failed 3 times in a row/);
  assert.strictEqual(cardOf(one({ runs: runs.slice(0, 2) })).col, "todo");
  assert.strictEqual(cardOf(one({ runs: [fail("r1", 100), { ...fail("r2", 200), status: "deployed" }, fail("r3", 300), fail("r4", 400)] })).col, "todo");
  assert.strictEqual(cardOf(one({ runs, meta: { "t-1": { resetAt: 350 * 1000 } } })).col, "todo");
  assert.strictEqual(cardOf(one({ runs: [...runs, fail("r4", 400, "stopped")] })).col, "blocked");
});

test("a card you put on hold sits in Blocked and says so", () => {
  const c = cardOf(one({ meta: { "t-1": { hold: true } } }));
  assert.deepStrictEqual([c.col, c.held, !!c.give], ["blocked", true, false]);
  assert.match(c.note, /on hold/);
});

test("a card says who has it, how long it has been on the board, how many notes, and its history", () => {
  const meta = { "t-1": { seen: NOW - 2 * 3600 * 1000, notes: [{ at: 1, by: "you", text: "x" }, { at: 2, by: "you", text: "y" }] } };
  const c = cardOf(one({ meta, runs: [{ ...fail("r1", 100), status: "rejected" }, fail("r2", 200)] }));
  assert.strictEqual(c.age, "2 hours");
  assert.strictEqual(c.notes, 2);
  assert.deepStrictEqual(c.history.map((h) => h.run), ["r2", "r1"]);
  assert.match(c.history[0].text, /boom/);
  assert.match(c.history[1].text, /turned it down/i);
  const held = cardOf({ beads: [{ id: "t-1", title: "L", status: "in_progress", holder: "codex", blockedBy: [] }], now: NOW });
  assert.strictEqual(held.who, "codex");
  assert.strictEqual(cardOf(one({ runs: [{ id: "r", ticket: "t-1", status: "running", started: 1, agents: [], solo: "fixer" }] })).who, "fixer");
  assert.strictEqual(cardOf(one()).who, "");
});

test("the details of a task come with its card", () => {
  const c = cardOf({ beads: [{ id: "t-1", title: "L", text: "Use the existing blue.", status: "open", holder: "", blockedBy: [] }], now: NOW });
  assert.strictEqual(c.text, "Use the existing blue.");
});

test("a plan item shows the done-when and files it already has, and a card shows the ones you wrote", () => {
  const s = { now: NOW, plan: { items: [{ id: "SPC-0001", title: "web page", passes: false, closed: false, contract: { acceptance: ["page opens", "list shows"], files: ["index.html", "src/*.js"] } }] },
    beads: [{ id: "t-1", title: "L", status: "open", holder: "", blockedBy: [] }], meta: { "t-1": { doneWhen: ["it works"], onlyFiles: ["a.js"] } } };
  const p = cardOf(s, "SPC-0001"), b = cardOf(s, "t-1");
  assert.deepStrictEqual([p.doneWhen, p.onlyFiles, p.fromPlan], [["page opens", "list shows"], ["index.html", "src/*.js"], true]);
  assert.deepStrictEqual([b.doneWhen, b.onlyFiles, !!b.fromPlan], [["it works"], ["a.js"], false]);
  assert.strictEqual(cardOf(one()).doneWhen, undefined);
});

test("the review warns about files the agents changed outside the list you gave", () => {
  const approval = { kind: "final", review: "done", files: [{ file: "todo.js", change: "modified" }, { file: "docs/readme.md", change: "added" }, { file: "tests/a.test.js", change: "added" }], tests: { ran: true, output: "" }, checks: {} };
  const waiting = { id: "r", ticket: "t-1", status: "waiting", started: 1, agents: [], approval };
  const w = (meta) => cardOf(one({ runs: [waiting], meta })).review.warns.filter((x) => /outside/.test(x));
  assert.strictEqual(w({}).length, 0);
  const warned = w({ "t-1": { onlyFiles: ["todo.js", "tests/*.js"] } });
  assert.strictEqual(warned.length, 1);
  assert.match(warned[0], /docs\/readme\.md/);
  assert.doesNotMatch(warned[0], /todo\.js|tests/);
  assert.strictEqual(w({ "t-1": { onlyFiles: ["**"] } }).length, 0);
});

test("the review warns when your folder changed after the agents started, since approving would be refused", () => {
  const approval = { kind: "final", review: "done", files: [{ file: "todo.js", change: "modified" }], tests: { ran: true, output: "" }, checks: {} };
  const w = (stale) => cardOf(one({ runs: [{ id: "r", ticket: "t-1", status: "waiting", started: 1, agents: [], approval, stale }] })).review.warns.filter((x) => /changed since/.test(x));
  assert.strictEqual(w([]).length, 0);
  const got = w(["todo.js", "index.html"]);
  assert.strictEqual(got.length, 1);
  assert.match(got[0], /todo\.js, index\.html/);
});

// ---- 0.61.0: snooze until a date
test("a snoozed card waits in Blocked until its day, then comes back by itself", () => {
  const meta = { "t-1": { snooze: "2026-12-24" } };
  const c = cardOf(one({ meta }));
  assert.strictEqual(c.col, "blocked");
  assert.strictEqual(c.snoozed, "2026-12-24");
  assert.match(c.note, /snoozed until 2026-12-24/);
  assert.strictEqual(kanban.holdReason([], meta["t-1"], NOW), "snoozed");
  const later = cardOf(one({ meta, now: Date.UTC(2026, 11, 24, 8, 0, 0) }));
  assert.strictEqual(later.col, "todo", "on the day itself it is back");
  assert.strictEqual(later.woke, "2026-12-24");
  assert.strictEqual(kanban.holdReason([], meta["t-1"], Date.UTC(2026, 11, 25)), "");
});
