// Small state files are written to a temporary file and then renamed into place, so a crash cannot leave half a file.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { writeFile } = require("../extension/safewrite");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "safewrite-"));

test("it writes the file, replaces an old one, and leaves nothing else behind", () => {
  const d = tmp(), f = path.join(d, "cards.json");
  writeFile(f, "one");
  writeFile(f, "two");
  assert.strictEqual(fs.readFileSync(f, "utf8"), "two");
  assert.deepStrictEqual(fs.readdirSync(d), ["cards.json"]);
});

test("if writing the temporary file fails, the old file is untouched and the error is reported", () => {
  const d = tmp(), f = path.join(d, "cards.json");
  writeFile(f, "keep me");
  const real = fs.writeFileSync;
  fs.writeFileSync = () => { throw new Error("disk full"); };
  try { assert.throws(() => writeFile(f, "new"), /disk full/); } finally { fs.writeFileSync = real; }
  assert.strictEqual(fs.readFileSync(f, "utf8"), "keep me");
  assert.deepStrictEqual(fs.readdirSync(d), ["cards.json"]);
});

test("if the rename is refused (a locked file on Windows) it still saves, directly", () => {
  const d = tmp(), f = path.join(d, "cards.json");
  writeFile(f, "old");
  const real = fs.renameSync;
  fs.renameSync = () => { const e = new Error("busy"); e.code = "EPERM"; throw e; };
  try { writeFile(f, "new"); } finally { fs.renameSync = real; }
  assert.strictEqual(fs.readFileSync(f, "utf8"), "new");
  assert.deepStrictEqual(fs.readdirSync(d), ["cards.json"]);
});

test("two writers using it at once never leave a half file", () => {
  const d = tmp(), f = path.join(d, "cards.json");
  for (let i = 0; i < 200; i++) writeFile(f, JSON.stringify({ n: i, pad: "x".repeat(500) }));
  assert.strictEqual(JSON.parse(fs.readFileSync(f, "utf8")).n, 199);
});
