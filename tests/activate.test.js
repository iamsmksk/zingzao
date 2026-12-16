const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { spawnSync } = require("child_process");

const run = (trusted) => spawnSync(process.execPath, [path.join(__dirname, "activate_smoke.js")], { encoding: "utf8", env: { ...process.env, TRUSTED: trusted ? "1" : "0" } }).stdout;

test("in your own folder the extension activates and shows a button for every coding agent", () => {
  const out = run(true);
  assert.match(out, /^activated/);
  for (const b of ["Claude Code", "Codex", "Gemini", "Cline", "Agent hub"]) assert.ok(out.includes(b), b + " button missing:\n" + out);
  assert.doesNotMatch(out, /not trusted/);
});

test("in a folder that is not trusted it says why the agents are off", () => {
  assert.match(run(false), /Folder not trusted: agents are off/);
});
