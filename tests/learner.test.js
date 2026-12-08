const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const L = require("../extension/learner");

const HEAD = "| Item | Pattern | Reason | Added | Next review | Interval | Status |\n|------|---|---|---|---|---|---|\n";
function root(rows = "") {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), "zing-"));
  fs.mkdirSync(path.join(r, "progress"));
  fs.writeFileSync(path.join(r, "progress", "review-queue.md"), "# Queue\n\n" + HEAD + rows);
  return r;
}
const row = (item, next, interval) => `| ${item} | loops | x | 2026-12-01 | ${next} | ${interval} | open |\n`;

test("due lists only open items whose date has arrived", () => {
  const r = root(row("a", "2026-12-08", 1) + row("b", "2026-12-20", 3));
  assert.deepStrictEqual(L.due(r, "2026-12-08").map((d) => d.item), ["a"]);
});

test("solving a due review alone moves to the next interval, then clears", () => {
  const r = root(row("a", "2026-12-08", 1) + row("c", "2026-12-08", 30));
  L.record(r, { item: "a", type: "run", passed: 3, total: 3, hidden: true }, "2026-12-08");
  L.record(r, { item: "c", type: "run", passed: 3, total: 3, hidden: true }, "2026-12-08");
  const text = fs.readFileSync(path.join(r, "progress", "review-queue.md"), "utf8");
  assert.match(text, /\| a \| loops \| x \| 2026-12-01 \| 2026-12-11 \| 3 \| open \|/);
  assert.match(text, /\| c \|.*\| 30 \| cleared \|/);
});

test("a review solved after a deep hint goes back to one day", () => {
  const r = root(row("a", "2026-12-08", 7));
  L.record(r, { item: "a", type: "hint", rung: 3 }, "2026-12-08");
  L.record(r, { item: "a", type: "run", passed: 3, total: 3, hidden: true }, "2026-12-08");
  assert.match(fs.readFileSync(path.join(r, "progress", "review-queue.md"), "utf8"), /2026-12-09 \| 1 \| open/);
});

test("four failed runs add the item to the queue once", () => {
  const r = root();
  for (let i = 0; i < 6; i++) L.record(r, { item: "d", pattern: "dp", type: "run", passed: 0, total: 2 }, "2026-12-08");
  const text = fs.readFileSync(path.join(r, "progress", "review-queue.md"), "utf8");
  assert.strictEqual(text.match(/\| d \|/g).length, 1);
});

test("summary names weak patterns and suggest prefers due reviews", () => {
  const r = root();
  L.record(r, { item: "d", pattern: "dp", type: "run", passed: 0, total: 2 }, "2026-12-08");
  L.record(r, { item: "e", pattern: "loops", type: "run", passed: 2, total: 2 }, "2026-12-08");
  assert.strictEqual(L.summary(r).weak[0], "dp");
  const items = [{ id: "e", pattern: "loops", solved: true }, { id: "f", pattern: "dp", solved: false }];
  assert.strictEqual(L.suggest(r, items, "2026-12-08").item, "f");
  fs.appendFileSync(path.join(r, "progress", "review-queue.md"), row("e", "2026-12-01", 1));
  assert.strictEqual(L.suggest(r, items, "2026-12-08").item, "e");
});

test("a damaged memory file is kept aside, not fatal", () => {
  const r = root();
  fs.writeFileSync(path.join(r, "progress", "learner-memory.json"), "{oops");
  L.record(r, { item: "d", type: "predict", right: true }, "2026-12-08");
  assert.strictEqual(L.summary(r).events, 1);
  assert.ok(fs.existsSync(path.join(r, "progress", "learner-memory.json.bad")));
});
