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

// ---- 0.51.0: "done when" and "only change these files" on every card
test("done-when lines and allowed files are tidied, checked and capped", () => {
  const d = tmp();
  cm.set(d, "t-1", { doneWhen: "  Clear button removes ticked items \n\n  Test passes  ", onlyFiles: "todo.js, tests/*.js\nindex.html" });
  const c = cm.get(d, "t-1");
  assert.deepStrictEqual(c.doneWhen, ["Clear button removes ticked items", "Test passes"]);
  assert.deepStrictEqual(c.onlyFiles, ["todo.js", "tests/*.js", "index.html"]);
  cm.set(d, "t-1", { doneWhen: ["a", "b"], onlyFiles: [] });
  assert.deepStrictEqual([cm.get(d, "t-1").doneWhen, cm.get(d, "t-1").onlyFiles], [["a", "b"], []]);
  cm.set(d, "t-2", { doneWhen: Array.from({ length: 20 }, (_, i) => "line " + i).join("\n") });
  assert.strictEqual(cm.get(d, "t-2").doneWhen.length, 8);
  assert.strictEqual(cm.get(d, "t-2").doneWhen[0], "line 0");
  cm.set(d, "t-3", { doneWhen: "x".repeat(500) });
  assert.strictEqual(cm.get(d, "t-3").doneWhen[0].length, 200);
});

test("a file path that leaves the project, or is not a plain path, is refused", () => {
  const d = tmp();
  for (const bad of ["../secret.txt", "/etc/passwd", "C:\\Windows\\x", "a/../../b", "a b;rm -rf", "x".repeat(130)]) assert.throws(() => cm.set(d, "t-1", { onlyFiles: bad }), /file/i, bad);
  assert.deepStrictEqual(cm.get(d, "t-1").onlyFiles, []);
});

test("what the agents read says when it is done and which files they may change", () => {
  const d = tmp();
  assert.strictEqual(cm.specText(d, "t-1"), "");
  cm.set(d, "t-1", { doneWhen: "The Clear button removes ticked items\nA test covers it", onlyFiles: "todo.js, tests/*.js" });
  assert.strictEqual(cm.specText(d, "t-1"), "It is done when:\n- The Clear button removes ticked items\n- A test covers it\nOnly change these files: todo.js, tests/*.js");
  cm.set(d, "t-2", { onlyFiles: "todo.js" });
  assert.strictEqual(cm.specText(d, "t-2"), "Only change these files: todo.js");
});

test("a card can pin one model and one skill, and nothing else is accepted", () => {
  const d = tmp();
  assert.strictEqual(cm.get(d, "t-1").model, "");
  assert.strictEqual(cm.get(d, "t-1").skill, "");
  cm.set(d, "t-1", { model: "opus", skill: "security-review" });
  assert.strictEqual(cm.get(d, "t-1").model, "opus");
  assert.strictEqual(cm.get(d, "t-1").skill, "security-review");
  assert.throws(() => cm.set(d, "t-1", { model: "gpt-9" }), /haiku, sonnet, opus/);
  assert.throws(() => cm.set(d, "t-1", { skill: "a/b" }), /skill name/);
  assert.throws(() => cm.set(d, "t-1", { skill: "x".repeat(81) }), /skill name/);
  assert.strictEqual(cm.get(d, "t-1").model, "opus", "a refused change keeps what was there");
  cm.set(d, "t-1", { model: "", skill: "" });
  assert.strictEqual(cm.get(d, "t-1").model, "");
});

test("a card can say what must not change and when to stop and ask, and the agents are told", () => {
  const d = tmp();
  cm.set(d, "t-1", { doneWhen: "it works", mustNot: "the /login response shape\nthe database schema", stopWhen: "a migration is needed" });
  const c = cm.get(d, "t-1");
  assert.deepStrictEqual(c.mustNot, ["the /login response shape", "the database schema"]);
  assert.deepStrictEqual(c.stopWhen, ["a migration is needed"]);
  const t = cm.specText(d, "t-1");
  assert.match(t, /It is done when:\n- it works/);
  assert.match(t, /Do not change or break:\n- the \/login response shape\n- the database schema/);
  assert.match(t, /Stop and put your question in "blocked", instead of guessing, if:\n- a migration is needed/);
  cm.set(d, "t-1", { mustNot: Array(10).fill("x".repeat(300)), stopWhen: Array(10).fill("y") });
  assert.strictEqual(cm.get(d, "t-1").mustNot.length, 6);
  assert.strictEqual(cm.get(d, "t-1").mustNot[0].length, 200);
  assert.strictEqual(cm.get(d, "t-1").stopWhen.length, 4);
});

test("a card can be snoozed to a real day after today, and letting it go clears that", () => {
  const d = tmp();
  const now = Date.UTC(2026, 11, 20, 12);
  cm.snooze(d, "t-1", "2026-12-24", now);
  assert.strictEqual(cm.get(d, "t-1").snooze, "2026-12-24");
  assert.throws(() => cm.snooze(d, "t-1", "next monday", now), /real date/);
  assert.throws(() => cm.snooze(d, "t-1", "2026-02-31", now), /real date/);
  assert.throws(() => cm.snooze(d, "t-1", "2026-12-20", now), /after today/);
  assert.throws(() => cm.snooze(d, "t-1", "2026-12-19", now), /after today/);
  assert.strictEqual(cm.get(d, "t-1").snooze, "2026-12-24", "a refused change keeps what was there");
  cm.release(d, "t-1");
  assert.strictEqual(cm.get(d, "t-1").snooze, "");
});

test("a card can ask for more rounds of fixing, from 1 to 6", () => {
  const d = tmp();
  cm.set(d, "T-1", { rounds: 4 });
  assert.strictEqual(cm.get(d, "T-1").rounds, 4);
  cm.set(d, "T-1", { rounds: "" });
  assert.strictEqual(cm.get(d, "T-1").rounds, 0);
  for (const bad of [7, -1, 1.5, "lots"]) assert.throws(() => cm.set(d, "T-1", { rounds: bad }), /1 and 6/);
});

test("files can be attached to a card: project paths only, no secrets, up to 8, and the agents are told", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "attach-"));
  cm.attach(d, "T-1", ["docs/sketch.png", "src/app.js"]);
  cm.attach(d, "T-1", "src/app.js");                                   // again: no repeat
  assert.deepStrictEqual(cm.get(d, "T-1").attached, ["docs/sketch.png", "src/app.js"]);
  assert.match(cm.specText(d, "T-1"), /Open and read them first[\s\S]*- docs\/sketch\.png[\s\S]*- src\/app\.js/);
  for (const bad of ["../outside.txt", "/etc/passwd", "C:/Windows/x.txt", ".env", "config/.env.local", "keys/id_rsa", "cert/site.pem", ".git/config", "dir/"]) assert.throws(() => cm.attach(d, "T-2", bad), /not a file inside|will not attach/, bad);
  assert.deepStrictEqual(cm.get(d, "T-2").attached, []);
  cm.detach(d, "T-1", "src/app.js");
  assert.deepStrictEqual(cm.get(d, "T-1").attached, ["docs/sketch.png"]);
  for (let i = 0; i < 7; i++) cm.attach(d, "T-3", "f" + i + ".txt");
  cm.attach(d, "T-3", "f7.txt");
  assert.throws(() => cm.attach(d, "T-3", "f8.txt"), /up to 8/);
  assert.strictEqual(cm.get(d, "T-3").attached.length, 8);
});
