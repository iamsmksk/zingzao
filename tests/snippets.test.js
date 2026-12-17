const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const sn = require("../extension/snippets");

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "zsn-"));

test("starts empty, adds, replaces the same name (any case), removes", () => {
  const h = home();
  assert.deepStrictEqual(sn.list(h), []);
  sn.add(h, "Beginner", "Keep it simple, I am a beginner.");
  sn.add(h, "Test first", "Write a test first.");
  assert.strictEqual(sn.list(h).length, 2);
  sn.add(h, "beginner", "Explain every step.");
  assert.deepStrictEqual(sn.list(h).map((x) => x.name + ":" + x.text), ["beginner:Explain every step.", "Test first:Write a test first."]);
  sn.remove(h, "Test first");
  assert.deepStrictEqual(sn.list(h).map((x) => x.name), ["beginner"]);
});

test("plain refusals for empty or too long input and for too many snippets", () => {
  const h = home();
  assert.throws(() => sn.add(h, "  ", "x"), /short name/);
  assert.throws(() => sn.add(h, "a", "  "), /text to save/);
  assert.throws(() => sn.add(h, "n".repeat(31), "x"), /30 letters/);
  assert.throws(() => sn.add(h, "a", "t".repeat(601)), /600 letters/);
  for (let i = 0; i < 30; i++) sn.add(h, "s" + i, "t");
  assert.throws(() => sn.add(h, "one more", "t"), /already have 30/);
  sn.add(h, "s3", "changed");
  assert.strictEqual(sn.list(h).length, 30);
});

test("a damaged file reads as empty, and odd entries are dropped", () => {
  const h = home(); fs.mkdirSync(path.join(h, ".zingzao"));
  fs.writeFileSync(path.join(h, ".zingzao", "snippets.json"), "{not json");
  assert.deepStrictEqual(sn.list(h), []);
  fs.writeFileSync(path.join(h, ".zingzao", "snippets.json"), JSON.stringify([{ name: "ok", text: "fine" }, { name: 3, text: "x" }, null, "x"]));
  assert.deepStrictEqual(sn.list(h), [{ name: "ok", text: "fine" }]);
});
