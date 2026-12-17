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
