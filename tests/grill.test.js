// "I have an idea": a few questions first, then tasks in order, then onto the Board.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const beads = require("../extension/beads");
const kanban = require("../extension/kanban");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "grill-"));
const env = { ZING_GRILL: "practice" };
const opts = { skip: !swarm.ready() && "LangGraph is not set up on this machine", timeout: 120000 };

test("an idea comes back as questions, each with answers to pick from", opts, async () => {
  const r = await swarm.grill(tmp(), { idea: "I want a notes app" }, env);
  assert.ok(r.questions.length >= 1 && r.questions.length <= 6);
  for (const q of r.questions) assert.ok(q.q && q.options.length >= 2);
});
test("answers come back as tasks that say what they wait for", opts, async () => {
  const r = await swarm.grill(tmp(), { idea: "I want a notes app", answers: [{ q: "Where are notes saved?", a: "In the browser" }] }, env);
  assert.ok(r.tasks.length >= 2);
  r.tasks.forEach((t, i) => assert.ok(t.title && t.after.every((n) => n < i)));
});
test("an empty idea is refused without calling anyone", async () => {
  await assert.rejects(() => swarm.grill(tmp(), { idea: "   " }, env), /idea first/);
});

const bopts = { skip: !beads.installed() && "beads is not installed", timeout: 120000 };
test("the tasks land on the board in order, with the later ones Blocked", bopts, () => {
  const d = tmp();
  beads.setup(d);
  const ids = beads.plan(d, [{ title: "A page to write a note", text: "", after: [] }, { title: "Keep notes after a reload", text: "", after: [0] }, { title: "Search the notes", text: "", after: [1] }]);
  assert.strictEqual(ids.length, 3);
  const col = (id) => kanban.columns({ beads: beads.list(d) }).find((c) => c.cards.some((x) => x.id === id)).id;
  assert.deepStrictEqual(ids.map(col), ["todo", "blocked", "blocked"]);
});
test("a task waiting for one you removed, or for a later one, just doesn't wait for it", bopts, () => {
  const d = tmp();
  beads.setup(d);
  const ids = beads.plan(d, [{ title: "one", after: [7, 1] }, { title: "two", after: [0, "x", 1] }]);
  const all = beads.list(d);
  assert.deepStrictEqual(all.find((b) => b.id === ids[0]).blockedBy, []);
  assert.deepStrictEqual(all.find((b) => b.id === ids[1]).blockedBy, [ids[0]]);
});
