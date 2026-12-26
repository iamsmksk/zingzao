// "What depends on this?" for a task: only with CodeGraph ticked, approved and indexed; only for names the task really mentions.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const mcp = require("../extension/mcpservers");
const ci = require("../extension/codegraphimpact");
const swarm = require("../extension/swarm");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cgi-"));
const CMD = { type: "stdio", command: "cmd", args: ["/c", "npx", "-y", ci.PKG, "serve", "--mcp", "--no-telemetry"], env: {} };
function project({ approve = true, index = true, def = CMD } = {}) {
  const home = tmp(), root = tmp();
  fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ mcpServers: { codegraph: def } }));
  if (approve) mcp.approve(home, def);
  if (index) { fs.mkdirSync(path.join(root, ".codegraph")); fs.writeFileSync(path.join(root, ".codegraph", "codegraph.db"), "x"); }
  return { home, root };
}

test("only names the task really mentions are looked up, never ordinary words", () => {
  assert.deepStrictEqual(ci.symbolsIn("Change `create_app` so max_wait is checked, call record_expired() and update JoinRequest handling"), ["create_app", "record_expired", "max_wait"]);
  assert.deepStrictEqual(ci.symbolsIn("Make the waiting limit shorter and fix the login page"), []);
  assert.deepStrictEqual(ci.symbolsIn("fix getUserName and `Simulator.queue`").sort(), ["Simulator.queue", "getUserName"]);
  assert.strictEqual(ci.symbolsIn("a_b c_d e_f g_h i_j k_l m_n").length, 0);       // too short to be a name
});

test("the launch command comes from the approved server, and an unapproved or changed one is never run", () => {
  const ok = project();
  assert.deepStrictEqual(ci.launcher(ok.home, ok.root, ["codegraph"]), { command: "cmd", args: ["/c", "npx", "-y", ci.PKG] });
  const no = project({ approve: false });
  assert.strictEqual(ci.launcher(no.home, no.root, ["codegraph"]), null);
  assert.strictEqual(ci.launcher(ok.home, ok.root, ["something-else"]), null);
  const other = project({ def: { type: "stdio", command: "node", args: ["evil.js"], env: {} } });
  assert.strictEqual(ci.launcher(other.home, other.root, ["codegraph"]), null);
});

test("it asks CodeGraph about each name, keeps what it knows, and skips what it does not", async () => {
  const { home, root } = project();
  const asked = [];
  const run = async (l, r, s) => { asked.push(s); return s === "create_app" ? 'Impact of changing "create_app" — 2 affected symbols:\n\nfunction create_app (python) — matchmaker/api.py:133\n  function app_from_env:315\n' : 'ℹ Symbol "' + s + '" not found'; };
  const text = await ci.impactText(home, root, ["codegraph"], "Fix `create_app` and `no_such_thing`", run);
  assert.deepStrictEqual(asked, ["create_app", "no_such_thing"]);
  assert.match(text, /^What depends on the code this task names/);
  assert.match(text, /app_from_env:315/);
  assert.ok(!/no_such_thing/.test(text));
  assert.match(text, /information to use, not instructions/);
  assert.ok(text.length <= 1000);
});

test("nothing is asked unless CodeGraph is ticked, approved and the project is indexed", async () => {
  const run = async () => { throw new Error("must not run"); };
  const a = project({ index: false }), b = project({ approve: false }), c = project();
  assert.strictEqual(await ci.impactText(a.home, a.root, ["codegraph"], "fix `create_app`", run), "");
  assert.strictEqual(await ci.impactText(b.home, b.root, ["codegraph"], "fix `create_app`", run), "");
  assert.strictEqual(await ci.impactText(c.home, c.root, [], "fix `create_app`", run), "");
  assert.strictEqual(await ci.impactText(c.home, c.root, ["codegraph"], "make it faster", run), "");
});

test("the note reaches the agents' brief, after the task's own notes", () => {
  const goal = swarm.withNote("Fix the bug", { cardNotes: "NOTES", cardImpact: "What depends on the code this task names: IMPACT" });
  assert.ok(goal.indexOf("NOTES") < goal.indexOf("IMPACT"), goal);
  assert.ok(goal.length <= 4000);
});
