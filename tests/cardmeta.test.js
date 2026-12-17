// What the Board remembers about each card: priority, due date, notes, when it first appeared, and whether you put it on hold.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
let cm = null; try { cm = require("../extension/cardmeta"); } catch (_) {}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cardmeta-"));

test("priority and due date are checked, and a bad value is refused, not stored", () => {
  const d = tmp();
  cm.set(d, "t-1", { priority: "critical", due: "2026-12-24" });
  assert.deepStrictEqual([cm.get(d, "t-1").priority, cm.get(d, "t-1").due], ["critical", "2026-12-24"]);
  assert.throws(() => cm.set(d, "t-1", { priority: "urgent!!" }), /priority/i);
  assert.throws(() => cm.set(d, "t-1", { due: "next week" }), /date/i);
  assert.throws(() => cm.set(d, "t-1", { due: "2026-02-31" }), /date/i);
  assert.strictEqual(cm.get(d, "t-1").priority, "critical");
  cm.set(d, "t-1", { due: "" });
  assert.strictEqual(cm.get(d, "t-1").due, "");
});

test("a card id that is not a plain id is refused", () => {
  const d = tmp();
  for (const bad of ["../x", "a b", "", "__proto__", "x".repeat(80)]) assert.throws(() => cm.set(d, bad, { priority: "low" }), /id/i);
});

test("the first time a card is seen is kept, and never moves", () => {
  const d = tmp();
  cm.touch(d, ["a", "b"], 1000);
  cm.touch(d, ["a", "c"], 5000);
  assert.deepStrictEqual(["a", "b", "c"].map((i) => cm.get(d, i).seen), [1000, 1000, 5000]);
});

test("notes keep who wrote them, are trimmed and capped, and read back oldest first", () => {
  const d = tmp();
  cm.addNote(d, "t-1", "  Use the blue we already have  ", "you", 10);
  cm.addNote(d, "t-1", "x".repeat(900), "you", 20);
  const n = cm.get(d, "t-1").notes;
  assert.strictEqual(n[0].text, "Use the blue we already have");
  assert.strictEqual(n[1].text.length, 600);
  assert.throws(() => cm.addNote(d, "t-1", "   ", "you"), /note/i);
  for (let i = 0; i < 40; i++) cm.addNote(d, "t-2", "n" + i, "you", i);
  assert.strictEqual(cm.get(d, "t-2").notes.length, 30);
  assert.strictEqual(cm.get(d, "t-2").notes[29].text, "n39");
});

test("what the agents get to read is the notes, marked as the person's words", () => {
  const d = tmp();
  assert.strictEqual(cm.notesText(d, "t-1"), "");
  cm.addNote(d, "t-1", "keep the colours", "you", 1);
  cm.addNote(d, "t-1", "and the font", "you", 2);
  const t = cm.notesText(d, "t-1");
  assert.match(t, /notes on this task/i);
  assert.match(t, /- keep the colours\n- and the font/);
});

test("holding a card, and letting it go again, also forgets earlier failures", () => {
  const d = tmp();
  cm.hold(d, "t-1");
  assert.strictEqual(cm.get(d, "t-1").hold, true);
  cm.release(d, "t-1", 9000);
  assert.deepStrictEqual([cm.get(d, "t-1").hold, cm.get(d, "t-1").resetAt], [false, 9000]);
});

test("a damaged file is treated as empty, and the file stays out of git", () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, ".zing", "swarm"), { recursive: true });
  fs.writeFileSync(path.join(d, ".zing", "swarm", "board.json"), "{not json");
  assert.deepStrictEqual(cm.get(d, "t-9").notes, []);
  cm.set(d, "t-9", { priority: "low" });
  assert.strictEqual(fs.readFileSync(path.join(d, ".zing", "swarm", ".gitignore"), "utf8").trim(), "*");
});
