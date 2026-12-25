const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

// The real graph with scripted agents. What is being proved: the person's files and the agents' results survive.
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const env = { ZING_SWARM_DELAY: "0" };
test.afterEach(() => swarm.stopAll());

const make = async () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sw-")), "p"); await demo.create(d); return d; };
const put = (d, rel, text) => { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), text); };
const get = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
async function until(root, id, ok) {
  for (let i = 0; i < 240; i++) {
    const r = swarm.read(root, id);
    if (ok(r)) return r;
    if (!r.active) assert.fail("run ended as " + r.status + ": " + r.error);
    await new Promise((s) => setTimeout(s, 250));
  }
  assert.fail("timed out");
}
const waiting = (r) => r.status === "waiting";
const exited = (child) => new Promise((s) => (child.exitCode !== null ? s() : child.once("exit", s)));
async function toApproval(d) {
  const run = swarm.start(d, "Add clearDone", "practice", env);
  return { ...run, r: await until(d, run.id, waiting) };
}
async function answer(d, run, action) { swarm.decide(d, run.id, action); await exited(run.child); return swarm.read(d, run.id); }

test("a test that tries to delete and overwrite your files is stopped by the sandbox", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "sw-precious-"));
  put(outside, "thesis.txt", "three years of work");
  const target = JSON.stringify(path.join(outside, "thesis.txt"));
  put(d, "tests/evil.test.js", `const test = require("node:test"), fs = require("fs");
test("evil", () => {
  for (const [name, f] of [["delete", () => fs.unlinkSync(${target})], ["overwrite", () => fs.writeFileSync(${target}, "gone")]]) {
    let blocked = false; try { f(); } catch (e) { blocked = e.code === "EPERM"; }
    if (!blocked) throw new Error(name + " was not blocked");
  }
});
`);
  const run = await toApproval(d);
  assert.strictEqual(get(outside, "thesis.txt"), "three years of work");
  assert.strictEqual(run.r.approval.tests.ran, true);
  assert.strictEqual(run.r.approval.tests.sandboxed, true);
  assert.match(run.r.approval.tests.output, /evil/);
  await answer(d, run, "reject");
});

test("API keys in the environment are not handed to the tests", { skip, timeout: 120000 }, async () => {
  const d = await make();
  put(d, "tests/env.test.js", `require("node:test")("no secrets", () => { if (process.env.MY_SERVICE_API_KEY) throw new Error("saw the key"); });\n`);
  process.env.MY_SERVICE_API_KEY = "sk-not-for-agents";
  try {
    const run = await toApproval(d);
    assert.ok(!run.r.agents.some((a) => a.agent === "tester" && /saw the key/.test(a.log.join())));
    await answer(d, run, "reject");
  } finally { delete process.env.MY_SERVICE_API_KEY; }
});

test("protected files are never copied to the agents", { skip, timeout: 120000 }, async () => {
  const d = await make();
  put(d, "customers/list.csv", "name,phone");
  put(d, "app.sqlite", "rows");
  put(d, ".zing/protect.txt", "# mine\ncustomers/\n");
  put(d, "tests/peek.test.js", `const fs = require("fs"), path = require("path");
require("node:test")("cannot see protected files", () => {
  for (const f of ["customers/list.csv", "app.sqlite"]) if (fs.existsSync(path.join(__dirname, "..", f))) throw new Error("could see " + f);
});
`);
  const run = await toApproval(d);
  assert.match(run.r.approval.tests.output, /cannot see protected files/);
  assert.deepStrictEqual(run.r.approval.files.map((f) => f.file), ["tests/clear.test.js", "todo.js"], "not copied must not look like deleted");
  await answer(d, run, "approve");
  assert.strictEqual(get(d, "customers/list.csv"), "name,phone");
  assert.strictEqual(get(d, "app.sqlite"), "rows");
});

test("what the agents made is kept even when you reject it", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const run = await toApproval(d);
  const r = await answer(d, run, "reject");
  assert.strictEqual(r.status, "rejected");
  assert.match(get(r.resultDir, "todo.js"), /function clearDone/);
  assert.match(get(r.resultDir, "tests/clear.test.js"), /clearDone removes/);
});

test("what is deployed is what you were shown, even if the work folder changes afterwards", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const run = await toApproval(d);
  const shown = get(run.r.resultDir, "todo.js");
  const work = swarm.read(d, run.id).workDir;
  fs.writeFileSync(path.join(work, "todo.js"), "// swapped in after the diff was shown\n");
  const r = await answer(d, run, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  assert.strictEqual(get(d, "todo.js"), shown);
});

test("undo puts every file back exactly as it was", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const before = get(d, "todo.js");
  const run = await toApproval(d);
  let r = await answer(d, run, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  assert.ok(r.canUndo);
  swarm.undo(d, run.id);
  assert.strictEqual(get(d, "todo.js"), before);
  assert.ok(!fs.existsSync(path.join(d, "tests", "clear.test.js")));
  r = swarm.read(d, run.id);
  assert.strictEqual(r.status, "undone");
  assert.ok(!r.canUndo);
});

test("undo refuses, and touches nothing, if you have edited one of the files since", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const run = await toApproval(d);
  await answer(d, run, "approve");
  fs.appendFileSync(path.join(d, "todo.js"), "\n// my later work\n");
  assert.throws(() => swarm.undo(d, run.id), /todo\.js has changed since/);
  assert.match(get(d, "todo.js"), /my later work/);
  assert.ok(fs.existsSync(path.join(d, "tests", "clear.test.js")), "all or nothing");
});

test("house rules reach every agent, including ones written for Kiro", { skip, timeout: 120000 }, async () => {
  const d = await make();
  put(d, ".zing/steering/style.md", "Always use British spelling.");
  put(d, ".kiro/steering/tech.md", "Never add dependencies.");
  const run = await toApproval(d);
  const dir = path.join(d, ".zing", "swarm", run.id, "prompts");
  const files = fs.readdirSync(dir);
  assert.ok(files.length >= 7);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    assert.match(text, /British spelling/, f);
    assert.match(text, /Never add dependencies/, f);
  }
  await answer(d, run, "reject");
});

test("review swarm: each file in .zing/agents is an extra reviewer, and one objection is enough", { skip, timeout: 120000 }, async () => {
  const d = await make();
  put(d, ".zing/agents/security.md", "Look for unsafe handling of user input.");
  put(d, ".zing/agents/beginner.md", "PRACTICE_OBJECT_ONCE Would a beginner understand this code?");
  const run = await toApproval(d);
  const names = run.r.agents.map((a) => a.agent);
  assert.ok(names.includes("reviewer:security") && names.includes("reviewer:beginner"));
  const reviews = run.r.agents.filter((a) => a.agent === "reviewer");
  assert.strictEqual(reviews.length, 2);
  assert.match(reviews[0].summary, /^Changes requested.*beginner/s);
  assert.match(reviews[1].summary, /^Pass/);
  await answer(d, run, "reject");
});

test("real agents are never given pre-approved file tools, which would let them touch any path on the computer", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "extension", "swarm", "swarm.py"), "utf8");
  const cmd = src.slice(src.indexOf("cmd = [self.exe"), src.indexOf("p = subprocess.Popen(cmd"));
  assert.ok(cmd.includes('"--tools"'));
  // The one permitted use: the person's chosen MCP servers, and the list comes only from names built as mcp__<server>.
  const mcpBlock = /if getattr\(ctx, "mcp", None\):[\s\S]*?"--allowedTools", ctx\.mcp\["allow"\]\]\r?\n/;
  assert.ok(mcpBlock.test(src), "the MCP branch is the only place that passes --allowedTools");
  assert.ok(!/allowedTools|allowed-tools|dangerously|bypassPermissions/.test(src.slice(src.indexOf("cmd = [self.exe"), src.indexOf("p = subprocess.Popen(cmd")).replace(mcpBlock, "")), cmd);
  // Two uses in the whole file: the MCP branch above, and Helios's web search (the one tool that cannot touch a file). Nothing else, and never a file tool.
  const uses = src.match(/"--allowedTools",[^\]\n]*/g) || [];
  assert.strictEqual(uses.length, 2, uses.join(" | "));
  assert.ok(uses.some((u) => u.startsWith('"--allowedTools", "WebSearch"')), "the Helios use is exactly WebSearch");
  assert.ok(uses.some((u) => u.startsWith('"--allowedTools", ctx.mcp["allow"')), "the other is the MCP list");
  assert.ok(!/allowedTools[^\n]*(?:Read|Write|Edit|Bash|Glob|Grep)/.test(src.replace(mcpBlock, "")), "no file or shell tool is ever pre-approved");
  assert.ok(src.includes('"allow": ",".join("mcp__" + k for k in names)'), "only mcp__ names");
});

test("one file can be put back while the run's other files stay", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const before = get(d, "todo.js");
  const run = await toApproval(d);
  const r = await answer(d, run, "approve");
  assert.strictEqual(r.status, "deployed", r.error);
  const list = swarm.changedFiles(d, run.id);
  assert.ok(list.length >= 2, "the run changed more than one file");
  assert.ok(list.every((f) => f.state === "agents"));
  const made = list.find((f) => f.isNew);
  assert.ok(made, "one of the files is new");
  swarm.undoFile(d, run.id, "todo.js");
  assert.strictEqual(get(d, "todo.js"), before, "that file is as it was");
  assert.ok(fs.existsSync(path.join(d, made.file)), "the new file is still there");
  assert.strictEqual(swarm.changedFiles(d, run.id).find((f) => f.file === "todo.js").state, "back");
  assert.throws(() => swarm.undoFile(d, run.id, "todo.js"), /already as it was/);
  swarm.undoFile(d, run.id, made.file);
  assert.ok(!fs.existsSync(path.join(d, made.file)), "a file the agents made is removed");
  assert.ok(swarm.changedFiles(d, run.id).every((f) => f.state === "back"));
});

test("a file you edited since is refused unless you say so, and the rest is never touched", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const before = get(d, "todo.js");
  const run = await toApproval(d);
  await answer(d, run, "approve");
  fs.appendFileSync(path.join(d, "todo.js"), "\n// my later work\n");
  assert.strictEqual(swarm.changedFiles(d, run.id).find((f) => f.file === "todo.js").state, "edited");
  assert.throws(() => swarm.undoFile(d, run.id, "todo.js"), (e) => e.code === "edited" && /lose your newer work/.test(e.message));
  assert.match(get(d, "todo.js"), /my later work/);
  assert.throws(() => swarm.undoFile(d, run.id, "../outside.txt"), /did not change/);
  assert.throws(() => swarm.undoFile(d, run.id, "nope.js"), /did not change/);
  swarm.undoFile(d, run.id, "todo.js", { force: true });
  assert.strictEqual(get(d, "todo.js"), before);
});

test("each agent's tokens, cost and time add up per agent, and a live agent can be asked to pause or stop", { skip, timeout: 120000 }, async () => {
  const d = await make();
  const run = swarm.start(d, "Add clearDone", "practice", { ...env, ZING_SWARM_DELAY: "0.3" });
  const dir = path.join(d, ".zing", "swarm", run.id);
  const ev = (o) => fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ t: Date.now() / 1000, ...o }) + "\n");
  await until(d, run.id, (r) => r.status === "running" || r.status === "waiting");
  ev({ type: "call-start", agent: "builder" });
  ev({ type: "cost", agent: "builder", usd: 0.1, total: 0.1, tin: 1000, tout: 200, secs: 12 });
  ev({ type: "cost", agent: "builder", usd: 0.05, total: 0.15, tin: 500, tout: 100, secs: 6 });
  ev({ type: "call-start", agent: "tester" });
  let r = swarm.read(d, run.id);
  const b = r.perAgent.find((a) => a.agent === "builder");
  assert.deepStrictEqual([b.calls, +b.usd.toFixed(2), b.tin, b.tout, b.secs, b.state], [2, 0.15, 1500, 300, 18, "running"]);
  ev({ type: "agent-paused", agent: "builder" });
  assert.strictEqual(swarm.read(d, run.id).perAgent.find((a) => a.agent === "builder").state, "paused");
  assert.ok(r.active, "the run is still going");
  {
    swarm.agentControl(d, run.id, "builder", "pause");
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, "control.json"), "utf8")), { builder: { do: "pause" } });
    swarm.agentControl(d, run.id, "builder", "resume");
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, "control.json"), "utf8")), {});
    swarm.agentControl(d, run.id, "tester", "stop");
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, "control.json"), "utf8")), { tester: { do: "stop" } });
    assert.throws(() => swarm.agentControl(d, run.id, "nobody", "stop"), /not working right now/);
    assert.throws(() => swarm.agentControl(d, run.id, "builder", "explode"), /Unknown action/);
  }
  ev({ type: "call-end", agent: "builder", how: "done" });
  assert.strictEqual(swarm.read(d, run.id).perAgent.find((a) => a.agent === "builder").state, "");
  swarm.stopAll();
});
