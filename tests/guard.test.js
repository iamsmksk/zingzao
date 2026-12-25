// Safety rules: secrets are hidden before text goes to a model, and deleting files needs a yes.
const test = require("node:test");
const assert = require("node:assert");
const guard = require("../extension/guard");

const fake = (s) => s; // the values below are made up, built from pieces so no scanner mistakes this file for a leak
const KEY = fake("sk-" + "a1B2".repeat(8));
const GH = fake("ghp_" + "x9Y8".repeat(10));
const AWS = fake("AKIA" + "ABCDEFGH12345678");

test("hides keys and tokens and says what it hid", () => {
  const g = guard.scrub("use " + KEY + " and " + GH + " and " + AWS + " please");
  assert.ok(!g.text.includes(KEY) && !g.text.includes(GH) && !g.text.includes(AWS));
  assert.strictEqual(g.count, 3);
  assert.ok(g.text.startsWith("use [hidden") && g.text.endsWith("please"));
  assert.ok(g.kinds.includes("API key") && g.kinds.includes("GitHub token") && g.kinds.includes("AWS key"));
});

test("hides the value of a password or key setting but keeps its name", () => {
  const g = guard.scrub('DB_PASSWORD="hunter2hunter2"\napi_key: abcdef123456\nTOKEN=zzzzzzzz');
  assert.ok(g.text.includes("DB_PASSWORD=\"[hidden secret value]"));
  assert.ok(g.text.includes("api_key: [hidden secret value]"));
  assert.ok(g.text.includes("TOKEN=[hidden secret value]"));
  assert.ok(!/hunter2|abcdef123456|zzzzzzzz/.test(g.text));
  assert.strictEqual(g.count, 3);
});

test("hides a private key block, a bearer token and a login token", () => {
  const block = "-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\ndef\n-----END RSA PRIVATE KEY-----";
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk";
  const g = guard.scrub(block + "\nAuthorization: Bearer abcdefghij0123456789xyz\n" + jwt);
  assert.ok(!/MIIE|abcdefghij0123456789|eyJhbGci/.test(g.text));
  assert.ok(g.text.includes("Bearer [hidden bearer token]"));
  assert.strictEqual(g.count, 3);
});

test("hides a real card number but not an ordinary long number", () => {
  const g = guard.scrub("card 4111 1111 1111 1111 and order 1234567890123");
  assert.ok(g.text.includes("[hidden card number]"));
  assert.ok(g.text.includes("order 1234567890123"));
  assert.strictEqual(g.count, 1);
});

test("leaves ordinary text, code and short values alone", () => {
  const text = "Fix the login page.\nconst token = getToken();\npassword: short\nsee https://example.com/a-b-c and v1.2.3";
  const g = guard.scrub(text);
  assert.strictEqual(g.text, text);
  assert.strictEqual(g.count, 0);
  assert.strictEqual(guard.note(g), "");
});

test("does not hide the same thing twice and handles empty input", () => {
  const once = guard.scrub("TOKEN=abcdefgh12345").text;
  assert.strictEqual(guard.scrub(once).count, 0);
  assert.deepStrictEqual(guard.scrub(undefined), { text: "", count: 0, kinds: [] });
});

test("the note tells the person how many values were hidden", () => {
  assert.match(guard.note(guard.scrub(KEY)), /hid 1 secret-looking value \(API key\)/);
  assert.match(guard.note(guard.scrub(KEY + " " + GH)), /hid 2 secret-looking values/);
});

test("finds the files a run would delete", () => {
  const files = [{ file: "a.py", change: "modified" }, { file: "old.py", change: "deleted" }, { file: "b.py", change: "added" }, { file: "gone/c.py", change: "deleted" }];
  assert.deepStrictEqual(guard.deletions(files), ["old.py", "gone/c.py"]);
  assert.deepStrictEqual(guard.deletions(undefined), []);
  assert.deepStrictEqual(guard.deletions([{ file: "a", change: "added" }]), []);
});

test("the delete question names the files and says there is a backup", () => {
  const q = guard.deleteQuestion(["old.py"]);
  assert.strictEqual(q.title, "Delete 1 file from your project?");
  assert.ok(q.detail.includes("old.py") && /backup/i.test(q.detail));
  const many = guard.deleteQuestion(Array.from({ length: 20 }, (_, i) => "f" + i + ".py"));
  assert.ok(many.title.startsWith("Delete 20 files") && many.detail.includes("and 8 more"));
});

// ---- where it is used: nothing secret-looking reaches the run's goal or what is sent to a model
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");

test("a goal with a key in it is stored and run with the key hidden", { skip: !swarm.ready() }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
  const env = { ZING_SWARM_WORK: path.join(d, "work") };
  const s = swarm.start(d, "Call the API with " + KEY + " and report", "practice", env, { home: d });
  assert.strictEqual(s.hidden, 1);
  assert.match(s.hiddenNote, /hid 1 secret-looking value/);
  const file = path.join(d, ".zing", "swarm", s.id, "events.jsonl");
  for (let i = 0; i < 100 && !(fs.existsSync(file) && fs.readFileSync(file, "utf8").includes("run-start")); i++) await new Promise((r) => setTimeout(r, 100));
  const raw = fs.readFileSync(file, "utf8");
  assert.ok(!raw.includes(KEY));
  assert.ok(raw.includes("[hidden API key]"));
  swarm.stopAll();
});

test("a goal with nothing secret in it reports nothing hidden", { skip: !swarm.ready() }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
  const s = swarm.start(d, "Fix the typo on the home page", "practice", { ZING_SWARM_WORK: path.join(d, "work") }, { home: d });
  assert.strictEqual(s.hidden, 0);
  assert.strictEqual(s.hiddenNote, "");
  swarm.stopAll();
});
